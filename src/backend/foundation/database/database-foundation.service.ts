import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import {
  DbEngineMode,
  FoundationConfigError,
  FoundationConfigService,
} from '../config/foundation-config.service';

export type VerificationLevel = 'LEVEL_A' | 'LEVEL_B' | 'LEVEL_D';

export interface RoleSeparationCapability {
  readonly migratorRolePresent: boolean;
  readonly appUserRolePresent: boolean;
  readonly appUserIsSuperuser: boolean;
  readonly appUserCanBypassRls: boolean;
  readonly rlsTransactionLatchInstalled: boolean;
}

export interface DatabaseCapabilityReport {
  readonly engineMode: DbEngineMode;
  readonly connected: boolean;
  readonly postgresVersion: string;
  readonly currentUser: string;
  readonly isSuperuser: boolean;
  readonly canBypassRls: boolean;
  readonly postgisAvailable: boolean;
  readonly postgisInstalledVersion: string | null;
  readonly roleSeparation: RoleSeparationCapability;
  readonly supportedVerificationLevels: readonly VerificationLevel[];
  readonly persistentFilesystemEnabled?: boolean;
  readonly pgliteDataDir?: string;
  readonly localStoragePersistDir?: string;
}

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface TenantTransactionClient {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
  bindTenantContext(tenantId: string): Promise<string>;
}

/**
 * WU-P0-29 / GC-01 Dual-Mode PostgreSQL Database Foundation Service
 * - Supports Level A in-process PostgreSQL (`pglite_wasm` via @electric-sql/pglite)
 *   with persistent filesystem storage (`PGLITE_DATA_DIR`, e.g. `.data/pglite`) so user records
 *   survive browser refreshes, logouts, and backend server restarts, or `memory://` for isolated unit tests.
 * - Supports Level B/D native PostgreSQL 16 + PostGIS 3.4 (`postgres_native` via pg.Pool)
 *   for Docker Compose (`docker-compose.dev.yml`) and GitHub Actions CI (`ci-foundation.yml`).
 * - Enforces two-role execution separation (`argon_migrator` for schema migrations vs.
 *   `argon_app_user` with `NOBYPASSRLS` for runtime queries and tenant transactions).
 * - Truthfully reports PostGIS capability so Level A is never falsely claimed as Level B (RSK-001).
 */
@Injectable()
export class DatabaseFoundationService implements OnModuleDestroy {
  private pgliteInstance: PGlite | null = null;
  private migratorPool: Pool | null = null;
  private appUserPool: Pool | null = null;

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  private getResolvedPgliteDir(): string {
    const rawDataDir =
      this.configService.config.pgliteDataDir?.trim() || 'memory://';
    if (rawDataDir === 'memory://') {
      return 'memory://';
    }
    return resolve(process.cwd(), rawDataDir);
  }

  private async getPglite(): Promise<PGlite> {
    if (!this.pgliteInstance) {
      const resolvedDir = this.getResolvedPgliteDir();
      if (resolvedDir === 'memory://') {
        this.pgliteInstance = new PGlite();
      } else {
        mkdirSync(resolvedDir, { recursive: true });
        this.pgliteInstance = new PGlite(resolvedDir);
      }
      await this.pgliteInstance.waitReady;
    }
    return this.pgliteInstance;
  }

