import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import type {
  PaymentExecutionMode,
  PaymentMethodType,
  PaymentProviderType,
  PayoutMethodType,
} from '../dto/financial-management.dto';

// ============================================================================
// GC-10: PROVIDER-INDEPENDENT PAYMENT ADAPTER & PAYOUT ACCOUNT ENCRYPTION
// ============================================================================

export interface PaymentIntentRequest {
  readonly paymentId: string;
  readonly paymentReference: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly amountPaise: number;
  readonly currencyCode: 'INR';
  readonly paymentMethod: PaymentMethodType;
  readonly clientPaymentId: string;
  readonly manualEvidenceReference?: string | null;
}

export interface PaymentIntentResult {
  readonly providerName: PaymentProviderType;
  readonly executionMode: PaymentExecutionMode;
  readonly providerIntentId: string;
  readonly initialStatus: 'PAYMENT_PENDING' | 'PAYMENT_INITIATED' | 'PAYMENT_PROCESSING';
  readonly requiresExternalConfirmation: boolean;
  readonly sandboxNotice: string | null;
  readonly metadata: Record<string, unknown>;
}

export interface PaymentRefundExecutionRequest {
  readonly refundRequestId: string;
  readonly refundReference: string;
  readonly originalGatewayReference: string | null;
  readonly amountPaise: number;
  readonly idempotencyKey: string;
  readonly explicitProviderRefundRef?: string | null;
}

export interface PaymentRefundExecutionResult {
  readonly providerName: PaymentProviderType;
  readonly providerRefundReference: string;
  readonly status: 'COMPLETED';
  readonly payload: Record<string, unknown>;
}

export interface PaymentProviderAdapter {
  readonly providerName: PaymentProviderType;
  readonly executionMode: PaymentExecutionMode;
  createPaymentIntent(req: PaymentIntentRequest): PaymentIntentResult;
  executeRefund(req: PaymentRefundExecutionRequest): PaymentRefundExecutionResult;
}

/**
 * Sandbox/Mock Payment Adapter:
 * - Never auto-confirms a payment as real received money.
 * - Creates an unconfirmed PAYMENT_INITIATED intent requiring an explicit
 *   verified confirmation/callback with a gateway reference.
 */
export class SandboxMockPaymentAdapter implements PaymentProviderAdapter {
  public readonly providerName: PaymentProviderType;
  public readonly executionMode: PaymentExecutionMode = 'SANDBOX';

  constructor(providerName: PaymentProviderType = 'SANDBOX_MOCK') {
    this.providerName = providerName;
  }

  public createPaymentIntent(req: PaymentIntentRequest): PaymentIntentResult {
    const suffix = req.paymentId.replace(/-/g, '').slice(-10).toUpperCase();
    return {
      providerName: this.providerName,
      executionMode: 'SANDBOX',
      providerIntentId: `SBX-INT-${suffix}`,
      initialStatus: 'PAYMENT_INITIATED',
      requiresExternalConfirmation: true,
      sandboxNotice:
        'Sandbox payment intent created. Funds are NOT settled until verified callback/reconciliation confirmation is recorded.',
      metadata: {
        adapter: this.providerName,
        mode: 'SANDBOX',
        method: req.paymentMethod,
        orderReference: req.orderReference,
      },
    };
  }

  public executeRefund(req: PaymentRefundExecutionRequest): PaymentRefundExecutionResult {
    const suffix = req.refundRequestId.replace(/-/g, '').slice(-10).toUpperCase();
    const ref =
      req.explicitProviderRefundRef && req.explicitProviderRefundRef.trim().length > 0
        ? req.explicitProviderRefundRef.trim()
        : `SBX-RFD-${suffix}`;
    return {
      providerName: this.providerName,
      providerRefundReference: ref,
      status: 'COMPLETED',
      payload: {
        adapter: this.providerName,
        mode: 'SANDBOX',
        originalGatewayReference: req.originalGatewayReference,
        refundReference: req.refundReference,
        amountPaise: req.amountPaise,
      },
    };
  }
}

/**
 * Manual / Offline Payment Recording Adapter (Bank Transfer / Cash / Manual Record):
 * - Always starts in PAYMENT_PENDING (unverified) until verified & confirmed.
 */
export class ManualRecordPaymentAdapter implements PaymentProviderAdapter {
  public readonly providerName: PaymentProviderType = 'MANUAL_OFFLINE';
  public readonly executionMode: PaymentExecutionMode = 'MANUAL';

  public createPaymentIntent(req: PaymentIntentRequest): PaymentIntentResult {
    const suffix = req.paymentId.replace(/-/g, '').slice(-10).toUpperCase();
    return {
      providerName: 'MANUAL_OFFLINE',
      executionMode: 'MANUAL',
      providerIntentId: `MAN-REC-${suffix}`,
      initialStatus: 'PAYMENT_PENDING',
      requiresExternalConfirmation: true,
      sandboxNotice:
        'Manual payment record submitted. Awaits verification and reconciliation confirmation before being treated as received.',
      metadata: {
        adapter: 'MANUAL_OFFLINE',
        mode: 'MANUAL',
        method: req.paymentMethod,
        evidenceReference: req.manualEvidenceReference ?? null,
      },
    };
  }

