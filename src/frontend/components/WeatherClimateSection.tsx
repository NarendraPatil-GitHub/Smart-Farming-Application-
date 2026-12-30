import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Compass,
  Droplets,
  Gauge,
  History,
  Info,
  MapPin,
  RefreshCw,
  Settings2,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  WifiOff,
  Wind,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type {
  HistoricalWeatherComparisonDto,
  TemperatureUnitPreference,
  WeatherConditionCode,
  WeatherDashboardResponseDto,
  WindUnitPreference,
} from '../../backend/core-domain/dto/weather-climate.dto';
import {
  type ActiveFarmerSession,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import {
  buildWeatherScopeKey,
  loadOfflineWeatherSnapshot,
  saveOfflineWeatherSnapshot,
} from '../utils/weather-offline-store';

export interface WeatherClimateSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly isOnline: boolean;
  readonly onBackToHome: () => void;
}

function WeatherConditionIcon({
  code,
  className = 'h-6 w-6',
}: {
  readonly code: WeatherConditionCode;
  readonly className?: string;
}) {
  switch (code) {
    case 'CLEAR':
      return <Sun className={`${className} text-amber-500`} />;
    case 'PARTLY_CLOUDY':
      return <Cloud className={`${className} text-sky-600`} />;
    case 'CLOUDY':
      return <Cloud className={`${className} text-slate-500`} />;
    case 'FOG':
      return <CloudFog className={`${className} text-slate-500`} />;
    case 'LIGHT_RAIN':
      return <CloudDrizzle className={`${className} text-sky-600`} />;
    case 'RAIN':
      return <CloudRain className={`${className} text-sky-700`} />;
    case 'HEAVY_RAIN':
      return <CloudRain className={`${className} text-blue-800`} />;
    case 'THUNDERSTORM':
      return <CloudLightning className={`${className} text-amber-600`} />;
    case 'SNOW_SLEET':
      return <CloudSnow className={`${className} text-sky-500`} />;
    default:
      return <Cloud className={`${className} text-slate-500`} />;
  }
}

function formatTemp(
  tempC: number | null | undefined,
  unit: TemperatureUnitPreference
): string {
  if (typeof tempC !== 'number' || !Number.isFinite(tempC)) return '—';
  if (unit === 'F') {
    const f = (tempC * 9) / 5 + 32;
    return `${f.toFixed(1)}°F`;
  }
  return `${tempC.toFixed(1)}°C`;
}

function formatWind(
  windKmh: number | null | undefined,
  unit: WindUnitPreference
): string {
  if (typeof windKmh !== 'number' || !Number.isFinite(windKmh)) return '—';
  if (unit === 'MS') {
    return `${(windKmh / 3.6).toFixed(1)} m/s`;
  }
  return `${windKmh.toFixed(1)} km/h`;
}

