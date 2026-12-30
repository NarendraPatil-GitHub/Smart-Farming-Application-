import type {
  MultilingualMessage,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import type {
  AgriculturalWeatherInsightDto,
  NormalizedWeatherBundle,
  RainfallIntelligenceDto,
  WeatherAlertEventDto,
} from '../dto/weather-climate.dto';

// ============================================================================
// GC-20: Rules-Based Agricultural Weather Intelligence & Threshold Alert Engine
// ============================================================================
// Strict Safeguards (Section 7 & 2.E):
//   - Never automatically creates or modifies farming activities.
//   - Never operates irrigation equipment.
//   - Never prescribes fertiliser or pesticide quantities.
//   - Never claims a crop will suffer damage without validated agronomic evidence.
//   - Clearly distinguishes general weather observations from expert agronomic advice.
//   - Never labels forecast-threshold alerts as official IMD government warnings.
// ============================================================================

const GENERAL_ADVISORY_DISCLAIMER: MultilingualMessage = {
  en: 'General weather-based planning suggestion only — not a substitute for local agronomy advice or automated field actions.',
  hi: 'यह केवल मौसम आधारित सामान्य सुझाव है — कृषि विशेषज्ञ सलाह या स्वचालित खेत कार्रवाई का विकल्प नहीं है।',
  mr: 'ही केवळ हवामानावर आधारित सामान्य सूचना आहे — कृषी तज्ज्ञांच्या सल्ल्याचा किंवा स्वयंचलित शेती क्रियेचा पर्याय नाही.',
};

const FORECAST_ADVISORY_ALERT_DISCLAIMER: MultilingualMessage = {
  en: 'Forecast-based weather advisory derived from model data — not an official IMD or NDMA government warning.',
  hi: 'यह पूर्वानुमान आधारित मौसम सलाह है — आधिकारिक IMD या NDMA सरकारी चेतावनी नहीं है।',
  mr: 'हा अंदाजावर आधारित हवामान सल्ला आहे — अधिकृत IMD किंवा NDMA सरकारी इशारा नाही.',
};

const OFFICIAL_GOV_ALERT_DISCLAIMER: MultilingualMessage = {
  en: 'Authoritative public weather warning from an official meteorological agency.',
  hi: 'आधिकारिक मौसम विभाग द्वारा जारी प्रमाणित मौसम चेतावनी।',
  mr: 'अधिकृत हवामान विभागाकडून जारी केलेला प्रमाणित हवामान इशारा.',
};

export interface ActiveCropContext {
  readonly cropCycleId: string;
  readonly cropName: string;
  readonly lifecycleStatus: string;
  readonly plotId: string | null;
}

export class WeatherAgriculturalAdvisoryService {
  /**
   * Generates contextual, non-prescriptive agricultural planning suggestions
   * based on actual normalized weather data and active tenant crop cycles.
   */
  public static generateInsights(params: {
    readonly bundle: NormalizedWeatherBundle;
    readonly rainfall: RainfallIntelligenceDto;
    readonly activeCrops: readonly ActiveCropContext[];
    readonly locale: SupportedFarmerLocale;
  }): readonly AgriculturalWeatherInsightDto[] {
    const { bundle, rainfall, activeCrops, locale } = params;
    const insights: AgriculturalWeatherInsightDto[] = [];
    const cropNames = Array.from(
      new Set(
        activeCrops
          .map((c) => c.cropName.trim())
          .filter((name) => name.length > 0)
      )
    ).slice(0, 5);

    const cropSuffixEn =
      cropNames.length > 0 ? ` Active crops on record: ${cropNames.join(', ')}.` : '';
    const cropSuffixHi =
      cropNames.length > 0 ? ` दर्ज सक्रिय फसलें: ${cropNames.join(', ')}।` : '';
    const cropSuffixMr =
      cropNames.length > 0 ? ` नोंदवलेली सक्रिय पिके: ${cropNames.join(', ')}.` : '';

    const next24hRain = rainfall.next24HoursExpectedMm;
    const next48hDailyRain = bundle.daily
      .slice(0, 2)
      .reduce((sum, d) => sum + d.expectedRainfallMm, 0);
    const peakMaxTemp = bundle.daily
      .slice(0, 3)
      .reduce(
        (max, d) => Math.max(max, d.maxTempC),
        bundle.current.temperatureC
      );
    const minNightTemp = bundle.daily
      .slice(0, 3)
      .reduce(
        (min, d) => Math.min(min, d.minTempC),
        bundle.current.temperatureC
      );
    const peakWindKmh = Math.max(
      bundle.current.windSpeedKmh ?? 0,
      ...bundle.daily.slice(0, 3).map((d) => d.windSpeedKmh ?? 0)
    );

    // 1. Heavy rainfall (>= 35 mm in 24h or any heavy rain day in next 48h)
    const maxDailyRain48h = Math.max(
      0,
      ...bundle.daily.slice(0, 2).map((d) => d.expectedRainfallMm)
    );
    if (next24hRain >= 35 || maxDailyRain48h >= 35) {
      const mmDisplay = Math.max(next24hRain, maxDailyRain48h).toFixed(1);
      const localizedTitle: MultilingualMessage = {
        en: `Heavy rainfall expected (${mmDisplay} mm) — check drainage & stored produce`,
        hi: `भारी बारिश का अनुमान (${mmDisplay} मिमी) — जल निकासी और उपज की जांच करें`,
        mr: `मुसळधार पावसाचा अंदाज (${mmDisplay} मिमी) — निचरा व साठवलेल्या मालाची तपासणी करा`,
      };
      const localizedGuidance: MultilingualMessage = {
        en: `Forecast indicates up to ${mmDisplay} mm of rain in the next 48 hours. Consider checking field drainage channels and covering harvested or exposed produce.${cropSuffixEn}`,
        hi: `अगले 48 घंटों में लगभग ${mmDisplay} मिमी बारिश का अनुमान है। खेत की जल निकासी नालियों की जांच करने और खुली या काटी गई उपज को ढकने पर विचार करें।${cropSuffixHi}`,
        mr: `पुढील 48 तासांत सुमारे ${mmDisplay} मिमी पावसाचा अंदाज आहे. शेतातील पाण्याचा निचरा मार्ग तपासणे आणि उघड्यावरील माल झाकून ठेवणे विचारात घ्या.${cropSuffixMr}`,
      };
      insights.push({
        ruleId: 'RULE_HEAVY_RAIN_DRAINAGE',
        category: 'DRAINAGE_AND_STORAGE',
        severity: 'HIGH',
        title: localizedTitle[locale],
        guidance: localizedGuidance[locale],
        localizedTitle,
        localizedGuidance,
        linkedCropNames: cropNames,
        isGeneralObservationOnly: true,
        disclaimer: GENERAL_ADVISORY_DISCLAIMER,
      });
    } else if (next24hRain >= 5 || next48hDailyRain >= 8) {
      // 2. Moderate rain expected -> review planned irrigation
      const mmDisplay = Math.max(next24hRain, next48hDailyRain).toFixed(1);
      const localizedTitle: MultilingualMessage = {
        en: `Rain expected (${mmDisplay} mm) — consider reviewing planned irrigation`,
        hi: `बारिश की संभावना (${mmDisplay} मिमी) — सिंचाई योजना की समीक्षा करें`,
        mr: `पावसाचा अंदाज (${mmDisplay} मिमी) — नियोजित सिंचनाचा आढावा घ्या`,
      };
      const localizedGuidance: MultilingualMessage = {
        en: `Forecast shows approximately ${mmDisplay} mm of rainfall over the next 48 hours. You may review upcoming irrigation plans based on actual soil moisture in your field.${cropSuffixEn}`,
        hi: `अगले 48 घंटों में लगभग ${mmDisplay} मिमी बारिश का अनुमान है। खेत की वास्तविक नमी के अनुसार आगामी सिंचाई योजना की समीक्षा करने पर विचार करें।${cropSuffixHi}`,
        mr: `पुढील 48 तासांत सुमारे ${mmDisplay} मिमी पावसाचा अंदाज आहे. शेतातील प्रत्यक्ष ओलाव्यानुसार पुढील सिंचन नियोजनाचा आढावा घ्या.${cropSuffixMr}`,
      };
      insights.push({
        ruleId: 'RULE_RAIN_REVIEW_IRRIGATION',
        category: 'IRRIGATION_PLANNING',
        severity: 'ATTENTION',
        title: localizedTitle[locale],
        guidance: localizedGuidance[locale],
        localizedTitle,
        localizedGuidance,
        linkedCropNames: cropNames,
        isGeneralObservationOnly: true,
        disclaimer: GENERAL_ADVISORY_DISCLAIMER,
      });
    }

    // 3. High temperature advisory (>= 38°C)
    if (peakMaxTemp >= 38) {
      const tempDisplay = peakMaxTemp.toFixed(1);
      const localizedTitle: MultilingualMessage = {
        en: `High temperatures forecast (${tempDisplay}°C) — review crop water needs`,
        hi: `अधिक तापमान का अनुमान (${tempDisplay}°C) — सिंचाई व पानी की जरूरत जांचें`,
        mr: `उच्च तापमानाचा अंदाज (${tempDisplay}°C) — पिकांच्या पाण्याच्या गरजेचा आढावा घ्या`,
      };
      const localizedGuidance: MultilingualMessage = {
        en: `Daytime temperatures may reach ${tempDisplay}°C over the next 3 days. Consider reviewing irrigation timing (early morning or evening) and field moisture availability.${cropSuffixEn}`,
        hi: `अगले 3 दिनों में दिन का तापमान ${tempDisplay}°C तक पहुंच सकता है। सुबह या शाम सिंचाई के समय और खेत में नमी की उपलब्धता की समीक्षा पर विचार करें।${cropSuffixHi}`,
        mr: `पुढील 3 दिवसांत दिवसाचे तापमान ${tempDisplay}°C पर्यंत जाऊ शकते. सकाळी किंवा संध्याकाळी सिंचनाची वेळ आणि शेतातील ओलाव्याची उपलब्धता तपासा.${cropSuffixMr}`,
      };
      insights.push({
        ruleId: 'RULE_HIGH_TEMP_WATER_REVIEW',
        category: 'HEAT_MANAGEMENT',
        severity: peakMaxTemp >= 40 ? 'HIGH' : 'ATTENTION',
        title: localizedTitle[locale],
        guidance: localizedGuidance[locale],
        localizedTitle,
        localizedGuidance,
        linkedCropNames: cropNames,
        isGeneralObservationOnly: true,
        disclaimer: GENERAL_ADVISORY_DISCLAIMER,
      });
    }

    // 4. Cold conditions advisory (<= 8°C)
    if (minNightTemp <= 8) {
      const tempDisplay = minNightTemp.toFixed(1);
      const localizedTitle: MultilingualMessage = {
        en: `Low temperatures forecast (${tempDisplay}°C) — monitor sensitive plots`,
        hi: `कम तापमान का अनुमान (${tempDisplay}°C) — संवेदनशील फसलों पर ध्यान दें`,
        mr: `कमी तापमानाचा अंदाज (${tempDisplay}°C) — संवेदनशील पिकांवर लक्ष ठेवा`,
      };
      const localizedGuidance: MultilingualMessage = {
        en: `Minimum temperatures may drop to ${tempDisplay}°C over the next 3 days. Consider checking early-morning field conditions for temperature-sensitive crops.${cropSuffixEn}`,
        hi: `अगले 3 दिनों में न्यूनतम तापमान ${tempDisplay}°C तक गिर सकता है। संवेदनशील फसलों के लिए सुबह खेत की स्थिति देखने पर विचार करें।${cropSuffixHi}`,
        mr: `पुढील 3 दिवसांत किमान तापमान ${tempDisplay}°C पर्यंत घसरू शकते. संवेदनशील पिकांसाठी सकाळी शेतातील स्थिती तपासण्याचा विचार करा.${cropSuffixMr}`,
      };
      insights.push({
        ruleId: 'RULE_LOW_TEMP_MONITORING',
        category: 'COLD_PROTECTION',
        severity: minNightTemp <= 4 ? 'HIGH' : 'ATTENTION',
        title: localizedTitle[locale],
        guidance: localizedGuidance[locale],
        localizedTitle,
        localizedGuidance,
        linkedCropNames: cropNames,
        isGeneralObservationOnly: true,
        disclaimer: GENERAL_ADVISORY_DISCLAIMER,
      });
    }

    // 5. Strong winds (>= 30 km/h)
    if (peakWindKmh >= 30) {
      const windDisplay = peakWindKmh.toFixed(0);
      const localizedTitle: MultilingualMessage = {
        en: `Strong winds forecast (${windDisplay} km/h) — check structures & tall crops`,
        hi: `तेज़ हवा का अनुमान (${windDisplay} किमी/घंटा) — ढांचे और ऊंची फसलों की जांच करें`,
        mr: `जोरदार वाऱ्याचा अंदाज (${windDisplay} किमी/तास) — शेडनेट व उंच पिकांची तपासणी करा`,
      };
      const localizedGuidance: MultilingualMessage = {
        en: `Wind speeds may reach around ${windDisplay} km/h. Consider inspecting shade nets, trellises, polyhouse fastenings, and temporary storage covers.${cropSuffixEn}`,
        hi: `हवा की गति लगभग ${windDisplay} किमी/घंटा तक पहुंच सकती है। शेड-नेट, मचान, पॉलीहाउस और भंडारण कवर की जांच करने पर विचार करें।${cropSuffixHi}`,
        mr: `वाऱ्याचा वेग सुमारे ${windDisplay} किमी/तास होऊ शकतो. शेडनेट, मांडव, पॉलीहाऊस आणि तात्पुरते आच्छादन तपासून पाहण्याचा विचार करा.${cropSuffixMr}`,
      };
      insights.push({
        ruleId: 'RULE_STRONG_WIND_CHECK',
        category: 'WIND_PROTECTION',
        severity: peakWindKmh >= 45 ? 'HIGH' : 'ATTENTION',
        title: localizedTitle[locale],
        guidance: localizedGuidance[locale],
        localizedTitle,
        localizedGuidance,
        linkedCropNames: cropNames,
        isGeneralObservationOnly: true,
        disclaimer: GENERAL_ADVISORY_DISCLAIMER,
      });
    }

    // 6. Dry period indicator (>= 5 consecutive days < 1 mm rain)
    if (rainfall.dryPeriodDetected) {
      const days = rainfall.dryPeriodConsecutiveDays;
      const localizedTitle: MultilingualMessage = {
        en: `Extended dry spell forecast (${days} days) — review irrigation plans`,
        hi: `लगातार सूखे दिनों का अनुमान (${days} दिन) — सिंचाई योजना की समीक्षा करें`,
        mr: `सलग कोरड्या हवामानाचा अंदाज (${days} दिवस) — सिंचन नियोजनाचा आढावा घ्या`,
      };
      const localizedGuidance: MultilingualMessage = {
        en: `Little or no rainfall (< 1 mm/day) is forecast for ${days} consecutive days. Consider reviewing water storage and scheduled irrigation intervals based on field soil moisture.${cropSuffixEn}`,
        hi: `लगातार ${days} दिनों तक बहुत कम या कोई बारिश (< 1 मिमी/दिन) का अनुमान नहीं है। खेत की मिट्टी की नमी के अनुसार जल भंडारण और सिंचाई अंतराल की समीक्षा करें।${cropSuffixHi}`,
        mr: `सलग ${days} दिवस अत्यंत कमी किंवा पाऊस नाही (< 1 मिमी/दिवस) असा अंदाज आहे. शेतातील ओलाव्यानुसार पाणी साठा व सिंचन वेळापत्रकाचा आढावा घ्या.${cropSuffixMr}`,
      };
      insights.push({
        ruleId: 'RULE_DRY_PERIOD_IRRIGATION_REVIEW',
        category: 'DRY_SPELL_MONITORING',
        severity: 'INFO',
        title: localizedTitle[locale],
        guidance: localizedGuidance[locale],
        localizedTitle,
        localizedGuidance,
        linkedCropNames: cropNames,
        isGeneralObservationOnly: true,
        disclaimer: GENERAL_ADVISORY_DISCLAIMER,
      });
    }

    return insights;
  }

  /**
   * Evaluates threshold-based weather advisories from fresh (non-stale) forecast data
   * and merges them with any authoritative agency alerts returned by providers.
   *
   * CRITICAL SAFEGUARD:
   * - Never generates official government warnings from forecast data.
   * - Every forecast-derived alert is explicitly tagged FORECAST_THRESHOLD_ADVISORY.
   * - Never generates alerts when isStale is true.
   */
  public static evaluateAlerts(params: {
    readonly bundle: NormalizedWeatherBundle;
    readonly locationKey: string;
    readonly locale: SupportedFarmerLocale;
    readonly isStale: boolean;
    readonly authoritativeAlerts?: readonly WeatherAlertEventDto[];
  }): readonly WeatherAlertEventDto[] {
    const { bundle, locationKey, locale, isStale, authoritativeAlerts = [] } = params;
    const alerts: WeatherAlertEventDto[] = authoritativeAlerts.map((a) => ({
      ...a,
      officialWarningDisclaimer:
        a.sourceKind === 'AUTHORITATIVE_GOV_ALERT'
          ? OFFICIAL_GOV_ALERT_DISCLAIMER
          : FORECAST_ADVISORY_ALERT_DISCLAIMER,
    }));

    // Never generate new forecast-threshold alerts from stale data
    if (isStale) {
      return alerts;
    }

    const issuedAtIso = bundle.forecastIssuedAtIso ?? bundle.retrievedAtIso;
    const next48hDaily = bundle.daily.slice(0, 2);
    const firstDate = next48hDaily[0]?.dateLocal ?? issuedAtIso.slice(0, 10);
    const validFromIso = bundle.current.observationTimestampIso;
    const validUntilIso = new Date(
      Date.parse(validFromIso) + 48 * 3_600_000
    ).toISOString();

    const sourceName = `${bundle.providerName} (Forecast Threshold Advisory)`;

    // 1. Heavy rainfall alert (>= 50 mm/day in next 48h or >= 35 mm in 24h)
    const maxRainDay = next48hDaily.reduce(
      (best, d) => (d.expectedRainfallMm > (best?.expectedRainfallMm ?? -1) ? d : best),
      next48hDaily[0]
    );
    if (maxRainDay && maxRainDay.expectedRainfallMm >= 50) {
      const mm = maxRainDay.expectedRainfallMm.toFixed(1);
      const isExtreme = maxRainDay.expectedRainfallMm >= 115;
      const localizedTitle: MultilingualMessage = {
        en: `Heavy Rainfall Advisory: ${mm} mm expected (${maxRainDay.dateLocal})`,
        hi: `भारी वर्षा सलाह: ${mm} मिमी अनुमानित (${maxRainDay.dateLocal})`,
        mr: `मुसळधार पाऊस सल्ला: ${mm} मिमी अपेक्षित (${maxRainDay.dateLocal})`,
      };
      const localizedSummary: MultilingualMessage = {
        en: `Forecast model indicates ${mm} mm rainfall on ${maxRainDay.dateLocal}. Check drainage and protect harvested produce. (Forecast advisory — not an official IMD warning.)`,
        hi: `पूर्वानुमान मॉडल के अनुसार ${maxRainDay.dateLocal} को ${mm} मिमी बारिश की संभावना है। जल निकासी जांचें और उपज सुरक्षित रखें। (पूर्वानुमान सलाह — आधिकारिक IMD चेतावनी नहीं।)`,
        mr: `हवामान अंदाजानुसार ${maxRainDay.dateLocal} रोजी ${mm} मिमी पाऊस अपेक्षित आहे. निचरा तपासा व माल सुरक्षित ठेवा. (अंदाज सल्ला — अधिकृत IMD इशारा नाही.)`,
      };
      alerts.push({
        alertType: 'HEAVY_RAINFALL',
        severity: isExtreme ? 'EXTREME' : 'WARNING',
        sourceKind: 'FORECAST_THRESHOLD_ADVISORY',
        sourceName,
        providerId: bundle.providerId,
        dedupKey: `gc20:weather:${locationKey}:HEAVY_RAINFALL:${maxRainDay.dateLocal}`,
        title: localizedTitle[locale],
        summary: localizedSummary[locale],
        localizedTitle,
        localizedSummary,
        issuedAtIso,
        validFromIso,
        validUntilIso,
        metrics: { expectedRainfallMm: maxRainDay.expectedRainfallMm, dateLocal: maxRainDay.dateLocal },
        officialWarningDisclaimer: FORECAST_ADVISORY_ALERT_DISCLAIMER,
      });
    }

    // 2. Heatwave / High temperature advisory (>= 40°C)
    const hottestDay = next48hDaily.reduce(
      (best, d) => (d.maxTempC > (best?.maxTempC ?? -999) ? d : best),
      next48hDaily[0]
    );
    const peakTemp = Math.max(bundle.current.temperatureC, hottestDay?.maxTempC ?? -999);
    if (peakTemp >= 40) {
      const tStr = peakTemp.toFixed(1);
      const isExtreme = peakTemp >= 44;
      const dateTag = hottestDay?.dateLocal ?? firstDate;
      const localizedTitle: MultilingualMessage = {
        en: `High Heat Advisory: Up to ${tStr}°C (${dateTag})`,
        hi: `उच्च ताप सलाह: ${tStr}°C तक तापमान (${dateTag})`,
        mr: `उष्णता सल्ला: ${tStr}°C पर्यंत तापमान (${dateTag})`,
      };
      const localizedSummary: MultilingualMessage = {
        en: `Forecast temperatures may reach ${tStr}°C. Review crop water requirements and avoid strenuous midday fieldwork. (Forecast advisory — not an official IMD heatwave warning.)`,
        hi: `अनुमानित तापमान ${tStr}°C तक पहुंच सकता है। फसल की पानी आवश्यकता जांचें और दोपहर में धूप से बचें। (पूर्वानुमान सलाह — आधिकारिक IMD चेतावनी नहीं।)`,
        mr: `अपेक्षित तापमान ${tStr}°C पर्यंत पोहोचू शकते. पिकांच्या पाण्याची गरज तपासा व दुपारच्या उन्हात काम टाळा. (अंदाज सल्ला — अधिकृत IMD इशारा नाही.)`,
      };
      alerts.push({
        alertType: 'HEATWAVE',
        severity: isExtreme ? 'EXTREME' : 'WARNING',
        sourceKind: 'FORECAST_THRESHOLD_ADVISORY',
        sourceName,
        providerId: bundle.providerId,
        dedupKey: `gc20:weather:${locationKey}:HEATWAVE:${dateTag}`,
        title: localizedTitle[locale],
        summary: localizedSummary[locale],
        localizedTitle,
        localizedSummary,
        issuedAtIso,
        validFromIso,
        validUntilIso,
        metrics: { peakTemperatureC: peakTemp, dateLocal: dateTag },
        officialWarningDisclaimer: FORECAST_ADVISORY_ALERT_DISCLAIMER,
      });
    }

    // 3. Cold conditions advisory (<= 4°C)
    const coldestDay = next48hDaily.reduce(
      (best, d) => (d.minTempC < (best?.minTempC ?? 999) ? d : best),
      next48hDaily[0]
    );
    const minTemp = Math.min(bundle.current.temperatureC, coldestDay?.minTempC ?? 999);
    if (minTemp <= 4) {
      const tStr = minTemp.toFixed(1);
      const dateTag = coldestDay?.dateLocal ?? firstDate;
      const localizedTitle: MultilingualMessage = {
        en: `Cold Weather Advisory: Down to ${tStr}°C (${dateTag})`,
        hi: `शीत मौसम सलाह: ${tStr}°C तक न्यूनतम तापमान (${dateTag})`,
        mr: `थंडीचा सल्ला: ${tStr}°C पर्यंत किमान तापमान (${dateTag})`,
      };
      const localizedSummary: MultilingualMessage = {
        en: `Minimum temperature may drop to ${tStr}°C. Monitor frost-sensitive crops during early morning hours. (Forecast advisory — not an official IMD warning.)`,
        hi: `न्यूनतम तापमान ${tStr}°C तक जा सकता है। सुबह के समय संवेदनशील फसलों की निगरानी करें। (पूर्वानुमान सलाह — आधिकारिक IMD चेतावनी नहीं।)`,
        mr: `किमान तापमान ${tStr}°C पर्यंत खाली येऊ शकते. पहाटे संवेदनशील पिकांची काळजी घ्या. (अंदाज सल्ला — अधिकृत IMD इशारा नाही.)`,
      };
      alerts.push({
        alertType: 'COLD_WAVE',
        severity: minTemp <= 2 ? 'WARNING' : 'WATCH',
        sourceKind: 'FORECAST_THRESHOLD_ADVISORY',
        sourceName,
        providerId: bundle.providerId,
        dedupKey: `gc20:weather:${locationKey}:COLD_WAVE:${dateTag}`,
        title: localizedTitle[locale],
        summary: localizedSummary[locale],
        localizedTitle,
        localizedSummary,
        issuedAtIso,
        validFromIso,
        validUntilIso,
        metrics: { minTemperatureC: minTemp, dateLocal: dateTag },
        officialWarningDisclaimer: FORECAST_ADVISORY_ALERT_DISCLAIMER,
      });
    }

    // 4. Strong wind advisory (>= 45 km/h)
    const peakWind = Math.max(
      bundle.current.windSpeedKmh ?? 0,
      ...next48hDaily.map((d) => d.windSpeedKmh ?? 0)
    );
    if (peakWind >= 45) {
      const wStr = peakWind.toFixed(0);
      const localizedTitle: MultilingualMessage = {
        en: `Strong Wind Advisory: Up to ${wStr} km/h (${firstDate})`,
        hi: `तेज़ हवा सलाह: ${wStr} किमी/घंटा तक हवा (${firstDate})`,
        mr: `जोरदार वारा सल्ला: ${wStr} किमी/तास पर्यंत वारा (${firstDate})`,
      };
      const localizedSummary: MultilingualMessage = {
        en: `Sustained winds around ${wStr} km/h are forecast. Inspect shade nets, trellises, and exposed structures. (Forecast advisory — not an official IMD warning.)`,
        hi: `लगभग ${wStr} किमी/घंटा की हवा का अनुमान है। शेड-नेट, मचान और खुले ढांचों की जांच करें। (पूर्वानुमान सलाह — आधिकारिक IMD चेतावनी नहीं।)`,
        mr: `सुमारे ${wStr} किमी/तास वेगाचा वारा अपेक्षित आहे. शेडनेट, मांडव व उघड्या संरचना तपासा. (अंदाज सल्ला — अधिकृत IMD इशारा नाही.)`,
      };
      alerts.push({
        alertType: 'STRONG_WIND',
        severity: peakWind >= 65 ? 'WARNING' : 'WATCH',
        sourceKind: 'FORECAST_THRESHOLD_ADVISORY',
        sourceName,
        providerId: bundle.providerId,
        dedupKey: `gc20:weather:${locationKey}:STRONG_WIND:${firstDate}`,
        title: localizedTitle[locale],
        summary: localizedSummary[locale],
        localizedTitle,
        localizedSummary,
        issuedAtIso,
        validFromIso,
        validUntilIso,
        metrics: { peakWindKmh: peakWind, dateLocal: firstDate },
        officialWarningDisclaimer: FORECAST_ADVISORY_ALERT_DISCLAIMER,
      });
    }

    // 5. Thunderstorm advisory (if any hourly/daily slot within 48h has THUNDERSTORM)
    const hasStorm =
      bundle.current.conditionCode === 'THUNDERSTORM' ||
      bundle.hourly.slice(0, 36).some((h) => h.conditionCode === 'THUNDERSTORM') ||
      next48hDaily.some((d) => d.conditionCode === 'THUNDERSTORM');
    if (hasStorm) {
      const localizedTitle: MultilingualMessage = {
        en: `Thunderstorm Activity Forecast (${firstDate})`,
        hi: `आंधी-तूफान और बिजली का अनुमान (${firstDate})`,
        mr: `वादळी पाऊस व विजांचा अंदाज (${firstDate})`,
      };
      const localizedSummary: MultilingualMessage = {
        en: `Thunderstorm conditions appear in the upcoming 48-hour forecast. Avoid open-field work during lightning activity. (Forecast advisory — not an official IMD warning.)`,
        hi: `आगामी 48 घंटों में गरज-चमक के साथ बारिश का अनुमान है। बिजली चमकते समय खुले खेत में काम करने से बचें। (पूर्वानुमान सलाह — आधिकारिक IMD चेतावनी नहीं।)`,
        mr: `पुढील 48 तासांत विजांच्या कडकडाटासह पावसाचा अंदाज आहे. विजा चमकत असताना उघड्या शेतात काम टाळा. (अंदाज सल्ला — अधिकृत IMD इशारा नाही.)`,
      };
      alerts.push({
        alertType: 'THUNDERSTORM',
        severity: 'WARNING',
        sourceKind: 'FORECAST_THRESHOLD_ADVISORY',
        sourceName,
        providerId: bundle.providerId,
        dedupKey: `gc20:weather:${locationKey}:THUNDERSTORM:${firstDate}`,
        title: localizedTitle[locale],
        summary: localizedSummary[locale],
        localizedTitle,
        localizedSummary,
        issuedAtIso,
        validFromIso,
        validUntilIso,
        metrics: { condition: 'THUNDERSTORM', dateLocal: firstDate },
        officialWarningDisclaimer: FORECAST_ADVISORY_ALERT_DISCLAIMER,
      });
    }

    return alerts;
  }
}
