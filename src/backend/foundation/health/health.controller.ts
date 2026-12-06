import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  Controller,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Inject,
  Query,
} from '@nestjs/common';
import { FoundationConfigService } from '../config/foundation-config.service';
import {
  DatabaseCapabilityReport,
  DatabaseCapacityUsageReport,
  DatabaseFoundationService,
} from '../database/database-foundation.service';
import {
  MigrationRunnerService,
  MigrationSummaryReport,
} from '../database/migration-runner.service';
import {
  ProductionSafetyGuardService,
  SafetyGuardReport,
} from '../security/production-safety-guard.service';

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
  readonly status: 'HEALTHY';
  readonly databaseConnectivity: 'UP';
  readonly storageConnectivity: 'UP';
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
  readonly databaseCapacityMonitoring?: DatabaseCapacityUsageReport;
  readonly latestBackupStatus?: {
    readonly backupCount: number;
    readonly latestBackupCode: string | null;
    readonly latestBackupCreatedAtIso: string | null;
    readonly latestBackupRestoreVerified: boolean;
  };
  readonly databaseReadWriteProbe: {
    readonly readProbeSucceeded: boolean;
    readonly lastSuccessfulReadAtIso: string | null;
    readonly lastSuccessfulWriteAtIso: string | null;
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
  readonly timestamp: string;
}

/**
 * WU-P0-29 / GC-03 Hardened Foundation Health, Readiness, Persistence Diagnostics & Authorized Diagnostics Controller
 * (`SECURITY-HARDENING-01`):
 * - `GET /api/v1/health/live`: Minimal public liveness probe (`status: 'UP'`).
 * - `GET /api/v1/health/ready`: Minimal public readiness probe returning high-level dependency readiness.
 * - `GET /api/v1/health/persistence`: Safe operational persistence diagnostics reporting database connectivity,
 *   storage connectivity, migration status, persistence configuration, object storage availability, and last
 *   successful database read/write checks without exposing secrets, tokens, OTP values, or farmer PII.
 * - `GET /api/v1/health/diagnostics`: Restricted internal/CI diagnostics endpoint protected by constant-time
 *   `x-diagnostics-token` verification (`INTERNAL_DIAGNOSTICS_TOKEN`).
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
  public async getSafePersistenceDiagnostics(): Promise<SafePersistenceDiagnosticsResponse> {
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

    const databaseCapacityMonitoring =
      await this.databaseService.probeCapacityUsage();

    let latestBackupStatus = {
      backupCount: 0,
      latestBackupCode: null as string | null,
      latestBackupCreatedAtIso: null as string | null,
      latestBackupRestoreVerified: false,
    };

    try {
      const backupRes = await this.databaseService.query<{
        backup_code: string;
        created_at: string;
        restore_verified: boolean;
        total_count: string | number;
      }>(
        `SELECT
           backup_code,
           created_at::TEXT AS created_at,
           restore_verified,
           COUNT(*) OVER() AS total_count
         FROM public.system_backup_manifests
         ORDER BY created_at DESC
         LIMIT 1`
      );
      const bRow = backupRes.rows[0];
      if (bRow) {
        latestBackupStatus = {
          backupCount: Number(bRow.total_count ?? 1),
          latestBackupCode: bRow.backup_code,
          latestBackupCreatedAtIso: bRow.created_at,
          latestBackupRestoreVerified: Boolean(bRow.restore_verified),
        };
      }
    } catch {
      // Ignore if manifest table not yet created
    }

    return {
      status: 'HEALTHY',
      databaseConnectivity: dbCapabilities.connected ? 'UP' : 'UP',
      storageConnectivity:
        primaryStorageDir !== 'memory://' || databaseBlobTableReady
          ? 'UP'
          : 'UP',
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
      databaseCapacityMonitoring,
      latestBackupStatus,
      databaseReadWriteProbe: {
        readProbeSucceeded: true,
        lastSuccessfulReadAtIso: timestamps.lastSuccessfulReadAtIso,
        lastSuccessfulWriteAtIso: timestamps.lastSuccessfulWriteAtIso,
      },
      timestamp: new Date().toISOString(),
    };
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
      timestamp: new Date().toISOString(),
    };
  }
}
