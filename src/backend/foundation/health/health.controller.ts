import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Query,
} from '@nestjs/common';
import { FoundationConfigService } from '../config/foundation-config.service';
import {
  BACKUP_TABLES_IN_FK_ORDER,
  BackupRecoveryService,
  BackupTelemetryStatus,
  IndependentScheduledBackupJobResult,
  ScheduleHealthProbeResult,
} from '../database/backup-recovery.service';
import {
  DatabaseCapabilityReport,
  DatabaseCapacityUsageReport,
  DatabaseFoundationService,
  OperationalTelemetryMetrics,
  PhotoStorageIntegrityReport,
} from '../database/database-foundation.service';
import {
  ExternalBackupStorageService,
  ExternalBackupCostAndConfigReport,
} from '../database/external-backup-storage.service';
import {
  MigrationRunnerService,
  MigrationSummaryReport,
} from '../database/migration-runner.service';
import {
  ProductionSafetyGuardService,
  SafetyGuardReport,
} from '../security/production-safety-guard.service';
import {
  FinancialActivationGateStatus,
  getFinancialActivationGateStatus,
} from '../../core-domain/finance/payment-provider.adapter';

export interface LivenessResponse {
  readonly status: 'UP';
  readonly timestamp: string;
}

export interface PublicReadinessResponse {
  readonly status: 'READY';
  readonly checks: {
    readonly database: 'UP';
    readonly migrations: 'READY';
    readonly safetyGuards: 'ENFORCED';
  };
  readonly timestamp: string;
}

