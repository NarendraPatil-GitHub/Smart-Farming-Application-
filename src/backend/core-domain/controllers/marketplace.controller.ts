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
import { RequestActorContext } from '../dto/core-domain.dto';
import { ProduceQualityGrade } from '../dto/harvest-produce.dto';
import {
  CreateMarketplaceListingRequestDto,
  DeleteMarketplaceListingResponseDto,
  DeleteMarketplaceMediaResponseDto,
  EligibleProduceLotForListingDto,
  MarketplaceDashboardResponseDto,
  MarketplaceDiscoveryResponseDto,
  MarketplaceListingMediaDto,
  MarketplaceListingResponseDto,
  MarketplaceListingStatus,
  MarketplaceMediaPlaybackTokenResponseDto,
  MarketplaceQuantityUnit,
  ModerateMarketplaceListingRequestDto,
  TransitionMarketplaceListingStatusRequestDto,
  UpdateMarketplaceListingRequestDto,
} from '../dto/marketplace.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { MarketplaceService } from '../services/marketplace.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1/marketplace')
export class MarketplaceController {
  constructor(
    @Inject(MarketplaceService)
    private readonly marketplaceService: MarketplaceService,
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
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${safeDispositionName}"`
    );

    const rangeHeader = req.headers.range;
    if (!rangeHeader) {
      res.setHeader('Content-Length', String(totalLength));
      res.status(HttpStatus.OK).send(binaryBuffer);
      return;
    }

    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match) {
      res.setHeader('Content-Range', `bytes */${totalLength}`);
      res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
      return;
    }

    const startRaw = match[1];
    const endRaw = match[2];
    let start: number;
    let end: number;

    if (startRaw === '' && endRaw !== '') {
      const suffixLen = Number.parseInt(endRaw, 10);
      start = Math.max(0, totalLength - suffixLen);
      end = totalLength - 1;
    } else {
      start = startRaw === '' ? 0 : Number.parseInt(startRaw, 10);
      end =
        endRaw === ''
          ? totalLength - 1
          : Math.min(totalLength - 1, Number.parseInt(endRaw, 10));
    }

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= totalLength ||
      end < start
    ) {
      res.setHeader('Content-Range', `bytes */${totalLength}`);
      res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).end();
      return;
    }

    const chunk = binaryBuffer.subarray(start, end + 1);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalLength}`);
    res.setHeader('Content-Length', String(chunk.byteLength));
    res.status(HttpStatus.PARTIAL_CONTENT).send(chunk);
  }

  // ==========================================================================
  // 1. ELIGIBLE PRODUCE LOTS FOR LISTING CREATION
  // ==========================================================================
  @Get('eligible-produce-lots')
  public async getEligibleProduceLots(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string
  ): Promise<{ readonly items: readonly EligibleProduceLotForListingDto[] }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    const items = await this.marketplaceService.getEligibleProduceLots(
      actor,
      farmId
    );
    return { items };
  }

  // ==========================================================================
  // 2. FARMER MARKETPLACE DASHBOARD & LISTING CRUD
  // ==========================================================================
  @Get('listings')
  public async getMarketplaceDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('status') status?: MarketplaceListingStatus | 'ALL' | 'WITHDRAWN_OR_ARCHIVED',
    @Query('farmId') farmId?: string,
    @Query('produceLotId') produceLotId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ): Promise<MarketplaceDashboardResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.getMarketplaceDashboard(actor, {
      status,
      farmId,
      produceLotId,
      search,
      limit: limit ? Number.parseInt(limit, 10) : undefined,
      offset: offset ? Number.parseInt(offset, 10) : undefined,
    });
  }

  @Post('listings')
  @HttpCode(HttpStatus.CREATED)
  public async createProduceListing(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    if (!dto) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_EMPTY_REQUEST_BODY',
        title: 'Missing Listing Details',
        farmerFriendlyDetail: 'Please fill in the produce listing details.',
      });
    }
    return this.marketplaceService.createProduceListing(actor, dto);
  }

  @Get('listings/:listingId')
  public async getListingById(
    @Param('listingId') listingId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<MarketplaceListingResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.getListingById(actor, listingId);
  }

  @Patch('listings/:listingId')
  public async updateProduceListing(
    @Param('listingId') listingId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.updateProduceListing(actor, listingId, dto ?? {});
  }

  @Post('listings/:listingId/transition')
  @HttpCode(HttpStatus.OK)
  public async transitionListingStatus(
    @Param('listingId') listingId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: TransitionMarketplaceListingStatusRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    if (!dto?.action) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_MISSING_LIFECYCLE_ACTION',
        title: 'Action Required',
        farmerFriendlyDetail: 'Please specify the listing status action.',
      });
    }
    return this.marketplaceService.transitionListingStatus(actor, listingId, dto);
  }

  @Post('listings/:listingId/moderate')
  @HttpCode(HttpStatus.OK)
  public async moderateListing(
    @Param('listingId') listingId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: ModerateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    if (!dto?.decision) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_MODERATION_DECISION',
        title: 'Moderation Decision Required',
        farmerFriendlyDetail: 'Please select APPROVE or REJECT.',
      });
    }
    return this.marketplaceService.moderateListing(actor, listingId, dto);
  }

  @Delete('listings/:listingId')
  @HttpCode(HttpStatus.OK)
  public async deleteListing(
    @Param('listingId') listingId: string,
    @Query('reason') queryReason?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<DeleteMarketplaceListingResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.deleteListing(
      actor,
      listingId,
      body?.reason ?? queryReason
    );
  }

  // ==========================================================================
  // 3. LISTING MEDIA UPLOAD, STREAMING, PLAYBACK TOKEN & DELETION
  // ==========================================================================
  @Post('listings/:listingId/media')
  @HttpCode(HttpStatus.CREATED)
  public async uploadListingMedia(
    @Param('listingId') listingId: string,
    @Req() req: Request,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Headers('x-media-filename') rawFileName?: string,
    @Headers('x-file-name') legacyFileName?: string,
    @Headers('x-media-caption') rawCaption?: string,
    @Headers('x-media-is-primary') rawIsPrimary?: string,
    @Headers('content-type') contentTypeHeader?: string
  ): Promise<MarketplaceListingMediaDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );

    if (Buffer.isBuffer(req.body) && req.body.byteLength > 0) {
      const mimeType = (contentTypeHeader ?? 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const headerName = rawFileName || legacyFileName;
      const fallbackExt =
        mimeType === 'image/png'
          ? 'png'
          : mimeType === 'image/webp'
            ? 'webp'
            : mimeType.startsWith('video/')
              ? 'mp4'
              : 'jpg';
      const fileName = headerName
        ? decodeURIComponent(headerName)
        : `produce-media.${fallbackExt}`;
      const caption = rawCaption ? decodeURIComponent(rawCaption) : undefined;
      return this.marketplaceService.uploadListingMediaBinary(actor, listingId, {
        fileName,
        mimeType,
        contentBytes: new Uint8Array(req.body),
        caption,
        isPrimary: rawIsPrimary === 'true',
      });
    }

    const jsonBody = req.body as
      | {
          fileName?: string;
          mimeType?: string;
          base64Content?: string;
          caption?: string;
          isPrimary?: boolean;
        }
      | undefined;
    if (jsonBody && typeof jsonBody === 'object' && jsonBody.base64Content) {
      const bytes = Buffer.from(jsonBody.base64Content, 'base64');
      return this.marketplaceService.uploadListingMediaBinary(actor, listingId, {
        fileName: jsonBody.fileName ?? 'produce-photo.jpg',
        mimeType: jsonBody.mimeType ?? 'image/jpeg',
        contentBytes: new Uint8Array(bytes),
        caption: jsonBody.caption,
        isPrimary: jsonBody.isPrimary,
      });
    }

    throwFarmerDomainError({
      status: HttpStatus.BAD_REQUEST,
      errorCode: 'ERR_LISTING_MEDIA_EMPTY',
      title: 'Empty Media Upload',
      farmerFriendlyDetail:
        'No photo or video bytes were received. Please select a valid file and try again.',
    });
  }

  @Post('listings/:listingId/media/:mediaId/playback-token')
  @HttpCode(HttpStatus.OK)
  public async createListingMediaPlaybackToken(
    @Param('listingId') listingId: string,
    @Param('mediaId') mediaId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<MarketplaceMediaPlaybackTokenResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.mintListingMediaPlaybackToken(
      actor,
      listingId,
      mediaId
    );
  }

  @Get('listings/:listingId/media/:mediaId/stream')
  public async streamListingMedia(
    @Param('listingId') listingId: string,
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
    const actor = await this.resolveMediaActor(
      listingId,
      mediaId,
      playbackToken,
      queryToken,
      tenantId,
      userId,
      locale,
      authorization
    );
    const media = await this.marketplaceService.getListingMediaBinary(
      actor,
      listingId,
      mediaId
    );
    this.sendBinaryWithRangeSupport(
      req,
      res,
      media.binaryBuffer,
      media.mimeType,
      media.fileName
    );
  }

  @Get('listings/:listingId/media/:mediaId/content')
  public async getListingMediaContent(
    @Param('listingId') listingId: string,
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
    const actor = await this.resolveMediaActor(
      listingId,
      mediaId,
      playbackToken,
      queryToken,
      tenantId,
      userId,
      locale,
      authorization
    );
    const media = await this.marketplaceService.getListingMediaBinary(
      actor,
      listingId,
      mediaId
    );
    this.sendBinaryWithRangeSupport(
      req,
      res,
      media.binaryBuffer,
      media.mimeType,
      media.fileName
    );
  }

  private async resolveMediaActor(
    listingId: string,
    mediaId: string,
    playbackToken?: string,
    queryToken?: string,
    tenantId?: string,
    userId?: string,
    locale?: string,
    authorization?: string
  ): Promise<RequestActorContext> {
    if (playbackToken && playbackToken.trim().length > 0) {
      return this.marketplaceService.verifyListingMediaPlaybackToken(
        playbackToken,
        listingId,
        mediaId
      );
    }
    const resolvedAuth =
      authorization && authorization.trim().length > 0
        ? authorization
        : queryToken && queryToken.trim().length > 0
          ? `Bearer ${queryToken.trim()}`
          : undefined;
    return this.extractActorContext(tenantId, userId, locale, resolvedAuth);
  }

  @Delete('listings/:listingId/media/:mediaId')
  @HttpCode(HttpStatus.OK)
  public async deleteListingMedia(
    @Param('listingId') listingId: string,
    @Param('mediaId') mediaId: string,
    @Query('reason') queryReason?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<DeleteMarketplaceMediaResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.deleteListingMedia(
      actor,
      listingId,
      mediaId,
      body?.reason ?? queryReason
    );
  }

  // ==========================================================================
  // 4. BUYER DISCOVERY READINESS ENDPOINT (PUBLISHED-ONLY, ZERO PRIVATE PII)
  // ==========================================================================
  @Get('discovery/listings')
  public async searchDiscoveryListings(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('search') search?: string,
    @Query('cropName') cropName?: string,
    @Query('qualityGrade') qualityGrade?: ProduceQualityGrade,
    @Query('location') location?: string,
    @Query('unit') unit?: MarketplaceQuantityUnit,
    @Query('minPriceInr') minPriceInr?: string,
    @Query('maxPriceInr') maxPriceInr?: string,
    @Query('availableOnDate') availableOnDate?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ): Promise<MarketplaceDiscoveryResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.marketplaceService.searchPublishedDiscoveryListings(actor, {
      search,
      cropName,
      qualityGrade,
      location,
      unit,
      minPriceInr:
        minPriceInr !== undefined && minPriceInr.trim() !== ''
          ? Number.parseFloat(minPriceInr)
          : undefined,
      maxPriceInr:
        maxPriceInr !== undefined && maxPriceInr.trim() !== ''
          ? Number.parseFloat(maxPriceInr)
          : undefined,
      availableOnDate,
      limit: limit ? Number.parseInt(limit, 10) : undefined,
      offset: offset ? Number.parseInt(offset, 10) : undefined,
    });
  }
}
