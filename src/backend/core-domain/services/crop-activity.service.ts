import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  DatabaseFoundationService,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationsConfigService } from '../../integrations/config/integrations-config.service';
import { IntegrationAdapterError } from '../../integrations/errors/integration-adapter.error';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  buildFarmerFeedback,
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import { SubscriptionEntitlementService } from './subscription-entitlement.service';
import { NotificationsRemindersService } from './notifications-reminders.service';
import {
  PaginatedListResponse,
  RequestActorContext,
} from '../dto/core-domain.dto';
import {
  ActivityMediaPlaybackTokenResponseDto,
  ActivityMediaUploadPolicyResponseDto,
  ActivityPhotoAttachmentInputDto,
  ActivityPhotoResponseDto,
  ArchiveFarmActivityResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCategoryType,
  CropCycleLifecycleStatus,
  CropCycleResponseDto,
  CropSeasonType,
  DeleteActivityMediaResponseDto,
  FarmActivityFilterQueryDto,
  FarmActivityResponseDto,
  FarmActivityScope,
  FarmActivityType,
  IrrigationMethodType,
  UpdateCropCycleRequestDto,
  UpdateFarmActivityRequestDto,
} from '../dto/crop-activity.dto';
import {
  DEFAULT_ACTIVITY_PHOTO_MAX_BYTES,
  DEFAULT_ACTIVITY_VIDEO_MAX_BYTES,
  getActivityMediaKind,
  SUPPORTED_ACTIVITY_PHOTO_MIME_TYPES,
  SUPPORTED_ACTIVITY_VIDEO_MIME_TYPES,
  validateActivityMediaFile,
  validateActivityMediaSignature,
} from '../../../shared/validation/activity-media-validation';
import {
  KrishiSetuNumericFieldKey,
  validateKrishiSetuNumericField,
} from '../../../shared/validation/krishisetu-numeric-validation';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_CROP_SEASONS: ReadonlySet<CropSeasonType> = new Set([
  'KHARIF',
  'RABI',
  'ZAID',
  'ANNUAL',
  'PERENNIAL',
  'OTHER',
]);

const VALID_CROP_CATEGORIES: ReadonlySet<CropCategoryType> = new Set([
  'CEREALS_MILLETS',
  'PULSES_OILSEEDS',
  'FRUITS_ORCHARD',
  'VEGETABLES_HORTICULTURE',
  'CASH_CROPS_SPICES',
  'FODDER_OTHER',
]);

const VALID_ACTIVITY_TYPES: ReadonlySet<FarmActivityType> = new Set([
  'SOWING_PLANTING',
  'IRRIGATION',
  'FERTILIZER_APPLICATION',
  'ORGANIC_MANURE_APPLICATION',
  'PEST_CONTROL',
  'DISEASE_MANAGEMENT',
  'WEED_CONTROL',
  'SOIL_PREPARATION',
  'PRUNING',
  'LABOUR_ACTIVITY',
  'CROP_INSPECTION',
  'HARVEST',
  'OTHER',
]);

const VALID_IRRIGATION_METHODS: ReadonlySet<IrrigationMethodType> = new Set([
  'DRIP',
  'SPRINKLER',
  'FLOOD',
  'RAINFED',
  'OTHER',
]);

const CROP_CYCLE_STATUS_LABELS: Readonly<
  Record<
    CropCycleLifecycleStatus,
    Record<SupportedFarmerLocale, string>
  >
> = {
  PLANNED: {
    en: 'Planned Crop',
    hi: 'नियोजित फसल',
    mr: 'नियोजित पीक',
  },
  ACTIVE: {
    en: 'Growing in Field',
    hi: 'खेत में खड़ी फसल',
    mr: 'शेतात उभे पीक',
  },
  COMPLETED: {
    en: 'Harvested & Completed',
    hi: 'कटाई पूर्ण',
    mr: 'काढणी पूर्ण',
  },
  CANCELLED: {
    en: 'Cancelled',
    hi: 'रद्द',
    mr: 'रद्द केले',
  },
};

const ACTIVITY_TYPE_LABELS: Readonly<
  Record<FarmActivityType, Record<SupportedFarmerLocale, string>>
> = {
  SOWING_PLANTING: {
    en: 'Sowing / Planting',
    hi: 'बुवाई / रोपाई',
    mr: 'पेरणी / लागवड',
  },
  IRRIGATION: {
    en: 'Irrigation (Watering)',
    hi: 'सिंचाई (पानी देना)',
    mr: 'पाणी देणे (सिंचन)',
  },
  FERTILIZER_APPLICATION: {
    en: 'Fertilizer Application',
    hi: 'खाद / उर्वरक डालना',
    mr: 'खत मात्रा देणे',
  },
  ORGANIC_MANURE_APPLICATION: {
    en: 'Organic Manure / Compost',
    hi: 'जैविक खाद / गोबर खाद',
    mr: 'शेणखत / सेंद्रिय खत',
  },
  PEST_CONTROL: {
    en: 'Pest Control',
    hi: 'कीट नियंत्रण',
    mr: 'कीड नियंत्रण (फवारणी)',
  },
  DISEASE_MANAGEMENT: {
    en: 'Crop Disease Care',
    hi: 'रोग नियंत्रण',
    mr: 'रोग नियंत्रण',
  },
  WEED_CONTROL: {
    en: 'Weeding / Inter-cultivation',
    hi: 'निराई-गुड़ाई (खरपतवार)',
    mr: 'खुरपणी / तण नियंत्रण',
  },
  SOIL_PREPARATION: {
    en: 'Soil Preparation / Ploughing',
    hi: 'खेत की तैयारी / जुताई',
    mr: 'मशागत / नांगरणी',
  },
  PRUNING: {
    en: 'Pruning / Canopy Care',
    hi: 'छंटाई / कटिंग',
    mr: 'छाटणी / बागायत काम',
  },
  LABOUR_ACTIVITY: {
    en: 'Farm Labour Work',
    hi: 'मज़दूरी कार्य',
    mr: 'मजुरी काम',
  },
  CROP_INSPECTION: {
    en: 'Crop Inspection / Scouting',
    hi: 'फसल निरीक्षण',
    mr: 'पीक पाहणी',
  },
  HARVEST: {
    en: 'Harvesting',
    hi: 'फसल कटाई / तुड़ाई',
    mr: 'काढणी / तोडणी',
  },
  OTHER: {
    en: 'Other Farm Work',
    hi: 'अन्य कृषि कार्य',
    mr: 'इतर शेती काम',
  },
};

