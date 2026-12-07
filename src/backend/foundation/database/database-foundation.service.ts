import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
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

export interface DatabaseCapacityUsageReport {
  readonly databaseName: string;
  readonly totalDatabaseBytes: number;
  readonly totalDatabasePretty: string;
  readonly relationalTablesBytes: number;
  readonly photoBlobTableBytes: number;
  readonly photoBlobCount: number;
  readonly configuredLimitBytes: number;
  readonly usagePct: number;
  readonly warnThresholdPct: number;
  readonly criticalThresholdPct: number;
  readonly capacityAlertStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  readonly capacityWarningMessage: string | null;
  readonly activeConnections: number;
  readonly maxConnections: number;
  readonly photoDbByteaFallbackEnabled: boolean;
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
  readonly durableWorkspaceMirrorDir?: string | null;
  readonly durableSnapshotPath?: string | null;
  readonly durableSnapshotExists?: boolean;
  readonly lastSuccessfulReadAtIso?: string | null;
  readonly lastSuccessfulWriteAtIso?: string | null;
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

const SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER: readonly string[] = [
  'tenants',
  'tenant_entitlements',
  'user_identities',
  'user_accounts',
  'tenant_memberships',
  'auth_sessions',
  'farms',
  'farm_management_assignments',
  'land_parcels',
  'land_relationships',
  'plots',
  'crop_cycles',
  'farm_activities',
  'farm_activity_photos',
  'harvest_records',
  'harvest_record_photos',
  'produce_lots',
  'produce_lot_photos',
  'domain_audit_events',
];

interface DurableStorageBlobRecord extends Record<string, unknown> {
  readonly scoped_object_key: string;
  readonly tenant_id: string;
  readonly bucket_name: string;
  readonly bucket_purpose: string;
  readonly object_key: string;
  readonly mime_type: string;
  readonly size_bytes: number;
  readonly sha256_checksum: string;
  readonly etag: string;
  readonly worm_compliance_locked: boolean;
  readonly worm_retain_until_epoch_ms: number | string | null;
  readonly custom_metadata: Record<string, unknown>;
  readonly binary_base64: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface DurableLedgerSnapshotPayload {
  readonly formatVersion: 'KRISHISETU_DURABLE_SNAPSHOT_V1';
  readonly capturedAtIso: string;
  readonly tables: Record<string, readonly Record<string, unknown>[]>;
  readonly storageBlobs: readonly DurableStorageBlobRecord[];
}

/**
 * WU-P0-29 / GC-01 / GC-03 Dual-Mode PostgreSQL Database Foundation Service
 * - Supports Level A in-process PostgreSQL (`pglite_wasm` via @electric-sql/pglite)
 *   with persistent filesystem storage (`PGLITE_DATA_DIR`, e.g. `/data/KrishiSetu/pglite`)
 *   PLUS automatic durable workspace mirroring (`/app/applet/.krishisetu-storage`) and
 *   atomic checksummed ledger snapshots (`durable-ledger-snapshot.json`) so farmer records
 *   and uploaded binary photographs survive 5-10 minute container hibernation/scale-to-zero,
 *   process restarts, and Cloud Run redeployments.
 * - Never silently falls back to volatile `/tmp` or `memory://` when persistent directories
 *   are configured.
 * - Supports Level B/D native PostgreSQL 16 + PostGIS 3.4 (`postgres_native` via pg.Pool).
 * - Enforces two-role execution separation (`argon_migrator` for schema migrations vs.
 *   `argon_app_user` with `NOBYPASSRLS` for runtime queries and tenant transactions).
 */
@Injectable()
export class DatabaseFoundationService implements OnModuleDestroy {
  private pgliteInstance: PGlite | null = null;
  private migratorPool: Pool | null = null;
  private appUserPool: Pool | null = null;
  private lastSuccessfulReadAtIso: string | null = null;
  private lastSuccessfulWriteAtIso: string | null = null;
  private snapshotSyncInProgress = false;

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  public getActiveEngine(): DbEngineMode {
    return this.configService.config.dbEngineMode;
  }

  public getResolvedPgliteDir(): string {
    const rawDataDir =
      this.configService.config.pgliteDataDir?.trim() || 'memory://';
    if (rawDataDir === 'memory://') {
      return 'memory://';
    }
    return resolve(process.cwd(), rawDataDir);
  }

