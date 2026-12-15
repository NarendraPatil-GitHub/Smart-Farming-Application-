import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type {
  PaymentExecutionMode,
  PaymentMethodType,
  PaymentProviderType,
} from '../dto/financial-management.dto';

export interface PaymentIntentInput {
  readonly paymentId: string;
  readonly paymentReference: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly amountPaise: number;
  readonly currencyCode: 'INR';
  readonly paymentMethod: PaymentMethodType;
  readonly clientPaymentId?: string;
  readonly paymentStage?: string;
  readonly manualEvidenceReference?: string | null;
  readonly customerDisplayName?: string;
  readonly expiresAtIso?: string;
}

export interface PaymentCheckoutPayload {
  readonly providerName: string;
  readonly providerMode: 'SANDBOX' | 'LIVE' | 'MANUAL';
  readonly providerOrderId: string;
  readonly publicKeyId: string | null;
  readonly amountPaise: number;
  readonly currencyCode: 'INR';
  readonly orderReference: string;
  readonly paymentReference: string;
  readonly upiIntentUri: string | null;
  readonly upiQrPayload: string | null;
  readonly checkoutFlow: 'UPI_INTENT' | 'UPI_QR' | 'GATEWAY_CHECKOUT' | 'BANK_TRANSFER_NEFT_RTGS' | 'MANUAL_OFFLINE';
  readonly bankTransferInstructions: {
    readonly beneficiaryName: string;
    readonly referenceCode: string;
    readonly note: string;
  } | null;
  readonly expiresAt: string;
}

export interface PaymentIntentResult {
  readonly providerName: PaymentProviderType;
  readonly paymentMode: PaymentExecutionMode;
  readonly executionMode: PaymentExecutionMode;
  readonly providerIntentId: string;
  readonly providerOrderId: string;
  readonly initialStatus: 'PAYMENT_INITIATED' | 'PAYMENT_PENDING';
  readonly sandboxNotice: string;
  readonly checkoutPayload: PaymentCheckoutPayload;
  readonly metadata: Record<string, unknown>;
}

export interface RefundExecutionInput {
  readonly refundRequestId: string;
  readonly refundReference: string;
  readonly paymentTransactionId?: string;
  readonly paymentReference?: string;
  readonly originalGatewayReference?: string | null;
  readonly gatewayPaymentReference?: string | null;
  readonly amountPaise: number;
  readonly currencyCode?: 'INR';
  readonly idempotencyKey: string;
  readonly explicitProviderRefundRef?: string | null;
  readonly reason?: string;
}

export interface RefundExecutionResult {
  readonly providerName: string;
  readonly providerRefundReference: string;
  readonly transactionStatus: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  readonly asyncConfirmationRequired?: boolean;
  readonly failureReason: string | null;
  readonly payload: Record<string, unknown>;
  readonly providerPayload: Record<string, unknown>;
}

export interface ProviderTransactionStatusResult {
  readonly providerName: string;
  readonly providerOrderId: string | null;
  readonly gatewayReference: string | null;
  readonly paymentReference: string | null;
  readonly providerStatus: 'CAPTURED' | 'AUTHORIZED' | 'PENDING' | 'FAILED' | 'REFUNDED' | 'NOT_FOUND';
  readonly capturedAmountPaise: number;
  readonly currencyCode: string;
  readonly providerFeePaise: number;
  readonly providerTaxPaise: number;
  readonly netSettlementPaise: number;
  readonly settlementReference: string | null;
  readonly settledAtIso: string | null;
  readonly rawSanitized: Record<string, unknown>;
}

export interface ProviderSettlementReportRow {
  readonly providerPaymentId: string;
  readonly providerOrderId?: string | null;
  readonly paymentReference?: string | null;
  readonly capturedAmountPaise: number;
  readonly currencyCode: string;
  readonly providerFeePaise: number;
  readonly providerTaxPaise: number;
  readonly netSettlementPaise: number;
  readonly settlementReference: string | null;
  readonly settledAtIso: string | null;
  readonly status: 'SETTLED' | 'CAPTURED' | 'PENDING_SETTLEMENT' | 'FAILED' | 'REFUNDED';
  readonly refundAmountPaise?: number;
}

export interface WebhookSignatureVerificationResult {
  readonly verified: boolean;
  readonly signatureHeaderPresent: boolean;
  readonly reason: string | null;
}

export interface FinancialActivationGateStatus {
  readonly paymentLiveModeEnabled: boolean;
  readonly payoutLiveModeEnabled: boolean;
  readonly sandboxModeEnforced: boolean;
  readonly paymentProviderMode: 'SANDBOX' | 'LIVE';
  readonly paymentProviderName: string;
  readonly effectiveDefaultPaymentAdapter: string;
  readonly payoutProviderMode: 'SANDBOX' | 'LIVE';
  readonly payoutProviderName: string;
  readonly effectiveDefaultPayoutAdapter: string;
  readonly paymentProviderHttpEnabled: boolean;
  readonly paymentIntentExpiryMinutes: number;
  readonly webhookReplayWindowSeconds: number;
  readonly webhookRateLimitPerMin: number;
  readonly reconciliationEnabled: boolean;
  readonly reconciliationInterval: string;
  readonly reconciliationIntervalSeconds: number;
  readonly reconciliationOrchestrationMode: 'EXTERNAL_SCHEDULER_OR_ADMIN_TRIGGER';
  readonly inProcessReconciliationTimerActive: false;
  readonly cashPaymentEnabled: boolean;
  readonly advancePaymentMinPct: number;
  readonly activeEncryptionKeyId: string;
  readonly payoutEncryptionKeyConfigured: boolean;
  readonly payoutEncryptionKeyDistinctFromBackup: boolean;
  readonly payoutEncryptionKeyMandatoryInProduction: true;
  readonly previousEncryptionKeyCount: number;
  readonly paymentCredentialsConfigured: boolean;
  readonly paymentWebhookSecretConfigured: boolean;
  readonly payoutCredentialsConfigured: boolean;
  readonly payoutWebhookSecretConfigured: boolean;
}

export interface PaymentProviderAdapter {
  readonly providerKey: PaymentProviderType;
  createPaymentIntent(input: PaymentIntentInput): PaymentIntentResult;
  executeRefund(input: RefundExecutionInput): RefundExecutionResult;
  verifyWebhookSignature?(
    rawBody: Buffer | string,
    signatureHeader: string | undefined | null,
    env?: Record<string, string | undefined>
  ): WebhookSignatureVerificationResult;
  fetchProviderTransactionStatus?(
    params: {
      readonly providerOrderId: string | null;
      readonly gatewayReference: string | null;
      readonly paymentReference: string;
      readonly expectedAmountPaise: number;
    },
    env?: Record<string, string | undefined>
  ): Promise<ProviderTransactionStatusResult>;
}

