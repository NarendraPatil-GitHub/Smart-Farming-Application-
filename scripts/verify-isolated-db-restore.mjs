#!/usr/bin/env node
/**
 * GC-05.2 / GC-05.3 Isolated Recovery Database Restore Verifier (`scripts/verify-isolated-db-restore.mjs`)
 *
 * Connects directly to the isolated recovery database (`krishisetu_recovery_verify_db`) over
 * Cloud SQL Auth Proxy Unix socket as least-privilege non-superuser `krishisetu_restore_verifier_user`
 * and executes full self-contained schema + PostGIS + constraints + indexes + RLS + 99-table
 * (GC-01..GC-16) data restoration without touching any production database or table.
 *
 * Archive source modes:
 *   1. Direct GCS download (default in Cloud Run Job `krishisetu-restore-verify-job`):
 *      Provide `GCS_BACKUP_BUCKET` (plus optional `RESTORE_GCS_OBJECT_NAME` or `RESTORE_BACKUP_CODE`).
 *      Downloads directly from GCS JSON API without querying the production database, verifies
 *      SHA-256, restores into `krishisetu_dr_exercise`, and purges the ephemeral temp file.
 *   2. Local archive path:
 *      Provide `RESTORE_ARCHIVE_PATH` for offline / local DR drills.
 */
import 'reflect-metadata';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Pool } from 'pg';

async function loadBootstrapModule() {
  const distPath = resolve(process.cwd(), 'dist', 'server-bootstrap.mjs');
  const bundledPath = resolve(process.cwd(), 'dist-server', 'bootstrap.mjs');
  const srcPath = resolve(process.cwd(), 'src', 'backend', 'foundation', 'bootstrap.ts');

  if (existsSync(distPath)) {
    const mod = await import(pathToFileURL(distPath).href);
    if (typeof mod.createStandaloneBackupRunner === 'function') return mod;
  }
  if (existsSync(bundledPath)) {
    const mod = await import(pathToFileURL(bundledPath).href);
    if (typeof mod.createStandaloneBackupRunner === 'function') return mod;
  }
  return import(pathToFileURL(srcPath).href);
}

