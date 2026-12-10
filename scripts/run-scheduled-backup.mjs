#!/usr/bin/env node
/**
 * GC-05 / GC-05.1 Independent Database & Media Backup Runner (`scripts/run-scheduled-backup.mjs`)
 * Executed by a dedicated Cloud Run Job (`krishisetu-scheduled-backup-job`) triggered by Cloud Scheduler
 * (`krishisetu-backup-scheduler-6h`) independently of the web application instance lifecycle.
 */
import 'reflect-metadata';
import { createFoundationApp } from '../src/backend/foundation/bootstrap.ts';
import { BackupRecoveryService } from '../src/backend/foundation/database/backup-recovery.service.ts';
import { ExternalBackupStorageService } from '../src/backend/foundation/database/external-backup-storage.service.ts';

async function runScheduledBackup() {
  const hasCloudSql = Boolean(
    process.env.SQL_HOST?.trim() || process.env.DB_MIGRATOR_URL?.trim()
  );
  const app = await createFoundationApp({
    NODE_ENV: 'development',
    ADAPTER_MODE: 'local_mock',
    DB_ENGINE_MODE: hasCloudSql ? 'postgres_native' : 'pglite_wasm',
    BACKUP_SCHEDULE_ENABLED: 'false',
  });

  try {
    const backupService = app.get(BackupRecoveryService);
    const externalStorageService = app.get(ExternalBackupStorageService);

    const scheduleSlotKey = process.env.BACKUP_SCHEDULE_SLOT_KEY?.trim() || undefined;
    const jobExecution = await backupService.executeIndependentScheduledBackupJob({
      scheduleSlotKey,
      triggerSource: 'CLOUD_RUN_JOB',
      retentionDays: 30,
      purgeLocalStagingAfterUpload: true,
    });

    let externalRestoreVerify = null;
    if (jobExecution.dbBackupCode && jobExecution.mediaBackupCode) {
      externalRestoreVerify = await backupService.restoreFromExternalStorageAndVerify({
        dbBackupCode: jobExecution.dbBackupCode,
        mediaBackupCode: jobExecution.mediaBackupCode,
        targetSchema: 'krishisetu_cli_restore_verify',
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
    await app.close();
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
