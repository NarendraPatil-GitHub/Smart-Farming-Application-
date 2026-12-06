import 'reflect-metadata';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HttpException, INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import {
  CoreDomainService,
  normalizeIndianMobilePhoneE164,
} from '../../src/backend/core-domain/services/core-domain.service';
import { GeoJsonPolygon } from '../../src/backend/core-domain/spatial/geospatial-validation.service';
import { CropActivityService } from '../../src/backend/core-domain/services/crop-activity.service';
import { HarvestProduceService } from '../../src/backend/core-domain/services/harvest-produce.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { HealthController } from '../../src/backend/foundation/health/health.controller';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  KRISHISETU_NUMERIC_VALIDATION_MATRIX,
  KrishiSetuNumericFieldKey,
  validateAndConvertParcelAreaToHectares,
  validateKrishiSetuNumericField,
} from '../../src/shared/validation/krishisetu-numeric-validation';

const VALID_PARCEL_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9, 20.1],
      [73.902, 20.1],
      [73.902, 20.102],
      [73.9, 20.102],
      [73.9, 20.1],
    ],
  ],
};

const VALID_PLOT_POLYGON_A: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9001, 20.1001],
      [73.9009, 20.1001],
      [73.9009, 20.1009],
      [73.9001, 20.1009],
      [73.9001, 20.1001],
    ],
  ],
};

const VALID_PLOT_POLYGON_B: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9011, 20.1011],
      [73.9018, 20.1011],
      [73.9018, 20.1018],
      [73.9011, 20.1018],
      [73.9011, 20.1011],
    ],
  ],
};

