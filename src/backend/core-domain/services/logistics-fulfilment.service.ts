import {
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  DatabaseFoundationService,
  QueryResultRow,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationAdapterError } from '../../integrations/errors/integration-adapter.error';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type {
  AuthenticatedFarmerSessionResponseDto,
  DomainRole,
  RequestActorContext,
} from '../dto/core-domain.dto';
import type {
  AdminLogisticsDashboardDto,
  AssignTransporterRequestDto,
  BuyerLogisticsDashboardDto,
  CancelOrReplaceAssignmentRequestDto,
  CancelShipmentRequestDto,
  ConfirmBuyerDeliveryRequestDto,
  ConfirmPickupHandoverRequestDto,
  CreateDeliveryExceptionRequestDto,
  CreateShipmentRequestDto,
  DeliveryConfirmationDto,
  DeliveryExceptionDto,
  DeliveryExceptionStatus,
  DeliveryExceptionType,
  FarmerLogisticsDashboardDto,
  LogisticsMode,
  MarkReadyForPickupRequestDto,
  OfflineStatusSyncBatchRequestDto,
  OrderFulfilmentStatus,
  OrderQuantityReconciliationDto,
  PickupConfirmationDto,
  ProofMediaStage,
  QualityInspectionOutcome,
  RegisterTransporterWithOtpDto,
  RequestTransporterOtpDto,
  RequestTransporterOtpResponseDto,
  ResolveDeliveryExceptionRequestDto,
  SchedulePickupRequestDto,
  ShipmentDetailDto,
  ShipmentListResponseDto,
  ShipmentProofMediaDto,
  ShipmentStatus,
  ShipmentStatusHistoryDto,
  ShipmentSummaryDto,
  SubmitDeliveryProofRequestDto,
  TransportChargeDto,
  TransportChargePayeeType,
  TransportChargePayerRole,
  TransportChargeStatus,
  TransporterAcceptPickupRequestDto,
  TransporterEntityType,
  TransporterLogisticsDashboardDto,
  TransporterProfileDto,
  TransporterRegistrationSessionResponseDto,
  TransporterVehicleDto,
  TransporterVehicleType,
  TransportPaymentResponsibility,
  UpdateShipmentTransitStatusRequestDto,
  UpdateTransportChargeRequestDto,
  UpdateTransporterProfileDto,
  UploadShipmentProofMediaRequestDto,
  UpsertTransporterVehicleDto,
  VehicleCapacityUnit,
  VerifiedTransporterDirectoryItemDto,
  VerifyTransporterDto,
} from '../dto/logistics-fulfilment.dto';
import type {
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
} from '../dto/marketplace.dto';
import { CoreDomainService } from './core-domain.service';

const GLOBAL_AUTH_OTP_TENANT_ID = '00000000-0000-7000-8000-000000000001';
const DEFAULT_SESSION_TTL_SECONDS = 30 * 24 * 3600;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SHIPPABLE_ORDER_STATUSES = new Set([
  'CONFIRMED',
  'PROCESSING',
  'READY_FOR_PICKUP',
  'DISPATCHED',
  'DELIVERED',
]);

const TERMINAL_SHIPMENT_STATUSES = new Set<ShipmentStatus>([
  'COMPLETED',
  'CANCELLED',
  'RETURNED',
]);

const ARCHIVABLE_SHIPMENT_STATUSES = new Set<ShipmentStatus>([
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'RETURNED',
]);

const ALLOWED_SHIPMENT_TRANSITIONS: Readonly<
  Record<ShipmentStatus, readonly ShipmentStatus[]>
> = {
  PLANNED: [
    'TRANSPORTER_ASSIGNED',
    'PICKUP_SCHEDULED',
    'READY_FOR_PICKUP',
    'CANCELLED',
  ],
  TRANSPORTER_ASSIGNED: [
    'PLANNED',
    'PICKUP_SCHEDULED',
    'READY_FOR_PICKUP',
    'CANCELLED',
  ],
  PICKUP_SCHEDULED: [
    'TRANSPORTER_ASSIGNED',
    'READY_FOR_PICKUP',
    'PICKED_UP',
    'CANCELLED',
  ],
  READY_FOR_PICKUP: ['PICKED_UP', 'PICKUP_SCHEDULED', 'CANCELLED', 'DISPUTED'],
  PICKED_UP: [
    'IN_TRANSIT',
    'ARRIVED_AT_DESTINATION',
    'DELIVERY_PENDING_CONFIRMATION',
    'DELIVERY_FAILED',
    'RETURN_INITIATED',
    'DISPUTED',
  ],
  IN_TRANSIT: [
    'IN_TRANSIT',
    'ARRIVED_AT_DESTINATION',
    'DELIVERY_PENDING_CONFIRMATION',
    'DELIVERY_FAILED',
    'RETURN_INITIATED',
    'DISPUTED',
  ],
  ARRIVED_AT_DESTINATION: [
    'DELIVERY_PENDING_CONFIRMATION',
    'DELIVERY_FAILED',
    'RETURN_INITIATED',
    'DISPUTED',
  ],
  DELIVERY_PENDING_CONFIRMATION: [
    'DELIVERED',
    'COMPLETED',
    'DELIVERY_FAILED',
    'RETURN_INITIATED',
    'DISPUTED',
  ],
  DELIVERED: ['COMPLETED', 'DISPUTED', 'RETURN_INITIATED'],
  COMPLETED: [],
  CANCELLED: [],
  DELIVERY_FAILED: [
    'IN_TRANSIT',
    'ARRIVED_AT_DESTINATION',
    'DELIVERY_PENDING_CONFIRMATION',
    'RETURN_INITIATED',
    'DISPUTED',
  ],
  RETURN_INITIATED: ['RETURNED', 'DISPUTED'],
  RETURNED: [],
  DISPUTED: [
    'DELIVERED',
    'COMPLETED',
    'RETURN_INITIATED',
    'RETURNED',
    'IN_TRANSIT',
    'DELIVERY_PENDING_CONFIRMATION',
  ],
};

const VALID_VEHICLE_TYPES = new Set<TransporterVehicleType>([
  'MINI_TRUCK',
  'PICKUP_VAN',
  'TEMPO',
  'TRACTOR_TROLLEY',
  'TRUCK_6_WHEELER',
  'TRUCK_10_WHEELER',
  'REFRIGERATED_VAN',
  'OTHER',
]);

const VALID_LOGISTICS_MODES = new Set<LogisticsMode>([
  'BUYER_PICKUP',
  'FARMER_ARRANGED',
  'BUYER_ARRANGED',
  'THIRD_PARTY_TRANSPORTER',
]);

const VALID_PROOF_STAGES = new Set<ProofMediaStage>([
  'PICKUP_LOADING',
  'TRANSIT_CHECKPOINT',
  'DELIVERY_PROOF',
  'POD_DOCUMENT',
  'DAMAGE_EVIDENCE',
  'RETURN_PROOF',
]);

const VALID_EXCEPTION_TYPES = new Set<DeliveryExceptionType>([
  'BUYER_UNAVAILABLE',
  'PARTIAL_DELIVERY',
  'DAMAGED_PRODUCE',
  'QUANTITY_MISMATCH',
  'QUALITY_REJECTION',
  'TRANSPORTER_UNABLE_TO_DELIVER',
  'PICKUP_DISCREPANCY',
  'OTHER',
]);

const ALLOWED_PROOF_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

interface TransporterProfileRow extends QueryResultRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly user_id: string;
  readonly public_display_id: string;
  readonly transporter_name: string;
  readonly entity_type: TransporterEntityType;
  readonly mobile_e164: string;
  readonly email: string | null;
  readonly operating_regions_json: unknown;
  readonly vehicle_categories_json: unknown;
  readonly service_available: boolean;
  readonly verification_status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
  readonly verification_notes: string | null;
  readonly verified_by_user_id: string | null;
  readonly verified_at: string | Date | null;
  readonly preferred_locale: SupportedFarmerLocale;
  readonly is_archived: boolean;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

interface TransporterVehicleRow extends QueryResultRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly transporter_profile_id: string;
  readonly public_display_id: string;
  readonly vehicle_type: TransporterVehicleType;
  readonly registration_number: string;
  readonly capacity_value: string | number;
  readonly capacity_unit: VehicleCapacityUnit;
  readonly capacity_kg: string | number;
  readonly driver_name: string;
  readonly driver_mobile_e164: string;
  readonly is_available: boolean;
  readonly is_archived: boolean;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

interface ShipmentRow extends QueryResultRow {
  readonly id: string;
  readonly shipment_reference: string;
  readonly public_display_id: string;
  readonly client_shipment_id: string;
  readonly order_id: string;
  readonly order_reference: string;
  readonly farmer_tenant_id: string;
  readonly farmer_user_id: string;
  readonly farmer_display_name: string;
  readonly buyer_tenant_id: string;
  readonly buyer_profile_id: string;
  readonly buyer_user_id: string;
  readonly buyer_display_name: string;
  readonly transporter_tenant_id: string | null;
  readonly transporter_profile_id: string | null;
  readonly vehicle_id: string | null;
  readonly logistics_mode: LogisticsMode;
  readonly pickup_location_label: string;
  readonly delivery_location_label: string;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly planned_quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly planned_normalized_base_milli: string | number;
  readonly dispatched_quantity: string | number;
  readonly dispatched_normalized_base_milli: string | number;
  readonly delivered_quantity: string | number;
  readonly delivered_normalized_base_milli: string | number;
  readonly accepted_quantity: string | number;
  readonly accepted_normalized_base_milli: string | number;
  readonly rejected_quantity: string | number;
  readonly rejected_normalized_base_milli: string | number;
  readonly returned_quantity: string | number;
  readonly returned_normalized_base_milli: string | number;
  readonly scheduled_pickup_at: string | Date | null;
  readonly actual_pickup_at: string | Date | null;
  readonly expected_delivery_at: string | Date | null;
  readonly actual_delivery_at: string | Date | null;
  readonly estimated_arrival_at: string | Date | null;
  readonly agreed_transport_charges_paise: string | number;
  readonly transport_payment_responsibility: TransportPaymentResponsibility;
  readonly special_handling_instructions: string | null;
  readonly shipment_status: ShipmentStatus;
  readonly last_status_remarks: string | null;
  readonly last_location_label: string | null;
  readonly last_location_lat: string | number | null;
  readonly last_location_lng: string | number | null;
  readonly location_consent_granted: boolean;
  readonly pickup_otp_hash: string | null;
  readonly pickup_otp_expires_at: string | Date | null;
  readonly delivery_otp_hash: string | null;
  readonly delivery_otp_expires_at: string | Date | null;
  readonly archived_by_farmer: boolean;
  readonly archived_by_buyer: boolean;
  readonly archived_by_transporter: boolean;
  readonly created_by_role: string;
  readonly created_by_user_id: string;
  readonly created_at: string | Date;
  readonly updated_at: string | Date;
  readonly version: number;
}

interface OrderRow extends QueryResultRow {
  readonly id: string;
  readonly order_reference: string;
  readonly farmer_tenant_id: string;
  readonly farmer_user_id: string;
  readonly farmer_display_name: string;
  readonly buyer_tenant_id: string;
  readonly buyer_profile_id: string;
  readonly buyer_user_id: string;
  readonly buyer_display_name: string;
  readonly crop_name: string;
  readonly variety_seed_name: string | null;
  readonly quantity: string | number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly normalized_base_milli: string | number;
  readonly delivery_charges_inr: string | number;
  readonly delivery_terms: string;
  readonly pickup_location_label: string;
  readonly delivery_location_label: string | null;
  readonly order_status: string;
}

interface OrderReconciliationRow extends QueryResultRow {
  readonly id: string;
  readonly order_id: string;
  readonly order_reference: string;
  readonly farmer_tenant_id: string;
  readonly buyer_tenant_id: string;
  readonly unit: MarketplaceQuantityUnit;
  readonly unit_dimension: MarketplaceUnitDimension;
  readonly original_confirmed_quantity: string | number;
  readonly original_confirmed_base_milli: string | number;
  readonly reserved_quantity: string | number;
  readonly reserved_base_milli: string | number;
  readonly planned_shipment_quantity: string | number;
  readonly planned_shipment_base_milli: string | number;
  readonly dispatched_quantity: string | number;
  readonly dispatched_base_milli: string | number;
  readonly delivered_quantity: string | number;
  readonly delivered_base_milli: string | number;
  readonly accepted_quantity: string | number;
  readonly accepted_base_milli: string | number;
  readonly rejected_quantity: string | number;
  readonly rejected_base_milli: string | number;
  readonly returned_quantity: string | number;
  readonly returned_base_milli: string | number;
  readonly outstanding_quantity: string | number;
  readonly outstanding_base_milli: string | number;
  readonly fulfilment_status: OrderFulfilmentStatus;
  readonly updated_at: string | Date;
}

interface PendingNotificationPayload {
  readonly recipientTenantId: string;
  readonly recipientUserId: string | null;
  readonly recipientRole: 'BUYER' | 'FARMER';
  readonly notificationType: InAppNotificationType;
  readonly entityType: string;
  readonly entityId: string;
  readonly titleKey: string;
  readonly bodyKey: string;
  readonly previewText: string;
  readonly dedupKey: string;
}

function toIso(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  const parsed = new Date(v);
  return Number.isNaN(parsed.getTime()) ? String(v) : parsed.toISOString();
}