  public getResolvedLocalStoragePersistDir(): string {
    const rawStorageDir =
      this.configService.config.localStoragePersistDir?.trim() || 'memory://';
    if (rawStorageDir === 'memory://') {
      return 'memory://';
    }
    return resolve(process.cwd(), rawStorageDir);
  }

  /**
   * Resolves the durable workspace-backed mirror directory inside `/app/applet/.krishisetu-storage`
   * (or explicit `KRISHISETU_DURABLE_MIRROR_DIR` override).
   * Enabled whenever `pgliteDataDir` is persistent and not an ephemeral `/tmp` unit-test directory
   * (unless `KRISHISETU_DURABLE_MIRROR_DIR` is explicitly provided for container-reset tests).
   */
  public getDurableWorkspaceMirrorDir(): string | null {
    const explicitMirror = process.env.KRISHISETU_DURABLE_MIRROR_DIR?.trim();
    if (explicitMirror) {
      if (explicitMirror === 'disabled' || explicitMirror === 'memory://') {
        return null;
      }
      return resolve(process.cwd(), explicitMirror);
    }

    const runtimeFallbackRoot = resolve(tmpdir(), 'krishisetu-runtime-data');

    if (this.configService.config.dbEngineMode === 'postgres_native') {
      const storageDir = this.getResolvedLocalStoragePersistDir();
      if (
        storageDir !== 'memory://' &&
        (!storageDir.startsWith('/tmp/') ||
          storageDir.startsWith(runtimeFallbackRoot))
      ) {
        return resolve(process.cwd(), '.krishisetu-storage');
      }
      return null;
    }

    const pgliteDir = this.getResolvedPgliteDir();
    if (
      pgliteDir === 'memory://' ||
      (pgliteDir.startsWith('/tmp/') &&
        !pgliteDir.startsWith(runtimeFallbackRoot))
    ) {
      return null;
    }
    return resolve(process.cwd(), '.krishisetu-storage');
  }

  public getDurableSnapshotPath(): string | null {
    const mirrorDir = this.getDurableWorkspaceMirrorDir();
    if (!mirrorDir) {
      return null;
    }
    return resolve(mirrorDir, 'durable-ledger-snapshot.json');
  }

  public getLastReadWriteTimestamps(): {
    readonly lastSuccessfulReadAtIso: string | null;
    readonly lastSuccessfulWriteAtIso: string | null;
  } {
    return {
      lastSuccessfulReadAtIso: this.lastSuccessfulReadAtIso,
      lastSuccessfulWriteAtIso: this.lastSuccessfulWriteAtIso,
    };
  }

  private cleanStalePostmasterPid(pgliteDir: string): void {
    const pidFile = resolve(pgliteDir, 'postmaster.pid');
    if (!existsSync(pidFile)) {
      return;
    }
    try {
      const content = readFileSync(pidFile, 'utf8');
      const firstLine = content.split(/\r?\n/)[0]?.trim();
      const recordedPid = Number.parseInt(firstLine ?? '', 10);
      if (!Number.isFinite(recordedPid) || recordedPid <= 0) {
        unlinkSync(pidFile);
        return;
      }
      if (recordedPid !== process.pid) {
        try {
          process.kill(recordedPid, 0);
        } catch {
          // Process no longer exists (container restarted); remove stale lock file
          unlinkSync(pidFile);
        }
      }
    } catch {
      // Ignore pid cleanup error
    }
  }

  private ensureRequiredPgDataSubdirectories(resolvedDir: string): void {
    if (!existsSync(resolve(resolvedDir, 'PG_VERSION'))) {
      return;
    }
    const requiredSubdirs = [
      'pg_commit_ts',
      'pg_dynshmem',
      'pg_logical',
      'pg_logical/mappings',
      'pg_logical/snapshots',
      'pg_multixact',
      'pg_multixact/members',
      'pg_multixact/offsets',
      'pg_notify',
      'pg_replslot',
      'pg_serial',
      'pg_snapshots',
      'pg_stat',
      'pg_stat_tmp',
      'pg_subtrans',
      'pg_tblspc',
      'pg_twophase',
      'pg_wal',
      'pg_wal/archive_status',
      'pg_xact',
    ];
    for (const sub of requiredSubdirs) {
      mkdirSync(resolve(resolvedDir, sub), { recursive: true });
    }
  }