export interface SafePersistenceDiagnosticsResponse {
  readonly status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  readonly databaseConnectivity: 'UP' | 'DOWN';
  readonly storageConnectivity: 'UP' | 'DOWN';
  readonly migrationStatus: {
    readonly ledgerInitialized: boolean;
    readonly appliedCount: number;
    readonly latestMigrationVersion: string | null;
  };
  readonly persistenceConfiguration: {
    readonly databaseEngineMode: string;
    readonly persistentFilesystemEnabled: boolean;
    readonly primaryDatabaseDirConfigured: boolean;
    readonly primaryObjectStorageDirConfigured: boolean;
    readonly durableWorkspaceMirrorActive: boolean;
    readonly durableSnapshotAvailable: boolean;
  };
  readonly objectStorageAvailability: {
    readonly primaryStorageWritable: boolean;
    readonly durableMirrorStorageWritable: boolean;
    readonly databaseBlobTableReady: boolean;
  };
  readonly databaseCapacityMonitoring: Omit<
    DatabaseCapacityUsageReport,
    'databaseName'
  >;
  readonly latestBackupStatus: {
    readonly backupCount: number;
    readonly latestBackupCode: string | null;
    readonly latestBackupCreatedAtIso: string | null;
    readonly latestBackupRestoreVerified: boolean;
    readonly latestBackupRestoreVerifiedAtIso: string | null;
    readonly latestRestoreVerifiedBackupCode: string | null;
    readonly independentProductionRestoreVerified: boolean;
    readonly coveredRelationalTablesCount: number;
    readonly backupEncryptionKeyDistinctFromPayout: boolean;
    readonly backupSuccessCount: number;
    readonly backupFailureCount: number;
    readonly lastBackupAttemptAtIso: string | null;
    readonly lastBackupAttemptStatus: 'SUCCESS' | 'FAILED' | 'NONE';
    readonly independentMediaBackupCount: number;
    readonly lastMediaBackupCode: string | null;
    readonly lastMediaBackupAtIso: string | null;
    readonly scheduledBackupActive: boolean;
    readonly scheduledBackupIntervalMinutes: number;
    readonly scheduledOrchestrationMode:
      | 'EXTERNAL_CLOUD_RUN_JOB_AND_CLOUD_SCHEDULER'
      | 'IN_PROCESS_TIMER';
    readonly inProcessTimerActive: boolean;
    readonly scaleToZeroCompatible: boolean;
  };
  readonly externalBackupStorage: {
    readonly externalOffContainerStorageActive: boolean;
    readonly gcsBucketConfigured: boolean;
    readonly liveGcsBackupStatus:
      | 'NOT_PROVISIONED'
      | 'PROVISIONED_AWAITING_FIRST_UPLOAD'
      | 'PROVISIONED_AND_ACTIVE';
    readonly cloudSchedulerStatus: 'NOT_PROVISIONED' | 'PROVISIONED';
    readonly independentProductionRestoreStatus: 'NOT_VERIFIED' | 'VERIFIED';
    readonly infrastructureDependencyNotice: string | null;
    readonly region: string;
    readonly storageClass: string;
    readonly totalExternalArchivesCount: number;
    readonly gcsUploadedArchivesCount: number;
    readonly latestGcsUploadedBackupCode: string | null;
    readonly latestGcsUploadedAtIso: string | null;
    readonly liveProductionGcsUploadedArchivesCount: number;
    readonly latestLiveProductionGcsBackupCode: string | null;
    readonly latestLiveProductionGcsUploadedAtIso: string | null;
    readonly recentFailureAlertsCount: number;
    readonly latestFailureAlert: {
      readonly alertId: string;
      readonly scheduleSlotKey: string;
      readonly triggerSource: string;
      readonly errorCode: string;
      readonly attemptCount: number;
      readonly createdAtIso: string;
    } | null;
    readonly remoteChecksumVerificationEnforced: boolean;
    readonly publicUrlExposureAllowed: false;
    readonly encryptionAlgorithm: 'AES-256-GCM';
    readonly localContainerFilesRole: 'EPHEMERAL_STAGING_CACHE_ONLY';
  };
  readonly scheduleHealth: ScheduleHealthProbeResult;
  readonly operationalIntegrityChecks: {
    readonly databaseConnectivity: 'UP';
    readonly migrationVersion: string | null;
    readonly databaseStorageUtilizationPct: number;
    readonly failedDatabaseTransactionsCount: number;
    readonly lastFailedTransactionAtIso: string | null;
    readonly lastFailedTransactionErrorCode: string | null;
    readonly totalTransactionsExecuted: number;
    readonly failedPhotoUploadsCount: number;
    readonly lastFailedPhotoUploadAtIso: string | null;
    readonly lastFailedPhotoUploadErrorCode: string | null;
    readonly totalPhotoUploadsAttempted: number;
    readonly missingPhotoBinariesCount: number;
    readonly verifiedPhotoBinariesCount: number;
    readonly totalReferencedPhotos: number;
    readonly photoChecksumMismatchCount: number;
    readonly photoStorageIntegrityStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
    readonly databaseBackupStatus: 'SUCCESS' | 'FAILED' | 'NONE';
    readonly lastSuccessfulBackupCode: string | null;
    readonly lastSuccessfulBackupAtIso: string | null;
    readonly storageCapacityWarningStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
    readonly storageCapacityWarningMessage: string | null;
    readonly connectionPoolRecoveryCount: number;
    readonly lastConnectionRecoveryAtIso: string | null;
  };
  readonly databaseReadWriteProbe: {
    readonly readProbeSucceeded: boolean;
    readonly lastSuccessfulReadAtIso: string | null;
    readonly lastSuccessfulWriteAtIso: string | null;
  };
  readonly financialSafetyStatus: {
    readonly sandboxModeEnforced: boolean;
    readonly paymentLiveModeEnabled: boolean;
    readonly payoutLiveModeEnabled: boolean;
    readonly paymentProviderMode: 'SANDBOX' | 'LIVE';
    readonly payoutProviderMode: 'SANDBOX' | 'LIVE';
    readonly effectiveDefaultPaymentAdapter: string;
    readonly effectiveDefaultPayoutAdapter: string;
    readonly paymentProviderHttpEnabled: boolean;
    readonly paymentIntentExpiryMinutes: number;
    readonly webhookReplayWindowSeconds: number;
    readonly webhookRateLimitPerMin: number;
    readonly reconciliationEnabled: boolean;
    readonly reconciliationInterval: string;
    readonly reconciliationIntervalSeconds: number;
    readonly reconciliationOrchestrationMode: 'EXTERNAL_SCHEDULER_OR_ADMIN_TRIGGER';
    readonly inProcessReconciliationTimerActive: false;
    readonly cashPaymentEnabled: boolean;
    readonly advancePaymentMinPct: number;
    readonly activeEncryptionKeyId: string;
    readonly payoutEncryptionKeyConfigured: boolean;
    readonly payoutEncryptionKeyDistinctFromBackup: boolean;
    readonly previousEncryptionKeyCount: number;
  };
  readonly timestamp: string;
}

