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
  AddLandRelationshipRequestDto,
  AssignFarmManagementRequestDto,
  BootstrapFarmerWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  FarmerUserAccountResponseDto,
  FarmerWorkspaceBootstrapResponseDto,
  FarmManagementAssignmentResponseDto,
  FarmResponseDto,
  LandParcelResponseDto,
  LandRelationshipResponseDto,
  PaginatedListResponse,
  PlotResponseDto,
  RegisterTenantMemberRequestDto,
  RequestActorContext,
  UpdateFarmRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
} from '../dto/core-domain.dto';
import { CoreDomainService } from '../services/core-domain.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * WU-P0-31 Core Domain REST API Controller (`/api/v1`)
 * Provides farmer-friendly APIs for workspace onboarding, team membership,
 * Farm CRUD, Land Parcel CRUD & lifecycle transitions, Land Ownership relationships,
 * and Plot CRUD with WGS84 spatial validation.
 */
@Controller('api/v1')
export class CoreDomainController {
  constructor(
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService
  ) {}

  private extractActorContext(
    tenantIdHeader?: string,
    userIdHeader?: string,
    localeHeader?: string
  ): RequestActorContext {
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
  // 1. WORKSPACE BOOTSTRAP & TEAM MEMBERS
  // ==========================================================================
  @Post('workspaces/bootstrap')
  @HttpCode(HttpStatus.CREATED)
  public async bootstrapWorkspace(
    @Body() dto: BootstrapFarmerWorkspaceRequestDto
  ): Promise<FarmerWorkspaceBootstrapResponseDto> {
    return this.domainService.bootstrapFarmerWorkspace(dto);
  }

  @Post('members')
  @HttpCode(HttpStatus.CREATED)
  public async registerMember(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: RegisterTenantMemberRequestDto
  ): Promise<FarmerUserAccountResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.registerTenantMember(
      actor,
      dto ?? ({} as RegisterTenantMemberRequestDto)
    );
  }

  // ==========================================================================
  // 2. FARMS & OPERATIONAL MANAGEMENT ASSIGNMENTS
  // ==========================================================================
  @Post('farms')
  @HttpCode(HttpStatus.CREATED)
  public async createFarm(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: CreateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.createFarm(
      actor,
      dto ?? ({} as CreateFarmRequestDto)
    );
  }

  @Get('farms')
  public async listFarms(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<FarmResponseDto>> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.listFarms(
      actor,
      page ? Number.parseInt(page, 10) : 1,
      pageSize ? Number.parseInt(pageSize, 10) : 20
    );
  }

  @Get('farms/:farmId')
  public async getFarm(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Query('includeFinancials') includeFinancials?: string
  ): Promise<FarmResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.getFarmById(
      actor,
      farmId,
      includeFinancials === 'true'
    );
  }

  @Patch('farms/:farmId')
  public async updateFarm(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: UpdateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.updateFarm(actor, farmId, dto ?? {});
  }

  @Post('farms/:farmId/assignments')
  @HttpCode(HttpStatus.CREATED)
  public async assignFarmManagement(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: AssignFarmManagementRequestDto
  ): Promise<FarmManagementAssignmentResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.assignFarmManagement(
      actor,
      farmId,
      dto ?? ({} as AssignFarmManagementRequestDto)
    );
  }

  // ==========================================================================
  // 3. LAND PARCELS, LIFECYCLE & LAND OWNERSHIP RELATIONSHIPS
  // ==========================================================================
  @Post('parcels')
  @HttpCode(HttpStatus.CREATED)
  public async createParcel(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: CreateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.createLandParcel(
      actor,
      dto ?? ({} as CreateLandParcelRequestDto)
    );
  }

  @Get('parcels')
  public async listParcels(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Query('farmId') farmId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<LandParcelResponseDto>> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.listLandParcels(
      actor,
      farmId,
      page ? Number.parseInt(page, 10) : 1,
      pageSize ? Number.parseInt(pageSize, 10) : 20
    );
  }

  @Get('parcels/:parcelId')
  public async getParcel(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string
  ): Promise<LandParcelResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.getLandParcelById(actor, parcelId);
  }

  @Patch('parcels/:parcelId')
  public async updateParcel(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: UpdateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.updateLandParcel(actor, parcelId, dto ?? {});
  }

  @Post('parcels/:parcelId/relationships')
  @HttpCode(HttpStatus.CREATED)
  public async addLandRelationship(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: AddLandRelationshipRequestDto
  ): Promise<LandRelationshipResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.addLandRelationship(
      actor,
      parcelId,
      dto ?? ({} as AddLandRelationshipRequestDto)
    );
  }

  @Post('parcels/:parcelId/check-eligibility')
  @HttpCode(HttpStatus.OK)
  public async checkParcelWorkflowEligibility(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body()
    body?: {
      workflow:
        | 'MARKETPLACE_LISTING'
        | 'ORGANIC_CERTIFICATION'
        | 'STANDALONE_ESTATE_ACTIVATION';
    }
  ): Promise<{
    eligible: true;
    parcelId: string;
    lifecycleStatus: 'VERIFIED';
  }> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.assertParcelEligibleForAdvancedWorkflow(
      actor,
      parcelId,
      body?.workflow ?? 'MARKETPLACE_LISTING'
    );
  }

  // ==========================================================================
  // 4. CULTIVATION PLOTS
  // ==========================================================================
  @Post('plots')
  @HttpCode(HttpStatus.CREATED)
  public async createPlot(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: CreatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.createPlot(
      actor,
      dto ?? ({} as CreatePlotRequestDto)
    );
  }

  @Get('plots')
  public async listPlots(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Query('farmId') farmId?: string,
    @Query('parcelId') parcelId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<PlotResponseDto>> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.listPlots(
      actor,
      { farmId, parcelId },
      page ? Number.parseInt(page, 10) : 1,
      pageSize ? Number.parseInt(pageSize, 10) : 20
    );
  }

  @Get('plots/:plotId')
  public async getPlot(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string
  ): Promise<PlotResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.getPlotById(actor, plotId);
  }

  @Patch('plots/:plotId')
  public async updatePlot(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Body() dto?: UpdatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const actor = this.extractActorContext(tenantId, userId, locale);
    return this.domainService.updatePlot(actor, plotId, dto ?? {});
  }
}
