import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { throwFarmerDomainError } from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminFinanceDashboardDto,
  ApproveRefundRequestDto,
  ApproveSettlementBatchRequestDto,
  BuyerFinanceDashboardDto,
  CommissionCalculationType,
  CommissionEntryDto,
  CommissionPolicyDto,
  CommissionScopeType,
  CompleteRefundRequestDto,
  ConfirmPaymentRequestDto,
  CreateRefundRequestDto,
  CreateSettlementBatchRequestDto,
  FailPaymentRequestDto,
  FarmerFinanceDashboardDto,
  FarmerPayableDto,
  FarmerPayableStatus,
  FarmerPayoutAccountDto,
  InitiatePaymentRequestDto,
  OrderFinancialStatus,
  PaymentEventDto,
  PaymentExecutionMode,
  PaymentListResponseDto,
  PaymentMethodType,
  PaymentProviderType,
  PaymentReconciliationDto,
  PaymentReconciliationStatus,
  PaymentStageType,
  PaymentTransactionDetailDto,
  PaymentTransactionStatus,
  PayoutAccountVerificationStatus,
  PayoutMethodType,
  ProcessSettlementBatchRequestDto,
  ReconcilePaymentRequestDto,
  RefundRequestDetailDto,
  RefundRequestStatus,
  RefundTransactionDto,
  RefundType,
  RejectRefundRequestDto,
  SettlementBatchDetailDto,
  SettlementBatchStatus,
  SettlementEventDto,
  SettlementItemDto,
  SettlementPayoutProvider,
  TogglePayableHoldRequestDto,
  UpsertCommissionPolicyRequestDto,
  UpsertFarmerPayoutAccountRequestDto,
  VerifyFarmerPayoutAccountRequestDto,
} from '../dto/financial-management.dto';
import {
  computePayoutAccountFingerprint,
  encryptSensitivePayoutPayloadWithMeta,
  getFinancialActivationGateStatus,
  maskBankAccountNumber,
  maskUpiId,
  PaymentProviderRegistry,
} from '../finance/payment-provider.adapter';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,31}$/;

const PAYABLE_ORDER_STATUSES = new Set([
  'CONFIRMED',
  'PROCESSING',
  'READY_FOR_PICKUP',
  'DISPATCHED',
  'DELIVERED',
  'COMPLETED',
]);

const SETTLEMENT_ELIGIBLE_ORDER_STATUSES = new Set(['DELIVERED', 'COMPLETED']);

const SCOPE_PRECEDENCE: Readonly<Record<CommissionScopeType, number>> = {
  PROMOTIONAL_WAIVER: 1,
  FARMER_SPECIFIC: 2,
  BUYER_SPECIFIC: 3,
  PRODUCT_CROP: 4,
  CATEGORY: 5,
  GLOBAL_DEFAULT: 6,
};

interface OrderRow {
  [key: string]: unknown;
  id: string;
  order_reference: string;
  farmer_tenant_id: string;
  farmer_user_id: string;
  buyer_tenant_id: string;
  buyer_profile_id: string;
  buyer_user_id: string;
  crop_name: string;
  listing_id: string;
  total_order_value_inr: string | number;
  total_order_paise: string | number;
  paid_amount_paise: string | number;
  refunded_amount_paise: string | number;
  commission_amount_paise: string | number;
  farmer_net_payable_paise: string | number;
  settled_amount_paise: string | number;
  order_status: string;
  financial_status: string;
}

interface PaymentRow {
  [key: string]: unknown;
  id: string;
  payment_reference: string;
  public_display_id: string;
  client_payment_id: string;
  order_id: string;
  order_reference: string;
  buyer_tenant_id: string;
  buyer_profile_id: string;
  buyer_user_id: string;
  farmer_tenant_id: string;
  payment_provider: PaymentProviderType;
  payment_mode: PaymentExecutionMode;
  payment_method: PaymentMethodType;
  payment_stage: PaymentStageType;
  gross_amount_paise: string | number;
  currency_code: string;
  transaction_status: PaymentTransactionStatus;
  reconciliation_status: PaymentReconciliationStatus;
  gateway_reference: string | null;
  callback_idempotency_key: string | null;
  provider_intent_id: string | null;
  provider_order_id?: string | null;
  provider_fee_paise?: string | number;
  provider_tax_paise?: string | number;
  net_settlement_paise?: string | number | null;
  provider_settlement_ref?: string | null;
  provider_settlement_at?: string | Date | null;
  checkout_payload_json?: Record<string, unknown>;
  expires_at?: string | Date | null;
  manual_evidence_reference: string | null;
  failure_reason: string | null;
  payment_notes: string | null;
  initiated_at: string | Date;
  confirmed_at: string | Date | null;
  failed_at: string | Date | null;
  reconciled_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  version: number;
}

interface PaymentEventRow {
  [key: string]: unknown;
  id: string;
  payment_transaction_id: string;
  from_status: string | null;
  to_status: string;
  event_type: string;
  idempotency_key: string | null;
  actor_role: 'BUYER' | 'FARMER' | 'ADMIN' | 'PROVIDER' | 'SYSTEM';
  actor_display_name: string;
  reason_text: string | null;
  provider_payload_json: Record<string, unknown>;
  created_at: string | Date;
}

interface PaymentReconciliationRow {
  [key: string]: unknown;
  id: string;
  payment_transaction_id: string;
  expected_amount_paise: string | number;
  settled_provider_amount_paise: string | number;
  variance_paise: string | number;
  provider_fee_paise?: string | number;
  provider_tax_paise?: string | number;
  net_settlement_paise?: string | number | null;
  gateway_settlement_reference: string | null;
  provider_settlement_at?: string | Date | null;
  reconciliation_status: PaymentReconciliationStatus;
  reconciliation_notes: string | null;
  escalation_status?: 'NONE' | 'OPEN' | 'ESCALATED' | 'RESOLVED';
  review_notes?: string | null;
  reconciled_by_display_name: string;
  reconciled_at: string | Date;
}

interface CommissionPolicyRow {
  [key: string]: unknown;
  id: string;
  policy_code: string;
  public_display_id: string;
  policy_name: string;
  description: string | null;
  scope_type: CommissionScopeType;
  scope_category: string | null;
  scope_crop_name: string | null;
  scope_farmer_tenant_id: string | null;
  scope_buyer_tenant_id: string | null;
  calculation_type: CommissionCalculationType;
  rate_bps: number;
  fixed_fee_paise: string | number;
  min_commission_paise: string | number | null;
  max_commission_paise: string | number | null;
  applicable_charges_paise: string | number;
  applicable_charges_label: string | null;
  tax_policy_enabled: boolean;
  tax_rate_bps: number;
  tax_policy_label: string | null;
  priority_order: number;
  effective_from: string | Date;
  effective_until: string | Date | null;
  is_active: boolean;
  created_at: string | Date;
  updated_at: string | Date;
  version: number;
}

interface CommissionEntryRow {
  [key: string]: unknown;
  id: string;
  public_display_id: string;
  order_id: string;
  order_reference: string;
  farmer_tenant_id: string;
  buyer_tenant_id: string;
  policy_id: string | null;
  policy_code_snapshot: string;
  policy_snapshot_json: Record<string, unknown>;
  original_order_amount_paise: string | number;
  commission_basis: CommissionCalculationType;
  commission_rate_bps: number;
  fixed_fee_paise: string | number;
  commission_amount_paise: string | number;
  applicable_charges_paise: string | number;
  tax_amount_paise: string | number;
  farmer_gross_payable_paise: string | number;
  farmer_net_payable_paise: string | number;
  is_reversal: boolean;
  reversed_entry_id: string | null;
  created_at: string | Date;
}

interface PayoutAccountRow {
  [key: string]: unknown;
  id: string;
  tenant_id: string;
  farmer_user_id: string;
  public_display_id: string;
  payout_method: PayoutMethodType;
  account_holder_name: string;
  bank_name: string | null;
  ifsc_code: string | null;
  masked_account_number: string | null;
  masked_upi_id: string | null;
  verification_status: PayoutAccountVerificationStatus;
  verification_notes: string | null;
  verified_at: string | Date | null;
  consent_granted?: boolean;
  consent_granted_at?: string | Date | null;
  encryption_key_id?: string;
  provider_validation_id?: string | null;
  verified_beneficiary_name?: string | null;
  verification_failure_reason?: string | null;
  is_default: boolean;
  account_status: 'ACTIVE' | 'INACTIVE';
  created_at: string | Date;
  updated_at: string | Date;
}

interface PayableRow {
  [key: string]: unknown;
  id: string;
  public_display_id: string;
  order_id: string;
  order_reference: string;
  commission_entry_id: string | null;
  farmer_tenant_id: string;
  buyer_tenant_id: string;
  gross_order_amount_paise: string | number;
  confirmed_paid_paise: string | number;
  commission_deducted_paise: string | number;
  other_charges_paise: string | number;
  refund_adjusted_paise: string | number;
  net_payable_paise: string | number;
  settled_amount_paise: string | number;
  remaining_payable_paise: string | number;
  currency_code: string;
  payable_status: FarmerPayableStatus;
  is_on_hold: boolean;
  hold_reason: string | null;
  eligibility_snapshot_json: Record<string, unknown>;
  eligible_at: string | Date | null;
  fully_settled_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface SettlementBatchRow {
  [key: string]: unknown;
  id: string;
  batch_reference: string;
  public_display_id: string;
  idempotency_key: string;
  farmer_tenant_id: string;
  payout_account_id: string | null;
  payout_account_snapshot_json: Record<string, unknown>;
  total_gross_paise: string | number;
  total_commission_paise: string | number;
  total_refund_adjustments_paise: string | number;
  total_net_payout_paise: string | number;
  currency_code: string;
  item_count: number;
  settlement_status: SettlementBatchStatus;
  payout_provider: SettlementPayoutProvider;
  payout_rail?: 'IMPS' | 'NEFT' | 'RTGS' | 'UPI' | 'MANUAL' | null;
  provider_payout_id?: string | null;
  bank_utr_reference?: string | null;
  bank_charges_paise?: string | number;
  reconciled_at?: string | Date | null;
  payout_reference: string | null;
  approved_at: string | Date | null;
  processed_at: string | Date | null;
  completed_at: string | Date | null;
  failure_reason: string | null;
  hold_reason: string | null;
  notes: string | null;
  retry_count: number;
  created_at: string | Date;
  updated_at: string | Date;
}

interface SettlementItemRow {
  [key: string]: unknown;
  id: string;
  settlement_batch_id: string;
  farmer_payable_id: string;
  order_id: string;
  order_reference: string;
  farmer_tenant_id: string;
  allocated_payout_paise: string | number;
  item_status: 'PENDING' | 'APPROVED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  created_at: string | Date;
}

interface SettlementEventRow {
  [key: string]: unknown;
  id: string;
  settlement_batch_id: string;
  from_status: string | null;
  to_status: string;
  event_type: string;
  actor_role: 'FARMER' | 'ADMIN' | 'PROVIDER' | 'SYSTEM';
  actor_display_name: string;
  reason_text: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string | Date;
}

interface RefundRequestRow {
  [key: string]: unknown;
  id: string;
  refund_reference: string;
  public_display_id: string;
  client_refund_id: string;
  order_id: string;
  order_reference: string;
  payment_transaction_id: string;
  buyer_tenant_id: string;
  farmer_tenant_id: string;
  refund_type: RefundType;
  requested_amount_paise: string | number;
  approved_amount_paise: string | number | null;
  currency_code: string;
  refund_status: RefundRequestStatus;
  reason_text: string;
  requested_by_role: 'BUYER' | 'FARMER' | 'ADMIN';
  requested_by_user_id: string;
  requested_by_display_name: string;
  decided_by_user_id: string | null;
  decided_by_display_name: string | null;
  decision_notes: string | null;
  decided_at: string | Date | null;
  completed_at: string | Date | null;
  provider_refund_id?: string | null;
  retry_count?: number;
  reconciled_at?: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RefundTransactionRow {
  [key: string]: unknown;
  id: string;
  refund_request_id: string;
  payment_transaction_id: string;
  order_id: string;
  idempotency_key: string;
  provider_name: string;
  provider_refund_reference: string;
  amount_paise: string | number;
  currency_code: string;
  transaction_status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  failure_reason: string | null;
  created_at: string | Date;
}

interface PendingNotificationPayload {
  readonly recipientTenantId: string;
  readonly recipientUserId: string;
  readonly recipientRole: 'BUYER' | 'FARMER';
  readonly notificationType: InAppNotificationType;
  readonly entityType: string;
  readonly entityId: string;
  readonly titleKey: string;
  readonly bodyKey: string;
  readonly localizedTitle: { readonly en: string; readonly hi: string; readonly mr: string };
  readonly localizedBody: { readonly en: string; readonly hi: string; readonly mr: string };
  readonly fallbackText: string;
  readonly dedupKey: string;
}

@Injectable()
export class FinancialManagementService {
  private readonly providerRegistry = new PaymentProviderRegistry();
  private faultInjectionPending = false;

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService
  ) {}

  /**
   * Non-production test hook for fault-injection transaction rollback verification.
   */
  public armNextTransactionFaultInjection(): void {
    if (process.env.NODE_ENV === 'production') {
      return;
    }
    this.faultInjectionPending = true;
  }

  private consumeFaultInjectionIfArmed(): void {
    if (this.faultInjectionPending && process.env.NODE_ENV !== 'production') {
      this.faultInjectionPending = false;
      throw new Error('ERR_INJECTED_FINANCE_TX_FAULT: Simulated mid-transaction persistence failure.');
    }
  }

  private emptySlot<T>(): T | null {
    return null;
  }

  private toIso(val: string | Date | null | undefined): string {
    if (!val) return new Date().toISOString();
    return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
  }

  private toIsoOrNull(val: string | Date | null | undefined): string | null {
    if (!val) return null;
    return this.toIso(val);
  }

  private toInt(val: string | number | null | undefined): number {
    if (val === null || val === undefined) return 0;
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
  }

  private formatInr(paise: number): string {
    return `₹${(paise / 100).toFixed(2)}`;
  }

