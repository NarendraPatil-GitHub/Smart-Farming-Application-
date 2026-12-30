import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  DatabaseFoundationService,
  QueryResultRow,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  CertificationApplicationDto,
  CertificationApplicationMode,
  CertificationApplicationStatus,
  CertificationCorrectiveActionDto,
  CertificationDocumentCategory,
  CertificationDocumentDto,
  CertificationFarmCoverageDto,
  CertificationInspectionDto,
  CertificationInspectionStatus,
  CertificationInspectionType,
  CertificationOrganisationDto,
  CertificationOrganisationEnquiryDto,
  CertificationOrganisationType,
  CertificationPathwayGuideDto,
  CertificationPathwaySelection,
  CertificationPreparationReportDto,
  CertificationSchemeType,
  CertificationStatusHistoryDto,
  CorrectiveActionStatus,
  CreateCertificationApplicationRequestDto,
  CreateCertificationInspectionRequestDto,
  CreateCorrectiveActionRequestDto,
  CreateFarmerGroupRequestDto,
  CreateOrganicInputApplicationRequestDto,
  CreateOrganisationEnquiryRequestDto,
  DecideGroupMembershipDto,
  FarmConversionStage,
  FarmEvidenceRegisterSummaryDto,
  FarmerGroupMembershipDto,
  FarmerGroupMemberRole,
  FarmerGroupProfileDto,
  FarmerGroupType,
  FarmerSchemeApplicationStatus,
  GovernmentSchemeDto,
  OrganicCertificationDashboardDto,
  OrganicCertificationProfileDto,
  OrganicInputApplicationDto,
  OrganicInputCategory,
  OrganicInputUnit,
  OrganicMarketplaceClaimLabel,
  RequestGroupMembershipDto,
  TransitionCertificationApplicationRequestDto,
  UpdateCertificationInspectionRequestDto,
  UpdateCorrectiveActionRequestDto,
  UploadCertificationDocumentRequestDto,
  UpsertCertificationOrganisationRequestDto,
  UpsertFarmerSchemeApplicationRequestDto,
  UpsertOrganicProfileRequestDto,
  VerificationStatus,
} from '../dto/organic-certification.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HTTPS_URL_REGEX = /^https:\/\/[a-z0-9.-]+(\/.*)?$/i;
const MAX_CERT_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MiB safe ceiling below 20 MiB DB blob constraint

const OFFICIAL_REPORT_DISCLAIMER =
  'KrishiSetu Farmer Evidence Report — Not an Official Organic Certificate.';

const PLATFORM_CERTIFICATION_DISCLAIMER =
  'KrishiSetu is a farmer enablement, documentation, discovery, and coordination platform. It is NOT an official certification authority and does NOT issue government-recognised organic certificates.';

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
]);

const VALID_INPUT_CATEGORIES = new Set<OrganicInputCategory>([
  'SEED',
  'MANURE_COMPOST',
  'BIOFERTILISER',
  'FERTILISER',
  'PEST_DISEASE_MANAGEMENT',
  'SOIL_AMENDMENT',
  'OTHER',
]);

const VALID_INPUT_UNITS = new Set<OrganicInputUnit>([
  'KG',
  'GRAM',
  'LITRE',
  'MILLILITRE',
  'QUINTAL',
  'TONNE',
  'BAG',
  'PACKET',
  'UNIT',
  'OTHER',
]);

const VALID_DOCUMENT_CATEGORIES = new Set<CertificationDocumentCategory>([
  'LAND_RECORD',
  'FARMER_IDENTITY_CONSENTED',
  'ORGANIC_SYSTEM_PLAN',
  'INPUT_PURCHASE_BILL',
  'INSPECTION_REPORT',
  'CORRECTIVE_ACTION_EVIDENCE',
  'APPLICATION_RECEIPT',
  'ORGANIC_CERTIFICATE',
  'RENEWAL_DOCUMENT',
  'OTHER',
]);

const VALID_CONVERSION_STAGES = new Set<FarmConversionStage>([
  'CONVENTIONAL',
  'YEAR_1_CONVERSION',
  'YEAR_2_CONVERSION',
  'YEAR_3_CONVERSION',
  'ORGANIC_READY',
  'CERTIFIED_ORGANIC',
]);

const VALID_ORG_TYPES = new Set<CertificationOrganisationType>([
  'PGS_REGIONAL_COUNCIL',
  'NPOP_CERTIFICATION_BODY',
  'FPO_FACILITATOR',
  'CERTIFICATION_SERVICE_PROVIDER',
  'STATE_AGRICULTURE_OFFICE',
  'STATUTORY_AUTHORITY_PORTAL',
]);

const VALID_GROUP_TYPES = new Set<FarmerGroupType>([
  'PGS_LOCAL_GROUP',
  'FPO',
  'ORGANIC_CLUSTER',
  'COOPERATIVE',
]);

const VALID_INSPECTION_TYPES = new Set<CertificationInspectionType>([
  'PGS_PEER_INSPECTION',
  'NPOP_EXTERNAL_INSPECTION',
  'PRE_INSPECTION_SELF_AUDIT',
  'SURVEILLANCE_INSPECTION',
]);

const ALLOWED_APPLICATION_TRANSITIONS: Readonly<
  Record<CertificationApplicationStatus, readonly CertificationApplicationStatus[]>
> = {
  NOT_STARTED: ['ELIGIBILITY_REVIEW', 'GROUP_FORMATION', 'APPLICATION_DRAFT'],
  ELIGIBILITY_REVIEW: ['GROUP_FORMATION', 'APPLICATION_DRAFT'],
  GROUP_FORMATION: ['APPLICATION_DRAFT'],
  APPLICATION_DRAFT: ['GROUP_FORMATION', 'APPLICATION_SUBMITTED'],
  APPLICATION_SUBMITTED: ['UNDER_REVIEW', 'INSPECTION_PENDING', 'REJECTED'],
  UNDER_REVIEW: [
    'INSPECTION_PENDING',
    'CORRECTIVE_ACTION_PENDING',
    'APPROVED',
    'REJECTED',
  ],
  INSPECTION_PENDING: [
    'INSPECTION_COMPLETED',
    'CORRECTIVE_ACTION_PENDING',
    'REJECTED',
  ],
  INSPECTION_COMPLETED: [
    'CORRECTIVE_ACTION_PENDING',
    'APPROVED',
    'CERTIFIED',
    'REJECTED',
  ],
  CORRECTIVE_ACTION_PENDING: [
    'UNDER_REVIEW',
    'INSPECTION_PENDING',
    'INSPECTION_COMPLETED',
    'APPROVED',
    'REJECTED',
  ],
  APPROVED: ['CERTIFIED', 'REJECTED', 'SUSPENDED'],
  CERTIFIED: ['RENEWAL_PENDING', 'SUSPENDED', 'EXPIRED'],
  RENEWAL_PENDING: [
    'UNDER_REVIEW',
    'INSPECTION_PENDING',
    'APPROVED',
    'CERTIFIED',
    'EXPIRED',
    'SUSPENDED',
  ],
  SUSPENDED: ['UNDER_REVIEW', 'CERTIFIED', 'EXPIRED', 'REJECTED'],
  EXPIRED: ['RENEWAL_PENDING', 'APPLICATION_DRAFT'],
  REJECTED: ['APPLICATION_DRAFT'],
};

const AUTHORITY_ONLY_TARGET_STATUSES = new Set<CertificationApplicationStatus>([
  'APPROVED',
  'CERTIFIED',
  'SUSPENDED',
  'REJECTED',
]);

const CERTIFICATION_PATHWAY_GUIDES: readonly CertificationPathwayGuideDto[] = [
  {
    scheme: 'PGS_INDIA',
    title: 'PGS-India (Participatory Guarantee System)',
    titleHi: 'पीजीएस-इंडिया (सहभागी गारंटी प्रणाली)',
    titleMr: 'पीजीएस-इंडिया (सहभागी हमी प्रणाली)',
    administeringAuthority:
      'National Centre for Organic and Natural Farming (NCONF), Ministry of Agriculture & Farmers Welfare, Government of India',
    officialPortalUrl: 'https://pgsindia-ncof.gov.in',
    marketFocus: 'Domestic Indian market & direct farmer-to-buyer sales',
    certificationModel:
      'Peer-reviewed participatory certification through Local Groups (typically 5+ farmers) facilitated by an approved PGS Regional Council.',
    groupOrIndividual: 'Farmer Group / Local Group (minimum 5 farmers recommended)',
    typicalConversionPeriod:
      'Up to 36 months (PGS-Green during conversion; PGS-Organic after full conversion & peer approval)',
    costGuidance:
      'Low-cost / government-facilitated pathway; often supported under PKVY or state organic missions where eligible.',
    bestSuitedFor: [
      'Small and marginal farmers selling in domestic Indian markets',
      'Village farmer groups, SHGs, and FPO organic clusters',
      'Farmers preparing records for PKVY or Maharashtra Jaivik Sheti Mission',
    ],
    keyRequirements: [
      'Form or join a PGS Local Group connected to an authorised Regional Council',
      'Maintain farm/plot boundaries, conversion history, and organic input records',
      'Participate in regular peer inspections and close non-conformities',
      'Submit official application through PGS-India / Regional Council portal',
    ],
    disclaimer:
      'PGS-India registration and certificates are issued solely through official PGS-India Regional Councils and NCONF portals, never by KrishiSetu.',
  },
  {
    scheme: 'NPOP',
    title: 'NPOP (National Programme for Organic Production — APEDA)',
    titleHi: 'एनपीओपी (राष्ट्रीय जैविक उत्पादन कार्यक्रम — APEDA)',
    titleMr: 'एनपीओपी (राष्ट्रीय सेंद्रिय उत्पादन कार्यक्रम — APEDA)',
    administeringAuthority:
      'APEDA, Ministry of Commerce & Industry, Government of India (via APEDA-accredited Certification Bodies)',
    officialPortalUrl: 'https://apeda.gov.in',
    marketFocus: 'Export markets (India Organic) & premium domestic institutional buyers',
    certificationModel:
      'Accredited third-party inspection and certification by an APEDA-accredited Certification Body (CB) tracked on TraceNet.',
    groupOrIndividual:
      'Individual farmer/estate OR Grower Group / FPO operating an Internal Control System (ICS)',
    typicalConversionPeriod:
      '24 months for annual crops and 36 months for perennial crops (verified by accredited CB)',
    costGuidance:
      'Involves accredited Certification Body inspection and certification fees; grower groups/FPOs share costs via ICS.',
    bestSuitedFor: [
      'Farmers, estates, and FPOs targeting export or institutional buyers',
      'Spices, grapes, pomegranate, cotton, pulses, tea, coffee, and high-value crops',
      'Grower groups establishing an Internal Control System (ICS)',
    ],
    keyRequirements: [
      'Select an APEDA-accredited Certification Body from the live apeda.gov.in list',
      'Prepare Organic System Plan (OSP), land records, plot maps, and 3-year input history',
      'Maintain strict batch traceability from plot to harvest and produce lot',
      'Complete third-party physical inspection and close all corrective actions',
    ],
    disclaimer:
      'NPOP certificates and India Organic accreditation are granted exclusively by APEDA-accredited Certification Bodies, never by KrishiSetu.',
  },
];

interface VerifiedActorInfo {
  readonly userId: string;
  readonly tenantId: string;
  readonly displayName: string;
  readonly phoneE164: string | null;
  readonly isCertificationAdmin: boolean;
}

function toIsoDate(val: string | Date | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toIsoTimestamp(val: string | Date | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toISOString();
}

function parseStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((x) => String(x)).filter(Boolean);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed)
        ? parsed.map((x) => String(x)).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseObjectJson(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function parseBoolRecord(val: unknown): Record<string, boolean> {
  const obj = parseObjectJson(val);
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = Boolean(v);
  }
  return out;
}

function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeDaysUntil(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const today = new Date(`${todayStr}T00:00:00Z`);
  return Math.round((target.getTime() - today.getTime()) / (24 * 3600 * 1000));
}

function computeMonthsSince(isoDate: string | null): number {
  if (!isoDate) return 0;
  const start = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return 0;
  const now = new Date();
  const months =
    (now.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - start.getUTCMonth());
  return Math.max(0, months);
}

