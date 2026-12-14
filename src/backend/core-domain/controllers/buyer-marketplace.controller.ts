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
import type {
  BuyerAccountOverviewResponseDto,
  BuyerDiscoveryResponseDto,
  BuyerDiscoverySortBy,
  BuyerListingDetailResponseDto,
  BuyerMarketplaceHomeResponseDto,
  BuyerMediaPlaybackTokenResponseDto,
  BuyerProduceCategory,
  BuyerProfileResponseDto,
  BuyerRegistrationSessionResponseDto,
  BuyerSavedListingItemDto,
  CancelEnquiryRequestDto,
  CreateBuyerProfileRequestDto,
  DeactivateBuyerProfileRequestDto,
  DeclineEnquiryRequestDto,
  EnquiryListResponseDto,
  MarketplaceEnquiryDetailDto,
  MarketplaceEnquiryStatus,
  ModerateBuyerOrEnquiryRequestDto,
  NotificationsListResponseDto,
  RegisterBuyerWithOtpDto,
  RequestBuyerOtpDto,
  RequestBuyerOtpResponseDto,
  RespondEnquiryRequestDto,
  SaveBuyerListingRequestDto,
  SubmitEnquiryRequestDto,
  SwitchToFarmerModeRequestDto,
  UpdateBuyerProfileRequestDto,
} from '../dto/buyer-marketplace.dto';
import type {
  AuthenticatedFarmerSessionResponseDto,
  RequestActorContext,
} from '../dto/core-domain.dto';
import type { ProduceQualityGrade } from '../dto/harvest-produce.dto';
import type {
  MarketplacePriceUnit,
  MarketplaceQuantityUnit,
} from '../dto/marketplace.dto';
import { BuyerMarketplaceService } from '../services/buyer-marketplace.service';
import { CoreDomainService } from '../services/core-domain.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1')
export class BuyerMarketplaceController {
  constructor(
    @Inject(BuyerMarketplaceService)
    private readonly buyerService: BuyerMarketplaceService,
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

  private async resolveBuyerMediaActor(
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
      return this.buyerService.verifyBuyerListingMediaPlaybackToken(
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

  // ==========================================================================
  // 1. BUYER AUTHENTICATION, REGISTRATION & ROLE SWITCHING
  // ==========================================================================
  @Post('buyer/auth/otp/request')
  @HttpCode(HttpStatus.OK)
  public async requestBuyerOtp(
    @Headers('x-locale') locale?: string,
    @Body() dto?: RequestBuyerOtpDto
  ): Promise<RequestBuyerOtpResponseDto> {
    const rawLocale = (locale ?? dto?.preferredLocale ?? 'en')
      .trim()
      .toLowerCase();
    const preferredLocale: SupportedFarmerLocale =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';
    return this.buyerService.requestBuyerRegistrationOtp({
      ...(dto ?? ({} as RequestBuyerOtpDto)),
      preferredLocale,
    });
  }

  @Post('buyer/auth/register')
  @HttpCode(HttpStatus.OK)
  public async registerOrSignInBuyer(
    @Headers('x-locale') locale?: string,
    @Body() dto?: RegisterBuyerWithOtpDto
  ): Promise<BuyerRegistrationSessionResponseDto> {
    const rawLocale = (locale ?? dto?.preferredLocale ?? 'en')
      .trim()
      .toLowerCase();
    const preferredLocale: SupportedFarmerLocale =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';
    return this.buyerService.registerOrSignInBuyerWithOtp({
      ...(dto ?? ({} as RegisterBuyerWithOtpDto)),
      preferredLocale,
    });
  }

  @Post('buyer/profiles/enable')
  @HttpCode(HttpStatus.CREATED)
  public async enableBuyerForSignedInUser(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateBuyerProfileRequestDto
  ): Promise<BuyerRegistrationSessionResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.enableBuyerAccountForSignedInUser(
      actor,
      dto ?? ({} as CreateBuyerProfileRequestDto),
      authorization
    );
  }

  @Post('buyer/mode/switch-to-farmer')
  @HttpCode(HttpStatus.OK)
  public async switchToFarmerMode(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: SwitchToFarmerModeRequestDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.switchToFarmerMode(
      actor,
      dto ?? {},
      authorization
    );
  }

  // ==========================================================================
  // 2. BUYER PROFILES (OVERVIEW, MULTIPLE PROFILES, UPDATE, DEACTIVATE)
  // ==========================================================================
  @Get('buyer/profiles')
  public async getBuyerAccountOverview(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<BuyerAccountOverviewResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.getBuyerAccountOverview(actor);
  }

  @Post('buyer/profiles')
  @HttpCode(HttpStatus.CREATED)
  public async createAdditionalBuyerProfile(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.createAdditionalBuyerProfile(
      actor,
      dto ?? ({} as CreateBuyerProfileRequestDto)
    );
  }

  @Patch('buyer/profiles/:profileId')
  public async updateBuyerProfile(
    @Param('profileId') profileId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.updateBuyerProfile(actor, profileId, dto ?? {});
  }

  @Post('buyer/profiles/:profileId/set-default')
  @HttpCode(HttpStatus.OK)
  public async setDefaultBuyerProfile(
    @Param('profileId') profileId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<BuyerProfileResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.setDefaultBuyerProfile(actor, profileId);
  }

  @Post('buyer/profiles/:profileId/deactivate')
  @HttpCode(HttpStatus.OK)
  public async deactivateBuyerProfile(
    @Param('profileId') profileId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: DeactivateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.deactivateBuyerProfile(actor, profileId, dto ?? {});
  }

  @Post('buyer/profiles/:profileId/moderate')
  @HttpCode(HttpStatus.OK)
  public async moderateBuyerProfile(
    @Param('profileId') profileId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: ModerateBuyerOrEnquiryRequestDto & { buyerTenantId?: string }
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.moderateBuyerProfile(
      actor,
      profileId,
      dto?.buyerTenantId ?? '',
      {
        action: dto?.action ?? 'FLAG',
        notes: dto?.notes ?? '',
      }
    );
  }

  // ==========================================================================
  // 3. BUYER MARKETPLACE HOME, EXTENDED SEARCH & LISTING DETAIL
  // ==========================================================================
  @Get('buyer/marketplace/home')
  public async getBuyerMarketplaceHome(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('buyerProfileId') buyerProfileId?: string
  ): Promise<BuyerMarketplaceHomeResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.getBuyerMarketplaceHome(actor, buyerProfileId);
  }

  @Get('buyer/marketplace/listings')
  public async searchBuyerDiscoveryListings(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('search') search?: string,
    @Query('cropName') cropName?: string,
    @Query('variety') variety?: string,
    @Query('category') category?: BuyerProduceCategory,
    @Query('qualityGrade') qualityGrade?: ProduceQualityGrade,
    @Query('state') state?: string,
    @Query('district') district?: string,
    @Query('taluka') taluka?: string,
    @Query('location') location?: string,
    @Query('unit') unit?: MarketplaceQuantityUnit,
    @Query('minAvailableKg') minAvailableKg?: string,
    @Query('maxMinOrderKg') maxMinOrderKg?: string,
    @Query('minPriceInr') minPriceInr?: string,
    @Query('maxPriceInr') maxPriceInr?: string,
    @Query('priceUnit') priceUnit?: MarketplacePriceUnit,
    @Query('availableOnDate') availableOnDate?: string,
    @Query('publishedSinceDays') publishedSinceDays?: string,
    @Query('verifiedOnly') verifiedOnly?: string,
    @Query('sortBy') sortBy?: BuyerDiscoverySortBy,
    @Query('buyerProfileId') buyerProfileId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ): Promise<BuyerDiscoveryResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    const parseNum = (v?: string): number | undefined =>
      v !== undefined && v.trim() !== '' ? Number.parseFloat(v) : undefined;
    const parseIntVal = (v?: string): number | undefined =>
      v !== undefined && v.trim() !== '' ? Number.parseInt(v, 10) : undefined;

    return this.buyerService.searchBuyerDiscoveryListings(actor, {
      search,
      cropName,
      variety,
      category,
      qualityGrade,
      state,
      district,
      taluka,
      location,
      unit,
      minAvailableKg: parseNum(minAvailableKg),
      maxMinOrderKg: parseNum(maxMinOrderKg),
      minPriceInr: parseNum(minPriceInr),
      maxPriceInr: parseNum(maxPriceInr),
      priceUnit,
      availableOnDate,
      publishedSinceDays: parseIntVal(publishedSinceDays),
      verifiedOnly: verifiedOnly === 'true',
      sortBy,
      buyerProfileId,
      limit: parseIntVal(limit),
      offset: parseIntVal(offset),
    });
  }