const DEFAULT_SANDBOX_PAYMENT_WEBHOOK_SECRET = 'ks_sbx_payment_webhook_secret_dev_only_v1';
const DEFAULT_SANDBOX_PAYOUT_WEBHOOK_SECRET = 'ks_sbx_payout_webhook_secret_dev_only_v1';

const SENSITIVE_KEY_PATTERN =
  /(secret|password|token|authorization|api[_-]?key|cvv|card[_-]?number|pan|account[_-]?number|encrypted|private[_-]?key|webhook[_-]?secret)/i;

/**
 * Strips secrets, credentials, card numbers, and raw bank account numbers from
 * any provider response/webhook payload before persisting or returning metadata.
 */
export function sanitizeProviderMetadata(
  input: unknown,
  depth = 0
): Record<string, unknown> {
  if (depth > 5 || !input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }
    if (value === null || value === undefined) {
      out[key] = null;
    } else if (typeof value === 'string') {
      // Mask accidental 12-19 digit PAN/card/account strings inside free text
      out[key] = value
        .replace(/\b\d{12,19}\b/g, (digits) => `${'X'.repeat(digits.length - 4)}${digits.slice(-4)}`)
        .slice(0, 500);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else if (Array.isArray(value)) {
      out[key] = value.slice(0, 20).map((item) =>
        typeof item === 'object' && item !== null ? sanitizeProviderMetadata(item, depth + 1) : item
      );
    } else if (typeof value === 'object') {
      out[key] = sanitizeProviderMetadata(value, depth + 1);
    }
  }
  return out;
}

export function getPaymentWebhookSecret(
  env: Record<string, string | undefined> = process.env
): string | null {
  const configured = env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const liveEnabled = (env.PAYMENT_LIVE_MODE_ENABLED ?? 'false').trim().toLowerCase() === 'true';
  if (liveEnabled || env.NODE_ENV === 'production') {
    return null;
  }
  return DEFAULT_SANDBOX_PAYMENT_WEBHOOK_SECRET;
}

export function getPayoutWebhookSecret(
  env: Record<string, string | undefined> = process.env
): string | null {
  const configured = env.PAYOUT_WEBHOOK_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const liveEnabled = (env.PAYOUT_LIVE_MODE_ENABLED ?? 'false').trim().toLowerCase() === 'true';
  if (liveEnabled || env.NODE_ENV === 'production') {
    return null;
  }
  return DEFAULT_SANDBOX_PAYOUT_WEBHOOK_SECRET;
}

export function computeWebhookHmacSha256(rawBody: Buffer | string, secret: string): string {
  const buf = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
  return createHmac('sha256', secret).update(buf).digest('hex');
}

export function verifyHmacSha256Signature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined | null,
  secret: string | null
): WebhookSignatureVerificationResult {
  const sig = (signatureHeader ?? '').trim();
  if (!sig) {
    return {
      verified: false,
      signatureHeaderPresent: false,
      reason: 'Missing webhook HMAC signature header.',
    };
  }
  if (!secret) {
    return {
      verified: false,
      signatureHeaderPresent: true,
      reason: 'Webhook signing secret is not configured on the server.',
    };
  }
  const expectedHex = computeWebhookHmacSha256(rawBody, secret);
  const normalizedProvided = sig.toLowerCase().replace(/^sha256=/, '');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(normalizedProvided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return {
      verified: false,
      signatureHeaderPresent: true,
      reason: 'Invalid webhook HMAC signature length.',
    };
  }
  const matched = timingSafeEqual(expectedBuf, providedBuf);
  return {
    verified: matched,
    signatureHeaderPresent: true,
    reason: matched ? null : 'Webhook HMAC-SHA256 signature verification failed.',
  };
}

export function isPaymentLiveModeEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return (env.PAYMENT_LIVE_MODE_ENABLED ?? 'false').trim().toLowerCase() === 'true';
}

export function isPayoutLiveModeEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return (env.PAYOUT_LIVE_MODE_ENABLED ?? 'false').trim().toLowerCase() === 'true';
}

/**
 * Parses duration strings such as "30m", "1h", "900s", or "1d" into exact
 * milliseconds. Rejects malformed or unsafe values (< 60s or > 7d).
 */
export function parseReconciliationIntervalMs(raw: string | undefined | null): number {
  const normalized = (raw ?? '30m').trim().toLowerCase();
  const match = /^(\d+)\s*(s|m|h|d)?$/.exec(normalized);
  if (!match) {
    throw new FinancialLiveConfigError(
      'ERR_INVALID_RECONCILIATION_INTERVAL',
      `PAYMENT_RECONCILIATION_INTERVAL="${raw ?? ''}" is invalid. Expected duration such as "30m", "1h", or "900s".`
    );
  }
  const amount = Number.parseInt(match[1], 10);
  const unit = match[2] ?? 's';
  const multiplierMs =
    unit === 'd'
      ? 86_400_000
      : unit === 'h'
        ? 3_600_000
        : unit === 'm'
          ? 60_000
          : 1_000;
  const totalMs = amount * multiplierMs;
  if (!Number.isFinite(totalMs) || totalMs < 60_000 || totalMs > 7 * 86_400_000) {
    throw new FinancialLiveConfigError(
      'ERR_INVALID_RECONCILIATION_INTERVAL',
      `PAYMENT_RECONCILIATION_INTERVAL="${raw ?? ''}" must be between 60s (1m) and 7d.`
    );
  }
  return totalMs;
}

