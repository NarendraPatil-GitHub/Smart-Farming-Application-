import { timingSafeEqual } from 'node:crypto';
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
 * WU-P0-29 Hardened Foundation Health, Readiness & Authorized Diagnostics Controller
 * (`SECURITY-HARDENING-01`):
 * - `GET /api/v1/health/live`: Minimal public liveness probe (`status: 'UP'`).
 * - `GET /api/v1/health/ready`: Minimal public readiness probe returning only
 *   high-level dependency readiness (`checks: { database: 'UP', migrations: 'READY', safetyGuards: 'ENFORCED' }`)
 *   without exposing database versions, role configurations, adapter modes, or migration checksums.
 * - `GET /api/v1/health/diagnostics`: Restricted internal/CI diagnostics endpoint
 *   protected by constant-time `x-diagnostics-token` verification (`INTERNAL_DIAGNOSTICS_TOKEN`).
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
