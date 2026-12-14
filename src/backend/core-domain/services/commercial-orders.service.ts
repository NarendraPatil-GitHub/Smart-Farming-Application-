import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { QueryResultRow } from 'pg';
import {
  DatabaseFoundationService,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  buildFarmerFeedback,
  MultilingualMessage,
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type {
  AcceptQuotationRequestDto,
  AdvanceOrderStatusRequestDto,
  CancelRfqRequestDto,
  CommerceDashboardSummaryDto,
  ConfirmOrderRequestDto,
  CreateQuotationRequestDto,
  CreateRfqRequestDto,
  DecideOrderCancellationRequestDto,
  InventoryReservationDto,
  InventoryReservationStatus,
  MarketplaceOrderDetailDto,
  MarketplaceOrderStatus,
  MarketplaceQuotationDetailDto,
  MarketplaceRfqDetailDto,
  NegotiationEventDto,
  NegotiationEventType,
  OrderCancellationRequestDto,
  OrderHistoryEventDto,
  OrderLineItemDto,
  OrderListResponseDto,
  ProduceLotInventorySummaryDto,
  QuotationListResponseDto,
  QuotationStatus,
  QuotationVersionDto,
  QuotationVersionStatus,
  RaiseOrResolveOrderDisputeRequestDto,
  RejectOrderRequestDto,
  RejectOrWithdrawQuotationRequestDto,
  RequestOrderCancellationRequestDto,
  ReviseOrCounterQuotationRequestDto,
  RfqListResponseDto,
  RfqStatus,
} from '../dto/commercial-orders.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type { ProduceQualityGrade } from '../dto/harvest-produce.dto';
import type {
  MarketplaceDeliveryOption,
  MarketplacePriceUnit,
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
} from '../dto/marketplace.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

const VALID_PRICE_BASIS = new Set<MarketplacePriceUnit>([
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

const VALID_DELIVERY_OPTIONS = new Set<MarketplaceDeliveryOption>([
  'FARM_GATE_PICKUP',
  'LOCAL_DELIVERY_POSSIBLE',
  'MANDI_DROP_POSSIBLE',
  'BUYER_ARRANGED_TRANSPORT',
]);

const VALID_QUALITY_GRADES = new Set<ProduceQualityGrade>([
  'GRADE_A',
  'GRADE_B',
  'GRADE_C',
  'OTHER',
  'NOT_GRADED',
]);

// Weight/Volume base-milli scale consistent with GC-03/GC-07/GC-08:
// 1 GRAM = 1_000, 1 KG = 1_000_000, 1 QUINTAL = 100_000_000, 1 METRIC_TONNE = 1_000_000_000
const WEIGHT_MILLI: Record<'GRAM' | 'KG' | 'QUINTAL' | 'METRIC_TONNE', number> = {
  GRAM: 1_000,
  KG: 1_000_000,
  QUINTAL: 100_000_000,
  METRIC_TONNE: 1_000_000_000,
};

const VOLUME_MILLI: Record<'MILLILITRE' | 'LITRE', number> = {
  MILLILITRE: 1_000,
  LITRE: 1_000_000,
};

interface ResolvedListingForRfqRow extends QueryResultRow {
  readonly listing_id: string;
  readonly farmer_tenant_id: string;
  readonly farm_id: string;
  readonly land_parcel_id: string;
  readonly plot_id: string;
  readonly crop_cycle_id: string;
  readonly harvest_id: string;
  readonly produce_lot_id: string;
  readonly primary_farmer_user_id: string;
  readonly farmer_display_name: string;
  readonly farm_display_alias: string;
  readonly farm_public_display_id: string;
  readonly plot_public_display_id: string;
  readonly harvest_public_display_id: string;
  readonly produce_lot_public_display_id: string;
  readonly listing_public_display_id: string;
  readonly display_title: string;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly quality_grade: ProduceQualityGrade;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly reserved_base_milli: string | number;
  readonly confirmed_base_milli: string | number;
  readonly fulfilled_base_milli: string | number;
  readonly lot_normalized_base_milli: string | number;
  readonly lot_active_committed_milli: string | number;
  readonly available_unreserved_milli: string | number;
  readonly minimum_order_normalized_base_milli: string | number | null;
  readonly expected_price_inr: string | number;
  readonly price_unit: MarketplacePriceUnit;
  readonly pickup_location_label: string;
  readonly delivery_option: MarketplaceDeliveryOption;
  readonly listing_status: string;
  readonly deleted_at: string | Date | null;
}

interface RfqRow extends QueryResultRow {
  readonly id: string;
  readonly rfq_code: string;
  readonly public_display_id: string;
  readonly client_rfq_id: string;
  readonly listing_id: string;
  readonly listing_public_display_id: string;
  readonly enquiry_id: string | null;
  readonly farmer_tenant_id: string;
  readonly farm_id: string;
  readonly land_parcel_id: string;
  readonly plot_id: string;
  readonly crop_cycle_id: string;
  readonly harvest_id: string;
  readonly produce_lot_id: string;
  readonly buyer_tenant_id: string;
  readonly buyer_profile_id: string;
  readonly buyer_user_id: string;
  readonly listing_title_snapshot: string;
  readonly crop_name_snapshot: string;
  readonly variety_seed_name_snapshot: string | null;
  readonly required_quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly target_price_inr: string | number | null;
  readonly target_price_unit: MarketplacePriceUnit | null;
  readonly preferred_fulfilment_date: string | Date | null;
  readonly delivery_preference: MarketplaceDeliveryOption;
  readonly delivery_location_label: string | null;
  readonly quality_requirements: string | null;
  readonly additional_specifications: string | null;
  readonly buyer_message: string;
  readonly valid_until: string | Date;
  readonly voice_assisted_entry: boolean;
  readonly voice_confirmed_by_actor: boolean;
  readonly rfq_status: RfqStatus;
  readonly cancelled_at: string | Date | null;
  readonly cancel_reason: string | null;
  readonly archived_by_buyer: boolean;
  readonly archived_by_farmer: boolean;
  readonly deleted_at: string | Date | null;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

interface QuotationRow extends QueryResultRow {
  readonly id: string;
  readonly quotation_code: string;
  readonly public_display_id: string;
  readonly client_quotation_id: string;
  readonly rfq_id: string;
  readonly listing_id: string;
  readonly produce_lot_id: string;
  readonly farmer_tenant_id: string;
  readonly farmer_farm_id: string;
  readonly farmer_user_id: string;
  readonly buyer_tenant_id: string;
  readonly buyer_profile_id: string;
  readonly buyer_user_id: string;
  readonly current_version_number: number;
  readonly current_version_id: string | null;
  readonly offered_quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly unit_price_inr: string | number;
  readonly price_basis: MarketplacePriceUnit;
  readonly subtotal_inr: string | number;
  readonly delivery_charges_inr: string | number;
  readonly tax_or_other_charges_inr: string | number;
  readonly tax_or_other_charges_label: string | null;
  readonly total_value_inr: string | number;
  readonly quality_grade: ProduceQualityGrade;
  readonly quality_notes: string | null;
  readonly delivery_terms: MarketplaceDeliveryOption;
  readonly delivery_location_label: string | null;
  readonly expected_fulfilment_date: string | Date | null;
  readonly valid_until: string | Date;
  readonly farmer_remarks: string | null;
  readonly quotation_status: QuotationStatus;
  readonly last_proposed_by_role: 'FARMER' | 'BUYER';
  readonly sent_at: string | Date | null;
  readonly accepted_at: string | Date | null;
  readonly rejected_at: string | Date | null;
  readonly withdrawn_at: string | Date | null;
  readonly expired_at: string | Date | null;
  readonly status_reason: string | null;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

interface OrderRow extends QueryResultRow {
  readonly id: string;
  readonly order_reference: string;
  readonly public_display_id: string;
  readonly client_acceptance_id: string;
  readonly quotation_id: string;
  readonly quotation_version_id: string;
  readonly rfq_id: string;
  readonly enquiry_id: string | null;
  readonly listing_id: string;
  readonly listing_public_display_id: string;
  readonly produce_lot_id: string;
  readonly produce_lot_public_display_id: string;
  readonly harvest_id: string;
  readonly harvest_public_display_id: string;
  readonly crop_cycle_id: string;
  readonly plot_id: string;
  readonly plot_public_display_id: string;
  readonly land_parcel_id: string;
  readonly farm_id: string;
  readonly farm_public_display_id: string;
  readonly farmer_tenant_id: string;
  readonly farmer_user_id: string;
  readonly farmer_display_name: string;
  readonly farm_display_alias: string;
  readonly buyer_tenant_id: string;
  readonly buyer_profile_id: string;
  readonly buyer_user_id: string;
  readonly buyer_public_display_id: string;
  readonly buyer_display_name: string;
  readonly buyer_business_name: string | null;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly quality_grade: ProduceQualityGrade;
  readonly quality_notes: string | null;
  readonly quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly agreed_unit_price_inr: string | number;
  readonly price_basis: MarketplacePriceUnit;
  readonly currency_code: string;
  readonly subtotal_inr: string | number;
  readonly delivery_charges_inr: string | number;
  readonly tax_or_other_charges_inr: string | number;
  readonly tax_or_other_charges_label: string | null;
  readonly total_order_value_inr: string | number;
  readonly delivery_terms: MarketplaceDeliveryOption;
  readonly pickup_location_label: string;
  readonly delivery_location_label: string | null;
  readonly expected_fulfilment_date: string | Date | null;
  readonly commercial_remarks: string | null;
  readonly order_status: MarketplaceOrderStatus;
  readonly buyer_accepted_at: string | Date;
  readonly farmer_confirmed_at: string | Date | null;
  readonly processing_started_at: string | Date | null;
  readonly ready_for_pickup_at: string | Date | null;
  readonly dispatched_at: string | Date | null;
  readonly delivered_at: string | Date | null;
  readonly completed_at: string | Date | null;
  readonly cancelled_at: string | Date | null;
  readonly rejected_at: string | Date | null;
  readonly expired_at: string | Date | null;
  readonly disputed_at: string | Date | null;
  readonly status_reason: string | null;
  readonly archived_by_buyer: boolean;
  readonly archived_by_farmer: boolean;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

const VALID_FORWARD_TRANSITIONS: Readonly<
  Record<MarketplaceOrderStatus, readonly MarketplaceOrderStatus[]>
> = {
  DRAFT: ['PENDING_FARMER_CONFIRMATION'],
  PENDING_FARMER_CONFIRMATION: ['CONFIRMED', 'REJECTED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_FOR_PICKUP', 'CANCELLED'],
  READY_FOR_PICKUP: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['DELIVERED', 'DISPUTED'],
  DELIVERED: ['COMPLETED', 'DISPUTED'],
  COMPLETED: ['DISPUTED'],
  REJECTED: [],
  CANCELLED: [],
  EXPIRED: [],
  DISPUTED: [],
};

@Injectable()
export class CommercialOrdersService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService
  ) {}

  // ==========================================================================
  // PURE HELPERS: UNITS, EXACT DECIMAL INR ARITHMETIC, AUDIT & NOTIFICATIONS
  // ==========================================================================
  private toIsoTimestamp(value: string | Date | null | undefined): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
  }

  private toIsoDate(value: string | Date | null | undefined): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  }

  private assertUuid(id: string | undefined | null, label: string): string {
    const trimmed = (id ?? '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `The provided ${label} is invalid.`,
      });
    }
    return trimmed;
  }

  private normalizeQuantity(
    quantity: number,
    unit: MarketplaceQuantityUnit
  ): {
    readonly unitDimension: MarketplaceUnitDimension;
    readonly normalizedBaseMilli: number;
  } {
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100_000_000) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_QUANTITY',
        title: 'Invalid Quantity',
        farmerFriendlyDetail: 'Quantity must be a positive number.',
      });
    }
    if (!VALID_UNITS.has(unit)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_UNIT',
        title: 'Unsupported Measurement Unit',
        farmerFriendlyDetail: `Measurement unit "${String(unit)}" is not supported.`,
      });
    }
    if (unit === 'GRAM' || unit === 'KG' || unit === 'QUINTAL' || unit === 'METRIC_TONNE') {
      return {
        unitDimension: 'WEIGHT_MASS',
        normalizedBaseMilli: Math.round(quantity * WEIGHT_MILLI[unit]),
      };
    }
    if (unit === 'MILLILITRE' || unit === 'LITRE') {
      return {
        unitDimension: 'VOLUME',
        normalizedBaseMilli: Math.round(quantity * VOLUME_MILLI[unit]),
      };
    }
    return {
      unitDimension: 'COUNT_CONTAINER',
      normalizedBaseMilli: Math.round(quantity * 1_000),
    };
  }

  private roundInr(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  /**
   * Exact INR subtotal & total calculation in paise-safe arithmetic.
   * Never auto-assumes GST or taxes; only includes explicitly agreed charges.
   */
  public calculateCommercialTotalsInr(params: {
    readonly quantity: number;
    readonly unit: MarketplaceQuantityUnit;
    readonly unitPriceInr: number;
    readonly priceBasis: MarketplacePriceUnit;
    readonly deliveryChargesInr?: number;
    readonly taxOrOtherChargesInr?: number;
    readonly taxOrOtherChargesLabel?: string | null;
  }): {
    readonly unitDimension: MarketplaceUnitDimension;
    readonly normalizedBaseMilli: number;
    readonly subtotalInr: number;
    readonly deliveryChargesInr: number;
    readonly taxOrOtherChargesInr: number;
    readonly totalValueInr: number;
  } {
    if (!Number.isFinite(params.unitPriceInr) || params.unitPriceInr <= 0 || params.unitPriceInr > 100_000_000) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_PRICE',
        title: 'Invalid Price',
        farmerFriendlyDetail: 'Price must be greater than ₹0.',
      });
    }
    if (!VALID_PRICE_BASIS.has(params.priceBasis)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_PRICE_BASIS',
        title: 'Unsupported Price Basis',
        farmerFriendlyDetail: `Price basis "${String(params.priceBasis)}" is not supported.`,
      });
    }

    const delivery = this.roundInr(params.deliveryChargesInr ?? 0);
    const taxOther = this.roundInr(params.taxOrOtherChargesInr ?? 0);
    if (!Number.isFinite(delivery) || delivery < 0 || !Number.isFinite(taxOther) || taxOther < 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_CHARGES',
        title: 'Invalid Charges',
        farmerFriendlyDetail: 'Delivery and other agreed charges cannot be negative.',
      });
    }
    if (taxOther > 0 && !(params.taxOrOtherChargesLabel ?? '').trim()) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_TAX_OR_CHARGE_LABEL_REQUIRED',
        title: 'Charge Description Required',
        farmerFriendlyDetail:
          'When specifying taxes or other charges, explicitly label what the charge covers.',
      });
    }

    const { unitDimension, normalizedBaseMilli } = this.normalizeQuantity(
      params.quantity,
      params.unit
    );

    let billingUnits = params.quantity;
    if (params.priceBasis === 'PER_LOT') {
      billingUnits = 1;
    } else if (
      params.priceBasis === 'PER_GRAM' ||
      params.priceBasis === 'PER_KG' ||
      params.priceBasis === 'PER_QUINTAL' ||
      params.priceBasis === 'PER_METRIC_TONNE'
    ) {
      if (unitDimension !== 'WEIGHT_MASS') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INCOMPATIBLE_UNIT_AND_PRICE_BASIS',
          title: 'Unit & Price Basis Mismatch',
          farmerFriendlyDetail: `Cannot price a ${params.unit} quantity using ${params.priceBasis}.`,
        });
      }
      const basisMilli =
        params.priceBasis === 'PER_GRAM'
          ? WEIGHT_MILLI.GRAM
          : params.priceBasis === 'PER_KG'
            ? WEIGHT_MILLI.KG
            : params.priceBasis === 'PER_QUINTAL'
              ? WEIGHT_MILLI.QUINTAL
              : WEIGHT_MILLI.METRIC_TONNE;
      billingUnits = normalizedBaseMilli / basisMilli;
    } else if (params.priceBasis === 'PER_LITRE') {
      if (unitDimension !== 'VOLUME') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INCOMPATIBLE_UNIT_AND_PRICE_BASIS',
          title: 'Unit & Price Basis Mismatch',
          farmerFriendlyDetail: `Cannot price a ${params.unit} quantity using PER_LITRE.`,
        });
      }
      billingUnits = normalizedBaseMilli / VOLUME_MILLI.LITRE;
    } else if (params.priceBasis === 'PER_CRATE' || params.priceBasis === 'PER_PIECE_UNIT') {
      if (unitDimension !== 'COUNT_CONTAINER') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INCOMPATIBLE_UNIT_AND_PRICE_BASIS',
          title: 'Unit & Price Basis Mismatch',
          farmerFriendlyDetail: `Cannot price a ${params.unit} quantity using ${params.priceBasis}.`,
        });
      }
      billingUnits = params.quantity;
    }

    const unitPricePaise = Math.round(params.unitPriceInr * 100);
    const subtotalPaise = Math.round(billingUnits * unitPricePaise);
    const deliveryPaise = Math.round(delivery * 100);
    const taxOtherPaise = Math.round(taxOther * 100);
    const totalPaise = subtotalPaise + deliveryPaise + taxOtherPaise;

    if (subtotalPaise <= 0 || totalPaise <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_TOTAL_VALUE',
        title: 'Invalid Commercial Total',
        farmerFriendlyDetail: 'Calculated order subtotal must be greater than ₹0.00.',
      });
    }

    return {
      unitDimension,
      normalizedBaseMilli,
      subtotalInr: subtotalPaise / 100,
      deliveryChargesInr: deliveryPaise / 100,
      taxOrOtherChargesInr: taxOtherPaise / 100,
      totalValueInr: totalPaise / 100,
    };
  }

  private emptySlot<T>(): T | null {
    return null;
  }

  private getConfiguredModeratorPhones(): ReadonlySet<string> {
    const raw = process.env.MARKETPLACE_MODERATOR_PHONES?.trim() ?? '';
    if (!raw) return new Set();
    return new Set(
      raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
    );
  }

  private async isPlatformAdmin(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<boolean> {
    const res = await tx.query<{ phone_e164: string }>(
      `SELECT phone_e164 FROM public.user_accounts WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const phone = res.rows[0]?.phone_e164;
    return !!phone && this.getConfiguredModeratorPhones().has(phone);
  }

  private async verifyActorDisplayName(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<{ displayName: string; primaryRole: string; phoneE164: string }> {
    const res = await tx.query<{
      display_name: string;
      primary_role: string;
      phone_e164: string;
    }>(
      `SELECT display_name, primary_role, phone_e164
       FROM public.user_accounts
       WHERE tenant_id = $1 AND id = $2
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_ACTOR_NOT_FOUND',
        title: 'Account Session Invalid',
        farmerFriendlyDetail: 'Please sign in again to continue.',
      });
    }
    return {
      displayName: row.display_name,
      primaryRole: row.primary_role,
      phoneE164: row.phone_e164,
    };
  }

  private async resolveActiveBuyerProfile(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    buyerProfileId?: string
  ): Promise<{
    readonly id: string;
    readonly full_name: string;
    readonly business_name: string | null;
    readonly public_display_id: string;
  }> {
    const params: unknown[] = [actor.tenantId];
    let sql = `
      SELECT id, full_name, business_name, public_display_id
      FROM public.buyer_profiles
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND profile_status = 'ACTIVE'`;
    if (buyerProfileId && UUID_REGEX.test(buyerProfileId.trim())) {
      params.push(buyerProfileId.trim());
      sql += ` AND id = $2`;
    } else {
      sql += ` ORDER BY is_default DESC, created_at ASC LIMIT 1`;
    }
    const res = await tx.query<{
      id: string;
      full_name: string;
      business_name: string | null;
      public_display_id: string;
    }>(sql, params);
    const profile = res.rows[0];
    if (!profile) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_ACTIVE_BUYER_PROFILE_REQUIRED',
        title: 'Buyer Profile Required',
        farmerFriendlyDetail:
          'You need an active Buyer profile to submit RFQs, negotiate quotations, or place orders.',
      });
    }
    return profile;
  }

  private async assertFarmerCanOperateFarm(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string
  ): Promise<void> {
    const membershipRes = await tx.query<{
      membership_role: string;
      can_manage_farms: boolean;
      status: string;
    }>(
      `SELECT membership_role, can_manage_farms, status
       FROM public.tenant_memberships
       WHERE tenant_id = $1 AND user_id = $2
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const membership = membershipRes.rows[0];
    if (
      !membership ||
      membership.status !== 'ACTIVE' ||
      membership.membership_role === 'BUYER'
    ) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FARMER_PERMISSION_REQUIRED',
        title: 'Farmer Permission Required',
        farmerFriendlyDetail:
          'Only authorized farmers or farm managers can perform commercial seller actions.',
      });
    }

    const farmRes = await tx.query<{
      id: string;
      primary_owner_user_id: string | null;
      primary_operator_user_id: string | null;
    }>(
      `SELECT id, primary_owner_user_id, primary_operator_user_id
       FROM public.farms
       WHERE tenant_id = $1 AND id = $2 AND farm_status <> 'ARCHIVED'
       LIMIT 1`,
      [actor.tenantId, farmId]
    );
    const farm = farmRes.rows[0];
    if (!farm) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FARM_ACCESS_DENIED',
        title: 'Farm Access Denied',
        farmerFriendlyDetail: 'You do not have permission to act on behalf of this farm.',
      });
    }

    const isOwnerOrOp =
      farm.primary_owner_user_id === actor.userId ||
      farm.primary_operator_user_id === actor.userId ||
      membership.can_manage_farms;
    if (!isOwnerOrOp) {
      const assignRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.farm_management_assignments
         WHERE tenant_id = $1 AND farm_id = $2 AND user_id = $3 AND assignment_status = 'ACTIVE'
         LIMIT 1`,
        [actor.tenantId, farmId, actor.userId]
      );
      if (assignRes.rows.length === 0) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FARM_ASSIGNMENT_REQUIRED',
          title: 'Farm Authorization Required',
          farmerFriendlyDetail:
            'Your account is not assigned to manage commercial orders for this farm.',
        });
      }
    }
  }

  private async recordAuditEvent(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly actorUserId: string;
      readonly entityType: string;
      readonly entityId: string;
      readonly actionType: string;
      readonly payload: Record<string, unknown>;
      readonly summaryText?: string;
    }
  ): Promise<void> {
    const eventId = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload);
    const summaryText = (
      params.summaryText ??
      `${params.actionType} on ${params.entityType} (${params.entityId})`
    ).slice(0, 500);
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
        summaryText,
        payloadJson,
        eventSha256,
      ]
    );
  }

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
    const channelStatus: Record<string, unknown> = { inApp: 'PERSISTED' };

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

  private async resolveListingForRfq(
    listingId: string
  ): Promise<ResolvedListingForRfqRow> {
    const res = await this.db.queryAsAppUser<ResolvedListingForRfqRow>(
      `SELECT * FROM public.app_gc09_resolve_listing_for_rfq($1::UUID)`,
      [listingId]
    );
    const row = res.rows[0];
    if (!row || row.deleted_at) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_LISTING_NOT_FOUND',
        title: 'Listing Not Found',
        farmerFriendlyDetail: 'The selected marketplace listing is no longer available.',
      });
    }
    return row;
  }

  // ==========================================================================
  // 1. BUYER REQUEST FOR QUOTATION (RFQ)
  // ==========================================================================
  public async createRfq(
    actor: RequestActorContext,
    dto: CreateRfqRequestDto
  ): Promise<MarketplaceRfqDetailDto> {
    const listingId = this.assertUuid(dto.listingId, 'listingId');
    const message = (dto.buyerMessage ?? '').trim();
    if (!message || message.length < 3 || message.length > 2000) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_RFQ_MESSAGE',
        title: 'Message Required',
        farmerFriendlyDetail:
          'Please enter a clear message (3–2000 characters) for your Request for Quotation.',
      });
    }

    if (dto.voiceAssistedEntry && !dto.voiceConfirmedByActor) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_VOICE_CONFIRMATION_REQUIRED',
        title: 'Confirm Voice Message',
        farmerFriendlyDetail:
          'Please review and confirm your voice-entered text before submitting.',
      });
    }

    const listing = await this.resolveListingForRfq(listingId);
    if (listing.listing_status !== 'PUBLISHED') {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_LISTING_NOT_PUBLISHED',
        title: 'Listing Unavailable',
        farmerFriendlyDetail:
          'RFQs can only be created for currently published produce listings.',
      });
    }

    const { unitDimension, normalizedBaseMilli } = this.normalizeQuantity(
      dto.requiredQuantity,
      dto.unit
    );

    if (unitDimension !== listing.unit_dimension) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_UNIT_DIMENSION_MISMATCH',
        title: 'Incompatible Unit',
        farmerFriendlyDetail: `This listing is measured in ${listing.unit}. Please choose a matching unit.`,
      });
    }

    const availableUnreserved = Number(listing.available_unreserved_milli);
    if (normalizedBaseMilli > availableUnreserved) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_QUANTITY_EXCEEDS_AVAILABLE',
        title: 'Quantity Exceeds Available Stock',
        farmerFriendlyDetail:
          'Requested quantity exceeds the current unreserved available quantity on this listing.',
      });
    }

    const deliveryPreference: MarketplaceDeliveryOption =
      dto.deliveryPreference && VALID_DELIVERY_OPTIONS.has(dto.deliveryPreference)
        ? dto.deliveryPreference
        : listing.delivery_option;

    if (
      dto.preferredFulfilmentDate &&
      !ISO_DATE_REGEX.test(dto.preferredFulfilmentDate.trim())
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_DATE',
        title: 'Invalid Date',
        farmerFriendlyDetail: 'Preferred delivery/pickup date must be in YYYY-MM-DD format.',
      });
    }

    const validUntil = dto.validUntilIso
      ? new Date(dto.validUntilIso)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(validUntil.getTime()) || validUntil.getTime() <= Date.now()) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_VALIDITY_DEADLINE',
        title: 'Invalid Validity Date',
        farmerFriendlyDetail: 'RFQ validity/response deadline must be in the future.',
      });
    }

    let sourceEnquiryId: string | null = null;
    if (dto.sourceEnquiryId) {
      sourceEnquiryId = this.assertUuid(dto.sourceEnquiryId, 'sourceEnquiryId');
    }

    const rfqStatus: RfqStatus = dto.saveAsDraft ? 'DRAFT' : 'OPEN';
    const clientRfqId =
      (dto.clientRfqId ?? '').trim().slice(0, 96) || `rfq_${generateUuidV7()}`;

    let isNew = false;
    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const buyerProfile = await this.resolveActiveBuyerProfile(
        tx,
        actor,
        dto.buyerProfileId
      );

      if (listing.farmer_tenant_id === actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_SELF_TRADING_NOT_ALLOWED',
          title: 'Cannot Create RFQ on Own Listing',
          farmerFriendlyDetail:
            'You cannot submit an RFQ against a listing belonging to your own workspace.',
        });
      }

      // Idempotency check
      const existingRes = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs
         WHERE buyer_tenant_id = $1 AND buyer_profile_id = $2 AND client_rfq_id = $3
           AND deleted_at IS NULL
         LIMIT 1`,
        [actor.tenantId, buyerProfile.id, clientRfqId]
      );
      if (existingRes.rows[0]) {
        return this.hydrateRfqDetail(tx, existingRes.rows[0], listing, buyerProfile);
      }

      if (sourceEnquiryId) {
        const enqCheck = await tx.query<{ id: string }>(
          `SELECT id FROM public.marketplace_enquiries
           WHERE id = $1 AND buyer_tenant_id = $2 AND listing_id = $3 AND deleted_at IS NULL
           LIMIT 1`,
          [sourceEnquiryId, actor.tenantId, listingId]
        );
        if (!enqCheck.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SOURCE_ENQUIRY_NOT_FOUND',
            title: 'Linked Enquiry Not Found',
            farmerFriendlyDetail: 'The referenced enquiry does not match this buyer or listing.',
          });
        }
      }

      const rfqId = generateUuidV7();
      const shortHex = rfqId.replace(/-/g, '').slice(-6).toUpperCase();
      const rfqCode = `RFQ-${shortHex}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'RFQ', rfqId);

      const insertRes = await tx.query<RfqRow>(
        `INSERT INTO public.marketplace_rfqs (
          id, rfq_code, public_display_id, client_rfq_id,
          listing_id, listing_public_display_id, enquiry_id,
          farmer_tenant_id, farm_id, land_parcel_id, plot_id,
          crop_cycle_id, harvest_id, produce_lot_id,
          buyer_tenant_id, buyer_profile_id, buyer_user_id,
          listing_title_snapshot, crop_name_snapshot, variety_seed_name_snapshot,
          required_quantity, unit, unit_dimension, normalized_base_milli,
          target_price_inr, target_price_unit, preferred_fulfilment_date,
          delivery_preference, delivery_location_label,
          quality_requirements, additional_specifications, buyer_message,
          valid_until, voice_assisted_entry, voice_confirmed_by_actor, rfq_status
        ) VALUES (
          $1, $2, $3, $4,
          $5, $6, $7,
          $8, $9, $10, $11,
          $12, $13, $14,
          $15, $16, $17,
          $18, $19, $20,
          $21, $22, $23, $24,
          $25, $26, $27,
          $28, $29,
          $30, $31, $32,
          $33, $34, $35, $36
        ) RETURNING *`,
        [
          rfqId,
          rfqCode,
          publicDisplayId,
          clientRfqId,
          listing.listing_id,
          listing.listing_public_display_id,
          sourceEnquiryId,
          listing.farmer_tenant_id,
          listing.farm_id,
          listing.land_parcel_id,
          listing.plot_id,
          listing.crop_cycle_id,
          listing.harvest_id,
          listing.produce_lot_id,
          actor.tenantId,
          buyerProfile.id,
          actor.userId,
          listing.display_title,
          listing.crop_name,
          listing.variety_seed_name,
          dto.requiredQuantity,
          dto.unit,
          unitDimension,
          normalizedBaseMilli,
          dto.targetPriceInr ?? null,
          dto.targetPriceInr ? (dto.targetPriceUnit ?? listing.price_unit) : null,
          dto.preferredFulfilmentDate?.trim() || null,
          deliveryPreference,
          dto.deliveryLocationLabel?.trim() || null,
          dto.qualityRequirements?.trim() || null,
          dto.additionalSpecifications?.trim() || null,
          message,
          validUntil.toISOString(),
          Boolean(dto.voiceAssistedEntry),
          Boolean(dto.voiceConfirmedByActor),
          rfqStatus,
        ]
      );

      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, previous_terms_json, proposed_terms_json,
          comment_text, voice_assisted_entry
        ) VALUES ($1, $2, NULL, NULL, NULL, $3, $4, 'BUYER', $5, $6, 'RFQ_CREATED', $7, NULL, $8::jsonb, $9, $10)`,
        [
          generateUuidV7(),
          rfqId,
          listing.farmer_tenant_id,
          actor.tenantId,
          actor.userId,
          buyerProfile.full_name,
          rfqStatus,
          JSON.stringify({
            requiredQuantity: dto.requiredQuantity,
            unit: dto.unit,
            targetPriceInr: dto.targetPriceInr ?? null,
            targetPriceUnit: dto.targetPriceUnit ?? listing.price_unit,
            deliveryPreference,
            validUntil: validUntil.toISOString(),
          }),
          message,
          Boolean(dto.voiceAssistedEntry),
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_RFQ',
        entityId: rfqId,
        actionType: rfqStatus === 'DRAFT' ? 'RFQ_DRAFT_CREATED' : 'RFQ_SUBMITTED',
        payload: {
          rfqCode,
          listingId: listing.listing_id,
          produceLotId: listing.produce_lot_id,
          requiredQuantity: dto.requiredQuantity,
          unit: dto.unit,
          inventoryReserved: false,
        },
      });

      isNew = true;
      return this.hydrateRfqDetail(tx, insertRes.rows[0], listing, buyerProfile, {
        code: rfqStatus === 'DRAFT' ? 'RFQ_DRAFT_SAVED' : 'RFQ_CREATED_SUCCESS',
        locale: actor.locale,
      });
    });

    if (isNew && rfqStatus === 'OPEN') {
      await this.emitCrossPartyNotification({
        recipientTenantId: listing.farmer_tenant_id,
        recipientUserId: listing.primary_farmer_user_id,
        recipientRole: 'FARMER',
        notificationType: 'RFQ_CREATED',
        entityType: 'MARKETPLACE_RFQ',
        entityId: detail.id,
        titleKey: 'notif.rfq_created.title',
        bodyKey: 'notif.rfq_created.body',
        localizedTitle: {
          en: `New RFQ ${detail.rfqCode} for ${listing.crop_name}`,
          hi: `${listing.crop_name} के लिए नया कोटेशन अनुरोध (${detail.rfqCode})`,
          mr: `${listing.crop_name} साठी नवीन कोटेशन विनंती (${detail.rfqCode})`,
        },
        localizedBody: {
          en: `A buyer requested a quotation for ${detail.requiredQuantity} ${detail.unit}. Open Marketplace to respond.`,
          hi: `एक खरीदार ने ${detail.requiredQuantity} ${detail.unit} के लिए कोटेशन मांगा है।`,
          mr: `एका खरेदीदाराने ${detail.requiredQuantity} ${detail.unit} साठी कोटेशन मागवले आहे.`,
        },
        previewText: `New RFQ ${detail.rfqCode} · ${detail.requiredQuantity} ${detail.unit} ${listing.crop_name}`,
      });
    }

    return detail;
  }

  public async submitDraftRfq(
    actor: RequestActorContext,
    rfqId: string
  ): Promise<MarketplaceRfqDetailDto> {
    const id = this.assertUuid(rfqId, 'rfqId');
    let farmerNotify: { tenantId: string; userId: string; cropName: string; rfqCode: string; qty: number; unit: string } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id]
      );
      const rfq = res.rows[0];
      if (!rfq || rfq.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RFQ_NOT_FOUND',
          title: 'RFQ Not Found',
          farmerFriendlyDetail: 'The requested RFQ could not be found in your buyer account.',
        });
      }
      if (rfq.rfq_status !== 'DRAFT') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_RFQ_NOT_DRAFT',
          title: 'RFQ Already Submitted',
          farmerFriendlyDetail: 'Only draft RFQs can be submitted.',
        });
      }

      const listing = await this.resolveListingForRfq(rfq.listing_id);
      if (Number(rfq.normalized_base_milli) > Number(listing.available_unreserved_milli)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_QUANTITY_EXCEEDS_AVAILABLE',
          title: 'Quantity Exceeds Available Stock',
          farmerFriendlyDetail:
            'Requested quantity now exceeds the current unreserved available quantity on this listing.',
        });
      }

      const upd = await tx.query<RfqRow>(
        `UPDATE public.marketplace_rfqs
         SET rfq_status = 'OPEN', updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 RETURNING *`,
        [id]
      );
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_RFQ',
        entityId: id,
        actionType: 'RFQ_DRAFT_SUBMITTED',
        payload: { rfqCode: rfq.rfq_code },
      });

      farmerNotify = {
        tenantId: listing.farmer_tenant_id,
        userId: listing.primary_farmer_user_id,
        cropName: listing.crop_name,
        rfqCode: rfq.rfq_code,
        qty: Number(rfq.required_quantity),
        unit: rfq.unit,
      };
      return this.hydrateRfqDetail(tx, upd.rows[0], listing);
    });

    if (farmerNotify) {
      const n = farmerNotify;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'FARMER',
        notificationType: 'RFQ_CREATED',
        entityType: 'MARKETPLACE_RFQ',
        entityId: detail.id,
        titleKey: 'notif.rfq_created.title',
        bodyKey: 'notif.rfq_created.body',
        localizedTitle: {
          en: `New RFQ ${n.rfqCode} for ${n.cropName}`,
          hi: `${n.cropName} के लिए नया कोटेशन अनुरोध (${n.rfqCode})`,
          mr: `${n.cropName} साठी नवीन कोटेशन विनंती (${n.rfqCode})`,
        },
        localizedBody: {
          en: `A buyer submitted an RFQ for ${n.qty} ${n.unit}.`,
          hi: `एक खरीदार ने ${n.qty} ${n.unit} के लिए कोटेशन अनुरोध भेजा है।`,
          mr: `एका खरेदीदाराने ${n.qty} ${n.unit} साठी कोटेशन विनंती पाठवली आहे.`,
        },
        previewText: `New RFQ ${n.rfqCode} · ${n.qty} ${n.unit} ${n.cropName}`,
      });
    }

    return detail;
  }

  public async deleteDraftRfq(
    actor: RequestActorContext,
    rfqId: string
  ): Promise<{ readonly deleted: true; readonly rfqId: string }> {
    const id = this.assertUuid(rfqId, 'rfqId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id]
      );
      const rfq = res.rows[0];
      if (!rfq || rfq.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RFQ_NOT_FOUND',
          title: 'RFQ Not Found',
          farmerFriendlyDetail: 'Draft RFQ not found.',
        });
      }
      if (rfq.rfq_status !== 'DRAFT') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ONLY_DRAFT_RFQ_DELETABLE',
          title: 'Cannot Delete Submitted RFQ',
          farmerFriendlyDetail:
            'Only Draft RFQs can be deleted. Cancel an open RFQ instead to preserve commercial history.',
        });
      }
      await tx.query(
        `UPDATE public.marketplace_rfqs
         SET deleted_at = clock_timestamp(), updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1`,
        [id]
      );
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_RFQ',
        entityId: id,
        actionType: 'RFQ_DRAFT_DELETED',
        payload: { rfqCode: rfq.rfq_code },
      });
      return { deleted: true as const, rfqId: id };
    });
  }

  public async cancelRfq(
    actor: RequestActorContext,
    rfqId: string,
    dto: CancelRfqRequestDto
  ): Promise<MarketplaceRfqDetailDto> {
    const id = this.assertUuid(rfqId, 'rfqId');
    const reason = (dto.reason ?? '').trim();
    if (!reason || reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_CANCELLATION_REASON_REQUIRED',
        title: 'Reason Required',
        farmerFriendlyDetail: 'Please enter a reason to cancel this RFQ.',
      });
    }

    let notifyFarmer: { tenantId: string; userId: string; rfqCode: string } | null = this.emptySlot();
    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const res = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id]
      );
      const rfq = res.rows[0];
      if (!rfq || rfq.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RFQ_NOT_FOUND',
          title: 'RFQ Not Found',
          farmerFriendlyDetail: 'Only the buyer who created this RFQ can cancel it.',
        });
      }
      if (!['DRAFT', 'OPEN', 'QUOTED', 'NEGOTIATING'].includes(rfq.rfq_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_RFQ_CANNOT_BE_CANCELLED',
          title: 'RFQ Cannot Be Cancelled',
          farmerFriendlyDetail: `An RFQ in status ${rfq.rfq_status} cannot be cancelled.`,
        });
      }

      const upd = await tx.query<RfqRow>(
        `UPDATE public.marketplace_rfqs
         SET rfq_status = 'CANCELLED',
             cancelled_at = clock_timestamp(),
             cancel_reason = $2,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1 RETURNING *`,
        [id, reason]
      );

      // Withdraw any open unaccepted quotations on this RFQ
      await tx.query(
        `UPDATE public.marketplace_quotations
         SET quotation_status = 'WITHDRAWN',
             withdrawn_at = clock_timestamp(),
             status_reason = $2,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE rfq_id = $1 AND quotation_status IN ('DRAFT', 'SENT', 'COUNTERED')`,
        [id, `Closed due to buyer RFQ cancellation: ${reason}`]
      );

      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, comment_text
        ) VALUES ($1, $2, NULL, NULL, NULL, $3, $4, 'BUYER', $5, $6, 'RFQ_CANCELLED', 'CANCELLED', $7)`,
        [
          generateUuidV7(),
          id,
          rfq.farmer_tenant_id,
          rfq.buyer_tenant_id,
          actor.userId,
          actorInfo.displayName,
          reason,
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_RFQ',
        entityId: id,
        actionType: 'RFQ_CANCELLED',
        payload: { rfqCode: rfq.rfq_code, reason },
      });

      const listing = await this.resolveListingForRfq(rfq.listing_id);
      if (rfq.rfq_status !== 'DRAFT') {
        notifyFarmer = {
          tenantId: listing.farmer_tenant_id,
          userId: listing.primary_farmer_user_id,
          rfqCode: rfq.rfq_code,
        };
      }
      return this.hydrateRfqDetail(tx, upd.rows[0], listing);
    });

    if (notifyFarmer) {
      const n = notifyFarmer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'FARMER',
        notificationType: 'RFQ_CANCELLED',
        entityType: 'MARKETPLACE_RFQ',
        entityId: detail.id,
        titleKey: 'notif.rfq_cancelled.title',
        bodyKey: 'notif.rfq_cancelled.body',
        localizedTitle: {
          en: `RFQ ${n.rfqCode} Cancelled by Buyer`,
          hi: `खरीदार ने RFQ ${n.rfqCode} रद्द कर दिया`,
          mr: `खरेदीदाराने RFQ ${n.rfqCode} रद्द केले`,
        },
        localizedBody: {
          en: `Buyer cancelled RFQ ${n.rfqCode}. No produce inventory was reserved.`,
          hi: `खरीदार ने RFQ ${n.rfqCode} रद्द कर दिया। कोई स्टॉक आरक्षित नहीं किया गया था।`,
          mr: `खरेदीदाराने RFQ ${n.rfqCode} रद्द केले. कोणताही साठा राखीव ठेवला नव्हता.`,
        },
        previewText: `RFQ ${n.rfqCode} cancelled by buyer`,
      });
    }

    return detail;
  }

  public async listRfqs(
    actor: RequestActorContext,
    filters: {
      readonly role: 'BUYER' | 'FARMER';
      readonly buyerProfileId?: string;
      readonly status?: RfqStatus | 'ALL';
      readonly search?: string;
      readonly includeArchived?: boolean;
    }
  ): Promise<RfqListResponseDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let where =
        filters.role === 'BUYER'
          ? `buyer_tenant_id = $1 AND deleted_at IS NULL`
          : `farmer_tenant_id = $1 AND deleted_at IS NULL AND rfq_status <> 'DRAFT'`;

      if (filters.role === 'BUYER' && filters.buyerProfileId && UUID_REGEX.test(filters.buyerProfileId)) {
        params.push(filters.buyerProfileId);
        where += ` AND buyer_profile_id = $${params.length}`;
      }
      if (!filters.includeArchived) {
        where +=
          filters.role === 'BUYER'
            ? ` AND archived_by_buyer = FALSE`
            : ` AND archived_by_farmer = FALSE`;
      }
      if (filters.search && filters.search.trim()) {
        params.push(`%${filters.search.trim()}%`);
        where += ` AND (rfq_code ILIKE $${params.length} OR public_display_id ILIKE $${params.length} OR crop_name_snapshot ILIKE $${params.length} OR listing_title_snapshot ILIKE $${params.length})`;
      }

      const allRes = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs WHERE ${where} ORDER BY created_at DESC LIMIT 200`,
        params
      );

      const summary = {
        total: allRes.rows.length,
        draftCount: 0,
        openCount: 0,
        quotedCount: 0,
        negotiatingCount: 0,
        acceptedCount: 0,
        cancelledCount: 0,
        expiredCount: 0,
      };
      for (const r of allRes.rows) {
        if (r.rfq_status === 'DRAFT') summary.draftCount += 1;
        else if (r.rfq_status === 'OPEN') summary.openCount += 1;
        else if (r.rfq_status === 'QUOTED') summary.quotedCount += 1;
        else if (r.rfq_status === 'NEGOTIATING') summary.negotiatingCount += 1;
        else if (r.rfq_status === 'ACCEPTED') summary.acceptedCount += 1;
        else if (r.rfq_status === 'CANCELLED') summary.cancelledCount += 1;
        else if (r.rfq_status === 'EXPIRED') summary.expiredCount += 1;
      }

      const filteredRows =
        filters.status && filters.status !== 'ALL'
          ? allRes.rows.filter((r) => r.rfq_status === filters.status)
          : allRes.rows;

      const items: MarketplaceRfqDetailDto[] = [];
      for (const row of filteredRows) {
        items.push(await this.hydrateRfqDetail(tx, row));
      }

      return { items, totalCount: items.length, summary };
    });
  }

  public async getRfqDetail(
    actor: RequestActorContext,
    rfqId: string
  ): Promise<MarketplaceRfqDetailDto> {
    const id = this.assertUuid(rfqId, 'rfqId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
        [id]
      );
      const rfq = res.rows[0];
      if (
        !rfq ||
        (rfq.buyer_tenant_id !== actor.tenantId && rfq.farmer_tenant_id !== actor.tenantId)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_RFQ_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to view this RFQ.',
        });
      }
      if (rfq.rfq_status === 'DRAFT' && rfq.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_RFQ_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Draft RFQs are visible only to the buyer.',
        });
      }
      return this.hydrateRfqDetail(tx, rfq);
    });
  }

  private async hydrateRfqDetail(
    tx: TenantTransactionClient,
    rfq: RfqRow,
    resolvedListing?: ResolvedListingForRfqRow,
    resolvedBuyer?: { full_name: string; business_name: string | null; public_display_id: string },
    feedbackOpts?: { code: string; locale?: SupportedFarmerLocale }
  ): Promise<MarketplaceRfqDetailDto> {
    const listing = resolvedListing ?? (await this.resolveListingForRfq(rfq.listing_id));

    let buyerDisplayName = resolvedBuyer?.full_name ?? 'Buyer';
    let buyerBusinessName = resolvedBuyer?.business_name ?? null;
    let buyerPublicDisplayId = resolvedBuyer?.public_display_id ?? '';

    if (!resolvedBuyer) {
      const bpRes = await tx.query<{
        full_name: string;
        business_name: string | null;
        public_display_id: string;
      }>(
        `SELECT full_name, business_name, public_display_id
         FROM public.app_gc09_buyer_public_summary($1::UUID, $2::UUID, public.app_current_tenant_id())`,
        [rfq.buyer_profile_id, rfq.id]
      );
      if (bpRes.rows[0]) {
        buyerDisplayName = bpRes.rows[0].full_name;
        buyerBusinessName = bpRes.rows[0].business_name;
        buyerPublicDisplayId = bpRes.rows[0].public_display_id;
      }
    }

    const qtnRes = await tx.query<{
      id: string;
      quotation_status: QuotationStatus;
    }>(
      `SELECT id, quotation_status
       FROM public.marketplace_quotations
       WHERE rfq_id = $1
       ORDER BY created_at DESC`,
      [rfq.id]
    );

    return {
      id: rfq.id,
      rfqCode: rfq.rfq_code,
      publicDisplayId: rfq.public_display_id,
      clientRfqId: rfq.client_rfq_id,
      listingId: rfq.listing_id,
      listingPublicDisplayId: rfq.listing_public_display_id,
      enquiryId: rfq.enquiry_id,
      produceLotId: rfq.produce_lot_id,
      farmId: rfq.farm_id,
      buyerProfileId: rfq.buyer_profile_id,
      listingTitleSnapshot: rfq.listing_title_snapshot,
      cropNameSnapshot: rfq.crop_name_snapshot,
      varietySeedNameSnapshot: rfq.variety_seed_name_snapshot,
      requiredQuantity: Number(rfq.required_quantity),
      unit: rfq.unit,
      unitDimension: rfq.unit_dimension,
      normalizedBaseMilli: Number(rfq.normalized_base_milli),
      targetPriceInr: rfq.target_price_inr !== null ? Number(rfq.target_price_inr) : null,
      targetPriceUnit: rfq.target_price_unit,
      preferredFulfilmentDate: this.toIsoDate(rfq.preferred_fulfilment_date),
      deliveryPreference: rfq.delivery_preference,
      deliveryLocationLabel: rfq.delivery_location_label,
      qualityRequirements: rfq.quality_requirements,
      additionalSpecifications: rfq.additional_specifications,
      buyerMessage: rfq.buyer_message,
      validUntil: this.toIsoTimestamp(rfq.valid_until) ?? new Date().toISOString(),
      voiceAssistedEntry: rfq.voice_assisted_entry,
      voiceConfirmedByActor: rfq.voice_confirmed_by_actor,
      rfqStatus: rfq.rfq_status,
      cancelledAt: this.toIsoTimestamp(rfq.cancelled_at),
      cancelReason: rfq.cancel_reason,
      archivedByBuyer: rfq.archived_by_buyer,
      archivedByFarmer: rfq.archived_by_farmer,
      buyerDisplayName,
      buyerBusinessName,
      buyerPublicDisplayId,
      farmerDisplayName: listing.farmer_display_name,
      farmDisplayAlias: listing.farm_display_alias,
      pickupLocationLabel: listing.pickup_location_label,
      quotationCount: qtnRes.rows.length,
      latestQuotationId: qtnRes.rows[0]?.id ?? null,
      latestQuotationStatus: qtnRes.rows[0]?.quotation_status ?? null,
      createdAt: this.toIsoTimestamp(rfq.created_at) ?? new Date().toISOString(),
      updatedAt: this.toIsoTimestamp(rfq.updated_at) ?? new Date().toISOString(),
      version: rfq.version,
      feedback: feedbackOpts
        ? buildFarmerFeedback(feedbackOpts.code, feedbackOpts.locale ?? 'en')
        : undefined,
    };
  }

  // ==========================================================================
  // 2. FARMER QUOTATIONS & IMMUTABLE VERSIONED NEGOTIATION
  // ==========================================================================
  public async createQuotation(
    actor: RequestActorContext,
    dto: CreateQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const rfqId = this.assertUuid(dto.rfqId, 'rfqId');
    if (!VALID_QUALITY_GRADES.has(dto.qualityGrade)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_QUALITY_GRADE',
        title: 'Invalid Quality Grade',
        farmerFriendlyDetail: 'Please select a valid quality grade.',
      });
    }
    if (!VALID_DELIVERY_OPTIONS.has(dto.deliveryTerms)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_DELIVERY_TERMS',
        title: 'Invalid Delivery Terms',
        farmerFriendlyDetail: 'Please select valid pickup or delivery terms.',
      });
    }
    if (dto.voiceAssistedEntry && !dto.voiceConfirmedByActor) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_VOICE_CONFIRMATION_REQUIRED',
        title: 'Confirm Voice Message',
        farmerFriendlyDetail:
          'Please review and confirm your voice-entered quotation remarks before sending.',
      });
    }

    const validUntil = new Date(dto.validUntilIso);
    if (Number.isNaN(validUntil.getTime()) || validUntil.getTime() <= Date.now()) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_QUOTATION_VALIDITY',
        title: 'Invalid Quotation Validity',
        farmerFriendlyDetail: 'Quotation validity date/time must be in the future.',
      });
    }

    const calc = this.calculateCommercialTotalsInr({
      quantity: dto.offeredQuantity,
      unit: dto.unit,
      unitPriceInr: dto.unitPriceInr,
      priceBasis: dto.priceBasis,
      deliveryChargesInr: dto.deliveryChargesInr,
      taxOrOtherChargesInr: dto.taxOrOtherChargesInr,
      taxOrOtherChargesLabel: dto.taxOrOtherChargesLabel,
    });

    const quotationStatus: QuotationStatus = dto.saveAsDraft ? 'DRAFT' : 'SENT';
    const clientQuotationId =
      (dto.clientQuotationId ?? '').trim().slice(0, 96) ||
      `qtn_${generateUuidV7()}`;

    let notifyBuyer: {
      tenantId: string;
      userId: string;
      quotationCode: string;
      cropName: string;
      totalValueInr: number;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);

      const rfqRes = await tx.query<RfqRow>(
        `SELECT * FROM public.marketplace_rfqs WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [rfqId]
      );
      const rfq = rfqRes.rows[0];
      if (!rfq || rfq.farmer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_RFQ_ACCESS',
          title: 'RFQ Access Denied',
          farmerFriendlyDetail:
            'Only the farmer who owns the listed produce can send a quotation for this RFQ.',
        });
      }

      await this.assertFarmerCanOperateFarm(tx, actor, rfq.farm_id);

      if (!['OPEN', 'QUOTED', 'NEGOTIATING'].includes(rfq.rfq_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_RFQ_NOT_OPEN_FOR_QUOTATION',
          title: 'RFQ Closed',
          farmerFriendlyDetail: `Cannot create a quotation for an RFQ in status ${rfq.rfq_status}.`,
        });
      }

      // Idempotency replay check
      const existingRes = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations
         WHERE farmer_tenant_id = $1 AND rfq_id = $2 AND client_quotation_id = $3
         LIMIT 1`,
        [actor.tenantId, rfqId, clientQuotationId]
      );
      if (existingRes.rows[0]) {
        return this.hydrateQuotationDetail(tx, existingRes.rows[0]);
      }

      const listing = await this.resolveListingForRfq(rfq.listing_id);
      if (calc.unitDimension !== listing.unit_dimension) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_UNIT_DIMENSION_MISMATCH',
          title: 'Unit Mismatch',
          farmerFriendlyDetail: `Offered quantity unit must match listing dimension (${listing.unit}).`,
        });
      }
      if (calc.normalizedBaseMilli > Number(listing.available_unreserved_milli)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_QUANTITY_EXCEEDS_AVAILABLE',
          title: 'Insufficient Available Quantity',
          farmerFriendlyDetail:
            'Offered quantity exceeds the current unreserved available quantity on this Produce Lot.',
        });
      }

      const quotationId = generateUuidV7();
      const versionId = generateUuidV7();
      const shortHex = quotationId.replace(/-/g, '').slice(-6).toUpperCase();
      const quotationCode = `QTN-${shortHex}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'QTN', quotationId);

      const proposedTerms = {
        versionNumber: 1,
        offeredQuantity: dto.offeredQuantity,
        unit: dto.unit,
        unitPriceInr: dto.unitPriceInr,
        priceBasis: dto.priceBasis,
        subtotalInr: calc.subtotalInr,
        deliveryChargesInr: calc.deliveryChargesInr,
        taxOrOtherChargesInr: calc.taxOrOtherChargesInr,
        taxOrOtherChargesLabel: dto.taxOrOtherChargesLabel?.trim() || null,
        totalValueInr: calc.totalValueInr,
        qualityGrade: dto.qualityGrade,
        qualityNotes: dto.qualityNotes?.trim() || null,
        deliveryTerms: dto.deliveryTerms,
        deliveryLocationLabel: dto.deliveryLocationLabel?.trim() || null,
        expectedFulfilmentDate: dto.expectedFulfilmentDate?.trim() || null,
        validUntil: validUntil.toISOString(),
        remarks: dto.farmerRemarks?.trim() || null,
      };

      const insertQtn = await tx.query<QuotationRow>(
        `INSERT INTO public.marketplace_quotations (
          id, quotation_code, public_display_id, client_quotation_id,
          rfq_id, listing_id, produce_lot_id,
          farmer_tenant_id, farmer_farm_id, farmer_user_id,
          buyer_tenant_id, buyer_profile_id, buyer_user_id,
          current_version_number, current_version_id,
          offered_quantity, unit, unit_dimension, normalized_base_milli,
          unit_price_inr, price_basis, subtotal_inr, delivery_charges_inr,
          tax_or_other_charges_inr, tax_or_other_charges_label, total_value_inr,
          quality_grade, quality_notes, delivery_terms, delivery_location_label,
          expected_fulfilment_date, valid_until, farmer_remarks,
          quotation_status, last_proposed_by_role, sent_at
        ) VALUES (
          $1, $2, $3, $4,
          $5, $6, $7,
          $8, $9, $10,
          $11, $12, $13,
          1, $14,
          $15, $16, $17, $18,
          $19, $20, $21, $22,
          $23, $24, $25,
          $26, $27, $28, $29,
          $30, $31, $32,
          $33::VARCHAR, 'FARMER', CASE WHEN $33::VARCHAR = 'SENT' THEN clock_timestamp() ELSE NULL END
        ) RETURNING *`,
        [
          quotationId,
          quotationCode,
          publicDisplayId,
          clientQuotationId,
          rfq.id,
          rfq.listing_id,
          rfq.produce_lot_id,
          rfq.farmer_tenant_id,
          rfq.farm_id,
          actor.userId,
          rfq.buyer_tenant_id,
          rfq.buyer_profile_id,
          rfq.buyer_user_id,
          versionId,
          dto.offeredQuantity,
          dto.unit,
          calc.unitDimension,
          calc.normalizedBaseMilli,
          dto.unitPriceInr,
          dto.priceBasis,
          calc.subtotalInr,
          calc.deliveryChargesInr,
          calc.taxOrOtherChargesInr,
          dto.taxOrOtherChargesLabel?.trim() || null,
          calc.totalValueInr,
          dto.qualityGrade,
          dto.qualityNotes?.trim() || null,
          dto.deliveryTerms,
          dto.deliveryLocationLabel?.trim() || null,
          dto.expectedFulfilmentDate?.trim() || null,
          validUntil.toISOString(),
          dto.farmerRemarks?.trim() || null,
          quotationStatus,
        ]
      );

      await tx.query(
        `INSERT INTO public.marketplace_quotation_versions (
          id, quotation_id, rfq_id, farmer_tenant_id, buyer_tenant_id,
          version_number, proposed_by_role, proposed_by_user_id, proposed_by_display_name,
          offered_quantity, unit, unit_dimension, normalized_base_milli,
          unit_price_inr, price_basis, subtotal_inr, delivery_charges_inr,
          tax_or_other_charges_inr, tax_or_other_charges_label, total_value_inr,
          quality_grade, quality_notes, delivery_terms, delivery_location_label,
          expected_fulfilment_date, valid_until, remarks,
          voice_assisted_entry, voice_confirmed_by_actor,
          previous_terms_json, proposed_terms_json, version_status
        ) VALUES (
          $1, $2, $3, $4, $5,
          1, 'FARMER', $6, $7,
          $8, $9, $10, $11,
          $12, $13, $14, $15,
          $16, $17, $18,
          $19, $20, $21, $22,
          $23, $24, $25,
          $26, $27,
          NULL, $28::jsonb, $29
        )`,
        [
          versionId,
          quotationId,
          rfq.id,
          rfq.farmer_tenant_id,
          rfq.buyer_tenant_id,
          actor.userId,
          actorInfo.displayName,
          dto.offeredQuantity,
          dto.unit,
          calc.unitDimension,
          calc.normalizedBaseMilli,
          dto.unitPriceInr,
          dto.priceBasis,
          calc.subtotalInr,
          calc.deliveryChargesInr,
          calc.taxOrOtherChargesInr,
          dto.taxOrOtherChargesLabel?.trim() || null,
          calc.totalValueInr,
          dto.qualityGrade,
          dto.qualityNotes?.trim() || null,
          dto.deliveryTerms,
          dto.deliveryLocationLabel?.trim() || null,
          dto.expectedFulfilmentDate?.trim() || null,
          validUntil.toISOString(),
          dto.farmerRemarks?.trim() || null,
          Boolean(dto.voiceAssistedEntry),
          Boolean(dto.voiceConfirmedByActor),
          JSON.stringify(proposedTerms),
          quotationStatus === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
        ]
      );

      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, previous_terms_json, proposed_terms_json,
          comment_text, voice_assisted_entry
        ) VALUES ($1, $2, $3, $4, 1, $5, $6, 'FARMER', $7, $8, $9, $10, NULL, $11::jsonb, $12, $13)`,
        [
          generateUuidV7(),
          rfq.id,
          quotationId,
          versionId,
          rfq.farmer_tenant_id,
          rfq.buyer_tenant_id,
          actor.userId,
          actorInfo.displayName,
          quotationStatus === 'DRAFT' ? 'QUOTATION_DRAFTED' : 'QUOTATION_SENT',
          quotationStatus,
          JSON.stringify(proposedTerms),
          dto.farmerRemarks?.trim() || 'Initial farmer quotation',
          Boolean(dto.voiceAssistedEntry),
        ]
      );

      if (quotationStatus === 'SENT') {
        await tx.query(
          `UPDATE public.marketplace_rfqs
           SET rfq_status = 'QUOTED', updated_at = clock_timestamp(), version = version + 1
           WHERE id = $1 AND rfq_status = 'OPEN'`,
          [rfq.id]
        );
        notifyBuyer = {
          tenantId: rfq.buyer_tenant_id,
          userId: rfq.buyer_user_id,
          quotationCode,
          cropName: rfq.crop_name_snapshot,
          totalValueInr: calc.totalValueInr,
        };
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: quotationId,
        actionType: quotationStatus === 'DRAFT' ? 'QUOTATION_DRAFTED' : 'QUOTATION_SENT',
        payload: {
          quotationCode,
          rfqId: rfq.id,
          versionNumber: 1,
          totalValueInr: calc.totalValueInr,
        },
      });

      return this.hydrateQuotationDetail(tx, insertQtn.rows[0]);
    });

    if (notifyBuyer) {
      const n = notifyBuyer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'BUYER',
        notificationType: 'QUOTATION_RECEIVED',
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: detail.id,
        titleKey: 'notif.quotation_received.title',
        bodyKey: 'notif.quotation_received.body',
        localizedTitle: {
          en: `Quotation ${n.quotationCode} Received`,
          hi: `कोटेशन ${n.quotationCode} प्राप्त हुआ`,
          mr: `कोटेशन ${n.quotationCode} प्राप्त झाले`,
        },
        localizedBody: {
          en: `Farmer sent a quotation for ${n.cropName} (₹${n.totalValueInr.toLocaleString('en-IN')}). Review to accept or counteroffer.`,
          hi: `किसान ने ${n.cropName} के लिए ₹${n.totalValueInr.toLocaleString('en-IN')} का कोटेशन भेजा है।`,
          mr: `शेतकऱ्याने ${n.cropName} साठी ₹${n.totalValueInr.toLocaleString('en-IN')} चे कोटेशन पाठवले आहे.`,
        },
        previewText: `Quotation ${n.quotationCode} · ₹${n.totalValueInr.toLocaleString('en-IN')} for ${n.cropName}`,
      });
    }

    return detail;
  }

  public async sendDraftQuotation(
    actor: RequestActorContext,
    quotationId: string
  ): Promise<MarketplaceQuotationDetailDto> {
    const id = this.assertUuid(quotationId, 'quotationId');
    let notifyBuyer: {
      tenantId: string;
      userId: string;
      quotationCode: string;
      totalValueInr: number;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const res = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const qtn = res.rows[0];
      if (!qtn || qtn.farmer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_QUOTATION_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the owning farmer can send this draft quotation.',
        });
      }
      await this.assertFarmerCanOperateFarm(tx, actor, qtn.farmer_farm_id);

      if (qtn.quotation_status !== 'DRAFT') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_QUOTATION_NOT_DRAFT',
          title: 'Quotation Already Sent',
          farmerFriendlyDetail: 'Only Draft quotations can be sent.',
        });
      }

      const upd = await tx.query<QuotationRow>(
        `UPDATE public.marketplace_quotations
         SET quotation_status = 'SENT',
             sent_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1 RETURNING *`,
        [id]
      );
      if (qtn.current_version_id) {
        await tx.query(
          `UPDATE public.marketplace_quotation_versions
           SET version_status = 'ACTIVE'
           WHERE id = $1`,
          [qtn.current_version_id]
        );
      }
      await tx.query(
        `UPDATE public.marketplace_rfqs
         SET rfq_status = 'QUOTED', updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND rfq_status = 'OPEN'`,
        [qtn.rfq_id]
      );
      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, comment_text
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'FARMER', $8, $9, 'QUOTATION_SENT', 'SENT', 'Draft quotation sent to buyer')`,
        [
          generateUuidV7(),
          qtn.rfq_id,
          qtn.id,
          qtn.current_version_id,
          qtn.current_version_number,
          qtn.farmer_tenant_id,
          qtn.buyer_tenant_id,
          actor.userId,
          actorInfo.displayName,
        ]
      );

      notifyBuyer = {
        tenantId: qtn.buyer_tenant_id,
        userId: qtn.buyer_user_id,
        quotationCode: qtn.quotation_code,
        totalValueInr: Number(qtn.total_value_inr),
      };
      return this.hydrateQuotationDetail(tx, upd.rows[0]);
    });

    if (notifyBuyer) {
      const n = notifyBuyer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'BUYER',
        notificationType: 'QUOTATION_RECEIVED',
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: detail.id,
        titleKey: 'notif.quotation_received.title',
        bodyKey: 'notif.quotation_received.body',
        localizedTitle: {
          en: `Quotation ${n.quotationCode} Received`,
          hi: `कोटेशन ${n.quotationCode} प्राप्त हुआ`,
          mr: `कोटेशन ${n.quotationCode} प्राप्त झाले`,
        },
        localizedBody: {
          en: `Farmer sent quotation ${n.quotationCode} (₹${n.totalValueInr.toLocaleString('en-IN')}).`,
          hi: `किसान ने कोटेशन ${n.quotationCode} भेजा है।`,
          mr: `शेतकऱ्याने कोटेशन ${n.quotationCode} पाठवले आहे.`,
        },
        previewText: `Quotation ${n.quotationCode} sent · ₹${n.totalValueInr.toLocaleString('en-IN')}`,
      });
    }

    return detail;
  }

  public async reviseOrCounterQuotation(
    actor: RequestActorContext,
    quotationId: string,
    mode: 'FARMER_REVISE' | 'COUNTEROFFER',
    dto: ReviseOrCounterQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const id = this.assertUuid(quotationId, 'quotationId');
    const remarks = (dto.remarks ?? '').trim();
    if (!remarks || remarks.length < 2) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_NEGOTIATION_REMARKS_REQUIRED',
        title: 'Remarks Required',
        farmerFriendlyDetail:
          'Please include brief remarks explaining your proposed revision or counteroffer.',
      });
    }
    if (dto.voiceAssistedEntry && !dto.voiceConfirmedByActor) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_VOICE_CONFIRMATION_REQUIRED',
        title: 'Confirm Voice Message',
        farmerFriendlyDetail:
          'Please review and confirm your voice-entered text before sending.',
      });
    }

    const calc = this.calculateCommercialTotalsInr({
      quantity: dto.offeredQuantity,
      unit: dto.unit,
      unitPriceInr: dto.unitPriceInr,
      priceBasis: dto.priceBasis,
      deliveryChargesInr: dto.deliveryChargesInr,
      taxOrOtherChargesInr: dto.taxOrOtherChargesInr,
      taxOrOtherChargesLabel: dto.taxOrOtherChargesLabel,
    });

    let notifyCounterparty: {
      tenantId: string;
      userId: string;
      recipientRole: 'BUYER' | 'FARMER';
      notificationType: InAppNotificationType;
      quotationCode: string;
      versionNumber: number;
      totalValueInr: number;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);

      const res = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const qtn = res.rows[0];
      if (!qtn) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_QUOTATION_NOT_FOUND',
          title: 'Quotation Not Found',
          farmerFriendlyDetail: 'Quotation could not be found.',
        });
      }

      const isFarmer = qtn.farmer_tenant_id === actor.tenantId;
      const isBuyer = qtn.buyer_tenant_id === actor.tenantId;
      if (!isFarmer && !isBuyer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_QUOTATION_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail:
            'Only the participating buyer and farmer can negotiate this quotation.',
        });
      }

      if (mode === 'FARMER_REVISE' && !isFarmer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FARMER_ONLY_ACTION',
          title: 'Farmer Action Only',
          farmerFriendlyDetail: 'Only the farmer can revise a quotation directly.',
        });
      }

      if (isFarmer) {
        await this.assertFarmerCanOperateFarm(tx, actor, qtn.farmer_farm_id);
      }

      if (qtn.quotation_status === 'ACCEPTED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_QUOTATION_ALREADY_ACCEPTED',
          title: 'Quotation Already Accepted',
          farmerFriendlyDetail:
            'An accepted quotation cannot be revised or countered.',
        });
      }
      if (['REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(qtn.quotation_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_QUOTATION_CLOSED',
          title: 'Quotation Closed',
          farmerFriendlyDetail: `Quotation in status ${qtn.quotation_status} cannot be modified.`,
        });
      }
      if (isBuyer && qtn.quotation_status === 'DRAFT') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_QUOTATION_NOT_SENT',
          title: 'Quotation Not Sent',
          farmerFriendlyDetail: 'Draft quotations cannot be countered by a buyer.',
        });
      }

      // Check expiry
      const existingValidUntil = new Date(qtn.valid_until);
      if (qtn.quotation_status !== 'DRAFT' && existingValidUntil.getTime() <= Date.now()) {
        await tx.query(
          `UPDATE public.marketplace_quotations
           SET quotation_status = 'EXPIRED', expired_at = clock_timestamp(), updated_at = clock_timestamp(), version = version + 1
           WHERE id = $1`,
          [id]
        );
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_QUOTATION_EXPIRED',
          title: 'Quotation Expired',
          farmerFriendlyDetail: 'This quotation has expired and cannot be negotiated further.',
        });
      }

      const listing = await this.resolveListingForRfq(qtn.listing_id);
      if (calc.unitDimension !== listing.unit_dimension) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_UNIT_DIMENSION_MISMATCH',
          title: 'Unit Mismatch',
          farmerFriendlyDetail: `Proposed quantity unit must match listing dimension (${listing.unit}).`,
        });
      }
      if (calc.normalizedBaseMilli > Number(listing.available_unreserved_milli)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_QUANTITY_EXCEEDS_AVAILABLE',
          title: 'Insufficient Available Stock',
          farmerFriendlyDetail:
            'Proposed quantity exceeds the current unreserved available quantity on this listing.',
        });
      }

      const nextValidUntil = dto.validUntilIso
        ? new Date(dto.validUntilIso)
        : existingValidUntil;
      if (Number.isNaN(nextValidUntil.getTime()) || nextValidUntil.getTime() <= Date.now()) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_QUOTATION_VALIDITY',
          title: 'Invalid Validity Date',
          farmerFriendlyDetail: 'Quotation validity date must be in the future.',
        });
      }

      const nextVersionNumber = qtn.current_version_number + 1;
      const nextVersionId = generateUuidV7();
      const actorRole: 'FARMER' | 'BUYER' = isFarmer ? 'FARMER' : 'BUYER';
      const nextStatus: QuotationStatus =
        mode === 'FARMER_REVISE'
          ? qtn.quotation_status === 'DRAFT'
            ? 'DRAFT'
            : 'SENT'
          : 'COUNTERED';
      const eventType: NegotiationEventType =
        mode === 'FARMER_REVISE'
          ? 'QUOTATION_REVISED'
          : actorRole === 'BUYER'
            ? 'BUYER_COUNTEROFFER'
            : 'FARMER_COUNTEROFFER';

      const previousTerms = {
        versionNumber: qtn.current_version_number,
        offeredQuantity: Number(qtn.offered_quantity),
        unit: qtn.unit,
        unitPriceInr: Number(qtn.unit_price_inr),
        priceBasis: qtn.price_basis,
        subtotalInr: Number(qtn.subtotal_inr),
        deliveryChargesInr: Number(qtn.delivery_charges_inr),
        taxOrOtherChargesInr: Number(qtn.tax_or_other_charges_inr),
        taxOrOtherChargesLabel: qtn.tax_or_other_charges_label,
        totalValueInr: Number(qtn.total_value_inr),
        qualityGrade: qtn.quality_grade,
        deliveryTerms: qtn.delivery_terms,
        expectedFulfilmentDate: this.toIsoDate(qtn.expected_fulfilment_date),
        validUntil: this.toIsoTimestamp(qtn.valid_until),
      };

      const proposedTerms = {
        versionNumber: nextVersionNumber,
        offeredQuantity: dto.offeredQuantity,
        unit: dto.unit,
        unitPriceInr: dto.unitPriceInr,
        priceBasis: dto.priceBasis,
        subtotalInr: calc.subtotalInr,
        deliveryChargesInr: calc.deliveryChargesInr,
        taxOrOtherChargesInr: calc.taxOrOtherChargesInr,
        taxOrOtherChargesLabel: dto.taxOrOtherChargesLabel?.trim() || null,
        totalValueInr: calc.totalValueInr,
        qualityGrade: dto.qualityGrade,
        qualityNotes: dto.qualityNotes?.trim() || null,
        deliveryTerms: dto.deliveryTerms,
        deliveryLocationLabel: dto.deliveryLocationLabel?.trim() || null,
        expectedFulfilmentDate: dto.expectedFulfilmentDate?.trim() || null,
        validUntil: nextValidUntil.toISOString(),
        remarks,
      };

      // Mark previous version SUPERSEDED (immutable history preserved — NEVER overwrite prior row terms!)
      if (qtn.current_version_id) {
        await tx.query(
          `UPDATE public.marketplace_quotation_versions
           SET version_status = 'SUPERSEDED'
           WHERE id = $1`,
          [qtn.current_version_id]
        );
      }

      // Insert NEW immutable version row
      await tx.query(
        `INSERT INTO public.marketplace_quotation_versions (
          id, quotation_id, rfq_id, farmer_tenant_id, buyer_tenant_id,
          version_number, proposed_by_role, proposed_by_user_id, proposed_by_display_name,
          offered_quantity, unit, unit_dimension, normalized_base_milli,
          unit_price_inr, price_basis, subtotal_inr, delivery_charges_inr,
          tax_or_other_charges_inr, tax_or_other_charges_label, total_value_inr,
          quality_grade, quality_notes, delivery_terms, delivery_location_label,
          expected_fulfilment_date, valid_until, remarks,
          voice_assisted_entry, voice_confirmed_by_actor,
          previous_terms_json, proposed_terms_json, version_status
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13,
          $14, $15, $16, $17,
          $18, $19, $20,
          $21, $22, $23, $24,
          $25, $26, $27,
          $28, $29,
          $30::jsonb, $31::jsonb, $32
        )`,
        [
          nextVersionId,
          qtn.id,
          qtn.rfq_id,
          qtn.farmer_tenant_id,
          qtn.buyer_tenant_id,
          nextVersionNumber,
          actorRole,
          actor.userId,
          actorInfo.displayName,
          dto.offeredQuantity,
          dto.unit,
          calc.unitDimension,
          calc.normalizedBaseMilli,
          dto.unitPriceInr,
          dto.priceBasis,
          calc.subtotalInr,
          calc.deliveryChargesInr,
          calc.taxOrOtherChargesInr,
          dto.taxOrOtherChargesLabel?.trim() || null,
          calc.totalValueInr,
          dto.qualityGrade,
          dto.qualityNotes?.trim() || null,
          dto.deliveryTerms,
          dto.deliveryLocationLabel?.trim() || null,
          dto.expectedFulfilmentDate?.trim() || null,
          nextValidUntil.toISOString(),
          remarks,
          Boolean(dto.voiceAssistedEntry),
          Boolean(dto.voiceConfirmedByActor),
          JSON.stringify(previousTerms),
          JSON.stringify(proposedTerms),
          nextStatus === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
        ]
      );

      // Update quotation head pointer to latest immutable version
      const updQtn = await tx.query<QuotationRow>(
        `UPDATE public.marketplace_quotations
         SET current_version_number = $2,
             current_version_id = $3,
             offered_quantity = $4,
             unit = $5,
             unit_dimension = $6,
             normalized_base_milli = $7,
             unit_price_inr = $8,
             price_basis = $9,
             subtotal_inr = $10,
             delivery_charges_inr = $11,
             tax_or_other_charges_inr = $12,
             tax_or_other_charges_label = $13,
             total_value_inr = $14,
             quality_grade = $15,
             quality_notes = $16,
             delivery_terms = $17,
             delivery_location_label = $18,
             expected_fulfilment_date = $19,
             valid_until = $20,
             farmer_remarks = CASE WHEN $22::VARCHAR = 'FARMER' THEN $21 ELSE farmer_remarks END,
             quotation_status = $23::VARCHAR,
             last_proposed_by_role = $22::VARCHAR,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1 RETURNING *`,
        [
          qtn.id,
          nextVersionNumber,
          nextVersionId,
          dto.offeredQuantity,
          dto.unit,
          calc.unitDimension,
          calc.normalizedBaseMilli,
          dto.unitPriceInr,
          dto.priceBasis,
          calc.subtotalInr,
          calc.deliveryChargesInr,
          calc.taxOrOtherChargesInr,
          dto.taxOrOtherChargesLabel?.trim() || null,
          calc.totalValueInr,
          dto.qualityGrade,
          dto.qualityNotes?.trim() || null,
          dto.deliveryTerms,
          dto.deliveryLocationLabel?.trim() || null,
          dto.expectedFulfilmentDate?.trim() || null,
          nextValidUntil.toISOString(),
          remarks,
          actorRole,
          nextStatus,
        ]
      );

      await tx.query(
        `UPDATE public.marketplace_rfqs
         SET rfq_status = CASE WHEN $2::VARCHAR = 'COUNTERED' THEN 'NEGOTIATING' ELSE rfq_status END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [qtn.rfq_id, nextStatus]
      );

      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, previous_terms_json, proposed_terms_json,
          comment_text, voice_assisted_entry
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, $15, $16)`,
        [
          generateUuidV7(),
          qtn.rfq_id,
          qtn.id,
          nextVersionId,
          nextVersionNumber,
          qtn.farmer_tenant_id,
          qtn.buyer_tenant_id,
          actorRole,
          actor.userId,
          actorInfo.displayName,
          eventType,
          nextStatus,
          JSON.stringify(previousTerms),
          JSON.stringify(proposedTerms),
          remarks,
          Boolean(dto.voiceAssistedEntry),
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: qtn.id,
        actionType: eventType,
        payload: {
          quotationCode: qtn.quotation_code,
          versionNumber: nextVersionNumber,
          totalValueInr: calc.totalValueInr,
          inventoryReserved: false,
        },
      });

      if (nextStatus !== 'DRAFT') {
        notifyCounterparty = {
          tenantId: isFarmer ? qtn.buyer_tenant_id : qtn.farmer_tenant_id,
          userId: isFarmer ? qtn.buyer_user_id : qtn.farmer_user_id,
          recipientRole: isFarmer ? 'BUYER' : 'FARMER',
          notificationType:
            mode === 'FARMER_REVISE'
              ? 'QUOTATION_REVISED'
              : 'QUOTATION_COUNTEROFFER_RECEIVED',
          quotationCode: qtn.quotation_code,
          versionNumber: nextVersionNumber,
          totalValueInr: calc.totalValueInr,
        };
      }

      return this.hydrateQuotationDetail(tx, updQtn.rows[0]);
    });

    if (notifyCounterparty) {
      const n = notifyCounterparty;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: n.recipientRole,
        notificationType: n.notificationType,
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: detail.id,
        titleKey: 'notif.quotation_counter.title',
        bodyKey: 'notif.quotation_counter.body',
        localizedTitle: {
          en: `${n.quotationCode} Updated (v${n.versionNumber})`,
          hi: `कोटेशन ${n.quotationCode} अपडेट (संस्करण ${n.versionNumber})`,
          mr: `कोटेशन ${n.quotationCode} अद्यतनित (आवृत्ती ${n.versionNumber})`,
        },
        localizedBody: {
          en: `New commercial terms proposed (₹${n.totalValueInr.toLocaleString('en-IN')}). Review and respond.`,
          hi: `नई व्यावसायिक शर्तें प्रस्तावित (₹${n.totalValueInr.toLocaleString('en-IN')})।`,
          mr: `नवीन व्यावसायिक अटी प्रस्तावित (₹${n.totalValueInr.toLocaleString('en-IN')}).`,
        },
        previewText: `${n.quotationCode} v${n.versionNumber} · ₹${n.totalValueInr.toLocaleString('en-IN')}`,
      });
    }

    return detail;
  }

  public async withdrawQuotation(
    actor: RequestActorContext,
    quotationId: string,
    dto: RejectOrWithdrawQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const id = this.assertUuid(quotationId, 'quotationId');
    const reason = (dto.reason ?? '').trim();
    if (!reason || reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_REASON_REQUIRED',
        title: 'Reason Required',
        farmerFriendlyDetail: 'Please provide a brief reason for withdrawing this quotation.',
      });
    }

    let notifyBuyer: { tenantId: string; userId: string; quotationCode: string } | null = this.emptySlot();
    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const res = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const qtn = res.rows[0];
      if (!qtn || qtn.farmer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_QUOTATION_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the farmer can withdraw this quotation.',
        });
      }
      await this.assertFarmerCanOperateFarm(tx, actor, qtn.farmer_farm_id);

      if (!['DRAFT', 'SENT', 'COUNTERED'].includes(qtn.quotation_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_QUOTATION_CANNOT_BE_WITHDRAWN',
          title: 'Cannot Withdraw Quotation',
          farmerFriendlyDetail: `Quotation in status ${qtn.quotation_status} cannot be withdrawn.`,
        });
      }

      const upd = await tx.query<QuotationRow>(
        `UPDATE public.marketplace_quotations
         SET quotation_status = 'WITHDRAWN',
             withdrawn_at = clock_timestamp(),
             status_reason = $2,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1 RETURNING *`,
        [id, reason]
      );
      if (qtn.current_version_id) {
        await tx.query(
          `UPDATE public.marketplace_quotation_versions SET version_status = 'WITHDRAWN' WHERE id = $1`,
          [qtn.current_version_id]
        );
      }
      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, comment_text
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'FARMER', $8, $9, 'QUOTATION_WITHDRAWN', 'WITHDRAWN', $10)`,
        [
          generateUuidV7(),
          qtn.rfq_id,
          qtn.id,
          qtn.current_version_id,
          qtn.current_version_number,
          qtn.farmer_tenant_id,
          qtn.buyer_tenant_id,
          actor.userId,
          actorInfo.displayName,
          reason,
        ]
      );
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: qtn.id,
        actionType: 'QUOTATION_WITHDRAWN',
        payload: { quotationCode: qtn.quotation_code, reason },
      });

      if (qtn.quotation_status !== 'DRAFT') {
        notifyBuyer = {
          tenantId: qtn.buyer_tenant_id,
          userId: qtn.buyer_user_id,
          quotationCode: qtn.quotation_code,
        };
      }
      return this.hydrateQuotationDetail(tx, upd.rows[0]);
    });

    if (notifyBuyer) {
      const n = notifyBuyer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'BUYER',
        notificationType: 'QUOTATION_WITHDRAWN',
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: detail.id,
        titleKey: 'notif.quotation_withdrawn.title',
        bodyKey: 'notif.quotation_withdrawn.body',
        localizedTitle: {
          en: `Quotation ${n.quotationCode} Withdrawn`,
          hi: `कोटेशन ${n.quotationCode} वापस लिया गया`,
          mr: `कोटेशन ${n.quotationCode} मागे घेतले`,
        },
        localizedBody: {
          en: `Farmer withdrew quotation ${n.quotationCode}.`,
          hi: `किसान ने कोटेशन ${n.quotationCode} वापस ले लिया है।`,
          mr: `शेतकऱ्याने कोटेशन ${n.quotationCode} मागे घेतले आहे.`,
        },
        previewText: `Quotation ${n.quotationCode} withdrawn by farmer`,
      });
    }

    return detail;
  }

  public async rejectQuotation(
    actor: RequestActorContext,
    quotationId: string,
    dto: RejectOrWithdrawQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const id = this.assertUuid(quotationId, 'quotationId');
    const reason = (dto.reason ?? '').trim();
    if (!reason || reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_REASON_REQUIRED',
        title: 'Rejection Reason Required',
        farmerFriendlyDetail: 'Please provide a brief reason for rejecting this quotation.',
      });
    }

    let notifyOther: {
      tenantId: string;
      userId: string;
      role: 'BUYER' | 'FARMER';
      quotationCode: string;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const res = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const qtn = res.rows[0];
      if (!qtn) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_QUOTATION_NOT_FOUND',
          title: 'Quotation Not Found',
          farmerFriendlyDetail: 'Quotation could not be found.',
        });
      }

      const isBuyer = qtn.buyer_tenant_id === actor.tenantId;
      const isFarmer = qtn.farmer_tenant_id === actor.tenantId;
      if (!isBuyer && !isFarmer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_QUOTATION_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to reject this quotation.',
        });
      }
      if (!['SENT', 'COUNTERED'].includes(qtn.quotation_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_QUOTATION_CANNOT_BE_REJECTED',
          title: 'Cannot Reject Quotation',
          farmerFriendlyDetail: `Quotation in status ${qtn.quotation_status} cannot be rejected.`,
        });
      }

      const actorRole: 'BUYER' | 'FARMER' = isBuyer ? 'BUYER' : 'FARMER';
      const upd = await tx.query<QuotationRow>(
        `UPDATE public.marketplace_quotations
         SET quotation_status = 'REJECTED',
             rejected_at = clock_timestamp(),
             status_reason = $2,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1 RETURNING *`,
        [id, reason]
      );
      if (qtn.current_version_id) {
        await tx.query(
          `UPDATE public.marketplace_quotation_versions SET version_status = 'REJECTED' WHERE id = $1`,
          [qtn.current_version_id]
        );
      }
      await tx.query(
        `INSERT INTO public.marketplace_negotiation_events (
          id, rfq_id, quotation_id, quotation_version_id, version_number,
          farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
          event_type, response_status, comment_text
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'QUOTATION_REJECTED', 'REJECTED', $11)`,
        [
          generateUuidV7(),
          qtn.rfq_id,
          qtn.id,
          qtn.current_version_id,
          qtn.current_version_number,
          qtn.farmer_tenant_id,
          qtn.buyer_tenant_id,
          actorRole,
          actor.userId,
          actorInfo.displayName,
          reason,
        ]
      );
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: qtn.id,
        actionType: 'QUOTATION_REJECTED',
        payload: { quotationCode: qtn.quotation_code, actorRole, reason },
      });

      notifyOther = {
        tenantId: isBuyer ? qtn.farmer_tenant_id : qtn.buyer_tenant_id,
        userId: isBuyer ? qtn.farmer_user_id : qtn.buyer_user_id,
        role: isBuyer ? 'FARMER' : 'BUYER',
        quotationCode: qtn.quotation_code,
      };
      return this.hydrateQuotationDetail(tx, upd.rows[0]);
    });

    if (notifyOther) {
      const n = notifyOther;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: n.role,
        notificationType: 'QUOTATION_REJECTED',
        entityType: 'MARKETPLACE_QUOTATION',
        entityId: detail.id,
        titleKey: 'notif.quotation_rejected.title',
        bodyKey: 'notif.quotation_rejected.body',
        localizedTitle: {
          en: `Quotation ${n.quotationCode} Rejected`,
          hi: `कोटेशन ${n.quotationCode} अस्वीकार किया गया`,
          mr: `कोटेशन ${n.quotationCode} नाकारले गेले`,
        },
        localizedBody: {
          en: `Quotation ${n.quotationCode} was rejected. Check negotiation history for details.`,
          hi: `कोटेशन ${n.quotationCode} अस्वीकार किया गया।`,
          mr: `कोटेशन ${n.quotationCode} नाकारले गेले.`,
        },
        previewText: `Quotation ${n.quotationCode} rejected`,
      });
    }

    return detail;
  }

  public async listQuotations(
    actor: RequestActorContext,
    filters: {
      readonly role: 'BUYER' | 'FARMER';
      readonly buyerProfileId?: string;
      readonly rfqId?: string;
      readonly status?: QuotationStatus | 'ALL';
      readonly search?: string;
    }
  ): Promise<QuotationListResponseDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let where =
        filters.role === 'BUYER'
          ? `buyer_tenant_id = $1 AND quotation_status <> 'DRAFT'`
          : `farmer_tenant_id = $1`;

      if (filters.role === 'BUYER' && filters.buyerProfileId && UUID_REGEX.test(filters.buyerProfileId)) {
        params.push(filters.buyerProfileId);
        where += ` AND buyer_profile_id = $${params.length}`;
      }
      if (filters.rfqId && UUID_REGEX.test(filters.rfqId)) {
        params.push(filters.rfqId);
        where += ` AND rfq_id = $${params.length}`;
      }
      if (filters.search && filters.search.trim()) {
        params.push(`%${filters.search.trim()}%`);
        where += ` AND (quotation_code ILIKE $${params.length} OR public_display_id ILIKE $${params.length})`;
      }

      const res = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations WHERE ${where} ORDER BY updated_at DESC LIMIT 200`,
        params
      );

      const summary = {
        total: res.rows.length,
        draftCount: 0,
        sentCount: 0,
        counteredCount: 0,
        acceptedCount: 0,
        rejectedCount: 0,
        withdrawnCount: 0,
        expiredCount: 0,
      };
      for (const q of res.rows) {
        const effStatus =
          (q.quotation_status === 'SENT' || q.quotation_status === 'COUNTERED') &&
          new Date(q.valid_until).getTime() <= Date.now()
            ? 'EXPIRED'
            : q.quotation_status;
        if (effStatus === 'DRAFT') summary.draftCount += 1;
        else if (effStatus === 'SENT') summary.sentCount += 1;
        else if (effStatus === 'COUNTERED') summary.counteredCount += 1;
        else if (effStatus === 'ACCEPTED') summary.acceptedCount += 1;
        else if (effStatus === 'REJECTED') summary.rejectedCount += 1;
        else if (effStatus === 'WITHDRAWN') summary.withdrawnCount += 1;
        else if (effStatus === 'EXPIRED') summary.expiredCount += 1;
      }

      const filtered =
        filters.status && filters.status !== 'ALL'
          ? res.rows.filter((q) => q.quotation_status === filters.status)
          : res.rows;

      const items: MarketplaceQuotationDetailDto[] = [];
      for (const row of filtered) {
        items.push(await this.hydrateQuotationDetail(tx, row));
      }

      return { items, totalCount: items.length, summary };
    });
  }

  public async getQuotationDetail(
    actor: RequestActorContext,
    quotationId: string
  ): Promise<MarketplaceQuotationDetailDto> {
    const id = this.assertUuid(quotationId, 'quotationId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<QuotationRow>(
        `SELECT * FROM public.marketplace_quotations WHERE id = $1 LIMIT 1`,
        [id]
      );
      const qtn = res.rows[0];
      if (
        !qtn ||
        (qtn.buyer_tenant_id !== actor.tenantId && qtn.farmer_tenant_id !== actor.tenantId)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_QUOTATION_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to view this quotation.',
        });
      }
      if (qtn.quotation_status === 'DRAFT' && qtn.farmer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_QUOTATION_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Draft quotations are visible only to the farmer.',
        });
      }
      return this.hydrateQuotationDetail(tx, qtn);
    });
  }

  private async hydrateQuotationDetail(
    tx: TenantTransactionClient,
    qtn: QuotationRow
  ): Promise<MarketplaceQuotationDetailDto> {
    const rfqRes = await tx.query<RfqRow>(
      `SELECT * FROM public.marketplace_rfqs WHERE id = $1 LIMIT 1`,
      [qtn.rfq_id]
    );
    const rfq = rfqRes.rows[0];
    const listing = await this.resolveListingForRfq(qtn.listing_id);

    const bpRes = await tx.query<{ full_name: string; business_name: string | null }>(
      `SELECT full_name, business_name
       FROM public.app_gc09_buyer_public_summary($1::UUID, $2::UUID, public.app_current_tenant_id())`,
      [qtn.buyer_profile_id, qtn.rfq_id]
    );

    const versionsRes = await tx.query<{
      id: string;
      quotation_id: string;
      version_number: number;
      proposed_by_role: 'FARMER' | 'BUYER';
      proposed_by_display_name: string;
      offered_quantity: string | number;
      unit: MarketplaceQuantityUnit;
      unit_dimension: MarketplaceUnitDimension;
      normalized_base_milli: string | number;
      unit_price_inr: string | number;
      price_basis: MarketplacePriceUnit;
      subtotal_inr: string | number;
      delivery_charges_inr: string | number;
      tax_or_other_charges_inr: string | number;
      tax_or_other_charges_label: string | null;
      total_value_inr: string | number;
      quality_grade: ProduceQualityGrade;
      quality_notes: string | null;
      delivery_terms: MarketplaceDeliveryOption;
      delivery_location_label: string | null;
      expected_fulfilment_date: string | Date | null;
      valid_until: string | Date;
      remarks: string | null;
      voice_assisted_entry: boolean;
      voice_confirmed_by_actor: boolean;
      previous_terms_json: Record<string, unknown> | null;
      proposed_terms_json: Record<string, unknown>;
      version_status: QuotationVersionStatus;
      created_at: string | Date;
    }>(
      `SELECT * FROM public.marketplace_quotation_versions
       WHERE quotation_id = $1
       ORDER BY version_number ASC`,
      [qtn.id]
    );

    const eventsRes = await tx.query<{
      id: string;
      rfq_id: string;
      quotation_id: string | null;
      quotation_version_id: string | null;
      version_number: number | null;
      actor_role: 'BUYER' | 'FARMER' | 'ADMIN' | 'SYSTEM';
      actor_display_name: string;
      event_type: NegotiationEventType;
      response_status: string;
      previous_terms_json: Record<string, unknown> | null;
      proposed_terms_json: Record<string, unknown> | null;
      comment_text: string | null;
      voice_assisted_entry: boolean;
      created_at: string | Date;
    }>(
      `SELECT * FROM public.marketplace_negotiation_events
       WHERE quotation_id = $1 OR (rfq_id = $2 AND quotation_id IS NULL)
       ORDER BY created_at ASC`,
      [qtn.id, qtn.rfq_id]
    );

    const linkedOrderRes = await tx.query<{ id: string; order_reference: string }>(
      `SELECT id, order_reference FROM public.marketplace_orders WHERE quotation_id = $1 LIMIT 1`,
      [qtn.id]
    );

    const validUntilIso =
      this.toIsoTimestamp(qtn.valid_until) ?? new Date().toISOString();
    const isExpired =
      qtn.quotation_status === 'EXPIRED' ||
      (['SENT', 'COUNTERED'].includes(qtn.quotation_status) &&
        new Date(validUntilIso).getTime() <= Date.now());

    return {
      id: qtn.id,
      quotationCode: qtn.quotation_code,
      publicDisplayId: qtn.public_display_id,
      clientQuotationId: qtn.client_quotation_id,
      rfqId: qtn.rfq_id,
      rfqPublicDisplayId: rfq?.public_display_id ?? '',
      listingId: qtn.listing_id,
      listingPublicDisplayId: listing.listing_public_display_id,
      listingTitle: rfq?.listing_title_snapshot ?? listing.display_title,
      cropName: rfq?.crop_name_snapshot ?? listing.crop_name,
      varietySeedName: rfq?.variety_seed_name_snapshot ?? listing.variety_seed_name,
      produceLotId: qtn.produce_lot_id,
      buyerProfileId: qtn.buyer_profile_id,
      buyerDisplayName: bpRes.rows[0]?.full_name ?? 'Buyer',
      buyerBusinessName: bpRes.rows[0]?.business_name ?? null,
      farmerDisplayName: listing.farmer_display_name,
      farmDisplayAlias: listing.farm_display_alias,
      currentVersionNumber: qtn.current_version_number,
      currentVersionId: qtn.current_version_id,
      offeredQuantity: Number(qtn.offered_quantity),
      unit: qtn.unit,
      unitDimension: qtn.unit_dimension,
      normalizedBaseMilli: Number(qtn.normalized_base_milli),
      unitPriceInr: Number(qtn.unit_price_inr),
      priceBasis: qtn.price_basis,
      subtotalInr: Number(qtn.subtotal_inr),
      deliveryChargesInr: Number(qtn.delivery_charges_inr),
      taxOrOtherChargesInr: Number(qtn.tax_or_other_charges_inr),
      taxOrOtherChargesLabel: qtn.tax_or_other_charges_label,
      totalValueInr: Number(qtn.total_value_inr),
      qualityGrade: qtn.quality_grade,
      qualityNotes: qtn.quality_notes,
      deliveryTerms: qtn.delivery_terms,
      deliveryLocationLabel: qtn.delivery_location_label,
      expectedFulfilmentDate: this.toIsoDate(qtn.expected_fulfilment_date),
      validUntil: validUntilIso,
      isExpired,
      farmerRemarks: qtn.farmer_remarks,
      quotationStatus: isExpired && ['SENT', 'COUNTERED'].includes(qtn.quotation_status)
        ? 'EXPIRED'
        : qtn.quotation_status,
      lastProposedByRole: qtn.last_proposed_by_role,
      sentAt: this.toIsoTimestamp(qtn.sent_at),
      acceptedAt: this.toIsoTimestamp(qtn.accepted_at),
      rejectedAt: this.toIsoTimestamp(qtn.rejected_at),
      withdrawnAt: this.toIsoTimestamp(qtn.withdrawn_at),
      expiredAt: this.toIsoTimestamp(qtn.expired_at),
      statusReason: qtn.status_reason,
      linkedOrderId: linkedOrderRes.rows[0]?.id ?? null,
      linkedOrderReference: linkedOrderRes.rows[0]?.order_reference ?? null,
      versions: versionsRes.rows.map(
        (v): QuotationVersionDto => ({
          id: v.id,
          quotationId: v.quotation_id,
          versionNumber: v.version_number,
          proposedByRole: v.proposed_by_role,
          proposedByDisplayName: v.proposed_by_display_name,
          offeredQuantity: Number(v.offered_quantity),
          unit: v.unit,
          unitDimension: v.unit_dimension,
          normalizedBaseMilli: Number(v.normalized_base_milli),
          unitPriceInr: Number(v.unit_price_inr),
          priceBasis: v.price_basis,
          subtotalInr: Number(v.subtotal_inr),
          deliveryChargesInr: Number(v.delivery_charges_inr),
          taxOrOtherChargesInr: Number(v.tax_or_other_charges_inr),
          taxOrOtherChargesLabel: v.tax_or_other_charges_label,
          totalValueInr: Number(v.total_value_inr),
          qualityGrade: v.quality_grade,
          qualityNotes: v.quality_notes,
          deliveryTerms: v.delivery_terms,
          deliveryLocationLabel: v.delivery_location_label,
          expectedFulfilmentDate: this.toIsoDate(v.expected_fulfilment_date),
          validUntil: this.toIsoTimestamp(v.valid_until) ?? validUntilIso,
          remarks: v.remarks,
          voiceAssistedEntry: v.voice_assisted_entry,
          voiceConfirmedByActor: v.voice_confirmed_by_actor,
          previousTerms: v.previous_terms_json,
          proposedTerms: v.proposed_terms_json,
          versionStatus: v.version_status,
          createdAt: this.toIsoTimestamp(v.created_at) ?? new Date().toISOString(),
        })
      ),
      negotiationEvents: eventsRes.rows.map(
        (e): NegotiationEventDto => ({
          id: e.id,
          rfqId: e.rfq_id,
          quotationId: e.quotation_id,
          quotationVersionId: e.quotation_version_id,
          versionNumber: e.version_number,
          actorRole: e.actor_role,
          actorDisplayName: e.actor_display_name,
          eventType: e.event_type,
          responseStatus: e.response_status,
          previousTerms: e.previous_terms_json,
          proposedTerms: e.proposed_terms_json,
          commentText: e.comment_text,
          voiceAssistedEntry: e.voice_assisted_entry,
          createdAt: this.toIsoTimestamp(e.created_at) ?? new Date().toISOString(),
        })
      ),
      createdAt: this.toIsoTimestamp(qtn.created_at) ?? new Date().toISOString(),
      updatedAt: this.toIsoTimestamp(qtn.updated_at) ?? new Date().toISOString(),
      version: qtn.version,
    };
  }

  // ==========================================================================
  // 3. ATOMIC QUOTATION ACCEPTANCE -> ORDER CREATION + INVENTORY RESERVATION
  // ==========================================================================
  public async acceptQuotationAndCreateOrder(
    actor: RequestActorContext,
    quotationId: string,
    dto: AcceptQuotationRequestDto = {}
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(quotationId, 'quotationId');
    const clientAcceptanceId =
      (dto.clientAcceptanceId ?? '').trim().slice(0, 96) ||
      `accept_${id}_${actor.userId}`;
    const orderId = generateUuidV7();
    const year = new Date().getUTCFullYear();
    const orderShort = orderId.replace(/-/g, '').slice(-6).toUpperCase();
    const orderReference = `ORD-${year}-${orderShort}`;
    const orderPublicDisplayId = buildPublicDisplayId('KRS', 'IN', 'ORD', orderId);

    let notifyFarmer: {
      tenantId: string;
      userId: string;
      orderReference: string;
      cropName: string;
      totalInr: number;
    } | null = this.emptySlot();
    let idempotentReplay = false;

    const orderDetail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);

      try {
        const atomicRes = await tx.query<{
          order_id: string;
          order_reference: string;
          idempotent_replay: boolean;
          available_unreserved_after_milli: string | number;
          reserved_after_milli: string | number;
          confirmed_after_milli: string | number;
          fulfilled_after_milli: string | number;
        }>(
          `SELECT * FROM public.app_gc09_accept_quotation_and_create_order(
            $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::VARCHAR,
            $6::UUID, $7::VARCHAR, $8::VARCHAR, $9::UUID, $10::UUID,
            $11::UUID, $12::UUID, $13::TEXT
          )`,
          [
            id,
            actor.tenantId,
            actor.userId,
            actorInfo.displayName,
            clientAcceptanceId,
            orderId,
            orderReference,
            orderPublicDisplayId,
            generateUuidV7(),
            generateUuidV7(),
            generateUuidV7(),
            generateUuidV7(),
            dto.buyerComment?.trim() || null,
          ]
        );

        const row = atomicRes.rows[0];
        if (!row) {
          throw new Error('ERR_ORDER_CREATION_FAILED: No order returned.');
        }
        idempotentReplay = Boolean(row.idempotent_replay);

        const orderRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
          [row.order_id]
        );
        const orderRow = orderRes.rows[0];
        if (!orderRow) {
          throw new Error('ERR_ORDER_NOT_FOUND_AFTER_CREATE');
        }

        if (!idempotentReplay) {
          await this.recordAuditEvent(tx, {
            tenantId: actor.tenantId,
            actorUserId: actor.userId,
            entityType: 'MARKETPLACE_ORDER',
            entityId: orderRow.id,
            actionType: 'QUOTATION_ACCEPTED_ORDER_CREATED',
            payload: {
              orderReference: orderRow.order_reference,
              quotationId: id,
              produceLotId: orderRow.produce_lot_id,
              reservedBaseMilli: Number(orderRow.normalized_base_milli),
              totalOrderValueInr: Number(orderRow.total_order_value_inr),
            },
          });

          notifyFarmer = {
            tenantId: orderRow.farmer_tenant_id,
            userId: orderRow.farmer_user_id,
            orderReference: orderRow.order_reference,
            cropName: orderRow.crop_name,
            totalInr: Number(orderRow.total_order_value_inr),
          };
        }

        const hydrated = await this.hydrateOrderDetail(tx, orderRow);
        return {
          ...hydrated,
          idempotentReplay,
          feedback: buildFarmerFeedback(
            idempotentReplay ? 'ORDER_ALREADY_CREATED_IDEMPOTENT' : 'ORDER_CREATED_AWAITING_FARMER',
            actor.locale,
            `Order ${orderRow.order_reference} created and awaiting farmer confirmation.`
          ),
        };
      } catch (err) {
        this.mapAtomicPgErrorToDomainError(err);
        throw err;
      }
    });

    if (notifyFarmer && !idempotentReplay) {
      const n = notifyFarmer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'FARMER',
        notificationType: 'ORDER_AWAITING_CONFIRMATION',
        entityType: 'MARKETPLACE_ORDER',
        entityId: orderDetail.id,
        titleKey: 'notif.order_awaiting_confirm.title',
        bodyKey: 'notif.order_awaiting_confirm.body',
        localizedTitle: {
          en: `Order ${n.orderReference} Awaiting Confirmation`,
          hi: `ऑर्डर ${n.orderReference} पुष्टि के लिए प्रतीक्षारत`,
          mr: `ऑर्डर ${n.orderReference} पुष्टीसाठी प्रलंबित`,
        },
        localizedBody: {
          en: `Buyer accepted your quotation for ${n.cropName} (₹${n.totalInr.toLocaleString('en-IN')}). Quantity is reserved; please confirm or reject.`,
          hi: `खरीदार ने ${n.cropName} के लिए आपका कोटेशन स्वीकार कर लिया है। कृपया ऑर्डर की पुष्टि करें।`,
          mr: `खरेदीदाराने ${n.cropName} साठी तुमचे कोटेशन स्वीकारले आहे. कृपया ऑर्डरची पुष्टी करा.`,
        },
        previewText: `Order ${n.orderReference} awaiting your confirmation · ₹${n.totalInr.toLocaleString('en-IN')}`,
      });
    }

    return orderDetail;
  }

  private mapAtomicPgErrorToDomainError(err: unknown): void {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (msg.includes('ERR_INSUFFICIENT_AVAILABLE_INVENTORY')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_INSUFFICIENT_AVAILABLE_INVENTORY',
        title: 'Insufficient Available Inventory',
        farmerFriendlyDetail:
          'Not enough unreserved produce quantity remains on this Produce Lot to fulfill this order.',
      });
    }
    if (msg.includes('ERR_QUOTATION_EXPIRED')) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_QUOTATION_EXPIRED',
        title: 'Quotation Expired',
        farmerFriendlyDetail:
          'This quotation has passed its validity deadline and cannot be accepted.',
      });
    }
    if (msg.includes('ERR_QUOTATION_WITHDRAWN')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_QUOTATION_WITHDRAWN',
        title: 'Quotation Withdrawn',
        farmerFriendlyDetail:
          'This quotation was withdrawn by the farmer and cannot be accepted.',
      });
    }
    if (msg.includes('ERR_QUOTATION_REJECTED')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_QUOTATION_REJECTED',
        title: 'Quotation Rejected',
        farmerFriendlyDetail: 'This quotation was rejected and cannot be accepted.',
      });
    }
    if (msg.includes('ERR_QUOTATION_NOT_SENT')) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_QUOTATION_NOT_SENT',
        title: 'Quotation Not Sent',
        farmerFriendlyDetail: 'Draft quotations cannot be accepted.',
      });
    }
    if (msg.includes('ERR_AWAITING_FARMER_RESPONSE')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_AWAITING_FARMER_RESPONSE',
        title: 'Awaiting Farmer Response',
        farmerFriendlyDetail:
          'Wait for the farmer to respond to your latest counteroffer before accepting.',
      });
    }
    if (msg.includes('ERR_FORBIDDEN_QUOTATION_ACCESS') || msg.includes('ERR_FORBIDDEN_ORDER_ACCESS')) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_FORBIDDEN_COMMERCIAL_ACCESS',
        title: 'Access Denied',
        farmerFriendlyDetail: 'You are not authorized to perform this action.',
      });
    }
    if (msg.includes('ERR_QUOTATION_NOT_FOUND') || msg.includes('ERR_ORDER_NOT_FOUND')) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_COMMERCIAL_RECORD_NOT_FOUND',
        title: 'Record Not Found',
        farmerFriendlyDetail: 'The requested commercial record was not found.',
      });
    }
    if (msg.includes('ERR_POST_DISPATCH_REQUIRES_DISPUTE')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_POST_DISPATCH_REQUIRES_DISPUTE',
        title: 'Dispute Workflow Required',
        farmerFriendlyDetail:
          'Orders that are already dispatched or delivered cannot be silently cancelled. Open a dispute instead.',
      });
    }
    if (msg.includes('ERR_INVALID_ORDER_TRANSITION')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_INVALID_ORDER_TRANSITION',
        title: 'Invalid Order Transition',
        farmerFriendlyDetail:
          'This status transition is not permitted for the current order state.',
      });
    }
    if (msg.includes('ERR_LISTING_NOT_PUBLISHED') || msg.includes('ERR_LISTING_UNAVAILABLE')) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_LISTING_UNAVAILABLE',
        title: 'Listing Unavailable',
        farmerFriendlyDetail: 'The linked produce listing is no longer open for new orders.',
      });
    }
  }

  // ==========================================================================
  // 4. ORDER LIFECYCLE MANAGEMENT, CANCELLATION, DISPUTES & ARCHIVAL
  // ==========================================================================
  public async confirmOrder(
    actor: RequestActorContext,
    orderId: string,
    dto: ConfirmOrderRequestDto = {}
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(orderId, 'orderId');
    let notifyBuyer: { tenantId: string; userId: string; orderReference: string } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const pre = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      const orderRow = pre.rows[0];
      if (!orderRow || orderRow.farmer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the owning farmer can confirm this order.',
        });
      }
      await this.assertFarmerCanOperateFarm(tx, actor, orderRow.farm_id);

      try {
        await tx.query(
          `SELECT * FROM public.app_gc09_confirm_order_inventory(
            $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::UUID, $6::TEXT
          )`,
          [
            id,
            actor.tenantId,
            actor.userId,
            actorInfo.displayName,
            generateUuidV7(),
            dto.notes?.trim() || null,
          ]
        );
      } catch (err) {
        this.mapAtomicPgErrorToDomainError(err);
        throw err;
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_ORDER',
        entityId: id,
        actionType: 'ORDER_CONFIRMED_BY_FARMER',
        payload: { orderReference: orderRow.order_reference, notes: dto.notes ?? null },
      });

      const updated = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      notifyBuyer = {
        tenantId: orderRow.buyer_tenant_id,
        userId: orderRow.buyer_user_id,
        orderReference: orderRow.order_reference,
      };
      return this.hydrateOrderDetail(tx, updated.rows[0]);
    });

    if (notifyBuyer) {
      const n = notifyBuyer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'BUYER',
        notificationType: 'ORDER_CONFIRMED',
        entityType: 'MARKETPLACE_ORDER',
        entityId: detail.id,
        titleKey: 'notif.order_confirmed.title',
        bodyKey: 'notif.order_confirmed.body',
        localizedTitle: {
          en: `Order ${n.orderReference} Confirmed`,
          hi: `ऑर्डर ${n.orderReference} की पुष्टि हो गई`,
          mr: `ऑर्डर ${n.orderReference} निश्चित झाली`,
        },
        localizedBody: {
          en: `Farmer confirmed your order ${n.orderReference}. Produce quantity is committed.`,
          hi: `किसान ने आपका ऑर्डर ${n.orderReference} कन्फर्म कर दिया है।`,
          mr: `शेतकऱ्याने तुमची ऑर्डर ${n.orderReference} निश्चित केली आहे.`,
        },
        previewText: `Order ${n.orderReference} confirmed by farmer`,
      });
    }

    return detail;
  }

  public async rejectOrder(
    actor: RequestActorContext,
    orderId: string,
    dto: RejectOrderRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(orderId, 'orderId');
    const reason = (dto.reason ?? '').trim();
    if (!reason || reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_REASON_REQUIRED',
        title: 'Rejection Reason Required',
        farmerFriendlyDetail: 'Please provide a reason for rejecting this pending order.',
      });
    }

    let notifyBuyer: { tenantId: string; userId: string; orderReference: string } | null = this.emptySlot();
    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const pre = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      const orderRow = pre.rows[0];
      if (!orderRow || orderRow.farmer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the owning farmer can reject this order.',
        });
      }
      await this.assertFarmerCanOperateFarm(tx, actor, orderRow.farm_id);

      try {
        await tx.query(
          `SELECT * FROM public.app_gc09_release_order_inventory(
            $1::UUID, 'REJECTED', $2::UUID, 'FARMER', $3::UUID, $4::VARCHAR,
            $5::TEXT, $6::VARCHAR, $7::UUID, FALSE
          )`,
          [
            id,
            actor.tenantId,
            actor.userId,
            actorInfo.displayName,
            reason,
            `reject_${id}`,
            generateUuidV7(),
          ]
        );
      } catch (err) {
        this.mapAtomicPgErrorToDomainError(err);
        throw err;
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_ORDER',
        entityId: id,
        actionType: 'ORDER_REJECTED_BY_FARMER',
        payload: { orderReference: orderRow.order_reference, reason },
      });

      const updated = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      notifyBuyer = {
        tenantId: orderRow.buyer_tenant_id,
        userId: orderRow.buyer_user_id,
        orderReference: orderRow.order_reference,
      };
      return this.hydrateOrderDetail(tx, updated.rows[0]);
    });

    if (notifyBuyer) {
      const n = notifyBuyer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'BUYER',
        notificationType: 'ORDER_REJECTED',
        entityType: 'MARKETPLACE_ORDER',
        entityId: detail.id,
        titleKey: 'notif.order_rejected.title',
        bodyKey: 'notif.order_rejected.body',
        localizedTitle: {
          en: `Order ${n.orderReference} Not Confirmed`,
          hi: `ऑर्डर ${n.orderReference} किसान द्वारा अस्वीकृत`,
          mr: `ऑर्डर ${n.orderReference} शेतकऱ्याने नाकारली`,
        },
        localizedBody: {
          en: `Farmer could not confirm order ${n.orderReference}. Reserved quantity was released.`,
          hi: `किसान ने ऑर्डर ${n.orderReference} की पुष्टि नहीं की।`,
          mr: `शेतकऱ्याने ऑर्डर ${n.orderReference} निश्चित केली नाही.`,
        },
        previewText: `Order ${n.orderReference} rejected by farmer`,
      });
    }

    return detail;
  }

  public async advanceOrderStatus(
    actor: RequestActorContext,
    orderId: string,
    dto: AdvanceOrderStatusRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(orderId, 'orderId');
    const targetStatus = dto.targetStatus;

    let notifyOther: {
      tenantId: string;
      userId: string;
      role: 'BUYER' | 'FARMER';
      orderReference: string;
      status: string;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const res = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const order = res.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }

      const isFarmer = order.farmer_tenant_id === actor.tenantId;
      const isBuyer = order.buyer_tenant_id === actor.tenantId;
      if (!isFarmer && !isBuyer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to update this order.',
        });
      }

      // Role checks per transition
      if (['PROCESSING', 'READY_FOR_PICKUP', 'DISPATCHED'].includes(targetStatus)) {
        if (!isFarmer) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_FARMER_ONLY_TRANSITION',
            title: 'Farmer Action Only',
            farmerFriendlyDetail: `Only the farmer can mark an order as ${targetStatus}.`,
          });
        }
        await this.assertFarmerCanOperateFarm(tx, actor, order.farm_id);
      } else if (isFarmer) {
        await this.assertFarmerCanOperateFarm(tx, actor, order.farm_id);
      }

      const allowedTargets = VALID_FORWARD_TRANSITIONS[order.order_status] ?? [];
      if (!allowedTargets.includes(targetStatus)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_ORDER_TRANSITION',
          title: 'Invalid Order Transition',
          farmerFriendlyDetail: `Cannot move order directly from ${order.order_status} to ${targetStatus}.`,
        });
      }

      const timestampColumn =
        targetStatus === 'PROCESSING'
          ? 'processing_started_at'
          : targetStatus === 'READY_FOR_PICKUP'
            ? 'ready_for_pickup_at'
            : targetStatus === 'DISPATCHED'
              ? 'dispatched_at'
              : targetStatus === 'DELIVERED'
                ? 'delivered_at'
                : 'completed_at';

      const upd = await tx.query<OrderRow>(
        `UPDATE public.marketplace_orders
         SET order_status = $2,
             ${timestampColumn} = clock_timestamp(),
             status_reason = COALESCE($3, status_reason),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1 RETURNING *`,
        [id, targetStatus, dto.notes?.trim() || null]
      );

      // Reconcile confirmed -> fulfilled inventory when delivered or completed
      if (targetStatus === 'DELIVERED' || targetStatus === 'COMPLETED') {
        await tx.query(
          `SELECT * FROM public.app_gc09_fulfill_order_inventory($1::UUID, $2::UUID)`,
          [id, order.farmer_tenant_id]
        );
      }

      const actorRole: 'FARMER' | 'BUYER' = isFarmer ? 'FARMER' : 'BUYER';
      await tx.query(
        `INSERT INTO public.marketplace_order_history (
          id, order_id, farmer_tenant_id, buyer_tenant_id,
          from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
          reason_text, metadata_json
        ) VALUES ($1, $2, $3, $4, $5, $6, 'ORDER_STATUS_ADVANCED', $7, $8, $9, $10, $11::jsonb)`,
        [
          generateUuidV7(),
          id,
          order.farmer_tenant_id,
          order.buyer_tenant_id,
          order.order_status,
          targetStatus,
          actorRole,
          actor.userId,
          actorInfo.displayName,
          dto.notes?.trim() || `Status updated to ${targetStatus}`,
          JSON.stringify({ previousStatus: order.order_status, targetStatus }),
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_ORDER',
        entityId: id,
        actionType: `ORDER_STATUS_${targetStatus}`,
        payload: {
          orderReference: order.order_reference,
          fromStatus: order.order_status,
          toStatus: targetStatus,
        },
      });

      notifyOther = {
        tenantId: isFarmer ? order.buyer_tenant_id : order.farmer_tenant_id,
        userId: isFarmer ? order.buyer_user_id : order.farmer_user_id,
        role: isFarmer ? 'BUYER' : 'FARMER',
        orderReference: order.order_reference,
        status: targetStatus,
      };

      return this.hydrateOrderDetail(tx, upd.rows[0]);
    });

    if (notifyOther) {
      const n = notifyOther;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: n.role,
        notificationType: 'ORDER_STATUS_CHANGED',
        entityType: 'MARKETPLACE_ORDER',
        entityId: detail.id,
        titleKey: 'notif.order_status_changed.title',
        bodyKey: 'notif.order_status_changed.body',
        localizedTitle: {
          en: `Order ${n.orderReference} → ${n.status.replace(/_/g, ' ')}`,
          hi: `ऑर्डर ${n.orderReference} स्थिति बदली: ${n.status}`,
          mr: `ऑर्डर ${n.orderReference} स्थिती बदलली: ${n.status}`,
        },
        localizedBody: {
          en: `Order ${n.orderReference} is now ${n.status.replace(/_/g, ' ')}.`,
          hi: `ऑर्डर ${n.orderReference} अब ${n.status} अवस्था में है।`,
          mr: `ऑर्डर ${n.orderReference} आता ${n.status} स्थितीत आहे.`,
        },
        previewText: `Order ${n.orderReference} is now ${n.status}`,
      });
    }

    return detail;
  }

  public async requestOrExecuteOrderCancellation(
    actor: RequestActorContext,
    orderId: string,
    dto: RequestOrderCancellationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(orderId, 'orderId');
    const reason = (dto.reason ?? '').trim();
    if (!reason || reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_CANCELLATION_REASON_REQUIRED',
        title: 'Cancellation Reason Required',
        farmerFriendlyDetail: 'Every order cancellation requires a clear reason.',
      });
    }

    let notifyOther: {
      tenantId: string;
      userId: string;
      role: 'BUYER' | 'FARMER';
      notificationType: InAppNotificationType;
      orderReference: string;
      approvedImmediately: boolean;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const res = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const order = res.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }

      const isFarmer = order.farmer_tenant_id === actor.tenantId;
      const isBuyer = order.buyer_tenant_id === actor.tenantId;
      if (!isFarmer && !isBuyer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to cancel this order.',
        });
      }

      // Post-dispatch/delivery requires dispute workflow — never silently reverse inventory!
      if (['DISPATCHED', 'DELIVERED', 'COMPLETED'].includes(order.order_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_POST_DISPATCH_REQUIRES_DISPUTE',
          title: 'Dispute Workflow Required',
          farmerFriendlyDetail:
            'Orders that are already dispatched or delivered cannot be silently cancelled. Open a dispute instead.',
        });
      }

      if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(order.order_status)) {
        // Idempotent return if already cancelled
        return this.hydrateOrderDetail(tx, order);
      }

      const cancelReqId = generateUuidV7();
      if (isFarmer) {
        await this.assertFarmerCanOperateFarm(tx, actor, order.farm_id);
        await tx.query(
          `INSERT INTO public.marketplace_order_cancellation_requests (
            id, order_id, farmer_tenant_id, buyer_tenant_id,
            requested_by_role, requested_by_user_id, requested_by_display_name,
            request_reason, request_status, decided_by_role, decided_by_user_id,
            decision_notes, decided_at
          ) VALUES ($1, $2, $3, $4, 'FARMER', $5, $6, $7, 'APPROVED', 'FARMER', $5, $7, clock_timestamp())`,
          [
            cancelReqId,
            id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            actor.userId,
            actorInfo.displayName,
            reason,
          ]
        );

        try {
          await tx.query(
            `SELECT * FROM public.app_gc09_release_order_inventory(
              $1::UUID, 'CANCELLED', $2::UUID, 'FARMER', $3::UUID, $4::VARCHAR,
              $5::TEXT, $6::VARCHAR, $7::UUID, FALSE
            )`,
            [
              id,
              actor.tenantId,
              actor.userId,
              actorInfo.displayName,
              reason,
              `farmer_cancel_${id}`,
              generateUuidV7(),
            ]
          );
        } catch (err) {
          this.mapAtomicPgErrorToDomainError(err);
          throw err;
        }

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_ORDER',
          entityId: id,
          actionType: 'ORDER_CANCELLED_BY_FARMER',
          payload: { orderReference: order.order_reference, reason },
        });

        notifyOther = {
          tenantId: order.buyer_tenant_id,
          userId: order.buyer_user_id,
          role: 'BUYER',
          notificationType: 'ORDER_CANCELLATION_DECIDED',
          orderReference: order.order_reference,
          approvedImmediately: true,
        };
      } else {
        // Buyer creates a controlled cancellation request for farmer approval
        const pendingCheck = await tx.query<{ id: string }>(
          `SELECT id FROM public.marketplace_order_cancellation_requests
           WHERE order_id = $1 AND request_status = 'PENDING' LIMIT 1`,
          [id]
        );
        if (pendingCheck.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_CANCELLATION_REQUEST_ALREADY_PENDING',
            title: 'Cancellation Request Pending',
            farmerFriendlyDetail:
              'A cancellation request is already pending farmer review for this order.',
          });
        }

        await tx.query(
          `INSERT INTO public.marketplace_order_cancellation_requests (
            id, order_id, farmer_tenant_id, buyer_tenant_id,
            requested_by_role, requested_by_user_id, requested_by_display_name,
            request_reason, request_status
          ) VALUES ($1, $2, $3, $4, 'BUYER', $5, $6, $7, 'PENDING')`,
          [
            cancelReqId,
            id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            actor.userId,
            actorInfo.displayName,
            reason,
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_order_history (
            id, order_id, farmer_tenant_id, buyer_tenant_id,
            from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
            reason_text, metadata_json
          ) VALUES ($1, $2, $3, $4, $5, $5, 'ORDER_CANCELLATION_REQUESTED', 'BUYER', $6, $7, $8, $9::jsonb)`,
          [
            generateUuidV7(),
            id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            order.order_status,
            actor.userId,
            actorInfo.displayName,
            reason,
            JSON.stringify({ cancellationRequestId: cancelReqId }),
          ]
        );

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_ORDER',
          entityId: id,
          actionType: 'ORDER_CANCELLATION_REQUESTED_BY_BUYER',
          payload: {
            orderReference: order.order_reference,
            cancellationRequestId: cancelReqId,
            reason,
          },
        });

        notifyOther = {
          tenantId: order.farmer_tenant_id,
          userId: order.farmer_user_id,
          role: 'FARMER',
          notificationType: 'ORDER_CANCELLATION_REQUESTED',
          orderReference: order.order_reference,
          approvedImmediately: false,
        };
      }

      const updated = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      return this.hydrateOrderDetail(tx, updated.rows[0]);
    });

    if (notifyOther) {
      const n = notifyOther;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: n.role,
        notificationType: n.notificationType,
        entityType: 'MARKETPLACE_ORDER',
        entityId: detail.id,
        titleKey: n.approvedImmediately
          ? 'notif.order_cancelled.title'
          : 'notif.order_cancel_requested.title',
        bodyKey: n.approvedImmediately
          ? 'notif.order_cancelled.body'
          : 'notif.order_cancel_requested.body',
        localizedTitle: n.approvedImmediately
          ? {
              en: `Order ${n.orderReference} Cancelled`,
              hi: `ऑर्डर ${n.orderReference} रद्द किया गया`,
              mr: `ऑर्डर ${n.orderReference} रद्द केली गेली`,
            }
          : {
              en: `Cancellation Requested for ${n.orderReference}`,
              hi: `ऑर्डर ${n.orderReference} रद्द करने का अनुरोध`,
              mr: `ऑर्डर ${n.orderReference} रद्द करण्याची विनंती`,
            },
        localizedBody: n.approvedImmediately
          ? {
              en: `Order ${n.orderReference} was cancelled and reserved produce quantity was released.`,
              hi: `ऑर्डर ${n.orderReference} रद्द किया गया और आरक्षित मात्रा वापस उपलब्ध हो गई।`,
              mr: `ऑर्डर ${n.orderReference} रद्द केली आणि राखीव साठा मुक्त केला गेला.`,
            }
          : {
              en: `Buyer requested cancellation for order ${n.orderReference}. Please approve or reject.`,
              hi: `खरीदार ने ऑर्डर ${n.orderReference} रद्द करने का अनुरोध भेजा है।`,
              mr: `खरेदीदाराने ऑर्डर ${n.orderReference} रद्द करण्याची विनंती केली आहे.`,
            },
        previewText: n.approvedImmediately
          ? `Order ${n.orderReference} cancelled`
          : `Buyer requested cancellation for ${n.orderReference}`,
      });
    }

    return detail;
  }

  public async decideOrderCancellationRequest(
    actor: RequestActorContext,
    orderId: string,
    cancellationRequestId: string,
    dto: DecideOrderCancellationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const oId = this.assertUuid(orderId, 'orderId');
    const cId = this.assertUuid(cancellationRequestId, 'cancellationRequestId');
    const decisionNotes = (dto.decisionNotes ?? '').trim();
    if (!decisionNotes || decisionNotes.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_DECISION_NOTES_REQUIRED',
        title: 'Notes Required',
        farmerFriendlyDetail: 'Please provide notes explaining your cancellation decision.',
      });
    }

    let notifyBuyer: {
      tenantId: string;
      userId: string;
      orderReference: string;
      approved: boolean;
    } | null = this.emptySlot();

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const isAdmin = await this.isPlatformAdmin(tx, actor);

      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [oId]
      );
      const order = orderRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }

      const isFarmer = order.farmer_tenant_id === actor.tenantId;
      if (!isFarmer && !isAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_CANCELLATION_DECISION',
          title: 'Access Denied',
          farmerFriendlyDetail:
            'Only the farmer or an authorized platform administrator can decide this cancellation request.',
        });
      }
      if (isFarmer) {
        await this.assertFarmerCanOperateFarm(tx, actor, order.farm_id);
      }

      const reqRes = await tx.query<{
        id: string;
        request_status: string;
        request_reason: string;
      }>(
        `SELECT id, request_status, request_reason
         FROM public.marketplace_order_cancellation_requests
         WHERE id = $1 AND order_id = $2
         FOR UPDATE`,
        [cId, oId]
      );
      const cancelReq = reqRes.rows[0];
      if (!cancelReq) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CANCELLATION_REQUEST_NOT_FOUND',
          title: 'Cancellation Request Not Found',
          farmerFriendlyDetail: 'The specified cancellation request does not exist.',
        });
      }

      // Idempotent retry handling: if already approved & order cancelled, return without double-releasing inventory!
      if (cancelReq.request_status === 'APPROVED' && dto.decision === 'APPROVE') {
        return this.hydrateOrderDetail(tx, order);
      }
      if (cancelReq.request_status !== 'PENDING') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_CANCELLATION_ALREADY_DECIDED',
          title: 'Already Decided',
          farmerFriendlyDetail: `Cancellation request is already ${cancelReq.request_status}.`,
        });
      }

      const actorRole: 'FARMER' | 'ADMIN' = isFarmer ? 'FARMER' : 'ADMIN';

      if (dto.decision === 'APPROVE') {
        try {
          await tx.query(
            `SELECT * FROM public.app_gc09_release_order_inventory(
              $1::UUID, 'CANCELLED', $2::UUID, $3::VARCHAR, $4::UUID, $5::VARCHAR,
              $6::TEXT, $7::VARCHAR, $8::UUID, $9::BOOLEAN
            )`,
            [
              oId,
              actor.tenantId,
              actorRole,
              actor.userId,
              actorInfo.displayName,
              `${cancelReq.request_reason} (${decisionNotes})`,
              `cancel_req_${cId}`,
              generateUuidV7(),
              isAdmin,
            ]
          );
        } catch (err) {
          this.mapAtomicPgErrorToDomainError(err);
          throw err;
        }

        await tx.query(
          `UPDATE public.marketplace_order_cancellation_requests
           SET request_status = 'APPROVED',
               decided_by_role = $2,
               decided_by_user_id = $3,
               decision_notes = $4,
               decided_at = clock_timestamp(),
               updated_at = clock_timestamp()
           WHERE id = $1`,
          [cId, actorRole, actor.userId, decisionNotes]
        );
      } else {
        await tx.query(
          `UPDATE public.marketplace_order_cancellation_requests
           SET request_status = 'REJECTED',
               decided_by_role = $2,
               decided_by_user_id = $3,
               decision_notes = $4,
               decided_at = clock_timestamp(),
               updated_at = clock_timestamp()
           WHERE id = $1`,
          [cId, actorRole, actor.userId, decisionNotes]
        );

        await tx.query(
          `INSERT INTO public.marketplace_order_history (
            id, order_id, farmer_tenant_id, buyer_tenant_id,
            from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
            reason_text, metadata_json
          ) VALUES ($1, $2, $3, $4, $5, $5, 'ORDER_CANCELLATION_REJECTED', $6, $7, $8, $9, $10::jsonb)`,
          [
            generateUuidV7(),
            oId,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            order.order_status,
            actorRole,
            actor.userId,
            actorInfo.displayName,
            decisionNotes,
            JSON.stringify({ cancellationRequestId: cId }),
          ]
        );
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_ORDER',
        entityId: oId,
        actionType:
          dto.decision === 'APPROVE'
            ? 'ORDER_CANCELLATION_APPROVED'
            : 'ORDER_CANCELLATION_REJECTED',
        payload: {
          orderReference: order.order_reference,
          cancellationRequestId: cId,
          decision: dto.decision,
          decisionNotes,
        },
      });

      notifyBuyer = {
        tenantId: order.buyer_tenant_id,
        userId: order.buyer_user_id,
        orderReference: order.order_reference,
        approved: dto.decision === 'APPROVE',
      };

      const updated = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [oId]
      );
      return this.hydrateOrderDetail(tx, updated.rows[0]);
    });

    if (notifyBuyer) {
      const n = notifyBuyer;
      await this.emitCrossPartyNotification({
        recipientTenantId: n.tenantId,
        recipientUserId: n.userId,
        recipientRole: 'BUYER',
        notificationType: 'ORDER_CANCELLATION_DECIDED',
        entityType: 'MARKETPLACE_ORDER',
        entityId: detail.id,
        titleKey: 'notif.order_cancel_decided.title',
        bodyKey: 'notif.order_cancel_decided.body',
        localizedTitle: n.approved
          ? {
              en: `Cancellation Approved (${n.orderReference})`,
              hi: `रद्दीकरण स्वीकृत (${n.orderReference})`,
              mr: `रद्द करण्याची विनंती मंजूर (${n.orderReference})`,
            }
          : {
              en: `Cancellation Declined (${n.orderReference})`,
              hi: `रद्दीकरण अस्वीकृत (${n.orderReference})`,
              mr: `रद्द करण्याची विनंती नाकारली (${n.orderReference})`,
            },
        localizedBody: n.approved
          ? {
              en: `Your cancellation request for ${n.orderReference} was approved and inventory was released.`,
              hi: `${n.orderReference} रद्द करने का अनुरोध स्वीकार हो गया।`,
              mr: `${n.orderReference} रद्द करण्याची विनंती मंजूर झाली.`,
            }
          : {
              en: `Your cancellation request for ${n.orderReference} was declined. Order remains active.`,
              hi: `${n.orderReference} रद्द करने का अनुरोध अस्वीकार हो गया।`,
              mr: `${n.orderReference} रद्द करण्याची विनंती नाकारली गेली.`,
            },
        previewText: n.approved
          ? `Order ${n.orderReference} cancellation approved`
          : `Order ${n.orderReference} cancellation declined`,
      });
    }

    return detail;
  }

  public async raiseOrResolveDispute(
    actor: RequestActorContext,
    orderId: string,
    dto: RaiseOrResolveOrderDisputeRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(orderId, 'orderId');
    const reason = (dto.reason ?? '').trim();
    if (!reason || reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_DISPUTE_REASON_REQUIRED',
        title: 'Dispute Reason Required',
        farmerFriendlyDetail: 'Please explain the dispute or resolution details.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorDisplayName(tx, actor);
      const isAdmin = await this.isPlatformAdmin(tx, actor);

      const res = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const order = res.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }

      const isParticipant =
        order.buyer_tenant_id === actor.tenantId ||
        order.farmer_tenant_id === actor.tenantId;
      if (!isParticipant && !isAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to access this order.',
        });
      }

      const action = dto.resolutionAction ?? 'MARK_DISPUTED';
      if (action !== 'MARK_DISPUTED' && !isAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_ADMIN_ONLY_RESOLUTION',
          title: 'Administrator Required',
          farmerFriendlyDetail:
            'Only an authorized platform administrator can execute dispute resolution actions.',
        });
      }

      if (action === 'ADMIN_CANCEL_RELEASE') {
        try {
          await tx.query(
            `SELECT * FROM public.app_gc09_release_order_inventory(
              $1::UUID, 'CANCELLED', $2::UUID, 'ADMIN', $3::UUID, $4::VARCHAR,
              $5::TEXT, $6::VARCHAR, $7::UUID, TRUE
            )`,
            [
              id,
              actor.tenantId,
              actor.userId,
              actorInfo.displayName,
              reason,
              `admin_dispute_cancel_${id}`,
              generateUuidV7(),
            ]
          );
        } catch (err) {
          this.mapAtomicPgErrorToDomainError(err);
          throw err;
        }
      } else {
        const actorRole: 'BUYER' | 'FARMER' | 'ADMIN' = isAdmin
          ? 'ADMIN'
          : order.buyer_tenant_id === actor.tenantId
            ? 'BUYER'
            : 'FARMER';
        await tx.query(
          `UPDATE public.marketplace_orders
           SET order_status = 'DISPUTED',
               disputed_at = COALESCE(disputed_at, clock_timestamp()),
               status_reason = $2,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [id, reason]
        );
        await tx.query(
          `INSERT INTO public.marketplace_order_history (
            id, order_id, farmer_tenant_id, buyer_tenant_id,
            from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
            reason_text, metadata_json
          ) VALUES ($1, $2, $3, $4, $5, 'DISPUTED', 'ORDER_DISPUTE_OPENED', $6, $7, $8, $9, '{}'::jsonb)`,
          [
            generateUuidV7(),
            id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            order.order_status,
            actorRole,
            actor.userId,
            actorInfo.displayName,
            reason,
          ]
        );
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_ORDER',
        entityId: id,
        actionType: `ORDER_DISPUTE_${action}`,
        payload: { orderReference: order.order_reference, reason },
      });

      const updated = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      return this.hydrateOrderDetail(tx, updated.rows[0]);
    });
  }

  public async archiveOrderForView(
    actor: RequestActorContext,
    orderId: string
  ): Promise<{ readonly archived: true; readonly orderId: string }> {
    const id = this.assertUuid(orderId, 'orderId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const order = res.rows[0];
      if (
        !order ||
        (order.buyer_tenant_id !== actor.tenantId &&
          order.farmer_tenant_id !== actor.tenantId)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to archive this order view.',
        });
      }
      if (!['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(order.order_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ONLY_TERMINAL_ORDER_ARCHIVABLE',
          title: 'Active Order Cannot Be Archived',
          farmerFriendlyDetail:
            'Only completed, cancelled, rejected, or expired orders can be archived from your active view.',
        });
      }
      const isBuyer = order.buyer_tenant_id === actor.tenantId;
      await tx.query(
        `UPDATE public.marketplace_orders
         SET ${isBuyer ? 'archived_by_buyer' : 'archived_by_farmer'} = TRUE,
             updated_at = clock_timestamp()
         WHERE id = $1`,
        [id]
      );
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_ORDER',
        entityId: id,
        actionType: 'ORDER_VIEW_ARCHIVED',
        payload: { orderReference: order.order_reference, archivedBy: isBuyer ? 'BUYER' : 'FARMER' },
      });
      return { archived: true as const, orderId: id };
    });
  }

  public async listOrders(
    actor: RequestActorContext,
    filters: {
      readonly role: 'BUYER' | 'FARMER';
      readonly buyerProfileId?: string;
      readonly status?: MarketplaceOrderStatus | 'ALL' | 'ACTIVE';
      readonly search?: string;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly includeArchived?: boolean;
    }
  ): Promise<OrderListResponseDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let where =
        filters.role === 'BUYER'
          ? `buyer_tenant_id = $1`
          : `farmer_tenant_id = $1`;

      if (filters.role === 'BUYER' && filters.buyerProfileId && UUID_REGEX.test(filters.buyerProfileId)) {
        params.push(filters.buyerProfileId);
        where += ` AND buyer_profile_id = $${params.length}`;
      }
      if (!filters.includeArchived) {
        where +=
          filters.role === 'BUYER'
            ? ` AND archived_by_buyer = FALSE`
            : ` AND archived_by_farmer = FALSE`;
      }
      if (filters.search && filters.search.trim()) {
        params.push(`%${filters.search.trim()}%`);
        where += ` AND (order_reference ILIKE $${params.length} OR public_display_id ILIKE $${params.length} OR crop_name ILIKE $${params.length} OR buyer_display_name ILIKE $${params.length} OR farmer_display_name ILIKE $${params.length})`;
      }
      if (filters.fromDate && ISO_DATE_REGEX.test(filters.fromDate)) {
        params.push(filters.fromDate);
        where += ` AND created_at >= ($${params.length}::DATE)`;
      }
      if (filters.toDate && ISO_DATE_REGEX.test(filters.toDate)) {
        params.push(filters.toDate);
        where += ` AND created_at < ($${params.length}::DATE + INTERVAL '1 day')`;
      }

      const res = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE ${where} ORDER BY created_at DESC LIMIT 200`,
        params
      );

      const summary = {
        total: res.rows.length,
        pendingConfirmationCount: 0,
        confirmedCount: 0,
        processingCount: 0,
        readyForPickupCount: 0,
        dispatchedCount: 0,
        deliveredCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        rejectedCount: 0,
        disputedCount: 0,
        activeCount: 0,
      };

      const activeStatuses = new Set<MarketplaceOrderStatus>([
        'CONFIRMED',
        'PROCESSING',
        'READY_FOR_PICKUP',
        'DISPATCHED',
        'DELIVERED',
      ]);

      for (const o of res.rows) {
        if (o.order_status === 'PENDING_FARMER_CONFIRMATION') summary.pendingConfirmationCount += 1;
        else if (o.order_status === 'CONFIRMED') summary.confirmedCount += 1;
        else if (o.order_status === 'PROCESSING') summary.processingCount += 1;
        else if (o.order_status === 'READY_FOR_PICKUP') summary.readyForPickupCount += 1;
        else if (o.order_status === 'DISPATCHED') summary.dispatchedCount += 1;
        else if (o.order_status === 'DELIVERED') summary.deliveredCount += 1;
        else if (o.order_status === 'COMPLETED') summary.completedCount += 1;
        else if (o.order_status === 'CANCELLED') summary.cancelledCount += 1;
        else if (o.order_status === 'REJECTED') summary.rejectedCount += 1;
        else if (o.order_status === 'DISPUTED') summary.disputedCount += 1;
        if (activeStatuses.has(o.order_status)) summary.activeCount += 1;
      }

      const filteredRows =
        filters.status && filters.status !== 'ALL'
          ? filters.status === 'ACTIVE'
            ? res.rows.filter((o) => activeStatuses.has(o.order_status))
            : res.rows.filter((o) => o.order_status === filters.status)
          : res.rows;

      const items: MarketplaceOrderDetailDto[] = [];
      for (const row of filteredRows) {
        items.push(await this.hydrateOrderDetail(tx, row));
      }

      return { items, totalCount: items.length, summary };
    });
  }

  public async getOrderDetail(
    actor: RequestActorContext,
    orderId: string
  ): Promise<MarketplaceOrderDetailDto> {
    const id = this.assertUuid(orderId, 'orderId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 LIMIT 1`,
        [id]
      );
      const order = res.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found or access denied.',
        });
      }
      const isParticipant =
        order.buyer_tenant_id === actor.tenantId ||
        order.farmer_tenant_id === actor.tenantId;
      if (!isParticipant) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorized to view this order.',
        });
      }
      return this.hydrateOrderDetail(tx, order);
    });
  }

  public async getListingInventorySummary(
    actor: RequestActorContext,
    listingId: string
  ): Promise<ProduceLotInventorySummaryDto> {
    const id = this.assertUuid(listingId, 'listingId');
    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActorDisplayName(tx, actor);
    });
    const listing = await this.resolveListingForRfq(id);
    return {
      produceLotId: listing.produce_lot_id,
      listingId: listing.listing_id,
      physicalHarvestedLotBaseMilli: Number(listing.lot_normalized_base_milli),
      listingCapacityBaseMilli: Number(listing.normalized_base_milli),
      reservedBaseMilli: Number(listing.reserved_base_milli),
      confirmedBaseMilli: Number(listing.confirmed_base_milli),
      fulfilledBaseMilli: Number(listing.fulfilled_base_milli),
      availableUnreservedBaseMilli: Number(listing.available_unreserved_milli),
      unit: listing.unit,
    };
  }

  public async getCommerceDashboardSummary(
    actor: RequestActorContext,
    role: 'BUYER' | 'FARMER',
    buyerProfileId?: string
  ): Promise<CommerceDashboardSummaryDto> {
    const [rfqs, quotations, orders] = await Promise.all([
      this.listRfqs(actor, { role, buyerProfileId }),
      this.listQuotations(actor, { role, buyerProfileId }),
      this.listOrders(actor, { role, buyerProfileId }),
    ]);
    return {
      role,
      rfqSummary: rfqs.summary,
      quotationSummary: quotations.summary,
      orderSummary: orders.summary,
    };
  }

  private async hydrateOrderDetail(
    tx: TenantTransactionClient,
    order: OrderRow
  ): Promise<MarketplaceOrderDetailDto> {
    const linesRes = await tx.query<{
      id: string;
      line_number: number;
      listing_id: string;
      produce_lot_id: string;
      crop_name: string;
      variety_seed_name: string | null;
      quality_grade: ProduceQualityGrade;
      quantity: string | number;
      unit: MarketplaceQuantityUnit;
      unit_dimension: MarketplaceUnitDimension;
      normalized_base_milli: string | number;
      unit_price_inr: string | number;
      price_basis: MarketplacePriceUnit;
      line_subtotal_inr: string | number;
    }>(
      `SELECT * FROM public.marketplace_order_line_items WHERE order_id = $1 ORDER BY line_number ASC`,
      [order.id]
    );

    const resvRes = await tx.query<{
      id: string;
      order_id: string;
      quotation_id: string;
      listing_id: string;
      produce_lot_id: string;
      reserved_quantity: string | number;
      unit: MarketplaceQuantityUnit;
      unit_dimension: MarketplaceUnitDimension;
      reserved_base_milli: string | number;
      confirmed_base_milli: string | number;
      fulfilled_base_milli: string | number;
      released_base_milli: string | number;
      reservation_status: InventoryReservationStatus;
      reserved_at: string | Date;
      confirmed_at: string | Date | null;
      fulfilled_at: string | Date | null;
      released_at: string | Date | null;
      release_reason: string | null;
    }>(
      `SELECT * FROM public.produce_inventory_reservations WHERE order_id = $1 LIMIT 1`,
      [order.id]
    );

    const cancelRes = await tx.query<{
      id: string;
      order_id: string;
      requested_by_role: 'BUYER' | 'FARMER' | 'ADMIN';
      requested_by_display_name: string;
      request_reason: string;
      request_status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ESCALATED_DISPUTE';
      decided_by_role: 'BUYER' | 'FARMER' | 'ADMIN' | null;
      decision_notes: string | null;
      decided_at: string | Date | null;
      created_at: string | Date;
    }>(
      `SELECT * FROM public.marketplace_order_cancellation_requests WHERE order_id = $1 ORDER BY created_at DESC`,
      [order.id]
    );

    const historyRes = await tx.query<{
      id: string;
      order_id: string;
      from_status: string | null;
      to_status: string;
      event_type: string;
      actor_role: 'BUYER' | 'FARMER' | 'ADMIN' | 'SYSTEM';
      actor_display_name: string;
      reason_text: string | null;
      metadata_json: Record<string, unknown>;
      created_at: string | Date;
    }>(
      `SELECT * FROM public.marketplace_order_history WHERE order_id = $1 ORDER BY created_at ASC`,
      [order.id]
    );

    const r = resvRes.rows[0];
    const reservation: InventoryReservationDto | null = r
      ? {
          id: r.id,
          orderId: r.order_id,
          quotationId: r.quotation_id,
          listingId: r.listing_id,
          produceLotId: r.produce_lot_id,
          reservedQuantity: Number(r.reserved_quantity),
          unit: r.unit,
          unitDimension: r.unit_dimension,
          reservedBaseMilli: Number(r.reserved_base_milli),
          confirmedBaseMilli: Number(r.confirmed_base_milli),
          fulfilledBaseMilli: Number(r.fulfilled_base_milli),
          releasedBaseMilli: Number(r.released_base_milli),
          reservationStatus: r.reservation_status,
          reservedAt: this.toIsoTimestamp(r.reserved_at) ?? new Date().toISOString(),
          confirmedAt: this.toIsoTimestamp(r.confirmed_at),
          fulfilledAt: this.toIsoTimestamp(r.fulfilled_at),
          releasedAt: this.toIsoTimestamp(r.released_at),
          releaseReason: r.release_reason,
        }
      : null;

    return {
      id: order.id,
      orderReference: order.order_reference,
      publicDisplayId: order.public_display_id,
      clientAcceptanceId: order.client_acceptance_id,
      quotationId: order.quotation_id,
      quotationVersionId: order.quotation_version_id,
      rfqId: order.rfq_id,
      enquiryId: order.enquiry_id,
      traceability: {
        farmId: order.farm_id,
        farmPublicDisplayId: order.farm_public_display_id,
        landParcelId: order.land_parcel_id,
        plotId: order.plot_id,
        plotPublicDisplayId: order.plot_public_display_id,
        cropCycleId: order.crop_cycle_id,
        harvestId: order.harvest_id,
        harvestPublicDisplayId: order.harvest_public_display_id,
        produceLotId: order.produce_lot_id,
        produceLotPublicDisplayId: order.produce_lot_public_display_id,
        listingId: order.listing_id,
        listingPublicDisplayId: order.listing_public_display_id,
      },
      farmerDisplayName: order.farmer_display_name,
      farmDisplayAlias: order.farm_display_alias,
      buyerProfileId: order.buyer_profile_id,
      buyerPublicDisplayId: order.buyer_public_display_id,
      buyerDisplayName: order.buyer_display_name,
      buyerBusinessName: order.buyer_business_name,
      cropName: order.crop_name,
      varietySeedName: order.variety_seed_name,
      qualityGrade: order.quality_grade,
      qualityNotes: order.quality_notes,
      quantity: Number(order.quantity),
      unit: order.unit,
      unitDimension: order.unit_dimension,
      normalizedBaseMilli: Number(order.normalized_base_milli),
      agreedUnitPriceInr: Number(order.agreed_unit_price_inr),
      priceBasis: order.price_basis,
      currencyCode: 'INR',
      subtotalInr: Number(order.subtotal_inr),
      deliveryChargesInr: Number(order.delivery_charges_inr),
      taxOrOtherChargesInr: Number(order.tax_or_other_charges_inr),
      taxOrOtherChargesLabel: order.tax_or_other_charges_label,
      totalOrderValueInr: Number(order.total_order_value_inr),
      deliveryTerms: order.delivery_terms,
      pickupLocationLabel: order.pickup_location_label,
      deliveryLocationLabel: order.delivery_location_label,
      expectedFulfilmentDate: this.toIsoDate(order.expected_fulfilment_date),
      commercialRemarks: order.commercial_remarks,
      orderStatus: order.order_status,
      buyerAcceptedAt:
        this.toIsoTimestamp(order.buyer_accepted_at) ?? new Date().toISOString(),
      farmerConfirmedAt: this.toIsoTimestamp(order.farmer_confirmed_at),
      processingStartedAt: this.toIsoTimestamp(order.processing_started_at),
      readyForPickupAt: this.toIsoTimestamp(order.ready_for_pickup_at),
      dispatchedAt: this.toIsoTimestamp(order.dispatched_at),
      deliveredAt: this.toIsoTimestamp(order.delivered_at),
      completedAt: this.toIsoTimestamp(order.completed_at),
      cancelledAt: this.toIsoTimestamp(order.cancelled_at),
      rejectedAt: this.toIsoTimestamp(order.rejected_at),
      expiredAt: this.toIsoTimestamp(order.expired_at),
      disputedAt: this.toIsoTimestamp(order.disputed_at),
      statusReason: order.status_reason,
      archivedByBuyer: order.archived_by_buyer,
      archivedByFarmer: order.archived_by_farmer,
      lineItems: linesRes.rows.map(
        (li): OrderLineItemDto => ({
          id: li.id,
          lineNumber: li.line_number,
          listingId: li.listing_id,
          produceLotId: li.produce_lot_id,
          cropName: li.crop_name,
          varietySeedName: li.variety_seed_name,
          qualityGrade: li.quality_grade,
          quantity: Number(li.quantity),
          unit: li.unit,
          unitDimension: li.unit_dimension,
          normalizedBaseMilli: Number(li.normalized_base_milli),
          unitPriceInr: Number(li.unit_price_inr),
          priceBasis: li.price_basis,
          lineSubtotalInr: Number(li.line_subtotal_inr),
        })
      ),
      reservation,
      cancellationRequests: cancelRes.rows.map(
        (cr): OrderCancellationRequestDto => ({
          id: cr.id,
          orderId: cr.order_id,
          requestedByRole: cr.requested_by_role,
          requestedByDisplayName: cr.requested_by_display_name,
          requestReason: cr.request_reason,
          requestStatus: cr.request_status,
          decidedByRole: cr.decided_by_role,
          decisionNotes: cr.decision_notes,
          decidedAt: this.toIsoTimestamp(cr.decided_at),
          createdAt: this.toIsoTimestamp(cr.created_at) ?? new Date().toISOString(),
        })
      ),
      history: historyRes.rows.map(
        (h): OrderHistoryEventDto => ({
          id: h.id,
          orderId: h.order_id,
          fromStatus: h.from_status,
          toStatus: h.to_status,
          eventType: h.event_type,
          actorRole: h.actor_role,
          actorDisplayName: h.actor_display_name,
          reasonText: h.reason_text,
          metadata: h.metadata_json ?? {},
          createdAt: this.toIsoTimestamp(h.created_at) ?? new Date().toISOString(),
        })
      ),
      createdAt: this.toIsoTimestamp(order.created_at) ?? new Date().toISOString(),
      updatedAt: this.toIsoTimestamp(order.updated_at) ?? new Date().toISOString(),
      version: order.version,
    };
  }
}
