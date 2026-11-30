import { DynamicModule, Module } from '@nestjs/common';
import { FoundationConfigService } from './config/foundation-config.service';
import { DatabaseFoundationService } from './database/database-foundation.service';
import { HealthController } from './health/health.controller';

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
        DatabaseFoundationService,
      ],
      exports: [FoundationConfigService, DatabaseFoundationService],
    };
  }
}
