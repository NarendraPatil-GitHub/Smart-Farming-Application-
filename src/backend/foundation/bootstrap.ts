import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, raw, urlencoded } from 'express';
import { FoundationModule } from './foundation.module';
import { FoundationConfigService } from './config/foundation-config.service';
import { BackupRecoveryService } from './database/backup-recovery.service';
import { DatabaseFoundationService } from './database/database-foundation.service';
import { ExternalBackupStorageService } from './database/external-backup-storage.service';
import { Rfc9457ProblemDetailsFilter } from './filters/rfc9457-problem-details.filter';

export {
  FoundationConfigService,
  DatabaseFoundationService,
  ExternalBackupStorageService,
  BackupRecoveryService,
};

export interface StandaloneBackupRunnerContext {
  readonly configService: FoundationConfigService;
  readonly databaseService: DatabaseFoundationService;
  readonly externalStorageService: ExternalBackupStorageService;
  readonly backupService: BackupRecoveryService;
  readonly close: () => Promise<void>;
}

/**
 * Decoupled Standalone Backup & Restore Runner Factory for Cloud Run Jobs.
 * Initializes only FoundationConfigService, DatabaseFoundationService,
 * ExternalBackupStorageService, and BackupRecoveryService without booting
 * IntegrationsModule (SMS/OTP/Payment providers) or CoreDomain HTTP controllers.
 */
export async function createStandaloneBackupRunner(
  envOverrides?: Record<string, string | undefined>
): Promise<StandaloneBackupRunnerContext> {
  const mergedEnv: Record<string, string | undefined> = {
    ...process.env,
    ...envOverrides,
  };
  const configService = new FoundationConfigService(mergedEnv);
  const databaseService = new DatabaseFoundationService(configService);
  const externalStorageService = new ExternalBackupStorageService(
    configService,
    databaseService
  );
  const backupService = new BackupRecoveryService(
    configService,
    databaseService,
    externalStorageService
  );
  backupService.onModuleInit();

  return {
    configService,
    databaseService,
    externalStorageService,
    backupService,
    close: async () => {
      backupService.onModuleDestroy();
      await databaseService.onModuleDestroy();
    },
  };
}

/**
 * WU-P0-29 NestJS Modular Monolith Foundation Bootstrap Factory
 * Attaches the global RFC 9457 Problem Details filter and returns an initialized
 * NestJS application ready for HTTP server listening or Supertest verification.
 */
export async function createFoundationApp(
  envOverrides?: Record<string, string | undefined>
): Promise<INestApplication> {
  const app = await NestFactory.create(
    FoundationModule.register(envOverrides),
    {
      logger: false,
      bodyParser: false,
      abortOnError: false,
    }
  );
  const mergedVideoMax = Number.parseInt(
    envOverrides?.ACTIVITY_VIDEO_MAX_BYTES ??
      process.env.ACTIVITY_VIDEO_MAX_BYTES ??
      String(20 * 1024 * 1024),
    10
  );
  const rawBinaryLimitBytes =
    Number.isFinite(mergedVideoMax) && mergedVideoMax > 0
      ? Math.max(25 * 1024 * 1024, mergedVideoMax + 2 * 1024 * 1024)
      : 25 * 1024 * 1024;
  app.use(
    json({
      limit: '25mb',
      verify: (req, _res, buf) => {
        (req as { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use(urlencoded({ limit: '25mb', extended: true }));
  app.use(
    raw({
      type: [
        'video/*',
        'image/*',
        'application/octet-stream',
      ],
      limit: rawBinaryLimitBytes,
    })
  );
  app.use(
    (
      err: unknown,
      req: { originalUrl?: string; url?: string },
      res: {
        status: (code: number) => {
          setHeader: (name: string, val: string) => { json: (body: unknown) => void };
        };
      },
      next: (e?: unknown) => void
    ) => {
      if (
        err &&
        typeof err === 'object' &&
        ((err as { type?: string }).type === 'entity.too.large' ||
          (err as { status?: number }).status === 413)
      ) {
        res
          .status(413)
          .setHeader('Content-Type', 'application/problem+json; charset=utf-8')
          .json({
            type: 'https://krishisetu.gov.in/problems/err-activity-media-too-large',
            title: 'Media File Too Large',
            status: 413,
            detail:
              'The uploaded photo or video exceeds the maximum permitted file size. Please choose a smaller file.',
            errorCode: 'ERR_ACTIVITY_MEDIA_TOO_LARGE',
            instance: req.originalUrl || req.url || '/',
            traceId: '00000000-0000-4000-8000-000000000000',
            timestamp: new Date().toISOString(),
          });
        return;
      }
      next(err);
    }
  );
  app.useGlobalFilters(new Rfc9457ProblemDetailsFilter());
  app.enableShutdownHooks();
  await app.init();
  return app;
}


