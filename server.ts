import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

/**
 * Full-Stack Foundation Server Entrypoint (`server.ts`)
 * - Compatible with both `tsx server.ts` (development) and `node server.ts` (production / Cloud Run publish).
 * - Loads pre-bundled `./dist-server/bootstrap.mjs` when built (for native Node.js v22 execution without tsx)
 *   or `./src/backend/foundation/bootstrap.ts` during `tsx` development.
 * - Serves `/api/*` via NestJS and static frontend assets from `dist/` in production.
 */
async function loadFoundationModule(): Promise<{
  createFoundationApp: (
    envOverrides?: Record<string, string | undefined>
  ) => Promise<any>;
  FoundationConfigService: any;
}> {
  const bundledBootstrapPath = resolve(
    process.cwd(),
    'dist-server',
    'bootstrap.mjs'
  );
  const isTsxRuntime =
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    Boolean(process.env.TSX_TSCONFIG_PATH);

  if (!isTsxRuntime && existsSync(bundledBootstrapPath)) {
    return import(pathToFileURL(bundledBootstrapPath).href);
  }

  try {
    const srcBootstrapPath = resolve(
      process.cwd(),
      'src',
      'backend',
      'foundation',
      'bootstrap.ts'
    );
    const srcConfigPath = resolve(
      process.cwd(),
      'src',
      'backend',
      'foundation',
      'config',
      'foundation-config.service.ts'
    );
    const [bootstrapMod, configMod] = await Promise.all([
      import(pathToFileURL(srcBootstrapPath).href),
      import(pathToFileURL(srcConfigPath).href),
    ]);
    return {
      createFoundationApp: bootstrapMod.createFoundationApp,
      FoundationConfigService: configMod.FoundationConfigService,
    };
  } catch {
    if (existsSync(bundledBootstrapPath)) {
      return import(pathToFileURL(bundledBootstrapPath).href);
    }
    throw new Error(
      'Unable to load backend bootstrap module. Run "npm run build" before starting with "node server.ts".'
    );
  }
}

async function startServer(): Promise<void> {
  const isProdRuntime =
    (process.env.NODE_ENV ?? 'development').trim() === 'production' ||
    process.env.npm_lifecycle_event === 'start';

  const hasExternalCloudInfra =
    process.env.ADAPTER_MODE === 'cloud_live' ||
    Boolean(process.env.DB_MIGRATOR_URL?.trim());

  const { createFoundationApp, FoundationConfigService } =
    await loadFoundationModule();

  // When running in AI Studio preview or published Cloud Run container without external
  // PostgreSQL / AWS KMS configured, run the self-contained PGLite + MOCK OTP environment.
  const runtimeOverrides: Record<string, string | undefined> | undefined =
    hasExternalCloudInfra
      ? undefined
      : {
          NODE_ENV: 'development',
          ADAPTER_MODE: process.env.ADAPTER_MODE ?? 'local_mock',
          DB_ENGINE_MODE: process.env.DB_ENGINE_MODE ?? 'pglite_wasm',
          OTP_DELIVERY_MODE: process.env.OTP_DELIVERY_MODE ?? 'MOCK',
        };

  const nestApp = await createFoundationApp(runtimeOverrides);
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

  const distPath = resolve(process.cwd(), 'dist');
  const hasBuiltDist = existsSync(resolve(distPath, 'index.html'));

  if (!isProdRuntime || !hasBuiltDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(resolve(distPath, 'index.html'));
    });
  }

  const port = configService.config.port;
  app.listen(port, '0.0.0.0', () => {
    console.log(
      `[KRISHISETU-FOUNDATION] Server listening on http://0.0.0.0:${port} (mode=${configService.config.deploymentMode}, db=${configService.config.dbEngineMode}, pgliteDir=${configService.config.pgliteDataDir}, storageDir=${configService.config.localStoragePersistDir})`
    );
  });
}

startServer().catch((err) => {
  console.error('[KRISHISETU-FOUNDATION] Fatal startup failure:', err);
  process.exit(1);
});
