import { Injectable } from '@nestjs/common';
import type { TenantTransactionClient } from '../../foundation/database/database-foundation.service';
import type { MultilingualMessage } from '../common/farmer-ux-feedback';
import { generateUuidV7 } from '../common/uuidv7.util';
import type {
  HistoricalWeatherComparisonDto,
  NormalizedWeatherBundle,
  WeatherDataQualityStatus,
  WeatherProviderHealthState,
} from '../dto/weather-climate.dto';
import { WeatherDataQualityService } from './weather-providers';

// ============================================================================
// GC-20: PostgreSQL-Backed Weather Cache & Provider Health Service (Zero Redis)
// ============================================================================

type WeatherSnapshotRow = {
  readonly id: string;
  readonly tenant_id: string;
  readonly farm_id: string | null;
  readonly plot_id: string | null;
  readonly location_key: string;
  readonly snapshot_type: 'FORECAST_BUNDLE' | 'HISTORICAL_DAILY';
  readonly provider_id: string;
  readonly provider_attribution: string;
  readonly latitude: string | number;
  readonly longitude: string | number;
  readonly timezone: string;
  readonly data_source_type: 'OBSERVATION' | 'MODEL_FORECAST' | 'SATELLITE_HISTORICAL';
  readonly data_quality_status: WeatherDataQualityStatus;
  readonly forecast_issued_at: Date | string | null;
  readonly observed_at: Date | string | null;
  readonly retrieved_at: Date | string;
  readonly expires_at: Date | string;
  readonly http_last_modified: string | null;
  readonly normalized_payload_json: unknown;
  readonly retention_expires_at: Date | string;
};

export interface CachedWeatherSnapshotResult<TPayload> {
  readonly id: string;
  readonly providerId: string;
  readonly providerAttribution: string;
  readonly retrievedAtIso: string;
  readonly forecastIssuedAtIso: string | null;
  readonly expiresAtIso: string;
  readonly httpLastModified: string | null;
  readonly isFresh: boolean;
  readonly isStale: boolean;
  readonly dataQualityStatus: WeatherDataQualityStatus;
  readonly staleWarning: MultilingualMessage | null;
  readonly payload: TPayload;
}

export type PersistedProviderStatusRow = {
  readonly provider_id: string;
  readonly provider_name: string;
  readonly status: WeatherProviderHealthState;
  readonly last_success_at: Date | string | null;
  readonly last_failure_at: Date | string | null;
  readonly last_error_code: string | null;
  readonly last_error_summary: string | null;
  readonly consecutive_failures: number;
  readonly rate_limit_reset_at: Date | string | null;
  readonly updated_at: Date | string;
};

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function parseJsonPayload<T>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return null;
}

@Injectable()
export class WeatherCacheService {
  private readonly defaultForecastTtlMinutes: number;
  private readonly defaultHistoricalTtlMinutes: number;
  private readonly staleMaxAgeMinutes: number;
  private readonly retentionDays: number;

  constructor() {
    this.defaultForecastTtlMinutes = this.parseBoundedInt(
      process.env.WEATHER_FORECAST_CACHE_TTL_MINUTES,
      30,
      5,
      180
    );
    this.defaultHistoricalTtlMinutes = this.parseBoundedInt(
      process.env.WEATHER_HISTORICAL_CACHE_TTL_MINUTES,
      720,
      60,
      4320
    );
    this.staleMaxAgeMinutes = this.parseBoundedInt(
      process.env.WEATHER_STALE_MAX_AGE_MINUTES,
      360,
      30,
      2880
    );
    this.retentionDays = 30;
  }

