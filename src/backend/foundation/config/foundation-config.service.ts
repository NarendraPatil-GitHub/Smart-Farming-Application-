import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import {
  FinancialLiveConfigError,
  validateFinancialLiveModeConfiguration,
} from '../../core-domain/finance/payment-provider.adapter';

export type NodeEnvMode = 'development' | 'test' | 'production';
export type DeploymentMode = 'SAAS_SHARED' | 'STANDALONE_DEDICATED';
export type AdapterMode = 'local_mock' | 'cloud_live';
export type DbEngineMode = 'pglite_wasm' | 'postgres_native';

export interface FoundationEnvironmentConfig {
  readonly nodeEnv: NodeEnvMode;
  readonly port: number;
  readonly deploymentMode: DeploymentMode;
  readonly standaloneImplicitTenantId: string | null;
  readonly adapterMode: AdapterMode;
  readonly dbEngineMode: DbEngineMode;
  readonly pgliteDataDir: string;
  readonly localStoragePersistDir: string;
  readonly dbMigratorUrl: string | null;
  readonly dbAppUserUrl: string | null;
  readonly sqlHost: string | null;
  readonly sqlDbName: string | null;
  readonly sqlAdminUser: string | null;
  readonly sqlAdminPassword: string | null;
  readonly sqlAppUser: string | null;
  readonly sqlAppPassword: string | null;
  readonly dbCapacityLimitBytes: number;
  readonly dbCapacityWarnPct: number;
  readonly dbCapacityCritPct: number;
  readonly photoDbByteaFallbackEnabled: boolean;
  readonly localDevKmsKekId: string;
  readonly internalDiagnosticsToken: string | null;
  readonly s3Endpoint: string;
  readonly s3Region: string;
  readonly s3ForcePathStyle: boolean;
  readonly s3MediaBucket: string;
  readonly s3AuditWormBucket: string;
  readonly s3AuditWormRetentionDays: number;
}

export class FoundationConfigError extends Error {
  public readonly errorCode: string;

  constructor(errorCode: string, message: string) {
    super(`[${errorCode}] ${message}`);
    this.name = 'FoundationConfigError';
    this.errorCode = errorCode;
  }
}

const VALID_NODE_ENVS: ReadonlySet<NodeEnvMode> = new Set([
  'development',
  'test',
  'production',
]);

const VALID_DEPLOYMENT_MODES: ReadonlySet<DeploymentMode> = new Set([
  'SAAS_SHARED',
  'STANDALONE_DEDICATED',
]);

const VALID_ADAPTER_MODES: ReadonlySet<AdapterMode> = new Set([
  'local_mock',
  'cloud_live',
]);

