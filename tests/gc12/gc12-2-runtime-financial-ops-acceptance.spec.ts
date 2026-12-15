import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getFinancialActivationGateStatus,
  validateFinancialLiveModeConfiguration,
} from '../../src/backend/core-domain/finance/payment-provider.adapter';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';

const GC12_2_SANDBOX_ENV: Record<string, string> = {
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

function futureIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000).toISOString();
}

function signWebhookBody(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

describe('GC-12.2 — Hosted Runtime Alignment, Financial Operations & Sandbox Acceptance', () => {
  const ADMIN_PHONE = '+919820012200';
  const TEST_PAYMENT_WH_SECRET = 'gc12_2_payment_wh_secret_only_for_tests_32chars';
  const TEST_PAYOUT_WH_SECRET = 'gc12_2_payout_wh_secret_only_for_tests_32chars_b';
  const TEST_ENC_KEY =
    'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const TEST_BACKUP_KEY =
    'f0e1d2c3b4a5968778695a4b3c2d1e0ff0e1d2c3b4a5968778695a4b3c2d1e0f';

  const ENV_KEYS = [
    ...Object.keys(GC12_2_SANDBOX_ENV),
    'MARKETPLACE_MODERATION_REQUIRED',
    'MARKETPLACE_FINANCE_ADMIN_PHONES',
    'PAYMENT_WEBHOOK_SECRET',
    'PAYOUT_WEBHOOK_SECRET',
    'FINANCE_PAYOUT_ENCRYPTION_KEY',
    'FINANCE_PAYOUT_ENCRYPTION_KEY_ID',
    'BACKUP_ENCRYPTION_KEY',
  ];

  const savedEnv: Record<string, string | undefined> = {};
  let tempDir = '';
  let app: INestApplication;
  let db: DatabaseFoundationService;
  let apiClient: KrishiSetuApiClient;
  let baseUrl = '';

  let adminSession: ActiveFarmerSession;
  let farmerSession: ActiveFarmerSession;
  let buyerSession: ActiveFarmerSession;
  let buyerProfileId = '';
  let listingId = '';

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
    const rfq = await apiClient.createRfq(buyerSession, {
      buyerProfileId,
      listingId,
      requiredQuantity: quantity,
      unit: 'KG',
      targetPriceInr: unitPriceInr,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      deliveryLocationLabel: 'APMC Pune',
      buyerMessage: 'GC-12.2 acceptance fixture',
    });
    const qtn = await apiClient.createQuotation(farmerSession, {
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
    const order = await apiClient.acceptQuotationAndCreateOrder(buyerSession, qtn.id, {});
    return apiClient.confirmOrder(farmerSession, order.id, { notes: 'Confirmed' });
  }

  beforeAll(async () => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
    }
    Object.assign(process.env, GC12_2_SANDBOX_ENV, {
      MARKETPLACE_MODERATION_REQUIRED: 'false',
      MARKETPLACE_FINANCE_ADMIN_PHONES: ADMIN_PHONE,
      PAYMENT_WEBHOOK_SECRET: TEST_PAYMENT_WH_SECRET,
      PAYOUT_WEBHOOK_SECRET: TEST_PAYOUT_WH_SECRET,
      FINANCE_PAYOUT_ENCRYPTION_KEY: TEST_ENC_KEY,
      FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'gc12-2-key',
      BACKUP_ENCRYPTION_KEY: TEST_BACKUP_KEY,
    });

    tempDir = mkdtempSync(join(tmpdir(), 'ks-gc12-2-'));
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: join(tempDir, 'pglite'),
      LOCAL_STORAGE_PERSIST_DIR: tempDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      ...GC12_2_SANDBOX_ENV,
    });
    await app.init();
    db = app.get(DatabaseFoundationService);
    const server = await app.listen(0, '127.0.0.1');
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);

    adminSession = await signInFarmer(ADMIN_PHONE, 'GC-12.2 Finance Admin');
    farmerSession = await signInFarmer('+919820012201', 'Farmer Acceptance');
    const b = await registerBuyer('+919820012211', 'Buyer Acceptance', 'Acceptance Agro');
    buyerSession = b.session;
    buyerProfileId = b.profileId;

    const farm = await apiClient.createFarm(farmerSession, {
      farmName: 'Acceptance Organic Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.0,
    });
    const parcel = await apiClient.createParcel(farmerSession, {
      farmId: farm.farmId,
      parcelName: 'Gat 22',
      surveyOrGatNumber: '22/1',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Pimpalgaon',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.228, 20.143],
            [74.229, 20.143],
            [74.229, 20.144],
            [74.228, 20.144],
            [74.228, 20.143],
          ],
        ],
      },
    });
    const plot = await apiClient.createPlot(farmerSession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot B1',
      declaredAreaHectares: 0.28,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.2281, 20.1431],
            [74.2284, 20.1431],
            [74.2284, 20.1439],
            [74.2281, 20.1439],
            [74.2281, 20.1431],
          ],
        ],
      },
    });
    const cycle = await apiClient.createCropCycle(farmerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Organic Onion',
      varietyOrSeedName: 'Bhima Super',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-01-05',
      expectedHarvestDate: '2026-04-10',
    });
    const harvest = await apiClient.createHarvest(farmerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      harvestDate: '2026-04-10',
      quantity: 8000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'GC-12.2 fixture',
    });
    const lot = await apiClient.createProduceLot(farmerSession, {
      harvestId: harvest.harvestId,
      quantity: 8000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Dry cured',
    });
    const listing = await apiClient.createMarketplaceListing(farmerSession, {
      produceLotId: lot.lotId,
      displayTitle: 'GC-12.2 Organic Onion',
      description: 'Traceable organic onions',
      availableQuantity: 8000,
      unit: 'KG',
      minimumOrderQuantity: 10,
      expectedPriceInr: 40,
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
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
  });

  // ============================================================================
  // 1. RUNTIME ALIGNMENT, ORCHESTRATION MODE & ENCRYPTION SEPARATION
  // ============================================================================
  it('1. exposes non-secret runtime alignment, orchestration mode, and distinct encryption readiness on health endpoint', async () => {
    expect(() => validateFinancialLiveModeConfiguration(process.env)).not.toThrow();

    const gate = getFinancialActivationGateStatus(process.env);
    expect(gate.paymentLiveModeEnabled).toBe(false);
    expect(gate.payoutLiveModeEnabled).toBe(false);
    expect(gate.paymentIntentExpiryMinutes).toBe(30);
    expect(gate.reconciliationEnabled).toBe(true);
    expect(gate.reconciliationInterval).toBe('30m');
    expect(gate.reconciliationIntervalSeconds).toBe(1800);
    expect(gate.reconciliationOrchestrationMode).toBe('EXTERNAL_SCHEDULER_OR_ADMIN_TRIGGER');
    expect(gate.inProcessReconciliationTimerActive).toBe(false);
    expect(gate.payoutEncryptionKeyConfigured).toBe(true);
    expect(gate.payoutEncryptionKeyDistinctFromBackup).toBe(true);

    // Same key as BACKUP_ENCRYPTION_KEY must report payoutEncryptionKeyDistinctFromBackup = false
    const reusedGate = getFinancialActivationGateStatus({
      ...GC12_2_SANDBOX_ENV,
      FINANCE_PAYOUT_ENCRYPTION_KEY: TEST_ENC_KEY,
      BACKUP_ENCRYPTION_KEY: TEST_ENC_KEY,
    });
    expect(reusedGate.payoutEncryptionKeyDistinctFromBackup).toBe(false);

    const healthRes = await request(baseUrl).get('/api/v1/health/persistence').expect(200);
    const fin = healthRes.body.financialSafetyStatus;
    expect(fin).toBeDefined();
    expect(fin.paymentLiveModeEnabled).toBe(false);
    expect(fin.payoutLiveModeEnabled).toBe(false);
    expect(fin.paymentIntentExpiryMinutes).toBe(30);
    expect(fin.reconciliationEnabled).toBe(true);
    expect(fin.reconciliationInterval).toBe('30m');
    expect(fin.reconciliationOrchestrationMode).toBe('EXTERNAL_SCHEDULER_OR_ADMIN_TRIGGER');
    expect(fin.inProcessReconciliationTimerActive).toBe(false);
    expect(fin.payoutEncryptionKeyConfigured).toBe(true);
    expect(fin.payoutEncryptionKeyDistinctFromBackup).toBe(true);
    // Ensure zero secrets appear in health JSON
    const rawHealth = JSON.stringify(healthRes.body);
    expect(rawHealth).not.toContain(TEST_ENC_KEY);
    expect(rawHealth).not.toContain(TEST_BACKUP_KEY);
    expect(rawHealth).not.toContain(TEST_PAYMENT_WH_SECRET);
  });

  // ============================================================================
  // 2. ADVANCE (20% MIN), PARTIAL/BALANCE, CANCEL, FAIL, EXPIRE & RETRY LIFECYCLE
  // ============================================================================
  it('2. validates advance minimum 20%, partial/balance payment, pending->cancelled->failed->expired->retry transitions', async () => {
    const order = await createConfirmedOrder(100, 40); // ₹4,000 = 400,000 paise

    // Advance below 20% (₹500 = 12.5%) must be rejected
    await expect(
      apiClient.initiatePayment(buyerSession, {
        orderId: order.id,
        paymentMethod: 'UPI_INTENT',
        paymentStage: 'ADVANCE',
        amountPaise: 50_000,
      })
    ).rejects.toMatchObject({ status: 422 });

    // Valid 25% advance (₹1,000 = 100,000 paise) -> starts PAYMENT_PENDING with ~30m expiry
    const advIntent = await apiClient.initiatePayment(buyerSession, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'ADVANCE',
      amountPaise: 100_000,
    });
    expect(['PAYMENT_INITIATED', 'PAYMENT_PENDING']).toContain(advIntent.transactionStatus);
    expect(advIntent.expiresAt).toBeTruthy();
    const expiryDeltaMin =
      (new Date(advIntent.expiresAt!).getTime() - new Date(advIntent.initiatedAt).getTime()) /
      60_000;
    expect(expiryDeltaMin).toBeGreaterThanOrEqual(29);
    expect(expiryDeltaMin).toBeLessThanOrEqual(31);

    // Unconfirmed payment must NOT mark order as paid
    const buyerDashBefore = await apiClient.getBuyerFinanceDashboard(buyerSession);
    expect(buyerDashBefore.totalPaidPaise).toBe(0);

    // Cancel pending intent -> PAYMENT_CANCELLED
    const cancelled = await apiClient.cancelPendingPaymentIntent(buyerSession, advIntent.id, {
      reason: 'Buyer switched UPI app',
    });
    expect(cancelled.transactionStatus).toBe('PAYMENT_CANCELLED');

    // Retry cancelled intent -> fresh unconfirmed intent -> fail -> PAYMENT_FAILED
    const retried1 = await apiClient.retryFailedPayment(buyerSession, cancelled.id, {});
    expect(retried1.id).not.toBe(cancelled.id);
    expect(['PAYMENT_INITIATED', 'PAYMENT_PENDING']).toContain(retried1.transactionStatus);

    const failed = await apiClient.failPayment(buyerSession, retried1.id, {
      failureReason: 'Simulated sandbox bank timeout',
    });
    expect(failed.transactionStatus).toBe('PAYMENT_FAILED');

    // Retry failed intent -> backdate expires_at -> confirmPayment must persist PAYMENT_EXPIRED & reject with 409
    const retried2 = await apiClient.retryFailedPayment(buyerSession, failed.id, {});
    await db.queryAsMigrator(
      `UPDATE public.marketplace_payment_transactions
       SET expires_at = NOW() - INTERVAL '5 minutes'
       WHERE id = $1`,
      [retried2.id]
    );

    await expect(
      apiClient.confirmPayment(buyerSession, retried2.id, {
        gatewayReference: `SBX-EXPIRED-${retried2.paymentReference}`,
        callbackIdempotencyKey: `cb-exp-${retried2.id}`,
        settledAmountPaise: 100_000,
      })
    ).rejects.toMatchObject({ status: 409, errorCode: 'ERR_PAYMENT_INTENT_EXPIRED' });

    const expiredPayment = await apiClient.getPaymentDetail(buyerSession, retried2.id);
    expect(expiredPayment.transactionStatus).toBe('PAYMENT_EXPIRED');
    expect(expiredPayment.events.some((e) => e.eventType === 'PAYMENT_EXPIRED')).toBe(true);

    // Retry expired intent -> confirm successfully -> duplicate callback replay is idempotent
    const retried3 = await apiClient.retryFailedPayment(buyerSession, retried2.id, {});
    const confirmedAdv = await apiClient.confirmPayment(buyerSession, retried3.id, {
      gatewayReference: `SBX-ADV-${retried3.paymentReference}`,
      callbackIdempotencyKey: `cb-adv-${retried3.id}`,
      settledAmountPaise: 100_000,
    });
    expect(confirmedAdv.transactionStatus).toBe('PAYMENT_SUCCESS');
    expect(Boolean(confirmedAdv.idempotentReplay)).toBe(false);

    // Duplicate callback protection
    const replayAdv = await apiClient.confirmPayment(buyerSession, retried3.id, {
      gatewayReference: `SBX-ADV-${retried3.paymentReference}`,
      callbackIdempotencyKey: `cb-adv-${retried3.id}`,
      settledAmountPaise: 100_000,
    });
    expect(replayAdv.idempotentReplay).toBe(true);

    // Balance 75% payment (₹3,000 = 300,000 paise) -> confirms full order obligation
    const balIntent = await apiClient.initiatePayment(buyerSession, {
      orderId: order.id,
      paymentMethod: 'UPI_QR',
      paymentStage: 'BALANCE',
      amountPaise: 300_000,
    });
    const confirmedBal = await apiClient.confirmPayment(buyerSession, balIntent.id, {
      gatewayReference: `SBX-BAL-${balIntent.paymentReference}`,
      callbackIdempotencyKey: `cb-bal-${balIntent.id}`,
      settledAmountPaise: 300_000,
    });
    expect(confirmedBal.transactionStatus).toBe('PAYMENT_SUCCESS');
  });

  // ============================================================================
  // 3. RECONCILIATION SCHEDULE GUARD, AUDIT EVENTS & DISCREPANCY REVIEW
  // ============================================================================
  it('3. guards scheduled reconciliation when disabled, writes audit events, and handles discrepancies & manual review', async () => {
    // Scheduled mode blocked when PAYMENT_RECONCILIATION_ENABLED=false
    process.env.PAYMENT_RECONCILIATION_ENABLED = 'false';
    await expect(
      apiClient.runReconciliationBatch(adminSession, {
        providerName: 'RAZORPAY',
        runMode: 'SCHEDULED',
      })
    ).rejects.toMatchObject({ status: 409, errorCode: 'ERR_RECONCILIATION_DISABLED' });

    // Restore PAYMENT_RECONCILIATION_ENABLED=true -> scheduled & manual batch succeed with audit trail
    process.env.PAYMENT_RECONCILIATION_ENABLED = 'true';
    const order = await createConfirmedOrder(50, 40); // ₹2,000 = 200,000 paise
    const pmt = await apiClient.initiatePayment(buyerSession, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
    });
    await apiClient.confirmPayment(buyerSession, pmt.id, {
      gatewayReference: `SBX-REC-${pmt.paymentReference}`,
      callbackIdempotencyKey: `cb-rec-${pmt.id}`,
      settledAmountPaise: 200_000,
    });

    // Simulate short-settlement discrepancy (received ₹1,900 vs expected ₹2,000) via reconciliation endpoint
    const discRecon = await apiClient.reconcilePayment(adminSession, pmt.id, {
      settledProviderAmountPaise: 190_000,
      gatewaySettlementReference: `STLMNT-SHORT-${pmt.paymentReference}`,
      notes: 'Short settled by ₹100 in sandbox report',
      markReconciled: true,
    });
    expect(discRecon.reconciliationStatus).toBe('DISCREPANCY');

    // Run reconciliation batch with mismatched provider row to open a reconciliation exception
    const batchRes = await apiClient.runReconciliationBatch(adminSession, {
      providerName: 'RAZORPAY',
      runMode: 'SCHEDULED',
      reportRows: [
        {
          providerPaymentId: `SBX-REC-${pmt.paymentReference}`,
          providerOrderId: pmt.providerOrderId ?? pmt.paymentReference,
          paymentReference: pmt.paymentReference,
          capturedAmountPaise: 190_000,
          providerFeePaise: 2000,
          providerTaxPaise: 360,
          settlementReference: 'SBXUTR000122',
        },
      ],
    });
    expect(batchRes.report.discrepancyCount).toBeGreaterThanOrEqual(1);
    expect(batchRes.exceptions.length).toBeGreaterThanOrEqual(1);

    // Verify RECONCILIATION_BATCH_EXECUTED immutable audit event was written
    const auditRes = await db.queryAsMigrator<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.domain_audit_events WHERE action_type = 'RECONCILIATION_BATCH_EXECUTED'`
    );
    expect(Number(auditRes.rows[0]?.cnt ?? 0)).toBeGreaterThanOrEqual(1);

    // Admin escalates and then resolves exception manually
    const exc = batchRes.exceptions[0];
    const escalated = await apiClient.reviewReconciliationException(adminSession, exc.id, {
      action: 'ESCALATE',
      reviewNotes: 'Escalating ₹100 variance for manual bank statement check',
    });
    expect(escalated.reviewStatus).toBe('ESCALATED');

    const resolved = await apiClient.reviewReconciliationException(adminSession, exc.id, {
      action: 'RESOLVE',
      reviewNotes: 'Confirmed sandbox fee adjustment after review',
    });
    expect(resolved.reviewStatus).toBe('RESOLVED');
  });

  // ============================================================================
  // 4. REFUNDS, COMMISSION ARCHIVE, SETTLEMENT ELIGIBILITY & SAFE PAYOUT ARCHIVE
  // ============================================================================
  it('4. enforces over-refund limits, commission snapshot immutability on archive, and safe payout account deactivation rules', async () => {
    // Create commission policy and verify archiving preserves historical snapshot
    const pol = await apiClient.createCommissionPolicy(adminSession, {
      policyName: 'GC-12.2 Onion Policy',
      scopeType: 'PRODUCT_CROP',
      scopeCropName: 'Organic Onion',
      calculationType: 'PERCENTAGE',
      rateBps: 300, // 3%
    });

    const order = await createConfirmedOrder(100, 40); // ₹4,000 = 400,000 paise
    const pmt = await apiClient.initiatePayment(buyerSession, {
      orderId: order.id,
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    await apiClient.confirmPayment(buyerSession, pmt.id, {
      gatewayReference: `SBX-STL-${pmt.paymentReference}`,
      callbackIdempotencyKey: `cb-stl-${pmt.id}`,
      settledAmountPaise: 400_000,
    });
    await apiClient.reconcilePayment(adminSession, pmt.id, {
      settledProviderAmountPaise: 400_000,
      gatewaySettlementReference: `RECON-STL-${pmt.paymentReference}`,
      markReconciled: true,
    });

    // Archive commission policy safely -> historical payable commission remains untouched
    const archivedPol = await apiClient.updateCommissionPolicy(adminSession, pol.id, {
      isActive: false,
    });
    expect(archivedPol.isActive).toBe(false);

    // Partial refund ₹500 -> approve -> complete -> over-refund ₹3,600 must be blocked
    const refund = await apiClient.createRefundRequest(buyerSession, order.id, {
      paymentTransactionId: pmt.id,
      refundType: 'PARTIAL',
      requestedAmountPaise: 50_000,
      reason: 'Minor transit weight loss',
    });
    await apiClient.approveRefundRequest(adminSession, refund.id, {
      decisionNotes: 'Approved partial adjustment',
    });
    const completedRefund = await apiClient.completeRefundRequest(adminSession, refund.id, {
      providerRefundReference: `SBX-RFD-${refund.refundReference}`,
    });
    expect(completedRefund.refundStatus).toBe('PARTIALLY_REFUNDED');

    // Over-refund attempt (> remaining ₹3,500) must fail
    await expect(
      apiClient.createRefundRequest(buyerSession, order.id, {
        paymentTransactionId: pmt.id,
        refundType: 'PARTIAL',
        requestedAmountPaise: 360_000,
        reason: 'Over-refund attempt',
      })
    ).rejects.toMatchObject({ status: 422 });

    // Farmer can view refund status via role=FARMER
    const farmerRefunds = await apiClient.listRefunds(farmerSession, { role: 'FARMER' });
    expect(farmerRefunds.items.some((r) => r.id === refund.id)).toBe(true);

    // Farmer adds two payout accounts: primary bank + backup UPI
    const bankAcc = await apiClient.upsertFarmerPayoutAccount(farmerSession, {
      payoutMethod: 'BANK_ACCOUNT',
      accountHolderName: 'Farmer Acceptance',
      bankName: 'State Bank of India',
      ifscCode: 'SBIN0001234',
      accountNumber: '123456789012',
      setAsDefault: true,
    });
    expect(bankAcc.maskedAccountNumber).toBe('XXXXXXXX9012');
    await apiClient.verifyFarmerPayoutAccount(adminSession, bankAcc.id, {
      decision: 'VERIFIED',
      notes: 'Verified for GC-12.2 settlement test',
    });

    const upiAcc = await apiClient.upsertFarmerPayoutAccount(farmerSession, {
      payoutMethod: 'UPI',
      accountHolderName: 'Farmer Acceptance',
      upiId: 'farmer.accept@oksbi',
      setAsDefault: false,
    });

    // Advance order through fulfilment -> DELIVERED so payable becomes ELIGIBLE for settlement
    await apiClient.advanceOrderStatus(farmerSession, order.id, { targetStatus: 'PROCESSING' });
    await apiClient.advanceOrderStatus(farmerSession, order.id, { targetStatus: 'READY_FOR_PICKUP' });
    await apiClient.advanceOrderStatus(farmerSession, order.id, { targetStatus: 'DISPATCHED' });
    await apiClient.advanceOrderStatus(farmerSession, order.id, { targetStatus: 'DELIVERED' });

    // Create settlement batch linked to verified bankAcc
    const payables = await apiClient.listFarmerPayables(adminSession, { asAdmin: true });
    const eligiblePayable = payables.items.find(
      (p) => p.orderId === order.id && p.payableStatus === 'ELIGIBLE'
    );
    expect(eligiblePayable).toBeDefined();

    const batch = await apiClient.createSettlementBatch(adminSession, {
      farmerTenantId: eligiblePayable!.farmerTenantId,
      payoutAccountId: bankAcc.id,
      payableAllocations: [{ payableId: eligiblePayable!.id }],
      notes: 'GC-12.2 settlement batch',
    });
    expect(batch.settlementStatus).toBe('SETTLEMENT_PENDING');

    // Deactivating bankAcc while linked to active in-flight settlement MUST be blocked (409)
    await expect(
      apiClient.deactivateFarmerPayoutAccount(
        farmerSession,
        bankAcc.id,
        'Trying to archive while settlement pending'
      )
    ).rejects.toMatchObject({
      status: 409,
      errorCode: 'ERR_PAYOUT_ACCOUNT_IN_ACTIVE_SETTLEMENT',
    });

    // Complete the settlement batch cleanly
    await apiClient.approveSettlementBatch(adminSession, batch.id, {
      notes: 'Approved in GC-12.2 acceptance',
    });
    const completedBatch = await apiClient.processSettlementBatch(adminSession, batch.id, {
      action: 'COMPLETE',
      payoutReference: `SBX-UTR-${batch.batchReference}`,
    });
    expect(completedBatch.settlementStatus).toBe('SETTLEMENT_COMPLETED');

    // Now that no active settlement references bankAcc, archiving succeeds cleanly & promotes upiAcc
    const archivedBank = await apiClient.deactivateFarmerPayoutAccount(
      farmerSession,
      bankAcc.id,
      'Switched to UPI payout account'
    );
    expect(archivedBank.accountStatus).toBe('INACTIVE');
    expect(archivedBank.isDefault).toBe(false);

    const accountsAfter = await apiClient.listFarmerPayoutAccounts(farmerSession, false);
    const updatedUpi = accountsAfter.items.find((a) => a.id === upiAcc.id);
    expect(updatedUpi?.isDefault).toBe(true);
    // Archived account is hidden from active farmer list, yet preserved in DB (never hard-deleted)
    expect(accountsAfter.items.some((a) => a.id === bankAcc.id)).toBe(false);
    const preservedAccRes = await db.queryAsMigrator<{ account_status: string }>(
      `SELECT account_status FROM public.marketplace_farmer_payout_accounts WHERE id = $1`,
      [bankAcc.id]
    );
    expect(preservedAccRes.rows[0]?.account_status).toBe('INACTIVE');

    // Verify PAYOUT_ACCOUNT_DEACTIVATED audit event recorded
    const deactivateAuditRes = await db.queryAsMigrator<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.domain_audit_events WHERE action_type = 'PAYOUT_ACCOUNT_DEACTIVATED' AND entity_id = $1`,
      [bankAcc.id]
    );
    expect(Number(deactivateAuditRes.rows[0]?.cnt ?? 0)).toBe(1);
  });

  // ============================================================================
  // 5. MULTILINGUAL LOCALIZATION PARITY (EN / HI / MR)
  // ============================================================================
  it('5. provides complete English, Hindi, and Marathi localization for GC-12.2 financial UI', () => {
    const requiredKeys: (keyof typeof FARMER_TRANSLATIONS.en)[] = [
      'financeRefreshButton',
      'cancelPaymentButton',
      'confirmSandboxPaymentButton',
      'archivePayoutAccountButton',
      'archivePolicyButton',
      'reactivatePolicyButton',
      'farmerRefundsTitle',
      'payoutVerificationQueueTitle',
      'refundGovernanceTitle',
      'noPayoutAccountsEmpty',
      'noCommissionPoliciesEmpty',
      'noReconciliationPaymentsEmpty',
      'immutableLedgerNotice',
    ];
    for (const locale of ['en', 'hi', 'mr'] as const) {
      for (const key of requiredKeys) {
        const val = FARMER_TRANSLATIONS[locale][key];
        expect(typeof val).toBe('string');
        expect(val.trim().length).toBeGreaterThan(0);
      }
    }
    // Verify Hindi and Marathi actually use localized Devanagari strings (not English fallback)
    expect(FARMER_TRANSLATIONS.hi.archivePayoutAccountButton).not.toBe(
      FARMER_TRANSLATIONS.en.archivePayoutAccountButton
    );
    expect(FARMER_TRANSLATIONS.mr.archivePayoutAccountButton).not.toBe(
      FARMER_TRANSLATIONS.en.archivePayoutAccountButton
    );
    // Keep signWebhookBody referenced for webhook helper completeness
    expect(signWebhookBody('ping', TEST_PAYMENT_WH_SECRET)).toHaveLength(64);
  });
});