function toNum(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function maskPhone(phone: string | null | undefined): string {
  if (!phone) return 'XXXX';
  const clean = phone.trim();
  if (clean.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(clean.length - 4, 4))}${clean.slice(-4)}`;
}

function computeBaseMilliFactor(unit: MarketplaceQuantityUnit): number {
  switch (unit) {
    case 'GRAM':
      return 1_000; // 1 g = 1,000 mg (matches GC-03/GC-07/GC-09 normalized_base_milli)
    case 'KG':
      return 1_000_000;
    case 'QUINTAL':
      return 100_000_000;
    case 'METRIC_TONNE':
      return 1_000_000_000;
    case 'MILLILITRE':
      return 1_000;
    case 'LITRE':
      return 1_000_000;
    case 'PIECE_UNIT':
    case 'CRATE':
    case 'OTHER':
    default:
      return 1_000;
  }
}

function quantityToBaseMilli(
  qty: number,
  unit: MarketplaceQuantityUnit
): number {
  return Math.round(qty * computeBaseMilliFactor(unit));
}

function baseMilliToQuantity(
  baseMilli: number,
  unit: MarketplaceQuantityUnit
): number {
  const factor = computeBaseMilliFactor(unit);
  return Math.round((baseMilli / factor) * 1000) / 1000;
}

function parseJsonStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => String(item ?? '').trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

/**
 * GC-11 — KrishiSetu Logistics, Dispatch, Delivery & Proof of Fulfilment Service.
 * Reuses existing OTP auth, user_identities, tenants/memberships, marketplace_orders,
 * FILE_OBJECT_STORAGE + storage_object_blobs, Cloud SQL RLS, in_app_notifications,
 * and SHA-256 domain_audit_events without duplicating or modifying existing modules.
 */
@Injectable()
export class LogisticsFulfilmentService {
  /** Sliding-window OTP / confirmation attempt tracker for rate-limit protection. */
  private readonly otpAttemptTracker = new Map<
    string,
    { count: number; resetAtMs: number }
  >();

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService,
    @Inject(CoreDomainService)
    private readonly coreDomain: CoreDomainService
  ) {}

  // ==========================================================================
  // INTERNAL VALIDATION, AUTH, OTP & SECURITY HELPERS
  // ==========================================================================
  private normalizePhoneE164(raw: string | undefined): string {
    const cleaned = (raw ?? '').replace(/[\s\-()]/g, '').trim();
    if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned;
    if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
    if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
    throwFarmerDomainError({
      status: HttpStatus.BAD_REQUEST,
      errorCode: 'ERR_INVALID_PHONE_NUMBER',
      title: 'Invalid Mobile Number',
      farmerFriendlyDetail:
        'Please enter a valid 10-digit Indian mobile number (e.g., +9198XXXXXXXX).',
    });
  }

  private normalizeLocale(
    locale: string | undefined | null
  ): SupportedFarmerLocale {
    if (locale === 'hi' || locale === 'mr' || locale === 'en') return locale;
    return 'en';
  }

  private assertUuid(raw: string | undefined | null, label: string): string {
    const clean = (raw ?? '').trim();
    if (!UUID_REGEX.test(clean)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `The provided ${label} identifier is not valid.`,
      });
    }
    return clean;
  }

  private assertText(
    raw: string | undefined | null,
    label: string,
    minLen: number,
    maxLen: number
  ): string {
    const clean = (raw ?? '').trim();
    if (clean.length < minLen || clean.length > maxLen) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_INPUT',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `${label} must be between ${minLen} and ${maxLen} characters.`,
      });
    }
    return clean;
  }

  private hashOtp(shipmentId: string, purpose: 'PICKUP' | 'DELIVERY', otp: string): string {
    return createHash('sha256')
      .update(`gc11|${shipmentId}|${purpose}|${otp.trim()}`)
      .digest('hex');
  }

  private verifyOtpHashConstantTime(
    expectedHash: string,
    shipmentId: string,
    purpose: 'PICKUP' | 'DELIVERY',
    providedOtp: string
  ): boolean {
    const candidate = this.hashOtp(shipmentId, purpose, providedOtp);
    const a = Buffer.from(expectedHash, 'hex');
    const b = Buffer.from(candidate, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  private checkAndBumpOtpAttempt(bucketKey: string): void {
    const maxAttempts = Math.max(
      2,
      Number(process.env.LOGISTICS_OTP_MAX_ATTEMPTS ?? 5) || 5
    );
    const now = Date.now();
    const existing = this.otpAttemptTracker.get(bucketKey);
    if (!existing || existing.resetAtMs < now) {
      this.otpAttemptTracker.set(bucketKey, {
        count: 1,
        resetAtMs: now + 15 * 60 * 1000,
      });
      return;
    }
    if (existing.count >= maxAttempts) {
      throwFarmerDomainError({
        status: HttpStatus.TOO_MANY_REQUESTS,
        errorCode: 'ERR_LOGISTICS_OTP_RATE_LIMITED',
        title: 'Too Many Verification Attempts',
        farmerFriendlyDetail:
          'Too many incorrect confirmation attempts. Please wait 15 minutes or generate a fresh confirmation code.',
      });
    }
    existing.count += 1;
  }

  private clearOtpAttempts(bucketKey: string): void {
    this.otpAttemptTracker.delete(bucketKey);
  }

  private hashSessionToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getLogisticsAdminPhones(): Set<string> {
    const combined = [
      process.env.LOGISTICS_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_FINANCE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_MODERATOR_PHONES ?? '',
    ]
      .join(',')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return new Set(combined);
  }

  private async verifyActor(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<{
    readonly userId: string;
    readonly tenantId: string;
    readonly displayName: string;
    readonly phoneE164: string;
    readonly primaryRole: DomainRole;
    readonly isLogisticsAdmin: boolean;
  }> {
    const res = await tx.query<{
      id: string;
      display_name: string;
      phone_e164: string;
      primary_role: DomainRole;
    }>(
      `SELECT id, display_name, phone_e164, primary_role
       FROM public.user_accounts
       WHERE tenant_id = $1::UUID AND id = $2::UUID
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_ACTOR_NOT_FOUND',
        title: 'Account Verification Failed',
        farmerFriendlyDetail: 'Your active session could not be verified. Please sign in again.',
      });
    }
    const adminPhones = this.getLogisticsAdminPhones();
    const isLogisticsAdmin = adminPhones.has(row.phone_e164);
    return {
      userId: row.id,
      tenantId: actor.tenantId,
      displayName: row.display_name,
      phoneE164: row.phone_e164,
      primaryRole: row.primary_role,
      isLogisticsAdmin,
    };
  }

  private async requireLogisticsAdmin(
    actor: RequestActorContext
  ): Promise<{ readonly displayName: string; readonly phoneE164: string }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (!info.isLogisticsAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_LOGISTICS_ADMIN_REQUIRED',
          title: 'Logistics Administrator Required',
          farmerFriendlyDetail:
            'Only authorised KrishiSetu logistics administrators can perform this action.',
        });
      }
      return { displayName: info.displayName, phoneE164: info.phoneE164 };
    });
  }

  private async resolveEntityTenants(
    actorTenantId: string,
    entityKind: 'TRANSPORTER' | 'SHIPMENT' | 'EXCEPTION' | 'ORDER',
    entityId: string
  ): Promise<{
    farmerTenantId: string | null;
    buyerTenantId: string | null;
    transporterTenantId: string | null;
  } | null> {
    return this.db.withTenantTransaction(actorTenantId, async (tx) => {
      const res = await tx.query<{
        farmer_tenant_id: string | null;
        buyer_tenant_id: string | null;
        transporter_tenant_id: string | null;
      }>(
        `SELECT farmer_tenant_id, buyer_tenant_id, transporter_tenant_id
         FROM public.app_gc11_resolve_entity_tenants($1::VARCHAR, $2::UUID)`,
        [entityKind, entityId]
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        farmerTenantId: row.farmer_tenant_id,
        buyerTenantId: row.buyer_tenant_id,
        transporterTenantId: row.transporter_tenant_id,
      };
    });
  }

  private async recordAuditEvent(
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
    const id = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload);
    const sha256 = createHash('sha256')
      .update(
        `${params.tenantId}|${params.actorUserId}|${params.entityType}|${params.entityId}|${params.actionType}|${payloadJson}`
      )
      .digest('hex');
    await tx.query(
      `INSERT INTO public.domain_audit_events (
         id, tenant_id, actor_user_id, entity_type, entity_id,
         action_type, summary_text, payload_json, event_sha256
       ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5::UUID, $6, $7, $8::jsonb, $9)`,
      [
        id,
        params.tenantId,
        params.actorUserId,
        params.entityType,
        params.entityId,
        params.actionType,
        params.summaryText.slice(0, 280),
        payloadJson,
        sha256,
      ]
    );
  }

  private async emitNotificationBestEffort(
    n: PendingNotificationPayload
  ): Promise<void> {
    try {
      await this.db.withTenantTransaction(n.recipientTenantId, async (tx) => {
        let resolvedUserId = n.recipientUserId;
        if (!resolvedUserId) {
          const userRes = await tx.query<{ id: string }>(
            `SELECT id FROM public.user_accounts WHERE tenant_id = $1::UUID ORDER BY created_at ASC LIMIT 1`,
            [n.recipientTenantId]
          );
          resolvedUserId = userRes.rows[0]?.id ?? '';
        }
        if (!resolvedUserId) return;

        const existing = await tx.query<{ id: string }>(
          `SELECT id
           FROM public.in_app_notifications
           WHERE recipient_tenant_id = $1::UUID
             AND recipient_user_id = $2::UUID
             AND notification_type = $3
             AND entity_id = $4::UUID
             AND channel_dispatch_status_json->>'dedupKey' = $5
           LIMIT 1`,
          [
            n.recipientTenantId,
            resolvedUserId,
            n.notificationType,
            n.entityId,
            n.dedupKey,
          ]
        );
        if (existing.rows.length > 0) return;

        const localizedTitle = {
          en: n.titleKey,
          hi: n.titleKey,
          mr: n.titleKey,
        };
        const localizedBody = {
          en: n.previewText,
          hi: n.previewText,
          mr: n.previewText,
        };
        await tx.query(
          `INSERT INTO public.in_app_notifications (
             id, recipient_tenant_id, recipient_user_id, recipient_role,
             notification_type, entity_type, entity_id,
             title_key, body_key, localized_title_json, localized_body_json,
             preview_text, channel_dispatch_status_json, is_read
           ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4, $5, $6, $7::UUID, $8, $9, $10::jsonb, $11::jsonb, $12, $13::jsonb, FALSE)`,
          [
            generateUuidV7(),
            n.recipientTenantId,
            resolvedUserId,
            n.recipientRole,
            n.notificationType,
            n.entityType,
            n.entityId,
            n.titleKey,
            n.bodyKey,
            JSON.stringify(localizedTitle),
            JSON.stringify(localizedBody),
            n.previewText.slice(0, 300),
            JSON.stringify({ inApp: 'DELIVERED', dedupKey: n.dedupKey }),
          ]
        );
      });
    } catch {
      // Best-effort notification delivery must never fail the committed financial/logistics transaction
    }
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
    }>(`SELECT * FROM public.app_lookup_authenticated_workspaces($1::VARCHAR)`, [
      phoneE164,
    ]);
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
    }));
  }

  private async issueSessionForWorkspace(params: {
    readonly phoneE164: string;
    readonly targetTenantId: string;
    readonly targetUserId: string;
    readonly fingerprint: string;
    readonly locale: SupportedFarmerLocale;
  }): Promise<AuthenticatedFarmerSessionResponseDto> {
    const sessionId = generateUuidV7();
    const rawSessionToken = `krs_sess_${sessionId.replace(/-/g, '')}_${randomBytes(18).toString('hex')}`;
    const tokenHash = this.hashSessionToken(rawSessionToken);
    const expiresAt = new Date(Date.now() + DEFAULT_SESSION_TTL_SECONDS * 1000);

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

  private mapVehicleRow(
    v: TransporterVehicleRow,
    revealDriverMobile: boolean
  ): TransporterVehicleDto {
    return {
      id: v.id,
      publicDisplayId: v.public_display_id,
      transporterProfileId: v.transporter_profile_id,
      vehicleType: v.vehicle_type,
      registrationNumber: v.registration_number,
      capacityValue: toNum(v.capacity_value),
      capacityUnit: v.capacity_unit,
      capacityKg: toNum(v.capacity_kg),
      driverName: v.driver_name,
      driverMobileMasked: maskPhone(v.driver_mobile_e164),
      driverMobileE164: revealDriverMobile ? v.driver_mobile_e164 : null,
      isAvailable: v.is_available,
      isArchived: v.is_archived,
      createdAt: toIso(v.created_at) ?? new Date().toISOString(),
      updatedAt: toIso(v.updated_at) ?? new Date().toISOString(),
    };
  }

  private mapTransporterProfileRow(
    p: TransporterProfileRow,
    vehicles: readonly TransporterVehicleRow[],
    revealDriverMobile: boolean
  ): TransporterProfileDto {
    return {
      id: p.id,
      tenantId: p.tenant_id,
      userId: p.user_id,
      publicDisplayId: p.public_display_id,
      transporterName: p.transporter_name,
      entityType: p.entity_type,
      mobileMasked: maskPhone(p.mobile_e164),
      email: p.email,
      operatingRegions: parseJsonStringArray(p.operating_regions_json),
      vehicleCategories: parseJsonStringArray(
        p.vehicle_categories_json
      ) as TransporterVehicleType[],
      serviceAvailable: p.service_available,
      verificationStatus: p.verification_status,
      verificationNotes: p.verification_notes,
      verifiedAt: toIso(p.verified_at),
      preferredLocale: p.preferred_locale,
      vehicles: vehicles.map((v) => this.mapVehicleRow(v, revealDriverMobile)),
      createdAt: toIso(p.created_at) ?? new Date().toISOString(),
      updatedAt: toIso(p.updated_at) ?? new Date().toISOString(),
    };
  }

  private mapOrderReconciliationRow(
    r: OrderReconciliationRow
  ): OrderQuantityReconciliationDto {
    return {
      orderId: r.order_id,
      orderReference: r.order_reference,
      unit: r.unit,
      unitDimension: r.unit_dimension,
      originalConfirmedQuantity: toNum(r.original_confirmed_quantity),
      originalConfirmedBaseMilli: toNum(r.original_confirmed_base_milli),
      reservedQuantity: toNum(r.reserved_quantity),
      plannedShipmentQuantity: toNum(r.planned_shipment_quantity),
      dispatchedQuantity: toNum(r.dispatched_quantity),
      deliveredQuantity: toNum(r.delivered_quantity),
      acceptedQuantity: toNum(r.accepted_quantity),
      rejectedQuantity: toNum(r.rejected_quantity),
      returnedQuantity: toNum(r.returned_quantity),
      outstandingQuantity: toNum(r.outstanding_quantity),
      fulfilmentStatus: r.fulfilment_status,
      updatedAt: toIso(r.updated_at) ?? new Date().toISOString(),
    };
  }

  private assertValidTransition(
    currentStatus: ShipmentStatus,
    targetStatus: ShipmentStatus
  ): void {
    const allowed = ALLOWED_SHIPMENT_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(targetStatus)) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_INVALID_SHIPMENT_TRANSITION',
        title: 'Invalid Shipment Status Change',
        farmerFriendlyDetail: `Shipment cannot move from ${currentStatus} directly to ${targetStatus}.`,
      });
    }
  }

  private resolveParticipantRoleForShipment(
    actorTenantId: string,
    isLogisticsAdmin: boolean,
    shipment: ShipmentRow
  ): 'FARMER' | 'BUYER' | 'TRANSPORTER' | 'ADMIN' {
    if (shipment.farmer_tenant_id === actorTenantId) return 'FARMER';
    if (shipment.buyer_tenant_id === actorTenantId) return 'BUYER';
    if (
      shipment.transporter_tenant_id &&
      shipment.transporter_tenant_id === actorTenantId
    ) {
      return 'TRANSPORTER';
    }
    if (isLogisticsAdmin) return 'ADMIN';
    throwFarmerDomainError({
      status: HttpStatus.NOT_FOUND,
      errorCode: 'ERR_SHIPMENT_NOT_FOUND',
      title: 'Shipment Not Found',
      farmerFriendlyDetail: 'The requested shipment could not be found in your workspace.',
    });
  }

  private async lookupTransporterMeta(
    tx: TenantTransactionClient,
    transporterProfileId: string | null,
    vehicleId: string | null
  ): Promise<{
    transporterName: string | null;
    vehicleRegistrationNumber: string | null;
    vehicleType: TransporterVehicleType | null;
    driverName: string | null;
    driverMobileE164: string | null;
  }> {
    if (!transporterProfileId) {
      return {
        transporterName: null,
        vehicleRegistrationNumber: null,
        vehicleType: null,
        driverName: null,
        driverMobileE164: null,
      };
    }
    const res = await tx.query<{ result: Record<string, unknown> | null }>(
      `SELECT public.app_gc11_lookup_transporter_for_assignment($1::UUID, $2::UUID) AS result`,
      [transporterProfileId, vehicleId]
    );
    const payload = res.rows[0]?.result as
      | {
          transporter?: Record<string, unknown> | null;
          vehicle?: Record<string, unknown> | null;
        }
      | null
      | undefined;
    const trn = payload?.transporter ?? null;
    const veh = payload?.vehicle ?? null;
    return {
      transporterName: trn ? String(trn.transporter_name ?? '') || null : null,
      vehicleRegistrationNumber: veh
        ? String(veh.registration_number ?? '') || null
        : null,
      vehicleType: veh
        ? ((String(veh.vehicle_type ?? '') || null) as TransporterVehicleType | null)
        : null,
      driverName: veh ? String(veh.driver_name ?? '') || null : null,
      driverMobileE164: veh
        ? String(veh.driver_mobile_e164 ?? '') || null
        : null,
    };
  }

  private async mapShipmentSummary(
    tx: TenantTransactionClient,
    s: ShipmentRow,
    viewerRole: 'FARMER' | 'BUYER' | 'TRANSPORTER' | 'ADMIN'
  ): Promise<ShipmentSummaryDto> {
    const meta = await this.lookupTransporterMeta(
      tx,
      s.transporter_profile_id,
      s.vehicle_id
    );
    const archivedByCurrentRole =
      viewerRole === 'FARMER'
        ? s.archived_by_farmer
        : viewerRole === 'BUYER'
          ? s.archived_by_buyer
          : viewerRole === 'TRANSPORTER'
            ? s.archived_by_transporter
            : false;

    return {
      id: s.id,
      shipmentReference: s.shipment_reference,
      publicDisplayId: s.public_display_id,
      orderId: s.order_id,
      orderReference: s.order_reference,
      farmerTenantId: s.farmer_tenant_id,
      farmerDisplayName: s.farmer_display_name,
      buyerTenantId: s.buyer_tenant_id,
      buyerDisplayName: s.buyer_display_name,
      transporterTenantId: s.transporter_tenant_id,
      transporterProfileId: s.transporter_profile_id,
      transporterName: meta.transporterName,
      vehicleId: s.vehicle_id,
      vehicleRegistrationNumber: meta.vehicleRegistrationNumber,
      vehicleType: meta.vehicleType,
      driverName: meta.driverName,
      driverMobileMasked: meta.driverMobileE164
        ? maskPhone(meta.driverMobileE164)
        : null,
      // Authorized active shipment participants receive driver contact only when assigned
      driverMobileForParticipant:
        meta.driverMobileE164 &&
        !TERMINAL_SHIPMENT_STATUSES.has(s.shipment_status)
          ? meta.driverMobileE164
          : null,
      logisticsMode: s.logistics_mode,
      pickupLocationLabel: s.pickup_location_label,
      deliveryLocationLabel: s.delivery_location_label,
      cropName: s.crop_name,
      varietySeedName: s.variety_seed_name,
      plannedQuantity: toNum(s.planned_quantity),
      unit: s.unit,
      unitDimension: s.unit_dimension,
      dispatchedQuantity: toNum(s.dispatched_quantity),
      deliveredQuantity: toNum(s.delivered_quantity),
      acceptedQuantity: toNum(s.accepted_quantity),
      rejectedQuantity: toNum(s.rejected_quantity),
      returnedQuantity: toNum(s.returned_quantity),
      scheduledPickupAt: toIso(s.scheduled_pickup_at),
      actualPickupAt: toIso(s.actual_pickup_at),
      expectedDeliveryAt: toIso(s.expected_delivery_at),
      actualDeliveryAt: toIso(s.actual_delivery_at),
      estimatedArrivalAt: toIso(s.estimated_arrival_at),
      agreedTransportChargesPaise: toNum(s.agreed_transport_charges_paise),
      transportPaymentResponsibility: s.transport_payment_responsibility,
      specialHandlingInstructions: s.special_handling_instructions,
      shipmentStatus: s.shipment_status,
      lastStatusRemarks: s.last_status_remarks,
      lastLocationLabel: s.last_location_label,
      lastLocationLat:
        s.location_consent_granted && s.last_location_lat !== null
          ? toNum(s.last_location_lat)
          : null,
      lastLocationLng:
        s.location_consent_granted && s.last_location_lng !== null
          ? toNum(s.last_location_lng)
          : null,
      locationConsentGranted: s.location_consent_granted,
      archivedByCurrentRole,
      createdAt: toIso(s.created_at) ?? new Date().toISOString(),
      updatedAt: toIso(s.updated_at) ?? new Date().toISOString(),
      version: s.version,
    };
  }

  private async hydrateShipmentDetailInTx(
    tx: TenantTransactionClient,
    s: ShipmentRow,
    viewerRole: 'FARMER' | 'BUYER' | 'TRANSPORTER' | 'ADMIN',
    generatedOtpCode?: string | null
  ): Promise<ShipmentDetailDto> {
    const summary = await this.mapShipmentSummary(tx, s, viewerRole);

    const [pickupRes, deliveryRes, chargeRes, reconcilRes, mediaRes, excRes, histRes] =
      await Promise.all([
        tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_pickup_confirmations WHERE shipment_id = $1::UUID LIMIT 1`,
          [s.id]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_delivery_confirmations WHERE shipment_id = $1::UUID LIMIT 1`,
          [s.id]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_transport_charges WHERE shipment_id = $1::UUID LIMIT 1`,
          [s.id]
        ),
        tx.query<OrderReconciliationRow>(
          `SELECT * FROM public.marketplace_order_quantity_reconciliations WHERE order_id = $1::UUID LIMIT 1`,
          [s.order_id]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_shipment_proof_media WHERE shipment_id = $1::UUID ORDER BY created_at ASC`,
          [s.id]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_delivery_exceptions WHERE shipment_id = $1::UUID ORDER BY created_at DESC`,
          [s.id]
        ),
        tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_shipment_status_history WHERE shipment_id = $1::UUID ORDER BY created_at ASC`,
          [s.id]
        ),
      ]);

    const pRow = pickupRes.rows[0];
    const pickupConfirmation: PickupConfirmationDto | null = pRow
      ? {
          id: String(pRow.id),
          farmerReadyAt: toIso(pRow.farmer_ready_at as string | Date | null),
          transporterAcceptedAt: toIso(
            pRow.transporter_accepted_at as string | Date | null
          ),
          driverAcknowledgedAt: toIso(
            pRow.driver_acknowledged_at as string | Date | null
          ),
          driverAcknowledgementName:
            (pRow.driver_acknowledgement_name as string | null) ?? null,
          farmerHandoverConfirmedAt: toIso(
            pRow.farmer_handover_confirmed_at as string | Date | null
          ),
          pickupOtpVerified: Boolean(pRow.pickup_otp_verified),
          actualPickupAt: toIso(pRow.actual_pickup_at as string | Date | null),
          confirmedPickupQuantity:
            pRow.confirmed_pickup_quantity !== null &&
            pRow.confirmed_pickup_quantity !== undefined
              ? toNum(pRow.confirmed_pickup_quantity as string | number)
              : null,
          discrepancyRecorded: Boolean(pRow.discrepancy_recorded),
          discrepancyNotes: (pRow.discrepancy_notes as string | null) ?? null,
          pickupRemarks: (pRow.pickup_remarks as string | null) ?? null,
        }
      : null;

    const dRow = deliveryRes.rows[0];
    const deliveryConfirmation: DeliveryConfirmationDto | null = dRow
      ? {
          id: String(dRow.id),
          deliverySubmittedAt: toIso(
            dRow.delivery_submitted_at as string | Date | null
          ),
          deliverySubmittedByRole:
            (dRow.delivery_submitted_by_role as string | null) ?? null,
          buyerConfirmedAt: toIso(
            dRow.buyer_confirmed_at as string | Date | null
          ),
          recipientName: (dRow.recipient_name as string | null) ?? null,
          deliveryOtpVerified: Boolean(dRow.delivery_otp_verified),
          actualDeliveryAt: toIso(
            dRow.actual_delivery_at as string | Date | null
          ),
          deliveredQuantity: toNum(dRow.delivered_quantity as string | number),
          acceptedQuantity: toNum(dRow.accepted_quantity as string | number),
          rejectedQuantity: toNum(dRow.rejected_quantity as string | number),
          qualityInspectionOutcome:
            (dRow.quality_inspection_outcome as QualityInspectionOutcome) ??
            'PENDING',
          quantityDiscrepancyRecorded: Boolean(
            dRow.quantity_discrepancy_recorded
          ),
          damageOrRejectionReason:
            (dRow.damage_or_rejection_reason as string | null) ?? null,
          buyerRemarks: (dRow.buyer_remarks as string | null) ?? null,
        }
      : null;

    const cRow = chargeRes.rows[0];
    const transportCharge: TransportChargeDto | null = cRow
      ? {
          id: String(cRow.id),
          publicDisplayId: String(cRow.public_display_id),
          shipmentId: String(cRow.shipment_id),
          orderId: String(cRow.order_id),
          quotedAmountPaise: toNum(cRow.quoted_amount_paise as string | number),
          agreedAmountPaise: toNum(cRow.agreed_amount_paise as string | number),
          adjustmentAmountPaise: toNum(
            cRow.adjustment_amount_paise as string | number
          ),
          finalAmountPaise: toNum(cRow.final_amount_paise as string | number),
          currencyCode: 'INR',
          payerRole: cRow.payer_role as TransportChargePayerRole,
          payeeType: cRow.payee_type as TransportChargePayeeType,
          chargeStatus: cRow.charge_status as TransportChargeStatus,
          adjustmentReason: (cRow.adjustment_reason as string | null) ?? null,
          notes: (cRow.notes as string | null) ?? null,
          updatedAt: toIso(cRow.updated_at as string | Date) ?? new Date().toISOString(),
        }
      : null;

    const orderReconciliation = reconcilRes.rows[0]
      ? this.mapOrderReconciliationRow(reconcilRes.rows[0])
      : null;

    const proofMedia: ShipmentProofMediaDto[] = mediaRes.rows.map((m) => ({
      id: String(m.id),
      shipmentId: String(m.shipment_id),
      proofStage: m.proof_stage as ProofMediaStage,
      fileName: String(m.file_name),
      mimeType: String(m.mime_type),
      sizeBytes: toNum(m.size_bytes as string | number),
      sha256Checksum: String(m.sha256_checksum),
      caption: (m.caption as string | null) ?? null,
      uploadedByRole: m.uploaded_by_role as
        | 'FARMER'
        | 'BUYER'
        | 'TRANSPORTER'
        | 'ADMIN',
      uploadedByDisplayName: String(m.uploaded_by_display_name),
      downloadPath: `/api/v1/logistics/shipments/${s.id}/media/${String(m.id)}/download`,
      createdAt: toIso(m.created_at as string | Date) ?? new Date().toISOString(),
    }));

    const exceptions: DeliveryExceptionDto[] = excRes.rows.map((e) => ({
      id: String(e.id),
      exceptionReference: String(e.exception_reference),
      publicDisplayId: String(e.public_display_id),
      shipmentId: String(e.shipment_id),
      orderId: String(e.order_id),
      exceptionType: e.exception_type as DeliveryExceptionType,
      exceptionStatus: e.exception_status as DeliveryExceptionStatus,
      affectedQuantity:
        e.affected_quantity !== null && e.affected_quantity !== undefined
          ? toNum(e.affected_quantity as string | number)
          : null,
      raisedByRole: String(e.raised_by_role),
      raisedByDisplayName: String(e.raised_by_display_name),
      description: String(e.description),
      resolutionNotes: (e.resolution_notes as string | null) ?? null,
      resolvedByDisplayName:
        (e.resolved_by_display_name as string | null) ?? null,
      resolvedAt: toIso(e.resolved_at as string | Date | null),
      createdAt: toIso(e.created_at as string | Date) ?? new Date().toISOString(),
      updatedAt: toIso(e.updated_at as string | Date) ?? new Date().toISOString(),
    }));

    const statusHistory: ShipmentStatusHistoryDto[] = histRes.rows.map((h) => ({
      id: String(h.id),
      fromStatus: (h.from_status as ShipmentStatus | null) ?? null,
      toStatus: h.to_status as ShipmentStatus,
      eventType: String(h.event_type),
      idempotencyKey: (h.idempotency_key as string | null) ?? null,
      actorRole: h.actor_role as
        | 'FARMER'
        | 'BUYER'
        | 'TRANSPORTER'
        | 'ADMIN'
        | 'SYSTEM',
      actorDisplayName: String(h.actor_display_name),
      reasonText: (h.reason_text as string | null) ?? null,
      remarks: (h.remarks as string | null) ?? null,
      locationLabel: (h.location_label as string | null) ?? null,
      locationLat:
        Boolean(h.location_consent_granted) && h.location_lat !== null
          ? toNum(h.location_lat as string | number)
          : null,
      locationLng:
        Boolean(h.location_consent_granted) && h.location_lng !== null
          ? toNum(h.location_lng as string | number)
          : null,
      locationConsentGranted: Boolean(h.location_consent_granted),
      offlineCapturedAt: toIso(
        h.offline_captured_at as string | Date | null
      ),
      createdAt: toIso(h.created_at as string | Date) ?? new Date().toISOString(),
    }));

    return {
      ...summary,
      pickupConfirmation,
      deliveryConfirmation,
      transportCharge,
      orderReconciliation,
      proofMedia,
      exceptions,
      statusHistory,
      ...(generatedOtpCode ? { generatedOtpCode } : {}),
    };
  }

  /**
   * Recomputes exact order quantity reconciliation from all active shipments of an order
   * inside an already-locked tenant transaction (caller MUST hold `FOR UPDATE` on `marketplace_orders`).
   */
  private async recomputeOrderReconciliationInTx(
    tx: TenantTransactionClient,
    order: OrderRow
  ): Promise<OrderReconciliationRow> {
    const unit = order.unit;
    const confirmedMilli = toNum(order.normalized_base_milli);

    // Fetch current reserved quantity from GC-09 produce_inventory_reservations
    const resvRes = await tx.query<{ total_reserved: string | number }>(
      `SELECT COALESCE(SUM(reserved_base_milli), 0) AS total_reserved
       FROM public.produce_inventory_reservations
       WHERE order_id = $1::UUID AND reservation_status IN ('ACTIVE', 'FULFILLED')`,
      [order.id]
    );
    const reservedMilli = Math.min(
      confirmedMilli,
      toNum(resvRes.rows[0]?.total_reserved) || confirmedMilli
    );

    // Aggregate across all non-cancelled shipments for this order
    const aggRes = await tx.query<{
      planned_milli: string | number;
      dispatched_milli: string | number;
      delivered_milli: string | number;
      accepted_milli: string | number;
      rejected_milli: string | number;
      returned_milli: string | number;
      active_count: string | number;
      disputed_count: string | number;
      in_progress_count: string | number;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN shipment_status <> 'CANCELLED' THEN planned_normalized_base_milli ELSE 0 END), 0) AS planned_milli,
         COALESCE(SUM(CASE WHEN shipment_status <> 'CANCELLED' THEN dispatched_normalized_base_milli ELSE 0 END), 0) AS dispatched_milli,
         COALESCE(SUM(CASE WHEN shipment_status <> 'CANCELLED' THEN delivered_normalized_base_milli ELSE 0 END), 0) AS delivered_milli,
         COALESCE(SUM(CASE WHEN shipment_status <> 'CANCELLED' THEN accepted_normalized_base_milli ELSE 0 END), 0) AS accepted_milli,
         COALESCE(SUM(CASE WHEN shipment_status <> 'CANCELLED' THEN rejected_normalized_base_milli ELSE 0 END), 0) AS rejected_milli,
         COALESCE(SUM(CASE WHEN shipment_status <> 'CANCELLED' THEN returned_normalized_base_milli ELSE 0 END), 0) AS returned_milli,
         COUNT(*) FILTER (WHERE shipment_status <> 'CANCELLED') AS active_count,
         COUNT(*) FILTER (WHERE shipment_status = 'DISPUTED') AS disputed_count,
         COUNT(*) FILTER (WHERE shipment_status IN ('PICKED_UP','IN_TRANSIT','ARRIVED_AT_DESTINATION','DELIVERY_PENDING_CONFIRMATION','DELIVERY_FAILED')) AS in_progress_count
       FROM public.marketplace_shipments
       WHERE order_id = $1::UUID`,
      [order.id]
    );
    const agg = aggRes.rows[0];
    const plannedMilli = toNum(agg?.planned_milli);
    const dispatchedMilli = toNum(agg?.dispatched_milli);
    const deliveredMilli = toNum(agg?.delivered_milli);
    const acceptedMilli = toNum(agg?.accepted_milli);
    const rejectedMilli = toNum(agg?.rejected_milli);
    const returnedMilli = toNum(agg?.returned_milli);
    const activeCount = toNum(agg?.active_count);
    const disputedCount = toNum(agg?.disputed_count);
    const inProgressCount = toNum(agg?.in_progress_count);

    // Enforce exact mathematical invariant: delivered + outstanding <= confirmed
    if (plannedMilli > confirmedMilli) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_EXCESS_SHIPMENT_QUANTITY',
        title: 'Quantity Exceeds Order Limit',
        farmerFriendlyDetail:
          'Total planned shipment quantity cannot exceed the confirmed order quantity.',
      });
    }
    if (dispatchedMilli > confirmedMilli || deliveredMilli > confirmedMilli) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_EXCESS_DISPATCH_OR_DELIVERY_QUANTITY',
        title: 'Quantity Exceeds Order Limit',
        farmerFriendlyDetail:
          'Total dispatched or delivered quantity cannot exceed the confirmed order quantity.',
      });
    }

    const outstandingMilli = Math.max(0, confirmedMilli - deliveredMilli);

    let fulfilmentStatus: OrderFulfilmentStatus = 'UNPLANNED';
    if (disputedCount > 0) {
      fulfilmentStatus = 'DISPUTED';
    } else if (returnedMilli >= confirmedMilli && confirmedMilli > 0) {
      fulfilmentStatus = 'RETURNED';
    } else if (acceptedMilli >= confirmedMilli && confirmedMilli > 0) {
      fulfilmentStatus = 'FULFILLED';
    } else if (deliveredMilli > 0) {
      fulfilmentStatus = 'PARTIALLY_DELIVERED';
    } else if (inProgressCount > 0 || dispatchedMilli > 0) {
      fulfilmentStatus = 'IN_PROGRESS';
    } else if (activeCount > 0) {
      fulfilmentStatus = 'PLANNED';
    }

    const upsertRes = await tx.query<OrderReconciliationRow>(
      `INSERT INTO public.marketplace_order_quantity_reconciliations (
         id, order_id, order_reference, farmer_tenant_id, buyer_tenant_id,
         unit, unit_dimension,
         original_confirmed_quantity, original_confirmed_base_milli,
         reserved_quantity, reserved_base_milli,
         planned_shipment_quantity, planned_shipment_base_milli,
         dispatched_quantity, dispatched_base_milli,
         delivered_quantity, delivered_base_milli,
         accepted_quantity, accepted_base_milli,
         rejected_quantity, rejected_base_milli,
         returned_quantity, returned_base_milli,
         outstanding_quantity, outstanding_base_milli,
         fulfilment_status
       ) VALUES (
         $1::UUID, $2::UUID, $3, $4::UUID, $5::UUID,
         $6, $7,
         $8, $9::BIGINT,
         $10, $11::BIGINT,
         $12, $13::BIGINT,
         $14, $15::BIGINT,
         $16, $17::BIGINT,
         $18, $19::BIGINT,
         $20, $21::BIGINT,
         $22, $23::BIGINT,
         $24, $25::BIGINT,
         $26
       )
       ON CONFLICT (order_id) DO UPDATE SET
         reserved_quantity = EXCLUDED.reserved_quantity,
         reserved_base_milli = EXCLUDED.reserved_base_milli,
         planned_shipment_quantity = EXCLUDED.planned_shipment_quantity,
         planned_shipment_base_milli = EXCLUDED.planned_shipment_base_milli,
         dispatched_quantity = EXCLUDED.dispatched_quantity,
         dispatched_base_milli = EXCLUDED.dispatched_base_milli,
         delivered_quantity = EXCLUDED.delivered_quantity,
         delivered_base_milli = EXCLUDED.delivered_base_milli,
         accepted_quantity = EXCLUDED.accepted_quantity,
         accepted_base_milli = EXCLUDED.accepted_base_milli,
         rejected_quantity = EXCLUDED.rejected_quantity,
         rejected_base_milli = EXCLUDED.rejected_base_milli,
         returned_quantity = EXCLUDED.returned_quantity,
         returned_base_milli = EXCLUDED.returned_base_milli,
         outstanding_quantity = EXCLUDED.outstanding_quantity,
         outstanding_base_milli = EXCLUDED.outstanding_base_milli,
         fulfilment_status = EXCLUDED.fulfilment_status,
         updated_at = clock_timestamp(),
         version = public.marketplace_order_quantity_reconciliations.version + 1
       RETURNING *`,
      [
        generateUuidV7(),
        order.id,
        order.order_reference,
        order.farmer_tenant_id,
        order.buyer_tenant_id,
        unit,
        order.unit_dimension,
        toNum(order.quantity),
        confirmedMilli,
        baseMilliToQuantity(reservedMilli, unit),
        reservedMilli,
        baseMilliToQuantity(plannedMilli, unit),
        plannedMilli,
        baseMilliToQuantity(dispatchedMilli, unit),
        dispatchedMilli,
        baseMilliToQuantity(deliveredMilli, unit),
        deliveredMilli,
        baseMilliToQuantity(acceptedMilli, unit),
        acceptedMilli,
        baseMilliToQuantity(rejectedMilli, unit),
        rejectedMilli,
        baseMilliToQuantity(returnedMilli, unit),
        returnedMilli,
        baseMilliToQuantity(outstandingMilli, unit),
        outstandingMilli,
        fulfilmentStatus,
      ]
    );
    return upsertRes.rows[0];
  }

  // ==========================================================================
  // 1. TRANSPORTER REGISTRATION, PROFILE, VEHICLES & VERIFICATION
  // ==========================================================================
  public async requestTransporterOtp(
    dto: RequestTransporterOtpDto
  ): Promise<RequestTransporterOtpResponseDto> {
    const phoneE164 = this.normalizePhoneE164(dto.phoneE164);
    const fingerprint =
      dto.clientDeviceFingerprint?.trim() || 'krishisetu-transporter-web-v1';
    const idempotencyKey = `transporter_otp_${phoneE164}_${Date.now()}_${randomBytes(4).toString('hex')}`;

    const authPort = this.integrations.getPort('AUTH_OTP');
    const challenge = await authPort.issueOtpChallenge({
      tenantId: GLOBAL_AUTH_OTP_TENANT_ID,
      phoneE164,
      purpose: 'LOGIN',
      clientDeviceFingerprint: fingerprint,
      idempotencyKey,
    });

    const otpDeliveryMode = challenge.otpDeliveryMode ?? 'SMS';
    const demoCode =
      challenge.demoOtpCode ?? challenge.testOnlyDeterministicOtp;
    const isMockMode = otpDeliveryMode === 'MOCK' && Boolean(demoCode);
    const expiresAtIso = new Date(
      Date.now() + (challenge.expiresInSeconds ?? 300) * 1000
    ).toISOString();

    return {
      challengeId: challenge.challengeId,
      maskedPhone: maskPhone(phoneE164),
      expiresAtIso,
      deliveryMode: isMockMode ? 'MOCK' : 'SMS',
      ...(isMockMode && demoCode
        ? {
            demoOtpCode: demoCode,
            devNotice: 'Development Demo OTP — Not an SMS',
          }
        : {}),
    };
  }

  public async registerOrSignInTransporterWithOtp(
    dto: RegisterTransporterWithOtpDto
  ): Promise<TransporterRegistrationSessionResponseDto> {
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
      dto.clientDeviceFingerprint?.trim() || 'krishisetu-transporter-web-v1';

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
          title: 'Verification Code Error',
          farmerFriendlyDetail:
            'This verification code is invalid, expired, or temporarily locked.',
        });
      }
      throw err;
    }

    const existingWorkspaces = await this.lookupAllWorkspacesForPhone(phoneE164);
    const existingTrnWs = existingWorkspaces.find(
      (w) => w.membershipRole === 'TRANSPORTER'
    );

    let transporterTenantId: string;
    let transporterUserId: string;
    let isNewTransporter = false;

    if (existingTrnWs) {
      transporterTenantId = existingTrnWs.tenantId;
      transporterUserId = existingTrnWs.userId;
    } else {
      isNewTransporter = true;
      const transporterName = this.assertText(
        dto.transporterName,
        'transporter name',
        2,
        180
      );
      const entityType: TransporterEntityType =
        dto.entityType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL';
      const email =
        dto.email && dto.email.trim().length > 0
          ? dto.email.trim().toLowerCase().slice(0, 180)
          : null;
      const operatingRegions = (dto.operatingRegions ?? [])
        .map((r) => r.trim())
        .filter(Boolean)
        .slice(0, 20);
      const vehicleCategories = (dto.vehicleCategories ?? []).filter((c) =>
        VALID_VEHICLE_TYPES.has(c)
      );

      // Reuse shared user_identities (same mobile can hold farmer, buyer & transporter workspaces)
      const identityCandidateId = generateUuidV7();
      const identityPublicId = buildPublicDisplayId(
        'KRS',
        'IN',
        'USR',
        identityCandidateId
      );
      await this.db.queryAsAppUser(
        `SELECT identity_id
         FROM public.app_resolve_or_create_user_identity(
           $1::VARCHAR, $2::VARCHAR, $3::VARCHAR, TRUE, $4::UUID, $5::VARCHAR
         )`,
        [phoneE164, transporterName, locale, identityCandidateId, identityPublicId]
      );

      transporterTenantId = generateUuidV7();
      transporterUserId = generateUuidV7();
      const suffix = transporterTenantId.replace(/-/g, '').slice(-8).toUpperCase();
      const tenantCode = `TRN${suffix}`;
      const userPublicId = buildPublicDisplayId(
        tenantCode,
        'IN',
        'TRN',
        transporterUserId
      );
      const autoVerify =
        (process.env.TRANSPORTER_AUTO_VERIFY ?? 'false').toLowerCase() === 'true';

      await this.db.withTenantTransaction(transporterTenantId, async (tx) => {
        await tx.query(
          `INSERT INTO public.tenants (
             id, tenant_code, deployment_tier, display_name, primary_locale, status
           ) VALUES ($1::UUID, $2, 'SAAS_SHARED', $3, $4, 'ACTIVE')`,
          [
            transporterTenantId,
            tenantCode,
            `${transporterName} — Transporter`.slice(0, 160),
            locale,
          ]
        );
        await tx.query(
          `INSERT INTO public.tenant_entitlements (
             id, tenant_id, plan_code, max_farms, max_plots, max_land_area_hectares,
             max_active_users, voice_input_enabled, organic_cert_enabled, standalone_estate_enabled
           ) VALUES ($1::UUID, $2::UUID, 'FREE_TRANSPORTER_LOGISTICS', 1, 1, 1.0000, 5, TRUE, FALSE, FALSE)`,
          [generateUuidV7(), transporterTenantId]
        );
        await tx.query(
          `INSERT INTO public.user_accounts (
             id, tenant_id, public_display_id, display_name, phone_e164,
             primary_role, preferred_locale, account_lifecycle_status
           ) VALUES ($1::UUID, $2::UUID, $3, $4, $5, 'TRANSPORTER', $6, 'ACTIVE')`,
          [
            transporterUserId,
            transporterTenantId,
            userPublicId,
            transporterName.slice(0, 160),
            phoneE164,
            locale,
          ]
        );
        // STRICT SEPARATION: Zero farmer or buyer permissions granted by default!
        await tx.query(
          `INSERT INTO public.tenant_memberships (
             id, tenant_id, user_id, membership_role,
             can_manage_farms, can_manage_parcels, can_manage_plots, can_view_financials, status
           ) VALUES ($1::UUID, $2::UUID, $3::UUID, 'TRANSPORTER', FALSE, FALSE, FALSE, FALSE, 'ACTIVE')`,
          [generateUuidV7(), transporterTenantId, transporterUserId]
        );

        const profileId = generateUuidV7();
        const profileDisplayId = buildPublicDisplayId(
          tenantCode,
          'IN',
          'TRN',
          profileId
        );
        await tx.query(
          `INSERT INTO public.transporter_profiles (
             id, tenant_id, user_id, public_display_id, transporter_name, entity_type,
             mobile_e164, email, operating_regions_json, vehicle_categories_json,
             service_available, verification_status, verified_at, preferred_locale
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4, $5, $6,
             $7, $8, $9::jsonb, $10::jsonb,
             TRUE, $11, $12::TIMESTAMPTZ, $13
           )`,
          [
            profileId,
            transporterTenantId,
            transporterUserId,
            profileDisplayId,
            transporterName,
            entityType,
            phoneE164,
            email,
            JSON.stringify(operatingRegions),
            JSON.stringify(vehicleCategories),
            autoVerify ? 'VERIFIED' : 'PENDING_VERIFICATION',
            autoVerify ? new Date().toISOString() : null,
            locale,
          ]
        );

        await this.recordAuditEvent(tx, {
          tenantId: transporterTenantId,
          actorUserId: transporterUserId,
          entityType: 'TRANSPORTER_PROFILE',
          entityId: profileId,
          actionType: 'TRANSPORTER_REGISTERED',
          summaryText: `Transporter "${transporterName}" registered (${entityType})`,
          payload: {
            profileId,
            entityType,
            verificationStatus: autoVerify ? 'VERIFIED' : 'PENDING_VERIFICATION',
          },
        });
      });
    }

    const session = await this.issueSessionForWorkspace({
      phoneE164,
      targetTenantId: transporterTenantId,
      targetUserId: transporterUserId,
      fingerprint,
      locale,
    });

    const transporterProfile = await this.getMyTransporterProfile({
      tenantId: transporterTenantId,
      userId: transporterUserId,
      locale,
    });

    return {
      session,
      transporterProfile,
      isNewTransporter,
    };
  }

  public async getMyTransporterProfile(
    actor: RequestActorContext
  ): Promise<TransporterProfileDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const profRes = await tx.query<TransporterProfileRow>(
        `SELECT * FROM public.transporter_profiles WHERE tenant_id = $1::UUID LIMIT 1`,
        [actor.tenantId]
      );
      const profile = profRes.rows[0];
      if (!profile) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_TRANSPORTER_PROFILE_NOT_FOUND',
          title: 'Transporter Profile Not Found',
          farmerFriendlyDetail:
            'No transporter profile is registered in this workspace.',
        });
      }
      const vehRes = await tx.query<TransporterVehicleRow>(
        `SELECT * FROM public.transporter_vehicles
         WHERE transporter_profile_id = $1::UUID AND is_archived = FALSE
         ORDER BY created_at DESC`,
        [profile.id]
      );
      return this.mapTransporterProfileRow(profile, vehRes.rows, true);
    });
  }

  public async updateMyTransporterProfile(
    actor: RequestActorContext,
    dto: UpdateTransporterProfileDto
  ): Promise<TransporterProfileDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const profRes = await tx.query<TransporterProfileRow>(
        `SELECT * FROM public.transporter_profiles WHERE tenant_id = $1::UUID FOR UPDATE`,
        [actor.tenantId]
      );
      const existing = profRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_TRANSPORTER_PROFILE_NOT_FOUND',
          title: 'Transporter Profile Not Found',
          farmerFriendlyDetail: 'Please register as a transporter first.',
        });
      }

      const nextName = dto.transporterName
        ? this.assertText(dto.transporterName, 'transporter name', 2, 180)
        : existing.transporter_name;
      const nextEntityType =
        dto.entityType === 'COMPANY' || dto.entityType === 'INDIVIDUAL'
          ? dto.entityType
          : existing.entity_type;
      const nextEmail =
        dto.email !== undefined
          ? dto.email?.trim().toLowerCase().slice(0, 180) || null
          : existing.email;
      const nextRegions =
        dto.operatingRegions !== undefined
          ? dto.operatingRegions
              .map((r) => r.trim())
              .filter(Boolean)
              .slice(0, 20)
          : parseJsonStringArray(existing.operating_regions_json);
      const nextCategories =
        dto.vehicleCategories !== undefined
          ? dto.vehicleCategories.filter((c) => VALID_VEHICLE_TYPES.has(c))
          : parseJsonStringArray(existing.vehicle_categories_json);
      const nextAvailable =
        dto.serviceAvailable !== undefined
          ? Boolean(dto.serviceAvailable)
          : existing.service_available;
      const nextLocale = dto.preferredLocale
        ? this.normalizeLocale(dto.preferredLocale)
        : existing.preferred_locale;

      const updated = await tx.query<TransporterProfileRow>(
        `UPDATE public.transporter_profiles
         SET transporter_name = $2,
             entity_type = $3,
             email = $4,
             operating_regions_json = $5::jsonb,
             vehicle_categories_json = $6::jsonb,
             service_available = $7,
             preferred_locale = $8,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          existing.id,
          nextName,
          nextEntityType,
          nextEmail,
          JSON.stringify(nextRegions),
          JSON.stringify(nextCategories),
          nextAvailable,
          nextLocale,
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'TRANSPORTER_PROFILE',
        entityId: existing.id,
        actionType: 'TRANSPORTER_PROFILE_UPDATED',
        summaryText: `Transporter profile "${nextName}" updated`,
        payload: { serviceAvailable: nextAvailable, operatingRegions: nextRegions },
      });

      const vehRes = await tx.query<TransporterVehicleRow>(
        `SELECT * FROM public.transporter_vehicles
         WHERE transporter_profile_id = $1::UUID AND is_archived = FALSE
         ORDER BY created_at DESC`,
        [existing.id]
      );
      return this.mapTransporterProfileRow(updated.rows[0], vehRes.rows, true);
    });
  }

  public async upsertTransporterVehicle(
    actor: RequestActorContext,
    dto: UpsertTransporterVehicleDto
  ): Promise<TransporterVehicleDto> {
    if (!VALID_VEHICLE_TYPES.has(dto.vehicleType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_VEHICLE_TYPE',
        title: 'Invalid Vehicle Type',
        farmerFriendlyDetail: 'Please select a valid agricultural transport vehicle type.',
      });
    }
    const regNumber = this.assertText(
      dto.registrationNumber,
      'vehicle registration number',
      4,
      32
    )
      .toUpperCase()
      .replace(/\s+/g, '');
    const capacityValue = Number(dto.capacityValue);
    if (!Number.isFinite(capacityValue) || capacityValue <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_VEHICLE_CAPACITY',
        title: 'Invalid Vehicle Capacity',
        farmerFriendlyDetail: 'Vehicle capacity must be greater than zero.',
      });
    }
    const capacityUnit: VehicleCapacityUnit =
      dto.capacityUnit === 'METRIC_TONNE' ? 'METRIC_TONNE' : 'KG';
    const capacityKg =
      capacityUnit === 'METRIC_TONNE'
        ? Math.round(capacityValue * 1000 * 1000) / 1000
        : Math.round(capacityValue * 1000) / 1000;
    const driverName = this.assertText(dto.driverName, 'driver name', 2, 160);
    const driverMobile = this.normalizePhoneE164(dto.driverMobileE164);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const profRes = await tx.query<TransporterProfileRow>(
        `SELECT * FROM public.transporter_profiles WHERE tenant_id = $1::UUID LIMIT 1`,
        [actor.tenantId]
      );
      const profile = profRes.rows[0];
      if (!profile) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_TRANSPORTER_ROLE_REQUIRED',
          title: 'Transporter Account Required',
          farmerFriendlyDetail: 'Only registered transporters can manage vehicles.',
        });
      }

      const vehicleId = generateUuidV7();
      const publicDisplayId = buildPublicDisplayId(
        'KRS',
        'IN',
        'VEH',
        vehicleId
      );
      const res = await tx.query<TransporterVehicleRow>(
        `INSERT INTO public.transporter_vehicles (
           id, tenant_id, transporter_profile_id, public_display_id,
           vehicle_type, registration_number, capacity_value, capacity_unit, capacity_kg,
           driver_name, driver_mobile_e164, is_available
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4,
           $5, $6, $7, $8, $9,
           $10, $11, $12
         )
         ON CONFLICT (tenant_id, registration_number) DO UPDATE SET
           vehicle_type = EXCLUDED.vehicle_type,
           capacity_value = EXCLUDED.capacity_value,
           capacity_unit = EXCLUDED.capacity_unit,
           capacity_kg = EXCLUDED.capacity_kg,
           driver_name = EXCLUDED.driver_name,
           driver_mobile_e164 = EXCLUDED.driver_mobile_e164,
           is_available = EXCLUDED.is_available,
           is_archived = FALSE,
           updated_at = clock_timestamp(),
           version = public.transporter_vehicles.version + 1
         RETURNING *`,
        [
          vehicleId,
          actor.tenantId,
          profile.id,
          publicDisplayId,
          dto.vehicleType,
          regNumber,
          capacityValue,
          capacityUnit,
          capacityKg,
          driverName,
          driverMobile,
          dto.isAvailable ?? true,
        ]
      );
      const row = res.rows[0];

      // Keep vehicle_categories_json synchronized
      const cats = new Set(parseJsonStringArray(profile.vehicle_categories_json));
      cats.add(dto.vehicleType);
      await tx.query(
        `UPDATE public.transporter_profiles
         SET vehicle_categories_json = $2::jsonb, updated_at = clock_timestamp()
         WHERE id = $1::UUID`,
        [profile.id, JSON.stringify([...cats])]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'TRANSPORTER_VEHICLE',
        entityId: row.id,
        actionType: 'TRANSPORTER_VEHICLE_UPSERTED',
        summaryText: `Vehicle ${regNumber} (${dto.vehicleType}, ${capacityKg} kg) saved`,
        payload: {
          vehicleId: row.id,
          registrationNumber: regNumber,
          capacityKg,
          driverMobileMasked: maskPhone(driverMobile),
        },
      });

      return this.mapVehicleRow(row, true);
    });
  }

  public async listVerifiedTransporters(
    actor: RequestActorContext,
    filters?: { readonly region?: string; readonly vehicleType?: string }
  ): Promise<readonly VerifiedTransporterDirectoryItemDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const res = await tx.query<{ rows_json: unknown }>(
        `SELECT public.app_gc11_list_verified_transporters($1::VARCHAR, $2::VARCHAR, 100) AS rows_json`,
        [filters?.region?.trim() || null, filters?.vehicleType?.trim() || null]
      );
      const arr = Array.isArray(res.rows[0]?.rows_json)
        ? (res.rows[0].rows_json as Record<string, unknown>[])
        : [];
      return arr.map((r) => ({
        id: String(r.id),
        tenantId: String(r.tenant_id),
        publicDisplayId: String(r.public_display_id),
        transporterName: String(r.transporter_name),
        entityType: r.entity_type as TransporterEntityType,
        maskedMobile: String(r.masked_mobile ?? 'XXXX'),
        operatingRegions: parseJsonStringArray(r.operating_regions_json),
        vehicleCategories: parseJsonStringArray(
          r.vehicle_categories_json
        ) as TransporterVehicleType[],
        serviceAvailable: Boolean(r.service_available),
        verificationStatus: r.verification_status as
          | 'PENDING_VERIFICATION'
          | 'VERIFIED'
          | 'REJECTED'
          | 'SUSPENDED',
        preferredLocale: (r.preferred_locale as SupportedFarmerLocale) ?? 'en',
        availableVehicles: Array.isArray(r.available_vehicles)
          ? (r.available_vehicles as VerifiedTransporterDirectoryItemDto['availableVehicles'])
          : [],
      }));
    });
  }

  public async verifyTransporterAsAdmin(
    actor: RequestActorContext,
    transporterProfileId: string,
    dto: VerifyTransporterDto
  ): Promise<TransporterProfileDto> {
    const cleanId = this.assertUuid(transporterProfileId, 'transporter profile');
    if (
      dto.decision !== 'VERIFIED' &&
      dto.decision !== 'REJECTED' &&
      dto.decision !== 'SUSPENDED'
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_VERIFICATION_DECISION',
        title: 'Invalid Verification Decision',
        farmerFriendlyDetail: 'Decision must be VERIFIED, REJECTED, or SUSPENDED.',
      });
    }
    const adminInfo = await this.requireLogisticsAdmin(actor);
    const resolved = await this.resolveEntityTenants(
      actor.tenantId,
      'TRANSPORTER',
      cleanId
    );
    if (!resolved?.transporterTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_TRANSPORTER_NOT_FOUND',
        title: 'Transporter Not Found',
        farmerFriendlyDetail: 'The requested transporter profile was not found.',
      });
    }

    return this.db.withTenantTransaction(
      resolved.transporterTenantId,
      async (tx) => {
        const res = await tx.query<TransporterProfileRow>(
          `UPDATE public.transporter_profiles
           SET verification_status = $2::TEXT,
               verification_notes = $3,
               verified_by_user_id = $4::UUID,
               verified_at = CASE WHEN $2::TEXT = 'VERIFIED' THEN clock_timestamp() ELSE verified_at END,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            cleanId,
            dto.decision,
            dto.notes?.trim().slice(0, 500) || null,
            actor.userId,
          ]
        );
        const updated = res.rows[0];
        if (!updated) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_TRANSPORTER_NOT_FOUND',
            title: 'Transporter Not Found',
            farmerFriendlyDetail: 'The requested transporter profile was not found.',
          });
        }
        await this.recordAuditEvent(tx, {
          tenantId: resolved.transporterTenantId!,
          actorUserId: actor.userId,
          entityType: 'TRANSPORTER_PROFILE',
          entityId: cleanId,
          actionType: `TRANSPORTER_${dto.decision}`,
          summaryText: `Transporter "${updated.transporter_name}" marked ${dto.decision} by ${adminInfo.displayName}`,
          payload: { decision: dto.decision, notes: dto.notes ?? null },
        });
        const vehRes = await tx.query<TransporterVehicleRow>(
          `SELECT * FROM public.transporter_vehicles WHERE transporter_profile_id = $1::UUID AND is_archived = FALSE ORDER BY created_at DESC`,
          [cleanId]
        );
        return this.mapTransporterProfileRow(updated, vehRes.rows, true);
      }
    );
  }

  // ==========================================================================
  // 2. SHIPMENT CREATION, ASSIGNMENT, CANCELLATION & RESCHEDULING
  // ==========================================================================
  public async createShipment(
    actor: RequestActorContext,
    dto: CreateShipmentRequestDto
  ): Promise<ShipmentDetailDto> {
    const orderId = this.assertUuid(dto.orderId, 'order');
    if (!VALID_LOGISTICS_MODES.has(dto.logisticsMode)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_LOGISTICS_MODE',
        title: 'Invalid Logistics Mode',
        farmerFriendlyDetail: 'Please select a valid delivery or pickup logistics mode.',
      });
    }

    const clientShipmentId =
      dto.clientShipmentId?.trim().slice(0, 96) ||
      `shp-${orderId.slice(-8)}-${generateUuidV7().slice(-8)}`;
    const quotedPaise = Math.max(0, Math.round(dto.quotedTransportChargesPaise ?? dto.agreedTransportChargesPaise ?? 0));
    const agreedPaise = Math.max(0, Math.round(dto.agreedTransportChargesPaise ?? 0));

    let pendingNotifications: PendingNotificationPayload[] = [];
    let viewerRole: 'FARMER' | 'BUYER' | 'TRANSPORTER' | 'ADMIN' = 'FARMER';

    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);

        // Lock parent order row to guarantee zero race conditions under live PostgreSQL concurrency
        const orderRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
          [orderId]
        );
        const order = orderRes.rows[0];
        if (!order) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_ORDER_NOT_FOUND',
            title: 'Order Not Found',
            farmerFriendlyDetail:
              'The specified order could not be found in your workspace.',
          });
        }

        if (order.farmer_tenant_id === actor.tenantId) {
          viewerRole = 'FARMER';
        } else if (order.buyer_tenant_id === actor.tenantId) {
          viewerRole = 'BUYER';
        } else if (info.isLogisticsAdmin) {
          viewerRole = 'ADMIN';
        } else {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_SHIPMENT_CREATE_FORBIDDEN',
            title: 'Not Authorised',
            farmerFriendlyDetail:
              'Only the farmer, buyer, or logistics administrator of this order can create shipments.',
          });
        }

        if (!SHIPPABLE_ORDER_STATUSES.has(order.order_status)) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_ORDER_NOT_CONFIRMED_FOR_SHIPMENT',
            title: 'Order Not Eligible for Shipment',
            farmerFriendlyDetail: `Shipments can only be created for confirmed orders (current status: ${order.order_status}).`,
          });
        }

        // Idempotent replay check
        const existingRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments
           WHERE order_id = $1::UUID AND client_shipment_id = $2
           LIMIT 1`,
          [orderId, clientShipmentId]
        );
        if (existingRes.rows[0]) {
          return this.hydrateShipmentDetailInTx(tx, existingRes.rows[0], viewerRole);
        }

        // Ensure reconciliation ledger exists & compute remaining unallocated quantity
        const currentReconcil = await this.recomputeOrderReconciliationInTx(tx, order);
        const confirmedMilli = toNum(currentReconcil.original_confirmed_base_milli);
        const alreadyPlannedMilli = toNum(currentReconcil.planned_shipment_base_milli);
        const remainingUnplannedMilli = Math.max(0, confirmedMilli - alreadyPlannedMilli);

        if (remainingUnplannedMilli <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_ORDER_FULLY_PLANNED',
            title: 'Order Quantity Already Allocated',
            farmerFriendlyDetail:
              'The entire confirmed quantity for this order is already covered by active shipments.',
          });
        }

        const plannedQuantity =
          dto.plannedQuantity !== undefined
            ? Number(dto.plannedQuantity)
            : baseMilliToQuantity(remainingUnplannedMilli, order.unit);
        if (!Number.isFinite(plannedQuantity) || plannedQuantity <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_SHIPMENT_QUANTITY',
            title: 'Invalid Shipment Quantity',
            farmerFriendlyDetail: 'Planned shipment quantity must be greater than zero.',
          });
        }
        const plannedMilli = quantityToBaseMilli(plannedQuantity, order.unit);
        if (plannedMilli > remainingUnplannedMilli) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_EXCESS_SHIPMENT_QUANTITY',
            title: 'Exceeds Remaining Order Quantity',
            farmerFriendlyDetail: `Requested shipment quantity (${plannedQuantity} ${order.unit}) exceeds remaining unplanned order quantity (${baseMilliToQuantity(remainingUnplannedMilli, order.unit)} ${order.unit}).`,
          });
        }

        // Optional transporter & vehicle assignment validation
        let transporterTenantId: string | null = null;
        let transporterProfileId: string | null = null;
        let vehicleId: string | null = null;
        let initialStatus: ShipmentStatus = 'PLANNED';

        if (dto.transporterProfileId) {
          const cleanTrnId = this.assertUuid(
            dto.transporterProfileId,
            'transporter profile'
          );
          const cleanVehId = dto.vehicleId
            ? this.assertUuid(dto.vehicleId, 'vehicle')
            : null;
          const lookupRes = await tx.query<{
            result: {
              transporter?: Record<string, unknown> | null;
              vehicle?: Record<string, unknown> | null;
            } | null;
          }>(
            `SELECT public.app_gc11_lookup_transporter_for_assignment($1::UUID, $2::UUID) AS result`,
            [cleanTrnId, cleanVehId]
          );
          const trn = lookupRes.rows[0]?.result?.transporter;
          const veh = lookupRes.rows[0]?.result?.vehicle;
          if (!trn) {
            throwFarmerDomainError({
              status: HttpStatus.NOT_FOUND,
              errorCode: 'ERR_TRANSPORTER_NOT_FOUND',
              title: 'Transporter Not Found',
              farmerFriendlyDetail: 'The selected transporter profile does not exist.',
            });
          }
          if (trn.verification_status !== 'VERIFIED') {
            throwFarmerDomainError({
              status: HttpStatus.CONFLICT,
              errorCode: 'ERR_TRANSPORTER_NOT_VERIFIED',
              title: 'Transporter Not Verified',
              farmerFriendlyDetail: `Transporter must be VERIFIED before assignment (current status: ${String(trn.verification_status)}).`,
            });
          }
          if (cleanVehId && !veh) {
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: 'ERR_VEHICLE_NOT_FOUND',
              title: 'Vehicle Not Found',
              farmerFriendlyDetail:
                'The selected vehicle does not belong to this transporter.',
            });
          }
          transporterTenantId = String(trn.tenant_id);
          transporterProfileId = cleanTrnId;
          vehicleId = cleanVehId;
          initialStatus = 'TRANSPORTER_ASSIGNED';
        }

        if (dto.scheduledPickupAtIso) {
          initialStatus = 'PICKUP_SCHEDULED';
        }

        const shipmentId = generateUuidV7();
        const refSuffix = shipmentId.replace(/-/g, '').slice(-6).toUpperCase();
        const shipmentRef = `SHP-${new Date().getUTCFullYear()}-${refSuffix}`;
        const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'SHP', shipmentId);

        const defaultResponsibility: TransportPaymentResponsibility =
          dto.logisticsMode === 'BUYER_PICKUP'
            ? 'BUYER_PICKUP_NONE'
            : dto.logisticsMode === 'BUYER_ARRANGED'
              ? 'BUYER_PAID'
              : 'FARMER_PAID';
        const responsibility =
          dto.transportPaymentResponsibility ?? defaultResponsibility;

        const pickupLabel =
          dto.pickupLocationLabel?.trim().slice(0, 240) ||
          order.pickup_location_label;
        const deliveryLabel =
          dto.deliveryLocationLabel?.trim().slice(0, 240) ||
          order.delivery_location_label ||
          order.pickup_location_label;

        const insertRes = await tx.query<ShipmentRow>(
          `INSERT INTO public.marketplace_shipments (
             id, shipment_reference, public_display_id, client_shipment_id,
             order_id, order_reference,
             farmer_tenant_id, farmer_user_id, farmer_display_name,
             buyer_tenant_id, buyer_profile_id, buyer_user_id, buyer_display_name,
             transporter_tenant_id, transporter_profile_id, vehicle_id,
             logistics_mode, pickup_location_label, delivery_location_label,
             crop_name, variety_seed_name,
             planned_quantity, unit, unit_dimension, planned_normalized_base_milli,
             scheduled_pickup_at, expected_delivery_at,
             agreed_transport_charges_paise, transport_payment_responsibility,
             special_handling_instructions, shipment_status,
             created_by_role, created_by_user_id
           ) VALUES (
             $1::UUID, $2, $3, $4,
             $5::UUID, $6,
             $7::UUID, $8::UUID, $9,
             $10::UUID, $11::UUID, $12::UUID, $13,
             $14::UUID, $15::UUID, $16::UUID,
             $17, $18, $19,
             $20, $21,
             $22, $23, $24, $25::BIGINT,
             $26::TIMESTAMPTZ, $27::TIMESTAMPTZ,
             $28::BIGINT, $29,
             $30, $31,
             $32, $33::UUID
           ) RETURNING *`,
          [
            shipmentId,
            shipmentRef,
            publicDisplayId,
            clientShipmentId,
            order.id,
            order.order_reference,
            order.farmer_tenant_id,
            order.farmer_user_id,
            order.farmer_display_name,
            order.buyer_tenant_id,
            order.buyer_profile_id,
            order.buyer_user_id,
            order.buyer_display_name,
            transporterTenantId,
            transporterProfileId,
            vehicleId,
            dto.logisticsMode,
            pickupLabel,
            deliveryLabel,
            order.crop_name,
            order.variety_seed_name,
            plannedQuantity,
            order.unit,
            order.unit_dimension,
            plannedMilli,
            dto.scheduledPickupAtIso ?? null,
            dto.expectedDeliveryAtIso ?? null,
            agreedPaise,
            responsibility,
            dto.specialHandlingInstructions?.trim().slice(0, 600) || null,
            initialStatus,
            viewerRole,
            info.userId,
          ]
        );
        const shipment = insertRes.rows[0];

        // Create pickup confirmation shell
        await tx.query(
          `INSERT INTO public.marketplace_pickup_confirmations (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id
           ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID)`,
          [
            generateUuidV7(),
            shipment.id,
            order.id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            transporterTenantId,
          ]
        );

        // Create transport charge record (cleanly separated from marketplace commission)
        const chargeId = generateUuidV7();
        const payerRole: TransportChargePayerRole =
          responsibility === 'FARMER_PAID'
            ? 'FARMER'
            : responsibility === 'BUYER_PAID'
              ? 'BUYER'
              : responsibility === 'SHARED'
                ? 'SHARED'
                : 'NONE';
        const payeeType: TransportChargePayeeType =
          dto.logisticsMode === 'BUYER_PICKUP'
            ? 'NONE'
            : transporterProfileId
              ? 'TRANSPORTER'
              : dto.logisticsMode === 'FARMER_ARRANGED'
                ? 'FARMER'
                : 'TRANSPORTER';
        await tx.query(
          `INSERT INTO public.marketplace_transport_charges (
             id, public_display_id, shipment_id, order_id,
             farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             quoted_amount_paise, agreed_amount_paise, adjustment_amount_paise, final_amount_paise,
             payer_role, payee_type, charge_status
           ) VALUES (
             $1::UUID, $2, $3::UUID, $4::UUID,
             $5::UUID, $6::UUID, $7::UUID,
             $8::BIGINT, $9::BIGINT, 0, $9::BIGINT,
             $10, $11, $12
           )`,
          [
            chargeId,
            buildPublicDisplayId('KRS', 'IN', 'TRG', chargeId),
            shipment.id,
            order.id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            transporterTenantId,
            quotedPaise,
            agreedPaise,
            payerRole,
            payeeType,
            agreedPaise > 0 ? 'AGREED' : 'QUOTED',
          ]
        );

        if (transporterProfileId && transporterTenantId) {
          await tx.query(
            `INSERT INTO public.marketplace_shipment_assignments (
               id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id,
               transporter_tenant_id, transporter_profile_id, vehicle_id,
               assignment_status, assigned_by_role, assigned_by_user_id
             ) VALUES (
               $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
               $6::UUID, $7::UUID, $8::UUID,
               'ASSIGNED', $9, $10::UUID
             )`,
            [
              generateUuidV7(),
              shipment.id,
              order.id,
              order.farmer_tenant_id,
              order.buyer_tenant_id,
              transporterTenantId,
              transporterProfileId,
              vehicleId,
              viewerRole,
              info.userId,
            ]
          );
        }

        // Initial status history entry
        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, remarks
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             NULL, $7, 'SHIPMENT_CREATED', $8,
             $9, $10::UUID, $11, $12
           )`,
          [
            generateUuidV7(),
            shipment.id,
            order.id,
            order.farmer_tenant_id,
            order.buyer_tenant_id,
            transporterTenantId,
            initialStatus,
            `create-${clientShipmentId}`,
            viewerRole,
            info.userId,
            info.displayName,
            `Shipment planned (${dto.logisticsMode}) for ${plannedQuantity} ${order.unit}`,
          ]
        );

        await this.recomputeOrderReconciliationInTx(tx, order);

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: shipment.id,
          actionType: 'SHIPMENT_CREATED',
          summaryText: `Shipment ${shipmentRef} created for order ${order.order_reference} (${plannedQuantity} ${order.unit})`,
          payload: {
            shipmentId: shipment.id,
            orderId: order.id,
            logisticsMode: dto.logisticsMode,
            plannedQuantity,
            agreedTransportChargesPaise: agreedPaise,
          },
        });

        pendingNotifications = [
          {
            recipientTenantId: order.buyer_tenant_id,
            recipientUserId: order.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'SHIPMENT_CREATED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: shipment.id,
            titleKey: 'Shipment Planned',
            bodyKey: 'shipment_created',
            previewText: `Shipment ${shipmentRef} planned for ${order.order_reference} (${plannedQuantity} ${order.unit}).`,
            dedupKey: `shp-created-buyer-${shipment.id}`,
          },
          {
            recipientTenantId: order.farmer_tenant_id,
            recipientUserId: order.farmer_user_id,
            recipientRole: 'FARMER',
            notificationType: 'SHIPMENT_CREATED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: shipment.id,
            titleKey: 'Shipment Planned',
            bodyKey: 'shipment_created',
            previewText: `Shipment ${shipmentRef} created for ${order.order_reference} (${plannedQuantity} ${order.unit}).`,
            dedupKey: `shp-created-farmer-${shipment.id}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(tx, shipment, viewerRole);
      }
    );

    for (const n of pendingNotifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  public async assignTransporter(
    actor: RequestActorContext,
    shipmentId: string,
    dto: AssignTransporterRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanShipmentId = this.assertUuid(shipmentId, 'shipment');
    const cleanTrnId = this.assertUuid(
      dto.transporterProfileId,
      'transporter profile'
    );
    const cleanVehId = dto.vehicleId
      ? this.assertUuid(dto.vehicleId, 'vehicle')
      : null;

    let notifications: PendingNotificationPayload[] = [];
    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanShipmentId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'The requested shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        if (role === 'TRANSPORTER') {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_ASSIGN_FORBIDDEN',
            title: 'Not Authorised',
            farmerFriendlyDetail:
              'Only the farmer, buyer, or logistics administrator can assign a transporter.',
          });
        }
        if (
          !['PLANNED', 'TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'READY_FOR_PICKUP'].includes(
            s.shipment_status
          )
        ) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_CANNOT_ASSIGN_AFTER_PICKUP',
            title: 'Cannot Reassign After Pickup',
            farmerFriendlyDetail:
              'Transporter assignment can only be changed before produce pickup is confirmed.',
          });
        }

        const lookupRes = await tx.query<{
          result: {
            transporter?: Record<string, unknown> | null;
            vehicle?: Record<string, unknown> | null;
          } | null;
        }>(
          `SELECT public.app_gc11_lookup_transporter_for_assignment($1::UUID, $2::UUID) AS result`,
          [cleanTrnId, cleanVehId]
        );
        const trn = lookupRes.rows[0]?.result?.transporter;
        const veh = lookupRes.rows[0]?.result?.vehicle;
        if (!trn) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_TRANSPORTER_NOT_FOUND',
            title: 'Transporter Not Found',
            farmerFriendlyDetail: 'Selected transporter profile does not exist.',
          });
        }
        if (trn.verification_status !== 'VERIFIED') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_TRANSPORTER_NOT_VERIFIED',
            title: 'Transporter Not Verified',
            farmerFriendlyDetail: `Only VERIFIED transporters may be assigned (current status: ${String(trn.verification_status)}).`,
          });
        }
        if (cleanVehId && !veh) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_VEHICLE_NOT_FOUND',
            title: 'Vehicle Not Found',
            farmerFriendlyDetail: 'The selected vehicle does not belong to this transporter.',
          });
        }

        const transporterTenantId = String(trn.tenant_id);
        const nextStatus: ShipmentStatus =
          s.shipment_status === 'PLANNED'
            ? 'TRANSPORTER_ASSIGNED'
            : s.shipment_status;

        // Mark any prior active assignment REPLACED
        await tx.query(
          `UPDATE public.marketplace_shipment_assignments
           SET assignment_status = 'REPLACED',
               cancelled_at = clock_timestamp(),
               reason_text = COALESCE($2, 'Replaced with new transporter assignment'),
               updated_at = clock_timestamp()
           WHERE shipment_id = $1::UUID AND assignment_status IN ('ASSIGNED', 'ACCEPTED')`,
          [s.id, dto.reason?.trim() || null]
        );

        await tx.query(
          `INSERT INTO public.marketplace_shipment_assignments (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id,
             transporter_tenant_id, transporter_profile_id, vehicle_id,
             assignment_status, assigned_by_role, assigned_by_user_id, reason_text
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             $6::UUID, $7::UUID, $8::UUID,
             'ASSIGNED', $9, $10::UUID, $11
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            transporterTenantId,
            cleanTrnId,
            cleanVehId,
            role,
            info.userId,
            dto.reason?.trim() || null,
          ]
        );

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET transporter_tenant_id = $2::UUID,
               transporter_profile_id = $3::UUID,
               vehicle_id = $4::UUID,
               shipment_status = $5,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [s.id, transporterTenantId, cleanTrnId, cleanVehId, nextStatus]
        );

        // Sync transporter_tenant_id across child tables so transporter RLS grants visibility
        await Promise.all([
          tx.query(
            `UPDATE public.marketplace_pickup_confirmations SET transporter_tenant_id = $2::UUID, updated_at = clock_timestamp() WHERE shipment_id = $1::UUID`,
            [s.id, transporterTenantId]
          ),
          tx.query(
            `UPDATE public.marketplace_transport_charges SET transporter_tenant_id = $2::UUID, payee_type = CASE WHEN payee_type = 'NONE' THEN 'TRANSPORTER' ELSE payee_type END, updated_at = clock_timestamp() WHERE shipment_id = $1::UUID`,
            [s.id, transporterTenantId]
          ),
          tx.query(
            `UPDATE public.marketplace_shipment_status_history SET transporter_tenant_id = $2::UUID WHERE shipment_id = $1::UUID`,
            [s.id, transporterTenantId]
          ),
          tx.query(
            `UPDATE public.marketplace_shipment_proof_media SET transporter_tenant_id = $2::UUID WHERE shipment_id = $1::UUID`,
            [s.id, transporterTenantId]
          ),
        ]);

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type,
             actor_role, actor_user_id, actor_display_name, reason_text, remarks
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, $8, 'TRANSPORTER_ASSIGNED',
             $9, $10::UUID, $11, $12, $13
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            transporterTenantId,
            s.shipment_status,
            nextStatus,
            role,
            info.userId,
            info.displayName,
            dto.reason?.trim() || null,
            `Assigned transporter ${String(trn.transporter_name)}`,
          ]
        );

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: 'TRANSPORTER_ASSIGNED',
          summaryText: `Transporter "${String(trn.transporter_name)}" assigned to ${s.shipment_reference}`,
          payload: {
            transporterProfileId: cleanTrnId,
            vehicleId: cleanVehId,
            reason: dto.reason ?? null,
          },
        });

        notifications = [
          {
            recipientTenantId: transporterTenantId,
            recipientUserId: String(trn.user_id ?? '') || null,
            recipientRole: 'FARMER',
            notificationType: 'TRANSPORTER_ASSIGNED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: 'New Shipment Assigned',
            bodyKey: 'transporter_assigned',
            previewText: `You have been assigned shipment ${s.shipment_reference} (${s.crop_name}, ${s.planned_quantity} ${s.unit}).`,
            dedupKey: `trn-assigned-${s.id}-${cleanTrnId}`,
          },
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'TRANSPORTER_ASSIGNED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: 'Transporter Assigned',
            bodyKey: 'transporter_assigned',
            previewText: `${String(trn.transporter_name)} assigned to shipment ${s.shipment_reference}.`,
            dedupKey: `trn-assigned-buyer-${s.id}-${cleanTrnId}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  public async cancelOrReplaceAssignment(
    actor: RequestActorContext,
    shipmentId: string,
    dto: CancelOrReplaceAssignmentRequestDto
  ): Promise<ShipmentDetailDto> {
    const reason = this.assertText(dto.reason, 'reason', 3, 400);
    if (dto.replacementTransporterProfileId) {
      return this.assignTransporter(actor, shipmentId, {
        transporterProfileId: dto.replacementTransporterProfileId,
        vehicleId: dto.replacementVehicleId ?? null,
        reason,
      });
    }

    const cleanId = this.assertUuid(shipmentId, 'shipment');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const s = shipRes.rows[0];
      if (!s) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SHIPMENT_NOT_FOUND',
          title: 'Shipment Not Found',
          farmerFriendlyDetail: 'Shipment was not found.',
        });
      }
      const role = this.resolveParticipantRoleForShipment(
        actor.tenantId,
        info.isLogisticsAdmin,
        s
      );
      if (
        !['TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'READY_FOR_PICKUP'].includes(
          s.shipment_status
        )
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ASSIGNMENT_CANCEL_NOT_ALLOWED',
          title: 'Cannot Cancel Assignment',
          farmerFriendlyDetail:
            'Transporter assignment can only be cancelled prior to pickup.',
        });
      }

      await tx.query(
        `UPDATE public.marketplace_shipment_assignments
         SET assignment_status = 'CANCELLED', cancelled_at = clock_timestamp(), reason_text = $2, updated_at = clock_timestamp()
         WHERE shipment_id = $1::UUID AND assignment_status IN ('ASSIGNED', 'ACCEPTED')`,
        [s.id, reason]
      );

      const updatedRes = await tx.query<ShipmentRow>(
        `UPDATE public.marketplace_shipments
         SET transporter_tenant_id = NULL,
             transporter_profile_id = NULL,
             vehicle_id = NULL,
             shipment_status = 'PLANNED',
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [s.id]
      );

      await tx.query(
        `INSERT INTO public.marketplace_shipment_status_history (
           id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
           from_status, to_status, event_type,
           actor_role, actor_user_id, actor_display_name, reason_text
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, NULL,
           $6, 'PLANNED', 'ASSIGNMENT_CANCELLED',
           $7, $8::UUID, $9, $10
         )`,
        [
          generateUuidV7(),
          s.id,
          s.order_id,
          s.farmer_tenant_id,
          s.buyer_tenant_id,
          s.shipment_status,
          role,
          info.userId,
          info.displayName,
          reason,
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'MARKETPLACE_SHIPMENT',
        entityId: s.id,
        actionType: 'ASSIGNMENT_CANCELLED',
        summaryText: `Transporter assignment cancelled for ${s.shipment_reference}`,
        payload: { reason },
      });

      return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
    });
  }

  public async cancelShipment(
    actor: RequestActorContext,
    shipmentId: string,
    dto: CancelShipmentRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    const reason = this.assertText(dto.reason, 'cancellation reason', 3, 400);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const s = shipRes.rows[0];
      if (!s) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SHIPMENT_NOT_FOUND',
          title: 'Shipment Not Found',
          farmerFriendlyDetail: 'Shipment was not found.',
        });
      }
      const role = this.resolveParticipantRoleForShipment(
        actor.tenantId,
        info.isLogisticsAdmin,
        s
      );
      if (role === 'TRANSPORTER') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_SHIPMENT_CANCEL_FORBIDDEN',
          title: 'Not Authorised',
          farmerFriendlyDetail: 'Transporters cannot cancel a shipment directly.',
        });
      }
      this.assertValidTransition(s.shipment_status, 'CANCELLED');

      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
        [s.order_id]
      );
      const order = orderRes.rows[0];

      await tx.query(
        `UPDATE public.marketplace_shipment_assignments
         SET assignment_status = 'CANCELLED', cancelled_at = clock_timestamp(), reason_text = $2, updated_at = clock_timestamp()
         WHERE shipment_id = $1::UUID AND assignment_status IN ('ASSIGNED', 'ACCEPTED')`,
        [s.id, reason]
      );
      await tx.query(
        `UPDATE public.marketplace_transport_charges
         SET charge_status = 'CANCELLED', notes = $2, updated_at = clock_timestamp()
         WHERE shipment_id = $1::UUID`,
        [s.id, reason]
      );

      const updatedRes = await tx.query<ShipmentRow>(
        `UPDATE public.marketplace_shipments
         SET shipment_status = 'CANCELLED',
             last_status_remarks = $2,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [s.id, reason]
      );

      await tx.query(
        `INSERT INTO public.marketplace_shipment_status_history (
           id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
           from_status, to_status, event_type,
           actor_role, actor_user_id, actor_display_name, reason_text
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, 'CANCELLED', 'SHIPMENT_CANCELLED',
           $8, $9::UUID, $10, $11
         )`,
        [
          generateUuidV7(),
          s.id,
          s.order_id,
          s.farmer_tenant_id,
          s.buyer_tenant_id,
          s.transporter_tenant_id,
          s.shipment_status,
          role,
          info.userId,
          info.displayName,
          reason,
        ]
      );

      if (order) {
        await this.recomputeOrderReconciliationInTx(tx, order);
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'MARKETPLACE_SHIPMENT',
        entityId: s.id,
        actionType: 'SHIPMENT_CANCELLED',
        summaryText: `Shipment ${s.shipment_reference} cancelled`,
        payload: { reason, previousStatus: s.shipment_status },
      });

      return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
    });
  }

  // ==========================================================================
  // 3. PICKUP SCHEDULING, READINESS, TRANSPORTER ACCEPTANCE & HANDOVER
  // ==========================================================================
  public async schedulePickup(
    actor: RequestActorContext,
    shipmentId: string,
    dto: SchedulePickupRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    const pickupAt = new Date(dto.scheduledPickupAtIso);
    if (Number.isNaN(pickupAt.getTime())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PICKUP_DATE',
        title: 'Invalid Pickup Date',
        farmerFriendlyDetail: 'Please provide a valid pickup date and time.',
      });
    }

    let notifications: PendingNotificationPayload[] = [];
    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        if (s.shipment_status !== 'PICKUP_SCHEDULED') {
          this.assertValidTransition(s.shipment_status, 'PICKUP_SCHEDULED');
        }

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET scheduled_pickup_at = $2::TIMESTAMPTZ,
               expected_delivery_at = COALESCE($3::TIMESTAMPTZ, expected_delivery_at),
               shipment_status = 'PICKUP_SCHEDULED',
               last_status_remarks = COALESCE($4, last_status_remarks),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            s.id,
            pickupAt.toISOString(),
            dto.expectedDeliveryAtIso ?? null,
            dto.remarks?.trim() || null,
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type,
             actor_role, actor_user_id, actor_display_name, remarks
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, 'PICKUP_SCHEDULED', 'PICKUP_SCHEDULED',
             $8, $9::UUID, $10, $11
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            s.shipment_status,
            role,
            info.userId,
            info.displayName,
            dto.remarks?.trim() || `Pickup scheduled for ${pickupAt.toISOString()}`,
          ]
        );

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: 'PICKUP_SCHEDULED',
          summaryText: `Pickup scheduled for ${s.shipment_reference}`,
          payload: { scheduledPickupAtIso: pickupAt.toISOString() },
        });

        notifications = [
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'PICKUP_SCHEDULED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: 'Pickup Scheduled',
            bodyKey: 'pickup_scheduled',
            previewText: `Pickup scheduled for ${s.shipment_reference}.`,
            dedupKey: `pickup-sched-buyer-${s.id}-${pickupAt.getTime()}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  public async markReadyForPickup(
    actor: RequestActorContext,
    shipmentId: string,
    dto: MarkReadyForPickupRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    let notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        if (role !== 'FARMER' && role !== 'ADMIN') {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_FARMER_REQUIRED_FOR_READY',
            title: 'Farmer Confirmation Required',
            farmerFriendlyDetail:
              'Only the farmer can confirm that produce is packed and ready for pickup.',
          });
        }
        this.assertValidTransition(s.shipment_status, 'READY_FOR_PICKUP');

        let generatedOtp: string | null = null;
        let otpHash: string | null = s.pickup_otp_hash;
        let otpExpiresAt: string | null = toIso(s.pickup_otp_expires_at);
        if (dto.generatePickupOtp !== false) {
          generatedOtp = String(randomInt(100000, 1000000));
          otpHash = this.hashOtp(s.id, 'PICKUP', generatedOtp);
          otpExpiresAt = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
        }

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET shipment_status = 'READY_FOR_PICKUP',
               pickup_otp_hash = $2,
               pickup_otp_expires_at = $3::TIMESTAMPTZ,
               last_status_remarks = COALESCE($4, last_status_remarks),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [s.id, otpHash, otpExpiresAt, dto.remarks?.trim() || null]
        );

        await tx.query(
          `UPDATE public.marketplace_pickup_confirmations
           SET farmer_ready_at = clock_timestamp(),
               farmer_ready_by_user_id = $2::UUID,
               pickup_remarks = COALESCE($3, pickup_remarks),
               updated_at = clock_timestamp()
           WHERE shipment_id = $1::UUID`,
          [s.id, info.userId, dto.remarks?.trim() || null]
        );

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type,
             actor_role, actor_user_id, actor_display_name, remarks
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, 'READY_FOR_PICKUP', 'READY_FOR_PICKUP',
             $8, $9::UUID, $10, $11
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            s.shipment_status,
            role,
            info.userId,
            info.displayName,
            dto.remarks?.trim() || 'Produce packed and ready for pickup',
          ]
        );

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: 'SHIPMENT_READY_FOR_PICKUP',
          summaryText: `Farmer marked ${s.shipment_reference} ready for pickup`,
          payload: { otpGenerated: Boolean(generatedOtp) },
        });

        notifications = [
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'PICKUP_SCHEDULED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: 'Ready for Pickup',
            bodyKey: 'ready_for_pickup',
            previewText: `Produce for ${s.shipment_reference} is ready for pickup at ${s.pickup_location_label}.`,
            dedupKey: `ready-pickup-buyer-${s.id}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(
          tx,
          updatedRes.rows[0],
          role,
          generatedOtp
        );
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  public async transporterAcceptPickup(
    actor: RequestActorContext,
    shipmentId: string,
    dto: TransporterAcceptPickupRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const s = shipRes.rows[0];
      if (!s) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SHIPMENT_NOT_FOUND',
          title: 'Shipment Not Found',
          farmerFriendlyDetail: 'Shipment was not found.',
        });
      }
      const role = this.resolveParticipantRoleForShipment(
        actor.tenantId,
        info.isLogisticsAdmin,
        s
      );
      if (role !== 'TRANSPORTER' && role !== 'ADMIN') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_TRANSPORTER_REQUIRED',
          title: 'Assigned Transporter Required',
          farmerFriendlyDetail: 'Only the assigned transporter can accept this trip.',
        });
      }

      let nextVehicleId = s.vehicle_id;
      if (dto.vehicleId) {
        const cleanVehId = this.assertUuid(dto.vehicleId, 'vehicle');
        const vehRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.transporter_vehicles
           WHERE id = $1::UUID AND tenant_id = $2::UUID AND is_archived = FALSE`,
          [cleanVehId, actor.tenantId]
        );
        if (!vehRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_VEHICLE_NOT_FOUND',
            title: 'Vehicle Not Found',
            farmerFriendlyDetail: 'Selected vehicle was not found in your fleet.',
          });
        }
        nextVehicleId = cleanVehId;
      }

      await tx.query(
        `UPDATE public.marketplace_shipment_assignments
         SET assignment_status = 'ACCEPTED',
             accepted_at = clock_timestamp(),
             vehicle_id = COALESCE($2::UUID, vehicle_id),
             updated_at = clock_timestamp()
         WHERE shipment_id = $1::UUID AND assignment_status = 'ASSIGNED'`,
        [s.id, nextVehicleId]
      );

      await tx.query(
        `UPDATE public.marketplace_pickup_confirmations
         SET transporter_accepted_at = clock_timestamp(),
             driver_acknowledged_at = clock_timestamp(),
             driver_acknowledgement_name = COALESCE($2, driver_acknowledgement_name),
             pickup_remarks = COALESCE($3, pickup_remarks),
             updated_at = clock_timestamp()
         WHERE shipment_id = $1::UUID`,
        [
          s.id,
          dto.driverAcknowledgementName?.trim().slice(0, 160) || info.displayName,
          dto.remarks?.trim() || null,
        ]
      );

      const updatedRes = await tx.query<ShipmentRow>(
        `UPDATE public.marketplace_shipments
         SET vehicle_id = COALESCE($2::UUID, vehicle_id),
             last_status_remarks = COALESCE($3, last_status_remarks),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [s.id, nextVehicleId, dto.remarks?.trim() || null]
      );

      await tx.query(
        `INSERT INTO public.marketplace_shipment_status_history (
           id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
           from_status, to_status, event_type,
           actor_role, actor_user_id, actor_display_name, remarks
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, $7, 'TRANSPORTER_ACCEPTED',
           $8, $9::UUID, $10, $11
         )`,
        [
          generateUuidV7(),
          s.id,
          s.order_id,
          s.farmer_tenant_id,
          s.buyer_tenant_id,
          s.transporter_tenant_id,
          s.shipment_status,
          role,
          info.userId,
          info.displayName,
          dto.remarks?.trim() || 'Transporter accepted assignment and acknowledged pickup',
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'MARKETPLACE_SHIPMENT',
        entityId: s.id,
        actionType: 'TRANSPORTER_ACCEPTED_PICKUP',
        summaryText: `Transporter accepted assignment for ${s.shipment_reference}`,
        payload: { vehicleId: nextVehicleId },
      });

      return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
    });
  }

  /**
   * Farmer (or authorised farm representative) handover confirmation.
   * CRITICAL CONTROL: Transporter is strictly prevented from unilaterally marking pickup complete.
   */
  public async confirmPickupHandover(
    actor: RequestActorContext,
    shipmentId: string,
    dto: ConfirmPickupHandoverRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    let notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        if (role === 'TRANSPORTER' || role === 'BUYER') {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_FARMER_HANDOVER_REQUIRED',
            title: 'Farmer Handover Confirmation Required',
            farmerFriendlyDetail:
              'Only the farmer or an authorised farm representative can confirm produce handover at pickup.',
          });
        }

        // Idempotent replay check
        if (dto.idempotencyKey) {
          const dup = await tx.query<{ id: string }>(
            `SELECT id FROM public.marketplace_shipment_status_history
             WHERE shipment_id = $1::UUID AND idempotency_key = $2 LIMIT 1`,
            [s.id, dto.idempotencyKey.trim()]
          );
          if (dup.rows[0]) {
            return this.hydrateShipmentDetailInTx(tx, s, role);
          }
        }

        this.assertValidTransition(s.shipment_status, 'PICKED_UP');

        // Verify pickup OTP if generated on this shipment
        let otpVerified = false;
        if (s.pickup_otp_hash) {
          const otpBucket = `pickup-otp:${s.id}:${actor.userId}`;
          if (!dto.pickupOtpCode || !dto.pickupOtpCode.trim()) {
            this.checkAndBumpOtpAttempt(otpBucket);
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: 'ERR_PICKUP_OTP_REQUIRED',
              title: 'Pickup Confirmation Code Required',
              farmerFriendlyDetail:
                'Please enter the 6-digit pickup handover code to confirm dispatch.',
            });
          }
          if (
            s.pickup_otp_expires_at &&
            new Date(s.pickup_otp_expires_at).getTime() < Date.now()
          ) {
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: 'ERR_PICKUP_OTP_EXPIRED',
              title: 'Pickup Code Expired',
              farmerFriendlyDetail:
                'This pickup handover code has expired. Please generate a new code.',
            });
          }
          if (
            !this.verifyOtpHashConstantTime(
              s.pickup_otp_hash,
              s.id,
              'PICKUP',
              dto.pickupOtpCode
            )
          ) {
            this.checkAndBumpOtpAttempt(otpBucket);
            throwFarmerDomainError({
              status: HttpStatus.UNAUTHORIZED,
              errorCode: 'ERR_PICKUP_OTP_INVALID',
              title: 'Incorrect Pickup Code',
              farmerFriendlyDetail:
                'The pickup confirmation code does not match. Please verify and try again.',
            });
          }
          this.clearOtpAttempts(otpBucket);
          otpVerified = true;
        }

        const plannedQty = toNum(s.planned_quantity);
        const plannedMilli = toNum(s.planned_normalized_base_milli);
        const confirmedQty =
          dto.confirmedPickupQuantity !== undefined
            ? Number(dto.confirmedPickupQuantity)
            : plannedQty;
        if (!Number.isFinite(confirmedQty) || confirmedQty <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_PICKUP_QUANTITY',
            title: 'Invalid Pickup Quantity',
            farmerFriendlyDetail: 'Confirmed pickup quantity must be greater than zero.',
          });
        }
        const confirmedMilli = quantityToBaseMilli(confirmedQty, s.unit);
        if (confirmedMilli > plannedMilli) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_PICKUP_EXCEEDS_PLANNED',
            title: 'Exceeds Planned Quantity',
            farmerFriendlyDetail: `Confirmed pickup quantity (${confirmedQty} ${s.unit}) cannot exceed planned shipment quantity (${plannedQty} ${s.unit}).`,
          });
        }

        const discrepancyRecorded =
          confirmedMilli < plannedMilli || Boolean(dto.discrepancyNotes?.trim());
        const actualPickupAt = dto.actualPickupAtIso
          ? new Date(dto.actualPickupAtIso).toISOString()
          : new Date().toISOString();

        const orderRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
          [s.order_id]
        );
        const order = orderRes.rows[0];

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET shipment_status = 'PICKED_UP',
               dispatched_quantity = $2,
               dispatched_normalized_base_milli = $3::BIGINT,
               actual_pickup_at = $4::TIMESTAMPTZ,
               last_status_remarks = COALESCE($5, last_status_remarks),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            s.id,
            confirmedQty,
            confirmedMilli,
            actualPickupAt,
            dto.remarks?.trim() || 'Farmer confirmed produce handover at pickup',
          ]
        );

        await tx.query(
          `UPDATE public.marketplace_pickup_confirmations
           SET farmer_handover_confirmed_at = clock_timestamp(),
               farmer_handover_by_user_id = $2::UUID,
               driver_acknowledged_at = COALESCE(driver_acknowledged_at, clock_timestamp()),
               driver_acknowledgement_name = COALESCE($3, driver_acknowledgement_name),
               pickup_otp_verified = $4,
               actual_pickup_at = $5::TIMESTAMPTZ,
               confirmed_pickup_quantity = $6,
               confirmed_pickup_base_milli = $7::BIGINT,
               discrepancy_recorded = $8,
               discrepancy_notes = $9,
               pickup_remarks = COALESCE($10, pickup_remarks),
               updated_at = clock_timestamp()
           WHERE shipment_id = $1::UUID`,
          [
            s.id,
            info.userId,
            dto.driverAcknowledgementName?.trim().slice(0, 160) || null,
            otpVerified,
            actualPickupAt,
            confirmedQty,
            confirmedMilli,
            discrepancyRecorded,
            dto.discrepancyNotes?.trim().slice(0, 500) || null,
            dto.remarks?.trim() || null,
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, remarks, metadata_json
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, 'PICKED_UP', 'PICKUP_CONFIRMED', $8,
             $9, $10::UUID, $11, $12, $13::jsonb
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            s.shipment_status,
            dto.idempotencyKey?.trim() || null,
            role,
            info.userId,
            info.displayName,
            dto.remarks?.trim() ||
              `Pickup handover confirmed (${confirmedQty} ${s.unit})`,
            JSON.stringify({
              confirmedPickupQuantity: confirmedQty,
              otpVerified,
              discrepancyRecorded,
            }),
          ]
        );

        if (order) {
          await this.recomputeOrderReconciliationInTx(tx, order);
          if (
            ['CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP'].includes(
              order.order_status
            )
          ) {
            await tx.query(
              `UPDATE public.marketplace_orders
               SET order_status = 'DISPATCHED',
                   dispatched_at = COALESCE(dispatched_at, clock_timestamp()),
                   updated_at = clock_timestamp(),
                   version = version + 1
               WHERE id = $1::UUID`,
              [order.id]
            );
          }
        }

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: 'PICKUP_HANDOVER_CONFIRMED',
          summaryText: `Pickup handover confirmed for ${s.shipment_reference} (${confirmedQty} ${s.unit})`,
          payload: {
            confirmedQty,
            otpVerified,
            discrepancyRecorded,
            discrepancyNotes: dto.discrepancyNotes ?? null,
          },
        });

        notifications = [
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'PICKUP_CONFIRMED',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: 'Produce Picked Up & Dispatched',
            bodyKey: 'pickup_confirmed',
            previewText: `Shipment ${s.shipment_reference} (${confirmedQty} ${s.unit} ${s.crop_name}) has been handed over for dispatch.`,
            dedupKey: `pickup-confirmed-buyer-${s.id}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  // ==========================================================================
  // 4. TRANSIT TRACKING, CONSENT-GATED LOCATION & OFFLINE SYNC
  // ==========================================================================
  public async updateShipmentTransitStatus(
    actor: RequestActorContext,
    shipmentId: string,
    dto: UpdateShipmentTransitStatusRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');

    // Enforce explicit consent for any latitude/longitude capture
    const hasCoords =
      dto.locationLat !== undefined &&
      dto.locationLat !== null &&
      dto.locationLng !== undefined &&
      dto.locationLng !== null;
    if (hasCoords && dto.locationConsentGranted !== true) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_LOCATION_CONSENT_REQUIRED',
        title: 'Location Consent Required',
        farmerFriendlyDetail:
          'Explicit participant consent is required before recording shipment GPS coordinates.',
      });
    }

    let notifications: PendingNotificationPayload[] = [];
    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );

        // Idempotent replay for offline retries
        if (dto.idempotencyKey && dto.idempotencyKey.trim()) {
          const dup = await tx.query<{ id: string }>(
            `SELECT id FROM public.marketplace_shipment_status_history
             WHERE shipment_id = $1::UUID AND idempotency_key = $2 LIMIT 1`,
            [s.id, dto.idempotencyKey.trim()]
          );
          if (dup.rows[0]) {
            return this.hydrateShipmentDetailInTx(tx, s, role);
          }
        }

        // Validate role permission for transit updates
        if (
          role === 'BUYER' &&
          s.logistics_mode !== 'BUYER_PICKUP' &&
          s.logistics_mode !== 'BUYER_ARRANGED' &&
          dto.targetStatus !== 'RETURN_INITIATED'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_TRANSIT_UPDATE_FORBIDDEN',
            title: 'Not Authorised',
            farmerFriendlyDetail:
              'Only the assigned transporter, farmer, or administrator can update transit progress.',
          });
        }

        this.assertValidTransition(s.shipment_status, dto.targetStatus);

        const nextReturnedQty =
          dto.targetStatus === 'RETURNED'
            ? Math.max(toNum(s.returned_quantity), toNum(s.dispatched_quantity) - toNum(s.accepted_quantity))
            : toNum(s.returned_quantity);
        const nextReturnedMilli =
          dto.targetStatus === 'RETURNED'
            ? Math.max(
                toNum(s.returned_normalized_base_milli),
                toNum(s.dispatched_normalized_base_milli) -
                  toNum(s.accepted_normalized_base_milli)
              )
            : toNum(s.returned_normalized_base_milli);

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET shipment_status = $2,
               estimated_arrival_at = COALESCE($3::TIMESTAMPTZ, estimated_arrival_at),
               last_status_remarks = COALESCE($4, last_status_remarks),
               last_location_label = COALESCE($5, last_location_label),
               last_location_lat = CASE WHEN $8::BOOLEAN THEN $6::NUMERIC ELSE last_location_lat END,
               last_location_lng = CASE WHEN $8::BOOLEAN THEN $7::NUMERIC ELSE last_location_lng END,
               location_consent_granted = CASE WHEN $8::BOOLEAN THEN TRUE ELSE location_consent_granted END,
               returned_quantity = $9,
               returned_normalized_base_milli = $10::BIGINT,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            s.id,
            dto.targetStatus,
            dto.estimatedArrivalAtIso ?? null,
            dto.remarks?.trim() || dto.reason?.trim() || null,
            dto.locationLabel?.trim().slice(0, 240) || null,
            hasCoords ? dto.locationLat : null,
            hasCoords ? dto.locationLng : null,
            hasCoords && dto.locationConsentGranted === true,
            nextReturnedQty,
            nextReturnedMilli,
          ]
        );

        const eventType = dto.isDelayed
          ? 'SHIPMENT_DELAYED'
          : dto.targetStatus === 'IN_TRANSIT'
            ? 'SHIPMENT_IN_TRANSIT'
            : dto.targetStatus === 'ARRIVED_AT_DESTINATION'
              ? 'SHIPMENT_ARRIVED'
              : dto.targetStatus;

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, reason_text, remarks,
             location_label, location_lat, location_lng, location_consent_granted,
             offline_captured_at
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, $8, $9, $10,
             $11, $12::UUID, $13, $14, $15,
             $16, $17::NUMERIC, $18::NUMERIC, $19,
             $20::TIMESTAMPTZ
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            s.shipment_status,
            dto.targetStatus,
            eventType,
            dto.idempotencyKey?.trim() || null,
            role,
            info.userId,
            info.displayName,
            dto.reason?.trim() || null,
            dto.remarks?.trim() || null,
            dto.locationLabel?.trim().slice(0, 240) || null,
            hasCoords ? dto.locationLat : null,
            hasCoords ? dto.locationLng : null,
            hasCoords && dto.locationConsentGranted === true,
            dto.offlineCapturedAtIso ?? null,
          ]
        );

        if (dto.targetStatus === 'RETURNED') {
          const orderRes = await tx.query<OrderRow>(
            `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
            [s.order_id]
          );
          if (orderRes.rows[0]) {
            await this.recomputeOrderReconciliationInTx(tx, orderRes.rows[0]);
          }
        }

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: `SHIPMENT_${eventType}`,
          summaryText: `Shipment ${s.shipment_reference} updated to ${dto.targetStatus}`,
          payload: {
            fromStatus: s.shipment_status,
            toStatus: dto.targetStatus,
            isDelayed: Boolean(dto.isDelayed),
            offlineSynced: Boolean(dto.offlineCapturedAtIso),
          },
        });

        const notifType: InAppNotificationType = dto.isDelayed
          ? 'SHIPMENT_DELAYED'
          : dto.targetStatus === 'IN_TRANSIT'
            ? 'SHIPMENT_DISPATCHED'
            : dto.targetStatus === 'ARRIVED_AT_DESTINATION'
              ? 'SHIPMENT_ARRIVED'
              : dto.targetStatus === 'DELIVERY_FAILED'
                ? 'DELIVERY_FAILED'
                : 'DELIVERY_DISPUTE_UPDATED';

        notifications = [
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: notifType,
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: `Shipment ${dto.targetStatus.replace(/_/g, ' ')}`,
            bodyKey: eventType.toLowerCase(),
            previewText: `Shipment ${s.shipment_reference}: ${dto.remarks?.trim() || dto.targetStatus}.`,
            dedupKey: `transit-buyer-${s.id}-${dto.targetStatus}-${dto.idempotencyKey ?? Date.now()}`,
          },
          {
            recipientTenantId: s.farmer_tenant_id,
            recipientUserId: s.farmer_user_id,
            recipientRole: 'FARMER',
            notificationType: notifType,
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: `Shipment ${dto.targetStatus.replace(/_/g, ' ')}`,
            bodyKey: eventType.toLowerCase(),
            previewText: `Shipment ${s.shipment_reference}: ${dto.remarks?.trim() || dto.targetStatus}.`,
            dedupKey: `transit-farmer-${s.id}-${dto.targetStatus}-${dto.idempotencyKey ?? Date.now()}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  public async syncOfflineStatusBatch(
    actor: RequestActorContext,
    shipmentId: string,
    dto: OfflineStatusSyncBatchRequestDto
  ): Promise<{
    readonly syncedCount: number;
    readonly shipment: ShipmentDetailDto;
  }> {
    if (!Array.isArray(dto.events) || dto.events.length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_EMPTY_OFFLINE_BATCH',
        title: 'No Offline Events Provided',
        farmerFriendlyDetail: 'Please provide at least one offline status event to synchronize.',
      });
    }
    let latest: ShipmentDetailDto | null = null;
    for (const ev of dto.events.slice(0, 25)) {
      latest = await this.updateShipmentTransitStatus(actor, shipmentId, ev);
    }
    return {
      syncedCount: Math.min(dto.events.length, 25),
      shipment: latest!,
    };
  }

  // ==========================================================================
  // 5. PROOF MEDIA UPLOAD & PARTICIPANT-SCOPED DOWNLOAD (DURABLE STORAGE)
  // ==========================================================================
  private validateProofMagicBytes(
    buffer: Buffer,
    declaredMime: string
  ): { readonly normalizedMime: string } {
    const mime = declaredMime.trim().toLowerCase();
    if (!ALLOWED_PROOF_MIMES.has(mime)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_UNSUPPORTED_PROOF_MIME',
        title: 'Unsupported File Format',
        farmerFriendlyDetail:
          'Proof of pickup/delivery must be a JPEG, PNG, WEBP photo or PDF document.',
      });
    }
    if (buffer.length < 8) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_CORRUPT_PROOF_FILE',
        title: 'Invalid File',
        farmerFriendlyDetail: 'The uploaded proof file appears to be empty or corrupted.',
      });
    }
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isWebp =
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const isPdf = buffer.subarray(0, 4).toString('ascii') === '%PDF';

    if (
      (mime === 'image/jpeg' && !isJpeg) ||
      (mime === 'image/png' && !isPng) ||
      (mime === 'image/webp' && !isWebp) ||
      (mime === 'application/pdf' && !isPdf)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PROOF_MAGIC_BYTES_MISMATCH',
        title: 'Invalid File Content',
        farmerFriendlyDetail:
          'The uploaded file content does not match the declared file type.',
      });
    }
    return { normalizedMime: mime };
  }

  public async uploadShipmentProofMedia(
    actor: RequestActorContext,
    shipmentId: string,
    dto: UploadShipmentProofMediaRequestDto
  ): Promise<ShipmentProofMediaDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    if (!VALID_PROOF_STAGES.has(dto.proofStage)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PROOF_STAGE',
        title: 'Invalid Proof Stage',
        farmerFriendlyDetail: 'Please select a valid pickup or delivery proof category.',
      });
    }

    const base64Clean = (dto.contentBase64 ?? '')
      .replace(/^data:[^;]+;base64,/, '')
      .trim();
    const contentBytes = Buffer.from(base64Clean, 'base64');
    const maxBytes = Math.max(
      1024 * 1024,
      Number(process.env.ACTIVITY_PHOTO_MAX_BYTES ?? 10 * 1024 * 1024) ||
        10 * 1024 * 1024
    );
    if (contentBytes.length === 0 || contentBytes.length > maxBytes) {
      throwFarmerDomainError({
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        errorCode: 'ERR_PROOF_FILE_TOO_LARGE',
        title: 'File Too Large',
        farmerFriendlyDetail: `Proof file size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      });
    }

    const { normalizedMime } = this.validateProofMagicBytes(
      contentBytes,
      dto.mimeType
    );
    const sha256Checksum = createHash('sha256').update(contentBytes).digest('hex');
    const safeFileName = (dto.fileName || 'proof.jpg')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID LIMIT 1`,
        [cleanId]
      );
      const s = shipRes.rows[0];
      if (!s) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SHIPMENT_NOT_FOUND',
          title: 'Shipment Not Found',
          farmerFriendlyDetail: 'Shipment was not found.',
        });
      }
      const role = this.resolveParticipantRoleForShipment(
        actor.tenantId,
        info.isLogisticsAdmin,
        s
      );

      // Deduplicate identical upload for same shipment & stage
      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_shipment_proof_media
         WHERE shipment_id = $1::UUID AND proof_stage = $2 AND sha256_checksum = $3
         LIMIT 1`,
        [s.id, dto.proofStage, sha256Checksum]
      );
      if (existingRes.rows[0]) {
        const m = existingRes.rows[0];
        return {
          id: String(m.id),
          shipmentId: String(m.shipment_id),
          proofStage: m.proof_stage as ProofMediaStage,
          fileName: String(m.file_name),
          mimeType: String(m.mime_type),
          sizeBytes: toNum(m.size_bytes as string | number),
          sha256Checksum: String(m.sha256_checksum),
          caption: (m.caption as string | null) ?? null,
          uploadedByRole: m.uploaded_by_role as
            | 'FARMER'
            | 'BUYER'
            | 'TRANSPORTER'
            | 'ADMIN',
          uploadedByDisplayName: String(m.uploaded_by_display_name),
          downloadPath: `/api/v1/logistics/shipments/${s.id}/media/${String(m.id)}/download`,
          createdAt: toIso(m.created_at as string | Date) ?? new Date().toISOString(),
        };
      }

      const mediaId = generateUuidV7();
      const objectKey = `logistics/shipments/${s.id}/${dto.proofStage.toLowerCase()}/${mediaId}_${safeFileName}`;
      const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
      const storageMeta = await storagePort.putObject({
        tenantId: s.farmer_tenant_id,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        content: contentBytes,
        mimeType: normalizedMime,
        expectedSha256: sha256Checksum,
        idempotencyKey: `shp-proof-${s.id}-${dto.proofStage}-${sha256Checksum}`,
        metadata: {
          shipmentId: s.id,
          orderId: s.order_id,
          proofStage: dto.proofStage,
          uploadedByUserId: info.userId,
          uploadedByRole: role,
        },
      });

      // Mirror disk object into durable Cloud SQL storage_object_blobs so restarts never lose POD media
      await this.db.syncDiskObjectsIntoDatabaseBlobs();

      const insertRes = await tx.query<QueryResultRow>(
        `INSERT INTO public.marketplace_shipment_proof_media (
           id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
           proof_stage, storage_tenant_id, storage_object_key, scoped_object_key,
           file_name, mime_type, size_bytes, sha256_checksum, caption,
           uploaded_by_role, uploaded_by_user_id, uploaded_by_display_name
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, $8::UUID, $9, $10,
           $11, $12, $13::BIGINT, $14, $15,
           $16, $17::UUID, $18
         ) RETURNING *`,
        [
          mediaId,
          s.id,
          s.order_id,
          s.farmer_tenant_id,
          s.buyer_tenant_id,
          s.transporter_tenant_id,
          dto.proofStage,
          s.farmer_tenant_id,
          objectKey,
          storageMeta.scopedObjectKey,
          safeFileName,
          normalizedMime,
          contentBytes.length,
          sha256Checksum,
          dto.caption?.trim().slice(0, 255) || null,
          role,
          info.userId,
          info.displayName,
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'MARKETPLACE_SHIPMENT_PROOF_MEDIA',
        entityId: mediaId,
        actionType: 'SHIPMENT_PROOF_UPLOADED',
        summaryText: `${dto.proofStage} proof uploaded for ${s.shipment_reference}`,
        payload: {
          shipmentId: s.id,
          proofStage: dto.proofStage,
          fileName: safeFileName,
          sizeBytes: contentBytes.length,
          sha256Checksum,
        },
      });

      const m = insertRes.rows[0];
      return {
        id: String(m.id),
        shipmentId: String(m.shipment_id),
        proofStage: m.proof_stage as ProofMediaStage,
        fileName: String(m.file_name),
        mimeType: String(m.mime_type),
        sizeBytes: toNum(m.size_bytes as string | number),
        sha256Checksum: String(m.sha256_checksum),
        caption: (m.caption as string | null) ?? null,
        uploadedByRole: m.uploaded_by_role as
          | 'FARMER'
          | 'BUYER'
          | 'TRANSPORTER'
          | 'ADMIN',
        uploadedByDisplayName: String(m.uploaded_by_display_name),
        downloadPath: `/api/v1/logistics/shipments/${s.id}/media/${String(m.id)}/download`,
        createdAt: toIso(m.created_at as string | Date) ?? new Date().toISOString(),
      };
    });
  }

  public async downloadShipmentProofMedia(
    actor: RequestActorContext,
    shipmentId: string,
    mediaId: string
  ): Promise<{
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly fileName: string;
    readonly sha256Checksum: string;
  }> {
    const cleanShipmentId = this.assertUuid(shipmentId, 'shipment');
    const cleanMediaId = this.assertUuid(mediaId, 'proof media');

    const mediaRow = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID LIMIT 1`,
          [cleanShipmentId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        const mRes = await tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_shipment_proof_media
           WHERE id = $1::UUID AND shipment_id = $2::UUID LIMIT 1`,
          [cleanMediaId, cleanShipmentId]
        );
        if (!mRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PROOF_MEDIA_NOT_FOUND',
            title: 'Proof File Not Found',
            farmerFriendlyDetail: 'The requested proof document or photo was not found.',
          });
        }
        return mRes.rows[0];
      }
    );

    const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
    const storageTenantId = String(mediaRow.storage_tenant_id);
    const objectKey = String(mediaRow.storage_object_key);
    const scopedObjectKey = String(mediaRow.scoped_object_key);
    const expectedSha = String(mediaRow.sha256_checksum);

    let buffer: Buffer | null = null;
    try {
      const obj = await storagePort.getObject({
        tenantId: storageTenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
      });
      buffer = Buffer.from(obj.content);
    } catch {
      // Automatic durable recovery from Cloud SQL storage_object_blobs after container restart
      const recovered = await this.db.recoverObjectBinaryIfMissing(scopedObjectKey);
      if (recovered) {
        buffer = Buffer.from(recovered);
        try {
          await storagePort.putObject({
            tenantId: storageTenantId,
            bucketPurpose: 'MEDIA_EVIDENCE',
            objectKey,
            content: buffer,
            mimeType: String(mediaRow.mime_type),
            expectedSha256: expectedSha,
            idempotencyKey: `recover-shp-proof-${cleanMediaId}`,
          });
        } catch {
          // Non-fatal re-cache error
        }
      }
    }

    if (!buffer) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PROOF_BINARY_MISSING',
        title: 'Proof File Unavailable',
        farmerFriendlyDetail:
          'The proof image or document binary could not be retrieved from storage.',
      });
    }

    const actualSha = createHash('sha256').update(buffer).digest('hex');
    if (actualSha !== expectedSha) {
      throwFarmerDomainError({
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        errorCode: 'ERR_PROOF_CHECKSUM_MISMATCH',
        title: 'Proof File Integrity Error',
        farmerFriendlyDetail:
          'The proof file failed integrity verification and cannot be served.',
      });
    }

    return {
      buffer,
      mimeType: String(mediaRow.mime_type),
      fileName: String(mediaRow.file_name),
      sha256Checksum: expectedSha,
    };
  }

  // ==========================================================================
  // 6. DELIVERY SUBMISSION & BUYER CONFIRMATION / RECONCILIATION
  // ==========================================================================
  public async submitDeliveryProof(
    actor: RequestActorContext,
    shipmentId: string,
    dto: SubmitDeliveryProofRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    const deliveredQty = Number(dto.deliveredQuantity);
    if (!Number.isFinite(deliveredQty) || deliveredQty <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DELIVERED_QUANTITY',
        title: 'Invalid Delivered Quantity',
        farmerFriendlyDetail: 'Delivered quantity must be greater than zero.',
      });
    }

    let notifications: PendingNotificationPayload[] = [];
    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );

        // Idempotent replay
        if (dto.idempotencyKey?.trim()) {
          const dup = await tx.query<{ id: string }>(
            `SELECT id FROM public.marketplace_shipment_status_history
             WHERE shipment_id = $1::UUID AND idempotency_key = $2 LIMIT 1`,
            [s.id, dto.idempotencyKey.trim()]
          );
          if (dup.rows[0]) {
            return this.hydrateShipmentDetailInTx(tx, s, role);
          }
        }

        if (s.shipment_status !== 'DELIVERY_PENDING_CONFIRMATION') {
          this.assertValidTransition(
            s.shipment_status,
            'DELIVERY_PENDING_CONFIRMATION'
          );
        }

        const maxAllowedMilli =
          toNum(s.dispatched_normalized_base_milli) > 0
            ? toNum(s.dispatched_normalized_base_milli)
            : toNum(s.planned_normalized_base_milli);
        const deliveredMilli = quantityToBaseMilli(deliveredQty, s.unit);
        if (deliveredMilli > maxAllowedMilli) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_DELIVERED_EXCEEDS_DISPATCHED',
            title: 'Exceeds Dispatched Quantity',
            farmerFriendlyDetail: `Delivered quantity (${deliveredQty} ${s.unit}) cannot exceed dispatched quantity (${baseMilliToQuantity(maxAllowedMilli, s.unit)} ${s.unit}).`,
          });
        }

        let generatedOtp: string | null = null;
        let otpHash: string | null = s.delivery_otp_hash;
        let otpExpiresAt: string | null = toIso(s.delivery_otp_expires_at);
        if (dto.generateDeliveryOtp !== false) {
          generatedOtp = String(randomInt(100000, 1000000));
          otpHash = this.hashOtp(s.id, 'DELIVERY', generatedOtp);
          otpExpiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
        }

        const actualDeliveryAt = dto.actualDeliveryAtIso
          ? new Date(dto.actualDeliveryAtIso).toISOString()
          : new Date().toISOString();

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET shipment_status = 'DELIVERY_PENDING_CONFIRMATION',
               delivered_quantity = $2,
               delivered_normalized_base_milli = $3::BIGINT,
               actual_delivery_at = $4::TIMESTAMPTZ,
               delivery_otp_hash = $5,
               delivery_otp_expires_at = $6::TIMESTAMPTZ,
               last_status_remarks = COALESCE($7, last_status_remarks),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            s.id,
            deliveredQty,
            deliveredMilli,
            actualDeliveryAt,
            otpHash,
            otpExpiresAt,
            dto.remarks?.trim() || 'Delivery submitted awaiting buyer confirmation',
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_delivery_confirmations (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             delivery_submitted_at, delivery_submitted_by_role, delivery_submitted_by_user_id,
             recipient_name, actual_delivery_at,
             delivered_quantity, delivered_base_milli,
             quantity_discrepancy_recorded
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             clock_timestamp(), $7, $8::UUID,
             $9, $10::TIMESTAMPTZ,
             $11, $12::BIGINT,
             $13
           )
           ON CONFLICT (shipment_id) DO UPDATE SET
             delivery_submitted_at = clock_timestamp(),
             delivery_submitted_by_role = EXCLUDED.delivery_submitted_by_role,
             delivery_submitted_by_user_id = EXCLUDED.delivery_submitted_by_user_id,
             recipient_name = COALESCE(EXCLUDED.recipient_name, public.marketplace_delivery_confirmations.recipient_name),
             actual_delivery_at = EXCLUDED.actual_delivery_at,
             delivered_quantity = EXCLUDED.delivered_quantity,
             delivered_base_milli = EXCLUDED.delivered_base_milli,
             quantity_discrepancy_recorded = EXCLUDED.quantity_discrepancy_recorded,
             updated_at = clock_timestamp()`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            role,
            info.userId,
            dto.recipientName?.trim().slice(0, 160) || null,
            actualDeliveryAt,
            deliveredQty,
            deliveredMilli,
            deliveredMilli < maxAllowedMilli,
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, remarks
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, 'DELIVERY_PENDING_CONFIRMATION', 'DELIVERY_SUBMITTED', $8,
             $9, $10::UUID, $11, $12
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            s.shipment_status,
            dto.idempotencyKey?.trim() || null,
            role,
            info.userId,
            info.displayName,
            dto.remarks?.trim() ||
              `Delivered ${deliveredQty} ${s.unit}; awaiting buyer confirmation`,
          ]
        );

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: 'DELIVERY_PROOF_SUBMITTED',
          summaryText: `Delivery submitted for ${s.shipment_reference} (${deliveredQty} ${s.unit}) awaiting buyer confirmation`,
          payload: { deliveredQty, otpGenerated: Boolean(generatedOtp) },
        });

        notifications = [
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'DELIVERY_AWAITING_CONFIRMATION',
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey: 'Delivery Awaiting Your Confirmation',
            bodyKey: 'delivery_awaiting_confirmation',
            previewText: `Shipment ${s.shipment_reference} (${deliveredQty} ${s.unit} ${s.crop_name}) arrived. Please inspect and confirm delivery.`,
            dedupKey: `deliv-pending-buyer-${s.id}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(
          tx,
          updatedRes.rows[0],
          role,
          generatedOtp
        );
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  /**
   * Buyer Delivery Acceptance & Proof-of-Fulfilment Control.
   * CRITICAL: Only the Buyer (or authorised recipient under buyer_tenant_id) can finalize buyer acceptance!
   * Neither Farmer nor Transporter may unilaterally confirm buyer acceptance.
   */
  public async confirmBuyerDelivery(
    actor: RequestActorContext,
    shipmentId: string,
    dto: ConfirmBuyerDeliveryRequestDto
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    const acceptedQty = Number(dto.acceptedQuantity);
    const rejectedQty = Number(dto.rejectedQuantity ?? 0);
    if (
      !Number.isFinite(acceptedQty) ||
      acceptedQty < 0 ||
      !Number.isFinite(rejectedQty) ||
      rejectedQty < 0 ||
      acceptedQty + rejectedQty <= 0
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_ACCEPTANCE_QUANTITIES',
        title: 'Invalid Accepted / Rejected Quantities',
        farmerFriendlyDetail:
          'Accepted and rejected quantities must be non-negative and their sum must be greater than zero.',
      });
    }

    let notifications: PendingNotificationPayload[] = [];
    const detail = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);

        // Lock shipment row first
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        if (role !== 'BUYER') {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_BUYER_CONFIRMATION_REQUIRED',
            title: 'Buyer Confirmation Required',
            farmerFriendlyDetail:
              'Only the authorised buyer can confirm delivery acceptance. Farmers and transporters cannot finalize buyer acceptance.',
          });
        }

        // Lock parent order row for concurrency-safe quantity reconciliation
        const orderRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
          [s.order_id]
        );
        const order = orderRes.rows[0];

        // Check existing delivery confirmation for idempotent retry / duplicate-credit prevention
        const existingConfRes = await tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_delivery_confirmations WHERE shipment_id = $1::UUID FOR UPDATE`,
          [s.id]
        );
        const existingConf = existingConfRes.rows[0];
        if (
          existingConf?.buyer_confirmed_at &&
          dto.deliveryIdempotencyKey &&
          existingConf.delivery_idempotency_key === dto.deliveryIdempotencyKey.trim()
        ) {
          return this.hydrateShipmentDetailInTx(tx, s, role);
        }
        if (existingConf?.buyer_confirmed_at) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_DELIVERY_ALREADY_CONFIRMED',
            title: 'Delivery Already Confirmed',
            farmerFriendlyDetail:
              'Delivery acceptance for this shipment has already been recorded and cannot be credited twice.',
          });
        }

        // Verify delivery OTP if configured
        let otpVerified = false;
        if (s.delivery_otp_hash && dto.deliveryOtpCode !== undefined) {
          const otpBucket = `delivery-otp:${s.id}:${actor.userId}`;
          if (
            s.delivery_otp_expires_at &&
            new Date(s.delivery_otp_expires_at).getTime() < Date.now()
          ) {
            throwFarmerDomainError({
              status: HttpStatus.BAD_REQUEST,
              errorCode: 'ERR_DELIVERY_OTP_EXPIRED',
              title: 'Delivery Code Expired',
              farmerFriendlyDetail: 'The delivery OTP code has expired.',
            });
          }
          if (
            !dto.deliveryOtpCode ||
            !this.verifyOtpHashConstantTime(
              s.delivery_otp_hash,
              s.id,
              'DELIVERY',
              dto.deliveryOtpCode
            )
          ) {
            this.checkAndBumpOtpAttempt(otpBucket);
            throwFarmerDomainError({
              status: HttpStatus.UNAUTHORIZED,
              errorCode: 'ERR_DELIVERY_OTP_INVALID',
              title: 'Incorrect Delivery Code',
              farmerFriendlyDetail: 'The delivery verification code does not match.',
            });
          }
          this.clearOtpAttempts(otpBucket);
          otpVerified = true;
        }

        const acceptedMilli = quantityToBaseMilli(acceptedQty, s.unit);
        const rejectedMilli = quantityToBaseMilli(rejectedQty, s.unit);
        const totalDeliveredMilli = acceptedMilli + rejectedMilli;
        const maxDeliverableMilli =
          toNum(s.dispatched_normalized_base_milli) > 0
            ? toNum(s.dispatched_normalized_base_milli)
            : toNum(s.planned_normalized_base_milli);

        if (totalDeliveredMilli > maxDeliverableMilli) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_DELIVERY_EXCEEDS_SHIPMENT',
            title: 'Quantity Exceeds Shipment',
            farmerFriendlyDetail: `Accepted + rejected quantity (${acceptedQty + rejectedQty} ${s.unit}) cannot exceed shipment dispatched quantity (${baseMilliToQuantity(maxDeliverableMilli, s.unit)} ${s.unit}).`,
          });
        }

        const isFullRejection =
          dto.qualityInspectionOutcome === 'REJECTED' || acceptedMilli === 0;
        const hasDiscrepancy =
          rejectedMilli > 0 ||
          totalDeliveredMilli < toNum(s.planned_normalized_base_milli) ||
          Boolean(dto.damageOrRejectionReason?.trim());

        const nextStatus: ShipmentStatus = isFullRejection
          ? 'DISPUTED'
          : rejectedMilli > 0
            ? 'DISPUTED'
            : 'COMPLETED';

        if (
          ![
            'DELIVERY_PENDING_CONFIRMATION',
            'ARRIVED_AT_DESTINATION',
            'PICKED_UP',
            'IN_TRANSIT',
            'READY_FOR_PICKUP',
          ].includes(s.shipment_status)
        ) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_INVALID_SHIPMENT_TRANSITION',
            title: 'Cannot Confirm Delivery',
            farmerFriendlyDetail: `Shipment in status ${s.shipment_status} cannot be confirmed for delivery.`,
          });
        }

        const totalDeliveredQty = baseMilliToQuantity(totalDeliveredMilli, s.unit);
        const idemKey =
          dto.deliveryIdempotencyKey?.trim() || `deliv-confirm-${s.id}`;

        const updatedRes = await tx.query<ShipmentRow>(
          `UPDATE public.marketplace_shipments
           SET shipment_status = $2,
               delivered_quantity = $3,
               delivered_normalized_base_milli = $4::BIGINT,
               accepted_quantity = $5,
               accepted_normalized_base_milli = $6::BIGINT,
               rejected_quantity = $7,
               rejected_normalized_base_milli = $8::BIGINT,
               actual_delivery_at = COALESCE(actual_delivery_at, clock_timestamp()),
               last_status_remarks = COALESCE($9, last_status_remarks),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            s.id,
            nextStatus,
            totalDeliveredQty,
            totalDeliveredMilli,
            acceptedQty,
            acceptedMilli,
            rejectedQty,
            rejectedMilli,
            dto.buyerRemarks?.trim() ||
              dto.damageOrRejectionReason?.trim() ||
              `Buyer confirmed delivery (${acceptedQty} accepted, ${rejectedQty} rejected)`,
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_delivery_confirmations (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             buyer_confirmed_at, buyer_confirmed_by_user_id, recipient_name,
             delivery_otp_verified, actual_delivery_at,
             delivered_quantity, delivered_base_milli,
             accepted_quantity, accepted_base_milli,
             rejected_quantity, rejected_base_milli,
             quality_inspection_outcome, quantity_discrepancy_recorded,
             damage_or_rejection_reason, buyer_remarks, delivery_idempotency_key
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             clock_timestamp(), $7::UUID, $8,
             $9, clock_timestamp(),
             $10, $11::BIGINT,
             $12, $13::BIGINT,
             $14, $15::BIGINT,
             $16, $17,
             $18, $19, $20
           )
           ON CONFLICT (shipment_id) DO UPDATE SET
             buyer_confirmed_at = clock_timestamp(),
             buyer_confirmed_by_user_id = EXCLUDED.buyer_confirmed_by_user_id,
             recipient_name = COALESCE(EXCLUDED.recipient_name, public.marketplace_delivery_confirmations.recipient_name),
             delivery_otp_verified = EXCLUDED.delivery_otp_verified,
             actual_delivery_at = COALESCE(public.marketplace_delivery_confirmations.actual_delivery_at, clock_timestamp()),
             delivered_quantity = EXCLUDED.delivered_quantity,
             delivered_base_milli = EXCLUDED.delivered_base_milli,
             accepted_quantity = EXCLUDED.accepted_quantity,
             accepted_base_milli = EXCLUDED.accepted_base_milli,
             rejected_quantity = EXCLUDED.rejected_quantity,
             rejected_base_milli = EXCLUDED.rejected_base_milli,
             quality_inspection_outcome = EXCLUDED.quality_inspection_outcome,
             quantity_discrepancy_recorded = EXCLUDED.quantity_discrepancy_recorded,
             damage_or_rejection_reason = EXCLUDED.damage_or_rejection_reason,
             buyer_remarks = EXCLUDED.buyer_remarks,
             delivery_idempotency_key = EXCLUDED.delivery_idempotency_key,
             updated_at = clock_timestamp()`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            info.userId,
            dto.recipientName?.trim().slice(0, 160) || info.displayName,
            otpVerified,
            totalDeliveredQty,
            totalDeliveredMilli,
            acceptedQty,
            acceptedMilli,
            rejectedQty,
            rejectedMilli,
            dto.qualityInspectionOutcome,
            hasDiscrepancy,
            dto.damageOrRejectionReason?.trim().slice(0, 600) || null,
            dto.buyerRemarks?.trim().slice(0, 600) || null,
            idemKey,
          ]
        );

        // Auto-open structured delivery exception if buyer rejected any produce or reported damage
        if (rejectedMilli > 0 || isFullRejection) {
          const excId = generateUuidV7();
          const excRef = `EXN-${new Date().getUTCFullYear()}-${excId.replace(/-/g, '').slice(-6).toUpperCase()}`;
          const excType: DeliveryExceptionType = isFullRejection
            ? 'QUALITY_REJECTION'
            : dto.damageOrRejectionReason?.toLowerCase().includes('damage')
              ? 'DAMAGED_PRODUCE'
              : 'QUANTITY_MISMATCH';
          await tx.query(
            `INSERT INTO public.marketplace_delivery_exceptions (
               id, exception_reference, public_display_id,
               shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
               exception_type, exception_status, affected_quantity, affected_base_milli,
               raised_by_role, raised_by_user_id, raised_by_display_name, description
             ) VALUES (
               $1::UUID, $2, $3,
               $4::UUID, $5::UUID, $6::UUID, $7::UUID, $8::UUID,
               $9, 'OPEN', $10, $11::BIGINT,
               'BUYER', $12::UUID, $13, $14
             )`,
            [
              excId,
              excRef,
              buildPublicDisplayId('KRS', 'IN', 'EXN', excId),
              s.id,
              s.order_id,
              s.farmer_tenant_id,
              s.buyer_tenant_id,
              s.transporter_tenant_id,
              excType,
              rejectedQty,
              rejectedMilli,
              info.userId,
              info.displayName,
              dto.damageOrRejectionReason?.trim() ||
                dto.buyerRemarks?.trim() ||
                `Buyer rejected ${rejectedQty} ${s.unit} (${dto.qualityInspectionOutcome})`,
            ]
          );
        }

        await tx.query(
          `INSERT INTO public.marketplace_shipment_status_history (
             id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, reason_text, remarks, metadata_json
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
             $7, $8, 'BUYER_DELIVERY_CONFIRMED', $9,
             'BUYER', $10::UUID, $11, $12, $13, $14::jsonb
           )`,
          [
            generateUuidV7(),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            s.shipment_status,
            nextStatus,
            idemKey,
            info.userId,
            info.displayName,
            dto.damageOrRejectionReason?.trim() || null,
            dto.buyerRemarks?.trim() ||
              `Buyer accepted ${acceptedQty} ${s.unit}, rejected ${rejectedQty} ${s.unit}`,
            JSON.stringify({
              acceptedQty,
              rejectedQty,
              qualityInspectionOutcome: dto.qualityInspectionOutcome,
              otpVerified,
            }),
          ]
        );

        let isPartialDelivery = false;
        if (order) {
          const reconcil = await this.recomputeOrderReconciliationInTx(tx, order);
          isPartialDelivery = reconcil.fulfilment_status === 'PARTIALLY_DELIVERED';

          // Synchronize parent marketplace_orders status ONLY on verified buyer confirmation
          if (reconcil.fulfilment_status === 'FULFILLED') {
            await tx.query(
              `UPDATE public.marketplace_orders
               SET order_status = 'DELIVERED',
                   delivered_at = COALESCE(delivered_at, clock_timestamp()),
                   updated_at = clock_timestamp(),
                   version = version + 1
               WHERE id = $1::UUID`,
              [order.id]
            );
          } else if (reconcil.fulfilment_status === 'DISPUTED') {
            await tx.query(
              `UPDATE public.marketplace_orders
               SET order_status = 'DISPUTED',
                   disputed_at = COALESCE(disputed_at, clock_timestamp()),
                   updated_at = clock_timestamp(),
                   version = version + 1
               WHERE id = $1::UUID`,
              [order.id]
            );
          }
        }

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_SHIPMENT',
          entityId: s.id,
          actionType: 'BUYER_DELIVERY_CONFIRMED',
          summaryText: `Buyer confirmed delivery for ${s.shipment_reference}: ${acceptedQty} accepted, ${rejectedQty} rejected`,
          payload: {
            acceptedQty,
            rejectedQty,
            qualityInspectionOutcome: dto.qualityInspectionOutcome,
            nextStatus,
            isPartialDelivery,
          },
        });

        const notifType: InAppNotificationType =
          rejectedMilli > 0 || isFullRejection
            ? 'DELIVERY_DISPUTE_UPDATED'
            : isPartialDelivery
              ? 'PARTIAL_DELIVERY_RECORDED'
              : 'DELIVERY_CONFIRMED';

        notifications = [
          {
            recipientTenantId: s.farmer_tenant_id,
            recipientUserId: s.farmer_user_id,
            recipientRole: 'FARMER',
            notificationType: notifType,
            entityType: 'MARKETPLACE_SHIPMENT',
            entityId: s.id,
            titleKey:
              notifType === 'DELIVERY_DISPUTE_UPDATED'
                ? 'Delivery Dispute Raised'
                : notifType === 'PARTIAL_DELIVERY_RECORDED'
                  ? 'Partial Delivery Confirmed'
                  : 'Delivery Confirmed by Buyer',
            bodyKey: notifType.toLowerCase(),
            previewText: `Buyer confirmed ${s.shipment_reference}: ${acceptedQty} ${s.unit} accepted, ${rejectedQty} ${s.unit} rejected.`,
            dedupKey: `buyer-confirm-farmer-${s.id}`,
          },
        ];

        return this.hydrateShipmentDetailInTx(tx, updatedRes.rows[0], role);
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return detail;
  }

  // ==========================================================================
  // 7. DELIVERY EXCEPTIONS, DISPUTES & ADMIN RESOLUTION
  // ==========================================================================
  public async createDeliveryException(
    actor: RequestActorContext,
    shipmentId: string,
    dto: CreateDeliveryExceptionRequestDto
  ): Promise<DeliveryExceptionDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    if (!VALID_EXCEPTION_TYPES.has(dto.exceptionType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_EXCEPTION_TYPE',
        title: 'Invalid Exception Type',
        farmerFriendlyDetail: 'Please select a valid delivery exception reason.',
      });
    }
    const description = this.assertText(dto.description, 'exception description', 5, 1000);

    let notifications: PendingNotificationPayload[] = [];
    const result = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_SHIPMENT_NOT_FOUND',
            title: 'Shipment Not Found',
            farmerFriendlyDetail: 'Shipment was not found.',
          });
        }
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );

        const excId = generateUuidV7();
        const excRef = `EXN-${new Date().getUTCFullYear()}-${excId.replace(/-/g, '').slice(-6).toUpperCase()}`;
        const affectedQty =
          dto.affectedQuantity !== undefined && dto.affectedQuantity !== null
            ? Number(dto.affectedQuantity)
            : null;
        const affectedMilli =
          affectedQty !== null && Number.isFinite(affectedQty) && affectedQty >= 0
            ? quantityToBaseMilli(affectedQty, s.unit)
            : null;

        const insertRes = await tx.query<QueryResultRow>(
          `INSERT INTO public.marketplace_delivery_exceptions (
             id, exception_reference, public_display_id,
             shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
             exception_type, exception_status, affected_quantity, affected_base_milli,
             raised_by_role, raised_by_user_id, raised_by_display_name, description
           ) VALUES (
             $1::UUID, $2, $3,
             $4::UUID, $5::UUID, $6::UUID, $7::UUID, $8::UUID,
             $9, 'OPEN', $10, $11::BIGINT,
             $12, $13::UUID, $14, $15
           ) RETURNING *`,
          [
            excId,
            excRef,
            buildPublicDisplayId('KRS', 'IN', 'EXN', excId),
            s.id,
            s.order_id,
            s.farmer_tenant_id,
            s.buyer_tenant_id,
            s.transporter_tenant_id,
            dto.exceptionType,
            affectedQty,
            affectedMilli,
            role,
            info.userId,
            info.displayName,
            description,
          ]
        );

        const targetStatus: ShipmentStatus =
          dto.exceptionType === 'BUYER_UNAVAILABLE' ||
          dto.exceptionType === 'TRANSPORTER_UNABLE_TO_DELIVER'
            ? 'DELIVERY_FAILED'
            : 'DISPUTED';

        if (
          !TERMINAL_SHIPMENT_STATUSES.has(s.shipment_status) &&
          s.shipment_status !== targetStatus
        ) {
          await tx.query(
            `UPDATE public.marketplace_shipments
             SET shipment_status = $2,
                 last_status_remarks = $3,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1::UUID`,
            [s.id, targetStatus, description.slice(0, 400)]
          );
          await tx.query(
            `INSERT INTO public.marketplace_shipment_status_history (
               id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
               from_status, to_status, event_type,
               actor_role, actor_user_id, actor_display_name, reason_text
             ) VALUES (
               $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
               $7, $8, 'DELIVERY_EXCEPTION_RAISED',
               $9, $10::UUID, $11, $12
             )`,
            [
              generateUuidV7(),
              s.id,
              s.order_id,
              s.farmer_tenant_id,
              s.buyer_tenant_id,
              s.transporter_tenant_id,
              s.shipment_status,
              targetStatus,
              role,
              info.userId,
              info.displayName,
              description,
            ]
          );
        }

        await this.recordAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'MARKETPLACE_DELIVERY_EXCEPTION',
          entityId: excId,
          actionType: 'DELIVERY_EXCEPTION_RAISED',
          summaryText: `${dto.exceptionType} raised on ${s.shipment_reference} by ${role}`,
          payload: {
            exceptionReference: excRef,
            exceptionType: dto.exceptionType,
            affectedQty,
          },
        });

        notifications = [
          {
            recipientTenantId: s.farmer_tenant_id,
            recipientUserId: s.farmer_user_id,
            recipientRole: 'FARMER',
            notificationType: 'DELIVERY_DISPUTE_UPDATED',
            entityType: 'MARKETPLACE_DELIVERY_EXCEPTION',
            entityId: excId,
            titleKey: 'Delivery Exception Reported',
            bodyKey: 'delivery_exception_raised',
            previewText: `${excRef} (${dto.exceptionType}) reported on ${s.shipment_reference}.`,
            dedupKey: `exc-farmer-${excId}`,
          },
          {
            recipientTenantId: s.buyer_tenant_id,
            recipientUserId: s.buyer_user_id,
            recipientRole: 'BUYER',
            notificationType: 'DELIVERY_DISPUTE_UPDATED',
            entityType: 'MARKETPLACE_DELIVERY_EXCEPTION',
            entityId: excId,
            titleKey: 'Delivery Exception Reported',
            bodyKey: 'delivery_exception_raised',
            previewText: `${excRef} (${dto.exceptionType}) reported on ${s.shipment_reference}.`,
            dedupKey: `exc-buyer-${excId}`,
          },
        ];

        const e = insertRes.rows[0];
        return {
          id: String(e.id),
          exceptionReference: String(e.exception_reference),
          publicDisplayId: String(e.public_display_id),
          shipmentId: String(e.shipment_id),
          orderId: String(e.order_id),
          exceptionType: e.exception_type as DeliveryExceptionType,
          exceptionStatus: e.exception_status as DeliveryExceptionStatus,
          affectedQuantity:
            e.affected_quantity !== null ? toNum(e.affected_quantity as string | number) : null,
          raisedByRole: String(e.raised_by_role),
          raisedByDisplayName: String(e.raised_by_display_name),
          description: String(e.description),
          resolutionNotes: null,
          resolvedByDisplayName: null,
          resolvedAt: null,
          createdAt: toIso(e.created_at as string | Date) ?? new Date().toISOString(),
          updatedAt: toIso(e.updated_at as string | Date) ?? new Date().toISOString(),
        };
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return result;
  }

  public async resolveDeliveryExceptionAsAdmin(
    actor: RequestActorContext,
    exceptionId: string,
    dto: ResolveDeliveryExceptionRequestDto
  ): Promise<DeliveryExceptionDto> {
    const cleanId = this.assertUuid(exceptionId, 'delivery exception');
    const resolutionNotes = this.assertText(
      dto.resolutionNotes,
      'resolution notes',
      5,
      1000
    );
    const adminInfo = await this.requireLogisticsAdmin(actor);

    const resolved = await this.resolveEntityTenants(
      actor.tenantId,
      'EXCEPTION',
      cleanId
    );
    if (!resolved?.farmerTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_EXCEPTION_NOT_FOUND',
        title: 'Exception Not Found',
        farmerFriendlyDetail: 'The requested delivery exception was not found.',
      });
    }

    let notifications: PendingNotificationPayload[] = [];
    const result = await this.db.withTenantTransaction(
      resolved.farmerTenantId,
      async (tx) => {
        const excRes = await tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_delivery_exceptions WHERE id = $1::UUID FOR UPDATE`,
          [cleanId]
        );
        const exc = excRes.rows[0];
        if (!exc) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_EXCEPTION_NOT_FOUND',
            title: 'Exception Not Found',
            farmerFriendlyDetail: 'The requested delivery exception was not found.',
          });
        }

        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
          [String(exc.shipment_id)]
        );
        const s = shipRes.rows[0];
        const orderRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
          [String(exc.order_id)]
        );
        const order = orderRes.rows[0];

        const updatedExcRes = await tx.query<QueryResultRow>(
          `UPDATE public.marketplace_delivery_exceptions
           SET exception_status = $2,
               resolution_notes = $3,
               resolved_by_user_id = $4::UUID,
               resolved_by_display_name = $5,
               resolved_at = clock_timestamp(),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1::UUID
           RETURNING *`,
          [
            cleanId,
            dto.resolutionStatus,
            resolutionNotes,
            actor.userId,
            adminInfo.displayName,
          ]
        );

        if (s) {
          let nextShipmentStatus: ShipmentStatus = s.shipment_status;
          let nextAcceptedQty = toNum(s.accepted_quantity);
          let nextAcceptedMilli = toNum(s.accepted_normalized_base_milli);
          let nextRejectedQty = toNum(s.rejected_quantity);
          let nextRejectedMilli = toNum(s.rejected_normalized_base_milli);
          let nextReturnedQty = toNum(s.returned_quantity);
          let nextReturnedMilli = toNum(s.returned_normalized_base_milli);

          if (
            dto.acceptedQuantityOverride !== undefined &&
            dto.acceptedQuantityOverride !== null
          ) {
            nextAcceptedQty = Math.max(0, Number(dto.acceptedQuantityOverride));
            nextAcceptedMilli = quantityToBaseMilli(nextAcceptedQty, s.unit);
          }
          if (
            dto.rejectedQuantityOverride !== undefined &&
            dto.rejectedQuantityOverride !== null
          ) {
            nextRejectedQty = Math.max(0, Number(dto.rejectedQuantityOverride));
            nextRejectedMilli = quantityToBaseMilli(nextRejectedQty, s.unit);
          }
          if (
            dto.returnedQuantityOverride !== undefined &&
            dto.returnedQuantityOverride !== null
          ) {
            nextReturnedQty = Math.max(0, Number(dto.returnedQuantityOverride));
            nextReturnedMilli = quantityToBaseMilli(nextReturnedQty, s.unit);
          }

          if (dto.resolutionStatus === 'RESOLVED_RETURN_INITIATED') {
            nextShipmentStatus = 'RETURN_INITIATED';
          } else if (dto.resolutionStatus === 'RESOLVED_REDELIVERY_SCHEDULED') {
            nextShipmentStatus = 'IN_TRANSIT';
          } else if (
            dto.resolutionStatus === 'RESOLVED_FARMER_FAVOR' ||
            dto.resolutionStatus === 'RESOLVED_PARTIAL_ADJUSTMENT' ||
            dto.resolutionStatus === 'CLOSED'
          ) {
            nextShipmentStatus = 'COMPLETED';
          } else if (dto.resolutionStatus === 'RESOLVED_BUYER_FAVOR') {
            nextShipmentStatus =
              nextReturnedMilli > 0 ? 'RETURNED' : 'COMPLETED';
          }

          const nextDeliveredMilli = Math.max(
            toNum(s.delivered_normalized_base_milli),
            nextAcceptedMilli + nextRejectedMilli
          );
          const nextDeliveredQty = baseMilliToQuantity(nextDeliveredMilli, s.unit);

          await tx.query(
            `UPDATE public.marketplace_shipments
             SET shipment_status = $2,
                 delivered_quantity = $3,
                 delivered_normalized_base_milli = $4::BIGINT,
                 accepted_quantity = $5,
                 accepted_normalized_base_milli = $6::BIGINT,
                 rejected_quantity = $7,
                 rejected_normalized_base_milli = $8::BIGINT,
                 returned_quantity = $9,
                 returned_normalized_base_milli = $10::BIGINT,
                 expected_delivery_at = COALESCE($11::TIMESTAMPTZ, expected_delivery_at),
                 last_status_remarks = $12,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1::UUID`,
            [
              s.id,
              nextShipmentStatus,
              nextDeliveredQty,
              nextDeliveredMilli,
              nextAcceptedQty,
              nextAcceptedMilli,
              nextRejectedQty,
              nextRejectedMilli,
              nextReturnedQty,
              nextReturnedMilli,
              dto.rescheduleDeliveryAtIso ?? null,
              resolutionNotes.slice(0, 400),
            ]
          );

          await tx.query(
            `INSERT INTO public.marketplace_shipment_status_history (
               id, shipment_id, order_id, farmer_tenant_id, buyer_tenant_id, transporter_tenant_id,
               from_status, to_status, event_type,
               actor_role, actor_user_id, actor_display_name, reason_text, remarks
             ) VALUES (
               $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
               $7, $8, 'EXCEPTION_RESOLVED_BY_ADMIN',
               'ADMIN', $9::UUID, $10, $11, $12
             )`,
            [
              generateUuidV7(),
              s.id,
              s.order_id,
              s.farmer_tenant_id,
              s.buyer_tenant_id,
              s.transporter_tenant_id,
              s.shipment_status,
              nextShipmentStatus,
              actor.userId,
              adminInfo.displayName,
              dto.resolutionStatus,
              resolutionNotes,
            ]
          );

          if (order) {
            const rec = await this.recomputeOrderReconciliationInTx(tx, order);
            if (rec.fulfilment_status === 'FULFILLED') {
              await tx.query(
                `UPDATE public.marketplace_orders
                 SET order_status = 'DELIVERED', delivered_at = COALESCE(delivered_at, clock_timestamp()), updated_at = clock_timestamp(), version = version + 1
                 WHERE id = $1::UUID`,
                [order.id]
              );
            } else if (
              order.order_status === 'DISPUTED' &&
              rec.fulfilment_status !== 'DISPUTED'
            ) {
              await tx.query(
                `UPDATE public.marketplace_orders
                 SET order_status = 'PROCESSING', updated_at = clock_timestamp(), version = version + 1
                 WHERE id = $1::UUID`,
                [order.id]
              );
            }
          }
        }

        await this.recordAuditEvent(tx, {
          tenantId: resolved.farmerTenantId!,
          actorUserId: actor.userId,
          entityType: 'MARKETPLACE_DELIVERY_EXCEPTION',
          entityId: cleanId,
          actionType: 'DELIVERY_EXCEPTION_RESOLVED',
          summaryText: `Exception ${String(exc.exception_reference)} resolved (${dto.resolutionStatus}) by ${adminInfo.displayName}`,
          payload: {
            resolutionStatus: dto.resolutionStatus,
            resolutionNotes,
            acceptedQuantityOverride: dto.acceptedQuantityOverride ?? null,
            rejectedQuantityOverride: dto.rejectedQuantityOverride ?? null,
          },
        });

        notifications = [
          {
            recipientTenantId: String(exc.farmer_tenant_id),
            recipientUserId: null,
            recipientRole: 'FARMER',
            notificationType: 'DELIVERY_DISPUTE_UPDATED',
            entityType: 'MARKETPLACE_DELIVERY_EXCEPTION',
            entityId: cleanId,
            titleKey: 'Delivery Dispute Resolved',
            bodyKey: 'delivery_dispute_resolved',
            previewText: `${String(exc.exception_reference)} resolved: ${dto.resolutionStatus}.`,
            dedupKey: `exc-res-farmer-${cleanId}`,
          },
          {
            recipientTenantId: String(exc.buyer_tenant_id),
            recipientUserId: null,
            recipientRole: 'BUYER',
            notificationType: 'DELIVERY_DISPUTE_UPDATED',
            entityType: 'MARKETPLACE_DELIVERY_EXCEPTION',
            entityId: cleanId,
            titleKey: 'Delivery Dispute Resolved',
            bodyKey: 'delivery_dispute_resolved',
            previewText: `${String(exc.exception_reference)} resolved: ${dto.resolutionStatus}.`,
            dedupKey: `exc-res-buyer-${cleanId}`,
          },
        ];

        const e = updatedExcRes.rows[0];
        return {
          id: String(e.id),
          exceptionReference: String(e.exception_reference),
          publicDisplayId: String(e.public_display_id),
          shipmentId: String(e.shipment_id),
          orderId: String(e.order_id),
          exceptionType: e.exception_type as DeliveryExceptionType,
          exceptionStatus: e.exception_status as DeliveryExceptionStatus,
          affectedQuantity:
            e.affected_quantity !== null ? toNum(e.affected_quantity as string | number) : null,
          raisedByRole: String(e.raised_by_role),
          raisedByDisplayName: String(e.raised_by_display_name),
          description: String(e.description),
          resolutionNotes: (e.resolution_notes as string | null) ?? null,
          resolvedByDisplayName:
            (e.resolved_by_display_name as string | null) ?? null,
          resolvedAt: toIso(e.resolved_at as string | Date | null),
          createdAt: toIso(e.created_at as string | Date) ?? new Date().toISOString(),
          updatedAt: toIso(e.updated_at as string | Date) ?? new Date().toISOString(),
        };
      }
    );

    for (const n of notifications) {
      await this.emitNotificationBestEffort(n);
    }
    return result;
  }

  // ==========================================================================
  // 8. TRANSPORT CHARGES & SOFT-ARCHIVE VIEW
  // ==========================================================================
  public async updateTransportCharge(
    actor: RequestActorContext,
    shipmentId: string,
    dto: UpdateTransportChargeRequestDto
  ): Promise<TransportChargeDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const s = shipRes.rows[0];
      if (!s) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SHIPMENT_NOT_FOUND',
          title: 'Shipment Not Found',
          farmerFriendlyDetail: 'Shipment was not found.',
        });
      }
      const role = this.resolveParticipantRoleForShipment(
        actor.tenantId,
        info.isLogisticsAdmin,
        s
      );
      if (
        dto.adjustmentAmountPaise !== undefined &&
        dto.adjustmentAmountPaise !== 0 &&
        !dto.adjustmentReason?.trim()
      ) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_ADJUSTMENT_REASON_REQUIRED',
          title: 'Adjustment Reason Required',
          farmerFriendlyDetail:
            'Please provide a clear reason when adjusting transport charges.',
        });
      }
      if (
        dto.adjustmentAmountPaise !== undefined &&
        dto.adjustmentAmountPaise !== 0 &&
        role === 'TRANSPORTER'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CHARGE_ADJUSTMENT_FORBIDDEN',
          title: 'Authorisation Required',
          farmerFriendlyDetail:
            'Transport charge adjustments must be authorised by the farmer, buyer, or logistics administrator.',
        });
      }

      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_transport_charges WHERE shipment_id = $1::UUID FOR UPDATE`,
        [s.id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_TRANSPORT_CHARGE_NOT_FOUND',
          title: 'Transport Charge Record Not Found',
          farmerFriendlyDetail: 'Transport charge record was not found for this shipment.',
        });
      }

      const nextQuoted =
        dto.quotedAmountPaise !== undefined
          ? Math.max(0, Math.round(dto.quotedAmountPaise))
          : toNum(existing.quoted_amount_paise as string | number);
      const nextAgreed =
        dto.agreedAmountPaise !== undefined
          ? Math.max(0, Math.round(dto.agreedAmountPaise))
          : toNum(existing.agreed_amount_paise as string | number);
      const nextAdjustment =
        dto.adjustmentAmountPaise !== undefined
          ? Math.round(dto.adjustmentAmountPaise)
          : toNum(existing.adjustment_amount_paise as string | number);
      const nextFinal = Math.max(0, nextAgreed + nextAdjustment);
      const nextPayer =
        dto.payerRole ?? (existing.payer_role as TransportChargePayerRole);
      const nextPayee =
        dto.payeeType ?? (existing.payee_type as TransportChargePayeeType);
      const nextStatus: TransportChargeStatus =
        dto.chargeStatus ??
        (nextAdjustment !== 0
          ? 'ADJUSTED'
          : nextAgreed > 0
            ? 'AGREED'
            : (existing.charge_status as TransportChargeStatus));

      const updRes = await tx.query<QueryResultRow>(
        `UPDATE public.marketplace_transport_charges
         SET quoted_amount_paise = $2::BIGINT,
             agreed_amount_paise = $3::BIGINT,
             adjustment_amount_paise = $4::BIGINT,
             final_amount_paise = $5::BIGINT,
             payer_role = $6,
             payee_type = $7,
             charge_status = $8,
             adjustment_reason = COALESCE($9, adjustment_reason),
             authorized_by_user_id = $10::UUID,
             notes = COALESCE($11, notes),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          String(existing.id),
          nextQuoted,
          nextAgreed,
          nextAdjustment,
          nextFinal,
          nextPayer,
          nextPayee,
          nextStatus,
          dto.adjustmentReason?.trim().slice(0, 500) || null,
          info.userId,
          dto.notes?.trim().slice(0, 500) || null,
        ]
      );

      await tx.query(
        `UPDATE public.marketplace_shipments
         SET agreed_transport_charges_paise = $2::BIGINT, updated_at = clock_timestamp()
         WHERE id = $1::UUID`,
        [s.id, nextFinal]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'MARKETPLACE_TRANSPORT_CHARGE',
        entityId: String(existing.id),
        actionType: 'TRANSPORT_CHARGE_UPDATED',
        summaryText: `Transport charge updated for ${s.shipment_reference}: final ${nextFinal} paise (${nextPayer} -> ${nextPayee})`,
        payload: {
          quotedAmountPaise: nextQuoted,
          agreedAmountPaise: nextAgreed,
          adjustmentAmountPaise: nextAdjustment,
          finalAmountPaise: nextFinal,
          payerRole: nextPayer,
          payeeType: nextPayee,
          chargeStatus: nextStatus,
        },
      });

      const c = updRes.rows[0];
      return {
        id: String(c.id),
        publicDisplayId: String(c.public_display_id),
        shipmentId: String(c.shipment_id),
        orderId: String(c.order_id),
        quotedAmountPaise: toNum(c.quoted_amount_paise as string | number),
        agreedAmountPaise: toNum(c.agreed_amount_paise as string | number),
        adjustmentAmountPaise: toNum(c.adjustment_amount_paise as string | number),
        finalAmountPaise: toNum(c.final_amount_paise as string | number),
        currencyCode: 'INR',
        payerRole: c.payer_role as TransportChargePayerRole,
        payeeType: c.payee_type as TransportChargePayeeType,
        chargeStatus: c.charge_status as TransportChargeStatus,
        adjustmentReason: (c.adjustment_reason as string | null) ?? null,
        notes: (c.notes as string | null) ?? null,
        updatedAt: toIso(c.updated_at as string | Date) ?? new Date().toISOString(),
      };
    });
  }

  public async archiveShipmentView(
    actor: RequestActorContext,
    shipmentId: string
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const s = shipRes.rows[0];
      if (!s) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SHIPMENT_NOT_FOUND',
          title: 'Shipment Not Found',
          farmerFriendlyDetail: 'Shipment was not found.',
        });
      }
      const role = this.resolveParticipantRoleForShipment(
        actor.tenantId,
        info.isLogisticsAdmin,
        s
      );
      if (!ARCHIVABLE_SHIPMENT_STATUSES.has(s.shipment_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ARCHIVE_ONLY_COMPLETED',
          title: 'Only Completed Shipments Can Be Archived',
          farmerFriendlyDetail:
            'Active shipments cannot be archived until delivered, completed, returned, or cancelled.',
        });
      }

      const col =
        role === 'FARMER'
          ? 'archived_by_farmer'
          : role === 'BUYER'
            ? 'archived_by_buyer'
            : 'archived_by_transporter';

      const updRes = await tx.query<ShipmentRow>(
        `UPDATE public.marketplace_shipments
         SET ${col} = TRUE, updated_at = clock_timestamp()
         WHERE id = $1::UUID
         RETURNING *`,
        [s.id]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'MARKETPLACE_SHIPMENT',
        entityId: s.id,
        actionType: 'SHIPMENT_VIEW_ARCHIVED',
        summaryText: `${role} archived view of ${s.shipment_reference}`,
        payload: { role },
      });

      return this.hydrateShipmentDetailInTx(tx, updRes.rows[0], role);
    });
  }

  // ==========================================================================
  // 9. QUERIES & ROLE-SCOPED LOGISTICS DASHBOARDS
  // ==========================================================================
  public async getShipmentDetail(
    actor: RequestActorContext,
    shipmentId: string
  ): Promise<ShipmentDetailDto> {
    const cleanId = this.assertUuid(shipmentId, 'shipment');

    // First try in caller's own tenant transaction (RLS enforces participant isolation)
    const directResult = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const info = await this.verifyActor(tx, actor);
        const shipRes = await tx.query<ShipmentRow>(
          `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID LIMIT 1`,
          [cleanId]
        );
        const s = shipRes.rows[0];
        if (!s) return { found: false as const, isAdmin: info.isLogisticsAdmin };
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        return {
          found: true as const,
          detail: await this.hydrateShipmentDetailInTx(tx, s, role),
        };
      }
    );
    if (directResult.found) {
      return directResult.detail;
    }

    if (directResult.isAdmin) {
      const resolved = await this.resolveEntityTenants(
        actor.tenantId,
        'SHIPMENT',
        cleanId
      );
      if (resolved?.farmerTenantId) {
        return this.db.withTenantTransaction(
          resolved.farmerTenantId,
          async (tx) => {
            const shipRes = await tx.query<ShipmentRow>(
              `SELECT * FROM public.marketplace_shipments WHERE id = $1::UUID LIMIT 1`,
              [cleanId]
            );
            if (!shipRes.rows[0]) {
              throwFarmerDomainError({
                status: HttpStatus.NOT_FOUND,
                errorCode: 'ERR_SHIPMENT_NOT_FOUND',
                title: 'Shipment Not Found',
                farmerFriendlyDetail: 'Shipment was not found.',
              });
            }
            return this.hydrateShipmentDetailInTx(tx, shipRes.rows[0], 'ADMIN');
          }
        );
      }
    }

    throwFarmerDomainError({
      status: HttpStatus.NOT_FOUND,
      errorCode: 'ERR_SHIPMENT_NOT_FOUND',
      title: 'Shipment Not Found',
      farmerFriendlyDetail: 'The requested shipment could not be found.',
    });
  }

  public async listShipments(
    actor: RequestActorContext,
    filters?: {
      readonly orderId?: string;
      readonly status?: string;
      readonly includeArchived?: boolean;
    }
  ): Promise<ShipmentListResponseDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const clauses: string[] = [];
      const params: unknown[] = [];
      if (filters?.orderId && UUID_REGEX.test(filters.orderId)) {
        params.push(filters.orderId);
        clauses.push(`order_id = $${params.length}::UUID`);
      }
      if (filters?.status && filters.status !== 'ALL') {
        params.push(filters.status);
        clauses.push(`shipment_status = $${params.length}`);
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const res = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments ${whereSql} ORDER BY created_at DESC LIMIT 100`,
        params
      );

      const summaries: ShipmentSummaryDto[] = [];
      for (const s of res.rows) {
        const role = this.resolveParticipantRoleForShipment(
          actor.tenantId,
          info.isLogisticsAdmin,
          s
        );
        const mapped = await this.mapShipmentSummary(tx, s, role);
        if (!filters?.includeArchived && mapped.archivedByCurrentRole) {
          continue;
        }
        summaries.push(mapped);
      }
      return { items: summaries, total: summaries.length };
    });
  }

  public async getOrderQuantityReconciliation(
    actor: RequestActorContext,
    orderId: string
  ): Promise<OrderQuantityReconciliationDto> {
    const cleanId = this.assertUuid(orderId, 'order');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID LIMIT 1`,
        [cleanId]
      );
      const order = orderRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order was not found in your workspace.',
        });
      }
      const recRes = await tx.query<OrderReconciliationRow>(
        `SELECT * FROM public.marketplace_order_quantity_reconciliations WHERE order_id = $1::UUID LIMIT 1`,
        [cleanId]
      );
      if (recRes.rows[0]) {
        return this.mapOrderReconciliationRow(recRes.rows[0]);
      }
      const computed = await this.recomputeOrderReconciliationInTx(tx, order);
      return this.mapOrderReconciliationRow(computed);
    });
  }

  public async getFarmerLogisticsDashboard(
    actor: RequestActorContext
  ): Promise<FarmerLogisticsDashboardDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments
         WHERE farmer_tenant_id = $1::UUID AND archived_by_farmer = FALSE
         ORDER BY created_at DESC LIMIT 50`,
        [actor.tenantId]
      );
      const recentShipments: ShipmentSummaryDto[] = [];
      for (const s of shipRes.rows) {
        recentShipments.push(await this.mapShipmentSummary(tx, s, 'FARMER'));
      }

      const ordersRes = await tx.query<OrderRow>(
        `SELECT o.*
         FROM public.marketplace_orders o
         LEFT JOIN public.marketplace_order_quantity_reconciliations r ON r.order_id = o.id
         WHERE o.farmer_tenant_id = $1::UUID
           AND o.order_status IN ('CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'DISPATCHED')
           AND COALESCE(r.planned_shipment_base_milli, 0) < o.normalized_base_milli
         ORDER BY o.created_at DESC LIMIT 30`,
        [actor.tenantId]
      );

      const ordersAwaitingPlanning: FarmerLogisticsDashboardDto['ordersAwaitingPlanning'][number][] =
        [];
      for (const o of ordersRes.rows) {
        const recRes = await tx.query<{ planned_milli: string | number }>(
          `SELECT COALESCE(SUM(planned_normalized_base_milli), 0) AS planned_milli
           FROM public.marketplace_shipments
           WHERE order_id = $1::UUID AND shipment_status <> 'CANCELLED'`,
          [o.id]
        );
        const plannedMilli = toNum(recRes.rows[0]?.planned_milli);
        const remainingMilli = Math.max(
          0,
          toNum(o.normalized_base_milli) - plannedMilli
        );
        if (remainingMilli > 0) {
          ordersAwaitingPlanning.push({
            orderId: o.id,
            orderReference: o.order_reference,
            cropName: o.crop_name,
            buyerDisplayName: o.buyer_display_name,
            confirmedQuantity: toNum(o.quantity),
            outstandingQuantity: baseMilliToQuantity(remainingMilli, o.unit),
            unit: o.unit,
            deliveryTerms: o.delivery_terms,
            pickupLocationLabel: o.pickup_location_label,
            deliveryLocationLabel: o.delivery_location_label,
          });
        }
      }

      return {
        ordersAwaitingPlanningCount: ordersAwaitingPlanning.length,
        readyForPickupCount: recentShipments.filter(
          (s) => s.shipmentStatus === 'READY_FOR_PICKUP'
        ).length,
        shipmentsInProgressCount: recentShipments.filter((s) =>
          ['PLANNED', 'TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'].includes(
            s.shipmentStatus
          )
        ).length,
        deliveriesPendingConfirmationCount: recentShipments.filter(
          (s) => s.shipmentStatus === 'DELIVERY_PENDING_CONFIRMATION'
        ).length,
        completedDeliveriesCount: recentShipments.filter((s) =>
          ['DELIVERED', 'COMPLETED'].includes(s.shipmentStatus)
        ).length,
        disputesAndExceptionsCount: recentShipments.filter((s) =>
          ['DISPUTED', 'DELIVERY_FAILED', 'RETURN_INITIATED', 'RETURNED'].includes(
            s.shipmentStatus
          )
        ).length,
        recentShipments,
        ordersAwaitingPlanning,
      };
    });
  }

  public async getBuyerLogisticsDashboard(
    actor: RequestActorContext
  ): Promise<BuyerLogisticsDashboardDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments
         WHERE buyer_tenant_id = $1::UUID AND archived_by_buyer = FALSE
         ORDER BY created_at DESC LIMIT 50`,
        [actor.tenantId]
      );
      const recentShipments: ShipmentSummaryDto[] = [];
      for (const s of shipRes.rows) {
        recentShipments.push(await this.mapShipmentSummary(tx, s, 'BUYER'));
      }

      const recRes = await tx.query<{
        partial_cnt: string | number;
        fulfilled_cnt: string | number;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE fulfilment_status = 'PARTIALLY_DELIVERED') AS partial_cnt,
           COUNT(*) FILTER (WHERE fulfilment_status = 'FULFILLED') AS fulfilled_cnt
         FROM public.marketplace_order_quantity_reconciliations
         WHERE buyer_tenant_id = $1::UUID`,
        [actor.tenantId]
      );

      return {
        expectedDeliveriesCount: recentShipments.filter(
          (s) =>
            !['COMPLETED', 'CANCELLED', 'RETURNED'].includes(s.shipmentStatus)
        ).length,
        upcomingShipmentsCount: recentShipments.filter((s) =>
          ['PLANNED', 'TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'READY_FOR_PICKUP'].includes(
            s.shipmentStatus
          )
        ).length,
        inTransitShipmentsCount: recentShipments.filter((s) =>
          ['PICKED_UP', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'].includes(
            s.shipmentStatus
          )
        ).length,
        awaitingConfirmationCount: recentShipments.filter(
          (s) => s.shipmentStatus === 'DELIVERY_PENDING_CONFIRMATION'
        ).length,
        partialDeliveriesCount: toNum(recRes.rows[0]?.partial_cnt),
        completedOrdersCount: toNum(recRes.rows[0]?.fulfilled_cnt),
        deliveryDisputesCount: recentShipments.filter((s) =>
          ['DISPUTED', 'DELIVERY_FAILED', 'RETURN_INITIATED'].includes(
            s.shipmentStatus
          )
        ).length,
        recentShipments,
      };
    });
  }

  public async getTransporterLogisticsDashboard(
    actor: RequestActorContext
  ): Promise<TransporterLogisticsDashboardDto> {
    const profile = await this.getMyTransporterProfile(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const shipRes = await tx.query<ShipmentRow>(
        `SELECT * FROM public.marketplace_shipments
         WHERE transporter_tenant_id = $1::UUID AND archived_by_transporter = FALSE
         ORDER BY created_at DESC LIMIT 50`,
        [actor.tenantId]
      );
      const recentShipments: ShipmentSummaryDto[] = [];
      for (const s of shipRes.rows) {
        recentShipments.push(await this.mapShipmentSummary(tx, s, 'TRANSPORTER'));
      }

      return {
        profile,
        assignedShipmentsCount: recentShipments.length,
        upcomingPickupsCount: recentShipments.filter((s) =>
          ['TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'READY_FOR_PICKUP'].includes(
            s.shipmentStatus
          )
        ).length,
        activeTripsCount: recentShipments.filter((s) =>
          ['PICKED_UP', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'].includes(
            s.shipmentStatus
          )
        ).length,
        deliveryPendingCount: recentShipments.filter(
          (s) => s.shipmentStatus === 'DELIVERY_PENDING_CONFIRMATION'
        ).length,
        completedShipmentsCount: recentShipments.filter((s) =>
          ['DELIVERED', 'COMPLETED'].includes(s.shipmentStatus)
        ).length,
        failedDeliveriesCount: recentShipments.filter((s) =>
          ['DELIVERY_FAILED', 'DISPUTED', 'RETURN_INITIATED', 'RETURNED'].includes(
            s.shipmentStatus
          )
        ).length,
        recentShipments,
      };
    });
  }

  public async getAdminLogisticsDashboard(
    actor: RequestActorContext
  ): Promise<AdminLogisticsDashboardDto> {
    await this.requireLogisticsAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const [snapRes, trnRes, shipRes, excRes] = await Promise.all([
        tx.query<{ snap: Record<string, unknown> }>(
          `SELECT public.app_gc11_admin_logistics_snapshot() AS snap`
        ),
        tx.query<{ rows: TransporterProfileRow[] }>(
          `SELECT public.app_gc11_admin_list_json('TRANSPORTERS', 'PENDING_VERIFICATION', 50) AS rows`
        ),
        tx.query<{ rows: ShipmentRow[] }>(
          `SELECT public.app_gc11_admin_list_json('SHIPMENTS', 'ALL', 50) AS rows`
        ),
        tx.query<{ rows: QueryResultRow[] }>(
          `SELECT public.app_gc11_admin_list_json('EXCEPTIONS', 'OPEN', 50) AS rows`
        ),
      ]);

      const snap = snapRes.rows[0]?.snap ?? {};
      const pendingTrnRows = Array.isArray(trnRes.rows[0]?.rows)
        ? trnRes.rows[0].rows
        : [];
      const shipRows = Array.isArray(shipRes.rows[0]?.rows)
        ? shipRes.rows[0].rows
        : [];
      const excRows = Array.isArray(excRes.rows[0]?.rows)
        ? excRes.rows[0].rows
        : [];

      const recentShipments: ShipmentSummaryDto[] = [];
      for (const s of shipRows) {
        recentShipments.push(await this.mapShipmentSummary(tx, s, 'ADMIN'));
      }

      return {
        activeShipmentsCount: toNum(snap.activeShipmentsCount as number),
        unassignedShipmentsCount: toNum(snap.unassignedShipmentsCount as number),
        delayedShipmentsCount: toNum(snap.delayedShipmentsCount as number),
        failedDeliveriesCount: toNum(snap.failedDeliveriesCount as number),
        disputedShipmentsCount: toNum(snap.disputedShipmentsCount as number),
        completedShipmentsCount: toNum(snap.completedShipmentsCount as number),
        pendingTransporterVerificationsCount: toNum(
          snap.pendingTransporterVerificationsCount as number
        ),
        verifiedTransportersCount: toNum(snap.verifiedTransportersCount as number),
        openExceptionsCount: toNum(snap.openExceptionsCount as number),
        totalAgreedTransportChargesPaise: toNum(
          snap.totalAgreedTransportChargesPaise as number
        ),
        pendingTransporters: pendingTrnRows.map((p) =>
          this.mapTransporterProfileRow(p, [], false)
        ),
        recentShipments,
        openExceptions: excRows.map((e) => ({
          id: String(e.id),
          exceptionReference: String(e.exception_reference),
          publicDisplayId: String(e.public_display_id),
          shipmentId: String(e.shipment_id),
          orderId: String(e.order_id),
          exceptionType: e.exception_type as DeliveryExceptionType,
          exceptionStatus: e.exception_status as DeliveryExceptionStatus,
          affectedQuantity:
            e.affected_quantity !== null && e.affected_quantity !== undefined
              ? toNum(e.affected_quantity as string | number)
              : null,
          raisedByRole: String(e.raised_by_role),
          raisedByDisplayName: String(e.raised_by_display_name),
          description: String(e.description),
          resolutionNotes: (e.resolution_notes as string | null) ?? null,
          resolvedByDisplayName:
            (e.resolved_by_display_name as string | null) ?? null,
          resolvedAt: toIso(e.resolved_at as string | Date | null),
          createdAt: toIso(e.created_at as string | Date) ?? new Date().toISOString(),
          updatedAt: toIso(e.updated_at as string | Date) ?? new Date().toISOString(),
        })),
      };
    });
  }
}
