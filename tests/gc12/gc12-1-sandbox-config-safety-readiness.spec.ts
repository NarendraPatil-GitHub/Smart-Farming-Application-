import 'reflect-metadata';
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  decryptSensitivePayoutPayload,
  encryptSensitivePayoutPayloadWithMeta,
  getFinancialActivationGateStatus,
  getPaymentWebhookSecret,
  getPayoutWebhookSecret,
  ManualRecordPaymentAdapter,
  parseReconciliationIntervalMs,
  PaymentProviderRegistry,
  RazorpayPaymentGatewayAdapter,
  reEncryptSensitivePayoutPayload,
  SandboxMockPaymentAdapter,
  validateFinancialLiveModeConfiguration,
  verifyHmacSha256Signature,
} from '../../src/backend/core-domain/finance/payment-provider.adapter';
import {
  PayoutProviderRegistry,
  RazorpayXPayoutProviderAdapter,
} from '../../src/backend/core-domain/finance/payout-provider.adapter';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';

const SANDBOX_EXPLICIT_ENV: Record<string, string> = {
  PAYMENT_LIVE_MODE_ENABLED: 'false',
  PAYOUT_LIVE_MODE_ENABLED: 'false',
  PAYMENT_PROVIDER_MODE: 'SANDBOX',
  PAYOUT_PROVIDER_MODE: 'SANDBOX',
  PAYMENT_PROVIDER_HTTP_ENABLED: 'false',
  PAYMENT_INTENT_EXPIRY_MINUTES: '30',
  PAYMENT_WEBHOOK_REPLAY_WINDOW_SECONDS: '300',
  PAYMENT_RECONCILIATION_ENABLED: 'true',
  PAYMENT_RECONCILIATION_INTERVAL: '30m',
  WEBHOOK_RATE_LIMIT_PER_MIN: '300',
  MARKETPLACE_CASH_PAYMENT_ENABLED: 'false',
  MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT: '20',
};

function signWebhookBody(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

function futureIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000).toISOString();
}

