import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import {
  buildFarmerFeedback,
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import {
  buildPublicDisplayId,
  generateUuidV7,
} from '../common/uuidv7.util';
import {
  AddLandRelationshipRequestDto,
  AssignFarmManagementRequestDto,
  BootstrapFarmerWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  DomainRole,
  FarmerUserAccountResponseDto,
  FarmerWorkspaceBootstrapResponseDto,
  FarmLifecycleStatus,
  FarmManagementAssignmentResponseDto,
  FarmResponseDto,
  LandParcelResponseDto,
  LandRelationshipResponseDto,
  PaginatedListResponse,
  ParcelLifecycleStatus,
  PlotLifecycleStatus,
  PlotResponseDto,
  RegisterTenantMemberRequestDto,
  RequestActorContext,
  UpdateFarmRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
} from '../dto/core-domain.dto';
import {
  GeoJsonMultiPolygon,
  GeoJsonPolygon,
  GeospatialValidationService,
} from '../spatial/geospatial-validation.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const E164_INDIA_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

const PARCEL_LIFECYCLE_TRANSITIONS: Readonly<
  Record<ParcelLifecycleStatus, ReadonlySet<ParcelLifecycleStatus>>
> = {
  DRAFT: new Set(['DRAFT', 'PROVISIONAL', 'VERIFIED', 'ARCHIVED']),
  PROVISIONAL: new Set(['PROVISIONAL', 'VERIFIED', 'DISPUTED', 'ARCHIVED']),
  VERIFIED: new Set(['VERIFIED', 'DISPUTED', 'ARCHIVED']),
  DISPUTED: new Set(['DISPUTED', 'PROVISIONAL', 'VERIFIED', 'ARCHIVED']),
  ARCHIVED: new Set(['ARCHIVED']),
};

function formatParcelFarmerBadge(
  status: ParcelLifecycleStatus,
  locale: SupportedFarmerLocale
): string {
  const badges: Record<
    ParcelLifecycleStatus,
    Record<SupportedFarmerLocale, string>
  > = {
    DRAFT: {
      en: 'Draft — Setup in Progress',
      hi: 'ड्राफ्ट — सेटअप जारी है',
      mr: 'मसुदा — माहिती भरणे सुरू आहे',
    },
    PROVISIONAL: {
      en: 'Ready for Daily Farming (Verification Pending)',
      hi: 'दैनिक खेती के लिए तैयार (सत्यापन बाकी)',
      mr: 'दैनंदिन शेतीसाठी तयार (पडताळणी बाकी)',
    },
    VERIFIED: {
      en: 'Verified — Full Access Unlocked',
      hi: 'सत्यापित — सभी सुविधाएं उपलब्ध',
      mr: 'पडताळणी पूर्ण — सर्व सुविधा उपलब्ध',
    },
    DISPUTED: {
      en: 'On Hold — Under Dispute Review',
      hi: 'रोका गया — विवाद समीक्षा में',
      mr: 'थांबवलेले — वाद तपासणीखाली',
    },
    ARCHIVED: {
      en: 'Archived (Inactive)',
      hi: 'संग्रहीत (निष्क्रिय)',
      mr: 'संग्रहित (निष्क्रिय)',
    },
  };
  return badges[status]?.[locale] ?? badges[status]?.en ?? status;
}

/**
 * WU-P0-31 Core Domain & Persistence Service
 * - Executes all queries inside `DatabaseFoundationService.withTenantTransaction(tenantId)`
 *   under the least-privilege `argon_app_user` role (`NOBYPASSRLS`) with `FORCE ROW LEVEL SECURITY`.
 * - Separates Land Ownership (`land_relationships`) from Farm Operational & Financial Management
 *   (`farm_management_assignments`), ensuring passive landowners do not automatically gain
 *   operational or financial access unless explicitly authorized.
 * - Enforces the 5-stage Parcel Lifecycle (`DRAFT -> PROVISIONAL -> VERIFIED -> DISPUTED -> ARCHIVED`)
 *   and blocks marketplace listing, organic certification, and standalone estate activation
 *   for non-`VERIFIED` parcels.
 * - Validates all boundaries through `GeospatialValidationService` (EPSG:4326 WGS84 spheroidal hectares,
 *   ring closure, India bounding box, plot-in-parcel containment, and sibling-plot 2D overlap prevention).
 */
@Injectable()
export class CoreDomainService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(GeospatialValidationService)
    private readonly spatialValidator: GeospatialValidationService
  ) {}

  private assertUuid(value: string | undefined | null, label: string): string {
    if (!value || !UUID_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER_FORMAT',
        title: 'Invalid Selection',
        farmerFriendlyDetail: `Please select a valid ${label}.`,
      });
    }
    return value.trim();
  }

  private assertNonEmptyText(
    value: string | undefined | null,
    label: string,
    maxLength = 160
  ): string {
    if (!value || typeof value !== 'string' || value.trim().length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_REQUIRED_FIELD_MISSING',
        title: 'Required Information Missing',
        farmerFriendlyDetail: `Please enter the ${label}.`,
      });
    }
    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_FIELD_TOO_LONG',
        title: 'Text Too Long',
        farmerFriendlyDetail: `Please keep the ${label} under ${maxLength} characters.`,
      });
    }
    return trimmed;
  }

  private async appendDomainAuditEvent(
    tx: TenantTransactionClient,
    params: {
      tenantId: string;
      actorUserId: string;
      entityType: 'TENANT' | 'USER' | 'FARM' | 'PARCEL' | 'PLOT' | 'RELATIONSHIP';
      entityId: string;
      actionType: string;
      summaryText: string;
      payload: Record<string, unknown>;
    }
  ): Promise<void> {
    const auditId = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload);
    const eventSha256 = createHash('sha256')
      .update(
        `${params.tenantId}:${params.actorUserId}:${params.entityType}:${params.entityId}:${params.actionType}:${payloadJson}`
      )
      .digest('hex');

    await tx.query(
      `INSERT INTO public.domain_audit_events (
        id, tenant_id, actor_user_id, entity_type, entity_id, action_type, summary_text, payload_json, event_sha256
      ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5::UUID, $6, $7, $8::JSONB, $9)`,
      [
        auditId,
        params.tenantId,
        params.actorUserId,
        params.entityType,
        params.entityId,
        params.actionType,
        params.summaryText,
        payloadJson,
        eventSha256,
      ]
    );
  }

  /**
   * Verifies that `actor.userId` is an active member of `actor.tenantId` and returns their membership capabilities.
   */
  private async verifyActiveTenantMembership(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<{
    membershipRole: DomainRole;
    canManageFarms: boolean;
    canManageParcels: boolean;
    canManagePlots: boolean;
    canViewFinancials: boolean;
  }> {
    const res = await tx.query<{
      membership_role: DomainRole;
      can_manage_farms: boolean;
      can_manage_parcels: boolean;
      can_manage_plots: boolean;
      can_view_financials: boolean;
      status: string;
    }>(
      `SELECT membership_role, can_manage_farms, can_manage_parcels, can_manage_plots, can_view_financials, status
       FROM public.tenant_memberships
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );

    const row = res.rows[0];
    if (!row || row.status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_UNAUTHORIZED',
        title: 'Access Not Authorized',
        farmerFriendlyDetail:
          'You do not have active permission to access this farm workspace.',
      });
    }

    return {
      membershipRole: row.membership_role,
      canManageFarms: Boolean(row.can_manage_farms),
      canManageParcels: Boolean(row.can_manage_parcels),
      canManagePlots: Boolean(row.can_manage_plots),
      canViewFinancials: Boolean(row.can_view_financials),
    };
  }

  /**
   * Enforces separation between Land Ownership and Farm Operational/Financial Access:
   * A passive landowner (`primary_owner_user_id` or `land_relationships` without explicit operational/financial grant)
   * cannot automatically read or mutate operational or financial farm data unless explicitly authorized via:
   * - Being the farm's `primary_operator_user_id`, OR
   * - Having an active `farm_management_assignments` record granting the required capability, OR
   * - Holding a `land_relationships` record on the farm with `grants_operational_access = true` (or `grants_financial_access = true`).
   */
  private async assertFarmAccessPermission(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string,
    requiredScope: 'VIEW_OPERATIONAL' | 'MODIFY_OPERATIONAL' | 'VIEW_FINANCIAL'
  ): Promise<void> {
    await this.verifyActiveTenantMembership(tx, actor);

    const farmRes = await tx.query<{
      id: string;
      primary_owner_user_id: string | null;
      primary_operator_user_id: string;
    }>(
      `SELECT id, primary_owner_user_id, primary_operator_user_id
       FROM public.farms
       WHERE tenant_id = $1::UUID AND id = $2::UUID`,
      [actor.tenantId, farmId]
    );

    const farm = farmRes.rows[0];
    if (!farm) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_FARM_NOT_FOUND',
        title: 'Farm Not Found',
        farmerFriendlyDetail:
          'The requested farm could not be found in your workspace.',
      });
    }

    // 1. Primary farm operator always has operational & financial authority over the farm
    if (farm.primary_operator_user_id === actor.userId) {
      return;
    }

    // 2. Check explicit FarmManagementAssignment
    const assignRes = await tx.query<{
      assignment_role: string;
      can_access_operational_data: boolean;
      can_access_financial_data: boolean;
      can_modify_parcels_and_plots: boolean;
    }>(
      `SELECT assignment_role, can_access_operational_data, can_access_financial_data, can_modify_parcels_and_plots
       FROM public.farm_management_assignments
       WHERE tenant_id = $1::UUID
         AND farm_id = $2::UUID
         AND assigned_user_id = $3::UUID
         AND status = 'ACTIVE'
         AND revoked_at IS NULL`,
      [actor.tenantId, farmId, actor.userId]
    );

    const assignment = assignRes.rows[0];
    if (assignment) {
      if (
        requiredScope === 'VIEW_OPERATIONAL' &&
        assignment.can_access_operational_data
      ) {
        return;
      }
      if (
        requiredScope === 'MODIFY_OPERATIONAL' &&
        assignment.can_modify_parcels_and_plots
      ) {
        return;
      }
      if (
        requiredScope === 'VIEW_FINANCIAL' &&
        assignment.can_access_financial_data
      ) {
        return;
      }
    }

    // 3. Check if landowner has explicit operational or financial grant on a parcel in this farm
    const landRelRes = await tx.query<{
      grants_operational_access: boolean;
      grants_financial_access: boolean;
    }>(
      `SELECT lr.grants_operational_access, lr.grants_financial_access
       FROM public.land_relationships lr
       INNER JOIN public.land_parcels lp
         ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
       WHERE lr.tenant_id = $1::UUID
         AND lp.farm_id = $2::UUID
         AND lr.holder_user_id = $3::UUID`,
      [actor.tenantId, farmId, actor.userId]
    );

    for (const rel of landRelRes.rows) {
      if (
        (requiredScope === 'VIEW_OPERATIONAL' ||
          requiredScope === 'MODIFY_OPERATIONAL') &&
        rel.grants_operational_access
      ) {
        return;
      }
      if (requiredScope === 'VIEW_FINANCIAL' && rel.grants_financial_access) {
        return;
      }
    }

    // If user is only a passive landowner without explicit operational/financial authorization, reject
    throwFarmerDomainError({
      status: HttpStatus.FORBIDDEN,
      errorCode: 'ERR_FARM_OPERATIONAL_ACCESS_DENIED',
      title: 'Operational Access Not Granted',
      farmerFriendlyDetail:
        requiredScope === 'VIEW_FINANCIAL'
          ? 'Land ownership alone does not grant access to farm financial records unless explicitly authorized by the farm operator.'
          : 'You do not have operational management permission on this farm. Landowners must be explicitly granted operational access to view or edit daily farm operations.',
    });
  }

  // ============================================================================
  // 1. WORKSPACE BOOTSTRAP & MEMBER REGISTRATION
  // ============================================================================
  public async bootstrapFarmerWorkspace(
    dto: BootstrapFarmerWorkspaceRequestDto
  ): Promise<FarmerWorkspaceBootstrapResponseDto> {
    const farmerName = this.assertNonEmptyText(dto.farmerName, 'farmer name');
    if (!dto.phoneE164 || !E164_INDIA_PHONE_REGEX.test(dto.phoneE164.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PHONE_NUMBER',
        title: 'Invalid Mobile Number',
        farmerFriendlyDetail:
          'Please enter a valid 10-digit Indian mobile number starting with +91.',
      });
    }

    const tenantId = dto.tenantId
      ? this.assertUuid(dto.tenantId, 'workspace ID')
      : generateUuidV7();
    const userId = dto.userId
      ? this.assertUuid(dto.userId, 'farmer ID')
      : generateUuidV7();
    const locale: SupportedFarmerLocale = dto.preferredLocale ?? 'en';
    const primaryRole: DomainRole = dto.primaryRole ?? 'FARM_OPERATOR';
    const tenantCode = `KRS${tenantId.replace(/-/g, '').slice(-6).toUpperCase()}`;
    const workspaceName =
      dto.villageOrFarmGroupName?.trim() || `${farmerName} Krishi Workspace`;
    const publicDisplayId = buildPublicDisplayId(
      tenantCode,
      'IN',
      'USR',
      userId
    );

    return this.db.withTenantTransaction(tenantId, async (tx) => {
      await tx.query(
        `INSERT INTO public.tenants (id, tenant_code, deployment_tier, display_name, primary_locale, status)
         VALUES ($1::UUID, $2, 'SAAS_SHARED', $3, $4, 'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [tenantId, tenantCode, workspaceName, locale]
      );

      await tx.query(
        `INSERT INTO public.tenant_entitlements (id, tenant_id, plan_code)
         VALUES ($1::UUID, $2::UUID, 'FREE_FARMER_STARTER')
         ON CONFLICT (tenant_id) DO NOTHING`,
        [generateUuidV7(), tenantId]
      );

      await tx.query(
        `INSERT INTO public.user_accounts (
          id, tenant_id, public_display_id, account_lifecycle_status, phone_e164, display_name, preferred_locale, primary_role
        ) VALUES ($1::UUID, $2::UUID, $3, 'ACTIVE', $4, $5, $6, $7)
        ON CONFLICT (id) DO UPDATE
          SET display_name = EXCLUDED.display_name,
              preferred_locale = EXCLUDED.preferred_locale`,
        [
          userId,
          tenantId,
          publicDisplayId,
          dto.phoneE164.trim(),
          farmerName,
          locale,
          primaryRole,
        ]
      );

      const isOperatorOrManager =
        primaryRole === 'FARM_OPERATOR' || primaryRole === 'FARM_MANAGER';

      await tx.query(
        `INSERT INTO public.tenant_memberships (
          id, tenant_id, user_id, membership_role, can_manage_farms, can_manage_parcels, can_manage_plots, can_view_financials, status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5, $6, $7, $8, 'ACTIVE')
        ON CONFLICT (tenant_id, user_id) DO NOTHING`,
        [
          generateUuidV7(),
          tenantId,
          userId,
          primaryRole,
          isOperatorOrManager,
          true,
          isOperatorOrManager,
          primaryRole === 'FARM_OPERATOR',
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId,
        actorUserId: userId,
        entityType: 'TENANT',
        entityId: tenantId,
        actionType: 'WORKSPACE_BOOTSTRAPPED',
        summaryText: `Farmer workspace created for ${farmerName}`,
        payload: { tenantCode, primaryRole, locale },
      });

      return {
        tenantId,
        workspaceName,
        tenantCode,
        farmer: {
          userId,
          publicDisplayId,
          displayName: farmerName,
          phoneE164: dto.phoneE164.trim(),
          primaryRole,
          preferredLocale: locale,
          status: 'ACTIVE',
        },
        feedback: buildFarmerFeedback('FARM_CREATED_SUCCESS', locale),
      };
    });
  }

  public async registerTenantMember(
    actor: RequestActorContext,
    dto: RegisterTenantMemberRequestDto
  ): Promise<FarmerUserAccountResponseDto> {
    const displayName = this.assertNonEmptyText(dto.displayName, 'member name');
    if (!dto.phoneE164 || !E164_INDIA_PHONE_REGEX.test(dto.phoneE164.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PHONE_NUMBER',
        title: 'Invalid Mobile Number',
        farmerFriendlyDetail:
          'Please enter a valid 10-digit Indian mobile number starting with +91.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorMembership = await this.verifyActiveTenantMembership(
        tx,
        actor
      );
      if (!actorMembership.canManageFarms) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_MEMBER_REGISTRATION_FORBIDDEN',
          title: 'Cannot Add Team Member',
          farmerFriendlyDetail:
            'Only the farm operator or manager can add new people to this farm workspace.',
        });
      }

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      const newUserId = dto.userId
        ? this.assertUuid(dto.userId, 'member ID')
        : generateUuidV7();
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        'IN',
        'USR',
        newUserId
      );
      const locale = dto.preferredLocale ?? actor.locale;

      await tx.query(
        `INSERT INTO public.user_accounts (
          id, tenant_id, public_display_id, account_lifecycle_status, phone_e164, display_name, preferred_locale, primary_role
        ) VALUES ($1::UUID, $2::UUID, $3, 'ACTIVE', $4, $5, $6, $7)`,
        [
          newUserId,
          actor.tenantId,
          publicDisplayId,
          dto.phoneE164.trim(),
          displayName,
          locale,
          dto.role,
        ]
      );

      // By default, passive LAND_OWNER does NOT receive operational or financial management flags
      const defaultOperational =
        dto.role === 'FARM_OPERATOR' || dto.role === 'FARM_MANAGER';
      await tx.query(
        `INSERT INTO public.tenant_memberships (
          id, tenant_id, user_id, membership_role, can_manage_farms, can_manage_parcels, can_manage_plots, can_view_financials, status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5, $6, $7, $8, 'ACTIVE')`,
        [
          generateUuidV7(),
          actor.tenantId,
          newUserId,
          dto.role,
          dto.canManageFarms ?? defaultOperational,
          dto.canManageParcels ?? defaultOperational,
          dto.canManagePlots ?? defaultOperational,
          dto.canViewFinancials ?? dto.role === 'FARM_OPERATOR',
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'USER',
        entityId: newUserId,
        actionType: 'MEMBER_REGISTERED',
        summaryText: `Added ${displayName} as ${dto.role}`,
        payload: { role: dto.role },
      });

      return {
        userId: newUserId,
        publicDisplayId,
        displayName,
        phoneE164: dto.phoneE164.trim(),
        primaryRole: dto.role,
        preferredLocale: locale,
        status: 'ACTIVE',
      };
    });
  }

  // ============================================================================
  // 2. FARM CRUD & OPERATIONAL MANAGEMENT ASSIGNMENTS
  // ============================================================================
  public async createFarm(
    actor: RequestActorContext,
    dto: CreateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const farmName = this.assertNonEmptyText(dto.farmName, 'farm name');
    const stateCode = this.assertNonEmptyText(
      dto.stateCode,
      'state code',
      8
    ).toUpperCase();
    const districtName = this.assertNonEmptyText(
      dto.districtName,
      'district name'
    );
    const talukaName = this.assertNonEmptyText(
      dto.talukaName,
      'taluka / tehsil name'
    );
    const villageName = this.assertNonEmptyText(
      dto.villageName,
      'village name'
    );

    if (
      !Number.isFinite(dto.declaredAreaHectares) ||
      dto.declaredAreaHectares < 0.005 ||
      dto.declaredAreaHectares > 50000
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
        title: 'Invalid Farm Area',
        farmerFriendlyDetail:
          'Please enter a total farm area between 0.005 hectares and 50,000 hectares.',
      });
    }

    let spatialResult = null;
    if (dto.boundaryGeoJson) {
      spatialResult = this.spatialValidator.validateParcelOrFarmBoundary({
        boundary: dto.boundaryGeoJson,
        declaredAreaHectares: dto.declaredAreaHectares,
        areaDiscrepancyAcknowledged: dto.areaDiscrepancyAcknowledged,
        entityLabel: 'farm',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const membership = await this.verifyActiveTenantMembership(tx, actor);
      if (!membership.canManageFarms && membership.membershipRole === 'VIEWER') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CREATE_FARM_FORBIDDEN',
          title: 'Permission Required to Create Farm',
          farmerFriendlyDetail:
            'Your account has view-only access and cannot create a new farm.',
        });
      }

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      const farmId = generateUuidV7();
      const farmCode =
        dto.farmCode?.trim().toUpperCase() ||
        `FRM-${farmId.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        stateCode,
        'FRM',
        farmId
      );

      const primaryOwnerUserId = dto.primaryOwnerUserId
        ? this.assertUuid(dto.primaryOwnerUserId, 'landowner')
        : null;
      const primaryOperatorUserId = dto.primaryOperatorUserId
        ? this.assertUuid(dto.primaryOperatorUserId, 'farm operator')
        : actor.userId;

      const insertRes = await tx.query<{
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `INSERT INTO public.farms (
          id, tenant_id, farm_code, public_display_id, display_alias,
          primary_owner_user_id, primary_operator_user_id,
          state_code, district_name, taluka_name, village_name,
          center_latitude, center_longitude, boundary_geojson,
          declared_area_hectares, computed_area_hectares, farm_status, notes
        ) VALUES (
          $1::UUID, $2::UUID, $3, $4, $5,
          $6::UUID, $7::UUID,
          $8, $9, $10, $11,
          $12, $13, $14::JSONB,
          $15, $16, 'ACTIVE', $17
        ) RETURNING created_at, updated_at`,
        [
          farmId,
          actor.tenantId,
          farmCode,
          publicDisplayId,
          farmName,
          primaryOwnerUserId,
          primaryOperatorUserId,
          stateCode,
          districtName,
          talukaName,
          villageName,
          spatialResult?.centerLatitude ?? null,
          spatialResult?.centerLongitude ?? null,
          spatialResult
            ? JSON.stringify(spatialResult.normalizedGeoJson)
            : null,
          Number(dto.declaredAreaHectares.toFixed(4)),
          spatialResult?.computedAreaHectares ?? null,
          dto.notes?.trim() || null,
        ]
      );

      // Automatically assign operational management authority to the primary operator
      await tx.query(
        `INSERT INTO public.farm_management_assignments (
          id, tenant_id, farm_id, assigned_user_id, assignment_role,
          can_access_operational_data, can_access_financial_data, can_modify_parcels_and_plots, status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, 'FARM_OPERATOR', TRUE, TRUE, TRUE, 'ACTIVE')`,
        [generateUuidV7(), actor.tenantId, farmId, primaryOperatorUserId]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARM',
        entityId: farmId,
        actionType: 'FARM_CREATED',
        summaryText: `Created farm "${farmName}" in ${villageName}`,
        payload: {
          farmCode,
          primaryOwnerUserId,
          primaryOperatorUserId,
          declaredAreaHectares: dto.declaredAreaHectares,
        },
      });

      const row = insertRes.rows[0];
      return {
        farmId,
        publicDisplayId,
        farmCode,
        farmName,
        primaryOwnerUserId,
        primaryOperatorUserId,
        location: {
          stateCode,
          districtName,
          talukaName,
          villageName,
          centerLatitude: spatialResult?.centerLatitude ?? null,
          centerLongitude: spatialResult?.centerLongitude ?? null,
        },
        declaredAreaHectares: Number(dto.declaredAreaHectares.toFixed(4)),
        computedAreaHectares: spatialResult?.computedAreaHectares ?? null,
        farmStatus: 'ACTIVE',
        statusLabel: 'Active Farm',
        boundaryGeoJson: spatialResult?.normalizedGeoJson ?? null,
        notes: dto.notes?.trim() || null,
        createdAtIso: new Date(row.created_at).toISOString(),
        updatedAtIso: new Date(row.updated_at).toISOString(),
        feedback: buildFarmerFeedback('FARM_CREATED_SUCCESS', actor.locale),
      };
    });
  }

  public async getFarmById(
    actor: RequestActorContext,
    farmId: string,
    requireFinancialAccess = false
  ): Promise<FarmResponseDto> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        requireFinancialAccess ? 'VIEW_FINANCIAL' : 'VIEW_OPERATIONAL'
      );

      const res = await tx.query<{
        id: string;
        public_display_id: string;
        farm_code: string;
        display_alias: string;
        primary_owner_user_id: string | null;
        primary_operator_user_id: string;
        state_code: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        center_latitude: string | null;
        center_longitude: string | null;
        declared_area_hectares: string;
        computed_area_hectares: string | null;
        farm_status: FarmLifecycleStatus;
        boundary_geojson: GeoJsonMultiPolygon | null;
        notes: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.farms WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanFarmId]
      );

      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail:
            'The requested farm could not be found in your workspace.',
        });
      }

      return this.mapFarmRowToDto(row);
    });
  }

  public async listFarms(
    actor: RequestActorContext,
    page = 1,
    pageSize = 20
  ): Promise<PaginatedListResponse<FarmResponseDto>> {
    const safePage = Math.max(1, page);
    const safePageSize = Math.min(100, Math.max(1, pageSize));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembership(tx, actor);

      const countRes = await tx.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM public.farms WHERE tenant_id = $1::UUID`,
        [actor.tenantId]
      );
      const totalCount = Number.parseInt(countRes.rows[0]?.total ?? '0', 10);

      const rowsRes = await tx.query<{
        id: string;
        public_display_id: string;
        farm_code: string;
        display_alias: string;
        primary_owner_user_id: string | null;
        primary_operator_user_id: string;
        state_code: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        center_latitude: string | null;
        center_longitude: string | null;
        declared_area_hectares: string;
        computed_area_hectares: string | null;
        farm_status: FarmLifecycleStatus;
        boundary_geojson: GeoJsonMultiPolygon | null;
        notes: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.farms
         WHERE tenant_id = $1::UUID
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [actor.tenantId, safePageSize, offset]
      );

      return {
        items: rowsRes.rows.map((r) => this.mapFarmRowToDto(r)),
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updateFarm(
    actor: RequestActorContext,
    farmId: string,
    dto: UpdateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MODIFY_OPERATIONAL'
      );

      const currentRes = await tx.query<{
        display_alias: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        declared_area_hectares: string;
        farm_status: FarmLifecycleStatus;
        notes: string | null;
      }>(
        `SELECT display_alias, district_name, taluka_name, village_name, declared_area_hectares, farm_status, notes
         FROM public.farms WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanFarmId]
      );

      const curr = currentRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail: 'The requested farm was not found.',
        });
      }

      const nextName = dto.farmName
        ? this.assertNonEmptyText(dto.farmName, 'farm name')
        : curr.display_alias;
      const nextDistrict = dto.districtName
        ? this.assertNonEmptyText(dto.districtName, 'district name')
        : curr.district_name;
      const nextTaluka = dto.talukaName
        ? this.assertNonEmptyText(dto.talukaName, 'taluka name')
        : curr.taluka_name;
      const nextVillage = dto.villageName
        ? this.assertNonEmptyText(dto.villageName, 'village name')
        : curr.village_name;
      const nextArea =
        dto.declaredAreaHectares !== undefined
          ? dto.declaredAreaHectares
          : Number(curr.declared_area_hectares);

      if (!Number.isFinite(nextArea) || nextArea < 0.005 || nextArea > 50000) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
          title: 'Invalid Farm Area',
          farmerFriendlyDetail:
            'Please enter a total farm area between 0.005 hectares and 50,000 hectares.',
        });
      }

      const nextStatus: FarmLifecycleStatus =
        dto.farmStatus ?? curr.farm_status;
      const nextNotes =
        dto.notes !== undefined ? dto.notes.trim() || null : curr.notes;

      const updateRes = await tx.query<{
        id: string;
        public_display_id: string;
        farm_code: string;
        display_alias: string;
        primary_owner_user_id: string | null;
        primary_operator_user_id: string;
        state_code: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        center_latitude: string | null;
        center_longitude: string | null;
        declared_area_hectares: string;
        computed_area_hectares: string | null;
        farm_status: FarmLifecycleStatus;
        boundary_geojson: GeoJsonMultiPolygon | null;
        notes: string | null;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `UPDATE public.farms
         SET display_alias = $3,
             district_name = $4,
             taluka_name = $5,
             village_name = $6,
             declared_area_hectares = $7,
             farm_status = $8,
             notes = $9,
             version = version + 1,
             updated_at = clock_timestamp(),
             archived_at = COALESCE($10::TIMESTAMPTZ, archived_at)
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanFarmId,
          nextName,
          nextDistrict,
          nextTaluka,
          nextVillage,
          Number(nextArea.toFixed(4)),
          nextStatus,
          nextNotes,
          nextStatus === 'ARCHIVED' ? new Date().toISOString() : null,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARM',
        entityId: cleanFarmId,
        actionType: 'FARM_UPDATED',
        summaryText: `Updated farm "${nextName}"`,
        payload: { nextName, nextStatus, nextArea },
      });

      const mapped = this.mapFarmRowToDto(updateRes.rows[0]);
      return {
        ...mapped,
        feedback: buildFarmerFeedback('FARM_UPDATED_SUCCESS', actor.locale),
      };
    });
  }

  public async assignFarmManagement(
    actor: RequestActorContext,
    farmId: string,
    dto: AssignFarmManagementRequestDto
  ): Promise<FarmManagementAssignmentResponseDto> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');
    const assignedUserId = this.assertUuid(dto.assignedUserId, 'team member');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MODIFY_OPERATIONAL'
      );

      const assignmentId = generateUuidV7();
      const canAccessOperational = dto.canAccessOperationalData ?? true;
      const canAccessFinancial =
        dto.canAccessFinancialData ?? dto.assignmentRole === 'FARM_OPERATOR';
      const canModify =
        dto.canModifyParcelsAndPlots ??
        (dto.assignmentRole === 'FARM_OPERATOR' ||
          dto.assignmentRole === 'FARM_MANAGER');

      await tx.query(
        `INSERT INTO public.farm_management_assignments (
          id, tenant_id, farm_id, assigned_user_id, assignment_role,
          can_access_operational_data, can_access_financial_data, can_modify_parcels_and_plots,
          valid_from, valid_to, status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, $6, $7, $8, COALESCE($9::DATE, CURRENT_DATE), $10::DATE, 'ACTIVE')`,
        [
          assignmentId,
          actor.tenantId,
          cleanFarmId,
          assignedUserId,
          dto.assignmentRole,
          canAccessOperational,
          canAccessFinancial,
          canModify,
          dto.validFrom ?? null,
          dto.validTo ?? null,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'RELATIONSHIP',
        entityId: assignmentId,
        actionType: 'FARM_MANAGEMENT_ASSIGNED',
        summaryText: `Assigned ${dto.assignmentRole} on farm`,
        payload: {
          farmId: cleanFarmId,
          assignedUserId,
          role: dto.assignmentRole,
          canAccessOperational,
          canAccessFinancial,
        },
      });

      return {
        assignmentId,
        farmId: cleanFarmId,
        assignedUserId,
        assignmentRole: dto.assignmentRole,
        canAccessOperationalData: canAccessOperational,
        canAccessFinancialData: canAccessFinancial,
        canModifyParcelsAndPlots: canModify,
        status: 'ACTIVE',
      };
    });
  }

  // ============================================================================
  // 3. LAND PARCEL CRUD, LIFECYCLE & LAND OWNERSHIP RELATIONSHIPS
  // ============================================================================
  public async createLandParcel(
    actor: RequestActorContext,
    dto: CreateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const cleanFarmId = this.assertUuid(dto.farmId, 'farm');
    const parcelName = this.assertNonEmptyText(dto.parcelName, 'parcel name');
    const stateCode = this.assertNonEmptyText(
      dto.stateCode,
      'state code',
      8
    ).toUpperCase();
    const districtName = this.assertNonEmptyText(
      dto.districtName,
      'district name'
    );
    const talukaName = this.assertNonEmptyText(
      dto.talukaName,
      'taluka / tehsil name'
    );
    const villageName = this.assertNonEmptyText(
      dto.villageName,
      'village name'
    );
    const surveyOrGatNumber = this.assertNonEmptyText(
      dto.surveyOrGatNumber,
      '7/12 survey or gat number',
      64
    );

    const spatial = this.spatialValidator.validateParcelOrFarmBoundary({
      boundary: dto.boundaryGeoJson,
      declaredAreaHectares: dto.declaredAreaHectares,
      areaDiscrepancyAcknowledged: dto.areaDiscrepancyAcknowledged,
      ownerOverrideReason: dto.ownerOverrideReason,
      entityLabel: 'land parcel',
    });

    const initialStatus: 'DRAFT' | 'PROVISIONAL' =
      dto.initialStatus === 'PROVISIONAL' ? 'PROVISIONAL' : 'DRAFT';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MODIFY_OPERATIONAL'
      );

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      const parcelId = generateUuidV7();
      const parcelCode =
        dto.parcelCode?.trim().toUpperCase() ||
        `PRC-${parcelId.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        stateCode,
        'PRC',
        parcelId
      );
      const operationalControlUserId = dto.operationalControlUserId
        ? this.assertUuid(dto.operationalControlUserId, 'operational controller')
        : actor.userId;

      const insertRes = await tx.query<{
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `INSERT INTO public.land_parcels (
          id, tenant_id, farm_id, parcel_code, public_display_id, display_alias,
          state_code, district_name, taluka_name, village_name, survey_gat_number,
          lifecycle_status, registry_verification_level, operational_control_user_id,
          declared_area_hectares, computed_area_hectares, area_discrepancy_pct,
          area_discrepancy_acknowledged, area_validation_status,
          boundary_geojson, bbox_min_lon, bbox_min_lat, bbox_max_lon, bbox_max_lat,
          marketplace_eligible, certification_eligible, standalone_estate_eligible
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, 'USER_DECLARED_ONLY', $13::UUID,
          $14, $15, $16,
          $17, $18,
          $19::JSONB, $20, $21, $22, $23,
          FALSE, FALSE, FALSE
        ) RETURNING created_at, updated_at`,
        [
          parcelId,
          actor.tenantId,
          cleanFarmId,
          parcelCode,
          publicDisplayId,
          parcelName,
          stateCode,
          districtName,
          talukaName,
          villageName,
          surveyOrGatNumber,
          initialStatus,
          operationalControlUserId,
          spatial.declaredAreaHectares,
          spatial.computedAreaHectares,
          spatial.areaDiscrepancyPct,
          Boolean(dto.areaDiscrepancyAcknowledged),
          spatial.areaValidationStatus,
          JSON.stringify(spatial.normalizedGeoJson),
          spatial.boundingBox.minLon,
          spatial.boundingBox.minLat,
          spatial.boundingBox.maxLon,
          spatial.boundingBox.maxLat,
        ]
      );

      // Record initial LandRelationship (separating Landowner tenure from operational/financial access)
      const relationshipId = generateUuidV7();
      const landownerUserId = dto.landownerUserId
        ? this.assertUuid(dto.landownerUserId, 'landowner')
        : actor.userId;
      const landownerName =
        dto.landownerDisplayName?.trim() || 'Recorded Landholder';
      const relType = dto.relationshipType ?? 'OWNER';
      const sharePct = dto.ownershipSharePct ?? 100.0;

      // Crucial Domain Rule: A landowner does NOT automatically gain operational or financial access unless explicitly authorized
      const grantsOperationalAccess =
        dto.grantLandownerOperationalAccess !== undefined
          ? Boolean(dto.grantLandownerOperationalAccess)
          : landownerUserId === operationalControlUserId;
      const grantsFinancialAccess =
        dto.grantLandownerFinancialAccess !== undefined
          ? Boolean(dto.grantLandownerFinancialAccess)
          : landownerUserId === operationalControlUserId;

      await tx.query(
        `INSERT INTO public.land_relationships (
          id, tenant_id, land_parcel_id, holder_user_id, holder_display_name,
          relationship_type, ownership_share_pct, grants_operational_access,
          grants_financial_access, verification_status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, $6, $7, $8, $9, 'PENDING_DOCS')`,
        [
          relationshipId,
          actor.tenantId,
          parcelId,
          landownerUserId,
          landownerName,
          relType,
          sharePct,
          grantsOperationalAccess,
          grantsFinancialAccess,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PARCEL',
        entityId: parcelId,
        actionType: 'PARCEL_CREATED',
        summaryText: `Added land parcel "${parcelName}" (Survey/Gat ${surveyOrGatNumber}) as ${initialStatus}`,
        payload: {
          parcelCode,
          surveyOrGatNumber,
          initialStatus,
          computedAreaHectares: spatial.computedAreaHectares,
        },
      });

      const relationships: LandRelationshipResponseDto[] = [
        {
          relationshipId,
          parcelId,
          holderUserId: landownerUserId,
          holderDisplayName: landownerName,
          relationshipType: relType,
          ownershipSharePct: sharePct,
          grantsOperationalAccess,
          grantsFinancialAccess,
          verificationStatus: 'PENDING_DOCS',
        },
      ];

      const feedbackKey =
        initialStatus === 'PROVISIONAL'
          ? 'PARCEL_SAVED_PROVISIONAL'
          : 'PARCEL_SAVED_DRAFT';

      return {
        parcelId,
        farmId: cleanFarmId,
        publicDisplayId,
        parcelCode,
        parcelName,
        surveyOrGatNumber,
        location: {
          stateCode,
          districtName,
          talukaName,
          villageName,
        },
        lifecycleStatus: initialStatus,
        farmerFriendlyStatusBadge: formatParcelFarmerBadge(
          initialStatus,
          actor.locale
        ),
        registryVerificationLevel: 'USER_DECLARED_ONLY',
        legalTitleDisclaimer:
          'OPERATIONAL_AND_REVENUE_RECORD_MATCH_ONLY_NOT_JUDICIAL_TITLE',
        operationalControlUserId,
        declaredAreaHectares: spatial.declaredAreaHectares,
        computedAreaHectares: spatial.computedAreaHectares,
        areaDiscrepancyPct: spatial.areaDiscrepancyPct,
        areaValidationStatus: spatial.areaValidationStatus,
        eligibility: {
          canAddPlotsAndFarmOperations: true,
          marketplaceListingEligible: false,
          organicCertificationEligible: false,
          standaloneEstateActivationEligible: false,
        },
        disputeReason: null,
        boundaryGeoJson: spatial.normalizedGeoJson,
        relationships,
        createdAtIso: new Date(insertRes.rows[0].created_at).toISOString(),
        updatedAtIso: new Date(insertRes.rows[0].updated_at).toISOString(),
        feedback: buildFarmerFeedback(feedbackKey, actor.locale),
      };
    });
  }

  public async getLandParcelById(
    actor: RequestActorContext,
    parcelId: string
  ): Promise<LandParcelResponseDto> {
    const cleanParcelId = this.assertUuid(parcelId, 'land parcel');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembership(tx, actor);

      const res = await tx.query<{
        id: string;
        farm_id: string;
        public_display_id: string;
        parcel_code: string;
        display_alias: string;
        survey_gat_number: string;
        state_code: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        lifecycle_status: ParcelLifecycleStatus;
        registry_verification_level: LandParcelResponseDto['registryVerificationLevel'];
        operational_control_user_id: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_validation_status: LandParcelResponseDto['areaValidationStatus'];
        marketplace_eligible: boolean;
        certification_eligible: boolean;
        standalone_estate_eligible: boolean;
        dispute_reason: string | null;
        boundary_geojson: GeoJsonMultiPolygon;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.land_parcels WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanParcelId]
      );

      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PARCEL_NOT_FOUND',
          title: 'Land Parcel Not Found',
          farmerFriendlyDetail:
            'The requested land parcel could not be found in your workspace.',
        });
      }

      const rels = await this.loadParcelRelationships(
        tx,
        actor.tenantId,
        cleanParcelId
      );
      return this.mapParcelRowToDto(row, rels, actor.locale);
    });
  }

  public async listLandParcels(
    actor: RequestActorContext,
    farmId?: string,
    page = 1,
    pageSize = 20
  ): Promise<PaginatedListResponse<LandParcelResponseDto>> {
    const safePage = Math.max(1, page);
    const safePageSize = Math.min(100, Math.max(1, pageSize));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembership(tx, actor);

      const params: unknown[] = [actor.tenantId];
      let filterSql = 'WHERE tenant_id = $1::UUID';
      if (farmId) {
        const cleanFarmId = this.assertUuid(farmId, 'farm');
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      }

      const countRes = await tx.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM public.land_parcels ${filterSql}`,
        params
      );
      const totalCount = Number.parseInt(countRes.rows[0]?.total ?? '0', 10);

      const rowsRes = await tx.query<{
        id: string;
        farm_id: string;
        public_display_id: string;
        parcel_code: string;
        display_alias: string;
        survey_gat_number: string;
        state_code: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        lifecycle_status: ParcelLifecycleStatus;
        registry_verification_level: LandParcelResponseDto['registryVerificationLevel'];
        operational_control_user_id: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_validation_status: LandParcelResponseDto['areaValidationStatus'];
        marketplace_eligible: boolean;
        certification_eligible: boolean;
        standalone_estate_eligible: boolean;
        dispute_reason: string | null;
        boundary_geojson: GeoJsonMultiPolygon;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.land_parcels
         ${filterSql}
         ORDER BY created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, safePageSize, offset]
      );

      const items: LandParcelResponseDto[] = [];
      for (const row of rowsRes.rows) {
        const rels = await this.loadParcelRelationships(
          tx,
          actor.tenantId,
          row.id
        );
        items.push(this.mapParcelRowToDto(row, rels, actor.locale));
      }

      return {
        items,
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updateLandParcel(
    actor: RequestActorContext,
    parcelId: string,
    dto: UpdateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const cleanParcelId = this.assertUuid(parcelId, 'land parcel');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<{
        id: string;
        farm_id: string;
        display_alias: string;
        survey_gat_number: string;
        lifecycle_status: ParcelLifecycleStatus;
        registry_verification_level: LandParcelResponseDto['registryVerificationLevel'];
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_discrepancy_acknowledged: boolean;
        area_validation_status: LandParcelResponseDto['areaValidationStatus'];
        boundary_geojson: GeoJsonMultiPolygon;
        bbox_min_lon: string;
        bbox_min_lat: string;
        bbox_max_lon: string;
        bbox_max_lat: string;
        dispute_reason: string | null;
      }>(
        `SELECT * FROM public.land_parcels WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanParcelId]
      );

      const curr = existingRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PARCEL_NOT_FOUND',
          title: 'Land Parcel Not Found',
          farmerFriendlyDetail: 'The requested land parcel was not found.',
        });
      }

      await this.assertFarmAccessPermission(
        tx,
        actor,
        curr.farm_id,
        'MODIFY_OPERATIONAL'
      );

      if (curr.lifecycle_status === 'ARCHIVED') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PARCEL_ARCHIVED_IMMUTABLE',
          title: 'Archived Parcel Cannot Be Modified',
          farmerFriendlyDetail:
            'This land parcel has been archived and is no longer active for farm operations.',
        });
      }

      const nextLifecycle: ParcelLifecycleStatus =
        dto.targetLifecycleStatus ?? curr.lifecycle_status;
      const allowedTargets =
        PARCEL_LIFECYCLE_TRANSITIONS[curr.lifecycle_status];
      if (!allowedTargets.has(nextLifecycle)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_PARCEL_LIFECYCLE_TRANSITION',
          title: 'Status Change Not Allowed',
          farmerFriendlyDetail: `A land parcel cannot move directly from ${curr.lifecycle_status} to ${nextLifecycle}.`,
        });
      }

      if (
        nextLifecycle === 'DISPUTED' &&
        (!dto.disputeReason || dto.disputeReason.trim().length < 5)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_PARCEL_DISPUTE_REASON_REQUIRED',
          title: 'Please Describe the Dispute',
          farmerFriendlyDetail:
            'When marking a land parcel as disputed, please provide a short note explaining the boundary or ownership concern.',
        });
      }

      let nextDeclaredArea =
        dto.declaredAreaHectares !== undefined
          ? dto.declaredAreaHectares
          : Number(curr.declared_area_hectares);
      let nextComputedArea = Number(curr.computed_area_hectares);
      let nextDiscrepancyPct = Number(curr.area_discrepancy_pct);
      let nextAck =
        dto.areaDiscrepancyAcknowledged ?? curr.area_discrepancy_acknowledged;
      let nextValidationStatus = curr.area_validation_status;
      let nextBoundary = curr.boundary_geojson;
      let minLon = Number(curr.bbox_min_lon);
      let minLat = Number(curr.bbox_min_lat);
      let maxLon = Number(curr.bbox_max_lon);
      let maxLat = Number(curr.bbox_max_lat);

      if (dto.boundaryGeoJson || dto.declaredAreaHectares !== undefined) {
        const spatial = this.spatialValidator.validateParcelOrFarmBoundary({
          boundary: dto.boundaryGeoJson ?? curr.boundary_geojson,
          declaredAreaHectares: nextDeclaredArea,
          areaDiscrepancyAcknowledged: nextAck,
          ownerOverrideReason: dto.ownerOverrideReason,
          entityLabel: 'land parcel',
        });
        nextDeclaredArea = spatial.declaredAreaHectares;
        nextComputedArea = spatial.computedAreaHectares;
        nextDiscrepancyPct = spatial.areaDiscrepancyPct;
        nextValidationStatus = spatial.areaValidationStatus;
        nextBoundary = spatial.normalizedGeoJson;
        minLon = spatial.boundingBox.minLon;
        minLat = spatial.boundingBox.minLat;
        maxLon = spatial.boundingBox.maxLon;
        maxLat = spatial.boundingBox.maxLat;
      }

      const isVerified = nextLifecycle === 'VERIFIED';
      const nextRegistryLevel =
        dto.registryVerificationLevel ??
        (isVerified && curr.registry_verification_level === 'USER_DECLARED_ONLY'
          ? 'DOCUMENTARY_EVIDENCE_ATTACHED'
          : curr.registry_verification_level);

      const updateRes = await tx.query<{
        id: string;
        farm_id: string;
        public_display_id: string;
        parcel_code: string;
        display_alias: string;
        survey_gat_number: string;
        state_code: string;
        district_name: string;
        taluka_name: string;
        village_name: string;
        lifecycle_status: ParcelLifecycleStatus;
        registry_verification_level: LandParcelResponseDto['registryVerificationLevel'];
        operational_control_user_id: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_validation_status: LandParcelResponseDto['areaValidationStatus'];
        marketplace_eligible: boolean;
        certification_eligible: boolean;
        standalone_estate_eligible: boolean;
        dispute_reason: string | null;
        boundary_geojson: GeoJsonMultiPolygon;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `UPDATE public.land_parcels
         SET display_alias = $3,
             survey_gat_number = $4,
             lifecycle_status = $5,
             registry_verification_level = $6,
             declared_area_hectares = $7,
             computed_area_hectares = $8,
             area_discrepancy_pct = $9,
             area_discrepancy_acknowledged = $10,
             area_validation_status = $11,
             boundary_geojson = $12::JSONB,
             bbox_min_lon = $13,
             bbox_min_lat = $14,
             bbox_max_lon = $15,
             bbox_max_lat = $16,
             marketplace_eligible = $17,
             certification_eligible = $18,
             standalone_estate_eligible = $19,
             dispute_reason = $20,
             version = version + 1,
             updated_at = clock_timestamp(),
             archived_at = COALESCE($21::TIMESTAMPTZ, archived_at)
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanParcelId,
          dto.parcelName
            ? this.assertNonEmptyText(dto.parcelName, 'parcel name')
            : curr.display_alias,
          dto.surveyOrGatNumber
            ? this.assertNonEmptyText(
                dto.surveyOrGatNumber,
                'survey/gat number',
                64
              )
            : curr.survey_gat_number,
          nextLifecycle,
          nextRegistryLevel,
          nextDeclaredArea,
          nextComputedArea,
          nextDiscrepancyPct,
          Boolean(nextAck),
          nextValidationStatus,
          JSON.stringify(nextBoundary),
          minLon,
          minLat,
          maxLon,
          maxLat,
          isVerified,
          isVerified,
          isVerified,
          nextLifecycle === 'DISPUTED'
            ? dto.disputeReason?.trim() || curr.dispute_reason
            : null,
          nextLifecycle === 'ARCHIVED' ? new Date().toISOString() : null,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PARCEL',
        entityId: cleanParcelId,
        actionType: 'PARCEL_UPDATED',
        summaryText: `Parcel status updated to ${nextLifecycle}`,
        payload: {
          previousStatus: curr.lifecycle_status,
          nextLifecycle,
          isVerified,
        },
      });

      const rels = await this.loadParcelRelationships(
        tx,
        actor.tenantId,
        cleanParcelId
      );
      const mapped = this.mapParcelRowToDto(
        updateRes.rows[0],
        rels,
        actor.locale
      );

      let feedbackKey:
        | 'PARCEL_VERIFIED_SUCCESS'
        | 'PARCEL_DISPUTED_RESTRICTED'
        | 'PARCEL_SAVED_PROVISIONAL'
        | 'PARCEL_SAVED_DRAFT' = 'PARCEL_SAVED_DRAFT';
      if (nextLifecycle === 'VERIFIED') {
        feedbackKey = 'PARCEL_VERIFIED_SUCCESS';
      } else if (nextLifecycle === 'DISPUTED') {
        feedbackKey = 'PARCEL_DISPUTED_RESTRICTED';
      } else if (nextLifecycle === 'PROVISIONAL') {
        feedbackKey = 'PARCEL_SAVED_PROVISIONAL';
      }

      return {
        ...mapped,
        feedback: buildFarmerFeedback(feedbackKey, actor.locale),
      };
    });
  }

  /**
   * Domain Gate for Eligibility Checks (Section 7 Parcel Lifecycle Rules):
   * Provisional, Draft, Disputed, and Archived parcels are strictly blocked from
   * marketplace listing, organic certification, or standalone estate activation.
   */
  public async assertParcelEligibleForAdvancedWorkflow(
    actor: RequestActorContext,
    parcelId: string,
    workflow:
      | 'MARKETPLACE_LISTING'
      | 'ORGANIC_CERTIFICATION'
      | 'STANDALONE_ESTATE_ACTIVATION'
  ): Promise<{ eligible: true; parcelId: string; lifecycleStatus: 'VERIFIED' }> {
    const parcel = await this.getLandParcelById(actor, parcelId);

    if (parcel.lifecycleStatus !== 'VERIFIED') {
      const workflowLabel =
        workflow === 'MARKETPLACE_LISTING'
          ? 'marketplace selling'
          : workflow === 'ORGANIC_CERTIFICATION'
            ? 'organic certification'
            : 'dedicated estate activation';

      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_PARCEL_VERIFICATION_REQUIRED_FOR_WORKFLOW',
        title: 'Land Parcel Verification Required',
        farmerFriendlyDetail: `Your land parcel "${parcel.parcelName}" is currently in ${parcel.lifecycleStatus} status. You can use it for daily farm and plot activities, but ${workflowLabel} requires the parcel to be VERIFIED first.`,
      });
    }

    return {
      eligible: true,
      parcelId: parcel.parcelId,
      lifecycleStatus: 'VERIFIED',
    };
  }

  public async addLandRelationship(
    actor: RequestActorContext,
    parcelId: string,
    dto: AddLandRelationshipRequestDto
  ): Promise<LandRelationshipResponseDto> {
    const cleanParcelId = this.assertUuid(parcelId, 'land parcel');
    const holderDisplayName = this.assertNonEmptyText(
      dto.holderDisplayName,
      'landholder name'
    );

    if (
      !Number.isFinite(dto.ownershipSharePct) ||
      dto.ownershipSharePct <= 0 ||
      dto.ownershipSharePct > 100
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_OWNERSHIP_SHARE_PCT',
        title: 'Invalid Ownership Share',
        farmerFriendlyDetail:
          'Please enter an ownership share percentage between 0.01% and 100%.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const parcelRes = await tx.query<{ farm_id: string }>(
        'SELECT farm_id FROM public.land_parcels WHERE tenant_id = $1::UUID AND id = $2::UUID',
        [actor.tenantId, cleanParcelId]
      );
      if (!parcelRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PARCEL_NOT_FOUND',
          title: 'Land Parcel Not Found',
          farmerFriendlyDetail: 'The specified land parcel was not found.',
        });
      }

      await this.assertFarmAccessPermission(
        tx,
        actor,
        parcelRes.rows[0].farm_id,
        'MODIFY_OPERATIONAL'
      );

      const relationshipId = generateUuidV7();
      const holderUserId = dto.holderUserId
        ? this.assertUuid(dto.holderUserId, 'landholder user')
        : null;
      const grantsOperational = Boolean(dto.grantsOperationalAccess);
      const grantsFinancial = Boolean(dto.grantsFinancialAccess);

      await tx.query(
        `INSERT INTO public.land_relationships (
          id, tenant_id, land_parcel_id, holder_user_id, holder_display_name,
          relationship_type, ownership_share_pct, grants_operational_access,
          grants_financial_access, verification_status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, $6, $7, $8, $9, 'PENDING_DOCS')`,
        [
          relationshipId,
          actor.tenantId,
          cleanParcelId,
          holderUserId,
          holderDisplayName,
          dto.relationshipType,
          Number(dto.ownershipSharePct.toFixed(2)),
          grantsOperational,
          grantsFinancial,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'RELATIONSHIP',
        entityId: relationshipId,
        actionType: 'LAND_RELATIONSHIP_ADDED',
        summaryText: `Added ${dto.relationshipType} (${dto.ownershipSharePct}%) for ${holderDisplayName}`,
        payload: {
          parcelId: cleanParcelId,
          holderUserId,
          grantsOperational,
          grantsFinancial,
        },
      });

      return {
        relationshipId,
        parcelId: cleanParcelId,
        holderUserId,
        holderDisplayName,
        relationshipType: dto.relationshipType,
        ownershipSharePct: Number(dto.ownershipSharePct.toFixed(2)),
        grantsOperationalAccess: grantsOperational,
        grantsFinancialAccess: grantsFinancial,
        verificationStatus: 'PENDING_DOCS',
      };
    });
  }

  // ============================================================================
  // 4. PLOT CRUD & SPATIAL CONTAINMENT / SIBLING-OVERLAP VALIDATION
  // ============================================================================
  public async createPlot(
    actor: RequestActorContext,
    dto: CreatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const cleanFarmId = this.assertUuid(dto.farmId, 'farm');
    const cleanParcelId = this.assertUuid(dto.parcelId, 'land parcel');
    const plotName = this.assertNonEmptyText(dto.plotName, 'plot name');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MODIFY_OPERATIONAL'
      );

      // Load parent LandParcel to verify lifecycle status and parent boundary
      const parcelRes = await tx.query<{
        id: string;
        farm_id: string;
        state_code: string;
        lifecycle_status: ParcelLifecycleStatus;
        boundary_geojson: GeoJsonMultiPolygon;
      }>(
        `SELECT id, farm_id, state_code, lifecycle_status, boundary_geojson
         FROM public.land_parcels
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanParcelId]
      );

      const parcel = parcelRes.rows[0];
      if (!parcel || parcel.farm_id !== cleanFarmId) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PARCEL_NOT_FOUND',
          title: 'Land Parcel Not Found in Farm',
          farmerFriendlyDetail:
            'Please select a valid land parcel belonging to this farm.',
        });
      }

      // Section 7 Parcel Lifecycle Rules: Disputed and Archived parcels cannot accept new plots
      if (
        parcel.lifecycle_status === 'DISPUTED' ||
        parcel.lifecycle_status === 'ARCHIVED'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PARCEL_LIFECYCLE_BLOCKS_PLOT_CREATION',
          title: 'Cannot Add Plot to Restricted Land Parcel',
          farmerFriendlyDetail:
            parcel.lifecycle_status === 'DISPUTED'
              ? 'This land parcel is currently under dispute review. New cultivation plots cannot be added until the dispute is resolved.'
              : 'This land parcel is archived and inactive. Please select an active land parcel.',
        });
      }

      // Load active sibling plots in the same farm for 2D overlap/duplicate/nesting validation
      const siblingRes = await tx.query<{
        id: string;
        display_alias: string;
        boundary_geojson: GeoJsonPolygon;
      }>(
        `SELECT id, display_alias, boundary_geojson
         FROM public.plots
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND plot_status <> 'ARCHIVED'`,
        [actor.tenantId, cleanFarmId]
      );

      const spatial = this.spatialValidator.validatePlotBoundary({
        boundary: dto.boundaryGeoJson,
        declaredAreaHectares: dto.declaredAreaHectares,
        areaDiscrepancyAcknowledged: dto.areaDiscrepancyAcknowledged,
        ownerOverrideReason: dto.ownerOverrideReason,
        parentParcelBoundary: parcel.boundary_geojson,
        existingSiblingPlotBoundaries: siblingRes.rows.map((s) => ({
          plotId: s.id,
          plotDisplayAlias: s.display_alias,
          boundary: s.boundary_geojson,
        })),
      });

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      const plotId = generateUuidV7();
      const plotCode =
        dto.plotCode?.trim().toUpperCase() ||
        `PLT-${plotId.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        parcel.state_code,
        'PLT',
        plotId
      );

      const plotStatus: PlotLifecycleStatus = dto.initialStatus ?? 'ACTIVE';
      const soilType = dto.soilType?.trim() || 'BLACK_COTTON_REGUR';
      const irrigationSource =
        dto.irrigationSource?.trim() || 'DRIP_IRRIGATION';
      const slopeCategory = dto.slopeCategory?.trim() || 'FLAT_0_TO_2_PCT';

      const insertRes = await tx.query<{
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `INSERT INTO public.plots (
          id, tenant_id, farm_id, land_parcel_id, plot_code, public_display_id, display_alias,
          plot_status, soil_type, irrigation_source, slope_category,
          declared_area_hectares, computed_area_hectares, area_discrepancy_pct,
          area_discrepancy_acknowledged, area_validation_status,
          boundary_geojson, bbox_min_lon, bbox_min_lat, bbox_max_lon, bbox_max_lat
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, $6, $7,
          $8, $9, $10, $11,
          $12, $13, $14,
          $15, $16,
          $17::JSONB, $18, $19, $20, $21
        ) RETURNING created_at, updated_at`,
        [
          plotId,
          actor.tenantId,
          cleanFarmId,
          cleanParcelId,
          plotCode,
          publicDisplayId,
          plotName,
          plotStatus,
          soilType,
          irrigationSource,
          slopeCategory,
          spatial.declaredAreaHectares,
          spatial.computedAreaHectares,
          spatial.areaDiscrepancyPct,
          Boolean(dto.areaDiscrepancyAcknowledged),
          spatial.areaValidationStatus,
          JSON.stringify(spatial.normalizedGeoJson),
          spatial.boundingBox.minLon,
          spatial.boundingBox.minLat,
          spatial.boundingBox.maxLon,
          spatial.boundingBox.maxLat,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PLOT',
        entityId: plotId,
        actionType: 'PLOT_CREATED',
        summaryText: `Created cultivation plot "${plotName}" (${spatial.computedAreaHectares} ha)`,
        payload: {
          plotCode,
          farmId: cleanFarmId,
          parcelId: cleanParcelId,
          computedAreaHectares: spatial.computedAreaHectares,
        },
      });

      return {
        plotId,
        farmId: cleanFarmId,
        parcelId: cleanParcelId,
        publicDisplayId,
        plotCode,
        plotName,
        plotStatus,
        farmerFriendlyStatusLabel:
          plotStatus === 'ACTIVE'
            ? 'Ready for Cultivation'
            : plotStatus === 'FALLOW'
              ? 'Resting / Fallow'
              : 'Draft Plot',
        soilType,
        irrigationSource,
        slopeCategory,
        declaredAreaHectares: spatial.declaredAreaHectares,
        computedAreaHectares: spatial.computedAreaHectares,
        areaDiscrepancyPct: spatial.areaDiscrepancyPct,
        areaValidationStatus: spatial.areaValidationStatus,
        boundaryGeoJson: spatial.normalizedGeoJson,
        createdAtIso: new Date(insertRes.rows[0].created_at).toISOString(),
        updatedAtIso: new Date(insertRes.rows[0].updated_at).toISOString(),
        feedback: buildFarmerFeedback('PLOT_SAVED_SUCCESS', actor.locale),
      };
    });
  }

  public async getPlotById(
    actor: RequestActorContext,
    plotId: string
  ): Promise<PlotResponseDto> {
    const cleanPlotId = this.assertUuid(plotId, 'plot');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembership(tx, actor);

      const res = await tx.query<{
        id: string;
        farm_id: string;
        land_parcel_id: string;
        public_display_id: string;
        plot_code: string;
        display_alias: string;
        plot_status: PlotLifecycleStatus;
        soil_type: string;
        irrigation_source: string;
        slope_category: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_validation_status: PlotResponseDto['areaValidationStatus'];
        boundary_geojson: GeoJsonPolygon;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.plots WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanPlotId]
      );

      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PLOT_NOT_FOUND',
          title: 'Plot Not Found',
          farmerFriendlyDetail:
            'The requested cultivation plot could not be found in your workspace.',
        });
      }

      return this.mapPlotRowToDto(row);
    });
  }

  public async listPlots(
    actor: RequestActorContext,
    filters: { farmId?: string; parcelId?: string },
    page = 1,
    pageSize = 20
  ): Promise<PaginatedListResponse<PlotResponseDto>> {
    const safePage = Math.max(1, page);
    const safePageSize = Math.min(100, Math.max(1, pageSize));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembership(tx, actor);

      const params: unknown[] = [actor.tenantId];
      let filterSql = 'WHERE tenant_id = $1::UUID';

      if (filters.farmId) {
        params.push(this.assertUuid(filters.farmId, 'farm'));
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      }
      if (filters.parcelId) {
        params.push(this.assertUuid(filters.parcelId, 'land parcel'));
        filterSql += ` AND land_parcel_id = $${params.length}::UUID`;
      }

      const countRes = await tx.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM public.plots ${filterSql}`,
        params
      );
      const totalCount = Number.parseInt(countRes.rows[0]?.total ?? '0', 10);

      const rowsRes = await tx.query<{
        id: string;
        farm_id: string;
        land_parcel_id: string;
        public_display_id: string;
        plot_code: string;
        display_alias: string;
        plot_status: PlotLifecycleStatus;
        soil_type: string;
        irrigation_source: string;
        slope_category: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_validation_status: PlotResponseDto['areaValidationStatus'];
        boundary_geojson: GeoJsonPolygon;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `SELECT * FROM public.plots
         ${filterSql}
         ORDER BY created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, safePageSize, offset]
      );

      return {
        items: rowsRes.rows.map((r) => this.mapPlotRowToDto(r)),
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updatePlot(
    actor: RequestActorContext,
    plotId: string,
    dto: UpdatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const cleanPlotId = this.assertUuid(plotId, 'plot');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<{
        id: string;
        farm_id: string;
        land_parcel_id: string;
        display_alias: string;
        plot_status: PlotLifecycleStatus;
        soil_type: string;
        irrigation_source: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_discrepancy_acknowledged: boolean;
        area_validation_status: PlotResponseDto['areaValidationStatus'];
        boundary_geojson: GeoJsonPolygon;
        bbox_min_lon: string;
        bbox_min_lat: string;
        bbox_max_lon: string;
        bbox_max_lat: string;
      }>(
        `SELECT * FROM public.plots WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanPlotId]
      );

      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PLOT_NOT_FOUND',
          title: 'Plot Not Found',
          farmerFriendlyDetail: 'The requested cultivation plot was not found.',
        });
      }

      await this.assertFarmAccessPermission(
        tx,
        actor,
        curr.farm_id,
        'MODIFY_OPERATIONAL'
      );

      let nextDeclared =
        dto.declaredAreaHectares ?? Number(curr.declared_area_hectares);
      let nextComputed = Number(curr.computed_area_hectares);
      let nextDiscrepancy = Number(curr.area_discrepancy_pct);
      let nextAck =
        dto.areaDiscrepancyAcknowledged ?? curr.area_discrepancy_acknowledged;
      let nextValStatus = curr.area_validation_status;
      let nextBoundary = curr.boundary_geojson;
      let minLon = Number(curr.bbox_min_lon);
      let minLat = Number(curr.bbox_min_lat);
      let maxLon = Number(curr.bbox_max_lon);
      let maxLat = Number(curr.bbox_max_lat);

      if (dto.boundaryGeoJson || dto.declaredAreaHectares !== undefined) {
        const parcelRes = await tx.query<{
          boundary_geojson: GeoJsonMultiPolygon;
        }>(
          `SELECT boundary_geojson FROM public.land_parcels WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, curr.land_parcel_id]
        );
        const siblingRes = await tx.query<{
          id: string;
          display_alias: string;
          boundary_geojson: GeoJsonPolygon;
        }>(
          `SELECT id, display_alias, boundary_geojson
           FROM public.plots
           WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND id <> $3::UUID AND plot_status <> 'ARCHIVED'`,
          [actor.tenantId, curr.farm_id, cleanPlotId]
        );

        const spatial = this.spatialValidator.validatePlotBoundary({
          boundary: dto.boundaryGeoJson ?? curr.boundary_geojson,
          declaredAreaHectares: nextDeclared,
          areaDiscrepancyAcknowledged: nextAck,
          ownerOverrideReason: dto.ownerOverrideReason,
          parentParcelBoundary: parcelRes.rows[0].boundary_geojson,
          existingSiblingPlotBoundaries: siblingRes.rows.map((s) => ({
            plotId: s.id,
            plotDisplayAlias: s.display_alias,
            boundary: s.boundary_geojson,
          })),
        });

        nextDeclared = spatial.declaredAreaHectares;
        nextComputed = spatial.computedAreaHectares;
        nextDiscrepancy = spatial.areaDiscrepancyPct;
        nextValStatus = spatial.areaValidationStatus;
        nextBoundary = spatial.normalizedGeoJson;
        minLon = spatial.boundingBox.minLon;
        minLat = spatial.boundingBox.minLat;
        maxLon = spatial.boundingBox.maxLon;
        maxLat = spatial.boundingBox.maxLat;
      }

      const nextStatus: PlotLifecycleStatus =
        dto.plotStatus ?? curr.plot_status;

      const updateRes = await tx.query<{
        id: string;
        farm_id: string;
        land_parcel_id: string;
        public_display_id: string;
        plot_code: string;
        display_alias: string;
        plot_status: PlotLifecycleStatus;
        soil_type: string;
        irrigation_source: string;
        slope_category: string;
        declared_area_hectares: string;
        computed_area_hectares: string;
        area_discrepancy_pct: string;
        area_validation_status: PlotResponseDto['areaValidationStatus'];
        boundary_geojson: GeoJsonPolygon;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `UPDATE public.plots
         SET display_alias = $3,
             plot_status = $4,
             soil_type = $5,
             irrigation_source = $6,
             declared_area_hectares = $7,
             computed_area_hectares = $8,
             area_discrepancy_pct = $9,
             area_discrepancy_acknowledged = $10,
             area_validation_status = $11,
             boundary_geojson = $12::JSONB,
             bbox_min_lon = $13,
             bbox_min_lat = $14,
             bbox_max_lon = $15,
             bbox_max_lat = $16,
             version = version + 1,
             updated_at = clock_timestamp(),
             archived_at = COALESCE($17::TIMESTAMPTZ, archived_at)
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanPlotId,
          dto.plotName
            ? this.assertNonEmptyText(dto.plotName, 'plot name')
            : curr.display_alias,
          nextStatus,
          dto.soilType?.trim() || curr.soil_type,
          dto.irrigationSource?.trim() || curr.irrigation_source,
          nextDeclared,
          nextComputed,
          nextDiscrepancy,
          Boolean(nextAck),
          nextValStatus,
          JSON.stringify(nextBoundary),
          minLon,
          minLat,
          maxLon,
          maxLat,
          nextStatus === 'ARCHIVED' ? new Date().toISOString() : null,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PLOT',
        entityId: cleanPlotId,
        actionType: 'PLOT_UPDATED',
        summaryText: `Updated plot "${updateRes.rows[0].display_alias}"`,
        payload: { nextStatus, nextComputed },
      });

      const mapped = this.mapPlotRowToDto(updateRes.rows[0]);
      return {
        ...mapped,
        feedback: buildFarmerFeedback('PLOT_SAVED_SUCCESS', actor.locale),
      };
    });
  }

  // ============================================================================
  // INTERNAL ROW MAPPERS
  // ============================================================================
  private async loadParcelRelationships(
    tx: TenantTransactionClient,
    tenantId: string,
    parcelId: string
  ): Promise<LandRelationshipResponseDto[]> {
    const res = await tx.query<{
      id: string;
      land_parcel_id: string;
      holder_user_id: string | null;
      holder_display_name: string;
      relationship_type: LandRelationshipResponseDto['relationshipType'];
      ownership_share_pct: string;
      grants_operational_access: boolean;
      grants_financial_access: boolean;
      verification_status: string;
    }>(
      `SELECT * FROM public.land_relationships
       WHERE tenant_id = $1::UUID AND land_parcel_id = $2::UUID
       ORDER BY created_at ASC`,
      [tenantId, parcelId]
    );

    return res.rows.map((r) => ({
      relationshipId: r.id,
      parcelId: r.land_parcel_id,
      holderUserId: r.holder_user_id,
      holderDisplayName: r.holder_display_name,
      relationshipType: r.relationship_type,
      ownershipSharePct: Number(r.ownership_share_pct),
      grantsOperationalAccess: Boolean(r.grants_operational_access),
      grantsFinancialAccess: Boolean(r.grants_financial_access),
      verificationStatus: r.verification_status,
    }));
  }

  private mapFarmRowToDto(row: {
    id: string;
    public_display_id: string;
    farm_code: string;
    display_alias: string;
    primary_owner_user_id: string | null;
    primary_operator_user_id: string;
    state_code: string;
    district_name: string;
    taluka_name: string;
    village_name: string;
    center_latitude: string | null;
    center_longitude: string | null;
    declared_area_hectares: string;
    computed_area_hectares: string | null;
    farm_status: FarmLifecycleStatus;
    boundary_geojson: GeoJsonMultiPolygon | null;
    notes: string | null;
    created_at: Date | string;
    updated_at: Date | string;
  }): FarmResponseDto {
    return {
      farmId: row.id,
      publicDisplayId: row.public_display_id,
      farmCode: row.farm_code,
      farmName: row.display_alias,
      primaryOwnerUserId: row.primary_owner_user_id,
      primaryOperatorUserId: row.primary_operator_user_id,
      location: {
        stateCode: row.state_code,
        districtName: row.district_name,
        talukaName: row.taluka_name,
        villageName: row.village_name,
        centerLatitude:
          row.center_latitude !== null ? Number(row.center_latitude) : null,
        centerLongitude:
          row.center_longitude !== null ? Number(row.center_longitude) : null,
      },
      declaredAreaHectares: Number(row.declared_area_hectares),
      computedAreaHectares:
        row.computed_area_hectares !== null
          ? Number(row.computed_area_hectares)
          : null,
      farmStatus: row.farm_status,
      statusLabel:
        row.farm_status === 'ACTIVE'
          ? 'Active Farm'
          : row.farm_status === 'ARCHIVED'
            ? 'Archived Farm'
            : 'Setup in Progress',
      boundaryGeoJson: row.boundary_geojson,
      notes: row.notes,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
    };
  }

  private mapParcelRowToDto(
    row: {
      id: string;
      farm_id: string;
      public_display_id: string;
      parcel_code: string;
      display_alias: string;
      survey_gat_number: string;
      state_code: string;
      district_name: string;
      taluka_name: string;
      village_name: string;
      lifecycle_status: ParcelLifecycleStatus;
      registry_verification_level: LandParcelResponseDto['registryVerificationLevel'];
      operational_control_user_id: string;
      declared_area_hectares: string;
      computed_area_hectares: string;
      area_discrepancy_pct: string;
      area_validation_status: LandParcelResponseDto['areaValidationStatus'];
      marketplace_eligible: boolean;
      certification_eligible: boolean;
      standalone_estate_eligible: boolean;
      dispute_reason: string | null;
      boundary_geojson: GeoJsonMultiPolygon;
      created_at: Date | string;
      updated_at: Date | string;
    },
    relationships: readonly LandRelationshipResponseDto[],
    locale: SupportedFarmerLocale
  ): LandParcelResponseDto {
    const canOperate =
      row.lifecycle_status === 'DRAFT' ||
      row.lifecycle_status === 'PROVISIONAL' ||
      row.lifecycle_status === 'VERIFIED';

    return {
      parcelId: row.id,
      farmId: row.farm_id,
      publicDisplayId: row.public_display_id,
      parcelCode: row.parcel_code,
      parcelName: row.display_alias,
      surveyOrGatNumber: row.survey_gat_number,
      location: {
        stateCode: row.state_code,
        districtName: row.district_name,
        talukaName: row.taluka_name,
        villageName: row.village_name,
      },
      lifecycleStatus: row.lifecycle_status,
      farmerFriendlyStatusBadge: formatParcelFarmerBadge(
        row.lifecycle_status,
        locale
      ),
      registryVerificationLevel: row.registry_verification_level,
      legalTitleDisclaimer:
        'OPERATIONAL_AND_REVENUE_RECORD_MATCH_ONLY_NOT_JUDICIAL_TITLE',
      operationalControlUserId: row.operational_control_user_id,
      declaredAreaHectares: Number(row.declared_area_hectares),
      computedAreaHectares: Number(row.computed_area_hectares),
      areaDiscrepancyPct: Number(row.area_discrepancy_pct),
      areaValidationStatus: row.area_validation_status,
      eligibility: {
        canAddPlotsAndFarmOperations: canOperate,
        marketplaceListingEligible: Boolean(row.marketplace_eligible),
        organicCertificationEligible: Boolean(row.certification_eligible),
        standaloneEstateActivationEligible: Boolean(
          row.standalone_estate_eligible
        ),
      },
      disputeReason: row.dispute_reason,
      boundaryGeoJson: row.boundary_geojson,
      relationships,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
    };
  }

  private mapPlotRowToDto(row: {
    id: string;
    farm_id: string;
    land_parcel_id: string;
    public_display_id: string;
    plot_code: string;
    display_alias: string;
    plot_status: PlotLifecycleStatus;
    soil_type: string;
    irrigation_source: string;
    slope_category: string;
    declared_area_hectares: string;
    computed_area_hectares: string;
    area_discrepancy_pct: string;
    area_validation_status: PlotResponseDto['areaValidationStatus'];
    boundary_geojson: GeoJsonPolygon;
    created_at: Date | string;
    updated_at: Date | string;
  }): PlotResponseDto {
    return {
      plotId: row.id,
      farmId: row.farm_id,
      parcelId: row.land_parcel_id,
      publicDisplayId: row.public_display_id,
      plotCode: row.plot_code,
      plotName: row.display_alias,
      plotStatus: row.plot_status,
      farmerFriendlyStatusLabel:
        row.plot_status === 'ACTIVE'
          ? 'Ready for Cultivation'
          : row.plot_status === 'FALLOW'
            ? 'Resting / Fallow'
            : row.plot_status === 'ARCHIVED'
              ? 'Archived Plot'
              : 'Draft Plot',
      soilType: row.soil_type,
      irrigationSource: row.irrigation_source,
      slopeCategory: row.slope_category,
      declaredAreaHectares: Number(row.declared_area_hectares),
      computedAreaHectares: Number(row.computed_area_hectares),
      areaDiscrepancyPct: Number(row.area_discrepancy_pct),
      areaValidationStatus: row.area_validation_status,
      boundaryGeoJson: row.boundary_geojson,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
    };
  }
}