async function main() {
  let archivePath = process.env.RESTORE_ARCHIVE_PATH?.trim() || '';
  const gcsBucket =
    process.env.GCS_BACKUP_BUCKET?.trim() ||
    process.env.GCS_BACKUP_BUCKET_NAME?.trim() ||
    '';
  const gcsObjectName = process.env.RESTORE_GCS_OBJECT_NAME?.trim() || '';
  const backupCodePrefix = process.env.RESTORE_BACKUP_CODE?.trim() || '';
  const targetHost =
    process.env.RESTORE_SQL_HOST?.trim() || process.env.PGHOST?.trim();
  const targetPort = Number.parseInt(
    process.env.RESTORE_SQL_PORT || process.env.PGPORT || '5432',
    10
  );
  const targetDb =
    process.env.RESTORE_SQL_DB_NAME?.trim() || 'krishisetu_recovery_verify_db';
  const targetUser =
    process.env.RESTORE_SQL_USER?.trim() || 'krishisetu_restore_verifier_user';
  const targetPassword =
    process.env.RESTORE_SQL_PASSWORD ?? process.env.PGPASSWORD ?? '';
  const targetSchema =
    process.env.RESTORE_TARGET_SCHEMA?.trim() || 'krishisetu_dr_exercise';
  const adminUser = process.env.RESTORE_ADMIN_USER?.trim() || '';
  const adminPassword = process.env.RESTORE_ADMIN_PASSWORD ?? '';
  const rlsProbeUser = process.env.RESTORE_RLS_TEST_USER?.trim() || '';
  const rlsProbePassword = process.env.RESTORE_RLS_TEST_PASSWORD ?? '';

  if (!archivePath && !gcsBucket) {
    throw new Error(
      'Either RESTORE_ARCHIVE_PATH or GCS_BACKUP_BUCKET must be provided.'
    );
  }
  if (!targetHost) {
    throw new Error(
      'RESTORE_SQL_HOST (or PGHOST Cloud SQL Auth Proxy Unix socket dir) is required.'
    );
  }
  if (!targetPassword) {
    throw new Error('RESTORE_SQL_PASSWORD (or PGPASSWORD) is required.');
  }
  if (
    targetDb === 'cloud_sql_development_database' ||
    targetDb === 'cloud_sql_production_database'
  ) {
    throw new Error(
      `SAFETY BLOCK: RESTORE_SQL_DB_NAME ("${targetDb}") must NEVER point to a production or authoritative Cloud SQL database.`
    );
  }

  // Optional one-time PostGIS admin prerequisite step inside the isolated recovery database ONLY.
  // Immediately closes the admin connection before starting the least-privilege non-superuser restore.
  if (adminUser && adminPassword) {
    const adminPool = new Pool({
      host: targetHost,
      port: targetPort,
      database: targetDb,
      user: adminUser,
      password: adminPassword,
      max: 1,
      connectionTimeoutMillis: 15_000,
    });
    try {
      await adminPool.query(
        'CREATE EXTENSION IF NOT EXISTS postgis SCHEMA public;'
      );
    } finally {
      await adminPool.end();
    }
  }

  const { createStandaloneBackupRunner } = await loadBootstrapModule();
  const runner = await createStandaloneBackupRunner({
    NODE_ENV: 'production',
    DEPLOYMENT_MODE: 'SAAS_SHARED',
    ADAPTER_MODE: 'cloud_live',
    DB_ENGINE_MODE: 'postgres_native',
    SQL_HOST: targetHost,
    SQL_DB_NAME: targetDb,
    SQL_USER: targetUser,
    SQL_PASSWORD: targetPassword,
    BACKUP_IN_PROCESS_TIMER_ENABLED: 'false',
    BACKUP_SCHEDULE_ENABLED: 'false',
    BACKUP_REQUIRE_EXPLICIT_KEY: 'true',
  });

  const externalPool = new Pool({
    host: targetHost,
    port: targetPort,
    database: targetDb,
    user: targetUser,
    password: targetPassword,
    max: 2,
    connectionTimeoutMillis: 15_000,
  });

  const rlsProbePool =
    rlsProbeUser && rlsProbePassword
      ? new Pool({
          host: targetHost,
          port: targetPort,
          database: targetDb,
          user: rlsProbeUser,
          password: rlsProbePassword,
          max: 1,
          connectionTimeoutMillis: 15_000,
        })
      : undefined;

  let ephemeralStagingDir = '';
  let gcsDownloadReceipt = null;

  try {
    if (!archivePath) {
      const downloaded =
        await runner.backupService
          .getExternalStorageService()
          .downloadObjectDirectFromGcs({
            bucketName: gcsBucket,
            objectName: gcsObjectName || undefined,
            backupCodePrefix: backupCodePrefix || undefined,
            prefix: 'database-backups/',
          });

      ephemeralStagingDir = resolve(
        tmpdir(),
        `krishisetu-gcs-restore-${Date.now()}`
      );
      mkdirSync(ephemeralStagingDir, { recursive: true, mode: 0o700 });
      archivePath = resolve(ephemeralStagingDir, 'downloaded-backup.enc.json');
      writeFileSync(archivePath, downloaded.envelopeJson, {
        encoding: 'utf8',
        mode: 0o600,
      });
      gcsDownloadReceipt = {
        gcsBucketName: downloaded.gcsBucketName,
        externalObjectKey: downloaded.externalObjectKey,
        archiveSizeBytes: downloaded.archiveSizeBytes,
        actualEncryptedSha256: downloaded.actualEncryptedSha256,
        downloadedAtIso: downloaded.downloadedAtIso,
      };
    }

    const result =
      await runner.backupService.restoreArchiveToExternalDatabasePool({
        pool: externalPool,
        archivePath,
        targetSchema,
        rlsProbePool,
        rlsProbeRoleName: rlsProbeUser || undefined,
      });

    if (result.roleIsSuperuser) {
      throw new Error(
        'SECURITY VIOLATION: Restore verifier role must NOT be a PostgreSQL superuser.'
      );
    }
    if (!result.roleOwnsTargetDatabase) {
      throw new Error(
        `OWNERSHIP CHECK FAILED: Role ${result.executingRole} does not own ${result.targetDatabase}.`
      );
    }
    if (!result.pinnedSingleClientUsed) {
      throw new Error(
        'SESSION PINNING FAILED: Restore did not execute on a single pinned PoolClient.'
      );
    }
    if (
      !result.allTablesMatched ||
      !result.foreignKeysVerifiedWithDocumentedExceptions ||
      result.unexpectedOrphanCount > 0 ||
      !result.rlsVerified ||
      result.nullPolicyCount > 0 ||
      !result.postgisGeometryVerified ||
      !result.mediaVerification.mediaCoverageVerified ||
      !result.mediaVerification.allRestoredMediaChecksumsVerified
    ) {
      throw new Error(`RESTORE VERIFICATION FAILED: ${JSON.stringify(result)}`);
    }
    if (
      rlsProbePool &&
      (!result.crossTenantRlsDenialTest.executed ||
        !result.crossTenantRlsDenialTest.passed)
    ) {
      throw new Error(
        `CROSS-TENANT RLS DENIAL TEST FAILED: ${JSON.stringify(result.crossTenantRlsDenialTest)}`
      );
    }

    const status = result.allForeignKeysValidated
      ? 'ISOLATED_RESTORE_VERIFIED'
      : 'ISOLATED_RESTORE_VERIFIED_WITH_DOCUMENTED_EXCEPTIONS';

    console.log(
      JSON.stringify(
        {
          status,
          sourceMode: gcsDownloadReceipt
            ? 'DIRECT_GCS_DOWNLOAD'
            : 'LOCAL_ARCHIVE_PATH',
          gcsDownloadReceipt,
          ...result,
        },
        null,
        2
      )
    );
  } finally {
    if (ephemeralStagingDir && existsSync(ephemeralStagingDir)) {
      rmSync(ephemeralStagingDir, { recursive: true, force: true });
    }
    if (rlsProbePool) {
      await rlsProbePool.end();
    }
    await externalPool.end();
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
