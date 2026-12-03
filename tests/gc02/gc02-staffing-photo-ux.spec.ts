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
import { FoundationConfigService } from '../../src/backend/foundation/config/foundation-config.service';
import { IntegrationsConfigService } from '../../src/backend/integrations/config/integrations-config.service';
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
  // 1. LOGIN-FIRST APPLICATION EXPERIENCE & CONSOLIDATED ACCOUNT/PROFILE MENU
  // ==========================================================================
  it('GC-02.1: renders a mobile-only login screen without prefilled sample farmer or registration fields, and places a single Logout inside the Account/Profile Menu', async () => {
    const unauthHtml = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: null,
      })
    );

    // Must show login form with +91 mobile number input ONLY (no name, farm name, role, or sample farmer button)
    expect(unauthHtml).toContain('id="signin-phone"');
    expect(unauthHtml).toContain('+91 Mobile OTP Login');
    expect(unauthHtml).not.toContain('id="signin-farmer-name"');
    expect(unauthHtml).not.toContain('id="signin-village-name"');
    expect(unauthHtml).not.toContain('id="signin-role"');
    expect(unauthHtml).not.toContain('Ramesh Tukaram Patil');
    expect(unauthHtml).not.toContain('+919822012345');
    expect(unauthHtml).not.toContain('Quick Fill Sample Farmer');
    expect(unauthHtml).not.toContain('data-testid="dev-test-otp-hint"');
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

    // Authenticated App with Account/Profile menu closed MUST NOT render a duplicate Logout button in the top bar
    const authHtmlClosedMenu = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: session,
        initialAccountMenuOpen: false,
      })
    );
    expect(authHtmlClosedMenu).toContain(
      'data-testid="account-profile-menu-btn"'
    );
    expect(authHtmlClosedMenu).not.toContain('data-testid="logout-btn"');
    expect(authHtmlClosedMenu).not.toContain(
      'data-testid="account-profile-dropdown"'
    );

    // Authenticated App with Account/Profile menu open renders user name, masked mobile, farm/role, switch farm, and single logout
    const authHtmlOpenMenu = renderToStaticMarkup(
      React.createElement(App, {
        apiClient,
        initialSession: session,
        initialAccountMenuOpen: true,
      })
    );
    expect(authHtmlOpenMenu).toContain(
      'data-testid="account-profile-dropdown"'
    );
    expect(authHtmlOpenMenu).toContain('data-testid="account-menu-user-name"');
    expect(authHtmlOpenMenu).toContain(
      'data-testid="account-menu-masked-phone"'
    );
    expect(authHtmlOpenMenu).toContain(
      'data-testid="account-menu-current-farm-role"'
    );
    expect(authHtmlOpenMenu).toContain('data-testid="switch-farmer-btn"');
    expect(authHtmlOpenMenu).toContain('data-testid="logout-btn"');
    // Only ONE logout button exists in the entire rendered DOM
    expect(
      authHtmlOpenMenu.split('data-testid="logout-btn"').length - 1
    ).toBe(1);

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

  // ==========================================================================
  // 6. SEPARATE EXISTING USER LOGIN VS. NEW USER REGISTRATION WORKFLOW
  // ==========================================================================
  it('GC-02.7: separates existing user login (phone + OTP only, no name/farm/role re-entry) from new user registration (requires name, does not auto-create a farm)', async () => {
    const newFarmerPhone = '+919822008811';

    // 1. Request OTP for an unregistered mobile number -> isExistingFarmer === false
    const challengeNew = await apiClient.requestLoginOtp({
      phoneE164: newFarmerPhone,
      preferredLocale: 'en',
    });
    expect(challengeNew.isExistingFarmer).toBe(false);

    // 2. Attempting to verify OTP for a brand-new mobile number WITHOUT farmerName fails with 422 ERR_REGISTRATION_NAME_REQUIRED
    await expect(
      apiClient.verifyLoginOtp({
        challengeId: challengeNew.challengeId,
        phoneE164: newFarmerPhone,
        otpCode: challengeNew.devTestOtpCode!,
        preferredLocale: 'en',
      })
    ).rejects.toMatchObject({
      status: 422,
      errorCode: 'ERR_REGISTRATION_NAME_REQUIRED',
    });

    // 3. Request a fresh OTP for the new user and complete registration with farmerName ONLY
    const challengeNew2 = await apiClient.requestLoginOtp({
      phoneE164: newFarmerPhone,
      preferredLocale: 'en',
    });
    const registeredSessionDto = await apiClient.verifyLoginOtp({
      challengeId: challengeNew2.challengeId,
      phoneE164: newFarmerPhone,
      otpCode: challengeNew2.devTestOtpCode!,
      farmerName: 'Dattatray Shankar More',
      preferredLocale: 'en',
    });
    const registeredSession = mapAuthSessionDtoToActiveSession(
      registeredSessionDto,
      'en'
    );
    expect(registeredSession.displayName).toBe('Dattatray Shankar More');

    // Verify NO farm was automatically created during user registration
    const initialFarms = await apiClient.listFarms(registeredSession);
    expect(initialFarms.items).toHaveLength(0);

    // Create a farm explicitly via the separate Create Farm workflow
    const center = lookupDistrictCenter('MH', 'Nashik');
    const poly = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 2.5,
    });
    const createdFarm = await apiClient.createFarm(registeredSession, {
      farmName: 'More Family Vineyard',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      declaredAreaHectares: 2.5,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    expect(createdFarm.farmName).toBe('More Family Vineyard');

    // Logout
    await apiClient.logoutSession(registeredSession);

    // 4. Existing user login: request OTP -> isExistingFarmer === true -> verify OTP with ONLY challengeId, phoneE164, otpCode (NO farmerName, NO farm name, NO role)
    const challengeExisting = await apiClient.requestLoginOtp({
      phoneE164: newFarmerPhone,
      preferredLocale: 'en',
    });
    expect(challengeExisting.isExistingFarmer).toBe(true);

    const existingLoginDto = await apiClient.verifyLoginOtp({
      challengeId: challengeExisting.challengeId,
      phoneE164: newFarmerPhone,
      otpCode: challengeExisting.devTestOtpCode!,
    });
    const reloggedSession = mapAuthSessionDtoToActiveSession(
      existingLoginDto,
      'en'
    );
    expect(reloggedSession.displayName).toBe('Dattatray Shankar More');
    expect(reloggedSession.userId).toBe(registeredSession.userId);
    expect(reloggedSession.tenantId).toBe(registeredSession.tenantId);

    const farmsAfterRelogin = await apiClient.listFarms(reloggedSession);
    expect(farmsAfterRelogin.items).toHaveLength(1);
    expect(farmsAfterRelogin.items[0].farmId).toBe(createdFarm.farmId);
  });

  // ==========================================================================
  // 7. CONTROLLED OTP CONFIG & PRODUCTION FAIL-CLOSED SAFEGUARDS
  // ==========================================================================
  it('GC-02.8: requires explicit OTP_DELIVERY_MODE=MOCK in development, validates mode values, and fails closed if MOCK mode is enabled in production', () => {
    // 1. Default development environment without explicit OTP_DELIVERY_MODE=MOCK defaults to SMS mode and does NOT expose test OTP
    const devFoundationCfg = new FoundationConfigService({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
    });
    const devIntegrationsCfg = new IntegrationsConfigService(devFoundationCfg, {
      NODE_ENV: 'development',
      ADAPTER_MODE: 'local_mock',
    });
    expect(devIntegrationsCfg.config.otpDeliveryMode).toBe('SMS');
    expect(devIntegrationsCfg.config.exposeDeterministicTestOtp).toBe(false);
    expect(devIntegrationsCfg.config.smsProviderConfigured).toBe(false);

    // 2. Explicit OTP_DELIVERY_MODE=MOCK in development enables MOCK mode with demo OTP display
    const devMockCfg = new IntegrationsConfigService(devFoundationCfg, {
      NODE_ENV: 'development',
      ADAPTER_MODE: 'local_mock',
      OTP_DELIVERY_MODE: 'MOCK',
    });
    expect(devMockCfg.config.otpDeliveryMode).toBe('MOCK');
    expect(devMockCfg.config.exposeDeterministicTestOtp).toBe(true);

    // 3. Invalid OTP_DELIVERY_MODE throws ERR_INVALID_OTP_DELIVERY_MODE
    expect(
      () =>
        new IntegrationsConfigService(devFoundationCfg, {
          NODE_ENV: 'development',
          ADAPTER_MODE: 'local_mock',
          OTP_DELIVERY_MODE: 'INVALID_MODE',
        })
    ).toThrow(/OTP_DELIVERY_MODE must be "MOCK" or "SMS"/);

    // 4. Production environment fails closed (SAFE-01) if OTP_DELIVERY_MODE=MOCK, EXPOSE_TEST_OTP=true, or MOCK_OTP_EXPOSE_IN_RESPONSE=true
    const prodFoundationCfg = new FoundationConfigService({
      NODE_ENV: 'production',
      ADAPTER_MODE: 'cloud_live',
      DB_ENGINE_MODE: 'postgres_native',
      DB_MIGRATOR_URL:
        'postgresql://argon_migrator:prod_sec_1@127.0.0.1:5432/krishisetu_prod',
      DB_APP_USER_URL:
        'postgresql://argon_app_user:prod_sec_2@127.0.0.1:5432/krishisetu_prod',
      LOCAL_DEV_KMS_KEK_ID: 'arn:aws:kms:ap-south-1:123456789012:key/live-kek',
    });
    expect(
      () =>
        new IntegrationsConfigService(prodFoundationCfg, {
          NODE_ENV: 'production',
          ADAPTER_MODE: 'cloud_live',
          OTP_DELIVERY_MODE: 'MOCK',
        })
    ).toThrow(/SAFE-01 Violation/);

    expect(
      () =>
        new IntegrationsConfigService(prodFoundationCfg, {
          NODE_ENV: 'production',
          ADAPTER_MODE: 'cloud_live',
          EXPOSE_TEST_OTP: 'true',
        })
    ).toThrow(/SAFE-01 Violation/);
  });

  // ==========================================================================
  // 8. PLOT-TO-ACTIVITY ASSOCIATION & FARM/PLOT FILTERING
  // ==========================================================================
  it('GC-02.9: binds recorded activities to the exact selected plot, prevents plot/crop mismatches, and filters activities by farmId, plotId, and cropCycleId', async () => {
    const farmerSession = await signInWithOtp({
      phoneE164: '+919822008822',
      farmerName: 'Prakash Narayan Pawar',
    });

    const center = lookupDistrictCenter('MH', 'Nashik');
    const poly1 = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 4.0,
      parcelIndexOffset: 0,
    });
    const farm1 = await apiClient.createFarm(farmerSession, {
      farmName: 'Pawar North Farm (Farm 1)',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: poly1.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    const parcel1 = await apiClient.createParcel(farmerSession, {
      farmId: farm1.farmId,
      parcelName: 'Gat 201 Parcel',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      surveyOrGatNumber: '201/1',
      declaredAreaHectares: 4.0,
      boundaryGeoJson: poly1.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Prakash Narayan Pawar',
      relationshipType: 'OWNER',
      grantLandownerOperationalAccess: true,
      grantLandownerFinancialAccess: true,
    });

    const plot1Poly = buildSubdividedPlotPolygon({
      parentBoundary: parcel1.boundaryGeoJson,
      preset: 'WEST_HALF',
    });
    const plot1 = await apiClient.createPlot(farmerSession, {
      farmId: farm1.farmId,
      parcelId: parcel1.parcelId,
      plotName: 'Plot 1 — Onion',
      declaredAreaHectares: plot1Poly.computedAreaHectares,
      boundaryGeoJson: plot1Poly.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });

    const plot2Poly = buildSubdividedPlotPolygon({
      parentBoundary: parcel1.boundaryGeoJson,
      preset: 'EAST_HALF',
    });
    const plot2 = await apiClient.createPlot(farmerSession, {
      farmId: farm1.farmId,
      parcelId: parcel1.parcelId,
      plotName: 'Plot 2 — Soybean',
      declaredAreaHectares: plot2Poly.computedAreaHectares,
      boundaryGeoJson: plot2Poly.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'SPRINKLER',
      initialStatus: 'ACTIVE',
    });

    const cropPlot1 = await apiClient.createCropCycle(farmerSession, {
      farmId: farm1.farmId,
      plotId: plot1.plotId,
      cropName: 'Onion',
      varietyOrSeedName: 'N-53 Red',
      season: 'RABI',
      sowingDate: '2026-10-01',
      initialStatus: 'ACTIVE',
    });

    const cropPlot2 = await apiClient.createCropCycle(farmerSession, {
      farmId: farm1.farmId,
      plotId: plot2.plotId,
      cropName: 'Soybean',
      varietyOrSeedName: 'JS-335',
      season: 'KHARIF',
      sowingDate: '2026-07-01',
      initialStatus: 'ACTIVE',
    });

    // Attempting to submit Plot 1 with Plot 2's crop cycle MUST fail with 404 ERR_CROP_CYCLE_NOT_FOUND_ON_PLOT
    await expect(
      apiClient.recordActivity(farmerSession, {
        plotId: plot1.plotId,
        cropCycleId: cropPlot2.cropCycleId,
        activityType: 'IRRIGATION',
        activityDate: '2026-10-10',
        durationHours: 2,
      })
    ).rejects.toMatchObject({
      status: 404,
      errorCode: 'ERR_CROP_CYCLE_NOT_FOUND_ON_PLOT',
    });

    // Record activity specifically on Plot 2
    const actPlot2 = await apiClient.recordActivity(farmerSession, {
      plotId: plot2.plotId,
      cropCycleId: cropPlot2.cropCycleId,
      activityType: 'WEED_CONTROL',
      activityDate: '2026-08-05',
      labourCount: 3,
      durationHours: 4,
      descriptionNotes: 'Weeding completed specifically on Plot 2 Soybean',
    });
    expect(actPlot2.plotId).toBe(plot2.plotId);
    expect(actPlot2.cropCycleId).toBe(cropPlot2.cropCycleId);

    // Filter activities by Plot 1 -> MUST be empty (Plot 1 does NOT show Plot 2's activity)
    const plot1Activities = await apiClient.listActivities(farmerSession, {
      plotId: plot1.plotId,
    });
    expect(plot1Activities.items).toHaveLength(0);

    // Filter activities by Plot 2 -> MUST contain Plot 2's activity
    const plot2Activities = await apiClient.listActivities(farmerSession, {
      plotId: plot2.plotId,
    });
    expect(plot2Activities.items).toHaveLength(1);
    expect(plot2Activities.items[0].activityId).toBe(actPlot2.activityId);
    expect(plot2Activities.items[0].plotId).toBe(plot2.plotId);

    // Verify RecordActivityModal renders explicit Plot selector and selected plot header badge
    const recordModalHtml = renderToStaticMarkup(
      React.createElement(RecordActivityModal, {
        t: FARMER_TRANSLATIONS.en,
        isSubmitting: false,
        plots: [plot1, plot2],
        cropCycles: [cropPlot1, cropPlot2],
        initialPlotId: plot2.plotId,
        initialCropCycleId: cropPlot2.cropCycleId,
        onSubmit: async () => {},
        onCancel: () => {},
      })
    );
    expect(recordModalHtml).toContain('data-testid="activity-plot-select"');
    expect(recordModalHtml).toContain(
      'data-testid="record-activity-selected-plot-banner"'
    );
    expect(recordModalHtml).toContain('Plot 2 — Soybean');

    // Verify CropActivityTimelineModal renders plot filter and prominent plot badge on timeline entry
    const timelineHtml = renderToStaticMarkup(
      React.createElement(CropActivityTimelineModal, {
        t: FARMER_TRANSLATIONS.en,
        farms: [farm1],
        plots: [plot1, plot2],
        cropCycles: [cropPlot1, cropPlot2],
        activities: [actPlot2],
        initialPlotId: plot2.plotId,
        onRecordNewActivity: () => {},
        onClose: () => {},
      })
    );
    expect(timelineHtml).toContain('data-testid="timeline-filter-plot"');
    expect(timelineHtml).toContain(
      `data-testid="activity-plot-badge-${actPlot2.activityId}"`
    );
    expect(timelineHtml).toContain('Plot 2 — Soybean');
  });

  // ==========================================================================
  // 9. REAL DEVICE-SIZE PHOTO UPLOAD (>250 KB) & ?token= IMAGE CONTENT RETRIEVAL
  // ==========================================================================
  it('GC-02.10: accepts realistic multi-hundred-KB camera/gallery photo uploads (>250 KB) without HTTP 413 and serves binary image via ?token= query parameter', async () => {
    const farmerSession = await signInWithOtp({
      phoneE164: '+919822008833',
      farmerName: 'Babanrao Madhav Gaikwad',
    });

    const center = lookupDistrictCenter('MH', 'Pune');
    const poly = buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: 2.0,
    });
    const farm = await apiClient.createFarm(farmerSession, {
      farmName: 'Gaikwad Pomegranate Orchard',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Junnar',
      villageName: 'Alephata',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
    });
    const parcel = await apiClient.createParcel(farmerSession, {
      farmId: farm.farmId,
      parcelName: 'Gat 309 Alephata',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Junnar',
      villageName: 'Alephata',
      surveyOrGatNumber: '309/A',
      declaredAreaHectares: 2.0,
      boundaryGeoJson: poly.polygon,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Babanrao Madhav Gaikwad',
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
      plotName: 'Plot G1 — Bhagwa Pomegranate',
      declaredAreaHectares: plotPoly.computedAreaHectares,
      boundaryGeoJson: plotPoly.polygon,
      areaDiscrepancyAcknowledged: true,
      soilType: 'RED_LOAMY',
      irrigationSource: 'DRIP_IRRIGATION',
      initialStatus: 'ACTIVE',
    });
    const crop = await apiClient.createCropCycle(farmerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Pomegranate',
      varietyOrSeedName: 'Bhagwa',
      season: 'ANNUAL',
      sowingDate: '2026-06-01',
      initialStatus: 'ACTIVE',
    });

    // Construct a realistic 280 KB valid JPEG buffer (starts with FF D8 FF E0 and ends with FF D9)
    // This exceeds Express's default 100 KB body limit and proves the 25 MB limit works end-to-end
    const rawJpegBytes = Buffer.alloc(280 * 1024, 0x42);
    rawJpegBytes[0] = 0xff;
    rawJpegBytes[1] = 0xd8;
    rawJpegBytes[2] = 0xff;
    rawJpegBytes[3] = 0xe0;
    rawJpegBytes[rawJpegBytes.length - 2] = 0xff;
    rawJpegBytes[rawJpegBytes.length - 1] = 0xd9;
    const largeJpegBase64 = rawJpegBytes.toString('base64');
    expect(largeJpegBase64.length).toBeGreaterThan(350 * 1024);

    const activity = await apiClient.recordActivity(farmerSession, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'FERTILIZER_APPLICATION',
      activityDate: '2026-09-14',
      productOrMaterialName: 'Micronutrient Foliar Spray',
      quantity: 5,
      unit: 'kg',
      descriptionNotes: 'High-resolution Android camera field observation photo',
      photos: [
        {
          fileName: 'IMG_20260914_ANDROID_CAMERA.jpg',
          mimeType: 'image/jpeg',
          base64Content: largeJpegBase64,
          caption: 'Fruit setting stage camera photo (280 KB)',
        },
      ],
    });

    expect(activity.photos).toHaveLength(1);
    const uploadedPhoto = activity.photos[0];
    expect(uploadedPhoto.fileSizeBytes).toBe(280 * 1024);
    expect(uploadedPhoto.mimeType).toBe('image/jpeg');

    // Verify browser <img> tag retrieval using ?token=<sessionToken> query parameter (no Authorization header needed)
    const imgQueryRes = await request(app.getHttpServer()).get(
      `/api/v1/activities/${activity.activityId}/photos/${uploadedPhoto.photoId}/content?token=${encodeURIComponent(
        farmerSession.sessionToken!
      )}`
    );
    expect(imgQueryRes.status).toBe(200);
    expect(imgQueryRes.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.from(imgQueryRes.body).length).toBe(280 * 1024);
    expect(Buffer.from(imgQueryRes.body).equals(rawJpegBytes)).toBe(true);
  });

  // ==========================================================================
  // 10. CONTROLLED OTP DELIVERY STRATEGY — MOCK MODE (DEMO LABEL, ATTEMPTS, RATE LIMIT)
  // ==========================================================================
  it('GC-02.11: in MOCK mode, returns Development Demo OTP — Not an SMS label, requires manual verification, and enforces attempt lockout and rate limits', async () => {
    const testPhone = '+919822008855';

    // 1. Request OTP in MOCK mode
    const challenge = await apiClient.requestLoginOtp({
      phoneE164: testPhone,
      preferredLocale: 'en',
    });
    expect(challenge.otpDeliveryMode).toBe('MOCK');
    expect(challenge.deliveryStatus).toBe('MOCK_DISPLAY_ONLY');
    expect(challenge.demoOtpLabel).toBe('Development Demo OTP — Not an SMS');
    expect(challenge.demoOtpCode).toMatch(/^\d{6}$/);
    expect(challenge.resendAvailableInSeconds).toBe(30);
    expect(challenge.expiresInSeconds).toBe(300);

    // 2. Enforce 3-attempt limit -> 3 wrong OTP attempts lock the challenge with 429
    for (let attempt = 1; attempt <= 2; attempt++) {
      await expect(
        apiClient.verifyLoginOtp({
          challengeId: challenge.challengeId,
          phoneE164: testPhone,
          otpCode: '000000',
          farmerName: 'Mock Attempt Tester',
        })
      ).rejects.toMatchObject({
        status: 401,
      });
    }

    // 3rd wrong attempt triggers lockout (429 Too Many Requests)
    await expect(
      apiClient.verifyLoginOtp({
        challengeId: challenge.challengeId,
        phoneE164: testPhone,
        otpCode: '000000',
        farmerName: 'Mock Attempt Tester',
      })
    ).rejects.toMatchObject({
      status: 429,
    });

    // 3. Enforce hourly rate limit (5 OTP requests per hour per phone; 1 already sent above -> send 4 more, 6th must fail with 429)
    for (let i = 2; i <= 5; i++) {
      const nextReq = await apiClient.requestLoginOtp({
        phoneE164: testPhone,
        preferredLocale: 'en',
      });
      expect(nextReq.otpDeliveryMode).toBe('MOCK');
    }

    await expect(
      apiClient.requestLoginOtp({
        phoneE164: testPhone,
        preferredLocale: 'en',
      })
    ).rejects.toMatchObject({
      status: 429,
    });
  });

  // ==========================================================================
  // 11. CONTROLLED OTP DELIVERY STRATEGY — SMS MODE (UNCONFIGURED, FAILURE, ACCEPTED)
  // ==========================================================================
  it('GC-02.12: in SMS mode, rejects when provider is unconfigured or fails delivery, and when configured dispatches via SMS adapter without exposing OTP values', async () => {
    const smsTempDir = mkdtempSync(join(tmpdir(), 'krishisetu-sms-mode-test-'));
    let smsApp: INestApplication | null = null;

    try {
      // CASE A: SMS mode with unconfigured provider (default when no SMS gateway subscription is active)
      smsApp = await createFoundationApp({
        NODE_ENV: 'development',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: join(smsTempDir, 'pglite-unconfigured'),
        LOCAL_STORAGE_PERSIST_DIR: smsTempDir,
        OTP_DELIVERY_MODE: 'SMS',
        SMS_GATEWAY_PROVIDER_CONFIGURED: 'false',
      });
      await smsApp.init();

      const unconfiguredRes = await request(smsApp.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({
          phoneE164: '+919822008866',
          preferredLocale: 'en',
        });
      expect(unconfiguredRes.status).toBe(503);
      expect(unconfiguredRes.body.errorCode).toBe(
        'ERR_SMS_PROVIDER_NOT_CONFIGURED'
      );
      expect(unconfiguredRes.body.detail).toContain(
        'SMS gateway provider is not configured'
      );
      // Must NOT expose any OTP field
      expect(unconfiguredRes.body.demoOtpCode).toBeUndefined();
      expect(unconfiguredRes.body.devTestOtpCode).toBeUndefined();

      await smsApp.close();
      smsApp = null;

      // CASE B: SMS mode with configured provider but simulated upstream delivery failure
      smsApp = await createFoundationApp({
        NODE_ENV: 'development',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: join(smsTempDir, 'pglite-failure'),
        LOCAL_STORAGE_PERSIST_DIR: smsTempDir,
        OTP_DELIVERY_MODE: 'SMS',
        SMS_GATEWAY_PROVIDER_CONFIGURED: 'true',
        SMS_GATEWAY_SIMULATE_FAILURE: 'true',
      });
      await smsApp.init();

      const failedDeliveryRes = await request(smsApp.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({
          phoneE164: '+919822008877',
          preferredLocale: 'en',
        });
      expect(failedDeliveryRes.status).toBe(503);
      expect(failedDeliveryRes.body.errorCode).toBe('ERR_SMS_DELIVERY_FAILED');
      expect(failedDeliveryRes.body.detail).toContain(
        'SMS gateway failed to deliver the verification code'
      );
      expect(failedDeliveryRes.body.demoOtpCode).toBeUndefined();
      expect(failedDeliveryRes.body.devTestOtpCode).toBeUndefined();

      await smsApp.close();
      smsApp = null;

      // CASE C: SMS mode with configured provider acceptance — dispatches via SMS adapter and NEVER exposes OTP in API response
      smsApp = await createFoundationApp({
        NODE_ENV: 'development',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: join(smsTempDir, 'pglite-accepted'),
        LOCAL_STORAGE_PERSIST_DIR: smsTempDir,
        OTP_DELIVERY_MODE: 'SMS',
        SMS_GATEWAY_PROVIDER_CONFIGURED: 'true',
        SMS_GATEWAY_SIMULATE_FAILURE: 'false',
      });
      await smsApp.init();

      const acceptedRes = await request(smsApp.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({
          phoneE164: '+919822008899',
          preferredLocale: 'en',
        });
      expect(acceptedRes.status).toBe(200);
      expect(acceptedRes.body.otpDeliveryMode).toBe('SMS');
      expect(acceptedRes.body.deliveryStatus).toBe('SMS_ACCEPTED_BY_PROVIDER');
      expect(acceptedRes.body.smsDispatchId).toBeDefined();
      expect(acceptedRes.body.feedback.message).toBe(
        'OTP sent to your registered mobile number'
      );
      // Strict zero-OTP exposure check in SMS mode
      expect(acceptedRes.body.demoOtpCode).toBeUndefined();
      expect(acceptedRes.body.demoOtpLabel).toBeUndefined();
      expect(acceptedRes.body.devTestOtpCode).toBeUndefined();
      expect(acceptedRes.body.testOnlyDeterministicOtp).toBeUndefined();
      expect(JSON.stringify(acceptedRes.body)).not.toMatch(/\b\d{6}\b/);
    } finally {
      if (smsApp) {
        await smsApp.close();
      }
      if (existsSync(smsTempDir)) {
        rmSync(smsTempDir, { recursive: true, force: true });
      }
    }
  }, 30_000);
});

