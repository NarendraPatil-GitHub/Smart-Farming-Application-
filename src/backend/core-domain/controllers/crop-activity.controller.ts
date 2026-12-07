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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import {
  PaginatedListResponse,
  RequestActorContext,
} from '../dto/core-domain.dto';
import {
  ActivityPhotoAttachmentInputDto,
  ActivityPhotoResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCycleLifecycleStatus,
  CropCycleResponseDto,
  FarmActivityResponseDto,
  FarmActivityScope,
  FarmActivityType,
  UpdateCropCycleRequestDto,
  UpdateFarmActivityRequestDto,
} from '../dto/crop-activity.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { CropActivityService } from '../services/crop-activity.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * WU-P0-33 & GC-01 Crop Cycle & Farm Activity Management REST API Controller (`/api/v1`)
 * Provides farmer-friendly APIs for:
 * - Crop Cycle lifecycle (`PLANNED`, `ACTIVE`, `COMPLETED`, `CANCELLED`)
 * - 13 Farm Activity types with dynamic attributes, idempotent `clientActivityId`,
 *   and `FILE_OBJECT_STORAGE` photo evidence with 15-minute presigned URLs.
 */
@Controller('api/v1')
export class CropActivityController {
  constructor(
    @Inject(CropActivityService)
    private readonly cropActivityService: CropActivityService,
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
  // 1. CROP CYCLE ENDPOINTS
  // ==========================================================================
  @Post('crop-cycles')
  @HttpCode(HttpStatus.CREATED)
  public async createCropCycle(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.createCropCycle(
      actor,
      dto ?? ({} as CreateCropCycleRequestDto)
    );
  }

  @Get('crop-cycles')
  public async listCropCycles(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('status') status?: CropCycleLifecycleStatus,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<CropCycleResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.listCropCycles(actor, {
      farmId,
      plotId,
      status,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Get('crop-cycles/:cropCycleId')
  public async getCropCycle(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.getCropCycleById(actor, cropCycleId);
  }

  @Patch('crop-cycles/:cropCycleId')
  public async updateCropCycle(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.updateCropCycle(
      actor,
      cropCycleId,
      dto ?? {}
    );
  }

  @Post('crop-cycles/:cropCycleId/complete')
  @HttpCode(HttpStatus.OK)
  public async completeCropCycle(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { actualHarvestDate?: string; notes?: string }
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.updateCropCycle(actor, cropCycleId, {
      targetStatus: 'COMPLETED',
      actualHarvestDate: body?.actualHarvestDate,
      notes: body?.notes,
    });
  }

  @Post('crop-cycles/:cropCycleId/cancel')
  @HttpCode(HttpStatus.OK)
  public async cancelCropCycle(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { notes?: string }
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.updateCropCycle(actor, cropCycleId, {
      targetStatus: 'CANCELLED',
      notes: body?.notes,
    });
  }

  @Get('plots/:plotId/crop-cycles')
  public async listPlotCropCycles(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('status') status?: CropCycleLifecycleStatus,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<CropCycleResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.listCropCycles(actor, {
      plotId,
      status,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 50,
    });
  }

  @Post('plots/:plotId/crop-cycles')
  @HttpCode(HttpStatus.CREATED)
  public async createPlotCropCycle(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateCropCycleRequestDto, 'plotId'>
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.createCropCycle(actor, {
      ...(dto ?? ({} as CreateCropCycleRequestDto)),
      plotId,
    });
  }

  // ==========================================================================
  // 2. FARM ACTIVITY ENDPOINTS
  // ==========================================================================
  @Post('activities')
  @HttpCode(HttpStatus.CREATED)
  public async recordFarmActivity(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.recordFarmActivity(
      actor,
      dto ?? ({} as CreateFarmActivityRequestDto)
    );
  }

  @Get('activities')
  public async listFarmActivities(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('plotId') plotId?: string,
    @Query('cropCycleId') cropCycleId?: string,
    @Query('activityScope') activityScope?: FarmActivityScope,
    @Query('activityType') activityType?: FarmActivityType,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.listFarmActivities(actor, {
      farmId,
      plotId,
      cropCycleId,
      activityScope,
      activityType,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 250,
    });
  }

  @Get('farms/:farmId/activities')
  public async listActivitiesForFarm(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('plotId') plotId?: string,
    @Query('cropCycleId') cropCycleId?: string,
    @Query('activityScope') activityScope?: FarmActivityScope,
    @Query('activityType') activityType?: FarmActivityType,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.listFarmActivities(actor, {
      farmId,
      plotId,
      cropCycleId,
      activityScope,
      activityType,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 250,
    });
  }

  @Post('farms/:farmId/activities')
  @HttpCode(HttpStatus.CREATED)
  public async recordFarmWideActivity(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateFarmActivityRequestDto, 'farmId'>
  ): Promise<FarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.recordFarmActivity(actor, {
      ...(dto ?? ({} as CreateFarmActivityRequestDto)),
      farmId,
      activityScope: dto?.plotId ? 'PLOT_SPECIFIC' : 'FARM_WIDE',
    });
  }

  @Get('activities/:activityId')
  public async getFarmActivity(
    @Param('activityId') activityId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<FarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.getFarmActivityById(actor, activityId);
  }

  @Patch('activities/:activityId')
  public async updateFarmActivity(
    @Param('activityId') activityId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.updateFarmActivity(
      actor,
      activityId,
      dto ?? {}
    );
  }

  @Get('crop-cycles/:cropCycleId/activities')
  public async listCropCycleActivities(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('activityType') activityType?: FarmActivityType,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.listFarmActivities(actor, {
      cropCycleId,
      activityType,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 250,
    });
  }

  @Post('crop-cycles/:cropCycleId/activities')
  @HttpCode(HttpStatus.CREATED)
  public async recordCropCycleActivity(
    @Param('cropCycleId') cropCycleId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateFarmActivityRequestDto, 'cropCycleId'>
  ): Promise<FarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.recordFarmActivity(actor, {
      ...(dto ?? ({} as CreateFarmActivityRequestDto)),
      cropCycleId,
    });
  }

  @Get('plots/:plotId/activities')
  public async listPlotActivities(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('cropCycleId') cropCycleId?: string,
    @Query('activityType') activityType?: FarmActivityType,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.listFarmActivities(actor, {
      plotId,
      cropCycleId,
      activityType,
      fromDate,
      toDate,
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 250,
    });
  }

  @Post('plots/:plotId/activities')
  @HttpCode(HttpStatus.CREATED)
  public async recordPlotActivity(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: Omit<CreateFarmActivityRequestDto, 'plotId'>
  ): Promise<FarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.recordFarmActivity(actor, {
      ...(dto ?? ({} as CreateFarmActivityRequestDto)),
      plotId,
    });
  }

  @Post('activities/:activityId/photos')
  @HttpCode(HttpStatus.CREATED)
  public async uploadActivityPhoto(
    @Param('activityId') activityId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: ActivityPhotoAttachmentInputDto
  ): Promise<ActivityPhotoResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.uploadPhotoToExistingActivity(
      actor,
      activityId,
      dto ?? ({} as ActivityPhotoAttachmentInputDto)
    );
  }

  @Get('activities/:activityId/photos/:photoId/content')
  public async getActivityPhotoContent(
    @Param('activityId') activityId: string,
    @Param('photoId') photoId: string,
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('token') queryToken?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<void> {
    const resolvedAuth =
      authorization && authorization.trim().length > 0
        ? authorization
        : queryToken && queryToken.trim().length > 0
          ? `Bearer ${queryToken.trim()}`
          : undefined;
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      resolvedAuth
    );
    const content = await this.cropActivityService.getActivityPhotoContent(
      actor,
      activityId,
      photoId
    );
    if (format === 'json') {
      res.status(HttpStatus.OK).json(content);
      return;
    }
    const binaryBuffer = Buffer.from(content.base64Content, 'base64');
    res.setHeader('Content-Type', content.mimeType);
    res.setHeader('Content-Length', String(binaryBuffer.byteLength));
    res.setHeader('Cache-Control', 'private, max-age=900');
    res.status(HttpStatus.OK).send(binaryBuffer);
  }
}