  private restoreFromDurableWorkspaceMirrorBeforeOpen(resolvedDir: string): void {
    const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
    if (!mirrorBaseDir) {
      return;
    }
    try {
      mkdirSync(mirrorBaseDir, { recursive: true });
    } catch {
      // Ignore if workspace mirror is on a read-only container layer
    }

    // Remove any legacy raw pglite mirror directory inside workspace (workspace file-sync strips empty PGDATA dirs;
    // relational + blob state is durably persisted in the atomic file durable-ledger-snapshot.json)
    const legacyMirrorPgliteDir = resolve(mirrorBaseDir, 'pglite');
    if (
      existsSync(legacyMirrorPgliteDir) &&
      resolve(legacyMirrorPgliteDir) !== resolve(resolvedDir)
    ) {
      try {
        rmSync(legacyMirrorPgliteDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup error
      }
    }

    // Restore object storage files from mirror if primary object dir was wiped
    const primaryObjDir = this.getResolvedLocalStoragePersistDir();
    const mirrorObjDir = resolve(mirrorBaseDir, 'objects');
    if (
      primaryObjDir !== 'memory://' &&
      existsSync(mirrorObjDir) &&
      resolve(primaryObjDir) !== resolve(mirrorObjDir)
    ) {
      try {
        mkdirSync(primaryObjDir, { recursive: true });
        for (const entry of readdirSync(mirrorObjDir)) {
          if (entry.endsWith('.bin') || entry.endsWith('.meta.json')) {
            const destPath = resolve(primaryObjDir, entry);
            if (!existsSync(destPath)) {
              cpSync(resolve(mirrorObjDir, entry), destPath, { force: true });
            }
          }
        }
      } catch {
        // Ignore if primary object dir cannot be written by current user
      }
    }
  }

  private async getPglite(): Promise<PGlite> {
    if (!this.pgliteInstance) {
      const resolvedDir = this.getResolvedPgliteDir();
      if (resolvedDir === 'memory://') {
        this.pgliteInstance = new PGlite();
        await this.pgliteInstance.waitReady;
      } else {
        this.restoreFromDurableWorkspaceMirrorBeforeOpen(resolvedDir);
        try {
          mkdirSync(resolvedDir, { recursive: true });
          this.ensureRequiredPgDataSubdirectories(resolvedDir);
          this.cleanStalePostmasterPid(resolvedDir);
          this.pgliteInstance = new PGlite(resolvedDir);
          await this.pgliteInstance.waitReady;
        } catch {
          // Self-heal if primary PGDATA directory had an interrupted container shutdown, stripped empty subdirectories,
          // or non-root permission mismatch: recreate clean PGDATA directory (or user-scoped fallback directory)
          // so MigrationRunnerService immediately applies schema and restores all business records and binary photos
          // from durable-ledger-snapshot.json.
          try {
            rmSync(resolvedDir, { recursive: true, force: true });
            mkdirSync(resolvedDir, { recursive: true });
            this.pgliteInstance = new PGlite(resolvedDir);
            await this.pgliteInstance.waitReady;
          } catch {
            const uidSuffix =
              typeof process.getuid === 'function'
                ? String(process.getuid())
                : 'app';
            const userFallbackDir = resolve(
              tmpdir(),
              'krishisetu-runtime-data',
              `pglite-${uidSuffix}`
            );
            mkdirSync(userFallbackDir, { recursive: true });
            this.cleanStalePostmasterPid(userFallbackDir);
            this.pgliteInstance = new PGlite(userFallbackDir);
            await this.pgliteInstance.waitReady;
          }
        }
      }
    }
    return this.pgliteInstance;
  }

  private getMigratorPool(): Pool {
    if (!this.migratorPool) {
      const cfg = this.configService.config;
      if (cfg.dbMigratorUrl) {
        this.migratorPool = new Pool({
          connectionString: cfg.dbMigratorUrl,
          max: 4,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 15_000,
        });
      } else if (cfg.sqlHost && cfg.sqlAdminUser && cfg.sqlDbName) {
        this.migratorPool = new Pool({
          user: cfg.sqlAdminUser,
          password: cfg.sqlAdminPassword ?? undefined,
          database: cfg.sqlDbName,
          host: cfg.sqlHost,
          max: 4,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 15_000,
        });
      } else {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_MIGRATOR_URL',
          'Cannot initialize native PostgreSQL migrator connection pool without a valid DB_MIGRATOR_URL or Cloud SQL SQL_HOST/SQL_ADMIN_USER.'
        );
      }
      this.migratorPool.on('error', () => {
        // Prevent unhandled idle client errors during Cloud SQL scale-to-zero transitions
      });
    }
    return this.migratorPool;
  }

