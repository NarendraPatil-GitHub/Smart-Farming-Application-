import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  FoundationConfigError,
  FoundationConfigService,
} from '../../src/backend/foundation/config/foundation-config.service';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  FoundationMigrationError,
  MigrationRunnerService,
} from '../../src/backend/foundation/database/migration-runner.service';
import { ProductionSafetyGuardService } from '../../src/backend/foundation/security/production-safety-guard.service';

describe('WU-P0-29 [LEVEL A — PGLite Sandbox Suite] — NestJS Foundation, Role Separation, Migration Framework & Safety Guards', () => {
  let app: INestApplication;
  let dbService: DatabaseFoundationService;
  let migrationRunner: MigrationRunnerService;
  let safetyGuard: ProductionSafetyGuardService;

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
    });
    dbService = app.get(DatabaseFoundationService);
    migrationRunner = app.get(MigrationRunnerService);
    safetyGuard = app.get(ProductionSafetyGuardService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. [PORT-05 & Conditional DB URLs] allows pglite_wasm without DB_MIGRATOR_URL or DB_APP_USER_URL (sets null, no fake fallback URLs) and requires both in postgres_native', () => {
    const saasPgliteConfig = new FoundationConfigService({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
    }).config;

    expect(saasPgliteConfig.deploymentMode).toBe('SAAS_SHARED');
    expect(saasPgliteConfig.standaloneImplicitTenantId).toBeNull();
    expect(saasPgliteConfig.dbEngineMode).toBe('pglite_wasm');
    expect(saasPgliteConfig.dbMigratorUrl).toBeNull();
    expect(saasPgliteConfig.dbAppUserUrl).toBeNull();
    expect(saasPgliteConfig.s3AuditWormRetentionDays).toBe(2555);

    const standaloneNativeConfig = new FoundationConfigService({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'STANDALONE_DEDICATED',
      STANDALONE_IMPLICIT_TENANT_ID: '00000000-0000-4000-8000-000000000099',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'postgres_native',
      DB_MIGRATOR_URL:
        'postgresql://argon_migrator:migrator_secret@127.0.0.1:5432/krishisetu_dev',
      DB_APP_USER_URL:
        'postgresql://argon_app_user:app_user_secret@127.0.0.1:5432/krishisetu_dev',
    }).config;

    expect(standaloneNativeConfig.deploymentMode).toBe('STANDALONE_DEDICATED');
    expect(standaloneNativeConfig.standaloneImplicitTenantId).toBe(
      '00000000-0000-4000-8000-000000000099'
    );
    expect(standaloneNativeConfig.dbEngineMode).toBe('postgres_native');
    expect(standaloneNativeConfig.dbMigratorUrl).toContain('argon_migrator');
    expect(standaloneNativeConfig.dbAppUserUrl).toContain('argon_app_user');
  });

  it('2. [PORT-05 & REQ-P0-DB-002] rejects missing or identical DB URLs in postgres_native mode and rejects invalid DEPLOYMENT_MODE/DB_ENGINE_MODE/WORM retention', () => {
    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_MISSING_DB_MIGRATOR_URL/);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_MISSING_DB_APP_USER_URL/);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
        DB_APP_USER_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_DB_ROLE_SEPARATION_VIOLATION/);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
        DB_APP_USER_URL:
          'postgresql://postgres:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_DB_ROLE_SEPARATION_VIOLATION/);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        DEPLOYMENT_MODE: 'INVALID_TOPOLOGY',
      })
    ).toThrowError(FoundationConfigError);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'firebase_firestore',
      })
    ).toThrowError(FoundationConfigError);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        S3_AUDIT_WORM_RETENTION_DAYS: '365',
      })
    ).toThrowError(/S3_AUDIT_WORM_RETENTION_DAYS must be at least 2555 days/);
  });

  it('3. [SAFE-01] enforces boot-time and runtime fail-closed rejection (ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION) when NODE_ENV=production', () => {
    let capturedError: FoundationConfigError | null = null;
    try {
      FoundationConfigService.parseAndValidate({
        NODE_ENV: 'production',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:prod_secret_1@127.0.0.1:5432/krishisetu_prod',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:prod_secret_2@127.0.0.1:5432/krishisetu_prod',
        LOCAL_DEV_KMS_KEK_ID: 'arn:aws:kms:ap-south-1:123456789012:key/live-kek',
      });
    } catch (err) {
      capturedError = err as FoundationConfigError;
    }

    expect(capturedError).toBeInstanceOf(FoundationConfigError);
    expect(capturedError?.errorCode).toBe(
      'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION'
    );

    // Also verify ProductionSafetyGuardService rejects registering a mock adapter in production
    const prodConfig = new FoundationConfigService({
      NODE_ENV: 'production',
      ADAPTER_MODE: 'cloud_live',
      DB_ENGINE_MODE: 'postgres_native',
      DB_MIGRATOR_URL:
        'postgresql://argon_migrator:prod_secret_1@127.0.0.1:5432/krishisetu_prod',
      DB_APP_USER_URL:
        'postgresql://argon_app_user:prod_secret_2@127.0.0.1:5432/krishisetu_prod',
      LOCAL_DEV_KMS_KEK_ID: 'arn:aws:kms:ap-south-1:123456789012:key/live-kek',
    });
    const prodGuard = new ProductionSafetyGuardService(prodConfig);
    prodGuard.onModuleInit();

    expect(() =>
      prodGuard.registerAdapter({
        portId: 'INT-01',
        adapterName: 'LocalDeterministicOtpAdapter',
        adapterMode: 'local_mock',
        isMock: true,
      })
    ).toThrowError(/ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION/);
  });

  it('4. [SAFE-02 & SAFE-03] verifies crypto self-test and rejects local dev KMS KEK or local_dev_* DB passwords in production', () => {
    const report = safetyGuard.assertEnvironmentSafety();
    expect(report.safe01MockIsolation).toBe('ENFORCED');
    expect(report.safe02CryptoPrimitives).toBe('VERIFIED');
    expect(report.safe03SecretHygiene).toBe('ENFORCED');

    expect(() =>
      FoundationConfigService.parseAndValidate({
        NODE_ENV: 'production',
        ADAPTER_MODE: 'cloud_live',
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:prod_secret_1@127.0.0.1:5432/krishisetu_prod',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:prod_secret_2@127.0.0.1:5432/krishisetu_prod',
        LOCAL_DEV_KMS_KEK_ID: 'krishisetu-local-dev-mock-kek-v1',
      })
    ).toThrowError(/ERR_FATAL_DEV_SECRET_IN_PRODUCTION/);

    expect(() =>
      FoundationConfigService.parseAndValidate({
        NODE_ENV: 'production',
        ADAPTER_MODE: 'cloud_live',
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:local_dev_migrator_only@127.0.0.1:5432/krishisetu_prod',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:prod_secret_2@127.0.0.1:5432/krishisetu_prod',
        LOCAL_DEV_KMS_KEK_ID: 'arn:aws:kms:ap-south-1:123456789012:key/live-kek',
      })
    ).toThrowError(/ERR_FATAL_DEV_SECRET_IN_PRODUCTION/);
  });

  it('5. [Level A Migration Framework] applies 0001_foundation_roles_and_rls_latch.sql, verifies idempotency, detects SHA-256 checksum tampering, and skips @requires_postgis migrations on PGLite', async () => {
    const initialSummary = migrationRunner.getMigrationSummary();
    expect(initialSummary.ledgerInitialized).toBe(true);
    expect(initialSummary.appliedVersions).toContain('0001');

    // Re-running against /migrations must be idempotent (ALREADY_APPLIED)
    const rerunSummary = await migrationRunner.runPendingMigrations();
    const m0001 = rerunSummary.records.find((r) => r.version === '0001');
    expect(m0001?.status).toBe('ALREADY_APPLIED');

    // Create an isolated temp migrations folder to test @requires_postgis skipping & checksum tampering
    const tempDir = mkdtempSync(join(tmpdir(), 'krishisetu-mig-test-'));
    try {
      const m0001Original = readFileSync(
        resolve(
          process.cwd(),
          'migrations/0001_foundation_roles_and_rls_latch.sql'
        ),
        'utf8'
      );
      writeFileSync(
        join(tempDir, '0001_foundation_roles_and_rls_latch.sql'),
        m0001Original
      );
      writeFileSync(
        join(tempDir, '9999_native_postgis_probe.sql'),
        '-- @requires_postgis: true\nSELECT postgis_full_version();'
      );

      const postgisSkipSummary =
        await migrationRunner.runPendingMigrations(tempDir);
      const m9999 = postgisSkipSummary.records.find(
        (r) => r.version === '9999'
      );
      expect(m9999?.status).toBe('SKIPPED_REQUIRES_NATIVE_POSTGIS');
      expect(postgisSkipSummary.skippedPostgisCount).toBe(1);

      // Tamper with 0001 in tempDir and verify fail-closed ERR_MIGRATION_CHECKSUM_MISMATCH
      writeFileSync(
        join(tempDir, '0001_foundation_roles_and_rls_latch.sql'),
        `${m0001Original}\n-- tampered content`
      );
      await expect(
        migrationRunner.runPendingMigrations(tempDir)
      ).rejects.toThrowError(FoundationMigrationError);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
      // Restore canonical summary from real /migrations directory
      await migrationRunner.runPendingMigrations();
    }
  });

  it('6. [Level A Role Separation & RSK-001] verifies argon_migrator and argon_app_user (NOBYPASSRLS) exist and queryAsAppUser executes as argon_app_user', async () => {
    const capabilities = await dbService.probeCapabilities();
    expect(capabilities.connected).toBe(true);
    expect(capabilities.engineMode).toBe('pglite_wasm');
    expect(capabilities.postgresVersion).toMatch(/^PostgreSQL (16|17|18|19)/);
    expect(capabilities.postgisAvailable).toBe(false);
    expect(capabilities.supportedVerificationLevels).toEqual(['LEVEL_A']);
    expect(capabilities.roleSeparation).toEqual({
      migratorRolePresent: true,
      appUserRolePresent: true,
      appUserIsSuperuser: false,
      appUserCanBypassRls: false,
      rlsTransactionLatchInstalled: true,
    });

    const appUserProbe = await dbService.queryAsAppUser<{
      active_role: string;
    }>('SELECT current_user AS active_role');
    expect(appUserProbe.rows[0]?.active_role).toBe('argon_app_user');
  });

  it('7. [Level A Single-Bind Transaction Latch (SEC-RLS-005)] allows idempotent same-tenant rebind and rejects mid-transaction tenant switching with ERR_TENANT_CONTEXT_REBIND_FORBIDDEN', async () => {
    const tenantA = '00000000-0000-4000-8000-000000000001';
    const tenantB = '00000000-0000-4000-8000-000000000002';

    const boundTenant = await dbService.withTenantTransaction(
      tenantA,
      async (tx) => {
        // Re-binding the exact same tenant UUID within the transaction is allowed
        await tx.bindTenantContext(tenantA);

        const currentRes = await tx.query<{ tid: string }>(
          'SELECT public.app_current_tenant_id()::TEXT AS tid'
        );
        expect(currentRes.rows[0]?.tid).toBe(tenantA);

        // Attempting to switch to Tenant B mid-transaction must fail with ERR_TENANT_CONTEXT_REBIND_FORBIDDEN
        await expect(tx.bindTenantContext(tenantB)).rejects.toThrowError(
          /ERR_TENANT_CONTEXT_REBIND_FORBIDDEN/
        );

        return currentRes.rows[0]?.tid;
      }
    );

    expect(boundTenant).toBe(tenantA);
  });

  it('8. [Level A Fail-Closed Row-Level Security (ADR-0002)] enforces FORCE ROW LEVEL SECURITY under argon_app_user via withTenantTransaction', async () => {
    await dbService.execAsMigrator(`
      CREATE TABLE IF NOT EXISTS public.wu_p0_29_rls_probe (
        tenant_id UUID NOT NULL,
        label TEXT NOT NULL
      );
      TRUNCATE TABLE public.wu_p0_29_rls_probe;
      ALTER TABLE public.wu_p0_29_rls_probe ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.wu_p0_29_rls_probe FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS tenant_isolation_probe ON public.wu_p0_29_rls_probe;
      CREATE POLICY tenant_isolation_probe ON public.wu_p0_29_rls_probe
        USING (tenant_id = public.app_current_tenant_id())
        WITH CHECK (tenant_id = public.app_current_tenant_id());
      GRANT SELECT, INSERT ON public.wu_p0_29_rls_probe TO argon_app_user;
      INSERT INTO public.wu_p0_29_rls_probe (tenant_id, label)
      VALUES
        ('00000000-0000-4000-8000-000000000001', 'Tenant-A'),
        ('00000000-0000-4000-8000-000000000002', 'Tenant-B');
    `);

    // 1. Fail-closed check: unbound transaction (tenantId = null) returns 0 rows
    const unboundRows = await dbService.withTenantTransaction(
      null,
      async (tx) => {
        const res = await tx.query<{ label: string }>(
          'SELECT label FROM public.wu_p0_29_rls_probe'
        );
        return res.rows;
      }
    );
    expect(unboundRows).toHaveLength(0);

    // 2. Scoped tenant check: bound to Tenant A returns only Tenant-A
    const tenantARows = await dbService.withTenantTransaction(
      '00000000-0000-4000-8000-000000000001',
      async (tx) => {
        const res = await tx.query<{ label: string }>(
          'SELECT label FROM public.wu_p0_29_rls_probe'
        );
        return res.rows;
      }
    );
    expect(tenantARows).toEqual([{ label: 'Tenant-A' }]);

    await dbService.execAsMigrator(
      'DROP TABLE IF EXISTS public.wu_p0_29_rls_probe;'
    );
  });

  it('9. [GET /api/v1/health/live] returns HTTP 200 UP liveness payload', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(res.body.status).toBe('UP');
    expect(res.body.service).toBe('krishisetu-modular-monolith');
    expect(res.body.workUnit).toBe('WU-P0-29');
  });

  it('10. [GET /api/v1/health/ready] returns HTTP 200 READY with live PostgreSQL capabilities, roleSeparation, migration ledger, and safetyGuard', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);

    expect(res.body.status).toBe('READY');
    expect(res.body.deploymentMode).toBe('SAAS_SHARED');
    expect(res.body.adapterMode).toBe('local_mock');
    expect(res.body.zeroCostGuardStatus).toBe('ENFORCED');
    expect(res.body.safetyGuard.safe01MockIsolation).toBe('ENFORCED');
    expect(res.body.safetyGuard.safe02CryptoPrimitives).toBe('VERIFIED');
    expect(res.body.database.engineMode).toBe('pglite_wasm');
    expect(res.body.database.roleSeparation.appUserRolePresent).toBe(true);
    expect(res.body.database.roleSeparation.appUserCanBypassRls).toBe(false);
    expect(res.body.database.roleSeparation.rlsTransactionLatchInstalled).toBe(
      true
    );
    expect(res.body.migrations.appliedVersions).toContain('0001');
  });

  it('11. [RFC 9457 Problem Details Filter] returns structured application/problem+json on 422 Level B PostGIS guard and 404 routes', async () => {
    const postgisGuardRes = await request(app.getHttpServer())
      .get('/api/v1/health/ready?requirePostgis=true')
      .set('x-trace-id', '11111111-2222-4333-8444-555555555555')
      .expect(422);

    expect(postgisGuardRes.headers['content-type']).toContain(
      'application/problem+json'
    );
    expect(postgisGuardRes.body.status).toBe(422);
    expect(postgisGuardRes.body.errorCode).toBe('ERR_LEVEL_B_POSTGIS_REQUIRED');
    expect(postgisGuardRes.body.traceId).toBe(
      '11111111-2222-4333-8444-555555555555'
    );

    const notFoundRes = await request(app.getHttpServer())
      .get('/api/v1/non-existent-endpoint')
      .expect(404);

    expect(notFoundRes.headers['content-type']).toContain(
      'application/problem+json'
    );
    expect(notFoundRes.body.status).toBe(404);
    expect(notFoundRes.body.errorCode).toBe('ERR_RESOURCE_NOT_FOUND');
  });

  it('12. [Frozen Prototype Integrity Guard] verifies /src/App.tsx remains untouched (146 bytes, expected SHA-256)', () => {
    const appTsxPath = resolve(process.cwd(), 'src/App.tsx');
    const contentBuffer = readFileSync(appTsxPath);
    const sha256 = createHash('sha256').update(contentBuffer).digest('hex');

    expect(contentBuffer.byteLength).toBe(146);
    expect(sha256).toBe(
      'd3368453f5c1ad2b23a61c54d00be974916a0ad0d2f7db55e34eaddaa9f46577'
    );
  });
});
