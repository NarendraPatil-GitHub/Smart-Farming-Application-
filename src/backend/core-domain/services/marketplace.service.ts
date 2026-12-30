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
import { DomainRole, RequestActorContext } from '../dto/core-domain.dto';
import {
  ProduceLotLifecycleStatus,
  ProduceQualityGrade,
  QualityDeclarationType,
} from '../dto/harvest-produce.dto';
import {
  CreateMarketplaceListingRequestDto,
  DeleteMarketplaceListingResponseDto,
  DeleteMarketplaceMediaResponseDto,
  EligibleProduceLotForListingDto,
  MarketplaceContactPreference,
  MarketplaceDashboardResponseDto,
  MarketplaceDeliveryOption,
  MarketplaceDiscoveryListingDto,
  MarketplaceDiscoveryQueryDto,
  MarketplaceDiscoveryResponseDto,
  MarketplaceLifecycleAction,
  MarketplaceListingFilterQueryDto,
  MarketplaceListingMediaDto,
  MarketplaceListingResponseDto,
  MarketplaceListingStatus,
  MarketplaceLotMediaReferenceDto,
  MarketplaceMediaPlaybackTokenResponseDto,
  MarketplaceMediaSourceType,
  MarketplacePriceUnit,
  MarketplacePricingMode,
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
  ModerateMarketplaceListingRequestDto,
  TransitionMarketplaceListingStatusRequestDto,
  UpdateMarketplaceListingRequestDto,
} from '../dto/marketplace.dto';
import {
  DEFAULT_ACTIVITY_PHOTO_MAX_BYTES,
  DEFAULT_ACTIVITY_VIDEO_MAX_BYTES,
  getActivityMediaKind,
  validateActivityMediaFile,
  validateActivityMediaSignature,
} from '../../../shared/validation/activity-media-validation';
import type {
  CertificationSchemeType,
  OrganicMarketplaceClaimLabel,
} from '../dto/organic-certification.dto';
import { OrganicCertificationService } from './organic-certification.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_QUANTITY_UNITS: ReadonlySet<MarketplaceQuantityUnit> = new Set([
  'KG',
  'GRAM',
  'QUINTAL',
  'METRIC_TONNE',
  'LITRE',
  'MILLILITRE',
  'PIECE_UNIT',
  'CRATE',
  'OTHER',
]);

const WEIGHT_UNIT_MILLI_FACTORS: Readonly<
  Record<'GRAM' | 'KG' | 'QUINTAL' | 'METRIC_TONNE', number>
> = {
  GRAM: 1_000,
  KG: 1_000_000,
  QUINTAL: 100_000_000,
  METRIC_TONNE: 1_000_000_000,
};

const VOLUME_UNIT_MILLI_FACTORS: Readonly<Record<'MILLILITRE' | 'LITRE', number>> = {
  MILLILITRE: 1_000,
  LITRE: 1_000_000,
};

const VALID_PRICE_UNITS: ReadonlySet<MarketplacePriceUnit> = new Set([
  'PER_KG',
  'PER_QUINTAL',
  'PER_METRIC_TONNE',
  'PER_GRAM',
  'PER_LITRE',
  'PER_CRATE',
  'PER_PIECE_UNIT',
  'PER_LOT',
  'OTHER',
]);

const VALID_PRICING_MODES: ReadonlySet<MarketplacePricingMode> = new Set([
  'FIXED',
  'NEGOTIABLE',
]);

const VALID_DELIVERY_OPTIONS: ReadonlySet<MarketplaceDeliveryOption> = new Set([
  'FARM_GATE_PICKUP',
  'LOCAL_DELIVERY_POSSIBLE',
  'MANDI_DROP_POSSIBLE',
  'BUYER_ARRANGED_TRANSPORT',
]);

const VALID_CONTACT_PREFERENCES: ReadonlySet<MarketplaceContactPreference> = new Set([
  'PLATFORM_INQUIRY_ONLY',
  'PHONE_CALLBACK_REQUEST',
  'WHATSAPP_CALLBACK_REQUEST',
]);

const VALID_QUALITY_GRADES: ReadonlySet<ProduceQualityGrade> = new Set([
  'GRADE_A',
  'GRADE_B',
  'GRADE_C',
  'OTHER',
  'NOT_GRADED',
]);

const ELIGIBLE_LOT_STATUSES: ReadonlySet<ProduceLotLifecycleStatus> = new Set([
  'HARVESTED',
  'STORED',
]);

const ALLOCATION_CONSUMING_STATUSES: readonly MarketplaceListingStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'PUBLISHED',
  'PAUSED',
  'SOLD_OUT',
];

const MEDIA_PLAYBACK_TOKEN_TTL_SECONDS = 300;
const HARD_STORAGE_MAX_BYTES = 20 * 1024 * 1024; // 20 MiB hard DB blob constraint

type ProduceLotLockedRow = {
  readonly id: string;
  readonly tenant_id: string;
  readonly farm_id: string;
  readonly land_parcel_id: string;
  readonly plot_id: string;
  readonly crop_cycle_id: string;
  readonly harvest_id: string;
  readonly lot_code: string;
  readonly public_display_id: string;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly harvest_date: string | Date;
  readonly quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly quality_grade: ProduceQualityGrade;
  readonly quality_declaration_type: QualityDeclarationType;
  readonly quality_notes: string | null;
  readonly lot_status: ProduceLotLifecycleStatus;
};

type MarketplaceListingJoinRow = {
  readonly id: string;
  readonly tenant_id: string;
  readonly farm_id: string;
  readonly land_parcel_id: string;
  readonly plot_id: string;
  readonly crop_cycle_id: string;
  readonly harvest_id: string;
  readonly produce_lot_id: string;
  readonly listing_code: string;
  readonly public_display_id: string;
  readonly client_listing_id: string;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly harvest_date: string | Date;
  readonly quality_grade: ProduceQualityGrade;
  readonly quality_declaration_type: QualityDeclarationType;
  readonly quality_notes: string | null;
  readonly organic_claim_label?: OrganicMarketplaceClaimLabel;
  readonly certification_application_id?: string | null;
  readonly verified_certificate_number?: string | null;
  readonly verified_certification_scheme?: CertificationSchemeType | null;
  readonly verified_certification_authority?: string | null;
  readonly verified_certificate_valid_until?: string | Date | null;
  readonly organic_claim_note?: string | null;
  readonly display_title: string;
  readonly description: string | null;
  readonly listing_locale: SupportedFarmerLocale;
  readonly available_quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly reserved_base_milli: string | number;
  readonly minimum_order_quantity: string | number | null;
  readonly minimum_order_unit: MarketplaceQuantityUnit | null;
  readonly minimum_order_normalized_base_milli: string | number | null;
  readonly expected_price_inr: string | number;
  readonly price_unit: MarketplacePriceUnit;
  readonly normalized_price_per_kg_inr: string | number | null;
  readonly pricing_mode: MarketplacePricingMode;
  readonly available_from_date: string | Date;
  readonly available_until_date: string | Date | null;
  readonly pickup_state_name: string | null;
  readonly pickup_district_name: string | null;
  readonly pickup_taluka_name: string | null;
  readonly pickup_village_name: string | null;
  readonly pickup_location_label: string;
  readonly delivery_option: MarketplaceDeliveryOption;
  readonly contact_preference: MarketplaceContactPreference;
  readonly voice_assisted_entry: boolean;
  readonly voice_confirmed_by_farmer: boolean;
  readonly numeric_confirmation_checked: boolean;
  readonly listing_status: MarketplaceListingStatus;
  readonly submitted_for_review_at: string | Date | null;
  readonly published_at: string | Date | null;
  readonly moderated_by_user_id: string | null;
  readonly moderated_at: string | Date | null;
  readonly moderation_decision: 'APPROVED' | 'REJECTED' | null;
  readonly moderation_notes: string | null;
  readonly status_reason: string | null;
  readonly sync_status: 'SYNCHRONIZED' | 'PENDING_SYNC';
  readonly created_by_user_id: string;
  readonly deleted_at: string | Date | null;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
  readonly farm_display_alias: string;
  readonly plot_display_alias: string;
  readonly harvest_code: string;
  readonly lot_code: string;
  readonly lot_public_display_id: string;
  readonly lot_status: ProduceLotLifecycleStatus;
  readonly lot_quantity: string | number;
  readonly lot_unit: MarketplaceQuantityUnit;
  readonly lot_normalized_base_milli: string | number;
};

type MarketplaceListingMediaRow = {
  readonly id: string;
  readonly tenant_id: string;
  readonly listing_id: string;
  readonly source_type: MarketplaceMediaSourceType;
  readonly source_media_id: string | null;
  readonly storage_object_key: string;
  readonly scoped_object_key: string;
  readonly file_name: string;
  readonly mime_type: string;
  readonly size_bytes: number | string;
  readonly sha256_checksum: string;
  readonly caption: string | null;
  readonly display_order: number;
  readonly is_primary: boolean;
  readonly uploaded_by_user_id: string;
  readonly deleted_at: string | Date | null;
  readonly created_at: string | Date;
}

