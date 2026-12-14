#!/usr/bin/env node
/**
 * GC-05 / GC-05.1 / GC-05.2 Independent Database & Media Backup Runner (`scripts/run-scheduled-backup.mjs`)
 * - Executed by the dedicated Cloud Run Job (`krishisetu-scheduled-backup-job`) triggered by Cloud Scheduler
 *   (`krishisetu-backup-scheduler-6h`) independently of the web application instance lifecycle.
 * - Uses `createStandaloneBackupRunner` so the backup Job does NOT load `IntegrationsModule` or
 *   `CoreDomainModule` and requires zero SMS, OTP, or web-session configuration.
 * - Works seamlessly under both `node scripts/run-scheduled-backup.mjs` (using pre-built `dist/server-bootstrap.mjs`
 *   or on-the-fly esbuild bundle) and `npm run backup:export` (`tsx scripts/run-scheduled-backup.mjs`).
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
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
    if (existsSync(srcBootstrapPath)) {
      const { build } = await import('esbuild');
      await build({
        entryPoints: [srcBootstrapPath],
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
        outfile: bundledBootstrapPath,
      });
      return import(`${pathToFileURL(bundledBootstrapPath).href}?t=${Date.now()}`);
    }
  }

  return import(pathToFileURL(srcBootstrapPath).href);
}

async function runScheduledBackup() {
  const hasCloudSql = Boolean(
    process.env.SQL_HOST?.trim() || process.env.DB_MIGRATOR_URL?.trim()
  );

  const { createStandaloneBackupRunner } = await loadBootstrapModule();

  const runner = await createStandaloneBackupRunner({
    NODE_ENV: process.env.NODE_ENV?.trim() || 'production',
    DEPLOYMENT_MODE: process.env.DEPLOYMENT_MODE?.trim() || 'SAAS_SHARED',
    ADAPTER_MODE: process.env.ADAPTER_MODE?.trim() || 'cloud_live',
    DB_ENGINE_MODE: hasCloudSql ? 'postgres_native' : 'pglite_wasm',
    BACKUP_IN_PROCESS_TIMER_ENABLED: 'false',
    BACKUP_SCHEDULE_ENABLED: 'false',
  });

  try {
    const { backupService, externalStorageService } = runner;

    const scheduleSlotKey =
      process.env.BACKUP_SCHEDULE_SLOT_KEY?.trim() || undefined;
    const jobExecution =
      await backupService.executeIndependentScheduledBackupJob({
        scheduleSlotKey,
        triggerSource: 'CLOUD_RUN_JOB',
        retentionDays: 30,
        purgeLocalStagingAfterUpload: true,
      });

    const runInlineRestoreVerify =
      (process.env.BACKUP_RUN_INLINE_RESTORE_VERIFY ?? 'false')
        .trim()
        .toLowerCase() === 'true';

    let externalRestoreVerify = null;
    if (
      runInlineRestoreVerify &&
      jobExecution.dbBackupCode &&
      jobExecution.mediaBackupCode
    ) {
      const targetSchema =
        process.env.BACKUP_RESTORE_TARGET_SCHEMA?.trim() ||
        'krishisetu_dr_exercise';
      externalRestoreVerify =
        await backupService.restoreFromExternalStorageAndVerify({
          dbBackupCode: jobExecution.dbBackupCode,
          mediaBackupCode: jobExecution.mediaBackupCode,
          targetSchema,
          targetMediaDir: '/tmp/krishisetu-cli-ext-restored-media',
        });
    }

    const scheduleHealth = await backupService.probeScheduleHealth();
    const externalStorageCost =
      await externalStorageService.getExternalStorageCostAndConfigReport();

    console.log(
      JSON.stringify(
        {
          status: 'SUCCESS',
          executedAtIso: new Date().toISOString(),
          orchestrationMode: 'EXTERNAL_CLOUD_RUN_JOB_AND_CLOUD_SCHEDULER',
          jobExecution,
          externalRestoreVerify,
          scheduleHealth,
          externalStorageCost,
        },
        null,
        2
      )
    );
  } finally {
    await runner.close();
  }
}

runScheduledBackup().catch((err) => {
  console.error(
    JSON.stringify({
      status: 'FAILED',
      executedAtIso: new Date().toISOString(),
      error: err instanceof Error ? err.message : String(err),
    })
  );
  process.exit(1);
});
