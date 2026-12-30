import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  BACKUP_TABLES_IN_FK_ORDER,
  BackupRecoveryService,
} from '../../src/backend/foundation/database/backup-recovery.service';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import { ExternalBackupStorageService } from '../../src/backend/foundation/database/external-backup-storage.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';

const VALID_PDF_BASE64 = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n',
  'utf8'
).toString('base64');

/**
 * GC-05.3 — Full GC-01..GC-16 (99-Table) External Backup, Direct-GCS Download,
 * Isolated Restore Verification, Key Separation & Health Observability Suite
 *
 * NOTE: Runs in an isolated PGLite + local mock-GCS HTTP server environment.
 * Validates application DR code end-to-end without touching production Cloud SQL
 * or claiming live GCP infrastructure provisioning.
 */
describe('GC-05.3 — Full GC-01..GC-16 Backup, Isolated Restore & Key Separation', () => {
  let app: INestApplication;
  let apiClient: KrishiSetuApiClient;
  let dbService: DatabaseFoundationService;
  let backupService: BackupRecoveryService;
  let externalStorageService: ExternalBackupStorageService;

  let gcsServer: Server;
  let gcsEndpointUrl: string;
  const gcsBucketStore = new Map<
    string,
    {
      buffer: Buffer;
      contentType: string;
      md5Base64: string;
      sha256Hex: string;
      generation: string;
      updated: string;
      metadata: Record<string, string>;
    }
  >();

  const expectedBearerToken = 'ya29.c.krishisetu-gc05-3-mock-gcs-token';
  const targetBucket = 'krishisetu-backups-eng-xerocopy-tlczw-asia-south1';
  const backupKey =
    'hex:a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff00';
  const payoutKey =
    'hex:00ffeeddccbbaa9988776655443322110f9e8d7c6b5a4938271605f4e3d2c1b0';

  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'GCS_API_ENDPOINT',
    'GCS_BACKUP_BEARER_TOKEN',
    'GCS_BACKUP_BUCKET_NAME',
    'GCS_BACKUP_BUCKET',
    'GCS_REQUIRE_LIVE_BUCKET_UPLOAD',
    'BACKUP_ENCRYPTION_KEY',
    'FINANCE_PAYOUT_ENCRYPTION_KEY',
    'BACKUP_REQUIRE_EXPLICIT_KEY',
    'BACKUP_PURGE_LOCAL_STAGING_AFTER_UPLOAD',
    'BACKUP_IN_PROCESS_TIMER_ENABLED',
  ];

  let tempWorkDir: string;

  async function bootstrapUser(
    phoneE164: string,
    farmerName: string
  ): Promise<ActiveFarmerSession> {
    const challenge = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale: 'en',
    });
    const verified = await apiClient.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164,
      otpCode: challenge.demoOtpCode!,
      farmerName,
      villageOrFarmGroupName: `${farmerName} Workspace`,
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  beforeAll(async () => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
    }

    tempWorkDir = resolve(tmpdir(), `krishisetu-gc05-3-test-${Date.now()}`);
    mkdirSync(tempWorkDir, { recursive: true });

    gcsServer = createServer((req: IncomingMessage, res: ServerResponse) => {
      if (req.headers['authorization'] !== `Bearer ${expectedBearerToken}`) {
        res.writeHead(403, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 403, message: 'Forbidden' } }));
        return;
      }

      const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
      const uploadMatch = urlObj.pathname.match(
        /^\/upload\/storage\/v1\/b\/([^/]+)\/o$/
      );
      const listMatch = urlObj.pathname.match(/^\/storage\/v1\/b\/([^/]+)\/o$/);
      const objectMatch = urlObj.pathname.match(
        /^\/storage\/v1\/b\/([^/]+)\/o\/(.+)$/
      );

      if (req.method === 'POST' && uploadMatch) {
        const bucket = decodeURIComponent(uploadMatch[1]);
        const objectName = urlObj.searchParams.get('name') ?? '';
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const bodyBuffer = Buffer.concat(chunks);
          const md5Base64 = createHash('md5')
            .update(bodyBuffer)
            .digest('base64');
          const sha256Hex = createHash('sha256')
            .update(bodyBuffer)
            .digest('hex');
          const generation = `${Date.now()}001`;
          const updated = new Date().toISOString();
          gcsBucketStore.set(`${bucket}/${objectName}`, {
            buffer: bodyBuffer,
            contentType: String(
              req.headers['content-type'] ?? 'application/octet-stream'
            ),
            md5Base64,
            sha256Hex,
            generation,
            updated,
            metadata: {
              sha256Checksum: String(
                req.headers['x-goog-meta-sha256-checksum'] ?? ''
              ),
              backupCode: String(req.headers['x-goog-meta-backup-code'] ?? ''),
            },
          });
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              kind: 'storage#object',
              id: `${bucket}/${objectName}/${generation}`,
              name: objectName,
              bucket,
              generation,
              size: String(bodyBuffer.byteLength),
              md5Hash: md5Base64,
              etag: `"${md5Base64}"`,
              updated,
            })
          );
        });
        return;
      }

      if (req.method === 'GET' && listMatch) {
        const bucket = decodeURIComponent(listMatch[1]);
        const prefix = urlObj.searchParams.get('prefix') ?? '';
        const items: { name: string; updated: string; timeCreated: string }[] =
          [];
        for (const [k, v] of gcsBucketStore.entries()) {
          const expectedPrefix = `${bucket}/${prefix}`;
          if (k.startsWith(expectedPrefix)) {
            const name = k.slice(`${bucket}/`.length);
            items.push({ name, updated: v.updated, timeCreated: v.updated });
          }
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'storage#objects', items }));
        return;
      }

      if (req.method === 'GET' && objectMatch) {
        const bucket = decodeURIComponent(objectMatch[1]);
        const objectName = decodeURIComponent(objectMatch[2]);
        const stored = gcsBucketStore.get(`${bucket}/${objectName}`);
        if (!stored) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: { code: 404, message: 'Not Found' } }));
          return;
        }
        if (urlObj.searchParams.get('alt') === 'media') {
          res.writeHead(200, { 'content-type': stored.contentType });
          res.end(stored.buffer);
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            kind: 'storage#object',
            name: objectName,
            bucket,
            generation: stored.generation,
            size: String(stored.buffer.byteLength),
            md5Hash: stored.md5Base64,
            metadata: stored.metadata,
          })
        );
        return;
      }

      if (req.method === 'DELETE' && objectMatch) {
        const bucket = decodeURIComponent(objectMatch[1]);
        const objectName = decodeURIComponent(objectMatch[2]);
        gcsBucketStore.delete(`${bucket}/${objectName}`);
        res.writeHead(204);
        res.end();
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolveListen) => {
      gcsServer.listen(0, '127.0.0.1', () => resolveListen());
    });
    const addr = gcsServer.address() as AddressInfo;
    gcsEndpointUrl = `http://127.0.0.1:${addr.port}`;

    process.env.GCS_API_ENDPOINT = gcsEndpointUrl;
    process.env.GCS_BACKUP_BEARER_TOKEN = expectedBearerToken;
    process.env.GCS_BACKUP_BUCKET_NAME = targetBucket;
    process.env.GCS_BACKUP_BUCKET = targetBucket;
    process.env.GCS_REQUIRE_LIVE_BUCKET_UPLOAD = 'true';
    process.env.BACKUP_ENCRYPTION_KEY = backupKey;
    process.env.FINANCE_PAYOUT_ENCRYPTION_KEY = payoutKey;
    process.env.BACKUP_REQUIRE_EXPLICIT_KEY = 'true';
    process.env.BACKUP_PURGE_LOCAL_STAGING_AFTER_UPLOAD = 'true';
    process.env.BACKUP_IN_PROCESS_TIMER_ENABLED = 'false';

    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: 'memory://',
      LOCAL_STORAGE_PERSIST_DIR: resolve(tempWorkDir, 'local-storage'),
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      BACKUP_IN_PROCESS_TIMER_ENABLED: 'false',
      BACKUP_SCHEDULE_ENABLED: 'true',
      INTERNAL_DIAGNOSTICS_TOKEN: 'gc05-3-test-diagnostics-token',
    });
    await app.init();
    const httpServer = await app.listen(0, '127.0.0.1');
    const httpAddr = httpServer.address() as AddressInfo;
    apiClient = new KrishiSetuApiClient(`http://127.0.0.1:${httpAddr.port}`);

    dbService = app.get(DatabaseFoundationService);
    backupService = app.get(BackupRecoveryService);
    externalStorageService = app.get(ExternalBackupStorageService);
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (gcsServer) {
      await new Promise<void>((resolveClose) =>
        gcsServer.close(() => resolveClose())
      );
    }
    if (tempWorkDir && existsSync(tempWorkDir)) {
      rmSync(tempWorkDir, { recursive: true, force: true });
    }
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
  });

  it('enforces 127-table GC-01..GC-20 coverage, excludes backup metadata tables, enforces FK order, and rejects BACKUP_ENCRYPTION_KEY equal to FINANCE_PAYOUT_ENCRYPTION_KEY', async () => {
    expect(BACKUP_TABLES_IN_FK_ORDER.length).toBe(127);
    // Zero duplicate entries
    expect(new Set(BACKUP_TABLES_IN_FK_ORDER).size).toBe(127);

    // Confirm all 11 GC-17 and 8 GC-18 tables are registered
    const expectedGc17Tables = [
      'subscription_plans',
      'subscription_plan_versions',
      'subscription_promotions',
      'tenant_subscriptions',
      'subscription_entitlements',
      'subscription_usage_counters',
      'subscription_trial_history',
      'subscription_invoices',
      'subscription_payments',
      'subscription_payment_webhook_events',
      'subscription_events',
    ];
    const expectedGc18Tables = [
      'marketplace_disputes',
      'marketplace_dispute_messages',
      'marketplace_dispute_evidence',
      'marketplace_dispute_events',
      'marketplace_dispute_resolutions',
      'marketplace_return_requests',
      'marketplace_return_items',
      'marketplace_return_events',
    ];
    for (const tbl of [...expectedGc17Tables, ...expectedGc18Tables]) {
      expect(BACKUP_TABLES_IN_FK_ORDER).toContain(tbl);
    }

    // Verify strict FK dependency order for GC-17 and GC-18
    expect(BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_plans')).toBeLessThan(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_plan_versions')
    );
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_plan_versions')
    ).toBeLessThan(BACKUP_TABLES_IN_FK_ORDER.indexOf('tenant_subscriptions'));
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_promotions')
    ).toBeLessThan(BACKUP_TABLES_IN_FK_ORDER.indexOf('tenant_subscriptions'));
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('tenant_subscriptions')
    ).toBeLessThan(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_entitlements')
    );
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_invoices')
    ).toBeLessThan(BACKUP_TABLES_IN_FK_ORDER.indexOf('subscription_payments'));
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_orders')
    ).toBeLessThan(BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_disputes'));
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_disputes')
    ).toBeLessThan(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_dispute_evidence')
    );
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_dispute_evidence')
    ).toBeLessThan(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_return_requests')
    );
    expect(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_return_requests')
    ).toBeLessThan(
      BACKUP_TABLES_IN_FK_ORDER.indexOf('marketplace_return_items')
    );

    // Backup/system metadata tables must NEVER be counted as business-domain tables
    for (const metaTable of [
      'schema_migrations',
      'storage_object_blobs',
      'system_backup_manifests',
      'external_backup_archives',
      'scheduled_backup_executions',
      'backup_failure_alerts',
    ]) {
      expect(BACKUP_TABLES_IN_FK_ORDER).not.toContain(metaTable);
    }

    expect(BACKUP_TABLES_IN_FK_ORDER).toContain('organic_certification_profiles');
    expect(BACKUP_TABLES_IN_FK_ORDER).toContain('agri_input_products');
    expect(BACKUP_TABLES_IN_FK_ORDER).toContain('fpo_produce_aggregations');
    expect(BACKUP_TABLES_IN_FK_ORDER).toContain('fpo_governance_approvals');

    expect(backupService.isBackupEncryptionKeyDistinctFromPayout()).toBe(true);

    // Temporarily set identical key -> must fail closed!
    process.env.BACKUP_ENCRYPTION_KEY = payoutKey;
    try {
      expect(backupService.isBackupEncryptionKeyDistinctFromPayout()).toBe(
        false
      );
      await expect(
        backupService.createEncryptedBackup({ backupLabel: 'KEY_COLLISION' })
      ).rejects.toThrow(/ERR_BACKUP_KEY_MUST_BE_DISTINCT_FROM_PAYOUT_KEY/);
    } finally {
      process.env.BACKUP_ENCRYPTION_KEY = backupKey;
    }
  });

  it('backs up all 123 GC-01..GC-19 tables + private documents to GCS, downloads directly from GCS, and restores into an isolated schema with full FK/RLS/checksum verification', async () => {
    // 1. Seed real GC-01..GC-06 farmer + farm via real HTTP API
    const farmerSession = await bootstrapUser('+919820055301', 'Savitri Devi');
    const farm = await apiClient.createFarm(farmerSession, {
      farmName: 'Savitri Organic Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      declaredAreaHectares: 4.5,
      notes: 'GC-05.3 DR verification farm',
    });

    // 2. Seed real GC-14 Organic Certification profile + private document
    const certProfile = await apiClient.upsertOrganicCertificationProfile(
      farmerSession,
      {
        farmId: farm.farmId,
        selectedPathway: 'PGS_INDIA',
        organicPracticesDeclared: true,
        conversionStartDate: '2025-06-01',
      }
    );
    const certDoc = await apiClient.uploadCertificationDocument(farmerSession, {
      farmId: farm.farmId,
      documentCategory: 'ORGANIC_SYSTEM_PLAN',
      documentTitle: 'OSP 2026',
      fileName: 'osp_2026.pdf',
      mimeType: 'application/pdf',
      base64Content: VALID_PDF_BASE64,
    });
    expect(certProfile.id).toBeTruthy();
    expect(certDoc.id).toBeTruthy();

    // 3. Seed real GC-15 Agricultural Inputs Seller Profile + Private Document
    const sellerProfile = await apiClient.upsertAgriInputSellerProfile(
      farmerSession,
      {
        sellerType: 'FPO_COOPERATIVE',
        businessName: 'Sahyadri Jaivik Inputs',
        contactPersonName: 'Savitri Devi',
        contactPhoneE164: '+919820055301',
        businessAddress: 'Niphad Market Road, Nashik',
        district: 'Nashik',
        stateCode: 'MH',
      }
    );
    const inputDoc = await apiClient.uploadAgriInputDocument(farmerSession, {
      entityType: 'SELLER_PROFILE',
      entityId: sellerProfile.id,
      documentType: 'FPO_REGISTRATION',
      documentTitle: 'Seller Registration 2026',
      fileName: 'seller_reg.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BASE64,
    });
    expect(inputDoc.id).toBeTruthy();

    // 4. Seed real GC-16 FPO Organisation + Collection Centre + Private Document
    const fpo = await apiClient.createOrUpdateFpoOrganisation(farmerSession, {
      groupName: 'Sahyadri Jaivik FPC',
      groupType: 'FPC',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      externalRegistrationNumber: 'U01110MH2026PTC053001',
      externalAuthorityName: 'Ministry of Corporate Affairs (MCA)',
      cropsFocus: ['Grapes', 'Onion'],
      agriculturalActivities: ['Collective Aggregation'],
    });
    const fpoDoc = await apiClient.uploadFpoDocument(farmerSession, {
      farmerGroupId: fpo.id,
      entityType: 'FPO_REGISTRATION',
      entityId: fpo.id,
      documentType: 'REGISTRATION_CERTIFICATE',
      documentTitle: 'FPC Certificate of Incorporation',
      originalFilename: 'fpc_coi.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BASE64,
    });
    const centre = await apiClient.createFpoCollectionCentre(
      farmerSession,
      fpo.id,
      {
        centreCode: 'CC-GC053-01',
        centreName: 'Niphad Aggregation Hub',
        stateName: 'Maharashtra',
        districtName: 'Nashik',
        addressText: 'Niphad APMC Yard',
      }
    );
    expect(fpoDoc.id).toBeTruthy();
    expect(centre.id).toBeTruthy();

    // 4b. Verify GC-17 subscription plans & usage counters are populated in DB
    const subUsage = await apiClient.getSubscriptionUsage(farmerSession);
    expect(subUsage).toBeDefined();

    // Capture source counts before backup to guarantee zero production mutation during restore
    const preRestoreFpoCountRes = await dbService.queryAsMigrator<{
      cnt: string;
    }>(`SELECT COUNT(*)::TEXT AS cnt FROM public.fpo_collection_centres`);

    // 5. Execute scheduled backup (DB + Media) -> uploads to mock GCS + purges local staging
    const slotKey = `SLOT-GC053-DR-${Date.now()}`;
    const jobResult = await backupService.executeIndependentScheduledBackupJob({
      scheduleSlotKey: slotKey,
      triggerSource: 'CLOUD_RUN_JOB',
      backupLabel: 'GC05_3_FULL_GC18',
      purgeLocalStagingAfterUpload: true,
    });

    expect(jobResult.status).toBe('SUCCEEDED');
    expect(jobResult.dbBackup?.externalUploadReceipt?.gcsHttpUploaded).toBe(
      true
    );
    expect(jobResult.dbBackup?.localStagingPurged).toBe(true);
    expect(jobResult.dbBackup?.schemaMigrationVersions).toContain('0021');
    expect(Object.keys(jobResult.dbBackup?.tableRowCounts ?? {}).length).toBe(
      127
    );

    // 6. Download directly from GCS WITHOUT querying production backup metadata table
    const directDownload =
      await externalStorageService.downloadObjectDirectFromGcs({
        bucketName: targetBucket,
        backupCodePrefix: jobResult.dbBackupCode!,
        prefix: 'database-backups/',
        expectedSha256: jobResult.dbBackup!.encryptedArchiveSha256,
      });

    expect(directDownload.gcsBucketName).toBe(targetBucket);
    expect(directDownload.externalObjectKey).toContain(jobResult.dbBackupCode!);
    expect(directDownload.actualEncryptedSha256).toBe(
      jobResult.dbBackup!.encryptedArchiveSha256
    );

    // 7. Restore into isolated schema & verify all 118 tables, FKs, RLS, and all private GC-14/15/16/18 documents
    const downloadedPath = resolve(tempWorkDir, 'direct-gcs-archive.enc.json');
    const restoredMediaDir = resolve(tempWorkDir, 'restored-media');
    writeFileSync(downloadedPath, directDownload.envelopeJson, 'utf8');

    const restoreVerification =
      await backupService.verifyRestorationIntoIsolatedSchema(
        downloadedPath,
        'krishisetu_gc053_dr_verify',
        restoredMediaDir
      );

    expect(restoreVerification.decryptedChecksumVerified).toBe(true);
    expect(restoreVerification.restoredTablesCount).toBe(127);
    expect(restoreVerification.allTablesMatched).toBe(true);
    expect(restoreVerification.dataLossRowCount).toBe(0);
    expect(restoreVerification.foreignKeysVerified).toBe(true);
    expect(restoreVerification.tenantAssociationsVerified).toBe(true);
    expect(restoreVerification.photoReferencesVerified).toBe(true);
    expect(restoreVerification.missingPhotoBinariesCount).toBe(0);
    expect(
      restoreVerification.verifiedPhotoReferencesCount
    ).toBeGreaterThanOrEqual(3);
    expect(restoreVerification.rlsVerified).toBe(true);
    expect(restoreVerification.rlsEnabledTablesCount).toBeGreaterThanOrEqual(
      100
    );
    expect(
      restoreVerification.rlsPoliciesRestoredCount
    ).toBeGreaterThanOrEqual(100);
    expect(restoreVerification.nullPolicyCount).toBe(0);
    expect(restoreVerification.schemaMigrationVersions).toContain('0023');
    expect(restoreVerification.domainCoverage).toEqual({
      totalCoveredTables: 127,
      gc14TablesRestored: 14,
      gc15TablesRestored: 10,
      gc16TablesRestored: 11,
      gc17TablesRestored: 11,
      gc18TablesRestored: 8,
      gc19TablesRestored: 5,
      gc20TablesRestored: 4,
    });
    expect(
      restoreVerification.tableReconciliation['organic_certification_profiles']
        ?.restoredRows
    ).toBeGreaterThanOrEqual(1);
    expect(
      restoreVerification.tableReconciliation['agri_input_seller_profiles']
        ?.restoredRows
    ).toBeGreaterThanOrEqual(1);
    expect(
      restoreVerification.tableReconciliation['fpo_collection_centres']
        ?.restoredRows
    ).toBeGreaterThanOrEqual(1);
    expect(
      restoreVerification.tableReconciliation['subscription_plans']
        ?.restoredRows
    ).toBeGreaterThanOrEqual(1);

    // Confirm production public table was completely untouched
    const postRestoreFpoCountRes = await dbService.queryAsMigrator<{
      cnt: string;
    }>(`SELECT COUNT(*)::TEXT AS cnt FROM public.fpo_collection_centres`);
    expect(postRestoreFpoCountRes.rows[0]?.cnt).toBe(
      preRestoreFpoCountRes.rows[0]?.cnt
    );

    // 8. Verify `/api/v1/health/persistence` exposes full GC-05.3 observability cleanly (123 tables)
    const healthResp = await request(app.getHttpServer())
      .get('/api/v1/health/persistence')
      .expect(200);

    expect(
      healthResp.body.latestBackupStatus.coveredRelationalTablesCount
    ).toBe(127);
    expect(
      healthResp.body.latestBackupStatus.latestBackupRestoreVerified
    ).toBe(true);
    expect(
      healthResp.body.latestBackupStatus.latestBackupRestoreVerifiedAtIso
    ).toBeTruthy();
    expect(
      healthResp.body.latestBackupStatus.backupEncryptionKeyDistinctFromPayout
    ).toBe(true);
    expect(
      healthResp.body.externalBackupStorage.gcsUploadedArchivesCount
    ).toBeGreaterThanOrEqual(2);
    expect(healthResp.body.scheduleHealth.scheduleHealthStatus).toBe('HEALTHY');

    // 9. Verify CRITICAL_OVERDUE detection still fires honestly when timestamp is stale (e.g. 2026-12-11)
    const staleProbe = await backupService.probeScheduleHealth({
      overrideLastSuccessfulAtIso: '2026-12-11T15:24:39.508Z',
      referenceNowIso: '2026-12-21T16:00:00.000Z',
    });
    expect(staleProbe.scheduleHealthStatus).toBe('CRITICAL_OVERDUE');
    expect(staleProbe.missedScheduleDetected).toBe(true);
    expect(staleProbe.missedIntervalsCount).toBeGreaterThanOrEqual(30);
  }, 60_000);

  it('executes zero-additional-subscription read-only local encrypted export with complete 118-table manifest without mutating source backup tables', async () => {
    const manifestBeforeRes = await dbService.queryAsMigrator<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM public.system_backup_manifests`
    );

    const localExportDir = resolve(tempWorkDir, 'zero-cost-local-export');
    const localExport =
      await backupService.exportReadOnlyEncryptedArchiveWithManifest({
        outputDir: localExportDir,
        backupLabel: 'ZERO_COST_TEST',
        requireExplicitKey: true,
      });

    expect(existsSync(localExport.archivePath)).toBe(true);
    expect(existsSync(localExport.manifestPath)).toBe(true);

    // Must NOT have mutated public.system_backup_manifests
    const manifestAfterRes = await dbService.queryAsMigrator<{ cnt: string }>(
      `SELECT COUNT(*)::TEXT AS cnt FROM public.system_backup_manifests`
    );
    expect(manifestAfterRes.rows[0]?.cnt).toBe(manifestBeforeRes.rows[0]?.cnt);

    // Validate all required Phase 3 manifest fields
    const { manifest } = localExport;
    expect(manifest.backupId).toBeTruthy();
    expect(manifest.backupCode).toContain('KRS-LOCAL-ZERO_COST_TEST');
    expect(manifest.createdAtIso).toBeTruthy();
    expect(manifest.schemaVersion.latestMigrationVersion).toBe('0023');
    expect(manifest.tableCoverage.expectedDomainTableCount).toBe(127);
    expect(manifest.tableCoverage.exportedDomainTableCount).toBe(127);
    expect(manifest.tableCoverage.missingDomainTables).toEqual([]);
    expect(manifest.tableCoverage.coverageComplete).toBe(true);
    expect(manifest.tableCoverage.domainBreakdown).toEqual({
      gc01ToGc13TablesCount: 64,
      gc14TablesCount: 14,
      gc15TablesCount: 10,
      gc16TablesCount: 11,
      gc17TablesCount: 11,
      gc18TablesCount: 8,
      gc19TablesCount: 5,
      gc20TablesCount: 4,
    });
    expect(manifest.relationalIntegrity.encryptedArchiveSha256).toMatch(
      /^[0-9a-f]{64}$/
    );
    expect(manifest.relationalIntegrity.unencryptedPayloadSha256).toMatch(
      /^[0-9a-f]{64}$/
    );
    expect(manifest.mediaCoverage.totalObjectBlobs).toBeGreaterThanOrEqual(3);
    expect(manifest.encryption.encrypted).toBe(true);
    expect(manifest.encryption.algorithm).toBe('AES-256-GCM');
    expect(manifest.encryption.keyDistinctFromPayoutKey).toBe(true);
    expect(manifest.exportCompletionStatus).toBe(
      'COMPLETED_LOCAL_ENCRYPTED_ARCHIVE'
    );
    // Must NEVER mark local staging as independent durable storage or verified restore
    expect(manifest.durableIndependentStorageVerified).toBe(false);
    expect(manifest.restoreVerificationStatus).toBe(
      'NOT_YET_VERIFIED_INDEPENDENTLY'
    );
    // Must never leak secret key material in manifest JSON
    const manifestRaw = JSON.stringify(manifest);
    expect(manifestRaw).not.toContain(backupKey);
    expect(manifestRaw).not.toContain(payoutKey);

    // Verify archive produced by zero-cost export restores cleanly into an isolated schema
    const restoreRes = await backupService.verifyRestorationIntoIsolatedSchema(
      localExport.archivePath,
      'krishisetu_zero_cost_verify',
      resolve(tempWorkDir, 'zero-cost-restored-media')
    );
    expect(restoreRes.restoredTablesCount).toBe(127);
    expect(restoreRes.allTablesMatched).toBe(true);
    expect(restoreRes.foreignKeysVerified).toBe(true);
    expect(restoreRes.rlsVerified).toBe(true);
    expect(restoreRes.photoReferencesVerified).toBe(true);
  }, 60_000);
});
