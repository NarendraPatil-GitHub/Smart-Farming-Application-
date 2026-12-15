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
  CancelPaymentIntentRequestDto,
  ExecuteSettlementPayoutRequestDto,
  FarmerPayoutAccountDto,
  FarmerSettlementStatementDto,
  InitiateProviderRefundRequestDto,
  PaymentProviderType,
  PaymentReceiptDto,
  PaymentReconciliationStatus,
  PaymentTransactionDetailDto,
  PayoutAccountVerificationEventDto,
  PayoutExecutionAttemptDto,
  PayoutRailType,
  ProviderSettlementReportDto,
  ReconciliationExceptionDto,
  RefundRequestDetailDto,
  RequestPayoutAccountVerificationDto,
  RetryPaymentRequestDto,
  ReviewReconciliationExceptionRequestDto,
  RunReconciliationBatchRequestDto,
  SettlementBatchDetailDto,
  SettlementPayoutProvider,
  WebhookProcessingResponseDto,
} from '../dto/financial-management.dto';
import {
  decryptSensitivePayoutPayload,
  getFinancialActivationGateStatus,
  getPaymentWebhookSecret,
  getPayoutWebhookSecret,
  PaymentProviderRegistry,
  reEncryptSensitivePayoutPayload,
  sanitizeProviderMetadata,
  verifyHmacSha256Signature,
  type FinancialActivationGateStatus,
  type ProviderSettlementReportRow,
} from '../finance/payment-provider.adapter';
import { PayoutProviderRegistry } from '../finance/payout-provider.adapter';
import { FinancialManagementService } from './financial-management.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,31}$/;

