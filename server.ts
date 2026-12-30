import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';

/**
 * Full-Stack Foundation Server Entrypoint (`server.ts`)
 * - Compatible with both `tsx server.ts` (development) and `node server.ts` (production / Cloud Run publish).
 * - Immediately binds and listens on `0.0.0.0:${PORT}` (default 3000) so Cloud Run startup health checks
 *   succeed without waiting for cold WASM/database migration initialization.
 * - Loads pre-bundled `./dist/server-bootstrap.mjs` or `./dist-server/bootstrap.mjs` when built
 *   (with automatic on-the-fly esbuild compilation fallback if neither bundle is present)
 *   or `./src/backend/foundation/bootstrap.ts` during `tsx` development.
 * - Serves `/api/*` via NestJS and static frontend assets from `dist/` in production.
 */
function detectTsxRuntime(): boolean {
  return (
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    Boolean(process.env.TSX_TSCONFIG_PATH) ||
    Boolean(process.env._?.endsWith('/tsx'))
  );
}

async function loadFoundationModule(): Promise<{
  createFoundationApp: (
    envOverrides?: Record<string, string | undefined>
  ) => Promise<any>;
  FoundationConfigService: any;
}> {
  const isTsxRuntime = detectTsxRuntime();
  const distBootstrapPath = resolve(
    process.cwd(),
    'dist',
    'server-bootstrap.mjs'
  );
  const bundledBootstrapPath = resolve(
    process.cwd(),
    'dist-server',
    'bootstrap.mjs'
  );

  if (!isTsxRuntime) {
    if (existsSync(distBootstrapPath)) {
      return import(pathToFileURL(distBootstrapPath).href);
    }
    if (existsSync(bundledBootstrapPath)) {
      return import(pathToFileURL(bundledBootstrapPath).href);
    }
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

    if (!isTsxRuntime && existsSync(srcBootstrapPath)) {
      const { build } = await import('esbuild');
      const runtimeOutfile = resolve(
        tmpdir(),
        `krishisetu-server-bootstrap-${process.pid}.mjs`
      );
      await build({
        entryPoints: [srcBootstrapPath],
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
        outfile: runtimeOutfile,
      });
      return import(pathToFileURL(runtimeOutfile).href);
    }

    const [bootstrapMod, configMod] = await Promise.all([
      import(pathToFileURL(srcBootstrapPath).href),
      import(pathToFileURL(srcConfigPath).href),
    ]);
    return {
      createFoundationApp: bootstrapMod.createFoundationApp,
      FoundationConfigService: configMod.FoundationConfigService,
    };
  } catch (err) {
    if (existsSync(distBootstrapPath)) {
      return import(pathToFileURL(distBootstrapPath).href);
    }
    if (existsSync(bundledBootstrapPath)) {
      return import(pathToFileURL(bundledBootstrapPath).href);
    }
    throw new Error(
      `Unable to load backend bootstrap module: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

function resolveListenPort(): number {
  const cliPortIdx = process.argv.findIndex((arg) => arg === '--port');
  if (cliPortIdx >= 0 && process.argv[cliPortIdx + 1]) {
    const parsedCli = Number.parseInt(process.argv[cliPortIdx + 1], 10);
    if (!Number.isNaN(parsedCli) && parsedCli > 0 && parsedCli <= 65535) {
      return parsedCli;
    }
  }
  const rawEnvPort = process.env.PORT?.trim();
  const defaultAppPort = process.env.DEFAULT_APP_PORT?.trim();
  const nginxPort = process.env.NGINX_PORT?.trim();
  // In AI Studio preview container, NGINX_PORT=8080 and PORT=8080 belong to nginx, while DEFAULT_APP_PORT=3000 is the app port.
  if (rawEnvPort && nginxPort && rawEnvPort === nginxPort && defaultAppPort) {
    const parsedDefault = Number.parseInt(defaultAppPort, 10);
    if (!Number.isNaN(parsedDefault) && parsedDefault > 0 && parsedDefault <= 65535) {
      return parsedDefault;
    }
  }
  const parsedEnv = Number.parseInt(rawEnvPort ?? '3000', 10);
  if (!Number.isNaN(parsedEnv) && parsedEnv > 0 && parsedEnv <= 65535) {
    return parsedEnv;
  }
  return 3000;
}

/**
 * Loads non-secret local `.env` defaults without overwriting any variable
 * already defined in `process.env` (host/Cloud Run secrets and existing keys
 * always take precedence).
 */
function loadLocalEnvFileNonDestructive(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return;
  }
  const raw = readFileSync(envPath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) {
      continue;
    }
    if (process.env[key] !== undefined && process.env[key] !== '') {
      continue;
    }
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (val.length > 0) {
      process.env[key] = val;
    }
  }
}

async function startServer(): Promise<void> {
  loadLocalEnvFileNonDestructive();
  const isTsxRuntime = detectTsxRuntime();
  const isProdRuntime =
    !isTsxRuntime ||
    (process.env.NODE_ENV ?? 'development').trim() === 'production' ||
    process.env.npm_lifecycle_event === 'start';

  const isExplicitProductionEnv =
    (process.env.NODE_ENV ?? '').trim() === 'production';

  const port = resolveListenPort();
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (isExplicitProductionEnv) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(self), geolocation=(self)'
    );
    next();
  });

  let activeNestApp: any = null;
  let nestExpressInstance: any = null;
  let nestReadyPromise: Promise<any> | null = null;

  const hasExternalCloudInfra =
    process.env.ADAPTER_MODE === 'cloud_live' ||
    Boolean(process.env.DB_MIGRATOR_URL?.trim());

  const hasCloudSqlConnection = Boolean(
    process.env.SQL_HOST?.trim() || process.env.DB_MIGRATOR_URL?.trim()
  );

  // Never downgrade an explicit NODE_ENV=production deployment to development/mock mode
  const runtimeOverrides: Record<string, string | undefined> | undefined =
    hasExternalCloudInfra || isExplicitProductionEnv
      ? { PORT: String(port) }
      : {
          NODE_ENV: 'development',
          PORT: String(port),
          ADAPTER_MODE: process.env.ADAPTER_MODE ?? 'local_mock',
          DB_ENGINE_MODE: hasCloudSqlConnection
            ? 'postgres_native'
            : (process.env.DB_ENGINE_MODE ?? 'pglite_wasm'),
          OTP_DELIVERY_MODE: (
            process.env.OTP_DELIVERY_MODE ?? 'MOCK'
          ).toUpperCase(),
        };

  const ensureNestReady = (): Promise<any> => {
    if (nestExpressInstance) {
      return Promise.resolve(nestExpressInstance);
    }
    if (!nestReadyPromise) {
      nestReadyPromise = (async () => {
        try {
          const { createFoundationApp, FoundationConfigService } =
            await loadFoundationModule();
          const nestApp = await createFoundationApp(runtimeOverrides);
          activeNestApp = nestApp;
          const configService = nestApp.get(FoundationConfigService);
          nestExpressInstance = nestApp.getHttpAdapter().getInstance();
          console.log(
            `[KRISHISETU-FOUNDATION] Backend initialized (mode=${configService.config.deploymentMode}, db=${configService.config.dbEngineMode}, pgliteDir=${configService.config.pgliteDataDir}, storageDir=${configService.config.localStoragePersistDir})`
          );
          return nestExpressInstance;
        } catch (err) {
          const initError = err instanceof Error ? err : new Error(String(err));
          console.error(
            `[KRISHISETU-FOUNDATION] Backend initialization error (${new Date().toISOString()}):`,
            initError.message
          );
          // Clear rejected promise so subsequent requests can recover once Cloud SQL / proxy is ready
          nestReadyPromise = null;
          throw initError;
        }
      })();
    }
    return nestReadyPromise;
  };

  // Fast container health probe endpoint for Cloud Run startup checks
  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'UP',
      backendReady: Boolean(nestExpressInstance),
    });
  });

  // Delegate all /api/* requests to the initialized NestJS foundation application
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.url === '/api' || req.url.startsWith('/api/')) {
      try {
        const handler = nestExpressInstance ?? (await ensureNestReady());
        handler(req, res, next);
      } catch (err) {
        const rawMsg =
          err instanceof Error
            ? err.message
            : 'Backend foundation failed to initialize.';
        const rawCode =
          err && typeof err === 'object'
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        const isTransientInitFailure =
          [
            'ECONNRESET',
            'EPIPE',
            'ETIMEDOUT',
            'ECONNREFUSED',
            '57P01',
            '57P02',
            '57P03',
            '08000',
            '08003',
            '08006',
            '53300',
          ].includes(rawCode) ||
          /read ECONNRESET|write EPIPE|Connection terminated|Client has encountered a connection error|timeout expired|cannot connect now/i.test(
            rawMsg
          );
        const rawLocale = String(req.headers['x-locale'] ?? 'en')
          .trim()
          .toLowerCase();
        const headerTraceId = req.headers['x-trace-id'];
        const traceId =
          typeof headerTraceId === 'string' && headerTraceId.trim().length > 0
            ? headerTraceId.trim()
            : `ks-init-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const timestamp = new Date().toISOString();
        console.error(
          JSON.stringify({
            level: 'ERROR',
            event: 'API_BOOTSTRAP_UNAVAILABLE',
            timestamp,
            traceId,
            method: req.method,
            path: req.originalUrl || req.url,
            status: 503,
            errorCode: isTransientInitFailure
              ? 'ERR_TEMPORARY_CONNECTION_ERROR'
              : 'ERR_SERVICE_INITIALIZING',
            causeCode: rawCode || undefined,
            causeMessage: rawMsg.slice(0, 240),
          })
        );
        const localizedDetail = isTransientInitFailure
          ? rawLocale === 'hi'
            ? 'डेटाबेस से कनेक्शन अस्थायी रूप से बाधित हुआ था। कृपया कुछ सेकंड बाद पुनः प्रयास करें।'
            : rawLocale === 'mr'
              ? 'डेटाबेसशी संपर्क तात्पुरता खंडित झाला होता. कृपया काही सेकंदांनी पुन्हा प्रयत्न करा.'
              : 'The connection to the farm database was briefly interrupted while starting up. Please tap Retry in a moment.'
          : isProdRuntime
            ? 'The service is still initializing. Please try again shortly.'
            : rawMsg;
        res
          .status(503)
          .setHeader('Retry-After', '2')
          .setHeader('Content-Type', 'application/problem+json; charset=utf-8')
          .json({
            type: isTransientInitFailure
              ? 'https://krishisetu.gov.in/problems/err-temporary-connection-error'
              : 'https://krishisetu.gov.in/problems/err-service-initializing',
            status: 503,
            title: isTransientInitFailure
              ? 'Temporary Connection Interruption'
              : 'Service Initializing',
            errorCode: isTransientInitFailure
              ? 'ERR_TEMPORARY_CONNECTION_ERROR'
              : 'ERR_SERVICE_INITIALIZING',
            detail: localizedDetail,
            farmerFriendlyDetail: localizedDetail,
            instance: req.originalUrl || req.url || '/',
            traceId,
            timestamp,
          });
      }
      return;
    }
    next();
  });

  const distPath = resolve(process.cwd(), 'dist');
  const hasBuiltDist = existsSync(resolve(distPath, 'index.html'));

  if (isProdRuntime && hasBuiltDist) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(resolve(distPath, 'index.html'));
    });
  } else {
    const distAssetsPath = resolve(distPath, 'assets');
    if (existsSync(distAssetsPath)) {
      app.use('/assets', express.static(distAssetsPath));
    }

    let viteMiddleware: any = null;
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
      return viteMiddleware;
    })();

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const mw = viteMiddleware ?? (await viteReadyPromise);
        mw(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  // Bind TCP port immediately so Cloud Run PORT=3000 startup health check passes within <20ms,
  // then start NestJS/database initialization on the next timer tick.
  const httpServer = app.listen(port, '0.0.0.0', () => {
    console.log(
      `[KRISHISETU-FOUNDATION] HTTP server listening on http://0.0.0.0:${port} (prod=${isProdRuntime}, builtDist=${hasBuiltDist})`
    );
    setTimeout(() => {
      void ensureNestReady().catch(() => undefined);
    }, 50);
  });
  // Align Node HTTP keep-alive above upstream nginx/Cloud Run proxy windows to avoid idle ECONNRESET races
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

  let isShuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    console.log(
      `[KRISHISETU-FOUNDATION] Received ${signal}, draining HTTP server and closing database pools...`
    );
    // Close idle keep-alive sockets immediately and cap HTTP drain below Cloud Run's 10s SIGTERM window
    if (typeof httpServer.closeIdleConnections === 'function') {
      httpServer.closeIdleConnections();
    }
    await Promise.race([
      new Promise<void>((resolveClose) => {
        httpServer.close(() => resolveClose());
      }),
      new Promise<void>((resolveTimeout) => {
        setTimeout(() => {
          if (typeof httpServer.closeAllConnections === 'function') {
            httpServer.closeAllConnections();
          }
          resolveTimeout();
        }, 7_500);
      }),
    ]);
    if (activeNestApp) {
      await activeNestApp.close().catch(() => undefined);
    }
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT');
  });
}

startServer().catch((err) => {
  console.error('[KRISHISETU-FOUNDATION] Fatal startup failure:', err);
  process.exit(1);
});
