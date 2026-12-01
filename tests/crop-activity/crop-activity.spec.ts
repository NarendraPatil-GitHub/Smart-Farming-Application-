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
  CropActivityTimelineModal,
  HomeMyCropsSection,
  PlotCropAndActivitiesCard,
  RecordActivityModal,
  StartCropModal,
} from '../../src/frontend/components/CropActivitySection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  buildCalibratedParcelPolygon,
  buildSubdividedPlotPolygon,
  lookupDistrictCenter,
} from '../../src/frontend/spatial/farmer-boundary-helper';

const VALID_1X1_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('WU-P0-33 — Crop Cycle & Farm Activity Management (Domain, Persistence, FILE_OBJECT_STORAGE, Offline Idempotency, RLS & Farmer UI)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;

  let tenantASession: ActiveFarmerSession;
  let tenantAFarmId: string;
  let tenantAParcelId: string;
  let tenantAWestPlotId: string;
  let tenantAEastPlotId: string;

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

    // Bootstrap Tenant A (Primary Farmer in Nashik)
    const bootA = await apiClient.bootstrapWorkspace({
      farmerName: 'Dnyaneshwar Keshav Gaikwad',
      phoneE164: '+919850112233',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: 'Dindori Grape & Vegetable Kutumb',
    });
    tenantASession = {
      tenantId: bootA.tenantId,
      tenantCode: bootA.tenantCode,
      workspaceName: bootA.workspaceName,
      userId: bootA.farmer.userId,
      publicDisplayId: bootA.farmer.publicDisplayId,
      displayName: bootA.farmer.displayName,
      phoneE164: bootA.farmer.phoneE164 ?? '+919850112233',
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
      farmName: 'Godavari Valley Horticulture Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Dindori',
      villageName: 'Vani',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: calibrated.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    tenantAFarmId = farmA.farmId;

    const parcelA = await apiClient.createParcel(tenantASession, {
      farmId: tenantAFarmId,
      parcelName: 'Gat 88 River Bank Field',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Dindori',
      villageName: 'Vani',
      surveyOrGatNumber: '88/1',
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
    const westPlot = await apiClient.createPlot(tenantASession, {
      farmId: tenantAFarmId,
      parcelId: tenantAParcelId,
      plotName: 'West Plot A1 — Grape & Onion',
      declaredAreaHectares: westSub.computedAreaHectares,
      boundaryGeoJson: westSub.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    tenantAWestPlotId = westPlot.plotId;

    const eastSub = buildSubdividedPlotPolygon({
      parentBoundary: parcelA.boundaryGeoJson,
      preset: 'EAST_HALF',
    });
    const eastPlot = await apiClient.createPlot(tenantASession, {
      farmId: tenantAFarmId,
      parcelId: tenantAParcelId,
      plotName: 'East Plot A2 — Soybean & Wheat',
      declaredAreaHectares: eastSub.computedAreaHectares,
      boundaryGeoJson: eastSub.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'WELL_BOREWELL',
      initialStatus: 'ACTIVE',
    });
    tenantAEastPlotId = eastPlot.plotId;

    // Bootstrap Tenant B (Separate Farmer in Pune for Cross-Tenant RLS verification)
    const bootB = await apiClient.bootstrapWorkspace({
      farmerName: 'Vitthalrao Pawar',
      phoneE164: '+919823445566',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'mr',
      villageOrFarmGroupName: 'Baramati Krishi Pariwar',
    });
    tenantBSession = {
      tenantId: bootB.tenantId,
      tenantCode: bootB.tenantCode,
      workspaceName: bootB.workspaceName,
      userId: bootB.farmer.userId,
      publicDisplayId: bootB.farmer.publicDisplayId,
      displayName: bootB.farmer.displayName,
      phoneE164: bootB.farmer.phoneE164 ?? '+919823445566',
      primaryRole: bootB.farmer.primaryRole,
      locale: 'mr',
    };
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. [Crop Cycle Creation & Validation] creates an active crop cycle on a plot, validates sowing vs harvest dates, and prevents overlapping active crop cycles on the same plot', async () => {
    // 1a. Reject invalid dates where expectedHarvestDate < sowingDate
    let invalidDateError: FarmerApiClientError | null = null;
    try {
      await apiClient.createCropCycle(tenantASession, {
        farmId: tenantAFarmId,
        plotId: tenantAWestPlotId,
        cropName: 'Nashik Red Onion',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        varietyOrSeedName: 'N-53 Red',
        season: 'KHARIF',
        sowingDate: '2026-07-15',
        expectedHarvestDate: '2026-06-01', // Earlier than sowingDate!
      });
    } catch (err) {
      invalidDateError = err as FarmerApiClientError;
    }
    expect(invalidDateError).toBeInstanceOf(FarmerApiClientError);
    expect(invalidDateError?.status).toBe(422);
    expect(invalidDateError?.errorCode).toBe('ERR_INVALID_CROP_CYCLE_DATES');

    // 1b. Create valid ACTIVE Kharif crop cycle on West Plot A1
    const activeOnionCycle = await apiClient.createCropCycle(tenantASession, {
      farmId: tenantAFarmId,
      plotId: tenantAWestPlotId,
      cropName: 'Nashik Red Onion',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      varietyOrSeedName: 'Bhima Super',
      season: 'KHARIF',
      sowingDate: '2026-06-15',
      expectedHarvestDate: '2026-10-20',
      initialStatus: 'ACTIVE',
      notes: 'Raised bed planting with drip laterals',
    });

    expect(activeOnionCycle.cropCycleId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(activeOnionCycle.publicDisplayId).toContain('-MH-CRP-');
    expect(activeOnionCycle.lifecycleStatus).toBe('ACTIVE');
    expect(activeOnionCycle.farmerFriendlyStatusLabel).toBe('Growing in Field');
    expect(activeOnionCycle.varietyOrSeedName).toBe('Bhima Super');

    // 1c. Reject overlapping ACTIVE crop cycle on the same plot
    let overlapError: FarmerApiClientError | null = null;
    try {
      await apiClient.createCropCycle(tenantASession, {
        farmId: tenantAFarmId,
        plotId: tenantAWestPlotId,
        cropName: 'Overlapping Tomato Crop',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        season: 'KHARIF',
        sowingDate: '2026-08-01',
        expectedHarvestDate: '2026-11-15',
        initialStatus: 'ACTIVE',
      });
    } catch (err) {
      overlapError = err as FarmerApiClientError;
    }
    expect(overlapError).toBeInstanceOf(FarmerApiClientError);
    expect(overlapError?.status).toBe(422);
    expect(overlapError?.errorCode).toBe('ERR_OVERLAPPING_ACTIVE_CROP_CYCLE');
    expect(overlapError?.farmerFriendlyMessage).toContain('Nashik Red Onion');

    // 1d. Allow a PLANNED crop cycle for upcoming Rabi season on the same plot
    const plannedWheatCycle = await apiClient.createCropCycle(tenantASession, {
      farmId: tenantAFarmId,
      plotId: tenantAWestPlotId,
      cropName: 'Lokwan Wheat',
      cropCategory: 'CEREALS_MILLETS',
      varietyOrSeedName: 'MACS-6222',
      season: 'RABI',
      sowingDate: '2026-11-10',
      expectedHarvestDate: '2027-03-15',
      initialStatus: 'PLANNED',
    });
    expect(plannedWheatCycle.lifecycleStatus).toBe('PLANNED');

    // 1e. Create an ACTIVE crop cycle on East Plot A2 via plot-scoped endpoint
    const eastPlotRes = await request(app.getHttpServer())
      .post(`/api/v1/plots/${tenantAEastPlotId}/crop-cycles`)
      .set('x-tenant-id', tenantASession.tenantId)
      .set('x-user-id', tenantASession.userId)
      .set('x-locale', 'mr')
      .send({
        farmId: tenantAFarmId,
        cropName: 'JS-335 Soybean',
        cropCategory: 'PULSES_OILSEEDS',
        varietyOrSeedName: 'Phule Sangam',
        season: 'KHARIF',
        sowingDate: '2026-06-20',
        expectedHarvestDate: '2026-10-05',
      });
    expect(eastPlotRes.status).toBe(201);
    expect(eastPlotRes.body.farmerFriendlyStatusLabel).toBe('शेतात उभे पीक');
  });

  it('2. [Farm Activity Recording Across Types & FILE_OBJECT_STORAGE Photo Evidence] records Irrigation, Fertilizer, Pest Control, Labour, and Harvest activities with photo evidence and presigned URLs', async () => {
    const westCycles = await apiClient.listCropCycles(tenantASession, {
      plotId: tenantAWestPlotId,
      status: 'ACTIVE',
    });
    expect(westCycles.items.length).toBe(1);
    const activeCycle = westCycles.items[0];

    // 2a. Record IRRIGATION activity
    const irrigationAct = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      activityType: 'IRRIGATION',
      activityDate: '2026-06-18',
      irrigationMethod: 'DRIP',
      durationHours: 3.5,
      quantity: 12000,
      unit: 'litres',
      descriptionNotes: 'First post-sowing drip watering across all 14 beds',
    });
    expect(irrigationAct.activityType).toBe('IRRIGATION');
    expect(irrigationAct.irrigationMethod).toBe('DRIP');
    expect(irrigationAct.durationHours).toBe(3.5);
    expect(irrigationAct.quantity).toBe(12000);

    // 2b. Record FERTILIZER_APPLICATION activity (and verify missing material name is rejected)
    let missingFertErr: FarmerApiClientError | null = null;
    try {
      await apiClient.recordActivity(tenantASession, {
        plotId: tenantAWestPlotId,
        cropCycleId: activeCycle.cropCycleId,
        activityType: 'FERTILIZER_APPLICATION',
        activityDate: '2026-06-25',
      });
    } catch (err) {
      missingFertErr = err as FarmerApiClientError;
    }
    expect(missingFertErr?.errorCode).toBe('ERR_ACTIVITY_MATERIAL_REQUIRED');

    const fertilizerAct = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      activityType: 'FERTILIZER_APPLICATION',
      activityDate: '2026-06-25',
      productOrMaterialName: 'NPK 19:19:19 Water Soluble',
      materialSubtype: 'NPK Grade',
      quantity: 25,
      unit: 'kg',
      applicationMethod: 'Drip Fertigation',
      costInr: 1850,
      descriptionNotes: 'Vegetative growth booster dose',
    });
    expect(fertilizerAct.productOrMaterialName).toBe(
      'NPK 19:19:19 Water Soluble'
    );
    expect(fertilizerAct.quantity).toBe(25);
    expect(fertilizerAct.unit).toBe('kg');
    expect(fertilizerAct.costInr).toBe(1850);

    // 2c. Record PEST_CONTROL activity with photo attachment via FILE_OBJECT_STORAGE
    const pestActWithPhoto = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      activityType: 'PEST_CONTROL',
      activityDate: '2026-07-08',
      pestOrDiseaseName: 'Onion Thrips (Thrips tabaci)',
      productOrMaterialName: 'Azadirachtin Neem Oil 10000 ppm',
      quantity: 1.5,
      unit: 'litres',
      applicationMethod: 'Foliar Spray',
      descriptionNotes: 'Preventive organic neem spray in early morning',
      photos: [
        {
          fileName: 'onion_thrips_scouting.png',
          mimeType: 'image/png',
          base64Content: VALID_1X1_PNG_BASE64,
          caption: 'Leaf tip inspection after neem spray',
        },
      ],
    });

    expect(pestActWithPhoto.photos).toHaveLength(1);
    const savedPhoto = pestActWithPhoto.photos[0];
    expect(savedPhoto.fileName).toBe('onion_thrips_scouting.png');
    expect(savedPhoto.mimeType).toBe('image/png');
    expect(savedPhoto.presignedDownloadUrl).toContain('X-Mock-Expires=900');
    expect(savedPhoto.presignedExpiresInSeconds).toBeLessThanOrEqual(900);

    // 2d. Record LABOUR_ACTIVITY
    const labourAct = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      activityType: 'LABOUR_ACTIVITY',
      activityDate: '2026-07-15',
      labourCount: 6,
      durationHours: 7,
      costInr: 2400,
      descriptionNotes: 'Manual hand weeding and bund cleaning',
    });
    expect(labourAct.labourCount).toBe(6);
    expect(labourAct.costInr).toBe(2400);

    // 2e. Record HARVEST activity and update it
    const harvestAct = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      activityType: 'HARVEST',
      activityDate: '2026-10-18',
      quantity: 140,
      unit: 'quintals',
      descriptionNotes: 'First lot cured red onion bulbs',
    });
    expect(harvestAct.quantity).toBe(140);

    const updatedHarvest = await apiClient.updateActivity(
      tenantASession,
      harvestAct.activityId,
      {
        quantity: 148.5,
        descriptionNotes: 'Final weighed harvest after grading: 148.5 quintals',
      }
    );
    expect(updatedHarvest.quantity).toBe(148.5);
  });

  it('3. [Activity Timeline Filtering & Offline Client Idempotency] filters timeline by activity type and date range, and prevents duplicate rows when offline clientActivityId is retried', async () => {
    const westCycles = await apiClient.listCropCycles(tenantASession, {
      plotId: tenantAWestPlotId,
      status: 'ACTIVE',
    });
    const activeCycle = westCycles.items[0];

    // 3a. Chronological timeline retrieval for the crop cycle (descending date order)
    const fullTimeline = await apiClient.listActivities(tenantASession, {
      cropCycleId: activeCycle.cropCycleId,
    });
    expect(fullTimeline.totalCount).toBe(5);
    expect(fullTimeline.items[0].activityDate).toBe('2026-10-18'); // Most recent first
    expect(fullTimeline.items[4].activityDate).toBe('2026-06-18'); // Earliest last

    // 3b. Filter timeline by activityType = 'IRRIGATION'
    const onlyIrrigation = await apiClient.listActivities(tenantASession, {
      cropCycleId: activeCycle.cropCycleId,
      activityType: 'IRRIGATION',
    });
    expect(onlyIrrigation.totalCount).toBe(1);
    expect(onlyIrrigation.items[0].activityType).toBe('IRRIGATION');

    // 3c. Filter timeline by date range (July 2026 only)
    const julyActivities = await apiClient.listActivities(tenantASession, {
      cropCycleId: activeCycle.cropCycleId,
      fromDate: '2026-07-01',
      toDate: '2026-07-31',
    });
    expect(julyActivities.totalCount).toBe(2); // PEST_CONTROL (07-08) and LABOUR_ACTIVITY (07-15)

    // 3d. Offline-first retry idempotency via clientActivityId
    const offlineClientActivityId = 'offline-sync-key-weeding-001';
    const firstAttempt = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      clientActivityId: offlineClientActivityId,
      activityType: 'WEED_CONTROL',
      activityDate: '2026-08-05',
      descriptionNotes: 'Inter-row weeding recorded while offline',
    });
    expect(firstAttempt.deduplicatedRetry).toBe(false);

    // Retry the exact same clientActivityId (simulating network reconnect retry)
    const secondAttempt = await apiClient.recordActivity(tenantASession, {
      plotId: tenantAWestPlotId,
      cropCycleId: activeCycle.cropCycleId,
      clientActivityId: offlineClientActivityId,
      activityType: 'WEED_CONTROL',
      activityDate: '2026-08-05',
      descriptionNotes: 'Inter-row weeding recorded while offline',
    });
    expect(secondAttempt.activityId).toBe(firstAttempt.activityId);
    expect(secondAttempt.deduplicatedRetry).toBe(true);

    // Confirm total count increased by only 1 (to 6), not 2
    const afterRetryTimeline = await apiClient.listActivities(tenantASession, {
      cropCycleId: activeCycle.cropCycleId,
    });
    expect(afterRetryTimeline.totalCount).toBe(6);

    // 3e. Complete the active Kharif Onion crop cycle and verify the plot can now start a new active crop cycle
    const completedCycle = await apiClient.completeCropCycle(
      tenantASession,
      activeCycle.cropCycleId,
      '2026-10-20',
      'Kharif onion season completed successfully'
    );
    expect(completedCycle.lifecycleStatus).toBe('COMPLETED');
    expect(completedCycle.actualHarvestDate).toBe('2026-10-20');

    // Historical activities remain accessible after completion
    const historicalActivities = await apiClient.listActivities(
      tenantASession,
      {
        cropCycleId: activeCycle.cropCycleId,
      }
    );
    expect(historicalActivities.totalCount).toBe(6);
  });

  it('4. [Tenant Isolation & Passive Landowner Operational Access Enforcement] blocks cross-tenant access and passive landowner modification', async () => {
    const tenantACycles = await apiClient.listCropCycles(tenantASession);
    expect(tenantACycles.totalCount).toBeGreaterThanOrEqual(2);
    const targetCycleId = tenantACycles.items[0].cropCycleId;

    // 4a. Tenant B cannot list or view Tenant A's crop cycles or activities
    const tenantBCycles = await apiClient.listCropCycles(tenantBSession);
    expect(tenantBCycles.totalCount).toBe(0);

    let crossTenantErr: FarmerApiClientError | null = null;
    try {
      await apiClient.getCropCycle(tenantBSession, targetCycleId);
    } catch (err) {
      crossTenantErr = err as FarmerApiClientError;
    }
    expect(crossTenantErr?.status).toBe(404);

    // 4b. Passive LAND_OWNER in Tenant A without operational access cannot start a crop or record activities
    const passiveOwnerRes = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('x-tenant-id', tenantASession.tenantId)
      .set('x-user-id', tenantASession.userId)
      .send({
        displayName: 'Passive Record Landowner',
        phoneE164: '+919890998877',
        role: 'LAND_OWNER',
      });
    expect(passiveOwnerRes.status).toBe(201);
    const passiveOwnerUserId = passiveOwnerRes.body.userId;

    const passiveCropAttempt = await request(app.getHttpServer())
      .post('/api/v1/crop-cycles')
      .set('x-tenant-id', tenantASession.tenantId)
      .set('x-user-id', passiveOwnerUserId)
      .send({
        farmId: tenantAFarmId,
        plotId: tenantAEastPlotId,
        cropName: 'Unauthorized Crop Attempt',
        season: 'RABI',
        sowingDate: '2026-11-15',
      });
    expect(passiveCropAttempt.status).toBe(403);
    expect(passiveCropAttempt.body.errorCode).toBe(
      'ERR_FARM_OPERATIONAL_ACCESS_DENIED'
    );
  });

  it('5. [Farmer UI & Trilingual Component Rendering] renders HomeMyCropsSection, PlotCropAndActivitiesCard, StartCropModal, RecordActivityModal, and CropActivityTimelineModal in English, Hindi, and Marathi', async () => {
    const [farmsRes, plotsRes, cropsRes, actsRes] = await Promise.all([
      apiClient.listFarms(tenantASession),
      apiClient.listPlots(tenantASession),
      apiClient.listCropCycles(tenantASession),
      apiClient.listActivities(tenantASession),
    ]);

    for (const locale of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[locale];

      const homeCropsHtml = renderToStaticMarkup(
        React.createElement(HomeMyCropsSection, {
          t,
          farms: farmsRes.items,
          plots: plotsRes.items,
          cropCycles: cropsRes.items,
          activities: actsRes.items,
          pendingOfflineActivities: [],
          onOpenStartCrop: () => {},
          onOpenRecordActivity: () => {},
          onOpenTimeline: () => {},
          onCompleteCropCycle: () => {},
        })
      );
      expect(homeCropsHtml).toContain(
        t.myCropsHeading.replace(/&/g, '&amp;')
      );
      expect(homeCropsHtml).toContain('JS-335 Soybean');

      const plotCardHtml = renderToStaticMarkup(
        React.createElement(PlotCropAndActivitiesCard, {
          t,
          plot: plotsRes.items[0],
          plotCropCycles: cropsRes.items.filter(
            (c) => c.plotId === plotsRes.items[0].plotId
          ),
          plotActivities: actsRes.items.filter(
            (a) => a.plotId === plotsRes.items[0].plotId
          ),
          onStartCropForPlot: () => {},
          onRecordActivityForPlot: () => {},
          onViewTimelineForPlot: () => {},
          onCompleteCropCycle: () => {},
        })
      );
      expect(plotCardHtml).toContain(t.recordActivityButton);

      const startCropModalHtml = renderToStaticMarkup(
        React.createElement(StartCropModal, {
          t,
          isSubmitting: false,
          farms: farmsRes.items,
          plots: plotsRes.items,
          initialPlotId: tenantAWestPlotId,
          onSubmit: async () => {},
          onCancel: () => {},
        })
      );
      expect(startCropModalHtml).toContain(t.startCropModalTitle);

      const recordActivityModalHtml = renderToStaticMarkup(
        React.createElement(RecordActivityModal, {
          t,
          isSubmitting: false,
          plots: plotsRes.items,
          cropCycles: cropsRes.items,
          initialPlotId: tenantAWestPlotId,
          onSubmit: async () => {},
          onCancel: () => {},
        })
      );
      expect(recordActivityModalHtml).toContain(t.recordActivityModalTitle);
      expect(recordActivityModalHtml).toContain('dynamic-fields-IRRIGATION');

      const timelineModalHtml = renderToStaticMarkup(
        React.createElement(CropActivityTimelineModal, {
          t,
          plots: plotsRes.items,
          cropCycles: cropsRes.items,
          activities: actsRes.items,
          onRecordNewActivity: () => {},
          onClose: () => {},
        })
      );
      expect(timelineModalHtml).toContain(t.timelineHeading);
      expect(timelineModalHtml).toContain('NPK 19:19:19 Water Soluble');
      expect(timelineModalHtml).toContain(t.photoAttachedBadge);
    }
  });
});
