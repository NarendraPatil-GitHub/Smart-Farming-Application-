import type { MultilingualMessage } from '../common/farmer-ux-feedback';
import type {
  HistoricalWeatherComparisonDto,
  HistoricalWeatherDayDto,
  NormalizedCurrentWeatherDto,
  NormalizedDailyForecastItemDto,
  NormalizedHourlyForecastItemDto,
  NormalizedWeatherBundle,
  RainfallIntelligenceDto,
  WeatherAlertEventDto,
  WeatherConditionCode,
  WeatherDataQualityStatus,
  WeatherDateRangeInput,
  WeatherLocationInput,
} from '../dto/weather-climate.dto';

// ============================================================================
// GC-20: Weather Provider Abstraction, Normalization, Quality & SSRF Controls
// ============================================================================

export type WeatherProviderErrorCode =
  | 'ERR_WEATHER_INVALID_COORDINATES'
  | 'ERR_WEATHER_SSRF_BLOCKED'
  | 'ERR_WEATHER_PROVIDER_TIMEOUT'
  | 'ERR_WEATHER_PROVIDER_RATE_LIMITED'
  | 'ERR_WEATHER_PROVIDER_UNAVAILABLE'
  | 'ERR_WEATHER_INVALID_RESPONSE'
  | 'ERR_WEATHER_STALE_DATA'
  | 'ERR_WEATHER_NOT_MODIFIED';

export class WeatherProviderError extends Error {
  public readonly code: WeatherProviderErrorCode;
  public readonly retryAfterSeconds: number | null;
  public readonly httpStatus: number | null;

  constructor(
    code: WeatherProviderErrorCode,
    message: string,
    options?: { retryAfterSeconds?: number | null; httpStatus?: number | null }
  ) {
    super(message);
    this.name = 'WeatherProviderError';
    this.code = code;
    this.retryAfterSeconds = options?.retryAfterSeconds ?? null;
    this.httpStatus = options?.httpStatus ?? null;
  }
}

export interface WeatherFetchOptions {
  readonly ifModifiedSince?: string | null;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
}

export interface WeatherProviderMetadata {
  readonly providerId: string;
  readonly providerName: string;
  readonly role: 'PRIMARY_FORECAST' | 'HISTORICAL_CLIMATE' | 'AUTHORITATIVE_ALERTS';
  readonly commercialUsePermitted: boolean;
  readonly paidSubscriptionRequired: boolean;
  readonly licenceSummary: string;
  readonly licenceUrl: string;
  readonly attributionText: string;
  readonly allowedHosts: readonly string[];
}

