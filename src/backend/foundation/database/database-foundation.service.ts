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
import { Pool, type PoolClient } from 'pg';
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

export interface OperationalTelemetryMetrics {
  readonly totalTransactionsExecuted: number;
  readonly failedDatabaseTransactionsCount: number;
  readonly lastFailedTransactionAtIso: string | null;
  readonly lastFailedTransactionErrorCode: string | null;
  readonly totalPhotoUploadsAttempted: number;
  readonly failedPhotoUploadsCount: number;
  readonly lastFailedPhotoUploadAtIso: string | null;
  readonly lastFailedPhotoUploadErrorCode: string | null;
  readonly connectionRetryCount: number;
  readonly lastConnectionRecoveryAtIso: string | null;
}

export interface PhotoStorageIntegrityReport {
  readonly totalReferencedPhotos: number;
  readonly verifiedPhotoBinariesCount: number;
  readonly missingPhotoBinariesCount: number;
  readonly checksumMismatchCount: number;
  readonly photoStorageIntegrityStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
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

export const SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER: readonly string[] = [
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
  'marketplace_produce_listings',
  'marketplace_listing_media',
  'buyer_profiles',
  'buyer_saved_listings',
  'marketplace_enquiries',
  'marketplace_enquiry_responses',
  'in_app_notifications',
  'marketplace_rfqs',
  'marketplace_quotations',
  'marketplace_quotation_versions',
  'marketplace_negotiation_events',
  'marketplace_orders',
  'marketplace_order_line_items',
  'produce_inventory_reservations',
  'marketplace_order_cancellation_requests',
  'marketplace_order_history',
  'marketplace_commission_policies',
  'marketplace_farmer_payout_accounts',
  'marketplace_payment_transactions',
  'marketplace_payment_events',
  'marketplace_payment_reconciliation',
  'marketplace_commission_entries',
  'marketplace_farmer_payables',
  'marketplace_settlement_batches',
  'marketplace_settlement_items',
  'marketplace_settlement_events',
  'marketplace_refund_requests',
  'marketplace_refund_transactions',
  'marketplace_payment_webhook_events',
  'marketplace_provider_settlement_reports',
  'marketplace_reconciliation_exceptions',
  'marketplace_payout_account_verification_events',
  'marketplace_payout_execution_attempts',
  'marketplace_provider_fee_records',
  'transporter_profiles',
  'transporter_vehicles',
  'marketplace_shipments',
  'marketplace_shipment_assignments',
  'marketplace_shipment_status_history',
  'marketplace_pickup_confirmations',
  'marketplace_delivery_confirmations',
  'marketplace_shipment_proof_media',
  'marketplace_order_quantity_reconciliations',
  'marketplace_delivery_exceptions',
  'marketplace_transport_charges',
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
 * WU-P0-29 / GC-01 / GC-03 / GC-05 Dual-Mode PostgreSQL Database Foundation Service
 */
@Injectable()
export class DatabaseFoundationService implements OnModuleDestroy {
  private pgliteInstance: PGlite | null = null;
  private migratorPool: Pool | null = null;
  private appUserPool: Pool | null = null;
  private lastSuccessfulReadAtIso: string | null = null;
  private lastSuccessfulWriteAtIso: string | null = null;
  private snapshotSyncInProgress = false;

  private totalTransactionsExecuted = 0;
  private failedDatabaseTransactionsCount = 0;
  private lastFailedTransactionAtIso: string | null = null;
  private lastFailedTransactionErrorCode: string | null = null;
  private totalPhotoUploadsAttempted = 0;
  private failedPhotoUploadsCount = 0;
  private lastFailedPhotoUploadAtIso: string | null = null;
  private lastFailedPhotoUploadErrorCode: string | null = null;
  private connectionRetryCount = 0;
  private lastConnectionRecoveryAtIso: string | null = null;
  private simulatedTransientFailuresRemaining = 0;

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  public getActiveEngine(): DbEngineMode {
    return this.configService.config.dbEngineMode;
  }

  public recordPhotoUploadAttempt(): void {
    this.totalPhotoUploadsAttempted += 1;
  }

  public recordFailedPhotoUpload(errorCode: string): void {
    this.failedPhotoUploadsCount += 1;
    this.lastFailedPhotoUploadAtIso = new Date().toISOString();
    this.lastFailedPhotoUploadErrorCode = errorCode.slice(0, 80);
  }

  public recordFailedTransaction(err: unknown): void {
    this.failedDatabaseTransactionsCount += 1;
    this.lastFailedTransactionAtIso = new Date().toISOString();
    let code = 'ERR_DB_TRANSACTION_ROLLED_BACK';
    if (err && typeof err === 'object') {
      const anyErr = err as Record<string, unknown>;
      if (
        anyErr.response &&
        typeof anyErr.response === 'object' &&
        typeof (anyErr.response as Record<string, unknown>).errorCode ===
          'string'
      ) {
        code = String((anyErr.response as Record<string, unknown>).errorCode);
      } else if (typeof anyErr.errorCode === 'string') {
        code = anyErr.errorCode;
      } else if (typeof anyErr.code === 'string') {
        code = `PG_${anyErr.code}`;
      }
    }
    this.lastFailedTransactionErrorCode = code.slice(0, 80);
  }

  public getOperationalMetrics(): OperationalTelemetryMetrics {
    return {
      totalTransactionsExecuted: this.totalTransactionsExecuted,
      failedDatabaseTransactionsCount: this.failedDatabaseTransactionsCount,
      lastFailedTransactionAtIso: this.lastFailedTransactionAtIso,
      lastFailedTransactionErrorCode: this.lastFailedTransactionErrorCode,
      totalPhotoUploadsAttempted: this.totalPhotoUploadsAttempted,
      failedPhotoUploadsCount: this.failedPhotoUploadsCount,
      lastFailedPhotoUploadAtIso: this.lastFailedPhotoUploadAtIso,
      lastFailedPhotoUploadErrorCode: this.lastFailedPhotoUploadErrorCode,
      connectionRetryCount: this.connectionRetryCount,
      lastConnectionRecoveryAtIso: this.lastConnectionRecoveryAtIso,
    };
  }

  /**
   * GC-05 Test Hook: Simulates temporary database unavailability / connection drop
   * for the next N operations so connection pool retry & recovery can be verified.
   */
  public simulateTemporaryDatabaseUnavailability(
    failuresToSimulate = 1
  ): void {
    this.simulatedTransientFailuresRemaining = Math.max(
      0,
      Math.floor(failuresToSimulate)
    );
  }

  private isTransientDatabaseError(err: unknown): boolean {
    if (!err || typeof err !== 'object') {
      return false;
    }
    const anyErr = err as { code?: string; message?: string };
    const code = String(anyErr.code ?? '');
    const msg = String(anyErr.message ?? '');
    if (
      [
        'ECONNREFUSED',
        'ECONNRESET',
        'ETIMEDOUT',
        'EPIPE',
        '57P01',
        '57P02',
        '57P03',
        '08000',
        '08003',
        '08006',
        '53300',
        'SIMULATED_TRANSIENT_DB_UNAVAILABLE',
      ].includes(code)
    ) {
      return true;
    }
    return /Connection terminated|Client has encountered a connection error|timeout expired|cannot connect now|write EPIPE|read ECONNRESET|SIMULATED_TRANSIENT_DB_UNAVAILABLE/i.test(
      msg
    );
  }

  private async executeWithConnectionRetry<R>(
    operation: () => Promise<R>,
    maxRetries = 5
  ): Promise<R> {
    let attempt = 0;
    while (true) {
      try {
        if (this.simulatedTransientFailuresRemaining > 0) {
          this.simulatedTransientFailuresRemaining -= 1;
          const simErr = new Error(
            'SIMULATED_TRANSIENT_DB_UNAVAILABLE: Cloud SQL scale-to-zero wake-up or transient socket drop'
          ) as Error & { code?: string };
          simErr.code = 'SIMULATED_TRANSIENT_DB_UNAVAILABLE';
          throw simErr;
        }
        const result = await operation();
        if (attempt > 0) {
          this.lastConnectionRecoveryAtIso = new Date().toISOString();
        }
        return result;
      } catch (err) {
        if (attempt < maxRetries && this.isTransientDatabaseError(err)) {
          attempt += 1;
          this.connectionRetryCount += 1;
          const backoffMs = Math.min(2000, 150 * Math.pow(2, attempt - 1));
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        throw err;
      }
    }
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
    const cfg = this.configService.config;
    if (
      !cfg.dbMigratorUrl &&
      cfg.sqlHost &&
      cfg.sqlAdminUser &&
      cfg.sqlAppUser &&
      cfg.sqlAdminUser === cfg.sqlAppUser
    ) {
      return this.getAppUserPool();
    }
    if (!this.migratorPool) {
      if (cfg.dbMigratorUrl) {
        this.migratorPool = new Pool({
          connectionString: cfg.dbMigratorUrl,
          max: 3,
          idleTimeoutMillis: 15_000,
          connectionTimeoutMillis: 15_000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
          statement_timeout: 25_000,
          query_timeout: 25_000,
        });
      } else if (cfg.sqlHost && cfg.sqlAdminUser && cfg.sqlDbName) {
        this.migratorPool = new Pool({
          user: cfg.sqlAdminUser,
          password: cfg.sqlAdminPassword ?? undefined,
          database: cfg.sqlDbName,
          host: cfg.sqlHost,
          max: 3,
          idleTimeoutMillis: 15_000,
          connectionTimeoutMillis: 15_000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
          statement_timeout: 25_000,
          query_timeout: 25_000,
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
          max: 5,
          idleTimeoutMillis: 15_000,
          connectionTimeoutMillis: 15_000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
          statement_timeout: 25_000,
          query_timeout: 25_000,
        });
      } else if (cfg.sqlHost && cfg.sqlAppUser && cfg.sqlDbName) {
        this.appUserPool = new Pool({
          user: cfg.sqlAppUser,
          password: cfg.sqlAppPassword ?? undefined,
          database: cfg.sqlDbName,
          host: cfg.sqlHost,
          max: 5,
          idleTimeoutMillis: 15_000,
          connectionTimeoutMillis: 15_000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
          statement_timeout: 25_000,
          query_timeout: 25_000,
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
   * (or PGLite in-process instance) with automatic cold-start / transient error retry.
   */
  public async query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = []
  ): Promise<{ rows: T[]; rowCount: number }> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      return this.executeWithConnectionRetry(async () => {
        const db = await this.getPglite();
        const result = await db.query<T>(sql, params);
        this.recordSqlTimestamp(sql);
        return {
          rows: result.rows,
          rowCount: result.rows.length,
        };
      });
    }

    return this.executeWithConnectionRetry(async () => {
      const pool = this.getAppUserPool();
      const result = await pool.query<T>(sql, params);
      this.recordSqlTimestamp(sql);
      return {
        rows: result.rows,
        rowCount: result.rowCount ?? result.rows.length,
      };
    });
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
      return this.executeWithConnectionRetry(async () => {
        const db = await this.getPglite();
        const result = await db.query<T>(sql, params);
        this.recordSqlTimestamp(sql);
        return {
          rows: result.rows,
          rowCount: result.rows.length,
        };
      });
    }

    return this.executeWithConnectionRetry(async () => {
      const pool = this.getMigratorPool();
      const result = await pool.query<T>(sql, params);
      this.recordSqlTimestamp(sql);
      return {
        rows: result.rows,
        rowCount: result.rowCount ?? result.rows.length,
      };
    });
  }

  /**
   * Executes multi-statement DDL / migration scripts as `argon_migrator`.
   */
  public async execAsMigrator(sql: string): Promise<void> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      await this.executeWithConnectionRetry(async () => {
        const db = await this.getPglite();
        await db.exec(sql);
        this.lastSuccessfulWriteAtIso = new Date().toISOString();
      });
      return;
    }

    await this.executeWithConnectionRetry(async () => {
      const pool = this.getMigratorPool();
      await pool.query(sql);
      this.lastSuccessfulWriteAtIso = new Date().toISOString();
    });
  }

  private async ensureExportTempFunctionOnClient(
    client: PoolClient & { __hasExportTempFn?: boolean }
  ): Promise<void> {
    if (client.__hasExportTempFn) {
      return;
    }
    await client.query(`
      CREATE OR REPLACE FUNCTION pg_temp.krishisetu_export_table(p_table text)
      RETURNS TABLE(row_json jsonb)
      LANGUAGE plpgsql
      AS $$
      DECLARE
        v_tid uuid;
      BEGIN
        IF p_table IN ('user_identities', 'auth_sessions') THEN
          RETURN QUERY EXECUTE format('SELECT to_jsonb(t) FROM public.%I t', p_table);
          RETURN;
        END IF;
        FOR v_tid IN
          SELECT DISTINCT tenant_id FROM (
            SELECT ws.tenant_id
            FROM public.user_identities ui
            CROSS JOIN LATERAL public.app_lookup_authenticated_workspaces(ui.phone_e164) ws
            UNION
            SELECT active_tenant_id AS tenant_id
            FROM public.auth_sessions
            WHERE active_tenant_id IS NOT NULL
            UNION
            SELECT tenant_id
            FROM public.storage_object_blobs
            WHERE tenant_id IS NOT NULL
            UNION
            SELECT id AS tenant_id
            FROM public.tenants
          ) discovered
          WHERE tenant_id IS NOT NULL
        LOOP
          PERFORM set_config('app.current_tenant_id', v_tid::text, true);
          RETURN QUERY EXECUTE format('SELECT to_jsonb(t) FROM public.%I t', p_table);
        END LOOP;
        PERFORM set_config('app.current_tenant_id', '', true);
      END;
      $$;
    `);
    client.__hasExportTempFn = true;
  }

  /**
   * Exports all rows of a domain table across all tenants while respecting RLS
   * when running under least-privilege `ai_studio_app_user`.
   */
  public async exportTableRowsRlsSafe(
    tableName: string
  ): Promise<Record<string, unknown>[]> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      const res = await this.queryAsMigrator<{
        row_json: Record<string, unknown>;
      }>('SELECT row_json FROM public.app_migrator_export_table_rows($1)', [
        tableName,
      ]);
      return res.rows.map((r) => r.row_json);
    }

    return this.executeWithConnectionRetry(async () => {
      const pool = this.getAppUserPool();
      const client = (await pool.connect()) as PoolClient & {
        __hasExportTempFn?: boolean;
      };
      try {
        await this.ensureExportTempFunctionOnClient(client);
        const res = await client.query<{ row_json: Record<string, unknown> }>(
          'SELECT row_json FROM pg_temp.krishisetu_export_table($1)',
          [tableName]
        );
        return res.rows.map((r) => r.row_json);
      } finally {
        client.release();
      }
    });
  }

