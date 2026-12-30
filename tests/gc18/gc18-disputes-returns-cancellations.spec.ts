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
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { DisputesReturnsSection } from '../../src/frontend/components/DisputesReturnsSection';

function authHeaders(
  session: {
    sessionToken?: string;
    tenantId: string;
    userId: string;
    locale?: string;
  },
  localeOverride?: 'en' | 'hi' | 'mr'
): Record<string, string> {
  const loc = localeOverride ?? session.locale ?? 'en';
  return {
    Authorization: `Bearer ${session.sessionToken ?? ''}`,
    'x-tenant-id': session.tenantId,
    'x-user-id': session.userId,
    'x-krishisetu-tenant-id': session.tenantId,
    'x-krishisetu-user-id': session.userId,
    'x-locale': loc,
    'x-farmer-locale': loc,
    'x-krishisetu-locale': loc,
  };
}

function futureIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000).toISOString();
}

const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

describe('GC-17.1 Quota Consistency & GC-18 Disputes, Returns, Cancellations and Resolution', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let dbService: DatabaseFoundationService;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001899';
  let prevSubAdminEnv: string | undefined;
  let prevDisputeAdminEnv: string | undefined;
  let prevLogisticsAdminEnv: string | undefined;
  let prevFinanceAdminEnv: string | undefined;
  let prevModerationEnv: string | undefined;
  let prevLivePayEnv: string | undefined;
  let prevLivePayoutEnv: string | undefined;

  let adminSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let workerSession: ActiveFarmerSession;
  let buyer1Session: ActiveFarmerSession;
  let buyer1ProfileId: string;
  let buyer2Session: ActiveFarmerSession;
  let buyer2ProfileId: string;
  let transporterSession: ActiveFarmerSession;
  let transporterProfileId: string;
  let transporterVehicleId: string;

  let farmerAFarmId: string;
  let tomatoListingId: string;
  let wheatListingId: string;

  async function signInFarmer(
    phoneE164: string,
    farmerName: string,
    locale: 'en' | 'hi' | 'mr' = 'en'
  ): Promise<ActiveFarmerSession> {
    const ch = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale: locale,
    });
    const verified = await apiClient.verifyLoginOtp({
      challengeId: ch.challengeId,
      phoneE164,
      otpCode: ch.devTestOtpCode!,
      farmerName,
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: locale,
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  async function registerBuyer(params: {
    phoneE164: string;
    fullName: string;
    businessName: string;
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
      districtName: 'Mumbai',
      talukaOrCity: 'Navi Mumbai',
      preferredLocale: 'en',
    });
    return {
      session: mapAuthSessionDtoToActiveSession(reg.session),
      profileId: reg.buyerProfile.id,
    };
  }

  async function createOrderAtStage(params: {
    listingId: string;
    buyerSession: ActiveFarmerSession;
    buyerProfileId: string;
    quantity: number;
    unitPriceInr: number;
    confirmByFarmer?: boolean;
    paySandbox?: boolean;
    dispatchShipment?: boolean;
    deliverShipment?: boolean;
    tag: string;
  }): Promise<{
    orderId: string;
    orderCode: string;
    paymentId?: string;
    shipmentId?: string;
    deliveryConfirmationId?: string;
  }> {
    const rfq = await apiClient.createRfq(params.buyerSession, {
      buyerProfileId: params.buyerProfileId,
      listingId: params.listingId,
      requiredQuantity: params.quantity,
      unit: 'KG',
      targetPriceInr: params.unitPriceInr,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'LOCAL_DELIVERY_POSSIBLE',
      deliveryLocationLabel: 'APMC Vashi, Navi Mumbai',
      buyerMessage: `GC-18 test order ${params.tag}`,
    });
    const qtn = await apiClient.createQuotation(farmerASession, {
      rfqId: rfq.id,
      offeredQuantity: params.quantity,
      unit: 'KG',
      unitPriceInr: params.unitPriceInr,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
      validUntilIso: futureIso(5),
      farmerRemarks: `Quotation ${params.tag}`,
    });
    const order = await apiClient.acceptQuotationAndCreateOrder(
      params.buyerSession,
      qtn.id,
      {}
    );

    if (params.confirmByFarmer) {
      await apiClient.confirmOrder(farmerASession, order.id, {
        notes: `Farmer confirmed ${params.tag}`,
      });
    }

    let paymentId: string | undefined;
    if (params.paySandbox) {
      const pmt = await apiClient.initiatePayment(params.buyerSession, {
        orderId: order.id,
        clientPaymentId: `gc18-pay-${params.tag}-${Date.now()}`,
        paymentMethod: 'UPI',
        paymentStage: 'FULL',
      });
      await apiClient.confirmPayment(params.buyerSession, pmt.id, {
        gatewayReference: `SBX-UTR-${params.tag}-${Date.now()}`,
        callbackIdempotencyKey: `gc18-cb-${params.tag}-${Date.now()}`,
        settledAmountPaise: pmt.grossAmountPaise,
      });
      paymentId = pmt.id;
    }

    let shipmentId: string | undefined;
    let deliveryConfirmationId: string | undefined;
    if (params.dispatchShipment || params.deliverShipment) {
      const ship = await apiClient.createShipment(farmerASession, {
        orderId: order.id,
        logisticsMode: 'BUYER_PICKUP',
        plannedQuantity: params.quantity,
        pickupLocationLabel: 'Niphad Farm Gate, Nashik',
        deliveryLocationLabel: 'APMC Vashi Gate 3, Navi Mumbai',
      });
      shipmentId = ship.id;
      const ready = await apiClient.markReadyForPickup(farmerASession, ship.id, {
        generatePickupOtp: true,
      });
      await apiClient.confirmPickupHandover(farmerASession, ship.id, {
        confirmedPickupQuantity: params.quantity,
        pickupOtpCode: ready.generatedOtpCode!,
        driverAcknowledgementName: 'Ganesh Jadhav',
      });

      if (params.deliverShipment) {
        const pod = await apiClient.confirmBuyerDelivery(params.buyerSession, ship.id, {
          acceptedQuantity: params.quantity,
          rejectedQuantity: 0,
          qualityInspectionOutcome: 'ACCEPTED_GOOD',
          buyerRemarks: 'Initial delivery receipt confirmed',
        });
        deliveryConfirmationId = pod.deliveryConfirmation?.id;
      }
    }

    return {
      orderId: order.id,
      orderCode: order.publicDisplayId,
      paymentId,
      shipmentId,
      deliveryConfirmationId,
    };
  }

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc18-persist-'));
    pgliteDataDir = join(tempPersistDir, 'pglite-data');

    prevSubAdminEnv = process.env.SUBSCRIPTION_ADMIN_PHONES;
    prevDisputeAdminEnv = process.env.DISPUTE_ADMIN_PHONES;
    prevLogisticsAdminEnv = process.env.LOGISTICS_ADMIN_PHONES;
    prevFinanceAdminEnv = process.env.MARKETPLACE_FINANCE_ADMIN_PHONES;
    prevModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    prevLivePayEnv = process.env.PAYMENT_LIVE_MODE_ENABLED;
    prevLivePayoutEnv = process.env.PAYOUT_LIVE_MODE_ENABLED;

    process.env.SUBSCRIPTION_ADMIN_PHONES = ADMIN_PHONE;
    process.env.DISPUTE_ADMIN_PHONES = ADMIN_PHONE;
    process.env.LOGISTICS_ADMIN_PHONES = ADMIN_PHONE;
    process.env.MARKETPLACE_FINANCE_ADMIN_PHONES = ADMIN_PHONE;
    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    process.env.PAYMENT_LIVE_MODE_ENABLED = 'false';
    process.env.PAYOUT_LIVE_MODE_ENABLED = 'false';

    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: pgliteDataDir,
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      MARKETPLACE_MODERATION_REQUIRED: 'false',
      SUBSCRIPTION_ADMIN_PHONES: ADMIN_PHONE,
      DISPUTE_ADMIN_PHONES: ADMIN_PHONE,
      LOGISTICS_ADMIN_PHONES: ADMIN_PHONE,
      MARKETPLACE_FINANCE_ADMIN_PHONES: ADMIN_PHONE,
      PAYMENT_LIVE_MODE_ENABLED: 'false',
      PAYOUT_LIVE_MODE_ENABLED: 'false',
    });
    await app.init();
    const server = await app.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);
    dbService = app.get(DatabaseFoundationService);

    // Bootstrap identities
    adminSession = await signInFarmer(ADMIN_PHONE, 'Platform Dispute Admin');
    farmerASession = await signInFarmer('+919820001801', 'Ramesh Patil');
    farmerBSession = await signInFarmer('+919820001802', 'Suresh Deshmukh');

    const b1 = await registerBuyer({
      phoneE164: '+919820001811',
      fullName: 'Vikram Mehta',
      businessName: 'Mehta Fresh Exports',
    });
    buyer1Session = b1.session;
    buyer1ProfileId = b1.profileId;

    const b2 = await registerBuyer({
      phoneE164: '+919820001812',
      fullName: 'Anjali Kulkarni',
      businessName: 'Sahyadri Agro Retail',
    });
    buyer2Session = b2.session;
    buyer2ProfileId = b2.profileId;

    // Register & verify GC-11 transporter
    const trOtp = await apiClient.requestTransporterOtp({
      phoneE164: '+919820001821',
      preferredLocale: 'en',
    });
    const trReg = await apiClient.registerOrSignInTransporter({
      phoneE164: '+919820001821',
      challengeId: trOtp.challengeId,
      otpCode: trOtp.demoOtpCode!,
      transporterName: 'Sahyadri Agri Logistics',
      entityType: 'COMPANY',
      operatingRegions: ['Nashik', 'Mumbai', 'Pune'],
      vehicleCategories: ['MINI_TRUCK'],
      preferredLocale: 'en',
    });
    transporterSession = mapAuthSessionDtoToActiveSession(trReg.session);
    transporterProfileId = trReg.transporterProfile.id;

    await apiClient.verifyTransporterAsAdmin(adminSession, transporterProfileId, {
      decision: 'VERIFIED',
      notes: 'GC-18 verified logistics partner',
    });
    const veh = await apiClient.upsertTransporterVehicle(transporterSession, {
      vehicleType: 'MINI_TRUCK',
      registrationNumber: 'MH-15-AB-1818',
      capacityValue: 3.5,
      capacityUnit: 'METRIC_TONNE',
      driverName: 'Ganesh Jadhav',
      driverMobileE164: '+919820001822',
      isAvailable: true,
    });
    transporterVehicleId = veh.id;

    // Seed commission policy for GC-10 payment flow
    await apiClient.createCommissionPolicy(adminSession, {
      policyCode: 'GC18_DEFAULT_COMM',
      policyName: 'Standard 2.5% Commission',
      scopeType: 'GLOBAL_DEFAULT',
      calculationType: 'PERCENTAGE',
      rateBps: 250,
      fixedFeePaise: 0,
      taxPolicyEnabled: false,
      priorityOrder: 100,
    });

    // Seed Farm -> Parcel -> 2 Plots -> 2 Crop Cycles (Perishable Tomato + Dry Wheat) -> Harvests -> Lots -> Listings
    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Patil Krishi Estate',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 5.0,
    });
    farmerAFarmId = farm.farmId;

    // Invite a WORKER into Farmer A's tenant for RBAC tests
    const staffInv = await apiClient.addFarmStaff(farmerASession, farmerAFarmId, {
      phoneE164: '+919820001831',
      displayName: 'Kiran Worker',
      assignmentRole: 'WORKER',
    });
    expect(staffInv.assignmentRole).toBe('WORKER');
    const wCh = await apiClient.requestLoginOtp({
      phoneE164: '+919820001831',
      preferredLocale: 'en',
    });
    const wVer = await apiClient.verifyLoginOtp({
      challengeId: wCh.challengeId,
      phoneE164: '+919820001831',
      otpCode: wCh.devTestOtpCode!,
      farmerName: 'Kiran Worker',
      primaryRole: 'WORKER',
      preferredLocale: 'en',
    });
    const rawWorkerSession = mapAuthSessionDtoToActiveSession(wVer);
    workerSession = {
      ...rawWorkerSession,
      tenantId: farmerASession.tenantId,
    };

    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farm.farmId,
      parcelName: 'Gat 18 East',
      surveyOrGatNumber: '18/1',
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
    const plot1 = await apiClient.createPlot(farmerASession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot T1',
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
      plotName: 'Plot W1',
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

    // Crop 1: Fresh Tomato (Perishable)
    const tomatoCycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot1.plotId,
      cropName: 'Fresh Tomato',
      varietyOrSeedName: 'Abhinav',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-01-05',
      expectedHarvestDate: '2026-04-10',
    });
    const tomatoHarvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot1.plotId,
      cropCycleId: tomatoCycle.cropCycleId,
      harvestDate: '2026-04-10',
      quantity: 5000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Fresh vine tomatoes',
    });
    const tomatoLot = await apiClient.createProduceLot(farmerASession, {
      harvestId: tomatoHarvest.harvestId,
      quantity: 5000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageType: 'COLD_STORAGE',
      storageLocationName: 'Niphad Cold Room',
    });
    const tomatoListing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: tomatoLot.lotId,
      displayTitle: 'Fresh Nashik Grade-A Tomatoes',
      availableQuantity: 4500,
      unit: 'KG',
      minimumOrderQuantity: 10,
      expectedPriceInr: 40,
      priceUnit: 'PER_KG',
      pricingMode: 'FIXED',
      pickupLocationLabel: 'Niphad, Nashik',
      deliveryOption: 'LOCAL_DELIVERY_POSSIBLE',
      availableFromDate: '2026-04-12',
      availableUntilDate: '2027-04-12',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    tomatoListingId = tomatoListing.id;

    // Crop 2: Dry Sharbati Wheat (Non-perishable)
    const wheatCycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot2.plotId,
      cropName: 'Sharbati Wheat Grain',
      varietyOrSeedName: 'MP-306',
      cropCategory: 'CEREALS_MILLETS',
      season: 'RABI',
      sowingDate: '2025-11-15',
      expectedHarvestDate: '2026-03-20',
    });
    const wheatHarvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot2.plotId,
      cropCycleId: wheatCycle.cropCycleId,
      harvestDate: '2026-03-20',
      quantity: 5000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Sun-dried Sharbati Wheat',
    });
    const wheatLot = await apiClient.createProduceLot(farmerASession, {
      harvestId: wheatHarvest.harvestId,
      quantity: 5000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageType: 'WAREHOUSE',
      storageLocationName: 'Niphad Godown',
    });
    const wheatListing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: wheatLot.lotId,
      displayTitle: 'Dry Sharbati Wheat Grade-A',
      availableQuantity: 4500,
      unit: 'KG',
      minimumOrderQuantity: 10,
      expectedPriceInr: 50,
      priceUnit: 'PER_KG',
      pricingMode: 'FIXED',
      pickupLocationLabel: 'Niphad, Nashik',
      deliveryOption: 'LOCAL_DELIVERY_POSSIBLE',
      availableFromDate: '2026-03-25',
      availableUntilDate: '2027-03-25',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    wheatListingId = wheatListing.id;
  }, 90_000);

  afterAll(async () => {
    if (app) await app.close();
    if (tempPersistDir) rmSync(tempPersistDir, { recursive: true, force: true });
    process.env.SUBSCRIPTION_ADMIN_PHONES = prevSubAdminEnv;
    process.env.DISPUTE_ADMIN_PHONES = prevDisputeAdminEnv;
    process.env.LOGISTICS_ADMIN_PHONES = prevLogisticsAdminEnv;
    process.env.MARKETPLACE_FINANCE_ADMIN_PHONES = prevFinanceAdminEnv;
    process.env.MARKETPLACE_MODERATION_REQUIRED = prevModerationEnv;
    process.env.PAYMENT_LIVE_MODE_ENABLED = prevLivePayEnv;
    process.env.PAYOUT_LIVE_MODE_ENABLED = prevLivePayoutEnv;
  });

  // ==========================================================================
  // GC-17.1 REGRESSION: SUBSCRIPTION QUOTA CONSISTENCY
  // ==========================================================================
  it('GC-17.1: Sequential /current -> /usage returns exact FARMER_FREE limits (2/5/10/10/5/3) while un-enrolled legacy tenant retains legacy entitlements', async () => {
    const legacySession = await signInFarmer('+919820001888', 'Legacy Unenrolled Farmer');
    // Calling /usage WITHOUT /current must preserve legacy entitlements (10/100/100/200/100/25)
    const legacyUsage = await apiClient.getSubscriptionUsage(legacySession);
    const byKeyLegacy = Object.fromEntries(
      legacyUsage.items.map((i) => [i.metricCode, i.limit])
    );
    expect(legacyUsage.planCode).toBe('FREE_FARMER_STARTER');
    expect(byKeyLegacy.max_farms).toBe(10);
    expect(byKeyLegacy.max_parcels).toBe(100);
    expect(byKeyLegacy.max_plots).toBe(100);
    expect(byKeyLegacy.max_active_crop_cycles).toBe(200);
    expect(byKeyLegacy.max_marketplace_listings).toBe(100);
    expect(byKeyLegacy.max_worker_accounts).toBe(25);

    // Calling /current FIRST (matching the GC-17.1 SubscriptionManagementSection fix) -> /usage returns exact FARMER_FREE limits
    const freshSession = await signInFarmer('+919820001889', 'Fresh GC17 Farmer');
    const currentSub = await apiClient.getCurrentSubscription(freshSession);
    expect(currentSub.subscription.planCode).toBe('FARMER_FREE');
    const freshUsage = await apiClient.getSubscriptionUsage(freshSession);
    expect(freshUsage.planCode).toBe('FARMER_FREE');
    const byKeyFresh = Object.fromEntries(
      freshUsage.items.map((i) => [i.metricCode, i.limit])
    );
    expect(byKeyFresh.max_farms).toBe(2);
    expect(byKeyFresh.max_parcels).toBe(5);
    expect(byKeyFresh.max_plots).toBe(10);
    expect(byKeyFresh.max_active_crop_cycles).toBe(10);
    expect(byKeyFresh.max_marketplace_listings).toBe(5);
    expect(byKeyFresh.max_worker_accounts).toBe(3);
  });

  // ==========================================================================
  // GC-18 TEST 1: Health, Migration 0021 & Sandbox Flags
  // ==========================================================================
  it('1. Migration 0021 applied cleanly with sandbox payment/payout enforcement active', async () => {
    const health = await request(baseUrl)
      .get('/api/v1/health/persistence')
      .expect(200);
    expect(health.body.status).toBe('HEALTHY');
    expect(
      Number(health.body.migrationStatus.latestMigrationVersion)
    ).toBeGreaterThanOrEqual(21);
    expect(health.body.migrationStatus.appliedCount).toBeGreaterThanOrEqual(20);
    expect(process.env.PAYMENT_LIVE_MODE_ENABLED).toBe('false');
    expect(process.env.PAYOUT_LIVE_MODE_ENABLED).toBe('false');
  });

  // ==========================================================================
  // GC-18 TESTS 2-7: Dispute Creation, Idempotency, Ownership, Evidence, Farmer & Buyer Resolution + GC-10 Refund
  // ==========================================================================
  let mainDisputeId: string;
  let mainOrderId: string;
  let uploadedEvidenceId: string;
  let uploadedEvidenceDownloadPath: string;

  it('2-3. Buyer creates dispute with idempotency replay; non-owner buyer is blocked', async () => {
    const ord = await createOrderAtStage({
      listingId: tomatoListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 100,
      unitPriceInr: 40, // 4,000 INR = 400,000 paise
      confirmByFarmer: true,
      paySandbox: true,
      deliverShipment: true,
      tag: 'main-dispute',
    });
    mainOrderId = ord.orderId;

    // Non-owner Buyer 2 cannot open dispute on Buyer 1's order
    const forbiddenRes = await request(baseUrl)
      .post('/api/v1/disputes')
      .set(authHeaders(buyer2Session))
      .send({
        orderId: mainOrderId,
        disputeCategory: 'QUALITY_MISMATCH',
        title: 'Unauthorized dispute attempt',
        description: 'Should fail order ownership check',
      });
    expect([403, 404]).toContain(forbiddenRes.status);

    // Owner Buyer 1 opens dispute with idempotency key
    const created = await apiClient.createDispute(buyer1Session, {
      orderId: mainOrderId,
      disputeCategory: 'QUALITY_MISMATCH',
      title: '25 kg tomatoes bruised on arrival',
      description: 'Crates 4 and 5 had crushed tomatoes below Grade-A specification.',
      affectedQuantity: 25,
      affectedUnit: 'KG',
      requestedResolutionType: 'PARTIAL_REFUND',
      requestedRefundPaise: 100_000, // 1,000 INR
      idempotencyKey: 'gc18-disp-idem-001',
    });
    expect(created.dispute.disputeStatus).toBe('AWAITING_FARMER_RESPONSE');
    expect(created.dispute.requestedRefundPaise).toBe(100_000);
    expect(created.events.length).toBeGreaterThanOrEqual(1);
    mainDisputeId = created.dispute.id;

    // Idempotent replay returns exact same dispute without duplicate rows
    const replay = await apiClient.createDispute(buyer1Session, {
      orderId: mainOrderId,
      disputeCategory: 'QUALITY_MISMATCH',
      title: '25 kg tomatoes bruised on arrival',
      description: 'Crates 4 and 5 had crushed tomatoes below Grade-A specification.',
      requestedRefundPaise: 100_000,
      idempotencyKey: 'gc18-disp-idem-001',
    });
    expect(replay.dispute.id).toBe(mainDisputeId);
  });

  it('4-5. Private evidence upload validates MIME & size and restricts download to authorized parties only', async () => {
    // Reject unsupported executable MIME
    const badMime = await request(baseUrl)
      .post(`/api/v1/disputes/${mainDisputeId}/evidence`)
      .set(authHeaders(buyer1Session))
      .send({
        fileName: 'exploit.exe',
        mimeType: 'application/x-msdownload',
        contentBase64: Buffer.from('MZfake').toString('base64'),
      });
    expect(badMime.status).toBe(422);
    expect(badMime.body.errorCode).toBe('ERR_UNSUPPORTED_EVIDENCE_MIME');

    // Valid JPEG evidence upload by Buyer 1
    const ev = await apiClient.uploadDisputeEvidence(buyer1Session, mainDisputeId, {
      fileName: 'crate-damage.jpg',
      mimeType: 'image/jpeg',
      contentBase64: VALID_JPEG_BYTES.toString('base64'),
      evidencePurpose: 'DISPUTE_CLAIM',
      caption: 'Bruised tomatoes in crate 4',
    });
    expect(ev.originalFileName).toBe('crate-damage.jpg');
    expect(ev.downloadPath).toContain(`/api/v1/disputes/${mainDisputeId}/evidence/${ev.id}/download`);
    expect(ev.downloadPath).not.toMatch(/^https?:\/\//); // Zero public URLs
    uploadedEvidenceId = ev.id;
    uploadedEvidenceDownloadPath = ev.downloadPath;

    // Unauthenticated download blocked (401)
    await request(baseUrl).get(uploadedEvidenceDownloadPath).expect(401);

    // Unrelated third-party tenant blocked (403/404)
    const thirdParty = await request(baseUrl)
      .get(uploadedEvidenceDownloadPath)
      .set(authHeaders(farmerBSession));
    expect([403, 404]).toContain(thirdParty.status);

    // Authorized Buyer 1 & Farmer A can download exact binary
    const buyerDl = await request(baseUrl)
      .get(uploadedEvidenceDownloadPath)
      .set(authHeaders(buyer1Session))
      .expect(200);
    expect(Buffer.from(buyerDl.body).equals(VALID_JPEG_BYTES)).toBe(true);

    const farmerDl = await request(baseUrl)
      .get(uploadedEvidenceDownloadPath)
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(Buffer.from(farmerDl.body).equals(VALID_JPEG_BYTES)).toBe(true);
  });

  it('6-7. Worker RBAC denied; Farmer proposes partial resolution; Buyer accepts & links GC-10 sandbox refund', async () => {
    // Worker cannot respond to dispute on behalf of Farmer A
    const workerRes = await request(baseUrl)
      .post(`/api/v1/disputes/${mainDisputeId}/farmer-response`)
      .set(authHeaders(workerSession))
      .send({
        action: 'ACCEPT',
        message: 'Worker trying to accept',
      });
    expect(workerRes.status).toBe(403);

    // Farmer A proposes ₹800 partial refund (80,000 paise)
    const proposed = await apiClient.farmerRespondDispute(
      farmerASession,
      mainDisputeId,
      {
        action: 'PROPOSE_RESOLUTION',
        message: 'Offering ₹800 partial refund for bruised crates.',
        proposedResolutionType: 'PARTIAL_REFUND',
        proposedRefundPaise: 80_000,
      }
    );
    expect(['AWAITING_BUYER_RESPONSE', 'RESOLUTION_PROPOSED']).toContain(
      proposed.dispute.disputeStatus
    );
    expect(
      proposed.resolutions.some((r) => r.proposedRefundPaise === 80_000)
    ).toBe(true);

    // Buyer accepts proposal -> RESOLVED + linked GC-10 refund request created
    const accepted = await apiClient.buyerRespondDispute(
      buyer1Session,
      mainDisputeId,
      {
        action: 'ACCEPT_PROPOSAL',
        message: 'Agreed to ₹800 partial refund settlement.',
      }
    );
    expect(accepted.dispute.disputeStatus).toBe('RESOLVED');
    expect(accepted.dispute.approvedRefundPaise).toBe(80_000);
    expect(accepted.dispute.linkedRefundRequestId).toBeTruthy();
    expect(accepted.refundSummary.sandboxModeEnforced).toBe(true);

    // Invalid state transition: Farmer cannot respond again after RESOLVED
    const invalidTrans = await request(baseUrl)
      .post(`/api/v1/disputes/${mainDisputeId}/farmer-response`)
      .set(authHeaders(farmerASession))
      .send({
        action: 'CONTEST',
        message: 'Late contest after resolution',
      });
    expect([400, 409, 422]).toContain(invalidTrans.status);
  });

  // ==========================================================================
  // GC-18 TESTS 8-12: Perishable Return Policy, Rejection/Approval, GC-11 Return Pickup & POD Preserving Outbound POD
  // ==========================================================================
  it('8-12. Perishable produce blocks auto-approval; return pickup integrates GC-11 transporter (minimal data) while preserving original outbound POD; inspection triggers sandbox refund', async () => {
    const ord = await createOrderAtStage({
      listingId: tomatoListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 50,
      unitPriceInr: 40, // 2,000 INR = 200,000 paise
      confirmByFarmer: true,
      paySandbox: true,
      deliverShipment: true,
      tag: 'return-perishable',
    });

    // Verify dry wheat order classifies as NON_PERISHABLE_DRY
    const wheatOrd = await createOrderAtStage({
      listingId: wheatListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 40,
      unitPriceInr: 50,
      confirmByFarmer: true,
      paySandbox: true,
      deliverShipment: true,
      tag: 'return-dry-wheat',
    });
    const dryRet = await apiClient.createReturnRequest(buyer1Session, {
      orderId: wheatOrd.orderId,
      returnScope: 'PARTIAL',
      returnedQuantity: 10,
      unit: 'KG',
      reasonText: '2 sacks torn at seams during transit',
      pickupAddressLabel: 'APMC Vashi Warehouse B',
    });
    expect(dryRet.perishabilityTier).toBe('NON_PERISHABLE_DRY');
    expect(dryRet.isPerishableProduce).toBe(false);
    expect(dryRet.returnScope).toBe('PARTIAL');

    // Farmer rejects dry wheat return with mandatory reason
    const rejectedDry = await apiClient.decideReturnRequest(farmerASession, dryRet.id, {
      decision: 'REJECT',
      decisionReason: 'Outer jute stitching torn during unloading, grain unaffected.',
    });
    expect(rejectedDry.returnStatus).toBe('REJECTED');

    // Fresh Tomato return -> PERISHABLE_FRESH, autoApprovalBlocked=true, stays REQUESTED
    const freshRet = await apiClient.createReturnRequest(buyer1Session, {
      orderId: ord.orderId,
      returnScope: 'PARTIAL',
      returnedQuantity: 20,
      unit: 'KG',
      reasonText: '20 kg crates over-ripe on arrival',
      pickupAddressLabel: 'APMC Vashi Cold Room 2',
    });
    expect(freshRet.perishabilityTier).toBe('PERISHABLE_FRESH');
    expect(freshRet.isPerishableProduce).toBe(true);
    expect(freshRet.autoApprovalBlocked).toBe(true);
    expect(freshRet.returnStatus).toBe('REQUESTED');

    // Worker cannot approve return
    const workerRetRes = await request(baseUrl)
      .post(`/api/v1/returns/${freshRet.id}/decision`)
      .set(authHeaders(workerSession))
      .send({ decision: 'APPROVE', decisionReason: 'Worker unauthorized' });
    expect(workerRetRes.status).toBe(403);

    // Farmer approves fresh return with explicit reason
    const approvedRet = await apiClient.decideReturnRequest(farmerASession, freshRet.id, {
      decision: 'APPROVE',
      decisionReason: 'Evidence verified; approving partial return pickup for sorting.',
    });
    expect(approvedRet.returnStatus).toBe('APPROVED');

    // Schedule GC-11 return pickup assigning verified transporter
    const scheduled = await apiClient.scheduleReturnPickup(farmerASession, freshRet.id, {
      pickupAddressLabel: 'APMC Vashi Cold Room 2',
      returnDestinationLabel: 'Patil Krishi Estate Sorting Shed, Niphad',
      transporterProfileId,
      vehicleId: transporterVehicleId,
      scheduledPickupAt: futureIso(1),
    });
    expect(scheduled.returnStatus).toBe('PICKUP_SCHEDULED');
    expect(scheduled.transporterProfileId).toBe(transporterProfileId);

    // Transporter sees minimal pickup payload (no financial/farm operational leak)
    const pickupsRes = await apiClient.listTransporterReturnPickups(transporterSession);
    const mine = pickupsRes.pickups.find((p) => p.returnId === freshRet.id);
    expect(mine).toBeDefined();
    expect(mine?.pickupAddressLabel).toContain('APMC Vashi');
    expect((mine as unknown as Record<string, unknown>).approvedRefundPaise).toBeUndefined();

    // Transporter executes pickup -> transit -> return delivered with Return POD
    const picked = await apiClient.updateReturnLogistics(transporterSession, freshRet.id, {
      status: 'PICKED_UP',
      remarks: 'Loaded 20 kg return crates',
    });
    expect(picked.returnStatus).toBe('PICKED_UP');

    const transit = await apiClient.updateReturnLogistics(transporterSession, freshRet.id, {
      status: 'IN_TRANSIT',
      remarks: 'Heading back to Niphad',
    });
    expect(transit.returnStatus).toBe('IN_TRANSIT');

    const delivered = await apiClient.updateReturnLogistics(transporterSession, freshRet.id, {
      status: 'RETURN_DELIVERED',
      returnPodReference: 'Ramesh Patil',
      remarks: 'Handed over at farm gate',
    });
    expect(delivered.returnStatus).toBe('RETURN_DELIVERED');
    expect(delivered.returnPodReference).toBe('Ramesh Patil');

    // Verify original outbound delivery confirmation remains completely untouched!
    if (ord.deliveryConfirmationId) {
      const origPodCount = await dbService.withTenantTransaction(
        farmerASession.tenantId,
        async (tx) => {
          const r = await tx.query<{ cnt: string }>(
            `SELECT COUNT(*)::TEXT AS cnt FROM public.marketplace_delivery_confirmations WHERE id = $1::UUID`,
            [ord.deliveryConfirmationId]
          );
          return Number(r.rows[0]?.cnt ?? 0);
        }
      );
      expect(origPodCount).toBe(1);
    }

    // Farmer performs final inspection & triggers GC-10 sandbox partial refund (₹800 = 80,000 paise)
    const inspected = await apiClient.inspectReturnedProduce(farmerASession, freshRet.id, {
      inspectionStatus: 'PASSED_DISPOSE',
      dispositionAction: 'COMPOST_OR_DISPOSE',
      inspectionNotes: '20 kg crates bruised beyond resale; composted safely.',
      triggerRefundExecution: true,
      approvedRefundPaise: 80_000,
    });
    expect(inspected.returnStatus).toBe('COMPLETED');
    expect(inspected.linkedRefundRequestId).toBeTruthy();
  });

  // ==========================================================================
  // GC-18 TEST 13: Order Cancellation Policy Engine Across Stages
  // ==========================================================================
  it('13. Order cancellation policy allows pre-acceptance direct cancel, pre-dispatch partial cancel, and blocks post-dispatch/post-delivery direct cancellation', async () => {
    // Stage A: Pre-farmer acceptance -> direct buyer cancellation permitted
    const preAcceptOrd = await createOrderAtStage({
      listingId: wheatListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 20,
      unitPriceInr: 50,
      confirmByFarmer: false,
      paySandbox: false,
      tag: 'cancel-pre-accept',
    });
    const eligA = await apiClient.getOrderCancellationEligibility(
      buyer1Session,
      preAcceptOrd.orderId
    );
    expect(eligA.stageCategory).toBe('PRE_FARMER_ACCEPTANCE');
    expect(eligA.directCancellationAllowed).toBe(true);
    const resA = await apiClient.executePolicyOrderCancellation(
      buyer1Session,
      preAcceptOrd.orderId,
      {
        cancellationScope: 'FULL',
        reason: 'Changed procurement schedule before farmer acceptance.',
      }
    );
    expect(resA.requestStatus).toBe('APPROVED');
    expect(resA.orderStatus).toBe('CANCELLED');

    // Stage B: Post-acceptance pre-dispatch -> safe partial cancellation allowed
    const preDispatchOrd = await createOrderAtStage({
      listingId: wheatListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 100,
      unitPriceInr: 50,
      confirmByFarmer: true,
      paySandbox: false,
      tag: 'cancel-pre-dispatch-partial',
    });
    const eligB = await apiClient.getOrderCancellationEligibility(
      farmerASession,
      preDispatchOrd.orderId
    );
    expect(eligB.stageCategory).toBe('POST_ACCEPTANCE_PRE_DISPATCH');
    expect(eligB.partialCancellationAllowed).toBe(true);
    const resB = await apiClient.executePolicyOrderCancellation(
      farmerASession,
      preDispatchOrd.orderId,
      {
        cancellationScope: 'PARTIAL',
        cancelledQuantity: 30,
        reason: 'Buyer reduced pre-dispatch lot by 30 kg.',
      }
    );
    expect(resB.requestStatus).toBe('APPROVED');
    expect(resB.cancellationScope).toBe('PARTIAL');
    expect(resB.cancelledQuantity).toBe(30);

    // Stage C: In-transit -> direct cancellation blocked
    const inTransitOrd = await createOrderAtStage({
      listingId: wheatListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 30,
      unitPriceInr: 50,
      confirmByFarmer: true,
      paySandbox: true,
      dispatchShipment: true,
      deliverShipment: false,
      tag: 'cancel-in-transit',
    });
    const eligC = await apiClient.getOrderCancellationEligibility(
      buyer1Session,
      inTransitOrd.orderId
    );
    expect(eligC.stageCategory).toBe('IN_TRANSIT_OR_DISPATCHED');
    expect(eligC.directCancellationAllowed).toBe(false);
    expect(eligC.disputeOrReturnRequired).toBe(true);

    const blockedC = await request(baseUrl)
      .post(`/api/v1/orders/${inTransitOrd.orderId}/policy-cancel`)
      .set(authHeaders(buyer1Session))
      .send({ cancellationScope: 'FULL', reason: 'Trying to cancel mid-transit' });
    expect(blockedC.status).toBe(409);
  });

  // ==========================================================================
  // GC-18 TESTS 14-16: Platform Admin Console, Financial Guards (Unpaid / Over-refund / Sandbox Execution)
  // ==========================================================================
  it('14-16. Platform Admin console enforces strict 403 for non-admins, blocks unpaid/over-refunds, executes sandbox GC-10 refunds, and closes cases', async () => {
    // Non-admin farmer, buyer, worker, transporter MUST get 403 on admin endpoints
    for (const nonAdmin of [farmerASession, buyer1Session, workerSession, transporterSession]) {
      const r = await request(baseUrl)
        .get('/api/v1/admin/disputes')
        .set(authHeaders(nonAdmin));
      expect(r.status).toBe(403);
    }

    // Create unpaid order dispute to verify ERR_REFUND_REQUIRES_CONFIRMED_PAYMENT
    const unpaidOrd = await createOrderAtStage({
      listingId: wheatListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 20,
      unitPriceInr: 50,
      confirmByFarmer: true,
      paySandbox: false,
      tag: 'unpaid-refund-guard',
    });
    const unpaidDisp = await apiClient.createDispute(buyer1Session, {
      orderId: unpaidOrd.orderId,
      disputeCategory: 'PAYMENT_OR_BILLING_ISSUE',
      title: 'Claiming refund on unpaid order',
      description: 'Testing unpaid refund block',
      requestedRefundPaise: 50_000,
    });
    const unpaidDecision = await request(baseUrl)
      .post(`/api/v1/admin/disputes/${unpaidDisp.dispute.id}/decide`)
      .set(authHeaders(adminSession))
      .send({
        decision: 'RESOLVE',
        resolutionType: 'PARTIAL_REFUND',
        approvedRefundPaise: 50_000,
        decisionNotes: 'Should fail because no confirmed payment exists',
        executeRefundImmediately: true,
      });
    expect(unpaidDecision.status).toBe(409);
    expect(unpaidDecision.body.errorCode).toBe('ERR_REFUND_REQUIRES_CONFIRMED_PAYMENT');

    // Create paid order dispute (1,000 INR = 100,000 paise) -> escalate -> test over-refund block -> admin resolves with sandbox refund -> close
    const paidOrd = await createOrderAtStage({
      listingId: tomatoListingId,
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 25,
      unitPriceInr: 40, // 1,000 INR = 100,000 paise
      confirmByFarmer: true,
      paySandbox: true,
      deliverShipment: true,
      tag: 'admin-escalation',
    });
    const escDisp = await apiClient.createDispute(buyer1Session, {
      orderId: paidOrd.orderId,
      disputeCategory: 'QUANTITY_SHORTAGE',
      title: 'Short weight by 5 kg',
      description: 'Weighbridge slip shows 20 kg delivered instead of 25 kg.',
      requestedRefundPaise: 20_000,
    });
    await apiClient.buyerRespondDispute(buyer1Session, escDisp.dispute.id, {
      action: 'ESCALATE',
      message: 'Escalating for administrative review.',
      escalationReason: 'Need weighbridge verification.',
    });

    // Admin queue & SLA monitor
    const queue = await apiClient.adminListDisputes(adminSession, {
      status: 'ESCALATED',
    });
    expect(queue.disputes.some((i) => i.id === escDisp.dispute.id)).toBe(true);
    expect(queue.slaSummary.escalatedDisputes).toBeGreaterThanOrEqual(1);

    // Admin requests info
    const infoReq = await apiClient.adminRequestDisputeInfo(adminSession, escDisp.dispute.id, {
      targetParty: 'FARMER',
      message: 'Please share farm dispatch weight receipt.',
    });
    expect(infoReq.dispute.disputeStatus).toBe('AWAITING_FARMER_RESPONSE');

    // Over-refund (> 100,000 paise paid) MUST be rejected!
    const overRef = await request(baseUrl)
      .post(`/api/v1/admin/disputes/${escDisp.dispute.id}/decide`)
      .set(authHeaders(adminSession))
      .send({
        decision: 'RESOLVE',
        resolutionType: 'FULL_REFUND',
        approvedRefundPaise: 150_000,
        decisionNotes: 'Attempting over-refund above paid amount',
        executeRefundImmediately: true,
      });
    expect(overRef.status).toBe(409);
    expect(overRef.body.errorCode).toBe('ERR_OVER_REFUND_REJECTED');

    // Valid Admin decision with immediate sandbox GC-10 refund execution
    const decided = await apiClient.adminDecideDispute(adminSession, escDisp.dispute.id, {
      decision: 'RESOLVE',
      resolutionType: 'PARTIAL_REFUND',
      approvedRefundPaise: 20_000, // ₹200
      decisionNotes: 'Weighbridge slip confirmed 5 kg shortage; approving ₹200 refund.',
      executeRefundImmediately: true,
    });
    expect(decided.dispute.disputeStatus).toBe('RESOLVED');
    expect(decided.dispute.approvedRefundPaise).toBe(20_000);
    expect(['PARTIALLY_REFUNDED', 'COMPLETED', 'REFUNDED']).toContain(
      decided.refundSummary.linkedRefundStatus
    );
    expect(decided.refundSummary.sandboxModeEnforced).toBe(true);

    // Close dispute
    const closed = await apiClient.adminCloseDispute(adminSession, escDisp.dispute.id, {
      closingNotes: 'Sandbox refund completed and verified.',
    });
    expect(closed.dispute.disputeStatus).toBe('CLOSED');
  });

  // ==========================================================================
  // GC-18 TESTS 17-22: Multi-Tenant RLS, Immutable Triggers, Trilingual Notifications, GC-17 Downgrade Compatibility, SSR
  // ==========================================================================
  it('17-22. Enforces tenant RLS isolation, immutable event triggers, trilingual notifications, GC-17 downgrade compatibility, and EN/HI/MR SSR rendering', async () => {
    // 17. Unrelated Farmer B cannot view Buyer 1 / Farmer A dispute
    const leakRes = await request(baseUrl)
      .get(`/api/v1/disputes/${mainDisputeId}`)
      .set(authHeaders(farmerBSession));
    expect([403, 404]).toContain(leakRes.status);

    // 18. Immutable audit controls (least-privilege grants + immutable triggers) block UPDATE and DELETE on marketplace_dispute_events
    await expect(
      dbService.withTenantTransaction(farmerASession.tenantId, async (tx) => {
        await tx.query(
          `UPDATE public.marketplace_dispute_events SET reason_text = 'tampered' WHERE dispute_id = $1::UUID`,
          [mainDisputeId]
        );
      })
    ).rejects.toThrow(/immutable|permission denied/i);

    await expect(
      dbService.withTenantTransaction(farmerASession.tenantId, async (tx) => {
        await tx.query(
          `DELETE FROM public.marketplace_dispute_events WHERE dispute_id = $1::UUID`,
          [mainDisputeId]
        );
      })
    ).rejects.toThrow(/immutable|permission denied/i);

    // 19. Trilingual (en/hi/mr) in-app notifications emitted for Farmer A
    const notifRows = await dbService.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) => {
        const r = await tx.query<{
          notification_type: string;
          localized_title_json: Record<string, string>;
          localized_body_json: Record<string, string>;
        }>(
          `SELECT notification_type, localized_title_json, localized_body_json
           FROM public.in_app_notifications
           WHERE notification_type LIKE 'DISPUTE_%' OR notification_type LIKE 'RETURN_%'
           LIMIT 5`
        );
        return r.rows;
      }
    );
    expect(notifRows.length).toBeGreaterThan(0);
    expect(notifRows[0].localized_title_json.en).toBeTruthy();
    expect(notifRows[0].localized_title_json.hi).toBeTruthy();
    expect(notifRows[0].localized_title_json.mr).toBeTruthy();

    // 20. GC-17 compatibility: Farmer A on FARMER_FREE can still read disputes without any subscription block
    await apiClient.getCurrentSubscription(farmerASession);
    const myDisputes = await apiClient.listMyDisputes(farmerASession);
    expect(myDisputes.disputes.some((d) => d.id === mainDisputeId)).toBe(true);

    // 21. Frontend SSR rendering in English, Hindi, and Marathi
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(DisputesReturnsSection, {
          session: farmerASession,
          apiClient,
          locale: loc,
        })
      );
      expect(html).toContain('gc18-disputes-returns-section');
      expect(html).toContain('PAYMENT_LIVE_MODE_ENABLED=false');
    }
  });
});
