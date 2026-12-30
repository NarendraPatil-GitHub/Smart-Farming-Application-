#!/usr/bin/env node
/**
 * GC-05.3 Zero-Additional-Subscription Read-Only Encrypted Local Export CLI
 * (`scripts/export-local-encrypted-backup.mjs`)
 *
 * Designed for FREE-tier / no-paid-billing operation:
 * - Connects strictly read-only (REPEATABLE READ READ ONLY MVCC snapshot) to the authoritative
 *   PostgreSQL database without writing a single row to production tables.
 * - Exports all 118 GC-01..GC-18 business-domain tables in verified FK dependency order plus
 *   all private media/document blobs and schema/RLS/PostGIS definitions.
 * - Encrypts using existing AES-256-GCM implementation with caller-supplied BACKUP_ENCRYPTION_KEY
 *   (strictly required; never invented; rejected if identical to FINANCE_PAYOUT_ENCRYPTION_KEY).
 * - Writes `<backupCode>.enc.json` + `<backupCode>.manifest.json` for owner download and
 *   independent external-drive storage.
 * - Explicitly marks `durableIndependentStorageVerified: false` and
 *   `restoreVerificationStatus: "NOT_YET_VERIFIED_INDEPENDENTLY"`.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function detectTsxRuntime() {
  return (
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    Boolean(process.env.TSX_TSCONFIG_PATH) ||
    Boolean(process.env._?.endsWith('/tsx'))
  );
}

async function loadBootstrapModule() {
  const isTsxRuntime = detectTsxRuntime();
  const distBootstrapPath = resolve(process.cwd(), 'dist', 'server-bootstrap.mjs');
  const bundledBootstrapPath = resolve(process.cwd(), 'dist-server', 'bootstrap.mjs');
  const srcBootstrapPath = resolve(
    process.cwd(),
    'src',
    'backend',
    'foundation',
    'bootstrap.ts'
  );

  if (!isTsxRuntime) {
    if (existsSync(distBootstrapPath)) {
      const mod = await import(pathToFileURL(distBootstrapPath).href);
      if (typeof mod.createStandaloneBackupRunner === 'function') {
        return mod;
      }
    }
    if (existsSync(bundledBootstrapPath)) {
      const mod = await import(pathToFileURL(bundledBootstrapPath).href);
      if (typeof mod.createStandaloneBackupRunner === 'function') {
        return mod;
      }
    }
  }

  return import(pathToFileURL(srcBootstrapPath).href);
}

async function main() {
  if (!process.env.BACKUP_ENCRYPTION_KEY?.trim()) {
    throw new Error(
      'BACKUP_ENCRYPTION_KEY must be provided via environment variable (32-byte hex:/base64: key distinct from FINANCE_PAYOUT_ENCRYPTION_KEY). This tool never invents a production key.'
    );
  }

  const outputDir =
    process.env.LOCAL_BACKUP_OUTPUT_DIR?.trim() ||
    resolve(tmpdir(), 'krishisetu-local-exports');
  const hasCloudSql = Boolean(
    process.env.DB_BACKUP_URL?.trim() ||
      process.env.BACKUP_SQL_HOST?.trim() ||
      process.env.SQL_HOST?.trim() ||
      process.env.DB_MIGRATOR_URL?.trim()
  );

  const { createStandaloneBackupRunner } = await loadBootstrapModule();
  const runner = await createStandaloneBackupRunner({
    NODE_ENV: process.env.NODE_ENV?.trim() || 'production',
    DEPLOYMENT_MODE: process.env.DEPLOYMENT_MODE?.trim() || 'SAAS_SHARED',
    ADAPTER_MODE: process.env.ADAPTER_MODE?.trim() || 'local_mock',
    DB_ENGINE_MODE: hasCloudSql ? 'postgres_native' : 'pglite_wasm',
    BACKUP_IN_PROCESS_TIMER_ENABLED: 'false',
    BACKUP_SCHEDULE_ENABLED: 'false',
    BACKUP_REQUIRE_EXPLICIT_KEY: 'true',
  });

  try {
    const result =
      await runner.backupService.exportReadOnlyEncryptedArchiveWithManifest({
        outputDir,
        backupLabel: process.env.LOCAL_BACKUP_LABEL?.trim() || 'OWNER_EXPORT',
        requireExplicitKey: true,
      });

    console.log(
      JSON.stringify(
        {
          status: 'EXPORTED_LOCAL_ENCRYPTED_ARCHIVE',
          archivePath: result.archivePath,
          manifestPath: result.manifestPath,
          manifest: {
            ...result.manifest,
            authoritativeReconciliation: {
              executingRole:
                result.manifest.authoritativeReconciliation.executingRole,
              roleIsSuperuser:
                result.manifest.authoritativeReconciliation.roleIsSuperuser,
              roleBypassRls:
                result.manifest.authoritativeReconciliation.roleBypassRls,
              accessMechanism:
                result.manifest.authoritativeReconciliation.accessMechanism,
              singleTransactionSnapshotVerified:
                result.manifest.authoritativeReconciliation
                  .singleTransactionSnapshotVerified,
              allTablesReconciled:
                result.manifest.authoritativeReconciliation.allTablesReconciled,
              reconciledTableCount:
                result.manifest.authoritativeReconciliation.reconciledTableCount,
            },
            mediaCoverage: {
              totalBlobMetadataRows:
                result.manifest.mediaCoverage.totalBlobMetadataRows,
              blobsWithNonNullBinaryPayload:
                result.manifest.mediaCoverage.blobsWithNonNullBinaryPayload,
              blobsWithMissingBinaryPayload:
                result.manifest.mediaCoverage.blobsWithMissingBinaryPayload,
              blobsRecoveredFromAnotherSource:
                result.manifest.mediaCoverage.blobsRecoveredFromAnotherSource,
              blobsPermanentlyUnavailable:
                result.manifest.mediaCoverage.blobsPermanentlyUnavailable,
              backedUpMediaCount:
                result.manifest.mediaCoverage.backedUpMediaCount,
              verifiedPayloadBytes:
                result.manifest.mediaCoverage.verifiedPayloadBytes,
              declaredMetadataBytes:
                result.manifest.mediaCoverage.declaredMetadataBytes,
              allAvailablePayloadsSha256Verified:
                result.manifest.mediaCoverage.allAvailablePayloadsSha256Verified,
              mediaBackupComplete:
                result.manifest.mediaCoverage.mediaBackupComplete,
              diskFallbackUsed: result.manifest.mediaCoverage.diskFallbackUsed,
              checksumEntriesCount:
                result.manifest.mediaCoverage.mediaObjectChecksums.length,
              mediaTableReferenceCoverage:
                result.manifest.mediaCoverage.mediaTableReferenceCoverage.map(
                  (t) => ({
                    tableName: t.tableName,
                    totalReferences: t.totalReferences,
                    referencesWithVerifiedBinary:
                      t.referencesWithVerifiedBinary,
                    referencesWithNullBlobBinary:
                      t.referencesWithNullBlobBinary,
                    referencesMissingBlobRow: t.referencesMissingBlobRow,
                  })
                ),
            },
            integrityExceptions: {
              totalExceptionCount:
                result.manifest.integrityExceptions.totalExceptionCount,
              historicalOrphanActivitiesCount:
                result.manifest.integrityExceptions
                  .historicalOrphanActivitiesCount,
            },
          },
        },
        null,
        2
      )
    );
  } finally {
    await runner.close();
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      status: 'FAILED',
      error: err instanceof Error ? err.message : String(err),
    })
  );
  process.exit(1);
});
