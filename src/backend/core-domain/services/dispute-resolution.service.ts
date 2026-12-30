import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import { isPaymentLiveModeEnabled } from '../finance/payment-provider.adapter';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import { throwFarmerDomainError } from '../common/farmer-ux-feedback';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminCloseDisputeDto,
  AdminDecideDisputeDto,
  AdminDisputeSlaSummaryDto,
  AdminEscalateDisputeDto,
  AdminRequestDisputeInfoDto,
  BuyerRespondDisputeRequestDto,
  CreateDisputeRequestDto,
  CreateReturnRequestDto,
  DecideReturnRequestDto,
  DisputeCategory,
  DisputeDetailDto,
  DisputeEventDto,
  DisputeEvidenceDto,
  DisputeMessageDto,
  DisputeResolutionDto,
  DisputeResolutionType,
  DisputeSeverity,
  DisputeStatus,
  DisputeSummaryDto,
  EvaluateOrderCancellationDto,
  FarmerRespondDisputeRequestDto,
  InspectReturnRequestDto,
  OrderCancellationEligibilityDto,
  PerishabilityTier,
  ReturnEventDto,
  ReturnRequestDto,
  ReturnRequestStatus,
  ReturnScope,
  ScheduleReturnPickupRequestDto,
  TransporterReturnPickupDto,
  UpdateReturnLogisticsRequestDto,
  UploadDisputeEvidenceRequestDto,
} from '../dto/dispute-returns.dto';
import { FinancialManagementService } from './financial-management.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_DISPUTE_CATEGORIES = new Set<DisputeCategory>([
  'QUALITY_MISMATCH',
  'DAMAGED_OR_SPOILED_PRODUCE',
  'QUANTITY_SHORTAGE',
  'WRONG_ITEM_OR_VARIETY',
  'LATE_OR_NON_DELIVERY',
  'PACKAGING_DAMAGE',
  'PAYMENT_OR_BILLING_ISSUE',
  'CANCELLATION_DISPUTE',
  'UNAUTHORIZED_OR_FRAUDULENT_ACTIVITY',
  'OTHER',
]);

const ALLOWED_EVIDENCE_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'application/pdf',
]);

const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024; // 10 MB

const VALID_DISPUTE_TRANSITIONS: Record<DisputeStatus, readonly DisputeStatus[]> = {
  OPEN: [
    'AWAITING_FARMER_RESPONSE',
    'UNDER_REVIEW',
    'RESOLUTION_PROPOSED',
    'ESCALATED',
    'RESOLVED',
    'REJECTED',
  ],
  AWAITING_FARMER_RESPONSE: [
    'AWAITING_BUYER_RESPONSE',
    'UNDER_REVIEW',
    'RESOLUTION_PROPOSED',
    'ESCALATED',
    'RESOLVED',
    'REJECTED',
  ],
  AWAITING_BUYER_RESPONSE: [
    'AWAITING_FARMER_RESPONSE',
    'UNDER_REVIEW',
    'RESOLUTION_PROPOSED',
    'ESCALATED',
    'RESOLVED',
    'REJECTED',
  ],
  UNDER_REVIEW: [
    'AWAITING_FARMER_RESPONSE',
    'AWAITING_BUYER_RESPONSE',
    'RESOLUTION_PROPOSED',
    'ESCALATED',
    'RESOLVED',
    'REJECTED',
  ],
  RESOLUTION_PROPOSED: [
    'AWAITING_BUYER_RESPONSE',
    'AWAITING_FARMER_RESPONSE',
    'UNDER_REVIEW',
    'ESCALATED',
    'RESOLVED',
    'REJECTED',
  ],
  ESCALATED: [
    'UNDER_REVIEW',
    'AWAITING_BUYER_RESPONSE',
    'AWAITING_FARMER_RESPONSE',
    'RESOLUTION_PROPOSED',
    'RESOLVED',
    'REJECTED',
  ],
  RESOLVED: ['CLOSED'],
  REJECTED: ['ESCALATED', 'CLOSED'],
  CLOSED: [],
};

const NON_PERISHABLE_KEYWORDS = [
  'wheat',
  'rice',
  'paddy',
  'grain',
  'dal',
  'pulse',
  'tur',
  'toor',
  'moong',
  'chana',
  'soybean',
  'soya',
  'cotton',
  'turmeric',
  'haldi',
  'cumin',
  'jeera',
  'coriander seed',
  'spice',
  'jaggery',
  'gur',
  'millet',
  'bajra',
  'jowar',
  'maize',
  'corn',
  'mustard',
  'groundnut',
  'peanut',
  'dry',
  'seed',
];

const SEMI_PERISHABLE_KEYWORDS = [
  'onion',
  'potato',
  'garlic',
  'ginger',
  'sweet potato',
  'pumpkin',
  'coconut',
  'yam',
];

interface VerifiedActorInfo {
  readonly userId: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly membershipRole: string;
  readonly isPlatformAdmin: boolean;
}

interface PendingNotification {
  readonly recipientTenantId: string;
  readonly recipientUserId: string;
  readonly recipientRole: 'BUYER' | 'FARMER' | 'TRANSPORTER';
  readonly notificationType: InAppNotificationType;
  readonly entityType: string;
  readonly entityId: string;
  readonly localizedTitle: { en: string; hi: string; mr: string };
  readonly localizedBody: { en: string; hi: string; mr: string };
  readonly dedupKey: string;
}