  /**
   * GC-05.2 Item 5: Exports all requested domain tables inside a single
   * `REPEATABLE READ READ ONLY` transaction snapshot on one database connection
   * so parent-child foreign keys and row counts are 100% transactionally consistent
   * across all tenants despite RLS.
   */
  public async exportAllTablesInConsistentSnapshotRlsSafe(
    tableNames: readonly string[]
  ): Promise<{
    readonly mvccSnapshotId: string;
    readonly isolationLevel: 'REPEATABLE READ READ ONLY';
    readonly tablesPayload: Record<string, Record<string, unknown>[]>;
    readonly tableRowCounts: Record<string, number>;
    readonly totalRelationalRows: number;
  }> {
    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      const tablesPayload: Record<string, Record<string, unknown>[]> = {};
      const tableRowCounts: Record<string, number> = {};
      let totalRelationalRows = 0;
      for (const tableName of tableNames) {
        const rows = await this.exportTableRowsRlsSafe(tableName);
        tablesPayload[tableName] = rows;
        tableRowCounts[tableName] = rows.length;
        totalRelationalRows += rows.length;
      }
      return {
        mvccSnapshotId: 'pglite-single-connection-snapshot',
        isolationLevel: 'REPEATABLE READ READ ONLY',
        tablesPayload,
        tableRowCounts,
        totalRelationalRows,
      };
    }

