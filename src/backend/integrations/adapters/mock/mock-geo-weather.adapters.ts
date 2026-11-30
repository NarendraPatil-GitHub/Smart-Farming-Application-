import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  DailyWeatherForecastItem,
  IntegrationCallOptions,
  ReverseGeocodeRequest,
  ReverseGeocodeResponse,
  ValidateParcelBoundaryBoxRequest,
  ValidateParcelBoundaryBoxResponse,
  WeatherForecastRequest,
  WeatherForecastResponse,
} from '../../dto/integration-contracts.dto';
import {
  IGeolocationMappingPort,
  IWeatherPort,
} from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

// India geographic bounding box (approximate sovereign & agricultural bounds)
const INDIA_MIN_LAT = 6.5;
const INDIA_MAX_LAT = 37.5;
const INDIA_MIN_LON = 68.0;
const INDIA_MAX_LON = 97.5;

function isWithinIndiaBounds(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= INDIA_MIN_LAT &&
    lat <= INDIA_MAX_LAT &&
    lon >= INDIA_MIN_LON &&
    lon <= INDIA_MAX_LON
  );
}

function computeDeterministicGeohash(
  lat: number,
  lon: number,
  length: number
): string {
  const base32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  const digest = createHash('sha256')
    .update(`${lat.toFixed(4)}:${lon.toFixed(4)}`)
    .digest();
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += base32[digest[i] % 32];
  }
  return result;
}

/**
 * WU-P0-30 Category 5: Geolocation and Mapping Deterministic Mock Adapter (`GEOLOCATION_MAPPING` / `INT-09`)
 * - Validates coordinates against India bounding box
 * - Rounds logged coordinates to 3 decimal places (~110m) in telemetry logs
 * - Computes deterministic reverse geocoding and polygon bounding-box geodesic approximation
 */
@Injectable()
export class MockGeolocationMappingAdapter
  extends BaseDeterministicMockAdapter
  implements IGeolocationMappingPort
{
  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'GEOLOCATION_MAPPING',
      'INT-09',
      'MockGeolocationMappingAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async reverseGeocode(
    request: ReverseGeocodeRequest,
    options?: IntegrationCallOptions
  ): Promise<ReverseGeocodeResponse> {
    const roundedLat3 = Number(request.latitude?.toFixed(3) ?? 0);
    const roundedLng3 = Number(request.longitude?.toFixed(3) ?? 0);

    return this.executeGovernedCall(
      'reverseGeocode',
      request.tenantId,
      options,
      {
        roundedLat3,
        roundedLng3,
        locale: request.locale,
      },
      (correlationId) => {
        if (!isWithinIndiaBounds(request.latitude, request.longitude)) {
          throw this.createError(
            'ERR_GEO_OUTSIDE_INDIA_BOUNDS',
            `Coordinates (${request.latitude}, ${request.longitude}) fall outside the supported India geographic bounding box.`,
            400,
            false,
            correlationId
          );
        }

        const geohash7 = computeDeterministicGeohash(
          request.latitude,
          request.longitude,
          7
        );

        const isMaharashtraRegion =
          request.latitude >= 15.5 &&
          request.latitude <= 22.1 &&
          request.longitude >= 72.6 &&
          request.longitude <= 80.9;

        const stateName = isMaharashtraRegion ? 'Maharashtra' : 'Madhya Pradesh';
        const districtName = isMaharashtraRegion ? 'Nashik' : 'Indore';
        const talukaName = isMaharashtraRegion ? 'Niphad' : 'Sanwer';
        const villageName = isMaharashtraRegion ? 'Pimpalgaon Baswant' : 'Kshipra';

        return {
          ...this.buildMockMeta(correlationId),
          geohash7,
          stateName,
          districtName,
          talukaName,
          villageName,
          formattedAddress: `${villageName}, Taluka ${talukaName}, District ${districtName}, ${stateName}, India`,
          agroClimaticZone: isMaharashtraRegion
            ? 'Western Maharashtra Scarcity & Grape Belt Zone'
            : 'Malwa Plateau Soybean-Wheat Zone',
          roundedLat3,
          roundedLng3,
        };
      }
    );
  }

  public async validateParcelBoundaryBox(
    request: ValidateParcelBoundaryBoxRequest,
    options?: IntegrationCallOptions
  ): Promise<ValidateParcelBoundaryBoxResponse> {
    return this.executeGovernedCall(
      'validateParcelBoundaryBox',
      request.tenantId,
      options,
      {
        vertexCount: request.coordinatesLonLat?.length ?? 0,
      },
      (correlationId) => {
        const coords = request.coordinatesLonLat;
        if (!coords || coords.length < 4) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            'A closed polygon boundary requires at least 4 coordinate vertices [lon, lat].',
            400,
            false,
            correlationId
          );
        }

        let minLon = Number.POSITIVE_INFINITY;
        let maxLon = Number.NEGATIVE_INFINITY;
        let minLat = Number.POSITIVE_INFINITY;
        let maxLat = Number.NEGATIVE_INFINITY;

        for (const [lon, lat] of coords) {
          if (!isWithinIndiaBounds(lat, lon)) {
            throw this.createError(
              'ERR_GEO_OUTSIDE_INDIA_BOUNDS',
              `Parcel vertex (${lat}, ${lon}) is outside India geographic bounds.`,
              400,
              false,
              correlationId
            );
          }
          minLon = Math.min(minLon, lon);
          maxLon = Math.max(maxLon, lon);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        }

        const first = coords[0];
        const last = coords[coords.length - 1];
        const ringClosed =
          Math.abs(first[0] - last[0]) < 1e-7 &&
          Math.abs(first[1] - last[1]) < 1e-7;

        if (!ringClosed) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            'Polygon exterior ring must be closed (first vertex must equal last vertex).',
            400,
            false,
            correlationId
          );
        }

        // Shoelace planar approximation scaled to WGS84 latitude meters -> hectares
        let twiceAreaDeg = 0;
        for (let i = 0; i < coords.length - 1; i += 1) {
          const [x1, y1] = coords[i];
          const [x2, y2] = coords[i + 1];
          twiceAreaDeg += x1 * y2 - x2 * y1;
        }
        const meanLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
        const metersPerDegLat = 111132.92;
        const metersPerDegLon = 111412.84 * Math.cos(meanLatRad);
        const areaSqMeters =
          (Math.abs(twiceAreaDeg) / 2) * metersPerDegLat * metersPerDegLon;
        const approximateAreaHectares = Number(
          (areaSqMeters / 10000).toFixed(4)
        );

        return {
          ...this.buildMockMeta(correlationId),
          withinIndiaBounds: true,
          vertexCount: coords.length,
          ringClosed,
          approximateAreaHectares,
          boundingBox: {
            minLon: Number(minLon.toFixed(6)),
            minLat: Number(minLat.toFixed(6)),
            maxLon: Number(maxLon.toFixed(6)),
            maxLat: Number(maxLat.toFixed(6)),
          },
        };
      }
    );
  }
}

