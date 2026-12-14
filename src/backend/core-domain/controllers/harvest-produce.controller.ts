import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import {
  PaginatedListResponse,
  RequestActorContext,
} from '../dto/core-domain.dto';
import {
  CreateHarvestRequestDto,
  CreateProduceLotRequestDto,
  HarvestRecordResponseDto,
  ProduceInventoryOverviewDto,
  ProduceLotLifecycleStatus,
  ProduceLotResponseDto,
  ProduceQualityGrade,
  ProduceStorageType,
  UpdateHarvestRequestDto,
  UpdateProduceLotRequestDto,
  UpdateProduceLotStorageRequestDto,
} from '../dto/harvest-produce.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { HarvestProduceService } from '../services/harvest-produce.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * WU-P0-34 & GC-01 Harvest & Produce Lot Management REST API Controller (`/api/v1`)
 * Provides farmer-friendly APIs for:
 * - Recording multiple harvest events per crop cycle (`POST /api/v1/harvests`)
 * - Precision-safe unit conversion & quantity reconciliation (`KG`, `GRAM`, `QUINTAL`, `METRIC_TONNE`, `PIECE_UNIT`, `CRATE`, `OTHER`)
 * - Creating and managing subdivided produce lots (`POST /api/v1/produce-lots`)
 * - Self-declared quality grading (`GRADE_A`, `GRADE_B`, `GRADE_C`, `OTHER`, `NOT_GRADED`)
 * - Storage tracking (`PATCH /api/v1/produce-lots/:id/storage`) & inventory visibility
 */
@Controller('api/v1')
export class HarvestProduceController {
  constructor(
    @Inject(HarvestProduceService)
    private readonly harvestProduceService: HarvestProduceService,
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService
  ) {}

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

    if (!tenantIdHeader || !UUID_REGEX.test(tenantIdHeader.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_CONTEXT_MISSING',
        title: 'Sign-In Required',
        farmerFriendlyDetail:
          'Please sign in to your KrishiSetu account to continue.',
      });
    }
    if (!userIdHeader || !UUID_REGEX.test(userIdHeader.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_CONTEXT_MISSING',
        title: 'Sign-In Required',
        farmerFriendlyDetail:
          'Please sign in to your KrishiSetu account to continue.',
      });
    }

    const rawLocale = (localeHeader ?? 'en').trim().toLowerCase();
    const locale: SupportedFarmerLocale =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';

    return {
      tenantId: tenantIdHeader.trim(),
      userId: userIdHeader.trim(),
      locale,
    };
  }

  // ==========================================================================
  // 1. HARVEST ENDPOINTS
  // ==========================================================================
  @Post('harvests')
  @HttpCode(HttpStatus.CREATED)
  public async createHarvest(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.createHarvest(
      actor,
      dto ?? ({} as CreateHarvestRequestDto)
    );
  }

  @Get('harvests')
  public async listHarvests(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('cropCycleId') cropCycleId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<HarvestRecordResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.listHarvests(actor, {
      farmId,
      plotId,
      cropCycleId,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Get('harvests/:harvestId')
  public async getHarvest(
    @Param('harvestId') harvestId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<HarvestRecordResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.getHarvestById(actor, harvestId);
  }

  @Patch('harvests/:harvestId')
  public async updateHarvest(
    @Param('harvestId') harvestId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.updateHarvest(
      actor,
      harvestId,
      dto ?? {}
    );
  }

  @Get('plots/:plotId/harvests')
  public async listPlotHarvests(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('cropCycleId') cropCycleId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<HarvestRecordResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.listHarvests(actor, {
      plotId,
      cropCycleId,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Post('plots/:plotId/harvests')
  @HttpCode(HttpStatus.CREATED)
  public async createPlotHarvest(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateHarvestRequestDto, 'plotId'>
  ): Promise<HarvestRecordResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.createHarvest(actor, {
      ...(dto ?? ({} as CreateHarvestRequestDto)),
      plotId,
    });
  }

  @Get('crop-cycles/:cropCycleId/harvests')
  public async listCropCycleHarvests(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<HarvestRecordResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.listHarvests(actor, {
      cropCycleId,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Post('crop-cycles/:cropCycleId/harvests')
  @HttpCode(HttpStatus.CREATED)
  public async createCropCycleHarvest(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateHarvestRequestDto, 'cropCycleId'>
  ): Promise<HarvestRecordResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.createHarvest(actor, {
      ...(dto ?? ({} as CreateHarvestRequestDto)),
      cropCycleId,
    });
  }

  // ==========================================================================
  // 2. PRODUCE LOT & STORAGE ENDPOINTS
  // ==========================================================================
  @Post('produce-lots')
  @HttpCode(HttpStatus.CREATED)
  public async createProduceLot(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.createProduceLot(
      actor,
      dto ?? ({} as CreateProduceLotRequestDto)
    );
  }

  @Get('produce-lots')
  public async listProduceLots(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('cropCycleId') cropCycleId?: string,
    @Query('harvestId') harvestId?: string,
    @Query('status') status?: ProduceLotLifecycleStatus,
    @Query('storageType') storageType?: ProduceStorageType,
    @Query('qualityGrade') qualityGrade?: ProduceQualityGrade,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<ProduceLotResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.listProduceLots(actor, {
      farmId,
      plotId,
      cropCycleId,
      harvestId,
      status,
      storageType,
      qualityGrade,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Get('produce-lots/:lotId')
  public async getProduceLot(
    @Param('lotId') lotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ProduceLotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.getProduceLotById(actor, lotId);
  }

  @Patch('produce-lots/:lotId')
  public async updateProduceLot(
    @Param('lotId') lotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.updateProduceLot(
      actor,
      lotId,
      dto ?? {}
    );
  }

  @Post('produce-lots/:lotId/close')
  @HttpCode(HttpStatus.OK)
  public async closeProduceLot(
    @Param('lotId') lotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<ProduceLotResponseDto & { readonly alreadyClosed: boolean }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.closeProduceLot(
      actor,
      lotId,
      body?.reason
    );
  }

  @Patch('produce-lots/:lotId/storage')
  public async updateProduceLotStorage(
    @Param('lotId') lotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateProduceLotStorageRequestDto
  ): Promise<ProduceLotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.updateProduceLotStorage(
      actor,
      lotId,
      dto ?? ({ storageType: null } as UpdateProduceLotStorageRequestDto)
    );
  }

  @Get('harvests/:harvestId/produce-lots')
  public async listHarvestProduceLots(
    @Param('harvestId') harvestId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<ProduceLotResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.listProduceLots(actor, {
      harvestId,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Post('harvests/:harvestId/produce-lots')
  @HttpCode(HttpStatus.CREATED)
  public async createHarvestProduceLot(
    @Param('harvestId') harvestId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateProduceLotRequestDto, 'harvestId'>
  ): Promise<ProduceLotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.createProduceLot(actor, {
      ...(dto ?? ({} as CreateProduceLotRequestDto)),
      harvestId,
    });
  }

  @Get('produce-inventory/overview')
  public async getInventoryOverview(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('cropCycleId') cropCycleId?: string
  ): Promise<ProduceInventoryOverviewDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.harvestProduceService.getInventoryOverview(actor, {
      farmId,
      plotId,
      cropCycleId,
    });
  }
}
