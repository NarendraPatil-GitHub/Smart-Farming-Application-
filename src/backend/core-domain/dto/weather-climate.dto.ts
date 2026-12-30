import type {
  MultilingualMessage,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';

// ============================================================================
// GC-20: Weather & Climate Intelligence Platform DTOs
// ============================================================================

export type WeatherDataSourceType =
  | 'OBSERVATION'
  | 'MODEL_FORECAST'
  | 'SATELLITE_HISTORICAL';

export type WeatherDataQualityStatus = 'VERIFIED' | 'DEGRADED' | 'STALE';

export type WeatherCoordinateStatus =
  | 'EXACT_PLOT'
  | 'EXACT_FARM'
  | 'DERIVED_BOUNDARY_CENTROID'
  | 'MANUAL_OVERRIDE'
  | 'MISSING'
  | 'IMPRECISE';

export type WeatherConditionCode =
  | 'CLEAR'
  | 'PARTLY_CLOUDY'
  | 'CLOUDY'
  | 'FOG'
  | 'LIGHT_RAIN'
  | 'RAIN'
  | 'HEAVY_RAIN'
  | 'THUNDERSTORM'
  | 'SNOW_SLEET'
  | 'UNKNOWN';

export type WeatherAlertType =
  | 'HEAVY_RAINFALL'
  | 'HEATWAVE'
  | 'COLD_WAVE'
  | 'STRONG_WIND'
  | 'THUNDERSTORM'
  | 'FLOOD_WARNING';

export type WeatherAlertSeverity = 'ADVISORY' | 'WATCH' | 'WARNING' | 'EXTREME';

export type WeatherAlertSourceKind =
  | 'AUTHORITATIVE_GOV_ALERT'
  | 'FORECAST_THRESHOLD_ADVISORY';

export type WeatherProviderHealthState =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE';

export type TemperatureUnitPreference = 'C' | 'F';
export type WindUnitPreference = 'KMH' | 'MS';

export interface WeatherLocationInput {
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeMeters?: number | null;
  readonly timezone?: string;
  readonly label?: string;
}

export interface WeatherDateRangeInput {
  readonly startDate: string; // YYYY-MM-DD
  readonly endDate: string; // YYYY-MM-DD
}

export interface NormalizedCurrentWeatherDto {
  readonly temperatureC: number;
  readonly feelsLikeC: number | null;
  readonly minTempC: number | null;
  readonly maxTempC: number | null;
  readonly relativeHumidityPct: number | null;
  readonly windSpeedKmh: number | null;
  readonly windSpeedMs: number | null;
  readonly windDirectionDeg: number | null;
  readonly windDirectionCompass: string | null;
  readonly pressureHpa: number | null;
  readonly cloudCoveragePct: number | null;
  readonly rainfallMm1h: number | null;
  readonly rainfallMm6h: number | null;
  readonly uvIndex: number | null;
  readonly conditionCode: WeatherConditionCode;
  readonly conditionLabel: MultilingualMessage;
  readonly providerSymbolCode: string | null;
  readonly observationTimestampIso: string;
  readonly dataSourceType: WeatherDataSourceType;
}

export interface NormalizedHourlyForecastItemDto {
  readonly timestampIso: string;
  readonly temperatureC: number;
  readonly rainProbabilityPct: number | null;
  readonly expectedPrecipitationMm: number | null;
  readonly windSpeedKmh: number | null;
  readonly windDirectionDeg: number | null;
  readonly windDirectionCompass: string | null;
  readonly relativeHumidityPct: number | null;
  readonly cloudCoveragePct: number | null;
  readonly conditionCode: WeatherConditionCode;
  readonly conditionLabel: MultilingualMessage;
  readonly providerSymbolCode: string | null;
}

export interface NormalizedDailyForecastItemDto {
  readonly dateLocal: string; // YYYY-MM-DD in farm timezone
  readonly minTempC: number;
  readonly maxTempC: number;
  readonly rainProbabilityPct: number | null;
  readonly expectedRainfallMm: number;
  readonly windSpeedKmh: number | null;
  readonly relativeHumidityPct: number | null;
  readonly sunriseIso: string | null;
  readonly sunsetIso: string | null;
  readonly conditionCode: WeatherConditionCode;
  readonly summary: MultilingualMessage;
  readonly providerSymbolCode: string | null;
}

export interface HistoricalWeatherDayDto {
  readonly date: string; // YYYY-MM-DD
  readonly rainfallMm: number | null;
  readonly maxTempC: number | null;
  readonly minTempC: number | null;
}

export interface HistoricalWeatherComparisonDto {
  readonly available: boolean;
  readonly providerId: string | null;
  readonly sourceAttribution: string | null;
  readonly licenceSummary: string | null;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
  readonly periodTotalRainfallMm: number | null;
  readonly dailyAverageRainfallMm: number | null;
  readonly dailyRecords: readonly HistoricalWeatherDayDto[];
  readonly unavailableReason: string | null;
}

export interface RainfallIntelligenceDto {
  readonly todayExpectedMm: number;
  readonly next24HoursExpectedMm: number;
  readonly weeklyCumulativeMm: number;
  readonly maxDailyRainProbabilityPct: number | null;
  readonly rainProbabilityNote: MultilingualMessage;
  readonly heavyRainfallDays: readonly string[];
  readonly dryPeriodDetected: boolean;
  readonly dryPeriodConsecutiveDays: number;
  readonly dailyBreakdown: readonly {
    readonly dateLocal: string;
    readonly expectedRainfallMm: number;
    readonly rainProbabilityPct: number | null;
    readonly isHeavyRain: boolean;
  }[];
  readonly historicalComparison: HistoricalWeatherComparisonDto;
}

export interface WeatherAlertEventDto {
  readonly id?: string;
  readonly alertType: WeatherAlertType;
  readonly severity: WeatherAlertSeverity;
  readonly sourceKind: WeatherAlertSourceKind;
  readonly sourceName: string;
  readonly providerId: string;
  readonly dedupKey: string;
  readonly title: string;
  readonly summary: string;
  readonly localizedTitle: MultilingualMessage;
  readonly localizedSummary: MultilingualMessage;
  readonly issuedAtIso: string;
  readonly validFromIso: string;
  readonly validUntilIso: string;
  readonly metrics: Readonly<Record<string, number | string | boolean | null>>;
  readonly officialWarningDisclaimer: MultilingualMessage;
}

export interface AgriculturalWeatherInsightDto {
  readonly ruleId: string;
  readonly category:
    | 'IRRIGATION_PLANNING'
    | 'HEAT_MANAGEMENT'
    | 'DRAINAGE_AND_STORAGE'
    | 'WIND_PROTECTION'
    | 'COLD_PROTECTION'
    | 'DRY_SPELL_MONITORING';
  readonly severity: 'INFO' | 'ATTENTION' | 'HIGH';
  readonly title: string;
  readonly guidance: string;
  readonly localizedTitle: MultilingualMessage;
  readonly localizedGuidance: MultilingualMessage;
  readonly linkedCropNames: readonly string[];
  readonly isGeneralObservationOnly: true;
  readonly disclaimer: MultilingualMessage;
}

export interface NormalizedWeatherBundle {
  readonly providerId: string;
  readonly providerName: string;
  readonly providerAttribution: string;
  readonly licenceSummary: string;
  readonly licenceUrl: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly timezone: string;
  readonly dataSourceType: WeatherDataSourceType;
  readonly forecastIssuedAtIso: string | null;
  readonly retrievedAtIso: string;
  readonly validUntilIso: string;
  readonly httpExpiresIso: string | null;
  readonly httpLastModified: string | null;
  readonly units: {
    readonly temperature: 'C';
    readonly rainfall: 'mm';
    readonly windSpeed: 'km/h';
    readonly pressure: 'hPa';
    readonly humidity: '%';
  };
  readonly current: NormalizedCurrentWeatherDto;
  readonly hourly: readonly NormalizedHourlyForecastItemDto[];
  readonly daily: readonly NormalizedDailyForecastItemDto[];
}

export interface ResolvedFarmWeatherLocationDto {
  readonly farmId: string | null;
  readonly farmName: string | null;
  readonly plotId: string | null;
  readonly plotName: string | null;
  readonly locationLabel: string;
  readonly stateCode: string | null;
  readonly districtName: string | null;
  readonly villageName: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly locationKey: string | null;
  readonly timezone: string;
  readonly coordinateStatus: WeatherCoordinateStatus;
  readonly accuracyWarning: MultilingualMessage | null;
  readonly coordinateCorrectionRequired: boolean;
}

export interface WeatherLocationPreferenceDto {
  readonly defaultFarmId: string | null;
  readonly defaultPlotId: string | null;
  readonly manualLocationName: string | null;
  readonly manualLatitude: number | null;
  readonly manualLongitude: number | null;
  readonly timezone: string;
  readonly preferredTempUnit: TemperatureUnitPreference;
  readonly preferredWindUnit: WindUnitPreference;
  readonly weatherAlertsEnabled: boolean;
  readonly updatedAtIso: string | null;
}

export interface UpdateWeatherPreferencesRequestDto {
  readonly defaultFarmId?: string | null;
  readonly defaultPlotId?: string | null;
  readonly manualLocationName?: string | null;
  readonly manualLatitude?: number | null;
  readonly manualLongitude?: number | null;
  readonly timezone?: string;
  readonly preferredTempUnit?: TemperatureUnitPreference;
  readonly preferredWindUnit?: WindUnitPreference;
  readonly weatherAlertsEnabled?: boolean;
}

export interface WeatherProviderInfoDto {
  readonly providerId: string;
  readonly providerName: string;
  readonly role: 'PRIMARY_FORECAST' | 'HISTORICAL_CLIMATE' | 'AUTHORITATIVE_ALERTS';
  readonly commercialUsePermitted: boolean;
  readonly paidSubscriptionRequired: boolean;
  readonly licenceSummary: string;
  readonly attributionText: string;
  readonly status: WeatherProviderHealthState;
  readonly lastSuccessAtIso: string | null;
  readonly lastFailureAtIso: string | null;
  readonly lastErrorCode: string | null;
}

export interface WeatherCacheMetadataDto {
  readonly cacheHit: boolean;
  readonly servedFromStaleFallback: boolean;
  readonly isStale: boolean;
  readonly dataQualityStatus: WeatherDataQualityStatus;
  readonly retrievedAtIso: string | null;
  readonly forecastIssuedAtIso: string | null;
  readonly expiresAtIso: string | null;
  readonly staleWarning: MultilingualMessage | null;
}

export interface WeatherEntitlementSummaryDto {
  readonly weatherAccessEnabled: boolean;
  readonly planCode: string;
  readonly requiresPaidUpgradeForBasicWeather: false;
  readonly historicalWindowDaysLimit: number;
}

export interface WeatherDashboardResponseDto {
  readonly locale: SupportedFarmerLocale;
  readonly location: ResolvedFarmWeatherLocationDto;
  readonly availableFarms: readonly {
    readonly farmId: string;
    readonly farmName: string;
    readonly districtName: string;
    readonly villageName: string;
    readonly hasCoordinates: boolean;
  }[];
  readonly availablePlots: readonly {
    readonly plotId: string;
    readonly farmId: string;
    readonly plotName: string;
    readonly hasCoordinates: boolean;
  }[];
  readonly preferences: WeatherLocationPreferenceDto;
  readonly entitlement: WeatherEntitlementSummaryDto;
  readonly provider: {
    readonly providerId: string;
    readonly providerName: string;
    readonly attributionText: string;
    readonly licenceSummary: string;
    readonly licenceUrl: string;
    readonly status: WeatherProviderHealthState;
  } | null;
  readonly cache: WeatherCacheMetadataDto;
  readonly currentWeather: NormalizedCurrentWeatherDto | null;
  readonly hourlyForecast: readonly NormalizedHourlyForecastItemDto[];
  readonly dailyForecast: readonly NormalizedDailyForecastItemDto[];
  readonly rainfallIntelligence: RainfallIntelligenceDto | null;
  readonly alerts: readonly WeatherAlertEventDto[];
  readonly agriculturalInsights: readonly AgriculturalWeatherInsightDto[];
  readonly providerError: {
    readonly code: string;
    readonly message: MultilingualMessage;
  } | null;
}

export interface GetWeatherQueryDto {
  readonly farmId?: string;
  readonly plotId?: string;
  readonly useManualLocation?: boolean;
  readonly forceRefresh?: boolean;
  readonly includeHistorical?: boolean;
}