const VERIFIED_PAYMENT_STATUSES = new Set([
  'PAYMENT_SUCCESS',
  'RECONCILIATION_PENDING',
  'RECONCILED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
]);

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
export class PaymentGatewayOperationsService {
  private readonly paymentProviderRegistry = new PaymentProviderRegistry();
  private readonly payoutProviderRegistry = new PayoutProviderRegistry();
  private readonly webhookRateWindow = new Map<string, { count: number; resetAtMs: number }>();

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(FinancialManagementService)
    private readonly financialService: FinancialManagementService
  ) {}

  private toInt(val: unknown): number {
    if (val === null || val === undefined) return 0;
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
  }

  private toIso(val: unknown): string {
    if (!val) return new Date().toISOString();
    return val instanceof Date ? val.toISOString() : new Date(String(val)).toISOString();
  }

  private toIsoOrNull(val: unknown): string | null {
    if (!val) return null;
    return this.toIso(val);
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
    const combined = [rawMod, rawFin].filter((s) => s.length > 0).join(',');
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
    return {
      displayName: row.display_name,
      primaryRole: row.primary_role,
      phoneE164: row.phone_e164,
      isFinanceAdmin: this.getConfiguredFinanceAdminPhones().has(row.phone_e164),
    };
  }

  private async requireFinanceAdmin(
    actor: RequestActorContext
  ): Promise<{ readonly displayName: string; readonly phoneE164: string }> {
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
    const safePayload = sanitizeProviderMetadata(params.payload);
    const payloadJson = JSON.stringify(safePayload);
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

  private async emitNotifications(list: readonly PendingNotificationPayload[]): Promise<void> {
    for (const n of list) {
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
          if (!resolvedUserId) return;
          const existing = await tx.query<{ id: string }>(
            `SELECT id FROM public.in_app_notifications
             WHERE recipient_tenant_id = $1
               AND recipient_user_id = $2
               AND notification_type = $3
               AND entity_id = $4
               AND channel_dispatch_status_json->>'dedupKey' = $5
             LIMIT 1`,
            [n.recipientTenantId, resolvedUserId, n.notificationType, n.entityId, n.dedupKey]
          );
          if (existing.rows.length > 0) return;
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
        // Best-effort notification delivery after durable commit
      }
    }
  }

  private enforceWebhookRateLimit(rateKey: string): void {
    const maxPerMinute = Math.max(30, Number(process.env.WEBHOOK_RATE_LIMIT_PER_MIN ?? '300'));
    const now = Date.now();
    const entry = this.webhookRateWindow.get(rateKey);
    if (!entry || entry.resetAtMs <= now) {
      this.webhookRateWindow.set(rateKey, { count: 1, resetAtMs: now + 60_000 });
      return;
    }
    entry.count += 1;
    if (entry.count > maxPerMinute) {
      throwFarmerDomainError({
        status: HttpStatus.TOO_MANY_REQUESTS,
        errorCode: 'ERR_WEBHOOK_RATE_LIMITED',
        title: 'Webhook Rate Limit Exceeded',
        farmerFriendlyDetail: 'Too many webhook requests received. Retry shortly.',
      });
    }
  }

  private async runSystemSecurityDefinerQuery<T extends Record<string, unknown>>(
    sqlText: string,
    params: unknown[] = []
  ): Promise<{ rows: T[]; rowCount: number }> {
    // Runs inside a transaction with zero-UUID tenant binding; SECURITY DEFINER routines execute safely
    const systemTenantId = '00000000-0000-4000-8000-000000000000';
    return this.db.withTenantTransaction(systemTenantId, async (tx) => {
      return tx.query<T>(sqlText, params);
    });
  }

  // ==========================================================================
  // 1. ACTIVATION GATES STATUS (NON-SECRET DIAGNOSTIC SUMMARY)
  // ==========================================================================
  public async getActivationGateStatus(
    actor: RequestActorContext
  ): Promise<FinancialActivationGateStatus> {
    await this.requireFinanceAdmin(actor);
    return getFinancialActivationGateStatus(process.env);
  }

  // ==========================================================================
  // 2. CANCEL PENDING PAYMENT INTENT & RETRY FAILED PAYMENT (NO HARD DELETE)
  // ==========================================================================
  public async cancelPendingPaymentIntent(
    actor: RequestActorContext,
    paymentId: string,
    dto: CancelPaymentIntentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const id = this.assertUuid(paymentId, 'paymentId');
    const reason = (dto.reason ?? '').trim() || 'Cancelled by buyer before completion';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActor(tx, actor);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'The requested payment transaction was not found.',
        });
      }
      if (row.buyer_tenant_id !== actor.tenantId && !actorInfo.isFinanceAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_FORBIDDEN_PAYMENT_CANCEL',
          title: 'Access Denied',
          farmerFriendlyDetail: 'Only the buyer or finance administrator can cancel a pending payment.',
        });
      }
      const status = String(row.transaction_status);
      if (VERIFIED_PAYMENT_STATUSES.has(status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_CANNOT_CANCEL_VERIFIED_PAYMENT',
          title: 'Cannot Cancel Completed Payment',
          farmerFriendlyDetail:
            'A verified successful payment cannot be cancelled. Please initiate a refund request instead.',
        });
      }
      if (status === 'PAYMENT_CANCELLED') {
        return this.financialService.getPaymentDetail(actor, id);
      }
      if (!['CREATED', 'PAYMENT_INITIATED', 'PAYMENT_PENDING', 'PAYMENT_PROCESSING'].includes(status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_PAYMENT_STATE_TRANSITION',
          title: 'Invalid Payment Transition',
          farmerFriendlyDetail: `Payment in status ${status} cannot be cancelled.`,
        });
      }

      await tx.query(
        `UPDATE public.marketplace_payment_transactions
         SET transaction_status = 'PAYMENT_CANCELLED',
             failure_reason = $2,
             failed_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [id, reason]
      );

      await tx.query(
        `INSERT INTO public.marketplace_payment_events (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           from_status, to_status, event_type, idempotency_key,
           actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, 'PAYMENT_CANCELLED', 'PAYMENT_INTENT_CANCELLED', $7,
           $8, $9, $10, $11, '{}'::jsonb
         )`,
        [
          generateUuidV7(),
          id,
          row.order_id,
          row.buyer_tenant_id,
          row.farmer_tenant_id,
          status,
          `cancel:${id}`,
          actorInfo.isFinanceAdmin ? 'ADMIN' : 'BUYER',
          actor.userId,
          actorInfo.displayName,
          reason,
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: String(row.buyer_tenant_id),
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_PAYMENT',
        entityId: id,
        actionType: 'PAYMENT_CANCELLED',
        summaryText: `Pending payment ${row.payment_reference} cancelled: ${reason}`,
        payload: { previousStatus: status, reason },
      });

      return this.financialService.getPaymentDetail(actor, id);
    });
  }

  public async retryFailedPayment(
    actor: RequestActorContext,
    failedPaymentId: string,
    dto: RetryPaymentRequestDto = {}
  ): Promise<PaymentTransactionDetailDto> {
    const id = this.assertUuid(failedPaymentId, 'failedPaymentId');
    const existing = await this.financialService.getPaymentDetail(actor, id);
    if (
      !['PAYMENT_FAILED', 'PAYMENT_EXPIRED', 'PAYMENT_CANCELLED'].includes(
        existing.transactionStatus
      )
    ) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_PAYMENT_NOT_RETRYABLE',
        title: 'Payment Not Retryable',
        farmerFriendlyDetail: `Only failed, expired, or cancelled payments can be retried (current: ${existing.transactionStatus}).`,
      });
    }

    return this.financialService.initiatePayment(actor, {
      orderId: existing.orderId,
      clientPaymentId: dto.clientPaymentId?.trim() || `retry-${id.slice(-8)}-${Date.now()}`,
      paymentMethod: dto.paymentMethod ?? existing.paymentMethod,
      paymentProvider: dto.paymentProvider ?? existing.paymentProvider,
      paymentStage: existing.paymentStage,
      amountPaise: existing.grossAmountPaise,
      paymentNotes: `Retry of payment ${existing.paymentReference}`,
    });
  }

  // ==========================================================================
  // 3. SIGNED PAYMENT & REFUND WEBHOOK PROCESSING (RAW BYTES + HMAC-SHA256)
  // ==========================================================================
  public async processPaymentWebhook(params: {
    readonly provider: string;
    readonly rawBody: Buffer;
    readonly parsedBody: Record<string, unknown>;
    readonly signatureHeader: string | undefined;
    readonly providerEventIdHeader?: string | undefined;
    readonly sourceIp?: string;
  }): Promise<WebhookProcessingResponseDto> {
    const providerName = (params.provider || 'RAZORPAY').trim().toUpperCase();
    this.enforceWebhookRateLimit(`payment:${providerName}:${params.sourceIp ?? 'default'}`);

    const rawSha256 = createHash('sha256').update(params.rawBody).digest('hex');
    const body = params.parsedBody ?? {};
    const eventType = String(body.event ?? body.event_type ?? 'unknown').trim();
    const providerEventId =
      (params.providerEventIdHeader ?? '').trim() ||
      String(body.id ?? body.event_id ?? '').trim() ||
      `evt_hash_${rawSha256.slice(0, 24)}`;
    const createdAtEpochSec =
      typeof body.created_at === 'number'
        ? body.created_at
        : typeof body.created_at === 'string' && /^\d+$/.test(body.created_at)
          ? Number(body.created_at)
          : null;
    const providerEventTimestampIso =
      createdAtEpochSec !== null ? new Date(createdAtEpochSec * 1000).toISOString() : null;

    // 1. Constant-time HMAC-SHA256 signature verification against EXACT raw request bytes
    const secret = getPaymentWebhookSecret(process.env);
    const sigCheck = verifyHmacSha256Signature(params.rawBody, params.signatureHeader, secret);
    const sanitizedBody = sanitizeProviderMetadata(body);

    if (!sigCheck.verified) {
      const eventUuid = generateUuidV7();
      // Record rejected signature event safely (use unique suffix so invalid attempts don't block genuine event)
      await this.runSystemSecurityDefinerQuery(
        `SELECT * FROM public.app_gc12_record_webhook_event(
           $1::UUID, $2::VARCHAR, 'PAYMENT'::VARCHAR, $3::VARCHAR, $4::VARCHAR,
           FALSE, $5::BOOLEAN, $6::VARCHAR, $7::TIMESTAMPTZ,
           'REJECTED_SIGNATURE'::VARCHAR, 401, 'ERR_INVALID_WEBHOOK_SIGNATURE'::VARCHAR, $8::TEXT, $9::JSONB
         )`,
        [
          eventUuid,
          providerName,
          `invalid_sig:${providerEventId}:${eventUuid.slice(-8)}`,
          eventType,
          sigCheck.signatureHeaderPresent,
          rawSha256,
          providerEventTimestampIso,
          sigCheck.reason ?? 'Invalid signature',
          JSON.stringify(sanitizedBody),
        ]
      );
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_INVALID_WEBHOOK_SIGNATURE',
        title: 'Invalid Webhook Signature',
        farmerFriendlyDetail: sigCheck.reason ?? 'Webhook HMAC-SHA256 signature verification failed.',
      });
    }

    // 2. Replay attack window check (if provider timestamp present)
    const maxReplayWindowSec = Math.max(
      30,
      Number(process.env.PAYMENT_WEBHOOK_REPLAY_WINDOW_SECONDS ?? '300')
    );
    if (createdAtEpochSec !== null) {
      const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - createdAtEpochSec);
      if (ageSeconds > maxReplayWindowSec) {
        const eventUuid = generateUuidV7();
        await this.runSystemSecurityDefinerQuery(
          `SELECT * FROM public.app_gc12_record_webhook_event(
             $1::UUID, $2::VARCHAR, 'PAYMENT'::VARCHAR, $3::VARCHAR, $4::VARCHAR,
             TRUE, TRUE, $5::VARCHAR, $6::TIMESTAMPTZ,
             'REJECTED_REPLAY'::VARCHAR, 400, 'ERR_WEBHOOK_REPLAY_WINDOW_EXCEEDED'::VARCHAR, $7::TEXT, $8::JSONB
           )`,
          [
            eventUuid,
            providerName,
            `stale_replay:${providerEventId}:${eventUuid.slice(-8)}`,
            eventType,
            rawSha256,
            providerEventTimestampIso,
            `Webhook timestamp outside allowed ${maxReplayWindowSec}s replay window (${ageSeconds}s drift).`,
            JSON.stringify(sanitizedBody),
          ]
        );
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_WEBHOOK_REPLAY_WINDOW_EXCEEDED',
          title: 'Stale Webhook Timestamp',
          farmerFriendlyDetail: `Webhook timestamp exceeded replay window (${maxReplayWindowSec}s).`,
        });
      }
    }

    // 3. Atomic event deduplication (CONCURRENCY-SAFE via UNIQUE (provider_name, provider_event_id))
    const newEventId = generateUuidV7();
    const dedupRes = await this.runSystemSecurityDefinerQuery<{
      inserted: boolean;
      event_id: string;
      existing_status: string;
    }>(
      `SELECT inserted, event_id, existing_status
       FROM public.app_gc12_record_webhook_event(
         $1::UUID, $2::VARCHAR, 'PAYMENT'::VARCHAR, $3::VARCHAR, $4::VARCHAR,
         TRUE, TRUE, $5::VARCHAR, $6::TIMESTAMPTZ,
         'RECEIVED'::VARCHAR, 200, NULL::VARCHAR, NULL::TEXT, $7::JSONB
       )`,
      [
        newEventId,
        providerName,
        providerEventId,
        eventType,
        rawSha256,
        providerEventTimestampIso,
        JSON.stringify(sanitizedBody),
      ]
    );
    const dedup = dedupRes.rows[0];
    if (!dedup?.inserted) {
      return {
        accepted: true,
        duplicateIgnored: true,
        webhookEventId: dedup?.event_id ?? newEventId,
        providerName,
        eventType,
        processingStatus: 'DUPLICATE_IGNORED',
        detail: `Duplicate webhook event ${providerEventId} safely ignored (already recorded as ${dedup?.existing_status ?? 'PROCESSED'}).`,
      };
    }

    // Extract Razorpay-compatible payload entity
    const payloadObj = (body.payload ?? {}) as Record<string, unknown>;
    const paymentEntity =
      ((payloadObj.payment as Record<string, unknown> | undefined)?.entity as
        | Record<string, unknown>
        | undefined) ??
      (body.payment as Record<string, unknown> | undefined) ??
      {};
    const refundEntity =
      ((payloadObj.refund as Record<string, unknown> | undefined)?.entity as
        | Record<string, unknown>
        | undefined) ??
      (body.refund as Record<string, unknown> | undefined) ??
      {};

    // Route refund webhooks
    if (eventType.startsWith('refund.')) {
      return this.handleRefundWebhookEvent({
        webhookEventId: newEventId,
        providerName,
        providerEventId,
        eventType,
        refundEntity,
        sanitizedBody,
      });
    }

    // Route payment webhooks (payment.captured, payment.authorized, payment.failed, payment.expired)
    const providerOrderId =
      typeof paymentEntity.order_id === 'string' ? paymentEntity.order_id.trim() : null;
    const gatewayPaymentId =
      typeof paymentEntity.id === 'string' ? paymentEntity.id.trim() : null;
    const notesObj = (paymentEntity.notes ?? {}) as Record<string, unknown>;
    const paymentReference =
      typeof notesObj.payment_reference === 'string'
        ? notesObj.payment_reference.trim()
        : typeof paymentEntity.payment_reference === 'string'
          ? paymentEntity.payment_reference.trim()
          : null;
    const providerIntentId =
      typeof notesObj.provider_intent_id === 'string' ? notesObj.provider_intent_id.trim() : null;

    const lookupRes = await this.runSystemSecurityDefinerQuery<{
      payment_id: string;
      order_id: string;
      buyer_tenant_id: string;
      farmer_tenant_id: string;
      gross_amount_paise: string | number;
      currency_code: string;
      transaction_status: string;
    }>(
      `SELECT * FROM public.app_gc12_lookup_payment_for_webhook(
         $1::VARCHAR, $2::VARCHAR, $3::VARCHAR, $4::VARCHAR
       )`,
      [providerOrderId, providerIntentId, gatewayPaymentId, paymentReference]
    );

    const matched = lookupRes.rows[0];
    if (!matched) {
      await this.runSystemSecurityDefinerQuery(
        `SELECT public.app_gc12_update_webhook_event_result(
           $1::UUID, 'REJECTED_VALIDATION'::VARCHAR, 404, 'ERR_PAYMENT_NOT_FOUND'::VARCHAR,
           $2::TEXT, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID
         )`,
        [newEventId, 'Webhook payment references did not match any internal payment transaction.']
      );
      return {
        accepted: false,
        duplicateIgnored: false,
        webhookEventId: newEventId,
        providerName,
        eventType,
        processingStatus: 'REJECTED_VALIDATION',
        detail: 'No matching internal payment transaction found for webhook references.',
      };
    }

    // Validate merchant ID if supplied
    const configuredMerchantId = process.env.PAYMENT_MERCHANT_ID?.trim();
    const webhookMerchantId =
      typeof body.account_id === 'string'
        ? body.account_id.trim()
        : typeof paymentEntity.merchant_id === 'string'
          ? paymentEntity.merchant_id.trim()
          : null;
    if (configuredMerchantId && webhookMerchantId && webhookMerchantId !== configuredMerchantId) {
      await this.createReconciliationExceptionRecord({
        paymentTransactionId: matched.payment_id,
        orderId: matched.order_id,
        farmerTenantId: matched.farmer_tenant_id,
        buyerTenantId: matched.buyer_tenant_id,
        providerName,
        providerReference: gatewayPaymentId ?? providerOrderId,
        exceptionType: 'SUSPICIOUS_CALLBACK',
        severity: 'CRITICAL',
        expectedAmountPaise: this.toInt(matched.gross_amount_paise),
        providerAmountPaise: this.toInt(paymentEntity.amount),
        detailsText: `Merchant ID mismatch on payment webhook (${webhookMerchantId} != ${configuredMerchantId}).`,
      });
      await this.runSystemSecurityDefinerQuery(
        `SELECT public.app_gc12_update_webhook_event_result(
           $1::UUID, 'REJECTED_VALIDATION'::VARCHAR, 422, 'ERR_WEBHOOK_MERCHANT_MISMATCH'::VARCHAR,
           'Merchant ID mismatch on webhook payload.'::TEXT,
           $2::UUID, $3::UUID, $4::UUID, NULL::UUID, NULL::UUID, NULL::UUID
         )`,
        [newEventId, matched.farmer_tenant_id, matched.buyer_tenant_id, matched.payment_id]
      );
      return {
        accepted: false,
        duplicateIgnored: false,
        webhookEventId: newEventId,
        providerName,
        eventType,
        processingStatus: 'REJECTED_VALIDATION',
        linkedPaymentId: matched.payment_id,
        detail: 'Webhook merchant ID did not match configured merchant account.',
      };
    }

    const notifications: PendingNotificationPayload[] = [];
    const txOutcome = await this.db.withTenantTransaction(matched.farmer_tenant_id, async (tx) => {
      const pRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [matched.payment_id]
      );
      const payment = pRes.rows[0];
      if (!payment) {
        return {
          status: 'REJECTED_VALIDATION' as const,
          detail: 'Payment row not found inside transaction.',
        };
      }
      const currentStatus = String(payment.transaction_status);
      const expectedPaise = this.toInt(payment.gross_amount_paise);

      // Handle failure / expiry webhooks: NEVER overwrite a verified successful payment!
      if (eventType === 'payment.failed' || eventType === 'payment.expired') {
        if (VERIFIED_PAYMENT_STATUSES.has(currentStatus)) {
          await tx.query(
            `INSERT INTO public.marketplace_payment_events (
               id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
               from_status, to_status, event_type, idempotency_key,
               actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
             ) VALUES (
               $1, $2, $3, $4, $5,
               $6, $6, 'IGNORED_LATE_FAILURE_CALLBACK', $7,
               'PROVIDER', NULL, $8, 'Ignored failure webhook because payment is already verified successful.', $9::jsonb
             ) ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
            [
              generateUuidV7(),
              payment.id,
              payment.order_id,
              payment.buyer_tenant_id,
              payment.farmer_tenant_id,
              currentStatus,
              `wh:${providerEventId}`,
              `${providerName} Webhook`,
              JSON.stringify(sanitizedBody),
            ]
          );
          return {
            status: 'DUPLICATE_IGNORED' as const,
            detail: `Late ${eventType} webhook ignored; payment ${payment.payment_reference} is already verified (${currentStatus}).`,
          };
        }

        const nextStatus = eventType === 'payment.expired' ? 'PAYMENT_EXPIRED' : 'PAYMENT_FAILED';
        const failReason =
          String(
            paymentEntity.error_description ??
              paymentEntity.error_reason ??
              `Provider reported ${eventType}`
          ).slice(0, 300);

        await tx.query(
          `UPDATE public.marketplace_payment_transactions
           SET transaction_status = $2,
               failure_reason = $3,
               failed_at = clock_timestamp(),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [payment.id, nextStatus, failReason]
        );

        await tx.query(
          `INSERT INTO public.marketplace_payment_events (
             id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, $7, $8, $9,
             'PROVIDER', NULL, $10, $11, $12::jsonb
           ) ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
          [
            generateUuidV7(),
            payment.id,
            payment.order_id,
            payment.buyer_tenant_id,
            payment.farmer_tenant_id,
            currentStatus,
            nextStatus,
            eventType === 'payment.expired' ? 'PAYMENT_EXPIRED_WEBHOOK' : 'PAYMENT_FAILED_WEBHOOK',
            `wh:${providerEventId}`,
            `${providerName} Webhook`,
            failReason,
            JSON.stringify(sanitizedBody),
          ]
        );

        notifications.push({
          recipientTenantId: String(payment.buyer_tenant_id),
          recipientUserId: String(payment.buyer_user_id),
          recipientRole: 'BUYER',
          notificationType: 'PAYMENT_FAILED',
          entityType: 'MARKETPLACE_PAYMENT',
          entityId: String(payment.id),
          titleKey: 'notif.payment_failed.title',
          bodyKey: 'notif.payment_failed.body',
          localizedTitle: {
            en: `Payment Failed (${payment.order_reference})`,
            hi: `भुगतान विफल (${payment.order_reference})`,
            mr: `पेमेंट अयशस्वी (${payment.order_reference})`,
          },
          localizedBody: {
            en: `Payment ${payment.payment_reference} failed (${failReason}). You can retry from your order.`,
            hi: `भुगतान ${payment.payment_reference} विफल हुआ (${failReason})। आप पुनः प्रयास कर सकते हैं।`,
            mr: `पेमेंट ${payment.payment_reference} अयशस्वी झाले (${failReason}). तुम्ही पुन्हा प्रयत्न करू शकता.`,
          },
          fallbackText: `Payment ${payment.payment_reference} failed`,
          dedupKey: `wh_pay_fail_${payment.id}_${providerEventId}`,
        });

        return {
          status: 'PROCESSED' as const,
          detail: `Payment ${payment.payment_reference} transitioned to ${nextStatus} via signed webhook.`,
        };
      }

      // Handle payment.captured / payment.authorized
      if (eventType === 'payment.captured' || eventType === 'payment.authorized') {
        if (VERIFIED_PAYMENT_STATUSES.has(currentStatus)) {
          return {
            status: 'DUPLICATE_IGNORED' as const,
            detail: `Payment ${payment.payment_reference} is already verified (${currentStatus}); duplicate credit blocked.`,
          };
        }

        const providerCurrency = String(paymentEntity.currency ?? 'INR').trim().toUpperCase();
        const providerAmountPaise = this.toInt(paymentEntity.amount);
        const providerFeePaise = Math.max(0, this.toInt(paymentEntity.fee));
        const providerTaxPaise = Math.max(0, this.toInt(paymentEntity.tax));

        // Strict currency & exact integer paise amount validation
        if (providerCurrency !== 'INR' || providerAmountPaise !== expectedPaise) {
          const excType =
            providerCurrency !== 'INR' ? 'CURRENCY_MISMATCH' : 'AMOUNT_MISMATCH';
          await tx.query(
            `UPDATE public.marketplace_payment_transactions
             SET reconciliation_status = $2,
                 failure_reason = $3,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1`,
            [
              payment.id,
              excType === 'AMOUNT_MISMATCH' ? 'AMOUNT_MISMATCH' : 'MANUAL_REVIEW_REQUIRED',
              `Webhook validation failed: expected ${expectedPaise} INR paise, received ${providerAmountPaise} ${providerCurrency} paise.`,
            ]
          );
          await this.createReconciliationExceptionRecord({
            paymentTransactionId: String(payment.id),
            orderId: String(payment.order_id),
            farmerTenantId: String(payment.farmer_tenant_id),
            buyerTenantId: String(payment.buyer_tenant_id),
            providerName,
            providerReference: gatewayPaymentId ?? providerOrderId,
            exceptionType: excType,
            severity: 'CRITICAL',
            expectedAmountPaise: expectedPaise,
            providerAmountPaise,
            providerFeePaise,
            providerTaxPaise,
            detailsText: `Webhook ${providerEventId} rejected: expected ${expectedPaise} paise INR, provider sent ${providerAmountPaise} paise ${providerCurrency}.`,
          });
          return {
            status: 'REJECTED_VALIDATION' as const,
            detail: `Amount/currency mismatch on webhook (${providerAmountPaise} ${providerCurrency} != ${expectedPaise} INR). Flagged for manual review.`,
          };
        }

        const resolvedGatewayRef =
          gatewayPaymentId || `rzp_pay_${providerEventId.replace(/[^A-Za-z0-9]/g, '').slice(-14)}`;
        const netSettlementPaise = Math.max(0, providerAmountPaise - providerFeePaise - providerTaxPaise);

        // Lock order row to atomically update order paid total & commission/payable
        const ordRes = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
          [payment.order_id]
        );
        const order = ordRes.rows[0];
        if (!order) {
          return {
            status: 'REJECTED_VALIDATION' as const,
            detail: 'Linked order row missing during payment webhook commit.',
          };
        }

        await tx.query(
          `UPDATE public.marketplace_payment_transactions
           SET transaction_status = 'PAYMENT_SUCCESS',
               gateway_reference = COALESCE(gateway_reference, $2),
               callback_idempotency_key = COALESCE(callback_idempotency_key, $3),
               provider_fee_paise = $4,
               provider_tax_paise = $5,
               net_settlement_paise = $6,
               confirmed_at = COALESCE(confirmed_at, clock_timestamp()),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [
            payment.id,
            resolvedGatewayRef,
            `wh:${providerEventId}`,
            providerFeePaise,
            providerTaxPaise,
            netSettlementPaise,
          ]
        );

        await tx.query(
          `INSERT INTO public.marketplace_payment_events (
             id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
             from_status, to_status, event_type, idempotency_key,
             actor_role, actor_user_id, actor_display_name, reason_text, provider_payload_json
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, 'PAYMENT_SUCCESS', 'PAYMENT_VERIFIED_WEBHOOK', $7,
             'PROVIDER', NULL, $8, $9, $10::jsonb
           ) ON CONFLICT (payment_transaction_id, idempotency_key) DO NOTHING`,
          [
            generateUuidV7(),
            payment.id,
            payment.order_id,
            payment.buyer_tenant_id,
            payment.farmer_tenant_id,
            currentStatus,
            `wh:${providerEventId}`,
            `${providerName} Webhook`,
            `Verified via signed ${eventType} webhook (${resolvedGatewayRef}).`,
            JSON.stringify(sanitizedBody),
          ]
        );

        // Record structured provider fee entry if fee/tax reported
        if (providerFeePaise > 0 || providerTaxPaise > 0) {
          const feeId = generateUuidV7();
          await tx.query(
            `INSERT INTO public.marketplace_provider_fee_records (
               id, public_display_id, fee_category, provider_name,
               payment_transaction_id, farmer_tenant_id, buyer_tenant_id,
               gross_amount_paise, provider_fee_paise, provider_tax_paise,
               net_amount_paise, currency_code, provider_reference
             ) VALUES (
               $1, $2, 'PAYMENT_GATEWAY', $3,
               $4, $5, $6,
               $7, $8, $9,
               $10, 'INR', $11
             )`,
            [
              feeId,
              buildPublicDisplayId('KRS', 'IN', 'PFE', feeId),
              providerName,
              payment.id,
              payment.farmer_tenant_id,
              payment.buyer_tenant_id,
              providerAmountPaise,
              providerFeePaise,
              providerTaxPaise,
              netSettlementPaise,
              resolvedGatewayRef,
            ]
          );
        }

        // Recompute total confirmed paid amount on the order
        const paidAgg = await tx.query<{ total_paid: string | number }>(
          `SELECT COALESCE(SUM(gross_amount_paise), 0) AS total_paid
           FROM public.marketplace_payment_transactions
           WHERE order_id = $1
             AND transaction_status IN ('PAYMENT_SUCCESS', 'RECONCILIATION_PENDING', 'RECONCILED', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
          [payment.order_id]
        );
        const totalPaidPaise = this.toInt(paidAgg.rows[0]?.total_paid);
        const orderTotalPaise =
          this.toInt(order.total_order_paise) > 0
            ? this.toInt(order.total_order_paise)
            : Math.round(Number(order.total_order_value_inr ?? 0) * 100);
        const nextOrderFinStatus =
          totalPaidPaise >= orderTotalPaise ? 'PAYMENT_SUCCESS' : 'PARTIALLY_PAID';

        await tx.query(
          `UPDATE public.marketplace_orders
           SET total_order_paise = $2,
               paid_amount_paise = $3,
               financial_status = $4,
               updated_at = clock_timestamp()
           WHERE id = $1`,
          [payment.order_id, orderTotalPaise, totalPaidPaise, nextOrderFinStatus]
        );

        // Reuse GC-10 commission calculation & farmer payable creation seamlessly!
        await this.financialService.syncOrderCommissionAndPayableInTx(
          tx,
          String(payment.order_id),
          String(payment.buyer_user_id)
        );

        await this.recordAuditEvent(tx, {
          tenantId: String(payment.farmer_tenant_id),
          actorUserId: String(payment.buyer_user_id),
          entityType: 'MARKETPLACE_PAYMENT',
          entityId: String(payment.id),
          actionType: 'PAYMENT_WEBHOOK_VERIFIED',
          summaryText: `Payment ${payment.payment_reference} (${this.formatInr(expectedPaise)}) verified by signed ${providerName} webhook (${resolvedGatewayRef})`,
          payload: {
            providerName,
            providerEventId,
            gatewayReference: resolvedGatewayRef,
            amountPaise: expectedPaise,
            providerFeePaise,
            providerTaxPaise,
            netSettlementPaise,
          },
        });

        notifications.push(
          {
            recipientTenantId: String(payment.buyer_tenant_id),
            recipientUserId: String(payment.buyer_user_id),
            recipientRole: 'BUYER',
            notificationType: 'PAYMENT_SUCCESSFUL',
            entityType: 'MARKETPLACE_PAYMENT',
            entityId: String(payment.id),
            titleKey: 'notif.payment_success.title',
            bodyKey: 'notif.payment_success.body',
            localizedTitle: {
              en: `Payment Confirmed (${payment.order_reference})`,
              hi: `भुगतान की पुष्टि हुई (${payment.order_reference})`,
              mr: `पेमेंटची पुष्टी झाली (${payment.order_reference})`,
            },
            localizedBody: {
              en: `Your payment of ${this.formatInr(expectedPaise)} (${payment.payment_reference}) has been verified.`,
              hi: `आपका ${this.formatInr(expectedPaise)} (${payment.payment_reference}) का भुगतान सत्यापित हो गया है।`,
              mr: `तुमचे ${this.formatInr(expectedPaise)} (${payment.payment_reference}) चे पेमेंट पडताळले गेले आहे.`,
            },
            fallbackText: `Payment ${payment.payment_reference} verified`,
            dedupKey: `wh_pay_ok_buyer_${payment.id}`,
          },
          {
            recipientTenantId: String(payment.farmer_tenant_id),
            recipientUserId: String(order.farmer_user_id),
            recipientRole: 'FARMER',
            notificationType: 'PAYMENT_RECEIVED',
            entityType: 'MARKETPLACE_PAYMENT',
            entityId: String(payment.id),
            titleKey: 'notif.payment_received.title',
            bodyKey: 'notif.payment_received.body',
            localizedTitle: {
              en: `Buyer Payment Received (${payment.order_reference})`,
              hi: `खरीदार भुगतान प्राप्त हुआ (${payment.order_reference})`,
              mr: `खरेदीदाराचे पेमेंट प्राप्त झाले (${payment.order_reference})`,
            },
            localizedBody: {
              en: `Verified payment of ${this.formatInr(expectedPaise)} received for order ${payment.order_reference}.`,
              hi: `ऑर्डर ${payment.order_reference} के लिए ${this.formatInr(expectedPaise)} का सत्यापित भुगतान प्राप्त हुआ।`,
              mr: `ऑर्डर ${payment.order_reference} साठी ${this.formatInr(expectedPaise)} चे पडताळलेले पेमेंट प्राप्त झाले.`,
            },
            fallbackText: `Payment received for ${payment.order_reference}`,
            dedupKey: `wh_pay_ok_farmer_${payment.id}`,
          }
        );

        return {
          status: 'PROCESSED' as const,
          detail: `Payment ${payment.payment_reference} confirmed via verified ${providerName} webhook (${resolvedGatewayRef}).`,
        };
      }

      return {
        status: 'PROCESSED' as const,
        detail: `Recorded ${eventType} webhook event without state change.`,
      };
    });

    await this.runSystemSecurityDefinerQuery(
      `SELECT public.app_gc12_update_webhook_event_result(
         $1::UUID, $2::VARCHAR, 200, NULL::VARCHAR, $3::TEXT,
         $4::UUID, $5::UUID, $6::UUID, NULL::UUID, NULL::UUID, NULL::UUID
       )`,
      [
        newEventId,
        txOutcome.status,
        txOutcome.detail,
        matched.farmer_tenant_id,
        matched.buyer_tenant_id,
        matched.payment_id,
      ]
    );

    await this.emitNotifications(notifications);

    return {
      accepted: txOutcome.status !== 'REJECTED_VALIDATION',
      duplicateIgnored: txOutcome.status === 'DUPLICATE_IGNORED',
      webhookEventId: newEventId,
      providerName,
      eventType,
      processingStatus: txOutcome.status,
      linkedPaymentId: matched.payment_id,
      detail: txOutcome.detail,
    };
  }

  private async handleRefundWebhookEvent(params: {
    readonly webhookEventId: string;
    readonly providerName: string;
    readonly providerEventId: string;
    readonly eventType: string;
    readonly refundEntity: Record<string, unknown>;
    readonly sanitizedBody: Record<string, unknown>;
  }): Promise<WebhookProcessingResponseDto> {
    const providerRefundId =
      typeof params.refundEntity.id === 'string' ? params.refundEntity.id.trim() : null;
    const notesObj = (params.refundEntity.notes ?? {}) as Record<string, unknown>;
    const refundReference =
      typeof notesObj.refund_reference === 'string'
        ? notesObj.refund_reference.trim()
        : typeof params.refundEntity.refund_reference === 'string'
          ? params.refundEntity.refund_reference.trim()
          : null;

    const lookupRes = await this.runSystemSecurityDefinerQuery<{
      refund_id: string;
      payment_transaction_id: string;
      order_id: string;
      buyer_tenant_id: string;
      farmer_tenant_id: string;
      refund_status: string;
    }>(
      `SELECT * FROM public.app_gc12_lookup_refund_for_webhook($1::VARCHAR, $2::VARCHAR)`,
      [providerRefundId, refundReference]
    );

    const matched = lookupRes.rows[0];
    if (!matched) {
      await this.runSystemSecurityDefinerQuery(
        `SELECT public.app_gc12_update_webhook_event_result(
           $1::UUID, 'REJECTED_VALIDATION'::VARCHAR, 404, 'ERR_REFUND_NOT_FOUND'::VARCHAR,
           'No matching refund request found for webhook.'::TEXT,
           NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID
         )`,
        [params.webhookEventId]
      );
      return {
        accepted: false,
        duplicateIgnored: false,
        webhookEventId: params.webhookEventId,
        providerName: params.providerName,
        eventType: params.eventType,
        processingStatus: 'REJECTED_VALIDATION',
        detail: 'No matching refund request found for refund webhook.',
      };
    }

    const notifications: PendingNotificationPayload[] = [];
    const outcome = await this.db.withTenantTransaction(matched.farmer_tenant_id, async (tx) => {
      const rRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_refund_requests WHERE id = $1 FOR UPDATE`,
        [matched.refund_id]
      );
      const req = rRes.rows[0];
      if (!req) {
        return { status: 'REJECTED_VALIDATION' as const, detail: 'Refund row missing.' };
      }
      const curStatus = String(req.refund_status);
      if (['REFUNDED', 'PARTIALLY_REFUNDED', 'REFUND_SUCCESS'].includes(curStatus)) {
        return {
          status: 'DUPLICATE_IGNORED' as const,
          detail: `Refund ${req.refund_reference} already completed (${curStatus}).`,
        };
      }

      const amountPaise = this.toInt(req.approved_amount_paise ?? req.requested_amount_paise);

      if (params.eventType === 'refund.failed') {
        const failReason = String(
          params.refundEntity.failure_reason ?? 'Provider reported refund execution failure.'
        ).slice(0, 300);
        await tx.query(
          `UPDATE public.marketplace_refund_requests
           SET refund_status = 'REFUND_FAILED',
               decision_notes = COALESCE(decision_notes || ' | ', '') || $2,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [req.id, failReason]
        );
        await tx.query(
          `UPDATE public.marketplace_refund_transactions
           SET transaction_status = 'FAILED',
               failure_reason = $2
           WHERE refund_request_id = $1 AND transaction_status = 'PROCESSING'`,
          [req.id, failReason]
        );
        notifications.push({
          recipientTenantId: String(req.buyer_tenant_id),
          recipientUserId: String(req.requested_by_user_id),
          recipientRole: 'BUYER',
          notificationType: 'REFUND_FAILED',
          entityType: 'MARKETPLACE_REFUND',
          entityId: String(req.id),
          titleKey: 'notif.refund_failed.title',
          bodyKey: 'notif.refund_failed.body',
          localizedTitle: {
            en: `Refund Failed (${req.order_reference})`,
            hi: `रिफंड विफल (${req.order_reference})`,
            mr: `परतावा अयशस्वी (${req.order_reference})`,
          },
          localizedBody: {
            en: `Refund ${req.refund_reference} failed at payment gateway. Finance team can retry.`,
            hi: `रिफंड ${req.refund_reference} विफल हुआ। वित्त टीम पुनः प्रयास कर सकती है।`,
            mr: `परतावा ${req.refund_reference} अयशस्वी झाला. वित्त टीम पुन्हा प्रयत्न करू शकते.`,
          },
          fallbackText: `Refund ${req.refund_reference} failed`,
          dedupKey: `wh_rfd_fail_${req.id}_${params.providerEventId}`,
        });
        return {
          status: 'PROCESSED' as const,
          detail: `Refund ${req.refund_reference} marked REFUND_FAILED via signed webhook.`,
        };
      }

      // refund.processed -> validate amount, finalize refund ledger, update order & unsettled payable
      const webhookAmount = this.toInt(params.refundEntity.amount);
      if (webhookAmount > 0 && webhookAmount !== amountPaise) {
        await tx.query(
          `UPDATE public.marketplace_refund_requests
           SET refund_status = 'REFUND_REQUIRES_REVIEW',
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [req.id]
        );
        return {
          status: 'REJECTED_VALIDATION' as const,
          detail: `Refund amount mismatch (${webhookAmount} != ${amountPaise}); flagged REFUND_REQUIRES_REVIEW.`,
        };
      }

      const payRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [req.payment_transaction_id]
      );
      const payment = payRes.rows[0];
      const ordRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_orders WHERE id = $1 FOR UPDATE`,
        [req.order_id]
      );
      const order = ordRes.rows[0];
      if (!payment || !order) {
        return { status: 'REJECTED_VALIDATION' as const, detail: 'Linked payment/order missing.' };
      }

      // Update processing refund tx row or insert verified reversal row
      const updTx = await tx.query<{ id: string }>(
        `UPDATE public.marketplace_refund_transactions
         SET transaction_status = 'COMPLETED',
             provider_payload_json = $2::jsonb
         WHERE refund_request_id = $1 AND transaction_status = 'PROCESSING'
         RETURNING id`,
        [req.id, JSON.stringify(params.sanitizedBody)]
      );
      if (updTx.rows.length === 0) {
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
           ) ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            generateUuidV7(),
            req.id,
            payment.id,
            order.id,
            order.buyer_tenant_id,
            order.farmer_tenant_id,
            `wh-rfd:${params.providerEventId}`,
            params.providerName,
            providerRefundId || `rfnd_wh_${params.providerEventId.slice(-12)}`,
            amountPaise,
            req.decided_by_user_id ?? req.requested_by_user_id,
            JSON.stringify(params.sanitizedBody),
          ]
        );
      }

      const refSumRes = await tx.query<{ total_refunded: string | number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total_refunded
         FROM public.marketplace_refund_transactions
         WHERE payment_transaction_id = $1 AND transaction_status = 'COMPLETED'`,
        [payment.id]
      );
      const totalPaymentRefunded = this.toInt(refSumRes.rows[0]?.total_refunded);
      const paymentGross = this.toInt(payment.gross_amount_paise);
      const isFullPaymentRefund = totalPaymentRefunded >= paymentGross;

      await tx.query(
        `UPDATE public.marketplace_refund_requests
         SET refund_status = $2,
             provider_refund_id = COALESCE(provider_refund_id, $3),
             completed_at = clock_timestamp(),
             reconciled_at = clock_timestamp(),
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [req.id, isFullPaymentRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED', providerRefundId]
      );

      await tx.query(
        `UPDATE public.marketplace_payment_transactions
         SET transaction_status = $2,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [payment.id, isFullPaymentRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED']
      );

      // Update order refunded total & adjust unsettled farmer payable cleanly
      const ordRefSum = await tx.query<{ total_order_refunded: string | number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total_order_refunded
         FROM public.marketplace_refund_transactions
         WHERE order_id = $1 AND transaction_status = 'COMPLETED'`,
        [order.id]
      );
      const totalOrderRefunded = this.toInt(ordRefSum.rows[0]?.total_order_refunded);
      const totalOrderPaid = this.toInt(order.paid_amount_paise);
      await tx.query(
        `UPDATE public.marketplace_orders
         SET refunded_amount_paise = $2,
             financial_status = $3,
             updated_at = clock_timestamp()
         WHERE id = $1`,
        [
          order.id,
          totalOrderRefunded,
          totalOrderRefunded >= totalOrderPaid ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        ]
      );

      // Adjust unsettled farmer payable
      const payableRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_farmer_payables WHERE order_id = $1 FOR UPDATE`,
        [order.id]
      );
      const payable = payableRes.rows[0];
      if (payable) {
        const grossConfirmed = this.toInt(payable.confirmed_paid_paise);
        const commission = this.toInt(payable.commission_deducted_paise);
        const otherCharges = this.toInt(payable.other_charges_paise);
        const settled = this.toInt(payable.settled_amount_paise);
        const nextNetPayable = Math.max(
          settled,
          grossConfirmed - commission - otherCharges - totalOrderRefunded
        );
        const nextRemaining = Math.max(0, nextNetPayable - settled);
        const nextStatus =
          nextNetPayable === 0 && settled === 0
            ? 'CANCELLED_REFUNDED'
            : nextRemaining === 0 && settled > 0
              ? 'SETTLEMENT_COMPLETED'
              : String(payable.payable_status);
        await tx.query(
          `UPDATE public.marketplace_farmer_payables
           SET refund_adjusted_paise = $2,
               net_payable_paise = $3,
               remaining_payable_paise = $4,
               payable_status = $5,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [payable.id, totalOrderRefunded, nextNetPayable, nextRemaining, nextStatus]
        );
      }

      notifications.push(
        {
          recipientTenantId: String(order.buyer_tenant_id),
          recipientUserId: String(order.buyer_user_id),
          recipientRole: 'BUYER',
          notificationType: 'REFUND_COMPLETED',
          entityType: 'MARKETPLACE_REFUND',
          entityId: String(req.id),
          titleKey: 'notif.refund_completed.title',
          bodyKey: 'notif.refund_completed.body',
          localizedTitle: {
            en: `Refund Completed (${order.order_reference})`,
            hi: `रिफंड पूरा हुआ (${order.order_reference})`,
            mr: `परतावा पूर्ण झाला (${order.order_reference})`,
          },
          localizedBody: {
            en: `Your refund of ${this.formatInr(amountPaise)} (${req.refund_reference}) has been confirmed by the payment gateway.`,
            hi: `आपका ${this.formatInr(amountPaise)} (${req.refund_reference}) का रिफंड पूरा हो गया है।`,
            mr: `तुमचा ${this.formatInr(amountPaise)} (${req.refund_reference}) चा परतावा पूर्ण झाला आहे.`,
          },
          fallbackText: `Refund ${req.refund_reference} completed`,
          dedupKey: `wh_rfd_ok_buyer_${req.id}`,
        },
        {
          recipientTenantId: String(order.farmer_tenant_id),
          recipientUserId: String(order.farmer_user_id),
          recipientRole: 'FARMER',
          notificationType: 'REFUND_COMPLETED',
          entityType: 'MARKETPLACE_REFUND',
          entityId: String(req.id),
          titleKey: 'notif.refund_completed_farmer.title',
          bodyKey: 'notif.refund_completed_farmer.body',
          localizedTitle: {
            en: `Order Refund Processed (${order.order_reference})`,
            hi: `ऑर्डर रिफंड प्रोसेस हुआ (${order.order_reference})`,
            mr: `ऑर्डर परतावा प्रक्रिया पूर्ण (${order.order_reference})`,
          },
          localizedBody: {
            en: `A refund of ${this.formatInr(amountPaise)} was confirmed for ${order.order_reference}; unsettled payable has been adjusted.`,
            hi: `${order.order_reference} के लिए ${this.formatInr(amountPaise)} का रिफंड हुआ; देय राशि समायोजित की गई है।`,
            mr: `${order.order_reference} साठी ${this.formatInr(amountPaise)} परतावा झाला; देय रक्कम समायोजित केली आहे.`,
          },
          fallbackText: `Order refund ${req.refund_reference} processed`,
          dedupKey: `wh_rfd_ok_farmer_${req.id}`,
        }
      );

      return {
        status: 'PROCESSED' as const,
        detail: `Refund ${req.refund_reference} finalized (${this.formatInr(amountPaise)}) via verified webhook.`,
      };
    });

    await this.runSystemSecurityDefinerQuery(
      `SELECT public.app_gc12_update_webhook_event_result(
         $1::UUID, $2::VARCHAR, 200, NULL::VARCHAR, $3::TEXT,
         $4::UUID, $5::UUID, $6::UUID, $7::UUID, NULL::UUID, NULL::UUID
       )`,
      [
        params.webhookEventId,
        outcome.status,
        outcome.detail,
        matched.farmer_tenant_id,
        matched.buyer_tenant_id,
        matched.payment_transaction_id,
        matched.refund_id,
      ]
    );

    await this.emitNotifications(notifications);

    return {
      accepted: outcome.status !== 'REJECTED_VALIDATION',
      duplicateIgnored: outcome.status === 'DUPLICATE_IGNORED',
      webhookEventId: params.webhookEventId,
      providerName: params.providerName,
      eventType: params.eventType,
      processingStatus: outcome.status,
      linkedPaymentId: matched.payment_transaction_id,
      linkedRefundId: matched.refund_id,
      detail: outcome.detail,
    };
  }

  // ==========================================================================
  // 4. AUTOMATED & MANUAL REFUND EXECUTION + CONTROLLED RETRY (ASYNC GATEWAY)
  // ==========================================================================
  public async initiateProviderRefund(
    actor: RequestActorContext,
    refundId: string,
    dto: InitiateProviderRefundRequestDto = {}
  ): Promise<RefundRequestDetailDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(refundId, 'refundId');
    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'REFUND', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_REFUND_NOT_FOUND',
        title: 'Refund Request Not Found',
        farmerFriendlyDetail: 'The requested refund record was not found.',
      });
    }

    const notifications: PendingNotificationPayload[] = [];
    const result = await this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const rRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_refund_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const req = rRes.rows[0];
      if (!req) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REFUND_NOT_FOUND',
          title: 'Refund Request Not Found',
          farmerFriendlyDetail: 'Refund request not found.',
        });
      }
      const status = String(req.refund_status);
      if (['REFUND_INITIATED', 'REFUND_PENDING', 'PROCESSING'].includes(status) && req.provider_refund_id) {
        return this.financialService.getRefundDetail(actor, id);
      }
      if (!['APPROVED', 'REFUND_APPROVED', 'FAILED', 'REFUND_FAILED'].includes(status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_REFUND_NOT_ELIGIBLE_FOR_PROVIDER_INITIATION',
          title: 'Refund Not Eligible',
          farmerFriendlyDetail: `Refund must be APPROVED (or FAILED for retry) before gateway submission (current: ${status}).`,
        });
      }

      const payRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_payment_transactions WHERE id = $1 FOR UPDATE`,
        [req.payment_transaction_id]
      );
      const payment = payRes.rows[0];
      if (!payment) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYMENT_NOT_FOUND',
          title: 'Payment Not Found',
          farmerFriendlyDetail: 'Linked payment transaction was not found.',
        });
      }

      // Guard against over-refund across concurrent requests
      const existingRefRes = await tx.query<{ total_ref: string | number }>(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total_ref
         FROM public.marketplace_refund_transactions
         WHERE payment_transaction_id = $1 AND transaction_status IN ('COMPLETED', 'PROCESSING')`,
        [payment.id]
      );
      const alreadyRefunded = this.toInt(existingRefRes.rows[0]?.total_ref);
      const requestedPaise = this.toInt(req.approved_amount_paise ?? req.requested_amount_paise);
      const paymentGross = this.toInt(payment.gross_amount_paise);
      if (alreadyRefunded + requestedPaise > paymentGross) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_REFUND_EXCEEDS_REFUNDABLE_BALANCE',
          title: 'Refund Exceeds Balance',
          farmerFriendlyDetail: `Refundable balance remaining is ${this.formatInr(Math.max(0, paymentGross - alreadyRefunded))}.`,
        });
      }

      const isRetry = status === 'FAILED' || status === 'REFUND_FAILED';
      const nextRetryCount = isRetry ? this.toInt(req.retry_count) + 1 : this.toInt(req.retry_count);
      const idemKey =
        dto.idempotencyKey?.trim().slice(0, 120) ||
        `rfd-gw:${id}:try${nextRetryCount}`;

      const adapter = this.paymentProviderRegistry.resolve(
        (String(payment.payment_provider) as PaymentProviderType) || 'RAZORPAY'
      );
      const exec = adapter.executeRefund({
        refundRequestId: String(req.id),
        refundReference: String(req.refund_reference),
        paymentTransactionId: String(payment.id),
        paymentReference: String(payment.payment_reference),
        gatewayPaymentReference: payment.gateway_reference ? String(payment.gateway_reference) : null,
        amountPaise: requestedPaise,
        currencyCode: 'INR',
        idempotencyKey: idemKey,
        reason: String(req.reason_text),
      });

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
           'INR', 'PROCESSING', $11, $12::jsonb
         ) ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          generateUuidV7(),
          req.id,
          payment.id,
          req.order_id,
          req.buyer_tenant_id,
          req.farmer_tenant_id,
          idemKey,
          exec.providerName,
          exec.providerRefundReference,
          requestedPaise,
          actor.userId,
          JSON.stringify(sanitizeProviderMetadata(exec.providerPayload)),
        ]
      );

      // Keep refund in REFUND_INITIATED until verified provider webhook confirms completion
      await tx.query(
        `UPDATE public.marketplace_refund_requests
         SET refund_status = 'REFUND_INITIATED',
             provider_refund_id = $2,
             retry_count = $3,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [req.id, exec.providerRefundReference, nextRetryCount]
      );

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'MARKETPLACE_REFUND',
        entityId: String(req.id),
        actionType: isRetry ? 'REFUND_GATEWAY_RETRIED' : 'REFUND_GATEWAY_INITIATED',
        summaryText: `Admin ${adminInfo.displayName} submitted refund ${req.refund_reference} (${this.formatInr(requestedPaise)}) to ${exec.providerName} (${exec.providerRefundReference})`,
        payload: {
          providerName: exec.providerName,
          providerRefundReference: exec.providerRefundReference,
          retryCount: nextRetryCount,
          amountPaise: requestedPaise,
          notes: dto.notes ?? null,
        },
      });

      notifications.push({
        recipientTenantId: String(req.buyer_tenant_id),
        recipientUserId: String(req.requested_by_user_id),
        recipientRole: 'BUYER',
        notificationType: 'REFUND_INITIATED',
        entityType: 'MARKETPLACE_REFUND',
        entityId: String(req.id),
        titleKey: 'notif.refund_initiated.title',
        bodyKey: 'notif.refund_initiated.body',
        localizedTitle: {
          en: `Refund Initiated (${req.order_reference})`,
          hi: `रिफंड शुरू हुआ (${req.order_reference})`,
          mr: `परतावा सुरू झाला (${req.order_reference})`,
        },
        localizedBody: {
          en: `Refund ${req.refund_reference} (${this.formatInr(requestedPaise)}) has been initiated with the payment provider and awaits confirmation.`,
          hi: `रिफंड ${req.refund_reference} (${this.formatInr(requestedPaise)}) शुरू किया गया है और पुष्टि प्रतीक्षित है।`,
          mr: `परतावा ${req.refund_reference} (${this.formatInr(requestedPaise)}) सुरू झाला असून पुष्टी प्रलंबित आहे.`,
        },
        fallbackText: `Refund ${req.refund_reference} initiated`,
        dedupKey: `rfd_init_${req.id}_${nextRetryCount}`,
      });

      return this.financialService.getRefundDetail(actor, id);
    });

    await this.emitNotifications(notifications);
    return result;
  }

  // ==========================================================================
  // 5. AUTOMATED PAYMENT RECONCILIATION & EXCEPTION REVIEW QUEUE
  // ==========================================================================
  private async createReconciliationExceptionRecord(params: {
    readonly reconciliationRunId?: string | null;
    readonly paymentTransactionId?: string | null;
    readonly settlementBatchId?: string | null;
    readonly orderId?: string | null;
    readonly farmerTenantId?: string | null;
    readonly buyerTenantId?: string | null;
    readonly providerName: string;
    readonly providerReference?: string | null;
    readonly exceptionType: ReconciliationExceptionDto['exceptionType'];
    readonly severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    readonly expectedAmountPaise: number;
    readonly providerAmountPaise: number;
    readonly providerFeePaise?: number;
    readonly providerTaxPaise?: number;
    readonly detailsText: string;
    readonly metadata?: Record<string, unknown>;
  }): Promise<ReconciliationExceptionDto> {
    const id = generateUuidV7();
    const suffix = id.replace(/-/g, '').slice(-6).toUpperCase();
    const rowPayload = {
      id,
      exception_reference: `RXP-${new Date().getUTCFullYear()}-${suffix}`,
      public_display_id: buildPublicDisplayId('KRS', 'IN', 'RXP', id),
      reconciliation_run_id: params.reconciliationRunId ?? null,
      payment_transaction_id: params.paymentTransactionId ?? null,
      settlement_batch_id: params.settlementBatchId ?? null,
      order_id: params.orderId ?? null,
      farmer_tenant_id: params.farmerTenantId ?? null,
      buyer_tenant_id: params.buyerTenantId ?? null,
      provider_name: params.providerName,
      provider_reference: params.providerReference ?? null,
      exception_type: params.exceptionType,
      severity: params.severity ?? 'HIGH',
      expected_amount_paise: params.expectedAmountPaise,
      provider_amount_paise: params.providerAmountPaise,
      variance_paise: params.providerAmountPaise - params.expectedAmountPaise,
      provider_fee_paise: params.providerFeePaise ?? 0,
      provider_tax_paise: params.providerTaxPaise ?? 0,
      review_status: 'OPEN',
      details_text: params.detailsText,
      metadata_json: sanitizeProviderMetadata(params.metadata ?? {}),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const res = await this.runSystemSecurityDefinerQuery<{ row: Record<string, unknown> }>(
      `SELECT public.app_gc12_admin_insert_reconciliation_exception($1::JSONB) AS row`,
      [JSON.stringify(rowPayload)]
    );
    return this.mapReconciliationException(res.rows[0]?.row ?? rowPayload);
  }

  public async runReconciliationBatch(
    actor: RequestActorContext,
    dto: RunReconciliationBatchRequestDto = {}
  ): Promise<{
    readonly report: ProviderSettlementReportDto;
    readonly exceptions: readonly ReconciliationExceptionDto[];
  }> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const providerName = (dto.providerName ?? 'RAZORPAY').toUpperCase() as PaymentProviderType;
    const runMode = dto.runMode ?? (dto.reportRows ? 'REPORT_IMPORT' : 'MANUAL');
    const reconEnabled =
      (process.env.PAYMENT_RECONCILIATION_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
    if (runMode === 'SCHEDULED' && !reconEnabled) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_RECONCILIATION_DISABLED',
        title: 'Scheduled Reconciliation Disabled',
        farmerFriendlyDetail:
          'Automated scheduled reconciliation is currently disabled (PAYMENT_RECONCILIATION_ENABLED=false).',
      });
    }
    const runId = generateUuidV7();
    const suffix = runId.replace(/-/g, '').slice(-6).toUpperCase();
    const reportReference = `RCN-${new Date().getUTCFullYear()}-${suffix}`;
    const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'RCN', runId);

    // Fetch all internal verified payments via admin SECURITY DEFINER helper
    const listRes = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      return tx.query<{ rows: Record<string, unknown>[] }>(
        `SELECT public.app_gc10_admin_list_json('PAYMENTS'::VARCHAR, 'ALL'::VARCHAR, 500) AS rows`
      );
    });
    const allPayments = (listRes.rows[0]?.rows ?? []).filter((p) =>
      VERIFIED_PAYMENT_STATUSES.has(String(p.transaction_status))
    );

    const reportRows: ProviderSettlementReportRow[] = (dto.reportRows ?? []).map((r) => {
      const fee = Math.max(0, this.toInt(r.providerFeePaise));
      const tax = Math.max(0, this.toInt(r.providerTaxPaise));
      const captured = Math.max(0, this.toInt(r.capturedAmountPaise));
      return {
        providerPaymentId: r.providerPaymentId.trim(),
        providerOrderId: r.providerOrderId?.trim() ?? null,
        paymentReference: r.paymentReference?.trim() ?? null,
        capturedAmountPaise: captured,
        currencyCode: (r.currencyCode ?? 'INR').trim().toUpperCase(),
        providerFeePaise: fee,
        providerTaxPaise: tax,
        netSettlementPaise:
          r.netSettlementPaise !== undefined
            ? this.toInt(r.netSettlementPaise)
            : Math.max(0, captured - fee - tax),
        settlementReference: r.settlementReference?.trim() ?? dto.providerSettlementRef ?? null,
        settledAtIso: r.settledAtIso ?? new Date().toISOString(),
        status: r.status ?? 'SETTLED',
        refundAmountPaise: r.refundAmountPaise !== undefined ? this.toInt(r.refundAmountPaise) : 0,
      };
    });

    // Track duplicate provider payment IDs in report
    const providerRowCounts = new Map<string, number>();
    for (const row of reportRows) {
      providerRowCounts.set(
        row.providerPaymentId,
        (providerRowCounts.get(row.providerPaymentId) ?? 0) + 1
      );
    }

    const createdExceptions: ReconciliationExceptionDto[] = [];
    let totalChecked = 0;
    let matchedCount = 0;
    let reconciledCount = 0;
    let discrepancyCount = 0;
    let missingProviderCount = 0;
    let duplicateProviderCount = 0;
    let expectedGrossPaise = 0;
    let providerCapturedPaise = 0;
    let totalProviderFeesPaise = 0;
    let totalProviderTaxPaise = 0;
    let totalNetSettlementPaise = 0;

    // Create initial report row FIRST so exception foreign keys referencing reconciliation_run_id satisfy FK!
    const initialReportRow = {
      id: runId,
      report_reference: reportReference,
      public_display_id: publicDisplayId,
      provider_name: providerName,
      run_mode: runMode,
      window_start_at: null,
      window_end_at: null,
      provider_settlement_ref: dto.providerSettlementRef ?? null,
      total_checked_count: 0,
      matched_count: 0,
      reconciled_count: 0,
      discrepancy_count: 0,
      missing_provider_count: 0,
      duplicate_provider_count: 0,
      expected_gross_paise: 0,
      provider_captured_paise: 0,
      total_provider_fees_paise: 0,
      total_provider_tax_paise: 0,
      total_net_settlement_paise: 0,
      run_status: 'RUNNING',
      source_digest_sha256: createHash('sha256')
        .update(JSON.stringify(reportRows))
        .digest('hex'),
      summary_json: {},
      triggered_by_user_id: actor.userId,
      triggered_by_display_name: adminInfo.displayName,
      created_at: new Date().toISOString(),
      completed_at: null,
    };
    await this.runSystemSecurityDefinerQuery(
      `SELECT public.app_gc12_admin_save_settlement_report($1::JSONB)`,
      [JSON.stringify(initialReportRow)]
    );

    const matchedProviderIds = new Set<string>();
    const adapter = this.paymentProviderRegistry.resolve(providerName);

    for (const p of allPayments) {
      totalChecked += 1;
      const paymentId = String(p.id);
      const orderId = String(p.order_id);
      const farmerTenantId = String(p.farmer_tenant_id);
      const buyerTenantId = String(p.buyer_tenant_id);
      const expectedPaise = this.toInt(p.gross_amount_paise);
      expectedGrossPaise += expectedPaise;

      let matchedRow: ProviderSettlementReportRow | null = null;
      if (dto.reportRows !== undefined) {
        const candidates = reportRows.filter(
          (r) =>
            (p.gateway_reference && r.providerPaymentId === String(p.gateway_reference)) ||
            (p.provider_order_id && r.providerOrderId === String(p.provider_order_id)) ||
            (r.paymentReference && r.paymentReference === String(p.payment_reference))
        );
        if (candidates.length > 1) {
          duplicateProviderCount += 1;
          discrepancyCount += 1;
          await this.persistPaymentReconciliationOutcome({
            farmerTenantId,
            buyerTenantId,
            paymentId,
            orderId,
            expectedPaise,
            settledProviderPaise: candidates[0].capturedAmountPaise,
            providerFeePaise: candidates[0].providerFeePaise,
            providerTaxPaise: candidates[0].providerTaxPaise,
            netSettlementPaise: candidates[0].netSettlementPaise,
            settlementRef: candidates[0].settlementReference,
            settledAtIso: candidates[0].settledAtIso,
            status: 'DUPLICATE_PROVIDER_TRANSACTION',
            notes: `Duplicate provider settlement entries (${candidates.length}) matched ${p.payment_reference}.`,
            runId,
            actorUserId: actor.userId,
            actorDisplayName: adminInfo.displayName,
            escalationStatus: 'OPEN',
          });
          createdExceptions.push(
            await this.createReconciliationExceptionRecord({
              reconciliationRunId: runId,
              paymentTransactionId: paymentId,
              orderId,
              farmerTenantId,
              buyerTenantId,
              providerName,
              providerReference: candidates[0].providerPaymentId,
              exceptionType: 'DUPLICATE_PROVIDER_TRANSACTION',
              severity: 'CRITICAL',
              expectedAmountPaise: expectedPaise,
              providerAmountPaise: candidates.reduce((s, c) => s + c.capturedAmountPaise, 0),
              detailsText: `Detected ${candidates.length} duplicate provider records for internal payment ${p.payment_reference}.`,
            })
          );
          for (const c of candidates) matchedProviderIds.add(c.providerPaymentId);
          continue;
        }
        matchedRow = candidates[0] ?? null;
      } else if (adapter.fetchProviderTransactionStatus) {
        // Live / Sandbox provider API status check
        const fetched = await adapter.fetchProviderTransactionStatus({
          providerOrderId: p.provider_order_id ? String(p.provider_order_id) : null,
          gatewayReference: p.gateway_reference ? String(p.gateway_reference) : null,
          paymentReference: String(p.payment_reference),
          expectedAmountPaise: expectedPaise,
        });
        if (fetched.providerStatus !== 'NOT_FOUND') {
          matchedRow = {
            providerPaymentId: fetched.gatewayReference ?? String(p.payment_reference),
            providerOrderId: fetched.providerOrderId,
            paymentReference: String(p.payment_reference),
            capturedAmountPaise: fetched.capturedAmountPaise,
            currencyCode: fetched.currencyCode,
            providerFeePaise: fetched.providerFeePaise,
            providerTaxPaise: fetched.providerTaxPaise,
            netSettlementPaise: fetched.netSettlementPaise,
            settlementReference: fetched.settlementReference,
            settledAtIso: fetched.settledAtIso,
            status: fetched.providerStatus === 'CAPTURED' ? 'SETTLED' : 'PENDING_SETTLEMENT',
          };
        }
      }

      if (!matchedRow) {
        missingProviderCount += 1;
        discrepancyCount += 1;
        await this.persistPaymentReconciliationOutcome({
          farmerTenantId,
          buyerTenantId,
          paymentId,
          orderId,
          expectedPaise,
          settledProviderPaise: 0,
          providerFeePaise: 0,
          providerTaxPaise: 0,
          netSettlementPaise: 0,
          settlementRef: null,
          settledAtIso: null,
          status: 'MISSING_PROVIDER_TRANSACTION',
          notes: `Internal payment ${p.payment_reference} not found in provider settlement report.`,
          runId,
          actorUserId: actor.userId,
          actorDisplayName: adminInfo.displayName,
          escalationStatus: 'OPEN',
        });
        createdExceptions.push(
          await this.createReconciliationExceptionRecord({
            reconciliationRunId: runId,
            paymentTransactionId: paymentId,
            orderId,
            farmerTenantId,
            buyerTenantId,
            providerName,
            providerReference: p.gateway_reference ? String(p.gateway_reference) : null,
            exceptionType: 'MISSING_PROVIDER_TRANSACTION',
            severity: 'HIGH',
            expectedAmountPaise: expectedPaise,
            providerAmountPaise: 0,
            detailsText: `Internal payment ${p.payment_reference} (${this.formatInr(expectedPaise)}) missing from provider settlement report.`,
          })
        );
        continue;
      }

      matchedProviderIds.add(matchedRow.providerPaymentId);
      providerCapturedPaise += matchedRow.capturedAmountPaise;
      totalProviderFeesPaise += matchedRow.providerFeePaise;
      totalProviderTaxPaise += matchedRow.providerTaxPaise;
      totalNetSettlementPaise += matchedRow.netSettlementPaise;

      const expectedNet = Math.max(
        0,
        matchedRow.capturedAmountPaise - matchedRow.providerFeePaise - matchedRow.providerTaxPaise
      );

      let reconStatus: PaymentReconciliationStatus = 'RECONCILED';
      let exceptionType: ReconciliationExceptionDto['exceptionType'] | null = null;
      let notes = `Matched & reconciled against ${providerName} settlement (${matchedRow.settlementReference ?? matchedRow.providerPaymentId}).`;

      if ((providerRowCounts.get(matchedRow.providerPaymentId) ?? 0) > 1) {
        reconStatus = 'DUPLICATE_PROVIDER_TRANSACTION';
        exceptionType = 'DUPLICATE_PROVIDER_TRANSACTION';
        notes = `Provider payment ID ${matchedRow.providerPaymentId} appeared multiple times in settlement report.`;
        duplicateProviderCount += 1;
        discrepancyCount += 1;
      } else if (matchedRow.currencyCode !== 'INR') {
        reconStatus = 'SETTLEMENT_DISCREPANCY';
        exceptionType = 'CURRENCY_MISMATCH';
        notes = `Currency mismatch: expected INR, received ${matchedRow.currencyCode}.`;
        discrepancyCount += 1;
      } else if (matchedRow.capturedAmountPaise !== expectedPaise) {
        reconStatus = 'AMOUNT_MISMATCH';
        exceptionType = 'AMOUNT_MISMATCH';
        notes = `Amount mismatch: expected ${this.formatInr(expectedPaise)}, provider captured ${this.formatInr(matchedRow.capturedAmountPaise)}.`;
        discrepancyCount += 1;
      } else if (matchedRow.netSettlementPaise !== expectedNet) {
        reconStatus = 'SETTLEMENT_DISCREPANCY';
        exceptionType = 'SETTLEMENT_DISCREPANCY';
        notes = `Net settlement discrepancy: expected ${this.formatInr(expectedNet)} after fees/tax, provider reported ${this.formatInr(matchedRow.netSettlementPaise)}.`;
        discrepancyCount += 1;
      } else if (matchedRow.status === 'PENDING_SETTLEMENT') {
        reconStatus = 'SETTLEMENT_PENDING';
        matchedCount += 1;
        notes = `Payment captured at provider (${matchedRow.providerPaymentId}); bank settlement pending.`;
      } else {
        reconStatus = 'RECONCILED';
        matchedCount += 1;
        reconciledCount += 1;
      }

      await this.persistPaymentReconciliationOutcome({
        farmerTenantId,
        buyerTenantId,
        paymentId,
        orderId,
        expectedPaise,
        settledProviderPaise: matchedRow.capturedAmountPaise,
        providerFeePaise: matchedRow.providerFeePaise,
        providerTaxPaise: matchedRow.providerTaxPaise,
        netSettlementPaise: matchedRow.netSettlementPaise,
        settlementRef: matchedRow.settlementReference,
        settledAtIso: matchedRow.settledAtIso,
        status: reconStatus,
        notes,
        runId,
        actorUserId: actor.userId,
        actorDisplayName: adminInfo.displayName,
        escalationStatus: exceptionType ? 'OPEN' : 'NONE',
      });

      if (exceptionType) {
        createdExceptions.push(
          await this.createReconciliationExceptionRecord({
            reconciliationRunId: runId,
            paymentTransactionId: paymentId,
            orderId,
            farmerTenantId,
            buyerTenantId,
            providerName,
            providerReference: matchedRow.providerPaymentId,
            exceptionType,
            severity: 'HIGH',
            expectedAmountPaise: expectedPaise,
            providerAmountPaise: matchedRow.capturedAmountPaise,
            providerFeePaise: matchedRow.providerFeePaise,
            providerTaxPaise: matchedRow.providerTaxPaise,
            detailsText: notes,
          })
        );
      }
    }

    // Detect orphan/duplicate provider report rows not matched to any internal payment
    for (const row of reportRows) {
      if (!matchedProviderIds.has(row.providerPaymentId)) {
        duplicateProviderCount += 1;
        discrepancyCount += 1;
        createdExceptions.push(
          await this.createReconciliationExceptionRecord({
            reconciliationRunId: runId,
            providerName,
            providerReference: row.providerPaymentId,
            exceptionType: 'DUPLICATE_PROVIDER_TRANSACTION',
            severity: 'HIGH',
            expectedAmountPaise: 0,
            providerAmountPaise: row.capturedAmountPaise,
            providerFeePaise: row.providerFeePaise,
            providerTaxPaise: row.providerTaxPaise,
            detailsText: `Provider transaction ${row.providerPaymentId} (${this.formatInr(row.capturedAmountPaise)}) has no matching internal payment record.`,
          })
        );
      }
    }

    const finalReportPayload = {
      ...initialReportRow,
      total_checked_count: totalChecked,
      matched_count: matchedCount,
      reconciled_count: reconciledCount,
      discrepancy_count: discrepancyCount,
      missing_provider_count: missingProviderCount,
      duplicate_provider_count: duplicateProviderCount,
      expected_gross_paise: expectedGrossPaise,
      provider_captured_paise: providerCapturedPaise,
      total_provider_fees_paise: totalProviderFeesPaise,
      total_provider_tax_paise: totalProviderTaxPaise,
      total_net_settlement_paise: totalNetSettlementPaise,
      run_status: discrepancyCount > 0 ? 'COMPLETED_WITH_EXCEPTIONS' : 'COMPLETED',
      summary_json: {
        exceptionIds: createdExceptions.map((e) => e.id),
      },
      completed_at: new Date().toISOString(),
    };

    const savedRes = await this.runSystemSecurityDefinerQuery<{ row: Record<string, unknown> }>(
      `SELECT public.app_gc12_admin_save_settlement_report($1::JSONB) AS row`,
      [JSON.stringify(finalReportPayload)]
    );

    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'PAYMENT_RECONCILIATION_BATCH',
        entityId: runId,
        actionType: 'RECONCILIATION_BATCH_EXECUTED',
        summaryText: `Reconciliation batch ${reportReference} (${providerName}, ${runMode}): checked=${totalChecked}, matched=${matchedCount}, discrepancies=${discrepancyCount}`,
        payload: {
          reportReference,
          providerName,
          runMode,
          totalChecked,
          matchedCount,
          reconciledCount,
          discrepancyCount,
          missingProviderCount,
          duplicateProviderCount,
          runStatus: finalReportPayload.run_status,
        },
      });
    });

    return {
      report: this.mapSettlementReport(savedRes.rows[0]?.row ?? finalReportPayload),
      exceptions: createdExceptions,
    };
  }

  private async persistPaymentReconciliationOutcome(params: {
    readonly farmerTenantId: string;
    readonly buyerTenantId: string;
    readonly paymentId: string;
    readonly orderId: string;
    readonly expectedPaise: number;
    readonly settledProviderPaise: number;
    readonly providerFeePaise: number;
    readonly providerTaxPaise: number;
    readonly netSettlementPaise: number;
    readonly settlementRef: string | null;
    readonly settledAtIso: string | null;
    readonly status: PaymentReconciliationStatus;
    readonly notes: string;
    readonly runId: string;
    readonly actorUserId: string;
    readonly actorDisplayName: string;
    readonly escalationStatus: 'NONE' | 'OPEN' | 'ESCALATED' | 'RESOLVED';
  }): Promise<void> {
    await this.db.withTenantTransaction(params.farmerTenantId, async (tx) => {
      const variance = params.settledProviderPaise - params.expectedPaise;
      await tx.query(
        `INSERT INTO public.marketplace_payment_reconciliation (
           id, payment_transaction_id, order_id, buyer_tenant_id, farmer_tenant_id,
           expected_amount_paise, settled_provider_amount_paise, variance_paise,
           provider_fee_paise, provider_tax_paise, net_settlement_paise,
           gateway_settlement_reference, provider_settlement_at,
           reconciliation_status, reconciliation_notes, reconciliation_run_id,
           escalation_status, reconciled_by_user_id, reconciled_by_display_name
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10, $11,
           $12, $13,
           $14, $15, $16,
           $17, $18, $19
         )
         ON CONFLICT (payment_transaction_id) DO UPDATE SET
           settled_provider_amount_paise = EXCLUDED.settled_provider_amount_paise,
           variance_paise = EXCLUDED.variance_paise,
           provider_fee_paise = EXCLUDED.provider_fee_paise,
           provider_tax_paise = EXCLUDED.provider_tax_paise,
           net_settlement_paise = EXCLUDED.net_settlement_paise,
           gateway_settlement_reference = COALESCE(EXCLUDED.gateway_settlement_reference, marketplace_payment_reconciliation.gateway_settlement_reference),
           provider_settlement_at = COALESCE(EXCLUDED.provider_settlement_at, marketplace_payment_reconciliation.provider_settlement_at),
           reconciliation_status = EXCLUDED.reconciliation_status,
           reconciliation_notes = EXCLUDED.reconciliation_notes,
           reconciliation_run_id = EXCLUDED.reconciliation_run_id,
           escalation_status = EXCLUDED.escalation_status,
           reconciled_by_user_id = EXCLUDED.reconciled_by_user_id,
           reconciled_by_display_name = EXCLUDED.reconciled_by_display_name,
           reconciled_at = clock_timestamp(),
           updated_at = clock_timestamp()`,
        [
          generateUuidV7(),
          params.paymentId,
          params.orderId,
          params.buyerTenantId,
          params.farmerTenantId,
          params.expectedPaise,
          params.settledProviderPaise,
          variance,
          params.providerFeePaise,
          params.providerTaxPaise,
          params.netSettlementPaise,
          params.settlementRef,
          params.settledAtIso,
          params.status,
          params.notes,
          params.runId,
          params.escalationStatus,
          params.actorUserId,
          params.actorDisplayName,
        ]
      );

      await tx.query(
        `UPDATE public.marketplace_payment_transactions
         SET reconciliation_status = $2,
             provider_fee_paise = GREATEST(provider_fee_paise, $3),
             provider_tax_paise = GREATEST(provider_tax_paise, $4),
             net_settlement_paise = $5,
             provider_settlement_ref = COALESCE($6, provider_settlement_ref),
             provider_settlement_at = COALESCE($7::TIMESTAMPTZ, provider_settlement_at),
             reconciled_at = CASE WHEN $2::VARCHAR = 'RECONCILED' THEN clock_timestamp() ELSE reconciled_at END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [
          params.paymentId,
          params.status,
          params.providerFeePaise,
          params.providerTaxPaise,
          params.netSettlementPaise,
          params.settlementRef,
          params.settledAtIso,
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: params.farmerTenantId,
        actorUserId: params.actorUserId,
        entityType: 'MARKETPLACE_PAYMENT_RECONCILIATION',
        entityId: params.paymentId,
        actionType: `RECONCILIATION_${params.status}`,
        summaryText: params.notes,
        payload: {
          runId: params.runId,
          expectedPaise: params.expectedPaise,
          settledProviderPaise: params.settledProviderPaise,
          variancePaise: variance,
          providerFeePaise: params.providerFeePaise,
          providerTaxPaise: params.providerTaxPaise,
          netSettlementPaise: params.netSettlementPaise,
          status: params.status,
        },
      });
    });
  }

  public async listReconciliationExceptions(
    actor: RequestActorContext,
    status?: string
  ): Promise<{ readonly items: readonly ReconciliationExceptionDto[]; readonly totalCount: number }> {
    await this.requireFinanceAdmin(actor);
    const res = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      return tx.query<{ rows: Record<string, unknown>[] }>(
        `SELECT public.app_gc12_admin_list_json('RECONCILIATION_EXCEPTIONS'::VARCHAR, $1::VARCHAR, 200) AS rows`,
        [status ?? 'ALL']
      );
    });
    const items = (res.rows[0]?.rows ?? []).map((r) => this.mapReconciliationException(r));
    return { items, totalCount: items.length };
  }

  public async listSettlementReports(
    actor: RequestActorContext
  ): Promise<{ readonly items: readonly ProviderSettlementReportDto[]; readonly totalCount: number }> {
    await this.requireFinanceAdmin(actor);
    const res = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      return tx.query<{ rows: Record<string, unknown>[] }>(
        `SELECT public.app_gc12_admin_list_json('SETTLEMENT_REPORTS'::VARCHAR, 'ALL'::VARCHAR, 100) AS rows`
      );
    });
    const items = (res.rows[0]?.rows ?? []).map((r) => this.mapSettlementReport(r));
    return { items, totalCount: items.length };
  }

  public async reviewReconciliationException(
    actor: RequestActorContext,
    exceptionId: string,
    dto: ReviewReconciliationExceptionRequestDto
  ): Promise<ReconciliationExceptionDto> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const id = this.assertUuid(exceptionId, 'exceptionId');
    const reviewNotes = (dto.reviewNotes ?? '').trim();
    if (reviewNotes.length < 3) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_REVIEW_NOTES_REQUIRED',
        title: 'Review Notes Required',
        farmerFriendlyDetail: 'Please provide clear reconciliation review or escalation notes.',
      });
    }
    const nextStatus =
      dto.action === 'RESOLVE'
        ? 'RESOLVED'
        : dto.action === 'ESCALATE'
          ? 'ESCALATED'
          : 'UNDER_REVIEW';

    const res = await this.runSystemSecurityDefinerQuery<{ row: Record<string, unknown> | null }>(
      `SELECT public.app_gc12_admin_update_reconciliation_exception(
         $1::UUID, $2::VARCHAR, $3::UUID, $4::VARCHAR, $5::TEXT
       ) AS row`,
      [id, nextStatus, actor.userId, adminInfo.displayName, reviewNotes]
    );
    const row = res.rows[0]?.row;
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_RECONCILIATION_EXCEPTION_NOT_FOUND',
        title: 'Exception Not Found',
        farmerFriendlyDetail: 'Reconciliation exception record was not found.',
      });
    }

    // Record audit event in admin tenant
    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'RECONCILIATION_EXCEPTION',
        entityId: id,
        actionType: `RECONCILIATION_EXCEPTION_${nextStatus}`,
        summaryText: `Admin ${adminInfo.displayName} marked exception ${row.exception_reference} as ${nextStatus}`,
        payload: { reviewStatus: nextStatus, reviewNotes },
      });
    });

    return this.mapReconciliationException(row);
  }

  // ==========================================================================
  // 6. CONSENT-GATED FARMER PAYOUT ACCOUNT VERIFICATION & KEY ROTATION
  // ==========================================================================
  public async requestPayoutAccountVerification(
    actor: RequestActorContext,
    payoutAccountId: string,
    dto: RequestPayoutAccountVerificationDto
  ): Promise<{
    readonly account: FarmerPayoutAccountDto;
    readonly verificationEvent: PayoutAccountVerificationEventDto;
  }> {
    const id = this.assertUuid(payoutAccountId, 'payoutAccountId');
    if (dto.consentGranted !== true) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_PAYOUT_VERIFICATION_CONSENT_REQUIRED',
        title: 'Farmer Consent Required',
        farmerFriendlyDetail:
          'Explicit farmer consent is required before initiating bank penny-drop or UPI account verification.',
      });
    }

    const notifications: PendingNotificationPayload[] = [];

    const result = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyActor(tx, actor);
      const acctRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts
         WHERE id = $1 AND tenant_id = $2
         FOR UPDATE`,
        [id, actor.tenantId]
      );
      const acct = acctRes.rows[0];
      if (!acct) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
          title: 'Payout Account Not Found',
          farmerFriendlyDetail: 'Farmer payout account was not found in your workspace.',
        });
      }

      if (acct.payout_method === 'BANK_ACCOUNT' && !IFSC_REGEX.test(String(acct.ifsc_code ?? ''))) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_IFSC_CODE',
          title: 'Invalid IFSC Code',
          farmerFriendlyDetail: 'Bank IFSC code is invalid and cannot be sent for penny-drop validation.',
        });
      }

      // Decrypt securely in-memory ONLY for provider validation call (never returned or logged!)
      const decrypted = decryptSensitivePayoutPayload(String(acct.encrypted_account_payload));
      if (
        acct.payout_method === 'UPI' &&
        !UPI_REGEX.test(String(decrypted.upiId ?? ''))
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_UPI_ID',
          title: 'Invalid UPI VPA',
          farmerFriendlyDetail: 'UPI VPA format is invalid.',
        });
      }

      const providerKey: SettlementPayoutProvider = dto.payoutProvider ?? 'RAZORPAYX';
      const adapter = this.payoutProviderRegistry.resolve(providerKey);
      const valResult = adapter.validatePayoutAccount({
        payoutAccountId: String(acct.id),
        farmerTenantId: String(acct.tenant_id),
        payoutMethod: String(acct.payout_method) as 'BANK_ACCOUNT' | 'UPI',
        accountHolderName: String(acct.account_holder_name),
        bankName: acct.bank_name ? String(acct.bank_name) : null,
        ifscCode: acct.ifsc_code ? String(acct.ifsc_code) : null,
        accountNumber: decrypted.accountNumber ?? null,
        upiId: decrypted.upiId ?? null,
        consentGranted: true,
        sandboxOutcome: dto.sandboxOutcome,
      });

      const prevStatus = String(acct.verification_status);
      const consentAt = new Date().toISOString();
      const updRes = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_farmer_payout_accounts
         SET verification_status = $2,
             consent_granted = TRUE,
             consent_granted_at = COALESCE(consent_granted_at, $3::TIMESTAMPTZ),
             bank_name = COALESCE($4, bank_name),
             provider_contact_id = $5,
             provider_fund_account_id = $6,
             provider_validation_id = $7,
             verified_beneficiary_name = COALESCE($8, verified_beneficiary_name),
             verification_failure_reason = $9,
             verified_at = CASE WHEN $2::VARCHAR = 'VERIFIED' THEN clock_timestamp() ELSE verified_at END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [
          acct.id,
          valResult.status,
          consentAt,
          valResult.bankNameResolved,
          valResult.providerContactId,
          valResult.providerFundAccountId,
          valResult.providerValidationId,
          valResult.beneficiaryNameReturned,
          valResult.failureReason,
        ]
      );
      const updatedAcct = updRes.rows[0];

      const evId = generateUuidV7();
      const evIns = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.marketplace_payout_account_verification_events (
           id, payout_account_id, tenant_id, provider_name, verification_method,
           provider_validation_id, consent_granted, consent_granted_at,
           from_status, to_status, beneficiary_name_returned, name_match_score,
           failure_reason, actor_role, actor_user_id, actor_display_name,
           sanitized_provider_response_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, TRUE, $7::TIMESTAMPTZ,
           $8, $9, $10, $11,
           $12, $13, $14, $15,
           $16::jsonb
         ) RETURNING *`,
        [
          evId,
          acct.id,
          acct.tenant_id,
          valResult.providerName,
          valResult.verificationMethod,
          valResult.providerValidationId,
          consentAt,
          prevStatus,
          valResult.status,
          valResult.beneficiaryNameReturned,
          valResult.nameMatchScore,
          valResult.failureReason,
          actorInfo.isFinanceAdmin ? 'ADMIN' : 'FARMER',
          actor.userId,
          actorInfo.displayName,
          JSON.stringify(sanitizeProviderMetadata(valResult.sanitizedResponse)),
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        entityType: 'FARMER_PAYOUT_ACCOUNT',
        entityId: String(acct.id),
        actionType: `PAYOUT_ACCOUNT_VERIFICATION_${valResult.status}`,
        summaryText: `Consent-gated ${valResult.verificationMethod} verification initiated (${valResult.status})`,
        payload: {
          providerName: valResult.providerName,
          verificationMethod: valResult.verificationMethod,
          providerValidationId: valResult.providerValidationId,
          status: valResult.status,
          consentGranted: true,
        },
      });

      if (valResult.status === 'VERIFIED' || valResult.status === 'FAILED') {
        notifications.push({
          recipientTenantId: actor.tenantId,
          recipientUserId: String(acct.farmer_user_id),
          recipientRole: 'FARMER',
          notificationType: 'BANK_VERIFICATION_COMPLETED',
          entityType: 'FARMER_PAYOUT_ACCOUNT',
          entityId: String(acct.id),
          titleKey: 'notif.bank_verification.title',
          bodyKey: 'notif.bank_verification.body',
          localizedTitle: {
            en:
              valResult.status === 'VERIFIED'
                ? 'Payout Account Verified'
                : 'Payout Account Verification Failed',
            hi:
              valResult.status === 'VERIFIED'
                ? 'भुगतान खाता सत्यापित हुआ'
                : 'भुगतान खाता सत्यापन विफल',
            mr:
              valResult.status === 'VERIFIED'
                ? 'पेमेंट खाते पडताळले गेले'
                : 'पेमेंट खाते पडताळणी अयशस्वी',
          },
          localizedBody: {
            en:
              valResult.status === 'VERIFIED'
                ? `Your payout account (${acct.masked_account_number ?? acct.masked_upi_id}) is verified and ready for settlements.`
                : `Verification failed for ${acct.masked_account_number ?? acct.masked_upi_id}: ${valResult.failureReason ?? 'Please review details.'}`,
            hi:
              valResult.status === 'VERIFIED'
                ? `आपका खाता (${acct.masked_account_number ?? acct.masked_upi_id}) सत्यापित हो गया है।`
                : `खाता सत्यापन विफल रहा (${acct.masked_account_number ?? acct.masked_upi_id})।`,
            mr:
              valResult.status === 'VERIFIED'
                ? `तुमचे खाते (${acct.masked_account_number ?? acct.masked_upi_id}) पडताळले गेले आहे.`
                : `खाते पडताळणी अयशस्वी (${acct.masked_account_number ?? acct.masked_upi_id}).`,
          },
          fallbackText: `Payout account verification ${valResult.status}`,
          dedupKey: `bank_verif_${acct.id}_${evId}`,
        });
      }

      return {
        account: this.mapPayoutAccount(updatedAcct),
        verificationEvent: this.mapVerificationEvent(evIns.rows[0]),
      };
    });

    await this.emitNotifications(notifications);
    return result;
  }

  public async rotatePayoutAccountEncryptionKey(
    actor: RequestActorContext,
    payoutAccountId: string
  ): Promise<{ readonly account: FarmerPayoutAccountDto; readonly newKeyId: string }> {
    const id = this.assertUuid(payoutAccountId, 'payoutAccountId');
    await this.requireFinanceAdmin(actor);
    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'PAYOUT_ACCOUNT', id);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
        title: 'Payout Account Not Found',
        farmerFriendlyDetail: 'Payout account was not found.',
      });
    }

    return this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const acct = res.rows[0];
      if (!acct) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PAYOUT_ACCOUNT_NOT_FOUND',
          title: 'Payout Account Not Found',
          farmerFriendlyDetail: 'Payout account was not found.',
        });
      }
      const rotated = reEncryptSensitivePayoutPayload(String(acct.encrypted_account_payload));
      const upd = await tx.query<Record<string, unknown>>(
        `UPDATE public.marketplace_farmer_payout_accounts
         SET encrypted_account_payload = $2,
             encryption_key_version = $3,
             encryption_key_id = $4,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1
         RETURNING *`,
        [id, rotated.ciphertext, rotated.keyVersion, rotated.keyId]
      );
      return {
        account: this.mapPayoutAccount(upd.rows[0]),
        newKeyId: rotated.keyId,
      };
    });
  }

  public async listPayoutAccountVerificationEvents(
    actor: RequestActorContext,
    payoutAccountId: string
  ): Promise<{ readonly items: readonly PayoutAccountVerificationEventDto[] }> {
    const id = this.assertUuid(payoutAccountId, 'payoutAccountId');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_payout_account_verification_events
         WHERE payout_account_id = $1
         ORDER BY created_at ASC`,
        [id]
      );
      return { items: res.rows.map((r) => this.mapVerificationEvent(r)) };
    });
  }

  // ==========================================================================
  // 7. FARMER SETTLEMENT PAYOUT EXECUTION (IMPS/NEFT/RTGS/UPI) + RETRY + WEBHOOK
  // ==========================================================================
  public async executeSettlementPayout(
    actor: RequestActorContext,
    settlementBatchId: string,
    dto: ExecuteSettlementPayoutRequestDto
  ): Promise<{
    readonly settlement: SettlementBatchDetailDto;
    readonly attempt: PayoutExecutionAttemptDto;
    readonly idempotentReplay: boolean;
  }> {
    const adminInfo = await this.requireFinanceAdmin(actor);
    const batchId = this.assertUuid(settlementBatchId, 'settlementBatchId');
    const allowedRails: readonly PayoutRailType[] = ['IMPS', 'NEFT', 'RTGS', 'UPI', 'MANUAL'];
    if (!allowedRails.includes(dto.payoutRail)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_PAYOUT_RAIL',
        title: 'Unsupported Payout Rail',
        farmerFriendlyDetail: 'Select a valid payout rail: IMPS, NEFT, RTGS, UPI, or MANUAL.',
      });
    }

    const resolved = await this.resolveEntityTenantsAsAdmin(actor.tenantId, 'SETTLEMENT', batchId);
    if (!resolved) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
        title: 'Settlement Batch Not Found',
        farmerFriendlyDetail: 'Settlement batch was not found.',
      });
    }

    const notifications: PendingNotificationPayload[] = [];
    const output = await this.db.withTenantTransaction(resolved.farmerTenantId, async (tx) => {
      // Lock settlement batch row FOR UPDATE to prevent concurrent duplicate payouts!
      const bRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_settlement_batches WHERE id = $1 FOR UPDATE`,
        [batchId]
      );
      const batch = bRes.rows[0];
      if (!batch) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SETTLEMENT_NOT_FOUND',
          title: 'Settlement Batch Not Found',
          farmerFriendlyDetail: 'Settlement batch not found.',
        });
      }

      const curStatus = String(batch.settlement_status);
      const requestedIdemKey = dto.idempotencyKey?.trim().slice(0, 120) || null;

      // Idempotency check by attempt key
      if (requestedIdemKey) {
        const existingAttempt = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.marketplace_payout_execution_attempts
           WHERE idempotency_key = $1
           LIMIT 1`,
          [requestedIdemKey]
        );
        if (existingAttempt.rows[0]) {
          const detail = await this.financialService.getSettlementDetail(actor, batchId);
          return {
            settlement: detail,
            attempt: this.mapPayoutAttempt(existingAttempt.rows[0]),
            idempotentReplay: true,
          };
        }
      }

      // Prevent duplicate concurrent payout if already in-flight or succeeded
      if (
        ['PAYOUT_INITIATED', 'PAYOUT_PENDING', 'PAYOUT_SUCCESS', 'RECONCILED', 'SETTLEMENT_COMPLETED'].includes(
          curStatus
        )
      ) {
        const latestAttempt = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.marketplace_payout_execution_attempts
           WHERE settlement_batch_id = $1
           ORDER BY attempt_number DESC
           LIMIT 1`,
          [batchId]
        );
        if (latestAttempt.rows[0]) {
          const detail = await this.financialService.getSettlementDetail(actor, batchId);
          return {
            settlement: detail,
            attempt: this.mapPayoutAttempt(latestAttempt.rows[0]),
            idempotentReplay: true,
          };
        }
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_PAYOUT_BLOCKED',
          title: 'Payout Already In Progress or Completed',
          farmerFriendlyDetail: `Settlement batch ${batch.batch_reference} is already in status ${curStatus}.`,
        });
      }

      const isRetry = ['PAYOUT_FAILED', 'SETTLEMENT_FAILED', 'PAYOUT_REVERSED'].includes(curStatus);
      if (curStatus !== 'APPROVED' && !isRetry) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_SETTLEMENT_APPROVAL_REQUIRED',
          title: 'Settlement Approval Required',
          farmerFriendlyDetail: `Settlement batch must be APPROVED before payout execution (current: ${curStatus}).`,
        });
      }

      // Strictly verify payout account is VERIFIED and ACTIVE
      const acctRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts
         WHERE id = $1 AND tenant_id = $2
         FOR UPDATE`,
        [batch.payout_account_id, resolved.farmerTenantId]
      );
      const acct = acctRes.rows[0];
      if (!acct || acct.verification_status !== 'VERIFIED' || acct.account_status !== 'ACTIVE') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_UNVERIFIED_PAYOUT_ACCOUNT',
          title: 'Verified Payout Account Required',
          farmerFriendlyDetail:
            'Farmer payout account must be VERIFIED and ACTIVE before executing bank/UPI payouts.',
        });
      }

      // RTGS minimum rule in India (₹2,00,000 = 20,000,000 paise)
      const payoutAmountPaise = this.toInt(batch.total_net_payout_paise);
      if (dto.payoutRail === 'RTGS' && payoutAmountPaise < 20_000_000) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_RTGS_MINIMUM_AMOUNT',
          title: 'RTGS Minimum ₹2,00,000 Required',
          farmerFriendlyDetail:
            'RTGS transfers require a minimum of ₹2,00,000. Please use IMPS or NEFT for smaller settlements.',
        });
      }
      if (dto.payoutRail === 'UPI' && acct.payout_method !== 'UPI') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PAYOUT_RAIL_ACCOUNT_MISMATCH',
          title: 'UPI Account Required',
          farmerFriendlyDetail: 'UPI payout rail requires a verified UPI payout account.',
        });
      }

      const cntRes = await tx.query<{ max_num: string | number | null }>(
        `SELECT MAX(attempt_number) AS max_num
         FROM public.marketplace_payout_execution_attempts
         WHERE settlement_batch_id = $1`,
        [batchId]
      );
      const nextAttemptNumber = this.toInt(cntRes.rows[0]?.max_num) + 1;
      const idemKey = requestedIdemKey || `pout:${batchId}:try${nextAttemptNumber}`;

      const decrypted = decryptSensitivePayoutPayload(String(acct.encrypted_account_payload));
      const providerKey: SettlementPayoutProvider = dto.payoutProvider ?? 'RAZORPAYX';
      const adapter = this.payoutProviderRegistry.resolve(providerKey);
      const execResult = adapter.initiatePayout({
        settlementBatchId: batchId,
        batchReference: String(batch.batch_reference),
        farmerTenantId: resolved.farmerTenantId,
        payoutAccountId: String(acct.id),
        payoutMethod: String(acct.payout_method) as 'BANK_ACCOUNT' | 'UPI',
        payoutRail: dto.payoutRail,
        accountHolderName: String(acct.account_holder_name),
        ifscCode: acct.ifsc_code ? String(acct.ifsc_code) : null,
        accountNumber: decrypted.accountNumber ?? null,
        upiId: decrypted.upiId ?? null,
        providerFundAccountId: acct.provider_fund_account_id
          ? String(acct.provider_fund_account_id)
          : null,
        amountPaise: payoutAmountPaise,
        currencyCode: 'INR',
        idempotencyKey: idemKey,
        narration: `KrishiSetu Settlement ${batch.batch_reference}`,
      });

      const attemptId = generateUuidV7();
      const attemptIns = await tx.query<Record<string, unknown>>(
        `INSERT INTO public.marketplace_payout_execution_attempts (
           id, settlement_batch_id, farmer_tenant_id, payout_account_id,
           attempt_number, idempotency_key, payout_provider, payout_rail,
           amount_paise, bank_charges_paise, currency_code,
           provider_payout_id, bank_utr_reference, attempt_status,
           initiated_by_user_id, initiated_by_display_name, sanitized_provider_payload_json
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8,
           $9, $10, 'INR',
           $11, $12, $13,
           $14, $15, $16::jsonb
         ) RETURNING *`,
        [
          attemptId,
          batchId,
          resolved.farmerTenantId,
          acct.id,
          nextAttemptNumber,
          idemKey,
          execResult.providerName,
          execResult.payoutRail,
          payoutAmountPaise,
          execResult.estimatedBankChargesPaise,
          execResult.providerPayoutId,
          execResult.bankUtrReference,
          execResult.initialStatus,
          actor.userId,
          adminInfo.displayName,
          JSON.stringify(execResult.sanitizedPayload),
        ]
      );

      // Update batch to PAYOUT_INITIATED (NEVER mark PAYOUT_SUCCESS/SETTLEMENT_COMPLETED until webhook confirms!)
      await tx.query(
        `UPDATE public.marketplace_settlement_batches
         SET settlement_status = $2,
             payout_provider = $3,
             payout_rail = $4,
             provider_payout_id = $5,
             bank_charges_paise = $6,
             processed_by_user_id = $7,
             processed_at = clock_timestamp(),
             retry_count = CASE WHEN $8::BOOLEAN THEN retry_count + 1 ELSE retry_count END,
             failure_reason = NULL,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [
          batchId,
          execResult.initialStatus,
          execResult.providerName,
          execResult.payoutRail,
          execResult.providerPayoutId,
          execResult.estimatedBankChargesPaise,
          actor.userId,
          isRetry,
        ]
      );

      await tx.query(
        `UPDATE public.marketplace_settlement_items
         SET item_status = 'PROCESSING', updated_at = clock_timestamp()
         WHERE settlement_batch_id = $1`,
        [batchId]
      );

      await tx.query(
        `INSERT INTO public.marketplace_settlement_events (
           id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
           event_type, actor_role, actor_user_id, actor_display_name, reason_text, metadata_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, 'ADMIN', $7, $8, $9, $10::jsonb
         )`,
        [
          generateUuidV7(),
          batchId,
          resolved.farmerTenantId,
          curStatus,
          execResult.initialStatus,
          isRetry ? 'PAYOUT_RETRIED' : 'PAYOUT_INITIATED',
          actor.userId,
          adminInfo.displayName,
          dto.notes ?? `Initiated ${execResult.payoutRail} payout via ${execResult.providerName}`,
          JSON.stringify({
            providerPayoutId: execResult.providerPayoutId,
            payoutRail: execResult.payoutRail,
            attemptNumber: nextAttemptNumber,
            estimatedBankChargesPaise: execResult.estimatedBankChargesPaise,
          }),
        ]
      );

      await this.recordAuditEvent(tx, {
        tenantId: resolved.farmerTenantId,
        actorUserId: actor.userId,
        entityType: 'FARMER_SETTLEMENT_PAYOUT',
        entityId: batchId,
        actionType: isRetry ? 'SETTLEMENT_PAYOUT_RETRIED' : 'SETTLEMENT_PAYOUT_INITIATED',
        summaryText: `Admin initiated ${execResult.payoutRail} payout ${execResult.providerPayoutId} (${this.formatInr(payoutAmountPaise)}) for ${batch.batch_reference}`,
        payload: {
          providerName: execResult.providerName,
          payoutRail: execResult.payoutRail,
          providerPayoutId: execResult.providerPayoutId,
          attemptNumber: nextAttemptNumber,
          amountPaise: payoutAmountPaise,
          estimatedBankChargesPaise: execResult.estimatedBankChargesPaise,
        },
      });

      notifications.push({
        recipientTenantId: resolved.farmerTenantId,
        recipientUserId: String(acct.farmer_user_id),
        recipientRole: 'FARMER',
        notificationType: 'PAYOUT_INITIATED',
        entityType: 'FARMER_SETTLEMENT',
        entityId: batchId,
        titleKey: 'notif.payout_initiated.title',
        bodyKey: 'notif.payout_initiated.body',
        localizedTitle: {
          en: `Settlement Payout Initiated (${batch.batch_reference})`,
          hi: `सेटलमेंट भुगतान शुरू हुआ (${batch.batch_reference})`,
          mr: `सेटलमेंट पेमेंट सुरू झाले (${batch.batch_reference})`,
        },
        localizedBody: {
          en: `Your settlement of ${this.formatInr(payoutAmountPaise)} has been initiated via ${execResult.payoutRail}. Confirmation will follow once bank execution completes.`,
          hi: `आपका ${this.formatInr(payoutAmountPaise)} का निपटान ${execResult.payoutRail} द्वारा शुरू किया गया है।`,
          mr: `तुमचे ${this.formatInr(payoutAmountPaise)} चे सेटलमेंट ${execResult.payoutRail} द्वारे सुरू झाले आहे.`,
        },
        fallbackText: `Settlement payout ${batch.batch_reference} initiated`,
        dedupKey: `payout_init_${batchId}_${nextAttemptNumber}`,
      });

      const detail = await this.financialService.getSettlementDetail(actor, batchId);
      return {
        settlement: detail,
        attempt: this.mapPayoutAttempt(attemptIns.rows[0]),
        idempotentReplay: false,
      };
    });

    await this.emitNotifications(notifications);
    return output;
  }

  public async processPayoutWebhook(params: {
    readonly provider: string;
    readonly rawBody: Buffer;
    readonly parsedBody: Record<string, unknown>;
    readonly signatureHeader: string | undefined;
    readonly providerEventIdHeader?: string | undefined;
    readonly sourceIp?: string;
  }): Promise<WebhookProcessingResponseDto> {
    const providerName = (params.provider || 'RAZORPAYX').trim().toUpperCase();
    this.enforceWebhookRateLimit(`payout:${providerName}:${params.sourceIp ?? 'default'}`);

    const rawSha256 = createHash('sha256').update(params.rawBody).digest('hex');
    const body = params.parsedBody ?? {};
    const eventType = String(body.event ?? body.event_type ?? 'unknown').trim();
    const providerEventId =
      (params.providerEventIdHeader ?? '').trim() ||
      String(body.id ?? body.event_id ?? '').trim() ||
      `pevt_hash_${rawSha256.slice(0, 24)}`;
    const createdAtEpochSec =
      typeof body.created_at === 'number'
        ? body.created_at
        : typeof body.created_at === 'string' && /^\d+$/.test(body.created_at)
          ? Number(body.created_at)
          : null;
    const providerEventTimestampIso =
      createdAtEpochSec !== null ? new Date(createdAtEpochSec * 1000).toISOString() : null;

    // 1. Constant-time HMAC-SHA256 verification against SEPARATE PAYOUT_WEBHOOK_SECRET!
    const secret = getPayoutWebhookSecret(process.env);
    const sigCheck = verifyHmacSha256Signature(params.rawBody, params.signatureHeader, secret);
    const sanitizedBody = sanitizeProviderMetadata(body);

    if (!sigCheck.verified) {
      const eventUuid = generateUuidV7();
      await this.runSystemSecurityDefinerQuery(
        `SELECT * FROM public.app_gc12_record_webhook_event(
           $1::UUID, $2::VARCHAR, 'PAYOUT'::VARCHAR, $3::VARCHAR, $4::VARCHAR,
           FALSE, $5::BOOLEAN, $6::VARCHAR, $7::TIMESTAMPTZ,
           'REJECTED_SIGNATURE'::VARCHAR, 401, 'ERR_INVALID_PAYOUT_WEBHOOK_SIGNATURE'::VARCHAR, $8::TEXT, $9::JSONB
         )`,
        [
          eventUuid,
          providerName,
          `invalid_payout_sig:${providerEventId}:${eventUuid.slice(-8)}`,
          eventType,
          sigCheck.signatureHeaderPresent,
          rawSha256,
          providerEventTimestampIso,
          sigCheck.reason ?? 'Invalid payout webhook signature',
          JSON.stringify(sanitizedBody),
        ]
      );
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_INVALID_PAYOUT_WEBHOOK_SIGNATURE',
        title: 'Invalid Payout Webhook Signature',
        farmerFriendlyDetail: sigCheck.reason ?? 'Payout webhook HMAC-SHA256 verification failed.',
      });
    }

    // 2. Atomic deduplication
    const newEventId = generateUuidV7();
    const dedupRes = await this.runSystemSecurityDefinerQuery<{
      inserted: boolean;
      event_id: string;
      existing_status: string;
    }>(
      `SELECT inserted, event_id, existing_status
       FROM public.app_gc12_record_webhook_event(
         $1::UUID, $2::VARCHAR, 'PAYOUT'::VARCHAR, $3::VARCHAR, $4::VARCHAR,
         TRUE, TRUE, $5::VARCHAR, $6::TIMESTAMPTZ,
         'RECEIVED'::VARCHAR, 200, NULL::VARCHAR, NULL::TEXT, $7::JSONB
       )`,
      [
        newEventId,
        providerName,
        providerEventId,
        eventType,
        rawSha256,
        providerEventTimestampIso,
        JSON.stringify(sanitizedBody),
      ]
    );
    const dedup = dedupRes.rows[0];
    if (!dedup?.inserted) {
      return {
        accepted: true,
        duplicateIgnored: true,
        webhookEventId: dedup?.event_id ?? newEventId,
        providerName,
        eventType,
        processingStatus: 'DUPLICATE_IGNORED',
        detail: `Duplicate payout webhook ${providerEventId} safely ignored.`,
      };
    }

    const payloadObj = (body.payload ?? {}) as Record<string, unknown>;

    // Route Fund Account Validation (penny-drop / VPA) webhooks
    if (eventType.startsWith('fund_account.validation.')) {
      const valEntity =
        ((payloadObj['fund_account.validation'] as Record<string, unknown> | undefined)?.entity as
          | Record<string, unknown>
          | undefined) ??
        (body.validation as Record<string, unknown> | undefined) ??
        {};
      return this.handleFundAccountValidationWebhook({
        webhookEventId: newEventId,
        providerName,
        providerEventId,
        eventType,
        valEntity,
        sanitizedBody,
      });
    }

    // Route Payout Execution Webhooks (payout.processed, payout.failed, payout.reversed)
    const payoutEntity =
      ((payloadObj.payout as Record<string, unknown> | undefined)?.entity as
        | Record<string, unknown>
        | undefined) ??
      (body.payout as Record<string, unknown> | undefined) ??
      {};
    const providerPayoutId =
      typeof payoutEntity.id === 'string' ? payoutEntity.id.trim() : null;
    const referenceId =
      typeof payoutEntity.reference_id === 'string' ? payoutEntity.reference_id.trim() : null;
    const utr = typeof payoutEntity.utr === 'string' ? payoutEntity.utr.trim() : null;
    const bankChargesPaise = Math.max(
      0,
      this.toInt(payoutEntity.fees) + this.toInt(payoutEntity.tax)
    );

    const lookupRes = await this.runSystemSecurityDefinerQuery<{
      settlement_batch_id: string;
      farmer_tenant_id: string;
      settlement_status: string;
      total_net_payout_paise: string | number;
    }>(
      `SELECT * FROM public.app_gc12_lookup_payout_for_webhook($1::VARCHAR, $2::VARCHAR, $3::VARCHAR)`,
      [providerPayoutId, utr, referenceId]
    );
    const matched = lookupRes.rows[0];
    if (!matched) {
      await this.runSystemSecurityDefinerQuery(
        `SELECT public.app_gc12_update_webhook_event_result(
           $1::UUID, 'REJECTED_VALIDATION'::VARCHAR, 404, 'ERR_SETTLEMENT_NOT_FOUND'::VARCHAR,
           'No matching settlement batch found for payout webhook.'::TEXT,
           NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID
         )`,
        [newEventId]
      );
      return {
        accepted: false,
        duplicateIgnored: false,
        webhookEventId: newEventId,
        providerName,
        eventType,
        processingStatus: 'REJECTED_VALIDATION',
        detail: 'No matching settlement batch found for payout webhook.',
      };
    }

    const notifications: PendingNotificationPayload[] = [];
    const outcome = await this.db.withTenantTransaction(matched.farmer_tenant_id, async (tx) => {
      const bRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_settlement_batches WHERE id = $1 FOR UPDATE`,
        [matched.settlement_batch_id]
      );
      const batch = bRes.rows[0];
      if (!batch) {
        return { status: 'REJECTED_VALIDATION' as const, detail: 'Batch missing.' };
      }
      const curStatus = String(batch.settlement_status);
      const expectedPaise = this.toInt(batch.total_net_payout_paise);

      // Lookup farmer user for notification
      const acctRes = await tx.query<{ farmer_user_id: string }>(
        `SELECT farmer_user_id FROM public.marketplace_farmer_payout_accounts WHERE id = $1 LIMIT 1`,
        [batch.payout_account_id]
      );
      const farmerUserId = acctRes.rows[0]?.farmer_user_id ?? '';

      if (eventType === 'payout.processed') {
        if (['PAYOUT_SUCCESS', 'RECONCILED', 'SETTLEMENT_COMPLETED'].includes(curStatus)) {
          return {
            status: 'DUPLICATE_IGNORED' as const,
            detail: `Settlement ${batch.batch_reference} already completed (${curStatus}).`,
          };
        }

        const webhookAmount = this.toInt(payoutEntity.amount);
        if (webhookAmount > 0 && webhookAmount !== expectedPaise) {
          await tx.query(
            `UPDATE public.marketplace_settlement_batches
             SET settlement_status = 'PAYOUT_REQUIRES_REVIEW',
                 failure_reason = $2,
                 updated_at = clock_timestamp(),
                 version = version + 1
             WHERE id = $1`,
            [
              batch.id,
              `Payout amount mismatch: expected ${expectedPaise} paise, provider reported ${webhookAmount} paise.`,
            ]
          );
          await this.createReconciliationExceptionRecord({
            settlementBatchId: String(batch.id),
            farmerTenantId: matched.farmer_tenant_id,
            providerName,
            providerReference: providerPayoutId ?? utr,
            exceptionType: 'PAYOUT_DISCREPANCY',
            severity: 'CRITICAL',
            expectedAmountPaise: expectedPaise,
            providerAmountPaise: webhookAmount,
            detailsText: `Payout webhook amount mismatch for ${batch.batch_reference}.`,
          });
          return {
            status: 'REJECTED_VALIDATION' as const,
            detail: `Payout amount mismatch on webhook; flagged PAYOUT_REQUIRES_REVIEW.`,
          };
        }

        const resolvedUtr = utr || `UTR${providerEventId.replace(/[^A-Z0-9]/gi, '').slice(-12).toUpperCase()}`;
        const finalCharges = bankChargesPaise > 0 ? bankChargesPaise : this.toInt(batch.bank_charges_paise);

        await tx.query(
          `UPDATE public.marketplace_settlement_batches
           SET settlement_status = 'PAYOUT_SUCCESS',
               payout_reference = COALESCE(payout_reference, $2),
               bank_utr_reference = $2,
               bank_charges_paise = $3,
               completed_at = clock_timestamp(),
               reconciled_at = clock_timestamp(),
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [batch.id, resolvedUtr, finalCharges]
        );

        await tx.query(
          `UPDATE public.marketplace_payout_execution_attempts
           SET attempt_status = 'PAYOUT_SUCCESS',
               bank_utr_reference = $2,
               bank_charges_paise = $3,
               confirmed_at = clock_timestamp(),
               updated_at = clock_timestamp()
           WHERE settlement_batch_id = $1
             AND (provider_payout_id = $4 OR attempt_status IN ('PAYOUT_INITIATED', 'PAYOUT_PENDING'))`,
          [batch.id, resolvedUtr, finalCharges, providerPayoutId]
        );

        // Record bank charges separately in provider fee ledger
        if (finalCharges > 0) {
          const feeId = generateUuidV7();
          await tx.query(
            `INSERT INTO public.marketplace_provider_fee_records (
               id, public_display_id, fee_category, provider_name,
               settlement_batch_id, farmer_tenant_id,
               gross_amount_paise, provider_fee_paise, provider_tax_paise,
               net_amount_paise, currency_code, provider_reference
             ) VALUES (
               $1, $2, 'PAYOUT_BANK_CHARGE', $3,
               $4, $5,
               $6, $7, 0,
               $6, 'INR', $8
             )`,
            [
              feeId,
              buildPublicDisplayId('KRS', 'IN', 'PFE', feeId),
              providerName,
              batch.id,
              matched.farmer_tenant_id,
              expectedPaise,
              finalCharges,
              resolvedUtr,
            ]
          );
        }

        // Settle allocated items & update farmer payables + order settled_amount_paise
        const itemsRes = await tx.query<{
          id: string;
          farmer_payable_id: string;
          order_id: string;
          allocated_payout_paise: string | number;
        }>(
          `SELECT id, farmer_payable_id, order_id, allocated_payout_paise
           FROM public.marketplace_settlement_items
           WHERE settlement_batch_id = $1`,
          [batch.id]
        );
        for (const item of itemsRes.rows) {
          const alloc = this.toInt(item.allocated_payout_paise);
          await tx.query(
            `UPDATE public.marketplace_settlement_items
             SET item_status = 'COMPLETED', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.id]
          );
          const pRes = await tx.query<Record<string, unknown>>(
            `SELECT * FROM public.marketplace_farmer_payables WHERE id = $1 FOR UPDATE`,
            [item.farmer_payable_id]
          );
          const payable = pRes.rows[0];
          if (payable) {
            const newSettled = Math.min(
              this.toInt(payable.net_payable_paise),
              this.toInt(payable.settled_amount_paise) + alloc
            );
            const newRemaining = Math.max(0, this.toInt(payable.net_payable_paise) - newSettled);
            const nextPayableStatus =
              newRemaining === 0 ? 'SETTLEMENT_COMPLETED' : 'PARTIALLY_SETTLED';
            const nextOrderFinancialStatus =
              newRemaining === 0 ? 'SETTLEMENT_COMPLETED' : 'PAYOUT_SUCCESS';
            const fullySettledAtIso = newRemaining === 0 ? new Date().toISOString() : null;
            await tx.query(
              `UPDATE public.marketplace_farmer_payables
               SET settled_amount_paise = $2,
                   remaining_payable_paise = $3,
                   payable_status = $4,
                   fully_settled_at = COALESCE($5::TIMESTAMPTZ, fully_settled_at),
                   updated_at = clock_timestamp(),
                   version = version + 1
               WHERE id = $1`,
              [payable.id, newSettled, newRemaining, nextPayableStatus, fullySettledAtIso]
            );
            await tx.query(
              `UPDATE public.marketplace_orders
               SET settled_amount_paise = $2,
                   financial_status = $3,
                   updated_at = clock_timestamp()
               WHERE id = $1`,
              [item.order_id, newSettled, nextOrderFinancialStatus]
            );
          }
        }

        await tx.query(
          `INSERT INTO public.marketplace_settlement_events (
             id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
             event_type, actor_role, actor_user_id, actor_display_name, reason_text, metadata_json
           ) VALUES (
             $1, $2, $3, $4, 'PAYOUT_SUCCESS',
             'PAYOUT_CONFIRMED_WEBHOOK', 'PROVIDER', NULL, $5, $6, $7::jsonb
           )`,
          [
            generateUuidV7(),
            batch.id,
            matched.farmer_tenant_id,
            curStatus,
            `${providerName} Webhook`,
            `Bank transfer confirmed with UTR ${resolvedUtr}`,
            JSON.stringify({ providerPayoutId, bankUtrReference: resolvedUtr, bankChargesPaise: finalCharges }),
          ]
        );

        notifications.push({
          recipientTenantId: matched.farmer_tenant_id,
          recipientUserId: farmerUserId,
          recipientRole: 'FARMER',
          notificationType: 'PAYOUT_SUCCESSFUL',
          entityType: 'FARMER_SETTLEMENT',
          entityId: String(batch.id),
          titleKey: 'notif.payout_success.title',
          bodyKey: 'notif.payout_success.body',
          localizedTitle: {
            en: `Settlement Credited (${batch.batch_reference})`,
            hi: `सेटलमेंट राशि जमा हुई (${batch.batch_reference})`,
            mr: `सेटलमेंट रक्कम जमा झाली (${batch.batch_reference})`,
          },
          localizedBody: {
            en: `Your settlement of ${this.formatInr(expectedPaise)} has been credited (UTR: ${resolvedUtr}).`,
            hi: `आपकी ${this.formatInr(expectedPaise)} की सेटलमेंट राशि जमा हो गई है (UTR: ${resolvedUtr})।`,
            mr: `तुमची ${this.formatInr(expectedPaise)} ची सेटलमेंट रक्कम जमा झाली आहे (UTR: ${resolvedUtr}).`,
          },
          fallbackText: `Settlement ${batch.batch_reference} credited (UTR ${resolvedUtr})`,
          dedupKey: `wh_pout_ok_${batch.id}`,
        });

        return {
          status: 'PROCESSED' as const,
          detail: `Settlement ${batch.batch_reference} marked PAYOUT_SUCCESS (UTR: ${resolvedUtr}).`,
        };
      }

      if (eventType === 'payout.failed' || eventType === 'payout.reversed') {
        const isReversal = eventType === 'payout.reversed';
        if (
          !isReversal &&
          ['PAYOUT_SUCCESS', 'RECONCILED', 'SETTLEMENT_COMPLETED'].includes(curStatus)
        ) {
          return {
            status: 'DUPLICATE_IGNORED' as const,
            detail: `Late payout.failed ignored because settlement ${batch.batch_reference} is already ${curStatus}.`,
          };
        }

        const nextStatus = isReversal ? 'PAYOUT_REVERSED' : 'PAYOUT_FAILED';
        const failReason = String(
          payoutEntity.failure_reason ??
            payoutEntity.status_details ??
            `Provider reported ${eventType}`
        ).slice(0, 300);

        await tx.query(
          `UPDATE public.marketplace_settlement_batches
           SET settlement_status = $2,
               failure_reason = $3,
               updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1`,
          [batch.id, nextStatus, failReason]
        );
        await tx.query(
          `UPDATE public.marketplace_payout_execution_attempts
           SET attempt_status = $2,
               failure_reason = $3,
               updated_at = clock_timestamp()
           WHERE settlement_batch_id = $1
             AND (provider_payout_id = $4 OR attempt_status IN ('PAYOUT_INITIATED', 'PAYOUT_PENDING', 'PAYOUT_SUCCESS'))`,
          [batch.id, nextStatus, failReason, providerPayoutId]
        );
        await tx.query(
          `UPDATE public.marketplace_settlement_items
           SET item_status = 'FAILED', updated_at = clock_timestamp()
           WHERE settlement_batch_id = $1`,
          [batch.id]
        );

        if (isReversal) {
          await this.createReconciliationExceptionRecord({
            settlementBatchId: String(batch.id),
            farmerTenantId: matched.farmer_tenant_id,
            providerName,
            providerReference: providerPayoutId ?? utr,
            exceptionType: 'PAYOUT_DISCREPANCY',
            severity: 'CRITICAL',
            expectedAmountPaise: expectedPaise,
            providerAmountPaise: 0,
            detailsText: `Payout reversed by bank for ${batch.batch_reference}: ${failReason}`,
          });
        }

        await tx.query(
          `INSERT INTO public.marketplace_settlement_events (
             id, settlement_batch_id, farmer_tenant_id, from_status, to_status,
             event_type, actor_role, actor_user_id, actor_display_name, reason_text, metadata_json
           ) VALUES (
             $1, $2, $3, $4, $5,
             $6, 'PROVIDER', NULL, $7, $8, $9::jsonb
           )`,
          [
            generateUuidV7(),
            batch.id,
            matched.farmer_tenant_id,
            curStatus,
            nextStatus,
            isReversal ? 'PAYOUT_REVERSED_WEBHOOK' : 'PAYOUT_FAILED_WEBHOOK',
            `${providerName} Webhook`,
            failReason,
            JSON.stringify({ providerPayoutId }),
          ]
        );

        notifications.push({
          recipientTenantId: matched.farmer_tenant_id,
          recipientUserId: farmerUserId,
          recipientRole: 'FARMER',
          notificationType: 'PAYOUT_FAILED',
          entityType: 'FARMER_SETTLEMENT',
          entityId: String(batch.id),
          titleKey: 'notif.payout_failed.title',
          bodyKey: 'notif.payout_failed.body',
          localizedTitle: {
            en: `Settlement Payout Failed (${batch.batch_reference})`,
            hi: `सेटलमेंट भुगतान विफल (${batch.batch_reference})`,
            mr: `सेटलमेंट पेमेंट अयशस्वी (${batch.batch_reference})`,
          },
          localizedBody: {
            en: `Payout for ${batch.batch_reference} could not be completed (${failReason}). Finance admin will review and retry.`,
            hi: `${batch.batch_reference} का भुगतान विफल हुआ (${failReason})। वित्त टीम पुनः प्रयास करेगी।`,
            mr: `${batch.batch_reference} चे पेमेंट अयशस्वी झाले (${failReason}). वित्त टीम पुन्हा प्रयत्न करेल.`,
          },
          fallbackText: `Settlement payout ${batch.batch_reference} failed`,
          dedupKey: `wh_pout_fail_${batch.id}_${providerEventId}`,
        });

        return {
          status: 'PROCESSED' as const,
          detail: `Settlement ${batch.batch_reference} updated to ${nextStatus} via signed webhook.`,
        };
      }

      return {
        status: 'PROCESSED' as const,
        detail: `Recorded ${eventType} payout webhook.`,
      };
    });

    await this.runSystemSecurityDefinerQuery(
      `SELECT public.app_gc12_update_webhook_event_result(
         $1::UUID, $2::VARCHAR, 200, NULL::VARCHAR, $3::TEXT,
         $4::UUID, NULL::UUID, NULL::UUID, NULL::UUID, $5::UUID, NULL::UUID
       )`,
      [
        newEventId,
        outcome.status,
        outcome.detail,
        matched.farmer_tenant_id,
        matched.settlement_batch_id,
      ]
    );

    await this.emitNotifications(notifications);

    return {
      accepted: outcome.status !== 'REJECTED_VALIDATION',
      duplicateIgnored: outcome.status === 'DUPLICATE_IGNORED',
      webhookEventId: newEventId,
      providerName,
      eventType,
      processingStatus: outcome.status,
      linkedSettlementBatchId: matched.settlement_batch_id,
      detail: outcome.detail,
    };
  }

  private async handleFundAccountValidationWebhook(params: {
    readonly webhookEventId: string;
    readonly providerName: string;
    readonly providerEventId: string;
    readonly eventType: string;
    readonly valEntity: Record<string, unknown>;
    readonly sanitizedBody: Record<string, unknown>;
  }): Promise<WebhookProcessingResponseDto> {
    const validationId =
      typeof params.valEntity.id === 'string' ? params.valEntity.id.trim() : null;
    const fundAccountId =
      typeof params.valEntity.fund_account_id === 'string'
        ? params.valEntity.fund_account_id.trim()
        : null;

    const lookupRes = await this.runSystemSecurityDefinerQuery<{
      payout_account_id: string;
      tenant_id: string;
      verification_status: string;
    }>(
      `SELECT * FROM public.app_gc12_lookup_payout_account_for_webhook($1::VARCHAR, $2::VARCHAR)`,
      [validationId, fundAccountId]
    );
    const matched = lookupRes.rows[0];
    if (!matched) {
      await this.runSystemSecurityDefinerQuery(
        `SELECT public.app_gc12_update_webhook_event_result(
           $1::UUID, 'REJECTED_VALIDATION'::VARCHAR, 404, 'ERR_PAYOUT_ACCOUNT_NOT_FOUND'::VARCHAR,
           'No payout account matched validation webhook.'::TEXT,
           NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID
         )`,
        [params.webhookEventId]
      );
      return {
        accepted: false,
        duplicateIgnored: false,
        webhookEventId: params.webhookEventId,
        providerName: params.providerName,
        eventType: params.eventType,
        processingStatus: 'REJECTED_VALIDATION',
        detail: 'No matching payout account found for validation webhook.',
      };
    }

    const notifications: PendingNotificationPayload[] = [];
    const resultsObj = (params.valEntity.results ?? {}) as Record<string, unknown>;
    const accountActive =
      params.eventType === 'fund_account.validation.completed' &&
      String(resultsObj.account_status ?? 'active').toLowerCase() === 'active';
    const registeredName =
      typeof resultsObj.registered_name === 'string'
        ? resultsObj.registered_name.trim()
        : null;
    const statusDetails =
      params.valEntity.status_details && typeof params.valEntity.status_details === 'object'
        ? (params.valEntity.status_details as Record<string, unknown>)
        : null;
    const failReason = accountActive
      ? null
      : String(
          params.valEntity.failure_reason ??
            statusDetails?.description ??
            statusDetails?.reason ??
            'Bank validation did not confirm an active account.'
        );

    await this.db.withTenantTransaction(matched.tenant_id, async (tx) => {
      const acctRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.marketplace_farmer_payout_accounts WHERE id = $1 FOR UPDATE`,
        [matched.payout_account_id]
      );
      const acct = acctRes.rows[0];
      if (!acct) return;
      const nextStatus = accountActive ? 'VERIFIED' : 'FAILED';
      await tx.query(
        `UPDATE public.marketplace_farmer_payout_accounts
         SET verification_status = $2,
             verified_beneficiary_name = COALESCE($3, verified_beneficiary_name),
             verification_failure_reason = $4,
             verified_at = CASE WHEN $2::VARCHAR = 'VERIFIED' THEN clock_timestamp() ELSE verified_at END,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE id = $1`,
        [acct.id, nextStatus, registeredName, failReason]
      );

      await tx.query(
        `INSERT INTO public.marketplace_payout_account_verification_events (
           id, payout_account_id, tenant_id, provider_name, verification_method,
           provider_validation_id, consent_granted, consent_granted_at,
           from_status, to_status, beneficiary_name_returned, name_match_score,
           failure_reason, actor_role, actor_user_id, actor_display_name,
           sanitized_provider_response_json
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10, $11, $12,
           $13, 'PROVIDER', NULL, $14,
           $15::jsonb
         )`,
        [
          generateUuidV7(),
          acct.id,
          acct.tenant_id,
          params.providerName,
          acct.payout_method === 'UPI' ? 'UPI_VPA_VALIDATION' : 'PENNY_DROP',
          validationId,
          Boolean(acct.consent_granted),
          acct.consent_granted_at,
          String(acct.verification_status),
          nextStatus,
          registeredName,
          accountActive ? 98 : 0,
          failReason,
          `${params.providerName} Webhook`,
          JSON.stringify(params.sanitizedBody),
        ]
      );

      notifications.push({
        recipientTenantId: matched.tenant_id,
        recipientUserId: String(acct.farmer_user_id),
        recipientRole: 'FARMER',
        notificationType: 'BANK_VERIFICATION_COMPLETED',
        entityType: 'FARMER_PAYOUT_ACCOUNT',
        entityId: String(acct.id),
        titleKey: 'notif.bank_verification.title',
        bodyKey: 'notif.bank_verification.body',
        localizedTitle: {
          en: accountActive ? 'Bank Account Verified' : 'Bank Account Verification Failed',
          hi: accountActive ? 'बैंक खाता सत्यापित हुआ' : 'बैंक खाता सत्यापन विफल',
          mr: accountActive ? 'बँक खाते पडताळले गेले' : 'बँक खाते पडताळणी अयशस्वी',
        },
        localizedBody: {
          en: accountActive
            ? `Your payout account (${acct.masked_account_number ?? acct.masked_upi_id}) has been verified.`
            : `Verification failed for ${acct.masked_account_number ?? acct.masked_upi_id}: ${failReason}`,
          hi: accountActive
            ? `आपका भुगतान खाता (${acct.masked_account_number ?? acct.masked_upi_id}) सत्यापित हो गया है।`
            : `खाता सत्यापन विफल रहा (${acct.masked_account_number ?? acct.masked_upi_id})।`,
          mr: accountActive
            ? `तुमचे पेमेंट खाते (${acct.masked_account_number ?? acct.masked_upi_id}) पडताळले गेले आहे.`
            : `खाते पडताळणी अयशस्वी (${acct.masked_account_number ?? acct.masked_upi_id}).`,
        },
        fallbackText: `Bank verification ${nextStatus}`,
        dedupKey: `wh_fav_${acct.id}_${params.providerEventId}`,
      });
    });

    await this.runSystemSecurityDefinerQuery(
      `SELECT public.app_gc12_update_webhook_event_result(
         $1::UUID, 'PROCESSED'::VARCHAR, 200, NULL::VARCHAR, $2::TEXT,
         $3::UUID, NULL::UUID, NULL::UUID, NULL::UUID, NULL::UUID, $4::UUID
       )`,
      [
        params.webhookEventId,
        accountActive ? 'Payout account verified via webhook.' : `Payout account validation failed: ${failReason}`,
        matched.tenant_id,
        matched.payout_account_id,
      ]
    );

    await this.emitNotifications(notifications);

    return {
      accepted: true,
      duplicateIgnored: false,
      webhookEventId: params.webhookEventId,
      providerName: params.providerName,
      eventType: params.eventType,
      processingStatus: 'PROCESSED',
      linkedPayoutAccountId: matched.payout_account_id,
      detail: accountActive ? 'Payout account verified via webhook.' : `Payout account validation failed: ${failReason}`,
    };
  }

  // ==========================================================================
  // 8. DOWNLOADABLE PAYMENT RECEIPT & FARMER SETTLEMENT STATEMENT
  // ==========================================================================
  public async getPaymentReceipt(
    actor: RequestActorContext,
    paymentId: string
  ): Promise<PaymentReceiptDto> {
    const payment = await this.financialService.getPaymentDetail(actor, paymentId);
    return {
      receiptNumber: `RCPT-${payment.paymentReference}`,
      generatedAt: new Date().toISOString(),
      paymentId: payment.id,
      paymentReference: payment.paymentReference,
      orderId: payment.orderId,
      orderReference: payment.orderReference,
      paymentProvider: payment.paymentProvider,
      paymentMode: payment.paymentMode,
      paymentMethod: payment.paymentMethod,
      paymentStage: payment.paymentStage,
      transactionStatus: payment.transactionStatus,
      reconciliationStatus: payment.reconciliationStatus,
      currencyCode: 'INR',
      grossAmountPaise: payment.grossAmountPaise,
      grossAmountInr: payment.grossAmountInr,
      providerFeePaise: payment.providerFeePaise ?? 0,
      providerTaxPaise: payment.providerTaxPaise ?? 0,
      gatewayReference: payment.gatewayReference,
      providerOrderId: payment.providerOrderId ?? null,
      initiatedAt: payment.initiatedAt,
      confirmedAt: payment.confirmedAt,
      reconciledAt: payment.reconciledAt,
      disclaimer:
        payment.paymentMode === 'SANDBOX'
          ? 'Generated from KrishiSetu Sandbox Payment Ledger (no real INR transfer).'
          : 'Official KrishiSetu Electronic Payment Receipt derived from verified payment ledger.',
    };
  }

  public async getFarmerSettlementStatement(
    actor: RequestActorContext,
    settlementId: string
  ): Promise<FarmerSettlementStatementDto> {
    const batch = await this.financialService.getSettlementDetail(actor, settlementId);
    const snap = batch.payoutAccountSnapshot ?? {};
    const maskedDest = String(
      snap.maskedAccountNumber ??
        snap.maskedUpiId ??
        snap.masked_account_number ??
        snap.masked_upi_id ??
        'Masked Verified Account'
    );
    return {
      statementNumber: `STMT-${batch.batchReference}`,
      generatedAt: new Date().toISOString(),
      settlementBatchId: batch.id,
      batchReference: batch.batchReference,
      settlementStatus: batch.settlementStatus,
      payoutProvider: batch.payoutProvider,
      payoutRail: batch.payoutRail ?? null,
      providerPayoutId: batch.providerPayoutId ?? null,
      bankUtrReference: batch.bankUtrReference ?? batch.payoutReference ?? null,
      maskedPayoutDestination: maskedDest,
      currencyCode: 'INR',
      totalGrossPaise: batch.totalGrossPaise,
      totalCommissionPaise: batch.totalCommissionPaise,
      totalRefundAdjustmentsPaise: batch.totalRefundAdjustmentsPaise,
      totalNetPayoutPaise: batch.totalNetPayoutPaise,
      bankChargesPaise: batch.bankChargesPaise ?? 0,
      approvedAt: batch.approvedAt,
      completedAt: batch.completedAt,
      reconciledAt: batch.reconciledAt ?? null,
      lineItems: batch.items.map((it) => ({
        orderId: it.orderId,
        orderReference: it.orderReference,
        allocatedPayoutPaise: it.allocatedPayoutPaise,
        itemStatus: it.itemStatus,
      })),
    };
  }

  public async listAdminWebhookEvents(
    actor: RequestActorContext,
    status?: string
  ): Promise<{ readonly items: readonly Record<string, unknown>[]; readonly totalCount: number }> {
    await this.requireFinanceAdmin(actor);
    const res = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      return tx.query<{ rows: Record<string, unknown>[] }>(
        `SELECT public.app_gc12_admin_list_json('WEBHOOK_EVENTS'::VARCHAR, $1::VARCHAR, 100) AS rows`,
        [status ?? 'ALL']
      );
    });
    const items = (res.rows[0]?.rows ?? []).map((row) => sanitizeProviderMetadata(row));
    return { items, totalCount: items.length };
  }

  public async listAdminPayoutAttempts(
    actor: RequestActorContext,
    status?: string
  ): Promise<{ readonly items: readonly PayoutExecutionAttemptDto[]; readonly totalCount: number }> {
    await this.requireFinanceAdmin(actor);
    const res = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      return tx.query<{ rows: Record<string, unknown>[] }>(
        `SELECT public.app_gc12_admin_list_json('PAYOUT_ATTEMPTS'::VARCHAR, $1::VARCHAR, 100) AS rows`,
        [status ?? 'ALL']
      );
    });
    const items = (res.rows[0]?.rows ?? []).map((r) => this.mapPayoutAttempt(r));
    return { items, totalCount: items.length };
  }

  // ==========================================================================
  // MAPPERS
  // ==========================================================================
  private mapSettlementReport(row: Record<string, unknown>): ProviderSettlementReportDto {
    return {
      id: String(row.id),
      reportReference: String(row.report_reference),
      publicDisplayId: String(row.public_display_id),
      providerName: String(row.provider_name),
      runMode: String(row.run_mode) as ProviderSettlementReportDto['runMode'],
      providerSettlementRef: row.provider_settlement_ref ? String(row.provider_settlement_ref) : null,
      totalCheckedCount: this.toInt(row.total_checked_count),
      matchedCount: this.toInt(row.matched_count),
      reconciledCount: this.toInt(row.reconciled_count),
      discrepancyCount: this.toInt(row.discrepancy_count),
      missingProviderCount: this.toInt(row.missing_provider_count),
      duplicateProviderCount: this.toInt(row.duplicate_provider_count),
      expectedGrossPaise: this.toInt(row.expected_gross_paise),
      providerCapturedPaise: this.toInt(row.provider_captured_paise),
      totalProviderFeesPaise: this.toInt(row.total_provider_fees_paise),
      totalProviderTaxPaise: this.toInt(row.total_provider_tax_paise),
      totalNetSettlementPaise: this.toInt(row.total_net_settlement_paise),
      runStatus: String(row.run_status) as ProviderSettlementReportDto['runStatus'],
      triggeredByDisplayName: String(row.triggered_by_display_name ?? 'System'),
      createdAt: this.toIso(row.created_at),
      completedAt: this.toIsoOrNull(row.completed_at),
    };
  }

  private mapReconciliationException(row: Record<string, unknown>): ReconciliationExceptionDto {
    return {
      id: String(row.id),
      exceptionReference: String(row.exception_reference),
      publicDisplayId: String(row.public_display_id),
      reconciliationRunId: row.reconciliation_run_id ? String(row.reconciliation_run_id) : null,
      paymentTransactionId: row.payment_transaction_id ? String(row.payment_transaction_id) : null,
      settlementBatchId: row.settlement_batch_id ? String(row.settlement_batch_id) : null,
      orderId: row.order_id ? String(row.order_id) : null,
      farmerTenantId: row.farmer_tenant_id ? String(row.farmer_tenant_id) : null,
      buyerTenantId: row.buyer_tenant_id ? String(row.buyer_tenant_id) : null,
      providerName: String(row.provider_name),
      providerReference: row.provider_reference ? String(row.provider_reference) : null,
      exceptionType: String(row.exception_type) as ReconciliationExceptionDto['exceptionType'],
      severity: String(row.severity ?? 'HIGH') as ReconciliationExceptionDto['severity'],
      expectedAmountPaise: this.toInt(row.expected_amount_paise),
      providerAmountPaise: this.toInt(row.provider_amount_paise),
      variancePaise: this.toInt(row.variance_paise),
      providerFeePaise: this.toInt(row.provider_fee_paise),
      providerTaxPaise: this.toInt(row.provider_tax_paise),
      reviewStatus: String(row.review_status ?? 'OPEN') as ReconciliationExceptionDto['reviewStatus'],
      detailsText: String(row.details_text ?? ''),
      reviewedByDisplayName: row.reviewed_by_display_name ? String(row.reviewed_by_display_name) : null,
      reviewNotes: row.review_notes ? String(row.review_notes) : null,
      reviewedAt: this.toIsoOrNull(row.reviewed_at),
      escalatedAt: this.toIsoOrNull(row.escalated_at),
      resolvedAt: this.toIsoOrNull(row.resolved_at),
      createdAt: this.toIso(row.created_at),
    };
  }

  private mapPayoutAccount(row: Record<string, unknown>): FarmerPayoutAccountDto {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      publicDisplayId: String(row.public_display_id),
      payoutMethod: String(row.payout_method) as 'BANK_ACCOUNT' | 'UPI',
      accountHolderName: String(row.account_holder_name),
      bankName: row.bank_name ? String(row.bank_name) : null,
      ifscCode: row.ifsc_code ? String(row.ifsc_code) : null,
      maskedAccountNumber: row.masked_account_number ? String(row.masked_account_number) : null,
      maskedUpiId: row.masked_upi_id ? String(row.masked_upi_id) : null,
      verificationStatus: String(row.verification_status) as FarmerPayoutAccountDto['verificationStatus'],
      verificationNotes: row.verification_notes ? String(row.verification_notes) : null,
      verifiedAt: this.toIsoOrNull(row.verified_at),
      consentGranted: Boolean(row.consent_granted),
      consentGrantedAt: this.toIsoOrNull(row.consent_granted_at),
      encryptionKeyId: row.encryption_key_id ? String(row.encryption_key_id) : 'v2-primary',
      providerValidationId: row.provider_validation_id ? String(row.provider_validation_id) : null,
      verifiedBeneficiaryName: row.verified_beneficiary_name
        ? String(row.verified_beneficiary_name)
        : null,
      verificationFailureReason: row.verification_failure_reason
        ? String(row.verification_failure_reason)
        : null,
      isDefault: Boolean(row.is_default),
      accountStatus: String(row.account_status) as 'ACTIVE' | 'INACTIVE',
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private mapVerificationEvent(row: Record<string, unknown>): PayoutAccountVerificationEventDto {
    return {
      id: String(row.id),
      payoutAccountId: String(row.payout_account_id),
      providerName: String(row.provider_name),
      verificationMethod: String(
        row.verification_method
      ) as PayoutAccountVerificationEventDto['verificationMethod'],
      providerValidationId: row.provider_validation_id ? String(row.provider_validation_id) : null,
      consentGranted: Boolean(row.consent_granted),
      consentGrantedAt: this.toIsoOrNull(row.consent_granted_at),
      fromStatus: row.from_status ? String(row.from_status) : null,
      toStatus: String(row.to_status),
      beneficiaryNameReturned: row.beneficiary_name_returned
        ? String(row.beneficiary_name_returned)
        : null,
      nameMatchScore:
        row.name_match_score === null || row.name_match_score === undefined
          ? null
          : this.toInt(row.name_match_score),
      failureReason: row.failure_reason ? String(row.failure_reason) : null,
      actorRole: String(row.actor_role) as PayoutAccountVerificationEventDto['actorRole'],
      actorDisplayName: String(row.actor_display_name),
      createdAt: this.toIso(row.created_at),
    };
  }

  private mapPayoutAttempt(row: Record<string, unknown>): PayoutExecutionAttemptDto {
    return {
      id: String(row.id),
      settlementBatchId: String(row.settlement_batch_id),
      payoutAccountId: String(row.payout_account_id),
      attemptNumber: this.toInt(row.attempt_number),
      idempotencyKey: String(row.idempotency_key),
      payoutProvider: String(row.payout_provider),
      payoutRail: String(row.payout_rail) as PayoutRailType,
      amountPaise: this.toInt(row.amount_paise),
      bankChargesPaise: this.toInt(row.bank_charges_paise),
      currencyCode: 'INR',
      providerPayoutId: row.provider_payout_id ? String(row.provider_payout_id) : null,
      bankUtrReference: row.bank_utr_reference ? String(row.bank_utr_reference) : null,
      attemptStatus: String(row.attempt_status) as PayoutExecutionAttemptDto['attemptStatus'],
      failureReason: row.failure_reason ? String(row.failure_reason) : null,
      initiatedByDisplayName: String(row.initiated_by_display_name ?? 'Admin'),
      initiatedAt: this.toIso(row.initiated_at),
      confirmedAt: this.toIsoOrNull(row.confirmed_at),
    };
  }
}
