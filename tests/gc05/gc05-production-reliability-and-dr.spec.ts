import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CoreDomainService } from '../../src/backend/core-domain/services/core-domain.service';
import { CropActivityService } from '../../src/backend/core-domain/services/crop-activity.service';
import { GeoJsonPolygon } from '../../src/backend/core-domain/spatial/geospatial-validation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { FoundationConfigService } from '../../src/backend/foundation/config/foundation-config.service';
import { BackupRecoveryService } from '../../src/backend/foundation/database/backup-recovery.service';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import { IntegrationProviderRegistryService } from '../../src/backend/integrations/registry/integration-provider-registry.service';

const PARCEL_POLY: GeoJsonPolygon = {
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

const PLOT_POLY_A: GeoJsonPolygon = {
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

const PLOT_POLY_B: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.901, 20.1001],
      [73.9018, 20.1001],
      [73.9018, 20.1009],
      [73.901, 20.1009],
      [73.901, 20.1001],
    ],
  ],
};

const PLOT_POLY_OVERLAPPING_A: GeoJsonPolygon = {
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

/**
 * GC-05 — KrishiSetu Production Reliability & Disaster Recovery Verification Suite
 * Executes against live Cloud SQL PostgreSQL 18.6 + PostGIS 3.6.4 (`asia-south1`).
 */
describe('GC-05: KrishiSetu Production Reliability & Disaster Recovery (Live Cloud SQL)', () => {
  let app: INestApplication;
  let db: DatabaseFoundationService;
  let backupService: BackupRecoveryService;
  let coreService: CoreDomainService;
  let cropActivityService: CropActivityService;
  let objectStorage: any;

  const externalMirrorDir = resolve(
    '/tmp',
    `krishisetu-gc05-ext-vault-${Date.now()}`
  );
  const primaryStorageDir = resolve(
    '/tmp',
    `krishisetu-gc05-primary-storage-${Date.now()}`
  );

  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const samplePngBuffer = Buffer.from(samplePngBase64, 'base64');
  const samplePngSha256 = createHash('sha256')
    .update(samplePngBuffer)
    .digest('hex');

  const secondPngBuffer = Buffer.concat([
    samplePngBuffer,
    Buffer.from('KRISHISETU-GC05-DR-PHOTO-2', 'utf8'),
  ]);
  const secondPngBase64 = secondPngBuffer.toString('base64');
  const secondPngSha256 = createHash('sha256')
    .update(secondPngBuffer)
    .digest('hex');

  async function loginFarmerViaService(
    phoneE164: string,
    farmerName = 'GC05 Pilot Farmer',
    targetCoreService: CoreDomainService = coreService
  ): Promise<{
    sessionToken: string;
    tenantId: string;
    userId: string;
    phoneE164: string;
    locale: 'en';
    latencyMs: number;
  }> {
    const startMs = performance.now();
    const otpReq = await targetCoreService.requestLoginOtp({
      phoneE164,
      preferredLocale: 'en',
    });
    expect(otpReq.demoOtpCode).toMatch(/^\d{6}$/);

    const verified = await targetCoreService.verifyLoginOtp({
      challengeId: otpReq.challengeId,
      phoneE164,
      otpCode: otpReq.demoOtpCode!,
      farmerName,
      villageOrFarmGroupName: `${farmerName} Workspace`,
    });
    const latencyMs = Math.round((performance.now() - startMs) * 100) / 100;
    return {
      sessionToken: verified.sessionToken,
      tenantId: verified.tenantId,
      userId: verified.userId,
      phoneE164,
      locale: 'en',
      latencyMs,
    };
  }

  beforeAll(async () => {
    expect(Boolean(process.env.SQL_HOST)).toBe(true);
    mkdirSync(externalMirrorDir, { recursive: true });
    mkdirSync(primaryStorageDir, { recursive: true });
    process.env.KRISHISETU_EXTERNAL_BACKUP_MIRROR_DIR = externalMirrorDir;

    app = await createFoundationApp({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'postgres_native',
      SQL_HOST: process.env.SQL_HOST,
      SQL_DB_NAME: process.env.SQL_DB_NAME,
      SQL_ADMIN_USER: process.env.SQL_ADMIN_USER,
      SQL_ADMIN_PASSWORD: process.env.SQL_ADMIN_PASSWORD,
      SQL_USER: process.env.SQL_USER,
      SQL_PASSWORD: process.env.SQL_PASSWORD,
      OTP_DELIVERY_MODE: 'MOCK',
      PHOTO_DB_BYTEA_FALLBACK_ENABLED: 'true',
      LOCAL_STORAGE_PERSIST_DIR: primaryStorageDir,
      BACKUP_SCHEDULE_ENABLED: 'true',
      BACKUP_SCHEDULE_INTERVAL_MINUTES: '360',
    });

    db = app.get(DatabaseFoundationService);
    backupService = app.get(BackupRecoveryService);
    coreService = app.get(CoreDomainService);
    cropActivityService = app.get(CropActivityService);
    backupService.startScheduledBackupTimer(360);
    const registry = app.get(IntegrationProviderRegistryService);
    objectStorage = registry.getPort('FILE_OBJECT_STORAGE');
  }, 60_000);

  afterAll(async () => {
    if (backupService) {
      backupService.stopScheduledBackupTimer();
    }
    if (app) {
      await app.close();
    }
  });

  it('1. Database backup and recovery: scheduled export, encrypted off-instance archive, and isolated schema restoration with FK, row count, tenant, PostGIS, and checksum verification', async () => {
    const telemetry = backupService.getBackupTelemetryStatus();
    expect(telemetry.scheduledBackupActive).toBe(true);
    expect(telemetry.scheduledBackupIntervalMinutes).toBe(360);

    const backupMeta = await backupService.createEncryptedBackup({
      backupLabel: 'GC05_SCHEDULED_EXPORT',
      retentionDays: 30,
    });
    expect(backupMeta.backupCode).toMatch(/^KRS-BKP-/);
    expect(backupMeta.encryptionAlgorithm).toBe('AES-256-GCM');
    expect(backupMeta.totalRelationalRows).toBeGreaterThan(0);
    expect(backupMeta.schemaMigrationVersions.length).toBe(10);
    expect(backupMeta.postgisAvailable).toBe(true);
    expect(existsSync(backupMeta.backupArchivePath)).toBe(true);
    expect(backupMeta.externalMirrorArchivePath).toBeTruthy();
    expect(existsSync(backupMeta.externalMirrorArchivePath!)).toBe(true);

    const restoreVerify =
      await backupService.verifyRestorationIntoIsolatedSchema(
        backupMeta.backupArchivePath,
        'krishisetu_gc05_restore_verify'
      );
    expect(restoreVerify.decryptedChecksumVerified).toBe(true);
    expect(restoreVerify.allTablesMatched).toBe(true);
    expect(restoreVerify.restoredTablesCount).toBe(19);
    expect(restoreVerify.restoredTotalRows).toBe(
      backupMeta.totalRelationalRows
    );
    expect(restoreVerify.foreignKeysVerified).toBe(true);
    expect(restoreVerify.tenantAssociationsVerified).toBe(true);
    expect(restoreVerify.postgisGeometryVerified).toBe(true);
    expect(restoreVerify.photoReferencesVerified).toBe(true);
    expect(restoreVerify.dataLossRowCount).toBe(0);
    expect(restoreVerify.recoveryDurationMs).toBeGreaterThan(0);
  }, 60_000);

  it('2. Photograph & object storage recovery: survives Cloud Run container replacement, backs up media independently, and detects checksum mismatch & missing binaries', async () => {
    const uniquePhone = `+9198501${String(Math.floor(10000 + Math.random() * 89999))}`;
    const auth = await loginFarmerViaService(
      uniquePhone,
      'GC05 Photo Durability Farmer'
    );

    const farm = await coreService.createFarm(auth, {
      farmName: 'Nashik Photo Durability Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
    });

    const parcel = await coreService.createLandParcel(auth, {
      farmId: farm.farmId,
      parcelName: 'Gat 401 Durability Parcel',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      surveyOrGatNumber: `401/A-${Date.now()}`,
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'GC05 Photo Durability Farmer',
      relationshipType: 'OWNER',
    });

    const plot = await coreService.createPlot(auth, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Durability Block A',
      declaredAreaHectares: 0.67,
      boundaryGeoJson: PLOT_POLY_A,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
    });

    const cycle = await cropActivityService.createCropCycle(auth, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Thompson Seedless Grapes',
      cropCategory: 'FRUITS_ORCHARD',
      varietyOrSeedName: 'Clone 2A',
      season: 'RABI',
      sowingDate: '2026-01-15',
      initialStatus: 'ACTIVE',
    });

    const activity = await cropActivityService.recordFarmActivity(auth, {
      clientActivityId: `gc05-photo-act-${Date.now()}`,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      activityType: 'IRRIGATION',
      activityDate: '2026-02-10',
      irrigationMethod: 'DRIP',
      durationHours: 2,
      descriptionNotes: 'Drip irrigation with photo durability verification',
      photos: [
        {
          fileName: 'drip-valve-pressure.png',
          mimeType: 'image/png',
          base64Content: samplePngBase64,
          caption: 'Drip pressure valve check',
        },
      ],
    });

    const photo = activity.photos[0];
    expect(photo.sha256Checksum).toBe(samplePngSha256);

    // Verify independent media backup & restoration into separate directory
    const mediaBackup = await backupService.createIndependentMediaBackup({
      backupLabel: 'GC05_MEDIA_BACKUP',
      retentionDays: 30,
    });
    expect(mediaBackup.mediaBackupCode).toMatch(/^KRS-MEDIA-/);
    expect(mediaBackup.totalMediaObjects).toBeGreaterThanOrEqual(1);
    expect(existsSync(mediaBackup.mediaArchivePath)).toBe(true);
    expect(mediaBackup.externalMirrorArchivePath).toBeTruthy();
    expect(existsSync(mediaBackup.externalMirrorArchivePath!)).toBe(true);

    const restoredMediaDir = resolve(
      '/tmp',
      `krishisetu-gc05-media-restore-${Date.now()}`
    );
    const mediaRestore = backupService.restoreIndependentMediaBackup(
      mediaBackup.mediaArchivePath,
      restoredMediaDir
    );
    expect(mediaRestore.allChecksumsVerified).toBe(true);
    expect(mediaRestore.restoredObjectCount).toBe(
      mediaBackup.totalMediaObjects
    );

    // Lookup the scoped_object_key in farm_activity_photos
    const photoRowRes = await db.queryAsMigrator<{
      scoped_object_key: string;
    }>(
      `SELECT scoped_object_key FROM public.farm_activity_photos WHERE id = $1`,
      [photo.photoId]
    );
    const scopedObjectKey = photoRowRes.rows[0].scoped_object_key;
    const keyHash = createHash('sha256')
      .update(scopedObjectKey, 'utf8')
      .digest('hex');

    // Simulate Cloud Run container replacement: delete local disk .bin/.meta.json and mirror .bin/.meta.json and clear in-memory objectStorage cache
    const primaryBinPath = resolve(primaryStorageDir, `${keyHash}.bin`);
    const primaryMetaPath = resolve(primaryStorageDir, `${keyHash}.meta.json`);
    const workspaceMirrorObjectsDir = resolve(
      process.cwd(),
      '.krishisetu-storage',
      'objects'
    );
    const mirrorDir = db.getDurableWorkspaceMirrorDir();
    if (mirrorDir) {
      rmSync(resolve(mirrorDir, 'objects', `${keyHash}.bin`), { force: true });
      rmSync(resolve(mirrorDir, 'objects', `${keyHash}.meta.json`), {
        force: true,
      });
    }
    rmSync(resolve(workspaceMirrorObjectsDir, `${keyHash}.bin`), {
      force: true,
    });
    rmSync(resolve(workspaceMirrorObjectsDir, `${keyHash}.meta.json`), {
      force: true,
    });
    rmSync(primaryBinPath, { force: true });
    rmSync(primaryMetaPath, { force: true });
    if (typeof objectStorage?.objectsByKey?.delete === 'function') {
      objectStorage.objectsByKey.delete(scopedObjectKey);
    }

    // Request photo via HTTP endpoint: must automatically recover from Cloud SQL public.storage_object_blobs!
    const recoveredPhotoRes = await request(app.getHttpServer())
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo.photoId}/content`)
      .set({
        Authorization: `Bearer ${auth.sessionToken}`,
        'x-tenant-id': auth.tenantId,
        'x-user-id': auth.userId,
      })
      .expect(200);

    const recoveredSha256 = createHash('sha256')
      .update(recoveredPhotoRes.body)
      .digest('hex');
    expect(recoveredSha256).toBe(samplePngSha256);

    // Now test explicit missing-object detection (404 ERR_STORAGE_OBJECT_BINARY_MISSING) when binary is missing from both local storage and DB blob
    const savedBlobRes = await db.queryAsMigrator<{
      binary_b64: string;
    }>(
      `SELECT encode(binary_content, 'base64') AS binary_b64 FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
      [scopedObjectKey]
    );
    const savedBinaryB64 = savedBlobRes.rows[0].binary_b64;

    try {
      await db.queryAsMigrator(
        `UPDATE public.storage_object_blobs SET binary_content = NULL WHERE scoped_object_key = $1`,
        [scopedObjectKey]
      );
      rmSync(primaryBinPath, { force: true });
      rmSync(primaryMetaPath, { force: true });
      rmSync(resolve(workspaceMirrorObjectsDir, `${keyHash}.bin`), {
        force: true,
      });
      rmSync(resolve(workspaceMirrorObjectsDir, `${keyHash}.meta.json`), {
        force: true,
      });
      if (mirrorDir) {
        rmSync(resolve(mirrorDir, 'objects', `${keyHash}.bin`), {
          force: true,
        });
        rmSync(resolve(mirrorDir, 'objects', `${keyHash}.meta.json`), {
          force: true,
        });
      }
      if (typeof objectStorage?.objectsByKey?.delete === 'function') {
        objectStorage.objectsByKey.delete(scopedObjectKey);
      }

      const missingRes = await request(app.getHttpServer())
        .get(`/api/v1/activities/${activity.activityId}/photos/${photo.photoId}/content`)
        .set({
          Authorization: `Bearer ${auth.sessionToken}`,
          'x-tenant-id': auth.tenantId,
          'x-user-id': auth.userId,
        })
        .expect(404);
      expect(missingRes.body.errorCode).toBe(
        'ERR_STORAGE_OBJECT_BINARY_MISSING'
      );

      // Test SHA-256 checksum mismatch detection (422 ERR_STORAGE_CHECKSUM_MISMATCH) when object binary is corrupted and DB blob cannot heal it
      if (typeof objectStorage?.objectsByKey?.set === 'function') {
        const corruptedBytes = new Uint8Array(
          Buffer.from('CORRUPTED_BYTES', 'utf8')
        );
        objectStorage.objectsByKey.set(scopedObjectKey, {
          metadata: {
            scopedObjectKey,
            sha256Checksum: samplePngSha256,
            sizeBytes: corruptedBytes.byteLength,
            mimeType: 'image/png',
          },
          content: corruptedBytes,
        });

        const mismatchRes = await request(app.getHttpServer())
          .get(`/api/v1/activities/${activity.activityId}/photos/${photo.photoId}/content`)
          .set({
            Authorization: `Bearer ${auth.sessionToken}`,
            'x-tenant-id': auth.tenantId,
            'x-user-id': auth.userId,
          })
          .expect(422);
        expect(mismatchRes.body.errorCode).toBe(
          'ERR_STORAGE_CHECKSUM_MISMATCH'
        );
        objectStorage.objectsByKey.delete(scopedObjectKey);
      }
    } finally {
      // Restore valid binary to DB blob so subsequent integrity probes are 100% HEALTHY
      await db.queryAsMigrator(
        `UPDATE public.storage_object_blobs SET binary_content = decode($1, 'base64') WHERE scoped_object_key = $2`,
        [savedBinaryB64, scopedObjectKey]
      );
    }
    const healedRes = await request(app.getHttpServer())
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo.photoId}/content`)
      .set({
        Authorization: `Bearer ${auth.sessionToken}`,
        'x-tenant-id': auth.tenantId,
        'x-user-id': auth.userId,
      })
      .expect(200);
    expect(
      createHash('sha256').update(healedRes.body).digest('hex')
    ).toBe(samplePngSha256);
  }, 60_000);

  it('3. Data integrity monitoring: verifies all 9 operational checks and enforces zero public exposure of sensitive infrastructure details', async () => {
    // Trigger one deliberate failed database transaction to verify telemetry tracking
    await expect(
      db.withTenantTransaction(null, async (tx) => {
        await tx.query('SELECT * FROM public.non_existent_table_gc05');
      })
    ).rejects.toThrow();

    const persistenceRes = await request(app.getHttpServer())
      .get('/api/v1/health/persistence')
      .expect(200);

    const body = persistenceRes.body;
    expect(body.status).toBe('HEALTHY');
    expect(body.operationalIntegrityChecks).toBeDefined();
    expect(body.operationalIntegrityChecks.databaseConnectivity).toBe('UP');
    expect(body.operationalIntegrityChecks.migrationVersion).toBe('0010');
    expect(
      body.operationalIntegrityChecks.databaseStorageUtilizationPct
    ).toBeGreaterThanOrEqual(0);
    expect(
      body.operationalIntegrityChecks.failedDatabaseTransactionsCount
    ).toBeGreaterThanOrEqual(1);
    expect(
      body.operationalIntegrityChecks.totalPhotoUploadsAttempted
    ).toBeGreaterThanOrEqual(1);
    expect(body.operationalIntegrityChecks.missingPhotoBinariesCount).toBe(0);
    expect(body.operationalIntegrityChecks.photoStorageIntegrityStatus).toBe(
      'HEALTHY'
    );
    expect(body.operationalIntegrityChecks.databaseBackupStatus).toBe(
      'SUCCESS'
    );
    expect(
      body.operationalIntegrityChecks.lastSuccessfulBackupAtIso
    ).toBeTruthy();
    expect(body.operationalIntegrityChecks.storageCapacityWarningStatus).toBe(
      'HEALTHY'
    );

    const integrityRes = await request(app.getHttpServer())
      .get('/api/v1/health/integrity')
      .expect(200);
    expect(integrityRes.body.operationalIntegrityChecks.migrationVersion).toBe(
      '0010'
    );

    // Security redaction assertion: public health payloads must NOT expose SQL_HOST, DB credentials, or filesystem vault paths
    const serialized = JSON.stringify(body) + JSON.stringify(integrityRes.body);
    if (process.env.SQL_HOST) {
      expect(serialized).not.toContain(process.env.SQL_HOST);
    }
    if (process.env.SQL_ADMIN_PASSWORD) {
      expect(serialized).not.toContain(process.env.SQL_ADMIN_PASSWORD);
    }
    if (process.env.SQL_PASSWORD) {
      expect(serialized).not.toContain(process.env.SQL_PASSWORD);
    }
    expect(serialized).not.toContain('backupArchivePath');
    expect(serialized).not.toContain('.krishisetu-backups');
  }, 45_000);

  it('4. Cloud Run reliability: connection pool cold-start recovery, multi-instance shared database consistency, and fail-closed production guard', async () => {
    // 4a. Simulate temporary database unavailability (2 transient connection drops) and verify automatic exponential backoff recovery
    db.simulateTemporaryDatabaseUnavailability(2);
    const probeRes = await db.queryAsAppUser<{ ok: number }>('SELECT 1 AS ok');
    expect(probeRes.rows[0].ok).toBe(1);
    const metrics = db.getOperationalMetrics();
    expect(metrics.connectionRetryCount).toBeGreaterThanOrEqual(2);
    expect(metrics.lastConnectionRecoveryAtIso).toBeTruthy();

    // 4b. Boot a second independent NestJS application instance (`Instance B`) with an isolated local storage directory connecting to the same Cloud SQL database
    const instanceBStorageDir = resolve(
      '/tmp',
      `krishisetu-gc05-instance-b-storage-${Date.now()}`
    );
    mkdirSync(instanceBStorageDir, { recursive: true });

    const instanceB = await createFoundationApp({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'postgres_native',
      SQL_HOST: process.env.SQL_HOST,
      SQL_DB_NAME: process.env.SQL_DB_NAME,
      SQL_ADMIN_USER: process.env.SQL_ADMIN_USER,
      SQL_ADMIN_PASSWORD: process.env.SQL_ADMIN_PASSWORD,
      SQL_USER: process.env.SQL_USER,
      SQL_PASSWORD: process.env.SQL_PASSWORD,
      OTP_DELIVERY_MODE: 'MOCK',
      PHOTO_DB_BYTEA_FALLBACK_ENABLED: 'true',
      LOCAL_STORAGE_PERSIST_DIR: instanceBStorageDir,
      BACKUP_SCHEDULE_ENABLED: 'false',
    });

    try {
      const multiPhone = `+9198502${String(Math.floor(10000 + Math.random() * 89999))}`;
      const authA = await loginFarmerViaService(
        multiPhone,
        'Multi Instance Farmer'
      );

      const farmA = await coreService.createFarm(authA, {
        farmName: 'Multi Instance Shared Farm',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Lasalgaon',
        declaredAreaHectares: 4.5,
        boundaryGeoJson: PARCEL_POLY,
        areaDiscrepancyAcknowledged: true,
      });

      const parcelA = await coreService.createLandParcel(authA, {
        farmId: farmA.farmId,
        parcelName: 'Gat 502 Shared Parcel',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Lasalgaon',
        surveyOrGatNumber: `502/B-${Date.now()}`,
        declaredAreaHectares: 4.5,
        boundaryGeoJson: PARCEL_POLY,
        areaDiscrepancyAcknowledged: true,
        initialStatus: 'PROVISIONAL',
        landownerDisplayName: 'Multi Instance Farmer',
        relationshipType: 'OWNER',
      });

      const plotA = await coreService.createPlot(authA, {
        farmId: farmA.farmId,
        parcelId: parcelA.parcelId,
        plotName: 'Shared Instance Plot 1',
        declaredAreaHectares: 0.67,
        boundaryGeoJson: PLOT_POLY_A,
        areaDiscrepancyAcknowledged: true,
        soilType: 'BLACK_COTTON_REGUR',
        irrigationSource: 'DRIP_IRRIGATION',
      });

      const cycleA = await cropActivityService.createCropCycle(authA, {
        farmId: farmA.farmId,
        plotId: plotA.plotId,
        cropName: 'Nashik Red Onion',
        cropCategory: 'VEGETABLES_HORTICULTURE',
        varietyOrSeedName: 'N-53',
        season: 'RABI',
        sowingDate: '2026-01-20',
        initialStatus: 'ACTIVE',
      });

      const actA = await cropActivityService.recordFarmActivity(authA, {
        clientActivityId: `gc05-multi-inst-${Date.now()}`,
        plotId: plotA.plotId,
        cropCycleId: cycleA.cropCycleId,
        activityType: 'WEED_CONTROL',
        activityDate: '2026-02-12',
        descriptionNotes: 'Uploaded on Instance A, read on Instance B',
        photos: [
          {
            fileName: 'instance-a-upload.png',
            mimeType: 'image/png',
            base64Content: samplePngBase64,
            caption: 'Multi-instance photo durability test',
          },
        ],
      });

      // Read farm and download the photo binary on Instance B (which has a separate local storage directory!)
      const coreServiceB = instanceB.get(CoreDomainService);
      const farmsOnB = await coreServiceB.listFarms(authA);
      expect(farmsOnB.items.some((f) => f.farmId === farmA.farmId)).toBe(true);

      const photoOnBRes = await request(instanceB.getHttpServer())
        .get(
          `/api/v1/activities/${actA.activityId}/photos/${actA.photos[0].photoId}/content`
        )
        .set({
          Authorization: `Bearer ${authA.sessionToken}`,
          'x-tenant-id': authA.tenantId,
          'x-user-id': authA.userId,
        })
        .expect(200);

      expect(
        createHash('sha256').update(photoOnBRes.body).digest('hex')
      ).toBe(samplePngSha256);
    } finally {
      await instanceB.close();
    }

    // 4c. Verify SAFE-01 production fail-closed guard prohibits PGLite/in-memory fallback
    expect(
      () =>
        new FoundationConfigService({
          NODE_ENV: 'production',
          ADAPTER_MODE: 'cloud_live',
          DB_ENGINE_MODE: 'pglite_wasm',
        })
    ).toThrow(/SAFE-01 Violation/);
  }, 60_000);

  it('5. Farmer-facing operational reliability: concurrent logins, multi-worker activities, simultaneous plot updates, duplicate submission idempotency, photo upload retry, and session expiration recovery', async () => {
    // 5a. Concurrent farmer logins
    const baseRand = Math.floor(10000 + Math.random() * 80000);
    const concurrentPhones = [
      `+9198503${baseRand}`,
      `+9198504${baseRand}`,
      `+9198505${baseRand}`,
    ];
    const logins = await Promise.all(
      concurrentPhones.map((phone, idx) =>
        loginFarmerViaService(phone, `Concurrent Farmer ${idx + 1}`)
      )
    );
    expect(logins).toHaveLength(3);
    expect(new Set(logins.map((l) => l.tenantId)).size).toBe(3);

    const ownerAuth = logins[0];

    const farm = await coreService.createFarm(ownerAuth, {
      farmName: 'Operational Reliability Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Dindori',
      villageName: 'Dindori',
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
    });

    const parcel = await coreService.createLandParcel(ownerAuth, {
      farmId: farm.farmId,
      parcelName: 'Gat 601 Reliability Parcel',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Dindori',
      villageName: 'Dindori',
      surveyOrGatNumber: `601/C-${Date.now()}`,
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Concurrent Farmer 1',
      relationshipType: 'OWNER',
    });

    const plot1 = await coreService.createPlot(ownerAuth, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Reliability Plot East',
      declaredAreaHectares: 0.67,
      boundaryGeoJson: PLOT_POLY_A,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
    });

    const plot2 = await coreService.createPlot(ownerAuth, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Reliability Plot West',
      declaredAreaHectares: 0.67,
      boundaryGeoJson: PLOT_POLY_B,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
    });

    const cycle = await cropActivityService.createCropCycle(ownerAuth, {
      farmId: farm.farmId,
      plotId: plot1.plotId,
      cropName: 'Abhinav Tomato',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      varietyOrSeedName: 'Abhinav Hybrid',
      season: 'KHARIF',
      sowingDate: '2026-06-15',
      initialStatus: 'ACTIVE',
    });

    // 5b. Multiple workers recording activities concurrently on the same farm
    const workerAuth = logins[1];
    await coreService.addFarmStaffMember(ownerAuth, farm.farmId, {
      phoneE164: workerAuth.phoneE164,
      displayName: 'Ramesh Field Worker',
      assignmentRole: 'WORKER',
    });

    const workerInOwnerTenant = {
      ...workerAuth,
      tenantId: ownerAuth.tenantId,
    };

    const [ownerAct, workerAct] = await Promise.all([
      cropActivityService.recordFarmActivity(ownerAuth, {
        clientActivityId: `gc05-owner-act-${Date.now()}`,
        plotId: plot1.plotId,
        cropCycleId: cycle.cropCycleId,
        activityType: 'IRRIGATION',
        activityDate: '2026-06-20',
        irrigationMethod: 'DRIP',
        durationHours: 1.5,
        descriptionNotes: 'Owner morning drip irrigation',
      }),
      cropActivityService.recordFarmActivity(workerInOwnerTenant, {
        clientActivityId: `gc05-worker-act-${Date.now()}`,
        plotId: plot1.plotId,
        cropCycleId: cycle.cropCycleId,
        activityType: 'WEED_CONTROL',
        activityDate: '2026-06-20',
        descriptionNotes: 'Field worker inter-row weeding',
      }),
    ]);
    expect(ownerAct.activityId).toBeTruthy();
    expect(workerAct.activityId).toBeTruthy();

    // 5c. Simultaneous plot update attempting to overlap Plot 2 onto Plot 1 -> serialized & rejected with ERR_PLOT_BOUNDARY_OVERLAPS_EXISTING_PLOT
    await expect(
      coreService.updatePlot(ownerAuth, plot2.plotId, {
        boundaryGeoJson: PLOT_POLY_OVERLAPPING_A,
        declaredAreaHectares: 0.67,
        areaDiscrepancyAcknowledged: true,
      })
    ).rejects.toThrow();

    // 5d. Repeated / mobile network retry submissions with identical clientActivityId -> idempotent deduplication without duplicate records
    const sharedClientActId = `gc05-retry-idemp-${Date.now()}`;
    const [retry1, retry2] = await Promise.all([
      cropActivityService.recordFarmActivity(ownerAuth, {
        clientActivityId: sharedClientActId,
        plotId: plot1.plotId,
        cropCycleId: cycle.cropCycleId,
        activityType: 'CROP_INSPECTION',
        activityDate: '2026-06-21',
        descriptionNotes: 'Mobile retry test submission',
      }),
      cropActivityService.recordFarmActivity(ownerAuth, {
        clientActivityId: sharedClientActId,
        plotId: plot1.plotId,
        cropCycleId: cycle.cropCycleId,
        activityType: 'CROP_INSPECTION',
        activityDate: '2026-06-21',
        descriptionNotes: 'Mobile retry test submission',
      }),
    ]);
    expect(retry1.activityId).toBe(retry2.activityId);

    // 5e. Interrupted photo upload recovery: attach photo on retry via uploadPhotoToExistingActivity
    const retriedPhoto =
      await cropActivityService.uploadPhotoToExistingActivity(
        ownerAuth,
        retry1.activityId,
        {
          fileName: 'retried-upload.png',
          mimeType: 'image/png',
          base64Content: samplePngBase64,
          caption: 'Photo attached after mobile network retry',
        }
      );
    expect(retriedPhoto.sha256Checksum).toBe(samplePngSha256);

    // 5f. Session expiration and re-login recovery
    const expiringSession = logins[2];
    await db.queryAsMigrator(
      `UPDATE public.auth_sessions SET expires_at = NOW() - INTERVAL '10 minutes' WHERE active_user_id = $1`,
      [expiringSession.userId]
    );

    const expiredCheck = await request(app.getHttpServer())
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${expiringSession.sessionToken}`)
      .expect(401);
    expect(expiredCheck.body.errorCode).toBe('ERR_AUTH_SESSION_EXPIRED');

    // Recover by re-authenticating with OTP
    const recoveredAuth = await loginFarmerViaService(
      concurrentPhones[2],
      'Recovered Farmer'
    );
    const farmsAfterRecovery = await request(app.getHttpServer())
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${recoveredAuth.sessionToken}`)
      .expect(200);
    expect(Array.isArray(farmsAfterRecovery.body.items)).toBe(true);
  }, 60_000);

  it('6. Performance and capacity: measures actual live Cloud SQL response latencies and 10-user concurrent workload', async () => {
    const perfPhone = `+9198506${String(Math.floor(10000 + Math.random() * 89999))}`;
    const loginResult = await loginFarmerViaService(
      perfPhone,
      'Perf Benchmark Farmer'
    );

    const farm = await coreService.createFarm(loginResult, {
      farmName: 'Benchmark Performance Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Ozar',
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
    });

    const parcel = await coreService.createLandParcel(loginResult, {
      farmId: farm.farmId,
      parcelName: 'Gat 701 Perf Parcel',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Ozar',
      surveyOrGatNumber: `701/A-${Date.now()}`,
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Perf Benchmark Farmer',
      relationshipType: 'OWNER',
    });

    const plot = await coreService.createPlot(loginResult, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Perf Plot A',
      declaredAreaHectares: 0.67,
      boundaryGeoJson: PLOT_POLY_A,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
    });

    const cycle = await cropActivityService.createCropCycle(loginResult, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Sharad Seedless Grapes',
      cropCategory: 'FRUITS_ORCHARD',
      varietyOrSeedName: 'Sharad',
      season: 'RABI',
      sowingDate: '2026-01-10',
      initialStatus: 'ACTIVE',
    });

    // Measure Farm Dashboard loading (session + farms + plots + crop cycles)
    const dashStart = performance.now();
    await Promise.all([
      coreService.getAuthenticatedSession(`Bearer ${loginResult.sessionToken}`),
      coreService.listFarms(loginResult),
      coreService.listPlots(loginResult, { farmId: farm.farmId }),
      cropActivityService.listCropCycles(loginResult, { farmId: farm.farmId }),
    ]);
    const dashboardLoadMs =
      Math.round((performance.now() - dashStart) * 100) / 100;

    // Measure Activity Photo Upload
    const uploadStart = performance.now();
    const actUpload = await cropActivityService.recordFarmActivity(
      loginResult,
      {
        clientActivityId: `gc05-perf-act-${Date.now()}`,
        plotId: plot.plotId,
        cropCycleId: cycle.cropCycleId,
        activityType: 'IRRIGATION',
        activityDate: '2026-02-15',
        irrigationMethod: 'DRIP',
        durationHours: 2,
        descriptionNotes: 'Performance benchmark photo upload',
        photos: [
          {
            fileName: 'perf-photo.png',
            mimeType: 'image/png',
            base64Content: samplePngBase64,
            caption: 'Benchmark photo',
          },
        ],
      }
    );
    const photoUploadMs =
      Math.round((performance.now() - uploadStart) * 100) / 100;

    // Measure Plot Listing & Activity History
    const listStart = performance.now();
    await coreService.listPlots(loginResult, { farmId: farm.farmId });
    await cropActivityService.listFarmActivities(loginResult, {
      farmId: farm.farmId,
    });
    const plotAndActivityListingMs =
      Math.round((performance.now() - listStart) * 100) / 100;

    // Measure Photo Retrieval
    const retrieveStart = performance.now();
    await request(app.getHttpServer())
      .get(
        `/api/v1/activities/${actUpload.activityId}/photos/${actUpload.photos[0].photoId}/content`
      )
      .set({
        Authorization: `Bearer ${loginResult.sessionToken}`,
        'x-tenant-id': loginResult.tenantId,
        'x-user-id': loginResult.userId,
      })
      .expect(200);
    const photoRetrievalMs =
      Math.round((performance.now() - retrieveStart) * 100) / 100;

    // Measure PostGIS Spatial Query Performance
    const sqlStart = performance.now();
    await db.queryAsAppUser(
      `SELECT ST_Area(ST_GeogFromText('SRID=4326;POLYGON((73.9001 20.1001, 73.9009 20.1001, 73.9009 20.1009, 73.9001 20.1009, 73.9001 20.1001))')) AS area_sqm`
    );
    const spatialQueryMs =
      Math.round((performance.now() - sqlStart) * 100) / 100;

    // Measure 10-user concurrent workload
    const concurrentStart = performance.now();
    const concurrentLists = await Promise.all(
      Array.from({ length: 10 }, () =>
        cropActivityService.listFarmActivities(loginResult, {
          farmId: farm.farmId,
        })
      )
    );
    const concurrent10RequestsMs =
      Math.round((performance.now() - concurrentStart) * 100) / 100;
    expect(concurrentLists).toHaveLength(10);

    const metricsSummary = {
      otpLoginFlowMs: loginResult.latencyMs,
      farmDashboardParallelLoadMs: dashboardLoadMs,
      plotAndActivityListingMs,
      activityPhotoUploadMs: photoUploadMs,
      activityPhotoRetrievalMs: photoRetrievalMs,
      postgisSpatialQueryMs: spatialQueryMs,
      concurrent10UserRequestsTotalMs: concurrent10RequestsMs,
    };
    console.log(
      '[GC-05-LIVE-PERFORMANCE-MEASUREMENTS]',
      JSON.stringify(metricsSummary)
    );

    expect(metricsSummary.otpLoginFlowMs).toBeLessThan(10000);
    expect(metricsSummary.farmDashboardParallelLoadMs).toBeLessThan(10000);
    expect(metricsSummary.activityPhotoUploadMs).toBeLessThan(10000);
    expect(metricsSummary.activityPhotoRetrievalMs).toBeLessThan(10000);
  }, 60_000);

  it('7. End-to-End Disaster Recovery Exercise: creates representative farmer data & photos, generates independent backups, restores into a separate PostgreSQL instance & media location, reconciles records & checksums, and opens restored farmer records through the application', async () => {
    // Step 1: Create representative farmer data (farm, parcel, plot, crop cycle)
    const drPhone = `+9198507${String(Math.floor(10000 + Math.random() * 89999))}`;
    const drAuth = await loginFarmerViaService(
      drPhone,
      'Dattatray Shinde DR Exercise Farmer'
    );

    const farm = await coreService.createFarm(drAuth, {
      farmName: 'शिवनेरी द्राक्ष बाग DR 2026',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
    });

    const parcel = await coreService.createLandParcel(drAuth, {
      farmId: farm.farmId,
      parcelName: 'Gat 888 DR Exercise Parcel',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon Baswant',
      surveyOrGatNumber: `888/DR-${Date.now()}`,
      declaredAreaHectares: 4.5,
      boundaryGeoJson: PARCEL_POLY,
      areaDiscrepancyAcknowledged: true,
      initialStatus: 'PROVISIONAL',
      landownerDisplayName: 'Dattatray Shinde DR Exercise Farmer',
      relationshipType: 'OWNER',
    });

    const plot = await coreService.createPlot(drAuth, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'DR Export Plot Alpha',
      declaredAreaHectares: 0.67,
      boundaryGeoJson: PLOT_POLY_A,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON_REGUR',
      irrigationSource: 'DRIP_IRRIGATION',
    });

    const cycle = await cropActivityService.createCropCycle(drAuth, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Crimson Seedless Export Grapes',
      cropCategory: 'FRUITS_ORCHARD',
      varietyOrSeedName: 'Crimson Seedless',
      season: 'RABI',
      sowingDate: '2026-01-05',
      initialStatus: 'ACTIVE',
    });

    // Step 2: Create activities and upload photographs with known SHA-256 checksums
    const act1 = await cropActivityService.recordFarmActivity(drAuth, {
      clientActivityId: `gc05-dr-act1-${Date.now()}`,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      activityType: 'PRUNING',
      activityDate: '2026-01-25',
      descriptionNotes: 'Forward pruning completed with canopy photo',
      photos: [
        {
          fileName: 'dr-canopy-pruning.png',
          mimeType: 'image/png',
          base64Content: samplePngBase64,
          caption: 'Canopy forward pruning',
        },
      ],
    });

    const act2 = await cropActivityService.recordFarmActivity(drAuth, {
      clientActivityId: `gc05-dr-act2-${Date.now()}`,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      activityType: 'FERTILIZER_APPLICATION',
      activityDate: '2026-02-05',
      productOrMaterialName: '19:19:19 Water Soluble NPK',
      applicationMethod: 'FERTIGATION',
      quantity: 25,
      unit: 'kg',
      descriptionNotes: 'Fertigation batch application with tank photo',
      photos: [
        {
          fileName: 'dr-fertigation-tank.png',
          mimeType: 'image/png',
          base64Content: secondPngBase64,
          caption: 'Fertigation venturi tank',
        },
      ],
    });

    // Step 3: Generate independent encrypted database backup AND independent media backup
    const drDbBackup = await backupService.createEncryptedBackup({
      backupLabel: 'GC05_DR_EXERCISE',
      retentionDays: 30,
    });
    const drMediaBackup = await backupService.createIndependentMediaBackup({
      backupLabel: 'GC05_DR_EXERCISE',
      retentionDays: 30,
    });

    // Step 4 & 5: Restore into isolated Cloud SQL schema `krishisetu_dr_exercise` + separate media directory
    const drSeparateMediaDir = resolve(
      '/tmp',
      `krishisetu-gc05-dr-media-${Date.now()}`
    );
    const cloudSqlSchemaRestore =
      await backupService.verifyRestorationIntoIsolatedSchema(
        drDbBackup.backupArchivePath,
        'krishisetu_dr_exercise',
        drSeparateMediaDir
      );
    expect(cloudSqlSchemaRestore.decryptedChecksumVerified).toBe(true);
    expect(cloudSqlSchemaRestore.allTablesMatched).toBe(true);
    expect(cloudSqlSchemaRestore.foreignKeysVerified).toBe(true);
    expect(cloudSqlSchemaRestore.tenantAssociationsVerified).toBe(true);
    expect(cloudSqlSchemaRestore.postgisGeometryVerified).toBe(true);
    expect(cloudSqlSchemaRestore.photoReferencesVerified).toBe(true);
    expect(cloudSqlSchemaRestore.dataLossRowCount).toBe(0);

    // Also restore into a separate PostgreSQL database instance + separate media storage directory and boot a separate application instance
    const drSeparatePgliteDir = resolve(
      '/tmp',
      `krishisetu-gc05-dr-db-${Date.now()}`
    );
    const drSeparateMirrorDir = resolve(
      '/tmp',
      `krishisetu-gc05-dr-mirror-${Date.now()}`
    );
    process.env.KRISHISETU_DURABLE_MIRROR_DIR = drSeparateMirrorDir;

    const drRestoredApp = await createFoundationApp({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      OTP_DELIVERY_MODE: 'MOCK',
      BACKUP_SCHEDULE_ENABLED: 'false',
      PGLITE_DATA_DIR: drSeparatePgliteDir,
      LOCAL_STORAGE_PERSIST_DIR: drSeparateMediaDir,
    });

    try {
      const drTargetDb = drRestoredApp.get(DatabaseFoundationService);
      const drInstanceRestore =
        await backupService.restoreBackupIntoSeparateDatabaseInstance(
          drDbBackup.backupArchivePath,
          drMediaBackup.mediaArchivePath,
          drTargetDb,
          drSeparateMediaDir
        );

      expect(drInstanceRestore.allTablesMatched).toBe(true);
      expect(drInstanceRestore.allMediaChecksumsVerified).toBe(true);
      expect(drInstanceRestore.restoredRelationalRows).toBe(
        drDbBackup.totalRelationalRows
      );
      expect(drInstanceRestore.restoredMediaObjects).toBe(
        drMediaBackup.totalMediaObjects
      );

      // Step 6: Open the restored farmer records and photographs through the restored application HTTP API!
      const restoredFarmsRes = await request(drRestoredApp.getHttpServer())
        .get('/api/v1/farms')
        .set('Authorization', `Bearer ${drAuth.sessionToken}`)
        .expect(200);
      const restoredFarm = restoredFarmsRes.body.items.find(
        (f: any) => f.farmId === farm.farmId
      );
      expect(restoredFarm).toBeDefined();
      expect(restoredFarm.farmName).toBe('शिवनेरी द्राक्ष बाग DR 2026');

      const restoredPlotsRes = await request(drRestoredApp.getHttpServer())
        .get(`/api/v1/plots?farmId=${farm.farmId}`)
        .set('Authorization', `Bearer ${drAuth.sessionToken}`)
        .expect(200);
      expect(
        restoredPlotsRes.body.items.some((p: any) => p.plotId === plot.plotId)
      ).toBe(true);

      const restoredActivitiesRes = await request(drRestoredApp.getHttpServer())
        .get(`/api/v1/activities?farmId=${farm.farmId}`)
        .set('Authorization', `Bearer ${drAuth.sessionToken}`)
        .expect(200);
      expect(restoredActivitiesRes.body.items.length).toBe(2);

      // Retrieve both restored photographs through the restored application HTTP endpoints and verify SHA-256 checksums
      const restoredPhoto1Res = await request(drRestoredApp.getHttpServer())
        .get(
          `/api/v1/activities/${act1.activityId}/photos/${act1.photos[0].photoId}/content`
        )
        .set({
          Authorization: `Bearer ${drAuth.sessionToken}`,
          'x-tenant-id': drAuth.tenantId,
          'x-user-id': drAuth.userId,
        })
        .expect(200);
      expect(
        createHash('sha256').update(restoredPhoto1Res.body).digest('hex')
      ).toBe(samplePngSha256);

      const restoredPhoto2Res = await request(drRestoredApp.getHttpServer())
        .get(
          `/api/v1/activities/${act2.activityId}/photos/${act2.photos[0].photoId}/content`
        )
        .set({
          Authorization: `Bearer ${drAuth.sessionToken}`,
          'x-tenant-id': drAuth.tenantId,
          'x-user-id': drAuth.userId,
        })
        .expect(200);
      expect(
        createHash('sha256').update(restoredPhoto2Res.body).digest('hex')
      ).toBe(secondPngSha256);

      console.log(
        '[GC-05-DR-EXERCISE-EVIDENCE]',
        JSON.stringify({
          dbBackupCode: drDbBackup.backupCode,
          mediaBackupCode: drMediaBackup.mediaBackupCode,
          totalRowsRestored: drInstanceRestore.restoredRelationalRows,
          mediaObjectsRestored: drInstanceRestore.restoredMediaObjects,
          cloudSqlSchemaRestoreDurationMs:
            cloudSqlSchemaRestore.recoveryDurationMs,
          separateInstanceRestoreDurationMs:
            drInstanceRestore.recoveryDurationMs,
          dataLossRowCount: cloudSqlSchemaRestore.dataLossRowCount,
          restoredFarmName: restoredFarm.farmName,
          restoredPhoto1Sha256: samplePngSha256,
          restoredPhoto2Sha256: secondPngSha256,
        })
      );
    } finally {
      delete process.env.KRISHISETU_DURABLE_MIRROR_DIR;
      await drRestoredApp.close();
    }
  }, 90_000);
});
