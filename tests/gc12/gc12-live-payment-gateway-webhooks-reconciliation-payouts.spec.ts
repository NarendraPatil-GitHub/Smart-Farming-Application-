import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  getFinancialActivationGateStatus,
  getPaymentWebhookSecret,
  getPayoutWebhookSecret,
  validateFinancialLiveModeConfiguration,
} from '../../src/backend/core-domain/finance/payment-provider.adapter';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER } from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { FinancialManagementHub } from '../../src/frontend/components/FinancialManagementSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';

function authHeaders(session: {
  sessionToken?: string;
  tenantId: string;
  userId: string;
  locale?: string;
}): Record<string, string> {
  return {
    Authorization: `Bearer ${session.sessionToken ?? ''}`,
    'x-tenant-id': session.tenantId,
    'x-user-id': session.userId,
    'x-locale': session.locale ?? 'en',
  };
}

function futureIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000).toISOString();
}

function signWebhookBody(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

describe('GC-12 — KrishiSetu Live Payment Gateway, UPI Collection, Refunds & Farmer Bank Settlements (38 Scenarios)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001299';
  const PAYMENT_WEBHOOK_SECRET = 'ks_gc12_test_payment_wh_secret_9a8b7c6d5e';
  const PAYOUT_WEBHOOK_SECRET = 'ks_gc12_test_payout_wh_secret_1f2e3d4c5b';
  const INITIAL_ENC_KEY = 'ks_gc12_enc_key_primary_0123456789abcdef0123456789';
  const ROTATED_ENC_KEY = 'ks_gc12_enc_key_rotated_fedcba9876543210fedcba9876';

  let adminSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let buyer1Session: ActiveFarmerSession;
  let buyer1ProfileId: string;
  let buyer2Session: ActiveFarmerSession;
  let buyer2ProfileId: string;
  let listingId: string;

  // Cross-test references
  let primaryOrderId: string;
  let primaryPaymentId: string;
  let primaryPaymentRef: string;
  let primaryProviderOrderId: string;
  let primaryGatewayPaymentId: string;
  let verifiedPayoutAccountId: string;
  let unverifiedPayoutAccountId: string;
  let failedValidationPayoutAccountId: string;
  let primarySettlementId: string;
  let primarySettlementRef: string;
  let primaryProviderPayoutId: string;
  let primaryRefundId: string;
  let primaryExceptionId: string;

  const savedEnv: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    'MARKETPLACE_MODERATION_REQUIRED',
    'MARKETPLACE_FINANCE_ADMIN_PHONES',
    'MARKETPLACE_CASH_PAYMENT_ENABLED',
    'MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT',
    'PAYMENT_LIVE_MODE_ENABLED',
    'PAYOUT_LIVE_MODE_ENABLED',
    'PAYMENT_WEBHOOK_SECRET',
    'PAYOUT_WEBHOOK_SECRET',
    'FINANCE_PAYOUT_ENCRYPTION_KEY',
    'FINANCE_PAYOUT_ENCRYPTION_KEY_ID',
    'FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS',
  ];

  async function bootApp(
    extraEnv: Record<string, string> = {}
  ): Promise<{
    instance: INestApplication;
    url: string;
    client: KrishiSetuApiClient;
  }> {
    const instance = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: pgliteDataDir,
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      MARKETPLACE_MODERATION_REQUIRED: 'false',
      MARKETPLACE_FINANCE_ADMIN_PHONES: ADMIN_PHONE,
      MARKETPLACE_CASH_PAYMENT_ENABLED: 'false',
      MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT: '20',
      PAYMENT_LIVE_MODE_ENABLED: 'false',
      PAYOUT_LIVE_MODE_ENABLED: 'false',
      PAYMENT_WEBHOOK_SECRET,
      PAYOUT_WEBHOOK_SECRET,
      FINANCE_PAYOUT_ENCRYPTION_KEY: INITIAL_ENC_KEY,
      FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'v2-primary',
      ...extraEnv,
    });
    await instance.init();
    const server = await instance.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;
    return { instance, url, client: new KrishiSetuApiClient(url) };
  }

  async function postPaymentWebhook(
    payloadObj: Record<string, unknown>,
    options: {
      readonly provider?: string;
      readonly secret?: string;
      readonly overrideSignature?: string;
      readonly eventIdHeader?: string;
    } = {}
  ) {
    const rawBody = JSON.stringify(payloadObj);
    const sig =
      options.overrideSignature ??
      signWebhookBody(rawBody, options.secret ?? PAYMENT_WEBHOOK_SECRET);
    const provider = options.provider ?? 'razorpay';
    const req = request(app.getHttpServer())
      .post(`/api/v1/webhooks/payments/${provider}`)
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig);
    if (options.eventIdHeader) {
      req.set('x-razorpay-event-id', options.eventIdHeader);
    }
    return req.send(rawBody);
  }

  async function postPayoutWebhook(
    payloadObj: Record<string, unknown>,
    options: {
      readonly provider?: string;
      readonly secret?: string;
      readonly overrideSignature?: string;
      readonly eventIdHeader?: string;
    } = {}
  ) {
    const rawBody = JSON.stringify(payloadObj);
    const sig =
      options.overrideSignature ??
      signWebhookBody(rawBody, options.secret ?? PAYOUT_WEBHOOK_SECRET);
    const provider = options.provider ?? 'razorpayx';
    const req = request(app.getHttpServer())
      .post(`/api/v1/webhooks/payouts/${provider}`)
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig);
    if (options.eventIdHeader) {
      req.set('x-razorpay-event-id', options.eventIdHeader);
    }
    return req.send(rawBody);
  }

  async function signInFarmerWithOtp(
    phoneE164: string,
    farmerName: string
  ): Promise<ActiveFarmerSession> {
    const challenge = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale: 'en',
    });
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

  async function registerBuyerWithOtp(params: {
    phoneE164: string;
    fullName: string;
    businessName: string;
    districtName: string;
  }): Promise<{ session: ActiveFarmerSession; profileId: string }> {
    const otp = await apiClient.requestBuyerOtp({
      phoneE164: params.phoneE164,
      preferredLocale: 'en',
    });
    const reg = await apiClient.registerOrSignInBuyerWithOtp({
      challengeId: otp.challengeId,
      phoneE164: params.phoneE164,
      otpCode: otp.demoOtpCode!,
      fullName: params.fullName,
      buyerType: 'WHOLESALER',
      businessName: params.businessName,
      stateName: 'Maharashtra',
      districtName: params.districtName,
      talukaOrCity: params.districtName,
      preferredLocale: 'en',
    });
    return {
      session: mapAuthSessionDtoToActiveSession(reg.session),
      profileId: reg.buyerProfile.id,
    };
  }

  async function createConfirmedOrder(params: {
    buyerSession: ActiveFarmerSession;
    buyerProfileId: string;
    quantity: number;
    unitPriceInr: number;
    advanceToDelivered?: boolean;
  }) {
    const rfq = await apiClient.createRfq(params.buyerSession, {
      buyerProfileId: params.buyerProfileId,
      listingId,
      requiredQuantity: params.quantity,
      unit: 'KG',
      targetPriceInr: params.unitPriceInr,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      deliveryLocationLabel: 'APMC Vashi',
      buyerMessage: 'GC-12 order fixture',
    });
    const qtn = await apiClient.createQuotation(farmerASession, {
      rfqId: rfq.id,
      offeredQuantity: params.quantity,
      unit: 'KG',
      unitPriceInr: params.unitPriceInr,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(5),
      farmerRemarks: 'Confirmed commercial quotation',
    });
    const createdOrder = await apiClient.acceptQuotationAndCreateOrder(
      params.buyerSession,
      qtn.id,
      {}
    );
    const confirmed = await apiClient.confirmOrder(farmerASession, createdOrder.id, {
      notes: 'Confirmed for payment & fulfilment',
    });
    if (params.advanceToDelivered) {
      await apiClient.advanceOrderStatus(farmerASession, confirmed.id, {
        targetStatus: 'PROCESSING',
      });
      await apiClient.advanceOrderStatus(farmerASession, confirmed.id, {
        targetStatus: 'READY_FOR_PICKUP',
      });
      await apiClient.advanceOrderStatus(farmerASession, confirmed.id, {
        targetStatus: 'DISPATCHED',
      });
      await apiClient.advanceOrderStatus(farmerASession, confirmed.id, {
        targetStatus: 'DELIVERED',
      });
    }
    return confirmed;
  }

  beforeAll(async () => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
    }
    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    process.env.MARKETPLACE_FINANCE_ADMIN_PHONES = ADMIN_PHONE;
    process.env.MARKETPLACE_CASH_PAYMENT_ENABLED = 'false';
    process.env.MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT = '20';
    process.env.PAYMENT_LIVE_MODE_ENABLED = 'false';
    process.env.PAYOUT_LIVE_MODE_ENABLED = 'false';
    process.env.PAYMENT_WEBHOOK_SECRET = PAYMENT_WEBHOOK_SECRET;
    process.env.PAYOUT_WEBHOOK_SECRET = PAYOUT_WEBHOOK_SECRET;
    process.env.FINANCE_PAYOUT_ENCRYPTION_KEY = INITIAL_ENC_KEY;
    process.env.FINANCE_PAYOUT_ENCRYPTION_KEY_ID = 'v2-primary';
    delete process.env.FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS;

    tempPersistDir = mkdtempSync(join(tmpdir(), 'ks-gc12-persist-'));
    pgliteDataDir = join(tempPersistDir, 'pglite-data');
    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    adminSession = await signInFarmerWithOtp(ADMIN_PHONE, 'GC-12 Finance Admin');
    farmerASession = await signInFarmerWithOtp('+919820001201', 'Ramesh Patil');
    farmerBSession = await signInFarmerWithOtp('+919820001202', 'Suresh Deshmukh');

    const b1 = await registerBuyerWithOtp({
      phoneE164: '+919820001211',
      fullName: 'Vikram Mehta',
      businessName: 'Mehta Organic Exports',
      districtName: 'Mumbai',
    });
    buyer1Session = b1.session;
    buyer1ProfileId = b1.profileId;

    const b2 = await registerBuyerWithOtp({
      phoneE164: '+919820001212',
      fullName: 'Anjali Kulkarni',
      businessName: 'Sahyadri Fresh Mart',
      districtName: 'Pune',
    });
    buyer2Session = b2.session;
    buyer2ProfileId = b2.profileId;

    // Seed traceable farm -> listing for Farmer A
    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Patil Sahyadri Organic Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 5.0,
    });
    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farm.farmId,
      parcelName: 'Gat 51 West',
      surveyOrGatNumber: '51/2',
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
    const plot = await apiClient.createPlot(farmerASession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot O1',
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
    const cycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Organic Red Onion',
      varietyOrSeedName: 'Bhima Super',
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
      quantity: 20000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'GC-12 cured organic onion harvest',
    });
    const lot = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvest.harvestId,
      quantity: 20000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Dry ventilated chawl storage',
    });
    const listing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lot.lotId,
      displayTitle: 'Organic Nashik Red Onion — Grade A',
      description: 'Export-grade organic onions with full plot traceability',
      availableQuantity: 20000,
      unit: 'KG',
      minimumOrderQuantity: 10,
      expectedPriceInr: 40,
      priceUnit: 'PER_KG',
      pricingMode: 'NEGOTIABLE',
      availableFromDate: '2026-04-11',
      availableUntilDate: '2027-04-11',
      pickupLocationLabel: 'Pimpalgaon Baswant, Nashik',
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
    if (tempPersistDir) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
  });

  // ============================================================================
  // SECTION A: MIGRATION, ACTIVATION GATES & PAYMENT COLLECTION (SCENARIOS 1-10)
  // ============================================================================
  it('1. applies migration 0016 cleanly, registers all 6 GC-12 tables in FK snapshot order, and defaults live gates OFF', async () => {
    const health = await request(app.getHttpServer())
      .get('/api/v1/health/persistence')
      .expect(200);
    expect(Number(health.body.migrationStatus.latestMigrationVersion)).toBeGreaterThanOrEqual(16);
    expect(health.body.migrationStatus.appliedCount).toBeGreaterThanOrEqual(15);

    for (const table of [
      'marketplace_payment_webhook_events',
      'marketplace_provider_settlement_reports',
      'marketplace_reconciliation_exceptions',
      'marketplace_payout_account_verification_events',
      'marketplace_payout_execution_attempts',
      'marketplace_provider_fee_records',
    ]) {
      expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain(table);
    }

    const gates = await apiClient.getActivationGateStatus(adminSession);
    expect(gates.paymentLiveModeEnabled).toBe(false);
    expect(gates.payoutLiveModeEnabled).toBe(false);
    expect(gates.activeEncryptionKeyId).toBe('v2-primary');
  });

  it('2. creates UPI_INTENT / UPI_QR / NET_BANKING / CARD payment intents via Razorpay adapter with zero secret leakage', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 1000,
      unitPriceInr: 40, // ₹40,000 = 4,000,000 paise
      advanceToDelivered: true,
    });
    primaryOrderId = order.id;

    const intent = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });

    expect(intent.paymentProvider).toBe('RAZORPAY');
    expect(intent.paymentMethod).toBe('UPI_INTENT');
    expect(intent.grossAmountPaise).toBe(4000000);
    expect(intent.providerOrderId).toMatch(/^order_rzp_sbx_/);
    expect(intent.expiresAt).toBeTruthy();
    expect(typeof intent.checkoutPayload?.upiIntentUri).toBe('string');
    expect(String(intent.checkoutPayload?.upiIntentUri)).toContain('upi://pay');

    const serialized = JSON.stringify(intent);
    expect(serialized).not.toContain(PAYMENT_WEBHOOK_SECRET);
    expect(serialized).not.toContain(PAYOUT_WEBHOOK_SECRET);
    expect(serialized).not.toContain(INITIAL_ENC_KEY);

    primaryPaymentId = intent.id;
    primaryPaymentRef = intent.paymentReference;
    primaryProviderOrderId = intent.providerOrderId!;
  });

  it('3. keeps payment strictly pending (PAYMENT_INITIATED) until signed provider webhook confirms settlement', async () => {
    const detail = await apiClient.getPaymentDetail(buyer1Session, primaryPaymentId);
    expect(['PAYMENT_INITIATED', 'PAYMENT_PENDING']).toContain(detail.transactionStatus);
    expect(detail.confirmedAt).toBeNull();
  });

  it('4. confirms payment via signed raw-body payment.captured webhook, recording UTR, gateway fee/tax, and syncing order + commission + payable', async () => {
    primaryGatewayPaymentId = `pay_gc12_${Date.now()}`;
    const nowSec = Math.floor(Date.now() / 1000);
    const res = await postPaymentWebhook(
      {
        id: 'evt_pay_captured_primary_01',
        event: 'payment.captured',
        created_at: nowSec,
        payload: {
          payment: {
            entity: {
              id: primaryGatewayPaymentId,
              order_id: primaryProviderOrderId,
              amount: 4000000,
              currency: 'INR',
              status: 'captured',
              method: 'upi',
              fee: 8000,
              tax: 1440,
              acquirer_data: { rrn: '423198765432', utr: 'UTRGC12CAPT001' },
              notes: { payment_reference: primaryPaymentRef },
            },
          },
        },
      },
      { eventIdHeader: 'evt_pay_captured_primary_01' }
    );

    expect(res.status).toBe(200);
    expect(res.body.accepted).toBe(true);
    expect(res.body.processingStatus).toBe('PROCESSED');
    expect(res.body.duplicateIgnored).toBe(false);

    const verified = await apiClient.getPaymentDetail(buyer1Session, primaryPaymentId);
    expect(verified.transactionStatus).toBe('PAYMENT_SUCCESS');
    expect(verified.grossAmountPaise).toBe(4000000);
    expect(verified.gatewayReference).toBe(primaryGatewayPaymentId);
    expect(verified.providerFeePaise).toBe(8000);
    expect(verified.providerTaxPaise).toBe(1440);

    const payables = await apiClient.listFarmerPayables(farmerASession, { asAdmin: false });
    const matchedPayable = payables.items.find((p) => p.orderId === primaryOrderId);
    expect(matchedPayable).toBeDefined();
    expect(matchedPayable!.confirmedPaidPaise).toBe(4000000);
    expect(matchedPayable!.payableStatus).toBe('ELIGIBLE');
  });

  it('5. ignores duplicate payment.captured webhook idempotently with zero double credit', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const dupRes = await postPaymentWebhook(
      {
        id: 'evt_pay_captured_primary_01',
        event: 'payment.captured',
        created_at: nowSec,
        payload: {
          payment: {
            entity: {
              id: primaryGatewayPaymentId,
              order_id: primaryProviderOrderId,
              amount: 4000000,
              currency: 'INR',
              status: 'captured',
              notes: { payment_reference: primaryPaymentRef },
            },
          },
        },
      },
      { eventIdHeader: 'evt_pay_captured_primary_01' }
    );

    expect(dupRes.status).toBe(200);
    expect(dupRes.body.duplicateIgnored).toBe(true);
    expect(dupRes.body.processingStatus).toBe('DUPLICATE_IGNORED');

    const payables = await apiClient.listFarmerPayables(farmerASession, { asAdmin: false });
    const matchedPayable = payables.items.find((p) => p.orderId === primaryOrderId);
    expect(matchedPayable!.confirmedPaidPaise).toBe(4000000);
  });

  it('6. rejects payment webhook with invalid HMAC-SHA256 signature (401) and logs suspicious event', async () => {
    const res = await postPaymentWebhook(
      {
        id: 'evt_bad_sig_01',
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          payment: {
            entity: {
              id: 'pay_forged_1',
              order_id: primaryProviderOrderId,
              amount: 4000000,
              currency: 'INR',
            },
          },
        },
      },
      { overrideSignature: 'deadbeef00112233445566778899aabbccddeeff00112233445566778899aabb' }
    );

    expect(res.status).toBe(401);
    const events = await apiClient.listAdminWebhookEvents(adminSession, 'REJECTED_SIGNATURE');
    expect(events.items.length).toBeGreaterThanOrEqual(1);
  });

  it('7. rejects stale payment webhook outside replay timestamp window (400)', async () => {
    const staleTimestamp = Math.floor(Date.now() / 1000) - 3600; // 1 hour old (> 300s window)
    const res = await postPaymentWebhook(
      {
        id: 'evt_stale_replay_01',
        event: 'payment.captured',
        created_at: staleTimestamp,
        payload: {
          payment: {
            entity: {
              id: 'pay_stale_1',
              order_id: primaryProviderOrderId,
              amount: 4000000,
              currency: 'INR',
            },
          },
        },
      },
      { eventIdHeader: 'evt_stale_replay_01' }
    );

    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('ERR_WEBHOOK_REPLAY_WINDOW_EXCEEDED');
  });

  it('8. rejects payment.captured webhook with amount mismatch and opens a manual reconciliation exception without marking paid', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 200,
      unitPriceInr: 40, // ₹8,000 = 800,000 paise
    });
    const intent = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_QR',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });

    const res = await postPaymentWebhook(
      {
        id: `evt_amt_mismatch_${Date.now()}`,
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          payment: {
            entity: {
              id: `pay_mismatch_${Date.now()}`,
              order_id: intent.providerOrderId,
              amount: 750000, // short by ₹500
              currency: 'INR',
              status: 'captured',
              notes: { payment_reference: intent.paymentReference },
            },
          },
        },
      }
    );

    expect(res.status).toBe(200);
    expect(res.body.processingStatus).toBe('REJECTED_VALIDATION');

    const after = await apiClient.getPaymentDetail(buyer1Session, intent.id);
    expect(after.transactionStatus).not.toBe('PAYMENT_SUCCESS');
    expect(['AMOUNT_MISMATCH', 'DISCREPANCY']).toContain(after.reconciliationStatus);

    const exceptions = await apiClient.listReconciliationExceptions(adminSession, 'OPEN');
    expect(
      exceptions.items.some(
        (e) => e.paymentTransactionId === intent.id && e.exceptionType === 'AMOUNT_MISMATCH'
      )
    ).toBe(true);
  });

  it('9. prevents a late payment.failed webhook from overwriting an already verified PAYMENT_SUCCESS transaction', async () => {
    const res = await postPaymentWebhook(
      {
        id: `evt_late_fail_${Date.now()}`,
        event: 'payment.failed',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          payment: {
            entity: {
              id: primaryGatewayPaymentId,
              order_id: primaryProviderOrderId,
              amount: 4000000,
              currency: 'INR',
              error_description: 'Delayed failure notification',
              notes: { payment_reference: primaryPaymentRef },
            },
          },
        },
      }
    );

    expect(res.status).toBe(200);
    expect(res.body.processingStatus).toBe('DUPLICATE_IGNORED');
    expect(res.body.duplicateIgnored).toBe(true);

    const stillPaid = await apiClient.getPaymentDetail(buyer1Session, primaryPaymentId);
    expect(stillPaid.transactionStatus).toBe('PAYMENT_SUCCESS');
  });

  it('10. supports cancel pending payment intent, retry failed/cancelled payment, and blocks overpayment & sub-minimum advance', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 250,
      unitPriceInr: 40, // ₹10,000 = 1,000,000 paise
    });

    // Sub-minimum advance (< 20% = 200,000 paise) blocked
    await expect(
      apiClient.initiatePayment(buyer1Session, {
        orderId: order.id,
        paymentMethod: 'UPI_INTENT',
        paymentStage: 'ADVANCE',
        amountPaise: 100000, // 10%
      })
    ).rejects.toThrow();

    // Overpayment (> ₹10,000) blocked
    await expect(
      apiClient.initiatePayment(buyer1Session, {
        orderId: order.id,
        paymentMethod: 'NET_BANKING',
        paymentStage: 'PARTIAL',
        amountPaise: 1200000,
      })
    ).rejects.toThrow();

    const pending = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'CARD',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });

    const cancelled = await apiClient.cancelPendingPaymentIntent(buyer1Session, pending.id, {
      reason: 'Buyer switched to UPI',
    });
    expect(cancelled.transactionStatus).toBe('PAYMENT_CANCELLED');

    const retried = await apiClient.retryFailedPayment(buyer1Session, pending.id, {
      paymentMethod: 'UPI_INTENT',
    });
    expect(retried.id).not.toBe(pending.id);
    expect(retried.transactionStatus).toBe('PAYMENT_INITIATED');
    expect(retried.paymentMethod).toBe('UPI_INTENT');
  });

  // ============================================================================
  // SECTION B: AUTOMATED RECONCILIATION & EXCEPTION REVIEW (SCENARIOS 11-16)
  // ============================================================================
  it('11. runs automated reconciliation batch, matches settled payment with fees/tax/net, and marks RECONCILED', async () => {
    const res = await apiClient.runReconciliationBatch(adminSession, {
      providerName: 'RAZORPAY',
      runMode: 'REPORT_IMPORT',
      reportRows: [
        {
          providerPaymentId: primaryGatewayPaymentId,
          providerOrderId: primaryProviderOrderId,
          paymentReference: primaryPaymentRef,
          capturedAmountPaise: 4000000,
          providerFeePaise: 8000,
          providerTaxPaise: 1440,
          netSettlementPaise: 3990560,
          currencyCode: 'INR',
          settlementReference: 'UTRGC12RECON01',
          settledAtIso: new Date().toISOString(),
        },
      ],
    });

    expect(res.report.matchedCount).toBe(1);
    expect(res.report.discrepancyCount).toBe(0);
    expect(res.report.totalProviderFeesPaise).toBe(8000);
    expect(res.report.totalProviderTaxPaise).toBe(1440);
    expect(res.report.totalNetSettlementPaise).toBe(3990560);

    const after = await apiClient.getPaymentDetail(adminSession, primaryPaymentId);
    expect(after.reconciliationStatus).toBe('RECONCILED');
  });

  it('12. flags AMOUNT_MISMATCH during reconciliation and NEVER auto-resolves discrepancies', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 100,
      unitPriceInr: 40, // 400,000 paise
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });
    const gwId = `pay_recon_amt_${Date.now()}`;
    await postPaymentWebhook({
      id: `evt_recon_amt_${Date.now()}`,
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: gwId,
            order_id: pmt.providerOrderId,
            amount: 400000,
            currency: 'INR',
            status: 'captured',
            notes: { payment_reference: pmt.paymentReference },
          },
        },
      },
    });

    const batch = await apiClient.runReconciliationBatch(adminSession, {
      providerName: 'RAZORPAY',
      runMode: 'REPORT_IMPORT',
      reportRows: [
        {
          providerPaymentId: gwId,
          providerOrderId: pmt.providerOrderId,
          paymentReference: pmt.paymentReference,
          capturedAmountPaise: 395000, // ₹50 short
          providerFeePaise: 500,
          providerTaxPaise: 90,
          netSettlementPaise: 394410,
          currencyCode: 'INR',
        },
      ],
    });

    expect(batch.report.discrepancyCount).toBeGreaterThanOrEqual(1);
    const exc = batch.exceptions.find((e) => e.exceptionType === 'AMOUNT_MISMATCH');
    expect(exc).toBeDefined();
    expect(exc!.reviewStatus).toBe('OPEN');
    primaryExceptionId = exc!.id;
  });

  it('13. detects MISSING_PROVIDER_TRANSACTION when a captured internal payment is absent from settlement report', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 50,
      unitPriceInr: 40, // 200,000 paise
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_QR',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });
    await postPaymentWebhook({
      id: `evt_missing_prov_${Date.now()}`,
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: `pay_missing_prov_${Date.now()}`,
            order_id: pmt.providerOrderId,
            amount: 200000,
            currency: 'INR',
            status: 'captured',
            notes: { payment_reference: pmt.paymentReference },
          },
        },
      },
    });

    const batch = await apiClient.runReconciliationBatch(adminSession, {
      providerName: 'RAZORPAY',
      runMode: 'REPORT_IMPORT',
      reportRows: [],
    });

    expect(
      batch.exceptions.some(
        (e) =>
          e.paymentTransactionId === pmt.id &&
          e.exceptionType === 'MISSING_PROVIDER_TRANSACTION'
      )
    ).toBe(true);
  });

  it('14. detects unmatched/orphan and DUPLICATE_PROVIDER_TRANSACTION in provider settlement reports', async () => {
    const batch = await apiClient.runReconciliationBatch(adminSession, {
      providerName: 'RAZORPAY',
      runMode: 'REPORT_IMPORT',
      reportRows: [
        {
          providerPaymentId: 'pay_orphan_99999',
          capturedAmountPaise: 150000,
          providerFeePaise: 300,
          providerTaxPaise: 54,
          netSettlementPaise: 149646,
          currencyCode: 'INR',
        },
        {
          providerPaymentId: 'pay_orphan_99999',
          capturedAmountPaise: 150000,
          providerFeePaise: 300,
          providerTaxPaise: 54,
          netSettlementPaise: 149646,
          currencyCode: 'INR',
        },
      ],
    });

    expect(batch.report.duplicateProviderCount).toBeGreaterThanOrEqual(2);
    expect(
      batch.exceptions.filter(
        (e) =>
          e.providerReference === 'pay_orphan_99999' &&
          e.exceptionType === 'DUPLICATE_PROVIDER_TRANSACTION'
      ).length
    ).toBeGreaterThanOrEqual(2);
  });

  it('15. detects CURRENCY_MISMATCH and SETTLEMENT_DISCREPANCY discrepancies cleanly', async () => {
    const batch = await apiClient.runReconciliationBatch(adminSession, {
      providerName: 'RAZORPAY',
      runMode: 'REPORT_IMPORT',
      reportRows: [
        {
          providerPaymentId: primaryGatewayPaymentId,
          providerOrderId: primaryProviderOrderId,
          paymentReference: primaryPaymentRef,
          capturedAmountPaise: 4000000,
          providerFeePaise: 8000,
          providerTaxPaise: 1440,
          netSettlementPaise: 3900000, // wrong net settlement math
          currencyCode: 'USD',
        },
      ],
    });

    expect(
      batch.exceptions.some(
        (e) =>
          e.exceptionType === 'CURRENCY_MISMATCH' ||
          e.exceptionType === 'SETTLEMENT_DISCREPANCY'
      )
    ).toBe(true);
  });

  it('16. enforces manual review workflow (UNDER_REVIEW -> ESCALATED -> RESOLVED) with mandatory review notes', async () => {
    await expect(
      apiClient.reviewReconciliationException(adminSession, primaryExceptionId, {
        action: 'RESOLVE',
        reviewNotes: 'ok',
      })
    ).rejects.toThrow();

    const underReview = await apiClient.reviewReconciliationException(
      adminSession,
      primaryExceptionId,
      {
        action: 'UNDER_REVIEW',
        reviewNotes: 'Inspecting Razorpay settlement sheet line item',
      }
    );
    expect(underReview.reviewStatus).toBe('UNDER_REVIEW');

    const escalated = await apiClient.reviewReconciliationException(
      adminSession,
      primaryExceptionId,
      {
        action: 'ESCALATE',
        reviewNotes: 'Escalated to senior finance officer for provider ticket',
      }
    );
    expect(escalated.reviewStatus).toBe('ESCALATED');

    const resolved = await apiClient.reviewReconciliationException(
      adminSession,
      primaryExceptionId,
      {
        action: 'RESOLVE',
        reviewNotes: 'Confirmed credit note from gateway, manual adjustment recorded',
      }
    );
    expect(resolved.reviewStatus).toBe('RESOLVED');
    expect(resolved.resolvedAt).toBeTruthy();
  });

  // ============================================================================
  // SECTION C: AUTOMATED REFUNDS & REVERSALS (SCENARIOS 17-22)
  // ============================================================================
  it('17-20. initiates provider partial refund (REFUND_INITIATED), blocks over-refund, and finalizes via signed refund.processed webhook while preserving original payment', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 300,
      unitPriceInr: 40, // ₹12,000 = 1,200,000 paise
      advanceToDelivered: true,
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });
    const gwPayId = `pay_rfd_base_${Date.now()}`;
    await postPaymentWebhook({
      id: `evt_rfd_base_${Date.now()}`,
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: gwPayId,
            order_id: pmt.providerOrderId,
            amount: 1200000,
            currency: 'INR',
            status: 'captured',
            notes: { payment_reference: pmt.paymentReference },
          },
        },
      },
    });

    // Scenario 18: Over-refund blocked
    await expect(
      apiClient.createRefundRequest(buyer1Session, order.id, {
        paymentTransactionId: pmt.id,
        refundType: 'PARTIAL',
        requestedAmountPaise: 1500000,
        reason: 'Invalid excessive refund',
      })
    ).rejects.toThrow();

    // Scenario 17 & 20: Partial refund ₹3,000 (300,000 paise)
    const rfdReq = await apiClient.createRefundRequest(buyer1Session, order.id, {
      paymentTransactionId: pmt.id,
      refundType: 'PARTIAL',
      requestedAmountPaise: 300000,
      reason: 'Short weight on 75kg bags',
    });
    primaryRefundId = rfdReq.id;

    await apiClient.approveRefundRequest(adminSession, rfdReq.id, {
      decisionNotes: 'Approved partial weight refund',
    });

    const initiated = await apiClient.initiateProviderRefund(adminSession, rfdReq.id, {
      notes: 'Dispatching to Razorpay refund API',
    });
    expect(initiated.refundStatus).toBe('REFUND_INITIATED');
    expect(initiated.providerRefundId).toBeTruthy();

    // Scenario 19: Signed refund.processed webhook finalizes refund & adjusts unsettled farmer payable
    const whRes = await postPaymentWebhook(
      {
        id: 'evt_rfd_processed_01',
        event: 'refund.processed',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          refund: {
            entity: {
              id: initiated.providerRefundId,
              payment_id: gwPayId,
              amount: 300000,
              currency: 'INR',
              status: 'processed',
              acquirer_data: { rrn: 'RFDUTR000123' },
              notes: { refund_reference: initiated.refundReference },
            },
          },
        },
      },
      { eventIdHeader: 'evt_rfd_processed_01' }
    );
    expect(whRes.status).toBe(200);
    expect(whRes.body.processingStatus).toBe('PROCESSED');

    const finalRefund = await apiClient.getRefundDetail(buyer1Session, rfdReq.id);
    expect(['PARTIALLY_REFUNDED', 'REFUNDED']).toContain(finalRefund.refundStatus);
    expect(finalRefund.transactions.length).toBeGreaterThanOrEqual(1);

    // Original payment preserved & marked PARTIALLY_REFUNDED
    const origPayment = await apiClient.getPaymentDetail(buyer1Session, pmt.id);
    expect(origPayment.id).toBe(pmt.id);
    expect(origPayment.grossAmountPaise).toBe(1200000);
    expect(origPayment.transactionStatus).toBe('PARTIALLY_REFUNDED');

    // Farmer payable adjusted
    const payables = await apiClient.listFarmerPayables(farmerASession, { asAdmin: false });
    const adjPayable = payables.items.find((p) => p.orderId === order.id);
    expect(adjPayable!.refundAdjustedPaise).toBe(300000);

    // Scenario 22: Duplicate refund.processed webhook idempotent
    const dupWh = await postPaymentWebhook(
      {
        id: 'evt_rfd_processed_01',
        event: 'refund.processed',
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          refund: {
            entity: {
              id: initiated.providerRefundId,
              amount: 300000,
              currency: 'INR',
              status: 'processed',
              notes: { refund_reference: initiated.refundReference },
            },
          },
        },
      },
      { eventIdHeader: 'evt_rfd_processed_01' }
    );
    expect(dupWh.status).toBe(200);
    expect(dupWh.body.duplicateIgnored).toBe(true);
    const payablesAfterDup = await apiClient.listFarmerPayables(farmerASession, { asAdmin: false });
    expect(payablesAfterDup.items.find((p) => p.orderId === order.id)!.refundAdjustedPaise).toBe(
      300000
    );
  });

  it('21. handles refund.failed webhook and controlled retry succeeding on subsequent refund.processed webhook', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 100,
      unitPriceInr: 40, // 400,000 paise
      advanceToDelivered: true,
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });
    await postPaymentWebhook({
      id: `evt_rfd_retry_pay_${Date.now()}`,
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: `pay_rfd_retry_${Date.now()}`,
            order_id: pmt.providerOrderId,
            amount: 400000,
            currency: 'INR',
            status: 'captured',
            notes: { payment_reference: pmt.paymentReference },
          },
        },
      },
    });

    const rfd = await apiClient.createRefundRequest(buyer1Session, order.id, {
      paymentTransactionId: pmt.id,
      refundType: 'FULL',
      reason: 'Order quality mismatch full refund',
    });
    await apiClient.approveRefundRequest(adminSession, rfd.id, {
      decisionNotes: 'Approved full refund',
    });
    const init1 = await apiClient.initiateProviderRefund(adminSession, rfd.id, {});

    // Fail via signed webhook
    const failWh = await postPaymentWebhook({
      id: `evt_rfd_fail_${Date.now()}`,
      event: 'refund.failed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        refund: {
          entity: {
            id: init1.providerRefundId,
            amount: 400000,
            currency: 'INR',
            status: 'failed',
            error_description: 'Beneficiary bank timeout',
            notes: { refund_reference: rfd.refundReference },
          },
        },
      },
    });
    expect(failWh.status).toBe(200);
    const failedState = await apiClient.getRefundDetail(adminSession, rfd.id);
    expect(failedState.refundStatus).toBe('REFUND_FAILED');

    // Controlled retry via initiateProviderRefund
    const retried = await apiClient.initiateProviderRefund(adminSession, rfd.id, {
      notes: 'Controlled retry after bank recovery',
    });
    expect(retried.refundStatus).toBe('REFUND_INITIATED');

    const okWh = await postPaymentWebhook({
      id: `evt_rfd_retry_ok_${Date.now()}`,
      event: 'refund.processed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        refund: {
          entity: {
            id: retried.providerRefundId,
            amount: 400000,
            currency: 'INR',
            status: 'processed',
            notes: { refund_reference: rfd.refundReference },
          },
        },
      },
    });
    expect(okWh.status).toBe(200);
    const done = await apiClient.getRefundDetail(adminSession, rfd.id);
    expect(done.refundStatus).toBe('REFUNDED');
  });

  // ============================================================================
  // SECTION D: PAYOUT VERIFICATION, BANK SETTLEMENTS & KEY ROTATION (SCENARIOS 23-31)
  // ============================================================================
  it('23-26. enforces farmer consent for payout verification, verifies bank account via penny-drop webhook, and marks failed validation cleanly', async () => {
    const bankAcc = await apiClient.upsertFarmerPayoutAccount(farmerASession, {
      payoutMethod: 'BANK_ACCOUNT',
      accountHolderName: 'Ramesh Patil',
      bankName: 'State Bank of India',
      ifscCode: 'SBIN0001234',
      accountNumber: '39012345678901',
      setAsDefault: true,
    });
    verifiedPayoutAccountId = bankAcc.id;
    expect(bankAcc.maskedAccountNumber).toMatch(/^[X*]+8901$/);
    expect(JSON.stringify(bankAcc)).not.toContain('39012345678901');

    // Scenario 23: Consent mandatory
    await expect(
      apiClient.requestPayoutAccountVerification(farmerASession, bankAcc.id, {
        consentGranted: false,
      })
    ).rejects.toThrow();

    // Scenario 24: Consent-gated penny-drop verification starts in VERIFICATION_IN_PROGRESS
    const initVal = await apiClient.requestPayoutAccountVerification(farmerASession, bankAcc.id, {
      consentGranted: true,
    });
    expect(initVal.account.verificationStatus).toBe('VERIFICATION_IN_PROGRESS');
    expect(initVal.verificationEvent.providerValidationId).toBeTruthy();

    // Scenario 25: Signed fund_account.validation.completed verifies account
    const valOk = await postPayoutWebhook({
      id: `evt_fav_ok_${Date.now()}`,
      event: 'fund_account.validation.completed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        'fund_account.validation': {
          entity: {
            id: initVal.verificationEvent.providerValidationId,
            fund_account_id: initVal.account.providerFundAccountId,
            status: 'completed',
            results: {
              account_status: 'active',
              registered_name: 'RAMESH SHANKAR PATIL',
            },
          },
        },
      },
    });
    expect(valOk.status).toBe(200);
    expect(valOk.body.processingStatus).toBe('PROCESSED');

    const accList = await apiClient.listFarmerPayoutAccounts(farmerASession, false);
    const verifiedAcc = accList.items.find((a) => a.id === bankAcc.id)!;
    expect(verifiedAcc.verificationStatus).toBe('VERIFIED');
    expect(verifiedAcc.verifiedBeneficiaryName).toBe('RAMESH SHANKAR PATIL');

    // Scenario 26: Failed validation webhook marks second account FAILED
    const badAcc = await apiClient.upsertFarmerPayoutAccount(farmerASession, {
      payoutMethod: 'UPI',
      accountHolderName: 'Ramesh Old UPI',
      upiId: 'invalid.closed@okicici',
      setAsDefault: false,
    });
    failedValidationPayoutAccountId = badAcc.id;
    const initBad = await apiClient.requestPayoutAccountVerification(farmerASession, badAcc.id, {
      consentGranted: true,
    });
    const valFail = await postPayoutWebhook({
      id: `evt_fav_fail_${Date.now()}`,
      event: 'fund_account.validation.failed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        'fund_account.validation': {
          entity: {
            id: initBad.verificationEvent.providerValidationId,
            fund_account_id: initBad.account.providerFundAccountId,
            status: 'failed',
            status_details: { description: 'VPA does not exist' },
          },
        },
      },
    });
    expect(valFail.status).toBe(200);
    const accList2 = await apiClient.listFarmerPayoutAccounts(farmerASession, false);
    const failedAcc = accList2.items.find((a) => a.id === badAcc.id)!;
    expect(failedAcc.verificationStatus).toBe('FAILED');
    expect(failedAcc.verificationFailureReason).toContain('VPA');
  });

  it('27. blocks settlement batch & payout execution against an unverified or failed payout account', async () => {
    const unverified = await apiClient.upsertFarmerPayoutAccount(farmerBSession, {
      payoutMethod: 'BANK_ACCOUNT',
      accountHolderName: 'Suresh Deshmukh',
      bankName: 'HDFC Bank',
      ifscCode: 'HDFC0000123',
      accountNumber: '50100123456789',
      setAsDefault: true,
    });
    unverifiedPayoutAccountId = unverified.id;
    expect(['UNVERIFIED', 'PENDING_VERIFICATION', 'VERIFICATION_PENDING']).toContain(
      unverified.verificationStatus
    );

    // Attempt to create settlement batch for Farmer A targeting the FAILED UPI account
    const payables = await apiClient.listFarmerPayables(adminSession, { asAdmin: true });
    const primaryPayable = payables.items.find((p) => p.orderId === primaryOrderId)!;

    await expect(
      apiClient.createSettlementBatch(adminSession, {
        farmerTenantId: farmerASession.tenantId,
        payoutAccountId: failedValidationPayoutAccountId,
        payableAllocations: [{ payableId: primaryPayable.id }],
      })
    ).rejects.toThrow();
  });

  it('28-29. executes approved settlement batch via IMPS (PAYOUT_INITIATED), then settles via signed payout.processed webhook recording UTR & separate bank charges', async () => {
    const payables = await apiClient.listFarmerPayables(adminSession, { asAdmin: true });
    const primaryPayable = payables.items.find((p) => p.orderId === primaryOrderId)!;

    const batch = await apiClient.createSettlementBatch(adminSession, {
      farmerTenantId: farmerASession.tenantId,
      payoutAccountId: verifiedPayoutAccountId,
      payableAllocations: [{ payableId: primaryPayable.id }],
      notes: 'GC-12 primary IMPS settlement',
    });
    primarySettlementId = batch.id;
    primarySettlementRef = batch.batchReference;

    await apiClient.approveSettlementBatch(adminSession, batch.id, {
      notes: 'Approved for RazorpayX IMPS payout',
    });

    const exec = await apiClient.executeSettlementPayout(adminSession, batch.id, {
      payoutRail: 'IMPS',
      idempotencyKey: `idem_primary_imps_${batch.id}`,
    });
    expect(exec.idempotentReplay).toBe(false);
    expect(exec.settlement.settlementStatus).toBe('PAYOUT_INITIATED');
    expect(exec.attempt.payoutRail).toBe('IMPS');
    expect(exec.attempt.providerPayoutId).toBeTruthy();
    primaryProviderPayoutId = exec.attempt.providerPayoutId!;

    // Idempotent replay with same key returns same attempt without double execution
    const replay = await apiClient.executeSettlementPayout(adminSession, batch.id, {
      payoutRail: 'IMPS',
      idempotencyKey: `idem_primary_imps_${batch.id}`,
    });
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.attempt.id).toBe(exec.attempt.id);

    // Scenario 29: Signed payout.processed webhook records UTR & separate bank charges
    const wh = await postPayoutWebhook({
      id: `evt_payout_ok_${Date.now()}`,
      event: 'payout.processed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payout: {
          entity: {
            id: primaryProviderPayoutId,
            reference_id: primarySettlementRef,
            amount: batch.totalNetPayoutPaise,
            currency: 'INR',
            mode: 'IMPS',
            utr: 'IMPSUTR202604120099',
            fees: 500,
            tax: 90,
            status: 'processed',
          },
        },
      },
    });
    expect(wh.status).toBe(200);
    expect(wh.body.processingStatus).toBe('PROCESSED');

    const settled = await apiClient.getSettlementDetail(farmerASession, batch.id);
    expect(['PAYOUT_SUCCESS', 'SETTLEMENT_COMPLETED']).toContain(settled.settlementStatus);
    expect(settled.bankUtrReference).toBe('IMPSUTR202604120099');
    expect(settled.bankChargesPaise).toBe(590);
    // Marketplace commission stays completely separate from payout bank charge
    expect(settled.totalCommissionPaise).toBe(primaryPayable.commissionDeductedPaise);
  });

  it('30. handles payout.failed / payout.reversed webhook and controlled retry via NEFT succeeding via webhook', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 150,
      unitPriceInr: 40, // 600,000 paise
      advanceToDelivered: true,
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });
    await postPaymentWebhook({
      id: `evt_pay_for_retry_stl_${Date.now()}`,
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: `pay_for_retry_stl_${Date.now()}`,
            order_id: pmt.providerOrderId,
            amount: 600000,
            currency: 'INR',
            status: 'captured',
            notes: { payment_reference: pmt.paymentReference },
          },
        },
      },
    });

    const payables = await apiClient.listFarmerPayables(adminSession, { asAdmin: true });
    const payRow = payables.items.find((p) => p.orderId === order.id)!;
    const batch = await apiClient.createSettlementBatch(adminSession, {
      farmerTenantId: farmerASession.tenantId,
      payoutAccountId: verifiedPayoutAccountId,
      payableAllocations: [{ payableId: payRow.id }],
    });
    await apiClient.approveSettlementBatch(adminSession, batch.id, {});
    const attempt1 = await apiClient.executeSettlementPayout(adminSession, batch.id, {
      payoutRail: 'IMPS',
    });

    // Fail via payout.reversed webhook
    const revWh = await postPayoutWebhook({
      id: `evt_payout_rev_${Date.now()}`,
      event: 'payout.reversed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payout: {
          entity: {
            id: attempt1.attempt.providerPayoutId,
            reference_id: batch.batchReference,
            status: 'reversed',
            failure_reason: 'Beneficiary bank IMPS gateway temporarily unavailable',
          },
        },
      },
    });
    expect(revWh.status).toBe(200);
    const reversedBatch = await apiClient.getSettlementDetail(adminSession, batch.id);
    expect(reversedBatch.settlementStatus).toBe('PAYOUT_REVERSED');

    // Controlled retry over NEFT
    const attempt2 = await apiClient.executeSettlementPayout(adminSession, batch.id, {
      payoutRail: 'NEFT',
    });
    expect(attempt2.attempt.attemptNumber).toBe(2);
    expect(attempt2.settlement.settlementStatus).toBe('PAYOUT_INITIATED');

    const okWh = await postPayoutWebhook({
      id: `evt_payout_retry_ok_${Date.now()}`,
      event: 'payout.processed',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payout: {
          entity: {
            id: attempt2.attempt.providerPayoutId,
            reference_id: batch.batchReference,
            amount: batch.totalNetPayoutPaise,
            currency: 'INR',
            mode: 'NEFT',
            utr: 'NEFTUTR202604120088',
            fees: 200,
            tax: 36,
            status: 'processed',
          },
        },
      },
    });
    expect(okWh.status).toBe(200);
    const finalStl = await apiClient.getSettlementDetail(farmerASession, batch.id);
    expect(['PAYOUT_SUCCESS', 'SETTLEMENT_COMPLETED']).toContain(finalStl.settlementStatus);
    expect(finalStl.bankUtrReference).toBe('NEFTUTR202604120088');
  });

  it('31. rotates AES-256-GCM payout encryption keys seamlessly using FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS', async () => {
    process.env.FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS = `v2-primary=${INITIAL_ENC_KEY}`;
    process.env.FINANCE_PAYOUT_ENCRYPTION_KEY = ROTATED_ENC_KEY;
    process.env.FINANCE_PAYOUT_ENCRYPTION_KEY_ID = 'v2-rotated';

    const rotated = await apiClient.rotatePayoutAccountEncryptionKey(
      adminSession,
      verifiedPayoutAccountId
    );
    expect(rotated.newKeyId).toBe('v2-rotated');
    expect(rotated.account.encryptionKeyId).toBe('v2-rotated');
    expect(rotated.account.maskedAccountNumber).toMatch(/^[X*]+8901$/);
  });

  // ============================================================================
  // SECTION E: SECURITY, RBAC, RLS, FAIL-CLOSED, CONCURRENCY & UX (SCENARIOS 32-38)
  // ============================================================================
  it('32. enforces cross-tenant RLS isolation on receipts, settlement statements, and payout verification events', async () => {
    // Buyer 2 cannot read Buyer 1's payment receipt
    const r1 = await request(app.getHttpServer())
      .get(`/api/v1/payments/${primaryPaymentId}/receipt`)
      .set(authHeaders(buyer2Session));
    expect([403, 404]).toContain(r1.status);

    // Farmer B cannot read Farmer A's settlement statement or payout verification events
    const r2 = await request(app.getHttpServer())
      .get(`/api/v1/farmer/settlements/${primarySettlementId}/statement`)
      .set(authHeaders(farmerBSession));
    expect([403, 404]).toContain(r2.status);

    const r3 = await request(app.getHttpServer())
      .get(`/api/v1/farmer/payout-accounts/${verifiedPayoutAccountId}/verification-events`)
      .set(authHeaders(farmerBSession));
    expect(r3.status).toBe(200);
    expect(r3.body.items).toHaveLength(0); // RLS hides other tenant's rows
  });

  it('33. blocks non-admin users (Farmer / Buyer) with 403 on all admin gateway, reconciliation, refund & payout routes', async () => {
    const adminEndpoints = [
      { method: 'get', path: '/api/v1/admin/finance/activation-gates' },
      { method: 'post', path: '/api/v1/admin/finance/reconciliation/run' },
      { method: 'get', path: '/api/v1/admin/finance/reconciliation/reports' },
      { method: 'get', path: '/api/v1/admin/finance/reconciliation/exceptions' },
      { method: 'get', path: '/api/v1/admin/finance/webhooks' },
      { method: 'get', path: '/api/v1/admin/finance/payout-attempts' },
      { method: 'post', path: `/api/v1/admin/settlements/${primarySettlementId}/execute-payout` },
      { method: 'post', path: `/api/v1/admin/payout-accounts/${verifiedPayoutAccountId}/rotate-key` },
      { method: 'post', path: `/api/v1/refunds/${primaryRefundId}/initiate-provider` },
    ] as const;

    for (const ep of adminEndpoints) {
      const req =
        ep.method === 'get'
          ? request(app.getHttpServer()).get(ep.path).set(authHeaders(buyer1Session))
          : request(app.getHttpServer()).post(ep.path).set(authHeaders(farmerASession)).send({});
      const res = await req;
      expect(res.status).toBe(403);
    }
  });

  it('34. guarantees zero secret or raw bank account leakage across receipts, statements, webhook logs, and dashboards', async () => {
    const [receipt, statement, webhooks, adminDash, farmerDash, buyerDash] = await Promise.all([
      apiClient.getPaymentReceipt(buyer1Session, primaryPaymentId),
      apiClient.getFarmerSettlementStatement(farmerASession, primarySettlementId),
      apiClient.listAdminWebhookEvents(adminSession),
      apiClient.getAdminFinanceDashboard(adminSession),
      apiClient.getFarmerFinanceDashboard(farmerASession),
      apiClient.getBuyerFinanceDashboard(buyer1Session),
    ]);

    const combined = JSON.stringify({
      receipt,
      statement,
      webhooks,
      adminDash,
      farmerDash,
      buyerDash,
    });
    for (const forbidden of [
      '39012345678901',
      '50100123456789',
      PAYMENT_WEBHOOK_SECRET,
      PAYOUT_WEBHOOK_SECRET,
      INITIAL_ENC_KEY,
      ROTATED_ENC_KEY,
    ]) {
      expect(combined).not.toContain(forbidden);
    }
  });

  it('35. fails closed when PAYMENT_LIVE_MODE_ENABLED or PAYOUT_LIVE_MODE_ENABLED is true without valid separate credentials or when reusing backup encryption key', () => {
    expect(() =>
      validateFinancialLiveModeConfiguration({
        PAYMENT_LIVE_MODE_ENABLED: 'true',
        PAYOUT_LIVE_MODE_ENABLED: 'false',
      })
    ).toThrow(/PAYMENT_LIVE_MODE_ENABLED/);

    expect(() =>
      validateFinancialLiveModeConfiguration({
        PAYMENT_LIVE_MODE_ENABLED: 'false',
        PAYOUT_LIVE_MODE_ENABLED: 'true',
      })
    ).toThrow(/PAYOUT_LIVE_MODE_ENABLED/);

    // Reusing payment credentials for payout fails closed
    expect(() =>
      validateFinancialLiveModeConfiguration({
        PAYMENT_LIVE_MODE_ENABLED: 'true',
        PAYOUT_LIVE_MODE_ENABLED: 'true',
        PAYMENT_GATEWAY_KEY_ID: 'rzp_live_same12345',
        PAYMENT_GATEWAY_KEY_SECRET: 'secret_live_same_0011223344',
        PAYMENT_WEBHOOK_SECRET: 'whsec_same_001122334455',
        PAYOUT_PROVIDER_KEY_ID: 'rzp_live_same12345',
        PAYOUT_PROVIDER_KEY_SECRET: 'secret_live_same_0011223344',
        PAYOUT_PROVIDER_ACCOUNT_NUMBER: '2323230012345678',
        PAYOUT_WEBHOOK_SECRET: 'whsec_same_001122334455',
      })
    ).toThrow();

    // Reusing backup encryption key for payout account encryption fails closed
    expect(() =>
      validateFinancialLiveModeConfiguration({
        PAYMENT_LIVE_MODE_ENABLED: 'false',
        PAYOUT_LIVE_MODE_ENABLED: 'false',
        FINANCE_PAYOUT_ENCRYPTION_KEY: 'shared_weak_reused_key_1234567890',
        BACKUP_ENCRYPTION_KEY: 'shared_weak_reused_key_1234567890',
      })
    ).toThrow(/BACKUP_ENCRYPTION_KEY/);

    const status = getFinancialActivationGateStatus({
      PAYMENT_LIVE_MODE_ENABLED: 'false',
      PAYOUT_LIVE_MODE_ENABLED: 'false',
    });
    expect(status.paymentLiveModeEnabled).toBe(false);
    expect(status.payoutLiveModeEnabled).toBe(false);
    expect(getPaymentWebhookSecret(process.env)).not.toBe(getPayoutWebhookSecret(process.env));
  });

  it('36. strictly isolates payment vs payout webhook secrets (cross-signing rejected with 401)', async () => {
    // Signing payment webhook with PAYOUT_WEBHOOK_SECRET -> 401
    const r1 = await postPaymentWebhook(
      {
        id: `evt_cross_sig_pay_${Date.now()}`,
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000),
        payload: { payment: { entity: { id: 'pay_x', order_id: primaryProviderOrderId } } },
      },
      { secret: PAYOUT_WEBHOOK_SECRET }
    );
    expect(r1.status).toBe(401);

    // Signing payout webhook with PAYMENT_WEBHOOK_SECRET -> 401
    const r2 = await postPayoutWebhook(
      {
        id: `evt_cross_sig_out_${Date.now()}`,
        event: 'payout.processed',
        created_at: Math.floor(Date.now() / 1000),
        payload: { payout: { entity: { id: primaryProviderPayoutId } } },
      },
      { secret: PAYMENT_WEBHOOK_SECRET }
    );
    expect(r2.status).toBe(401);
  });

  it('37. remains safe under concurrent Promise.all payment webhooks (zero double credit) and concurrent payout executions (zero duplicate payouts)', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 120,
      unitPriceInr: 40, // 480,000 paise
      advanceToDelivered: true,
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI_INTENT',
      paymentStage: 'FULL',
      paymentProvider: 'RAZORPAY',
    });

    const sharedEventId = `evt_conc_pay_${Date.now()}`;
    const payload = {
      id: sharedEventId,
      event: 'payment.captured',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        payment: {
          entity: {
            id: `pay_conc_${Date.now()}`,
            order_id: pmt.providerOrderId,
            amount: 480000,
            currency: 'INR',
            status: 'captured',
            acquirer_data: { utr: 'UTRCONC001' },
            notes: { payment_reference: pmt.paymentReference },
          },
        },
      },
    };

    const webhookBurst = await Promise.all([
      postPaymentWebhook(payload, { eventIdHeader: sharedEventId }),
      postPaymentWebhook(payload, { eventIdHeader: sharedEventId }),
      postPaymentWebhook(payload, { eventIdHeader: sharedEventId }),
    ]);
    expect(webhookBurst.every((r) => r.status === 200)).toBe(true);
    const processedCount = webhookBurst.filter(
      (r) => r.body.processingStatus === 'PROCESSED'
    ).length;
    expect(processedCount).toBe(1);

    const payables = await apiClient.listFarmerPayables(adminSession, { asAdmin: true });
    const concPayable = payables.items.find((p) => p.orderId === order.id)!;
    expect(concPayable.confirmedPaidPaise).toBe(480000);

    // Concurrent payout executions on same approved batch
    const batch = await apiClient.createSettlementBatch(adminSession, {
      farmerTenantId: farmerASession.tenantId,
      payoutAccountId: verifiedPayoutAccountId,
      payableAllocations: [{ payableId: concPayable.id }],
    });
    await apiClient.approveSettlementBatch(adminSession, batch.id, {});

    const sharedPayoutKey = `idem_conc_payout_${batch.id}`;
    const payoutBurst = await Promise.allSettled([
      apiClient.executeSettlementPayout(adminSession, batch.id, {
        payoutRail: 'IMPS',
        idempotencyKey: sharedPayoutKey,
      }),
      apiClient.executeSettlementPayout(adminSession, batch.id, {
        payoutRail: 'IMPS',
        idempotencyKey: sharedPayoutKey,
      }),
      apiClient.executeSettlementPayout(adminSession, batch.id, {
        payoutRail: 'IMPS',
        idempotencyKey: sharedPayoutKey,
      }),
    ]);

    const fulfilled = payoutBurst.filter((r) => r.status === 'fulfilled');
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    const attempts = await apiClient.listAdminPayoutAttempts(adminSession);
    const batchAttempts = attempts.items.filter((a) => a.settlementBatchId === batch.id);
    expect(batchAttempts.length).toBe(1);
  });

  it('38. persists receipts, settlement statements, and webhook history across backend restart and renders trilingual (en, hi, mr) finance hub cleanly', async () => {
    await app.close();
    const rebooted = await bootApp({
      FINANCE_PAYOUT_ENCRYPTION_KEY: ROTATED_ENC_KEY,
      FINANCE_PAYOUT_ENCRYPTION_KEY_ID: 'v2-rotated',
      FINANCE_PAYOUT_ENCRYPTION_PREVIOUS_KEYS: `v2-primary=${INITIAL_ENC_KEY}`,
    });
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    const receipt = await apiClient.getPaymentReceipt(buyer1Session, primaryPaymentId);
    expect(receipt.receiptNumber).toBe(`RCPT-${primaryPaymentRef}`);
    expect(receipt.grossAmountPaise).toBe(4000000);
    expect(receipt.gatewayReference).toBe(primaryGatewayPaymentId);

    const statement = await apiClient.getFarmerSettlementStatement(
      farmerASession,
      primarySettlementId
    );
    expect(statement.statementNumber).toBe(`STMT-${primarySettlementRef}`);
    expect(statement.bankUtrReference).toBe('IMPSUTR202604120099');
    expect(statement.bankChargesPaise).toBe(590);
    expect(statement.maskedPayoutDestination).toContain('8901');
    expect(statement.maskedPayoutDestination).not.toContain('39012345678901');

    // Trilingual SSR rendering check (en, hi, mr)
    for (const locale of ['en', 'hi', 'mr'] as const) {
      const buyerHtml = renderToStaticMarkup(
        React.createElement(FinancialManagementHub, {
          role: 'BUYER',
          session: buyer1Session,
          apiClient,
          locale,
          t: FARMER_TRANSLATIONS[locale],
          buyerProfileId: buyer1ProfileId,
        })
      );
      expect(buyerHtml).toContain('financial-management-hub-buyer');

      const farmerHtml = renderToStaticMarkup(
        React.createElement(FinancialManagementHub, {
          role: 'FARMER',
          session: farmerASession,
          apiClient,
          locale,
          t: FARMER_TRANSLATIONS[locale],
        })
      );
      expect(farmerHtml).toContain('financial-management-hub-farmer');
    }

    // Confirm unverifiedPayoutAccountId is still present & non-verified after restart
    const bAccs = await apiClient.listFarmerPayoutAccounts(farmerBSession, false);
    expect(bAccs.items.some((a) => a.id === unverifiedPayoutAccountId)).toBe(true);
  }, 30000);
});