  @Get('buyer/marketplace/listings/:listingId')
  public async getBuyerListingDetail(
    @Param('listingId') listingId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('buyerProfileId') buyerProfileId?: string
  ): Promise<BuyerListingDetailResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.getBuyerListingDetail(
      actor,
      listingId,
      buyerProfileId
    );
  }

  @Post('buyer/marketplace/listings/:listingId/media/:mediaId/playback-token')
  @HttpCode(HttpStatus.OK)
  public async createBuyerMediaPlaybackToken(
    @Param('listingId') listingId: string,
    @Param('mediaId') mediaId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<BuyerMediaPlaybackTokenResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.mintBuyerListingMediaPlaybackToken(
      actor,
      listingId,
      mediaId
    );
  }

  @Get('buyer/marketplace/listings/:listingId/media/:mediaId/stream')
  public async streamBuyerListingMedia(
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
    await this.resolveBuyerMediaActor(
      listingId,
      mediaId,
      playbackToken,
      queryToken,
      tenantId,
      userId,
      locale,
      authorization
    );
    const media = await this.buyerService.getBuyerListingMediaBinary(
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

  @Get('buyer/marketplace/listings/:listingId/media/:mediaId/content')
  public async getBuyerListingMediaContent(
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
    await this.resolveBuyerMediaActor(
      listingId,
      mediaId,
      playbackToken,
      queryToken,
      tenantId,
      userId,
      locale,
      authorization
    );
    const media = await this.buyerService.getBuyerListingMediaBinary(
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

  // ==========================================================================
  // 4. BUYER SAVED LISTINGS (FAVOURITES)
  // ==========================================================================
  @Get('buyer/saved-listings')
  public async listSavedListings(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('buyerProfileId') buyerProfileId?: string
  ): Promise<{ readonly items: readonly BuyerSavedListingItemDto[] }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.listSavedListingsForBuyer(actor, buyerProfileId);
  }

  @Post('buyer/saved-listings')
  @HttpCode(HttpStatus.CREATED)
  public async saveListing(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: SaveBuyerListingRequestDto
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.saveListingForBuyer(
      actor,
      dto ?? ({} as SaveBuyerListingRequestDto)
    );
  }

  @Delete('buyer/saved-listings/:listingId')
  @HttpCode(HttpStatus.OK)
  public async removeSavedListing(
    @Param('listingId') listingId: string,
    @Query('buyerProfileId') buyerProfileId?: string,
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
    return this.buyerService.removeSavedListingForBuyer(
      actor,
      listingId,
      buyerProfileId
    );
  }

  // ==========================================================================
  // 5. BUYER ENQUIRIES
  // ==========================================================================
  @Post('buyer/enquiries')
  @HttpCode(HttpStatus.CREATED)
  public async submitEnquiry(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: SubmitEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.submitBuyerEnquiry(
      actor,
      dto ?? ({} as SubmitEnquiryRequestDto)
    );
  }

  @Get('buyer/enquiries')
  public async listBuyerEnquiries(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('buyerProfileId') buyerProfileId?: string,
    @Query('status') status?: MarketplaceEnquiryStatus | 'ALL',
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ): Promise<EnquiryListResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.listBuyerEnquiries(actor, {
      buyerProfileId,
      status,
      limit: limit ? Number.parseInt(limit, 10) : undefined,
      offset: offset ? Number.parseInt(offset, 10) : undefined,
    });
  }

  @Get('buyer/enquiries/:enquiryId')
  public async getBuyerEnquiryDetail(
    @Param('enquiryId') enquiryId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<MarketplaceEnquiryDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.getBuyerEnquiryDetail(actor, enquiryId);
  }

  @Post('buyer/enquiries/:enquiryId/cancel')
  @HttpCode(HttpStatus.OK)
  public async cancelBuyerEnquiry(
    @Param('enquiryId') enquiryId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CancelEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.cancelBuyerEnquiry(actor, enquiryId, dto ?? {});
  }

  // ==========================================================================
  // 6. FARMER INCOMING ENQUIRIES
  // ==========================================================================
  @Get('marketplace/enquiries/incoming')
  public async listFarmerIncomingEnquiries(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('status') status?: MarketplaceEnquiryStatus | 'ALL',
    @Query('listingId') listingId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ): Promise<EnquiryListResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.listFarmerIncomingEnquiries(actor, {
      status,
      listingId,
      limit: limit ? Number.parseInt(limit, 10) : undefined,
      offset: offset ? Number.parseInt(offset, 10) : undefined,
    });
  }

  @Get('marketplace/enquiries/incoming/:enquiryId')
  public async getFarmerIncomingEnquiryDetail(
    @Param('enquiryId') enquiryId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<MarketplaceEnquiryDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.getFarmerIncomingEnquiryDetail(actor, enquiryId);
  }

  @Post('marketplace/enquiries/incoming/:enquiryId/respond')
  @HttpCode(HttpStatus.OK)
  public async respondToIncomingEnquiry(
    @Param('enquiryId') enquiryId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: RespondEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.respondToIncomingEnquiry(
      actor,
      enquiryId,
      dto ?? ({} as RespondEnquiryRequestDto)
    );
  }

  @Post('marketplace/enquiries/incoming/:enquiryId/decline')
  @HttpCode(HttpStatus.OK)
  public async declineIncomingEnquiry(
    @Param('enquiryId') enquiryId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: DeclineEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.declineIncomingEnquiry(
      actor,
      enquiryId,
      dto ?? ({} as DeclineEnquiryRequestDto)
    );
  }

  // ==========================================================================
  // 7. IN-APP NOTIFICATIONS (BUYER & FARMER)
  // ==========================================================================
  @Get('notifications')
  public async listNotifications(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('limit') limit?: string
  ): Promise<NotificationsListResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.buyerService.listNotifications(
      actor,
      limit ? Number.parseInt(limit, 10) : 30
    );
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(HttpStatus.OK)
  public async markNotificationRead(
    @Param('notificationId') notificationId: string,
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
    return this.buyerService.markNotificationRead(actor, notificationId);
  }

  @Post('notifications/read-all')
  @HttpCode(HttpStatus.OK)
  public async markAllNotificationsRead(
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
    return this.buyerService.markAllNotificationsRead(actor);
  }
}