export function getFinancialActivationGateStatus(
  env: Record<string, string | undefined> = process.env
): FinancialActivationGateStatus {
  const paymentLive = isPaymentLiveModeEnabled(env);
  const payoutLive = isPayoutLiveModeEnabled(env);
  const prevKeys = parsePreviousEncryptionKeys(env);
  const paymentProviderName = (env.PAYMENT_PROVIDER_NAME?.trim() || 'RAZORPAY').toUpperCase();
  const payoutProviderName = (env.PAYOUT_PROVIDER_NAME?.trim() || 'RAZORPAYX').toUpperCase();
  const reconciliationInterval = env.PAYMENT_RECONCILIATION_INTERVAL?.trim() || '30m';
  let reconciliationIntervalSeconds = 1800;
  try {
    reconciliationIntervalSeconds = Math.round(
      parseReconciliationIntervalMs(reconciliationInterval) / 1000
    );
  } catch {
    reconciliationIntervalSeconds = 1800;
  }
  const paymentIntentExpiryMinutes = Math.max(
    5,
    Number.parseInt(env.PAYMENT_INTENT_EXPIRY_MINUTES ?? '30', 10) || 30
  );
  const webhookReplayWindowSeconds = Math.max(
    30,
    Number.parseInt(env.PAYMENT_WEBHOOK_REPLAY_WINDOW_SECONDS ?? '300', 10) || 300
  );
  const webhookRateLimitPerMin = Math.max(
    30,
    Number.parseInt(env.WEBHOOK_RATE_LIMIT_PER_MIN ?? '300', 10) || 300
  );
  const advancePaymentMinPct = Math.min(
    100,
    Math.max(1, Number.parseInt(env.MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT ?? '20', 10) || 20)
  );
  const payoutEncKey = env.FINANCE_PAYOUT_ENCRYPTION_KEY?.trim() || '';
  const backupEncKey = env.BACKUP_ENCRYPTION_KEY?.trim() || '';

  return {
    paymentLiveModeEnabled: paymentLive,
    payoutLiveModeEnabled: payoutLive,
    sandboxModeEnforced: !paymentLive && !payoutLive,
    paymentProviderMode: paymentLive ? 'LIVE' : 'SANDBOX',
    paymentProviderName,
    effectiveDefaultPaymentAdapter: paymentLive ? paymentProviderName : 'SANDBOX_MOCK',
    payoutProviderMode: payoutLive ? 'LIVE' : 'SANDBOX',
    payoutProviderName,
    effectiveDefaultPayoutAdapter: payoutLive ? payoutProviderName : 'SANDBOX_MOCK',
    paymentProviderHttpEnabled:
      (env.PAYMENT_PROVIDER_HTTP_ENABLED ?? 'false').trim().toLowerCase() === 'true',
    paymentIntentExpiryMinutes,
    webhookReplayWindowSeconds,
    webhookRateLimitPerMin,
    reconciliationEnabled:
      (env.PAYMENT_RECONCILIATION_ENABLED ?? 'true').trim().toLowerCase() !== 'false',
    reconciliationInterval,
    reconciliationIntervalSeconds,
    reconciliationOrchestrationMode: 'EXTERNAL_SCHEDULER_OR_ADMIN_TRIGGER',
    inProcessReconciliationTimerActive: false,
    cashPaymentEnabled:
      (env.MARKETPLACE_CASH_PAYMENT_ENABLED ?? 'false').trim().toLowerCase() === 'true',
    advancePaymentMinPct,
    activeEncryptionKeyId: env.FINANCE_PAYOUT_ENCRYPTION_KEY_ID?.trim() || 'v2-primary',
    payoutEncryptionKeyConfigured: payoutEncKey.length >= 32,
    payoutEncryptionKeyDistinctFromBackup:
      payoutEncKey.length >= 32 && payoutEncKey !== backupEncKey,
    payoutEncryptionKeyMandatoryInProduction: true,
    previousEncryptionKeyCount: prevKeys.size,
    paymentCredentialsConfigured: Boolean(
      env.PAYMENT_PROVIDER_API_KEY?.trim() && env.PAYMENT_PROVIDER_API_SECRET?.trim()
    ),
    paymentWebhookSecretConfigured: Boolean(env.PAYMENT_WEBHOOK_SECRET?.trim()),
    payoutCredentialsConfigured: Boolean(
      env.PAYOUT_PROVIDER_API_KEY?.trim() && env.PAYOUT_PROVIDER_API_SECRET?.trim()
    ),
    payoutWebhookSecretConfigured: Boolean(env.PAYOUT_WEBHOOK_SECRET?.trim()),
  };
}

export class FinancialLiveConfigError extends Error {
  public readonly errorCode: string;

  constructor(errorCode: string, message: string) {
    super(`[${errorCode}] ${message}`);
    this.name = 'FinancialLiveConfigError';
    this.errorCode = errorCode;
  }
}

/**
 * Startup & runtime fail-closed validator for GC-12 live payment & payout gates
 * and cryptographic key separation.
 */