@Injectable()
export class OrganicCertificationService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService
  ) {}

  private assertUuid(value: string, label: string): string {
    const trimmed = String(value ?? '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID',
        title: `Invalid ${label} ID`,
        farmerFriendlyDetail: `Please provide a valid ${label} identifier.`,
      });
    }
    return trimmed;
  }

  private assertOptionalIsoDate(
    val: string | null | undefined,
    label: string
  ): string | null {
    if (val === undefined || val === null || String(val).trim() === '') {
      return null;
    }
    const trimmed = String(val).trim();
    if (!ISO_DATE_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `${label} must be in YYYY-MM-DD format.`,
      });
    }
    return trimmed;
  }

  private assertSafeHttpsUrl(
    val: string | null | undefined,
    label: string,
    required = false
  ): string | null {
    const trimmed = val?.trim() ?? '';
    if (!trimmed) {
      if (required) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_OFFICIAL_URL',
          title: `${label} Required`,
          farmerFriendlyDetail: `Please provide a verified official HTTPS link for ${label}.`,
        });
      }
      return null;
    }
    if (!HTTPS_URL_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_OFFICIAL_URL',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `${label} must be a valid https:// official URL.`,
      });
    }
    return trimmed;
  }

  private isCertificationAdminPhone(phoneE164?: string | null): boolean {
    if (!phoneE164) return false;
    const raw = [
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

  private async verifyActor(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<VerifiedActorInfo> {
    const tenantId = this.assertUuid(actor.tenantId, 'tenant');
    const userId = this.assertUuid(actor.userId, 'user');
    const res = await tx.query<QueryResultRow>(
      `SELECT id, display_name, phone_e164
       FROM public.user_accounts
       WHERE tenant_id = $1::UUID AND id = $2::UUID
       LIMIT 1`,
      [tenantId, userId]
    );
    const row = res.rows[0];
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_ACTOR_NOT_FOUND',
        title: 'Session Invalid',
        farmerFriendlyDetail: 'Please sign in again to access organic certification.',
      });
    }
    const phoneE164 = (row.phone_e164 as string | null) ?? null;
    return {
      userId,
      tenantId,
      displayName: String(row.display_name ?? 'Farmer'),
      phoneE164,
      isCertificationAdmin: this.isCertificationAdminPhone(phoneE164),
    };
  }

  private async appendAuditEvent(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly actorUserId: string;
      readonly entityType: string;
      readonly entityId: string;
      readonly actionType: string;
      readonly summaryText: string;
      readonly payload: Record<string, unknown>;
    }
  ): Promise<void> {
    const eventId = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload);
    const eventSha256 = createHash('sha256')
      .update(
        `${eventId}|${params.tenantId}|${params.actorUserId}|${params.entityType}|${params.entityId}|${params.actionType}|${payloadJson}`
      )
      .digest('hex');

    await tx.query(
      `INSERT INTO public.domain_audit_events (
         id, tenant_id, actor_user_id, entity_type, entity_id,
         action_type, summary_text, payload_json, event_sha256
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4, $5::UUID, $6, $7, $8::JSONB, $9
       )`,
      [
        eventId,
        params.tenantId,
        params.actorUserId,
        params.entityType,
        params.entityId,
        params.actionType,
        params.summaryText.slice(0, 500),
        payloadJson,
        eventSha256,
      ]
    );
  }

  private async insertNotification(
    tx: TenantTransactionClient,
    params: {
      readonly recipientTenantId: string;
      readonly recipientUserId: string;
      readonly recipientRole: 'FARMER' | 'BUYER';
      readonly notificationType: InAppNotificationType;
      readonly title: string;
      readonly body: string;
      readonly locale?: SupportedFarmerLocale;
      readonly metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    const id = generateUuidV7();
    const curTenantRes = await tx.query<QueryResultRow>(
      `SELECT current_setting('app.current_tenant_id', true) AS cur_tid`
    );
    const previousTenantId =
      (curTenantRes.rows[0]?.cur_tid as string | null) ?? null;
    const entityIdRaw =
      (typeof params.metadata?.applicationId === 'string' &&
        params.metadata.applicationId) ||
      (typeof params.metadata?.inspectionId === 'string' &&
        params.metadata.inspectionId) ||
      (typeof params.metadata?.actionId === 'string' &&
        params.metadata.actionId) ||
      (typeof params.metadata?.documentId === 'string' &&
        params.metadata.documentId) ||
      (typeof params.metadata?.groupId === 'string' &&
        params.metadata.groupId) ||
      id;
    const entityId = UUID_REGEX.test(entityIdRaw) ? entityIdRaw : id;
    const localizedTitle = {
      en: params.title.slice(0, 200),
      hi: params.title.slice(0, 200),
      mr: params.title.slice(0, 200),
    };
    const localizedBody = {
      en: params.body.slice(0, 500),
      hi: params.body.slice(0, 500),
      mr: params.body.slice(0, 500),
    };
    await tx.query(
      `SELECT public.app_insert_in_app_notification(
         $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::VARCHAR,
         $6::VARCHAR, $7::UUID, $8::VARCHAR, $9::VARCHAR,
         $10::JSONB, $11::JSONB, $12::VARCHAR, $13::JSONB
       )`,
      [
        id,
        params.recipientTenantId,
        params.recipientUserId,
        params.recipientRole,
        params.notificationType,
        'CERTIFICATION',
        entityId,
        params.notificationType.toLowerCase(),
        `${params.notificationType.toLowerCase()}_body`,
        JSON.stringify(localizedTitle),
        JSON.stringify(localizedBody),
        `${params.title}: ${params.body}`.slice(0, 250),
        JSON.stringify({
          in_app: 'DELIVERED',
          locale: params.locale ?? 'en',
          ...(params.metadata ?? {}),
        }),
      ]
    );
    if (previousTenantId && previousTenantId !== params.recipientTenantId) {
      await tx.query(
        `SELECT set_config('app.current_tenant_id', $1, true)`,
        [previousTenantId]
      );
    }
  }

  // ============================================================================
  // 1. OVERVIEW DASHBOARD & PATHWAY GUIDANCE
  // ============================================================================
  public async getDashboard(
    actor: RequestActorContext,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<OrganicCertificationDashboardDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      const [
        profiles,
        applications,
        documents,
        inspections,
        correctiveActions,
        myGroups,
        myEnquiries,
        savedSchemesRes,
        countsRes,
      ] = await Promise.all([
        this.listProfilesTx(tx, actor.tenantId),
        this.listApplicationsTx(tx, actor.tenantId),
        this.listDocumentsTx(tx, actor.tenantId),
        this.listInspectionsTx(tx, actor.tenantId),
        this.listCorrectiveActionsTx(tx, actor.tenantId),
        this.listFarmerGroupsTx(tx, actor.tenantId, { onlyMine: true }),
        this.listOrganisationEnquiriesTx(tx, actor.tenantId),
        tx.query<QueryResultRow>(
          `SELECT COUNT(*)::INT AS cnt FROM public.farmer_scheme_applications WHERE tenant_id = $1::UUID`,
          [actor.tenantId]
        ),
        tx.query<QueryResultRow>(
          `SELECT
             (SELECT COUNT(*)::INT FROM public.farms WHERE tenant_id = $1::UUID AND archived_at IS NULL) AS farms_count,
             (SELECT COUNT(*)::INT FROM public.land_parcels WHERE tenant_id = $1::UUID AND archived_at IS NULL) AS parcels_count,
             (SELECT COUNT(*)::INT FROM public.plots WHERE tenant_id = $1::UUID AND archived_at IS NULL) AS plots_count,
             (SELECT COUNT(*)::INT FROM public.crop_cycles WHERE tenant_id = $1::UUID AND lifecycle_status != 'CANCELLED') AS crop_cycles_count,
             (SELECT COUNT(*)::INT FROM public.farm_activities WHERE tenant_id = $1::UUID) AS activities_count,
             (SELECT COUNT(*)::INT FROM public.harvest_records WHERE tenant_id = $1::UUID) AS harvests_count,
             (SELECT COUNT(*)::INT FROM public.produce_lots WHERE tenant_id = $1::UUID) AS produce_lots_count,
             (SELECT COUNT(*)::INT FROM public.organic_input_applications WHERE tenant_id = $1::UUID) AS organic_inputs_count,
             (SELECT COUNT(*)::INT FROM public.certification_documents WHERE tenant_id = $1::UUID AND is_latest_version = TRUE) AS documents_count`,
          [actor.tenantId]
        ),
      ]);

      const c = countsRes.rows[0] ?? {};
      const activeCertificates = applications.filter(
        (a) => a.isCertificateCurrentlyActive
      );

      return {
        isCertificationAdmin: info.isCertificationAdmin,
        platformDisclaimer: PLATFORM_CERTIFICATION_DISCLAIMER,
        pathwayGuides: CERTIFICATION_PATHWAY_GUIDES,
        profiles,
        applications,
        activeCertificates,
        documents,
        inspections,
        correctiveActions,
        myGroups,
        myEnquiries,
        savedSchemesCount: Number(savedSchemesRes.rows[0]?.cnt ?? 0),
        evidenceCounts: {
          farmsCount: Number(c.farms_count ?? 0),
          parcelsCount: Number(c.parcels_count ?? 0),
          plotsCount: Number(c.plots_count ?? 0),
          cropCyclesCount: Number(c.crop_cycles_count ?? 0),
          activitiesCount: Number(c.activities_count ?? 0),
          harvestsCount: Number(c.harvests_count ?? 0),
          produceLotsCount: Number(c.produce_lots_count ?? 0),
          organicInputsCount: Number(c.organic_inputs_count ?? 0),
          documentsCount: Number(c.documents_count ?? 0),
        },
        locale,
      };
    });
  }

  // ============================================================================
  // 2. VERIFIED CERTIFICATION AGENCY / REGIONAL COUNCIL DIRECTORY & ENQUIRIES
  // ============================================================================
  public async listOrganisations(
    actor: RequestActorContext,
    filters?: {
      readonly scheme?: string;
      readonly state?: string;
      readonly district?: string;
      readonly crop?: string;
      readonly organisationType?: string;
      readonly includeUnverifiedForAdmin?: boolean;
    }
  ): Promise<readonly CertificationOrganisationDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      let rows: QueryResultRow[];
      if (filters?.includeUnverifiedForAdmin && info.isCertificationAdmin) {
        const res = await tx.query<QueryResultRow>(
          `SELECT public.app_gc14_admin_list_organisations() AS rows_json`
        );
        const arr = res.rows[0]?.rows_json;
        rows = Array.isArray(arr) ? (arr as QueryResultRow[]) : [];
      } else {
        const res = await tx.query<QueryResultRow>(
          `SELECT * FROM public.certification_organisations
           WHERE verification_status = 'VERIFIED' AND is_active = TRUE
           ORDER BY organisation_name ASC`
        );
        rows = res.rows;
      }

      const mapped = rows.map((r) => this.mapOrganisationRow(r));
      const schemeFilter = filters?.scheme?.trim().toUpperCase();
      const stateFilter = filters?.state?.trim().toLowerCase();
      const districtFilter = filters?.district?.trim().toLowerCase();
      const cropFilter = filters?.crop?.trim().toLowerCase();
      const typeFilter = filters?.organisationType?.trim().toUpperCase();

      return mapped.filter((org) => {
        if (
          schemeFilter &&
          schemeFilter !== 'ALL' &&
          !org.supportedSchemes.includes(schemeFilter as CertificationSchemeType)
        ) {
          return false;
        }
        if (typeFilter && typeFilter !== 'ALL' && org.organisationType !== typeFilter) {
          return false;
        }
        if (stateFilter && stateFilter !== 'all') {
          const matchesState = org.statesServed.some(
            (s) =>
              s.toLowerCase() === 'all_india' ||
              s.toLowerCase().includes(stateFilter)
          );
          if (!matchesState) return false;
        }
        if (districtFilter && districtFilter !== 'all') {
          const matchesDistrict =
            org.districtsServed.length === 0 ||
            org.districtsServed.some((d) =>
              d.toLowerCase().includes(districtFilter)
            );
          if (!matchesDistrict) return false;
        }
        if (cropFilter) {
          const matchesCrop =
            org.cropsSupported.length === 0 ||
            org.cropsSupported.some(
              (c) =>
                c.toLowerCase().includes('all') ||
                c.toLowerCase().includes(cropFilter)
            );
          if (!matchesCrop) return false;
        }
        return true;
      });
    });
  }

  public async adminUpsertOrganisation(
    actor: RequestActorContext,
    dto: UpsertCertificationOrganisationRequestDto
  ): Promise<CertificationOrganisationDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (!info.isCertificationAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CERTIFICATION_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail:
            'Only authorised platform administrators can add or verify certification agencies in the directory.',
        });
      }

      const name = dto.organisationName?.trim();
      if (!name || name.length < 3) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_ORGANISATION_NAME',
          title: 'Organisation Name Required',
          farmerFriendlyDetail: 'Please enter the official organisation name.',
        });
      }
      if (!VALID_ORG_TYPES.has(dto.organisationType)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_ORGANISATION_TYPE',
          title: 'Invalid Organisation Type',
          farmerFriendlyDetail: 'Please choose a valid certification organisation type.',
        });
      }
      const schemes = (dto.supportedSchemes ?? []).filter(
        (s) => s === 'PGS_INDIA' || s === 'NPOP'
      );
      if (schemes.length === 0) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_SUPPORTED_SCHEME_REQUIRED',
          title: 'Supported Scheme Required',
          farmerFriendlyDetail: 'Select PGS-India, NPOP, or both.',
        });
      }
      const officialWebsiteUrl = this.assertSafeHttpsUrl(
        dto.officialWebsiteUrl,
        'Official Website URL',
        false
      );
      const sourceAttribution = dto.sourceAttribution?.trim();
      if (!sourceAttribution) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_SOURCE_ATTRIBUTION_REQUIRED',
          title: 'Source Attribution Required',
          farmerFriendlyDetail:
            'Provide the official source attribution used to verify this organisation.',
        });
      }

      const id = dto.id ? this.assertUuid(dto.id, 'organisation') : generateUuidV7();
      const orgCode =
        dto.organisationCode?.trim().toUpperCase() ||
        `ORG-${id.replace(/-/g, '').slice(-8).toUpperCase()}`;
      const verificationStatus: VerificationStatus =
        dto.verificationStatus ?? 'PENDING_VERIFICATION';
      const nowIso = new Date().toISOString();

      const rowPayload = {
        id,
        organisation_code: orgCode,
        organisation_name: name.slice(0, 200),
        organisation_type: dto.organisationType,
        supported_schemes_json: schemes,
        accreditation_reference: dto.accreditationReference?.trim() || null,
        accreditation_status_note:
          dto.accreditationStatusNote?.trim() ||
          'Verify current accreditation on official authority portal.',
        states_served_json: dto.statesServed ?? ['ALL_INDIA'],
        districts_served_json: dto.districtsServed ?? [],
        crops_supported_json: dto.cropsSupported ?? [],
        services_offered_json: dto.servicesOffered ?? [],
        official_website_url: officialWebsiteUrl,
        contact_phone: dto.contactPhone?.trim() || null,
        contact_email: dto.contactEmail?.trim() || null,
        office_address: dto.officeAddress?.trim() || null,
        verification_status: verificationStatus,
        source_attribution: sourceAttribution,
        verified_by_user_id:
          verificationStatus === 'VERIFIED' ? info.userId : null,
        verified_at: verificationStatus === 'VERIFIED' ? nowIso : null,
        verification_notes: dto.verificationNotes?.trim() || null,
        is_active: dto.isActive ?? true,
        created_by_user_id: info.userId,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const res = await tx.query<QueryResultRow>(
        `SELECT public.app_gc14_admin_upsert_organisation($1::JSONB) AS row_json`,
        [JSON.stringify(rowPayload)]
      );
      const saved = res.rows[0]?.row_json as QueryResultRow;

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_ORGANISATION',
        entityId: id,
        actionType: 'CERTIFICATION_ORGANISATION_UPSERTED',
        summaryText: `Certification organisation ${name} saved with status ${verificationStatus}`,
        payload: {
          organisationCode: orgCode,
          verificationStatus,
          sourceAttribution,
        },
      });

      return this.mapOrganisationRow(saved);
    });
  }

  public async createOrganisationEnquiry(
    actor: RequestActorContext,
    dto: CreateOrganisationEnquiryRequestDto
  ): Promise<CertificationOrganisationEnquiryDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const orgId = this.assertUuid(dto.organisationId, 'organisation');
      const orgRes = await tx.query<QueryResultRow>(
        `SELECT id, organisation_name FROM public.certification_organisations
         WHERE id = $1::UUID AND verification_status = 'VERIFIED' AND is_active = TRUE
         LIMIT 1`,
        [orgId]
      );
      const org = orgRes.rows[0];
      if (!org) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORGANISATION_NOT_FOUND',
          title: 'Verified Organisation Not Found',
          farmerFriendlyDetail:
            'Only verified active certification organisations can receive enquiries.',
        });
      }

      const farmId = dto.farmId ? this.assertUuid(dto.farmId, 'farm') : null;
      if (farmId) {
        await this.assertFarmOwnershipTx(tx, actor.tenantId, farmId);
      }

      const appId = dto.certificationApplicationId
        ? this.assertUuid(dto.certificationApplicationId, 'application')
        : null;
      const message = dto.enquiryMessage?.trim();
      if (!message || message.length < 5) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_ENQUIRY_MESSAGE_REQUIRED',
          title: 'Enquiry Message Required',
          farmerFriendlyDetail:
            'Please include a brief enquiry message about your farm and certification needs.',
        });
      }

      const id = generateUuidV7();
      const referralRef = `REF-${id.replace(/-/g, '').slice(-8).toUpperCase()}`;
      const preferredScheme: CertificationPathwaySelection =
        dto.preferredScheme === 'PGS_INDIA' || dto.preferredScheme === 'NPOP'
          ? dto.preferredScheme
          : 'UNDECIDED';

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.certification_organisation_enquiries (
           id, tenant_id, organisation_id, farm_id, certification_application_id,
           referral_reference, farmer_user_id, farmer_display_name, farmer_phone_e164,
           preferred_scheme, enquiry_message, enquiry_status
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           $6, $7::UUID, $8, $9, $10, $11, 'SUBMITTED'
         ) RETURNING *`,
        [
          id,
          actor.tenantId,
          orgId,
          farmId,
          appId,
          referralRef,
          info.userId,
          info.displayName,
          info.phoneE164,
          preferredScheme,
          message.slice(0, 1500),
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_ORGANISATION_ENQUIRY',
        entityId: id,
        actionType: 'CERTIFICATION_ENQUIRY_CREATED',
        summaryText: `Farmer enquiry ${referralRef} created for ${String(org.organisation_name)}`,
        payload: {
          organisationId: orgId,
          referralReference: referralRef,
          preferredScheme,
        },
      });

      const r = ins.rows[0];
      return {
        id: String(r.id),
        organisationId: String(r.organisation_id),
        organisationName: String(org.organisation_name),
        farmId: (r.farm_id as string | null) ?? null,
        certificationApplicationId:
          (r.certification_application_id as string | null) ?? null,
        referralReference: String(r.referral_reference),
        preferredScheme: r.preferred_scheme as CertificationPathwaySelection,
        enquiryMessage: String(r.enquiry_message),
        enquiryStatus: r.enquiry_status as
          | 'SUBMITTED'
          | 'ACKNOWLEDGED'
          | 'IN_PROGRESS'
          | 'CLOSED',
        responseNotes: (r.response_notes as string | null) ?? null,
        createdAt: toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
      };
    });
  }

  // ============================================================================
  // 3. FARMER GROUPS & FPO CONNECTIVITY
  // ============================================================================
  public async listFarmerGroups(
    actor: RequestActorContext,
    filters?: {
      readonly state?: string;
      readonly district?: string;
      readonly onlyMine?: boolean;
    }
  ): Promise<readonly FarmerGroupProfileDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      return this.listFarmerGroupsTx(tx, actor.tenantId, filters);
    });
  }

  public async createFarmerGroup(
    actor: RequestActorContext,
    dto: CreateFarmerGroupRequestDto
  ): Promise<FarmerGroupProfileDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const groupName = dto.groupName?.trim();
      if (!groupName || groupName.length < 3) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_GROUP_NAME_REQUIRED',
          title: 'Group Name Required',
          farmerFriendlyDetail: 'Please enter a clear name for your farmer group or FPO.',
        });
      }
      if (!VALID_GROUP_TYPES.has(dto.groupType)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_GROUP_TYPE',
          title: 'Invalid Group Type',
          farmerFriendlyDetail: 'Choose PGS Local Group, FPO, Organic Cluster, or Cooperative.',
        });
      }
      const stateName = dto.stateName?.trim();
      const districtName = dto.districtName?.trim();
      if (!stateName || !districtName) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_GROUP_LOCATION_REQUIRED',
          title: 'State & District Required',
          farmerFriendlyDetail:
            'Please provide State and District so nearby farmers can discover the group.',
        });
      }

      const id = generateUuidV7();
      const groupCode = `GRP-${id.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId('KRS', stateName, 'GRP', id);
      const schemes =
        dto.supportedSchemes && dto.supportedSchemes.length > 0
          ? dto.supportedSchemes.filter((s) => s === 'PGS_INDIA' || s === 'NPOP')
          : ['PGS_INDIA'];
      const targetMembers = Math.min(
        Math.max(Math.round(dto.targetMemberCount ?? 10), 1),
        10000
      );

      await tx.query(
        `INSERT INTO public.farmer_group_profiles (
           id, group_code, public_display_id, group_name, group_type,
           owner_tenant_id, leader_user_id, leader_display_name,
           state_name, district_name, taluka_name, village_name,
           supported_schemes_json, crops_focus_json, target_member_count,
           description, external_registration_status, group_status, accepting_members
         ) VALUES (
           $1::UUID, $2, $3, $4, $5,
           $6::UUID, $7::UUID, $8,
           $9, $10, $11, $12,
           $13::JSONB, $14::JSONB, $15,
           $16, 'NOT_EXTERNALLY_VERIFIED', 'FORMING', $17
         )`,
        [
          id,
          groupCode,
          publicDisplayId,
          groupName.slice(0, 200),
          dto.groupType,
          actor.tenantId,
          info.userId,
          info.displayName,
          stateName.slice(0, 100),
          districtName.slice(0, 100),
          dto.talukaName?.trim().slice(0, 100) || null,
          dto.villageName?.trim().slice(0, 120) || null,
          JSON.stringify(schemes),
          JSON.stringify((dto.cropsFocus ?? []).map((c) => c.trim()).filter(Boolean)),
          targetMembers,
          dto.description?.trim().slice(0, 1200) || null,
          dto.acceptingMembers ?? true,
        ]
      );

      const leaderRole: FarmerGroupMemberRole =
        dto.groupType === 'FPO' ? 'FPO_ADMINISTRATOR' : 'FARMER_GROUP_LEADER';
      await tx.query(
        `INSERT INTO public.farmer_group_memberships (
           id, farmer_group_id, group_owner_tenant_id, member_tenant_id,
           member_user_id, member_display_name, member_phone_e164,
           member_role, membership_status, decided_by_user_id, decided_at
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $3::UUID,
           $4::UUID, $5, $6,
           $7, 'APPROVED', $4::UUID, clock_timestamp()
         )`,
        [
          generateUuidV7(),
          id,
          actor.tenantId,
          info.userId,
          info.displayName,
          info.phoneE164,
          leaderRole,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'FARMER_GROUP_PROFILE',
        entityId: id,
        actionType: 'FARMER_GROUP_CREATED',
        summaryText: `Farmer group ${groupName} (${groupCode}) created in KrishiSetu (not externally registered)`,
        payload: {
          groupCode,
          groupType: dto.groupType,
          stateName,
          districtName,
          externalRegistrationStatus: 'NOT_EXTERNALLY_VERIFIED',
        },
      });

      const list = await this.listFarmerGroupsTx(tx, actor.tenantId, {});
      const created = list.find((g) => g.id === id);
      if (!created) {
        throwFarmerDomainError({
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: 'ERR_GROUP_CREATE_FAILED',
          title: 'Could Not Load Created Group',
          farmerFriendlyDetail: 'Please refresh and try again.',
        });
      }
      return created;
    });
  }

  public async requestGroupMembership(
    actor: RequestActorContext,
    groupId: string,
    dto: RequestGroupMembershipDto
  ): Promise<FarmerGroupMembershipDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const cleanGroupId = this.assertUuid(groupId, 'farmer group');
      const grpRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_profiles WHERE id = $1::UUID LIMIT 1`,
        [cleanGroupId]
      );
      const grp = grpRes.rows[0];
      if (!grp || grp.group_status === 'CLOSED' || grp.group_status === 'SUSPENDED') {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARMER_GROUP_NOT_FOUND',
          title: 'Farmer Group Not Available',
          farmerFriendlyDetail: 'This farmer group is not currently accepting requests.',
        });
      }

      const validFarmIds: string[] = [];
      for (const fId of dto.linkedFarmIds ?? []) {
        const cleanF = this.assertUuid(fId, 'farm');
        await this.assertFarmOwnershipTx(tx, actor.tenantId, cleanF);
        validFarmIds.push(cleanF);
      }
      const validPlotIds: string[] = [];
      for (const pId of dto.linkedPlotIds ?? []) {
        const cleanP = this.assertUuid(pId, 'plot');
        const pRes = await tx.query<QueryResultRow>(
          `SELECT id FROM public.plots WHERE id = $1::UUID AND tenant_id = $2::UUID AND archived_at IS NULL`,
          [cleanP, actor.tenantId]
        );
        if (!pRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_PLOT_OWNERSHIP_REQUIRED',
            title: 'Plot Not Found',
            farmerFriendlyDetail: 'You can only link your own registered plots.',
          });
        }
        validPlotIds.push(cleanP);
      }

      const memId = generateUuidV7();
      const upsert = await tx.query<QueryResultRow>(
        `INSERT INTO public.farmer_group_memberships (
           id, farmer_group_id, group_owner_tenant_id, member_tenant_id,
           member_user_id, member_display_name, member_phone_e164,
           member_role, membership_status, linked_farm_ids_json, linked_plot_ids_json,
           request_note
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5::UUID, $6, $7,
           'FARMER', 'REQUESTED', $8::JSONB, $9::JSONB, $10
         )
         ON CONFLICT (farmer_group_id, member_tenant_id) DO UPDATE SET
           linked_farm_ids_json = EXCLUDED.linked_farm_ids_json,
           linked_plot_ids_json = EXCLUDED.linked_plot_ids_json,
           request_note = EXCLUDED.request_note,
           membership_status = CASE
             WHEN public.farmer_group_memberships.membership_status IN ('REJECTED', 'WITHDRAWN') THEN 'REQUESTED'
             ELSE public.farmer_group_memberships.membership_status
           END,
           updated_at = clock_timestamp()
         RETURNING *`,
        [
          memId,
          cleanGroupId,
          String(grp.owner_tenant_id),
          actor.tenantId,
          info.userId,
          info.displayName,
          info.phoneE164,
          JSON.stringify(validFarmIds),
          JSON.stringify(validPlotIds),
          dto.requestNote?.trim().slice(0, 600) || null,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: String(upsert.rows[0].id),
        actionType: 'FARMER_GROUP_MEMBERSHIP_REQUESTED',
        summaryText: `Membership requested for group ${String(grp.group_name)}`,
        payload: {
          farmerGroupId: cleanGroupId,
          linkedFarmCount: validFarmIds.length,
          linkedPlotCount: validPlotIds.length,
        },
      });

      return this.mapGroupMembershipRow(upsert.rows[0]);
    });
  }

  public async listGroupMembers(
    actor: RequestActorContext,
    groupId: string
  ): Promise<readonly FarmerGroupMembershipDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const cleanGroupId = this.assertUuid(groupId, 'farmer group');
      const grpRes = await tx.query<QueryResultRow>(
        `SELECT id, owner_tenant_id FROM public.farmer_group_profiles WHERE id = $1::UUID LIMIT 1`,
        [cleanGroupId]
      );
      const grp = grpRes.rows[0];
      if (!grp) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARMER_GROUP_NOT_FOUND',
          title: 'Farmer Group Not Found',
          farmerFriendlyDetail: 'Farmer group was not found.',
        });
      }

      // Strict group member isolation: only group owner/leader can view all member rows;
      // individual members can only see their own membership row (enforced both by RLS and here!).
      // Non-members are explicitly rejected with 403.
      const rows = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_memberships
         WHERE farmer_group_id = $1::UUID
           AND (group_owner_tenant_id = $2::UUID OR member_tenant_id = $2::UUID)
         ORDER BY created_at ASC`,
        [cleanGroupId, actor.tenantId]
      );
      if (
        rows.rows.length === 0 &&
        String(grp.owner_tenant_id) !== actor.tenantId
      ) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_GROUP_MEMBERSHIP_REQUIRED',
          title: 'Group Membership Required',
          farmerFriendlyDetail:
            'You are not an authorised coordinator or member of this farmer group.',
        });
      }
      return rows.rows.map((r) => this.mapGroupMembershipRow(r));
    });
  }

  public async decideGroupMembership(
    actor: RequestActorContext,
    groupId: string,
    membershipId: string,
    dto: DecideGroupMembershipDto
  ): Promise<FarmerGroupMembershipDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const cleanGroupId = this.assertUuid(groupId, 'farmer group');
      const cleanMemId = this.assertUuid(membershipId, 'membership');

      const grpRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.farmer_group_profiles WHERE id = $1::UUID LIMIT 1`,
        [cleanGroupId]
      );
      const grp = grpRes.rows[0];
      if (!grp || String(grp.owner_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_GROUP_LEADER_REQUIRED',
          title: 'Group Leader Access Required',
          farmerFriendlyDetail:
            'Only the farmer group leader or FPO administrator can approve or reject membership requests.',
        });
      }

      if (!['APPROVED', 'REJECTED', 'SUSPENDED'].includes(dto.decision)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_DECISION',
          title: 'Invalid Membership Decision',
          farmerFriendlyDetail: 'Decision must be APPROVED, REJECTED, or SUSPENDED.',
        });
      }

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.farmer_group_memberships
         SET membership_status = $1,
             member_role = COALESCE($2, member_role),
             member_certification_status = COALESCE($3, member_certification_status),
             decision_note = $4,
             decided_by_user_id = $5::UUID,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $6::UUID AND farmer_group_id = $7::UUID
         RETURNING *`,
        [
          dto.decision,
          dto.memberRole ?? null,
          dto.memberCertificationStatus ?? null,
          dto.decisionNote?.trim().slice(0, 600) || null,
          info.userId,
          cleanMemId,
          cleanGroupId,
        ]
      );
      const updated = upd.rows[0];
      if (!updated) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MEMBERSHIP_NOT_FOUND',
          title: 'Membership Request Not Found',
          farmerFriendlyDetail: 'The membership request was not found.',
        });
      }

      // Activate group once it has approved members
      if (dto.decision === 'APPROVED' && grp.group_status === 'FORMING') {
        await tx.query(
          `UPDATE public.farmer_group_profiles
           SET group_status = 'ACTIVE', updated_at = clock_timestamp()
           WHERE id = $1::UUID`,
          [cleanGroupId]
        );
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'FARMER_GROUP_MEMBERSHIP',
        entityId: cleanMemId,
        actionType: `FARMER_GROUP_MEMBERSHIP_${dto.decision}`,
        summaryText: `Group membership for ${String(updated.member_display_name)} marked ${dto.decision}`,
        payload: {
          farmerGroupId: cleanGroupId,
          memberTenantId: String(updated.member_tenant_id),
          decision: dto.decision,
        },
      });

      return this.mapGroupMembershipRow(updated);
    });
  }

  // ============================================================================
  // 4. ORGANIC CONVERSION PROFILE & FARM EVIDENCE REGISTER
  // ============================================================================
  public async upsertOrganicProfile(
    actor: RequestActorContext,
    dto: UpsertOrganicProfileRequestDto
  ): Promise<OrganicCertificationProfileDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const farmId = this.assertUuid(dto.farmId, 'farm');
      await this.assertFarmOwnershipTx(tx, actor.tenantId, farmId);

      const conversionStartDate = this.assertOptionalIsoDate(
        dto.conversionStartDate,
        'Conversion start date'
      );
      if (dto.voiceAssistedEntry && !dto.voiceConfirmedByFarmer) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_VOICE_REVIEW_CONFIRMATION_REQUIRED',
          title: 'Farmer Review Required',
          farmerFriendlyDetail:
            'Please review and confirm your voice-entered text before saving.',
        });
      }

      const id = generateUuidV7();
      const pathway: CertificationPathwaySelection =
        dto.selectedPathway === 'PGS_INDIA' || dto.selectedPathway === 'NPOP'
          ? dto.selectedPathway
          : 'UNDECIDED';
      const appMode: CertificationApplicationMode =
        dto.applicationMode === 'GROUP_FPO' ? 'GROUP_FPO' : 'INDIVIDUAL';
      const conversionMonths = Math.min(
        Math.max(Math.round(dto.conversionPeriodMonths ?? 36), 0),
        120
      );

      await tx.query(
        `INSERT INTO public.organic_certification_profiles (
           id, tenant_id, farm_id, selected_pathway, application_mode,
           conversion_start_date, conversion_period_months,
           previous_land_use_declaration, previous_chemical_input_usage,
           historical_farming_practices, previous_crop_history,
           water_source_and_buffer_notes, organic_practices_declared,
           voice_assisted_entry, voice_confirmed_by_farmer, created_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4, $5,
           $6::DATE, $7,
           $8, $9, $10, $11, $12, $13, $14, $15, $16::UUID
         )
         ON CONFLICT (tenant_id, farm_id) DO UPDATE SET
           selected_pathway = EXCLUDED.selected_pathway,
           application_mode = EXCLUDED.application_mode,
           conversion_start_date = EXCLUDED.conversion_start_date,
           conversion_period_months = EXCLUDED.conversion_period_months,
           previous_land_use_declaration = EXCLUDED.previous_land_use_declaration,
           previous_chemical_input_usage = EXCLUDED.previous_chemical_input_usage,
           historical_farming_practices = EXCLUDED.historical_farming_practices,
           previous_crop_history = EXCLUDED.previous_crop_history,
           water_source_and_buffer_notes = EXCLUDED.water_source_and_buffer_notes,
           organic_practices_declared = EXCLUDED.organic_practices_declared,
           voice_assisted_entry = EXCLUDED.voice_assisted_entry,
           voice_confirmed_by_farmer = EXCLUDED.voice_confirmed_by_farmer,
           updated_at = clock_timestamp()`,
        [
          id,
          actor.tenantId,
          farmId,
          pathway,
          appMode,
          conversionStartDate,
          conversionMonths,
          dto.previousLandUseDeclaration?.trim().slice(0, 1500) || null,
          dto.previousChemicalInputUsage?.trim().slice(0, 1500) || null,
          dto.historicalFarmingPractices?.trim().slice(0, 1500) || null,
          dto.previousCropHistory?.trim().slice(0, 1500) || null,
          dto.waterSourceAndBufferNotes?.trim().slice(0, 1500) || null,
          Boolean(dto.organicPracticesDeclared),
          Boolean(dto.voiceAssistedEntry),
          Boolean(dto.voiceConfirmedByFarmer),
          info.userId,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'ORGANIC_CERTIFICATION_PROFILE',
        entityId: farmId,
        actionType: 'ORGANIC_PROFILE_SAVED',
        summaryText: `Organic conversion history saved for farm (${pathway})`,
        payload: {
          farmId,
          selectedPathway: pathway,
          conversionStartDate,
          organicPracticesDeclared: Boolean(dto.organicPracticesDeclared),
        },
      });

      const profiles = await this.listProfilesTx(tx, actor.tenantId);
      const saved = profiles.find((p) => p.farmId === farmId);
      if (!saved) {
        throwFarmerDomainError({
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: 'ERR_PROFILE_SAVE_FAILED',
          title: 'Could Not Load Profile',
          farmerFriendlyDetail: 'Please try again.',
        });
      }
      return saved;
    });
  }

  public async getFarmEvidenceRegister(
    actor: RequestActorContext,
    farmId?: string
  ): Promise<FarmEvidenceRegisterSummaryDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const cleanFarmId = farmId ? this.assertUuid(farmId, 'farm') : null;
      return this.buildFarmEvidenceRegisterTx(tx, actor.tenantId, cleanFarmId);
    });
  }

  // ============================================================================
  // 5. ORGANIC AGRICULTURAL INPUT REGISTER (WITH VOICE & OFFLINE IDEMPOTENCY)
  // ============================================================================
  public async listOrganicInputs(
    actor: RequestActorContext,
    farmId?: string
  ): Promise<readonly OrganicInputApplicationDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const cleanFarmId = farmId ? this.assertUuid(farmId, 'farm') : null;
      return this.listOrganicInputsTx(tx, actor.tenantId, cleanFarmId);
    });
  }

  public async createOrganicInput(
    actor: RequestActorContext,
    dto: CreateOrganicInputApplicationRequestDto
  ): Promise<OrganicInputApplicationDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const farmId = this.assertUuid(dto.farmId, 'farm');
      await this.assertFarmOwnershipTx(tx, actor.tenantId, farmId);

      if (!VALID_INPUT_CATEGORIES.has(dto.inputCategory)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_INPUT_CATEGORY',
          title: 'Invalid Input Category',
          farmerFriendlyDetail: 'Choose a valid organic input category.',
        });
      }
      if (!VALID_INPUT_UNITS.has(dto.unit)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_INPUT_UNIT',
          title: 'Invalid Quantity Unit',
          farmerFriendlyDetail: 'Choose a valid quantity unit (kg, litre, quintal, etc.).',
        });
      }
      const productName = dto.productName?.trim();
      if (!productName || productName.length < 2) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_PRODUCT_NAME_REQUIRED',
          title: 'Input / Product Name Required',
          farmerFriendlyDetail: 'Please enter the input name (e.g., Vermicompost, Jeevamrut, Neem Oil).',
        });
      }
      const applicationDate = this.assertOptionalIsoDate(
        dto.applicationDate,
        'Application date'
      );
      if (!applicationDate) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_APPLICATION_DATE_REQUIRED',
          title: 'Application Date Required',
          farmerFriendlyDetail: 'Please provide the date this input was applied.',
        });
      }
      if (
        typeof dto.quantity !== 'number' ||
        !Number.isFinite(dto.quantity) ||
        dto.quantity <= 0
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_QUANTITY',
          title: 'Invalid Quantity',
          farmerFriendlyDetail: 'Quantity must be greater than 0.',
        });
      }
      if (dto.voiceAssistedEntry && !dto.voiceConfirmedByFarmer) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_VOICE_REVIEW_CONFIRMATION_REQUIRED',
          title: 'Farmer Review Required',
          farmerFriendlyDetail:
            'Please review and confirm your voice-captured input details before saving.',
        });
      }

      const landParcelId = dto.landParcelId
        ? this.assertUuid(dto.landParcelId, 'land parcel')
        : null;
      const plotId = dto.plotId ? this.assertUuid(dto.plotId, 'plot') : null;
      const cropCycleId = dto.cropCycleId
        ? this.assertUuid(dto.cropCycleId, 'crop cycle')
        : null;
      const receiptDocumentId = dto.receiptDocumentId
        ? this.assertUuid(dto.receiptDocumentId, 'receipt document')
        : null;

      const clientInputId =
        dto.clientInputId?.trim().slice(0, 120) || `inp-${generateUuidV7()}`;

      const existing = await tx.query<QueryResultRow>(
        `SELECT id FROM public.organic_input_applications
         WHERE tenant_id = $1::UUID AND client_input_id = $2
         LIMIT 1`,
        [actor.tenantId, clientInputId]
      );
      if (existing.rows[0]) {
        const list = await this.listOrganicInputsTx(tx, actor.tenantId, farmId);
        const found = list.find((i) => i.id === String(existing.rows[0].id));
        if (found) return found;
      }

      const id = generateUuidV7();
      await tx.query(
        `INSERT INTO public.organic_input_applications (
           id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id,
           client_input_id, input_category, product_name, manufacturer_name,
           batch_number, application_date, quantity, unit, application_method,
           is_organic_compliant_declared, receipt_document_id, notes,
           voice_assisted_entry, voice_confirmed_by_farmer, recorded_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, $8, $9, $10,
           $11, $12::DATE, $13, $14, $15,
           $16, $17::UUID, $18,
           $19, $20, $21::UUID
         )`,
        [
          id,
          actor.tenantId,
          farmId,
          landParcelId,
          plotId,
          cropCycleId,
          clientInputId,
          dto.inputCategory,
          productName.slice(0, 200),
          dto.manufacturerName?.trim().slice(0, 180) || null,
          dto.batchNumber?.trim().slice(0, 100) || null,
          applicationDate,
          Math.round(dto.quantity * 1000) / 1000,
          dto.unit,
          dto.applicationMethod?.trim().slice(0, 120) || 'Soil / Foliar Application',
          dto.isOrganicCompliantDeclared ?? true,
          receiptDocumentId,
          dto.notes?.trim().slice(0, 1200) || null,
          Boolean(dto.voiceAssistedEntry),
          Boolean(dto.voiceConfirmedByFarmer),
          info.userId,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'ORGANIC_INPUT_APPLICATION',
        entityId: id,
        actionType: 'ORGANIC_INPUT_RECORDED',
        summaryText: `Organic input ${productName} (${dto.quantity} ${dto.unit}) recorded on ${applicationDate}`,
        payload: {
          farmId,
          inputCategory: dto.inputCategory,
          productName,
          applicationDate,
          quantity: dto.quantity,
          unit: dto.unit,
        },
      });

      const list = await this.listOrganicInputsTx(tx, actor.tenantId, farmId);
      const saved = list.find((i) => i.id === id);
      if (!saved) {
        throwFarmerDomainError({
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: 'ERR_INPUT_SAVE_FAILED',
          title: 'Could Not Load Input Record',
          farmerFriendlyDetail: 'Please refresh and try again.',
        });
      }
      return saved;
    });
  }

  // ============================================================================
  // 6. CERTIFICATION APPLICATIONS & STRICT 15-STATE LIFECYCLE
  // ============================================================================
  public async listApplications(
    actor: RequestActorContext,
    adminAll = false
  ): Promise<readonly CertificationApplicationDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (adminAll && info.isCertificationAdmin) {
        const res = await tx.query<QueryResultRow>(
          `SELECT public.app_gc14_admin_list_applications(NULL, 200) AS rows_json`
        );
        const arr = Array.isArray(res.rows[0]?.rows_json)
          ? (res.rows[0].rows_json as QueryResultRow[])
          : [];
        return arr.map((r) => this.mapApplicationRow(r, [], [], null, null));
      }
      return this.listApplicationsTx(tx, actor.tenantId);
    });
  }

  public async createApplication(
    actor: RequestActorContext,
    dto: CreateCertificationApplicationRequestDto
  ): Promise<CertificationApplicationDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (dto.certificationScheme !== 'PGS_INDIA' && dto.certificationScheme !== 'NPOP') {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_CERTIFICATION_SCHEME',
          title: 'Choose PGS-India or NPOP',
          farmerFriendlyDetail: 'Select either PGS-India or NPOP certification pathway.',
        });
      }
      if (dto.applicationMode !== 'INDIVIDUAL' && dto.applicationMode !== 'GROUP_FPO') {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_APPLICATION_MODE',
          title: 'Invalid Application Mode',
          farmerFriendlyDetail: 'Choose Individual Farmer or Farmer Group / FPO.',
        });
      }
      if (!Array.isArray(dto.farmCoverage) || dto.farmCoverage.length === 0) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_FARM_COVERAGE_REQUIRED',
          title: 'Select Farm & Crop Coverage',
          farmerFriendlyDetail:
            'Link at least one registered farm and crop to your certification application.',
        });
      }

      const clientApplicationId =
        dto.clientApplicationId?.trim().slice(0, 120) ||
        `certapp-${generateUuidV7()}`;

      const existing = await tx.query<QueryResultRow>(
        `SELECT id FROM public.certification_applications
         WHERE tenant_id = $1::UUID AND client_application_id = $2
         LIMIT 1`,
        [actor.tenantId, clientApplicationId]
      );
      if (existing.rows[0]) {
        const found = await this.getApplicationByIdTx(
          tx,
          actor.tenantId,
          String(existing.rows[0].id)
        );
        if (found) return found;
      }

      const farmerGroupId = dto.farmerGroupId
        ? this.assertUuid(dto.farmerGroupId, 'farmer group')
        : null;
      const organisationId = dto.organisationId
        ? this.assertUuid(dto.organisationId, 'organisation')
        : null;

      if (organisationId) {
        const orgRes = await tx.query<QueryResultRow>(
          `SELECT id FROM public.certification_organisations
           WHERE id = $1::UUID AND verification_status = 'VERIFIED' AND is_active = TRUE`,
          [organisationId]
        );
        if (!orgRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_ORGANISATION_NOT_VERIFIED',
            title: 'Organisation Not Verified',
            farmerFriendlyDetail:
              'Please select a verified certification organisation or regional council.',
          });
        }
      }

      // Validate every linked farm/parcel/plot belongs to the farmer's tenant (zero duplication!)
      const validatedCoverage: Array<{
        farmId: string;
        landParcelId: string | null;
        plotId: string | null;
        cropCycleId: string | null;
        coveredCropName: string;
        coveredAreaHectares: number;
        conversionStage: FarmConversionStage;
        notes: string | null;
      }> = [];

      for (const cov of dto.farmCoverage) {
        const fId = this.assertUuid(cov.farmId, 'farm');
        await this.assertFarmOwnershipTx(tx, actor.tenantId, fId);
        const lpId = cov.landParcelId
          ? this.assertUuid(cov.landParcelId, 'land parcel')
          : null;
        if (lpId) {
          const lpRes = await tx.query<QueryResultRow>(
            `SELECT id FROM public.land_parcels WHERE id = $1::UUID AND tenant_id = $2::UUID AND farm_id = $3::UUID AND archived_at IS NULL`,
            [lpId, actor.tenantId, fId]
          );
          if (!lpRes.rows[0]) {
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: 'ERR_PARCEL_NOT_IN_FARM',
              title: 'Invalid Land Parcel',
              farmerFriendlyDetail: 'Selected land parcel does not belong to the chosen farm.',
            });
          }
        }
        const pId = cov.plotId ? this.assertUuid(cov.plotId, 'plot') : null;
        const ccId = cov.cropCycleId
          ? this.assertUuid(cov.cropCycleId, 'crop cycle')
          : null;
        const cropName = cov.coveredCropName?.trim();
        if (!cropName) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_COVERED_CROP_REQUIRED',
            title: 'Crop Name Required',
            farmerFriendlyDetail: 'Specify the crop name covered under this application.',
          });
        }
        if (
          typeof cov.coveredAreaHectares !== 'number' ||
          !Number.isFinite(cov.coveredAreaHectares) ||
          cov.coveredAreaHectares <= 0
        ) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_COVERED_AREA',
            title: 'Invalid Area',
            farmerFriendlyDetail: 'Covered area in hectares must be greater than 0.',
          });
        }
        const stage: FarmConversionStage =
          cov.conversionStage && VALID_CONVERSION_STAGES.has(cov.conversionStage)
            ? cov.conversionStage
            : 'YEAR_1_CONVERSION';

        validatedCoverage.push({
          farmId: fId,
          landParcelId: lpId,
          plotId: pId,
          cropCycleId: ccId,
          coveredCropName: cropName.slice(0, 120),
          coveredAreaHectares: Math.round(cov.coveredAreaHectares * 10000) / 10000,
          conversionStage: stage,
          notes: cov.notes?.trim().slice(0, 500) || null,
        });
      }

      const id = generateUuidV7();
      const appRef = `CERT-${id.replace(/-/g, '').slice(-8).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        'KRS',
        dto.certificationScheme === 'PGS_INDIA' ? 'PGS' : 'NPOP',
        'CRT',
        id
      );

      // Initial status is APPLICATION_DRAFT (or GROUP_FORMATION if PGS group without group selected yet)
      const initialStatus: CertificationApplicationStatus =
        dto.applicationMode === 'GROUP_FPO' && !farmerGroupId
          ? 'GROUP_FORMATION'
          : 'APPLICATION_DRAFT';

      const scopeCrops = Array.from(
        new Set(validatedCoverage.map((c) => c.coveredCropName))
      );

      await tx.query(
        `INSERT INTO public.certification_applications (
           id, tenant_id, application_reference, public_display_id, client_application_id,
           certification_scheme, application_mode, farmer_group_id, organisation_id,
           applicant_display_name, application_status, external_submission_confirmed,
           organic_system_plan_json, document_checklist_json, status_notes,
           certificate_scope_crops_json, created_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3, $4, $5,
           $6, $7, $8::UUID, $9::UUID,
           $10, $11, FALSE,
           $12::JSONB, $13::JSONB, $14,
           $15::JSONB, $16::UUID
         )`,
        [
          id,
          actor.tenantId,
          appRef,
          publicDisplayId,
          clientApplicationId,
          dto.certificationScheme,
          dto.applicationMode,
          farmerGroupId,
          organisationId,
          info.displayName,
          initialStatus,
          JSON.stringify(dto.organicSystemPlan ?? {}),
          JSON.stringify(dto.documentChecklist ?? {}),
          dto.statusNotes?.trim().slice(0, 1000) || null,
          JSON.stringify(scopeCrops),
          info.userId,
        ]
      );

      for (const cov of validatedCoverage) {
        await tx.query(
          `INSERT INTO public.certification_farm_coverage (
             id, tenant_id, certification_application_id,
             farm_id, land_parcel_id, plot_id, crop_cycle_id,
             covered_crop_name, covered_area_hectares, conversion_stage, notes
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID,
             $4::UUID, $5::UUID, $6::UUID, $7::UUID,
             $8, $9, $10, $11
           )`,
          [
            generateUuidV7(),
            actor.tenantId,
            id,
            cov.farmId,
            cov.landParcelId,
            cov.plotId,
            cov.cropCycleId,
            cov.coveredCropName,
            cov.coveredAreaHectares,
            cov.conversionStage,
            cov.notes,
          ]
        );
      }

      await tx.query(
        `INSERT INTO public.certification_application_status_history (
           id, application_id, tenant_id, from_status, to_status,
           actor_user_id, actor_role, actor_display_name, reason_note
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, NULL, $4,
           $5::UUID, 'FARMER', $6, $7
         )`,
        [
          generateUuidV7(),
          id,
          actor.tenantId,
          initialStatus,
          info.userId,
          info.displayName,
          'Certification preparation draft created in KrishiSetu (not yet submitted to external authority).',
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_APPLICATION',
        entityId: id,
        actionType: 'CERTIFICATION_APPLICATION_CREATED',
        summaryText: `${dto.certificationScheme} application draft ${appRef} created covering ${validatedCoverage.length} farm/crop entries`,
        payload: {
          applicationReference: appRef,
          certificationScheme: dto.certificationScheme,
          applicationMode: dto.applicationMode,
          initialStatus,
          coverageCount: validatedCoverage.length,
        },
      });

      const created = await this.getApplicationByIdTx(tx, actor.tenantId, id);
      if (!created) {
        throwFarmerDomainError({
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: 'ERR_APPLICATION_LOAD_FAILED',
          title: 'Could Not Load Application',
          farmerFriendlyDetail: 'Please refresh and try again.',
        });
      }
      return created;
    });
  }

  public async transitionApplicationStatus(
    actor: RequestActorContext,
    applicationId: string,
    dto: TransitionCertificationApplicationRequestDto
  ): Promise<CertificationApplicationDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const cleanAppId = this.assertUuid(applicationId, 'certification application');
      const targetStatus = dto.targetStatus;

      // Load application: tenant-owned OR cross-tenant via admin SECURITY DEFINER helper
      let appRow: QueryResultRow | null = null;
      const ownRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.certification_applications WHERE id = $1::UUID LIMIT 1`,
        [cleanAppId]
      );
      if (ownRes.rows[0]) {
        appRow = ownRes.rows[0];
      } else if (info.isCertificationAdmin) {
        const adminRes = await tx.query<QueryResultRow>(
          `SELECT public.app_gc14_admin_get_application($1::UUID) AS row_json`,
          [cleanAppId]
        );
        if (adminRes.rows[0]?.row_json) {
          appRow = adminRes.rows[0].row_json as QueryResultRow;
        }
      }

      if (!appRow) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CERTIFICATION_APPLICATION_NOT_FOUND',
          title: 'Application Not Found',
          farmerFriendlyDetail: 'The requested certification application was not found.',
        });
      }

      const currentStatus =
        appRow.application_status as CertificationApplicationStatus;
      const appTenantId = String(appRow.tenant_id);

      // 1. STRICT ROLE GUARD: Farmers MUST NEVER self-set APPROVED / CERTIFIED / SUSPENDED / REJECTED
      if (
        AUTHORITY_ONLY_TARGET_STATUSES.has(targetStatus) &&
        !info.isCertificationAdmin
      ) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CERTIFICATION_AUTHORITY_REQUIRED',
          title: 'Authorised Verification Required',
          farmerFriendlyDetail:
            'Farmers cannot self-certify organic status. Only verified certification authorities or authorised coordinators may record approved, certified, suspended, or rejected decisions.',
        });
      }

      // 2. STRICT STATE MACHINE CHECK
      const allowedNext = ALLOWED_APPLICATION_TRANSITIONS[currentStatus] ?? [];
      if (!allowedNext.includes(targetStatus)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_CERTIFICATION_TRANSITION',
          title: 'Invalid Application Status Change',
          farmerFriendlyDetail: `Cannot move certification application directly from ${currentStatus} to ${targetStatus}.`,
        });
      }

      // 3. EXTERNAL SUBMISSION CONFIRMATION GUARD (never claim submitted unless explicitly confirmed!)
      if (targetStatus === 'APPLICATION_SUBMITTED') {
        const portalName = dto.externalPortalName?.trim();
        if (!dto.externalSubmissionConfirmed || !portalName) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_EXTERNAL_SUBMISSION_NOT_CONFIRMED',
            title: 'External Submission Confirmation Required',
            farmerFriendlyDetail:
              'KrishiSetu does not submit directly to government portals. Confirm that you submitted externally and provide the portal or agency name.',
          });
        }
      }

      // 4. CERTIFICATE METADATA GUARD ON CERTIFIED
      let certValidFrom: string | null = null;
      let certValidUntil: string | null = null;
      let certIssuedAt: string | null = null;
      let certNumber: string | null = null;
      let issuingAuthority: string | null = null;
      let certScopeCrops: string[] | null = null;

      if (targetStatus === 'CERTIFIED') {
        certNumber =
          dto.certificateNumber?.trim() ||
          (appRow.certificate_number as string | null);
        issuingAuthority =
          dto.issuingAuthorityName?.trim() ||
          (appRow.issuing_authority_name as string | null);
        certValidFrom =
          this.assertOptionalIsoDate(dto.certificateValidFrom, 'Valid from date') ??
          toIsoDate(appRow.certificate_valid_from as string | Date | null);
        certValidUntil =
          this.assertOptionalIsoDate(dto.certificateValidUntil, 'Valid until date') ??
          toIsoDate(appRow.certificate_valid_until as string | Date | null);
        certIssuedAt =
          this.assertOptionalIsoDate(dto.certificateIssuedAt, 'Issued date') ??
          certValidFrom ??
          new Date().toISOString().slice(0, 10);
        const existingScope = parseStringArray(appRow.certificate_scope_crops_json);
        certScopeCrops =
          dto.certificateScopeCrops && dto.certificateScopeCrops.length > 0
            ? dto.certificateScopeCrops.map((c) => c.trim()).filter(Boolean)
            : existingScope;

        if (
          !certNumber ||
          !issuingAuthority ||
          !certValidFrom ||
          !certValidUntil ||
          certScopeCrops.length === 0
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_CERTIFICATE_METADATA_REQUIRED',
            title: 'Complete Certificate Details Required',
            farmerFriendlyDetail:
              'Recording CERTIFIED status requires verified certificate number, issuing authority name, valid-from date, valid-until date, and covered crop scope.',
          });
        }
        if (certValidUntil < certValidFrom) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_CERTIFICATE_VALIDITY',
            title: 'Invalid Certificate Validity Dates',
            farmerFriendlyDetail:
              'Certificate valid-until date must be on or after the valid-from date.',
          });
        }
      }

      const actorRole = info.isCertificationAdmin
        ? 'CERTIFICATION_ADMIN'
        : 'FARMER';
      const nowIso = new Date().toISOString();

      if (info.isCertificationAdmin && appTenantId !== actor.tenantId) {
        // Cross-tenant admin decision through audited SECURITY DEFINER function
        const updRes = await tx.query<QueryResultRow>(
          `SELECT public.app_gc14_admin_update_application(
             $1::UUID, $2, $3, $4, $5::JSONB, $6::DATE, $7::DATE, $8::DATE,
             $9, $10::UUID, $11, $12, $13
           ) AS row_json`,
          [
            cleanAppId,
            targetStatus,
            dto.reasonNote?.trim() || null,
            certNumber,
            certScopeCrops ? JSON.stringify(certScopeCrops) : null,
            certIssuedAt,
            certValidFrom,
            certValidUntil,
            issuingAuthority,
            info.userId,
            actorRole,
            dto.certificateVerificationNotes?.trim() || null,
            dto.suspensionOrRevocationReason?.trim() || dto.reasonNote?.trim() || null,
          ]
        );
        await tx.query(
          `SELECT public.app_gc14_admin_insert_status_history(
             $1::UUID, $2::UUID, $3::UUID, $4, $5, $6::UUID, $7, $8, $9, $10::JSONB
           )`,
          [
            generateUuidV7(),
            cleanAppId,
            appTenantId,
            currentStatus,
            targetStatus,
            info.userId,
            actorRole,
            info.displayName,
            dto.reasonNote?.trim() || null,
            JSON.stringify({
              certificateNumber: certNumber,
              issuingAuthorityName: issuingAuthority,
              suspensionOrRevocationReason: dto.suspensionOrRevocationReason ?? null,
            }),
          ]
        );

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'CERTIFICATION_APPLICATION',
          entityId: cleanAppId,
          actionType: `CERTIFICATION_STATUS_${targetStatus}`,
          summaryText: `Admin updated certification application ${String(appRow.application_reference)} from ${currentStatus} to ${targetStatus}`,
          payload: {
            targetTenantId: appTenantId,
            fromStatus: currentStatus,
            toStatus: targetStatus,
            certificateNumber: certNumber,
          },
        });

        const updatedRow = updRes.rows[0]?.row_json as QueryResultRow;
        return this.mapApplicationRow(updatedRow, [], [], null, null);
      }

      // Same-tenant update (either farmer draft->submitted or admin updating own-tenant test app)
      if (info.isCertificationAdmin && (AUTHORITY_ONLY_TARGET_STATUSES.has(targetStatus) || targetStatus === 'EXPIRED')) {
        await tx.query(
          `SELECT public.app_gc14_admin_update_application(
             $1::UUID, $2, $3, $4, $5::JSONB, $6::DATE, $7::DATE, $8::DATE,
             $9, $10::UUID, $11, $12, $13
           )`,
          [
            cleanAppId,
            targetStatus,
            dto.reasonNote?.trim() || null,
            certNumber,
            certScopeCrops ? JSON.stringify(certScopeCrops) : null,
            certIssuedAt,
            certValidFrom,
            certValidUntil,
            issuingAuthority,
            info.userId,
            actorRole,
            dto.certificateVerificationNotes?.trim() || null,
            dto.suspensionOrRevocationReason?.trim() || dto.reasonNote?.trim() || null,
          ]
        );
      } else {
        await tx.query(
          `UPDATE public.certification_applications
           SET application_status = $1::VARCHAR,
               status_notes = COALESCE($2, status_notes),
               organisation_id = COALESCE($3::UUID, organisation_id),
               external_submission_confirmed = CASE
                 WHEN $1::VARCHAR = 'APPLICATION_SUBMITTED' THEN TRUE
                 ELSE external_submission_confirmed
               END,
               external_submission_reference = CASE
                 WHEN $1::VARCHAR = 'APPLICATION_SUBMITTED' THEN COALESCE($4, external_submission_reference)
                 ELSE external_submission_reference
               END,
               external_portal_name = CASE
                 WHEN $1::VARCHAR = 'APPLICATION_SUBMITTED' THEN COALESCE($5, external_portal_name)
                 ELSE external_portal_name
               END,
               external_submitted_at = CASE
                 WHEN $1::VARCHAR = 'APPLICATION_SUBMITTED' THEN $6::TIMESTAMPTZ
                 ELSE external_submitted_at
               END,
               version = version + 1,
               updated_at = clock_timestamp()
           WHERE id = $7::UUID AND tenant_id = $8::UUID`,
          [
            targetStatus,
            dto.reasonNote?.trim() || null,
            dto.organisationId ? this.assertUuid(dto.organisationId, 'organisation') : null,
            dto.externalSubmissionReference?.trim().slice(0, 140) || null,
            dto.externalPortalName?.trim().slice(0, 180) || null,
            nowIso,
            cleanAppId,
            actor.tenantId,
          ]
        );
      }

      await tx.query(
        `INSERT INTO public.certification_application_status_history (
           id, application_id, tenant_id, from_status, to_status,
           actor_user_id, actor_role, actor_display_name, reason_note, metadata_json
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4, $5,
           $6::UUID, $7, $8, $9, $10::JSONB
         )`,
        [
          generateUuidV7(),
          cleanAppId,
          appTenantId,
          currentStatus,
          targetStatus,
          info.userId,
          actorRole,
          info.displayName,
          dto.reasonNote?.trim() || null,
          JSON.stringify({
            externalSubmissionConfirmed: Boolean(dto.externalSubmissionConfirmed),
            externalPortalName: dto.externalPortalName ?? null,
            certificateNumber: certNumber,
          }),
        ]
      );

      // Emit notification for key lifecycle transitions
      if (targetStatus === 'APPLICATION_SUBMITTED') {
        await this.insertNotification(tx, {
          recipientTenantId: appTenantId,
          recipientUserId: String(appRow.created_by_user_id),
          recipientRole: 'FARMER',
          notificationType: 'CERTIFICATION_APPLICATION_SUBMITTED',
          title: 'External Certification Submission Recorded',
          body: `Application ${String(appRow.application_reference)} is marked submitted to ${dto.externalPortalName ?? 'external portal'}. Keep your evidence ready for inspection.`,
          metadata: { applicationId: cleanAppId },
        });
      } else if (
        targetStatus === 'CERTIFIED' ||
        targetStatus === 'APPROVED' ||
        targetStatus === 'SUSPENDED' ||
        targetStatus === 'REJECTED' ||
        targetStatus === 'EXPIRED'
      ) {
        await this.insertNotification(tx, {
          recipientTenantId: appTenantId,
          recipientUserId: String(appRow.created_by_user_id),
          recipientRole: 'FARMER',
          notificationType: 'CERTIFICATION_DECISION_UPDATED',
          title: `Certification Status Updated: ${targetStatus}`,
          body: `Your application ${String(appRow.application_reference)} status changed to ${targetStatus}.`,
          metadata: { applicationId: cleanAppId, targetStatus },
        });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_APPLICATION',
        entityId: cleanAppId,
        actionType: `CERTIFICATION_STATUS_${targetStatus}`,
        summaryText: `Application ${String(appRow.application_reference)} transitioned ${currentStatus} -> ${targetStatus}`,
        payload: {
          fromStatus: currentStatus,
          toStatus: targetStatus,
          certificateNumber: certNumber,
        },
      });

      const reloaded = await this.getApplicationByIdTx(tx, actor.tenantId, cleanAppId);
      if (!reloaded) {
        throwFarmerDomainError({
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: 'ERR_APPLICATION_LOAD_FAILED',
          title: 'Could Not Load Updated Application',
          farmerFriendlyDetail: 'Please refresh and try again.',
        });
      }
      return reloaded;
    });
  }

  // ============================================================================
  // 7. PRIVATE AUTHENTICATED DOCUMENT VAULT (VERSION HISTORY + SHA-256 + BLOBS)
  // ============================================================================
  public async uploadDocument(
    actor: RequestActorContext,
    dto: UploadCertificationDocumentRequestDto
  ): Promise<CertificationDocumentDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      if (!VALID_DOCUMENT_CATEGORIES.has(dto.documentCategory)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_DOCUMENT_CATEGORY',
          title: 'Invalid Document Category',
          farmerFriendlyDetail: 'Choose a supported certification document category.',
        });
      }
      const title = dto.documentTitle?.trim();
      if (!title || title.length < 2) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_DOCUMENT_TITLE_REQUIRED',
          title: 'Document Title Required',
          farmerFriendlyDetail: 'Please enter a clear title for this document.',
        });
      }
      const normalizedMime = dto.mimeType?.trim().toLowerCase() ?? '';
      if (!ALLOWED_DOCUMENT_MIME_TYPES.has(normalizedMime)) {
        throwFarmerDomainError({
          status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          errorCode: 'ERR_UNSUPPORTED_DOCUMENT_TYPE',
          title: 'Unsupported File Format',
          farmerFriendlyDetail:
            'Allowed certification document formats: PDF, JPEG, PNG, WebP, TXT, or CSV.',
        });
      }

      const isSensitiveIdentity =
        Boolean(dto.isSensitiveIdentity) ||
        dto.documentCategory === 'FARMER_IDENTITY_CONSENTED';
      if (isSensitiveIdentity && !dto.consentGranted) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_IDENTITY_CONSENT_REQUIRED',
          title: 'Explicit Consent Required',
          farmerFriendlyDetail:
            'Identity documents (such as optional ID proofs) are never mandatory in KrishiSetu and require your explicit upload consent.',
        });
      }

      const rawBase64 = (dto.base64Content ?? '').replace(/^data:[^;]+;base64,/, '').trim();
      const contentBytes = Buffer.from(rawBase64, 'base64');
      if (contentBytes.length === 0) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_EMPTY_DOCUMENT',
          title: 'Empty File',
          farmerFriendlyDetail: 'The uploaded document file is empty.',
        });
      }
      if (contentBytes.length > MAX_CERT_DOCUMENT_BYTES) {
        throwFarmerDomainError({
          status: HttpStatus.PAYLOAD_TOO_LARGE,
          errorCode: 'ERR_DOCUMENT_TOO_LARGE',
          title: 'Document Too Large',
          farmerFriendlyDetail: 'Certification documents must be 15 MB or smaller.',
        });
      }

      const farmId = dto.farmId ? this.assertUuid(dto.farmId, 'farm') : null;
      if (farmId) {
        await this.assertFarmOwnershipTx(tx, actor.tenantId, farmId);
      }
      const appId = dto.certificationApplicationId
        ? this.assertUuid(dto.certificationApplicationId, 'certification application')
        : null;
      const groupId = dto.farmerGroupId
        ? this.assertUuid(dto.farmerGroupId, 'farmer group')
        : null;
      const expiryDate = this.assertOptionalIsoDate(
        dto.documentExpiryDate,
        'Document expiry date'
      );

      let versionNumber = 1;
      let previousDocId: string | null = null;
      if (dto.previousDocumentId) {
        previousDocId = this.assertUuid(dto.previousDocumentId, 'previous document');
        const prevRes = await tx.query<QueryResultRow>(
          `SELECT id, version_number FROM public.certification_documents
           WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
          [previousDocId, actor.tenantId]
        );
        if (!prevRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PREVIOUS_DOCUMENT_NOT_FOUND',
            title: 'Previous Document Version Not Found',
            farmerFriendlyDetail: 'The prior document version was not found in your account.',
          });
        }
        versionNumber = Number(prevRes.rows[0].version_number ?? 1) + 1;
        await tx.query(
          `UPDATE public.certification_documents
           SET is_latest_version = FALSE
           WHERE id = $1::UUID AND tenant_id = $2::UUID`,
          [previousDocId, actor.tenantId]
        );
      }

      const docId = generateUuidV7();
      const safeFileName = (dto.fileName || 'document.bin')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);
      const sha256Checksum = createHash('sha256').update(contentBytes).digest('hex');
      const objectKey = `organic-certification/${actor.tenantId}/${dto.documentCategory.toLowerCase()}/${docId}_v${versionNumber}_${safeFileName}`;

      const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
      const storageMeta = await storagePort.putObject({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        content: contentBytes,
        mimeType: normalizedMime,
        expectedSha256: sha256Checksum,
        idempotencyKey: `cert-doc-${docId}-${sha256Checksum}`,
        metadata: {
          documentId: docId,
          category: dto.documentCategory,
          versionNumber: String(versionNumber),
          uploadedByUserId: info.userId,
        },
      });

      // Mirror into durable Cloud SQL storage_object_blobs so restarts never lose documents
      await this.db.syncDiskObjectsIntoDatabaseBlobs();

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.certification_documents (
           id, tenant_id, certification_application_id, farm_id, farmer_group_id,
           document_category, document_title, version_number, previous_document_id, is_latest_version,
           storage_tenant_id, storage_object_key, scoped_object_key,
           file_name, mime_type, size_bytes, sha256_checksum,
           document_expiry_date, is_sensitive_identity, consent_granted, consent_recorded_at,
           notes, uploaded_by_user_id, uploaded_by_display_name
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           $6, $7, $8, $9::UUID, TRUE,
           $10::UUID, $11, $12,
           $13, $14, $15::BIGINT, $16,
           $17::DATE, $18, $19, $20::TIMESTAMPTZ,
           $21, $22::UUID, $23
         ) RETURNING *`,
        [
          docId,
          actor.tenantId,
          appId,
          farmId,
          groupId,
          dto.documentCategory,
          title.slice(0, 200),
          versionNumber,
          previousDocId,
          actor.tenantId,
          objectKey,
          storageMeta.scopedObjectKey,
          safeFileName,
          normalizedMime,
          contentBytes.length,
          sha256Checksum,
          expiryDate,
          isSensitiveIdentity,
          Boolean(dto.consentGranted),
          dto.consentGranted ? new Date().toISOString() : null,
          dto.notes?.trim().slice(0, 800) || null,
          info.userId,
          info.displayName,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_DOCUMENT',
        entityId: docId,
        actionType: 'CERTIFICATION_DOCUMENT_UPLOADED',
        summaryText: `Private document "${title}" (v${versionNumber}, ${dto.documentCategory}) uploaded`,
        payload: {
          documentCategory: dto.documentCategory,
          versionNumber,
          previousDocumentId: previousDocId,
          sizeBytes: contentBytes.length,
          sha256Checksum,
        },
      });

      return this.mapDocumentRow(ins.rows[0]);
    });
  }

  public async downloadDocument(
    actor: RequestActorContext,
    documentId: string
  ): Promise<{
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly fileName: string;
    readonly sha256Checksum: string;
  }> {
    const cleanDocId = this.assertUuid(documentId, 'document');
    const docRow = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      // Strict RLS + tenant_id check guarantees cross-tenant download is impossible
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.certification_documents
         WHERE id = $1::UUID AND tenant_id = $2::UUID
         LIMIT 1`,
        [cleanDocId, actor.tenantId]
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CERTIFICATION_DOCUMENT_NOT_FOUND',
          title: 'Document Not Found',
          farmerFriendlyDetail:
            'The requested certification document was not found or you do not have permission to access it.',
        });
      }
      return res.rows[0];
    });

    const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
    const storageTenantId = String(docRow.storage_tenant_id);
    const objectKey = String(docRow.storage_object_key);
    const scopedObjectKey = String(docRow.scoped_object_key);
    const expectedSha = String(docRow.sha256_checksum);

    let buffer: Buffer | null = null;
    try {
      const obj = await storagePort.getObject({
        tenantId: storageTenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
      });
      buffer = Buffer.from(obj.content);
    } catch {
      const recovered = await this.db.recoverObjectBinaryIfMissing(scopedObjectKey);
      if (recovered) {
        buffer = Buffer.from(recovered);
        try {
          await storagePort.putObject({
            tenantId: storageTenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey,
            content: buffer,
            mimeType: String(docRow.mime_type),
            expectedSha256: expectedSha,
            idempotencyKey: `recover-cert-doc-${cleanDocId}`,
          });
        } catch {
          // Non-fatal re-cache error
        }
      }
    }

    if (!buffer) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DOCUMENT_BINARY_UNAVAILABLE',
        title: 'Document Content Unavailable',
        farmerFriendlyDetail: 'The document binary could not be retrieved.',
      });
    }

    return {
      buffer,
      mimeType: String(docRow.mime_type),
      fileName: String(docRow.file_name),
      sha256Checksum: expectedSha,
    };
  }

  // ============================================================================
  // 8. INSPECTIONS & CORRECTIVE ACTIONS
  // ============================================================================
  public async createInspection(
    actor: RequestActorContext,
    dto: CreateCertificationInspectionRequestDto
  ): Promise<CertificationInspectionDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const appId = this.assertUuid(
        dto.certificationApplicationId,
        'certification application'
      );
      const appRes = await tx.query<QueryResultRow>(
        `SELECT id, application_reference, created_by_user_id FROM public.certification_applications
         WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
        [appId, actor.tenantId]
      );
      if (!appRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CERTIFICATION_APPLICATION_NOT_FOUND',
          title: 'Application Not Found',
          farmerFriendlyDetail: 'Certification application was not found.',
        });
      }
      if (!VALID_INSPECTION_TYPES.has(dto.inspectionType)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_INSPECTION_TYPE',
          title: 'Invalid Inspection Type',
          farmerFriendlyDetail: 'Choose a valid inspection type.',
        });
      }
      const scheduledDate = this.assertOptionalIsoDate(
        dto.scheduledDate,
        'Scheduled date'
      );
      if (!scheduledDate) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_SCHEDULED_DATE_REQUIRED',
          title: 'Scheduled Date Required',
          farmerFriendlyDetail: 'Please enter the inspection date.',
        });
      }
      const inspectorName = dto.inspectorName?.trim();
      if (!inspectorName) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INSPECTOR_NAME_REQUIRED',
          title: 'Inspector Name Required',
          farmerFriendlyDetail: 'Please enter the peer inspector or external inspector name.',
        });
      }

      const id = generateUuidV7();
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.certification_inspections (
           id, tenant_id, certification_application_id, farmer_group_id,
           inspection_type, scheduled_date, inspector_name, inspector_organisation,
           inspector_role, inspection_status, checklist_json, findings_summary,
           non_conformities_count, report_document_id, recorded_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, $6::DATE, $7, $8,
           $9, 'SCHEDULED', $10::JSONB, $11,
           $12, $13::UUID, $14::UUID
         ) RETURNING *`,
        [
          id,
          actor.tenantId,
          appId,
          dto.farmerGroupId ? this.assertUuid(dto.farmerGroupId, 'farmer group') : null,
          dto.inspectionType,
          scheduledDate,
          inspectorName.slice(0, 160),
          dto.inspectorOrganisation?.trim().slice(0, 200) || null,
          dto.inspectorRole?.trim().slice(0, 100) || null,
          JSON.stringify(dto.checklist ?? []),
          dto.findingsSummary?.trim().slice(0, 1500) || null,
          Math.max(0, Math.round(dto.nonConformitiesCount ?? 0)),
          dto.reportDocumentId
            ? this.assertUuid(dto.reportDocumentId, 'report document')
            : null,
          info.userId,
        ]
      );

      await this.insertNotification(tx, {
        recipientTenantId: actor.tenantId,
        recipientUserId: String(appRes.rows[0].created_by_user_id),
        recipientRole: 'FARMER',
        notificationType: 'CERTIFICATION_INSPECTION_SCHEDULED',
        title: 'Organic Inspection Scheduled',
        body: `Inspection (${dto.inspectionType}) for ${String(appRes.rows[0].application_reference)} is scheduled on ${scheduledDate} with ${inspectorName}.`,
        metadata: { applicationId: appId, inspectionId: id, scheduledDate },
      });

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_INSPECTION',
        entityId: id,
        actionType: 'CERTIFICATION_INSPECTION_CREATED',
        summaryText: `Inspection scheduled on ${scheduledDate} for application ${String(appRes.rows[0].application_reference)}`,
        payload: { applicationId: appId, inspectionType: dto.inspectionType, scheduledDate },
      });

      return this.mapInspectionRow(ins.rows[0]);
    });
  }

  public async updateInspection(
    actor: RequestActorContext,
    inspectionId: string,
    dto: UpdateCertificationInspectionRequestDto
  ): Promise<CertificationInspectionDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const cleanId = this.assertUuid(inspectionId, 'inspection');
      const status: CertificationInspectionStatus | null =
        dto.inspectionStatus &&
        ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(
          dto.inspectionStatus
        )
          ? dto.inspectionStatus
          : null;

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.certification_inspections
         SET inspection_status = COALESCE($1, inspection_status),
             completed_at = CASE WHEN $1 = 'COMPLETED' THEN clock_timestamp() ELSE completed_at END,
             findings_summary = COALESCE($2, findings_summary),
             non_conformities_count = COALESCE($3, non_conformities_count),
             checklist_json = COALESCE($4::JSONB, checklist_json),
             report_document_id = COALESCE($5::UUID, report_document_id),
             updated_at = clock_timestamp()
         WHERE id = $6::UUID AND tenant_id = $7::UUID
         RETURNING *`,
        [
          status,
          dto.findingsSummary !== undefined
            ? dto.findingsSummary?.trim().slice(0, 1500) || null
            : null,
          dto.nonConformitiesCount !== undefined
            ? Math.max(0, Math.round(dto.nonConformitiesCount))
            : null,
          dto.checklist !== undefined ? JSON.stringify(dto.checklist) : null,
          dto.reportDocumentId
            ? this.assertUuid(dto.reportDocumentId, 'report document')
            : null,
          cleanId,
          actor.tenantId,
        ]
      );
      if (!upd.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_INSPECTION_NOT_FOUND',
          title: 'Inspection Not Found',
          farmerFriendlyDetail: 'Inspection record was not found.',
        });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_INSPECTION',
        entityId: cleanId,
        actionType: 'CERTIFICATION_INSPECTION_UPDATED',
        summaryText: `Inspection updated to status ${String(upd.rows[0].inspection_status)}`,
        payload: {
          inspectionStatus: String(upd.rows[0].inspection_status),
          nonConformitiesCount: Number(upd.rows[0].non_conformities_count ?? 0),
        },
      });

      return this.mapInspectionRow(upd.rows[0]);
    });
  }

  public async createCorrectiveAction(
    actor: RequestActorContext,
    dto: CreateCorrectiveActionRequestDto
  ): Promise<CertificationCorrectiveActionDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const appId = this.assertUuid(
        dto.certificationApplicationId,
        'certification application'
      );
      const appRes = await tx.query<QueryResultRow>(
        `SELECT id, application_reference, created_by_user_id FROM public.certification_applications
         WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
        [appId, actor.tenantId]
      );
      if (!appRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CERTIFICATION_APPLICATION_NOT_FOUND',
          title: 'Application Not Found',
          farmerFriendlyDetail: 'Certification application was not found.',
        });
      }
      const dueDate = this.assertOptionalIsoDate(dto.dueDate, 'Due date');
      if (!dueDate) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_DUE_DATE_REQUIRED',
          title: 'Due Date Required',
          farmerFriendlyDetail: 'Please specify a due date for this corrective action.',
        });
      }
      const title = dto.actionTitle?.trim();
      const details = dto.nonConformityDetails?.trim();
      if (!title || !details) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_CORRECTIVE_ACTION_DETAILS_REQUIRED',
          title: 'Corrective Action Details Required',
          farmerFriendlyDetail: 'Provide both action title and non-conformity details.',
        });
      }

      const id = generateUuidV7();
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.certification_corrective_actions (
           id, tenant_id, certification_application_id, inspection_id,
           action_title, non_conformity_details, due_date, action_status,
           created_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, $6, $7::DATE, 'OPEN', $8::UUID
         ) RETURNING *`,
        [
          id,
          actor.tenantId,
          appId,
          dto.inspectionId ? this.assertUuid(dto.inspectionId, 'inspection') : null,
          title.slice(0, 200),
          details.slice(0, 1500),
          dueDate,
          info.userId,
        ]
      );

      await this.insertNotification(tx, {
        recipientTenantId: actor.tenantId,
        recipientUserId: String(appRes.rows[0].created_by_user_id),
        recipientRole: 'FARMER',
        notificationType: 'CERTIFICATION_CORRECTIVE_ACTION_DUE',
        title: `Corrective Action Due: ${title}`,
        body: `Please address "${title}" for ${String(appRes.rows[0].application_reference)} by ${dueDate}.`,
        metadata: { applicationId: appId, correctiveActionId: id, dueDate },
      });

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_CORRECTIVE_ACTION',
        entityId: id,
        actionType: 'CORRECTIVE_ACTION_CREATED',
        summaryText: `Corrective action "${title}" opened (due ${dueDate})`,
        payload: { applicationId: appId, dueDate },
      });

      return this.mapCorrectiveActionRow(ins.rows[0]);
    });
  }

  public async updateCorrectiveAction(
    actor: RequestActorContext,
    actionId: string,
    dto: UpdateCorrectiveActionRequestDto
  ): Promise<CertificationCorrectiveActionDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const cleanId = this.assertUuid(actionId, 'corrective action');
      if (dto.actionStatus === 'VERIFIED_CLOSED' && !info.isCertificationAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CERTIFICATION_AUTHORITY_REQUIRED',
          title: 'Coordinator Verification Required',
          farmerFriendlyDetail:
            'Farmers can submit corrective evidence (EVIDENCE_SUBMITTED); only an authorised coordinator or administrator can mark it VERIFIED_CLOSED.',
        });
      }

      const status: CorrectiveActionStatus | null =
        dto.actionStatus &&
        ['OPEN', 'EVIDENCE_SUBMITTED', 'VERIFIED_CLOSED', 'OVERDUE'].includes(
          dto.actionStatus
        )
          ? dto.actionStatus
          : null;

      const cleanVerificationNotes =
        dto.verificationNotes !== undefined
          ? dto.verificationNotes?.trim().slice(0, 1000) || null
          : null;

      let updatedRow: QueryResultRow | null = null;

      if (info.isCertificationAdmin && (status === 'VERIFIED_CLOSED' || status === 'OVERDUE' || status === 'OPEN')) {
        const adminRes = await tx.query<{ row_json: QueryResultRow | null }>(
          `SELECT public.app_gc14_admin_update_corrective_action(
             $1::UUID,
             $2::VARCHAR,
             $3::UUID,
             $4::TEXT
           ) AS row_json`,
          [cleanId, status, info.userId, cleanVerificationNotes]
        );
        updatedRow = adminRes.rows[0]?.row_json ?? null;
      }

      if (!updatedRow) {
        const upd = await tx.query<QueryResultRow>(
          `UPDATE public.certification_corrective_actions
           SET action_status = COALESCE($1::VARCHAR, action_status),
               farmer_response = COALESCE($2::TEXT, farmer_response),
               evidence_document_id = COALESCE($3::UUID, evidence_document_id),
               verified_by_user_id = CASE WHEN $1::VARCHAR = 'VERIFIED_CLOSED' THEN $4::UUID ELSE verified_by_user_id END,
               verified_at = CASE WHEN $1::VARCHAR = 'VERIFIED_CLOSED' THEN clock_timestamp() ELSE verified_at END,
               verification_notes = COALESCE($5::TEXT, verification_notes),
               updated_at = clock_timestamp()
           WHERE id = $6::UUID AND tenant_id = $7::UUID
           RETURNING *`,
          [
            status,
            dto.farmerResponse !== undefined
              ? dto.farmerResponse?.trim().slice(0, 1500) || null
              : null,
            dto.evidenceDocumentId
              ? this.assertUuid(dto.evidenceDocumentId, 'evidence document')
              : null,
            info.userId,
            cleanVerificationNotes,
            cleanId,
            actor.tenantId,
          ]
        );
        updatedRow = upd.rows[0] ?? null;
      }

      if (!updatedRow) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CORRECTIVE_ACTION_NOT_FOUND',
          title: 'Corrective Action Not Found',
          farmerFriendlyDetail: 'Corrective action item was not found.',
        });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'CERTIFICATION_CORRECTIVE_ACTION',
        entityId: cleanId,
        actionType: 'CORRECTIVE_ACTION_UPDATED',
        summaryText: `Corrective action updated to ${String(updatedRow.action_status)}`,
        payload: { actionStatus: String(updatedRow.action_status) },
      });

      return this.mapCorrectiveActionRow(updatedRow);
    });
  }

  // ============================================================================
  // 9. CERTIFICATION PREPARATION REPORT (JSON + PRINTABLE HTML/PDF EXPORT)
  // ============================================================================
  public async getPreparationReport(
    actor: RequestActorContext,
    applicationId: string
  ): Promise<CertificationPreparationReportDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const cleanAppId = this.assertUuid(applicationId, 'certification application');
      const app = await this.getApplicationByIdTx(tx, actor.tenantId, cleanAppId);
      if (!app) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CERTIFICATION_APPLICATION_NOT_FOUND',
          title: 'Application Not Found',
          farmerFriendlyDetail: 'Certification application was not found.',
        });
      }

      const [profiles, evidenceSummary, inspections, correctiveActions] =
        await Promise.all([
          this.listProfilesTx(tx, actor.tenantId),
          this.buildFarmEvidenceRegisterTx(tx, actor.tenantId, null),
          this.listInspectionsTx(tx, actor.tenantId, cleanAppId),
          this.listCorrectiveActionsTx(tx, actor.tenantId, cleanAppId),
        ]);

      const appDocs = evidenceSummary.documents.filter(
        (d) =>
          d.certificationApplicationId === cleanAppId ||
          d.certificationApplicationId === null
      );
      const hasLandRecord = appDocs.some((d) => d.documentCategory === 'LAND_RECORD');
      const hasConversionProfile = profiles.some((p) => Boolean(p.conversionStartDate));
      const hasInputs = evidenceSummary.organicInputs.length > 0;
      const hasActivities = evidenceSummary.recentActivities.length > 0;
      const hasCoverage = app.farmCoverage.length > 0;
      const openCorrectives = correctiveActions.filter(
        (c) => c.actionStatus !== 'VERIFIED_CLOSED'
      ).length;

      const checklistStatus = [
        {
          key: 'FARM_COVERAGE',
          label: 'Farm, Parcel & Crop Coverage Linked',
          completed: hasCoverage,
          detail: hasCoverage
            ? `${app.farmCoverage.length} farm/crop scope item(s) linked`
            : 'Link at least one farm, parcel, and crop.',
        },
        {
          key: 'CONVERSION_HISTORY',
          label: 'Organic Conversion History Recorded',
          completed: hasConversionProfile,
          detail: hasConversionProfile
            ? 'Conversion start date and previous land use recorded.'
            : 'Record your conversion start date and previous land use.',
        },
        {
          key: 'LAND_RECORD',
          label: 'Land Record Document Uploaded (Private Vault)',
          completed: hasLandRecord,
          detail: hasLandRecord
            ? 'Land record (7/12 / Khatauni) uploaded.'
            : 'Upload land ownership or lease record.',
        },
        {
          key: 'INPUT_REGISTER',
          label: 'Organic Agricultural Input Register Maintained',
          completed: hasInputs,
          detail: `${evidenceSummary.organicInputs.length} organic input log(s) recorded.`,
        },
        {
          key: 'FARM_ACTIVITIES',
          label: 'Traceable Farm Activities & Harvest Records',
          completed: hasActivities,
          detail: `${evidenceSummary.recentActivities.length} recent farm activity log(s) & ${evidenceSummary.recentHarvestsAndLots.length} produce lot(s).`,
        },
        {
          key: 'CORRECTIVE_ACTIONS',
          label: 'Corrective Actions Addressed',
          completed: openCorrectives === 0,
          detail:
            openCorrectives === 0
              ? 'No pending open corrective actions.'
              : `${openCorrectives} open corrective action(s) pending closure.`,
        },
      ];

      const completedCount = checklistStatus.filter((c) => c.completed).length;
      const readinessScorePercent = Math.round(
        (completedCount / checklistStatus.length) * 100
      );

      return {
        reportTitle: `Organic Certification Preparation Pack — ${app.applicationReference}`,
        officialDisclaimerBanner: OFFICIAL_REPORT_DISCLAIMER,
        generatedAt: new Date().toISOString(),
        application: app,
        readinessScorePercent,
        checklistStatus,
        organicProfiles: profiles,
        evidenceSummary,
        inspections,
        correctiveActions,
      };
    });
  }

  public renderPreparationReportHtml(
    report: CertificationPreparationReportDto
  ): string {
    const app = report.application;
    const coverageRows = app.farmCoverage
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.farmDisplayAlias)}</td><td>${escapeHtml(c.parcelDisplayLabel ?? 'Whole Farm')}</td><td>${escapeHtml(c.coveredCropName)}</td><td>${c.coveredAreaHectares} ha</td><td>${escapeHtml(c.conversionStage)}</td></tr>`
      )
      .join('');
    const inputRows = report.evidenceSummary.organicInputs
      .slice(0, 50)
      .map(
        (i) =>
          `<tr><td>${escapeHtml(i.applicationDate)}</td><td>${escapeHtml(i.inputCategory)}</td><td>${escapeHtml(i.productName)}</td><td>${i.quantity} ${escapeHtml(i.unit)}</td><td>${escapeHtml(i.applicationMethod)}</td></tr>`
      )
      .join('');
    const checklistRows = report.checklistStatus
      .map(
        (c) =>
          `<li><strong>${c.completed ? '[READY]' : '[PENDING]'}</strong> ${escapeHtml(c.label)} — ${escapeHtml(c.detail)}</li>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.reportTitle)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #1c1917; max-width: 860px; margin: 24px auto; padding: 0 20px; line-height: 1.5; }
  .banner { background: #fef3c7; border: 2px solid #b45309; padding: 12px 16px; font-weight: 700; color: #78350f; margin-bottom: 20px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  h2 { font-size: 15px; border-bottom: 1px solid #d6d3d1; padding-bottom: 4px; margin-top: 22px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
  th, td { border: 1px solid #d6d3d1; padding: 6px 8px; text-align: left; }
  th { background: #f5f5f4; }
  .meta { font-size: 13px; color: #57534e; }
  .footer { margin-top: 32px; font-size: 12px; color: #78716c; border-top: 1px solid #d6d3d1; padding-top: 10px; }
</style>
</head>
<body>
  <div class="banner">${escapeHtml(report.officialDisclaimerBanner)}</div>
  <h1>${escapeHtml(report.reportTitle)}</h1>
  <p class="meta">Scheme: ${escapeHtml(app.certificationScheme)} · Mode: ${escapeHtml(app.applicationMode)} · Status: ${escapeHtml(app.applicationStatus)}${app.externalSubmissionReference ? ` · External Ref: ${escapeHtml(app.externalSubmissionReference)}` : ''} · Readiness: ${report.readinessScorePercent}% · Generated: ${escapeHtml(report.generatedAt)}</p>
  <h2>1. Inspection Readiness Checklist</h2>
  <ul>${checklistRows}</ul>
  <h2>2. Linked Farm, Parcel & Crop Coverage</h2>
  <table>
    <thead><tr><th>Farm</th><th>Parcel</th><th>Crop</th><th>Area</th><th>Conversion Stage</th></tr></thead>
    <tbody>${coverageRows || '<tr><td colspan="5">No coverage rows recorded</td></tr>'}</tbody>
  </table>
  <h2>3. Organic Agricultural Input Register</h2>
  <table>
    <thead><tr><th>Date</th><th>Category</th><th>Product</th><th>Quantity</th><th>Method</th></tr></thead>
    <tbody>${inputRows || '<tr><td colspan="5">No input records yet</td></tr>'}</tbody>
  </table>
  <div class="footer">${escapeHtml(report.officialDisclaimerBanner)} Official organic certificates are issued exclusively by authorised PGS-India Regional Councils or APEDA-accredited NPOP Certification Bodies.</div>
</body>
</html>`;
  }

  // ============================================================================
  // 10. GOVERNMENT SCHEME DISCOVERY & FARMER SAVED/ASSISTANCE TRACKING
  // ============================================================================
  public async listGovernmentSchemes(
    actor: RequestActorContext,
    filters?: {
      readonly state?: string;
      readonly certificationScheme?: string;
    }
  ): Promise<readonly GovernmentSchemeDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const res = await tx.query<QueryResultRow>(
        `SELECT s.*,
                fa.status AS farmer_status,
                fa.assistance_request_notes AS farmer_assistance_notes,
                fa.external_application_reference AS farmer_external_ref
         FROM public.government_scheme_catalog s
         LEFT JOIN public.farmer_scheme_applications fa
           ON fa.scheme_id = s.id AND fa.tenant_id = $1::UUID
         WHERE s.verification_status = 'VERIFIED' AND s.is_active = TRUE
         ORDER BY s.scheme_name ASC`,
        [actor.tenantId]
      );

      const stateFilter = filters?.state?.trim().toLowerCase();
      const certFilter = filters?.certificationScheme?.trim().toUpperCase();

      return res.rows
        .map((r) => this.mapSchemeRow(r))
        .filter((scheme) => {
          if (stateFilter && stateFilter !== 'all') {
            const matches = scheme.statesApplicable.some(
              (s) =>
                s.toLowerCase() === 'all_india' ||
                s.toLowerCase().includes(stateFilter)
            );
            if (!matches) return false;
          }
          if (
            certFilter &&
            certFilter !== 'ALL' &&
            !scheme.supportedCertificationSchemes.includes(
              certFilter as CertificationSchemeType
            )
          ) {
            return false;
          }
          return true;
        });
    });
  }

  public async upsertFarmerSchemeApplication(
    actor: RequestActorContext,
    dto: UpsertFarmerSchemeApplicationRequestDto
  ): Promise<GovernmentSchemeDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const schemeId = this.assertUuid(dto.schemeId, 'government scheme');
      const schemeRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.government_scheme_catalog
         WHERE id = $1::UUID AND verification_status = 'VERIFIED' AND is_active = TRUE
         LIMIT 1`,
        [schemeId]
      );
      if (!schemeRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SCHEME_NOT_FOUND',
          title: 'Government Scheme Not Found',
          farmerFriendlyDetail: 'The requested government scheme was not found.',
        });
      }

      const validStatuses: readonly FarmerSchemeApplicationStatus[] = [
        'SAVED',
        'ASSISTANCE_REQUESTED',
        'PREPARING_DOCS',
        'EXTERNAL_APPLIED',
        'CLOSED',
      ];
      if (!validStatuses.includes(dto.status)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_SCHEME_STATUS',
          title: 'Invalid Status',
          farmerFriendlyDetail: 'Choose a valid scheme tracking status.',
        });
      }
      const farmId = dto.farmId ? this.assertUuid(dto.farmId, 'farm') : null;
      if (farmId) {
        await this.assertFarmOwnershipTx(tx, actor.tenantId, farmId);
      }

      await tx.query(
        `INSERT INTO public.farmer_scheme_applications (
           id, tenant_id, scheme_id, farm_id, farmer_user_id,
           status, assistance_request_notes, external_application_reference
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           $6, $7, $8
         )
         ON CONFLICT (tenant_id, scheme_id) DO UPDATE SET
           farm_id = COALESCE(EXCLUDED.farm_id, public.farmer_scheme_applications.farm_id),
           status = EXCLUDED.status,
           assistance_request_notes = COALESCE(EXCLUDED.assistance_request_notes, public.farmer_scheme_applications.assistance_request_notes),
           external_application_reference = COALESCE(EXCLUDED.external_application_reference, public.farmer_scheme_applications.external_application_reference),
           updated_at = clock_timestamp()`,
        [
          generateUuidV7(),
          actor.tenantId,
          schemeId,
          farmId,
          info.userId,
          dto.status,
          dto.assistanceRequestNotes?.trim().slice(0, 1000) || null,
          dto.externalApplicationReference?.trim().slice(0, 140) || null,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'FARMER_SCHEME_APPLICATION',
        entityId: schemeId,
        actionType: `GOVERNMENT_SCHEME_${dto.status}`,
        summaryText: `Government scheme ${String(schemeRes.rows[0].scheme_code)} marked ${dto.status}`,
        payload: { schemeId, status: dto.status },
      });

      const list = await tx.query<QueryResultRow>(
        `SELECT s.*,
                fa.status AS farmer_status,
                fa.assistance_request_notes AS farmer_assistance_notes,
                fa.external_application_reference AS farmer_external_ref
         FROM public.government_scheme_catalog s
         LEFT JOIN public.farmer_scheme_applications fa
           ON fa.scheme_id = s.id AND fa.tenant_id = $1::UUID
         WHERE s.id = $2::UUID`,
        [actor.tenantId, schemeId]
      );
      return this.mapSchemeRow(list.rows[0]);
    });
  }

  // ============================================================================
  // 11. CONTROLLED ON-DEMAND REMINDER CHECKS (NO BACKGROUND SETINTERVAL TIMERS)
  // ============================================================================
  public async evaluateTenantReminders(
    actor: RequestActorContext,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<{
    readonly notificationsGenerated: number;
    readonly summary: readonly string[];
  }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const summary: string[] = [];
      let count = 0;

      const apps = await this.listApplicationsTx(tx, actor.tenantId);
      const docs = await this.listDocumentsTx(tx, actor.tenantId);
      const actions = await this.listCorrectiveActionsTx(tx, actor.tenantId);

      for (const app of apps) {
        if (
          app.applicationStatus === 'APPLICATION_DRAFT' &&
          !docs.some(
            (d) =>
              d.documentCategory === 'LAND_RECORD' &&
              (d.certificationApplicationId === app.id ||
                d.certificationApplicationId === null)
          )
        ) {
          const msg =
            locale === 'hi'
              ? `आवेदन ${app.applicationReference} के लिए भूमि रिकॉर्ड (7/12 या खतौनी) अपलोड करना बाकी है।`
              : locale === 'mr'
                ? `अर्ज ${app.applicationReference} साठी जमीन नोंद (७/१२ किंवा ८-अ) अपलोड करणे बाकी आहे.`
                : `Upload a land record document for application ${app.applicationReference} before external submission.`;
          await this.insertNotification(tx, {
            recipientTenantId: actor.tenantId,
            recipientUserId: info.userId,
            recipientRole: 'FARMER',
            notificationType: 'CERTIFICATION_DOC_MISSING',
            title:
              locale === 'hi'
                ? 'प्रमाणन दस्तावेज़ बाकी है'
                : locale === 'mr'
                  ? 'प्रमाणन कागदपत्र अपूर्ण'
                  : 'Certification Document Missing',
            body: msg,
            locale,
            metadata: { applicationId: app.id },
          });
          summary.push(msg);
          count += 1;
        }

        if (
          app.applicationStatus === 'CERTIFIED' &&
          app.daysUntilExpiry !== null &&
          app.daysUntilExpiry <= 60
        ) {
          const isExpired = app.daysUntilExpiry < 0;
          const msg = isExpired
            ? `Certificate ${app.certificateNumber ?? app.applicationReference} expired on ${app.certificateValidUntil}. Marketplace certified labels require renewal.`
            : `Certificate ${app.certificateNumber ?? app.applicationReference} expires in ${app.daysUntilExpiry} days (${app.certificateValidUntil}). Start renewal preparation.`;
          await this.insertNotification(tx, {
            recipientTenantId: actor.tenantId,
            recipientUserId: info.userId,
            recipientRole: 'FARMER',
            notificationType: isExpired
              ? 'CERTIFICATION_EXPIRY_REMINDER'
              : 'CERTIFICATION_RENEWAL_REMINDER',
            title: isExpired
              ? 'Organic Certificate Expired'
              : 'Organic Certificate Renewal Reminder',
            body: msg,
            locale,
            metadata: { applicationId: app.id, daysUntilExpiry: app.daysUntilExpiry },
          });
          summary.push(msg);
          count += 1;
        }
      }

      for (const act of actions) {
        if (act.actionStatus === 'OPEN') {
          const daysLeft = computeDaysUntil(act.dueDate);
          if (daysLeft !== null && daysLeft <= 14) {
            const msg = `Corrective action "${act.actionTitle}" is due on ${act.dueDate}.`;
            await this.insertNotification(tx, {
              recipientTenantId: actor.tenantId,
              recipientUserId: info.userId,
              recipientRole: 'FARMER',
              notificationType: 'CERTIFICATION_CORRECTIVE_ACTION_DUE',
              title: 'Corrective Action Reminder',
              body: msg,
              locale,
              metadata: { correctiveActionId: act.id, dueDate: act.dueDate },
            });
            summary.push(msg);
            count += 1;
          }
        }
      }

      return { notificationsGenerated: count, summary };
    });
  }

  // ============================================================================
  // 12. MARKETPLACE VERIFIED ORGANIC CLAIM ENFORCEMENT (GC-07 INTEGRATION)
  // ============================================================================
  public async verifyOrganicClaimForListingTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly farmId: string;
      readonly landParcelId: string;
      readonly cropName: string;
      readonly organicClaimLabel?: OrganicMarketplaceClaimLabel | null;
      readonly certificationApplicationId?: string | null;
    }
  ): Promise<{
    readonly organicClaimLabel: OrganicMarketplaceClaimLabel;
    readonly qualityDeclarationType: 'FARMER_SELF_DECLARED' | 'VERIFIED_CERTIFIED';
    readonly certificationApplicationId: string | null;
    readonly verifiedCertificateNumber: string | null;
    readonly verifiedCertificationScheme: CertificationSchemeType | null;
    readonly verifiedCertificationAuthority: string | null;
    readonly verifiedCertificateValidUntil: string | null;
    readonly organicClaimNote: string | null;
  }> {
    const label: OrganicMarketplaceClaimLabel =
      params.organicClaimLabel ?? 'CONVENTIONAL';

    if (
      label === 'CONVENTIONAL' ||
      label === 'ORGANIC_PRACTICES_DECLARED'
    ) {
      return {
        organicClaimLabel: label,
        qualityDeclarationType: 'FARMER_SELF_DECLARED',
        certificationApplicationId: null,
        verifiedCertificateNumber: null,
        verifiedCertificationScheme: null,
        verifiedCertificationAuthority: null,
        verifiedCertificateValidUntil: null,
        organicClaimNote:
          label === 'ORGANIC_PRACTICES_DECLARED'
            ? 'Farmer self-declared organic farming practices (not third-party certified).'
            : null,
      };
    }

    if (label === 'IN_CONVERSION') {
      const profileRes = await tx.query<QueryResultRow>(
        `SELECT conversion_start_date FROM public.organic_certification_profiles
         WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND conversion_start_date IS NOT NULL
         LIMIT 1`,
        [params.tenantId, params.farmId]
      );
      const appRes = await tx.query<QueryResultRow>(
        `SELECT ca.id FROM public.certification_applications ca
         JOIN public.certification_farm_coverage cfc ON cfc.certification_application_id = ca.id
         WHERE ca.tenant_id = $1::UUID AND cfc.farm_id = $2::UUID
           AND ca.application_status NOT IN ('REJECTED', 'SUSPENDED')
         LIMIT 1`,
        [params.tenantId, params.farmId]
      );
      if (!profileRes.rows[0] && !appRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_CONVERSION_RECORD_REQUIRED',
          title: 'Organic Conversion History Required',
          farmerFriendlyDetail:
            'To label produce as In-Conversion, please first record your farm organic conversion start date or create a certification application for this farm.',
        });
      }
      return {
        organicClaimLabel: 'IN_CONVERSION',
        qualityDeclarationType: 'FARMER_SELF_DECLARED',
        certificationApplicationId:
          (appRes.rows[0]?.id as string | undefined) ?? null,
        verifiedCertificateNumber: null,
        verifiedCertificationScheme: null,
        verifiedCertificationAuthority: null,
        verifiedCertificateValidUntil: null,
        organicClaimNote:
          'Farm is in documented organic conversion period (not yet fully certified organic).',
      };
    }

    // PGS_CERTIFIED or NPOP_CERTIFIED: STRICT SERVER-SIDE VERIFICATION REQUIRED
    if (!params.certificationApplicationId) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_UNVERIFIED_ORGANIC_CERTIFICATION_CLAIM',
        title: 'Verified Organic Certificate Required',
        farmerFriendlyDetail:
          'PGS Certified or NPOP Certified produce labels require a verified, active, scope-matched organic certificate. Choose "Organic Practices Declared" if certification is still in progress.',
      });
    }

    const certAppId = this.assertUuid(
      params.certificationApplicationId,
      'certification application'
    );
    const expectedScheme: CertificationSchemeType =
      label === 'PGS_CERTIFIED' ? 'PGS_INDIA' : 'NPOP';

    const appRes = await tx.query<QueryResultRow>(
      `SELECT * FROM public.certification_applications
       WHERE id = $1::UUID AND tenant_id = $2::UUID
       LIMIT 1`,
      [certAppId, params.tenantId]
    );
    const app = appRes.rows[0];
    if (!app) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_UNVERIFIED_ORGANIC_CERTIFICATION_CLAIM',
        title: 'Certificate Not Found',
        farmerFriendlyDetail:
          'The linked organic certification record was not found in your account.',
      });
    }

    if (String(app.certification_scheme) !== expectedScheme) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_UNVERIFIED_ORGANIC_CERTIFICATION_CLAIM',
        title: 'Certification Scheme Mismatch',
        farmerFriendlyDetail: `Selected label ${label} requires a verified ${expectedScheme} certificate.`,
      });
    }

    const appStatus = String(app.application_status) as CertificationApplicationStatus;
    const validUntil = toIsoDate(app.certificate_valid_until as string | Date | null);
    const todayIso = new Date().toISOString().slice(0, 10);

    if (
      (appStatus !== 'CERTIFIED' && appStatus !== 'RENEWAL_PENDING') ||
      !app.certificate_verified_at ||
      !app.certificate_number ||
      !validUntil ||
      validUntil < todayIso
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_UNVERIFIED_ORGANIC_CERTIFICATION_CLAIM',
        title: 'Certificate Inactive, Unverified, or Expired',
        farmerFriendlyDetail:
          'Only active, verified, non-expired organic certificates can enable PGS Certified or NPOP Certified marketplace labels.',
      });
    }

    // Verify Farm, Parcel & Crop scope match
    const covRes = await tx.query<QueryResultRow>(
      `SELECT farm_id, land_parcel_id, covered_crop_name
       FROM public.certification_farm_coverage
       WHERE certification_application_id = $1::UUID AND tenant_id = $2::UUID`,
      [certAppId, params.tenantId]
    );

    const targetCrop = params.cropName.trim().toLowerCase();
    const certScopeCrops = parseStringArray(app.certificate_scope_crops_json).map(
      (c) => c.trim().toLowerCase()
    );

    const farmParcelMatches = covRes.rows.some((c) => {
      if (String(c.farm_id) !== params.farmId) return false;
      if (c.land_parcel_id && String(c.land_parcel_id) !== params.landParcelId) {
        return false;
      }
      return true;
    });

    const cropMatches =
      covRes.rows.some(
        (c) =>
          String(c.farm_id) === params.farmId &&
          (!c.land_parcel_id || String(c.land_parcel_id) === params.landParcelId) &&
          String(c.covered_crop_name).trim().toLowerCase() === targetCrop
      ) || certScopeCrops.includes(targetCrop);

    if (!farmParcelMatches || !cropMatches) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_CERTIFICATION_SCOPE_MISMATCH',
        title: 'Certificate Scope Does Not Match Produce Lot',
        farmerFriendlyDetail:
          'The selected organic certificate does not cover this produce lot’s farm, land parcel, or crop. Certified labels require an exact farm/parcel and crop scope match.',
      });
    }

    return {
      organicClaimLabel: label,
      qualityDeclarationType: 'VERIFIED_CERTIFIED',
      certificationApplicationId: certAppId,
      verifiedCertificateNumber: String(app.certificate_number),
      verifiedCertificationScheme: expectedScheme,
      verifiedCertificationAuthority: String(
        app.issuing_authority_name ?? 'Verified Certification Authority'
      ),
      verifiedCertificateValidUntil: validUntil,
      organicClaimNote: `Verified ${expectedScheme} certificate #${String(app.certificate_number)} issued by ${String(app.issuing_authority_name ?? 'Authorised Body')} (valid until ${validUntil}).`,
    };
  }

  // ============================================================================
  // INTERNAL TRANSACTIONAL QUERIES & MAPPERS
  // ============================================================================
  private async assertFarmOwnershipTx(
    tx: TenantTransactionClient,
    tenantId: string,
    farmId: string
  ): Promise<void> {
    const res = await tx.query<QueryResultRow>(
      `SELECT id FROM public.farms WHERE id = $1::UUID AND tenant_id = $2::UUID AND archived_at IS NULL LIMIT 1`,
      [farmId, tenantId]
    );
    if (!res.rows[0]) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FARM_NOT_FOUND_OR_UNAUTHORIZED',
        title: 'Farm Not Found',
        farmerFriendlyDetail: 'The selected farm does not belong to your account.',
      });
    }
  }

  private async listProfilesTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<OrganicCertificationProfileDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT p.*, f.display_alias AS farm_display_alias
       FROM public.organic_certification_profiles p
       JOIN public.farms f ON f.id = p.farm_id
       WHERE p.tenant_id = $1::UUID
       ORDER BY p.updated_at DESC`,
      [tenantId]
    );
    return res.rows.map((r) => {
      const startDate = toIsoDate(r.conversion_start_date as string | Date | null);
      return {
        id: String(r.id),
        farmId: String(r.farm_id),
        farmDisplayAlias: String(r.farm_display_alias),
        selectedPathway: r.selected_pathway as CertificationPathwaySelection,
        applicationMode: r.application_mode as CertificationApplicationMode,
        conversionStartDate: startDate,
        conversionPeriodMonths: Number(r.conversion_period_months ?? 36),
        conversionMonthsCompleted: computeMonthsSince(startDate),
        previousLandUseDeclaration:
          (r.previous_land_use_declaration as string | null) ?? null,
        previousChemicalInputUsage:
          (r.previous_chemical_input_usage as string | null) ?? null,
        historicalFarmingPractices:
          (r.historical_farming_practices as string | null) ?? null,
        previousCropHistory: (r.previous_crop_history as string | null) ?? null,
        waterSourceAndBufferNotes:
          (r.water_source_and_buffer_notes as string | null) ?? null,
        organicPracticesDeclared: Boolean(r.organic_practices_declared),
        voiceAssistedEntry: Boolean(r.voice_assisted_entry),
        voiceConfirmedByFarmer: Boolean(r.voice_confirmed_by_farmer),
        updatedAt:
          toIsoTimestamp(r.updated_at as string | Date) ?? new Date().toISOString(),
      };
    });
  }

  private async listApplicationsTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<CertificationApplicationDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT a.*,
              g.group_name AS farmer_group_name,
              o.organisation_name AS organisation_name
       FROM public.certification_applications a
       LEFT JOIN public.farmer_group_profiles g ON g.id = a.farmer_group_id
       LEFT JOIN public.certification_organisations o ON o.id = a.organisation_id
       WHERE a.tenant_id = $1::UUID
       ORDER BY a.updated_at DESC`,
      [tenantId]
    );
    if (res.rows.length === 0) return [];

    const appIds = res.rows.map((r) => String(r.id));
    const covRes = await tx.query<QueryResultRow>(
      `SELECT c.*,
              f.display_alias AS farm_display_alias,
              lp.display_alias AS parcel_display_label,
              pl.display_alias AS plot_display_alias
       FROM public.certification_farm_coverage c
       JOIN public.farms f ON f.id = c.farm_id
       LEFT JOIN public.land_parcels lp ON lp.id = c.land_parcel_id
       LEFT JOIN public.plots pl ON pl.id = c.plot_id
       WHERE c.certification_application_id = ANY($1::UUID[])
       ORDER BY c.created_at ASC`,
      [appIds]
    );
    const histRes = await tx.query<QueryResultRow>(
      `SELECT * FROM public.certification_application_status_history
       WHERE application_id = ANY($1::UUID[])
       ORDER BY created_at ASC`,
      [appIds]
    );

    const covByApp = new Map<string, CertificationFarmCoverageDto[]>();
    for (const c of covRes.rows) {
      const k = String(c.certification_application_id);
      const list = covByApp.get(k) ?? [];
      list.push({
        id: String(c.id),
        certificationApplicationId: k,
        farmId: String(c.farm_id),
        farmDisplayAlias: String(c.farm_display_alias),
        landParcelId: (c.land_parcel_id as string | null) ?? null,
        parcelDisplayLabel: (c.parcel_display_label as string | null) ?? null,
        plotId: (c.plot_id as string | null) ?? null,
        plotDisplayAlias: (c.plot_display_alias as string | null) ?? null,
        cropCycleId: (c.crop_cycle_id as string | null) ?? null,
        coveredCropName: String(c.covered_crop_name),
        coveredAreaHectares: Number(c.covered_area_hectares ?? 0),
        conversionStage: c.conversion_stage as FarmConversionStage,
        notes: (c.notes as string | null) ?? null,
      });
      covByApp.set(k, list);
    }

    const histByApp = new Map<string, CertificationStatusHistoryDto[]>();
    for (const h of histRes.rows) {
      const k = String(h.application_id);
      const list = histByApp.get(k) ?? [];
      list.push({
        id: String(h.id),
        fromStatus: (h.from_status as CertificationApplicationStatus | null) ?? null,
        toStatus: h.to_status as CertificationApplicationStatus,
        actorRole: String(h.actor_role),
        actorDisplayName: String(h.actor_display_name),
        reasonNote: (h.reason_note as string | null) ?? null,
        createdAt:
          toIsoTimestamp(h.created_at as string | Date) ?? new Date().toISOString(),
      });
      histByApp.set(k, list);
    }

    return res.rows.map((r) =>
      this.mapApplicationRow(
        r,
        covByApp.get(String(r.id)) ?? [],
        histByApp.get(String(r.id)) ?? [],
        (r.farmer_group_name as string | null) ?? null,
        (r.organisation_name as string | null) ?? null
      )
    );
  }

  private async getApplicationByIdTx(
    tx: TenantTransactionClient,
    tenantId: string,
    appId: string
  ): Promise<CertificationApplicationDto | null> {
    const all = await this.listApplicationsTx(tx, tenantId);
    return all.find((a) => a.id === appId) ?? null;
  }

  private async listDocumentsTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<CertificationDocumentDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT * FROM public.certification_documents
       WHERE tenant_id = $1::UUID
       ORDER BY created_at DESC`,
      [tenantId]
    );
    return res.rows.map((r) => this.mapDocumentRow(r));
  }

  private async listOrganicInputsTx(
    tx: TenantTransactionClient,
    tenantId: string,
    farmId: string | null
  ): Promise<OrganicInputApplicationDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT i.*,
              f.display_alias AS farm_display_alias,
              pl.display_alias AS plot_display_alias
       FROM public.organic_input_applications i
       JOIN public.farms f ON f.id = i.farm_id
       LEFT JOIN public.plots pl ON pl.id = i.plot_id
       WHERE i.tenant_id = $1::UUID
         AND ($2::UUID IS NULL OR i.farm_id = $2::UUID)
       ORDER BY i.application_date DESC, i.created_at DESC`,
      [tenantId, farmId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      farmId: String(r.farm_id),
      farmDisplayAlias: String(r.farm_display_alias),
      landParcelId: (r.land_parcel_id as string | null) ?? null,
      plotId: (r.plot_id as string | null) ?? null,
      plotDisplayAlias: (r.plot_display_alias as string | null) ?? null,
      cropCycleId: (r.crop_cycle_id as string | null) ?? null,
      clientInputId: String(r.client_input_id),
      inputCategory: r.input_category as OrganicInputCategory,
      productName: String(r.product_name),
      manufacturerName: (r.manufacturer_name as string | null) ?? null,
      batchNumber: (r.batch_number as string | null) ?? null,
      applicationDate: toIsoDate(r.application_date as string | Date) ?? '',
      quantity: Number(r.quantity ?? 0),
      unit: r.unit as OrganicInputUnit,
      applicationMethod: String(r.application_method),
      isOrganicCompliantDeclared: Boolean(r.is_organic_compliant_declared),
      receiptDocumentId: (r.receipt_document_id as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
      voiceAssistedEntry: Boolean(r.voice_assisted_entry),
      voiceConfirmedByFarmer: Boolean(r.voice_confirmed_by_farmer),
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    }));
  }

  private async listInspectionsTx(
    tx: TenantTransactionClient,
    tenantId: string,
    applicationId?: string
  ): Promise<CertificationInspectionDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT * FROM public.certification_inspections
       WHERE tenant_id = $1::UUID
         AND ($2::UUID IS NULL OR certification_application_id = $2::UUID)
       ORDER BY scheduled_date DESC, created_at DESC`,
      [tenantId, applicationId ?? null]
    );
    return res.rows.map((r) => this.mapInspectionRow(r));
  }

  private async listCorrectiveActionsTx(
    tx: TenantTransactionClient,
    tenantId: string,
    applicationId?: string
  ): Promise<CertificationCorrectiveActionDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT * FROM public.certification_corrective_actions
       WHERE tenant_id = $1::UUID
         AND ($2::UUID IS NULL OR certification_application_id = $2::UUID)
       ORDER BY due_date ASC, created_at DESC`,
      [tenantId, applicationId ?? null]
    );
    return res.rows.map((r) => this.mapCorrectiveActionRow(r));
  }

  private async listOrganisationEnquiriesTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<CertificationOrganisationEnquiryDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT e.*, o.organisation_name
       FROM public.certification_organisation_enquiries e
       JOIN public.certification_organisations o ON o.id = e.organisation_id
       WHERE e.tenant_id = $1::UUID
       ORDER BY e.created_at DESC`,
      [tenantId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      organisationId: String(r.organisation_id),
      organisationName: String(r.organisation_name),
      farmId: (r.farm_id as string | null) ?? null,
      certificationApplicationId:
        (r.certification_application_id as string | null) ?? null,
      referralReference: String(r.referral_reference),
      preferredScheme: r.preferred_scheme as CertificationPathwaySelection,
      enquiryMessage: String(r.enquiry_message),
      enquiryStatus: r.enquiry_status as
        | 'SUBMITTED'
        | 'ACKNOWLEDGED'
        | 'IN_PROGRESS'
        | 'CLOSED',
      responseNotes: (r.response_notes as string | null) ?? null,
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    }));
  }

  private async listFarmerGroupsTx(
    tx: TenantTransactionClient,
    tenantId: string,
    filters?: {
      readonly state?: string;
      readonly district?: string;
      readonly onlyMine?: boolean;
    }
  ): Promise<FarmerGroupProfileDto[]> {
    const res = await tx.query<QueryResultRow>(
      `SELECT g.*,
              my_m.membership_status AS my_membership_status,
              my_m.member_role AS my_member_role,
              (SELECT COUNT(*)::INT FROM public.farmer_group_memberships m2
               WHERE m2.farmer_group_id = g.id AND m2.membership_status = 'APPROVED') AS approved_count,
              (SELECT COUNT(*)::INT FROM public.farmer_group_memberships m3
               WHERE m3.farmer_group_id = g.id AND m3.membership_status = 'REQUESTED') AS pending_count
       FROM public.farmer_group_profiles g
       LEFT JOIN public.farmer_group_memberships my_m
         ON my_m.farmer_group_id = g.id AND my_m.member_tenant_id = $1::UUID
       ORDER BY g.created_at DESC`,
      [tenantId]
    );

    const stateFilter = filters?.state?.trim().toLowerCase();
    const districtFilter = filters?.district?.trim().toLowerCase();

    return res.rows
      .map((r): FarmerGroupProfileDto => {
        const isOwner = String(r.owner_tenant_id) === tenantId;
        return {
          id: String(r.id),
          groupCode: String(r.group_code),
          publicDisplayId: String(r.public_display_id),
          groupName: String(r.group_name),
          groupType: r.group_type as FarmerGroupType,
          ownerTenantId: String(r.owner_tenant_id),
          leaderDisplayName: String(r.leader_display_name),
          stateName: String(r.state_name),
          districtName: String(r.district_name),
          talukaName: (r.taluka_name as string | null) ?? null,
          villageName: (r.village_name as string | null) ?? null,
          supportedSchemes: parseStringArray(
            r.supported_schemes_json
          ) as CertificationSchemeType[],
          cropsFocus: parseStringArray(r.crops_focus_json),
          targetMemberCount: Number(r.target_member_count ?? 5),
          approvedMemberCount: Number(r.approved_count ?? 0),
          pendingRequestCount: isOwner ? Number(r.pending_count ?? 0) : 0,
          description: (r.description as string | null) ?? null,
          externalRegistrationStatus: r.external_registration_status as
            | 'NOT_EXTERNALLY_VERIFIED'
            | 'EXTERNAL_REGISTRATION_SUBMITTED'
            | 'EXTERNALLY_REGISTERED_VERIFIED',
          externalRegistrationNumber:
            (r.external_registration_number as string | null) ?? null,
          externalAuthorityName:
            (r.external_authority_name as string | null) ?? null,
          groupStatus: r.group_status as 'FORMING' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED',
          acceptingMembers: Boolean(r.accepting_members),
          isCurrentTenantOwner: isOwner,
          currentTenantMembershipStatus:
            (r.my_membership_status as FarmerGroupMembershipDto['membershipStatus'] | null) ??
            null,
          currentTenantMemberRole:
            (r.my_member_role as FarmerGroupMemberRole | null) ?? null,
          governanceNotice:
            'Group creation in KrishiSetu supports farmer coordination only and does not imply official government registration or organic certification.',
          createdAt:
            toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
        };
      })
      .filter((g) => {
        if (
          filters?.onlyMine &&
          !g.isCurrentTenantOwner &&
          !g.currentTenantMembershipStatus
        ) {
          return false;
        }
        if (
          stateFilter &&
          stateFilter !== 'all' &&
          !g.stateName.toLowerCase().includes(stateFilter)
        ) {
          return false;
        }
        if (
          districtFilter &&
          districtFilter !== 'all' &&
          !g.districtName.toLowerCase().includes(districtFilter)
        ) {
          return false;
        }
        return true;
      });
  }

  private async buildFarmEvidenceRegisterTx(
    tx: TenantTransactionClient,
    tenantId: string,
    farmId: string | null
  ): Promise<FarmEvidenceRegisterSummaryDto> {
    const [farmsRes, profiles, activitiesRes, lotsRes, organicInputs, documents] =
      await Promise.all([
        tx.query<QueryResultRow>(
          `SELECT f.id, f.display_alias, f.state_code, f.district_name, f.village_name, f.declared_area_hectares,
                  (SELECT COUNT(*)::INT FROM public.land_parcels lp WHERE lp.farm_id = f.id AND lp.archived_at IS NULL) AS parcel_count,
                  (SELECT COUNT(*)::INT FROM public.plots pl WHERE pl.farm_id = f.id AND pl.archived_at IS NULL) AS plot_count,
                  (SELECT COUNT(*)::INT FROM public.crop_cycles cc WHERE cc.farm_id = f.id AND cc.lifecycle_status != 'CANCELLED') AS crop_cycle_count,
                  (SELECT COUNT(*)::INT FROM public.farm_activities fa WHERE fa.farm_id = f.id) AS activity_count,
                  (SELECT COUNT(*)::INT FROM public.farm_activity_photos fap
                   JOIN public.farm_activities fa2 ON fa2.id = fap.farm_activity_id
                   WHERE fa2.farm_id = f.id) AS media_count,
                  (SELECT COUNT(*)::INT FROM public.harvest_records hr WHERE hr.farm_id = f.id) AS harvest_count,
                  (SELECT COUNT(*)::INT FROM public.produce_lots pr WHERE pr.farm_id = f.id) AS lot_count,
                  (SELECT COUNT(*)::INT FROM public.organic_input_applications oi WHERE oi.farm_id = f.id) AS input_count
           FROM public.farms f
           WHERE f.tenant_id = $1::UUID AND f.archived_at IS NULL
             AND ($2::UUID IS NULL OR f.id = $2::UUID)
           ORDER BY f.display_alias ASC`,
          [tenantId, farmId]
        ),
        this.listProfilesTx(tx, tenantId),
        tx.query<QueryResultRow>(
          `SELECT fa.id, fa.farm_id, f.display_alias AS farm_display_alias,
                  pl.display_alias AS plot_display_alias,
                  fa.activity_type, fa.activity_date, fa.description_notes AS notes,
                  (SELECT COUNT(*)::INT FROM public.farm_activity_photos fap WHERE fap.farm_activity_id = fa.id) AS photo_count
           FROM public.farm_activities fa
           JOIN public.farms f ON f.id = fa.farm_id
           LEFT JOIN public.plots pl ON pl.id = fa.plot_id
           WHERE fa.tenant_id = $1::UUID
             AND ($2::UUID IS NULL OR fa.farm_id = $2::UUID)
           ORDER BY fa.activity_date DESC, fa.created_at DESC
           LIMIT 30`,
          [tenantId, farmId]
        ),
        tx.query<QueryResultRow>(
          `SELECT l.id, l.lot_code, l.crop_name, l.harvest_date, l.quantity, l.unit,
                  l.quality_declaration_type, f.display_alias AS farm_display_alias
           FROM public.produce_lots l
           JOIN public.farms f ON f.id = l.farm_id
           WHERE l.tenant_id = $1::UUID
             AND ($2::UUID IS NULL OR l.farm_id = $2::UUID)
           ORDER BY l.harvest_date DESC, l.created_at DESC
           LIMIT 30`,
          [tenantId, farmId]
        ),
        this.listOrganicInputsTx(tx, tenantId, farmId),
        this.listDocumentsTx(tx, tenantId),
      ]);

    const profileByFarm = new Map(profiles.map((p) => [p.farmId, p]));

    return {
      generatedAt: new Date().toISOString(),
      reportDisclaimer: OFFICIAL_REPORT_DISCLAIMER,
      farms: farmsRes.rows.map((f) => ({
        farmId: String(f.id),
        farmDisplayAlias: String(f.display_alias),
        locationLabel: [f.village_name, f.district_name, f.state_code]
          .filter(Boolean)
          .join(', '),
        totalAreaHectares: Number(f.declared_area_hectares ?? 0),
        parcelCount: Number(f.parcel_count ?? 0),
        plotCount: Number(f.plot_count ?? 0),
        activeCropCycleCount: Number(f.crop_cycle_count ?? 0),
        activityLogCount: Number(f.activity_count ?? 0),
        activityMediaCount: Number(f.media_count ?? 0),
        harvestRecordCount: Number(f.harvest_count ?? 0),
        produceLotCount: Number(f.lot_count ?? 0),
        organicInputCount: Number(f.input_count ?? 0),
        profile: profileByFarm.get(String(f.id)) ?? null,
      })),
      recentActivities: activitiesRes.rows.map((a) => ({
        activityId: String(a.id),
        farmId: String(a.farm_id),
        farmDisplayAlias: String(a.farm_display_alias),
        plotDisplayAlias: String(a.plot_display_alias ?? 'Farm-wide'),
        activityType: String(a.activity_type),
        activityDate: toIsoDate(a.activity_date as string | Date) ?? '',
        notes: (a.notes as string | null) ?? null,
        photoCount: Number(a.photo_count ?? 0),
      })),
      recentHarvestsAndLots: lotsRes.rows.map((l) => ({
        lotId: String(l.id),
        lotCode: String(l.lot_code),
        cropName: String(l.crop_name),
        harvestDate: toIsoDate(l.harvest_date as string | Date) ?? '',
        quantity: Number(l.quantity ?? 0),
        unit: String(l.unit),
        farmDisplayAlias: String(l.farm_display_alias),
        qualityDeclarationType: String(l.quality_declaration_type),
      })),
      organicInputs,
      documents: farmId
        ? documents.filter((d) => !d.farmId || d.farmId === farmId)
        : documents,
    };
  }

  private mapOrganisationRow(r: QueryResultRow): CertificationOrganisationDto {
    return {
      id: String(r.id),
      organisationCode: String(r.organisation_code),
      organisationName: String(r.organisation_name),
      organisationType: r.organisation_type as CertificationOrganisationType,
      supportedSchemes: parseStringArray(
        r.supported_schemes_json
      ) as CertificationSchemeType[],
      accreditationReference: (r.accreditation_reference as string | null) ?? null,
      accreditationStatusNote: String(r.accreditation_status_note ?? ''),
      statesServed: parseStringArray(r.states_served_json),
      districtsServed: parseStringArray(r.districts_served_json),
      cropsSupported: parseStringArray(r.crops_supported_json),
      servicesOffered: parseStringArray(r.services_offered_json),
      officialWebsiteUrl: (r.official_website_url as string | null) ?? null,
      contactPhone: (r.contact_phone as string | null) ?? null,
      contactEmail: (r.contact_email as string | null) ?? null,
      officeAddress: (r.office_address as string | null) ?? null,
      verificationStatus: r.verification_status as VerificationStatus,
      sourceAttribution: String(r.source_attribution ?? ''),
      verifiedAt: toIsoTimestamp(r.verified_at as string | Date | null),
      verificationNotes: (r.verification_notes as string | null) ?? null,
      isActive: Boolean(r.is_active),
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    };
  }

  private mapGroupMembershipRow(r: QueryResultRow): FarmerGroupMembershipDto {
    return {
      id: String(r.id),
      farmerGroupId: String(r.farmer_group_id),
      memberTenantId: String(r.member_tenant_id),
      memberDisplayName: String(r.member_display_name),
      memberPhoneMasked: maskPhone(r.member_phone_e164 as string | null),
      memberRole: r.member_role as FarmerGroupMemberRole,
      membershipStatus:
        r.membership_status as FarmerGroupMembershipDto['membershipStatus'],
      linkedFarmIds: parseStringArray(r.linked_farm_ids_json),
      linkedPlotIds: parseStringArray(r.linked_plot_ids_json),
      memberCertificationStatus:
        r.member_certification_status as CertificationApplicationStatus,
      requestNote: (r.request_note as string | null) ?? null,
      decisionNote: (r.decision_note as string | null) ?? null,
      decidedAt: toIsoTimestamp(r.decided_at as string | Date | null),
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    };
  }

  private mapApplicationRow(
    r: QueryResultRow,
    farmCoverage: readonly CertificationFarmCoverageDto[],
    statusHistory: readonly CertificationStatusHistoryDto[],
    farmerGroupName: string | null,
    organisationName: string | null
  ): CertificationApplicationDto {
    const validUntil = toIsoDate(r.certificate_valid_until as string | Date | null);
    const daysUntilExpiry = computeDaysUntil(validUntil);
    const status = r.application_status as CertificationApplicationStatus;
    const isActive =
      (status === 'CERTIFIED' || status === 'RENEWAL_PENDING') &&
      Boolean(r.certificate_verified_at) &&
      Boolean(r.certificate_number) &&
      daysUntilExpiry !== null &&
      daysUntilExpiry >= 0;

    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      applicationReference: String(r.application_reference),
      publicDisplayId: String(r.public_display_id),
      clientApplicationId: String(r.client_application_id),
      certificationScheme: r.certification_scheme as CertificationSchemeType,
      applicationMode: r.application_mode as CertificationApplicationMode,
      farmerGroupId: (r.farmer_group_id as string | null) ?? null,
      farmerGroupName,
      organisationId: (r.organisation_id as string | null) ?? null,
      organisationName,
      applicantDisplayName: String(r.applicant_display_name),
      applicationStatus: status,
      externalSubmissionConfirmed: Boolean(r.external_submission_confirmed),
      externalSubmissionReference:
        (r.external_submission_reference as string | null) ?? null,
      externalPortalName: (r.external_portal_name as string | null) ?? null,
      externalSubmittedAt: toIsoTimestamp(
        r.external_submitted_at as string | Date | null
      ),
      organicSystemPlan: parseObjectJson(r.organic_system_plan_json),
      documentChecklist: parseBoolRecord(r.document_checklist_json),
      statusNotes: (r.status_notes as string | null) ?? null,
      certificateNumber: (r.certificate_number as string | null) ?? null,
      certificateScopeCrops: parseStringArray(r.certificate_scope_crops_json),
      certificateIssuedAt: toIsoDate(
        r.certificate_issued_at as string | Date | null
      ),
      certificateValidFrom: toIsoDate(
        r.certificate_valid_from as string | Date | null
      ),
      certificateValidUntil: validUntil,
      issuingAuthorityName: (r.issuing_authority_name as string | null) ?? null,
      certificateVerifiedAt: toIsoTimestamp(
        r.certificate_verified_at as string | Date | null
      ),
      certificateVerifiedByRole:
        (r.certificate_verified_by_role as string | null) ?? null,
      certificateVerificationNotes:
        (r.certificate_verification_notes as string | null) ?? null,
      suspensionOrRevocationReason:
        (r.suspension_or_revocation_reason as string | null) ?? null,
      isCertificateCurrentlyActive: isActive,
      daysUntilExpiry,
      farmCoverage,
      statusHistory,
      version: Number(r.version ?? 1),
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
      updatedAt:
        toIsoTimestamp(r.updated_at as string | Date) ?? new Date().toISOString(),
    };
  }

  private mapDocumentRow(r: QueryResultRow): CertificationDocumentDto {
    const id = String(r.id);
    return {
      id,
      certificationApplicationId:
        (r.certification_application_id as string | null) ?? null,
      farmId: (r.farm_id as string | null) ?? null,
      farmerGroupId: (r.farmer_group_id as string | null) ?? null,
      documentCategory: r.document_category as CertificationDocumentCategory,
      documentTitle: String(r.document_title),
      versionNumber: Number(r.version_number ?? 1),
      previousDocumentId: (r.previous_document_id as string | null) ?? null,
      isLatestVersion: Boolean(r.is_latest_version),
      fileName: String(r.file_name),
      mimeType: String(r.mime_type),
      sizeBytes: Number(r.size_bytes ?? 0),
      sha256Checksum: String(r.sha256_checksum),
      documentExpiryDate: toIsoDate(
        r.document_expiry_date as string | Date | null
      ),
      isSensitiveIdentity: Boolean(r.is_sensitive_identity),
      consentGranted: Boolean(r.consent_granted),
      notes: (r.notes as string | null) ?? null,
      uploadedByDisplayName: String(r.uploaded_by_display_name ?? 'Farmer'),
      downloadPath: `/api/v1/organic-certification/documents/${id}/download`,
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    };
  }

  private mapInspectionRow(r: QueryResultRow): CertificationInspectionDto {
    const rawChecklist = r.checklist_json;
    let checklist: Array<{ item: string; checked: boolean; note?: string }> = [];
    if (Array.isArray(rawChecklist)) {
      checklist = rawChecklist as Array<{
        item: string;
        checked: boolean;
        note?: string;
      }>;
    } else if (typeof rawChecklist === 'string') {
      try {
        const parsed = JSON.parse(rawChecklist);
        if (Array.isArray(parsed)) checklist = parsed;
      } catch {
        checklist = [];
      }
    }
    return {
      id: String(r.id),
      certificationApplicationId: String(r.certification_application_id),
      farmerGroupId: (r.farmer_group_id as string | null) ?? null,
      inspectionType: r.inspection_type as CertificationInspectionType,
      scheduledDate: toIsoDate(r.scheduled_date as string | Date) ?? '',
      completedAt: toIsoTimestamp(r.completed_at as string | Date | null),
      inspectorName: String(r.inspector_name),
      inspectorOrganisation: (r.inspector_organisation as string | null) ?? null,
      inspectorRole: (r.inspector_role as string | null) ?? null,
      inspectionStatus: r.inspection_status as CertificationInspectionStatus,
      checklist,
      findingsSummary: (r.findings_summary as string | null) ?? null,
      nonConformitiesCount: Number(r.non_conformities_count ?? 0),
      reportDocumentId: (r.report_document_id as string | null) ?? null,
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    };
  }

  private mapCorrectiveActionRow(
    r: QueryResultRow
  ): CertificationCorrectiveActionDto {
    return {
      id: String(r.id),
      certificationApplicationId: String(r.certification_application_id),
      inspectionId: (r.inspection_id as string | null) ?? null,
      actionTitle: String(r.action_title),
      nonConformityDetails: String(r.non_conformity_details),
      dueDate: toIsoDate(r.due_date as string | Date) ?? '',
      actionStatus: r.action_status as CorrectiveActionStatus,
      farmerResponse: (r.farmer_response as string | null) ?? null,
      evidenceDocumentId: (r.evidence_document_id as string | null) ?? null,
      verifiedAt: toIsoTimestamp(r.verified_at as string | Date | null),
      verificationNotes: (r.verification_notes as string | null) ?? null,
      createdAt:
        toIsoTimestamp(r.created_at as string | Date) ?? new Date().toISOString(),
    };
  }

  private mapSchemeRow(r: QueryResultRow): GovernmentSchemeDto {
    return {
      id: String(r.id),
      schemeCode: String(r.scheme_code),
      schemeName: String(r.scheme_name),
      schemeNameHi: (r.scheme_name_hi as string | null) ?? null,
      schemeNameMr: (r.scheme_name_mr as string | null) ?? null,
      issuingAuthority: String(r.issuing_authority),
      geographyScope: r.geography_scope as GovernmentSchemeDto['geographyScope'],
      statesApplicable: parseStringArray(r.states_applicable_json),
      supportedCertificationSchemes: parseStringArray(
        r.supported_certification_schemes_json
      ) as CertificationSchemeType[],
      eligibilitySummary: String(r.eligibility_summary),
      eligibilitySummaryHi: (r.eligibility_summary_hi as string | null) ?? null,
      eligibilitySummaryMr: (r.eligibility_summary_mr as string | null) ?? null,
      benefitsOverview: String(r.benefits_overview),
      benefitsOverviewHi: (r.benefits_overview_hi as string | null) ?? null,
      benefitsOverviewMr: (r.benefits_overview_mr as string | null) ?? null,
      requiredDocuments: parseStringArray(r.required_documents_json),
      applicationPeriodNote: String(r.application_period_note),
      officialPortalUrl: String(r.official_portal_url),
      verificationStatus:
        r.verification_status as GovernmentSchemeDto['verificationStatus'],
      verifiedSourceAttribution: String(r.verified_source_attribution),
      lastVerifiedDate: toIsoDate(r.last_verified_date as string | Date) ?? '',
      disclaimerText: String(r.disclaimer_text),
      farmerStatus:
        (r.farmer_status as FarmerSchemeApplicationStatus | null) ?? null,
      farmerAssistanceNotes:
        (r.farmer_assistance_notes as string | null) ?? null,
      externalApplicationReference:
        (r.farmer_external_ref as string | null) ?? null,
    };
  }
}
