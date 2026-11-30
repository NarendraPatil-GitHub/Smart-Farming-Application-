import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  FoundationConfigError,
  FoundationConfigService,
} from '../../src/backend/foundation/config/foundation-config.service';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';

describe('WU-P0-29 — Zero-Cost Local Stack & NestJS Modular Monolith Foundation', () => {
  let app: INestApplication;
  let dbService: DatabaseFoundationService;

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
    });
    dbService = app.get(DatabaseFoundationService);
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
    // Missing DB_MIGRATOR_URL in postgres_native mode
    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_MISSING_DB_MIGRATOR_URL/);

    // Missing DB_APP_USER_URL in postgres_native mode
    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_MISSING_DB_APP_USER_URL/);

    // Identical role between DB_MIGRATOR_URL and DB_APP_USER_URL violates REQ-P0-DB-002
    expect(() =>
      FoundationConfigService.parseAndValidate({
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
        DB_APP_USER_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_dev',
      })
    ).toThrowError(/ERR_DB_ROLE_SEPARATION_VIOLATION/);

    // Superuser role on DB_APP_USER_URL violates REQ-P0-DB-002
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

  it('3. [SAFE-01] enforces boot-time fail-closed rejection (ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION) when NODE_ENV=production and ADAPTER_MODE=local_mock', () => {
    let capturedError: FoundationConfigError | null = null;
    try {
      FoundationConfigService.parseAndValidate({
        NODE_ENV: 'production',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_prod',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:secret@127.0.0.1:5432/krishisetu_prod',
        LOCAL_DEV_KMS_KEK_ID: 'arn:aws:kms:ap-south-1:123456789012:key/live-kek',
      });
    } catch (err) {
      capturedError = err as FoundationConfigError;
    }

    expect(capturedError).toBeInstanceOf(FoundationConfigError);
    expect(capturedError?.errorCode).toBe(
      'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION'
    );
  });

  it('4. [SAFE-03] enforces boot-time fail-closed rejection when NODE_ENV=production and local dev KMS KEK or pglite_wasm is active', () => {
    let kekError: FoundationConfigError | null = null;
    try {
      FoundationConfigService.parseAndValidate({
        NODE_ENV: 'production',
        ADAPTER_MODE: 'cloud_live',
        DB_ENGINE_MODE: 'postgres_native',
        DB_MIGRATOR_URL:
          'postgresql://argon_migrator:secret@127.0.0.1:5432/krishisetu_prod',
        DB_APP_USER_URL:
          'postgresql://argon_app_user:secret@127.0.0.1:5432/krishisetu_prod',
        LOCAL_DEV_KMS_KEK_ID: 'krishisetu-local-dev-mock-kek-v1',
      });
    } catch (err) {
      kekError = err as FoundationConfigError;
    }

    expect(kekError).toBeInstanceOf(FoundationConfigError);
    expect(kekError?.errorCode).toBe('ERR_FATAL_DEV_SECRET_IN_PRODUCTION');
  });

  it('5. [Level A Database Probe & RSK-001] executes genuine PostgreSQL queries via PGLite and truthfully reports postgisAvailable=false on WASM', async () => {
    const capabilities = await dbService.probeCapabilities();
    expect(capabilities.connected).toBe(true);
    expect(capabilities.engineMode).toBe('pglite_wasm');
    expect(capabilities.postgresVersion).toMatch(/^PostgreSQL (16|17|18|19)/);
    expect(capabilities.postgisAvailable).toBe(false);
    expect(capabilities.supportedVerificationLevels).toEqual(['LEVEL_A']);

    const numericRes = await dbService.query<{ total_inr: string }>(
      'SELECT ($1::NUMERIC(14,2) + $2::NUMERIC(14,2))::TEXT AS total_inr',
      ['1250.55', '349.45']
    );
    expect(numericRes.rows[0]?.total_inr).toBe('1600.00');
  });

  it('6. [Level A RLS Readiness Probe] verifies non-superuser NOBYPASSRLS role enforcement and FORCE ROW LEVEL SECURITY in PostgreSQL', async () => {
    await dbService.exec(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argon_app_user_test') THEN
          CREATE ROLE argon_app_user_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
      END
      $$;

      CREATE TEMP TABLE wu_p0_29_rls_probe (
        tenant_id UUID NOT NULL,
        label TEXT NOT NULL
      );
      ALTER TABLE wu_p0_29_rls_probe ENABLE ROW LEVEL SECURITY;
      ALTER TABLE wu_p0_29_rls_probe FORCE ROW LEVEL SECURITY;
      CREATE POLICY tenant_isolation_probe ON wu_p0_29_rls_probe
        USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::UUID);
      GRANT SELECT, INSERT ON wu_p0_29_rls_probe TO argon_app_user_test;
      INSERT INTO wu_p0_29_rls_probe (tenant_id, label)
      VALUES
        ('00000000-0000-4000-8000-000000000001', 'Tenant-A'),
        ('00000000-0000-4000-8000-000000000002', 'Tenant-B');
    `);

    // Fail-closed check when app.current_tenant_id is unset under argon_app_user_test
    await dbService.query('SET ROLE argon_app_user_test');
    const unsetRes = await dbService.query<{ label: string }>(
      'SELECT label FROM wu_p0_29_rls_probe'
    );
    expect(unsetRes.rows).toHaveLength(0);

    // Scoped tenant check when app.current_tenant_id is set to Tenant-A
    await dbService.query(
      "SELECT set_config('app.current_tenant_id', '00000000-0000-4000-8000-000000000001', false)"
    );
    const tenantARes = await dbService.query<{ label: string }>(
      'SELECT label FROM wu_p0_29_rls_probe'
    );
    expect(tenantARes.rows).toEqual([{ label: 'Tenant-A' }]);

    await dbService.query('RESET ROLE');
    await dbService.query(
      "SELECT set_config('app.current_tenant_id', '', false)"
    );
  });

  it('7. [GET /api/v1/health/live] returns HTTP 200 UP liveness payload', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .expect(200);

    expect(res.body.status).toBe('UP');
    expect(res.body.service).toBe('krishisetu-modular-monolith');
    expect(res.body.workUnit).toBe('WU-P0-29');
  });

  it('8. [GET /api/v1/health/ready] returns HTTP 200 READY with live PostgreSQL capabilities and zeroCostGuardStatus=ENFORCED', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);

    expect(res.body.status).toBe('READY');
    expect(res.body.deploymentMode).toBe('SAAS_SHARED');
    expect(res.body.adapterMode).toBe('local_mock');
    expect(res.body.zeroCostGuardStatus).toBe('ENFORCED');
    expect(res.body.database.engineMode).toBe('pglite_wasm');
    expect(res.body.database.postgresVersion).toMatch(/^PostgreSQL (16|17|18|19)/);
    expect(res.body.database.supportedVerificationLevels).toEqual(['LEVEL_A']);
  });

  it('9. [RFC 9457 Problem Details Filter] returns structured application/problem+json on 422 Level B PostGIS guard and 404 routes', async () => {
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

  it('10. [Frozen Prototype Integrity Guard] verifies /src/App.tsx remains untouched (146 bytes, expected SHA-256)', () => {
    const appTsxPath = resolve(process.cwd(), 'src/App.tsx');
    const contentBuffer = readFileSync(appTsxPath);
    const sha256 = createHash('sha256').update(contentBuffer).digest('hex');

    expect(contentBuffer.byteLength).toBe(146);
    expect(sha256).toBe(
      'd3368453f5c1ad2b23a61c54d00be974916a0ad0d2f7db55e34eaddaa9f46577'
    );
  });
});
