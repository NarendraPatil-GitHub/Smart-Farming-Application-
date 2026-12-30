import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import type { ArgumentsHost, INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { App } from '../../src/App';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import { Rfc9457ProblemDetailsFilter } from '../../src/backend/foundation/filters/rfc9457-problem-details.filter';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  buildCalibratedParcelPolygon,
  lookupDistrictCenter,
} from '../../src/frontend/spatial/farmer-boundary-helper';

describe('GC-05 Runtime Reliability — Dashboard ECONNRESET Recovery, Session Restoration, Write Safety & Tenant Isolation (Isolated PGLite)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let db: DatabaseFoundationService;

  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;

  async function loginFarmer(
    phoneE164: string,
    farmerName: string,
    preferredLocale: 'en' | 'hi' | 'mr' = 'en'
  ): Promise<ActiveFarmerSession> {
    const otpReq = await apiClient.requestLoginOtp(
      {
        phoneE164,
        preferredLocale,
      },
      preferredLocale
    );
    expect(otpReq.demoOtpCode).toMatch(/^\d{6}$/);

    const verified = await apiClient.verifyLoginOtp(
      {
        challengeId: otpReq.challengeId,
        phoneE164,
        otpCode: otpReq.demoOtpCode!,
        farmerName,
        villageOrFarmGroupName: `${farmerName} Workspace`,
      },
      preferredLocale
    );

    return {
      tenantId: verified.tenantId,
      tenantCode: verified.tenantCode,
      workspaceName: verified.workspaceName,
      userId: verified.farmer.userId,
      publicDisplayId: verified.farmer.publicDisplayId,
      displayName: verified.farmer.displayName,
      phoneE164: verified.farmer.phoneE164 ?? phoneE164,
      primaryRole: verified.farmer.primaryRole,
      locale: preferredLocale,
      sessionToken: verified.sessionToken,
      expiresAtIso: verified.expiresAtIso,
    };
  }

  async function loadDashboardWaveSet(
    client: KrishiSetuApiClient,
    session: ActiveFarmerSession
  ) {
    const checkedSession = await client.ensureSessionReady(session);
    const wave1 = await Promise.all([
      client.listFarms(checkedSession),
      client.listParcels(checkedSession),
      client.listPlots(checkedSession),
      client.listCropCycles(checkedSession),
    ]);
    const wave2 = await Promise.all([
      client.listActivities(checkedSession),
      client.listHarvests(checkedSession),
      client.listProduceLots(checkedSession),
      client.getProduceInventoryOverview(checkedSession),
    ]);
    return {
      session: checkedSession,
      farms: wave1[0],
      parcels: wave1[1],
      plots: wave1[2],
      cropCycles: wave1[3],
      activities: wave2[0],
      harvests: wave2[1],
      produceLots: wave2[2],
      inventoryOverview: wave2[3],
    };
  }

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
    });
    await app.init();
    const server = await app.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);
    db = app.get(DatabaseFoundationService);

    farmerASession = await loginFarmer(
      '+919822100401',
      'Ramesh Kulkarni',
      'en'
    );
    farmerBSession = await loginFarmer('+919822100402', 'Suresh Deshmukh', 'mr');

    const nashikCenter = lookupDistrictCenter('MH', 'Nashik');
    const farmAPoly = buildCalibratedParcelPolygon({
      centerLat: nashikCenter.lat,
      centerLon: nashikCenter.lon,
      targetAreaHectares: 3.0,
    });
    const farmBPoly = buildCalibratedParcelPolygon({
      centerLat: nashikCenter.lat + 0.02,
      centerLon: nashikCenter.lon + 0.02,
      targetAreaHectares: 2.5,
    });

    // Seed one farm per tenant so isolation and record loading are verifiable
    await apiClient.createFarm(farmerASession, {
      farmName: 'Kulkarni Nashik Vineyard',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      declaredAreaHectares: 3.0,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: farmAPoly.polygon,
    });
    await apiClient.createFarm(farmerBSession, {
      farmName: 'Deshmukh Satara Organic Farm',
      stateCode: 'MH',
      districtName: 'Satara',
      talukaName: 'Wai',
      villageName: 'Wai',
      declaredAreaHectares: 2.5,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: farmBPoly.polygon,
    });
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. [Normal Dashboard Loading & Consecutive Refreshes] loads all 8 core dashboard endpoints cleanly across 5 consecutive refreshes with zero errors', async () => {
    for (let refreshIdx = 0; refreshIdx < 5; refreshIdx += 1) {
      const snapshot = await loadDashboardWaveSet(apiClient, farmerASession);
      expect(snapshot.farms.items.length).toBe(1);
      expect(snapshot.farms.items[0]?.farmName).toBe('Kulkarni Nashik Vineyard');
      expect(Array.isArray(snapshot.parcels.items)).toBe(true);
      expect(Array.isArray(snapshot.plots.items)).toBe(true);
      expect(Array.isArray(snapshot.cropCycles.items)).toBe(true);
      expect(Array.isArray(snapshot.activities.items)).toBe(true);
      expect(Array.isArray(snapshot.harvests.items)).toBe(true);
      expect(Array.isArray(snapshot.produceLots.items)).toBe(true);
      expect(snapshot.inventoryOverview).toBeDefined();
      expect(snapshot.inventoryOverview.totalHarvestCount).toBe(0);
      expect(snapshot.inventoryOverview.totalProduceLotCount).toBe(0);
    }
  });

  it('2. [Expired & Restored Sessions] rejects expired/invalid sessions with 401 and restores clean record loading on re-authentication', async () => {
    const expiredSession: ActiveFarmerSession = {
      ...farmerASession,
      sessionToken: 'ks_expired_invalid_token_0000000000',
    };

    let sessionErr: unknown = null;
    try {
      await apiClient.ensureSessionReady(expiredSession);
    } catch (err) {
      sessionErr = err;
    }
    expect(sessionErr).toBeInstanceOf(FarmerApiClientError);
    expect((sessionErr as FarmerApiClientError).status).toBe(401);

    let listErr: unknown = null;
    try {
      await apiClient.listFarms(expiredSession);
    } catch (err) {
      listErr = err;
    }
    expect(listErr).toBeInstanceOf(FarmerApiClientError);
    expect((listErr as FarmerApiClientError).status).toBe(401);

    // Restored session loads records cleanly
    const restoredSession = await loginFarmer(
      '+919822100401',
      'Ramesh Kulkarni',
      'en'
    );
    const restored = await loadDashboardWaveSet(apiClient, restoredSession);
    expect(restored.farms.items.length).toBe(1);
    expect(restored.farms.items[0]?.farmName).toBe('Kulkarni Nashik Vineyard');
  });

  it('3. [Temporary Database Connection Interruption] recovers automatically during dashboard record loading without failing or corrupting state', async () => {
    const beforeMetrics = db.getOperationalMetrics();
    db.simulateTemporaryDatabaseUnavailability(2);

    const snapshot = await loadDashboardWaveSet(apiClient, farmerASession);
    expect(snapshot.farms.items.length).toBe(1);
    expect(snapshot.farms.items[0]?.farmName).toBe('Kulkarni Nashik Vineyard');

    const afterMetrics = db.getOperationalMetrics();
    expect(afterMetrics.connectionRetryCount).toBeGreaterThanOrEqual(
      beforeMetrics.connectionRetryCount + 2
    );
    expect(afterMetrics.lastConnectionRecoveryAtIso).toBeTruthy();
  });

  it('4. [Backend RFC 9457 Filter — ECONNRESET Sanitization] maps raw read ECONNRESET / write interruption errors to 503 + Retry-After + localized EN/HI/MR copy without leaking driver details', () => {
    const filter = new Rfc9457ProblemDetailsFilter();

    const captureFilterResponse = (
      exception: unknown,
      acceptLanguage = 'en'
    ): {
      statusCode: number;
      headers: Record<string, string>;
      body: Record<string, unknown>;
    } => {
      let statusCode = 0;
      const headers: Record<string, string> = {};
      let body: Record<string, unknown> = {};

      const fakeReq = {
        method: 'GET',
        originalUrl: '/api/v1/farms',
        url: '/api/v1/farms',
        headers: {
          'accept-language': acceptLanguage,
          'x-trace-id': 'trc-econnreset-test-001',
        },
      };
      const fakeRes = {
        setHeader: (k: string, v: string) => {
          headers[k.toLowerCase()] = String(v);
          return fakeRes;
        },
        status: (code: number) => {
          statusCode = code;
          return fakeRes;
        },
        json: (payload: Record<string, unknown>) => {
          body = payload;
          return fakeRes;
        },
      };
      const host = {
        switchToHttp: () => ({
          getRequest: () => fakeReq,
          getResponse: () => fakeRes,
        }),
      } as unknown as ArgumentsHost;

      filter.catch(exception, host);
      return { statusCode, headers, body };
    };

    const rawReset = Object.assign(new Error('read ECONNRESET'), {
      code: 'ECONNRESET',
    });

    for (const locale of ['en', 'hi', 'mr'] as const) {
      const res = captureFilterResponse(rawReset, locale);
      expect(res.statusCode).toBe(503);
      expect(res.headers['retry-after']).toBe('2');
      expect(res.body.errorCode).toBe('ERR_TEMPORARY_CONNECTION_ERROR');
      expect(res.body.traceId).toBe('trc-econnreset-test-001');
      expect(String(res.body.detail)).not.toMatch(/ECONNRESET|socket|pg/i);
      expect(String(res.body.farmerFriendlyDetail)).not.toMatch(
        /ECONNRESET|socket|pg/i
      );
    }

    const writeInterrupted = Object.assign(
      new Error('Connection terminated unexpectedly'),
      { code: 'ERR_DB_WRITE_INTERRUPTED' }
    );
    const writeRes = captureFilterResponse(writeInterrupted, 'en');
    expect(writeRes.statusCode).toBe(503);
    expect(writeRes.body.errorCode).toBe('ERR_DB_WRITE_INTERRUPTED');
    expect(String(writeRes.body.detail)).toContain('refresh and check');
  });

  it('5. [Frontend Read-Only Retry & Strict Non-Retry Write Safety] retries idempotent GET on transient ECONNRESET/503, sanitizes persistent errors, and NEVER retries POST writes', async () => {
    const originalFetch = globalThis.fetch;

    try {
      // 5a. Transient read ECONNRESET on attempt 1 + 503 on attempt 2 -> succeeds on attempt 3
      let getAttempts = 0;
      globalThis.fetch = (async () => {
        getAttempts += 1;
        if (getAttempts === 1) {
          throw new TypeError('read ECONNRESET');
        }
        if (getAttempts === 2) {
          return new Response(
            JSON.stringify({
              status: 503,
              title: 'Service Initializing',
              detail: 'read ECONNRESET',
            }),
            {
              status: 503,
              headers: { 'content-type': 'application/problem+json' },
            }
          );
        }
        return new Response(JSON.stringify({ items: [], totalCount: 0 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch;

      const farmsAfterRecovery = await apiClient.listFarms(farmerASession);
      expect(getAttempts).toBe(3);
      expect(farmsAfterRecovery.items).toEqual([]);

      // 5b. Persistent 503 returning raw "read ECONNRESET" must be sanitized into farmer-friendly message
      let persistentAttempts = 0;
      globalThis.fetch = (async () => {
        persistentAttempts += 1;
        return new Response(
          JSON.stringify({
            status: 503,
            title: 'Service Initializing',
            detail: 'read ECONNRESET',
          }),
          {
            status: 503,
            headers: { 'content-type': 'application/problem+json' },
          }
        );
      }) as typeof fetch;

      let capturedErr: unknown = null;
      try {
        await apiClient.listFarms(farmerASession);
      } catch (err) {
        capturedErr = err;
      }
      expect(persistentAttempts).toBe(3);
      expect(capturedErr).toBeInstanceOf(FarmerApiClientError);
      const clientErr = capturedErr as FarmerApiClientError;
      expect(clientErr.isTransient).toBe(true);
      expect(clientErr.farmerFriendlyMessage).not.toMatch(/ECONNRESET/i);
      expect(clientErr.farmerFriendlyMessage).toMatch(/Retry|try again/i);

      // 5c. CRITICAL WRITE SAFETY: POST mutation must NEVER automatically retry on 503 or socket drop
      let postAttempts = 0;
      globalThis.fetch = (async () => {
        postAttempts += 1;
        return new Response(
          JSON.stringify({
            status: 503,
            title: 'Temporary Connection Issue',
            errorCode: 'ERR_DB_WRITE_INTERRUPTED',
            detail:
              'The connection was interrupted while saving your changes. Please refresh and check before trying again.',
          }),
          {
            status: 503,
            headers: { 'content-type': 'application/problem+json' },
          }
        );
      }) as typeof fetch;

      await expect(
        apiClient.createFarm(farmerASession, {
          farmName: 'Must Not Duplicate Farm',
          stateCode: 'MH',
          districtName: 'Nashik',
          talukaName: 'Niphad',
          villageName: 'Niphad',
          declaredAreaHectares: 1.5,
          areaDiscrepancyAcknowledged: true,
        })
      ).rejects.toBeInstanceOf(FarmerApiClientError);
      expect(postAttempts).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }

    // 5d. Verify DatabaseFoundationService strictly refuses to retry ERR_DB_WRITE_INTERRUPTED / ERR_DB_COMMIT_INTERRUPTED
    const isTransient = (
      db as unknown as { isTransientDatabaseError: (err: unknown) => boolean }
    ).isTransientDatabaseError.bind(db);
    expect(
      isTransient(
        Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
      )
    ).toBe(true);
    expect(
      isTransient(
        Object.assign(new Error('write interrupted'), {
          code: 'ERR_DB_WRITE_INTERRUPTED',
        })
      )
    ).toBe(false);
    expect(
      isTransient(
        Object.assign(new Error('commit interrupted'), {
          code: 'ERR_DB_COMMIT_INTERRUPTED',
        })
      )
    ).toBe(false);
  });

  it('6. [Concurrent Dashboard Requests & Strict Tenant Isolation] serves parallel multi-tenant dashboard waves with zero cross-tenant leakage', async () => {
    const [a1, b1, a2, b2] = await Promise.all([
      loadDashboardWaveSet(apiClient, farmerASession),
      loadDashboardWaveSet(apiClient, farmerBSession),
      loadDashboardWaveSet(apiClient, farmerASession),
      loadDashboardWaveSet(apiClient, farmerBSession),
    ]);

    expect(a1.farms.items.map((f) => f.farmName)).toEqual([
      'Kulkarni Nashik Vineyard',
    ]);
    expect(a2.farms.items.map((f) => f.farmName)).toEqual([
      'Kulkarni Nashik Vineyard',
    ]);
    expect(b1.farms.items.map((f) => f.farmName)).toEqual([
      'Deshmukh Satara Organic Farm',
    ]);
    expect(b2.farms.items.map((f) => f.farmName)).toEqual([
      'Deshmukh Satara Organic Farm',
    ]);
  });

  it('7. [Mobile/PWA Navigation, Trilingual SSR, GC-17 Subscription & GC-18 Disputes Regression] renders cleanly in EN/HI/MR and keeps GC-17/GC-18 endpoints healthy', async () => {
    for (const locale of ['en', 'hi', 'mr'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(App, {
          apiClient,
          initialSession: { ...farmerASession, locale },
        })
      );
      expect(html).toContain('data-failed-panels=""');
      expect(html).not.toContain('read ECONNRESET');
    }

    // GC-17 subscription summary & usage endpoints remain healthy
    const subSummary = await apiClient.getCurrentSubscription(farmerASession);
    expect(subSummary).toBeDefined();
    const subUsage = await apiClient.getSubscriptionUsage(farmerASession);
    expect(subUsage).toBeDefined();

    // GC-18 disputes endpoint remains healthy
    const disputes = await apiClient.listMyDisputes(farmerASession);
    expect(Array.isArray(disputes.disputes)).toBe(true);
  });
});
