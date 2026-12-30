import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import type {
  HistoricalWeatherComparisonDto,
  NormalizedWeatherBundle,
  WeatherAlertEventDto,
  WeatherDateRangeInput,
  WeatherLocationInput,
} from '../../src/backend/core-domain/dto/weather-climate.dto';
import { WeatherAgriculturalAdvisoryService } from '../../src/backend/core-domain/services/weather-agricultural-advisory.service';
import { WeatherClimateService } from '../../src/backend/core-domain/services/weather-climate.service';
import {
  MetNorwayWeatherProvider,
  type WeatherFetchOptions,
  type WeatherProvider,
  WeatherDataNormalizer,
  WeatherDataQualityService,
  WeatherProviderError,
  WeatherProviderRegistry,
  validateAllowedProviderEndpoint,
  validateAndTruncateCoordinates,
} from '../../src/backend/core-domain/services/weather-providers';
import {
  type ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { WeatherClimateSection } from '../../src/frontend/components/WeatherClimateSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  buildWeatherScopeKey,
  clearOfflineWeatherSnapshotsForTenant,
  loadOfflineWeatherSnapshot,
  saveOfflineWeatherSnapshot,
} from '../../src/frontend/utils/weather-offline-store';

function authHeaders(
  session: {
    sessionToken?: string;
    tenantId: string;
    userId: string;
    locale?: string;
  },
  localeOverride?: 'en' | 'hi' | 'mr'
): Record<string, string> {
  const loc = localeOverride ?? session.locale ?? 'en';
  return {
    Authorization: `Bearer ${session.sessionToken ?? ''}`,
    'x-tenant-id': session.tenantId,
    'x-user-id': session.userId,
    'x-locale': loc,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function buildControlledWeatherBundle(opts: {
  readonly latitude: number;
  readonly longitude: number;
  readonly temperatureC?: number;
  readonly maxTempC?: number;
  readonly minTempC?: number;
  readonly dailyRainMm?: number;
  readonly windSpeedKmh?: number;
  readonly conditionCode?: NormalizedWeatherBundle['current']['conditionCode'];
  readonly forecastIssuedAtIso?: string;
  readonly retrievedAtIso?: string;
  readonly drySpell?: boolean;
}): NormalizedWeatherBundle {
  const now = new Date();
  const temp = opts.temperatureC ?? 29.5;
  const maxT = opts.maxTempC ?? 33.0;
  const minT = opts.minTempC ?? 21.0;
  const rainDay = opts.dailyRainMm ?? 2.5;
  const windKmh = opts.windSpeedKmh ?? 14.4;
  const cond = opts.conditionCode ?? 'PARTLY_CLOUDY';
  const issuedIso = opts.forecastIssuedAtIso ?? now.toISOString();
  const retrievedIso = opts.retrievedAtIso ?? now.toISOString();

  const hourly = Array.from({ length: 24 }, (_, idx) => {
    const slotTime = new Date(now.getTime() + idx * 3_600_000).toISOString();
    return {
      timestampIso: slotTime,
      temperatureC: Number((temp + (idx % 4) * 0.4).toFixed(1)),
      rainProbabilityPct: null,
      expectedPrecipitationMm: idx < 6 ? Number((rainDay / 6).toFixed(1)) : 0,
      windSpeedKmh: windKmh,
      windDirectionDeg: 225,
      windDirectionCompass: 'SW',
      relativeHumidityPct: 62,
      cloudCoveragePct: 40,
      conditionCode: cond,
      conditionLabel: WeatherDataNormalizer.getConditionLabel(cond),
      providerSymbolCode: 'partlycloudy_day',
    };
  });

  const daily = Array.from({ length: 7 }, (_, dayIdx) => {
    const dt = new Date(now.getTime() + dayIdx * 86_400_000);
    const dateLocal = WeatherDataNormalizer.formatDateInTimezone(
      dt,
      'Asia/Kolkata'
    );
    const sun = WeatherDataNormalizer.computeSunTimesUtc(
      opts.latitude,
      opts.longitude,
      dateLocal
    );
    return {
      dateLocal,
      minTempC: minT,
      maxTempC: maxT,
      rainProbabilityPct: null,
      expectedRainfallMm: opts.drySpell ? 0.2 : dayIdx === 0 ? rainDay : 4.0,
      windSpeedKmh: windKmh,
      relativeHumidityPct: 60,
      sunriseIso: sun.sunriseIso,
      sunsetIso: sun.sunsetIso,
      conditionCode: cond,
      summary: WeatherDataNormalizer.getConditionLabel(cond),
      providerSymbolCode: 'partlycloudy_day',
    };
  });

  return {
    providerId: 'TEST_CONTROLLED_PROVIDER',
    providerName: 'Controlled Verification Weather Provider',
    providerAttribution:
      'Controlled deterministic test provider (used only in automated QA).',
    licenceSummary: 'Test Harness Only',
    licenceUrl: 'https://api.met.no/doc/License',
    latitude: opts.latitude,
    longitude: opts.longitude,
    timezone: 'Asia/Kolkata',
    dataSourceType: 'MODEL_FORECAST',
    forecastIssuedAtIso: issuedIso,
    retrievedAtIso: retrievedIso,
    validUntilIso: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
    httpExpiresIso: new Date(now.getTime() + 30 * 60_000).toISOString(),
    httpLastModified: now.toUTCString(),
    units: {
      temperature: 'C',
      rainfall: 'mm',
      windSpeed: 'km/h',
      pressure: 'hPa',
      humidity: '%',
    },
    current: {
      temperatureC: temp,
      feelsLikeC: Number((temp + 1.2).toFixed(1)),
      minTempC: minT,
      maxTempC: maxT,
      relativeHumidityPct: 62,
      windSpeedKmh: windKmh,
      windSpeedMs: Number((windKmh / 3.6).toFixed(1)),
      windDirectionDeg: 225,
      windDirectionCompass: 'SW',
      pressureHpa: 1009.5,
      cloudCoveragePct: 40,
      rainfallMm1h: Number((rainDay / 12).toFixed(1)),
      rainfallMm6h: Number((rainDay / 2).toFixed(1)),
      uvIndex: 6.4,
      conditionCode: cond,
      conditionLabel: WeatherDataNormalizer.getConditionLabel(cond),
      providerSymbolCode: 'partlycloudy_day',
      observationTimestampIso: now.toISOString(),
      dataSourceType: 'MODEL_FORECAST',
    },
    hourly,
    daily,
  };
}

class FaultInjectableTestWeatherProvider implements WeatherProvider {
  public readonly metadata = {
    providerId: 'TEST_CONTROLLED_PROVIDER',
    providerName: 'Controlled Verification Weather Provider',
    role: 'PRIMARY_FORECAST' as const,
    commercialUsePermitted: true,
    paidSubscriptionRequired: false,
    licenceSummary: 'Test Harness Only',
    licenceUrl: 'https://api.met.no/doc/License',
    attributionText:
      'Controlled deterministic test provider (used only in automated QA).',
    allowedHosts: ['api.met.no'],
  };

  public callCount = 0;
  public nextError: Error | null = null;
  public nextBundleFactory: (loc: WeatherLocationInput) => NormalizedWeatherBundle =
    (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
      });
  public nextAlerts: WeatherAlertEventDto[] = [];

  public async fetchForecastBundle(
    location: WeatherLocationInput,
    _options?: WeatherFetchOptions
  ): Promise<NormalizedWeatherBundle> {
    this.callCount += 1;
    if (this.nextError) {
      const err = this.nextError;
      this.nextError = null;
      throw err;
    }
    return this.nextBundleFactory(location);
  }

  public async getCurrentWeather(location: WeatherLocationInput) {
    return (await this.fetchForecastBundle(location)).current;
  }

  public async getHourlyForecast(location: WeatherLocationInput) {
    return (await this.fetchForecastBundle(location)).hourly;
  }

  public async getDailyForecast(location: WeatherLocationInput) {
    return (await this.fetchForecastBundle(location)).daily;
  }

  public async getWeatherAlerts(): Promise<readonly WeatherAlertEventDto[]> {
    return this.nextAlerts;
  }
}

class ControlledHistoricalProvider implements WeatherProvider {
  public readonly metadata = {
    providerId: 'NASA_POWER',
    providerName: 'NASA POWER Agroclimatology (Test)',
    role: 'HISTORICAL_CLIMATE' as const,
    commercialUsePermitted: true,
    paidSubscriptionRequired: false,
    licenceSummary: 'NASA Open Data Policy (CC0 / Public Domain)',
    licenceUrl: 'https://power.larc.nasa.gov/docs/services/api/',
    attributionText: 'NASA POWER Project (AG Community).',
    allowedHosts: ['power.larc.nasa.gov'],
  };

  public callCount = 0;

  public async getCurrentWeather(): Promise<never> {
    throw new Error('Not supported');
  }
  public async getHourlyForecast() {
    return [];
  }
  public async getDailyForecast() {
    return [];
  }
  public async getWeatherAlerts() {
    return [];
  }

  public async getHistoricalWeather(
    _location: WeatherLocationInput,
    dateRange: WeatherDateRangeInput
  ): Promise<HistoricalWeatherComparisonDto> {
    this.callCount += 1;
    return {
      available: true,
      providerId: this.metadata.providerId,
      sourceAttribution: this.metadata.attributionText,
      licenceSummary: this.metadata.licenceSummary,
      periodStart: dateRange.startDate,
      periodEnd: dateRange.endDate,
      periodTotalRainfallMm: 42.6,
      dailyAverageRainfallMm: 6.1,
      dailyRecords: [
        { date: dateRange.startDate, rainfallMm: 12.4, maxTempC: 31.2, minTempC: 20.1 },
        { date: dateRange.endDate, rainfallMm: 30.2, maxTempC: 29.8, minTempC: 19.5 },
      ],
      unavailableReason: null,
    };
  }
}

describe('GC-20 Weather & Climate Intelligence Platform', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let dbService: DatabaseFoundationService;
  let weatherService: WeatherClimateService;
  let providerRegistry: WeatherProviderRegistry;
  let testProvider: FaultInjectableTestWeatherProvider;
  let testHistProvider: ControlledHistoricalProvider;

  let tempPersistDir: string;
  let pgliteDataDir: string;

  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let farmerAFarmWithCoordsId: string;
  let farmerAFarmNoCoordsId: string;
  let farmerAPlotId: string;
  let farmerBFarmId: string;

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc20-persist-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc20-pglite-'));

    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: pgliteDataDir,
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      MARKETPLACE_MODERATION_REQUIRED: 'false',
      PAYMENT_LIVE_MODE_ENABLED: 'false',
      PAYOUT_LIVE_MODE_ENABLED: 'false',
    });
    await app.init();
    const server = await app.listen(0, '127.0.0.1');
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);
    dbService = app.get(DatabaseFoundationService);
    weatherService = app.get(WeatherClimateService);
    providerRegistry = weatherService.getProviderRegistry();

    // Register deterministic fault-injectable provider alongside real MET_NORWAY
    testProvider = new FaultInjectableTestWeatherProvider();
    testHistProvider = new ControlledHistoricalProvider();
    providerRegistry.register(testProvider);
    providerRegistry.register(testHistProvider);
    providerRegistry.setPrimaryForecastProvider(testProvider.metadata.providerId);

    const signInFarmer = async (
      phoneE164: string,
      farmerName: string,
      locale: 'en' | 'hi' | 'mr' = 'en'
    ): Promise<ActiveFarmerSession> => {
      const ch = await apiClient.requestLoginOtp({
        phoneE164,
        preferredLocale: locale,
      });
      const verified = await apiClient.verifyLoginOtp({
        challengeId: ch.challengeId,
        phoneE164,
        otpCode: ch.devTestOtpCode!,
        farmerName,
        primaryRole: 'FARM_OPERATOR',
        preferredLocale: locale,
      });
      return mapAuthSessionDtoToActiveSession(verified);
    };

    farmerASession = await signInFarmer('+919822100201', 'Suresh Patil', 'en');
    farmerBSession = await signInFarmer('+919822100202', 'Ramesh Deshmukh', 'mr');

    // Create Farmer A's Nashik farm with exact center GPS coordinates
    const farmA = await apiClient.createFarm(farmerASession, {
      farmName: 'Nashik Main Vineyard',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.5,
    });
    farmerAFarmWithCoordsId = farmA.farmId;

    // Create a parcel & plot with exact Nashik boundary geometry
    const parcelA = await apiClient.createParcel(farmerASession, {
      farmId: farmerAFarmWithCoordsId,
      parcelName: 'North Survey 42',
      surveyOrGatNumber: '42/1A',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Pimpalgaon',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.981, 20.165],
            [73.982, 20.165],
            [73.982, 20.166],
            [73.981, 20.166],
            [73.981, 20.165],
          ],
        ],
      },
    });

    const plotA = await apiClient.createPlot(farmerASession, {
      farmId: farmerAFarmWithCoordsId,
      parcelId: parcelA.parcelId,
      plotName: 'Plot A - Thompson Grapes',
      declaredAreaHectares: 0.42,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.9812, 20.1652],
            [73.9818, 20.1652],
            [73.9818, 20.1658],
            [73.9812, 20.1658],
            [73.9812, 20.1652],
          ],
        ],
      },
    });
    farmerAPlotId = plotA.plotId;

    // Start an active crop cycle on Plot A so agricultural insights link to the active crop
    await apiClient.createCropCycle(farmerASession, {
      farmId: farmerAFarmWithCoordsId,
      plotId: farmerAPlotId,
      cropName: 'Thompson Seedless Grapes',
      cropCategory: 'FRUITS_ORCHARD',
      season: 'RABI',
      sowingDate: '2026-10-15',
    });

    // Create a second farm WITHOUT coordinates (to test missing-coordinates handling)
    const noCoordsFarm = await apiClient.createFarm(farmerASession, {
      farmName: 'Unmapped Rainfed Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Sinnar',
      villageName: 'Dubere',
      declaredAreaHectares: 2.0,
    });
    farmerAFarmNoCoordsId = noCoordsFarm.farmId;

    // Create Farmer B's farm (separate tenant)
    const farmB = await apiClient.createFarm(farmerBSession, {
      farmName: 'Baramati Sugarcane Farm',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Baramati',
      villageName: 'Malegaon',
      declaredAreaHectares: 3.5,
    });
    farmerBFarmId = farmB.farmId;

    // Persist verified GPS center coordinates on Farm A & Farm B (while leaving Unmapped Rainfed Farm NULL)
    await dbService.withTenantTransaction(farmerASession.tenantId, async (tx) => {
      await tx.query(
        `UPDATE public.farms
         SET center_latitude = 20.1667, center_longitude = 73.9833
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [farmerASession.tenantId, farmerAFarmWithCoordsId]
      );
    });
    await dbService.withTenantTransaction(farmerBSession.tenantId, async (tx) => {
      await tx.query(
        `UPDATE public.farms
         SET center_latitude = 18.1516, center_longitude = 74.5768
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [farmerBSession.tenantId, farmerBFarmId]
      );
    });
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempPersistDir) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
    if (pgliteDataDir) {
      rmSync(pgliteDataDir, { recursive: true, force: true });
    }
  });

  // ==========================================================================
  // 1. LIVE MET NORWAY VERIFICATION (REAL FREE COMMERCIAL API)
  // ==========================================================================
  it('verifies live MET Norway Locationforecast 2.0 integration for Indian farm coordinates (CC BY 4.0 commercial-free)', async () => {
    const liveProvider = new MetNorwayWeatherProvider();
    expect(liveProvider.metadata.commercialUsePermitted).toBe(true);
    expect(liveProvider.metadata.paidSubscriptionRequired).toBe(false);
    expect(liveProvider.metadata.licenceSummary).toContain('CC BY 4.0');

    const bundle = await liveProvider.fetchForecastBundle({
      latitude: 19.9975,
      longitude: 73.7898,
      timezone: 'Asia/Kolkata',
    });

    expect(bundle.providerId).toBe('MET_NORWAY');
    expect(bundle.dataSourceType).toBe('MODEL_FORECAST');
    expect(bundle.current.temperatureC).toBeGreaterThan(-10);
    expect(bundle.current.temperatureC).toBeLessThan(60);
    expect(bundle.hourly.length).toBeGreaterThanOrEqual(24);
    expect(bundle.daily.length).toBeGreaterThanOrEqual(6);
    expect(bundle.daily[0].sunriseIso).toBeTruthy();
    expect(bundle.daily[0].sunsetIso).toBeTruthy();
    expect(bundle.providerAttribution).toContain('MET Norway');
  }, 30_000);

  // ==========================================================================
  // 2. UNIT NORMALIZATION, DATA QUALITY, COORDINATES & SSRF SECURITY
  // ==========================================================================
  it('enforces unit normalization, solar sunrise/sunset, SSRF host allowlist, coordinate validation, and monotonic freshness guards', () => {
    // Unit conversions
    expect(WeatherDataNormalizer.msToKmh(10)).toBe(36);
    expect(WeatherDataNormalizer.msToKmh(-1)).toBeNull();
    expect(WeatherDataNormalizer.degreesToCompass(0)).toBe('N');
    expect(WeatherDataNormalizer.degreesToCompass(90)).toBe('E');
    expect(WeatherDataNormalizer.degreesToCompass(225)).toBe('SW');

    // Solar calculation (Nashik ~20N, 73.8E)
    const sun = WeatherDataNormalizer.computeSunTimesUtc(19.9975, 73.7898, '2026-06-21');
    expect(sun.sunriseIso).toBeTruthy();
    expect(sun.sunsetIso).toBeTruthy();
    expect(Date.parse(sun.sunsetIso!)).toBeGreaterThan(Date.parse(sun.sunriseIso!));

    // Coordinate validation & 4-decimal truncation
    const clean = validateAndTruncateCoordinates(19.99754321, 73.78981234);
    expect(clean.lat).toBe(19.9975);
    expect(clean.lon).toBe(73.7898);
    expect(() => validateAndTruncateCoordinates(0, 0)).toThrow(WeatherProviderError);
    expect(() => validateAndTruncateCoordinates(95, 73)).toThrow(WeatherProviderError);
    expect(() => validateAndTruncateCoordinates(20, 190)).toThrow(WeatherProviderError);
    expect(() => validateAndTruncateCoordinates(Number.NaN, 73)).toThrow(WeatherProviderError);

    // SSRF allowlist enforcement
    expect(() =>
      validateAllowedProviderEndpoint('https://api.met.no/weatherapi/locationforecast/2.0/complete')
    ).not.toThrow();
    expect(() =>
      validateAllowedProviderEndpoint('https://power.larc.nasa.gov/api/temporal/daily/point')
    ).not.toThrow();
    expect(() =>
      validateAllowedProviderEndpoint('http://api.met.no/weatherapi/locationforecast/2.0/complete')
    ).toThrow(WeatherProviderError);
    expect(() =>
      validateAllowedProviderEndpoint('https://127.0.0.1/internal')
    ).toThrow(WeatherProviderError);
    expect(() =>
      validateAllowedProviderEndpoint('https://169.254.169.254/computeMetadata/v1/')
    ).toThrow(WeatherProviderError);
    expect(() =>
      validateAllowedProviderEndpoint('https://metadata.google.internal/')
    ).toThrow(WeatherProviderError);
    expect(() =>
      validateAllowedProviderEndpoint('https://evil-unapproved-host.example/weather')
    ).toThrow(WeatherProviderError);

    // Freshness & older-response rejection
    expect(
      WeatherDataQualityService.shouldReplaceSnapshot(
        '2026-12-28T10:00:00.000Z',
        '2026-12-28T09:00:00.000Z'
      )
    ).toBe(false);
    expect(
      WeatherDataQualityService.shouldReplaceSnapshot(
        '2026-12-28T10:00:00.000Z',
        '2026-12-28T11:00:00.000Z'
      )
    ).toBe(true);

    const staleEval = WeatherDataQualityService.evaluateFreshness({
      retrievedAtIso: new Date(Date.now() - 8 * 3_600_000).toISOString(),
      forecastIssuedAtIso: new Date(Date.now() - 10 * 3_600_000).toISOString(),
      expiresAtIso: new Date(Date.now() - 7 * 3_600_000).toISOString(),
    });
    expect(staleEval.isStale).toBe(true);
    expect(staleEval.dataQualityStatus).toBe('STALE');
    expect(staleEval.staleWarning?.en).toBeTruthy();
  });

  // ==========================================================================
  // 3. FARM/PLOT RESOLUTION, MISSING COORDS, CACHE HIT & MONOTONIC GUARD
  // ==========================================================================
  it('loads farm and plot weather, caches in PostgreSQL, avoids redundant calls, and rejects older responses', async () => {
    testProvider.callCount = 0;
    testProvider.nextError = null;
    const newerIssuedIso = new Date().toISOString();
    testProvider.nextBundleFactory = (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
        temperatureC: 31.4,
        forecastIssuedAtIso: newerIssuedIso,
      });

    // First call -> cache miss, fetches from provider and caches in PostgreSQL
    const first = await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}`)
      .set(authHeaders(farmerASession))
      .expect(200);

    expect(testProvider.callCount).toBe(1);
    expect(first.body.location.coordinateStatus).toBe('EXACT_FARM');
    expect(first.body.location.latitude).toBeCloseTo(20.1667, 3);
    expect(first.body.currentWeather.temperatureC).toBe(31.4);
    expect(first.body.cache.cacheHit).toBe(false);
    expect(first.body.entitlement.weatherAccessEnabled).toBe(true);
    expect(first.body.entitlement.requiresPaidUpgradeForBasicWeather).toBe(false);

    // Second identical call -> PostgreSQL cache hit (zero external provider call!)
    const second = await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}`)
      .set(authHeaders(farmerASession))
      .expect(200);

    expect(testProvider.callCount).toBe(1);
    expect(second.body.cache.cacheHit).toBe(true);
    expect(second.body.currentWeather.temperatureC).toBe(31.4);

    // Monotonic guard: forceRefresh returns an OLDER forecastIssuedAtIso -> must NOT overwrite newer cached snapshot
    const olderIssuedIso = new Date(Date.parse(newerIssuedIso) - 3_600_000).toISOString();
    testProvider.nextBundleFactory = (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
        temperatureC: 19.0,
        forecastIssuedAtIso: olderIssuedIso,
      });

    const olderAttempt = await request(app.getHttpServer())
      .get(
        `/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}&forceRefresh=true`
      )
      .set(authHeaders(farmerASession))
      .expect(200);

    expect(testProvider.callCount).toBe(2);
    expect(olderAttempt.body.currentWeather.temperatureC).toBe(31.4);

    // Plot-level coordinate resolution
    const plotWeather = await request(app.getHttpServer())
      .get(
        `/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}&plotId=${farmerAPlotId}`
      )
      .set(authHeaders(farmerASession))
      .expect(200);

    expect(plotWeather.body.location.coordinateStatus).toBe('EXACT_PLOT');
    expect(plotWeather.body.location.plotId).toBe(farmerAPlotId);
    expect(plotWeather.body.location.latitude).toBeCloseTo(20.1655, 3);
    expect(plotWeather.body.location.longitude).toBeCloseTo(73.9815, 3);

    // Missing farm coordinates -> NEVER silently substitutes unrelated location
    const missing = await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerAFarmNoCoordsId}`)
      .set(authHeaders(farmerASession))
      .expect(200);

    expect(missing.body.location.coordinateStatus).toBe('MISSING');
    expect(missing.body.location.coordinateCorrectionRequired).toBe(true);
    expect(missing.body.location.latitude).toBeNull();
    expect(missing.body.location.longitude).toBeNull();
    expect(missing.body.currentWeather).toBeNull();
    expect(missing.body.location.accuracyWarning?.en).toContain('Unmapped Rainfed Farm');
  });

  // ==========================================================================
  // 4. FAULT INJECTION: TIMEOUT, 429 RATE LIMIT, UNAVAILABLE, INVALID RESPONSE
  // ==========================================================================
  it('degrades gracefully on timeout, rate limit, provider unavailability, and invalid responses using cached fallback without fabricating data', async () => {
    testProvider.nextError = null;
    // Seed a valid cache for Farmer B first
    testProvider.nextBundleFactory = (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
        temperatureC: 28.2,
      });
    await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerBFarmId}`)
      .set(authHeaders(farmerBSession))
      .expect(200);

    // 4a. Timeout -> serves last cached snapshot with stale fallback warning
    testProvider.nextError = new WeatherProviderError(
      'ERR_WEATHER_PROVIDER_TIMEOUT',
      'Timed out after 8000ms'
    );
    const timeoutRes = await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerBFarmId}&forceRefresh=true`)
      .set(authHeaders(farmerBSession))
      .expect(200);

    expect(timeoutRes.body.cache.servedFromStaleFallback).toBe(true);
    expect(timeoutRes.body.cache.isStale).toBe(true);
    expect(timeoutRes.body.currentWeather.temperatureC).toBe(28.2);
    expect(timeoutRes.body.providerError?.code).toBe('ERR_WEATHER_PROVIDER_TIMEOUT');
    expect(timeoutRes.body.alerts).toEqual([]); // Never generates forecast alerts from stale data

    // 4b. Rate limited (429) -> persists RATE_LIMITED status and serves cached fallback
    testProvider.nextError = new WeatherProviderError(
      'ERR_WEATHER_PROVIDER_RATE_LIMITED',
      'HTTP 429 Too Many Requests',
      { httpStatus: 429, retryAfterSeconds: 120 }
    );
    const rateLimitRes = await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerBFarmId}&forceRefresh=true`)
      .set(authHeaders(farmerBSession))
      .expect(200);

    expect(rateLimitRes.body.providerError?.code).toBe('ERR_WEATHER_PROVIDER_RATE_LIMITED');
    expect(rateLimitRes.body.provider?.status).toBe('RATE_LIMITED');
    expect(rateLimitRes.body.cache.servedFromStaleFallback).toBe(true);

    // Check /api/v1/weather/providers reflects RATE_LIMITED status
    const providersRes = await request(app.getHttpServer())
      .get('/api/v1/weather/providers')
      .set(authHeaders(farmerBSession))
      .expect(200);
    const controlledStatus = providersRes.body.find(
      (p: { providerId: string }) => p.providerId === 'TEST_CONTROLLED_PROVIDER'
    );
    expect(controlledStatus?.status).toBe('RATE_LIMITED');
    expect(controlledStatus?.lastErrorCode).toBe('ERR_WEATHER_PROVIDER_RATE_LIMITED');

    // 4c. Provider invalid response on an uncached manual coordinate -> returns currentWeather: null (never fabricates!)
    await request(app.getHttpServer())
      .patch('/api/v1/weather/preferences')
      .set(authHeaders(farmerBSession))
      .send({
        manualLocationName: 'Satara Ridge',
        manualLatitude: 17.6805,
        manualLongitude: 74.0183,
      })
      .expect(200);

    testProvider.nextError = new WeatherProviderError(
      'ERR_WEATHER_INVALID_RESPONSE',
      'Out-of-range temperature (999C)'
    );
    const invalidRes = await request(app.getHttpServer())
      .get('/api/v1/weather/dashboard?useManualLocation=true')
      .set(authHeaders(farmerBSession))
      .expect(200);

    expect(invalidRes.body.currentWeather).toBeNull();
    expect(invalidRes.body.hourlyForecast).toEqual([]);
    expect(invalidRes.body.dailyForecast).toEqual([]);
    expect(invalidRes.body.providerError?.code).toBe('ERR_WEATHER_INVALID_RESPONSE');
  });

  // ==========================================================================
  // 5. AGRICULTURAL INSIGHTS, NON-PRESCRIPTIVE SAFEGUARDS & GC-19 ALERTS
  // ==========================================================================
  it('generates contextual non-prescriptive insights, deduplicated GC-19 weather alerts, and respects user alert opt-out', async () => {
    testProvider.nextError = null;
    const activityCountBefore = await dbService.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) => {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.farm_activities WHERE tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
        return Number(r.rows[0]?.cnt ?? 0);
      }
    );

    // Inject severe rain + high heat + strong wind + thunderstorm forecast (fresh)
    const freshIssuedIso = new Date(Date.now() + 60_000).toISOString();
    testProvider.nextBundleFactory = (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
        temperatureC: 41.5,
        maxTempC: 42.0,
        minTempC: 24.0,
        dailyRainMm: 62.0,
        windSpeedKmh: 52.0,
        conditionCode: 'THUNDERSTORM',
        forecastIssuedAtIso: freshIssuedIso,
      });

    const severeRes = await request(app.getHttpServer())
      .get(
        `/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}&plotId=${farmerAPlotId}&forceRefresh=true`
      )
      .set(authHeaders(farmerASession, 'hi'))
      .expect(200);

    // Insights exist, reference active crop, and carry strict non-prescriptive disclaimer
    const insightIds = severeRes.body.agriculturalInsights.map(
      (i: { ruleId: string }) => i.ruleId
    );
    expect(insightIds).toContain('RULE_HEAVY_RAIN_DRAINAGE');
    expect(insightIds).toContain('RULE_HIGH_TEMP_WATER_REVIEW');
    expect(insightIds).toContain('RULE_STRONG_WIND_CHECK');
    for (const insight of severeRes.body.agriculturalInsights) {
      expect(insight.isGeneralObservationOnly).toBe(true);
      expect(insight.linkedCropNames).toContain('Thompson Seedless Grapes');
      expect(insight.disclaimer.hi).toBeTruthy();
    }

    // Alerts are explicitly labeled FORECAST_THRESHOLD_ADVISORY (never faked as official IMD warnings)
    const alertTypes = severeRes.body.alerts.map(
      (a: { alertType: string }) => a.alertType
    );
    expect(alertTypes).toContain('HEAVY_RAINFALL');
    expect(alertTypes).toContain('HEATWAVE');
    expect(alertTypes).toContain('STRONG_WIND');
    expect(alertTypes).toContain('THUNDERSTORM');
    for (const alert of severeRes.body.alerts) {
      expect(alert.sourceKind).toBe('FORECAST_THRESHOLD_ADVISORY');
      expect(alert.officialWarningDisclaimer.en).toContain('not an official IMD');
    }

    // Verify GC-19 in-app notifications were created with category WEATHER_CLIMATE_ALERT
    const notifRes1 = await request(app.getHttpServer())
      .get('/api/v1/notifications?category=WEATHER_CLIMATE_ALERT')
      .set(authHeaders(farmerASession))
      .expect(200);
    const initialWeatherNotifCount = notifRes1.body.items.length;
    expect(initialWeatherNotifCount).toBeGreaterThanOrEqual(4);

    // Re-fetching the same severe forecast must NOT create duplicate GC-19 notifications
    const laterIssuedIso = new Date(Date.now() + 120_000).toISOString();
    testProvider.nextBundleFactory = (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
        temperatureC: 41.5,
        maxTempC: 42.0,
        minTempC: 24.0,
        dailyRainMm: 62.0,
        windSpeedKmh: 52.0,
        conditionCode: 'THUNDERSTORM',
        forecastIssuedAtIso: laterIssuedIso,
      });
    await request(app.getHttpServer())
      .get(
        `/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}&plotId=${farmerAPlotId}&forceRefresh=true`
      )
      .set(authHeaders(farmerASession))
      .expect(200);

    const notifRes2 = await request(app.getHttpServer())
      .get('/api/v1/notifications?category=WEATHER_CLIMATE_ALERT')
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(notifRes2.body.items.length).toBe(initialWeatherNotifCount);

    // Verify zero farming activities were automatically created or modified
    const activityCountAfter = await dbService.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) => {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.farm_activities WHERE tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
        return Number(r.rows[0]?.cnt ?? 0);
      }
    );
    expect(activityCountAfter).toBe(activityCountBefore);

    // Verify user alert preference opt-out suppresses new alerts for Farmer B
    await request(app.getHttpServer())
      .patch('/api/v1/weather/preferences')
      .set(authHeaders(farmerBSession))
      .send({ weatherAlertsEnabled: false })
      .expect(200);

    testProvider.nextBundleFactory = (loc) =>
      buildControlledWeatherBundle({
        latitude: loc.latitude,
        longitude: loc.longitude,
        temperatureC: 3.0,
        minTempC: 2.5,
        maxTempC: 16.0,
        dailyRainMm: 0,
        forecastIssuedAtIso: new Date(Date.now() + 180_000).toISOString(),
      });
    await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerBFarmId}&forceRefresh=true`)
      .set(authHeaders(farmerBSession))
      .expect(200);

    const farmerBWeatherNotifs = await request(app.getHttpServer())
      .get('/api/v1/notifications?category=WEATHER_CLIMATE_ALERT')
      .set(authHeaders(farmerBSession))
      .expect(200);
    expect(farmerBWeatherNotifs.body.items.length).toBe(0);

    // Dry spell rule check directly on advisory engine
    const dryBundle = buildControlledWeatherBundle({
      latitude: 20.1667,
      longitude: 73.9833,
      drySpell: true,
    });
    const dryRain = WeatherDataNormalizer.buildRainfallIntelligence(
      dryBundle.hourly,
      dryBundle.daily
    );
    expect(dryRain.dryPeriodDetected).toBe(true);
    const dryInsights = WeatherAgriculturalAdvisoryService.generateInsights({
      bundle: dryBundle,
      rainfall: dryRain,
      activeCrops: [],
      locale: 'mr',
    });
    expect(
      dryInsights.some((i) => i.ruleId === 'RULE_DRY_PERIOD_IRRIGATION_REVIEW')
    ).toBe(true);
  });

  // ==========================================================================
  // 6. SECURITY, AUTH, CROSS-TENANT RLS ISOLATION & HISTORICAL RAINFALL
  // ==========================================================================
  it('enforces authentication, cross-tenant farm/plot denial, PostgreSQL RLS isolation, and historical rainfall limits', async () => {
    // Unauthenticated rejected with 401
    await request(app.getHttpServer())
      .get('/api/v1/weather/dashboard')
      .expect(401);

    // Tenant B attempting to access Tenant A's farm or plot -> 404
    await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?farmId=${farmerAFarmWithCoordsId}`)
      .set(authHeaders(farmerBSession))
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/weather/dashboard?plotId=${farmerAPlotId}`)
      .set(authHeaders(farmerBSession))
      .expect(404);

    // Tenant B attempting to set Tenant A's farm as default preference -> 404
    await request(app.getHttpServer())
      .patch('/api/v1/weather/preferences')
      .set(authHeaders(farmerBSession))
      .send({ defaultFarmId: farmerAFarmWithCoordsId })
      .expect(404);

    // Invalid manual coordinates rejected with 400
    await request(app.getHttpServer())
      .patch('/api/v1/weather/preferences')
      .set(authHeaders(farmerBSession))
      .send({ manualLatitude: 120, manualLongitude: 74 })
      .expect(400);

    // Direct PostgreSQL RLS check: Tenant B transaction sees ZERO Tenant A snapshots or alert events
    const leakedRows = await dbService.withTenantTransaction(
      farmerBSession.tenantId,
      async (tx) => {
        const s = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.weather_forecast_snapshots WHERE tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
        const a = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.weather_alert_events WHERE tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
        const p = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.weather_location_preferences WHERE tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
        return Number(s.rows[0]?.cnt) + Number(a.rows[0]?.cnt) + Number(p.rows[0]?.cnt);
      }
    );
    expect(leakedRows).toBe(0);

    // Historical rainfall comparison endpoint + PostgreSQL caching + window limit enforcement
    testHistProvider.callCount = 0;
    const hist1 = await request(app.getHttpServer())
      .get(
        `/api/v1/weather/historical?farmId=${farmerAFarmWithCoordsId}&startDate=2026-10-01&endDate=2026-10-07`
      )
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(hist1.body.historical.available).toBe(true);
    expect(hist1.body.historical.periodTotalRainfallMm).toBe(42.6);
    expect(testHistProvider.callCount).toBe(1);

    // Second call hits PostgreSQL historical cache
    const hist2 = await request(app.getHttpServer())
      .get(
        `/api/v1/weather/historical?farmId=${farmerAFarmWithCoordsId}&startDate=2026-10-01&endDate=2026-10-07`
      )
      .set(authHeaders(farmerASession))
      .expect(200);
    expect(hist2.body.historical.periodTotalRainfallMm).toBe(42.6);
    expect(testHistProvider.callCount).toBe(1);

    // Window exceeding plan limit (e.g., 60 days) rejected cleanly with 400
    await request(app.getHttpServer())
      .get(
        `/api/v1/weather/historical?farmId=${farmerAFarmWithCoordsId}&startDate=2026-08-01&endDate=2026-10-07`
      )
      .set(authHeaders(farmerASession))
      .expect(400);
  });

  // ==========================================================================
  // 7. PWA OFFLINE STORE & MULTILINGUAL (EN/HI/MR) UI RENDERING
  // ==========================================================================
  it('persists tenant-scoped offline weather snapshots and renders WeatherClimateSection cleanly in EN, HI, and MR', async () => {
    const dash = await apiClient.getWeatherDashboard(farmerASession, {
      farmId: farmerAFarmWithCoordsId,
    });
    expect(dash.currentWeather).toBeTruthy();

    const memStorage = createMemoryStorage();
    const originalWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { localStorage: memStorage };
    try {
      const scope = buildWeatherScopeKey({ farmId: farmerAFarmWithCoordsId });
      saveOfflineWeatherSnapshot({
        tenantId: farmerASession.tenantId,
        userId: farmerASession.userId,
        scopeKey: scope,
        dashboard: dash,
      });

      const restored = loadOfflineWeatherSnapshot({
        tenantId: farmerASession.tenantId,
        userId: farmerASession.userId,
        scopeKey: scope,
      });
      expect(restored?.dashboard.location.farmId).toBe(farmerAFarmWithCoordsId);

      // Tenant B must NOT read Tenant A's offline snapshot
      const crossTenant = loadOfflineWeatherSnapshot({
        tenantId: farmerBSession.tenantId,
        userId: farmerBSession.userId,
        scopeKey: scope,
      });
      expect(crossTenant).toBeNull();

      clearOfflineWeatherSnapshotsForTenant(
        farmerASession.tenantId,
        farmerASession.userId
      );
      expect(
        loadOfflineWeatherSnapshot({
          tenantId: farmerASession.tenantId,
          userId: farmerASession.userId,
          scopeKey: scope,
        })
      ).toBeNull();
    } finally {
      (globalThis as { window?: unknown }).window = originalWindow;
    }

    // Verify SSR rendering in English, Hindi, and Marathi
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(WeatherClimateSection, {
          session: { ...farmerASession, locale: loc },
          apiClient,
          t: FARMER_TRANSLATIONS[loc],
          locale: loc,
          isOnline: true,
          onBackToHome: () => undefined,
        })
      );
      expect(html).toContain('gc20-weather-climate-section');
      expect(html).toContain(
        FARMER_TRANSLATIONS[loc].gc20Title.replace(/&/g, '&amp;')
      );
    }
  });
});