@Injectable()
export class DisputeResolutionService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService,
    @Inject(FinancialManagementService)
    private readonly financialService: FinancialManagementService
  ) {}

  private assertUuid(value: string | undefined | null, label: string): string {
    const trimmed = (value ?? '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID',
        title: 'Invalid Identifier',
        farmerFriendlyDetail: `Valid ${label} UUID is required.`,
      });
    }
    return trimmed;
  }

  private toInt(value: unknown, fallback = 0): number {
    if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number.parseInt(value, 10);
      if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
  }

  private toNum(value: unknown, fallback = 0): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
  }

  private toIso(value: unknown): string {
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string' && value.trim().length > 0) {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? value : d.toISOString();
    }
    return new Date().toISOString();
  }

  private toIsoOrNull(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    return this.toIso(value);
  }

  private formatInr(paise: number): string {
    const rupees = paise / 100;
    return `₹${rupees.toLocaleString('en-IN', {
      minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }

  private parseAdminPhones(): Set<string> {
    const combined = [
      process.env.DISPUTE_ADMIN_PHONES ?? '',
      process.env.SUBSCRIPTION_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_FINANCE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_ADMIN_PHONES ?? '',
    ]
      .join(',')
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    return new Set(combined);
  }

  private async verifyActorInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<VerifiedActorInfo> {
    const res = await tx.query<{
      user_id: string;
      display_name: string;
      phone_e164: string;
      primary_role: string;
      account_lifecycle_status: string;
      membership_role: string | null;
      membership_status: string | null;
    }>(
      `SELECT
         ua.id AS user_id,
         ua.display_name,
         ua.phone_e164,
         ua.primary_role,
         ua.account_lifecycle_status,
         tm.membership_role,
         tm.status AS membership_status
       FROM public.user_accounts ua
       LEFT JOIN public.tenant_memberships tm
         ON tm.tenant_id = ua.tenant_id AND tm.user_id = ua.id
       WHERE ua.tenant_id = $1::UUID
         AND ua.id = $2::UUID
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (!row || row.account_lifecycle_status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_REQUIRED',
        title: 'Access Denied',
        farmerFriendlyDetail:
          'Active workspace membership is required for dispute and return operations.',
      });
    }
    if (row.membership_status && row.membership_status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_REQUIRED',
        title: 'Access Denied',
        farmerFriendlyDetail: 'Your workspace membership is not active.',
      });
    }
    const effectiveRole = row.membership_role ?? row.primary_role;
    const adminPhones = this.parseAdminPhones();
    return {
      userId: row.user_id,
      displayName: row.display_name,
      phoneE164: row.phone_e164,
      membershipRole: effectiveRole,
      isPlatformAdmin:
        row.primary_role === 'PLATFORM_ADMIN' || adminPhones.has(row.phone_e164),
    };
  }

  private async requirePlatformAdmin(
    actor: RequestActorContext
  ): Promise<VerifiedActorInfo> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActorInTx(tx, actor);
      if (!info.isPlatformAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_PLATFORM_ADMIN_REQUIRED',
          title: 'Platform Administrator Access Required',
          farmerFriendlyDetail:
            'Only authorised KrishiSetu Platform Administrators can access dispute moderation queues and issue administrative decisions.',
        });
      }
      return info;
    });
  }

  private assertNotReadOnlyWorker(info: VerifiedActorInfo, actionLabel: string): void {
    if (info.membershipRole === 'WORKER' || info.membershipRole === 'VIEWER') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_WORKER_FINANCIAL_DISPUTE_FORBIDDEN',
        title: 'Owner or Manager Permission Required',
        farmerFriendlyDetail: `Workspace role ${info.membershipRole} is not permitted to ${actionLabel}. Please ask the farm owner or manager.`,
      });
    }
  }

  private assertValidDisputeTransition(
    fromStatus: DisputeStatus,
    toStatus: DisputeStatus
  ): void {
    if (fromStatus === toStatus) return;
    const allowed = VALID_DISPUTE_TRANSITIONS[fromStatus] ?? [];
    if (!allowed.includes(toStatus)) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_INVALID_DISPUTE_STATUS_TRANSITION',
        title: 'Invalid Dispute Status Transition',
        farmerFriendlyDetail: `Cannot move dispute from ${fromStatus} to ${toStatus}.`,
      });
    }
  }

  private classifyProducePerishability(cropName: string): {
    readonly isPerishableProduce: boolean;
    readonly perishabilityTier: PerishabilityTier;
    readonly autoApprovalBlocked: boolean;
    readonly policyNote: string;
  } {
    const normalized = cropName.trim().toLowerCase();
    if (NON_PERISHABLE_KEYWORDS.some((kw) => normalized.includes(kw))) {
      return {
        isPerishableProduce: false,
        perishabilityTier: 'NON_PERISHABLE_DRY',
        autoApprovalBlocked: false,
        policyNote:
          'Dry/non-perishable agricultural commodity. Eligible for controlled return review with farmer or admin confirmation.',
      };
    }
    if (SEMI_PERISHABLE_KEYWORDS.some((kw) => normalized.includes(kw))) {
      return {
        isPerishableProduce: true,
        perishabilityTier: 'SEMI_PERISHABLE',
        autoApprovalBlocked: true,
        policyNote:
          'Semi-perishable produce: automatic return approval is disabled. Requires visual evidence and explicit farmer or administrator approval before return pickup.',
      };
    }
    return {
      isPerishableProduce: true,
      perishabilityTier: 'PERISHABLE_FRESH',
      autoApprovalBlocked: true,
      policyNote:
        'Perishable fresh agricultural produce: automatic return approval is strictly disabled. Requires prompt photo/video evidence and explicit farmer or administrator approval (or partial/full refund without unsafe return transit).',
    };
  }

  private async emitNotifications(list: readonly PendingNotification[]): Promise<void> {
    for (const n of list) {
      try {
        await this.db.withTenantTransaction(n.recipientTenantId, async (tx) => {
          await tx.query(
            `SELECT public.app_gc17_insert_idempotent_notification(
               $1::UUID, $2::UUID, $3::UUID, $4, $5, $6, $7::UUID,
               $8, $9, $10::JSONB, $11::JSONB, $12, $13
             )`,
            [
              generateUuidV7(),
              n.recipientTenantId,
              n.recipientUserId,
              n.recipientRole,
              n.notificationType,
              n.entityType,
              n.entityId,
              `gc18.${n.notificationType.toLowerCase()}.title`,
              `gc18.${n.notificationType.toLowerCase()}.body`,
              JSON.stringify(n.localizedTitle),
              JSON.stringify(n.localizedBody),
              n.localizedBody.en.slice(0, 250),
              n.dedupKey.slice(0, 155),
            ]
          );
        });
      } catch {
        // Non-fatal notification failure must never rollback committed business state
      }
    }
  }

  private async recordDisputeEventInTx(
    tx: TenantTransactionClient,
    params: {
      readonly disputeId: string;
      readonly orderId: string;
      readonly buyerTenantId: string;
      readonly farmerTenantId: string;
      readonly fromStatus: string | null;
      readonly toStatus: string;
      readonly eventType: string;
      readonly actorRole: 'BUYER' | 'FARMER' | 'TRANSPORTER' | 'ADMIN' | 'SYSTEM';
      readonly actorUserId: string | null;
      readonly actorDisplayName: string;
      readonly reasonText?: string | null;
      readonly metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    await tx.query(
      `INSERT INTO public.marketplace_dispute_events (
         id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
         from_status, to_status, event_type, actor_role, actor_user_id,
         actor_display_name, reason_text, metadata_json
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
         $6, $7, $8, $9, $10::UUID,
         $11, $12, $13::JSONB
       )`,
      [
        generateUuidV7(),
        params.disputeId,
        params.orderId,
        params.buyerTenantId,
        params.farmerTenantId,
        params.fromStatus,
        params.toStatus,
        params.eventType,
        params.actorRole,
        params.actorUserId,
        params.actorDisplayName,
        params.reasonText ?? null,
        JSON.stringify(params.metadata ?? {}),
      ]
    );
  }

  private async recordReturnEventInTx(
    tx: TenantTransactionClient,
    params: {
      readonly returnRequestId: string;
      readonly orderId: string;
      readonly buyerTenantId: string;
      readonly farmerTenantId: string;
      readonly transporterTenantId: string | null;
      readonly fromStatus: string | null;
      readonly toStatus: string;
      readonly eventType: string;
      readonly actorRole: 'BUYER' | 'FARMER' | 'TRANSPORTER' | 'ADMIN' | 'SYSTEM';
      readonly actorUserId: string | null;
      readonly actorDisplayName: string;
      readonly locationLabel?: string | null;
      readonly reasonText?: string | null;
      readonly metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    await tx.query(
      `INSERT INTO public.marketplace_return_events (
         id, return_request_id, order_id, buyer_tenant_id, farmer_tenant_id,
         transporter_tenant_id, from_status, to_status, event_type, actor_role,
         actor_user_id, actor_display_name, location_label, reason_text, metadata_json
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
         $6::UUID, $7, $8, $9, $10,
         $11::UUID, $12, $13, $14, $15::JSONB
       )`,
      [
        generateUuidV7(),
        params.returnRequestId,
        params.orderId,
        params.buyerTenantId,
        params.farmerTenantId,
        params.transporterTenantId,
        params.fromStatus,
        params.toStatus,
        params.eventType,
        params.actorRole,
        params.actorUserId,
        params.actorDisplayName,
        params.locationLabel ?? null,
        params.reasonText ?? null,
        JSON.stringify(params.metadata ?? {}),
      ]
    );
  }

  private mapDisputeSummary(row: Record<string, unknown>): DisputeSummaryDto {
    const status = String(row.dispute_status) as DisputeStatus;
    const slaIso = this.toIso(row.resolution_sla_due_at);
    const activeStatuses = new Set<DisputeStatus>([
      'OPEN',
      'AWAITING_FARMER_RESPONSE',
      'AWAITING_BUYER_RESPONSE',
      'UNDER_REVIEW',
      'RESOLUTION_PROPOSED',
      'ESCALATED',
    ]);
    const slaBreached =
      activeStatuses.has(status) && new Date(slaIso).getTime() < Date.now();
    return {
      id: String(row.id),
      disputeCode: String(row.dispute_code),
      publicDisplayId: String(row.public_display_id),
      orderId: String(row.order_id),
      orderReference: String(row.order_reference),
      orderItemId: row.order_item_id ? String(row.order_item_id) : null,
      produceLotId: row.produce_lot_id ? String(row.produce_lot_id) : null,
      listingId: row.listing_id ? String(row.listing_id) : null,
      shipmentId: row.shipment_id ? String(row.shipment_id) : null,
      buyerTenantId: String(row.buyer_tenant_id),
      buyerDisplayName: String(row.buyer_display_name),
      farmerTenantId: String(row.farmer_tenant_id),
      farmerDisplayName: String(row.farmer_display_name),
      cropName: String(row.crop_name_snapshot),
      disputeCategory: String(row.dispute_category) as DisputeCategory,
      severity: String(row.severity) as DisputeSeverity,
      disputeStatus: status,
      title: String(row.title),
      description: String(row.description ?? ''),
      affectedQuantity:
        row.affected_quantity !== null && row.affected_quantity !== undefined
          ? this.toNum(row.affected_quantity)
          : null,
      affectedUnit: row.affected_unit ? String(row.affected_unit) : null,
      requestedResolutionType: String(row.requested_resolution_type),
      requestedRefundPaise: this.toInt(row.requested_refund_paise, 0),
      approvedRefundPaise:
        row.approved_refund_paise !== null && row.approved_refund_paise !== undefined
          ? this.toInt(row.approved_refund_paise, 0)
          : null,
      linkedRefundRequestId: row.linked_refund_request_id
        ? String(row.linked_refund_request_id)
        : null,
      currencyCode: 'INR',
      farmerResponseDueAt: this.toIso(row.farmer_response_due_at),
      buyerResponseDueAt: this.toIsoOrNull(row.buyer_response_due_at),
      resolutionSlaDueAt: slaIso,
      slaBreached,
      escalatedAt: this.toIsoOrNull(row.escalated_at),
      escalationReason:
        typeof row.escalation_reason === 'string' ? row.escalation_reason : null,
      resolvedAt: this.toIsoOrNull(row.resolved_at),
      closedAt: this.toIsoOrNull(row.closed_at),
      resolutionSummary:
        typeof row.resolution_summary === 'string' ? row.resolution_summary : null,
      decidedByRole:
        typeof row.decided_by_role === 'string' ? row.decided_by_role : null,
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private mapReturnRow(
    row: Record<string, unknown>,
    events?: readonly ReturnEventDto[]
  ): ReturnRequestDto {
    return {
      id: String(row.id),
      returnCode: String(row.return_code),
      publicDisplayId: String(row.public_display_id),
      disputeId: row.dispute_id ? String(row.dispute_id) : null,
      orderId: String(row.order_id),
      orderReference: String(row.order_reference),
      outboundShipmentId: row.outbound_shipment_id
        ? String(row.outbound_shipment_id)
        : null,
      buyerTenantId: String(row.buyer_tenant_id),
      farmerTenantId: String(row.farmer_tenant_id),
      transporterTenantId: row.transporter_tenant_id
        ? String(row.transporter_tenant_id)
        : null,
      transporterProfileId: row.transporter_profile_id
        ? String(row.transporter_profile_id)
        : null,
      vehicleId: row.vehicle_id ? String(row.vehicle_id) : null,
      returnScope: String(row.return_scope) as ReturnScope,
      cropName: String(row.crop_name_snapshot),
      returnedQuantity: this.toNum(row.returned_quantity, 0),
      unit: String(row.unit),
      isPerishableProduce: Boolean(row.is_perishable_produce),
      perishabilityTier: String(row.perishability_tier) as PerishabilityTier,
      autoApprovalBlocked: Boolean(row.auto_approval_blocked),
      perishabilityPolicyNote: String(row.perishability_policy_note),
      returnStatus: String(row.return_status) as ReturnRequestStatus,
      reasonText: String(row.reason_text),
      decisionReason:
        typeof row.decision_reason === 'string' ? row.decision_reason : null,
      decidedByRole:
        typeof row.decided_by_role === 'string' ? row.decided_by_role : null,
      decidedAt: this.toIsoOrNull(row.decided_at),
      pickupAddressLabel: String(row.pickup_address_label),
      returnDestinationLabel: String(row.return_destination_label),
      scheduledPickupAt: this.toIsoOrNull(row.scheduled_pickup_at),
      pickedUpAt: this.toIsoOrNull(row.picked_up_at),
      returnDeliveredAt: this.toIsoOrNull(row.return_delivered_at),
      returnPodReference:
        typeof row.return_pod_reference === 'string'
          ? row.return_pod_reference
          : null,
      returnPodEvidenceId: row.return_pod_evidence_id
        ? String(row.return_pod_evidence_id)
        : null,
      lastTransitLocation:
        typeof row.last_transit_location === 'string'
          ? row.last_transit_location
          : null,
      lastTransitRemarks:
        typeof row.last_transit_remarks === 'string'
          ? row.last_transit_remarks
          : null,
      inspectionStatus: String(row.inspection_status) as ReturnRequestDto['inspectionStatus'],
      dispositionAction: row.disposition_action
        ? (String(row.disposition_action) as ReturnRequestDto['dispositionAction'])
        : null,
      inspectionNotes:
        typeof row.inspection_notes === 'string' ? row.inspection_notes : null,
      inspectedAt: this.toIsoOrNull(row.inspected_at),
      requestedRefundPaise: this.toInt(row.requested_refund_paise, 0),
      linkedRefundRequestId: row.linked_refund_request_id
        ? String(row.linked_refund_request_id)
        : null,
      events,
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private async hydrateDisputeDetailInTx(
    tx: TenantTransactionClient,
    disputeRow: Record<string, unknown>,
    idempotentReplay = false
  ): Promise<DisputeDetailDto> {
    const disputeId = String(disputeRow.id);
    const orderId = String(disputeRow.order_id);

    const [msgRes, evdRes, resRes, retRes, evtRes, ordRes] = await Promise.all([
      tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_dispute_messages
         WHERE dispute_id = $1::UUID ORDER BY created_at ASC`,
        [disputeId]
      ),
      tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_dispute_evidence
         WHERE dispute_id = $1::UUID ORDER BY created_at ASC`,
        [disputeId]
      ),
      tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_dispute_resolutions
         WHERE dispute_id = $1::UUID ORDER BY created_at DESC`,
        [disputeId]
      ),
      tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests
         WHERE dispute_id = $1::UUID OR order_id = $2::UUID
         ORDER BY created_at DESC`,
        [disputeId, orderId]
      ),
      tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_dispute_events
         WHERE dispute_id = $1::UUID ORDER BY created_at ASC`,
        [disputeId]
      ),
      tx.query<Record<string, unknown>>(
        `SELECT total_order_paise, total_order_value_inr, paid_amount_paise, refunded_amount_paise
         FROM public.marketplace_orders WHERE id = $1::UUID LIMIT 1`,
        [orderId]
      ),
    ]);

    const ord = ordRes.rows[0] ?? {};
    const rawOrderPaise = this.toInt(ord.total_order_paise, 0);
    const totalOrderPaise =
      rawOrderPaise > 0
        ? rawOrderPaise
        : Math.round(this.toNum(ord.total_order_value_inr, 0) * 100);
    const confirmedPaidPaise = this.toInt(ord.paid_amount_paise, 0);
    const totalRefundedPaise = this.toInt(ord.refunded_amount_paise, 0);

    let linkedRefundStatus: string | null = null;
    let linkedRefundReference: string | null = null;
    if (disputeRow.linked_refund_request_id) {
      const rr = await tx.query<{
        refund_status: string;
        refund_reference: string;
      }>(
        `SELECT refund_status, refund_reference
         FROM public.marketplace_refund_requests
         WHERE id = $1::UUID LIMIT 1`,
        [disputeRow.linked_refund_request_id]
      );
      if (rr.rows[0]) {
        linkedRefundStatus = rr.rows[0].refund_status;
        linkedRefundReference = rr.rows[0].refund_reference;
      }
    }

    return {
      dispute: this.mapDisputeSummary(disputeRow),
      messages: msgRes.rows.map((m): DisputeMessageDto => ({
        id: String(m.id),
        disputeId: String(m.dispute_id),
        senderRole: String(m.sender_role) as DisputeMessageDto['senderRole'],
        senderUserId: String(m.sender_user_id),
        senderDisplayName: String(m.sender_display_name),
        responseAction: String(m.response_action),
        messageText: String(m.message_text),
        metadata: (m.metadata_json as Record<string, unknown>) ?? {},
        createdAt: this.toIso(m.created_at),
      })),
      evidence: evdRes.rows.map((e): DisputeEvidenceDto => ({
        id: String(e.id),
        disputeId: String(e.dispute_id),
        returnRequestId: e.return_request_id ? String(e.return_request_id) : null,
        originalFileName: String(e.original_file_name),
        mimeType: String(e.mime_type),
        fileSizeBytes: this.toInt(e.file_size_bytes, 0),
        sha256Checksum: String(e.sha256_checksum),
        evidencePurpose: String(e.evidence_purpose),
        caption: typeof e.caption === 'string' ? e.caption : null,
        uploadedByRole: String(e.uploaded_by_role) as DisputeEvidenceDto['uploadedByRole'],
        uploadedByUserId: String(e.uploaded_by_user_id),
        uploadedByDisplayName: String(e.uploaded_by_display_name),
        downloadPath: `/api/v1/disputes/${disputeId}/evidence/${String(e.id)}/download`,
        createdAt: this.toIso(e.created_at),
      })),
      resolutions: resRes.rows.map((r): DisputeResolutionDto => ({
        id: String(r.id),
        disputeId: String(r.dispute_id),
        proposedByRole: String(r.proposed_by_role) as DisputeResolutionDto['proposedByRole'],
        proposedByUserId: String(r.proposed_by_user_id),
        proposedByDisplayName: String(r.proposed_by_display_name),
        resolutionType: String(r.resolution_type) as DisputeResolutionType,
        proposedRefundPaise: this.toInt(r.proposed_refund_paise, 0),
        currencyCode: 'INR',
        requiresReturn: Boolean(r.requires_return),
        resolutionTerms: String(r.resolution_terms),
        proposalStatus: String(r.proposal_status),
        decidedByRole:
          typeof r.decided_by_role === 'string' ? r.decided_by_role : null,
        decisionNotes:
          typeof r.decision_notes === 'string' ? r.decision_notes : null,
        linkedRefundRequestId: r.linked_refund_request_id
          ? String(r.linked_refund_request_id)
          : null,
        decidedAt: this.toIsoOrNull(r.decided_at),
        executedAt: this.toIsoOrNull(r.executed_at),
        createdAt: this.toIso(r.created_at),
      })),
      returns: retRes.rows.map((ret) => this.mapReturnRow(ret)),
      events: evtRes.rows.map((ev): DisputeEventDto => ({
        id: String(ev.id),
        disputeId: String(ev.dispute_id),
        fromStatus: typeof ev.from_status === 'string' ? ev.from_status : null,
        toStatus: String(ev.to_status),
        eventType: String(ev.event_type),
        actorRole: String(ev.actor_role),
        actorUserId: ev.actor_user_id ? String(ev.actor_user_id) : null,
        actorDisplayName: String(ev.actor_display_name),
        reasonText: typeof ev.reason_text === 'string' ? ev.reason_text : null,
        metadata: (ev.metadata_json as Record<string, unknown>) ?? {},
        createdAt: this.toIso(ev.created_at),
      })),
      refundSummary: {
        totalOrderPaise,
        confirmedPaidPaise,
        totalRefundedPaise,
        remainingRefundablePaise: Math.max(0, confirmedPaidPaise - totalRefundedPaise),
        sandboxModeEnforced: !isPaymentLiveModeEnabled(process.env),
        linkedRefundStatus,
        linkedRefundReference,
      },
      idempotentReplay,
    };
  }

  // ==========================================================================
  // 1. BUYER DISPUTE INITIATION & LISTING (NEVER BLOCKED BY GC-17 DOWNGRADE)
  // ==========================================================================

  public async createDispute(
    actor: RequestActorContext,
    dto: CreateDisputeRequestDto
  ): Promise<DisputeDetailDto> {
    const orderId = this.assertUuid(dto.orderId, 'orderId');
    if (!ALLOWED_DISPUTE_CATEGORIES.has(dto.disputeCategory)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DISPUTE_CATEGORY',
        title: 'Invalid Dispute Reason',
        farmerFriendlyDetail: `Unsupported dispute category: ${String(dto.disputeCategory)}.`,
      });
    }
    const title = (dto.title ?? '').trim();
    const description = (dto.description ?? '').trim();
    if (title.length < 4 || description.length < 8) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_DISPUTE_DESCRIPTION_REQUIRED',
        title: 'Dispute Details Required',
        farmerFriendlyDetail:
          'Please provide a clear title (min 4 characters) and description (min 8 characters) explaining the issue.',
      });
    }

    const requestedRefundPaise =
      dto.requestedRefundPaise !== undefined && dto.requestedRefundPaise !== null
        ? Math.trunc(dto.requestedRefundPaise)
        : 0;
    if (!Number.isInteger(requestedRefundPaise) || requestedRefundPaise < 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_REQUESTED_REFUND',
        title: 'Invalid Requested Amount',
        farmerFriendlyDetail:
          'Requested refund amount must be a non-negative integer amount in paise.',
      });
    }

    const severity: DisputeSeverity =
      dto.severity && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(dto.severity)
        ? dto.severity
        : dto.disputeCategory === 'UNAUTHORIZED_OR_FRAUDULENT_ACTIVITY'
          ? 'CRITICAL'
          : dto.disputeCategory === 'DAMAGED_OR_SPOILED_PRODUCE' ||
              dto.disputeCategory === 'LATE_OR_NON_DELIVERY'
            ? 'HIGH'
            : 'MEDIUM';

    const idemKey =
      dto.idempotencyKey && dto.idempotencyKey.trim().length > 0
        ? dto.idempotencyKey.trim().slice(0, 120)
        : `dsp-${orderId}-${dto.disputeCategory}-${createHash('sha256')
            .update(`${title}|${description}`)
            .digest('hex')
            .slice(0, 16)}`;

    const notifications: PendingNotification[] = [];

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorInTx(tx, actor);
      this.assertNotReadOnlyWorker(actorInfo, 'raise a marketplace dispute');

      // Idempotent replay check
      const existing = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes
         WHERE buyer_tenant_id = $1::UUID
           AND order_id = $2::UUID
           AND idempotency_key = $3
         LIMIT 1`,
        [actor.tenantId, orderId, idemKey]
      );
      if (existing.rows[0]) {
        return this.hydrateDisputeDetailInTx(tx, existing.rows[0], true);
      }

      const ordRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
        [orderId]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail:
            'The specified marketplace order was not found or is not accessible in your workspace.',
        });
      }

      if (String(order.buyer_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_BUYER_ORDER_OWNERSHIP_REQUIRED',
          title: 'Only the Order Buyer Can Raise This Dispute',
          farmerFriendlyDetail:
            'Only the authenticated buyer workspace that placed this order may initiate a buyer dispute.',
        });
      }

      const rawOrderPaise = this.toInt(order.total_order_paise, 0);
      const totalOrderPaise =
        rawOrderPaise > 0
          ? rawOrderPaise
          : Math.round(this.toNum(order.total_order_value_inr, 0) * 100);
      if (requestedRefundPaise > totalOrderPaise) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_REQUESTED_REFUND_EXCEEDS_ORDER_VALUE',
          title: 'Requested Amount Exceeds Order Value',
          farmerFriendlyDetail: `Requested refund (${this.formatInr(requestedRefundPaise)}) cannot exceed the order value (${this.formatInr(totalOrderPaise)}).`,
        });
      }

      const orderQty = this.toNum(order.quantity, 0);
      if (
        dto.affectedQuantity !== undefined &&
        dto.affectedQuantity !== null &&
        (dto.affectedQuantity <= 0 || dto.affectedQuantity > orderQty)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_AFFECTED_QUANTITY',
          title: 'Invalid Affected Quantity',
          farmerFriendlyDetail: `Affected quantity must be greater than 0 and at most ${orderQty} ${String(order.unit)}.`,
        });
      }

      // Resolve optional linked shipment
      let shipmentId: string | null = dto.shipmentId
        ? this.assertUuid(dto.shipmentId, 'shipmentId')
        : null;
      if (!shipmentId) {
        const shipRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.marketplace_shipments
           WHERE order_id = $1::UUID ORDER BY created_at DESC LIMIT 1`,
          [orderId]
        );
        shipmentId = shipRes.rows[0]?.id ?? null;
      }

      // Resolve optional order item
      let orderItemId: string | null = dto.orderItemId
        ? this.assertUuid(dto.orderItemId, 'orderItemId')
        : null;
      if (!orderItemId) {
        const itemRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.marketplace_order_line_items
           WHERE order_id = $1::UUID ORDER BY line_number ASC LIMIT 1`,
          [orderId]
        );
        orderItemId = itemRes.rows[0]?.id ?? null;
      }

      const farmerResponseSlaHours = Math.max(
        12,
        this.toInt(process.env.DISPUTE_FARMER_RESPONSE_SLA_HOURS, 48)
      );
      const resolutionSlaHours = Math.max(
        24,
        this.toInt(process.env.DISPUTE_RESOLUTION_SLA_HOURS, 120)
      );

      const disputeId = generateUuidV7();
      const suffix = disputeId.replace(/-/g, '').slice(-6).toUpperCase();
      const disputeCode = `DSP-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'DSP', disputeId);

      const nowMs = Date.now();
      const farmerDueIso = new Date(
        nowMs + farmerResponseSlaHours * 3600 * 1000
      ).toISOString();
      const resolutionDueIso = new Date(
        nowMs + resolutionSlaHours * 3600 * 1000
      ).toISOString();

      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.marketplace_disputes (
           id, dispute_code, public_display_id, idempotency_key,
           order_id, order_reference, order_item_id, produce_lot_id, listing_id, shipment_id,
           buyer_tenant_id, buyer_user_id, buyer_display_name,
           farmer_tenant_id, farmer_user_id, farmer_display_name,
           crop_name_snapshot, dispute_category, severity, dispute_status,
           title, description, affected_quantity, affected_unit,
           requested_resolution_type, requested_refund_paise, currency_code,
           farmer_response_due_at, resolution_sla_due_at
         ) VALUES (
           $1::UUID, $2, $3, $4,
           $5::UUID, $6, $7::UUID, $8::UUID, $9::UUID, $10::UUID,
           $11::UUID, $12::UUID, $13,
           $14::UUID, $15::UUID, $16,
           $17, $18, $19, 'AWAITING_FARMER_RESPONSE',
           $20, $21, $22, $23,
           $24, $25, 'INR',
           $26::TIMESTAMPTZ, $27::TIMESTAMPTZ
         ) RETURNING *`,
        [
          disputeId,
          disputeCode,
          publicDisplayId,
          idemKey,
          orderId,
          String(order.order_reference),
          orderItemId,
          dto.produceLotId ?? order.produce_lot_id ?? null,
          dto.listingId ?? order.listing_id ?? null,
          shipmentId,
          String(order.buyer_tenant_id),
          actor.userId,
          actorInfo.displayName,
          String(order.farmer_tenant_id),
          String(order.farmer_user_id),
          String(order.farmer_display_name),
          String(order.crop_name),
          dto.disputeCategory,
          severity,
          title.slice(0, 180),
          description.slice(0, 4000),
          dto.affectedQuantity ?? null,
          dto.affectedUnit ?? String(order.unit),
          dto.requestedResolutionType ?? 'PARTIAL_REFUND',
          requestedRefundPaise,
          farmerDueIso,
          resolutionDueIso,
        ]
      );
      const disputeRow = ins.rows[0];

      // Initial message in thread
      await tx.query(
        `INSERT INTO public.marketplace_dispute_messages (
           id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
           sender_role, sender_user_id, sender_display_name, response_action,
           message_text, metadata_json
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           'BUYER', $6::UUID, $7, 'OPENED',
           $8, $9::JSONB
         )`,
        [
          generateUuidV7(),
          disputeId,
          orderId,
          String(order.buyer_tenant_id),
          String(order.farmer_tenant_id),
          actor.userId,
          actorInfo.displayName,
          description.slice(0, 4000),
          JSON.stringify({
            disputeCategory: dto.disputeCategory,
            requestedResolutionType: dto.requestedResolutionType ?? 'PARTIAL_REFUND',
            requestedRefundPaise,
          }),
        ]
      );

      // Immutable event ledger: OPEN -> AWAITING_FARMER_RESPONSE
      await this.recordDisputeEventInTx(tx, {
        disputeId,
        orderId,
        buyerTenantId: String(order.buyer_tenant_id),
        farmerTenantId: String(order.farmer_tenant_id),
        fromStatus: null,
        toStatus: 'OPEN',
        eventType: 'DISPUTE_SUBMITTED',
        actorRole: 'BUYER',
        actorUserId: actor.userId,
        actorDisplayName: actorInfo.displayName,
        reasonText: title,
        metadata: { category: dto.disputeCategory, severity, requestedRefundPaise },
      });
      await this.recordDisputeEventInTx(tx, {
        disputeId,
        orderId,
        buyerTenantId: String(order.buyer_tenant_id),
        farmerTenantId: String(order.farmer_tenant_id),
        fromStatus: 'OPEN',
        toStatus: 'AWAITING_FARMER_RESPONSE',
        eventType: 'FARMER_RESPONSE_REQUESTED',
        actorRole: 'SYSTEM',
        actorUserId: null,
        actorDisplayName: 'KrishiSetu Dispute Engine',
        reasonText: `Farmer response due by ${farmerDueIso}`,
      });

      // Mark order financial_status as DISPUTED (preserving order history & original payment rows)
      await tx.query(
        `UPDATE public.marketplace_orders
         SET financial_status = 'DISPUTED',
             disputed_at = COALESCE(disputed_at, clock_timestamp()),
             updated_at = clock_timestamp()
         WHERE id = $1::UUID`,
        [orderId]
      );

      notifications.push(
        {
          recipientTenantId: String(order.buyer_tenant_id),
          recipientUserId: actor.userId,
          recipientRole: 'BUYER',
          notificationType: 'DISPUTE_SUBMITTED',
          entityType: 'MARKETPLACE_DISPUTE',
          entityId: disputeId,
          localizedTitle: {
            en: `Dispute Submitted (${disputeCode})`,
            hi: `विवाद दर्ज किया गया (${disputeCode})`,
            mr: `तक्रार नोंदवली गेली (${disputeCode})`,
          },
          localizedBody: {
            en: `Your dispute on order ${String(order.order_reference)} has been logged and sent to the farmer for response.`,
            hi: `ऑर्डर ${String(order.order_reference)} पर आपका विवाद दर्ज कर किसान को प्रतिक्रिया के लिए भेज दिया गया है।`,
            mr: `ऑर्डर ${String(order.order_reference)} वरील तुमची तक्रार नोंदवून शेतकऱ्याला उत्तरासाठी पाठवली आहे.`,
          },
          dedupKey: `gc18_disp_sub_${disputeId}`,
        },
        {
          recipientTenantId: String(order.farmer_tenant_id),
          recipientUserId: String(order.farmer_user_id),
          recipientRole: 'FARMER',
          notificationType: 'DISPUTE_FARMER_RESPONSE_REQUIRED',
          entityType: 'MARKETPLACE_DISPUTE',
          entityId: disputeId,
          localizedTitle: {
            en: `Farmer Response Needed (${disputeCode})`,
            hi: `किसान प्रतिक्रिया आवश्यक (${disputeCode})`,
            mr: `शेतकरी उत्तर आवश्यक (${disputeCode})`,
          },
          localizedBody: {
            en: `Buyer raised a dispute (${dto.disputeCategory}) on order ${String(order.order_reference)}. Please respond or propose a resolution.`,
            hi: `खरीदार ने ऑर्डर ${String(order.order_reference)} पर विवाद दर्ज किया है। कृपया उत्तर दें या समाधान प्रस्तावित करें।`,
            mr: `खरेदीदाराने ऑर्डर ${String(order.order_reference)} वर तक्रार नोंदवली आहे. कृपया उत्तर द्या किंवा तोडगा सुचवा.`,
          },
          dedupKey: `gc18_disp_farmer_req_${disputeId}`,
        }
      );

      return this.hydrateDisputeDetailInTx(tx, disputeRow, false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async listMyDisputes(
    actor: RequestActorContext,
    filters?: {
      readonly role?: 'BUYER' | 'FARMER' | 'ALL';
      readonly status?: string;
      readonly category?: string;
    }
  ): Promise<{ readonly disputes: readonly DisputeSummaryDto[] }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActorInTx(tx, actor);
      const role = filters?.role ?? 'ALL';
      const status = filters?.status?.trim() || null;
      const category = filters?.category?.trim() || null;

      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes
         WHERE (
           ($1 = 'BUYER' AND buyer_tenant_id = $2::UUID)
           OR ($1 = 'FARMER' AND farmer_tenant_id = $2::UUID)
           OR ($1 = 'ALL' AND (buyer_tenant_id = $2::UUID OR farmer_tenant_id = $2::UUID))
         )
           AND ($3::VARCHAR IS NULL OR dispute_status = $3)
           AND ($4::VARCHAR IS NULL OR dispute_category = $4)
         ORDER BY updated_at DESC, created_at DESC
         LIMIT 100`,
        [role, actor.tenantId, status, category]
      );
      return {
        disputes: res.rows.map((r) => this.mapDisputeSummary(r)),
      };
    });
  }

  public async getDisputeDetail(
    actor: RequestActorContext,
    disputeId: string
  ): Promise<DisputeDetailDto> {
    const id = this.assertUuid(disputeId, 'disputeId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActorInTx(tx, actor);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID LIMIT 1`,
        [id]
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_DISPUTE_NOT_FOUND',
          title: 'Dispute Not Found',
          farmerFriendlyDetail:
            'The requested dispute does not exist or is not visible to your workspace.',
        });
      }
      return this.hydrateDisputeDetailInTx(tx, res.rows[0], false);
    });
  }

  // ==========================================================================
  // 2. FARMER & BUYER RESPONSES, PROPOSALS & ESCALATION
  // ==========================================================================

  public async farmerRespondToDispute(
    actor: RequestActorContext,
    disputeId: string,
    dto: FarmerRespondDisputeRequestDto
  ): Promise<DisputeDetailDto> {
    const id = this.assertUuid(disputeId, 'disputeId');
    const message = (dto.message ?? '').trim();
    if (message.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_RESPONSE_MESSAGE_REQUIRED',
        title: 'Explanation Required',
        farmerFriendlyDetail:
          'Please enter a clear explanation (at least 4 characters) with your response.',
      });
    }

    const notifications: PendingNotification[] = [];

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorInTx(tx, actor);
      this.assertNotReadOnlyWorker(actorInfo, 'respond to a marketplace dispute');

      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const dispute = dRes.rows[0];
      if (!dispute) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_DISPUTE_NOT_FOUND',
          title: 'Dispute Not Found',
          farmerFriendlyDetail: 'Dispute not found.',
        });
      }
      if (String(dispute.farmer_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FARMER_OWNERSHIP_REQUIRED',
          title: 'Only the Selling Farmer Can Respond',
          farmerFriendlyDetail:
            'Only the farmer workspace linked to this order may submit a farmer response.',
        });
      }

      const currentStatus = String(dispute.dispute_status) as DisputeStatus;
      let nextStatus: DisputeStatus;
      let responseAction: string;

      if (dto.action === 'ACCEPT') {
        nextStatus = 'RESOLUTION_PROPOSED';
        responseAction = 'FARMER_ACCEPT';
      } else if (dto.action === 'PROPOSE_RESOLUTION') {
        nextStatus = 'RESOLUTION_PROPOSED';
        responseAction = 'FARMER_PROPOSE_RESOLUTION';
      } else {
        nextStatus = 'AWAITING_BUYER_RESPONSE';
        responseAction = 'FARMER_CONTEST';
      }

      this.assertValidDisputeTransition(currentStatus, nextStatus);

      const buyerResponseDueIso = new Date(
        Date.now() + 48 * 3600 * 1000
      ).toISOString();

      await tx.query(
        `INSERT INTO public.marketplace_dispute_messages (
           id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
           sender_role, sender_user_id, sender_display_name, response_action,
           message_text, metadata_json
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           'FARMER', $6::UUID, $7, $8,
           $9, $10::JSONB
         )`,
        [
          generateUuidV7(),
          id,
          String(dispute.order_id),
          String(dispute.buyer_tenant_id),
          String(dispute.farmer_tenant_id),
          actor.userId,
          actorInfo.displayName,
          responseAction,
          message.slice(0, 4000),
          JSON.stringify({
            action: dto.action,
            proposedResolutionType: dto.proposedResolutionType ?? null,
            proposedRefundPaise: dto.proposedRefundPaise ?? null,
            requiresReturn: Boolean(dto.requiresReturn),
          }),
        ]
      );

      if (dto.action === 'ACCEPT' || dto.action === 'PROPOSE_RESOLUTION') {
        const resType: DisputeResolutionType =
          dto.proposedResolutionType ??
          (String(dispute.requested_resolution_type) as DisputeResolutionType);
        const proposedRefundPaise =
          dto.proposedRefundPaise !== undefined && dto.proposedRefundPaise !== null
            ? Math.trunc(dto.proposedRefundPaise)
            : dto.action === 'ACCEPT'
              ? this.toInt(dispute.requested_refund_paise, 0)
              : 0;
        if (!Number.isInteger(proposedRefundPaise) || proposedRefundPaise < 0) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_PROPOSED_REFUND',
            title: 'Invalid Proposed Refund',
            farmerFriendlyDetail: 'Proposed refund amount must be a non-negative integer in paise.',
          });
        }

        const resIdemKey =
          dto.idempotencyKey?.trim().slice(0, 120) ||
          `farmer-prop-${id}-${Date.now()}`;

        await tx.query(
          `UPDATE public.marketplace_dispute_resolutions
           SET proposal_status = 'SUPERSEDED', updated_at = clock_timestamp()
           WHERE dispute_id = $1::UUID AND proposal_status = 'PROPOSED'`,
          [id]
        );

        await tx.query(
          `INSERT INTO public.marketplace_dispute_resolutions (
             id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
             idempotency_key, proposed_by_role, proposed_by_user_id,
             proposed_by_display_name, resolution_type, proposed_refund_paise,
             currency_code, requires_return, resolution_terms, proposal_status
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
             $6, 'FARMER', $7::UUID,
             $8, $9, $10,
             'INR', $11, $12, 'PROPOSED'
           ) ON CONFLICT (dispute_id, idempotency_key) DO NOTHING`,
          [
            generateUuidV7(),
            id,
            String(dispute.order_id),
            String(dispute.buyer_tenant_id),
            String(dispute.farmer_tenant_id),
            resIdemKey,
            actor.userId,
            actorInfo.displayName,
            resType,
            proposedRefundPaise,
            Boolean(dto.requiresReturn),
            (dto.resolutionTerms?.trim() || message).slice(0, 2000),
          ]
        );
      }

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_disputes
         SET dispute_status = $2,
             buyer_response_due_at = $3::TIMESTAMPTZ,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [id, nextStatus, buyerResponseDueIso]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: currentStatus,
        toStatus: nextStatus,
        eventType: responseAction,
        actorRole: 'FARMER',
        actorUserId: actor.userId,
        actorDisplayName: actorInfo.displayName,
        reasonText: message.slice(0, 500),
      });

      const notifType: InAppNotificationType =
        nextStatus === 'RESOLUTION_PROPOSED'
          ? 'DISPUTE_RESOLUTION_PROPOSED'
          : 'DISPUTE_FARMER_RESPONSE_RECEIVED';

      notifications.push({
        recipientTenantId: String(dispute.buyer_tenant_id),
        recipientUserId: String(dispute.buyer_user_id),
        recipientRole: 'BUYER',
        notificationType: notifType,
        entityType: 'MARKETPLACE_DISPUTE',
        entityId: id,
        localizedTitle: {
          en:
            nextStatus === 'RESOLUTION_PROPOSED'
              ? `Resolution Proposed (${String(dispute.dispute_code)})`
              : `Farmer Responded (${String(dispute.dispute_code)})`,
          hi:
            nextStatus === 'RESOLUTION_PROPOSED'
              ? `समाधान प्रस्तावित (${String(dispute.dispute_code)})`
              : `किसान की प्रतिक्रिया प्राप्त (${String(dispute.dispute_code)})`,
          mr:
            nextStatus === 'RESOLUTION_PROPOSED'
              ? `तोडगा सुचवला (${String(dispute.dispute_code)})`
              : `शेतकऱ्याचे उत्तर मिळाले (${String(dispute.dispute_code)})`,
        },
        localizedBody: {
          en: `Farmer ${actorInfo.displayName} responded to dispute ${String(dispute.dispute_code)}. Please review and respond.`,
          hi: `किसान ${actorInfo.displayName} ने विवाद ${String(dispute.dispute_code)} पर प्रतिक्रिया दी है। कृपया समीक्षा करें।`,
          mr: `शेतकरी ${actorInfo.displayName} यांनी तक्रार ${String(dispute.dispute_code)} वर उत्तर दिले आहे. कृपया तपासा.`,
        },
        dedupKey: `gc18_farmer_resp_${id}_${Date.now()}`,
      });

      return this.hydrateDisputeDetailInTx(tx, upd.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async buyerRespondToDispute(
    actor: RequestActorContext,
    disputeId: string,
    dto: BuyerRespondDisputeRequestDto
  ): Promise<DisputeDetailDto> {
    const id = this.assertUuid(disputeId, 'disputeId');
    const message = (dto.message ?? '').trim();
    if (message.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_RESPONSE_MESSAGE_REQUIRED',
        title: 'Message Required',
        farmerFriendlyDetail: 'Please enter a short message with your response.',
      });
    }

    const notifications: PendingNotification[] = [];

    const detail = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorInTx(tx, actor);
      this.assertNotReadOnlyWorker(actorInfo, 'update a marketplace dispute');

      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const dispute = dRes.rows[0];
      if (!dispute) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_DISPUTE_NOT_FOUND',
          title: 'Dispute Not Found',
          farmerFriendlyDetail: 'Dispute not found.',
        });
      }
      if (String(dispute.buyer_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_BUYER_OWNERSHIP_REQUIRED',
          title: 'Only the Dispute Buyer Can Perform This Action',
          farmerFriendlyDetail: 'Only the buyer workspace on this dispute may respond here.',
        });
      }

      const currentStatus = String(dispute.dispute_status) as DisputeStatus;
      let nextStatus: DisputeStatus = currentStatus;
      let responseAction = 'BUYER_REPLY';
      let approvedRefundPaise: number | null =
        dispute.approved_refund_paise !== null && dispute.approved_refund_paise !== undefined
          ? this.toInt(dispute.approved_refund_paise, 0)
          : null;
      let linkedRefundId: string | null = dispute.linked_refund_request_id
        ? String(dispute.linked_refund_request_id)
        : null;
      let resolutionSummary: string | null =
        typeof dispute.resolution_summary === 'string'
          ? dispute.resolution_summary
          : null;

      if (dto.action === 'ACCEPT_PROPOSAL') {
        const propRes = dto.resolutionId
          ? await tx.query<Record<string, unknown>>(
              `SELECT * FROM public.marketplace_dispute_resolutions
               WHERE id = $1::UUID AND dispute_id = $2::UUID AND proposal_status = 'PROPOSED'
               FOR UPDATE`,
              [dto.resolutionId, id]
            )
          : await tx.query<Record<string, unknown>>(
              `SELECT * FROM public.marketplace_dispute_resolutions
               WHERE dispute_id = $1::UUID AND proposal_status = 'PROPOSED'
               ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
              [id]
            );
        const prop = propRes.rows[0];
        if (!prop) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_NO_ACTIVE_PROPOSAL',
            title: 'No Active Proposal Found',
            farmerFriendlyDetail: 'There is no active resolution proposal to accept.',
          });
        }
        nextStatus = 'RESOLVED';
        responseAction = 'BUYER_ACCEPT_PROPOSAL';
        this.assertValidDisputeTransition(currentStatus, nextStatus);

        approvedRefundPaise = this.toInt(prop.proposed_refund_paise, 0);
        resolutionSummary = `Mutually agreed resolution (${String(prop.resolution_type)}): ${String(prop.resolution_terms)}`;

        // If monetary refund is part of mutual agreement, create a GC-10 refund request (pending admin execution)
        if (approvedRefundPaise > 0) {
          const initiated = await this.createLinkedGc10RefundInTx(tx, {
            orderId: String(dispute.order_id),
            amountPaise: approvedRefundPaise,
            refundType: 'DISPUTE_APPROVED',
            reasonText: `Dispute ${String(dispute.dispute_code)} mutually resolved: ${String(prop.resolution_terms).slice(0, 200)}`,
            requestedByRole: 'BUYER',
            requestedByUserId: actor.userId,
            requestedByDisplayName: actorInfo.displayName,
            clientRefundId: `gc18-dsp-${id}-res-${String(prop.id)}`.slice(0, 95),
          });
          linkedRefundId = initiated.refundRequestId;
        }

        await tx.query(
          `UPDATE public.marketplace_dispute_resolutions
           SET proposal_status = 'ACCEPTED_BY_BUYER',
               decided_by_role = 'BUYER',
               decided_by_user_id = $2::UUID,
               decision_notes = $3,
               linked_refund_request_id = $4::UUID,
               decided_at = clock_timestamp(),
               updated_at = clock_timestamp()
           WHERE id = $1::UUID`,
          [prop.id, actor.userId, message, linkedRefundId]
        );
      } else if (dto.action === 'REJECT_PROPOSAL') {
        nextStatus = 'UNDER_REVIEW';
        responseAction = 'BUYER_REJECT_PROPOSAL';
        this.assertValidDisputeTransition(currentStatus, nextStatus);
        await tx.query(
          `UPDATE public.marketplace_dispute_resolutions
           SET proposal_status = 'REJECTED',
               decided_by_role = 'BUYER',
               decided_by_user_id = $2::UUID,
               decision_notes = $3,
               decided_at = clock_timestamp(),
               updated_at = clock_timestamp()
           WHERE dispute_id = $1::UUID AND proposal_status = 'PROPOSED'`,
          [id, actor.userId, message]
        );
      } else if (dto.action === 'ESCALATE') {
        nextStatus = 'ESCALATED';
        responseAction = 'ESCALATED';
        this.assertValidDisputeTransition(currentStatus, nextStatus);
      } else {
        nextStatus = 'AWAITING_FARMER_RESPONSE';
        responseAction = 'BUYER_REPLY';
        this.assertValidDisputeTransition(currentStatus, nextStatus);
      }

      await tx.query(
        `INSERT INTO public.marketplace_dispute_messages (
           id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
           sender_role, sender_user_id, sender_display_name, response_action,
           message_text, metadata_json
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           'BUYER', $6::UUID, $7, $8,
           $9, $10::JSONB
         )`,
        [
          generateUuidV7(),
          id,
          String(dispute.order_id),
          String(dispute.buyer_tenant_id),
          String(dispute.farmer_tenant_id),
          actor.userId,
          actorInfo.displayName,
          responseAction,
          message.slice(0, 4000),
          JSON.stringify({ action: dto.action }),
        ]
      );

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_disputes
         SET dispute_status = $2::VARCHAR,
             approved_refund_paise = $3,
             linked_refund_request_id = $4::UUID,
             resolution_summary = COALESCE($5, resolution_summary),
             resolved_at = CASE WHEN $2::VARCHAR = 'RESOLVED' THEN COALESCE(resolved_at, clock_timestamp()) ELSE resolved_at END,
             escalated_at = CASE WHEN $2::VARCHAR = 'ESCALATED' THEN COALESCE(escalated_at, clock_timestamp()) ELSE escalated_at END,
             escalation_reason = CASE WHEN $2::VARCHAR = 'ESCALATED' THEN $6 ELSE escalation_reason END,
             decided_by_role = CASE WHEN $2::VARCHAR = 'RESOLVED' THEN 'BUYER' ELSE decided_by_role END,
             decided_by_user_id = CASE WHEN $2::VARCHAR = 'RESOLVED' THEN $7::UUID ELSE decided_by_user_id END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          id,
          nextStatus,
          approvedRefundPaise,
          linkedRefundId,
          resolutionSummary,
          dto.escalationReason?.trim() || message,
          actor.userId,
        ]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: currentStatus,
        toStatus: nextStatus,
        eventType: responseAction,
        actorRole: 'BUYER',
        actorUserId: actor.userId,
        actorDisplayName: actorInfo.displayName,
        reasonText: message.slice(0, 500),
      });

      const farmerNotifType: InAppNotificationType =
        nextStatus === 'ESCALATED'
          ? 'DISPUTE_ESCALATED'
          : nextStatus === 'RESOLVED'
            ? 'DISPUTE_RESOLUTION_DECIDED'
            : 'DISPUTE_FARMER_RESPONSE_REQUIRED';

      notifications.push({
        recipientTenantId: String(dispute.farmer_tenant_id),
        recipientUserId: String(dispute.farmer_user_id),
        recipientRole: 'FARMER',
        notificationType: farmerNotifType,
        entityType: 'MARKETPLACE_DISPUTE',
        entityId: id,
        localizedTitle: {
          en: `Dispute Updated (${String(dispute.dispute_code)})`,
          hi: `विवाद अपडेट हुआ (${String(dispute.dispute_code)})`,
          mr: `तक्रार अद्यतनित झाली (${String(dispute.dispute_code)})`,
        },
        localizedBody: {
          en: `Buyer updated dispute ${String(dispute.dispute_code)} — current status: ${nextStatus}.`,
          hi: `खरीदार ने विवाद ${String(dispute.dispute_code)} अपडेट किया — स्थिति: ${nextStatus}।`,
          mr: `खरेदीदाराने तक्रार ${String(dispute.dispute_code)} अद्यतनित केली — स्थिती: ${nextStatus}.`,
        },
        dedupKey: `gc18_buyer_resp_${id}_${nextStatus}_${Date.now()}`,
      });

      return this.hydrateDisputeDetailInTx(tx, upd.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  // ==========================================================================
  // 3. PRIVATE AUTHENTICATED EVIDENCE UPLOAD & DOWNLOAD (ZERO PUBLIC URLS)
  // ==========================================================================

  public async uploadDisputeEvidence(
    actor: RequestActorContext,
    disputeId: string,
    dto: UploadDisputeEvidenceRequestDto
  ): Promise<DisputeEvidenceDto> {
    const id = this.assertUuid(disputeId, 'disputeId');
    const normalizedMime = (dto.mimeType ?? '').trim().toLowerCase();
    if (!ALLOWED_EVIDENCE_MIMES.has(normalizedMime)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_UNSUPPORTED_EVIDENCE_MIME',
        title: 'Unsupported Evidence File Type',
        farmerFriendlyDetail:
          'Only JPEG, PNG, WebP images, MP4 videos, and PDF documents are accepted as dispute evidence.',
      });
    }

    const base64Clean = (dto.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!base64Clean) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_EMPTY_EVIDENCE_CONTENT',
        title: 'Empty File',
        farmerFriendlyDetail: 'Evidence file content cannot be empty.',
      });
    }
    const contentBytes = Buffer.from(base64Clean, 'base64');
    if (contentBytes.length === 0 || contentBytes.length > MAX_EVIDENCE_BYTES) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_EVIDENCE_SIZE_INVALID',
        title: 'File Size Out of Bounds',
        farmerFriendlyDetail: 'Evidence files must be between 1 byte and 10 MB.',
      });
    }

    const safeFileName = (dto.fileName || 'evidence.bin')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const sha256Checksum = createHash('sha256').update(contentBytes).digest('hex');

    // Determine tenant context (supports buyer, farmer, assigned transporter, or platform admin)
    const adminInfoCheck = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.verifyActorInTx(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (adminInfoCheck.isPlatformAdmin) {
      const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
        tx.query<{ buyer_tenant_id: string; farmer_tenant_id: string }>(
          `SELECT buyer_tenant_id, farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
          [id]
        )
      );
      if (resolved.rows[0]) {
        executionTenantId = resolved.rows[0].farmer_tenant_id;
      }
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID LIMIT 1`,
        [id]
      );
      const dispute = dRes.rows[0];
      if (!dispute) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_DISPUTE_NOT_FOUND',
          title: 'Dispute Not Found',
          farmerFriendlyDetail: 'Dispute not found or access denied.',
        });
      }

      const isBuyer = String(dispute.buyer_tenant_id) === actor.tenantId;
      const isFarmer = String(dispute.farmer_tenant_id) === actor.tenantId;
      let uploadedByRole: 'BUYER' | 'FARMER' | 'TRANSPORTER' | 'ADMIN';
      if (adminInfoCheck.isPlatformAdmin && !isBuyer && !isFarmer) {
        uploadedByRole = 'ADMIN';
      } else if (isBuyer) {
        uploadedByRole = 'BUYER';
      } else if (isFarmer) {
        uploadedByRole = 'FARMER';
      } else {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_EVIDENCE_UPLOAD',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not a party to this dispute.',
        });
      }

      const evidenceId = generateUuidV7();
      const objectKey = `dispute-evidence/${executionTenantId}/${id}/${evidenceId}_${safeFileName}`;
      const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
      const storageMeta = await storagePort.putObject({
        tenantId: executionTenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        content: contentBytes,
        mimeType: normalizedMime,
        expectedSha256: sha256Checksum,
        idempotencyKey: `gc18-evd-${evidenceId}-${sha256Checksum}`,
        metadata: {
          disputeId: id,
          evidenceId,
          uploadedByRole,
          uploadedByUserId: actor.userId,
        },
      });
      await this.db.syncDiskObjectsIntoDatabaseBlobs();

      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.marketplace_dispute_evidence (
           id, dispute_id, return_request_id, order_id,
           buyer_tenant_id, farmer_tenant_id, storage_owner_tenant_id,
           scoped_object_key, original_file_name, mime_type, file_size_bytes,
           sha256_checksum, evidence_purpose, caption,
           uploaded_by_role, uploaded_by_user_id, uploaded_by_display_name
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5::UUID, $6::UUID, $7::UUID,
           $8, $9, $10, $11,
           $12, $13, $14,
           $15, $16::UUID, $17
         ) RETURNING *`,
        [
          evidenceId,
          id,
          dto.returnRequestId ? this.assertUuid(dto.returnRequestId, 'returnRequestId') : null,
          String(dispute.order_id),
          String(dispute.buyer_tenant_id),
          String(dispute.farmer_tenant_id),
          executionTenantId,
          storageMeta.scopedObjectKey,
          safeFileName,
          normalizedMime,
          contentBytes.length,
          sha256Checksum,
          dto.evidencePurpose ?? (uploadedByRole === 'FARMER' ? 'FARMER_RESPONSE' : 'DISPUTE_CLAIM'),
          dto.caption?.trim().slice(0, 400) || null,
          uploadedByRole,
          actor.userId,
          adminInfoCheck.displayName,
        ]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: String(dispute.dispute_status),
        toStatus: String(dispute.dispute_status),
        eventType: 'EVIDENCE_UPLOADED',
        actorRole: uploadedByRole,
        actorUserId: actor.userId,
        actorDisplayName: adminInfoCheck.displayName,
        reasonText: `Uploaded ${safeFileName} (${normalizedMime})`,
        metadata: { evidenceId, sha256Checksum, sizeBytes: contentBytes.length },
      });

      const e = ins.rows[0];
      return {
        id: String(e.id),
        disputeId: String(e.dispute_id),
        returnRequestId: e.return_request_id ? String(e.return_request_id) : null,
        originalFileName: String(e.original_file_name),
        mimeType: String(e.mime_type),
        fileSizeBytes: this.toInt(e.file_size_bytes, 0),
        sha256Checksum: String(e.sha256_checksum),
        evidencePurpose: String(e.evidence_purpose),
        caption: typeof e.caption === 'string' ? e.caption : null,
        uploadedByRole: String(e.uploaded_by_role) as DisputeEvidenceDto['uploadedByRole'],
        uploadedByUserId: String(e.uploaded_by_user_id),
        uploadedByDisplayName: String(e.uploaded_by_display_name),
        downloadPath: `/api/v1/disputes/${id}/evidence/${String(e.id)}/download`,
        createdAt: this.toIso(e.created_at),
      };
    });
  }

  public async downloadDisputeEvidence(
    actor: RequestActorContext,
    disputeId: string,
    evidenceId: string
  ): Promise<{
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly fileName: string;
    readonly sha256Checksum: string;
  }> {
    const cleanDisputeId = this.assertUuid(disputeId, 'disputeId');
    const cleanEvidenceId = this.assertUuid(evidenceId, 'evidenceId');

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.verifyActorInTx(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (callerInfo.isPlatformAdmin) {
      const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
        tx.query<{ farmer_tenant_id: string }>(
          `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
          [cleanDisputeId]
        )
      );
      if (resolved.rows[0]) {
        executionTenantId = resolved.rows[0].farmer_tenant_id;
      }
    }

    const row = await this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_dispute_evidence
         WHERE id = $1::UUID AND dispute_id = $2::UUID LIMIT 1`,
        [cleanEvidenceId, cleanDisputeId]
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_EVIDENCE_NOT_FOUND',
          title: 'Evidence Not Found',
          farmerFriendlyDetail:
            'Evidence file not found or you do not have permission to download it.',
        });
      }
      return res.rows[0];
    });

    const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
    const storageTenantId = String(row.storage_owner_tenant_id);
    const scopedObjectKey = String(row.scoped_object_key);
    const rawKey = scopedObjectKey.includes('/MEDIA_EVIDENCE/')
      ? scopedObjectKey.split('/MEDIA_EVIDENCE/')[1]
      : scopedObjectKey;

    let buffer: Buffer | null = null;
    try {
      const obj = await storagePort.getObject({
        tenantId: storageTenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey: rawKey,
      });
      buffer = Buffer.from(obj.content);
    } catch {
      const recovered = await this.db.recoverObjectBinaryIfMissing(scopedObjectKey);
      if (recovered) buffer = Buffer.from(recovered);
    }

    if (!buffer) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_EVIDENCE_BINARY_UNAVAILABLE',
        title: 'Evidence Content Unavailable',
        farmerFriendlyDetail: 'Evidence file content could not be retrieved.',
      });
    }

    return {
      buffer,
      mimeType: String(row.mime_type),
      fileName: String(row.original_file_name),
      sha256Checksum: String(row.sha256_checksum),
    };
  }

  // ==========================================================================
  // 4. RETURNS MANAGEMENT (PERISHABILITY POLICY + GC-11 RETURN LOGISTICS)
  // ==========================================================================

  public async createReturnRequest(
    actor: RequestActorContext,
    dto: CreateReturnRequestDto
  ): Promise<ReturnRequestDto> {
    const orderId = this.assertUuid(dto.orderId, 'orderId');
    const reasonText = (dto.reasonText ?? '').trim();
    if (reasonText.length < 5) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_RETURN_REASON_REQUIRED',
        title: 'Return Reason Required',
        farmerFriendlyDetail: 'Please provide a clear reason (at least 5 characters) for the return request.',
      });
    }
    if (!Number.isFinite(dto.returnedQuantity) || dto.returnedQuantity <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_RETURN_QUANTITY',
        title: 'Invalid Return Quantity',
        farmerFriendlyDetail: 'Returned quantity must be greater than zero.',
      });
    }

    const idemKey =
      dto.idempotencyKey?.trim().slice(0, 120) ||
      `ret-${orderId}-${dto.returnScope ?? 'FULL'}-${dto.returnedQuantity}`;

    const notifications: PendingNotification[] = [];

    const result = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorInTx(tx, actor);
      this.assertNotReadOnlyWorker(actorInfo, 'submit a return request');

      const existing = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests
         WHERE buyer_tenant_id = $1::UUID
           AND order_id = $2::UUID
           AND idempotency_key = $3
         LIMIT 1`,
        [actor.tenantId, orderId, idemKey]
      );
      if (existing.rows[0]) {
        return this.mapReturnRow(existing.rows[0]);
      }

      const ordRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
        [orderId]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }
      if (String(order.buyer_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_BUYER_OWNERSHIP_REQUIRED',
          title: 'Buyer Ownership Required',
          farmerFriendlyDetail: 'Only the buyer on this order can initiate a return request.',
        });
      }

      const orderQty = this.toNum(order.quantity, 0);
      if (dto.returnedQuantity > orderQty) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_RETURN_QTY_EXCEEDS_ORDER',
          title: 'Return Quantity Exceeds Order',
          farmerFriendlyDetail: `Returned quantity (${dto.returnedQuantity}) cannot exceed ordered quantity (${orderQty} ${String(order.unit)}).`,
        });
      }

      const orderStatus = String(order.order_status);
      const shipRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_shipments
         WHERE order_id = $1::UUID ORDER BY created_at DESC LIMIT 1`,
        [orderId]
      );
      const outboundShipment = shipRes.rows[0] ?? null;

      // Validate return scope against order/shipment stage
      const returnScope: ReturnScope =
        dto.returnScope ??
        (dto.returnedQuantity < orderQty ? 'PARTIAL' : 'FULL');

      if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(orderStatus)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ORDER_NOT_RETURNABLE',
          title: 'Order Cannot Be Returned',
          farmerFriendlyDetail: `Orders in ${orderStatus} status cannot be returned.`,
        });
      }
      if (
        returnScope !== 'PRE_DELIVERY' &&
        !['DISPATCHED', 'DELIVERED', 'COMPLETED', 'DISPUTED'].includes(orderStatus)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_USE_CANCELLATION_BEFORE_DISPATCH',
          title: 'Order Not Dispatched Yet',
          farmerFriendlyDetail:
            'This order has not been dispatched yet. Please use order cancellation instead of post-delivery return.',
        });
      }

      const cropName = String(order.crop_name);
      const perishability = this.classifyProducePerishability(cropName);

      // Compute proportional refund if not supplied
      const rawRetOrderPaise = this.toInt(order.total_order_paise, 0);
      const totalOrderPaise =
        rawRetOrderPaise > 0
          ? rawRetOrderPaise
          : Math.round(this.toNum(order.total_order_value_inr, 0) * 100);
      const requestedRefundPaise =
        dto.requestedRefundPaise !== undefined && dto.requestedRefundPaise !== null
          ? Math.trunc(dto.requestedRefundPaise)
          : Math.round((totalOrderPaise * dto.returnedQuantity) / Math.max(orderQty, 0.001));
      if (requestedRefundPaise < 0 || requestedRefundPaise > totalOrderPaise) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_RETURN_REFUND',
          title: 'Invalid Refund Amount',
          farmerFriendlyDetail: `Requested return refund cannot exceed order total (${this.formatInr(totalOrderPaise)}).`,
        });
      }

      const returnId = generateUuidV7();
      const suffix = returnId.replace(/-/g, '').slice(-6).toUpperCase();
      const returnCode = `RET-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'RET', returnId);

      // NEVER auto-approve: always starts at REQUESTED (especially enforced for perishable produce)
      const ins = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.marketplace_return_requests (
           id, return_code, public_display_id, idempotency_key,
           dispute_id, order_id, order_reference, outbound_shipment_id,
           buyer_tenant_id, buyer_user_id, farmer_tenant_id, farmer_user_id,
           return_scope, crop_name_snapshot, returned_quantity, unit,
           is_perishable_produce, perishability_tier, auto_approval_blocked,
           perishability_policy_note, return_status,
           requested_by_role, requested_by_user_id, reason_text,
           pickup_address_label, return_destination_label, requested_refund_paise
         ) VALUES (
           $1::UUID, $2, $3, $4,
           $5::UUID, $6::UUID, $7, $8::UUID,
           $9::UUID, $10::UUID, $11::UUID, $12::UUID,
           $13, $14, $15, $16,
           $17, $18, $19,
           $20, 'REQUESTED',
           'BUYER', $10::UUID, $21,
           $22, $23, $24
         ) RETURNING *`,
        [
          returnId,
          returnCode,
          publicDisplayId,
          idemKey,
          dto.disputeId ? this.assertUuid(dto.disputeId, 'disputeId') : null,
          orderId,
          String(order.order_reference),
          outboundShipment ? String(outboundShipment.id) : null,
          String(order.buyer_tenant_id),
          actor.userId,
          String(order.farmer_tenant_id),
          String(order.farmer_user_id),
          returnScope,
          cropName,
          dto.returnedQuantity,
          dto.unit ?? String(order.unit),
          perishability.isPerishableProduce,
          perishability.perishabilityTier,
          perishability.autoApprovalBlocked,
          perishability.policyNote,
          reasonText.slice(0, 2000),
          (
            dto.pickupAddressLabel?.trim() ||
            String(order.delivery_location_label || 'Buyer Delivery Address')
          ).slice(0, 240),
          String(order.pickup_location_label || 'Farmer Pickup Location').slice(0, 240),
          requestedRefundPaise,
        ]
      );

      // Insert return line item
      const itemRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.marketplace_order_line_items
         WHERE order_id = $1::UUID ORDER BY line_number ASC LIMIT 1`,
        [orderId]
      );
      await tx.query(
        `INSERT INTO public.marketplace_return_items (
           id, return_request_id, order_id, order_item_id,
           buyer_tenant_id, farmer_tenant_id, crop_name,
           original_quantity, returned_quantity, unit,
           line_refund_paise, is_perishable, condition_notes
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5::UUID, $6::UUID, $7,
           $8, $9, $10,
           $11, $12, $13
         )`,
        [
          generateUuidV7(),
          returnId,
          orderId,
          itemRes.rows[0]?.id ?? null,
          String(order.buyer_tenant_id),
          String(order.farmer_tenant_id),
          cropName,
          orderQty,
          dto.returnedQuantity,
          dto.unit ?? String(order.unit),
          requestedRefundPaise,
          perishability.isPerishableProduce,
          dto.conditionNotes?.trim().slice(0, 500) || null,
        ]
      );

      await this.recordReturnEventInTx(tx, {
        returnRequestId: returnId,
        orderId,
        buyerTenantId: String(order.buyer_tenant_id),
        farmerTenantId: String(order.farmer_tenant_id),
        transporterTenantId: null,
        fromStatus: null,
        toStatus: 'REQUESTED',
        eventType: 'RETURN_REQUESTED',
        actorRole: 'BUYER',
        actorUserId: actor.userId,
        actorDisplayName: actorInfo.displayName,
        reasonText,
        metadata: {
          returnScope,
          isPerishableProduce: perishability.isPerishableProduce,
          perishabilityTier: perishability.perishabilityTier,
          autoApprovalBlocked: perishability.autoApprovalBlocked,
        },
      });

      notifications.push({
        recipientTenantId: String(order.farmer_tenant_id),
        recipientUserId: String(order.farmer_user_id),
        recipientRole: 'FARMER',
        notificationType: 'RETURN_REQUEST_DECIDED',
        entityType: 'MARKETPLACE_RETURN',
        entityId: returnId,
        localizedTitle: {
          en: `Return Request Received (${returnCode})`,
          hi: `वापसी अनुरोध प्राप्त (${returnCode})`,
          mr: `परतावा/परतफेड विनंती मिळाली (${returnCode})`,
        },
        localizedBody: {
          en: `Buyer requested a ${returnScope} return of ${dto.returnedQuantity} ${dto.unit ?? String(order.unit)} ${cropName}. Explicit review required.`,
          hi: `खरीदार ने ${dto.returnedQuantity} ${dto.unit ?? String(order.unit)} ${cropName} की वापसी का अनुरोध किया है। कृपया समीक्षा करें।`,
          mr: `खरेदीदाराने ${dto.returnedQuantity} ${dto.unit ?? String(order.unit)} ${cropName} परत करण्याची विनंती केली आहे. कृपया तपासा.`,
        },
        dedupKey: `gc18_ret_req_${returnId}`,
      });

      return this.mapReturnRow(ins.rows[0]);
    });

    await this.emitNotifications(notifications);
    return result;
  }

  public async listMyReturns(
    actor: RequestActorContext
  ): Promise<{ readonly returns: readonly ReturnRequestDto[] }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActorInTx(tx, actor);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests
         WHERE buyer_tenant_id = $1::UUID OR farmer_tenant_id = $1::UUID
         ORDER BY updated_at DESC, created_at DESC
         LIMIT 100`,
        [actor.tenantId]
      );
      return { returns: res.rows.map((r) => this.mapReturnRow(r)) };
    });
  }

  public async decideReturnRequest(
    actor: RequestActorContext,
    returnId: string,
    dto: DecideReturnRequestDto
  ): Promise<ReturnRequestDto> {
    const id = this.assertUuid(returnId, 'returnId');
    const decisionReason = (dto.decisionReason ?? '').trim();
    if (decisionReason.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_DECISION_REASON_REQUIRED',
        title: 'Decision Reason Required',
        farmerFriendlyDetail: 'Please provide a clear reason for approving or rejecting this return request.',
      });
    }

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.verifyActorInTx(tx, actor)
    );
    this.assertNotReadOnlyWorker(callerInfo, 'approve or reject return requests');

    let executionTenantId = actor.tenantId;
    if (callerInfo.isPlatformAdmin) {
      const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
        tx.query<{ farmer_tenant_id: string }>(
          `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_return_tenants($1::UUID)`,
          [id]
        )
      );
      if (resolved.rows[0]) {
        executionTenantId = resolved.rows[0].farmer_tenant_id;
      }
    }

    const notifications: PendingNotification[] = [];

    const result = await this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const ret = res.rows[0];
      if (!ret) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RETURN_NOT_FOUND',
          title: 'Return Request Not Found',
          farmerFriendlyDetail: 'Return request not found.',
        });
      }

      const isFarmer = String(ret.farmer_tenant_id) === actor.tenantId;
      if (!isFarmer && !callerInfo.isPlatformAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_RETURN_DECISION_FORBIDDEN',
          title: 'Not Authorised to Decide Return',
          farmerFriendlyDetail: 'Only the selling farmer or a Platform Administrator may approve or reject this return.',
        });
      }

      const currentStatus = String(ret.return_status);
      if (currentStatus !== 'REQUESTED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_RETURN_TRANSITION',
          title: 'Return Already Decided',
          farmerFriendlyDetail: `Only REQUESTED returns can be approved or rejected (current: ${currentStatus}).`,
        });
      }

      const nextStatus: ReturnRequestStatus =
        dto.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      const decidedRole = callerInfo.isPlatformAdmin && !isFarmer ? 'ADMIN' : 'FARMER';

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_return_requests
         SET return_status = $2,
             decision_reason = $3,
             decided_by_role = $4,
             decided_by_user_id = $5::UUID,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [id, nextStatus, decisionReason.slice(0, 2000), decidedRole, actor.userId]
      );

      await this.recordReturnEventInTx(tx, {
        returnRequestId: id,
        orderId: String(ret.order_id),
        buyerTenantId: String(ret.buyer_tenant_id),
        farmerTenantId: String(ret.farmer_tenant_id),
        transporterTenantId: null,
        fromStatus: currentStatus,
        toStatus: nextStatus,
        eventType: nextStatus === 'APPROVED' ? 'RETURN_APPROVED' : 'RETURN_REJECTED',
        actorRole: decidedRole,
        actorUserId: actor.userId,
        actorDisplayName: callerInfo.displayName,
        reasonText: decisionReason,
        metadata: { evidenceId: dto.evidenceId ?? null },
      });

      notifications.push({
        recipientTenantId: String(ret.buyer_tenant_id),
        recipientUserId: String(ret.buyer_user_id),
        recipientRole: 'BUYER',
        notificationType: 'RETURN_REQUEST_DECIDED',
        entityType: 'MARKETPLACE_RETURN',
        entityId: id,
        localizedTitle: {
          en: `Return ${nextStatus} (${String(ret.return_code)})`,
          hi: `वापसी ${nextStatus === 'APPROVED' ? 'स्वीकृत' : 'अस्वीकृत'} (${String(ret.return_code)})`,
          mr: `परतफेड ${nextStatus === 'APPROVED' ? 'मंजूर' : 'नाकारली'} (${String(ret.return_code)})`,
        },
        localizedBody: {
          en: `Return request ${String(ret.return_code)} was ${nextStatus.toLowerCase()}: ${decisionReason}`,
          hi: `वापसी अनुरोध ${String(ret.return_code)} पर निर्णय: ${decisionReason}`,
          mr: `परतफेड विनंती ${String(ret.return_code)} वरील निर्णय: ${decisionReason}`,
        },
        dedupKey: `gc18_ret_dec_${id}_${nextStatus}`,
      });

      return this.mapReturnRow(upd.rows[0]);
    });

    await this.emitNotifications(notifications);
    return result;
  }

  public async scheduleReturnPickup(
    actor: RequestActorContext,
    returnId: string,
    dto: ScheduleReturnPickupRequestDto
  ): Promise<ReturnRequestDto> {
    const id = this.assertUuid(returnId, 'returnId');
    const scheduledDate = new Date(dto.scheduledPickupAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_SCHEDULED_PICKUP_DATE',
        title: 'Invalid Pickup Timestamp',
        farmerFriendlyDetail: 'Please provide a valid ISO timestamp for scheduled return pickup.',
      });
    }

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.verifyActorInTx(tx, actor)
    );
    this.assertNotReadOnlyWorker(callerInfo, 'schedule return pickup');

    let executionTenantId = actor.tenantId;
    if (callerInfo.isPlatformAdmin) {
      const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
        tx.query<{ farmer_tenant_id: string }>(
          `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_return_tenants($1::UUID)`,
          [id]
        )
      );
      if (resolved.rows[0]) executionTenantId = resolved.rows[0].farmer_tenant_id;
    }

    const notifications: PendingNotification[] = [];

    const result = await this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const ret = res.rows[0];
      if (!ret) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RETURN_NOT_FOUND',
          title: 'Return Request Not Found',
          farmerFriendlyDetail: 'Return request not found.',
        });
      }
      if (String(ret.return_status) !== 'APPROVED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_RETURN_MUST_BE_APPROVED_FIRST',
          title: 'Return Must Be Approved',
          farmerFriendlyDetail: `Return pickup can only be scheduled after APPROVED status (current: ${String(ret.return_status)}).`,
        });
      }

      // Resolve optional GC-11 verified transporter
      let transporterTenantId: string | null = null;
      let transporterUserId: string | null = null;
      let transporterProfileId: string | null = dto.transporterProfileId
        ? this.assertUuid(dto.transporterProfileId, 'transporterProfileId')
        : null;

      if (transporterProfileId) {
        const tRes = await tx.query<{
          lookup: {
            transporter?: {
              id?: string;
              tenant_id?: string;
              user_id?: string;
              verification_status?: string;
            };
          } | null;
        }>(
          `SELECT public.app_gc11_lookup_transporter_for_assignment($1::UUID, NULL) AS lookup`,
          [transporterProfileId]
        );
        const transporter = tRes.rows[0]?.lookup?.transporter;
        if (transporter?.tenant_id) {
          transporterTenantId = String(transporter.tenant_id);
          transporterUserId = transporter.user_id ? String(transporter.user_id) : null;
        }
      }
      if (transporterProfileId && !transporterTenantId) {
        // Direct lookup via admin/transporter helper query
        const direct = await tx.query<{
          tenant_id: string;
          user_id: string;
        }>(
          `SELECT tenant_id, user_id FROM public.transporter_profiles WHERE id = $1::UUID LIMIT 1`,
          [transporterProfileId]
        );
        if (direct.rows[0]) {
          transporterTenantId = direct.rows[0].tenant_id;
          transporterUserId = direct.rows[0].user_id;
        } else {
          // Also check outbound shipment's transporter if present
          if (ret.outbound_shipment_id) {
            const os = await tx.query<{
              transporter_tenant_id: string | null;
              transporter_profile_id: string | null;
            }>(
              `SELECT transporter_tenant_id, transporter_profile_id
               FROM public.marketplace_shipments WHERE id = $1::UUID LIMIT 1`,
              [ret.outbound_shipment_id]
            );
            if (
              os.rows[0]?.transporter_profile_id === transporterProfileId &&
              os.rows[0].transporter_tenant_id
            ) {
              transporterTenantId = os.rows[0].transporter_tenant_id;
            }
          }
        }
      }

      const actorRole = callerInfo.isPlatformAdmin
        ? 'ADMIN'
        : String(ret.farmer_tenant_id) === actor.tenantId
          ? 'FARMER'
          : 'BUYER';

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_return_requests
         SET return_status = 'PICKUP_SCHEDULED',
             transporter_tenant_id = COALESCE($2::UUID, transporter_tenant_id),
             transporter_profile_id = COALESCE($3::UUID, transporter_profile_id),
             vehicle_id = COALESCE($4::UUID, vehicle_id),
             scheduled_pickup_at = $5::TIMESTAMPTZ,
             pickup_address_label = COALESCE($6, pickup_address_label),
             return_destination_label = COALESCE($7, return_destination_label),
             last_transit_remarks = COALESCE($8, last_transit_remarks),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          id,
          transporterTenantId,
          transporterProfileId,
          dto.vehicleId ? this.assertUuid(dto.vehicleId, 'vehicleId') : null,
          scheduledDate.toISOString(),
          dto.pickupAddressLabel?.trim().slice(0, 240) || null,
          dto.returnDestinationLabel?.trim().slice(0, 240) || null,
          dto.remarks?.trim().slice(0, 500) || null,
        ]
      );

      await this.recordReturnEventInTx(tx, {
        returnRequestId: id,
        orderId: String(ret.order_id),
        buyerTenantId: String(ret.buyer_tenant_id),
        farmerTenantId: String(ret.farmer_tenant_id),
        transporterTenantId,
        fromStatus: 'APPROVED',
        toStatus: 'PICKUP_SCHEDULED',
        eventType: 'RETURN_PICKUP_SCHEDULED',
        actorRole,
        actorUserId: actor.userId,
        actorDisplayName: callerInfo.displayName,
        locationLabel: String(upd.rows[0].pickup_address_label),
        reasonText: dto.remarks?.trim() || 'Return pickup scheduled',
      });

      notifications.push(
        {
          recipientTenantId: String(ret.buyer_tenant_id),
          recipientUserId: String(ret.buyer_user_id),
          recipientRole: 'BUYER',
          notificationType: 'RETURN_PICKUP_SCHEDULED',
          entityType: 'MARKETPLACE_RETURN',
          entityId: id,
          localizedTitle: {
            en: `Return Pickup Scheduled (${String(ret.return_code)})`,
            hi: `वापसी पिकअप निर्धारित (${String(ret.return_code)})`,
            mr: `परतफेड पिकअप नियोजित (${String(ret.return_code)})`,
          },
          localizedBody: {
            en: `Return pickup for ${String(ret.return_code)} is scheduled for ${scheduledDate.toISOString()}.`,
            hi: `${String(ret.return_code)} के लिए वापसी पिकअप ${scheduledDate.toISOString()} को निर्धारित है।`,
            mr: `${String(ret.return_code)} साठी परतफेड पिकअप ${scheduledDate.toISOString()} रोजी नियोजित आहे.`,
          },
          dedupKey: `gc18_ret_pickup_buyer_${id}`,
        },
        {
          recipientTenantId: String(ret.farmer_tenant_id),
          recipientUserId: String(ret.farmer_user_id),
          recipientRole: 'FARMER',
          notificationType: 'RETURN_PICKUP_SCHEDULED',
          entityType: 'MARKETPLACE_RETURN',
          entityId: id,
          localizedTitle: {
            en: `Return Pickup Scheduled (${String(ret.return_code)})`,
            hi: `वापसी पिकअप निर्धारित (${String(ret.return_code)})`,
            mr: `परतफेड पिकअप नियोजित (${String(ret.return_code)})`,
          },
          localizedBody: {
            en: `Return pickup for ${String(ret.return_code)} has been scheduled. Original delivery records remain preserved.`,
            hi: `${String(ret.return_code)} का वापसी पिकअप निर्धारित किया गया है। मूल डिलीवरी रिकॉर्ड सुरक्षित हैं।`,
            mr: `${String(ret.return_code)} चा परतफेड पिकअप नियोजित केला आहे. मूळ डिलिव्हरी नोंदी सुरक्षित आहेत.`,
          },
          dedupKey: `gc18_ret_pickup_farmer_${id}`,
        }
      );

      if (transporterTenantId && transporterUserId) {
        notifications.push({
          recipientTenantId: transporterTenantId,
          recipientUserId: transporterUserId,
          recipientRole: 'TRANSPORTER',
          notificationType: 'RETURN_PICKUP_SCHEDULED',
          entityType: 'MARKETPLACE_RETURN',
          entityId: id,
          localizedTitle: {
            en: `Return Pickup Assigned (${String(ret.return_code)})`,
            hi: `वापसी पिकअप सौंपा गया (${String(ret.return_code)})`,
            mr: `परतफेड पिकअप नेमला गेला (${String(ret.return_code)})`,
          },
          localizedBody: {
            en: `Pickup from ${String(upd.rows[0].pickup_address_label)} to ${String(upd.rows[0].return_destination_label)}.`,
            hi: `${String(upd.rows[0].pickup_address_label)} से ${String(upd.rows[0].return_destination_label)} के लिए वापसी पिकअप।`,
            mr: `${String(upd.rows[0].pickup_address_label)} पासून ${String(upd.rows[0].return_destination_label)} पर्यंत परतफेड पिकअप.`,
          },
          dedupKey: `gc18_ret_pickup_trn_${id}`,
        });
      }

      return this.mapReturnRow(upd.rows[0]);
    });

    await this.emitNotifications(notifications);
    return result;
  }

  public async listTransporterReturnPickups(
    actor: RequestActorContext
  ): Promise<{ readonly pickups: readonly TransporterReturnPickupDto[] }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActorInTx(tx, actor);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.app_gc18_transporter_list_return_pickups($1::UUID)`,
        [actor.tenantId]
      );
      return {
        pickups: res.rows.map((r): TransporterReturnPickupDto => ({
          returnId: String(r.return_id),
          returnCode: String(r.return_code),
          publicDisplayId: String(r.public_display_id),
          orderReference: String(r.order_reference),
          cropName: String(r.crop_name_snapshot),
          returnedQuantity: this.toNum(r.returned_quantity, 0),
          unit: String(r.unit),
          returnStatus: String(r.return_status) as ReturnRequestStatus,
          pickupAddressLabel: String(r.pickup_address_label),
          returnDestinationLabel: String(r.return_destination_label),
          scheduledPickupAt: this.toIsoOrNull(r.scheduled_pickup_at),
          pickedUpAt: this.toIsoOrNull(r.picked_up_at),
          returnDeliveredAt: this.toIsoOrNull(r.return_delivered_at),
          returnPodReference:
            typeof r.return_pod_reference === 'string'
              ? r.return_pod_reference
              : null,
          lastTransitLocation:
            typeof r.last_transit_location === 'string'
              ? r.last_transit_location
              : null,
          lastTransitRemarks:
            typeof r.last_transit_remarks === 'string'
              ? r.last_transit_remarks
              : null,
          updatedAt: this.toIso(r.updated_at),
        })),
      };
    });
  }

  public async updateReturnLogistics(
    actor: RequestActorContext,
    returnId: string,
    dto: UpdateReturnLogisticsRequestDto
  ): Promise<ReturnRequestDto> {
    const id = this.assertUuid(returnId, 'returnId');
    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.verifyActorInTx(tx, actor)
    );

    let executionTenantId = actor.tenantId;
    if (callerInfo.isPlatformAdmin) {
      const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
        tx.query<{ farmer_tenant_id: string }>(
          `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_return_tenants($1::UUID)`,
          [id]
        )
      );
      if (resolved.rows[0]) executionTenantId = resolved.rows[0].farmer_tenant_id;
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const ret = res.rows[0];
      if (!ret) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RETURN_NOT_FOUND',
          title: 'Return Request Not Found',
          farmerFriendlyDetail: 'Return request not found or not assigned to you.',
        });
      }

      const isTransporter =
        ret.transporter_tenant_id &&
        String(ret.transporter_tenant_id) === actor.tenantId;
      const isFarmer = String(ret.farmer_tenant_id) === actor.tenantId;
      const isBuyer = String(ret.buyer_tenant_id) === actor.tenantId;
      if (!isTransporter && !isFarmer && !isBuyer && !callerInfo.isPlatformAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_RETURN_LOGISTICS_FORBIDDEN',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorised to update logistics for this return.',
        });
      }

      const currentStatus = String(ret.return_status);
      const allowedFrom: Record<string, string[]> = {
        PICKED_UP: ['PICKUP_SCHEDULED', 'APPROVED'],
        IN_TRANSIT: ['PICKED_UP', 'IN_TRANSIT'],
        RETURN_DELIVERED: ['PICKED_UP', 'IN_TRANSIT', 'PICKUP_SCHEDULED'],
      };
      if (!(allowedFrom[dto.status] ?? []).includes(currentStatus)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_RETURN_LOGISTICS_TRANSITION',
          title: 'Invalid Return Transit Transition',
          farmerFriendlyDetail: `Cannot move return logistics from ${currentStatus} to ${dto.status}.`,
        });
      }

      const actorRole = isTransporter
        ? 'TRANSPORTER'
        : callerInfo.isPlatformAdmin && !isFarmer && !isBuyer
          ? 'ADMIN'
          : isFarmer
            ? 'FARMER'
            : 'BUYER';

      // NOTE: Original outbound marketplace_delivery_confirmations are NEVER modified!
      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_return_requests
         SET return_status = $2::VARCHAR,
             picked_up_at = CASE WHEN $2::VARCHAR = 'PICKED_UP' THEN COALESCE(picked_up_at, clock_timestamp()) ELSE picked_up_at END,
             return_delivered_at = CASE WHEN $2::VARCHAR = 'RETURN_DELIVERED' THEN COALESCE(return_delivered_at, clock_timestamp()) ELSE return_delivered_at END,
             return_pod_reference = COALESCE($3, return_pod_reference),
             return_pod_evidence_id = COALESCE($4::UUID, return_pod_evidence_id),
             last_transit_location = COALESCE($5, last_transit_location),
             last_transit_remarks = COALESCE($6, last_transit_remarks),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          id,
          dto.status,
          dto.returnPodReference?.trim().slice(0, 120) || null,
          dto.returnPodEvidenceId
            ? this.assertUuid(dto.returnPodEvidenceId, 'returnPodEvidenceId')
            : null,
          dto.locationLabel?.trim().slice(0, 240) || null,
          dto.remarks?.trim().slice(0, 500) || null,
        ]
      );

      await this.recordReturnEventInTx(tx, {
        returnRequestId: id,
        orderId: String(ret.order_id),
        buyerTenantId: String(ret.buyer_tenant_id),
        farmerTenantId: String(ret.farmer_tenant_id),
        transporterTenantId: ret.transporter_tenant_id
          ? String(ret.transporter_tenant_id)
          : null,
        fromStatus: currentStatus,
        toStatus: dto.status,
        eventType: `RETURN_${dto.status}`,
        actorRole,
        actorUserId: actor.userId,
        actorDisplayName: callerInfo.displayName,
        locationLabel: dto.locationLabel?.trim() || null,
        reasonText: dto.remarks?.trim() || `Return status updated to ${dto.status}`,
        metadata: {
          returnPodReference: dto.returnPodReference ?? null,
          outboundDeliveryPreserved: true,
        },
      });

      return this.mapReturnRow(upd.rows[0]);
    });
  }

  public async inspectReturnedProduce(
    actor: RequestActorContext,
    returnId: string,
    dto: InspectReturnRequestDto
  ): Promise<ReturnRequestDto> {
    const id = this.assertUuid(returnId, 'returnId');
    const notes = (dto.inspectionNotes ?? '').trim();
    if (notes.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INSPECTION_NOTES_REQUIRED',
        title: 'Inspection Notes Required',
        farmerFriendlyDetail: 'Please record inspection findings (at least 4 characters).',
      });
    }

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.verifyActorInTx(tx, actor)
    );
    this.assertNotReadOnlyWorker(callerInfo, 'complete return inspection');

    let executionTenantId = actor.tenantId;
    if (callerInfo.isPlatformAdmin) {
      const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
        tx.query<{ farmer_tenant_id: string }>(
          `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_return_tenants($1::UUID)`,
          [id]
        )
      );
      if (resolved.rows[0]) executionTenantId = resolved.rows[0].farmer_tenant_id;
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_return_requests WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const ret = res.rows[0];
      if (!ret) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_RETURN_NOT_FOUND',
          title: 'Return Request Not Found',
          farmerFriendlyDetail: 'Return request not found.',
        });
      }
      const isFarmer = String(ret.farmer_tenant_id) === actor.tenantId;
      if (!isFarmer && !callerInfo.isPlatformAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_INSPECTION_FORBIDDEN',
          title: 'Inspection Not Authorised',
          farmerFriendlyDetail: 'Only the receiving farmer or Platform Administrator may inspect returned produce.',
        });
      }
      if (String(ret.return_status) !== 'RETURN_DELIVERED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_RETURN_NOT_DELIVERED_YET',
          title: 'Return Not Yet Received',
          farmerFriendlyDetail: `Return must be in RETURN_DELIVERED status before final inspection (current: ${String(ret.return_status)}).`,
        });
      }

      const nextStatus: ReturnRequestStatus =
        dto.inspectionStatus === 'REJECTED_AT_INSPECTION'
          ? 'INSPECTED_DISPUTED'
          : 'COMPLETED';

      let linkedRefundId: string | null = ret.linked_refund_request_id
        ? String(ret.linked_refund_request_id)
        : null;

      if (
        dto.triggerRefundExecution &&
        dto.inspectionStatus !== 'REJECTED_AT_INSPECTION'
      ) {
        const refundAmount =
          dto.approvedRefundPaise !== undefined && dto.approvedRefundPaise !== null
            ? Math.trunc(dto.approvedRefundPaise)
            : this.toInt(ret.requested_refund_paise, 0);
        if (refundAmount > 0) {
          const initiated = await this.createLinkedGc10RefundInTx(tx, {
            orderId: String(ret.order_id),
            amountPaise: refundAmount,
            refundType: 'DISPUTE_APPROVED',
            reasonText: `Return ${String(ret.return_code)} inspected (${dto.inspectionStatus}): ${notes.slice(0, 200)}`,
            requestedByRole: callerInfo.isPlatformAdmin && !isFarmer ? 'ADMIN' : 'FARMER',
            requestedByUserId: actor.userId,
            requestedByDisplayName: callerInfo.displayName,
            clientRefundId: (
              dto.idempotencyKey?.trim() || `gc18-ret-${id}`
            ).slice(0, 95),
          });
          linkedRefundId = initiated.refundRequestId;
        }
      }

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_return_requests
         SET return_status = $2,
             inspection_status = $3,
             disposition_action = $4,
             inspection_notes = $5,
             inspected_by_user_id = $6::UUID,
             inspected_at = clock_timestamp(),
             linked_refund_request_id = COALESCE($7::UUID, linked_refund_request_id),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          id,
          nextStatus,
          dto.inspectionStatus,
          dto.dispositionAction,
          notes.slice(0, 2000),
          actor.userId,
          linkedRefundId,
        ]
      );

      await this.recordReturnEventInTx(tx, {
        returnRequestId: id,
        orderId: String(ret.order_id),
        buyerTenantId: String(ret.buyer_tenant_id),
        farmerTenantId: String(ret.farmer_tenant_id),
        transporterTenantId: ret.transporter_tenant_id
          ? String(ret.transporter_tenant_id)
          : null,
        fromStatus: 'RETURN_DELIVERED',
        toStatus: nextStatus,
        eventType: 'RETURN_INSPECTED',
        actorRole: callerInfo.isPlatformAdmin && !isFarmer ? 'ADMIN' : 'FARMER',
        actorUserId: actor.userId,
        actorDisplayName: callerInfo.displayName,
        reasonText: notes,
        metadata: {
          inspectionStatus: dto.inspectionStatus,
          dispositionAction: dto.dispositionAction,
          linkedRefundId,
        },
      });

      return this.mapReturnRow(upd.rows[0]);
    });
  }

  // ==========================================================================
  // 5. LIVE ORDER CANCELLATION POLICY ENGINE (DERIVED FROM GC-09 + GC-11 STATE)
  // ==========================================================================

  public async getOrderCancellationEligibility(
    actor: RequestActorContext,
    orderId: string
  ): Promise<OrderCancellationEligibilityDto> {
    const id = this.assertUuid(orderId, 'orderId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActorInTx(tx, actor);
      const ordRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID LIMIT 1`,
        [id]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }

      const shipRes = await tx.query<{ shipment_status: string }>(
        `SELECT shipment_status FROM public.marketplace_shipments
         WHERE order_id = $1::UUID ORDER BY created_at DESC LIMIT 1`,
        [id]
      );
      const shipmentStatus = shipRes.rows[0]?.shipment_status ?? null;
      return this.evaluateCancellationPolicy(order, shipmentStatus);
    });
  }

  private evaluateCancellationPolicy(
    order: Record<string, unknown>,
    shipmentStatus: string | null
  ): OrderCancellationEligibilityDto {
    const orderStatus = String(order.order_status);
    const confirmedPaidPaise = this.toInt(order.paid_amount_paise, 0);
    const refundedPaise = this.toInt(order.refunded_amount_paise, 0);
    const refundableOnCancelPaise = Math.max(0, confirmedPaidPaise - refundedPaise);

    if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(orderStatus)) {
      return {
        orderId: String(order.id),
        orderReference: String(order.order_reference),
        orderStatus,
        shipmentStatus,
        stageCategory: 'TERMINAL_CANCELLED_OR_REJECTED',
        directCancellationAllowed: false,
        approvalRequiredCancellationAllowed: false,
        partialCancellationAllowed: false,
        disputeOrReturnRequired: false,
        confirmedPaidPaise,
        refundableOnCancelPaise,
        policyExplanation: `Order is already in terminal status (${orderStatus}).`,
      };
    }

    if (
      ['DELIVERED', 'COMPLETED'].includes(orderStatus) ||
      ['DELIVERED', 'COMPLETED', 'DELIVERY_PENDING_CONFIRMATION'].includes(
        shipmentStatus ?? ''
      )
    ) {
      return {
        orderId: String(order.id),
        orderReference: String(order.order_reference),
        orderStatus,
        shipmentStatus,
        stageCategory: 'POST_DELIVERY',
        directCancellationAllowed: false,
        approvalRequiredCancellationAllowed: false,
        partialCancellationAllowed: false,
        disputeOrReturnRequired: true,
        confirmedPaidPaise,
        refundableOnCancelPaise,
        policyExplanation:
          'Order has already been delivered. Post-delivery cancellation is blocked; open a Dispute or Return Request instead.',
      };
    }

    if (
      orderStatus === 'DISPATCHED' ||
      ['PICKED_UP', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'].includes(
        shipmentStatus ?? ''
      )
    ) {
      return {
        orderId: String(order.id),
        orderReference: String(order.order_reference),
        orderStatus,
        shipmentStatus,
        stageCategory: 'IN_TRANSIT_OR_DISPATCHED',
        directCancellationAllowed: false,
        approvalRequiredCancellationAllowed: false,
        partialCancellationAllowed: false,
        disputeOrReturnRequired: true,
        confirmedPaidPaise,
        refundableOnCancelPaise,
        policyExplanation:
          'Shipment has already been picked up or dispatched in transit. Direct cancellation is blocked; initiate a Dispute or Pre-Delivery Return review.',
      };
    }

    if (orderStatus === 'PENDING_FARMER_CONFIRMATION' || orderStatus === 'DRAFT') {
      return {
        orderId: String(order.id),
        orderReference: String(order.order_reference),
        orderStatus,
        shipmentStatus,
        stageCategory: 'PRE_FARMER_ACCEPTANCE',
        directCancellationAllowed: true,
        approvalRequiredCancellationAllowed: true,
        partialCancellationAllowed: true,
        disputeOrReturnRequired: false,
        confirmedPaidPaise,
        refundableOnCancelPaise,
        policyExplanation:
          'Order has not yet been accepted by the farmer. Full or partial pre-acceptance cancellation is allowed directly.',
      };
    }

    // CONFIRMED, PROCESSING, READY_FOR_PICKUP (before shipment pickup/dispatch)
    return {
      orderId: String(order.id),
      orderReference: String(order.order_reference),
      orderStatus,
      shipmentStatus,
      stageCategory: 'POST_ACCEPTANCE_PRE_DISPATCH',
      directCancellationAllowed: false,
      approvalRequiredCancellationAllowed: true,
      partialCancellationAllowed: true,
      disputeOrReturnRequired: false,
      confirmedPaidPaise,
      refundableOnCancelPaise,
      policyExplanation:
        'Order is accepted by farmer and not yet dispatched. Buyer may submit a controlled full or partial cancellation request for farmer approval; farmer may cancel directly.',
    };
  }

  public async executePolicyOrderCancellation(
    actor: RequestActorContext,
    orderId: string,
    dto: EvaluateOrderCancellationDto
  ): Promise<{
    readonly eligibility: OrderCancellationEligibilityDto;
    readonly cancellationRequestId: string;
    readonly requestStatus: 'PENDING' | 'APPROVED';
    readonly orderStatus: string;
    readonly cancellationScope: 'FULL' | 'PARTIAL';
    readonly cancelledQuantity: number;
    readonly linkedRefundRequestId: string | null;
    readonly idempotentReplay: boolean;
  }> {
    const id = this.assertUuid(orderId, 'orderId');
    const reason = (dto.reason ?? '').trim();
    if (reason.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_CANCELLATION_REASON_REQUIRED',
        title: 'Cancellation Reason Required',
        farmerFriendlyDetail: 'Please provide a clear reason (min 4 characters) for cancelling this order.',
      });
    }

    const scope: 'FULL' | 'PARTIAL' =
      dto.cancellationScope === 'PARTIAL' ? 'PARTIAL' : 'FULL';
    const idemKey =
      dto.idempotencyKey?.trim().slice(0, 120) ||
      `gc18-cancel-${id}-${scope}-${dto.cancelledQuantity ?? 'all'}`;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActorInTx(tx, actor);
      this.assertNotReadOnlyWorker(actorInfo, 'cancel an order');

      // Idempotent replay check
      const existingReq = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_order_cancellation_requests
         WHERE order_id = $1::UUID AND idempotency_key = $2 LIMIT 1`,
        [id, idemKey]
      );

      const ordRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Order not found.',
        });
      }

      const shipRes = await tx.query<{ id: string; shipment_status: string }>(
        `SELECT id, shipment_status FROM public.marketplace_shipments
         WHERE order_id = $1::UUID ORDER BY created_at DESC LIMIT 1`,
        [id]
      );
      const shipmentStatus = shipRes.rows[0]?.shipment_status ?? null;
      const eligibility = this.evaluateCancellationPolicy(order, shipmentStatus);

      if (existingReq.rows[0]) {
        const er = existingReq.rows[0];
        return {
          eligibility,
          cancellationRequestId: String(er.id),
          requestStatus: String(er.request_status) as 'PENDING' | 'APPROVED',
          orderStatus: String(order.order_status),
          cancellationScope: String(er.cancellation_scope) as 'FULL' | 'PARTIAL',
          cancelledQuantity: this.toNum(er.cancelled_quantity, this.toNum(order.quantity, 0)),
          linkedRefundRequestId: er.linked_refund_request_id
            ? String(er.linked_refund_request_id)
            : null,
          idempotentReplay: true,
        };
      }

      if (
        !eligibility.directCancellationAllowed &&
        !eligibility.approvalRequiredCancellationAllowed
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_CANCELLATION_BLOCKED_BY_ORDER_STAGE',
          title: 'Cancellation Not Permitted at Current Stage',
          farmerFriendlyDetail: eligibility.policyExplanation,
        });
      }

      const isFarmer = String(order.farmer_tenant_id) === actor.tenantId;
      const isBuyer = String(order.buyer_tenant_id) === actor.tenantId;
      if (!isFarmer && !isBuyer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_ORDER_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not a party to this order.',
        });
      }

      const orderQty = this.toNum(order.quantity, 0);
      const cancelledQty =
        scope === 'PARTIAL'
          ? this.toNum(dto.cancelledQuantity, 0)
          : orderQty;

      if (scope === 'PARTIAL' && (cancelledQty <= 0 || cancelledQty >= orderQty)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_PARTIAL_CANCEL_QTY',
          title: 'Invalid Partial Cancellation Quantity',
          farmerFriendlyDetail: `Partial cancellation quantity must be strictly between 0 and ${orderQty} ${String(order.unit)}.`,
        });
      }

      const executeImmediately =
        isFarmer || eligibility.stageCategory === 'PRE_FARMER_ACCEPTANCE';
      const cancelReqId = generateUuidV7();
      const rawCancelOrderPaise = this.toInt(order.total_order_paise, 0);
      const totalOrderPaise =
        rawCancelOrderPaise > 0
          ? rawCancelOrderPaise
          : Math.round(this.toNum(order.total_order_value_inr, 0) * 100);
      const proportionalRefundPaise =
        eligibility.refundableOnCancelPaise > 0
          ? Math.min(
              eligibility.refundableOnCancelPaise,
              scope === 'PARTIAL'
                ? Math.round((totalOrderPaise * cancelledQty) / Math.max(orderQty, 0.001))
                : eligibility.refundableOnCancelPaise
            )
          : 0;

      let linkedRefundId: string | null = null;
      let finalOrderStatus = String(order.order_status);

      if (executeImmediately && scope === 'FULL') {
        // Release GC-09 inventory atomically (exact-once idempotent release)
        await tx.query(
          `SELECT * FROM public.app_gc09_release_order_inventory(
             $1::UUID, 'CANCELLED', $2::UUID, $3::VARCHAR, $4::UUID, $5::VARCHAR,
             $6::TEXT, $7::VARCHAR, $8::UUID, FALSE
           )`,
          [
            id,
            actor.tenantId,
            isFarmer ? 'FARMER' : 'BUYER',
            actor.userId,
            actorInfo.displayName,
            reason,
            `gc18_cancel_${id}`,
            generateUuidV7(),
          ]
        );
        finalOrderStatus = 'CANCELLED';

        // If confirmed payment exists and refund requested, initiate GC-10 refund request
        if (dto.initiateRefundIfPaid !== false && proportionalRefundPaise > 0) {
          const initiated = await this.createLinkedGc10RefundInTx(tx, {
            orderId: id,
            amountPaise: proportionalRefundPaise,
            refundType: 'ORDER_CANCELLATION',
            reasonText: `Order ${String(order.order_reference)} cancelled: ${reason.slice(0, 200)}`,
            requestedByRole: isFarmer ? 'FARMER' : 'BUYER',
            requestedByUserId: actor.userId,
            requestedByDisplayName: actorInfo.displayName,
            clientRefundId: `gc18-cancel-${id}`.slice(0, 95),
          });
          linkedRefundId = initiated.refundRequestId;
        }
      } else if (executeImmediately && scope === 'PARTIAL') {
        // Safe pre-dispatch partial cancellation: record partial cancellation history + optional proportional refund request without deleting order
        await tx.query(
          `INSERT INTO public.marketplace_order_history (
             id, order_id, farmer_tenant_id, buyer_tenant_id,
             from_status, to_status, event_type, actor_role, actor_user_id,
             actor_display_name, reason_text, metadata_json
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID,
             $5, $5, 'PARTIAL_CANCELLATION_RECORDED', $6, $7::UUID,
             $8, $9, $10::JSONB
           )`,
          [
            generateUuidV7(),
            id,
            String(order.farmer_tenant_id),
            String(order.buyer_tenant_id),
            String(order.order_status),
            isFarmer ? 'FARMER' : 'BUYER',
            actor.userId,
            actorInfo.displayName,
            reason,
            JSON.stringify({
              cancelledQuantity: cancelledQty,
              originalQuantity: orderQty,
              proportionalRefundPaise,
            }),
          ]
        );
        if (dto.initiateRefundIfPaid !== false && proportionalRefundPaise > 0) {
          const initiated = await this.createLinkedGc10RefundInTx(tx, {
            orderId: id,
            amountPaise: proportionalRefundPaise,
            refundType: 'PARTIAL',
            reasonText: `Partial cancellation (${cancelledQty} ${String(order.unit)}) on ${String(order.order_reference)}: ${reason.slice(0, 180)}`,
            requestedByRole: isFarmer ? 'FARMER' : 'BUYER',
            requestedByUserId: actor.userId,
            requestedByDisplayName: actorInfo.displayName,
            clientRefundId: `gc18-pcancel-${id}-${cancelledQty}`.slice(0, 95),
          });
          linkedRefundId = initiated.refundRequestId;
        }
      }

      const reqStatus: 'PENDING' | 'APPROVED' = executeImmediately
        ? 'APPROVED'
        : 'PENDING';

      await tx.query(
        `INSERT INTO public.marketplace_order_cancellation_requests (
           id, order_id, farmer_tenant_id, buyer_tenant_id,
           requested_by_role, requested_by_user_id, requested_by_display_name,
           request_reason, request_status, decided_by_role, decided_by_user_id,
           decision_notes, decided_at,
           cancellation_scope, cancelled_quantity, order_stage_at_request,
           shipment_stage_at_request, refund_amount_paise, linked_refund_request_id,
           idempotency_key
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, $6::UUID, $7,
           $8, $9, $10, $11::UUID,
           $12, $13::TIMESTAMPTZ,
           $14, $15, $16,
           $17, $18, $19::UUID,
           $20
         )`,
        [
          cancelReqId,
          id,
          String(order.farmer_tenant_id),
          String(order.buyer_tenant_id),
          isFarmer ? 'FARMER' : 'BUYER',
          actor.userId,
          actorInfo.displayName,
          reason,
          reqStatus,
          executeImmediately ? (isFarmer ? 'FARMER' : 'BUYER') : null,
          executeImmediately ? actor.userId : null,
          executeImmediately ? reason : null,
          executeImmediately ? new Date().toISOString() : null,
          scope,
          cancelledQty,
          String(order.order_status),
          shipmentStatus,
          proportionalRefundPaise > 0 ? proportionalRefundPaise : null,
          linkedRefundId,
          idemKey,
        ]
      );

      return {
        eligibility,
        cancellationRequestId: cancelReqId,
        requestStatus: reqStatus,
        orderStatus: finalOrderStatus,
        cancellationScope: scope,
        cancelledQuantity: cancelledQty,
        linkedRefundRequestId: linkedRefundId,
        idempotentReplay: false,
      };
    });
  }

  // ==========================================================================
  // 6. GC-10 FINANCIAL REFUND INTEGRATION (ZERO DUPLICATE REFUND LEDGER)
  // ==========================================================================

  private async createLinkedGc10RefundInTx(
    tx: TenantTransactionClient,
    params: {
      readonly orderId: string;
      readonly amountPaise: number;
      readonly refundType: 'FULL' | 'PARTIAL' | 'ORDER_CANCELLATION' | 'DISPUTE_APPROVED';
      readonly reasonText: string;
      readonly requestedByRole: 'BUYER' | 'FARMER' | 'ADMIN';
      readonly requestedByUserId: string;
      readonly requestedByDisplayName: string;
      readonly clientRefundId: string;
    }
  ): Promise<{ readonly refundRequestId: string; readonly refundReference: string; readonly replayed: boolean }> {
    if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_REFUND_AMOUNT',
        title: 'Invalid Refund Amount',
        farmerFriendlyDetail: 'Refund amount must be a positive integer in paise.',
      });
    }

    // Idempotency check on existing GC-10 table
    const existing = await tx.query<{ id: string; refund_reference: string }>(
      `SELECT id, refund_reference FROM public.marketplace_refund_requests
       WHERE order_id = $1::UUID AND client_refund_id = $2 LIMIT 1`,
      [params.orderId, params.clientRefundId]
    );
    if (existing.rows[0]) {
      return {
        refundRequestId: existing.rows[0].id,
        refundReference: existing.rows[0].refund_reference,
        replayed: true,
      };
    }

    // Lock order & verify confirmed payment exists (REJECT unconfirmed/failed/unpaid!)
    const ordRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.marketplace_orders WHERE id = $1::UUID FOR UPDATE`,
      [params.orderId]
    );
    const order = ordRes.rows[0];
    if (!order) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_ORDER_NOT_FOUND',
        title: 'Order Not Found',
        farmerFriendlyDetail: 'Linked order not found.',
      });
    }

    const payRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.marketplace_payment_transactions
       WHERE order_id = $1::UUID
         AND transaction_status IN ('PAYMENT_SUCCESS', 'PARTIALLY_REFUNDED')
       ORDER BY confirmed_at DESC NULLS LAST, created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [params.orderId]
    );
    const payment = payRes.rows[0];
    if (!payment) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_REFUND_REQUIRES_CONFIRMED_PAYMENT',
        title: 'Confirmed Payment Required for Refund',
        farmerFriendlyDetail:
          'Refunds can only be issued against a confirmed successful payment. No confirmed payment exists for this order.',
      });
    }

    // Enforce cumulative over-refund prevention (completed + pending/approved refunds <= confirmed paid amount)
    const sumRes = await tx.query<{ committed_paise: string }>(
      `SELECT COALESCE(SUM(
         CASE
           WHEN refund_status IN ('REFUNDED', 'PARTIALLY_REFUNDED') THEN COALESCE(approved_amount_paise, requested_amount_paise)
           WHEN refund_status IN ('REFUND_PENDING', 'APPROVED', 'PROCESSING') THEN COALESCE(approved_amount_paise, requested_amount_paise)
           ELSE 0
         END
       ), 0)::TEXT AS committed_paise
       FROM public.marketplace_refund_requests
       WHERE payment_transaction_id = $1::UUID`,
      [payment.id]
    );
    const grossPaidPaise = this.toInt(payment.gross_amount_paise, 0);
    const alreadyCommitted = this.toInt(sumRes.rows[0]?.committed_paise, 0);
    const remainingRefundable = Math.max(0, grossPaidPaise - alreadyCommitted);

    if (params.amountPaise > remainingRefundable) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_OVER_REFUND_REJECTED',
        title: 'Refund Exceeds Confirmed Paid Balance',
        farmerFriendlyDetail: `Requested refund (${this.formatInr(params.amountPaise)}) exceeds remaining refundable confirmed payment (${this.formatInr(remainingRefundable)}).`,
      });
    }

    const refundId = generateUuidV7();
    const suffix = refundId.replace(/-/g, '').slice(-6).toUpperCase();
    const refundReference = `RFD-${new Date().getUTCFullYear()}-${suffix}`;
    const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'RFD', refundId);

    await tx.query(
      `INSERT INTO public.marketplace_refund_requests (
         id, refund_reference, public_display_id, client_refund_id,
         order_id, order_reference, payment_transaction_id,
         buyer_tenant_id, farmer_tenant_id, refund_type,
         requested_amount_paise, currency_code, refund_status, reason_text,
         requested_by_role, requested_by_user_id, requested_by_display_name
       ) VALUES (
         $1::UUID, $2, $3, $4,
         $5::UUID, $6, $7::UUID,
         $8::UUID, $9::UUID, $10,
         $11, 'INR', 'REFUND_PENDING', $12,
         $13, $14::UUID, $15
       )`,
      [
        refundId,
        refundReference,
        publicDisplayId,
        params.clientRefundId,
        order.id,
        String(order.order_reference),
        payment.id,
        String(order.buyer_tenant_id),
        String(order.farmer_tenant_id),
        params.refundType,
        params.amountPaise,
        params.reasonText.slice(0, 1000),
        params.requestedByRole,
        params.requestedByUserId,
        params.requestedByDisplayName,
      ]
    );

    await tx.query(
      `UPDATE public.marketplace_orders
       SET financial_status = 'REFUND_PENDING', updated_at = clock_timestamp()
       WHERE id = $1::UUID`,
      [order.id]
    );

    return { refundRequestId: refundId, refundReference, replayed: false };
  }

  // ==========================================================================
  // 7. RESTRICTED PLATFORM ADMINISTRATOR DISPUTE CONSOLE
  //    (NEVER exposes tenant farm, parcel, plot, crop, or harvest records!)
  // ==========================================================================

  public async adminListDisputes(
    actor: RequestActorContext,
    filters?: {
      readonly status?: string;
      readonly category?: string;
      readonly severity?: string;
      readonly minAgeHours?: number;
      readonly limit?: number;
      readonly offset?: number;
    }
  ): Promise<{
    readonly disputes: readonly DisputeSummaryDto[];
    readonly slaSummary: AdminDisputeSlaSummaryDto;
  }> {
    await this.requirePlatformAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const [listRes, slaRes] = await Promise.all([
        tx.query<Record<string, unknown>>(
          `SELECT * FROM public.app_gc18_admin_list_disputes($1, $2, $3, $4, $5, $6)`,
          [
            filters?.status?.trim() || null,
            filters?.category?.trim() || null,
            filters?.severity?.trim() || null,
            filters?.minAgeHours !== undefined ? Math.max(0, Math.trunc(filters.minAgeHours)) : null,
            filters?.limit ?? 50,
            filters?.offset ?? 0,
          ]
        ),
        tx.query<{ summary: Record<string, unknown> }>(
          `SELECT public.app_gc18_admin_sla_summary() AS summary`
        ),
      ]);

      const rawSla = slaRes.rows[0]?.summary ?? {};
      return {
        disputes: listRes.rows.map((r) => this.mapDisputeSummary(r)),
        slaSummary: {
          totalDisputes: this.toInt(rawSla.totalDisputes, 0),
          openDisputes: this.toInt(rawSla.openDisputes, 0),
          escalatedDisputes: this.toInt(rawSla.escalatedDisputes, 0),
          resolvedDisputes: this.toInt(rawSla.resolvedDisputes, 0),
          rejectedDisputes: this.toInt(rawSla.rejectedDisputes, 0),
          slaBreachedCount: this.toInt(rawSla.slaBreachedCount, 0),
          farmerResponseOverdueCount: this.toInt(rawSla.farmerResponseOverdueCount, 0),
          pendingReturnsCount: this.toInt(rawSla.pendingReturnsCount, 0),
          byCategory: Array.isArray(rawSla.byCategory)
            ? (rawSla.byCategory as { category: string; count: number }[])
            : [],
          bySeverity: Array.isArray(rawSla.bySeverity)
            ? (rawSla.bySeverity as { severity: string; count: number }[])
            : [],
          sandboxModeEnforced: !isPaymentLiveModeEnabled(process.env),
        },
      };
    });
  }

  public async adminGetDisputeDetail(
    actor: RequestActorContext,
    disputeId: string
  ): Promise<DisputeDetailDto> {
    await this.requirePlatformAdmin(actor);
    const id = this.assertUuid(disputeId, 'disputeId');
    const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      tx.query<{ farmer_tenant_id: string }>(
        `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
        [id]
      )
    );
    const farmerTenantId = resolved.rows[0]?.farmer_tenant_id;
    if (!farmerTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DISPUTE_NOT_FOUND',
        title: 'Dispute Not Found',
        farmerFriendlyDetail: 'Dispute not found.',
      });
    }

    return this.db.withTenantTransaction(farmerTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID LIMIT 1`,
        [id]
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_DISPUTE_NOT_FOUND',
          title: 'Dispute Not Found',
          farmerFriendlyDetail: 'Dispute not found.',
        });
      }
      return this.hydrateDisputeDetailInTx(tx, res.rows[0], false);
    });
  }

  public async adminRequestAdditionalInfo(
    actor: RequestActorContext,
    disputeId: string,
    dto: AdminRequestDisputeInfoDto
  ): Promise<DisputeDetailDto> {
    const adminInfo = await this.requirePlatformAdmin(actor);
    const id = this.assertUuid(disputeId, 'disputeId');
    const message = (dto.message ?? '').trim();
    if (message.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_ADMIN_MESSAGE_REQUIRED',
        title: 'Instructions Required',
        farmerFriendlyDetail: 'Please specify what additional information or evidence is required.',
      });
    }

    const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      tx.query<{ farmer_tenant_id: string }>(
        `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
        [id]
      )
    );
    const farmerTenantId = resolved.rows[0]?.farmer_tenant_id;
    if (!farmerTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DISPUTE_NOT_FOUND',
        title: 'Dispute Not Found',
        farmerFriendlyDetail: 'Dispute not found.',
      });
    }

    const notifications: PendingNotification[] = [];

    const detail = await this.db.withTenantTransaction(farmerTenantId, async (tx) => {
      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const dispute = dRes.rows[0];
      const currentStatus = String(dispute.dispute_status) as DisputeStatus;
      const nextStatus: DisputeStatus =
        dto.targetParty === 'BUYER'
          ? 'AWAITING_BUYER_RESPONSE'
          : 'AWAITING_FARMER_RESPONSE';
      this.assertValidDisputeTransition(currentStatus, nextStatus);

      const hours = Math.max(12, Math.min(168, dto.responseWindowHours ?? 48));
      const dueIso = new Date(Date.now() + hours * 3600 * 1000).toISOString();

      await tx.query(
        `INSERT INTO public.marketplace_dispute_messages (
           id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
           sender_role, sender_user_id, sender_display_name, response_action,
           message_text, metadata_json
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           'ADMIN', $6::UUID, $7, 'ADMIN_REQUEST_INFO',
           $8, $9::JSONB
         )`,
        [
          generateUuidV7(),
          id,
          String(dispute.order_id),
          String(dispute.buyer_tenant_id),
          String(dispute.farmer_tenant_id),
          actor.userId,
          adminInfo.displayName,
          message,
          JSON.stringify({ targetParty: dto.targetParty, dueIso }),
        ]
      );

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_disputes
         SET dispute_status = $2::VARCHAR,
             buyer_response_due_at = CASE WHEN $3::VARCHAR = 'BUYER' THEN $4::TIMESTAMPTZ ELSE buyer_response_due_at END,
             farmer_response_due_at = CASE WHEN $3::VARCHAR = 'FARMER' THEN $4::TIMESTAMPTZ ELSE farmer_response_due_at END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [id, nextStatus, dto.targetParty, dueIso]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: currentStatus,
        toStatus: nextStatus,
        eventType: 'ADMIN_EVIDENCE_REQUESTED',
        actorRole: 'ADMIN',
        actorUserId: actor.userId,
        actorDisplayName: adminInfo.displayName,
        reasonText: message,
      });

      notifications.push({
        recipientTenantId:
          dto.targetParty === 'BUYER'
            ? String(dispute.buyer_tenant_id)
            : String(dispute.farmer_tenant_id),
        recipientUserId:
          dto.targetParty === 'BUYER'
            ? String(dispute.buyer_user_id)
            : String(dispute.farmer_user_id),
        recipientRole: dto.targetParty,
        notificationType: 'DISPUTE_EVIDENCE_REQUESTED',
        entityType: 'MARKETPLACE_DISPUTE',
        entityId: id,
        localizedTitle: {
          en: `Additional Evidence Needed (${String(dispute.dispute_code)})`,
          hi: `अतिरिक्त साक्ष्य आवश्यक (${String(dispute.dispute_code)})`,
          mr: `अतिरिक्त पुरावा आवश्यक (${String(dispute.dispute_code)})`,
        },
        localizedBody: {
          en: `Dispute moderator requested additional details on ${String(dispute.dispute_code)}: ${message}`,
          hi: `विवाद मॉडरेटर ने ${String(dispute.dispute_code)} के लिए अतिरिक्त विवरण माँगा है: ${message}`,
          mr: `तक्रार नियंत्रकाने ${String(dispute.dispute_code)} साठी अतिरिक्त माहिती मागितली आहे: ${message}`,
        },
        dedupKey: `gc18_evd_req_${id}_${dto.targetParty}_${Date.now()}`,
      });

      return this.hydrateDisputeDetailInTx(tx, upd.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async adminEscalateDispute(
    actor: RequestActorContext,
    disputeId: string,
    dto: AdminEscalateDisputeDto
  ): Promise<DisputeDetailDto> {
    const adminInfo = await this.requirePlatformAdmin(actor);
    const id = this.assertUuid(disputeId, 'disputeId');
    const reason = (dto.reason ?? '').trim();
    if (reason.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_ESCALATION_REASON_REQUIRED',
        title: 'Escalation Reason Required',
        farmerFriendlyDetail: 'Please provide a clear reason for escalating this dispute.',
      });
    }

    const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      tx.query<{ farmer_tenant_id: string }>(
        `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
        [id]
      )
    );
    const farmerTenantId = resolved.rows[0]?.farmer_tenant_id;
    if (!farmerTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DISPUTE_NOT_FOUND',
        title: 'Dispute Not Found',
        farmerFriendlyDetail: 'Dispute not found.',
      });
    }

    const notifications: PendingNotification[] = [];

    const detail = await this.db.withTenantTransaction(farmerTenantId, async (tx) => {
      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const dispute = dRes.rows[0];
      const currentStatus = String(dispute.dispute_status) as DisputeStatus;
      this.assertValidDisputeTransition(currentStatus, 'ESCALATED');

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_disputes
         SET dispute_status = 'ESCALATED',
             severity = COALESCE($2, severity),
             escalated_at = clock_timestamp(),
             escalation_reason = $3,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [id, dto.severity ?? null, reason]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: currentStatus,
        toStatus: 'ESCALATED',
        eventType: 'ADMIN_ESCALATED',
        actorRole: 'ADMIN',
        actorUserId: actor.userId,
        actorDisplayName: adminInfo.displayName,
        reasonText: reason,
      });

      for (const party of [
        {
          tenantId: String(dispute.buyer_tenant_id),
          userId: String(dispute.buyer_user_id),
          role: 'BUYER' as const,
        },
        {
          tenantId: String(dispute.farmer_tenant_id),
          userId: String(dispute.farmer_user_id),
          role: 'FARMER' as const,
        },
      ]) {
        notifications.push({
          recipientTenantId: party.tenantId,
          recipientUserId: party.userId,
          recipientRole: party.role,
          notificationType: 'DISPUTE_ESCALATED',
          entityType: 'MARKETPLACE_DISPUTE',
          entityId: id,
          localizedTitle: {
            en: `Dispute Escalated (${String(dispute.dispute_code)})`,
            hi: `विवाद एस्केलेट किया गया (${String(dispute.dispute_code)})`,
            mr: `तक्रार वरिष्ठ पातळीवर पाठवली (${String(dispute.dispute_code)})`,
          },
          localizedBody: {
            en: `Dispute ${String(dispute.dispute_code)} was escalated for senior review: ${reason}`,
            hi: `विवाद ${String(dispute.dispute_code)} वरिष्ठ समीक्षा हेतु एस्केलेट किया गया है: ${reason}`,
            mr: `तक्रार ${String(dispute.dispute_code)} वरिष्ठ पुनरावलोकनासाठी पाठवली आहे: ${reason}`,
          },
          dedupKey: `gc18_esc_${id}_${party.role}`,
        });
      }

      return this.hydrateDisputeDetailInTx(tx, upd.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async adminDecideDispute(
    actor: RequestActorContext,
    disputeId: string,
    dto: AdminDecideDisputeDto
  ): Promise<DisputeDetailDto> {
    const adminInfo = await this.requirePlatformAdmin(actor);
    const id = this.assertUuid(disputeId, 'disputeId');
    const decisionNotes = (dto.decisionNotes ?? '').trim();
    if (decisionNotes.length < 5) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_DECISION_NOTES_REQUIRED',
        title: 'Reasoned Decision Notes Required',
        farmerFriendlyDetail:
          'Platform Administrators must record a clear, reasoned explanation (min 5 characters) for every dispute decision.',
      });
    }

    const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      tx.query<{ farmer_tenant_id: string }>(
        `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
        [id]
      )
    );
    const farmerTenantId = resolved.rows[0]?.farmer_tenant_id;
    if (!farmerTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DISPUTE_NOT_FOUND',
        title: 'Dispute Not Found',
        farmerFriendlyDetail: 'Dispute not found.',
      });
    }

    const idemKey =
      dto.idempotencyKey?.trim().slice(0, 120) ||
      `admin-dec-${id}-${dto.decision}-${dto.approvedRefundPaise ?? 0}`;

    const notifications: PendingNotification[] = [];
    let createdRefundIdToExecute: string | null = null;
    let refundApprovedAmountPaise = 0;

    const detail = await this.db.withTenantTransaction(farmerTenantId, async (tx) => {
      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const dispute = dRes.rows[0];
      const currentStatus = String(dispute.dispute_status) as DisputeStatus;

      // Idempotent replay if same decision key already recorded
      const dupRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_dispute_resolutions
         WHERE dispute_id = $1::UUID AND idempotency_key = $2 LIMIT 1`,
        [id, idemKey]
      );
      if (dupRes.rows[0]) {
        return this.hydrateDisputeDetailInTx(tx, dispute, true);
      }

      const nextStatus: DisputeStatus =
        dto.decision === 'RESOLVE' ? 'RESOLVED' : 'REJECTED';
      this.assertValidDisputeTransition(currentStatus, nextStatus);

      const approvedRefundPaise =
        dto.decision === 'RESOLVE' &&
        dto.approvedRefundPaise !== undefined &&
        dto.approvedRefundPaise !== null
          ? Math.trunc(dto.approvedRefundPaise)
          : 0;
      if (!Number.isInteger(approvedRefundPaise) || approvedRefundPaise < 0) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_REFUND_AMOUNT',
          title: 'Invalid Refund Amount',
          farmerFriendlyDetail: 'Approved refund must be a non-negative integer in paise.',
        });
      }

      let linkedRefundRequestId: string | null = dispute.linked_refund_request_id
        ? String(dispute.linked_refund_request_id)
        : null;

      if (dto.decision === 'RESOLVE' && approvedRefundPaise > 0) {
        const initiated = await this.createLinkedGc10RefundInTx(tx, {
          orderId: String(dispute.order_id),
          amountPaise: approvedRefundPaise,
          refundType: 'DISPUTE_APPROVED',
          reasonText: `Admin dispute decision (${String(dispute.dispute_code)}): ${decisionNotes.slice(0, 200)}`,
          requestedByRole: 'ADMIN',
          requestedByUserId: actor.userId,
          requestedByDisplayName: adminInfo.displayName,
          clientRefundId: `gc18-adm-${id}-${idemKey}`.slice(0, 95),
        });
        linkedRefundRequestId = initiated.refundRequestId;
        if (dto.executeRefundImmediately) {
          createdRefundIdToExecute = initiated.refundRequestId;
          refundApprovedAmountPaise = approvedRefundPaise;
        }
      }

      await tx.query(
        `INSERT INTO public.marketplace_dispute_resolutions (
           id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
           idempotency_key, proposed_by_role, proposed_by_user_id,
           proposed_by_display_name, resolution_type, proposed_refund_paise,
           currency_code, requires_return, resolution_terms, proposal_status,
           decided_by_role, decided_by_user_id, decision_notes,
           linked_refund_request_id, decided_at
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           $6, 'ADMIN', $7::UUID,
           $8, $9, $10,
           'INR', FALSE, $11, 'ADMIN_DECIDED',
           'ADMIN', $7::UUID, $11,
           $12::UUID, clock_timestamp()
         )`,
        [
          generateUuidV7(),
          id,
          String(dispute.order_id),
          String(dispute.buyer_tenant_id),
          String(dispute.farmer_tenant_id),
          idemKey,
          actor.userId,
          adminInfo.displayName,
          dto.resolutionType,
          approvedRefundPaise,
          decisionNotes,
          linkedRefundRequestId,
        ]
      );

      await tx.query(
        `INSERT INTO public.marketplace_dispute_messages (
           id, dispute_id, order_id, buyer_tenant_id, farmer_tenant_id,
           sender_role, sender_user_id, sender_display_name, response_action,
           message_text, metadata_json
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           'ADMIN', $6::UUID, $7, 'ADMIN_DECISION',
           $8, $9::JSONB
         )`,
        [
          generateUuidV7(),
          id,
          String(dispute.order_id),
          String(dispute.buyer_tenant_id),
          String(dispute.farmer_tenant_id),
          actor.userId,
          adminInfo.displayName,
          decisionNotes,
          JSON.stringify({
            decision: dto.decision,
            resolutionType: dto.resolutionType,
            approvedRefundPaise,
            linkedRefundRequestId,
          }),
        ]
      );

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_disputes
         SET dispute_status = $2,
             approved_refund_paise = $3,
             linked_refund_request_id = COALESCE($4::UUID, linked_refund_request_id),
             resolution_summary = $5,
             decided_by_role = 'ADMIN',
             decided_by_user_id = $6::UUID,
             resolved_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [
          id,
          nextStatus,
          approvedRefundPaise,
          linkedRefundRequestId,
          decisionNotes,
          actor.userId,
        ]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: currentStatus,
        toStatus: nextStatus,
        eventType: nextStatus === 'RESOLVED' ? 'ADMIN_RESOLVED' : 'ADMIN_REJECTED',
        actorRole: 'ADMIN',
        actorUserId: actor.userId,
        actorDisplayName: adminInfo.displayName,
        reasonText: decisionNotes,
        metadata: { approvedRefundPaise, linkedRefundRequestId },
      });

      for (const party of [
        {
          tenantId: String(dispute.buyer_tenant_id),
          userId: String(dispute.buyer_user_id),
          role: 'BUYER' as const,
        },
        {
          tenantId: String(dispute.farmer_tenant_id),
          userId: String(dispute.farmer_user_id),
          role: 'FARMER' as const,
        },
      ]) {
        notifications.push({
          recipientTenantId: party.tenantId,
          recipientUserId: party.userId,
          recipientRole: party.role,
          notificationType: 'DISPUTE_RESOLUTION_DECIDED',
          entityType: 'MARKETPLACE_DISPUTE',
          entityId: id,
          localizedTitle: {
            en: `Dispute Decision Issued (${String(dispute.dispute_code)})`,
            hi: `विवाद निर्णय जारी (${String(dispute.dispute_code)})`,
            mr: `तक्रार निर्णय जाहीर (${String(dispute.dispute_code)})`,
          },
          localizedBody: {
            en: `Admin decided dispute ${String(dispute.dispute_code)} as ${nextStatus}. ${decisionNotes}`,
            hi: `प्रशासक ने विवाद ${String(dispute.dispute_code)} पर ${nextStatus} निर्णय दिया है। ${decisionNotes}`,
            mr: `प्रशासकाने तक्रार ${String(dispute.dispute_code)} वर ${nextStatus} निर्णय दिला आहे. ${decisionNotes}`,
          },
          dedupKey: `gc18_adm_dec_${id}_${party.role}`,
        });
      }

      return this.hydrateDisputeDetailInTx(tx, upd.rows[0], false);
    });

    // Execute sandbox GC-10 refund approval + completion cleanly via FinancialManagementService
    if (createdRefundIdToExecute && refundApprovedAmountPaise > 0) {
      await this.financialService.approveRefundRequest(
        actor,
        createdRefundIdToExecute,
        {
          approvedAmountPaise: refundApprovedAmountPaise,
          decisionNotes: `GC-18 Dispute ${detail.dispute.disputeCode}: ${decisionNotes}`,
        }
      );
      await this.financialService.completeRefundRequest(
        actor,
        createdRefundIdToExecute,
        {
          idempotencyKey: `gc18-rfd-exec-${createdRefundIdToExecute}`,
        }
      );

      notifications.push({
        recipientTenantId: detail.dispute.buyerTenantId,
        recipientUserId: actor.userId,
        recipientRole: 'BUYER',
        notificationType: 'DISPUTE_REFUND_COMPLETED_OR_FAILED',
        entityType: 'MARKETPLACE_DISPUTE',
        entityId: id,
        localizedTitle: {
          en: `Dispute Refund Completed (${detail.dispute.disputeCode})`,
          hi: `विवाद रिफंड पूर्ण (${detail.dispute.disputeCode})`,
          mr: `तक्रार परतावा पूर्ण (${detail.dispute.disputeCode})`,
        },
        localizedBody: {
          en: `Sandbox refund of ${this.formatInr(refundApprovedAmountPaise)} completed for dispute ${detail.dispute.disputeCode}.`,
          hi: `विवाद ${detail.dispute.disputeCode} के लिए ${this.formatInr(refundApprovedAmountPaise)} का सैंडबॉक्स रिफंड पूर्ण हुआ।`,
          mr: `तक्रार ${detail.dispute.disputeCode} साठी ${this.formatInr(refundApprovedAmountPaise)} चा सँडबॉक्स परतावा पूर्ण झाला.`,
        },
        dedupKey: `gc18_rfd_done_${createdRefundIdToExecute}`,
      });

      await this.emitNotifications(notifications);
      return this.adminGetDisputeDetail(actor, id);
    }

    await this.emitNotifications(notifications);
    return detail;
  }

  public async adminCloseDispute(
    actor: RequestActorContext,
    disputeId: string,
    dto: AdminCloseDisputeDto
  ): Promise<DisputeDetailDto> {
    const adminInfo = await this.requirePlatformAdmin(actor);
    const id = this.assertUuid(disputeId, 'disputeId');
    const closingNotes = (dto.closingNotes ?? '').trim() || 'Dispute closed after resolution.';

    const resolved = await this.db.withTenantTransaction(actor.tenantId, (tx) =>
      tx.query<{ farmer_tenant_id: string }>(
        `SELECT farmer_tenant_id FROM public.app_gc18_admin_resolve_dispute_tenants($1::UUID)`,
        [id]
      )
    );
    const farmerTenantId = resolved.rows[0]?.farmer_tenant_id;
    if (!farmerTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DISPUTE_NOT_FOUND',
        title: 'Dispute Not Found',
        farmerFriendlyDetail: 'Dispute not found.',
      });
    }

    const notifications: PendingNotification[] = [];

    const detail = await this.db.withTenantTransaction(farmerTenantId, async (tx) => {
      const dRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_disputes WHERE id = $1::UUID FOR UPDATE`,
        [id]
      );
      const dispute = dRes.rows[0];
      const currentStatus = String(dispute.dispute_status) as DisputeStatus;
      this.assertValidDisputeTransition(currentStatus, 'CLOSED');

      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_disputes
         SET dispute_status = 'CLOSED',
             closed_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1::UUID
         RETURNING *`,
        [id]
      );

      await this.recordDisputeEventInTx(tx, {
        disputeId: id,
        orderId: String(dispute.order_id),
        buyerTenantId: String(dispute.buyer_tenant_id),
        farmerTenantId: String(dispute.farmer_tenant_id),
        fromStatus: currentStatus,
        toStatus: 'CLOSED',
        eventType: 'DISPUTE_CLOSED',
        actorRole: 'ADMIN',
        actorUserId: actor.userId,
        actorDisplayName: adminInfo.displayName,
        reasonText: closingNotes,
      });

      notifications.push({
        recipientTenantId: String(dispute.buyer_tenant_id),
        recipientUserId: String(dispute.buyer_user_id),
        recipientRole: 'BUYER',
        notificationType: 'DISPUTE_CLOSED',
        entityType: 'MARKETPLACE_DISPUTE',
        entityId: id,
        localizedTitle: {
          en: `Dispute Closed (${String(dispute.dispute_code)})`,
          hi: `विवाद बंद हुआ (${String(dispute.dispute_code)})`,
          mr: `तक्रार बंद झाली (${String(dispute.dispute_code)})`,
        },
        localizedBody: {
          en: `Dispute ${String(dispute.dispute_code)} has been officially closed. ${closingNotes}`,
          hi: `विवाद ${String(dispute.dispute_code)} आधिकारिक रूप से बंद कर दिया गया है।`,
          mr: `तक्रार ${String(dispute.dispute_code)} अधिकृतपणे बंद केली आहे.`,
        },
        dedupKey: `gc18_closed_buyer_${id}`,
      });

      return this.hydrateDisputeDetailInTx(tx, upd.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }
}