  private parseBoundedInt(
    raw: string | undefined,
    fallback: number,
    min: number,
    max: number
  ): number {
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(parsed, min), max);
  }

  public async getCachedForecastSnapshotInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly locationKey: string;
      readonly providerId?: string;
      readonly now?: Date;
    }
  ): Promise<CachedWeatherSnapshotResult<NormalizedWeatherBundle> | null> {
    const now = params.now ?? new Date();
    const res = await tx.query<WeatherSnapshotRow>(
      params.providerId
        ? `SELECT *
           FROM public.weather_forecast_snapshots
           WHERE tenant_id = $1::UUID
             AND location_key = $2
             AND snapshot_type = 'FORECAST_BUNDLE'
             AND provider_id = $3
           ORDER BY retrieved_at DESC
           LIMIT 1`
        : `SELECT *
           FROM public.weather_forecast_snapshots
           WHERE tenant_id = $1::UUID
             AND location_key = $2
             AND snapshot_type = 'FORECAST_BUNDLE'
           ORDER BY retrieved_at DESC
           LIMIT 1`,
      params.providerId
        ? [params.tenantId, params.locationKey, params.providerId]
        : [params.tenantId, params.locationKey]
    );

    const row = res.rows[0];
    if (!row) return null;

    const payload = parseJsonPayload<NormalizedWeatherBundle>(
      row.normalized_payload_json
    );
    if (!payload || !payload.current) return null;

    const retrievedAtIso =
      toIsoOrNull(row.retrieved_at) ?? new Date(0).toISOString();
    const forecastIssuedAtIso = toIsoOrNull(row.forecast_issued_at);
    const expiresAtIso =
      toIsoOrNull(row.expires_at) ?? new Date(0).toISOString();

    const freshness = WeatherDataQualityService.evaluateFreshness({
      retrievedAtIso,
      forecastIssuedAtIso,
      expiresAtIso,
      now,
      staleMaxAgeMinutes: this.staleMaxAgeMinutes,
    });

    const isFresh =
      !freshness.isStale && Date.parse(expiresAtIso) > now.getTime();

    return {
      id: row.id,
      providerId: row.provider_id,
      providerAttribution: row.provider_attribution,
      retrievedAtIso,
      forecastIssuedAtIso,
      expiresAtIso,
      httpLastModified: row.http_last_modified,
      isFresh,
      isStale: freshness.isStale,
      dataQualityStatus: freshness.dataQualityStatus,
      staleWarning: freshness.staleWarning,
      payload,
    };
  }

  /**
   * Stores a normalized forecast bundle in PostgreSQL cache.
   * Rejects overwriting a newer existing forecast snapshot with an older provider response.
   */
  public async upsertForecastSnapshotInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly farmId: string | null;
      readonly plotId: string | null;
      readonly locationKey: string;
      readonly bundle: NormalizedWeatherBundle;
      readonly now?: Date;
    }
  ): Promise<{
    readonly saved: boolean;
    readonly rejectedOlderResponse: boolean;
    readonly expiresAtIso: string;
  }> {
    const now = params.now ?? new Date();
    const { bundle } = params;

    // Monotonic freshness guard: never overwrite newer forecast with older provider response
    const existingRes = await tx.query<{
      readonly id: string;
      readonly forecast_issued_at: Date | string | null;
      readonly expires_at: Date | string;
    }>(
      `SELECT id, forecast_issued_at, expires_at
       FROM public.weather_forecast_snapshots
       WHERE tenant_id = $1::UUID
         AND location_key = $2
         AND snapshot_type = 'FORECAST_BUNDLE'
         AND provider_id = $3
       LIMIT 1`,
      [params.tenantId, params.locationKey, bundle.providerId]
    );

    const existing = existingRes.rows[0];
    if (existing) {
      const existingIssuedIso = toIsoOrNull(existing.forecast_issued_at);
      if (
        !WeatherDataQualityService.shouldReplaceSnapshot(
          existingIssuedIso,
          bundle.forecastIssuedAtIso
        )
      ) {
        return {
          saved: false,
          rejectedOlderResponse: true,
          expiresAtIso:
            toIsoOrNull(existing.expires_at) ??
            new Date(
              now.getTime() + this.defaultForecastTtlMinutes * 60_000
            ).toISOString(),
        };
      }
    }

    const defaultExpiresMs =
      now.getTime() + this.defaultForecastTtlMinutes * 60_000;
    let expiresMs = defaultExpiresMs;
    if (bundle.httpExpiresIso) {
      const providerExpMs = Date.parse(bundle.httpExpiresIso);
      if (Number.isFinite(providerExpMs)) {
        const minExpMs = now.getTime() + 10 * 60_000;
        const maxExpMs = now.getTime() + 180 * 60_000;
        expiresMs = Math.min(Math.max(providerExpMs, minExpMs), maxExpMs);
      }
    }
    const expiresAtIso = new Date(expiresMs).toISOString();
    const retentionExpiresAtIso = new Date(
      now.getTime() + this.retentionDays * 86_400_000
    ).toISOString();

    await tx.query(
      `INSERT INTO public.weather_forecast_snapshots (
         id, tenant_id, farm_id, plot_id, location_key, snapshot_type,
         provider_id, provider_attribution, latitude, longitude, timezone,
         data_source_type, data_quality_status,
         forecast_issued_at, observed_at, retrieved_at, expires_at,
         http_last_modified, units_json, normalized_payload_json,
         retention_expires_at, created_at, updated_at
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, 'FORECAST_BUNDLE',
         $6, $7, $8, $9, $10,
         $11, 'VERIFIED',
         $12::TIMESTAMPTZ, $13::TIMESTAMPTZ, $14::TIMESTAMPTZ, $15::TIMESTAMPTZ,
         $16, $17::JSONB, $18::JSONB,
         $19::TIMESTAMPTZ, clock_timestamp(), clock_timestamp()
       )
       ON CONFLICT (tenant_id, location_key, snapshot_type, provider_id)
       DO UPDATE SET
         farm_id = COALESCE(EXCLUDED.farm_id, public.weather_forecast_snapshots.farm_id),
         plot_id = COALESCE(EXCLUDED.plot_id, public.weather_forecast_snapshots.plot_id),
         provider_attribution = EXCLUDED.provider_attribution,
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         timezone = EXCLUDED.timezone,
         data_source_type = EXCLUDED.data_source_type,
         data_quality_status = 'VERIFIED',
         forecast_issued_at = EXCLUDED.forecast_issued_at,
         observed_at = EXCLUDED.observed_at,
         retrieved_at = EXCLUDED.retrieved_at,
         expires_at = EXCLUDED.expires_at,
         http_last_modified = EXCLUDED.http_last_modified,
         units_json = EXCLUDED.units_json,
         normalized_payload_json = EXCLUDED.normalized_payload_json,
         retention_expires_at = EXCLUDED.retention_expires_at,
         updated_at = clock_timestamp()`,
      [
        generateUuidV7(),
        params.tenantId,
        params.farmId,
        params.plotId,
        params.locationKey,
        bundle.providerId,
        bundle.providerAttribution,
        bundle.latitude,
        bundle.longitude,
        bundle.timezone,
        bundle.dataSourceType,
        bundle.forecastIssuedAtIso,
        bundle.current.observationTimestampIso,
        bundle.retrievedAtIso,
        expiresAtIso,
        bundle.httpLastModified,
        JSON.stringify(bundle.units),
        JSON.stringify(bundle),
        retentionExpiresAtIso,
      ]
    );

    return {
      saved: true,
      rejectedOlderResponse: false,
      expiresAtIso,
    };
  }

  public async getCachedHistoricalSnapshotInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly historicalCacheKey: string;
      readonly providerId: string;
      readonly now?: Date;
    }
  ): Promise<CachedWeatherSnapshotResult<HistoricalWeatherComparisonDto> | null> {
    const now = params.now ?? new Date();
    const res = await tx.query<WeatherSnapshotRow>(
      `SELECT *
       FROM public.weather_forecast_snapshots
       WHERE tenant_id = $1::UUID
         AND location_key = $2
         AND snapshot_type = 'HISTORICAL_DAILY'
         AND provider_id = $3
       ORDER BY retrieved_at DESC
       LIMIT 1`,
      [params.tenantId, params.historicalCacheKey, params.providerId]
    );
    const row = res.rows[0];
    if (!row) return null;

    const payload = parseJsonPayload<HistoricalWeatherComparisonDto>(
      row.normalized_payload_json
    );
    if (!payload) return null;

    const retrievedAtIso =
      toIsoOrNull(row.retrieved_at) ?? new Date(0).toISOString();
    const expiresAtIso =
      toIsoOrNull(row.expires_at) ?? new Date(0).toISOString();
    const isFresh = Date.parse(expiresAtIso) > now.getTime();

    return {
      id: row.id,
      providerId: row.provider_id,
      providerAttribution: row.provider_attribution,
      retrievedAtIso,
      forecastIssuedAtIso: null,
      expiresAtIso,
      httpLastModified: row.http_last_modified,
      isFresh,
      isStale: !isFresh,
      dataQualityStatus: isFresh ? 'VERIFIED' : 'STALE',
      staleWarning: null,
      payload,
    };
  }

  public async upsertHistoricalSnapshotInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly farmId: string | null;
      readonly plotId: string | null;
      readonly historicalCacheKey: string;
      readonly providerId: string;
      readonly providerAttribution: string;
      readonly latitude: number;
      readonly longitude: number;
      readonly timezone: string;
      readonly comparison: HistoricalWeatherComparisonDto;
      readonly now?: Date;
    }
  ): Promise<void> {
    const now = params.now ?? new Date();
    const expiresAtIso = new Date(
      now.getTime() + this.defaultHistoricalTtlMinutes * 60_000
    ).toISOString();
    const retentionExpiresAtIso = new Date(
      now.getTime() + this.retentionDays * 86_400_000
    ).toISOString();

    await tx.query(
      `INSERT INTO public.weather_forecast_snapshots (
         id, tenant_id, farm_id, plot_id, location_key, snapshot_type,
         provider_id, provider_attribution, latitude, longitude, timezone,
         data_source_type, data_quality_status,
         forecast_issued_at, observed_at, retrieved_at, expires_at,
         http_last_modified, units_json, normalized_payload_json,
         retention_expires_at, created_at, updated_at
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, 'HISTORICAL_DAILY',
         $6, $7, $8, $9, $10,
         'SATELLITE_HISTORICAL', 'VERIFIED',
         NULL, NULL, $11::TIMESTAMPTZ, $12::TIMESTAMPTZ,
         NULL, '{"rainfall":"mm","temperature":"C"}'::JSONB, $13::JSONB,
         $14::TIMESTAMPTZ, clock_timestamp(), clock_timestamp()
       )
       ON CONFLICT (tenant_id, location_key, snapshot_type, provider_id)
       DO UPDATE SET
         provider_attribution = EXCLUDED.provider_attribution,
         data_quality_status = 'VERIFIED',
         retrieved_at = EXCLUDED.retrieved_at,
         expires_at = EXCLUDED.expires_at,
         normalized_payload_json = EXCLUDED.normalized_payload_json,
         retention_expires_at = EXCLUDED.retention_expires_at,
         updated_at = clock_timestamp()`,
      [
        generateUuidV7(),
        params.tenantId,
        params.farmId,
        params.plotId,
        params.historicalCacheKey,
        params.providerId,
        params.providerAttribution,
        params.latitude,
        params.longitude,
        params.timezone,
        now.toISOString(),
        expiresAtIso,
        JSON.stringify(params.comparison),
        retentionExpiresAtIso,
      ]
    );
  }

  public async purgeExpiredRetentionSnapshotsInTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<number> {
    const res = await tx.query<{ readonly id: string }>(
      `DELETE FROM public.weather_forecast_snapshots
       WHERE tenant_id = $1::UUID
         AND retention_expires_at < clock_timestamp()
       RETURNING id`,
      [tenantId]
    );
    return res.rows.length;
  }

  public async recordProviderSuccessInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly providerId: string;
      readonly providerName: string;
    }
  ): Promise<void> {
    await tx.query(
      `INSERT INTO public.weather_provider_status (
         id, tenant_id, provider_id, provider_name, status,
         last_success_at, last_error_code, last_error_summary,
         consecutive_failures, rate_limit_reset_at, updated_at
       ) VALUES (
         $1::UUID, $2::UUID, $3, $4, 'HEALTHY',
         clock_timestamp(), NULL, NULL,
         0, NULL, clock_timestamp()
       )
       ON CONFLICT (tenant_id, provider_id)
       DO UPDATE SET
         provider_name = EXCLUDED.provider_name,
         status = 'HEALTHY',
         last_success_at = clock_timestamp(),
         last_error_code = NULL,
         last_error_summary = NULL,
         consecutive_failures = 0,
         rate_limit_reset_at = NULL,
         updated_at = clock_timestamp()`,
      [generateUuidV7(), params.tenantId, params.providerId, params.providerName]
    );
  }

  public async recordProviderFailureInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly providerId: string;
      readonly providerName: string;
      readonly errorCode: string;
      readonly errorSummary: string;
      readonly retryAfterSeconds?: number | null;
    }
  ): Promise<void> {
    const status: WeatherProviderHealthState =
      params.errorCode === 'ERR_WEATHER_PROVIDER_RATE_LIMITED'
        ? 'RATE_LIMITED'
        : params.errorCode === 'ERR_WEATHER_PROVIDER_TIMEOUT'
          ? 'DEGRADED'
          : 'UNAVAILABLE';
    const rateLimitResetIso =
      params.retryAfterSeconds && params.retryAfterSeconds > 0
        ? new Date(Date.now() + params.retryAfterSeconds * 1000).toISOString()
        : null;

    await tx.query(
      `INSERT INTO public.weather_provider_status (
         id, tenant_id, provider_id, provider_name, status,
         last_failure_at, last_error_code, last_error_summary,
         consecutive_failures, rate_limit_reset_at, updated_at
       ) VALUES (
         $1::UUID, $2::UUID, $3, $4, $5,
         clock_timestamp(), $6, $7,
         1, $8::TIMESTAMPTZ, clock_timestamp()
       )
       ON CONFLICT (tenant_id, provider_id)
       DO UPDATE SET
         provider_name = EXCLUDED.provider_name,
         status = EXCLUDED.status,
         last_failure_at = clock_timestamp(),
         last_error_code = EXCLUDED.last_error_code,
         last_error_summary = EXCLUDED.last_error_summary,
         consecutive_failures = public.weather_provider_status.consecutive_failures + 1,
         rate_limit_reset_at = EXCLUDED.rate_limit_reset_at,
         updated_at = clock_timestamp()`,
      [
        generateUuidV7(),
        params.tenantId,
        params.providerId,
        params.providerName,
        status,
        params.errorCode.slice(0, 64),
        params.errorSummary.slice(0, 250),
        rateLimitResetIso,
      ]
    );
  }

  public async listProviderStatusesInTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<readonly PersistedProviderStatusRow[]> {
    const res = await tx.query<PersistedProviderStatusRow>(
      `SELECT provider_id, provider_name, status, last_success_at, last_failure_at,
              last_error_code, last_error_summary, consecutive_failures,
              rate_limit_reset_at, updated_at
       FROM public.weather_provider_status
       WHERE tenant_id = $1::UUID
       ORDER BY provider_id ASC`,
      [tenantId]
    );
    return res.rows;
  }
}
