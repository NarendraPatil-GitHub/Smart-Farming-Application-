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
  readonly database: DatabaseCapabilityReport;
  readonly timestamp: string;
}

/**
 * WU-P0-29 Foundation Health & Readiness Probe Controller
 * Exposes `/api/v1/health/live` and `/api/v1/health/ready` with truthful
 * PostgreSQL 16 / PostGIS 3.4 verification level reporting (Level A vs Level B).
 */
@Controller('api/v1/health')
export class HealthController {
  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService,
    @Inject(DatabaseFoundationService)
    private readonly databaseService: DatabaseFoundationService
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
    const dbCapabilities = await this.databaseService.probeCapabilities();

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

    return {
      status: 'READY',
      service: 'krishisetu-modular-monolith',
      workUnit: 'WU-P0-29',
      deploymentMode: this.configService.config.deploymentMode,
      adapterMode: this.configService.config.adapterMode,
      zeroCostGuardStatus: 'ENFORCED',
      database: dbCapabilities,
      timestamp: new Date().toISOString(),
    };
  }
}
