import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type QueryResultRow,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import { throwFarmerDomainError } from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import { SubscriptionEntitlementService } from './subscription-entitlement.service';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminReviewFpoRegistrationRequestDto,
  CreateCollectionCentreRequestDto,
  CreateCollectionScheduleRequestDto,
  CreateCollectiveProduceListingRequestDto,
  CreateMemberAssetAssociationRequestDto,
  CreateMemberFinancialAllocationRequestDto,
  CreateOrUpdateFpoOrganisationRequestDto,
  DecideGovernanceApprovalRequestDto,
  FinancialDeductionItemDto,
  FpoAssetAssociationType,
  FpoCertificationCoordinationDto,
  FpoCollectionCentreDto,
  FpoCollectionScheduleDto,
  FpoCollectiveListingSummaryDto,
  FpoDashboardFilterQuery,
  FpoDocumentDto,
  FpoGovernanceApprovalDto,
  FpoInputProcurementDistributionDto,
  FpoMemberAssetAssociationDto,
  FpoMemberFinancialAllocationDto,
  FpoMemberPersonalSummaryDto,
  FpoMemberRecordDto,
  FpoMembershipHistoryEventDto,
  FpoMembershipRole,
  FpoOperationsDashboardDto,
  FpoOrganisationProfileDto,
  FpoOrganisationType,
  FpoProduceAggregationDto,
  FpoReportExportDto,
  InviteFpoMemberRequestDto,
  JoinFpoRequestDto,
  ManageFpoMemberRequestDto,
  RecordInputProcurementDistributionRequestDto,
  RecordProduceAggregationRequestDto,
  RequestInventoryMovementOrAdjustmentRequestDto,
  UpdateAssetAssociationStatusRequestDto,
  UploadFpoDocumentRequestDto,
} from '../dto/fpo-management.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MiB

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

const VALID_ORG_TYPES = new Set<FpoOrganisationType>([
  'FPO',
  'FPC',
  'COOPERATIVE',
  'SHG',
  'FIG',
  'PGS_LOCAL_GROUP',
  'INFORMAL_COLLECTIVE',
  'ORGANIC_CLUSTER',
]);

const INFORMAL_ORG_TYPES = new Set<FpoOrganisationType>([
  'INFORMAL_COLLECTIVE',
  'PGS_LOCAL_GROUP',
]);

const VALID_ROLES = new Set<FpoMembershipRole>([
  'FPO_OWNER',
  'CHAIRPERSON',
  'FPO_ADMINISTRATOR',
  'BOARD_MEMBER',
  'CEO_MANAGER',
  'PROCUREMENT_MANAGER',
  'SALES_MANAGER',
  'ACCOUNTANT_FINANCE_MANAGER',
  'CERTIFICATION_COORDINATOR',
  'FIELD_COORDINATOR',
  'MEMBER_FARMER',
  'WORKER_FIELD_STAFF',
  'FARMER',
  'FARMER_GROUP_LEADER',
]);

export type FpoPermission =
  | 'VIEW_SELF'
  | 'VIEW_DASHBOARD'
  | 'VIEW_MEMBERS'
  | 'MANAGE_PROFILE'
  | 'MANAGE_MEMBERS'
  | 'MANAGE_CENTRES'
  | 'RECORD_AGGREGATION'
  | 'VIEW_AGGREGATION'
  | 'REQUEST_INVENTORY_ADJUSTMENT'
  | 'MANAGE_PROCUREMENT'
  | 'MANAGE_COLLECTIVE_SALES'
  | 'MANAGE_FINANCE'
  | 'VIEW_FINANCE'
  | 'APPROVE_GOVERNANCE'
  | 'MANAGE_CERTIFICATION'
  | 'VIEW_CERTIFICATION'
  | 'VIEW_REPORTS'
  | 'UPLOAD_DOCUMENTS';

const ALL_MANAGEMENT_PERMISSIONS: readonly FpoPermission[] = [
  'VIEW_SELF',
  'VIEW_DASHBOARD',
  'VIEW_MEMBERS',
  'MANAGE_PROFILE',
  'MANAGE_MEMBERS',
  'MANAGE_CENTRES',
  'RECORD_AGGREGATION',
  'VIEW_AGGREGATION',
  'REQUEST_INVENTORY_ADJUSTMENT',
  'MANAGE_PROCUREMENT',
  'MANAGE_COLLECTIVE_SALES',
  'MANAGE_FINANCE',
  'VIEW_FINANCE',
  'APPROVE_GOVERNANCE',
  'MANAGE_CERTIFICATION',
  'VIEW_CERTIFICATION',
  'VIEW_REPORTS',
  'UPLOAD_DOCUMENTS',
];

const ROLE_PERMISSIONS: Readonly<Record<FpoMembershipRole, readonly FpoPermission[]>> = {
  FPO_OWNER: ALL_MANAGEMENT_PERMISSIONS,
  CHAIRPERSON: ALL_MANAGEMENT_PERMISSIONS,
  FPO_ADMINISTRATOR: ALL_MANAGEMENT_PERMISSIONS,
  FARMER_GROUP_LEADER: ALL_MANAGEMENT_PERMISSIONS,
  CEO_MANAGER: ALL_MANAGEMENT_PERMISSIONS,
  BOARD_MEMBER: [
    'VIEW_SELF',
    'VIEW_DASHBOARD',
    'VIEW_MEMBERS',
    'VIEW_AGGREGATION',
    'VIEW_FINANCE',
    'APPROVE_GOVERNANCE',
    'VIEW_CERTIFICATION',
    'VIEW_REPORTS',
  ],
  PROCUREMENT_MANAGER: [
    'VIEW_SELF',
    'VIEW_DASHBOARD',
    'VIEW_MEMBERS',
    'MANAGE_PROCUREMENT',
    'VIEW_REPORTS',
    'UPLOAD_DOCUMENTS',
  ],
  SALES_MANAGER: [
    'VIEW_SELF',
    'VIEW_DASHBOARD',
    'VIEW_MEMBERS',
    'VIEW_AGGREGATION',
    'MANAGE_COLLECTIVE_SALES',
    'VIEW_REPORTS',
    'UPLOAD_DOCUMENTS',
  ],
  ACCOUNTANT_FINANCE_MANAGER: [
    'VIEW_SELF',
    'VIEW_DASHBOARD',
    'VIEW_MEMBERS',
    'VIEW_AGGREGATION',
    'MANAGE_FINANCE',
    'VIEW_FINANCE',
    'APPROVE_GOVERNANCE',
    'VIEW_REPORTS',
    'UPLOAD_DOCUMENTS',
  ],
  CERTIFICATION_COORDINATOR: [
    'VIEW_SELF',
    'VIEW_DASHBOARD',
    'VIEW_MEMBERS',
    'MANAGE_CERTIFICATION',
    'VIEW_CERTIFICATION',
    'VIEW_REPORTS',
    'UPLOAD_DOCUMENTS',
  ],
  FIELD_COORDINATOR: [
    'VIEW_SELF',
    'VIEW_DASHBOARD',
    'VIEW_MEMBERS',
    'MANAGE_CENTRES',
    'RECORD_AGGREGATION',
    'VIEW_AGGREGATION',
    'REQUEST_INVENTORY_ADJUSTMENT',
    'MANAGE_PROCUREMENT',
    'UPLOAD_DOCUMENTS',
  ],
  WORKER_FIELD_STAFF: [
    'VIEW_SELF',
    'RECORD_AGGREGATION',
    'VIEW_AGGREGATION',
    'UPLOAD_DOCUMENTS',
  ],
  MEMBER_FARMER: ['VIEW_SELF'],
  FARMER: ['VIEW_SELF'],
};

const VALID_LISTING_GRADES = new Set(['GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED']);

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toDateStrOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function toNum(val: unknown): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v).trim()).filter(Boolean);
  }
  return [];
}

function maskPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const s = String(phone).trim();
  if (s.length <= 4) return '****';
  return `${s.slice(0, 3)}****${s.slice(-4)}`;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function rowsToCsv(rows: readonly Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ];
  return lines.join('\n');
}

function deriveStateCode(stateName: string): string {
  const clean = stateName.trim().toUpperCase();
  if (clean.includes('MAHARASHTRA')) return 'MH';
  if (clean.includes('MADHYA')) return 'MP';
  if (clean.includes('UTTAR')) return 'UP';
  if (clean.includes('KARNATAKA')) return 'KA';
  if (clean.includes('GUJARAT')) return 'GJ';
  if (clean.includes('PUNJAB')) return 'PB';
  if (clean.includes('RAJASTHAN')) return 'RJ';
  if (clean.includes('TAMIL')) return 'TN';
  if (clean.includes('TELANGANA')) return 'TS';
  if (clean.includes('ANDHRA')) return 'AP';
  return (clean.replace(/[^A-Z]/g, '').slice(0, 2) || 'IN').padEnd(2, 'X');
}

function buildLegalDistinctionNotice(
  groupType: FpoOrganisationType,
  isLegallyRegistered: boolean,
  platformStatus: string
): string {
  if (INFORMAL_ORG_TYPES.has(groupType)) {
    return 'Informal collective / PGS local group registered on KrishiSetu for coordination only. Not a legally incorporated FPO/FPC.';
  }
  if (isLegallyRegistered) {
    return `Platform verification: ${platformStatus}. Statutory registration details were reviewed from submitted records; KrishiSetu is a coordination platform, not a statutory registrar.`;
  }
  return `Platform registration (${platformStatus}) is separate from legal statutory incorporation under Companies Act / Cooperative Act. Statutory registration is not yet verified.`;
}

interface ResolvedGroupAccess {
  readonly groupRow: QueryResultRow;
  readonly ownerTenantId: string;
  readonly myMembershipStatus: string | null;
  readonly myMembershipRole: FpoMembershipRole | null;
  readonly permissions: ReadonlySet<FpoPermission>;
  readonly isPlatformAdmin: boolean;
}