describe('GC-12.1 — Sandbox Configuration Validation, Financial Safety & Provider Readiness', () => {
  // ============================================================================
  // 1. LIVE-MODE GATE ISOLATION & FAIL-CLOSED CONFIGURATION VALIDATION
  // ============================================================================
  describe('1. Live-Mode Gates & Fail-Closed Configuration Validation', () => {
    it('accepts explicit GC-12.1 sandbox configuration with both live gates disabled and zero live credentials', () => {
      expect(() => validateFinancialLiveModeConfiguration(SANDBOX_EXPLICIT_ENV)).not.toThrow();

      const status = getFinancialActivationGateStatus(SANDBOX_EXPLICIT_ENV);
      expect(status.sandboxModeEnforced).toBe(true);
      expect(status.paymentLiveModeEnabled).toBe(false);
      expect(status.payoutLiveModeEnabled).toBe(false);
      expect(status.paymentProviderMode).toBe('SANDBOX');
      expect(status.payoutProviderMode).toBe('SANDBOX');
      expect(status.effectiveDefaultPaymentAdapter).toBe('SANDBOX_MOCK');
      expect(status.effectiveDefaultPayoutAdapter).toBe('SANDBOX_MOCK');
      expect(status.paymentProviderHttpEnabled).toBe(false);
      expect(status.paymentIntentExpiryMinutes).toBe(30);
      expect(status.webhookReplayWindowSeconds).toBe(300);
      expect(status.webhookRateLimitPerMin).toBe(300);
      expect(status.reconciliationEnabled).toBe(true);
      expect(status.reconciliationInterval).toBe('30m');
      expect(status.reconciliationIntervalSeconds).toBe(1800);
      expect(status.cashPaymentEnabled).toBe(false);
      expect(status.advancePaymentMinPct).toBe(20);
      expect(status.paymentCredentialsConfigured).toBe(false);
      expect(status.payoutCredentialsConfigured).toBe(false);
      expect(status.payoutEncryptionKeyMandatoryInProduction).toBe(true);
    });

    it('parses PAYMENT_RECONCILIATION_INTERVAL="30m" to 1,800,000 ms and rejects invalid intervals', () => {
      expect(parseReconciliationIntervalMs('30m')).toBe(1_800_000);
      expect(parseReconciliationIntervalMs('1h')).toBe(3_600_000);
      expect(parseReconciliationIntervalMs('900s')).toBe(900_000);

      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          PAYMENT_RECONCILIATION_INTERVAL: 'not-a-duration',
        })
      ).toThrowError(/ERR_INVALID_RECONCILIATION_INTERVAL/);

      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          PAYMENT_RECONCILIATION_INTERVAL: '10s',
        })
      ).toThrowError(/ERR_INVALID_RECONCILIATION_INTERVAL/);
    });

    it('allows enabling PAYMENT_LIVE_MODE_ENABLED independently while PAYOUT_LIVE_MODE_ENABLED remains disabled', () => {
      const paymentOnlyLiveEnv: Record<string, string> = {
        ...SANDBOX_EXPLICIT_ENV,
        PAYMENT_LIVE_MODE_ENABLED: 'true',
        PAYMENT_PROVIDER_MODE: 'LIVE',
        PAYMENT_PROVIDER_NAME: 'RAZORPAY',
        PAYMENT_PROVIDER_API_KEY: 'rzp_live_valid_collection_key',
        PAYMENT_PROVIDER_API_SECRET: 'rzp_live_collection_secret_value_01',
        PAYMENT_WEBHOOK_SECRET: 'whsec_live_payment_only_signing_key_99',
        PAYOUT_LIVE_MODE_ENABLED: 'false',
        PAYOUT_PROVIDER_MODE: 'SANDBOX',
      };

      expect(() => validateFinancialLiveModeConfiguration(paymentOnlyLiveEnv)).not.toThrow();
      const status = getFinancialActivationGateStatus(paymentOnlyLiveEnv);
      expect(status.paymentLiveModeEnabled).toBe(true);
      expect(status.paymentProviderMode).toBe('LIVE');
      expect(status.payoutLiveModeEnabled).toBe(false);
      expect(status.payoutProviderMode).toBe('SANDBOX');
      expect(status.effectiveDefaultPayoutAdapter).toBe('SANDBOX_MOCK');
      expect(status.sandboxModeEnforced).toBe(false);
    });

    it('allows enabling PAYOUT_LIVE_MODE_ENABLED independently while PAYMENT_LIVE_MODE_ENABLED remains disabled', () => {
      const payoutOnlyLiveEnv: Record<string, string> = {
        ...SANDBOX_EXPLICIT_ENV,
        PAYMENT_LIVE_MODE_ENABLED: 'false',
        PAYMENT_PROVIDER_MODE: 'SANDBOX',
        PAYOUT_LIVE_MODE_ENABLED: 'true',
        PAYOUT_PROVIDER_MODE: 'LIVE',
        PAYOUT_PROVIDER_NAME: 'RAZORPAYX',
        PAYOUT_PROVIDER_API_KEY: 'rzpx_live_valid_payout_key',
        PAYOUT_PROVIDER_API_SECRET: 'rzpx_live_payout_secret_value_02',
        PAYOUT_WEBHOOK_SECRET: 'whsec_live_payout_only_signing_key_88',
        PAYOUT_SOURCE_ACCOUNT_NUMBER: '2323230000123456',
        FINANCE_PAYOUT_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      };

      expect(() => validateFinancialLiveModeConfiguration(payoutOnlyLiveEnv)).not.toThrow();
      const status = getFinancialActivationGateStatus(payoutOnlyLiveEnv);
      expect(status.paymentLiveModeEnabled).toBe(false);
      expect(status.paymentProviderMode).toBe('SANDBOX');
      expect(status.effectiveDefaultPaymentAdapter).toBe('SANDBOX_MOCK');
      expect(status.payoutLiveModeEnabled).toBe(true);
      expect(status.payoutProviderMode).toBe('LIVE');
    });

    it('fails closed when live payment or live payout mode is enabled without valid, separated credentials', () => {
      // Payment live missing credentials
      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          PAYMENT_LIVE_MODE_ENABLED: 'true',
          PAYMENT_PROVIDER_MODE: 'LIVE',
          PAYMENT_PROVIDER_NAME: 'RAZORPAY',
        })
      ).toThrowError(/ERR_LIVE_PAYMENT_CONFIG_INVALID/);

      // Payment live with test key
      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          PAYMENT_LIVE_MODE_ENABLED: 'true',
          PAYMENT_PROVIDER_MODE: 'LIVE',
          PAYMENT_PROVIDER_NAME: 'RAZORPAY',
          PAYMENT_PROVIDER_API_KEY: 'rzp_test_should_fail',
          PAYMENT_PROVIDER_API_SECRET: 'some_secret_value_12345',
          PAYMENT_WEBHOOK_SECRET: 'whsec_valid_length_12345678',
        })
      ).toThrowError(/ERR_LIVE_PAYMENT_CONFIG_INVALID/);

      // Payout live missing source account & encryption key
      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          PAYOUT_LIVE_MODE_ENABLED: 'true',
          PAYOUT_PROVIDER_MODE: 'LIVE',
          PAYOUT_PROVIDER_NAME: 'RAZORPAYX',
          PAYOUT_PROVIDER_API_KEY: 'rzpx_live_key',
          PAYOUT_PROVIDER_API_SECRET: 'rzpx_live_secret_xyz',
          PAYOUT_WEBHOOK_SECRET: 'whsec_payout_valid_length_1234',
        })
      ).toThrowError(/ERR_LIVE_PAYOUT_CONFIG_INVALID/);

      // Payout live reusing payment webhook secret
      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          PAYMENT_LIVE_MODE_ENABLED: 'true',
          PAYMENT_PROVIDER_MODE: 'LIVE',
          PAYMENT_PROVIDER_NAME: 'RAZORPAY',
          PAYMENT_PROVIDER_API_KEY: 'rzp_live_key_1',
          PAYMENT_PROVIDER_API_SECRET: 'rzp_live_secret_1',
          PAYMENT_WEBHOOK_SECRET: 'whsec_shared_forbidden_secret_99',
          PAYOUT_LIVE_MODE_ENABLED: 'true',
          PAYOUT_PROVIDER_MODE: 'LIVE',
          PAYOUT_PROVIDER_NAME: 'RAZORPAYX',
          PAYOUT_PROVIDER_API_KEY: 'rzpx_live_key_2',
          PAYOUT_PROVIDER_API_SECRET: 'rzpx_live_secret_2',
          PAYOUT_WEBHOOK_SECRET: 'whsec_shared_forbidden_secret_99',
          PAYOUT_SOURCE_ACCOUNT_NUMBER: '2323230000999999',
          FINANCE_PAYOUT_ENCRYPTION_KEY: 'a'.repeat(64),
        })
      ).toThrowError(/ERR_LIVE_PAYOUT_CONFIG_INVALID/);

      // Payout encryption key reusing backup encryption key
      expect(() =>
        validateFinancialLiveModeConfiguration({
          ...SANDBOX_EXPLICIT_ENV,
          BACKUP_ENCRYPTION_KEY: 'shared-key-between-backup-and-payout-forbidden-12345',
          FINANCE_PAYOUT_ENCRYPTION_KEY: 'shared-key-between-backup-and-payout-forbidden-12345',
        })
      ).toThrowError(/ERR_ENCRYPTION_KEY_SEPARATION_VIOLATION/);
    });
  });

  // ============================================================================
  // 2. PROVIDER ISOLATION & ZERO OUTBOUND HTTP WHEN DISABLED
  // ============================================================================
  describe('2. Provider Isolation & Outbound HTTP Guard', () => {
    it('selects SandboxMockPaymentAdapter or ManualRecordPaymentAdapter in SANDBOX mode and blocks real banking payouts', () => {
      const prevPayLive = process.env.PAYMENT_LIVE_MODE_ENABLED;
      const prevPayoutLive = process.env.PAYOUT_LIVE_MODE_ENABLED;
      process.env.PAYMENT_LIVE_MODE_ENABLED = 'false';
      process.env.PAYOUT_LIVE_MODE_ENABLED = 'false';
      try {
        const registry = new PaymentProviderRegistry();
        expect(registry.resolveAdapter('UPI_INTENT')).toBeInstanceOf(SandboxMockPaymentAdapter);
        expect(registry.resolveAdapter('UPI_QR')).toBeInstanceOf(SandboxMockPaymentAdapter);
        expect(registry.resolveAdapter('NET_BANKING')).toBeInstanceOf(SandboxMockPaymentAdapter);
        expect(registry.resolveAdapter('CARD')).toBeInstanceOf(SandboxMockPaymentAdapter);
        expect(registry.resolveAdapter('BANK_TRANSFER')).toBeInstanceOf(SandboxMockPaymentAdapter);
        expect(registry.resolveAdapter('MANUAL_RECORD')).toBeInstanceOf(ManualRecordPaymentAdapter);
        expect(registry.resolveAdapter('CASH')).toBeInstanceOf(ManualRecordPaymentAdapter);

        // Payout adapter stays strictly in SANDBOX mode with zero real money movement
        const payoutRegistry = new PayoutProviderRegistry();
        const payoutAdapter = payoutRegistry.resolve('RAZORPAYX');
        expect(payoutAdapter).toBeInstanceOf(RazorpayXPayoutProviderAdapter);

        const validation = payoutAdapter.validatePayoutAccount({
          payoutAccountId: '01950000-0000-7000-8000-000000000001',
          farmerTenantId: '01950000-0000-7000-8000-000000000002',
          payoutMethod: 'BANK_ACCOUNT',
          accountHolderName: 'Sandbox Farmer',
          ifscCode: 'SBIN0001234',
          accountNumber: '123456789012',
          consentGranted: true,
        });
        expect(validation.status).toBe('VERIFICATION_IN_PROGRESS');
        expect(validation.providerValidationId).toMatch(/^fav_rzpx_sbx_/);
        expect(validation.sanitizedResponse.realMoneyMovement).toBe(false);

        const payout = payoutAdapter.initiatePayout({
          settlementBatchId: '01950000-0000-7000-8000-000000000003',
          batchReference: 'STL-2026-SBX001',
          farmerTenantId: '01950000-0000-7000-8000-000000000002',
          payoutAccountId: '01950000-0000-7000-8000-000000000001',
          payoutMethod: 'BANK_ACCOUNT',
          payoutRail: 'IMPS',
          accountHolderName: 'Sandbox Farmer',
          ifscCode: 'SBIN0001234',
          amountPaise: 100_000,
          currencyCode: 'INR',
          idempotencyKey: 'idem-sbx-payout-001',
          narration: 'Sandbox settlement test',
        });
        expect(payout.initialStatus).toBe('PAYOUT_INITIATED');
        expect(payout.providerPayoutId).toMatch(/^pout_rzpx_sbx_/);
        expect(payout.sanitizedPayload.mode).toBe('SANDBOX');
        expect(payout.sanitizedPayload.realMoneyMovement).toBe(false);
      } finally {
        process.env.PAYMENT_LIVE_MODE_ENABLED = prevPayLive;
        process.env.PAYOUT_LIVE_MODE_ENABLED = prevPayoutLive;
      }
    });

    it('prevents outbound provider HTTP calls when PAYMENT_PROVIDER_HTTP_ENABLED=false even if credentials are present', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      try {
        const adapter = new RazorpayPaymentGatewayAdapter('RAZORPAY');
        const status = await adapter.fetchProviderTransactionStatus(
          {
            providerOrderId: 'order_rzp_sbx_123456789012',
            gatewayReference: 'pay_sbx_987654321',
            paymentReference: 'PAY-2026-SBX001',
            expectedAmountPaise: 500_000,
          },
          {
            ...SANDBOX_EXPLICIT_ENV,
            PAYMENT_PROVIDER_HTTP_ENABLED: 'false',
            PAYMENT_PROVIDER_API_KEY: 'rzp_test_unused_key',
            PAYMENT_PROVIDER_API_SECRET: 'rzp_test_unused_secret',
          }
        );

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(status.rawSanitized.mode).toBe('SANDBOX');
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  // ============================================================================
  // 3. ENCRYPTION KEY SAFETY, LEGACY DECRYPTION & KEY ROTATION COMPATIBILITY
  // ============================================================================
  describe('3. Encryption Key Safety & Backward Compatibility', () => {
    it('enforces mandatory FINANCE_PAYOUT_ENCRYPTION_KEY in NODE_ENV=production even with PAYOUT_LIVE_MODE_ENABLED=false (no silent key generation)', () => {
      const prodSandboxEnv: Record<string, string | undefined> = {
        ...SANDBOX_EXPLICIT_ENV,
        NODE_ENV: 'production',
        PAYOUT_LIVE_MODE_ENABLED: 'false',
        FINANCE_PAYOUT_ENCRYPTION_KEY: undefined,
      };

      expect(() =>
        encryptSensitivePayoutPayloadWithMeta({ accountNumber: '123456789012' }, prodSandboxEnv)
      ).toThrowError(/ERR_MISSING_PAYOUT_ENCRYPTION_KEY/);

      // Webhook secrets also fail closed in production when unset
      expect(getPaymentWebhookSecret(prodSandboxEnv)).toBeNull();
      expect(getPayoutWebhookSecret(prodSandboxEnv)).toBeNull();
      const sigResult = verifyHmacSha256Signature(
        '{"event":"payment.captured"}',
        'any-signature',
        getPaymentWebhookSecret(prodSandboxEnv)
      );
      expect(sigResult.verified).toBe(false);
    });

    it('decrypts both legacy GC-10 v1 ciphertexts and key-rotated v2 ciphertexts via FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS', () => {
      const legacyKeyStr = 'gc10_original_payout_key_material_1234567890abcdef';
      const newKeyStr = 'gc12_rotated_payout_key_material_fedcba0987654321';

      // Construct a genuine legacy GC-10 v1:<iv>:<tag>:<ciphertext> payload
      const legacyKeyBuf = createHash('sha256').update(legacyKeyStr).digest();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', legacyKeyBuf, iv);
      const plainObj = { accountNumber: '4455667788990011', ifscCode: 'SBIN0001234' };
      const enc = Buffer.concat([cipher.update(JSON.stringify(plainObj), 'utf8'), cipher.final()]);
      const legacyV1Ciphertext = `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${enc.toString('base64')}`;

      // Encrypt a v2 payload under keyId "k-old"
      const v2Old = encryptSensitivePayoutPayloadWithMeta(plainObj, {
        NODE_ENV: 'production',
        FINANCE_PAYOUT_ENCRYPTION_KEY: legacyKeyStr,
        FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'k-old',
      });
      expect(v2Old.ciphertext.startsWith('v2:k-old:')).toBe(true);

      // Rotate to "k-new" while retaining "k-old" in FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS
      const rotatedEnv: Record<string, string> = {
        NODE_ENV: 'production',
        FINANCE_PAYOUT_ENCRYPTION_KEY: newKeyStr,
        FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'k-new',
        FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS: `k-old:${legacyKeyStr}`,
      };

      expect(decryptSensitivePayoutPayload(legacyV1Ciphertext, rotatedEnv)).toEqual(plainObj);
      expect(decryptSensitivePayoutPayload(v2Old.ciphertext, rotatedEnv)).toEqual(plainObj);

      const reEncrypted = reEncryptSensitivePayoutPayload(v2Old.ciphertext, rotatedEnv);
      expect(reEncrypted.keyId).toBe('k-new');
      expect(reEncrypted.ciphertext.startsWith('v2:k-new:')).toBe(true);
      expect(
        decryptSensitivePayoutPayload(reEncrypted.ciphertext, {
          NODE_ENV: 'production',
          FINANCE_PAYOUT_ENCRYPTION_KEY: newKeyStr,
          FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'k-new',
        })
      ).toEqual(plainObj);
    });
  });

  // ============================================================================
  // 4. END-TO-END HTTP SAFETY: RECONCILIATION, WEBHOOKS, RBAC, RLS & DIAGNOSTICS
  // ============================================================================
  describe('4. Runtime Financial Safety, Reconciliation Idempotency, Webhooks, RBAC & Cross-Tenant Isolation', () => {
    const ADMIN_PHONE = '+919820012199';
    const DIAG_TOKEN = 'ks_gc12_1_internal_diag_token_2026';
    const TEST_PAYMENT_WH_SECRET = 'ks_gc12_1_payment_wh_secret_2026';
    const TEST_PAYOUT_WH_SECRET = 'ks_gc12_1_payout_wh_secret_2026';
    const TEST_ENC_KEY = 'ks_gc12_1_enc_key_0123456789abcdef0123456789abcdef';

    let app: INestApplication;
    let apiClient: KrishiSetuApiClient;
    let tempDir: string;
    let adminSession: ActiveFarmerSession;
    let farmerASession: ActiveFarmerSession;
    let farmerBSession: ActiveFarmerSession;
    let buyer1Session: ActiveFarmerSession;
    let buyer1ProfileId: string;
    let buyer2Session: ActiveFarmerSession;
    let listingId: string;

    const savedEnv: Record<string, string | undefined> = {};
    const ENV_KEYS = [
      ...Object.keys(SANDBOX_EXPLICIT_ENV),
      'MARKETPLACE_MODERATION_REQUIRED',
      'MARKETPLACE_FINANCE_ADMIN_PHONES',
      'PAYMENT_WEBHOOK_SECRET',
      'PAYOUT_WEBHOOK_SECRET',
      'FINANCE_PAYOUT_ENCRYPTION_KEY',
      'FINANCE_PAYOUT_ENCRYPTION_KEY_ID',
      'INTERNAL_DIAGNOSTICS_TOKEN',
    ];

    async function signInFarmer(phoneE164: string, farmerName: string): Promise<ActiveFarmerSession> {
      const challenge = await apiClient.requestLoginOtp({ phoneE164, preferredLocale: 'en' });
      const verified = await apiClient.verifyLoginOtp({
        challengeId: challenge.challengeId,
        phoneE164,
        otpCode: challenge.devTestOtpCode!,
        farmerName,
        primaryRole: 'FARM_OPERATOR',
        preferredLocale: 'en',
      });
      return mapAuthSessionDtoToActiveSession(verified);
    }

    async function registerBuyer(
      phoneE164: string,
      fullName: string,
      businessName: string
    ): Promise<{ session: ActiveFarmerSession; profileId: string }> {
      const otp = await apiClient.requestBuyerOtp({ phoneE164, preferredLocale: 'en' });
      const reg = await apiClient.registerOrSignInBuyerWithOtp({
        challengeId: otp.challengeId,
        phoneE164,
        otpCode: otp.demoOtpCode!,
        fullName,
        buyerType: 'WHOLESALER',
        businessName,
        stateName: 'Maharashtra',
        districtName: 'Pune',
        talukaOrCity: 'Pune',
        preferredLocale: 'en',
      });
      return {
        session: mapAuthSessionDtoToActiveSession(reg.session),
        profileId: reg.buyerProfile.id,
      };
    }

    async function createConfirmedOrder(quantity: number, unitPriceInr: number) {
      const rfq = await apiClient.createRfq(buyer1Session, {
        buyerProfileId: buyer1ProfileId,
        listingId,
        requiredQuantity: quantity,
        unit: 'KG',
        targetPriceInr: unitPriceInr,
        targetPriceUnit: 'PER_KG',
        deliveryPreference: 'FARM_GATE_PICKUP',
        deliveryLocationLabel: 'APMC Pune',
        buyerMessage: 'GC-12.1 safety fixture',
      });
      const qtn = await apiClient.createQuotation(farmerASession, {
        rfqId: rfq.id,
        offeredQuantity: quantity,
        unit: 'KG',
        unitPriceInr,
        priceBasis: 'PER_KG',
        qualityGrade: 'GRADE_A',
        deliveryTerms: 'FARM_GATE_PICKUP',
        validUntilIso: futureIso(5),
        farmerRemarks: 'Confirmed',
      });
      const order = await apiClient.acceptQuotationAndCreateOrder(buyer1Session, qtn.id, {});
      return apiClient.confirmOrder(farmerASession, order.id, { notes: 'Confirmed' });
    }

    beforeAll(async () => {
      for (const k of ENV_KEYS) {
        savedEnv[k] = process.env[k];
      }
      Object.assign(process.env, SANDBOX_EXPLICIT_ENV, {
        MARKETPLACE_MODERATION_REQUIRED: 'false',
        MARKETPLACE_FINANCE_ADMIN_PHONES: ADMIN_PHONE,
        PAYMENT_WEBHOOK_SECRET: TEST_PAYMENT_WH_SECRET,
        PAYOUT_WEBHOOK_SECRET: TEST_PAYOUT_WH_SECRET,
        FINANCE_PAYOUT_ENCRYPTION_KEY: TEST_ENC_KEY,
        FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'gc12-1-key',
        INTERNAL_DIAGNOSTICS_TOKEN: DIAG_TOKEN,
      });

      tempDir = mkdtempSync(join(tmpdir(), 'ks-gc12-1-'));
      app = await createFoundationApp({
        NODE_ENV: 'test',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: join(tempDir, 'pglite'),
        LOCAL_STORAGE_PERSIST_DIR: tempDir,
        KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
        INTERNAL_DIAGNOSTICS_TOKEN: DIAG_TOKEN,
        ...SANDBOX_EXPLICIT_ENV,
      });
      await app.init();
      const server = await app.listen(0, '127.0.0.1');
      const port = (server.address() as AddressInfo).port;
      apiClient = new KrishiSetuApiClient(`http://127.0.0.1:${port}`);

      adminSession = await signInFarmer(ADMIN_PHONE, 'GC-12.1 Finance Admin');
      farmerASession = await signInFarmer('+919820012101', 'Farmer Alpha');
      farmerBSession = await signInFarmer('+919820012102', 'Farmer Beta');
      const b1 = await registerBuyer('+919820012111', 'Buyer One', 'One Agro');
      buyer1Session = b1.session;
      buyer1ProfileId = b1.profileId;
      const b2 = await registerBuyer('+919820012112', 'Buyer Two', 'Two Foods');
      buyer2Session = b2.session;

      const farm = await apiClient.createFarm(farmerASession, {
        farmName: 'Alpha Organic Farm',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        declaredAreaHectares: 4.0,
      });
      const parcel = await apiClient.createParcel(farmerASession, {
        farmId: farm.farmId,
        parcelName: 'Gat 12',
        surveyOrGatNumber: '12/1',
        declaredAreaHectares: 1.16,
        areaDiscrepancyAcknowledged: true,
        villageName: 'Pimpalgaon',
        talukaName: 'Niphad',
        districtName: 'Nashik',
        stateCode: 'MH',
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [[[74.228, 20.143], [74.229, 20.143], [74.229, 20.144], [74.228, 20.144], [74.228, 20.143]]],
        },
      });
      const plot = await apiClient.createPlot(farmerASession, {
        farmId: farm.farmId,
        parcelId: parcel.parcelId,
        plotName: 'Plot A1',
        declaredAreaHectares: 0.28,
        areaDiscrepancyAcknowledged: true,
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [[[74.2281, 20.1431], [74.2284, 20.1431], [74.2284, 20.1439], [74.2281, 20.1439], [74.2281, 20.1431]]],
        },
      });
      const cycle = await apiClient.createCropCycle(farmerASession, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropName: 'Organic Tomato',
        varietyOrSeedName: 'Abhinav',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        season: 'RABI',
        sowingDate: '2026-01-05',
        expectedHarvestDate: '2026-04-10',
      });
      const harvest = await apiClient.createHarvest(farmerASession, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropCycleId: cycle.cropCycleId,
        harvestDate: '2026-04-10',
        quantity: 5000,
        unit: 'KG',
        estimatedQualityGrade: 'GRADE_A',
        harvestNotes: 'GC-12.1 fixture',
      });
      const lot = await apiClient.createProduceLot(farmerASession, {
        harvestId: harvest.harvestId,
        quantity: 5000,
        unit: 'KG',
        qualityGrade: 'GRADE_A',
        qualityNotes: 'Clean crates',
      });
      const listing = await apiClient.createMarketplaceListing(farmerASession, {
        produceLotId: lot.lotId,
        displayTitle: 'GC-12.1 Organic Tomato',
        description: 'Fresh traceable organic tomato',
        availableQuantity: 5000,
        unit: 'KG',
        minimumOrderQuantity: 10,
        expectedPriceInr: 30,
        priceUnit: 'PER_KG',
        pricingMode: 'NEGOTIABLE',
        availableFromDate: '2026-04-11',
        availableUntilDate: '2027-04-11',
        pickupLocationLabel: 'Nashik',
        deliveryOption: 'FARM_GATE_PICKUP',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        numericConfirmationChecked: true,
        submitForReview: true,
      });
      listingId = listing.id;
    }, 60000);

    afterAll(async () => {
      if (app) {
        await app.close();
      }
      for (const k of ENV_KEYS) {
        if (savedEnv[k] === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = savedEnv[k];
        }
      }
      if (tempDir) {
        rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('exposes effective sandbox config on protected admin/diagnostics endpoints without leaking secrets and blocks unauthorized callers', async () => {
      // Non-admin rejected with 403 on admin finance endpoints
      const nonAdminGates = await request(app.getHttpServer())
        .get('/api/v1/admin/finance/activation-gates')
        .set('Authorization', `Bearer ${farmerASession.sessionToken}`)
        .set('x-tenant-id', farmerASession.tenantId)
        .set('x-user-id', farmerASession.userId);
      expect(nonAdminGates.status).toBe(403);

      const nonAdminRecon = await request(app.getHttpServer())
        .post('/api/v1/admin/finance/reconciliation/run')
        .set('Authorization', `Bearer ${farmerASession.sessionToken}`)
        .set('x-tenant-id', farmerASession.tenantId)
        .set('x-user-id', farmerASession.userId)
        .send({ providerName: 'RAZORPAY' });
      expect(nonAdminRecon.status).toBe(403);

      // Diagnostics rejected without token
      const unauthDiag = await request(app.getHttpServer()).get('/api/v1/health/diagnostics');
      expect(unauthDiag.status).toBe(403);

      // Finance admin receives full non-secret activation gates
      const adminGates = await apiClient.getActivationGateStatus(adminSession);
      expect(adminGates.sandboxModeEnforced).toBe(true);
      expect(adminGates.paymentLiveModeEnabled).toBe(false);
      expect(adminGates.payoutLiveModeEnabled).toBe(false);
      expect(adminGates.paymentProviderMode).toBe('SANDBOX');
      expect(adminGates.payoutProviderMode).toBe('SANDBOX');
      expect(adminGates.paymentProviderHttpEnabled).toBe(false);
      expect(adminGates.reconciliationInterval).toBe('30m');
      expect(adminGates.reconciliationIntervalSeconds).toBe(1800);

      // Protected internal diagnostics includes non-secret financialConfiguration
      const diagRes = await request(app.getHttpServer())
        .get('/api/v1/health/diagnostics')
        .set('x-diagnostics-token', DIAG_TOKEN);
      expect(diagRes.status).toBe(200);
      expect(diagRes.body.financialConfiguration?.sandboxModeEnforced).toBe(true);
      expect(diagRes.body.financialConfiguration?.reconciliationInterval).toBe('30m');

      // Safe configuration-health endpoint exposes non-secret financialSafetyStatus
      const persistRes = await request(app.getHttpServer()).get('/api/v1/health/persistence');
      expect(persistRes.status).toBe(200);
      expect(persistRes.body.financialSafetyStatus?.sandboxModeEnforced).toBe(true);
      expect(persistRes.body.financialSafetyStatus?.paymentProviderHttpEnabled).toBe(false);

      // Zero secret leakage across all three endpoints
      const combinedJson = JSON.stringify([adminGates, diagRes.body, persistRes.body]);
      expect(combinedJson).not.toContain(TEST_PAYMENT_WH_SECRET);
      expect(combinedJson).not.toContain(TEST_PAYOUT_WH_SECRET);
      expect(combinedJson).not.toContain(TEST_ENC_KEY);
      expect(combinedJson).not.toContain(DIAG_TOKEN);
    });

    it('never fabricates paid status for unconfirmed manual payments and keeps reconciliation retries idempotent with consistent amounts', async () => {
      // 1. Unconfirmed MANUAL_RECORD payment stays PAYMENT_PENDING across reconciliation runs
      const manualOrder = await createConfirmedOrder(50, 30); // ₹1,500 = 150,000 paise
      const manualPayment = await apiClient.initiatePayment(buyer1Session, {
        orderId: manualOrder.id,
        paymentMethod: 'MANUAL_RECORD',
        paymentStage: 'FULL',
        manualEvidenceReference: 'NEFT-UNCONFIRMED-001',
      });
      expect(manualPayment.paymentProvider).toBe('MANUAL_OFFLINE');
      expect(manualPayment.transactionStatus).toBe('PAYMENT_PENDING');

      // 2. Confirmed sandbox UPI payment via signed sandbox webhook (tagged SANDBOX_WEBHOOK, isLiveVerified=false)
      const upiOrder = await createConfirmedOrder(100, 30); // ₹3,000 = 300,000 paise
      const upiPayment = await apiClient.initiatePayment(buyer1Session, {
        orderId: upiOrder.id,
        paymentMethod: 'UPI_INTENT',
        paymentStage: 'FULL',
      });
      // Default sandbox mode selects SANDBOX_MOCK
      expect(upiPayment.paymentProvider).toBe('SANDBOX_MOCK');
      expect(upiPayment.transactionStatus).toBe('PAYMENT_INITIATED');

      const gwPayId = `pay_sbx_recon_${Date.now()}`;
      const rawWebhook = JSON.stringify({
        id: `evt_gc12_1_cap_${Date.now()}`,
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          payment: {
            entity: {
              id: gwPayId,
              order_id: upiPayment.providerOrderId,
              amount: 300000,
              currency: 'INR',
              status: 'captured',
              fee: 3000,
              tax: 540,
              notes: { payment_reference: upiPayment.paymentReference },
            },
          },
        },
      });
      const whRes = await request(app.getHttpServer())
        .post('/api/v1/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', signWebhookBody(rawWebhook, TEST_PAYMENT_WH_SECRET))
        .send(rawWebhook);

      expect(whRes.status).toBe(200);
      expect(whRes.body.processingStatus).toBe('PROCESSED');
      expect(whRes.body.webhookVerificationMode).toBe('SANDBOX_WEBHOOK');
      expect(whRes.body.isLiveVerified).toBe(false);

      // Run reconciliation TWICE with the same settlement report -> strictly idempotent
      const reportPayload = {
        providerName: 'SANDBOX_MOCK' as const,
        runMode: 'REPORT_IMPORT' as const,
        reportRows: [
          {
            providerPaymentId: gwPayId,
            providerOrderId: upiPayment.providerOrderId,
            paymentReference: upiPayment.paymentReference,
            capturedAmountPaise: 300000,
            providerFeePaise: 3000,
            providerTaxPaise: 540,
            netSettlementPaise: 296460,
            currencyCode: 'INR',
            settlementReference: 'UTR-GC121-IDEM-01',
          },
        ],
      };

      const run1 = await apiClient.runReconciliationBatch(adminSession, reportPayload);
      const run2 = await apiClient.runReconciliationBatch(adminSession, reportPayload);

      expect(run1.report.matchedCount).toBe(1);
      expect(run1.report.discrepancyCount).toBe(0);
      expect(run2.report.matchedCount).toBe(1);
      expect(run2.report.discrepancyCount).toBe(0);
      expect(run2.report.expectedGrossPaise).toBe(run1.report.expectedGrossPaise);
      expect(run2.report.totalNetSettlementPaise).toBe(run1.report.totalNetSettlementPaise);

      // Unconfirmed manual payment MUST still be PAYMENT_PENDING (never fabricated as paid)
      const manualAfter = await apiClient.getPaymentDetail(adminSession, manualPayment.id);
      expect(manualAfter.transactionStatus).toBe('PAYMENT_PENDING');
      expect(manualAfter.confirmedAt).toBeNull();

      // Cross-tenant isolation: Buyer 2 cannot access Buyer 1's payment or receipt
      await expect(apiClient.getPaymentDetail(buyer2Session, upiPayment.id)).rejects.toThrow();
      await expect(apiClient.getPaymentReceipt(buyer2Session, upiPayment.id)).rejects.toThrow();
    });

    it('rejects invalid webhook signatures (401), stale replay timestamps (400), and enforces cross-tenant payout isolation', async () => {
      // Invalid signature -> 401
      const payload = JSON.stringify({
        id: 'evt_gc12_1_bad_sig',
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000),
        payload: { payment: { entity: { id: 'pay_forged', amount: 1000 } } },
      });
      const badSig = await request(app.getHttpServer())
        .post('/api/v1/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', '0'.repeat(64))
        .send(payload);
      expect(badSig.status).toBe(401);

      // Stale timestamp (> 300s replay window) -> 400
      const stalePayload = JSON.stringify({
        id: 'evt_gc12_1_stale_replay',
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000) - 900,
        payload: { payment: { entity: { id: 'pay_stale', amount: 1000 } } },
      });
      const staleRes = await request(app.getHttpServer())
        .post('/api/v1/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', signWebhookBody(stalePayload, TEST_PAYMENT_WH_SECRET))
        .send(stalePayload);
      expect(staleRes.status).toBe(400);
      expect(staleRes.body.errorCode).toBe('ERR_WEBHOOK_REPLAY_WINDOW_EXCEEDED');

      // Cross-tenant payout account isolation (Farmer A vs Farmer B)
      const rawAccount = '9988776655443322';
      const farmerAAccount = await apiClient.upsertFarmerPayoutAccount(farmerASession, {
        payoutMethod: 'BANK_ACCOUNT',
        accountHolderName: 'Farmer Alpha',
        bankName: 'HDFC Bank',
        ifscCode: 'HDFC0001234',
        accountNumber: rawAccount,
        setAsDefault: true,
      });
      expect(farmerAAccount.maskedAccountNumber).toMatch(/3322$/);
      expect(JSON.stringify(farmerAAccount)).not.toContain(rawAccount);

      // Farmer B cannot see Farmer A's payout account or verification events
      const farmerBAccounts = await apiClient.listFarmerPayoutAccounts(farmerBSession, false);
      expect(farmerBAccounts.items.some((a) => a.id === farmerAAccount.id)).toBe(false);
      const farmerBEvents = await apiClient.listPayoutAccountVerificationEvents(
        farmerBSession,
        farmerAAccount.id
      );
      expect(farmerBEvents.items.length).toBe(0);
    });

    it('enforces webhook rate limiting (429 ERR_WEBHOOK_RATE_LIMITED) per provider channel', async () => {
      const prevLimit = process.env.WEBHOOK_RATE_LIMIT_PER_MIN;
      process.env.WEBHOOK_RATE_LIMIT_PER_MIN = '30';
      try {
        const body = JSON.stringify({
          id: 'evt_rate_limit_probe',
          event: 'payment.captured',
          created_at: Math.floor(Date.now() / 1000),
          payload: { payment: { entity: { id: 'pay_rl_probe', amount: 100 } } },
        });
        let gotRateLimited = false;
        for (let i = 0; i < 32; i += 1) {
          const res = await request(app.getHttpServer())
            .post('/api/v1/webhooks/payments/cashfree')
            .set('Content-Type', 'application/json')
            .set('x-razorpay-signature', '0'.repeat(64))
            .send(body);
          if (res.status === 429 && res.body.errorCode === 'ERR_WEBHOOK_RATE_LIMITED') {
            gotRateLimited = true;
            break;
          }
        }
        expect(gotRateLimited).toBe(true);
      } finally {
        process.env.WEBHOOK_RATE_LIMIT_PER_MIN = prevLimit;
      }
    });
  });
});