export interface WeatherProvider {
  readonly metadata: WeatherProviderMetadata;
  fetchForecastBundle?(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<NormalizedWeatherBundle>;
  getCurrentWeather(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<NormalizedCurrentWeatherDto>;
  getHourlyForecast(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<readonly NormalizedHourlyForecastItemDto[]>;
  getDailyForecast(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<readonly NormalizedDailyForecastItemDto[]>;
  getWeatherAlerts(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<readonly WeatherAlertEventDto[]>;
  getHistoricalWeather?(
    location: WeatherLocationInput,
    dateRange: WeatherDateRangeInput,
    options?: WeatherFetchOptions
  ): Promise<HistoricalWeatherComparisonDto>;
}

// Approved external meteorological hosts (strict SSRF allowlist)
export const APPROVED_WEATHER_PROVIDER_HOSTS: ReadonlySet<string> = new Set([
  'api.met.no',
  'power.larc.nasa.gov',
]);

const PRIVATE_OR_LOOPBACK_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^fc00:/i,
  /^fd[0-9a-f]{2}:/i,
  /^fe80:/i,
  /\.internal$/i,
  /\.local$/i,
  /metadata\.google\.internal$/i,
];

export function validateAllowedProviderEndpoint(
  rawUrl: string,
  allowedHosts: ReadonlySet<string> = APPROVED_WEATHER_PROVIDER_HOSTS
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new WeatherProviderError(
      'ERR_WEATHER_SSRF_BLOCKED',
      'Weather provider endpoint URL is malformed.'
    );
  }
  if (parsed.protocol !== 'https:') {
    throw new WeatherProviderError(
      'ERR_WEATHER_SSRF_BLOCKED',
      `Weather provider endpoint must use HTTPS (received "${parsed.protocol}").`
    );
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    PRIVATE_OR_LOOPBACK_HOST_PATTERNS.some((pattern) => pattern.test(hostname))
  ) {
    throw new WeatherProviderError(
      'ERR_WEATHER_SSRF_BLOCKED',
      `Weather provider host "${hostname}" is blocked (loopback/private/link-local address).`
    );
  }
  if (!allowedHosts.has(hostname)) {
    throw new WeatherProviderError(
      'ERR_WEATHER_SSRF_BLOCKED',
      `Weather provider host "${hostname}" is not in the approved provider host allowlist.`
    );
  }
  if (parsed.username || parsed.password) {
    throw new WeatherProviderError(
      'ERR_WEATHER_SSRF_BLOCKED',
      'Weather provider URL must not embed credentials.'
    );
  }
  return parsed;
}

export function validateAndTruncateCoordinates(
  latitude: number,
  longitude: number
): { readonly lat: number; readonly lon: number; readonly locationKey: string } {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    throw new WeatherProviderError(
      'ERR_WEATHER_INVALID_COORDINATES',
      'Location coordinates must be valid finite numbers.'
    );
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new WeatherProviderError(
      'ERR_WEATHER_INVALID_COORDINATES',
      `Coordinates (${latitude}, ${longitude}) are outside valid latitude/longitude ranges.`
    );
  }
  if (Math.abs(latitude) < 0.0001 && Math.abs(longitude) < 0.0001) {
    throw new WeatherProviderError(
      'ERR_WEATHER_INVALID_COORDINATES',
      'Null-island (0, 0) coordinates are not a valid farm location.'
    );
  }
  // MET Norway recommends max 4 decimal places (~11m resolution) for cache reuse
  const lat = Number(latitude.toFixed(4));
  const lon = Number(longitude.toFixed(4));
  return {
    lat,
    lon,
    locationKey: `lat:${lat.toFixed(4)},lon:${lon.toFixed(4)}`,
  };
}

// ============================================================================
// WEATHER CONDITION LABELS (EN / HI / MR) & UNIT NORMALIZATION
// ============================================================================

const CONDITION_LABELS: Readonly<Record<WeatherConditionCode, MultilingualMessage>> = {
  CLEAR: {
    en: 'Clear sky',
    hi: 'साफ आसमान',
    mr: 'स्वच्छ आकाश',
  },
  PARTLY_CLOUDY: {
    en: 'Partly cloudy',
    hi: 'आंशिक रूप से बादल',
    mr: 'अंशतः ढगाळ',
  },
  CLOUDY: {
    en: 'Cloudy',
    hi: 'बादल छाए हुए',
    mr: 'ढगाळ वातावरण',
  },
  FOG: {
    en: 'Foggy / misty',
    hi: 'कोहरा / धुंध',
    mr: 'धुके',
  },
  LIGHT_RAIN: {
    en: 'Light rain / drizzle',
    hi: 'हल्की बारिश / बूंदाबांदी',
    mr: 'हलका पाऊस / रिमझिम',
  },
  RAIN: {
    en: 'Moderate rain',
    hi: 'मध्यम बारिश',
    mr: 'मध्यम पाऊस',
  },
  HEAVY_RAIN: {
    en: 'Heavy rain',
    hi: 'भारी बारिश',
    mr: 'मुसळधार पाऊस',
  },
  THUNDERSTORM: {
    en: 'Thunderstorm',
    hi: 'गरज के साथ बारिश / आंधी',
    mr: 'वादळी पाऊस व विजा',
  },
  SNOW_SLEET: {
    en: 'Snow / sleet',
    hi: 'बर्फबारी / ओलावृष्टि',
    mr: 'हिमवर्षाव / गारपीट',
  },
  UNKNOWN: {
    en: 'Weather update available',
    hi: 'मौसम जानकारी उपलब्ध',
    mr: 'हवामान माहिती उपलब्ध',
  },
};

export class WeatherDataNormalizer {
  public static msToKmh(windSpeedMs: number | null | undefined): number | null {
    if (typeof windSpeedMs !== 'number' || !Number.isFinite(windSpeedMs) || windSpeedMs < 0) {
      return null;
    }
    return Number((windSpeedMs * 3.6).toFixed(1));
  }

  public static degreesToCompass(deg: number | null | undefined): string | null {
    if (typeof deg !== 'number' || !Number.isFinite(deg)) {
      return null;
    }
    const normalized = ((deg % 360) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const idx = Math.round(normalized / 45) % 8;
    return dirs[idx];
  }

  public static mapMetNorwaySymbolToCondition(
    symbolCode: string | null | undefined
  ): WeatherConditionCode {
    if (!symbolCode) return 'UNKNOWN';
    const clean = symbolCode.toLowerCase();
    if (clean.includes('thunder')) return 'THUNDERSTORM';
    if (clean.includes('heavyrain')) return 'HEAVY_RAIN';
    if (clean.includes('lightrain') || clean.includes('drizzle')) return 'LIGHT_RAIN';
    if (clean.includes('rain')) return 'RAIN';
    if (clean.includes('snow') || clean.includes('sleet')) return 'SNOW_SLEET';
    if (clean.includes('fog')) return 'FOG';
    if (clean.includes('clearsky') || clean === 'fair_day' || clean === 'fair_night') {
      return 'CLEAR';
    }
    if (clean.includes('partlycloudy') || clean.includes('fair')) return 'PARTLY_CLOUDY';
    if (clean.includes('cloudy')) return 'CLOUDY';
    return 'UNKNOWN';
  }

  public static getConditionLabel(code: WeatherConditionCode): MultilingualMessage {
    return CONDITION_LABELS[code] ?? CONDITION_LABELS.UNKNOWN;
  }

  public static formatDateInTimezone(date: Date, timezone: string): string {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone || 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(date); // YYYY-MM-DD
    } catch {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(date);
    }
  }

  /**
   * Deterministic NOAA Solar Position calculation for Sunrise & Sunset (UTC ISO).
   * Accurate to ~1 minute across India with zero external API calls.
   */
  public static computeSunTimesUtc(
    latitude: number,
    longitude: number,
    dateYmd: string
  ): { readonly sunriseIso: string | null; readonly sunsetIso: string | null } {
    const match = dateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return { sunriseIso: null, sunsetIso: null };
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dayOfYear = Math.floor(
      (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 0)) / 86_400_000
    );

    const rad = Math.PI / 180;
    const gamma = (2 * Math.PI * (dayOfYear - 1)) / 365;
    const eqTime =
      229.18 *
      (0.000075 +
        0.001868 * Math.cos(gamma) -
        0.032077 * Math.sin(gamma) -
        0.014615 * Math.cos(2 * gamma) -
        0.040849 * Math.sin(2 * gamma));
    const decl =
      0.006918 -
      0.399912 * Math.cos(gamma) +
      0.070257 * Math.sin(gamma) -
      0.006758 * Math.cos(2 * gamma) +
      0.000907 * Math.sin(2 * gamma) -
      0.002697 * Math.cos(3 * gamma) +
      0.00148 * Math.sin(3 * gamma);

    const zenith = 90.833 * rad;
    const latRad = latitude * rad;
    const cosHa =
      Math.cos(zenith) / (Math.cos(latRad) * Math.cos(decl)) -
      Math.tan(latRad) * Math.tan(decl);

    if (cosHa > 1 || cosHa < -1 || !Number.isFinite(cosHa)) {
      return { sunriseIso: null, sunsetIso: null };
    }
    const haDeg = Math.acos(cosHa) / rad;
    const sunriseUtcMinutes = 720 - 4 * (longitude + haDeg) - eqTime;
    const sunsetUtcMinutes = 720 - 4 * (longitude - haDeg) - eqTime;

    const baseMidnightUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0);
    return {
      sunriseIso: new Date(
        baseMidnightUtcMs + Math.round(sunriseUtcMinutes * 60_000)
      ).toISOString(),
      sunsetIso: new Date(
        baseMidnightUtcMs + Math.round(sunsetUtcMinutes * 60_000)
      ).toISOString(),
    };
  }