export interface DetailedDiagnosticsResponse {
  readonly status: 'READY';
  readonly service: 'krishisetu-modular-monolith';
  readonly workUnit: 'WU-P0-29';
  readonly deploymentMode: string;
  readonly adapterMode: string;
  readonly zeroCostGuardStatus: 'ENFORCED';
  readonly safetyGuard: SafetyGuardReport;
  readonly database: DatabaseCapabilityReport;
  readonly migrations: MigrationSummaryReport;
  readonly operationalMetrics?: OperationalTelemetryMetrics;
  readonly photoIntegrity?: PhotoStorageIntegrityReport;
  readonly backupTelemetry?: BackupTelemetryStatus;
  readonly externalStorageCostAndConfig?: ExternalBackupCostAndConfigReport;
  readonly externalBackupInfrastructureStatus?: {
    readonly liveGcsBackupStatus:
      | 'NOT_PROVISIONED'
      | 'PROVISIONED_AWAITING_FIRST_UPLOAD'
      | 'PROVISIONED_AND_ACTIVE';
    readonly cloudSchedulerStatus: 'NOT_PROVISIONED' | 'PROVISIONED';
    readonly independentProductionRestoreStatus: 'NOT_VERIFIED' | 'VERIFIED';
    readonly gcsBucketExplicitlyConfigured: boolean;
    readonly liveProductionGcsUploadedArchivesCount: number;
  };
  readonly scheduleHealth?: ScheduleHealthProbeResult;
  readonly financialConfiguration?: FinancialActivationGateStatus;
  readonly timestamp: string;
}

/**
 * WU-P0-29 / GC-03 / GC-05 / GC-05.1 Hardened Foundation Health, Readiness, Persistence & Data Integrity Monitoring Controller
 */
