import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { FoundationConfigService } from '../config/foundation-config.service';
import { DatabaseFoundationService } from './database-foundation.service';

export type MigrationExecutionStatus =
  | 'APPLIED'
  | 'ALREADY_APPLIED'
  | 'SKIPPED_REQUIRES_NATIVE_POSTGIS'
  | 'PENDING_ADMIN_MIGRATION';

export interface MigrationRecord {
  readonly version: string;
  readonly filename: string;
  readonly checksumSha256: string;
  readonly status: MigrationExecutionStatus;
  readonly requiresPostgis: boolean;
}

export interface MigrationSummaryReport {
  readonly ledgerInitialized: boolean;
  readonly appliedCount: number;
  readonly skippedPostgisCount: number;
  readonly appliedVersions: readonly string[];
  readonly records: readonly MigrationRecord[];
}

export class FoundationMigrationError extends Error {
  public readonly errorCode: string;

  constructor(errorCode: string, message: string) {
    super(`[${errorCode}] ${message}`);
    this.name = 'FoundationMigrationError';
    this.errorCode = errorCode;
  }
}

/**
 * WU-P0-29 Foundation Database Migration Framework (`PORT-02`, `ADR-0002`, `RSK-001`)
 * - Creates and manages `public.schema_migrations` using the `argon_migrator` connection.
 * - Verifies SHA-256 checksums of already-applied migrations (fail-closed immutability check).
 * - Honors `-- @requires_postgis: true` headers: when executing in `pglite_wasm` (Level A)
 *   where native PostGIS is unavailable, marks PostGIS-dependent migrations as
 *   `SKIPPED_REQUIRES_NATIVE_POSTGIS` rather than faking spatial DDL verification.
 */
