import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import type { WebhookProcessingResponseDto } from '../dto/financial-management.dto';
import {
  isPaymentLiveModeEnabled,
  isPayoutLiveModeEnabled,
} from '../finance/payment-provider.adapter';
import { PaymentGatewayOperationsService } from '../services/payment-gateway-operations.service';
import { SubscriptionBillingService } from '../services/subscription-billing.service';

interface RawBodyExpressRequest extends Request {
  readonly rawBody?: Buffer;
}

/**
 * GC-12 & GC-17 Signed Provider Webhook Controller
 *
 * Authentication is strictly cryptographic (HMAC-SHA256 over the exact unmodified raw
 * request body captured by express.json verify hook in bootstrap.ts) using separate secrets
 * for payment gateway webhooks vs payout/banking webhooks. Never accepts user sessions.
 */
@Controller('api/v1/webhooks')
export class PaymentWebhooksController {
  constructor(
    @Inject(PaymentGatewayOperationsService)
    private readonly gatewayOps: PaymentGatewayOperationsService,
    @Inject(SubscriptionBillingService)
    private readonly subscriptionBilling: SubscriptionBillingService
  ) {}

  private extractRawBody(req: RawBodyExpressRequest, parsedBody: Record<string, unknown>): Buffer {
    if (req.rawBody && Buffer.isBuffer(req.rawBody) && req.rawBody.length > 0) {
      return req.rawBody;
    }
    return Buffer.from(JSON.stringify(parsedBody ?? {}), 'utf8');
  }

  private extractSourceIp(req: RawBodyExpressRequest): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || 'unknown';
  }

  /**
   * Payment & Refund Provider Webhook Endpoint (e.g., Razorpay payment.captured / payment.failed / refund.processed / refund.failed)
   * Verifies HMAC-SHA256 against PAYMENT_WEBHOOK_SECRET only.
   */
  @Post('payments/:provider')
  @HttpCode(HttpStatus.OK)
  public async handlePaymentWebhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyExpressRequest,
    @Body() body: Record<string, unknown>,
    @Headers('x-razorpay-signature') razorpaySig: string | undefined,
    @Headers('x-webhook-signature') genericSig: string | undefined,
    @Headers('x-razorpay-event-id') razorpayEventId: string | undefined,
    @Headers('x-webhook-event-id') genericEventId: string | undefined
  ): Promise<WebhookProcessingResponseDto> {
    const parsedBody = body && typeof body === 'object' ? body : {};
    const livePaymentMode = isPaymentLiveModeEnabled(process.env);
    const result = await this.gatewayOps.processPaymentWebhook({
      provider,
      rawBody: this.extractRawBody(req, parsedBody),
      parsedBody,
      signatureHeader: razorpaySig ?? genericSig,
      providerEventIdHeader: razorpayEventId ?? genericEventId,
      sourceIp: this.extractSourceIp(req),
    });
    return {
      ...result,
      webhookVerificationMode: livePaymentMode ? 'LIVE_GATEWAY_WEBHOOK' : 'SANDBOX_WEBHOOK',
      isLiveVerified: livePaymentMode,
    };
  }

  /**
   * Payout & Fund Account Validation Webhook Endpoint (e.g., RazorpayX payout.processed / payout.failed / payout.reversed / fund_account.validation.completed)
   * Verifies HMAC-SHA256 against PAYOUT_WEBHOOK_SECRET only (separate from payment webhook secret).
   */
  @Post('payouts/:provider')
  @HttpCode(HttpStatus.OK)
  public async handlePayoutWebhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyExpressRequest,
    @Body() body: Record<string, unknown>,
    @Headers('x-razorpay-signature') razorpaySig: string | undefined,
    @Headers('x-webhook-signature') genericSig: string | undefined,
    @Headers('x-razorpay-event-id') razorpayEventId: string | undefined,
    @Headers('x-webhook-event-id') genericEventId: string | undefined
  ): Promise<WebhookProcessingResponseDto> {
    const parsedBody = body && typeof body === 'object' ? body : {};
    const livePayoutMode = isPayoutLiveModeEnabled(process.env);
    const result = await this.gatewayOps.processPayoutWebhook({
      provider,
      rawBody: this.extractRawBody(req, parsedBody),
      parsedBody,
      signatureHeader: razorpaySig ?? genericSig,
      providerEventIdHeader: razorpayEventId ?? genericEventId,
      sourceIp: this.extractSourceIp(req),
    });
    return {
      ...result,
      webhookVerificationMode: livePayoutMode ? 'LIVE_GATEWAY_WEBHOOK' : 'SANDBOX_WEBHOOK',
      isLiveVerified: livePayoutMode,
    };
  }

  /**
   * GC-17 SaaS Subscription Payment Webhook Endpoint
   * Verifies HMAC-SHA256 against PAYMENT_WEBHOOK_SECRET over exact raw body and enforces atomic event deduplication.
   */
  @Post('subscriptions/:provider')
  @HttpCode(HttpStatus.OK)
  public async handleSubscriptionPaymentWebhook(
    @Param('provider') provider: string,
    @Req() req: RawBodyExpressRequest,
    @Body() body: Record<string, unknown>,
    @Headers('x-razorpay-signature') razorpaySig: string | undefined,
    @Headers('x-webhook-signature') genericSig: string | undefined,
    @Headers('x-razorpay-event-id') razorpayEventId: string | undefined,
    @Headers('x-webhook-event-id') genericEventId: string | undefined
  ) {
    const parsedBody = body && typeof body === 'object' ? body : {};
    const livePaymentMode = isPaymentLiveModeEnabled(process.env);
    const result = await this.subscriptionBilling.processSubscriptionPaymentWebhook({
      provider,
      rawBody: this.extractRawBody(req, parsedBody),
      parsedBody,
      signatureHeader: razorpaySig ?? genericSig,
      providerEventIdHeader: razorpayEventId ?? genericEventId,
    });
    return {
      ...result,
      webhookVerificationMode: livePaymentMode ? 'LIVE_GATEWAY_WEBHOOK' : 'SANDBOX_WEBHOOK',
      isLiveVerified: livePaymentMode,
    };
  }
}