export function validateFinancialLiveModeConfiguration(
  env: Record<string, string | undefined> = process.env
): void {
  const payoutEncKey = env.FINANCE_PAYOUT_ENCRYPTION_KEY?.trim() || '';
  const backupEncKey = env.BACKUP_ENCRYPTION_KEY?.trim() || '';
  if (payoutEncKey && backupEncKey && payoutEncKey === backupEncKey) {
    throw new FinancialLiveConfigError(
      'ERR_ENCRYPTION_KEY_SEPARATION_VIOLATION',
      'FINANCE_PAYOUT_ENCRYPTION_KEY must be strictly separate from BACKUP_ENCRYPTION_KEY.'
    );
  }

  if (env.PAYMENT_RECONCILIATION_INTERVAL?.trim()) {
    parseReconciliationIntervalMs(env.PAYMENT_RECONCILIATION_INTERVAL);
  }

  const rawPaymentMode = env.PAYMENT_PROVIDER_MODE?.trim().toUpperCase();
  if (rawPaymentMode && rawPaymentMode !== 'SANDBOX' && rawPaymentMode !== 'LIVE') {
    throw new FinancialLiveConfigError(
      'ERR_INVALID_PROVIDER_MODE',
      `PAYMENT_PROVIDER_MODE="${rawPaymentMode}" is invalid. Expected SANDBOX or LIVE.`
    );
  }
  const rawPayoutMode = env.PAYOUT_PROVIDER_MODE?.trim().toUpperCase();
  if (rawPayoutMode && rawPayoutMode !== 'SANDBOX' && rawPayoutMode !== 'LIVE') {
    throw new FinancialLiveConfigError(
      'ERR_INVALID_PROVIDER_MODE',
      `PAYOUT_PROVIDER_MODE="${rawPayoutMode}" is invalid. Expected SANDBOX or LIVE.`
    );
  }

  const paymentLive = isPaymentLiveModeEnabled(env);
  const payoutLive = isPayoutLiveModeEnabled(env);

  if (paymentLive) {
    const mode = (env.PAYMENT_PROVIDER_MODE ?? '').trim().toUpperCase();
    const provider = (env.PAYMENT_PROVIDER_NAME ?? '').trim().toUpperCase();
    const apiKey = env.PAYMENT_PROVIDER_API_KEY?.trim() || '';
    const apiSecret = env.PAYMENT_PROVIDER_API_SECRET?.trim() || '';
    const webhookSecret = env.PAYMENT_WEBHOOK_SECRET?.trim() || '';

    if (mode !== 'LIVE') {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYMENT_CONFIG_INVALID',
        'PAYMENT_LIVE_MODE_ENABLED=true requires PAYMENT_PROVIDER_MODE="LIVE".'
      );
    }
    if (!['RAZORPAY', 'CASHFREE', 'PAYU'].includes(provider)) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYMENT_CONFIG_INVALID',
        `Unsupported live PAYMENT_PROVIDER_NAME="${provider}". Expected RAZORPAY, CASHFREE, or PAYU.`
      );
    }
    if (!apiKey || !apiSecret || apiKey.startsWith('rzp_test_') || apiSecret.includes('local_dev')) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYMENT_CONFIG_INVALID',
        'PAYMENT_LIVE_MODE_ENABLED=true requires valid live PAYMENT_PROVIDER_API_KEY and PAYMENT_PROVIDER_API_SECRET.'
      );
    }
    if (!webhookSecret || webhookSecret.length < 16 || webhookSecret.includes('dev_only')) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYMENT_CONFIG_INVALID',
        'PAYMENT_LIVE_MODE_ENABLED=true requires a strong PAYMENT_WEBHOOK_SECRET (minimum 16 characters).'
      );
    }
  }

  if (payoutLive) {
    const mode = (env.PAYOUT_PROVIDER_MODE ?? '').trim().toUpperCase();
    const provider = (env.PAYOUT_PROVIDER_NAME ?? '').trim().toUpperCase();
    const apiKey = env.PAYOUT_PROVIDER_API_KEY?.trim() || '';
    const apiSecret = env.PAYOUT_PROVIDER_API_SECRET?.trim() || '';
    const webhookSecret = env.PAYOUT_WEBHOOK_SECRET?.trim() || '';
    const sourceAccount = env.PAYOUT_SOURCE_ACCOUNT_NUMBER?.trim() || '';
    const paymentSecret = env.PAYMENT_PROVIDER_API_SECRET?.trim() || '';
    const paymentWebhookSecret = env.PAYMENT_WEBHOOK_SECRET?.trim() || '';

    if (mode !== 'LIVE') {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        'PAYOUT_LIVE_MODE_ENABLED=true requires PAYOUT_PROVIDER_MODE="LIVE".'
      );
    }
    if (!['RAZORPAYX', 'CASHFREE_PAYOUTS'].includes(provider)) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        `Unsupported live PAYOUT_PROVIDER_NAME="${provider}". Expected RAZORPAYX or CASHFREE_PAYOUTS.`
      );
    }
    if (!apiKey || !apiSecret || !sourceAccount || apiKey.startsWith('rzp_test_')) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        'PAYOUT_LIVE_MODE_ENABLED=true requires valid live PAYOUT_PROVIDER_API_KEY, PAYOUT_PROVIDER_API_SECRET, and PAYOUT_SOURCE_ACCOUNT_NUMBER.'
      );
    }
    if (!webhookSecret || webhookSecret.length < 16 || webhookSecret.includes('dev_only')) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        'PAYOUT_LIVE_MODE_ENABLED=true requires a strong PAYOUT_WEBHOOK_SECRET (minimum 16 characters).'
      );
    }
    if (paymentSecret && apiSecret === paymentSecret) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        'PAYOUT_PROVIDER_API_SECRET must be separate from PAYMENT_PROVIDER_API_SECRET.'
      );
    }
    if (paymentWebhookSecret && webhookSecret === paymentWebhookSecret) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        'PAYOUT_WEBHOOK_SECRET must be separate from PAYMENT_WEBHOOK_SECRET.'
      );
    }
    if (!payoutEncKey || payoutEncKey.length < 32) {
      throw new FinancialLiveConfigError(
        'ERR_LIVE_PAYOUT_CONFIG_INVALID',
        'PAYOUT_LIVE_MODE_ENABLED=true requires a 32+ character FINANCE_PAYOUT_ENCRYPTION_KEY.'
      );
    }
  }
}

function buildUpiIntentUri(params: {
  readonly merchantVpa: string;
  readonly merchantName: string;
  readonly transactionRef: string;
  readonly orderReference: string;
  readonly amountPaise: number;
}): string {
  const amountInr = (params.amountPaise / 100).toFixed(2);
  const query = new URLSearchParams({
    pa: params.merchantVpa,
    pn: params.merchantName,
    tr: params.transactionRef,
    tn: `KrishiSetu Order ${params.orderReference}`,
    am: amountInr,
    cu: 'INR',
  });
  return `upi://pay?${query.toString()}`;
}

/**
 * Primary Indian Payment Gateway Adapter (Razorpay Orders / UPI Intent / UPI QR /
 * Checkout / NetBanking / Cards / Refunds / Settlements).
 * Operates safely in SANDBOX mode by default; LIVE mode strictly gated behind
 * PAYMENT_LIVE_MODE_ENABLED=true and validated server credentials.
 */
export class RazorpayPaymentGatewayAdapter implements PaymentProviderAdapter {
  public readonly providerKey: PaymentProviderType;

  constructor(providerKey: PaymentProviderType = 'RAZORPAY') {
    this.providerKey = providerKey;
  }

