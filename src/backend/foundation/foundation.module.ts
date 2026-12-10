import { DynamicModule, Global, Module } from '@nestjs/common';
import { CoreDomainModule } from '../core-domain/core-domain.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { FoundationConfigService } from './config/foundation-config.service';
import { BackupRecoveryService } from './database/backup-recovery.service';
import { DatabaseFoundationService } from './database/database-foundation.service';
import { ExternalBackupStorageService } from './database/external-backup-storage.service';
import { MigrationRunnerService } from './database/migration-runner.service';
import { HealthController } from './health/health.controller';
import { ProductionSafetyGuardService } from './security/production-safety-guard.service';

@Global()
@Module({})
export class FoundationModule {
  public static register(
    envOverrides?: Record<string, string | undefined>
  ): DynamicModule {
    const envSource = envOverrides
      ? { ...process.env, ...envOverrides }
      : process.env;

    const integrationsDynamicModule = IntegrationsModule.register(envOverrides);

    return {
      module: FoundationModule,
      imports: [integrationsDynamicModule, CoreDomainModule],
      controllers: [HealthController],
      providers: [
        {
          provide: FoundationConfigService,
          useFactory: () => new FoundationConfigService(envSource),
        },
        ProductionSafetyGuardService,
        DatabaseFoundationService,
        MigrationRunnerService,
        ExternalBackupStorageService,
        BackupRecoveryService,
      ],
      exports: [
        FoundationConfigService,
        ProductionSafetyGuardService,
        DatabaseFoundationService,
        MigrationRunnerService,
        ExternalBackupStorageService,
        BackupRecoveryService,
        integrationsDynamicModule,
        CoreDomainModule,
      ],
    };
  }
}


