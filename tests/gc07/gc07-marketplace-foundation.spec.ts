import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MarketplaceListingResponseDto } from '../../src/backend/core-domain/dto/marketplace.dto';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  loadOfflineMarketplaceDrafts,
  mapAuthSessionDtoToActiveSession,
  PendingOfflineMarketplaceDraft,
  removeOfflineMarketplaceDraft,
  saveOfflineMarketplaceDraft,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  ActivityMediaLightbox,
  mapMarketplaceMediaToLightboxItem,
} from '../../src/frontend/components/ActivityMediaLightbox';
import { ProduceLotsManagementScreen } from '../../src/frontend/components/HarvestProduceSection';
import {
  CreateOrEditMarketplaceListingModal,
  MarketplaceDashboardScreen,
} from '../../src/frontend/components/MarketplaceSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';

const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08,
  0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a,
  0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12, 0x13, 0x0f, 0x14, 0x1d,
  0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20, 0x22,
  0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34,
  0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xd9,
]);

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
    mdatPayload[i] = (i * 29 + 11) & 0xff;
  }
  return Buffer.concat([ftyp, moov, mdatHeader, mdatPayload]);
}

function authHeaders(session: ActiveFarmerSession): Record<string, string> {
  return {
    Authorization: `Bearer ${session.sessionToken}`,
    'x-tenant-id': session.tenantId,
    'x-user-id': session.userId,
    'accept-language': session.locale ?? 'en',
  };
}

