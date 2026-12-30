import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  DatabaseFoundationService,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationAdapterError } from '../../integrations/errors/integration-adapter.error';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  buildFarmerFeedback,
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import {
  buildPublicDisplayId,
  generateUuidV7,
} from '../common/uuidv7.util';
import { SubscriptionEntitlementService } from './subscription-entitlement.service';
import {
  AddFarmStaffMemberRequestDto,
  AddLandRelationshipRequestDto,
  AssignFarmManagementRequestDto,
  AuthenticatedFarmerSessionResponseDto,
  AuthorizedFarmSummaryDto,
  AuthorizedWorkspaceSummaryDto,
  BootstrapFarmerWorkspaceRequestDto,
  CreateAdditionalWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  DomainRole,
  FarmerUserAccountResponseDto,
  FarmerWorkspaceBootstrapResponseDto,
  FarmLifecycleStatus,
  FarmManagementAssignmentResponseDto,
  FarmResponseDto,
  FarmStaffAssignmentRole,
  FarmStaffMemberResponseDto,
  FarmUserPermissionsDto,
  LandParcelResponseDto,
  LandRelationshipResponseDto,
  PaginatedListResponse,
  ParcelLifecycleStatus,
  PlotLifecycleStatus,
  PlotResponseDto,
  RegisterTenantMemberRequestDto,
  RequestActorContext,
  RequestLoginOtpDto,
  RequestLoginOtpResponseDto,
  SelectActiveFarmRequestDto,
  SwitchWorkspaceRequestDto,
  UpdateFarmRequestDto,
  UpdateFarmStaffAssignmentRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
  VerifyLoginOtpDto,
  VoiceTranscribeRequestDto,
  VoiceTranscribeResponseDto,
} from '../dto/core-domain.dto';
import {
  GeoJsonMultiPolygon,
  GeoJsonPolygon,
  GeospatialValidationService,
  SupportedAreaUnit,
} from '../spatial/geospatial-validation.service';
import { validateKrishiSetuNumericField } from '../../../shared/validation/krishisetu-numeric-validation';
import {
  buildDuplicatePlotNameErrorMessage,
  computeCanonicalPlotNameKey,
  MobileIdentityReconciliationReport,
  normalizeAndValidateIndianMobileE164,
  reconcileAndAuditMobileIdentities,
  validateAndNormalizeFarmName,
  validateAndNormalizePlotName,
} from '../../../shared/validation/krishisetu-identity-and-name-validation';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const E164_INDIA_PHONE_REGEX = /^\+91[6-9]\d{9}$/;
const GLOBAL_AUTH_OTP_TENANT_ID = '00000000-0000-7000-8000-000000000001';
const DEFAULT_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

const PARCEL_LIFECYCLE_TRANSITIONS: Readonly<
  Record<ParcelLifecycleStatus, ReadonlySet<ParcelLifecycleStatus>>
> = {
  DRAFT: new Set(['DRAFT', 'PROVISIONAL', 'VERIFIED', 'ARCHIVED']),
  PROVISIONAL: new Set(['PROVISIONAL', 'VERIFIED', 'DISPUTED', 'ARCHIVED']),
  VERIFIED: new Set(['VERIFIED', 'DISPUTED', 'ARCHIVED']),
  DISPUTED: new Set(['DISPUTED', 'PROVISIONAL', 'VERIFIED', 'ARCHIVED']),
  ARCHIVED: new Set(['ARCHIVED']),
};

export function formatFarmRoleLabel(
  role: string,
  locale: SupportedFarmerLocale = 'en'
): string {
  const labels: Record<string, Record<SupportedFarmerLocale, string>> = {
    FARM_OWNER: {
      en: 'Farm Owner',
      hi: 'खेत मालिक (Farm Owner)',
      mr: 'शेत मालक (Farm Owner)',
    },
    FARM_OPERATOR: {
      en: 'Farm Owner / Operator',
      hi: 'खेत संचालक / मालिक',
      mr: 'शेत चालक / मालक',
    },
    FAMILY_MEMBER: {
      en: 'Family Member',
      hi: 'परिवार सदस्य',
      mr: 'कुटुंब सदस्य',
    },
    FARM_MANAGER: {
      en: 'Farm Manager',
      hi: 'खेत प्रबंधक (मुकादम / मैनेजर)',
      mr: 'शेत व्यवस्थापक (मुकादम / मॅनेजर)',
    },
    WORKER: {
      en: 'Farm Worker / Servant',
      hi: 'खेत कामगार / सेवक',
      mr: 'शेत कामगार / गडी',
    },
    LAND_OWNER: {
      en: 'Landowner (Record Holder)',
      hi: 'ज़मीन मालिक (रिकॉर्ड धारक)',
      mr: 'जमीन मालक (७/१२ धारक)',
    },
    VIEWER: {
      en: 'View Only',
      hi: 'केवल देखने की अनुमति',
      mr: 'फक्त पाहण्याची परवानगी',
    },
  };
  return labels[role]?.[locale] ?? labels[role]?.en ?? role;
}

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

export function normalizeIndianMobilePhoneE164(
  phoneRaw: string | undefined | null,
  locale: SupportedFarmerLocale = 'en'
): string {
  const result = normalizeAndValidateIndianMobileE164(phoneRaw, locale);
  if (!result.valid || !result.phoneE164) {
    throwFarmerDomainError({
      status: HttpStatus.BAD_REQUEST,
      errorCode: 'ERR_INVALID_PHONE_NUMBER',
      title: result.title ?? 'Invalid Mobile Number',
      farmerFriendlyDetail:
        result.farmerFriendlyMessage ??
        'Please enter a valid 10-digit Indian mobile number starting with +91 (digits 6-9).',
    });
  }
  return result.phoneE164;
}

/**
 * WU-P0-31, GC-01, GC-03 & GC-04 Core Domain & Persistence Service
 * - Executes all queries inside `DatabaseFoundationService.withTenantTransaction(tenantId)`
 *   under the least-privilege `argon_app_user` role (`NOBYPASSRLS`) with `FORCE ROW LEVEL SECURITY`.
 * - Provides OTP-based Farmer Authentication (`AUTH_OTP`), persistent session management (`public.auth_sessions`),
 *   workspace discovery & switching (`app_lookup_authenticated_workspaces`), and Voice STT fallback (`SPEECH_TO_TEXT`).
 * - Separates Land Ownership (`land_relationships`) from Farm Operational & Financial Management
 *   (`farm_management_assignments`), ensuring passive landowners do not automatically gain
 *   operational or financial access unless explicitly authorized.
 * - Enforces the 5-stage Parcel Lifecycle (`DRAFT -> PROVISIONAL -> VERIFIED -> DISPUTED -> ARCHIVED`)
 *   and blocks marketplace listing, organic certification, and standalone estate activation
 *   for non-`VERIFIED` parcels.
 * - Validates all boundaries and multi-unit areas (`HECTARE`, `ACRE`, `SQ_METER`, `GUNTHA`) through
 *   `GeospatialValidationService` and native PostGIS (when active), enforcing Parcel-in-Farm and Plot-in-Parcel area reconciliation.
 */