  public createPaymentIntent(input: PaymentIntentInput): PaymentIntentResult {
    const liveMode = isPaymentLiveModeEnabled(process.env);
    if (liveMode) {
      validateFinancialLiveModeConfiguration(process.env);
    }
    const modeLabel: 'SANDBOX' | 'LIVE' = liveMode ? 'LIVE' : 'SANDBOX';
    const paymentMode: PaymentExecutionMode = liveMode ? 'LIVE_ADAPTER' : 'SANDBOX';
    const suffix = input.paymentId.replace(/-/g, '').slice(-12);
    const providerOrderId = `order_${liveMode ? 'rzp' : 'rzp_sbx'}_${suffix}`;
    const providerIntentId = `intent_${liveMode ? 'rzp' : 'rzp_sbx'}_${suffix}`;
    const merchantVpa = process.env.PAYMENT_MERCHANT_VPA?.trim() || 'krishisetu@icici';
    const expiresAt =
      input.expiresAtIso ||
      new Date(
        Date.now() +
          Math.max(5, Number(process.env.PAYMENT_INTENT_EXPIRY_MINUTES ?? '30')) * 60_000
      ).toISOString();

    const isUpiMethod =
      input.paymentMethod === 'UPI' ||
      input.paymentMethod === 'UPI_INTENT' ||
      input.paymentMethod === 'UPI_QR';
    const upiIntentUri = isUpiMethod
      ? buildUpiIntentUri({
          merchantVpa,
          merchantName: 'KrishiSetu Agri Marketplace',
          transactionRef: input.paymentReference,
          orderReference: input.orderReference,
          amountPaise: input.amountPaise,
        })
      : null;

    const checkoutFlow =
      input.paymentMethod === 'UPI_INTENT'
        ? 'UPI_INTENT'
        : input.paymentMethod === 'UPI_QR' || input.paymentMethod === 'UPI'
          ? 'UPI_QR'
          : input.paymentMethod === 'BANK_TRANSFER'
            ? 'BANK_TRANSFER_NEFT_RTGS'
            : 'GATEWAY_CHECKOUT';

    // Public key ID ONLY (never expose API secret or webhook secret to frontend)
    const configuredPublicKey = process.env.PAYMENT_PROVIDER_API_KEY?.trim() || '';
    const publicKeyId =
      configuredPublicKey && (configuredPublicKey.startsWith('rzp_test_') || liveMode)
        ? configuredPublicKey
        : 'rzp_test_krishisetu_sandbox';

    const checkoutPayload: PaymentCheckoutPayload = {
      providerName: this.providerKey,
      providerMode: modeLabel,
      providerOrderId,
      publicKeyId,
      amountPaise: input.amountPaise,
      currencyCode: 'INR',
      orderReference: input.orderReference,
      paymentReference: input.paymentReference,
      upiIntentUri,
      upiQrPayload: upiIntentUri,
      checkoutFlow,
      bankTransferInstructions:
        input.paymentMethod === 'BANK_TRANSFER'
          ? {
              beneficiaryName: 'KrishiSetu Escrow Collection Account',
              referenceCode: input.paymentReference,
              note: `Quote ${input.paymentReference} in NEFT/RTGS/IMPS remarks for automated reconciliation.`,
            }
          : null,
      expiresAt,
    };

    return {
      providerName: this.providerKey,
      paymentMode,
      executionMode: paymentMode,
      providerIntentId,
      providerOrderId,
      initialStatus: 'PAYMENT_INITIATED',
      sandboxNotice: liveMode
        ? 'Live Razorpay gateway order created. Awaiting verified provider webhook confirmation.'
        : 'Razorpay Sandbox payment intent created (no real INR movement). Awaiting signed webhook confirmation.',
      checkoutPayload,
      metadata: {
        adapter: 'RazorpayPaymentGatewayAdapter',
        providerMode: modeLabel,
        providerOrderId,
        checkoutFlow,
        merchantId: process.env.PAYMENT_MERCHANT_ID?.trim() || 'krishisetu_sandbox_merchant',
        realMoneyMovement: liveMode,
      },
    };
  }

  public executeRefund(input: RefundExecutionInput): RefundExecutionResult {
    const liveMode = isPaymentLiveModeEnabled(process.env);
    if (liveMode) {
      validateFinancialLiveModeConfiguration(process.env);
    }
    const suffix = createHash('sha256')
      .update(`${input.idempotencyKey}|${input.refundReference}|${input.amountPaise}`)
      .digest('hex')
      .slice(0, 14);
    const providerRefundReference =
      input.explicitProviderRefundRef?.trim() ||
      `rfnd_${liveMode ? 'rzp' : 'rzp_sbx'}_${suffix}`;
    const payload = {
      adapter: 'RazorpayPaymentGatewayAdapter',
      providerMode: liveMode ? 'LIVE' : 'SANDBOX',
      providerRefundId: providerRefundReference,
      gatewayPaymentReference: input.gatewayPaymentReference ?? input.originalGatewayReference ?? null,
      amountPaise: input.amountPaise,
      currency: 'INR',
      status: 'pending',
      realMoneyMovement: liveMode,
    };
    return {
      providerName: this.providerKey,
      providerRefundReference,
      transactionStatus: 'PROCESSING',
      asyncConfirmationRequired: true,
      failureReason: null,
      payload,
      providerPayload: payload,
    };
  }

  public verifyWebhookSignature(
    rawBody: Buffer | string,
    signatureHeader: string | undefined | null,
    env: Record<string, string | undefined> = process.env
  ): WebhookSignatureVerificationResult {
    return verifyHmacSha256Signature(rawBody, signatureHeader, getPaymentWebhookSecret(env));
  }

