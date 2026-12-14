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
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { CommercialHubPanel } from '../../src/frontend/components/CommerceRfqOrdersSection';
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

const KG_MILLI = 1_000_000;

describe('GC-09 — KrishiSetu RFQ, Quotations, Negotiation & Order Management', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  // Farmer A (Owns 1,000 KG Red Onion Produce Lot + Listing; also 500 KG Grape Lot + Listing)
  let farmerASession: ActiveFarmerSession;
  let farmerAFarmId: string;
  let farmerAPlotId: string;
  let farmerACropCycleId: string;
  let farmerAHarvestId: string;
  let onionLotId: string;
  let onionListingId: string;
  let grapeLotId: string;
  let grapeListingId: string;

  // Farmer B (Unrelated farmer tenant for cross-tenant isolation tests)
  let farmerBSession: ActiveFarmerSession;

  // Buyer 1 & Buyer 2 (Two independent buyer tenants)
  let buyer1Session: ActiveFarmerSession;
  let buyer1ProfileId: string;
  let buyer2Session: ActiveFarmerSession;
  let buyer2ProfileId: string;

  // Track created entities across tests & restart persistence check
  let persistedRfqId: string;
  let persistedQuotationId: string;
  let persistedOrderId: string;
  let persistedOrderRef: string;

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

  let previousModerationEnv: string | undefined;

  beforeAll(async () => {
    previousModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    tempPersistDir = mkdtempSync(join(tmpdir(), 'ks-gc09-persist-'));
    pgliteDataDir = join(tempPersistDir, 'pglite-data');
    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    // 1. Farmer A: Farm -> Parcel -> Plot -> Crop Cycle -> Harvest -> Produce Lots -> Published Listings
    farmerASession = await signInFarmerWithOtp(
      '+919822900001',
      'Ramesh Tukaram Patil'
    );
    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Sahyadri Onion Estate',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      declaredAreaHectares: 4.5,
    });
    farmerAFarmId = farm.farmId;

    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farm.farmId,
      parcelName: 'Gat 42 East',
      surveyOrGatNumber: '42/1',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Pimpalgaon Baswant',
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
      plotName: 'Plot A - Red Onion',
      declaredAreaHectares: 0.75,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.2281, 20.1431],
            [74.2289, 20.1431],
            [74.2289, 20.1439],
            [74.2281, 20.1439],
            [74.2281, 20.1431],
          ],
        ],
      },
    });
    farmerAPlotId = plot.plotId;

    const cycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Red Onion',
      varietyOrSeedName: 'Bhima Super',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-06-01',
      expectedHarvestDate: '2026-10-15',
    });
    farmerACropCycleId = cycle.cropCycleId;

    const harvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      harvestDate: '2026-10-15',
      quantity: 1200,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Main rabi red onion harvest',
    });
    farmerAHarvestId = harvest.harvestId;

    const onionLot = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvest.harvestId,
      quantity: 1000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Pimpalgaon Ventilated Chawl',
    });
    onionLotId = onionLot.lotId;

    const onionListing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: onionLot.lotId,
      displayTitle: 'Fresh Nashik Red Onion Grade A',
      availableQuantity: 1000,
      unit: 'KG',
      minimumOrderQuantity: 100,
      pricingMode: 'NEGOTIABLE',
      expectedPriceInr: 26,
      priceUnit: 'PER_KG',
      deliveryOption: 'LOCAL_DELIVERY_POSSIBLE',
      pickupLocationLabel: 'Pimpalgaon Baswant, Nashik',
      availableFromDate: '2026-10-16',
      availableUntilDate: '2027-03-31',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    onionListingId = onionListing.id;

    // Second harvest & lot (500 KG Green Grapes) for concurrency race test
    const grapeHarvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      harvestDate: '2026-10-20',
      quantity: 600,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Export grade Thompson Seedless first picking',
    });
    const grapeLot = await apiClient.createProduceLot(farmerASession, {
      harvestId: grapeHarvest.harvestId,
      quantity: 500,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Cold Storage Bay 2',
    });
    grapeLotId = grapeLot.lotId;
    const grapeListing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: grapeLot.lotId,
      displayTitle: 'Export Quality Thompson Seedless Grapes',
      availableQuantity: 500,
      unit: 'KG',
      minimumOrderQuantity: 50,
      pricingMode: 'NEGOTIABLE',
      expectedPriceInr: 85,
      priceUnit: 'PER_KG',
      deliveryOption: 'FARM_GATE_PICKUP',
      pickupLocationLabel: 'Niphad Cold Storage, Nashik',
      availableFromDate: '2026-10-21',
      availableUntilDate: '2027-03-31',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    grapeListingId = grapeListing.id;

    // 2. Farmer B (Unrelated)
    farmerBSession = await signInFarmerWithOtp(
      '+919822900002',
      'Suresh Deshmukh'
    );

    // 3. Buyer 1 & Buyer 2
    const b1 = await registerBuyerWithOtp({
      phoneE164: '+919822900011',
      fullName: 'Vikram Joshi',
      businessName: 'Joshi Agro Traders',
      districtName: 'Mumbai',
    });
    buyer1Session = b1.session;
    buyer1ProfileId = b1.profileId;

    const b2 = await registerBuyerWithOtp({
      phoneE164: '+919822900012',
      fullName: 'Meera Kulkarni',
      businessName: 'Deccan Fresh Mart',
      districtName: 'Pune',
    });
    buyer2Session = b2.session;
    buyer2ProfileId = b2.profileId;
  }, 60_000);

  afterAll(async () => {
    if (previousModerationEnv === undefined) {
      delete process.env.MARKETPLACE_MODERATION_REQUIRED;
    } else {
      process.env.MARKETPLACE_MODERATION_REQUIRED = previousModerationEnv;
    }
    if (app) {
      await app.close();
    }
    if (tempPersistDir) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
  });

  it('Tests 1-2: Buyer creates RFQ (no stock reserved), draft delete & open cancel work, Farmer views incoming RFQ', async () => {
    // Draft RFQ creation + delete
    const draftRfq = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 150,
      unit: 'KG',
      targetPriceInr: 24,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'Draft quote inquiry for 150 kg red onions',
      saveAsDraft: true,
    });
    expect(draftRfq.rfqStatus).toBe('DRAFT');
    const delRes = await apiClient.deleteDraftRfq(buyer1Session, draftRfq.id);
    expect(delRes.deleted).toBe(true);

    // Validation: requesting more than available (1000 KG) is blocked
    await request(app.getHttpServer())
      .post('/api/v1/rfqs')
      .set(authHeaders(buyer1Session))
      .send({
        listingId: onionListingId,
        buyerProfileId: buyer1ProfileId,
        requiredQuantity: 1500,
        unit: 'KG',
        deliveryPreference: 'FARM_GATE_PICKUP',
        buyerMessage: 'Requesting 1500 kg exceeding lot stock',
      })
      .expect(422);

    // Open RFQ creation with client idempotency key
    const openRfq = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 400,
      unit: 'KG',
      targetPriceInr: 24.5,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'LOCAL_DELIVERY_POSSIBLE',
      deliveryLocationLabel: 'Vashi APMC, Navi Mumbai',
      preferredFulfilmentDate: '2026-12-20',
      buyerMessage: 'Need well-cured Grade A onions in 50kg mesh bags',
      clientRfqId: 'rfq-idemp-001',
    });
    expect(openRfq.rfqStatus).toBe('OPEN');
    expect(openRfq.rfqCode).toMatch(/^RFQ-[A-F0-9]{6}$/);
    expect(openRfq.farmId).toBe(farmerAFarmId);
    expect(openRfq.produceLotId).toBe(onionLotId);
    persistedRfqId = openRfq.id;

    // Duplicate clientRfqId replays idempotently
    const replayRfq = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 400,
      unit: 'KG',
      deliveryPreference: 'LOCAL_DELIVERY_POSSIBLE',
      buyerMessage: 'Need well-cured Grade A onions in 50kg mesh bags',
      clientRfqId: 'rfq-idemp-001',
    });
    expect(replayRfq.id).toBe(openRfq.id);

    // Creating RFQ MUST NOT reserve inventory
    const invAfterRfq = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    expect(invAfterRfq.reservedBaseMilli).toBe(0);
    expect(invAfterRfq.availableUnreservedBaseMilli).toBe(1000 * KG_MILLI);

    // Farmer A sees the incoming RFQ
    const farmerRfqs = await apiClient.listRfqs(farmerASession, {
      role: 'FARMER',
    });
    expect(farmerRfqs.items.some((r) => r.id === openRfq.id)).toBe(true);

    // Cancel an open RFQ cleanly
    const tempCancelRfq = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 200,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'Temporary RFQ to verify cancellation',
    });
    const cancelledRfq = await apiClient.cancelRfq(buyer1Session, tempCancelRfq.id, {
      reason: 'Changed procurement schedule',
    });
    expect(cancelledRfq.rfqStatus).toBe('CANCELLED');
  });

  it('Tests 3-6: Farmer creates quotation (exact decimal INR, no auto-GST), Buyer counteroffers, Farmer revises/counteroffers, immutable version history preserved', async () => {
    // Farmer creates and sends v1 quotation: 400 KG * 25.50 = 10,200.00 + 800.00 delivery + 150.25 crate charge = 11,150.25 (NO automatic GST!)
    const q1 = await apiClient.createQuotation(farmerASession, {
      rfqId: persistedRfqId,
      offeredQuantity: 400,
      unit: 'KG',
      unitPriceInr: 25.5,
      priceBasis: 'PER_KG',
      deliveryChargesInr: 800,
      taxOrOtherChargesInr: 150.25,
      taxOrOtherChargesLabel: 'Mesh bag packing',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
      expectedFulfilmentDate: '2026-12-20',
      validUntilIso: futureIso(5),
      farmerRemarks: 'Freshly cured Grade A Bhima Super',
      clientQuotationId: 'qtn-v1-001',
    });
    expect(q1.quotationStatus).toBe('SENT');
    expect(q1.currentVersionNumber).toBe(1);
    expect(q1.subtotalInr).toBe(10200);
    expect(q1.deliveryChargesInr).toBe(800);
    expect(q1.taxOrOtherChargesInr).toBe(150.25);
    expect(q1.totalValueInr).toBe(11150.25);
    expect(q1.versions.length).toBe(1);

    // Buyer submits counteroffer (v2): 400 KG @ 24.75 + 600 delivery = 10,500.00
    const q2 = await apiClient.submitCounteroffer(buyer1Session, q1.id, {
      offeredQuantity: 400,
      unit: 'KG',
      unitPriceInr: 24.75,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
      deliveryChargesInr: 600,
      taxOrOtherChargesInr: 0,
      remarks: 'Can confirm immediately at Rs 24.75/kg with Rs 600 transport',
    });
    expect(q2.quotationStatus).toBe('COUNTERED');
    expect(q2.currentVersionNumber).toBe(2);
    expect(q2.lastProposedByRole).toBe('BUYER');
    expect(q2.totalValueInr).toBe(10500);
    expect(q2.versions.length).toBe(2);

    // Buyer cannot accept their own counteroffer before Farmer responds!
    await request(app.getHttpServer())
      .post(`/api/v1/quotations/${q1.id}/accept`)
      .set(authHeaders(buyer1Session))
      .send({ clientAcceptanceId: 'bad-self-accept' })
      .expect(409);

    // Farmer submits counteroffer (v3): 400 KG @ 25.00 + 600 delivery = 10,600.00
    const q3 = await apiClient.submitCounteroffer(farmerASession, q1.id, {
      offeredQuantity: 400,
      unit: 'KG',
      unitPriceInr: 25,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
      deliveryChargesInr: 600,
      taxOrOtherChargesInr: 0,
      validUntilIso: futureIso(5),
      remarks: 'Final rate Rs 25/kg including mesh bags',
    });
    expect(q3.quotationStatus).toBe('COUNTERED');
    expect(q3.currentVersionNumber).toBe(3);
    expect(q3.lastProposedByRole).toBe('FARMER');
    expect(q3.totalValueInr).toBe(10600);

    // Farmer revises before acceptance (v4): 400 KG @ 25.00 + 500 delivery = 10,500.00
    const q4 = await apiClient.reviseQuotation(farmerASession, q1.id, {
      offeredQuantity: 400,
      unit: 'KG',
      unitPriceInr: 25,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
      deliveryChargesInr: 500,
      taxOrOtherChargesInr: 0,
      remarks: 'Reduced delivery charge to Rs 500',
    });
    expect(q4.currentVersionNumber).toBe(4);
    expect(q4.totalValueInr).toBe(10500);

    // Verify ALL 4 immutable versions and audit trail remain intact!
    const detail = await apiClient.getQuotationDetail(buyer1Session, q1.id);
    expect(detail.versions.map((v) => v.versionNumber)).toEqual([1, 2, 3, 4]);
    expect(detail.versions[0].totalValueInr).toBe(11150.25);
    expect(detail.versions[1].totalValueInr).toBe(10500);
    expect(detail.versions[2].totalValueInr).toBe(10600);
    expect(detail.versions[3].totalValueInr).toBe(10500);
    expect(detail.negotiationEvents.length).toBeGreaterThanOrEqual(4);
    persistedQuotationId = q1.id;
  });

  it('Test 7: Expired, withdrawn, and rejected quotations cannot be accepted', async () => {
    // 1. Withdrawn quotation
    const rfqW = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 100,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'RFQ for withdrawn quotation check',
    });
    const qW = await apiClient.createQuotation(farmerASession, {
      rfqId: rfqW.id,
      offeredQuantity: 100,
      unit: 'KG',
      unitPriceInr: 26,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(3),
    });
    const withdrawn = await apiClient.withdrawQuotation(farmerASession, qW.id, {
      reason: 'Need to re-grade batch',
    });
    expect(withdrawn.quotationStatus).toBe('WITHDRAWN');
    await request(app.getHttpServer())
      .post(`/api/v1/quotations/${qW.id}/accept`)
      .set(authHeaders(buyer1Session))
      .send({ clientAcceptanceId: 'acc-withdrawn' })
      .expect(409);

    // 2. Rejected quotation
    const rfqR = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 100,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'RFQ for rejected quotation check',
    });
    const qR = await apiClient.createQuotation(farmerASession, {
      rfqId: rfqR.id,
      offeredQuantity: 100,
      unit: 'KG',
      unitPriceInr: 30,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(3),
    });
    const rejected = await apiClient.rejectQuotation(buyer1Session, qR.id, {
      reason: 'Price above budget',
    });
    expect(rejected.quotationStatus).toBe('REJECTED');
    await request(app.getHttpServer())
      .post(`/api/v1/quotations/${qR.id}/accept`)
      .set(authHeaders(buyer1Session))
      .send({ clientAcceptanceId: 'acc-rejected' })
      .expect(409);

    // 3. Expired quotation (backdate valid_until directly in DB to simulate elapsed time)
    const rfqE = await apiClient.createRfq(buyer1Session, {
      listingId: onionListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 100,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'RFQ for expired quotation check',
    });
    const qE = await apiClient.createQuotation(farmerASession, {
      rfqId: rfqE.id,
      offeredQuantity: 100,
      unit: 'KG',
      unitPriceInr: 25,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(1),
    });
    const db = app.get(DatabaseFoundationService);
    await db.withTenantTransaction(farmerASession.tenantId, async (client) => {
      await client.query(
        `UPDATE public.marketplace_quotations
         SET valid_until = clock_timestamp() - interval '2 hours'
         WHERE id = $1`,
        [qE.id]
      );
    });
    await request(app.getHttpServer())
      .post(`/api/v1/quotations/${qE.id}/accept`)
      .set(authHeaders(buyer1Session))
      .send({ clientAcceptanceId: 'acc-expired' })
      .expect((res) => expect([409, 422]).toContain(res.status));
  });

  it('Tests 8, 11, 13, 14: Accepting quotation creates 1 order (idempotent even concurrently), reserves partial qty, never deducts physical harvested Produce Lot', async () => {
    const [ordA, ordB] = await Promise.all([
      apiClient.acceptQuotationAndCreateOrder(buyer1Session, persistedQuotationId, {
        clientAcceptanceId: 'accept-idemp-order-1',
        buyerComment: 'Confirmed order for 400 KG onions',
      }),
      apiClient.acceptQuotationAndCreateOrder(buyer1Session, persistedQuotationId, {
        clientAcceptanceId: 'accept-idemp-order-1',
        buyerComment: 'Confirmed order for 400 KG onions',
      }),
    ]);

    expect(ordA.id).toBe(ordB.id);
    expect(ordA.orderReference).toMatch(/^ORD-\d{4}-[A-F0-9]{6}$/);
    expect(ordA.orderStatus).toBe('PENDING_FARMER_CONFIRMATION');
    expect(ordA.quantity).toBe(400);
    expect(ordA.totalOrderValueInr).toBe(10500);
    expect(ordA.traceability.produceLotId).toBe(onionLotId);
    expect(ordA.traceability.farmId).toBe(farmerAFarmId);
    expect(ordA.traceability.plotId).toBe(farmerAPlotId);
    expect(ordA.traceability.harvestId).toBe(farmerAHarvestId);
    expect(ordA.reservation?.reservationStatus).toBe('RESERVED');

    // Repeating with a different clientAcceptanceId for the SAME quotation STILL returns the same order (1 order per quotation!)
    const replayDiffKey = await apiClient.acceptQuotationAndCreateOrder(
      buyer1Session,
      persistedQuotationId,
      {
        clientAcceptanceId: 'accept-different-key-retry',
      }
    );
    expect(replayDiffKey.idempotentReplay).toBe(true);
    expect(replayDiffKey.id).toBe(ordA.id);

    persistedOrderId = ordA.id;
    persistedOrderRef = ordA.orderReference;

    // Partial order (400 / 1000 KG): reserved=400, available=600
    const inv = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    expect(inv.listingCapacityBaseMilli).toBe(1000 * KG_MILLI);
    expect(inv.reservedBaseMilli).toBe(400 * KG_MILLI);
    expect(inv.confirmedBaseMilli).toBe(0);
    expect(inv.fulfilledBaseMilli).toBe(0);
    expect(inv.availableUnreservedBaseMilli).toBe(600 * KG_MILLI);

    // Physical harvested Produce Lot quantity MUST NOT be deducted!
    const lots = await apiClient.listProduceLots(farmerASession, {
      farmId: farmerAFarmId,
    });
    const physicalOnionLot = lots.items.find((l) => l.lotId === onionLotId);
    expect(physicalOnionLot?.quantity).toBe(1000);
  });

  it('Tests 9 & 10: Two concurrent buyers cannot oversell the same 500 KG Grape Produce Lot (1 succeeds, 1 blocked with 409, zero negative stock)', async () => {
    const rfqB1 = await apiClient.createRfq(buyer1Session, {
      listingId: grapeListingId,
      buyerProfileId: buyer1ProfileId,
      requiredQuantity: 350,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'Buyer 1 requesting 350 KG Thompson grapes',
    });
    const rfqB2 = await apiClient.createRfq(buyer2Session, {
      listingId: grapeListingId,
      buyerProfileId: buyer2ProfileId,
      requiredQuantity: 350,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'Buyer 2 requesting 350 KG Thompson grapes',
    });

    const qB1 = await apiClient.createQuotation(farmerASession, {
      rfqId: rfqB1.id,
      offeredQuantity: 350,
      unit: 'KG',
      unitPriceInr: 85,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(4),
    });
    const qB2 = await apiClient.createQuotation(farmerASession, {
      rfqId: rfqB2.id,
      offeredQuantity: 350,
      unit: 'KG',
      unitPriceInr: 85,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(4),
    });

    // RACE! Both buyers accept simultaneously
    const outcomes = await Promise.allSettled([
      apiClient.acceptQuotationAndCreateOrder(buyer1Session, qB1.id, {
        clientAcceptanceId: 'race-buyer-1',
      }),
      apiClient.acceptQuotationAndCreateOrder(buyer2Session, qB2.id, {
        clientAcceptanceId: 'race-buyer-2',
      }),
    ]);

    const succeeded = outcomes.filter((o) => o.status === 'fulfilled');
    const failed = outcomes.filter((o) => o.status === 'rejected');
    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    const failureReason = (failed[0] as PromiseRejectedResult).reason;
    expect(failureReason.status).toBe(409);
    expect(failureReason.errorCode).toBe('ERR_INSUFFICIENT_AVAILABLE_INVENTORY');

    // Verify exact inventory math: 350 reserved, 150 available, NEVER negative
    const grapeInv = await apiClient.getListingInventorySummary(
      farmerASession,
      grapeListingId
    );
    expect(grapeInv.listingCapacityBaseMilli).toBe(500 * KG_MILLI);
    expect(grapeInv.reservedBaseMilli).toBe(350 * KG_MILLI);
    expect(grapeInv.availableUnreservedBaseMilli).toBe(150 * KG_MILLI);
  });

  it('Tests 12, 15, 20: Multiple orders on one lot reconcile accurately; full order lifecycle; exact-once inventory release on cancellation; post-dispatch requires dispute; invalid transitions blocked', async () => {
    // 1. Farmer confirms Buyer 1's 400 KG Onion Order (RESERVED -> CONFIRMED)
    const confirmedOrder1 = await apiClient.confirmOrder(
      farmerASession,
      persistedOrderId,
      { notes: 'Confirmed, starting grading and bagging' }
    );
    expect(confirmedOrder1.orderStatus).toBe('CONFIRMED');
    expect(confirmedOrder1.reservation?.reservationStatus).toBe('CONFIRMED');

    // Unauthorized/arbitrary transition CONFIRMED -> COMPLETED must be rejected!
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${persistedOrderId}/status`)
      .set(authHeaders(farmerASession))
      .send({ targetStatus: 'COMPLETED' })
      .expect(409);

    // 2. Buyer 2 places a second valid order for 600 KG of the SAME Onion Lot (fills remaining 600 KG!)
    const rfq2 = await apiClient.createRfq(buyer2Session, {
      listingId: onionListingId,
      buyerProfileId: buyer2ProfileId,
      requiredQuantity: 600,
      unit: 'KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      buyerMessage: 'Buyer 2 purchasing remaining 600 kg red onions',
    });
    const qtn2 = await apiClient.createQuotation(farmerASession, {
      rfqId: rfq2.id,
      offeredQuantity: 600,
      unit: 'KG',
      unitPriceInr: 25.5,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIso(4),
    });
    const ord2 = await apiClient.acceptQuotationAndCreateOrder(
      buyer2Session,
      qtn2.id,
      { clientAcceptanceId: 'onion-order-2' }
    );
    expect(ord2.orderStatus).toBe('PENDING_FARMER_CONFIRMATION');

    const invFull = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    expect(invFull.confirmedBaseMilli).toBe(400 * KG_MILLI);
    expect(invFull.reservedBaseMilli).toBe(600 * KG_MILLI);
    expect(invFull.availableUnreservedBaseMilli).toBe(0);

    // 3. Farmer confirms Order 2, then Buyer 2 requests cancellation, Farmer approves -> inventory released EXACTLY ONCE!
    await apiClient.confirmOrder(farmerASession, ord2.id, {});
    const afterReq = await apiClient.requestOrExecuteOrderCancellation(
      buyer2Session,
      ord2.id,
      { reason: 'Cold storage unavailable this week' }
    );
    expect(afterReq.orderStatus).toBe('CONFIRMED'); // Requires farmer approval!
    const pendingReq = afterReq.cancellationRequests.find(
      (r) => r.requestStatus === 'PENDING'
    );
    expect(pendingReq).toBeDefined();

    const approvedCancel = await apiClient.decideOrderCancellationRequest(
      farmerASession,
      ord2.id,
      pendingReq!.id,
      { decision: 'APPROVE', decisionNotes: 'Approved, releasing 600 KG back to sale' }
    );
    expect(approvedCancel.orderStatus).toBe('CANCELLED');
    expect(approvedCancel.reservation?.reservationStatus).toBe('RELEASED');

    // Retry cancellation directly to confirm EXACT-ONCE inventory release (no double release!)
    const retryCancelRes = await request(app.getHttpServer())
      .post(`/api/v1/orders/${ord2.id}/cancellations`)
      .set(authHeaders(farmerASession))
      .send({ reason: 'Duplicate cancel retry' });
    expect([200, 409]).toContain(retryCancelRes.status);

    const invAfterRelease = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    expect(invAfterRelease.confirmedBaseMilli).toBe(400 * KG_MILLI);
    expect(invAfterRelease.reservedBaseMilli).toBe(0);
    expect(invAfterRelease.availableUnreservedBaseMilli).toBe(600 * KG_MILLI);

    // 4. Advance Order 1 through full fulfillment lifecycle: CONFIRMED -> PROCESSING -> READY_FOR_PICKUP -> DISPATCHED -> DELIVERED -> COMPLETED
    const proc = await apiClient.advanceOrderStatus(farmerASession, persistedOrderId, {
      targetStatus: 'PROCESSING',
      notes: 'Grading completed',
    });
    expect(proc.orderStatus).toBe('PROCESSING');

    const ready = await apiClient.advanceOrderStatus(farmerASession, persistedOrderId, {
      targetStatus: 'READY_FOR_PICKUP',
    });
    expect(ready.orderStatus).toBe('READY_FOR_PICKUP');

    const disp = await apiClient.advanceOrderStatus(farmerASession, persistedOrderId, {
      targetStatus: 'DISPATCHED',
      notes: 'Loaded onto truck MH-15-AB-1234',
    });
    expect(disp.orderStatus).toBe('DISPATCHED');

    // Post-dispatch silent cancellation MUST be blocked -> requires dispute workflow!
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${persistedOrderId}/cancellations`)
      .set(authHeaders(farmerASession))
      .send({ reason: 'Attempt silent cancel after dispatch' })
      .expect(409);

    // Buyer marks DELIVERED, then COMPLETED
    const deliv = await apiClient.advanceOrderStatus(buyer1Session, persistedOrderId, {
      targetStatus: 'DELIVERED',
      notes: 'Received 400 KG at Vashi APMC',
    });
    expect(deliv.orderStatus).toBe('DELIVERED');
    expect(deliv.reservation?.reservationStatus).toBe('FULFILLED');

    const comp = await apiClient.advanceOrderStatus(buyer1Session, persistedOrderId, {
      targetStatus: 'COMPLETED',
    });
    expect(comp.orderStatus).toBe('COMPLETED');

    const invFulfilled = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    expect(invFulfilled.confirmedBaseMilli).toBe(0);
    expect(invFulfilled.fulfilledBaseMilli).toBe(400 * KG_MILLI);
    expect(invFulfilled.availableUnreservedBaseMilli).toBe(600 * KG_MILLI);

    // Physical Produce Lot harvested quantity is STILL 1,000 KG (preserved untouched!)
    const lots = await apiClient.listProduceLots(farmerASession, {
      farmId: farmerAFarmId,
    });
    expect(lots.items.find((l) => l.lotId === onionLotId)?.quantity).toBe(1000);
  });

  it('Tests 16-21: Fault injection rollback consistency, RBAC & cross-tenant isolation, and immutable audit trail', async () => {
    // 1. Fault injection: attempting acceptance with a non-existent valid UUIDv4 quotationId leaves inventory unchanged
    const beforeInv = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    await request(app.getHttpServer())
      .post('/api/v1/quotations/11111111-1111-4111-8111-111111111199/accept')
      .set(authHeaders(buyer1Session))
      .send({ clientAcceptanceId: 'fault-test-01' })
      .expect(404);
    const afterInv = await apiClient.getListingInventorySummary(
      farmerASession,
      onionListingId
    );
    expect(afterInv.availableUnreservedBaseMilli).toBe(
      beforeInv.availableUnreservedBaseMilli
    );

    // 2. Buyer cannot modify farmer listings (403)
    await request(app.getHttpServer())
      .patch(`/api/v1/marketplace/listings/${onionListingId}`)
      .set(authHeaders(buyer1Session))
      .send({ expectedPriceInr: 1 })
      .expect((res) => expect([403, 404]).toContain(res.status));

    // 3. Farmer B (unrelated tenant) cannot view or act on Farmer A's RFQ, Quotation, or Order (403/404)
    const orderDetail = await apiClient.getOrderDetail(
      farmerASession,
      persistedOrderId
    );
    await request(app.getHttpServer())
      .get(`/api/v1/rfqs/${orderDetail.rfqId}`)
      .set(authHeaders(farmerBSession))
      .expect((res) => expect([403, 404]).toContain(res.status));

    await request(app.getHttpServer())
      .get(`/api/v1/quotations/${orderDetail.quotationId}`)
      .set(authHeaders(farmerBSession))
      .expect((res) => expect([403, 404]).toContain(res.status));

    await request(app.getHttpServer())
      .get(`/api/v1/orders/${persistedOrderId}`)
      .set(authHeaders(farmerBSession))
      .expect((res) => expect([403, 404]).toContain(res.status));

    // 4. Buyer 2 (unrelated buyer) cannot access Buyer 1's order or quotation
    await request(app.getHttpServer())
      .get(`/api/v1/orders/${persistedOrderId}`)
      .set(authHeaders(buyer2Session))
      .expect((res) => expect([403, 404]).toContain(res.status));

    // 5. Buyer 1 cannot confirm a farmer order (only owning farmer can confirm)
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${persistedOrderId}/confirm`)
      .set(authHeaders(buyer1Session))
      .send({})
      .expect(403);

    // 6. Immutable audit trail check (Order History + Notifications)
    expect(orderDetail.history.length).toBeGreaterThanOrEqual(6);
    expect(orderDetail.history[0].toStatus).toBe('PENDING_FARMER_CONFIRMATION');
    expect(orderDetail.history[orderDetail.history.length - 1].toStatus).toBe(
      'COMPLETED'
    );

    const farmerNotifs = await apiClient.listNotifications(farmerASession);
    expect(
      farmerNotifs.items.some((n) => n.notificationType === 'RFQ_CREATED')
    ).toBe(true);
    expect(
      farmerNotifs.items.some(
        (n) => n.notificationType === 'ORDER_AWAITING_CONFIRMATION'
      )
    ).toBe(true);

    const buyerNotifs = await apiClient.listNotifications(buyer1Session);
    expect(
      buyerNotifs.items.some((n) => n.notificationType === 'QUOTATION_RECEIVED')
    ).toBe(true);
    expect(
      buyerNotifs.items.some((n) => n.notificationType === 'ORDER_CONFIRMED')
    ).toBe(true);
  });

  it('Tests 22 & UI SSR: Backend restart preserves orders/reservations/quotation history, snapshot covers all 9 GC-09 tables, and EN/HI/MR UI renders cleanly', async () => {
    const gc09Tables = [
      'marketplace_rfqs',
      'marketplace_quotations',
      'marketplace_quotation_versions',
      'marketplace_negotiation_events',
      'marketplace_orders',
      'marketplace_order_line_items',
      'produce_inventory_reservations',
      'marketplace_order_cancellation_requests',
      'marketplace_order_history',
    ] as const;
    for (const tbl of gc09Tables) {
      expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain(tbl);
    }

    // Verify trilingual SSR rendering (EN, HI, MR)
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const htmlBuyer = renderToStaticMarkup(
        React.createElement(CommercialHubPanel, {
          role: 'BUYER',
          session: buyer1Session,
          apiClient,
          locale: loc,
          t: FARMER_TRANSLATIONS[loc],
          buyerProfileId: buyer1ProfileId,
        })
      );
      expect(htmlBuyer).toContain('buyer-commerce-hub');
      expect(htmlBuyer).toContain(FARMER_TRANSLATIONS[loc].commerceMyRfqsTab);

      const htmlFarmer = renderToStaticMarkup(
        React.createElement(CommercialHubPanel, {
          role: 'FARMER',
          session: farmerASession,
          apiClient,
          locale: loc,
          t: FARMER_TRANSLATIONS[loc],
        })
      );
      expect(htmlFarmer).toContain('farmer-commerce-hub');
      expect(htmlFarmer).toContain(
        FARMER_TRANSLATIONS[loc].commerceIncomingRfqsTab
      );
    }

    // Restart backend completely against the same PGLite data dir and verify persistence!
    await app.close();
    const restarted = await bootApp();
    app = restarted.instance;
    baseUrl = restarted.url;
    apiClient = restarted.client;

    const health = await request(app.getHttpServer())
      .get('/api/v1/health/persistence')
      .expect(200);
    expect(health.body.status).toBe('HEALTHY');
    expect(
      Number(health.body.operationalIntegrityChecks.migrationVersion)
    ).toBeGreaterThanOrEqual(13);

    const persistedOrder = await apiClient.getOrderDetail(
      buyer1Session,
      persistedOrderId
    );
    expect(persistedOrder.orderReference).toBe(persistedOrderRef);
    expect(persistedOrder.orderStatus).toBe('COMPLETED');
    expect(persistedOrder.history.length).toBeGreaterThanOrEqual(6);

    const persistedQtn = await apiClient.getQuotationDetail(
      farmerASession,
      persistedQuotationId
    );
    expect(persistedQtn.versions.length).toBe(4);
    expect(persistedQtn.quotationStatus).toBe('ACCEPTED');
  });
});