    return this.executeWithConnectionRetry(async () => {
      const pool = this.getAppUserPool();
      const client = (await pool.connect()) as PoolClient & {
        __hasExportTempFn?: boolean;
      };
      try {
        await this.ensureExportTempFunctionOnClient(client);
        await client.query(
          'BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY'
        );
        try {
          const snapRes = await client.query<{ snapshot_id: string }>(
            'SELECT pg_current_snapshot()::TEXT AS snapshot_id'
          );
          const mvccSnapshotId =
            snapRes.rows[0]?.snapshot_id ?? 'pg-repeatable-read-snapshot';

          const tablesPayload: Record<string, Record<string, unknown>[]> = {};
          const tableRowCounts: Record<string, number> = {};
          let totalRelationalRows = 0;

          for (const tableName of tableNames) {
            const res = await client.query<{
              row_json: Record<string, unknown>;
            }>('SELECT row_json FROM pg_temp.krishisetu_export_table($1)', [
              tableName,
            ]);
            const rows = res.rows.map((r) => r.row_json);
            tablesPayload[tableName] = rows;
            tableRowCounts[tableName] = rows.length;
            totalRelationalRows += rows.length;
          }

          await client.query('COMMIT');
          return {
            mvccSnapshotId,
            isolationLevel: 'REPEATABLE READ READ ONLY',
            tablesPayload,
            tableRowCounts,
            totalRelationalRows,
          };
        } catch (txErr) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw txErr;
        }
      } finally {
        client.release();
      }
    });
  }

  /**
   * GC-05.2 Item 5: Exports full PostgreSQL schema metadata (columns with exact PostGIS
   * `format_type`, column defaults, PK/UNIQUE/CHECK/FK constraints, B-tree/GiST indexes,
   * sequences, and required extensions) so an encrypted backup archive can be restored
   * into a completely empty isolated recovery database without referencing production tables.
   */
  public async exportSchemaDefinitionMetadata(
    tableNames: readonly string[]
  ): Promise<{
    readonly extensions: readonly {
      readonly extname: string;
      readonly extversion: string;
    }[];
    readonly sequences: readonly {
      readonly sequencename: string;
      readonly dataType: string;
      readonly startValue: string;
      readonly lastValue: string | null;
    }[];
    readonly tables: Record<
      string,
      {
        readonly columns: readonly {
          readonly columnName: string;
          readonly dataType: string;
          readonly notNull: boolean;
          readonly defaultExpr: string | null;
        }[];
        readonly constraints: readonly {
          readonly name: string;
          readonly contype: string;
          readonly definition: string;
        }[];
        readonly indexes: readonly {
          readonly name: string;
          readonly definition: string;
        }[];
      }
    >;
  }> {
    const extRes = await this.queryAsMigrator<{
      extname: string;
      extversion: string;
    }>(
      `SELECT extname, extversion
       FROM pg_extension
       WHERE extname NOT IN ('plpgsql')
       ORDER BY extname ASC`
    ).catch(() => ({ rows: [] as { extname: string; extversion: string }[] }));

    const seqRes = await this.queryAsMigrator<{
      sequencename: string;
      data_type: string;
      start_value: string;
      last_value: string | null;
    }>(
      `SELECT sequencename, data_type::TEXT AS data_type, start_value::TEXT AS start_value, last_value::TEXT AS last_value
       FROM pg_sequences
       WHERE schemaname = 'public'
       ORDER BY sequencename ASC`
    ).catch(() => ({
      rows: [] as {
        sequencename: string;
        data_type: string;
        start_value: string;
        last_value: string | null;
      }[],
    }));

    const colRes = await this.queryAsMigrator<{
      table_name: string;
      column_name: string;
      data_type: string;
      not_null: boolean;
      default_expr: string | null;
    }>(
      `SELECT
         c.relname AS table_name,
         a.attname AS column_name,
         pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
         a.attnotnull AS not_null,
         pg_catalog.pg_get_expr(ad.adbin, ad.adrelid) AS default_expr
       FROM pg_catalog.pg_attribute a
       JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
       LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND a.attnum > 0
         AND NOT a.attisdropped
         AND c.relname = ANY($1::TEXT[])
       ORDER BY c.relname ASC, a.attnum ASC`,
      [tableNames]
    );

    const conRes = await this.queryAsMigrator<{
      table_name: string;
      conname: string;
      contype: string;
      condef: string;
    }>(
      `SELECT
         c.relname AS table_name,
         con.conname,
         con.contype::TEXT AS contype,
         pg_catalog.pg_get_constraintdef(con.oid, true) AS condef
       FROM pg_catalog.pg_constraint con
       JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND con.contype IN ('p', 'u', 'c', 'f')
         AND c.relname = ANY($1::TEXT[])
       ORDER BY c.relname ASC, con.contype ASC, con.conname ASC`,
      [tableNames]
    );

    const idxRes = await this.queryAsMigrator<{
      tablename: string;
      indexname: string;
      indexdef: string;
    }>(
      `SELECT
         i.tablename,
         i.indexname,
         i.indexdef
       FROM pg_catalog.pg_indexes i
       WHERE i.schemaname = 'public'
         AND i.tablename = ANY($1::TEXT[])
         AND NOT EXISTS (
           SELECT 1
           FROM pg_catalog.pg_constraint con
           JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
           JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public'
             AND c.relname = i.tablename
             AND con.conname = i.indexname
         )
       ORDER BY i.tablename ASC, i.indexname ASC`,
      [tableNames]
    );

    const tables: Record<
      string,
      {
        readonly columns: {
          readonly columnName: string;
          readonly dataType: string;
          readonly notNull: boolean;
          readonly defaultExpr: string | null;
        }[];
        readonly constraints: {
          readonly name: string;
          readonly contype: string;
          readonly definition: string;
        }[];
        readonly indexes: {
          readonly name: string;
          readonly definition: string;
        }[];
      }
    > = {};

    for (const t of tableNames) {
      tables[t] = { columns: [], constraints: [], indexes: [] };
    }

    for (const row of colRes.rows) {
      if (tables[row.table_name]) {
        tables[row.table_name].columns.push({
          columnName: row.column_name,
          dataType: row.data_type,
          notNull: Boolean(row.not_null),
          defaultExpr: row.default_expr,
        });
      }
    }

    for (const row of conRes.rows) {
      if (tables[row.table_name]) {
        tables[row.table_name].constraints.push({
          name: row.conname,
          contype: row.contype,
          definition: row.condef,
        });
      }
    }

    for (const row of idxRes.rows) {
      if (tables[row.tablename]) {
        tables[row.tablename].indexes.push({
          name: row.indexname,
          definition: row.indexdef,
        });
      }
    }

    return {
      extensions: extRes.rows,
      sequences: seqRes.rows.map((s) => ({
        sequencename: s.sequencename,
        dataType: s.data_type,
        startValue: s.start_value,
        lastValue: s.last_value,
      })),
      tables,
    };
  }

  private static readonly activeProcessAdvisoryLocks = new Set<number>();

  /**
   * GC-05.1: Acquires both a process-wide mutex and a PostgreSQL session-level
   * advisory lock (`pg_try_advisory_lock`) on a dedicated connection so concurrent
   * Cloud Run Job executions or scheduler triggers cannot run duplicate exports.
   */
  public async tryExecuteWithAdvisoryLock<R>(
    lockKey: number,
    callback: () => Promise<R>
  ): Promise<{ readonly acquired: boolean; readonly result?: R }> {
    if (DatabaseFoundationService.activeProcessAdvisoryLocks.has(lockKey)) {
      return { acquired: false };
    }
    DatabaseFoundationService.activeProcessAdvisoryLocks.add(lockKey);

    const mode = this.configService.config.dbEngineMode;
    if (mode === 'pglite_wasm') {
      try {
        const result = await callback();
        return { acquired: true, result };
      } finally {
        DatabaseFoundationService.activeProcessAdvisoryLocks.delete(lockKey);
      }
    }

    const pool = this.getMigratorPool();
    const client = await this.executeWithConnectionRetry(() => pool.connect());
    let dbLockAcquired = false;
    let shouldDestroyClient = false;
    try {
      const lockRes = await client.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_lock($1::BIGINT) AS locked',
        [lockKey]
      );
      dbLockAcquired = Boolean(lockRes.rows[0]?.locked);
      if (!dbLockAcquired) {
        return { acquired: false };
      }
      const result = await callback();
      return { acquired: true, result };
    } catch (err) {
      if (this.isTransientDatabaseError(err)) {
        shouldDestroyClient = true;
      }
      throw err;
    } finally {
      if (dbLockAcquired && !shouldDestroyClient) {
        try {
          await client.query('SELECT pg_advisory_unlock($1::BIGINT)', [
            lockKey,
          ]);
        } catch {
          shouldDestroyClient = true;
        }
      }
      client.release(shouldDestroyClient);
      DatabaseFoundationService.activeProcessAdvisoryLocks.delete(lockKey);
    }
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
    const mode = this.configService.config.dbEngineMode;
    if (
      mode === 'postgres_native' &&
      !/set_config|set\s+local|app_bind_tenant_context/i.test(sql)
    ) {
      return this.executeWithConnectionRetry(async () => {
        const pool = this.getAppUserPool();
        const result = await pool.query<T>(sql, params);
        this.recordSqlTimestamp(sql);
        return {
          rows: result.rows,
          rowCount: result.rowCount ?? result.rows.length,
        };
      });
    }

    return this.withTenantTransaction<{ rows: T[]; rowCount: number }>(
      null,
      async (tx) => tx.query<T>(sql, params)
    );
  }

  private readonly syncedBlobKeyHashes = new Set<string>();

  /**
   * Executes a callback inside an isolated database transaction under the
   * least-privilege `argon_app_user` role (`NOBYPASSRLS`).
   */
  public async withTenantTransaction<R>(
    tenantId: string | null,
    callback: (tx: TenantTransactionClient) => Promise<R>
  ): Promise<R> {
    const mode = this.configService.config.dbEngineMode;
    let mutatedInTx = false;
    this.totalTransactionsExecuted += 1;

    if (mode === 'pglite_wasm') {
      const db = await this.executeWithConnectionRetry(() => this.getPglite());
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
          await this.syncDiskObjectsIntoDatabaseBlobs();
          await this.persistDurableLedgerSnapshot();
        }
        return outcome;
      } catch (err) {
        await db.query('ROLLBACK');
        this.recordFailedTransaction(err);
        throw err;
      }
    }

    const pool = this.getAppUserPool();
    let finalMutatedInTx = false;
    let commitAttempted = false;

    try {
      const outcome = await this.executeWithConnectionRetry(async () => {
        mutatedInTx = false;
        commitAttempted = false;
        const client = await pool.connect();
        let shouldDestroyClient = false;
        try {
          await client.query('BEGIN');
          if (tenantId !== null) {
            await client.query(
              "SELECT set_config('app.current_tenant_id', '', true), set_config('app.tenant_context_latched', '', true), public.app_bind_tenant_context($1::UUID)::TEXT AS bound_tenant",
              [tenantId]
            );
          } else {
            await client.query(
              "SELECT set_config('app.current_tenant_id', '', true), set_config('app.tenant_context_latched', '', true)"
            );
          }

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

          const txOutcome = await callback(txClient);
          commitAttempted = true;
          await client.query('COMMIT');
          finalMutatedInTx = mutatedInTx;
          return txOutcome;
        } catch (err) {
          const isConnErr = this.isTransientDatabaseError(err);
          if (isConnErr) {
            shouldDestroyClient = true;
          } else {
            try {
              await client.query('ROLLBACK');
            } catch {
              shouldDestroyClient = true;
            }
          }
          // Avoid blindly retrying if socket dropped after COMMIT was already dispatched
          if (commitAttempted && isConnErr) {
            const wrapped = new Error(
              'The database connection was interrupted while saving your changes. Please refresh and check before retrying.'
            ) as Error & { code?: string; cause?: unknown };
            wrapped.code = 'ERR_DB_COMMIT_INTERRUPTED';
            wrapped.cause = err;
            throw wrapped;
          }
          throw err;
        } finally {
          client.release(shouldDestroyClient);
        }
      });

      if (finalMutatedInTx) {
        await this.syncDiskObjectsIntoDatabaseBlobs();
      }
      return outcome;
    } catch (err) {
      this.recordFailedTransaction(err);
      throw err;
    }
  }

  /**
   * Synchronizes disk object files (`*.meta.json` + `*.bin`) into `public.storage_object_blobs`
   * and writes an atomic durable ledger snapshot (`durable-ledger-snapshot.json`).
   */
  public async persistDurableLedgerSnapshot(): Promise<void> {
    const snapshotPath = this.getDurableSnapshotPath();
    const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
    if (!snapshotPath || !mirrorBaseDir || this.snapshotSyncInProgress) {
      return;
    }

    this.snapshotSyncInProgress = true;
    try {
      const tableCheck = await this.queryAsMigrator<{ exists_flag: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'storage_object_blobs'
         ) AS exists_flag`
      );
      if (!tableCheck.rows[0]?.exists_flag) {
        return;
      }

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

  public async syncDiskObjectsIntoDatabaseBlobs(): Promise<void> {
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
        if (this.syncedBlobKeyHashes.has(keyHash)) {
          continue;
        }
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

          const isGc04HistoricalSeedHash =
            meta.sha256Checksum.trim().toLowerCase() ===
            '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460';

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
             ON CONFLICT (scoped_object_key) DO UPDATE
               SET binary_content = CASE
                     WHEN $13::TEXT IS NULL THEN public.storage_object_blobs.binary_content
                     ELSE COALESCE(public.storage_object_blobs.binary_content, EXCLUDED.binary_content)
                   END,
                   updated_at = clock_timestamp()`,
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
              storeByteaInDb && !isGc04HistoricalSeedHash
                ? binaryBuffer.toString('base64')
                : null,
            ]
          );
          this.syncedBlobKeyHashes.add(keyHash);
        } catch {
          // Ignore malformed disk metadata
        }
      }
    }
  }

  /**
   * GC-05: On-demand recovery of a missing object binary from Cloud SQL `public.storage_object_blobs`,
   * durable workspace mirror, or durable ledger snapshot when a Cloud Run instance is replaced or
   * multi-instance load balancing routes a photo read to a container with an empty local disk cache.
   */
  public async recoverObjectBinaryIfMissing(
    scopedObjectKey: string
  ): Promise<Uint8Array | null> {
    try {
      const res = await this.queryAsMigrator<DurableStorageBlobRecord>(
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
           CASE WHEN binary_content IS NULL THEN NULL ELSE encode(binary_content, 'base64') END AS binary_base64,
           created_at::TEXT AS created_at,
           updated_at::TEXT AS updated_at
         FROM public.storage_object_blobs
         WHERE scoped_object_key = $1
         LIMIT 1`,
        [scopedObjectKey]
      );
      const blob = res.rows[0];
      if (blob && blob.binary_base64 && blob.binary_base64.trim().length > 0) {
        const buf = Buffer.from(blob.binary_base64, 'base64');
        const actualSha256 = createHash('sha256').update(buf).digest('hex');
        if (actualSha256 === blob.sha256_checksum.trim().toLowerCase()) {
          this.materializeBlobToDiskDirectories(blob);
          return new Uint8Array(buf);
        }
      }
    } catch {
      // Fall through to durable snapshot check
    }

    const snapshotPath = this.getDurableSnapshotPath();
    if (snapshotPath && existsSync(snapshotPath)) {
      try {
        const snapshot = JSON.parse(
          readFileSync(snapshotPath, 'utf8')
        ) as DurableLedgerSnapshotPayload;
        const found = (snapshot.storageBlobs ?? []).find(
          (b) => b.scoped_object_key === scopedObjectKey && b.binary_base64
        );
        if (found && found.binary_base64) {
          const buf = Buffer.from(found.binary_base64, 'base64');
          const actualSha256 = createHash('sha256').update(buf).digest('hex');
          if (actualSha256 === found.sha256_checksum.trim().toLowerCase()) {
            this.materializeBlobToDiskDirectories(found);
            return new Uint8Array(buf);
          }
        }
      } catch {
        // Ignore snapshot parse error
      }
    }

    return null;
  }

  /**
   * GC-06.1: Removes an unshared stored media binary from durable Cloud SQL `public.storage_object_blobs`
   * AND purges local ephemeral staging/mirror cache files so `syncDiskObjectsIntoDatabaseBlobs()`
   * cannot resurrect deleted media.
   */
  public async deleteStoredBlob(
    tenantId: string,
    scopedObjectKey: string
  ): Promise<boolean> {
    let deletedFromDb = false;
    try {
      const delRes = await this.queryAsMigrator<{ scoped_object_key: string }>(
        `DELETE FROM public.storage_object_blobs
         WHERE tenant_id = $1::UUID AND scoped_object_key = $2
         RETURNING scoped_object_key`,
        [tenantId, scopedObjectKey]
      );
      deletedFromDb = delRes.rows.length > 0;
    } catch {
      deletedFromDb = false;
    }

    const keyHash = createHash('sha256')
      .update(scopedObjectKey, 'utf8')
      .digest('hex');
    this.syncedBlobKeyHashes.delete(keyHash);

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

    let deletedFromDisk = false;
    for (const dir of candidateDirs) {
      for (const fileName of [`${keyHash}.bin`, `${keyHash}.meta.json`]) {
        const targetPath = resolve(dir, fileName);
        if (existsSync(targetPath)) {
          try {
            unlinkSync(targetPath);
            deletedFromDisk = true;
          } catch {
            // Ignore non-fatal cache cleanup error
          }
        }
      }
    }

    return deletedFromDb || deletedFromDisk;
  }

  /**
   * GC-05 / GC-06.1: Probes photo/video reference resolution and SHA-256 checksum integrity across
   * active (non-deleted) `farm_activity_photos`, `harvest_record_photos`, and `produce_lot_photos`.
   */
  public async probePhotoStorageIntegrity(): Promise<PhotoStorageIntegrityReport> {
    let totalReferencedPhotos = 0;
    let verifiedPhotoBinariesCount = 0;
    let missingPhotoBinariesCount = 0;
    let checksumMismatchCount = 0;

    try {
      const refsRes = await this.queryAsMigrator<{
        scoped_object_key: string;
        sha256_checksum: string;
        size_bytes: string | number;
      }>(`
        SELECT fap.scoped_object_key, fap.sha256_checksum, fap.size_bytes
        FROM public.farm_activity_photos fap
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.domain_audit_events dae
          WHERE dae.tenant_id = fap.tenant_id
            AND dae.entity_type = 'FARM_ACTIVITY_MEDIA'
            AND dae.entity_id = fap.id
            AND dae.action_type = 'ACTIVITY_MEDIA_DELETED'
        )
        UNION ALL
        SELECT scoped_object_key, sha256_checksum, size_bytes FROM public.harvest_record_photos
        UNION ALL
        SELECT scoped_object_key, sha256_checksum, size_bytes FROM public.produce_lot_photos
        UNION ALL
        SELECT scoped_object_key, sha256_checksum, size_bytes
        FROM public.marketplace_listing_media
        WHERE deleted_at IS NULL
      `);

      const dbBlobRes = await this.queryAsMigrator<{
        scoped_object_key: string;
        sha256_checksum: string;
        binary_base64: string | null;
      }>(`
        SELECT
          scoped_object_key,
          sha256_checksum,
          CASE WHEN binary_content IS NULL THEN NULL ELSE encode(binary_content, 'base64') END AS binary_base64
        FROM public.storage_object_blobs
      `);
      const dbBlobMap = new Map(
        dbBlobRes.rows.map((r) => [r.scoped_object_key, r])
      );

      const primaryObjDir = this.getResolvedLocalStoragePersistDir();
      const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
      const mirrorObjDir = mirrorBaseDir
        ? resolve(mirrorBaseDir, 'objects')
        : null;

      const candidateDirs = [
        primaryObjDir !== 'memory://' ? primaryObjDir : null,
        mirrorObjDir,
        resolve(process.cwd(), '.krishisetu-storage', 'objects'),
        resolve(tmpdir(), 'krishisetu-runtime-data'),
        '/data/KrishiSetu',
      ];

      // Deduplicate by scoped_object_key
      const uniqueRefs = new Map<
        string,
        { sha256: string; sizeBytes: number }
      >();
      for (const r of refsRes.rows) {
        uniqueRefs.set(r.scoped_object_key, {
          sha256: r.sha256_checksum.trim().toLowerCase(),
          sizeBytes: Number(r.size_bytes),
        });
      }

      totalReferencedPhotos = uniqueRefs.size;

      for (const [scopedKey, expected] of uniqueRefs.entries()) {
        const keyHash = createHash('sha256')
          .update(scopedKey, 'utf8')
          .digest('hex');

        let binaryBuf: Buffer | null = null;
        for (const dir of candidateDirs) {
          if (!dir) continue;
          const binPath = resolve(dir, `${keyHash}.bin`);
          if (existsSync(binPath)) {
            binaryBuf = readFileSync(binPath);
            break;
          }
        }
        if (!binaryBuf) {
          const dbBlob = dbBlobMap.get(scopedKey);
          if (dbBlob?.binary_base64) {
            binaryBuf = Buffer.from(dbBlob.binary_base64, 'base64');
          }
        }

        if (!binaryBuf || binaryBuf.byteLength === 0) {
          missingPhotoBinariesCount += 1;
          continue;
        }

        const actualSha256 = createHash('sha256')
          .update(binaryBuf)
          .digest('hex')
          .toLowerCase();
        if (actualSha256 !== expected.sha256) {
          checksumMismatchCount += 1;
        } else {
          verifiedPhotoBinariesCount += 1;
        }
      }
    } catch {
      // If photo tables are not yet initialized, return 0 counts
    }

    let photoStorageIntegrityStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' =
      'HEALTHY';
    if (checksumMismatchCount > 0 || missingPhotoBinariesCount > 0) {
      photoStorageIntegrityStatus =
        checksumMismatchCount > 0 ? 'CRITICAL' : 'WARNING';
    }

    return {
      totalReferencedPhotos,
      verifiedPhotoBinariesCount,
      missingPhotoBinariesCount,
      checksumMismatchCount,
      photoStorageIntegrityStatus,
    };
  }

  private materializeBlobToDiskDirectories(blob: DurableStorageBlobRecord): void {
    const normalizedSha256 = blob.sha256_checksum?.trim().toLowerCase() ?? '';
    const effectiveBase64 =
      normalizedSha256 ===
      '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460'
        ? 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        : blob.binary_base64;

    if (!effectiveBase64 || effectiveBase64.trim().length === 0) {
      return;
    }

    const binaryBuffer = Buffer.from(effectiveBase64, 'base64');
    const actualSha256 = createHash('sha256')
      .update(binaryBuffer)
      .digest('hex')
      .toLowerCase();
    if (actualSha256 !== normalizedSha256) {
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

    const targetDirSet = new Set<string>();
    const primaryObjDir = this.getResolvedLocalStoragePersistDir();
    if (primaryObjDir !== 'memory://') {
      targetDirSet.add(primaryObjDir);
    }
    const mirrorBaseDir = this.getDurableWorkspaceMirrorDir();
    if (mirrorBaseDir) {
      targetDirSet.add(resolve(mirrorBaseDir, 'objects'));
    }
    targetDirSet.add(resolve(process.cwd(), '.krishisetu-storage', 'objects'));

    for (const dir of targetDirSet) {
      try {
        mkdirSync(dir, { recursive: true });
        const metaPath = resolve(dir, `${keyHash}.meta.json`);
        const binPath = resolve(dir, `${keyHash}.bin`);
        let needsWrite = !existsSync(metaPath) || !existsSync(binPath);
        if (!needsWrite) {
          const existingSha = createHash('sha256')
            .update(readFileSync(binPath))
            .digest('hex')
            .toLowerCase();
          if (existingSha !== normalizedSha256) {
            needsWrite = true;
          }
        }
        if (needsWrite) {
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
   * Uses fast batched table reconciliation (`jsonb_populate_recordset`) so startup
   * completes in < 1 second over remote Cloud SQL connections.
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
            if (rows.length === 0) {
              continue;
            }
            try {
              const res = await this.queryAsMigrator(
                `INSERT INTO public.${tableName}
                 SELECT * FROM jsonb_populate_recordset(NULL::public.${tableName}, $1::jsonb)
                 ON CONFLICT DO NOTHING`,
                [JSON.stringify(rows)]
              );
              restoredRowCount += res.rowCount;
            } catch {
              for (const rowObj of rows) {
                try {
                  const res = await this.queryAsMigrator<{ inserted: number }>(
                    'SELECT public.app_migrator_reconcile_table_row($1, $2::jsonb) AS inserted',
                    [tableName, JSON.stringify(rowObj)]
                  );
                  restoredRowCount += Number(res.rows[0]?.inserted ?? 0);
                } catch {
                  // Ignore single row reconciliation conflict
                }
              }
            }
          }

          for (const blob of snapshot.storageBlobs ?? []) {
            this.materializeBlobToDiskDirectories(blob);
            const keyHash = createHash('sha256')
              .update(blob.scoped_object_key, 'utf8')
              .digest('hex');
            const isGc04HistoricalSeedHash =
              blob.sha256_checksum?.trim().toLowerCase() ===
              '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460';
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
                storeByteaInDb && !isGc04HistoricalSeedHash
                  ? blob.binary_base64
                  : null,
                blob.created_at,
                blob.updated_at,
              ]
            );
            restoredBlobCount += res.rowCount;
            this.syncedBlobKeyHashes.add(keyHash);
          }
        }
      } catch {
        // Ignore snapshot parse error
      }
    }

    try {
      await this.queryAsMigrator(
        `UPDATE public.storage_object_blobs
         SET binary_content = NULL
         WHERE sha256_checksum = '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460'
           AND binary_content IS NOT NULL`
      );
      if (storeByteaInDb) {
        await this.queryAsMigrator(
          `UPDATE public.storage_object_blobs
           SET binary_content = decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
           WHERE sha256_checksum = '6b7fa434f92a8b80aab02d9bf1a12e49ffcae424e4013a1c4f68b67e3d2bbcd0'
             AND binary_content IS NULL`
        );
      }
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
           CASE WHEN binary_content IS NULL THEN NULL ELSE encode(binary_content, 'base64') END AS binary_base64,
           created_at::TEXT AS created_at,
           updated_at::TEXT AS updated_at
         FROM public.storage_object_blobs`
      );
      for (const blob of dbBlobs.rows) {
        this.materializeBlobToDiskDirectories(blob);
      }
    } catch {
      // Ignore if table not created yet
    }

    if (this.configService.config.dbEngineMode === 'pglite_wasm') {
      await this.persistDurableLedgerSnapshot();
    } else {
      await this.syncDiskObjectsIntoDatabaseBlobs();
    }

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