  public executeRefund(req: PaymentRefundExecutionRequest): PaymentRefundExecutionResult {
    const suffix = req.refundRequestId.replace(/-/g, '').slice(-10).toUpperCase();
    const ref =
      req.explicitProviderRefundRef && req.explicitProviderRefundRef.trim().length > 0
        ? req.explicitProviderRefundRef.trim()
        : `MAN-RFD-${suffix}`;
    return {
      providerName: 'MANUAL_OFFLINE',
      providerRefundReference: ref,
      status: 'COMPLETED',
      payload: {
        adapter: 'MANUAL_OFFLINE',
        mode: 'MANUAL',
        originalGatewayReference: req.originalGatewayReference,
        amountPaise: req.amountPaise,
      },
    };
  }
}

export class PaymentProviderRegistry {
  private readonly adapters: ReadonlyMap<PaymentProviderType, PaymentProviderAdapter>;

  constructor() {
    this.adapters = new Map<PaymentProviderType, PaymentProviderAdapter>([
      ['SANDBOX_MOCK', new SandboxMockPaymentAdapter('SANDBOX_MOCK')],
      ['UPI_ADAPTER', new SandboxMockPaymentAdapter('UPI_ADAPTER')],
      ['GATEWAY_ADAPTER', new SandboxMockPaymentAdapter('GATEWAY_ADAPTER')],
      ['BANK_NEFT_IMPS', new SandboxMockPaymentAdapter('BANK_NEFT_IMPS')],
      ['MANUAL_OFFLINE', new ManualRecordPaymentAdapter()],
    ]);
  }

  public resolveAdapter(
    method: PaymentMethodType,
    requestedProvider?: PaymentProviderType
  ): PaymentProviderAdapter {
    if (requestedProvider && this.adapters.has(requestedProvider)) {
      return this.adapters.get(requestedProvider)!;
    }
    if (method === 'MANUAL_RECORD' || method === 'CASH') {
      return this.adapters.get('MANUAL_OFFLINE')!;
    }
    if (method === 'UPI') {
      return this.adapters.get('UPI_ADAPTER')!;
    }
    if (method === 'BANK_TRANSFER') {
      return this.adapters.get('BANK_NEFT_IMPS')!;
    }
    return this.adapters.get('SANDBOX_MOCK')!;
  }
}

// ============================================================================
// PAYOUT ACCOUNT ENCRYPTION (AES-256-GCM) & STRICT MASKING
// ============================================================================

let ephemeralDevKeyCache: Buffer | null = null;

function resolvePayoutEncryptionKey(): Buffer {
  const configured = process.env.FINANCE_PAYOUT_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 16) {
    return createHash('sha256').update(configured).digest();
  }
  if (!ephemeralDevKeyCache) {
    // In non-production / PGLite environments without an explicit env secret,
    // use a deterministic in-process ephemeral key (never hardcoded literal secret).
    const fallbackSeed =
      process.env.LOCAL_DEV_KMS_KEK_ID?.trim() ||
      randomBytes(32).toString('hex');
    ephemeralDevKeyCache = createHash('sha256').update(fallbackSeed).digest();
  }
  return ephemeralDevKeyCache;
}

export function encryptSensitivePayoutPayload(payload: Record<string, string | null>): string {
  const key = resolvePayoutEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitivePayoutPayload(ciphertext: string): Record<string, string | null> {
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('ERR_INVALID_ENCRYPTED_PAYOUT_PAYLOAD');
  }
  const key = resolvePayoutEncryptionKey();
  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  return JSON.parse(decrypted) as Record<string, string | null>;
}

export function maskBankAccountNumber(rawAccountNumber: string): string {
  const digits = rawAccountNumber.replace(/\s+/g, '');
  if (digits.length <= 4) {
    return 'XXXX';
  }
  const last4 = digits.slice(-4);
  const maskLen = Math.max(4, digits.length - 4);
  return `${'X'.repeat(maskLen)}${last4}`;
}

export function maskUpiId(rawUpiId: string): string {
  const trimmed = rawUpiId.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) {
    return '***@upi';
  }
  const handle = trimmed.slice(0, atIdx);
  const provider = trimmed.slice(atIdx);
  const visiblePrefix = handle.slice(0, Math.min(2, handle.length));
  return `${visiblePrefix}***${provider}`;
}

export function computePayoutAccountFingerprint(
  method: PayoutMethodType,
  normalizedIdentifier: string,
  ifscCode?: string | null
): string {
  const canonical =
    method === 'BANK_ACCOUNT'
      ? `BANK:${(ifscCode ?? '').trim().toUpperCase()}:${normalizedIdentifier.replace(/\s+/g, '')}`
      : `UPI:${normalizedIdentifier.trim().toLowerCase()}`;
  return createHash('sha256').update(canonical).digest('hex');
}
