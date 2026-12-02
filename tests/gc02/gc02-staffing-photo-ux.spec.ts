import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  CropActivityTimelineModal,
  RecordActivityModal,
} from '../../src/frontend/components/CropActivitySection';
import {
  detectInitialPwaInstallStatus,
  getPwaStatusHumanLabel,
  PWAInstallAction,
} from '../../src/frontend/components/FarmerVoiceAndPwa';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  buildCalibratedParcelPolygon,
  buildSubdividedPlotPolygon,
  lookupDistrictCenter,
} from '../../src/frontend/spatial/farmer-boundary-helper';

const VALID_FIELD_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('GC-02 — Farmer Access, Farm Staffing, Photo Persistence, Irrigation Validation & Truthful PWA Status', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc02-test-'));
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: join(tempPersistDir, 'pglite'),
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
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
    if (tempPersistDir && existsSync(tempPersistDir)) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
  });

  async function signInWithOtp(params: {
    phoneE164: string;
    farmerName: string;
    primaryRole?:
      | 'FARM_OPERATOR'
      | 'FARM_MANAGER'
      | 'FAMILY_MEMBER'
      | 'WORKER'
      | 'LAND_OWNER';
    villageOrFarmGroupName?: string;
  }): Promise<ActiveFarmerSession> {
    const challenge = await apiClient.requestLoginOtp({
      phoneE164: params.phoneE164,
      preferredLocale: 'en',
    });
    expect(challenge.devTestOtpCode).toMatch(/^\d{6}$/);

    const verified = await apiClient.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164: params.phoneE164,
      otpCode: challenge.devTestOtpCode!,
      farmerName: params.farmerName,
      primaryRole: params.primaryRole ?? 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: params.villageOrFarmGroupName,
    });

    return mapAuthSessionDtoToActiveSession(verified, 'en');
  }

  // ==========================================================================
  // 1. LOGIN-FIRST APPLICATION EXPERIENCE & LOGOUT SESSION REVOCATION
  // ==========================================================================
  it('GC-02.1: renders a login-first experience without protected navigation when unauthenticated, and revokes server session on logout', async () => {
    const unauthHtml = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: null,
      })
    );

    // Must show login form with +91 mobile number input
    expect(unauthHtml).toContain('id="signin-phone"');
    expect(unauthHtml).toContain('+91 Mobile OTP Login');
    // Must NOT render protected navigation links before authentication
    expect(unauthHtml).not.toContain('href="#farms"');
    expect(unauthHtml).not.toContain('href="#parcels"');
    expect(unauthHtml).not.toContain('href="#plots"');
    expect(unauthHtml).not.toContain('href="#produce-lots"');

    // Authenticate and verify session restoration + logout revocation
    const session = await signInWithOtp({
      phoneE164: '+919822007701',
      farmerName: 'Kailash Dinkar Jadhav',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Jadhav Krishi Kutumb',
    });

    const restored = await apiClient.getAuthenticatedSession(
      session.sessionToken!
    );
    expect(restored.farmer.userId).toBe(session.userId);

    // Authenticated App renders account/profile menu trigger and logout action
    const authHtml = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: session,
      })
    );
    expect(authHtml).toContain('data-testid="account-profile-menu-btn"');
    expect(authHtml).toContain('data-testid="logout-btn"');

    // Logout revokes server-side session
    const loggedOut = await apiClient.logoutSession(session);
    expect(loggedOut.loggedOut).toBe(true);

    await expect(
      apiClient.getAuthenticatedSession(session.sessionToken!)
    ).rejects.toMatchObject({
      status: 401,
    });
  });

  // ==========================================================================
  // 2. MULTI-USER FARM STAFFING & SERVANT/WORKER MULTI-FARM RELATIONSHIPS
  // ==========================================================================
  it('GC-02.2: enforces multi-user farm staffing (Farm Owner, Family Member, Farm Manager, Servant/Worker across multiple farms, and immediate revocation)', async () => {
    // 1. Farm Owner 1 creates Farm 1 (assigned to staff) and Farm 3 (unassigned private farm)
    const owner1Session = await signInWithOtp({
      phoneE164: '+919822001101',
      farmerName: 'Ramesh Tukaram Patil',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Patil Grape & Onion Farms',
    });

    const nashikCenter = lookupDistrictCenter('MH', 'Nashik');
    const farm1Boundary = buildCalibratedParcelPolygon({
      centerLat: nashikCenter.lat,
      centerLon: nashikCenter.lon,
      targetAreaHectares: 4.0,
      parcelIndexOffset: 0,
    });
    const farm1 = await apiClient.createFarm(owner1Session, {
      farmName: 'Patil Drip Vineyard (Farm 1)',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: farm1Boundary.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    expect(farm1.myFarmRole).toBe('FARM_OWNER');
    expect(farm1.myFarmRoleLabel).toBe('Farm Owner');
    expect(farm1.myPermissions?.canManageStaff).toBe(true);

    // Add parcel, plot, and active crop on Farm 1
    const parcel1 = await apiClient.createParcel(owner1Session, {
      farmId: farm1.farmId,
      parcelName: 'Gat 101 North Block',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      surveyOrGatNumber: '101/A',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: farm1Boundary.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Ramesh Tukaram Patil',
      relationshipType: 'OWNER',
      grantLandownerOperationalAccess: true,
      grantLandownerFinancialAccess: true,
    });
    const plot1Poly = buildSubdividedPlotPolygon({
      parentBoundary: parcel1.boundaryGeoJson,
      preset: 'WEST_HALF',
    });
    const plot1 = await apiClient.createPlot(owner1Session, {
      farmId: farm1.farmId,
      parcelId: parcel1.parcelId,
      plotName: 'Plot A1 — Thompson Seedless',
      declaredAreaHectares: plot1Poly.computedAreaHectares,
      boundaryGeoJson: plot1Poly.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    const crop1 = await apiClient.createCropCycle(owner1Session, {
      farmId: farm1.farmId,
      plotId: plot1.plotId,
      cropName: 'Grapes',
      varietyOrSeedName: 'Thompson Seedless',
      season: 'RABI',
      sowingDate: '2026-10-15',
      expectedHarvestDate: '2027-02-20',
      initialStatus: 'ACTIVE',
    });

    // Farm Owner 1 also creates Farm 3 (NOT assigned to worker)
    const farm3Boundary = buildCalibratedParcelPolygon({
      centerLat: nashikCenter.lat,
      centerLon: nashikCenter.lon,
      targetAreaHectares: 2.5,
      parcelIndexOffset: 2,
    });
    const farm3 = await apiClient.createFarm(owner1Session, {
      farmName: 'Patil Private Orchard (Farm 3 Unassigned)',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Ozar',
      declaredAreaHectares: 2.5,
      boundaryGeoJson: farm3Boundary.polygon,
      areaDiscrepancyAcknowledged: true,
    });

    // 2. Farm Owner 2 creates Farm 2 in a second workspace
    const owner2Session = await signInWithOtp({
      phoneE164: '+919822001102',
      farmerName: 'Sureshrao Deshmukh',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Deshmukh Horticulture Estate',
    });
    const puneCenter = lookupDistrictCenter('MH', 'Pune');
    const farm2Boundary = buildCalibratedParcelPolygon({
      centerLat: puneCenter.lat,
      centerLon: puneCenter.lon,
      targetAreaHectares: 3.0,
      parcelIndexOffset: 1,
    });
    const farm2 = await apiClient.createFarm(owner2Session, {
      farmName: 'Deshmukh Pomegranate Farm (Farm 2)',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Junnar',
      villageName: 'Narayangaon',
      declaredAreaHectares: 3.0,
      boundaryGeoJson: farm2Boundary.polygon,
      areaDiscrepancyAcknowledged: true,
    });

    // 3. Assign Family Member, Farm Manager, and Servant/Worker to Farm 1
    const workerPhone = '+919823009911';
    const familyPhone = '+919823009912';
    const managerPhone = '+919823009913';

    const assignedWorkerFarm1 = await apiClient.addFarmStaff(
      owner1Session,
      farm1.farmId,
      {
        phoneE164: workerPhone,
        displayName: 'Raju Shinde (Farm Worker)',
        assignedRole: 'WORKER',
        relationshipLabel: 'Irrigation & Spraying Servant',
        canAccessOperationalData: true,
        canRecordActivities: true,
        canModifyParcelsAndPlots: false,
      }
    );
    expect(assignedWorkerFarm1.assignedRole).toBe('WORKER');
    expect(assignedWorkerFarm1.assignedRoleLabel).toBe('Farm Worker / Servant');
    expect(assignedWorkerFarm1.canRecordActivities).toBe(true);

    const assignedFamilyFarm1 = await apiClient.addFarmStaff(
      owner1Session,
      farm1.farmId,
      {
        phoneE164: familyPhone,
        displayName: 'Sunita Ramesh Patil',
        assignedRole: 'FAMILY_MEMBER',
        relationshipLabel: 'Spouse / Co-Operator',
        canAccessOperationalData: true,
        canRecordActivities: true,
        canModifyParcelsAndPlots: true,
      }
    );
    expect(assignedFamilyFarm1.assignedRole).toBe('FAMILY_MEMBER');
    expect(assignedFamilyFarm1.assignedRoleLabel).toBe('Family Member');

    const assignedManagerFarm1 = await apiClient.addFarmStaff(
      owner1Session,
      farm1.farmId,
      {
        phoneE164: managerPhone,
        displayName: 'Mahesh Kulkarni',
        assignedRole: 'FARM_MANAGER',
        relationshipLabel: 'Agronomy Supervisor',
        canAccessOperationalData: true,
        canRecordActivities: true,
        canModifyParcelsAndPlots: true,
      }
    );
    expect(assignedManagerFarm1.assignedRole).toBe('FARM_MANAGER');

    // 4. Farm Owner 2 ALSO assigns the SAME Servant/Worker (+919823009911) to Farm 2!
    const assignedWorkerFarm2 = await apiClient.addFarmStaff(
      owner2Session,
      farm2.farmId,
      {
        phoneE164: workerPhone,
        displayName: 'Raju Shinde (Farm Worker)',
        assignedRole: 'WORKER',
        relationshipLabel: 'Seasonal Orchard Worker',
        canAccessOperationalData: true,
        canRecordActivities: true,
        canModifyParcelsAndPlots: false,
      }
    );
    expect(assignedWorkerFarm2.farmId).toBe(farm2.farmId);

    // Verify Farm 1 staff list has 4 members (Farm Owner + Family Member + Farm Manager + Servant/Worker)
    const farm1Staff = await apiClient.listFarmStaff(
      owner1Session,
      farm1.farmId
    );
    expect(farm1Staff.length).toBe(4);

    // 5. Servant/Worker logs in with their own mobile number (+919823009911) and OTP
    let workerSession = await signInWithOtp({
      phoneE164: workerPhone,
      farmerName: 'Raju Shinde (Farm Worker)',
      primaryRole: 'WORKER',
    });

    // Worker has access to both workspaces (Owner 1's workspace and Owner 2's workspace)
    const workerWorkspaces =
      await apiClient.listAuthorizedWorkspaces(workerSession);
    expect(workerWorkspaces.workspaces.length).toBeGreaterThanOrEqual(2);

    // Switch worker to Owner 1's workspace if not already active
    if (workerSession.tenantId !== owner1Session.tenantId) {
      const switched = await apiClient.switchWorkspace(
        workerSession,
        owner1Session.tenantId
      );
      workerSession = mapAuthSessionDtoToActiveSession(switched, 'en');
    }

    // In Owner 1's workspace, Worker MUST ONLY see Farm 1 (NOT unassigned Farm 3!)
    const workerFarmsInWs1 = await apiClient.listFarms(workerSession);
    expect(workerFarmsInWs1.items.length).toBe(1);
    expect(workerFarmsInWs1.items[0].farmId).toBe(farm1.farmId);
    expect(workerFarmsInWs1.items[0].myFarmRole).toBe('WORKER');
    expect(workerFarmsInWs1.items[0].myFarmRoleLabel).toBe(
      'Farm Worker / Servant'
    );
    expect(workerFarmsInWs1.items[0].myPermissions?.canManageStaff).toBe(false);
    expect(workerFarmsInWs1.items[0].myPermissions?.canRecordActivities).toBe(
      true
    );

    // Worker attempting to view unassigned Farm 3 gets 403 Forbidden with accurate alert message
    await expect(
      apiClient.getFarm(workerSession, farm3.farmId)
    ).rejects.toMatchObject({
      status: 403,
      farmerFriendlyMessage:
        'You do not have permission to perform this action.',
    });

    // Worker attempting to manage staff on Farm 1 gets 403 Forbidden
    await expect(
      apiClient.addFarmStaff(workerSession, farm1.farmId, {
        phoneE164: '+919823009988',
        displayName: 'Unauthorized Staff Add',
        assignedRole: 'WORKER',
      })
    ).rejects.toMatchObject({
      status: 403,
      farmerFriendlyMessage:
        'You do not have permission to perform this action.',
    });

    // Worker CAN record a farming activity and harvest on assigned Farm 1
    const workerActivity = await apiClient.recordActivity(workerSession, {
      plotId: plot1.plotId,
      cropCycleId: crop1.cropCycleId,
      activityType: 'WEED_CONTROL',
      activityDate: '2026-11-12',
      labourCount: 3,
      durationHours: 4,
      descriptionNotes: 'Inter-row weeding completed by Raju Shinde',
    });
    expect(workerActivity.activityId).toBeDefined();
    expect(workerActivity.feedback?.message).toBe(
      'Activity saved successfully.'
    );

    const workerHarvest = await apiClient.createHarvest(workerSession, {
      plotId: plot1.plotId,
      cropCycleId: crop1.cropCycleId,
      harvestDate: '2026-11-25',
      harvestType: 'PARTIAL_HARVEST',
      quantity: 12.5,
      unit: 'QUINTAL',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'First picking by farm team',
    });
    expect(workerHarvest.harvestId).toBeDefined();

    // Worker switches to Owner 2's workspace and sees assigned Farm 2
    const switchedToWs2 = await apiClient.switchWorkspace(
      workerSession,
      owner2Session.tenantId
    );
    const workerSessionWs2 = mapAuthSessionDtoToActiveSession(
      switchedToWs2,
      'en'
    );
    const workerFarmsInWs2 = await apiClient.listFarms(workerSessionWs2);
    expect(workerFarmsInWs2.items.length).toBe(1);
    expect(workerFarmsInWs2.items[0].farmId).toBe(farm2.farmId);
    expect(workerFarmsInWs2.items[0].myFarmRole).toBe('WORKER');

    // 6. Farm Owner 1 revokes Worker's access to Farm 1
    const revoked = await apiClient.updateFarmStaff(
      owner1Session,
      farm1.farmId,
      assignedWorkerFarm1.assignmentId,
      {
        revokeAccess: true,
      }
    );
    expect(revoked.isActive).toBe(false);

    // Switch worker back to Owner 1's workspace and verify Worker immediately loses access to Farm 1
    const switchedBackToWs1 = await apiClient.switchWorkspace(
      workerSessionWs2,
      owner1Session.tenantId
    );
    const workerSessionWs1AfterRevoke = mapAuthSessionDtoToActiveSession(
      switchedBackToWs1,
      'en'
    );
    const workerFarmsAfterRevoke = await apiClient.listFarms(
      workerSessionWs1AfterRevoke
    );
    expect(workerFarmsAfterRevoke.items.length).toBe(0);
    await expect(
      apiClient.getFarm(workerSessionWs1AfterRevoke, farm1.farmId)
    ).rejects.toMatchObject({
      status: 403,
      farmerFriendlyMessage:
        'You do not have permission to perform this action.',
    });
  });

  // ==========================================================================
  // 3. FARM ACTIVITY PHOTO PERSISTENCE, IDEMPOTENCY & RESTART RETRIEVAL
  // ==========================================================================
  it('GC-02.3: uploads, persists, deduplicates on retry, retrieves binary/data photo content, and renders saved photos across backend restart', async () => {
    const farmerSession = await signInWithOtp({
      phoneE164: '+919822005501',
      farmerName: 'Ganesh Baburao Shinde',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Shinde Smart Vineyard',
    });

    const center = lookupDistrictCenter('MH', 'Nashik');
    const poly = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 2.0,
    });
    const farm = await apiClient.createFarm(farmerSession, {
      farmName: 'Shinde Photo Verification Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Dindori',
      villageName: 'Vani',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    const parcel = await apiClient.createParcel(farmerSession, {
      farmId: farm.farmId,
      parcelName: 'Gat 55 Vani Block',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Dindori',
      villageName: 'Vani',
      surveyOrGatNumber: '55/2',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Ganesh Baburao Shinde',
      relationshipType: 'OWNER',
      grantLandownerOperationalAccess: true,
      grantLandownerFinancialAccess: true,
    });
    const plotPoly = buildSubdividedPlotPolygon({
      parentBoundary: parcel.boundaryGeoJson,
      preset: 'WEST_HALF',
    });
    const plot = await apiClient.createPlot(farmerSession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot P1 — Tomato',
      declaredAreaHectares: plotPoly.computedAreaHectares,
      boundaryGeoJson: plotPoly.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    const crop = await apiClient.createCropCycle(farmerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Tomato',
      varietyOrSeedName: 'Abhinav F1',
      season: 'KHARIF',
      sowingDate: '2026-07-01',
      initialStatus: 'ACTIVE',
    });

    // 1. Record activity with attached photo
    const activity = await apiClient.recordActivity(farmerSession, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'FERTILIZER_APPLICATION',
      activityDate: '2026-07-18',
      productOrMaterialName: '19:19:19 Water Soluble NPK',
      quantity: 15,
      unit: 'kg',
      descriptionNotes: 'Drip fertigation with field photo evidence',
      photos: [
        {
          fileName: 'tomato_fertigation_evidence.png',
          mimeType: 'image/png',
          base64Content: VALID_FIELD_PNG_BASE64,
          caption: 'Healthy foliage after 19:19:19 application',
        },
      ],
    });

    expect(activity.feedback?.message).toBe(
      'Activity saved successfully. Photo uploaded successfully.'
    );
    expect(activity.photos.length).toBe(1);
    const savedPhoto = activity.photos[0];
    expect(savedPhoto.fileName).toBe('tomato_fertigation_evidence.png');
    expect(savedPhoto.contentUrl).toBe(
      `/api/v1/activities/${activity.activityId}/photos/${savedPhoto.photoId}/content`
    );
    expect(savedPhoto.previewDataUrl).toBe(
      `data:image/png;base64,${VALID_FIELD_PNG_BASE64}`
    );

    // Verify physical .bin and .meta.json files exist on disk in LOCAL_STORAGE_PERSIST_DIR
    const scopedObjectKey = `${savedPhoto.bucketName}/${farmerSession.tenantId}/${savedPhoto.objectKey}`;
    const keyHash = createHash('sha256')
      .update(scopedObjectKey, 'utf8')
      .digest('hex');
    const diskBinFile = join(tempPersistDir, `${keyHash}.bin`);
    const diskMetaFile = join(tempPersistDir, `${keyHash}.meta.json`);
    expect(existsSync(diskBinFile)).toBe(true);
    expect(existsSync(diskMetaFile)).toBe(true);

    // 2. Retry uploading the exact same photo via POST /api/v1/activities/:activityId/photos
    // Must be idempotent (no duplicate photo row) and return "Photo uploaded successfully."
    const retriedPhoto = await apiClient.uploadActivityPhoto(
      farmerSession,
      activity.activityId,
      {
        fileName: 'tomato_fertigation_evidence.png',
        mimeType: 'image/png',
        base64Content: VALID_FIELD_PNG_BASE64,
        caption: 'Healthy foliage after 19:19:19 application',
      }
    );
    expect(retriedPhoto.photoId).toBe(savedPhoto.photoId);

    const listedAfterRetry = await apiClient.listActivities(farmerSession, {
      cropCycleId: crop.cropCycleId,
    });
    expect(listedAfterRetry.items[0].photos.length).toBe(1);

    // 3. Verify authenticated JSON content endpoint & raw binary image endpoint
    const jsonContent = await apiClient.getActivityPhotoContent(
      farmerSession,
      activity.activityId,
      savedPhoto.photoId
    );
    expect(jsonContent.sha256Verified).toBe(true);
    expect(jsonContent.base64Content).toBe(VALID_FIELD_PNG_BASE64);

    const binaryRes = await request(app.getHttpServer())
      .get(
        `/api/v1/activities/${activity.activityId}/photos/${savedPhoto.photoId}/content`
      )
      .set('Authorization', `Bearer ${farmerSession.sessionToken}`);
    expect(binaryRes.status).toBe(200);
    expect(binaryRes.headers['content-type']).toContain('image/png');
    expect(Buffer.from(binaryRes.body).toString('base64')).toBe(
      VALID_FIELD_PNG_BASE64
    );

    // 4. Verify UI renders the persisted <img> tag in CropActivityTimelineModal
    const timelineHtml = renderToStaticMarkup(
      React.createElement(CropActivityTimelineModal, {
        t: FARMER_TRANSLATIONS.en,
        plots: [plot],
        cropCycles: [crop],
        activities: listedAfterRetry.items,
        initialCropCycleId: crop.cropCycleId,
        onRecordNewActivity: () => {},
        onClose: () => {},
      })
    );
    expect(timelineHtml).toContain(
      `data-testid="activity-photo-img-${savedPhoto.photoId}"`
    );
    expect(timelineHtml).toContain(
      `src="data:image/png;base64,${VALID_FIELD_PNG_BASE64}"`
    );

    // 5. Restart backend against the same LOCAL_STORAGE_PERSIST_DIR and verify photo survives!
    await app.close();
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: join(tempPersistDir, 'pglite'),
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
    });
    await app.init();
    const restartedServer = await app.listen(0, '127.0.0.1');
    const restartedAddr = restartedServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${restartedAddr.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);

    const activitiesAfterRestart = await apiClient.listActivities(
      farmerSession,
      {
        cropCycleId: crop.cropCycleId,
      }
    );
    expect(activitiesAfterRestart.items.length).toBe(1);
    expect(activitiesAfterRestart.items[0].photos.length).toBe(1);
    expect(activitiesAfterRestart.items[0].photos[0].previewDataUrl).toBe(
      `data:image/png;base64,${VALID_FIELD_PNG_BASE64}`
    );
  });

  // ==========================================================================
  // 4. NUMERIC VALIDATION — IRRIGATION DURATION DEFECT FIX
  // ==========================================================================
  it('GC-02.5: accepts whole and decimal irrigation durations (0.5, 1.25, 2.5, 4 hours) and rejects invalid values (0, negative, >720, >2 decimals)', async () => {
    const farmerSession = await signInWithOtp({
      phoneE164: '+919822006601',
      farmerName: 'Vitthal SakharamKale',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Kale Irrigation Farm',
    });

    const center = lookupDistrictCenter('MH', 'Pune');
    const poly = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 2.0,
    });
    const farm = await apiClient.createFarm(farmerSession, {
      farmName: 'Kale Drip Irrigation Farm',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Baramati',
      villageName: 'Malegaon',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    const parcel = await apiClient.createParcel(farmerSession, {
      farmId: farm.farmId,
      parcelName: 'Gat 88 Malegaon',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Baramati',
      villageName: 'Malegaon',
      surveyOrGatNumber: '88/1',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Vitthal Sakharam Kale',
      relationshipType: 'OWNER',
      grantLandownerOperationalAccess: true,
      grantLandownerFinancialAccess: true,
    });
    const plotPoly = buildSubdividedPlotPolygon({
      parentBoundary: parcel.boundaryGeoJson,
      preset: 'WEST_HALF',
    });
    const plot = await apiClient.createPlot(farmerSession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot B1 — Sugarcane',
      declaredAreaHectares: plotPoly.computedAreaHectares,
      boundaryGeoJson: plotPoly.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    const crop = await apiClient.createCropCycle(farmerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Sugarcane',
      varietyOrSeedName: 'Co-86032',
      season: 'ANNUAL',
      sowingDate: '2026-06-15',
      initialStatus: 'ACTIVE',
    });

    // Verify RecordActivityModal HTML input attributes no longer have step="0.5" min="0.1"
    const modalHtml = renderToStaticMarkup(
      React.createElement(RecordActivityModal, {
        t: FARMER_TRANSLATIONS.en,
        isSubmitting: false,
        plots: [plot],
        cropCycles: [crop],
        initialPlotId: plot.plotId,
        initialCropCycleId: crop.cropCycleId,
        onSubmit: async () => {},
        onCancel: () => {},
      })
    );
    expect(modalHtml).toContain('id="act-duration-hours"');
    expect(modalHtml).toContain('step="0.01"');
    expect(modalHtml).toContain('min="0.1"');
    expect(modalHtml).toContain('max="720"');
    expect(modalHtml).not.toContain('step="0.5" min="0.1"');

    // Valid irrigation durations: 0.5, 1.25, 2.5, and 4 hours MUST all succeed
    for (const validDuration of [0.5, 1.25, 2.5, 4]) {
      const created = await apiClient.recordActivity(farmerSession, {
        plotId: plot.plotId,
        cropCycleId: crop.cropCycleId,
        activityType: 'IRRIGATION',
        activityDate: '2026-08-10',
        irrigationMethod: 'DRIP',
        durationHours: validDuration,
        descriptionNotes: `Irrigation run for ${validDuration} hours`,
      });
      expect(created.durationHours).toBe(validDuration);
    }

    // Invalid irrigation durations: 0, -2, 721, and 1.255 (>2 decimals) MUST be rejected with 422
    for (const invalidDuration of [0, -2, 721, 1.255]) {
      let caughtError: FarmerApiClientError | null = null;
      try {
        await apiClient.recordActivity(farmerSession, {
          plotId: plot.plotId,
          cropCycleId: crop.cropCycleId,
          activityType: 'IRRIGATION',
          activityDate: '2026-08-11',
          irrigationMethod: 'DRIP',
          durationHours: invalidDuration,
        });
      } catch (err) {
        caughtError = err as FarmerApiClientError;
      }
      expect(caughtError).not.toBeNull();
      expect(caughtError?.status).toBe(422);
    }
  });

  // ==========================================================================
  // 5. TRUTHFUL PWA INSTALLATION STATUS
  // ==========================================================================
  it('GC-02.6: reports genuine PWA installation status and never claims App installed when running in preview or non-standalone mode', () => {
    const initialStatus = detectInitialPwaInstallStatus();
    expect(initialStatus).not.toBe('INSTALLED_STANDALONE');
    expect(initialStatus).not.toBe('INSTALL_PROMPT_ACCEPTED');

    expect(getPwaStatusHumanLabel('RUNNING_IN_PREVIEW')).toBe(
      'Running in AI Studio preview'
    );
    expect(getPwaStatusHumanLabel('INSTALL_PROMPT_AVAILABLE')).toBe(
      'Installation prompt available'
    );
    expect(getPwaStatusHumanLabel('INSTALLED_STANDALONE')).toBe(
      'App running in installed standalone mode'
    );

    const pwaHtml = renderToStaticMarkup(
      React.createElement(PWAInstallAction, {
        t: FARMER_TRANSLATIONS.en,
      })
    );
    expect(pwaHtml).toContain('data-testid="pwa-install-button"');
    expect(pwaHtml).not.toContain('data-testid="pwa-installed-badge"');
  });
});