  public static buildRainfallIntelligence(
    hourly: readonly NormalizedHourlyForecastItemDto[],
    daily: readonly NormalizedDailyForecastItemDto[],
    historicalComparison?: HistoricalWeatherComparisonDto | null
  ): RainfallIntelligenceDto {
    const todayDaily = daily[0] ?? null;
    const todayExpectedMm = Number((todayDaily?.expectedRainfallMm ?? 0).toFixed(1));

    const next24hMm = Number(
      hourly
        .slice(0, 24)
        .reduce((acc, h) => acc + (h.expectedPrecipitationMm ?? 0), 0)
        .toFixed(1)
    );

    const sevenDays = daily.slice(0, 7);
    const weeklyCumulativeMm = Number(
      sevenDays.reduce((acc, d) => acc + d.expectedRainfallMm, 0).toFixed(1)
    );

    const probabilities = sevenDays
      .map((d) => d.rainProbabilityPct)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const maxDailyRainProbabilityPct =
      probabilities.length > 0 ? Math.max(...probabilities) : null;

    const dailyBreakdown = sevenDays.map((d) => ({
      dateLocal: d.dateLocal,
      expectedRainfallMm: d.expectedRainfallMm,
      rainProbabilityPct: d.rainProbabilityPct,
      isHeavyRain: d.expectedRainfallMm >= 35,
    }));

    const heavyRainfallDays = dailyBreakdown
      .filter((d) => d.isHeavyRain)
      .map((d) => d.dateLocal);

    let maxDryRun = 0;
    let currentDryRun = 0;
    for (const d of sevenDays) {
      if (d.expectedRainfallMm < 1.0) {
        currentDryRun += 1;
        if (currentDryRun > maxDryRun) maxDryRun = currentDryRun;
      } else {
        currentDryRun = 0;
      }
    }

    return {
      todayExpectedMm,
      next24HoursExpectedMm: next24hMm > 0 ? next24hMm : todayExpectedMm,
      weeklyCumulativeMm,
      maxDailyRainProbabilityPct,
      rainProbabilityNote: {
        en: 'Rain amount (mm) indicates expected rainfall quantity; rain probability (%) indicates likelihood and is shown only when supplied by the provider.',
        hi: 'वर्षा मात्रा (मिमी) अनुमानित बारिश दर्शाती है; वर्षा संभावना (%) केवल प्रदाता द्वारा उपलब्ध होने पर दिखाई जाती है।',
        mr: 'पावसाचे प्रमाण (मिमी) अपेक्षित पाऊस दर्शवते; पावसाची शक्यता (%) केवळ पुरवठादाराकडून उपलब्ध असल्यास दाखवली जाते.',
      },
      heavyRainfallDays,
      dryPeriodDetected: maxDryRun >= 5,
      dryPeriodConsecutiveDays: maxDryRun,
      dailyBreakdown,
      historicalComparison: historicalComparison ?? {
        available: false,
        providerId: null,
        sourceAttribution: null,
        licenceSummary: null,
        periodStart: null,
        periodEnd: null,
        periodTotalRainfallMm: null,
        dailyAverageRainfallMm: null,
        dailyRecords: [],
        unavailableReason: 'Historical rainfall data was not requested or is currently unavailable.',
      },
    };
  }
}

// ============================================================================
// WEATHER DATA QUALITY & FRESHNESS SERVICE
// ============================================================================

export class WeatherDataQualityService {
  public static readonly DEFAULT_STALE_MAX_AGE_MINUTES = 360;

  public static evaluateFreshness(params: {
    readonly retrievedAtIso: string | null;
    readonly forecastIssuedAtIso: string | null;
    readonly expiresAtIso: string | null;
    readonly now?: Date;
    readonly staleMaxAgeMinutes?: number;
  }): {
    readonly isStale: boolean;
    readonly dataQualityStatus: WeatherDataQualityStatus;
    readonly staleWarning: MultilingualMessage | null;
  } {
    const nowMs = (params.now ?? new Date()).getTime();
    const maxAgeMs =
      (params.staleMaxAgeMinutes ??
        WeatherDataQualityService.DEFAULT_STALE_MAX_AGE_MINUTES) *
      60_000;

    const retrievedMs = params.retrievedAtIso
      ? Date.parse(params.retrievedAtIso)
      : Number.NaN;
    const issuedMs = params.forecastIssuedAtIso
      ? Date.parse(params.forecastIssuedAtIso)
      : Number.NaN;
    const expiresMs = params.expiresAtIso
      ? Date.parse(params.expiresAtIso)
      : Number.NaN;

    const retrievalExpired =
      Number.isFinite(expiresMs) && nowMs > expiresMs;
    const retrievalTooOld =
      Number.isFinite(retrievedMs) && nowMs - retrievedMs > maxAgeMs;
    const forecastIssueTooOld =
      Number.isFinite(issuedMs) && nowMs - issuedMs > maxAgeMs * 2;

    if (retrievalTooOld || forecastIssueTooOld) {
      return {
        isStale: true,
        dataQualityStatus: 'STALE',
        staleWarning: {
          en: 'Showing cached weather data that is no longer recent. Refresh when online for the latest forecast.',
          hi: 'कैश किया गया पुराना मौसम डेटा दिखाया जा रहा है। ताज़ा पूर्वानुमान के लिए ऑनलाइन होने पर रीफ़्रेश करें।',
          mr: 'जतन केलेला जुना हवामान डेटा दाखवला जात आहे. ताज्या अंदाजासाठी ऑनलाइन असताना रिफ्रेश करा.',
        },
      };
    }

    if (retrievalExpired) {
      return {
        isStale: true,
        dataQualityStatus: 'DEGRADED',
        staleWarning: {
          en: 'Showing last saved forecast while live refresh is pending or unavailable.',
          hi: 'लाइव अपडेट उपलब्ध न होने तक अंतिम सहेजा गया पूर्वानुमान दिखाया जा रहा है।',
          mr: 'थेट अपडेट उपलब्ध होईपर्यंत शेवटचा जतन केलेला अंदाज दाखवला जात आहे.',
        },
      };
    }

    return {
      isStale: false,
      dataQualityStatus: 'VERIFIED',
      staleWarning: null,
    };
  }

  /**
   * Prevents overwriting a newer forecast snapshot with an older provider response.
   */
  public static shouldReplaceSnapshot(
    existingIssuedAtIso: string | null | undefined,
    incomingIssuedAtIso: string | null | undefined
  ): boolean {
    if (!existingIssuedAtIso || !incomingIssuedAtIso) {
      return true;
    }
    const existingMs = Date.parse(existingIssuedAtIso);
    const incomingMs = Date.parse(incomingIssuedAtIso);
    if (!Number.isFinite(existingMs) || !Number.isFinite(incomingMs)) {
      return true;
    }
    return incomingMs >= existingMs;
  }