/**
 * WU-P0-30 Category 6: Hyperlocal Weather Deterministic Mock Adapter (`WEATHER_FORECAST` / `INT-10`)
 * - Deterministic weather responses based on configured test location
 * - Clearly marked simulated data (`SIMULATED_DETERMINISTIC_WEATHER_DATA_NOT_LIVE_METEOROLOGICAL_FEED`)
 * - Rounds logged coordinates to 2 decimal places (~1.1km) in system telemetry logs
 */
@Injectable()
export class MockWeatherAdapter
  extends BaseDeterministicMockAdapter
  implements IWeatherPort
{
  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'WEATHER_FORECAST',
      'INT-10',
      'MockWeatherAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async getForecast(
    request: WeatherForecastRequest,
    options?: IntegrationCallOptions
  ): Promise<WeatherForecastResponse> {
    const roundedLat2 = Number(request.latitude?.toFixed(2) ?? 0);
    const roundedLng2 = Number(request.longitude?.toFixed(2) ?? 0);

    return this.executeGovernedCall(
      'getForecast',
      request.tenantId,
      options,
      {
        roundedLat2,
        roundedLng2,
        days: request.days,
      },
      (correlationId) => {
        if (!isWithinIndiaBounds(request.latitude, request.longitude)) {
          throw this.createError(
            'ERR_GEO_OUTSIDE_INDIA_BOUNDS',
            `Weather forecast coordinates (${request.latitude}, ${request.longitude}) must be valid coordinates within India.`,
            400,
            false,
            correlationId
          );
        }

        if (
          !Number.isInteger(request.days) ||
          request.days < 1 ||
          request.days > 14
        ) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            'Weather forecast horizon "days" must be an integer between 1 and 14.',
            400,
            false,
            correlationId
          );
        }

        const geohash5 = computeDeterministicGeohash(
          request.latitude,
          request.longitude,
          5
        );
        const locationSeed =
          Math.round(request.latitude * 10) + Math.round(request.longitude * 10);

        const baseTemp = 26 + (locationSeed % 7);
        const baseHumidity = 52 + (locationSeed % 25);
        const dailyForecasts: DailyWeatherForecastItem[] = [];

        const baseDateMs = Date.UTC(2026, 10, 30); // Fixed deterministic anchor date 2026-11-30
        for (let dayOffset = 0; dayOffset < request.days; dayOffset += 1) {
          const dateIso = new Date(
            baseDateMs + dayOffset * 86400000
          )
            .toISOString()
            .slice(0, 10);

          const tempMinCelsius = Number(
            (baseTemp - 6 + ((dayOffset + locationSeed) % 3)).toFixed(1)
          );
          const tempMaxCelsius = Number(
            (baseTemp + 4 + ((dayOffset * 2) % 4)).toFixed(1)
          );
          const expectedRainfallMm =
            (dayOffset + locationSeed) % 4 === 0
              ? Number((((dayOffset + 1) * 6.5) % 32).toFixed(1))
              : 0;
          const relativeHumidityPct = Math.min(
            95,
            baseHumidity + (expectedRainfallMm > 0 ? 18 : 0)
          );

          let advisoryCondition: DailyWeatherForecastItem['advisoryCondition'] =
            'CLEAR_FAVORABLE';
          if (expectedRainfallMm >= 15) {
            advisoryCondition = 'HEAVY_RAIN_SPRAY_HOLD_ADVISORY';
          } else if (expectedRainfallMm > 0) {
            advisoryCondition = 'MODERATE_RAIN_EXPECTED';
          } else if (tempMaxCelsius >= 35) {
            advisoryCondition = 'HEAT_STRESS_IRRIGATION_ADVISORY';
          }

          dailyForecasts.push({
            dateIso,
            tempMinCelsius,
            tempMaxCelsius,
            relativeHumidityPct,
            expectedRainfallMm,
            windSpeedKmph: 10 + ((dayOffset * 3 + locationSeed) % 14),
            advisoryCondition,
          });
        }

        return {
          ...this.buildMockMeta(correlationId),
          simulatedDataDisclaimer:
            'SIMULATED_DETERMINISTIC_WEATHER_DATA_NOT_LIVE_METEOROLOGICAL_FEED',
          locationGeohash5: geohash5,
          currentTemperatureCelsius: baseTemp,
          currentHumidityPct: baseHumidity,
          currentRainfallMmLast24h: dailyForecasts[0]?.expectedRainfallMm ?? 0,
          dailyForecasts,
        };
      }
    );
  }
}