const VALID_DB_ENGINE_MODES: ReadonlySet<DbEngineMode> = new Set([
  'pglite_wasm',
  'postgres_native',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FORBIDDEN_SUPERUSER_ROLES: ReadonlySet<string> = new Set([
  'postgres',
  'rds_superuser',
  'cloudsqlsuperuser',
  'root',
]);

/**
 * WU-P0-29 Foundation Configuration & Boot-Time Production Safety Guard
 * Enforces PORT-05 (12-Factor Environment Configuration) and SAFE-01..SAFE-03
 * (Zero-Cost Local Mock Adapter Isolation & Production Fail-Closed Boot Guard).
 */
@Injectable()
export class FoundationConfigService {
  public readonly config: FoundationEnvironmentConfig;

  constructor(rawEnv: Record<string, string | undefined> = process.env) {
    this.config = FoundationConfigService.parseAndValidate(rawEnv);
  }

  private static parsePostgresUrl(
    rawUrl: string,
    envVarName: 'DB_MIGRATOR_URL' | 'DB_APP_USER_URL'
  ): URL {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new FoundationConfigError(
        'ERR_INVALID_DB_CONNECTION_URL',
        `${envVarName} must be a valid PostgreSQL connection URI starting with postgresql:// or postgres://.`
      );
    }

    if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
      throw new FoundationConfigError(
        'ERR_INVALID_DB_CONNECTION_URL',
        `${envVarName} must use the postgresql:// or postgres:// protocol (received: "${parsed.protocol}").`
      );
    }

    if (!parsed.username || parsed.username.trim().length === 0) {
      throw new FoundationConfigError(
        'ERR_INVALID_DB_CONNECTION_URL',
        `${envVarName} must explicitly specify a database role username in the connection URI.`
      );
    }

    if (!parsed.hostname || parsed.hostname.trim().length === 0) {
      throw new FoundationConfigError(
        'ERR_INVALID_DB_CONNECTION_URL',
        `${envVarName} must explicitly specify a database hostname.`
      );
    }

    return parsed;
  }

  public static parseAndValidate(
    rawEnv: Record<string, string | undefined>
  ): FoundationEnvironmentConfig {
    const rawNodeEnv = (rawEnv.NODE_ENV ?? 'development').trim() as NodeEnvMode;
    if (!VALID_NODE_ENVS.has(rawNodeEnv)) {
      throw new FoundationConfigError(
        'ERR_INVALID_NODE_ENV',
        `NODE_ENV must be one of development | test | production (received: "${rawNodeEnv}").`
      );
    }

    const rawDeploymentMode = (
      rawEnv.DEPLOYMENT_MODE ?? 'SAAS_SHARED'
    ).trim() as DeploymentMode;
    if (!VALID_DEPLOYMENT_MODES.has(rawDeploymentMode)) {
      throw new FoundationConfigError(
        'ERR_INVALID_DEPLOYMENT_MODE',
        `DEPLOYMENT_MODE must be SAAS_SHARED or STANDALONE_DEDICATED (received: "${rawDeploymentMode}").`
      );
    }

    const standaloneTenantRaw = rawEnv.STANDALONE_IMPLICIT_TENANT_ID?.trim() ?? '';
    let standaloneImplicitTenantId: string | null = null;
    if (rawDeploymentMode === 'STANDALONE_DEDICATED') {
      const candidate =
        standaloneTenantRaw || '00000000-0000-4000-8000-000000000001';
      if (!UUID_REGEX.test(candidate)) {
        throw new FoundationConfigError(
          'ERR_INVALID_STANDALONE_TENANT_ID',
          `STANDALONE_IMPLICIT_TENANT_ID must be a valid UUID when DEPLOYMENT_MODE=STANDALONE_DEDICATED (received: "${candidate}").`
        );
      }
      standaloneImplicitTenantId = candidate;
    } else if (standaloneTenantRaw) {
      if (!UUID_REGEX.test(standaloneTenantRaw)) {
        throw new FoundationConfigError(
          'ERR_INVALID_STANDALONE_TENANT_ID',
          `STANDALONE_IMPLICIT_TENANT_ID must be a valid UUID (received: "${standaloneTenantRaw}").`
        );
      }
      standaloneImplicitTenantId = standaloneTenantRaw;
    }

    const rawAdapterMode = (
      rawEnv.ADAPTER_MODE ?? 'local_mock'
    ).trim() as AdapterMode;
    if (!VALID_ADAPTER_MODES.has(rawAdapterMode)) {
      throw new FoundationConfigError(
        'ERR_INVALID_ADAPTER_MODE',
        `ADAPTER_MODE must be local_mock or cloud_live (received: "${rawAdapterMode}").`
      );
    }

    const isTestRunner =
      rawNodeEnv === 'test' || Boolean(rawEnv.VITEST);
    const hasCloudSqlSocketVars = Boolean(
      rawEnv.SQL_HOST?.trim() &&
        rawEnv.SQL_DB_NAME?.trim() &&
        rawEnv.SQL_USER?.trim()
    );
    const rawDbEngineMode = (
      rawEnv.DB_ENGINE_MODE ??
      (!isTestRunner && hasCloudSqlSocketVars
        ? 'postgres_native'
        : 'pglite_wasm')
    ).trim() as DbEngineMode;
    if (!VALID_DB_ENGINE_MODES.has(rawDbEngineMode)) {
      throw new FoundationConfigError(
        'ERR_INVALID_DB_ENGINE_MODE',
        `DB_ENGINE_MODE must be pglite_wasm or postgres_native (received: "${rawDbEngineMode}").`
      );
    }

    const hasExplicitBackupEncryptionKey = Boolean(
      rawEnv.BACKUP_ENCRYPTION_KEY?.trim() &&
        !rawEnv.BACKUP_ENCRYPTION_KEY.trim().startsWith('krishisetu-local-dev-mock')
    );
    const localDevKmsKekId = (
      rawEnv.LOCAL_DEV_KMS_KEK_ID ??
      (hasExplicitBackupEncryptionKey
        ? 'krishisetu-prod-secretmanager-backup-kek-v1'
        : 'krishisetu-local-dev-mock-kek-v1')
    ).trim();

    // SAFE-01: Production Boot-Time Mock Adapter Rejection
    if (rawNodeEnv === 'production' && rawAdapterMode === 'local_mock') {
      throw new FoundationConfigError(
        'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
        'SAFE-01 Violation: ADAPTER_MODE="local_mock" is strictly prohibited when NODE_ENV="production". Configure live cloud adapters before booting in production.'
      );
    }

    // SAFE-01 & SAFE-03: Production Boot-Time WASM DB & Dev Secret Rejection
    if (rawNodeEnv === 'production' && rawDbEngineMode === 'pglite_wasm') {
      throw new FoundationConfigError(
        'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
        'SAFE-01 Violation: DB_ENGINE_MODE="pglite_wasm" (Level A in-process WASM) cannot be used when NODE_ENV="production". Use DB_ENGINE_MODE="postgres_native" with PostGIS 3.4.'
      );
    }

    if (
      rawNodeEnv === 'production' &&
      localDevKmsKekId.startsWith('krishisetu-local-dev-mock')
    ) {
      throw new FoundationConfigError(
        'ERR_FATAL_DEV_SECRET_IN_PRODUCTION',
        'SAFE-03 Violation: Local development KMS KEK identifier ("krishisetu-local-dev-mock*") is prohibited when NODE_ENV="production".'
      );
    }

    // GC-12: Fail-closed live payment/payout activation gate & encryption key separation validation
    try {
      validateFinancialLiveModeConfiguration(rawEnv);
    } catch (err) {
      if (err instanceof FinancialLiveConfigError) {
        throw new FoundationConfigError(err.errorCode, err.message);
      }
      throw err;
    }

    // Optional Internal Diagnostics Token (SECURITY-HARDENING-01)
    const rawDiagnosticsToken = rawEnv.INTERNAL_DIAGNOSTICS_TOKEN?.trim() || '';
    let internalDiagnosticsToken: string | null = null;
    if (rawDiagnosticsToken.length > 0) {
      if (rawDiagnosticsToken.length < 16) {
        throw new FoundationConfigError(
          'ERR_INVALID_DIAGNOSTICS_TOKEN',
          'INTERNAL_DIAGNOSTICS_TOKEN must be at least 16 characters when configured.'
        );
      }
      if (
        rawNodeEnv === 'production' &&
        rawDiagnosticsToken.startsWith('local_dev_')
      ) {
        throw new FoundationConfigError(
          'ERR_FATAL_DEV_SECRET_IN_PRODUCTION',
          'SAFE-03 Violation: Local development INTERNAL_DIAGNOSTICS_TOKEN ("local_dev_*") is prohibited when NODE_ENV="production".'
        );
      }
      internalDiagnosticsToken = rawDiagnosticsToken;
    }

    // Conditional Database Connection URL Validation Based on DB_ENGINE_MODE
    const rawMigratorUrl = rawEnv.DB_MIGRATOR_URL?.trim() || '';
    const rawAppUserUrl = rawEnv.DB_APP_USER_URL?.trim() || '';
    const sqlHost = rawEnv.SQL_HOST?.trim() || null;
    const sqlDbName = rawEnv.SQL_DB_NAME?.trim() || null;
    const sqlAppUser = rawEnv.SQL_USER?.trim() || null;
    const sqlAppPassword = rawEnv.SQL_PASSWORD ?? null;
    const explicitSqlAdminUser = rawEnv.SQL_ADMIN_USER?.trim() || null;
    const sqlAdminUser = explicitSqlAdminUser ?? sqlAppUser;
    const sqlAdminPassword =
      rawEnv.SQL_ADMIN_PASSWORD ??
      (explicitSqlAdminUser ? null : sqlAppPassword);

    let dbMigratorUrl: string | null = null;
    let dbAppUserUrl: string | null = null;

    if (rawDbEngineMode === 'postgres_native') {
      const hasCloudSqlSocketEnv = Boolean(
        sqlHost && sqlDbName && sqlAppUser
      );

      if (!rawMigratorUrl && !hasCloudSqlSocketEnv) {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_MIGRATOR_URL',
          'DB_MIGRATOR_URL (or Cloud SQL SQL_HOST/SQL_ADMIN_USER) is mandatory when DB_ENGINE_MODE="postgres_native". Do not use fake fallback URLs; supply the dedicated schema-migrator connection URI.'
        );
      }
      if (!rawAppUserUrl && !hasCloudSqlSocketEnv) {
        throw new FoundationConfigError(
          'ERR_MISSING_DB_APP_USER_URL',
          'DB_APP_USER_URL (or Cloud SQL SQL_HOST/SQL_USER) is mandatory when DB_ENGINE_MODE="postgres_native". Do not use fake fallback URLs; supply the least-privilege argon_app_user connection URI.'
        );
      }

      if (rawMigratorUrl && rawAppUserUrl) {
        const migratorParsed = FoundationConfigService.parsePostgresUrl(
          rawMigratorUrl,
          'DB_MIGRATOR_URL'
        );
        const appUserParsed = FoundationConfigService.parsePostgresUrl(
          rawAppUserUrl,
          'DB_APP_USER_URL'
        );

        const migratorRole = decodeURIComponent(migratorParsed.username).toLowerCase();
        const appUserRole = decodeURIComponent(appUserParsed.username).toLowerCase();

        if (FORBIDDEN_SUPERUSER_ROLES.has(appUserRole)) {
          throw new FoundationConfigError(
            'ERR_DB_ROLE_SEPARATION_VIOLATION',
            `REQ-P0-DB-002 Violation: DB_APP_USER_URL cannot connect as superuser role "${appUserRole}". It must use a non-superuser role with NOBYPASSRLS (e.g., argon_app_user).`
          );
        }

        if (migratorRole === appUserRole || rawMigratorUrl === rawAppUserUrl) {
          throw new FoundationConfigError(
            'ERR_DB_ROLE_SEPARATION_VIOLATION',
            `REQ-P0-DB-002 Violation: DB_MIGRATOR_URL ("${migratorRole}") and DB_APP_USER_URL ("${appUserRole}") must use distinct database principals to enforce schema-owner vs. NOBYPASSRLS runtime separation.`
          );
        }

        if (
          rawNodeEnv === 'production' &&
          (rawMigratorUrl.includes('local_dev_') ||
            rawAppUserUrl.includes('local_dev_'))
        ) {
          throw new FoundationConfigError(
            'ERR_FATAL_DEV_SECRET_IN_PRODUCTION',
            'SAFE-03 Violation: Local development database passwords ("local_dev_*") are prohibited when NODE_ENV="production".'
          );
        }

        dbMigratorUrl = rawMigratorUrl;
        dbAppUserUrl = rawAppUserUrl;
      } else if (hasCloudSqlSocketEnv && sqlAdminUser && sqlAppUser) {
        const adminRole = sqlAdminUser.toLowerCase();
        const appRole = sqlAppUser.toLowerCase();
        if (FORBIDDEN_SUPERUSER_ROLES.has(appRole)) {
          throw new FoundationConfigError(
            'ERR_DB_ROLE_SEPARATION_VIOLATION',
            `REQ-P0-DB-002 Violation: SQL_USER cannot connect as superuser role "${appRole}".`
          );
        }
        if (explicitSqlAdminUser && adminRole === appRole) {
          throw new FoundationConfigError(
            'ERR_DB_ROLE_SEPARATION_VIOLATION',
            `REQ-P0-DB-002 Violation: SQL_ADMIN_USER ("${adminRole}") and SQL_USER ("${appRole}") must be distinct database principals.`
          );
        }
      }
    }

    const dbCapacityLimitBytes = Number.parseInt(
      rawEnv.DB_CAPACITY_LIMIT_BYTES ?? String(1024 * 1024 * 1024),
      10
    );
    const dbCapacityWarnPct = Number.parseFloat(
      rawEnv.DB_CAPACITY_WARN_PCT ?? '70'
    );
    const dbCapacityCritPct = Number.parseFloat(
      rawEnv.DB_CAPACITY_CRIT_PCT ?? '85'
    );
    const defaultPhotoByteaFallback =
      rawDbEngineMode === 'postgres_native' ? 'true' : 'false';
    const photoDbByteaFallbackEnabled =
      (
        rawEnv.PHOTO_DB_BYTEA_FALLBACK_ENABLED ?? defaultPhotoByteaFallback
      )
        .trim()
        .toLowerCase() === 'true';

    const rawPort = Number.parseInt(rawEnv.PORT ?? '3000', 10);
    if (Number.isNaN(rawPort) || rawPort <= 0 || rawPort > 65535) {
      throw new FoundationConfigError(
        'ERR_INVALID_PORT',
        `PORT must be a valid TCP port between 1 and 65535 (received: "${rawEnv.PORT}").`
      );
    }

    const s3AuditWormRetentionDays = Number.parseInt(
      rawEnv.S3_AUDIT_WORM_RETENTION_DAYS ?? '2555',
      10
    );
    if (
      Number.isNaN(s3AuditWormRetentionDays) ||
      s3AuditWormRetentionDays < 2555
    ) {
      throw new FoundationConfigError(
        'ERR_INVALID_WORM_RETENTION_DAYS',
        `S3_AUDIT_WORM_RETENTION_DAYS must be at least 2555 days (7 years per ADR-0006/INT-11; received: "${rawEnv.S3_AUDIT_WORM_RETENTION_DAYS}").`
      );
    }

    const defaultPersistMode =
      rawNodeEnv === 'development' && !rawEnv.VITEST;
    const rawLocalStorageDir = rawEnv.LOCAL_STORAGE_PERSIST_DIR?.trim() || '';
    const rawPgliteDir = rawEnv.PGLITE_DATA_DIR?.trim() || '';

    let localStoragePersistDir: string;
    if (rawLocalStorageDir) {
      localStoragePersistDir = rawLocalStorageDir;
    } else if (defaultPersistMode) {
      localStoragePersistDir =
        FoundationConfigService.selectWritableDefaultPersistDir();
    } else {
      localStoragePersistDir = 'memory://';
    }

    let pgliteDataDir: string;
    if (rawPgliteDir === 'memory://') {
      pgliteDataDir = 'memory://';
    } else if (
      rawLocalStorageDir &&
      rawLocalStorageDir !== 'memory://' &&
      (!rawPgliteDir || !rawPgliteDir.startsWith('/'))
    ) {
      // Honour LOCAL_STORAGE_PERSIST_DIR (e.g. /data/KrishiSetu) as the canonical persistence root
      // when PGLITE_DATA_DIR is unset or set to a workspace-relative default like ./data/pglite
      const cleanRoot = rawLocalStorageDir.replace(/\/+$/, '');
      pgliteDataDir = `${cleanRoot}/pglite`;
    } else if (rawPgliteDir) {
      pgliteDataDir = rawPgliteDir;
    } else if (defaultPersistMode && localStoragePersistDir !== 'memory://') {
      const cleanRoot = localStoragePersistDir.replace(/\/+$/, '');
      pgliteDataDir = `${cleanRoot}/pglite`;
    } else {
      pgliteDataDir = 'memory://';
    }

    if (
      localStoragePersistDir !== 'memory://' &&
      !FoundationConfigService.canReadWriteDirectory(localStoragePersistDir)
    ) {
      localStoragePersistDir =
        FoundationConfigService.selectWritableDefaultPersistDir();
    }

    if (
      pgliteDataDir !== 'memory://' &&
      !FoundationConfigService.canReadWriteDirectory(pgliteDataDir)
    ) {
      const fallbackRoot =
        localStoragePersistDir !== 'memory://' &&
        FoundationConfigService.canReadWriteDirectory(localStoragePersistDir)
          ? localStoragePersistDir.replace(/\/+$/, '')
          : FoundationConfigService.selectWritableDefaultPersistDir();
      pgliteDataDir = `${fallbackRoot}/pglite`;
    }

    return {
      nodeEnv: rawNodeEnv,
      port: rawPort,
      deploymentMode: rawDeploymentMode,
      standaloneImplicitTenantId,
      adapterMode: rawAdapterMode,
      dbEngineMode: rawDbEngineMode,
      pgliteDataDir,
      localStoragePersistDir,
      dbMigratorUrl,
      dbAppUserUrl,
      sqlHost,
      sqlDbName,
      sqlAdminUser,
      sqlAdminPassword,
      sqlAppUser,
      sqlAppPassword,
      dbCapacityLimitBytes:
        Number.isFinite(dbCapacityLimitBytes) && dbCapacityLimitBytes > 0
          ? dbCapacityLimitBytes
          : 1024 * 1024 * 1024,
      dbCapacityWarnPct:
        Number.isFinite(dbCapacityWarnPct) && dbCapacityWarnPct > 0
          ? dbCapacityWarnPct
          : 70,
      dbCapacityCritPct:
        Number.isFinite(dbCapacityCritPct) && dbCapacityCritPct > 0
          ? dbCapacityCritPct
          : 85,
      photoDbByteaFallbackEnabled,
      localDevKmsKekId,
      internalDiagnosticsToken,
      s3Endpoint: rawEnv.S3_ENDPOINT?.trim() || 'http://localhost:9000',
      s3Region: rawEnv.S3_REGION?.trim() || 'ap-south-1',
      s3ForcePathStyle:
        (rawEnv.S3_FORCE_PATH_STYLE ?? 'true').trim().toLowerCase() === 'true',
      s3MediaBucket: rawEnv.S3_MEDIA_BUCKET?.trim() || 'krishisetu-media',
      s3AuditWormBucket:
        rawEnv.S3_AUDIT_WORM_BUCKET?.trim() || 'krishisetu-audit-worm',
      s3AuditWormRetentionDays,
    };
  }

  public static canReadWriteDirectory(dirPath: string): boolean {
    if (!dirPath || dirPath === 'memory://') {
      return true;
    }
    try {
      const resolved = resolve(process.cwd(), dirPath);
      mkdirSync(resolved, { recursive: true });
      const probePath = resolve(
        resolved,
        `.krishisetu-write-probe-${process.pid}-${Date.now()}`
      );
      writeFileSync(probePath, 'ok', 'utf8');
      unlinkSync(probePath);
      return true;
    } catch {
      return false;
    }
  }

  private static selectWritableDefaultPersistDir(): string {
    const uidSuffix =
      typeof process.getuid === 'function' ? String(process.getuid()) : 'app';
    const candidates = [
      '/data/KrishiSetu',
      resolve(tmpdir(), 'krishisetu-runtime-data'),
      resolve(tmpdir(), `krishisetu-runtime-data-${uidSuffix}`),
    ];
    for (const candidate of candidates) {
      if (
        FoundationConfigService.canReadWriteDirectory(candidate) &&
        FoundationConfigService.canReadWriteDirectory(`${candidate}/pglite`)
      ) {
        return candidate;
      }
    }
    return resolve(tmpdir(), `krishisetu-runtime-data-${uidSuffix}`);
  }
}