  public static assertValidNormalizedBundle(bundle: NormalizedWeatherBundle): void {
    if (!bundle || !bundle.current) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        'Weather provider response is missing current weather data.'
      );
    }
    const temp = bundle.current.temperatureC;
    if (typeof temp !== 'number' || !Number.isFinite(temp) || temp < -90 || temp > 70) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        `Weather provider returned an out-of-range temperature (${String(temp)}°C).`
      );
    }
    const obsMs = Date.parse(bundle.current.observationTimestampIso);
    if (!Number.isFinite(obsMs)) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        'Weather provider returned an invalid observation/forecast timestamp.'
      );
    }
  }
}

// ============================================================================
// HTTP FETCH WITH TIMEOUT, CONTROLLED IDEMPOTENT RETRY & RATE-LIMIT HANDLING
// ============================================================================

async function fetchJsonWithRetry(
  url: string,
  headers: Record<string, string>,
  options?: WeatherFetchOptions
): Promise<{
  readonly status: number;
  readonly body: unknown;
  readonly headers: Headers;
}> {
  const timeoutMs = Math.min(Math.max(options?.timeoutMs ?? 8000, 1000), 20_000);
  const maxRetries = Math.min(Math.max(options?.maxRetries ?? 1, 0), 3);

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status === 304) {
        throw new WeatherProviderError(
          'ERR_WEATHER_NOT_MODIFIED',
          'Weather provider returned HTTP 304 Not Modified.',
          { httpStatus: 304 }
        );
      }

      if (response.status === 429) {
        const retryHeader = response.headers.get('retry-after');
        const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) : 60;
        throw new WeatherProviderError(
          'ERR_WEATHER_PROVIDER_RATE_LIMITED',
          'Weather provider rate limit reached. Serving cached weather where available.',
          {
            httpStatus: 429,
            retryAfterSeconds: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 60,
          }
        );
      }

      if (response.status >= 500 && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        continue;
      }

      if (!response.ok) {
        throw new WeatherProviderError(
          'ERR_WEATHER_PROVIDER_UNAVAILABLE',
          `Weather provider returned HTTP ${response.status}.`,
          { httpStatus: response.status }
        );
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new WeatherProviderError(
          'ERR_WEATHER_INVALID_RESPONSE',
          'Weather provider returned invalid JSON.'
        );
      }

      return { status: response.status, body, headers: response.headers };
    } catch (err) {
      if (err instanceof WeatherProviderError) {
        if (
          err.code === 'ERR_WEATHER_PROVIDER_RATE_LIMITED' ||
          err.code === 'ERR_WEATHER_INVALID_RESPONSE' ||
          err.code === 'ERR_WEATHER_SSRF_BLOCKED' ||
          err.code === 'ERR_WEATHER_NOT_MODIFIED'
        ) {
          throw err;
        }
        lastError = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
        throw err;
      }

      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message : String(err);
      const isTimeout =
        name === 'TimeoutError' ||
        name === 'AbortError' ||
        /timeout|aborted/i.test(msg);

      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
      throw new WeatherProviderError(
        isTimeout ? 'ERR_WEATHER_PROVIDER_TIMEOUT' : 'ERR_WEATHER_PROVIDER_UNAVAILABLE',
        isTimeout
          ? `Weather provider request timed out after ${timeoutMs}ms.`
          : `Weather provider request failed: ${msg}`
      );
    }
  }

  throw new WeatherProviderError(
    'ERR_WEATHER_PROVIDER_UNAVAILABLE',
    `Weather provider unavailable: ${lastError instanceof Error ? lastError.message : 'unknown error'}`
  );
}

// ============================================================================
// PRIMARY PROVIDER: MET NORWAY LOCATIONFORECAST 2.0 (CC BY 4.0 + NLOD 2.0)
// Commercial Use Permitted & Free · Zero API Key · Global/India Coverage
// ============================================================================

interface MetNoTimeseriesEntry {
  readonly time?: string;
  readonly data?: {
    readonly instant?: {
      readonly details?: Record<string, number>;
    };
    readonly next_1_hours?: {
      readonly summary?: { readonly symbol_code?: string };
      readonly details?: Record<string, number>;
    };
    readonly next_6_hours?: {
      readonly summary?: { readonly symbol_code?: string };
      readonly details?: Record<string, number>;
    };
    readonly next_12_hours?: {
      readonly summary?: { readonly symbol_code?: string };
      readonly details?: Record<string, number>;
    };
  };
}

interface MetNoLocationForecastResponse {
  readonly properties?: {
    readonly meta?: {
      readonly updated_at?: string;
      readonly units?: Record<string, string>;
    };
    readonly timeseries?: readonly MetNoTimeseriesEntry[];
  };
}

export class MetNorwayWeatherProvider implements WeatherProvider {
  public readonly metadata: WeatherProviderMetadata = {
    providerId: 'MET_NORWAY',
    providerName: 'MET Norway (Norwegian Meteorological Institute)',
    role: 'PRIMARY_FORECAST',
    commercialUsePermitted: true,
    paidSubscriptionRequired: false,
    licenceSummary: 'CC BY 4.0 & NLOD 2.0 (Commercial Use Permitted)',
    licenceUrl: 'https://api.met.no/doc/License',
    attributionText:
      'Weather forecast data from MET Norway (Norwegian Meteorological Institute), licensed under CC BY 4.0.',
    allowedHosts: ['api.met.no'],
  };

  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly defaultTimeoutMs: number;

  constructor(config?: {
    readonly baseUrl?: string;
    readonly userAgent?: string;
    readonly timeoutMs?: number;
  }) {
    const rawBase =
      config?.baseUrl?.trim() ||
      process.env.WEATHER_METNO_BASE_URL?.trim() ||
      'https://api.met.no/weatherapi/locationforecast/2.0';
    validateAllowedProviderEndpoint(rawBase, new Set(this.metadata.allowedHosts));
    this.baseUrl = rawBase.replace(/\/+$/, '');
    this.userAgent =
      config?.userAgent?.trim() ||
      process.env.WEATHER_METNO_USER_AGENT?.trim() ||
      'KrishiSetu/1.0 (+https://krishisetu.in; contact@krishisetu.in)';
    this.defaultTimeoutMs =
      config?.timeoutMs ??
      (Number.parseInt(process.env.WEATHER_HTTP_TIMEOUT_MS ?? '8000', 10) || 8000);
  }

