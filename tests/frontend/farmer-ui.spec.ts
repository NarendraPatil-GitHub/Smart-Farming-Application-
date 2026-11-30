import 'reflect-metadata';
import { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
} from '../../src/frontend/api/krishisetu-api.client';
import { BoundaryMapPreview } from '../../src/frontend/components/BoundaryMapPreview';
import {
  FARMER_TRANSLATIONS,
  INDIAN_LOCATION_PRESETS,
} from '../../src/frontend/i18n/farmer-translations';
import {
  buildCalibratedParcelPolygon,
  buildSubdividedPlotPolygon,
  hectaresToAcres,
  lookupDistrictCenter,
} from '../../src/frontend/spatial/farmer-boundary-helper';

describe('WU-P0-32 — KrishiSetu Farmer Application UI, Trilingual Localization, Spatial Boundary Helper & Real API Workflow Suite', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;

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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. [Centralized Trilingual Localization & Farmer-Friendly Language] provides complete English, Hindi, and Marathi dictionaries with zero technical jargon', () => {
    const enKeys = Object.keys(FARMER_TRANSLATIONS.en).sort();
    const hiKeys = Object.keys(FARMER_TRANSLATIONS.hi).sort();
    const mrKeys = Object.keys(FARMER_TRANSLATIONS.mr).sort();

    expect(hiKeys).toEqual(enKeys);
    expect(mrKeys).toEqual(enKeys);

    const bannedTechnicalTerms = [
      /\buuid\b/i,
      /\btenant_id\b/i,
      /\bpersistence\b/i,
      /\bgeospatial validation\b/i,
      /\bentity relationship\b/i,
      /\bpostgis\b/i,
    ];

    for (const locale of ['en', 'hi', 'mr'] as const) {
      const dict = FARMER_TRANSLATIONS[locale];
      for (const value of Object.values(dict)) {
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
        for (const regex of bannedTechnicalTerms) {
          expect(value).not.toMatch(regex);
        }
      }
    }

    expect(INDIAN_LOCATION_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(hectaresToAcres(4)).toBe('9.88');
  });

  it('2. [Sign-In & Farmer Home Screen Rendering] renders clean onboarding when unauthenticated and Farmer Home Screen with summary counts, quick actions, and mobile bottom navigation when signed in', () => {
    // 2a. Unauthenticated onboarding screen
    const signInHtml = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: null,
      })
    );

    expect(signInHtml).toContain('Welcome to KrishiSetu');
    expect(signInHtml).toContain('Open My Farm Diary');
    expect(signInHtml).toContain('English');
    expect(signInHtml).toContain('हिन्दी');
    expect(signInHtml).toContain('मराठी');
    // Must never expose editable Tenant ID or UUID fields
    expect(signInHtml).not.toContain('Tenant ID');
    expect(signInHtml).not.toContain('UUID');

    // 2b. Authenticated Farmer Home Screen
    const mockSession: ActiveFarmerSession = {
      tenantId: '018f3b2a-0000-7000-8000-000000000101',
      tenantCode: 'KRS000101',
      workspaceName: 'Pimpalgaon Baswant Krishi Kutumb',
      userId: '018f3b2a-0000-7000-8000-000000000202',
      publicDisplayId: 'KRS000101-IN-USR-000202',
      displayName: 'Ramesh Tukaram Patil',
      phoneE164: '+919876543210',
      primaryRole: 'FARM_OPERATOR',
      locale: 'en',
    };

    const homeHtml = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: mockSession,
      })
    );

    expect(homeHtml).toContain('Namaste, Ramesh Tukaram Patil');
    expect(homeHtml).toContain('Add Farm');
    expect(homeHtml).toContain('Add Land');
    expect(homeHtml).toContain('Add Plot');
    expect(homeHtml).toContain('My Farms');
    expect(homeHtml).toContain('Land Parcels');
    expect(homeHtml).toContain('Crop Plots');
    expect(homeHtml).toContain('No farms added yet');
    expect(homeHtml).toContain('Mobile Bottom Navigation');
  });

  it('3. [Spatial Boundary Helper & SVG Field Map Preview] generates WGS84 polygons calibrated to declared area and renders SVG parcel + plot boundaries', () => {
    const center = lookupDistrictCenter('MH', 'Nashik');
    const calibrated = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 4.64,
    });

    const discrepancyPct =
      (Math.abs(calibrated.computedAreaHectares - 4.64) / 4.64) * 100;
    expect(discrepancyPct).toBeLessThan(0.5);

    const westPlot = buildSubdividedPlotPolygon({
      parentBoundary: calibrated.polygon,
      preset: 'WEST_HALF',
    });
    const eastPlot = buildSubdividedPlotPolygon({
      parentBoundary: calibrated.polygon,
      preset: 'EAST_HALF',
    });

    expect(westPlot.computedAreaHectares).toBeCloseTo(2.32, 1);
    expect(eastPlot.computedAreaHectares).toBeCloseTo(2.32, 1);

    const mapSvgHtml = renderToStaticMarkup(
      React.createElement(BoundaryMapPreview, {
        parcelName: 'Gat 142 Canal Side Field',
        parcelAreaHectares: calibrated.computedAreaHectares,
        parcelBoundary: calibrated.polygon,
        plots: [
          {
            id: 'plot-1',
            name: 'West Grape Block',
            areaHectares: westPlot.computedAreaHectares,
            status: 'Ready for Cultivation',
            boundary: westPlot.polygon,
          },
          {
            id: 'plot-2',
            name: 'East Onion Block',
            areaHectares: eastPlot.computedAreaHectares,
            status: 'Ready for Cultivation',
            boundary: eastPlot.polygon,
          },
        ],
      })
    );

    expect(mapSvgHtml).toContain('<svg');
    expect(mapSvgHtml).toContain('Gat 142 Canal Side Field');
    expect(mapSvgHtml).toContain('West Grape Block');
    expect(mapSvgHtml).toContain('East Onion Block');
  });

  it('4. [End-to-End Guided Farmer Workflow via KrishiSetuApiClient] executes Sign-In -> Empty Home -> Create Farm -> Edit Farm -> Add Land Parcel -> Add 2 Plots -> Edit Plot -> Verify Parcel & Eligibility', async () => {
    // Step 1: Farmer signs in without providing any manual Tenant ID or UUID
    const bootstrapRes = await apiClient.bootstrapWorkspace({
      farmerName: 'Suresh Dattatray Shinde',
      phoneE164: '+919822113344',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'mr',
      villageOrFarmGroupName: 'Niphad Grape Growers Kutumb',
    });

    expect(bootstrapRes.tenantId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(bootstrapRes.farmer.userId).toMatch(/^[0-9a-f-]{36}$/i);

    const session: ActiveFarmerSession = {
      tenantId: bootstrapRes.tenantId,
      tenantCode: bootstrapRes.tenantCode,
      workspaceName: bootstrapRes.workspaceName,
      userId: bootstrapRes.farmer.userId,
      publicDisplayId: bootstrapRes.farmer.publicDisplayId,
      displayName: bootstrapRes.farmer.displayName,
      phoneE164: bootstrapRes.farmer.phoneE164 ?? '+919822113344',
      primaryRole: bootstrapRes.farmer.primaryRole,
      locale: 'mr',
    };

    // Ensure idempotent session check succeeds
    await apiClient.ensureSessionReady(session);

    // Step 2: Verify empty initial state (no fake demo farms presented as real data)
    const initialFarms = await apiClient.listFarms(session);
    expect(initialFarms.totalCount).toBe(0);
    expect(initialFarms.items).toHaveLength(0);

    // Step 3: Farmer creates a Farm using guided village presets & calibrated boundary
    const center = lookupDistrictCenter('MH', 'Nashik');
    const farmCalibrated = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 4.0,
    });

    const createdFarm = await apiClient.createFarm(session, {
      farmName: 'Sahyadri Grape & Onion Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: farmCalibrated.polygon,
      areaDiscrepancyAcknowledged: true,
      notes: 'Near Palkhed Left Bank Canal',
    });

    expect(createdFarm.farmId).toBeDefined();
    expect(createdFarm.farmName).toBe('Sahyadri Grape & Onion Farm');
    expect(createdFarm.farmStatus).toBe('ACTIVE');

    // Step 4: Farmer edits Farm details
    const updatedFarm = await apiClient.updateFarm(
      session,
      createdFarm.farmId,
      {
        farmName: 'Sahyadri Export Grape Farm',
        notes: 'Updated landmark: Palkhed Canal Gate 4',
      }
    );
    expect(updatedFarm.farmName).toBe('Sahyadri Export Grape Farm');

    // Step 5: Farmer adds a 7/12 Gat Land Parcel to the Farm
    const parcelCalibrated = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 4.0,
    });

    const createdParcel = await apiClient.createParcel(session, {
      farmId: createdFarm.farmId,
      parcelName: 'Gat 142 Canal Side Field',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      surveyOrGatNumber: '142/A',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: parcelCalibrated.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: session.displayName,
      relationshipType: 'OWNER',
      grantLandownerOperationalAccess: true,
      grantLandownerFinancialAccess: true,
    });

    expect(createdParcel.parcelId).toBeDefined();
    expect(createdParcel.lifecycleStatus).toBe('PROVISIONAL');
    expect(createdParcel.eligibility.canAddPlotsAndFarmOperations).toBe(true);
    expect(createdParcel.eligibility.marketplaceListingEligible).toBe(false);

    // Step 6: Farmer adds West Half Plot and East Half Plot inside the Land Parcel
    const westSub = buildSubdividedPlotPolygon({
      parentBoundary: createdParcel.boundaryGeoJson,
      preset: 'WEST_HALF',
    });

    const westPlot = await apiClient.createPlot(session, {
      farmId: createdFarm.farmId,
      parcelId: createdParcel.parcelId,
      plotName: 'West Thompson Grape Block A1',
      declaredAreaHectares: westSub.computedAreaHectares,
      boundaryGeoJson: westSub.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    expect(westPlot.plotId).toBeDefined();
    expect(westPlot.plotStatus).toBe('ACTIVE');

    const eastSub = buildSubdividedPlotPolygon({
      parentBoundary: createdParcel.boundaryGeoJson,
      preset: 'EAST_HALF',
    });

    const eastPlot = await apiClient.createPlot(session, {
      farmId: createdFarm.farmId,
      parcelId: createdParcel.parcelId,
      plotName: 'East Red Onion Block A2',
      declaredAreaHectares: eastSub.computedAreaHectares,
      boundaryGeoJson: eastSub.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    expect(eastPlot.plotId).toBeDefined();

    // Step 7: Attempting to create a duplicate overlapping plot surfaces a friendly FarmerApiClientError
    let duplicateErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createPlot(session, {
        farmId: createdFarm.farmId,
        parcelId: createdParcel.parcelId,
        plotName: 'Accidental Duplicate West Plot',
        declaredAreaHectares: westSub.computedAreaHectares,
        boundaryGeoJson: westSub.polygon,
        areaDiscrepancyAcknowledged: true,
      });
    } catch (err) {
      duplicateErr = err as FarmerApiClientError;
    }

    expect(duplicateErr).toBeInstanceOf(FarmerApiClientError);
    expect(duplicateErr?.status).toBe(422);
    expect(duplicateErr?.errorCode).toBe('ERR_PLOT_DUPLICATE_GEOMETRY');
    expect(duplicateErr?.farmerFriendlyMessage).toContain(
      'West Thompson Grape Block A1'
    );

    // Step 8: Farmer edits Plot status and verifies Land Parcel for Marketplace readiness
    const updatedPlot = await apiClient.updatePlot(session, eastPlot.plotId, {
      plotName: 'East Summer Onion Block A2',
      plotStatus: 'FALLOW',
    });
    expect(updatedPlot.plotName).toBe('East Summer Onion Block A2');
    expect(updatedPlot.plotStatus).toBe('FALLOW');

    const verifiedParcel = await apiClient.updateParcel(
      session,
      createdParcel.parcelId,
      {
        targetLifecycleStatus: 'VERIFIED',
      }
    );
    expect(verifiedParcel.lifecycleStatus).toBe('VERIFIED');
    expect(verifiedParcel.eligibility.marketplaceListingEligible).toBe(true);

    const eligibilityCheck = await apiClient.checkParcelWorkflowEligibility(
      session,
      createdParcel.parcelId,
      'MARKETPLACE_LISTING'
    );
    expect(eligibilityCheck.eligible).toBe(true);

    // Step 9: Verify lists reflect all persisted records
    const [farmsList, parcelsList, plotsList] = await Promise.all([
      apiClient.listFarms(session),
      apiClient.listParcels(session, createdFarm.farmId),
      apiClient.listPlots(session, { parcelId: createdParcel.parcelId }),
    ]);

    expect(farmsList.totalCount).toBe(1);
    expect(parcelsList.totalCount).toBe(1);
    expect(plotsList.totalCount).toBe(2);
  });
});