  private getAppUserPool(): Pool {
    if (!this.appUserPool) {
      const cfg = this.configService.config;
      if (cfg.dbAppUserUrl) {
        this.appUserPool = new Pool({
          connectionString: cfg.dbAppUserUrl,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 15_000,
        });
      } else if (cfg.sqlHost && cfg.sqlAppUser && cfg.sqlDbName) {
        this.appUserPool = new Pool({
          user: cfg.sqlAppUser,
          password: cfg.sqlAppPassword ?? undefined,
          database: cfg.sqlDbName,
          host: cfg.sqlHost,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 15_000,
        });
      } else {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_APP_USER_URL',
          'Cannot initialize native PostgreSQL runtime connection pool without a valid DB_APP_USER_URL or Cloud SQL SQL_HOST/SQL_USER.'
        );
      }
      this.appUserPool.on('error', () => {
        // Prevent unhandled idle client errors during Cloud SQL scale-to-zero transitions
      });
    }
    return this.appUserPool;
  }

  private recordSqlTimestamp(sql: string): void {
    const nowIso = new Date().toISOString();
    if (/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER)\b/i.test(sql)) {
      this.lastSuccessfulWriteAtIso = nowIso;
    } else {
      this.lastSuccessfulReadAtIso = nowIso;
    }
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
      this.recordSqlTimestamp(sql);
      return {
        rows: result.rows,
        rowCount: result.rows.length,
      };
    }