const TEST_PHOTO_BASE64_A =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('GC-03: KrishiSetu Production Data Integrity, Identity, Multi-Farm Worker Access & Numeric Validation', () => {
  let primaryPersistDir: string;
  let workspaceMirrorDir: string;
  let nestApp: INestApplication;
  let coreService: CoreDomainService;
  let cropActivityService: CropActivityService;
  let harvestProduceService: HarvestProduceService;
  let healthController: HealthController;

  const bootStack = async (primaryDir: string, mirrorDir: string) => {
    process.env.LOCAL_STORAGE_PERSIST_DIR = primaryDir;
    process.env.PGLITE_DATA_DIR = path.join(primaryDir, 'pglite');
    process.env.KRISHISETU_DURABLE_MIRROR_DIR = mirrorDir;
    process.env.KRISHISETU_OTP_DELIVERY_MODE = 'MOCK';
    process.env.NODE_ENV = 'test';

    const app = await createFoundationApp();
    const core = app.get(CoreDomainService);
    const cropAct = app.get(CropActivityService);
    const harvestProd = app.get(HarvestProduceService);
    const health = app.get(HealthController);

    return {
      app,
      core,
      cropAct,
      harvestProd,
      health,
    };
  };

  beforeAll(async () => {
    primaryPersistDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'krishisetu-gc03-primary-')
    );
    workspaceMirrorDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'krishisetu-gc03-mirror-')
    );
    const stack = await bootStack(primaryPersistDir, workspaceMirrorDir);
    nestApp = stack.app;
    coreService = stack.core;
    cropActivityService = stack.cropAct;
    harvestProduceService = stack.harvestProd;
    healthController = stack.health;
  });

  afterAll(async () => {
    if (nestApp) {
      await nestApp.close();
    }
    delete process.env.KRISHISETU_DURABLE_MIRROR_DIR;
    fs.rmSync(primaryPersistDir, { recursive: true, force: true });
    fs.rmSync(workspaceMirrorDir, { recursive: true, force: true });
  });

  // ==========================================================================
  // 1. PERMANENT DATA PERSISTENCE & CONTAINER HIBERNATION RECOVERY
  // ==========================================================================
  describe('1. Permanent Data Persistence Across Container Hibernation, Restarts & Sessions', () => {
    it('persists all 11 business record types and photo binaries and automatically recovers them if /data is wiped on container hibernation', async () => {
      const uniquePhone = '+919765432101';
      const otpReq = await coreService.requestLoginOtp({
        phoneE164: uniquePhone,
        preferredLocale: 'en',
      });
      const verified = await coreService.verifyLoginOtp({
        challengeId: otpReq.challengeId,
        phoneE164: uniquePhone,
        otpCode: otpReq.demoOtpCode!,
        farmerName: 'GC03 Durable Persistence Farmer',
        villageOrFarmGroupName: 'GC03 Durable Farm Workspace',
      });

      const ctx = {
        tenantId: verified.tenantId,
        userId: verified.userId,
        locale: 'en' as const,
        phoneE164: uniquePhone,
      };

      // 1. Create Farm
      const farm = await coreService.createFarm(ctx, {
        farmName: 'GC03 Sahyadri Permanent Farm',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        declaredAreaHectares: 4.5,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
        notes: 'GC03-PERSIST-MARKER-FARM',
      });

      // 2. Create Land Parcel
      const parcel = await coreService.createLandParcel(ctx, {
        farmId: farm.farmId,
        parcelName: 'GC03 Gat 501 North Field',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        surveyOrGatNumber: '501/GC03',
        declaredAreaHectares: 4.18,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
        initialStatus: 'PROVISIONAL',
        landownerDisplayName: 'GC03 Durable Persistence Farmer',
        relationshipType: 'OWNER',
      });

      // 3. Create Cultivation Plot
      const plot = await coreService.createPlot(ctx, {
        farmId: farm.farmId,
        parcelId: parcel.parcelId,
        plotName: 'GC03 Plot Alpha',
        declaredAreaHectares: 0.67,
        boundaryGeoJson: VALID_PLOT_POLYGON_A,
        areaDiscrepancyAcknowledged: true,
        soilType: 'BLACK_COTTON_REGUR',
        irrigationSource: 'DRIP_IRRIGATION',
      });

      // 4. Create Crop Cycle
      const crop = await cropActivityService.createCropCycle(ctx, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropName: 'Onion (कांदा)',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        varietyOrSeedName: 'Bhima Super GC03',
        season: 'RABI',
        sowingDate: '2026-11-01',
        initialStatus: 'ACTIVE',
      });

      // 5. Record Activity + Upload Photo
      const activity = await cropActivityService.recordFarmActivity(ctx, {
        plotId: plot.plotId,
        cropCycleId: crop.cropCycleId,
        activityType: 'IRRIGATION',
        activityDate: '2026-11-05',
        irrigationMethod: 'DRIP',
        durationHours: 2.5,
        quantity: 1200,
        unit: 'litres',
        labourCount: 2,
        costInr: 450,
        descriptionNotes: 'GC03-PERSIST-ACTIVITY',
        photos: [
          {
            fileName: 'gc03_activity_photo.png',
            mimeType: 'image/png',
            base64Content: TEST_PHOTO_BASE64_A,
            caption: 'GC03 durable activity photo',
          },
        ],
      });
      expect(activity.photos.length).toBe(1);
      const expectedPhotoSha256 = createHash('sha256')
        .update(Buffer.from(TEST_PHOTO_BASE64_A, 'base64'))
        .digest('hex');
      expect(activity.photos[0].sha256Checksum).toBe(expectedPhotoSha256);

      // 6. Create Harvest Record + Photo
      const harvest = await harvestProduceService.createHarvest(ctx, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropCycleId: crop.cropCycleId,
        cropName: crop.cropName,
        harvestDate: '2026-11-20',
        harvestType: 'MAIN_HARVEST',
        quantity: 85.5,
        unit: 'QUINTAL',
        labourCount: 6,
        harvestCostInr: 3200,
        harvestNotes: 'GC03-PERSIST-HARVEST',
        photos: [
          {
            fileName: 'gc03_harvest_photo.png',
            mimeType: 'image/png',
            base64Content: TEST_PHOTO_BASE64_A,
          },
        ],
      });

      // 7. Create Produce Lot
      const lot = await harvestProduceService.createProduceLot(ctx, {
        harvestId: harvest.harvestId,
        quantity: 40.25,
        unit: 'QUINTAL',
        separationBasis: 'QUALITY',
        qualityGrade: 'GRADE_A',
        storageType: 'WAREHOUSE',
        storageLocationName: 'Niphad Onion Godown',
        bagOrCrateCount: 80,
      });

      // 8. Check persistence diagnostics before simulated hibernation
      const diagBefore =
        await healthController.getSafePersistenceDiagnostics();
      expect(diagBefore.status).toBe('HEALTHY');
      expect(diagBefore.databaseConnectivity).toBe('UP');
      expect(diagBefore.storageConnectivity).toBe('UP');
      expect(
        diagBefore.persistenceConfiguration.durableWorkspaceMirrorActive
      ).toBe(true);
      expect(
        diagBefore.persistenceConfiguration.durableSnapshotAvailable
      ).toBe(true);
      expect(
        diagBefore.objectStorageAvailability.databaseBlobTableReady
      ).toBe(true);

      // 9. SIMULATE CONTAINER HIBERNATION / EPHEMERAL VOLUME WIPE OF PRIMARY /data DIRECTORY
      await nestApp.close();
      fs.rmSync(primaryPersistDir, { recursive: true, force: true });
      fs.mkdirSync(primaryPersistDir, { recursive: true });

      // Reboot stack with empty primaryPersistDir but intact workspaceMirrorDir
      const recoveredStack = await bootStack(
        primaryPersistDir,
        workspaceMirrorDir
      );
      nestApp = recoveredStack.app;
      coreService = recoveredStack.core;
      cropActivityService = recoveredStack.cropAct;
      harvestProduceService = recoveredStack.harvestProd;
      healthController = recoveredStack.health;

      // 10. Verify all records survived the container /data wipe!
      const farmsAfter = await coreService.listFarms(ctx);
      expect(farmsAfter.items.some((f) => f.farmId === farm.farmId)).toBe(
        true
      );

      const parcelsAfter = await coreService.listLandParcels(ctx, farm.farmId);
      expect(
        parcelsAfter.items.some((p) => p.parcelId === parcel.parcelId)
      ).toBe(true);

      const plotsAfter = await coreService.listPlots(ctx, {
        parcelId: parcel.parcelId,
      });
      expect(plotsAfter.items.some((pl) => pl.plotId === plot.plotId)).toBe(
        true
      );

      const cropsAfter = await cropActivityService.listCropCycles(ctx, {
        farmId: farm.farmId,
      });
      expect(
        cropsAfter.items.some((c) => c.cropCycleId === crop.cropCycleId)
      ).toBe(true);

      const actsAfter = await cropActivityService.listFarmActivities(ctx, {
        cropCycleId: crop.cropCycleId,
      });
      expect(
        actsAfter.items.some((a) => a.activityId === activity.activityId)
      ).toBe(true);

      // Verify binary photo download still works and matches SHA-256!
      const photoBinary = await cropActivityService.getActivityPhotoContent(
        ctx,
        activity.activityId,
        activity.photos[0].photoId
      );
      expect(photoBinary.sha256Verified).toBe(true);
      expect(photoBinary.sha256Checksum).toBe(expectedPhotoSha256);
      const recoveredSha = createHash('sha256')
        .update(Buffer.from(photoBinary.base64Content, 'base64'))
        .digest('hex');
      expect(recoveredSha).toBe(expectedPhotoSha256);

      const harvestsAfter = await harvestProduceService.listHarvests(ctx, {
        farmId: farm.farmId,
      });
      expect(
        harvestsAfter.items.some((h) => h.harvestId === harvest.harvestId)
      ).toBe(true);

      const lotsAfter = await harvestProduceService.listProduceLots(ctx, {
        farmId: farm.farmId,
      });
      expect(lotsAfter.items.some((l) => l.lotId === lot.lotId)).toBe(true);

      // Verify login from a new session/device with the same mobile number restores the exact user and farms
      const reLoginOtp = await coreService.requestLoginOtp({
        phoneE164: uniquePhone,
      });
      expect(reLoginOtp.isExistingFarmer).toBe(true);
      const reLoginSession = await coreService.verifyLoginOtp({
        challengeId: reLoginOtp.challengeId,
        phoneE164: uniquePhone,
        otpCode: reLoginOtp.demoOtpCode!,
      });
      expect(reLoginSession.userId).toBe(verified.userId);
      expect(reLoginSession.publicDisplayId).toBe(verified.publicDisplayId);
      expect(
        reLoginSession.authorizedFarms.some((af) => af.farmId === farm.farmId)
      ).toBe(true);
    });
  });

  // ==========================================================================
  // 2. USER IDENTITY & MOBILE-NUMBER VALIDATION
  // ==========================================================================
  describe('2. User Identity & Indian Mobile-Number Normalization and Uniqueness', () => {
    it('normalizes valid Indian mobile formats to +91XXXXXXXXXX and rejects malformed numbers', () => {
      expect(normalizeIndianMobilePhoneE164('+919876543210')).toBe(
        '+919876543210'
      );
      expect(normalizeIndianMobilePhoneE164('9876543210')).toBe(
        '+919876543210'
      );
      expect(normalizeIndianMobilePhoneE164('09876543210')).toBe(
        '+919876543210'
      );
      expect(normalizeIndianMobilePhoneE164('+91 98765 43210')).toBe(
        '+919876543210'
      );
      expect(normalizeIndianMobilePhoneE164('+91-98765-43210')).toBe(
        '+919876543210'
      );

      // Rejections: 9 digits, 11 digits, non-numeric, invalid starting digit (0-5)
      for (const invalid of [
        '987654321',
        '98765432109',
        '+915876543210',
        '+910123456789',
        '+9198765abcde',
        '+919876543210abc',
        '',
        '   ',
      ]) {
        expect(() => normalizeIndianMobilePhoneE164(invalid)).toThrowError(
          HttpException
        );
      }
    });

    it('enforces one canonical userId and publicDisplayId per mobile number and rejects duplicate registration', async () => {
      const mobile = '+919812345670';
      const firstReg = await coreService.bootstrapFarmerWorkspace({
        farmerName: 'Canonical Farmer',
        phoneE164: mobile,
        villageOrFarmGroupName: 'Canonical Farm Workspace',
      });

      // Attempt duplicate new-account registration with allowExistingIdentity: false
      await expect(
        coreService.bootstrapFarmerWorkspace({
          farmerName: 'Duplicate Attempt',
          phoneE164: '9812345670',
          villageOrFarmGroupName: 'Another Workspace',
          allowExistingIdentity: false,
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_USER_MOBILE_NUMBER',
        }),
      });

      // Re-authenticating or creating an authorized workspace with the same mobile returns the exact same canonical userId
      const existingLogin = await coreService.bootstrapFarmerWorkspace({
        farmerName: 'Canonical Farmer',
        phoneE164: '09812345670',
        villageOrFarmGroupName: 'Canonical Farm Workspace',
        allowExistingIdentity: true,
      });
      expect(existingLogin.farmer.userId).toBe(firstReg.farmer.userId);
      expect(existingLogin.farmer.publicDisplayId).toBe(
        firstReg.farmer.publicDisplayId
      );
    });
  });

  // ==========================================================================
  // 3. WORKER & SERVANT LOGIN ACROSS MULTIPLE FARMS
  // ==========================================================================
  describe('3. Worker & Servant Multi-Farm Login, Farm Selection Screen & Farm-Scoped Access', () => {
    it('allows one worker with one mobile number to work across Owner 1 Farm 1 and Owner 2 Farm 2, renders the Multi-Farm Selection Screen, switches farms, and blocks revoked farms', async () => {
      // 1. Owner 1 creates Farm 1 in Tenant 1
      const owner1 = await coreService.bootstrapFarmerWorkspace({
        farmerName: 'Owner 1 Shivaji Patil',
        phoneE164: '+919811100001',
        villageOrFarmGroupName: 'Patil Family Farms',
      });
      const owner1Ctx = {
        tenantId: owner1.tenantId,
        userId: owner1.farmer.userId,
        locale: 'en' as const,
        phoneE164: '+919811100001',
      };
      const farm1 = await coreService.createFarm(owner1Ctx, {
        farmName: 'Farm 1 Surya Grape Vineyard',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Ozar',
        declaredAreaHectares: 5.0,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      const parcel1 = await coreService.createLandParcel(owner1Ctx, {
        farmId: farm1.farmId,
        parcelName: 'Farm 1 Gat 101',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Ozar',
        surveyOrGatNumber: '101/A',
        declaredAreaHectares: 4.18,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      const plot1 = await coreService.createPlot(owner1Ctx, {
        farmId: farm1.farmId,
        parcelId: parcel1.parcelId,
        plotName: 'Farm 1 Grape Plot',
        declaredAreaHectares: 0.67,
        boundaryGeoJson: VALID_PLOT_POLYGON_A,
        areaDiscrepancyAcknowledged: true,
        soilType: 'BLACK_COTTON_REGUR',
        irrigationSource: 'DRIP_IRRIGATION',
      });
      const crop1 = await cropActivityService.createCropCycle(owner1Ctx, {
        farmId: farm1.farmId,
        plotId: plot1.plotId,
        cropName: 'Grapes (द्राक्षे)',
        cropCategory: 'FRUITS_ORCHARD',
        season: 'PERENNIAL',
        sowingDate: '2026-10-01',
        initialStatus: 'ACTIVE',
      });

      // 2. Owner 2 creates Farm 2 in Tenant 2
      const owner2 = await coreService.bootstrapFarmerWorkspace({
        farmerName: 'Owner 2 Madhav Deshmukh',
        phoneE164: '+919822200002',
        villageOrFarmGroupName: 'Deshmukh Agro Farms',
      });
      const owner2Ctx = {
        tenantId: owner2.tenantId,
        userId: owner2.farmer.userId,
        locale: 'en' as const,
        phoneE164: '+919822200002',
      };
      const farm2 = await coreService.createFarm(owner2Ctx, {
        farmName: 'Farm 2 Godavari Onion Estate',
        stateCode: 'MH',
        districtName: 'Pune',
        talukaName: 'Junnar',
        villageName: 'Narayangaon',
        declaredAreaHectares: 4.5,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      const parcel2 = await coreService.createLandParcel(owner2Ctx, {
        farmId: farm2.farmId,
        parcelName: 'Farm 2 Gat 202',
        stateCode: 'MH',
        districtName: 'Pune',
        talukaName: 'Junnar',
        villageName: 'Narayangaon',
        surveyOrGatNumber: '202/B',
        declaredAreaHectares: 4.18,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      const plot2 = await coreService.createPlot(owner2Ctx, {
        farmId: farm2.farmId,
        parcelId: parcel2.parcelId,
        plotName: 'Farm 2 Onion Plot',
        declaredAreaHectares: 0.67,
        boundaryGeoJson: VALID_PLOT_POLYGON_A,
        areaDiscrepancyAcknowledged: true,
        soilType: 'RED_LOAM',
        irrigationSource: 'WELL_BOREWELL',
      });
      const crop2 = await cropActivityService.createCropCycle(owner2Ctx, {
        farmId: farm2.farmId,
        plotId: plot2.plotId,
        cropName: 'Onion (कांदा)',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        season: 'RABI',
        sowingDate: '2026-10-15',
        initialStatus: 'ACTIVE',
      });

      // 3. Assign the SAME worker mobile (+919833300003) to Farm 1 (as WORKER) and Farm 2 (as FARM_MANAGER)
      const workerPhone = '+919833300003';
      const assignment1 = await coreService.addFarmStaffMember(
        owner1Ctx,
        farm1.farmId,
        {
          displayName: 'Ramesh Shinde',
          phoneE164: workerPhone,
          assignmentRole: 'WORKER',
        }
      );
      const assignment2 = await coreService.addFarmStaffMember(
        owner2Ctx,
        farm2.farmId,
        {
          displayName: 'Ramesh Shinde',
          phoneE164: '9833300003', // without +91 prefix to verify normalization
          assignmentRole: 'FARM_MANAGER',
        }
      );

      // Canonical identity check: Worker has ONE userId across both owners' tenants
      expect(assignment1.assignedUserId).toBe(assignment2.assignedUserId);
      expect(assignment1.publicDisplayId).toBe(assignment2.publicDisplayId);

      // 4. Worker logs in via OTP
      const workerOtp = await coreService.requestLoginOtp({
        phoneE164: workerPhone,
      });
      expect(workerOtp.isExistingFarmer).toBe(true);
      const workerAuthDto = await coreService.verifyLoginOtp({
        challengeId: workerOtp.challengeId,
        phoneE164: workerPhone,
        otpCode: workerOtp.demoOtpCode!,
      });

      expect(workerAuthDto.userId).toBe(assignment1.assignedUserId);
      expect(workerAuthDto.requiresFarmSelection).toBe(true);
      expect(workerAuthDto.authorizedFarms.length).toBe(2);
      expect(
        workerAuthDto.authorizedFarms.map((f) => f.farmId).sort()
      ).toEqual([farm1.farmId, farm2.farmId].sort());

      // 5. Render <App /> with the worker's session and verify Multi-Farm Selection Screen
      const workerInitialSession: ActiveFarmerSession =
        mapAuthSessionDtoToActiveSession(workerAuthDto, 'en');
      const stubApiClient = {
        ensureSessionReady: async () => undefined,
        listFarms: async (s: ActiveFarmerSession) =>
          coreService.listFarms({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        listParcels: async (s: ActiveFarmerSession) =>
          coreService.listLandParcels({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        listPlots: async (s: ActiveFarmerSession) =>
          coreService.listPlots(
            {
              tenantId: s.tenantId,
              userId: s.userId,
              locale: 'en',
            },
            {}
          ),
        listCropCycles: async (s: ActiveFarmerSession) =>
          cropActivityService.listCropCycles({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        listActivities: async (s: ActiveFarmerSession) =>
          cropActivityService.listFarmActivities({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        listHarvests: async (s: ActiveFarmerSession) =>
          harvestProduceService.listHarvests({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        listProduceLots: async (s: ActiveFarmerSession) =>
          harvestProduceService.listProduceLots({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        getProduceInventoryOverview: async (s: ActiveFarmerSession) =>
          harvestProduceService.getInventoryOverview({
            tenantId: s.tenantId,
            userId: s.userId,
            locale: 'en',
          }),
        selectActiveFarm: async (s: ActiveFarmerSession, farmId: string) => {
          const dto = await coreService.selectActiveFarmForSession(
            {
              tenantId: s.tenantId,
              userId: s.userId,
              locale: 'en',
              phoneE164: s.phoneE164,
            },
            { farmId },
            `Bearer ${s.sessionToken}`
          );
          return mapAuthSessionDtoToActiveSession(dto, 'en');
        },
      } as unknown as KrishiSetuApiClient;

      const htmlMarkup = renderToStaticMarkup(
        React.createElement(App, {
          apiClient: stubApiClient,
          initialSession: workerInitialSession,
        })
      );

      expect(htmlMarkup).toContain('data-testid="multi-farm-selection-screen"');
      expect(htmlMarkup).toContain('Farm 1 Surya Grape Vineyard');
      expect(htmlMarkup).toContain('Owner 1 Shivaji Patil');
      expect(htmlMarkup).toContain('Farm Worker / Servant');
      expect(htmlMarkup).toContain(
        `data-testid="choose-authorized-farm-btn-${farm1.farmId}"`
      );

      expect(htmlMarkup).toContain('Farm 2 Godavari Onion Estate');
      expect(htmlMarkup).toContain('Owner 2 Madhav Deshmukh');
      expect(htmlMarkup).toContain('Farm Manager');
      expect(htmlMarkup).toContain(
        `data-testid="choose-authorized-farm-btn-${farm2.farmId}"`
      );

      // 6. Worker selects Farm 2 via API (cross-tenant switch from Tenant 1 to Tenant 2!)
      const selectedFarm2Dto = await coreService.selectActiveFarmForSession(
        {
          tenantId: workerInitialSession.tenantId,
          userId: workerInitialSession.userId,
          locale: 'en',
          phoneE164: workerPhone,
        },
        { farmId: farm2.farmId },
        `Bearer ${workerAuthDto.sessionToken}`
      );
      expect(selectedFarm2Dto.tenantId).toBe(owner2.tenantId);
      expect(selectedFarm2Dto.activeFarmId).toBe(farm2.farmId);
      expect(selectedFarm2Dto.requiresFarmSelection).toBe(false);

      const postSelectionMarkup = renderToStaticMarkup(
        React.createElement(App, {
          apiClient: stubApiClient,
          initialSession: mapAuthSessionDtoToActiveSession(
            selectedFarm2Dto,
            'en'
          ),
        })
      );
      expect(postSelectionMarkup).not.toContain(
        'data-testid="multi-farm-selection-screen"'
      );
      expect(postSelectionMarkup).toContain(
        'data-testid="active-farm-selector-banner"'
      );

      // 7. Worker records an activity on Farm 2 attributed to Worker's userId
      const workerFarm2Ctx = {
        tenantId: owner2.tenantId,
        userId: workerAuthDto.userId,
        locale: 'en' as const,
        phoneE164: workerPhone,
      };
      const actOnFarm2 = await cropActivityService.recordFarmActivity(
        workerFarm2Ctx,
        {
          plotId: plot2.plotId,
          cropCycleId: crop2.cropCycleId,
          activityType: 'WEED_CONTROL',
          activityDate: '2026-11-10',
          labourCount: 4,
          costInr: 1600,
          descriptionNotes: 'Worker Ramesh weeded Farm 2 Onion Plot',
        }
      );
      expect(actOnFarm2.farmId).toBe(farm2.farmId);
      expect(actOnFarm2.createdByUserId).toBe(workerAuthDto.userId);

      // 8. Worker switches back to Farm 1 and records an activity on Farm 1
      const switchedToFarm1 = await coreService.selectActiveFarmForSession(
        workerFarm2Ctx,
        { farmId: farm1.farmId },
        `Bearer ${workerAuthDto.sessionToken}`
      );
      expect(switchedToFarm1.tenantId).toBe(owner1.tenantId);
      expect(switchedToFarm1.activeFarmId).toBe(farm1.farmId);

      const workerFarm1Ctx = {
        tenantId: owner1.tenantId,
        userId: workerAuthDto.userId,
        locale: 'en' as const,
        phoneE164: workerPhone,
      };
      const actOnFarm1 = await cropActivityService.recordFarmActivity(
        workerFarm1Ctx,
        {
          plotId: plot1.plotId,
          cropCycleId: crop1.cropCycleId,
          activityType: 'IRRIGATION',
          activityDate: '2026-11-11',
          irrigationMethod: 'DRIP',
          durationHours: 3.25,
          descriptionNotes: 'Worker Ramesh irrigated Farm 1 Grape Plot',
        }
      );
      expect(actOnFarm1.farmId).toBe(farm1.farmId);
      expect(actOnFarm1.createdByUserId).toBe(workerAuthDto.userId);

      // 9. Owner 1 revokes Worker's assignment on Farm 1 -> Worker immediately loses access to Farm 1
      await coreService.updateFarmStaffAssignment(
        owner1Ctx,
        farm1.farmId,
        assignment1.assignmentId,
        { status: 'REVOKED', revokeAccess: true }
      );

      await expect(
        coreService.selectActiveFarmForSession(
          workerFarm2Ctx,
          { farmId: farm1.farmId },
          `Bearer ${workerAuthDto.sessionToken}`
        )
      ).rejects.toMatchObject({
        status: 403,
        response: expect.objectContaining({
          errorCode: 'ERR_FARM_ACCESS_REVOKED_OR_UNAUTHORIZED',
        }),
      });

      await expect(
        cropActivityService.recordFarmActivity(workerFarm1Ctx, {
          plotId: plot1.plotId,
          cropCycleId: crop1.cropCycleId,
          activityType: 'IRRIGATION',
          activityDate: '2026-11-12',
          irrigationMethod: 'DRIP',
          durationHours: 1.5,
        })
      ).rejects.toMatchObject({
        status: 403,
      });
    });
  });

  // ==========================================================================
  // 4. SYSTEMATIC NUMERIC VALIDATION MATRIX ACROSS ENTIRE APPLICATION
  // ==========================================================================
  describe('4. Systematic Numeric Validation Across All Agricultural & Financial Field Categories', () => {
    it('enforces exact min, max, integer/decimal precision, and rejects negative, zero (when positive required), NaN, Infinity, and malformed strings across all fields', () => {
      const allKeys = Object.keys(
        KRISHISETU_NUMERIC_VALIDATION_MATRIX
      ) as KrishiSetuNumericFieldKey[];
      expect(allKeys.length).toBeGreaterThanOrEqual(16);

      for (const key of allKeys) {
        const rule = KRISHISETU_NUMERIC_VALIDATION_MATRIX[key];

        // 1. Reject NaN, Infinity, non-numeric strings
        for (const bad of [NaN, Infinity, -Infinity, 'abc', '12.3.4', '--5']) {
          const res = validateKrishiSetuNumericField(key, bad);
          expect(res.isValid).toBe(false);
          expect(res.errorMessage).toBeTruthy();
        }

        // 2. Reject values below minimum (including negative values)
        if (rule.min > -90) {
          const belowMin = rule.min - 1;
          const resBelow = validateKrishiSetuNumericField(key, belowMin);
          expect(resBelow.isValid).toBe(false);
        }

        // 3. Reject zero when strictlyPositive is true; allow zero when strictlyPositive is false and min <= 0
        const zeroRes = validateKrishiSetuNumericField(key, 0);
        if (rule.strictlyPositive) {
          expect(zeroRes.isValid).toBe(false);
        } else if (rule.min <= 0) {
          expect(zeroRes.isValid).toBe(true);
          expect(zeroRes.value).toBe(0);
        }

        // 4. Reject values above maximum
        const aboveMax = rule.max + 1;
        const resAbove = validateKrishiSetuNumericField(key, aboveMax);
        expect(resAbove.isValid).toBe(false);

        // 5. Reject excessive decimal places without silent truncation
        if (rule.integerOnly) {
          const fracRes = validateKrishiSetuNumericField(key, '2.5');
          expect(fracRes.isValid).toBe(false);
        } else {
          const tooManyDecimals = `${Math.max(1, Math.ceil(rule.min))}.${'1'.repeat(rule.maxDecimals + 1)}`;
          const decRes = validateKrishiSetuNumericField(key, tooManyDecimals);
          expect(decRes.isValid).toBe(false);
        }

        // 6. Accept valid boundary and typical values
        const validMin = validateKrishiSetuNumericField(key, rule.min);
        expect(validMin.isValid).toBe(true);
        const validMax = validateKrishiSetuNumericField(key, rule.max);
        expect(validMax.isValid).toBe(true);
      }

      // Verify parcel area unit conversion validation (HECTARE, ACRE, GUNTHA, SQ_METER)
      expect(
        validateAndConvertParcelAreaToHectares(10, 'GUNTHA').isValid
      ).toBe(true);
      expect(
        validateAndConvertParcelAreaToHectares(-2, 'ACRE').isValid
      ).toBe(false);
      expect(
        validateAndConvertParcelAreaToHectares(0, 'HECTARE').isValid
      ).toBe(false);
    });
  });

  // ==========================================================================
  // 5. DUPLICATE RECORD PREVENTION ACROSS ALL DOMAIN ENTITIES
  // ==========================================================================
  describe('5. Duplicate Record Prevention Across Farms, Staff, Parcels, Plots, Crops, Activities, Harvests, Lots & Photos', () => {
    it('prevents duplicate worker assignments, duplicate parcel survey numbers, duplicate plot names, duplicate crop cycles, rapid duplicate activity/harvest/lot submissions, and duplicate photo uploads', async () => {
      const owner = await coreService.bootstrapFarmerWorkspace({
        farmerName: 'Dup Guard Farmer',
        phoneE164: '+919844400004',
        villageOrFarmGroupName: 'Dup Guard Farm',
      });
      const ctx = {
        tenantId: owner.tenantId,
        userId: owner.farmer.userId,
        locale: 'en' as const,
        phoneE164: '+919844400004',
      };

      const farm = await coreService.createFarm(ctx, {
        farmName: 'Dup Guard Farm 1',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Lasalgaon',
        declaredAreaHectares: 4.5,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });

      // A. Duplicate active worker assignment on the same farm -> 409 ERR_DUPLICATE_FARM_WORKER_ASSIGNMENT
      await coreService.addFarmStaffMember(ctx, farm.farmId, {
        displayName: 'Sunil Worker',
        phoneE164: '+919855500005',
        assignmentRole: 'WORKER',
      });
      await expect(
        coreService.addFarmStaffMember(ctx, farm.farmId, {
          displayName: 'Sunil Worker Again',
          phoneE164: '9855500005',
          assignmentRole: 'WORKER',
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_FARM_WORKER_ASSIGNMENT',
        }),
      });

      // B. Duplicate parcel survey/gat number in same farm & village -> 409 ERR_DUPLICATE_PARCEL_SURVEY_NUMBER
      const parcel = await coreService.createLandParcel(ctx, {
        farmId: farm.farmId,
        parcelName: 'Gat 777 Parcel',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Lasalgaon',
        surveyOrGatNumber: '777/1A',
        declaredAreaHectares: 4.18,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      await expect(
        coreService.createLandParcel(ctx, {
          farmId: farm.farmId,
          parcelName: 'Duplicate Survey Parcel',
          stateCode: 'MH',
          districtName: 'Nashik',
          talukaName: 'Niphad',
          villageName: 'Lasalgaon',
          surveyOrGatNumber: '777/1a', // case-insensitive check
          declaredAreaHectares: 4.18,
          boundaryGeoJson: VALID_PARCEL_POLYGON,
          areaDiscrepancyAcknowledged: true,
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_PARCEL_SURVEY_NUMBER',
        }),
      });

      // C. Duplicate plot name in same parcel -> 409 ERR_DUPLICATE_PLOT_IN_PARCEL
      const plot = await coreService.createPlot(ctx, {
        farmId: farm.farmId,
        parcelId: parcel.parcelId,
        plotName: 'North Block A',
        declaredAreaHectares: 0.67,
        boundaryGeoJson: VALID_PLOT_POLYGON_A,
        areaDiscrepancyAcknowledged: true,
        soilType: 'BLACK_COTTON_REGUR',
        irrigationSource: 'DRIP_IRRIGATION',
      });
      await expect(
        coreService.createPlot(ctx, {
          farmId: farm.farmId,
          parcelId: parcel.parcelId,
          plotName: 'north block a', // case-insensitive check
          declaredAreaHectares: 0.59,
          boundaryGeoJson: VALID_PLOT_POLYGON_B,
          areaDiscrepancyAcknowledged: true,
          soilType: 'BLACK_COTTON_REGUR',
          irrigationSource: 'DRIP_IRRIGATION',
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_PLOT_IN_PARCEL',
        }),
      });

      // D. Duplicate crop cycle submission on same plot -> 409 ERR_DUPLICATE_CROP_CYCLE
      const crop = await cropActivityService.createCropCycle(ctx, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropName: 'Tomato (टोमॅटो)',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        season: 'KHARIF',
        sowingDate: '2026-07-01',
        initialStatus: 'ACTIVE',
      });
      await expect(
        cropActivityService.createCropCycle(ctx, {
          farmId: farm.farmId,
          plotId: plot.plotId,
          cropName: 'tomato (टोमॅटो)',
          cropCategory: 'VEGETABLES_HORTICULTURE',
          season: 'KHARIF',
          sowingDate: '2026-07-01',
          initialStatus: 'ACTIVE',
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_CROP_CYCLE',
        }),
      });

      // E. Rapid duplicate activity submission -> 409 ERR_DUPLICATE_ACTIVITY_SUBMISSION, plus photo SHA-256 deduplication
      const act = await cropActivityService.recordFarmActivity(ctx, {
        plotId: plot.plotId,
        cropCycleId: crop.cropCycleId,
        activityType: 'FERTILIZER_APPLICATION',
        activityDate: '2026-07-15',
        productOrMaterialName: 'NPK 19:19:19',
        quantity: 25,
        unit: 'kg',
        photos: [
          {
            fileName: 'dup_photo_1.png',
            mimeType: 'image/png',
            base64Content: TEST_PHOTO_BASE64_A,
          },
          {
            fileName: 'dup_photo_2_same_bytes.png',
            mimeType: 'image/png',
            base64Content: TEST_PHOTO_BASE64_A,
          },
        ],
      });
      // Identical photo bytes in the same activity are deduplicated to 1 photo record
      expect(act.photos.length).toBe(1);

      await expect(
        cropActivityService.recordFarmActivity(ctx, {
          plotId: plot.plotId,
          cropCycleId: crop.cropCycleId,
          activityType: 'FERTILIZER_APPLICATION',
          activityDate: '2026-07-15',
          productOrMaterialName: 'NPK 19:19:19',
          quantity: 25,
          unit: 'kg',
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_ACTIVITY_SUBMISSION',
        }),
      });

      // F. Rapid duplicate harvest submission -> 409 ERR_DUPLICATE_HARVEST_SUBMISSION
      const harvest = await harvestProduceService.createHarvest(ctx, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropCycleId: crop.cropCycleId,
        cropName: crop.cropName,
        harvestDate: '2026-09-25',
        harvestType: 'MAIN_HARVEST',
        quantity: 110,
        unit: 'QUINTAL',
        harvestNotes: 'First Tomato Harvest',
        photos: [
          {
            fileName: 'harvest_dup_1.png',
            mimeType: 'image/png',
            base64Content: TEST_PHOTO_BASE64_A,
          },
          {
            fileName: 'harvest_dup_2.png',
            mimeType: 'image/png',
            base64Content: TEST_PHOTO_BASE64_A,
          },
        ],
      });
      expect(harvest.photos.length).toBe(1);

      await expect(
        harvestProduceService.createHarvest(ctx, {
          farmId: farm.farmId,
          plotId: plot.plotId,
          cropCycleId: crop.cropCycleId,
          cropName: crop.cropName,
          harvestDate: '2026-09-25',
          harvestType: 'MAIN_HARVEST',
          quantity: 110,
          unit: 'QUINTAL',
          harvestNotes: 'First Tomato Harvest',
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_HARVEST_SUBMISSION',
        }),
      });

      // G. Rapid duplicate produce lot submission -> 409 ERR_DUPLICATE_PRODUCE_LOT_SUBMISSION
      await harvestProduceService.createProduceLot(ctx, {
        harvestId: harvest.harvestId,
        quantity: 35,
        unit: 'QUINTAL',
        separationBasis: 'QUALITY',
        qualityGrade: 'GRADE_A',
        storageType: 'FARM_STORAGE',
        storageLocationName: 'Farm Shed 1',
      });
      await expect(
        harvestProduceService.createProduceLot(ctx, {
          harvestId: harvest.harvestId,
          quantity: 35,
          unit: 'QUINTAL',
          separationBasis: 'QUALITY',
          qualityGrade: 'GRADE_A',
          storageType: 'FARM_STORAGE',
          storageLocationName: 'Farm Shed 1',
        })
      ).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errorCode: 'ERR_DUPLICATE_PRODUCE_LOT_SUBMISSION',
        }),
      });
    });
  });

  // ==========================================================================
  // 6. KRISHISETU ANDROID APPLICATION ICON & MANIFEST VERIFICATION
  // ==========================================================================
  describe('6. KrishiSetu Brand Android PWA Icons, Manifest & Service Worker Cache', () => {
    it('provides valid, high-resolution KrishiSetu brand PNG icons (192x192, 512x512, maskable, Apple touch, favicon) and references them in manifest.webmanifest and sw.js', () => {
      const publicDir = path.resolve(process.cwd(), 'public');
      const expectedIcons = [
        { file: 'pwa-192x192.png', width: 192, height: 192, minBytes: 10000 },
        { file: 'pwa-512x512.png', width: 512, height: 512, minBytes: 30000 },
        {
          file: 'pwa-maskable-192x192.png',
          width: 192,
          height: 192,
          minBytes: 10000,
        },
        {
          file: 'pwa-maskable-512x512.png',
          width: 512,
          height: 512,
          minBytes: 30000,
        },
        {
          file: 'apple-touch-icon.png',
          width: 180,
          height: 180,
          minBytes: 10000,
        },
        { file: 'favicon-32x32.png', width: 32, height: 32, minBytes: 1000 },
      ];

      for (const item of expectedIcons) {
        const fullPath = path.join(publicDir, item.file);
        expect(fs.existsSync(fullPath)).toBe(true);
        const buf = fs.readFileSync(fullPath);
        // PNG signature check
        expect(buf.subarray(0, 8)).toEqual(
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        );
        // IHDR width and height
        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        expect(width).toBe(item.width);
        expect(height).toBe(item.height);
        // Non-trivial multi-layered brand artwork (not the old 1.5 KB flat green circle)
        expect(buf.length).toBeGreaterThan(item.minBytes);
      }

      const manifestRaw = fs.readFileSync(
        path.join(publicDir, 'manifest.webmanifest'),
        'utf8'
      );
      const manifest = JSON.parse(manifestRaw);
      expect(manifest.short_name).toBe('KrishiSetu');
      const iconSrcs = manifest.icons.map((i: { src: string }) => i.src);
      expect(iconSrcs).toContain('/pwa-192x192.png');
      expect(iconSrcs).toContain('/pwa-512x512.png');
      expect(iconSrcs).toContain('/pwa-maskable-192x192.png');
      expect(iconSrcs).toContain('/pwa-maskable-512x512.png');
      expect(iconSrcs).toContain('/apple-touch-icon.png');

      const swRaw = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
      expect(swRaw).toContain("CACHE_NAME = 'krishisetu-farmer-pwa-v2'");
      expect(swRaw).toContain("'/pwa-maskable-192x192.png'");
    });
  });
});
