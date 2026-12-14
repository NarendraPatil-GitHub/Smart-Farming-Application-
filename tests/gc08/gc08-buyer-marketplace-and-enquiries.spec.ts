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
import {
  BuyerMarketplaceWorkspace,
  EnableBuyerModeModal,
  FarmerIncomingEnquiriesPanel,
  InAppNotificationBell,
} from '../../src/frontend/components/BuyerMarketplaceSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';

const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function buildSyntheticMp4Buffer(payloadSize = 4096): Buffer {
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    0x00, 0x00, 0x02, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x32,
  ]);
  const moov = Buffer.from([
    0x00, 0x00, 0x00, 0x10, 0x6d, 0x6f, 0x6f, 0x76, 0x00, 0x00, 0x00, 0x08,
    0x66, 0x72, 0x65, 0x65,
  ]);
  const mdatTotalLen = 8 + payloadSize;
  const mdatHeader = Buffer.alloc(8);
  mdatHeader.writeUInt32BE(mdatTotalLen, 0);
  mdatHeader.write('mdat', 4, 'ascii');
  const mdatPayload = Buffer.alloc(payloadSize);
  for (let i = 0; i < payloadSize; i += 1) {
    mdatPayload[i] = (i * 31 + 7) & 0xff;
  }
  return Buffer.concat([ftyp, moov, mdatHeader, mdatPayload]);
}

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