  private assertUuid(raw: string | undefined | null, field: string): string {
    const trimmed = (raw ?? '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID',
        title: 'Invalid Identifier',
        farmerFriendlyDetail: `Valid identifier required for ${field}.`,
      });
    }
    return trimmed;
  }

  private getConfiguredFinanceAdminPhones(): ReadonlySet<string> {
    const rawMod = process.env.MARKETPLACE_MODERATOR_PHONES?.trim() ?? '';
    const rawFin = process.env.MARKETPLACE_FINANCE_ADMIN_PHONES?.trim() ?? '';
    const combined = [rawMod, rawFin]
      .filter((s) => s.length > 0)
      .join(',');
    if (!combined) return new Set();
    return new Set(
      combined
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
    );
  }

  private async verifyActor(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<{
    readonly displayName: string;
    readonly primaryRole: string;
    readonly phoneE164: string;
    readonly isFinanceAdmin: boolean;
  }> {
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
        title: 'Sign-In Required',
        farmerFriendlyDetail: 'Your session is invalid. Please sign in again.',
      });
    }
    const isFinanceAdmin = this.getConfiguredFinanceAdminPhones().has(row.phone_e164);
    return {
      displayName: row.display_name,
      primaryRole: row.primary_role,
      phoneE164: row.phone_e164,
      isFinanceAdmin,
    };
  }

  private async requireFinanceAdmin(
    actor: RequestActorContext
  ): Promise<{
    readonly displayName: string;
    readonly phoneE164: string;
  }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (!info.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FINANCE_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail:
            'Only authorised KrishiSetu finance administrators can perform this action.',
        });
      }
      return { displayName: info.displayName, phoneE164: info.phoneE164 };
    });
  }

  private async resolveEntityTenantsAsAdmin(
    actorTenantId: string,
    entityKind: 'ORDER' | 'PAYMENT' | 'REFUND' | 'SETTLEMENT' | 'PAYABLE' | 'PAYOUT_ACCOUNT',
    entityId: string
  ): Promise<{ farmerTenantId: string; buyerTenantId: string | null } | null> {
    return this.db.withTenantTransaction(actorTenantId, async (tx) => {
      const res = await tx.query<{
        farmer_tenant_id: string;
        buyer_tenant_id: string | null;
      }>(
        `SELECT farmer_tenant_id, buyer_tenant_id
         FROM public.app_gc10_resolve_entity_tenant($1::VARCHAR, $2::UUID)`,
        [entityKind, entityId]
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        farmerTenantId: row.farmer_tenant_id,
        buyerTenantId: row.buyer_tenant_id,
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
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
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

  private async emitNotificationBestEffort(n: PendingNotificationPayload): Promise<void> {
    try {
      await this.db.withTenantTransaction(n.recipientTenantId, async (tx) => {
        let resolvedUserId = n.recipientUserId;
        if (!resolvedUserId) {
          const userRes = await tx.query<{ id: string }>(
            `SELECT id FROM public.user_accounts WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
            [n.recipientTenantId]
          );
          resolvedUserId = userRes.rows[0]?.id ?? '';
        }
        if (!resolvedUserId) {
          return;
        }
        // Idempotent deduplication per recipient + notificationType + entityId + dedupKey
        const existing = await tx.query<{ id: string }>(
          `SELECT id
           FROM public.in_app_notifications
           WHERE recipient_tenant_id = $1
             AND recipient_user_id = $2
             AND notification_type = $3
             AND entity_id = $4
             AND title_key = $5
             AND channel_dispatch_status_json->>'dedupKey' = $6
           LIMIT 1`,
          [
            n.recipientTenantId,
            resolvedUserId,
            n.notificationType,
            n.entityId,
            n.titleKey,
            n.dedupKey,
          ]
        );
        if (existing.rows.length > 0) {
          return;
        }
        await tx.query(
          `INSERT INTO public.in_app_notifications (
             id, recipient_tenant_id, recipient_user_id, recipient_role,
             notification_type, entity_type, entity_id,
             title_key, body_key, localized_title_json, localized_body_json,
             preview_text, channel_dispatch_status_json, is_read
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13::jsonb, FALSE)`,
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
            JSON.stringify(n.localizedTitle),
            JSON.stringify(n.localizedBody),
            n.fallbackText.slice(0, 255),
            JSON.stringify({ inApp: 'DELIVERED', dedupKey: n.dedupKey }),
          ]
        );
      });
    } catch {
      // Notifications are best-effort after durable financial commit
    }
  }

  private async emitNotifications(list: readonly PendingNotificationPayload[]): Promise<void> {
    for (const item of list) {
      await this.emitNotificationBestEffort(item);
    }
  }

  private mapPolicyRow(row: CommissionPolicyRow): CommissionPolicyDto {
    return {
      id: row.id,
      policyCode: row.policy_code,
      publicDisplayId: row.public_display_id,
      policyName: row.policy_name,
      description: row.description,
      scopeType: row.scope_type,
      scopeCategory: row.scope_category,
      scopeCropName: row.scope_crop_name,
      scopeFarmerTenantId: row.scope_farmer_tenant_id,
      scopeBuyerTenantId: row.scope_buyer_tenant_id,
      calculationType: row.calculation_type,
      rateBps: this.toInt(row.rate_bps),
      ratePercent: Number((this.toInt(row.rate_bps) / 100).toFixed(2)),
      fixedFeePaise: this.toInt(row.fixed_fee_paise),
      minCommissionPaise:
        row.min_commission_paise === null ? null : this.toInt(row.min_commission_paise),
      maxCommissionPaise:
        row.max_commission_paise === null ? null : this.toInt(row.max_commission_paise),
      applicableChargesPaise: this.toInt(row.applicable_charges_paise),
      applicableChargesLabel: row.applicable_charges_label,
      taxPolicyEnabled: Boolean(row.tax_policy_enabled),
      taxRateBps: this.toInt(row.tax_rate_bps),
      taxPolicyLabel: row.tax_policy_label,
      priorityOrder: this.toInt(row.priority_order),
      effectiveFrom: this.toIso(row.effective_from),
      effectiveUntil: this.toIsoOrNull(row.effective_until),
      isActive: Boolean(row.is_active),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
      version: this.toInt(row.version),
    };
  }

  private mapCommissionEntryRow(row: CommissionEntryRow): CommissionEntryDto {
    return {
      id: row.id,
      publicDisplayId: row.public_display_id,
      orderId: row.order_id,
      orderReference: row.order_reference,
      farmerTenantId: row.farmer_tenant_id,
      buyerTenantId: row.buyer_tenant_id,
      policyId: row.policy_id,
      policyCodeSnapshot: row.policy_code_snapshot,
      policySnapshot: (row.policy_snapshot_json ?? {}) as Record<string, unknown>,
      originalOrderAmountPaise: this.toInt(row.original_order_amount_paise),
      commissionBasis: row.commission_basis,
      commissionRateBps: this.toInt(row.commission_rate_bps),
      commissionRatePercent: Number((this.toInt(row.commission_rate_bps) / 100).toFixed(2)),
      fixedFeePaise: this.toInt(row.fixed_fee_paise),
      commissionAmountPaise: this.toInt(row.commission_amount_paise),
      applicableChargesPaise: this.toInt(row.applicable_charges_paise),
      taxAmountPaise: this.toInt(row.tax_amount_paise),
      farmerGrossPayablePaise: this.toInt(row.farmer_gross_payable_paise),
      farmerNetPayablePaise: this.toInt(row.farmer_net_payable_paise),
      isReversal: Boolean(row.is_reversal),
      reversedEntryId: row.reversed_entry_id,
      createdAt: this.toIso(row.created_at),
    };
  }

  private mapPayoutAccountRow(row: PayoutAccountRow): FarmerPayoutAccountDto {
    // STRICT SECURITY GUARANTEE: Never expose raw account numbers, raw UPI IDs, or ciphertext
    return {
      id: row.id,
      tenantId: row.tenant_id,
      publicDisplayId: row.public_display_id,
      payoutMethod: row.payout_method,
      accountHolderName: row.account_holder_name,
      bankName: row.bank_name,
      ifscCode: row.ifsc_code,
      maskedAccountNumber: row.masked_account_number,
      maskedUpiId: row.masked_upi_id,
      verificationStatus: row.verification_status,
      verificationNotes: row.verification_notes,
      verifiedAt: this.toIsoOrNull(row.verified_at),
      consentGranted: Boolean(row.consent_granted),
      consentGrantedAt: this.toIsoOrNull(row.consent_granted_at),
      encryptionKeyId: row.encryption_key_id ?? 'v1-primary',
      providerValidationId: row.provider_validation_id ?? null,
      verifiedBeneficiaryName: row.verified_beneficiary_name ?? null,
      verificationFailureReason: row.verification_failure_reason ?? null,
      isDefault: Boolean(row.is_default),
      accountStatus: row.account_status,
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private mapPayableRow(row: PayableRow): FarmerPayableDto {
    return {
      id: row.id,
      publicDisplayId: row.public_display_id,
      orderId: row.order_id,
      orderReference: row.order_reference,
      commissionEntryId: row.commission_entry_id,
      farmerTenantId: row.farmer_tenant_id,
      buyerTenantId: row.buyer_tenant_id,
      grossOrderAmountPaise: this.toInt(row.gross_order_amount_paise),
      confirmedPaidPaise: this.toInt(row.confirmed_paid_paise),
      commissionDeductedPaise: this.toInt(row.commission_deducted_paise),
      otherChargesPaise: this.toInt(row.other_charges_paise),
      refundAdjustedPaise: this.toInt(row.refund_adjusted_paise),
      netPayablePaise: this.toInt(row.net_payable_paise),
      settledAmountPaise: this.toInt(row.settled_amount_paise),
      remainingPayablePaise: this.toInt(row.remaining_payable_paise),
      currencyCode: 'INR',
      payableStatus: row.payable_status,
      isOnHold: Boolean(row.is_on_hold),
      holdReason: row.hold_reason,
      eligibilitySnapshot: (row.eligibility_snapshot_json ?? {}) as Record<string, unknown>,
      eligibleAt: this.toIsoOrNull(row.eligible_at),
      fullySettledAt: this.toIsoOrNull(row.fully_settled_at),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private async hydratePaymentDetail(
    tx: TenantTransactionClient,
    row: PaymentRow,
    idempotentReplay = false
  ): Promise<PaymentTransactionDetailDto> {
    const [eventsRes, reconRes] = await Promise.all([
      tx.query<PaymentEventRow>(
        `SELECT * FROM public.marketplace_payment_events
         WHERE payment_transaction_id = $1
         ORDER BY created_at ASC`,
        [row.id]
      ),
      tx.query<PaymentReconciliationRow>(
        `SELECT * FROM public.marketplace_payment_reconciliation
         WHERE payment_transaction_id = $1
         LIMIT 1`,
        [row.id]
      ),
    ]);

    const reconRow = reconRes.rows[0] ?? null;
    const reconciliation: PaymentReconciliationDto | null = reconRow
      ? {
          id: reconRow.id,
          paymentTransactionId: reconRow.payment_transaction_id,
          expectedAmountPaise: this.toInt(reconRow.expected_amount_paise),
          settledProviderAmountPaise: this.toInt(reconRow.settled_provider_amount_paise),
          variancePaise: this.toInt(reconRow.variance_paise),
          providerFeePaise: this.toInt(reconRow.provider_fee_paise),
          providerTaxPaise: this.toInt(reconRow.provider_tax_paise),
          netSettlementPaise:
            reconRow.net_settlement_paise === null || reconRow.net_settlement_paise === undefined
              ? null
              : this.toInt(reconRow.net_settlement_paise),
          gatewaySettlementReference: reconRow.gateway_settlement_reference,
          providerSettlementAt: this.toIsoOrNull(reconRow.provider_settlement_at),
          reconciliationStatus: reconRow.reconciliation_status,
          reconciliationNotes: reconRow.reconciliation_notes,
          escalationStatus: reconRow.escalation_status ?? 'NONE',
          reviewNotes: reconRow.review_notes ?? null,
          reconciledByDisplayName: reconRow.reconciled_by_display_name,
          reconciledAt: this.toIso(reconRow.reconciled_at),
        }
      : null;

    const events: PaymentEventDto[] = eventsRes.rows.map((e) => ({
      id: e.id,
      paymentTransactionId: e.payment_transaction_id,
      fromStatus: e.from_status,
      toStatus: e.to_status,
      eventType: e.event_type,
      idempotencyKey: e.idempotency_key,
      actorRole: e.actor_role,
      actorDisplayName: e.actor_display_name,
      reasonText: e.reason_text,
      providerPayload: (e.provider_payload_json ?? {}) as Record<string, unknown>,
      createdAt: this.toIso(e.created_at),
    }));

    const grossPaise = this.toInt(row.gross_amount_paise);
    return {
      id: row.id,
      paymentReference: row.payment_reference,
      publicDisplayId: row.public_display_id,
      clientPaymentId: row.client_payment_id,
      orderId: row.order_id,
      orderReference: row.order_reference,
      buyerTenantId: row.buyer_tenant_id,
      farmerTenantId: row.farmer_tenant_id,
      paymentProvider: row.payment_provider,
      paymentMode: row.payment_mode,
      paymentMethod: row.payment_method,
      paymentStage: row.payment_stage,
      grossAmountPaise: grossPaise,
      grossAmountInr: Number((grossPaise / 100).toFixed(2)),
      currencyCode: 'INR',
      transactionStatus: row.transaction_status,
      reconciliationStatus: row.reconciliation_status,
      gatewayReference: row.gateway_reference,
      callbackIdempotencyKey: row.callback_idempotency_key,
      providerIntentId: row.provider_intent_id,
      providerOrderId: row.provider_order_id ?? null,
      providerFeePaise: this.toInt(row.provider_fee_paise),
      providerTaxPaise: this.toInt(row.provider_tax_paise),
      netSettlementPaise:
        row.net_settlement_paise === null || row.net_settlement_paise === undefined
          ? null
          : this.toInt(row.net_settlement_paise),
      providerSettlementRef: row.provider_settlement_ref ?? null,
      providerSettlementAt: this.toIsoOrNull(row.provider_settlement_at),
      checkoutPayload: (row.checkout_payload_json ?? {}) as Record<string, unknown>,
      expiresAt: this.toIsoOrNull(row.expires_at),
      manualEvidenceReference: row.manual_evidence_reference,
      failureReason: row.failure_reason,
      paymentNotes: row.payment_notes,
      initiatedAt: this.toIso(row.initiated_at),
      confirmedAt: this.toIsoOrNull(row.confirmed_at),
      failedAt: this.toIsoOrNull(row.failed_at),
      reconciledAt: this.toIsoOrNull(row.reconciled_at),
      reconciliation,
      events,
      ...(idempotentReplay ? { idempotentReplay: true } : {}),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
      version: this.toInt(row.version),
    };
  }

  private async hydrateSettlementBatch(
    tx: TenantTransactionClient,
    row: SettlementBatchRow,
    idempotentReplay = false
  ): Promise<SettlementBatchDetailDto> {
    const [itemsRes, eventsRes] = await Promise.all([
      tx.query<SettlementItemRow>(
        `SELECT * FROM public.marketplace_settlement_items
         WHERE settlement_batch_id = $1
         ORDER BY created_at ASC`,
        [row.id]
      ),
      tx.query<SettlementEventRow>(
        `SELECT * FROM public.marketplace_settlement_events
         WHERE settlement_batch_id = $1
         ORDER BY created_at ASC`,
        [row.id]
      ),
    ]);

    const items: SettlementItemDto[] = itemsRes.rows.map((it) => ({
      id: it.id,
      settlementBatchId: it.settlement_batch_id,
      farmerPayableId: it.farmer_payable_id,
      orderId: it.order_id,
      orderReference: it.order_reference,
      allocatedPayoutPaise: this.toInt(it.allocated_payout_paise),
      itemStatus: it.item_status,
      createdAt: this.toIso(it.created_at),
    }));

    const events: SettlementEventDto[] = eventsRes.rows.map((ev) => ({
      id: ev.id,
      settlementBatchId: ev.settlement_batch_id,
      fromStatus: ev.from_status,
      toStatus: ev.to_status,
      eventType: ev.event_type,
      actorRole: ev.actor_role,
      actorDisplayName: ev.actor_display_name,
      reasonText: ev.reason_text,
      metadata: (ev.metadata_json ?? {}) as Record<string, unknown>,
      createdAt: this.toIso(ev.created_at),
    }));

    return {
      id: row.id,
      batchReference: row.batch_reference,
      publicDisplayId: row.public_display_id,
      idempotencyKey: row.idempotency_key,
      farmerTenantId: row.farmer_tenant_id,
      payoutAccountId: row.payout_account_id,
      payoutAccountSnapshot: (row.payout_account_snapshot_json ?? {}) as Record<string, unknown>,
      totalGrossPaise: this.toInt(row.total_gross_paise),
      totalCommissionPaise: this.toInt(row.total_commission_paise),
      totalRefundAdjustmentsPaise: this.toInt(row.total_refund_adjustments_paise),
      totalNetPayoutPaise: this.toInt(row.total_net_payout_paise),
      currencyCode: 'INR',
      itemCount: this.toInt(row.item_count),
      settlementStatus: row.settlement_status,
      payoutProvider: row.payout_provider,
      payoutRail: row.payout_rail ?? null,
      providerPayoutId: row.provider_payout_id ?? null,
      bankUtrReference: row.bank_utr_reference ?? null,
      bankChargesPaise: this.toInt(row.bank_charges_paise),
      reconciledAt: this.toIsoOrNull(row.reconciled_at),
      payoutReference: row.payout_reference,
      approvedAt: this.toIsoOrNull(row.approved_at),
      processedAt: this.toIsoOrNull(row.processed_at),
      completedAt: this.toIsoOrNull(row.completed_at),
      failureReason: row.failure_reason,
      holdReason: row.hold_reason,
      notes: row.notes,
      retryCount: this.toInt(row.retry_count),
      items,
      events,
      ...(idempotentReplay ? { idempotentReplay: true } : {}),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private async hydrateRefundRequest(
    tx: TenantTransactionClient,
    row: RefundRequestRow,
    idempotentReplay = false
  ): Promise<RefundRequestDetailDto> {
    const txRes = await tx.query<RefundTransactionRow>(
      `SELECT * FROM public.marketplace_refund_transactions
       WHERE refund_request_id = $1
       ORDER BY created_at ASC`,
      [row.id]
    );
    const transactions: RefundTransactionDto[] = txRes.rows.map((t) => ({
      id: t.id,
      refundRequestId: t.refund_request_id,
      paymentTransactionId: t.payment_transaction_id,
      orderId: t.order_id,
      idempotencyKey: t.idempotency_key,
      providerName: t.provider_name,
      providerRefundReference: t.provider_refund_reference,
      amountPaise: this.toInt(t.amount_paise),
      currencyCode: 'INR',
      transactionStatus: t.transaction_status,
      failureReason: t.failure_reason,
      createdAt: this.toIso(t.created_at),
    }));

    return {
      id: row.id,
      refundReference: row.refund_reference,
      publicDisplayId: row.public_display_id,
      clientRefundId: row.client_refund_id,
      orderId: row.order_id,
      orderReference: row.order_reference,
      paymentTransactionId: row.payment_transaction_id,
      buyerTenantId: row.buyer_tenant_id,
      farmerTenantId: row.farmer_tenant_id,
      refundType: row.refund_type,
      requestedAmountPaise: this.toInt(row.requested_amount_paise),
      approvedAmountPaise:
        row.approved_amount_paise === null ? null : this.toInt(row.approved_amount_paise),
      currencyCode: 'INR',
      refundStatus: row.refund_status,
      reasonText: row.reason_text,
      requestedByRole: row.requested_by_role,
      requestedByDisplayName: row.requested_by_display_name,
      decidedByDisplayName: row.decided_by_display_name,
      decisionNotes: row.decision_notes,
      decidedAt: this.toIsoOrNull(row.decided_at),
      completedAt: this.toIsoOrNull(row.completed_at),
      providerRefundId: row.provider_refund_id ?? null,
      retryCount: this.toInt(row.retry_count),
      reconciledAt: this.toIsoOrNull(row.reconciled_at),
      transactions,
      ...(idempotentReplay ? { idempotentReplay: true } : {}),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private resolveOrderTotalPaise(order: OrderRow): number {
    const stored = this.toInt(order.total_order_paise);
    if (stored > 0) return stored;
    const inr = Number(order.total_order_value_inr ?? 0);
    return Math.max(0, Math.round(inr * 100));
  }

  /**
   * Computes deterministic integer-paise commission & farmer payable breakdown
   * using active policies. Never auto-calculates GST/tax unless explicitly enabled.
   */
  private async resolveAndSnapshotOrderCommissionAndPayable(
    tx: TenantTransactionClient,
    order: OrderRow,
    actorUserId: string
  ): Promise<{ commissionEntry: CommissionEntryRow; payable: PayableRow }> {
    const orderTotalPaise = this.resolveOrderTotalPaise(order);

    // 1. Check if immutable commission snapshot already exists for this order
    const existingCommRes = await tx.query<CommissionEntryRow>(
      `SELECT * FROM public.marketplace_commission_entries
       WHERE order_id = $1 AND is_reversal = FALSE
       LIMIT 1`,
      [order.id]
    );
    let commissionEntry = existingCommRes.rows[0] ?? null;

    if (!commissionEntry) {
      // Load all active commission policies via SECURITY DEFINER reader
      const policiesRes = await tx.query<CommissionPolicyRow>(
        `SELECT * FROM public.app_gc10_admin_list_commission_policies(FALSE)`
      );
      const nowMs = Date.now();
      const cropLower = (order.crop_name ?? '').trim().toLowerCase();

      // Lookup optional crop category from crop_cycles (if visible in current tenant context)
      const listingCatRes = await tx.query<{ crop_category: string | null }>(
        `SELECT cc.crop_category
         FROM public.marketplace_produce_listings mpl
         LEFT JOIN public.crop_cycles cc ON cc.id = mpl.crop_cycle_id
         WHERE mpl.id = $1
         LIMIT 1`,
        [order.listing_id]
      );
      const categoryUpper = (listingCatRes.rows[0]?.crop_category ?? '').trim().toUpperCase();

      const matchingPolicies = policiesRes.rows
        .filter((p) => {
          const effFrom = new Date(p.effective_from).getTime();
          const effUntil = p.effective_until ? new Date(p.effective_until).getTime() : null;
          if (effFrom > nowMs) return false;
          if (effUntil !== null && effUntil < nowMs) return false;
          switch (p.scope_type) {
            case 'PROMOTIONAL_WAIVER':
              if (p.scope_farmer_tenant_id && p.scope_farmer_tenant_id !== order.farmer_tenant_id) {
                return false;
              }
              if (p.scope_buyer_tenant_id && p.scope_buyer_tenant_id !== order.buyer_tenant_id) {
                return false;
              }
              if (p.scope_crop_name && p.scope_crop_name.trim().toLowerCase() !== cropLower) {
                return false;
              }
              return true;
            case 'FARMER_SPECIFIC':
              return p.scope_farmer_tenant_id === order.farmer_tenant_id;
            case 'BUYER_SPECIFIC':
              return p.scope_buyer_tenant_id === order.buyer_tenant_id;
            case 'PRODUCT_CROP':
              return (
                !!p.scope_crop_name &&
                p.scope_crop_name.trim().toLowerCase() === cropLower
              );
            case 'CATEGORY':
              return (
                !!p.scope_category &&
                p.scope_category.trim().toUpperCase() === categoryUpper
              );
            case 'GLOBAL_DEFAULT':
              return true;
            default:
              return false;
          }
        })
        .sort((a, b) => {
          const precDiff =
            (SCOPE_PRECEDENCE[a.scope_type] ?? 99) - (SCOPE_PRECEDENCE[b.scope_type] ?? 99);
          if (precDiff !== 0) return precDiff;
          return this.toInt(a.priority_order) - this.toInt(b.priority_order);
        });

      const chosen = matchingPolicies[0] ?? null;

      let basis: CommissionCalculationType = 'WAIVER_ZERO';
      let rateBps = 0;
      let fixedFeePaise = 0;
      let rawCommissionPaise = 0;
      let applicableChargesPaise = 0;
      let taxAmountPaise = 0;
      let policyCodeSnapshot = 'ZERO-COMMISSION-DEFAULT';
      let policySnapshot: Record<string, unknown> = {
        mode: 'NO_ACTIVE_POLICY_ZERO_COMMISSION',
        taxPolicyEnabled: false,
      };

      if (chosen) {
        basis = chosen.calculation_type;
        rateBps = this.toInt(chosen.rate_bps);
        fixedFeePaise = this.toInt(chosen.fixed_fee_paise);
        applicableChargesPaise = this.toInt(chosen.applicable_charges_paise);
        policyCodeSnapshot = chosen.policy_code;

        if (basis === 'WAIVER_ZERO') {
          rawCommissionPaise = 0;
        } else if (basis === 'PERCENTAGE') {
          rawCommissionPaise = Math.round((orderTotalPaise * rateBps) / 10000);
        } else if (basis === 'FIXED_FEE') {
          rawCommissionPaise = fixedFeePaise;
        } else if (basis === 'HYBRID_FIXED_PLUS_PCT') {
          rawCommissionPaise = fixedFeePaise + Math.round((orderTotalPaise * rateBps) / 10000);
        }

        const minCap = chosen.min_commission_paise !== null ? this.toInt(chosen.min_commission_paise) : null;
        const maxCap = chosen.max_commission_paise !== null ? this.toInt(chosen.max_commission_paise) : null;
        if (basis !== 'WAIVER_ZERO') {
          if (minCap !== null && rawCommissionPaise < minCap) rawCommissionPaise = minCap;
          if (maxCap !== null && rawCommissionPaise > maxCap) rawCommissionPaise = maxCap;
        }

        // Strict governance: NEVER calculate GST/tax unless explicitly enabled and validated
        if (chosen.tax_policy_enabled && this.toInt(chosen.tax_rate_bps) > 0 && chosen.tax_policy_label) {
          taxAmountPaise = Math.round(
            ((rawCommissionPaise + applicableChargesPaise) * this.toInt(chosen.tax_rate_bps)) / 10000
          );
        }

        policySnapshot = {
          policyId: chosen.id,
          policyCode: chosen.policy_code,
          policyName: chosen.policy_name,
          scopeType: chosen.scope_type,
          calculationType: chosen.calculation_type,
          rateBps,
          fixedFeePaise,
          minCommissionPaise: minCap,
          maxCommissionPaise: maxCap,
          applicableChargesPaise,
          applicableChargesLabel: chosen.applicable_charges_label,
          taxPolicyEnabled: Boolean(chosen.tax_policy_enabled),
          taxRateBps: this.toInt(chosen.tax_rate_bps),
          taxPolicyLabel: chosen.tax_policy_label,
          policyVersion: this.toInt(chosen.version),
        };
      }

      const cappedCommissionPaise = Math.min(rawCommissionPaise, orderTotalPaise);
      const totalDeductionsPaise = Math.min(
        orderTotalPaise,
        cappedCommissionPaise + applicableChargesPaise + taxAmountPaise
      );
      const farmerNetPaise = Math.max(0, orderTotalPaise - totalDeductionsPaise);

      const entryId = generateUuidV7();
      const entryDisplayId = buildPublicDisplayId('KRS', 'IN', 'COM', entryId);

      const insComm = await tx.query<CommissionEntryRow>(
        `INSERT INTO public.marketplace_commission_entries (
           id, public_display_id, order_id, order_reference,
           farmer_tenant_id, buyer_tenant_id, policy_id, policy_code_snapshot,
           policy_snapshot_json, original_order_amount_paise,
           commission_basis, commission_rate_bps, fixed_fee_paise,
           commission_amount_paise, applicable_charges_paise, tax_amount_paise,
           farmer_gross_payable_paise, farmer_net_payable_paise,
           is_reversal, calculated_by_user_id
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8,
           $9::jsonb, $10,
           $11, $12, $13,
           $14, $15, $16,
           $17, $18,
           FALSE, $19
         )
         RETURNING *`,
        [
          entryId,
          entryDisplayId,
          order.id,
          order.order_reference,
          order.farmer_tenant_id,
          order.buyer_tenant_id,
          chosen ? chosen.id : null,
          policyCodeSnapshot,
          JSON.stringify(policySnapshot),
          orderTotalPaise,
          basis,
          rateBps,
          fixedFeePaise,
          cappedCommissionPaise,
          applicableChargesPaise,
          taxAmountPaise,
          orderTotalPaise,
          farmerNetPaise,
          actorUserId,
        ]
      );
      commissionEntry = insComm.rows[0];
    }

    // 2. Upsert & evaluate order-wise farmer payable
    const confirmedPaidPaise = this.toInt(order.paid_amount_paise);
    const refundedPaise = this.toInt(order.refunded_amount_paise);
    const commissionPaise = this.toInt(commissionEntry.commission_amount_paise);
    const otherChargesPaise =
      this.toInt(commissionEntry.applicable_charges_paise) +
      this.toInt(commissionEntry.tax_amount_paise);

    // Effective refundable/net payable: proportional or net of confirmed funds minus commission/charges/refunds
    const netReceivedPaise = Math.max(0, confirmedPaidPaise - refundedPaise);
    // Prorate/apply commission strictly against confirmed net received (never pay out unpaid money!)
    const effectiveDeductionPaise =
      netReceivedPaise === 0 ? 0 : Math.min(netReceivedPaise, commissionPaise + otherChargesPaise);
    const computedNetPayablePaise = Math.max(0, netReceivedPaise - effectiveDeductionPaise);

    const existingPayableRes = await tx.query<PayableRow>(
      `SELECT * FROM public.marketplace_farmer_payables WHERE order_id = $1 FOR UPDATE`,
      [order.id]
    );
    const existingPayable = existingPayableRes.rows[0] ?? null;

    const alreadySettledPaise = existingPayable ? this.toInt(existingPayable.settled_amount_paise) : 0;
    const isOnHold = existingPayable ? Boolean(existingPayable.is_on_hold) : false;
    const holdReason = existingPayable ? existingPayable.hold_reason : null;
    const finalNetPayablePaise = Math.max(alreadySettledPaise, computedNetPayablePaise);
    const remainingPaise = Math.max(0, finalNetPayablePaise - alreadySettledPaise);

    // Check active disputes or open pending refund requests
    const openRefundRes = await tx.query<{ cnt: string | number }>(
      `SELECT COUNT(*) AS cnt FROM public.marketplace_refund_requests
       WHERE order_id = $1 AND refund_status IN ('REFUND_PENDING', 'APPROVED', 'PROCESSING')`,
      [order.id]
    );
    const hasPendingRefund = this.toInt(openRefundRes.rows[0]?.cnt) > 0;
    const isOrderCompleted = SETTLEMENT_ELIGIBLE_ORDER_STATUSES.has(order.order_status);
    const isOrderDisputed = order.order_status === 'DISPUTED';
    const isFullyPaid = confirmedPaidPaise >= orderTotalPaise && orderTotalPaise > 0;

    const eligibilityReasons: string[] = [];
    if (!isOrderCompleted) eligibilityReasons.push(`Order status is ${order.order_status} (requires DELIVERED or COMPLETED)`);
    if (!isFullyPaid) eligibilityReasons.push('Buyer payment not yet fully confirmed');
    if (isOrderDisputed) eligibilityReasons.push('Order is currently DISPUTED');
    if (hasPendingRefund) eligibilityReasons.push('Order has pending refund request');
    if (isOnHold) eligibilityReasons.push(`Payable on hold: ${holdReason ?? 'Admin hold'}`);
    if (remainingPaise <= 0 && alreadySettledPaise === 0) eligibilityReasons.push('Net payable is ₹0.00');

    let nextPayableStatus: FarmerPayableStatus;
    if (isOrderDisputed) {
      nextPayableStatus = 'DISPUTED';
    } else if (netReceivedPaise === 0 && refundedPaise > 0 && alreadySettledPaise === 0) {
      nextPayableStatus = 'CANCELLED_REFUNDED';
    } else if (isOnHold) {
      nextPayableStatus = 'SETTLEMENT_ON_HOLD';
    } else if (alreadySettledPaise > 0 && remainingPaise === 0) {
      nextPayableStatus = 'SETTLEMENT_COMPLETED';
    } else if (
      existingPayable &&
      (existingPayable.payable_status === 'SETTLEMENT_PENDING' ||
        existingPayable.payable_status === 'SETTLEMENT_PROCESSING')
    ) {
      nextPayableStatus = existingPayable.payable_status;
    } else if (alreadySettledPaise > 0 && remainingPaise > 0 && isOrderCompleted && !hasPendingRefund) {
      nextPayableStatus = 'PARTIALLY_SETTLED';
    } else if (isOrderCompleted && isFullyPaid && !hasPendingRefund && remainingPaise > 0) {
      nextPayableStatus = 'ELIGIBLE';
    } else {
      nextPayableStatus = 'NOT_ELIGIBLE';
    }

    const eligibilitySnapshot = {
      eligible: nextPayableStatus === 'ELIGIBLE' || nextPayableStatus === 'PARTIALLY_SETTLED',
      orderStatus: order.order_status,
      isOrderCompleted,
      isFullyPaid,
      isOrderDisputed,
      hasPendingRefund,
      isOnHold,
      reasons: eligibilityReasons,
      evaluatedAt: new Date().toISOString(),
    };

    let payable: PayableRow;
    if (!existingPayable) {
      const payableId = generateUuidV7();
      const payablePid = buildPublicDisplayId('KRS', 'IN', 'PYB', payableId);
      const insPayable = await tx.query<PayableRow>(
        `INSERT INTO public.marketplace_farmer_payables (
           id, public_display_id, order_id, order_reference, commission_entry_id,
           farmer_tenant_id, buyer_tenant_id,
           gross_order_amount_paise, confirmed_paid_paise,
           commission_deducted_paise, other_charges_paise, refund_adjusted_paise,
           net_payable_paise, settled_amount_paise, remaining_payable_paise,
           currency_code, payable_status, is_on_hold, hold_reason,
           eligibility_snapshot_json, eligible_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7,
           $8, $9,
           $10, $11, $12,
           $13, 0, $14,
           'INR', $15::VARCHAR, FALSE, NULL,
           $16::jsonb, CASE WHEN $15::VARCHAR = 'ELIGIBLE' THEN clock_timestamp() ELSE NULL END
         )
         RETURNING *`,
        [
          payableId,
          payablePid,
          order.id,
          order.order_reference,
          commissionEntry.id,
          order.farmer_tenant_id,
          order.buyer_tenant_id,
          orderTotalPaise,
          confirmedPaidPaise,
          commissionPaise,
          otherChargesPaise,
          refundedPaise,
          finalNetPayablePaise,
          remainingPaise,
          nextPayableStatus,
          JSON.stringify(eligibilitySnapshot),
        ]
      );
      payable = insPayable.rows[0];
    } else {
      const updPayable = await tx.query<PayableRow>(
        `UPDATE public.marketplace_farmer_payables
         SET commission_entry_id = $2,
             confirmed_paid_paise = $3,
             commission_deducted_paise = $4,
             other_charges_paise = $5,
             refund_adjusted_paise = $6,
             net_payable_paise = $7,
             remaining_payable_paise = $8,
             payable_status = $9::VARCHAR,
             eligibility_snapshot_json = $10::jsonb,
             eligible_at = COALESCE(eligible_at, CASE WHEN $9::VARCHAR = 'ELIGIBLE' THEN clock_timestamp() ELSE NULL END),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [
          existingPayable.id,
          commissionEntry.id,
          confirmedPaidPaise,
          commissionPaise,
          otherChargesPaise,
          refundedPaise,
          finalNetPayablePaise,
          remainingPaise,
          nextPayableStatus,
          JSON.stringify(eligibilitySnapshot),
        ]
      );
      payable = updPayable.rows[0];
    }

    // Sync denormalized financial summary on marketplace_orders
    await tx.query(
      `UPDATE public.marketplace_orders
       SET total_order_paise = $2,
           commission_amount_paise = $3,
           farmer_net_payable_paise = $4,
           updated_at = clock_timestamp()
       WHERE id = $1`,
      [order.id, orderTotalPaise, commissionPaise, finalNetPayablePaise]
    );

    return { commissionEntry, payable };
  }

  // ==========================================================================
  // 1. PAYMENT MANAGEMENT (INITIATE, CONFIRM, FAIL, RECONCILE, LIST, DETAIL)
  // ==========================================================================
  public async initiatePayment(
    actor: RequestActorContext,
    dto: InitiatePaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const orderId = this.assertUuid(dto.orderId, 'orderId');
    const allowedMethods: readonly PaymentMethodType[] = [
      'UPI',
      'UPI_INTENT',
      'UPI_QR',
      'NET_BANKING',
      'CARD',
      'BANK_TRANSFER',
      'PAYMENT_GATEWAY',
      'MANUAL_RECORD',
      'CASH',
    ];
    if (!allowedMethods.includes(dto.paymentMethod)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_PAYMENT_METHOD',
        title: 'Unsupported Payment Method',
        farmerFriendlyDetail: 'Please select a valid payment method.',
      });
    }

    if (dto.paymentMethod === 'CASH') {
      const cashEnabled = (process.env.MARKETPLACE_CASH_PAYMENT_ENABLED ?? 'false').toLowerCase() === 'true';
      if (!cashEnabled) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_CASH_PAYMENT_DISABLED_BY_POLICY',
          title: 'Cash Payments Not Permitted',
          farmerFriendlyDetail:
            'Cash payments are disabled by current marketplace policy. Please use UPI, Bank Transfer, or Gateway.',
        });
      }
    }

    const clientPaymentId =
      dto.clientPaymentId && dto.clientPaymentId.trim().length > 0
        ? dto.clientPaymentId.trim().slice(0, 96)
        : `pay-${generateUuidV7()}`;

    const notifications: PendingNotificationPayload[] = [];

    const result = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActor(tx, actor);

      // 1. Idempotency check by (buyer_tenant_id, client_payment_id)
      const idemRes = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions
         WHERE buyer_tenant_id = $1 AND client_payment_id = $2
         LIMIT 1`,
        [actor.tenantId, clientPaymentId]
      );
      if (idemRes.rows[0]) {
        return this.hydratePaymentDetail(tx, idemRes.rows[0], true);
      }

      // 2. Lock order row (`FOR UPDATE`) to prevent duplicate concurrent overpayments
      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [orderId]
      );
      const order = orderRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'The requested order could not be found.',
        });
      }

      if (order.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_PAYMENT_INITIATION',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the buyer who placed this order can initiate payment.',
        });
      }

      if (!PAYABLE_ORDER_STATUSES.has(order.order_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ORDER_NOT_PAYABLE',
          title: 'Order Not Ready for Payment',
          farmerFriendlyDetail: `Payments can only be initiated after the farmer confirms the order (current status: ${order.order_status}).`,
        });
      }

      const orderTotalPaise = this.resolveOrderTotalPaise(order);

      // Sum already succeeded + active in-flight payments on this order
      const sumRes = await tx.query<{
        succeeded_paise: string | number;
        inflight_paise: string | number;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN transaction_status IN ('PAYMENT_SUCCESS', 'PARTIALLY_REFUNDED') THEN gross_amount_paise ELSE 0 END), 0) AS succeeded_paise,
           COALESCE(SUM(CASE WHEN transaction_status IN ('PAYMENT_PENDING', 'PAYMENT_INITIATED', 'PAYMENT_PROCESSING') THEN gross_amount_paise ELSE 0 END), 0) AS inflight_paise
         FROM public.marketplace_payment_transactions
         WHERE order_id = $1`,
        [order.id]
      );
      const succeededPaise = this.toInt(sumRes.rows[0]?.succeeded_paise);
      const inflightPaise = this.toInt(sumRes.rows[0]?.inflight_paise);
      const remainingPayableBalancePaise = Math.max(
        0,
        orderTotalPaise - succeededPaise - inflightPaise
      );

      if (remainingPayableBalancePaise <= 0) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_OR_OVERPAYMENT_BLOCKED',
          title: 'Payment Already Covered',
          farmerFriendlyDetail:
            'This order is already fully paid or has an active in-progress payment covering the balance.',
        });
      }

      let requestedPaise = remainingPayableBalancePaise;
      if (dto.amountPaise !== undefined && dto.amountPaise !== null) {
        if (!Number.isInteger(dto.amountPaise) || dto.amountPaise <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_PAYMENT_AMOUNT',
            title: 'Invalid Payment Amount',
            farmerFriendlyDetail: 'Payment amount must be a positive integer in paise.',
          });
        }
        requestedPaise = dto.amountPaise;
      }

      if (requestedPaise > remainingPayableBalancePaise) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_PAYMENT_EXCEEDS_ORDER_BALANCE',
          title: 'Payment Exceeds Remaining Balance',
          farmerFriendlyDetail: `Maximum payable balance remaining on this order is ${this.formatInr(remainingPayableBalancePaise)}.`,
        });
      }

      // Enforce configurable minimum advance payment policy for partial/advance payments
      const minAdvancePct = Math.min(
        100,
        Math.max(1, Number.parseInt(process.env.MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT ?? '20', 10) || 20)
      );
      const isPartial = requestedPaise < remainingPayableBalancePaise;
      if (isPartial && succeededPaise === 0) {
        const minAdvancePaise = Math.ceil((orderTotalPaise * minAdvancePct) / 100);
        if (requestedPaise < minAdvancePaise) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_ADVANCE_PAYMENT_BELOW_MINIMUM',
            title: 'Advance Amount Too Low',
            farmerFriendlyDetail: `Advance payment must be at least ${minAdvancePct}% (${this.formatInr(minAdvancePaise)}) of the order total.`,
          });
        }
      }

      const stage: PaymentStageType =
        dto.paymentStage ??
        (succeededPaise === 0 && !isPartial
          ? 'FULL'
          : succeededPaise === 0 && isPartial
            ? 'ADVANCE'
            : !isPartial
              ? 'BALANCE'
              : 'PARTIAL');

      const paymentId = generateUuidV7();
      const suffix = paymentId.replace(/-/g, '').slice(-6).toUpperCase();
      const paymentReference = `PAY-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'PAY', paymentId);

      const adapter = this.providerRegistry.resolveAdapter(
        dto.paymentMethod,
        dto.paymentProvider
      );
      const intent = adapter.createPaymentIntent({
        paymentId,
        paymentReference,
        orderId: order.id,
        orderReference: order.order_reference,
        amountPaise: requestedPaise,
        currencyCode: 'INR',
        paymentMethod: dto.paymentMethod,
        clientPaymentId,
        manualEvidenceReference: dto.manualEvidenceReference ?? null,
      });

      this.consumeFaultInjectionIfArmed();

      const insRes = await tx.query<PaymentRow>(
        `INSERT INTO public.marketplace_payment_transactions (
           id, payment_reference, public_display_id, client_payment_id,
           order_id, order_reference, buyer_tenant_id, buyer_profile_id, buyer_user_id,
           farmer_tenant_id, payment_provider, payment_mode, payment_method, payment_stage,
           gross_amount_paise, currency_code, transaction_status, reconciliation_status,
           provider_intent_id, provider_order_id, checkout_payload_json, expires_at,
           manual_evidence_reference, payment_notes, metadata_json
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8, $9,
           $10, $11, $12, $13, $14,
           $15, 'INR', $16, 'UNRECONCILED',
           $17, $18, $19::jsonb, $20,
           $21, $22, $23::jsonb
         )
         RETURNING *`,
        [
          paymentId,
          paymentReference,
          publicDisplayId,
          clientPaymentId,
          order.id,
          order.order_reference,
          order.buyer_tenant_id,
          order.buyer_profile_id,
          actor.userId,
          order.farmer_tenant_id,
          intent.providerName,
          intent.executionMode,
          dto.paymentMethod,
          stage,
          requestedPaise,
          intent.initialStatus,
          intent.providerIntentId,
          intent.providerOrderId,
          JSON.stringify(intent.checkoutPayload),
          intent.checkoutPayload.expiresAt,
          dto.manualEvidenceReference?.trim() || null,
          dto.paymentNotes?.trim() || null,
          JSON.stringify({
            ...intent.metadata,
            sandboxNotice: intent.sandboxNotice,
          }),
        ]
      );
      const paymentRow = insRes.rows[0];

      // Append immutable payment event
      await tx.query(
        `INSERT INTO public.marketplace_payment_events (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           from_status, to_status, event_type, idempotency_key,
           actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           NULL, $6, 'PAYMENT_INTENT_CREATED', $7,
           'BUYER', $8, $9, $10, $11::jsonb
         )`,
        [
          generateUuidV7(),
          paymentRow.id,
          order.id,
          order.buyer_tenant_id,
          order.farmer_tenant_id,
          intent.initialStatus,
          `init:${clientPaymentId}`,
          actor.userId,
          actorInfo.displayName,
          intent.sandboxNotice,
          JSON.stringify(intent.metadata),
        ]
      );

      // Update order financial_status if still pre-payment
      const nextOrderFinStatus: OrderFinancialStatus =
        succeededPaise > 0 ? 'PARTIALLY_PAID' : intent.initialStatus;
      await tx.query(
        `UPDATE public.marketplace_orders
         SET total_order_paise = $2,
             financial_status = $3,
             updated_at = clock_timestamp()
         WHERE id = $1`,
        [order.id, orderTotalPaise, nextOrderFinStatus]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_PAYMENT',
        entityId: paymentRow.id,
        actionType: 'PAYMENT_INITIATED',
        summaryText: `Buyer initiated ${dto.paymentMethod} payment ${paymentReference} (${this.formatInr(requestedPaise)}) for ${order.order_reference}`,
        payload: {
          orderId: order.id,
          orderReference: order.order_reference,
          paymentReference,
          amountPaise: requestedPaise,
          paymentMethod: dto.paymentMethod,
          paymentProvider: intent.providerName,
          paymentMode: intent.executionMode,
          stage,
        },
      });

      notifications.push({
        recipientTenantId: order.farmer_tenant_id,
        recipientUserId: order.farmer_user_id,
        recipientRole: 'FARMER',
        notificationType: 'PAYMENT_INITIATED',
        entityType: 'MARKETPLACE_PAYMENT',
        entityId: paymentRow.id,
        titleKey: 'notif.payment_initiated.title',
        bodyKey: 'notif.payment_initiated.body',
        localizedTitle: {
          en: `Payment Initiated (${order.order_reference})`,
          hi: `भुगतान शुरू किया गया (${order.order_reference})`,
          mr: `पेमेंट सुरू झाले (${order.order_reference})`,
        },
        localizedBody: {
          en: `Buyer initiated ${this.formatInr(requestedPaise)} via ${dto.paymentMethod} (${paymentReference}). Awaiting confirmation.`,
          hi: `खरीदार ने ${dto.paymentMethod} से ${this.formatInr(requestedPaise)} का भुगतान शुरू किया (${paymentReference})। पुष्टि प्रतीक्षित है।`,
          mr: `खरेदीदाराने ${dto.paymentMethod} द्वारे ${this.formatInr(requestedPaise)} चे पेमेंट सुरू केले (${paymentReference}). पुष्टी प्रलंबित आहे.`,
        },
        fallbackText: `Payment ${paymentReference} initiated for ${order.order_reference} (${this.formatInr(requestedPaise)})`,
        dedupKey: `pay_init_${paymentRow.id}`,
      });

      return this.hydratePaymentDetail(tx, paymentRow, false);
    });

    await this.emitNotifications(notifications);
    return result;
  }

  public async confirmPayment(
    actor: RequestActorContext,
    paymentId: string,
    dto: ConfirmPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const id = this.assertUuid(paymentId, 'paymentId');
    const gatewayRef = (dto.gatewayReference ?? '').trim();
    if (gatewayRef.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_GATEWAY_REFERENCE_REQUIRED',
        title: 'Gateway Reference Required',
        farmerFriendlyDetail:
          'A verified gateway, UPI UTR, or bank transfer reference (at least 4 characters) is required to confirm payment.',
      });
    }

    const callbackKey =
      dto.callbackIdempotencyKey && dto.callbackIdempotencyKey.trim().length > 0
        ? dto.callbackIdempotencyKey.trim().slice(0, 120)
        : `confirm:${id}:${gatewayRef}`;

    // Determine whether caller is a verified finance admin or buyer/farmer participant
    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );

    let executionTenantId = actor.tenantId;
    if (callerInfo.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYMENT', id);
      if (!resolved) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Payment transaction was not found.',
        });
      }
      executionTenantId = resolved.farmerTenantId;
    }

    const notifications: PendingNotificationPayload[] = [];

    const txOutcome = await this.db.withTenantTransaction(executionTenantId, async (tx) => {
      // 1. Lock payment transaction
      const payRes = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const payment = payRes.rows[0];
      if (!payment) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Payment transaction was not found or access is denied.',
        });
      }

      // Authorization rule:
      // - Manual/offline/cash payments can ONLY be confirmed by verified finance admin
      // - Sandbox/adapter callbacks can be confirmed by finance admin or sandbox callback on buyer's own payment
      if (payment.payment_mode === 'MANUAL' && !callerInfo.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_ADMIN_REQUIRED_FOR_MANUAL_CONFIRMATION',
          title: 'Admin Verification Required',
          farmerFriendlyDetail:
            'Manual and offline payments require verification by an authorised finance administrator.',
        });
      }
      if (!callerInfo.isFinanceAdmin && payment.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_PAYMENT_CONFIRMATION',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You are not authorised to confirm this payment transaction.',
        });
      }

      // 2. Idempotent callback replay check (after FOR UPDATE lock -> concurrent-callback safe!)
      if (
        payment.transaction_status === 'PAYMENT_SUCCESS' ||
        payment.transaction_status === 'PARTIALLY_REFUNDED' ||
        payment.transaction_status === 'REFUNDED'
      ) {
        if (
          payment.callback_idempotency_key === callbackKey ||
          payment.gateway_reference === gatewayRef
        ) {
          return {
            expired: false as const,
            detail: await this.hydratePaymentDetail(tx, payment, true),
          };
        }
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_PAYMENT_ALREADY_CONFIRMED',
          title: 'Payment Already Confirmed',
          farmerFriendlyDetail: `Payment ${payment.payment_reference} was already confirmed with reference ${payment.gateway_reference}.`,
        });
      }

      if (
        payment.transaction_status !== 'PAYMENT_PENDING' &&
        payment.transaction_status !== 'PAYMENT_INITIATED' &&
        payment.transaction_status !== 'PAYMENT_PROCESSING'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_PAYMENT_TRANSITION',
          title: 'Invalid Payment State Transition',
          farmerFriendlyDetail: `Cannot confirm payment from status ${payment.transaction_status}.`,
        });
      }

      // GC-12.2: Enforce payment intent expiry window before accepting confirmation
      if (
        payment.payment_mode !== 'MANUAL' &&
        payment.expires_at &&
        new Date(payment.expires_at).getTime() < Date.now()
      ) {
        await tx.query(
          `UPDATE public.marketplace_payment_transactions
           SET transaction_status = 'PAYMENT_EXPIRED',
               failure_reason = COALESCE(failure_reason, 'Payment intent expired before confirmation'),
               failed_at = COALESCE(failed_at, NOW()),
               updated_at = NOW()
           WHERE id = $1`,
          [payment.id]
        );
        await tx.query(
          `INSERT INTO public.marketplace_payment_events (
             id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, 'PAYMENT_EXPIRED', 'PAYMENT_EXPIRED', $7,
             $8, $9, $10, $11, $12::jsonb
           )
           ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
          [
            generateUuidV7(),
            payment.id,
            payment.order_id,
            payment.buyer_tenant_id,
            payment.farmer_tenant_id,
            payment.transaction_status,
            `expired:${payment.id}`,
            callerInfo.isFinanceAdmin ? 'ADMIN' : 'BUYER',
            actor.userId,
            callerInfo.displayName,
            `Payment intent ${payment.payment_reference} expired at ${new Date(payment.expires_at).toISOString()} before confirmation.`,
            JSON.stringify({ expiresAt: payment.expires_at }),
          ]
        );
        return {
          expired: true as const,
          paymentReference: payment.payment_reference,
        };
      }

      // Check duplicate gateway reference across other payments
      const dupRefRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.marketplace_payment_transactions
         WHERE gateway_reference = $1 AND id <> $2 LIMIT 1`,
        [gatewayRef, payment.id]
      );
      if (dupRefRes.rows.length > 0) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_GATEWAY_REFERENCE',
          title: 'Duplicate Gateway Reference',
          farmerFriendlyDetail: `Gateway reference ${gatewayRef} is already linked to another payment.`,
        });
      }

      // 3. Lock parent order row
      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [payment.order_id]
      );
      const order = orderRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'Linked order could not be locked.',
        });
      }

      const expectedPaise = this.toInt(payment.gross_amount_paise);
      if (
        dto.settledAmountPaise !== undefined &&
        dto.settledAmountPaise !== null &&
        dto.settledAmountPaise !== expectedPaise
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_PAYMENT_AMOUNT_MISMATCH',
          title: 'Confirmed Amount Mismatch',
          farmerFriendlyDetail: `Confirmed amount (${this.formatInr(dto.settledAmountPaise)}) does not match initiated payment (${this.formatInr(expectedPaise)}).`,
        });
      }

      this.consumeFaultInjectionIfArmed();

      const fromStatus = payment.transaction_status;
      const updPay = await tx.query<PaymentRow>(
        `UPDATE public.marketplace_payment_transactions
         SET transaction_status = 'PAYMENT_SUCCESS',
             gateway_reference = $2,
             callback_idempotency_key = $3,
             confirmed_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [payment.id, gatewayRef, callbackKey]
      );
      const confirmedPayment = updPay.rows[0];

      await tx.query(
        `INSERT INTO public.marketplace_payment_events (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           from_status, to_status, event_type, idempotency_key,
           actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, 'PAYMENT_SUCCESS', 'PAYMENT_CONFIRMED_CALLBACK', $7,
           $8, $9, $10, $11, $12::jsonb
         )
         ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
        [
          generateUuidV7(),
          payment.id,
          order.id,
          order.buyer_tenant_id,
          order.farmer_tenant_id,
          fromStatus,
          callbackKey,
          callerInfo.isFinanceAdmin ? 'ADMIN' : 'PROVIDER',
          actor.userId,
          callerInfo.displayName,
          dto.notes?.trim() || `Confirmed with reference ${gatewayRef}`,
          JSON.stringify({
            gatewayReference: gatewayRef,
            ...(dto.providerPayload ?? {}),
          }),
        ]
      );

      // Recompute order paid amount from confirmed payments
      const paidSumRes = await tx.query<{ total_paid: string | number }>(
        `SELECT COALESCE(SUM(gross_amount_paise), 0) AS total_paid
         FROM public.marketplace_payment_transactions
         WHERE order_id = $1
           AND transaction_status IN ('PAYMENT_SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
        [order.id]
      );
      const totalPaidPaise = this.toInt(paidSumRes.rows[0]?.total_paid);
      const orderTotalPaise = this.resolveOrderTotalPaise(order);
      const isFullPayment = totalPaidPaise >= orderTotalPaise && orderTotalPaise > 0;

      const updatedOrderRes = await tx.query<OrderRow>(
        `UPDATE public.marketplace_orders
         SET total_order_paise = $2,
             paid_amount_paise = $3,
             financial_status = $4,
             updated_at = clock_timestamp()
         WHERE id = $1
         RETURNING *`,
        [
          order.id,
          orderTotalPaise,
          totalPaidPaise,
          isFullPayment ? 'PAYMENT_SUCCESS' : 'PARTIALLY_PAID',
        ]
      );
      const updatedOrder = updatedOrderRes.rows[0];

      // Calculate commission snapshot & create/update farmer payable once payment is confirmed
      if (isFullPayment) {
        const { payable } = await this.resolveAndSnapshotOrderCommissionAndPayable(
          tx,
          updatedOrder,
          actor.userId
        );
        await tx.query(
          `UPDATE public.marketplace_orders
           SET financial_status = CASE
             WHEN $2::VARCHAR = 'ELIGIBLE' THEN 'FARMER_PAYABLE_CREATED'
             ELSE 'COMMISSION_CALCULATED'
           END,
               updated_at = clock_timestamp()
           WHERE id = $1`,
          [order.id, payable.payable_status]
        );
      }

      await this.recordAuditEvent(tx, {
        tenantId: executionTenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_PAYMENT',
        entityId: payment.id,
        actionType: 'PAYMENT_CONFIRMED',
        summaryText: `Payment ${payment.payment_reference} confirmed (${this.formatInr(expectedPaise)}, ref ${gatewayRef})`,
        payload: {
          orderId: order.id,
          orderReference: order.order_reference,
          gatewayReference: gatewayRef,
          callbackIdempotencyKey: callbackKey,
          amountPaise: expectedPaise,
          totalPaidPaise,
          orderTotalPaise,
        },
      });

      notifications.push(
        {
          recipientTenantId: order.buyer_tenant_id,
          recipientUserId: order.buyer_user_id,
          recipientRole: 'BUYER',
          notificationType: 'PAYMENT_SUCCESSFUL',
          entityType: 'MARKETPLACE_PAYMENT',
          entityId: payment.id,
          titleKey: 'notif.payment_successful.title',
          bodyKey: 'notif.payment_successful.body',
          localizedTitle: {
            en: `Payment Confirmed (${payment.payment_reference})`,
            hi: `भुगतान सफल (${payment.payment_reference})`,
            mr: `पेमेंट यशस्वी (${payment.payment_reference})`,
          },
          localizedBody: {
            en: `${this.formatInr(expectedPaise)} confirmed for order ${order.order_reference} (Ref: ${gatewayRef}).`,
            hi: `ऑर्डर ${order.order_reference} के लिए ${this.formatInr(expectedPaise)} का भुगतान सफल रहा (संदर्भ: ${gatewayRef})।`,
            mr: `ऑर्डर ${order.order_reference} साठी ${this.formatInr(expectedPaise)} चे पेमेंट निश्चित झाले (संदर्भ: ${gatewayRef}).`,
          },
          fallbackText: `Payment ${payment.payment_reference} confirmed (${this.formatInr(expectedPaise)})`,
          dedupKey: `pay_ok_buyer_${payment.id}`,
        },
        {
          recipientTenantId: order.farmer_tenant_id,
          recipientUserId: order.farmer_user_id,
          recipientRole: 'FARMER',
          notificationType: 'PAYMENT_RECEIVED',
          entityType: 'MARKETPLACE_PAYMENT',
          entityId: payment.id,
          titleKey: 'notif.payment_received.title',
          bodyKey: 'notif.payment_received.body',
          localizedTitle: {
            en: `Payment Received for ${order.order_reference}`,
            hi: `${order.order_reference} का भुगतान प्राप्त हुआ`,
            mr: `${order.order_reference} साठी पेमेंट प्राप्त झाले`,
          },
          localizedBody: {
            en: `Buyer payment of ${this.formatInr(expectedPaise)} is confirmed (${payment.payment_reference}).`,
            hi: `खरीदार का ${this.formatInr(expectedPaise)} भुगतान प्राप्त और पुष्ट हुआ (${payment.payment_reference})।`,
            mr: `खरेदीदाराचे ${this.formatInr(expectedPaise)} पेमेंट प्राप्त व निश्चित झाले (${payment.payment_reference}).`,
          },
          fallbackText: `Payment received for ${order.order_reference}: ${this.formatInr(expectedPaise)}`,
          dedupKey: `pay_rcvd_farmer_${payment.id}`,
        }
      );

      return {
        expired: false as const,
        detail: await this.hydratePaymentDetail(tx, confirmedPayment, false),
      };
    });

    if (txOutcome.expired) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_PAYMENT_INTENT_EXPIRED',
        title: 'Payment Intent Expired',
        farmerFriendlyDetail: `Payment ${txOutcome.paymentReference} expired before confirmation. Please retry payment to generate a fresh intent.`,
      });
    }

    await this.emitNotifications(notifications);
    return txOutcome.detail;
  }

  public async failPayment(
    actor: RequestActorContext,
    paymentId: string,
    dto: FailPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const id = this.assertUuid(paymentId, 'paymentId');
    const reason = (dto.failureReason ?? '').trim();
    if (reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_FAILURE_REASON_REQUIRED',
        title: 'Failure Reason Required',
        farmerFriendlyDetail: 'Please provide a clear failure or cancellation reason.',
      });
    }

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (callerInfo.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYMENT', id);
      if (!resolved) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Payment transaction was not found.',
        });
      }
      executionTenantId = resolved.farmerTenantId;
    }

    const targetStatus: PaymentTransactionStatus = dto.cancelInsteadOfFail
      ? 'PAYMENT_CANCELLED'
      : 'PAYMENT_FAILED';
    const callbackKey =
      dto.callbackIdempotencyKey && dto.callbackIdempotencyKey.trim().length > 0
        ? dto.callbackIdempotencyKey.trim().slice(0, 120)
        : `fail:${id}:${targetStatus}`;

    const notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const payRes = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const payment = payRes.rows[0];
      if (!payment) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Payment transaction was not found.',
        });
      }
      if (!callerInfo.isFinanceAdmin && payment.buyer_tenant_id !== actor.tenantId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_PAYMENT_ACCESS',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the participating buyer or finance administrator can fail or cancel this payment.',
        });
      }

      if (payment.transaction_status === targetStatus) {
        return this.hydratePaymentDetail(tx, payment, true);
      }

      if (
        payment.transaction_status !== 'PAYMENT_PENDING' &&
        payment.transaction_status !== 'PAYMENT_INITIATED' &&
        payment.transaction_status !== 'PAYMENT_PROCESSING'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_PAYMENT_TRANSITION',
          title: 'Cannot Mark Failed',
          farmerFriendlyDetail: `Payment in status ${payment.transaction_status} cannot transition to ${targetStatus}.`,
        });
      }

      const fromStatus = payment.transaction_status;
      const updRes = await tx.query<PaymentRow>(
        `UPDATE public.marketplace_payment_transactions
         SET transaction_status = $2,
             failure_reason = $3,
             callback_idempotency_key = COALESCE(callback_idempotency_key, $4),
             failed_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [payment.id, targetStatus, reason, callbackKey]
      );
      const failedPayment = updRes.rows[0];

      await tx.query(
        `INSERT INTO public.marketplace_payment_events (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           from_status, to_status, event_type, idempotency_key,
           actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9,
           $10, $11, $12, $13, $14::jsonb
         )
         ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
        [
          generateUuidV7(),
          payment.id,
          payment.order_id,
          payment.buyer_tenant_id,
          payment.farmer_tenant_id,
          fromStatus,
          targetStatus,
          dto.cancelInsteadOfFail ? 'PAYMENT_CANCELLED' : 'PAYMENT_FAILED_CALLBACK',
          callbackKey,
          callerInfo.isFinanceAdmin ? 'ADMIN' : 'BUYER',
          actor.userId,
          callerInfo.displayName,
          reason,
          JSON.stringify(dto.providerPayload ?? {}),
        ]
      );

      // Update order financial_status only if no confirmed payments cover the order
      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [payment.order_id]
      );
      const order = orderRes.rows[0];
      if (order && this.toInt(order.paid_amount_paise) === 0) {
        await tx.query(
          `UPDATE public.marketplace_orders
           SET financial_status = $2, updated_at = clock_timestamp()
           WHERE id = $1`,
          [order.id, targetStatus]
        );
      }

      await this.recordAuditEvent(tx, {
        tenantId: executionTenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_PAYMENT',
        entityId: payment.id,
        actionType: targetStatus,
        summaryText: `Payment ${payment.payment_reference} marked ${targetStatus}: ${reason}`,
        payload: {
          orderId: payment.order_id,
          paymentReference: payment.payment_reference,
          fromStatus,
          toStatus: targetStatus,
          failureReason: reason,
        },
      });

      if (order) {
        notifications.push({
          recipientTenantId: order.buyer_tenant_id,
          recipientUserId: order.buyer_user_id,
          recipientRole: 'BUYER',
          notificationType: 'PAYMENT_FAILED',
          entityType: 'MARKETPLACE_PAYMENT',
          entityId: payment.id,
          titleKey: 'notif.payment_failed.title',
          bodyKey: 'notif.payment_failed.body',
          localizedTitle: {
            en: `Payment Not Completed (${payment.payment_reference})`,
            hi: `भुगतान असफल रहा (${payment.payment_reference})`,
            mr: `पेमेंट अयशस्वी झाले (${payment.payment_reference})`,
          },
          localizedBody: {
            en: `Payment for ${order.order_reference} did not succeed: ${reason}. You may retry payment.`,
            hi: `ऑर्डर ${order.order_reference} का भुगतान पूरा नहीं हुआ: ${reason}। आप पुनः प्रयास कर सकते हैं।`,
            mr: `ऑर्डर ${order.order_reference} चे पेमेंट पूर्ण झाले नाही: ${reason}. आपण पुन्हा प्रयत्न करू शकता.`,
          },
          fallbackText: `Payment ${payment.payment_reference} ${targetStatus}: ${reason}`,
          dedupKey: `pay_fail_${payment.id}`,
        });
      }

      return this.hydratePaymentDetail(tx, failedPayment, false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async reconcilePayment(
    actor: RequestActorContext,
    paymentId: string,
    dto: ReconcilePaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const id = this.assertUuid(paymentId, 'paymentId');
    const adminInfo = await this.requireFinanceAdmin(actor);

    if (
      !Number.isInteger(dto.settledProviderAmountPaise) ||
      dto.settledProviderAmountPaise < 0
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_RECONCILIATION_AMOUNT',
        title: 'Invalid Settled Amount',
        farmerFriendlyDetail: 'Provider settled amount must be a non-negative integer in paise.',
      });
    }

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYMENT', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PAYMENT_NOT_FOUND',
        title: 'Payment Not Found',
        farmerFriendlyDetail: 'Payment transaction was not found.',
      });
    }

    return this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const payRes = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const payment = payRes.rows[0];
      if (!payment) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Payment transaction was not found.',
        });
      }

      if (
        payment.transaction_status !== 'PAYMENT_SUCCESS' &&
        payment.transaction_status !== 'PARTIALLY_REFUNDED' &&
        payment.transaction_status !== 'REFUNDED'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_ONLY_CONFIRMED_PAYMENTS_RECONCILABLE',
          title: 'Payment Not Confirmed',
          farmerFriendlyDetail: 'Only confirmed successful payments can be reconciled.',
        });
      }

      const expectedPaise = this.toInt(payment.gross_amount_paise);
      const settledPaise = dto.settledProviderAmountPaise;
      const variancePaise = settledPaise - expectedPaise;
      const reconStatus: 'MATCHED' | 'DISCREPANCY' | 'RECONCILED' =
        variancePaise !== 0
          ? 'DISCREPANCY'
          : dto.markReconciled === false
            ? 'MATCHED'
            : 'RECONCILED';

      await tx.query(
        `INSERT INTO public.marketplace_payment_reconciliation (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           expected_amount_paise, settled_provider_amount_paise, variance_paise,
           gateway_settlement_reference, reconciliation_status, reconciliation_notes,
           reconciled_by_user_id, reconciled_by_display_name
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10, $11,
           $12, $13
         )
         ON CONFLICT (payment_transaction_id) DO UPDATE
         SET settled_provider_amount_paise = EXCLUDED.settled_provider_amount_paise,
             variance_paise = EXCLUDED.variance_paise,
             gateway_settlement_reference = EXCLUDED.gateway_settlement_reference,
             reconciliation_status = EXCLUDED.reconciliation_status,
             reconciliation_notes = EXCLUDED.reconciliation_notes,
             reconciled_by_user_id = EXCLUDED.reconciled_by_user_id,
             reconciled_by_display_name = EXCLUDED.reconciled_by_display_name,
             reconciled_at = clock_timestamp(),
             updated_at = clock_timestamp()`,
        [
          generateUuidV7(),
          payment.id,
          payment.order_id,
          payment.buyer_tenant_id,
          payment.farmer_tenant_id,
          expectedPaise,
          settledPaise,
          variancePaise,
          dto.gatewaySettlementReference?.trim() || payment.gateway_reference,
          reconStatus,
          dto.notes?.trim() || null,
          actor.userId,
          adminInfo.displayName,
        ]
      );

      const updPay = await tx.query<PaymentRow>(
        `UPDATE public.marketplace_payment_transactions
         SET reconciliation_status = $2,
             reconciled_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [payment.id, reconStatus]
      );

      await tx.query(
        `INSERT INTO public.marketplace_payment_events (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           from_status, to_status, event_type, idempotency_key,
           actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $6, 'PAYMENT_RECONCILED', NULL,
           'ADMIN', $7, $8, $9, $10::jsonb
         )`,
        [
          generateUuidV7(),
          payment.id,
          payment.order_id,
          payment.buyer_tenant_id,
          payment.farmer_tenant_id,
          payment.transaction_status,
          actor.userId,
          adminInfo.displayName,
          dto.notes?.trim() || `Reconciliation status: ${reconStatus}`,
          JSON.stringify({
            expectedAmountPaise: expectedPaise,
            settledProviderAmountPaise: settledPaise,
            variancePaise,
            reconciliationStatus: reconStatus,
          }),
        ]
      );

      // Re-evaluate commission & payable when reconciled
      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [payment.order_id]
      );
      const order = orderRes.rows[0];
      if (order && reconStatus !== 'DISCREPANCY') {
        await this.resolveAndSnapshotOrderCommissionAndPayable(tx, order, actor.userId);
      }

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_PAYMENT',
        entityId: payment.id,
        actionType: 'PAYMENT_RECONCILED',
        summaryText: `Payment ${payment.payment_reference} reconciled as ${reconStatus} (variance: ${variancePaise} paise)`,
        payload: {
          expectedAmountPaise: expectedPaise,
          settledProviderAmountPaise: settledPaise,
          variancePaise,
          reconciliationStatus: reconStatus,
        },
      });

      return this.hydratePaymentDetail(tx, updPay.rows[0], false);
    });
  }

  public async listPayments(
    actor: RequestActorContext,
    filters: {
      readonly role?: 'BUYER' | 'FARMER' | 'ADMIN';
      readonly orderId?: string;
      readonly status?: string;
    } = {}
  ): Promise<PaymentListResponseDto> {
    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );

    if (filters.role === 'ADMIN') {
      if (!callerInfo.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FINANCE_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail: 'Only authorised finance administrators can view all marketplace payments.',
        });
      }
      const rows = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        const res = await tx.query<{ data: PaymentRow[] }>(
          `SELECT public.app_gc10_admin_list_json('PAYMENTS', $1::VARCHAR, 200) AS data`,
          [filters.status ?? 'ALL']
        );
        return (res.rows[0]?.data ?? []) as PaymentRow[];
      });
      const filtered = filters.orderId
        ? rows.filter((r) => r.order_id === filters.orderId)
        : rows;
      const items: PaymentTransactionDetailDto[] = [];
      for (const r of filtered) {
        const detail = await this.db.withTenantTransaction(r.farmer_tenant_id, async (tx) =>
          this.hydratePaymentDetail(tx, r, false)
        );
        items.push(detail);
      }
      return { items, totalCount: items.length };
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const clauses: string[] = [];
      const params: unknown[] = [];

      if (filters.role === 'FARMER') {
        params.push(actor.tenantId);
        clauses.push(`farmer_tenant_id = $${params.length}`);
      } else if (filters.role === 'BUYER') {
        params.push(actor.tenantId);
        clauses.push(`buyer_tenant_id = $${params.length}`);
      } else {
        params.push(actor.tenantId);
        clauses.push(`(buyer_tenant_id = $${params.length} OR farmer_tenant_id = $${params.length})`);
      }

      if (filters.orderId && UUID_REGEX.test(filters.orderId.trim())) {
        params.push(filters.orderId.trim());
        clauses.push(`order_id = $${params.length}`);
      }
      if (filters.status && filters.status !== 'ALL') {
        params.push(filters.status);
        clauses.push(`transaction_status = $${params.length}`);
      }

      const res = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 200`,
        params
      );
      const items: PaymentTransactionDetailDto[] = [];
      for (const r of res.rows) {
        items.push(await this.hydratePaymentDetail(tx, r, false));
      }
      return { items, totalCount: items.length };
    });
  }

  public async getPaymentDetail(
    actor: RequestActorContext,
    paymentId: string
  ): Promise<PaymentTransactionDetailDto> {
    const id = this.assertUuid(paymentId, 'paymentId');
    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );

    let executionTenantId = actor.tenantId;
    if (callerInfo.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYMENT', id);
      if (resolved) executionTenantId = resolved.farmerTenantId;
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 LIMIT 1`,
        [id]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'The requested payment transaction could not be found.',
        });
      }
      return this.hydratePaymentDetail(tx, row, false);
    });
  }

  // ==========================================================================
  // 2. MARKETPLACE COMMISSION ENGINE (POLICIES & HISTORICAL SNAPSHOTS)
  // ==========================================================================
  private validateCommissionPolicyInput(dto: UpsertCommissionPolicyRequestDto): void {
    const name = (dto.policyName ?? '').trim();
    if (name.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_POLICY_NAME',
        title: 'Policy Name Required',
        farmerFriendlyDetail: 'Commission policy name must be at least 3 characters.',
      });
    }
    const rateBps = dto.rateBps ?? 0;
    const fixedFeePaise = dto.fixedFeePaise ?? 0;
    const chargesPaise = dto.applicableChargesPaise ?? 0;
    if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 5000) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_COMMISSION_RATE',
        title: 'Invalid Commission Rate',
        farmerFriendlyDetail: 'Commission rate must be between 0 and 5000 basis points (0%–50%).',
      });
    }
    if (!Number.isInteger(fixedFeePaise) || fixedFeePaise < 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_FIXED_FEE',
        title: 'Invalid Fixed Fee',
        farmerFriendlyDetail: 'Fixed commission fee must be a non-negative integer in paise.',
      });
    }
    if (!Number.isInteger(chargesPaise) || chargesPaise < 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_CHARGES',
        title: 'Invalid Charges',
        farmerFriendlyDetail: 'Applicable charges must be a non-negative integer in paise.',
      });
    }
    if (dto.taxPolicyEnabled) {
      const taxRateBps = dto.taxRateBps ?? 0;
      if (!Number.isInteger(taxRateBps) || taxRateBps <= 0 || taxRateBps > 2800) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_TAX_POLICY',
          title: 'Invalid Explicit Tax Policy',
          farmerFriendlyDetail: 'Enabled tax policy requires a validated tax rate between 1 and 2800 bps.',
        });
      }
      if (!dto.taxPolicyLabel || dto.taxPolicyLabel.trim().length < 2) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_TAX_POLICY_LABEL_REQUIRED',
          title: 'Tax Policy Label Required',
          farmerFriendlyDetail: 'An explicit tax policy label is required when tax calculation is enabled.',
        });
      }
    }
  }

  public async createCommissionPolicy(
    actor: RequestActorContext,
    dto: UpsertCommissionPolicyRequestDto
  ): Promise<CommissionPolicyDto> {
    await this.requireFinanceAdmin(actor);
    this.validateCommissionPolicyInput(dto);

    const id = generateUuidV7();
    const suffix = id.replace(/-/g, '').slice(-6).toUpperCase();
    const policyCode =
      dto.policyCode && dto.policyCode.trim().length > 0
        ? dto.policyCode.trim().toUpperCase().slice(0, 40)
        : `CMP-${suffix}`;
    const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'COM', id);

    const taxEnabled = Boolean(dto.taxPolicyEnabled);
    const taxRateBps = taxEnabled ? (dto.taxRateBps ?? 0) : 0;
    const taxLabel = taxEnabled ? (dto.taxPolicyLabel?.trim() || null) : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<CommissionPolicyRow>(
        `SELECT * FROM public.app_gc10_admin_upsert_commission_policy(
           TRUE, $1::UUID, $2::VARCHAR, $3::VARCHAR, $4::VARCHAR, $5::TEXT,
           $6::VARCHAR, $7::VARCHAR, $8::VARCHAR, $9::UUID, $10::UUID,
           $11::VARCHAR, $12::INTEGER, $13::BIGINT, $14::BIGINT, $15::BIGINT,
           $16::BIGINT, $17::VARCHAR, $18::BOOLEAN, $19::INTEGER, $20::VARCHAR,
           $21::INTEGER, $22::TIMESTAMPTZ, $23::TIMESTAMPTZ, $24::BOOLEAN, $25::UUID
         )`,
        [
          id,
          policyCode,
          publicDisplayId,
          dto.policyName.trim(),
          dto.description?.trim() || null,
          dto.scopeType,
          dto.scopeCategory?.trim() || null,
          dto.scopeCropName?.trim() || null,
          dto.scopeFarmerTenantId ? this.assertUuid(dto.scopeFarmerTenantId, 'scopeFarmerTenantId') : null,
          dto.scopeBuyerTenantId ? this.assertUuid(dto.scopeBuyerTenantId, 'scopeBuyerTenantId') : null,
          dto.calculationType,
          dto.calculationType === 'WAIVER_ZERO' ? 0 : (dto.rateBps ?? 0),
          dto.calculationType === 'WAIVER_ZERO' ? 0 : (dto.fixedFeePaise ?? 0),
          dto.minCommissionPaise ?? null,
          dto.maxCommissionPaise ?? null,
          dto.applicableChargesPaise ?? 0,
          dto.applicableChargesLabel?.trim() || null,
          taxEnabled,
          taxRateBps,
          taxLabel,
          dto.priorityOrder ?? 100,
          dto.effectiveFromIso ?? new Date().toISOString(),
          dto.effectiveUntilIso ?? null,
          dto.isActive !== false,
          actor.userId,
        ]
      );
      const row = res.rows[0];

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'COMMISSION_POLICY',
        entityId: row.id,
        actionType: 'COMMISSION_POLICY_CREATED',
        summaryText: `Created commission policy ${policyCode} (${dto.scopeType}, ${dto.calculationType})`,
        payload: {
          policyCode,
          scopeType: dto.scopeType,
          calculationType: dto.calculationType,
          rateBps: row.rate_bps,
          fixedFeePaise: row.fixed_fee_paise,
        },
      });

      return this.mapPolicyRow(row);
    });
  }

  public async updateCommissionPolicy(
    actor: RequestActorContext,
    policyId: string,
    dto: Partial<UpsertCommissionPolicyRequestDto>
  ): Promise<CommissionPolicyDto> {
    await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(policyId, 'policyId');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<CommissionPolicyRow>(
        `SELECT * FROM public.marketplace_commission_policies WHERE id = $1 LIMIT 1`,
        [id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_COMMISSION_POLICY_NOT_FOUND',
          title: 'Commission Policy Not Found',
          farmerFriendlyDetail: 'The requested commission policy does not exist.',
        });
      }

      const merged: UpsertCommissionPolicyRequestDto = {
        policyName: dto.policyName ?? existing.policy_name,
        description: dto.description !== undefined ? dto.description : existing.description,
        scopeType: dto.scopeType ?? existing.scope_type,
        scopeCategory: dto.scopeCategory !== undefined ? dto.scopeCategory : existing.scope_category,
        scopeCropName: dto.scopeCropName !== undefined ? dto.scopeCropName : existing.scope_crop_name,
        scopeFarmerTenantId:
          dto.scopeFarmerTenantId !== undefined
            ? dto.scopeFarmerTenantId
            : existing.scope_farmer_tenant_id,
        scopeBuyerTenantId:
          dto.scopeBuyerTenantId !== undefined
            ? dto.scopeBuyerTenantId
            : existing.scope_buyer_tenant_id,
        calculationType: dto.calculationType ?? existing.calculation_type,
        rateBps: dto.rateBps !== undefined ? dto.rateBps : existing.rate_bps,
        fixedFeePaise:
          dto.fixedFeePaise !== undefined ? dto.fixedFeePaise : this.toInt(existing.fixed_fee_paise),
        minCommissionPaise:
          dto.minCommissionPaise !== undefined
            ? dto.minCommissionPaise
            : existing.min_commission_paise !== null
              ? this.toInt(existing.min_commission_paise)
              : null,
        maxCommissionPaise:
          dto.maxCommissionPaise !== undefined
            ? dto.maxCommissionPaise
            : existing.max_commission_paise !== null
              ? this.toInt(existing.max_commission_paise)
              : null,
        applicableChargesPaise:
          dto.applicableChargesPaise !== undefined
            ? dto.applicableChargesPaise
            : this.toInt(existing.applicable_charges_paise),
        applicableChargesLabel:
          dto.applicableChargesLabel !== undefined
            ? dto.applicableChargesLabel
            : existing.applicable_charges_label,
        taxPolicyEnabled:
          dto.taxPolicyEnabled !== undefined ? dto.taxPolicyEnabled : existing.tax_policy_enabled,
        taxRateBps: dto.taxRateBps !== undefined ? dto.taxRateBps : existing.tax_rate_bps,
        taxPolicyLabel:
          dto.taxPolicyLabel !== undefined ? dto.taxPolicyLabel : existing.tax_policy_label,
        priorityOrder: dto.priorityOrder !== undefined ? dto.priorityOrder : existing.priority_order,
        effectiveFromIso:
          dto.effectiveFromIso !== undefined
            ? dto.effectiveFromIso
            : new Date(existing.effective_from).toISOString(),
        effectiveUntilIso:
          dto.effectiveUntilIso !== undefined
            ? dto.effectiveUntilIso
            : existing.effective_until
              ? new Date(existing.effective_until).toISOString()
              : null,
        isActive: dto.isActive !== undefined ? dto.isActive : existing.is_active,
      };

      this.validateCommissionPolicyInput(merged);

      const taxEnabled = Boolean(merged.taxPolicyEnabled);
      const taxRateBps = taxEnabled ? (merged.taxRateBps ?? 0) : 0;
      const taxLabel = taxEnabled ? (merged.taxPolicyLabel?.trim() || null) : null;

      const res = await tx.query<CommissionPolicyRow>(
        `SELECT * FROM public.app_gc10_admin_upsert_commission_policy(
           FALSE, $1::UUID, ''::VARCHAR, ''::VARCHAR, $2::VARCHAR, $3::TEXT,
           $4::VARCHAR, $5::VARCHAR, $6::VARCHAR, $7::UUID, $8::UUID,
           $9::VARCHAR, $10::INTEGER, $11::BIGINT, $12::BIGINT, $13::BIGINT,
           $14::BIGINT, $15::VARCHAR, $16::BOOLEAN, $17::INTEGER, $18::VARCHAR,
           $19::INTEGER, $20::TIMESTAMPTZ, $21::TIMESTAMPTZ, $22::BOOLEAN, $23::UUID
         )`,
        [
          id,
          merged.policyName.trim(),
          merged.description?.trim() || null,
          merged.scopeType,
          merged.scopeCategory?.trim() || null,
          merged.scopeCropName?.trim() || null,
          merged.scopeFarmerTenantId
            ? this.assertUuid(merged.scopeFarmerTenantId, 'scopeFarmerTenantId')
            : null,
          merged.scopeBuyerTenantId
            ? this.assertUuid(merged.scopeBuyerTenantId, 'scopeBuyerTenantId')
            : null,
          merged.calculationType,
          merged.calculationType === 'WAIVER_ZERO' ? 0 : (merged.rateBps ?? 0),
          merged.calculationType === 'WAIVER_ZERO' ? 0 : (merged.fixedFeePaise ?? 0),
          merged.minCommissionPaise ?? null,
          merged.maxCommissionPaise ?? null,
          merged.applicableChargesPaise ?? 0,
          merged.applicableChargesLabel?.trim() || null,
          taxEnabled,
          taxRateBps,
          taxLabel,
          merged.priorityOrder ?? 100,
          merged.effectiveFromIso ?? new Date().toISOString(),
          merged.effectiveUntilIso ?? null,
          merged.isActive !== false,
          actor.userId,
        ]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_COMMISSION_POLICY_NOT_FOUND',
          title: 'Commission Policy Not Found',
          farmerFriendlyDetail: 'The requested commission policy does not exist.',
        });
      }

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'COMMISSION_POLICY',
        entityId: row.id,
        actionType: 'COMMISSION_POLICY_UPDATED',
        summaryText: `Updated commission policy ${row.policy_code} (v${row.version}; historical orders preserved)`,
        payload: {
          policyCode: row.policy_code,
          version: row.version,
          rateBps: row.rate_bps,
          fixedFeePaise: row.fixed_fee_paise,
          isActive: row.is_active,
        },
      });

      return this.mapPolicyRow(row);
    });
  }

  public async listCommissionPolicies(
    actor: RequestActorContext,
    includeInactive = true
  ): Promise<{ readonly items: readonly CommissionPolicyDto[]; readonly totalCount: number }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (info.isFinanceAdmin) {
        const res = await tx.query<CommissionPolicyRow>(
          `SELECT * FROM public.app_gc10_admin_list_commission_policies($1::BOOLEAN)`,
          [includeInactive]
        );
        const items = res.rows.map((r) => this.mapPolicyRow(r));
        return { items, totalCount: items.length };
      }
      // Non-admin tenants only see policies visible under RLS
      const res = await tx.query<CommissionPolicyRow>(
        `SELECT * FROM public.marketplace_commission_policies
         WHERE is_active = TRUE
         ORDER BY priority_order ASC, effective_from DESC`
      );
      const items = res.rows.map((r) => this.mapPolicyRow(r));
      return { items, totalCount: items.length };
    });
  }

  public async listCommissionEntries(
    actor: RequestActorContext
  ): Promise<{ readonly items: readonly CommissionEntryDto[]; readonly totalCount: number }> {
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    if (info.isFinanceAdmin) {
      const rows = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        const res = await tx.query<{ data: CommissionEntryRow[] }>(
          `SELECT public.app_gc10_admin_list_json('COMMISSIONS', 'ALL', 200) AS data`
        );
        return (res.rows[0]?.data ?? []) as CommissionEntryRow[];
      });
      const items = rows.map((r) => this.mapCommissionEntryRow(r));
      return { items, totalCount: items.length };
    }
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<CommissionEntryRow>(
        `SELECT * FROM public.marketplace_commission_entries
         WHERE farmer_tenant_id = $1 OR buyer_tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [actor.tenantId]
      );
      const items = res.rows.map((r) => this.mapCommissionEntryRow(r));
      return { items, totalCount: items.length };
    });
  }

  public async getOrderCommission(
    actor: RequestActorContext,
    orderId: string
  ): Promise<CommissionEntryDto> {
    const id = this.assertUuid(orderId, 'orderId');
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (info.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'ORDER', id);
      if (resolved) executionTenantId = resolved.farmerTenantId;
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const existing = await tx.query<CommissionEntryRow>(
        `SELECT * FROM public.marketplace_commission_entries
         WHERE order_id = $1 AND is_reversal = FALSE
         LIMIT 1`,
        [id]
      );
      if (existing.rows[0]) {
        return this.mapCommissionEntryRow(existing.rows[0]);
      }

      // If order is confirmed and has not yet generated a commission entry, compute & persist snapshot
      const orderRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const order = orderRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'The requested order was not found.',
        });
      }
      if (!PAYABLE_ORDER_STATUSES.has(order.order_status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_COMMISSION_NOT_APPLICABLE',
          title: 'Commission Not Calculated',
          farmerFriendlyDetail: 'Commission applies only after order confirmation.',
        });
      }

      const { commissionEntry } = await this.resolveAndSnapshotOrderCommissionAndPayable(
        tx,
        order,
        actor.userId
      );
      return this.mapCommissionEntryRow(commissionEntry);
    });
  }

  // ==========================================================================
  // 3. FARMER PAYOUT ACCOUNTS (ENCRYPTED AT REST, MASKED DISPLAY ONLY)
  // ==========================================================================
  public async upsertFarmerPayoutAccount(
    actor: RequestActorContext,
    dto: UpsertFarmerPayoutAccountRequestDto
  ): Promise<FarmerPayoutAccountDto> {
    const holderName = (dto.accountHolderName ?? '').trim();
    if (holderName.length < 2) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_ACCOUNT_HOLDER_REQUIRED',
        title: 'Account Holder Name Required',
        farmerFriendlyDetail: 'Please enter the account holder name matching your bank/UPI record.',
      });
    }

    let maskedAccount: string | null = null;
    let maskedUpi: string | null = null;
    let bankName: string | null = null;
    let ifscCode: string | null = null;
    let encryptedPayload: string;
    let encryptionKeyVersion = 'v2';
    let encryptionKeyId = 'v2-primary';
    let fingerprint: string;

    if (dto.payoutMethod === 'BANK_ACCOUNT') {
      const rawAcct = (dto.accountNumber ?? '').replace(/\s+/g, '');
      const rawIfsc = (dto.ifscCode ?? '').trim().toUpperCase();
      bankName = (dto.bankName ?? '').trim() || null;
      if (!/^\d{9,18}$/.test(rawAcct)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_BANK_ACCOUNT_NUMBER',
          title: 'Invalid Bank Account Number',
          farmerFriendlyDetail: 'Bank account number must contain 9 to 18 digits.',
        });
      }
      if (!IFSC_REGEX.test(rawIfsc)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_IFSC_CODE',
          title: 'Invalid IFSC Code',
          farmerFriendlyDetail: 'Please enter a valid 11-character Indian IFSC code (e.g., SBIN0001234).',
        });
      }
      ifscCode = rawIfsc;
      maskedAccount = maskBankAccountNumber(rawAcct);
      fingerprint = computePayoutAccountFingerprint('BANK_ACCOUNT', rawAcct, rawIfsc);
      const enc = encryptSensitivePayoutPayloadWithMeta({
        payoutMethod: 'BANK_ACCOUNT',
        accountHolderName: holderName,
        accountNumber: rawAcct,
        ifscCode: rawIfsc,
        bankName,
      });
      encryptedPayload = enc.ciphertext;
      encryptionKeyVersion = enc.keyVersion;
      encryptionKeyId = enc.keyId;
    } else if (dto.payoutMethod === 'UPI') {
      const rawUpi = (dto.upiId ?? '').trim().toLowerCase();
      if (!UPI_REGEX.test(rawUpi)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_UPI_ID',
          title: 'Invalid UPI ID',
          farmerFriendlyDetail: 'Please enter a valid UPI ID (e.g., farmername@sbi).',
        });
      }
      maskedUpi = maskUpiId(rawUpi);
      fingerprint = computePayoutAccountFingerprint('UPI', rawUpi);
      const enc = encryptSensitivePayoutPayloadWithMeta({
        payoutMethod: 'UPI',
        accountHolderName: holderName,
        upiId: rawUpi,
      });
      encryptedPayload = enc.ciphertext;
      encryptionKeyVersion = enc.keyVersion;
      encryptionKeyId = enc.keyId;
    } else {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_PAYOUT_METHOD',
        title: 'Unsupported Payout Method',
        farmerFriendlyDetail: 'Payout method must be BANK_ACCOUNT or UPI.',
      });
    }

    const notifications: PendingNotificationPayload[] = [];

    const result = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      if (info.primaryRole === 'BUYER') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FARMER_ROLE_REQUIRED',
          title: 'Farmer Account Required',
          farmerFriendlyDetail: 'Only farmer workspaces can configure settlement payout accounts.',
        });
      }

      const existing = await tx.query<PayoutAccountRow>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts
         WHERE tenant_id = $1 AND account_fingerprint_sha256 = $2
         LIMIT 1`,
        [actor.tenantId, fingerprint]
      );
      if (existing.rows[0]) {
        return this.mapPayoutAccountRow(existing.rows[0]);
      }

      const countRes = await tx.query<{ cnt: string | number }>(
        `SELECT COUNT(*) AS cnt FROM public.marketplace_farmer_payout_accounts
         WHERE tenant_id = $1 AND account_status = 'ACTIVE'`,
        [actor.tenantId]
      );
      const isDefault = dto.setAsDefault === true || this.toInt(countRes.rows[0]?.cnt) === 0;
      if (isDefault) {
        await tx.query(
          `UPDATE public.marketplace_farmer_payout_accounts
           SET is_default = FALSE, updated_at = clock_timestamp()
           WHERE tenant_id = $1 AND is_default = TRUE`,
          [actor.tenantId]
        );
      }

      const id = generateUuidV7();
      const pid = buildPublicDisplayId('KRS', 'IN', 'PAC', id);
      const ins = await tx.query<PayoutAccountRow>(
        `INSERT INTO public.marketplace_farmer_payout_accounts (
           id, tenant_id, farmer_user_id, public_display_id, payout_method,
           account_holder_name, bank_name, ifsc_code,
           masked_account_number, masked_upi_id,
           encrypted_account_payload, encryption_key_version, encryption_key_id, account_fingerprint_sha256,
           verification_status, is_default, account_status
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10,
           $11, $12, $13, $14,
           'VERIFICATION_PENDING', $15, 'ACTIVE'
         )
         RETURNING *`,
        [
          id,
          actor.tenantId,
          actor.userId,
          pid,
          dto.payoutMethod,
          holderName,
          bankName,
          ifscCode,
          maskedAccount,
          maskedUpi,
          encryptedPayload,
          encryptionKeyVersion,
          encryptionKeyId,
          fingerprint,
          isDefault,
        ]
      );
      const row = ins.rows[0];

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARMER_PAYOUT_ACCOUNT',
        entityId: row.id,
        actionType: 'PAYOUT_ACCOUNT_ADDED',
        summaryText: `Farmer added ${dto.payoutMethod} payout account (${maskedAccount ?? maskedUpi})`,
        payload: {
          payoutMethod: dto.payoutMethod,
          maskedAccountNumber: maskedAccount,
          maskedUpiId: maskedUpi,
          ifscCode,
          verificationStatus: 'VERIFICATION_PENDING',
        },
      });

      notifications.push({
        recipientTenantId: actor.tenantId,
        recipientUserId: actor.userId,
        recipientRole: 'FARMER',
        notificationType: 'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED',
        entityType: 'FARMER_PAYOUT_ACCOUNT',
        entityId: row.id,
        titleKey: 'notif.payout_account_verify.title',
        bodyKey: 'notif.payout_account_verify.body',
        localizedTitle: {
          en: 'Payout Account Pending Verification',
          hi: 'भुगतान खाता सत्यापन प्रतीक्षारत',
          mr: 'पेमेंट खाते पडताळणी प्रलंबित',
        },
        localizedBody: {
          en: `Your ${dto.payoutMethod === 'UPI' ? 'UPI' : 'bank'} account (${maskedAccount ?? maskedUpi}) has been saved securely and awaits verification before settlement.`,
          hi: `आपका खाता (${maskedAccount ?? maskedUpi}) सुरक्षित रूप से सहेजा गया है और निपटान से पहले सत्यापन के लिए प्रतीक्षारत है।`,
          mr: `तुमचे खाते (${maskedAccount ?? maskedUpi}) सुरक्षितपणे जतन केले गेले आहे आणि सेटलमेंटपूर्वी पडताळणी प्रलंबित आहे.`,
        },
        fallbackText: `Payout account ${maskedAccount ?? maskedUpi} pending verification`,
        dedupKey: `payout_verify_${row.id}`,
      });

      return this.mapPayoutAccountRow(row);
    });

    await this.emitNotifications(notifications);
    return result;
  }

  public async listFarmerPayoutAccounts(
    actor: RequestActorContext,
    asAdmin = false
  ): Promise<{ readonly items: readonly FarmerPayoutAccountDto[]; readonly totalCount: number }> {
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    if (asAdmin) {
      if (!info.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FINANCE_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail: 'Only finance administrators can view all payout accounts.',
        });
      }
      const rows = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        const res = await tx.query<{ data: PayoutAccountRow[] }>(
          `SELECT public.app_gc10_admin_list_json('PAYOUT_ACCOUNTS', 'ALL', 200) AS data`
        );
        return (res.rows[0]?.data ?? []) as PayoutAccountRow[];
      });
      const items = rows.map((r) => this.mapPayoutAccountRow(r));
      return { items, totalCount: items.length };
    }
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<PayoutAccountRow>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts
         WHERE tenant_id = $1 AND account_status = 'ACTIVE'
         ORDER BY is_default DESC, created_at DESC`,
        [actor.tenantId]
      );
      const items = res.rows.map((r) => this.mapPayoutAccountRow(r));
      return { items, totalCount: items.length };
    });
  }

  /**
   * Safely archives/deactivates a farmer payout account without deleting
   * historical ledger/settlement references. Blocks deactivation if referenced
   * by an active in-flight settlement batch.
   */
  public async deactivateFarmerPayoutAccount(
    actor: RequestActorContext,
    accountId: string,
    reason?: string
  ): Promise<FarmerPayoutAccountDto> {
    const id = this.assertUuid(accountId, 'accountId');
    const cleanReason =
      (reason ?? '').trim().slice(0, 240) || 'Archived by farmer from active payout accounts';

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );

    let executionTenantId = actor.tenantId;
    if (callerInfo.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYOUT_ACCOUNT', id);
      if (!resolved) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
          title: 'Payout Account Not Found',
          farmerFriendlyDetail: 'Payout account could not be found.',
        });
      }
      executionTenantId = resolved.farmerTenantId;
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const existingRes = await tx.query<PayoutAccountRow>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts
         WHERE id = $1 AND tenant_id = $2
         FOR UPDATE`,
        [id, executionTenantId]
      );
      const acct = existingRes.rows[0];
      if (!acct) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
          title: 'Payout Account Not Found',
          farmerFriendlyDetail: 'Payout account could not be found in your workspace.',
        });
      }

      if (acct.account_status === 'INACTIVE') {
        return this.mapPayoutAccountRow(acct);
      }

      const activeBatchRes = await tx.query<{ cnt: string | number }>(
        `SELECT COUNT(*) AS cnt
         FROM public.marketplace_settlement_batches
         WHERE farmer_tenant_id = $1
           AND payout_account_id = $2
           AND settlement_status IN (
             'SETTLEMENT_PENDING',
             'APPROVED',
             'SETTLEMENT_PROCESSING',
             'PAYOUT_INITIATED',
             'PAYOUT_PENDING'
           )`,
        [executionTenantId, id]
      );
      if (this.toInt(activeBatchRes.rows[0]?.cnt) > 0) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_PAYOUT_ACCOUNT_IN_ACTIVE_SETTLEMENT',
          title: 'Active Settlement In Progress',
          farmerFriendlyDetail:
            'This payout account is linked to an in-progress settlement batch and cannot be archived until settlement completes.',
        });
      }

      const updRes = await tx.query<PayoutAccountRow>(
        `UPDATE public.marketplace_farmer_payout_accounts
         SET account_status = 'INACTIVE',
             is_default = FALSE,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [id]
      );
      const updated = updRes.rows[0];

      if (acct.is_default) {
        await tx.query(
          `UPDATE public.marketplace_farmer_payout_accounts
           SET is_default = TRUE, updated_at = clock_timestamp()
           WHERE id = (
             SELECT id
             FROM public.marketplace_farmer_payout_accounts
             WHERE tenant_id = $1 AND account_status = 'ACTIVE' AND id <> $2
             ORDER BY CASE WHEN verification_status = 'VERIFIED' THEN 0 ELSE 1 END, created_at DESC
             LIMIT 1
           )`,
          [executionTenantId, id]
        );
      }

      await this.recordAuditEvent(tx, {
        tenantId: executionTenantId,
        actorUserId: actor.userId,
        entityType: 'FARMER_PAYOUT_ACCOUNT',
        entityId: id,
        actionType: 'PAYOUT_ACCOUNT_DEACTIVATED',
        summaryText: `Archived payout account ${acct.public_display_id}: ${cleanReason}`,
        payload: {
          publicDisplayId: acct.public_display_id,
          payoutMethod: acct.payout_method,
          previousStatus: acct.account_status,
          newStatus: 'INACTIVE',
          reason: cleanReason,
        },
      });

      return this.mapPayoutAccountRow(updated);
    });
  }

  public async verifyFarmerPayoutAccount(
    actor: RequestActorContext,
    accountId: string,
    dto: VerifyFarmerPayoutAccountRequestDto
  ): Promise<FarmerPayoutAccountDto> {
    await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(accountId, 'accountId');
    if (dto.decision !== 'VERIFIED' && dto.decision !== 'REJECTED') {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_VERIFICATION_DECISION',
        title: 'Invalid Decision',
        farmerFriendlyDetail: 'Decision must be VERIFIED or REJECTED.',
      });
    }

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYOUT_ACCOUNT', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
        title: 'Payout Account Not Found',
        farmerFriendlyDetail: 'Payout account could not be found.',
      });
    }

    return this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const upd = await tx.query<PayoutAccountRow>(
        `UPDATE public.marketplace_farmer_payout_accounts
         SET verification_status = $2::VARCHAR,
             verification_notes = $3,
             verified_by_user_id = $4,
             verified_at = CASE WHEN $2::VARCHAR = 'VERIFIED' THEN clock_timestamp() ELSE NULL END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [id, dto.decision, dto.notes?.trim() || null, actor.userId]
      );
      const row = upd.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
          title: 'Payout Account Not Found',
          farmerFriendlyDetail: 'Payout account could not be found.',
        });
      }

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'FARMER_PAYOUT_ACCOUNT',
        entityId: row.id,
        actionType: `PAYOUT_ACCOUNT_${dto.decision}`,
        summaryText: `Admin marked payout account ${row.masked_account_number ?? row.masked_upi_id} as ${dto.decision}`,
        payload: {
          decision: dto.decision,
          notes: dto.notes?.trim() || null,
        },
      });

      return this.mapPayoutAccountRow(row);
    });
  }

  // ==========================================================================
  // 4. FARMER PAYABLES & SETTLEMENT BATCH LIFECYCLE
  // ==========================================================================
  public async listFarmerPayables(
    actor: RequestActorContext,
    options: { readonly asAdmin?: boolean; readonly status?: string } = {}
  ): Promise<{ readonly items: readonly FarmerPayableDto[]; readonly totalCount: number }> {
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );

    if (options.asAdmin) {
      if (!info.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FINANCE_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail: 'Only finance administrators can view all farmer payables.',
        });
      }
      const rows = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        const res = await tx.query<{ data: PayableRow[] }>(
          `SELECT public.app_gc10_admin_list_json('PAYABLES', $1::VARCHAR, 200) AS data`,
          [options.status ?? 'ALL']
        );
        return (res.rows[0]?.data ?? []) as PayableRow[];
      });
      // Refresh eligibility for orders that transitioned to DELIVERED/COMPLETED after payment
      const refreshed: FarmerPayableDto[] = [];
      for (const r of rows) {
        const updated = await this.db.withTenantTransaction(r.farmer_tenant_id, async (tx) => {
          const ordRes = await tx.query<OrderRow>(
            `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
            [r.order_id]
          );
          if (!ordRes.rows[0]) return this.mapPayableRow(r);
          const { payable } = await this.resolveAndSnapshotOrderCommissionAndPayable(
            tx,
            ordRes.rows[0],
            actor.userId
          );
          return this.mapPayableRow(payable);
        });
        if (!options.status || options.status === 'ALL' || updated.payableStatus === options.status) {
          refreshed.push(updated);
        }
      }
      return { items: refreshed, totalCount: refreshed.length };
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      // Refresh any existing payables for this farmer whose orders may now be DELIVERED/COMPLETED
      const rawRes = await tx.query<PayableRow>(
        `SELECT * FROM public.marketplace_farmer_payables
         WHERE farmer_tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [actor.tenantId]
      );
      const items: FarmerPayableDto[] = [];
      for (const r of rawRes.rows) {
        const ordRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
          [r.order_id]
        );
        const mapped = ordRes.rows[0]
          ? this.mapPayableRow(
              (await this.resolveAndSnapshotOrderCommissionAndPayable(tx, ordRes.rows[0], actor.userId))
                .payable
            )
          : this.mapPayableRow(r);
        if (!options.status || options.status === 'ALL' || mapped.payableStatus === options.status) {
          items.push(mapped);
        }
      }
      return { items, totalCount: items.length };
    });
  }

  public async togglePayableHold(
    actor: RequestActorContext,
    payableId: string,
    dto: TogglePayableHoldRequestDto
  ): Promise<FarmerPayableDto> {
    await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(payableId, 'payableId');
    const reason = (dto.reason ?? '').trim();
    if (reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_HOLD_REASON_REQUIRED',
        title: 'Reason Required',
        farmerFriendlyDetail: 'A clear reason is required to place or release a settlement hold.',
      });
    }

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYABLE', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PAYABLE_NOT_FOUND',
        title: 'Payable Not Found',
        farmerFriendlyDetail: 'Farmer payable record was not found.',
      });
    }

    return this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const pRes = await tx.query<PayableRow>(
        `SELECT * FROM public.marketplace_farmer_payables WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const payable = pRes.rows[0];
      if (!payable) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYABLE_NOT_FOUND',
          title: 'Payable Not Found',
          farmerFriendlyDetail: 'Farmer payable record was not found.',
        });
      }
      await tx.query(
        `UPDATE public.marketplace_farmer_payables
         SET is_on_hold = $2,
             hold_reason = CASE WHEN $2 THEN $3 ELSE NULL END,
             updated_at = clock_timestamp()
         WHERE id = $1`,
        [id, Boolean(dto.hold), reason]
      );

      const ordRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [payable.order_id]
      );
      const { payable: refreshed } = await this.resolveAndSnapshotOrderCommissionAndPayable(
        tx,
        ordRes.rows[0],
        actor.userId
      );

      if (dto.hold) {
        await tx.query(
          `UPDATE public.marketplace_orders SET financial_status = 'SETTLEMENT_ON_HOLD', updated_at = clock_timestamp() WHERE id = $1`,
          [payable.order_id]
        );
      }

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'FARMER_PAYABLE',
        entityId: id,
        actionType: dto.hold ? 'PAYABLE_HOLD_PLACED' : 'PAYABLE_HOLD_RELEASED',
        summaryText: `${dto.hold ? 'Placed' : 'Released'} settlement hold on ${payable.order_reference}: ${reason}`,
        payload: { hold: dto.hold, reason },
      });

      return this.mapPayableRow(refreshed);
    });
  }

  public async createSettlementBatch(
    actor: RequestActorContext,
    dto: CreateSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const farmerTenantId = this.assertUuid(dto.farmerTenantId, 'farmerTenantId');
    if (!Array.isArray(dto.payableAllocations) || dto.payableAllocations.length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_EMPTY_SETTLEMENT_BATCH',
        title: 'No Payables Selected',
        farmerFriendlyDetail: 'At least one eligible farmer payable is required to create a settlement batch.',
      });
    }

    const idempotencyKey =
      dto.idempotencyKey && dto.idempotencyKey.trim().length > 0
        ? dto.idempotencyKey.trim().slice(0, 120)
        : `stl-${generateUuidV7()}`;

    return this.db.withTenantTransaction(farmerTenantId, async (tx) => {
      // 1. Idempotency check
      const existingBatch = await tx.query<SettlementBatchRow>(
        `SELECT * FROM public.marketplace_settlement_batches WHERE idempotency_key = $1 LIMIT 1`,
        [idempotencyKey]
      );
      if (existingBatch.rows[0]) {
        return this.hydrateSettlementBatch(tx, existingBatch.rows[0], true);
      }

      // 2. Resolve verified payout account for farmer
      const acctRes = dto.payoutAccountId
        ? await tx.query<PayoutAccountRow>(
            `SELECT * FROM public.marketplace_farmer_payout_accounts
             WHERE tenant_id = $1 AND id = $2 AND account_status = 'ACTIVE'
             LIMIT 1`,
            [farmerTenantId, this.assertUuid(dto.payoutAccountId, 'payoutAccountId')]
          )
        : await tx.query<PayoutAccountRow>(
            `SELECT * FROM public.marketplace_farmer_payout_accounts
             WHERE tenant_id = $1 AND account_status = 'ACTIVE' AND verification_status = 'VERIFIED'
             ORDER BY is_default DESC, created_at DESC
             LIMIT 1`,
            [farmerTenantId]
          );
      const payoutAccount = acctRes.rows[0];
      if (!payoutAccount || payoutAccount.verification_status !== 'VERIFIED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_VERIFIED_PAYOUT_ACCOUNT_REQUIRED',
          title: 'Verified Payout Account Required',
          farmerFriendlyDetail:
            'Farmer must have an active, verified bank or UPI payout account before creating a settlement batch.',
        });
      }

      // 3. Deterministically lock & validate every payable
      const uniquePayableIds = new Set<string>();
      const sortedAllocations = [...dto.payableAllocations]
        .map((a) => ({
          payableId: this.assertUuid(a.payableId, 'payableId'),
          allocatedPayoutPaise: a.allocatedPayoutPaise,
        }))
        .sort((a, b) => a.payableId.localeCompare(b.payableId));

      let totalGrossPaise = 0;
      let totalCommissionPaise = 0;
      let totalRefundAdjPaise = 0;
      let totalNetPayoutPaise = 0;

      const resolvedItems: Array<{
        payable: PayableRow;
        allocatedPaise: number;
      }> = [];

      for (const alloc of sortedAllocations) {
        if (uniquePayableIds.has(alloc.payableId)) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_DUPLICATE_PAYABLE_IN_BATCH',
            title: 'Duplicate Payable in Batch',
            farmerFriendlyDetail: 'Each farmer payable may appear only once in a settlement batch.',
          });
        }
        uniquePayableIds.add(alloc.payableId);

        const pRes = await tx.query<PayableRow>(
          `SELECT * FROM public.marketplace_farmer_payables
           WHERE id = $1 AND farmer_tenant_id = $2
           FOR UPDATE`,
          [alloc.payableId, farmerTenantId]
        );
        const lockedPayable = pRes.rows[0];
        if (!lockedPayable) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PAYABLE_NOT_FOUND',
            title: 'Payable Not Found',
            farmerFriendlyDetail: `Farmer payable ${alloc.payableId} not found for this farmer.`,
          });
        }

        // Refresh eligibility directly against locked order before settling
        const ordRes = await tx.query<OrderRow>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
          [lockedPayable.order_id]
        );
        const order = ordRes.rows[0];
        if (!order) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_ORDER_NOT_FOUND',
            title: 'Order Not Found',
            farmerFriendlyDetail: 'Linked order missing for payable.',
          });
        }
        const { payable } = await this.resolveAndSnapshotOrderCommissionAndPayable(
          tx,
          order,
          actor.userId
        );

        // STRICT GUARD: Never settle an unpaid, disputed, held, or ineligible order!
        if (this.toInt(payable.confirmed_paid_paise) <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_UNPAID_ORDER_CANNOT_SETTLE',
            title: 'Unpaid Order Blocked',
            farmerFriendlyDetail: `Order ${payable.order_reference} has no confirmed buyer payment and cannot be settled.`,
          });
        }
        if (payable.is_on_hold || payable.payable_status === 'SETTLEMENT_ON_HOLD') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_PAYABLE_ON_HOLD',
            title: 'Payable On Hold',
            farmerFriendlyDetail: `Order ${payable.order_reference} is on settlement hold.`,
          });
        }
        if (
          payable.payable_status === 'SETTLEMENT_PENDING' ||
          payable.payable_status === 'SETTLEMENT_PROCESSING'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_DUPLICATE_SETTLEMENT_BLOCKED',
            title: 'Already In Active Settlement',
            farmerFriendlyDetail: `Order ${payable.order_reference} is already included in an active settlement batch.`,
          });
        }
        if (
          payable.payable_status !== 'ELIGIBLE' &&
          payable.payable_status !== 'PARTIALLY_SETTLED'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_PAYABLE_NOT_ELIGIBLE',
            title: 'Payable Not Eligible for Settlement',
            farmerFriendlyDetail: `Order ${payable.order_reference} is not eligible for settlement (status: ${payable.payable_status}).`,
          });
        }

        const remaining = this.toInt(payable.remaining_payable_paise);
        const allocatedPaise =
          alloc.allocatedPayoutPaise !== undefined && alloc.allocatedPayoutPaise !== null
            ? alloc.allocatedPayoutPaise
            : remaining;
        if (!Number.isInteger(allocatedPaise) || allocatedPaise <= 0 || allocatedPaise > remaining) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_SETTLEMENT_ALLOCATION',
            title: 'Invalid Settlement Allocation',
            farmerFriendlyDetail: `Allocated amount for ${payable.order_reference} must be between ₹0.01 and ${this.formatInr(remaining)}.`,
          });
        }

        totalGrossPaise += this.toInt(payable.gross_order_amount_paise);
        totalCommissionPaise += this.toInt(payable.commission_deducted_paise);
        totalRefundAdjPaise += this.toInt(payable.refund_adjusted_paise);
        totalNetPayoutPaise += allocatedPaise;
        resolvedItems.push({ payable, allocatedPaise });
      }

      const batchId = generateUuidV7();
      const suffix = batchId.replace(/-/g, '').slice(-6).toUpperCase();
      const batchReference = `STL-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'STL', batchId);
      const payoutSnapshot = {
        payoutAccountId: payoutAccount.id,
        payoutMethod: payoutAccount.payout_method,
        accountHolderName: payoutAccount.account_holder_name,
        bankName: payoutAccount.bank_name,
        ifscCode: payoutAccount.ifsc_code,
        maskedAccountNumber: payoutAccount.masked_account_number,
        maskedUpiId: payoutAccount.masked_upi_id,
      };

      const batchRes = await tx.query<SettlementBatchRow>(
        `INSERT INTO public.marketplace_settlement_batches (
           id, batch_reference, public_display_id, idempotency_key,
           farmer_tenant_id, payout_account_id, payout_account_snapshot_json,
           total_gross_paise, total_commission_paise, total_refund_adjustments_paise,
           total_net_payout_paise, currency_code, item_count,
           settlement_status, payout_provider, created_by_user_id, notes
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7::jsonb,
           $8, $9, $10,
           $11, 'INR', $12,
           'SETTLEMENT_PENDING', $13, $14, $15
         )
         RETURNING *`,
        [
          batchId,
          batchReference,
          publicDisplayId,
          idempotencyKey,
          farmerTenantId,
          payoutAccount.id,
          JSON.stringify(payoutSnapshot),
          totalGrossPaise,
          totalCommissionPaise,
          totalRefundAdjPaise,
          totalNetPayoutPaise,
          resolvedItems.length,
          dto.payoutProvider ?? 'SANDBOX_MOCK',
          actor.userId,
          dto.notes?.trim() || null,
        ]
      );
      const batch = batchRes.rows[0];

      for (const item of resolvedItems) {
        await tx.query(
          `INSERT INTO public.marketplace_settlement_items (
             id, settlement_batch_id, farmer_payable_id, order_id, order_reference,
             farmer_tenant_id, allocated_payout_paise, item_status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')`,
          [
            generateUuidV7(),
            batch.id,
            item.payable.id,
            item.payable.order_id,
            item.payable.order_reference,
            farmerTenantId,
            item.allocatedPaise,
          ]
        );

        await tx.query(
          `UPDATE public.marketplace_farmer_payables
           SET payable_status = 'SETTLEMENT_PENDING',
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [item.payable.id]
        );

        await tx.query(
          `UPDATE public.marketplace_orders
           SET financial_status = 'SETTLEMENT_PENDING',
               updated_at = clock_timestamp()
           WHERE id = $1`,
          [item.payable.order_id]
        );
      }

      await tx.query(
        `INSERT INTO public.marketplace_settlement_events (
           id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
           event_type, actor_role, actor_user_id, actor_display_name, reason_text, metadata_json
         ) VALUES (
           $1, $2, $3, NULL, 'SETTLEMENT_PENDING',
           'SETTLEMENT_BATCH_CREATED', 'ADMIN', $4, $5, $6, $7::jsonb
         )`,
        [
          generateUuidV7(),
          batch.id,
          farmerTenantId,
          actor.userId,
          adminInfo.displayName,
          dto.notes?.trim() || `Created batch with ${resolvedItems.length} payable item(s)`,
          JSON.stringify({
            totalNetPayoutPaise,
            itemCount: resolvedItems.length,
          }),
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'SETTLEMENT_BATCH',
        entityId: batch.id,
        actionType: 'SETTLEMENT_BATCH_CREATED',
        summaryText: `Admin created settlement batch ${batchReference} (${this.formatInr(totalNetPayoutPaise)})`,
        payload: {
          batchReference,
          itemCount: resolvedItems.length,
          totalNetPayoutPaise,
          payoutAccountSnapshot: payoutSnapshot,
        },
      });

      return this.hydrateSettlementBatch(tx, batch, false);
    });
  }

  public async approveSettlementBatch(
    actor: RequestActorContext,
    settlementId: string,
    dto: ApproveSettlementBatchRequestDto = {}
  ): Promise<SettlementBatchDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(settlementId, 'settlementId');

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'SETTLEMENT', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
        title: 'Settlement Batch Not Found',
        farmerFriendlyDetail: 'Settlement batch was not found.',
      });
    }

    const notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const bRes = await tx.query<SettlementBatchRow>(
        `SELECT * FROM public.marketplace_settlement_batches WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const batch = bRes.rows[0];
      if (!batch) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
          title: 'Settlement Batch Not Found',
          farmerFriendlyDetail: 'Settlement batch was not found.',
        });
      }
      if (batch.settlement_status === 'APPROVED') {
        return this.hydrateSettlementBatch(tx, batch, true);
      }
      if (batch.settlement_status !== 'SETTLEMENT_PENDING') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_SETTLEMENT_TRANSITION',
          title: 'Cannot Approve Settlement',
          farmerFriendlyDetail: `Only SETTLEMENT_PENDING batches can be approved (current: ${batch.settlement_status}).`,
        });
      }

      const upd = await tx.query<SettlementBatchRow>(
        `UPDATE public.marketplace_settlement_batches
         SET settlement_status = 'APPROVED',
             approved_by_user_id = $2,
             approved_at = clock_timestamp(),
             notes = COALESCE($3, notes),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [id, actor.userId, dto.notes?.trim() || null]
      );
      await tx.query(
        `UPDATE public.marketplace_settlement_items
         SET item_status = 'APPROVED', updated_at = clock_timestamp()
         WHERE settlement_batch_id = $1 AND item_status = 'PENDING'`,
        [id]
      );

      await tx.query(
        `INSERT INTO public.marketplace_settlement_events (
           id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
           event_type, actor_role, actor_user_id, actor_display_name, reason_text
         ) VALUES (
           $1, $2, $3, 'SETTLEMENT_PENDING', 'APPROVED',
           'SETTLEMENT_APPROVED', 'ADMIN', $4, $5, $6
         )`,
        [
          generateUuidV7(),
          id,
          resolved.farmerTenantId,
          actor.userId,
          adminInfo.displayName,
          dto.notes?.trim() || 'Approved for payout processing',
        ]
      );

      const farmerUserRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.user_accounts WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [resolved.farmerTenantId]
      );
      const farmerUserId = farmerUserRes.rows[0]?.id;
      if (farmerUserId) {
        const netPaise = this.toInt(batch.total_net_payout_paise);
        notifications.push({
          recipientTenantId: resolved.farmerTenantId,
          recipientUserId: farmerUserId,
          recipientRole: 'FARMER',
          notificationType: 'SETTLEMENT_APPROVED',
          entityType: 'SETTLEMENT_BATCH',
          entityId: id,
          titleKey: 'notif.settlement_approved.title',
          bodyKey: 'notif.settlement_approved.body',
          localizedTitle: {
            en: `Settlement Approved (${batch.batch_reference})`,
            hi: `निपटान स्वीकृत (${batch.batch_reference})`,
            mr: `सेटलमेंट मंजूर (${batch.batch_reference})`,
          },
          localizedBody: {
            en: `Your settlement batch ${batch.batch_reference} of ${this.formatInr(netPaise)} has been approved for payout.`,
            hi: `आपका ${this.formatInr(netPaise)} का निपटान बैच (${batch.batch_reference}) भुगतान के लिए स्वीकृत हुआ है।`,
            mr: `तुमचा ${this.formatInr(netPaise)} चा सेटलमेंट बॅच (${batch.batch_reference}) पेआउटसाठी मंजूर झाला आहे.`,
          },
          fallbackText: `Settlement ${batch.batch_reference} approved (${this.formatInr(netPaise)})`,
          dedupKey: `stl_appr_${id}`,
        });
      }

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'SETTLEMENT_BATCH',
        entityId: id,
        actionType: 'SETTLEMENT_APPROVED',
        summaryText: `Approved settlement batch ${batch.batch_reference}`,
        payload: { batchReference: batch.batch_reference, notes: dto.notes ?? null },
      });

      return this.hydrateSettlementBatch(tx, upd.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async processSettlementBatch(
    actor: RequestActorContext,
    settlementId: string,
    dto: ProcessSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(settlementId, 'settlementId');

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'SETTLEMENT', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
        title: 'Settlement Batch Not Found',
        farmerFriendlyDetail: 'Settlement batch was not found.',
      });
    }

    const notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const bRes = await tx.query<SettlementBatchRow>(
        `SELECT * FROM public.marketplace_settlement_batches WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const batch = bRes.rows[0];
      if (!batch) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
          title: 'Settlement Batch Not Found',
          farmerFriendlyDetail: 'Settlement batch was not found.',
        });
      }

      const itemsRes = await tx.query<SettlementItemRow>(
        `SELECT * FROM public.marketplace_settlement_items WHERE settlement_batch_id = $1 FOR UPDATE`,
        [id]
      );
      const farmerUserRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.user_accounts WHERE tenant_id = $1 ORDER BY created_at ASC LIMIT 1`,
        [resolved.farmerTenantId]
      );
      const farmerUserId = farmerUserRes.rows[0]?.id ?? null;
      const netPaise = this.toInt(batch.total_net_payout_paise);

      if (dto.action === 'COMPLETE') {
        const payoutRef = (dto.payoutReference ?? '').trim();
        if (payoutRef.length < 4) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_PAYOUT_REFERENCE_REQUIRED',
            title: 'Verified Payout Reference Required',
            farmerFriendlyDetail:
              'Never mark a settlement completed without a verified bank/UPI/adapter payout reference (minimum 4 characters).',
          });
        }

        if (batch.settlement_status === 'SETTLEMENT_COMPLETED') {
          if (batch.payout_reference === payoutRef) {
            return this.hydrateSettlementBatch(tx, batch, true);
          }
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_SETTLEMENT_ALREADY_COMPLETED',
            title: 'Settlement Already Completed',
            farmerFriendlyDetail: `Batch ${batch.batch_reference} was already completed with reference ${batch.payout_reference}.`,
          });
        }

        if (
          batch.settlement_status !== 'APPROVED' &&
          batch.settlement_status !== 'SETTLEMENT_PROCESSING'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_SETTLEMENT_MUST_BE_APPROVED',
            title: 'Approval Required',
            farmerFriendlyDetail: `Batch must be APPROVED before completion (current: ${batch.settlement_status}).`,
          });
        }

        const updBatch = await tx.query<SettlementBatchRow>(
          `UPDATE public.marketplace_settlement_batches
           SET settlement_status = 'SETTLEMENT_COMPLETED',
               payout_reference = $2,
               processed_by_user_id = $3,
               processed_at = COALESCE(processed_at, clock_timestamp()),
               completed_at = clock_timestamp(),
               failure_reason = NULL,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1
           RETURNING *`,
          [id, payoutRef, actor.userId]
        );

        for (const item of itemsRes.rows) {
          const allocated = this.toInt(item.allocated_payout_paise);
          await tx.query(
            `UPDATE public.marketplace_settlement_items
             SET item_status = 'COMPLETED', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.id]
          );

          const pRes = await tx.query<PayableRow>(
            `SELECT * FROM public.marketplace_farmer_payables WHERE id = $1 FOR UPDATE`,
            [item.farmer_payable_id]
          );
          const p = pRes.rows[0];
          if (p) {
            const nextSettled = this.toInt(p.settled_amount_paise) + allocated;
            const netPayable = this.toInt(p.net_payable_paise);
            const nextRemaining = Math.max(0, netPayable - nextSettled);
            const nextStatus: FarmerPayableStatus =
              nextRemaining === 0 ? 'SETTLEMENT_COMPLETED' : 'PARTIALLY_SETTLED';

            await tx.query(
              `UPDATE public.marketplace_farmer_payables
               SET settled_amount_paise = $2::BIGINT,
                   remaining_payable_paise = $3::BIGINT,
                   payable_status = $4::VARCHAR,
                   fully_settled_at = CASE WHEN $3::BIGINT = 0 THEN clock_timestamp() ELSE fully_settled_at END,
                   updated_at = clock_timestamp(),
                   version = version + 1
               WHERE id = $1`,
              [p.id, nextSettled, nextRemaining, nextStatus]
            );

            await tx.query(
              `UPDATE public.marketplace_orders
               SET settled_amount_paise = $2::BIGINT,
                   financial_status = CASE WHEN $3::BIGINT = 0 THEN 'SETTLEMENT_COMPLETED' ELSE 'SETTLEMENT_PROCESSING' END,
                   updated_at = clock_timestamp()
               WHERE id = $1`,
              [p.order_id, nextSettled, nextRemaining]
            );
          }
        }

        await tx.query(
          `INSERT INTO public.marketplace_settlement_events (
             id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
             event_type, actor_role, actor_user_id, actor_display_name, reason_text, metadata_json
           ) VALUES (
             $1, $2, $3, $4, 'SETTLEMENT_COMPLETED',
             'SETTLEMENT_PAYOUT_COMPLETED', 'ADMIN', $5, $6, $7, $8::jsonb
           )`,
          [
            generateUuidV7(),
            id,
            resolved.farmerTenantId,
            batch.settlement_status,
            actor.userId,
            adminInfo.displayName,
            dto.reason?.trim() || `Payout confirmed with reference ${payoutRef}`,
            JSON.stringify({ payoutReference: payoutRef, totalNetPayoutPaise: netPaise }),
          ]
        );

        if (farmerUserId) {
          notifications.push({
            recipientTenantId: resolved.farmerTenantId,
            recipientUserId: farmerUserId,
            recipientRole: 'FARMER',
            notificationType: 'SETTLEMENT_PROCESSED',
            entityType: 'SETTLEMENT_BATCH',
            entityId: id,
            titleKey: 'notif.settlement_processed.title',
            bodyKey: 'notif.settlement_processed.body',
            localizedTitle: {
              en: `Settlement Completed (${batch.batch_reference})`,
              hi: `निपटान भुगतान पूर्ण (${batch.batch_reference})`,
              mr: `सेटलमेंट पूर्ण झाले (${batch.batch_reference})`,
            },
            localizedBody: {
              en: `${this.formatInr(netPaise)} settled to your verified payout account (Ref: ${payoutRef}).`,
              hi: `${this.formatInr(netPaise)} आपके सत्यापित खाते में जमा किया गया (संदर्भ: ${payoutRef})।`,
              mr: `${this.formatInr(netPaise)} तुमच्या पडताळलेल्या खात्यात जमा झाले (संदर्भ: ${payoutRef}).`,
            },
            fallbackText: `Settlement ${batch.batch_reference} completed (${this.formatInr(netPaise)}, ref ${payoutRef})`,
            dedupKey: `stl_done_${id}`,
          });
        }

        await this.recordAuditEvent(tx, {
          tenantId: resolved.farmerTenantId,
          actorUserId: actor.userId,
          entityType: 'SETTLEMENT_BATCH',
          entityId: id,
          actionType: 'SETTLEMENT_COMPLETED',
          summaryText: `Completed settlement batch ${batch.batch_reference} (${this.formatInr(netPaise)}, ref ${payoutRef})`,
          payload: { payoutReference: payoutRef, totalNetPayoutPaise: netPaise },
        });

        return this.hydrateSettlementBatch(tx, updBatch.rows[0], false);
      }

      if (dto.action === 'FAIL') {
        const failReason = (dto.reason ?? '').trim();
        if (failReason.length < 3) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_FAILURE_REASON_REQUIRED',
            title: 'Failure Reason Required',
            farmerFriendlyDetail: 'Please record the payout failure reason.',
          });
        }
        if (batch.settlement_status === 'SETTLEMENT_COMPLETED') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_CANNOT_FAIL_COMPLETED_SETTLEMENT',
            title: 'Already Completed',
            farmerFriendlyDetail: 'Completed settlements cannot be marked failed.',
          });
        }

        const updBatch = await tx.query<SettlementBatchRow>(
          `UPDATE public.marketplace_settlement_batches
           SET settlement_status = 'SETTLEMENT_FAILED',
               failure_reason = $2,
               processed_by_user_id = $3,
               processed_at = clock_timestamp(),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1
           RETURNING *`,
          [id, failReason, actor.userId]
        );

        await tx.query(
          `UPDATE public.marketplace_settlement_items
           SET item_status = 'FAILED', updated_at = clock_timestamp()
           WHERE settlement_batch_id = $1`,
          [id]
        );

        for (const item of itemsRes.rows) {
          await tx.query(
            `UPDATE public.marketplace_farmer_payables
             SET payable_status = CASE WHEN settled_amount_paise > 0 THEN 'PARTIALLY_SETTLED' ELSE 'ELIGIBLE' END,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1`,
            [item.farmer_payable_id]
          );
          await tx.query(
            `UPDATE public.marketplace_orders
             SET financial_status = 'SETTLEMENT_FAILED', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.order_id]
          );
        }

        await tx.query(
          `INSERT INTO public.marketplace_settlement_events (
             id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
             event_type, actor_role, actor_user_id, actor_display_name, reason_text
           ) VALUES (
             $1, $2, $3, $4, 'SETTLEMENT_FAILED',
             'SETTLEMENT_PAYOUT_FAILED', 'ADMIN', $5, $6, $7
           )`,
          [
            generateUuidV7(),
            id,
            resolved.farmerTenantId,
            batch.settlement_status,
            actor.userId,
            adminInfo.displayName,
            failReason,
          ]
        );

        if (farmerUserId) {
          notifications.push({
            recipientTenantId: resolved.farmerTenantId,
            recipientUserId: farmerUserId,
            recipientRole: 'FARMER',
            notificationType: 'SETTLEMENT_FAILED',
            entityType: 'SETTLEMENT_BATCH',
            entityId: id,
            titleKey: 'notif.settlement_failed.title',
            bodyKey: 'notif.settlement_failed.body',
            localizedTitle: {
              en: `Settlement Payout Failed (${batch.batch_reference})`,
              hi: `निपटान भुगतान असफल (${batch.batch_reference})`,
              mr: `सेटलमेंट पेआउट अयशस्वी (${batch.batch_reference})`,
            },
            localizedBody: {
              en: `Payout for ${batch.batch_reference} failed: ${failReason}. Our team will retry after verification.`,
              hi: `${batch.batch_reference} का भुगतान असफल रहा: ${failReason}। जांच के बाद पुनः प्रयास किया जाएगा।`,
              mr: `${batch.batch_reference} चे पेआउट अयशस्वी झाले: ${failReason}. तपासणीनंतर पुन्हा प्रयत्न केला जाईल.`,
            },
            fallbackText: `Settlement ${batch.batch_reference} failed: ${failReason}`,
            dedupKey: `stl_fail_${id}_${batch.retry_count}`,
          });
        }

        await this.recordAuditEvent(tx, {
          tenantId: resolved.farmerTenantId,
          actorUserId: actor.userId,
          entityType: 'SETTLEMENT_BATCH',
          entityId: id,
          actionType: 'SETTLEMENT_FAILED',
          summaryText: `Settlement batch ${batch.batch_reference} failed: ${failReason}`,
          payload: { failureReason: failReason },
        });

        return this.hydrateSettlementBatch(tx, updBatch.rows[0], false);
      }

      if (dto.action === 'HOLD') {
        const holdReason = (dto.reason ?? '').trim() || 'Placed on administrative review hold';
        if (batch.settlement_status === 'SETTLEMENT_COMPLETED') {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_CANNOT_HOLD_COMPLETED_SETTLEMENT',
            title: 'Already Completed',
            farmerFriendlyDetail: 'Completed settlements cannot be placed on hold.',
          });
        }
        const updBatch = await tx.query<SettlementBatchRow>(
          `UPDATE public.marketplace_settlement_batches
           SET settlement_status = 'SETTLEMENT_ON_HOLD',
               hold_reason = $2,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1
           RETURNING *`,
          [id, holdReason]
        );
        await tx.query(
          `INSERT INTO public.marketplace_settlement_events (
             id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
             event_type, actor_role, actor_user_id, actor_display_name, reason_text
           ) VALUES (
             $1, $2, $3, $4, 'SETTLEMENT_ON_HOLD',
             'SETTLEMENT_PLACED_ON_HOLD', 'ADMIN', $5, $6, $7
           )`,
          [
            generateUuidV7(),
            id,
            resolved.farmerTenantId,
            batch.settlement_status,
            actor.userId,
            adminInfo.displayName,
            holdReason,
          ]
        );
        return this.hydrateSettlementBatch(tx, updBatch.rows[0], false);
      }

      if (dto.action === 'RETRY') {
        if (
          batch.settlement_status !== 'SETTLEMENT_FAILED' &&
          batch.settlement_status !== 'SETTLEMENT_ON_HOLD'
        ) {
          throwFarmerDomainError({
            status: HttpStatus.CONFLICT,
            errorCode: 'ERR_ONLY_FAILED_OR_HELD_CAN_RETRY',
            title: 'Retry Not Applicable',
            farmerFriendlyDetail: `Only failed or held batches can be retried (current: ${batch.settlement_status}).`,
          });
        }

        const updBatch = await tx.query<SettlementBatchRow>(
          `UPDATE public.marketplace_settlement_batches
           SET settlement_status = 'APPROVED',
               retry_count = retry_count + 1,
               failure_reason = NULL,
               hold_reason = NULL,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1
           RETURNING *`,
          [id]
        );
        await tx.query(
          `UPDATE public.marketplace_settlement_items
           SET item_status = 'APPROVED', updated_at = clock_timestamp()
           WHERE settlement_batch_id = $1`,
          [id]
        );
        for (const item of itemsRes.rows) {
          await tx.query(
            `UPDATE public.marketplace_farmer_payables
             SET payable_status = 'SETTLEMENT_PROCESSING', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.farmer_payable_id]
          );
          await tx.query(
            `UPDATE public.marketplace_orders
             SET financial_status = 'SETTLEMENT_PROCESSING', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.order_id]
          );
        }
        await tx.query(
          `INSERT INTO public.marketplace_settlement_events (
             id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
             event_type, actor_role, actor_user_id, actor_display_name, reason_text
           ) VALUES (
             $1, $2, $3, $4, 'APPROVED',
             'SETTLEMENT_RETRY_QUEUED', 'ADMIN', $5, $6, $7
           )`,
          [
            generateUuidV7(),
            id,
            resolved.farmerTenantId,
            batch.settlement_status,
            actor.userId,
            adminInfo.displayName,
            dto.reason?.trim() || `Retry #${this.toInt(batch.retry_count) + 1} queued`,
          ]
        );
        return this.hydrateSettlementBatch(tx, updBatch.rows[0], false);
      }

      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_SETTLEMENT_ACTION',
        title: 'Invalid Action',
        farmerFriendlyDetail: 'Settlement action must be COMPLETE, FAIL, HOLD, or RETRY.',
      });
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async listSettlements(
    actor: RequestActorContext,
    options: { readonly asAdmin?: boolean; readonly status?: string } = {}
  ): Promise<{ readonly items: readonly SettlementBatchDetailDto[]; readonly totalCount: number }> {
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    if (options.asAdmin) {
      if (!info.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FINANCE_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail: 'Only finance administrators can view all settlement batches.',
        });
      }
      const rows = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        const res = await tx.query<{ data: SettlementBatchRow[] }>(
          `SELECT public.app_gc10_admin_list_json('SETTLEMENTS', $1::VARCHAR, 200) AS data`,
          [options.status ?? 'ALL']
        );
        return (res.rows[0]?.data ?? []) as SettlementBatchRow[];
      });
      const items: SettlementBatchDetailDto[] = [];
      for (const r of rows) {
        items.push(
          await this.db.withTenantTransaction(r.farmer_tenant_id, async (tx) =>
            this.hydrateSettlementBatch(tx, r, false)
          )
        );
      }
      return { items, totalCount: items.length };
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let statusSql = '';
      if (options.status && options.status !== 'ALL') {
        params.push(options.status);
        statusSql = ` AND settlement_status = $2`;
      }
      const res = await tx.query<SettlementBatchRow>(
        `SELECT * FROM public.marketplace_settlement_batches
         WHERE farmer_tenant_id = $1${statusSql}
         ORDER BY created_at DESC
         LIMIT 200`,
        params
      );
      const items: SettlementBatchDetailDto[] = [];
      for (const r of res.rows) {
        items.push(await this.hydrateSettlementBatch(tx, r, false));
      }
      return { items, totalCount: items.length };
    });
  }

  public async getSettlementDetail(
    actor: RequestActorContext,
    settlementId: string
  ): Promise<SettlementBatchDetailDto> {
    const id = this.assertUuid(settlementId, 'settlementId');
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (info.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'SETTLEMENT', id);
      if (resolved) executionTenantId = resolved.farmerTenantId;
    }

    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<SettlementBatchRow>(
        `SELECT * FROM public.marketplace_settlement_batches WHERE id = $1 LIMIT 1`,
        [id]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
          title: 'Settlement Batch Not Found',
          farmerFriendlyDetail: 'Settlement batch was not found or access is denied.',
        });
      }
      return this.hydrateSettlementBatch(tx, row, false);
    });
  }

  // ==========================================================================
  // 5. REFUND & PAYMENT REVERSAL MANAGEMENT
  // ==========================================================================
  public async createRefundRequest(
    actor: RequestActorContext,
    orderId: string,
    dto: CreateRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const oId = this.assertUuid(orderId, 'orderId');
    const paymentId = this.assertUuid(dto.paymentTransactionId, 'paymentTransactionId');
    const reason = (dto.reason ?? '').trim();
    if (reason.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_REFUND_REASON_REQUIRED',
        title: 'Refund Reason Required',
        farmerFriendlyDetail: 'Please provide a clear reason for the refund request.',
      });
    }

    const clientRefundId =
      dto.clientRefundId && dto.clientRefundId.trim().length > 0
        ? dto.clientRefundId.trim().slice(0, 96)
        : `rfd-${generateUuidV7()}`;

    const callerInfo = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (callerInfo.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'ORDER', oId);
      if (resolved) executionTenantId = resolved.farmerTenantId;
    }

    const notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(executionTenantId, async (tx) => {
      // Idempotency check
      const existing = await tx.query<RefundRequestRow>(
        `SELECT * FROM public.marketplace_refund_requests
         WHERE order_id = $1 AND client_refund_id = $2
         LIMIT 1`,
        [oId, clientRefundId]
      );
      if (existing.rows[0]) {
        return this.hydrateRefundRequest(tx, existing.rows[0], true);
      }

      const ordRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [oId]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_ORDER_NOT_FOUND',
          title: 'Order Not Found',
          farmerFriendlyDetail: 'The requested order was not found.',
        });
      }

      const isBuyer = order.buyer_tenant_id === actor.tenantId;
      const isFarmer = order.farmer_tenant_id === actor.tenantId;
      if (!callerInfo.isFinanceAdmin && !isBuyer && !isFarmer) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_REFUND_REQUEST',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only participating parties or finance administrators can request a refund.',
        });
      }

      const payRes = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions
         WHERE id = $1 AND order_id = $2
         FOR UPDATE`,
        [paymentId, order.id]
      );
      const payment = payRes.rows[0];
      if (!payment) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Payment transaction was not found for this order.',
        });
      }
      if (
        payment.transaction_status !== 'PAYMENT_SUCCESS' &&
        payment.transaction_status !== 'PARTIALLY_REFUNDED'
      ) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_PAYMENT_NOT_REFUNDABLE',
          title: 'Payment Not Refundable',
          farmerFriendlyDetail: `Only confirmed payments can be refunded (current status: ${payment.transaction_status}).`,
        });
      }

      // Sum already completed + active pending refunds against this payment
      const refundedSumRes = await tx.query<{
        completed_paise: string | number;
        pending_paise: string | number;
      }>(
        `SELECT
           COALESCE((SELECT SUM(amount_paise) FROM public.marketplace_refund_transactions WHERE payment_transaction_id = $1 AND transaction_status = 'COMPLETED'), 0) AS completed_paise,
           COALESCE((SELECT SUM(COALESCE(approved_amount_paise, requested_amount_paise)) FROM public.marketplace_refund_requests WHERE payment_transaction_id = $1 AND refund_status IN ('REFUND_PENDING', 'APPROVED', 'PROCESSING')), 0) AS pending_paise`,
        [payment.id]
      );
      const alreadyRefunded = this.toInt(refundedSumRes.rows[0]?.completed_paise);
      const pendingRefunds = this.toInt(refundedSumRes.rows[0]?.pending_paise);
      const grossPaid = this.toInt(payment.gross_amount_paise);
      const maxRefundable = Math.max(0, grossPaid - alreadyRefunded - pendingRefunds);

      if (maxRefundable <= 0) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_NO_REFUNDABLE_BALANCE',
          title: 'No Refundable Balance Remaining',
          farmerFriendlyDetail: 'This payment has already been fully refunded or has pending refund requests covering the balance.',
        });
      }

      const requestedAmountPaise =
        dto.requestedAmountPaise !== undefined && dto.requestedAmountPaise !== null
          ? dto.requestedAmountPaise
          : maxRefundable;
      if (
        !Number.isInteger(requestedAmountPaise) ||
        requestedAmountPaise <= 0 ||
        requestedAmountPaise > maxRefundable
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_REFUND_AMOUNT',
          title: 'Invalid Refund Amount',
          farmerFriendlyDetail: `Refund amount must be between ₹0.01 and ${this.formatInr(maxRefundable)}.`,
        });
      }

      const id = generateUuidV7();
      const suffix = id.replace(/-/g, '').slice(-6).toUpperCase();
      const refundReference = `RFD-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'RFD', id);
      const requestedByRole: 'BUYER' | 'FARMER' | 'ADMIN' = callerInfo.isFinanceAdmin
        ? 'ADMIN'
        : isBuyer
          ? 'BUYER'
          : 'FARMER';

      const ins = await tx.query<RefundRequestRow>(
        `INSERT INTO public.marketplace_refund_requests (
           id, refund_reference, public_display_id, client_refund_id,
           order_id, order_reference, payment_transaction_id,
           buyer_tenant_id, farmer_tenant_id, refund_type,
           requested_amount_paise, currency_code, refund_status, reason_text,
           requested_by_role, requested_by_user_id, requested_by_display_name
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7,
           $8, $9, $10,
           $11, 'INR', 'REFUND_PENDING', $12,
           $13, $14, $15
         )
         RETURNING *`,
        [
          id,
          refundReference,
          publicDisplayId,
          clientRefundId,
          order.id,
          order.order_reference,
          payment.id,
          order.buyer_tenant_id,
          order.farmer_tenant_id,
          dto.refundType,
          requestedAmountPaise,
          reason,
          requestedByRole,
          actor.userId,
          callerInfo.displayName,
        ]
      );
      const refundRow = ins.rows[0];

      await tx.query(
        `UPDATE public.marketplace_orders
         SET financial_status = 'REFUND_PENDING', updated_at = clock_timestamp()
         WHERE id = $1`,
        [order.id]
      );

      // Re-evaluate payable so settlement is paused while refund is pending
      await this.resolveAndSnapshotOrderCommissionAndPayable(tx, order, actor.userId);

      await this.recordAuditEvent(tx, {
        tenantId: executionTenantId,
        actorUserId: actor.userId,
        entityType: 'REFUND_REQUEST',
        entityId: refundRow.id,
        actionType: 'REFUND_REQUESTED',
        summaryText: `Refund request ${refundReference} (${this.formatInr(requestedAmountPaise)}, ${dto.refundType}) submitted for ${order.order_reference}`,
        payload: {
          orderId: order.id,
          paymentTransactionId: payment.id,
          refundType: dto.refundType,
          requestedAmountPaise,
          reason,
        },
      });

      notifications.push(
        {
          recipientTenantId: order.buyer_tenant_id,
          recipientUserId: order.buyer_user_id,
          recipientRole: 'BUYER',
          notificationType: 'REFUND_INITIATED',
          entityType: 'REFUND_REQUEST',
          entityId: refundRow.id,
          titleKey: 'notif.refund_initiated.title',
          bodyKey: 'notif.refund_initiated.body',
          localizedTitle: {
            en: `Refund Requested (${refundReference})`,
            hi: `रिफंड अनुरोध दर्ज (${refundReference})`,
            mr: `परतावा विनंती नोंदवली (${refundReference})`,
          },
          localizedBody: {
            en: `Refund request for ${this.formatInr(requestedAmountPaise)} on order ${order.order_reference} is pending review.`,
            hi: `ऑर्डर ${order.order_reference} के लिए ${this.formatInr(requestedAmountPaise)} का रिफंड अनुरोध समीक्षाधीन है।`,
            mr: `ऑर्डर ${order.order_reference} साठी ${this.formatInr(requestedAmountPaise)} ची परतावा विनंती प्रलंबित आहे.`,
          },
          fallbackText: `Refund ${refundReference} initiated (${this.formatInr(requestedAmountPaise)})`,
          dedupKey: `rfd_init_buyer_${refundRow.id}`,
        },
        {
          recipientTenantId: order.farmer_tenant_id,
          recipientUserId: order.farmer_user_id,
          recipientRole: 'FARMER',
          notificationType: 'REFUND_INITIATED',
          entityType: 'REFUND_REQUEST',
          entityId: refundRow.id,
          titleKey: 'notif.refund_initiated_farmer.title',
          bodyKey: 'notif.refund_initiated_farmer.body',
          localizedTitle: {
            en: `Refund Request on ${order.order_reference}`,
            hi: `${order.order_reference} पर रिफंड अनुरोध`,
            mr: `${order.order_reference} वर परतावा विनंती`,
          },
          localizedBody: {
            en: `A refund request (${refundReference}) for ${this.formatInr(requestedAmountPaise)} is under review.`,
            hi: `${this.formatInr(requestedAmountPaise)} का रिफंड अनुरोध (${refundReference}) समीक्षाधीन है।`,
            mr: `${this.formatInr(requestedAmountPaise)} ची परतावा विनंती (${refundReference}) पुनरावलोकनाधीन आहे.`,
          },
          fallbackText: `Refund request ${refundReference} on ${order.order_reference}`,
          dedupKey: `rfd_init_farmer_${refundRow.id}`,
        }
      );

      return this.hydrateRefundRequest(tx, refundRow, false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async approveRefundRequest(
    actor: RequestActorContext,
    refundId: string,
    dto: ApproveRefundRequestDto = {}
  ): Promise<RefundRequestDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(refundId, 'refundId');
    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'REFUND', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_REFUND_NOT_FOUND',
        title: 'Refund Request Not Found',
        farmerFriendlyDetail: 'Refund request was not found.',
      });
    }

    return this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const rRes = await tx.query<RefundRequestRow>(
        `SELECT * FROM public.marketplace_refund_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const req = rRes.rows[0];
      if (!req) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REFUND_NOT_FOUND',
          title: 'Refund Request Not Found',
          farmerFriendlyDetail: 'Refund request was not found.',
        });
      }
      if (req.refund_status === 'APPROVED') {
        return this.hydrateRefundRequest(tx, req, true);
      }
      if (req.refund_status !== 'REFUND_PENDING') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_REFUND_TRANSITION',
          title: 'Cannot Approve Refund',
          farmerFriendlyDetail: `Only REFUND_PENDING requests can be approved (current: ${req.refund_status}).`,
        });
      }

      const requested = this.toInt(req.requested_amount_paise);
      const approvedPaise =
        dto.approvedAmountPaise !== undefined && dto.approvedAmountPaise !== null
          ? dto.approvedAmountPaise
          : requested;
      if (!Number.isInteger(approvedPaise) || approvedPaise <= 0 || approvedPaise > requested) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_APPROVED_REFUND_AMOUNT',
          title: 'Invalid Approved Amount',
          farmerFriendlyDetail: `Approved refund cannot exceed requested amount (${this.formatInr(requested)}).`,
        });
      }

      const upd = await tx.query<RefundRequestRow>(
        `UPDATE public.marketplace_refund_requests
         SET refund_status = 'APPROVED',
             approved_amount_paise = $2,
             decided_by_user_id = $3,
             decided_by_display_name = $4,
             decision_notes = $5,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [id, approvedPaise, actor.userId, adminInfo.displayName, dto.decisionNotes?.trim() || null]
      );

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'REFUND_REQUEST',
        entityId: id,
        actionType: 'REFUND_APPROVED',
        summaryText: `Approved refund ${req.refund_reference} for ${this.formatInr(approvedPaise)}`,
        payload: { approvedAmountPaise: approvedPaise, notes: dto.decisionNotes ?? null },
      });

      return this.hydrateRefundRequest(tx, upd.rows[0], false);
    });
  }

  public async rejectRefundRequest(
    actor: RequestActorContext,
    refundId: string,
    dto: RejectRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(refundId, 'refundId');
    const notes = (dto.decisionNotes ?? '').trim();
    if (notes.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_REJECTION_NOTES_REQUIRED',
        title: 'Rejection Notes Required',
        farmerFriendlyDetail: 'Please provide clear rejection notes.',
      });
    }

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'REFUND', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_REFUND_NOT_FOUND',
        title: 'Refund Request Not Found',
        farmerFriendlyDetail: 'Refund request was not found.',
      });
    }

    return this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const rRes = await tx.query<RefundRequestRow>(
        `SELECT * FROM public.marketplace_refund_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const req = rRes.rows[0];
      if (!req) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REFUND_NOT_FOUND',
          title: 'Refund Request Not Found',
          farmerFriendlyDetail: 'Refund request was not found.',
        });
      }
      if (req.refund_status !== 'REFUND_PENDING' && req.refund_status !== 'APPROVED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_REFUND_TRANSITION',
          title: 'Cannot Reject Refund',
          farmerFriendlyDetail: `Refund in status ${req.refund_status} cannot be rejected.`,
        });
      }

      const upd = await tx.query<RefundRequestRow>(
        `UPDATE public.marketplace_refund_requests
         SET refund_status = 'REJECTED',
             decided_by_user_id = $2,
             decided_by_display_name = $3,
             decision_notes = $4,
             decided_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [id, actor.userId, adminInfo.displayName, notes]
      );

      // Refresh payable eligibility since pending refund is now closed
      const ordRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [req.order_id]
      );
      if (ordRes.rows[0]) {
        await this.resolveAndSnapshotOrderCommissionAndPayable(tx, ordRes.rows[0], actor.userId);
      }

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'REFUND_REQUEST',
        entityId: id,
        actionType: 'REFUND_REJECTED',
        summaryText: `Rejected refund ${req.refund_reference}: ${notes}`,
        payload: { decisionNotes: notes },
      });

      return this.hydrateRefundRequest(tx, upd.rows[0], false);
    });
  }

  public async completeRefundRequest(
    actor: RequestActorContext,
    refundId: string,
    dto: CompleteRefundRequestDto = {}
  ): Promise<RefundRequestDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(refundId, 'refundId');
    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'REFUND', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_REFUND_NOT_FOUND',
        title: 'Refund Request Not Found',
        farmerFriendlyDetail: 'Refund request was not found.',
      });
    }

    const idemKey =
      dto.idempotencyKey && dto.idempotencyKey.trim().length > 0
        ? dto.idempotencyKey.trim().slice(0, 120)
        : `rfd-exec:${id}`;

    const notifications: PendingNotificationPayload[] = [];

    const detail = await this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const rRes = await tx.query<RefundRequestRow>(
        `SELECT * FROM public.marketplace_refund_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const req = rRes.rows[0];
      if (!req) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REFUND_NOT_FOUND',
          title: 'Refund Request Not Found',
          farmerFriendlyDetail: 'Refund request was not found.',
        });
      }

      // Idempotency check
      if (req.refund_status === 'REFUNDED' || req.refund_status === 'PARTIALLY_REFUNDED') {
        return this.hydrateRefundRequest(tx, req, true);
      }
      const existingTxRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.marketplace_refund_transactions WHERE idempotency_key = $1 LIMIT 1`,
        [idemKey]
      );
      if (existingTxRes.rows.length > 0) {
        return this.hydrateRefundRequest(tx, req, true);
      }

      if (req.refund_status !== 'APPROVED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_REFUND_APPROVAL_REQUIRED',
          title: 'Approval Required',
          farmerFriendlyDetail: `Refund must be APPROVED before execution (current: ${req.refund_status}).`,
        });
      }

      const ordRes = await tx.query<OrderRow>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [req.order_id]
      );
      const order = ordRes.rows[0];
      const payRes = await tx.query<PaymentRow>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [req.payment_transaction_id]
      );
      const payment = payRes.rows[0];
      if (!order || !payment) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_LINKED_PAYMENT_OR_ORDER_MISSING',
          title: 'Linked Record Missing',
          farmerFriendlyDetail: 'Linked order or payment transaction could not be locked.',
        });
      }

      const amountPaise = this.toInt(req.approved_amount_paise ?? req.requested_amount_paise);
      const adapter = this.providerRegistry.resolveAdapter(
        payment.payment_method,
        payment.payment_provider
      );
      const exec = adapter.executeRefund({
        refundRequestId: req.id,
        refundReference: req.refund_reference,
        originalGatewayReference: payment.gateway_reference,
        amountPaise,
        idempotencyKey: idemKey,
        explicitProviderRefundRef: dto.providerRefundReference ?? null,
      });

      this.consumeFaultInjectionIfArmed();

      // Append immutable reversal transaction (NEVER delete original payment!)
      await tx.query(
        `INSERT INTO public.marketplace_refund_transactions (
           id, refund_request_id, payment_transaction_id, order_id,
           buyer_tenant_id, farmer_tenant_id, idempotency_key,
           provider_name, provider_refund_reference, amount_paise,
           currency_code, transaction_status, processed_by_user_id, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7,
           $8, $9, $10,
           'INR', 'COMPLETED', $11, $12::jsonb
         )`,
        [
          generateUuidV7(),
          req.id,
          payment.id,
          order.id,
          order.buyer_tenant_id,
          order.farmer_tenant_id,
          idemKey,
          exec.providerName,
          exec.providerRefundReference,
          amountPaise,
          actor.userId,
          JSON.stringify(exec.payload),
        ]
      );

      // Recompute total refunded on this payment and across the entire order
      const payRefSum = await tx.query<{ sum_paise: string | number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS sum_paise
         FROM public.marketplace_refund_transactions
         WHERE payment_transaction_id = $1 AND transaction_status = 'COMPLETED'`,
        [payment.id]
      );
      const paymentRefundedTotal = this.toInt(payRefSum.rows[0]?.sum_paise);
      const paymentGross = this.toInt(payment.gross_amount_paise);
      const nextPaymentStatus: PaymentTransactionStatus =
        paymentRefundedTotal >= paymentGross ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

      await tx.query(
        `UPDATE public.marketplace_payment_transactions
         SET transaction_status = $2, updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1`,
        [payment.id, nextPaymentStatus]
      );

      await tx.query(
        `INSERT INTO public.marketplace_payment_events (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           from_status, to_status, event_type, idempotency_key,
           actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, 'REFUND_REVERSAL_RECORDED', $8,
           'ADMIN', $9, $10, $11, $12::jsonb
         )
         ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
        [
          generateUuidV7(),
          payment.id,
          order.id,
          order.buyer_tenant_id,
          order.farmer_tenant_id,
          payment.transaction_status,
          nextPaymentStatus,
          `refund:${idemKey}`,
          actor.userId,
          adminInfo.displayName,
          dto.notes?.trim() || `Refunded ${this.formatInr(amountPaise)} (Ref: ${exec.providerRefundReference})`,
          JSON.stringify(exec.payload),
        ]
      );

      const ordRefSum = await tx.query<{ sum_paise: string | number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS sum_paise
         FROM public.marketplace_refund_transactions
         WHERE order_id = $1 AND transaction_status = 'COMPLETED'`,
        [order.id]
      );
      const orderRefundedTotal = this.toInt(ordRefSum.rows[0]?.sum_paise);
      const orderPaidTotal = this.toInt(order.paid_amount_paise);
      const isFullOrderRefund = orderRefundedTotal >= orderPaidTotal && orderPaidTotal > 0;
      const nextRefundStatus: RefundRequestStatus =
        paymentRefundedTotal >= paymentGross ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

      const updReq = await tx.query<RefundRequestRow>(
        `UPDATE public.marketplace_refund_requests
         SET refund_status = $2,
             completed_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [req.id, nextRefundStatus]
      );

      const updatedOrderRes = await tx.query<OrderRow>(
        `UPDATE public.marketplace_orders
         SET refunded_amount_paise = $2,
             financial_status = $3,
             updated_at = clock_timestamp()
         WHERE id = $1
         RETURNING *`,
        [order.id, orderRefundedTotal, isFullOrderRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED']
      );

      // Re-evaluate farmer payable with refund adjustment
      await this.resolveAndSnapshotOrderCommissionAndPayable(
        tx,
        updatedOrderRes.rows[0],
        actor.userId
      );

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'REFUND_REQUEST',
        entityId: req.id,
        actionType: 'REFUND_COMPLETED',
        summaryText: `Completed refund ${req.refund_reference} (${this.formatInr(amountPaise)}, ref ${exec.providerRefundReference})`,
        payload: {
          orderId: order.id,
          paymentTransactionId: payment.id,
          amountPaise,
          providerRefundReference: exec.providerRefundReference,
          orderRefundedTotal,
        },
      });

      notifications.push(
        {
          recipientTenantId: order.buyer_tenant_id,
          recipientUserId: order.buyer_user_id,
          recipientRole: 'BUYER',
          notificationType: 'REFUND_COMPLETED',
          entityType: 'REFUND_REQUEST',
          entityId: req.id,
          titleKey: 'notif.refund_completed.title',
          bodyKey: 'notif.refund_completed.body',
          localizedTitle: {
            en: `Refund Completed (${req.refund_reference})`,
            hi: `रिफंड पूर्ण हुआ (${req.refund_reference})`,
            mr: `परतावा पूर्ण झाला (${req.refund_reference})`,
          },
          localizedBody: {
            en: `${this.formatInr(amountPaise)} refunded for order ${order.order_reference} (Ref: ${exec.providerRefundReference}).`,
            hi: `ऑर्डर ${order.order_reference} के लिए ${this.formatInr(amountPaise)} का रिफंड पूरा हुआ (संदर्भ: ${exec.providerRefundReference})।`,
            mr: `ऑर्डर ${order.order_reference} साठी ${this.formatInr(amountPaise)} चा परतावा पूर्ण झाला (संदर्भ: ${exec.providerRefundReference}).`,
          },
          fallbackText: `Refund ${req.refund_reference} completed (${this.formatInr(amountPaise)})`,
          dedupKey: `rfd_done_buyer_${req.id}`,
        },
        {
          recipientTenantId: order.farmer_tenant_id,
          recipientUserId: order.farmer_user_id,
          recipientRole: 'FARMER',
          notificationType: 'REFUND_COMPLETED',
          entityType: 'REFUND_REQUEST',
          entityId: req.id,
          titleKey: 'notif.refund_completed_farmer.title',
          bodyKey: 'notif.refund_completed_farmer.body',
          localizedTitle: {
            en: `Refund Adjusted (${order.order_reference})`,
            hi: `रिफंड समायोजित (${order.order_reference})`,
            mr: `परतावा समायोजित (${order.order_reference})`,
          },
          localizedBody: {
            en: `Refund of ${this.formatInr(amountPaise)} (${req.refund_reference}) was processed and reflected in your payable statement.`,
            hi: `${this.formatInr(amountPaise)} का रिफंड (${req.refund_reference}) पूर्ण हुआ और आपके भुगतान विवरण में समायोजित किया गया।`,
            mr: `${this.formatInr(amountPaise)} चा परतावा (${req.refund_reference}) पूर्ण झाला व तुमच्या देयक तपशीलात समायोजित केला आहे.`,
          },
          fallbackText: `Refund ${req.refund_reference} adjusted on ${order.order_reference}`,
          dedupKey: `rfd_done_farmer_${req.id}`,
        }
      );

      return this.hydrateRefundRequest(tx, updReq.rows[0], false);
    });

    await this.emitNotifications(notifications);
    return detail;
  }

  public async listRefunds(
    actor: RequestActorContext,
    options: { readonly role?: 'BUYER' | 'FARMER' | 'ADMIN'; readonly status?: string } = {}
  ): Promise<{ readonly items: readonly RefundRequestDetailDto[]; readonly totalCount: number }> {
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    if (options.role === 'ADMIN') {
      if (!info.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FINANCE_ADMIN_REQUIRED',
          title: 'Administrator Access Required',
          farmerFriendlyDetail: 'Only finance administrators can view all marketplace refunds.',
        });
      }
      const rows = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        const res = await tx.query<{ data: RefundRequestRow[] }>(
          `SELECT public.app_gc10_admin_list_json('REFUNDS', $1::VARCHAR, 200) AS data`,
          [options.status ?? 'ALL']
        );
        return (res.rows[0]?.data ?? []) as RefundRequestRow[];
      });
      const items: RefundRequestDetailDto[] = [];
      for (const r of rows) {
        items.push(
          await this.db.withTenantTransaction(r.farmer_tenant_id, async (tx) =>
            this.hydrateRefundRequest(tx, r, false)
          )
        );
      }
      return { items, totalCount: items.length };
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      const clauses: string[] = [];
      if (options.role === 'FARMER') {
        clauses.push('farmer_tenant_id = $1');
      } else if (options.role === 'BUYER') {
        clauses.push('buyer_tenant_id = $1');
      } else {
        clauses.push('(buyer_tenant_id = $1 OR farmer_tenant_id = $1)');
      }
      if (options.status && options.status !== 'ALL') {
        params.push(options.status);
        clauses.push(`refund_status = $${params.length}`);
      }
      const res = await tx.query<RefundRequestRow>(
        `SELECT * FROM public.marketplace_refund_requests
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 200`,
        params
      );
      const items: RefundRequestDetailDto[] = [];
      for (const r of res.rows) {
        items.push(await this.hydrateRefundRequest(tx, r, false));
      }
      return { items, totalCount: items.length };
    });
  }

  public async getRefundDetail(
    actor: RequestActorContext,
    refundId: string
  ): Promise<RefundRequestDetailDto> {
    const id = this.assertUuid(refundId, 'refundId');
    const info = await this.db.withTenantTransaction(actor.tenantId, async (tx) =>
      this.verifyActor(tx, actor)
    );
    let executionTenantId = actor.tenantId;
    if (info.isFinanceAdmin) {
      const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'REFUND', id);
      if (resolved) executionTenantId = resolved.farmerTenantId;
    }
    return this.db.withTenantTransaction(executionTenantId, async (tx) => {
      const res = await tx.query<RefundRequestRow>(
        `SELECT * FROM public.marketplace_refund_requests WHERE id = $1 LIMIT 1`,
        [id]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REFUND_NOT_FOUND',
          title: 'Refund Request Not Found',
          farmerFriendlyDetail: 'Refund request was not found or access is denied.',
        });
      }
      return this.hydrateRefundRequest(tx, row, false);
    });
  }

  // ==========================================================================
  // 6. FINANCIAL DASHBOARDS (FARMER, BUYER, ADMIN)
  // ==========================================================================
  public async getFarmerFinanceDashboard(
    actor: RequestActorContext
  ): Promise<FarmerFinanceDashboardDto> {
    // Refresh payables first so eligibility reflects newly completed orders
    const payablesResp = await this.listFarmerPayables(actor, { asAdmin: false });
    const settlementsResp = await this.listSettlements(actor, { asAdmin: false });

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);

      const ordersAgg = await tx.query<{
        total_sales_paise: string | number;
        confirmed_paid_paise: string | number;
        pending_payments_paise: string | number;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN order_status IN ('CONFIRMED','PROCESSING','READY_FOR_PICKUP','DISPATCHED','DELIVERED','COMPLETED')
             THEN CASE WHEN total_order_paise > 0 THEN total_order_paise ELSE ROUND(total_order_value_inr * 100)::BIGINT END
             ELSE 0 END), 0) AS total_sales_paise,
           COALESCE(SUM(paid_amount_paise), 0) AS confirmed_paid_paise,
           COALESCE(SUM(CASE WHEN order_status IN ('CONFIRMED','PROCESSING','READY_FOR_PICKUP','DISPATCHED','DELIVERED','COMPLETED')
             THEN GREATEST(0, (CASE WHEN total_order_paise > 0 THEN total_order_paise ELSE ROUND(total_order_value_inr * 100)::BIGINT END) - paid_amount_paise)
             ELSE 0 END), 0) AS pending_payments_paise
         FROM public.marketplace_orders
         WHERE farmer_tenant_id = $1`,
        [actor.tenantId]
      );

      const acctAgg = await tx.query<{
        verified_cnt: string | number;
        unverified_cnt: string | number;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE verification_status = 'VERIFIED' AND account_status = 'ACTIVE') AS verified_cnt,
           COUNT(*) FILTER (WHERE verification_status <> 'VERIFIED' AND account_status = 'ACTIVE') AS unverified_cnt
         FROM public.marketplace_farmer_payout_accounts
         WHERE tenant_id = $1`,
        [actor.tenantId]
      );

      const payables = payablesResp.items;
      const totalCommissionDeductedPaise = payables.reduce(
        (sum, p) => sum + p.commissionDeductedPaise + p.otherChargesPaise,
        0
      );
      const totalRefundAdjustmentsPaise = payables.reduce(
        (sum, p) => sum + p.refundAdjustedPaise,
        0
      );
      const netPayablePaise = payables.reduce((sum, p) => sum + p.remainingPayablePaise, 0);
      const eligibleForSettlementPaise = payables
        .filter((p) => p.payableStatus === 'ELIGIBLE' || p.payableStatus === 'PARTIALLY_SETTLED')
        .reduce((sum, p) => sum + p.remainingPayablePaise, 0);
      const settledTotalPaise = payables.reduce((sum, p) => sum + p.settledAmountPaise, 0);
      const onHoldPayablesCount = payables.filter(
        (p) => p.isOnHold || p.payableStatus === 'SETTLEMENT_ON_HOLD'
      ).length;

      const settlements = settlementsResp.items;
      const failedPayoutsCount = settlements.filter(
        (s) =>
          s.settlementStatus === 'SETTLEMENT_FAILED' ||
          s.settlementStatus === 'PAYOUT_FAILED' ||
          s.settlementStatus === 'PAYOUT_REVERSED'
      ).length;
      const activePayoutsInFlightCount = settlements.filter(
        (s) =>
          s.settlementStatus === 'SETTLEMENT_PROCESSING' ||
          s.settlementStatus === 'PAYOUT_INITIATED' ||
          s.settlementStatus === 'PAYOUT_PENDING'
      ).length;
      const totalBankChargesPaise = settlements.reduce(
        (sum, s) => sum + (s.bankChargesPaise ?? 0),
        0
      );

      return {
        currencyCode: 'INR',
        totalSalesPaise: this.toInt(ordersAgg.rows[0]?.total_sales_paise),
        pendingPaymentsPaise: this.toInt(ordersAgg.rows[0]?.pending_payments_paise),
        confirmedReceivablesPaise: this.toInt(ordersAgg.rows[0]?.confirmed_paid_paise),
        totalCommissionDeductedPaise,
        totalRefundAdjustmentsPaise,
        netPayablePaise,
        eligibleForSettlementPaise,
        settledTotalPaise,
        failedPayoutsCount,
        activePayoutsInFlightCount,
        totalBankChargesPaise,
        onHoldPayablesCount,
        verifiedPayoutAccountsCount: this.toInt(acctAgg.rows[0]?.verified_cnt),
        unverifiedPayoutAccountsCount: this.toInt(acctAgg.rows[0]?.unverified_cnt),
        recentPayables: payables.slice(0, 20),
        recentSettlements: settlements.slice(0, 20),
      };
    });
  }

  public async getBuyerFinanceDashboard(
    actor: RequestActorContext
  ): Promise<BuyerFinanceDashboardDto> {
    const paymentsResp = await this.listPayments(actor, { role: 'BUYER' });
    const refundsResp = await this.listRefunds(actor, { role: 'BUYER' });

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);

      const ordersAgg = await tx.query<{
        total_committed_paise: string | number;
        total_paid_paise: string | number;
        outstanding_paise: string | number;
        total_refunded_paise: string | number;
      }>(
        `SELECT
           COALESCE(SUM(CASE WHEN order_status IN ('CONFIRMED','PROCESSING','READY_FOR_PICKUP','DISPATCHED','DELIVERED','COMPLETED')
             THEN CASE WHEN total_order_paise > 0 THEN total_order_paise ELSE ROUND(total_order_value_inr * 100)::BIGINT END
             ELSE 0 END), 0) AS total_committed_paise,
           COALESCE(SUM(paid_amount_paise), 0) AS total_paid_paise,
           COALESCE(SUM(CASE WHEN order_status IN ('CONFIRMED','PROCESSING','READY_FOR_PICKUP','DISPATCHED','DELIVERED','COMPLETED')
             THEN GREATEST(0, (CASE WHEN total_order_paise > 0 THEN total_order_paise ELSE ROUND(total_order_value_inr * 100)::BIGINT END) - paid_amount_paise)
             ELSE 0 END), 0) AS outstanding_paise,
           COALESCE(SUM(refunded_amount_paise), 0) AS total_refunded_paise
         FROM public.marketplace_orders
         WHERE buyer_tenant_id = $1`,
        [actor.tenantId]
      );

      const pendingPaymentTransactionsCount = paymentsResp.items.filter(
        (p) =>
          p.transactionStatus === 'CREATED' ||
          p.transactionStatus === 'PAYMENT_PENDING' ||
          p.transactionStatus === 'PAYMENT_INITIATED' ||
          p.transactionStatus === 'PAYMENT_PROCESSING'
      ).length;
      const failedPaymentTransactionsCount = paymentsResp.items.filter(
        (p) =>
          p.transactionStatus === 'PAYMENT_FAILED' ||
          p.transactionStatus === 'PAYMENT_EXPIRED'
      ).length;
      const successfulPaymentTransactionsCount = paymentsResp.items.filter(
        (p) =>
          p.transactionStatus === 'PAYMENT_SUCCESS' ||
          p.transactionStatus === 'RECONCILIATION_PENDING' ||
          p.transactionStatus === 'RECONCILED' ||
          p.transactionStatus === 'PARTIALLY_REFUNDED' ||
          p.transactionStatus === 'REFUNDED'
      ).length;
      const pendingRefundsCount = refundsResp.items.filter(
        (r) =>
          r.refundStatus === 'REFUND_REQUESTED' ||
          r.refundStatus === 'REFUND_APPROVED' ||
          r.refundStatus === 'REFUND_INITIATED' ||
          r.refundStatus === 'REFUND_PENDING' ||
          r.refundStatus === 'APPROVED' ||
          r.refundStatus === 'PROCESSING'
      ).length;

      return {
        currencyCode: 'INR',
        totalCommittedOrdersPaise: this.toInt(ordersAgg.rows[0]?.total_committed_paise),
        totalPaidPaise: this.toInt(ordersAgg.rows[0]?.total_paid_paise),
        outstandingObligationsPaise: this.toInt(ordersAgg.rows[0]?.outstanding_paise),
        pendingPaymentTransactionsCount,
        failedPaymentTransactionsCount,
        successfulPaymentTransactionsCount,
        totalRefundedPaise: this.toInt(ordersAgg.rows[0]?.total_refunded_paise),
        pendingRefundsCount,
        recentPayments: paymentsResp.items.slice(0, 20),
        recentRefunds: refundsResp.items.slice(0, 20),
      };
    });
  }

  public async getAdminFinanceDashboard(
    actor: RequestActorContext
  ): Promise<AdminFinanceDashboardDto> {
    await this.requireFinanceAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const [res, gc12Res] = await Promise.all([
        tx.query<{ snap: Record<string, number | string> }>(
          `SELECT public.app_gc10_admin_finance_snapshot() AS snap`
        ),
        tx.query<{ snap: Record<string, number | string> }>(
          `SELECT public.app_gc12_admin_gc12_snapshot() AS snap`
        ),
      ]);
      const s = res.rows[0]?.snap ?? {};
      const g = gc12Res.rows[0]?.snap ?? {};
      return {
        currencyCode: 'INR',
        totalOrdersValuePaise: this.toInt(s.totalOrdersValuePaise),
        confirmedOrdersCount: this.toInt(s.confirmedOrdersCount),
        totalPaymentsCount: this.toInt(s.totalPaymentsCount),
        successfulPaymentsCount: this.toInt(s.successfulPaymentsCount),
        failedPaymentsCount: this.toInt(s.failedPaymentsCount),
        totalConfirmedPaymentsPaise: this.toInt(s.totalConfirmedPaymentsPaise),
        pendingReconciliationCount: this.toInt(s.pendingReconciliationCount),
        reconciliationDiscrepancyCount: this.toInt(s.reconciliationDiscrepancyCount),
        reconciledPaymentsCount: this.toInt(g.reconciledPaymentsCount),
        totalCommissionRevenuePaise: this.toInt(s.totalCommissionRevenuePaise),
        totalProviderFeesPaise: this.toInt(g.totalProviderFeesPaise),
        totalProviderTaxPaise: this.toInt(g.totalProviderTaxPaise),
        totalBankPayoutChargesPaise: this.toInt(g.totalBankPayoutChargesPaise),
        totalFarmerOutstandingPayablesPaise: this.toInt(s.totalFarmerOutstandingPayablesPaise),
        eligiblePayablesCount: this.toInt(s.eligiblePayablesCount),
        onHoldPayablesCount: this.toInt(s.onHoldPayablesCount),
        totalSettledToFarmersPaise: this.toInt(s.totalSettledToFarmersPaise),
        pendingSettlementBatchesCount: this.toInt(s.pendingSettlementBatchesCount),
        activePayoutsInFlightCount: this.toInt(g.activePayoutsInFlightCount),
        failedSettlementBatchesCount: this.toInt(s.failedSettlementBatchesCount),
        failedOrReversedPayoutsCount: this.toInt(g.failedOrReversedPayoutsCount),
        pendingRefundsCount: this.toInt(s.pendingRefundsCount),
        failedRefundsCount: this.toInt(g.failedRefundsCount),
        totalRefundedPaise: this.toInt(s.totalRefundedPaise),
        pendingPayoutAccountsCount: this.toInt(s.pendingPayoutAccountsCount),
        openReconciliationExceptionsCount: this.toInt(g.openReconciliationExceptionsCount),
        escalatedExceptionsCount: this.toInt(g.escalatedExceptionsCount),
        suspiciousOrDuplicateAlertsCount: this.toInt(g.suspiciousOrDuplicateAlertsCount),
        rejectedWebhookEventsCount: this.toInt(g.rejectedWebhookEventsCount),
        processedWebhookEventsCount: this.toInt(g.processedWebhookEventsCount),
        activationGates: getFinancialActivationGateStatus(process.env),
      };
    });
  }

  /**
   * Recomputes GC-10 commission & farmer payable ledger for an order inside an
   * existing tenant-bound transaction (used by verified GC-12 payment webhooks).
   */
  public async syncOrderCommissionAndPayableInTx(
    tx: TenantTransactionClient,
    orderId: string,
    actorUserId: string
  ): Promise<void> {
    const ordRes = await tx.query<OrderRow>(
      `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
      [orderId]
    );
    const order = ordRes.rows[0];
    if (!order) return;
    await this.resolveAndSnapshotOrderCommissionAndPayable(tx, order, actorUserId);
  }
}