function formatLocalTime(
  iso: string | null | undefined,
  timezone: string,
  locale: SupportedFarmerLocale
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const intlLocale =
    locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: timezone || 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function formatLocalDateTime(
  iso: string | null | undefined,
  timezone: string,
  locale: SupportedFarmerLocale
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const intlLocale =
    locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: timezone || 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function formatDayLabel(
  dateLocal: string,
  locale: SupportedFarmerLocale
): string {
  const d = new Date(`${dateLocal}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateLocal;
  const intlLocale =
    locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      timeZone: 'UTC',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    }).format(d);
  } catch {
    return dateLocal;
  }
}

export const WeatherClimateSection: React.FC<WeatherClimateSectionProps> = ({
  session,
  apiClient,
  t,
  locale,
  isOnline,
}) => {
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const [selectedPlotId, setSelectedPlotId] = useState<string>('');
  const [useManualLocation, setUseManualLocation] = useState<boolean>(false);

  const [dashboard, setDashboard] = useState<WeatherDashboardResponseDto | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [servedOfflineCache, setServedOfflineCache] = useState<boolean>(false);
  const [offlineSavedAtIso, setOfflineSavedAtIso] = useState<string | null>(
    null
  );

  // Historical rainfall state
  const [historicalData, setHistoricalData] =
    useState<HistoricalWeatherComparisonDto | null>(null);
  const [loadingHistorical, setLoadingHistorical] = useState<boolean>(false);

  // Manual GPS & Settings drawer state
  const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(false);
  const [manualNameInput, setManualNameInput] = useState<string>('');
  const [manualLatInput, setManualLatInput] = useState<string>('');
  const [manualLonInput, setManualLonInput] = useState<string>('');
  const [tempUnitInput, setTempUnitInput] =
    useState<TemperatureUnitPreference>('C');
  const [windUnitInput, setWindUnitInput] =
    useState<WindUnitPreference>('KMH');
  const [alertsEnabledInput, setAlertsEnabledInput] = useState<boolean>(true);
  const [savingPrefs, setSavingPrefs] = useState<boolean>(false);
  const [prefsFeedback, setPrefsFeedback] = useState<string | null>(null);

  const scopeKey = useMemo(
    () =>
      buildWeatherScopeKey({
        farmId: selectedFarmId || null,
        plotId: selectedPlotId || null,
        useManualLocation,
      }),
    [selectedFarmId, selectedPlotId, useManualLocation]
  );

  const syncSettingsFromDashboard = useCallback(
    (data: WeatherDashboardResponseDto) => {
      setManualNameInput(data.preferences.manualLocationName ?? '');
      setManualLatInput(
        data.preferences.manualLatitude !== null
          ? String(data.preferences.manualLatitude)
          : ''
      );
      setManualLonInput(
        data.preferences.manualLongitude !== null
          ? String(data.preferences.manualLongitude)
          : ''
      );
      setTempUnitInput(data.preferences.preferredTempUnit);
      setWindUnitInput(data.preferences.preferredWindUnit);
      setAlertsEnabledInput(data.preferences.weatherAlertsEnabled);
    },
    []
  );

  const loadWeather = useCallback(
    async (opts?: { readonly forceRefresh?: boolean }) => {
      const isForce = Boolean(opts?.forceRefresh);
      if (isForce) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      setPrefsFeedback(null);

      // Offline fast-path: serve last verified snapshot from localStorage cleanly
      if (!isOnline) {
        const cached = loadOfflineWeatherSnapshot({
          tenantId: session.tenantId,
          userId: session.userId,
          scopeKey,
        });
        if (cached) {
          setDashboard(cached.dashboard);
          syncSettingsFromDashboard(cached.dashboard);
          setServedOfflineCache(true);
          setOfflineSavedAtIso(cached.savedAtIso);
        } else {
          setServedOfflineCache(true);
          setLoadError(t.gc20OfflineBanner);
        }
        setLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        const res = await apiClient.getWeatherDashboard(session, {
          farmId: !useManualLocation && selectedFarmId ? selectedFarmId : undefined,
          plotId: !useManualLocation && selectedPlotId ? selectedPlotId : undefined,
          useManualLocation,
          forceRefresh: isForce,
        });
        setDashboard(res);
        syncSettingsFromDashboard(res);
        setServedOfflineCache(false);
        setOfflineSavedAtIso(null);
        setHistoricalData(
          res.rainfallIntelligence?.historicalComparison?.available
            ? res.rainfallIntelligence.historicalComparison
            : null
        );
        saveOfflineWeatherSnapshot({
          tenantId: session.tenantId,
          userId: session.userId,
          scopeKey,
          dashboard: res,
        });
      } catch (err) {
        const fallback = loadOfflineWeatherSnapshot({
          tenantId: session.tenantId,
          userId: session.userId,
          scopeKey,
        });
        if (fallback) {
          setDashboard(fallback.dashboard);
          syncSettingsFromDashboard(fallback.dashboard);
          setServedOfflineCache(true);
          setOfflineSavedAtIso(fallback.savedAtIso);
        } else {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load weather forecast right now.'
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      apiClient,
      isOnline,
      scopeKey,
      selectedFarmId,
      selectedPlotId,
      session,
      syncSettingsFromDashboard,
      t.gc20OfflineBanner,
      useManualLocation,
    ]
  );

  useEffect(() => {
    void loadWeather();
  }, [loadWeather]);

  const handleLoadHistorical = async () => {
    if (!isOnline) return;
    setLoadingHistorical(true);
    try {
      const res = await apiClient.getHistoricalWeather(session, {
        farmId: !useManualLocation && selectedFarmId ? selectedFarmId : undefined,
        plotId: !useManualLocation && selectedPlotId ? selectedPlotId : undefined,
        useManualLocation,
      });
      setHistoricalData(res.historical);
    } catch {
      setHistoricalData({
        available: false,
        providerId: 'NASA_POWER',
        sourceAttribution: null,
        licenceSummary: null,
        periodStart: null,
        periodEnd: null,
        periodTotalRainfallMm: null,
        dailyAverageRainfallMm: null,
        dailyRecords: [],
        unavailableReason:
          'Could not load recent satellite rainfall comparison right now.',
      });
    } finally {
      setLoadingHistorical(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPrefsFeedback(null);
    try {
      const hasManualCoords =
        manualLatInput.trim().length > 0 || manualLonInput.trim().length > 0;
      const parsedLat = hasManualCoords ? Number(manualLatInput.trim()) : null;
      const parsedLon = hasManualCoords ? Number(manualLonInput.trim()) : null;
      if (
        hasManualCoords &&
        (parsedLat === null ||
          parsedLon === null ||
          !Number.isFinite(parsedLat) ||
          !Number.isFinite(parsedLon) ||
          parsedLat < -90 ||
          parsedLat > 90 ||
          parsedLon < -180 ||
          parsedLon > 180)
      ) {
        setPrefsFeedback(
          'Please enter valid latitude (-90 to 90) and longitude (-180 to 180).'
        );
        setSavingPrefs(false);
        return;
      }

      await apiClient.updateWeatherPreferences(session, {
        defaultFarmId: selectedFarmId || null,
        defaultPlotId: selectedPlotId || null,
        manualLocationName: manualNameInput.trim() || null,
        manualLatitude: parsedLat,
        manualLongitude: parsedLon,
        preferredTempUnit: tempUnitInput,
        preferredWindUnit: windUnitInput,
        weatherAlertsEnabled: alertsEnabledInput,
      });
      if (parsedLat !== null && parsedLon !== null && !selectedFarmId) {
        setUseManualLocation(true);
      }
      setShowSettingsPanel(false);
      await loadWeather({ forceRefresh: false });
    } catch (err) {
      setPrefsFeedback(
        err instanceof Error ? err.message : 'Unable to save weather settings.'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const plotsForSelectedFarm = useMemo(() => {
    if (!dashboard) return [];
    const activeFarmId = selectedFarmId || dashboard.location.farmId || '';
    if (!activeFarmId) return dashboard.availablePlots;
    return dashboard.availablePlots.filter((p) => p.farmId === activeFarmId);
  }, [dashboard, selectedFarmId]);

  const tempUnit: TemperatureUnitPreference =
    dashboard?.preferences.preferredTempUnit ?? tempUnitInput;
  const windUnit: WindUnitPreference =
    dashboard?.preferences.preferredWindUnit ?? windUnitInput;
  const tz = dashboard?.location.timezone || 'Asia/Kolkata';

  const maxDailyRainMm = useMemo(() => {
    const days = dashboard?.rainfallIntelligence?.dailyBreakdown ?? [];
    return Math.max(10, ...days.map((d) => d.expectedRainfallMm));
  }, [dashboard]);

  return (
    <section
      data-testid="gc20-weather-climate-section"
      className="mx-auto max-w-6xl space-y-6 pb-8"
    >
      {/* Header & Location Toolbar */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t.gc20Title}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t.gc20Subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="gc20-toggle-settings-btn"
            onClick={() => setShowSettingsPanel((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Settings2 className="h-4 w-4" />
            <span>{t.gc20ManualLocationButton}</span>
          </button>
          <button
            type="button"
            data-testid="gc20-refresh-btn"
            disabled={refreshing || !isOnline}
            onClick={() => void loadWeather({ forceRefresh: true })}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>{refreshing ? t.gc20RefreshingLabel : t.gc20RefreshButton}</span>
          </button>
        </div>
      </div>

      {/* Farm & Plot Selector Row */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
          <span>{t.gc20FarmSelectorLabel}</span>
          <select
            data-testid="gc20-farm-select"
            value={useManualLocation ? '__MANUAL__' : selectedFarmId || dashboard?.location.farmId || ''}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__MANUAL__') {
                setUseManualLocation(true);
                setSelectedFarmId('');
                setSelectedPlotId('');
              } else {
                setUseManualLocation(false);
                setSelectedFarmId(val);
                setSelectedPlotId('');
              }
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            {(dashboard?.availableFarms ?? []).map((f) => (
              <option key={f.farmId} value={f.farmId}>
                {f.farmName}
                {f.districtName ? ` — ${f.districtName}` : ''}
                {!f.hasCoordinates ? ' (No GPS)' : ''}
              </option>
            ))}
            {dashboard &&
              dashboard.preferences.manualLatitude !== null &&
              dashboard.preferences.manualLongitude !== null && (
                <option value="__MANUAL__">
                  {dashboard.preferences.manualLocationName || t.gc20ManualLocationButton}
                </option>
              )}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
          <span>{t.gc20PlotSelectorLabel}</span>
          <select
            data-testid="gc20-plot-select"
            disabled={useManualLocation || plotsForSelectedFarm.length === 0}
            value={selectedPlotId}
            onChange={(e) => setSelectedPlotId(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="">{t.gc20AllFarmWeatherOption}</option>
            {plotsForSelectedFarm.map((p) => (
              <option key={p.plotId} value={p.plotId}>
                {p.plotName}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-col justify-end text-xs text-slate-600">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
            <MapPin className="h-4 w-4 text-emerald-800 shrink-0" />
            <span className="truncate">
              {dashboard?.location.locationLabel ?? '—'}
            </span>
          </div>
          <p className="mt-1 tabular-nums text-slate-500">
            {dashboard?.location.latitude !== null &&
            dashboard?.location.longitude !== null &&
            dashboard
              ? `${dashboard.location.latitude.toFixed(4)}°, ${dashboard.location.longitude.toFixed(4)}° · ${tz}`
              : t.gc20MissingCoordsTitle}
          </p>
        </div>
      </div>

      {/* Settings & Manual GPS Panel */}
      {showSettingsPanel && (
        <form
          onSubmit={(e) => void handleSavePreferences(e)}
          data-testid="gc20-settings-form"
          className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>{t.gc20ManualLocationNameLabel}</span>
              <input
                type="text"
                value={manualNameInput}
                onChange={(e) => setManualNameInput(e.target.value)}
                placeholder="e.g., Nashik Vineyard"
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>{t.gc20ManualLatitudeLabel}</span>
              <input
                type="number"
                step="0.0001"
                value={manualLatInput}
                onChange={(e) => setManualLatInput(e.target.value)}
                placeholder="19.9975"
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
              <span>{t.gc20ManualLongitudeLabel}</span>
              <input
                type="number"
                step="0.0001"
                value={manualLonInput}
                onChange={(e) => setManualLonInput(e.target.value)}
                placeholder="73.7898"
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <div className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setTempUnitInput('C')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                    tempUnitInput === 'C'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-700'
                  }`}
                >
                  °C
                </button>
                <button
                  type="button"
                  onClick={() => setTempUnitInput('F')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                    tempUnitInput === 'F'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-700'
                  }`}
                >
                  °F
                </button>
              </div>
              <div className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setWindUnitInput('KMH')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                    windUnitInput === 'KMH'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-700'
                  }`}
                >
                  km/h
                </button>
                <button
                  type="button"
                  onClick={() => setWindUnitInput('MS')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold ${
                    windUnitInput === 'MS'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-700'
                  }`}
                >
                  m/s
                </button>
              </div>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={alertsEnabledInput}
                  onChange={(e) => setAlertsEnabledInput(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-800"
                />
                <span>{t.gc20AlertsToggleLabel}</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingPrefs || !isOnline}
              className="min-h-[44px] rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {t.gc20SaveLocationButton}
            </button>
          </div>
          {prefsFeedback && (
            <p className="text-sm font-medium text-rose-700">{prefsFeedback}</p>
          )}
        </form>
      )}

      {/* Offline / Stale / Accuracy / Provider Error Banners */}
      {servedOfflineCache && (
        <div
          data-testid="gc20-offline-banner"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">{t.gc20OfflineBanner}</p>
            {offlineSavedAtIso && (
              <p className="mt-0.5 text-xs tabular-nums text-amber-800">
                {t.gc20LastUpdatedLabel}:{' '}
                {formatLocalDateTime(offlineSavedAtIso, tz, locale)}
              </p>
            )}
          </div>
        </div>
      )}

      {dashboard?.cache.staleWarning && !servedOfflineCache && (
        <div
          data-testid="gc20-stale-warning"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <p>{dashboard.cache.staleWarning[locale]}</p>
        </div>
      )}

      {dashboard?.providerError && (
        <div
          data-testid="gc20-provider-error"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
          <p>{dashboard.providerError.message[locale]}</p>
        </div>
      )}

      {dashboard?.location.accuracyWarning && (
        <div
          data-testid="gc20-location-warning"
          className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950"
        >
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
          <div className="space-y-2">
            <p className="font-medium">
              {dashboard.location.accuracyWarning[locale]}
            </p>
            {dashboard.location.coordinateCorrectionRequired && (
              <button
                type="button"
                onClick={() => setShowSettingsPanel(true)}
                className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                {t.gc20ManualLocationButton}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading or Fatal Error State */}
      {loading && !dashboard ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          {t.gc20LoadingLabel}
        </div>
      ) : loadError && !dashboard ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
          <p className="text-sm font-medium text-rose-900">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadWeather({ forceRefresh: true })}
            className="mt-4 min-h-[44px] rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
          >
            {t.gc20RefreshButton}
          </button>
        </div>
      ) : dashboard && dashboard.currentWeather ? (
        <>
          {/* Primary Grid: Current Weather (Left 7 cols) + Weather Advisories (Right 5 cols) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Current Weather Card */}
            <div
              data-testid="gc20-current-weather-card"
              className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {t.gc20CurrentWeatherTitle} ·{' '}
                    {dashboard.currentWeather.dataSourceType === 'OBSERVATION'
                      ? t.gc20DataSourceObservationLabel
                      : t.gc20DataSourceModelLabel}
                  </p>
                  <div className="mt-3 flex items-baseline gap-4">
                    <span className="text-5xl font-bold tracking-tight tabular-nums text-slate-900">
                      {formatTemp(dashboard.currentWeather.temperatureC, tempUnit)}
                    </span>
                    <div className="flex items-center gap-2 text-base font-semibold text-slate-800">
                      <WeatherConditionIcon
                        code={dashboard.currentWeather.conditionCode}
                        className="h-7 w-7"
                      />
                      <span>
                        {dashboard.currentWeather.conditionLabel[locale]}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 text-sm tabular-nums text-slate-600">
                    {t.gc20FeelsLikeLabel}:{' '}
                    <span className="font-semibold text-slate-900">
                      {formatTemp(dashboard.currentWeather.feelsLikeC, tempUnit)}
                    </span>{' '}
                    · Min{' '}
                    <span className="font-semibold text-slate-900">
                      {formatTemp(dashboard.currentWeather.minTempC, tempUnit)}
                    </span>{' '}
                    / Max{' '}
                    <span className="font-semibold text-slate-900">
                      {formatTemp(dashboard.currentWeather.maxTempC, tempUnit)}
                    </span>
                  </p>
                </div>

                <div className="text-right text-xs tabular-nums text-slate-500">
                  <p>
                    {t.gc20LastUpdatedLabel}:{' '}
                    {formatLocalDateTime(
                      dashboard.cache.retrievedAtIso ??
                        dashboard.currentWeather.observationTimestampIso,
                      tz,
                      locale
                    )}
                  </p>
                  {dashboard.cache.cacheHit && (
                    <p className="mt-0.5 text-emerald-800">
                      {t.gc20CachedSnapshotLabel}
                    </p>
                  )}
                </div>
              </div>

              {/* Metrics Grid */}
              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Droplets className="h-4 w-4 text-sky-700" />
                    <span>{t.gc20HumidityLabel}</span>
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {dashboard.currentWeather.relativeHumidityPct !== null
                      ? `${dashboard.currentWeather.relativeHumidityPct}%`
                      : '—'}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Wind className="h-4 w-4 text-slate-600" />
                    <span>{t.gc20WindLabel}</span>
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {formatWind(dashboard.currentWeather.windSpeedKmh, windUnit)}{' '}
                    <span className="text-xs font-medium text-slate-500">
                      {dashboard.currentWeather.windDirectionCompass ?? ''}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <CloudRain className="h-4 w-4 text-blue-700" />
                    <span>{t.gc20Rain1hLabel}</span>
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {dashboard.currentWeather.rainfallMm1h !== null
                      ? `${dashboard.currentWeather.rainfallMm1h.toFixed(1)} mm`
                      : '—'}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Gauge className="h-4 w-4 text-slate-600" />
                    <span>{t.gc20PressureLabel}</span>
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {dashboard.currentWeather.pressureHpa !== null
                      ? `${dashboard.currentWeather.pressureHpa} hPa`
                      : '—'}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Cloud className="h-4 w-4 text-slate-600" />
                    <span>{t.gc20CloudCoverLabel}</span>
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {dashboard.currentWeather.cloudCoveragePct !== null
                      ? `${dashboard.currentWeather.cloudCoveragePct}%`
                      : '—'}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Thermometer className="h-4 w-4 text-amber-600" />
                    <span>{t.gc20UvIndexLabel}</span>
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                    {dashboard.currentWeather.uvIndex !== null
                      ? dashboard.currentWeather.uvIndex.toFixed(1)
                      : '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Weather Alerts & Advisories Panel */}
            <div
              data-testid="gc20-alerts-panel"
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {t.gc20WeatherAlertsTitle}
                </h2>
                <span className="text-xs font-semibold tabular-nums text-slate-500">
                  {dashboard.alerts.length}
                </span>
              </div>

              {dashboard.alerts.length === 0 ? (
                <div className="mt-4 flex flex-1 items-center rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  {t.gc20NoActiveAlertsLabel}
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {dashboard.alerts.map((alert) => {
                    const isHigh =
                      alert.severity === 'EXTREME' ||
                      alert.severity === 'WARNING';
                    return (
                      <article
                        key={alert.dedupKey}
                        className={`rounded-xl border p-4 ${
                          isHigh
                            ? 'border-amber-300 bg-amber-50'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            {alert.localizedTitle[locale]}
                          </h3>
                          <span
                            className={`text-xs font-bold uppercase ${
                              isHigh ? 'text-amber-800' : 'text-slate-600'
                            }`}
                          >
                            {alert.severity}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700">
                          {alert.localizedSummary[locale]}
                        </p>
                        <p className="mt-2 text-xs tabular-nums text-slate-500">
                          {alert.sourceName} ·{' '}
                          {formatLocalDateTime(alert.validFromIso, tz, locale)}{' '}
                          – {formatLocalDateTime(alert.validUntilIso, tz, locale)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {alert.officialWarningDisclaimer[locale]}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Hourly Forecast Strip (Next 24 Hours) */}
          {dashboard.hourlyForecast.length > 0 && (
            <div
              data-testid="gc20-hourly-forecast"
              className="rounded-2xl border border-slate-200 bg-white p-6"
            >
              <h2 className="text-base font-bold text-slate-900">
                {t.gc20HourlyForecastTitle}
              </h2>
              <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
                {dashboard.hourlyForecast.slice(0, 24).map((slot) => (
                  <div
                    key={slot.timestampIso}
                    className="flex min-w-[96px] shrink-0 flex-col items-center rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 text-center"
                  >
                    <span className="text-xs font-semibold tabular-nums text-slate-600">
                      {formatLocalTime(slot.timestampIso, tz, locale)}
                    </span>
                    <div className="my-2">
                      <WeatherConditionIcon
                        code={slot.conditionCode}
                        className="h-5 w-5"
                      />
                    </div>
                    <span className="text-sm font-bold tabular-nums text-slate-900">
                      {formatTemp(slot.temperatureC, tempUnit)}
                    </span>
                    <span className="mt-1 text-xs tabular-nums text-sky-700">
                      {slot.expectedPrecipitationMm !== null
                        ? `${slot.expectedPrecipitationMm.toFixed(1)} mm`
                        : '0.0 mm'}
                    </span>
                    {slot.windSpeedKmh !== null && (
                      <span className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                        {formatWind(slot.windSpeedKmh, windUnit)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Secondary Grid: Rainfall Intelligence (Left 6) + Agricultural Insights (Right 6) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Rainfall Intelligence */}
            {dashboard.rainfallIntelligence && (
              <div
                data-testid="gc20-rainfall-intelligence"
                className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    {t.gc20RainfallIntelligenceTitle}
                  </h2>
                  <button
                    type="button"
                    data-testid="gc20-load-historical-btn"
                    disabled={loadingHistorical || !isOnline}
                    onClick={() => void handleLoadHistorical()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>{t.gc20LoadHistoricalButton}</span>
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      {t.gc20TodayRainLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                      {dashboard.rainfallIntelligence.todayExpectedMm.toFixed(1)}{' '}
                      mm
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      {t.gc20Next24hRainLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                      {dashboard.rainfallIntelligence.next24HoursExpectedMm.toFixed(
                        1
                      )}{' '}
                      mm
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">
                      {t.gc20WeeklyRainLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                      {dashboard.rainfallIntelligence.weeklyCumulativeMm.toFixed(
                        1
                      )}{' '}
                      mm
                    </p>
                  </div>
                </div>

                {/* 7-Day Expected Rainfall Bars */}
                <div className="mt-5 space-y-2.5">
                  {dashboard.rainfallIntelligence.dailyBreakdown.map((day) => {
                    const widthPct = Math.min(
                      100,
                      Math.round((day.expectedRainfallMm / maxDailyRainMm) * 100)
                    );
                    return (
                      <div
                        key={day.dateLocal}
                        className="grid grid-cols-12 items-center gap-2 text-xs"
                      >
                        <span className="col-span-4 truncate font-medium text-slate-700">
                          {formatDayLabel(day.dateLocal, locale)}
                        </span>
                        <div className="col-span-5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              day.isHeavyRain ? 'bg-blue-800' : 'bg-sky-600'
                            }`}
                            style={{ width: `${Math.max(widthPct, day.expectedRainfallMm > 0 ? 4 : 0)}%` }}
                          />
                        </div>
                        <span className="col-span-3 text-right font-semibold tabular-nums text-slate-900">
                          {day.expectedRainfallMm.toFixed(1)} mm
                        </span>
                      </div>
                    );
                  })}
                </div>

                {dashboard.rainfallIntelligence.dryPeriodDetected && (
                  <p className="mt-4 text-xs font-semibold text-amber-800">
                    {t.gc20DrySpellLabel}:{' '}
                    {dashboard.rainfallIntelligence.dryPeriodConsecutiveDays}{' '}
                    days (&lt; 1 mm/day)
                  </p>
                )}

                <p className="mt-3 text-xs text-slate-500">
                  {dashboard.rainfallIntelligence.rainProbabilityNote[locale]}
                </p>

                {/* Optional NASA POWER Historical Satellite Comparison */}
                {historicalData && (
                  <div
                    data-testid="gc20-historical-panel"
                    className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <p className="text-xs font-bold text-slate-800">
                      {t.gc20HistoricalTitle}
                    </p>
                    {historicalData.available ? (
                      <div className="mt-2 space-y-1 text-xs text-slate-700">
                        <p className="tabular-nums">
                          {historicalData.periodStart} –{' '}
                          {historicalData.periodEnd}:{' '}
                          <span className="font-bold text-slate-900">
                            {historicalData.periodTotalRainfallMm?.toFixed(1)}{' '}
                            mm
                          </span>{' '}
                          (avg{' '}
                          {historicalData.dailyAverageRainfallMm?.toFixed(1)}{' '}
                          mm/day)
                        </p>
                        {historicalData.sourceAttribution && (
                          <p className="text-[11px] text-slate-500">
                            {historicalData.sourceAttribution}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-slate-600">
                        {historicalData.unavailableReason}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Contextual Agricultural Planning Insights */}
            <div
              data-testid="gc20-agricultural-insights"
              className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6"
            >
              <div className="flex items-center gap-2">
                <Sprout className="h-5 w-5 text-emerald-800" />
                <h2 className="text-base font-bold text-slate-900">
                  {t.gc20AgriculturalInsightsTitle}
                </h2>
              </div>

              {dashboard.agriculturalInsights.length === 0 ? (
                <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  {t.gc20NoInsightsLabel}
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {dashboard.agriculturalInsights.map((insight) => (
                    <article
                      key={insight.ruleId}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <h3 className="text-sm font-bold text-slate-900">
                        {insight.localizedTitle[locale]}
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-700">
                        {insight.localizedGuidance[locale]}
                      </p>
                      <p className="mt-2 text-xs text-slate-500">
                        {insight.disclaimer[locale]}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 7-Day Daily Forecast */}
          {dashboard.dailyForecast.length > 0 && (
            <div
              data-testid="gc20-daily-forecast"
              className="rounded-2xl border border-slate-200 bg-white p-6"
            >
              <h2 className="text-base font-bold text-slate-900">
                {t.gc20DailyForecastTitle}
              </h2>
              <div className="mt-4 divide-y divide-slate-100">
                {dashboard.dailyForecast.map((day) => (
                  <div
                    key={day.dateLocal}
                    className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="flex items-center gap-3 sm:col-span-4">
                      <WeatherConditionIcon
                        code={day.conditionCode}
                        className="h-5 w-5 shrink-0"
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {formatDayLabel(day.dateLocal, locale)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {day.summary[locale]}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs tabular-nums text-slate-600 sm:col-span-4">
                      <span>
                        <Droplets className="mr-1 inline h-3.5 w-3.5 text-sky-700" />
                        {day.expectedRainfallMm.toFixed(1)} mm
                      </span>
                      {day.windSpeedKmh !== null && (
                        <span>
                          <Compass className="mr-1 inline h-3.5 w-3.5 text-slate-500" />
                          {formatWind(day.windSpeedKmh, windUnit)}
                        </span>
                      )}
                      {day.relativeHumidityPct !== null && (
                        <span>{day.relativeHumidityPct}% RH</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:col-span-4 sm:justify-end">
                      <div className="flex items-center gap-2 text-xs tabular-nums text-slate-500">
                        <span title={t.gc20SunriseLabel}>
                          <Sunrise className="mr-0.5 inline h-3.5 w-3.5 text-amber-500" />
                          {formatLocalTime(day.sunriseIso, tz, locale)}
                        </span>
                        <span title={t.gc20SunsetLabel}>
                          <Sunset className="mr-0.5 inline h-3.5 w-3.5 text-orange-500" />
                          {formatLocalTime(day.sunsetIso, tz, locale)}
                        </span>
                      </div>
                      <p className="text-sm font-bold tabular-nums text-slate-900">
                        {formatTemp(day.minTempC, tempUnit)} /{' '}
                        {formatTemp(day.maxTempC, tempUnit)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Provider Attribution & Licence Footer */}
          {dashboard.provider && (
            <footer
              data-testid="gc20-attribution-footer"
              className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 text-xs text-slate-600"
            >
              <p className="font-semibold text-slate-800">
                {t.gc20ProviderAttributionTitle}: {dashboard.provider.providerName}
              </p>
              <p className="mt-1">
                {dashboard.provider.attributionText} ·{' '}
                {dashboard.provider.licenceSummary}
              </p>
            </footer>
          )}
        </>
      ) : null}
    </section>
  );
};
