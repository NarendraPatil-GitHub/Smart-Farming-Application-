import 'reflect-metadata';
import { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  CreateOrEditProduceLotModal,
  HomeHarvestProduceSection,
  PlotHarvestSummaryStrip,
  ProduceLotsManagementScreen,
  RecordHarvestModal,
  UpdateProduceLotStorageModal,
} from '../../src/frontend/components/HarvestProduceSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  buildCalibratedParcelPolygon,
  buildSubdividedPlotPolygon,
  lookupDistrictCenter,
} from '../../src/frontend/spatial/farmer-boundary-helper';

const VALID_1X1_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('WU-P0-34 — Harvest & Produce Lot Management (Domain, Quantity Reconciliation, Storage, FILE_OBJECT_STORAGE, Offline Idempotency, RLS & Farmer UI)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;

  let tenantASession: ActiveFarmerSession;
  let tenantAFarmId: string;
  let tenantAParcelId: string;
  let tenantAOnionPlotId: string;
  let tenantATomatoPlotId: string;
  let tenantAOnionCropCycleId: string;
  let tenantATomatoCropCycleId: string;

  let tenantBSession: ActiveFarmerSession;

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
    });
    await app.init();
    const server = await app.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);

    // Bootstrap Tenant A (Farmer in Nashik, Maharashtra)
    const bootA = await apiClient.bootstrapWorkspace({
      farmerName: 'Shankar Pandurang Shinde',
      phoneE164: '+919822334455',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: 'Lasalgaon Onion & Tomato Producer Kutumb',
    });
    tenantASession = {
      tenantId: bootA.tenantId,
      tenantCode: bootA.tenantCode,
      workspaceName: bootA.workspaceName,
      userId: bootA.farmer.userId,
      publicDisplayId: bootA.farmer.publicDisplayId,
      displayName: bootA.farmer.displayName,
      phoneE164: bootA.farmer.phoneE164 ?? '+919822334455',
      primaryRole: bootA.farmer.primaryRole,
      locale: 'en',
    };

    const center = lookupDistrictCenter('MH', 'Nashik');
    const calibrated = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 4.0,
    });

    const farmA = await apiClient.createFarm(tenantASession, {
      farmName: 'Lasalgaon Krishi Estate',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: calibrated.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    tenantAFarmId = farmA.farmId;

    const parcelA = await apiClient.createParcel(tenantASession, {
      farmId: tenantAFarmId,
      parcelName: 'Gat 142 Canal Side Parcel',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      surveyOrGatNumber: '142/2A',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: calibrated.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
    });
    tenantAParcelId = parcelA.parcelId;

    const westSub = buildSubdividedPlotPolygon({
      parentBoundary: parcelA.boundaryGeoJson,
      preset: 'WEST_HALF',
    });
    const onionPlot = await apiClient.createPlot(tenantASession, {
      farmId: tenantAFarmId,
      parcelId: tenantAParcelId,
      plotName: 'Plot B1 — Lasalgaon Red Onion',
      declaredAreaHectares: westSub.computedAreaHectares,
      boundaryGeoJson: westSub.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    tenantAOnionPlotId = onionPlot.plotId;

    const eastSub = buildSubdividedPlotPolygon({
      parentBoundary: parcelA.boundaryGeoJson,
      preset: 'EAST_HALF',
    });
    const tomatoPlot = await apiClient.createPlot(tenantASession, {
      farmId: tenantAFarmId,
      parcelId: tenantAParcelId,
      plotName: 'Plot B2 — Abhinav Tomato',
      declaredAreaHectares: eastSub.computedAreaHectares,
      boundaryGeoJson: eastSub.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    tenantATomatoPlotId = tomatoPlot.plotId;

    // Create active crop cycles on both plots
    const onionCycle = await apiClient.createCropCycle(tenantASession, {
      farmId: tenantAFarmId,
      plotId: tenantAOnionPlotId,
      cropName: 'Lasalgaon Red Onion',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      varietyOrSeedName: 'Bhima Kiran',
      season: 'RABI',
      sowingDate: '2026-06-10',
      expectedHarvestDate: '2026-10-15',
      initialStatus: 'ACTIVE',
    });
    tenantAOnionCropCycleId = onionCycle.cropCycleId;

    const tomatoCycle = await apiClient.createCropCycle(tenantASession, {
      farmId: tenantAFarmId,
      plotId: tenantATomatoPlotId,
      cropName: 'Hybrid Tomato',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      varietyOrSeedName: 'Abhinav F1',
      season: 'KHARIF',
      sowingDate: '2026-06-15',
      expectedHarvestDate: '2026-09-25',
      initialStatus: 'ACTIVE',
    });
    tenantATomatoCropCycleId = tomatoCycle.cropCycleId;

    // Bootstrap Tenant B for RLS & cross-tenant isolation tests
    const bootB = await apiClient.bootstrapWorkspace({
      farmerName: 'Suresh Deshmukh',
      phoneE164: '+919890123456',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'mr',
      villageOrFarmGroupName: 'Sangli Turmeric Kutumb',
    });
    tenantBSession = {
      tenantId: bootB.tenantId,
      tenantCode: bootB.tenantCode,
      workspaceName: bootB.workspaceName,
      userId: bootB.farmer.userId,
      publicDisplayId: bootB.farmer.publicDisplayId,
      displayName: bootB.farmer.displayName,
      phoneE164: bootB.farmer.phoneE164 ?? '+919890123456',
      primaryRole: bootB.farmer.primaryRole,
      locale: 'mr',
    };
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. [Harvest Creation, Multiple Harvest Events, Linked HARVEST Activity, Photo Storage & Offline Idempotency] records multiple harvest events per crop cycle, automatically links a HARVEST farm activity, stores photos via FILE_OBJECT_STORAGE, and deduplicates offline retries', async () => {
    // 1a. Reject invalid harvest date earlier than crop sowingDate (2026-06-10)
    let earlyDateErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createHarvest(tenantASession, {
        plotId: tenantAOnionPlotId,
        cropCycleId: tenantAOnionCropCycleId,
        harvestDate: '2026-05-20',
        quantity: 50,
        unit: 'QUINTAL',
        harvestNotes: 'Invalid date before sowing',
      });
    } catch (err) {
      earlyDateErr = err as FarmerApiClientError;
    }
    expect(earlyDateErr).toBeInstanceOf(FarmerApiClientError);
    expect(earlyDateErr?.status).toBe(422);
    expect(earlyDateErr?.errorCode).toBe('ERR_HARVEST_DATE_BEFORE_SOWING');

    // 1b. Reject zero or negative harvest quantity
    let zeroQtyErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createHarvest(tenantASession, {
        plotId: tenantAOnionPlotId,
        cropCycleId: tenantAOnionCropCycleId,
        harvestDate: '2026-10-10',
        quantity: 0,
        unit: 'QUINTAL',
        harvestNotes: 'Zero quantity check',
      });
    } catch (err) {
      zeroQtyErr = err as FarmerApiClientError;
    }
    expect(zeroQtyErr).toBeInstanceOf(FarmerApiClientError);
    expect(zeroQtyErr?.status).toBe(422);
    expect(zeroQtyErr?.errorCode).toBe('ERR_INVALID_HARVEST_QUANTITY');

    // 1c. Record First Harvest (MAIN_HARVEST) of 120 QUINTAL (12,000 kg) with photo evidence
    const mainOnionHarvest = await apiClient.createHarvest(tenantASession, {
      plotId: tenantAOnionPlotId,
      cropCycleId: tenantAOnionCropCycleId,
      harvestDate: '2026-10-12',
      harvestType: 'MAIN_HARVEST',
      quantity: 120,
      unit: 'QUINTAL',
      estimatedQualityGrade: 'GRADE_A',
      harvestingMethod: 'MANUAL_HAND',
      labourCount: 14,
      harvestCostInr: 7000,
      harvestNotes: 'Main fieldcured red onion bulb harvest',
      photos: [
        {
          fileName: 'lasalgaon_onion_harvest_main.png',
          mimeType: 'image/png',
          base64Content: VALID_1X1_PNG_BASE64,
          caption: 'Cured Grade A red onions in field',
        },
      ],
    });

    expect(mainOnionHarvest.harvestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(mainOnionHarvest.publicDisplayId).toContain('-MH-HRV-');
    expect(mainOnionHarvest.cropName).toBe('Lasalgaon Red Onion');
    expect(mainOnionHarvest.varietyOrSeedName).toBe('Bhima Kiran');
    expect(mainOnionHarvest.quantity).toBe(120);
    expect(mainOnionHarvest.unit).toBe('QUINTAL');
    expect(mainOnionHarvest.unitDimension).toBe('WEIGHT_MASS');
    expect(mainOnionHarvest.qualityDeclarationType).toBe('FARMER_SELF_DECLARED');
    expect(mainOnionHarvest.farmerFriendlyQualityDeclarationLabel).toContain(
      'Not Lab Certified'
    );
    expect(mainOnionHarvest.reconciliation.totalHarvestedQuantity).toBe(120);
    expect(mainOnionHarvest.reconciliation.allocatedToLotsQuantity).toBe(0);
    expect(mainOnionHarvest.reconciliation.availableForLotQuantity).toBe(120);
    expect(mainOnionHarvest.reconciliation.totalHarvestedKgEquivalent).toBe(
      12000
    );
    expect(mainOnionHarvest.linkedFarmActivityId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(mainOnionHarvest.photos).toHaveLength(1);
    expect(mainOnionHarvest.photos[0].presignedDownloadUrl).toContain(
      'X-Mock-Expires=900'
    );

    // Verify the linked HARVEST activity was automatically created in public.farm_activities
    const timeline = await apiClient.listActivities(tenantASession, {
      cropCycleId: tenantAOnionCropCycleId,
      activityType: 'HARVEST',
    });
    expect(timeline.totalCount).toBe(1);
    expect(timeline.items[0].activityId).toBe(
      mainOnionHarvest.linkedFarmActivityId
    );
    expect(timeline.items[0].quantity).toBe(120);

    // 1d. Record Multiple Pickings on Tomato Crop Cycle (PARTIAL_HARVEST + SUBSEQUENT_HARVEST in CRATE units)
    const partialTomatoPicking1 = await apiClient.createHarvest(
      tenantASession,
      {
        plotId: tenantATomatoPlotId,
        cropCycleId: tenantATomatoCropCycleId,
        harvestDate: '2026-09-05',
        harvestType: 'PARTIAL_HARVEST',
        quantity: 80,
        unit: 'CRATE',
        estimatedQualityGrade: 'GRADE_A',
        harvestNotes: 'First picking of ripe red tomatoes (80 plastic crates)',
      }
    );
    expect(partialTomatoPicking1.unit).toBe('CRATE');
    expect(partialTomatoPicking1.unitDimension).toBe('COUNT_CONTAINER');
    expect(
      partialTomatoPicking1.reconciliation.totalHarvestedKgEquivalent
    ).toBeNull();

    // 1e. Offline-first retry idempotency via clientHarvestId on second tomato picking
    const offlineHarvestIdempotencyKey = 'offline-tomato-picking-2-key';
    const firstOfflineSync = await apiClient.createHarvest(tenantASession, {
      plotId: tenantATomatoPlotId,
      cropCycleId: tenantATomatoCropCycleId,
      clientHarvestId: offlineHarvestIdempotencyKey,
      harvestDate: '2026-09-12',
      harvestType: 'SUBSEQUENT_HARVEST',
      quantity: 95,
      unit: 'CRATE',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Second tomato picking recorded offline',
    });
    expect(firstOfflineSync.deduplicatedRetry).toBe(false);

    const retryOfflineSync = await apiClient.createHarvest(tenantASession, {
      plotId: tenantATomatoPlotId,
      cropCycleId: tenantATomatoCropCycleId,
      clientHarvestId: offlineHarvestIdempotencyKey,
      harvestDate: '2026-09-12',
      harvestType: 'SUBSEQUENT_HARVEST',
      quantity: 95,
      unit: 'CRATE',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Second tomato picking recorded offline',
    });
    expect(retryOfflineSync.harvestId).toBe(firstOfflineSync.harvestId);
    expect(retryOfflineSync.deduplicatedRetry).toBe(true);

    const tomatoHarvests = await apiClient.listHarvests(tenantASession, {
      cropCycleId: tenantATomatoCropCycleId,
    });
    expect(tomatoHarvests.totalCount).toBe(2);
  });

  it('2. [Produce Lot Creation, Cross-Unit Subdivision, Quantity Reconciliation & Over-Allocation Prevention] divides a harvest into multiple produce lots across compatible weight units and enforces strict quantity boundaries', async () => {
    const onionHarvests = await apiClient.listHarvests(tenantASession, {
      cropCycleId: tenantAOnionCropCycleId,
    });
    expect(onionHarvests.totalCount).toBe(1);
    const onionHarvest = onionHarvests.items[0]; // 120 QUINTAL = 12,000 KG

    // 2a. Reject incompatible unit family (e.g. trying to create a CRATE lot from a QUINTAL weight harvest)
    let incompatibleUnitErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createProduceLot(tenantASession, {
        harvestId: onionHarvest.harvestId,
        quantity: 50,
        unit: 'CRATE',
        qualityGrade: 'GRADE_A',
      });
    } catch (err) {
      incompatibleUnitErr = err as FarmerApiClientError;
    }
    expect(incompatibleUnitErr).toBeInstanceOf(FarmerApiClientError);
    expect(incompatibleUnitErr?.status).toBe(422);
    expect(incompatibleUnitErr?.errorCode).toBe('ERR_INCOMPATIBLE_PRODUCE_UNIT');

    // 2b. Create Lot 1: 70 QUINTAL (7,000 kg) Grade A Large Bulbs stored in Farm Kanda Chawl
    const lot1GradeA = await apiClient.createProduceLot(tenantASession, {
      harvestId: onionHarvest.harvestId,
      quantity: 70,
      unit: 'QUINTAL',
      separationBasis: 'QUALITY',
      qualityGrade: 'GRADE_A',
      qualityNotes: '55mm+ uniform red bulbs, dry outer skin',
      visualQualityObservations: 'Deep red, zero sprouting',
      storageType: 'FARM_STORAGE',
      storageLocationName: 'Lasalgaon Kanda Chawl Shed #1',
      storageDate: '2026-10-13',
      packagingType: '50 kg Jute Mesh Bags',
      bagOrCrateCount: 140,
      photos: [
        {
          fileName: 'lot1_grade_a_kanda_chawl.png',
          mimeType: 'image/png',
          base64Content: VALID_1X1_PNG_BASE64,
          caption: '140 jute bags stacked in ventilated Kanda Chawl',
        },
      ],
    });

    expect(lot1GradeA.lotId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(lot1GradeA.publicDisplayId).toContain('-MH-LOT-');
    expect(lot1GradeA.quantity).toBe(70);
    expect(lot1GradeA.unit).toBe('QUINTAL');
    expect(lot1GradeA.quantityKgEquivalent).toBe(7000);
    expect(lot1GradeA.qualityGrade).toBe('GRADE_A');
    expect(lot1GradeA.qualityDeclarationType).toBe('FARMER_SELF_DECLARED');
    expect(lot1GradeA.farmerFriendlyQualityDeclarationLabel).toContain(
      'Not Lab Certified'
    );
    // Since storageType was provided at creation, status transitions automatically to STORED
    expect(lot1GradeA.lotStatus).toBe('STORED');
    expect(lot1GradeA.bagOrCrateCount).toBe(140);
    expect(lot1GradeA.photos).toHaveLength(1);

    // 2c. Create Lot 2 from the same harvest using a different compatible weight unit: 3,500 KG (= 35 QUINTAL) Grade B
    const lot2GradeB = await apiClient.createProduceLot(tenantASession, {
      harvestId: onionHarvest.harvestId,
      quantity: 3500,
      unit: 'KG',
      separationBasis: 'SIZE',
      qualityGrade: 'GRADE_B',
      qualityNotes: 'Medium 40-50mm bulbs for local market',
    });

    expect(lot2GradeB.quantity).toBe(3500);
    expect(lot2GradeB.unit).toBe('KG');
    expect(lot2GradeB.quantityKgEquivalent).toBe(3500);
    expect(lot2GradeB.lotStatus).toBe('HARVESTED');

    // 2d. Verify parent harvest quantity reconciliation: 120 QUINTAL total - (70 + 35) = 15 QUINTAL (1,500 kg) remaining
    const refreshedHarvest = await apiClient.getHarvest(
      tenantASession,
      onionHarvest.harvestId
    );
    expect(refreshedHarvest.reconciliation.totalHarvestedQuantity).toBe(120);
    expect(refreshedHarvest.reconciliation.allocatedToLotsQuantity).toBe(105);
    expect(refreshedHarvest.reconciliation.availableForLotQuantity).toBe(15);
    expect(refreshedHarvest.reconciliation.totalHarvestedKgEquivalent).toBe(
      12000
    );
    expect(refreshedHarvest.reconciliation.allocatedToLotsKgEquivalent).toBe(
      10500
    );
    expect(refreshedHarvest.reconciliation.availableForLotKgEquivalent).toBe(
      1500
    );
    expect(refreshedHarvest.reconciliation.lotCount).toBe(2);

    // 2e. Prevent over-allocation: trying to create a 20 QUINTAL lot when only 15 QUINTAL remain
    let overAllocErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createProduceLot(tenantASession, {
        harvestId: onionHarvest.harvestId,
        quantity: 20,
        unit: 'QUINTAL',
        qualityGrade: 'GRADE_C',
      });
    } catch (err) {
      overAllocErr = err as FarmerApiClientError;
    }
    expect(overAllocErr).toBeInstanceOf(FarmerApiClientError);
    expect(overAllocErr?.status).toBe(422);
    expect(overAllocErr?.errorCode).toBe(
      'ERR_PRODUCE_LOT_EXCEEDS_AVAILABLE_HARVEST'
    );
    expect(overAllocErr?.farmerFriendlyMessage).toContain('15 QUINTAL');

    // 2f. Prevent reducing harvest quantity below already-allocated lots (105 QUINTAL allocated)
    let reduceHarvestErr: FarmerApiClientError | null = null;
    try {
      await apiClient.updateHarvest(tenantASession, onionHarvest.harvestId, {
        quantity: 90,
        unit: 'QUINTAL',
      });
    } catch (err) {
      reduceHarvestErr = err as FarmerApiClientError;
    }
    expect(reduceHarvestErr).toBeInstanceOf(FarmerApiClientError);
    expect(reduceHarvestErr?.status).toBe(422);
    expect(reduceHarvestErr?.errorCode).toBe(
      'ERR_HARVEST_BELOW_ALLOCATED_LOTS'
    );
  });

  it('3. [Storage Updates, Inventory Visibility & Lot Lifecycle Scope Enforcement] updates lot storage details, computes accurate inventory overview, and blocks manual commercial marketplace statuses', async () => {
    const onionLots = await apiClient.listProduceLots(tenantASession, {
      cropCycleId: tenantAOnionCropCycleId,
    });
    expect(onionLots.totalCount).toBe(2);

    const lot2GradeB = onionLots.items.find((l) => l.qualityGrade === 'GRADE_B')!;
    expect(lot2GradeB.lotStatus).toBe('HARVESTED');

    // 3a. Update storage details for Lot 2 via PATCH /api/v1/produce-lots/:id/storage
    const storedLot2 = await apiClient.updateProduceLotStorage(
      tenantASession,
      lot2GradeB.lotId,
      {
        storageType: 'COLD_STORAGE',
        storageLocationName: 'Niphad Agro Cold Storage Chamber 3',
        storageDate: '2026-10-14',
        packagingType: '50 kg Mesh Sacks',
        bagOrCrateCount: 70,
        storageNotes: 'Maintained at 25°C dry ventilation',
        lotStatus: 'STORED',
      }
    );
    expect(storedLot2.lotStatus).toBe('STORED');
    expect(storedLot2.storageType).toBe('COLD_STORAGE');
    expect(storedLot2.storageLocationName).toBe(
      'Niphad Agro Cold Storage Chamber 3'
    );
    expect(storedLot2.bagOrCrateCount).toBe(70);

    // 3b. Create a crate-based Produce Lot from Tomato Harvest 1 (60 CRATE out of 80 CRATE)
    const tomatoHarvests = await apiClient.listHarvests(tenantASession, {
      cropCycleId: tenantATomatoCropCycleId,
    });
    const picking1 = tomatoHarvests.items.find((h) => h.quantity === 80)!;

    const tomatoCrateLot = await apiClient.createProduceLot(tenantASession, {
      harvestId: picking1.harvestId,
      quantity: 60,
      unit: 'CRATE',
      separationBasis: 'PACKAGING',
      qualityGrade: 'GRADE_A',
      storageType: 'FARM_STORAGE',
      storageLocationName: 'Packhouse Shade Net',
      packagingType: '20 kg Plastic Crates',
      bagOrCrateCount: 60,
    });
    expect(tomatoCrateLot.unit).toBe('CRATE');
    expect(tomatoCrateLot.lotStatus).toBe('STORED');

    // 3c. Verify Inventory Overview calculations across Weight (KG) and Container (CRATE) produce
    const inventory = await apiClient.getProduceInventoryOverview(
      tenantASession
    );
    expect(inventory.totalHarvestCount).toBe(3); // 1 onion + 2 tomato
    expect(inventory.totalProduceLotCount).toBe(3); // 2 onion + 1 tomato
    // Weight metrics: 120 quintals = 12,000 kg harvested; 7,000 + 3,500 = 10,500 kg in lots (both STORED); 1,500 kg available
    expect(inventory.totalHarvestedWeightKg).toBe(12000);
    expect(inventory.totalAllocatedToLotsWeightKg).toBe(10500);
    expect(inventory.totalAvailableForLotsWeightKg).toBe(1500);
    expect(inventory.totalStoredWeightKg).toBe(10500);
    expect(inventory.totalRemainingActiveLotWeightKg).toBe(12000);
    // Container metrics: 80 + 95 = 175 crates harvested; 60 crates in lot; 115 crates available
    expect(inventory.totalHarvestedContainerCount).toBe(175);
    expect(inventory.totalAllocatedToLotsContainerCount).toBe(60);
    expect(inventory.totalAvailableForLotsContainerCount).toBe(115);

    // 3d. Enforce WU-P0-34 scope boundary: manual transition to commercial statuses (SOLD / RESERVED / DISPATCHED) is blocked
    const fakeSoldAttempt = await request(app.getHttpServer())
      .patch(`/api/v1/produce-lots/${lot2GradeB.lotId}`)
      .set('x-tenant-id', tenantASession.tenantId)
      .set('x-user-id', tenantASession.userId)
      .send({
        lotStatus: 'SOLD',
      });
    expect(fakeSoldAttempt.status).toBe(422);
    expect(fakeSoldAttempt.body.errorCode).toBe(
      'ERR_LOT_COMMERCIAL_STATUS_REQUIRES_MARKETPLACE'
    );

    // 3e. Closing a lot (CLOSED) is permitted and reduces remaining active lot inventory
    const closedLot2 = await apiClient.updateProduceLot(
      tenantASession,
      lot2GradeB.lotId,
      {
        lotStatus: 'CLOSED',
        farmerNotes: 'Used for household & local village distribution',
      }
    );
    expect(closedLot2.lotStatus).toBe('CLOSED');

    const inventoryAfterClose = await apiClient.getProduceInventoryOverview(
      tenantASession
    );
    expect(inventoryAfterClose.totalRemainingActiveLotWeightKg).toBe(8500);
  });

  it('4. [Tenant Isolation & Passive Landowner Operational Access Enforcement] blocks cross-tenant access and passive landowner modification on harvests and produce lots', async () => {
    const tenantAHarvests = await apiClient.listHarvests(tenantASession);
    const tenantALots = await apiClient.listProduceLots(tenantASession);
    expect(tenantAHarvests.totalCount).toBe(3);
    expect(tenantALots.totalCount).toBe(3);

    // 4a. Tenant B sees zero harvests and zero produce lots
    const tenantBHarvests = await apiClient.listHarvests(tenantBSession);
    const tenantBLots = await apiClient.listProduceLots(tenantBSession);
    expect(tenantBHarvests.totalCount).toBe(0);
    expect(tenantBLots.totalCount).toBe(0);

    // 4b. Tenant B cannot fetch or modify Tenant A's harvest or produce lot by ID
    let crossHarvestErr: FarmerApiClientError | null = null;
    try {
      await apiClient.getHarvest(
        tenantBSession,
        tenantAHarvests.items[0].harvestId
      );
    } catch (err) {
      crossHarvestErr = err as FarmerApiClientError;
    }
    expect(crossHarvestErr?.status).toBe(404);

    let crossLotErr: FarmerApiClientError | null = null;
    try {
      await apiClient.updateProduceLotStorage(
        tenantBSession,
        tenantALots.items[0].lotId,
        {
          storageType: 'WAREHOUSE',
        }
      );
    } catch (err) {
      crossLotErr = err as FarmerApiClientError;
    }
    expect(crossLotErr?.status).toBe(404);

    // 4c. Passive LAND_OWNER in Tenant A without operational access cannot record harvests or create produce lots
    const passiveOwnerRes = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('x-tenant-id', tenantASession.tenantId)
      .set('x-user-id', tenantASession.userId)
      .send({
        displayName: 'Passive Record Landowner',
        phoneE164: '+919822998877',
        role: 'LAND_OWNER',
      });
    expect(passiveOwnerRes.status).toBe(201);
    const passiveOwnerUserId = passiveOwnerRes.body.userId;

    const passiveHarvestAttempt = await request(app.getHttpServer())
      .post('/api/v1/harvests')
      .set('x-tenant-id', tenantASession.tenantId)
      .set('x-user-id', passiveOwnerUserId)
      .send({
        plotId: tenantAOnionPlotId,
        cropCycleId: tenantAOnionCropCycleId,
        harvestDate: '2026-10-16',
        quantity: 10,
        unit: 'QUINTAL',
        harvestNotes: 'Unauthorized passive owner harvest attempt',
      });
    expect(passiveHarvestAttempt.status).toBe(403);
    expect(passiveHarvestAttempt.body.errorCode).toBe(
      'ERR_FARM_OPERATIONAL_ACCESS_DENIED'
    );
  });

  it('5. [Farmer UI & Trilingual Component Rendering] renders HomeHarvestProduceSection, PlotHarvestSummaryStrip, ProduceLotsManagementScreen, RecordHarvestModal, CreateOrEditProduceLotModal, and UpdateProduceLotStorageModal in English, Hindi, and Marathi', async () => {
    const [
      farmsRes,
      plotsRes,
      cropsRes,
      harvestsRes,
      lotsRes,
      inventoryRes,
    ] = await Promise.all([
      apiClient.listFarms(tenantASession),
      apiClient.listPlots(tenantASession),
      apiClient.listCropCycles(tenantASession),
      apiClient.listHarvests(tenantASession),
      apiClient.listProduceLots(tenantASession),
      apiClient.getProduceInventoryOverview(tenantASession),
    ]);

    for (const locale of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[locale];

      const homeHarvestHtml = renderToStaticMarkup(
        React.createElement(HomeHarvestProduceSection, {
          t,
          farms: farmsRes.items,
          plots: plotsRes.items,
          cropCycles: cropsRes.items,
          harvests: harvestsRes.items,
          produceLots: lotsRes.items,
          inventoryOverview: inventoryRes,
          pendingOfflineHarvests: [],
          onOpenRecordHarvest: () => {},
          onOpenCreateProduceLot: () => {},
          onOpenUpdateStorage: () => {},
          onOpenManageProduceScreen: () => {},
        })
      );
      expect(homeHarvestHtml).toContain(
        t.harvestSectionHeading.replace(/&/g, '&amp;')
      );
      expect(homeHarvestHtml).toContain('Lasalgaon Red Onion');
      expect(homeHarvestHtml).toContain(t.selfDeclaredQualityDisclaimer);

      const plotStripHtml = renderToStaticMarkup(
        React.createElement(PlotHarvestSummaryStrip, {
          t,
          plot: plotsRes.items[0],
          plotCropCycles: cropsRes.items.filter(
            (c) => c.plotId === plotsRes.items[0].plotId
          ),
          plotHarvests: harvestsRes.items.filter(
            (h) => h.plotId === plotsRes.items[0].plotId
          ),
          plotProduceLots: lotsRes.items.filter(
            (l) => l.plotId === plotsRes.items[0].plotId
          ),
          onRecordHarvestForPlot: () => {},
          onCreateProduceLotForHarvest: () => {},
          onOpenManageProduceForPlot: () => {},
        })
      );
      expect(plotStripHtml).toContain(t.recordHarvestButton);

      const produceScreenHtml = renderToStaticMarkup(
        React.createElement(ProduceLotsManagementScreen, {
          t,
          farms: farmsRes.items,
          plots: plotsRes.items,
          cropCycles: cropsRes.items,
          harvests: harvestsRes.items,
          produceLots: lotsRes.items,
          inventoryOverview: inventoryRes,
          onBackToHome: () => {},
          onOpenRecordHarvest: () => {},
          onOpenEditHarvest: () => {},
          onOpenCreateProduceLot: () => {},
          onOpenEditProduceLot: () => {},
          onOpenUpdateStorage: () => {},
        })
      );
      expect(produceScreenHtml).toContain(
        t.produceLotsScreenHeading.replace(/&/g, '&amp;')
      );
      expect(produceScreenHtml).toContain('Lasalgaon Kanda Chawl Shed #1');
      expect(produceScreenHtml).toContain(t.selfDeclaredQualityDisclaimer);

      const recordHarvestModalHtml = renderToStaticMarkup(
        React.createElement(RecordHarvestModal, {
          t,
          isSubmitting: false,
          plots: plotsRes.items,
          cropCycles: cropsRes.items,
          initialPlotId: tenantAOnionPlotId,
          onSubmit: async () => null,
          onOfferCreateProduceLot: () => {},
          onCancel: () => {},
        })
      );
      expect(recordHarvestModalHtml).toContain(t.recordHarvestModalTitle);

      const createLotModalHtml = renderToStaticMarkup(
        React.createElement(CreateOrEditProduceLotModal, {
          t,
          isSubmitting: false,
          harvests: harvestsRes.items,
          initialHarvestId: harvestsRes.items[0].harvestId,
          onSubmitCreate: async () => {},
          onSubmitUpdate: async () => {},
          onCancel: () => {},
        })
      );
      expect(createLotModalHtml).toContain(t.createProduceLotModalTitle);
      expect(createLotModalHtml).toContain(t.selfDeclaredQualityDisclaimer);

      const updateStorageModalHtml = renderToStaticMarkup(
        React.createElement(UpdateProduceLotStorageModal, {
          t,
          isSubmitting: false,
          lot: lotsRes.items[0],
          onSubmit: async () => {},
          onCancel: () => {},
        })
      );
      expect(updateStorageModalHtml).toContain(t.updateStorageModalTitle);
    }
  });
});
