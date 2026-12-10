import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { FoundationModule } from './foundation.module';
import { FoundationConfigService } from './config/foundation-config.service';
import { Rfc9457ProblemDetailsFilter } from './filters/rfc9457-problem-details.filter';

export { FoundationConfigService };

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
  app.use(json({ limit: '25mb' }));
  app.use(urlencoded({ limit: '25mb', extended: true }));
  app.useGlobalFilters(new Rfc9457ProblemDetailsFilter());
  app.enableShutdownHooks();
  await app.init();
  return app;
}

