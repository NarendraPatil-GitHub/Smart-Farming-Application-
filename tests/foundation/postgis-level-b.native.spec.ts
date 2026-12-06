import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';

const isNativePostgisMode = process.env.DB_ENGINE_MODE === 'postgres_native';
const NATIVE_DIAGNOSTICS_TOKEN =
  process.env.INTERNAL_DIAGNOSTICS_TOKEN ??
  'ci_internal_diagnostics_token_2026';

/**
 * WU-P0-29 [LEVEL B & LEVEL D — Native PostgreSQL 16 + PostGIS 3.4 Suite]
 *
 * GOVERNANCE & HONESTY BOUNDARY (RSK-001 / OD-03):
 * - These tests require a live native `postgis/postgis:16-3.4-alpine` daemon
 *   (`DB_ENGINE_MODE=postgres_native` with `DB_MIGRATOR_URL` and `DB_APP_USER_URL`).
 * - In the AI Studio gVisor sandbox (`DB_ENGINE_MODE=pglite_wasm`), these tests are
 *   explicitly SKIPPED so native PostGIS execution is never falsely claimed.
 * - In local Docker Compose (`docker-compose.dev.yml`) and GitHub Actions CI
 *   (`.github/workflows/ci-foundation.yml`), they execute against the real PostGIS 3.4 container.
 */
describe.skipIf(!isNativePostgisMode)(
  'WU-P0-29 [LEVEL B & D — Native PostgreSQL 16 + PostGIS 3.4 Suite] (Requires DB_ENGINE_MODE=postgres_native)',
  () => {
    let app: INestApplication;
    let dbService: DatabaseFoundationService;

    beforeAll(async () => {
      app = await createFoundationApp({
        NODE_ENV: 'test',
        DB_ENGINE_MODE: 'postgres_native',
        INTERNAL_DIAGNOSTICS_TOKEN: NATIVE_DIAGNOSTICS_TOKEN,
      });
      dbService = app.get(DatabaseFoundationService);
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('1. [Level B Native PostGIS Capability] verifies native PostGIS 3.4 extension is installed and reports LEVEL_A, LEVEL_B, LEVEL_D', async () => {
      const capabilities = await dbService.probeCapabilities();
      expect(capabilities.engineMode).toBe('postgres_native');
      expect(capabilities.postgisAvailable).toBe(true);
      expect(capabilities.supportedVerificationLevels).toEqual([
        'LEVEL_A',
        'LEVEL_B',
        'LEVEL_D',
      ]);

      const postgisVer = await dbService.query<{ full_ver: string }>(
        'SELECT postgis_full_version() AS full_ver'
      );
      expect(postgisVer.rows[0]?.full_ver).toContain('POSTGIS="3.');
    });

    it('2. [Level B Native WGS84 Spheroidal Geodesic Area (CP-P0-001)] computes ST_Area(geom::geography, true) and ST_IsValid in PostGIS 3.4', async () => {
      const spatialRes = await dbService.query<{
        is_valid: boolean;
        area_sqm: number;
      }>(`
        SELECT
          ST_IsValid(ST_GeomFromText('POLYGON((73.8567 18.5204, 73.8577 18.5204, 73.8577 18.5214, 73.8567 18.5214, 73.8567 18.5204))', 4326)) AS is_valid,
          ROUND(ST_Area(ST_GeogFromText('SRID=4326;POLYGON((73.8567 18.5204, 73.8577 18.5204, 73.8577 18.5214, 73.8567 18.5214, 73.8567 18.5204))'), true)::NUMERIC, 2)::FLOAT8 AS area_sqm
      `);

      expect(spatialRes.rows[0]?.is_valid).toBe(true);
      expect(spatialRes.rows[0]?.area_sqm).toBeGreaterThan(25.0);
    });

    it('3. [Level D Native TCP/Socket Role Separation (REQ-P0-DB-002)] verifies runtime pool connects directly as non-superuser argon_app_user / ai_studio_app_user with NOBYPASSRLS', async () => {
      const capabilities = await dbService.probeCapabilities();
      expect(['argon_app_user', 'ai_studio_app_user']).toContain(
        capabilities.currentUser
      );
      expect(capabilities.isSuperuser).toBe(false);
      expect(capabilities.canBypassRls).toBe(false);
    });

    it('4. [GET /api/v1/health/ready & /diagnostics?requirePostgis=true] returns minimal public readiness and authorized PostGIS diagnostics', async () => {
      const readyRes = await request(app.getHttpServer())
        .get('/api/v1/health/ready?requirePostgis=true')
        .expect(200);

      expect(readyRes.body.status).toBe('READY');
      expect(readyRes.body.checks.database).toBe('UP');
      expect(readyRes.body.database).toBeUndefined();

      const diagRes = await request(app.getHttpServer())
        .get('/api/v1/health/diagnostics?requirePostgis=true')
        .set('x-diagnostics-token', NATIVE_DIAGNOSTICS_TOKEN)
        .expect(200);

      expect(diagRes.body.status).toBe('READY');
      expect(diagRes.body.database.postgisAvailable).toBe(true);
      expect(diagRes.body.database.supportedVerificationLevels).toContain(
        'LEVEL_B'
      );
    });
  }
);
