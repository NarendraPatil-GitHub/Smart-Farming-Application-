import { DynamicModule, Module } from '@nestjs/common';
import { FoundationConfigService } from './config/foundation-config.service';
import { DatabaseFoundationService } from './database/database-foundation.service';
import { MigrationRunnerService } from './database/migration-runner.service';
import { HealthController } from './health/health.controller';
import { ProductionSafetyGuardService } from './security/production-safety-guard.service';

@Module({})
export class FoundationModule {
  public static register(
    envOverrides?: Record<string, string | undefined>
  ): DynamicModule {
    const envSource = envOverrides
      ? { ...process.env, ...envOverrides }
      : process.env;

    return {
      module: FoundationModule,
      controllers: [HealthController],
      providers: [
        {
          provide: FoundationConfigService,
          useFactory: () => new FoundationConfigService(envSource),
        },
        ProductionSafetyGuardService,
        DatabaseFoundationService,
        MigrationRunnerService,
      ],
      exports: [
        FoundationConfigService,
        ProductionSafetyGuardService,
        DatabaseFoundationService,
        MigrationRunnerService,
      ],
    };
  }
}
