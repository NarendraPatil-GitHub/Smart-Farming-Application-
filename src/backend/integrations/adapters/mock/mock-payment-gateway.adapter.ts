import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  CreatePaymentOrderRequest,
  IntegrationCallOptions,
  PaymentOrderRecord,
  PaymentOrderState,
  PaymentStateRank,
  RefundPaymentOrderRequest,
  RefundPaymentOrderResponse,
  VerifyPaymentWebhookRequest,
  VerifyPaymentWebhookResponse,
} from '../../dto/integration-contracts.dto';
import { IPaymentGatewayPort } from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

interface MutableOrderState {
  readonly providerOrderId: string;
  readonly tenantId: string;
  readonly amountPaise: number;
  capturedAmountPaise: number;
  refundedAmountPaise: number;
  readonly currency: 'INR';
  state: PaymentOrderState;
  stateRank: PaymentStateRank;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
}

const STATE_RANK_MAP: Readonly<Record<PaymentOrderState, PaymentStateRank>> = {
  CREATED: 10,
  AUTHORIZED: 20,
  FAILED: 25,
  CAPTURED: 30,
  SETTLED: 40,
  REFUND_PENDING: 50,
  REFUNDED: 60,
};

const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 300; // +/- 5 minutes per Workstream K.2

/**
 * WU-P0-30 Category 12: Payment Gateway Deterministic Mock Adapter (`PAYMENT_GATEWAY` / `INT-04`)
 * Implements Corrective Workstream K Payment Security Invariants:
 * - Raw-body `Uint8Array` HMAC-SHA256 verification via `timingSafeEqual` (`QA-PAY-001`)
 * - Timestamp tolerance (+/- 300s replay protection)
 * - Webhook event deduplication (`QA-PAY-002`)
 * - Monotonic state rank enforcement (`10 < 20 < 30 < 40 < 50 < 60`) preventing out-of-order downgrade (`QA-PAY-003`)
 * - Idempotent order creation and partial/full refund accounting
 */
