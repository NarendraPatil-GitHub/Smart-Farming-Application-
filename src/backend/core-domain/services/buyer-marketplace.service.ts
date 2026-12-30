import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { QueryResultRow } from 'pg';
import {
  DatabaseFoundationService,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationAdapterError } from '../../integrations/errors/integration-adapter.error';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  buildFarmerFeedback,
  MultilingualMessage,
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import type {
  BuyerAccountOverviewResponseDto,
  BuyerCategorySummaryDto,
  BuyerDiscoveryListingCardDto,
  BuyerDiscoveryQueryDto,
  BuyerDiscoveryResponseDto,
  BuyerDiscoverySortBy,
  BuyerListingDetailResponseDto,
  BuyerListingMediaPublicDto,
  BuyerMarketplaceHomeResponseDto,
  BuyerMediaPlaybackTokenResponseDto,
  BuyerProduceCategory,
  BuyerProfileResponseDto,
  BuyerProfileStatus,
  BuyerRegistrationSessionResponseDto,
  BuyerSavedListingItemDto,
  BuyerType,
  BuyerVerificationStatus,
  CancelEnquiryRequestDto,
  CreateBuyerProfileRequestDto,
  DeactivateBuyerProfileRequestDto,
  DeclineEnquiryRequestDto,
  EnquiryListResponseDto,
  EnquiryPreferredContactMethod,
  EnquiryResponseType,
  InAppNotificationDto,
  InAppNotificationType,
  MarketplaceEnquiryDetailDto,
  MarketplaceEnquiryResponseItemDto,
  MarketplaceEnquiryStatus,
  ModerateBuyerOrEnquiryRequestDto,
  NotificationsListResponseDto,
  RegisterBuyerWithOtpDto,
  RequestBuyerOtpDto,
  RequestBuyerOtpResponseDto,
  RespondEnquiryRequestDto,
  SaveBuyerListingRequestDto,
  SavedListingAvailabilityStatus,
  SubmitEnquiryRequestDto,
  SwitchToFarmerModeRequestDto,
  UpdateBuyerProfileRequestDto,
} from '../dto/buyer-marketplace.dto';
import type {
  AuthenticatedFarmerSessionResponseDto,
  DomainRole,
  RequestActorContext,
} from '../dto/core-domain.dto';
import type {
  ProduceQualityGrade,
  QualityDeclarationType,
} from '../dto/harvest-produce.dto';
import type {
  MarketplaceContactPreference,
  MarketplaceDeliveryOption,
  MarketplacePriceUnit,
  MarketplacePricingMode,
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
} from '../dto/marketplace.dto';
import { CoreDomainService } from './core-domain.service';

const GLOBAL_AUTH_OTP_TENANT_ID = '00000000-0000-7000-8000-000000000001';
const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const BUYER_MEDIA_PLAYBACK_TOKEN_TTL_SECONDS = 300;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const GSTIN_REGEX = /^[0-9A-Z]{5,32}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_BUYER_TYPES = new Set<BuyerType>([
  'INDIVIDUAL',
  'RETAILER',
  'WHOLESALER',
  'FOOD_PROCESSOR',
  'EXPORTER',
  'RESTAURANT_HOTEL',
  'INSTITUTIONAL_BUYER',
  'OTHER',
]);

const ALL_PRODUCE_CATEGORIES: readonly BuyerProduceCategory[] = [
  'VEGETABLES',
  'FRUITS',
  'GRAINS_CEREALS',
  'PULSES',
  'SPICES',
  'OILSEEDS',
  'ORGANIC_PRODUCE',
  'OTHER_AGRICULTURAL_PRODUCE',
];

const VALID_PRODUCE_CATEGORIES = new Set<BuyerProduceCategory>(
  ALL_PRODUCE_CATEGORIES
);

const VALID_SORT_BY = new Set<BuyerDiscoverySortBy>([
  'NEWEST',
  'PRICE_ASC',
  'PRICE_DESC',
  'QTY_DESC',
  'NEAREST',
]);