describe('GC-08 — KrishiSetu Buyer Registration, Marketplace Discovery & Enquiry Foundation', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  // Farmer A (Nashik, MH — Certified/Verified Organic Onions + Draft + Paused)
  let farmerASession: ActiveFarmerSession;
  let farmerAFarmId: string;
  let farmerALot1Id: string;
  let farmerALot2Id: string;
  let farmerAPublishedListingId: string;
  let farmerAPublishedPhotoId: string;
  let farmerAPublishedVideoId: string;
  let farmerADraftListingId: string;
  let farmerAPausedListingId: string;

  // Farmer B (Pune, MH — Farmer-Declared Mangoes)
  let farmerBSession: ActiveFarmerSession;
  let farmerBPublishedListingId: string;

  // Buyer A (Wholesaler, Nashik, MH — Business profile + Secondary Retailer profile)
  let buyerASession: ActiveFarmerSession;
  let buyerAPrimaryProfileId: string;
  let buyerASecondaryProfileId: string;

  // Buyer B (Individual, Bengaluru, KA — Cross-tenant isolation verification)
  let buyerBSession: ActiveFarmerSession;
  let buyerBProfileId: string;

  // Shared enquiry IDs across lifecycle tests
  let mainEnquiryId: string;
  let declineEnquiryId: string;
  let cancelEnquiryId: string;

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
      BUYER_ENQUIRY_RATE_LIMIT_PER_HOUR: '30',
      ...extraEnv,
    });
    await instance.init();
    const server = await instance.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;
    return {
      instance,
      url,
      client: new KrishiSetuApiClient(url),
    };
  }

  async function signInFarmerWithOtp(
    phoneE164: string,
    farmerName: string,
    locale: 'en' | 'hi' | 'mr' = 'en'
  ): Promise<ActiveFarmerSession> {
    const challenge = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale: locale,
    });
    expect(challenge.devTestOtpCode).toMatch(/^\d{6}$/);
    const verified = await apiClient.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164,
      otpCode: challenge.devTestOtpCode!,
      farmerName,
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: locale,
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  async function registerBuyerWithOtp(params: {
    phoneE164: string;
    fullName: string;
    buyerType:
      | 'INDIVIDUAL'
      | 'RETAILER'
      | 'WHOLESALER'
      | 'FOOD_PROCESSOR'
      | 'EXPORTER'
      | 'RESTAURANT_HOTEL'
      | 'INSTITUTIONAL_BUYER'
      | 'OTHER';
    businessName?: string;
    gstinOrRegNumber?: string;
    email?: string;
    stateName: string;
    districtName: string;
    talukaOrCity: string;
    preferredLocale?: 'en' | 'hi' | 'mr';
  }) {
    const locale = params.preferredLocale ?? 'en';
    const otpRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/auth/otp/request')
      .set('x-locale', locale)
      .send({ phoneE164: params.phoneE164, preferredLocale: locale })
      .expect(200);

    // Non-enumerating generic OTP acknowledgement
    expect(otpRes.body.challengeId).toBeTruthy();
    expect(otpRes.body.genericStatus).toBeTruthy();
    expect(otpRes.body.message).toBeTruthy();
    const otpCode = otpRes.body.demoOtpCode;
    expect(otpCode).toMatch(/^\d{6}$/);

    const regRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/auth/register')
      .set('x-locale', locale)
      .send({
        challengeId: otpRes.body.challengeId,
        phoneE164: params.phoneE164,
        otpCode,
        fullName: params.fullName,
        buyerType: params.buyerType,
        businessName: params.businessName,
        gstinOrRegNumber: params.gstinOrRegNumber,
        email: params.email,
        stateName: params.stateName,
        districtName: params.districtName,
        talukaOrCity: params.talukaOrCity,
        preferredLocale: locale,
      })
      .expect(200);

    return {
      raw: regRes.body,
      session: mapAuthSessionDtoToActiveSession(regRes.body.session),
    };
  }

  async function seedFarmerFarmAndLot(params: {
    session: ActiveFarmerSession;
    farmName: string;
    stateCode: string;
    districtName: string;
    talukaName: string;
    villageName: string;
    cropName: string;
    variety: string;
    cropCategory:
      | 'VEGETABLES_HORTICULTURE'
      | 'FRUITS_ORCHARD'
      | 'CEREALS_MILLETS'
      | 'PULSES_OILSEEDS'
      | 'CASH_CROPS_SPICES'
      | 'FODDER_OTHER';
    lotQtyQuintal: number;
    verifiedParcel?: boolean;
  }) {
    const farm = await apiClient.createFarm(params.session, {
      farmName: params.farmName,
      stateCode: params.stateCode,
      districtName: params.districtName,
      talukaName: params.talukaName,
      villageName: params.villageName,
      declaredAreaHectares: 5.0,
    });
    const farmId = farm.farmId;

    const parcel = await apiClient.createParcel(params.session, {
      farmId,
      parcelName: `${params.farmName} Parcel 1`,
      surveyOrGatNumber: '808/A',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: params.villageName,
      talukaName: params.talukaName,
      districtName: params.districtName,
      stateCode: params.stateCode,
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
    const parcelId = parcel.parcelId;

    if (params.verifiedParcel) {
      const db = app.get(DatabaseFoundationService);
      await db.withTenantTransaction(params.session.tenantId, async (tx) => {
        await tx.query(
          `UPDATE public.land_parcels
           SET registry_verification_level = 'DOCUMENTARY_EVIDENCE_ATTACHED'
           WHERE tenant_id = $1 AND id = $2`,
          [params.session.tenantId, parcelId]
        );
      });
    }

    const plot = await apiClient.createPlot(params.session, {
      farmId,
      parcelId,
      plotName: 'Plot North-1',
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
    const plotId = plot.plotId;

    const cycle = await apiClient.createCropCycle(params.session, {
      farmId,
      plotId,
      cropName: params.cropName,
      varietyOrSeedName: params.variety,
      cropCategory: params.cropCategory,
      season: 'RABI',
      sowingDate: '2026-08-01',
      expectedHarvestDate: '2026-11-20',
    });
    const cropCycleId = cycle.cropCycleId;

    const harvest = await apiClient.createHarvest(params.session, {
      farmId,
      plotId,
      cropCycleId,
      harvestDate: '2026-11-22',
      quantity: params.lotQtyQuintal + 20,
      unit: 'QUINTAL',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Freshly harvested batch',
    });
    const harvestId = harvest.harvestId;

    const lot = await apiClient.createProduceLot(params.session, {
      harvestId,
      quantity: params.lotQtyQuintal,
      unit: 'QUINTAL',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Clean graded lot',
    });

    return {
      farmId,
      parcelId,
      plotId,
      cropCycleId,
      harvestId,
      lotId: lot.lotId,
    };
  }

  let previousModerationEnv: string | undefined;

  beforeAll(async () => {
    previousModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc08-storage-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc08-pglite-'));
    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;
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
    rmSync(tempPersistDir, { recursive: true, force: true });
    rmSync(pgliteDataDir, { recursive: true, force: true });
  }, 30_000);

  it('1. Buyer registration (Individual & Business), duplicate identity prevention, and strict role isolation', async () => {
    // 1a. Register Buyer A as WHOLESALER (business name + GSTIN)
    const regA = await registerBuyerWithOtp({
      phoneE164: '+919876508001',
      fullName: 'Ramesh Agarwal',
      buyerType: 'WHOLESALER',
      businessName: 'Agarwal Agro Traders Pvt Ltd',
      gstinOrRegNumber: '27AABCA1234F1Z5',
      email: 'procurement@agarwalagro.in',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      talukaOrCity: 'Nashik City',
      preferredLocale: 'en',
    });
    buyerASession = regA.session;
    buyerAPrimaryProfileId = regA.raw.buyerProfile.id;

    expect(buyerASession.primaryRole).toBe('BUYER');
    expect(regA.raw.buyerProfile.publicDisplayId).toMatch(/-BYR-/);
    expect(regA.raw.buyerProfile.buyerType).toBe('WHOLESALER');
    expect(regA.raw.buyerProfile.businessName).toBe(
      'Agarwal Agro Traders Pvt Ltd'
    );
    expect(regA.raw.buyerProfile.verificationStatus).toBe(
      'PENDING_VERIFICATION'
    );
    expect(regA.raw.hasBuyerWorkspace).toBe(true);
    expect(regA.raw.hasFarmerWorkspace).toBe(false);
    expect(regA.raw.session.authorizedFarms).toEqual([]);
    expect(regA.raw.session.activeWorkspace.membershipRole).toBe('BUYER');

    // 1b. Register Buyer B as INDIVIDUAL (no GSTIN required)
    const regB = await registerBuyerWithOtp({
      phoneE164: '+919876508002',
      fullName: 'Kavita Deshmukh',
      buyerType: 'INDIVIDUAL',
      stateName: 'Karnataka',
      districtName: 'Bengaluru Urban',
      talukaOrCity: 'Bengaluru',
      preferredLocale: 'hi',
    });
    buyerBSession = regB.session;
    buyerBProfileId = regB.raw.buyerProfile.id;
    expect(regB.raw.buyerProfile.buyerType).toBe('INDIVIDUAL');
    expect(regB.raw.buyerProfile.verificationStatus).toBe('UNVERIFIED');

    // 1c. Re-signing in with Buyer A's phone MUST reuse the single user_identities row (zero duplicate identities)
    const reSignInA = await registerBuyerWithOtp({
      phoneE164: '+919876508001',
      fullName: 'Ramesh Agarwal',
      buyerType: 'WHOLESALER',
      businessName: 'Agarwal Agro Traders Pvt Ltd',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      talukaOrCity: 'Nashik City',
    });
    expect(reSignInA.session.tenantId).toBe(buyerASession.tenantId);
    expect(reSignInA.raw.buyerProfile.id).toBe(buyerAPrimaryProfileId);
    buyerASession = reSignInA.session;

    const db = app.get(DatabaseFoundationService);
    const idCountRes = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM public.user_identities WHERE phone_e164 = $1`,
      ['+919876508001']
    );
    expect(Number(idCountRes.rows[0]?.cnt)).toBe(1);

    // 1d. Strict Role Isolation: Buyer-only account MUST be blocked (403) from Farmer operational endpoints
    await request(app.getHttpServer())
      .post('/api/v1/farms')
      .set(authHeaders(buyerASession))
      .send({
        farmName: 'Unauthorized Buyer Farm',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        declaredAreaHectares: 2.0,
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/marketplace/enquiries/incoming')
      .set(authHeaders(buyerASession))
      .expect(403);
  }, 30_000);

  it('2. Multiple buyer profiles under one account, update, default switching & deactivation', async () => {
    // Create a second profile (RETAILER) under Buyer A's same account/tenant
    const secondRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/profiles')
      .set(authHeaders(buyerASession))
      .send({
        fullName: 'Ramesh Agarwal - Pune Retail',
        buyerType: 'RETAILER',
        businessName: 'FreshMart Pune',
        stateName: 'Maharashtra',
        districtName: 'Pune',
        talukaOrCity: 'Haveli',
        preferredLocale: 'mr',
        setAsDefault: false,
      })
      .expect(201);
    buyerASecondaryProfileId = secondRes.body.id;
    expect(secondRes.body.publicDisplayId).toMatch(/-BYR-/);
    expect(secondRes.body.isDefault).toBe(false);

    // Update profile
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/buyer/profiles/${buyerASecondaryProfileId}`)
      .set(authHeaders(buyerASession))
      .send({
        businessName: 'FreshMart Pune Superstore',
        preferredProduceCategories: ['VEGETABLES', 'FRUITS'],
      })
      .expect(200);
    expect(patchRes.body.businessName).toBe('FreshMart Pune Superstore');
    expect(patchRes.body.preferredProduceCategories).toEqual([
      'VEGETABLES',
      'FRUITS',
    ]);

    // Switch default profile to secondary, then back to primary
    const setDefRes = await request(app.getHttpServer())
      .post(`/api/v1/buyer/profiles/${buyerASecondaryProfileId}/set-default`)
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(setDefRes.body.isDefault).toBe(true);

    const overviewRes = await request(app.getHttpServer())
      .get('/api/v1/buyer/profiles')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(overviewRes.body.profiles.length).toBe(2);
    expect(overviewRes.body.activeProfile.id).toBe(
      buyerASecondaryProfileId
    );

    // Switch default back to primary
    await request(app.getHttpServer())
      .post(`/api/v1/buyer/profiles/${buyerAPrimaryProfileId}/set-default`)
      .set(authHeaders(buyerASession))
      .expect(200);

    // Deactivate secondary profile
    const deactRes = await request(app.getHttpServer())
      .post(`/api/v1/buyer/profiles/${buyerASecondaryProfileId}/deactivate`)
      .set(authHeaders(buyerASession))
      .send({ reason: 'Consolidated into main Nashik wholesale desk' })
      .expect(200);
    expect(deactRes.body.profileStatus).toBe('DEACTIVATED');
    expect(deactRes.body.deactivatedAt).toBeTruthy();
  }, 20_000);

  it('3. Honest empty discovery home (zero fake listings), then genuine Farmer publishing & strict status visibility', async () => {
    // 3a. Before any farmer publishes produce, Buyer Home MUST return honest empty arrays
    const emptyHome = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/home')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(emptyHome.body.totalPublishedListings).toBe(0);
    expect(emptyHome.body.recentlyPublished).toEqual([]);
    expect(emptyHome.body.nearBuyerLocation).toEqual([]);
    expect(emptyHome.body.verifiedListings).toEqual([]);
    expect(emptyHome.body.categories.length).toBe(8);
    expect(
      emptyHome.body.categories.every((c: { count: number }) => c.count === 0)
    ).toBe(true);

    // 3b. Seed Farmer A (Nashik, verified parcel) and Farmer B (Pune, unverified parcel)
    farmerASession = await signInFarmerWithOtp(
      '+919823008101',
      'Suresh Patil',
      'mr'
    );
    const seedA1 = await seedFarmerFarmAndLot({
      session: farmerASession,
      farmName: 'Sahyadri Organic Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      cropName: 'Onion',
      variety: 'N-53 Red Organic',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      lotQtyQuintal: 25,
      verifiedParcel: true,
    });
    farmerAFarmId = seedA1.farmId;
    farmerALot1Id = seedA1.lotId;

    // Second produce lot for Farmer A (for Draft & Paused listings)
    const lot2 = await apiClient.createProduceLot(farmerASession, {
      harvestId: seedA1.harvestId,
      quantity: 15,
      unit: 'QUINTAL',
      qualityGrade: 'GRADE_B',
      qualityNotes: 'Secondary batch for draft/paused testing',
    });
    farmerALot2Id = lot2.lotId;

    // Listing A1: PUBLISHED with photo + MP4 video
    const listA1Res = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: farmerALot1Id,
        displayTitle: 'Fresh Certified Organic Red Onions',
        description: 'Sun-cured export quality Lasalgaon red onions.',
        availableQuantity: 20,
        unit: 'QUINTAL',
        minimumOrderQuantity: 2,
        minimumOrderUnit: 'QUINTAL',
        expectedPriceInr: 2400,
        priceUnit: 'PER_QUINTAL',
        pricingMode: 'NEGOTIABLE',
        qualityGrade: 'GRADE_A',
        qualityDeclarationType: 'VERIFIED_CERTIFIED',
        qualityNotes: 'NPOP organic certified batch.',
        availableFromDate: '2026-11-23',
        availableUntilDate: '2026-12-30',
        pickupLocationLabel: 'Lasalgaon, Niphad, Nashik',
        pickupStateName: 'Maharashtra',
        pickupDistrictName: 'Nashik',
        pickupTalukaName: 'Niphad',
        deliveryOption: 'FARM_GATE_PICKUP',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        numericConfirmationChecked: true,
      })
      .expect(201);
    farmerAPublishedListingId = listA1Res.body.id;

    // Upload 1 PNG photo + 1 MP4 video to Listing A1
    const photoUpload = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerAPublishedListingId}/media`)
      .set({
        ...authHeaders(farmerASession),
        'content-type': 'image/png',
        'x-file-name': encodeURIComponent('onions-crate.png'),
        'x-media-caption': encodeURIComponent('Red onion harvest crates'),
        'x-is-primary': 'true',
      })
      .send(VALID_PNG_BYTES)
      .expect(201);
    farmerAPublishedPhotoId = photoUpload.body.id;

    const mp4Buffer = buildSyntheticMp4Buffer(4096);
    const videoUpload = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerAPublishedListingId}/media`)
      .set({
        ...authHeaders(farmerASession),
        'content-type': 'video/mp4',
        'x-file-name': encodeURIComponent('onion-sorting.mp4'),
        'x-media-caption': encodeURIComponent('Sorting shed walkthrough'),
      })
      .send(mp4Buffer)
      .expect(201);
    farmerAPublishedVideoId = videoUpload.body.id;

    // Publish Listing A1
    const pubA1 = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerAPublishedListingId}/transition`)
      .set(authHeaders(farmerASession))
      .send({ action: 'PUBLISH', numericConfirmationChecked: true })
      .expect(200);
    expect(pubA1.body.listingStatus).toBe('PUBLISHED');

    // Listing A2: DRAFT (must NEVER be visible to buyers)
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: farmerALot2Id,
        displayTitle: 'Unpublished Draft Onion Batch',
        availableQuantity: 5,
        unit: 'QUINTAL',
        expectedPriceInr: 2000,
        priceUnit: 'PER_QUINTAL',
        pricingMode: 'FIXED',
        qualityGrade: 'GRADE_B',
        availableFromDate: '2026-11-26',
        pickupLocationLabel: 'Lasalgaon, Nashik',
        pickupStateName: 'Maharashtra',
        pickupDistrictName: 'Nashik',
        deliveryOption: 'FARM_GATE_PICKUP',
        numericConfirmationChecked: true,
      })
      .expect(201);
    farmerADraftListingId = draftRes.body.id;

    // Listing A3: Published then PAUSED (must NOT appear in discovery)
    const pausedCreate = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: farmerALot2Id,
        displayTitle: 'Paused Onion Lot',
        availableQuantity: 5,
        unit: 'QUINTAL',
        expectedPriceInr: 2100,
        priceUnit: 'PER_QUINTAL',
        pricingMode: 'FIXED',
        qualityGrade: 'GRADE_B',
        availableFromDate: '2026-11-26',
        pickupLocationLabel: 'Lasalgaon, Nashik',
        pickupStateName: 'Maharashtra',
        pickupDistrictName: 'Nashik',
        deliveryOption: 'FARM_GATE_PICKUP',
        numericConfirmationChecked: true,
      })
      .expect(201);
    farmerAPausedListingId = pausedCreate.body.id;
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerAPausedListingId}/transition`)
      .set(authHeaders(farmerASession))
      .send({ action: 'PUBLISH', numericConfirmationChecked: true })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerAPausedListingId}/transition`)
      .set(authHeaders(farmerASession))
      .send({ action: 'PAUSE', reason: 'Temporarily paused for test' })
      .expect(200);

    // Seed Farmer B (Pune, MH — Fruits, farmer-declared)
    farmerBSession = await signInFarmerWithOtp(
      '+919823008102',
      'Meena Kulkarni',
      'en'
    );
    const seedB = await seedFarmerFarmAndLot({
      session: farmerBSession,
      farmName: 'Deccan Mango Orchard',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Purandar',
      villageName: 'Saswad',
      cropName: 'Mango',
      variety: 'Ratnagiri Alphonso',
      cropCategory: 'FRUITS_ORCHARD',
      lotQtyQuintal: 10,
      verifiedParcel: false,
    });
    const listBRes = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerBSession))
      .send({
        produceLotId: seedB.lotId,
        displayTitle: 'Direct Farm Alphonso Mangoes',
        description: 'Naturally ripened orchard Alphonso mangoes.',
        availableQuantity: 8,
        unit: 'QUINTAL',
        minimumOrderQuantity: 1,
        minimumOrderUnit: 'QUINTAL',
        expectedPriceInr: 8500,
        priceUnit: 'PER_QUINTAL',
        pricingMode: 'FIXED',
        qualityGrade: 'EXPORT_GRADE',
        qualityDeclarationType: 'FARMER_SELF_DECLARED',
        availableFromDate: '2026-11-20',
        availableUntilDate: '2026-12-25',
        pickupLocationLabel: 'Saswad, Purandar, Pune',
        pickupStateName: 'Maharashtra',
        pickupDistrictName: 'Pune',
        pickupTalukaName: 'Purandar',
        deliveryOption: 'LOCAL_DELIVERY_POSSIBLE',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        numericConfirmationChecked: true,
      })
      .expect(201);
    farmerBPublishedListingId = listBRes.body.id;
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerBPublishedListingId}/transition`)
      .set(authHeaders(farmerBSession))
      .send({ action: 'PUBLISH', numericConfirmationChecked: true })
      .expect(200);

    // Verify Buyer Discovery returns ONLY the 2 published listings (never DRAFT or PAUSED)
    const homeAfter = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/home')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(homeAfter.body.totalPublishedListings).toBe(2);
    const homeIds = homeAfter.body.recentlyPublished.map((x: { id: string }) => x.id);
    expect(homeIds).toContain(farmerAPublishedListingId);
    expect(homeIds).toContain(farmerBPublishedListingId);
    expect(homeIds).not.toContain(farmerADraftListingId);
    expect(homeIds).not.toContain(farmerAPausedListingId);
    expect(homeAfter.body.verifiedListings.length).toBe(1);
    expect(homeAfter.body.verifiedListings[0].id).toBe(farmerAPublishedListingId);

    // Draft and paused listing details MUST return 404 to buyers
    await request(app.getHttpServer())
      .get(`/api/v1/buyer/marketplace/listings/${farmerADraftListingId}`)
      .set(authHeaders(buyerASession))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/buyer/marketplace/listings/${farmerAPausedListingId}`)
      .set(authHeaders(buyerASession))
      .expect(404);
  }, 45_000);

  it('4. Extended discovery search, filters, sorting, pagination, zero-PII detail, and authenticated media Range streaming', async () => {
    // 4a. Keyword + District + Verified filter
    const searchVerified = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/listings')
      .set(authHeaders(buyerASession))
      .query({
        search: 'Onion',
        district: 'Nashik',
        verifiedOnly: 'true',
      })
      .expect(200);
    expect(searchVerified.body.totalCount).toBe(1);
    expect(searchVerified.body.items[0].id).toBe(farmerAPublishedListingId);
    expect(searchVerified.body.items[0].isVerifiedListing).toBe(true);

    // 4b. Price range & Category filter (FRUITS)
    const searchFruits = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/listings')
      .set(authHeaders(buyerASession))
      .query({
        category: 'FRUITS',
        minPriceInr: '5000',
        maxPriceInr: '10000',
        qualityGrade: 'GRADE_A',
        availableOnDate: '2026-12-01',
      })
      .expect(200);
    expect(searchFruits.body.totalCount).toBe(1);
    expect(searchFruits.body.items[0].id).toBe(farmerBPublishedListingId);

    // 4c. Deterministic sorting (PRICE_ASC, PRICE_DESC, QTY_DESC, NEAREST) & Pagination
    const sortPriceAsc = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/listings')
      .set(authHeaders(buyerASession))
      .query({ sortBy: 'PRICE_ASC', limit: '1', offset: '0' })
      .expect(200);
    expect(sortPriceAsc.body.totalCount).toBe(2);
    expect(sortPriceAsc.body.hasMore).toBe(true);
    expect(sortPriceAsc.body.items[0].id).toBe(farmerAPublishedListingId);

    const sortPriceDesc = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/listings')
      .set(authHeaders(buyerASession))
      .query({ sortBy: 'PRICE_DESC' })
      .expect(200);
    expect(sortPriceDesc.body.items[0].id).toBe(farmerBPublishedListingId);

    // Buyer A is in Nashik -> NEAREST should put Nashik Onions first
    const sortNearest = await request(app.getHttpServer())
      .get('/api/v1/buyer/marketplace/listings')
      .set(authHeaders(buyerASession))
      .query({ sortBy: 'NEAREST' })
      .expect(200);
    expect(sortNearest.body.items[0].id).toBe(farmerAPublishedListingId);

    // 4d. Listing Detail: Traceability present & ZERO private farmer PII/internal identifiers
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/buyer/marketplace/listings/${farmerAPublishedListingId}`)
      .set(authHeaders(buyerASession))
      .expect(200);
    const detailBody = detailRes.body;
    expect(detailBody.traceability.farmPublicDisplayId).toMatch(/-FRM-/);
    expect(detailBody.traceability.plotPublicDisplayId).toMatch(/-PLT-/);
    expect(detailBody.traceability.harvestPublicDisplayId).toMatch(/-HRV-/);
    expect(detailBody.traceability.produceLotPublicDisplayId).toMatch(/-LOT-/);
    expect(detailBody.media.length).toBe(2);

    const serializedDetail = JSON.stringify(detailBody);
    expect(serializedDetail).not.toContain('+919823008101'); // Farmer A phone MUST NEVER leak
    expect(serializedDetail).not.toContain(farmerASession.tenantId);
    expect(serializedDetail).not.toContain(farmerASession.userId);
    expect(serializedDetail).not.toContain('storageObjectKey');
    expect(serializedDetail).not.toContain('scopedObjectKey');

    // 4e. Authenticated Buyer Media: Short-lived playback token + image fetch + MP4 HTTP 206 Range streaming
    const photoTokenRes = await request(app.getHttpServer())
      .post(
        `/api/v1/buyer/marketplace/listings/${farmerAPublishedListingId}/media/${farmerAPublishedPhotoId}/playback-token`
      )
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(photoTokenRes.body.playbackToken).toBeTruthy();
    expect(photoTokenRes.body.expiresInSeconds).toBeGreaterThan(0);

    const photoBytesRes = await request(app.getHttpServer())
      .get(photoTokenRes.body.contentUrl)
      .expect(200);
    expect(photoBytesRes.headers['content-type']).toContain('image/png');
    expect(Buffer.from(photoBytesRes.body).equals(VALID_PNG_BYTES)).toBe(true);

    const videoTokenRes = await request(app.getHttpServer())
      .post(
        `/api/v1/buyer/marketplace/listings/${farmerAPublishedListingId}/media/${farmerAPublishedVideoId}/playback-token`
      )
      .set(authHeaders(buyerASession))
      .expect(200);

    const rangeRes = await request(app.getHttpServer())
      .get(videoTokenRes.body.streamUrl)
      .set('Range', 'bytes=0-1023')
      .expect(206);
    expect(rangeRes.headers['content-type']).toContain('video/mp4');
    expect(rangeRes.headers['accept-ranges']).toBe('bytes');
    expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-1023\/\d+$/);
    expect(Number(rangeRes.headers['content-length'])).toBe(1024);

    // Tampered playback token MUST fail
    await request(app.getHttpServer())
      .get(
        `/api/v1/buyer/marketplace/listings/${farmerAPublishedListingId}/media/${farmerAPublishedVideoId}/stream?pt=tampered.token`
      )
      .expect(401);
  }, 30_000);

  it('5. Saved listings (favourites), idempotency, unavailable listing handling & removal', async () => {
    // Save Farmer A & Farmer B listings
    await request(app.getHttpServer())
      .post('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerAPublishedListingId,
        notes: 'Good Lasalgaon onion supplier',
      })
      .expect(201);

    // Duplicate save must be idempotent
    await request(app.getHttpServer())
      .post('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerAPublishedListingId,
        notes: 'Updated note',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .send({ listingId: farmerBPublishedListingId })
      .expect(201);

    const savedList = await request(app.getHttpServer())
      .get('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(savedList.body.items.length).toBe(2);
    expect(
      savedList.body.items.every(
        (item: { availabilityStatus: string }) =>
          item.availabilityStatus === 'AVAILABLE'
      )
    ).toBe(true);

    // Pause Farmer B listing temporarily and verify saved listings handles it gracefully
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerBPublishedListingId}/transition`)
      .set(authHeaders(farmerBSession))
      .send({ action: 'PAUSE', reason: 'Checking saved listing unavailable banner' })
      .expect(200);

    const savedAfterPause = await request(app.getHttpServer())
      .get('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .expect(200);
    const pausedSavedItem = savedAfterPause.body.items.find(
      (i: { listingId: string }) => i.listingId === farmerBPublishedListingId
    );
    expect(pausedSavedItem.availabilityStatus).toBe('UNAVAILABLE_PAUSED');

    // Re-publish Farmer B listing for later tests
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${farmerBPublishedListingId}/transition`)
      .set(authHeaders(farmerBSession))
      .send({ action: 'RESUME' })
      .expect(200);

    // Buyer B must NOT see Buyer A's saved listings (cross-tenant isolation)
    const buyerBSaved = await request(app.getHttpServer())
      .get('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerBSession))
      .expect(200);
    expect(buyerBSaved.body.items.length).toBe(0);

    // Remove saved Farmer B listing
    await request(app.getHttpServer())
      .delete(`/api/v1/buyer/saved-listings/${farmerBPublishedListingId}`)
      .set(authHeaders(buyerASession))
      .expect(200);

    const savedAfterRemove = await request(app.getHttpServer())
      .get('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(savedAfterRemove.body.items.length).toBe(1);
  }, 25_000);

  it('6. Buyer enquiries: validation, idempotency, zero inventory deduction, Farmer respond/decline, Buyer cancel, consent-gated phones & notifications', async () => {
    const db = app.get(DatabaseFoundationService);

    // Snapshot Farmer A listing & produce lot quantities BEFORE any enquiries
    const beforeListing = await db.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        tx.query<{
          available_quantity: string;
          normalized_base_milli: string;
          reserved_base_milli: string;
        }>(
          `SELECT available_quantity::TEXT, normalized_base_milli::TEXT, reserved_base_milli::TEXT
           FROM public.marketplace_produce_listings WHERE id = $1`,
          [farmerAPublishedListingId]
        )
    );
    const beforeLot = await db.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        tx.query<{ quantity: string; normalized_base_milli: string }>(
          `SELECT quantity::TEXT, normalized_base_milli::TEXT
           FROM public.produce_lots WHERE id = $1`,
          [farmerALot1Id]
        )
    );

    // 6a. Validation rejections: draft listing, qty <= 0, incompatible unit dimension, empty message
    const draftEnqRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerADraftListingId,
        requestedQuantity: 3,
        unit: 'QUINTAL',
        requestQuotationOnly: true,
        buyerMessage: 'Enquiring on draft',
      });
    expect([400, 404, 422]).toContain(draftEnqRes.status);

    const zeroQtyRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerAPublishedListingId,
        requestedQuantity: 0,
        unit: 'QUINTAL',
        requestQuotationOnly: true,
        buyerMessage: 'Invalid qty',
      });
    expect([400, 422]).toContain(zeroQtyRes.status);

    const wrongDimRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerAPublishedListingId,
        requestedQuantity: 5,
        unit: 'LITRE',
        requestQuotationOnly: true,
        buyerMessage: 'Wrong dimension',
      });
    expect([400, 422]).toContain(wrongDimRes.status);

    // 6b. Submit genuine enquiry WITHOUT buyer contact consent + with clientEnquiryId idempotency key
    const clientKey = 'GC08-IDEMP-ENQ-001';
    const enq1Res = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerAPublishedListingId,
        requestedQuantity: 5,
        unit: 'QUINTAL',
        expectedPriceInr: 2300,
        priceUnit: 'PER_QUINTAL',
        requestQuotationOnly: false,
        buyerMessage: 'Need 5 quintals Grade A organic onions for Nashik dispatch next week.',
        preferredContactMethod: 'PLATFORM_INQUIRY_ONLY',
        shareBuyerContactConsent: false,
        clientEnquiryId: clientKey,
      })
      .expect(201);
    mainEnquiryId = enq1Res.body.id;
    expect(enq1Res.body.publicDisplayId).toMatch(/-ENQ-/);
    expect(enq1Res.body.enquiryStatus).toBe('SUBMITTED');
    expect(enq1Res.body.counterparty.farmerPhoneE164).toBeNull(); // Farmer phone MUST NOT be exposed

    // Duplicate clientEnquiryId MUST return the exact same enquiry (idempotent)
    const enq1Dup = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerAPublishedListingId,
        requestedQuantity: 5,
        unit: 'QUINTAL',
        expectedPriceInr: 2300,
        priceUnit: 'PER_QUINTAL',
        requestQuotationOnly: false,
        buyerMessage: 'Duplicate retry',
        clientEnquiryId: clientKey,
      })
      .expect(201);
    expect(enq1Dup.body.id).toBe(mainEnquiryId);

    // 6c. Verify ZERO inventory / listing / produce lot deduction after enquiry
    const afterListing = await db.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        tx.query<{
          available_quantity: string;
          normalized_base_milli: string;
          reserved_base_milli: string;
        }>(
          `SELECT available_quantity::TEXT, normalized_base_milli::TEXT, reserved_base_milli::TEXT
           FROM public.marketplace_produce_listings WHERE id = $1`,
          [farmerAPublishedListingId]
        )
    );
    const afterLot = await db.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        tx.query<{ quantity: string; normalized_base_milli: string }>(
          `SELECT quantity::TEXT, normalized_base_milli::TEXT
           FROM public.produce_lots WHERE id = $1`,
          [farmerALot1Id]
        )
    );
    expect(afterListing.rows[0]).toEqual(beforeListing.rows[0]);
    expect(afterLot.rows[0]).toEqual(beforeLot.rows[0]);

    // 6d. Farmer A receives in-app notification (PII-free & trilingual)
    const farmerNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(farmerNotifs.body.unreadCount).toBeGreaterThanOrEqual(1);
    const newEnqNotif = farmerNotifs.body.items.find(
      (n: { notificationType: string; entityId: string }) =>
        n.notificationType === 'NEW_ENQUIRY_RECEIVED' &&
        n.entityId === mainEnquiryId
    );
    expect(newEnqNotif).toBeTruthy();
    expect(newEnqNotif.localizedTitle.en).toBeTruthy();
    expect(newEnqNotif.localizedTitle.hi).toBeTruthy();
    expect(newEnqNotif.localizedTitle.mr).toBeTruthy();
    expect(JSON.stringify(newEnqNotif)).not.toContain('+919876508001'); // No PII in notification

    // 6e. Cross-tenant isolation: Farmer B cannot view/respond to Farmer A's incoming enquiry
    await request(app.getHttpServer())
      .get(`/api/v1/marketplace/enquiries/incoming/${mainEnquiryId}`)
      .set(authHeaders(farmerBSession))
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/enquiries/incoming/${mainEnquiryId}/respond`)
      .set(authHeaders(farmerBSession))
      .send({ message: 'Unauthorized hijack' })
      .expect(404);

    // Cross-tenant isolation: Buyer B cannot view/cancel Buyer A's enquiry
    await request(app.getHttpServer())
      .get(`/api/v1/buyer/enquiries/${mainEnquiryId}`)
      .set(authHeaders(buyerBSession))
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/buyer/enquiries/${mainEnquiryId}/cancel`)
      .set(authHeaders(buyerBSession))
      .send({ reason: 'Unauthorized cancel' })
      .expect(404);

    // 6f. Farmer A views enquiry -> auto transitions SUBMITTED -> VIEWED; buyer phone STILL NULL (no consent)
    const farmerIncomingList = await request(app.getHttpServer())
      .get('/api/v1/marketplace/enquiries/incoming')
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(farmerIncomingList.body.items.length).toBeGreaterThanOrEqual(1);

    const farmerDetail = await request(app.getHttpServer())
      .get(`/api/v1/marketplace/enquiries/incoming/${mainEnquiryId}`)
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(farmerDetail.body.enquiryStatus).toBe('VIEWED');
    expect(farmerDetail.body.viewedAt).toBeTruthy();
    expect(farmerDetail.body.counterparty.buyerPhoneE164).toBeNull();
    expect(farmerDetail.body.counterparty.buyerEmail).toBeNull();

    // 6g. Farmer A responds with quote + explicit farmer contact consent -> RESPONDED
    const farmerReply = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/enquiries/incoming/${mainEnquiryId}/respond`)
      .set(authHeaders(farmerASession))
      .send({
        message: 'We can supply 5 quintals at Rs 2,350/quintal ready at Lasalgaon farm gate.',
        quotedPriceInr: 2350,
        quotedPriceUnit: 'PER_QUINTAL',
        availableQuantityNote: '5 quintals available for pickup this Friday',
        shareFarmerContactConsent: true,
      })
      .expect(200);
    expect(farmerReply.body.enquiryStatus).toBe('RESPONDED');
    expect(farmerReply.body.farmerContactConsentGranted).toBe(true);
    expect(farmerReply.body.responses.length).toBe(1);
    expect(farmerReply.body.responses[0].quotedPriceInr).toBe(2350);

    // Buyer A now sees farmer response AND consent-shared farmer phone
    const buyerDetailAfterReply = await request(app.getHttpServer())
      .get(`/api/v1/buyer/enquiries/${mainEnquiryId}`)
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(buyerDetailAfterReply.body.enquiryStatus).toBe('RESPONDED');
    expect(buyerDetailAfterReply.body.counterparty.farmerPhoneE164).toBe(
      '+919823008101'
    );

    // Buyer A receives notification & marks it read
    const buyerNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(buyerNotifs.body.unreadCount).toBeGreaterThanOrEqual(1);
    const respNotif = buyerNotifs.body.items.find(
      (n: { notificationType: string }) =>
        n.notificationType === 'FARMER_RESPONSE_RECEIVED'
    );
    expect(respNotif).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/api/v1/notifications/${respNotif.id}/read`)
      .set(authHeaders(buyerASession))
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/notifications/read-all')
      .set(authHeaders(farmerASession))
      .expect(200);
    const farmerNotifsAfterReadAll = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(farmerNotifsAfterReadAll.body.unreadCount).toBe(0);

    // 6h. Submit quotation-only enquiry WITH buyer contact consent -> Farmer declines
    const enq2 = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerBSession))
      .send({
        listingId: farmerAPublishedListingId,
        requestedQuantity: 2,
        unit: 'QUINTAL',
        requestQuotationOnly: true,
        buyerMessage: 'Please quote best price for Bengaluru delivery.',
        preferredContactMethod: 'PHONE_CALLBACK_REQUEST',
        shareBuyerContactConsent: true,
      })
      .expect(201);
    declineEnquiryId = enq2.body.id;

    // Farmer A CAN see Buyer B phone because buyer explicitly consented
    const farmerDetail2 = await request(app.getHttpServer())
      .get(`/api/v1/marketplace/enquiries/incoming/${declineEnquiryId}`)
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(farmerDetail2.body.counterparty.buyerPhoneE164).toBe('+919876508002');

    const declinedRes = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/enquiries/incoming/${declineEnquiryId}/decline`)
      .set(authHeaders(farmerASession))
      .send({ reason: 'We only support farm-gate pickup at Nashik.' })
      .expect(200);
    expect(declinedRes.body.enquiryStatus).toBe('DECLINED');

    // 6i. Buyer submits enquiry on Farmer B listing, then Buyer cancels it
    const enq3 = await request(app.getHttpServer())
      .post('/api/v1/buyer/enquiries')
      .set(authHeaders(buyerASession))
      .send({
        listingId: farmerBPublishedListingId,
        requestedQuantity: 2,
        unit: 'QUINTAL',
        requestQuotationOnly: true,
        buyerMessage: 'Checking availability for Pune mangoes.',
      })
      .expect(201);
    cancelEnquiryId = enq3.body.id;

    const cancelledRes = await request(app.getHttpServer())
      .post(`/api/v1/buyer/enquiries/${cancelEnquiryId}/cancel`)
      .set(authHeaders(buyerASession))
      .send({ reason: 'Buyer schedule shifted to next month.' })
      .expect(200);
    expect(cancelledRes.body.enquiryStatus).toBe('CANCELLED');
  }, 45_000);

  it('7. Dual-role Farmer <-> Buyer mode switching without duplicating identity or losing farm records', async () => {
    // Farmer A activates Buyer mode under the same user identity
    const enableRes = await request(app.getHttpServer())
      .post('/api/v1/buyer/profiles/enable')
      .set(authHeaders(farmerASession))
      .send({
        fullName: 'Suresh Patil Inputs Desk',
        buyerType: 'INDIVIDUAL',
        stateName: 'Maharashtra',
        districtName: 'Nashik',
        talukaOrCity: 'Niphad',
        preferredLocale: 'mr',
      })
      .expect(201);

    const dualBuyerSession = mapAuthSessionDtoToActiveSession(
      enableRes.body.session
    );
    expect(dualBuyerSession.primaryRole).toBe('BUYER');
    expect(enableRes.body.hasBuyerWorkspace).toBe(true);
    expect(enableRes.body.hasFarmerWorkspace).toBe(true);

    // Still only ONE user_identities row for Farmer A's phone
    const db = app.get(DatabaseFoundationService);
    const idCount = await db.query<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM public.user_identities WHERE phone_e164 = $1`,
      ['+919823008101']
    );
    expect(Number(idCount.rows[0]?.cnt)).toBe(1);

    // Switch cleanly back to Farmer Mode
    const backToFarmer = await request(app.getHttpServer())
      .post('/api/v1/buyer/mode/switch-to-farmer')
      .set(authHeaders(dualBuyerSession))
      .send({})
      .expect(200);
    const restoredFarmerSession = mapAuthSessionDtoToActiveSession(
      backToFarmer.body
    );
    expect(restoredFarmerSession.tenantId).toBe(farmerASession.tenantId);
    expect(restoredFarmerSession.primaryRole).not.toBe('BUYER');

    // Verify Farmer A's existing farm is completely intact
    const farmsList = await apiClient.listFarms(restoredFarmerSession);
    expect(farmsList.items.some((f) => f.farmId === farmerAFarmId)).toBe(true);
  }, 25_000);

  it('8. Trilingual UI rendering (EN/HI/MR) & translation key completeness for GC-08', () => {
    const enKeys = Object.keys(FARMER_TRANSLATIONS.en).filter(
      (k) =>
        k.startsWith('buyer') ||
        k.startsWith('enquiry') ||
        k.startsWith('notif') ||
        k.startsWith('incomingEnquir')
    );
    expect(enKeys.length).toBeGreaterThanOrEqual(45);
    for (const key of enKeys) {
      const k = key as keyof typeof FARMER_TRANSLATIONS.en;
      expect(FARMER_TRANSLATIONS.hi[k]).toBeTruthy();
      expect(FARMER_TRANSLATIONS.mr[k]).toBeTruthy();
    }

    const noop = () => undefined;
    for (const locale of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[locale];
      const wsHtml = renderToStaticMarkup(
        React.createElement(BuyerMarketplaceWorkspace, {
          apiClient,
          session: buyerASession,
          t,
          locale,
          activeTab: 'HOME',
          onTabChange: noop,
          onSessionUpdated: noop,
        })
      );
      expect(wsHtml).toContain(t.buyerHomeHeading);

      const incomingHtml = renderToStaticMarkup(
        React.createElement(FarmerIncomingEnquiriesPanel, {
          apiClient,
          session: farmerASession,
          t,
          onCountChange: noop,
        })
      );
      expect(incomingHtml).toContain('farmer-incoming-enquiries');

      const bellHtml = renderToStaticMarkup(
        React.createElement(InAppNotificationBell, {
          apiClient,
          session: buyerASession,
          t,
          locale,
        })
      );
      expect(bellHtml).toContain('button');

      const modalHtml = renderToStaticMarkup(
        React.createElement(EnableBuyerModeModal, {
          apiClient,
          session: farmerASession,
          t,
          locale,
          onCancel: noop,
          onEnabled: noop,
        })
      );
      expect(modalHtml).toContain('form');
    }
  });

  it('9. Persistence across application restart & durable relational snapshot coverage for all 5 GC-08 tables', async () => {
    // Export durable relational snapshot BEFORE restart and verify all 5 GC-08 tables are included
    const dbBefore = app.get(DatabaseFoundationService);
    const snapshot = await dbBefore.exportAllTablesInConsistentSnapshotRlsSafe(
      SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER
    );
    expect(snapshot.tablesPayload.buyer_profiles.length).toBeGreaterThanOrEqual(3);
    expect(
      snapshot.tablesPayload.buyer_saved_listings.length
    ).toBeGreaterThanOrEqual(1);
    expect(
      snapshot.tablesPayload.marketplace_enquiries.length
    ).toBeGreaterThanOrEqual(3);
    expect(
      snapshot.tablesPayload.marketplace_enquiry_responses.length
    ).toBeGreaterThanOrEqual(1);
    expect(
      snapshot.tablesPayload.in_app_notifications.length
    ).toBeGreaterThanOrEqual(2);

    // Close and reboot Nest app against the same PGLite directory
    await app.close();
    const rebooted = await bootApp();
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    // Verify Buyer A enquiries, saved listings, and profiles persisted across restart
    const persistedEnq = await request(app.getHttpServer())
      .get(`/api/v1/buyer/enquiries/${mainEnquiryId}`)
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(persistedEnq.body.enquiryStatus).toBe('RESPONDED');
    expect(persistedEnq.body.responses.length).toBe(1);

    const persistedSaved = await request(app.getHttpServer())
      .get('/api/v1/buyer/saved-listings')
      .set(authHeaders(buyerASession))
      .expect(200);
    expect(persistedSaved.body.items.length).toBe(1);
    expect(persistedSaved.body.items[0].listingId).toBe(
      farmerAPublishedListingId
    );
  }, 45_000);
});
