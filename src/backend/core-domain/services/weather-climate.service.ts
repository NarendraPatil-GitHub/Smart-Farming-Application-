import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import {
  type MultilingualMessage,
  type SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { generateUuidV7 } from '../common/uuidv7.util';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AgriculturalWeatherInsightDto,
  GetWeatherQueryDto,
  HistoricalWeatherComparisonDto,
  NormalizedCurrentWeatherDto,
  NormalizedDailyForecastItemDto,
  NormalizedHourlyForecastItemDto,
  NormalizedWeatherBundle,
  RainfallIntelligenceDto,
  ResolvedFarmWeatherLocationDto,
  TemperatureUnitPreference,
  UpdateWeatherPreferencesRequestDto,
  WeatherAlertEventDto,
  WeatherAlertType,
  WeatherCacheMetadataDto,
  WeatherDashboardResponseDto,
  WeatherEntitlementSummaryDto,
  WeatherLocationPreferenceDto,
  WeatherProviderHealthState,
  WeatherProviderInfoDto,
  WindUnitPreference,
} from '../dto/weather-climate.dto';
import { NotificationsRemindersService } from './notifications-reminders.service';
import { SubscriptionEntitlementService } from './subscription-entitlement.service';
import {
  type ActiveCropContext,
  WeatherAgriculturalAdvisoryService,
} from './weather-agricultural-advisory.service';
import {
  type CachedWeatherSnapshotResult,
  WeatherCacheService,
} from './weather-cache.service';
import {
  WeatherDataNormalizer,
  WeatherDataQualityService,
  WeatherProviderError,
  WeatherProviderRegistry,
  validateAndTruncateCoordinates,
} from './weather-providers';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

type FarmRow = {
  readonly id: string;
  readonly display_alias: string;
  readonly state_code: string | null;
  readonly district_name: string | null;
  readonly village_name: string | null;
  readonly center_latitude: string | number | null;
  readonly center_longitude: string | number | null;
  readonly boundary_geojson: unknown;
};

type PlotRow = {
  readonly id: string;
  readonly farm_id: string;
  readonly land_parcel_id: string | null;
  readonly display_alias: string;
  readonly bbox_min_lon: string | number | null;
  readonly bbox_min_lat: string | number | null;
  readonly bbox_max_lon: string | number | null;
  readonly bbox_max_lat: string | number | null;
  readonly boundary_geojson: unknown;
};

type ParcelRow = {
  readonly id: string;
  readonly farm_id: string;
  readonly bbox_min_lon: string | number | null;
  readonly bbox_min_lat: string | number | null;
  readonly bbox_max_lon: string | number | null;
  readonly bbox_max_lat: string | number | null;
  readonly boundary_geojson: unknown;
};

type LocationPrefRow = {
  readonly default_farm_id: string | null;
  readonly default_plot_id: string | null;
  readonly manual_location_name: string | null;
  readonly manual_latitude: string | number | null;
  readonly manual_longitude: string | number | null;
  readonly timezone: string;
  readonly preferred_temp_unit: TemperatureUnitPreference;
  readonly preferred_wind_unit: WindUnitPreference;
  readonly weather_alerts_enabled: boolean;
  readonly updated_at: Date | string | null;
};

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function extractCoordinatesFromBbox(row: {
  readonly bbox_min_lon: string | number | null;
  readonly bbox_min_lat: string | number | null;
  readonly bbox_max_lon: string | number | null;
  readonly bbox_max_lat: string | number | null;
}): { readonly lat: number; readonly lon: number } | null {
  const minLon = toFiniteNumber(row.bbox_min_lon);
  const minLat = toFiniteNumber(row.bbox_min_lat);
  const maxLon = toFiniteNumber(row.bbox_max_lon);
  const maxLat = toFiniteNumber(row.bbox_max_lat);
  if (
    minLon === null ||
    minLat === null ||
    maxLon === null ||
    maxLat === null
  ) {
    return null;
  }
  const lat = (minLat + maxLat) / 2;
  const lon = (minLon + maxLon) / 2;
  try {
    const clean = validateAndTruncateCoordinates(lat, lon);
    return { lat: clean.lat, lon: clean.lon };
  } catch {
    return null;
  }
}

function extractCentroidFromGeoJson(
  raw: unknown
): { readonly lat: number; readonly lon: number } | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;

  const points: [number, number][] = [];
  const collect = (node: unknown): void => {
    if (!node) return;
    if (Array.isArray(node)) {
      if (
        node.length >= 2 &&
        typeof node[0] === 'number' &&
        typeof node[1] === 'number' &&
        Number.isFinite(node[0]) &&
        Number.isFinite(node[1])
      ) {
        points.push([node[0], node[1]]);
        return;
      }
      for (const child of node) collect(child);
      return;
    }
    if (typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      if (rec.coordinates) collect(rec.coordinates);
      if (rec.geometry) collect(rec.geometry);
      if (Array.isArray(rec.features)) {
        for (const f of rec.features) collect(f);
      }
    }
  };
  collect(obj);
  if (points.length === 0) return null;

  const avgLon = points.reduce((s, p) => s + p[0], 0) / points.length;
  const avgLat = points.reduce((s, p) => s + p[1], 0) / points.length;
  try {
    const clean = validateAndTruncateCoordinates(avgLat, avgLon);
    return { lat: clean.lat, lon: clean.lon };
  } catch {
    return null;
  }
}

function mapWeatherAlertToNotificationType(
  alertType: WeatherAlertType
): InAppNotificationType {
  switch (alertType) {
    case 'HEAVY_RAINFALL':
    case 'FLOOD_WARNING':
      return 'WEATHER_HEAVY_RAIN_ALERT';
    case 'HEATWAVE':
      return 'WEATHER_HEAT_ALERT';
    case 'COLD_WAVE':
      return 'WEATHER_COLD_ALERT';
    case 'STRONG_WIND':
      return 'WEATHER_STRONG_WIND_ALERT';
    case 'THUNDERSTORM':
      return 'WEATHER_SEVERE_STORM_ALERT';
  }
}

function buildProviderErrorMessage(code: string): MultilingualMessage {
  if (code === 'ERR_WEATHER_PROVIDER_RATE_LIMITED') {
    return {
      en: 'Live weather refresh is temporarily rate-limited by the weather service. Showing saved forecast where available; please try again shortly.',
      hi: 'मौसम सेवा द्वारा लाइव अपडेट अस्थायी रूप से सीमित है। उपलब्ध होने पर सहेजा गया पूर्वानुमान दिखाया जा रहा है; कृपया कुछ देर बाद प्रयास करें।',
      mr: 'हवामान सेवेकडून थेट अपडेट तात्पुरते मर्यादित आहे. उपलब्ध असल्यास जतन केलेला अंदाज दाखवला आहे; कृपया थोड्या वेळाने पुन्हा प्रयत्न करा.',
    };
  }
  if (code === 'ERR_WEATHER_PROVIDER_TIMEOUT') {
    return {
      en: 'Weather service took too long to respond. Showing last saved forecast if available.',
      hi: 'मौसम सेवा से उत्तर मिलने में देरी हुई। उपलब्ध होने पर अंतिम सहेजा गया पूर्वानुमान दिखाया जा रहा है।',
      mr: 'हवामान सेवेकडून प्रतिसाद मिळण्यास विलंब झाला. उपलब्ध असल्यास शेवटचा जतन केलेला अंदाज दाखवला जात आहे.',
    };
  }
  if (code === 'ERR_WEATHER_INVALID_RESPONSE') {
    return {
      en: 'Weather provider returned incomplete data that did not pass validation. No values were fabricated.',
      hi: 'मौसम प्रदाता से अधूरा डेटा प्राप्त हुआ जो सत्यापन में सफल नहीं हुआ। कोई भी मान काल्पनिक रूप से नहीं भरा गया है।',
      mr: 'हवामान पुरवठादाराकडून अपूर्ण डेटा प्राप्त झाला जो पडताळणीत पास झाला नाही. कोणतीही काल्पनिक माहिती दाखवलेली नाही.',
    };
  }
  return {
    en: 'Live weather service is currently unavailable. Showing last saved forecast if available; please try refreshing later.',
    hi: 'लाइव मौसम सेवा अभी उपलब्ध नहीं है। उपलब्ध होने पर अंतिम सहेजा गया पूर्वानुमान दिखाया जा रहा है; कृपया बाद में रीफ़्रेश करें।',
    mr: 'थेट हवामान सेवा सध्या उपलब्ध नाही. उपलब्ध असल्यास शेवटचा जतन केलेला अंदाज दाखवला जात आहे; कृपया नंतर रिफ्रेश करा.',
  };
}