  public async fetchForecastBundle(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<NormalizedWeatherBundle> {
    const { lat, lon } = validateAndTruncateCoordinates(
      location.latitude,
      location.longitude
    );
    const timezone = location.timezone?.trim() || 'Asia/Kolkata';

    const endpoint = `${this.baseUrl}/complete?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
    validateAllowedProviderEndpoint(endpoint, new Set(this.metadata.allowedHosts));

    const headers: Record<string, string> = {
      'User-Agent': this.userAgent,
      Accept: 'application/json',
    };
    if (options?.ifModifiedSince) {
      headers['If-Modified-Since'] = options.ifModifiedSince;
    }

    const res = await fetchJsonWithRetry(endpoint, headers, {
      timeoutMs: options?.timeoutMs ?? this.defaultTimeoutMs,
      maxRetries: options?.maxRetries ?? 1,
    });

    const bundle = this.normalizeMetNoResponse(
      res.body as MetNoLocationForecastResponse,
      lat,
      lon,
      timezone,
      res.headers.get('expires'),
      res.headers.get('last-modified')
    );
    WeatherDataQualityService.assertValidNormalizedBundle(bundle);
    return bundle;
  }

  public async getCurrentWeather(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<NormalizedCurrentWeatherDto> {
    const bundle = await this.fetchForecastBundle(location, options);
    return bundle.current;
  }

  public async getHourlyForecast(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<readonly NormalizedHourlyForecastItemDto[]> {
    const bundle = await this.fetchForecastBundle(location, options);
    return bundle.hourly;
  }

  public async getDailyForecast(
    location: WeatherLocationInput,
    options?: WeatherFetchOptions
  ): Promise<readonly NormalizedDailyForecastItemDto[]> {
    const bundle = await this.fetchForecastBundle(location, options);
    return bundle.daily;
  }

  public async getWeatherAlerts(
    _location: WeatherLocationInput
  ): Promise<readonly WeatherAlertEventDto[]> {
    // MET Norway Locationforecast does not issue authoritative Indian government CAP alerts.
    // Forecast-threshold advisories are explicitly computed and labeled by WeatherAgriculturalAdvisoryService.
    return [];
  }

  public normalizeMetNoResponse(
    raw: MetNoLocationForecastResponse,
    latitude: number,
    longitude: number,
    timezone: string,
    expiresHeader: string | null,
    lastModifiedHeader: string | null
  ): NormalizedWeatherBundle {
    const timeseries = raw?.properties?.timeseries;
    if (!Array.isArray(timeseries) || timeseries.length === 0) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        'MET Norway response does not contain valid forecast timeseries entries.'
      );
    }

    const retrievedAtIso = new Date().toISOString();
    const updatedAtRaw = raw?.properties?.meta?.updated_at ?? null;
    const forecastIssuedAtIso =
      updatedAtRaw && Number.isFinite(Date.parse(updatedAtRaw))
        ? new Date(updatedAtRaw).toISOString()
        : null;

    const httpExpiresIso =
      expiresHeader && Number.isFinite(Date.parse(expiresHeader))
        ? new Date(expiresHeader).toISOString()
        : null;

    const first = timeseries[0];
    const firstInstant = first?.data?.instant?.details;
    if (
      !first?.time ||
      !Number.isFinite(Date.parse(first.time)) ||
      !firstInstant ||
      typeof firstInstant.air_temperature !== 'number' ||
      !Number.isFinite(firstInstant.air_temperature)
    ) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        'MET Norway first timeseries point is missing required air_temperature or timestamp.'
      );
    }

    const firstSymbol =
      first.data?.next_1_hours?.summary?.symbol_code ??
      first.data?.next_6_hours?.summary?.symbol_code ??
      first.data?.next_12_hours?.summary?.symbol_code ??
      null;
    const firstCondition = WeatherDataNormalizer.mapMetNorwaySymbolToCondition(firstSymbol);

    const windMs =
      typeof firstInstant.wind_speed === 'number' && Number.isFinite(firstInstant.wind_speed)
        ? Number(firstInstant.wind_speed.toFixed(1))
        : null;
    const windDeg =
      typeof firstInstant.wind_from_direction === 'number' &&
      Number.isFinite(firstInstant.wind_from_direction)
        ? Math.round(firstInstant.wind_from_direction)
        : null;

    // Build hourly forecast (next 48 hourly entries)
    const hourly: NormalizedHourlyForecastItemDto[] = [];
    for (const entry of timeseries) {
      if (hourly.length >= 48) break;
      const t = entry?.time;
      const inst = entry?.data?.instant?.details;
      if (!t || !Number.isFinite(Date.parse(t)) || typeof inst?.air_temperature !== 'number') {
        continue;
      }
      const next1h = entry.data?.next_1_hours;
      const next6h = entry.data?.next_6_hours;
      const sym =
        next1h?.summary?.symbol_code ??
        next6h?.summary?.symbol_code ??
        entry.data?.next_12_hours?.summary?.symbol_code ??
        null;
      const cond = WeatherDataNormalizer.mapMetNorwaySymbolToCondition(sym);
      const prob =
        typeof next1h?.details?.probability_of_precipitation === 'number'
          ? Math.round(next1h.details.probability_of_precipitation)
          : typeof next6h?.details?.probability_of_precipitation === 'number'
            ? Math.round(next6h.details.probability_of_precipitation)
            : null;
      const precip =
        typeof next1h?.details?.precipitation_amount === 'number'
          ? Number(next1h.details.precipitation_amount.toFixed(1))
          : typeof next6h?.details?.precipitation_amount === 'number'
            ? Number((next6h.details.precipitation_amount / 6).toFixed(1))
            : null;
      const wDeg =
        typeof inst.wind_from_direction === 'number' && Number.isFinite(inst.wind_from_direction)
          ? Math.round(inst.wind_from_direction)
          : null;

      hourly.push({
        timestampIso: new Date(t).toISOString(),
        temperatureC: Number(inst.air_temperature.toFixed(1)),
        rainProbabilityPct: prob,
        expectedPrecipitationMm: precip,
        windSpeedKmh: WeatherDataNormalizer.msToKmh(inst.wind_speed),
        windDirectionDeg: wDeg,
        windDirectionCompass: WeatherDataNormalizer.degreesToCompass(wDeg),
        relativeHumidityPct:
          typeof inst.relative_humidity === 'number' && Number.isFinite(inst.relative_humidity)
            ? Math.round(inst.relative_humidity)
            : null,
        cloudCoveragePct:
          typeof inst.cloud_area_fraction === 'number' && Number.isFinite(inst.cloud_area_fraction)
            ? Math.round(inst.cloud_area_fraction)
            : null,
        conditionCode: cond,
        conditionLabel: WeatherDataNormalizer.getConditionLabel(cond),
        providerSymbolCode: sym,
      });
    }

    // Aggregate 7-day daily forecast in farm timezone
    interface DayBucket {
      temps: number[];
      humidities: number[];
      windsKmh: number[];
      rainProbabilities: number[];
      rainMm: number;
      symbols: string[];
      lastRainSlotMs: number;
    }
    const dayMap = new Map<string, DayBucket>();

    for (let i = 0; i < timeseries.length; i++) {
      const entry = timeseries[i];
      if (!entry?.time || !Number.isFinite(Date.parse(entry.time))) continue;
      const dt = new Date(entry.time);
      const localYmd = WeatherDataNormalizer.formatDateInTimezone(dt, timezone);
      let bucket = dayMap.get(localYmd);
      if (!bucket) {
        bucket = {
          temps: [],
          humidities: [],
          windsKmh: [],
          rainProbabilities: [],
          rainMm: 0,
          symbols: [],
          lastRainSlotMs: -1,
        };
        dayMap.set(localYmd, bucket);
      }

      const inst = entry.data?.instant?.details;
      if (typeof inst?.air_temperature === 'number' && Number.isFinite(inst.air_temperature)) {
        bucket.temps.push(inst.air_temperature);
      }
      if (
        typeof entry.data?.next_6_hours?.details?.air_temperature_min === 'number' &&
        Number.isFinite(entry.data.next_6_hours.details.air_temperature_min)
      ) {
        bucket.temps.push(entry.data.next_6_hours.details.air_temperature_min);
      }
      if (
        typeof entry.data?.next_6_hours?.details?.air_temperature_max === 'number' &&
        Number.isFinite(entry.data.next_6_hours.details.air_temperature_max)
      ) {
        bucket.temps.push(entry.data.next_6_hours.details.air_temperature_max);
      }
      if (
        typeof inst?.relative_humidity === 'number' &&
        Number.isFinite(inst.relative_humidity)
      ) {
        bucket.humidities.push(inst.relative_humidity);
      }
      const wKmh = WeatherDataNormalizer.msToKmh(inst?.wind_speed);
      if (wKmh !== null) bucket.windsKmh.push(wKmh);

      const entryMs = dt.getTime();
      const next1h = entry.data?.next_1_hours;
      const next6h = entry.data?.next_6_hours;
      if (typeof next1h?.details?.precipitation_amount === 'number') {
        bucket.rainMm += Math.max(0, next1h.details.precipitation_amount);
        bucket.lastRainSlotMs = entryMs + 3_600_000;
      } else if (
        typeof next6h?.details?.precipitation_amount === 'number' &&
        entryMs >= bucket.lastRainSlotMs
      ) {
        bucket.rainMm += Math.max(0, next6h.details.precipitation_amount);
        bucket.lastRainSlotMs = entryMs + 6 * 3_600_000;
      }

      const prob =
        next1h?.details?.probability_of_precipitation ??
        next6h?.details?.probability_of_precipitation ??
        entry.data?.next_12_hours?.details?.probability_of_precipitation;
      if (typeof prob === 'number' && Number.isFinite(prob)) {
        bucket.rainProbabilities.push(prob);
      }

      const sym =
        next6h?.summary?.symbol_code ??
        next1h?.summary?.symbol_code ??
        entry.data?.next_12_hours?.summary?.symbol_code;
      if (sym) bucket.symbols.push(sym);
    }

    const daily: NormalizedDailyForecastItemDto[] = [];
    const sortedDates = Array.from(dayMap.keys()).sort();
    for (const ymd of sortedDates.slice(0, 7)) {
      const b = dayMap.get(ymd)!;
      if (b.temps.length === 0) continue;

      // Pick dominant / most severe symbol for the day
      const chosenSymbol = pickRepresentativeSymbol(b.symbols);
      const conditionCode = WeatherDataNormalizer.mapMetNorwaySymbolToCondition(chosenSymbol);
      const sunTimes = WeatherDataNormalizer.computeSunTimesUtc(latitude, longitude, ymd);

      daily.push({
        dateLocal: ymd,
        minTempC: Number(Math.min(...b.temps).toFixed(1)),
        maxTempC: Number(Math.max(...b.temps).toFixed(1)),
        rainProbabilityPct:
          b.rainProbabilities.length > 0
            ? Math.round(Math.max(...b.rainProbabilities))
            : null,
        expectedRainfallMm: Number(b.rainMm.toFixed(1)),
        windSpeedKmh:
          b.windsKmh.length > 0
            ? Number(Math.max(...b.windsKmh).toFixed(1))
            : null,
        relativeHumidityPct:
          b.humidities.length > 0
            ? Math.round(
                b.humidities.reduce((s, v) => s + v, 0) / b.humidities.length
              )
            : null,
        sunriseIso: sunTimes.sunriseIso,
        sunsetIso: sunTimes.sunsetIso,
        conditionCode,
        summary: WeatherDataNormalizer.getConditionLabel(conditionCode),
        providerSymbolCode: chosenSymbol,
      });
    }

    const todayDaily = daily[0] ?? null;

    const current: NormalizedCurrentWeatherDto = {
      temperatureC: Number(firstInstant.air_temperature.toFixed(1)),
      feelsLikeC:
        typeof firstInstant.apparent_air_temperature === 'number' &&
        Number.isFinite(firstInstant.apparent_air_temperature)
          ? Number(firstInstant.apparent_air_temperature.toFixed(1))
          : null,
      minTempC:
        todayDaily?.minTempC ??
        (typeof first.data?.next_6_hours?.details?.air_temperature_min === 'number'
          ? Number(first.data.next_6_hours.details.air_temperature_min.toFixed(1))
          : null),
      maxTempC:
        todayDaily?.maxTempC ??
        (typeof first.data?.next_6_hours?.details?.air_temperature_max === 'number'
          ? Number(first.data.next_6_hours.details.air_temperature_max.toFixed(1))
          : null),
      relativeHumidityPct:
        typeof firstInstant.relative_humidity === 'number' &&
        Number.isFinite(firstInstant.relative_humidity)
          ? Math.round(firstInstant.relative_humidity)
          : null,
      windSpeedKmh: WeatherDataNormalizer.msToKmh(windMs),
      windSpeedMs: windMs,
      windDirectionDeg: windDeg,
      windDirectionCompass: WeatherDataNormalizer.degreesToCompass(windDeg),
      pressureHpa:
        typeof firstInstant.air_pressure_at_sea_level === 'number' &&
        Number.isFinite(firstInstant.air_pressure_at_sea_level)
          ? Number(firstInstant.air_pressure_at_sea_level.toFixed(1))
          : null,
      cloudCoveragePct:
        typeof firstInstant.cloud_area_fraction === 'number' &&
        Number.isFinite(firstInstant.cloud_area_fraction)
          ? Math.round(firstInstant.cloud_area_fraction)
          : null,
      rainfallMm1h:
        typeof first.data?.next_1_hours?.details?.precipitation_amount === 'number'
          ? Number(first.data.next_1_hours.details.precipitation_amount.toFixed(1))
          : null,
      rainfallMm6h:
        typeof first.data?.next_6_hours?.details?.precipitation_amount === 'number'
          ? Number(first.data.next_6_hours.details.precipitation_amount.toFixed(1))
          : null,
      uvIndex:
        typeof firstInstant.ultraviolet_index_clear_sky === 'number' &&
        Number.isFinite(firstInstant.ultraviolet_index_clear_sky)
          ? Number(firstInstant.ultraviolet_index_clear_sky.toFixed(1))
          : null,
      conditionCode: firstCondition,
      conditionLabel: WeatherDataNormalizer.getConditionLabel(firstCondition),
      providerSymbolCode: firstSymbol,
      observationTimestampIso: new Date(first.time).toISOString(),
      // MET Norway Locationforecast 2.0 is a high-resolution model forecast (not a local rain-gauge station)
      dataSourceType: 'MODEL_FORECAST',
    };

    const lastEntryTime = timeseries[timeseries.length - 1]?.time;
    const validUntilIso =
      lastEntryTime && Number.isFinite(Date.parse(lastEntryTime))
        ? new Date(lastEntryTime).toISOString()
        : new Date(Date.now() + 7 * 86_400_000).toISOString();

    return {
      providerId: this.metadata.providerId,
      providerName: this.metadata.providerName,
      providerAttribution: this.metadata.attributionText,
      licenceSummary: this.metadata.licenceSummary,
      licenceUrl: this.metadata.licenceUrl,
      latitude,
      longitude,
      timezone,
      dataSourceType: 'MODEL_FORECAST',
      forecastIssuedAtIso,
      retrievedAtIso,
      validUntilIso,
      httpExpiresIso,
      httpLastModified: lastModifiedHeader,
      units: {
        temperature: 'C',
        rainfall: 'mm',
        windSpeed: 'km/h',
        pressure: 'hPa',
        humidity: '%',
      },
      current,
      hourly,
      daily,
    };
  }
}

function pickRepresentativeSymbol(symbols: readonly string[]): string | null {
  if (symbols.length === 0) return null;
  const severityRank = (sym: string): number => {
    const s = sym.toLowerCase();
    if (s.includes('thunder')) return 6;
    if (s.includes('heavyrain')) return 5;
    if (s.includes('rain')) return 4;
    if (s.includes('snow') || s.includes('sleet')) return 4;
    if (s.includes('fog')) return 3;
    if (s.includes('cloudy') && !s.includes('partly')) return 2;
    if (s.includes('partlycloudy') || s.includes('fair')) return 1;
    return 0;
  };
  let best = symbols[0];
  let bestRank = severityRank(best);
  for (const sym of symbols) {
    const r = severityRank(sym);
    if (r > bestRank) {
      best = sym;
      bestRank = r;
    }
  }
  return best;
}

// ============================================================================
// HISTORICAL PROVIDER: NASA POWER AGROCLIMATOLOGY API (CC0 / NASA Open Data)
// Commercial Use Permitted & Free · Zero API Key · Satellite Daily History
// ============================================================================

interface NasaPowerResponse {
  readonly properties?: {
    readonly parameter?: {
      readonly PRECTOTCORR?: Record<string, number>;
      readonly T2M_MAX?: Record<string, number>;
      readonly T2M_MIN?: Record<string, number>;
    };
  };
}

export class NasaPowerHistoricalProvider implements WeatherProvider {
  public readonly metadata: WeatherProviderMetadata = {
    providerId: 'NASA_POWER',
    providerName: 'NASA POWER Agroclimatology',
    role: 'HISTORICAL_CLIMATE',
    commercialUsePermitted: true,
    paidSubscriptionRequired: false,
    licenceSummary: 'NASA Open Data Policy (CC0 / Public Domain; Commercial Use Permitted)',
    licenceUrl: 'https://power.larc.nasa.gov/docs/services/api/',
    attributionText:
      'Historical rainfall and temperature data from the NASA Prediction of Worldwide Energy Resources (POWER) Project (AG Community).',
    allowedHosts: ['power.larc.nasa.gov'],
  };

  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly defaultTimeoutMs: number;

  constructor(config?: {
    readonly baseUrl?: string;
    readonly userAgent?: string;
    readonly timeoutMs?: number;
  }) {
    const rawBase =
      config?.baseUrl?.trim() ||
      process.env.WEATHER_NASA_POWER_BASE_URL?.trim() ||
      'https://power.larc.nasa.gov/api/temporal/daily/point';
    validateAllowedProviderEndpoint(rawBase, new Set(this.metadata.allowedHosts));
    this.baseUrl = rawBase.replace(/\/+$/, '');
    this.userAgent =
      config?.userAgent?.trim() ||
      process.env.WEATHER_METNO_USER_AGENT?.trim() ||
      'KrishiSetu/1.0 (+https://krishisetu.in; contact@krishisetu.in)';
    this.defaultTimeoutMs =
      config?.timeoutMs ??
      (Number.parseInt(process.env.WEATHER_HTTP_TIMEOUT_MS ?? '8000', 10) || 8000);
  }

  public async getCurrentWeather(): Promise<NormalizedCurrentWeatherDto> {
    throw new WeatherProviderError(
      'ERR_WEATHER_PROVIDER_UNAVAILABLE',
      'NASA POWER provides historical agroclimatology only, not live current weather.'
    );
  }

  public async getHourlyForecast(): Promise<readonly NormalizedHourlyForecastItemDto[]> {
    return [];
  }

  public async getDailyForecast(): Promise<readonly NormalizedDailyForecastItemDto[]> {
    return [];
  }

  public async getWeatherAlerts(): Promise<readonly WeatherAlertEventDto[]> {
    return [];
  }

  public async getHistoricalWeather(
    location: WeatherLocationInput,
    dateRange: WeatherDateRangeInput,
    options?: WeatherFetchOptions
  ): Promise<HistoricalWeatherComparisonDto> {
    const { lat, lon } = validateAndTruncateCoordinates(
      location.latitude,
      location.longitude
    );
    const startCompact = dateRange.startDate.replace(/-/g, '');
    const endCompact = dateRange.endDate.replace(/-/g, '');
    if (!/^\d{8}$/.test(startCompact) || !/^\d{8}$/.test(endCompact)) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        'Historical weather dateRange must be in YYYY-MM-DD format.'
      );
    }

    const endpoint =
      `${this.baseUrl}?parameters=PRECTOTCORR,T2M_MAX,T2M_MIN&community=AG` +
      `&longitude=${lon.toFixed(4)}&latitude=${lat.toFixed(4)}` +
      `&start=${startCompact}&end=${endCompact}&format=JSON`;
    validateAllowedProviderEndpoint(endpoint, new Set(this.metadata.allowedHosts));

    const res = await fetchJsonWithRetry(
      endpoint,
      {
        'User-Agent': this.userAgent,
        Accept: 'application/json',
      },
      {
        timeoutMs: options?.timeoutMs ?? this.defaultTimeoutMs,
        maxRetries: options?.maxRetries ?? 1,
      }
    );

    const parsed = res.body as NasaPowerResponse;
    const params = parsed?.properties?.parameter;
    if (!params || !params.PRECTOTCORR) {
      throw new WeatherProviderError(
        'ERR_WEATHER_INVALID_RESPONSE',
        'NASA POWER response missing PRECTOTCORR rainfall series.'
      );
    }

    const precipMap = params.PRECTOTCORR;
    const tMaxMap = params.T2M_MAX ?? {};
    const tMinMap = params.T2M_MIN ?? {};

    const cleanVal = (v: unknown): number | null => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= -900) return null;
      return Number(v.toFixed(1));
    };

    const dailyRecords: HistoricalWeatherDayDto[] = Object.keys(precipMap)
      .sort()
      .map((ymd) => ({
        date: `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`,
        rainfallMm: cleanVal(precipMap[ymd]),
        maxTempC: cleanVal(tMaxMap[ymd]),
        minTempC: cleanVal(tMinMap[ymd]),
      }))
      .filter(
        (row) =>
          row.rainfallMm !== null || row.maxTempC !== null || row.minTempC !== null
      );

    const validRain = dailyRecords
      .map((r) => r.rainfallMm)
      .filter((v): v is number => v !== null);

    if (validRain.length === 0) {
      return {
        available: false,
        providerId: this.metadata.providerId,
        sourceAttribution: this.metadata.attributionText,
        licenceSummary: this.metadata.licenceSummary,
        periodStart: dateRange.startDate,
        periodEnd: dateRange.endDate,
        periodTotalRainfallMm: null,
        dailyAverageRainfallMm: null,
        dailyRecords: [],
        unavailableReason:
          'Historical satellite records are not yet published for the requested dates.',
      };
    }

    const totalMm = Number(
      validRain.reduce((acc, v) => acc + v, 0).toFixed(1)
    );
    const avgMm = Number((totalMm / validRain.length).toFixed(1));

    return {
      available: true,
      providerId: this.metadata.providerId,
      sourceAttribution: this.metadata.attributionText,
      licenceSummary: this.metadata.licenceSummary,
      periodStart: dailyRecords[0].date,
      periodEnd: dailyRecords[dailyRecords.length - 1].date,
      periodTotalRainfallMm: totalMm,
      dailyAverageRainfallMm: avgMm,
      dailyRecords,
      unavailableReason: null,
    };
  }
}

// ============================================================================
// WEATHER PROVIDER REGISTRY
// ============================================================================

export class WeatherProviderRegistry {
  private readonly providers = new Map<string, WeatherProvider>();
  private primaryForecastProviderId: string;
  private historicalProviderId: string | null;

  constructor(options?: {
    readonly primaryProvider?: WeatherProvider;
    readonly historicalProvider?: WeatherProvider | null;
  }) {
    const primary = options?.primaryProvider ?? new MetNorwayWeatherProvider();
    this.register(primary);
    this.primaryForecastProviderId = primary.metadata.providerId;

    if (options?.historicalProvider === null) {
      this.historicalProviderId = null;
    } else {
      const hist = options?.historicalProvider ?? new NasaPowerHistoricalProvider();
      this.register(hist);
      this.historicalProviderId = hist.metadata.providerId;
    }
  }

  public register(provider: WeatherProvider): void {
    this.providers.set(provider.metadata.providerId, provider);
  }

  public setPrimaryForecastProvider(providerId: string): void {
    if (!this.providers.has(providerId)) {
      throw new WeatherProviderError(
        'ERR_WEATHER_PROVIDER_UNAVAILABLE',
        `Weather provider "${providerId}" is not registered.`
      );
    }
    this.primaryForecastProviderId = providerId;
  }

  public getPrimaryForecastProvider(): WeatherProvider {
    const p = this.providers.get(this.primaryForecastProviderId);
    if (!p) {
      throw new WeatherProviderError(
        'ERR_WEATHER_PROVIDER_UNAVAILABLE',
        `Primary weather provider "${this.primaryForecastProviderId}" is not configured.`
      );
    }
    return p;
  }

  public getHistoricalProvider(): WeatherProvider | null {
    if (!this.historicalProviderId) return null;
    return this.providers.get(this.historicalProviderId) ?? null;
  }

  public listProviders(): readonly WeatherProvider[] {
    return Array.from(this.providers.values());
  }
}
