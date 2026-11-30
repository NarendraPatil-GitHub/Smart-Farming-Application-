import {
  Controller,
  Get,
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
  readonly service: 'krishisetu-modular-monolith';
  readonly workUnit: 'WU-P0-29';
  readonly timestamp: string;
}

export interface ReadinessResponse {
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
 * WU-P0-29 Foundation Health & Readiness Probe Controller
 * Exposes `/api/v1/health/live` and `/api/v1/health/ready` with truthful
 * PostgreSQL / PostGIS verification level reporting (Level A vs Level B/D),
 * migration ledger status, role separation verification, and SAFE-01..03 guards.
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

  @Get('live')
  public getLiveness(): LivenessResponse {
    return {
      status: 'UP',
      service: 'krishisetu-modular-monolith',
      workUnit: 'WU-P0-29',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  public async getReadiness(
    @Query('requirePostgis') requirePostgis?: string
  ): Promise<ReadinessResponse> {
    const safetyGuard = this.safetyGuardService.assertEnvironmentSafety();
    const dbCapabilities = await this.databaseService.probeCapabilities();
    const migrations = this.migrationRunner.getMigrationSummary();

    if (requirePostgis === 'true' && !dbCapabilities.postgisAvailable) {
      throw new HttpException(
        {
          title: 'Native PostGIS 3.4 Required for Level B Spatial Verification',
          detail:
            'Current DB engine is Level A (pglite_wasm without native PostGIS C extension). Switch to DB_ENGINE_MODE=postgres_native (Docker postgis/postgis:16-3.4-alpine) for Level B spatial verification.',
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
      !rs.rlsTransactionLatchInstalled
    ) {
      throw new HttpException(
        {
          title: 'Database Role Separation or RLS Transaction Latch Not Ready',
          detail:
            'Mandatory argon_migrator / argon_app_user (NOBYPASSRLS) role separation or app_bind_tenant_context() latch is missing or misconfigured.',
          errorCode: 'ERR_DB_ROLE_SEPARATION_NOT_READY',
        },
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }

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