@Injectable()
export class MockPaymentGatewayAdapter
  extends BaseDeterministicMockAdapter
  implements IPaymentGatewayPort
{
  private readonly ordersById = new Map<string, MutableOrderState>();
  private readonly orderIdByIdempotencyKey = new Map<string, string>();
  private readonly webhookEventsById = new Map<
    string,
    VerifyPaymentWebhookResponse
  >();
  private readonly refundsByIdempotencyKey = new Map<
    string,
    RefundPaymentOrderResponse
  >();

  constructor(
    @Inject(IntegrationsConfigService)
    private readonly integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'PAYMENT_GATEWAY',
      'INT-04',
      'MockPaymentGatewayAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public computeWebhookHmacSignature(
    rawBodyBuffer: Uint8Array,
    timestampHeader: string
  ): string {
    return createHmac(
      'sha256',
      this.integrationsConfig.config.mockPaymentWebhookSecret
    )
      .update(timestampHeader)
      .update('.')
      .update(rawBodyBuffer)
      .digest('hex');
  }

  private toOrderRecord(
    order: MutableOrderState,
    deduplicated: boolean,
    correlationId: string
  ): PaymentOrderRecord {
    return {
      ...this.buildMockMeta(correlationId),
      providerOrderId: order.providerOrderId,
      tenantId: order.tenantId,
      amountPaise: order.amountPaise,
      capturedAmountPaise: order.capturedAmountPaise,
      refundedAmountPaise: order.refundedAmountPaise,
      currency: order.currency,
      state: order.state,
      stateRank: order.stateRank,
      idempotencyKey: order.idempotencyKey,
      deduplicated,
      noRealChargeAssertion: 'SIMULATED_PAYMENT_NO_FINANCIAL_CHARGE',
    };
  }

  public async createOrder(
    request: CreatePaymentOrderRequest,
    options?: IntegrationCallOptions
  ): Promise<PaymentOrderRecord> {
    return this.executeGovernedCall(
      'createOrder',
      request.tenantId,
      options,
      {
        amountPaise: request.amountPaise,
        currency: request.currency,
        purpose: request.purpose,
        paymentInstrumentRedacted: true,
      },
      (correlationId) => {
        if (
          !Number.isInteger(request.amountPaise) ||
          request.amountPaise <= 0
        ) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            'Payment amountPaise must be a positive integer.',
            400,
            false,
            correlationId
          );
        }
        this.assertNonEmptyString(
          request.idempotencyKey,
          'idempotencyKey',
          correlationId
        );

        const requestFingerprint = `${request.amountPaise}:${request.currency}:${request.purpose}`;
        const idemScope = `${request.tenantId}:${request.idempotencyKey}`;
        const existingOrderId = this.orderIdByIdempotencyKey.get(idemScope);

        if (existingOrderId) {
          const existingOrder = this.ordersById.get(existingOrderId)!;
          if (existingOrder.requestFingerprint !== requestFingerprint) {
            throw this.createError(
              'ERR_PAYMENT_IDEMPOTENCY_CONFLICT',
              'Idempotency key reused with conflicting payment parameters.',
              409,
              false,
              correlationId
            );
          }
          return this.toOrderRecord(existingOrder, true, correlationId);
        }

        const scenario =
          request.simulatedScenario ?? 'PENDING_AUTHORIZATION';
        let initialState: PaymentOrderState = 'CREATED';
        let capturedAmountPaise = 0;

        if (scenario === 'AUTO_CAPTURE') {
          initialState = 'CAPTURED';
          capturedAmountPaise = request.amountPaise;
        } else if (scenario === 'DECLINED_FAILURE') {
          initialState = 'FAILED';
        }

        const providerOrderId = this.deterministicId('pay_ord', idemScope);
        const mutableOrder: MutableOrderState = {
          providerOrderId,
          tenantId: request.tenantId,
          amountPaise: request.amountPaise,
          capturedAmountPaise,
          refundedAmountPaise: 0,
          currency: 'INR',
          state: initialState,
          stateRank: STATE_RANK_MAP[initialState],
          idempotencyKey: request.idempotencyKey,
          requestFingerprint,
        };

        this.ordersById.set(providerOrderId, mutableOrder);
        this.orderIdByIdempotencyKey.set(idemScope, providerOrderId);

        return this.toOrderRecord(mutableOrder, false, correlationId);
      }
    );
  }

  public async fetchAuthoritativeOrderStatus(
    tenantId: string,
    providerOrderId: string,
    options?: IntegrationCallOptions
  ): Promise<PaymentOrderRecord> {
    return this.executeGovernedCall(
      'fetchAuthoritativeOrderStatus',
      tenantId,
      options,
      {
        providerOrderId,
      },
      (correlationId) => {
        const order = this.ordersById.get(providerOrderId);
        if (!order || order.tenantId !== tenantId) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            `Payment order "${providerOrderId}" not found for tenant.`,
            404,
            false,
            correlationId
          );
        }
        return this.toOrderRecord(order, false, correlationId);
      }
    );
  }

  public async verifyAndProcessWebhook(
    request: VerifyPaymentWebhookRequest,
    options?: IntegrationCallOptions
  ): Promise<VerifyPaymentWebhookResponse> {
    return this.executeGovernedCall(
      'verifyAndProcessWebhook',
      request.tenantId,
      options,
      {
        timestampHeader: request.timestampHeader,
        rawBodyBytes: request.rawBodyBuffer?.byteLength ?? 0,
      },
      (correlationId) => {
        if (
          !(request.rawBodyBuffer instanceof Uint8Array) ||
          request.rawBodyBuffer.byteLength === 0
        ) {
          throw this.createError(
            'ERR_PAYMENT_WEBHOOK_SIGNATURE_INVALID',
            'Webhook verification requires unmodified raw HTTP body bytes (Uint8Array).',
            400,
            false,
            correlationId
          );
        }

        const eventEpochSeconds = Number.parseInt(
          request.timestampHeader ?? '',
          10
        );
        if (
          Number.isNaN(eventEpochSeconds) ||
          Math.abs(request.serverNowEpochSeconds - eventEpochSeconds) >
            WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS
        ) {
          throw this.createError(
            'ERR_PAYMENT_WEBHOOK_TIMESTAMP_EXPIRED',
            'Webhook timestamp is outside the mandatory +/- 300 second tolerance window.',
            401,
            false,
            correlationId
          );
        }

        const expectedSigHex = this.computeWebhookHmacSignature(
          request.rawBodyBuffer,
          request.timestampHeader
        );
        const expectedBuf = Buffer.from(expectedSigHex, 'utf8');
        const providedBuf = Buffer.from(
          (request.signatureHeader ?? '').trim(),
          'utf8'
        );

        if (
          expectedBuf.length !== providedBuf.length ||
          !timingSafeEqual(expectedBuf, providedBuf)
        ) {
          throw this.createError(
            'ERR_PAYMENT_WEBHOOK_SIGNATURE_INVALID',
            'Webhook raw-body HMAC-SHA256 signature verification failed (QA-PAY-001).',
            401,
            false,
            correlationId
          );
        }

        let parsedPayload: {
          providerEventId?: string;
          providerOrderId?: string;
          eventType?: VerifyPaymentWebhookResponse['eventType'];
        };
        try {
          parsedPayload = JSON.parse(
            Buffer.from(request.rawBodyBuffer).toString('utf8')
          );
        } catch {
          throw this.createError(
            'ERR_ADAPTER_MALFORMED_PROVIDER_RESPONSE',
            'Webhook raw body is not valid JSON.',
            400,
            false,
            correlationId
          );
        }

        if (
          !parsedPayload.providerEventId ||
          !parsedPayload.providerOrderId ||
          !parsedPayload.eventType
        ) {
          throw this.createError(
            'ERR_ADAPTER_MALFORMED_PROVIDER_RESPONSE',
            'Webhook JSON payload is missing providerEventId, providerOrderId, or eventType.',
            400,
            false,
            correlationId
          );
        }

        const rawPayloadSha256 = createHash('sha256')
          .update(request.rawBodyBuffer)
          .digest('hex');

        // Workstream K.4: Duplicate webhook event deduplication (QA-PAY-002)
        const existingEvent = this.webhookEventsById.get(
          parsedPayload.providerEventId
        );
        if (existingEvent) {
          return {
            ...existingEvent,
            deduplicated: true,
            processingStatus: 'DEDUPLICATED_NOOP',
            correlationId,
          };
        }

        const order = this.ordersById.get(parsedPayload.providerOrderId);
        if (!order || order.tenantId !== request.tenantId) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            `Webhook references unknown providerOrderId "${parsedPayload.providerOrderId}".`,
            404,
            false,
            correlationId
          );
        }

        const targetStateMap: Record<
          VerifyPaymentWebhookResponse['eventType'],
          PaymentOrderState
        > = {
          ORDER_CREATED: 'CREATED',
          PAYMENT_AUTHORIZED: 'AUTHORIZED',
          PAYMENT_FAILED: 'FAILED',
          PAYMENT_CAPTURED: 'CAPTURED',
          REFUND_PROCESSED: 'REFUNDED',
        };

        const incomingState = targetStateMap[parsedPayload.eventType];
        const incomingRank = STATE_RANK_MAP[incomingState];

        let processingStatus: VerifyPaymentWebhookResponse['processingStatus'] =
          'APPLIED_STATE_TRANSITION';

        // Workstream K.5: Monotonic State Rank Guard (QA-PAY-003)
        if (
          incomingRank <= order.stateRank ||
          (incomingState === 'FAILED' && order.stateRank >= 30)
        ) {
          processingStatus = 'IGNORED_SUPERSEDED_STATE';
        } else {
          order.state = incomingState;
          order.stateRank = incomingRank;
          if (incomingState === 'CAPTURED') {
            order.capturedAmountPaise = order.amountPaise;
          }
        }

        const response: VerifyPaymentWebhookResponse = {
          ...this.buildMockMeta(correlationId),
          providerEventId: parsedPayload.providerEventId,
          providerOrderId: order.providerOrderId,
          eventType: parsedPayload.eventType,
          deduplicated: false,
          processingStatus,
          authoritativeOrderState: order.state,
          authoritativeStateRank: order.stateRank,
          rawPayloadSha256,
        };

        this.webhookEventsById.set(parsedPayload.providerEventId, response);
        return response;
      }
    );
  }

  public async refundOrder(
    request: RefundPaymentOrderRequest,
    options?: IntegrationCallOptions
  ): Promise<RefundPaymentOrderResponse> {
    return this.executeGovernedCall(
      'refundOrder',
      request.tenantId,
      options,
      {
        providerOrderId: request.providerOrderId,
        refundAmountPaise: request.refundAmountPaise,
      },
      (correlationId) => {
        this.assertNonEmptyString(
          request.refundIdempotencyKey,
          'refundIdempotencyKey',
          correlationId
        );

        const idemKey = `${request.tenantId}:${request.refundIdempotencyKey}`;
        const existingRefund = this.refundsByIdempotencyKey.get(idemKey);
        if (existingRefund) {
          return {
            ...existingRefund,
            deduplicated: true,
            correlationId,
          };
        }

        const order = this.ordersById.get(request.providerOrderId);
        if (!order || order.tenantId !== request.tenantId) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            `Payment order "${request.providerOrderId}" not found.`,
            404,
            false,
            correlationId
          );
        }

        if (
          request.refundAmountPaise <= 0 ||
          order.refundedAmountPaise + request.refundAmountPaise >
            order.capturedAmountPaise
        ) {
          throw this.createError(
            'ERR_PAYMENT_REFUND_EXCEEDS_CAPTURED',
            `Requested refund (${request.refundAmountPaise} paise) plus prior refunds (${order.refundedAmountPaise} paise) exceeds captured amount (${order.capturedAmountPaise} paise).`,
            422,
            false,
            correlationId
          );
        }

        order.refundedAmountPaise += request.refundAmountPaise;
        order.state =
          order.refundedAmountPaise === order.capturedAmountPaise
            ? 'REFUNDED'
            : 'REFUND_PENDING';
        order.stateRank = STATE_RANK_MAP[order.state];

        const response: RefundPaymentOrderResponse = {
          ...this.buildMockMeta(correlationId),
          refundId: this.deterministicId('pay_ref', idemKey),
          providerOrderId: order.providerOrderId,
          refundAmountPaise: request.refundAmountPaise,
          totalRefundedPaise: order.refundedAmountPaise,
          orderState: order.state,
          deduplicated: false,
        };

        this.refundsByIdempotencyKey.set(idemKey, response);
        return response;
      }
    );
  }
}
