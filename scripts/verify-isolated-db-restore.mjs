#!/usr/bin/env node
/**
 * GC-05.2 Isolated Recovery Database Restore Verifier (`scripts/verify-isolated-db-restore.mjs`)
 *
 * Connects directly to the isolated recovery database (`krishisetu_recovery_verify_db`) over
 * Cloud SQL Auth Proxy Unix socket as least-privilege non-superuser `krishisetu_restore_verifier_user`
 * and executes full self-contained schema + PostGIS + constraints + indexes + 19-table data restoration
 * from an encrypted backup archive (`RESTORE_ARCHIVE_PATH`), without touching production tables.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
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
  const archivePath = process.env.RESTORE_ARCHIVE_PATH?.trim();
  const targetHost = process.env.RESTORE_SQL_HOST?.trim() || process.env.PGHOST?.trim();
  const targetPort = Number.parseInt(process.env.RESTORE_SQL_PORT || process.env.PGPORT || '5432', 10);
  const targetDb = process.env.RESTORE_SQL_DB_NAME?.trim() || 'krishisetu_recovery_verify_db';
  const targetUser = process.env.RESTORE_SQL_USER?.trim() || 'krishisetu_restore_verifier_user';
  const targetPassword = process.env.RESTORE_SQL_PASSWORD ?? process.env.PGPASSWORD ?? '';
  const targetSchema = process.env.RESTORE_TARGET_SCHEMA?.trim() || 'krishisetu_dr_exercise';

  if (!archivePath) {
    throw new Error('RESTORE_ARCHIVE_PATH is required.');
  }
  if (!targetHost) {
    throw new Error('RESTORE_SQL_HOST (or PGHOST Cloud SQL Auth Proxy Unix socket dir) is required.');
  }
  if (!targetPassword) {
    throw new Error('RESTORE_SQL_PASSWORD (or PGPASSWORD) is required.');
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

  try {
    const result = await runner.backupService.restoreArchiveToExternalDatabasePool({
      pool: externalPool,
      archivePath,
      targetSchema,
    });

    if (result.roleIsSuperuser) {
      throw new Error('SECURITY VIOLATION: Restore verifier role must NOT be a PostgreSQL superuser.');
    }
    if (!result.roleOwnsTargetDatabase) {
      throw new Error(`OWNERSHIP CHECK FAILED: Role ${result.executingRole} does not own ${result.targetDatabase}.`);
    }
    if (!result.allTablesMatched || !result.foreignKeysVerified || !result.postgisGeometryVerified) {
      throw new Error(`RESTORE VERIFICATION FAILED: ${JSON.stringify(result)}`);
    }

    console.log(JSON.stringify({ status: 'ISOLATED_RESTORE_VERIFIED', ...result }, null, 2));
  } finally {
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