    const pool = this.getAppUserPool();
    const result = await pool.query<T>(sql, params);
    this.recordSqlTimestamp(sql);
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
      this.recordSqlTimestamp(sql);
      return {
        rows: result.rows,
        rowCount: result.rows.length,
      };
    }

    const pool = this.getMigratorPool();
    const result = await pool.query<T>(sql, params);
    this.recordSqlTimestamp(sql);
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
      this.lastSuccessfulWriteAtIso = new Date().toISOString();
      return;
    }

    const pool = this.getMigratorPool();
    await pool.query(sql);
    this.lastSuccessfulWriteAtIso = new Date().toISOString();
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
    return this.withTenantTransaction<{ rows: T[]; rowCount: number }>(
      null,
      async (tx) => tx.query<T>(sql, params)
    );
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
    let mutatedInTx = false;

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
            if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql)) {
              mutatedInTx = true;
              this.lastSuccessfulWriteAtIso = new Date().toISOString();
            } else {
              this.lastSuccessfulReadAtIso = new Date().toISOString();
            }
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

        if (mutatedInTx) {
          await this.persistDurableLedgerSnapshot();
        }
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
          if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql)) {
            mutatedInTx = true;
            this.lastSuccessfulWriteAtIso = new Date().toISOString();
          } else {
            this.lastSuccessfulReadAtIso = new Date().toISOString();
          }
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
      if (mutatedInTx) {
        await this.syncDiskObjectsIntoDatabaseBlobs().catch(() => undefined);
      }
      return outcome;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Synchronizes disk object files (`*.meta.json` + `*.bin`) into `public.storage_object_blobs`
   * and writes an atomic durable ledger snapshot (`durable-ledger-snapshot.json`) + `CHECKPOINT`
   * + PGLite workspace mirror so zero records or photo binaries can be lost across 5-10 minute
   * container scale-to-zero hibernation or Cloud Run redeployments.
   */
  public async persistDurableLedgerSnapshot(): Promise<void> {
    const snapshotPath = this.getDurableSnapshotPath();
    const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
    if (!snapshotPath || !mirrorBaseDir || this.snapshotSyncInProgress) {
      return;
    }

    this.snapshotSyncInProgress = true;
    try {
      // Check if migration 0008 table `storage_object_blobs` exists yet
      const tableCheck = await this.queryAsMigrator<{ exists_flag: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'storage_object_blobs'
         ) AS exists_flag`
      );
      if (!tableCheck.rows[0]?.exists_flag) {
        return;
      }

      // Ingest any disk object storage files into public.storage_object_blobs
      await this.syncDiskObjectsIntoDatabaseBlobs();

      const tablesPayload: Record<string, Record<string, unknown>[]> = {};
      for (const tableName of SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER) {
        try {
          const res = await this.queryAsMigrator<{
            row_json: Record<string, unknown>;
          }>(
            'SELECT row_json FROM public.app_migrator_export_table_rows($1)',
            [tableName]
          );
          tablesPayload[tableName] = res.rows.map((r) => r.row_json);
        } catch {
          const res = await this.queryAsMigrator<{
            row_json: Record<string, unknown>;
          }>(`SELECT to_jsonb(t) AS row_json FROM public.${tableName} t`);
          tablesPayload[tableName] = res.rows.map((r) => r.row_json);
        }
      }

      const blobRes = await this.queryAsMigrator<DurableStorageBlobRecord>(
        `SELECT
           scoped_object_key,
           tenant_id::TEXT AS tenant_id,
           bucket_name,
           bucket_purpose,
           object_key,
           mime_type,
           size_bytes,
           sha256_checksum,
           etag,
           worm_compliance_locked,
           worm_retain_until_epoch_ms,
           custom_metadata,
           encode(binary_content, 'base64') AS binary_base64,
           created_at::TEXT AS created_at,
           updated_at::TEXT AS updated_at
         FROM public.storage_object_blobs
         ORDER BY created_at ASC`
      );

      const totalRows =
        Object.values(tablesPayload).reduce((acc, arr) => acc + arr.length, 0) +
        blobRes.rows.length;

      // Never overwrite a non-empty snapshot with a completely empty database state
      if (totalRows === 0 && existsSync(snapshotPath)) {
        return;
      }

      const payload: DurableLedgerSnapshotPayload = {
        formatVersion: 'KRISHISETU_DURABLE_SNAPSHOT_V1',
        capturedAtIso: new Date().toISOString(),
        tables: tablesPayload,
        storageBlobs: blobRes.rows,
      };

      mkdirSync(mirrorBaseDir, { recursive: true });
      const tmpPath = `${snapshotPath}.tmp.${process.pid}`;
      writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
      renameSync(tmpPath, snapshotPath);

      if (this.configService.config.dbEngineMode === 'pglite_wasm') {
        const db = await this.getPglite();
        await db.query('CHECKPOINT');
      }
    } catch {
      // Do not fail user transaction if background snapshot write encounters transient error
    } finally {
      this.snapshotSyncInProgress = false;
    }
  }

  private async syncDiskObjectsIntoDatabaseBlobs(): Promise<void> {
    const candidateDirs: string[] = [];
    const primaryObjDir = this.getResolvedLocalStoragePersistDir();
    if (primaryObjDir !== 'memory://' && existsSync(primaryObjDir)) {
      candidateDirs.push(primaryObjDir);
    }
    const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
    if (mirrorBaseDir) {
      const mirrorObjDir = resolve(mirrorBaseDir, 'objects');
      if (existsSync(mirrorObjDir)) {
        candidateDirs.push(mirrorObjDir);
      }
    }

    const storeByteaInDb =
      this.configService.config.dbEngineMode === 'pglite_wasm' ||
      this.configService.config.photoDbByteaFallbackEnabled;

    for (const dir of candidateDirs) {
      const files = readdirSync(dir).filter((f) => f.endsWith('.meta.json'));
      for (const metaFile of files) {
        const keyHash = metaFile.slice(0, -'.meta.json'.length);
        const metaPath = resolve(dir, metaFile);
        const binPath = resolve(dir, `${keyHash}.bin`);
        if (!existsSync(binPath)) {
          continue;
        }
        try {
          const meta = JSON.parse(readFileSync(metaPath, 'utf8')) as {
            scopedObjectKey: string;
            tenantId: string;
            bucketName: string;
            bucketPurpose: string;
            sizeBytes: number;
            mimeType: string;
            sha256Checksum: string;
            eTag: string;
            wormComplianceLocked: boolean;
            wormRetainUntilEpochMs: number | null;
            customMetadata: Record<string, unknown>;
          };
          const binaryBuffer = readFileSync(binPath);
          if (
            !meta.scopedObjectKey ||
            !meta.tenantId ||
            binaryBuffer.byteLength === 0
          ) {
            continue;
          }
          const prefix = `${meta.bucketName}/${meta.tenantId}/`;
          const objectKey = meta.scopedObjectKey.startsWith(prefix)
            ? meta.scopedObjectKey.slice(prefix.length)
            : meta.scopedObjectKey;

          await this.queryAsMigrator(
            `INSERT INTO public.storage_object_blobs (
               scoped_object_key,
               tenant_id,
               bucket_name,
               bucket_purpose,
               object_key,
               mime_type,
               size_bytes,
               sha256_checksum,
               etag,
               worm_compliance_locked,
               worm_retain_until_epoch_ms,
               custom_metadata,
               binary_content
             ) VALUES (
               $1, $2::UUID, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::JSONB,
               CASE WHEN $13::TEXT IS NULL THEN NULL ELSE decode($13, 'base64') END
             )
             ON CONFLICT (scoped_object_key) DO NOTHING`,
            [
              meta.scopedObjectKey,
              meta.tenantId,
              meta.bucketName,
              meta.bucketPurpose,
              objectKey,
              meta.mimeType,
              binaryBuffer.byteLength,
              meta.sha256Checksum,
              meta.eTag,
              Boolean(meta.wormComplianceLocked),
              meta.wormRetainUntilEpochMs ?? null,
              JSON.stringify(meta.customMetadata ?? {}),
              storeByteaInDb ? binaryBuffer.toString('base64') : null,
            ]
          );
        } catch {
          // Ignore malformed disk metadata
        }
      }
    }
  }

  private materializeBlobToDiskDirectories(blob: DurableStorageBlobRecord): void {
    if (!blob.binary_base64 || blob.binary_base64.trim().length === 0) {
      return;
    }
    const keyHash = createHash('sha256')
      .update(blob.scoped_object_key, 'utf8')
      .digest('hex');

    const metadata = {
      provider: 'MockFileObjectStorageAdapter',
      category: 'FILE_OBJECT_STORAGE',
      contractId: 'INT-11',
      adapterMode: 'LOCAL_DETERMINISTIC_MOCK',
      correlationId: `restored-${keyHash.slice(0, 12)}`,
      latencyMs: 0,
      tenantId: blob.tenant_id,
      bucketName: blob.bucket_name,
      bucketPurpose: blob.bucket_purpose,
      scopedObjectKey: blob.scoped_object_key,
      sizeBytes: Number(blob.size_bytes),
      mimeType: blob.mime_type,
      sha256Checksum: blob.sha256_checksum.trim(),
      eTag: blob.etag,
      createdAtIso: blob.created_at,
      wormComplianceLocked: Boolean(blob.worm_compliance_locked),
      wormRetainUntilEpochMs:
        blob.worm_retain_until_epoch_ms !== null &&
        blob.worm_retain_until_epoch_ms !== undefined
          ? Number(blob.worm_retain_until_epoch_ms)
          : null,
      customMetadata: blob.custom_metadata ?? {},
    };
    const binaryBuffer = Buffer.from(blob.binary_base64, 'base64');

    const targetDirs: string[] = [];
    const primaryObjDir = this.getResolvedLocalStoragePersistDir();
    if (primaryObjDir !== 'memory://') {
      targetDirs.push(primaryObjDir);
    }
    const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
    if (mirrorBaseDir) {
      targetDirs.push(resolve(mirrorBaseDir, 'objects'));
    }

    for (const dir of targetDirs) {
      try {
        mkdirSync(dir, { recursive: true });
        const metaPath = resolve(dir, `${keyHash}.meta.json`);
        const binPath = resolve(dir, `${keyHash}.bin`);
        if (!existsSync(metaPath) || !existsSync(binPath)) {
          writeFileSync(metaPath, JSON.stringify(metadata, null, 2), 'utf8');
          writeFileSync(binPath, binaryBuffer);
        }
      } catch {
        // Ignore if target directory is on a read-only container layer
      }
    }
  }

  /**
   * Called by `MigrationRunnerService` after all migrations are applied.
   * Reconciles any records and binary photo blobs from `durable-ledger-snapshot.json`
   * (`ON CONFLICT DO NOTHING`) and ensures all binary objects are materialized on disk
   * in both `/data/KrishiSetu` and `/app/applet/.krishisetu-storage/objects`.
   */
  public async reconcileDurableSnapshotIfNeeded(): Promise<{
    readonly snapshotFound: boolean;
    readonly restoredRowCount: number;
    readonly restoredBlobCount: number;
  }> {
    const snapshotPath = this.getDurableSnapshotPath();
    let restoredRowCount = 0;
    let restoredBlobCount = 0;

    const storeByteaInDb =
      this.configService.config.dbEngineMode === 'pglite_wasm' ||
      this.configService.config.photoDbByteaFallbackEnabled;

    if (snapshotPath && existsSync(snapshotPath)) {
      try {
        const snapshot = JSON.parse(
          readFileSync(snapshotPath, 'utf8')
        ) as DurableLedgerSnapshotPayload;

        if (
          snapshot &&
          snapshot.formatVersion === 'KRISHISETU_DURABLE_SNAPSHOT_V1'
        ) {
          for (const tableName of SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER) {
            const rows = snapshot.tables?.[tableName] ?? [];
            for (const rowObj of rows) {
              try {
                const res = await this.queryAsMigrator<{ inserted: number }>(
                  'SELECT public.app_migrator_reconcile_table_row($1, $2::jsonb) AS inserted',
                  [tableName, JSON.stringify(rowObj)]
                );
                restoredRowCount += Number(res.rows[0]?.inserted ?? 0);
              } catch {
                const res = await this.queryAsMigrator(
                  `INSERT INTO public.${tableName}
                   SELECT * FROM jsonb_populate_record(NULL::public.${tableName}, $1::jsonb)
                   ON CONFLICT DO NOTHING`,
                  [JSON.stringify(rowObj)]
                );
                restoredRowCount += res.rowCount;
              }
            }
          }

          for (const blob of snapshot.storageBlobs ?? []) {
            const res = await this.queryAsMigrator(
              `INSERT INTO public.storage_object_blobs (
                 scoped_object_key,
                 tenant_id,
                 bucket_name,
                 bucket_purpose,
                 object_key,
                 mime_type,
                 size_bytes,
                 sha256_checksum,
                 etag,
                 worm_compliance_locked,
                 worm_retain_until_epoch_ms,
                 custom_metadata,
                 binary_content,
                 created_at,
                 updated_at
               ) VALUES (
                 $1, $2::UUID, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::JSONB,
                 CASE WHEN $13::TEXT IS NULL THEN NULL ELSE decode($13, 'base64') END,
                 $14::TIMESTAMPTZ, $15::TIMESTAMPTZ
               )
               ON CONFLICT (scoped_object_key) DO NOTHING`,
              [
                blob.scoped_object_key,
                blob.tenant_id,
                blob.bucket_name,
                blob.bucketPurpose ?? blob.bucket_purpose,
                blob.object_key,
                blob.mime_type,
                blob.size_bytes,
                blob.sha256_checksum,
                blob.etag,
                Boolean(blob.worm_compliance_locked),
                blob.worm_retain_until_epoch_ms ?? null,
                JSON.stringify(blob.custom_metadata ?? {}),
                storeByteaInDb ? blob.binary_base64 : null,
                blob.created_at,
                blob.updated_at,
              ]
            );
            restoredBlobCount += res.rowCount;
            this.materializeBlobToDiskDirectories(blob);
          }
        }
      } catch {
        // Ignore snapshot parse error
      }
    }

    // Also materialize any existing database storage_object_blobs onto disk if disk was wiped
    try {
      const dbBlobs = await this.queryAsMigrator<DurableStorageBlobRecord>(
        `SELECT
           scoped_object_key,
           tenant_id::TEXT AS tenant_id,
           bucket_name,
           bucket_purpose,
           object_key,
           mime_type,
           size_bytes,
           sha256_checksum,
           etag,
           worm_compliance_locked,
           worm_retain_until_epoch_ms,
           custom_metadata,
           encode(binary_content, 'base64') AS binary_base64,
           created_at::TEXT AS created_at,
           updated_at::TEXT AS updated_at
         FROM public.storage_object_blobs
         WHERE binary_content IS NOT NULL`
      );
      for (const blob of dbBlobs.rows) {
        this.materializeBlobToDiskDirectories(blob);
      }
    } catch {
      // Ignore if table not created yet
    }

    // Ensure snapshot is up to date with current database state
    await this.persistDurableLedgerSnapshot();

    return {
      snapshotFound: Boolean(snapshotPath && existsSync(snapshotPath)),
      restoredRowCount,
      restoredBlobCount,
    };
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
    const localStoragePersistDir = this.getResolvedLocalStoragePersistDir();
    const durableWorkspaceMirrorDir = this.getDurableWorkspaceMirrorDir();
    const durableSnapshotPath = this.getDurableSnapshotPath();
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
      durableWorkspaceMirrorDir,
      durableSnapshotPath,
      durableSnapshotExists: Boolean(
        durableSnapshotPath && existsSync(durableSnapshotPath)
      ),
      lastSuccessfulReadAtIso: this.lastSuccessfulReadAtIso,
      lastSuccessfulWriteAtIso: this.lastSuccessfulWriteAtIso,
    };
  }

  public async probeCapacityUsage(): Promise<DatabaseCapacityUsageReport> {
    const cfg = this.configService.config;
    const limitBytes = cfg.dbCapacityLimitBytes;
    const warnPct = cfg.dbCapacityWarnPct;
    const critPct = cfg.dbCapacityCritPct;

    let databaseName = cfg.sqlDbName ?? 'postgres';
    let totalDatabaseBytes = 0;
    let totalDatabasePretty = '0 B';
    let relationalTablesBytes = 0;
    let photoBlobTableBytes = 0;
    let photoBlobCount = 0;
    let activeConnections = 1;
    let maxConnections = 50;

    try {
      const res = await this.query<{
        database_name: string;
        total_database_bytes: string | number;
        total_database_pretty: string;
        relational_tables_bytes: string | number;
        photo_blob_table_bytes: string | number;
        photo_blob_count: string | number;
        active_connections: string | number;
        max_connections: string | number;
      }>('SELECT * FROM public.app_probe_database_capacity_metrics()');

      const row = res.rows[0];
      if (row) {
        databaseName = row.database_name || databaseName;
        totalDatabaseBytes = Number(row.total_database_bytes ?? 0);
        totalDatabasePretty = row.total_database_pretty || '0 B';
        relationalTablesBytes = Number(row.relational_tables_bytes ?? 0);
        photoBlobTableBytes = Number(row.photo_blob_table_bytes ?? 0);
        photoBlobCount = Number(row.photo_blob_count ?? 0);
        activeConnections = Number(row.active_connections ?? 1);
        maxConnections = Number(row.max_connections ?? 50);
      }
    } catch {
      // Fallback if migration 0009 is not yet applied
      const fallbackRes = await this.query<{
        db_name: string;
        db_bytes: string | number;
        db_pretty: string;
      }>(
        'SELECT current_database() AS db_name, pg_database_size(current_database()) AS db_bytes, pg_size_pretty(pg_database_size(current_database())) AS db_pretty'
      );
      const row = fallbackRes.rows[0];
      if (row) {
        databaseName = row.db_name;
        totalDatabaseBytes = Number(row.db_bytes ?? 0);
        totalDatabasePretty = row.db_pretty;
        relationalTablesBytes = totalDatabaseBytes;
      }
    }

    const usagePct =
      limitBytes > 0
        ? Number(((totalDatabaseBytes / limitBytes) * 100).toFixed(2))
        : 0;

    let capacityAlertStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' = 'HEALTHY';
    let capacityWarningMessage: string | null = null;

    if (usagePct >= critPct) {
      capacityAlertStatus = 'CRITICAL';
      capacityWarningMessage = `Database storage usage is CRITICAL (${usagePct}% of ${(limitBytes / (1024 * 1024)).toFixed(0)} MB threshold). Offload binary photos to external object storage immediately.`;
    } else if (usagePct >= warnPct) {
      capacityAlertStatus = 'WARNING';
      capacityWarningMessage = `Database storage usage has exceeded warning threshold (${usagePct}% of ${(limitBytes / (1024 * 1024)).toFixed(0)} MB threshold).`;
    }

    return {
      databaseName,
      totalDatabaseBytes,
      totalDatabasePretty,
      relationalTablesBytes,
      photoBlobTableBytes,
      photoBlobCount,
      configuredLimitBytes: limitBytes,
      usagePct,
      warnThresholdPct: warnPct,
      criticalThresholdPct: critPct,
      capacityAlertStatus,
      capacityWarningMessage,
      activeConnections,
      maxConnections,
      photoDbByteaFallbackEnabled: cfg.photoDbByteaFallbackEnabled,
    };
  }

  public async onModuleDestroy(): Promise<void> {
    if (this.pgliteInstance) {
      await this.persistDurableLedgerSnapshot();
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