@Injectable()
export class CoreDomainService {
  private readonly parcelMutationLocks = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(GeospatialValidationService)
    private readonly spatialValidator: GeospatialValidationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService,
    @Optional()
    @Inject(SubscriptionEntitlementService)
    private readonly subscriptionEntitlements?: SubscriptionEntitlementService
  ) {}

  private async withParcelSerializationLock<T>(
    parcelLockKey: string,
    task: () => Promise<T>
  ): Promise<T> {
    const previous =
      this.parcelMutationLocks.get(parcelLockKey) ?? Promise.resolve();
    let releaseCurrent!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const chained = previous.catch(() => undefined).then(() => current);
    this.parcelMutationLocks.set(parcelLockKey, chained);

    await previous.catch(() => undefined);
    try {
      return await task();
    } finally {
      releaseCurrent();
      if (this.parcelMutationLocks.get(parcelLockKey) === chained) {
        this.parcelMutationLocks.delete(parcelLockKey);
      }
    }
  }

  public async auditExistingMobileIdentities(): Promise<MobileIdentityReconciliationReport> {
    const identitiesRes = await this.db.queryAsAppUser<{
      id: string;
      phone_e164: string;
      display_name: string;
    }>(
      `SELECT id::TEXT, phone_e164, display_name FROM public.user_identities ORDER BY created_at ASC`
    );
    return reconcileAndAuditMobileIdentities(
      identitiesRes.rows.map((r) => ({
        id: r.id,
        phoneRaw: r.phone_e164,
        displayName: r.display_name,
      }))
    );
  }

  private normalizeDeclaredAreaHectares(params: {
    declaredAreaHectares?: number;
    declaredAreaValue?: number | string;
    declaredAreaUnit?: SupportedAreaUnit;
    entityLabel: string;
  }): number {
    if (
      params.declaredAreaValue !== undefined &&
      params.declaredAreaValue !== null &&
      String(params.declaredAreaValue).trim() !== ''
    ) {
      return this.spatialValidator.validateAndNormalizeDecimalAreaInput({
        rawValue: params.declaredAreaValue,
        unit: params.declaredAreaUnit ?? 'HECTARE',
        entityLabel: params.entityLabel,
      }).areaHectares;
    }

    return this.spatialValidator.validateAndNormalizeDecimalAreaInput({
      rawValue: params.declaredAreaHectares,
      unit: params.declaredAreaUnit ?? 'HECTARE',
      entityLabel: params.entityLabel,
    }).areaHectares;
  }

  private hashSessionToken(rawToken: string): string {
    return createHash('sha256').update(rawToken.trim()).digest('hex');
  }

  public normalizePhoneE164(
    phoneRaw: string | undefined | null,
    locale: SupportedFarmerLocale = 'en'
  ): string {
    return normalizeIndianMobilePhoneE164(phoneRaw, locale);
  }

  private async queryAuthorizedWorkspacesForPhone(
    phoneE164: string,
    activeTenantId: string | null
  ): Promise<AuthorizedWorkspaceSummaryDto[]> {
    const res = await this.db.queryAsAppUser<{
      tenant_id: string;
      tenant_code: string;
      workspace_name: string;
      primary_locale: string;
      user_id: string;
      public_display_id: string;
      display_name: string;
      phone_e164: string;
      membership_role: DomainRole;
      can_manage_farms: boolean;
      can_manage_parcels: boolean;
      can_manage_plots: boolean;
      can_view_financials: boolean;
      associated_farm_count: string | number;
      primary_farm_name: string | null;
    }>(
      `SELECT * FROM public.app_lookup_authenticated_workspaces($1::VARCHAR)`,
      [phoneE164]
    );

    return res.rows.map((r) => {
      const rawLoc = (r.primary_locale ?? 'en').toLowerCase();
      const primaryLocale: SupportedFarmerLocale =
        rawLoc === 'hi' || rawLoc === 'mr' ? rawLoc : 'en';
      const isCurrent = r.tenant_id === activeTenantId;
      const farmCount = Number(r.associated_farm_count ?? 0);
      return {
        tenantId: r.tenant_id,
        tenantCode: r.tenant_code,
        workspaceName: r.workspace_name,
        primaryLocale,
        userId: r.user_id,
        publicDisplayId: r.public_display_id,
        displayName: r.display_name,
        farmerDisplayName: r.display_name,
        phoneE164: r.phone_e164,
        membershipRole: r.membership_role,
        primaryRole: r.membership_role,
        role: r.membership_role,
        canManageFarms: Boolean(r.can_manage_farms),
        canManageParcels: Boolean(r.can_manage_parcels),
        canManagePlots: Boolean(r.can_manage_plots),
        canViewFinancials: Boolean(r.can_view_financials),
        associatedFarmCount: farmCount,
        farmCount,
        primaryFarmName: r.primary_farm_name ?? null,
        isCurrentWorkspace: isCurrent,
        isCurrent,
      };
    });
  }

  private async resolveOrCreateCanonicalUserIdentity(params: {
    phoneE164: string;
    displayName: string;
    preferredLocale: SupportedFarmerLocale;
    allowCreate: boolean;
    preferredUserId?: string;
    tenantCode?: string;
  }): Promise<{
    userId: string;
    publicDisplayId: string;
    displayName: string;
    preferredLocale: SupportedFarmerLocale;
    wasCreated: boolean;
  } | null> {
    const preferredUuid =
      params.preferredUserId && UUID_REGEX.test(params.preferredUserId.trim())
        ? params.preferredUserId.trim()
        : generateUuidV7();
    const fallbackDisplayId = buildPublicDisplayId(
      params.tenantCode ?? 'KRS',
      'IN',
      'USR',
      preferredUuid
    );

    const res = await this.db.queryAsAppUser<{
      user_id: string;
      public_display_id: string;
      display_name: string;
      preferred_locale: string;
      was_created: boolean;
    }>(
      `SELECT * FROM public.app_resolve_or_create_user_identity(
         $1::VARCHAR,
         $2::VARCHAR,
         $3::VARCHAR,
         $4::BOOLEAN,
         $5::UUID,
         $6::VARCHAR
       )`,
      [
        params.phoneE164,
        params.displayName,
        params.preferredLocale,
        params.allowCreate,
        preferredUuid,
        fallbackDisplayId,
      ]
    );

    const row = res.rows[0];
    if (!row) {
      return null;
    }
    const rawLoc = (row.preferred_locale ?? 'en').toLowerCase();
    const loc: SupportedFarmerLocale =
      rawLoc === 'hi' || rawLoc === 'mr' ? rawLoc : 'en';
    return {
      userId: row.user_id,
      publicDisplayId: row.public_display_id,
      displayName: row.display_name,
      preferredLocale: loc,
      wasCreated: Boolean(row.was_created),
    };
  }

  private async queryAuthorizedFarmsForPhone(
    phoneE164: string,
    activeTenantId: string | null,
    activeFarmId: string | null,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<AuthorizedFarmSummaryDto[]> {
    const res = await this.db.queryAsAppUser<{
      farm_id: string;
      tenant_id: string;
      tenant_code: string;
      workspace_name: string;
      user_id: string;
      public_display_id: string;
      farm_code: string;
      farm_public_display_id: string;
      farm_name: string;
      owner_user_id: string;
      owner_display_name: string;
      village_name: string;
      taluka_name: string;
      district_name: string;
      state_code: string;
      declared_area_hectares: string;
      computed_area_hectares: string | null;
      my_farm_role: string;
      can_access_operational_data: boolean;
      can_manage_staff: boolean;
      can_modify_parcels_and_plots: boolean;
      can_record_activities: boolean;
      can_view_financials: boolean;
    }>(
      `SELECT * FROM public.app_lookup_authorized_farms_for_phone($1::VARCHAR)`,
      [phoneE164]
    );

    const rows = res.rows;
    const defaultFarmInActiveTenant =
      rows.find((r) => r.tenant_id === activeTenantId)?.farm_id ??
      rows[0]?.farm_id ??
      null;
    const effectiveCurrentFarmId = activeFarmId ?? defaultFarmInActiveTenant;

    return rows.map((r) => ({
      farmId: r.farm_id,
      tenantId: r.tenant_id,
      tenantCode: r.tenant_code,
      workspaceName: r.workspace_name,
      userId: r.user_id,
      publicDisplayId: r.public_display_id,
      farmCode: r.farm_code,
      farmPublicDisplayId: r.farm_public_display_id,
      farmName: r.farm_name,
      ownerUserId: r.owner_user_id,
      ownerDisplayName: r.owner_display_name,
      villageName: r.village_name,
      talukaName: r.taluka_name,
      districtName: r.district_name,
      stateCode: r.state_code,
      declaredAreaHectares: Number(r.declared_area_hectares),
      computedAreaHectares:
        r.computed_area_hectares !== null
          ? Number(r.computed_area_hectares)
          : null,
      myFarmRole: r.my_farm_role,
      myFarmRoleLabel: formatFarmRoleLabel(r.my_farm_role, locale),
      roleLabel: formatFarmRoleLabel(r.my_farm_role, locale),
      myPermissions: {
        canAccessOperationalData: Boolean(r.can_access_operational_data),
        canManageStaff: Boolean(r.can_manage_staff),
        canModifyParcelsAndPlots: Boolean(r.can_modify_parcels_and_plots),
        canRecordActivities: Boolean(r.can_record_activities),
        canViewFinancials: Boolean(r.can_view_financials),
      },
      isCurrentFarm: r.farm_id === effectiveCurrentFarmId,
    }));
  }

  private buildAuthenticatedSessionResponse(params: {
    sessionId: string;
    sessionToken: string;
    expiresAtIso: string;
    activeWorkspace: AuthorizedWorkspaceSummaryDto;
    availableWorkspaces: readonly AuthorizedWorkspaceSummaryDto[];
    authorizedFarms: readonly AuthorizedFarmSummaryDto[];
    activeFarmId?: string | null;
    requiresFarmSelection?: boolean;
    feedback: ReturnType<typeof buildFarmerFeedback>;
  }): AuthenticatedFarmerSessionResponseDto {
    const { activeWorkspace, availableWorkspaces, authorizedFarms } = params;
    const resolvedActiveFarmId =
      params.activeFarmId !== undefined
        ? params.activeFarmId
        : (authorizedFarms.find((f) => f.isCurrentFarm)?.farmId ??
          authorizedFarms.find((f) => f.tenantId === activeWorkspace.tenantId)
            ?.farmId ??
          authorizedFarms[0]?.farmId ??
          null);
    const requiresFarmSelection =
      params.requiresFarmSelection !== undefined
        ? params.requiresFarmSelection
        : authorizedFarms.length > 1;

    return {
      sessionId: params.sessionId,
      sessionToken: params.sessionToken,
      expiresAtIso: params.expiresAtIso,
      tenantId: activeWorkspace.tenantId,
      tenantCode: activeWorkspace.tenantCode,
      workspaceName: activeWorkspace.workspaceName,
      userId: activeWorkspace.userId,
      publicDisplayId: activeWorkspace.publicDisplayId,
      displayName: activeWorkspace.displayName,
      phoneE164: activeWorkspace.phoneE164,
      primaryRole: activeWorkspace.membershipRole,
      farmer: {
        userId: activeWorkspace.userId,
        publicDisplayId: activeWorkspace.publicDisplayId,
        displayName: activeWorkspace.displayName,
        phoneE164: activeWorkspace.phoneE164,
        primaryRole: activeWorkspace.membershipRole,
        preferredLocale: activeWorkspace.primaryLocale,
        status: 'ACTIVE',
      },
      activeWorkspace,
      availableWorkspaces,
      workspaces: availableWorkspaces,
      authorizedFarms,
      activeFarmId: resolvedActiveFarmId,
      requiresFarmSelection,
      feedback: params.feedback,
    };
  }

  // ============================================================================
  // 0. GC-01 OTP AUTHENTICATION, SESSIONS, WORKSPACE SWITCHING & VOICE STT
  // ============================================================================
  public async requestLoginOtp(
    dto: RequestLoginOtpDto
  ): Promise<RequestLoginOtpResponseDto> {
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);
    const locale: SupportedFarmerLocale = dto.preferredLocale ?? 'en';
    const fingerprint =
      dto.clientDeviceFingerprint?.trim() || 'krishisetu-web-client-v1';
    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `otp_req_${phoneE164}_${Date.now()}_${randomBytes(4).toString('hex')}`;

    const authPort = this.integrations.getPort('AUTH_OTP');
    try {
      const challenge = await authPort.issueOtpChallenge({
        tenantId: GLOBAL_AUTH_OTP_TENANT_ID,
        phoneE164,
        purpose: 'LOGIN',
        clientDeviceFingerprint: fingerprint,
        idempotencyKey,
      });

      const existingWorkspaces = await this.queryAuthorizedWorkspacesForPhone(
        phoneE164,
        null
      );

      const otpDeliveryMode = challenge.otpDeliveryMode ?? 'SMS';
      const isMockMode =
        otpDeliveryMode === 'MOCK' &&
        Boolean(challenge.demoOtpCode || challenge.testOnlyDeterministicOtp);
      const deliveryStatus =
        challenge.deliveryStatus ??
        (isMockMode ? 'MOCK_DISPLAY_ONLY' : 'SMS_ACCEPTED_BY_PROVIDER');

      const baseFeedback = buildFarmerFeedback('AUTH_OTP_SENT_SUCCESS', locale);
      const farmerFriendlyMessage = isMockMode
        ? 'Development Demo OTP — Not an SMS. Enter the 6-digit code below to verify.'
        : 'OTP sent to your registered mobile number';
      const feedback = {
        ...baseFeedback,
        message: farmerFriendlyMessage,
      };
      const maskedPhone = `+91 ******${phoneE164.slice(-4)}`;
      const demoCode =
        challenge.demoOtpCode ?? challenge.testOnlyDeterministicOtp;

      return {
        challengeId: challenge.challengeId,
        phoneE164,
        maskedPhone,
        isExistingFarmer: existingWorkspaces.length > 0,
        otpDeliveryMode,
        deliveryStatus,
        genericStatus: challenge.genericStatus,
        farmerFriendlyMessage,
        feedback,
        expiresInSeconds: challenge.expiresInSeconds,
        resendCooldownSeconds: challenge.resendCooldownSeconds,
        resendAvailableInSeconds: challenge.resendCooldownSeconds,
        existingWorkspaceCount: existingWorkspaces.length,
        ...(isMockMode && demoCode
          ? {
              demoOtpLabel: 'Development Demo OTP — Not an SMS' as const,
              demoOtpCode: demoCode,
              testOnlyDeterministicOtp: demoCode,
              devTestOtpCode: demoCode,
            }
          : {
              ...(challenge.smsDispatchId
                ? { smsDispatchId: challenge.smsDispatchId }
                : {}),
            }),
      };
    } catch (err) {
      if (err instanceof IntegrationAdapterError) {
        const isRateLimit = err.httpStatusEquivalent === 429;
        const isServiceUnavailable = err.httpStatusEquivalent === 503;
        throwFarmerDomainError({
          status: isRateLimit
            ? HttpStatus.TOO_MANY_REQUESTS
            : isServiceUnavailable
              ? HttpStatus.SERVICE_UNAVAILABLE
              : HttpStatus.BAD_REQUEST,
          errorCode: err.errorCode,
          title: isRateLimit
            ? 'Too Many OTP Requests'
            : isServiceUnavailable
              ? 'SMS OTP Delivery Unavailable'
              : 'Could Not Send Verification Code',
          farmerFriendlyDetail: isRateLimit
            ? 'You have requested too many verification codes recently. Please wait before requesting a new code.'
            : err.message,
        });
      }
      throw err;
    }
  }

  public async verifyLoginOtp(
    dto: VerifyLoginOtpDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);
    const challengeId = this.assertNonEmptyText(
      dto.challengeId,
      'OTP challenge ID',
      128
    );
    const otpCode = this.assertNonEmptyText(
      dto.otpCode,
      '6-digit verification code',
      12
    );
    if (!/^\d{6}$/.test(otpCode)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_OTP_INVALID_FORMAT',
        title: 'Invalid Verification Code',
        farmerFriendlyDetail:
          'Please enter the 6-digit numeric verification code.',
      });
    }

    const locale: SupportedFarmerLocale = dto.preferredLocale ?? 'en';
    const fingerprint =
      dto.clientDeviceFingerprint?.trim() || 'krishisetu-web-client-v1';

    const authPort = this.integrations.getPort('AUTH_OTP');
    try {
      const verification = await authPort.verifyOtpChallenge({
        tenantId: GLOBAL_AUTH_OTP_TENANT_ID,
        challengeId,
        phoneE164,
        otpCode,
        clientDeviceFingerprint: fingerprint,
      });

      if (!verification.verified) {
        throwFarmerDomainError({
          status: HttpStatus.UNAUTHORIZED,
          errorCode: 'ERR_OTP_VERIFICATION_FAILED',
          title: 'Incorrect Verification Code',
          farmerFriendlyDetail: `The verification code you entered is incorrect. You have ${verification.remainingAttempts} attempt(s) remaining.`,
        });
      }
    } catch (err) {
      if (err instanceof IntegrationAdapterError) {
        throwFarmerDomainError({
          status:
            err.httpStatusEquivalent === 429
              ? HttpStatus.TOO_MANY_REQUESTS
              : HttpStatus.UNAUTHORIZED,
          errorCode: err.errorCode,
          title:
            err.httpStatusEquivalent === 429
              ? 'Verification Temporarily Locked'
              : 'Verification Code Expired or Invalid',
          farmerFriendlyDetail:
            err.httpStatusEquivalent === 429
              ? 'Too many incorrect attempts. Please wait 15 minutes or request a new verification code.'
              : 'This verification code is invalid or has expired. Please request a new code.',
        });
      }
      throw err;
    }

    // Lookup existing authorized workspaces for this verified phone number
    let workspaces = await this.queryAuthorizedWorkspacesForPhone(
      phoneE164,
      null
    );

    if (workspaces.length === 0) {
      // New user registration: require explicit full name (do not silently create an unnamed account or auto-create a farm)
      const trimmedName = dto.farmerName?.trim() ?? '';
      if (trimmedName.length < 2) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_REGISTRATION_NAME_REQUIRED',
          title: 'Please Enter Your Full Name',
          farmerFriendlyDetail:
            'This mobile number is not yet registered. Please enter your full name to complete your new KrishiSetu account registration.',
        });
      }
      await this.bootstrapFarmerWorkspace({
        farmerName: trimmedName,
        phoneE164,
        primaryRole: dto.primaryRole ?? 'FARM_OPERATOR',
        preferredLocale: locale,
        villageOrFarmGroupName: dto.villageOrFarmGroupName,
      });
      workspaces = await this.queryAuthorizedWorkspacesForPhone(
        phoneE164,
        null
      );
    }

    let selectedWorkspace =
      workspaces.find((w) => w.associatedFarmCount > 0) ??
      workspaces.find((w) => w.membershipRole !== 'BUYER') ??
      workspaces[0];
    if (dto.targetTenantId) {
      const requested = workspaces.find(
        (w) => w.tenantId === dto.targetTenantId?.trim()
      );
      if (!requested) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_WORKSPACE_ACCESS_UNAUTHORIZED',
          title: 'Workspace Not Authorized',
          farmerFriendlyDetail:
            'Your account is not authorized to access the requested farmer workspace.',
        });
      }
      selectedWorkspace = requested;
    }

    const sessionId = generateUuidV7();
    const rawSessionToken = `krs_sess_${sessionId.replace(/-/g, '')}_${randomBytes(18).toString('hex')}`;
    const tokenHash = this.hashSessionToken(rawSessionToken);
    const ttlSeconds =
      process.env.NODE_ENV === 'test' &&
      dto.sessionTtlSeconds !== undefined &&
      Number.isFinite(dto.sessionTtlSeconds)
        ? Math.max(-3600, Math.min(DEFAULT_SESSION_TTL_SECONDS, dto.sessionTtlSeconds))
        : DEFAULT_SESSION_TTL_SECONDS;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    await this.db.queryAsAppUser(
      `INSERT INTO public.auth_sessions (
        id, token_hash_sha256, phone_e164, active_tenant_id, active_user_id,
        client_device_fingerprint, expires_at
      ) VALUES ($1::UUID, $2, $3, $4::UUID, $5::UUID, $6, $7::TIMESTAMPTZ)`,
      [
        sessionId,
        tokenHash,
        phoneE164,
        selectedWorkspace.tenantId,
        selectedWorkspace.userId,
        fingerprint,
        expiresAt.toISOString(),
      ]
    );

    const updatedWorkspaces = workspaces.map((w) => {
      const isCurrent = w.tenantId === selectedWorkspace.tenantId;
      return {
        ...w,
        isCurrentWorkspace: isCurrent,
        isCurrent,
      };
    });
    const activeWorkspace =
      updatedWorkspaces.find((w) => w.isCurrentWorkspace) ??
      updatedWorkspaces[0];

    const authorizedFarms = await this.queryAuthorizedFarmsForPhone(
      phoneE164,
      activeWorkspace.tenantId,
      null,
      locale
    );

    return this.buildAuthenticatedSessionResponse({
      sessionId,
      sessionToken: rawSessionToken,
      expiresAtIso: expiresAt.toISOString(),
      activeWorkspace,
      availableWorkspaces: updatedWorkspaces,
      authorizedFarms,
      feedback: buildFarmerFeedback('AUTH_LOGIN_VERIFIED_SUCCESS', locale),
    });
  }

  public async verifySessionBearerToken(
    authorizationHeader?: string,
    localeHeader?: string
  ): Promise<RequestActorContext> {
    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_TOKEN_MISSING',
        title: 'Sign-In Required',
        farmerFriendlyDetail:
          'Please sign in with your mobile number and OTP to access your farm workspace.',
      });
    }

    const rawToken = authorizationHeader.slice('Bearer '.length).trim();
    if (!rawToken) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_TOKEN_MISSING',
        title: 'Sign-In Required',
        farmerFriendlyDetail:
          'Please sign in with your mobile number and OTP to access your farm workspace.',
      });
    }

    const rawLocale = (localeHeader ?? 'en').trim().toLowerCase();
    const locale: SupportedFarmerLocale =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';

    const tokenHash = this.hashSessionToken(rawToken);
    const nowMs = Date.now();

    const res = await this.db.queryAsAppUser<{
      id: string;
      phone_e164: string;
      active_tenant_id: string;
      active_user_id: string;
      expires_at: Date | string;
      revoked_at: Date | string | null;
    }>(
      `SELECT id, phone_e164, active_tenant_id, active_user_id, expires_at, revoked_at
       FROM public.auth_sessions
       WHERE token_hash_sha256 = $1`,
      [tokenHash]
    );

    const session = res.rows[0];
    if (!session) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_SESSION_INVALID',
        title: 'Session Invalid',
        farmerFriendlyDetail:
          'Your sign-in session is not recognized. Please sign in again.',
      });
    }

    if (session.revoked_at) {
      this.verifiedSessionCache.delete(tokenHash);
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_SESSION_REVOKED',
        title: 'Signed Out',
        farmerFriendlyDetail:
          'You have already signed out of this session. Please sign in again.',
      });
    }

    const expiresAtMs = new Date(session.expires_at).getTime();
    if (expiresAtMs <= nowMs) {
      this.verifiedSessionCache.delete(tokenHash);
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_SESSION_EXPIRED',
        title: 'Session Expired',
        farmerFriendlyDetail:
          'Your sign-in session has expired for security. Please sign in again with OTP.',
      });
    }

    const actorContext: RequestActorContext = {
      tenantId: session.active_tenant_id,
      userId: session.active_user_id,
      locale,
      sessionId: session.id,
      phoneE164: session.phone_e164,
    };

    return actorContext;
  }

  private readonly verifiedSessionCache = new Map<
    string,
    {
      readonly actor: RequestActorContext;
      readonly expiresAtMs: number;
      readonly cachedUntilMs: number;
    }
  >();

  public async getAuthenticatedSession(
    authorizationHeader?: string,
    localeHeader?: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const actor = await this.verifySessionBearerToken(
      authorizationHeader,
      localeHeader
    );
    const rawToken = authorizationHeader!.slice('Bearer '.length).trim();

    const sessRes = await this.db.queryAsAppUser<{
      expires_at: Date | string;
    }>(`SELECT expires_at FROM public.auth_sessions WHERE id = $1::UUID`, [
      actor.sessionId!,
    ]);

    const workspaces = await this.queryAuthorizedWorkspacesForPhone(
      actor.phoneE164!,
      actor.tenantId
    );
    const activeWorkspace =
      workspaces.find((w) => w.tenantId === actor.tenantId) ?? workspaces[0];

    if (!activeWorkspace) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_WORKSPACE_ACCESS_UNAUTHORIZED',
        title: 'Workspace Not Found',
        farmerFriendlyDetail:
          'No active farmer workspace was found for your account.',
      });
    }

    const authorizedFarms = await this.queryAuthorizedFarmsForPhone(
      actor.phoneE164!,
      activeWorkspace.tenantId,
      null,
      actor.locale
    );

    return this.buildAuthenticatedSessionResponse({
      sessionId: actor.sessionId!,
      sessionToken: rawToken,
      expiresAtIso: new Date(sessRes.rows[0].expires_at).toISOString(),
      activeWorkspace,
      availableWorkspaces: workspaces,
      authorizedFarms,
      feedback: buildFarmerFeedback('AUTH_LOGIN_VERIFIED_SUCCESS', actor.locale),
    });
  }

  public async logoutAuthenticatedSession(
    authorizationHeader?: string,
    localeHeader?: string
  ): Promise<{
    loggedOut: true;
    sessionId: string;
    feedback: ReturnType<typeof buildFarmerFeedback>;
  }> {
    const actor = await this.verifySessionBearerToken(
      authorizationHeader,
      localeHeader
    );
    this.verifiedSessionCache.clear();
    await this.db.queryAsAppUser(
      `UPDATE public.auth_sessions
       SET revoked_at = clock_timestamp(),
           revoked_reason = 'USER_LOGOUT'
       WHERE id = $1::UUID`,
      [actor.sessionId!]
    );

    return {
      loggedOut: true,
      sessionId: actor.sessionId!,
      feedback: buildFarmerFeedback('AUTH_LOGOUT_SUCCESS', actor.locale),
    };
  }

  public async listAuthorizedWorkspaces(
    actor: RequestActorContext
  ): Promise<{
    activeTenantId: string;
    workspaces: readonly AuthorizedWorkspaceSummaryDto[];
  }> {
    let phoneE164 = actor.phoneE164;
    if (!phoneE164) {
      const phoneRes = await this.db.withTenantTransaction(
        actor.tenantId,
        async (tx) => {
          await this.verifyActiveTenantMembership(tx, actor);
          return tx.query<{ phone_e164: string | null }>(
            `SELECT phone_e164 FROM public.user_accounts
             WHERE tenant_id = $1::UUID AND id = $2::UUID`,
            [actor.tenantId, actor.userId]
          );
        }
      );
      phoneE164 = phoneRes.rows[0]?.phone_e164 ?? undefined;
    }

    if (!phoneE164) {
      return {
        activeTenantId: actor.tenantId,
        workspaces: [],
      };
    }

    const workspaces = await this.queryAuthorizedWorkspacesForPhone(
      phoneE164,
      actor.tenantId
    );
    return {
      activeTenantId: actor.tenantId,
      workspaces,
    };
  }

  public async listAuthorizedFarmsForAuthenticatedUser(
    actor: RequestActorContext,
    activeFarmId?: string | null
  ): Promise<{
    activeTenantId: string;
    activeFarmId: string | null;
    requiresFarmSelection: boolean;
    farms: readonly AuthorizedFarmSummaryDto[];
    authorizedFarms: readonly AuthorizedFarmSummaryDto[];
  }> {
    let phoneE164 = actor.phoneE164;
    if (!phoneE164) {
      const phoneRes = await this.db.withTenantTransaction(
        actor.tenantId,
        async (tx) => {
          await this.verifyActiveTenantMembership(tx, actor);
          return tx.query<{ phone_e164: string | null }>(
            `SELECT phone_e164 FROM public.user_accounts
             WHERE tenant_id = $1::UUID AND id = $2::UUID`,
            [actor.tenantId, actor.userId]
          );
        }
      );
      phoneE164 = phoneRes.rows[0]?.phone_e164 ?? undefined;
    }

    if (!phoneE164) {
      return {
        activeTenantId: actor.tenantId,
        activeFarmId: null,
        requiresFarmSelection: false,
        farms: [],
        authorizedFarms: [],
      };
    }

    const farms = await this.queryAuthorizedFarmsForPhone(
      phoneE164,
      actor.tenantId,
      activeFarmId ?? null,
      actor.locale
    );
    const currentFarm =
      farms.find((f) => f.isCurrentFarm) ??
      farms.find((f) => f.tenantId === actor.tenantId) ??
      farms[0] ??
      null;

    return {
      activeTenantId: actor.tenantId,
      activeFarmId: currentFarm?.farmId ?? null,
      requiresFarmSelection: farms.length > 1,
      farms,
      authorizedFarms: farms,
    };
  }

  public async selectActiveFarmForSession(
    actor: RequestActorContext,
    dto: SelectActiveFarmRequestDto,
    authorizationHeader?: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const targetFarmId = this.assertUuid(dto.farmId, 'farm');
    const { farms } = await this.listAuthorizedFarmsForAuthenticatedUser(
      actor,
      targetFarmId
    );
    const targetFarm = farms.find((f) => f.farmId === targetFarmId);

    if (!targetFarm) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FARM_ACCESS_REVOKED_OR_UNAUTHORIZED',
        title: 'Farm Access Not Authorized',
        farmerFriendlyDetail:
          'You do not have active permission to access the selected farm, or your assignment has been revoked.',
      });
    }

    const sessionResp = await this.switchActiveWorkspace(
      actor,
      { targetTenantId: targetFarm.tenantId },
      authorizationHeader
    );

    const updatedFarms = sessionResp.authorizedFarms.map((f) => ({
      ...f,
      isCurrentFarm: f.farmId === targetFarm.farmId,
    }));

    return {
      ...sessionResp,
      authorizedFarms: updatedFarms,
      activeFarmId: targetFarm.farmId,
      requiresFarmSelection: false,
    };
  }

  public async switchActiveWorkspace(
    actor: RequestActorContext,
    dto: SwitchWorkspaceRequestDto,
    authorizationHeader?: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const targetTenantId = this.assertUuid(
      dto.targetTenantId,
      'target farmer workspace'
    );
    const { workspaces } = await this.listAuthorizedWorkspaces(actor);
    const targetWorkspace = workspaces.find(
      (w) => w.tenantId === targetTenantId
    );

    if (!targetWorkspace) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_WORKSPACE_SWITCH_UNAUTHORIZED',
        title: 'Cannot Switch to Unassigned Workspace',
        farmerFriendlyDetail:
          'You do not have active permission to access the selected farmer workspace.',
      });
    }

    let sessionId = actor.sessionId ?? generateUuidV7();
    let rawToken =
      authorizationHeader && authorizationHeader.startsWith('Bearer ')
        ? authorizationHeader.slice('Bearer '.length).trim()
        : `krs_sess_${sessionId.replace(/-/g, '')}_${randomBytes(18).toString('hex')}`;
    let expiresAtIso = new Date(
      Date.now() + DEFAULT_SESSION_TTL_SECONDS * 1000
    ).toISOString();

    if (actor.sessionId) {
      const updRes = await this.db.queryAsAppUser<{
        expires_at: Date | string;
      }>(
        `UPDATE public.auth_sessions
         SET active_tenant_id = $2::UUID,
             active_user_id = $3::UUID,
             last_verified_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING expires_at`,
        [
          actor.sessionId,
          targetWorkspace.tenantId,
          targetWorkspace.userId,
        ]
      );
      if (updRes.rows[0]) {
        expiresAtIso = new Date(updRes.rows[0].expires_at).toISOString();
      }
      this.verifiedSessionCache.clear();
    }

    const updatedWorkspaces = workspaces.map((w) => {
      const isCurrent = w.tenantId === targetWorkspace.tenantId;
      return {
        ...w,
        isCurrentWorkspace: isCurrent,
        isCurrent,
      };
    });
    const activeWorkspace =
      updatedWorkspaces.find((w) => w.isCurrentWorkspace) ?? targetWorkspace;

    const authorizedFarms = await this.queryAuthorizedFarmsForPhone(
      activeWorkspace.phoneE164,
      activeWorkspace.tenantId,
      null,
      actor.locale
    );

    return this.buildAuthenticatedSessionResponse({
      sessionId,
      sessionToken: rawToken,
      expiresAtIso,
      activeWorkspace,
      availableWorkspaces: updatedWorkspaces,
      authorizedFarms,
      feedback: buildFarmerFeedback('WORKSPACE_SWITCHED_SUCCESS', actor.locale),
    });
  }

  public async createAdditionalWorkspaceForAuthenticatedFarmer(
    actor: RequestActorContext,
    dto: CreateAdditionalWorkspaceRequestDto,
    authorizationHeader?: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const workspaceName = this.assertNonEmptyText(
      dto.workspaceName,
      'farm workspace name'
    );
    const { workspaces } = await this.listAuthorizedWorkspaces(actor);
    const current =
      workspaces.find((w) => w.tenantId === actor.tenantId) ?? workspaces[0];

    const phoneE164 = actor.phoneE164 ?? current?.phoneE164;
    if (!phoneE164) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PHONE_REQUIRED_FOR_WORKSPACE',
        title: 'Phone Number Required',
        farmerFriendlyDetail:
          'A verified mobile number is required to create an additional workspace.',
      });
    }

    const farmerName =
      dto.farmerName?.trim() ||
      dto.farmerDisplayName?.trim() ||
      current?.displayName ||
      'Farmer';
    const bootstrapped = await this.bootstrapFarmerWorkspace({
      farmerName,
      phoneE164,
      primaryRole: dto.primaryRole ?? 'FARM_OPERATOR',
      preferredLocale: dto.preferredLocale ?? actor.locale,
      villageOrFarmGroupName: workspaceName,
      allowExistingIdentity: true,
    });

    return this.switchActiveWorkspace(
      {
        ...actor,
        phoneE164,
      },
      { targetTenantId: bootstrapped.tenantId },
      authorizationHeader
    );
  }

  public async transcribeFarmerVoiceDraft(
    actor: RequestActorContext,
    dto: VoiceTranscribeRequestDto
  ): Promise<VoiceTranscribeResponseDto> {
    const locale: SupportedFarmerLocale =
      dto.locale === 'hi' || dto.locale === 'mr' ? dto.locale : 'en';
    const duration =
      dto.audioDurationSeconds !== undefined &&
      Number.isFinite(dto.audioDurationSeconds)
        ? Math.max(1, Math.min(120, Number(dto.audioDurationSeconds)))
        : 4;

    const fieldHint = (dto.fieldContext ?? dto.fieldContextHint ?? 'NOTES').toUpperCase();
    const audioBytes = dto.audioBase64
      ? Buffer.from(dto.audioBase64, 'base64')
      : Buffer.from(
          `KRISHISETU_VOICE_SAMPLE_${actor.tenantId}_${locale}_${fieldHint}`,
          'utf8'
        );

    const audioSha256 = createHash('sha256').update(audioBytes).digest('hex');
    const sttPort = this.integrations.getPort('SPEECH_TO_TEXT');

    const sttRes = await sttPort.transcribeAudio({
      tenantId: actor.tenantId,
      locale,
      audioCodec: 'audio/ogg;codecs=opus',
      audioDurationSeconds: duration,
      audioContent: new Uint8Array(audioBytes),
      audioSha256,
      deterministicScenarioHint:
        dto.deterministicScenarioHint ?? 'NEEM_SPRAY_LOG',
    });

    let cleanedText = sttRes.transcriptText
      .replace(/^\[MOCK STT\]\s*/i, '')
      .trim();

    if (fieldHint === 'MARKETPLACE_TITLE') {
      cleanedText =
        locale === 'hi'
          ? 'ताज़ा ग्रेड-A खेत की उपज बिक्री के लिए उपलब्ध'
          : locale === 'mr'
            ? 'ताजे ग्रेड-A शेतीमाल विक्रीसाठी उपलब्ध'
            : 'Fresh Grade-A farm produce available for direct B2B sale';
    } else if (fieldHint === 'MARKETPLACE_DESCRIPTION') {
      cleanedText =
        locale === 'hi'
          ? 'ताज़ा काटी हुई और साफ-सुथरी छँटाई की गई उपज। खेत से सीधे लोडिंग की सुविधा उपलब्ध है, कृपया मात्रा और भाव की पुष्टि करें।'
          : locale === 'mr'
            ? 'ताजी काढणी केलेला व स्वच्छ प्रतवारी केलेला शेतीमाल. शेतावरून थेट लोडिंगची सोय उपलब्ध आहे, कृपया प्रमाण आणि दर तपासून निश्चित करा.'
            : 'Freshly harvested, cleaned, and graded produce ready for farm-gate pickup. Please review quantity and expected price before submitting.';
    }

    return {
      transcriptId: sttRes.transcriptId,
      locale: sttRes.locale,
      detectedLanguage: sttRes.locale,
      transcriptText: cleanedText,
      transcript: cleanedText,
      confidenceScore: sttRes.confidenceScore,
      requiresFarmerConfirmation: true,
      autoExecutionPermitted: false,
      providerMode: 'DETERMINISTIC_MOCK_STT',
      mockTranscriptDisclaimer: sttRes.mockTranscriptDisclaimer,
    };
  }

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
  public async assertFarmAccessPermission(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string,
    requiredScope:
      | 'VIEW_OPERATIONAL'
      | 'RECORD_OPERATIONAL_ACTIVITY'
      | 'MODIFY_OPERATIONAL'
      | 'VIEW_FINANCIAL'
      | 'MANAGE_FARM_STAFF'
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

    // 1. Primary farm operator (Farm Owner) always has full operational, staff & financial authority
    if (farm.primary_operator_user_id === actor.userId) {
      return;
    }

    // 2. Check explicit FarmManagementAssignment
    const assignRes = await tx.query<{
      assignment_role: string;
      can_access_operational_data: boolean;
      can_access_financial_data: boolean;
      can_modify_parcels_and_plots: boolean;
      can_record_activities: boolean | null;
      status: string;
      revoked_at: Date | string | null;
    }>(
      `SELECT assignment_role,
              can_access_operational_data,
              can_access_financial_data,
              can_modify_parcels_and_plots,
              can_record_activities,
              status,
              revoked_at
       FROM public.farm_management_assignments
       WHERE tenant_id = $1::UUID
         AND farm_id = $2::UUID
         AND assigned_user_id = $3::UUID
       ORDER BY (CASE WHEN status = 'ACTIVE' AND revoked_at IS NULL THEN 0 ELSE 1 END) ASC,
                created_at DESC`,
      [actor.tenantId, farmId, actor.userId]
    );

    const activeAssignment = assignRes.rows.find(
      (r) => r.status === 'ACTIVE' && !r.revoked_at
    );
    if (activeAssignment) {
      const canRecord =
        activeAssignment.can_record_activities !== undefined &&
        activeAssignment.can_record_activities !== null
          ? Boolean(activeAssignment.can_record_activities)
          : Boolean(activeAssignment.can_access_operational_data);

      if (
        requiredScope === 'MANAGE_FARM_STAFF' &&
        activeAssignment.assignment_role === 'FARM_OPERATOR'
      ) {
        return;
      }
      if (
        requiredScope === 'VIEW_OPERATIONAL' &&
        activeAssignment.can_access_operational_data
      ) {
        return;
      }
      if (
        requiredScope === 'RECORD_OPERATIONAL_ACTIVITY' &&
        activeAssignment.can_access_operational_data &&
        canRecord
      ) {
        return;
      }
      if (
        requiredScope === 'MODIFY_OPERATIONAL' &&
        activeAssignment.can_modify_parcels_and_plots
      ) {
        return;
      }
      if (
        requiredScope === 'VIEW_FINANCIAL' &&
        activeAssignment.can_access_financial_data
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
          requiredScope === 'RECORD_OPERATIONAL_ACTIVITY' ||
          requiredScope === 'MODIFY_OPERATIONAL') &&
        rel.grants_operational_access
      ) {
        return;
      }
      if (requiredScope === 'VIEW_FINANCIAL' && rel.grants_financial_access) {
        return;
      }
    }

    throwFarmerDomainError({
      status: HttpStatus.FORBIDDEN,
      errorCode: 'ERR_FARM_OPERATIONAL_ACCESS_DENIED',
      title: 'You Do Not Have Permission',
      farmerFriendlyDetail:
        requiredScope === 'VIEW_FINANCIAL'
          ? 'You do not have permission to perform this action. Land ownership alone does not grant access to farm financial records unless explicitly authorized by the farm operator.'
          : 'You do not have permission to perform this action.',
    });
  }

  private async resolveUserFarmAccessMap(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<
    Map<
      string,
      {
        readonly myFarmRole: string;
        readonly myFarmRoleLabel: string;
        readonly myPermissions: FarmUserPermissionsDto;
      }
    >
  > {
    const farmsRes = await tx.query<{
      id: string;
      primary_owner_user_id: string | null;
      primary_operator_user_id: string;
    }>(
      `SELECT id, primary_owner_user_id, primary_operator_user_id
       FROM public.farms
       WHERE tenant_id = $1::UUID`,
      [actor.tenantId]
    );

    const assignRes = await tx.query<{
      farm_id: string;
      assignment_role: string;
      can_access_operational_data: boolean;
      can_access_financial_data: boolean;
      can_modify_parcels_and_plots: boolean;
      can_record_activities: boolean | null;
    }>(
      `SELECT farm_id,
              assignment_role,
              can_access_operational_data,
              can_access_financial_data,
              can_modify_parcels_and_plots,
              can_record_activities
       FROM public.farm_management_assignments
       WHERE tenant_id = $1::UUID
         AND assigned_user_id = $2::UUID
         AND status = 'ACTIVE'
         AND revoked_at IS NULL`,
      [actor.tenantId, actor.userId]
    );

    const landRelRes = await tx.query<{
      farm_id: string;
      grants_operational_access: boolean;
      grants_financial_access: boolean;
    }>(
      `SELECT lp.farm_id, lr.grants_operational_access, lr.grants_financial_access
       FROM public.land_relationships lr
       INNER JOIN public.land_parcels lp
         ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
       WHERE lr.tenant_id = $1::UUID
         AND lr.holder_user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );

    const assignmentsByFarm = new Map<
      string,
      (typeof assignRes.rows)[number]
    >();
    for (const a of assignRes.rows) {
      if (!assignmentsByFarm.has(a.farm_id)) {
        assignmentsByFarm.set(a.farm_id, a);
      }
    }

    const landRelsByFarm = new Map<
      string,
      { op: boolean; fin: boolean }
    >();
    for (const lr of landRelRes.rows) {
      const prev = landRelsByFarm.get(lr.farm_id) ?? { op: false, fin: false };
      landRelsByFarm.set(lr.farm_id, {
        op: prev.op || Boolean(lr.grants_operational_access),
        fin: prev.fin || Boolean(lr.grants_financial_access),
      });
    }

    const accessMap = new Map<
      string,
      {
        readonly myFarmRole: string;
        readonly myFarmRoleLabel: string;
        readonly myPermissions: FarmUserPermissionsDto;
      }
    >();

    for (const f of farmsRes.rows) {
      if (f.primary_operator_user_id === actor.userId) {
        accessMap.set(f.id, {
          myFarmRole: 'FARM_OWNER',
          myFarmRoleLabel: formatFarmRoleLabel('FARM_OWNER', actor.locale),
          myPermissions: {
            canAccessOperationalData: true,
            canManageStaff: true,
            canModifyParcelsAndPlots: true,
            canRecordActivities: true,
            canViewFinancials: true,
          },
        });
        continue;
      }

      const activeAssign = assignmentsByFarm.get(f.id);
      if (activeAssign && activeAssign.can_access_operational_data) {
        const role = activeAssign.assignment_role;
        const canRecord =
          activeAssign.can_record_activities !== undefined &&
          activeAssign.can_record_activities !== null
            ? Boolean(activeAssign.can_record_activities)
            : Boolean(activeAssign.can_access_operational_data);
        accessMap.set(f.id, {
          myFarmRole: role,
          myFarmRoleLabel: formatFarmRoleLabel(role, actor.locale),
          myPermissions: {
            canAccessOperationalData: true,
            canManageStaff: role === 'FARM_OPERATOR',
            canModifyParcelsAndPlots: Boolean(
              activeAssign.can_modify_parcels_and_plots
            ),
            canRecordActivities: canRecord,
            canViewFinancials: Boolean(activeAssign.can_access_financial_data),
          },
        });
        continue;
      }

      const lr = landRelsByFarm.get(f.id);
      if (lr && (lr.op || lr.fin)) {
        accessMap.set(f.id, {
          myFarmRole: 'LAND_OWNER',
          myFarmRoleLabel: formatFarmRoleLabel('LAND_OWNER', actor.locale),
          myPermissions: {
            canAccessOperationalData: lr.op,
            canManageStaff: false,
            canModifyParcelsAndPlots: lr.op,
            canRecordActivities: lr.op,
            canViewFinancials: lr.fin,
          },
        });
      }
    }

    return accessMap;
  }

  // ============================================================================
  // 1. WORKSPACE BOOTSTRAP & MEMBER REGISTRATION
  // ============================================================================
  public async bootstrapFarmerWorkspace(
    dto: BootstrapFarmerWorkspaceRequestDto
  ): Promise<FarmerWorkspaceBootstrapResponseDto> {
    const farmerName = this.assertNonEmptyText(dto.farmerName, 'farmer name');
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);

    const tenantId = dto.tenantId
      ? this.assertUuid(dto.tenantId, 'workspace ID')
      : generateUuidV7();
    const requestedUserId = dto.userId
      ? this.assertUuid(dto.userId, 'farmer ID')
      : generateUuidV7();
    const locale: SupportedFarmerLocale = dto.preferredLocale ?? 'en';
    const primaryRole: DomainRole = dto.primaryRole ?? 'FARM_OPERATOR';
    const tenantCode = `KRS${tenantId.replace(/-/g, '').slice(-6).toUpperCase()}`;
    const workspaceName =
      dto.villageOrFarmGroupName?.trim() || `${farmerName} Krishi Workspace`;

    const existingIdentity = await this.resolveOrCreateCanonicalUserIdentity({
      phoneE164,
      displayName: farmerName,
      preferredLocale: locale,
      allowCreate: false,
      preferredUserId: requestedUserId,
      tenantCode,
    });

    if (existingIdentity && !dto.allowExistingIdentity) {
      // Allow idempotent retry only if the caller explicitly specified the same tenantId and userId that already exist
      let isIdempotentSameWorkspace = false;
      if (dto.tenantId) {
        const existingWorkspaces = await this.queryAuthorizedWorkspacesForPhone(
          phoneE164,
          tenantId
        );
        if (existingWorkspaces.some((w) => w.tenantId === tenantId)) {
          isIdempotentSameWorkspace = true;
        }
      }
      if (!isIdempotentSameWorkspace) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_USER_MOBILE_NUMBER',
          title: 'Mobile Number Already Registered',
          farmerFriendlyDetail:
            'An account with this mobile number already exists. Please sign in with OTP instead of registering a duplicate account.',
        });
      }
    }

    const canonicalIdentity =
      existingIdentity ??
      (await this.resolveOrCreateCanonicalUserIdentity({
        phoneE164,
        displayName: farmerName,
        preferredLocale: locale,
        allowCreate: true,
        preferredUserId: requestedUserId,
        tenantCode,
      }))!;

    const userId = canonicalIdentity.userId;
    const publicDisplayId = canonicalIdentity.publicDisplayId;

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
        ON CONFLICT (tenant_id, id) DO UPDATE
          SET display_name = EXCLUDED.display_name,
              preferred_locale = EXCLUDED.preferred_locale`,
        [
          userId,
          tenantId,
          publicDisplayId,
          phoneE164,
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
          phoneE164,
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
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);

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

      const duplicatePhoneRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.user_accounts
         WHERE tenant_id = $1::UUID AND phone_e164 = $2
         LIMIT 1`,
        [actor.tenantId, phoneE164]
      );
      if (duplicatePhoneRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_TENANT_MEMBER',
          title: 'Member Already Exists in Workspace',
          farmerFriendlyDetail:
            'A team member with this mobile number is already registered in this farm workspace.',
        });
      }

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      const requestedUserId = dto.userId
        ? this.assertUuid(dto.userId, 'member ID')
        : generateUuidV7();
      const locale = dto.preferredLocale ?? actor.locale;

      const canonicalIdentity = (await this.resolveOrCreateCanonicalUserIdentity(
        {
          phoneE164,
          displayName,
          preferredLocale: locale,
          allowCreate: true,
          preferredUserId: requestedUserId,
          tenantCode,
        }
      ))!;

      const newUserId = canonicalIdentity.userId;
      const publicDisplayId = canonicalIdentity.publicDisplayId;

      await tx.query(
        `INSERT INTO public.user_accounts (
          id, tenant_id, public_display_id, account_lifecycle_status, phone_e164, display_name, preferred_locale, primary_role
        ) VALUES ($1::UUID, $2::UUID, $3, 'ACTIVE', $4, $5, $6, $7)`,
        [
          newUserId,
          actor.tenantId,
          publicDisplayId,
          phoneE164,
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
        phoneE164,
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
    const farmNameValidation = validateAndNormalizeFarmName(
      dto.farmName,
      actor.locale
    );
    if (!farmNameValidation.valid || !farmNameValidation.normalizedName) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: farmNameValidation.errorCode ?? 'ERR_FARM_NAME_EMPTY',
        title: farmNameValidation.title ?? 'Invalid Farm Name',
        farmerFriendlyDetail:
          farmNameValidation.farmerFriendlyMessage ??
          'Please enter a valid farm name containing at least one letter.',
      });
    }
    const farmName = farmNameValidation.normalizedName;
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

    const normalizedDeclaredAreaHa = this.normalizeDeclaredAreaHectares({
      declaredAreaHectares: dto.declaredAreaHectares,
      declaredAreaValue: dto.declaredAreaValue,
      declaredAreaUnit: dto.declaredAreaUnit,
      entityLabel: 'farm',
    });

    if (
      !Number.isFinite(normalizedDeclaredAreaHa) ||
      normalizedDeclaredAreaHa < 0.005 ||
      normalizedDeclaredAreaHa > 50000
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
        declaredAreaHectares: normalizedDeclaredAreaHa,
        areaDiscrepancyAcknowledged: dto.areaDiscrepancyAcknowledged,
        entityLabel: 'farm',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const membership = await this.verifyActiveTenantMembership(tx, actor);
      if (!membership.canManageFarms) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode:
            membership.membershipRole === 'LAND_OWNER'
              ? 'ERR_PASSIVE_OWNER_OPERATIONAL_WRITE_DENIED'
              : 'ERR_CREATE_FARM_FORBIDDEN',
          title: 'Permission Required to Create Farm',
          farmerFriendlyDetail:
            'Your account has view-only or passive landowner access and cannot create or modify operational farm records.',
        });
      }

      if (this.subscriptionEntitlements) {
        await this.subscriptionEntitlements.assertUsageQuotaInTx(
          tx,
          actor,
          'max_farms',
          1
        );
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
          Number(normalizedDeclaredAreaHa.toFixed(4)),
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
          declaredAreaHectares: normalizedDeclaredAreaHa,
        },
      });

      const row = insertRes.rows[0];
      const isOwner = primaryOperatorUserId === actor.userId;
      return {
        farmId,
        publicDisplayId,
        farmCode,
        farmName,
        primaryOwnerUserId,
        primaryOperatorUserId,
        myFarmRole: isOwner ? 'FARM_OWNER' : 'FARM_OPERATOR',
        myFarmRoleLabel: formatFarmRoleLabel(
          isOwner ? 'FARM_OWNER' : 'FARM_OPERATOR',
          actor.locale
        ),
        myPermissions: {
          canManageStaff: true,
          canModifyParcelsAndPlots: true,
          canRecordActivities: true,
          canViewFinancials: true,
        },
        location: {
          stateCode,
          districtName,
          talukaName,
          villageName,
          centerLatitude: spatialResult?.centerLatitude ?? null,
          centerLongitude: spatialResult?.centerLongitude ?? null,
        },
        declaredAreaHectares: Number(normalizedDeclaredAreaHa.toFixed(4)),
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

      const accessMap = await this.resolveUserFarmAccessMap(tx, actor);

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

      const mapped = this.mapFarmRowToDto(row);
      const userAccess = accessMap.get(row.id);
      return userAccess
        ? {
            ...mapped,
            myFarmRole: userAccess.myFarmRole,
            myFarmRoleLabel: userAccess.myFarmRoleLabel,
            myPermissions: userAccess.myPermissions,
          }
        : mapped;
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

      const accessMap = await this.resolveUserFarmAccessMap(tx, actor);
      const authorizedFarmIds = Array.from(accessMap.keys());
      if (authorizedFarmIds.length === 0) {
        return {
          items: [],
          totalCount: 0,
          page: safePage,
          pageSize: safePageSize,
        };
      }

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
         ORDER BY created_at DESC`,
        [actor.tenantId]
      );

      const authorizedRows = rowsRes.rows.filter((r) => accessMap.has(r.id));
      const totalCount = authorizedRows.length;
      const pagedRows = authorizedRows.slice(offset, offset + safePageSize);

      return {
        items: pagedRows.map((r) => {
          const base = this.mapFarmRowToDto(r);
          const userAccess = accessMap.get(r.id);
          return userAccess
            ? {
                ...base,
                myFarmRole: userAccess.myFarmRole,
                myFarmRoleLabel: userAccess.myFarmRoleLabel,
                myPermissions: userAccess.myPermissions,
              }
            : base;
        }),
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

      let nextName = curr.display_alias;
      if (dto.farmName !== undefined) {
        const farmNameValidation = validateAndNormalizeFarmName(
          dto.farmName,
          actor.locale
        );
        if (!farmNameValidation.valid || !farmNameValidation.normalizedName) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: farmNameValidation.errorCode ?? 'ERR_FARM_NAME_EMPTY',
            title: farmNameValidation.title ?? 'Invalid Farm Name',
            farmerFriendlyDetail:
              farmNameValidation.farmerFriendlyMessage ??
              'Please enter a valid farm name containing at least one letter.',
          });
        }
        nextName = farmNameValidation.normalizedName;
      }
      const nextDistrict = dto.districtName
        ? this.assertNonEmptyText(dto.districtName, 'district name')
        : curr.district_name;
      const nextTaluka = dto.talukaName
        ? this.assertNonEmptyText(dto.talukaName, 'taluka name')
        : curr.taluka_name;
      const nextVillage = dto.villageName
        ? this.assertNonEmptyText(dto.villageName, 'village name')
        : curr.village_name;
      const hasAreaUpdate =
        dto.declaredAreaHectares !== undefined ||
        (dto.declaredAreaValue !== undefined &&
          dto.declaredAreaValue !== null &&
          String(dto.declaredAreaValue).trim() !== '');
      const nextArea = hasAreaUpdate
        ? this.normalizeDeclaredAreaHectares({
            declaredAreaHectares: dto.declaredAreaHectares,
            declaredAreaValue: dto.declaredAreaValue,
            declaredAreaUnit: dto.declaredAreaUnit,
            entityLabel: 'farm',
          })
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

      if (hasAreaUpdate) {
        const allocatedParcelsRes = await tx.query<{
          allocated_ha: string | null;
        }>(
          `SELECT COALESCE(SUM(declared_area_hectares), 0)::TEXT AS allocated_ha
           FROM public.land_parcels
           WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND lifecycle_status <> 'ARCHIVED'`,
          [actor.tenantId, cleanFarmId]
        );
        const allocatedParcelsHa = Number(
          allocatedParcelsRes.rows[0]?.allocated_ha ?? 0
        );
        if (nextArea + 0.005 < allocatedParcelsHa) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_FARM_AREA_BELOW_ALLOCATED_PARCELS',
            title: 'Farm Area Smaller Than Active Parcels',
            farmerFriendlyDetail: `Total farm area (${nextArea.toFixed(4)} ha) cannot be smaller than the combined area of its active land parcels (${allocatedParcelsHa.toFixed(4)} ha).`,
          });
        }
      }

      const nextStatus: FarmLifecycleStatus =
        dto.farmStatus ?? curr.farm_status;
      if (nextStatus === 'ARCHIVED' && curr.farm_status !== 'ARCHIVED') {
        await this.assertFarmCanBeArchived(tx, actor.tenantId, cleanFarmId);
      }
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

      const accessMap = await this.resolveUserFarmAccessMap(tx, actor);
      const userAccess = accessMap.get(cleanFarmId);
      const mapped = this.mapFarmRowToDto(updateRes.rows[0]);
      return {
        ...mapped,
        ...(userAccess
          ? {
              myFarmRole: userAccess.myFarmRole,
              myFarmRoleLabel: userAccess.myFarmRoleLabel,
              myPermissions: userAccess.myPermissions,
            }
          : {}),
        feedback: buildFarmerFeedback('FARM_UPDATED_SUCCESS', actor.locale),
      };
    });
  }

  private async assertFarmCanBeArchived(
    tx: TenantTransactionClient,
    tenantId: string,
    farmId: string
  ): Promise<void> {
    const [parcelRes, plotRes, cycleRes, lotRes] = await Promise.all([
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.land_parcels
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND lifecycle_status <> 'ARCHIVED'`,
        [tenantId, farmId]
      ),
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.plots
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND plot_status <> 'ARCHIVED'`,
        [tenantId, farmId]
      ),
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.crop_cycles
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND lifecycle_status IN ('PLANNED', 'ACTIVE')`,
        [tenantId, farmId]
      ),
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND lot_status IN ('HARVESTED', 'STORED', 'RESERVED')`,
        [tenantId, farmId]
      ),
    ]);

    const activeParcels = Number.parseInt(parcelRes.rows[0]?.cnt ?? '0', 10);
    const activePlots = Number.parseInt(plotRes.rows[0]?.cnt ?? '0', 10);
    const activeCycles = Number.parseInt(cycleRes.rows[0]?.cnt ?? '0', 10);
    const openLots = Number.parseInt(lotRes.rows[0]?.cnt ?? '0', 10);

    const blockers: string[] = [];
    if (activeParcels > 0) {
      blockers.push(`${activeParcels} active land parcel${activeParcels === 1 ? '' : 's'}`);
    }
    if (activePlots > 0) {
      blockers.push(`${activePlots} active plot${activePlots === 1 ? '' : 's'}`);
    }
    if (activeCycles > 0) {
      blockers.push(`${activeCycles} active/planned crop cycle${activeCycles === 1 ? '' : 's'}`);
    }
    if (openLots > 0) {
      blockers.push(`${openLots} open produce lot${openLots === 1 ? '' : 's'}`);
    }

    if (blockers.length > 0) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_FARM_HAS_ACTIVE_DEPENDENCIES',
        title: 'Cannot Archive Farm With Active Records',
        farmerFriendlyDetail: `This farm still has ${blockers.join(', ')}. Please complete or cancel active crop cycles, close open produce lots, and archive all plots and land parcels before archiving this farm.`,
      });
    }
  }

  private async assertLandParcelCanBeArchived(
    tx: TenantTransactionClient,
    tenantId: string,
    parcelId: string
  ): Promise<void> {
    const [plotRes, cycleRes] = await Promise.all([
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.plots
         WHERE tenant_id = $1::UUID AND land_parcel_id = $2::UUID AND plot_status <> 'ARCHIVED'`,
        [tenantId, parcelId]
      ),
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.crop_cycles
         WHERE tenant_id = $1::UUID AND land_parcel_id = $2::UUID AND lifecycle_status IN ('PLANNED', 'ACTIVE')`,
        [tenantId, parcelId]
      ),
    ]);

    const activePlots = Number.parseInt(plotRes.rows[0]?.cnt ?? '0', 10);
    const activeCycles = Number.parseInt(cycleRes.rows[0]?.cnt ?? '0', 10);
    const blockers: string[] = [];
    if (activePlots > 0) {
      blockers.push(`${activePlots} active plot${activePlots === 1 ? '' : 's'}`);
    }
    if (activeCycles > 0) {
      blockers.push(`${activeCycles} active/planned crop cycle${activeCycles === 1 ? '' : 's'}`);
    }

    if (blockers.length > 0) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_PARCEL_HAS_ACTIVE_DEPENDENCIES',
        title: 'Cannot Archive Land Parcel With Active Plots',
        farmerFriendlyDetail: `This land parcel still has ${blockers.join(' and ')}. Please complete or cancel active crops and archive all plots inside this parcel before archiving it.`,
      });
    }
  }

  private async assertPlotCanBeArchived(
    tx: TenantTransactionClient,
    tenantId: string,
    plotId: string
  ): Promise<void> {
    const [cycleRes, lotRes] = await Promise.all([
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.crop_cycles
         WHERE tenant_id = $1::UUID AND plot_id = $2::UUID AND lifecycle_status IN ('PLANNED', 'ACTIVE')`,
        [tenantId, plotId]
      ),
      tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND plot_id = $2::UUID AND lot_status IN ('HARVESTED', 'STORED', 'RESERVED')`,
        [tenantId, plotId]
      ),
    ]);

    const activeCycles = Number.parseInt(cycleRes.rows[0]?.cnt ?? '0', 10);
    const openLots = Number.parseInt(lotRes.rows[0]?.cnt ?? '0', 10);
    const blockers: string[] = [];
    if (activeCycles > 0) {
      blockers.push(`${activeCycles} active/planned crop cycle${activeCycles === 1 ? '' : 's'}`);
    }
    if (openLots > 0) {
      blockers.push(`${openLots} open produce lot${openLots === 1 ? '' : 's'}`);
    }

    if (blockers.length > 0) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_PLOT_HAS_ACTIVE_DEPENDENCIES',
        title: 'Cannot Archive Plot With Active Crops or Lots',
        farmerFriendlyDetail: `This plot still has ${blockers.join(' and ')}. Please complete or cancel active crop cycles and close open produce lots before archiving this plot.`,
      });
    }
  }

  /**
   * GC-06.1: Safely archives a farm after verifying RBAC and zero active dependent records.
   * Idempotent when already ARCHIVED.
   */
  public async archiveFarm(
    actor: RequestActorContext,
    farmId: string,
    reason?: string
  ): Promise<FarmResponseDto & { readonly alreadyArchived: boolean }> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 240)
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MODIFY_OPERATIONAL'
      );

      const currRes = await tx.query<{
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
        `SELECT * FROM public.farms WHERE tenant_id = $1::UUID AND id = $2::UUID FOR UPDATE`,
        [actor.tenantId, cleanFarmId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail: 'The requested farm was not found.',
        });
      }

      const accessMap = await this.resolveUserFarmAccessMap(tx, actor);
      const userAccess = accessMap.get(cleanFarmId);

      if (curr.farm_status === 'ARCHIVED') {
        const mapped = this.mapFarmRowToDto(curr);
        return {
          ...mapped,
          ...(userAccess
            ? {
                myFarmRole: userAccess.myFarmRole,
                myFarmRoleLabel: userAccess.myFarmRoleLabel,
                myPermissions: userAccess.myPermissions,
              }
            : {}),
          alreadyArchived: true,
        };
      }

      await this.assertFarmCanBeArchived(tx, actor.tenantId, cleanFarmId);

      const archivedAtIso = new Date().toISOString();
      const updateRes = await tx.query<typeof curr>(
        `UPDATE public.farms
         SET farm_status = 'ARCHIVED',
             archived_at = COALESCE(archived_at, $3::TIMESTAMPTZ),
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [actor.tenantId, cleanFarmId, archivedAtIso]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARM',
        entityId: cleanFarmId,
        actionType: 'FARM_ARCHIVED',
        summaryText: `Archived farm "${curr.display_alias}"`,
        payload: {
          previousStatus: curr.farm_status,
          nextStatus: 'ARCHIVED',
          archivedAtIso,
          reason: cleanReason,
        },
      });

      const mapped = this.mapFarmRowToDto(updateRes.rows[0]);
      return {
        ...mapped,
        ...(userAccess
          ? {
              myFarmRole: userAccess.myFarmRole,
              myFarmRoleLabel: userAccess.myFarmRoleLabel,
              myPermissions: userAccess.myPermissions,
            }
          : {}),
        alreadyArchived: false,
      };
    });
  }

  /**
   * GC-06.1: Safely archives a land parcel after verifying RBAC and zero active plots/crops.
   * Idempotent when already ARCHIVED.
   */
  public async archiveLandParcel(
    actor: RequestActorContext,
    parcelId: string,
    reason?: string
  ): Promise<LandParcelResponseDto & { readonly alreadyArchived: boolean }> {
    const cleanParcelId = this.assertUuid(parcelId, 'land parcel');
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 240)
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<{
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
        `SELECT * FROM public.land_parcels WHERE tenant_id = $1::UUID AND id = $2::UUID FOR UPDATE`,
        [actor.tenantId, cleanParcelId]
      );
      const curr = currRes.rows[0];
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
        const rels = await this.loadParcelRelationships(
          tx,
          actor.tenantId,
          cleanParcelId
        );
        return {
          ...this.mapParcelRowToDto(curr, rels, actor.locale),
          alreadyArchived: true,
        };
      }

      await this.assertLandParcelCanBeArchived(
        tx,
        actor.tenantId,
        cleanParcelId
      );

      const archivedAtIso = new Date().toISOString();
      const updateRes = await tx.query<typeof curr>(
        `UPDATE public.land_parcels
         SET lifecycle_status = 'ARCHIVED',
             marketplace_eligible = FALSE,
             certification_eligible = FALSE,
             standalone_estate_eligible = FALSE,
             archived_at = COALESCE(archived_at, $3::TIMESTAMPTZ),
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [actor.tenantId, cleanParcelId, archivedAtIso]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PARCEL',
        entityId: cleanParcelId,
        actionType: 'PARCEL_ARCHIVED',
        summaryText: `Archived land parcel "${curr.display_alias}"`,
        payload: {
          farmId: curr.farm_id,
          previousStatus: curr.lifecycle_status,
          nextLifecycle: 'ARCHIVED',
          archivedAtIso,
          reason: cleanReason,
        },
      });

      const rels = await this.loadParcelRelationships(
        tx,
        actor.tenantId,
        cleanParcelId
      );
      return {
        ...this.mapParcelRowToDto(updateRes.rows[0], rels, actor.locale),
        alreadyArchived: false,
      };
    });
  }

  /**
   * GC-06.1: Safely archives a cultivation plot after verifying RBAC and zero active crops/open produce lots.
   * Idempotent when already ARCHIVED.
   */
  public async archivePlot(
    actor: RequestActorContext,
    plotId: string,
    reason?: string
  ): Promise<PlotResponseDto & { readonly alreadyArchived: boolean }> {
    const cleanPlotId = this.assertUuid(plotId, 'plot');
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 240)
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<{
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
        `SELECT * FROM public.plots WHERE tenant_id = $1::UUID AND id = $2::UUID FOR UPDATE`,
        [actor.tenantId, cleanPlotId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PLOT_NOT_FOUND',
          title: 'Plot Not Found',
          farmerFriendlyDetail:
            'The requested cultivation plot was not found.',
        });
      }

      await this.assertFarmAccessPermission(
        tx,
        actor,
        curr.farm_id,
        'MODIFY_OPERATIONAL'
      );

      if (curr.plot_status === 'ARCHIVED') {
        return {
          ...this.mapPlotRowToDto(curr),
          alreadyArchived: true,
        };
      }

      await this.assertPlotCanBeArchived(tx, actor.tenantId, cleanPlotId);

      const archivedAtIso = new Date().toISOString();
      const updateRes = await tx.query<typeof curr>(
        `UPDATE public.plots
         SET plot_status = 'ARCHIVED',
             archived_at = COALESCE(archived_at, $3::TIMESTAMPTZ),
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [actor.tenantId, cleanPlotId, archivedAtIso]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PLOT',
        entityId: cleanPlotId,
        actionType: 'PLOT_ARCHIVED',
        summaryText: `Archived plot "${curr.display_alias}"`,
        payload: {
          farmId: curr.farm_id,
          parcelId: curr.land_parcel_id,
          previousStatus: curr.plot_status,
          nextStatus: 'ARCHIVED',
          archivedAtIso,
          reason: cleanReason,
        },
      });

      return {
        ...this.mapPlotRowToDto(updateRes.rows[0]),
        alreadyArchived: false,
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

      const existingActiveAssign = await tx.query<{ id: string }>(
        `SELECT id FROM public.farm_management_assignments
         WHERE tenant_id = $1::UUID
           AND farm_id = $2::UUID
           AND assigned_user_id = $3::UUID
           AND status = 'ACTIVE'
           AND revoked_at IS NULL
         LIMIT 1`,
        [actor.tenantId, cleanFarmId, assignedUserId]
      );
      if (existingActiveAssign.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_FARM_WORKER_ASSIGNMENT',
          title: 'Worker Already Assigned to Farm',
          farmerFriendlyDetail:
            'This person already has an active role assignment on this farm. Use the edit option to update their role or permissions.',
        });
      }

      const assignmentId = generateUuidV7();
      const canAccessOperational = dto.canAccessOperationalData ?? true;
      const canAccessFinancial =
        dto.canAccessFinancialData ??
        (dto.assignmentRole === 'FARM_OPERATOR' ||
          dto.assignmentRole === 'FAMILY_MEMBER');
      const canModify =
        dto.canModifyParcelsAndPlots ??
        (dto.assignmentRole === 'FARM_OPERATOR' ||
          dto.assignmentRole === 'FAMILY_MEMBER' ||
          dto.assignmentRole === 'FARM_MANAGER');
      const canRecord =
        dto.canRecordActivities ??
        (dto.assignmentRole !== 'VIEWER' && canAccessOperational);

      await tx.query(
        `INSERT INTO public.farm_management_assignments (
          id, tenant_id, farm_id, assigned_user_id, assignment_role,
          can_access_operational_data, can_access_financial_data, can_modify_parcels_and_plots,
          can_record_activities, relationship_label, assigned_by_user_id,
          valid_from, valid_to, status
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5,
          $6, $7, $8,
          $9, $10, $11::UUID,
          COALESCE($12::DATE, CURRENT_DATE), $13::DATE, 'ACTIVE'
        )`,
        [
          assignmentId,
          actor.tenantId,
          cleanFarmId,
          assignedUserId,
          dto.assignmentRole,
          canAccessOperational,
          canAccessFinancial,
          canModify,
          canRecord,
          dto.relationshipLabel?.trim() || null,
          actor.userId,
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
          canModify,
          canRecord,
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
        canRecordActivities: canRecord,
        status: 'ACTIVE',
      };
    });
  }

  // ============================================================================
  // 2B. GC-02 FARM STAFFING: OWNER, FAMILY MEMBER, MANAGER & SERVANT/WORKER
  // ============================================================================
  public async listFarmStaffMembers(
    actor: RequestActorContext,
    farmId: string
  ): Promise<readonly FarmStaffMemberResponseDto[]> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'VIEW_OPERATIONAL'
      );

      const farmRes = await tx.query<{
        id: string;
        primary_owner_user_id: string | null;
        primary_operator_user_id: string;
      }>(
        `SELECT id, primary_owner_user_id, primary_operator_user_id
         FROM public.farms
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanFarmId]
      );
      const farm = farmRes.rows[0];
      if (!farm) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail: 'The requested farm was not found.',
        });
      }

      const res = await tx.query<{
        id: string;
        farm_id: string;
        assigned_user_id: string;
        assignment_role: FarmStaffAssignmentRole;
        relationship_label: string | null;
        can_access_operational_data: boolean;
        can_access_financial_data: boolean;
        can_modify_parcels_and_plots: boolean;
        can_record_activities: boolean | null;
        status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
        created_at: Date | string;
        revoked_at: Date | string | null;
        public_display_id: string;
        display_name: string;
        phone_e164: string | null;
      }>(
        `SELECT fma.id,
                fma.farm_id,
                fma.assigned_user_id,
                fma.assignment_role,
                fma.relationship_label,
                fma.can_access_operational_data,
                fma.can_access_financial_data,
                fma.can_modify_parcels_and_plots,
                fma.can_record_activities,
                fma.status,
                fma.created_at,
                fma.revoked_at,
                ua.public_display_id,
                ua.display_name,
                ua.phone_e164
         FROM public.farm_management_assignments fma
         INNER JOIN public.user_accounts ua
           ON ua.tenant_id = fma.tenant_id AND ua.id = fma.assigned_user_id
         WHERE fma.tenant_id = $1::UUID
           AND fma.farm_id = $2::UUID
         ORDER BY
           (CASE WHEN fma.assigned_user_id = $3::UUID THEN 0 ELSE 1 END) ASC,
           (CASE WHEN fma.status = 'ACTIVE' AND fma.revoked_at IS NULL THEN 0 ELSE 1 END) ASC,
           fma.created_at ASC`,
        [actor.tenantId, cleanFarmId, farm.primary_operator_user_id]
      );

      return res.rows.map((r) => {
        const isPrimary = r.assigned_user_id === farm.primary_operator_user_id;
        const canRecord =
          r.can_record_activities !== undefined && r.can_record_activities !== null
            ? Boolean(r.can_record_activities)
            : Boolean(r.can_access_operational_data);
        const formattedRoleLabel = formatFarmRoleLabel(
          isPrimary ? 'FARM_OWNER' : r.assignment_role,
          actor.locale
        );
        const effectiveStatus = r.revoked_at ? 'REVOKED' : r.status;
        return {
          assignmentId: r.id,
          farmId: r.farm_id,
          assignedUserId: r.assigned_user_id,
          publicDisplayId: r.public_display_id,
          displayName: r.display_name,
          phoneE164: r.phone_e164 ?? '',
          assignmentRole: r.assignment_role,
          assignedRole: r.assignment_role,
          roleLabel: formattedRoleLabel,
          assignedRoleLabel: formattedRoleLabel,
          relationshipLabel: r.relationship_label ?? null,
          isPrimaryOwnerOrOperator: isPrimary,
          canAccessOperationalData: Boolean(r.can_access_operational_data),
          canAccessFinancialData: Boolean(r.can_access_financial_data),
          canModifyParcelsAndPlots: Boolean(r.can_modify_parcels_and_plots),
          canRecordActivities: canRecord,
          status: effectiveStatus,
          isActive: effectiveStatus === 'ACTIVE',
          createdAtIso: new Date(r.created_at).toISOString(),
          revokedAtIso: r.revoked_at
            ? new Date(r.revoked_at).toISOString()
            : null,
        };
      });
    });
  }

  public async addFarmStaffMember(
    actor: RequestActorContext,
    farmId: string,
    dto: AddFarmStaffMemberRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');
    const displayName = this.assertNonEmptyText(
      dto.displayName,
      'member or worker name'
    );
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);
    const resolvedRole = dto.assignmentRole ?? dto.assignedRole;
    const validRoles: readonly FarmStaffAssignmentRole[] = [
      'FARM_OPERATOR',
      'FAMILY_MEMBER',
      'FARM_MANAGER',
      'WORKER',
      'VIEWER',
    ];
    if (!resolvedRole || !validRoles.includes(resolvedRole)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_STAFF_ROLE',
        title: 'Invalid Farm Role',
        farmerFriendlyDetail:
          'Please select a valid farm role (Family Member, Farm Manager, Farm Worker / Servant, or View Only).',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MANAGE_FARM_STAFF'
      );

      if (this.subscriptionEntitlements) {
        await this.subscriptionEntitlements.assertUsageQuotaInTx(
          tx,
          actor,
          'max_worker_accounts',
          1
        );
      }

      const farmRes = await tx.query<{
        id: string;
        display_alias: string;
        primary_operator_user_id: string;
      }>(
        `SELECT id, display_alias, primary_operator_user_id
         FROM public.farms
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanFarmId]
      );
      const farm = farmRes.rows[0];
      if (!farm) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail: 'The requested farm was not found.',
        });
      }

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      // Resolve or create the single canonical user identity for this phoneE164 across all farms/tenants
      const canonicalIdentity = (await this.resolveOrCreateCanonicalUserIdentity(
        {
          phoneE164,
          displayName,
          preferredLocale: actor.locale,
          allowCreate: true,
          tenantCode,
        }
      ))!;

      // 1. Find or create user account by phoneE164 in this workspace using the canonical userId
      const existingUserRes = await tx.query<{
        id: string;
        public_display_id: string;
        display_name: string;
      }>(
        `SELECT id, public_display_id, display_name
         FROM public.user_accounts
         WHERE tenant_id = $1::UUID AND phone_e164 = $2
         ORDER BY created_at ASC
         LIMIT 1`,
        [actor.tenantId, phoneE164]
      );

      let targetUserId: string;
      let targetPublicDisplayId: string;
      const targetDisplayName = displayName;

      if (existingUserRes.rows[0]) {
        targetUserId = existingUserRes.rows[0].id;
        targetPublicDisplayId = existingUserRes.rows[0].public_display_id;
        await tx.query(
          `UPDATE public.user_accounts
           SET display_name = $3,
               account_lifecycle_status = 'ACTIVE',
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, targetUserId, displayName]
        );
      } else {
        targetUserId = canonicalIdentity.userId;
        targetPublicDisplayId = canonicalIdentity.publicDisplayId;
        await tx.query(
          `INSERT INTO public.user_accounts (
            id, tenant_id, public_display_id, account_lifecycle_status,
            phone_e164, display_name, preferred_locale, primary_role
          ) VALUES ($1::UUID, $2::UUID, $3, 'ACTIVE', $4, $5, $6, $7)`,
          [
            targetUserId,
            actor.tenantId,
            targetPublicDisplayId,
            phoneE164,
            displayName,
            actor.locale,
            resolvedRole,
          ]
        );
      }

      // 2. Ensure active tenant_membership exists so worker/family member can authenticate into this workspace
      const canManageWorkspaceFarms = resolvedRole === 'FARM_OPERATOR';
      const canManageParcelsAndPlots =
        dto.canModifyParcelsAndPlots ??
        (resolvedRole === 'FARM_OPERATOR' ||
          resolvedRole === 'FAMILY_MEMBER' ||
          resolvedRole === 'FARM_MANAGER');
      const canViewFinancials =
        dto.canAccessFinancialData ??
        (resolvedRole === 'FARM_OPERATOR' ||
          resolvedRole === 'FAMILY_MEMBER');

      await tx.query(
        `INSERT INTO public.tenant_memberships (
          id, tenant_id, user_id, membership_role,
          can_manage_farms, can_manage_parcels, can_manage_plots, can_view_financials, status
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5, $6, $7, $8, 'ACTIVE')
        ON CONFLICT (tenant_id, user_id) DO UPDATE
          SET status = 'ACTIVE',
              updated_at = clock_timestamp()`,
        [
          generateUuidV7(),
          actor.tenantId,
          targetUserId,
          resolvedRole,
          canManageWorkspaceFarms,
          canManageParcelsAndPlots,
          canManageParcelsAndPlots,
          canViewFinancials,
        ]
      );

      // 3. Create or reactivate farm_management_assignments row for this specific farm
      const canAccessOperational = dto.canAccessOperationalData ?? true;
      const canRecordActivities =
        dto.canRecordActivities ??
        (resolvedRole !== 'VIEWER' && canAccessOperational);
      const relationshipLabel = dto.relationshipLabel?.trim() || null;

      const existingAssignRes = await tx.query<{
        id: string;
        status: string;
        revoked_at: Date | string | null;
        created_at: Date | string;
      }>(
        `SELECT id, status, revoked_at, created_at
         FROM public.farm_management_assignments
         WHERE tenant_id = $1::UUID
           AND farm_id = $2::UUID
           AND assigned_user_id = $3::UUID
         ORDER BY (CASE WHEN status = 'ACTIVE' AND revoked_at IS NULL THEN 0 ELSE 1 END) ASC,
                  created_at DESC
         LIMIT 1`,
        [actor.tenantId, cleanFarmId, targetUserId]
      );

      if (
        existingAssignRes.rows[0] &&
        existingAssignRes.rows[0].status === 'ACTIVE' &&
        !existingAssignRes.rows[0].revoked_at
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_FARM_WORKER_ASSIGNMENT',
          title: 'Worker Already Assigned to Farm',
          farmerFriendlyDetail:
            'This person already has an active role assignment on this farm. Use the edit option to update their role or permissions.',
        });
      }

      let assignmentId: string;
      let createdAtIso: string;

      if (existingAssignRes.rows[0]) {
        assignmentId = existingAssignRes.rows[0].id;
        createdAtIso = new Date(
          existingAssignRes.rows[0].created_at
        ).toISOString();
        await tx.query(
          `UPDATE public.farm_management_assignments
           SET assignment_role = $4,
               relationship_label = $5,
               can_access_operational_data = $6,
               can_access_financial_data = $7,
               can_modify_parcels_and_plots = $8,
               can_record_activities = $9,
               assigned_by_user_id = $10::UUID,
               status = 'ACTIVE',
               revoked_at = NULL,
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND id = $3::UUID`,
          [
            actor.tenantId,
            cleanFarmId,
            assignmentId,
            resolvedRole,
            relationshipLabel,
            canAccessOperational,
            canViewFinancials,
            canManageParcelsAndPlots,
            canRecordActivities,
            actor.userId,
          ]
        );
      } else {
        assignmentId = generateUuidV7();
        const insRes = await tx.query<{ created_at: Date | string }>(
          `INSERT INTO public.farm_management_assignments (
            id, tenant_id, farm_id, assigned_user_id, assignment_role,
            relationship_label, can_access_operational_data, can_access_financial_data,
            can_modify_parcels_and_plots, can_record_activities, assigned_by_user_id, status
          ) VALUES (
            $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5,
            $6, $7, $8,
            $9, $10, $11::UUID, 'ACTIVE'
          ) RETURNING created_at`,
          [
            assignmentId,
            actor.tenantId,
            cleanFarmId,
            targetUserId,
            resolvedRole,
            relationshipLabel,
            canAccessOperational,
            canViewFinancials,
            canManageParcelsAndPlots,
            canRecordActivities,
            actor.userId,
          ]
        );
        createdAtIso = new Date(insRes.rows[0].created_at).toISOString();
      }

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'RELATIONSHIP',
        entityId: assignmentId,
        actionType: 'FARM_STAFF_ASSIGNED',
        summaryText: `Added ${targetDisplayName} (${phoneE164}) as ${resolvedRole} on farm "${farm.display_alias}"`,
        payload: {
          farmId: cleanFarmId,
          assignedUserId: targetUserId,
          phoneE164,
          assignmentRole: resolvedRole,
          relationshipLabel,
          canAccessOperational,
          canViewFinancials,
          canManageParcelsAndPlots,
          canRecordActivities,
        },
      });

      const isPrimary = targetUserId === farm.primary_operator_user_id;
      const formattedLabel = formatFarmRoleLabel(
        isPrimary ? 'FARM_OWNER' : resolvedRole,
        actor.locale
      );
      return {
        assignmentId,
        farmId: cleanFarmId,
        assignedUserId: targetUserId,
        publicDisplayId: targetPublicDisplayId,
        displayName: targetDisplayName,
        phoneE164,
        assignmentRole: resolvedRole,
        assignedRole: resolvedRole,
        roleLabel: formattedLabel,
        assignedRoleLabel: formattedLabel,
        relationshipLabel,
        isPrimaryOwnerOrOperator: isPrimary,
        canAccessOperationalData: canAccessOperational,
        canAccessFinancialData: canViewFinancials,
        canModifyParcelsAndPlots: canManageParcelsAndPlots,
        canRecordActivities,
        status: 'ACTIVE',
        isActive: true,
        createdAtIso,
        revokedAtIso: null,
        feedback: buildFarmerFeedback(
          'FARM_STAFF_ASSIGNED_SUCCESS',
          actor.locale
        ),
      };
    });
  }

  public async updateFarmStaffAssignment(
    actor: RequestActorContext,
    farmId: string,
    assignmentId: string,
    dto: UpdateFarmStaffAssignmentRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const cleanFarmId = this.assertUuid(farmId, 'farm');
    const cleanAssignmentId = this.assertUuid(assignmentId, 'staff assignment');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmAccessPermission(
        tx,
        actor,
        cleanFarmId,
        'MANAGE_FARM_STAFF'
      );

      const farmRes = await tx.query<{
        id: string;
        display_alias: string;
        primary_operator_user_id: string;
      }>(
        `SELECT id, display_alias, primary_operator_user_id
         FROM public.farms
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanFarmId]
      );
      const farm = farmRes.rows[0];
      if (!farm) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail: 'The requested farm was not found.',
        });
      }

      const currRes = await tx.query<{
        id: string;
        farm_id: string;
        assigned_user_id: string;
        assignment_role: FarmStaffAssignmentRole;
        relationship_label: string | null;
        can_access_operational_data: boolean;
        can_access_financial_data: boolean;
        can_modify_parcels_and_plots: boolean;
        can_record_activities: boolean | null;
        status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
        created_at: Date | string;
        revoked_at: Date | string | null;
        public_display_id: string;
        display_name: string;
        phone_e164: string | null;
      }>(
        `SELECT fma.*,
                ua.public_display_id,
                ua.display_name,
                ua.phone_e164
         FROM public.farm_management_assignments fma
         INNER JOIN public.user_accounts ua
           ON ua.tenant_id = fma.tenant_id AND ua.id = fma.assigned_user_id
         WHERE fma.tenant_id = $1::UUID
           AND fma.farm_id = $2::UUID
           AND fma.id = $3::UUID`,
        [actor.tenantId, cleanFarmId, cleanAssignmentId]
      );

      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ASSIGNMENT_NOT_FOUND',
          title: 'Farm Staff Member Not Found',
          farmerFriendlyDetail:
            'The requested farm team member assignment was not found.',
        });
      }

      const requestedRevoke =
        dto.revokeAccess === true || dto.status === 'REVOKED';

      if (
        curr.assigned_user_id === farm.primary_operator_user_id &&
        requestedRevoke
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_CANNOT_REVOKE_PRIMARY_FARM_OWNER',
          title: 'Cannot Revoke Farm Owner',
          farmerFriendlyDetail:
            'The primary farm owner cannot have their access to their own farm revoked.',
        });
      }

      const nextRole: FarmStaffAssignmentRole =
        dto.assignmentRole ?? dto.assignedRole ?? curr.assignment_role;
      const nextRelLabel =
        dto.relationshipLabel !== undefined
          ? dto.relationshipLabel.trim() || null
          : curr.relationship_label;
      const nextOperational =
        dto.canAccessOperationalData ?? curr.can_access_operational_data;
      const nextFinancial =
        dto.canAccessFinancialData ?? curr.can_access_financial_data;
      const nextModify =
        dto.canModifyParcelsAndPlots ?? curr.can_modify_parcels_and_plots;
      const nextRecord =
        dto.canRecordActivities ??
        (curr.can_record_activities !== null
          ? curr.can_record_activities
          : curr.can_access_operational_data);
      const nextStatus: 'ACTIVE' | 'REVOKED' =
        dto.revokeAccess !== undefined
          ? dto.revokeAccess
            ? 'REVOKED'
            : 'ACTIVE'
          : (dto.status ?? (curr.revoked_at ? 'REVOKED' : 'ACTIVE'));
      const nextRevokedAt =
        nextStatus === 'REVOKED'
          ? curr.revoked_at
            ? new Date(curr.revoked_at).toISOString()
            : new Date().toISOString()
          : null;

      await tx.query(
        `UPDATE public.farm_management_assignments
         SET assignment_role = $4,
             relationship_label = $5,
             can_access_operational_data = $6,
             can_access_financial_data = $7,
             can_modify_parcels_and_plots = $8,
             can_record_activities = $9,
             status = $10,
             revoked_at = $11::TIMESTAMPTZ,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND id = $3::UUID`,
        [
          actor.tenantId,
          cleanFarmId,
          cleanAssignmentId,
          nextRole,
          nextRelLabel,
          nextOperational,
          nextFinancial,
          nextModify,
          nextRecord,
          nextStatus,
          nextRevokedAt,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'RELATIONSHIP',
        entityId: cleanAssignmentId,
        actionType:
          nextStatus === 'REVOKED'
            ? 'FARM_STAFF_REVOKED'
            : 'FARM_STAFF_UPDATED',
        summaryText:
          nextStatus === 'REVOKED'
            ? `Revoked farm access for ${curr.display_name} on "${farm.display_alias}"`
            : `Updated farm permissions for ${curr.display_name} (${nextRole}) on "${farm.display_alias}"`,
        payload: {
          farmId: cleanFarmId,
          assignedUserId: curr.assigned_user_id,
          nextRole,
          nextStatus,
          nextOperational,
          nextFinancial,
          nextModify,
          nextRecord,
        },
      });

      const isPrimary = curr.assigned_user_id === farm.primary_operator_user_id;
      const feedbackKey =
        nextStatus === 'REVOKED'
          ? 'FARM_STAFF_REVOKED_SUCCESS'
          : 'FARM_STAFF_UPDATED_SUCCESS';
      const formattedLabel = formatFarmRoleLabel(
        isPrimary ? 'FARM_OWNER' : nextRole,
        actor.locale
      );

      return {
        assignmentId: cleanAssignmentId,
        farmId: cleanFarmId,
        assignedUserId: curr.assigned_user_id,
        publicDisplayId: curr.public_display_id,
        displayName: curr.display_name,
        phoneE164: curr.phone_e164 ?? '',
        assignmentRole: nextRole,
        assignedRole: nextRole,
        roleLabel: formattedLabel,
        assignedRoleLabel: formattedLabel,
        relationshipLabel: nextRelLabel,
        isPrimaryOwnerOrOperator: isPrimary,
        canAccessOperationalData: Boolean(nextOperational),
        canAccessFinancialData: Boolean(nextFinancial),
        canModifyParcelsAndPlots: Boolean(nextModify),
        canRecordActivities: Boolean(nextRecord),
        status: nextStatus,
        isActive: nextStatus === 'ACTIVE',
        createdAtIso: new Date(curr.created_at).toISOString(),
        revokedAtIso: nextRevokedAt,
        feedback: buildFarmerFeedback(feedbackKey, actor.locale),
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

    let validatedOwnershipSharePct = 100.0;
    if (dto.ownershipSharePct !== undefined && dto.ownershipSharePct !== null) {
      const shareValidation = validateKrishiSetuNumericField(
        'OWNERSHIP_SHARE_PCT',
        dto.ownershipSharePct,
        { customErrorCode: 'ERR_INVALID_OWNERSHIP_SHARE_PCT' }
      );
      if (!shareValidation.valid || shareValidation.value === null) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode:
            shareValidation.errorCode ?? 'ERR_INVALID_OWNERSHIP_SHARE_PCT',
          title: 'Invalid Ownership Share',
          farmerFriendlyDetail:
            shareValidation.farmerFriendlyMessage ??
            'Please enter an ownership share percentage between 0.01% and 100%.',
        });
      }
      validatedOwnershipSharePct = shareValidation.value;
    }

    const normalizedDeclaredAreaHa = this.normalizeDeclaredAreaHectares({
      declaredAreaHectares: dto.declaredAreaHectares,
      declaredAreaValue: dto.declaredAreaValue,
      declaredAreaUnit: dto.declaredAreaUnit,
      entityLabel: 'land parcel',
    });

    const spatial = this.spatialValidator.validateParcelOrFarmBoundary({
      boundary: dto.boundaryGeoJson,
      declaredAreaHectares: normalizedDeclaredAreaHa,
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

      if (this.subscriptionEntitlements) {
        await this.subscriptionEntitlements.assertUsageQuotaInTx(
          tx,
          actor,
          'max_parcels',
          1
        );
      }

      // Duplicate Survey / Gat Number guard within the same farm and village
      const duplicateSurveyRes = await tx.query<{
        id: string;
        display_alias: string;
      }>(
        `SELECT id, display_alias
         FROM public.land_parcels
         WHERE tenant_id = $1::UUID
           AND farm_id = $2::UUID
           AND UPPER(BTRIM(village_name)) = UPPER(BTRIM($3))
           AND UPPER(BTRIM(survey_gat_number)) = UPPER(BTRIM($4))
           AND lifecycle_status <> 'ARCHIVED'
         LIMIT 1`,
        [actor.tenantId, cleanFarmId, villageName, surveyOrGatNumber]
      );
      if (duplicateSurveyRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_PARCEL_SURVEY_NUMBER',
          title: 'Duplicate Survey / Gat Number',
          farmerFriendlyDetail: `An active land parcel with Survey / Gat number "${surveyOrGatNumber}" already exists in ${villageName} ("${duplicateSurveyRes.rows[0].display_alias}").`,
        });
      }

      // Parcel-in-Farm Area Reconciliation
      const farmAreaRes = await tx.query<{
        declared_area_hectares: string;
        display_alias: string;
      }>(
        `SELECT declared_area_hectares, display_alias
         FROM public.farms
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanFarmId]
      );
      const parentFarm = farmAreaRes.rows[0];
      if (parentFarm) {
        const farmTotalHa = Number(parentFarm.declared_area_hectares);
        const existingParcelsRes = await tx.query<{
          allocated_ha: string | null;
        }>(
          `SELECT COALESCE(SUM(declared_area_hectares), 0)::TEXT AS allocated_ha
           FROM public.land_parcels
           WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND lifecycle_status <> 'ARCHIVED'`,
          [actor.tenantId, cleanFarmId]
        );
        const existingParcelsHa = Number(
          existingParcelsRes.rows[0]?.allocated_ha ?? 0
        );
        const remainingFarmHa = Number(
          Math.max(0, farmTotalHa - existingParcelsHa).toFixed(4)
        );
        if (
          spatial.declaredAreaHectares > farmTotalHa + 0.005 ||
          existingParcelsHa + spatial.declaredAreaHectares >
            farmTotalHa + 0.005
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_PARCEL_AREA_EXCEEDS_FARM_AREA',
            title: 'Parcel Area Exceeds Available Farm Area',
            farmerFriendlyDetail: `Land parcel area (${spatial.declaredAreaHectares.toFixed(4)} ha) cannot be greater than the available farm area (${remainingFarmHa.toFixed(4)} ha remaining out of ${farmTotalHa.toFixed(4)} ha total in "${parentFarm.display_alias}").`,
          });
        }
      }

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
      const sharePct = validatedOwnershipSharePct;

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

      await this.assertFarmAccessPermission(
        tx,
        actor,
        row.farm_id,
        'VIEW_OPERATIONAL'
      );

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
        await this.assertFarmAccessPermission(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else {
        const accessMap = await this.resolveUserFarmAccessMap(tx, actor);
        const authorizedFarmIds: string[] = [];
        for (const [fId, info] of accessMap.entries()) {
          if (info.myPermissions.canAccessOperationalData) {
            authorizedFarmIds.push(fId);
          }
        }
        if (authorizedFarmIds.length === 0) {
          return {
            items: [],
            totalCount: 0,
            page: safePage,
            pageSize: safePageSize,
          };
        }
        const placeholders = authorizedFarmIds.map((fId) => {
          params.push(fId);
          return `$${params.length}::UUID`;
        });
        filterSql += ` AND farm_id IN (${placeholders.join(', ')})`;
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
        village_name: string;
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

      if (nextLifecycle === 'ARCHIVED') {
        await this.assertLandParcelCanBeArchived(
          tx,
          actor.tenantId,
          cleanParcelId
        );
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

      const nextSurveyNumber = dto.surveyOrGatNumber
        ? this.assertNonEmptyText(
            dto.surveyOrGatNumber,
            'survey/gat number',
            64
          )
        : curr.survey_gat_number;

      if (nextLifecycle !== 'ARCHIVED') {
        const duplicateSurveyRes = await tx.query<{
          id: string;
          display_alias: string;
        }>(
          `SELECT id, display_alias
           FROM public.land_parcels
           WHERE tenant_id = $1::UUID
             AND farm_id = $2::UUID
             AND id <> $3::UUID
             AND UPPER(BTRIM(village_name)) = UPPER(BTRIM($4))
             AND UPPER(BTRIM(survey_gat_number)) = UPPER(BTRIM($5))
             AND lifecycle_status <> 'ARCHIVED'
           LIMIT 1`,
          [
            actor.tenantId,
            curr.farm_id,
            cleanParcelId,
            curr.village_name,
            nextSurveyNumber,
          ]
        );
        if (duplicateSurveyRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_DUPLICATE_PARCEL_SURVEY_NUMBER',
            title: 'Duplicate Survey / Gat Number',
            farmerFriendlyDetail: `An active land parcel with Survey / Gat number "${nextSurveyNumber}" already exists in ${curr.village_name} ("${duplicateSurveyRes.rows[0].display_alias}").`,
          });
        }
      }

      const hasAreaInput =
        dto.declaredAreaHectares !== undefined ||
        (dto.declaredAreaValue !== undefined &&
          dto.declaredAreaValue !== null &&
          String(dto.declaredAreaValue).trim() !== '');

      let nextDeclaredArea = hasAreaInput
        ? this.normalizeDeclaredAreaHectares({
            declaredAreaHectares: dto.declaredAreaHectares,
            declaredAreaValue: dto.declaredAreaValue,
            declaredAreaUnit: dto.declaredAreaUnit,
            entityLabel: 'land parcel',
          })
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

      if (dto.boundaryGeoJson || hasAreaInput) {
        // Check Parcel-in-Farm reconciliation first
        const farmAreaRes = await tx.query<{
          declared_area_hectares: string;
          display_alias: string;
        }>(
          `SELECT declared_area_hectares, display_alias
           FROM public.farms
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, curr.farm_id]
        );
        const parentFarm = farmAreaRes.rows[0];
        if (parentFarm) {
          const farmTotalHa = Number(parentFarm.declared_area_hectares);
          const siblingParcelsRes = await tx.query<{
            allocated_ha: string | null;
          }>(
            `SELECT COALESCE(SUM(declared_area_hectares), 0)::TEXT AS allocated_ha
             FROM public.land_parcels
             WHERE tenant_id = $1::UUID
               AND farm_id = $2::UUID
               AND id <> $3::UUID
               AND lifecycle_status <> 'ARCHIVED'`,
            [actor.tenantId, curr.farm_id, cleanParcelId]
          );
          const siblingParcelsHa = Number(
            siblingParcelsRes.rows[0]?.allocated_ha ?? 0
          );
          const remainingFarmHa = Number(
            Math.max(0, farmTotalHa - siblingParcelsHa).toFixed(4)
          );
          if (siblingParcelsHa + nextDeclaredArea > farmTotalHa + 0.005) {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_PARCEL_AREA_EXCEEDS_FARM_AREA',
              title: 'Parcel Area Exceeds Available Farm Area',
              farmerFriendlyDetail: `Land parcel area (${nextDeclaredArea.toFixed(4)} ha) cannot be greater than the available farm area (${remainingFarmHa.toFixed(4)} ha remaining out of ${farmTotalHa.toFixed(4)} ha total in "${parentFarm.display_alias}").`,
            });
          }
        }

        // Check Plot-in-Parcel reconciliation when reducing parcel area
        const childPlotsRes = await tx.query<{
          allocated_plots_ha: string | null;
        }>(
          `SELECT COALESCE(SUM(declared_area_hectares), 0)::TEXT AS allocated_plots_ha
           FROM public.plots
           WHERE tenant_id = $1::UUID
             AND land_parcel_id = $2::UUID
             AND plot_status <> 'ARCHIVED'`,
          [actor.tenantId, cleanParcelId]
        );
        const allocatedPlotsHa = Number(
          childPlotsRes.rows[0]?.allocated_plots_ha ?? 0
        );
        if (nextDeclaredArea + 0.005 < allocatedPlotsHa) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_PARCEL_AREA_BELOW_ALLOCATED_PLOTS',
            title: 'Parcel Area Smaller Than Existing Plots',
            farmerFriendlyDetail: `Land parcel area (${nextDeclaredArea.toFixed(4)} ha) cannot be smaller than the combined area of its existing cultivation plots (${allocatedPlotsHa.toFixed(4)} ha).`,
          });
        }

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
          nextSurveyNumber,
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

    const shareValidation = validateKrishiSetuNumericField(
      'OWNERSHIP_SHARE_PCT',
      dto.ownershipSharePct,
      { customErrorCode: 'ERR_INVALID_OWNERSHIP_SHARE_PCT' }
    );
    if (!shareValidation.valid || shareValidation.value === null) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode:
          shareValidation.errorCode ?? 'ERR_INVALID_OWNERSHIP_SHARE_PCT',
        title: 'Invalid Ownership Share',
        farmerFriendlyDetail:
          shareValidation.farmerFriendlyMessage ??
          'Please enter an ownership share percentage between 0.01% and 100%.',
      });
    }
    const validatedOwnershipSharePct = shareValidation.value;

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
          Number(validatedOwnershipSharePct.toFixed(2)),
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
        summaryText: `Added ${dto.relationshipType} (${validatedOwnershipSharePct}%) for ${holderDisplayName}`,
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
        ownershipSharePct: Number(validatedOwnershipSharePct.toFixed(2)),
        grantsOperationalAccess: grantsOperational,
        grantsFinancialAccess: grantsFinancial,
        verificationStatus: 'PENDING_DOCS',
      };
    });
  }

  // ============================================================================
  // 4. PLOT CRUD & SPATIAL CONTAINMENT / SIBLING-OVERLAP VALIDATION
  // ============================================================================
  private async validatePlotBoundaryWithNativePostgis(
    tx: TenantTransactionClient,
    params: {
      tenantId: string;
      parcelId: string;
      excludePlotId: string | null;
      candidateBoundaryGeoJson: GeoJsonPolygon;
      parentParcelBoundaryGeoJson: GeoJsonMultiPolygon;
    }
  ): Promise<void> {
    if (this.db.getActiveEngine() !== 'postgres_native') {
      return;
    }

    const candidateJson = JSON.stringify(params.candidateBoundaryGeoJson);
    const parentParcelJson = JSON.stringify(params.parentParcelBoundaryGeoJson);

    // 1. Validate polygon geometry and parent parcel containment via native PostGIS 3.6+
    const geomCheckRes = await tx.query<{
      is_valid: boolean;
      valid_reason: string;
      covered_by_parcel: boolean;
      covered_area_ratio: string;
    }>(
      `WITH cand AS (
         SELECT ST_SetSRID(ST_GeomFromGeoJSON($1::TEXT), 4326) AS g
       ),
       par AS (
         SELECT ST_SetSRID(ST_GeomFromGeoJSON($2::TEXT), 4326) AS g
       )
       SELECT
         ST_IsValid(cand.g) AS is_valid,
         ST_IsValidReason(cand.g) AS valid_reason,
         ST_CoveredBy(
           cand.g,
           ST_Buffer(par.g::geography, 0.75)::geometry
         ) AS covered_by_parcel,
         CASE
           WHEN ST_IsValid(cand.g) AND ST_IsValid(par.g) AND ST_Area(cand.g::geography, true) > 0
             THEN (ST_Area(ST_Intersection(cand.g, par.g)::geography, true) / ST_Area(cand.g::geography, true))::TEXT
           ELSE '0'
         END AS covered_area_ratio
       FROM cand, par`,
      [candidateJson, parentParcelJson]
    );

    const geomRow = geomCheckRes.rows[0];
    if (!geomRow || !geomRow.is_valid) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_POLYGON_GEOMETRY',
        title: 'Boundary Lines Cross Each Other',
        farmerFriendlyDetail: `Your plot boundary lines cross over each other (${geomRow?.valid_reason ?? 'Self-intersection'}). Please redraw the corners in order around the edge of your plot.`,
      });
    }

    const coveredRatio = Number(geomRow.covered_area_ratio ?? 0);
    if (!geomRow.covered_by_parcel && coveredRatio < 0.985) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_PLOT_EXTENDS_OUTSIDE_FARM',
        title: 'Plot Extends Outside Your Land Parcel',
        farmerFriendlyDetail:
          'One or more corners or boundary edges of this plot fall outside the selected land parcel boundary. Please keep the plot boundary completely inside your land parcel.',
      });
    }

    // 2. Validate against active sibling plots in the same parent parcel using native PostGIS DE-9IM & geodesic intersection area
    const siblingOverlapRes = await tx.query<{
      sibling_id: string;
      sibling_alias: string;
      is_equal: boolean;
      cand_within_sib: boolean;
      sib_within_cand: boolean;
      touches_only: boolean;
      interior_intersects: boolean;
      overlap_sq_m: string;
      cand_area_sq_m: string;
      sib_area_sq_m: string;
    }>(
      `WITH cand AS (
         SELECT ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($3::TEXT), 4326)) AS g
       )
       SELECT
         p.id::TEXT AS sibling_id,
         p.display_alias AS sibling_alias,
         ST_Equals(cand.g, COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326))) AS is_equal,
         ST_Within(cand.g, COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326))) AS cand_within_sib,
         ST_Within(COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326)), cand.g) AS sib_within_cand,
         ST_Touches(cand.g, COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326))) AS touches_only,
         ST_Relate(cand.g, COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326)), 'T********') AS interior_intersects,
         ST_Area(
           ST_Intersection(
             cand.g,
             ST_MakeValid(COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326)))
           )::geography,
           true
         )::TEXT AS overlap_sq_m,
         ST_Area(cand.g::geography, true)::TEXT AS cand_area_sq_m,
         ST_Area(COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326))::geography, true)::TEXT AS sib_area_sq_m
       FROM public.plots p, cand
       WHERE p.tenant_id = $1::UUID
         AND p.land_parcel_id = $2::UUID
         AND p.plot_status <> 'ARCHIVED'
         AND ($4::UUID IS NULL OR p.id <> $4::UUID)
         AND ST_Intersects(
           cand.g,
           COALESCE(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(p.boundary_geojson::TEXT), 4326))
         )`,
      [
        params.tenantId,
        params.parcelId,
        candidateJson,
        params.excludePlotId,
      ]
    );

    for (const row of siblingOverlapRes.rows) {
      const overlapSqM = Number(row.overlap_sq_m ?? 0);
      const candAreaSqM = Number(row.cand_area_sq_m ?? 0);
      const sibAreaSqM = Number(row.sib_area_sq_m ?? 0);

      // Permit shared 1D boundary edges where there is no 2D interior overlap (> 0.05 sq meters tolerance)
      if (row.touches_only && overlapSqM <= 0.05) {
        continue;
      }

      if (
        row.is_equal ||
        (candAreaSqM > 0 &&
          sibAreaSqM > 0 &&
          overlapSqM >= candAreaSqM * 0.985 &&
          overlapSqM >= sibAreaSqM * 0.985)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_DUPLICATE_GEOMETRY',
          title: 'Duplicate Plot Boundary',
          farmerFriendlyDetail: `This plot has the exact same map boundary as existing plot "${row.sibling_alias}". If you are growing two crops together on the same plot, add both crops to "${row.sibling_alias}" instead of drawing a duplicate plot.`,
        });
      }

      if (
        row.cand_within_sib ||
        row.sib_within_cand ||
        (candAreaSqM > 0 && overlapSqM >= candAreaSqM * 0.985) ||
        (sibAreaSqM > 0 && overlapSqM >= sibAreaSqM * 0.985)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_CONTAINED_IN_SIBLING',
          title: 'Plot Is Inside Another Existing Plot',
          farmerFriendlyDetail: `This plot boundary is completely inside existing plot "${row.sibling_alias}". Plots cannot be nested inside each other.`,
        });
      }

      if (row.interior_intersects && overlapSqM > 0.05) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE',
          title: 'Plot Overlaps With Another Plot',
          farmerFriendlyDetail: `This plot overlaps with existing plot "${row.sibling_alias}". Adjacent plots can share a common bund line, but their interiors cannot overlap.`,
        });
      }
    }
  }

  public async createPlot(
    actor: RequestActorContext,
    dto: CreatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const cleanFarmId = this.assertUuid(dto.farmId, 'farm');
    const cleanParcelId = this.assertUuid(dto.parcelId, 'land parcel');

    const plotNameValidation = validateAndNormalizePlotName(
      dto.plotName,
      actor.locale
    );
    if (
      !plotNameValidation.valid ||
      !plotNameValidation.normalizedName ||
      !plotNameValidation.canonicalKey
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: plotNameValidation.errorCode ?? 'ERR_PLOT_NAME_EMPTY',
        title: plotNameValidation.title ?? 'Invalid Plot Name',
        farmerFriendlyDetail:
          plotNameValidation.farmerFriendlyMessage ??
          'Please enter a valid plot name.',
      });
    }
    const plotName = plotNameValidation.normalizedName;
    const canonicalPlotNameKey = plotNameValidation.canonicalKey;

    const normalizedDeclaredAreaHa = this.normalizeDeclaredAreaHectares({
      declaredAreaHectares: dto.declaredAreaHectares,
      declaredAreaValue: dto.declaredAreaValue,
      declaredAreaUnit: dto.declaredAreaUnit,
      entityLabel: 'cultivation plot',
    });

    return this.withParcelSerializationLock(
      `${actor.tenantId}:${cleanParcelId}`,
      () =>
        this.db.withTenantTransaction(actor.tenantId, async (tx) => {
          // 1. Apply tenant and farm authorization BEFORE spatial or sibling queries
          await this.assertFarmAccessPermission(
            tx,
            actor,
            cleanFarmId,
            'MODIFY_OPERATIONAL'
          );

          if (this.subscriptionEntitlements) {
            await this.subscriptionEntitlements.assertUsageQuotaInTx(
              tx,
              actor,
              'max_plots',
              1
            );
          }

          // 2. Lock parent LandParcel row (FOR UPDATE) to serialize concurrent plot creations across transactions
          const parcelRes = await tx.query<{
            id: string;
            farm_id: string;
            display_alias: string;
            state_code: string;
            lifecycle_status: ParcelLifecycleStatus;
            declared_area_hectares: string;
            boundary_geojson: GeoJsonMultiPolygon;
          }>(
            `SELECT id, farm_id, display_alias, state_code, lifecycle_status, declared_area_hectares, boundary_geojson
             FROM public.land_parcels
             WHERE tenant_id = $1::UUID AND id = $2::UUID
             FOR UPDATE`,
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

          // 3. Load active sibling plots within the SAME parent parcel (FOR UPDATE)
          const siblingRes = await tx.query<{
            id: string;
            land_parcel_id: string;
            display_alias: string;
            declared_area_hectares: string;
            boundary_geojson: GeoJsonPolygon;
          }>(
            `SELECT id, land_parcel_id, display_alias, declared_area_hectares, boundary_geojson
             FROM public.plots
             WHERE tenant_id = $1::UUID
               AND farm_id = $2::UUID
               AND land_parcel_id = $3::UUID
               AND plot_status <> 'ARCHIVED'
             FOR UPDATE`,
            [actor.tenantId, cleanFarmId, cleanParcelId]
          );

          // 4. Duplicate plot name guard within the same parent parcel (case-insensitive, whitespace-collapsed, Unicode NFC)
          const duplicatePlotByName = siblingRes.rows.find(
            (s) =>
              computeCanonicalPlotNameKey(s.display_alias) ===
              canonicalPlotNameKey
          );
          if (duplicatePlotByName) {
            const dupMsg = buildDuplicatePlotNameErrorMessage(
              plotName,
              actor.locale
            );
            throwFarmerDomainError({
              status: HttpStatus.CONFLICT,
              errorCode: 'ERR_DUPLICATE_PLOT_IN_PARCEL',
              title: dupMsg.title,
              farmerFriendlyDetail: dupMsg.detail,
            });
          }

          // 5. Spatial validation: Level C deterministic WGS84 geodesic validator + Native PostGIS 3.6+ validator
          const spatial = this.spatialValidator.validatePlotBoundary({
            boundary: dto.boundaryGeoJson,
            declaredAreaHectares: normalizedDeclaredAreaHa,
            areaDiscrepancyAcknowledged: dto.areaDiscrepancyAcknowledged,
            ownerOverrideReason: dto.ownerOverrideReason,
            parentParcelBoundary: parcel.boundary_geojson,
            existingSiblingPlotBoundaries: siblingRes.rows.map((s) => ({
              plotId: s.id,
              plotDisplayAlias: s.display_alias,
              boundary: s.boundary_geojson,
            })),
          });

          await this.validatePlotBoundaryWithNativePostgis(tx, {
            tenantId: actor.tenantId,
            parcelId: cleanParcelId,
            excludePlotId: null,
            candidateBoundaryGeoJson: spatial.normalizedGeoJson,
            parentParcelBoundaryGeoJson: parcel.boundary_geojson,
          });

          // 6. Plot-in-Parcel Area Reconciliation
          const parcelDeclaredHa = Number(parcel.declared_area_hectares);
          const allocatedParcelPlotsHa = siblingRes.rows.reduce(
            (acc, s) => acc + Number(s.declared_area_hectares ?? 0),
            0
          );
          const remainingParcelHa = Number(
            Math.max(0, parcelDeclaredHa - allocatedParcelPlotsHa).toFixed(4)
          );

          if (
            spatial.declaredAreaHectares > parcelDeclaredHa + 0.005 ||
            allocatedParcelPlotsHa + spatial.declaredAreaHectares >
              parcelDeclaredHa + 0.005
          ) {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_PLOT_AREA_EXCEEDS_PARCEL_AREA',
              title: 'Plot Area Exceeds Available Land Area',
              farmerFriendlyDetail: `Plot area cannot be greater than the available land area (${remainingParcelHa.toFixed(4)} ha remaining out of ${parcelDeclaredHa.toFixed(4)} ha in "${parcel.display_alias}").`,
            });
          }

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

          let insertRes: {
            rows: Array<{
              created_at: Date | string;
              updated_at: Date | string;
            }>;
          };
          try {
            insertRes = await tx.query<{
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
          } catch (err: unknown) {
            const pgCode = (err as { code?: string })?.code;
            const constraint = (err as { constraint?: string })?.constraint ?? '';
            if (
              pgCode === '23505' &&
              (constraint.includes('uq_plots_parcel_name') ||
                constraint.includes('plots_parcel_name'))
            ) {
              const dupMsg = buildDuplicatePlotNameErrorMessage(
                plotName,
                actor.locale
              );
              throwFarmerDomainError({
                status: HttpStatus.CONFLICT,
                errorCode: 'ERR_DUPLICATE_PLOT_IN_PARCEL',
                title: dupMsg.title,
                farmerFriendlyDetail: dupMsg.detail,
              });
            }
            throw err;
          }

          if (this.db.getActiveEngine() === 'postgres_native') {
            await tx.query(
              `UPDATE public.plots
               SET geom = ST_SetSRID(ST_GeomFromGeoJSON(boundary_geojson::TEXT), 4326)
               WHERE tenant_id = $1::UUID AND id = $2::UUID`,
              [actor.tenantId, plotId]
            );
          }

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
        })
    );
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

      await this.assertFarmAccessPermission(
        tx,
        actor,
        row.farm_id,
        'VIEW_OPERATIONAL'
      );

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
        const cleanFarmId = this.assertUuid(filters.farmId, 'farm');
        await this.assertFarmAccessPermission(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else {
        const accessMap = await this.resolveUserFarmAccessMap(tx, actor);
        const authorizedFarmIds: string[] = [];
        for (const [fId, info] of accessMap.entries()) {
          if (info.myPermissions.canAccessOperationalData) {
            authorizedFarmIds.push(fId);
          }
        }
        if (authorizedFarmIds.length === 0) {
          return {
            items: [],
            totalCount: 0,
            page: safePage,
            pageSize: safePageSize,
          };
        }
        const placeholders = authorizedFarmIds.map((fId) => {
          params.push(fId);
          return `$${params.length}::UUID`;
        });
        filterSql += ` AND farm_id IN (${placeholders.join(', ')})`;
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

    // Look up parent parcel ID so we can serialize concurrent plot updates on the same parcel
    const lookupParcelId = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const res = await tx.query<{ land_parcel_id: string }>(
          `SELECT land_parcel_id FROM public.plots WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanPlotId]
        );
        return res.rows[0]?.land_parcel_id ?? null;
      }
    );

    if (!lookupParcelId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PLOT_NOT_FOUND',
        title: 'Plot Not Found',
        farmerFriendlyDetail: 'The requested cultivation plot was not found.',
      });
    }

    return this.withParcelSerializationLock(
      `${actor.tenantId}:${lookupParcelId}`,
      () =>
        this.db.withTenantTransaction(actor.tenantId, async (tx) => {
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
            `SELECT * FROM public.plots
             WHERE tenant_id = $1::UUID AND id = $2::UUID
             FOR UPDATE`,
            [actor.tenantId, cleanPlotId]
          );

          const curr = currRes.rows[0];
          if (!curr) {
            throwFarmerDomainError({
              status: HttpStatus.NOT_FOUND,
              errorCode: 'ERR_PLOT_NOT_FOUND',
              title: 'Plot Not Found',
              farmerFriendlyDetail:
                'The requested cultivation plot was not found.',
            });
          }

          // 1. Verify farm operational write authorization before spatial or duplicate queries
          await this.assertFarmAccessPermission(
            tx,
            actor,
            curr.farm_id,
            'MODIFY_OPERATIONAL'
          );

          // 2. Lock parent LandParcel row (FOR UPDATE)
          const parcelRes = await tx.query<{
            id: string;
            display_alias: string;
            declared_area_hectares: string;
            boundary_geojson: GeoJsonMultiPolygon;
          }>(
            `SELECT id, display_alias, declared_area_hectares, boundary_geojson
             FROM public.land_parcels
             WHERE tenant_id = $1::UUID AND id = $2::UUID
             FOR UPDATE`,
            [actor.tenantId, curr.land_parcel_id]
          );

          let nextPlotName = curr.display_alias;
          if (dto.plotName !== undefined) {
            const plotNameValidation = validateAndNormalizePlotName(
              dto.plotName,
              actor.locale
            );
            if (
              !plotNameValidation.valid ||
              !plotNameValidation.normalizedName ||
              !plotNameValidation.canonicalKey
            ) {
              throwFarmerDomainError({
                status: HttpStatus.BAD_REQUEST,
                errorCode: plotNameValidation.errorCode ?? 'ERR_PLOT_NAME_EMPTY',
                title: plotNameValidation.title ?? 'Invalid Plot Name',
                farmerFriendlyDetail:
                  plotNameValidation.farmerFriendlyMessage ??
                  'Please enter a valid plot name.',
              });
            }
            nextPlotName = plotNameValidation.normalizedName;
          }

          const nextStatus: PlotLifecycleStatus =
            dto.plotStatus ?? curr.plot_status;
          if (nextStatus === 'ARCHIVED' && curr.plot_status !== 'ARCHIVED') {
            await this.assertPlotCanBeArchived(tx, actor.tenantId, cleanPlotId);
          }

          // Load active sibling plots in the SAME parent parcel (FOR UPDATE)
          const siblingRes = await tx.query<{
            id: string;
            land_parcel_id: string;
            display_alias: string;
            declared_area_hectares: string;
            boundary_geojson: GeoJsonPolygon;
          }>(
            `SELECT id, land_parcel_id, display_alias, declared_area_hectares, boundary_geojson
             FROM public.plots
             WHERE tenant_id = $1::UUID
               AND farm_id = $2::UUID
               AND land_parcel_id = $3::UUID
               AND id <> $4::UUID
               AND plot_status <> 'ARCHIVED'
             FOR UPDATE`,
            [actor.tenantId, curr.farm_id, curr.land_parcel_id, cleanPlotId]
          );

          if (nextStatus !== 'ARCHIVED') {
            const nextCanonicalNameKey =
              computeCanonicalPlotNameKey(nextPlotName);
            const duplicateSibling = siblingRes.rows.find(
              (s) =>
                computeCanonicalPlotNameKey(s.display_alias) ===
                nextCanonicalNameKey
            );
            if (duplicateSibling) {
              const dupMsg = buildDuplicatePlotNameErrorMessage(
                nextPlotName,
                actor.locale
              );
              throwFarmerDomainError({
                status: HttpStatus.CONFLICT,
                errorCode: 'ERR_DUPLICATE_PLOT_IN_PARCEL',
                title: dupMsg.title,
                farmerFriendlyDetail: dupMsg.detail,
              });
            }
          }

          const hasAreaInput =
            dto.declaredAreaHectares !== undefined ||
            (dto.declaredAreaValue !== undefined &&
              dto.declaredAreaValue !== null &&
              String(dto.declaredAreaValue).trim() !== '');

          let nextDeclared = hasAreaInput
            ? this.normalizeDeclaredAreaHectares({
                declaredAreaHectares: dto.declaredAreaHectares,
                declaredAreaValue: dto.declaredAreaValue,
                declaredAreaUnit: dto.declaredAreaUnit,
                entityLabel: 'cultivation plot',
              })
            : Number(curr.declared_area_hectares);
          let nextComputed = Number(curr.computed_area_hectares);
          let nextDiscrepancy = Number(curr.area_discrepancy_pct);
          const nextAck =
            dto.areaDiscrepancyAcknowledged ?? curr.area_discrepancy_acknowledged;
          let nextValStatus = curr.area_validation_status;
          let nextBoundary = curr.boundary_geojson;
          let minLon = Number(curr.bbox_min_lon);
          let minLat = Number(curr.bbox_min_lat);
          let maxLon = Number(curr.bbox_max_lon);
          let maxLat = Number(curr.bbox_max_lat);

          if (dto.boundaryGeoJson || hasAreaInput) {
            const candidateBoundary = dto.boundaryGeoJson ?? curr.boundary_geojson;
            // If boundaryGeoJson was updated without explicit declaredArea input, recalculate geodesic area and reconcile declared area when needed
            if (!hasAreaInput && dto.boundaryGeoJson) {
              const recomputedHa =
                this.spatialValidator.computePolygonGeodesicAreaHectares(
                  dto.boundaryGeoJson
                );
              if (
                recomputedHa !== null &&
                recomputedHa > 0 &&
                Math.abs(nextDeclared - recomputedHa) / recomputedHa > 0.05
              ) {
                nextDeclared = recomputedHa;
              }
            }

            const spatial = this.spatialValidator.validatePlotBoundary({
              boundary: candidateBoundary,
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

            await this.validatePlotBoundaryWithNativePostgis(tx, {
              tenantId: actor.tenantId,
              parcelId: curr.land_parcel_id,
              excludePlotId: cleanPlotId,
              candidateBoundaryGeoJson: spatial.normalizedGeoJson,
              parentParcelBoundaryGeoJson: parcelRes.rows[0].boundary_geojson,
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

            const parcelDeclaredHa = Number(
              parcelRes.rows[0].declared_area_hectares
            );
            const siblingPlotsHa = siblingRes.rows.reduce(
              (acc, s) => acc + Number(s.declared_area_hectares ?? 0),
              0
            );
            const remainingParcelHa = Number(
              Math.max(0, parcelDeclaredHa - siblingPlotsHa).toFixed(4)
            );

            if (
              nextDeclared > parcelDeclaredHa + 0.005 ||
              siblingPlotsHa + nextDeclared > parcelDeclaredHa + 0.005
            ) {
              throwFarmerDomainError({
                status: HttpStatus.UNPROCESSABLE_ENTITY,
                errorCode: 'ERR_PLOT_AREA_EXCEEDS_PARCEL_AREA',
                title: 'Plot Area Exceeds Available Land Area',
                farmerFriendlyDetail: `Plot area cannot be greater than the available land area (${remainingParcelHa.toFixed(4)} ha remaining out of ${parcelDeclaredHa.toFixed(4)} ha in "${parcelRes.rows[0].display_alias}").`,
              });
            }
          }

          let updateRes: {
            rows: Array<{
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
            }>;
          };

          try {
            updateRes = await tx.query(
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
                nextPlotName,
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
          } catch (err: unknown) {
            const pgCode = (err as { code?: string })?.code;
            const constraint = (err as { constraint?: string })?.constraint ?? '';
            if (
              pgCode === '23505' &&
              (constraint.includes('uq_plots_parcel_name') ||
                constraint.includes('plots_parcel_name'))
            ) {
              const dupMsg = buildDuplicatePlotNameErrorMessage(
                nextPlotName,
                actor.locale
              );
              throwFarmerDomainError({
                status: HttpStatus.CONFLICT,
                errorCode: 'ERR_DUPLICATE_PLOT_IN_PARCEL',
                title: dupMsg.title,
                farmerFriendlyDetail: dupMsg.detail,
              });
            }
            throw err;
          }

          if (this.db.getActiveEngine() === 'postgres_native') {
            await tx.query(
              `UPDATE public.plots
               SET geom = ST_SetSRID(ST_GeomFromGeoJSON(boundary_geojson::TEXT), 4326)
               WHERE tenant_id = $1::UUID AND id = $2::UUID`,
              [actor.tenantId, cleanPlotId]
            );
          }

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
        })
    );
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
