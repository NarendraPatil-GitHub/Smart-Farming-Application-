import 'reflect-metadata';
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
  DatabaseFoundationService,
  SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER,
} from '../../src/backend/foundation/database/database-foundation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { FinancialManagementService } from '../../src/backend/core-domain/services/financial-management.service';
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

describe('GC-10 — KrishiSetu Payment Management, Marketplace Commission & Farmer Settlement Foundation', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  // Personas
  const ADMIN_PHONE = '+919820001099';
  let adminSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let buyer1Session: ActiveFarmerSession;
  let buyer1ProfileId: string;
  let buyer2Session: ActiveFarmerSession;
  let buyer2ProfileId: string;

  // Listings created for Farmer A
  let onionListingId: string;
  let turmericListingId: string;

  // Track persisted IDs across restart test
  let persistedPaymentId: string;
  let persistedSettlementId: string;
  let persistedRefundId: string;
  let persistedCommissionEntryId: string;

  let prevModerationEnv: string | undefined;
  let prevAdminPhonesEnv: string | undefined;
  let prevFinanceAdminPhonesEnv: string | undefined;
  let prevCashEnv: string | undefined;
  let prevMinAdvanceEnv: string | undefined;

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
      ...extraEnv,
    });
    await instance.init();
    const server = await instance.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;
    return { instance, url, client: new KrishiSetuApiClient(url) };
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

  async function createConfirmedOrderForListing(params: {
    buyerSession: ActiveFarmerSession;
    buyerProfileId: string;
    listingId: string;
    quantity: number;
    unitPriceInr: number;
    advanceToDelivered?: boolean;
  }) {
    const rfq = await apiClient.createRfq(params.buyerSession, {
      buyerProfileId: params.buyerProfileId,
      listingId: params.listingId,
      requiredQuantity: params.quantity,
      unit: 'KG',
      targetPriceInr: params.unitPriceInr,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      deliveryLocationLabel: 'APMC Vashi',
      buyerMessage: 'GC-10 order fixture',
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
      farmerRemarks: 'Confirmed price',
    });
    const createdOrder = await apiClient.acceptQuotationAndCreateOrder(
      params.buyerSession,
      qtn.id,
      {}
    );
    const confirmed = await apiClient.confirmOrder(
      farmerASession,
      createdOrder.id,
      { notes: 'Confirmed for dispatch' }
    );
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
    prevModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    prevAdminPhonesEnv = process.env.MARKETPLACE_MODERATOR_PHONES;
    prevFinanceAdminPhonesEnv = process.env.MARKETPLACE_FINANCE_ADMIN_PHONES;
    prevCashEnv = process.env.MARKETPLACE_CASH_PAYMENT_ENABLED;
    prevMinAdvanceEnv = process.env.MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT;

    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    process.env.MARKETPLACE_FINANCE_ADMIN_PHONES = ADMIN_PHONE;
    process.env.MARKETPLACE_CASH_PAYMENT_ENABLED = 'false';
    process.env.MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT = '20';

    tempPersistDir = mkdtempSync(join(tmpdir(), 'ks-gc10-persist-'));
    pgliteDataDir = join(tempPersistDir, 'pglite-data');
    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    // Sign in personas
    adminSession = await signInFarmerWithOtp(ADMIN_PHONE, 'Platform Finance Admin');
    farmerASession = await signInFarmerWithOtp('+919820001001', 'Ramesh Patil');
    farmerBSession = await signInFarmerWithOtp('+919820001002', 'Suresh Deshmukh');

    const b1 = await registerBuyerWithOtp({
      phoneE164: '+919820001011',
      fullName: 'Vikram Mehta',
      businessName: 'Mehta Agro Exports',
      districtName: 'Mumbai',
    });
    buyer1Session = b1.session;
    buyer1ProfileId = b1.profileId;

    const b2 = await registerBuyerWithOtp({
      phoneE164: '+919820001012',
      fullName: 'Anjali Kulkarni',
      businessName: 'Sahyadri Fresh Retail',
      districtName: 'Pune',
    });
    buyer2Session = b2.session;
    buyer2ProfileId = b2.profileId;

    // Seed Farm -> Parcel -> Plot -> Crop Cycle -> Harvest -> 2 Produce Lots -> 2 Listings for Farmer A
    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Patil Organic Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.5,
    });
    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farm.farmId,
      parcelName: 'Gat 44 North',
      surveyOrGatNumber: '44/1',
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
      plotName: 'Plot A1',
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
    const plot2 = await apiClient.createPlot(farmerASession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot A2',
      declaredAreaHectares: 0.37,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.2285, 20.1431],
            [74.2289, 20.1431],
            [74.2289, 20.1439],
            [74.2285, 20.1439],
            [74.2285, 20.1431],
          ],
        ],
      },
    });

    // Crop 1: Organic Red Onion (10,000 kg)
    const onionCycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Organic Red Onion',
      varietyOrSeedName: 'N-53',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-01-10',
      expectedHarvestDate: '2026-04-20',
    });
    const onionHarvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: onionCycle.cropCycleId,
      harvestDate: '2026-04-20',
      quantity: 10000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Organic Red Onion main harvest',
    });
    const onionLot = await apiClient.createProduceLot(farmerASession, {
      harvestId: onionHarvest.harvestId,
      quantity: 10000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Onion Chawl 1',
    });
    const onionListing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: onionLot.lotId,
      displayTitle: 'Fresh Organic Red Onion N-53',
      availableQuantity: 10000,
      unit: 'KG',
      minimumOrderQuantity: 10,
      expectedPriceInr: 40,
      priceUnit: 'PER_KG',
      pricingMode: 'NEGOTIABLE',
      pickupLocationLabel: 'Niphad, Nashik',
      deliveryOption: 'FARM_GATE_PICKUP',
      availableFromDate: '2026-04-21',
      availableUntilDate: '2027-04-21',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    onionListingId = onionListing.id;

    // Crop 2: Organic Turmeric (5,000 kg) on Plot A2
    const turmericCycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot2.plotId,
      cropName: 'Organic Turmeric',
      varietyOrSeedName: 'Salem',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'KHARIF',
      sowingDate: '2026-01-15',
      expectedHarvestDate: '2026-05-01',
    });
    const turmericHarvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot2.plotId,
      cropCycleId: turmericCycle.cropCycleId,
      harvestDate: '2026-05-01',
      quantity: 5000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Salem organic turmeric fingers',
    });
    const turmericLot = await apiClient.createProduceLot(farmerASession, {
      harvestId: turmericHarvest.harvestId,
      quantity: 5000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Dry Spice Shed',
    });
    const turmericListing = await apiClient.createMarketplaceListing(
      farmerASession,
      {
        produceLotId: turmericLot.lotId,
        displayTitle: 'Salem Organic Turmeric Fingers',
        availableQuantity: 5000,
        unit: 'KG',
        minimumOrderQuantity: 10,
        expectedPriceInr: 120,
        priceUnit: 'PER_KG',
        pricingMode: 'FIXED',
        pickupLocationLabel: 'Niphad, Nashik',
        deliveryOption: 'FARM_GATE_PICKUP',
        availableFromDate: '2026-05-02',
        availableUntilDate: '2027-05-02',
        numericConfirmationChecked: true,
        submitForReview: true,
      }
    );
    turmericListingId = turmericListing.id;
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempPersistDir) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
    process.env.MARKETPLACE_MODERATION_REQUIRED = prevModerationEnv;
    process.env.MARKETPLACE_MODERATOR_PHONES = prevAdminPhonesEnv;
    process.env.MARKETPLACE_FINANCE_ADMIN_PHONES = prevFinanceAdminPhonesEnv;
    process.env.MARKETPLACE_CASH_PAYMENT_ENABLED = prevCashEnv;
    process.env.MARKETPLACE_ADVANCE_PAYMENT_MIN_PCT = prevMinAdvanceEnv;
  });

  // ==========================================================================
  // TEST 1: Health, Migration 0014 & Snapshot Table Coverage
  // ==========================================================================
  it('1. Applies migration 0014 cleanly and registers all 12 GC-10 tables in migration snapshot list', async () => {
    const health = await request(baseUrl)
      .get('/api/v1/health/persistence')
      .expect(200);
    expect(health.body.status).toBe('HEALTHY');
    expect(Number(health.body.migrationStatus.latestMigrationVersion)).toBeGreaterThanOrEqual(14);

    const gc10Tables = [
      'marketplace_commission_policies',
      'marketplace_farmer_payout_accounts',
      'marketplace_payment_transactions',
      'marketplace_payment_events',
      'marketplace_payment_reconciliation',
      'marketplace_commission_entries',
      'marketplace_farmer_payables',
      'marketplace_settlement_batches',
      'marketplace_settlement_items',
      'marketplace_settlement_events',
      'marketplace_refund_requests',
      'marketplace_refund_transactions',
    ];
    for (const tbl of gc10Tables) {
      expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain(tbl);
    }

    // Configure global default commission policy (2.50%, no automatic tax) as Finance Admin
    const defaultPolicy = await apiClient.createCommissionPolicy(adminSession, {
      policyCode: 'GLOBAL_DEFAULT_V1',
      policyName: 'KrishiSetu Standard Marketplace Commission (2.5%)',
      scopeType: 'GLOBAL_DEFAULT',
      calculationType: 'PERCENTAGE',
      rateBps: 250,
      fixedFeePaise: 0,
      taxPolicyEnabled: false,
      priorityOrder: 100,
    });
    expect(defaultPolicy.rateBps).toBe(250);
    expect(defaultPolicy.taxPolicyEnabled).toBe(false);
    expect(defaultPolicy.taxRateBps).toBe(0);

    const policies = await apiClient.listCommissionPolicies(adminSession);
    expect(policies.items.some((p) => p.policyCode === 'GLOBAL_DEFAULT_V1')).toBe(
      true
    );
  });

  // ==========================================================================
  // TEST 2: End-to-End Lifecycle + Idempotent Payment & Callback + Reconciliation + Payout + Settlement
  // ==========================================================================
  it('2. Executes full end-to-end payment, reconciliation, commission, payable eligibility, masked payout account, and settlement lifecycle', async () => {
    // 1) Create confirmed & delivered order: 250 kg @ Rs 40 = Rs 10,000 (1,000,000 paise)
    const order = await createConfirmedOrderForListing({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      listingId: onionListingId,
      quantity: 250,
      unitPriceInr: 40,
      advanceToDelivered: true,
    });
    expect(order.totalOrderValueInr).toBe(10000);

    // 2) Buyer initiates payment -> starts UNCONFIRMED (PAYMENT_INITIATED), NEVER auto-confirmed
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      clientPaymentId: 'cli-pay-e2e-001',
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    expect(pmt.transactionStatus).toBe('PAYMENT_INITIATED');
    expect(pmt.grossAmountPaise).toBe(1_000_000);
    expect(pmt.reconciliationStatus).toBe('UNRECONCILED');
    expect(pmt.events.length).toBeGreaterThanOrEqual(1);
    persistedPaymentId = pmt.id;

    // 3) Idempotent initiation replay returns exact same transaction
    const pmtReplay = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      clientPaymentId: 'cli-pay-e2e-001',
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    expect(pmtReplay.id).toBe(pmt.id);
    expect(pmtReplay.idempotentReplay).toBe(true);

    // 4) Confirm payment via idempotent callback
    const confirmedPmt = await apiClient.confirmPayment(buyer1Session, pmt.id, {
      gatewayReference: 'UPI-UTR-20261213-0001',
      callbackIdempotencyKey: 'cb-e2e-001',
      settledAmountPaise: 1_000_000,
    });
    expect(confirmedPmt.transactionStatus).toBe('PAYMENT_SUCCESS');
    expect(confirmedPmt.gatewayReference).toBe('UPI-UTR-20261213-0001');

    // Replay same callback -> idempotentReplay = true, no duplicate events
    const confirmedReplay = await apiClient.confirmPayment(buyer1Session, pmt.id, {
      gatewayReference: 'UPI-UTR-20261213-0001',
      callbackIdempotencyKey: 'cb-e2e-001',
      settledAmountPaise: 1_000_000,
    });
    expect(confirmedReplay.idempotentReplay).toBe(true);
    expect(confirmedReplay.events.length).toBe(confirmedPmt.events.length);

    // 5) Overpayment / duplicate payment on fully paid order MUST be blocked (409)
    const overpayRes = await request(baseUrl)
      .post('/api/v1/payments')
      .set(authHeaders(buyer1Session))
      .send({
        orderId: order.id,
        clientPaymentId: 'cli-pay-e2e-duplicate',
        paymentMethod: 'UPI',
        paymentStage: 'FULL',
      })
      .expect(409);
    expect(overpayRes.body.errorCode).toBe('ERR_DUPLICATE_OR_OVERPAYMENT_BLOCKED');

    // 6) Verify commission snapshot (2.5% of 1,000,000 paise = 25,000 paise; 0 tax; farmer net = 975,000 paise)
    const comm = await apiClient.getOrderCommission(farmerASession, order.id);
    expect(comm.originalOrderAmountPaise).toBe(1_000_000);
    expect(comm.commissionRateBps).toBe(250);
    expect(comm.commissionAmountPaise).toBe(25_000);
    expect(comm.taxAmountPaise).toBe(0);
    expect(comm.farmerNetPayablePaise).toBe(975_000);
    persistedCommissionEntryId = comm.id;

    // 7) Reconcile payment (exact match -> RECONCILED, variance = 0)
    const reconciled = await apiClient.reconcilePayment(adminSession, pmt.id, {
      settledProviderAmountPaise: 1_000_000,
      gatewaySettlementReference: 'NPCI-STL-0001',
      markReconciled: true,
    });
    expect(reconciled.reconciliationStatus).toBe('RECONCILED');
    expect(reconciled.reconciliation?.variancePaise).toBe(0);

    // 8) Farmer payable should be ELIGIBLE because order is DELIVERED & fully paid
    const payables = await apiClient.listFarmerPayables(farmerASession);
    const payable = payables.items.find((p) => p.orderId === order.id);
    expect(payable).toBeDefined();
    expect(payable!.payableStatus).toBe('ELIGIBLE');
    expect(payable!.netPayablePaise).toBe(975_000);
    expect(payable!.remainingPayablePaise).toBe(975_000);

    // 9) Settlement MUST be blocked until Farmer has a VERIFIED payout account
    const noAccRes = await request(baseUrl)
      .post('/api/v1/admin/settlements/batches')
      .set(authHeaders(adminSession))
      .send({
        farmerTenantId: farmerASession.tenantId,
        payableAllocations: [{ payableId: payable!.id }],
      })
      .expect(409);
    expect(noAccRes.body.errorCode).toBe('ERR_VERIFIED_PAYOUT_ACCOUNT_REQUIRED');

    // 10) Farmer registers Bank payout account -> raw account number MUST NEVER be returned
    const rawAccountNumber = '30912345678901';
    const payoutAcc = await apiClient.upsertFarmerPayoutAccount(farmerASession, {
      payoutMethod: 'BANK_ACCOUNT',
      accountHolderName: 'Ramesh Patil',
      bankName: 'State Bank of India',
      ifscCode: 'SBIN0001234',
      accountNumber: rawAccountNumber,
      setAsDefault: true,
    });
    expect(payoutAcc.verificationStatus).toBe('VERIFICATION_PENDING');
    expect(payoutAcc.maskedAccountNumber).toBe('XXXXXXXXXX8901');
    expect(JSON.stringify(payoutAcc)).not.toContain(rawAccountNumber);

    // Verify payout account as Finance Admin
    const verifiedAcc = await apiClient.verifyFarmerPayoutAccount(
      adminSession,
      payoutAcc.id,
      { decision: 'VERIFIED', notes: 'Penny-drop matched' }
    );
    expect(verifiedAcc.verificationStatus).toBe('VERIFIED');
    expect(JSON.stringify(verifiedAcc)).not.toContain(rawAccountNumber);

    // 11) Create settlement batch -> approve -> verify COMPLETE requires payoutReference -> complete
    const batch = await apiClient.createSettlementBatch(adminSession, {
      farmerTenantId: farmerASession.tenantId,
      idempotencyKey: 'stl-batch-e2e-001',
      payoutAccountId: verifiedAcc.id,
      payoutProvider: 'MANUAL_BANK_TRANSFER',
      payableAllocations: [{ payableId: payable!.id }],
    });
    expect(batch.settlementStatus).toBe('SETTLEMENT_PENDING');
    expect(batch.totalNetPayoutPaise).toBe(975_000);
    expect(JSON.stringify(batch)).not.toContain(rawAccountNumber);
    persistedSettlementId = batch.id;

    // Duplicate settlement on same payable MUST be blocked (409)
    const dupBatchRes = await request(baseUrl)
      .post('/api/v1/admin/settlements/batches')
      .set(authHeaders(adminSession))
      .send({
        farmerTenantId: farmerASession.tenantId,
        idempotencyKey: 'stl-batch-e2e-duplicate',
        payoutAccountId: verifiedAcc.id,
        payableAllocations: [{ payableId: payable!.id }],
      })
      .expect(409);
    expect(dupBatchRes.body.errorCode).toBe('ERR_DUPLICATE_SETTLEMENT_BLOCKED');

    const approvedBatch = await apiClient.approveSettlementBatch(
      adminSession,
      batch.id,
      { notes: 'Approved for NEFT payout' }
    );
    expect(approvedBatch.settlementStatus).toBe('APPROVED');

    // Completing without verified payoutReference MUST fail (422)
    await request(baseUrl)
      .post(`/api/v1/admin/settlements/${batch.id}/process`)
      .set(authHeaders(adminSession))
      .send({ action: 'COMPLETE', payoutReference: '' })
      .expect(422);

    const completedBatch = await apiClient.processSettlementBatch(
      adminSession,
      batch.id,
      {
        action: 'COMPLETE',
        payoutReference: 'NEFT-SBI-20261213-7788',
      }
    );
    expect(completedBatch.settlementStatus).toBe('SETTLEMENT_COMPLETED');
    expect(completedBatch.payoutReference).toBe('NEFT-SBI-20261213-7788');

    // Verify Farmer & Buyer & Admin Dashboards reflect exact totals
    const farmerDash = await apiClient.getFarmerFinanceDashboard(farmerASession);
    expect(farmerDash.settledTotalPaise).toBe(975_000);
    expect(farmerDash.totalCommissionDeductedPaise).toBe(25_000);

    const buyerDash = await apiClient.getBuyerFinanceDashboard(buyer1Session);
    expect(buyerDash.totalPaidPaise).toBe(1_000_000);

    const adminDash = await apiClient.getAdminFinanceDashboard(adminSession);
    expect(adminDash.totalConfirmedPaymentsPaise).toBeGreaterThanOrEqual(1_000_000);
    expect(adminDash.totalCommissionRevenuePaise).toBeGreaterThanOrEqual(25_000);
    expect(adminDash.totalSettledToFarmersPaise).toBeGreaterThanOrEqual(975_000);
  });

  // ==========================================================================
  // TEST 3: Partial / Advance Payment, Cash Policy Guard, Failed/Cancelled Retry & Discrepancy Reconciliation
  // ==========================================================================
  it('3. Enforces cash policy guard, advance minimum policy, failed/cancelled retry, partial+balance payments, and reconciliation discrepancy detection', async () => {
    const order = await createConfirmedOrderForListing({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      listingId: onionListingId,
      quantity: 100,
      unitPriceInr: 40, // Rs 4,000 = 400,000 paise
      advanceToDelivered: false, // Not delivered yet!
    });

    // Cash payment MUST be rejected when MARKETPLACE_CASH_PAYMENT_ENABLED=false
    const cashRes = await request(baseUrl)
      .post('/api/v1/payments')
      .set(authHeaders(buyer1Session))
      .send({
        orderId: order.id,
        paymentMethod: 'CASH',
        paymentStage: 'FULL',
      })
      .expect(403);
    expect(cashRes.body.errorCode).toBe('ERR_CASH_PAYMENT_DISABLED_BY_POLICY');

    // Advance below 20% minimum (e.g., 10% = 40,000 paise) MUST be rejected
    const lowAdvRes = await request(baseUrl)
      .post('/api/v1/payments')
      .set(authHeaders(buyer1Session))
      .send({
        orderId: order.id,
        paymentMethod: 'UPI',
        paymentStage: 'ADVANCE',
        amountPaise: 40_000,
      })
      .expect(422);
    expect(lowAdvRes.body.errorCode).toBe('ERR_ADVANCE_PAYMENT_BELOW_MINIMUM');

    // First attempt fails -> retry succeeds
    const failedAttempt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'PAYMENT_GATEWAY',
      paymentStage: 'ADVANCE',
      amountPaise: 100_000, // 25% advance (Rs 1,000)
    });
    const markedFailed = await apiClient.failPayment(
      buyer1Session,
      failedAttempt.id,
      { failureReason: 'Issuer bank timeout' }
    );
    expect(markedFailed.transactionStatus).toBe('PAYMENT_FAILED');

    // Retry advance payment (Rs 1,000)
    const advPmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'BANK_TRANSFER',
      paymentStage: 'ADVANCE',
      amountPaise: 100_000,
    });
    const advConfirmed = await apiClient.confirmPayment(buyer1Session, advPmt.id, {
      gatewayReference: 'NEFT-ADV-2026-01',
      settledAmountPaise: 100_000,
    });
    expect(advConfirmed.transactionStatus).toBe('PAYMENT_SUCCESS');

    // Verify duplicate gatewayReference on another payment is rejected (409)
    const balPmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'BANK_TRANSFER',
      paymentStage: 'BALANCE',
      amountPaise: 300_000,
    });
    const dupRefRes = await request(baseUrl)
      .post(`/api/v1/payments/${balPmt.id}/confirm`)
      .set(authHeaders(buyer1Session))
      .send({ gatewayReference: 'NEFT-ADV-2026-01' })
      .expect(409);
    expect(dupRefRes.body.errorCode).toBe('ERR_DUPLICATE_GATEWAY_REFERENCE');

    // Confirm balance with unique reference
    const balConfirmed = await apiClient.confirmPayment(buyer1Session, balPmt.id, {
      gatewayReference: 'NEFT-BAL-2026-02',
      settledAmountPaise: 300_000,
    });
    expect(balConfirmed.transactionStatus).toBe('PAYMENT_SUCCESS');

    // Reconcile with mismatched provider amount -> DISCREPANCY recorded with exact variance
    const discrepancy = await apiClient.reconcilePayment(adminSession, balPmt.id, {
      settledProviderAmountPaise: 299_500, // 500 paise short
      gatewaySettlementReference: 'NEFT-STMT-DISC-02',
    });
    expect(discrepancy.reconciliationStatus).toBe('DISCREPANCY');
    expect(discrepancy.reconciliation?.variancePaise).toBe(-500);

    // Undelivered order MUST have payableStatus = NOT_ELIGIBLE and CANNOT be settled!
    const payables = await apiClient.listFarmerPayables(farmerASession);
    const undeliveredPayable = payables.items.find((p) => p.orderId === order.id);
    expect(undeliveredPayable).toBeDefined();
    expect(undeliveredPayable!.payableStatus).toBe('NOT_ELIGIBLE');

    const settleBlocked = await request(baseUrl)
      .post('/api/v1/admin/settlements/batches')
      .set(authHeaders(adminSession))
      .send({
        farmerTenantId: farmerASession.tenantId,
        payableAllocations: [{ payableId: undeliveredPayable!.id }],
      })
      .expect(409);
    expect(settleBlocked.body.errorCode).toBe('ERR_PAYABLE_NOT_ELIGIBLE');
  });

  // ==========================================================================
  // TEST 4: Commission Engine Policies (Fixed, Hybrid, Crop-Specific, Waiver, Explicit Tax) + Immutable Historical Snapshots
  // ==========================================================================
  it('4. Computes accurate integer-paise commissions across Hybrid, Crop-Specific, Promotional Waiver, and Explicit Tax policies while preserving immutable historical snapshots', async () => {
    // 1) Create crop-specific HYBRID policy for Organic Turmeric: Rs 50 fixed + 3.00% + explicit 18% GST tax policy on commission
    const hybridPolicy = await apiClient.createCommissionPolicy(adminSession, {
      policyCode: 'TURMERIC_HYBRID_V1',
      policyName: 'Organic Turmeric Hybrid Commission',
      scopeType: 'PRODUCT_CROP',
      scopeCropName: 'Organic Turmeric',
      calculationType: 'HYBRID_FIXED_PLUS_PCT',
      rateBps: 300, // 3.00%
      fixedFeePaise: 5_000, // Rs 50
      taxPolicyEnabled: true,
      taxRateBps: 1800, // 18% on commission
      taxPolicyLabel: 'GST 18% on Marketplace Commission',
      priorityOrder: 10,
    });
    expect(hybridPolicy.taxPolicyEnabled).toBe(true);

    // Order: 100 kg Organic Turmeric @ Rs 120 = Rs 12,000 = 1,200,000 paise
    const turmericOrder = await createConfirmedOrderForListing({
      buyerSession: buyer2Session,
      buyerProfileId: buyer2ProfileId,
      listingId: turmericListingId,
      quantity: 100,
      unitPriceInr: 120,
      advanceToDelivered: true,
    });
    const tPmt = await apiClient.initiatePayment(buyer2Session, {
      orderId: turmericOrder.id,
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    await apiClient.confirmPayment(buyer2Session, tPmt.id, {
      gatewayReference: 'UPI-TURMERIC-001',
    });

    const tComm = await apiClient.getOrderCommission(
      farmerASession,
      turmericOrder.id
    );
    // Expected: fixed 5,000 + 3% of 1,200,000 (36,000) = 41,000 paise
    // Tax: 18% of 41,000 = 7,380 paise
    // Net payable: 1,200,000 - 41,000 - 7,380 = 1,151,620 paise
    expect(tComm.policyCodeSnapshot).toBe('TURMERIC_HYBRID_V1');
    expect(tComm.commissionAmountPaise).toBe(41_000);
    expect(tComm.taxAmountPaise).toBe(7_380);
    expect(tComm.farmerNetPayablePaise).toBe(1_151_620);

    // 2) Update the policy to 10% AFTER order commission was captured -> historical snapshot MUST NOT change!
    await apiClient.updateCommissionPolicy(adminSession, hybridPolicy.id, {
      policyName: 'Organic Turmeric Updated Rate',
      scopeType: 'PRODUCT_CROP',
      scopeCropName: 'Organic Turmeric',
      calculationType: 'PERCENTAGE',
      rateBps: 1000,
      fixedFeePaise: 0,
      taxPolicyEnabled: false,
    });
    const tCommAfterUpdate = await apiClient.getOrderCommission(
      farmerASession,
      turmericOrder.id
    );
    expect(tCommAfterUpdate.commissionAmountPaise).toBe(41_000);
    expect(tCommAfterUpdate.taxAmountPaise).toBe(7_380);
    expect(tCommAfterUpdate.farmerNetPayablePaise).toBe(1_151_620);

    // 3) Promotional zero-commission waiver for Buyer 2 overrides crop/default policy
    await apiClient.createCommissionPolicy(adminSession, {
      policyCode: 'PROMO_ZERO_BUYER2',
      policyName: 'Launch Promo 0% Waiver',
      scopeType: 'PROMOTIONAL_WAIVER',
      scopeBuyerTenantId: buyer2Session.tenantId,
      calculationType: 'WAIVER_ZERO',
      rateBps: 0,
      fixedFeePaise: 0,
      priorityOrder: 1,
    });

    const promoOrder = await createConfirmedOrderForListing({
      buyerSession: buyer2Session,
      buyerProfileId: buyer2ProfileId,
      listingId: onionListingId,
      quantity: 50,
      unitPriceInr: 40, // Rs 2,000 = 200,000 paise
      advanceToDelivered: true,
    });
    const promoPmt = await apiClient.initiatePayment(buyer2Session, {
      orderId: promoOrder.id,
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    await apiClient.confirmPayment(buyer2Session, promoPmt.id, {
      gatewayReference: 'UPI-PROMO-001',
    });
    const promoComm = await apiClient.getOrderCommission(
      farmerASession,
      promoOrder.id
    );
    expect(promoComm.policyCodeSnapshot).toBe('PROMO_ZERO_BUYER2');
    expect(promoComm.commissionAmountPaise).toBe(0);
    expect(promoComm.taxAmountPaise).toBe(0);
    expect(promoComm.farmerNetPayablePaise).toBe(200_000);
  });

  // ==========================================================================
  // TEST 5: Consolidated Settlement Batch, Partial Allocation, Hold, Failure & Retry Recovery
  // ==========================================================================
  it('5. Supports consolidated multi-order settlement batches, partial settlements, holds, failure & retry recovery', async () => {
    const payablesRes = await apiClient.listFarmerPayables(adminSession, {
      asAdmin: true,
      status: 'ELIGIBLE',
    });
    // From Test 4 we have turmericOrder (1,151,620 paise) and promoOrder (200,000 paise) eligible for Farmer A
    const eligibleForA = payablesRes.items.filter(
      (p) => p.farmerTenantId === farmerASession.tenantId
    );
    expect(eligibleForA.length).toBeGreaterThanOrEqual(2);
    const p1 = eligibleForA[0];
    const p2 = eligibleForA[1];

    // Hold p1 -> trying to settle held payable MUST fail (409)
    const held = await apiClient.togglePayableHold(adminSession, p1.id, {
      hold: true,
      reason: 'Pending weighbridge ticket verification',
    });
    expect(held.isOnHold).toBe(true);
    expect(held.payableStatus).toBe('SETTLEMENT_ON_HOLD');

    await request(baseUrl)
      .post('/api/v1/admin/settlements/batches')
      .set(authHeaders(adminSession))
      .send({
        farmerTenantId: farmerASession.tenantId,
        payableAllocations: [{ payableId: p1.id }],
      })
      .expect(409);

    // Release hold
    const released = await apiClient.togglePayableHold(adminSession, p1.id, {
      hold: false,
      reason: 'Weighbridge verified',
    });
    expect(released.isOnHold).toBe(false);
    expect(released.payableStatus).toBe('ELIGIBLE');

    // Create consolidated batch with partial allocation on p1 (50,000 paise) + full p2
    const consolidated = await apiClient.createSettlementBatch(adminSession, {
      farmerTenantId: farmerASession.tenantId,
      payableAllocations: [
        { payableId: p1.id, allocatedPayoutPaise: 50_000 },
        { payableId: p2.id },
      ],
      notes: 'Consolidated weekly payout',
    });
    expect(consolidated.itemCount).toBe(2);
    expect(consolidated.totalNetPayoutPaise).toBe(50_000 + p2.remainingPayablePaise);

    // Approve -> FAIL -> RETRY -> COMPLETE
    await apiClient.approveSettlementBatch(adminSession, consolidated.id);
    const failedBatch = await apiClient.processSettlementBatch(
      adminSession,
      consolidated.id,
      { action: 'FAIL', reason: 'Beneficiary bank IMPS downtime' }
    );
    expect(failedBatch.settlementStatus).toBe('SETTLEMENT_FAILED');

    const retriedBatch = await apiClient.processSettlementBatch(
      adminSession,
      consolidated.id,
      { action: 'RETRY', reason: 'Bank recovered' }
    );
    expect(retriedBatch.settlementStatus).toBe('APPROVED');
    expect(retriedBatch.retryCount).toBe(1);

    const doneBatch = await apiClient.processSettlementBatch(
      adminSession,
      consolidated.id,
      { action: 'COMPLETE', payoutReference: 'IMPS-RETRY-9901' }
    );
    expect(doneBatch.settlementStatus).toBe('SETTLEMENT_COMPLETED');

    // p1 should now be PARTIALLY_SETTLED with exact remaining balance
    const refreshedPayables = await apiClient.listFarmerPayables(farmerASession);
    const updatedP1 = refreshedPayables.items.find((x) => x.id === p1.id);
    const updatedP2 = refreshedPayables.items.find((x) => x.id === p2.id);
    expect(updatedP1?.payableStatus).toBe('PARTIALLY_SETTLED');
    expect(updatedP1?.settledAmountPaise).toBe(50_000);
    expect(updatedP2?.payableStatus).toBe('SETTLEMENT_COMPLETED');
    expect(updatedP2?.remainingPayablePaise).toBe(0);
  });

  // ==========================================================================
  // TEST 6: Controlled Refunds, Partial/Full Reversals, Rejection, Idempotency & Payable Adjustment
  // ==========================================================================
  it('6. Handles partial refund, idempotent completion, immutable refund transactions, payable adjustment, and refund rejection without deleting original payment', async () => {
    const order = await createConfirmedOrderForListing({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      listingId: onionListingId,
      quantity: 100,
      unitPriceInr: 40, // Rs 4,000 = 400,000 paise
      advanceToDelivered: true,
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    await apiClient.confirmPayment(buyer1Session, pmt.id, {
      gatewayReference: 'UPI-REFUND-TEST-01',
    });

    // Request refund exceeding paid amount MUST be rejected (422)
    await request(baseUrl)
      .post(`/api/v1/orders/${order.id}/refunds`)
      .set(authHeaders(buyer1Session))
      .send({
        paymentTransactionId: pmt.id,
        refundType: 'PARTIAL',
        requestedAmountPaise: 500_000,
        reason: 'Over-refund attempt',
      })
      .expect(422);

    // 1) Request & reject a refund
    const rfdReject = await apiClient.createRefundRequest(buyer1Session, order.id, {
      paymentTransactionId: pmt.id,
      refundType: 'PARTIAL',
      requestedAmountPaise: 50_000,
      reason: 'Unverified claim',
    });
    const rejected = await apiClient.rejectRefundRequest(
      adminSession,
      rfdReject.id,
      { decisionNotes: 'Quality inspection passed at dispatch' }
    );
    expect(rejected.refundStatus).toBe('REJECTED');

    // 2) Request partial refund of Rs 1,000 (100,000 paise) with clientRefundId idempotency
    const rfdReq = await apiClient.createRefundRequest(buyer1Session, order.id, {
      paymentTransactionId: pmt.id,
      refundType: 'PARTIAL',
      requestedAmountPaise: 100_000,
      reason: 'Short weight of 25 kg on weighbridge receipt',
      clientRefundId: 'cli-rfd-001',
    });
    const rfdReplay = await apiClient.createRefundRequest(buyer1Session, order.id, {
      paymentTransactionId: pmt.id,
      refundType: 'PARTIAL',
      requestedAmountPaise: 100_000,
      reason: 'Short weight of 25 kg on weighbridge receipt',
      clientRefundId: 'cli-rfd-001',
    });
    expect(rfdReplay.id).toBe(rfdReq.id);
    expect(rfdReplay.idempotentReplay).toBe(true);
    persistedRefundId = rfdReq.id;

    // Approve & complete refund
    await apiClient.approveRefundRequest(adminSession, rfdReq.id, {
      approvedAmountPaise: 100_000,
      decisionNotes: 'Weighbridge slip confirmed',
    });
    const completedRfd = await apiClient.completeRefundRequest(
      adminSession,
      rfdReq.id,
      {
        idempotencyKey: 'rfd-tx-001',
        providerRefundReference: 'UPI-REV-2026-001',
      }
    );
    expect(completedRfd.refundStatus).toBe('PARTIALLY_REFUNDED');
    expect(completedRfd.transactions.length).toBe(1);
    expect(completedRfd.transactions[0].amountPaise).toBe(100_000);

    // Replay completeRefundRequest -> idempotent, does NOT create second reversal transaction
    const completedRfdReplay = await apiClient.completeRefundRequest(
      adminSession,
      rfdReq.id,
      {
        idempotencyKey: 'rfd-tx-001',
        providerRefundReference: 'UPI-REV-2026-001',
      }
    );
    expect(completedRfdReplay.idempotentReplay).toBe(true);
    expect(completedRfdReplay.transactions.length).toBe(1);

    // Original payment MUST still exist (immutable) with status PARTIALLY_REFUNDED
    const origPmt = await apiClient.getPaymentDetail(buyer1Session, pmt.id);
    expect(origPmt.id).toBe(pmt.id);
    expect(origPmt.grossAmountPaise).toBe(400_000);
    expect(origPmt.transactionStatus).toBe('PARTIALLY_REFUNDED');

    // Farmer payable MUST be reduced by the 100,000 paise refund!
    // Original: 400,000 - 2.5% (10,000) = 390,000. After 100,000 refund -> 290,000 paise
    const payables = await apiClient.listFarmerPayables(farmerASession);
    const adjustedPayable = payables.items.find((x) => x.orderId === order.id);
    expect(adjustedPayable).toBeDefined();
    expect(adjustedPayable!.refundAdjustedPaise).toBe(100_000);
    expect(adjustedPayable!.netPayablePaise).toBe(290_000);
  });

  // ==========================================================================
  // TEST 7: Concurrent Payment Callbacks & Concurrent Settlement Batch Guards
  // ==========================================================================
  it('7. Safely handles concurrent payment callbacks and concurrent settlement batch creation without double-crediting or double-settling', async () => {
    const order = await createConfirmedOrderForListing({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      listingId: onionListingId,
      quantity: 50,
      unitPriceInr: 40, // Rs 2,000 = 200,000 paise
      advanceToDelivered: true,
    });
    const pmt = await apiClient.initiatePayment(buyer1Session, {
      orderId: order.id,
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });

    // Fire 3 concurrent confirm callbacks with same callbackIdempotencyKey
    const results = await Promise.all([
      apiClient.confirmPayment(buyer1Session, pmt.id, {
        gatewayReference: 'UPI-CONC-001',
        callbackIdempotencyKey: 'cb-conc-001',
      }),
      apiClient.confirmPayment(buyer1Session, pmt.id, {
        gatewayReference: 'UPI-CONC-001',
        callbackIdempotencyKey: 'cb-conc-001',
      }),
      apiClient.confirmPayment(buyer1Session, pmt.id, {
        gatewayReference: 'UPI-CONC-001',
        callbackIdempotencyKey: 'cb-conc-001',
      }),
    ]);
    for (const r of results) {
      expect(r.transactionStatus).toBe('PAYMENT_SUCCESS');
    }

    // Verify order paid_amount_paise is strictly 200,000 (not 600,000!)
    const payables = await apiClient.listFarmerPayables(farmerASession);
    const p = payables.items.find((x) => x.orderId === order.id);
    expect(p).toBeDefined();
    expect(p!.confirmedPaidPaise).toBe(200_000);
    expect(p!.netPayablePaise).toBe(195_000);

    // Fire 2 concurrent settlement batch creations with DIFFERENT idempotency keys for same payable -> exactly 1 succeeds, 1 fails with 409!
    const [bRes1, bRes2] = await Promise.allSettled([
      apiClient.createSettlementBatch(adminSession, {
        farmerTenantId: farmerASession.tenantId,
        idempotencyKey: 'conc-batch-A',
        payableAllocations: [{ payableId: p!.id }],
      }),
      apiClient.createSettlementBatch(adminSession, {
        farmerTenantId: farmerASession.tenantId,
        idempotencyKey: 'conc-batch-B',
        payableAllocations: [{ payableId: p!.id }],
      }),
    ]);
    const fulfilled = [bRes1, bRes2].filter((r) => r.status === 'fulfilled');
    const rejected = [bRes1, bRes2].filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
  });

  // ==========================================================================
  // TEST 8: Cross-Tenant RLS Isolation, RBAC Enforcement, Fault Injection Rollback & Audit/Notification Integrity
  // ==========================================================================
  it('8. Enforces strict cross-tenant RLS isolation, RBAC blocks, transactional rollback on fault injection, audit hashes, and notifications', async () => {
    // 1) Cross-tenant RLS isolation: Farmer B (unrelated) CANNOT read Farmer A's payment, settlement, commission, or refund
    await request(baseUrl)
      .get(`/api/v1/payments/${persistedPaymentId}`)
      .set(authHeaders(farmerBSession))
      .expect(404);
    await request(baseUrl)
      .get(`/api/v1/farmer/settlements/${persistedSettlementId}`)
      .set(authHeaders(farmerBSession))
      .expect(404);
    await request(baseUrl)
      .get(`/api/v1/refunds/${persistedRefundId}`)
      .set(authHeaders(farmerBSession))
      .expect(404);

    // Farmer B sees zero payables and zero payout accounts from Farmer A
    const fbPayables = await apiClient.listFarmerPayables(farmerBSession);
    expect(fbPayables.totalCount).toBe(0);
    const fbAccounts = await apiClient.listFarmerPayoutAccounts(farmerBSession);
    expect(fbAccounts.totalCount).toBe(0);

    // 2) RBAC enforcement: non-admin (Farmer A / Buyer 1) blocked 403 on all admin governance endpoints
    await request(baseUrl)
      .get('/api/v1/finance/dashboard')
      .set(authHeaders(farmerASession))
      .expect(403);
    await request(baseUrl)
      .post('/api/v1/commissions/policies')
      .set(authHeaders(buyer1Session))
      .send({
        policyName: 'Unauthorized Policy',
        scopeType: 'GLOBAL_DEFAULT',
        calculationType: 'PERCENTAGE',
        rateBps: 100,
      })
      .expect(403);
    await request(baseUrl)
      .post(`/api/v1/payments/${persistedPaymentId}/reconcile`)
      .set(authHeaders(buyer1Session))
      .send({ settledProviderAmountPaise: 1_000_000 })
      .expect(403);
    await request(baseUrl)
      .post('/api/v1/admin/settlements/batches')
      .set(authHeaders(farmerASession))
      .send({
        farmerTenantId: farmerASession.tenantId,
        payableAllocations: [],
      })
      .expect(403);

    // 3) Fault injection rollback check: mid-tx failure leaves ZERO committed payment rows
    const rollbackOrder = await createConfirmedOrderForListing({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      listingId: onionListingId,
      quantity: 20,
      unitPriceInr: 40,
    });
    const finSvc = app.get(FinancialManagementService);
    finSvc.armNextTransactionFaultInjection();

    await request(baseUrl)
      .post('/api/v1/payments')
      .set(authHeaders(buyer1Session))
      .send({
        orderId: rollbackOrder.id,
        clientPaymentId: 'fault-rollback-001',
        paymentMethod: 'UPI',
        paymentStage: 'FULL',
      })
      .expect(500);

    // Confirm zero payments were committed for rollbackOrder
    const afterFault = await apiClient.listPayments(buyer1Session, {
      role: 'BUYER',
      orderId: rollbackOrder.id,
    });
    expect(afterFault.totalCount).toBe(0);

    // 4) Verify immutable domain_audit_events contain GC-10 events with non-empty SHA-256 hashes
    const db = app.get(DatabaseFoundationService);
    const auditRes = await db.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        tx.query<{
          action_type: string;
          event_sha256: string;
        }>(
          `SELECT action_type, event_sha256
           FROM public.domain_audit_events
           WHERE entity_type IN ('PAYMENT_TRANSACTION', 'SETTLEMENT_BATCH', 'FARMER_PAYOUT_ACCOUNT', 'REFUND_REQUEST')
           ORDER BY occurred_at DESC
           LIMIT 20`
        )
    );
    expect(auditRes.rows.length).toBeGreaterThanOrEqual(3);
    for (const row of auditRes.rows) {
      expect(row.event_sha256).toMatch(/^[a-f0-9]{64}$/);
    }

    // 5) Verify GC-10 notifications delivered to Farmer A and Buyer 1
    const farmerNotifs = await apiClient.listNotifications(farmerASession);
    const farmerTypes = new Set(farmerNotifs.items.map((n) => n.notificationType));
    expect(farmerTypes.has('PAYMENT_INITIATED')).toBe(true);
    expect(farmerTypes.has('PAYMENT_RECEIVED')).toBe(true);
    expect(farmerTypes.has('SETTLEMENT_PROCESSED')).toBe(true);

    const buyerNotifs = await apiClient.listNotifications(buyer1Session);
    const buyerTypes = new Set(buyerNotifs.items.map((n) => n.notificationType));
    expect(buyerTypes.has('PAYMENT_SUCCESSFUL')).toBe(true);
    expect(buyerTypes.has('REFUND_COMPLETED')).toBe(true);
  });

  // ==========================================================================
  // TEST 9: Restart Persistence & EN/HI/MR UI SSR Rendering
  // ==========================================================================
  it('9. Preserves all GC-10 financial ledgers across server restart and renders Farmer & Buyer finance UI in EN, HI, and MR', async () => {
    // 1) Shut down & reboot NestJS app on same PGLite directory
    await app.close();
    const rebooted = await bootApp();
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    const pmtAfter = await apiClient.getPaymentDetail(
      buyer1Session,
      persistedPaymentId
    );
    expect(pmtAfter.transactionStatus).toBe('PAYMENT_SUCCESS');
    expect(pmtAfter.reconciliationStatus).toBe('RECONCILED');

    const stlAfter = await apiClient.getSettlementDetail(
      farmerASession,
      persistedSettlementId
    );
    expect(stlAfter.settlementStatus).toBe('SETTLEMENT_COMPLETED');

    const rfdAfter = await apiClient.getRefundDetail(
      buyer1Session,
      persistedRefundId
    );
    expect(rfdAfter.refundStatus).toBe('PARTIALLY_REFUNDED');
    expect(rfdAfter.transactions.length).toBe(1);

    const commList = await apiClient.listCommissionEntries(farmerASession);
    expect(commList.items.some((c) => c.id === persistedCommissionEntryId)).toBe(
      true
    );

    // 2) SSR render FinancialManagementHub for FARMER and BUYER in EN, HI, MR
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[loc];
      const farmerHtml = renderToStaticMarkup(
        React.createElement(FinancialManagementHub, {
          role: 'FARMER',
          session: farmerASession,
          apiClient,
          locale: loc,
          t,
          isOnline: true,
        })
      ).replace(/&amp;/g, '&');
      expect(farmerHtml).toContain(t.farmerEarningsTitle);
      expect(farmerHtml).toContain(t.payoutAccountsTitle);
      expect(farmerHtml).toContain(t.settlementHistoryTitle);

      const buyerHtml = renderToStaticMarkup(
        React.createElement(FinancialManagementHub, {
          role: 'BUYER',
          session: buyer1Session,
          apiClient,
          locale: loc,
          t,
          isOnline: true,
          buyerProfileId: buyer1ProfileId,
        })
      ).replace(/&amp;/g, '&');
      expect(buyerHtml).toContain(t.buyerPaymentsTitle);
      expect(buyerHtml).toContain(t.paymentHistoryTitle);
      expect(buyerHtml).toContain(t.refundStatusTitle);
    }
  }, 60_000);
});
