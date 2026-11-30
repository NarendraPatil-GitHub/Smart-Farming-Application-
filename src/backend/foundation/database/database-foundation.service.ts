import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import {
  DbEngineMode,
  FoundationConfigError,
  FoundationConfigService,
} from '../config/foundation-config.service';

export type VerificationLevel = 'LEVEL_A' | 'LEVEL_B' | 'LEVEL_D';

export interface DatabaseCapabilityReport {
  readonly engineMode: DbEngineMode;
  readonly connected: boolean;
  readonly postgresVersion: string;
  readonly currentUser: string;
  readonly isSuperuser: boolean;
  readonly canBypassRls: boolean;
  readonly postgisAvailable: boolean;
  readonly postgisInstalledVersion: string | null;
  readonly supportedVerificationLevels: readonly VerificationLevel[];
}

export interface QueryResultRow {
  [column: string]: unknown;
}

/**
 * WU-P0-29 Dual-Mode PostgreSQL 16 Database Foundation Service
 * - Supports Level A in-process PostgreSQL 16 (`pglite_wasm` via @electric-sql/pglite)
 *   for zero-Docker environments.
 * - Supports Level B/D native PostgreSQL 16 + PostGIS 3.4 (`postgres_native` via pg.Pool)
 *   for Docker Compose (`docker-compose.dev.yml`) and GitHub Actions CI (`ci-foundation.yml`).
 * - Truthfully reports PostGIS capability so Level A is never falsely claimed as Level B (RSK-001).
 */
@Injectable()
export class DatabaseFoundationService implements OnModuleDestroy {
  private pgliteInstance: PGlite | null = null;
  private pgPool: Pool | null = null;

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  private async getPglite(): Promise<PGlite> {
    if (!this.pgliteInstance) {
      this.pgliteInstance = new PGlite();
      await this.pgliteInstance.waitReady;
    }
    return this.pgliteInstance;
  }

  private getPgPool(): Pool {
    if (!this.pgPool) {
      const appUserUrl = this.configService.config.dbAppUserUrl;
      if (!appUserUrl) {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_APP_USER_URL',
          'Cannot initialize native PostgreSQL connection pool without a valid DB_APP_USER_URL.'
        );
      }
      this.pgPool = new Pool({
        connectionString: appUserUrl,
        max: 10,
        idleTimeoutMillis: 10_000,
      });
    }
    return this.pgPool;
  }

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

    const pool = this.getPgPool();
    const result = await pool.query<T>(sql, params);
    return {
      rows: result.rows,
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  public async exec(sql: string): Promise<void> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      const db = await this.getPglite();
      await db.exec(sql);
      return;
    }

    const pool = this.getPgPool();
    await pool.query(sql);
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

    const postgisAvailable = extRes.rows.length > 0 && Boolean(extRes.rows[0]?.default_version);
    const postgisInstalledVersion = extRes.rows[0]?.installed_version ?? null;

    const supportedVerificationLevels: VerificationLevel[] =
      postgisAvailable && engineMode === 'postgres_native'
        ? ['LEVEL_A', 'LEVEL_B', 'LEVEL_D']
        : ['LEVEL_A'];

    return {
      engineMode,
      connected: true,
      postgresVersion: pgVersion,
      currentUser,
      isSuperuser,
      canBypassRls,
      postgisAvailable,
      postgisInstalledVersion,
      supportedVerificationLevels,
    };
  }

  public async onModuleDestroy(): Promise<void> {
    if (this.pgliteInstance) {
      await this.pgliteInstance.close();
      this.pgliteInstance = null;
    }
    if (this.pgPool) {
      await this.pgPool.end();
      this.pgPool = null;
    }
  }
}
