import 'reflect-metadata';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import App from '../../src/App';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  FarmerVoiceInputButton,
  PWAInstallAction,
  SwitchFarmerWorkspaceModal,
} from '../../src/frontend/components/FarmerVoiceAndPwa';
import {
  FarmWorkflowModal,
} from '../../src/frontend/components/FarmerWorkflowModals';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  buildCalibratedParcelPolygon,
  buildSubdividedPlotPolygon,
  lookupDistrictCenter,
} from '../../src/frontend/spatial/farmer-boundary-helper';

const VALID_1X1_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('GC-01 — Farmer App Gap Closure: Authentication, Persistence, Farmer Switching, Area Reconciliation, Voice & PWA', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: 'memory://',
      LOCAL_STORAGE_PERSIST_DIR: 'memory://',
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

  it('1. [GC-01.1 Authentication, OTP Verification, Session Restoration & Logout Revocation] enforces 2-step OTP login, rejects invalid phones/OTPs, restores session via Bearer token, and revokes session on logout', async () => {
    // 1a. Reject invalid Indian mobile number
    let invalidPhoneErr: FarmerApiClientError | null = null;
    try {
      await apiClient.requestLoginOtp({
        phoneE164: '12345',
        preferredLocale: 'en',
      });
    } catch (err) {
      invalidPhoneErr = err as FarmerApiClientError;
    }
    expect(invalidPhoneErr).toBeInstanceOf(FarmerApiClientError);
    expect(invalidPhoneErr?.status).toBe(400);
    expect(invalidPhoneErr?.errorCode).toBe('ERR_INVALID_PHONE_NUMBER');

    // 1b. Request OTP for a new farmer (+919823112233)
    const otpReq = await apiClient.requestLoginOtp({
      phoneE164: '9823112233',
      preferredLocale: 'mr',
    });
    expect(otpReq.challengeId).toBeTruthy();
    expect(otpReq.phoneE164).toBe('+919823112233');
    expect(otpReq.maskedPhone).toContain('2233');
    expect(otpReq.isExistingFarmer).toBe(false);
    expect(otpReq.resendCooldownSeconds).toBeGreaterThan(0);
    expect(otpReq.devTestOtpCode).toMatch(/^\d{6}$/);

    // 1c. Reject wrong OTP code
    let wrongOtpErr: FarmerApiClientError | null = null;
    try {
      await apiClient.verifyLoginOtp({
        phoneE164: '+919823112233',
        challengeId: otpReq.challengeId,
        otpCode: '000000',
        farmerName: 'Dattatray Pawar',
      });
    } catch (err) {
      wrongOtpErr = err as FarmerApiClientError;
    }
    expect(wrongOtpErr).toBeInstanceOf(FarmerApiClientError);
    expect(wrongOtpErr?.status).toBe(401);
    expect(wrongOtpErr?.errorCode).toBe('ERR_OTP_VERIFICATION_FAILED');

    // 1d. Verify valid OTP code and bootstrap workspace + authenticated session
    const verifiedDto = await apiClient.verifyLoginOtp({
      phoneE164: '+919823112233',
      challengeId: otpReq.challengeId,
      otpCode: otpReq.devTestOtpCode!,
      farmerName: 'Dattatray Pawar',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'mr',
      villageOrFarmGroupName: 'Baramati Sugarcane & Onion Kutumb',
    });
    expect(verifiedDto.sessionToken).toContain('krs_sess_');
    expect(verifiedDto.userId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(verifiedDto.tenantId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(verifiedDto.displayName).toBe('Dattatray Pawar');
    expect(verifiedDto.phoneE164).toBe('+919823112233');
    expect(verifiedDto.workspaces).toHaveLength(1);
    expect(verifiedDto.workspaces[0].isCurrent).toBe(true);

    const activeSession = mapAuthSessionDtoToActiveSession(verifiedDto, 'mr');
    expect(activeSession.sessionToken).toBe(verifiedDto.sessionToken);

    // 1e. Restore session from server using Bearer token
    const restoredDto = await apiClient.getAuthenticatedSession(activeSession);
    expect(restoredDto.userId).toBe(verifiedDto.userId);
    expect(restoredDto.tenantId).toBe(verifiedDto.tenantId);

    // 1f. Logout revokes session token immediately
    const logoutRes = await apiClient.logoutSession(activeSession);
    expect(logoutRes.loggedOut).toBe(true);

    // 1g. Any subsequent protected request with the revoked Bearer token fails with 401
    let afterLogoutSessionErr: FarmerApiClientError | null = null;
    try {
      await apiClient.getAuthenticatedSession(activeSession);
    } catch (err) {
      afterLogoutSessionErr = err as FarmerApiClientError;
    }
    expect(afterLogoutSessionErr).toBeInstanceOf(FarmerApiClientError);
    expect(afterLogoutSessionErr?.status).toBe(401);
    expect(afterLogoutSessionErr?.errorCode).toBe('ERR_AUTH_SESSION_REVOKED');

    const protectedFarmsAfterLogout = await request(app.getHttpServer())
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${activeSession.sessionToken}`);
    expect(protectedFarmsAfterLogout.status).toBe(401);
    expect(protectedFarmsAfterLogout.body.errorCode).toBe(
      'ERR_AUTH_SESSION_REVOKED'
    );
  });

  it(
    '2. [GC-01.2 Critical Data & File Storage Persistence Across Backend Restart] persists users, sessions, tenants, memberships, farms, parcels, plots, crop cycles, activities, photos, harvests, and produce lots across full backend server restarts',
    async () => {
    const tempBaseDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc01-persist-'));
    const pgliteDir = join(tempBaseDir, 'pglite');
    const storageDir = join(tempBaseDir, 'object-storage');

    let app1: INestApplication | null = null;
    let app2: INestApplication | null = null;

    try {
      // Phase A: Boot first backend server instance (app1) with filesystem persistence enabled
      app1 = await createFoundationApp({
        NODE_ENV: 'test',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: pgliteDir,
        LOCAL_STORAGE_PERSIST_DIR: storageDir,
      });
      await app1.init();
      const srv1 = await app1.listen(0, '127.0.0.1');
      const url1 = `http://127.0.0.1:${(srv1.address() as AddressInfo).port}`;
      const client1 = new KrishiSetuApiClient(url1);

      // Login via OTP and create full farm hierarchy + crop + activity with photo + harvest + produce lot
      const otp1 = await client1.requestLoginOtp({
        phoneE164: '+919850778899',
        preferredLocale: 'en',
      });
      const auth1 = await client1.verifyLoginOtp({
        phoneE164: '+919850778899',
        challengeId: otp1.challengeId,
        otpCode: otp1.devTestOtpCode!,
        farmerName: 'persist-farmer-vitthal-kulkarni',
        primaryRole: 'FARM_OPERATOR',
        preferredLocale: 'en',
        villageOrFarmGroupName: 'Satara Persistent Farm Kutumb',
      });
      const session1 = mapAuthSessionDtoToActiveSession(auth1, 'en');

      const center = lookupDistrictCenter('MH', 'Satara');
      const calibrated = buildCalibratedParcelPolygon({
        centerLat: center.lat,
        centerLon: center.lon,
        targetAreaHectares: 3.0,
      });

      const createdFarm = await client1.createFarm(session1, {
        farmName: 'Koyna Persistent Valley Farm',
        stateCode: 'MH',
        districtName: 'Satara',
        talukaName: 'Karad',
        villageName: 'Malkapur',
        declaredAreaHectares: 3.0,
        boundaryGeoJson: calibrated.polygon,
        areaDiscrepancyAcknowledged: true,
      });

      const createdParcel = await client1.createParcel(session1, {
        farmId: createdFarm.farmId,
        parcelName: 'Gat 88 Riverbank Parcel',
        stateCode: 'MH',
        districtName: 'Satara',
        talukaName: 'Karad',
        villageName: 'Malkapur',
        surveyOrGatNumber: '88/1',
        declaredAreaHectares: 3.0,
        boundaryGeoJson: calibrated.polygon,
        areaDiscrepancyAcknowledged: true,
      });

      const subPlotPoly = buildSubdividedPlotPolygon({
        parentBoundary: createdParcel.boundaryGeoJson,
        preset: 'WEST_HALF',
      });
      const createdPlot = await client1.createPlot(session1, {
        farmId: createdFarm.farmId,
        parcelId: createdParcel.parcelId,
        plotName: 'Plot A1 — Satara Ginger',
        declaredAreaHectares: subPlotPoly.computedAreaHectares,
        boundaryGeoJson: subPlotPoly.polygon,
        areaDiscrepancyAcknowledged: true,
        soilType: 'LOAMY',
        irrigationSource: 'DRIP_IRRIGATION',
      });

      const createdCrop = await client1.createCropCycle(session1, {
        farmId: createdFarm.farmId,
        plotId: createdPlot.plotId,
        cropName: 'Satara Ale (Ginger)',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        varietyOrSeedName: 'Mahim Local',
        season: 'KHARIF',
        sowingDate: '2026-06-05',
        expectedHarvestDate: '2026-12-15',
      });

      const createdActivity = await client1.recordActivity(session1, {
        plotId: createdPlot.plotId,
        cropCycleId: createdCrop.cropCycleId,
        activityType: 'ORGANIC_MANURE_APPLICATION',
        activityDate: '2026-07-10',
        productOrMaterialName: 'Jeevamrut & FYM Compost',
        quantity: 500,
        unit: 'KG',
        descriptionNotes: 'Organic basal dose applied before rain',
        photos: [
          {
            fileName: 'ginger_compost_evidence.png',
            mimeType: 'image/png',
            base64Content: VALID_1X1_PNG_BASE64,
            caption: 'Compost application on ginger beds',
          },
        ],
      });
      expect(createdActivity.photos).toHaveLength(1);

      const createdHarvest = await client1.createHarvest(session1, {
        plotId: createdPlot.plotId,
        cropCycleId: createdCrop.cropCycleId,
        harvestDate: '2026-11-25',
        harvestType: 'MAIN_HARVEST',
        quantity: 60,
        unit: 'QUINTAL',
        estimatedQualityGrade: 'GRADE_A',
        harvestNotes: 'Fresh rhizome harvest',
      });

      const createdLot = await client1.createProduceLot(session1, {
        harvestId: createdHarvest.harvestId,
        quantity: 40,
        unit: 'QUINTAL',
        separationBasis: 'QUALITY',
        qualityGrade: 'GRADE_A',
        storageType: 'FARM_STORAGE',
        storageLocationName: 'Karad Ventilated Shed',
      });

      // Shut down app1 completely (simulating full backend restart)
      await app1.close();
      app1 = null;

      // Phase B: Boot brand-new backend server instance (app2) pointing to the same directories
      app2 = await createFoundationApp({
        NODE_ENV: 'test',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: pgliteDir,
        LOCAL_STORAGE_PERSIST_DIR: storageDir,
      });
      await app2.init();
      const srv2 = await app2.listen(0, '127.0.0.1');
      const url2 = `http://127.0.0.1:${(srv2.address() as AddressInfo).port}`;
      const client2 = new KrishiSetuApiClient(url2);

      // Verify session token survives backend restart
      const restoredSession = await client2.getAuthenticatedSession(session1);
      expect(restoredSession.userId).toBe(session1.userId);
      expect(restoredSession.tenantId).toBe(session1.tenantId);

      // Verify all domain entities survive backend restart
      const [
        farmsAfterRestart,
        parcelsAfterRestart,
        plotsAfterRestart,
        cropsAfterRestart,
        activitiesAfterRestart,
        harvestsAfterRestart,
        lotsAfterRestart,
      ] = await Promise.all([
        client2.listFarms(session1),
        client2.listParcels(session1),
        client2.listPlots(session1),
        client2.listCropCycles(session1),
        client2.listActivities(session1, {
          cropCycleId: createdCrop.cropCycleId,
        }),
        client2.listHarvests(session1, {
          cropCycleId: createdCrop.cropCycleId,
        }),
        client2.listProduceLots(session1, {
          cropCycleId: createdCrop.cropCycleId,
        }),
      ]);

      expect(farmsAfterRestart.totalCount).toBe(1);
      expect(farmsAfterRestart.items[0].farmId).toBe(createdFarm.farmId);
      expect(farmsAfterRestart.items[0].farmName).toBe(
        'Koyna Persistent Valley Farm'
      );

      expect(parcelsAfterRestart.totalCount).toBe(1);
      expect(parcelsAfterRestart.items[0].parcelId).toBe(createdParcel.parcelId);

      expect(plotsAfterRestart.totalCount).toBe(1);
      expect(plotsAfterRestart.items[0].plotId).toBe(createdPlot.plotId);

      expect(cropsAfterRestart.totalCount).toBe(1);
      expect(cropsAfterRestart.items[0].cropCycleId).toBe(
        createdCrop.cropCycleId
      );

      // 2 activities: 1 ORGANIC_MANURE_APPLICATION + 1 linked HARVEST activity
      expect(activitiesAfterRestart.totalCount).toBe(2);
      const fertilizerAct = activitiesAfterRestart.items.find(
        (a) => a.activityType === 'ORGANIC_MANURE_APPLICATION'
      )!;
      expect(fertilizerAct.photos).toHaveLength(1);
      expect(fertilizerAct.photos[0].presignedDownloadUrl).toContain(
        'X-Mock-Expires=900'
      );

      expect(harvestsAfterRestart.totalCount).toBe(1);
      expect(harvestsAfterRestart.items[0].harvestId).toBe(
        createdHarvest.harvestId
      );
      expect(
        harvestsAfterRestart.items[0].reconciliation.allocatedToLotsQuantity
      ).toBe(40);

      expect(lotsAfterRestart.totalCount).toBe(1);
      expect(lotsAfterRestart.items[0].lotId).toBe(createdLot.lotId);
      expect(lotsAfterRestart.items[0].storageLocationName).toBe(
        'Karad Ventilated Shed'
      );
    } finally {
      if (app1) {
        await app1.close();
      }
      if (app2) {
        await app2.close();
      }
      rmSync(tempBaseDir, { recursive: true, force: true });
    }
  },
    25000
  );

  it('3. [GC-01.3 Switch Farmer / Switch Workspace & RBAC Enforcement] lists actual authorized workspaces without fake farmers, supports adding/switching authorized workspaces, isolates workspace data, and enforces LAND_OWNER passive read-only restriction', async () => {
    // Login as farmer
    const otp = await apiClient.requestLoginOtp({
      phoneE164: '+919860445566',
      preferredLocale: 'en',
    });
    const verified = await apiClient.verifyLoginOtp({
      phoneE164: '+919860445566',
      challengeId: otp.challengeId,
      otpCode: otp.devTestOtpCode!,
      farmerName: 'Ganesh Jadhav',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: 'Jadhav Primary Operator Kutumb',
    });
    let currentSession: ActiveFarmerSession = mapAuthSessionDtoToActiveSession(
      verified,
      'en'
    );

    // 3a. Initially only 1 workspace exists for this authenticated farmer
    const initialWorkspacesRes =
      await apiClient.listAuthorizedWorkspaces(currentSession);
    expect(initialWorkspacesRes.workspaces).toHaveLength(1);
    expect(initialWorkspacesRes.workspaces[0].workspaceName).toBe(
      'Jadhav Primary Operator Kutumb'
    );
    expect(initialWorkspacesRes.workspaces[0].role).toBe('FARM_OPERATOR');
    expect(initialWorkspacesRes.workspaces[0].isCurrent).toBe(true);

    // Create a farm in Workspace 1
    const center = lookupDistrictCenter('MH', 'Pune');
    const calibrated = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 2.0,
    });
    await apiClient.createFarm(currentSession, {
      farmName: 'Jadhav Operator Farm #1',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Haveli',
      villageName: 'Wagholi',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: calibrated.polygon,
      areaDiscrepancyAcknowledged: true,
    });

    // 3b. Create a second authorized workspace where the same farmer has a passive LAND_OWNER role
    const secondWorkspaceDto = await apiClient.createAdditionalWorkspace(
      currentSession,
      {
        workspaceName: 'Ancestral Passive Landowner Kutumb',
        primaryRole: 'LAND_OWNER',
      }
    );
    expect(secondWorkspaceDto.workspaces).toHaveLength(2);
    expect(secondWorkspaceDto.primaryRole).toBe('LAND_OWNER');
    expect(secondWorkspaceDto.workspaceName).toBe(
      'Ancestral Passive Landowner Kutumb'
    );

    currentSession = mapAuthSessionDtoToActiveSession(secondWorkspaceDto, 'en');

    // 3c. Verify workspace isolation: Workspace 2 has 0 farms
    const ws2Farms = await apiClient.listFarms(currentSession);
    expect(ws2Farms.totalCount).toBe(0);

    // 3d. Verify passive LAND_OWNER role is blocked from creating a farm in Workspace 2
    let passiveWriteErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createFarm(currentSession, {
        farmName: 'Unauthorized Passive Owner Farm',
        stateCode: 'MH',
        districtName: 'Pune',
        talukaName: 'Haveli',
        villageName: 'Wagholi',
        declaredAreaHectares: 2.0,
        boundaryGeoJson: calibrated.polygon,
        areaDiscrepancyAcknowledged: true,
      });
    } catch (err) {
      passiveWriteErr = err as FarmerApiClientError;
    }
    expect(passiveWriteErr).toBeInstanceOf(FarmerApiClientError);
    expect(passiveWriteErr?.status).toBe(403);
    expect(passiveWriteErr?.errorCode).toBe(
      'ERR_PASSIVE_OWNER_OPERATIONAL_WRITE_DENIED'
    );

    // 3e. Switch back to Workspace 1 (FARM_OPERATOR) and verify Farm #1 is loaded
    const switchedBackDto = await apiClient.switchWorkspace(
      currentSession,
      initialWorkspacesRes.workspaces[0].tenantId
    );
    expect(switchedBackDto.tenantId).toBe(
      initialWorkspacesRes.workspaces[0].tenantId
    );
    expect(switchedBackDto.primaryRole).toBe('FARM_OPERATOR');

    currentSession = mapAuthSessionDtoToActiveSession(switchedBackDto, 'en');
    const ws1Farms = await apiClient.listFarms(currentSession);
    expect(ws1Farms.totalCount).toBe(1);
    expect(ws1Farms.items[0].farmName).toBe('Jadhav Operator Farm #1');
  });

  it('4. [GC-01.4 Area Units, Decimal Validation, Parcel-in-Farm Reconciliation & Plot-in-Parcel Reconciliation] converts ACRE/GUNTHA/SQ_METER/HECTARE accurately and prevents child parcel/plot areas from exceeding parent farm/parcel boundaries', async () => {
    const otp = await apiClient.requestLoginOtp({
      phoneE164: '+919870556677',
      preferredLocale: 'en',
    });
    const verified = await apiClient.verifyLoginOtp({
      phoneE164: '+919870556677',
      challengeId: otp.challengeId,
      otpCode: otp.devTestOtpCode!,
      farmerName: 'Mahesh Kadam',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: 'Kolhapur Precision Area Kutumb',
    });
    const session = mapAuthSessionDtoToActiveSession(verified, 'en');

    const center = lookupDistrictCenter('MH', 'Kolhapur');
    const farmCalibrated = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 4.0469, // 10 Acres
    });

    // 4a. Reject >4 decimal places on area input
    let decimalPrecisionErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createFarm(session, {
        farmName: 'Excessive Decimals Farm',
        stateCode: 'MH',
        districtName: 'Kolhapur',
        talukaName: 'Karvir',
        villageName: 'Shiroli',
        declaredAreaValue: 4.123456,
        declaredAreaUnit: 'HECTARE',
        boundaryGeoJson: farmCalibrated.polygon,
        areaDiscrepancyAcknowledged: true,
      });
    } catch (err) {
      decimalPrecisionErr = err as FarmerApiClientError;
    }
    expect(decimalPrecisionErr).toBeInstanceOf(FarmerApiClientError);
    expect(decimalPrecisionErr?.status).toBe(422);
    expect(decimalPrecisionErr?.errorCode).toBe(
      'ERR_EXCESSIVE_AREA_DECIMAL_PRECISION'
    );

    // 4b. Create a Farm using ACRE units: 10 Acres = 4.0469 Hectares
    const farm10Acres = await apiClient.createFarm(session, {
      farmName: 'Panchganga 10-Acre Estate',
      stateCode: 'MH',
      districtName: 'Kolhapur',
      talukaName: 'Karvir',
      villageName: 'Shiroli',
      declaredAreaValue: 10,
      declaredAreaUnit: 'ACRE',
      boundaryGeoJson: farmCalibrated.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    expect(farm10Acres.declaredAreaHectares).toBeCloseTo(4.0469, 3);

    // 4c. Create Parcel 1 using GUNTHA units: 240 Guntha = 6 Acres = 2.4281 Hectares
    const parcel6AcresPoly = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 2.4281,
    });
    const parcel1 = await apiClient.createParcel(session, {
      farmId: farm10Acres.farmId,
      parcelName: 'Gat 101 — 240 Guntha Parcel',
      stateCode: 'MH',
      districtName: 'Kolhapur',
      talukaName: 'Karvir',
      villageName: 'Shiroli',
      surveyOrGatNumber: '101/A',
      declaredAreaValue: 240,
      declaredAreaUnit: 'GUNTHA',
      boundaryGeoJson: parcel6AcresPoly.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    expect(parcel1.declaredAreaHectares).toBeCloseTo(2.4281, 3);

    // 4d. Reject Parcel 2 if its area (6 Acres = 2.4281 ha) would cause total parcels (12 Acres) to exceed Farm area (10 Acres)
    let parcelExceedsFarmErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createParcel(session, {
        farmId: farm10Acres.farmId,
        parcelName: 'Gat 102 — Overflow 6 Acre Parcel',
        stateCode: 'MH',
        districtName: 'Kolhapur',
        talukaName: 'Karvir',
        villageName: 'Shiroli',
        surveyOrGatNumber: '102/B',
        declaredAreaValue: 6,
        declaredAreaUnit: 'ACRE',
        boundaryGeoJson: parcel6AcresPoly.polygon,
        areaDiscrepancyAcknowledged: true,
      });
    } catch (err) {
      parcelExceedsFarmErr = err as FarmerApiClientError;
    }
    expect(parcelExceedsFarmErr).toBeInstanceOf(FarmerApiClientError);
    expect(parcelExceedsFarmErr?.status).toBe(422);
    expect(parcelExceedsFarmErr?.errorCode).toBe(
      'ERR_PARCEL_AREA_EXCEEDS_FARM_AREA'
    );

    // 4e. Reject shrinking Farm area below already-allocated Parcel 1 (2.4281 ha)
    let farmBelowParcelsErr: FarmerApiClientError | null = null;
    try {
      await apiClient.updateFarm(session, farm10Acres.farmId, {
        declaredAreaValue: 1.5,
        declaredAreaUnit: 'HECTARE',
      });
    } catch (err) {
      farmBelowParcelsErr = err as FarmerApiClientError;
    }
    expect(farmBelowParcelsErr).toBeInstanceOf(FarmerApiClientError);
    expect(farmBelowParcelsErr?.status).toBe(422);
    expect(farmBelowParcelsErr?.errorCode).toBe(
      'ERR_FARM_AREA_BELOW_ALLOCATED_PARCELS'
    );

    // 4f. Create Plot 1 inside Parcel 1 using WEST_HALF (~1.21 ha)
    const westPlotPoly = buildSubdividedPlotPolygon({
      parentBoundary: parcel1.boundaryGeoJson,
      preset: 'WEST_HALF',
    });
    const plot1 = await apiClient.createPlot(session, {
      farmId: farm10Acres.farmId,
      parcelId: parcel1.parcelId,
      plotName: 'Plot 1 — West Half Sugarcane',
      declaredAreaValue: westPlotPoly.computedAreaHectares,
      declaredAreaUnit: 'HECTARE',
      boundaryGeoJson: westPlotPoly.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    expect(plot1.declaredAreaHectares).toBeGreaterThan(1.0);

    // 4g. Reject Plot 2 if its declared area (2.0 ha) + Plot 1 (~1.21 ha) exceeds Parcel 1's area (2.4281 ha)
    const eastPlotPoly = buildSubdividedPlotPolygon({
      parentBoundary: parcel1.boundaryGeoJson,
      preset: 'EAST_HALF',
    });
    let plotExceedsParcelErr: FarmerApiClientError | null = null;
    try {
      await apiClient.createPlot(session, {
        farmId: farm10Acres.farmId,
        parcelId: parcel1.parcelId,
        plotName: 'Plot 2 — Oversized Declared Area',
        declaredAreaValue: 2.0,
        declaredAreaUnit: 'HECTARE',
        boundaryGeoJson: eastPlotPoly.polygon,
        areaDiscrepancyAcknowledged: true,
        ownerOverrideReason:
          'Testing plot declared area exceeding parent parcel capacity after spatial check',
      });
    } catch (err) {
      plotExceedsParcelErr = err as FarmerApiClientError;
    }
    expect(plotExceedsParcelErr).toBeInstanceOf(FarmerApiClientError);
    expect(plotExceedsParcelErr?.status).toBe(422);
    expect(plotExceedsParcelErr?.errorCode).toBe(
      'ERR_PLOT_AREA_EXCEEDS_PARCEL_AREA'
    );

    // 4h. Reject shrinking Parcel 1 area below Plot 1's allocated area (~1.21 ha)
    let parcelBelowPlotsErr: FarmerApiClientError | null = null;
    try {
      await apiClient.updateParcel(session, parcel1.parcelId, {
        declaredAreaValue: 0.8,
        declaredAreaUnit: 'HECTARE',
        areaDiscrepancyAcknowledged: true,
      });
    } catch (err) {
      parcelBelowPlotsErr = err as FarmerApiClientError;
    }
    expect(parcelBelowPlotsErr).toBeInstanceOf(FarmerApiClientError);
    expect(parcelBelowPlotsErr?.status).toBe(422);
    expect(parcelBelowPlotsErr?.errorCode).toBe(
      'ERR_PARCEL_AREA_BELOW_ALLOCATED_PLOTS'
    );
  });

  it('5. [GC-01.5 Voice Input Draft Safety & GC-01.6 PWA Install Compliance] transcribes Marathi, Hindi, and English voice drafts with mandatory farmer confirmation, renders Voice/PWA/SwitchWorkspace UI components, and verifies valid PWA manifest, icons, and service worker on disk', async () => {
    const otp = await apiClient.requestLoginOtp({
      phoneE164: '+919881223344',
      preferredLocale: 'mr',
    });
    const verified = await apiClient.verifyLoginOtp({
      phoneE164: '+919881223344',
      challengeId: otp.challengeId,
      otpCode: otp.devTestOtpCode!,
      farmerName: 'Tukaram Shinde',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'mr',
      villageOrFarmGroupName: 'Nashik Voice & PWA Kutumb',
    });
    const session = mapAuthSessionDtoToActiveSession(verified, 'mr');

    // 5a. Voice transcription endpoint works in Marathi, Hindi, and English and always requires farmer confirmation
    for (const locale of ['mr', 'hi', 'en'] as const) {
      const voiceDraft = await apiClient.transcribeVoiceDraft(session, {
        locale,
        fieldContextHint: 'FARM_ACTIVITY_NOTES',
      });
      expect(voiceDraft.transcript.length).toBeGreaterThan(5);
      expect(voiceDraft.detectedLanguage).toBe(locale);
      expect(voiceDraft.confidenceScore).toBeGreaterThan(0.5);
      expect(voiceDraft.requiresFarmerConfirmation).toBe(true);
    }

    // 5b. Render App login screen, FarmerVoiceInputButton, PWAInstallAction, SwitchFarmerWorkspaceModal, and Area-Unit Modals across locales
    const unauthAppHtml = renderToStaticMarkup(React.createElement(App, {}));
    expect(unauthAppHtml).toContain('Open My Farm Diary');
    expect(unauthAppHtml).toContain('Send OTP to Mobile');

    for (const locale of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[locale];

      const voiceBtnHtml = renderToStaticMarkup(
        React.createElement(FarmerVoiceInputButton, {
          t,
          locale,
          fieldContext: 'ACTIVITY_NOTES',
          apiClient,
          session,
          currentValue: '',
          onConfirmInsert: () => {},
        })
      );
      expect(voiceBtnHtml).toContain(t.voiceInputButtonLabel);

      const pwaActionHtml = renderToStaticMarkup(
        React.createElement(PWAInstallAction, {
          t,
        })
      );
      expect(pwaActionHtml).toContain(t.installAppButton);

      const switchModalHtml = renderToStaticMarkup(
        React.createElement(SwitchFarmerWorkspaceModal, {
          t,
          session,
          apiClient,
          onWorkspaceSwitched: () => {},
          onSignOutToDifferentMobile: () => {},
          onClose: () => {},
        })
      );
      expect(switchModalHtml).toContain(t.switchFarmerModalTitle);
      expect(switchModalHtml).toContain(t.singleWorkspaceNotice);

      const farmModalHtml = renderToStaticMarkup(
        React.createElement(FarmWorkflowModal, {
          mode: 'CREATE_FARM',
          t,
          isSubmitting: false,
          farmNameInput: 'Shinde Kutumb Farm',
          setFarmNameInput: () => {},
          farmStateCode: 'MH',
          onStateChange: () => {},
          farmDistrictName: 'Nashik',
          onDistrictChange: () => {},
          farmTalukaName: 'Niphad',
          onTalukaChange: () => {},
          farmVillageName: 'Pimpalgaon Baswant',
          setFarmVillageName: () => {},
          farmAreaHaInput: '4.0',
          setFarmAreaHaInput: () => {},
          farmNotesInput: '',
          setFarmNotesInput: () => {},
          farmStatusInput: 'ACTIVE',
          setFarmStatusInput: () => {},
          onSubmit: () => {},
          onCancel: () => {},
        })
      );
      expect(farmModalHtml).toContain(t.areaUnitLabel);
      expect(farmModalHtml).toContain(t.unitAcreOption);
      expect(farmModalHtml).toContain(t.unitGunthaOption);
      expect(farmModalHtml).toContain(t.voiceInputButtonLabel);
    }

    // 5c. Verify PWA files exist on disk and manifest.webmanifest + sw.js are valid
    const rootDir = resolve(process.cwd());
    const manifestPath = join(rootDir, 'public', 'manifest.webmanifest');
    const swPath = join(rootDir, 'public', 'sw.js');
    const iconSvgPath = join(rootDir, 'public', 'icon.svg');
    const icon192Path = join(rootDir, 'public', 'pwa-192x192.png');
    const icon512Path = join(rootDir, 'public', 'pwa-512x512.png');
    const iconMaskablePath = join(rootDir, 'public', 'pwa-maskable-512x512.png');
    const appleTouchPath = join(rootDir, 'public', 'apple-touch-icon.png');

    expect(existsSync(manifestPath)).toBe(true);
    expect(existsSync(swPath)).toBe(true);
    expect(existsSync(iconSvgPath)).toBe(true);
    expect(existsSync(icon192Path)).toBe(true);
    expect(existsSync(icon512Path)).toBe(true);
    expect(existsSync(iconMaskablePath)).toBe(true);
    expect(existsSync(appleTouchPath)).toBe(true);

    const manifestJson = JSON.parse(readFileSync(manifestPath, 'utf8'));
    expect(manifestJson.short_name).toBe('KrishiSetu');
    expect(manifestJson.display).toBe('standalone');
    expect(manifestJson.start_url).toBe('/');
    expect(Array.isArray(manifestJson.icons)).toBe(true);
    expect(manifestJson.icons.length).toBeGreaterThanOrEqual(3);

    const swContent = readFileSync(swPath, 'utf8');
    expect(swContent).toContain('krishisetu-farmer-pwa-v1');
    expect(swContent).toContain('/api/');
  });
});