@Injectable()
export class MarketplaceService {
  private readonly playbackTokenSecret: string;

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService,
    @Optional()
    @Inject(IntegrationsConfigService)
    private readonly integrationsConfig?: IntegrationsConfigService,
    @Optional()
    @Inject(OrganicCertificationService)
    private readonly organicCertification?: OrganicCertificationService,
    @Optional()
    @Inject(SubscriptionEntitlementService)
    private readonly subscriptionEntitlements?: SubscriptionEntitlementService
  ) {
    this.playbackTokenSecret =
      process.env.MEDIA_PLAYBACK_TOKEN_SECRET?.trim() ||
      process.env.AUTH_SESSION_SIGNING_SECRET?.trim() ||
      randomBytes(32).toString('hex');
  }

  public isModerationRequired(): boolean {
    const raw = process.env.MARKETPLACE_MODERATION_REQUIRED?.trim().toLowerCase();
    if (raw === 'false' || raw === '0' || raw === 'no') {
      return false;
    }
    return true;
  }

  private getConfiguredModeratorPhones(): ReadonlySet<string> {
    const raw = process.env.MARKETPLACE_MODERATOR_PHONES?.trim() ?? '';
    if (!raw) {
      return new Set();
    }
    return new Set(
      raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
    );
  }

  private getMediaMaxBytes(): { photoMaxBytes: number; videoMaxBytes: number } {
    const envPhoto = Number.parseInt(
      process.env.ACTIVITY_PHOTO_MAX_BYTES ?? '',
      10
    );
    const envVideo = Number.parseInt(
      process.env.ACTIVITY_VIDEO_MAX_BYTES ?? '',
      10
    );
    const photoMaxBytes = Math.min(
      HARD_STORAGE_MAX_BYTES,
      Number.isFinite(envPhoto) && envPhoto > 0
        ? envPhoto
        : DEFAULT_ACTIVITY_PHOTO_MAX_BYTES
    );
    const videoMaxBytes = Math.min(
      HARD_STORAGE_MAX_BYTES,
      Number.isFinite(envVideo) && envVideo > 0
        ? envVideo
        : DEFAULT_ACTIVITY_VIDEO_MAX_BYTES
    );
    return { photoMaxBytes, videoMaxBytes };
  }

  private assertUuid(value: string | undefined | null, label: string): string {
    if (!value || !UUID_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID_IDENTIFIER',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `Please select a valid ${label}.`,
      });
    }
    return value.trim();
  }

  private assertIsoDate(value: string | undefined | null, label: string): string {
    if (!value || !ISO_DATE_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_FORMAT',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `Please select a valid ${label} in YYYY-MM-DD format.`,
      });
    }
    const clean = value.trim();
    const parsed = new Date(`${clean}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== clean) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_VALUE',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `The ${label} provided is not a valid calendar date.`,
      });
    }
    return clean;
  }

  private toIsoDateString(val: string | Date | null | undefined): string {
    if (!val) return '';
    if (val instanceof Date) return val.toISOString().slice(0, 10);
    return String(val).slice(0, 10);
  }

  private toIsoTimestamp(val: string | Date | null | undefined): string | null {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString();
    return new Date(String(val)).toISOString();
  }

  private normalizeQuantity(
    quantity: number,
    unit: MarketplaceQuantityUnit,
    fieldLabel = 'quantity'
  ): {
    readonly cleanQuantity: number;
    readonly unit: MarketplaceQuantityUnit;
    readonly unitDimension: MarketplaceUnitDimension;
    readonly normalizedBaseMilli: number;
  } {
    if (!VALID_QUANTITY_UNITS.has(unit)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_MARKETPLACE_UNIT',
        title: 'Unsupported Unit',
        farmerFriendlyDetail:
          'Please choose kg, gram, quintal, metric tonne, litre, millilitre, piece, crate, or other.',
      });
    }
    if (
      typeof quantity !== 'number' ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 1_000_000
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_LISTING_QUANTITY',
        title: `Invalid ${fieldLabel}`,
        farmerFriendlyDetail: `Please enter a valid positive ${fieldLabel} greater than 0.`,
      });
    }
    const cleanQuantity = Math.round(quantity * 1000) / 1000;
    if (
      unit === 'GRAM' ||
      unit === 'KG' ||
      unit === 'QUINTAL' ||
      unit === 'METRIC_TONNE'
    ) {
      const normalizedBaseMilli = Math.round(
        cleanQuantity * WEIGHT_UNIT_MILLI_FACTORS[unit]
      );
      if (normalizedBaseMilli <= 0) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_LISTING_QUANTITY',
          title: `Invalid ${fieldLabel}`,
          farmerFriendlyDetail: `The ${fieldLabel} is too small to record.`,
        });
      }
      return {
        cleanQuantity,
        unit,
        unitDimension: 'WEIGHT_MASS',
        normalizedBaseMilli,
      };
    }

    if (unit === 'MILLILITRE' || unit === 'LITRE') {
      const normalizedBaseMilli = Math.round(
        cleanQuantity * VOLUME_UNIT_MILLI_FACTORS[unit]
      );
      return {
        cleanQuantity,
        unit,
        unitDimension: 'VOLUME',
        normalizedBaseMilli,
      };
    }

    const normalizedBaseMilli = Math.round(cleanQuantity * 1_000);
    return {
      cleanQuantity,
      unit,
      unitDimension: 'COUNT_CONTAINER',
      normalizedBaseMilli,
    };
  }

  private convertBaseMilliToUnit(
    baseMilli: number,
    targetUnit: MarketplaceQuantityUnit
  ): number {
    if (
      targetUnit === 'GRAM' ||
      targetUnit === 'KG' ||
      targetUnit === 'QUINTAL' ||
      targetUnit === 'METRIC_TONNE'
    ) {
      return Math.round((baseMilli / WEIGHT_UNIT_MILLI_FACTORS[targetUnit]) * 1000) / 1000;
    }
    if (targetUnit === 'MILLILITRE' || targetUnit === 'LITRE') {
      return Math.round((baseMilli / VOLUME_UNIT_MILLI_FACTORS[targetUnit]) * 1000) / 1000;
    }
    return Math.round((baseMilli / 1_000) * 1000) / 1000;
  }

  private computeNormalizedPricePerKgInr(
    expectedPriceInr: number,
    priceUnit: MarketplacePriceUnit,
    unitDimension: MarketplaceUnitDimension,
    normalizedBaseMilli: number
  ): number | null {
    if (priceUnit === 'PER_KG') {
      return Math.round(expectedPriceInr * 10000) / 10000;
    }
    if (priceUnit === 'PER_GRAM') {
      return Math.round(expectedPriceInr * 1000 * 10000) / 10000;
    }
    if (priceUnit === 'PER_QUINTAL') {
      return Math.round((expectedPriceInr / 100) * 10000) / 10000;
    }
    if (priceUnit === 'PER_METRIC_TONNE') {
      return Math.round((expectedPriceInr / 1000) * 10000) / 10000;
    }
    if (priceUnit === 'PER_LOT' && unitDimension === 'WEIGHT_MASS') {
      const totalKg = normalizedBaseMilli / 1_000_000;
      if (totalKg > 0) {
        return Math.round((expectedPriceInr / totalKg) * 10000) / 10000;
      }
    }
    return null;
  }

  private validateLotUnitCompatibility(
    lotUnit: MarketplaceQuantityUnit,
    lotDimension: MarketplaceUnitDimension,
    listingUnit: MarketplaceQuantityUnit,
    listingDimension: MarketplaceUnitDimension
  ): void {
    if (lotDimension !== listingDimension) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_LISTING_UNIT_INCOMPATIBLE_WITH_LOT',
        title: 'Incompatible Measurement Unit',
        farmerFriendlyDetail: `This produce lot is measured in ${lotUnit} (${lotDimension}). Please list using a compatible unit.`,
      });
    }
    if (lotDimension === 'COUNT_CONTAINER' && lotUnit !== listingUnit) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_LISTING_UNIT_INCOMPATIBLE_WITH_LOT',
        title: 'Container Unit Must Match Lot',
        farmerFriendlyDetail: `This produce lot is counted in ${lotUnit}. Please use ${lotUnit} for accurate inventory reconciliation.`,
      });
    }
  }

  private async verifyActiveMembership(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<{
    readonly membershipRole: DomainRole;
    readonly canManageFarms: boolean;
    readonly phoneE164: string | null;
  }> {
    const res = await tx.query<{
      membership_role: DomainRole;
      can_manage_farms: boolean;
      status: string;
      phone_e164: string | null;
    }>(
      `SELECT tm.membership_role, tm.can_manage_farms, tm.status, ua.phone_e164
       FROM public.tenant_memberships tm
       INNER JOIN public.user_accounts ua
         ON ua.tenant_id = tm.tenant_id AND ua.id = tm.user_id
       WHERE tm.tenant_id = $1::UUID AND tm.user_id = $2::UUID`,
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
      phoneE164: row.phone_e164,
    };
  }

  private async checkActorCanModerateInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<boolean> {
    const membership = await this.verifyActiveMembership(tx, actor);
    const configuredPhones = this.getConfiguredModeratorPhones();
    if (configuredPhones.size > 0) {
      return Boolean(
        membership.phoneE164 && configuredPhones.has(membership.phoneE164)
      );
    }
    return (
      (membership.membershipRole === 'FARM_OPERATOR' ||
        membership.membershipRole === 'LAND_OWNER') &&
      membership.canManageFarms
    );
  }

  private async assertFarmMarketplaceAccess(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string,
    mode: 'VIEW' | 'MUTATE'
  ): Promise<void> {
    const membership = await this.verifyActiveMembership(tx, actor);

    const farmRes = await tx.query<{
      id: string;
      primary_operator_user_id: string;
    }>(
      `SELECT id, primary_operator_user_id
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
          'The farm linked to this produce lot could not be found in your workspace.',
      });
    }

    if (farm.primary_operator_user_id === actor.userId) {
      return;
    }

    const assignRes = await tx.query<{
      assignment_role: string;
      can_access_operational_data: boolean;
      assignment_status: string;
    }>(
      `SELECT assignment_role, can_access_operational_data, assignment_status
       FROM public.farm_management_assignments
       WHERE tenant_id = $1::UUID
         AND farm_id = $2::UUID
         AND assigned_user_id = $3::UUID
         AND assignment_status = 'ACTIVE'`,
      [actor.tenantId, farmId, actor.userId]
    );

    const assignment = assignRes.rows[0];
    if (assignment) {
      if (mode === 'VIEW' && assignment.can_access_operational_data) {
        return;
      }
      if (
        mode === 'MUTATE' &&
        assignment.can_access_operational_data &&
        (assignment.assignment_role === 'FARM_OPERATOR' ||
          assignment.assignment_role === 'FARM_MANAGER' ||
          assignment.assignment_role === 'FAMILY_MEMBER')
      ) {
        return;
      }
    }

    const relRes = await tx.query<{ grants_operational_access: boolean }>(
      `SELECT lr.grants_operational_access
       FROM public.land_relationships lr
       INNER JOIN public.land_parcels lp
         ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
       WHERE lr.tenant_id = $1::UUID
         AND lp.farm_id = $2::UUID
         AND lr.holder_user_id = $3::UUID
         AND lr.grants_operational_access = TRUE`,
      [actor.tenantId, farmId, actor.userId]
    );
    if (relRes.rows.length > 0) {
      return;
    }

    if (
      mode === 'VIEW' &&
      membership.membershipRole === 'LAND_OWNER' &&
      membership.canManageFarms
    ) {
      return;
    }

    throwFarmerDomainError({
      status: HttpStatus.FORBIDDEN,
      errorCode: 'ERR_MARKETPLACE_FARM_ACCESS_DENIED',
      title: 'Marketplace Listing Action Not Permitted',
      farmerFriendlyDetail:
        mode === 'MUTATE'
          ? 'Only the farm operator, assigned farm manager, or authorized family member can manage marketplace listings for this farm.'
          : 'You do not have permission to view marketplace listings for this farm.',
    });
  }

  private async appendAuditEvent(
    tx: TenantTransactionClient,
    params: {
      tenantId: string;
      actorUserId: string;
      entityType: 'MARKETPLACE_LISTING' | 'MARKETPLACE_LISTING_MEDIA';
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
        params.summaryText.slice(0, 255),
        payloadJson,
        eventSha256,
      ]
    );
  }

  private async getAllocatedBaseMilliForLot(
    tx: TenantTransactionClient,
    tenantId: string,
    produceLotId: string,
    excludeListingId?: string
  ): Promise<number> {
    const params: unknown[] = [
      tenantId,
      produceLotId,
      ALLOCATION_CONSUMING_STATUSES,
    ];
    let excludeClause = '';
    if (excludeListingId) {
      params.push(excludeListingId);
      excludeClause = ` AND id <> $4::UUID`;
    }
    const res = await tx.query<{ total_milli: string | null }>(
      `SELECT COALESCE(SUM(normalized_base_milli), 0)::TEXT AS total_milli
       FROM public.marketplace_produce_listings
       WHERE tenant_id = $1::UUID
         AND produce_lot_id = $2::UUID
         AND deleted_at IS NULL
         AND listing_status = ANY($3::VARCHAR[])
         ${excludeClause}`,
      params
    );
    return Number.parseInt(res.rows[0]?.total_milli ?? '0', 10);
  }

  private mapMediaRow(row: MarketplaceListingMediaRow): MarketplaceListingMediaDto {
    const mediaKind = getActivityMediaKind(row.mime_type) ?? 'IMAGE';
    return {
      id: row.id,
      listingId: row.listing_id,
      sourceType: row.source_type,
      sourceMediaId: row.source_media_id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      mediaKind,
      sizeBytes: Number(row.size_bytes),
      sha256Checksum: row.sha256_checksum.trim(),
      caption: row.caption,
      displayOrder: row.display_order,
      isPrimary: Boolean(row.is_primary),
      createdAt: this.toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
      contentUrl: `/api/v1/marketplace/listings/${row.listing_id}/media/${row.id}/content`,
      streamUrl: `/api/v1/marketplace/listings/${row.listing_id}/media/${row.id}/stream`,
    };
  }

  private async fetchListingMediaMap(
    tx: TenantTransactionClient,
    tenantId: string,
    listingIds: readonly string[]
  ): Promise<Map<string, MarketplaceListingMediaDto[]>> {
    const result = new Map<string, MarketplaceListingMediaDto[]>();
    if (listingIds.length === 0) return result;
    const res = await tx.query<MarketplaceListingMediaRow>(
      `SELECT *
       FROM public.marketplace_listing_media
       WHERE tenant_id = $1::UUID
         AND listing_id = ANY($2::UUID[])
         AND deleted_at IS NULL
       ORDER BY is_primary DESC, display_order ASC, created_at ASC`,
      [tenantId, listingIds]
    );
    for (const row of res.rows) {
      const mapped = this.mapMediaRow(row);
      const list = result.get(row.listing_id) ?? [];
      list.push(mapped);
      result.set(row.listing_id, list);
    }
    return result;
  }

  private async hydrateListingById(
    tx: TenantTransactionClient,
    tenantId: string,
    listingId: string
  ): Promise<MarketplaceListingResponseDto> {
    const res = await tx.query<MarketplaceListingJoinRow>(
      `SELECT
        l.*,
        f.display_alias AS farm_display_alias,
        p.display_alias AS plot_display_alias,
        h.harvest_code AS harvest_code,
        pl.lot_code AS lot_code,
        pl.public_display_id AS lot_public_display_id,
        pl.lot_status AS lot_status,
        pl.quantity AS lot_quantity,
        pl.unit AS lot_unit,
        pl.normalized_base_milli AS lot_normalized_base_milli
       FROM public.marketplace_produce_listings l
       INNER JOIN public.farms f
         ON f.tenant_id = l.tenant_id AND f.id = l.farm_id
       INNER JOIN public.plots p
         ON p.tenant_id = l.tenant_id AND p.id = l.plot_id
       INNER JOIN public.harvest_records h
         ON h.tenant_id = l.tenant_id AND h.id = l.harvest_id
       INNER JOIN public.produce_lots pl
         ON pl.tenant_id = l.tenant_id AND pl.id = l.produce_lot_id
       WHERE l.tenant_id = $1::UUID
         AND l.id = $2::UUID
         AND l.deleted_at IS NULL`,
      [tenantId, listingId]
    );
    const row = res.rows[0];
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_MARKETPLACE_LISTING_NOT_FOUND',
        title: 'Produce Listing Not Found',
        farmerFriendlyDetail:
          'The requested produce listing could not be found in your workspace.',
      });
    }
    const allocatedMilli = await this.getAllocatedBaseMilliForLot(
      tx,
      tenantId,
      row.produce_lot_id
    );
    const mediaMap = await this.fetchListingMediaMap(tx, tenantId, [row.id]);
    return this.mapListingRow(row, allocatedMilli, mediaMap.get(row.id) ?? []);
  }

  private mapListingRow(
    row: MarketplaceListingJoinRow,
    allocatedBaseMilliForLot: number,
    media: readonly MarketplaceListingMediaDto[]
  ): MarketplaceListingResponseDto {
    const lotNorm = Number(row.lot_normalized_base_milli);
    const remainingMilli = Math.max(0, lotNorm - allocatedBaseMilliForLot);
    const normBase = Number(row.normalized_base_milli);
    const reservedBase = Number(row.reserved_base_milli);

    return {
      id: row.id,
      tenantId: row.tenant_id,
      listingCode: row.listing_code,
      publicDisplayId: row.public_display_id,
      clientListingId: row.client_listing_id,
      farmId: row.farm_id,
      farmDisplayAlias: row.farm_display_alias,
      landParcelId: row.land_parcel_id,
      plotId: row.plot_id,
      plotDisplayAlias: row.plot_display_alias,
      cropCycleId: row.crop_cycle_id,
      harvestId: row.harvest_id,
      harvestCode: row.harvest_code,
      produceLotId: row.produce_lot_id,
      produceLotCode: row.lot_code,
      produceLotPublicDisplayId: row.lot_public_display_id,
      produceLotStatus: row.lot_status,
      lotQuantity: Number(row.lot_quantity),
      lotUnit: row.lot_unit,
      lotRemainingAvailableInLotUnit: this.convertBaseMilliToUnit(
        remainingMilli,
        row.lot_unit
      ),
      cropName: row.crop_name,
      varietySeedName: row.variety_seed_name,
      harvestDate: this.toIsoDateString(row.harvest_date),
      qualityGrade: row.quality_grade,
      qualityDeclarationType: row.quality_declaration_type,
      qualityNotes: row.quality_notes,
      organicClaimLabel: row.organic_claim_label ?? 'CONVENTIONAL',
      certificationApplicationId: row.certification_application_id ?? null,
      verifiedCertificateNumber: row.verified_certificate_number ?? null,
      verifiedCertificationScheme: row.verified_certification_scheme ?? null,
      verifiedCertificationAuthority: row.verified_certification_authority ?? null,
      verifiedCertificateValidUntil: row.verified_certificate_valid_until
        ? this.toIsoDateString(row.verified_certificate_valid_until)
        : null,
      organicClaimNote: row.organic_claim_note ?? null,
      displayTitle: row.display_title,
      description: row.description,
      listingLocale: row.listing_locale,
      availableQuantity: Number(row.available_quantity),
      unit: row.unit,
      unitDimension: row.unit_dimension,
      normalizedBaseMilli: normBase,
      reservedBaseMilli: reservedBase,
      unreservedBaseMilli: Math.max(0, normBase - reservedBase),
      minimumOrderQuantity:
        row.minimum_order_quantity !== null && row.minimum_order_quantity !== undefined
          ? Number(row.minimum_order_quantity)
          : null,
      minimumOrderUnit: row.minimum_order_unit,
      expectedPriceInr: Number(row.expected_price_inr),
      priceUnit: row.price_unit,
      normalizedPricePerKgInr:
        row.normalized_price_per_kg_inr !== null &&
        row.normalized_price_per_kg_inr !== undefined
          ? Number(row.normalized_price_per_kg_inr)
          : null,
      pricingMode: row.pricing_mode,
      availableFromDate: this.toIsoDateString(row.available_from_date),
      availableUntilDate: row.available_until_date
        ? this.toIsoDateString(row.available_until_date)
        : null,
      pickupStateName: row.pickup_state_name,
      pickupDistrictName: row.pickup_district_name,
      pickupTalukaName: row.pickup_taluka_name,
      pickupVillageName: row.pickup_village_name,
      pickupLocationLabel: row.pickup_location_label,
      deliveryOption: row.delivery_option,
      contactPreference: row.contact_preference,
      voiceAssistedEntry: Boolean(row.voice_assisted_entry),
      voiceConfirmedByFarmer: Boolean(row.voice_confirmed_by_farmer),
      numericConfirmationChecked: Boolean(row.numeric_confirmation_checked),
      listingStatus: row.listing_status,
      submittedForReviewAt: this.toIsoTimestamp(row.submitted_for_review_at),
      publishedAt: this.toIsoTimestamp(row.published_at),
      moderatedByUserId: row.moderated_by_user_id,
      moderatedAt: this.toIsoTimestamp(row.moderated_at),
      moderationDecision: row.moderation_decision,
      moderationNotes: row.moderation_notes,
      statusReason: row.status_reason,
      syncStatus: row.sync_status,
      createdByUserId: row.created_by_user_id,
      createdAt: this.toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
      updatedAt: this.toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
      version: Number(row.version),
      media,
    };
  }

  // ==========================================================================
  // 1. ELIGIBLE PRODUCE LOTS FOR LISTING PREFILL
  // ==========================================================================
  public async getEligibleProduceLots(
    actor: RequestActorContext,
    farmId?: string
  ): Promise<readonly EligibleProduceLotForListingDto[]> {
    const cleanFarmId =
      farmId && farmId.trim().length > 0
        ? this.assertUuid(farmId, 'farm')
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveMembership(tx, actor);

      const params: unknown[] = [actor.tenantId];
      let farmClause = '';
      if (cleanFarmId) {
        params.push(cleanFarmId);
        farmClause = ` AND pl.farm_id = $2::UUID`;
      }

      const lotsRes = await tx.query<{
        id: string;
        lot_code: string;
        public_display_id: string;
        lot_status: ProduceLotLifecycleStatus;
        farm_id: string;
        farm_display_alias: string;
        farm_state_name: string | null;
        farm_district_name: string | null;
        farm_taluka_name: string | null;
        farm_village_name: string | null;
        land_parcel_id: string;
        parcel_village_name: string | null;
        parcel_district_name: string | null;
        parcel_state_name: string | null;
        parcel_taluka_name: string | null;
        parcel_survey_gat: string | null;
        plot_id: string;
        plot_display_alias: string;
        crop_cycle_id: string;
        harvest_id: string;
        harvest_code: string;
        harvest_quantity: string | number;
        harvest_unit: string;
        crop_name: string;
        variety_seed_name: string | null;
        harvest_date: string | Date;
        quality_grade: ProduceQualityGrade;
        quality_declaration_type: QualityDeclarationType;
        quality_notes: string | null;
        quantity: string | number;
        unit: MarketplaceQuantityUnit;
        unit_dimension: MarketplaceUnitDimension;
        normalized_base_milli: string | number;
      }>(
        `SELECT
          pl.id, pl.lot_code, pl.public_display_id, pl.lot_status,
          pl.farm_id, f.display_alias AS farm_display_alias,
          f.state_code AS farm_state_name, f.district_name AS farm_district_name,
          f.taluka_name AS farm_taluka_name, f.village_name AS farm_village_name,
          pl.land_parcel_id,
          lp.village_name AS parcel_village_name, lp.district_name AS parcel_district_name,
          lp.state_code AS parcel_state_name, lp.taluka_name AS parcel_taluka_name,
          lp.survey_gat_number AS parcel_survey_gat,
          pl.plot_id, p.display_alias AS plot_display_alias,
          pl.crop_cycle_id, pl.harvest_id,
          h.harvest_code, h.quantity AS harvest_quantity, h.unit AS harvest_unit,
          pl.crop_name, pl.variety_seed_name, pl.harvest_date,
          pl.quality_grade, pl.quality_declaration_type, pl.quality_notes,
          pl.quantity, pl.unit, pl.unit_dimension, pl.normalized_base_milli
         FROM public.produce_lots pl
         INNER JOIN public.farms f
           ON f.tenant_id = pl.tenant_id AND f.id = pl.farm_id
         INNER JOIN public.land_parcels lp
           ON lp.tenant_id = pl.tenant_id AND lp.id = pl.land_parcel_id
         INNER JOIN public.plots p
           ON p.tenant_id = pl.tenant_id AND p.id = pl.plot_id
         INNER JOIN public.harvest_records h
           ON h.tenant_id = pl.tenant_id AND h.id = pl.harvest_id
         WHERE pl.tenant_id = $1::UUID
           AND pl.lot_status IN ('HARVESTED', 'STORED')
           ${farmClause}
         ORDER BY pl.harvest_date DESC, pl.created_at DESC`,
        params
      );

      if (lotsRes.rows.length === 0) {
        return [];
      }

      const lotIds = lotsRes.rows.map((r) => r.id);
      const harvestIds = Array.from(new Set(lotsRes.rows.map((r) => r.harvest_id)));

      const allocRes = await tx.query<{
        produce_lot_id: string;
        allocated_milli: string;
        active_count: string;
      }>(
        `SELECT
          produce_lot_id,
          COALESCE(SUM(normalized_base_milli), 0)::TEXT AS allocated_milli,
          COUNT(*)::TEXT AS active_count
         FROM public.marketplace_produce_listings
         WHERE tenant_id = $1::UUID
           AND produce_lot_id = ANY($2::UUID[])
           AND deleted_at IS NULL
           AND listing_status = ANY($3::VARCHAR[])
         GROUP BY produce_lot_id`,
        [actor.tenantId, lotIds, ALLOCATION_CONSUMING_STATUSES]
      );
      const allocMap = new Map(
        allocRes.rows.map((r) => [
          r.produce_lot_id,
          {
            allocatedMilli: Number.parseInt(r.allocated_milli, 10),
            activeCount: Number.parseInt(r.active_count, 10),
          },
        ])
      );

      const lotPhotoRes = await tx.query<{
        id: string;
        produce_lot_id: string;
        file_name: string;
        mime_type: string;
        size_bytes: number;
        caption: string | null;
      }>(
        `SELECT id, produce_lot_id, file_name, mime_type, size_bytes, caption
         FROM public.produce_lot_photos
         WHERE tenant_id = $1::UUID AND produce_lot_id = ANY($2::UUID[])
         ORDER BY created_at ASC`,
        [actor.tenantId, lotIds]
      );
      const lotPhotosMap = new Map<string, MarketplaceLotMediaReferenceDto[]>();
      for (const lp of lotPhotoRes.rows) {
        const arr = lotPhotosMap.get(lp.produce_lot_id) ?? [];
        arr.push({
          sourceType: 'LOT_REFERENCE',
          sourceMediaId: lp.id,
          fileName: lp.file_name,
          mimeType: lp.mime_type,
          sizeBytes: Number(lp.size_bytes),
          caption: lp.caption,
          contentUrl: `/api/v1/produce-lots/${lp.produce_lot_id}/photos/${lp.id}/content`,
        });
        lotPhotosMap.set(lp.produce_lot_id, arr);
      }

      const harvestPhotoRes = await tx.query<{
        id: string;
        harvest_id: string;
        file_name: string;
        mime_type: string;
        size_bytes: number;
        caption: string | null;
      }>(
        `SELECT id, harvest_id, file_name, mime_type, size_bytes, caption
         FROM public.harvest_record_photos
         WHERE tenant_id = $1::UUID AND harvest_id = ANY($2::UUID[])
         ORDER BY created_at ASC`,
        [actor.tenantId, harvestIds]
      );
      const harvestPhotosMap = new Map<string, MarketplaceLotMediaReferenceDto[]>();
      for (const hp of harvestPhotoRes.rows) {
        const arr = harvestPhotosMap.get(hp.harvest_id) ?? [];
        arr.push({
          sourceType: 'HARVEST_REFERENCE',
          sourceMediaId: hp.id,
          fileName: hp.file_name,
          mimeType: hp.mime_type,
          sizeBytes: Number(hp.size_bytes),
          caption: hp.caption,
          contentUrl: `/api/v1/harvests/${hp.harvest_id}/photos/${hp.id}/content`,
        });
        harvestPhotosMap.set(hp.harvest_id, arr);
      }

      const eligible: EligibleProduceLotForListingDto[] = [];
      for (const row of lotsRes.rows) {
        // Filter out farms the actor cannot view
        try {
          await this.assertFarmMarketplaceAccess(tx, actor, row.farm_id, 'VIEW');
        } catch {
          continue;
        }
        const lotNorm = Number(row.normalized_base_milli);
        const alloc = allocMap.get(row.id) ?? { allocatedMilli: 0, activeCount: 0 };
        const remainingMilli = Math.max(0, lotNorm - alloc.allocatedMilli);
        const village = row.parcel_village_name || row.farm_village_name || null;
        const taluka = row.parcel_taluka_name || row.farm_taluka_name || null;
        const district = row.parcel_district_name || row.farm_district_name || null;
        const state = row.parcel_state_name || row.farm_state_name || null;
        const locationParts = [village, taluka, district, state].filter(
          (v): v is string => Boolean(v && v.trim().length > 0)
        );
        const defaultPickupLocationLabel =
          locationParts.length > 0
            ? locationParts.join(', ')
            : row.farm_display_alias;

        const mediaRefs = [
          ...(lotPhotosMap.get(row.id) ?? []),
          ...(harvestPhotosMap.get(row.harvest_id) ?? []),
        ];

        eligible.push({
          produceLotId: row.id,
          lotCode: row.lot_code,
          publicDisplayId: row.public_display_id,
          lotStatus: row.lot_status,
          farmId: row.farm_id,
          farmDisplayAlias: row.farm_display_alias,
          landParcelId: row.land_parcel_id,
          parcelDisplayLabel: row.parcel_survey_gat
            ? `Survey/Gat ${row.parcel_survey_gat}`
            : row.parcel_village_name || 'Parcel',
          plotId: row.plot_id,
          plotDisplayAlias: row.plot_display_alias,
          cropCycleId: row.crop_cycle_id,
          harvestId: row.harvest_id,
          harvestCode: row.harvest_code,
          cropName: row.crop_name,
          varietySeedName: row.variety_seed_name,
          harvestDate: this.toIsoDateString(row.harvest_date),
          qualityGrade: row.quality_grade,
          qualityDeclarationType: row.quality_declaration_type,
          qualityNotes: row.quality_notes,
          originalHarvestQuantity: Number(row.harvest_quantity),
          originalHarvestUnit: row.harvest_unit,
          lotQuantity: Number(row.quantity),
          lotUnit: row.unit,
          lotUnitDimension: row.unit_dimension,
          lotNormalizedBaseMilli: lotNorm,
          alreadyListedBaseMilli: alloc.allocatedMilli,
          remainingAvailableBaseMilli: remainingMilli,
          remainingAvailableInLotUnit: this.convertBaseMilliToUnit(
            remainingMilli,
            row.unit
          ),
          activeListingCount: alloc.activeCount,
          defaultPickupState: state,
          defaultPickupDistrict: district,
          defaultPickupTaluka: taluka,
          defaultPickupVillage: village,
          defaultPickupLocationLabel,
          availableMediaReferences: mediaRefs,
        });
      }

      return eligible;
    });
  }

  // ==========================================================================
  // 2. FARMER MARKETPLACE DASHBOARD & LISTINGS QUERY
  // ==========================================================================
  public async getMarketplaceDashboard(
    actor: RequestActorContext,
    filters: MarketplaceListingFilterQueryDto = {}
  ): Promise<MarketplaceDashboardResponseDto> {
    const cleanFarmId =
      filters.farmId && filters.farmId.trim().length > 0
        ? this.assertUuid(filters.farmId, 'farm')
        : null;
    const cleanLotId =
      filters.produceLotId && filters.produceLotId.trim().length > 0
        ? this.assertUuid(filters.produceLotId, 'produce lot')
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveMembership(tx, actor);
      const actorCanModerate = await this.checkActorCanModerateInTx(tx, actor);

      const allRowsRes = await tx.query<MarketplaceListingJoinRow>(
        `SELECT
          l.*,
          f.display_alias AS farm_display_alias,
          p.display_alias AS plot_display_alias,
          h.harvest_code AS harvest_code,
          pl.lot_code AS lot_code,
          pl.public_display_id AS lot_public_display_id,
          pl.lot_status AS lot_status,
          pl.quantity AS lot_quantity,
          pl.unit AS lot_unit,
          pl.normalized_base_milli AS lot_normalized_base_milli
         FROM public.marketplace_produce_listings l
         INNER JOIN public.farms f
           ON f.tenant_id = l.tenant_id AND f.id = l.farm_id
         INNER JOIN public.plots p
           ON p.tenant_id = l.tenant_id AND p.id = l.plot_id
         INNER JOIN public.harvest_records h
           ON h.tenant_id = l.tenant_id AND h.id = l.harvest_id
         INNER JOIN public.produce_lots pl
           ON pl.tenant_id = l.tenant_id AND pl.id = l.produce_lot_id
         WHERE l.tenant_id = $1::UUID
           AND l.deleted_at IS NULL
         ORDER BY l.updated_at DESC, l.created_at DESC`,
        [actor.tenantId]
      );

      // Compute per-lot allocations across all non-deleted active listings
      const lotAllocatedMap = new Map<string, number>();
      for (const r of allRowsRes.rows) {
        if (ALLOCATION_CONSUMING_STATUSES.includes(r.listing_status)) {
          lotAllocatedMap.set(
            r.produce_lot_id,
            (lotAllocatedMap.get(r.produce_lot_id) ?? 0) +
              Number(r.normalized_base_milli)
          );
        }
      }

      // Filter by farms the actor can view
      const farmAccessCache = new Map<string, boolean>();
      const visibleRows: MarketplaceListingJoinRow[] = [];
      for (const r of allRowsRes.rows) {
        if (!farmAccessCache.has(r.farm_id)) {
          try {
            await this.assertFarmMarketplaceAccess(tx, actor, r.farm_id, 'VIEW');
            farmAccessCache.set(r.farm_id, true);
          } catch {
            farmAccessCache.set(r.farm_id, false);
          }
        }
        if (farmAccessCache.get(r.farm_id)) {
          visibleRows.push(r);
        }
      }

      let publishedCount = 0;
      let pendingReviewCount = 0;
      let draftCount = 0;
      let pausedCount = 0;
      let soldOutCount = 0;
      let withdrawnOrArchivedCount = 0;
      let rejectedCount = 0;
      let totalWeightMilli = 0;
      let totalVolumeMilli = 0;
      let totalCountMilli = 0;

      for (const r of visibleRows) {
        switch (r.listing_status) {
          case 'PUBLISHED':
            publishedCount += 1;
            break;
          case 'PENDING_REVIEW':
            pendingReviewCount += 1;
            break;
          case 'DRAFT':
            draftCount += 1;
            break;
          case 'PAUSED':
            pausedCount += 1;
            break;
          case 'SOLD_OUT':
            soldOutCount += 1;
            break;
          case 'WITHDRAWN':
          case 'ARCHIVED':
            withdrawnOrArchivedCount += 1;
            break;
          case 'REJECTED':
            rejectedCount += 1;
            break;
        }
        if (
          r.listing_status === 'PUBLISHED' ||
          r.listing_status === 'PENDING_REVIEW' ||
          r.listing_status === 'PAUSED'
        ) {
          if (r.unit_dimension === 'WEIGHT_MASS') {
            totalWeightMilli += Number(r.normalized_base_milli);
          } else if (r.unit_dimension === 'VOLUME') {
            totalVolumeMilli += Number(r.normalized_base_milli);
          } else {
            totalCountMilli += Number(r.normalized_base_milli);
          }
        }
      }

      const eligibleLotsRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.produce_lots
         WHERE tenant_id = $1::UUID
           AND lot_status IN ('HARVESTED', 'STORED')`,
        [actor.tenantId]
      );

      let filtered = visibleRows;
      if (cleanFarmId) {
        filtered = filtered.filter((r) => r.farm_id === cleanFarmId);
      }
      if (cleanLotId) {
        filtered = filtered.filter((r) => r.produce_lot_id === cleanLotId);
      }
      if (filters.status && filters.status !== 'ALL') {
        if (filters.status === 'WITHDRAWN_OR_ARCHIVED') {
          filtered = filtered.filter(
            (r) =>
              r.listing_status === 'WITHDRAWN' || r.listing_status === 'ARCHIVED'
          );
        } else {
          filtered = filtered.filter((r) => r.listing_status === filters.status);
        }
      }
      if (filters.search && filters.search.trim().length > 0) {
        const needle = filters.search.trim().toLowerCase();
        filtered = filtered.filter(
          (r) =>
            r.display_title.toLowerCase().includes(needle) ||
            r.crop_name.toLowerCase().includes(needle) ||
            (r.variety_seed_name ?? '').toLowerCase().includes(needle) ||
            r.listing_code.toLowerCase().includes(needle) ||
            r.lot_code.toLowerCase().includes(needle) ||
            r.pickup_location_label.toLowerCase().includes(needle)
        );
      }

      const totalCount = filtered.length;
      const offset = Math.max(0, Number(filters.offset ?? 0) || 0);
      const limit = Math.min(100, Math.max(1, Number(filters.limit ?? 50) || 50));
      const paged = filtered.slice(offset, offset + limit);

      const mediaMap = await this.fetchListingMediaMap(
        tx,
        actor.tenantId,
        paged.map((r) => r.id)
      );

      const items = paged.map((r) =>
        this.mapListingRow(
          r,
          lotAllocatedMap.get(r.produce_lot_id) ?? 0,
          mediaMap.get(r.id) ?? []
        )
      );

      return {
        summary: {
          totalListings: visibleRows.length,
          publishedCount,
          pendingReviewCount,
          draftCount,
          pausedCount,
          soldOutCount,
          withdrawnOrArchivedCount,
          rejectedCount,
          totalActiveListedKgEquivalent:
            Math.round((totalWeightMilli / 1_000_000) * 1000) / 1000,
          totalActiveListedLitreEquivalent:
            Math.round((totalVolumeMilli / 1_000_000) * 1000) / 1000,
          totalActiveListedCountUnits:
            Math.round((totalCountMilli / 1_000) * 1000) / 1000,
          eligibleProduceLotsCount: Number.parseInt(
            eligibleLotsRes.rows[0]?.cnt ?? '0',
            10
          ),
          moderationRequired: this.isModerationRequired(),
          actorCanModerate,
        },
        items,
        totalCount,
      };
    });
  }

  public async getListingById(
    actor: RequestActorContext,
    listingId: string
  ): Promise<MarketplaceListingResponseDto> {
    const cleanId = this.assertUuid(listingId, 'produce listing');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const listing = await this.hydrateListingById(tx, actor.tenantId, cleanId);
      await this.assertFarmMarketplaceAccess(tx, actor, listing.farmId, 'VIEW');
      return listing;
    });
  }

  // ==========================================================================
  // 3. CREATE PRODUCE LISTING (WITH TRANSACTIONAL `FOR UPDATE` RECONCILIATION)
  // ==========================================================================
  public async createProduceListing(
    actor: RequestActorContext,
    dto: CreateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const cleanLotId = this.assertUuid(dto.produceLotId, 'produce lot');
    const displayTitle = (dto.displayTitle ?? '').trim();
    if (displayTitle.length < 3 || displayTitle.length > 180) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_LISTING_TITLE',
        title: 'Enter Listing Title',
        farmerFriendlyDetail:
          'Please enter a clear produce title between 3 and 180 characters.',
      });
    }

    const description = dto.description?.trim() || null;
    if (description && description.length > 2000) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_LISTING_DESCRIPTION_TOO_LONG',
        title: 'Description Too Long',
        farmerFriendlyDetail:
          'Please keep the produce description under 2,000 characters.',
      });
    }

    const qtyNorm = this.normalizeQuantity(
      dto.availableQuantity,
      dto.unit,
      'available quantity'
    );

    let minOrderQty: number | null = null;
    let minOrderUnit: MarketplaceQuantityUnit | null = null;
    let minOrderNormMilli: number | null = null;

    if (
      dto.minimumOrderQuantity !== undefined &&
      dto.minimumOrderQuantity !== null
    ) {
      const resolvedMinUnit = dto.minimumOrderUnit ?? dto.unit;
      const minNorm = this.normalizeQuantity(
        dto.minimumOrderQuantity,
        resolvedMinUnit,
        'minimum order quantity'
      );
      this.validateLotUnitCompatibility(
        qtyNorm.unit,
        qtyNorm.unitDimension,
        minNorm.unit,
        minNorm.unitDimension
      );
      if (minNorm.normalizedBaseMilli > qtyNorm.normalizedBaseMilli) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_MIN_ORDER_EXCEEDS_AVAILABLE',
          title: 'Minimum Order Exceeds Listed Quantity',
          farmerFriendlyDetail:
            'Minimum order quantity cannot be greater than the available listed quantity.',
        });
      }
      minOrderQty = minNorm.cleanQuantity;
      minOrderUnit = minNorm.unit;
      minOrderNormMilli = minNorm.normalizedBaseMilli;
    }

    if (
      typeof dto.expectedPriceInr !== 'number' ||
      !Number.isFinite(dto.expectedPriceInr) ||
      dto.expectedPriceInr <= 0 ||
      dto.expectedPriceInr > 100_000_000
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_EXPECTED_PRICE',
        title: 'Invalid Expected Price',
        farmerFriendlyDetail:
          'Please enter a valid expected price in ₹ greater than 0.',
      });
    }
    const expectedPriceInr = Math.round(dto.expectedPriceInr * 100) / 100;

    if (!VALID_PRICE_UNITS.has(dto.priceUnit)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PRICE_UNIT',
        title: 'Invalid Price Unit',
        farmerFriendlyDetail:
          'Please select a valid price unit (e.g. per kg, per quintal, per crate).',
      });
    }

    const pricingMode: MarketplacePricingMode = dto.pricingMode ?? 'NEGOTIABLE';
    if (!VALID_PRICING_MODES.has(pricingMode)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PRICING_MODE',
        title: 'Invalid Pricing Mode',
        farmerFriendlyDetail: 'Please select Fixed or Negotiable price.',
      });
    }

    const availableFromDate = this.assertIsoDate(
      dto.availableFromDate,
      'availability start date'
    );
    const availableUntilDate =
      dto.availableUntilDate && dto.availableUntilDate.trim().length > 0
        ? this.assertIsoDate(dto.availableUntilDate, 'availability end date')
        : null;
    if (availableUntilDate && availableUntilDate < availableFromDate) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_AVAILABILITY_DATE_RANGE',
        title: 'Invalid Availability Dates',
        farmerFriendlyDetail:
          'Availability end date cannot be earlier than the start date.',
      });
    }

    const pickupLocationLabel = (dto.pickupLocationLabel ?? '').trim();
    if (pickupLocationLabel.length < 2 || pickupLocationLabel.length > 200) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PICKUP_LOCATION_REQUIRED',
        title: 'Pickup Location Required',
        farmerFriendlyDetail:
          'Please enter the village, taluka, or farm-gate pickup location.',
      });
    }

    const deliveryOption: MarketplaceDeliveryOption =
      dto.deliveryOption ?? 'FARM_GATE_PICKUP';
    if (!VALID_DELIVERY_OPTIONS.has(deliveryOption)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DELIVERY_OPTION',
        title: 'Invalid Delivery Option',
        farmerFriendlyDetail: 'Please choose a valid pickup or delivery option.',
      });
    }

    const contactPreference: MarketplaceContactPreference =
      dto.contactPreference ?? 'PLATFORM_INQUIRY_ONLY';
    if (!VALID_CONTACT_PREFERENCES.has(contactPreference)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CONTACT_PREFERENCE',
        title: 'Invalid Contact Preference',
        farmerFriendlyDetail: 'Please select a valid buyer contact preference.',
      });
    }

    const listingLocale: SupportedFarmerLocale =
      dto.listingLocale === 'hi' || dto.listingLocale === 'mr'
        ? dto.listingLocale
        : actor.locale;

    const voiceAssistedEntry = Boolean(dto.voiceAssistedEntry);
    const voiceConfirmedByFarmer = Boolean(dto.voiceConfirmedByFarmer);
    const numericConfirmationChecked = Boolean(dto.numericConfirmationChecked);
    const submitForReview = Boolean(dto.submitForReview);

    // Voice & numeric confirmation safeguards before submitting/publishing
    if (submitForReview) {
      if (voiceAssistedEntry && !voiceConfirmedByFarmer) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_VOICE_CONFIRMATION_REQUIRED',
          title: 'Confirm Voice Entry Before Submitting',
          farmerFriendlyDetail:
            'Voice-assisted entries can never be published automatically. Please review and confirm the text before submitting.',
        });
      }
      if (!numericConfirmationChecked) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_NUMERIC_CONFIRMATION_REQUIRED',
          title: 'Confirm Quantity and Price',
          farmerFriendlyDetail:
            'Please verify and confirm the listed quantity and expected price in ₹ before submitting.',
        });
      }
    }

    const normalizedPricePerKgInr = this.computeNormalizedPricePerKgInr(
      expectedPriceInr,
      dto.priceUnit,
      qtyNorm.unitDimension,
      qtyNorm.normalizedBaseMilli
    );

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      // Idempotency check for offline-first replay
      const clientListingId =
        dto.clientListingId?.trim() || `lst-${generateUuidV7()}`;
      const existingRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.marketplace_produce_listings
         WHERE tenant_id = $1::UUID AND client_listing_id = $2`,
        [actor.tenantId, clientListingId]
      );
      if (existingRes.rows[0]) {
        const existing = await this.hydrateListingById(
          tx,
          actor.tenantId,
          existingRes.rows[0].id
        );
        return {
          ...existing,
          farmerFeedback: buildFarmerFeedback(
            'MARKETPLACE_LISTING_SAVED_SUCCESS',
            actor.locale,
            'This produce listing was already synchronized safely without creating a duplicate.'
          ),
        };
      }

      if (this.subscriptionEntitlements) {
        await this.subscriptionEntitlements.assertUsageQuotaInTx(
          tx,
          actor,
          'max_marketplace_listings',
          1
        );
      }

      // Lock parent Produce Lot row (`FOR UPDATE`) to prevent concurrent over-allocation!
      const lotRes = await tx.query<ProduceLotLockedRow>(
        `SELECT *
         FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, cleanLotId]
      );
      const lot = lotRes.rows[0];
      if (!lot) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCE_LOT_NOT_FOUND',
          title: 'Produce Lot Not Found',
          farmerFriendlyDetail:
            'The selected produce lot could not be found in your workspace.',
        });
      }

      await this.assertFarmMarketplaceAccess(tx, actor, lot.farm_id, 'MUTATE');

      if (!ELIGIBLE_LOT_STATUSES.has(lot.lot_status)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PRODUCE_LOT_NOT_ELIGIBLE_FOR_LISTING',
          title: 'Produce Lot Not Eligible for Listing',
          farmerFriendlyDetail: `Produce lot ${lot.lot_code} has status ${lot.lot_status}. Only HARVESTED or STORED produce lots can be listed for sale.`,
        });
      }

      this.validateLotUnitCompatibility(
        lot.unit,
        lot.unit_dimension,
        qtyNorm.unit,
        qtyNorm.unitDimension
      );

      const lotTotalBaseMilli = Number(lot.normalized_base_milli);
      const alreadyAllocatedMilli = await this.getAllocatedBaseMilliForLot(
        tx,
        actor.tenantId,
        lot.id
      );
      const remainingBaseMilli = lotTotalBaseMilli - alreadyAllocatedMilli;

      if (qtyNorm.normalizedBaseMilli > remainingBaseMilli) {
        const remainingInLotUnit = this.convertBaseMilliToUnit(
          Math.max(0, remainingBaseMilli),
          lot.unit
        );
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE',
          title: 'Listed Quantity Exceeds Available Produce Lot',
          farmerFriendlyDetail: `Only ${remainingInLotUnit} ${lot.unit} remains available in produce lot ${lot.lot_code} (total lot: ${Number(lot.quantity)} ${lot.unit}). Please reduce the listing quantity.`,
        });
      }

      const qualityGrade: ProduceQualityGrade =
        dto.qualityGrade && VALID_QUALITY_GRADES.has(dto.qualityGrade)
          ? dto.qualityGrade
          : lot.quality_grade;
      const qualityNotes =
        dto.qualityNotes !== undefined
          ? dto.qualityNotes.trim() || null
          : lot.quality_notes;

      const listingId = generateUuidV7();
      const shortSeq = listingId.replace(/-/g, '').slice(-6).toUpperCase();
      const listingCode = `LST-${shortSeq}`;
      const publicDisplayId = buildPublicDisplayId(
        'KRS',
        dto.pickupStateName ?? 'IN',
        'MKT',
        listingId
      );

      const moderationRequired = this.isModerationRequired();
      const initialStatus: MarketplaceListingStatus = submitForReview
        ? moderationRequired
          ? 'PENDING_REVIEW'
          : 'PUBLISHED'
        : 'DRAFT';
      const nowIso = new Date().toISOString();

      const verifiedOrganic =
        this.organicCertification &&
        (dto.organicClaimLabel !== undefined ||
          dto.certificationApplicationId !== undefined)
          ? await this.organicCertification.verifyOrganicClaimForListingTx(tx, {
              tenantId: actor.tenantId,
              farmId: lot.farm_id,
              landParcelId: lot.land_parcel_id,
              cropName: lot.crop_name,
              organicClaimLabel: dto.organicClaimLabel,
              certificationApplicationId: dto.certificationApplicationId,
            })
          : {
              organicClaimLabel: 'CONVENTIONAL' as OrganicMarketplaceClaimLabel,
              qualityDeclarationType: lot.quality_declaration_type,
              certificationApplicationId: null,
              verifiedCertificateNumber: null,
              verifiedCertificationScheme: null,
              verifiedCertificationAuthority: null,
              verifiedCertificateValidUntil: null,
              organicClaimNote: null,
            };

      await tx.query(
        `INSERT INTO public.marketplace_produce_listings (
          id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id, harvest_id, produce_lot_id,
          listing_code, public_display_id, client_listing_id,
          crop_name, variety_seed_name, harvest_date,
          quality_grade, quality_declaration_type, quality_notes,
          organic_claim_label, certification_application_id,
          verified_certificate_number, verified_certification_scheme,
          verified_certification_authority, verified_certificate_valid_until, organic_claim_note,
          display_title, description, listing_locale,
          available_quantity, unit, unit_dimension, normalized_base_milli, reserved_base_milli,
          minimum_order_quantity, minimum_order_unit, minimum_order_normalized_base_milli,
          expected_price_inr, price_unit, normalized_price_per_kg_inr, pricing_mode,
          available_from_date, available_until_date,
          pickup_state_name, pickup_district_name, pickup_taluka_name, pickup_village_name, pickup_location_label,
          delivery_option, contact_preference,
          voice_assisted_entry, voice_confirmed_by_farmer, numeric_confirmation_checked,
          listing_status, submitted_for_review_at, published_at,
          sync_status, created_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID, $7::UUID, $8::UUID,
          $9, $10, $11,
          $12, $13, $14::DATE,
          $15, $16, $17,
          $18, $19::UUID,
          $20, $21,
          $22, $23::DATE, $24,
          $25, $26, $27,
          $28, $29, $30, $31, 0,
          $32, $33, $34,
          $35, $36, $37, $38,
          $39::DATE, $40::DATE,
          $41, $42, $43, $44, $45,
          $46, $47,
          $48, $49, $50,
          $51, $52::TIMESTAMPTZ, $53::TIMESTAMPTZ,
          $54, $55::UUID
        )`,
        [
          listingId,
          actor.tenantId,
          lot.farm_id,
          lot.land_parcel_id,
          lot.plot_id,
          lot.crop_cycle_id,
          lot.harvest_id,
          lot.id,
          listingCode,
          publicDisplayId,
          clientListingId,
          lot.crop_name,
          lot.variety_seed_name,
          this.toIsoDateString(lot.harvest_date),
          qualityGrade,
          verifiedOrganic.qualityDeclarationType,
          qualityNotes,
          verifiedOrganic.organicClaimLabel,
          verifiedOrganic.certificationApplicationId,
          verifiedOrganic.verifiedCertificateNumber,
          verifiedOrganic.verifiedCertificationScheme,
          verifiedOrganic.verifiedCertificationAuthority,
          verifiedOrganic.verifiedCertificateValidUntil,
          verifiedOrganic.organicClaimNote,
          displayTitle,
          description,
          listingLocale,
          qtyNorm.cleanQuantity,
          qtyNorm.unit,
          qtyNorm.unitDimension,
          qtyNorm.normalizedBaseMilli,
          minOrderQty,
          minOrderUnit,
          minOrderNormMilli,
          expectedPriceInr,
          dto.priceUnit,
          normalizedPricePerKgInr,
          pricingMode,
          availableFromDate,
          availableUntilDate,
          dto.pickupStateName?.trim() || null,
          dto.pickupDistrictName?.trim() || null,
          dto.pickupTalukaName?.trim() || null,
          dto.pickupVillageName?.trim() || null,
          pickupLocationLabel,
          deliveryOption,
          contactPreference,
          voiceAssistedEntry,
          voiceConfirmedByFarmer,
          numericConfirmationChecked,
          initialStatus,
          initialStatus === 'PENDING_REVIEW' ? nowIso : null,
          initialStatus === 'PUBLISHED' ? nowIso : null,
          dto.syncStatus === 'PENDING_SYNC' ? 'PENDING_SYNC' : 'SYNCHRONIZED',
          actor.userId,
        ]
      );

      // Attach referenced lot/harvest photos without duplicating binaries
      await this.attachReferencedMediaToListing(
        tx,
        actor,
        listingId,
        lot.id,
        lot.harvest_id,
        dto.reuseLotPhotoIds
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_LISTING',
        entityId: listingId,
        actionType: 'MARKETPLACE_LISTING_CREATED',
        summaryText: `Created marketplace listing ${listingCode} (${qtyNorm.cleanQuantity} ${qtyNorm.unit} ${lot.crop_name}) from lot ${lot.lot_code} in status ${initialStatus}.`,
        payload: {
          listingCode,
          produceLotId: lot.id,
          produceLotCode: lot.lot_code,
          harvestId: lot.harvest_id,
          availableQuantity: qtyNorm.cleanQuantity,
          unit: qtyNorm.unit,
          normalizedBaseMilli: qtyNorm.normalizedBaseMilli,
          expectedPriceInr,
          priceUnit: dto.priceUnit,
          initialStatus,
          voiceAssistedEntry,
          voiceConfirmedByFarmer,
          numericConfirmationChecked,
        },
      });

      const created = await this.hydrateListingById(tx, actor.tenantId, listingId);
      return {
        ...created,
        farmerFeedback: buildFarmerFeedback(
          'MARKETPLACE_LISTING_SAVED_SUCCESS',
          actor.locale,
          initialStatus === 'PENDING_REVIEW'
            ? `Listing ${listingCode} submitted for review and awaiting approval.`
            : initialStatus === 'PUBLISHED'
              ? `Listing ${listingCode} is now published and ready for buyer discovery.`
              : `Draft listing ${listingCode} saved. You can review and submit it anytime.`
        ),
      };
    });
  }

  private async attachReferencedMediaToListing(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    listingId: string,
    produceLotId: string,
    harvestId: string,
    selectedPhotoIds?: readonly string[]
  ): Promise<void> {
    // If reuseLotPhotoIds is explicitly provided (even empty array), use those IDs;
    // if undefined, auto-attach existing lot photos so farmer gets instant prefill without duplicating binaries.
    const lotPhotosRes = await tx.query<{
      id: string;
      storage_object_key: string;
      scoped_object_key: string;
      file_name: string;
      mime_type: string;
      size_bytes: number;
      sha256_checksum: string;
      caption: string | null;
    }>(
      `SELECT id, storage_object_key, scoped_object_key, file_name, mime_type, size_bytes, sha256_checksum, caption
       FROM public.produce_lot_photos
       WHERE tenant_id = $1::UUID AND produce_lot_id = $2::UUID
       ORDER BY created_at ASC`,
      [actor.tenantId, produceLotId]
    );

    const harvestPhotosRes = await tx.query<{
      id: string;
      storage_object_key: string;
      scoped_object_key: string;
      file_name: string;
      mime_type: string;
      size_bytes: number;
      sha256_checksum: string;
      caption: string | null;
    }>(
      `SELECT id, storage_object_key, scoped_object_key, file_name, mime_type, size_bytes, sha256_checksum, caption
       FROM public.harvest_record_photos
       WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID
       ORDER BY created_at ASC`,
      [actor.tenantId, harvestId]
    );

    const selectedSet =
      selectedPhotoIds !== undefined ? new Set(selectedPhotoIds) : null;

    type CandidateRef = {
      sourceType: 'LOT_REFERENCE' | 'HARVEST_REFERENCE';
      row: (typeof lotPhotosRes.rows)[number];
    };
    const candidates: CandidateRef[] = [];
    for (const r of lotPhotosRes.rows) {
      if (selectedSet === null || selectedSet.has(r.id)) {
        candidates.push({ sourceType: 'LOT_REFERENCE', row: r });
      }
    }
    if (selectedSet !== null) {
      for (const r of harvestPhotosRes.rows) {
        if (selectedSet.has(r.id)) {
          candidates.push({ sourceType: 'HARVEST_REFERENCE', row: r });
        }
      }
    }

    let order = 0;
    for (const item of candidates) {
      const mediaId = generateUuidV7();
      await tx.query(
        `INSERT INTO public.marketplace_listing_media (
          id, tenant_id, listing_id, source_type, source_media_id,
          storage_object_key, scoped_object_key, file_name, mime_type,
          size_bytes, sha256_checksum, caption, display_order, is_primary, uploaded_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4, $5::UUID,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15::UUID
        )`,
        [
          mediaId,
          actor.tenantId,
          listingId,
          item.sourceType,
          item.row.id,
          item.row.storage_object_key,
          item.row.scoped_object_key,
          item.row.file_name,
          item.row.mime_type,
          Math.min(HARD_STORAGE_MAX_BYTES, Number(item.row.size_bytes)),
          item.row.sha256_checksum.trim(),
          item.row.caption,
          order,
          order === 0,
          actor.userId,
        ]
      );
      order += 1;
    }
  }

  // ==========================================================================
  // 4. UPDATE PRODUCE LISTING (DRAFT, REJECTED, PAUSED)
  // ==========================================================================
  public async updateProduceListing(
    actor: RequestActorContext,
    listingId: string,
    dto: UpdateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const cleanId = this.assertUuid(listingId, 'produce listing');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        farm_id: string;
        land_parcel_id: string;
        crop_name: string;
        produce_lot_id: string;
        listing_code: string;
        listing_status: MarketplaceListingStatus;
        display_title: string;
        description: string | null;
        listing_locale: SupportedFarmerLocale;
        available_quantity: string | number;
        unit: MarketplaceQuantityUnit;
        unit_dimension: MarketplaceUnitDimension;
        normalized_base_milli: string | number;
        reserved_base_milli: string | number;
        minimum_order_quantity: string | number | null;
        minimum_order_unit: MarketplaceQuantityUnit | null;
        minimum_order_normalized_base_milli: string | number | null;
        expected_price_inr: string | number;
        price_unit: MarketplacePriceUnit;
        pricing_mode: MarketplacePricingMode;
        quality_grade: ProduceQualityGrade;
        quality_notes: string | null;
        available_from_date: string | Date;
        available_until_date: string | Date | null;
        pickup_state_name: string | null;
        pickup_district_name: string | null;
        pickup_taluka_name: string | null;
        pickup_village_name: string | null;
        pickup_location_label: string;
        delivery_option: MarketplaceDeliveryOption;
        contact_preference: MarketplaceContactPreference;
        organic_claim_label: 'CONVENTIONAL' | 'ORGANIC_PRACTICES_DECLARED' | 'IN_CONVERSION' | 'PGS_CERTIFIED' | 'NPOP_CERTIFIED' | null;
        certification_application_id: string | null;
        voice_assisted_entry: boolean;
        voice_confirmed_by_farmer: boolean;
        numeric_confirmation_checked: boolean;
      }>(
        `SELECT * FROM public.marketplace_produce_listings
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const current = currentRes.rows[0];
      if (!current) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MARKETPLACE_LISTING_NOT_FOUND',
          title: 'Produce Listing Not Found',
          farmerFriendlyDetail:
            'The produce listing could not be found in your workspace.',
        });
      }

      await this.assertFarmMarketplaceAccess(tx, actor, current.farm_id, 'MUTATE');

      if (
        current.listing_status !== 'DRAFT' &&
        current.listing_status !== 'REJECTED' &&
        current.listing_status !== 'PAUSED'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_LISTING_NOT_EDITABLE_IN_STATUS',
          title: 'Pause Listing Before Editing',
          farmerFriendlyDetail: `Listings in ${current.listing_status} status cannot be edited directly. Pause a published listing first, or edit a draft/rejected listing.`,
        });
      }

      // Lock parent Produce Lot for quantity reconciliation
      const lotRes = await tx.query<ProduceLotLockedRow>(
        `SELECT * FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, current.produce_lot_id]
      );
      const lot = lotRes.rows[0];
      if (!lot) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCE_LOT_NOT_FOUND',
          title: 'Parent Produce Lot Missing',
          farmerFriendlyDetail: 'The linked produce lot could not be found.',
        });
      }

      const nextTitle =
        dto.displayTitle !== undefined
          ? dto.displayTitle.trim()
          : current.display_title;
      if (nextTitle.length < 3 || nextTitle.length > 180) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_LISTING_TITLE',
          title: 'Invalid Listing Title',
          farmerFriendlyDetail:
            'Listing title must be between 3 and 180 characters.',
        });
      }

      const nextDescription =
        dto.description !== undefined
          ? dto.description?.trim() || null
          : current.description;
      const nextLocale: SupportedFarmerLocale =
        dto.listingLocale === 'hi' ||
        dto.listingLocale === 'mr' ||
        dto.listingLocale === 'en'
          ? dto.listingLocale
          : current.listing_locale;

      const nextUnit = dto.unit ?? current.unit;
      const nextQuantity =
        dto.availableQuantity !== undefined
          ? dto.availableQuantity
          : Number(current.available_quantity);
      const qtyNorm = this.normalizeQuantity(
        nextQuantity,
        nextUnit,
        'available quantity'
      );
      this.validateLotUnitCompatibility(
        lot.unit,
        lot.unit_dimension,
        qtyNorm.unit,
        qtyNorm.unitDimension
      );

      if (qtyNorm.normalizedBaseMilli < Number(current.reserved_base_milli)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_LISTING_QUANTITY_BELOW_RESERVED',
          title: 'Cannot Reduce Below Reserved Quantity',
          farmerFriendlyDetail:
            'Available quantity cannot be reduced below the quantity already reserved.',
        });
      }

      const otherAllocatedMilli = await this.getAllocatedBaseMilliForLot(
        tx,
        actor.tenantId,
        lot.id,
        current.id
      );
      const remainingBaseMilli =
        Number(lot.normalized_base_milli) - otherAllocatedMilli;
      if (qtyNorm.normalizedBaseMilli > remainingBaseMilli) {
        const remainingInLotUnit = this.convertBaseMilliToUnit(
          Math.max(0, remainingBaseMilli),
          lot.unit
        );
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE',
          title: 'Listed Quantity Exceeds Available Produce Lot',
          farmerFriendlyDetail: `Only ${remainingInLotUnit} ${lot.unit} is available across this produce lot (${lot.lot_code}).`,
        });
      }

      let nextMinQty =
        current.minimum_order_quantity !== null
          ? Number(current.minimum_order_quantity)
          : null;
      let nextMinUnit = current.minimum_order_unit;
      let nextMinNormMilli =
        current.minimum_order_normalized_base_milli !== null
          ? Number(current.minimum_order_normalized_base_milli)
          : null;

      if (dto.minimumOrderQuantity !== undefined) {
        if (dto.minimumOrderQuantity === null) {
          nextMinQty = null;
          nextMinUnit = null;
          nextMinNormMilli = null;
        } else {
          const minUnit = dto.minimumOrderUnit ?? nextUnit;
          const minNorm = this.normalizeQuantity(
            dto.minimumOrderQuantity,
            minUnit,
            'minimum order quantity'
          );
          this.validateLotUnitCompatibility(
            qtyNorm.unit,
            qtyNorm.unitDimension,
            minNorm.unit,
            minNorm.unitDimension
          );
          if (minNorm.normalizedBaseMilli > qtyNorm.normalizedBaseMilli) {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_MIN_ORDER_EXCEEDS_AVAILABLE',
              title: 'Minimum Order Exceeds Listed Quantity',
              farmerFriendlyDetail:
                'Minimum order quantity cannot exceed the listed available quantity.',
            });
          }
          nextMinQty = minNorm.cleanQuantity;
          nextMinUnit = minNorm.unit;
          nextMinNormMilli = minNorm.normalizedBaseMilli;
        }
      } else if (
        nextMinNormMilli !== null &&
        nextMinNormMilli > qtyNorm.normalizedBaseMilli
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_MIN_ORDER_EXCEEDS_AVAILABLE',
          title: 'Minimum Order Exceeds Listed Quantity',
          farmerFriendlyDetail:
            'Please lower the minimum order quantity to stay within the updated available quantity.',
        });
      }

      const nextPrice =
        dto.expectedPriceInr !== undefined
          ? Math.round(dto.expectedPriceInr * 100) / 100
          : Number(current.expected_price_inr);
      if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > 100_000_000) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_EXPECTED_PRICE',
          title: 'Invalid Expected Price',
          farmerFriendlyDetail: 'Please enter a valid positive expected price in ₹.',
        });
      }

      const nextPriceUnit = dto.priceUnit ?? current.price_unit;
      if (!VALID_PRICE_UNITS.has(nextPriceUnit)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_PRICE_UNIT',
          title: 'Invalid Price Unit',
          farmerFriendlyDetail: 'Please select a valid price unit.',
        });
      }

      const nextPricingMode = dto.pricingMode ?? current.pricing_mode;
      const nextQualityGrade =
        dto.qualityGrade && VALID_QUALITY_GRADES.has(dto.qualityGrade)
          ? dto.qualityGrade
          : current.quality_grade;
      const nextQualityNotes =
        dto.qualityNotes !== undefined
          ? dto.qualityNotes?.trim() || null
          : current.quality_notes;

      const nextFromDate =
        dto.availableFromDate !== undefined
          ? this.assertIsoDate(dto.availableFromDate, 'availability start date')
          : this.toIsoDateString(current.available_from_date);
      const nextUntilDate =
        dto.availableUntilDate !== undefined
          ? dto.availableUntilDate && dto.availableUntilDate.trim().length > 0
            ? this.assertIsoDate(dto.availableUntilDate, 'availability end date')
            : null
          : current.available_until_date
            ? this.toIsoDateString(current.available_until_date)
            : null;
      if (nextUntilDate && nextUntilDate < nextFromDate) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_AVAILABILITY_DATE_RANGE',
          title: 'Invalid Availability Dates',
          farmerFriendlyDetail:
            'Availability end date cannot be earlier than the start date.',
        });
      }

      const nextPickupLabel =
        dto.pickupLocationLabel !== undefined
          ? dto.pickupLocationLabel.trim()
          : current.pickup_location_label;
      if (nextPickupLabel.length < 2 || nextPickupLabel.length > 200) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_PICKUP_LOCATION_REQUIRED',
          title: 'Pickup Location Required',
          farmerFriendlyDetail:
            'Please provide a valid farm-gate or village pickup location.',
        });
      }

      const nextDeliveryOption = dto.deliveryOption ?? current.delivery_option;
      const nextContactPreference =
        dto.contactPreference ?? current.contact_preference;
      const nextVoiceAssisted =
        dto.voiceAssistedEntry !== undefined
          ? Boolean(dto.voiceAssistedEntry)
          : Boolean(current.voice_assisted_entry);
      const nextVoiceConfirmed =
        dto.voiceConfirmedByFarmer !== undefined
          ? Boolean(dto.voiceConfirmedByFarmer)
          : Boolean(current.voice_confirmed_by_farmer);
      const nextNumericConfirmed =
        dto.numericConfirmationChecked !== undefined
          ? Boolean(dto.numericConfirmationChecked)
          : Boolean(current.numeric_confirmation_checked);

      const normalizedPricePerKgInr = this.computeNormalizedPricePerKgInr(
        nextPrice,
        nextPriceUnit,
        qtyNorm.unitDimension,
        qtyNorm.normalizedBaseMilli
      );

      if (
        this.organicCertification &&
        (dto.organicClaimLabel !== undefined ||
          dto.certificationApplicationId !== undefined)
      ) {
        const verifiedOrganic =
          await this.organicCertification.verifyOrganicClaimForListingTx(tx, {
            tenantId: actor.tenantId,
            farmId: current.farm_id,
            landParcelId: current.land_parcel_id,
            cropName: current.crop_name,
            organicClaimLabel:
              dto.organicClaimLabel ?? current.organic_claim_label ?? 'CONVENTIONAL',
            certificationApplicationId:
              dto.certificationApplicationId !== undefined
                ? dto.certificationApplicationId
                : current.certification_application_id,
          });
        await tx.query(
          `UPDATE public.marketplace_produce_listings
           SET organic_claim_label = $3,
               quality_declaration_type = $4,
               certification_application_id = $5::UUID,
               verified_certificate_number = $6,
               verified_certification_scheme = $7,
               verified_certification_authority = $8,
               verified_certificate_valid_until = $9::DATE,
               organic_claim_note = $10
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [
            actor.tenantId,
            cleanId,
            verifiedOrganic.organicClaimLabel,
            verifiedOrganic.qualityDeclarationType,
            verifiedOrganic.certificationApplicationId,
            verifiedOrganic.verifiedCertificateNumber,
            verifiedOrganic.verifiedCertificationScheme,
            verifiedOrganic.verifiedCertificationAuthority,
            verifiedOrganic.verifiedCertificateValidUntil,
            verifiedOrganic.organicClaimNote,
          ]
        );
      }

      await tx.query(
        `UPDATE public.marketplace_produce_listings
         SET
           display_title = $3,
           description = $4,
           listing_locale = $5,
           available_quantity = $6,
           unit = $7,
           unit_dimension = $8,
           normalized_base_milli = $9,
           minimum_order_quantity = $10,
           minimum_order_unit = $11,
           minimum_order_normalized_base_milli = $12,
           expected_price_inr = $13,
           price_unit = $14,
           normalized_price_per_kg_inr = $15,
           pricing_mode = $16,
           quality_grade = $17,
           quality_notes = $18,
           available_from_date = $19::DATE,
           available_until_date = $20::DATE,
           pickup_state_name = $21,
           pickup_district_name = $22,
           pickup_taluka_name = $23,
           pickup_village_name = $24,
           pickup_location_label = $25,
           delivery_option = $26,
           contact_preference = $27,
           voice_assisted_entry = $28,
           voice_confirmed_by_farmer = $29,
           numeric_confirmation_checked = $30,
           updated_at = clock_timestamp(),
           version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [
          actor.tenantId,
          cleanId,
          nextTitle,
          nextDescription,
          nextLocale,
          qtyNorm.cleanQuantity,
          qtyNorm.unit,
          qtyNorm.unitDimension,
          qtyNorm.normalizedBaseMilli,
          nextMinQty,
          nextMinUnit,
          nextMinNormMilli,
          nextPrice,
          nextPriceUnit,
          normalizedPricePerKgInr,
          nextPricingMode,
          nextQualityGrade,
          nextQualityNotes,
          nextFromDate,
          nextUntilDate,
          dto.pickupStateName !== undefined
            ? dto.pickupStateName?.trim() || null
            : current.pickup_state_name,
          dto.pickupDistrictName !== undefined
            ? dto.pickupDistrictName?.trim() || null
            : current.pickup_district_name,
          dto.pickupTalukaName !== undefined
            ? dto.pickupTalukaName?.trim() || null
            : current.pickup_taluka_name,
          dto.pickupVillageName !== undefined
            ? dto.pickupVillageName?.trim() || null
            : current.pickup_village_name,
          nextPickupLabel,
          nextDeliveryOption,
          nextContactPreference,
          nextVoiceAssisted,
          nextVoiceConfirmed,
          nextNumericConfirmed,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_LISTING',
        entityId: cleanId,
        actionType: 'MARKETPLACE_LISTING_UPDATED',
        summaryText: `Updated marketplace listing ${current.listing_code} (${qtyNorm.cleanQuantity} ${qtyNorm.unit}, ₹${nextPrice} ${nextPriceUnit}).`,
        payload: {
          listingCode: current.listing_code,
          availableQuantity: qtyNorm.cleanQuantity,
          unit: qtyNorm.unit,
          expectedPriceInr: nextPrice,
          priceUnit: nextPriceUnit,
          pricingMode: nextPricingMode,
        },
      });

      const updated = await this.hydrateListingById(tx, actor.tenantId, cleanId);
      return {
        ...updated,
        farmerFeedback: buildFarmerFeedback(
          'MARKETPLACE_LISTING_UPDATED_SUCCESS',
          actor.locale,
          `Listing ${current.listing_code} updated successfully.`
        ),
      };
    });
  }

  // ==========================================================================
  // 5. LIFECYCLE TRANSITIONS (SUBMIT, PAUSE, RESUME, SOLD_OUT, WITHDRAW, ARCHIVE)
  // ==========================================================================
  public async transitionListingStatus(
    actor: RequestActorContext,
    listingId: string,
    dto: TransitionMarketplaceListingStatusRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const cleanId = this.assertUuid(listingId, 'produce listing');
    const action: MarketplaceLifecycleAction = dto.action;
    const reason = dto.reason?.trim() || null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        farm_id: string;
        produce_lot_id: string;
        listing_code: string;
        listing_status: MarketplaceListingStatus;
        normalized_base_milli: string | number;
        voice_assisted_entry: boolean;
        voice_confirmed_by_farmer: boolean;
        numeric_confirmation_checked: boolean;
      }>(
        `SELECT id, farm_id, produce_lot_id, listing_code, listing_status,
                normalized_base_milli, voice_assisted_entry,
                voice_confirmed_by_farmer, numeric_confirmation_checked
         FROM public.marketplace_produce_listings
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const current = currentRes.rows[0];
      if (!current) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MARKETPLACE_LISTING_NOT_FOUND',
          title: 'Produce Listing Not Found',
          farmerFriendlyDetail:
            'The requested produce listing could not be found in your workspace.',
        });
      }

      await this.assertFarmMarketplaceAccess(tx, actor, current.farm_id, 'MUTATE');

      const fromStatus = current.listing_status;
      let targetStatus: MarketplaceListingStatus;
      let auditAction: string;

      const voiceConfirmed =
        dto.voiceConfirmedByFarmer !== undefined
          ? Boolean(dto.voiceConfirmedByFarmer)
          : Boolean(current.voice_confirmed_by_farmer);
      const numericConfirmed =
        dto.numericConfirmationChecked !== undefined
          ? Boolean(dto.numericConfirmationChecked)
          : Boolean(current.numeric_confirmation_checked);

      const assertPreSubmitSafeguards = async (): Promise<void> => {
        if (current.voice_assisted_entry && !voiceConfirmed) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_VOICE_CONFIRMATION_REQUIRED',
            title: 'Confirm Voice Entry First',
            farmerFriendlyDetail:
              'Please review and confirm your voice-entered listing details before submitting.',
          });
        }
        if (!numericConfirmed) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_NUMERIC_CONFIRMATION_REQUIRED',
            title: 'Confirm Quantity and Price',
            farmerFriendlyDetail:
              'Please confirm the listed quantity and expected ₹ price before submitting.',
          });
        }

        // Re-verify parent Produce Lot eligibility & remaining availability under lock
        const lotRes = await tx.query<ProduceLotLockedRow>(
          `SELECT * FROM public.produce_lots
           WHERE tenant_id = $1::UUID AND id = $2::UUID
           FOR UPDATE`,
          [actor.tenantId, current.produce_lot_id]
        );
        const lot = lotRes.rows[0];
        if (!lot || !ELIGIBLE_LOT_STATUSES.has(lot.lot_status)) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_PRODUCE_LOT_NOT_ELIGIBLE_FOR_LISTING',
            title: 'Produce Lot No Longer Eligible',
            farmerFriendlyDetail:
              'The linked produce lot is no longer in HARVESTED or STORED status.',
          });
        }

        const otherAllocatedMilli = await this.getAllocatedBaseMilliForLot(
          tx,
          actor.tenantId,
          lot.id,
          current.id
        );
        const remainingMilli =
          Number(lot.normalized_base_milli) - otherAllocatedMilli;
        if (Number(current.normalized_base_milli) > remainingMilli) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE',
            title: 'Insufficient Remaining Lot Quantity',
            farmerFriendlyDetail:
              'The listing quantity now exceeds the remaining available quantity in the produce lot. Please edit the quantity first.',
          });
        }
      };

      switch (action) {
        case 'SUBMIT_FOR_REVIEW': {
          if (fromStatus !== 'DRAFT' && fromStatus !== 'REJECTED') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Cannot Submit Listing',
              farmerFriendlyDetail: `Only DRAFT or REJECTED listings can be submitted for review (current status: ${fromStatus}).`,
            });
          }
          await assertPreSubmitSafeguards();
          targetStatus = this.isModerationRequired()
            ? 'PENDING_REVIEW'
            : 'PUBLISHED';
          auditAction =
            targetStatus === 'PENDING_REVIEW'
              ? 'MARKETPLACE_LISTING_SUBMITTED_FOR_REVIEW'
              : 'MARKETPLACE_LISTING_PUBLISHED';
          break;
        }
        case 'PUBLISH': {
          if (this.isModerationRequired()) {
            throwFarmerDomainError({
              status: HttpStatus.FORBIDDEN,
              errorCode: 'ERR_MODERATION_REQUIRED_FOR_PUBLISH',
              title: 'Review Approval Required',
              farmerFriendlyDetail:
                'Moderation is enabled. Please submit this listing for review so an authorized reviewer can publish it.',
            });
          }
          if (fromStatus !== 'DRAFT' && fromStatus !== 'PAUSED') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Cannot Publish Listing',
              farmerFriendlyDetail: `Cannot publish a listing from ${fromStatus} status.`,
            });
          }
          await assertPreSubmitSafeguards();
          targetStatus = 'PUBLISHED';
          auditAction = 'MARKETPLACE_LISTING_PUBLISHED';
          break;
        }
        case 'PAUSE': {
          if (fromStatus !== 'PUBLISHED') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Only Published Listings Can Be Paused',
              farmerFriendlyDetail: `Listing is currently ${fromStatus}. Only PUBLISHED listings can be paused.`,
            });
          }
          targetStatus = 'PAUSED';
          auditAction = 'MARKETPLACE_LISTING_PAUSED';
          break;
        }
        case 'RESUME': {
          if (fromStatus !== 'PAUSED') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Only Paused Listings Can Be Resumed',
              farmerFriendlyDetail: `Listing is currently ${fromStatus}. Only PAUSED listings can be resumed.`,
            });
          }
          await assertPreSubmitSafeguards();
          targetStatus = 'PUBLISHED';
          auditAction = 'MARKETPLACE_LISTING_RESUMED';
          break;
        }
        case 'MARK_SOLD_OUT': {
          if (fromStatus !== 'PUBLISHED' && fromStatus !== 'PAUSED') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Cannot Mark Sold Out',
              farmerFriendlyDetail: `Only PUBLISHED or PAUSED listings can be marked Sold Out (current status: ${fromStatus}).`,
            });
          }
          targetStatus = 'SOLD_OUT';
          auditAction = 'MARKETPLACE_LISTING_MARKED_SOLD_OUT';
          break;
        }
        case 'WITHDRAW': {
          if (
            fromStatus !== 'PUBLISHED' &&
            fromStatus !== 'PAUSED' &&
            fromStatus !== 'PENDING_REVIEW'
          ) {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Cannot Withdraw Listing',
              farmerFriendlyDetail: `Cannot withdraw a listing in ${fromStatus} status.`,
            });
          }
          targetStatus = 'WITHDRAWN';
          auditAction = 'MARKETPLACE_LISTING_WITHDRAWN';
          break;
        }
        case 'ARCHIVE': {
          if (
            fromStatus !== 'WITHDRAWN' &&
            fromStatus !== 'SOLD_OUT' &&
            fromStatus !== 'REJECTED' &&
            fromStatus !== 'PAUSED'
          ) {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Withdraw Before Archiving',
              farmerFriendlyDetail: `Please withdraw or mark the listing sold out before archiving (current status: ${fromStatus}).`,
            });
          }
          targetStatus = 'ARCHIVED';
          auditAction = 'MARKETPLACE_LISTING_ARCHIVED';
          break;
        }
        case 'RETURN_TO_DRAFT': {
          if (fromStatus !== 'REJECTED' && fromStatus !== 'PENDING_REVIEW') {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_LISTING_TRANSITION',
              title: 'Cannot Return to Draft',
              farmerFriendlyDetail: `Only REJECTED or PENDING_REVIEW listings can be returned to Draft.`,
            });
          }
          targetStatus = 'DRAFT';
          auditAction = 'MARKETPLACE_LISTING_RETURNED_TO_DRAFT';
          break;
        }
        default: {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_LISTING_ACTION',
            title: 'Invalid Listing Action',
            farmerFriendlyDetail: 'The requested listing status action is not supported.',
          });
        }
      }

      const nowIso = new Date().toISOString();
      await tx.query(
        `UPDATE public.marketplace_produce_listings
         SET
           listing_status = $3::VARCHAR,
           status_reason = COALESCE($4, status_reason),
           voice_confirmed_by_farmer = $5,
           numeric_confirmation_checked = $6,
           submitted_for_review_at = CASE
             WHEN $3::VARCHAR = 'PENDING_REVIEW' THEN $7::TIMESTAMPTZ
             ELSE submitted_for_review_at
           END,
           published_at = CASE
             WHEN $3::VARCHAR = 'PUBLISHED' THEN COALESCE(published_at, $7::TIMESTAMPTZ)
             ELSE published_at
           END,
           updated_at = clock_timestamp(),
           version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [
          actor.tenantId,
          cleanId,
          targetStatus,
          reason,
          voiceConfirmed,
          numericConfirmed,
          nowIso,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_LISTING',
        entityId: cleanId,
        actionType: auditAction,
        summaryText: `Listing ${current.listing_code} transitioned from ${fromStatus} to ${targetStatus}.`,
        payload: {
          listingCode: current.listing_code,
          fromStatus,
          toStatus: targetStatus,
          reason,
        },
      });

      const updated = await this.hydrateListingById(tx, actor.tenantId, cleanId);
      return {
        ...updated,
        farmerFeedback: buildFarmerFeedback(
          'MARKETPLACE_LISTING_STATUS_UPDATED_SUCCESS',
          actor.locale,
          `Listing ${current.listing_code} is now ${targetStatus.replace(/_/g, ' ')}.`
        ),
      };
    });
  }

  // ==========================================================================
  // 6. AUTHORIZED MODERATION (APPROVE / REJECT PENDING_REVIEW LISTINGS)
  // ==========================================================================
  public async moderateListing(
    actor: RequestActorContext,
    listingId: string,
    dto: ModerateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const cleanId = this.assertUuid(listingId, 'produce listing');
    if (dto.decision !== 'APPROVE' && dto.decision !== 'REJECT') {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_MODERATION_DECISION',
        title: 'Invalid Moderation Decision',
        farmerFriendlyDetail: 'Moderation decision must be APPROVE or REJECT.',
      });
    }
    const notes = dto.moderationNotes?.trim() || null;
    if (dto.decision === 'REJECT' && (!notes || notes.length < 3)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_MODERATION_REJECTION_REASON_REQUIRED',
        title: 'Rejection Reason Required',
        farmerFriendlyDetail:
          'Please provide a clear reason when rejecting a produce listing so the farmer knows what to correct.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const canModerate = await this.checkActorCanModerateInTx(tx, actor);
      if (!canModerate) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_MARKETPLACE_MODERATION_UNAUTHORIZED',
          title: 'Moderation Permission Required',
          farmerFriendlyDetail:
            'Only an authorized marketplace administrator or moderator can approve or reject produce listings.',
        });
      }

      const currentRes = await tx.query<{
        id: string;
        listing_code: string;
        listing_status: MarketplaceListingStatus;
        produce_lot_id: string;
        normalized_base_milli: string | number;
      }>(
        `SELECT id, listing_code, listing_status, produce_lot_id, normalized_base_milli
         FROM public.marketplace_produce_listings
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const current = currentRes.rows[0];
      if (!current) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MARKETPLACE_LISTING_NOT_FOUND',
          title: 'Produce Listing Not Found',
          farmerFriendlyDetail:
            'The produce listing could not be found in this workspace.',
        });
      }

      if (current.listing_status !== 'PENDING_REVIEW') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_LISTING_NOT_PENDING_REVIEW',
          title: 'Listing Not Pending Review',
          farmerFriendlyDetail: `Only listings in PENDING_REVIEW status can be moderated (current status: ${current.listing_status}).`,
        });
      }

      const targetStatus: MarketplaceListingStatus =
        dto.decision === 'APPROVE' ? 'PUBLISHED' : 'REJECTED';
      const moderationDecision =
        dto.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';

      if (targetStatus === 'PUBLISHED') {
        // Re-verify parent lot under lock before publishing
        const lotRes = await tx.query<ProduceLotLockedRow>(
          `SELECT * FROM public.produce_lots
           WHERE tenant_id = $1::UUID AND id = $2::UUID
           FOR UPDATE`,
          [actor.tenantId, current.produce_lot_id]
        );
        const lot = lotRes.rows[0];
        if (!lot || !ELIGIBLE_LOT_STATUSES.has(lot.lot_status)) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_PRODUCE_LOT_NOT_ELIGIBLE_FOR_LISTING',
            title: 'Produce Lot Not Eligible',
            farmerFriendlyDetail:
              'Cannot approve listing because the underlying produce lot is no longer HARVESTED or STORED.',
          });
        }
        const otherAlloc = await this.getAllocatedBaseMilliForLot(
          tx,
          actor.tenantId,
          lot.id,
          current.id
        );
        if (
          Number(current.normalized_base_milli) >
          Number(lot.normalized_base_milli) - otherAlloc
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE',
            title: 'Lot Quantity Exceeded',
            farmerFriendlyDetail:
              'Cannot publish listing because its quantity exceeds remaining available produce lot stock.',
          });
        }
      }

      const nowIso = new Date().toISOString();
      await tx.query(
        `UPDATE public.marketplace_produce_listings
         SET
           listing_status = $3::VARCHAR,
           moderation_decision = $4::VARCHAR,
           moderation_notes = $5,
           moderated_by_user_id = $6::UUID,
           moderated_at = $7::TIMESTAMPTZ,
           published_at = CASE
             WHEN $3::VARCHAR = 'PUBLISHED' THEN COALESCE(published_at, $7::TIMESTAMPTZ)
             ELSE published_at
           END,
           updated_at = clock_timestamp(),
           version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [
          actor.tenantId,
          cleanId,
          targetStatus,
          moderationDecision,
          notes,
          actor.userId,
          nowIso,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_LISTING',
        entityId: cleanId,
        actionType:
          dto.decision === 'APPROVE'
            ? 'MARKETPLACE_LISTING_APPROVED'
            : 'MARKETPLACE_LISTING_REJECTED',
        summaryText: `Moderator ${moderationDecision.toLowerCase()} listing ${current.listing_code}.`,
        payload: {
          listingCode: current.listing_code,
          decision: moderationDecision,
          moderationNotes: notes,
        },
      });

      const updated = await this.hydrateListingById(tx, actor.tenantId, cleanId);
      return {
        ...updated,
        farmerFeedback: buildFarmerFeedback(
          'MARKETPLACE_LISTING_MODERATED_SUCCESS',
          actor.locale,
          dto.decision === 'APPROVE'
            ? `Listing ${current.listing_code} approved and published.`
            : `Listing ${current.listing_code} rejected with feedback.`
        ),
      };
    });
  }

  // ==========================================================================
  // 7. DELETE DRAFT / REJECTED LISTING (REFERENCE-COUNTED MEDIA CLEANUP)
  // ==========================================================================
  private async countOtherActiveBlobRefs(
    tx: TenantTransactionClient,
    tenantId: string,
    scopedObjectKey: string,
    excludeListingMediaIds: readonly string[]
  ): Promise<number> {
    const cleanExcluded = excludeListingMediaIds.filter(Boolean);
    const params: unknown[] = [tenantId, scopedObjectKey];
    let excludeSql = '';
    if (cleanExcluded.length > 0) {
      const placeholders = cleanExcluded.map((id) => {
        params.push(id);
        return `$${params.length}::UUID`;
      });
      excludeSql = ` AND id NOT IN (${placeholders.join(', ')})`;
    }

    const listingRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.marketplace_listing_media
       WHERE tenant_id = $1::UUID
         AND scoped_object_key = $2
         AND deleted_at IS NULL
         ${excludeSql}`,
      params
    );

    const lotRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.produce_lot_photos
       WHERE tenant_id = $1::UUID AND scoped_object_key = $2`,
      [tenantId, scopedObjectKey]
    );

    const harvestRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.harvest_record_photos
       WHERE tenant_id = $1::UUID AND scoped_object_key = $2`,
      [tenantId, scopedObjectKey]
    );

    const actRefRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.farm_activity_photos fap
       WHERE fap.tenant_id = $1::UUID
         AND fap.scoped_object_key = $2
         AND NOT EXISTS (
           SELECT 1
           FROM public.domain_audit_events dae
           WHERE dae.tenant_id = fap.tenant_id
             AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
             AND dae.entity_id = fap.id
             AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
         )`,
      [tenantId, scopedObjectKey]
    );

    return (
      Number.parseInt(listingRefRes.rows[0]?.cnt ?? '0', 10) +
      Number.parseInt(lotRefRes.rows[0]?.cnt ?? '0', 10) +
      Number.parseInt(harvestRefRes.rows[0]?.cnt ?? '0', 10) +
      Number.parseInt(actRefRes.rows[0]?.cnt ?? '0', 10)
    );
  }

  public async deleteListing(
    actor: RequestActorContext,
    listingId: string,
    reason?: string
  ): Promise<DeleteMarketplaceListingResponseDto> {
    const cleanId = this.assertUuid(listingId, 'produce listing');
    const cleanReason = reason?.trim() || null;

    const blobKeysToPurge: Array<{ objectKey: string; scopedObjectKey: string }> =
      [];

    const txResult = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const res = await tx.query<{
          id: string;
          farm_id: string;
          listing_code: string;
          listing_status: MarketplaceListingStatus;
          reserved_base_milli: string | number;
          deleted_at: string | Date | null;
        }>(
          `SELECT id, farm_id, listing_code, listing_status, reserved_base_milli, deleted_at
           FROM public.marketplace_produce_listings
           WHERE tenant_id = $1::UUID AND id = $2::UUID
           FOR UPDATE`,
          [actor.tenantId, cleanId]
        );
        const row = res.rows[0];
        if (!row) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_MARKETPLACE_LISTING_NOT_FOUND',
            title: 'Produce Listing Not Found',
            farmerFriendlyDetail:
              'The requested produce listing could not be found.',
          });
        }

        await this.assertFarmMarketplaceAccess(tx, actor, row.farm_id, 'MUTATE');

        if (row.deleted_at) {
          return {
            alreadyDeleted: true,
            deletedMediaCount: 0,
            preservedSharedBlobsCount: 0,
            listingCode: row.listing_code,
          };
        }

        if (Number(row.reserved_base_milli) > 0) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_LISTING_HAS_ACTIVE_RESERVATIONS',
            title: 'Cannot Delete Reserved Listing',
            farmerFriendlyDetail:
              'This listing has reserved buyer quantities and cannot be deleted. Please withdraw or archive it instead.',
          });
        }

        if (
          row.listing_status !== 'DRAFT' &&
          row.listing_status !== 'REJECTED'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_ONLY_DRAFT_OR_REJECTED_CAN_BE_DELETED',
            title: 'Withdraw or Archive Active Listing',
            farmerFriendlyDetail: `Listings in ${row.listing_status} status cannot be deleted directly. Withdraw or archive the listing to preserve marketplace history.`,
          });
        }

        const mediaRes = await tx.query<{
          id: string;
          storage_object_key: string;
          scoped_object_key: string;
        }>(
          `SELECT id, storage_object_key, scoped_object_key
           FROM public.marketplace_listing_media
           WHERE tenant_id = $1::UUID
             AND listing_id = $2::UUID
             AND deleted_at IS NULL`,
          [actor.tenantId, cleanId]
        );

        const mediaIds = mediaRes.rows.map((m) => m.id);
        let preservedSharedBlobsCount = 0;

        if (mediaIds.length > 0) {
          await tx.query(
            `UPDATE public.marketplace_listing_media
             SET deleted_at = clock_timestamp(), deleted_by_user_id = $3::UUID
             WHERE tenant_id = $1::UUID
               AND listing_id = $2::UUID
               AND deleted_at IS NULL`,
            [actor.tenantId, cleanId, actor.userId]
          );

          const uniqueByScoped = new Map<string, string>();
          for (const m of mediaRes.rows) {
            uniqueByScoped.set(m.scoped_object_key, m.storage_object_key);
          }

          for (const [scopedKey, objKey] of uniqueByScoped.entries()) {
            const otherRefs = await this.countOtherActiveBlobRefs(
              tx,
              actor.tenantId,
              scopedKey,
              mediaIds
            );
            if (otherRefs === 0) {
              blobKeysToPurge.push({
                objectKey: objKey,
                scopedObjectKey: scopedKey,
              });
            } else {
              preservedSharedBlobsCount += 1;
            }
          }
        }

        await tx.query(
          `UPDATE public.marketplace_produce_listings
           SET deleted_at = clock_timestamp(),
               deleted_by_user_id = $3::UUID,
               status_reason = COALESCE($4, status_reason),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanId, actor.userId, cleanReason]
        );

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_LISTING',
          entityId: cleanId,
          actionType: 'MARKETPLACE_LISTING_DELETED',
          summaryText: `Deleted ${row.listing_status} listing ${row.listing_code} (${mediaIds.length} media links removed, ${preservedSharedBlobsCount} shared blobs preserved).`,
          payload: {
            listingCode: row.listing_code,
            previousStatus: row.listing_status,
            reason: cleanReason,
            deletedMediaCount: mediaIds.length,
            preservedSharedBlobsCount,
          },
        });

        return {
          alreadyDeleted: false,
          deletedMediaCount: mediaIds.length,
          preservedSharedBlobsCount,
          listingCode: row.listing_code,
        };
      }
    );

    if (blobKeysToPurge.length > 0) {
      const storage = this.integrations.getPort('FILE_OBJECT_STORAGE');
      for (const item of blobKeysToPurge) {
        try {
          await storage.deleteObject({
            tenantId: actor.tenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey: item.objectKey,
          });
        } catch {
          // Best-effort post-commit purge; DB record is already soft-deleted
        }
      }
    }

    return {
      listingId: cleanId,
      deleted: true,
      alreadyDeleted: txResult.alreadyDeleted,
      deletedMediaCount: txResult.deletedMediaCount,
      preservedSharedBlobsCount: txResult.preservedSharedBlobsCount,
      farmerFeedback: buildFarmerFeedback(
        'MARKETPLACE_LISTING_DELETED_SUCCESS',
        actor.locale,
        `Draft listing ${txResult.listingCode} deleted cleanly. Your produce lot and harvest records remain intact.`
      ),
    };
  }

  // ==========================================================================
  // 8. LISTING MEDIA UPLOAD, STREAMING, PLAYBACK TOKENS & DELETION
  // ==========================================================================
  public async uploadListingMediaBinary(
    actor: RequestActorContext,
    listingId: string,
    input: {
      readonly fileName: string;
      readonly mimeType: string;
      readonly contentBytes: Uint8Array;
      readonly caption?: string;
      readonly isPrimary?: boolean;
    }
  ): Promise<MarketplaceListingMediaDto> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const limits = this.getMediaMaxBytes();
    const validation = validateActivityMediaFile({
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.contentBytes.byteLength,
      maxPhotoBytes: limits.photoMaxBytes,
      maxVideoBytes: limits.videoMaxBytes,
    });
    if (!validation.valid) {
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

    const sigCheck = validateActivityMediaSignature(
      input.contentBytes,
      validation.normalizedMimeType
    );
    if (!sigCheck.valid) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_LISTING_MEDIA_INVALID_SIGNATURE',
        title: 'Unrecognized Media File',
        farmerFriendlyDetail:
          sigCheck.reason ??
          'The file header does not match a valid image or MP4 video.',
      });
    }

    const sha256Checksum = createHash('sha256')
      .update(input.contentBytes)
      .digest('hex');
    const safeFileName = (input.fileName || 'produce-media')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 140);
    const mediaId = generateUuidV7();
    const objectKey = `marketplace-listings/${cleanListingId}/${mediaId}-${safeFileName}`;

    // Verify ownership & mutability before storing binary
    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{ farm_id: string; listing_status: string }>(
        `SELECT farm_id, listing_status
         FROM public.marketplace_produce_listings
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL`,
        [actor.tenantId, cleanListingId]
      );
      const listing = res.rows[0];
      if (!listing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MARKETPLACE_LISTING_NOT_FOUND',
          title: 'Produce Listing Not Found',
          farmerFriendlyDetail: 'The produce listing could not be found.',
        });
      }
      await this.assertFarmMarketplaceAccess(tx, actor, listing.farm_id, 'MUTATE');
    });

    const storage = this.integrations.getPort('FILE_OBJECT_STORAGE');
    let stored: { scopedObjectKey: string; sha256Checksum: string };
    try {
      const putRes = await storage.putObject({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        content: input.contentBytes,
        mimeType: validation.normalizedMimeType,
        expectedSha256: sha256Checksum,
        idempotencyKey: `mkt-media-${cleanListingId}-${sha256Checksum}`,
        metadata: {
          entity: 'MARKETPLACE_LISTING',
          listingId: cleanListingId,
          mediaId,
          uploadedByUserId: actor.userId,
        },
      });
      stored = {
        scopedObjectKey: putRes.scopedObjectKey,
        sha256Checksum: putRes.sha256Checksum || sha256Checksum,
      };
    } catch (err) {
      if (err instanceof IntegrationAdapterError) {
        throwFarmerDomainError({
          status: HttpStatus.SERVICE_UNAVAILABLE,
          errorCode: 'ERR_LISTING_MEDIA_STORAGE_FAILED',
          title: 'Media Upload Failed',
          farmerFriendlyDetail:
            'Could not save the produce photo or video right now. Please retry.',
        });
      }
      throw err;
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const countRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.marketplace_listing_media
         WHERE tenant_id = $1::UUID AND listing_id = $2::UUID AND deleted_at IS NULL`,
        [actor.tenantId, cleanListingId]
      );
      const currentCount = Number.parseInt(countRes.rows[0]?.cnt ?? '0', 10);
      const isPrimary = input.isPrimary === true || currentCount === 0;
      if (isPrimary && currentCount > 0) {
        await tx.query(
          `UPDATE public.marketplace_listing_media
           SET is_primary = FALSE
           WHERE tenant_id = $1::UUID AND listing_id = $2::UUID AND deleted_at IS NULL`,
          [actor.tenantId, cleanListingId]
        );
      }

      const inserted = await tx.query<MarketplaceListingMediaRow>(
        `INSERT INTO public.marketplace_listing_media (
          id, tenant_id, listing_id, source_type, source_media_id,
          storage_object_key, scoped_object_key, file_name, mime_type,
          size_bytes, sha256_checksum, caption, display_order, is_primary, uploaded_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, 'LISTING_UPLOAD', NULL,
          $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13::UUID
        )
        RETURNING *`,
        [
          mediaId,
          actor.tenantId,
          cleanListingId,
          objectKey,
          stored.scopedObjectKey,
          safeFileName,
          validation.normalizedMimeType,
          input.contentBytes.byteLength,
          stored.sha256Checksum,
          input.caption?.trim() || null,
          currentCount,
          isPrimary,
          actor.userId,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_LISTING_MEDIA',
        entityId: mediaId,
        actionType: 'MARKETPLACE_LISTING_MEDIA_UPLOADED',
        summaryText: `Uploaded ${validation.normalizedMimeType} (${input.contentBytes.byteLength} bytes) to marketplace listing.`,
        payload: {
          listingId: cleanListingId,
          mediaId,
          fileName: safeFileName,
          mimeType: validation.normalizedMimeType,
          sizeBytes: input.contentBytes.byteLength,
          sha256Checksum: stored.sha256Checksum,
        },
      });

      return this.mapMediaRow(inserted.rows[0]);
    });
  }

  public async mintListingMediaPlaybackToken(
    actor: RequestActorContext,
    listingId: string,
    mediaId: string
  ): Promise<MarketplaceMediaPlaybackTokenResponseDto> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const cleanMediaId = this.assertUuid(mediaId, 'listing media');

    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{
        id: string;
        farm_id: string;
      }>(
        `SELECT m.id, l.farm_id
         FROM public.marketplace_listing_media m
         INNER JOIN public.marketplace_produce_listings l
           ON l.tenant_id = m.tenant_id AND l.id = m.listing_id
         WHERE m.tenant_id = $1::UUID
           AND m.listing_id = $2::UUID
           AND m.id = $3::UUID
           AND m.deleted_at IS NULL
           AND l.deleted_at IS NULL`,
        [actor.tenantId, cleanListingId, cleanMediaId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_MARKETPLACE_MEDIA_NOT_FOUND',
          title: 'Media Not Found',
          farmerFriendlyDetail:
            'The requested produce photo or video could not be found.',
        });
      }
      await this.assertFarmMarketplaceAccess(tx, actor, row.farm_id, 'VIEW');
    });

    const expMs = Date.now() + MEDIA_PLAYBACK_TOKEN_TTL_SECONDS * 1000;
    const payload = Buffer.from(
      JSON.stringify({
        t: actor.tenantId,
        u: actor.userId,
        l: cleanListingId,
        m: cleanMediaId,
        exp: expMs,
      }),
      'utf8'
    ).toString('base64url');
    const sig = createHmac('sha256', this.playbackTokenSecret)
      .update(payload)
      .digest('base64url');
    const playbackToken = `${payload}.${sig}`;

    return {
      mediaId: cleanMediaId,
      listingId: cleanListingId,
      playbackToken,
      streamUrl: `/api/v1/marketplace/listings/${cleanListingId}/media/${cleanMediaId}/stream?pt=${encodeURIComponent(playbackToken)}`,
      expiresAtIso: new Date(expMs).toISOString(),
      expiresInSeconds: MEDIA_PLAYBACK_TOKEN_TTL_SECONDS,
    };
  }

  public async verifyListingMediaPlaybackToken(
    playbackToken: string,
    expectedListingId: string,
    expectedMediaId: string
  ): Promise<RequestActorContext> {
    const clean = (playbackToken ?? '').trim();
    const dotIdx = clean.indexOf('.');
    if (dotIdx <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Invalid Media Token',
        farmerFriendlyDetail: 'This media playback link is invalid.',
      });
    }
    const payload = clean.slice(0, dotIdx);
    const sig = clean.slice(dotIdx + 1);
    const expectedSig = createHmac('sha256', this.playbackTokenSecret)
      .update(payload)
      .digest('base64url');

    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Invalid Media Token',
        farmerFriendlyDetail: 'This media playback link could not be verified.',
      });
    }

    let decoded: { t: string; u: string; l: string; m: string; exp: number };
    try {
      decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
      ) as { t: string; u: string; l: string; m: string; exp: number };
    } catch {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Invalid Media Token',
        farmerFriendlyDetail: 'This media playback link is malformed.',
      });
    }

    if (Date.now() > decoded.exp) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_EXPIRED',
        title: 'Media Link Expired',
        farmerFriendlyDetail: 'Please reopen the photo or video to refresh playback.',
      });
    }
    if (decoded.l !== expectedListingId || decoded.m !== expectedMediaId) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_SCOPE_MISMATCH',
        title: 'Media Access Denied',
        farmerFriendlyDetail: 'This media token is not valid for the requested file.',
      });
    }

    return {
      tenantId: decoded.t,
      userId: decoded.u,
      locale: 'en',
    };
  }

  public async getListingMediaBinary(
    actor: RequestActorContext,
    listingId: string,
    mediaId: string
  ): Promise<{
    readonly binaryBuffer: Buffer;
    readonly mimeType: string;
    readonly fileName: string;
    readonly sizeBytes: number;
  }> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const cleanMediaId = this.assertUuid(mediaId, 'listing media');

    const meta = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const res = await tx.query<{
          storage_object_key: string;
          scoped_object_key: string;
          sha256_checksum: string;
          mime_type: string;
          file_name: string;
          farm_id: string;
        }>(
          `SELECT m.storage_object_key, m.scoped_object_key, m.sha256_checksum, m.mime_type, m.file_name, l.farm_id
           FROM public.marketplace_listing_media m
           INNER JOIN public.marketplace_produce_listings l
             ON l.tenant_id = m.tenant_id AND l.id = m.listing_id
           WHERE m.tenant_id = $1::UUID
             AND m.listing_id = $2::UUID
             AND m.id = $3::UUID
             AND m.deleted_at IS NULL
             AND l.deleted_at IS NULL`,
          [actor.tenantId, cleanListingId, cleanMediaId]
        );
        const row = res.rows[0];
        if (!row) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_MARKETPLACE_MEDIA_NOT_FOUND',
            title: 'Media Not Found',
            farmerFriendlyDetail:
              'The requested produce photo or video was removed or does not exist.',
          });
        }
        await this.assertFarmMarketplaceAccess(tx, actor, row.farm_id, 'VIEW');
        return row;
      }
    );

    const storage = this.integrations.getPort('FILE_OBJECT_STORAGE');
    try {
      const obj = await storage.getObject({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey: meta.storage_object_key,
      });
      const buf = Buffer.from(obj.content);
      return {
        binaryBuffer: buf,
        mimeType: meta.mime_type,
        fileName: meta.file_name,
        sizeBytes: buf.byteLength,
      };
    } catch {
      const recovered = await this.db.recoverObjectBinaryIfMissing(
        meta.scoped_object_key
      );
      if (recovered) {
        try {
          await storage.putObject({
            tenantId: actor.tenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey: meta.storage_object_key,
            content: recovered,
            mimeType: meta.mime_type,
            expectedSha256: meta.sha256_checksum.trim(),
            idempotencyKey: `mkt-recover-${cleanMediaId}`,
          });
        } catch {
          // Non-fatal local cache repopulation failure
        }
        const buf = Buffer.from(recovered);
        return {
          binaryBuffer: buf,
          mimeType: meta.mime_type,
          fileName: meta.file_name,
          sizeBytes: buf.byteLength,
        };
      }
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_MARKETPLACE_MEDIA_BINARY_MISSING',
        title: 'Media Unavailable',
        farmerFriendlyDetail:
          'Could not retrieve the photo or video from storage.',
      });
    }
  }

  public async deleteListingMedia(
    actor: RequestActorContext,
    listingId: string,
    mediaId: string,
    reason?: string
  ): Promise<DeleteMarketplaceMediaResponseDto> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const cleanMediaId = this.assertUuid(mediaId, 'listing media');
    const cleanReason = reason?.trim() || null;

    let objectKeyToPurge: string | null = null;

    const txRes = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const res = await tx.query<{
          id: string;
          farm_id: string;
          source_type: MarketplaceMediaSourceType;
          storage_object_key: string;
          scoped_object_key: string;
          file_name: string;
          deleted_at: string | Date | null;
        }>(
          `SELECT m.id, l.farm_id, m.source_type, m.storage_object_key,
                  m.scoped_object_key, m.file_name, m.deleted_at
           FROM public.marketplace_listing_media m
           INNER JOIN public.marketplace_produce_listings l
             ON l.tenant_id = m.tenant_id AND l.id = m.listing_id
           WHERE m.tenant_id = $1::UUID
             AND m.listing_id = $2::UUID
             AND m.id = $3::UUID
             AND l.deleted_at IS NULL
           FOR UPDATE OF m`,
          [actor.tenantId, cleanListingId, cleanMediaId]
        );
        const row = res.rows[0];
        if (!row) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_MARKETPLACE_MEDIA_NOT_FOUND',
            title: 'Media Not Found',
            farmerFriendlyDetail:
              'The requested produce photo or video could not be found.',
          });
        }
        await this.assertFarmMarketplaceAccess(tx, actor, row.farm_id, 'MUTATE');

        if (row.deleted_at) {
          return {
            alreadyDeleted: true,
            preservedSharedReference: false,
            fileName: row.file_name,
          };
        }

        await tx.query(
          `UPDATE public.marketplace_listing_media
           SET deleted_at = clock_timestamp(), deleted_by_user_id = $3::UUID
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanMediaId, actor.userId]
        );

        const otherRefs = await this.countOtherActiveBlobRefs(
          tx,
          actor.tenantId,
          row.scoped_object_key,
          [cleanMediaId]
        );
        const preservedSharedReference = otherRefs > 0;
        if (!preservedSharedReference) {
          objectKeyToPurge = row.storage_object_key;
        }

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_LISTING_MEDIA',
          entityId: cleanMediaId,
          actionType: 'MARKETPLACE_LISTING_MEDIA_DELETED',
          summaryText: `Removed media ${row.file_name} from marketplace listing (${preservedSharedReference ? 'shared blob preserved' : 'unshared blob purged'}).`,
          payload: {
            listingId: cleanListingId,
            mediaId: cleanMediaId,
            sourceType: row.source_type,
            preservedSharedReference,
            reason: cleanReason,
          },
        });

        return {
          alreadyDeleted: false,
          preservedSharedReference,
          fileName: row.file_name,
        };
      }
    );

    let binaryRemovedFromStorage = false;
    if (objectKeyToPurge) {
      const storage = this.integrations.getPort('FILE_OBJECT_STORAGE');
      try {
        await storage.deleteObject({
          tenantId: actor.tenantId,
          bucketPurpose: 'MEDIA_EVIDENCE',
          objectKey: objectKeyToPurge,
        });
        binaryRemovedFromStorage = true;
      } catch {
        binaryRemovedFromStorage = false;
      }
    }

    return {
      listingId: cleanListingId,
      mediaId: cleanMediaId,
      deleted: true,
      alreadyDeleted: txRes.alreadyDeleted,
      binaryRemovedFromStorage,
      preservedSharedReference: txRes.preservedSharedReference,
      farmerFeedback: buildFarmerFeedback(
        'MARKETPLACE_LISTING_MEDIA_DELETED_SUCCESS',
        actor.locale,
        txRes.preservedSharedReference
          ? `Removed "${txRes.fileName}" from this listing. The original produce lot photo remains safely stored.`
          : `Removed "${txRes.fileName}" from this listing.`
      ),
    };
  }

  // ==========================================================================
  // 9. BUYER DISCOVERY READINESS API (PUBLISHED-ONLY, ZERO PRIVATE PII)
  // ==========================================================================
  public async searchPublishedDiscoveryListings(
    actor: RequestActorContext,
    query: MarketplaceDiscoveryQueryDto = {}
  ): Promise<MarketplaceDiscoveryResponseDto> {
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25) || 25));
    const offset = Math.max(0, Number(query.offset ?? 0) || 0);
    const availableOnDate =
      query.availableOnDate && query.availableOnDate.trim().length > 0
        ? this.assertIsoDate(query.availableOnDate, 'availability filter date')
        : null;

    const minPrice =
      query.minPriceInr !== undefined && Number.isFinite(query.minPriceInr)
        ? Number(query.minPriceInr)
        : null;
    const maxPrice =
      query.maxPriceInr !== undefined && Number.isFinite(query.maxPriceInr)
        ? Number(query.maxPriceInr)
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveMembership(tx, actor);

      const res = await tx.query<{
        id: string;
        public_display_id: string;
        listing_code: string;
        display_title: string;
        description: string | null;
        listing_locale: SupportedFarmerLocale;
        crop_name: string;
        variety_seed_name: string | null;
        harvest_date: string | Date;
        quality_grade: ProduceQualityGrade;
        quality_declaration_type: QualityDeclarationType;
        quality_notes: string | null;
        available_quantity: string | number;
        unit: MarketplaceQuantityUnit;
        unit_dimension: MarketplaceUnitDimension;
        normalized_base_milli: string | number;
        reserved_base_milli: string | number;
        minimum_order_quantity: string | number | null;
        minimum_order_unit: MarketplaceQuantityUnit | null;
        expected_price_inr: string | number;
        price_unit: MarketplacePriceUnit;
        normalized_price_per_kg_inr: string | number | null;
        pricing_mode: MarketplacePricingMode;
        available_from_date: string | Date;
        available_until_date: string | Date | null;
        pickup_state_name: string | null;
        pickup_district_name: string | null;
        pickup_taluka_name: string | null;
        pickup_village_name: string | null;
        pickup_location_label: string;
        delivery_option: MarketplaceDeliveryOption;
        contact_preference: MarketplaceContactPreference;
        published_at: string | Date | null;
        updated_at: string | Date;
        farm_public_display_id: string;
        plot_public_display_id: string;
        harvest_public_display_id: string;
        produce_lot_public_display_id: string;
        media_count: string | number;
      }>(
        `SELECT * FROM public.app_marketplace_discovery_published_listings(
          $1::VARCHAR,
          $2::VARCHAR,
          $3::VARCHAR,
          $4::VARCHAR,
          $5::VARCHAR,
          $6::NUMERIC,
          $7::NUMERIC,
          $8::DATE,
          $9::INTEGER,
          $10::INTEGER
        )`,
        [
          query.search?.trim() || null,
          query.cropName?.trim() || null,
          query.qualityGrade || null,
          query.location?.trim() || null,
          query.unit || null,
          minPrice,
          maxPrice,
          availableOnDate,
          limit,
          offset,
        ]
      );

      const items: MarketplaceDiscoveryListingDto[] = res.rows.map((r) => ({
        id: r.id,
        publicDisplayId: r.public_display_id,
        listingCode: r.listing_code,
        displayTitle: r.display_title,
        description: r.description,
        listingLocale: r.listing_locale,
        cropName: r.crop_name,
        varietySeedName: r.variety_seed_name,
        harvestDate: this.toIsoDateString(r.harvest_date),
        qualityGrade: r.quality_grade,
        qualityDeclarationType: r.quality_declaration_type,
        qualityNotes: r.quality_notes,
        availableQuantity: Number(r.available_quantity),
        unit: r.unit,
        unitDimension: r.unit_dimension,
        normalizedBaseMilli: Number(r.normalized_base_milli),
        reservedBaseMilli: Number(r.reserved_base_milli),
        minimumOrderQuantity:
          r.minimum_order_quantity !== null && r.minimum_order_quantity !== undefined
            ? Number(r.minimum_order_quantity)
            : null,
        minimumOrderUnit: r.minimum_order_unit,
        expectedPriceInr: Number(r.expected_price_inr),
        priceUnit: r.price_unit,
        normalizedPricePerKgInr:
          r.normalized_price_per_kg_inr !== null &&
          r.normalized_price_per_kg_inr !== undefined
            ? Number(r.normalized_price_per_kg_inr)
            : null,
        pricingMode: r.pricing_mode,
        availableFromDate: this.toIsoDateString(r.available_from_date),
        availableUntilDate: r.available_until_date
          ? this.toIsoDateString(r.available_until_date)
          : null,
        pickupStateName: r.pickup_state_name,
        pickupDistrictName: r.pickup_district_name,
        pickupTalukaName: r.pickup_taluka_name,
        pickupVillageName: r.pickup_village_name,
        pickupLocationLabel: r.pickup_location_label,
        deliveryOption: r.delivery_option,
        contactPreference: r.contact_preference,
        publishedAt: this.toIsoTimestamp(r.published_at),
        updatedAt: this.toIsoTimestamp(r.updated_at) ?? new Date().toISOString(),
        traceability: {
          farmPublicDisplayId: r.farm_public_display_id,
          plotPublicDisplayId: r.plot_public_display_id,
          harvestPublicDisplayId: r.harvest_public_display_id,
          produceLotPublicDisplayId: r.produce_lot_public_display_id,
        },
        mediaCount: Number(r.media_count ?? 0),
      }));

      return {
        items,
        totalReturned: items.length,
        limit,
        offset,
      };
    });
  }
}