  public async fetchProviderTransactionStatus(
    params: {
      readonly providerOrderId: string | null;
      readonly gatewayReference: string | null;
      readonly paymentReference: string;
      readonly expectedAmountPaise: number;
    },
    env: Record<string, string | undefined> = process.env
  ): Promise<ProviderTransactionStatusResult> {
    const liveMode = isPaymentLiveModeEnabled(env);
    const rawHttpFlag = env.PAYMENT_PROVIDER_HTTP_ENABLED?.trim().toLowerCase();
    const httpExplicitlyDisabled = rawHttpFlag === 'false';
    const httpEnabled = rawHttpFlag === 'true';
    const apiKey = env.PAYMENT_PROVIDER_API_KEY?.trim() || '';
    const apiSecret = env.PAYMENT_PROVIDER_API_SECRET?.trim() || '';

    // Real Razorpay REST lookup ONLY when outbound HTTP is not explicitly disabled
    // and either live mode or explicit remote test HTTP is enabled with credentials.
    if (
      !httpExplicitlyDisabled &&
      (liveMode || httpEnabled) &&
      apiKey &&
      apiSecret &&
      params.gatewayReference
    ) {
      const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
      const response = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.gatewayReference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: 'application/json',
          },
        }
      );
      if (response.status === 404) {
        return {
          providerName: this.providerKey,
          providerOrderId: params.providerOrderId,
          gatewayReference: params.gatewayReference,
          paymentReference: params.paymentReference,
          providerStatus: 'NOT_FOUND',
          capturedAmountPaise: 0,
          currencyCode: 'INR',
          providerFeePaise: 0,
          providerTaxPaise: 0,
          netSettlementPaise: 0,
          settlementReference: null,
          settledAtIso: null,
          rawSanitized: { httpStatus: 404 },
        };
      }
      if (response.ok) {
        const body = (await response.json()) as Record<string, unknown>;
        const fee = Number(body.fee ?? 0) || 0;
        const tax = Number(body.tax ?? 0) || 0;
        const amount = Number(body.amount ?? 0) || 0;
        const rzpStatus = String(body.status ?? '').toLowerCase();
        const mappedStatus =
          rzpStatus === 'captured'
            ? 'CAPTURED'
            : rzpStatus === 'authorized'
              ? 'AUTHORIZED'
              : rzpStatus === 'refunded'
                ? 'REFUNDED'
                : rzpStatus === 'failed'
                  ? 'FAILED'
                  : 'PENDING';
        return {
          providerName: this.providerKey,
          providerOrderId: typeof body.order_id === 'string' ? body.order_id : params.providerOrderId,
          gatewayReference: typeof body.id === 'string' ? body.id : params.gatewayReference,
          paymentReference: params.paymentReference,
          providerStatus: mappedStatus,
          capturedAmountPaise: Math.trunc(amount),
          currencyCode: String(body.currency ?? 'INR').toUpperCase(),
          providerFeePaise: Math.trunc(fee),
          providerTaxPaise: Math.trunc(tax),
          netSettlementPaise: Math.max(0, Math.trunc(amount - fee - tax)),
          settlementReference:
            typeof body.acquirer_data === 'object' && body.acquirer_data !== null
              ? String((body.acquirer_data as Record<string, unknown>).rrn ?? '') || null
              : null,
          settledAtIso: mappedStatus === 'CAPTURED' ? new Date().toISOString() : null,
          rawSanitized: sanitizeProviderMetadata(body),
        };
      }
    }

    // Deterministic sandbox verification response (no external network call or real money movement)
    const feePaise = Math.round(params.expectedAmountPaise * 0.015); // 1.50% simulated sandbox MDR
    const taxPaise = Math.round(feePaise * 0.18); // 18% GST on MDR
    return {
      providerName: this.providerKey,
      providerOrderId: params.providerOrderId,
      gatewayReference: params.gatewayReference,
      paymentReference: params.paymentReference,
      providerStatus: params.gatewayReference ? 'CAPTURED' : 'PENDING',
      capturedAmountPaise: params.gatewayReference ? params.expectedAmountPaise : 0,
      currencyCode: 'INR',
      providerFeePaise: params.gatewayReference ? feePaise : 0,
      providerTaxPaise: params.gatewayReference ? taxPaise : 0,
      netSettlementPaise: params.gatewayReference
        ? Math.max(0, params.expectedAmountPaise - feePaise - taxPaise)
        : 0,
      settlementReference: params.gatewayReference
        ? `setl_rzp_sbx_${params.paymentReference.replace(/[^A-Z0-9]/gi, '').slice(-8)}`
        : null,
      settledAtIso: params.gatewayReference ? new Date().toISOString() : null,
      rawSanitized: {
        mode: 'SANDBOX',
        provider: this.providerKey,
        verifiedAt: new Date().toISOString(),
      },
    };
  }
}

/**
 * Sandbox Mock Adapter (GC-10 backward-compatible default for automated tests & safe sandbox testing).
 * Never transfers real money or calls external production gateways.
 */
export class SandboxMockPaymentAdapter implements PaymentProviderAdapter {
  public readonly providerKey: PaymentProviderType;

  constructor(providerKey: PaymentProviderType = 'SANDBOX_MOCK') {
    this.providerKey = providerKey;
  }

  public createPaymentIntent(input: PaymentIntentInput): PaymentIntentResult {
    const suffix = input.paymentId.replace(/-/g, '').slice(-10).toUpperCase();
    const providerOrderId = `order_sbx_${suffix}`;
    const providerIntentId = `SBX-INTENT-${suffix}`;
    const merchantVpa = process.env.PAYMENT_MERCHANT_VPA?.trim() || 'krishisetu@icici';
    const expiresAt =
      input.expiresAtIso || new Date(Date.now() + 30 * 60_000).toISOString();
    const upiIntentUri =
      input.paymentMethod === 'UPI' ||
      input.paymentMethod === 'UPI_INTENT' ||
      input.paymentMethod === 'UPI_QR'
        ? buildUpiIntentUri({
            merchantVpa,
            merchantName: 'KrishiSetu Sandbox',
            transactionRef: input.paymentReference,
            orderReference: input.orderReference,
            amountPaise: input.amountPaise,
          })
        : null;

    return {
      providerName: this.providerKey,
      paymentMode: 'SANDBOX',
      executionMode: 'SANDBOX',
      providerIntentId,
      providerOrderId,
      initialStatus: 'PAYMENT_INITIATED',
      sandboxNotice:
        'Sandbox payment intent created (simulated test mode; no real money movement).',
      checkoutPayload: {
        providerName: this.providerKey,
        providerMode: 'SANDBOX',
        providerOrderId,
        publicKeyId: 'sbx_public_mock_key',
        amountPaise: input.amountPaise,
        currencyCode: 'INR',
        orderReference: input.orderReference,
        paymentReference: input.paymentReference,
        upiIntentUri,
        upiQrPayload: upiIntentUri,
        checkoutFlow:
          input.paymentMethod === 'UPI_INTENT'
            ? 'UPI_INTENT'
            : input.paymentMethod === 'UPI_QR' || input.paymentMethod === 'UPI'
              ? 'UPI_QR'
              : input.paymentMethod === 'BANK_TRANSFER'
                ? 'BANK_TRANSFER_NEFT_RTGS'
                : 'GATEWAY_CHECKOUT',
        bankTransferInstructions: null,
        expiresAt,
      },
      metadata: {
        adapter: 'SandboxMockPaymentAdapter',
        providerOrderId,
        simulatedOnly: true,
        realMoneyMovement: false,
      },
    };
  }

