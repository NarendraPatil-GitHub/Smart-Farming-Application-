import 'reflect-metadata';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  BACKUP_TABLES_IN_FK_ORDER,
  BackupRecoveryService,
} from '../../src/backend/foundation/database/backup-recovery.service';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';

const SAMPLE_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n',
  'utf8'
);
const SAMPLE_PDF_BASE64 = SAMPLE_PDF_BYTES.toString('base64');

const DECOY_DISK_BYTES = Buffer.from(
  'EPHEMERAL_DISK_FALLBACK_MUST_NEVER_BE_READ',
  'utf8'
);
const DECOY_DISK_SHA256 = createHash('sha256')
  .update(DECOY_DISK_BYTES)
  .digest('hex');

const TEST_BACKUP_KEY =
  'hex:11223344556677889900aabbccddeeff00112233445566778899aabbccddeeff';
const TEST_PAYOUT_KEY =
  'hex:ffeeddccbbaa99887766554433221100ffeeddccbbaa99887766554433221100';

const SUB_A_ID = 'aaaa8888-1111-4111-8111-111111111111';
const SUB_ENT_A_ID = 'aaaa9999-1111-4111-8111-111111111111';
const SETTLEMENT_REPORT_ID = 'cccc1111-1111-4111-8111-111111111111';
const ORPHAN_ACTIVITY_ID = 'dddd1111-1111-4111-8111-111111111111';
const ORPHAN_TENANT_ID = 'dddd2222-2222-4222-8222-222222222222';
const ORPHAN_FARM_ID = 'dddd3333-3333-4333-8333-333333333333';
const ORPHAN_PARCEL_ID = 'dddd3334-3333-4333-8333-333333333334';
const ORPHAN_PLOT_ID = 'dddd4444-4444-4444-8444-444444444444';
const ORPHAN_CYCLE_ID = 'dddd5555-5555-4555-8555-555555555555';
const MISSING_CERT_DOC_ID = 'eeee1111-1111-4111-8111-111111111111';

function reEncryptPayloadForTest(
  envelope: Record<string, unknown>,
  modifiedPayload: Record<string, unknown>,
  rawKeyHex: string
): string {
  const plaintextJson = JSON.stringify(modifiedPayload);
  const unencryptedPayloadSha256 = createHash('sha256')
    .update(plaintextJson, 'utf8')
    .digest('hex');
  const compressed = gzipSync(Buffer.from(plaintextJson, 'utf8'));
  const key = createHash('sha256')
    .update(
      Buffer.concat([
        Buffer.from('krishisetu-backup-aes256gcm:', 'utf8'),
        Buffer.from(rawKeyHex.replace(/^hex:/i, ''), 'hex'),
      ])
    )
    .digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify(
    {
      ...envelope,
      ivHex: iv.toString('hex'),
      authTagHex: authTag.toString('hex'),
      unencryptedPayloadSha256,
      compressedCiphertextBase64: encrypted.toString('base64'),
    },
    null,
    2
  );
}

/**
 * GC-05.3 Critical Backup & Restore Hardening Suite
 *
 * Strictly isolated against ephemeral in-memory PGLite + mock/pinned Pool wrappers.
 * Never connects to or mutates live Cloud SQL.
 */