  private getMigratorPool(): Pool {
    if (!this.migratorPool) {
      const migratorUrl = this.configService.config.dbMigratorUrl;
      if (!migratorUrl) {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_MIGRATOR_URL',
          'Cannot initialize native PostgreSQL migrator connection pool without a valid DB_MIGRATOR_URL.'
        );
      }
      this.migratorPool = new Pool({
        connectionString: migratorUrl,
        max: 4,
        idleTimeoutMillis: 10_000,
      });
    }
    return this.migratorPool;
  }

  private getAppUserPool(): Pool {
    if (!this.appUserPool) {
      const appUserUrl = this.configService.config.dbAppUserUrl;
      if (!appUserUrl) {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_APP_USER_URL',
          'Cannot initialize native PostgreSQL runtime connection pool without a valid DB_APP_USER_URL.'
        );
      }
      this.appUserPool = new Pool({
        connectionString: appUserUrl,
        max: 10,
        idleTimeoutMillis: 10_000,
      });
    }
    return this.appUserPool;
  }

  /**
   * Executes a single SQL statement using the primary runtime connection
   * (or PGLite in-process instance).
   */
  public async query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = []
  ): Promise<{ rows: T[]; rowCount: number }> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      const db = await this.getPglite();
      const result = await db.query<T>(sql, params);
      return {
        rows: result.rows,
        rowCount: result.rows.length,
      };
    }

    const pool = this.getAppUserPool();
    const result = await pool.query<T>(sql, params);
    return {
      rows: result.rows,
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  /**
   * Executes a single SQL statement specifically as `argon_migrator` (DDL / migration ledger).
   */
  public async queryAsMigrator<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = []
  ): Promise<{ rows: T[]; rowCount: number }> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      const db = await this.getPglite();
      const result = await db.query<T>(sql, params);
      return {
        rows: result.rows,
        rowCount: result.rows.length,
      };
    }

    const pool = this.getMigratorPool();
    const result = await pool.query<T>(sql, params);
    return {
      rows: result.rows,
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  /**
   * Executes multi-statement DDL / migration scripts as `argon_migrator`.
   */
  public async execAsMigrator(sql: string): Promise<void> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      const db = await this.getPglite();
      await db.exec(sql);
      return;
    }

    const pool = this.getMigratorPool();
    await pool.query(sql);
  }

  /**
   * Backwards-compatible alias for multi-statement DDL execution.
   */
  public async exec(sql: string): Promise<void> {
    return this.execAsMigrator(sql);
  }

  /**
   * Executes a single query strictly under the least-privilege `argon_app_user`
   * role (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`).
   */
  public async queryAsAppUser<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = []
  ): Promise<{ rows: T[]; rowCount: number }> {
    return this.withTenantTransaction<
      { rows: T[]; rowCount: number }
    >(null, async (tx) => tx.query<T>(sql, params));
  }

  /**
   * Executes a callback inside an isolated database transaction under the
   * least-privilege `argon_app_user` role (`NOBYPASSRLS`).
   * If `tenantId` is provided, binds the transaction to that tenant via
   * `public.app_bind_tenant_context(UUID)` (SEC-RLS-005 single-bind transaction latch).
   */
  public async withTenantTransaction<R>(
    tenantId: string | null,
    callback: (tx: TenantTransactionClient) => Promise<R>
  ): Promise<R> {
    const mode = this.configService.config.dbEngineMode;

    if (mode === 'pglite_wasm') {
      const db = await this.getPglite();
      await db.query('BEGIN');
      try {
        await db.query('SET LOCAL ROLE argon_app_user');
        await db.query(
          "SELECT set_config('app.current_tenant_id', '', true), set_config('app.tenant_context_latched', '', true)"
        );

        const txClient: TenantTransactionClient = {
          query: async <T extends QueryResultRow = QueryResultRow>(
            sql: string,
            params: unknown[] = []
          ) => {
            const res = await db.query<T>(sql, params);
            return {
              rows: res.rows,
              rowCount: res.rows.length,
            };
          },
          bindTenantContext: async (newTenantId: string) => {
            const res = await db.query<{ bound_tenant: string }>(
              'SELECT public.app_bind_tenant_context($1::UUID)::TEXT AS bound_tenant',
              [newTenantId]
            );
            return res.rows[0]?.bound_tenant ?? newTenantId;
          },
        };

        if (tenantId !== null) {
          await txClient.bindTenantContext(tenantId);
        }

        const outcome = await callback(txClient);
        await db.query('COMMIT');
        return outcome;
      } catch (err) {
        await db.query('ROLLBACK');
        throw err;
      }
    }

    const pool = this.getAppUserPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_tenant_id', '', true), set_config('app.tenant_context_latched', '', true)"
      );

      const txClient: TenantTransactionClient = {
        query: async <T extends QueryResultRow = QueryResultRow>(
          sql: string,
          params: unknown[] = []
        ) => {
          const res = await client.query<T>(sql, params);
          return {
            rows: res.rows,
            rowCount: res.rowCount ?? res.rows.length,
          };
        },
        bindTenantContext: async (newTenantId: string) => {
          const res = await client.query<{ bound_tenant: string }>(
            'SELECT public.app_bind_tenant_context($1::UUID)::TEXT AS bound_tenant',
            [newTenantId]
          );
          return res.rows[0]?.bound_tenant ?? newTenantId;
        },
      };

      if (tenantId !== null) {
        await txClient.bindTenantContext(tenantId);
      }

      const outcome = await callback(txClient);
      await client.query('COMMIT');
      return outcome;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async probeCapabilities(): Promise<DatabaseCapabilityReport> {
    const engineMode = this.configService.config.dbEngineMode;

    const versionRes = await this.query<{
      pg_version: string;
      current_user: string;
    }>('SELECT version() AS pg_version, current_user AS current_user');

    const pgVersion = versionRes.rows[0]?.pg_version ?? 'unknown';
    const currentUser = versionRes.rows[0]?.current_user ?? 'unknown';

    const roleRes = await this.query<{
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user'
    );

    const isSuperuser = Boolean(roleRes.rows[0]?.rolsuper);
    const canBypassRls = Boolean(roleRes.rows[0]?.rolbypassrls);

    const extRes = await this.query<{
      default_version: string | null;
      installed_version: string | null;
    }>(
      "SELECT default_version, installed_version FROM pg_available_extensions WHERE name = 'postgis'"
    );

    const postgisAvailable =
      extRes.rows.length > 0 && Boolean(extRes.rows[0]?.default_version);
    const postgisInstalledVersion = extRes.rows[0]?.installed_version ?? null;

    // Inspect role separation & single-bind transaction latch installation
    const separationRes = await this.query<{
      rolname: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      "SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('argon_migrator', 'argon_app_user')"
    );

    const migratorRole = separationRes.rows.find(
      (r) => r.rolname === 'argon_migrator'
    );
    const appUserRole = separationRes.rows.find(
      (r) => r.rolname === 'argon_app_user'
    );

    const latchProcRes = await this.query<{ proc_count: string }>(
      "SELECT COUNT(*)::TEXT AS proc_count FROM pg_proc WHERE proname = 'app_bind_tenant_context'"
    );
    const rlsTransactionLatchInstalled =
      Number.parseInt(latchProcRes.rows[0]?.proc_count ?? '0', 10) > 0;

    const supportedVerificationLevels: VerificationLevel[] =
      postgisAvailable && engineMode === 'postgres_native'
        ? ['LEVEL_A', 'LEVEL_B', 'LEVEL_D']
        : ['LEVEL_A'];

    const pgliteDataDir = this.getResolvedPgliteDir();
    const rawStorageDir =
      this.configService.config.localStoragePersistDir?.trim() || 'memory://';
    const localStoragePersistDir =
      rawStorageDir === 'memory://'
        ? 'memory://'
        : resolve(process.cwd(), rawStorageDir);
    const persistentFilesystemEnabled =
      engineMode === 'postgres_native' || pgliteDataDir !== 'memory://';

    return {
      engineMode,
      connected: true,
      postgresVersion: pgVersion,
      currentUser,
      isSuperuser,
      canBypassRls,
      postgisAvailable,
      postgisInstalledVersion,
      roleSeparation: {
        migratorRolePresent: Boolean(migratorRole),
        appUserRolePresent: Boolean(appUserRole),
        appUserIsSuperuser: appUserRole ? Boolean(appUserRole.rolsuper) : false,
        appUserCanBypassRls: appUserRole
          ? Boolean(appUserRole.rolbypassrls)
          : false,
        rlsTransactionLatchInstalled,
      },
      supportedVerificationLevels,
      persistentFilesystemEnabled,
      pgliteDataDir,
      localStoragePersistDir,
    };
  }

  public async onModuleDestroy(): Promise<void> {
    if (this.pgliteInstance) {
      await this.pgliteInstance.close();
      this.pgliteInstance = null;
    }
    if (this.migratorPool) {
      await this.migratorPool.end();
      this.migratorPool = null;
    }
    if (this.appUserPool) {
      await this.appUserPool.end();
      this.appUserPool = null;
    }
  }
}