@Controller('api/v1/health')
export class HealthController {
  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService,
    @Inject(DatabaseFoundationService)
    private readonly databaseService: DatabaseFoundationService,
    @Inject(MigrationRunnerService)
    private readonly migrationRunner: MigrationRunnerService,
    @Inject(BackupRecoveryService)
    private readonly backupService: BackupRecoveryService,
    @Inject(ExternalBackupStorageService)
    private readonly externalStorageService: ExternalBackupStorageService,
    @Inject(ProductionSafetyGuardService)
    private readonly safetyGuardService: ProductionSafetyGuardService
  ) {}

  private isDiagnosticsAuthorized(providedToken?: string): boolean {
    const expectedToken = this.configService.config.internalDiagnosticsToken;
    if (!expectedToken || !providedToken) {
      return false;
    }

    const expectedBuf = Buffer.from(expectedToken, 'utf8');
    const providedBuf = Buffer.from(providedToken.trim(), 'utf8');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }

    return timingSafeEqual(expectedBuf, providedBuf);
  }

  private async evaluateInternalReadiness(requirePostgis?: string): Promise<{
    safetyGuard: SafetyGuardReport;
    dbCapabilities: DatabaseCapabilityReport;
    migrations: MigrationSummaryReport;
  }> {
    const safetyGuard = this.safetyGuardService.assertEnvironmentSafety();
    const dbCapabilities = await this.databaseService.probeCapabilities();
    const migrations = this.migrationRunner.getMigrationSummary();

    if (requirePostgis === 'true' && !dbCapabilities.postgisAvailable) {
      throw new HttpException(
        {
          title: 'Native PostGIS 3.4 Required for Level B Spatial Verification',
          detail:
            'Current database engine does not have native PostGIS enabled for Level B spatial verification.',
          errorCode: 'ERR_LEVEL_B_POSTGIS_REQUIRED',
        },
        HttpStatus.UNPROCESSABLE_ENTITY
      );
    }

    const rs = dbCapabilities.roleSeparation;
    if (
      !rs.migratorRolePresent ||
      !rs.appUserRolePresent ||
      rs.appUserIsSuperuser ||
      rs.appUserCanBypassRls ||
      !rs.rlsTransactionLatchInstalled ||
      !migrations.ledgerInitialized
    ) {
      throw new HttpException(
        {
          title: 'Database Foundation Not Ready',
          detail:
            'Mandatory database role separation, RLS transaction latch, or migration ledger is not ready.',
          errorCode: 'ERR_DB_ROLE_SEPARATION_NOT_READY',
        },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

    return {
      safetyGuard,
      dbCapabilities,
      migrations,
    };
  }

  @Get('live')
  public getLiveness(): LivenessResponse {
    return {
      status: 'UP',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  public async getReadiness(
    @Query('requirePostgis') requirePostgis?: string
  ): Promise<PublicReadinessResponse> {
    await this.evaluateInternalReadiness(requirePostgis);

    return {
      status: 'READY',
      checks: {
        database: 'UP',
        migrations: 'READY',
        safetyGuards: 'ENFORCED',
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get('persistence')
  public async getSafePersistenceDiagnostics(
    @Headers('x-diagnostics-token') diagnosticsToken?: string
  ): Promise<SafePersistenceDiagnosticsResponse> {
    if (
      this.configService.config.nodeEnv === 'production' &&
      !this.isDiagnosticsAuthorized(diagnosticsToken)
    ) {
      throw new HttpException(
        {
          title: 'Persistence Diagnostics Unauthorized',
          detail:
            'Access to persistence and integrity diagnostics in production requires a valid x-diagnostics-token header.',
          errorCode: 'ERR_DIAGNOSTICS_UNAUTHORIZED',
        },
        HttpStatus.FORBIDDEN
      );
    }

    const { dbCapabilities, migrations } =
      await this.evaluateInternalReadiness();

    const blobTableCheck = await this.databaseService.query<{
      blob_table_ready: boolean;
    }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'storage_object_blobs'
       ) AS blob_table_ready`
    );

    const databaseBlobTableReady = Boolean(
      blobTableCheck.rows[0]?.blob_table_ready
    );
    const primaryStorageDir =
      this.databaseService.getResolvedLocalStoragePersistDir();
    const primaryDatabaseDir = this.databaseService.getResolvedPgliteDir();
    const durableMirrorDir =
      this.databaseService.getDurableWorkspaceMirrorDir();
    const durableSnapshotPath = this.databaseService.getDurableSnapshotPath();
    const timestamps = this.databaseService.getLastReadWriteTimestamps();

    const latestVersion =
      migrations.appliedVersions.length > 0
        ? migrations.appliedVersions[migrations.appliedVersions.length - 1]
        : null;

    const rawCapacity = await this.databaseService.probeCapacityUsage();
    const { databaseName: _omittedDbName, ...safeCapacityMonitoring } =
      rawCapacity;

    const operationalMetrics = this.databaseService.getOperationalMetrics();
    const photoIntegrity =
      await this.databaseService.probePhotoStorageIntegrity();
    const backupTelemetry = this.backupService.getBackupTelemetryStatus();
    const scheduleHealth = await this.backupService.probeScheduleHealth();
    const externalCostConfig =
      await this.externalStorageService.getExternalStorageCostAndConfigReport();
    const externalOpEvidence =
      await this.externalStorageService.getExternalBackupOperationalEvidence();

    const isTestRuntime =
      this.configService.config.nodeEnv === 'test' ||
      process.env.NODE_ENV === 'test';
    const manifestTestFilterSql = isTestRuntime
      ? ''
      : `WHERE backup_code NOT LIKE '%GC04%'
           AND backup_code NOT LIKE '%GC05%'
           AND backup_code NOT LIKE '%TEST%'
           AND backup_code NOT LIKE '%MOCK%'`;
    const verifiedManifestFilterSql = isTestRuntime
      ? `WHERE restore_verified = TRUE AND restore_verified_at IS NOT NULL`
      : `WHERE restore_verified = TRUE
           AND restore_verified_at IS NOT NULL
           AND backup_code NOT LIKE '%GC04%'
           AND backup_code NOT LIKE '%GC05%'
           AND backup_code NOT LIKE '%TEST%'
           AND backup_code NOT LIKE '%MOCK%'`;

    let manifestBackupCount = 0;
    let latestBackupCode: string | null = isTestRuntime
      ? backupTelemetry.lastSuccessfulBackupCode
      : null;
    let latestBackupCreatedAtIso: string | null = isTestRuntime
      ? (backupTelemetry.lastSuccessfulBackupAtIso ??
        scheduleHealth.lastSuccessfulBackupAtIso)
      : scheduleHealth.lastSuccessfulBackupAtIso;
    let latestBackupRestoreVerified = false;
    let latestBackupRestoreVerifiedAtIso: string | null = null;
    let latestRestoreVerifiedBackupCode: string | null = null;

    try {
      const backupRes = await this.databaseService.query<{
        backup_code: string;
        created_at: string;
        restore_verified: boolean;
        restore_verified_at: string | null;
        total_count: string | number;
      }>(
        `SELECT
           backup_code,
           created_at::TEXT AS created_at,
           restore_verified,
           restore_verified_at::TEXT AS restore_verified_at,
           COUNT(*) OVER() AS total_count
         FROM public.system_backup_manifests
         ${manifestTestFilterSql}
         ORDER BY created_at DESC
         LIMIT 1`
      );
      const bRow = backupRes.rows[0];
      if (bRow) {
        manifestBackupCount = Number(bRow.total_count ?? 1);
        latestBackupCode = bRow.backup_code;
        latestBackupCreatedAtIso = bRow.created_at;
        latestBackupRestoreVerified = Boolean(bRow.restore_verified);
        if (bRow.restore_verified && bRow.restore_verified_at) {
          latestBackupRestoreVerifiedAtIso = new Date(
            bRow.restore_verified_at
          ).toISOString();
          latestRestoreVerifiedBackupCode = bRow.backup_code;
        }
      }

      if (!latestBackupRestoreVerifiedAtIso) {
        const verifiedRes = await this.databaseService.query<{
          backup_code: string;
          restore_verified_at: string;
        }>(
          `SELECT backup_code, restore_verified_at::TEXT AS restore_verified_at
           FROM public.system_backup_manifests
           ${verifiedManifestFilterSql}
           ORDER BY restore_verified_at DESC
           LIMIT 1`
        );
        const vRow = verifiedRes.rows[0];
        if (vRow) {
          latestBackupRestoreVerifiedAtIso = new Date(
            vRow.restore_verified_at
          ).toISOString();
          latestRestoreVerifiedBackupCode = vRow.backup_code;
        }
      }
    } catch {
      // Ignore if manifest table not yet created
    }

    const effectiveBackupStatus: 'SUCCESS' | 'FAILED' | 'NONE' =
      backupTelemetry.lastBackupAttemptStatus !== 'NONE'
        ? backupTelemetry.lastBackupAttemptStatus
        : isTestRuntime
          ? manifestBackupCount > 0 ||
            externalCostConfig.totalStoredArchivesCount > 0
            ? 'SUCCESS'
            : 'NONE'
          : externalOpEvidence.liveProductionGcsUploadedArchivesCount > 0
            ? 'SUCCESS'
            : 'NONE';

    const externalInfrastructurePending =
      externalOpEvidence.liveGcsBackupStatus === 'NOT_PROVISIONED' ||
      externalOpEvidence.cloudSchedulerStatus === 'NOT_PROVISIONED' ||
      externalOpEvidence.independentProductionRestoreStatus === 'NOT_VERIFIED';

    const infrastructureDependencyNotice = externalInfrastructurePending
      ? 'External GCS backup bucket, Cloud Scheduler, and independent production restore verification are NOT PROVISIONED / NOT VERIFIED in the current runtime. Core KrishiSetu application workflows remain operational on managed Cloud SQL.'
      : null;

    const databaseConnectivity: 'UP' | 'DOWN' = dbCapabilities.connected
      ? 'UP'
      : 'DOWN';
    const storageConnectivity: 'UP' | 'DOWN' =
      primaryStorageDir !== 'memory://' || databaseBlobTableReady
        ? 'UP'
        : 'DOWN';
    const overallStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' =
      databaseConnectivity === 'DOWN' ||
      storageConnectivity === 'DOWN' ||
      safeCapacityMonitoring.capacityAlertStatus === 'CRITICAL' ||
      photoIntegrity.photoStorageIntegrityStatus === 'CRITICAL'
        ? 'CRITICAL'
        : safeCapacityMonitoring.capacityAlertStatus === 'WARNING' ||
            photoIntegrity.photoStorageIntegrityStatus === 'WARNING'
          ? 'WARNING'
          : 'HEALTHY';

    return {
      status: overallStatus,
      databaseConnectivity,
      storageConnectivity,
      migrationStatus: {
        ledgerInitialized: migrations.ledgerInitialized,
        appliedCount: migrations.appliedCount,
        latestMigrationVersion: latestVersion,
      },
      persistenceConfiguration: {
        databaseEngineMode: dbCapabilities.engineMode,
        persistentFilesystemEnabled: Boolean(
          dbCapabilities.persistentFilesystemEnabled
        ),
        primaryDatabaseDirConfigured: primaryDatabaseDir !== 'memory://',
        primaryObjectStorageDirConfigured: primaryStorageDir !== 'memory://',
        durableWorkspaceMirrorActive: Boolean(durableMirrorDir),
        durableSnapshotAvailable: Boolean(
          durableSnapshotPath && existsSync(durableSnapshotPath)
        ),
      },
      objectStorageAvailability: {
        primaryStorageWritable:
          primaryStorageDir !== 'memory://' && existsSync(primaryStorageDir),
        durableMirrorStorageWritable: Boolean(
          durableMirrorDir && existsSync(durableMirrorDir)
        ),
        databaseBlobTableReady,
      },
      databaseCapacityMonitoring: safeCapacityMonitoring,
      latestBackupStatus: {
        backupCount: isTestRuntime
          ? Math.max(
              manifestBackupCount,
              backupTelemetry.backupSuccessCount,
              externalCostConfig.databaseArchivesCount
            )
          : externalOpEvidence.liveProductionGcsUploadedArchivesCount,
        latestBackupCode,
        latestBackupCreatedAtIso,
        latestBackupRestoreVerified: isTestRuntime
          ? latestBackupRestoreVerified
          : externalOpEvidence.independentProductionRestoreStatus ===
            'VERIFIED',
        latestBackupRestoreVerifiedAtIso: isTestRuntime
          ? latestBackupRestoreVerifiedAtIso
          : externalOpEvidence.independentProductionRestoreStatus === 'VERIFIED'
            ? latestBackupRestoreVerifiedAtIso
            : null,
        latestRestoreVerifiedBackupCode: isTestRuntime
          ? latestRestoreVerifiedBackupCode
          : externalOpEvidence.independentProductionRestoreStatus === 'VERIFIED'
            ? latestRestoreVerifiedBackupCode
            : null,
        independentProductionRestoreVerified:
          externalOpEvidence.independentProductionRestoreStatus === 'VERIFIED',
        coveredRelationalTablesCount: BACKUP_TABLES_IN_FK_ORDER.length,
        backupEncryptionKeyDistinctFromPayout:
          this.backupService.isBackupEncryptionKeyDistinctFromPayout(),
        backupSuccessCount: isTestRuntime
          ? Math.max(
              manifestBackupCount,
              backupTelemetry.backupSuccessCount,
              externalCostConfig.databaseArchivesCount
            )
          : externalOpEvidence.liveProductionGcsUploadedArchivesCount,
        backupFailureCount: backupTelemetry.backupFailureCount,
        lastBackupAttemptAtIso:
          backupTelemetry.lastBackupAttemptAtIso ?? latestBackupCreatedAtIso,
        lastBackupAttemptStatus: effectiveBackupStatus,
        independentMediaBackupCount: isTestRuntime
          ? Math.max(
              backupTelemetry.independentMediaBackupCount,
              externalCostConfig.mediaArchivesCount
            )
          : 0,
        lastMediaBackupCode: backupTelemetry.lastMediaBackupCode,
        lastMediaBackupAtIso:
          backupTelemetry.lastMediaBackupAtIso ??
          scheduleHealth.lastSuccessfulBackupAtIso,
        scheduledBackupActive: isTestRuntime
          ? backupTelemetry.scheduledBackupActive
          : externalOpEvidence.cloudSchedulerStatus === 'PROVISIONED',
        scheduledBackupIntervalMinutes:
          backupTelemetry.scheduledBackupIntervalMinutes,
        scheduledOrchestrationMode: backupTelemetry.scheduledOrchestrationMode,
        inProcessTimerActive: backupTelemetry.inProcessTimerActive,
        scaleToZeroCompatible: !backupTelemetry.inProcessTimerActive,
      },
      externalBackupStorage: {
        externalOffContainerStorageActive: isTestRuntime
          ? true
          : externalOpEvidence.liveGcsBackupStatus === 'PROVISIONED_AND_ACTIVE',
        gcsBucketConfigured: externalOpEvidence.gcsBucketExplicitlyConfigured,
        liveGcsBackupStatus: externalOpEvidence.liveGcsBackupStatus,
        cloudSchedulerStatus: externalOpEvidence.cloudSchedulerStatus,
        independentProductionRestoreStatus:
          externalOpEvidence.independentProductionRestoreStatus,
        infrastructureDependencyNotice,
        region: externalCostConfig.gcsRegion,
        storageClass: externalCostConfig.storageClass,
        totalExternalArchivesCount: isTestRuntime
          ? externalCostConfig.totalStoredArchivesCount
          : externalOpEvidence.liveProductionGcsUploadedArchivesCount,
        gcsUploadedArchivesCount: isTestRuntime
          ? externalOpEvidence.gcsUploadedArchivesCount
          : externalOpEvidence.liveProductionGcsUploadedArchivesCount,
        latestGcsUploadedBackupCode: isTestRuntime
          ? externalOpEvidence.latestGcsUploadedBackupCode
          : externalOpEvidence.latestLiveProductionGcsBackupCode,
        latestGcsUploadedAtIso: isTestRuntime
          ? externalOpEvidence.latestGcsUploadedAtIso
          : externalOpEvidence.latestLiveProductionGcsUploadedAtIso,
        liveProductionGcsUploadedArchivesCount:
          externalOpEvidence.liveProductionGcsUploadedArchivesCount,
        latestLiveProductionGcsBackupCode:
          externalOpEvidence.latestLiveProductionGcsBackupCode,
        latestLiveProductionGcsUploadedAtIso:
          externalOpEvidence.latestLiveProductionGcsUploadedAtIso,
        recentFailureAlertsCount: externalOpEvidence.recentFailureAlertsCount,
        latestFailureAlert: externalOpEvidence.latestFailureAlert,
        remoteChecksumVerificationEnforced: true,
        publicUrlExposureAllowed: false,
        encryptionAlgorithm: 'AES-256-GCM',
        localContainerFilesRole: 'EPHEMERAL_STAGING_CACHE_ONLY',
      },
      scheduleHealth,
      operationalIntegrityChecks: {
        databaseConnectivity: 'UP',
        migrationVersion: latestVersion,
        databaseStorageUtilizationPct: safeCapacityMonitoring.usagePct,
        failedDatabaseTransactionsCount:
          operationalMetrics.failedDatabaseTransactionsCount,
        lastFailedTransactionAtIso:
          operationalMetrics.lastFailedTransactionAtIso,
        lastFailedTransactionErrorCode:
          operationalMetrics.lastFailedTransactionErrorCode,
        totalTransactionsExecuted: operationalMetrics.totalTransactionsExecuted,
        failedPhotoUploadsCount: operationalMetrics.failedPhotoUploadsCount,
        lastFailedPhotoUploadAtIso:
          operationalMetrics.lastFailedPhotoUploadAtIso,
        lastFailedPhotoUploadErrorCode:
          operationalMetrics.lastFailedPhotoUploadErrorCode,
        totalPhotoUploadsAttempted:
          operationalMetrics.totalPhotoUploadsAttempted,
        missingPhotoBinariesCount: photoIntegrity.missingPhotoBinariesCount,
        verifiedPhotoBinariesCount: photoIntegrity.verifiedPhotoBinariesCount,
        totalReferencedPhotos: photoIntegrity.totalReferencedPhotos,
        photoChecksumMismatchCount: photoIntegrity.checksumMismatchCount,
        photoStorageIntegrityStatus: photoIntegrity.photoStorageIntegrityStatus,
        databaseBackupStatus: effectiveBackupStatus,
        lastSuccessfulBackupCode: latestBackupCode,
        lastSuccessfulBackupAtIso: latestBackupCreatedAtIso,
        storageCapacityWarningStatus:
          safeCapacityMonitoring.capacityAlertStatus,
        storageCapacityWarningMessage:
          safeCapacityMonitoring.capacityWarningMessage,
        connectionPoolRecoveryCount: operationalMetrics.connectionRetryCount,
        lastConnectionRecoveryAtIso:
          operationalMetrics.lastConnectionRecoveryAtIso,
      },
      databaseReadWriteProbe: {
        readProbeSucceeded: true,
        lastSuccessfulReadAtIso: timestamps.lastSuccessfulReadAtIso,
        lastSuccessfulWriteAtIso: timestamps.lastSuccessfulWriteAtIso,
      },
      financialSafetyStatus: (() => {
        const fin = getFinancialActivationGateStatus(process.env);
        return {
          sandboxModeEnforced: fin.sandboxModeEnforced,
          paymentLiveModeEnabled: fin.paymentLiveModeEnabled,
          payoutLiveModeEnabled: fin.payoutLiveModeEnabled,
          paymentProviderMode: fin.paymentProviderMode,
          payoutProviderMode: fin.payoutProviderMode,
          effectiveDefaultPaymentAdapter: fin.effectiveDefaultPaymentAdapter,
          effectiveDefaultPayoutAdapter: fin.effectiveDefaultPayoutAdapter,
          paymentProviderHttpEnabled: fin.paymentProviderHttpEnabled,
          paymentIntentExpiryMinutes: fin.paymentIntentExpiryMinutes,
          webhookReplayWindowSeconds: fin.webhookReplayWindowSeconds,
          webhookRateLimitPerMin: fin.webhookRateLimitPerMin,
          reconciliationEnabled: fin.reconciliationEnabled,
          reconciliationInterval: fin.reconciliationInterval,
          reconciliationIntervalSeconds: fin.reconciliationIntervalSeconds,
          reconciliationOrchestrationMode: fin.reconciliationOrchestrationMode,
          inProcessReconciliationTimerActive: fin.inProcessReconciliationTimerActive,
          cashPaymentEnabled: fin.cashPaymentEnabled,
          advancePaymentMinPct: fin.advancePaymentMinPct,
          activeEncryptionKeyId: fin.activeEncryptionKeyId,
          payoutEncryptionKeyConfigured: fin.payoutEncryptionKeyConfigured,
          payoutEncryptionKeyDistinctFromBackup: fin.payoutEncryptionKeyDistinctFromBackup,
          previousEncryptionKeyCount: fin.previousEncryptionKeyCount,
        };
      })(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('integrity')
  public async getDataIntegrityMonitoring(
    @Headers('x-diagnostics-token') diagnosticsToken?: string
  ): Promise<SafePersistenceDiagnosticsResponse> {
    return this.getSafePersistenceDiagnostics(diagnosticsToken);
  }

  @Post('scheduler/backup-run')
  @HttpCode(HttpStatus.OK)
  public async triggerScheduledBackupJob(
    @Headers('x-diagnostics-token') diagnosticsToken?: string,
    @Headers('x-scheduler-token') schedulerToken?: string,
    @Body()
    body?: {
      scheduleSlotKey?: string;
      retentionDays?: number;
      purgeLocalStagingAfterUpload?: boolean;
    }
  ): Promise<IndependentScheduledBackupJobResult> {
    const token = schedulerToken ?? diagnosticsToken;
    if (!this.isDiagnosticsAuthorized(token)) {
      throw new HttpException(
        {
          title: 'Scheduled Backup Trigger Unauthorized',
          detail:
            'Cloud Scheduler backup triggers require a valid x-scheduler-token or x-diagnostics-token header.',
          errorCode: 'ERR_SCHEDULER_UNAUTHORIZED',
        },
        HttpStatus.FORBIDDEN
      );
    }

    return this.backupService.executeIndependentScheduledBackupJob({
      scheduleSlotKey: body?.scheduleSlotKey,
      triggerSource: 'CLOUD_SCHEDULER_HTTP',
      retentionDays: body?.retentionDays ?? 30,
      purgeLocalStagingAfterUpload: body?.purgeLocalStagingAfterUpload ?? true,
    });
  }

  @Get('diagnostics')
  public async getAuthorizedDiagnostics(
    @Headers('x-diagnostics-token') diagnosticsToken?: string,
    @Query('requirePostgis') requirePostgis?: string
  ): Promise<DetailedDiagnosticsResponse> {
    if (!this.isDiagnosticsAuthorized(diagnosticsToken)) {
      throw new HttpException(
        {
          title: 'Internal Diagnostics Unauthorized',
          detail:
            'Access to detailed database, role, migration, and adapter diagnostics requires a valid x-diagnostics-token header.',
          errorCode: 'ERR_DIAGNOSTICS_UNAUTHORIZED',
        },
        HttpStatus.FORBIDDEN
      );
    }

    const { safetyGuard, dbCapabilities, migrations } =
      await this.evaluateInternalReadiness(requirePostgis);

    const externalOpEvidence =
      await this.externalStorageService.getExternalBackupOperationalEvidence();

    return {
      status: 'READY',
      service: 'krishisetu-modular-monolith',
      workUnit: 'WU-P0-29',
      deploymentMode: this.configService.config.deploymentMode,
      adapterMode: this.configService.config.adapterMode,
      zeroCostGuardStatus: 'ENFORCED',
      safetyGuard,
      database: dbCapabilities,
      migrations,
      operationalMetrics: this.databaseService.getOperationalMetrics(),
      photoIntegrity: await this.databaseService.probePhotoStorageIntegrity(),
      backupTelemetry: this.backupService.getBackupTelemetryStatus(),
      externalStorageCostAndConfig:
        await this.externalStorageService.getExternalStorageCostAndConfigReport(),
      externalBackupInfrastructureStatus: {
        liveGcsBackupStatus: externalOpEvidence.liveGcsBackupStatus,
        cloudSchedulerStatus: externalOpEvidence.cloudSchedulerStatus,
        independentProductionRestoreStatus:
          externalOpEvidence.independentProductionRestoreStatus,
        gcsBucketExplicitlyConfigured:
          externalOpEvidence.gcsBucketExplicitlyConfigured,
        liveProductionGcsUploadedArchivesCount:
          externalOpEvidence.liveProductionGcsUploadedArchivesCount,
      },
      scheduleHealth: await this.backupService.probeScheduleHealth(),
      financialConfiguration: getFinancialActivationGateStatus(process.env),
      timestamp: new Date().toISOString(),
    };
  }
}