  public executeRefund(input: RefundExecutionInput): RefundExecutionResult {
    const suffix = createHash('sha256')
      .update(`${input.idempotencyKey}|${input.refundReference}|${input.amountPaise}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
    const providerRefundReference =
      input.explicitProviderRefundRef?.trim() || `SBX-RFND-${suffix}`;
    const payload = {
      adapter: 'SandboxMockPaymentAdapter',
      simulatedOnly: true,
      realMoneyMovement: false,
      amountPaise: input.amountPaise,
      currencyCode: input.currencyCode ?? 'INR',
    };
    return {
      providerName: this.providerKey,
      providerRefundReference,
      transactionStatus: 'COMPLETED',
      asyncConfirmationRequired: false,
      failureReason: null,
      payload,
      providerPayload: payload,
    };
  }

  public verifyWebhookSignature(
    rawBody: Buffer | string,
    signatureHeader: string | undefined | null,
    env: Record<string, string | undefined> = process.env
  ): WebhookSignatureVerificationResult {
    return verifyHmacSha256Signature(rawBody, signatureHeader, getPaymentWebhookSecret(env));
  }
}

/**
 * Manual / Offline Payment Recorder Adapter for Bank NEFT/IMPS/RTGS,
 * Cash (if policy-enabled), or offline evidence-backed payment reconciliation.
 */
export class ManualRecordPaymentAdapter implements PaymentProviderAdapter {
  public readonly providerKey: PaymentProviderType = 'MANUAL_OFFLINE';

  public createPaymentIntent(input: PaymentIntentInput): PaymentIntentResult {
    const suffix = input.paymentId.replace(/-/g, '').slice(-10).toUpperCase();
    const providerOrderId = `manual_ord_${suffix}`;
    const expiresAt =
      input.expiresAtIso || new Date(Date.now() + 24 * 60 * 60_000).toISOString();
    return {
      providerName: 'MANUAL_OFFLINE',
      paymentMode: 'MANUAL',
      executionMode: 'MANUAL',
      providerIntentId: `MAN-REC-${suffix}`,
      providerOrderId,
      initialStatus: 'PAYMENT_PENDING',
      sandboxNotice:
        'Manual offline payment recorded. Requires finance administrator confirmation and reconciliation.',
      checkoutPayload: {
        providerName: 'MANUAL_OFFLINE',
        providerMode: 'MANUAL',
        providerOrderId,
        publicKeyId: null,
        amountPaise: input.amountPaise,
        currencyCode: 'INR',
        orderReference: input.orderReference,
        paymentReference: input.paymentReference,
        upiIntentUri: null,
        upiQrPayload: null,
        checkoutFlow: 'MANUAL_OFFLINE',
        bankTransferInstructions: {
          beneficiaryName: 'KrishiSetu Offline Collection Desk',
          referenceCode: input.paymentReference,
          note: 'Requires finance administrator evidence verification and reconciliation.',
        },
        expiresAt,
      },
      metadata: {
        adapter: 'ManualRecordPaymentAdapter',
        manualEvidenceReference: input.manualEvidenceReference ?? null,
        requiresAdminReconciliation: true,
      },
    };
  }

  public executeRefund(input: RefundExecutionInput): RefundExecutionResult {
    const suffix = createHash('sha256')
      .update(`${input.idempotencyKey}|MANUAL|${input.refundReference}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase();
    const providerRefundReference =
      input.explicitProviderRefundRef?.trim() || `MAN-RFND-${suffix}`;
    const payload = {
      adapter: 'ManualRecordPaymentAdapter',
      manualReversalRecorded: true,
      amountPaise: input.amountPaise,
    };
    return {
      providerName: 'MANUAL_OFFLINE',
      providerRefundReference,
      transactionStatus: 'COMPLETED',
      asyncConfirmationRequired: false,
      failureReason: null,
      payload,
      providerPayload: payload,
    };
  }
}

export class PaymentProviderRegistry {
  private readonly adapters: ReadonlyMap<PaymentProviderType, PaymentProviderAdapter>;

  constructor() {
    this.adapters = new Map<PaymentProviderType, PaymentProviderAdapter>([
      ['SANDBOX_MOCK', new SandboxMockPaymentAdapter('SANDBOX_MOCK')],
      ['RAZORPAY', new RazorpayPaymentGatewayAdapter('RAZORPAY')],
      ['CASHFREE', new RazorpayPaymentGatewayAdapter('CASHFREE')],
      ['PAYU', new RazorpayPaymentGatewayAdapter('PAYU')],
      ['UPI_ADAPTER', new RazorpayPaymentGatewayAdapter('UPI_ADAPTER')],
      ['GATEWAY_ADAPTER', new RazorpayPaymentGatewayAdapter('GATEWAY_ADAPTER')],
      ['BANK_NEFT_IMPS', new RazorpayPaymentGatewayAdapter('BANK_NEFT_IMPS')],
      ['MANUAL_OFFLINE', new ManualRecordPaymentAdapter()],
    ]);
  }

  public resolve(provider: PaymentProviderType): PaymentProviderAdapter {
    const found = this.adapters.get(provider);
    if (!found) {
      return this.adapters.get('SANDBOX_MOCK')!;
    }
    return found;
  }