const VALID_UNITS = new Set<MarketplaceQuantityUnit>([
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

const VALID_PRICE_UNITS = new Set<MarketplacePriceUnit>([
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

const VALID_ENQUIRY_CONTACT_METHODS = new Set<EnquiryPreferredContactMethod>([
  'PLATFORM_INQUIRY_ONLY',
  'PHONE_CALLBACK_REQUEST',
  'WHATSAPP_CALLBACK_REQUEST',
  'EMAIL_REPLY',
]);

interface BuyerProfileRow extends QueryResultRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly user_id: string;
  readonly identity_id: string;
  readonly profile_code: string;
  readonly public_display_id: string;
  readonly full_name: string;
  readonly phone_e164: string;
  readonly email: string | null;
  readonly buyer_type: BuyerType;
  readonly business_name: string | null;
  readonly gstin_or_reg_number: string | null;
  readonly verification_status: BuyerVerificationStatus;
  readonly verification_notes: string | null;
  readonly verified_at: string | Date | null;
  readonly state_code: string | null;
  readonly state_name: string;
  readonly district_name: string;
  readonly taluka_or_city: string;
  readonly preferred_locale: SupportedFarmerLocale;
  readonly preferred_produce_categories: unknown;
  readonly preferred_sourcing_regions: unknown;
  readonly is_default: boolean;
  readonly profile_status: BuyerProfileStatus;
  readonly deactivated_at: string | Date | null;
  readonly deactivation_reason: string | null;
  readonly moderation_flag: string | null;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

interface DiscoveryV2Row extends QueryResultRow {
  readonly id: string;
  readonly public_display_id: string;
  readonly listing_code: string;
  readonly display_title: string;
  readonly description: string | null;
  readonly listing_locale: SupportedFarmerLocale;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly produce_category: BuyerProduceCategory;
  readonly harvest_date: string | Date;
  readonly quality_grade: ProduceQualityGrade;
  readonly quality_declaration_type: QualityDeclarationType;
  readonly quality_notes: string | null;
  readonly is_verified_listing: boolean;
  readonly verification_basis:
    | 'CERTIFIED_QUALITY'
    | 'GOVT_LAND_RECORD_VERIFIED'
    | 'LAND_DOCUMENT_VERIFIED'
    | 'FARMER_DECLARED';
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
  readonly published_at: string | Date | null;
  readonly updated_at: string | Date;
  readonly farmer_display_name: string;
  readonly farm_display_alias: string;
  readonly farm_public_display_id: string;
  readonly plot_public_display_id: string;
  readonly harvest_public_display_id: string;
  readonly produce_lot_public_display_id: string;
  readonly primary_media_id: string | null;
  readonly primary_media_mime_type: string | null;
  readonly media_count: string | number;
  readonly total_count?: string | number;
  readonly crop_season?: string;
  readonly lot_storage_type?: string | null;
}

interface EnquiryRow extends QueryResultRow {
  readonly id: string;
  readonly enquiry_code: string;
  readonly public_display_id: string;
  readonly client_enquiry_id: string;
  readonly listing_id: string;
  readonly listing_public_display_id: string;
  readonly listing_title_snapshot: string;
  readonly crop_name_snapshot: string;
  readonly farmer_tenant_id: string;
  readonly farmer_farm_id: string;
  readonly produce_lot_id: string;
  readonly buyer_tenant_id: string;
  readonly buyer_profile_id: string;
  readonly buyer_user_id: string;
  readonly requested_quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly expected_price_inr: string | number | null;
  readonly price_unit: MarketplacePriceUnit | null;
  readonly request_quotation_only: boolean;
  readonly buyer_message: string;
  readonly preferred_contact_method: EnquiryPreferredContactMethod;
  readonly buyer_contact_consent_granted: boolean;
  readonly farmer_contact_consent_granted: boolean;
  readonly enquiry_status: MarketplaceEnquiryStatus;
  readonly viewed_at: string | Date | null;
  readonly responded_at: string | Date | null;
  readonly declined_at: string | Date | null;
  readonly cancelled_at: string | Date | null;
  readonly status_reason: string | null;
  readonly moderation_flag: string | null;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

/**
 * GC-08 Buyer Registration, Marketplace Discovery & Enquiry Foundation Service
 * Reuses existing KrishiSetu OTP auth, user_identities, tenants/memberships,
 * FILE_OBJECT_STORAGE media infrastructure, Cloud SQL RLS, and immutable domain audit logs.
 */
@Injectable()
export class BuyerMarketplaceService {
  private readonly playbackTokenSecret: string;

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService,
    @Inject(CoreDomainService)
    private readonly coreDomain: CoreDomainService
  ) {
    this.playbackTokenSecret =
      process.env.MARKETPLACE_MEDIA_TOKEN_SECRET?.trim() ||
      randomBytes(32).toString('hex');
  }

  // ==========================================================================
  // INTERNAL VALIDATION, NORMALIZATION & SECURITY HELPERS
  // ==========================================================================
  private normalizePhoneE164(raw: string | undefined): string {
    const cleaned = (raw ?? '').replace(/[\s\-()]/g, '').trim();
    if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
      return cleaned;
    }
    if (/^91[6-9]\d{9}$/.test(cleaned)) {
      return `+${cleaned}`;
    }
    if (/^[6-9]\d{9}$/.test(cleaned)) {
      return `+91${cleaned}`;
    }
    throwFarmerDomainError({
      status: HttpStatus.BAD_REQUEST,
      errorCode: 'ERR_INVALID_INDIAN_MOBILE',
      title: 'Invalid Indian Mobile Number',
      farmerFriendlyDetail:
        'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    });
  }

  private maskPhone(phoneE164: string): string {
    return `+91 ******${phoneE164.slice(-4)}`;
  }

  private assertUuid(value: string | undefined, label: string): string {
    const clean = (value ?? '').trim();
    if (!UUID_REGEX.test(clean)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: 'Invalid Identifier',
        farmerFriendlyDetail: `The provided ${label} reference is not valid.`,
      });
    }
    return clean;
  }

  private assertText(
    value: string | undefined,
    label: string,
    minLen = 2,
    maxLen = 160
  ): string {
    const clean = (value ?? '').trim();
    if (clean.length < minLen || clean.length > maxLen) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_TEXT_INPUT',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `Please enter a valid ${label} (${minLen} to ${maxLen} characters).`,
      });
    }
    return clean;
  }

  private normalizeOptionalEmail(email: string | null | undefined): string | null {
    if (email === undefined || email === null || email.trim() === '') {
      return null;
    }
    const clean = email.trim().toLowerCase();
    if (clean.length > 160 || !EMAIL_REGEX.test(clean)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_EMAIL',
        title: 'Invalid Email Address',
        farmerFriendlyDetail: 'Please enter a valid email address or leave it blank.',
      });
    }
    return clean;
  }

  private normalizeOptionalGstin(
    raw: string | null | undefined
  ): string | null {
    if (raw === undefined || raw === null || raw.trim() === '') {
      return null;
    }
    const clean = raw.replace(/\s+/g, '').toUpperCase();
    if (!GSTIN_REGEX.test(clean)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_BUSINESS_REG',
        title: 'Invalid GSTIN / Registration Number',
        farmerFriendlyDetail:
          'Please enter a valid alphanumeric GSTIN or business registration number (5–32 characters), or leave it blank.',
      });
    }
    return clean;
  }

  private normalizeLocale(raw: string | undefined): SupportedFarmerLocale {
    const v = (raw ?? 'en').trim().toLowerCase();
    return v === 'hi' || v === 'mr' ? v : 'en';
  }

  private normalizeCategories(
    raw: readonly BuyerProduceCategory[] | undefined
  ): BuyerProduceCategory[] {
    if (!raw || !Array.isArray(raw)) {
      return [];
    }
    const unique = new Set<BuyerProduceCategory>();
    for (const c of raw) {
      if (VALID_PRODUCE_CATEGORIES.has(c)) {
        unique.add(c);
      }
    }
    return Array.from(unique);
  }

  private normalizeRegions(raw: readonly string[] | undefined): string[] {
    if (!raw || !Array.isArray(raw)) {
      return [];
    }
    const unique = new Set<string>();
    for (const r of raw) {
      const clean = String(r ?? '').trim();
      if (clean.length >= 2 && clean.length <= 120) {
        unique.add(clean);
      }
    }
    return Array.from(unique).slice(0, 12);
  }

  private getBusinessVerificationRequiredTypes(): Set<BuyerType> {
    const raw =
      process.env.BUYER_BUSINESS_VERIFICATION_REQUIRED_TYPES ??
      'WHOLESALER,FOOD_PROCESSOR,EXPORTER,INSTITUTIONAL_BUYER';
    const set = new Set<BuyerType>();
    for (const token of raw.split(',')) {
      const upper = token.trim().toUpperCase() as BuyerType;
      if (VALID_BUYER_TYPES.has(upper) && upper !== 'INDIVIDUAL') {
        set.add(upper);
      }
    }
    return set;
  }

  private computeInitialVerificationStatus(
    buyerType: BuyerType
  ): BuyerVerificationStatus {
    // INDIVIDUAL buyers NEVER require GSTIN or business verification.
    if (buyerType === 'INDIVIDUAL') {
      return 'UNVERIFIED';
    }
    const required = this.getBusinessVerificationRequiredTypes();
    return required.has(buyerType) ? 'PENDING_VERIFICATION' : 'UNVERIFIED';
  }

  private getEnquiryRateLimitPerHour(): number {
    const parsed = Number.parseInt(
      process.env.BUYER_ENQUIRY_RATE_LIMIT_PER_HOUR ?? '25',
      10
    );
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 25;
  }

  private normalizeQuantity(
    quantity: number,
    unit: MarketplaceQuantityUnit
  ): {
    readonly cleanQuantity: number;
    readonly unit: MarketplaceQuantityUnit;
    readonly unitDimension: MarketplaceUnitDimension;
    readonly normalizedBaseMilli: number;
  } {
    if (
      typeof quantity !== 'number' ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 10_000_000
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_ENQUIRY_QUANTITY',
        title: 'Invalid Requested Quantity',
        farmerFriendlyDetail:
          'Please enter a requested quantity greater than 0.',
      });
    }
    if (!VALID_UNITS.has(unit)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UNIT',
        title: 'Invalid Quantity Unit',
        farmerFriendlyDetail:
          'Please choose a supported Indian agricultural quantity unit (kg, quintal, tonne, crate, litre, etc.).',
      });
    }
    const cleanQuantity = Math.round(quantity * 1000) / 1000;
    let unitDimension: MarketplaceUnitDimension;
    let multiplier: number;
    switch (unit) {
      case 'GRAM':
        unitDimension = 'WEIGHT_MASS';
        multiplier = 1_000; // 1 g = 1,000 mg (matches GC-03/GC-07 normalized_base_milli)
        break;
      case 'KG':
        unitDimension = 'WEIGHT_MASS';
        multiplier = 1_000_000;
        break;
      case 'QUINTAL':
        unitDimension = 'WEIGHT_MASS';
        multiplier = 100_000_000;
        break;
      case 'METRIC_TONNE':
        unitDimension = 'WEIGHT_MASS';
        multiplier = 1_000_000_000;
        break;
      case 'MILLILITRE':
        unitDimension = 'VOLUME';
        multiplier = 1_000;
        break;
      case 'LITRE':
        unitDimension = 'VOLUME';
        multiplier = 1_000_000;
        break;
      case 'CRATE':
      case 'PIECE_UNIT':
      case 'OTHER':
      default:
        unitDimension = 'COUNT_CONTAINER';
        multiplier = 1_000;
        break;
    }
    const normalizedBaseMilli = Math.round(cleanQuantity * multiplier);
    if (normalizedBaseMilli <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_ENQUIRY_QUANTITY',
        title: 'Quantity Too Small',
        farmerFriendlyDetail: 'Please enter a valid positive quantity.',
      });
    }
    return {
      cleanQuantity,
      unit,
      unitDimension,
      normalizedBaseMilli,
    };
  }

  private toIsoDateString(val: string | Date): string {
    if (val instanceof Date) {
      return val.toISOString().slice(0, 10);
    }
    return String(val).slice(0, 10);
  }

  private toIsoTimestamp(val: string | Date | null | undefined): string | null {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString();
    return new Date(val).toISOString();
  }

  private hashSessionToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private parseJsonArray(val: unknown): string[] {
    if (Array.isArray(val)) {
      return val.map((x) => String(x));
    }
    if (typeof val === 'string') {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private isModeratorPhone(phoneE164?: string): boolean {
    if (!phoneE164) return false;
    const raw = process.env.MARKETPLACE_MODERATOR_PHONES ?? '';
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return list.includes(phoneE164);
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
        params.summaryText.slice(0, 255),
        payloadJson,
        eventSha256,
      ]
    );
  }

  private mapBuyerProfileRow(
    row: BuyerProfileRow,
    feedback?: BuyerProfileResponseDto['feedback']
  ): BuyerProfileResponseDto {
    const categories = this.parseJsonArray(
      row.preferred_produce_categories
    ).filter((c): c is BuyerProduceCategory =>
      VALID_PRODUCE_CATEGORIES.has(c as BuyerProduceCategory)
    );
    const regions = this.parseJsonArray(row.preferred_sourcing_regions);
    return {
      id: row.id,
      tenantId: row.tenant_id,
      profileCode: row.profile_code,
      publicDisplayId: row.public_display_id,
      fullName: row.full_name,
      phoneE164: row.phone_e164,
      maskedPhone: this.maskPhone(row.phone_e164),
      email: row.email,
      buyerType: row.buyer_type,
      businessName: row.business_name,
      gstinOrRegNumber: row.gstin_or_reg_number,
      verificationStatus: row.verification_status,
      verificationNotes: row.verification_notes,
      verifiedAt: this.toIsoTimestamp(row.verified_at),
      stateCode: row.state_code,
      stateName: row.state_name,
      districtName: row.district_name,
      talukaOrCity: row.taluka_or_city,
      preferredLocale: row.preferred_locale,
      preferredProduceCategories: categories,
      preferredSourcingRegions: regions,
      isDefault: Boolean(row.is_default),
      profileStatus: row.profile_status,
      deactivatedAt: this.toIsoTimestamp(row.deactivated_at),
      deactivationReason: row.deactivation_reason,
      moderationFlag: row.moderation_flag,
      createdAt: this.toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
      updatedAt: this.toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
      version: Number(row.version ?? 1),
      ...(feedback ? { feedback } : {}),
    };
  }

  private mapDiscoveryRow(
    r: DiscoveryV2Row,
    savedListingIds: ReadonlySet<string>
  ): BuyerDiscoveryListingCardDto {
    const primaryMediaId = r.primary_media_id ?? null;
    return {
      id: r.id,
      publicDisplayId: r.public_display_id,
      listingCode: r.listing_code,
      displayTitle: r.display_title,
      description: r.description,
      listingLocale: r.listing_locale,
      cropName: r.crop_name,
      varietySeedName: r.variety_seed_name,
      produceCategory: r.produce_category,
      harvestDate: this.toIsoDateString(r.harvest_date),
      qualityGrade: r.quality_grade,
      qualityDeclarationType: r.quality_declaration_type,
      qualityNotes: r.quality_notes,
      isVerifiedListing: Boolean(r.is_verified_listing),
      verificationBasis: r.verification_basis,
      availableQuantity: Number(r.available_quantity),
      unit: r.unit,
      unitDimension: r.unit_dimension,
      normalizedBaseMilli: Number(r.normalized_base_milli),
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
      farmerDisplayName: r.farmer_display_name,
      farmDisplayAlias: r.farm_display_alias,
      traceability: {
        farmPublicDisplayId: r.farm_public_display_id,
        plotPublicDisplayId: r.plot_public_display_id,
        harvestPublicDisplayId: r.harvest_public_display_id,
        produceLotPublicDisplayId: r.produce_lot_public_display_id,
      },
      primaryMediaId,
      primaryMediaMimeType: r.primary_media_mime_type ?? null,
      primaryMediaContentUrl: primaryMediaId
        ? `/api/v1/buyer/marketplace/listings/${r.id}/media/${primaryMediaId}/content`
        : null,
      mediaCount: Number(r.media_count ?? 0),
      isSaved: savedListingIds.has(r.id),
    };
  }

  private async resolvePhoneForActor(actor: RequestActorContext): Promise<string> {
    if (actor.phoneE164 && /^\+91[6-9]\d{9}$/.test(actor.phoneE164)) {
      return actor.phoneE164;
    }
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{ phone_e164: string }>(
        `SELECT phone_e164 FROM public.user_accounts
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, actor.userId]
      );
      const phone = res.rows[0]?.phone_e164;
      if (!phone) {
        throwFarmerDomainError({
          status: HttpStatus.UNAUTHORIZED,
          errorCode: 'ERR_USER_IDENTITY_NOT_FOUND',
          title: 'Account Not Found',
          farmerFriendlyDetail: 'Please sign in again to continue.',
        });
      }
      return phone;
    });
  }

  private async lookupAllWorkspacesForPhone(phoneE164: string): Promise<
    Array<{
      readonly tenantId: string;
      readonly tenantCode: string;
      readonly workspaceName: string;
      readonly primaryLocale: SupportedFarmerLocale;
      readonly userId: string;
      readonly publicDisplayId: string;
      readonly displayName: string;
      readonly phoneE164: string;
      readonly membershipRole: DomainRole;
      readonly associatedFarmCount: number;
    }>
  > {
    const res = await this.db.queryAsAppUser<{
      tenant_id: string;
      tenant_code: string;
      workspace_name: string;
      primary_locale: SupportedFarmerLocale;
      user_id: string;
      public_display_id: string;
      display_name: string;
      phone_e164: string;
      membership_role: DomainRole;
      associated_farm_count: string | number;
    }>(
      `SELECT * FROM public.app_lookup_authenticated_workspaces($1::VARCHAR)`,
      [phoneE164]
    );
    return res.rows.map((r) => ({
      tenantId: r.tenant_id,
      tenantCode: r.tenant_code,
      workspaceName: r.workspace_name,
      primaryLocale: r.primary_locale,
      userId: r.user_id,
      publicDisplayId: r.public_display_id,
      displayName: r.display_name,
      phoneE164: r.phone_e164,
      membershipRole: r.membership_role,
      associatedFarmCount: Number(r.associated_farm_count ?? 0),
    }));
  }

  /**
   * Ensures a dedicated BUYER workspace tenant exists for this verified identity
   * without duplicating `user_identities` and with ZERO farm operational permissions.
   */
  private async ensureBuyerWorkspaceForPhone(params: {
    readonly phoneE164: string;
    readonly fullName: string;
    readonly preferredLocale: SupportedFarmerLocale;
  }): Promise<{
    readonly buyerTenantId: string;
    readonly buyerUserId: string;
    readonly identityId: string;
    readonly tenantCode: string;
    readonly wasCreated: boolean;
  }> {
    const identityCandidateId = generateUuidV7();
    const identityPublicId = buildPublicDisplayId(
      'KRS',
      'IN',
      'USR',
      identityCandidateId
    );
    const idRes = await this.db.queryAsAppUser<{
      identity_id: string;
      public_display_id: string;
      display_name: string;
    }>(
      `SELECT identity_id, public_display_id, display_name
       FROM public.app_resolve_or_create_user_identity(
         $1::VARCHAR, $2::VARCHAR, $3::VARCHAR, TRUE, $4::UUID, $5::VARCHAR
       )`,
      [
        params.phoneE164,
        params.fullName,
        params.preferredLocale,
        identityCandidateId,
        identityPublicId,
      ]
    );
    const identity = idRes.rows[0];
    if (!identity) {
      throwFarmerDomainError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorCode: 'ERR_IDENTITY_RESOLUTION_FAILED',
        title: 'Account Setup Error',
        farmerFriendlyDetail: 'Could not initialize your KrishiSetu account.',
      });
    }

    const existingWorkspaces = await this.lookupAllWorkspacesForPhone(
      params.phoneE164
    );
    const existingBuyerWs = existingWorkspaces.find(
      (w) => w.membershipRole === 'BUYER'
    );
    if (existingBuyerWs) {
      return {
        buyerTenantId: existingBuyerWs.tenantId,
        buyerUserId: existingBuyerWs.userId,
        identityId: identity.identity_id,
        tenantCode: existingBuyerWs.tenantCode,
        wasCreated: false,
      };
    }

    const buyerTenantId = generateUuidV7();
    const buyerUserId = generateUuidV7();
    const tenantSuffix = buyerTenantId.replace(/-/g, '').slice(-8).toUpperCase();
    const tenantCode = `BYR${tenantSuffix}`;
    const userPublicDisplayId = buildPublicDisplayId(
      tenantCode,
      'IN',
      'BYR',
      buyerUserId
    );
    const workspaceDisplayName = `${params.fullName} — Buyer Account`;

    await this.db.withTenantTransaction(buyerTenantId, async (tx) => {
      await tx.query(
        `INSERT INTO public.tenants (
          id, tenant_code, deployment_tier, display_name, primary_locale, status
        ) VALUES ($1::UUID, $2, 'SAAS_SHARED', $3, $4, 'ACTIVE')`,
        [buyerTenantId, tenantCode, workspaceDisplayName.slice(0, 160), params.preferredLocale]
      );

      await tx.query(
        `INSERT INTO public.tenant_entitlements (
          id, tenant_id, plan_code, max_farms, max_plots, max_land_area_hectares,
          max_active_users, voice_input_enabled, organic_cert_enabled, standalone_estate_enabled
        ) VALUES ($1::UUID, $2::UUID, 'FREE_BUYER_MARKETPLACE', 1, 1, 1.0000, 5, TRUE, FALSE, FALSE)`,
        [generateUuidV7(), buyerTenantId]
      );

      await tx.query(
        `INSERT INTO public.user_accounts (
          id, tenant_id, public_display_id, display_name, phone_e164,
          primary_role, preferred_locale, account_lifecycle_status
        ) VALUES (
          $1::UUID, $2::UUID, $3, $4, $5, 'BUYER', $6, 'ACTIVE'
        )`,
        [
          buyerUserId,
          buyerTenantId,
          userPublicDisplayId,
          params.fullName.slice(0, 160),
          params.phoneE164,
          params.preferredLocale,
        ]
      );

      // STRICT SEPARATION: Zero farm operational permissions!
      await tx.query(
        `INSERT INTO public.tenant_memberships (
          id, tenant_id, user_id, membership_role,
          can_manage_farms, can_manage_parcels, can_manage_plots, can_view_financials, status
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, 'BUYER',
          FALSE, FALSE, FALSE, FALSE, 'ACTIVE'
        )`,
        [generateUuidV7(), buyerTenantId, buyerUserId]
      );

      await this.appendAuditEvent(tx, {
        tenantId: buyerTenantId,
        actorUserId: buyerUserId,
        entityType: 'BUYER_WORKSPACE',
        entityId: buyerTenantId,
        actionType: 'BUYER_WORKSPACE_CREATED',
        summaryText: `Created dedicated Buyer workspace ${tenantCode} with zero farm operational permissions.`,
        payload: {
          tenantCode,
          identityId: identity.identity_id,
          membershipRole: 'BUYER',
          canManageFarms: false,
        },
      });
    });

    return {
      buyerTenantId,
      buyerUserId,
      identityId: identity.identity_id,
      tenantCode,
      wasCreated: true,
    };
  }

  private async insertBuyerProfileInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly userId: string;
      readonly identityId: string;
      readonly tenantCode: string;
      readonly phoneE164: string;
      readonly fullName: string;
      readonly email: string | null;
      readonly buyerType: BuyerType;
      readonly businessName: string | null;
      readonly gstinOrRegNumber: string | null;
      readonly stateCode: string | null;
      readonly stateName: string;
      readonly districtName: string;
      readonly talukaOrCity: string;
      readonly preferredLocale: SupportedFarmerLocale;
      readonly preferredProduceCategories: readonly BuyerProduceCategory[];
      readonly preferredSourcingRegions: readonly string[];
      readonly makeDefault: boolean;
    }
  ): Promise<BuyerProfileRow> {
    const profileId = generateUuidV7();
    const shortSeq = profileId.replace(/-/g, '').slice(-6).toUpperCase();
    const profileCode = `BYP-${shortSeq}`;
    const publicDisplayId = buildPublicDisplayId(
      params.tenantCode,
      params.stateCode ?? 'IN',
      'BYR',
      profileId
    );
    const verificationStatus = this.computeInitialVerificationStatus(
      params.buyerType
    );

    const existingActiveRes = await tx.query<{ cnt: string | number }>(
      `SELECT COUNT(*) AS cnt FROM public.buyer_profiles
       WHERE tenant_id = $1::UUID AND profile_status = 'ACTIVE' AND deleted_at IS NULL`,
      [params.tenantId]
    );
    const isFirstProfile = Number(existingActiveRes.rows[0]?.cnt ?? 0) === 0;
    const isDefault = isFirstProfile || params.makeDefault;

    if (isDefault && !isFirstProfile) {
      await tx.query(
        `UPDATE public.buyer_profiles
         SET is_default = FALSE, updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND is_default = TRUE`,
        [params.tenantId]
      );
    }

    const res = await tx.query<BuyerProfileRow>(
      `INSERT INTO public.buyer_profiles (
        id, tenant_id, user_id, identity_id, profile_code, public_display_id,
        full_name, phone_e164, email, buyer_type, business_name, gstin_or_reg_number,
        verification_status, state_code, state_name, district_name, taluka_or_city,
        preferred_locale, preferred_produce_categories, preferred_sourcing_regions,
        is_default, profile_status
      ) VALUES (
        $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17,
        $18, $19::JSONB, $20::JSONB,
        $21, 'ACTIVE'
      )
      RETURNING *`,
      [
        profileId,
        params.tenantId,
        params.userId,
        params.identityId,
        profileCode,
        publicDisplayId,
        params.fullName,
        params.phoneE164,
        params.email,
        params.buyerType,
        params.businessName,
        params.gstinOrRegNumber,
        verificationStatus,
        params.stateCode,
        params.stateName,
        params.districtName,
        params.talukaOrCity,
        params.preferredLocale,
        JSON.stringify(params.preferredProduceCategories),
        JSON.stringify(params.preferredSourcingRegions),
        isDefault,
      ]
    );

    const row = res.rows[0];
    await this.appendAuditEvent(tx, {
      tenantId: params.tenantId,
      actorUserId: params.userId,
      entityType: 'BUYER_PROFILE',
      entityId: row.id,
      actionType: 'BUYER_PROFILE_CREATED',
      summaryText: `Created buyer profile ${row.profile_code} (${row.buyer_type}) in ${row.district_name}, ${row.state_name}.`,
      payload: {
        profileCode: row.profile_code,
        buyerType: row.buyer_type,
        verificationStatus: row.verification_status,
        stateName: row.state_name,
        districtName: row.district_name,
        isDefault: row.is_default,
      },
    });
    return row;
  }

  private async resolveBuyerWorkspaceForActor(actor: RequestActorContext): Promise<{
    readonly buyerTenantId: string;
    readonly buyerUserId: string;
    readonly phoneE164: string;
    readonly tenantCode: string;
  } | null> {
    const phoneE164 = await this.resolvePhoneForActor(actor);
    const workspaces = await this.lookupAllWorkspacesForPhone(phoneE164);
    const buyerWs = workspaces.find((w) => w.membershipRole === 'BUYER');
    if (!buyerWs) {
      return null;
    }
    return {
      buyerTenantId: buyerWs.tenantId,
      buyerUserId: buyerWs.userId,
      phoneE164,
      tenantCode: buyerWs.tenantCode,
    };
  }

  private async resolveActiveBuyerProfile(
    tx: TenantTransactionClient,
    buyerTenantId: string,
    requestedProfileId?: string
  ): Promise<BuyerProfileRow> {
    if (requestedProfileId && requestedProfileId.trim().length > 0) {
      const cleanId = this.assertUuid(requestedProfileId, 'buyer profile');
      const res = await tx.query<BuyerProfileRow>(
        `SELECT * FROM public.buyer_profiles
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL`,
        [buyerTenantId, cleanId]
      );
      const profile = res.rows[0];
      if (!profile) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_BUYER_PROFILE_NOT_FOUND',
          title: 'Buyer Profile Not Found',
          farmerFriendlyDetail:
            'The selected buyer profile could not be found in your account.',
        });
      }
      if (profile.profile_status !== 'ACTIVE') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_BUYER_PROFILE_INACTIVE',
          title: 'Buyer Profile Inactive',
          farmerFriendlyDetail:
            'This buyer profile is deactivated or suspended and cannot perform buyer actions.',
        });
      }
      return profile;
    }

    const res = await tx.query<BuyerProfileRow>(
      `SELECT * FROM public.buyer_profiles
       WHERE tenant_id = $1::UUID
         AND profile_status = 'ACTIVE'
         AND deleted_at IS NULL
       ORDER BY is_default DESC, created_at ASC
       LIMIT 1`,
      [buyerTenantId]
    );
    const profile = res.rows[0];
    if (!profile) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_ACTIVE_BUYER_PROFILE_REQUIRED',
        title: 'Active Buyer Profile Required',
        farmerFriendlyDetail:
          'Please create or activate a KrishiSetu buyer profile before saving listings or sending enquiries.',
      });
    }
    return profile;
  }

  private async issueSessionForWorkspace(params: {
    readonly phoneE164: string;
    readonly targetTenantId: string;
    readonly targetUserId: string;
    readonly fingerprint: string;
    readonly locale: SupportedFarmerLocale;
    readonly sessionTtlSeconds?: number;
  }): Promise<AuthenticatedFarmerSessionResponseDto> {
    const sessionId = generateUuidV7();
    const rawSessionToken = `krs_sess_${sessionId.replace(/-/g, '')}_${randomBytes(18).toString('hex')}`;
    const tokenHash = this.hashSessionToken(rawSessionToken);
    const ttlSeconds =
      params.sessionTtlSeconds !== undefined &&
      Number.isFinite(params.sessionTtlSeconds)
        ? Math.max(-3600, Math.min(DEFAULT_SESSION_TTL_SECONDS, params.sessionTtlSeconds))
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
        params.phoneE164,
        params.targetTenantId,
        params.targetUserId,
        params.fingerprint,
        expiresAt.toISOString(),
      ]
    );

    const hydrated = await this.coreDomain.getAuthenticatedSession(
      `Bearer ${rawSessionToken}`,
      params.locale
    );
    return {
      ...hydrated,
      sessionToken: rawSessionToken,
    };
  }

  // ==========================================================================
  // 1. BUYER OTP AUTHENTICATION, REGISTRATION & ROLE SWITCHING
  // ==========================================================================
  public async requestBuyerRegistrationOtp(
    dto: RequestBuyerOtpDto
  ): Promise<RequestBuyerOtpResponseDto> {
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);
    const fingerprint =
      dto.clientDeviceFingerprint?.trim() || 'krishisetu-buyer-web-v1';
    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `buyer_otp_${phoneE164}_${Date.now()}_${randomBytes(4).toString('hex')}`;

    const authPort = this.integrations.getPort('AUTH_OTP');
    try {
      const challenge = await authPort.issueOtpChallenge({
        tenantId: GLOBAL_AUTH_OTP_TENANT_ID,
        phoneE164,
        purpose: 'LOGIN',
        clientDeviceFingerprint: fingerprint,
        idempotencyKey,
      });

      const otpDeliveryMode = challenge.otpDeliveryMode ?? 'SMS';
      const isMockMode =
        otpDeliveryMode === 'MOCK' &&
        Boolean(challenge.demoOtpCode || challenge.testOnlyDeterministicOtp);
      const deliveryStatus =
        challenge.deliveryStatus ??
        (isMockMode ? 'MOCK_DISPLAY_ONLY' : 'SMS_ACCEPTED_BY_PROVIDER');
      const demoCode =
        challenge.demoOtpCode ?? challenge.testOnlyDeterministicOtp;

      // Generic non-enumerating status message! Never reveals whether number already exists.
      const genericMessage = isMockMode
        ? 'Development Demo OTP — Not an SMS. Enter the 6-digit verification code to continue as a Buyer.'
        : 'If eligible, a 6-digit verification code has been sent to your mobile number.';

      return {
        challengeId: challenge.challengeId,
        maskedPhone: this.maskPhone(phoneE164),
        otpDeliveryMode,
        deliveryStatus,
        genericStatus: 'OTP_CHALLENGE_ACCEPTED',
        message: genericMessage,
        expiresInSeconds: challenge.expiresInSeconds,
        resendCooldownSeconds: challenge.resendCooldownSeconds,
        ...(isMockMode && demoCode
          ? {
              demoOtpLabel: 'Development Demo OTP — Not an SMS' as const,
              demoOtpCode: demoCode,
            }
          : {}),
      };
    } catch (err) {
      if (err instanceof IntegrationAdapterError) {
        const isRateLimit = err.httpStatusEquivalent === 429;
        throwFarmerDomainError({
          status: isRateLimit
            ? HttpStatus.TOO_MANY_REQUESTS
            : err.httpStatusEquivalent === 503
              ? HttpStatus.SERVICE_UNAVAILABLE
              : HttpStatus.BAD_REQUEST,
          errorCode: err.errorCode,
          title: isRateLimit
            ? 'Too Many OTP Requests'
            : 'Could Not Send Verification Code',
          farmerFriendlyDetail: isRateLimit
            ? 'Too many verification code requests. Please wait before trying again.'
            : err.message,
        });
      }
      throw err;
    }
  }

  public async registerOrSignInBuyerWithOtp(
    dto: RegisterBuyerWithOtpDto
  ): Promise<BuyerRegistrationSessionResponseDto> {
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);
    const challengeId = this.assertText(dto.challengeId, 'OTP challenge ID', 4, 128);
    const otpCode = this.assertText(dto.otpCode, '6-digit verification code', 6, 12);
    if (!/^\d{6}$/.test(otpCode)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_OTP_INVALID_FORMAT',
        title: 'Invalid Verification Code',
        farmerFriendlyDetail: 'Please enter the 6-digit numeric verification code.',
      });
    }

    const locale = this.normalizeLocale(dto.preferredLocale);
    const fingerprint =
      dto.clientDeviceFingerprint?.trim() || 'krishisetu-buyer-web-v1';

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
          farmerFriendlyDetail: `The verification code is incorrect. ${verification.remainingAttempts} attempt(s) remaining.`,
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
              ? 'Too many incorrect attempts. Please wait before trying again.'
              : 'This verification code is invalid or has expired. Please request a new code.',
        });
      }
      throw err;
    }

    // Check if buyer already has a BUYER workspace + active profile
    const existingWorkspaces = await this.lookupAllWorkspacesForPhone(phoneE164);
    const existingBuyerWs = existingWorkspaces.find(
      (w) => w.membershipRole === 'BUYER'
    );

    let buyerTenantId: string;
    let buyerUserId: string;
    let activeProfileRow: BuyerProfileRow;
    let allProfiles: BuyerProfileRow[];

    if (existingBuyerWs) {
      buyerTenantId = existingBuyerWs.tenantId;
      buyerUserId = existingBuyerWs.userId;
      const existingProfiles = await this.db.withTenantTransaction(
        buyerTenantId,
        async (tx) => {
          const r = await tx.query<BuyerProfileRow>(
            `SELECT * FROM public.buyer_profiles
             WHERE tenant_id = $1::UUID AND deleted_at IS NULL
             ORDER BY is_default DESC, created_at ASC`,
            [buyerTenantId]
          );
          return r.rows;
        }
      );
      const activeExisting = existingProfiles.find(
        (p) => p.profile_status === 'ACTIVE'
      );
      if (activeExisting) {
        activeProfileRow = activeExisting;
        allProfiles = existingProfiles;
      } else {
        // Buyer workspace existed but all profiles deactivated -> require profile details
        activeProfileRow = await this.createValidatedBuyerProfileForExistingWorkspace(
          buyerTenantId,
          buyerUserId,
          existingBuyerWs.tenantCode,
          phoneE164,
          dto,
          locale
        );
        allProfiles = [...existingProfiles, activeProfileRow];
      }
    } else {
      // Brand new buyer registration (may already be an existing Farmer — reuses user_identities!)
      const fullName = this.assertText(dto.fullName, 'full name', 2, 160);
      const buyerType: BuyerType = dto.buyerType ?? 'INDIVIDUAL';
      if (!VALID_BUYER_TYPES.has(buyerType)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_BUYER_TYPE',
          title: 'Invalid Buyer Type',
          farmerFriendlyDetail: 'Please select a valid buyer type.',
        });
      }
      const stateName = this.assertText(dto.stateName, 'state', 2, 120);
      const districtName = this.assertText(dto.districtName, 'district', 2, 120);
      const talukaOrCity = this.assertText(
        dto.talukaOrCity,
        'taluka or city',
        2,
        120
      );
      const email = this.normalizeOptionalEmail(dto.email);
      const businessName =
        dto.businessName && dto.businessName.trim().length > 0
          ? dto.businessName.trim().slice(0, 180)
          : null;
      const gstinOrRegNumber = this.normalizeOptionalGstin(dto.gstinOrRegNumber);
      const stateCode = dto.stateCode?.trim().toUpperCase().slice(0, 8) || null;
      const preferredProduceCategories = this.normalizeCategories(
        dto.preferredProduceCategories
      );
      const preferredSourcingRegions = this.normalizeRegions(
        dto.preferredSourcingRegions
      );

      const ws = await this.ensureBuyerWorkspaceForPhone({
        phoneE164,
        fullName,
        preferredLocale: locale,
      });
      buyerTenantId = ws.buyerTenantId;
      buyerUserId = ws.buyerUserId;

      activeProfileRow = await this.db.withTenantTransaction(
        buyerTenantId,
        async (tx) =>
          this.insertBuyerProfileInTx(tx, {
            tenantId: buyerTenantId,
            userId: buyerUserId,
            identityId: ws.identityId,
            tenantCode: ws.tenantCode,
            phoneE164,
            fullName,
            email,
            buyerType,
            businessName,
            gstinOrRegNumber,
            stateCode,
            stateName,
            districtName,
            talukaOrCity,
            preferredLocale: locale,
            preferredProduceCategories,
            preferredSourcingRegions,
            makeDefault: true,
          })
      );
      allProfiles = [activeProfileRow];
    }

    const session = await this.issueSessionForWorkspace({
      phoneE164,
      targetTenantId: buyerTenantId,
      targetUserId: buyerUserId,
      fingerprint,
      locale,
      sessionTtlSeconds: dto.sessionTtlSeconds,
    });

    const refreshedWorkspaces = await this.lookupAllWorkspacesForPhone(phoneE164);
    const hasFarmerWorkspace = refreshedWorkspaces.some(
      (w) => w.membershipRole !== 'BUYER'
    );

    const feedback = buildFarmerFeedback('BUYER_PROFILE_CREATED_SUCCESS', locale);
    return {
      session,
      buyerProfile: this.mapBuyerProfileRow(activeProfileRow),
      profiles: allProfiles.map((p) => this.mapBuyerProfileRow(p)),
      hasFarmerWorkspace,
      hasBuyerWorkspace: true,
      feedback,
    };
  }

  private async createValidatedBuyerProfileForExistingWorkspace(
    buyerTenantId: string,
    buyerUserId: string,
    tenantCode: string,
    phoneE164: string,
    dto: {
      readonly fullName?: string;
      readonly email?: string;
      readonly buyerType?: BuyerType;
      readonly businessName?: string;
      readonly gstinOrRegNumber?: string;
      readonly stateCode?: string;
      readonly stateName?: string;
      readonly districtName?: string;
      readonly talukaOrCity?: string;
      readonly preferredLocale?: SupportedFarmerLocale;
      readonly preferredProduceCategories?: readonly BuyerProduceCategory[];
      readonly preferredSourcingRegions?: readonly string[];
      readonly makeDefault?: boolean;
    },
    locale: SupportedFarmerLocale
  ): Promise<BuyerProfileRow> {
    const fullName = this.assertText(dto.fullName, 'full name', 2, 160);
    const buyerType: BuyerType = dto.buyerType ?? 'INDIVIDUAL';
    if (!VALID_BUYER_TYPES.has(buyerType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_BUYER_TYPE',
        title: 'Invalid Buyer Type',
        farmerFriendlyDetail: 'Please select a valid buyer type.',
      });
    }
    const stateName = this.assertText(dto.stateName, 'state', 2, 120);
    const districtName = this.assertText(dto.districtName, 'district', 2, 120);
    const talukaOrCity = this.assertText(dto.talukaOrCity, 'taluka or city', 2, 120);
    const email = this.normalizeOptionalEmail(dto.email);
    const businessName =
      dto.businessName && dto.businessName.trim().length > 0
        ? dto.businessName.trim().slice(0, 180)
        : null;
    const gstinOrRegNumber = this.normalizeOptionalGstin(dto.gstinOrRegNumber);
    const stateCode = dto.stateCode?.trim().toUpperCase().slice(0, 8) || null;
    const preferredProduceCategories = this.normalizeCategories(
      dto.preferredProduceCategories
    );
    const preferredSourcingRegions = this.normalizeRegions(
      dto.preferredSourcingRegions
    );

    const idRes = await this.db.queryAsAppUser<{ identity_id: string }>(
      `SELECT identity_id FROM public.app_resolve_or_create_user_identity(
         $1::VARCHAR, $2::VARCHAR, $3::VARCHAR, FALSE, $4::UUID, $5::VARCHAR
       )`,
      [phoneE164, fullName, locale, generateUuidV7(), 'KRS-IN-USR-LOOKUP']
    );
    const identityId = idRes.rows[0]?.identity_id;
    if (!identityId) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_USER_IDENTITY_NOT_FOUND',
        title: 'Account Not Found',
        farmerFriendlyDetail: 'Could not verify your account identity.',
      });
    }

    return this.db.withTenantTransaction(buyerTenantId, async (tx) =>
      this.insertBuyerProfileInTx(tx, {
        tenantId: buyerTenantId,
        userId: buyerUserId,
        identityId,
        tenantCode,
        phoneE164,
        fullName,
        email,
        buyerType,
        businessName,
        gstinOrRegNumber,
        stateCode,
        stateName,
        districtName,
        talukaOrCity,
        preferredLocale: locale,
        preferredProduceCategories,
        preferredSourcingRegions,
        makeDefault: Boolean(dto.makeDefault),
      })
    );
  }

  /**
   * Allows an already signed-in Farmer (or user) to enable Buyer mode and create
   * their Buyer profile under the SAME `user_identities` account, switching their
   * active session cleanly to their Buyer workspace without duplicating identity.
   */
  public async enableBuyerAccountForSignedInUser(
    actor: RequestActorContext,
    dto: CreateBuyerProfileRequestDto,
    authorizationHeader?: string
  ): Promise<BuyerRegistrationSessionResponseDto> {
    const phoneE164 = await this.resolvePhoneForActor(actor);
    const locale = this.normalizeLocale(dto.preferredLocale ?? actor.locale);
    const fullName = this.assertText(dto.fullName, 'full name', 2, 160);
    const buyerType: BuyerType = dto.buyerType ?? 'INDIVIDUAL';
    if (!VALID_BUYER_TYPES.has(buyerType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_BUYER_TYPE',
        title: 'Invalid Buyer Type',
        farmerFriendlyDetail: 'Please select a valid buyer type.',
      });
    }
    const stateName = this.assertText(dto.stateName, 'state', 2, 120);
    const districtName = this.assertText(dto.districtName, 'district', 2, 120);
    const talukaOrCity = this.assertText(dto.talukaOrCity, 'taluka or city', 2, 120);
    const email = this.normalizeOptionalEmail(dto.email);
    const businessName =
      dto.businessName && dto.businessName.trim().length > 0
        ? dto.businessName.trim().slice(0, 180)
        : null;
    const gstinOrRegNumber = this.normalizeOptionalGstin(dto.gstinOrRegNumber);
    const stateCode = dto.stateCode?.trim().toUpperCase().slice(0, 8) || null;
    const preferredProduceCategories = this.normalizeCategories(
      dto.preferredProduceCategories
    );
    const preferredSourcingRegions = this.normalizeRegions(
      dto.preferredSourcingRegions
    );

    const ws = await this.ensureBuyerWorkspaceForPhone({
      phoneE164,
      fullName,
      preferredLocale: locale,
    });

    const profileRow = await this.db.withTenantTransaction(
      ws.buyerTenantId,
      async (tx) =>
        this.insertBuyerProfileInTx(tx, {
          tenantId: ws.buyerTenantId,
          userId: ws.buyerUserId,
          identityId: ws.identityId,
          tenantCode: ws.tenantCode,
          phoneE164,
          fullName,
          email,
          buyerType,
          businessName,
          gstinOrRegNumber,
          stateCode,
          stateName,
          districtName,
          talukaOrCity,
          preferredLocale: locale,
          preferredProduceCategories,
          preferredSourcingRegions,
          makeDefault: dto.makeDefault ?? true,
        })
    );

    const profiles = await this.db.withTenantTransaction(
      ws.buyerTenantId,
      async (tx) => {
        const r = await tx.query<BuyerProfileRow>(
          `SELECT * FROM public.buyer_profiles
           WHERE tenant_id = $1::UUID AND deleted_at IS NULL
           ORDER BY is_default DESC, created_at ASC`,
          [ws.buyerTenantId]
        );
        return r.rows;
      }
    );

    // Switch active session to Buyer workspace if bearer token present
    const switchedSession = authorizationHeader
      ? await this.coreDomain.switchActiveWorkspace(
          actor,
          { targetTenantId: ws.buyerTenantId },
          authorizationHeader
        )
      : await this.issueSessionForWorkspace({
          phoneE164,
          targetTenantId: ws.buyerTenantId,
          targetUserId: ws.buyerUserId,
          fingerprint: 'krishisetu-buyer-enable',
          locale,
        });

    const allWs = await this.lookupAllWorkspacesForPhone(phoneE164);
    const hasFarmerWorkspace = allWs.some((w) => w.membershipRole !== 'BUYER');
    const feedback = buildFarmerFeedback('BUYER_PROFILE_CREATED_SUCCESS', locale);

    return {
      session: switchedSession,
      buyerProfile: this.mapBuyerProfileRow(profileRow, feedback),
      profiles: profiles.map((p) => this.mapBuyerProfileRow(p)),
      hasFarmerWorkspace,
      hasBuyerWorkspace: true,
      feedback,
    };
  }

  /**
   * Allows a dual-role user (or Buyer creating a Farmer workspace explicitly)
   * to switch cleanly to Farmer mode without duplicating `user_identities`.
   */
  public async switchToFarmerMode(
    actor: RequestActorContext,
    dto: SwitchToFarmerModeRequestDto,
    authorizationHeader?: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const phoneE164 = await this.resolvePhoneForActor(actor);
    const locale = this.normalizeLocale(dto.preferredLocale ?? actor.locale);
    const workspaces = await this.lookupAllWorkspacesForPhone(phoneE164);
    const farmerWorkspaces = workspaces.filter(
      (w) => w.membershipRole !== 'BUYER'
    );

    let targetFarmerTenantId: string | undefined = dto.targetFarmerTenantId?.trim();
    if (targetFarmerTenantId) {
      const authorized = farmerWorkspaces.find(
        (w) => w.tenantId === targetFarmerTenantId
      );
      if (!authorized) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_WORKSPACE_ACCESS_UNAUTHORIZED',
          title: 'Farmer Workspace Not Authorized',
          farmerFriendlyDetail:
            'Your account is not authorized to access that farmer workspace.',
        });
      }
    } else if (farmerWorkspaces.length > 0) {
      targetFarmerTenantId =
        farmerWorkspaces.find((w) => w.associatedFarmCount > 0)?.tenantId ??
        farmerWorkspaces[0].tenantId;
    } else {
      // Buyer explicitly wants to register as a Farmer too under the SAME identity
      const farmerName = this.assertText(
        dto.farmerName,
        'farmer full name',
        2,
        160
      );
      const created = await this.coreDomain.bootstrapFarmerWorkspace({
        farmerName,
        phoneE164,
        primaryRole: 'FARM_OPERATOR',
        preferredLocale: locale,
        villageOrFarmGroupName: dto.villageOrFarmGroupName,
        allowExistingIdentity: true,
      });
      targetFarmerTenantId = created.tenantId;
    }

    if (authorizationHeader) {
      return this.coreDomain.switchActiveWorkspace(
        actor,
        { targetTenantId: targetFarmerTenantId },
        authorizationHeader
      );
    }

    const updatedWs = await this.lookupAllWorkspacesForPhone(phoneE164);
    const chosen = updatedWs.find((w) => w.tenantId === targetFarmerTenantId);
    if (!chosen) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_WORKSPACE_NOT_FOUND',
        title: 'Farmer Workspace Not Found',
        farmerFriendlyDetail: 'Could not open your farmer workspace.',
      });
    }
    return this.issueSessionForWorkspace({
      phoneE164,
      targetTenantId: chosen.tenantId,
      targetUserId: chosen.userId,
      fingerprint: 'krishisetu-farmer-switch',
      locale,
    });
  }

  // ==========================================================================
  // 2. BUYER PROFILE MANAGEMENT (MULTIPLE PROFILES, UPDATE, DEACTIVATE, MODERATE)
  // ==========================================================================
  public async getBuyerAccountOverview(
    actor: RequestActorContext
  ): Promise<BuyerAccountOverviewResponseDto> {
    const phoneE164 = await this.resolvePhoneForActor(actor);
    const workspaces = await this.lookupAllWorkspacesForPhone(phoneE164);
    const buyerWs = workspaces.find((w) => w.membershipRole === 'BUYER');
    const farmerWorkspaces = workspaces
      .filter((w) => w.membershipRole !== 'BUYER')
      .map((w) => ({
        tenantId: w.tenantId,
        workspaceName: w.workspaceName,
        membershipRole: w.membershipRole,
        associatedFarmCount: w.associatedFarmCount,
      }));

    let profiles: BuyerProfileResponseDto[] = [];
    if (buyerWs) {
      const rows = await this.db.withTenantTransaction(
        buyerWs.tenantId,
        async (tx) => {
          const r = await tx.query<BuyerProfileRow>(
            `SELECT * FROM public.buyer_profiles
             WHERE tenant_id = $1::UUID AND deleted_at IS NULL
             ORDER BY is_default DESC, created_at ASC`,
            [buyerWs.tenantId]
          );
          return r.rows;
        }
      );
      profiles = rows.map((r) => this.mapBuyerProfileRow(r));
    }

    const unreadNotificationCount = await this.countUnreadNotifications(actor);
    const activeProfile =
      profiles.find((p) => p.profileStatus === 'ACTIVE' && p.isDefault) ??
      profiles.find((p) => p.profileStatus === 'ACTIVE') ??
      null;

    return {
      activeProfile,
      profiles,
      hasFarmerWorkspace: farmerWorkspaces.length > 0,
      hasBuyerWorkspace: Boolean(buyerWs),
      farmerWorkspaces,
      buyerWorkspaceTenantId: buyerWs?.tenantId ?? null,
      unreadNotificationCount,
    };
  }

  public async createAdditionalBuyerProfile(
    actor: RequestActorContext,
    dto: CreateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const phoneE164 = await this.resolvePhoneForActor(actor);
    const locale = this.normalizeLocale(dto.preferredLocale ?? actor.locale);
    const fullName = this.assertText(dto.fullName, 'full name', 2, 160);
    const ws = await this.ensureBuyerWorkspaceForPhone({
      phoneE164,
      fullName,
      preferredLocale: locale,
    });

    const row = await this.createValidatedBuyerProfileForExistingWorkspace(
      ws.buyerTenantId,
      ws.buyerUserId,
      ws.tenantCode,
      phoneE164,
      dto,
      locale
    );
    return this.mapBuyerProfileRow(
      row,
      buildFarmerFeedback('BUYER_PROFILE_CREATED_SUCCESS', locale)
    );
  }

  public async updateBuyerProfile(
    actor: RequestActorContext,
    profileId: string,
    dto: UpdateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const cleanProfileId = this.assertUuid(profileId, 'buyer profile');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Account Required',
        farmerFriendlyDetail: 'You do not have a buyer profile yet.',
      });
    }

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const existingRes = await tx.query<BuyerProfileRow>(
        `SELECT * FROM public.buyer_profiles
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         FOR UPDATE`,
        [buyerWs.buyerTenantId, cleanProfileId]
      );
      const current = existingRes.rows[0];
      if (!current) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_BUYER_PROFILE_NOT_FOUND',
          title: 'Buyer Profile Not Found',
          farmerFriendlyDetail: 'The requested buyer profile could not be found.',
        });
      }
      if (current.profile_status === 'SUSPENDED') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_BUYER_PROFILE_SUSPENDED',
          title: 'Profile Suspended',
          farmerFriendlyDetail:
            'This buyer profile has been suspended by moderation and cannot be edited.',
        });
      }

      const fullName =
        dto.fullName !== undefined
          ? this.assertText(dto.fullName, 'full name', 2, 160)
          : current.full_name;
      const email =
        dto.email !== undefined
          ? this.normalizeOptionalEmail(dto.email)
          : current.email;
      const buyerType = dto.buyerType ?? current.buyer_type;
      if (!VALID_BUYER_TYPES.has(buyerType)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_BUYER_TYPE',
          title: 'Invalid Buyer Type',
          farmerFriendlyDetail: 'Please select a valid buyer type.',
        });
      }
      const businessName =
        dto.businessName !== undefined
          ? dto.businessName && dto.businessName.trim().length > 0
            ? dto.businessName.trim().slice(0, 180)
            : null
          : current.business_name;
      const gstinOrRegNumber =
        dto.gstinOrRegNumber !== undefined
          ? this.normalizeOptionalGstin(dto.gstinOrRegNumber)
          : current.gstin_or_reg_number;
      const stateCode =
        dto.stateCode !== undefined
          ? dto.stateCode?.trim().toUpperCase().slice(0, 8) || null
          : current.state_code;
      const stateName =
        dto.stateName !== undefined
          ? this.assertText(dto.stateName, 'state', 2, 120)
          : current.state_name;
      const districtName =
        dto.districtName !== undefined
          ? this.assertText(dto.districtName, 'district', 2, 120)
          : current.district_name;
      const talukaOrCity =
        dto.talukaOrCity !== undefined
          ? this.assertText(dto.talukaOrCity, 'taluka or city', 2, 120)
          : current.taluka_or_city;
      const preferredLocale =
        dto.preferredLocale !== undefined
          ? this.normalizeLocale(dto.preferredLocale)
          : current.preferred_locale;
      const preferredProduceCategories =
        dto.preferredProduceCategories !== undefined
          ? this.normalizeCategories(dto.preferredProduceCategories)
          : this.parseJsonArray(current.preferred_produce_categories);
      const preferredSourcingRegions =
        dto.preferredSourcingRegions !== undefined
          ? this.normalizeRegions(dto.preferredSourcingRegions)
          : this.parseJsonArray(current.preferred_sourcing_regions);

      const nextVerificationStatus =
        dto.buyerType && dto.buyerType !== current.buyer_type
          ? this.computeInitialVerificationStatus(buyerType)
          : current.verification_status;

      const updatedRes = await tx.query<BuyerProfileRow>(
        `UPDATE public.buyer_profiles
         SET full_name = $3,
             email = $4,
             buyer_type = $5,
             business_name = $6,
             gstin_or_reg_number = $7,
             verification_status = $8,
             state_code = $9,
             state_name = $10,
             district_name = $11,
             taluka_or_city = $12,
             preferred_locale = $13,
             preferred_produce_categories = $14::JSONB,
             preferred_sourcing_regions = $15::JSONB,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          buyerWs.buyerTenantId,
          cleanProfileId,
          fullName,
          email,
          buyerType,
          businessName,
          gstinOrRegNumber,
          nextVerificationStatus,
          stateCode,
          stateName,
          districtName,
          talukaOrCity,
          preferredLocale,
          JSON.stringify(preferredProduceCategories),
          JSON.stringify(preferredSourcingRegions),
        ]
      );

      const updated = updatedRes.rows[0];
      await this.appendAuditEvent(tx, {
        tenantId: buyerWs.buyerTenantId,
        actorUserId: buyerWs.buyerUserId,
        entityType: 'BUYER_PROFILE',
        entityId: updated.id,
        actionType: 'BUYER_PROFILE_UPDATED',
        summaryText: `Updated buyer profile ${updated.profile_code}.`,
        payload: {
          profileCode: updated.profile_code,
          buyerType: updated.buyer_type,
          stateName: updated.state_name,
          districtName: updated.district_name,
        },
      });

      return this.mapBuyerProfileRow(
        updated,
        buildFarmerFeedback('BUYER_PROFILE_UPDATED_SUCCESS', actor.locale)
      );
    });
  }

  public async setDefaultBuyerProfile(
    actor: RequestActorContext,
    profileId: string
  ): Promise<BuyerProfileResponseDto> {
    const cleanProfileId = this.assertUuid(profileId, 'buyer profile');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Account Required',
        farmerFriendlyDetail: 'You do not have a buyer profile yet.',
      });
    }

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const target = await this.resolveActiveBuyerProfile(
        tx,
        buyerWs.buyerTenantId,
        cleanProfileId
      );
      await tx.query(
        `UPDATE public.buyer_profiles
         SET is_default = (id = $2::UUID), updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND deleted_at IS NULL`,
        [buyerWs.buyerTenantId, target.id]
      );
      const reloaded = await tx.query<BuyerProfileRow>(
        `SELECT * FROM public.buyer_profiles WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [buyerWs.buyerTenantId, target.id]
      );
      return this.mapBuyerProfileRow(reloaded.rows[0]);
    });
  }

  public async deactivateBuyerProfile(
    actor: RequestActorContext,
    profileId: string,
    dto: DeactivateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const cleanProfileId = this.assertUuid(profileId, 'buyer profile');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Account Required',
        farmerFriendlyDetail: 'You do not have a buyer profile yet.',
      });
    }

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const existingRes = await tx.query<BuyerProfileRow>(
        `SELECT * FROM public.buyer_profiles
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         FOR UPDATE`,
        [buyerWs.buyerTenantId, cleanProfileId]
      );
      const current = existingRes.rows[0];
      if (!current) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_BUYER_PROFILE_NOT_FOUND',
          title: 'Buyer Profile Not Found',
          farmerFriendlyDetail: 'The requested buyer profile could not be found.',
        });
      }

      const reason = dto.reason?.trim().slice(0, 500) || null;
      const updatedRes = await tx.query<BuyerProfileRow>(
        `UPDATE public.buyer_profiles
         SET profile_status = 'DEACTIVATED',
             is_default = FALSE,
             deactivated_at = clock_timestamp(),
             deactivation_reason = $3,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [buyerWs.buyerTenantId, cleanProfileId, reason]
      );

      // Promote another active profile to default if available
      await tx.query(
        `UPDATE public.buyer_profiles
         SET is_default = TRUE, updated_at = clock_timestamp()
         WHERE id = (
           SELECT id FROM public.buyer_profiles
           WHERE tenant_id = $1::UUID
             AND profile_status = 'ACTIVE'
             AND deleted_at IS NULL
           ORDER BY created_at ASC
           LIMIT 1
         )`,
        [buyerWs.buyerTenantId]
      );

      const updated = updatedRes.rows[0];
      await this.appendAuditEvent(tx, {
        tenantId: buyerWs.buyerTenantId,
        actorUserId: buyerWs.buyerUserId,
        entityType: 'BUYER_PROFILE',
        entityId: updated.id,
        actionType: 'BUYER_PROFILE_DEACTIVATED',
        summaryText: `Deactivated buyer profile ${updated.profile_code}. History preserved.`,
        payload: {
          profileCode: updated.profile_code,
          reason,
        },
      });

      return this.mapBuyerProfileRow(
        updated,
        buildFarmerFeedback('BUYER_PROFILE_DEACTIVATED_SUCCESS', actor.locale)
      );
    });
  }

  public async moderateBuyerProfile(
    actor: RequestActorContext,
    profileId: string,
    targetBuyerTenantId: string,
    dto: ModerateBuyerOrEnquiryRequestDto
  ): Promise<{ readonly moderated: true; readonly profileId: string; readonly status: string }> {
    const phone = await this.resolvePhoneForActor(actor);
    if (!this.isModeratorPhone(phone)) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_MODERATOR_ROLE_REQUIRED',
        title: 'Moderator Access Required',
        farmerFriendlyDetail:
          'Only authorized marketplace moderators can moderate buyer accounts.',
      });
    }
    const cleanProfileId = this.assertUuid(profileId, 'buyer profile');
    const cleanTargetTenantId = this.assertUuid(
      targetBuyerTenantId,
      'buyer workspace'
    );
    const notes = this.assertText(dto.notes, 'moderation notes', 3, 500);

    return this.db.withTenantTransaction(cleanTargetTenantId, async (tx) => {
      const nextStatus: BuyerProfileStatus | null =
        dto.action === 'SUSPEND_PROFILE'
          ? 'SUSPENDED'
          : dto.action === 'CLEAR_FLAG'
            ? 'ACTIVE'
            : null;
      const nextFlag =
        dto.action === 'CLEAR_FLAG' ? null : dto.action;

      const res = await tx.query<{ id: string; profile_status: string }>(
        `UPDATE public.buyer_profiles
         SET profile_status = COALESCE($3, profile_status),
             moderation_flag = $4,
             moderated_by_user_id = $5::UUID,
             moderated_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING id, profile_status`,
        [cleanTargetTenantId, cleanProfileId, nextStatus, nextFlag, actor.userId]
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_BUYER_PROFILE_NOT_FOUND',
          title: 'Buyer Profile Not Found',
          farmerFriendlyDetail: 'The specified buyer profile was not found.',
        });
      }

      await this.appendAuditEvent(tx, {
        tenantId: cleanTargetTenantId,
        actorUserId: actor.userId,
        entityType: 'BUYER_PROFILE',
        entityId: cleanProfileId,
        actionType: `BUYER_PROFILE_MODERATED_${dto.action}`,
        summaryText: `Marketplace moderation action ${dto.action} applied to buyer profile.`,
        payload: {
          action: dto.action,
          notes,
          moderatorPhoneSuffix: phone.slice(-4),
        },
      });

      return {
        moderated: true as const,
        profileId: cleanProfileId,
        status: res.rows[0].profile_status,
      };
    });
  }

  // ==========================================================================
  // 3. BUYER MARKETPLACE HOME & EXTENDED DISCOVERY SEARCH
  // ==========================================================================
  private async getSavedListingIdSetForBuyer(
    buyerTenantId: string | null,
    buyerProfileId: string | null
  ): Promise<Set<string>> {
    if (!buyerTenantId || !buyerProfileId) {
      return new Set();
    }
    return this.db.withTenantTransaction(buyerTenantId, async (tx) => {
      const r = await tx.query<{ listing_id: string }>(
        `SELECT listing_id FROM public.buyer_saved_listings
         WHERE tenant_id = $1::UUID
           AND buyer_profile_id = $2::UUID
           AND deleted_at IS NULL`,
        [buyerTenantId, buyerProfileId]
      );
      return new Set(r.rows.map((row) => row.listing_id));
    });
  }

  public async getBuyerMarketplaceHome(
    actor: RequestActorContext,
    buyerProfileId?: string
  ): Promise<BuyerMarketplaceHomeResponseDto> {
    const overview = await this.getBuyerAccountOverview(actor);
    const activeProfile =
      (buyerProfileId
        ? overview.profiles.find(
            (p) => p.id === buyerProfileId && p.profileStatus === 'ACTIVE'
          )
        : null) ?? overview.activeProfile;

    const savedIds = await this.getSavedListingIdSetForBuyer(
      overview.buyerWorkspaceTenantId,
      activeProfile?.id ?? null
    );

    let recentEnquiriesCount = 0;
    if (overview.buyerWorkspaceTenantId && activeProfile) {
      recentEnquiriesCount = await this.db.withTenantTransaction(
        overview.buyerWorkspaceTenantId,
        async (tx) => {
          const r = await tx.query<{ cnt: string | number }>(
            `SELECT COUNT(*) AS cnt FROM public.marketplace_enquiries
             WHERE buyer_tenant_id = $1::UUID
               AND buyer_profile_id = $2::UUID
               AND deleted_at IS NULL`,
            [overview.buyerWorkspaceTenantId, activeProfile.id]
          );
          return Number(r.rows[0]?.cnt ?? 0);
        }
      );
    }

    // Fetch up to 100 published listings to compute real category counts & curated sections (ZERO fake data!)
    const allPublishedRes = await this.db.queryAsAppUser<DiscoveryV2Row>(
      `SELECT * FROM public.app_marketplace_discovery_published_listings_v2(
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, FALSE,
        $1::VARCHAR, $2::VARCHAR, 'NEWEST', 100, 0
      )`,
      [activeProfile?.stateName ?? null, activeProfile?.districtName ?? null]
    );

    const allCards = allPublishedRes.rows.map((r) =>
      this.mapDiscoveryRow(r, savedIds)
    );
    const totalPublishedListings =
      allPublishedRes.rows[0]?.total_count !== undefined
        ? Number(allPublishedRes.rows[0].total_count)
        : allCards.length;

    const categoryMap = new Map<BuyerProduceCategory, number>();
    for (const cat of ALL_PRODUCE_CATEGORIES) {
      categoryMap.set(cat, 0);
    }
    for (const card of allCards) {
      categoryMap.set(
        card.produceCategory,
        (categoryMap.get(card.produceCategory) ?? 0) + 1
      );
    }
    const categories: BuyerCategorySummaryDto[] = ALL_PRODUCE_CATEGORIES.map(
      (cat) => ({
        category: cat,
        count: categoryMap.get(cat) ?? 0,
      })
    );

    const recentlyPublished = allCards.slice(0, 8);

    const buyerDistrictLower = (activeProfile?.districtName ?? '').toLowerCase();
    const buyerStateLower = (activeProfile?.stateName ?? '').toLowerCase();
    const nearBuyerLocation =
      buyerDistrictLower || buyerStateLower
        ? allCards
            .filter(
              (c) =>
                (buyerDistrictLower &&
                  (c.pickupDistrictName ?? '').toLowerCase() ===
                    buyerDistrictLower) ||
                (buyerStateLower &&
                  (c.pickupStateName ?? '').toLowerCase() === buyerStateLower)
            )
            .slice(0, 8)
        : [];

    // Verified listings ONLY when backed by real verification records!
    const verifiedListings = allCards
      .filter((c) => c.isVerifiedListing)
      .slice(0, 8);

    return {
      activeProfile,
      totalPublishedListings,
      categories,
      recentlyPublished,
      nearBuyerLocation,
      verifiedListings,
      savedListingsCount: savedIds.size,
      recentEnquiriesCount,
      unreadNotificationCount: overview.unreadNotificationCount,
    };
  }

  public async searchBuyerDiscoveryListings(
    actor: RequestActorContext,
    query: BuyerDiscoveryQueryDto = {}
  ): Promise<BuyerDiscoveryResponseDto> {
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 24) || 24));
    const offset = Math.max(0, Number(query.offset ?? 0) || 0);
    const sortBy: BuyerDiscoverySortBy =
      query.sortBy && VALID_SORT_BY.has(query.sortBy)
        ? query.sortBy
        : 'NEWEST';

    if (
      query.availableOnDate &&
      query.availableOnDate.trim().length > 0 &&
      !ISO_DATE_REGEX.test(query.availableOnDate.trim())
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_FILTER',
        title: 'Invalid Date Filter',
        farmerFriendlyDetail: 'Please choose a valid availability date (YYYY-MM-DD).',
      });
    }

    const overview = await this.getBuyerAccountOverview(actor);
    const activeProfile =
      (query.buyerProfileId
        ? overview.profiles.find(
            (p) => p.id === query.buyerProfileId && p.profileStatus === 'ACTIVE'
          )
        : null) ?? overview.activeProfile;
    const savedIds = await this.getSavedListingIdSetForBuyer(
      overview.buyerWorkspaceTenantId,
      activeProfile?.id ?? null
    );

    const minAvailMilli =
      query.minAvailableKg !== undefined &&
      Number.isFinite(query.minAvailableKg) &&
      query.minAvailableKg > 0
        ? Math.round(query.minAvailableKg * 1_000_000)
        : null;
    const maxMinOrderMilli =
      query.maxMinOrderKg !== undefined &&
      Number.isFinite(query.maxMinOrderKg) &&
      query.maxMinOrderKg > 0
        ? Math.round(query.maxMinOrderKg * 1_000_000)
        : null;
    const minPriceInr =
      query.minPriceInr !== undefined && Number.isFinite(query.minPriceInr)
        ? query.minPriceInr
        : null;
    const maxPriceInr =
      query.maxPriceInr !== undefined && Number.isFinite(query.maxPriceInr)
        ? query.maxPriceInr
        : null;
    const publishedSince =
      query.publishedSinceDays !== undefined &&
      Number.isFinite(query.publishedSinceDays) &&
      query.publishedSinceDays > 0
        ? new Date(
            Date.now() - query.publishedSinceDays * 24 * 60 * 60 * 1000
          ).toISOString()
        : null;

    const res = await this.db.queryAsAppUser<DiscoveryV2Row>(
      `SELECT * FROM public.app_marketplace_discovery_published_listings_v2(
        $1::VARCHAR, $2::VARCHAR, $3::VARCHAR, $4::VARCHAR, $5::VARCHAR,
        $6::VARCHAR, $7::VARCHAR, $8::VARCHAR, $9::VARCHAR, $10::VARCHAR,
        $11::BIGINT, $12::BIGINT, $13::NUMERIC, $14::NUMERIC, $15::VARCHAR,
        $16::DATE, $17::TIMESTAMPTZ, $18::BOOLEAN,
        $19::VARCHAR, $20::VARCHAR, $21::VARCHAR, $22::INTEGER, $23::INTEGER
      )`,
      [
        query.search?.trim() || null,
        query.cropName?.trim() || null,
        query.variety?.trim() || null,
        query.category && VALID_PRODUCE_CATEGORIES.has(query.category)
          ? query.category
          : null,
        query.qualityGrade || null,
        query.state?.trim() || null,
        query.district?.trim() || null,
        query.taluka?.trim() || null,
        query.location?.trim() || null,
        query.unit && VALID_UNITS.has(query.unit) ? query.unit : null,
        minAvailMilli,
        maxMinOrderMilli,
        minPriceInr,
        maxPriceInr,
        query.priceUnit && VALID_PRICE_UNITS.has(query.priceUnit)
          ? query.priceUnit
          : null,
        query.availableOnDate?.trim() || null,
        publishedSince,
        Boolean(query.verifiedOnly),
        activeProfile?.stateName ?? null,
        activeProfile?.districtName ?? null,
        sortBy,
        limit,
        offset,
      ]
    );

    const baseItems = res.rows.map((r) => this.mapDiscoveryRow(r, savedIds));
    const claimMap = await this.fetchOrganicClaimsMap(
      baseItems.map((i) => i.id)
    );
    const items = baseItems.map((item) => ({
      ...item,
      ...(claimMap.get(item.id) ?? {
        organicClaimLabel: 'CONVENTIONAL' as const,
        verifiedCertificateNumber: null,
        verifiedCertificationScheme: null,
        verifiedCertificationAuthority: null,
        verifiedCertificateValidUntil: null,
        organicClaimNote: null,
      }),
    }));
    const totalCount =
      res.rows[0]?.total_count !== undefined
        ? Number(res.rows[0].total_count)
        : 0;

    return {
      items,
      totalCount,
      totalReturned: items.length,
      limit,
      offset,
      hasMore: offset + items.length < totalCount,
      appliedSortBy: sortBy,
    };
  }

  private async fetchOrganicClaimsMap(
    listingIds: readonly string[]
  ): Promise<
    Map<
      string,
      {
        readonly organicClaimLabel:
          | 'CONVENTIONAL'
          | 'ORGANIC_PRACTICES_DECLARED'
          | 'IN_CONVERSION'
          | 'PGS_CERTIFIED'
          | 'NPOP_CERTIFIED';
        readonly verifiedCertificateNumber: string | null;
        readonly verifiedCertificationScheme: 'PGS_INDIA' | 'NPOP' | null;
        readonly verifiedCertificationAuthority: string | null;
        readonly verifiedCertificateValidUntil: string | null;
        readonly organicClaimNote: string | null;
      }
    >
  > {
    const out = new Map<
      string,
      {
        readonly organicClaimLabel:
          | 'CONVENTIONAL'
          | 'ORGANIC_PRACTICES_DECLARED'
          | 'IN_CONVERSION'
          | 'PGS_CERTIFIED'
          | 'NPOP_CERTIFIED';
        readonly verifiedCertificateNumber: string | null;
        readonly verifiedCertificationScheme: 'PGS_INDIA' | 'NPOP' | null;
        readonly verifiedCertificationAuthority: string | null;
        readonly verifiedCertificateValidUntil: string | null;
        readonly organicClaimNote: string | null;
      }
    >();
    if (listingIds.length === 0) return out;
    try {
      const claimRes = await this.db.queryAsAppUser<{
        listing_id: string;
        organic_claim_label: string;
        verified_certificate_number: string | null;
        verified_certification_scheme: string | null;
        verified_certification_authority: string | null;
        verified_certificate_valid_until: string | Date | null;
        organic_claim_note: string | null;
      }>(
        `SELECT * FROM public.app_gc14_get_listing_organic_claims($1::UUID[])`,
        [listingIds]
      );
      for (const c of claimRes.rows) {
        const label = c.organic_claim_label as
          | 'CONVENTIONAL'
          | 'ORGANIC_PRACTICES_DECLARED'
          | 'IN_CONVERSION'
          | 'PGS_CERTIFIED'
          | 'NPOP_CERTIFIED';
        const isStillCertified =
          label === 'PGS_CERTIFIED' || label === 'NPOP_CERTIFIED';
        out.set(c.listing_id, {
          organicClaimLabel: label,
          verifiedCertificateNumber: isStillCertified
            ? c.verified_certificate_number
            : null,
          verifiedCertificationScheme: isStillCertified
            ? (c.verified_certification_scheme as 'PGS_INDIA' | 'NPOP' | null)
            : null,
          verifiedCertificationAuthority: isStillCertified
            ? c.verified_certification_authority
            : null,
          verifiedCertificateValidUntil:
            isStillCertified && c.verified_certificate_valid_until
              ? this.toIsoDateString(c.verified_certificate_valid_until)
              : null,
          organicClaimNote: c.organic_claim_note,
        });
      }
    } catch {
      // Graceful fallback if function unavailable in minimal unit test harness
    }
    return out;
  }

  // ==========================================================================
  // 4. BUYER LISTING DETAIL & SHORT-LIVED AUTHENTICATED MEDIA ACCESS
  // ==========================================================================
  public async getBuyerListingDetail(
    actor: RequestActorContext,
    listingId: string,
    buyerProfileId?: string
  ): Promise<BuyerListingDetailResponseDto> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const detailRes = await this.db.queryAsAppUser<DiscoveryV2Row>(
      `SELECT * FROM public.app_marketplace_discovery_listing_detail($1::UUID)`,
      [cleanListingId]
    );
    const row = detailRes.rows[0];
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PUBLISHED_LISTING_NOT_FOUND',
        title: 'Listing Not Available',
        farmerFriendlyDetail:
          'This produce listing is no longer published or could not be found.',
      });
    }

    const mediaRes = await this.db.queryAsAppUser<{
      id: string;
      listing_id: string;
      file_name: string;
      mime_type: string;
      size_bytes: number;
      caption: string | null;
      display_order: number;
      is_primary: boolean;
      created_at: string | Date;
    }>(
      `SELECT * FROM public.app_marketplace_discovery_listing_media($1::UUID)`,
      [cleanListingId]
    );

    const overview = await this.getBuyerAccountOverview(actor);
    const activeProfile =
      (buyerProfileId
        ? overview.profiles.find(
            (p) => p.id === buyerProfileId && p.profileStatus === 'ACTIVE'
          )
        : null) ?? overview.activeProfile;
    const savedIds = await this.getSavedListingIdSetForBuyer(
      overview.buyerWorkspaceTenantId,
      activeProfile?.id ?? null
    );

    const media: BuyerListingMediaPublicDto[] = mediaRes.rows.map((m) => ({
      id: m.id,
      listingId: m.listing_id,
      fileName: m.file_name,
      mimeType: m.mime_type,
      mediaKind: m.mime_type.toLowerCase().startsWith('video/')
        ? 'VIDEO'
        : 'IMAGE',
      sizeBytes: Number(m.size_bytes),
      caption: m.caption,
      displayOrder: Number(m.display_order ?? 0),
      isPrimary: Boolean(m.is_primary),
      createdAt: this.toIsoTimestamp(m.created_at) ?? new Date().toISOString(),
      contentUrl: `/api/v1/buyer/marketplace/listings/${m.listing_id}/media/${m.id}/content`,
      streamUrl: `/api/v1/buyer/marketplace/listings/${m.listing_id}/media/${m.id}/stream`,
      playbackTokenUrl: `/api/v1/buyer/marketplace/listings/${m.listing_id}/media/${m.id}/playback-token`,
    }));

    const baseCard = this.mapDiscoveryRow(
      {
        ...row,
        primary_media_id: media[0]?.id ?? null,
        primary_media_mime_type: media[0]?.mimeType ?? null,
      },
      savedIds
    );
    const claimMap = await this.fetchOrganicClaimsMap([baseCard.id]);
    const organicClaim = claimMap.get(baseCard.id);

    return {
      ...baseCard,
      ...(organicClaim ?? {
        organicClaimLabel: 'CONVENTIONAL' as const,
        verifiedCertificateNumber: null,
        verifiedCertificationScheme: null,
        verifiedCertificationAuthority: null,
        verifiedCertificateValidUntil: null,
        organicClaimNote: null,
      }),
      cropSeason: row.crop_season ?? 'SEASONAL',
      lotStorageType: row.lot_storage_type ?? null,
      media,
    };
  }

  public async mintBuyerListingMediaPlaybackToken(
    actor: RequestActorContext,
    listingId: string,
    mediaId: string
  ): Promise<BuyerMediaPlaybackTokenResponseDto> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const cleanMediaId = this.assertUuid(mediaId, 'listing media');

    const lookup = await this.db.queryAsAppUser<{ farmer_tenant_id: string }>(
      `SELECT farmer_tenant_id
       FROM public.app_marketplace_discovery_media_binary_lookup($1::UUID, $2::UUID)`,
      [cleanListingId, cleanMediaId]
    );
    if (!lookup.rows[0]) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PUBLISHED_MEDIA_NOT_FOUND',
        title: 'Media Not Available',
        farmerFriendlyDetail:
          'This produce photo or video is only available while the listing is published.',
      });
    }

    const exp = Date.now() + BUYER_MEDIA_PLAYBACK_TOKEN_TTL_SECONDS * 1000;
    const payload = Buffer.from(
      JSON.stringify({
        s: 'BUYER_DISCOVERY',
        t: actor.tenantId,
        u: actor.userId,
        l: cleanListingId,
        m: cleanMediaId,
        exp,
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
      streamUrl: `/api/v1/buyer/marketplace/listings/${cleanListingId}/media/${cleanMediaId}/stream?pt=${encodeURIComponent(playbackToken)}`,
      contentUrl: `/api/v1/buyer/marketplace/listings/${cleanListingId}/media/${cleanMediaId}/content?pt=${encodeURIComponent(playbackToken)}`,
      expiresAtIso: new Date(exp).toISOString(),
      expiresInSeconds: BUYER_MEDIA_PLAYBACK_TOKEN_TTL_SECONDS,
    };
  }

  public verifyBuyerListingMediaPlaybackToken(
    playbackToken: string,
    expectedListingId: string,
    expectedMediaId: string
  ): RequestActorContext {
    const clean = (playbackToken ?? '').trim();
    const dotIdx = clean.indexOf('.');
    if (dotIdx <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Invalid Media Link',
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
        title: 'Invalid Media Link',
        farmerFriendlyDetail: 'This media playback link could not be verified.',
      });
    }

    let decoded: {
      s: string;
      t: string;
      u: string;
      l: string;
      m: string;
      exp: number;
    };
    try {
      decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8')
      ) as typeof decoded;
    } catch {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_MEDIA_PLAYBACK_TOKEN_INVALID',
        title: 'Invalid Media Link',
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
    if (
      decoded.s !== 'BUYER_DISCOVERY' ||
      decoded.l !== expectedListingId ||
      decoded.m !== expectedMediaId
    ) {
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

  public async getBuyerListingMediaBinary(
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

    const res = await this.db.queryAsAppUser<{
      farmer_tenant_id: string;
      storage_object_key: string;
      scoped_object_key: string;
      sha256_checksum: string;
      mime_type: string;
      file_name: string;
    }>(
      `SELECT * FROM public.app_marketplace_discovery_media_binary_lookup($1::UUID, $2::UUID)`,
      [cleanListingId, cleanMediaId]
    );
    const meta = res.rows[0];
    if (!meta) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PUBLISHED_MEDIA_NOT_FOUND',
        title: 'Media Not Available',
        farmerFriendlyDetail:
          'This photo or video is unavailable because the listing is no longer published.',
      });
    }

    const storage = this.integrations.getPort('FILE_OBJECT_STORAGE');
    try {
      const obj = await storage.getObject({
        tenantId: meta.farmer_tenant_id,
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
            tenantId: meta.farmer_tenant_id,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey: meta.storage_object_key,
            content: recovered,
            mimeType: meta.mime_type,
            expectedSha256: meta.sha256_checksum.trim(),
            idempotencyKey: `buyer-mkt-recover-${cleanMediaId}`,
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
        farmerFriendlyDetail: 'Could not retrieve the produce photo or video.',
      });
    }
  }

  // ==========================================================================
  // 5. SAVED LISTINGS / FAVOURITES
  // ==========================================================================
  public async saveListingForBuyer(
    actor: RequestActorContext,
    dto: SaveBuyerListingRequestDto
  ): Promise<{
    readonly saved: true;
    readonly alreadySaved: boolean;
    readonly listingId: string;
    readonly buyerProfileId: string;
    readonly feedback: BuyerProfileResponseDto['feedback'];
  }> {
    const cleanListingId = this.assertUuid(dto.listingId, 'produce listing');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Profile Required',
        farmerFriendlyDetail:
          'Please register a buyer profile first to save favourite listings.',
      });
    }

    // Confirm listing is strictly PUBLISHED
    const listingRes = await this.db.queryAsAppUser<{
      id: string;
      public_display_id: string;
      display_title: string;
      crop_name: string;
    }>(
      `SELECT id, public_display_id, display_title, crop_name
       FROM public.app_marketplace_discovery_listing_detail($1::UUID)`,
      [cleanListingId]
    );
    const listing = listingRes.rows[0];
    if (!listing) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PUBLISHED_LISTING_NOT_FOUND',
        title: 'Listing Not Available',
        farmerFriendlyDetail: 'Only published produce listings can be saved.',
      });
    }

    const notes = dto.notes?.trim().slice(0, 255) || null;

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const profile = await this.resolveActiveBuyerProfile(
        tx,
        buyerWs.buyerTenantId,
        dto.buyerProfileId
      );

      const existing = await tx.query<{ id: string }>(
        `SELECT id FROM public.buyer_saved_listings
         WHERE tenant_id = $1::UUID
           AND buyer_profile_id = $2::UUID
           AND listing_id = $3::UUID
           AND deleted_at IS NULL`,
        [buyerWs.buyerTenantId, profile.id, cleanListingId]
      );

      if (existing.rows[0]) {
        return {
          saved: true as const,
          alreadySaved: true,
          listingId: cleanListingId,
          buyerProfileId: profile.id,
          feedback: buildFarmerFeedback('BUYER_LISTING_SAVED_SUCCESS', actor.locale),
        };
      }

      const savedId = generateUuidV7();
      await tx.query(
        `INSERT INTO public.buyer_saved_listings (
          id, tenant_id, buyer_profile_id, buyer_user_id,
          listing_id, listing_public_display_id,
          saved_snapshot_title, saved_snapshot_crop, notes
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID,
          $5::UUID, $6, $7, $8, $9
        )`,
        [
          savedId,
          buyerWs.buyerTenantId,
          profile.id,
          buyerWs.buyerUserId,
          cleanListingId,
          listing.public_display_id,
          listing.display_title,
          listing.crop_name,
          notes,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: buyerWs.buyerTenantId,
        actorUserId: buyerWs.buyerUserId,
        entityType: 'BUYER_SAVED_LISTING',
        entityId: savedId,
        actionType: 'BUYER_LISTING_SAVED',
        summaryText: `Buyer profile ${profile.profile_code} saved listing ${listing.public_display_id}.`,
        payload: {
          buyerProfileId: profile.id,
          listingId: cleanListingId,
          listingPublicDisplayId: listing.public_display_id,
        },
      });

      return {
        saved: true as const,
        alreadySaved: false,
        listingId: cleanListingId,
        buyerProfileId: profile.id,
        feedback: buildFarmerFeedback('BUYER_LISTING_SAVED_SUCCESS', actor.locale),
      };
    });
  }

  public async removeSavedListingForBuyer(
    actor: RequestActorContext,
    listingId: string,
    buyerProfileId?: string
  ): Promise<{
    readonly removed: true;
    readonly listingId: string;
    readonly feedback: BuyerProfileResponseDto['feedback'];
  }> {
    const cleanListingId = this.assertUuid(listingId, 'produce listing');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Profile Required',
        farmerFriendlyDetail: 'You do not have a buyer profile yet.',
      });
    }

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const profile = await this.resolveActiveBuyerProfile(
        tx,
        buyerWs.buyerTenantId,
        buyerProfileId
      );
      await tx.query(
        `UPDATE public.buyer_saved_listings
         SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID
           AND buyer_profile_id = $2::UUID
           AND listing_id = $3::UUID
           AND deleted_at IS NULL`,
        [buyerWs.buyerTenantId, profile.id, cleanListingId]
      );

      return {
        removed: true as const,
        listingId: cleanListingId,
        feedback: buildFarmerFeedback(
          'BUYER_LISTING_REMOVED_SAVED_SUCCESS',
          actor.locale
        ),
      };
    });
  }

  public async listSavedListingsForBuyer(
    actor: RequestActorContext,
    buyerProfileId?: string
  ): Promise<{ readonly items: readonly BuyerSavedListingItemDto[] }> {
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      return { items: [] };
    }

    const savedRows = await this.db.withTenantTransaction(
      buyerWs.buyerTenantId,
      async (tx) => {
        const profile = await this.resolveActiveBuyerProfile(
          tx,
          buyerWs.buyerTenantId,
          buyerProfileId
        );
        const r = await tx.query<{
          id: string;
          buyer_profile_id: string;
          listing_id: string;
          listing_public_display_id: string;
          saved_snapshot_title: string;
          saved_snapshot_crop: string;
          notes: string | null;
          created_at: string | Date;
        }>(
          `SELECT id, buyer_profile_id, listing_id, listing_public_display_id,
                  saved_snapshot_title, saved_snapshot_crop, notes, created_at
           FROM public.buyer_saved_listings
           WHERE tenant_id = $1::UUID
             AND buyer_profile_id = $2::UUID
             AND deleted_at IS NULL
           ORDER BY created_at DESC`,
          [buyerWs.buyerTenantId, profile.id]
        );
        return r.rows;
      }
    );

    if (savedRows.length === 0) {
      return { items: [] };
    }

    const listingIds = savedRows.map((s) => s.listing_id);
    const statusRes = await this.db.queryAsAppUser<{
      listing_id: string;
      public_display_id: string;
      listing_status: string;
      deleted_at: string | Date | null;
      display_title: string;
      crop_name: string;
      quality_grade: ProduceQualityGrade;
      expected_price_inr: string | number;
      price_unit: MarketplacePriceUnit;
      pricing_mode: MarketplacePricingMode;
      available_quantity: string | number;
      unit: MarketplaceQuantityUnit;
      pickup_location_label: string;
      pickup_district_name: string | null;
      pickup_state_name: string | null;
      primary_media_id: string | null;
      primary_media_mime_type: string | null;
    }>(
      `SELECT * FROM public.app_buyer_saved_listing_statuses($1::UUID[])`,
      [listingIds]
    );

    const statusById = new Map(statusRes.rows.map((r) => [r.listing_id, r]));

    const items: BuyerSavedListingItemDto[] = savedRows.map((saved) => {
      const live = statusById.get(saved.listing_id);
      let availabilityStatus: SavedListingAvailabilityStatus = 'UNAVAILABLE_REMOVED';
      if (live && !live.deleted_at) {
        if (live.listing_status === 'PUBLISHED') {
          availabilityStatus = 'AVAILABLE';
        } else if (live.listing_status === 'SOLD_OUT') {
          availabilityStatus = 'UNAVAILABLE_SOLD_OUT';
        } else if (live.listing_status === 'PAUSED') {
          availabilityStatus = 'UNAVAILABLE_PAUSED';
        } else if (live.listing_status === 'WITHDRAWN') {
          availabilityStatus = 'UNAVAILABLE_WITHDRAWN';
        } else {
          availabilityStatus = 'UNAVAILABLE_REMOVED';
        }
      }
      const isAvailable = availabilityStatus === 'AVAILABLE';
      const primaryMediaId = isAvailable ? (live?.primary_media_id ?? null) : null;

      return {
        savedId: saved.id,
        buyerProfileId: saved.buyer_profile_id,
        listingId: saved.listing_id,
        listingPublicDisplayId:
          live?.public_display_id ?? saved.listing_public_display_id,
        displayTitle: live?.display_title ?? saved.saved_snapshot_title,
        cropName: live?.crop_name ?? saved.saved_snapshot_crop,
        qualityGrade: live?.quality_grade ?? null,
        expectedPriceInr:
          live?.expected_price_inr !== undefined && live?.expected_price_inr !== null
            ? Number(live.expected_price_inr)
            : null,
        priceUnit: live?.price_unit ?? null,
        pricingMode: live?.pricing_mode ?? null,
        availableQuantity:
          live?.available_quantity !== undefined && live?.available_quantity !== null
            ? Number(live.available_quantity)
            : null,
        unit: live?.unit ?? null,
        pickupLocationLabel: live?.pickup_location_label ?? null,
        pickupDistrictName: live?.pickup_district_name ?? null,
        pickupStateName: live?.pickup_state_name ?? null,
        primaryMediaId,
        primaryMediaContentUrl: primaryMediaId
          ? `/api/v1/buyer/marketplace/listings/${saved.listing_id}/media/${primaryMediaId}/content`
          : null,
        availabilityStatus,
        isAvailable,
        notes: saved.notes,
        savedAt: this.toIsoTimestamp(saved.created_at) ?? new Date().toISOString(),
      };
    });

    return { items };
  }

  // ==========================================================================
  // 6. BUYER-TO-FARMER ENQUIRY WORKFLOW & FARMER INCOMING ENQUIRIES
  // ==========================================================================
  private async emitCrossPartyNotification(params: {
    readonly recipientTenantId: string;
    readonly recipientUserId: string;
    readonly recipientRole: 'BUYER' | 'FARMER' | 'MODERATOR';
    readonly notificationType: InAppNotificationType;
    readonly entityType: string;
    readonly entityId: string;
    readonly titleKey: string;
    readonly bodyKey: string;
    readonly localizedTitle: MultilingualMessage;
    readonly localizedBody: MultilingualMessage;
    readonly previewText: string;
    readonly recipientLocale?: SupportedFarmerLocale;
  }): Promise<void> {
    const notificationId = generateUuidV7();
    const channelStatus: Record<string, unknown> = {
      inApp: 'PERSISTED',
    };

    // Reuse existing notification integration adapter non-fatally (zero paid subscriptions, PII-free preview)
    try {
      const smsPort = this.integrations.getPort('SMS_NOTIFICATION');
      const pushRes = await smsPort.sendPushNotification({
        tenantId: params.recipientTenantId,
        deviceToken: `user:${params.recipientUserId}`,
        notificationId,
        title: params.localizedTitle[params.recipientLocale ?? 'en'],
        body: params.previewText,
        locale: params.recipientLocale ?? 'en',
        dataPayload: {
          notificationType: params.notificationType,
          entityType: params.entityType,
          entityId: params.entityId,
        },
      });
      channelStatus.pushAdapter = pushRes.deliveryStatus ?? 'DISPATCHED';
    } catch {
      channelStatus.pushAdapter = 'DEFERRED_IN_APP_ONLY';
    }

    await this.db.queryAsAppUser(
      `SELECT public.app_insert_in_app_notification(
        $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::VARCHAR,
        $6::VARCHAR, $7::UUID, $8::VARCHAR, $9::VARCHAR,
        $10::JSONB, $11::JSONB, $12::VARCHAR, $13::JSONB
      )`,
      [
        notificationId,
        params.recipientTenantId,
        params.recipientUserId,
        params.recipientRole,
        params.notificationType,
        params.entityType,
        params.entityId,
        params.titleKey,
        params.bodyKey,
        JSON.stringify(params.localizedTitle),
        JSON.stringify(params.localizedBody),
        params.previewText.slice(0, 255),
        JSON.stringify(channelStatus),
      ]
    );
  }

  private async hydrateEnquiryDetail(
    tx: TenantTransactionClient,
    enquiry: EnquiryRow,
    requestingTenantId: string,
    feedback?: MarketplaceEnquiryDetailDto['feedback']
  ): Promise<MarketplaceEnquiryDetailDto> {
    const counterpartyRes = await tx.query<{
      buyer_public_display_id: string;
      buyer_full_name: string;
      buyer_type: BuyerType;
      buyer_business_name: string | null;
      buyer_verification_status: BuyerVerificationStatus;
      buyer_state_name: string;
      buyer_district_name: string;
      buyer_taluka_or_city: string;
      buyer_phone_e164: string | null;
      buyer_email: string | null;
      farmer_display_name: string;
      farm_display_alias: string;
      farm_public_display_id: string;
      pickup_location_label: string;
      farmer_phone_e164: string | null;
    }>(
      `SELECT * FROM public.app_enquiry_get_counterparty_summary($1::UUID, $2::UUID)`,
      [enquiry.id, requestingTenantId]
    );
    const cp = counterpartyRes.rows[0];

    const responsesRes = await tx.query<{
      id: string;
      enquiry_id: string;
      responder_role: 'FARMER' | 'BUYER' | 'MODERATOR';
      responder_display_name: string;
      response_type: EnquiryResponseType;
      quoted_price_inr: string | number | null;
      quoted_price_unit: MarketplacePriceUnit | null;
      available_quantity_note: string | null;
      message: string;
      share_contact_consent: boolean;
      created_at: string | Date;
    }>(
      `SELECT id, enquiry_id, responder_role, responder_display_name, response_type,
              quoted_price_inr, quoted_price_unit, available_quantity_note,
              message, share_contact_consent, created_at
       FROM public.marketplace_enquiry_responses
       WHERE enquiry_id = $1::UUID
       ORDER BY created_at ASC`,
      [enquiry.id]
    );

    const responses: MarketplaceEnquiryResponseItemDto[] = responsesRes.rows.map(
      (r) => ({
        id: r.id,
        enquiryId: r.enquiry_id,
        responderRole: r.responder_role,
        responderDisplayName: r.responder_display_name,
        responseType: r.response_type,
        quotedPriceInr:
          r.quoted_price_inr !== null && r.quoted_price_inr !== undefined
            ? Number(r.quoted_price_inr)
            : null,
        quotedPriceUnit: r.quoted_price_unit,
        availableQuantityNote: r.available_quantity_note,
        message: r.message,
        shareContactConsent: Boolean(r.share_contact_consent),
        createdAt: this.toIsoTimestamp(r.created_at) ?? new Date().toISOString(),
      })
    );

    const buyerContactShared = Boolean(enquiry.buyer_contact_consent_granted);
    const farmerContactShared = Boolean(enquiry.farmer_contact_consent_granted);

    // Strictly hide counterparty direct phone/email unless explicit consent granted!
    const isFarmerViewing = requestingTenantId === enquiry.farmer_tenant_id;
    const isBuyerViewing = requestingTenantId === enquiry.buyer_tenant_id;

    return {
      id: enquiry.id,
      enquiryCode: enquiry.enquiry_code,
      publicDisplayId: enquiry.public_display_id,
      clientEnquiryId: enquiry.client_enquiry_id,
      listingId: enquiry.listing_id,
      listingPublicDisplayId: enquiry.listing_public_display_id,
      listingTitle: enquiry.listing_title_snapshot,
      cropName: enquiry.crop_name_snapshot,
      buyerProfileId: enquiry.buyer_profile_id,
      requestedQuantity: Number(enquiry.requested_quantity),
      unit: enquiry.unit,
      unitDimension: enquiry.unit_dimension,
      normalizedBaseMilli: Number(enquiry.normalized_base_milli),
      expectedPriceInr:
        enquiry.expected_price_inr !== null &&
        enquiry.expected_price_inr !== undefined
          ? Number(enquiry.expected_price_inr)
          : null,
      priceUnit: enquiry.price_unit,
      requestQuotationOnly: Boolean(enquiry.request_quotation_only),
      buyerMessage: enquiry.buyer_message,
      preferredContactMethod: enquiry.preferred_contact_method,
      buyerContactConsentGranted: buyerContactShared,
      farmerContactConsentGranted: farmerContactShared,
      enquiryStatus: enquiry.enquiry_status,
      viewedAt: this.toIsoTimestamp(enquiry.viewed_at),
      respondedAt: this.toIsoTimestamp(enquiry.responded_at),
      declinedAt: this.toIsoTimestamp(enquiry.declined_at),
      cancelledAt: this.toIsoTimestamp(enquiry.cancelled_at),
      statusReason: enquiry.status_reason,
      moderationFlag: enquiry.moderation_flag,
      createdAt:
        this.toIsoTimestamp(enquiry.created_at) ?? new Date().toISOString(),
      updatedAt:
        this.toIsoTimestamp(enquiry.updated_at) ?? new Date().toISOString(),
      version: Number(enquiry.version ?? 1),
      counterparty: {
        buyerPublicDisplayId: cp?.buyer_public_display_id ?? 'BYR',
        buyerFullName: cp?.buyer_full_name ?? 'Buyer',
        buyerType: cp?.buyer_type ?? 'INDIVIDUAL',
        buyerBusinessName: cp?.buyer_business_name ?? null,
        buyerVerificationStatus: cp?.buyer_verification_status ?? 'UNVERIFIED',
        buyerLocationLabel: cp
          ? [cp.buyer_taluka_or_city, cp.buyer_district_name, cp.buyer_state_name]
              .filter(Boolean)
              .join(', ')
          : '',
        buyerContactShared,
        buyerPhoneE164:
          isBuyerViewing || buyerContactShared
            ? (cp?.buyer_phone_e164 ?? null)
            : null,
        buyerEmail:
          isBuyerViewing || buyerContactShared
            ? (cp?.buyer_email ?? null)
            : null,
        farmerDisplayName: cp?.farmer_display_name ?? 'Farmer',
        farmDisplayAlias: cp?.farm_display_alias ?? 'Farm',
        farmPublicDisplayId: cp?.farm_public_display_id ?? '',
        pickupLocationLabel: cp?.pickup_location_label ?? '',
        farmerContactShared,
        farmerPhoneE164:
          isFarmerViewing || farmerContactShared
            ? (cp?.farmer_phone_e164 ?? null)
            : null,
      },
      responses,
      ...(feedback ? { feedback } : {}),
    };
  }

  public async submitBuyerEnquiry(
    actor: RequestActorContext,
    dto: SubmitEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const cleanListingId = this.assertUuid(dto.listingId, 'produce listing');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Profile Required',
        farmerFriendlyDetail:
          'Please create an active KrishiSetu buyer profile before sending enquiries.',
      });
    }

    const qtyNorm = this.normalizeQuantity(dto.requestedQuantity, dto.unit);
    const buyerMessage = this.assertText(dto.buyerMessage, 'enquiry message', 5, 1500);
    const preferredContactMethod: EnquiryPreferredContactMethod =
      dto.preferredContactMethod ?? 'PLATFORM_INQUIRY_ONLY';
    if (!VALID_ENQUIRY_CONTACT_METHODS.has(preferredContactMethod)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CONTACT_METHOD',
        title: 'Invalid Contact Method',
        farmerFriendlyDetail: 'Please choose a valid preferred contact method.',
      });
    }

    const requestQuotationOnly = Boolean(dto.requestQuotationOnly);
    let expectedPriceInr: number | null = null;
    let priceUnit: MarketplacePriceUnit | null = null;
    if (
      !requestQuotationOnly &&
      dto.expectedPriceInr !== undefined &&
      dto.expectedPriceInr !== null
    ) {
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
            'Please enter a valid expected price in ₹ or choose Request Quotation.',
        });
      }
      expectedPriceInr = Math.round(dto.expectedPriceInr * 100) / 100;
      if (dto.priceUnit && VALID_PRICE_UNITS.has(dto.priceUnit)) {
        priceUnit = dto.priceUnit;
      }
    }

    // Resolve listing via controlled SECURITY DEFINER function
    const listingRes = await this.db.queryAsAppUser<{
      listing_id: string;
      farmer_tenant_id: string;
      farmer_farm_id: string;
      produce_lot_id: string;
      primary_farmer_user_id: string;
      farmer_display_name: string;
      listing_public_display_id: string;
      display_title: string;
      crop_name: string;
      unit: MarketplaceQuantityUnit;
      unit_dimension: MarketplaceUnitDimension;
      normalized_base_milli: string | number;
      minimum_order_normalized_base_milli: string | number | null;
      expected_price_inr: string | number;
      price_unit: MarketplacePriceUnit;
      contact_preference: MarketplaceContactPreference;
      listing_status: string;
      deleted_at: string | Date | null;
    }>(
      `SELECT * FROM public.app_marketplace_resolve_listing_for_enquiry($1::UUID)`,
      [cleanListingId]
    );

    const listing = listingRes.rows[0];
    if (
      !listing ||
      listing.deleted_at !== null ||
      listing.listing_status !== 'PUBLISHED'
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_LISTING_NOT_PUBLISHED_FOR_ENQUIRY',
        title: 'Listing Not Open for Enquiries',
        farmerFriendlyDetail:
          'Enquiries can only be submitted on active, published produce listings.',
      });
    }

    if (listing.unit_dimension !== qtyNorm.unitDimension) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_ENQUIRY_UNIT_MISMATCH',
        title: 'Incompatible Quantity Unit',
        farmerFriendlyDetail: `This listing is measured in ${listing.unit}. Please choose a compatible unit.`,
      });
    }

    const listingAvailMilli = Number(listing.normalized_base_milli);
    if (qtyNorm.normalizedBaseMilli > listingAvailMilli) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_ENQUIRY_EXCEEDS_AVAILABLE',
        title: 'Requested Quantity Exceeds Listing Quantity',
        farmerFriendlyDetail:
          'Requested quantity cannot exceed the currently listed available quantity.',
      });
    }

    if (
      listing.minimum_order_normalized_base_milli !== null &&
      listing.minimum_order_normalized_base_milli !== undefined &&
      qtyNorm.normalizedBaseMilli < Number(listing.minimum_order_normalized_base_milli)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_ENQUIRY_BELOW_MIN_ORDER',
        title: 'Below Minimum Order Quantity',
        farmerFriendlyDetail:
          'Requested quantity is below the minimum order quantity specified by the farmer.',
      });
    }

    const resolvedPriceUnit: MarketplacePriceUnit | null =
      expectedPriceInr !== null ? (priceUnit ?? listing.price_unit) : null;
    const shareBuyerContactConsent = Boolean(dto.shareBuyerContactConsent);
    const clientEnquiryId =
      dto.clientEnquiryId?.trim() || `enq-${generateUuidV7()}`;

    let createdFresh = false;
    let enquiryRecord!: EnquiryRow;
    let buyerProfileRow!: BuyerProfileRow;

    const detail = await this.db.withTenantTransaction(
      buyerWs.buyerTenantId,
      async (tx) => {
        buyerProfileRow = await this.resolveActiveBuyerProfile(
          tx,
          buyerWs.buyerTenantId,
          dto.buyerProfileId
        );

        // Idempotency check (clientEnquiryId)
        const existingByClient = await tx.query<EnquiryRow>(
          `SELECT * FROM public.marketplace_enquiries
           WHERE buyer_tenant_id = $1::UUID
             AND buyer_profile_id = $2::UUID
             AND client_enquiry_id = $3
             AND deleted_at IS NULL`,
          [buyerWs.buyerTenantId, buyerProfileRow.id, clientEnquiryId]
        );
        if (existingByClient.rows[0]) {
          enquiryRecord = existingByClient.rows[0];
          return this.hydrateEnquiryDetail(
            tx,
            enquiryRecord,
            buyerWs.buyerTenantId,
            buildFarmerFeedback(
              'BUYER_ENQUIRY_SUBMITTED_SUCCESS',
              actor.locale,
              'Your enquiry was already received safely without creating a duplicate.'
            )
          );
        }

        // Duplicate active enquiry guard for identical listing + quantity + message within 5 minutes
        const dupRes = await tx.query<EnquiryRow>(
          `SELECT * FROM public.marketplace_enquiries
           WHERE buyer_tenant_id = $1::UUID
             AND buyer_profile_id = $2::UUID
             AND listing_id = $3::UUID
             AND enquiry_status IN ('SUBMITTED', 'VIEWED')
             AND normalized_base_milli = $4::BIGINT
             AND buyer_message = $5
             AND created_at >= clock_timestamp() - INTERVAL '5 minutes'
             AND deleted_at IS NULL
           LIMIT 1`,
          [
            buyerWs.buyerTenantId,
            buyerProfileRow.id,
            cleanListingId,
            qtyNorm.normalizedBaseMilli,
            buyerMessage,
          ]
        );
        if (dupRes.rows[0]) {
          enquiryRecord = dupRes.rows[0];
          return this.hydrateEnquiryDetail(
            tx,
            enquiryRecord,
            buyerWs.buyerTenantId,
            buildFarmerFeedback(
              'BUYER_ENQUIRY_SUBMITTED_SUCCESS',
              actor.locale,
              'An identical enquiry was already sent just now.'
            )
          );
        }

        // Rate limiting per buyer profile per hour
        const rateLimitMax = this.getEnquiryRateLimitPerHour();
        const recentCountRes = await tx.query<{ cnt: string | number }>(
          `SELECT COUNT(*) AS cnt FROM public.marketplace_enquiries
           WHERE buyer_tenant_id = $1::UUID
             AND buyer_profile_id = $2::UUID
             AND created_at >= clock_timestamp() - INTERVAL '1 hour'`,
          [buyerWs.buyerTenantId, buyerProfileRow.id]
        );
        if (Number(recentCountRes.rows[0]?.cnt ?? 0) >= rateLimitMax) {
          throwFarmerDomainError({
            status: HttpStatus.TOO_MANY_REQUESTS,
            errorCode: 'ERR_ENQUIRY_RATE_LIMIT_EXCEEDED',
            title: 'Too Many Enquiries Sent',
            farmerFriendlyDetail:
              'You have reached the hourly limit for submitting enquiries. Please wait before sending more enquiries.',
          });
        }

        const enquiryId = generateUuidV7();
        const shortSeq = enquiryId.replace(/-/g, '').slice(-6).toUpperCase();
        const enquiryCode = `ENQ-${shortSeq}`;
        const publicDisplayId = buildPublicDisplayId(
          buyerWs.tenantCode,
          buyerProfileRow.state_code ?? 'IN',
          'ENQ',
          enquiryId
        );

        const insRes = await tx.query<EnquiryRow>(
          `INSERT INTO public.marketplace_enquiries (
            id, enquiry_code, public_display_id, client_enquiry_id,
            listing_id, listing_public_display_id, listing_title_snapshot, crop_name_snapshot,
            farmer_tenant_id, farmer_farm_id, produce_lot_id,
            buyer_tenant_id, buyer_profile_id, buyer_user_id,
            requested_quantity, unit, unit_dimension, normalized_base_milli,
            expected_price_inr, price_unit, request_quotation_only,
            buyer_message, preferred_contact_method,
            buyer_contact_consent_granted, farmer_contact_consent_granted,
            enquiry_status
          ) VALUES (
            $1::UUID, $2, $3, $4,
            $5::UUID, $6, $7, $8,
            $9::UUID, $10::UUID, $11::UUID,
            $12::UUID, $13::UUID, $14::UUID,
            $15::NUMERIC, $16, $17, $18::BIGINT,
            $19::NUMERIC, $20, $21,
            $22, $23,
            $24, FALSE,
            'SUBMITTED'
          )
          RETURNING *`,
          [
            enquiryId,
            enquiryCode,
            publicDisplayId,
            clientEnquiryId,
            cleanListingId,
            listing.listing_public_display_id,
            listing.display_title,
            listing.crop_name,
            listing.farmer_tenant_id,
            listing.farmer_farm_id,
            listing.produce_lot_id,
            buyerWs.buyerTenantId,
            buyerProfileRow.id,
            buyerWs.buyerUserId,
            qtyNorm.cleanQuantity,
            qtyNorm.unit,
            qtyNorm.unitDimension,
            qtyNorm.normalizedBaseMilli,
            expectedPriceInr,
            resolvedPriceUnit,
            requestQuotationOnly,
            buyerMessage,
            preferredContactMethod,
            shareBuyerContactConsent,
          ]
        );

        enquiryRecord = insRes.rows[0];
        createdFresh = true;

        await this.appendAuditEvent(tx, {
          tenantId: buyerWs.buyerTenantId,
          actorUserId: buyerWs.buyerUserId,
          entityType: 'MARKETPLACE_ENQUIRY',
          entityId: enquiryRecord.id,
          actionType: 'MARKETPLACE_ENQUIRY_SUBMITTED',
          summaryText: `Buyer submitted enquiry ${enquiryCode} for listing ${listing.listing_public_display_id} (${qtyNorm.cleanQuantity} ${qtyNorm.unit}).`,
          payload: {
            enquiryCode,
            listingId: cleanListingId,
            listingPublicDisplayId: listing.listing_public_display_id,
            requestedQuantity: qtyNorm.cleanQuantity,
            unit: qtyNorm.unit,
            requestQuotationOnly,
            shareBuyerContactConsent,
          },
        });

        return this.hydrateEnquiryDetail(
          tx,
          enquiryRecord,
          buyerWs.buyerTenantId,
          buildFarmerFeedback('BUYER_ENQUIRY_SUBMITTED_SUCCESS', actor.locale)
        );
      }
    );

    if (createdFresh) {
      // Emit PII-free in-app notification to the farmer
      await this.emitCrossPartyNotification({
        recipientTenantId: listing.farmer_tenant_id,
        recipientUserId: listing.primary_farmer_user_id,
        recipientRole: 'FARMER',
        notificationType: 'NEW_ENQUIRY_RECEIVED',
        entityType: 'MARKETPLACE_ENQUIRY',
        entityId: enquiryRecord.id,
        titleKey: 'NOTIF_NEW_ENQUIRY_TITLE',
        bodyKey: 'NOTIF_NEW_ENQUIRY_BODY',
        localizedTitle: {
          en: `New buyer enquiry for ${listing.crop_name}`,
          hi: `${listing.crop_name} के लिए नई खरीदार पूछताछ`,
          mr: `${listing.crop_name} साठी नवीन खरेदीदार चौकशी`,
        },
        localizedBody: {
          en: `${buyerProfileRow.full_name} (${buyerProfileRow.district_name}) requested ${qtyNorm.cleanQuantity} ${qtyNorm.unit} on ${listing.display_title}.`,
          hi: `${buyerProfileRow.full_name} (${buyerProfileRow.district_name}) ने ${listing.display_title} के लिए ${qtyNorm.cleanQuantity} ${qtyNorm.unit} की पूछताछ भेजी है।`,
          mr: `${buyerProfileRow.full_name} (${buyerProfileRow.district_name}) यांनी ${listing.display_title} साठी ${qtyNorm.cleanQuantity} ${qtyNorm.unit} ची चौकशी पाठवली आहे.`,
        },
        previewText: `New enquiry ${enquiryRecord.enquiry_code}: ${qtyNorm.cleanQuantity} ${qtyNorm.unit} of ${listing.crop_name}`,
      });
    }

    return detail;
  }

  public async listBuyerEnquiries(
    actor: RequestActorContext,
    filters: {
      readonly buyerProfileId?: string;
      readonly status?: MarketplaceEnquiryStatus | 'ALL';
      readonly limit?: number;
      readonly offset?: number;
    } = {}
  ): Promise<EnquiryListResponseDto> {
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      return {
        items: [],
        totalCount: 0,
        summary: {
          total: 0,
          submittedCount: 0,
          viewedCount: 0,
          respondedCount: 0,
          declinedCount: 0,
          cancelledCount: 0,
        },
      };
    }

    const limit = Math.min(100, Math.max(1, Number(filters.limit ?? 30) || 30));
    const offset = Math.max(0, Number(filters.offset ?? 0) || 0);

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const profileFilter = filters.buyerProfileId?.trim()
        ? this.assertUuid(filters.buyerProfileId, 'buyer profile')
        : null;
      const statusFilter =
        filters.status && filters.status !== 'ALL' ? filters.status : null;

      const allRes = await tx.query<EnquiryRow>(
        `SELECT * FROM public.marketplace_enquiries
         WHERE buyer_tenant_id = $1::UUID
           AND deleted_at IS NULL
           AND ($2::UUID IS NULL OR buyer_profile_id = $2::UUID)
         ORDER BY created_at DESC`,
        [buyerWs.buyerTenantId, profileFilter]
      );

      const allRows = allRes.rows;
      const filteredRows = statusFilter
        ? allRows.filter((r) => r.enquiry_status === statusFilter)
        : allRows;
      const paged = filteredRows.slice(offset, offset + limit);

      const items: MarketplaceEnquiryDetailDto[] = [];
      for (const row of paged) {
        items.push(
          await this.hydrateEnquiryDetail(tx, row, buyerWs.buyerTenantId)
        );
      }

      return {
        items,
        totalCount: filteredRows.length,
        summary: {
          total: allRows.length,
          submittedCount: allRows.filter((r) => r.enquiry_status === 'SUBMITTED').length,
          viewedCount: allRows.filter((r) => r.enquiry_status === 'VIEWED').length,
          respondedCount: allRows.filter((r) => r.enquiry_status === 'RESPONDED').length,
          declinedCount: allRows.filter((r) => r.enquiry_status === 'DECLINED').length,
          cancelledCount: allRows.filter((r) => r.enquiry_status === 'CANCELLED').length,
        },
      };
    });
  }

  public async getBuyerEnquiryDetail(
    actor: RequestActorContext,
    enquiryId: string
  ): Promise<MarketplaceEnquiryDetailDto> {
    const cleanId = this.assertUuid(enquiryId, 'enquiry');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_ENQUIRY_NOT_FOUND',
        title: 'Enquiry Not Found',
        farmerFriendlyDetail: 'The requested enquiry could not be found.',
      });
    }

    return this.db.withTenantTransaction(buyerWs.buyerTenantId, async (tx) => {
      const res = await tx.query<EnquiryRow>(
        `SELECT * FROM public.marketplace_enquiries
         WHERE id = $1::UUID
           AND buyer_tenant_id = $2::UUID
           AND deleted_at IS NULL`,
        [cleanId, buyerWs.buyerTenantId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ENQUIRY_NOT_FOUND',
          title: 'Enquiry Not Found',
          farmerFriendlyDetail: 'The requested enquiry could not be found.',
        });
      }
      return this.hydrateEnquiryDetail(tx, row, buyerWs.buyerTenantId);
    });
  }

  public async cancelBuyerEnquiry(
    actor: RequestActorContext,
    enquiryId: string,
    dto: CancelEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const cleanId = this.assertUuid(enquiryId, 'enquiry');
    const buyerWs = await this.resolveBuyerWorkspaceForActor(actor);
    if (!buyerWs) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_BUYER_ACCOUNT_REQUIRED',
        title: 'Buyer Profile Required',
        farmerFriendlyDetail: 'You do not have permission to cancel this enquiry.',
      });
    }
    const reason = dto.reason?.trim().slice(0, 500) || 'Cancelled by buyer';

    let farmerTenantId = '';
    let farmerUserId = '';
    let enquiryCode = '';
    let cropName = '';

    const detail = await this.db.withTenantTransaction(
      buyerWs.buyerTenantId,
      async (tx) => {
        const res = await tx.query<EnquiryRow>(
          `SELECT * FROM public.marketplace_enquiries
           WHERE id = $1::UUID
             AND buyer_tenant_id = $2::UUID
             AND deleted_at IS NULL
           FOR UPDATE`,
          [cleanId, buyerWs.buyerTenantId]
        );
        const current = res.rows[0];
        if (!current) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_ENQUIRY_NOT_FOUND',
            title: 'Enquiry Not Found',
            farmerFriendlyDetail: 'The requested enquiry could not be found.',
          });
        }
        if (
          current.enquiry_status === 'CANCELLED' ||
          current.enquiry_status === 'DECLINED'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_ENQUIRY_ALREADY_CLOSED',
            title: 'Enquiry Already Closed',
            farmerFriendlyDetail: `This enquiry is already ${current.enquiry_status.toLowerCase()}.`,
          });
        }

        const buyerProfileRes = await tx.query<{ full_name: string }>(
          `SELECT full_name FROM public.buyer_profiles
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [buyerWs.buyerTenantId, current.buyer_profile_id]
        );
        const buyerName = buyerProfileRes.rows[0]?.full_name ?? 'Buyer';

        const updRes = await tx.query<EnquiryRow>(
          `UPDATE public.marketplace_enquiries
           SET enquiry_status = 'CANCELLED',
               cancelled_at = clock_timestamp(),
               status_reason = $3,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID AND buyer_tenant_id = $2::UUID
           RETURNING *`,
          [cleanId, buyerWs.buyerTenantId, reason]
        );
        const updated = updRes.rows[0];

        await tx.query(
          `INSERT INTO public.marketplace_enquiry_responses (
            id, enquiry_id, farmer_tenant_id, buyer_tenant_id,
            responder_role, responder_user_id, responder_display_name,
            response_type, message, share_contact_consent
          ) VALUES (
            $1::UUID, $2::UUID, $3::UUID, $4::UUID,
            'BUYER', $5::UUID, $6, 'CANCELLATION_NOTE', $7, FALSE
          )`,
          [
            generateUuidV7(),
            updated.id,
            updated.farmer_tenant_id,
            updated.buyer_tenant_id,
            buyerWs.buyerUserId,
            buyerName,
            reason,
          ]
        );

        await this.appendAuditEvent(tx, {
          tenantId: buyerWs.buyerTenantId,
          actorUserId: buyerWs.buyerUserId,
          entityType: 'MARKETPLACE_ENQUIRY',
          entityId: updated.id,
          actionType: 'MARKETPLACE_ENQUIRY_CANCELLED',
          summaryText: `Buyer cancelled enquiry ${updated.enquiry_code}.`,
          payload: { enquiryCode: updated.enquiry_code, reason },
        });

        farmerTenantId = updated.farmer_tenant_id;
        enquiryCode = updated.enquiry_code;
        cropName = updated.crop_name_snapshot;

        return this.hydrateEnquiryDetail(
          tx,
          updated,
          buyerWs.buyerTenantId,
          buildFarmerFeedback('BUYER_ENQUIRY_CANCELLED_SUCCESS', actor.locale)
        );
      }
    );

    // Lookup farmer primary user for notification
    const listingLookup = await this.db.queryAsAppUser<{
      primary_farmer_user_id: string;
    }>(
      `SELECT primary_farmer_user_id
       FROM public.app_marketplace_resolve_listing_for_enquiry($1::UUID)`,
      [detail.listingId]
    );
    farmerUserId = listingLookup.rows[0]?.primary_farmer_user_id ?? '';
    if (farmerTenantId && farmerUserId) {
      await this.emitCrossPartyNotification({
        recipientTenantId: farmerTenantId,
        recipientUserId: farmerUserId,
        recipientRole: 'FARMER',
        notificationType: 'ENQUIRY_CANCELLED',
        entityType: 'MARKETPLACE_ENQUIRY',
        entityId: detail.id,
        titleKey: 'NOTIF_ENQUIRY_CANCELLED_TITLE',
        bodyKey: 'NOTIF_ENQUIRY_CANCELLED_BODY',
        localizedTitle: {
          en: `Buyer cancelled enquiry ${enquiryCode}`,
          hi: `खरीदार ने पूछताछ ${enquiryCode} रद्द कर दी`,
          mr: `खरेदीदाराने चौकशी ${enquiryCode} रद्द केली`,
        },
        localizedBody: {
          en: `Enquiry ${enquiryCode} for ${cropName} was cancelled by the buyer. Your listing remains unchanged.`,
          hi: `${cropName} के लिए पूछताछ ${enquiryCode} खरीदार द्वारा रद्द कर दी गई है। आपकी लिस्टिंग में कोई बदलाव नहीं हुआ है।`,
          mr: `${cropName} साठीची चौकशी ${enquiryCode} खरेदीदाराने रद्द केली आहे. तुमची लिस्टिंग जशीच्या तशी राहील.`,
        },
        previewText: `Enquiry ${enquiryCode} (${cropName}) was cancelled by the buyer.`,
      });
    }

    return detail;
  }

  // ==========================================================================
  // 7. FARMER INCOMING ENQUIRIES (STRICT FARMER RBAC & TENANT ISOLATION)
  // ==========================================================================
  private async assertFarmerWorkspaceAndFarmAccess(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId?: string
  ): Promise<{
    readonly membershipRole: DomainRole;
    readonly displayName: string;
  }> {
    const res = await tx.query<{
      membership_role: DomainRole;
      can_manage_farms: boolean;
      status: string;
      display_name: string;
    }>(
      `SELECT tm.membership_role, tm.can_manage_farms, tm.status, ua.display_name
       FROM public.tenant_memberships tm
       INNER JOIN public.user_accounts ua
         ON ua.tenant_id = tm.tenant_id AND ua.id = tm.user_id
       WHERE tm.tenant_id = $1::UUID AND tm.user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (!row || row.status !== 'ACTIVE' || row.membership_role === 'BUYER') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FARMER_ACCESS_REQUIRED',
        title: 'Farmer Workspace Required',
        farmerFriendlyDetail:
          'Only authorized farmers can view or respond to incoming produce enquiries.',
      });
    }

    if (farmId) {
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
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FARM_ENQUIRY_UNAUTHORIZED',
          title: 'Access Denied',
          farmerFriendlyDetail:
            'You are not authorized to access enquiries for this farm.',
        });
      }
      const isOwnerOrOperator =
        farm.primary_owner_user_id === actor.userId ||
        farm.primary_operator_user_id === actor.userId ||
        row.can_manage_farms ||
        row.membership_role === 'LAND_OWNER' ||
        row.membership_role === 'FARM_OPERATOR' ||
        row.membership_role === 'FARM_MANAGER';
      if (!isOwnerOrOperator) {
        const assignRes = await tx.query<{ assignment_role: string }>(
          `SELECT assignment_role FROM public.farm_management_assignments
           WHERE tenant_id = $1::UUID
             AND farm_id = $2::UUID
             AND assigned_user_id = $3::UUID
             AND status = 'ACTIVE'
             AND revoked_at IS NULL
             AND assignment_role IN ('FARM_OPERATOR', 'FARM_MANAGER', 'FAMILY_MEMBER')`,
          [actor.tenantId, farmId, actor.userId]
        );
        if (!assignRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_FARM_ENQUIRY_UNAUTHORIZED',
            title: 'Access Denied',
            farmerFriendlyDetail:
              'Your farm role does not permit managing buyer enquiries for this farm.',
          });
        }
      }
    }

    return {
      membershipRole: row.membership_role,
      displayName: row.display_name,
    };
  }

  public async listFarmerIncomingEnquiries(
    actor: RequestActorContext,
    filters: {
      readonly status?: MarketplaceEnquiryStatus | 'ALL';
      readonly listingId?: string;
      readonly limit?: number;
      readonly offset?: number;
    } = {}
  ): Promise<EnquiryListResponseDto> {
    const limit = Math.min(100, Math.max(1, Number(filters.limit ?? 30) || 30));
    const offset = Math.max(0, Number(filters.offset ?? 0) || 0);
    const listingFilter = filters.listingId?.trim()
      ? this.assertUuid(filters.listingId, 'listing')
      : null;
    const statusFilter =
      filters.status && filters.status !== 'ALL' ? filters.status : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmerWorkspaceAndFarmAccess(tx, actor);

      const allRes = await tx.query<EnquiryRow>(
        `SELECT * FROM public.marketplace_enquiries
         WHERE farmer_tenant_id = $1::UUID
           AND deleted_at IS NULL
           AND ($2::UUID IS NULL OR listing_id = $2::UUID)
         ORDER BY created_at DESC`,
        [actor.tenantId, listingFilter]
      );

      const allRows = allRes.rows;
      const filteredRows = statusFilter
        ? allRows.filter((r) => r.enquiry_status === statusFilter)
        : allRows;
      const paged = filteredRows.slice(offset, offset + limit);

      const items: MarketplaceEnquiryDetailDto[] = [];
      for (const row of paged) {
        items.push(await this.hydrateEnquiryDetail(tx, row, actor.tenantId));
      }

      return {
        items,
        totalCount: filteredRows.length,
        summary: {
          total: allRows.length,
          submittedCount: allRows.filter((r) => r.enquiry_status === 'SUBMITTED').length,
          viewedCount: allRows.filter((r) => r.enquiry_status === 'VIEWED').length,
          respondedCount: allRows.filter((r) => r.enquiry_status === 'RESPONDED').length,
          declinedCount: allRows.filter((r) => r.enquiry_status === 'DECLINED').length,
          cancelledCount: allRows.filter((r) => r.enquiry_status === 'CANCELLED').length,
        },
      };
    });
  }

  public async getFarmerIncomingEnquiryDetail(
    actor: RequestActorContext,
    enquiryId: string
  ): Promise<MarketplaceEnquiryDetailDto> {
    const cleanId = this.assertUuid(enquiryId, 'enquiry');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.assertFarmerWorkspaceAndFarmAccess(tx, actor);

      const res = await tx.query<EnquiryRow>(
        `SELECT * FROM public.marketplace_enquiries
         WHERE id = $1::UUID
           AND farmer_tenant_id = $2::UUID
           AND deleted_at IS NULL
         FOR UPDATE`,
        [cleanId, actor.tenantId]
      );
      let row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ENQUIRY_NOT_FOUND',
          title: 'Enquiry Not Found',
          farmerFriendlyDetail:
            'This enquiry could not be found in your farm workspace.',
        });
      }

      await this.assertFarmerWorkspaceAndFarmAccess(tx, actor, row.farmer_farm_id);

      // Automatically transition SUBMITTED -> VIEWED when farmer opens it
      if (row.enquiry_status === 'SUBMITTED') {
        const upd = await tx.query<EnquiryRow>(
          `UPDATE public.marketplace_enquiries
           SET enquiry_status = 'VIEWED',
               viewed_at = clock_timestamp(),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID AND farmer_tenant_id = $2::UUID
           RETURNING *`,
          [cleanId, actor.tenantId]
        );
        row = upd.rows[0];

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_ENQUIRY',
          entityId: row.id,
          actionType: 'MARKETPLACE_ENQUIRY_VIEWED',
          summaryText: `Farmer viewed incoming enquiry ${row.enquiry_code}.`,
          payload: { enquiryCode: row.enquiry_code },
        });
      }

      return this.hydrateEnquiryDetail(tx, row, actor.tenantId);
    });
  }

  public async respondToIncomingEnquiry(
    actor: RequestActorContext,
    enquiryId: string,
    dto: RespondEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const cleanId = this.assertUuid(enquiryId, 'enquiry');
    const message = this.assertText(dto.message, 'response message', 2, 1500);
    let quotedPriceInr: number | null = null;
    let quotedPriceUnit: MarketplacePriceUnit | null = null;
    if (dto.quotedPriceInr !== undefined && dto.quotedPriceInr !== null) {
      if (
        typeof dto.quotedPriceInr !== 'number' ||
        !Number.isFinite(dto.quotedPriceInr) ||
        dto.quotedPriceInr <= 0 ||
        dto.quotedPriceInr > 100_000_000
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_QUOTED_PRICE',
          title: 'Invalid Quoted Price',
          farmerFriendlyDetail: 'Please enter a valid quoted price in ₹ greater than 0.',
        });
      }
      quotedPriceInr = Math.round(dto.quotedPriceInr * 100) / 100;
      quotedPriceUnit =
        dto.quotedPriceUnit && VALID_PRICE_UNITS.has(dto.quotedPriceUnit)
          ? dto.quotedPriceUnit
          : null;
    }
    const availableQuantityNote =
      dto.availableQuantityNote?.trim().slice(0, 160) || null;
    const shareFarmerContactConsent = Boolean(dto.shareFarmerContactConsent);

    let buyerTenantId = '';
    let buyerUserId = '';
    let farmerDisplayName = '';
    let enquiryCode = '';
    let cropName = '';

    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const member = await this.assertFarmerWorkspaceAndFarmAccess(tx, actor);

        const res = await tx.query<EnquiryRow>(
          `SELECT * FROM public.marketplace_enquiries
           WHERE id = $1::UUID
             AND farmer_tenant_id = $2::UUID
             AND deleted_at IS NULL
           FOR UPDATE`,
          [cleanId, actor.tenantId]
        );
        const current = res.rows[0];
        if (!current) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_ENQUIRY_NOT_FOUND',
            title: 'Enquiry Not Found',
            farmerFriendlyDetail:
              'This enquiry could not be found in your farm workspace.',
          });
        }
        await this.assertFarmerWorkspaceAndFarmAccess(
          tx,
          actor,
          current.farmer_farm_id
        );

        if (
          current.enquiry_status === 'CANCELLED' ||
          current.enquiry_status === 'DECLINED'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_ENQUIRY_CLOSED',
            title: 'Enquiry Already Closed',
            farmerFriendlyDetail: `You cannot respond to an enquiry that is already ${current.enquiry_status.toLowerCase()}.`,
          });
        }

        const nextFarmerConsent =
          Boolean(current.farmer_contact_consent_granted) ||
          shareFarmerContactConsent;

        const updRes = await tx.query<EnquiryRow>(
          `UPDATE public.marketplace_enquiries
           SET enquiry_status = 'RESPONDED',
               viewed_at = COALESCE(viewed_at, clock_timestamp()),
               responded_at = clock_timestamp(),
               farmer_contact_consent_granted = $3,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID AND farmer_tenant_id = $2::UUID
           RETURNING *`,
          [cleanId, actor.tenantId, nextFarmerConsent]
        );
        const updated = updRes.rows[0];

        await tx.query(
          `INSERT INTO public.marketplace_enquiry_responses (
            id, enquiry_id, farmer_tenant_id, buyer_tenant_id,
            responder_role, responder_user_id, responder_display_name,
            response_type, quoted_price_inr, quoted_price_unit,
            available_quantity_note, message, share_contact_consent
          ) VALUES (
            $1::UUID, $2::UUID, $3::UUID, $4::UUID,
            'FARMER', $5::UUID, $6,
            'FARMER_RESPONSE', $7::NUMERIC, $8,
            $9, $10, $11
          )`,
          [
            generateUuidV7(),
            updated.id,
            updated.farmer_tenant_id,
            updated.buyer_tenant_id,
            actor.userId,
            member.displayName,
            quotedPriceInr,
            quotedPriceUnit,
            availableQuantityNote,
            message,
            shareFarmerContactConsent,
          ]
        );

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_ENQUIRY',
          entityId: updated.id,
          actionType: 'MARKETPLACE_ENQUIRY_RESPONDED',
          summaryText: `Farmer responded to enquiry ${updated.enquiry_code} (contact consent: ${nextFarmerConsent}).`,
          payload: {
            enquiryCode: updated.enquiry_code,
            quotedPriceInr,
            quotedPriceUnit,
            shareFarmerContactConsent: nextFarmerConsent,
          },
        });

        buyerTenantId = updated.buyer_tenant_id;
        buyerUserId = updated.buyer_user_id;
        farmerDisplayName = member.displayName;
        enquiryCode = updated.enquiry_code;
        cropName = updated.crop_name_snapshot;

        return this.hydrateEnquiryDetail(
          tx,
          updated,
          actor.tenantId,
          buildFarmerFeedback('FARMER_ENQUIRY_RESPONDED_SUCCESS', actor.locale)
        );
      }
    );

    await this.emitCrossPartyNotification({
      recipientTenantId: buyerTenantId,
      recipientUserId: buyerUserId,
      recipientRole: 'BUYER',
      notificationType: 'FARMER_RESPONSE_RECEIVED',
      entityType: 'MARKETPLACE_ENQUIRY',
      entityId: detail.id,
      titleKey: 'NOTIF_FARMER_RESPONSE_TITLE',
      bodyKey: 'NOTIF_FARMER_RESPONSE_BODY',
      localizedTitle: {
        en: `Farmer replied to your ${cropName} enquiry`,
        hi: `किसान ने आपकी ${cropName} पूछताछ का जवाब दिया`,
        mr: `शेतकऱ्याने तुमच्या ${cropName} चौकशीला उत्तर दिले`,
      },
      localizedBody: {
        en: `${farmerDisplayName} responded to enquiry ${enquiryCode}. Open My Enquiries to read the reply.`,
        hi: `${farmerDisplayName} ने पूछताछ ${enquiryCode} का जवाब दिया है। जवाब पढ़ने के लिए मेरी पूछताछ खोलें।`,
        mr: `${farmerDisplayName} यांनी चौकशी ${enquiryCode} ला उत्तर दिले आहे. उत्तर वाचण्यासाठी माझ्या चौकशा उघडा.`,
      },
      previewText: `Farmer response received on enquiry ${enquiryCode} (${cropName}).`,
    });

    return detail;
  }

  public async declineIncomingEnquiry(
    actor: RequestActorContext,
    enquiryId: string,
    dto: DeclineEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const cleanId = this.assertUuid(enquiryId, 'enquiry');
    const reason = this.assertText(dto.reason, 'decline reason', 3, 500);

    let buyerTenantId = '';
    let buyerUserId = '';
    let enquiryCode = '';
    let cropName = '';

    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const member = await this.assertFarmerWorkspaceAndFarmAccess(tx, actor);

        const res = await tx.query<EnquiryRow>(
          `SELECT * FROM public.marketplace_enquiries
           WHERE id = $1::UUID
             AND farmer_tenant_id = $2::UUID
             AND deleted_at IS NULL
           FOR UPDATE`,
          [cleanId, actor.tenantId]
        );
        const current = res.rows[0];
        if (!current) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_ENQUIRY_NOT_FOUND',
            title: 'Enquiry Not Found',
            farmerFriendlyDetail:
              'This enquiry could not be found in your farm workspace.',
          });
        }
        await this.assertFarmerWorkspaceAndFarmAccess(
          tx,
          actor,
          current.farmer_farm_id
        );

        if (
          current.enquiry_status === 'CANCELLED' ||
          current.enquiry_status === 'DECLINED'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_ENQUIRY_CLOSED',
            title: 'Enquiry Already Closed',
            farmerFriendlyDetail: `This enquiry is already ${current.enquiry_status.toLowerCase()}.`,
          });
        }

        const updRes = await tx.query<EnquiryRow>(
          `UPDATE public.marketplace_enquiries
           SET enquiry_status = 'DECLINED',
               viewed_at = COALESCE(viewed_at, clock_timestamp()),
               declined_at = clock_timestamp(),
               status_reason = $3,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID AND farmer_tenant_id = $2::UUID
           RETURNING *`,
          [cleanId, actor.tenantId, reason]
        );
        const updated = updRes.rows[0];

        await tx.query(
          `INSERT INTO public.marketplace_enquiry_responses (
            id, enquiry_id, farmer_tenant_id, buyer_tenant_id,
            responder_role, responder_user_id, responder_display_name,
            response_type, message, share_contact_consent
          ) VALUES (
            $1::UUID, $2::UUID, $3::UUID, $4::UUID,
            'FARMER', $5::UUID, $6,
            'DECLINE_NOTE', $7, FALSE
          )`,
          [
            generateUuidV7(),
            updated.id,
            updated.farmer_tenant_id,
            updated.buyer_tenant_id,
            actor.userId,
            member.displayName,
            reason,
          ]
        );

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_ENQUIRY',
          entityId: updated.id,
          actionType: 'MARKETPLACE_ENQUIRY_DECLINED',
          summaryText: `Farmer declined enquiry ${updated.enquiry_code}.`,
          payload: { enquiryCode: updated.enquiry_code, reason },
        });

        buyerTenantId = updated.buyer_tenant_id;
        buyerUserId = updated.buyer_user_id;
        enquiryCode = updated.enquiry_code;
        cropName = updated.crop_name_snapshot;

        return this.hydrateEnquiryDetail(
          tx,
          updated,
          actor.tenantId,
          buildFarmerFeedback('FARMER_ENQUIRY_DECLINED_SUCCESS', actor.locale)
        );
      }
    );

    await this.emitCrossPartyNotification({
      recipientTenantId: buyerTenantId,
      recipientUserId: buyerUserId,
      recipientRole: 'BUYER',
      notificationType: 'ENQUIRY_DECLINED',
      entityType: 'MARKETPLACE_ENQUIRY',
      entityId: detail.id,
      titleKey: 'NOTIF_ENQUIRY_DECLINED_TITLE',
      bodyKey: 'NOTIF_ENQUIRY_DECLINED_BODY',
      localizedTitle: {
        en: `Enquiry ${enquiryCode} was declined`,
        hi: `पूछताछ ${enquiryCode} अस्वीकार की गई`,
        mr: `चौकशी ${enquiryCode} नाकारली गेली`,
      },
      localizedBody: {
        en: `The farmer declined enquiry ${enquiryCode} for ${cropName}. You can browse other published produce listings.`,
        hi: `किसान ने ${cropName} के लिए पूछताछ ${enquiryCode} अस्वीकार कर दी है। आप अन्य प्रकाशित उपज देख सकते हैं।`,
        mr: `शेतकऱ्याने ${cropName} साठीची चौकशी ${enquiryCode} नाकारली आहे. आपण इतर प्रकाशित शेतमाल पाहू शकता.`,
      },
      previewText: `Enquiry ${enquiryCode} (${cropName}) was declined by the farmer.`,
    });

    return detail;
  }

  // ==========================================================================
  // 8. IN-APP NOTIFICATIONS (BUYER & FARMER)
  // ==========================================================================
  private async countUnreadNotifications(
    actor: RequestActorContext
  ): Promise<number> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{ cnt: string | number }>(
        `SELECT COUNT(*) AS cnt FROM public.in_app_notifications
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
           AND is_read = FALSE`,
        [actor.tenantId, actor.userId]
      );
      return Number(res.rows[0]?.cnt ?? 0);
    });
  }

  public async listNotifications(
    actor: RequestActorContext,
    limit = 30
  ): Promise<NotificationsListResponseDto> {
    const cleanLimit = Math.min(100, Math.max(1, Number(limit) || 30));

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{
        id: string;
        recipient_role: 'BUYER' | 'FARMER' | 'MODERATOR';
        notification_type: InAppNotificationType;
        entity_type: string;
        entity_id: string;
        title_key: string;
        body_key: string;
        localized_title_json: MultilingualMessage | string;
        localized_body_json: MultilingualMessage | string;
        preview_text: string;
        channel_dispatch_status_json: Record<string, unknown> | string;
        is_read: boolean;
        read_at: string | Date | null;
        created_at: string | Date;
      }>(
        `SELECT * FROM public.in_app_notifications
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
         ORDER BY created_at DESC
         LIMIT $3::INTEGER`,
        [actor.tenantId, actor.userId, cleanLimit]
      );

      const unreadRes = await tx.query<{ cnt: string | number }>(
        `SELECT COUNT(*) AS cnt FROM public.in_app_notifications
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
           AND is_read = FALSE`,
        [actor.tenantId, actor.userId]
      );

      const items: InAppNotificationDto[] = res.rows.map((r) => {
        const locTitle: MultilingualMessage =
          typeof r.localized_title_json === 'string'
            ? (JSON.parse(r.localized_title_json) as MultilingualMessage)
            : r.localized_title_json;
        const locBody: MultilingualMessage =
          typeof r.localized_body_json === 'string'
            ? (JSON.parse(r.localized_body_json) as MultilingualMessage)
            : r.localized_body_json;
        const dispatchStatus: Record<string, unknown> =
          typeof r.channel_dispatch_status_json === 'string'
            ? (JSON.parse(r.channel_dispatch_status_json) as Record<
                string,
                unknown
              >)
            : (r.channel_dispatch_status_json ?? {});

        return {
          id: r.id,
          recipientRole: r.recipient_role,
          notificationType: r.notification_type,
          entityType: r.entity_type,
          entityId: r.entity_id,
          titleKey: r.title_key,
          bodyKey: r.body_key,
          localizedTitle: locTitle,
          localizedBody: locBody,
          title: locTitle[actor.locale] ?? locTitle.en ?? r.preview_text,
          body: locBody[actor.locale] ?? locBody.en ?? r.preview_text,
          previewText: r.preview_text,
          channelDispatchStatus: dispatchStatus,
          isRead: Boolean(r.is_read),
          readAt: this.toIsoTimestamp(r.read_at),
          createdAt:
            this.toIsoTimestamp(r.created_at) ?? new Date().toISOString(),
        };
      });

      return {
        items,
        unreadCount: Number(unreadRes.rows[0]?.cnt ?? 0),
        totalCount: items.length,
      };
    });
  }

  public async markNotificationRead(
    actor: RequestActorContext,
    notificationId: string
  ): Promise<{ readonly read: true; readonly notificationId: string }> {
    const cleanId = this.assertUuid(notificationId, 'notification');
    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await tx.query(
        `UPDATE public.in_app_notifications
         SET is_read = TRUE, read_at = COALESCE(read_at, clock_timestamp())
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
           AND id = $3::UUID`,
        [actor.tenantId, actor.userId, cleanId]
      );
    });
    return { read: true, notificationId: cleanId };
  }

  public async markAllNotificationsRead(
    actor: RequestActorContext
  ): Promise<{ readonly markedCount: number }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query(
        `UPDATE public.in_app_notifications
         SET is_read = TRUE, read_at = clock_timestamp()
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
           AND is_read = FALSE`,
        [actor.tenantId, actor.userId]
      );
      return { markedCount: res.rowCount };
    });
  }
}
