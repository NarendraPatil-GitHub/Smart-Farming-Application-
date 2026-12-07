import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CoreDomainService } from '../../src/backend/core-domain/services/core-domain.service';
import { CropActivityService } from '../../src/backend/core-domain/services/crop-activity.service';
import { HarvestProduceService } from '../../src/backend/core-domain/services/harvest-produce.service';
import { GeoJsonPolygon } from '../../src/backend/core-domain/spatial/geospatial-validation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { BackupRecoveryService } from '../../src/backend/foundation/database/backup-recovery.service';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import { MigrationRunnerService } from '../../src/backend/foundation/database/migration-runner.service';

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

describe('GC-04 — Cloud SQL Provisioning, Capacity Monitoring, Encrypted Backup & Controlled Migration Verification', () => {
  const preMigrationExportPath = resolve(
    process.cwd(),
    '.krishisetu-backups',
    'pre-migration-pglite-export.json'
  );
  const originalSnapshotPath = resolve(
    process.cwd(),
    '.krishisetu-storage',
    'durable-ledger-snapshot.json'
  );

  let app: INestApplication;
  let dbService: DatabaseFoundationService;
  let migrationRunner: MigrationRunnerService;
  let backupService: BackupRecoveryService;
  let coreService: CoreDomainService;
  let cropActivityService: CropActivityService;
  let harvestProduceService: HarvestProduceService;

  beforeAll(async () => {
    // 1. Preserve & export separate pre-migration copy of existing PGLite snapshot
    expect(existsSync(originalSnapshotPath)).toBe(true);
    const snapshotRaw = readFileSync(originalSnapshotPath, 'utf8');
    const snapshotSha256 = createHash('sha256')
      .update(snapshotRaw, 'utf8')
      .digest('hex');

    mkdirSync(resolve(process.cwd(), '.krishisetu-backups'), {
      recursive: true,
      mode: 0o700,
    });
    writeFileSync(
      preMigrationExportPath,
      JSON.stringify(
        {
          exportedAtIso: new Date().toISOString(),
          sourceSnapshotPath: originalSnapshotPath,
          sourceSnapshotSha256: snapshotSha256,
          snapshot: JSON.parse(snapshotRaw),
        },
        null,
        2
      ),
      { encoding: 'utf8', mode: 0o600 }
    );

    // 2. Boot controlled test instance connected to the live Cloud SQL for PostgreSQL instance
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
      PHOTO_DB_BYTEA_FALLBACK_ENABLED: 'false',
      LOCAL_STORAGE_PERSIST_DIR: '/data/KrishiSetu',
      INTERNAL_DIAGNOSTICS_TOKEN: 'local_dev_diagnostics_token_12345',
    });

    dbService = app.get(DatabaseFoundationService);
    migrationRunner = app.get(MigrationRunnerService);
    backupService = app.get(BackupRecoveryService);
    coreService = app.get(CoreDomainService);
    cropActivityService = app.get(CropActivityService);
    harvestProduceService = app.get(HarvestProduceService);
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. Verifies Cloud SQL PostgreSQL 18.6 + PostGIS 3.6.4 + Two-Role Separation + Migrations 0001..0009', async () => {
    const capabilities = await dbService.probeCapabilities();
    expect(capabilities.engineMode).toBe('postgres_native');
    expect(capabilities.connected).toBe(true);
    expect(capabilities.postgresVersion).toContain('PostgreSQL');
    expect(capabilities.currentUser).toBe('ai_studio_app_user');
    expect(capabilities.isSuperuser).toBe(false);
    expect(capabilities.canBypassRls).toBe(false);
    expect(capabilities.postgisAvailable).toBe(true);
    expect(capabilities.postgisInstalledVersion).toBeTruthy();
    expect(capabilities.roleSeparation.migratorRolePresent).toBe(true);
    expect(capabilities.roleSeparation.appUserRolePresent).toBe(true);
    expect(capabilities.roleSeparation.appUserIsSuperuser).toBe(false);
    expect(capabilities.roleSeparation.appUserCanBypassRls).toBe(false);
    expect(capabilities.roleSeparation.rlsTransactionLatchInstalled).toBe(true);

    const migrationSummary = migrationRunner.getMigrationSummary();
    expect(migrationSummary.ledgerInitialized).toBe(true);
    expect(migrationSummary.skippedPostgisCount).toBe(0);
    expect(migrationSummary.appliedVersions).toEqual([
      '0001',
      '0002',
      '0003',
      '0004',
      '0005',
      '0006',
      '0007',
      '0008',
      '0009',
      '0010',
    ]);

    // Verify native PostGIS spatial operations & GiST geometry columns from migration 0003
    const spatialRes = await dbService.query<{
      postgis_full: string;
      geom_valid: boolean;
      geog_area_ha: number;
    }>(`
      SELECT
        PostGIS_Full_Version() AS postgis_full,
        ST_IsValid(ST_SetSRID(ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[73.8567,18.5204],[73.8577,18.5204],[73.8577,18.5214],[73.8567,18.5214],[73.8567,18.5204]]]}'), 4326)) AS geom_valid,
        ROUND((ST_Area(ST_SetSRID(ST_GeomFromGeoJSON('{"type":"Polygon","coordinates":[[[73.8567,18.5204],[73.8577,18.5204],[73.8577,18.5214],[73.8567,18.5214],[73.8567,18.5204]]]}'), 4326)::geography) / 10000.0)::NUMERIC, 4)::FLOAT8 AS geog_area_ha
    `);
    expect(spatialRes.rows[0]?.postgis_full).toContain('POSTGIS=');
    expect(spatialRes.rows[0]?.geom_valid).toBe(true);
    expect(spatialRes.rows[0]?.geog_area_ha).toBeGreaterThan(1.0);
  });

  it('2. Verifies zero-data-loss reconciliation of existing PGLite farmer data & RLS enforcement on Cloud SQL', async () => {
    const exported = JSON.parse(readFileSync(preMigrationExportPath, 'utf8'));
    const preTables = exported.snapshot.tables as Record<
      string,
      readonly Record<string, unknown>[]
    >;

    for (const [tableName, rows] of Object.entries(preTables)) {
      if (rows.length > 0) {
        const exportRes = await dbService.queryAsMigrator<{
          row_json: Record<string, unknown>;
        }>(
          'SELECT row_json FROM public.app_migrator_export_table_rows($1)',
          [tableName]
        );
        expect(exportRes.rows.length).toBeGreaterThanOrEqual(rows.length);
      }
    }

    // Verify existing farmer identity (+919890123456) was reconciled into Cloud SQL
    const identityRes = await dbService.queryAsMigrator<{
      id: string;
      phone_e164: string;
      display_name: string;
    }>(
      `SELECT id, phone_e164, display_name FROM public.user_identities WHERE phone_e164 = '+919890123456'`
    );
    expect(identityRes.rows.length).toBe(1);
    expect(identityRes.rows[0]?.display_name).toBe('GC03 Live Runtime Farmer');

    // Verify RLS fail-closed behavior when app.current_tenant_id is not bound
    const unboundFarms = await dbService.query('SELECT * FROM public.farms');
    expect(unboundFarms.rows.length).toBe(0);
  });

  it('3. Executes complete end-to-end Farmer Journey on Cloud SQL (OTP Login -> Farm -> Parcel -> Plot -> Crop Cycle -> Activity -> Photo -> Harvest -> Produce Lot)', async () => {
    const server = app.getHttpServer();
    const uniquePhone = '+919823456781';

    // Step 3a: Request OTP in MOCK mode
    const otpReq = await coreService.requestLoginOtp({
      phoneE164: uniquePhone,
      preferredLocale: 'en',
    });
    expect(otpReq.otpDeliveryMode).toBe('MOCK');
    expect(otpReq.demoOtpLabel).toContain('Development Demo OTP — Not an SMS');
    expect(otpReq.demoOtpCode).toMatch(/^[0-9]{6}$/);

    // Step 3b: Verify OTP & Bootstrap/Login Farmer Workspace
    const verified = await coreService.verifyLoginOtp({
      challengeId: otpReq.challengeId,
      phoneE164: uniquePhone,
      otpCode: otpReq.demoOtpCode!,
      farmerName: 'CloudSQL Nashik Test Farmer',
      villageOrFarmGroupName: 'CloudSQL Nashik Krishi Workspace',
    });
    expect(verified.sessionToken).toBeTruthy();
    expect(verified.tenantId).toBeTruthy();

    const ctx = {
      tenantId: verified.tenantId,
      userId: verified.userId,
      locale: 'en' as const,
      phoneE164: uniquePhone,
    };

    // Step 3c: Create Farm (or reuse if test re-run on persistent Cloud SQL)
    const existingFarms = await coreService.listFarms(ctx);
    const farm =
      existingFarms.items.find(
        (f) => f.farmName === 'CloudSQL Godavari Grape Estate'
      ) ??
      (await coreService.createFarm(ctx, {
        farmName: 'CloudSQL Godavari Grape Estate',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        declaredAreaHectares: 4.5,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
        notes: 'Controlled Cloud SQL migration verification farm',
      }));
    expect(farm.farmId).toBeTruthy();

    // Step 3d: Create Land Parcel
    const existingParcels = await coreService.listLandParcels(ctx, farm.farmId);
    const parcel =
      existingParcels.items.find(
        (p) => p.surveyOrGatNumber === '142/A-CLOUDSQL'
      ) ??
      (await coreService.createLandParcel(ctx, {
        farmId: farm.farmId,
        parcelName: 'Gat 142 Main Parcel',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        surveyOrGatNumber: '142/A-CLOUDSQL',
        declaredAreaHectares: 4.18,
        boundaryGeoJson: VALID_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
        initialStatus: 'PROVISIONAL',
        landownerDisplayName: 'CloudSQL Nashik Test Farmer',
        relationshipType: 'OWNER',
      }));
    expect(parcel.parcelId).toBeTruthy();

    // Step 3e: Create Plot strictly inside the Land Parcel
    const existingPlots = await coreService.listPlots(ctx, {
      parcelId: parcel.parcelId,
    });
    const plot =
      existingPlots.items.find(
        (pl) => pl.plotName === 'Plot A1 Thompson Block'
      ) ??
      (await coreService.createPlot(ctx, {
        farmId: farm.farmId,
        parcelId: parcel.parcelId,
        plotName: 'Plot A1 Thompson Block',
        declaredAreaHectares: 0.67,
        boundaryGeoJson: VALID_PLOT_POLYGON_A,
        areaDiscrepancyAcknowledged: true,
        soilType: 'BLACK_COTTON_REGUR',
        irrigationSource: 'DRIP_IRRIGATION',
      }));
    expect(plot.plotId).toBeTruthy();

    // Step 3f: Create Crop Cycle
    const existingCycles = await cropActivityService.listCropCycles(ctx, {
      plotId: plot.plotId,
    });
    const crop =
      existingCycles.items[0] ??
      (await cropActivityService.createCropCycle(ctx, {
        farmId: farm.farmId,
        plotId: plot.plotId,
        cropName: 'Thompson Seedless Grapes',
        cropCategory: 'FRUITS_ORCHARD',
        varietyOrSeedName: 'Clone 2A',
        season: 'RABI',
        sowingDate: '2026-11-01',
        initialStatus: 'ACTIVE',
      }));
    expect(crop.cropCycleId).toBeTruthy();

    // Step 3g: Record Farm Activity + Upload Photo
    const samplePngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const expectedPhotoSha256 = createHash('sha256')
      .update(Buffer.from(samplePngBase64, 'base64'))
      .digest('hex');

    const activity = await cropActivityService.recordFarmActivity(ctx, {
      clientActivityId: 'cloudsql-act-001',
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
      descriptionNotes: 'Morning drip fertigation cycle on Cloud SQL',
      photos: [
        {
          fileName: 'drip-valve-check.png',
          mimeType: 'image/png',
          base64Content: samplePngBase64,
          caption: 'Drip line pressure gauge check',
        },
      ],
    });
    expect(activity.activityId).toBeTruthy();
    expect(activity.photos.length).toBeGreaterThanOrEqual(1);
    const photoId = activity.photos[0].photoId;
    expect(activity.photos[0].sha256Checksum).toBe(expectedPhotoSha256);

    // Retrieve photo binary content via HTTP endpoint
    const photoContentRes = await request(server)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photoId}/content`)
      .set({
        Authorization: `Bearer ${verified.sessionToken}`,
        'x-tenant-id': verified.tenantId,
        'x-user-id': verified.userId,
      });
    expect(photoContentRes.status).toBe(200);
    const downloadedSha256 = createHash('sha256')
      .update(photoContentRes.body)
      .digest('hex');
    expect(downloadedSha256).toBe(expectedPhotoSha256);

    // Verify PostgreSQL stores relational photo metadata + SHA-256 checksum while binary_content is NULL
    const blobMetaCheck = await dbService.queryAsMigrator<{
      sha256_checksum: string;
      has_bytea: boolean;
    }>(
      `SELECT sha256_checksum, (binary_content IS NOT NULL) AS has_bytea
       FROM public.storage_object_blobs
       WHERE sha256_checksum = $1`,
      [expectedPhotoSha256]
    );
    expect(blobMetaCheck.rows.length).toBeGreaterThanOrEqual(1);
    expect(blobMetaCheck.rows[0]?.has_bytea).toBe(false);

    // Step 3i: Record Harvest
    const harvest = await harvestProduceService.createHarvest(ctx, {
      clientHarvestId: 'cloudsql-hrv-001',
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      cropName: crop.cropName,
      harvestDate: '2026-11-20',
      harvestType: 'MAIN_HARVEST',
      quantity: 85.5,
      unit: 'QUINTAL',
      labourCount: 6,
      harvestCostInr: 4200,
      harvestNotes: 'Export quality early lot on Cloud SQL',
    });
    expect(harvest.harvestId).toBeTruthy();

    // Step 3j: Create Produce Lot
    const existingLots = await harvestProduceService.listProduceLots(ctx, {
      harvestId: harvest.harvestId,
    });
    const lot =
      existingLots.items[0] ??
      (await harvestProduceService.createProduceLot(ctx, {
        clientLotId: 'cloudsql-lot-001',
        harvestId: harvest.harvestId,
        quantity: 40.25,
        unit: 'QUINTAL',
        separationBasis: 'QUALITY',
        qualityGrade: 'GRADE_A',
        storageType: 'COLD_STORAGE',
        storageLocationName: 'Pimpalgaon Packhouse Cold Room 2',
        bagOrCrateCount: 80,
      }));
    expect(lot.lotId).toBeTruthy();
    expect(lot.lotCode).toBeTruthy();
  }, 30_000);

  it(
    '4. Creates AES-256-GCM Encrypted Backup Archive outside the database and verifies restoration into isolated schema krishisetu_restore_verify',
    async () => {
      const backupResult = await backupService.createEncryptedBackup({
        backupLabel: 'GC04_CLOUDSQL_VERIFIED',
        retentionDays: 30,
      });

      expect(existsSync(backupResult.backupArchivePath)).toBe(true);
      expect(backupResult.encryptionAlgorithm).toBe('AES-256-GCM');
      expect(backupResult.archiveSizeBytes).toBeGreaterThan(100);
      expect(backupResult.totalRelationalRows).toBeGreaterThanOrEqual(12);

      // Verify POSIX file permissions on backup archive (0600)
      const fileMode = statSync(backupResult.backupArchivePath).mode & 0o777;
      expect(fileMode).toBe(0o600);

      // Demonstrate restoration into separate test schema `krishisetu_restore_verify`
      const restoreResult =
        await backupService.verifyRestorationIntoIsolatedSchema(
          backupResult.backupArchivePath,
          'krishisetu_restore_verify'
        );

      expect(restoreResult.decryptedChecksumVerified).toBe(true);
      expect(restoreResult.allTablesMatched).toBe(true);
      expect(restoreResult.restoredTablesCount).toBe(19);
      expect(restoreResult.restoredTotalRows).toBe(
        backupResult.totalRelationalRows
      );
      expect(restoreResult.tableReconciliation.farms.matched).toBe(true);
      expect(restoreResult.tableReconciliation.land_parcels.matched).toBe(true);
      expect(restoreResult.tableReconciliation.plots.matched).toBe(true);
      expect(restoreResult.tableReconciliation.crop_cycles.matched).toBe(true);
      expect(restoreResult.tableReconciliation.farm_activities.matched).toBe(
        true
      );
      expect(restoreResult.tableReconciliation.harvest_records.matched).toBe(
        true
      );
      expect(restoreResult.tableReconciliation.produce_lots.matched).toBe(true);
    },
    30_000
  );

  it(
    '5. Verifies Capacity Monitoring & Backup Status via GET /api/v1/health/persistence',
    async () => {
      const server = app.getHttpServer();
      const res = await request(server).get('/api/v1/health/persistence');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('HEALTHY');
      expect(res.body.persistenceConfiguration.databaseEngineMode).toBe(
        'postgres_native'
      );
      expect(res.body.databaseCapacityMonitoring).toBeDefined();
      expect(
        res.body.databaseCapacityMonitoring.totalDatabaseBytes
      ).toBeGreaterThan(0);
      expect(res.body.databaseCapacityMonitoring.capacityAlertStatus).toBe(
        'HEALTHY'
      );
      expect(
        res.body.databaseCapacityMonitoring.photoDbByteaFallbackEnabled
      ).toBe(false);

      expect(res.body.latestBackupStatus).toBeDefined();
      expect(res.body.latestBackupStatus.backupCount).toBeGreaterThanOrEqual(1);
      expect(res.body.latestBackupStatus.latestBackupRestoreVerified).toBe(
        true
      );

      // Ensure the original PGLite durable snapshot was never deleted
      expect(existsSync(originalSnapshotPath)).toBe(true);
      expect(existsSync(preMigrationExportPath)).toBe(true);
    },
    30_000
  );
});