describe('GC-05.3 — Critical Backup & Restore Hardening (Isolated PGLite)', () => {
  let app: INestApplication;
  let apiClient: KrishiSetuApiClient;
  let dbService: DatabaseFoundationService;
  let backupService: BackupRecoveryService;
  let tempRootDir: string;

  let tenantASession: ActiveFarmerSession;
  let tenantBSession: ActiveFarmerSession;
  let tenantCSession: ActiveFarmerSession;
  let nullBlobKey = '';
  let missingBlobKey = '';

  const savedEnv: Record<string, string | undefined> = {};
  const trackedEnvKeys = [
    'BACKUP_ENCRYPTION_KEY',
    'FINANCE_PAYOUT_ENCRYPTION_KEY',
    'BACKUP_REQUIRE_EXPLICIT_KEY',
    'DB_ENGINE_MODE',
    'SQL_HOST',
    'DB_BACKUP_URL',
    'BACKUP_SQL_HOST',
    'BACKUP_SQL_USER',
    'BACKUP_SQL_PASSWORD',
  ];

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
    for (const k of trackedEnvKeys) {
      savedEnv[k] = process.env[k];
    }
    delete process.env.SQL_HOST;
    delete process.env.DB_BACKUP_URL;
    delete process.env.BACKUP_SQL_HOST;
    delete process.env.BACKUP_SQL_USER;
    delete process.env.BACKUP_SQL_PASSWORD;
    process.env.BACKUP_ENCRYPTION_KEY = TEST_BACKUP_KEY;
    process.env.FINANCE_PAYOUT_ENCRYPTION_KEY = TEST_PAYOUT_KEY;
    process.env.BACKUP_REQUIRE_EXPLICIT_KEY = 'true';

    tempRootDir = resolve(tmpdir(), `krishisetu-gc05-hardening-${Date.now()}`);
    mkdirSync(tempRootDir, { recursive: true, mode: 0o700 });

    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: 'memory://',
      LOCAL_STORAGE_PERSIST_DIR: resolve(tempRootDir, 'storage'),
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      BACKUP_IN_PROCESS_TIMER_ENABLED: 'false',
      BACKUP_SCHEDULE_ENABLED: 'false',
      BACKUP_REQUIRE_EXPLICIT_KEY: 'true',
    });
    await app.init();
    const httpServer = await app.listen(0, '127.0.0.1');
    const httpAddr = httpServer.address() as AddressInfo;
    apiClient = new KrishiSetuApiClient(`http://127.0.0.1:${httpAddr.port}`);

    dbService = app.get(DatabaseFoundationService);
    backupService = app.get(BackupRecoveryService);

    // 1. Seed 3 real tenants + farms + verified binary certification doc via real HTTP API
    tenantASession = await bootstrapUser('+919820077101', 'Hardening Farmer A');
    tenantBSession = await bootstrapUser('+919820077102', 'Hardening Farmer B');
    tenantCSession = await bootstrapUser('+919820077103', 'Hardening Farmer C');

    const farmA = await apiClient.createFarm(tenantASession, {
      farmName: 'Alpha Orchard',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      declaredAreaHectares: 3.2,
    });
    await apiClient.createFarm(tenantBSession, {
      farmName: 'Beta Vineyard',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Baramati',
      villageName: 'Baramati',
      declaredAreaHectares: 2.1,
    });

    await apiClient.uploadCertificationDocument(tenantASession, {
      farmId: farmA.farmId,
      documentCategory: 'ORGANIC_SYSTEM_PLAN',
      documentTitle: 'Verified OSP 2026',
      fileName: 'osp_verified.pdf',
      mimeType: 'application/pdf',
      base64Content: SAMPLE_PDF_BASE64,
    });

    // 2. Seed GC-17 FORCE ROW LEVEL SECURITY records (tenant_subscriptions + subscription_entitlements)
    const planRes = await dbService.queryAsMigrator<{
      plan_id: string;
      version_id: string;
    }>(`
      SELECT p.id AS plan_id, v.id AS version_id
      FROM public.subscription_plans p
      JOIN public.subscription_plan_versions v ON v.plan_id = p.id
      LIMIT 1
    `);
    if (planRes.rows[0]) {
      await dbService.queryAsMigrator(
        `SELECT set_config('app.current_tenant_id', $1, false)`,
        [tenantASession.tenantId]
      );
      await dbService.queryAsMigrator(
        `INSERT INTO public.tenant_subscriptions (
           id, tenant_id, plan_id, plan_version_id, subscription_status, billing_frequency,
           contracted_amount_paise, contracted_currency
         )
         VALUES ($1, $2, $3, $4, 'ACTIVE', 'MONTHLY', 0, 'INR')
         ON CONFLICT DO NOTHING`,
        [
          SUB_A_ID,
          tenantASession.tenantId,
          planRes.rows[0].plan_id,
          planRes.rows[0].version_id,
        ]
      );
      await dbService.queryAsMigrator(
        `INSERT INTO public.subscription_entitlements (
           id, tenant_id, subscription_id, feature_code, entitlement_value, source
         )
         VALUES ($1, $2, $3, 'MAX_FARMS', '{"limit": 5}'::jsonb, 'PLAN_VERSION')
         ON CONFLICT DO NOTHING`,
        [SUB_ENT_A_ID, tenantASession.tenantId, SUB_A_ID]
      );
      await dbService.queryAsMigrator(
        `SELECT set_config('app.current_tenant_id', '', false)`
      );
    }

    // 3. Seed marketplace_provider_settlement_reports row (RLS USING (false))
    await dbService.queryAsMigrator(
      `INSERT INTO public.marketplace_provider_settlement_reports (
         id, report_reference, public_display_id, provider_name, run_mode,
         expected_gross_paise, provider_captured_paise, total_net_settlement_paise
       )
       VALUES ($1, 'RPT-HARDEN-01', 'KS-RPT-HARDEN-01', 'RAZORPAY_SANDBOX', 'MANUAL', 50000, 50000, 49000)
       ON CONFLICT DO NOTHING`,
      [SETTLEMENT_REPORT_ID]
    );

    // 4. Upload 2 additional docs via real API, then simulate:
    //    (a) a storage_object_blobs row whose binary_content is NULL (with decoy file planted on disk)
    //    (b) a document reference whose storage_object_blobs row is missing completely
    const docForNullBlob = await apiClient.uploadCertificationDocument(
      tenantASession,
      {
        farmId: farmA.farmId,
        documentCategory: 'ORGANIC_SYSTEM_PLAN',
        documentTitle: 'Null Binary Doc',
        fileName: 'null-binary-doc.pdf',
        mimeType: 'application/pdf',
        base64Content: DECOY_DISK_BYTES.toString('base64'),
      }
    );
    const docForMissingBlob = await apiClient.uploadCertificationDocument(
      tenantASession,
      {
        farmId: farmA.farmId,
        documentCategory: 'ORGANIC_SYSTEM_PLAN',
        documentTitle: 'Missing Blob Row Doc',
        fileName: 'missing-blob-row.pdf',
        mimeType: 'application/pdf',
        base64Content: Buffer.from('MISSING_BLOB_ROW_TEST', 'utf8').toString(
          'base64'
        ),
      }
    );

    const docKeysRes = await dbService.queryAsMigrator<{
      id: string;
      scoped_object_key: string;
    }>(
      `SELECT id::TEXT AS id, scoped_object_key FROM public.certification_documents WHERE id IN ($1::UUID, $2::UUID)`,
      [docForNullBlob.id, docForMissingBlob.id]
    );
    nullBlobKey =
      docKeysRes.rows.find((r) => r.id === docForNullBlob.id)
        ?.scoped_object_key ?? '';
    missingBlobKey =
      docKeysRes.rows.find((r) => r.id === docForMissingBlob.id)
        ?.scoped_object_key ?? '';

    await dbService.queryAsMigrator(
      `UPDATE public.storage_object_blobs SET binary_content = NULL WHERE scoped_object_key = $1`,
      [nullBlobKey]
    );
    await dbService.queryAsMigrator(
      `DELETE FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
      [missingBlobKey]
    );

    // Plant decoy binary on container disk for nullBlobKey to prove disk fallback is NEVER used!
    const decoyDir = dbService.getResolvedLocalStoragePersistDir();
    if (decoyDir && decoyDir !== 'memory://') {
      mkdirSync(decoyDir, { recursive: true, mode: 0o700 });
      const keyHash = createHash('sha256')
        .update(nullBlobKey, 'utf8')
        .digest('hex');
      writeFileSync(resolve(decoyDir, `${keyHash}.bin`), DECOY_DISK_BYTES);
    }
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempRootDir && existsSync(tempRootDir)) {
      rmSync(tempRootDir, { recursive: true, force: true });
    }
    for (const k of trackedEnvKeys) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
  });

  it('1 & 5. Exports all 118 tables across all tenants including FORCE RLS & settlement reports with zero disk fallback and honest 5-way media counts', async () => {
    const outDir = resolve(tempRootDir, 'export-clean');
    const result = await backupService.exportReadOnlyEncryptedArchiveWithManifest({
      outputDir: outDir,
      backupLabel: 'HARDENING_VERIFY',
      requireExplicitKey: true,
    });

    expect(result.manifest.manifestVersion).toBe(
      'KRISHISETU_ZERO_COST_BACKUP_MANIFEST_V2'
    );
    expect(result.manifest.durableIndependentStorageVerified).toBe(false);
    expect(result.manifest.restoreVerificationStatus).toBe(
      'NOT_YET_VERIFIED_INDEPENDENTLY'
    );

    // Cross-tenant & authoritative reconciliation checks
    expect(result.manifest.tableCoverage.expectedDomainTableCount).toBe(127);
    expect(result.manifest.tableCoverage.exportedDomainTableCount).toBe(127);
    expect(result.manifest.tableCoverage.coverageComplete).toBe(true);
    expect(result.manifest.authoritativeReconciliation.allTablesReconciled).toBe(
      true
    );
    expect(
      result.manifest.authoritativeReconciliation
        .singleTransactionSnapshotVerified
    ).toBe(true);
    expect(result.manifest.relationalIntegrity.exportedTenantCount).toBe(3);
    expect(result.manifest.relationalIntegrity.tableRowCounts.farms).toBe(2);
    expect(
      result.manifest.relationalIntegrity.tableRowCounts
        .marketplace_provider_settlement_reports
    ).toBe(1);
    expect(
      result.manifest.relationalIntegrity.tableRowCounts.tenant_subscriptions
    ).toBeGreaterThanOrEqual(1);
    expect(
      result.manifest.relationalIntegrity.tableRowCounts
        .subscription_entitlements
    ).toBeGreaterThanOrEqual(1);

    // 5-way media coverage + zero ephemeral disk fallback
    const media = result.manifest.mediaCoverage;
    expect(media.diskFallbackUsed).toBe(false);
    expect(media.totalBlobMetadataRows).toBe(2);
    expect(media.blobsWithNonNullBinaryPayload).toBe(1);
    expect(media.blobsWithMissingBinaryPayload).toBe(1);
    expect(media.blobsRecoveredFromAnotherSource).toBe(0);
    expect(media.blobsPermanentlyUnavailable).toBe(1);
    expect(media.backedUpMediaCount).toBe(1);
    expect(media.verifiedPayloadBytes).toBe(SAMPLE_PDF_BYTES.byteLength);
    expect(media.allAvailablePayloadsSha256Verified).toBe(true);
    expect(media.mediaBackupComplete).toBe(false);
    expect(media.missingBinaryBlobs).toHaveLength(1);
    expect(media.missingBinaryBlobs[0]?.scopedObjectKey).toBe(nullBlobKey);

    // All 9 media/document tables audited
    expect(media.mediaTableReferenceCoverage).toHaveLength(9);
    const certDocSummary = media.mediaTableReferenceCoverage.find(
      (t) => t.tableName === 'certification_documents'
    );
    expect(certDocSummary).toBeDefined();
    expect(certDocSummary?.totalReferences).toBe(3);
    expect(certDocSummary?.referencesWithVerifiedBinary).toBe(1);
    expect(certDocSummary?.referencesWithNullBlobBinary).toBe(1);
    expect(certDocSummary?.referencesMissingBlobRow).toBe(1);

    // Verify atomic output files exist with 0o600 and zero lingering .tmp.* files
    const dirFiles = readdirSync(outDir);
    expect(dirFiles.some((f) => f.includes('.tmp.'))).toBe(false);
    expect(existsSync(result.archivePath)).toBe(true);
    expect(existsSync(result.manifestPath)).toBe(true);
    const actualArchiveSha = createHash('sha256')
      .update(readFileSync(result.archivePath))
      .digest('hex');
    expect(actualArchiveSha).toBe(
      result.manifest.relationalIntegrity.encryptedArchiveSha256
    );
    expect(statSync(result.archivePath).mode & 0o777).toBe(0o600);
  });

  it('2. Fails closed with ERR_BACKUP_AUTHORITATIVE_ROLE_REQUIRED when connected as non-authoritative application role (ai_studio_app_user)', async () => {
    const fakeNonAuthPool = {
      connect: async () => ({
        query: async <R = Record<string, unknown>>(
          sql: string
        ): Promise<{ rows: R[]; rowCount: number | null }> => {
          if (sql.includes('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ')) {
            return { rows: [] as R[], rowCount: 0 };
          }
          if (sql.includes('ROLLBACK') || sql.includes('SAVEPOINT')) {
            return { rows: [] as R[], rowCount: 0 };
          }
          if (sql.includes('current_database() AS db_name')) {
            return {
              rows: [
                {
                  db_name: 'cloud_sql_development_database',
                  current_user: 'ai_studio_app_user',
                  rolsuper: false,
                  rolbypassrls: false,
                },
              ] as unknown as R[],
              rowCount: 1,
            };
          }
          if (sql.includes('pg_current_snapshot')) {
            return {
              rows: [{ snapshot_id: '100:100:' }] as unknown as R[],
              rowCount: 1,
            };
          }
          if (sql.includes('pg_catalog.pg_class c') && sql.includes('is_owner')) {
            return {
              rows: BACKUP_TABLES_IN_FK_ORDER.map((tableName) => ({
                table_name: tableName,
                rls_enabled: true,
                rls_forced: false,
                is_owner: false,
              })) as unknown as R[],
              rowCount: BACKUP_TABLES_IN_FK_ORDER.length,
            };
          }
          if (sql.includes('has_export') && sql.includes('has_counts')) {
            return {
              rows: [{ has_export: false, has_counts: false }] as unknown as R[],
              rowCount: 1,
            };
          }
          return { rows: [] as R[], rowCount: 0 };
        },
        release: () => undefined,
      }),
    };

    await expect(
      dbService.exportConsistentFullSnapshotForBackup(
        BACKUP_TABLES_IN_FK_ORDER,
        { poolOverride: fakeNonAuthPool }
      )
    ).rejects.toThrow(/ERR_BACKUP_AUTHORITATIVE_ROLE_REQUIRED/);
  });

  it('3 & 4. Runs all reads inside ONE REPEATABLE READ READ ONLY transaction on ONE pinned PoolClient and fails closed on row-count mismatch', async () => {
    const queryLog: { clientId: string; sql: string }[] = [];
    let connectCount = 0;
    let releaseCount = 0;

    const fakeMismatchPool = {
      connect: async () => {
        connectCount += 1;
        const clientId = `pinned-client-${connectCount}`;
        return {
          query: async <R = Record<string, unknown>>(
            sql: string
          ): Promise<{ rows: R[]; rowCount: number | null }> => {
            queryLog.push({ clientId, sql });
            if (sql.includes('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ')) {
              return { rows: [] as R[], rowCount: 0 };
            }
            if (sql.includes('ROLLBACK') || sql.includes('COMMIT') || sql.includes('SAVEPOINT')) {
              return { rows: [] as R[], rowCount: 0 };
            }
            if (sql.includes('current_database() AS db_name')) {
              return {
                rows: [
                  {
                    db_name: 'cloud_sql_development_database',
                    current_user: 'krishisetu_backup_reader',
                    rolsuper: false,
                    rolbypassrls: false,
                  },
                ] as unknown as R[],
                rowCount: 1,
              };
            }
            if (sql.includes('pg_current_snapshot')) {
              return {
                rows: [{ snapshot_id: '200:200:' }] as unknown as R[],
                rowCount: 1,
              };
            }
            if (sql.includes('pg_catalog.pg_class c') && sql.includes('is_owner')) {
              return {
                rows: [
                  {
                    table_name: 'tenants',
                    rls_enabled: true,
                    rls_forced: false,
                    is_owner: false,
                  },
                ] as unknown as R[],
                rowCount: 1,
              };
            }
            if (sql.includes('has_export') && sql.includes('has_counts')) {
              return {
                rows: [{ has_export: true, has_counts: true }] as unknown as R[],
                rowCount: 1,
              };
            }
            if (
              sql.includes(
                'SELECT table_name, authoritative_count FROM public.app_backup_authoritative_table_counts()'
              )
            ) {
              return {
                rows: [
                  { table_name: 'tenants', authoritative_count: '5' },
                ] as unknown as R[],
                rowCount: 1,
              };
            }
            if (
              sql.includes('SELECT row_json FROM public.app_backup_export_table_rows')
            ) {
              // Deliberately return only 1 row when authoritative count is 5!
              return {
                rows: [
                  { row_json: { id: tenantASession.tenantId, tenant_code: 'T1' } },
                ] as unknown as R[],
                rowCount: 1,
              };
            }
            return { rows: [] as R[], rowCount: 0 };
          },
          release: () => {
            releaseCount += 1;
          },
        };
      },
    };

    await expect(
      dbService.exportConsistentFullSnapshotForBackup(['tenants'], {
        poolOverride: fakeMismatchPool,
      })
    ).rejects.toThrow(/ERR_BACKUP_ROW_COUNT_RECONCILIATION_MISMATCH/);

    expect(connectCount).toBe(1);
    expect(releaseCount).toBe(1);
    expect(new Set(queryLog.map((q) => q.clientId)).size).toBe(1);
    expect(
      queryLog.filter((q) =>
        q.sql.includes(
          'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'
        )
      )
    ).toHaveLength(1);
    expect(queryLog.some((q) => q.sql.includes('ROLLBACK'))).toBe(true);
  });

  it('6. Fails closed with ERR_BACKUP_MEDIA_CHECKSUM_MISMATCH when stored binary payload does not match sha256_checksum', async () => {
    const corruptKey = `krishisetu-media/${tenantASession.tenantId}/docs/corrupted.pdf`;
    await dbService.queryAsMigrator(
      `INSERT INTO public.storage_object_blobs (
         scoped_object_key, tenant_id, bucket_name, bucket_purpose, object_key,
         mime_type, size_bytes, sha256_checksum, etag, binary_content
       )
       VALUES ($1, $2, 'krishisetu-media', 'CERTIFICATION_DOCS', 'docs/corrupted.pdf', 'application/pdf', 10, $3, 'etag-corrupt', decode($4, 'base64'))`,
      [
        corruptKey,
        tenantASession.tenantId,
        '0000000000000000000000000000000000000000000000000000000000000000',
        SAMPLE_PDF_BASE64,
      ]
    );

    const outDir = resolve(tempRootDir, 'export-corrupt-media');
    try {
      await expect(
        backupService.exportReadOnlyEncryptedArchiveWithManifest({
          outputDir: outDir,
          backupLabel: 'CORRUPT_MEDIA_TEST',
          requireExplicitKey: true,
        })
      ).rejects.toThrow(/ERR_BACKUP_MEDIA_CHECKSUM_MISMATCH/);
      if (existsSync(outDir)) {
        expect(readdirSync(outDir)).toHaveLength(0);
      }
    } finally {
      await dbService.queryAsMigrator(
        `DELETE FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
        [corruptKey]
      );
    }
  });

  it('7. Cleans up temp files and leaves zero final archive or manifest when mid-write failure occurs before atomic rename', async () => {
    const outDir = resolve(tempRootDir, 'export-midwrite-fail');
    await expect(
      backupService.exportReadOnlyEncryptedArchiveWithManifest({
        outputDir: outDir,
        backupLabel: 'ATOMIC_FAILURE_TEST',
        requireExplicitKey: true,
        onBeforeAtomicRename: () => {
          throw new Error('SIMULATED_DISK_FULL_BEFORE_RENAME');
        },
      })
    ).rejects.toThrow(/SIMULATED_DISK_FULL_BEFORE_RENAME/);

    expect(existsSync(outDir)).toBe(true);
    expect(readdirSync(outDir)).toHaveLength(0);
  });

  it('8, 9, 10 & 11. Restores with single pinned PoolClient, verifies storage_object_blobs SHA-256, handles historical orphan NOT VALID FKs honestly, enforces PostGIS check, and passes live non-owner cross-tenant RLS denial probe', async () => {
    // Drop FKs on source farm_activities temporarily to seed a genuine historical orphan row
    // (mirroring live Cloud SQL where farm_activities has 2 historical orphan rows).
    const fkRows = await dbService.queryAsMigrator<{ conname: string }>(`
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.farm_activities'::regclass AND contype = 'f'
    `);
    for (const fk of fkRows.rows) {
      await dbService.execAsMigrator(
        `ALTER TABLE public.farm_activities DROP CONSTRAINT "${fk.conname}";`
      );
    }

    await dbService.queryAsMigrator(
      `INSERT INTO public.farm_activities (
         id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id,
         client_activity_id, activity_type, activity_at, activity_date, created_by_user_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'orphan-client-01', 'HARVEST', '2026-11-22T06:00:00Z', '2026-11-22', $7)
       ON CONFLICT DO NOTHING`,
      [
        ORPHAN_ACTIVITY_ID,
        ORPHAN_TENANT_ID,
        ORPHAN_FARM_ID,
        ORPHAN_PARCEL_ID,
        ORPHAN_PLOT_ID,
        ORPHAN_CYCLE_ID,
        tenantASession.userId,
      ]
    );

    const outDir = resolve(tempRootDir, 'export-with-orphan');
    try {
      const exported =
        await backupService.exportReadOnlyEncryptedArchiveWithManifest({
          outputDir: outDir,
          backupLabel: 'ORPHAN_PRESERVE_TEST',
          requireExplicitKey: true,
        });

      // Verify historical orphan exception was captured verbatim
      expect(exported.manifest.integrityExceptions.totalExceptionCount).toBe(1);
      expect(
        exported.manifest.integrityExceptions.historicalOrphanActivitiesCount
      ).toBe(1);
      expect(exported.manifest.integrityExceptions.exceptions[0]?.recordId).toBe(
        ORPHAN_ACTIVITY_ID
      );
      expect(
        exported.manifest.integrityExceptions.exceptions[0]?.missingParents
      ).toEqual({
        tenantMissing: true,
        farmMissing: true,
        plotMissing: true,
        cropCycleMissing: true,
      });

      // Inject an explicit FK constraint on farm_activities into a derived test archive to prove
      // NOT VALID fallback fires ONLY for documented historical orphan exceptions AND sets
      // allForeignKeysValidated = false!
      const decrypted = backupService.decryptAndVerifyArchive(
        exported.archivePath
      );
      const modifiedPayloadWithFk = structuredClone(decrypted.payload);
      if (modifiedPayloadWithFk.schemaDefinition?.tables?.farm_activities) {
        modifiedPayloadWithFk.schemaDefinition.tables.farm_activities = {
          ...modifiedPayloadWithFk.schemaDefinition.tables.farm_activities,
          constraints: [
            ...modifiedPayloadWithFk.schemaDefinition.tables.farm_activities
              .constraints,
            {
              name: 'fk_farm_activities_tenant_hardening_test',
              contype: 'f',
              definition:
                'FOREIGN KEY (tenant_id) REFERENCES public.tenants(id)',
              validated: true,
            },
          ],
        };
      }
      const fkArchivePath = resolve(outDir, 'orphan-with-fk.enc.json');
      writeFileSync(
        fkArchivePath,
        reEncryptPayloadForTest(
          decrypted.envelope as unknown as Record<string, unknown>,
          modifiedPayloadWithFk as unknown as Record<string, unknown>,
          TEST_BACKUP_KEY
        ),
        'utf8'
      );

      // Create a genuine non-owner, non-superuser, NOBYPASSRLS role inside isolated PGLite
      await dbService.execAsMigrator(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'krishisetu_test_rls_probe') THEN
            CREATE ROLE krishisetu_test_rls_probe NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOLOGIN;
          END IF;
        END;
        $$;
      `);

      // Build a pinned-client Pool wrapper around PGLite to verify single-session pinning
      let poolConnects = 0;
      let poolReleases = 0;
      const pinnedQueries: string[] = [];
      const pglitePinnedPool = {
        query: <R = Record<string, unknown>>(sql: string, params?: unknown[]) =>
          dbService.queryAsMigrator<Record<string, unknown>>(sql, params) as Promise<{
            rows: R[];
            rowCount: number | null;
          }>,
        connect: async () => {
          poolConnects += 1;
          return {
            query: <R = Record<string, unknown>>(
              sql: string,
              params?: unknown[]
            ) => {
              pinnedQueries.push(sql);
              return dbService.queryAsMigrator<Record<string, unknown>>(
                sql,
                params
              ) as Promise<{ rows: R[]; rowCount: number | null }>;
            },
            release: () => {
              poolReleases += 1;
            },
          };
        },
      };

      const restoreRes = await backupService.restoreArchiveToExternalDatabasePool({
        pool: pglitePinnedPool,
        archivePath: fkArchivePath,
        targetSchema: 'krishisetu_hardening_dr_verify',
        rlsProbeRoleName: 'krishisetu_test_rls_probe',
      });

      // Single pinned PoolClient verified
      expect(restoreRes.pinnedSingleClientUsed).toBe(true);
      expect(poolConnects).toBe(1);
      expect(poolReleases).toBe(1);
      expect(
        pinnedQueries.some((q) =>
          q.includes('SET search_path TO krishisetu_hardening_dr_verify, public')
        )
      ).toBe(true);

      // All 118 tables + 3 tenants + orphan preserved verbatim
      expect(restoreRes.allTablesMatched).toBe(true);
      expect(restoreRes.restoredTenantCount).toBe(3);

      // NOT VALID FK & historical orphan reporting (NEVER falsely allForeignKeysValidated = true!)
      expect(restoreRes.allForeignKeysValidated).toBe(false);
      expect(restoreRes.foreignKeysVerified).toBe(false);
      expect(restoreRes.foreignKeysVerifiedWithDocumentedExceptions).toBe(true);
      expect(restoreRes.unexpectedOrphanCount).toBe(0);
      expect(restoreRes.documentedHistoricalOrphansCount).toBe(1);
      expect(restoreRes.notValidForeignKeysCount).toBe(1);
      expect(restoreRes.notValidForeignKeys[0]?.constraintName).toBe(
        'fk_farm_activities_tenant_hardening_test'
      );

      // storage_object_blobs restored & read-back SHA-256 verified
      expect(restoreRes.mediaVerification.restoredStorageBlobRows).toBe(2);
      expect(restoreRes.mediaVerification.restoredBlobsWithVerifiedBinary).toBe(1);
      expect(restoreRes.mediaVerification.restoredBlobsWithNullBinary).toBe(1);
      expect(restoreRes.mediaVerification.allRestoredMediaChecksumsVerified).toBe(
        true
      );
      expect(restoreRes.mediaVerification.mediaCoverageVerified).toBe(true);
      expect(restoreRes.mediaVerification.restoredMediaReferencesTotal).toBe(3);
      expect(
        restoreRes.mediaVerification.restoredMediaReferencesWithVerifiedBinary
      ).toBe(1);
      expect(
        restoreRes.mediaVerification.restoredMediaReferencesMissingBinary
      ).toBe(2);

      // Live non-owner, non-superuser, NOBYPASSRLS cross-tenant RLS denial test PASSED
      expect(restoreRes.rlsVerified).toBe(true);
      expect(restoreRes.nullPolicyCount).toBe(0);
      expect(restoreRes.crossTenantRlsDenialTest.executed).toBe(true);
      expect(restoreRes.crossTenantRlsDenialTest.passed).toBe(true);
      expect(restoreRes.crossTenantRlsDenialTest.probeRole).toBe(
        'krishisetu_test_rls_probe'
      );
      expect(restoreRes.crossTenantRlsDenialTest.probeRoleIsNonOwner).toBe(true);
      expect(restoreRes.crossTenantRlsDenialTest.probeRoleIsNonSuperuser).toBe(
        true
      );
      expect(restoreRes.crossTenantRlsDenialTest.probeRoleBypassRls).toBe(false);
      expect(restoreRes.crossTenantRlsDenialTest.zeroRowsWithoutContext).toBe(
        true
      );
      expect(restoreRes.crossTenantRlsDenialTest.ownTenantRowVisible).toBe(true);
      expect(
        restoreRes.crossTenantRlsDenialTest.zeroCrossTenantRowsReturned
      ).toBe(true);
      expect(restoreRes.crossTenantRlsDenialTest.settlementReportsDenied).toBe(
        true
      );

      // Negative test: undocumented FK violation on farm_activities MUST fail closed
      const undocumentedPayload = structuredClone(
        modifiedPayloadWithFk
      ) as Record<string, unknown>;
      undocumentedPayload.integrityExceptions = {
        totalExceptionCount: 0,
        historicalOrphanActivitiesCount: 0,
        exceptions: [],
      };
      const undocumentedArchivePath = resolve(
        outDir,
        'undocumented-orphan-fk.enc.json'
      );
      writeFileSync(
        undocumentedArchivePath,
        reEncryptPayloadForTest(
          decrypted.envelope as unknown as Record<string, unknown>,
          undocumentedPayload,
          TEST_BACKUP_KEY
        ),
        'utf8'
      );

      await expect(
        backupService.restoreArchiveToExternalDatabasePool({
          pool: pglitePinnedPool,
          archivePath: undocumentedArchivePath,
          targetSchema: 'krishisetu_hardening_undoc_fk',
        })
      ).rejects.toThrow(/ERR_RESTORE_UNEXPECTED_FK_VIOLATION/);

      // Negative test: PostGIS required archive into non-PostGIS DB MUST fail closed with clear admin guidance
      const postgisRequiredPayload = structuredClone(
        decrypted.payload
      ) as Record<string, unknown>;
      postgisRequiredPayload.postgisMetadata = { postgisAvailable: true };
      const postgisArchivePath = resolve(outDir, 'postgis-required.enc.json');
      writeFileSync(
        postgisArchivePath,
        reEncryptPayloadForTest(
          decrypted.envelope as unknown as Record<string, unknown>,
          postgisRequiredPayload,
          TEST_BACKUP_KEY
        ),
        'utf8'
      );

      await expect(
        backupService.restoreArchiveToExternalDatabasePool({
          pool: pglitePinnedPool,
          archivePath: postgisArchivePath,
          targetSchema: 'krishisetu_hardening_postgis_missing',
        })
      ).rejects.toThrow(/ERR_RESTORE_POSTGIS_EXTENSION_MISSING/);
    } finally {
      await dbService.queryAsMigrator(
        `DELETE FROM public.farm_activities WHERE id = $1`,
        [ORPHAN_ACTIVITY_ID]
      );
      await dbService.execAsMigrator(
        `DROP SCHEMA IF EXISTS krishisetu_hardening_dr_verify CASCADE;
         DROP SCHEMA IF EXISTS krishisetu_hardening_undoc_fk CASCADE;
         DROP SCHEMA IF EXISTS krishisetu_hardening_postgis_missing CASCADE;`
      );
    }
  }, 30_000);
});