describe('GC-07 — KrishiSetu Farmer Marketplace Foundation & Produce Listings', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  // Shared farmer A records created in test 1 and reused across lifecycle tests
  let farmerASession: ActiveFarmerSession;
  let farmerAManagerSession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let farmAId: string;
  let parcelAId: string;
  let plotAId: string;
  let cropCycleAId: string;
  let harvestAId: string;
  let lotPrimaryId: string; // 20 QUINTAL (2,000 kg) STORED
  let lotConcurrentId: string; // 10 QUINTAL (1,000 kg) HARVESTED
  let lotClosedId: string; // CLOSED lot (ineligible)
  let sharedLotPhotoId: string;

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
      MARKETPLACE_MODERATION_REQUIRED: 'true',
      MARKETPLACE_MODERATOR_PHONES: '+919823007001',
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

  async function signInWithOtp(
    client: KrishiSetuApiClient,
    params: {
      phoneE164: string;
      farmerName: string;
      primaryRole?:
        | 'LAND_OWNER'
        | 'FARM_OPERATOR'
        | 'FARM_MANAGER'
        | 'FAMILY_MEMBER'
        | 'WORKER';
      preferredLocale?: 'en' | 'hi' | 'mr';
      villageOrFarmGroupName?: string;
    }
  ): Promise<ActiveFarmerSession> {
    const challenge = await client.requestLoginOtp({
      phoneE164: params.phoneE164,
      preferredLocale: params.preferredLocale ?? 'en',
    });
    expect(challenge.devTestOtpCode).toMatch(/^\d{6}$/);
    const verified = await client.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164: params.phoneE164,
      otpCode: challenge.devTestOtpCode!,
      farmerName: params.farmerName,
      primaryRole: params.primaryRole ?? 'LAND_OWNER',
      preferredLocale: params.preferredLocale ?? 'en',
      villageOrFarmGroupName: params.villageOrFarmGroupName,
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc07-storage-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc07-pglite-'));
    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    // Seed Farmer A (LAND_OWNER in Tenant A) with full traceability chain:
    // Farm -> Land Parcel -> Plot -> Crop Cycle -> Activity (with photo) -> Harvest -> 3 Produce Lots
    farmerASession = await signInWithOtp(apiClient, {
      phoneE164: '+919823007001',
      farmerName: 'Ramesh Deshmukh',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: 'Lasalgaon Onion Growers',
    });

    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Deshmukh Nashik Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      declaredAreaHectares: 6.5,
    });
    farmAId = farm.farmId;

    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farmAId,
      parcelName: 'Gat 142/B East',
      surveyOrGatNumber: '142/B',
      declaredAreaHectares: 1.2,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Lasalgaon',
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
    parcelAId = parcel.parcelId;

    const plot = await apiClient.createPlot(farmerASession, {
      farmId: farmAId,
      parcelId: parcelAId,
      plotName: 'Plot A1 - Red Onion',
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
    plotAId = plot.plotId;

    const cycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farmAId,
      plotId: plotAId,
      cropName: 'Red Onion',
      varietyOrSeedName: 'Bhima Super',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-08-15',
      expectedHarvestDate: '2026-12-01',
    });
    cropCycleAId = cycle.cropCycleId;

    // Record Harvest: 35 Quintals (3,500 kg)
    const harvest = await apiClient.createHarvest(farmerASession, {
      farmId: farmAId,
      plotId: plotAId,
      cropCycleId: cropCycleAId,
      harvestDate: '2026-12-01',
      quantity: 35,
      unit: 'QUINTAL',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Dry outer skin, uniform 55mm+ bulb size',
    });
    harvestAId = harvest.harvestId;

    // Produce Lot 1: 20 QUINTAL (2,000 kg) -> STORED, with a Produce Lot photo for zero-copy reuse testing
    const lot1 = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvestAId,
      quantity: 20,
      unit: 'QUINTAL',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Export quality cured onions in mesh bags',
      photos: [
        {
          fileName: 'onion-harvest-lot.jpg',
          mimeType: 'image/jpeg',
          base64Content: VALID_JPEG_BYTES.toString('base64'),
          caption: 'Fresh cured Bhima Super onions',
        },
      ],
    });
    lotPrimaryId = lot1.lotId;
    expect(lot1.photos.length).toBe(1);
    sharedLotPhotoId = lot1.photos[0].photoId;

    await apiClient.updateProduceLotStorage(farmerASession, lotPrimaryId, {
      storageType: 'FARM_STORAGE',
      storageLocationName: 'Lasalgaon Kanda Chawl #2',
      storageDate: '2026-12-02',
      storageNotes: 'Ventilated bamboo chawl',
      lotStatus: 'STORED',
    });

    // Produce Lot 2: 10 QUINTAL (1,000 kg) -> HARVESTED (for concurrent over-allocation test)
    const lot2 = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvestAId,
      quantity: 10,
      unit: 'QUINTAL',
      qualityGrade: 'GRADE_B',
    });
    lotConcurrentId = lot2.lotId;

    // Produce Lot 3: 5 QUINTAL -> CLOSED (ineligible for marketplace listing)
    const lot3 = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvestAId,
      quantity: 5,
      unit: 'QUINTAL',
      qualityGrade: 'GRADE_C',
    });
    lotClosedId = lot3.lotId;

    await apiClient.updateProduceLot(farmerASession, lotClosedId, {
      lotStatus: 'CLOSED',
      qualityNotes: 'Already sold locally at Lasalgaon mandi',
    });

    // Add a Farm Manager (non-moderator staff) to Tenant A / Farm A
    await apiClient.addFarmStaff(farmerASession, farmAId, {
      phoneE164: '+919823007002',
      displayName: 'Suresh Patil (Manager)',
      assignmentRole: 'FARM_MANAGER',
      canAccessOperationalData: true,
      canRecordActivities: true,
    });

    const mgrChallenge = await apiClient.requestLoginOtp({
      phoneE164: '+919823007002',
      preferredLocale: 'en',
    });
    const mgrVerified = await apiClient.verifyLoginOtp({
      challengeId: mgrChallenge.challengeId,
      phoneE164: '+919823007002',
      otpCode: mgrChallenge.devTestOtpCode!,
      farmerName: 'Suresh Patil (Manager)',
      primaryRole: 'FARM_MANAGER',
      preferredLocale: 'en',
    });
    // Switch manager to Tenant A workspace if needed
    const mgrWorkspace = mgrVerified.workspaces.find(
      (w) => w.tenantId === farmerASession.tenantId
    );
    expect(mgrWorkspace).toBeDefined();
    farmerAManagerSession = mapAuthSessionDtoToActiveSession(mgrVerified);
    if (farmerAManagerSession.tenantId !== farmerASession.tenantId) {
      const switched = await apiClient.switchWorkspace(
        farmerAManagerSession,
        farmerASession.tenantId
      );
      farmerAManagerSession = mapAuthSessionDtoToActiveSession(switched);
    }

    // Seed Farmer B in completely separate Tenant B
    farmerBSession = await signInWithOtp(apiClient, {
      phoneE164: '+919823007099',
      farmerName: 'Kavita Kulkarni (Tenant B)',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'mr',
      villageOrFarmGroupName: 'Baramati Growers',
    });
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    rmSync(tempPersistDir, { recursive: true, force: true });
    rmSync(pgliteDataDir, { recursive: true, force: true });
  });

  it('1 & 2. Lists eligible HARVESTED/STORED Produce Lots with prefilled traceability & media refs, rejects CLOSED lots, and creates listing reusing lot photo without binary duplication', async () => {
    const eligible = await apiClient.getEligibleProduceLots(farmerASession);
    expect(eligible.length).toBe(2);
    expect(eligible.some((l) => l.produceLotId === lotClosedId)).toBe(false);

    const primaryLot = eligible.find((l) => l.produceLotId === lotPrimaryId)!;
    expect(primaryLot).toBeDefined();
    expect(primaryLot.lotStatus).toBe('STORED');
    expect(primaryLot.cropName).toBe('Red Onion');
    expect(primaryLot.varietySeedName).toBe('Bhima Super');
    expect(primaryLot.harvestDate).toBe('2026-12-01');
    expect(primaryLot.farmId).toBe(farmAId);
    expect(primaryLot.landParcelId).toBe(parcelAId);
    expect(primaryLot.plotId).toBe(plotAId);
    expect(primaryLot.cropCycleId).toBe(cropCycleAId);
    expect(primaryLot.harvestId).toBe(harvestAId);
    expect(primaryLot.originalHarvestQuantity).toBe(35);
    expect(primaryLot.remainingAvailableInLotUnit).toBe(20);
    expect(primaryLot.defaultPickupVillage).toBe('Lasalgaon');
    expect(primaryLot.defaultPickupDistrict).toBe('Nashik');
    expect(primaryLot.availableMediaReferences.length).toBeGreaterThanOrEqual(1);
    expect(
      primaryLot.availableMediaReferences.some(
        (m) => m.sourceMediaId === sharedLotPhotoId
      )
    ).toBe(true);

    // Reject CLOSED produce lot
    const closedRes = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: lotClosedId,
        displayTitle: 'Closed Lot Attempt',
        availableQuantity: 2,
        unit: 'QUINTAL',
        expectedPriceInr: 1800,
        priceUnit: 'PER_QUINTAL',
        availableFromDate: '2026-12-05',
        pickupLocationLabel: 'Lasalgaon, Nashik',
        numericConfirmationChecked: true,
      })
      .expect(422);
    expect(closedRes.body.errorCode).toBe(
      'ERR_PRODUCE_LOT_NOT_ELIGIBLE_FOR_LISTING'
    );

    // Count storage blobs before creating listing with reused lot photo
    const db = app.get(DatabaseFoundationService);
    const blobsBefore = await db.queryAsMigrator<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM public.storage_object_blobs`
    );

    // Create listing 1 for 12 QUINTAL (1,200 kg) referencing the existing harvest/lot photo
    const created = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lotPrimaryId,
      displayTitle: 'Fresh Nashik Red Onion — Bhima Super Grade A',
      description: 'Cured dry-skin onions stored in Lasalgaon Kanda Chawl.',
      listingLocale: 'en',
      availableQuantity: 12,
      unit: 'QUINTAL',
      minimumOrderQuantity: 2,
      minimumOrderUnit: 'QUINTAL',
      expectedPriceInr: 2450,
      priceUnit: 'PER_QUINTAL',
      pricingMode: 'NEGOTIABLE',
      availableFromDate: '2026-12-05',
      availableUntilDate: '2026-12-30',
      pickupLocationLabel: 'Lasalgaon, Niphad, Nashik, Maharashtra',
      deliveryOption: 'FARM_GATE_PICKUP',
      contactPreference: 'PLATFORM_INQUIRY_ONLY',
      numericConfirmationChecked: true,
      reuseLotPhotoIds: [sharedLotPhotoId],
    });

    expect(created.listingStatus).toBe('DRAFT');
    expect(created.farmId).toBe(farmAId);
    expect(created.landParcelId).toBe(parcelAId);
    expect(created.plotId).toBe(plotAId);
    expect(created.cropCycleId).toBe(cropCycleAId);
    expect(created.harvestId).toBe(harvestAId);
    expect(created.produceLotId).toBe(lotPrimaryId);
    expect(created.cropName).toBe('Red Onion');
    expect(created.varietySeedName).toBe('Bhima Super');
    expect(created.normalizedBaseMilli).toBe(1_200_000_000); // 1200 kg in milligrams
    expect(created.reservedBaseMilli).toBe(0);
    expect(created.normalizedPricePerKgInr).toBeCloseTo(24.5, 2);
    expect(created.lotRemainingAvailableInLotUnit).toBeCloseTo(8, 3);
    expect(created.media.length).toBe(1);
    expect(created.media[0].sourceType).toBe('LOT_REFERENCE');
    expect(created.media[0].sourceMediaId).toBe(sharedLotPhotoId);

    // Zero duplicate binary blobs created for reused photo
    const blobsAfter = await db.queryAsMigrator<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM public.storage_object_blobs`
    );
    expect(Number(blobsAfter.rows[0].cnt)).toBe(Number(blobsBefore.rows[0].cnt));
  });

  it('3 & 4. Rejects over-allocation beyond Produce Lot quantity and enforces aggregate multi-listing allocation with unit conversions (QUINTAL + KG)', async () => {
    // Primary lot has 20 QUINTAL total, 12 QUINTAL already allocated => 8 QUINTAL (800 kg) remaining.
    // Attempting to list 900 KG (9 QUINTAL) must fail with 422
    const exceedRes = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: lotPrimaryId,
        displayTitle: 'Over-Allocated Onion Listing',
        availableQuantity: 900,
        unit: 'KG',
        expectedPriceInr: 25,
        priceUnit: 'PER_KG',
        availableFromDate: '2026-12-06',
        pickupLocationLabel: 'Lasalgaon, Nashik',
        numericConfirmationChecked: true,
      })
      .expect(422);
    expect(exceedRes.body.errorCode).toBe(
      'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE'
    );

    // Listing 2: 500 KG (5 QUINTAL) succeeds -> leaves 3 QUINTAL (300 kg) remaining
    const listing2 = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lotPrimaryId,
      displayTitle: 'Bhima Super Red Onion — 500 kg Wholesale Pack',
      availableQuantity: 500,
      unit: 'KG',
      expectedPriceInr: 25,
      priceUnit: 'PER_KG',
      availableFromDate: '2026-12-06',
      pickupLocationLabel: 'Lasalgaon, Nashik',
      numericConfirmationChecked: true,
    });
    expect(listing2.normalizedBaseMilli).toBe(500_000_000);
    expect(listing2.lotRemainingAvailableInLotUnit).toBeCloseTo(3, 3);

    // Listing 3 attempting 3.5 QUINTAL (exceeds remaining 3 QUINTAL) must fail
    const exceedThird = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: lotPrimaryId,
        displayTitle: 'Third Listing Exceeding Remaining',
        availableQuantity: 3.5,
        unit: 'QUINTAL',
        expectedPriceInr: 2400,
        priceUnit: 'PER_QUINTAL',
        availableFromDate: '2026-12-06',
        pickupLocationLabel: 'Lasalgaon, Nashik',
        numericConfirmationChecked: true,
      })
      .expect(422);
    expect(exceedThird.body.errorCode).toBe(
      'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE'
    );
  });

  it('5. Enforces transactional concurrency safety (SELECT ... FOR UPDATE) preventing simultaneous over-allocation on the same Produce Lot', async () => {
    // lotConcurrentId has 10 QUINTAL (1,000 kg) available.
    // Fire two concurrent 6 QUINTAL (600 kg) listing creations simultaneously (total 12 QUINTAL > 10 QUINTAL).
    const payloadA = {
      produceLotId: lotConcurrentId,
      displayTitle: 'Concurrent Lot Offer A (6 qtl)',
      availableQuantity: 6,
      unit: 'QUINTAL',
      expectedPriceInr: 2100,
      priceUnit: 'PER_QUINTAL',
      availableFromDate: '2026-12-06',
      pickupLocationLabel: 'Lasalgaon, Nashik',
      numericConfirmationChecked: true,
    };
    const payloadB = {
      produceLotId: lotConcurrentId,
      displayTitle: 'Concurrent Lot Offer B (6 qtl)',
      availableQuantity: 6,
      unit: 'QUINTAL',
      expectedPriceInr: 2150,
      priceUnit: 'PER_QUINTAL',
      availableFromDate: '2026-12-06',
      pickupLocationLabel: 'Lasalgaon, Nashik',
      numericConfirmationChecked: true,
    };

    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/marketplace/listings')
        .set(authHeaders(farmerASession))
        .send(payloadA),
      request(app.getHttpServer())
        .post('/api/v1/marketplace/listings')
        .set(authHeaders(farmerASession))
        .send(payloadB),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([201, 422]);
    const failed = resA.status === 422 ? resA : resB;
    expect(failed.body.errorCode).toBe(
      'ERR_LISTING_QUANTITY_EXCEEDS_LOT_AVAILABLE'
    );
  });

  it('6. Uploads produce photo (PNG) & MP4 video, verifies HTTP Range 206 streaming + playback token, and reference-counted delete preserving shared Produce Lot blob', async () => {
    const dashboard = await apiClient.getMarketplaceDashboard(farmerASession);
    const primaryListing = dashboard.items.find(
      (i) => i.produceLotId === lotPrimaryId && i.media.length === 1
    )!;
    expect(primaryListing).toBeDefined();

    // 6a. Upload new PNG photo via raw binary endpoint
    const uploadedPngRes = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${primaryListing.id}/media`)
      .set({
        ...authHeaders(farmerASession),
        'content-type': 'image/png',
        'x-file-name': encodeURIComponent('fresh-onion-sample.png'),
        'x-media-caption': encodeURIComponent('Graded sample photo'),
      })
      .send(VALID_PNG_BYTES)
      .expect(201);
    const uploadedPngId = uploadedPngRes.body.id as string;
    expect(uploadedPngRes.body.mediaKind).toBe('IMAGE');
    expect(uploadedPngRes.body.sourceType).toBe('LISTING_UPLOAD');

    // Retrieve PNG binary and check SHA-256 checksum
    const fetchedPng = await request(app.getHttpServer())
      .get(
        `/api/v1/marketplace/listings/${primaryListing.id}/media/${uploadedPngId}/content`
      )
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(createHash('sha256').update(fetchedPng.body).digest('hex')).toBe(
      createHash('sha256').update(VALID_PNG_BYTES).digest('hex')
    );

    // 6b. Upload MP4 video and verify HTTP Range 206 streaming with playback token
    const mp4Buf = buildSyntheticMp4Buffer(4096);
    const uploadedMp4Res = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${primaryListing.id}/media`)
      .set({
        ...authHeaders(farmerASession),
        'content-type': 'video/mp4',
        'x-file-name': encodeURIComponent('onion-lot-inspection.mp4'),
        'x-media-caption': encodeURIComponent('10-second lot video'),
      })
      .send(mp4Buf)
      .expect(201);
    const uploadedMp4Id = uploadedMp4Res.body.id as string;
    expect(uploadedMp4Res.body.mediaKind).toBe('VIDEO');

    const tokenRes = await apiClient.createMarketplaceMediaPlaybackToken(
      farmerASession,
      primaryListing.id,
      uploadedMp4Id
    );
    expect(tokenRes.playbackToken).toBeTruthy();
    expect(tokenRes.expiresInSeconds).toBeGreaterThan(0);

    const streamPath = tokenRes.streamUrl.startsWith('http')
      ? `${new URL(tokenRes.streamUrl).pathname}${new URL(tokenRes.streamUrl).search}`
      : tokenRes.streamUrl;

    const rangeRes = await request(app.getHttpServer())
      .get(streamPath)
      .set('Range', 'bytes=0-127')
      .expect(206);
    expect(rangeRes.headers['accept-ranges']).toBe('bytes');
    expect(rangeRes.headers['content-range']).toBe(
      `bytes 0-127/${mp4Buf.length}`
    );
    expect(Buffer.from(rangeRes.body)).toEqual(mp4Buf.subarray(0, 128));

    // Invalid Range returns 416
    await request(app.getHttpServer())
      .get(streamPath)
      .set('Range', `bytes=${mp4Buf.length + 500}-${mp4Buf.length + 600}`)
      .expect(416);

    // 6c. Delete the reused HARVEST_REFERENCE photo from listing -> shared activity photo MUST remain intact!
    const sharedListingMedia = primaryListing.media[0];
    const delSharedRes = await apiClient.deleteMarketplaceListingMedia(
      farmerASession,
      primaryListing.id,
      sharedListingMedia.id,
      'Replace with newer photo'
    );
    expect(delSharedRes.deleted).toBe(true);
    expect(delSharedRes.preservedSharedReference).toBe(true);
    expect(delSharedRes.binaryRemovedFromStorage).toBe(false);

    // Verify original Produce Lot photo metadata & durable binary remain 100% intact with identical checksum!
    const origLotRes = await request(app.getHttpServer())
      .get(`/api/v1/produce-lots/${lotPrimaryId}`)
      .set(authHeaders(farmerASession))
      .expect(200);
    const origPhoto = origLotRes.body.photos.find(
      (p: { photoId: string }) => p.photoId === sharedLotPhotoId
    );
    expect(origPhoto).toBeDefined();
    const dbCheck = app.get(DatabaseFoundationService);
    const blobRes = await dbCheck.queryAsMigrator<{
      sha256_checksum: string;
      b64: string;
    }>(
      `SELECT p.sha256_checksum, encode(b.binary_content, 'base64') AS b64
       FROM public.produce_lot_photos p
       INNER JOIN public.storage_object_blobs b
         ON b.scoped_object_key = p.scoped_object_key
       WHERE p.id = $1::UUID`,
      [sharedLotPhotoId]
    );
    expect(blobRes.rows.length).toBe(1);
    const decodedOrig = Buffer.from(blobRes.rows[0].b64, 'base64');
    expect(createHash('sha256').update(decodedOrig).digest('hex')).toBe(
      createHash('sha256').update(VALID_JPEG_BYTES).digest('hex')
    );

    // 6d. Delete unshared uploaded PNG from listing -> binary IS removed cleanly
    const delUnsharedRes = await apiClient.deleteMarketplaceListingMedia(
      farmerASession,
      primaryListing.id,
      uploadedPngId,
      'Remove sample PNG'
    );
    expect(delUnsharedRes.deleted).toBe(true);
    expect(delUnsharedRes.preservedSharedReference).toBe(false);
    expect(delUnsharedRes.binaryRemovedFromStorage).toBe(true);
  });

  it('7 & 8. Supports EN/HI/MR multilingual voice-assisted drafts and strictly enforces farmer voice & numeric confirmation safeguards', async () => {
    // 7a. Voice draft transcription in EN, HI, MR returns requiresFarmerConfirmation=true and autoExecutionPermitted=false
    for (const locale of ['en', 'hi', 'mr'] as const) {
      const titleDraft = await request(app.getHttpServer())
        .post('/api/v1/voice/transcribe')
        .set(authHeaders({ ...farmerASession, locale }))
        .send({
          locale,
          fieldContext: 'MARKETPLACE_TITLE',
        })
        .expect(200);
      expect(titleDraft.body.requiresFarmerConfirmation).toBe(true);
      expect(titleDraft.body.autoExecutionPermitted).toBe(false);
      expect(titleDraft.body.transcriptText.length).toBeGreaterThan(5);
    }

    // 8a. Reject submitting listing with voiceAssistedEntry=true but voiceConfirmedByFarmer=false
    const unconfirmedVoice = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: lotPrimaryId,
        displayTitle: 'नासिक का ताज़ा लाल प्याज़',
        listingLocale: 'hi',
        availableQuantity: 1,
        unit: 'QUINTAL',
        expectedPriceInr: 2500,
        priceUnit: 'PER_QUINTAL',
        availableFromDate: '2026-12-07',
        pickupLocationLabel: 'लासलगांव, नासिक',
        voiceAssistedEntry: true,
        voiceConfirmedByFarmer: false,
        numericConfirmationChecked: true,
        submitForReview: true,
      })
      .expect(422);
    expect(unconfirmedVoice.body.errorCode).toBe(
      'ERR_VOICE_CONFIRMATION_REQUIRED'
    );

    // 8b. Reject submitting listing when numericConfirmationChecked is false
    const unconfirmedNumeric = await request(app.getHttpServer())
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: lotPrimaryId,
        displayTitle: 'नाशिकचा ताजा लाल कांदा',
        listingLocale: 'mr',
        availableQuantity: 1,
        unit: 'QUINTAL',
        expectedPriceInr: 2500,
        priceUnit: 'PER_QUINTAL',
        availableFromDate: '2026-12-07',
        pickupLocationLabel: 'लासलगाव, नाशिक',
        voiceAssistedEntry: true,
        voiceConfirmedByFarmer: true,
        numericConfirmationChecked: false,
        submitForReview: true,
      })
      .expect(422);
    expect(unconfirmedNumeric.body.errorCode).toBe(
      'ERR_NUMERIC_CONFIRMATION_REQUIRED'
    );

    // 8c. Succeed when both voiceConfirmedByFarmer=true and numericConfirmationChecked=true (Marathi listing)
    const mrListing = await apiClient.createMarketplaceListing(
      { ...farmerASession, locale: 'mr' },
      {
        produceLotId: lotPrimaryId,
        displayTitle: 'नाशिकचा ताजा लाल कांदा — भीमा सुपर ग्रेड A',
        description: 'लासलगाव कांदा चाळीत साठवलेला उत्कृष्ट कांदा.',
        listingLocale: 'mr',
        availableQuantity: 1,
        unit: 'QUINTAL',
        expectedPriceInr: 2600,
        priceUnit: 'PER_QUINTAL',
        availableFromDate: '2026-12-07',
        pickupLocationLabel: 'लासलगाव, निफाड, नाशिक',
        voiceAssistedEntry: true,
        voiceConfirmedByFarmer: true,
        numericConfirmationChecked: true,
      }
    );
    expect(mrListing.listingLocale).toBe('mr');
    expect(mrListing.voiceAssistedEntry).toBe(true);
    expect(mrListing.voiceConfirmedByFarmer).toBe(true);
    expect(mrListing.numericConfirmationChecked).toBe(true);
  });

  it('9. Supports save/edit draft, idempotent clientListingId replay, and offline localStorage draft recovery', async () => {
    const clientListingId = 'offline-draft-gc07-idempotent-001';
    const first = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lotPrimaryId,
      clientListingId,
      displayTitle: 'Idempotent Draft Onion Offer',
      availableQuantity: 1,
      unit: 'QUINTAL',
      expectedPriceInr: 2300,
      priceUnit: 'PER_QUINTAL',
      availableFromDate: '2026-12-08',
      pickupLocationLabel: 'Lasalgaon, Nashik',
      numericConfirmationChecked: true,
      syncStatus: 'PENDING_SYNC',
    });

    // Replay exact same clientListingId -> returns existing listing without duplicating allocation
    const replay = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lotPrimaryId,
      clientListingId,
      displayTitle: 'Idempotent Draft Onion Offer',
      availableQuantity: 1,
      unit: 'QUINTAL',
      expectedPriceInr: 2300,
      priceUnit: 'PER_QUINTAL',
      availableFromDate: '2026-12-08',
      pickupLocationLabel: 'Lasalgaon, Nashik',
      numericConfirmationChecked: true,
    });
    expect(replay.id).toBe(first.id);

    // Edit draft quantity & price
    const edited = await apiClient.updateMarketplaceListing(
      farmerASession,
      first.id,
      {
        displayTitle: 'Idempotent Draft Onion Offer — Updated',
        availableQuantity: 1.5,
        unit: 'QUINTAL',
        expectedPriceInr: 2400,
        numericConfirmationChecked: true,
      }
    );
    expect(edited.availableQuantity).toBe(1.5);
    expect(edited.expectedPriceInr).toBe(2400);
    expect(edited.version).toBeGreaterThan(first.version);

    // Verify localStorage offline draft persistence helpers using a clean in-memory Storage shim
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    (globalThis as { localStorage?: Storage }).localStorage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
    };
    try {
      const offlineDraft: PendingOfflineMarketplaceDraft = {
        clientListingId: 'local-offline-001',
        tenantId: farmerASession.tenantId,
        lotCode: 'LOT-001',
        cropLabel: 'Red Onion',
        savedAtIso: new Date().toISOString(),
        payload: {
          produceLotId: lotPrimaryId,
          clientListingId: 'local-offline-001',
          displayTitle: 'Saved Offline While In Field',
          availableQuantity: 1,
          unit: 'QUINTAL',
          expectedPriceInr: 2450,
          priceUnit: 'PER_QUINTAL',
          availableFromDate: '2026-12-09',
          pickupLocationLabel: 'Lasalgaon',
          numericConfirmationChecked: true,
        },
      };
      saveOfflineMarketplaceDraft(offlineDraft);
      const loaded = loadOfflineMarketplaceDrafts(farmerASession.tenantId);
      expect(loaded.length).toBe(1);
      expect(loaded[0].clientListingId).toBe('local-offline-001');

      removeOfflineMarketplaceDraft(
        farmerASession.tenantId,
        'local-offline-001'
      );
      expect(loadOfflineMarketplaceDrafts(farmerASession.tenantId).length).toBe(
        0
      );
    } finally {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    }
  });

  it('10 & 11. Verifies full lifecycle (DRAFT -> PENDING_REVIEW -> REJECTED -> edit -> resubmit -> APPROVED/PUBLISHED -> PAUSED -> RESUME -> SOLD_OUT -> ARCHIVED) and non-moderator 403 denial', async () => {
    const dashboard = await apiClient.getMarketplaceDashboard(farmerASession);
    const primaryListing = dashboard.items.find(
      (i) => i.displayTitle.includes('Fresh Nashik Red Onion')
    )!;
    expect(primaryListing.listingStatus).toBe('DRAFT');

    // Submit for review -> PENDING_REVIEW (since MARKETPLACE_MODERATION_REQUIRED=true)
    const submitted = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      primaryListing.id,
      { action: 'SUBMIT_FOR_REVIEW' }
    );
    expect(submitted.listingStatus).toBe('PENDING_REVIEW');
    expect(submitted.submittedForReviewAt).toBeTruthy();

    // Non-admin/non-moderator (FARM_MANAGER) is denied moderation with 403
    const mgrRejectRes = await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${primaryListing.id}/moderate`)
      .set(authHeaders(farmerAManagerSession))
      .send({
        decision: 'APPROVE',
        moderationNotes: 'Unauthorized manager approval attempt',
      })
      .expect(403);
    expect(mgrRejectRes.body.errorCode).toBe(
      'ERR_MARKETPLACE_MODERATION_UNAUTHORIZED'
    );

    // Moderator rejects WITHOUT reason -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${primaryListing.id}/moderate`)
      .set(authHeaders(farmerASession))
      .send({ decision: 'REJECT', moderationNotes: '' })
      .expect(400);

    // Moderator rejects WITH clear reason -> REJECTED
    const rejected = await apiClient.moderateMarketplaceListing(
      farmerASession,
      primaryListing.id,
      {
        decision: 'REJECT',
        moderationNotes: 'Please mention bag weight (50 kg mesh bags) in description.',
      }
    );
    expect(rejected.listingStatus).toBe('REJECTED');
    expect(rejected.moderationDecision).toBe('REJECTED');
    expect(rejected.moderationNotes).toContain('50 kg mesh bags');

    // Farmer edits rejected listing and resubmits -> PENDING_REVIEW
    const revised = await apiClient.updateMarketplaceListing(
      farmerASession,
      primaryListing.id,
      {
        description:
          'Cured Bhima Super onions packed in 50 kg ventilated mesh bags at Lasalgaon Kanda Chawl.',
      }
    );
    expect(revised.listingStatus).toBe('REJECTED');

    const resubmitted = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      primaryListing.id,
      { action: 'SUBMIT_FOR_REVIEW' }
    );
    expect(resubmitted.listingStatus).toBe('PENDING_REVIEW');

    // Moderator approves -> PUBLISHED
    const published = await apiClient.moderateMarketplaceListing(
      farmerASession,
      primaryListing.id,
      {
        decision: 'APPROVE',
        moderationNotes: 'Verified produce traceability and clear packing details.',
      }
    );
    expect(published.listingStatus).toBe('PUBLISHED');
    expect(published.moderationDecision).toBe('APPROVED');
    expect(published.publishedAt).toBeTruthy();

    // PUBLISHED listing cannot be hard/draft-deleted
    const deletePublishedRes = await request(app.getHttpServer())
      .delete(`/api/v1/marketplace/listings/${primaryListing.id}`)
      .set(authHeaders(farmerASession))
      .expect(422);
    expect(deletePublishedRes.body.errorCode).toBe(
      'ERR_ONLY_DRAFT_OR_REJECTED_CAN_BE_DELETED'
    );

    // Pause -> Resume -> verify still published for Discovery test below!
    const paused = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      primaryListing.id,
      { action: 'PAUSE', reason: 'Checking transport availability' }
    );
    expect(paused.listingStatus).toBe('PAUSED');

    const resumed = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      primaryListing.id,
      { action: 'RESUME' }
    );
    expect(resumed.listingStatus).toBe('PUBLISHED');

    // Test SOLD_OUT -> ARCHIVED on a second listing (the Marathi listing)
    const mrListing = dashboard.items.find((i) => i.listingLocale === 'mr')!;
    await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      mrListing.id,
      { action: 'SUBMIT_FOR_REVIEW' }
    );
    await apiClient.moderateMarketplaceListing(farmerASession, mrListing.id, {
      decision: 'APPROVE',
    });
    const soldOut = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      mrListing.id,
      { action: 'MARK_SOLD_OUT', reason: 'Committed to local FPO buyer' }
    );
    expect(soldOut.listingStatus).toBe('SOLD_OUT');
    const archived = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      mrListing.id,
      { action: 'ARCHIVE' }
    );
    expect(archived.listingStatus).toBe('ARCHIVED');
  });

  it('12. Enforces cross-tenant RBAC isolation & verifies Buyer Discovery API exposes ONLY PUBLISHED listings with zero private farmer PII', async () => {
    const dashboardA = await apiClient.getMarketplaceDashboard(farmerASession);
    const publishedA = dashboardA.items.find(
      (i) => i.listingStatus === 'PUBLISHED'
    )!;
    expect(publishedA).toBeDefined();

    // Cross-tenant Farmer B CANNOT view, edit, pause, moderate, delete, or stream media of Farmer A's listing
    await request(app.getHttpServer())
      .get(`/api/v1/marketplace/listings/${publishedA.id}`)
      .set(authHeaders(farmerBSession))
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/marketplace/listings/${publishedA.id}`)
      .set(authHeaders(farmerBSession))
      .send({ displayTitle: 'Cross-tenant hijack attempt' })
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/marketplace/listings/${publishedA.id}/moderate`)
      .set(authHeaders(farmerBSession))
      .send({ decision: 'REJECT', moderationNotes: 'Cross-tenant moderation' })
      .expect(404);

    if (publishedA.media.length > 0) {
      await request(app.getHttpServer())
        .get(
          `/api/v1/marketplace/listings/${publishedA.id}/media/${publishedA.media[0].id}/content`
        )
        .set(authHeaders(farmerBSession))
        .expect(404);
    }

    // Buyer Discovery Readiness API (called by Farmer B / prospective buyer) returns ONLY PUBLISHED listings
    const discovery = await apiClient.searchMarketplaceDiscoveryListings(
      farmerBSession,
      {
        cropName: 'Onion',
        qualityGrade: 'GRADE_A',
        location: 'Nashik',
        maxPriceInr: 3000,
      }
    );
    expect(discovery.totalReturned).toBe(1);
    const item = discovery.items[0];
    expect(item.id).toBe(publishedA.id);
    expect(item.cropName).toBe('Red Onion');
    expect(item.traceability.produceLotPublicDisplayId).toBeTruthy();
    expect(item.traceability.harvestPublicDisplayId).toBeTruthy();

    // Verify ZERO private PII (phone numbers, tenantId, userId, email) in discovery response
    const serialized = JSON.stringify(discovery);
    expect(serialized).not.toContain('+919823007001');
    expect(serialized).not.toContain('9823007001');
    expect(serialized).not.toContain(farmerASession.userId);
    expect(serialized).not.toContain(farmerASession.tenantId);
    expect(serialized).not.toContain('DRAFT');
    expect(serialized).not.toContain('ARCHIVED');
    expect(serialized).not.toContain('REJECTED');
  });

  it('13. Withdrawing or deleting a listing NEVER deletes or alters the underlying Produce Lot or Harvest Record and releases quantity back to lot availability', async () => {
    const dashboard = await apiClient.getMarketplaceDashboard(farmerASession);
    const draftToDelete = dashboard.items.find(
      (i) => i.displayTitle.includes('Idempotent Draft Onion Offer')
    )!;
    const publishedListing = dashboard.items.find(
      (i) => i.listingStatus === 'PUBLISHED'
    )!;

    // Delete the draft listing (1.5 QUINTAL)
    const delRes = await apiClient.deleteMarketplaceListing(
      farmerASession,
      draftToDelete.id,
      'Created by mistake'
    );
    expect(delRes.deleted).toBe(true);

    // Withdraw the published listing (12 QUINTAL) -> releases 12 QUINTAL back to lot
    const withdrawn = await apiClient.transitionMarketplaceListingStatus(
      farmerASession,
      publishedListing.id,
      { action: 'WITHDRAW', reason: 'Hold stock for next week' }
    );
    expect(withdrawn.listingStatus).toBe('WITHDRAWN');

    // Underlying Produce Lot & Harvest Record remain completely intact and unchanged!
    const lotsPage = await apiClient.listProduceLots(farmerASession);
    const primaryLot = lotsPage.items.find((l) => l.lotId === lotPrimaryId);
    expect(primaryLot).toBeDefined();
    expect(primaryLot!.quantity).toBe(20);
    expect(primaryLot!.lotStatus).toBe('STORED');

    const harvestsPage = await apiClient.listHarvests(farmerASession);
    const harvestRecord = harvestsPage.items.find(
      (h) => h.harvestId === harvestAId
    );
    expect(harvestRecord).toBeDefined();
    expect(harvestRecord!.quantity).toBe(35);

    // Remaining available quantity on lotPrimaryId reflects released draft (1.5 qtl) + withdrawn (12 qtl) + archived (1 qtl) -> only 500 kg (5 qtl) active draft remains -> 15 qtl available!
    const eligibleAfter = await apiClient.getEligibleProduceLots(farmerASession);
    const lotAvail = eligibleAfter.find((l) => l.produceLotId === lotPrimaryId)!;
    expect(lotAvail.remainingAvailableInLotUnit).toBeCloseTo(15, 2);

    // Discovery API now returns 0 published listings (withdrawn listing immediately hidden)
    const discoveryAfter = await apiClient.searchMarketplaceDiscoveryListings(
      farmerBSession,
      { cropName: 'Onion' }
    );
    expect(discoveryAfter.totalReturned).toBe(0);
  });

  it('14. Verifies immutable domain_audit_events logging and full persistence across application restart', async () => {
    const db = app.get(DatabaseFoundationService);
    const auditRes = await db.queryAsMigrator<{
      action_type: string;
      entity_type: string;
    }>(
      `SELECT action_type, entity_type
       FROM public.domain_audit_events
       WHERE tenant_id = $1 AND entity_type = 'MARKETPLACE_LISTING'`,
      [farmerASession.tenantId]
    );
    const eventTypes = new Set(auditRes.rows.map((r) => r.action_type));
    expect(eventTypes.has('MARKETPLACE_LISTING_CREATED')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_UPDATED')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_SUBMITTED_FOR_REVIEW')).toBe(
      true
    );
    expect(eventTypes.has('MARKETPLACE_LISTING_REJECTED')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_APPROVED')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_PAUSED')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_RESUMED')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_WITHDRAWN')).toBe(true);
    expect(eventTypes.has('MARKETPLACE_LISTING_DELETED')).toBe(true);

    // Check health/persistence integrity includes migration 0011 and zero missing media binaries
    const healthRes = await request(app.getHttpServer())
      .get('/api/v1/health/persistence')
      .expect(200);
    expect(
      Number(healthRes.body.operationalIntegrityChecks.migrationVersion)
    ).toBeGreaterThanOrEqual(13);
    expect(
      healthRes.body.operationalIntegrityChecks.photoStorageIntegrityStatus
    ).toBe('HEALTHY');

    // Close app completely and restart against the exact same PGLite data dir & storage dir
    await app.close();
    const restarted = await bootApp();
    app = restarted.instance;
    baseUrl = restarted.url;
    apiClient = restarted.client;

    const afterRestart = await apiClient.getMarketplaceDashboard(farmerASession);
    expect(afterRestart.totalCount).toBeGreaterThanOrEqual(3);
    const persistedWithdrawn = afterRestart.items.find((i) =>
      i.displayTitle.includes('Fresh Nashik Red Onion')
    )!;
    expect(persistedWithdrawn).toBeDefined();
    expect(persistedWithdrawn.listingStatus).toBe('WITHDRAWN');
    expect(persistedWithdrawn.media.length).toBe(1); // The uploaded MP4 video survived restart

    // Verify MP4 binary still streams after restart
    const postRestartToken = await apiClient.createMarketplaceMediaPlaybackToken(
      farmerASession,
      persistedWithdrawn.id,
      persistedWithdrawn.media[0].id
    );
    const postRestartPath = postRestartToken.streamUrl.startsWith('http')
      ? `${new URL(postRestartToken.streamUrl).pathname}${new URL(postRestartToken.streamUrl).search}`
      : postRestartToken.streamUrl;
    const postRestartRange = await request(app.getHttpServer())
      .get(postRestartPath)
      .set('Range', 'bytes=0-31')
      .expect(206);
    expect(postRestartRange.body.length).toBe(32);
  }, 45_000);

  it('15. Renders mobile-first Marketplace UI components in English, Hindi, and Marathi plus Produce Lots "List for Sale" button & Lightbox integration', async () => {
    const dashboard = await apiClient.getMarketplaceDashboard(farmerASession);
    const eligibleLots = await apiClient.getEligibleProduceLots(farmerASession);
    const sampleListing: MarketplaceListingResponseDto = dashboard.items[0];
    const noopAsync = async () => undefined;
    const noop = () => undefined;

    for (const locale of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[locale];

      const dashHtml = renderToStaticMarkup(
        React.createElement(MarketplaceDashboardScreen, {
          t,
          locale,
          session: { ...farmerASession, locale },
          apiClient,
          dashboard,
          eligibleLots,
          offlineDrafts: [],
          isOnline: true,
          isLoading: false,
          onBackToHome: noop,
          onRefresh: noop,
          onOpenCreateListing: noop,
          onOpenEditListing: noop,
          onTransitionListing: noopAsync,
          onModerateListing: noopAsync,
          onDeleteListing: noopAsync,
          onDeleteListingMedia: noopAsync,
          onSyncOfflineDraft: noopAsync,
          onDiscardOfflineDraft: noop,
        })
      );
      expect(dashHtml).toContain(t.marketplaceHeading.replace(/&/g, '&amp;'));
      expect(dashHtml).toContain(t.createListingButton.replace(/^\+\s*/, ''));
      expect(dashHtml).toContain(sampleListing.listingCode);
      expect(dashHtml).toContain('min-h-[44px]');

      const modalHtml = renderToStaticMarkup(
        React.createElement(CreateOrEditMarketplaceListingModal, {
          t,
          locale,
          session: { ...farmerASession, locale },
          apiClient,
          eligibleLots,
          initialProduceLotId: lotPrimaryId,
          editingListing: null,
          moderationRequired: true,
          isOnline: true,
          isSubmitting: false,
          onSubmitCreate: noopAsync,
          onSubmitUpdate: noopAsync,
          onSaveOfflineDraft: noop,
          onCancel: noop,
        })
      );
      expect(modalHtml).toContain(t.createListingModalTitle);
      expect(modalHtml).toContain(t.numericConfirmationText);
      expect(modalHtml).toContain(t.selectProduceLotStepLabel);
      expect(modalHtml).toContain('Red Onion');
    }

    // Verify ProduceLotsManagementScreen renders the GC-07 "List for Sale" action on eligible lots
    const lotsRes = await request(app.getHttpServer())
      .get('/api/v1/produce-lots')
      .set(authHeaders(farmerASession))
      .expect(200);
    const lotsHtml = renderToStaticMarkup(
      React.createElement(ProduceLotsManagementScreen, {
        t: FARMER_TRANSLATIONS.en,
        farms: [],
        plots: [],
        cropCycles: [],
        harvests: [],
        produceLots: lotsRes.body.items,
        inventoryOverview: null,
        onBackToHome: noop,
        onOpenRecordHarvest: noop,
        onOpenEditHarvest: noop,
        onOpenCreateProduceLot: noop,
        onOpenEditProduceLot: noop,
        onOpenUpdateStorage: noop,
        onListProduceLotForSale: noop,
      })
    );
    expect(lotsHtml).toContain(FARMER_TRANSLATIONS.en.listForSaleButton);

    // Verify ActivityMediaLightbox accepts mapped Marketplace media items
    const listingWithMedia = dashboard.items.find((i) => i.media.length > 0)!;
    const lbItem = mapMarketplaceMediaToLightboxItem(listingWithMedia.media[0]);
    const lbHtml = renderToStaticMarkup(
      React.createElement(ActivityMediaLightbox, {
        items: [lbItem],
        initialIndex: 0,
        session: farmerASession,
        apiClient,
        onClose: noop,
      })
    );
    expect(lbHtml).toContain(listingWithMedia.media[0].fileName);
  });
});