type CropCycleRow = {
  id: string;
  tenant_id: string;
  farm_id: string;
  land_parcel_id: string;
  plot_id: string;
  crop_cycle_code: string;
  public_display_id: string;
  crop_name: string;
  crop_category: CropCategoryType;
  variety_seed_name: string | null;
  season: CropSeasonType;
  lifecycle_status: CropCycleLifecycleStatus;
  sowing_date: Date | string;
  expected_harvest_date: Date | string | null;
  actual_harvest_date: Date | string | null;
  notes: string | null;
  created_by_user_id: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type FarmActivityRow = {
  id: string;
  tenant_id: string;
  farm_id: string;
  land_parcel_id: string | null;
  plot_id: string | null;
  crop_cycle_id: string | null;
  activity_scope?: FarmActivityScope;
  client_activity_id: string;
  activity_type: FarmActivityType;
  activity_at: Date | string;
  activity_date: Date | string;
  description_notes: string | null;
  quantity: string | null;
  unit: string | null;
  product_material_name: string | null;
  application_dosage: string | null;
  application_method: string | null;
  irrigation_method: IrrigationMethodType | null;
  pest_or_disease_name: string | null;
  material_subtype: string | null;
  labour_count: number | null;
  duration_hours: string | null;
  cost_inr: string | null;
  sync_status: 'SYNCHRONIZED' | 'PENDING_SYNC';
  created_by_user_id: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type ActivityPhotoRow = {
  id: string;
  tenant_id: string;
  farm_activity_id: string;
  storage_object_key: string;
  scoped_object_key: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256_checksum: string;
  caption: string | null;
  uploaded_by_user_id: string;
  created_at: Date | string;
};

const PLAYBACK_TOKEN_TTL_SECONDS = 300; // 5-minute short-lived scoped media playback token

interface MediaPlaybackTokenPayload {
  readonly v: 1;
  readonly tid: string;
  readonly uid: string;
  readonly sid: string | null;
  readonly aid: string;
  readonly mid: string;
  readonly loc: SupportedFarmerLocale;
  readonly exp: number;
}

@Injectable()
export class CropActivityService {
  private readonly fallbackPlaybackSigningKey: Buffer;
  private readonly revokedMediaIds = new Set<string>();
  private readonly revokedActivityIds = new Set<string>();

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrationRegistry: IntegrationProviderRegistryService,
    @Optional()
    @Inject(IntegrationsConfigService)
    private readonly integrationsConfig?: IntegrationsConfigService,
    @Optional()
    @Inject(SubscriptionEntitlementService)
    private readonly subscriptionEntitlements?: SubscriptionEntitlementService,
    @Optional()
    @Inject(NotificationsRemindersService)
    private readonly notificationsReminders?: NotificationsRemindersService
  ) {
    this.fallbackPlaybackSigningKey = randomBytes(32);
  }

  private getPlaybackSigningKey(): Buffer {
    const envSecret =
      process.env.MEDIA_PLAYBACK_TOKEN_SECRET?.trim() ||
      process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
      process.env.LOCAL_DEV_KMS_KEK_ID?.trim();
    if (envSecret && envSecret.length >= 16) {
      return createHash('sha256')
        .update(`krishisetu-media-playback-v1:${envSecret}`, 'utf8')
        .digest();
    }
    return this.fallbackPlaybackSigningKey;
  }

  public getMediaUploadPolicy(): ActivityMediaUploadPolicyResponseDto {
    const maxPhotoBytes =
      this.integrationsConfig?.config.activityPhotoMaxBytes ??
      DEFAULT_ACTIVITY_PHOTO_MAX_BYTES;
    const maxVideoBytes =
      this.integrationsConfig?.config.activityVideoMaxBytes ??
      DEFAULT_ACTIVITY_VIDEO_MAX_BYTES;
    return {
      maxPhotoBytes,
      maxVideoBytes,
      supportedPhotoMimeTypes: [...SUPPORTED_ACTIVITY_PHOTO_MIME_TYPES],
      supportedVideoMimeTypes: [...SUPPORTED_ACTIVITY_VIDEO_MIME_TYPES],
    };
  }

  private parseCustomMediaMetadata(
    rawMetadata: Record<string, string> | Record<string, unknown> | undefined
  ): {
    readonly originalFileName?: string;
    readonly durationSeconds: number | null;
    readonly uploadStatus: 'COMPLETED' | 'PENDING' | 'FAILED';
  } {
    const originalFileName =
      typeof rawMetadata?.originalFileName === 'string' &&
      rawMetadata.originalFileName.trim().length > 0
        ? rawMetadata.originalFileName.trim()
        : undefined;
    const rawDuration = rawMetadata?.durationSeconds;
    let durationSeconds: number | null = null;
    if (typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration >= 0) {
      durationSeconds = Math.round(rawDuration * 100) / 100;
    } else if (typeof rawDuration === 'string' && rawDuration.trim() !== '') {
      const parsed = Number.parseFloat(rawDuration);
      if (Number.isFinite(parsed) && parsed >= 0) {
        durationSeconds = Math.round(parsed * 100) / 100;
      }
    }
    const rawStatus =
      typeof rawMetadata?.uploadStatus === 'string'
        ? rawMetadata.uploadStatus.trim().toUpperCase()
        : 'COMPLETED';
    const uploadStatus: 'COMPLETED' | 'PENDING' | 'FAILED' =
      rawStatus === 'PENDING' || rawStatus === 'FAILED'
        ? rawStatus
        : 'COMPLETED';
    return { originalFileName, durationSeconds, uploadStatus };
  }

  private assertUuid(value: string | undefined | null, label: string): string {
    if (!value || !UUID_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: 'Invalid Selection',
        farmerFriendlyDetail: `Please select a valid ${label} before continuing.`,
      });
    }
    return value.trim();
  }

  private assertNonEmptyText(
    value: string | undefined | null,
    label: string,
    maxLength = 160
  ): string {
    if (!value || value.trim().length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_REQUIRED_FIELD_MISSING',
        title: 'Required Information Missing',
        farmerFriendlyDetail: `Please enter the ${label}.`,
      });
    }
    const clean = value.trim();
    if (clean.length > maxLength) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_FIELD_TOO_LONG',
        title: 'Text Too Long',
        farmerFriendlyDetail: `The ${label} must be ${maxLength} characters or fewer.`,
      });
    }
    return clean;
  }

  private assertValidIsoDate(
    value: string | undefined | null,
    label: string
  ): string {
    if (!value || !ISO_DATE_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_FORMAT',
        title: 'Invalid Date',
        farmerFriendlyDetail: `Please enter a valid ${label} in YYYY-MM-DD format.`,
      });
    }
    const clean = value.trim();
    const parsed = new Date(`${clean}T00:00:00.000Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== clean
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_FORMAT',
        title: 'Invalid Calendar Date',
        farmerFriendlyDetail: `The ${label} "${clean}" is not a valid calendar date.`,
      });
    }
    return clean;
  }

  private normalizeDateColumn(val: Date | string | null): string | null {
    if (!val) return null;
    if (typeof val === 'string') {
      return val.slice(0, 10);
    }
    return val.toISOString().slice(0, 10);
  }

  private async appendDomainAuditEvent(
    tx: TenantTransactionClient,
    params: {
      tenantId: string;
      actorUserId: string;
      entityType: 'CROP_CYCLE' | 'FARM_ACTIVITY' | 'FARM_ACTIVITY_MEDIA';
      entityId: string;
      actionType: string;
      summaryText: string;
      payload: Record<string, unknown>;
    }
  ): Promise<void> {
    const eventId = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload);
    const eventSha256 = createHash('sha256')
      .update(
        `${params.tenantId}:${params.entityType}:${params.entityId}:${params.actionType}:${payloadJson}`
      )
      .digest('hex');

    await tx.query(
      `INSERT INTO public.domain_audit_events (
        id, tenant_id, actor_user_id, entity_type, entity_id, action_type, summary_text, payload_json, event_sha256
      ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5::UUID, $6, $7, $8::JSONB, $9)`,
      [
        eventId,
        params.tenantId,
        params.actorUserId,
        params.entityType,
        params.entityId,
        params.actionType,
        params.summaryText.slice(0, 255),
        payloadJson,
        eventSha256,
      ]
    );
  }

  /**
   * Verifies active tenant membership and operational access to the specified farm.
   * Passive LAND_OWNER accounts without explicit operational access and unassigned/revoked workers are blocked.
   */
  private async assertFarmOperationalAccess(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string,
    requiredScope:
      | 'VIEW_OPERATIONAL'
      | 'RECORD_OPERATIONAL_ACTIVITY'
      | 'MODIFY_OPERATIONAL'
  ): Promise<void> {
    const memberRes = await tx.query<{ status: string }>(
      `SELECT status FROM public.tenant_memberships
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );
    if (!memberRes.rows[0] || memberRes.rows[0].status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_INACTIVE',
        title: 'Access Not Enabled',
        farmerFriendlyDetail:
          'Your account does not have active access to this farm workspace.',
      });
    }

    const farmRes = await tx.query<{
      id: string;
      primary_operator_user_id: string;
    }>(
      `SELECT id, primary_operator_user_id FROM public.farms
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

    if (farm.primary_operator_user_id === actor.userId) {
      return;
    }

    const assignRes = await tx.query<{
      can_access_operational_data: boolean;
      can_modify_parcels_and_plots: boolean;
      can_record_activities: boolean;
    }>(
      `SELECT can_access_operational_data,
              can_modify_parcels_and_plots,
              COALESCE(can_record_activities, TRUE) AS can_record_activities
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
        requiredScope === 'RECORD_OPERATIONAL_ACTIVITY' &&
        assignment.can_access_operational_data &&
        assignment.can_record_activities
      ) {
        return;
      }
      if (
        requiredScope === 'MODIFY_OPERATIONAL' &&
        assignment.can_modify_parcels_and_plots
      ) {
        return;
      }
    }

    const landRelRes = await tx.query<{
      grants_operational_access: boolean;
    }>(
      `SELECT lr.grants_operational_access
       FROM public.land_relationships lr
       INNER JOIN public.land_parcels lp
         ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
       WHERE lr.tenant_id = $1::UUID
         AND lp.farm_id = $2::UUID
         AND lr.holder_user_id = $3::UUID`,
      [actor.tenantId, farmId, actor.userId]
    );

    for (const rel of landRelRes.rows) {
      if (rel.grants_operational_access) {
        return;
      }
    }

    throwFarmerDomainError({
      status: HttpStatus.FORBIDDEN,
      errorCode: 'ERR_FARM_OPERATIONAL_ACCESS_DENIED',
      title: 'Operational Access Not Granted',
      farmerFriendlyDetail:
        'You do not have permission to perform this action on this farm. Landowners and workers must be explicitly granted operational access to view or record crop cycles and farming activities.',
    });
  }

  private async resolveAuthorizedOperationalFarmIds(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<string[]> {
    const memberRes = await tx.query<{ status: string }>(
      `SELECT status FROM public.tenant_memberships
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );
    if (!memberRes.rows[0] || memberRes.rows[0].status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_INACTIVE',
        title: 'Access Not Enabled',
        farmerFriendlyDetail:
          'Your account does not have active access to this farm workspace.',
      });
    }

    const res = await tx.query<{ id: string }>(
      `SELECT DISTINCT f.id
       FROM public.farms f
       WHERE f.tenant_id = $1::UUID
         AND (
           f.primary_operator_user_id = $2::UUID
           OR EXISTS (
             SELECT 1 FROM public.farm_management_assignments fma
             WHERE fma.tenant_id = f.tenant_id
               AND fma.farm_id = f.id
               AND fma.assigned_user_id = $2::UUID
               AND fma.status = 'ACTIVE'
               AND fma.revoked_at IS NULL
               AND fma.can_access_operational_data = TRUE
           )
           OR EXISTS (
             SELECT 1 FROM public.land_relationships lr
             INNER JOIN public.land_parcels lp
               ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
             WHERE lr.tenant_id = f.tenant_id
               AND lp.farm_id = f.id
               AND lr.holder_user_id = $2::UUID
               AND lr.grants_operational_access = TRUE
           )
         )`,
      [actor.tenantId, actor.userId]
    );
    return res.rows.map((r) => r.id);
  }

  private async assertNoOverlappingActiveCropCycle(
    tx: TenantTransactionClient,
    params: {
      tenantId: string;
      plotId: string;
      sowingDate: string;
      expectedHarvestDate: string | null;
      excludeCropCycleId?: string;
    }
  ): Promise<void> {
    const existingRes = await tx.query<{
      id: string;
      crop_name: string;
      sowing_date: Date | string;
      expected_harvest_date: Date | string | null;
    }>(
      `SELECT id, crop_name, sowing_date, expected_harvest_date
       FROM public.crop_cycles
       WHERE tenant_id = $1::UUID
         AND plot_id = $2::UUID
         AND lifecycle_status = 'ACTIVE'`,
      [params.tenantId, params.plotId]
    );

    for (const row of existingRes.rows) {
      if (
        params.excludeCropCycleId &&
        row.id === params.excludeCropCycleId
      ) {
        continue;
      }
      const existingStart =
        this.normalizeDateColumn(row.sowing_date) ?? '0000-01-01';

      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_OVERLAPPING_ACTIVE_CROP_CYCLE',
        title: 'Plot Already Has an Active Crop',
        farmerFriendlyDetail: `This plot already has an active crop ("${row.crop_name}", sown on ${existingStart}). Please complete or close the current crop cycle before starting another active crop on the same plot, or save the new crop as PLANNED for a later season.`,
      });
    }
  }

  // ============================================================================
  // 1. CROP CYCLE MANAGEMENT
  // ============================================================================
  public async createCropCycle(
    actor: RequestActorContext,
    dto: CreateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const cleanPlotId = this.assertUuid(dto.plotId, 'cultivation plot');
    const cleanFarmId = dto.farmId
      ? this.assertUuid(dto.farmId, 'farm')
      : null;
    const cropName = this.assertNonEmptyText(dto.cropName, 'crop name', 120);

    const season: CropSeasonType = dto.season ?? 'KHARIF';
    if (!VALID_CROP_SEASONS.has(season)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CROP_SEASON',
        title: 'Invalid Season',
        farmerFriendlyDetail:
          'Please select a valid crop season (Kharif, Rabi, Zaid, Annual, Perennial, or Other).',
      });
    }

    const cropCategory: CropCategoryType =
      dto.cropCategory ?? 'VEGETABLES_HORTICULTURE';
    if (!VALID_CROP_CATEGORIES.has(cropCategory)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CROP_CATEGORY',
        title: 'Invalid Crop Category',
        farmerFriendlyDetail: 'Please select a valid crop category.',
      });
    }

    const sowingDate = this.assertValidIsoDate(dto.sowingDate, 'sowing date');
    const expectedHarvestDate = dto.expectedHarvestDate
      ? this.assertValidIsoDate(
          dto.expectedHarvestDate,
          'expected harvest date'
        )
      : null;

    if (expectedHarvestDate && expectedHarvestDate < sowingDate) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_CROP_CYCLE_DATES',
        title: 'Check Harvest Date',
        farmerFriendlyDetail:
          'The expected harvest date cannot be earlier than the sowing/planting date.',
      });
    }

    const initialStatus: 'PLANNED' | 'ACTIVE' =
      dto.initialStatus === 'PLANNED' ? 'PLANNED' : 'ACTIVE';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      if (this.subscriptionEntitlements && initialStatus === 'ACTIVE') {
        await this.subscriptionEntitlements.assertUsageQuotaInTx(
          tx,
          actor,
          'max_active_crop_cycles',
          1
        );
      }

      const plotRes = await tx.query<{
        id: string;
        farm_id: string;
        land_parcel_id: string;
        plot_status: string;
      }>(
        `SELECT id, farm_id, land_parcel_id, plot_status
         FROM public.plots
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanPlotId]
      );

      const plot = plotRes.rows[0];
      if (!plot || (cleanFarmId && plot.farm_id !== cleanFarmId)) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PLOT_NOT_FOUND',
          title: 'Cultivation Plot Not Found',
          farmerFriendlyDetail:
            'The selected cultivation plot could not be found in this farm.',
        });
      }

      if (plot.plot_status === 'ARCHIVED') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_ARCHIVED_NO_CROP_CYCLE',
          title: 'Cannot Start Crop on Archived Plot',
          farmerFriendlyDetail:
            'This cultivation plot is archived. Please activate the plot before starting a crop cycle.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        plot.farm_id,
        'MODIFY_OPERATIONAL'
      );

      // GC-03 Duplicate crop cycle submission guard (same plot, crop name, season, sowing date in PLANNED/ACTIVE)
      const duplicateCycleRes = await tx.query<{
        id: string;
        crop_name: string;
        lifecycle_status: string;
      }>(
        `SELECT id, crop_name, lifecycle_status
         FROM public.crop_cycles
         WHERE tenant_id = $1::UUID
           AND plot_id = $2::UUID
           AND UPPER(BTRIM(crop_name)) = UPPER(BTRIM($3))
           AND season = $4
           AND sowing_date = $5::DATE
           AND lifecycle_status IN ('PLANNED', 'ACTIVE')
         LIMIT 1`,
        [actor.tenantId, cleanPlotId, cropName, season, sowingDate]
      );
      if (duplicateCycleRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_CROP_CYCLE',
          title: 'Crop Cycle Already Exists on Plot',
          farmerFriendlyDetail: `A ${season} crop cycle for "${cropName}" sown on ${sowingDate} is already ${duplicateCycleRes.rows[0].lifecycle_status.toLowerCase()} on this plot.`,
        });
      }

      if (initialStatus === 'ACTIVE') {
        await this.assertNoOverlappingActiveCropCycle(tx, {
          tenantId: actor.tenantId,
          plotId: cleanPlotId,
          sowingDate,
          expectedHarvestDate,
        });
      }

      const tenantRes = await tx.query<{ tenant_code: string }>(
        'SELECT tenant_code FROM public.tenants WHERE id = $1::UUID',
        [actor.tenantId]
      );
      const tenantCode = tenantRes.rows[0]?.tenant_code ?? 'KRS';

      const farmRes = await tx.query<{ state_code: string }>(
        'SELECT state_code FROM public.farms WHERE tenant_id = $1::UUID AND id = $2::UUID',
        [actor.tenantId, plot.farm_id]
      );
      const stateCode = farmRes.rows[0]?.state_code ?? 'MH';

      const cropCycleId = generateUuidV7();
      const cropCycleCode = `CRP-${cropCycleId.replace(/-/g, '').slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        stateCode,
        'CRP',
        cropCycleId
      );

      const insertRes = await tx.query<CropCycleRow>(
        `INSERT INTO public.crop_cycles (
          id, tenant_id, farm_id, land_parcel_id, plot_id,
          crop_cycle_code, public_display_id, crop_name, crop_category,
          variety_seed_name, season, lifecycle_status,
          sowing_date, expected_harvest_date, notes, created_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
          $6, $7, $8, $9,
          $10, $11, $12,
          $13::DATE, $14::DATE, $15, $16::UUID
        ) RETURNING *`,
        [
          cropCycleId,
          actor.tenantId,
          plot.farm_id,
          plot.land_parcel_id,
          cleanPlotId,
          cropCycleCode,
          publicDisplayId,
          cropName,
          cropCategory,
          dto.varietyOrSeedName?.trim() || null,
          season,
          initialStatus,
          sowingDate,
          expectedHarvestDate,
          dto.notes?.trim() || null,
          actor.userId,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'CROP_CYCLE',
        entityId: cropCycleId,
        actionType: 'CROP_CYCLE_CREATED',
        summaryText: `Started ${season} crop "${cropName}" on plot`,
        payload: {
          plotId: cleanPlotId,
          cropName,
          season,
          initialStatus,
          sowingDate,
          expectedHarvestDate,
        },
      });

      if (this.notificationsReminders) {
        try {
          const harvestNoteEn = expectedHarvestDate
            ? ` Expected harvest date: ${expectedHarvestDate}.`
            : '';
          const harvestNoteHi = expectedHarvestDate
            ? ` संभावित कटाई तिथि: ${expectedHarvestDate}।`
            : '';
          const harvestNoteMr = expectedHarvestDate
            ? ` अपेक्षित काढणी तारीख: ${expectedHarvestDate}.`
            : '';
          await this.notificationsReminders.emitBusinessEventNotificationInTx(
            tx,
            {
              recipientTenantId: actor.tenantId,
              recipientUserId: actor.userId,
              recipientRole: 'FARMER',
              notificationType: 'CROP_CYCLE_CREATED',
              category: 'CROP_CYCLE_REMINDER',
              priority: 'NORMAL',
              entityType: 'CROP_CYCLE',
              entityId: cropCycleId,
              sourceEventType: 'CROP_CYCLE_CREATED',
              titleKey: 'gc19.crop_cycle.created.title',
              bodyKey: 'gc19.crop_cycle.created.body',
              localizedTitle: {
                en: `New crop cycle started: ${cropName}`,
                hi: `नया फसल चक्र शुरू हुआ: ${cropName}`,
                mr: `नवीन पीक चक्र सुरू झाले: ${cropName}`,
              },
              localizedBody: {
                en: `${cropName} (${season}) has been recorded with sowing date ${sowingDate}.${harvestNoteEn}`,
                hi: `${cropName} (${season}) की बुवाई तिथि ${sowingDate} दर्ज की गई है।${harvestNoteHi}`,
                mr: `${cropName} (${season}) ची पेरणी तारीख ${sowingDate} नोंदवली गेली आहे.${harvestNoteMr}`,
              },
              previewText: `Started ${cropName} (${season}) on ${sowingDate}.${harvestNoteEn}`,
              dedupKey: `gc19:crop_cycle_created:${cropCycleId}`,
              farmId: plot.farm_id,
              plotId: cleanPlotId,
              cropCycleId,
              actionUrl: '/#notifications',
            }
          );
        } catch {
          // Non-fatal notification error must never roll back crop cycle persistence
        }
      }

      const mapped = this.mapCropCycleRowToDto(insertRes.rows[0], actor.locale);
      return {
        ...mapped,
        feedback: buildFarmerFeedback(
          'CROP_CYCLE_CREATED_SUCCESS',
          actor.locale
        ),
      };
    });
  }

  public async getCropCycleById(
    actor: RequestActorContext,
    cropCycleId: string
  ): Promise<CropCycleResponseDto> {
    const cleanId = this.assertUuid(cropCycleId, 'crop cycle');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<CropCycleRow>(
        `SELECT * FROM public.crop_cycles WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CROP_CYCLE_NOT_FOUND',
          title: 'Crop Cycle Not Found',
          farmerFriendlyDetail:
            'The requested crop cycle could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        row.farm_id,
        'VIEW_OPERATIONAL'
      );

      return this.mapCropCycleRowToDto(row, actor.locale);
    });
  }

  public async listCropCycles(
    actor: RequestActorContext,
    filters: {
      farmId?: string;
      plotId?: string;
      status?: CropCycleLifecycleStatus;
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<PaginatedListResponse<CropCycleResponseDto>> {
    const safePage = Math.max(1, filters.page ?? 1);
    const safePageSize = Math.min(100, Math.max(1, filters.pageSize ?? 50));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let filterSql = 'WHERE tenant_id = $1::UUID';

      if (filters.farmId) {
        const cleanFarmId = this.assertUuid(filters.farmId, 'farm');
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else if (!filters.plotId) {
        const authorizedFarmIds =
          await this.resolveAuthorizedOperationalFarmIds(tx, actor);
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

      if (filters.plotId) {
        const cleanPlotId = this.assertUuid(filters.plotId, 'plot');
        const plotRes = await tx.query<{ farm_id: string }>(
          'SELECT farm_id FROM public.plots WHERE tenant_id = $1::UUID AND id = $2::UUID',
          [actor.tenantId, cleanPlotId]
        );
        if (!plotRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PLOT_NOT_FOUND',
            title: 'Cultivation Plot Not Found',
            farmerFriendlyDetail: 'The specified plot was not found.',
          });
        }
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          plotRes.rows[0].farm_id,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanPlotId);
        filterSql += ` AND plot_id = $${params.length}::UUID`;
      }

      if (filters.status) {
        params.push(filters.status);
        filterSql += ` AND lifecycle_status = $${params.length}`;
      }

      const countRes = await tx.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM public.crop_cycles ${filterSql}`,
        params
      );
      const totalCount = Number.parseInt(countRes.rows[0]?.total ?? '0', 10);

      const rowsRes = await tx.query<CropCycleRow>(
        `SELECT * FROM public.crop_cycles
         ${filterSql}
         ORDER BY sowing_date DESC, created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, safePageSize, offset]
      );

      return {
        items: rowsRes.rows.map((r) =>
          this.mapCropCycleRowToDto(r, actor.locale)
        ),
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updateCropCycle(
    actor: RequestActorContext,
    cropCycleId: string,
    dto: UpdateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const cleanId = this.assertUuid(cropCycleId, 'crop cycle');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<CropCycleRow>(
        `SELECT * FROM public.crop_cycles WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CROP_CYCLE_NOT_FOUND',
          title: 'Crop Cycle Not Found',
          farmerFriendlyDetail: 'The requested crop cycle was not found.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        curr.farm_id,
        'MODIFY_OPERATIONAL'
      );

      // GC-06.1: Idempotent retry when crop cycle is already CANCELLED
      if (
        curr.lifecycle_status === 'CANCELLED' &&
        dto.targetStatus === 'CANCELLED'
      ) {
        const mapped = this.mapCropCycleRowToDto(curr, actor.locale);
        return {
          ...mapped,
          feedback: buildFarmerFeedback(
            'CROP_CYCLE_CANCELLED_SUCCESS',
            actor.locale
          ),
        };
      }

      if (
        curr.lifecycle_status === 'COMPLETED' ||
        curr.lifecycle_status === 'CANCELLED'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_CROP_CYCLE_ALREADY_CLOSED',
          title: 'Crop Cycle Is Closed',
          farmerFriendlyDetail:
            'This crop cycle has already been completed or cancelled and cannot be modified.',
        });
      }

      // GC-06.1: Prevent cancelling a crop cycle that already has recorded harvests or produce lots
      if (dto.targetStatus === 'CANCELLED') {
        const depRes = await tx.query<{
          harvest_count: string;
          lot_count: string;
        }>(
          `SELECT
             (SELECT COUNT(*)::TEXT FROM public.harvest_records
              WHERE tenant_id = $1::UUID AND crop_cycle_id = $2::UUID) AS harvest_count,
             (SELECT COUNT(*)::TEXT FROM public.produce_lots
              WHERE tenant_id = $1::UUID AND crop_cycle_id = $2::UUID) AS lot_count`,
          [actor.tenantId, cleanId]
        );
        const harvestCount = Number.parseInt(
          depRes.rows[0]?.harvest_count ?? '0',
          10
        );
        const lotCount = Number.parseInt(depRes.rows[0]?.lot_count ?? '0', 10);
        if (harvestCount > 0 || lotCount > 0) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_CROP_CYCLE_HAS_HARVESTS_USE_COMPLETE',
            title: 'Cannot Cancel Harvested Crop Cycle',
            farmerFriendlyDetail: `This crop cycle already has ${harvestCount} harvest record(s) and ${lotCount} produce lot(s). Please mark the crop cycle as Completed instead of cancelling so harvest and inventory history stays intact.`,
          });
        }
      }

      const nextCropName = dto.cropName
        ? this.assertNonEmptyText(dto.cropName, 'crop name', 120)
        : curr.crop_name;
      const nextCategory = dto.cropCategory ?? curr.crop_category;
      const nextVariety =
        dto.varietyOrSeedName !== undefined
          ? dto.varietyOrSeedName.trim() || null
          : curr.variety_seed_name;
      const nextSeason = dto.season ?? curr.season;
      const nextSowingDate = dto.sowingDate
        ? this.assertValidIsoDate(dto.sowingDate, 'sowing date')
        : (this.normalizeDateColumn(curr.sowing_date) ?? '2026-01-01');
      const nextExpectedHarvest =
        dto.expectedHarvestDate !== undefined
          ? dto.expectedHarvestDate
            ? this.assertValidIsoDate(
                dto.expectedHarvestDate,
                'expected harvest date'
              )
            : null
          : this.normalizeDateColumn(curr.expected_harvest_date);

      if (nextExpectedHarvest && nextExpectedHarvest < nextSowingDate) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_CROP_CYCLE_DATES',
          title: 'Check Harvest Date',
          farmerFriendlyDetail:
            'The expected harvest date cannot be earlier than the sowing date.',
        });
      }

      const nextStatus: CropCycleLifecycleStatus =
        dto.targetStatus ?? curr.lifecycle_status;

      let nextActualHarvest = dto.actualHarvestDate
        ? this.assertValidIsoDate(dto.actualHarvestDate, 'actual harvest date')
        : this.normalizeDateColumn(curr.actual_harvest_date);

      if (nextStatus === 'COMPLETED' && !nextActualHarvest) {
        nextActualHarvest = new Date().toISOString().slice(0, 10);
        if (nextActualHarvest < nextSowingDate) {
          nextActualHarvest = nextSowingDate;
        }
      }

      if (nextActualHarvest && nextActualHarvest < nextSowingDate) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_CROP_CYCLE_DATES',
          title: 'Check Actual Harvest Date',
          farmerFriendlyDetail:
            'The actual harvest date cannot be earlier than the sowing date.',
        });
      }

      if (nextStatus === 'ACTIVE') {
        await this.assertNoOverlappingActiveCropCycle(tx, {
          tenantId: actor.tenantId,
          plotId: curr.plot_id,
          sowingDate: nextSowingDate,
          expectedHarvestDate: nextExpectedHarvest,
          excludeCropCycleId: cleanId,
        });
      }

      const nextNotes =
        dto.notes !== undefined ? dto.notes.trim() || null : curr.notes;

      const updateRes = await tx.query<CropCycleRow>(
        `UPDATE public.crop_cycles
         SET crop_name = $3,
             crop_category = $4,
             variety_seed_name = $5,
             season = $6,
             lifecycle_status = $7,
             sowing_date = $8::DATE,
             expected_harvest_date = $9::DATE,
             actual_harvest_date = $10::DATE,
             notes = $11,
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanId,
          nextCropName,
          nextCategory,
          nextVariety,
          nextSeason,
          nextStatus,
          nextSowingDate,
          nextExpectedHarvest,
          nextActualHarvest,
          nextNotes,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'CROP_CYCLE',
        entityId: cleanId,
        actionType:
          nextStatus === 'COMPLETED'
            ? 'CROP_CYCLE_COMPLETED'
            : nextStatus === 'CANCELLED'
              ? 'CROP_CYCLE_CANCELLED'
              : 'CROP_CYCLE_UPDATED',
        summaryText: `Updated crop cycle "${nextCropName}" (${nextStatus})`,
        payload: {
          previousStatus: curr.lifecycle_status,
          nextStatus,
          nextSowingDate,
          nextExpectedHarvest,
          nextActualHarvest,
        },
      });

      if (
        this.notificationsReminders &&
        nextStatus !== curr.lifecycle_status
      ) {
        try {
          await this.notificationsReminders.emitBusinessEventNotificationInTx(
            tx,
            {
              recipientTenantId: actor.tenantId,
              recipientUserId: actor.userId,
              recipientRole: 'FARMER',
              notificationType: 'CROP_CYCLE_STATUS_CHANGED',
              category:
                nextStatus === 'COMPLETED'
                  ? 'HARVEST_READINESS_REMINDER'
                  : 'CROP_CYCLE_REMINDER',
              priority: nextStatus === 'COMPLETED' ? 'HIGH' : 'NORMAL',
              entityType: 'CROP_CYCLE',
              entityId: curr.id,
              sourceEventType: 'CROP_CYCLE_STATUS_CHANGED',
              titleKey: 'gc19.crop_cycle.status_changed.title',
              bodyKey: 'gc19.crop_cycle.status_changed.body',
              localizedTitle: {
                en: `Crop stage updated: ${nextCropName} (${nextStatus})`,
                hi: `फसल अवस्था अपडेट हुई: ${nextCropName} (${nextStatus})`,
                mr: `पीक अवस्था अद्यतनित झाली: ${nextCropName} (${nextStatus})`,
              },
              localizedBody: {
                en: `Crop cycle "${nextCropName}" moved from ${curr.lifecycle_status} to ${nextStatus}.`,
                hi: `फसल चक्र "${nextCropName}" की स्थिति ${curr.lifecycle_status} से ${nextStatus} हो गई है।`,
                mr: `"${nextCropName}" पीक चक्राची स्थिती ${curr.lifecycle_status} वरून ${nextStatus} झाली आहे.`,
              },
              previewText: `Crop "${nextCropName}" status changed to ${nextStatus}.`,
              dedupKey: `gc19:crop_cycle_status:${curr.id}:${curr.lifecycle_status}:${nextStatus}`,
              farmId: curr.farm_id,
              plotId: curr.plot_id,
              cropCycleId: curr.id,
              actionUrl: '/#notifications',
            }
          );
        } catch {
          // Non-fatal
        }
      }

      let feedbackKey:
        | 'CROP_CYCLE_UPDATED_SUCCESS'
        | 'CROP_CYCLE_COMPLETED_SUCCESS'
        | 'CROP_CYCLE_CANCELLED_SUCCESS' = 'CROP_CYCLE_UPDATED_SUCCESS';
      if (nextStatus === 'COMPLETED') {
        feedbackKey = 'CROP_CYCLE_COMPLETED_SUCCESS';
      } else if (nextStatus === 'CANCELLED') {
        feedbackKey = 'CROP_CYCLE_CANCELLED_SUCCESS';
      }

      const mapped = this.mapCropCycleRowToDto(updateRes.rows[0], actor.locale);
      return {
        ...mapped,
        feedback: buildFarmerFeedback(feedbackKey, actor.locale),
      };
    });
  }

  // ============================================================================
  // 2. FARM ACTIVITY RECORDING & TIMELINE
  // ============================================================================
  private resolveActivityQuantityFieldKey(
    activityType: FarmActivityType
  ): KrishiSetuNumericFieldKey {
    switch (activityType) {
      case 'IRRIGATION':
        return 'WATER_VOLUME_LITRES';
      case 'FERTILIZER_APPLICATION':
      case 'ORGANIC_MANURE_APPLICATION':
        return 'FERTILIZER_QUANTITY_KG';
      case 'PEST_CONTROL':
      case 'DISEASE_MANAGEMENT':
      case 'WEED_CONTROL':
        return 'PESTICIDE_QUANTITY';
      case 'SOWING_PLANTING':
        return 'SEED_PLANTING_QUANTITY';
      default:
        return 'FERTILIZER_QUANTITY_KG';
    }
  }

  private validateDurationHoursValue(durationHours: number | undefined): void {
    if (durationHours === undefined || durationHours === null) {
      return;
    }
    const validation = validateKrishiSetuNumericField(
      'IRRIGATION_DURATION_HOURS',
      durationHours
    );
    if (!validation.valid) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode:
          validation.errorCode === 'ERR_NUMERIC_TOO_MANY_DECIMALS'
            ? 'ERR_INVALID_ACTIVITY_DURATION_PRECISION'
            : 'ERR_INVALID_ACTIVITY_DURATION',
        title:
          validation.errorCode === 'ERR_NUMERIC_TOO_MANY_DECIMALS'
            ? 'Duration Has Too Many Decimal Places'
            : 'Invalid Duration',
        farmerFriendlyDetail:
          validation.farmerFriendlyMessage ??
          'Please enter a valid duration between 0.1 and 720 hours (for example 0.5, 1.25, 2.5, or 4 hours).',
      });
    }
  }

  private validateActivityNumericFields(params: {
    activityType: FarmActivityType;
    quantity?: number;
    durationHours?: number;
    labourCount?: number;
    costInr?: number;
  }): void {
    if (params.quantity !== undefined && params.quantity !== null) {
      const qtyFieldKey = this.resolveActivityQuantityFieldKey(
        params.activityType
      );
      const qtyValidation = validateKrishiSetuNumericField(
        qtyFieldKey,
        params.quantity
      );
      if (!qtyValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_ACTIVITY_QUANTITY',
          title: 'Invalid Quantity',
          farmerFriendlyDetail:
            qtyValidation.farmerFriendlyMessage ??
            'Please enter a valid positive quantity.',
        });
      }
    }

    this.validateDurationHoursValue(params.durationHours);

    if (
      params.activityType === 'LABOUR_ACTIVITY' &&
      (params.labourCount === undefined || params.labourCount === null)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_LABOUR_COUNT_REQUIRED',
        title: 'Enter Number of Workers',
        farmerFriendlyDetail:
          'Please enter how many workers participated in this labour activity.',
      });
    }

    if (params.labourCount !== undefined && params.labourCount !== null) {
      const labourValidation = validateKrishiSetuNumericField(
        'LABOUR_WORKER_COUNT',
        params.labourCount
      );
      if (!labourValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_LABOUR_COUNT',
          title: 'Invalid Number of Workers',
          farmerFriendlyDetail:
            labourValidation.farmerFriendlyMessage ??
            'Please enter a whole number of workers between 1 and 1,000.',
        });
      }
    }

    if (params.costInr !== undefined && params.costInr !== null) {
      const costValidation = validateKrishiSetuNumericField(
        'ACTIVITY_COST_INR',
        params.costInr
      );
      if (!costValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_ACTIVITY_COST',
          title: 'Invalid Cost Amount',
          farmerFriendlyDetail:
            costValidation.farmerFriendlyMessage ??
            'Cost in ₹ must be between ₹0 and ₹1,00,00,000 with at most 2 decimal places.',
        });
      }
    }
  }

  private validateTypeSpecificActivityInputs(
    dto: CreateFarmActivityRequestDto
  ): void {
    if (!VALID_ACTIVITY_TYPES.has(dto.activityType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_ACTIVITY_TYPE',
        title: 'Invalid Farming Activity Type',
        farmerFriendlyDetail:
          'Please select a valid farming activity from the activity list.',
      });
    }

    this.validateActivityNumericFields({
      activityType: dto.activityType,
      quantity: dto.quantity,
      durationHours: dto.durationHours,
      labourCount: dto.labourCount,
      costInr: dto.costInr,
    });

    if (dto.activityType === 'IRRIGATION') {
      const method = dto.irrigationMethod ?? 'DRIP';
      if (!VALID_IRRIGATION_METHODS.has(method)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_IRRIGATION_METHOD',
          title: 'Invalid Irrigation Method',
          farmerFriendlyDetail:
            'Please choose Drip, Sprinkler, Flood, Rain-fed, or Other irrigation method.',
        });
      }
    }

    if (
      (dto.activityType === 'FERTILIZER_APPLICATION' ||
        dto.activityType === 'ORGANIC_MANURE_APPLICATION') &&
      (!dto.productOrMaterialName ||
        dto.productOrMaterialName.trim().length === 0)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_ACTIVITY_MATERIAL_REQUIRED',
        title: 'Enter Fertilizer or Manure Name',
        farmerFriendlyDetail:
          'Please enter the name of the fertilizer or organic manure applied.',
      });
    }

    if (
      (dto.activityType === 'PEST_CONTROL' ||
        dto.activityType === 'DISEASE_MANAGEMENT') &&
      !dto.pestOrDiseaseName?.trim() &&
      !dto.productOrMaterialName?.trim() &&
      !dto.descriptionNotes?.trim()
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PEST_DISEASE_DETAILS_REQUIRED',
        title: 'Enter Pest/Disease or Treatment Name',
        farmerFriendlyDetail:
          'Please mention the pest/disease observed or the product used.',
      });
    }
  }

  public async recordFarmActivity(
    actor: RequestActorContext,
    dto: CreateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const isFarmWide =
      dto.activityScope === 'FARM_WIDE' ||
      ((dto.plotId === undefined || dto.plotId === null || dto.plotId.trim() === '') &&
        Boolean(dto.farmId && dto.farmId.trim() !== ''));

    const activityScope: FarmActivityScope = isFarmWide
      ? 'FARM_WIDE'
      : 'PLOT_SPECIFIC';

    const cleanFarmIdInput =
      dto.farmId && dto.farmId.trim() !== ''
        ? this.assertUuid(dto.farmId, 'farm')
        : null;
    const cleanPlotId = isFarmWide
      ? null
      : this.assertUuid(dto.plotId ?? undefined, 'cultivation plot');
    const cleanCropCycleId =
      !isFarmWide && dto.cropCycleId && dto.cropCycleId.trim() !== ''
        ? this.assertUuid(dto.cropCycleId, 'crop cycle')
        : null;

    if (isFarmWide && !cleanFarmIdInput) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID_IDENTIFIER',
        title: 'Select Farm for Farm-Wide Activity',
        farmerFriendlyDetail:
          'Please select a farm when recording a farm-wide activity.',
      });
    }

    const activityDate = this.assertValidIsoDate(
      dto.activityDate,
      'activity date'
    );
    this.validateTypeSpecificActivityInputs(dto);

    const activityAtIso =
      dto.activityTimeIso && !Number.isNaN(Date.parse(dto.activityTimeIso))
        ? new Date(dto.activityTimeIso).toISOString()
        : `${activityDate}T08:00:00.000Z`;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      let resolvedFarmId: string;
      let resolvedParcelId: string | null = null;
      let resolvedPlotId: string | null = null;
      let resolvedCropCycleId: string | null = null;
      let auditTargetLabel: string;

      if (isFarmWide) {
        const farmRes = await tx.query<{ id: string; display_alias: string }>(
          `SELECT id, display_alias FROM public.farms
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanFarmIdInput]
        );
        const farmRow = farmRes.rows[0];
        if (!farmRow) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_FARM_NOT_FOUND',
            title: 'Farm Not Found',
            farmerFriendlyDetail:
              'The selected farm could not be found in your workspace.',
          });
        }
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          farmRow.id,
          'RECORD_OPERATIONAL_ACTIVITY'
        );
        resolvedFarmId = farmRow.id;
        resolvedParcelId = null;
        resolvedPlotId = null;
        resolvedCropCycleId = null;
        auditTargetLabel = `farm "${farmRow.display_alias}" (farm-wide)`;
      } else {
        const plotRes = await tx.query<{
          id: string;
          farm_id: string;
          land_parcel_id: string;
          display_alias: string;
        }>(
          `SELECT id, farm_id, land_parcel_id, display_alias
           FROM public.plots
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanPlotId]
        );
        const plotRow = plotRes.rows[0];
        if (
          !plotRow ||
          (cleanFarmIdInput && plotRow.farm_id !== cleanFarmIdInput)
        ) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PLOT_NOT_FOUND',
            title: 'Cultivation Plot Not Found',
            farmerFriendlyDetail:
              'The selected cultivation plot could not be found in this farm.',
          });
        }

        await this.assertFarmOperationalAccess(
          tx,
          actor,
          plotRow.farm_id,
          'RECORD_OPERATIONAL_ACTIVITY'
        );

        resolvedFarmId = plotRow.farm_id;
        resolvedParcelId = plotRow.land_parcel_id;
        resolvedPlotId = plotRow.id;

        if (cleanCropCycleId) {
          const cycleRes = await tx.query<CropCycleRow>(
            `SELECT * FROM public.crop_cycles
             WHERE tenant_id = $1::UUID AND id = $2::UUID`,
            [actor.tenantId, cleanCropCycleId]
          );
          const cycle = cycleRes.rows[0];
          if (!cycle || cycle.plot_id !== cleanPlotId) {
            throwFarmerDomainError({
              status: HttpStatus.NOT_FOUND,
              errorCode: 'ERR_CROP_CYCLE_NOT_FOUND_ON_PLOT',
              title: 'Crop Cycle Not Found on Plot',
              farmerFriendlyDetail:
                'The selected crop cycle could not be found on this cultivation plot.',
            });
          }

          if (cycle.lifecycle_status === 'CANCELLED') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_CROP_CYCLE_CANCELLED_NO_ACTIVITIES',
              title: 'Cannot Record Activity on Cancelled Crop',
              farmerFriendlyDetail:
                'This crop cycle was cancelled. Please select an active or planned crop cycle.',
            });
          }
          resolvedCropCycleId = cycle.id;
          auditTargetLabel = `crop "${cycle.crop_name}" on plot "${plotRow.display_alias}"`;
        } else {
          resolvedCropCycleId = null;
          auditTargetLabel = `plot "${plotRow.display_alias}"`;
        }
      }

      // Offline-First Idempotency Check: if clientActivityId already exists in this tenant, return existing record
      const clientActivityId =
        dto.clientActivityId?.trim() || `act-${generateUuidV7()}`;
      const existingActRes = await tx.query<FarmActivityRow>(
        `SELECT * FROM public.farm_activities
         WHERE tenant_id = $1::UUID AND client_activity_id = $2`,
        [actor.tenantId, clientActivityId]
      );
      if (existingActRes.rows[0]) {
        const existingActivityId = existingActRes.rows[0].id;
        if (dto.photos && dto.photos.length > 0) {
          for (const photoInput of dto.photos) {
            await this.uploadAndPersistActivityPhoto(
              tx,
              actor,
              existingActivityId,
              photoInput
            );
          }
        }
        const existingPhotos = await this.loadActivityPhotos(
          tx,
          actor.tenantId,
          existingActivityId
        );
        const mappedExisting = this.mapFarmActivityRowToDto(
          existingActRes.rows[0],
          existingPhotos,
          actor.locale,
          true
        );
        const baseFeedback = buildFarmerFeedback(
          'FARM_ACTIVITY_RECORDED_SUCCESS',
          actor.locale
        );
        return {
          ...mappedExisting,
          feedback:
            existingPhotos.length > 0 && actor.locale === 'en'
              ? {
                  ...baseFeedback,
                  message:
                    'Activity saved successfully. Photo uploaded successfully.',
                }
              : baseFeedback,
        };
      }

      // GC-03 Rapid Duplicate Activity Submission Guard (within 60 seconds with identical payload)
      const normalizedQty =
        dto.quantity !== undefined ? Number(dto.quantity.toFixed(3)) : null;
      const normalizedDuration =
        dto.durationHours !== undefined
          ? Number(dto.durationHours.toFixed(2))
          : null;
      const normalizedMaterial = dto.productOrMaterialName?.trim() || '';
      const normalizedNotes = dto.descriptionNotes?.trim() || '';

      const rapidDupRes = await tx.query<{ id: string }>(
        `SELECT id
         FROM public.farm_activities
         WHERE tenant_id = $1::UUID
           AND farm_id = $2::UUID
           AND plot_id IS NOT DISTINCT FROM $3::UUID
           AND crop_cycle_id IS NOT DISTINCT FROM $4::UUID
           AND activity_type = $5
           AND activity_date = $6::DATE
           AND COALESCE(quantity, -1) = COALESCE($7::NUMERIC, -1)
           AND COALESCE(duration_hours, -1) = COALESCE($8::NUMERIC, -1)
           AND UPPER(BTRIM(COALESCE(product_material_name, ''))) = UPPER(BTRIM($9))
           AND UPPER(BTRIM(COALESCE(description_notes, ''))) = UPPER(BTRIM($10))
           AND created_at >= clock_timestamp() - INTERVAL '60 seconds'
         LIMIT 1`,
        [
          actor.tenantId,
          resolvedFarmId,
          resolvedPlotId,
          resolvedCropCycleId,
          dto.activityType,
          activityDate,
          normalizedQty,
          normalizedDuration,
          normalizedMaterial,
          normalizedNotes,
        ]
      );
      if (rapidDupRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_ACTIVITY_SUBMISSION',
          title: 'Duplicate Activity Already Recorded',
          farmerFriendlyDetail:
            'This exact farming activity was just recorded moments ago. Duplicate submission prevented.',
        });
      }

      const activityId = generateUuidV7();
      const irrigationMethod: IrrigationMethodType | null =
        dto.activityType === 'IRRIGATION'
          ? (dto.irrigationMethod ?? 'DRIP')
          : (dto.irrigationMethod ?? null);

      const insertRes = await tx.query<FarmActivityRow>(
        `INSERT INTO public.farm_activities (
          id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id,
          activity_scope, client_activity_id, activity_type, activity_at, activity_date,
          description_notes, quantity, unit, product_material_name,
          application_dosage, application_method, irrigation_method,
          pest_or_disease_name, material_subtype, labour_count,
          duration_hours, cost_inr, sync_status, created_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
          $7, $8, $9, $10::TIMESTAMPTZ, $11::DATE,
          $12, $13, $14, $15,
          $16, $17, $18,
          $19, $20, $21,
          $22, $23, 'SYNCHRONIZED', $24::UUID
        )
        ON CONFLICT (tenant_id, client_activity_id) DO NOTHING
        RETURNING *`,
        [
          activityId,
          actor.tenantId,
          resolvedFarmId,
          resolvedParcelId,
          resolvedPlotId,
          resolvedCropCycleId,
          activityScope,
          clientActivityId,
          dto.activityType,
          activityAtIso,
          activityDate,
          dto.descriptionNotes?.trim() || null,
          dto.quantity !== undefined ? Number(dto.quantity.toFixed(3)) : null,
          dto.unit?.trim() || null,
          dto.productOrMaterialName?.trim() || null,
          dto.applicationDosage?.trim() || null,
          dto.applicationMethod?.trim() || null,
          irrigationMethod,
          dto.pestOrDiseaseName?.trim() || null,
          dto.materialSubtype?.trim() || null,
          dto.labourCount ?? null,
          dto.durationHours !== undefined
            ? Number(dto.durationHours.toFixed(2))
            : null,
          dto.costInr !== undefined ? Number(dto.costInr.toFixed(2)) : null,
          actor.userId,
        ]
      );

      if (!insertRes.rows[0]) {
        const concurrentExistingRes = await tx.query<FarmActivityRow>(
          `SELECT * FROM public.farm_activities
           WHERE tenant_id = $1::UUID AND client_activity_id = $2`,
          [actor.tenantId, clientActivityId]
        );
        const concurrentRow = concurrentExistingRes.rows[0];
        if (concurrentRow) {
          const existingPhotos = await this.loadActivityPhotos(
            tx,
            actor.tenantId,
            concurrentRow.id
          );
          const mappedConcurrent = this.mapFarmActivityRowToDto(
            concurrentRow,
            existingPhotos,
            actor.locale,
            true
          );
          return {
            ...mappedConcurrent,
            feedback: buildFarmerFeedback(
              'FARM_ACTIVITY_RECORDED_SUCCESS',
              actor.locale
            ),
          };
        }
      }

      // Process optional photo attachments via FILE_OBJECT_STORAGE port
      const savedPhotos: ActivityPhotoResponseDto[] = [];
      if (dto.photos && dto.photos.length > 0) {
        for (const photoInput of dto.photos) {
          const uploaded = await this.uploadAndPersistActivityPhoto(
            tx,
            actor,
            activityId,
            photoInput
          );
          if (!savedPhotos.some((p) => p.photoId === uploaded.photoId)) {
            savedPhotos.push(uploaded);
          }
        }
      }

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARM_ACTIVITY',
        entityId: activityId,
        actionType: 'FARM_ACTIVITY_RECORDED',
        summaryText: `Recorded ${dto.activityType} on ${auditTargetLabel}`,
        payload: {
          farmId: resolvedFarmId,
          plotId: resolvedPlotId,
          cropCycleId: resolvedCropCycleId,
          activityScope,
          activityType: dto.activityType,
          activityDate,
          photoCount: savedPhotos.length,
        },
      });

      if (this.notificationsReminders) {
        try {
          const actLabel = ACTIVITY_TYPE_LABELS[dto.activityType] ?? {
            en: dto.activityType,
            hi: dto.activityType,
            mr: dto.activityType,
          };
          const mappedCategory =
            dto.activityType === 'IRRIGATION'
              ? 'IRRIGATION_REMINDER'
              : dto.activityType === 'FERTILIZER_APPLICATION' ||
                  dto.activityType === 'ORGANIC_MANURE_APPLICATION'
                ? 'FERTILISER_NUTRIENT_REMINDER'
                : dto.activityType === 'PEST_CONTROL' ||
                    dto.activityType === 'DISEASE_MANAGEMENT' ||
                    dto.activityType === 'CROP_INSPECTION'
                  ? 'PEST_DISEASE_INSPECTION_REMINDER'
                  : dto.activityType === 'HARVEST'
                    ? 'HARVEST_READINESS_REMINDER'
                    : 'FARMING_ACTIVITY_REMINDER';
          const mappedType =
            dto.activityType === 'IRRIGATION'
              ? 'IRRIGATION_ACTIVITY_RECORDED'
              : dto.activityType === 'FERTILIZER_APPLICATION' ||
                  dto.activityType === 'ORGANIC_MANURE_APPLICATION'
                ? 'FERTILISER_ACTIVITY_RECORDED'
                : dto.activityType === 'PEST_CONTROL' ||
                    dto.activityType === 'DISEASE_MANAGEMENT' ||
                    dto.activityType === 'CROP_INSPECTION'
                  ? 'PEST_INSPECTION_ACTIVITY_RECORDED'
                  : 'FARM_ACTIVITY_RECORDED';

          await this.notificationsReminders.emitBusinessEventNotificationInTx(
            tx,
            {
              recipientTenantId: actor.tenantId,
              recipientUserId: actor.userId,
              recipientRole: 'FARMER',
              notificationType: mappedType,
              category: mappedCategory,
              priority: 'NORMAL',
              entityType: 'FARM_ACTIVITY',
              entityId: activityId,
              sourceEventType: 'FARM_ACTIVITY_RECORDED',
              titleKey: 'gc19.farm_activity.recorded.title',
              bodyKey: 'gc19.farm_activity.recorded.body',
              localizedTitle: {
                en: `Activity recorded: ${actLabel.en}`,
                hi: `कार्य दर्ज किया गया: ${actLabel.hi}`,
                mr: `शेतकाम नोंदवले: ${actLabel.mr}`,
              },
              localizedBody: {
                en: `${actLabel.en} was recorded on ${activityDate} (${auditTargetLabel}).`,
                hi: `${activityDate} को ${actLabel.hi} दर्ज किया गया (${auditTargetLabel})।`,
                mr: `${activityDate} रोजी ${actLabel.mr} नोंदवले गेले (${auditTargetLabel}).`,
              },
              previewText: `Recorded ${actLabel.en} on ${activityDate}.`,
              dedupKey: `gc19:farm_activity:${activityId}`,
              farmId: resolvedFarmId,
              plotId: resolvedPlotId,
              cropCycleId: resolvedCropCycleId,
              actionUrl: '/#notifications',
            }
          );
        } catch {
          // Non-fatal
        }
      }

      const mapped = this.mapFarmActivityRowToDto(
        insertRes.rows[0],
        savedPhotos,
        actor.locale,
        false
      );

      const baseFeedback = buildFarmerFeedback(
        'FARM_ACTIVITY_RECORDED_SUCCESS',
        actor.locale
      );

      return {
        ...mapped,
        feedback:
          savedPhotos.length > 0 && actor.locale === 'en'
            ? {
                ...baseFeedback,
                message:
                  'Activity saved successfully. Photo uploaded successfully.',
              }
            : baseFeedback,
      };
    });
  }

  private async uploadAndPersistActivityPhoto(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    activityId: string,
    photoInput: ActivityPhotoAttachmentInputDto
  ): Promise<ActivityPhotoResponseDto> {
    if (!photoInput.base64Content || photoInput.base64Content.trim() === '') {
      this.db.recordPhotoUploadAttempt();
      this.db.recordFailedPhotoUpload('ERR_PHOTO_CONTENT_EMPTY');
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PHOTO_CONTENT_EMPTY',
        title: 'Media File Is Empty',
        farmerFriendlyDetail:
          'Please select a valid photo (JPG, PNG, WebP) or MP4 video to attach.',
      });
    }

    const strippedBase64 = photoInput.base64Content
      .trim()
      .replace(/^data:[^;]+;base64,/, '');
    if (!strippedBase64) {
      this.db.recordPhotoUploadAttempt();
      this.db.recordFailedPhotoUpload('ERR_PHOTO_CONTENT_EMPTY');
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PHOTO_CONTENT_EMPTY',
        title: 'Media File Is Empty',
        farmerFriendlyDetail:
          'Please select a valid photo (JPG, PNG, WebP) or MP4 video to attach.',
      });
    }
    const contentBuffer = Buffer.from(strippedBase64, 'base64');
    return this.uploadAndPersistActivityMediaBinary(tx, actor, activityId, {
      fileName: photoInput.fileName,
      mimeType: photoInput.mimeType,
      contentBytes: new Uint8Array(contentBuffer),
      caption: photoInput.caption,
      durationSeconds: photoInput.durationSeconds,
      clientUploadId: photoInput.clientUploadId,
    });
  }

  private async uploadAndPersistActivityMediaBinary(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    activityId: string,
    mediaInput: {
      readonly fileName: string;
      readonly mimeType?: string | null;
      readonly contentBytes: Uint8Array;
      readonly caption?: string;
      readonly durationSeconds?: number | null;
      readonly clientUploadId?: string;
    }
  ): Promise<ActivityPhotoResponseDto> {
    this.db.recordPhotoUploadAttempt();
    const originalFileName = this.assertNonEmptyText(
      mediaInput.fileName,
      'media file name',
      160
    );

    const policy = this.getMediaUploadPolicy();
    const validation = validateActivityMediaFile({
      fileName: originalFileName,
      mimeType: mediaInput.mimeType,
      sizeBytes: mediaInput.contentBytes?.byteLength ?? 0,
      maxPhotoBytes: policy.maxPhotoBytes,
      maxVideoBytes: policy.maxVideoBytes,
    });

    if (!validation.valid) {
      this.db.recordFailedPhotoUpload(validation.errorCode);
      throwFarmerDomainError({
        status:
          validation.httpStatus === 413
            ? HttpStatus.PAYLOAD_TOO_LARGE
            : validation.httpStatus === 415
              ? HttpStatus.UNSUPPORTED_MEDIA_TYPE
              : HttpStatus.BAD_REQUEST,
        errorCode: validation.errorCode,
        title: validation.title,
        farmerFriendlyDetail: validation.farmerFriendlyDetail,
      });
    }

    const signatureCheck = validateActivityMediaSignature(
      mediaInput.contentBytes,
      validation.normalizedMimeType
    );
    if (!signatureCheck.valid) {
      this.db.recordFailedPhotoUpload('ERR_ACTIVITY_MEDIA_INVALID_SIGNATURE');
      throwFarmerDomainError({
        status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        errorCode: 'ERR_ACTIVITY_MEDIA_INVALID_SIGNATURE',
        title: 'Invalid Media File Format',
        farmerFriendlyDetail:
          validation.mediaKind === 'VIDEO'
            ? 'The selected file is not a valid MP4 video. Please record or select a standard MP4 (H.264/AAC) video.'
            : 'The selected file is not a valid JPG, PNG, or WebP image. Please choose a valid photo.',
      });
    }

    const normalizedDuration =
      typeof mediaInput.durationSeconds === 'number' &&
      Number.isFinite(mediaInput.durationSeconds) &&
      mediaInput.durationSeconds >= 0 &&
      mediaInput.durationSeconds <= 86400
        ? Math.round(mediaInput.durationSeconds * 100) / 100
        : null;

    const contentBytes = mediaInput.contentBytes;
    const sha256Checksum = createHash('sha256')
      .update(contentBytes)
      .digest('hex');

    const storagePort =
      this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');

    // Idempotency Check: if this exact media SHA-256 already exists on this activity, return it without creating a duplicate row
    const existingPhotoRes = await tx.query<ActivityPhotoRow>(
      `SELECT * FROM public.farm_activity_photos
       WHERE tenant_id = $1::UUID
         AND farm_activity_id = $2::UUID
         AND sha256_checksum = $3`,
      [actor.tenantId, activityId, sha256Checksum]
    );
    const existingRow = existingPhotoRes.rows[0];
    if (existingRow) {
      const presigned = await storagePort.createPresignedUrl({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey: existingRow.storage_object_key,
        operation: 'GET',
        expiresInSeconds: 900,
      });
      let existingCustomMeta: Record<string, string> | undefined;
      try {
        const head = await storagePort.headObject({
          tenantId: actor.tenantId,
          bucketPurpose: 'MEDIA_EVIDENCE',
          objectKey: existingRow.storage_object_key,
        });
        existingCustomMeta = head.customMetadata;
      } catch {
        existingCustomMeta = undefined;
      }
      const parsedMeta = this.parseCustomMediaMetadata(existingCustomMeta);
      const existingMediaKind = getActivityMediaKind(existingRow.mime_type);
      const sizeNum = Number(existingRow.size_bytes);
      return {
        photoId: existingRow.id,
        activityId: existingRow.farm_activity_id,
        fileName: existingRow.file_name,
        originalFileName: parsedMeta.originalFileName ?? existingRow.file_name,
        mimeType: existingRow.mime_type,
        mediaType: existingMediaKind,
        sizeBytes: sizeNum,
        fileSizeBytes: sizeNum,
        durationSeconds: parsedMeta.durationSeconds ?? normalizedDuration,
        uploadStatus: parsedMeta.uploadStatus,
        bucketName: 'krishisetu-media',
        objectKey: existingRow.storage_object_key,
        storageReference: existingRow.scoped_object_key,
        sha256Checksum: existingRow.sha256_checksum,
        caption: existingRow.caption,
        presignedDownloadUrl: presigned.presignedUrl,
        presignedExpiresInSeconds: presigned.expiresInSeconds,
        contentUrl: `/api/v1/activities/${existingRow.farm_activity_id}/photos/${existingRow.id}/content`,
        streamUrl: `/api/v1/activities/${existingRow.farm_activity_id}/media/${existingRow.id}/stream`,
        previewDataUrl:
          existingMediaKind === 'IMAGE'
            ? `data:${existingRow.mime_type};base64,${Buffer.from(contentBytes).toString('base64')}`
            : undefined,
        createdAtIso: new Date(existingRow.created_at).toISOString(),
      };
    }

    const photoId = generateUuidV7();
    const safeFileName = originalFileName
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 160);
    const objectKey = `activities/${activityId}/${photoId}-${safeFileName}`;

    try {
      const storageMetadataMap: Record<string, string> = {
        activityId,
        uploadedByUserId: actor.userId,
        mediaType: validation.mediaKind,
        originalFileName,
        uploadStatus: 'COMPLETED',
      };
      if (normalizedDuration !== null) {
        storageMetadataMap.durationSeconds = String(normalizedDuration);
      }
      if (mediaInput.clientUploadId && mediaInput.clientUploadId.trim()) {
        storageMetadataMap.clientUploadId = mediaInput.clientUploadId
          .trim()
          .slice(0, 96);
      }

      const storageMeta = await storagePort.putObject({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        content: contentBytes,
        mimeType: validation.normalizedMimeType,
        expectedSha256: sha256Checksum,
        idempotencyKey: `act-media-${activityId}-${sha256Checksum}`,
        metadata: storageMetadataMap,
      });

      const presigned = await storagePort.createPresignedUrl({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        operation: 'GET',
        expiresInSeconds: 900, // 15-minute short-lived TTL (no unrestricted permanent URL)
      });

      const insertPhotoRes = await tx.query<{ created_at: Date | string }>(
        `INSERT INTO public.farm_activity_photos (
          id, tenant_id, farm_activity_id, storage_object_key, scoped_object_key,
          file_name, mime_type, size_bytes, sha256_checksum, caption, uploaded_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4, $5,
          $6, $7, $8, $9, $10, $11::UUID
        ) RETURNING created_at`,
        [
          photoId,
          actor.tenantId,
          activityId,
          objectKey,
          storageMeta.scopedObjectKey,
          safeFileName,
          validation.normalizedMimeType,
          storageMeta.sizeBytes,
          sha256Checksum,
          mediaInput.caption?.trim().slice(0, 255) || null,
          actor.userId,
        ]
      );

      return {
        photoId,
        activityId,
        fileName: safeFileName,
        originalFileName,
        mimeType: validation.normalizedMimeType,
        mediaType: validation.mediaKind,
        sizeBytes: storageMeta.sizeBytes,
        fileSizeBytes: storageMeta.sizeBytes,
        durationSeconds: normalizedDuration,
        uploadStatus: 'COMPLETED',
        bucketName: 'krishisetu-media',
        objectKey,
        storageReference: storageMeta.scopedObjectKey,
        sha256Checksum,
        caption: mediaInput.caption?.trim().slice(0, 255) || null,
        presignedDownloadUrl: presigned.presignedUrl,
        presignedExpiresInSeconds: presigned.expiresInSeconds,
        contentUrl: `/api/v1/activities/${activityId}/photos/${photoId}/content`,
        streamUrl: `/api/v1/activities/${activityId}/media/${photoId}/stream`,
        previewDataUrl:
          validation.mediaKind === 'IMAGE'
            ? `data:${validation.normalizedMimeType};base64,${Buffer.from(contentBytes).toString('base64')}`
            : undefined,
        createdAtIso: new Date(
          insertPhotoRes.rows[0].created_at
        ).toISOString(),
      };
    } catch (err) {
      if (err instanceof IntegrationAdapterError) {
        this.db.recordFailedPhotoUpload(err.errorCode);
        throwFarmerDomainError({
          status:
            err.httpStatusEquivalent === 415
              ? HttpStatus.UNSUPPORTED_MEDIA_TYPE
              : err.httpStatusEquivalent === 413
                ? HttpStatus.PAYLOAD_TOO_LARGE
                : HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: err.errorCode,
          title:
            validation.mediaKind === 'VIDEO'
              ? 'Video Upload Rejected'
              : 'Photo Upload Rejected',
          farmerFriendlyDetail:
            validation.mediaKind === 'VIDEO'
              ? 'Please attach a valid MP4 video within the permitted file size limit.'
              : 'Please attach a valid JPEG, PNG, or WebP photo within the permitted file size limit.',
        });
      }
      this.db.recordFailedPhotoUpload('ERR_PHOTO_UPLOAD_FAILED');
      throw err;
    }
  }

  private async loadActivityPhotos(
    tx: TenantTransactionClient,
    tenantId: string,
    activityId: string
  ): Promise<ActivityPhotoResponseDto[]> {
    const res = await tx.query<ActivityPhotoRow>(
      `SELECT fap.*
       FROM public.farm_activity_photos fap
       WHERE fap.tenant_id = $1::UUID
         AND fap.farm_activity_id = $2::UUID
         AND NOT EXISTS (
           SELECT 1
           FROM public.domain_audit_events dae
           WHERE dae.tenant_id = fap.tenant_id
             AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
             AND dae.entity_id = fap.id
             AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
         )
       ORDER BY fap.created_at ASC`,
      [tenantId, activityId]
    );

    if (res.rows.length === 0) {
      return [];
    }

    const storagePort =
      this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');
    const items: ActivityPhotoResponseDto[] = [];

    for (const r of res.rows) {
      const mediaKind = getActivityMediaKind(r.mime_type);
      const presigned = await storagePort.createPresignedUrl({
        tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey: r.storage_object_key,
        operation: 'GET',
        expiresInSeconds: 900,
      });

      let previewDataUrl: string | undefined;
      let customMeta: Record<string, string> | undefined;

      if (mediaKind === 'VIDEO') {
        // Do NOT base64-inline video payloads into timeline JSON responses; load metadata only
        try {
          const head = await storagePort.headObject({
            tenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey: r.storage_object_key,
          });
          customMeta = head.customMetadata;
        } catch {
          const recovered = await this.db.recoverObjectBinaryIfMissing(
            r.scoped_object_key
          );
          if (recovered) {
            try {
              const head = await storagePort.headObject({
                tenantId,
                bucketPurpose: 'MEDIA_EVIDENCE',
                objectKey: r.storage_object_key,
              });
              customMeta = head.customMetadata;
            } catch {
              customMeta = undefined;
            }
          }
        }
      } else {
        try {
          const storedObj = await storagePort.getObject({
            tenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey: r.storage_object_key,
          });
          customMeta = storedObj.metadata.customMetadata;
          const base64Str = Buffer.from(storedObj.content).toString('base64');
          previewDataUrl = `data:${r.mime_type};base64,${base64Str}`;
        } catch {
          const recovered = await this.db.recoverObjectBinaryIfMissing(
            r.scoped_object_key
          );
          if (recovered) {
            try {
              await storagePort.putObject({
                tenantId,
                bucketPurpose: 'MEDIA_EVIDENCE',
                objectKey: r.storage_object_key,
                content: recovered,
                mimeType: r.mime_type,
                expectedSha256: r.sha256_checksum.trim(),
                idempotencyKey: `recover-${r.id}`,
              });
            } catch {
              // Ignore cache re-population error
            }
            const base64Str = Buffer.from(recovered).toString('base64');
            previewDataUrl = `data:${r.mime_type};base64,${base64Str}`;
          } else {
            previewDataUrl = undefined;
          }
        }
      }

      const parsedMeta = this.parseCustomMediaMetadata(customMeta);
      const sizeNum = Number(r.size_bytes);
      items.push({
        photoId: r.id,
        activityId: r.farm_activity_id,
        fileName: r.file_name,
        originalFileName: parsedMeta.originalFileName ?? r.file_name,
        mimeType: r.mime_type,
        mediaType: mediaKind,
        sizeBytes: sizeNum,
        fileSizeBytes: sizeNum,
        durationSeconds: parsedMeta.durationSeconds,
        uploadStatus: parsedMeta.uploadStatus,
        bucketName: 'krishisetu-media',
        objectKey: r.storage_object_key,
        storageReference: r.scoped_object_key,
        sha256Checksum: r.sha256_checksum,
        caption: r.caption,
        presignedDownloadUrl: presigned.presignedUrl,
        presignedExpiresInSeconds: presigned.expiresInSeconds,
        contentUrl: `/api/v1/activities/${r.farm_activity_id}/photos/${r.id}/content`,
        streamUrl: `/api/v1/activities/${r.farm_activity_id}/media/${r.id}/stream`,
        previewDataUrl,
        createdAtIso: new Date(r.created_at).toISOString(),
      });
    }

    return items;
  }

  /**
   * GC-02 / GC-06: Upload or retry uploading a photo or video to an existing farm activity via JSON payload.
   * Idempotent by `(tenant_id, farm_activity_id, sha256_checksum)`.
   */
  public async uploadPhotoToExistingActivity(
    actor: RequestActorContext,
    activityId: string,
    photoInput: ActivityPhotoAttachmentInputDto
  ): Promise<
    ActivityPhotoResponseDto & {
      readonly feedback?: ReturnType<typeof buildFarmerFeedback>;
    }
  > {
    const cleanActivityId = this.assertUuid(activityId, 'farming activity');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actRes = await tx.query<FarmActivityRow>(
        `SELECT fa.*
         FROM public.farm_activities fa
         WHERE fa.tenant_id = $1::UUID
           AND fa.id = $2::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fa.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY'
               AND dae.entity_id = fa.id
               AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
           )`,
        [actor.tenantId, cleanActivityId]
      );
      const act = actRes.rows[0];
      if (!act) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
          title: 'Farming Activity Not Found',
          farmerFriendlyDetail:
            'The requested farming activity could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        act.farm_id,
        'RECORD_OPERATIONAL_ACTIVITY'
      );

      const uploaded = await this.uploadAndPersistActivityPhoto(
        tx,
        actor,
        cleanActivityId,
        photoInput
      );

      return {
        ...uploaded,
        feedback: buildFarmerFeedback(
          'ACTIVITY_PHOTO_UPLOADED_SUCCESS',
          actor.locale
        ),
      };
    });
  }

  /**
   * GC-06: Direct binary media upload (MP4 video or JPEG/PNG/WebP photo) without base64 JSON inflation.
   * Enforces tenant RLS, farm operational write access, MIME/extension/signature validation, size limits,
   * durable FILE_OBJECT_STORAGE + storage_object_blobs persistence, and SHA-256 retry idempotency.
   */
  public async uploadBinaryMediaToExistingActivity(
    actor: RequestActorContext,
    activityId: string,
    mediaInput: {
      readonly fileName: string;
      readonly mimeType?: string | null;
      readonly contentBytes: Uint8Array;
      readonly caption?: string;
      readonly durationSeconds?: number | null;
      readonly clientUploadId?: string;
    }
  ): Promise<
    ActivityPhotoResponseDto & {
      readonly feedback?: ReturnType<typeof buildFarmerFeedback>;
    }
  > {
    const cleanActivityId = this.assertUuid(activityId, 'farming activity');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actRes = await tx.query<FarmActivityRow>(
        `SELECT fa.*
         FROM public.farm_activities fa
         WHERE fa.tenant_id = $1::UUID
           AND fa.id = $2::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fa.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY'
               AND dae.entity_id = fa.id
               AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
           )`,
        [actor.tenantId, cleanActivityId]
      );
      const act = actRes.rows[0];
      if (!act) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
          title: 'Farming Activity Not Found',
          farmerFriendlyDetail:
            'The requested farming activity could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        act.farm_id,
        'RECORD_OPERATIONAL_ACTIVITY'
      );

      const uploaded = await this.uploadAndPersistActivityMediaBinary(
        tx,
        actor,
        cleanActivityId,
        mediaInput
      );

      return {
        ...uploaded,
        feedback: buildFarmerFeedback(
          'ACTIVITY_PHOTO_UPLOADED_SUCCESS',
          actor.locale
        ),
      };
    });
  }

  /**
   * GC-06: Mints a short-lived (5-minute) HMAC-SHA256 signed playback token scoped strictly
   * to the verified user, active session, tenant, activity, and media attachment so mobile/web
   * `<video>` elements can stream authenticated byte ranges without exposing the session bearer token.
   */
  public async mintActivityMediaPlaybackToken(
    actor: RequestActorContext,
    activityId: string,
    mediaId: string
  ): Promise<ActivityMediaPlaybackTokenResponseDto> {
    const cleanActivityId = this.assertUuid(activityId, 'farming activity');
    const cleanMediaId = this.assertUuid(mediaId, 'activity media');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actRes = await tx.query<{ id: string; farm_id: string }>(
        `SELECT fa.id, fa.farm_id
         FROM public.farm_activities fa
         WHERE fa.tenant_id = $1::UUID
           AND fa.id = $2::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fa.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY'
               AND dae.entity_id = fa.id
               AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
           )`,
        [actor.tenantId, cleanActivityId]
      );
      const act = actRes.rows[0];
      if (!act) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
          title: 'Farming Activity Not Found',
          farmerFriendlyDetail:
            'The requested farming activity could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        act.farm_id,
        'VIEW_OPERATIONAL'
      );

      const mediaRes = await tx.query<ActivityPhotoRow>(
        `SELECT fap.*
         FROM public.farm_activity_photos fap
         WHERE fap.tenant_id = $1::UUID
           AND fap.farm_activity_id = $2::UUID
           AND fap.id = $3::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fap.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
               AND dae.entity_id = fap.id
               AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
           )`,
        [actor.tenantId, cleanActivityId, cleanMediaId]
      );
      const media = mediaRes.rows[0];
      if (!media) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ACTIVITY_PHOTO_NOT_FOUND',
          title: 'Activity Media Not Found',
          farmerFriendlyDetail:
            'The requested activity media attachment could not be found or has been deleted.',
        });
      }

      const storagePort =
        this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');
      let customMeta: Record<string, string> | undefined;
      try {
        const head = await storagePort.headObject({
          tenantId: actor.tenantId,
          bucketPurpose: 'MEDIA_EVIDENCE',
          objectKey: media.storage_object_key,
        });
        customMeta = head.customMetadata;
      } catch {
        customMeta = undefined;
      }
      const parsedMeta = this.parseCustomMediaMetadata(customMeta);

      const payload: MediaPlaybackTokenPayload = {
        v: 1,
        tid: actor.tenantId,
        uid: actor.userId,
        sid: actor.sessionId ?? null,
        aid: cleanActivityId,
        mid: cleanMediaId,
        loc: actor.locale,
        exp: Date.now() + PLAYBACK_TOKEN_TTL_SECONDS * 1000,
      };
      const encodedPayload = Buffer.from(
        JSON.stringify(payload),
        'utf8'
      ).toString('base64url');
      const signature = createHmac('sha256', this.getPlaybackSigningKey())
        .update(encodedPayload, 'utf8')
        .digest('base64url');
      const playbackToken = `${encodedPayload}.${signature}`;

      return {
        mediaId: media.id,
        activityId: media.farm_activity_id,
        fileName: parsedMeta.originalFileName ?? media.file_name,
        mimeType: media.mime_type,
        mediaType: getActivityMediaKind(media.mime_type),
        sizeBytes: Number(media.size_bytes),
        durationSeconds: parsedMeta.durationSeconds,
        playbackToken,
        streamUrl: `/api/v1/activities/${media.farm_activity_id}/media/${media.id}/stream?pt=${encodeURIComponent(playbackToken)}`,
        expiresInSeconds: PLAYBACK_TOKEN_TTL_SECONDS,
      };
    });
  }

  /**
   * GC-06: Verifies a short-lived HMAC-signed playback token, enforces exact activity/media binding,
   * expiry, and checks live `public.auth_sessions` status so signed-out users lose playback immediately.
   */
  public async verifyActivityMediaPlaybackToken(
    playbackToken: string,
    expectedActivityId: string,
    expectedMediaId: string
  ): Promise<RequestActorContext> {
    const cleanToken = (playbackToken ?? '').trim();
    const parts = cleanToken.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Media Access Denied',
        farmerFriendlyDetail:
          'Your media playback authorization is invalid. Please refresh and sign in again.',
      });
    }

    const [encodedPayload, providedSig] = parts;
    const expectedSig = createHmac('sha256', this.getPlaybackSigningKey())
      .update(encodedPayload, 'utf8')
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Media Access Denied',
        farmerFriendlyDetail:
          'Your media playback authorization could not be verified.',
      });
    }

    let payload: MediaPlaybackTokenPayload;
    try {
      payload = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8')
      ) as MediaPlaybackTokenPayload;
    } catch {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Media Access Denied',
        farmerFriendlyDetail:
          'Your media playback authorization could not be parsed.',
      });
    }

    if (
      payload.v !== 1 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_EXPIRED',
        title: 'Media Link Expired',
        farmerFriendlyDetail:
          'This secure media playback link has expired. Tap play again to refresh.',
      });
    }

    if (
      payload.aid !== expectedActivityId.trim() ||
      payload.mid !== expectedMediaId.trim()
    ) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_SCOPE_MISMATCH',
        title: 'Media Access Denied',
        farmerFriendlyDetail:
          'This playback token is not authorized for the requested media item.',
      });
    }

    if (
      this.revokedMediaIds.has(payload.mid) ||
      this.revokedActivityIds.has(payload.aid)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_ACTIVITY_MEDIA_DELETED',
        title: 'Media Deleted',
        farmerFriendlyDetail:
          'This media attachment has been deleted and is no longer available.',
      });
    }

    if (payload.sid) {
      const sessionRes = await this.db.queryAsAppUser<{
        id: string;
        active_tenant_id: string;
        active_user_id: string;
        expires_at: Date | string;
        revoked_at: Date | string | null;
      }>(
        `SELECT id, active_tenant_id, active_user_id, expires_at, revoked_at
         FROM public.auth_sessions
         WHERE id = $1::UUID`,
        [payload.sid]
      );
      const liveSession = sessionRes.rows[0];
      if (
        !liveSession ||
        liveSession.revoked_at ||
        new Date(liveSession.expires_at).getTime() <= Date.now() ||
        liveSession.active_tenant_id !== payload.tid ||
        liveSession.active_user_id !== payload.uid
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNAUTHORIZED,
          errorCode: 'ERR_AUTH_SESSION_REVOKED',
          title: 'Session Expired',
          farmerFriendlyDetail:
            'Your session is no longer active. Please sign in again to view this media.',
        });
      }
    }

    return {
      tenantId: payload.tid,
      userId: payload.uid,
      locale: payload.loc,
      sessionId: payload.sid ?? undefined,
    };
  }

  /**
   * GC-06: Authenticated binary media retrieval (for full-resolution photos and HTTP Range video streaming)
   * with automatic Cloud Run recovery from `public.storage_object_blobs` and SHA-256 verification.
   */
  public async getActivityMediaBinary(
    actor: RequestActorContext,
    activityId: string,
    mediaId: string
  ): Promise<{
    readonly photoId: string;
    readonly activityId: string;
    readonly farmActivityId: string;
    readonly fileName: string;
    readonly originalFileName: string;
    readonly mimeType: string;
    readonly mediaType: 'IMAGE' | 'VIDEO';
    readonly sizeBytes: number;
    readonly fileSizeBytes: number;
    readonly durationSeconds: number | null;
    readonly uploadStatus: 'COMPLETED' | 'PENDING' | 'FAILED';
    readonly sha256Checksum: string;
    readonly sha256Verified: boolean;
    readonly storageObjectKey: string;
    readonly scopedObjectKey: string;
    readonly caption: string | null;
    readonly binaryBuffer: Buffer;
    readonly createdAtIso: string;
  }> {
    const cleanActivityId = this.assertUuid(activityId, 'farming activity');
    const cleanPhotoId = this.assertUuid(mediaId, 'activity media');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actRes = await tx.query<{ id: string; farm_id: string }>(
        `SELECT fa.id, fa.farm_id
         FROM public.farm_activities fa
         WHERE fa.tenant_id = $1::UUID
           AND fa.id = $2::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fa.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY'
               AND dae.entity_id = fa.id
               AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
           )`,
        [actor.tenantId, cleanActivityId]
      );
      const act = actRes.rows[0];
      if (!act) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
          title: 'Farming Activity Not Found',
          farmerFriendlyDetail:
            'The requested farming activity could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        act.farm_id,
        'VIEW_OPERATIONAL'
      );

      const photoRes = await tx.query<ActivityPhotoRow>(
        `SELECT fap.*
         FROM public.farm_activity_photos fap
         WHERE fap.tenant_id = $1::UUID
           AND fap.farm_activity_id = $2::UUID
           AND fap.id = $3::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fap.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
               AND dae.entity_id = fap.id
               AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
           )`,
        [actor.tenantId, cleanActivityId, cleanPhotoId]
      );
      const photo = photoRes.rows[0];
      if (!photo) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ACTIVITY_PHOTO_NOT_FOUND',
          title: 'Activity Media Not Found',
          farmerFriendlyDetail:
            'The requested activity media attachment could not be found or has been deleted.',
        });
      }

      const storagePort =
        this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');
      const expectedSha256 = photo.sha256_checksum.trim().toLowerCase();
      let contentBytes: Uint8Array | null = null;
      let customMeta: Record<string, string> | undefined;

      try {
        const storedObj = await storagePort.getObject({
          tenantId: actor.tenantId,
          bucketPurpose: 'MEDIA_EVIDENCE',
          objectKey: photo.storage_object_key,
        });
        contentBytes = storedObj.content;
        customMeta = storedObj.metadata.customMetadata;
      } catch {
        const recovered = await this.db.recoverObjectBinaryIfMissing(
          photo.scoped_object_key
        );
        if (recovered) {
          contentBytes = recovered;
          try {
            const head = await storagePort.headObject({
              tenantId: actor.tenantId,
              bucketPurpose: 'MEDIA_EVIDENCE',
              objectKey: photo.storage_object_key,
            });
            customMeta = head.customMetadata;
          } catch {
            try {
              await storagePort.putObject({
                tenantId: actor.tenantId,
                bucketPurpose: 'MEDIA_EVIDENCE',
                objectKey: photo.storage_object_key,
                content: recovered,
                mimeType: photo.mime_type,
                expectedSha256,
                idempotencyKey: `recover-${photo.id}`,
              });
            } catch {
              // Ignore cache re-population error
            }
          }
        }
      }

      if (!contentBytes || contentBytes.byteLength === 0) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_STORAGE_OBJECT_BINARY_MISSING',
          title: 'Media Binary Missing from Object Storage',
          farmerFriendlyDetail:
            'The attachment record exists, but its binary could not be located in object storage or the recovery vault.',
        });
      }

      let computedSha256 = createHash('sha256')
        .update(contentBytes)
        .digest('hex')
        .toLowerCase();

      if (computedSha256 !== expectedSha256) {
        const recovered = await this.db.recoverObjectBinaryIfMissing(
          photo.scoped_object_key
        );
        if (recovered) {
          const recoveredSha = createHash('sha256')
            .update(recovered)
            .digest('hex')
            .toLowerCase();
          if (recoveredSha === expectedSha256) {
            contentBytes = recovered;
            computedSha256 = recoveredSha;
          }
        }
      }

      if (computedSha256 !== expectedSha256) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_STORAGE_CHECKSUM_MISMATCH',
          title: 'Media Checksum Verification Failed',
          farmerFriendlyDetail:
            'The stored media binary failed SHA-256 integrity verification against its recorded database checksum.',
        });
      }

      const parsedMeta = this.parseCustomMediaMetadata(customMeta);
      const sizeNum = Number(photo.size_bytes);
      const binaryBuffer = Buffer.from(contentBytes);

      return {
        photoId: photo.id,
        activityId: photo.farm_activity_id,
        farmActivityId: photo.farm_activity_id,
        fileName: photo.file_name,
        originalFileName: parsedMeta.originalFileName ?? photo.file_name,
        mimeType: photo.mime_type,
        mediaType: getActivityMediaKind(photo.mime_type),
        sizeBytes: sizeNum,
        fileSizeBytes: sizeNum,
        durationSeconds: parsedMeta.durationSeconds,
        uploadStatus: parsedMeta.uploadStatus,
        sha256Checksum: photo.sha256_checksum,
        sha256Verified: computedSha256 === expectedSha256,
        storageObjectKey: photo.storage_object_key,
        scopedObjectKey: photo.scoped_object_key,
        caption: photo.caption,
        binaryBuffer,
        createdAtIso: new Date(photo.created_at).toISOString(),
      };
    });
  }

  /**
   * GC-02 / GC-05 / GC-06: Authenticated JSON + base64 retrieval of persisted activity photo/media content.
   */
  public async getActivityPhotoContent(
    actor: RequestActorContext,
    activityId: string,
    photoId: string
  ): Promise<{
    readonly photoId: string;
    readonly activityId: string;
    readonly farmActivityId: string;
    readonly fileName: string;
    readonly originalFileName: string;
    readonly mimeType: string;
    readonly mediaType: 'IMAGE' | 'VIDEO';
    readonly sizeBytes: number;
    readonly fileSizeBytes: number;
    readonly durationSeconds: number | null;
    readonly uploadStatus: 'COMPLETED' | 'PENDING' | 'FAILED';
    readonly sha256Checksum: string;
    readonly sha256Verified: boolean;
    readonly storageObjectKey: string;
    readonly scopedObjectKey: string;
    readonly caption: string | null;
    readonly base64Content: string;
    readonly dataUrl: string;
    readonly createdAtIso: string;
  }> {
    const media = await this.getActivityMediaBinary(actor, activityId, photoId);
    const base64Content = media.binaryBuffer.toString('base64');

    return {
      photoId: media.photoId,
      activityId: media.activityId,
      farmActivityId: media.farmActivityId,
      fileName: media.fileName,
      originalFileName: media.originalFileName,
      mimeType: media.mimeType,
      mediaType: media.mediaType,
      sizeBytes: media.sizeBytes,
      fileSizeBytes: media.fileSizeBytes,
      durationSeconds: media.durationSeconds,
      uploadStatus: media.uploadStatus,
      sha256Checksum: media.sha256Checksum,
      sha256Verified: media.sha256Verified,
      storageObjectKey: media.storageObjectKey,
      scopedObjectKey: media.scopedObjectKey,
      caption: media.caption,
      base64Content,
      dataUrl: `data:${media.mimeType};base64,${base64Content}`,
      createdAtIso: media.createdAtIso,
    };
  }

  public async getFarmActivityById(
    actor: RequestActorContext,
    activityId: string
  ): Promise<FarmActivityResponseDto> {
    const cleanId = this.assertUuid(activityId, 'farming activity');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<FarmActivityRow>(
        `SELECT fa.*
         FROM public.farm_activities fa
         WHERE fa.tenant_id = $1::UUID
           AND fa.id = $2::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fa.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY'
               AND dae.entity_id = fa.id
               AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
           )`,
        [actor.tenantId, cleanId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
          title: 'Farming Activity Not Found',
          farmerFriendlyDetail:
            'The requested farming activity could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        row.farm_id,
        'VIEW_OPERATIONAL'
      );

      const photos = await this.loadActivityPhotos(tx, actor.tenantId, cleanId);
      return this.mapFarmActivityRowToDto(row, photos, actor.locale, false);
    });
  }

  public async listFarmActivities(
    actor: RequestActorContext,
    filters: FarmActivityFilterQueryDto = {}
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const safePage = Math.max(1, filters.page ?? 1);
    const safePageSize = Math.min(500, Math.max(1, filters.pageSize ?? 250));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let filterSql = `WHERE tenant_id = $1::UUID AND NOT EXISTS (
        SELECT 1
        FROM public.domain_audit_events dae
        WHERE dae.tenant_id = public.farm_activities.tenant_id
          AND dae.entity_type = 'FARM_ACTIVITY'
          AND dae.entity_id = public.farm_activities.id
          AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
      )`;

      if (filters.plotId && filters.plotId.trim() !== '') {
        const cleanPlotId = this.assertUuid(filters.plotId, 'plot');
        const plotRes = await tx.query<{ farm_id: string }>(
          'SELECT farm_id FROM public.plots WHERE tenant_id = $1::UUID AND id = $2::UUID',
          [actor.tenantId, cleanPlotId]
        );
        if (!plotRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PLOT_NOT_FOUND',
            title: 'Cultivation Plot Not Found',
            farmerFriendlyDetail: 'The specified plot was not found.',
          });
        }
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          plotRes.rows[0].farm_id,
          'VIEW_OPERATIONAL'
        );
        if (
          filters.farmId &&
          filters.farmId.trim() !== '' &&
          this.assertUuid(filters.farmId, 'farm') !== plotRes.rows[0].farm_id
        ) {
          return {
            items: [],
            totalCount: 0,
            page: safePage,
            pageSize: safePageSize,
          };
        }
        params.push(cleanPlotId);
        filterSql += ` AND plot_id = $${params.length}::UUID`;
      } else if (filters.farmId && filters.farmId.trim() !== '') {
        const cleanFarmId = this.assertUuid(filters.farmId, 'farm');
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else if (!filters.cropCycleId || filters.cropCycleId.trim() === '') {
        const authorizedFarmIds =
          await this.resolveAuthorizedOperationalFarmIds(tx, actor);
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

      if (filters.cropCycleId && filters.cropCycleId.trim() !== '') {
        const cleanCycleId = this.assertUuid(
          filters.cropCycleId,
          'crop cycle'
        );
        const cycleRes = await tx.query<{ farm_id: string }>(
          'SELECT farm_id FROM public.crop_cycles WHERE tenant_id = $1::UUID AND id = $2::UUID',
          [actor.tenantId, cleanCycleId]
        );
        if (!cycleRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_CROP_CYCLE_NOT_FOUND',
            title: 'Crop Cycle Not Found',
            farmerFriendlyDetail: 'The specified crop cycle was not found.',
          });
        }
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          cycleRes.rows[0].farm_id,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanCycleId);
        filterSql += ` AND crop_cycle_id = $${params.length}::UUID`;
      }

      if (filters.activityScope) {
        if (filters.activityScope === 'FARM_WIDE') {
          filterSql += ` AND (activity_scope = 'FARM_WIDE' OR plot_id IS NULL)`;
        } else if (filters.activityScope === 'PLOT_SPECIFIC') {
          filterSql += ` AND (activity_scope = 'PLOT_SPECIFIC' AND plot_id IS NOT NULL)`;
        }
      }

      if (filters.activityType) {
        if (!VALID_ACTIVITY_TYPES.has(filters.activityType)) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_ACTIVITY_TYPE',
            title: 'Invalid Activity Filter',
            farmerFriendlyDetail:
              'Please choose a valid farming activity type.',
          });
        }
        params.push(filters.activityType);
        filterSql += ` AND activity_type = $${params.length}`;
      }

      if (filters.fromDate && filters.fromDate.trim() !== '') {
        const cleanFrom = this.assertValidIsoDate(
          filters.fromDate,
          'from date'
        );
        params.push(cleanFrom);
        filterSql += ` AND activity_date >= $${params.length}::DATE`;
      }

      if (filters.toDate && filters.toDate.trim() !== '') {
        const cleanTo = this.assertValidIsoDate(filters.toDate, 'to date');
        params.push(cleanTo);
        filterSql += ` AND activity_date <= $${params.length}::DATE`;
      }

      const countRes = await tx.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM public.farm_activities ${filterSql}`,
        params
      );
      const totalCount = Number.parseInt(countRes.rows[0]?.total ?? '0', 10);

      const rowsRes = await tx.query<FarmActivityRow>(
        `SELECT * FROM public.farm_activities
         ${filterSql}
         ORDER BY activity_date DESC, activity_at DESC, created_at DESC, id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, safePageSize, offset]
      );

      const items: FarmActivityResponseDto[] = [];
      for (const row of rowsRes.rows) {
        const photos = await this.loadActivityPhotos(
          tx,
          actor.tenantId,
          row.id
        );
        items.push(
          this.mapFarmActivityRowToDto(row, photos, actor.locale, false)
        );
      }

      return {
        items,
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updateFarmActivity(
    actor: RequestActorContext,
    activityId: string,
    dto: UpdateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const cleanId = this.assertUuid(activityId, 'farming activity');
    this.validateDurationHoursValue(dto.durationHours);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<FarmActivityRow>(
        `SELECT fa.*
         FROM public.farm_activities fa
         WHERE fa.tenant_id = $1::UUID
           AND fa.id = $2::UUID
           AND NOT EXISTS (
             SELECT 1
             FROM public.domain_audit_events dae
             WHERE dae.tenant_id = fa.tenant_id
               AND dae.entity_type = 'FARM_ACTIVITY'
               AND dae.entity_id = fa.id
               AND dae.action_type = 'FARM_ACTIVITY_ARCHIVED'
           )`,
        [actor.tenantId, cleanId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
          title: 'Farming Activity Not Found',
          farmerFriendlyDetail: 'The requested farming activity was not found.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        curr.farm_id,
        'RECORD_OPERATIONAL_ACTIVITY'
      );

      this.validateActivityNumericFields({
        activityType: curr.activity_type,
        quantity: dto.quantity,
        durationHours: dto.durationHours,
        labourCount: dto.labourCount,
        costInr: dto.costInr,
      });

      const nextDate = dto.activityDate
        ? this.assertValidIsoDate(dto.activityDate, 'activity date')
        : (this.normalizeDateColumn(curr.activity_date) ?? '2026-01-01');
      const nextNotes =
        dto.descriptionNotes !== undefined
          ? dto.descriptionNotes.trim() || null
          : curr.description_notes;
      const nextQuantity =
        dto.quantity !== undefined
          ? Number(dto.quantity.toFixed(3))
          : curr.quantity !== null
            ? Number(curr.quantity)
            : null;
      const nextUnit =
        dto.unit !== undefined ? dto.unit.trim() || null : curr.unit;
      const nextProduct =
        dto.productOrMaterialName !== undefined
          ? dto.productOrMaterialName.trim() || null
          : curr.product_material_name;
      const nextDosage =
        dto.applicationDosage !== undefined
          ? dto.applicationDosage.trim() || null
          : curr.application_dosage;
      const nextMethod =
        dto.applicationMethod !== undefined
          ? dto.applicationMethod.trim() || null
          : curr.application_method;
      const nextIrrigation =
        dto.irrigationMethod ?? curr.irrigation_method;
      const nextPest =
        dto.pestOrDiseaseName !== undefined
          ? dto.pestOrDiseaseName.trim() || null
          : curr.pest_or_disease_name;
      const nextSubtype =
        dto.materialSubtype !== undefined
          ? dto.materialSubtype.trim() || null
          : curr.material_subtype;
      const nextLabour =
        dto.labourCount !== undefined ? dto.labourCount : curr.labour_count;
      const nextDuration =
        dto.durationHours !== undefined
          ? Number(dto.durationHours.toFixed(2))
          : curr.duration_hours !== null
            ? Number(curr.duration_hours)
            : null;
      const nextCost =
        dto.costInr !== undefined
          ? Number(dto.costInr.toFixed(2))
          : curr.cost_inr !== null
            ? Number(curr.cost_inr)
            : null;

      const updateRes = await tx.query<FarmActivityRow>(
        `UPDATE public.farm_activities
         SET activity_date = $3::DATE,
             description_notes = $4,
             quantity = $5,
             unit = $6,
             product_material_name = $7,
             application_dosage = $8,
             application_method = $9,
             irrigation_method = $10,
             pest_or_disease_name = $11,
             material_subtype = $12,
             labour_count = $13,
             duration_hours = $14,
             cost_inr = $15,
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanId,
          nextDate,
          nextNotes,
          nextQuantity,
          nextUnit,
          nextProduct,
          nextDosage,
          nextMethod,
          nextIrrigation,
          nextPest,
          nextSubtype,
          nextLabour,
          nextDuration,
          nextCost,
        ]
      );

      await this.appendDomainAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARM_ACTIVITY',
        entityId: cleanId,
        actionType: 'FARM_ACTIVITY_UPDATED',
        summaryText: `Updated ${curr.activity_type} entry`,
        payload: { nextDate, nextQuantity, nextUnit },
      });

      const photos = await this.loadActivityPhotos(tx, actor.tenantId, cleanId);
      const mapped = this.mapFarmActivityRowToDto(
        updateRes.rows[0],
        photos,
        actor.locale,
        false
      );

      return {
        ...mapped,
        feedback: buildFarmerFeedback(
          'FARM_ACTIVITY_RECORDED_SUCCESS',
          actor.locale
        ),
      };
    });
  }

  /**
   * GC-06.1: Authorizes deletion/archival of a farm activity or its attached media.
   * Requires active operational write access PLUS either farm owner/manager privileges
   * or ownership of the specific record/attachment.
   */
  private async assertCanDeleteOrArchiveActivityOrMedia(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string,
    ownerUserIds: readonly (string | null | undefined)[]
  ): Promise<void> {
    await this.assertFarmOperationalAccess(
      tx,
      actor,
      farmId,
      'RECORD_OPERATIONAL_ACTIVITY'
    );

    const farmRes = await tx.query<{
      primary_operator_user_id: string;
      primary_owner_user_id: string | null;
    }>(
      `SELECT primary_operator_user_id, primary_owner_user_id
       FROM public.farms
       WHERE tenant_id = $1::UUID AND id = $2::UUID`,
      [actor.tenantId, farmId]
    );
    const farm = farmRes.rows[0];
    if (
      farm &&
      (farm.primary_operator_user_id === actor.userId ||
        farm.primary_owner_user_id === actor.userId)
    ) {
      return;
    }

    const mgrRes = await tx.query<{ can_modify_parcels_and_plots: boolean }>(
      `SELECT can_modify_parcels_and_plots
       FROM public.farm_management_assignments
       WHERE tenant_id = $1::UUID
         AND farm_id = $2::UUID
         AND assigned_user_id = $3::UUID
         AND status = 'ACTIVE'
         AND revoked_at IS NULL`,
      [actor.tenantId, farmId, actor.userId]
    );
    if (mgrRes.rows[0]?.can_modify_parcels_and_plots) {
      return;
    }

    const normalizedOwners = ownerUserIds.filter(
      (id): id is string => typeof id === 'string' && id.trim().length > 0
    );
    if (normalizedOwners.includes(actor.userId)) {
      return;
    }

    throwFarmerDomainError({
      status: HttpStatus.FORBIDDEN,
      errorCode: 'ERR_ACTIVITY_DELETE_PERMISSION_DENIED',
      title: 'Delete Permission Required',
      farmerFriendlyDetail:
        'Only the farm owner, farm manager, or the person who created this record can delete it.',
    });
  }

  /**
   * GC-06.1: Counts active references to the same stored blob key across activity,
   * harvest, and produce lot media tables so shared binaries are never deleted prematurely.
   */
  private async countOtherActiveBlobRefs(
    tx: TenantTransactionClient,
    tenantId: string,
    scopedObjectKey: string,
    excludeActivityPhotoIds: readonly string[]
  ): Promise<number> {
    const cleanExcluded = excludeActivityPhotoIds.filter(Boolean);
    const activityParams: unknown[] = [tenantId, scopedObjectKey];
    let excludeSql = '';
    if (cleanExcluded.length > 0) {
      const placeholders = cleanExcluded.map((id) => {
        activityParams.push(id);
        return `$${activityParams.length}::UUID`;
      });
      excludeSql = ` AND fap.id NOT IN (${placeholders.join(', ')})`;
    }

    const actRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.farm_activity_photos fap
       WHERE fap.tenant_id = $1::UUID
         AND fap.scoped_object_key = $2
         ${excludeSql}
         AND NOT EXISTS (
           SELECT 1
           FROM public.domain_audit_events dae
           WHERE dae.tenant_id = fap.tenant_id
             AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
             AND dae.entity_id = fap.id
             AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
         )`,
      activityParams
    );

    const harvestRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.harvest_record_photos
       WHERE tenant_id = $1::UUID
         AND scoped_object_key = $2`,
      [tenantId, scopedObjectKey]
    );

    const lotRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.produce_lot_photos
       WHERE tenant_id = $1::UUID
         AND scoped_object_key = $2`,
      [tenantId, scopedObjectKey]
    );

    const listingRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.marketplace_listing_media
       WHERE tenant_id = $1::UUID
         AND scoped_object_key = $2
         AND deleted_at IS NULL`,
      [tenantId, scopedObjectKey]
    );

    return (
      Number.parseInt(actRefRes.rows[0]?.cnt ?? '0', 10) +
      Number.parseInt(harvestRefRes.rows[0]?.cnt ?? '0', 10) +
      Number.parseInt(lotRefRes.rows[0]?.cnt ?? '0', 10) +
      Number.parseInt(listingRefRes.rows[0]?.cnt ?? '0', 10)
    );
  }

  /**
   * GC-06.1: Soft-deletes a single uploaded photo or video from a farm activity,
   * immediately revokes its playback tokens, records an immutable audit event,
   * and deletes the underlying stored binary if no other active record references it.
   * Idempotent on retries.
   */
  public async deleteActivityMedia(
    actor: RequestActorContext,
    activityId: string,
    mediaId: string,
    reason?: string
  ): Promise<DeleteActivityMediaResponseDto> {
    const cleanActivityId = this.assertUuid(activityId, 'farming activity');
    const cleanMediaId = this.assertUuid(mediaId, 'activity media');
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 240)
        : null;

    const txResult = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const actRes = await tx.query<{
          id: string;
          farm_id: string;
          created_by_user_id: string;
        }>(
          `SELECT id, farm_id, created_by_user_id
           FROM public.farm_activities
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanActivityId]
        );
        const act = actRes.rows[0];
        if (!act) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
            title: 'Farming Activity Not Found',
            farmerFriendlyDetail:
              'The requested farming activity could not be found in your workspace.',
          });
        }

        const mediaRes = await tx.query<ActivityPhotoRow>(
          `SELECT *
           FROM public.farm_activity_photos
           WHERE tenant_id = $1::UUID
             AND farm_activity_id = $2::UUID
             AND id = $3::UUID`,
          [actor.tenantId, cleanActivityId, cleanMediaId]
        );
        const media = mediaRes.rows[0];
        if (!media) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_ACTIVITY_PHOTO_NOT_FOUND',
            title: 'Activity Media Not Found',
            farmerFriendlyDetail:
              'The requested activity media attachment could not be found.',
          });
        }

        await this.assertCanDeleteOrArchiveActivityOrMedia(
          tx,
          actor,
          act.farm_id,
          [act.created_by_user_id, media.uploaded_by_user_id]
        );

        const existingAuditRes = await tx.query<{
          actor_user_id: string | null;
          occurred_at: Date | string;
          payload_json: Record<string, unknown> | null;
        }>(
          `SELECT actor_user_id, occurred_at, payload_json
           FROM public.domain_audit_events
           WHERE tenant_id = $1::UUID
             AND entity_type = 'FARM_ACTIVITY_MEDIA'
             AND entity_id = $2::UUID
             AND action_type = 'ACTIVITY_MEDIA_DELETED'
           ORDER BY occurred_at ASC
           LIMIT 1`,
          [actor.tenantId, cleanMediaId]
        );
        const existingDeleteAudit = existingAuditRes.rows[0];
        if (existingDeleteAudit) {
          const payload = existingDeleteAudit.payload_json ?? {};
          return {
            response: {
              deleted: true as const,
              alreadyDeleted: true,
              mediaId: media.id,
              activityId: media.farm_activity_id,
              fileName: media.file_name,
              mimeType: media.mime_type,
              mediaType: getActivityMediaKind(media.mime_type),
              storageBinaryDeleted: false,
              sharedBinaryPreserved: Boolean(payload.sharedBinaryPreserved),
              deletedByUserId:
                existingDeleteAudit.actor_user_id ?? actor.userId,
              deletedAtIso: new Date(
                existingDeleteAudit.occurred_at
              ).toISOString(),
              reason:
                typeof payload.reason === 'string' ? payload.reason : null,
            },
            unsharedBlobToPurge: null as {
              storageObjectKey: string;
              scopedObjectKey: string;
            } | null,
          };
        }

        const otherRefs = await this.countOtherActiveBlobRefs(
          tx,
          actor.tenantId,
          media.scoped_object_key,
          [media.id]
        );
        const sharedBinaryPreserved = otherRefs > 0;
        const deletedAtIso = new Date().toISOString();

        // Tombstone SHA-256 on the soft-deleted row so re-uploading the same file later is not blocked
        const tombstonedSha = createHash('sha256')
          .update(`DELETED:${media.id}:${media.sha256_checksum}`)
          .digest('hex');

        await tx.query(
          `UPDATE public.farm_activity_photos
           SET sha256_checksum = $4
           WHERE tenant_id = $1::UUID
             AND farm_activity_id = $2::UUID
             AND id = $3::UUID`,
          [actor.tenantId, cleanActivityId, cleanMediaId, tombstonedSha]
        );

        await this.appendDomainAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'FARM_ACTIVITY_MEDIA',
          entityId: media.id,
          actionType: 'ACTIVITY_MEDIA_DELETED',
          summaryText: `Deleted ${getActivityMediaKind(media.mime_type).toLowerCase()} "${media.file_name}" from activity`,
          payload: {
            activityId: media.farm_activity_id,
            farmId: act.farm_id,
            mediaId: media.id,
            fileName: media.file_name,
            mimeType: media.mime_type,
            mediaType: getActivityMediaKind(media.mime_type),
            sizeBytes: Number(media.size_bytes),
            originalSha256: media.sha256_checksum,
            storageObjectKey: media.storage_object_key,
            scopedObjectKey: media.scoped_object_key,
            sharedBinaryPreserved,
            deletedAtIso,
            reason: cleanReason,
          },
        });

        return {
          response: {
            deleted: true as const,
            alreadyDeleted: false,
            mediaId: media.id,
            activityId: media.farm_activity_id,
            fileName: media.file_name,
            mimeType: media.mime_type,
            mediaType: getActivityMediaKind(media.mime_type),
            storageBinaryDeleted: !sharedBinaryPreserved,
            sharedBinaryPreserved,
            deletedByUserId: actor.userId,
            deletedAtIso,
            reason: cleanReason,
          },
          unsharedBlobToPurge: sharedBinaryPreserved
            ? null
            : {
                storageObjectKey: media.storage_object_key,
                scopedObjectKey: media.scoped_object_key,
              },
        };
      }
    );

    // Revoke any in-flight playback tokens immediately
    this.revokedMediaIds.add(cleanMediaId);

    // Purge unshared binary AFTER transaction commit so post-commit disk sync cannot re-upload it
    if (txResult.unsharedBlobToPurge) {
      const storagePort =
        this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');
      try {
        await storagePort.deleteObject({
          tenantId: actor.tenantId,
          bucketPurpose: 'MEDIA_EVIDENCE',
          objectKey: txResult.unsharedBlobToPurge.storageObjectKey,
        });
      } catch {
        // Ignore if cache file was already evicted
      }
      await this.db.deleteStoredBlob(
        actor.tenantId,
        txResult.unsharedBlobToPurge.scopedObjectKey
      );
    }

    return txResult.response;
  }

  /**
   * GC-06.1: Soft-deletes / archives an erroneous farm activity record after enforcing
   * authorization and dependency checks (blocks activities linked to harvests or locked
   * completed crop cycles). Cascades soft-delete & unshared binary purge to its media.
   * Idempotent on retries.
   */
  public async archiveFarmActivity(
    actor: RequestActorContext,
    activityId: string,
    reason?: string
  ): Promise<ArchiveFarmActivityResponseDto> {
    const cleanActivityId = this.assertUuid(activityId, 'farming activity');
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 240)
        : null;

    const txResult = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const actRes = await tx.query<FarmActivityRow>(
          `SELECT *
           FROM public.farm_activities
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanActivityId]
        );
        const act = actRes.rows[0];
        if (!act) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_FARM_ACTIVITY_NOT_FOUND',
            title: 'Farming Activity Not Found',
            farmerFriendlyDetail:
              'The requested farming activity could not be found in your workspace.',
          });
        }

        await this.assertCanDeleteOrArchiveActivityOrMedia(
          tx,
          actor,
          act.farm_id,
          [act.created_by_user_id]
        );

        const existingAuditRes = await tx.query<{
          actor_user_id: string | null;
          occurred_at: Date | string;
          payload_json: Record<string, unknown> | null;
        }>(
          `SELECT actor_user_id, occurred_at, payload_json
           FROM public.domain_audit_events
           WHERE tenant_id = $1::UUID
             AND entity_type = 'FARM_ACTIVITY'
             AND entity_id = $2::UUID
             AND action_type = 'FARM_ACTIVITY_ARCHIVED'
           ORDER BY occurred_at ASC
           LIMIT 1`,
          [actor.tenantId, cleanActivityId]
        );
        const existingArchiveAudit = existingAuditRes.rows[0];
        if (existingArchiveAudit) {
          const payload = existingArchiveAudit.payload_json ?? {};
          return {
            response: {
              archived: true as const,
              alreadyArchived: true,
              activityId: act.id,
              farmId: act.farm_id,
              archivedMediaCount: Number(payload.archivedMediaCount ?? 0),
              deletedBinaryCount: 0,
              archivedByUserId:
                existingArchiveAudit.actor_user_id ?? actor.userId,
              archivedAtIso: new Date(
                existingArchiveAudit.occurred_at
              ).toISOString(),
              reason:
                typeof payload.reason === 'string' ? payload.reason : null,
            },
            archivedMediaIds: [] as string[],
            unsharedBlobsToPurge: [] as Array<{
              storageObjectKey: string;
              scopedObjectKey: string;
            }>,
          };
        }

        // Dependency Check 1: Activity linked to a recorded harvest cannot be deleted
        const linkedHarvestRes = await tx.query<{ id: string }>(
          `SELECT id
           FROM public.harvest_records
           WHERE tenant_id = $1::UUID
             AND linked_farm_activity_id = $2::UUID
           LIMIT 1`,
          [actor.tenantId, cleanActivityId]
        );
        if (linkedHarvestRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_ACTIVITY_LINKED_TO_HARVEST',
            title: 'Activity Linked to Harvest',
            farmerFriendlyDetail:
              'This farming activity is linked to a recorded harvest and cannot be removed because it is part of the yield and produce lot history.',
          });
        }

        // Dependency Check 2: Activities belonging to a completed crop cycle are locked
        if (act.crop_cycle_id) {
          const cycleRes = await tx.query<{
            lifecycle_status: CropCycleLifecycleStatus;
            crop_name: string;
          }>(
            `SELECT lifecycle_status, crop_name
             FROM public.crop_cycles
             WHERE tenant_id = $1::UUID AND id = $2::UUID`,
            [actor.tenantId, act.crop_cycle_id]
          );
          if (cycleRes.rows[0]?.lifecycle_status === 'COMPLETED') {
            throwFarmerDomainError({
              status: HttpStatus.CONFLICT,
              errorCode: 'ERR_ACTIVITY_COMPLETED_CROP_CYCLE_LOCKED',
              title: 'Completed Crop Cycle Is Locked',
              farmerFriendlyDetail: `This activity belongs to the completed "${cycleRes.rows[0].crop_name}" crop cycle and cannot be deleted to preserve season records.`,
            });
          }
        }

        const activeMediaRes = await tx.query<ActivityPhotoRow>(
          `SELECT fap.*
           FROM public.farm_activity_photos fap
           WHERE fap.tenant_id = $1::UUID
             AND fap.farm_activity_id = $2::UUID
             AND NOT EXISTS (
               SELECT 1
               FROM public.domain_audit_events dae
               WHERE dae.tenant_id = fap.tenant_id
                 AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
                 AND dae.entity_id = fap.id
                 AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
             )`,
          [actor.tenantId, cleanActivityId]
        );

        const mediaIdsToArchive = activeMediaRes.rows.map((m) => m.id);
        const archivedAtIso = new Date().toISOString();
        const unsharedBlobsToPurge: Array<{
          storageObjectKey: string;
          scopedObjectKey: string;
        }> = [];
        const seenScopedKeys = new Set<string>();

        for (const media of activeMediaRes.rows) {
          const otherRefs = await this.countOtherActiveBlobRefs(
            tx,
            actor.tenantId,
            media.scoped_object_key,
            mediaIdsToArchive
          );
          const sharedBinaryPreserved = otherRefs > 0;
          const tombstonedSha = createHash('sha256')
            .update(`DELETED:${media.id}:${media.sha256_checksum}`)
            .digest('hex');

          await tx.query(
            `UPDATE public.farm_activity_photos
             SET sha256_checksum = $4
             WHERE tenant_id = $1::UUID
               AND farm_activity_id = $2::UUID
               AND id = $3::UUID`,
            [actor.tenantId, cleanActivityId, media.id, tombstonedSha]
          );

          await this.appendDomainAuditEvent(tx, {
            tenantId: actor.tenantId,
            actorUserId: actor.userId,
            entityType: 'FARM_ACTIVITY_MEDIA',
            entityId: media.id,
            actionType: 'ACTIVITY_MEDIA_DELETED',
            summaryText: `Removed "${media.file_name}" while archiving farm activity`,
            payload: {
              activityId: cleanActivityId,
              farmId: act.farm_id,
              mediaId: media.id,
              fileName: media.file_name,
              mimeType: media.mime_type,
              mediaType: getActivityMediaKind(media.mime_type),
              sizeBytes: Number(media.size_bytes),
              originalSha256: media.sha256_checksum,
              storageObjectKey: media.storage_object_key,
              scopedObjectKey: media.scoped_object_key,
              sharedBinaryPreserved,
              cascadedFromActivityArchive: true,
              deletedAtIso: archivedAtIso,
              reason: cleanReason,
            },
          });

          if (
            !sharedBinaryPreserved &&
            !seenScopedKeys.has(media.scoped_object_key)
          ) {
            seenScopedKeys.add(media.scoped_object_key);
            unsharedBlobsToPurge.push({
              storageObjectKey: media.storage_object_key,
              scopedObjectKey: media.scoped_object_key,
            });
          }
        }

        await this.appendDomainAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'FARM_ACTIVITY',
          entityId: cleanActivityId,
          actionType: 'FARM_ACTIVITY_ARCHIVED',
          summaryText: `Archived ${act.activity_type} activity`,
          payload: {
            activityId: cleanActivityId,
            farmId: act.farm_id,
            plotId: act.plot_id,
            cropCycleId: act.crop_cycle_id,
            activityType: act.activity_type,
            activityDate: this.normalizeDateColumn(act.activity_date),
            archivedMediaCount: mediaIdsToArchive.length,
            archivedAtIso,
            reason: cleanReason,
          },
        });

        return {
          response: {
            archived: true as const,
            alreadyArchived: false,
            activityId: act.id,
            farmId: act.farm_id,
            archivedMediaCount: mediaIdsToArchive.length,
            deletedBinaryCount: unsharedBlobsToPurge.length,
            archivedByUserId: actor.userId,
            archivedAtIso,
            reason: cleanReason,
          },
          archivedMediaIds: mediaIdsToArchive,
          unsharedBlobsToPurge,
        };
      }
    );

    this.revokedActivityIds.add(cleanActivityId);
    for (const mId of txResult.archivedMediaIds) {
      this.revokedMediaIds.add(mId);
    }

    if (txResult.unsharedBlobsToPurge.length > 0) {
      const storagePort =
        this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');
      for (const blob of txResult.unsharedBlobsToPurge) {
        try {
          await storagePort.deleteObject({
            tenantId: actor.tenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey: blob.storageObjectKey,
          });
        } catch {
          // Ignore if cache file was already evicted
        }
        await this.db.deleteStoredBlob(actor.tenantId, blob.scopedObjectKey);
      }
    }

    return txResult.response;
  }

  // ============================================================================
  // ROW MAPPERS
  // ============================================================================
  private mapCropCycleRowToDto(
    row: CropCycleRow,
    locale: SupportedFarmerLocale
  ): CropCycleResponseDto {
    const sowingDate =
      this.normalizeDateColumn(row.sowing_date) ?? '2026-01-01';
    const expectedHarvestDate = this.normalizeDateColumn(
      row.expected_harvest_date
    );
    const actualHarvestDate = this.normalizeDateColumn(
      row.actual_harvest_date
    );

    let daysToExpectedHarvest: number | null = null;
    let isNearingHarvest = false;
    if (expectedHarvestDate && row.lifecycle_status === 'ACTIVE') {
      const todayMs = Date.now();
      const targetMs = new Date(
        `${expectedHarvestDate}T00:00:00.000Z`
      ).getTime();
      const diffDays = Math.ceil((targetMs - todayMs) / (1000 * 60 * 60 * 24));
      daysToExpectedHarvest = diffDays;
      isNearingHarvest = diffDays >= -7 && diffDays <= 30;
    }

    return {
      cropCycleId: row.id,
      farmId: row.farm_id,
      parcelId: row.land_parcel_id,
      plotId: row.plot_id,
      cropCycleCode: row.crop_cycle_code,
      publicDisplayId: row.public_display_id,
      cropName: row.crop_name,
      cropCategory: row.crop_category,
      varietyOrSeedName: row.variety_seed_name,
      season: row.season,
      lifecycleStatus: row.lifecycle_status,
      farmerFriendlyStatusLabel:
        CROP_CYCLE_STATUS_LABELS[row.lifecycle_status]?.[locale] ??
        CROP_CYCLE_STATUS_LABELS[row.lifecycle_status]?.en ??
        row.lifecycle_status,
      sowingDate,
      expectedHarvestDate,
      actualHarvestDate,
      isNearingHarvest,
      daysToExpectedHarvest,
      notes: row.notes,
      createdByUserId: row.created_by_user_id,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
    };
  }

  private mapFarmActivityRowToDto(
    row: FarmActivityRow,
    photos: readonly ActivityPhotoResponseDto[],
    locale: SupportedFarmerLocale,
    deduplicatedRetry: boolean
  ): FarmActivityResponseDto {
    const activityDate =
      this.normalizeDateColumn(row.activity_date) ?? '2026-01-01';
    const activityScope: FarmActivityScope =
      row.activity_scope === 'FARM_WIDE' || !row.plot_id
        ? 'FARM_WIDE'
        : 'PLOT_SPECIFIC';

    return {
      activityId: row.id,
      clientActivityId: row.client_activity_id,
      farmId: row.farm_id,
      parcelId: row.land_parcel_id ?? null,
      plotId: row.plot_id ?? null,
      cropCycleId: row.crop_cycle_id ?? null,
      activityScope,
      activityType: row.activity_type,
      farmerFriendlyTypeLabel:
        ACTIVITY_TYPE_LABELS[row.activity_type]?.[locale] ??
        ACTIVITY_TYPE_LABELS[row.activity_type]?.en ??
        row.activity_type,
      activityDate,
      activityAtIso: new Date(row.activity_at).toISOString(),
      descriptionNotes: row.description_notes,
      quantity: row.quantity !== null ? Number(row.quantity) : null,
      unit: row.unit,
      productOrMaterialName: row.product_material_name,
      applicationDosage: row.application_dosage,
      applicationMethod: row.application_method,
      irrigationMethod: row.irrigation_method,
      pestOrDiseaseName: row.pest_or_disease_name,
      materialSubtype: row.material_subtype,
      labourCount:
        row.labour_count !== null ? Number(row.labour_count) : null,
      durationHours:
        row.duration_hours !== null ? Number(row.duration_hours) : null,
      costInr: row.cost_inr !== null ? Number(row.cost_inr) : null,
      syncStatus: row.sync_status,
      deduplicatedRetry,
      photos,
      createdByUserId: row.created_by_user_id,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
    };
  }
}