@Injectable()
export class WeatherClimateService {
  private readonly providerRegistry: WeatherProviderRegistry;

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(WeatherCacheService)
    private readonly cacheService: WeatherCacheService,
    @Inject(NotificationsRemindersService)
    private readonly notificationsService: NotificationsRemindersService,
    @Inject(SubscriptionEntitlementService)
    private readonly entitlementService: SubscriptionEntitlementService,
    @Optional()
    @Inject(WeatherProviderRegistry)
    providerRegistry?: WeatherProviderRegistry
  ) {
    this.providerRegistry = providerRegistry ?? new WeatherProviderRegistry();
  }

  public getProviderRegistry(): WeatherProviderRegistry {
    return this.providerRegistry;
  }

  private async verifyActiveTenantMembershipInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<void> {
    const res = await tx.query<{
      readonly account_lifecycle_status: string;
      readonly tenant_status: string;
      readonly membership_status: string | null;
    }>(
      `SELECT u.account_lifecycle_status, t.status AS tenant_status, tm.status AS membership_status
       FROM public.user_accounts u
       INNER JOIN public.tenants t ON t.id = u.tenant_id
       LEFT JOIN public.tenant_memberships tm
         ON tm.tenant_id = u.tenant_id AND tm.user_id = u.id
       WHERE u.tenant_id = $1::UUID AND u.id = $2::UUID
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (
      !row ||
      row.account_lifecycle_status !== 'ACTIVE' ||
      row.tenant_status !== 'ACTIVE' ||
      (row.membership_status && row.membership_status !== 'ACTIVE')
    ) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_WEATHER_TENANT_FORBIDDEN',
        title: 'Access Denied',
        farmerFriendlyDetail:
          'Your account is not authorised to access weather data for this workspace.',
      });
    }
  }

  private async loadPreferencesInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<WeatherLocationPreferenceDto> {
    const res = await tx.query<LocationPrefRow>(
      `SELECT default_farm_id, default_plot_id, manual_location_name,
              manual_latitude, manual_longitude, timezone,
              preferred_temp_unit, preferred_wind_unit,
              weather_alerts_enabled, updated_at
       FROM public.weather_location_preferences
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (!row) {
      return {
        defaultFarmId: null,
        defaultPlotId: null,
        manualLocationName: null,
        manualLatitude: null,
        manualLongitude: null,
        timezone: DEFAULT_TIMEZONE,
        preferredTempUnit: 'C',
        preferredWindUnit: 'KMH',
        weatherAlertsEnabled: true,
        updatedAtIso: null,
      };
    }
    return {
      defaultFarmId: row.default_farm_id,
      defaultPlotId: row.default_plot_id,
      manualLocationName: row.manual_location_name,
      manualLatitude: toFiniteNumber(row.manual_latitude),
      manualLongitude: toFiniteNumber(row.manual_longitude),
      timezone: row.timezone || DEFAULT_TIMEZONE,
      preferredTempUnit: row.preferred_temp_unit === 'F' ? 'F' : 'C',
      preferredWindUnit: row.preferred_wind_unit === 'MS' ? 'MS' : 'KMH',
      weatherAlertsEnabled: Boolean(row.weather_alerts_enabled),
      updatedAtIso: toIsoOrNull(row.updated_at),
    };
  }

  private async resolveLocationInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    query: GetWeatherQueryDto,
    prefs: WeatherLocationPreferenceDto
  ): Promise<{
    readonly location: ResolvedFarmWeatherLocationDto;
    readonly availableFarms: WeatherDashboardResponseDto['availableFarms'];
    readonly availablePlots: WeatherDashboardResponseDto['availablePlots'];
    readonly activeCrops: readonly ActiveCropContext[];
  }> {
    if (query.farmId && !UUID_REGEX.test(query.farmId)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_WEATHER_INVALID_FARM_ID',
        title: 'Invalid Farm Selection',
        farmerFriendlyDetail: 'Please choose a valid farm to view weather.',
      });
    }
    if (query.plotId && !UUID_REGEX.test(query.plotId)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_WEATHER_INVALID_PLOT_ID',
        title: 'Invalid Plot Selection',
        farmerFriendlyDetail: 'Please choose a valid plot to view weather.',
      });
    }

    const farmsRes = await tx.query<FarmRow>(
      `SELECT id, display_alias, state_code, district_name, village_name,
              center_latitude, center_longitude, boundary_geojson
       FROM public.farms
       WHERE tenant_id = $1::UUID AND farm_status <> 'ARCHIVED'
       ORDER BY created_at ASC`,
      [actor.tenantId]
    );
    const plotsRes = await tx.query<PlotRow>(
      `SELECT id, farm_id, land_parcel_id, display_alias,
              bbox_min_lon, bbox_min_lat, bbox_max_lon, bbox_max_lat, boundary_geojson
       FROM public.plots
       WHERE tenant_id = $1::UUID AND plot_status <> 'ARCHIVED'
       ORDER BY created_at ASC`,
      [actor.tenantId]
    );
    const parcelsRes = await tx.query<ParcelRow>(
      `SELECT id, farm_id, bbox_min_lon, bbox_min_lat, bbox_max_lon, bbox_max_lat, boundary_geojson
       FROM public.land_parcels
       WHERE tenant_id = $1::UUID AND lifecycle_status <> 'ARCHIVED'`,
      [actor.tenantId]
    );

    const farms = farmsRes.rows;
    const plots = plotsRes.rows;
    const parcels = parcelsRes.rows;

    const farmById = new Map(farms.map((f) => [f.id, f]));
    const plotById = new Map(plots.map((p) => [p.id, p]));
    const parcelById = new Map(parcels.map((lp) => [lp.id, lp]));

    // Explicit farm/plot ownership check (strict tenant isolation — never expose cross-tenant IDs)
    if (query.farmId && !farmById.has(query.farmId)) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_WEATHER_FARM_NOT_FOUND',
        title: 'Farm Not Found',
        farmerFriendlyDetail:
          'The selected farm was not found in your workspace.',
      });
    }
    if (query.plotId) {
      const requestedPlot = plotById.get(query.plotId);
      if (!requestedPlot) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_WEATHER_PLOT_NOT_FOUND',
          title: 'Plot Not Found',
          farmerFriendlyDetail:
            'The selected plot was not found in your workspace.',
        });
      }
      if (query.farmId && requestedPlot.farm_id !== query.farmId) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_WEATHER_PLOT_FARM_MISMATCH',
          title: 'Plot Does Not Belong to Selected Farm',
          farmerFriendlyDetail:
            'Please choose a plot belonging to the selected farm.',
        });
      }
    }

    const extractFarmCoords = (
      farm: FarmRow
    ): {
      readonly lat: number;
      readonly lon: number;
      readonly status: 'EXACT_FARM' | 'DERIVED_BOUNDARY_CENTROID';
    } | null => {
      const cLat = toFiniteNumber(farm.center_latitude);
      const cLon = toFiniteNumber(farm.center_longitude);
      if (cLat !== null && cLon !== null) {
        try {
          const clean = validateAndTruncateCoordinates(cLat, cLon);
          return { lat: clean.lat, lon: clean.lon, status: 'EXACT_FARM' };
        } catch {
          // Invalid center coords fall through to geometry check
        }
      }
      const fromGeo = extractCentroidFromGeoJson(farm.boundary_geojson);
      if (fromGeo) {
        return { ...fromGeo, status: 'DERIVED_BOUNDARY_CENTROID' };
      }
      const childPlot = plots.find((p) => p.farm_id === farm.id);
      if (childPlot) {
        const fromPlot =
          extractCoordinatesFromBbox(childPlot) ??
          extractCentroidFromGeoJson(childPlot.boundary_geojson);
        if (fromPlot) {
          return { ...fromPlot, status: 'DERIVED_BOUNDARY_CENTROID' };
        }
      }
      const childParcel = parcels.find((lp) => lp.farm_id === farm.id);
      if (childParcel) {
        const fromParcel =
          extractCoordinatesFromBbox(childParcel) ??
          extractCentroidFromGeoJson(childParcel.boundary_geojson);
        if (fromParcel) {
          return { ...fromParcel, status: 'DERIVED_BOUNDARY_CENTROID' };
        }
      }
      return null;
    };

    const availableFarms = farms.map((f) => ({
      farmId: f.id,
      farmName: f.display_alias,
      districtName: f.district_name ?? '',
      villageName: f.village_name ?? '',
      hasCoordinates: extractFarmCoords(f) !== null,
    }));

    const availablePlots = plots.map((p) => ({
      plotId: p.id,
      farmId: p.farm_id,
      plotName: p.display_alias,
      hasCoordinates:
        extractCoordinatesFromBbox(p) !== null ||
        extractCentroidFromGeoJson(p.boundary_geojson) !== null,
    }));

    const timezone = prefs.timezone || DEFAULT_TIMEZONE;

    // 1. Explicit manual location override requested
    if (query.useManualLocation) {
      if (
        prefs.manualLatitude !== null &&
        prefs.manualLongitude !== null
      ) {
        try {
          const clean = validateAndTruncateCoordinates(
            prefs.manualLatitude,
            prefs.manualLongitude
          );
          const crops = await this.loadActiveCropsInTx(tx, actor.tenantId, null, null);
          return {
            location: {
              farmId: null,
              farmName: null,
              plotId: null,
              plotName: null,
              locationLabel:
                prefs.manualLocationName?.trim() ||
                `${clean.lat.toFixed(4)}°N, ${clean.lon.toFixed(4)}°E`,
              stateCode: null,
              districtName: null,
              villageName: null,
              latitude: clean.lat,
              longitude: clean.lon,
              locationKey: clean.locationKey,
              timezone,
              coordinateStatus: 'MANUAL_OVERRIDE',
              accuracyWarning: null,
              coordinateCorrectionRequired: false,
            },
            availableFarms,
            availablePlots,
            activeCrops: crops,
          };
        } catch {
          // Falls through to MISSING below
        }
      }
      return {
        location: {
          farmId: null,
          farmName: null,
          plotId: null,
          plotName: null,
          locationLabel: prefs.manualLocationName?.trim() || 'Manual location not set',
          stateCode: null,
          districtName: null,
          villageName: null,
          latitude: null,
          longitude: null,
          locationKey: null,
          timezone,
          coordinateStatus: 'MISSING',
          accuracyWarning: {
            en: 'Please enter valid latitude and longitude coordinates to view weather for a manual location.',
            hi: 'मैन्युअल स्थान का मौसम देखने के लिए कृपया मान्य अक्षांश और देशांतर दर्ज करें।',
            mr: 'मॅन्युअल ठिकाणाचे हवामान पाहण्यासाठी कृपया वैध अक्षांश व रेखांश प्रविष्ट करा.',
          },
          coordinateCorrectionRequired: true,
        },
        availableFarms,
        availablePlots,
        activeCrops: [],
      };
    }

    // Determine target plot / farm (query param -> saved default -> first farm -> manual saved fallback)
    const selectedPlotId =
      query.plotId ??
      (!query.farmId && prefs.defaultPlotId && plotById.has(prefs.defaultPlotId)
        ? prefs.defaultPlotId
        : null);
    const selectedPlot = selectedPlotId ? plotById.get(selectedPlotId) ?? null : null;

    const selectedFarmId =
      query.farmId ??
      selectedPlot?.farm_id ??
      (prefs.defaultFarmId && farmById.has(prefs.defaultFarmId)
        ? prefs.defaultFarmId
        : null) ??
      farms[0]?.id ??
      null;
    const selectedFarm = selectedFarmId ? farmById.get(selectedFarmId) ?? null : null;

    // 2. Plot-level resolution
    if (selectedPlot && selectedFarm) {
      const plotCoords =
        extractCoordinatesFromBbox(selectedPlot) ??
        extractCentroidFromGeoJson(selectedPlot.boundary_geojson);
      const crops = await this.loadActiveCropsInTx(
        tx,
        actor.tenantId,
        selectedFarm.id,
        selectedPlot.id
      );
      if (plotCoords) {
        const clean = validateAndTruncateCoordinates(plotCoords.lat, plotCoords.lon);
        return {
          location: {
            farmId: selectedFarm.id,
            farmName: selectedFarm.display_alias,
            plotId: selectedPlot.id,
            plotName: selectedPlot.display_alias,
            locationLabel: `${selectedPlot.display_alias} · ${selectedFarm.display_alias}`,
            stateCode: selectedFarm.state_code,
            districtName: selectedFarm.district_name,
            villageName: selectedFarm.village_name,
            latitude: clean.lat,
            longitude: clean.lon,
            locationKey: clean.locationKey,
            timezone,
            coordinateStatus: 'EXACT_PLOT',
            accuracyWarning: null,
            coordinateCorrectionRequired: false,
          },
          availableFarms,
          availablePlots,
          activeCrops: crops,
        };
      }

      // Fallback to parent parcel or farm coordinates with explicit precision warning
      const parentParcel = selectedPlot.land_parcel_id
        ? parcelById.get(selectedPlot.land_parcel_id)
        : undefined;
      const parcelCoords = parentParcel
        ? extractCoordinatesFromBbox(parentParcel) ??
          extractCentroidFromGeoJson(parentParcel.boundary_geojson)
        : null;
      const farmCoords = extractFarmCoords(selectedFarm);
      const fallback = parcelCoords ?? farmCoords;
      if (fallback) {
        const clean = validateAndTruncateCoordinates(fallback.lat, fallback.lon);
        return {
          location: {
            farmId: selectedFarm.id,
            farmName: selectedFarm.display_alias,
            plotId: selectedPlot.id,
            plotName: selectedPlot.display_alias,
            locationLabel: `${selectedPlot.display_alias} · ${selectedFarm.display_alias}`,
            stateCode: selectedFarm.state_code,
            districtName: selectedFarm.district_name,
            villageName: selectedFarm.village_name,
            latitude: clean.lat,
            longitude: clean.lon,
            locationKey: clean.locationKey,
            timezone,
            coordinateStatus: 'IMPRECISE',
            accuracyWarning: {
              en: 'Plot boundary coordinates are unavailable; showing weather for the parent farm location. Add plot coordinates for higher accuracy.',
              hi: 'प्लॉट के निर्देशांक उपलब्ध नहीं हैं; मुख्य खेत के स्थान का मौसम दिखाया जा रहा है। अधिक सटीकता के लिए प्लॉट स्थान जोड़ें।',
              mr: 'प्लॉटचे निर्देशांक उपलब्ध नाहीत; मुख्य शेताच्या ठिकाणाचे हवामान दाखवले जात आहे. अधिक अचूकतेसाठी प्लॉटचे स्थान जोडा.',
            },
            coordinateCorrectionRequired: false,
          },
          availableFarms,
          availablePlots,
          activeCrops: crops,
        };
      }
    }

    // 3. Farm-level resolution
    if (selectedFarm) {
      const crops = await this.loadActiveCropsInTx(
        tx,
        actor.tenantId,
        selectedFarm.id,
        null
      );
      const farmCoords = extractFarmCoords(selectedFarm);
      const placeParts = [
        selectedFarm.display_alias,
        selectedFarm.village_name,
        selectedFarm.district_name,
      ].filter((s): s is string => Boolean(s && s.trim()));
      const label = placeParts.join(' · ') || selectedFarm.display_alias;

      if (farmCoords) {
        const clean = validateAndTruncateCoordinates(farmCoords.lat, farmCoords.lon);
        return {
          location: {
            farmId: selectedFarm.id,
            farmName: selectedFarm.display_alias,
            plotId: null,
            plotName: null,
            locationLabel: label,
            stateCode: selectedFarm.state_code,
            districtName: selectedFarm.district_name,
            villageName: selectedFarm.village_name,
            latitude: clean.lat,
            longitude: clean.lon,
            locationKey: clean.locationKey,
            timezone,
            coordinateStatus: farmCoords.status,
            accuracyWarning: null,
            coordinateCorrectionRequired: false,
          },
          availableFarms,
          availablePlots,
          activeCrops: crops,
        };
      }

      // Farm exists but has MISSING / INVALID coordinates — NEVER silently substitute unrelated coordinates!
      return {
        location: {
          farmId: selectedFarm.id,
          farmName: selectedFarm.display_alias,
          plotId: selectedPlot?.id ?? null,
          plotName: selectedPlot?.display_alias ?? null,
          locationLabel: label,
          stateCode: selectedFarm.state_code,
          districtName: selectedFarm.district_name,
          villageName: selectedFarm.village_name,
          latitude: null,
          longitude: null,
          locationKey: null,
          timezone,
          coordinateStatus: 'MISSING',
          accuracyWarning: {
            en: `Valid GPS coordinates are missing for "${selectedFarm.display_alias}". Update your farm location or set a manual weather location to load verified weather.`,
            hi: `"${selectedFarm.display_alias}" के लिए मान्य GPS निर्देशांक उपलब्ध नहीं हैं। सत्यापित मौसम देखने के लिए खेत का स्थान अपडेट करें या मैन्युअल स्थान सेट करें।`,
            mr: `"${selectedFarm.display_alias}" साठी वैध GPS निर्देशांक उपलब्ध नाहीत. प्रमाणित हवामान पाहण्यासाठी शेताचे स्थान अपडेट करा किंवा मॅन्युअल ठिकाण सेट करा.`,
          },
          coordinateCorrectionRequired: true,
        },
        availableFarms,
        availablePlots,
        activeCrops: crops,
      };
    }

    // 4. No farm registered — use explicitly saved manual location if present
    if (prefs.manualLatitude !== null && prefs.manualLongitude !== null) {
      try {
        const clean = validateAndTruncateCoordinates(
          prefs.manualLatitude,
          prefs.manualLongitude
        );
        return {
          location: {
            farmId: null,
            farmName: null,
            plotId: null,
            plotName: null,
            locationLabel:
              prefs.manualLocationName?.trim() ||
              `${clean.lat.toFixed(4)}°N, ${clean.lon.toFixed(4)}°E`,
            stateCode: null,
            districtName: null,
            villageName: null,
            latitude: clean.lat,
            longitude: clean.lon,
            locationKey: clean.locationKey,
            timezone,
            coordinateStatus: 'MANUAL_OVERRIDE',
            accuracyWarning: null,
            coordinateCorrectionRequired: false,
          },
          availableFarms,
          availablePlots,
          activeCrops: [],
        };
      } catch {
        // Fall through to MISSING
      }
    }

    // 5. No farms and no manual coordinates — prompt farmer to add a farm or manual location
    return {
      location: {
        farmId: null,
        farmName: null,
        plotId: null,
        plotName: null,
        locationLabel: 'No farm location configured',
        stateCode: null,
        districtName: null,
        villageName: null,
        latitude: null,
        longitude: null,
        locationKey: null,
        timezone,
        coordinateStatus: 'MISSING',
        accuracyWarning: {
          en: 'Add a farm with GPS coordinates or enter a manual location to view weather and climate intelligence.',
          hi: 'मौसम और जलवायु जानकारी देखने के लिए GPS निर्देशांक वाला खेत जोड़ें या मैन्युअल स्थान दर्ज करें।',
          mr: 'हवामान व हवामानशास्त्रीय माहिती पाहण्यासाठी GPS निर्देशांकासह शेत जोडा किंवा मॅन्युअल ठिकाण प्रविष्ट करा.',
        },
        coordinateCorrectionRequired: true,
      },
      availableFarms,
      availablePlots,
      activeCrops: [],
    };
  }

  private async loadActiveCropsInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    farmId: string | null,
    plotId: string | null
  ): Promise<readonly ActiveCropContext[]> {
    const res = await tx.query<{
      readonly id: string;
      readonly crop_name: string;
      readonly lifecycle_status: string;
      readonly plot_id: string | null;
    }>(
      plotId
        ? `SELECT id, crop_name, lifecycle_status, plot_id
           FROM public.crop_cycles
           WHERE tenant_id = $1::UUID
             AND plot_id = $2::UUID
             AND lifecycle_status NOT IN ('COMPLETED', 'HARVESTED', 'CANCELLED', 'FAILED', 'ARCHIVED')
           ORDER BY updated_at DESC
           LIMIT 10`
        : farmId
          ? `SELECT id, crop_name, lifecycle_status, plot_id
             FROM public.crop_cycles
             WHERE tenant_id = $1::UUID
               AND farm_id = $2::UUID
               AND lifecycle_status NOT IN ('COMPLETED', 'HARVESTED', 'CANCELLED', 'FAILED', 'ARCHIVED')
             ORDER BY updated_at DESC
             LIMIT 10`
          : `SELECT id, crop_name, lifecycle_status, plot_id
             FROM public.crop_cycles
             WHERE tenant_id = $1::UUID
               AND lifecycle_status NOT IN ('COMPLETED', 'HARVESTED', 'CANCELLED', 'FAILED', 'ARCHIVED')
             ORDER BY updated_at DESC
             LIMIT 10`,
      plotId ? [tenantId, plotId] : farmId ? [tenantId, farmId] : [tenantId]
    );

    return res.rows.map((r) => ({
      cropCycleId: r.id,
      cropName: r.crop_name,
      lifecycleStatus: r.lifecycle_status,
      plotId: r.plot_id,
    }));
  }

  private async persistAlertsAndNotifyInTx(
    tx: TenantTransactionClient,
    params: {
      readonly actor: RequestActorContext;
      readonly location: ResolvedFarmWeatherLocationDto;
      readonly alerts: readonly WeatherAlertEventDto[];
      readonly weatherAlertsEnabled: boolean;
      readonly isStale: boolean;
    }
  ): Promise<readonly WeatherAlertEventDto[]> {
    const { actor, location, alerts, weatherAlertsEnabled, isStale } = params;
    if (!location.locationKey || alerts.length === 0) {
      return alerts;
    }

    const persistedAlerts: WeatherAlertEventDto[] = [];
    for (const alert of alerts) {
      const upsertRes = await tx.query<{
        readonly id: string;
        readonly notification_dispatched: boolean;
      }>(
        `INSERT INTO public.weather_alert_events (
           id, tenant_id, farm_id, plot_id, location_key,
           alert_type, severity, source_kind, source_name, provider_id,
           dedup_key,
           title_en, title_hi, title_mr,
           summary_en, summary_hi, summary_mr,
           issued_at, valid_from, valid_until,
           metrics_json, notification_dispatched, created_at, updated_at
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5,
           $6, $7, $8, $9, $10,
           $11,
           $12, $13, $14,
           $15, $16, $17,
           $18::TIMESTAMPTZ, $19::TIMESTAMPTZ, $20::TIMESTAMPTZ,
           $21::JSONB, FALSE, clock_timestamp(), clock_timestamp()
         )
         ON CONFLICT (tenant_id, dedup_key)
         DO UPDATE SET
           severity = EXCLUDED.severity,
           valid_until = EXCLUDED.valid_until,
           metrics_json = EXCLUDED.metrics_json,
           updated_at = clock_timestamp()
         RETURNING id, notification_dispatched`,
        [
          generateUuidV7(),
          actor.tenantId,
          location.farmId,
          location.plotId,
          location.locationKey,
          alert.alertType,
          alert.severity,
          alert.sourceKind,
          alert.sourceName.slice(0, 120),
          alert.providerId.slice(0, 48),
          alert.dedupKey.slice(0, 180),
          alert.localizedTitle.en.slice(0, 200),
          alert.localizedTitle.hi.slice(0, 200),
          alert.localizedTitle.mr.slice(0, 200),
          alert.localizedSummary.en,
          alert.localizedSummary.hi,
          alert.localizedSummary.mr,
          alert.issuedAtIso,
          alert.validFromIso,
          alert.validUntilIso,
          JSON.stringify(alert.metrics ?? {}),
        ]
      );

      const alertRow = upsertRes.rows[0];
      persistedAlerts.push({ ...alert, id: alertRow?.id });

      // Dispatch deduplicated GC-19 in-app notification when fresh & enabled
      const shouldDispatch =
        alertRow &&
        !alertRow.notification_dispatched &&
        !isStale &&
        (weatherAlertsEnabled ||
          (alert.sourceKind === 'AUTHORITATIVE_GOV_ALERT' &&
            alert.severity === 'EXTREME'));

      if (shouldDispatch) {
        try {
          const notifType = mapWeatherAlertToNotificationType(alert.alertType);
          const priority =
            alert.severity === 'EXTREME'
              ? 'URGENT'
              : alert.severity === 'WARNING'
                ? 'HIGH'
                : 'NORMAL';
          const emitted =
            await this.notificationsService.emitBusinessEventNotificationInTx(
              tx,
              {
                recipientTenantId: actor.tenantId,
                recipientUserId: actor.userId,
                recipientRole: 'FARMER',
                notificationType: notifType,
                category: 'WEATHER_CLIMATE_ALERT',
                priority,
                entityType: 'WEATHER_ALERT',
                entityId: alertRow.id,
                sourceEventType: `GC20_${alert.alertType}`,
                titleKey: `gc20.weather.${alert.alertType.toLowerCase()}.title`,
                bodyKey: `gc20.weather.${alert.alertType.toLowerCase()}.body`,
                localizedTitle: alert.localizedTitle,
                localizedBody: alert.localizedSummary,
                previewText: (
                  alert.localizedSummary[actor.locale] ??
                  alert.localizedSummary.en
                ).slice(0, 240),
                dedupKey: alert.dedupKey.slice(0, 160),
                farmId: location.farmId,
                plotId: location.plotId,
                actionUrl: '/weather',
                payload: {
                  alertId: alertRow.id,
                  alertType: alert.alertType,
                  severity: alert.severity,
                  sourceKind: alert.sourceKind,
                  sourceName: alert.sourceName,
                  locationLabel: location.locationLabel,
                },
              }
            );
          if (emitted.created && emitted.notificationId) {
            await tx.query(
              `UPDATE public.weather_alert_events
               SET notification_dispatched = TRUE,
                   notification_id = $3::UUID,
                   updated_at = clock_timestamp()
               WHERE tenant_id = $1::UUID AND id = $2::UUID`,
              [actor.tenantId, alertRow.id, emitted.notificationId]
            );
          }
        } catch {
          // Non-fatal: weather dashboard must never crash if notification dispatch fails
        }
      }
    }

    return persistedAlerts;
  }

  public async getWeatherDashboard(
    actor: RequestActorContext,
    query: GetWeatherQueryDto = {}
  ): Promise<WeatherDashboardResponseDto> {
    const primaryProvider = this.providerRegistry.getPrimaryForecastProvider();
    const historicalProvider = this.providerRegistry.getHistoricalProvider();

    // Phase 1: Fast tenant-scoped DB lookup (auth, farm/plot resolution, preferences, cache)
    const phase1 = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        await this.verifyActiveTenantMembershipInTx(tx, actor);
        const prefs = await this.loadPreferencesInTx(tx, actor);
        const entitlement =
          await this.entitlementService.getWeatherEntitlementSummaryInTx(
            tx,
            actor.tenantId
          );
        const resolved = await this.resolveLocationInTx(tx, actor, query, prefs);

        let cachedForecast: CachedWeatherSnapshotResult<NormalizedWeatherBundle> | null =
          null;
        if (resolved.location.locationKey) {
          cachedForecast = await this.cacheService.getCachedForecastSnapshotInTx(
            tx,
            {
              tenantId: actor.tenantId,
              locationKey: resolved.location.locationKey,
              providerId: primaryProvider.metadata.providerId,
            }
          );
        }

        // Optional historical comparison cache lookup (last 7 days ending 5 days ago to account for NASA satellite lag)
        let cachedHistorical: CachedWeatherSnapshotResult<HistoricalWeatherComparisonDto> | null =
          null;
        const histRange = this.computeDefaultHistoricalDateRange(7);
        const histCacheKey =
          resolved.location.locationKey && historicalProvider
            ? `${resolved.location.locationKey}:${histRange.startDate}:${histRange.endDate}`
            : null;
        if (query.includeHistorical && histCacheKey && historicalProvider) {
          cachedHistorical =
            await this.cacheService.getCachedHistoricalSnapshotInTx(tx, {
              tenantId: actor.tenantId,
              historicalCacheKey: histCacheKey,
              providerId: historicalProvider.metadata.providerId,
            });
        }

        return {
          prefs,
          entitlement,
          ...resolved,
          cachedForecast,
          cachedHistorical,
          histRange,
          histCacheKey,
        };
      }
    );

    const { location, prefs, entitlement, availableFarms, availablePlots, activeCrops } =
      phase1;

    // Missing or invalid coordinates -> return clean actionable state without fetching or fabricating
    if (
      location.latitude === null ||
      location.longitude === null ||
      !location.locationKey
    ) {
      return {
        locale: actor.locale,
        location,
        availableFarms,
        availablePlots,
        preferences: prefs,
        entitlement,
        provider: null,
        cache: {
          cacheHit: false,
          servedFromStaleFallback: false,
          isStale: false,
          dataQualityStatus: 'VERIFIED',
          retrievedAtIso: null,
          forecastIssuedAtIso: null,
          expiresAtIso: null,
          staleWarning: null,
        },
        currentWeather: null,
        hourlyForecast: [],
        dailyForecast: [],
        rainfallIntelligence: null,
        alerts: [],
        agriculturalInsights: [],
        providerError: null,
      };
    }

    // Phase 2: External provider fetch (ONLY outside DB transaction, ONLY on cache miss or forceRefresh)
    let activeBundle: NormalizedWeatherBundle | null = null;
    let authoritativeAlerts: readonly WeatherAlertEventDto[] = [];
    let cacheHit = false;
    let servedFromStaleFallback = false;
    let isStale = false;
    let dataQualityStatus: WeatherCacheMetadataDto['dataQualityStatus'] = 'VERIFIED';
    let staleWarning: MultilingualMessage | null = null;
    let expiresAtIso: string | null = null;
    let providerHealth: WeatherProviderHealthState = 'HEALTHY';
    let providerError: WeatherDashboardResponseDto['providerError'] = null;
    let fetchedFreshFromProvider = false;
    let providerFailureRecord: {
      readonly code: string;
      readonly summary: string;
      readonly retryAfterSeconds: number | null;
    } | null = null;

    if (phase1.cachedForecast && phase1.cachedForecast.isFresh && !query.forceRefresh) {
      activeBundle = phase1.cachedForecast.payload;
      cacheHit = true;
      isStale = false;
      dataQualityStatus = phase1.cachedForecast.dataQualityStatus;
      expiresAtIso = phase1.cachedForecast.expiresAtIso;
    } else {
      try {
        const locInput = {
          latitude: location.latitude,
          longitude: location.longitude,
          timezone: location.timezone,
          label: location.locationLabel,
        };
        const fetched = primaryProvider.fetchForecastBundle
          ? await primaryProvider.fetchForecastBundle(locInput, {
              ifModifiedSince: phase1.cachedForecast?.httpLastModified ?? null,
            })
          : await this.assembleBundleFromIndividualMethods(primaryProvider, locInput);

        WeatherDataQualityService.assertValidNormalizedBundle(fetched);
        authoritativeAlerts = await primaryProvider.getWeatherAlerts(locInput);

        // Monotonic guard: do not let an older provider response replace a newer cached snapshot
        if (
          phase1.cachedForecast &&
          !WeatherDataQualityService.shouldReplaceSnapshot(
            phase1.cachedForecast.forecastIssuedAtIso,
            fetched.forecastIssuedAtIso
          )
        ) {
          activeBundle = phase1.cachedForecast.payload;
          cacheHit = true;
          isStale = phase1.cachedForecast.isStale;
          dataQualityStatus = phase1.cachedForecast.dataQualityStatus;
          staleWarning = phase1.cachedForecast.staleWarning;
          expiresAtIso = phase1.cachedForecast.expiresAtIso;
        } else {
          activeBundle = fetched;
          fetchedFreshFromProvider = true;
          const freshness = WeatherDataQualityService.evaluateFreshness({
            retrievedAtIso: fetched.retrievedAtIso,
            forecastIssuedAtIso: fetched.forecastIssuedAtIso,
            expiresAtIso: null,
          });
          isStale = freshness.isStale;
          dataQualityStatus = freshness.dataQualityStatus;
          staleWarning = freshness.staleWarning;
        }
      } catch (err) {
        if (
          err instanceof WeatherProviderError &&
          err.code === 'ERR_WEATHER_NOT_MODIFIED' &&
          phase1.cachedForecast
        ) {
          activeBundle = phase1.cachedForecast.payload;
          cacheHit = true;
          isStale = false;
          dataQualityStatus = phase1.cachedForecast.dataQualityStatus;
          staleWarning = null;
          expiresAtIso = phase1.cachedForecast.expiresAtIso;
          providerHealth = 'HEALTHY';
        } else {
          const code =
            err instanceof WeatherProviderError
              ? err.code
              : 'ERR_WEATHER_PROVIDER_UNAVAILABLE';
          const summary = err instanceof Error ? err.message : String(err);
          const retryAfterSeconds =
            err instanceof WeatherProviderError ? err.retryAfterSeconds : null;

          providerHealth =
            code === 'ERR_WEATHER_PROVIDER_RATE_LIMITED'
              ? 'RATE_LIMITED'
              : code === 'ERR_WEATHER_PROVIDER_TIMEOUT'
                ? 'DEGRADED'
                : 'UNAVAILABLE';
          providerFailureRecord = { code, summary, retryAfterSeconds };
          providerError = {
            code,
            message: buildProviderErrorMessage(code),
          };

          // Graceful fallback to last saved PostgreSQL cache snapshot (never fabricate data!)
          if (phase1.cachedForecast) {
            activeBundle = phase1.cachedForecast.payload;
            cacheHit = true;
            servedFromStaleFallback = true;
            isStale = true;
            dataQualityStatus =
              phase1.cachedForecast.dataQualityStatus === 'STALE'
                ? 'STALE'
                : 'DEGRADED';
            staleWarning = phase1.cachedForecast.staleWarning ?? {
              en: 'Showing last saved weather forecast while live refresh is temporarily unavailable.',
              hi: 'लाइव मौसम अपडेट अस्थायी रूप से अनुपलब्ध है; अंतिम सहेजा गया पूर्वानुमान दिखाया जा रहा है।',
              mr: 'थेट हवामान अपडेट तात्पुरते अनुपलब्ध आहे; शेवटचा जतन केलेला अंदाज दाखवला जात आहे.',
            };
            expiresAtIso = phase1.cachedForecast.expiresAtIso;
          }
        }
      }
    }

    // Optional historical comparison fetch (non-fatal)
    let historicalComparison: HistoricalWeatherComparisonDto | null =
      phase1.cachedHistorical?.payload ?? null;
    let fetchedFreshHistorical = false;
    if (
      query.includeHistorical &&
      historicalProvider?.getHistoricalWeather &&
      (!phase1.cachedHistorical || !phase1.cachedHistorical.isFresh)
    ) {
      try {
        historicalComparison = await historicalProvider.getHistoricalWeather(
          {
            latitude: location.latitude,
            longitude: location.longitude,
            timezone: location.timezone,
          },
          phase1.histRange
        );
        fetchedFreshHistorical = true;
      } catch {
        // Non-fatal: keep cached historical if available, otherwise return unavailable reason
        if (!historicalComparison) {
          historicalComparison = {
            available: false,
            providerId: historicalProvider.metadata.providerId,
            sourceAttribution: historicalProvider.metadata.attributionText,
            licenceSummary: historicalProvider.metadata.licenceSummary,
            periodStart: phase1.histRange.startDate,
            periodEnd: phase1.histRange.endDate,
            periodTotalRainfallMm: null,
            dailyAverageRainfallMm: null,
            dailyRecords: [],
            unavailableReason:
              'Historical rainfall comparison service is temporarily unavailable.',
          };
        }
      }
    }

    // Compute rainfall intelligence, agricultural insights, and weather alerts
    const rainfallIntelligence: RainfallIntelligenceDto | null = activeBundle
      ? WeatherDataNormalizer.buildRainfallIntelligence(
          activeBundle.hourly,
          activeBundle.daily,
          historicalComparison
        )
      : null;

    const agriculturalInsights: readonly AgriculturalWeatherInsightDto[] =
      activeBundle && rainfallIntelligence
        ? WeatherAgriculturalAdvisoryService.generateInsights({
            bundle: activeBundle,
            rainfall: rainfallIntelligence,
            activeCrops,
            locale: actor.locale,
          })
        : [];

    const evaluatedAlerts: readonly WeatherAlertEventDto[] = activeBundle
      ? WeatherAgriculturalAdvisoryService.evaluateAlerts({
          bundle: activeBundle,
          locationKey: location.locationKey,
          locale: actor.locale,
          isStale,
          authoritativeAlerts,
        })
      : [];

    // Phase 3: Persist cache updates, provider status, alerts, and GC-19 notifications
    const phase3 = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        if (fetchedFreshFromProvider && activeBundle) {
          const saved = await this.cacheService.upsertForecastSnapshotInTx(tx, {
            tenantId: actor.tenantId,
            farmId: location.farmId,
            plotId: location.plotId,
            locationKey: location.locationKey!,
            bundle: activeBundle,
          });
          expiresAtIso = saved.expiresAtIso;
          await this.cacheService.recordProviderSuccessInTx(tx, {
            tenantId: actor.tenantId,
            providerId: primaryProvider.metadata.providerId,
            providerName: primaryProvider.metadata.providerName,
          });
        } else if (providerFailureRecord) {
          await this.cacheService.recordProviderFailureInTx(tx, {
            tenantId: actor.tenantId,
            providerId: primaryProvider.metadata.providerId,
            providerName: primaryProvider.metadata.providerName,
            errorCode: providerFailureRecord.code,
            errorSummary: providerFailureRecord.summary,
            retryAfterSeconds: providerFailureRecord.retryAfterSeconds,
          });
        }

        if (
          fetchedFreshHistorical &&
          historicalComparison &&
          historicalProvider &&
          phase1.histCacheKey
        ) {
          await this.cacheService.upsertHistoricalSnapshotInTx(tx, {
            tenantId: actor.tenantId,
            farmId: location.farmId,
            plotId: location.plotId,
            historicalCacheKey: phase1.histCacheKey,
            providerId: historicalProvider.metadata.providerId,
            providerAttribution: historicalProvider.metadata.attributionText,
            latitude: location.latitude!,
            longitude: location.longitude!,
            timezone: location.timezone,
            comparison: historicalComparison,
          });
        }

        const persistedAlerts = await this.persistAlertsAndNotifyInTx(tx, {
          actor,
          location,
          alerts: evaluatedAlerts,
          weatherAlertsEnabled: prefs.weatherAlertsEnabled,
          isStale,
        });

        // Opportunity cleanup of snapshots past 30-day retention window
        await this.cacheService.purgeExpiredRetentionSnapshotsInTx(
          tx,
          actor.tenantId
        );

        return { persistedAlerts };
      }
    );

    return {
      locale: actor.locale,
      location,
      availableFarms,
      availablePlots,
      preferences: prefs,
      entitlement,
      provider: {
        providerId: activeBundle?.providerId ?? primaryProvider.metadata.providerId,
        providerName:
          activeBundle?.providerName ?? primaryProvider.metadata.providerName,
        attributionText:
          activeBundle?.providerAttribution ??
          primaryProvider.metadata.attributionText,
        licenceSummary:
          activeBundle?.licenceSummary ?? primaryProvider.metadata.licenceSummary,
        licenceUrl:
          activeBundle?.licenceUrl ?? primaryProvider.metadata.licenceUrl,
        status: providerHealth,
      },
      cache: {
        cacheHit,
        servedFromStaleFallback,
        isStale,
        dataQualityStatus,
        retrievedAtIso: activeBundle?.retrievedAtIso ?? null,
        forecastIssuedAtIso: activeBundle?.forecastIssuedAtIso ?? null,
        expiresAtIso,
        staleWarning,
      },
      currentWeather: activeBundle?.current ?? null,
      hourlyForecast: activeBundle?.hourly ?? [],
      dailyForecast: activeBundle?.daily ?? [],
      rainfallIntelligence,
      alerts: phase3.persistedAlerts,
      agriculturalInsights,
      providerError,
    };
  }

  private async assembleBundleFromIndividualMethods(
    provider: ReturnType<WeatherProviderRegistry['getPrimaryForecastProvider']>,
    loc: {
      readonly latitude: number;
      readonly longitude: number;
      readonly timezone: string;
      readonly label?: string;
    }
  ): Promise<NormalizedWeatherBundle> {
    const [current, hourly, daily] = await Promise.all([
      provider.getCurrentWeather(loc),
      provider.getHourlyForecast(loc),
      provider.getDailyForecast(loc),
    ]);
    const nowIso = new Date().toISOString();
    return {
      providerId: provider.metadata.providerId,
      providerName: provider.metadata.providerName,
      providerAttribution: provider.metadata.attributionText,
      licenceSummary: provider.metadata.licenceSummary,
      licenceUrl: provider.metadata.licenceUrl,
      latitude: loc.latitude,
      longitude: loc.longitude,
      timezone: loc.timezone,
      dataSourceType: current.dataSourceType,
      forecastIssuedAtIso: current.observationTimestampIso,
      retrievedAtIso: nowIso,
      validUntilIso: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      httpExpiresIso: null,
      httpLastModified: null,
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

  private computeDefaultHistoricalDateRange(days: number): {
    readonly startDate: string;
    readonly endDate: string;
  } {
    // NASA POWER daily precipitation has a ~4-5 day processing lag
    const end = new Date(Date.now() - 5 * 86_400_000);
    const start = new Date(end.getTime() - (Math.max(1, days) - 1) * 86_400_000);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    return { startDate: fmt(start), endDate: fmt(end) };
  }

  public async getCurrentWeather(
    actor: RequestActorContext,
    query: GetWeatherQueryDto = {}
  ): Promise<{
    readonly location: ResolvedFarmWeatherLocationDto;
    readonly currentWeather: NormalizedCurrentWeatherDto | null;
    readonly cache: WeatherCacheMetadataDto;
    readonly provider: WeatherDashboardResponseDto['provider'];
    readonly providerError: WeatherDashboardResponseDto['providerError'];
  }> {
    const dash = await this.getWeatherDashboard(actor, query);
    return {
      location: dash.location,
      currentWeather: dash.currentWeather,
      cache: dash.cache,
      provider: dash.provider,
      providerError: dash.providerError,
    };
  }

  public async getForecast(
    actor: RequestActorContext,
    query: GetWeatherQueryDto = {}
  ): Promise<{
    readonly location: ResolvedFarmWeatherLocationDto;
    readonly hourlyForecast: readonly NormalizedHourlyForecastItemDto[];
    readonly dailyForecast: readonly NormalizedDailyForecastItemDto[];
    readonly rainfallIntelligence: RainfallIntelligenceDto | null;
    readonly cache: WeatherCacheMetadataDto;
    readonly provider: WeatherDashboardResponseDto['provider'];
    readonly providerError: WeatherDashboardResponseDto['providerError'];
  }> {
    const dash = await this.getWeatherDashboard(actor, query);
    return {
      location: dash.location,
      hourlyForecast: dash.hourlyForecast,
      dailyForecast: dash.dailyForecast,
      rainfallIntelligence: dash.rainfallIntelligence,
      cache: dash.cache,
      provider: dash.provider,
      providerError: dash.providerError,
    };
  }

  public async getAlerts(
    actor: RequestActorContext,
    query: GetWeatherQueryDto = {}
  ): Promise<{
    readonly location: ResolvedFarmWeatherLocationDto;
    readonly alerts: readonly WeatherAlertEventDto[];
    readonly agriculturalInsights: readonly AgriculturalWeatherInsightDto[];
    readonly cache: WeatherCacheMetadataDto;
  }> {
    const dash = await this.getWeatherDashboard(actor, query);
    return {
      location: dash.location,
      alerts: dash.alerts,
      agriculturalInsights: dash.agriculturalInsights,
      cache: dash.cache,
    };
  }

  public async getHistoricalWeather(
    actor: RequestActorContext,
    query: GetWeatherQueryDto & {
      readonly startDate?: string;
      readonly endDate?: string;
    } = {}
  ): Promise<{
    readonly location: ResolvedFarmWeatherLocationDto;
    readonly entitlement: WeatherEntitlementSummaryDto;
    readonly historical: HistoricalWeatherComparisonDto;
  }> {
    const historicalProvider = this.providerRegistry.getHistoricalProvider();

    const prep = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembershipInTx(tx, actor);
      const prefs = await this.loadPreferencesInTx(tx, actor);
      const entitlement =
        await this.entitlementService.getWeatherEntitlementSummaryInTx(
          tx,
          actor.tenantId
        );
      const resolved = await this.resolveLocationInTx(tx, actor, query, prefs);

      const defaultRange = this.computeDefaultHistoricalDateRange(7);
      const startDate =
        query.startDate && DATE_YMD_REGEX.test(query.startDate)
          ? query.startDate
          : defaultRange.startDate;
      const endDate =
        query.endDate && DATE_YMD_REGEX.test(query.endDate)
          ? query.endDate
          : defaultRange.endDate;

      const startMs = Date.parse(startDate);
      const endMs = Date.parse(endDate);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_WEATHER_INVALID_DATE_RANGE',
          title: 'Invalid Date Range',
          farmerFriendlyDetail:
            'Please provide valid startDate and endDate (YYYY-MM-DD) with endDate on or after startDate.',
        });
      }
      const spanDays = Math.ceil((endMs - startMs) / 86_400_000) + 1;
      if (spanDays > entitlement.historicalWindowDaysLimit) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_WEATHER_HISTORICAL_RANGE_EXCEEDED',
          title: 'Historical Window Too Large',
          farmerFriendlyDetail: `Historical comparison is limited to ${entitlement.historicalWindowDaysLimit} days per request on your current plan.`,
        });
      }

      const histCacheKey = resolved.location.locationKey
        ? `${resolved.location.locationKey}:${startDate}:${endDate}`
        : null;
      const cached =
        histCacheKey && historicalProvider
          ? await this.cacheService.getCachedHistoricalSnapshotInTx(tx, {
              tenantId: actor.tenantId,
              historicalCacheKey: histCacheKey,
              providerId: historicalProvider.metadata.providerId,
            })
          : null;

      return {
        location: resolved.location,
        entitlement,
        startDate,
        endDate,
        histCacheKey,
        cached,
      };
    });

    if (
      prep.location.latitude === null ||
      prep.location.longitude === null ||
      !prep.histCacheKey
    ) {
      return {
        location: prep.location,
        entitlement: prep.entitlement,
        historical: {
          available: false,
          providerId: historicalProvider?.metadata.providerId ?? null,
          sourceAttribution: historicalProvider?.metadata.attributionText ?? null,
          licenceSummary: historicalProvider?.metadata.licenceSummary ?? null,
          periodStart: prep.startDate,
          periodEnd: prep.endDate,
          periodTotalRainfallMm: null,
          dailyAverageRainfallMm: null,
          dailyRecords: [],
          unavailableReason:
            'Valid farm or manual GPS coordinates are required to load historical rainfall.',
        },
      };
    }

    if (prep.cached && prep.cached.isFresh && !query.forceRefresh) {
      return {
        location: prep.location,
        entitlement: prep.entitlement,
        historical: prep.cached.payload,
      };
    }

    if (!historicalProvider?.getHistoricalWeather) {
      return {
        location: prep.location,
        entitlement: prep.entitlement,
        historical: {
          available: false,
          providerId: null,
          sourceAttribution: null,
          licenceSummary: null,
          periodStart: prep.startDate,
          periodEnd: prep.endDate,
          periodTotalRainfallMm: null,
          dailyAverageRainfallMm: null,
          dailyRecords: [],
          unavailableReason: 'No historical weather provider is configured.',
        },
      };
    }

    try {
      const comparison = await historicalProvider.getHistoricalWeather(
        {
          latitude: prep.location.latitude,
          longitude: prep.location.longitude,
          timezone: prep.location.timezone,
        },
        { startDate: prep.startDate, endDate: prep.endDate }
      );
      await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        await this.cacheService.upsertHistoricalSnapshotInTx(tx, {
          tenantId: actor.tenantId,
          farmId: prep.location.farmId,
          plotId: prep.location.plotId,
          historicalCacheKey: prep.histCacheKey!,
          providerId: historicalProvider.metadata.providerId,
          providerAttribution: historicalProvider.metadata.attributionText,
          latitude: prep.location.latitude!,
          longitude: prep.location.longitude!,
          timezone: prep.location.timezone,
          comparison,
        });
        await this.cacheService.recordProviderSuccessInTx(tx, {
          tenantId: actor.tenantId,
          providerId: historicalProvider.metadata.providerId,
          providerName: historicalProvider.metadata.providerName,
        });
      });
      return {
        location: prep.location,
        entitlement: prep.entitlement,
        historical: comparison,
      };
    } catch (err) {
      const code =
        err instanceof WeatherProviderError
          ? err.code
          : 'ERR_WEATHER_PROVIDER_UNAVAILABLE';
      await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        await this.cacheService.recordProviderFailureInTx(tx, {
          tenantId: actor.tenantId,
          providerId: historicalProvider.metadata.providerId,
          providerName: historicalProvider.metadata.providerName,
          errorCode: code,
          errorSummary: err instanceof Error ? err.message : String(err),
        });
      });
      if (prep.cached) {
        return {
          location: prep.location,
          entitlement: prep.entitlement,
          historical: prep.cached.payload,
        };
      }
      return {
        location: prep.location,
        entitlement: prep.entitlement,
        historical: {
          available: false,
          providerId: historicalProvider.metadata.providerId,
          sourceAttribution: historicalProvider.metadata.attributionText,
          licenceSummary: historicalProvider.metadata.licenceSummary,
          periodStart: prep.startDate,
          periodEnd: prep.endDate,
          periodTotalRainfallMm: null,
          dailyAverageRainfallMm: null,
          dailyRecords: [],
          unavailableReason:
            'Historical rainfall data could not be retrieved right now. Please try again later.',
        },
      };
    }
  }

  public async getLocationPreferences(
    actor: RequestActorContext
  ): Promise<WeatherLocationPreferenceDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembershipInTx(tx, actor);
      return this.loadPreferencesInTx(tx, actor);
    });
  }

  public async updateLocationPreferences(
    actor: RequestActorContext,
    dto: UpdateWeatherPreferencesRequestDto
  ): Promise<WeatherLocationPreferenceDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActiveTenantMembershipInTx(tx, actor);
      const current = await this.loadPreferencesInTx(tx, actor);

      let defaultFarmId =
        dto.defaultFarmId !== undefined ? dto.defaultFarmId : current.defaultFarmId;
      let defaultPlotId =
        dto.defaultPlotId !== undefined ? dto.defaultPlotId : current.defaultPlotId;

      if (defaultFarmId !== null) {
        if (!UUID_REGEX.test(defaultFarmId)) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_WEATHER_INVALID_FARM_ID',
            title: 'Invalid Farm Selection',
            farmerFriendlyDetail: 'Default farm ID must be a valid UUID.',
          });
        }
        const fRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.farms
           WHERE tenant_id = $1::UUID AND id = $2::UUID AND farm_status <> 'ARCHIVED'
           LIMIT 1`,
          [actor.tenantId, defaultFarmId]
        );
        if (fRes.rows.length === 0) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_WEATHER_FARM_NOT_FOUND',
            title: 'Farm Not Found',
            farmerFriendlyDetail: 'The selected farm does not belong to your account.',
          });
        }
      }

      if (defaultPlotId !== null) {
        if (!UUID_REGEX.test(defaultPlotId)) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_WEATHER_INVALID_PLOT_ID',
            title: 'Invalid Plot Selection',
            farmerFriendlyDetail: 'Default plot ID must be a valid UUID.',
          });
        }
        const pRes = await tx.query<{ id: string; farm_id: string }>(
          `SELECT id, farm_id FROM public.plots
           WHERE tenant_id = $1::UUID AND id = $2::UUID AND plot_status <> 'ARCHIVED'
           LIMIT 1`,
          [actor.tenantId, defaultPlotId]
        );
        if (pRes.rows.length === 0) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_WEATHER_PLOT_NOT_FOUND',
            title: 'Plot Not Found',
            farmerFriendlyDetail: 'The selected plot does not belong to your account.',
          });
        }
        defaultFarmId = pRes.rows[0].farm_id;
      }

      const manualLat =
        dto.manualLatitude !== undefined ? dto.manualLatitude : current.manualLatitude;
      const manualLon =
        dto.manualLongitude !== undefined
          ? dto.manualLongitude
          : current.manualLongitude;

      let validatedLat: number | null = null;
      let validatedLon: number | null = null;
      if (manualLat !== null || manualLon !== null) {
        if (manualLat === null || manualLon === null) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_WEATHER_INVALID_COORDINATES',
            title: 'Incomplete Coordinates',
            farmerFriendlyDetail:
              'Please provide both latitude and longitude for a manual weather location.',
          });
        }
        try {
          const clean = validateAndTruncateCoordinates(manualLat, manualLon);
          validatedLat = clean.lat;
          validatedLon = clean.lon;
        } catch (err) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_WEATHER_INVALID_COORDINATES',
            title: 'Invalid Coordinates',
            farmerFriendlyDetail:
              err instanceof Error
                ? err.message
                : 'Latitude must be between -90 and 90 and longitude between -180 and 180.',
          });
        }
      }

      const manualLocationName =
        dto.manualLocationName !== undefined
          ? dto.manualLocationName?.trim().slice(0, 160) || null
          : current.manualLocationName;
      const timezone = dto.timezone?.trim().slice(0, 64) || current.timezone || DEFAULT_TIMEZONE;
      const preferredTempUnit: TemperatureUnitPreference =
        dto.preferredTempUnit === 'F'
          ? 'F'
          : dto.preferredTempUnit === 'C'
            ? 'C'
            : current.preferredTempUnit;
      const preferredWindUnit: WindUnitPreference =
        dto.preferredWindUnit === 'MS'
          ? 'MS'
          : dto.preferredWindUnit === 'KMH'
            ? 'KMH'
            : current.preferredWindUnit;
      const weatherAlertsEnabled =
        typeof dto.weatherAlertsEnabled === 'boolean'
          ? dto.weatherAlertsEnabled
          : current.weatherAlertsEnabled;

      await tx.query(
        `INSERT INTO public.weather_location_preferences (
           id, tenant_id, user_id, default_farm_id, default_plot_id,
           manual_location_name, manual_latitude, manual_longitude,
           timezone, preferred_temp_unit, preferred_wind_unit,
           weather_alerts_enabled, created_at, updated_at
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID,
           $6, $7, $8,
           $9, $10, $11,
           $12, clock_timestamp(), clock_timestamp()
         )
         ON CONFLICT (tenant_id, user_id)
         DO UPDATE SET
           default_farm_id = EXCLUDED.default_farm_id,
           default_plot_id = EXCLUDED.default_plot_id,
           manual_location_name = EXCLUDED.manual_location_name,
           manual_latitude = EXCLUDED.manual_latitude,
           manual_longitude = EXCLUDED.manual_longitude,
           timezone = EXCLUDED.timezone,
           preferred_temp_unit = EXCLUDED.preferred_temp_unit,
           preferred_wind_unit = EXCLUDED.preferred_wind_unit,
           weather_alerts_enabled = EXCLUDED.weather_alerts_enabled,
           updated_at = clock_timestamp()`,
        [
          generateUuidV7(),
          actor.tenantId,
          actor.userId,
          defaultFarmId,
          defaultPlotId,
          manualLocationName,
          validatedLat,
          validatedLon,
          timezone,
          preferredTempUnit,
          preferredWindUnit,
          weatherAlertsEnabled,
        ]
      );

      return this.loadPreferencesInTx(tx, actor);
    });
  }

  public async listProviders(
    actor: RequestActorContext
  ): Promise<readonly WeatherProviderInfoDto[]> {
    const persisted = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        await this.verifyActiveTenantMembershipInTx(tx, actor);
        return this.cacheService.listProviderStatusesInTx(tx, actor.tenantId);
      }
    );
    const statusById = new Map(persisted.map((row) => [row.provider_id, row]));

    return this.providerRegistry.listProviders().map((p) => {
      const st = statusById.get(p.metadata.providerId);
      return {
        providerId: p.metadata.providerId,
        providerName: p.metadata.providerName,
        role: p.metadata.role,
        commercialUsePermitted: p.metadata.commercialUsePermitted,
        paidSubscriptionRequired: p.metadata.paidSubscriptionRequired,
        licenceSummary: p.metadata.licenceSummary,
        attributionText: p.metadata.attributionText,
        status: st?.status ?? 'HEALTHY',
        lastSuccessAtIso: toIsoOrNull(st?.last_success_at),
        lastFailureAtIso: toIsoOrNull(st?.last_failure_at),
        lastErrorCode: st?.last_error_code ?? null,
      };
    });
  }
}