@Injectable()
export class FpoManagementService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService,
    @Optional()
    @Inject(SubscriptionEntitlementService)
    private readonly subscriptionEntitlements?: SubscriptionEntitlementService
  ) {}

  private assertUuid(value: unknown, field: string): string {
    if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: `Invalid ${field}`,
        farmerFriendlyDetail: `A valid ${field} identifier is required.`,
      });
    }
    return value.trim();
  }

  private assertIsoDate(value: unknown, field: string): string {
    if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE',
        title: `Invalid ${field}`,
        farmerFriendlyDetail: `${field} must be in YYYY-MM-DD format.`,
      });
    }
    return value.trim();
  }

  private isPlatformAdmin(phoneE164?: string | null): boolean {
    if (!phoneE164) return false;
    const raw = [
      process.env.FPO_ADMIN_PHONES ?? '',
      process.env.AGRI_INPUTS_ADMIN_PHONES ?? '',
      process.env.CERTIFICATION_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_FINANCE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_MODERATOR_PHONES ?? '',
    ].join(',');
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return list.includes(phoneE164.trim());
  }

  private assertPlatformAdmin(actor: RequestActorContext): void {
    if (!this.isPlatformAdmin(actor.phoneE164)) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FPO_ADMIN_REQUIRED',
        title: 'Platform Administrator Access Required',
        farmerFriendlyDetail:
          'Only authorised KrishiSetu administrators can review and verify FPO / farmer group registrations.',
      });
    }
  }

  private async resolveActorDisplayName(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<string> {
    const res = await tx.query<{ display_name: string }>(
      `SELECT display_name FROM public.user_accounts WHERE id = $1::UUID LIMIT 1`,
      [actor.userId]
    );
    const dbName = res.rows[0]?.display_name?.trim();
    return dbName && dbName.length > 0 ? dbName : 'Farmer';
  }

  private async emitAudit(
    tx: TenantTransactionClient,
    params: {
      tenantId: string;
      actorUserId: string;
      action: string;
      entityType: string;
      entityId: string;
      payload?: Record<string, unknown>;
    }
  ): Promise<void> {
    const eventId = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload ?? {});
    const summaryText = `${params.action} on ${params.entityType} (${params.entityId})`.slice(0, 500);
    const eventSha256 = createHash('sha256')
      .update(`${eventId}:${params.tenantId}:${params.entityType}:${params.entityId}:${params.action}:${payloadJson}`)
      .digest('hex');
    await tx.query(
      `INSERT INTO public.domain_audit_events (
         id, tenant_id, entity_type, entity_id, action_type,
         actor_user_id, summary_text, payload_json, event_sha256
       ) VALUES (
         $1::UUID, $2::UUID, $3, $4::UUID, $5, $6::UUID, $7, $8::JSONB, $9
       )`,
      [
        eventId,
        params.tenantId,
        params.entityType,
        params.entityId,
        params.action,
        params.actorUserId,
        summaryText,
        payloadJson,
        eventSha256,
      ]
    );
  }

  private async emitNotification(
    tx: TenantTransactionClient,
    params: {
      currentTenantId: string;
      recipientTenantId: string;
      recipientUserId: string;
      notificationType: InAppNotificationType;
      title: string;
      body: string;
      entityType: string;
      entityId: string;
    }
  ): Promise<void> {
    try {
      await tx.query('SAVEPOINT sp_gc16_notify');
      await tx.query(
        `SELECT public.app_insert_in_app_notification(
           $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::VARCHAR, $6::TEXT, $7::VARCHAR, $8::UUID
         )`,
        [
          generateUuidV7(),
          params.recipientTenantId,
          params.recipientUserId,
          params.notificationType,
          params.title,
          params.body,
          params.entityType,
          params.entityId,
        ]
      );
      await tx.query('RELEASE SAVEPOINT sp_gc16_notify');
    } catch {
      await tx.query('ROLLBACK TO SAVEPOINT sp_gc16_notify').catch(() => undefined);
    } finally {
      await tx.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [
        params.currentTenantId,
      ]);
    }
  }

  private async resolveGroupAccess(
    actor: RequestActorContext,
    farmerGroupId: string,
    requiredPermission?: FpoPermission
  ): Promise<ResolvedGroupAccess> {
    const groupId = this.assertUuid(farmerGroupId, 'farmerGroupId');
    const isAdmin = this.isPlatformAdmin(actor.phoneE164);

    // Read under actor's own tenant: farmer_group_profiles allows reading FORMING/ACTIVE groups
    // or own groups, and farmer_group_memberships allows reading own membership row!
    const result = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const grpRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_profiles WHERE id = $1::UUID LIMIT 1`,
        [groupId]
      );
      let groupRow: QueryResultRow | null = grpRes.rows[0] ?? null;
      if (!groupRow && isAdmin) {
        const allRes = await tx.query<{ rows: QueryResultRow[] }>(
          `SELECT public.app_gc16_admin_list_fpos('ALL', 300) AS rows`
        );
        const list = (allRes.rows[0]?.rows ?? []) as QueryResultRow[];
        groupRow = list.find((r) => String(r.id) === groupId) ?? null;
      }

      if (!groupRow) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FPO_NOT_FOUND',
          title: 'FPO / Farmer Group Not Found',
          farmerFriendlyDetail: 'The requested FPO or farmer group could not be found.',
        });
      }

      const memRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID
           AND member_user_id = $2::UUID
         LIMIT 1`,
        [groupId, actor.userId]
      );
      const memRow = memRes.rows[0] ?? null;

      return { groupRow, memRow };
    });

    const { groupRow, memRow } = result;
    const ownerTenantId = String(groupRow.owner_tenant_id);
    const isOwnerLeader =
      ownerTenantId === actor.tenantId && String(groupRow.leader_user_id) === actor.userId;

    let myMembershipStatus: string | null = memRow ? String(memRow.membership_status) : null;
    let myMembershipRole: FpoMembershipRole | null = memRow
      ? (String(memRow.member_role) as FpoMembershipRole)
      : null;

    if (isOwnerLeader && !myMembershipRole) {
      myMembershipStatus = 'APPROVED';
      myMembershipRole = 'FPO_OWNER';
    }

    const permSet = new Set<FpoPermission>();
    if (myMembershipStatus === 'APPROVED' && myMembershipRole) {
      const rolePerms = ROLE_PERMISSIONS[myMembershipRole] ?? ['VIEW_SELF'];
      for (const p of rolePerms) permSet.add(p);
    }
    if (isOwnerLeader) {
      for (const p of ALL_MANAGEMENT_PERMISSIONS) permSet.add(p);
    }

    if (requiredPermission && !permSet.has(requiredPermission) && !isAdmin) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FPO_PERMISSION_DENIED',
        title: 'Insufficient FPO Role Permission',
        farmerFriendlyDetail: `Your current group role (${myMembershipRole ?? 'NON_MEMBER'}) does not have permission (${requiredPermission}) for this FPO action.`,
      });
    }

    return {
      groupRow,
      ownerTenantId,
      myMembershipStatus,
      myMembershipRole,
      permissions: permSet,
      isPlatformAdmin: isAdmin,
    };
  }

  private mapOrganisationRow(
    row: QueryResultRow,
    myMembershipStatus: string | null,
    myMembershipRole: FpoMembershipRole | null,
    activeMembersCount = 0,
    pendingMembersCount = 0
  ): FpoOrganisationProfileDto {
    const groupType = String(row.group_type) as FpoOrganisationType;
    const isLegallyRegistered = Boolean(row.is_legally_registered_entity);
    const platformStatus = String(row.platform_verification_status ?? 'DRAFT');
    const perms =
      myMembershipStatus === 'APPROVED' && myMembershipRole
        ? ROLE_PERMISSIONS[myMembershipRole] ?? ['VIEW_SELF']
        : [];

    return {
      id: String(row.id),
      groupCode: String(row.group_code),
      publicDisplayId: String(row.public_display_id),
      groupName: String(row.group_name),
      groupType,
      ownerTenantId: String(row.owner_tenant_id),
      leaderUserId: String(row.leader_user_id),
      leaderDisplayName: String(row.leader_display_name),
      stateName: String(row.state_name),
      districtName: String(row.district_name),
      talukaName: row.taluka_name ? String(row.taluka_name) : null,
      villageName: row.village_name ? String(row.village_name) : null,
      registeredAddress: row.registered_address ? String(row.registered_address) : null,
      operatingArea: row.operating_area ? String(row.operating_area) : null,
      primaryContactName: row.primary_contact_name ? String(row.primary_contact_name) : null,
      primaryContactPhoneE164: row.primary_contact_phone_e164
        ? String(row.primary_contact_phone_e164)
        : null,
      primaryContactEmail: row.primary_contact_email ? String(row.primary_contact_email) : null,
      registrationDate: toDateStrOrNull(row.registration_date),
      externalRegistrationStatus: String(
        row.external_registration_status ?? 'NOT_EXTERNALLY_VERIFIED'
      ) as FpoOrganisationProfileDto['externalRegistrationStatus'],
      externalRegistrationNumber: row.external_registration_number
        ? String(row.external_registration_number)
        : null,
      externalAuthorityName: row.external_authority_name
        ? String(row.external_authority_name)
        : null,
      isLegallyRegisteredEntity: isLegallyRegistered,
      platformVerificationStatus: platformStatus as FpoOrganisationProfileDto['platformVerificationStatus'],
      platformVerificationNotes: row.platform_verification_notes
        ? String(row.platform_verification_notes)
        : null,
      platformVerifiedAtIso: toIsoOrNull(row.platform_verified_at),
      platformVerificationExpiresAt: toDateStrOrNull(row.platform_verification_expires_at),
      bankAccountVerificationStatus: String(
        row.bank_account_verification_status ?? 'NOT_CONFIGURED'
      ) as FpoOrganisationProfileDto['bankAccountVerificationStatus'],
      linkedPayoutAccountId: row.linked_payout_account_id
        ? String(row.linked_payout_account_id)
        : null,
      supportedSchemes: toStringArray(row.supported_schemes_json),
      cropsFocus: toStringArray(row.crops_focus_json),
      agriculturalActivities: toStringArray(row.agricultural_activities_json),
      approximateMemberCount: toNum(row.approximate_member_count || 1),
      targetMemberCount: toNum(row.target_member_count || 20),
      objectives: row.objectives ? String(row.objectives) : null,
      description: row.description ? String(row.description) : null,
      groupStatus: String(row.group_status ?? 'FORMING') as FpoOrganisationProfileDto['groupStatus'],
      acceptingMembers: Boolean(row.accepting_members ?? true),
      makerCheckerRequired: row.maker_checker_required === undefined ? true : Boolean(row.maker_checker_required),
      legalDistinctionNotice: buildLegalDistinctionNotice(
        groupType,
        isLegallyRegistered,
        platformStatus
      ),
      myMembershipStatus: myMembershipStatus as FpoOrganisationProfileDto['myMembershipStatus'],
      myMembershipRole,
      myPermissions: perms,
      activeMembersCount,
      pendingMembersCount,
      createdAtIso: toIso(row.created_at),
      updatedAtIso: toIso(row.updated_at),
    };
  }

  private mapMemberRow(row: QueryResultRow): FpoMemberRecordDto {
    const role = String(row.member_role) as FpoMembershipRole;
    const status = String(row.membership_status) as FpoMemberRecordDto['membershipStatus'];
    return {
      id: String(row.id),
      farmerGroupId: String(row.farmer_group_id),
      memberTenantId: String(row.member_tenant_id),
      memberUserId: String(row.member_user_id),
      memberDisplayName: String(row.member_display_name),
      memberPhoneMasked: maskPhone(row.member_phone_e164 ? String(row.member_phone_e164) : null),
      memberRole: role,
      membershipStatus: status,
      effectivePermissions: status === 'APPROVED' ? ROLE_PERMISSIONS[role] ?? ['VIEW_SELF'] : [],
      rejoinCount: toNum(row.rejoin_count),
      requestNote: row.request_note ? String(row.request_note) : null,
      decisionNote: row.decision_note ? String(row.decision_note) : null,
      exitOrTerminationReason: row.exit_or_termination_reason
        ? String(row.exit_or_termination_reason)
        : null,
      invitedAtIso: toIsoOrNull(row.invited_at),
      acceptedAtIso: toIsoOrNull(row.accepted_at),
      exitedAtIso: toIsoOrNull(row.exited_at),
      terminatedAtIso: toIsoOrNull(row.terminated_at),
      createdAtIso: toIso(row.created_at),
      updatedAtIso: toIso(row.updated_at),
    };
  }

  private mapMembershipHistoryRow(row: QueryResultRow): FpoMembershipHistoryEventDto {
    return {
      id: String(row.id),
      farmerGroupId: String(row.farmer_group_id),
      membershipId: String(row.membership_id),
      memberTenantId: String(row.member_tenant_id),
      memberUserId: String(row.member_user_id),
      eventType: String(row.event_type),
      previousStatus: row.previous_status ? String(row.previous_status) : null,
      newStatus: String(row.new_status),
      previousRole: row.previous_role ? String(row.previous_role) : null,
      newRole: String(row.new_role),
      actorUserId: String(row.actor_user_id),
      reason: row.reason ? String(row.reason) : null,
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapAssetAssociationRow(row: QueryResultRow): FpoMemberAssetAssociationDto {
    const legalOwner = String(row.legal_owner_party ?? 'MEMBER_FARMER') as
      | 'MEMBER_FARMER'
      | 'JOINT_WRITTEN_AGREEMENT';
    return {
      id: String(row.id),
      publicDisplayId: String(row.public_display_id),
      farmerGroupId: String(row.farmer_group_id),
      memberTenantId: String(row.member_tenant_id),
      memberUserId: String(row.member_user_id),
      assetType: String(row.asset_type) as FpoAssetAssociationType,
      assetId: String(row.asset_id),
      farmId: row.farm_id ? String(row.farm_id) : null,
      landParcelId: row.land_parcel_id ? String(row.land_parcel_id) : null,
      plotId: row.plot_id ? String(row.plot_id) : null,
      cropCycleId: row.crop_cycle_id ? String(row.crop_cycle_id) : null,
      assetLabel: String(row.asset_label),
      legalOwnerParty: legalOwner,
      operationalManagementAuthorized: Boolean(row.operational_management_authorized),
      custodyAuthorized: Boolean(row.custody_authorized),
      aggregationAuthorized: Boolean(row.aggregation_authorized),
      marketingSellingAuthorized: Boolean(row.marketing_selling_authorized),
      financialEntitlementModel: String(row.financial_entitlement_model),
      consentScopeNotes: row.consent_scope_notes ? String(row.consent_scope_notes) : null,
      memberExplicitConsentGranted: Boolean(row.member_explicit_consent_granted),
      consentGrantedAtIso: toIsoOrNull(row.consent_granted_at),
      consentValidFrom: toDateStrOrNull(row.consent_valid_from) ?? '',
      consentValidUntil: toDateStrOrNull(row.consent_valid_until),
      associationStatus: String(row.association_status) as FpoMemberAssetAssociationDto['associationStatus'],
      statusReason: row.status_reason ? String(row.status_reason) : null,
      withdrawnAtIso: toIsoOrNull(row.withdrawn_at),
      suspendedAtIso: toIsoOrNull(row.suspended_at),
      ownershipNotice:
        legalOwner === 'MEMBER_FARMER'
          ? 'Legal ownership remains strictly with the Member Farmer. Associating this asset grants only the explicitly consented operational/custody/aggregation/marketing permissions.'
          : 'Governed by a separate documented joint written agreement.',
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapCollectionCentreRow(row: QueryResultRow): FpoCollectionCentreDto {
    return {
      id: String(row.id),
      publicDisplayId: String(row.public_display_id),
      farmerGroupId: String(row.farmer_group_id),
      centreCode: String(row.centre_code),
      centreName: String(row.centre_name),
      facilityType: String(row.facility_type),
      stateName: String(row.state_name),
      districtName: String(row.district_name),
      blockTalukaName: row.block_taluka_name ? String(row.block_taluka_name) : null,
      villageName: row.village_name ? String(row.village_name) : null,
      addressText: String(row.address_text),
      storageCapacityKg: row.storage_capacity_kg !== null && row.storage_capacity_kg !== undefined
        ? toNum(row.storage_capacity_kg)
        : null,
      storageConditionsNote: row.storage_conditions_note ? String(row.storage_conditions_note) : null,
      inChargeName: row.in_charge_name ? String(row.in_charge_name) : null,
      contactPhoneE164: row.contact_phone_e164 ? String(row.contact_phone_e164) : null,
      centreStatus: String(row.centre_status),
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapCollectionScheduleRow(row: QueryResultRow): FpoCollectionScheduleDto {
    return {
      id: String(row.id),
      publicDisplayId: String(row.public_display_id),
      farmerGroupId: String(row.farmer_group_id),
      collectionCentreId: String(row.collection_centre_id),
      cropName: String(row.crop_name),
      varietyName: row.variety_name ? String(row.variety_name) : null,
      seasonLabel: row.season_label ? String(row.season_label) : null,
      scheduledDate: toDateStrOrNull(row.scheduled_date) ?? '',
      timeWindowLabel: row.time_window_label ? String(row.time_window_label) : null,
      expectedQuantityKg: row.expected_quantity_kg !== null && row.expected_quantity_kg !== undefined
        ? toNum(row.expected_quantity_kg)
        : null,
      scheduleStatus: String(row.schedule_status),
      instructions: row.instructions ? String(row.instructions) : null,
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapAggregationRow(row: QueryResultRow): FpoProduceAggregationDto {
    return {
      id: String(row.id),
      receiptNumber: String(row.receipt_number),
      publicDisplayId: String(row.public_display_id),
      farmerGroupId: String(row.farmer_group_id),
      memberTenantId: String(row.member_tenant_id),
      memberUserId: String(row.member_user_id),
      memberDisplayName: String(row.member_display_name),
      collectionCentreId: String(row.collection_centre_id),
      collectionScheduleId: row.collection_schedule_id ? String(row.collection_schedule_id) : null,
      farmId: String(row.farm_id),
      landParcelId: String(row.land_parcel_id),
      plotId: String(row.plot_id),
      cropCycleId: String(row.crop_cycle_id),
      harvestId: String(row.harvest_id),
      produceLotId: String(row.produce_lot_id),
      aggregationBatchCode: String(row.aggregation_batch_code),
      cropName: String(row.crop_name),
      varietyName: row.variety_name ? String(row.variety_name) : null,
      seasonLabel: row.season_label ? String(row.season_label) : null,
      ownershipModel: String(row.ownership_model) as FpoProduceAggregationDto['ownershipModel'],
      marketingAuthorityVerified: Boolean(row.marketing_authority_verified),
      unit: String(row.unit),
      grossDeliveredQuantity: toNum(row.gross_delivered_quantity),
      acceptedQuantity: toNum(row.accepted_quantity),
      rejectedQuantity: toNum(row.rejected_quantity),
      downgradedQuantity: toNum(row.downgraded_quantity),
      acceptedBaseMilli: toNum(row.accepted_base_milli),
      allocatedForSaleBaseMilli: toNum(row.allocated_for_sale_base_milli),
      soldBaseMilli: toNum(row.sold_base_milli),
      adjustedBaseMilli: toNum(row.adjusted_base_milli),
      availableInventoryBaseMilli: toNum(row.available_inventory_base_milli),
      qualityGrade: String(row.quality_grade) as FpoProduceAggregationDto['qualityGrade'],
      moisturePct: row.moisture_pct !== null && row.moisture_pct !== undefined ? toNum(row.moisture_pct) : null,
      qualityParameters:
        row.quality_parameters_json && typeof row.quality_parameters_json === 'object'
          ? (row.quality_parameters_json as Record<string, unknown>)
          : {},
      rejectionOrDowngradeReason: row.rejection_or_downgrade_reason
        ? String(row.rejection_or_downgrade_reason)
        : null,
      storageLocationLabel: row.storage_location_label ? String(row.storage_location_label) : null,
      storageConditionsNote: row.storage_conditions_note ? String(row.storage_conditions_note) : null,
      weighmentSlipReference: row.weighment_slip_reference ? String(row.weighment_slip_reference) : null,
      verifiedOrganicEligible: Boolean(row.verified_organic_eligible),
      verifiedCertificateNumber: row.verified_certificate_number
        ? String(row.verified_certificate_number)
        : null,
      aggregationStatus: String(row.aggregation_status),
      weighmentRecordedAtIso: toIso(row.weighment_recorded_at),
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapProcurementDistributionRow(row: QueryResultRow): FpoInputProcurementDistributionDto {
    return {
      id: String(row.id),
      farmerGroupId: String(row.farmer_group_id),
      memberTenantId: String(row.member_tenant_id),
      memberUserId: String(row.member_user_id),
      memberDisplayName: String(row.member_display_name),
      bulkRfqId: String(row.bulk_rfq_id),
      orderId: row.order_id ? String(row.order_id) : null,
      productId: String(row.product_id),
      supplierName: row.supplier_name ? String(row.supplier_name) : null,
      productBatchNumber: row.product_batch_number ? String(row.product_batch_number) : null,
      requestedPacks: toNum(row.requested_packs),
      approvedPacks: toNum(row.approved_packs),
      procuredPacks: toNum(row.procured_packs),
      distributedPacks: toNum(row.distributed_packs),
      outstandingPacks: toNum(row.outstanding_packs),
      memberConsentRecorded: Boolean(row.member_consent_recorded),
      memberConsentAtIso: toIsoOrNull(row.member_consent_at),
      memberAcknowledgedReceipt: Boolean(row.member_acknowledged_receipt),
      memberAcknowledgedAtIso: toIsoOrNull(row.member_acknowledged_at),
      memberAcknowledgementNotes: row.member_acknowledgement_notes
        ? String(row.member_acknowledgement_notes)
        : null,
      distributionStatus: String(row.distribution_status),
      updatedAtIso: toIso(row.updated_at),
    };
  }

  private mapFinancialAllocationRow(row: QueryResultRow): FpoMemberFinancialAllocationDto {
    const breakdown = Array.isArray(row.deductions_breakdown_json)
      ? (row.deductions_breakdown_json as FinancialDeductionItemDto[])
      : [];
    return {
      id: String(row.id),
      statementReference: String(row.statement_reference),
      publicDisplayId: String(row.public_display_id),
      farmerGroupId: String(row.farmer_group_id),
      memberTenantId: String(row.member_tenant_id),
      memberUserId: String(row.member_user_id),
      memberDisplayName: String(row.member_display_name),
      orderId: String(row.order_id),
      orderReference: String(row.order_reference),
      aggregationId: String(row.aggregation_id),
      allocationMethod: String(row.allocation_method) as FpoMemberFinancialAllocationDto['allocationMethod'],
      contributedQuantityBaseMilli: toNum(row.contributed_quantity_base_milli),
      qualityGrade: String(row.quality_grade),
      agreedUnitPricePaise: toNum(row.agreed_unit_price_paise),
      grossSaleSharePaise: toNum(row.gross_sale_share_paise),
      packagingHandlingDeductionPaise: toNum(row.packaging_handling_deduction_paise),
      transportDeductionPaise: toNum(row.transport_deduction_paise),
      fpoCommissionDeductionPaise: toNum(row.fpo_commission_deduction_paise),
      otherAuthorizedDeductionsPaise: toNum(row.other_authorized_deductions_paise),
      deductionsBreakdown: breakdown,
      totalDeductionsPaise: toNum(row.total_deductions_paise),
      netPayableToMemberPaise: toNum(row.net_payable_to_member_paise),
      allocationAgreementNotes: row.allocation_agreement_notes
        ? String(row.allocation_agreement_notes)
        : null,
      approvalStatus: String(row.approval_status) as FpoMemberFinancialAllocationDto['approvalStatus'],
      createdByUserId: String(row.created_by_user_id),
      approvedByUserId: row.approved_by_user_id ? String(row.approved_by_user_id) : null,
      approvedAtIso: toIsoOrNull(row.approved_at),
      approvalNotes: row.approval_notes ? String(row.approval_notes) : null,
      linkedGc10PayableId: row.linked_gc10_payable_id ? String(row.linked_gc10_payable_id) : null,
      linkedGc10SettlementBatchId: row.linked_gc10_settlement_batch_id
        ? String(row.linked_gc10_settlement_batch_id)
        : null,
      memberSettlementStatus: String(row.member_settlement_status),
      settlementReference: row.settlement_reference ? String(row.settlement_reference) : null,
      adjustmentParentId: row.adjustment_parent_id ? String(row.adjustment_parent_id) : null,
      isImmutableLocked: Boolean(row.is_immutable_locked),
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapGovernanceApprovalRow(row: QueryResultRow): FpoGovernanceApprovalDto {
    return {
      id: String(row.id),
      approvalReference: String(row.approval_reference),
      farmerGroupId: String(row.farmer_group_id),
      workflowType: String(row.workflow_type) as FpoGovernanceApprovalDto['workflowType'],
      entityType: String(row.entity_type),
      entityId: String(row.entity_id),
      requiresMakerChecker: Boolean(row.requires_maker_checker),
      approvalStatus: String(row.approval_status) as FpoGovernanceApprovalDto['approvalStatus'],
      requestedByUserId: String(row.requested_by_user_id),
      requestedByRole: String(row.requested_by_role) as FpoMembershipRole,
      requestSummary: String(row.request_summary),
      requestPayload:
        row.request_payload_json && typeof row.request_payload_json === 'object'
          ? (row.request_payload_json as Record<string, unknown>)
          : {},
      decidedByUserId: row.decided_by_user_id ? String(row.decided_by_user_id) : null,
      decidedByRole: row.decided_by_role ? String(row.decided_by_role) : null,
      decisionReason: row.decision_reason ? String(row.decision_reason) : null,
      decidedAtIso: toIsoOrNull(row.decided_at),
      createdAtIso: toIso(row.created_at),
    };
  }

  // ============================================================================
  // 1. FPO / FARMER GROUP REGISTRATION, VERIFICATION & PRIVATE DOCUMENT VAULT
  // ============================================================================

  public async createOrUpdateOrganisation(
    actor: RequestActorContext,
    dto: CreateOrUpdateFpoOrganisationRequestDto
  ): Promise<FpoOrganisationProfileDto> {
    const groupName = String(dto.groupName ?? '').trim();
    const stateName = String(dto.stateName ?? '').trim();
    const districtName = String(dto.districtName ?? '').trim();
    if (!groupName || !stateName || !districtName) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_FPO_FIELDS_REQUIRED',
        title: 'Required Organisation Fields Missing',
        farmerFriendlyDetail: 'Organisation name, state, and district are required.',
      });
    }
    if (!VALID_ORG_TYPES.has(dto.groupType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_FPO_TYPE',
        title: 'Invalid Organisation Type',
        farmerFriendlyDetail: 'Select a valid FPO, FPC, Cooperative, SHG, FIG, PGS Local Group, or Informal Collective type.',
      });
    }

    const registrationDate = dto.registrationDate
      ? this.assertIsoDate(dto.registrationDate, 'registrationDate')
      : null;

    // Strict separation: Informal collectives & PGS local groups can NEVER carry a statutory FPO/FPC claim
    const isInformal = INFORMAL_ORG_TYPES.has(dto.groupType);
    const extRegNum = isInformal
      ? null
      : dto.externalRegistrationNumber?.trim() || null;
    const extAuthName = isInformal
      ? null
      : dto.externalAuthorityName?.trim() || null;
    const externalStatus = extRegNum
      ? 'EXTERNAL_REGISTRATION_SUBMITTED'
      : 'NOT_EXTERNALLY_VERIFIED';

    if (dto.id) {
      const access = await this.resolveGroupAccess(actor, dto.id, 'MANAGE_PROFILE');
      return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
        const nextPlatformStatus = dto.submitForVerification
          ? 'SUBMITTED'
          : String(access.groupRow.platform_verification_status ?? 'DRAFT');

        const upd = await tx.query<QueryResultRow>(
          `UPDATE public.farmer_group_profiles
           SET group_name = $2,
               group_type = $3,
               state_name = $4,
               district_name = $5,
               taluka_name = $6,
               village_name = $7,
               registered_address = $8,
               operating_area = $9,
               primary_contact_name = $10,
               primary_contact_phone_e164 = $11,
               primary_contact_email = $12,
               external_registration_number = $13,
               external_authority_name = $14,
               external_registration_status = CASE
                 WHEN external_registration_status = 'EXTERNALLY_REGISTERED_VERIFIED' AND NOT $15 THEN external_registration_status
                 ELSE $16
               END,
               is_legally_registered_entity = CASE WHEN $15 THEN FALSE ELSE is_legally_registered_entity END,
               registration_date = $17::DATE,
               crops_focus_json = $18::JSONB,
               agricultural_activities_json = $19::JSONB,
               supported_schemes_json = $20::JSONB,
               approximate_member_count = $21,
               target_member_count = $22,
               objectives = $23,
               description = $24,
               accepting_members = $25,
               maker_checker_required = $26,
               linked_payout_account_id = $27::UUID,
               platform_verification_status = $28,
               updated_at = clock_timestamp()
           WHERE id = $1::UUID
           RETURNING *`,
          [
            dto.id,
            groupName,
            dto.groupType,
            stateName,
            districtName,
            dto.talukaName?.trim() || null,
            dto.villageName?.trim() || null,
            dto.registeredAddress?.trim() || null,
            dto.operatingArea?.trim() || null,
            dto.primaryContactName?.trim() || (await this.resolveActorDisplayName(tx, actor)),
            dto.primaryContactPhoneE164?.trim() || (actor.phoneE164 ?? null),
            dto.primaryContactEmail?.trim() || null,
            extRegNum,
            extAuthName,
            isInformal,
            externalStatus,
            registrationDate,
            JSON.stringify(dto.cropsFocus ?? []),
            JSON.stringify(dto.agriculturalActivities ?? []),
            JSON.stringify(dto.supportedSchemes ?? []),
            Math.max(1, Math.round(dto.approximateMemberCount ?? 1)),
            Math.max(1, Math.round(dto.targetMemberCount ?? 20)),
            dto.objectives?.trim() || null,
            dto.description?.trim() || null,
            dto.acceptingMembers ?? true,
            dto.makerCheckerRequired ?? true,
            dto.linkedPayoutAccountId ? this.assertUuid(dto.linkedPayoutAccountId, 'linkedPayoutAccountId') : null,
            nextPlatformStatus,
          ]
        );

        await this.emitAudit(tx, {
          tenantId: access.ownerTenantId,
          actorUserId: actor.userId,
          action: 'FPO_PROFILE_UPDATED',
          entityType: 'FARMER_GROUP_PROFILE',
          entityId: dto.id!,
          payload: { groupType: dto.groupType, nextPlatformStatus },
        });

        const counts = await this.fetchGroupMemberCountsInTx(tx, dto.id!);
        return this.mapOrganisationRow(
          upd.rows[0],
          access.myMembershipStatus,
          access.myMembershipRole,
          counts.active,
          counts.pending
        );
      });
    }

    // Create new FPO / Farmer Group
    const groupId = generateUuidV7();
    const stateCode = deriveStateCode(stateName);
    const shortSuffix = groupId.replace(/-/g, '').slice(-6).toUpperCase();
    const groupCode = `FPO-${stateCode}-${shortSuffix}`;
    const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'GRP', groupId);
    const initialPlatformStatus = dto.submitForVerification ? 'SUBMITTED' : 'DRAFT';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const founderDisplayName = await this.resolveActorDisplayName(tx, actor);
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.farmer_group_profiles (
           id, group_code, public_display_id, owner_tenant_id, leader_user_id, leader_display_name,
           group_name, group_type, state_name, district_name, taluka_name, village_name,
           registered_address, operating_area, primary_contact_name, primary_contact_phone_e164, primary_contact_email,
           registration_date, external_registration_status, external_registration_number, external_authority_name,
           is_legally_registered_entity, platform_verification_status,
           supported_schemes_json, crops_focus_json, agricultural_activities_json,
           approximate_member_count, target_member_count, objectives, description,
           group_status, accepting_members, maker_checker_required, linked_payout_account_id
         ) VALUES (
           $1::UUID, $2, $3, $4::UUID, $5::UUID, $6,
           $7, $8, $9, $10, $11, $12,
           $13, $14, $15, $16, $17,
           $18::DATE, $19, $20, $21,
           FALSE, $22,
           $23::JSONB, $24::JSONB, $25::JSONB,
           $26, $27, $28, $29,
           'FORMING', $30, $31, $32::UUID
         )
         RETURNING *`,
        [
          groupId,
          groupCode,
          publicDisplayId,
          actor.tenantId,
          actor.userId,
          founderDisplayName,
          groupName,
          dto.groupType,
          stateName,
          districtName,
          dto.talukaName?.trim() || null,
          dto.villageName?.trim() || null,
          dto.registeredAddress?.trim() || null,
          dto.operatingArea?.trim() || null,
          dto.primaryContactName?.trim() || founderDisplayName,
          dto.primaryContactPhoneE164?.trim() || (actor.phoneE164 ?? null),
          dto.primaryContactEmail?.trim() || null,
          registrationDate,
          externalStatus,
          extRegNum,
          extAuthName,
          initialPlatformStatus,
          JSON.stringify(dto.supportedSchemes ?? []),
          JSON.stringify(dto.cropsFocus ?? []),
          JSON.stringify(dto.agriculturalActivities ?? []),
          Math.max(1, Math.round(dto.approximateMemberCount ?? 1)),
          Math.max(1, Math.round(dto.targetMemberCount ?? 20)),
          dto.objectives?.trim() || null,
          dto.description?.trim() || null,
          dto.acceptingMembers ?? true,
          dto.makerCheckerRequired ?? true,
          dto.linkedPayoutAccountId ? this.assertUuid(dto.linkedPayoutAccountId, 'linkedPayoutAccountId') : null,
        ]
      );

      // Register founder as approved FPO_OWNER + immutable history event
      const membershipId = generateUuidV7();
      await tx.query(
        `INSERT INTO public.farmer_group_memberships (
           id, farmer_group_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           member_display_name, member_phone_e164, member_role, membership_status,
           accepted_at, decided_by_user_id, decided_at
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $3::UUID, $4::UUID,
           $5, $6, 'FPO_OWNER', 'APPROVED',
           clock_timestamp(), $4::UUID, clock_timestamp()
         )`,
        [membershipId, groupId, actor.tenantId, actor.userId, founderDisplayName, (actor.phoneE164 ?? null)]
      );

      await tx.query(
        `INSERT INTO public.fpo_membership_history (
           id, farmer_group_id, membership_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           event_type, previous_status, new_status, previous_role, new_role, actor_user_id, reason
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $4::UUID, $5::UUID,
           'APPROVED', NULL, 'APPROVED', NULL, 'FPO_OWNER', $5::UUID, 'Founder created organisation'
         )`,
        [generateUuidV7(), groupId, membershipId, actor.tenantId, actor.userId]
      );

      await this.emitAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'FPO_REGISTERED',
        entityType: 'FARMER_GROUP_PROFILE',
        entityId: groupId,
        payload: { groupName, groupType: dto.groupType, initialPlatformStatus },
      });

      return this.mapOrganisationRow(ins.rows[0], 'APPROVED', 'FPO_OWNER', 1, 0);
    });
  }

  public async submitOrganisationForVerification(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoOrganisationProfileDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_PROFILE');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.farmer_group_profiles
         SET platform_verification_status = 'SUBMITTED',
             updated_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING *`,
        [farmerGroupId]
      );
      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_VERIFICATION_SUBMITTED',
        entityType: 'FARMER_GROUP_PROFILE',
        entityId: farmerGroupId,
      });
      const counts = await this.fetchGroupMemberCountsInTx(tx, farmerGroupId);
      return this.mapOrganisationRow(
        upd.rows[0],
        access.myMembershipStatus,
        access.myMembershipRole,
        counts.active,
        counts.pending
      );
    });
  }

  public async listMyOrganisations(
    actor: RequestActorContext
  ): Promise<FpoOrganisationProfileDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT g.*,
                m.membership_status AS my_membership_status,
                m.member_role AS my_member_role,
                (SELECT COUNT(*)::INT FROM public.farmer_group_memberships m2
                 WHERE m2.farmer_group_id = g.id AND m2.membership_status = 'APPROVED') AS active_cnt,
                (SELECT COUNT(*)::INT FROM public.farmer_group_memberships m3
                 WHERE m3.farmer_group_id = g.id AND m3.membership_status IN ('INVITED', 'REQUESTED')) AS pending_cnt
         FROM public.farmer_group_profiles g
         LEFT JOIN public.farmer_group_memberships m
           ON m.farmer_group_id = g.id AND m.member_user_id = $1::UUID
         WHERE g.owner_tenant_id = $2::UUID
            OR m.id IS NOT NULL
         ORDER BY g.updated_at DESC`,
        [actor.userId, actor.tenantId]
      );

      return res.rows.map((r) =>
        this.mapOrganisationRow(
          r,
          r.my_membership_status ? String(r.my_membership_status) : (String(r.owner_tenant_id) === actor.tenantId ? 'APPROVED' : null),
          r.my_member_role ? (String(r.my_member_role) as FpoMembershipRole) : (String(r.owner_tenant_id) === actor.tenantId ? 'FPO_OWNER' : null),
          toNum(r.active_cnt),
          toNum(r.pending_cnt)
        )
      );
    });
  }

  public async discoverOrganisations(
    actor: RequestActorContext,
    filters?: { state?: string; district?: string; groupType?: string; search?: string }
  ): Promise<FpoOrganisationProfileDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT g.*,
                m.membership_status AS my_membership_status,
                m.member_role AS my_member_role
         FROM public.farmer_group_profiles g
         LEFT JOIN public.farmer_group_memberships m
           ON m.farmer_group_id = g.id AND m.member_user_id = $1::UUID
         WHERE g.group_status IN ('FORMING', 'ACTIVE')
           AND ($2::TEXT IS NULL OR g.state_name ILIKE '%' || $2 || '%')
           AND ($3::TEXT IS NULL OR g.district_name ILIKE '%' || $3 || '%')
           AND ($4::TEXT IS NULL OR g.group_type = $4)
           AND ($5::TEXT IS NULL OR g.group_name ILIKE '%' || $5 || '%' OR g.district_name ILIKE '%' || $5 || '%')
         ORDER BY g.platform_verification_status = 'VERIFIED' DESC, g.updated_at DESC
         LIMIT 100`,
        [
          actor.userId,
          filters?.state?.trim() || null,
          filters?.district?.trim() || null,
          filters?.groupType?.trim() || null,
          filters?.search?.trim() || null,
        ]
      );
      return res.rows.map((r) =>
        this.mapOrganisationRow(
          r,
          r.my_membership_status ? String(r.my_membership_status) : null,
          r.my_member_role ? (String(r.my_member_role) as FpoMembershipRole) : null
        )
      );
    });
  }

  public async getOrganisationDetail(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoOrganisationProfileDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId);
    const counts = await this.db.withTenantTransaction(access.ownerTenantId, async (tx) =>
      this.fetchGroupMemberCountsInTx(tx, farmerGroupId)
    );
    return this.mapOrganisationRow(
      access.groupRow,
      access.myMembershipStatus,
      access.myMembershipRole,
      counts.active,
      counts.pending
    );
  }

  public async adminListOrganisations(
    actor: RequestActorContext,
    status?: string
  ): Promise<FpoOrganisationProfileDto[]> {
    this.assertPlatformAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{ rows: QueryResultRow[] }>(
        `SELECT public.app_gc16_admin_list_fpos($1::VARCHAR, 200) AS rows`,
        [status?.trim() || 'ALL']
      );
      const list = (res.rows[0]?.rows ?? []) as QueryResultRow[];
      return list.map((r) => this.mapOrganisationRow(r, null, null));
    });
  }

  public async adminReviewOrganisation(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: AdminReviewFpoRegistrationRequestDto
  ): Promise<FpoOrganisationProfileDto> {
    this.assertPlatformAdmin(actor);
    const groupId = this.assertUuid(farmerGroupId, 'farmerGroupId');
    const expiresAt = dto.expiresAt ? this.assertIsoDate(dto.expiresAt, 'expiresAt') : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      try {
        const res = await tx.query<{ updated: QueryResultRow | null }>(
          `SELECT public.app_gc16_admin_review_fpo_registration(
             $1::UUID, $2::VARCHAR, $3::VARCHAR, $4::BOOLEAN, $5::TEXT, $6::DATE, $7::UUID
           ) AS updated`,
          [
            groupId,
            dto.platformVerificationStatus,
            dto.externalRegistrationStatus ?? null,
            dto.isLegallyRegisteredEntity ?? null,
            dto.verificationNotes?.trim() || null,
            expiresAt,
            actor.userId,
          ]
        );
        const updated = res.rows[0]?.updated;
        if (!updated) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_FPO_NOT_FOUND',
            title: 'FPO / Farmer Group Not Found',
            farmerFriendlyDetail: 'The requested organisation could not be found.',
          });
        }

        await this.emitAudit(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          action: 'FPO_ADMIN_VERIFICATION_DECIDED',
          entityType: 'FARMER_GROUP_PROFILE',
          entityId: groupId,
          payload: {
            platformVerificationStatus: dto.platformVerificationStatus,
            isLegallyRegisteredEntity: updated.is_legally_registered_entity,
          },
        });

        await this.emitNotification(tx, {
          currentTenantId: actor.tenantId,
          recipientTenantId: String(updated.owner_tenant_id),
          recipientUserId: String(updated.leader_user_id),
          notificationType: 'FPO_REGISTRATION_UPDATED',
          title: `FPO verification: ${dto.platformVerificationStatus}`,
          body: `${String(updated.group_name)} registration status updated to ${dto.platformVerificationStatus}.`,
          entityType: 'FARMER_GROUP_PROFILE',
          entityId: groupId,
        });

        return this.mapOrganisationRow(updated, null, null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('ERR_INFORMAL_GROUP_CANNOT_BE_LEGALLY_REGISTERED')) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INFORMAL_GROUP_CANNOT_BE_LEGALLY_REGISTERED',
            title: 'Informal Group Cannot Be Marked Legally Registered',
            farmerFriendlyDetail:
              'Informal collectives and PGS local groups cannot be verified as legally incorporated FPOs/FPCs.',
          });
        }
        throw err;
      }
    });
  }

  public async uploadDocument(
    actor: RequestActorContext,
    dto: UploadFpoDocumentRequestDto
  ): Promise<FpoDocumentDto> {
    const access = await this.resolveGroupAccess(actor, dto.farmerGroupId, 'UPLOAD_DOCUMENTS');
    const entityId = this.assertUuid(dto.entityId, 'entityId');
    const mime = String(dto.mimeType ?? '').trim().toLowerCase();
    if (!ALLOWED_DOC_MIMES.has(mime)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_UNSUPPORTED_DOCUMENT_TYPE',
        title: 'Unsupported Document Type',
        farmerFriendlyDetail: 'Allowed formats are PDF, JPEG, PNG, WebP, or plain text.',
      });
    }

    const bytes = Buffer.from(String(dto.contentBase64 ?? '').trim(), 'base64');
    if (bytes.length === 0 || bytes.length > MAX_DOC_BYTES) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DOCUMENT_SIZE',
        title: 'Invalid Document Size',
        farmerFriendlyDetail: 'Document must be non-empty and under 10 MB.',
      });
    }

    const docId = generateUuidV7();
    const sha256Checksum = createHash('sha256').update(bytes).digest('hex');
    const safeFileName = String(dto.originalFilename ?? 'document.bin')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const objectKey = `fpo-docs/${access.ownerTenantId}/${dto.farmerGroupId}/${docId}_${safeFileName}`;

    const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
    await storagePort.putObject({
      tenantId: access.ownerTenantId,
      bucketPurpose: 'MEDIA_EVIDENCE',
      objectKey,
      content: bytes,
      mimeType: mime,
      expectedSha256: sha256Checksum,
      idempotencyKey: `fpo-doc-${docId}-${sha256Checksum}`,
      metadata: {
        farmerGroupId: dto.farmerGroupId,
        documentType: dto.documentType,
        uploadedBy: actor.userId,
      },
    });

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_organisation_documents (
           id, farmer_group_id, owner_tenant_id, entity_type, entity_id,
           document_type, document_title, original_filename, mime_type,
           byte_size, sha256_checksum, storage_object_key, uploaded_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4, $5::UUID,
           $6, $7, $8, $9,
           $10, $11, $12, $13::UUID
         )
         RETURNING *`,
        [
          docId,
          dto.farmerGroupId,
          access.ownerTenantId,
          dto.entityType,
          entityId,
          dto.documentType,
          String(dto.documentTitle ?? safeFileName).trim().slice(0, 200),
          safeFileName,
          mime,
          bytes.length,
          sha256Checksum,
          objectKey,
          actor.userId,
        ]
      );

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_DOCUMENT_UPLOADED',
        entityType: 'FPO_ORGANISATION_DOCUMENT',
        entityId: docId,
        payload: { farmerGroupId: dto.farmerGroupId, documentType: dto.documentType, byteSize: bytes.length },
      });

      const r = ins.rows[0];
      return {
        id: String(r.id),
        farmerGroupId: String(r.farmer_group_id),
        entityType: String(r.entity_type) as FpoDocumentDto['entityType'],
        entityId: String(r.entity_id),
        documentType: String(r.document_type) as FpoDocumentDto['documentType'],
        documentTitle: String(r.document_title),
        originalFilename: String(r.original_filename),
        mimeType: String(r.mime_type),
        byteSize: toNum(r.byte_size),
        sha256Checksum: String(r.sha256_checksum),
        verificationStatus: String(r.verification_status) as FpoDocumentDto['verificationStatus'],
        verificationNotes: r.verification_notes ? String(r.verification_notes) : null,
        createdAtIso: toIso(r.created_at),
      };
    });
  }

  public async listDocuments(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoDocumentDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_DASHBOARD');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_organisation_documents
         WHERE farmer_group_id = $1::UUID
         ORDER BY created_at DESC`,
        [farmerGroupId]
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        farmerGroupId: String(r.farmer_group_id),
        entityType: String(r.entity_type) as FpoDocumentDto['entityType'],
        entityId: String(r.entity_id),
        documentType: String(r.document_type) as FpoDocumentDto['documentType'],
        documentTitle: String(r.document_title),
        originalFilename: String(r.original_filename),
        mimeType: String(r.mime_type),
        byteSize: toNum(r.byte_size),
        sha256Checksum: String(r.sha256_checksum),
        verificationStatus: String(r.verification_status) as FpoDocumentDto['verificationStatus'],
        verificationNotes: r.verification_notes ? String(r.verification_notes) : null,
        createdAtIso: toIso(r.created_at),
      }));
    });
  }

  public async downloadDocument(
    actor: RequestActorContext,
    farmerGroupId: string,
    documentId: string
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_DASHBOARD');
    const docId = this.assertUuid(documentId, 'documentId');
    const docRow = await this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_organisation_documents
         WHERE id = $1::UUID AND farmer_group_id = $2::UUID
         LIMIT 1`,
        [docId, farmerGroupId]
      );
      return res.rows[0] ?? null;
    });
    if (!docRow) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_FPO_DOCUMENT_NOT_FOUND',
        title: 'Document Not Found',
        farmerFriendlyDetail: 'The requested private FPO document does not exist or access is denied.',
      });
    }

    const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
    const objectKey = String(docRow.storage_object_key);
    let buffer: Buffer | null = null;
    try {
      const obj = await storagePort.getObject({
        tenantId: access.ownerTenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
      });
      buffer = Buffer.from(obj.content);
    } catch {
      const scopedKey = `${access.ownerTenantId}/media-evidence/${objectKey}`;
      const recovered = await this.db.recoverObjectBinaryIfMissing(scopedKey);
      if (recovered) buffer = Buffer.from(recovered);
    }
    if (!buffer) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DOCUMENT_BINARY_MISSING',
        title: 'Document File Unavailable',
        farmerFriendlyDetail: 'The stored file binary could not be retrieved.',
      });
    }
    return {
      buffer,
      mimeType: String(docRow.mime_type),
      filename: String(docRow.original_filename),
    };
  }

  // ============================================================================
  // 2. MEMBERSHIP LIFECYCLE, MULTI-GROUP IDENTITY & 11-ROLE RBAC
  // ============================================================================

  private async fetchGroupMemberCountsInTx(
    tx: TenantTransactionClient,
    farmerGroupId: string
  ): Promise<{ active: number; pending: number }> {
    const res = await tx.query<QueryResultRow>(
      `SELECT
         COUNT(*) FILTER (WHERE membership_status = 'APPROVED')::INT AS active_cnt,
         COUNT(*) FILTER (WHERE membership_status IN ('INVITED', 'REQUESTED'))::INT AS pending_cnt
       FROM public.farmer_group_memberships
       WHERE farmer_group_id = $1::UUID`,
      [farmerGroupId]
    );
    return {
      active: toNum(res.rows[0]?.active_cnt),
      pending: toNum(res.rows[0]?.pending_cnt),
    };
  }

  public async inviteMemberByPhone(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: InviteFpoMemberRequestDto
  ): Promise<FpoMemberRecordDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_MEMBERS');
    const phone = String(dto.phoneE164 ?? '').trim();
    const role: FpoMembershipRole = dto.memberRole ?? 'MEMBER_FARMER';
    if (!phone || !VALID_ROLES.has(role)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_INVITATION',
        title: 'Invalid Invitation Details',
        farmerFriendlyDetail: 'Provide a valid mobile number (E.164) and member role.',
      });
    }

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      if (
        this.subscriptionEntitlements &&
        actor.tenantId === access.ownerTenantId
      ) {
        await this.subscriptionEntitlements.assertUsageQuotaInTx(
          tx,
          actor,
          'max_fpo_members',
          1
        );
      }

      const lookupRes = await tx.query<{
        found: { user_id: string; tenant_id: string; display_name: string; phone_e164: string } | null;
      }>(`SELECT public.app_gc16_lookup_user_by_phone($1::VARCHAR) AS found`, [phone]);
      const target = lookupRes.rows[0]?.found;
      if (!target) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_USER_PHONE_NOT_FOUND',
          title: 'Farmer Account Not Found',
          farmerFriendlyDetail: 'No active KrishiSetu account was found for that mobile number.',
        });
      }

      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID AND member_tenant_id = $2::UUID
         LIMIT 1`,
        [farmerGroupId, target.tenant_id]
      );
      const existing = existingRes.rows[0];

      let memberRow: QueryResultRow;
      let prevStatus: string | null = null;
      let prevRole: string | null = null;

      if (existing) {
        if (String(existing.membership_status) === 'APPROVED') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_ALREADY_ACTIVE_MEMBER',
            title: 'Already an Active Member',
            farmerFriendlyDetail: 'This farmer is already an active member of this organisation.',
          });
        }
        prevStatus = String(existing.membership_status);
        prevRole = String(existing.member_role);
        const upd = await tx.query<QueryResultRow>(
          `UPDATE public.farmer_group_memberships
           SET member_role = $2,
               membership_status = 'INVITED',
               invited_by_user_id = $3::UUID,
               invited_at = clock_timestamp(),
               decision_note = $4,
               updated_at = clock_timestamp()
           WHERE id = $1::UUID
           RETURNING *`,
          [existing.id, role, actor.userId, dto.invitationNote?.trim() || null]
        );
        memberRow = upd.rows[0];
      } else {
        const memId = generateUuidV7();
        const ins = await tx.query<QueryResultRow>(
          `INSERT INTO public.farmer_group_memberships (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id, member_user_id,
             member_display_name, member_phone_e164, member_role, membership_status,
             invited_by_user_id, invited_at, decision_note
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             $6, $7, $8, 'INVITED',
             $9::UUID, clock_timestamp(), $10
           )
           RETURNING *`,
          [
            memId,
            farmerGroupId,
            access.ownerTenantId,
            target.tenant_id,
            target.user_id,
            target.display_name,
            target.phone_e164,
            role,
            actor.userId,
            dto.invitationNote?.trim() || null,
          ]
        );
        memberRow = ins.rows[0];
      }

      await tx.query(
        `INSERT INTO public.fpo_membership_history (
           id, farmer_group_id, membership_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           event_type, previous_status, new_status, previous_role, new_role, actor_user_id, reason
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           'INVITED', $7, 'INVITED', $8, $9, $10::UUID, $11
         )`,
        [
          generateUuidV7(),
          farmerGroupId,
          memberRow.id,
          access.ownerTenantId,
          target.tenant_id,
          target.user_id,
          prevStatus,
          prevRole,
          role,
          actor.userId,
          dto.invitationNote?.trim() || 'Invited by FPO administrator',
        ]
      );

      await this.emitNotification(tx, {
        currentTenantId: access.ownerTenantId,
        recipientTenantId: target.tenant_id,
        recipientUserId: target.user_id,
        notificationType: 'FPO_MEMBERSHIP_INVITED',
        title: `Invitation to join ${String(access.groupRow.group_name)}`,
        body: `You have been invited as ${role}. Accept in FPO & Groups to join.`,
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: String(memberRow.id),
      });

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_MEMBER_INVITED',
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: String(memberRow.id),
        payload: { farmerGroupId, memberTenantId: target.tenant_id, role },
      });

      return this.mapMemberRow(memberRow);
    });
  }

  public async requestToJoinOrganisation(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: JoinFpoRequestDto
  ): Promise<FpoMemberRecordDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId);
    if (!Boolean(access.groupRow.accepting_members)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_FPO_NOT_ACCEPTING_MEMBERS',
        title: 'Group Not Accepting Join Requests',
        farmerFriendlyDetail: 'This organisation is not currently accepting self-service join requests.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID AND member_tenant_id = $2::UUID
         LIMIT 1`,
        [farmerGroupId, actor.tenantId]
      );
      const existing = existingRes.rows[0];

      let row: QueryResultRow;
      let eventType: 'JOIN_REQUESTED' | 'REJOINED' = 'JOIN_REQUESTED';
      let prevStatus: string | null = null;
      let prevRole: string | null = null;

      if (existing) {
        const curStatus = String(existing.membership_status);
        if (curStatus === 'APPROVED') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_ALREADY_ACTIVE_MEMBER',
            title: 'Already a Member',
            farmerFriendlyDetail: 'You are already an approved member of this group.',
          });
        }
        prevStatus = curStatus;
        prevRole = String(existing.member_role);
        const isRejoin = curStatus === 'WITHDRAWN' || curStatus === 'TERMINATED' || curStatus === 'REJECTED';
        eventType = isRejoin ? 'REJOINED' : 'JOIN_REQUESTED';
        const requesterDisplayName = await this.resolveActorDisplayName(tx, actor);
        const upd = await tx.query<QueryResultRow>(
          `UPDATE public.farmer_group_memberships
           SET membership_status = 'REQUESTED',
               member_display_name = $4,
               request_note = $2,
               rejoin_count = rejoin_count + CASE WHEN $3 THEN 1 ELSE 0 END,
               updated_at = clock_timestamp()
           WHERE id = $1::UUID
           RETURNING *`,
          [existing.id, dto.requestNote?.trim() || null, isRejoin, requesterDisplayName]
        );
        row = upd.rows[0];
      } else {
        const requesterDisplayName = await this.resolveActorDisplayName(tx, actor);
        const memId = generateUuidV7();
        const ins = await tx.query<QueryResultRow>(
          `INSERT INTO public.farmer_group_memberships (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id, member_user_id,
             member_display_name, member_phone_e164, member_role, membership_status, request_note
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             $6, $7, 'MEMBER_FARMER', 'REQUESTED', $8
           )
           RETURNING *`,
          [
            memId,
            farmerGroupId,
            access.ownerTenantId,
            actor.tenantId,
            actor.userId,
            requesterDisplayName,
            actor.phoneE164 ?? null,
            dto.requestNote?.trim() || null,
          ]
        );
        row = ins.rows[0];
      }

      await tx.query(
        `INSERT INTO public.fpo_membership_history (
           id, farmer_group_id, membership_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           event_type, previous_status, new_status, previous_role, new_role, actor_user_id, reason
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, $8, 'REQUESTED', $9, $10, $6::UUID, $11
         )`,
        [
          generateUuidV7(),
          farmerGroupId,
          row.id,
          access.ownerTenantId,
          actor.tenantId,
          actor.userId,
          eventType,
          prevStatus,
          prevRole,
          String(row.member_role),
          dto.requestNote?.trim() || 'Farmer requested membership',
        ]
      );

      const requesterDisplayName = await this.resolveActorDisplayName(tx, actor);
      await this.emitNotification(tx, {
        currentTenantId: actor.tenantId,
        recipientTenantId: access.ownerTenantId,
        recipientUserId: String(access.groupRow.leader_user_id),
        notificationType: 'FARMER_GROUP_MEMBERSHIP_UPDATED',
        title: `New membership request for ${String(access.groupRow.group_name)}`,
        body: `${requesterDisplayName} requested to join your group.`,
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: String(row.id),
      });

      return this.mapMemberRow(row);
    });
  }

  public async acceptInvitation(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoMemberRecordDto> {
    const groupId = this.assertUuid(farmerGroupId, 'farmerGroupId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID AND member_user_id = $2::UUID
         LIMIT 1`,
        [groupId, actor.userId]
      );
      const existing = existingRes.rows[0];
      if (!existing || String(existing.membership_status) !== 'INVITED') {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_NO_PENDING_INVITATION',
          title: 'No Pending Invitation',
          farmerFriendlyDetail: 'There is no pending invitation to accept for this organisation.',
        });
      }

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.farmer_group_memberships
         SET membership_status = 'APPROVED',
             accepted_at = clock_timestamp(),
             decided_by_user_id = $2::UUID,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING *`,
        [existing.id, actor.userId]
      );
      const row = upd.rows[0];

      await tx.query(
        `INSERT INTO public.fpo_membership_history (
           id, farmer_group_id, membership_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           event_type, previous_status, new_status, previous_role, new_role, actor_user_id, reason
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           'MEMBER_ACCEPTED', 'INVITED', 'APPROVED', $7, $7, $6::UUID, 'Member accepted invitation'
         )`,
        [
          generateUuidV7(),
          groupId,
          row.id,
          row.group_owner_tenant_id,
          actor.tenantId,
          actor.userId,
          String(row.member_role),
        ]
      );

      await this.emitAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'FPO_INVITATION_ACCEPTED',
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: String(row.id),
      });

      return this.mapMemberRow(row);
    });
  }

  public async manageMember(
    actor: RequestActorContext,
    farmerGroupId: string,
    membershipId: string,
    dto: ManageFpoMemberRequestDto
  ): Promise<FpoMemberRecordDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_MEMBERS');
    const memId = this.assertUuid(membershipId, 'membershipId');
    if (dto.memberRole && !VALID_ROLES.has(dto.memberRole)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_FPO_ROLE',
        title: 'Invalid FPO Role',
        farmerFriendlyDetail: 'The requested member role is not valid.',
      });
    }

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE id = $1::UUID AND farmer_group_id = $2::UUID
         LIMIT 1`,
        [memId, farmerGroupId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MEMBERSHIP_NOT_FOUND',
          title: 'Membership Record Not Found',
          farmerFriendlyDetail: 'The selected membership record was not found.',
        });
      }

      const prevStatus = String(existing.membership_status);
      const prevRole = String(existing.member_role);
      let newStatus = prevStatus;
      let newRole = dto.memberRole ?? prevRole;
      let eventType = 'ROLE_UPDATED';

      switch (dto.action) {
        case 'APPROVE':
          newStatus = 'APPROVED';
          eventType = 'APPROVED';
          break;
        case 'REJECT':
          newStatus = 'REJECTED';
          eventType = 'REJECTED';
          break;
        case 'UPDATE_ROLE':
          if (!dto.memberRole) {
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: 'ERR_ROLE_REQUIRED',
              title: 'Role Required',
              farmerFriendlyDetail: 'Select a target role when updating a member role.',
            });
          }
          eventType = 'ROLE_UPDATED';
          break;
        case 'SUSPEND':
          newStatus = 'SUSPENDED';
          eventType = 'SUSPENDED';
          break;
        case 'TERMINATE':
          newStatus = 'TERMINATED';
          eventType = 'TERMINATED';
          break;
        case 'REINSTATE':
          newStatus = 'APPROVED';
          eventType = 'REJOINED';
          break;
      }

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.farmer_group_memberships
         SET membership_status = $2::VARCHAR,
             member_role = $3::VARCHAR,
             decision_note = COALESCE($4::TEXT, decision_note),
             exit_or_termination_reason = CASE WHEN $2::VARCHAR IN ('SUSPENDED', 'TERMINATED') THEN $4::TEXT ELSE exit_or_termination_reason END,
             terminated_at = CASE WHEN $2::VARCHAR = 'TERMINATED' THEN clock_timestamp() ELSE terminated_at END,
             accepted_at = CASE WHEN $2::VARCHAR = 'APPROVED' AND accepted_at IS NULL THEN clock_timestamp() ELSE accepted_at END,
             rejoin_count = rejoin_count + CASE WHEN $5::VARCHAR = 'REJOINED' THEN 1 ELSE 0 END,
             decided_by_user_id = $6::UUID,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING *`,
        [memId, newStatus, newRole, dto.reason?.trim() || null, eventType, actor.userId]
      );
      const row = upd.rows[0];

      await tx.query(
        `INSERT INTO public.fpo_membership_history (
           id, farmer_group_id, membership_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           event_type, previous_status, new_status, previous_role, new_role, actor_user_id, reason
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, $8, $9, $10, $11, $12::UUID, $13
         )`,
        [
          generateUuidV7(),
          farmerGroupId,
          memId,
          access.ownerTenantId,
          row.member_tenant_id,
          row.member_user_id,
          eventType,
          prevStatus,
          newStatus,
          prevRole,
          newRole,
          actor.userId,
          dto.reason?.trim() || `${dto.action} by FPO admin`,
        ]
      );

      await this.emitNotification(tx, {
        currentTenantId: access.ownerTenantId,
        recipientTenantId: String(row.member_tenant_id),
        recipientUserId: String(row.member_user_id),
        notificationType: 'FARMER_GROUP_MEMBERSHIP_UPDATED',
        title: `Membership updated in ${String(access.groupRow.group_name)}`,
        body: `Status: ${newStatus}, Role: ${newRole}.`,
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: memId,
      });

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: `FPO_MEMBER_${dto.action}`,
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: memId,
        payload: { farmerGroupId, prevStatus, newStatus, prevRole, newRole },
      });

      return this.mapMemberRow(row);
    });
  }

  public async voluntaryExit(
    actor: RequestActorContext,
    farmerGroupId: string,
    reason?: string | null
  ): Promise<FpoMemberRecordDto> {
    const groupId = this.assertUuid(farmerGroupId, 'farmerGroupId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID AND member_user_id = $2::UUID
         LIMIT 1`,
        [groupId, actor.userId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MEMBERSHIP_NOT_FOUND',
          title: 'Membership Not Found',
          farmerFriendlyDetail: 'You do not have a membership record in this organisation.',
        });
      }

      const prevStatus = String(existing.membership_status);
      const role = String(existing.member_role);

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.farmer_group_memberships
         SET membership_status = 'WITHDRAWN',
             exited_at = clock_timestamp(),
             exit_or_termination_reason = $2,
             updated_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING *`,
        [existing.id, reason?.trim() || 'Voluntary exit by member']
      );
      const row = upd.rows[0];

      // Also withdraw active asset associations on voluntary exit to protect member ownership & consent!
      await tx.query(
        `UPDATE public.fpo_member_asset_associations
         SET association_status = 'WITHDRAWN',
             status_reason = 'Automatically withdrawn upon member voluntary exit',
             withdrawn_by_user_id = $3::UUID,
             withdrawn_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE farmer_group_id = $1::UUID
           AND member_tenant_id = $2::UUID
           AND association_status = 'ACTIVE'`,
        [groupId, actor.tenantId, actor.userId]
      );

      await tx.query(
        `INSERT INTO public.fpo_membership_history (
           id, farmer_group_id, membership_id, group_owner_tenant_id, member_tenant_id, member_user_id,
           event_type, previous_status, new_status, previous_role, new_role, actor_user_id, reason
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           'VOLUNTARY_EXIT', $7, 'WITHDRAWN', $8, $8, $6::UUID, $9
         )`,
        [
          generateUuidV7(),
          groupId,
          row.id,
          row.group_owner_tenant_id,
          actor.tenantId,
          actor.userId,
          prevStatus,
          role,
          reason?.trim() || 'Voluntary exit by member',
        ]
      );

      await this.emitAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'FPO_MEMBER_VOLUNTARY_EXIT',
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: String(row.id),
      });

      return this.mapMemberRow(row);
    });
  }

  public async listMembers(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoMemberRecordDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_MEMBERS');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID
         ORDER BY created_at ASC`,
        [farmerGroupId]
      );
      return res.rows.map((r) => this.mapMemberRow(r));
    });
  }

  public async listMembershipHistory(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoMembershipHistoryEventDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_MEMBERS');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_membership_history
         WHERE farmer_group_id = $1::UUID
         ORDER BY created_at DESC
         LIMIT 200`,
        [farmerGroupId]
      );
      return res.rows.map((r) => this.mapMembershipHistoryRow(r));
    });
  }

  public async getMemberPersonalSummary(
    actor: RequestActorContext
  ): Promise<FpoMemberPersonalSummaryDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const [memRes, histRes, assocRes, aggRes, distRes, finRes] = await Promise.all([
        tx.query<QueryResultRow>(
          `SELECT m.*,
                  g.group_name, g.group_type, g.district_name, g.state_name,
                  g.platform_verification_status, g.is_legally_registered_entity
           FROM public.farmer_group_memberships m
           INNER JOIN public.farmer_group_profiles g ON g.id = m.farmer_group_id
           WHERE m.member_tenant_id = $1::UUID
           ORDER BY m.updated_at DESC`,
          [actor.tenantId]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.fpo_membership_history
           WHERE member_tenant_id = $1::UUID
           ORDER BY created_at DESC LIMIT 100`,
          [actor.tenantId]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.fpo_member_asset_associations
           WHERE member_tenant_id = $1::UUID
           ORDER BY created_at DESC`,
          [actor.tenantId]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.fpo_produce_aggregations
           WHERE member_tenant_id = $1::UUID
           ORDER BY created_at DESC`,
          [actor.tenantId]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.fpo_input_procurement_distributions
           WHERE member_tenant_id = $1::UUID
           ORDER BY updated_at DESC`,
          [actor.tenantId]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.fpo_member_financial_allocations
           WHERE member_tenant_id = $1::UUID
           ORDER BY created_at DESC`,
          [actor.tenantId]
        ),
      ]);

      return {
        memberships: memRes.rows.map((r) => ({
          ...this.mapMemberRow(r),
          groupName: String(r.group_name),
          groupType: String(r.group_type) as FpoOrganisationType,
          districtName: String(r.district_name),
          stateName: String(r.state_name),
          platformVerificationStatus: String(
            r.platform_verification_status ?? 'DRAFT'
          ) as FpoOrganisationProfileDto['platformVerificationStatus'],
          isLegallyRegisteredEntity: Boolean(r.is_legally_registered_entity),
        })),
        membershipHistory: histRes.rows.map((r) => this.mapMembershipHistoryRow(r)),
        assetAssociations: assocRes.rows.map((r) => this.mapAssetAssociationRow(r)),
        produceAggregations: aggRes.rows.map((r) => this.mapAggregationRow(r)),
        procurementDistributions: distRes.rows.map((r) => this.mapProcurementDistributionRow(r)),
        financialAllocations: finRes.rows.map((r) => this.mapFinancialAllocationRow(r)),
      };
    });
  }

  // ============================================================================
  // 3. CONSENT-GATED MEMBER FARM / PARCEL / PLOT / CROP / HARVEST / LOT / CERT ASSOCIATION
  // ============================================================================

  public async associateMemberAsset(
    actor: RequestActorContext,
    dto: CreateMemberAssetAssociationRequestDto
  ): Promise<FpoMemberAssetAssociationDto> {
    if (!dto.memberExplicitConsentGranted) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_EXPLICIT_MEMBER_CONSENT_REQUIRED',
        title: 'Explicit Member Consent Required',
        farmerFriendlyDetail:
          'You must explicitly grant consent before associating your farm, plot, harvest, or produce lot with an FPO. Legal ownership remains with you.',
      });
    }

    const groupId = this.assertUuid(dto.farmerGroupId, 'farmerGroupId');
    const assetId = this.assertUuid(dto.assetId, 'assetId');
    const validFrom = dto.consentValidFrom
      ? this.assertIsoDate(dto.consentValidFrom, 'consentValidFrom')
      : new Date().toISOString().slice(0, 10);
    const validUntil = dto.consentValidUntil
      ? this.assertIsoDate(dto.consentValidUntil, 'consentValidUntil')
      : null;

    // Must run strictly under member's own tenant so a farmer can ONLY associate assets they own!
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const memRes = await tx.query<QueryResultRow>(
        `SELECT m.*, g.owner_tenant_id, g.state_name, g.group_name
         FROM public.farmer_group_memberships m
         INNER JOIN public.farmer_group_profiles g ON g.id = m.farmer_group_id
         WHERE m.farmer_group_id = $1::UUID
           AND m.member_tenant_id = $2::UUID
           AND m.membership_status = 'APPROVED'
         LIMIT 1`,
        [groupId, actor.tenantId]
      );
      const membership = memRes.rows[0];
      if (!membership) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_ACTIVE_MEMBERSHIP_REQUIRED',
          title: 'Active Group Membership Required',
          farmerFriendlyDetail:
            'Only approved members of this organisation can associate their farms or produce records.',
        });
      }

      // Resolve & verify the asset belongs to actor.tenantId
      let farmId: string | null = null;
      let landParcelId: string | null = null;
      let plotId: string | null = null;
      let cropCycleId: string | null = null;
      let assetLabel = '';

      switch (dto.assetType) {
        case 'FARM': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, display_alias FROM public.farms WHERE id = $1::UUID AND tenant_id = $2::UUID AND archived_at IS NULL LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].id);
          assetLabel = `Farm: ${String(r.rows[0].display_alias)}`;
          break;
        }
        case 'LAND_PARCEL': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, farm_id, parcel_name FROM public.land_parcels WHERE id = $1::UUID AND tenant_id = $2::UUID AND archived_at IS NULL LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].farm_id);
          landParcelId = String(r.rows[0].id);
          assetLabel = `Parcel: ${String(r.rows[0].parcel_name)}`;
          break;
        }
        case 'PLOT': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, farm_id, land_parcel_id, display_alias FROM public.plots WHERE id = $1::UUID AND tenant_id = $2::UUID AND archived_at IS NULL LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].farm_id);
          landParcelId = String(r.rows[0].land_parcel_id);
          plotId = String(r.rows[0].id);
          assetLabel = `Plot: ${String(r.rows[0].display_alias)}`;
          break;
        }
        case 'CROP_CYCLE': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, farm_id, land_parcel_id, plot_id, crop_name, season FROM public.crop_cycles WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].farm_id);
          landParcelId = String(r.rows[0].land_parcel_id);
          plotId = String(r.rows[0].plot_id);
          cropCycleId = String(r.rows[0].id);
          assetLabel = `Crop Cycle: ${String(r.rows[0].crop_name)} (${String(r.rows[0].season)})`;
          break;
        }
        case 'HARVEST_RECORD': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, farm_id, land_parcel_id, plot_id, crop_cycle_id, crop_name, harvest_code FROM public.harvest_records WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].farm_id);
          landParcelId = String(r.rows[0].land_parcel_id);
          plotId = String(r.rows[0].plot_id);
          cropCycleId = String(r.rows[0].crop_cycle_id);
          assetLabel = `Harvest ${String(r.rows[0].harvest_code)}: ${String(r.rows[0].crop_name)}`;
          break;
        }
        case 'PRODUCE_LOT': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, farm_id, land_parcel_id, plot_id, crop_cycle_id, crop_name, lot_code FROM public.produce_lots WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].farm_id);
          landParcelId = String(r.rows[0].land_parcel_id);
          plotId = String(r.rows[0].plot_id);
          cropCycleId = String(r.rows[0].crop_cycle_id);
          assetLabel = `Lot ${String(r.rows[0].lot_code)}: ${String(r.rows[0].crop_name)}`;
          break;
        }
        case 'ORGANIC_CERTIFICATION_PROFILE': {
          const r = await tx.query<QueryResultRow>(
            `SELECT id, farm_id, selected_pathway FROM public.organic_certification_profiles WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
            [assetId, actor.tenantId]
          );
          if (!r.rows[0]) throw this.assetNotFoundError(dto.assetType);
          farmId = String(r.rows[0].farm_id);
          assetLabel = `Organic Profile (${String(r.rows[0].selected_pathway)})`;
          break;
        }
        default:
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_ASSET_TYPE',
            title: 'Invalid Asset Type',
            farmerFriendlyDetail: 'Select a valid farm, parcel, plot, crop cycle, harvest, lot, or certification profile.',
          });
      }

      const assocId = generateUuidV7();
      const stateCode = deriveStateCode(String(membership.state_name));
      const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'ASS', assocId);

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_member_asset_associations (
           id, public_display_id, farmer_group_id, group_owner_tenant_id,
           member_tenant_id, member_user_id,
           asset_type, asset_id, farm_id, land_parcel_id, plot_id, crop_cycle_id, asset_label,
           legal_owner_party, operational_management_authorized, custody_authorized,
           aggregation_authorized, marketing_selling_authorized, financial_entitlement_model,
           consent_scope_notes, member_explicit_consent_granted, consent_granted_at,
           consent_valid_from, consent_valid_until, association_status
         ) VALUES (
           $1::UUID, $2, $3::UUID, $4::UUID,
           $5::UUID, $6::UUID,
           $7, $8::UUID, $9::UUID, $10::UUID, $11::UUID, $12::UUID, $13,
           'MEMBER_FARMER', $14, $15,
           $16, $17, $18,
           $19, TRUE, clock_timestamp(),
           $20::DATE, $21::DATE, 'ACTIVE'
         )
         RETURNING *`,
        [
          assocId,
          publicDisplayId,
          groupId,
          membership.owner_tenant_id,
          actor.tenantId,
          actor.userId,
          dto.assetType,
          assetId,
          farmId,
          landParcelId,
          plotId,
          cropCycleId,
          assetLabel.slice(0, 200),
          Boolean(dto.operationalManagementAuthorized),
          Boolean(dto.custodyAuthorized),
          Boolean(dto.aggregationAuthorized),
          Boolean(dto.marketingSellingAuthorized),
          dto.financialEntitlementModel ?? 'MEMBER_RETAINS_ENTITLEMENT',
          dto.consentScopeNotes?.trim() || null,
          validFrom,
          validUntil,
        ]
      );

      await this.emitAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'FPO_MEMBER_ASSET_ASSOCIATED',
        entityType: 'FPO_MEMBER_ASSET_ASSOCIATION',
        entityId: assocId,
        payload: {
          farmerGroupId: groupId,
          assetType: dto.assetType,
          assetId,
          aggregationAuthorized: Boolean(dto.aggregationAuthorized),
          marketingSellingAuthorized: Boolean(dto.marketingSellingAuthorized),
        },
      });

      return this.mapAssetAssociationRow(ins.rows[0]);
    });
  }

  private assetNotFoundError(assetType: string): never {
    throwFarmerDomainError({
      status: HttpStatus.NOT_FOUND,
      errorCode: 'ERR_MEMBER_ASSET_NOT_FOUND',
      title: `${assetType} Not Found`,
      farmerFriendlyDetail:
        'You can only associate farms, parcels, plots, crop cycles, harvests, produce lots, or certification profiles owned by your account.',
    });
  }

  public async updateAssetAssociationStatus(
    actor: RequestActorContext,
    associationId: string,
    dto: UpdateAssetAssociationStatusRequestDto
  ): Promise<FpoMemberAssetAssociationDto> {
    const assocId = this.assertUuid(associationId, 'associationId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_member_asset_associations WHERE id = $1::UUID LIMIT 1`,
        [assocId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ASSET_ASSOCIATION_NOT_FOUND',
          title: 'Asset Association Not Found',
          farmerFriendlyDetail: 'The requested farm/produce association record could not be found.',
        });
      }

      const isMemberOwner = String(existing.member_tenant_id) === actor.tenantId;
      const isGroupOwner = String(existing.group_owner_tenant_id) === actor.tenantId;

      if (!isMemberOwner && !(isGroupOwner && dto.action === 'SUSPEND')) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CONSENT_CONTROL_DENIED',
          title: 'Consent Control Restricted to Member',
          farmerFriendlyDetail:
            'Only the member farmer can withdraw or reactivate their farm/produce consent.',
        });
      }

      const nextStatus =
        dto.action === 'WITHDRAW'
          ? 'WITHDRAWN'
          : dto.action === 'SUSPEND'
            ? 'SUSPENDED'
            : 'ACTIVE';

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.fpo_member_asset_associations
         SET association_status = $2::VARCHAR,
             status_reason = $3::TEXT,
             withdrawn_by_user_id = CASE WHEN $2::VARCHAR = 'WITHDRAWN' THEN $4::UUID ELSE withdrawn_by_user_id END,
             withdrawn_at = CASE WHEN $2::VARCHAR = 'WITHDRAWN' THEN clock_timestamp() ELSE withdrawn_at END,
             suspended_by_user_id = CASE WHEN $2::VARCHAR = 'SUSPENDED' THEN $4::UUID ELSE suspended_by_user_id END,
             suspended_at = CASE WHEN $2::VARCHAR = 'SUSPENDED' THEN clock_timestamp() ELSE suspended_at END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [assocId, nextStatus, dto.reason?.trim() || null, actor.userId]
      );

      await this.emitAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: `FPO_ASSET_ASSOCIATION_${dto.action}`,
        entityType: 'FPO_MEMBER_ASSET_ASSOCIATION',
        entityId: assocId,
        payload: { nextStatus, reason: dto.reason ?? null },
      });

      return this.mapAssetAssociationRow(upd.rows[0]);
    });
  }

  public async listAssetAssociations(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoMemberAssetAssociationDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_SELF');
    const canViewAll = access.permissions.has('VIEW_MEMBERS') || access.permissions.has('VIEW_DASHBOARD');
    const targetTenant = canViewAll ? access.ownerTenantId : actor.tenantId;

    return this.db.withTenantTransaction(targetTenant, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_member_asset_associations
         WHERE farmer_group_id = $1::UUID
           AND ($2::BOOLEAN = TRUE OR member_tenant_id = $3::UUID)
         ORDER BY created_at DESC`,
        [farmerGroupId, canViewAll, actor.tenantId]
      );
      return res.rows.map((r) => this.mapAssetAssociationRow(r));
    });
  }

  // ============================================================================
  // 4. COLLECTIVE AGRICULTURAL INPUT PROCUREMENT DISTRIBUTIONS (EXTENDS GC-15)
  // ============================================================================

  public async recordInputProcurementDistribution(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: RecordInputProcurementDistributionRequestDto
  ): Promise<FpoInputProcurementDistributionDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_PROCUREMENT');
    const bulkRfqId = this.assertUuid(dto.bulkRfqId, 'bulkRfqId');
    const memberTenantId = this.assertUuid(dto.memberTenantId, 'memberTenantId');
    const requestedPacks = Math.round(dto.requestedPacks);
    const approvedPacks = Math.round(dto.approvedPacks ?? requestedPacks);
    const procuredPacks = Math.round(dto.procuredPacks ?? 0);
    const distributedPacks = Math.round(dto.distributedPacks ?? 0);

    if (requestedPacks <= 0 || approvedPacks < 0 || procuredPacks < 0 || distributedPacks < 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PACK_COUNTS',
        title: 'Invalid Pack Quantities',
        farmerFriendlyDetail: 'Requested packs must be positive and approved/procured/distributed packs must be non-negative.',
      });
    }
    if (distributedPacks > Math.max(procuredPacks, approvedPacks, requestedPacks)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_DISTRIBUTED_EXCEEDS_PROCURED',
        title: 'Distribution Exceeds Allocation',
        farmerFriendlyDetail: 'Distributed packs cannot exceed the approved/procured allocation.',
      });
    }

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      // Reuse GC-15 agri_input_bulk_rfqs directly (across any authorized FPO manager tenant)
      const rfqRes = await tx.query<{ info: { id: string; productId: string; farmerGroupId: string } | null }>(
        `SELECT public.app_gc16_verify_bulk_rfq_for_group($1::UUID, $2::UUID) AS info`,
        [farmerGroupId, bulkRfqId]
      );
      const rfqInfo = rfqRes.rows[0]?.info ?? null;
      if (!rfqInfo || !rfqInfo.id) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_BULK_RFQ_NOT_FOUND',
          title: 'Collective Bulk RFQ Not Found',
          farmerFriendlyDetail: 'The specified GC-15 bulk procurement RFQ does not belong to this FPO.',
        });
      }
      const rfq = { id: rfqInfo.id, product_id: rfqInfo.productId, farmer_group_id: rfqInfo.farmerGroupId };

      const memRes = await tx.query<QueryResultRow>(
        `SELECT member_user_id, member_display_name FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID AND member_tenant_id = $2::UUID AND membership_status = 'APPROVED'
         LIMIT 1`,
        [farmerGroupId, memberTenantId]
      );
      const member = memRes.rows[0];
      if (!member) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_MEMBER_NOT_APPROVED',
          title: 'Active Member Required',
          farmerFriendlyDetail: 'Input procurement can only be allocated to approved members of this organisation.',
        });
      }

      const outstandingPacks = Math.max(0, approvedPacks - distributedPacks);
      const status =
        distributedPacks > 0 && outstandingPacks === 0
          ? 'DISTRIBUTED'
          : distributedPacks > 0
            ? 'PARTIALLY_DISTRIBUTED'
            : procuredPacks > 0
              ? 'PROCURED'
              : approvedPacks > 0
                ? 'APPROVED'
                : 'REQUESTED';

      const distId = generateUuidV7();
      const upsert = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_input_procurement_distributions (
           id, farmer_group_id, group_owner_tenant_id, member_tenant_id, member_user_id, member_display_name,
           bulk_rfq_id, order_id, product_id, supplier_name, product_batch_number,
           requested_packs, approved_packs, procured_packs, distributed_packs, outstanding_packs,
           member_consent_recorded, member_consent_at, distribution_status, recorded_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6,
           $7::UUID, $8::UUID, $9::UUID, $10, $11,
           $12, $13, $14, $15, $16,
           $17, CASE WHEN $17 THEN clock_timestamp() ELSE NULL END, $18, $19::UUID
         )
         ON CONFLICT (bulk_rfq_id, member_tenant_id)
         DO UPDATE SET
           order_id = COALESCE(EXCLUDED.order_id, fpo_input_procurement_distributions.order_id),
           supplier_name = COALESCE(EXCLUDED.supplier_name, fpo_input_procurement_distributions.supplier_name),
           product_batch_number = COALESCE(EXCLUDED.product_batch_number, fpo_input_procurement_distributions.product_batch_number),
           requested_packs = EXCLUDED.requested_packs,
           approved_packs = EXCLUDED.approved_packs,
           procured_packs = EXCLUDED.procured_packs,
           distributed_packs = EXCLUDED.distributed_packs,
           outstanding_packs = EXCLUDED.outstanding_packs,
           member_consent_recorded = EXCLUDED.member_consent_recorded,
           member_consent_at = COALESCE(fpo_input_procurement_distributions.member_consent_at, EXCLUDED.member_consent_at),
           distribution_status = CASE
             WHEN fpo_input_procurement_distributions.member_acknowledged_receipt THEN 'ACKNOWLEDGED'
             ELSE EXCLUDED.distribution_status
           END,
           updated_at = clock_timestamp()
         RETURNING *`,
        [
          distId,
          farmerGroupId,
          access.ownerTenantId,
          memberTenantId,
          dto.memberUserId ? this.assertUuid(dto.memberUserId, 'memberUserId') : String(member.member_user_id),
          dto.memberDisplayName?.trim() || String(member.member_display_name),
          bulkRfqId,
          dto.orderId ? this.assertUuid(dto.orderId, 'orderId') : null,
          String(rfq.product_id),
          dto.supplierName?.trim() || null,
          dto.productBatchNumber?.trim() || null,
          requestedPacks,
          approvedPacks,
          procuredPacks,
          distributedPacks,
          outstandingPacks,
          Boolean(dto.memberConsentRecorded),
          status,
          actor.userId,
        ]
      );

      const row = upsert.rows[0];
      await this.emitNotification(tx, {
        currentTenantId: access.ownerTenantId,
        recipientTenantId: memberTenantId,
        recipientUserId: String(row.member_user_id),
        notificationType: 'FPO_PROCUREMENT_DISTRIBUTION_UPDATED',
        title: 'Collective input allocation updated',
        body: `Allocated ${approvedPacks} packs, distributed ${distributedPacks} packs (${outstandingPacks} outstanding).`,
        entityType: 'FPO_INPUT_PROCUREMENT_DISTRIBUTION',
        entityId: String(row.id),
      });

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_PROCUREMENT_DISTRIBUTION_RECORDED',
        entityType: 'FPO_INPUT_PROCUREMENT_DISTRIBUTION',
        entityId: String(row.id),
        payload: { farmerGroupId, bulkRfqId, memberTenantId, distributedPacks, outstandingPacks },
      });

      return this.mapProcurementDistributionRow(row);
    });
  }

  public async acknowledgeInputDistributionByMember(
    actor: RequestActorContext,
    distributionId: string,
    notes?: string | null
  ): Promise<FpoInputProcurementDistributionDto> {
    const id = this.assertUuid(distributionId, 'distributionId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `UPDATE public.fpo_input_procurement_distributions
         SET member_acknowledged_receipt = TRUE,
             member_acknowledged_at = clock_timestamp(),
             member_acknowledgement_notes = $3,
             distribution_status = 'ACKNOWLEDGED',
             updated_at = clock_timestamp()
         WHERE id = $1::UUID
           AND member_tenant_id = $2::UUID
         RETURNING *`,
        [id, actor.tenantId, notes?.trim() || 'Receipt acknowledged by member farmer']
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PROCUREMENT_DISTRIBUTION_NOT_FOUND',
          title: 'Distribution Record Not Found',
          farmerFriendlyDetail: 'Only the recipient member farmer can acknowledge receipt of their input allocation.',
        });
      }
      await this.emitAudit(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        action: 'FPO_PROCUREMENT_RECEIPT_ACKNOWLEDGED',
        entityType: 'FPO_INPUT_PROCUREMENT_DISTRIBUTION',
        entityId: id,
      });
      return this.mapProcurementDistributionRow(res.rows[0]);
    });
  }

  public async listInputProcurementDistributions(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoInputProcurementDistributionDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_SELF');
    const canViewAll = access.permissions.has('MANAGE_PROCUREMENT') || access.permissions.has('VIEW_DASHBOARD');
    const targetTenant = canViewAll ? access.ownerTenantId : actor.tenantId;
    return this.db.withTenantTransaction(targetTenant, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_input_procurement_distributions
         WHERE farmer_group_id = $1::UUID
           AND ($2::BOOLEAN = TRUE OR member_tenant_id = $3::UUID)
         ORDER BY updated_at DESC`,
        [farmerGroupId, canViewAll, actor.tenantId]
      );
      return res.rows.map((r) => this.mapProcurementDistributionRow(r));
    });
  }

  // ============================================================================
  // 5. COLLECTION CENTRES, SCHEDULES, PRODUCE AGGREGATION & INVENTORY MOVEMENTS
  // ============================================================================

  public async createCollectionCentre(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: CreateCollectionCentreRequestDto
  ): Promise<FpoCollectionCentreDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_CENTRES');
    const centreName = String(dto.centreName ?? '').trim();
    const stateName = String(dto.stateName ?? '').trim();
    const districtName = String(dto.districtName ?? '').trim();
    const addressText = String(dto.addressText ?? '').trim();
    if (!centreName || !stateName || !districtName || !addressText) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_COLLECTION_CENTRE_FIELDS_REQUIRED',
        title: 'Collection Centre Details Required',
        farmerFriendlyDetail: 'Centre name, state, district, and address are required.',
      });
    }

    const id = generateUuidV7();
    const stateCode = deriveStateCode(stateName);
    const centreCode =
      dto.centreCode?.trim().toUpperCase() ||
      `CTR-${id.replace(/-/g, '').slice(-6).toUpperCase()}`;
    const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'CTR', id);

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_collection_centres (
           id, public_display_id, farmer_group_id, owner_tenant_id,
           centre_code, centre_name, facility_type,
           state_name, district_name, block_taluka_name, village_name, address_text,
           storage_capacity_kg, storage_conditions_note, in_charge_user_id, in_charge_name,
           contact_phone_e164, created_by_user_id
         ) VALUES (
           $1::UUID, $2, $3::UUID, $4::UUID,
           $5, $6, $7,
           $8, $9, $10, $11, $12,
           $13, $14, $15::UUID, $16,
           $17, $15::UUID
         )
         RETURNING *`,
        [
          id,
          publicDisplayId,
          farmerGroupId,
          access.ownerTenantId,
          centreCode,
          centreName,
          dto.facilityType ?? 'COLLECTION_CENTRE',
          stateName,
          districtName,
          dto.blockTalukaName?.trim() || null,
          dto.villageName?.trim() || null,
          addressText,
          dto.storageCapacityKg ?? null,
          dto.storageConditionsNote?.trim() || null,
          actor.userId,
          dto.inChargeName?.trim() || (await this.resolveActorDisplayName(tx, actor)),
          dto.contactPhoneE164?.trim() || (actor.phoneE164 ?? null),
        ]
      );
      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_COLLECTION_CENTRE_CREATED',
        entityType: 'FPO_COLLECTION_CENTRE',
        entityId: id,
        payload: { farmerGroupId, centreCode, centreName },
      });
      return this.mapCollectionCentreRow(ins.rows[0]);
    });
  }

  public async listCollectionCentres(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoCollectionCentreDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_SELF');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_collection_centres
         WHERE farmer_group_id = $1::UUID
         ORDER BY created_at DESC`,
        [farmerGroupId]
      );
      return res.rows.map((r) => this.mapCollectionCentreRow(r));
    });
  }

  public async createCollectionSchedule(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: CreateCollectionScheduleRequestDto
  ): Promise<FpoCollectionScheduleDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_CENTRES');
    const centreId = this.assertUuid(dto.collectionCentreId, 'collectionCentreId');
    const scheduledDate = this.assertIsoDate(dto.scheduledDate, 'scheduledDate');
    const cropName = String(dto.cropName ?? '').trim();
    if (!cropName) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_CROP_NAME_REQUIRED',
        title: 'Crop Name Required',
        farmerFriendlyDetail: 'Specify the crop name for this collection schedule.',
      });
    }

    const id = generateUuidV7();
    const stateCode = deriveStateCode(String(access.groupRow.state_name));
    const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'SCH', id);

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_collection_schedules (
           id, public_display_id, farmer_group_id, owner_tenant_id, collection_centre_id,
           crop_name, variety_name, season_label, scheduled_date, time_window_label,
           expected_quantity_kg, instructions, created_by_user_id
         ) VALUES (
           $1::UUID, $2, $3::UUID, $4::UUID, $5::UUID,
           $6, $7, $8, $9::DATE, $10,
           $11, $12, $13::UUID
         )
         RETURNING *`,
        [
          id,
          publicDisplayId,
          farmerGroupId,
          access.ownerTenantId,
          centreId,
          cropName,
          dto.varietyName?.trim() || null,
          dto.seasonLabel?.trim() || null,
          scheduledDate,
          dto.timeWindowLabel?.trim() || null,
          dto.expectedQuantityKg ?? null,
          dto.instructions?.trim() || null,
          actor.userId,
        ]
      );
      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_COLLECTION_SCHEDULED',
        entityType: 'FPO_COLLECTION_SCHEDULE',
        entityId: id,
        payload: { farmerGroupId, cropName, scheduledDate },
      });
      return this.mapCollectionScheduleRow(ins.rows[0]);
    });
  }

  public async listCollectionSchedules(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoCollectionScheduleDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_SELF');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_collection_schedules
         WHERE farmer_group_id = $1::UUID
         ORDER BY scheduled_date DESC, created_at DESC`,
        [farmerGroupId]
      );
      return res.rows.map((r) => this.mapCollectionScheduleRow(r));
    });
  }

  public async recordProduceAggregation(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: RecordProduceAggregationRequestDto
  ): Promise<FpoProduceAggregationDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'RECORD_AGGREGATION');
    const memberTenantId = this.assertUuid(dto.memberTenantId, 'memberTenantId');
    const collectionCentreId = this.assertUuid(dto.collectionCentreId, 'collectionCentreId');
    const produceLotId = this.assertUuid(dto.produceLotId, 'produceLotId');
    const scheduleId = dto.collectionScheduleId
      ? this.assertUuid(dto.collectionScheduleId, 'collectionScheduleId')
      : null;

    const gross = Number(dto.grossDeliveredQuantity);
    const accepted = Number(dto.acceptedQuantity);
    const rejected = Number(dto.rejectedQuantity ?? 0);
    const downgraded = Number(dto.downgradedQuantity ?? 0);
    if (
      !Number.isFinite(gross) ||
      gross <= 0 ||
      !Number.isFinite(accepted) ||
      accepted < 0 ||
      !Number.isFinite(rejected) ||
      rejected < 0 ||
      !Number.isFinite(downgraded) ||
      downgraded < 0 ||
      accepted + rejected > gross + 0.001
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_WEIGHMENT_QUANTITIES',
        title: 'Invalid Weighment Quantities',
        farmerFriendlyDetail:
          'Gross quantity must be positive, and accepted + rejected quantities cannot exceed gross delivered quantity.',
      });
    }

    const acceptedBaseMilli = Math.round(accepted * 1000);
    const aggId = generateUuidV7();
    const stateCode = deriveStateCode(String(access.groupRow.state_name));
    const suffix = aggId.replace(/-/g, '').slice(-6).toUpperCase();
    const receiptNumber = `AGG-${new Date().getUTCFullYear()}-${suffix}`;
    const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'AGG', aggId);
    const clientAggregationId = dto.clientAggregationId?.trim() || `agg-${aggId}`;
    const batchCode = dto.aggregationBatchCode?.trim() || `BATCH-${new Date().toISOString().slice(0, 10)}-${suffix.slice(0, 4)}`;

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      // Verify active approved membership
      const memRes = await tx.query<QueryResultRow>(
        `SELECT member_user_id, member_display_name FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID AND member_tenant_id = $2::UUID AND membership_status = 'APPROVED'
         LIMIT 1`,
        [farmerGroupId, memberTenantId]
      );
      const member = memRes.rows[0];
      if (!member) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_MEMBER_NOT_APPROVED',
          title: 'Active Member Required',
          farmerFriendlyDetail: 'Produce can only be aggregated from approved members of this organisation.',
        });
      }

      // Verify collection centre belongs to this group
      const ctrRes = await tx.query<QueryResultRow>(
        `SELECT id FROM public.fpo_collection_centres WHERE id = $1::UUID AND farmer_group_id = $2::UUID LIMIT 1`,
        [collectionCentreId, farmerGroupId]
      );
      if (!ctrRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_COLLECTION_CENTRE_NOT_FOUND',
          title: 'Collection Centre Not Found',
          farmerFriendlyDetail: 'Select a valid collection centre belonging to this FPO.',
        });
      }

      // Atomic FOR UPDATE aggregation inside PostgreSQL (prevents duplicate & concurrent over-aggregation!)
      const atomicRes = await tx.query<{ result: Record<string, unknown> }>(
        `SELECT public.app_gc16_aggregate_produce_atomic(
           $1::UUID, $2::VARCHAR, $3::VARCHAR, $4::VARCHAR,
           $5::UUID, $6::UUID, $7::UUID, $8::UUID, $9::VARCHAR,
           $10::UUID, $11::UUID, $12::UUID, $13::VARCHAR, $14::VARCHAR,
           $15::VARCHAR, $16::NUMERIC, $17::NUMERIC, $18::NUMERIC, $19::NUMERIC,
           $20::BIGINT, $21::VARCHAR, $22::NUMERIC, $23::JSONB, $24::TEXT,
           $25::VARCHAR, $26::TEXT, $27::VARCHAR, $28::JSONB, $29::UUID
         ) AS result`,
        [
          aggId,
          receiptNumber,
          publicDisplayId,
          clientAggregationId,
          farmerGroupId,
          access.ownerTenantId,
          memberTenantId,
          String(member.member_user_id),
          String(member.member_display_name),
          collectionCentreId,
          scheduleId,
          produceLotId,
          batchCode,
          dto.seasonLabel?.trim() || null,
          dto.ownershipModel,
          gross,
          accepted,
          rejected,
          downgraded,
          acceptedBaseMilli,
          dto.qualityGrade,
          dto.moisturePct ?? null,
          JSON.stringify(dto.qualityParameters ?? {}),
          dto.rejectionOrDowngradeReason?.trim() || null,
          dto.storageLocationLabel?.trim() || null,
          dto.storageConditionsNote?.trim() || null,
          dto.weighmentSlipReference?.trim() || null,
          JSON.stringify(dto.evidenceDocumentIds ?? []),
          actor.userId,
        ]
      );

      const resObj = atomicRes.rows[0]?.result ?? {};
      if (!resObj.ok) {
        const errCode = String(resObj.errorCode ?? 'ERR_AGGREGATION_FAILED');
        if (errCode === 'ERR_PRODUCE_LOT_NOT_FOUND') {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: errCode,
            title: 'Produce Lot Not Found',
            farmerFriendlyDetail: 'The specified member produce lot does not exist.',
          });
        }
        if (errCode === 'ERR_AGGREGATION_CONSENT_REQUIRED') {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: errCode,
            title: 'Member Aggregation Consent Required',
            farmerFriendlyDetail:
              'This member has not granted active aggregation consent for this farm, plot, crop, harvest, or produce lot.',
          });
        }
        if (errCode === 'ERR_DUPLICATE_OR_EXCESS_AGGREGATION') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: errCode,
            title: 'Duplicate or Excess Aggregation Prevented',
            farmerFriendlyDetail: `Requested ${accepted} kg exceeds available lot balance (${(toNum(resObj.availableBaseMilli) / 1000).toFixed(3)} kg remaining after prior aggregations/listings).`,
          });
        }
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: errCode,
          title: 'Produce Aggregation Failed',
          farmerFriendlyDetail: 'Unable to record produce aggregation.',
        });
      }

      const aggRow = resObj.aggregation as QueryResultRow;

      if (!resObj.idempotentReplay && acceptedBaseMilli > 0) {
        await tx.query(
          `INSERT INTO public.fpo_inventory_movements (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id, aggregation_id,
             movement_type, to_centre_id, quantity_delta_base_milli, ownership_model,
             reason, requested_by_user_id, approved_by_user_id, approved_at
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             'COLLECTION_RECEIPT', $6::UUID, $7::BIGINT, $8,
             $9, $10::UUID, $10::UUID, clock_timestamp()
           )`,
          [
            generateUuidV7(),
            farmerGroupId,
            access.ownerTenantId,
            memberTenantId,
            String(aggRow.id),
            collectionCentreId,
            acceptedBaseMilli,
            dto.ownershipModel,
            `Weighment receipt ${String(aggRow.receipt_number)} (${dto.qualityGrade})`,
            actor.userId,
          ]
        );

        await this.emitNotification(tx, {
          currentTenantId: access.ownerTenantId,
          recipientTenantId: memberTenantId,
          recipientUserId: String(member.member_user_id),
          notificationType: 'FPO_PRODUCE_AGGREGATED',
          title: `Collection receipt ${String(aggRow.receipt_number)}`,
          body: `${accepted} kg of ${String(aggRow.crop_name)} (${dto.qualityGrade}) recorded under ${dto.ownershipModel}.`,
          entityType: 'FPO_PRODUCE_AGGREGATION',
          entityId: String(aggRow.id),
        });

        await this.emitAudit(tx, {
          tenantId: access.ownerTenantId,
          actorUserId: actor.userId,
          action: 'FPO_PRODUCE_AGGREGATED',
          entityType: 'FPO_PRODUCE_AGGREGATION',
          entityId: String(aggRow.id),
          payload: {
            farmerGroupId,
            produceLotId,
            ownershipModel: dto.ownershipModel,
            acceptedBaseMilli,
            verifiedOrganicEligible: aggRow.verified_organic_eligible,
          },
        });
      }

      return this.mapAggregationRow(aggRow);
    });
  }

  public async listProduceAggregations(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoProduceAggregationDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_SELF');
    const canViewAll = access.permissions.has('VIEW_AGGREGATION') || access.permissions.has('VIEW_DASHBOARD');
    const targetTenant = canViewAll ? access.ownerTenantId : actor.tenantId;
    return this.db.withTenantTransaction(targetTenant, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_produce_aggregations
         WHERE farmer_group_id = $1::UUID
           AND ($2::BOOLEAN = TRUE OR member_tenant_id = $3::UUID)
         ORDER BY created_at DESC`,
        [farmerGroupId, canViewAll, actor.tenantId]
      );
      return res.rows.map((r) => this.mapAggregationRow(r));
    });
  }

  public async requestInventoryMovementOrAdjustment(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: RequestInventoryMovementOrAdjustmentRequestDto
  ): Promise<{ status: 'EXECUTED' | 'PENDING_APPROVAL'; governanceApproval?: FpoGovernanceApprovalDto }> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'REQUEST_INVENTORY_ADJUSTMENT');
    const aggregationId = this.assertUuid(dto.aggregationId, 'aggregationId');
    const reason = String(dto.reason ?? '').trim();
    if (!reason) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_ADJUSTMENT_REASON_REQUIRED',
        title: 'Adjustment Reason Required',
        farmerFriendlyDetail: 'Provide an explicit reason for every inventory movement or adjustment.',
      });
    }

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const aggRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_produce_aggregations
         WHERE id = $1::UUID AND farmer_group_id = $2::UUID
         FOR UPDATE`,
        [aggregationId, farmerGroupId]
      );
      const agg = aggRes.rows[0];
      if (!agg) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_AGGREGATION_NOT_FOUND',
          title: 'Aggregation Record Not Found',
          farmerFriendlyDetail: 'The specified aggregated stock record was not found.',
        });
      }

      if (dto.movementType === 'CENTRE_TRANSFER') {
        const toCentreId = this.assertUuid(dto.toCentreId, 'toCentreId');
        await tx.query(
          `UPDATE public.fpo_produce_aggregations
           SET collection_centre_id = $2::UUID, updated_at = clock_timestamp(), version = version + 1
           WHERE id = $1::UUID`,
          [aggregationId, toCentreId]
        );
        await tx.query(
          `INSERT INTO public.fpo_inventory_movements (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id, aggregation_id,
             movement_type, from_centre_id, to_centre_id, quantity_delta_base_milli, ownership_model,
             reason, requested_by_user_id, approved_by_user_id, approved_at
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             'CENTRE_TRANSFER', $6::UUID, $7::UUID, 0, $8,
             $9, $10::UUID, $10::UUID, clock_timestamp()
           )`,
          [
            generateUuidV7(),
            farmerGroupId,
            access.ownerTenantId,
            agg.member_tenant_id,
            aggregationId,
            agg.collection_centre_id,
            toCentreId,
            agg.ownership_model,
            reason,
            actor.userId,
          ]
        );
        return { status: 'EXECUTED' };
      }

      // Adjustments reducing available inventory MUST go through maker-checker governance!
      const delta = Math.round(dto.quantityDeltaBaseMilli);
      const available = toNum(agg.available_inventory_base_milli);
      if (delta >= 0 || available + delta < 0) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_INVENTORY_DELTA',
          title: 'Invalid Inventory Adjustment Quantity',
          farmerFriendlyDetail:
            'Shrinkage, downgrade, or return adjustments must be negative and cannot reduce available stock below zero.',
        });
      }

      const approvalId = generateUuidV7();
      const approvalRef = `GOV-${new Date().getUTCFullYear()}-${approvalId.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const govIns = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_governance_approvals (
           id, approval_reference, farmer_group_id, group_owner_tenant_id,
           workflow_type, entity_type, entity_id, requires_maker_checker,
           approval_status, requested_by_user_id, requested_by_role,
           request_summary, request_payload_json
         ) VALUES (
           $1::UUID, $2, $3::UUID, $4::UUID,
           'INVENTORY_ADJUSTMENT', 'FPO_PRODUCE_AGGREGATION', $5::UUID, TRUE,
           'PENDING', $6::UUID, $7,
           $8, $9::JSONB
         )
         RETURNING *`,
        [
          approvalId,
          approvalRef,
          farmerGroupId,
          access.ownerTenantId,
          aggregationId,
          actor.userId,
          access.myMembershipRole ?? 'FIELD_COORDINATOR',
          `${dto.movementType} (${(delta / 1000).toFixed(3)} kg) on ${String(agg.receipt_number)}: ${reason}`,
          JSON.stringify({
            aggregationId,
            movementType: dto.movementType,
            quantityDeltaBaseMilli: delta,
            reason,
          }),
        ]
      );

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_INVENTORY_ADJUSTMENT_REQUESTED',
        entityType: 'FPO_GOVERNANCE_APPROVAL',
        entityId: approvalId,
        payload: { aggregationId, movementType: dto.movementType, delta, reason },
      });

      return {
        status: 'PENDING_APPROVAL',
        governanceApproval: this.mapGovernanceApprovalRow(govIns.rows[0]),
      };
    });
  }

  // ============================================================================
  // 6. COLLECTIVE PRODUCE SALES (REUSES GC-07 LISTINGS & GC-08/09/10/11 FLOWS)
  // ============================================================================

  public async createCollectiveProduceListing(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: CreateCollectiveProduceListingRequestDto
  ): Promise<FpoCollectiveListingSummaryDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_COLLECTIVE_SALES');
    if (!dto.allocations || dto.allocations.length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_ALLOCATIONS_REQUIRED',
        title: 'Source Aggregations Required',
        farmerFriendlyDetail: 'Select at least one aggregated produce batch to publish a collective listing.',
      });
    }

    const displayTitle = String(dto.displayTitle ?? '').trim();
    const pickupLocationLabel = String(dto.pickupLocationLabel ?? '').trim();
    const expectedPriceInr = Number(dto.expectedPriceInr);
    if (!displayTitle || !pickupLocationLabel || !Number.isFinite(expectedPriceInr) || expectedPriceInr <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_COLLECTIVE_LISTING_FIELDS_REQUIRED',
        title: 'Listing Details Incomplete',
        farmerFriendlyDetail: 'Display title, pickup location, and positive expected price (INR) are required.',
      });
    }

    const normalizedGrade = VALID_LISTING_GRADES.has(dto.qualityGrade) ? dto.qualityGrade : 'OTHER';
    const priceUnit = dto.priceUnit === 'PER_TONNE' ? 'PER_METRIC_TONNE' : (dto.priceUnit ?? 'PER_KG');
    const normalizedPricePerKg =
      priceUnit === 'PER_QUINTAL'
        ? Number((expectedPriceInr / 100).toFixed(4))
        : priceUnit === 'PER_METRIC_TONNE'
          ? Number((expectedPriceInr / 1000).toFixed(4))
          : Number(expectedPriceInr.toFixed(4));
    const availableFrom = dto.availableFromDate
      ? this.assertIsoDate(dto.availableFromDate, 'availableFromDate')
      : new Date().toISOString().slice(0, 10);
    const availableUntil = dto.availableUntilDate
      ? this.assertIsoDate(dto.availableUntilDate, 'availableUntilDate')
      : null;

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const reservedItems: Array<{
        agg: QueryResultRow;
        allocatedBaseMilli: number;
        agreedMemberUnitPricePaise: number | null;
      }> = [];

      let totalAllocatedBaseMilli = 0;

      for (const item of dto.allocations) {
        const aggId = this.assertUuid(item.aggregationId, 'aggregationId');
        const qtyBaseMilli = Math.round(Number(item.allocateQuantityKg) * 1000);
        if (!Number.isFinite(qtyBaseMilli) || qtyBaseMilli <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_ALLOCATION_QUANTITY',
            title: 'Invalid Allocation Quantity',
            farmerFriendlyDetail: 'Allocated quantity per aggregation must be greater than zero.',
          });
        }

        const res = await tx.query<{ result: Record<string, unknown> }>(
          `SELECT public.app_gc16_reserve_aggregation_for_listing(
             $1::UUID, $2::UUID, $3::BIGINT, $4::VARCHAR
           ) AS result`,
          [farmerGroupId, aggId, qtyBaseMilli, dto.ownershipModel]
        );
        const r = res.rows[0]?.result ?? {};
        if (!r.ok) {
          const code = String(r.errorCode ?? 'ERR_RESERVATION_FAILED');
          if (code === 'ERR_OWNERSHIP_MODEL_MISMATCH') {
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: code,
              title: 'Ownership Model Mixing Prohibited',
              farmerFriendlyDetail:
                'FPO-owned stock and member-owned custody stock cannot be mixed in the same collective listing.',
            });
          }
          if (code === 'ERR_MARKETING_AUTHORITY_NOT_CONSENTED') {
            throwFarmerDomainError({
              status: HttpStatus.FORBIDDEN,
              errorCode: code,
              title: 'Member Marketing Consent Required',
              farmerFriendlyDetail:
                'One or more contributing member lots do not have active marketing/selling consent.',
            });
          }
          if (code === 'ERR_INSUFFICIENT_AGGREGATED_STOCK') {
            throwFarmerDomainError({
              status: HttpStatus.CONFLICT,
              errorCode: code,
              title: 'Double-Selling Prevented: Insufficient Aggregated Stock',
              farmerFriendlyDetail: `Available stock is ${(toNum(r.availableBaseMilli) / 1000).toFixed(3)} kg, less than requested ${(qtyBaseMilli / 1000).toFixed(3)} kg.`,
            });
          }
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: code,
            title: 'Unable to Allocate Aggregated Produce',
            farmerFriendlyDetail: 'Source aggregation could not be allocated for collective sale.',
          });
        }

        reservedItems.push({
          agg: r.aggregation as QueryResultRow,
          allocatedBaseMilli: qtyBaseMilli,
          agreedMemberUnitPricePaise:
            item.agreedMemberUnitPricePaise !== undefined && item.agreedMemberUnitPricePaise !== null
              ? Math.round(item.agreedMemberUnitPricePaise)
              : null,
        });
        totalAllocatedBaseMilli += qtyBaseMilli;
      }

      // Strict per-farm organic verification: never claim CERTIFIED_ORGANIC unless EVERY contributing lot is verified!
      const allOrganicVerified = reservedItems.every((x) => Boolean(x.agg.verified_organic_eligible));
      if (dto.requestOrganicCertifiedClaim && !allOrganicVerified) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_ORGANIC_SCOPE_VERIFICATION_FAILED',
          title: 'Organic Certification Scope Not Verified for All Contributing Lots',
          farmerFriendlyDetail:
            'Collective listings can only carry a Certified Organic claim when every contributing member farm/lot has an active, verified certificate.',
        });
      }

      const organicClaimLabel =
        dto.requestOrganicCertifiedClaim && allOrganicVerified
          ? 'PGS_CERTIFIED'
          : 'CONVENTIONAL';
      const primaryAgg = reservedItems[0].agg;
      const verifiedCertNumber =
        organicClaimLabel === 'PGS_CERTIFIED' && primaryAgg.verified_certificate_number
          ? String(primaryAgg.verified_certificate_number)
          : null;

      const listingId = generateUuidV7();
      const stateCode = deriveStateCode(String(access.groupRow.state_name));
      const suffix = listingId.replace(/-/g, '').slice(-6).toUpperCase();
      const listingCode = `FPOL-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'MKT', listingId);
      const clientListingId = dto.clientListingId?.trim() || `fpo-lst-${listingId}`;
      const totalQtyKg = Number((totalAllocatedBaseMilli / 1000).toFixed(3));
      const minOrderQty = dto.minimumOrderQuantity ? Number(dto.minimumOrderQuantity) : null;
      const minOrderBaseMilli = minOrderQty ? Math.round(minOrderQty * 1000) : null;

      const pubRes = await tx.query<{ result: Record<string, unknown> }>(
        `SELECT public.app_gc16_publish_collective_listing(
           $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::VARCHAR, $6::VARCHAR,
           $7::VARCHAR, $8::VARCHAR, $9::VARCHAR, $10::VARCHAR, $11::TEXT,
           $12::NUMERIC, $13::BIGINT, $14::NUMERIC, $15::BIGINT,
           $16::NUMERIC, $17::VARCHAR, $18::NUMERIC, $19::VARCHAR,
           $20::DATE, $21::DATE,
           $22::VARCHAR, $23::VARCHAR, $24::VARCHAR, $25::VARCHAR, $26::VARCHAR,
           $27::VARCHAR, $28::VARCHAR, $29::VARCHAR
         ) AS result`,
        [
          listingId,
          farmerGroupId,
          String(primaryAgg.id),
          listingCode,
          publicDisplayId,
          clientListingId,
          dto.ownershipModel,
          String(primaryAgg.aggregation_batch_code),
          normalizedGrade,
          displayTitle.slice(0, 180),
          dto.description?.trim() || `Collective FPO listing by ${String(access.groupRow.group_name)} (${dto.ownershipModel})`,
          totalQtyKg,
          totalAllocatedBaseMilli,
          minOrderQty,
          minOrderBaseMilli,
          expectedPriceInr,
          priceUnit,
          normalizedPricePerKg,
          dto.pricingMode ?? 'NEGOTIABLE',
          availableFrom,
          availableUntil,
          String(access.groupRow.state_name),
          String(access.groupRow.district_name),
          access.groupRow.taluka_name ? String(access.groupRow.taluka_name) : null,
          access.groupRow.village_name ? String(access.groupRow.village_name) : null,
          pickupLocationLabel.slice(0, 200),
          dto.deliveryOption ?? 'FARM_GATE_PICKUP',
          organicClaimLabel,
          verifiedCertNumber,
        ]
      );

      const pubObj = pubRes.rows[0]?.result ?? {};
      if (!pubObj.ok) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: String(pubObj.errorCode ?? 'ERR_COLLECTIVE_LISTING_FAILED'),
          title: 'Collective Listing Publication Failed',
          farmerFriendlyDetail: 'Unable to publish the collective marketplace listing.',
        });
      }

      const listingRow = pubObj.listing as QueryResultRow;
      const allocDtos: FpoCollectiveListingSummaryDto['allocations'][number][] = [];

      for (const item of reservedItems) {
        const allocId = generateUuidV7();
        await tx.query(
          `INSERT INTO public.fpo_collective_listing_allocations (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id,
             listing_id, aggregation_id, produce_lot_id, ownership_model,
             allocated_base_milli, quality_grade, agreed_member_unit_price_paise, created_by_user_id
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID,
             $5::UUID, $6::UUID, $7::UUID, $8,
             $9::BIGINT, $10, $11::BIGINT, $12::UUID
           )`,
          [
            allocId,
            farmerGroupId,
            access.ownerTenantId,
            String(item.agg.member_tenant_id),
            listingId,
            String(item.agg.id),
            String(item.agg.produce_lot_id),
            String(item.agg.ownership_model),
            item.allocatedBaseMilli,
            String(item.agg.quality_grade),
            item.agreedMemberUnitPricePaise,
            actor.userId,
          ]
        );

        await tx.query(
          `INSERT INTO public.fpo_inventory_movements (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id, aggregation_id,
             movement_type, from_centre_id, quantity_delta_base_milli, ownership_model,
             reason, requested_by_user_id, approved_by_user_id, approved_at
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             'LISTING_ALLOCATION', $6::UUID, $7::BIGINT, $8,
             $9, $10::UUID, $10::UUID, clock_timestamp()
           )`,
          [
            generateUuidV7(),
            farmerGroupId,
            access.ownerTenantId,
            String(item.agg.member_tenant_id),
            String(item.agg.id),
            String(item.agg.collection_centre_id),
            -item.allocatedBaseMilli,
            String(item.agg.ownership_model),
            `Allocated to collective listing ${listingCode}`,
            actor.userId,
          ]
        );

        allocDtos.push({
          id: allocId,
          aggregationId: String(item.agg.id),
          memberTenantId: String(item.agg.member_tenant_id),
          produceLotId: String(item.agg.produce_lot_id),
          ownershipModel: String(item.agg.ownership_model) as FpoCollectiveListingSummaryDto['allocations'][number]['ownershipModel'],
          allocatedBaseMilli: item.allocatedBaseMilli,
          soldBaseMilli: 0,
          qualityGrade: String(item.agg.quality_grade),
        });
      }

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_COLLECTIVE_LISTING_PUBLISHED',
        entityType: 'MARKETPLACE_PRODUCE_LISTING',
        entityId: listingId,
        payload: {
          farmerGroupId,
          ownershipModel: dto.ownershipModel,
          totalAllocatedBaseMilli,
          contributingLotsCount: reservedItems.length,
          organicClaimLabel,
        },
      });

      return {
        listingId: String(listingRow.id),
        listingCode: String(listingRow.listing_code),
        publicDisplayId: String(listingRow.public_display_id),
        farmerGroupId,
        collectiveOwnershipModel: dto.ownershipModel,
        aggregationBatchCode: String(primaryAgg.aggregation_batch_code),
        cropName: String(listingRow.crop_name),
        displayTitle: String(listingRow.display_title),
        qualityGrade: String(listingRow.quality_grade),
        availableQuantity: toNum(listingRow.available_quantity),
        unit: String(listingRow.unit),
        expectedPriceInr: toNum(listingRow.expected_price_inr),
        listingStatus: String(listingRow.listing_status),
        organicClaimLabel,
        verifiedCertificateNumber: verifiedCertNumber,
        allocations: allocDtos,
        createdAtIso: toIso(listingRow.created_at),
      };
    });
  }

  public async listCollectiveSalesAndOrders(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<{
    listings: FpoCollectiveListingSummaryDto[];
    orders: Record<string, unknown>[];
  }> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_DASHBOARD');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<{
        payload: {
          listings: Array<{ listing: QueryResultRow; allocations: QueryResultRow[] }>;
          orders: Record<string, unknown>[];
        };
      }>(`SELECT public.app_gc16_get_group_collective_listings_and_orders($1::UUID) AS payload`, [
        farmerGroupId,
      ]);

      const raw = res.rows[0]?.payload ?? { listings: [], orders: [] };
      const listings: FpoCollectiveListingSummaryDto[] = (raw.listings ?? []).map((entry) => {
        const l = entry.listing;
        return {
          listingId: String(l.id),
          listingCode: String(l.listing_code),
          publicDisplayId: String(l.public_display_id),
          farmerGroupId,
          collectiveOwnershipModel: String(
            l.collective_ownership_model ?? 'MEMBER_OWNED_AUTHORIZED_MARKETING'
          ) as FpoCollectiveListingSummaryDto['collectiveOwnershipModel'],
          aggregationBatchCode: l.aggregation_batch_code ? String(l.aggregation_batch_code) : null,
          cropName: String(l.crop_name),
          displayTitle: String(l.display_title),
          qualityGrade: String(l.quality_grade),
          availableQuantity: toNum(l.available_quantity),
          unit: String(l.unit),
          expectedPriceInr: toNum(l.expected_price_inr),
          listingStatus: String(l.listing_status),
          organicClaimLabel: String(l.organic_claim_label ?? 'CONVENTIONAL_OR_UNSPECIFIED'),
          verifiedCertificateNumber: l.verified_certificate_number
            ? String(l.verified_certificate_number)
            : null,
          allocations: (entry.allocations ?? []).map((a) => ({
            id: String(a.id),
            aggregationId: String(a.aggregation_id),
            memberTenantId: String(a.member_tenant_id),
            produceLotId: String(a.produce_lot_id),
            ownershipModel: String(a.ownership_model) as FpoCollectiveListingSummaryDto['allocations'][number]['ownershipModel'],
            allocatedBaseMilli: toNum(a.allocated_base_milli),
            soldBaseMilli: toNum(a.sold_base_milli),
            qualityGrade: String(a.quality_grade),
          })),
          createdAtIso: toIso(l.created_at),
        };
      });

      return { listings, orders: raw.orders ?? [] };
    });
  }

  // ============================================================================
  // 7. MEMBER-WISE FINANCIAL ALLOCATIONS, MAKER-CHECKER GOVERNANCE & GC-10 LINKAGE
  // ============================================================================

  public async createMemberFinancialAllocation(
    actor: RequestActorContext,
    farmerGroupId: string,
    dto: CreateMemberFinancialAllocationRequestDto
  ): Promise<{
    allocation: FpoMemberFinancialAllocationDto;
    governanceApproval: FpoGovernanceApprovalDto;
  }> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'MANAGE_FINANCE');
    const orderId = this.assertUuid(dto.orderId, 'orderId');
    const aggregationId = this.assertUuid(dto.aggregationId, 'aggregationId');
    const adjustmentParentId = dto.adjustmentParentId
      ? this.assertUuid(dto.adjustmentParentId, 'adjustmentParentId')
      : null;

    const contributedBaseMilli = Math.round(Number(dto.contributedQuantityKg) * 1000);
    const unitPricePaise = Math.round(Number(dto.agreedUnitPricePaise));
    if (!Number.isFinite(contributedBaseMilli) || contributedBaseMilli <= 0 || !Number.isFinite(unitPricePaise) || unitPricePaise < 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_FINANCIAL_INPUT',
        title: 'Invalid Financial Allocation Input',
        farmerFriendlyDetail: 'Contributed quantity must be positive and agreed unit price must be non-negative.',
      });
    }

    const deductions = dto.deductions ?? [];
    let pkgPaise = 0;
    let transportPaise = 0;
    let commPaise = 0;
    let otherPaise = 0;

    for (const d of deductions) {
      if (!d.reason || !d.reason.trim()) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_DEDUCTION_REASON_REQUIRED',
          title: 'Explicit Deduction Reason Required',
          farmerFriendlyDetail: 'Every deduction must carry an explicit, transparent reason.',
        });
      }
      const amt = Math.round(Number(d.amountPaise));
      if (!Number.isFinite(amt) || amt < 0) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_DEDUCTION_AMOUNT',
          title: 'Invalid Deduction Amount',
          farmerFriendlyDetail: 'Deduction amounts must be non-negative paise values.',
        });
      }
      if (d.deductionType === 'PACKAGING_HANDLING') pkgPaise += amt;
      else if (d.deductionType === 'TRANSPORTATION') transportPaise += amt;
      else if (d.deductionType === 'FPO_COMMISSION') commPaise += amt;
      else otherPaise += amt;
    }

    const grossPaise = Math.round((contributedBaseMilli * unitPricePaise) / 1000);
    const totalDeductionsPaise = pkgPaise + transportPaise + commPaise + otherPaise;
    if (totalDeductionsPaise > grossPaise) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_DEDUCTIONS_EXCEED_GROSS',
        title: 'Deductions Exceed Gross Sale Share',
        farmerFriendlyDetail: 'Total itemized deductions cannot exceed the member gross sale share.',
      });
    }
    const netPayablePaise = grossPaise - totalDeductionsPaise;

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const orderRes = await tx.query<{ info: Record<string, unknown> | null }>(
        `SELECT public.app_gc16_verify_order_and_payable_for_allocation($1::UUID, $2::UUID) AS info`,
        [farmerGroupId, orderId]
      );
      const orderInfo = orderRes.rows[0]?.info;
      if (!orderInfo) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_COLLECTIVE_ORDER_NOT_FOUND',
          title: 'Collective Order Not Found',
          farmerFriendlyDetail: 'The specified marketplace order is not associated with this FPO.',
        });
      }

      const aggRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_produce_aggregations
         WHERE id = $1::UUID AND farmer_group_id = $2::UUID
         LIMIT 1`,
        [aggregationId, farmerGroupId]
      );
      const agg = aggRes.rows[0];
      if (!agg) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_AGGREGATION_NOT_FOUND',
          title: 'Aggregation Record Not Found',
          farmerFriendlyDetail: 'The specified source aggregation record was not found.',
        });
      }

      // If creating an adjustment child entry, ensure the parent exists & stays immutable
      if (adjustmentParentId) {
        const parentRes = await tx.query<QueryResultRow>(
          `SELECT id, is_immutable_locked FROM public.fpo_member_financial_allocations
           WHERE id = $1::UUID AND farmer_group_id = $2::UUID LIMIT 1`,
          [adjustmentParentId, farmerGroupId]
        );
        if (!parentRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PARENT_ALLOCATION_NOT_FOUND',
            title: 'Parent Financial Allocation Not Found',
            farmerFriendlyDetail: 'The referenced original financial statement could not be found.',
          });
        }
      }

      const allocId = generateUuidV7();
      const stateCode = deriveStateCode(String(access.groupRow.state_name));
      const suffix = allocId.replace(/-/g, '').slice(-6).toUpperCase();
      const statementReference = `FST-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'FST', allocId);

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_member_financial_allocations (
           id, statement_reference, public_display_id, farmer_group_id, group_owner_tenant_id,
           member_tenant_id, member_user_id, member_display_name,
           order_id, order_reference, aggregation_id, allocation_method,
           contributed_quantity_base_milli, quality_grade, agreed_unit_price_paise,
           gross_sale_share_paise, packaging_handling_deduction_paise, transport_deduction_paise,
           fpo_commission_deduction_paise, other_authorized_deductions_paise,
           deductions_breakdown_json, total_deductions_paise, net_payable_to_member_paise,
           allocation_agreement_notes, approval_status, created_by_user_id,
           linked_gc10_payable_id, linked_gc10_settlement_batch_id,
           member_settlement_status, adjustment_parent_id
         ) VALUES (
           $1::UUID, $2, $3, $4::UUID, $5::UUID,
           $6::UUID, $7::UUID, $8,
           $9::UUID, $10, $11::UUID, $12,
           $13::BIGINT, $14, $15::BIGINT,
           $16::BIGINT, $17::BIGINT, $18::BIGINT,
           $19::BIGINT, $20::BIGINT,
           $21::JSONB, $22::BIGINT, $23::BIGINT,
           $24, 'PENDING_APPROVAL', $25::UUID,
           $26::UUID, $27::UUID,
           'PENDING_APPROVAL', $28::UUID
         )
         RETURNING *`,
        [
          allocId,
          statementReference,
          publicDisplayId,
          farmerGroupId,
          access.ownerTenantId,
          String(agg.member_tenant_id),
          String(agg.member_user_id),
          String(agg.member_display_name),
          orderId,
          String(orderInfo.orderReference),
          aggregationId,
          dto.allocationMethod,
          contributedBaseMilli,
          String(agg.quality_grade),
          unitPricePaise,
          grossPaise,
          pkgPaise,
          transportPaise,
          commPaise,
          otherPaise,
          JSON.stringify(deductions),
          totalDeductionsPaise,
          netPayablePaise,
          dto.allocationAgreementNotes?.trim() || null,
          actor.userId,
          orderInfo.linkedPayableId ? String(orderInfo.linkedPayableId) : null,
          orderInfo.linkedSettlementBatchId ? String(orderInfo.linkedSettlementBatchId) : null,
          adjustmentParentId,
        ]
      );

      // Always create a maker-checker governance approval item!
      const approvalId = generateUuidV7();
      const approvalRef = `GOV-${new Date().getUTCFullYear()}-${approvalId.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const govIns = await tx.query<QueryResultRow>(
        `INSERT INTO public.fpo_governance_approvals (
           id, approval_reference, farmer_group_id, group_owner_tenant_id,
           workflow_type, entity_type, entity_id, requires_maker_checker,
           approval_status, requested_by_user_id, requested_by_role,
           request_summary, request_payload_json
         ) VALUES (
           $1::UUID, $2, $3::UUID, $4::UUID,
           'MEMBER_FINANCIAL_ALLOCATION', 'FPO_MEMBER_FINANCIAL_ALLOCATION', $5::UUID, TRUE,
           'PENDING', $6::UUID, $7,
           $8, $9::JSONB
         )
         RETURNING *`,
        [
          approvalId,
          approvalRef,
          farmerGroupId,
          access.ownerTenantId,
          allocId,
          actor.userId,
          access.myMembershipRole ?? 'ACCOUNTANT_FINANCE_MANAGER',
          `Approve member financial statement ${statementReference} for ${String(agg.member_display_name)}: Gross INR ${(grossPaise / 100).toFixed(2)}, Deductions INR ${(totalDeductionsPaise / 100).toFixed(2)}, Net INR ${(netPayablePaise / 100).toFixed(2)}`,
          JSON.stringify({
            allocationId: allocId,
            statementReference,
            orderId,
            grossPaise,
            totalDeductionsPaise,
            netPayablePaise,
          }),
        ]
      );

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_FINANCIAL_ALLOCATION_CREATED',
        entityType: 'FPO_MEMBER_FINANCIAL_ALLOCATION',
        entityId: allocId,
        payload: {
          farmerGroupId,
          statementReference,
          orderId,
          grossPaise,
          totalDeductionsPaise,
          netPayablePaise,
          linkedGc10PayableId: orderInfo.linkedPayableId ?? null,
        },
      });

      return {
        allocation: this.mapFinancialAllocationRow(ins.rows[0]),
        governanceApproval: this.mapGovernanceApprovalRow(govIns.rows[0]),
      };
    });
  }

  public async decideGovernanceApproval(
    actor: RequestActorContext,
    farmerGroupId: string,
    approvalId: string,
    dto: DecideGovernanceApprovalRequestDto
  ): Promise<FpoGovernanceApprovalDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'APPROVE_GOVERNANCE');
    const id = this.assertUuid(approvalId, 'approvalId');
    const reason = String(dto.decisionReason ?? '').trim();
    if (!reason) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_DECISION_REASON_REQUIRED',
        title: 'Decision Reason Required',
        farmerFriendlyDetail: 'Provide a clear reason when approving or rejecting a governance request.',
      });
    }

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_governance_approvals
         WHERE id = $1::UUID AND farmer_group_id = $2::UUID
         FOR UPDATE`,
        [id, farmerGroupId]
      );
      const gov = existingRes.rows[0];
      if (!gov) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_GOVERNANCE_APPROVAL_NOT_FOUND',
          title: 'Governance Request Not Found',
          farmerFriendlyDetail: 'The specified governance approval item could not be found.',
        });
      }
      if (String(gov.approval_status) !== 'PENDING') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_GOVERNANCE_ALREADY_DECIDED',
          title: 'Request Already Decided',
          farmerFriendlyDetail: `This governance request is already ${String(gov.approval_status)}.`,
        });
      }

      // STRICT MAKER-CHECKER ENFORCEMENT: Maker can NEVER self-approve!
      if (Boolean(gov.requires_maker_checker) && String(gov.requested_by_user_id) === actor.userId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_MAKER_CHECKER_VIOLATION',
          title: 'Maker-Checker Separation Enforced',
          farmerFriendlyDetail:
            'The user who initiated this sensitive action cannot approve or reject their own request. A different authorised office-bearer must review it.',
        });
      }

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.fpo_governance_approvals
         SET approval_status = $2,
             decided_by_user_id = $3::UUID,
             decided_by_role = $4,
             decision_reason = $5,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING *`,
        [id, dto.decision, actor.userId, access.myMembershipRole ?? 'BOARD_MEMBER', reason]
      );
      const updatedGov = upd.rows[0];

      // Execute downstream side effect based on workflowType
      const workflowType = String(gov.workflow_type);
      const entityId = String(gov.entity_id);
      const payload = (gov.request_payload_json ?? {}) as Record<string, unknown>;

      if (workflowType === 'MEMBER_FINANCIAL_ALLOCATION') {
        if (dto.decision === 'APPROVED') {
          const finUpd = await tx.query<QueryResultRow>(
            `UPDATE public.fpo_member_financial_allocations
             SET approval_status = 'APPROVED',
                 approved_by_user_id = $2::UUID,
                 approved_at = clock_timestamp(),
                 approval_notes = $3,
                 member_settlement_status = 'APPROVED_AWAITING_PAYOUT',
                 is_immutable_locked = TRUE,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1::UUID
             RETURNING *`,
            [entityId, actor.userId, reason]
          );
          const fin = finUpd.rows[0];
          if (fin) {
            await this.emitNotification(tx, {
              currentTenantId: access.ownerTenantId,
              recipientTenantId: String(fin.member_tenant_id),
              recipientUserId: String(fin.member_user_id),
              notificationType: 'FPO_FINANCIAL_STATEMENT_PUBLISHED',
              title: `Financial statement ${String(fin.statement_reference)} approved`,
              body: `Net payable INR ${(toNum(fin.net_payable_to_member_paise) / 100).toFixed(2)} approved and locked.`,
              entityType: 'FPO_MEMBER_FINANCIAL_ALLOCATION',
              entityId,
            });
          }
        } else {
          await tx.query(
            `UPDATE public.fpo_member_financial_allocations
             SET approval_status = 'REJECTED',
                 approved_by_user_id = $2::UUID,
                 approved_at = clock_timestamp(),
                 approval_notes = $3,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1::UUID`,
            [entityId, actor.userId, reason]
          );
        }
      } else if (workflowType === 'INVENTORY_ADJUSTMENT' && dto.decision === 'APPROVED') {
        const delta = Math.round(toNum(payload.quantityDeltaBaseMilli));
        const movementType = String(payload.movementType ?? 'DAMAGE_SHRINKAGE_ADJUSTMENT');
        const aggUpd = await tx.query<QueryResultRow>(
          `UPDATE public.fpo_produce_aggregations
           SET adjusted_base_milli = adjusted_base_milli + $2::BIGINT,
               available_inventory_base_milli = available_inventory_base_milli + $2::BIGINT,
               aggregation_status = CASE
                 WHEN $3 = 'RETURN_TO_MEMBER' AND (available_inventory_base_milli + $2::BIGINT) = 0 THEN 'RETURNED_TO_MEMBER'
                 ELSE aggregation_status
               END,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
             AND (available_inventory_base_milli + $2::BIGINT) >= 0
           RETURNING *`,
          [entityId, delta, movementType]
        );
        if (!aggUpd.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_NEGATIVE_INVENTORY_PREVENTED',
            title: 'Inventory Adjustment Cannot Proceed',
            farmerFriendlyDetail: 'Available stock has changed and this adjustment would cause negative inventory.',
          });
        }
        const agg = aggUpd.rows[0];
        await tx.query(
          `INSERT INTO public.fpo_inventory_movements (
             id, farmer_group_id, group_owner_tenant_id, member_tenant_id, aggregation_id,
             movement_type, from_centre_id, quantity_delta_base_milli, ownership_model,
             reason, approval_id, requested_by_user_id, approved_by_user_id, approved_at
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             $6, $7::UUID, $8::BIGINT, $9,
             $10, $11::UUID, $12::UUID, $13::UUID, clock_timestamp()
           )`,
          [
            generateUuidV7(),
            farmerGroupId,
            access.ownerTenantId,
            String(agg.member_tenant_id),
            entityId,
            movementType,
            String(agg.collection_centre_id),
            delta,
            String(agg.ownership_model),
            String(payload.reason ?? reason),
            id,
            String(gov.requested_by_user_id),
            actor.userId,
          ]
        );
      }

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: `FPO_GOVERNANCE_${dto.decision}`,
        entityType: 'FPO_GOVERNANCE_APPROVAL',
        entityId: id,
        payload: { farmerGroupId, workflowType, entityId, decision: dto.decision, reason },
      });

      return this.mapGovernanceApprovalRow(updatedGov);
    });
  }

  public async listMemberFinancialAllocations(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoMemberFinancialAllocationDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_SELF');
    const canViewAll = access.permissions.has('VIEW_FINANCE') || access.permissions.has('MANAGE_FINANCE');
    const targetTenant = canViewAll ? access.ownerTenantId : actor.tenantId;
    return this.db.withTenantTransaction(targetTenant, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_member_financial_allocations
         WHERE farmer_group_id = $1::UUID
           AND ($2::BOOLEAN = TRUE OR member_tenant_id = $3::UUID)
         ORDER BY created_at DESC`,
        [farmerGroupId, canViewAll, actor.tenantId]
      );
      return res.rows.map((r) => this.mapFinancialAllocationRow(r));
    });
  }

  public async listGovernanceApprovals(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoGovernanceApprovalDto[]> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_DASHBOARD');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.fpo_governance_approvals
         WHERE farmer_group_id = $1::UUID
         ORDER BY created_at DESC
         LIMIT 200`,
        [farmerGroupId]
      );
      return res.rows.map((r) => this.mapGovernanceApprovalRow(r));
    });
  }

  // ============================================================================
  // 8. LIVE OPERATIONS DASHBOARD, ORGANIC CERTIFICATION COORDINATION & CSV REPORTS
  // ============================================================================

  public async getOperationsDashboard(
    actor: RequestActorContext,
    farmerGroupId: string,
    filters: FpoDashboardFilterQuery
  ): Promise<FpoOperationsDashboardDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_DASHBOARD');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const [metricsRes, counts] = await Promise.all([
        tx.query<{ metrics: FpoOperationsDashboardDto['metrics'] }>(
          `SELECT public.app_gc16_get_dashboard_metrics(
             $1::UUID, $2::VARCHAR, $3::VARCHAR, $4::VARCHAR,
             $5::VARCHAR, $6::VARCHAR, $7::UUID, $8::UUID, $9::VARCHAR
           ) AS metrics`,
          [
            farmerGroupId,
            filters.village?.trim() || null,
            filters.block?.trim() || null,
            filters.district?.trim() || null,
            filters.crop?.trim() || null,
            filters.season?.trim() || null,
            filters.memberTenantId ? this.assertUuid(filters.memberTenantId, 'memberTenantId') : null,
            filters.farmId ? this.assertUuid(filters.farmId, 'farmId') : null,
            filters.status?.trim() || null,
          ]
        ),
        this.fetchGroupMemberCountsInTx(tx, farmerGroupId),
      ]);

      const paymentLive = String(process.env.PAYMENT_LIVE_MODE_ENABLED ?? 'false') === 'true';
      const payoutLive = String(process.env.PAYOUT_LIVE_MODE_ENABLED ?? 'false') === 'true';

      return {
        organisation: this.mapOrganisationRow(
          access.groupRow,
          access.myMembershipStatus,
          access.myMembershipRole,
          counts.active,
          counts.pending
        ),
        metrics: metricsRes.rows[0].metrics,
        financialSandboxNotice:
          !paymentLive && !payoutLive
            ? 'Financial Sandbox Mode Active (PAYMENT_LIVE_MODE_ENABLED=false, PAYOUT_LIVE_MODE_ENABLED=false). No real INR payments or bank transfers are executed.'
            : 'Live financial configuration active.',
      };
    });
  }

  public async getGroupCertificationCoordination(
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<FpoCertificationCoordinationDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_CERTIFICATION');
    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      const res = await tx.query<{ data: FpoCertificationCoordinationDto }>(
        `SELECT public.app_gc16_get_group_certification_coordination($1::UUID) AS data`,
        [farmerGroupId]
      );
      return res.rows[0].data;
    });
  }

  public async generateReportExport(
    actor: RequestActorContext,
    farmerGroupId: string,
    reportType: string
  ): Promise<FpoReportExportDto> {
    const access = await this.resolveGroupAccess(actor, farmerGroupId, 'VIEW_REPORTS');
    const normalizedType = String(reportType ?? 'MEMBER_DIRECTORY').trim().toUpperCase();

    return this.db.withTenantTransaction(access.ownerTenantId, async (tx) => {
      let rows: Record<string, unknown>[] = [];

      switch (normalizedType) {
        case 'MEMBER_DIRECTORY': {
          const r = await tx.query<QueryResultRow>(
            `SELECT member_display_name, member_role, membership_status, rejoin_count, accepted_at, created_at
             FROM public.farmer_group_memberships
             WHERE farmer_group_id = $1::UUID
             ORDER BY created_at ASC`,
            [farmerGroupId]
          );
          rows = r.rows.map((x) => ({
            memberName: String(x.member_display_name),
            role: String(x.member_role),
            status: String(x.membership_status),
            rejoinCount: toNum(x.rejoin_count),
            acceptedAt: toIsoOrNull(x.accepted_at) ?? '',
            createdAt: toIso(x.created_at),
          }));
          break;
        }
        case 'ASSET_ASSOCIATIONS': {
          const r = await tx.query<QueryResultRow>(
            `SELECT public_display_id, asset_type, asset_label, legal_owner_party,
                    aggregation_authorized, marketing_selling_authorized, association_status,
                    consent_valid_from, consent_valid_until
             FROM public.fpo_member_asset_associations
             WHERE farmer_group_id = $1::UUID
             ORDER BY created_at DESC`,
            [farmerGroupId]
          );
          rows = r.rows.map((x) => ({
            displayId: String(x.public_display_id),
            assetType: String(x.asset_type),
            assetLabel: String(x.asset_label),
            legalOwner: String(x.legal_owner_party),
            aggregationAuthorized: Boolean(x.aggregation_authorized),
            marketingAuthorized: Boolean(x.marketing_selling_authorized),
            status: String(x.association_status),
            validFrom: toDateStrOrNull(x.consent_valid_from) ?? '',
            validUntil: toDateStrOrNull(x.consent_valid_until) ?? 'OPEN',
          }));
          break;
        }
        case 'AGGREGATION_INVENTORY': {
          const r = await tx.query<QueryResultRow>(
            `SELECT receipt_number, aggregation_batch_code, member_display_name, crop_name,
                    quality_grade, ownership_model, gross_delivered_quantity, accepted_quantity,
                    rejected_quantity, available_inventory_base_milli, verified_organic_eligible, aggregation_status
             FROM public.fpo_produce_aggregations
             WHERE farmer_group_id = $1::UUID
             ORDER BY created_at DESC`,
            [farmerGroupId]
          );
          rows = r.rows.map((x) => ({
            receiptNumber: String(x.receipt_number),
            batchCode: String(x.aggregation_batch_code),
            memberName: String(x.member_display_name),
            cropName: String(x.crop_name),
            grade: String(x.quality_grade),
            ownershipModel: String(x.ownership_model),
            grossKg: toNum(x.gross_delivered_quantity),
            acceptedKg: toNum(x.accepted_quantity),
            rejectedKg: toNum(x.rejected_quantity),
            availableKg: Number((toNum(x.available_inventory_base_milli) / 1000).toFixed(3)),
            verifiedOrganic: Boolean(x.verified_organic_eligible),
            status: String(x.aggregation_status),
          }));
          break;
        }
        case 'COLLECTIVE_PROCUREMENT': {
          const r = await tx.query<QueryResultRow>(
            `SELECT member_display_name, supplier_name, product_batch_number,
                    requested_packs, approved_packs, procured_packs, distributed_packs, outstanding_packs,
                    member_consent_recorded, member_acknowledged_receipt, distribution_status
             FROM public.fpo_input_procurement_distributions
             WHERE farmer_group_id = $1::UUID
             ORDER BY updated_at DESC`,
            [farmerGroupId]
          );
          rows = r.rows.map((x) => ({
            memberName: String(x.member_display_name),
            supplier: x.supplier_name ? String(x.supplier_name) : '',
            batchNumber: x.product_batch_number ? String(x.product_batch_number) : '',
            requestedPacks: toNum(x.requested_packs),
            approvedPacks: toNum(x.approved_packs),
            procuredPacks: toNum(x.procured_packs),
            distributedPacks: toNum(x.distributed_packs),
            outstandingPacks: toNum(x.outstanding_packs),
            consentRecorded: Boolean(x.member_consent_recorded),
            receiptAcknowledged: Boolean(x.member_acknowledged_receipt),
            status: String(x.distribution_status),
          }));
          break;
        }
        case 'MEMBER_FINANCIAL_ENTITLEMENTS': {
          const r = await tx.query<QueryResultRow>(
            `SELECT statement_reference, order_reference, member_display_name, allocation_method,
                    contributed_quantity_base_milli, quality_grade, gross_sale_share_paise,
                    total_deductions_paise, net_payable_to_member_paise, approval_status,
                    member_settlement_status, linked_gc10_payable_id, is_immutable_locked
             FROM public.fpo_member_financial_allocations
             WHERE farmer_group_id = $1::UUID
             ORDER BY created_at DESC`,
            [farmerGroupId]
          );
          rows = r.rows.map((x) => ({
            statementReference: String(x.statement_reference),
            orderReference: String(x.order_reference),
            memberName: String(x.member_display_name),
            method: String(x.allocation_method),
            contributedKg: Number((toNum(x.contributed_quantity_base_milli) / 1000).toFixed(3)),
            grade: String(x.quality_grade),
            grossInr: (toNum(x.gross_sale_share_paise) / 100).toFixed(2),
            deductionsInr: (toNum(x.total_deductions_paise) / 100).toFixed(2),
            netPayableInr: (toNum(x.net_payable_to_member_paise) / 100).toFixed(2),
            approvalStatus: String(x.approval_status),
            settlementStatus: String(x.member_settlement_status),
            linkedGc10PayableId: x.linked_gc10_payable_id ? String(x.linked_gc10_payable_id) : '',
            locked: Boolean(x.is_immutable_locked),
          }));
          break;
        }
        case 'ORGANIC_CERTIFICATION': {
          const cert = await tx.query<{ data: FpoCertificationCoordinationDto }>(
            `SELECT public.app_gc16_get_group_certification_coordination($1::UUID) AS data`,
            [farmerGroupId]
          );
          rows = (cert.rows[0]?.data?.memberFarmCoverage ?? []).map((f) => ({
            farmName: f.farmName,
            village: f.village ?? '',
            district: f.district ?? '',
            pathway: f.selectedPathway,
            organicInputsLogged: f.organicInputsLoggedCount,
            explicitlyCertified: f.isExplicitlyCertified,
            certificateNumber: f.certificateNumber ?? '',
            validUntil: f.certificateValidUntil ?? '',
          }));
          break;
        }
        case 'CROP_CULTIVATION':
        case 'OPERATIONAL_PERFORMANCE': {
          const m = await tx.query<{ metrics: FpoOperationsDashboardDto['metrics'] }>(
            `SELECT public.app_gc16_get_dashboard_metrics($1::UUID, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL) AS metrics`,
            [farmerGroupId]
          );
          const metrics = m.rows[0].metrics;
          if (normalizedType === 'CROP_CULTIVATION') {
            rows = (metrics.cropWiseArea ?? []).map((c) => ({
              cropName: c.cropName,
              season: c.season,
              cyclesCount: c.cyclesCount,
              areaHectares: c.areaHectares,
            }));
          } else {
            rows = [
              {
                activeMembers: metrics.activeMembers,
                associatedFarms: metrics.associatedFarmsCount,
                associatedAreaHa: metrics.totalAssociatedAreaHectares,
                activeCropCycles: metrics.activeCropCyclesCount,
                aggregatedAcceptedKg: Number((metrics.aggregatedAcceptedBaseMilli / 1000).toFixed(3)),
                availableInventoryKg: Number((metrics.availableInventoryBaseMilli / 1000).toFixed(3)),
                collectiveListings: metrics.collectiveListingsCount,
                openBuyerOrders: metrics.openBuyerOrdersCount,
                totalNetMemberPayableInr: (metrics.totalNetMemberPayablePaise / 100).toFixed(2),
                outstandingPayableInr: (metrics.outstandingMemberPayablePaise / 100).toFixed(2),
                pendingGovernanceApprovals: metrics.pendingGovernanceApprovalsCount,
              },
            ];
          }
          break;
        }
        default:
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_UNSUPPORTED_REPORT_TYPE',
            title: 'Unsupported Report Type',
            farmerFriendlyDetail:
              'Supported reports: MEMBER_DIRECTORY, ASSET_ASSOCIATIONS, CROP_CULTIVATION, AGGREGATION_INVENTORY, COLLECTIVE_PROCUREMENT, MEMBER_FINANCIAL_ENTITLEMENTS, ORGANIC_CERTIFICATION, OPERATIONAL_PERFORMANCE.',
          });
      }

      await this.emitAudit(tx, {
        tenantId: access.ownerTenantId,
        actorUserId: actor.userId,
        action: 'FPO_REPORT_EXPORTED',
        entityType: 'FARMER_GROUP_PROFILE',
        entityId: farmerGroupId,
        payload: { reportType: normalizedType, rowCount: rows.length },
      });

      return {
        reportType: normalizedType,
        generatedAtIso: new Date().toISOString(),
        farmerGroupId,
        groupName: String(access.groupRow.group_name),
        rowCount: rows.length,
        csvContent: rowsToCsv(rows),
        rows,
      };
    });
  }
}