  public resolveAdapter(
    paymentMethod: PaymentMethodType,
    requestedProvider?: PaymentProviderType
  ): PaymentProviderAdapter {
    if (requestedProvider && this.adapters.has(requestedProvider)) {
      return this.adapters.get(requestedProvider)!;
    }
    if (paymentMethod === 'MANUAL_RECORD' || paymentMethod === 'CASH') {
      return this.adapters.get('MANUAL_OFFLINE')!;
    }
    if (!isPaymentLiveModeEnabled(process.env)) {
      return this.adapters.get('SANDBOX_MOCK')!;
    }
    if (
      paymentMethod === 'UPI_INTENT' ||
      paymentMethod === 'UPI_QR' ||
      paymentMethod === 'NET_BANKING' ||
      paymentMethod === 'CARD'
    ) {
      return this.adapters.get('RAZORPAY')!;
    }
    return this.adapters.get('SANDBOX_MOCK')!;
  }
}

// ============================================================================
// SENSITIVE PAYOUT ACCOUNT ENCRYPTION (AES-256-GCM WITH KEY ROTATION) & MASKING
// ============================================================================

function derive32ByteKey(rawSecret: string): Buffer {
  const trimmed = rawSecret.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  return createHash('sha256').update(trimmed).digest();
}

function getActivePayoutEncryptionKeyMaterial(
  env: Record<string, string | undefined> = process.env
): { readonly keyId: string; readonly key: Buffer } {
  const configured = env.FINANCE_PAYOUT_ENCRYPTION_KEY?.trim();
  const backupKey = env.BACKUP_ENCRYPTION_KEY?.trim();
  if (configured && backupKey && configured === backupKey) {
    throw new FinancialLiveConfigError(
      'ERR_ENCRYPTION_KEY_SEPARATION_VIOLATION',
      'FINANCE_PAYOUT_ENCRYPTION_KEY cannot reuse BACKUP_ENCRYPTION_KEY.'
    );
  }
  const keyId = env.FINANCE_PAYOUT_ENCRYPTION_KEY_ID?.trim() || 'v2-primary';
  if (configured && configured.length >= 32) {
    return { keyId, key: derive32ByteKey(configured) };
  }
  if (env.NODE_ENV === 'production') {
    throw new FinancialLiveConfigError(
      'ERR_MISSING_PAYOUT_ENCRYPTION_KEY',
      'FINANCE_PAYOUT_ENCRYPTION_KEY (32+ chars) is mandatory in production.'
    );
  }
  // Safe deterministic non-production fallback (never reused from backup keys)
  return {
    keyId,
    key: derive32ByteKey('krishisetu-gc12-local-dev-payout-aes256-key-only-v2'),
  };
}

function parsePreviousEncryptionKeys(
  env: Record<string, string | undefined> = process.env
): Map<string, Buffer> {
  const map = new Map<string, Buffer>();
  const raw = env.FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS?.trim();
  if (raw) {
    for (const pair of raw.split(',')) {
      const trimmed = pair.trim();
      if (!trimmed) continue;
      const colonIdx = trimmed.indexOf(':');
      const eqIdx = trimmed.indexOf('=');
      const idx =
        colonIdx > 0 && eqIdx > 0
          ? Math.min(colonIdx, eqIdx)
          : colonIdx > 0
            ? colonIdx
            : eqIdx;
      if (idx > 0 && idx < trimmed.length - 1) {
        const keyId = trimmed.slice(0, idx).trim();
        const secret = trimmed.slice(idx + 1).trim();
        if (keyId && secret) {
          map.set(keyId, derive32ByteKey(secret));
        }
      }
    }
  }
  // Always include GC-10 local dev legacy key for non-production backwards compatibility
  if (env.NODE_ENV !== 'production' && !map.has('v1-legacy-dev')) {
    map.set(
      'v1-legacy-dev',
      derive32ByteKey('krishisetu-gc10-local-dev-payout-encryption-key-only')
    );
  }
  return map;
}

export function maskBankAccountNumber(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, '');
  if (clean.length <= 4) {
    return 'XXXX';
  }
  return `${'X'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function maskUpiId(upiId: string): string {
  const clean = upiId.trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 1) {
    return `***${clean.slice(Math.max(0, atIndex))}`;
  }
  const local = clean.slice(0, atIndex);
  const handle = clean.slice(atIndex);
  const visiblePrefix = local.slice(0, Math.min(2, local.length));
  return `${visiblePrefix}${'*'.repeat(Math.max(3, local.length - visiblePrefix.length))}${handle}`;
}

export function computePayoutAccountFingerprint(
  methodOrInput:
    | 'BANK_ACCOUNT'
    | 'UPI'
    | {
        readonly payoutMethod: 'BANK_ACCOUNT' | 'UPI';
        readonly ifscCode?: string | null;
        readonly accountNumber?: string | null;
        readonly upiId?: string | null;
      },
  primaryValue?: string,
  ifscCode?: string | null
): string {
  if (typeof methodOrInput === 'string') {
    const normalized =
      methodOrInput === 'BANK_ACCOUNT'
        ? `BANK|${(ifscCode ?? '').trim().toUpperCase()}|${(primaryValue ?? '').replace(/\s+/g, '')}`
        : `UPI|${(primaryValue ?? '').trim().toLowerCase()}`;
    return createHash('sha256').update(normalized).digest('hex');
  }
  const normalized =
    methodOrInput.payoutMethod === 'BANK_ACCOUNT'
      ? `BANK|${(methodOrInput.ifscCode ?? '').trim().toUpperCase()}|${(methodOrInput.accountNumber ?? '').replace(/\s+/g, '')}`
      : `UPI|${(methodOrInput.upiId ?? '').trim().toLowerCase()}`;
  return createHash('sha256').update(normalized).digest('hex');
}

export function encryptSensitivePayoutPayloadWithMeta(
  plain: Record<string, string | null>,
  env: Record<string, string | undefined> = process.env
): { readonly ciphertext: string; readonly keyVersion: string; readonly keyId: string } {
  const { keyId, key } = getActivePayoutEncryptionKeyMaterial(env);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encoded = Buffer.concat([
    cipher.update(JSON.stringify(plain), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: `v2:${keyId}:${iv.toString('base64')}:${authTag.toString('base64')}:${encoded.toString('base64')}`,
    keyVersion: 'v2',
    keyId,
  };
}

export function encryptSensitivePayoutPayload(
  plain: Record<string, string | null>,
  env: Record<string, string | undefined> = process.env
): string {
  return encryptSensitivePayoutPayloadWithMeta(plain, env).ciphertext;
}

function decryptAesGcmParts(
  key: Buffer,
  ivB64: string,
  tagB64: string,
  dataB64: string
): Record<string, string | null> {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(plain) as Record<string, string | null>;
}

export function decryptSensitivePayoutPayload(
  ciphertext: string,
  env: Record<string, string | undefined> = process.env
): Record<string, string | null> {
  const parts = ciphertext.split(':');
  const active = getActivePayoutEncryptionKeyMaterial(env);
  const previousKeys = parsePreviousEncryptionKeys(env);

  // Version 2 format: v2:<keyId>:<ivB64>:<tagB64>:<dataB64>
  if (parts.length === 5 && parts[0] === 'v2') {
    const [, keyId, ivB64, tagB64, dataB64] = parts;
    const candidateKeys: Buffer[] = [];
    if (keyId === active.keyId) {
      candidateKeys.push(active.key);
    }
    const prevById = previousKeys.get(keyId);
    if (prevById) {
      candidateKeys.push(prevById);
    }
    if (keyId !== active.keyId) {
      candidateKeys.push(active.key);
    }
    for (const [id, k] of previousKeys.entries()) {
      if (id !== keyId) {
        candidateKeys.push(k);
      }
    }
    for (const candidate of candidateKeys) {
      try {
        return decryptAesGcmParts(candidate, ivB64, tagB64, dataB64);
      } catch {
        // Try next rotated key
      }
    }
    throw new Error('Unable to decrypt v2 payout account payload with active or rotated keys.');
  }

  // Legacy GC-10 Version 1 format: v1:<ivB64>:<tagB64>:<dataB64>
  if (parts.length === 4 && parts[0] === 'v1') {
    const [, ivB64, tagB64, dataB64] = parts;
    const candidates = [active.key, ...previousKeys.values()];
    for (const candidate of candidates) {
      try {
        return decryptAesGcmParts(candidate, ivB64, tagB64, dataB64);
      } catch {
        // Try next key
      }
    }
    throw new Error('Unable to decrypt legacy v1 payout account payload.');
  }

  throw new Error('Invalid encrypted payout account payload format.');
}

export function reEncryptSensitivePayoutPayload(
  existingCiphertext: string,
  env: Record<string, string | undefined> = process.env
): { readonly ciphertext: string; readonly keyVersion: string; readonly keyId: string } {
  const plain = decryptSensitivePayoutPayload(existingCiphertext, env);
  return encryptSensitivePayoutPayloadWithMeta(plain, env);
}
