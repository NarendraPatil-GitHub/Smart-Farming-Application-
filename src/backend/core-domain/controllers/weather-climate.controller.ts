import {
  Body,
  Controller,
  Get,
  Headers,
  HttpStatus,
  Inject,
  Patch,
  Query,
} from '@nestjs/common';
import { FoundationConfigService } from '../../foundation/config/foundation-config.service';
import {
  type SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type { UpdateWeatherPreferencesRequestDto } from '../dto/weather-climate.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { WeatherClimateService } from '../services/weather-climate.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveLocale(localeHeader?: string): SupportedFarmerLocale {
  return localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
}

/**
 * GC-20 Weather & Climate Intelligence Controller
 *
 * Exposes authenticated, tenant-scoped weather, forecast, rainfall, historical
 * comparison, alerts, location preference, and provider status endpoints under
 * `/api/v1/weather/*`. Never exposes external API keys or allows open SSRF proxies.
 */
@Controller('api/v1/weather')
export class WeatherClimateController {
  constructor(
    @Inject(WeatherClimateService)
    private readonly weatherService: WeatherClimateService,
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService,
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  private isTestMode(): boolean {
    return (
      this.configService.config.nodeEnv === 'test' ||
      process.env.NODE_ENV === 'test'
    );
  }

  private async extractActorContext(
    tenantIdHeader?: string,
    userIdHeader?: string,
    localeHeader?: string,
    authorizationHeader?: string
  ): Promise<RequestActorContext> {
    if (authorizationHeader && authorizationHeader.trim().length > 0) {
      return this.domainService.verifySessionBearerToken(
        authorizationHeader,
        localeHeader
      );
    }

    if (
      this.isTestMode() &&
      tenantIdHeader &&
      userIdHeader &&
      UUID_REGEX.test(tenantIdHeader.trim()) &&
      UUID_REGEX.test(userIdHeader.trim())
    ) {
      return {
        tenantId: tenantIdHeader.trim(),
        userId: userIdHeader.trim(),
        locale: resolveLocale(localeHeader),
      };
    }

    throwFarmerDomainError({
      status: HttpStatus.UNAUTHORIZED,
      errorCode: 'ERR_AUTH_REQUIRED',
      title: 'Sign-In Required',
      farmerFriendlyDetail:
        'Please sign in to view weather and climate intelligence for your farms.',
    });
  }

  @Get('dashboard')
  public async getDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('useManualLocation') useManualLocation?: string,
    @Query('forceRefresh') forceRefresh?: string,
    @Query('includeHistorical') includeHistorical?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.getWeatherDashboard(actor, {
      farmId: farmId || undefined,
      plotId: plotId || undefined,
      useManualLocation: useManualLocation === 'true',
      forceRefresh: forceRefresh === 'true',
      includeHistorical: includeHistorical === 'true',
    });
  }

  @Get('current')
  public async getCurrent(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('useManualLocation') useManualLocation?: string,
    @Query('forceRefresh') forceRefresh?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.getCurrentWeather(actor, {
      farmId: farmId || undefined,
      plotId: plotId || undefined,
      useManualLocation: useManualLocation === 'true',
      forceRefresh: forceRefresh === 'true',
    });
  }

  @Get('forecast')
  public async getForecast(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('useManualLocation') useManualLocation?: string,
    @Query('forceRefresh') forceRefresh?: string,
    @Query('includeHistorical') includeHistorical?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.getForecast(actor, {
      farmId: farmId || undefined,
      plotId: plotId || undefined,
      useManualLocation: useManualLocation === 'true',
      forceRefresh: forceRefresh === 'true',
      includeHistorical: includeHistorical === 'true',
    });
  }

  @Get('alerts')
  public async getAlerts(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('useManualLocation') useManualLocation?: string,
    @Query('forceRefresh') forceRefresh?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.getAlerts(actor, {
      farmId: farmId || undefined,
      plotId: plotId || undefined,
      useManualLocation: useManualLocation === 'true',
      forceRefresh: forceRefresh === 'true',
    });
  }

  @Get('historical')
  public async getHistorical(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('useManualLocation') useManualLocation?: string,
    @Query('forceRefresh') forceRefresh?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.getHistoricalWeather(actor, {
      farmId: farmId || undefined,
      plotId: plotId || undefined,
      useManualLocation: useManualLocation === 'true',
      forceRefresh: forceRefresh === 'true',
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
  }

  @Get('preferences')
  public async getPreferences(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.getLocationPreferences(actor);
  }

  @Patch('preferences')
  public async updatePreferences(
    @Body() dto: UpdateWeatherPreferencesRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.updateLocationPreferences(actor, dto ?? {});
  }

  @Get('providers')
  public async listProviders(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.weatherService.listProviders(actor);
  }
}