@Injectable()
export class MigrationRunnerService implements OnModuleInit {
  private lastReport: MigrationSummaryReport = {
    ledgerInitialized: false,
    appliedCount: 0,
    skippedPostgisCount: 0,
    appliedVersions: [],
    records: [],
  };

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService,
    @Inject(DatabaseFoundationService)
    private readonly databaseService: DatabaseFoundationService
  ) {}

  public async onModuleInit(): Promise<void> {
    await this.runPendingMigrations();
  }

  public static computeSha256(sqlContent: string): string {
    const normalized = sqlContent.replace(/\r\n/g, '\n').trim();
    return createHash('sha256').update(normalized, 'utf8').digest('hex');
  }

  public static parseRequiresPostgisHeader(sqlContent: string): boolean {
    return /--\s*@requires_postgis:\s*true/i.test(sqlContent);
  }

  public async ensureLedgerTable(): Promise<void> {
    const existsRes = await this.databaseService.queryAsMigrator<{
      table_exists: boolean;
    }>(
      `SELECT EXISTS (
         SELECT 1
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name = 'schema_migrations'
       ) AS table_exists`
    );
    if (existsRes.rows[0]?.table_exists) {
      return;
    }

    await this.databaseService.execAsMigrator(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version VARCHAR(64) PRIMARY KEY,
        filename VARCHAR(255) NOT NULL,
        checksum_sha256 CHAR(64) NOT NULL,
        execution_engine VARCHAR(32) NOT NULL,
        applied_by VARCHAR(128) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
      );
    `);
  }

  public async runPendingMigrations(
    customMigrationsDir?: string
  ): Promise<MigrationSummaryReport> {
    await this.ensureLedgerTable();

    const primaryMigrationsDir =
      customMigrationsDir ?? resolve(process.cwd(), 'migrations');
    const distMigrationsDir = resolve(process.cwd(), 'dist', 'migrations');
    const migrationsDir = existsSync(primaryMigrationsDir)
      ? primaryMigrationsDir
      : distMigrationsDir;

    if (!existsSync(migrationsDir)) {
      this.lastReport = {
        ledgerInitialized: true,
        appliedCount: 0,
        skippedPostgisCount: 0,
        appliedVersions: [],
        records: [],
      };
      return this.lastReport;
    }

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));

    const capabilities = await this.databaseService.probeCapabilities();
    const records: MigrationRecord[] = [];

    for (const filename of files) {
      const versionMatch = filename.match(/^([0-9]{4})_/);
      const version = versionMatch ? versionMatch[1] : filename;
      const fullPath = resolve(migrationsDir, filename);
      const sqlContent = readFileSync(fullPath, 'utf8');
      const checksumSha256 = MigrationRunnerService.computeSha256(sqlContent);
      const requiresPostgis =
        MigrationRunnerService.parseRequiresPostgisHeader(sqlContent);

      if (requiresPostgis && !capabilities.postgisAvailable) {
        records.push({
          version,
          filename,
          checksumSha256,
          status: 'SKIPPED_REQUIRES_NATIVE_POSTGIS',
          requiresPostgis,
        });
        continue;
      }

      const existingRes = await this.databaseService.queryAsMigrator<{
        version: string;
        filename: string;
        checksum_sha256: string;
      }>(
        'SELECT version, filename, checksum_sha256 FROM public.schema_migrations WHERE version = $1',
        [version]
      );

      if (existingRes.rows.length > 0) {
        const existingChecksum = existingRes.rows[0].checksum_sha256.trim();
        if (existingChecksum !== checksumSha256) {
          throw new FoundationMigrationError(
            'ERR_MIGRATION_CHECKSUM_MISMATCH',
            `Immutable migration checksum mismatch for version "${version}" (${filename}): expected "${existingChecksum}", found "${checksumSha256}".`
          );
        }

        records.push({
          version,
          filename,
          checksumSha256,
          status: 'ALREADY_APPLIED',
          requiresPostgis,
        });
        continue;
      }

      const isNonOwnerCloudSqlRuntime =
        this.configService.config.dbEngineMode === 'postgres_native' &&
        !this.configService.config.dbMigratorUrl &&
        Boolean(this.configService.config.sqlAppUser) &&
        this.configService.config.sqlAdminUser ===
          this.configService.config.sqlAppUser;

      if (isNonOwnerCloudSqlRuntime) {
        console.warn(
          JSON.stringify({
            level: 'WARN',
            event: 'PENDING_ADMIN_MIGRATION_REQUIRES_SCHEMA_OWNER',
            version,
            filename,
            currentRole: this.configService.config.sqlAppUser,
            detail:
              'Skipping DDL migration on non-owner runtime connection. Apply this migration using the schema-owner admin role (SQL_ADMIN_USER / DB_MIGRATOR_URL).',
          })
        );
        records.push({
          version,
          filename,
          checksumSha256,
          status: 'PENDING_ADMIN_MIGRATION',
          requiresPostgis,
        });
        continue;
      }

      await this.databaseService.execAsMigrator(sqlContent);
      await this.databaseService.queryAsMigrator(
        `INSERT INTO public.schema_migrations (version, filename, checksum_sha256, execution_engine, applied_by)
         VALUES ($1, $2, $3, $4, current_user)`,
        [
          version,
          filename,
          checksumSha256,
          this.configService.config.dbEngineMode,
        ]
      );

      // Grant SELECT on schema_migrations to argon_app_user if role exists
      await this.databaseService.execAsMigrator(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argon_app_user') THEN
            GRANT SELECT ON public.schema_migrations TO argon_app_user;
          END IF;
        END
        $$;
      `);

      records.push({
        version,
        filename,
        checksumSha256,
        status: 'APPLIED',
        requiresPostgis,
      });
    }

    const appliedVersions = records
      .filter((r) => r.status === 'APPLIED' || r.status === 'ALREADY_APPLIED')
      .map((r) => r.version);

    const skippedPostgisCount = records.filter(
      (r) => r.status === 'SKIPPED_REQUIRES_NATIVE_POSTGIS'
    ).length;

    this.lastReport = {
      ledgerInitialized: true,
      appliedCount: appliedVersions.length,
      skippedPostgisCount,
      appliedVersions,
      records,
    };

    if (!customMigrationsDir) {
      if (this.configService.config.dbEngineMode === 'postgres_native') {
        void this.databaseService
          .reconcileDurableSnapshotIfNeeded()
          .catch(() => undefined);
      } else {
        await this.databaseService.reconcileDurableSnapshotIfNeeded();
      }
    }

    return this.lastReport;
  }

  public getMigrationSummary(): MigrationSummaryReport {
    return this.lastReport;
  }
}
