import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import {
  PaginatedListResponse,
  RequestActorContext,
} from '../dto/core-domain.dto';
import {
  ActivityMediaPlaybackTokenResponseDto,
  ActivityMediaUploadPolicyResponseDto,
  ActivityPhotoAttachmentInputDto,
  ActivityPhotoResponseDto,
  ArchiveFarmActivityResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCycleLifecycleStatus,
  CropCycleResponseDto,
  DeleteActivityMediaResponseDto,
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
    @Body() body?: { notes?: string; reason?: string }
  ): Promise<CropCycleResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.updateCropCycle(actor, cropCycleId, {
      targetStatus: 'CANCELLED',
      notes: body?.reason?.trim() || body?.notes,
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

  @Get('activities/media-policy')
  public async getActivityMediaPolicy(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ActivityMediaUploadPolicyResponseDto> {
    await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.cropActivityService.getMediaUploadPolicy();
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

  private decodeOptionalHeaderValue(raw?: string): string | undefined {
    if (!raw || raw.trim().length === 0) return undefined;
    try {
      return decodeURIComponent(raw.trim());
    } catch {
      return raw.trim();
    }
  }

  private sendBinaryWithRangeSupport(
    req: Request,
    res: Response,
    binaryBuffer: Buffer,
    mimeType: string,
    fileName: string
  ): void {
    const totalLength = binaryBuffer.byteLength;
    const safeDispositionName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${safeDispositionName}"`
    );
    res.setHeader('Cache-Control', 'private, max-age=900');

    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && rangeHeader.trim().startsWith('bytes=')) {
      const rangeSpec = rangeHeader.trim().slice('bytes='.length).split(',')[0].trim();
      const [rawStart, rawEnd] = rangeSpec.split('-');
      let start: number;
      let end: number;

      if (rawStart === '' && rawEnd !== '') {
        // Suffix byte range: bytes=-500
        const suffixLen = Number.parseInt(rawEnd, 10);
        if (Number.isNaN(suffixLen) || suffixLen <= 0) {
          res.setHeader('Content-Range', `bytes */${totalLength}`);
          res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
          return;
        }
        start = Math.max(0, totalLength - suffixLen);
        end = totalLength - 1;
      } else {
        start = Number.parseInt(rawStart, 10);
        end =
          rawEnd && rawEnd.trim().length > 0
            ? Number.parseInt(rawEnd, 10)
            : totalLength - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= totalLength ||
        end < start
      ) {
        res.setHeader('Content-Range', `bytes */${totalLength}`);
        res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
        return;
      }

      const clampedEnd = Math.min(end, totalLength - 1);
      const chunk = binaryBuffer.subarray(start, clampedEnd + 1);
      res.setHeader(
        'Content-Range',
        `bytes ${start}-${clampedEnd}/${totalLength}`
      );
      res.setHeader('Content-Length', String(chunk.byteLength));
      res.status(HttpStatus.PARTIAL_CONTENT).send(chunk);
      return;
    }

    res.setHeader('Content-Length', String(totalLength));
    res.status(HttpStatus.OK).send(binaryBuffer);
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

  @Post('activities/:activityId/media')
  @HttpCode(HttpStatus.CREATED)
  public async uploadActivityMedia(
    @Param('activityId') activityId: string,
    @Req() req: Request,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Headers('content-type') contentType?: string,
    @Headers('x-file-name') rawFileName?: string,
    @Headers('x-media-caption') rawCaption?: string,
    @Headers('x-media-duration-seconds') rawDurationSeconds?: string,
    @Headers('x-upload-id') clientUploadId?: string
  ): Promise<ActivityPhotoResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );

    if (Buffer.isBuffer(req.body)) {
      const fileName =
        this.decodeOptionalHeaderValue(rawFileName) ?? 'activity_media.bin';
      const caption = this.decodeOptionalHeaderValue(rawCaption);
      const parsedDuration =
        rawDurationSeconds && rawDurationSeconds.trim().length > 0
          ? Number.parseFloat(rawDurationSeconds.trim())
          : null;
      return this.cropActivityService.uploadBinaryMediaToExistingActivity(
        actor,
        activityId,
        {
          fileName,
          mimeType: contentType,
          contentBytes: new Uint8Array(req.body),
          caption,
          durationSeconds:
            parsedDuration !== null && Number.isFinite(parsedDuration)
              ? parsedDuration
              : null,
          clientUploadId: clientUploadId?.trim() || undefined,
        }
      );
    }

    const jsonBody = req.body as ActivityPhotoAttachmentInputDto | undefined;
    if (jsonBody && typeof jsonBody === 'object' && 'base64Content' in jsonBody) {
      return this.cropActivityService.uploadPhotoToExistingActivity(
        actor,
        activityId,
        jsonBody
      );
    }

    throwFarmerDomainError({
      status: HttpStatus.BAD_REQUEST,
      errorCode: 'ERR_ACTIVITY_MEDIA_EMPTY',
      title: 'Empty Media Upload',
      farmerFriendlyDetail:
        'No media bytes were received. Please select a valid photo or MP4 video and try again.',
    });
  }

  @Post('activities/:activityId/media/:mediaId/playback-token')
  @HttpCode(HttpStatus.OK)
  public async createActivityMediaPlaybackToken(
    @Param('activityId') activityId: string,
    @Param('mediaId') mediaId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ActivityMediaPlaybackTokenResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.mintActivityMediaPlaybackToken(
      actor,
      activityId,
      mediaId
    );
  }

  @Get('activities/:activityId/media/:mediaId/stream')
  public async streamActivityMedia(
    @Param('activityId') activityId: string,
    @Param('mediaId') mediaId: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('pt') playbackToken?: string,
    @Query('token') queryToken?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<void> {
    let actor: RequestActorContext;
    if (playbackToken && playbackToken.trim().length > 0) {
      actor = await this.cropActivityService.verifyActivityMediaPlaybackToken(
        playbackToken,
        activityId,
        mediaId
      );
    } else {
      const resolvedAuth =
        authorization && authorization.trim().length > 0
          ? authorization
          : queryToken && queryToken.trim().length > 0
            ? `Bearer ${queryToken.trim()}`
            : undefined;
      actor = await this.extractActorContext(
        tenantId,
        userId,
        locale,
        resolvedAuth
      );
    }

    const media = await this.cropActivityService.getActivityMediaBinary(
      actor,
      activityId,
      mediaId
    );
    this.sendBinaryWithRangeSupport(
      req,
      res,
      media.binaryBuffer,
      media.mimeType,
      media.originalFileName
    );
  }

  @Get('activities/:activityId/photos/:photoId/content')
  public async getActivityPhotoContent(
    @Param('activityId') activityId: string,
    @Param('photoId') photoId: string,
    @Req() req: Request,
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('pt') playbackToken?: string,
    @Query('token') queryToken?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<void> {
    let actor: RequestActorContext;
    if (playbackToken && playbackToken.trim().length > 0) {
      actor = await this.cropActivityService.verifyActivityMediaPlaybackToken(
        playbackToken,
        activityId,
        photoId
      );
    } else {
      const resolvedAuth =
        authorization && authorization.trim().length > 0
          ? authorization
          : queryToken && queryToken.trim().length > 0
            ? `Bearer ${queryToken.trim()}`
            : undefined;
      actor = await this.extractActorContext(
        tenantId,
        userId,
        locale,
        resolvedAuth
      );
    }

    if (format === 'json') {
      const content = await this.cropActivityService.getActivityPhotoContent(
        actor,
        activityId,
        photoId
      );
      res.status(HttpStatus.OK).json(content);
      return;
    }

    const media = await this.cropActivityService.getActivityMediaBinary(
      actor,
      activityId,
      photoId
    );
    this.sendBinaryWithRangeSupport(
      req,
      res,
      media.binaryBuffer,
      media.mimeType,
      media.originalFileName
    );
  }

  @Delete('activities/:activityId/media/:mediaId')
  @HttpCode(HttpStatus.OK)
  public async deleteActivityMedia(
    @Param('activityId') activityId: string,
    @Param('mediaId') mediaId: string,
    @Query('reason') queryReason?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<DeleteActivityMediaResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.deleteActivityMedia(
      actor,
      activityId,
      mediaId,
      body?.reason ?? queryReason
    );
  }

  @Delete('activities/:activityId/photos/:photoId')
  @HttpCode(HttpStatus.OK)
  public async deleteActivityPhotoAlias(
    @Param('activityId') activityId: string,
    @Param('photoId') photoId: string,
    @Query('reason') queryReason?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<DeleteActivityMediaResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.deleteActivityMedia(
      actor,
      activityId,
      photoId,
      body?.reason ?? queryReason
    );
  }

  @Delete('activities/:activityId')
  @HttpCode(HttpStatus.OK)
  public async archiveFarmActivity(
    @Param('activityId') activityId: string,
    @Query('reason') queryReason?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<ArchiveFarmActivityResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.cropActivityService.archiveFarmActivity(
      actor,
      activityId,
      body?.reason ?? queryReason
    );
  }
}
