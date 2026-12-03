import 'reflect-metadata';
import { resolve } from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { createFoundationApp } from './src/backend/foundation/bootstrap';
import { FoundationConfigService } from './src/backend/foundation/config/foundation-config.service';

/**
 * WU-P0-29 Full-Stack Foundation Server Entrypoint (`server.ts`)
 * - Initializes the NestJS `FoundationModule` (running boot-time `SAFE-01`..`03` guards
 *   and applying foundation database migrations via `MigrationRunnerService`).
 * - Routes `/api/*` requests to the NestJS HTTP instance (including `/api/v1/health/live`,
 *   `/api/v1/health/ready`, and RFC 9457 `application/problem+json` error envelopes).
 * - Serves the frozen 146-byte `/src/App.tsx` placeholder at `/` via Vite middleware
 *   in development or static assets in production on port 3000.
 */
async function startServer(): Promise<void> {
  const isProd = (process.env.NODE_ENV ?? 'development').trim() === 'production';
  const nestApp = await createFoundationApp(
    isProd
      ? undefined
      : {
          OTP_DELIVERY_MODE: process.env.OTP_DELIVERY_MODE ?? 'MOCK',
        }
  );
  const configService = nestApp.get(FoundationConfigService);
  const nestExpressInstance = nestApp.getHttpAdapter().getInstance();

  const app = express();

  // Delegate all /api/* requests to the initialized NestJS foundation application
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.url === '/api' || req.url.startsWith('/api/')) {
      nestExpressInstance(req, res, next);
      return;
    }
    next();
  });

  if (configService.config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(resolve(distPath, 'index.html'));
    });
  }

  const port = configService.config.port;
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `[KRISHISETU-FOUNDATION] WU-P0-29 Server listening on http://0.0.0.0:${port} (mode=${configService.config.deploymentMode}, db=${configService.config.dbEngineMode}, pgliteDir=${configService.config.pgliteDataDir}, storageDir=${configService.config.localStoragePersistDir})`
    );
  });
}

startServer().catch((err) => {
  console.error('[KRISHISETU-FOUNDATION] Fatal startup failure:', err);
  process.exit(1);
});
