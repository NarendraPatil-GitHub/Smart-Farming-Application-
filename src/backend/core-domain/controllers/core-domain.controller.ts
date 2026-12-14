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
  AddFarmStaffMemberRequestDto,
  AddLandRelationshipRequestDto,
  AssignFarmManagementRequestDto,
  AuthenticatedFarmerSessionResponseDto,
  AuthorizedFarmSummaryDto,
  AuthorizedWorkspaceSummaryDto,
  BootstrapFarmerWorkspaceRequestDto,
  CreateAdditionalWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  FarmerUserAccountResponseDto,
  FarmerWorkspaceBootstrapResponseDto,
  FarmManagementAssignmentResponseDto,
  FarmResponseDto,
  FarmStaffMemberResponseDto,
  LandParcelResponseDto,
  LandRelationshipResponseDto,
  PaginatedListResponse,
  PlotResponseDto,
  RegisterTenantMemberRequestDto,
  RequestActorContext,
  RequestLoginOtpDto,
  RequestLoginOtpResponseDto,
  SelectActiveFarmRequestDto,
  SwitchWorkspaceRequestDto,
  UpdateFarmRequestDto,
  UpdateFarmStaffAssignmentRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
  VerifyLoginOtpDto,
  VoiceTranscribeRequestDto,
  VoiceTranscribeResponseDto,
} from '../dto/core-domain.dto';
import { CoreDomainService } from '../services/core-domain.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * WU-P0-31 & GC-01 Core Domain REST API Controller (`/api/v1`)
 * Provides farmer-friendly APIs for OTP authentication, persistent session management,
 * authorized workspace switching, voice STT draft transcription, workspace onboarding,
 * team membership, Farm CRUD, Land Parcel CRUD & lifecycle transitions,
 * Land Ownership relationships, and Plot CRUD with WGS84 spatial validation.
 */
@Controller('api/v1')
export class CoreDomainController {
  constructor(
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
  // 0. GC-01 OTP AUTHENTICATION, SESSIONS, WORKSPACE SWITCHING & VOICE STT
  // ==========================================================================
  @Post('auth/otp/request')
  @HttpCode(HttpStatus.OK)
  public async requestOtp(
    @Headers('x-locale') locale?: string,
    @Body() dto?: RequestLoginOtpDto
  ): Promise<RequestLoginOtpResponseDto> {
    const rawLocale = (locale ?? dto?.preferredLocale ?? 'en')
      .trim()
      .toLowerCase();
    const preferredLocale: SupportedFarmerLocale =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';
    return this.domainService.requestLoginOtp({
      ...(dto ?? ({} as RequestLoginOtpDto)),
      preferredLocale,
    });
  }

  @Post('auth/otp/verify')
  @HttpCode(HttpStatus.OK)
  public async verifyOtp(
    @Headers('x-locale') locale?: string,
    @Body() dto?: VerifyLoginOtpDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const rawLocale = (locale ?? dto?.preferredLocale ?? 'en')
      .trim()
      .toLowerCase();
    const preferredLocale: SupportedFarmerLocale =
      rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';
    return this.domainService.verifyLoginOtp({
      ...(dto ?? ({} as VerifyLoginOtpDto)),
      preferredLocale,
    });
  }

  @Get('auth/session')
  public async getSession(
    @Headers('authorization') authorization?: string,
    @Headers('x-locale') locale?: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    return this.domainService.getAuthenticatedSession(authorization, locale);
  }

  @Post('auth/logout')
  @HttpCode(HttpStatus.OK)
  public async logoutSession(
    @Headers('authorization') authorization?: string,
    @Headers('x-locale') locale?: string
  ) {
    return this.domainService.logoutAuthenticatedSession(authorization, locale);
  }

  @Get('auth/workspaces')
  public async listAuthorizedWorkspaces(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<{
    activeTenantId: string;
    workspaces: readonly AuthorizedWorkspaceSummaryDto[];
  }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.listAuthorizedWorkspaces(actor);
  }

  @Get('auth/authorized-farms')
  public async listAuthorizedFarms(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('activeFarmId') activeFarmId?: string
  ): Promise<{
    activeTenantId: string;
    activeFarmId: string | null;
    requiresFarmSelection: boolean;
    authorizedFarms: readonly AuthorizedFarmSummaryDto[];
  }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.listAuthorizedFarmsForAuthenticatedUser(
      actor,
      activeFarmId
    );
  }

  @Post('auth/select-farm')
  @HttpCode(HttpStatus.OK)
  public async selectActiveFarm(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: SelectActiveFarmRequestDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.selectActiveFarmForSession(
      actor,
      dto ?? ({} as SelectActiveFarmRequestDto),
      authorization
    );
  }

  @Post('auth/workspaces/switch')
  @HttpCode(HttpStatus.OK)
  public async switchWorkspace(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: SwitchWorkspaceRequestDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.switchActiveWorkspace(
      actor,
      dto ?? ({} as SwitchWorkspaceRequestDto),
      authorization
    );
  }

  @Post('auth/workspaces/create-additional')
  @HttpCode(HttpStatus.CREATED)
  public async createAdditionalWorkspace(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateAdditionalWorkspaceRequestDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.createAdditionalWorkspaceForAuthenticatedFarmer(
      actor,
      dto ?? ({} as CreateAdditionalWorkspaceRequestDto),
      authorization
    );
  }

  @Post('voice/transcribe')
  @HttpCode(HttpStatus.OK)
  public async transcribeVoiceDraft(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: VoiceTranscribeRequestDto
  ): Promise<VoiceTranscribeResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.transcribeFarmerVoiceDraft(
      actor,
      dto ?? { locale: actor.locale }
    );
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
    @Headers('authorization') authorization?: string,
    @Body() dto?: RegisterTenantMemberRequestDto
  ): Promise<FarmerUserAccountResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<FarmResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Query('includeFinancials') includeFinancials?: string
  ): Promise<FarmResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.updateFarm(actor, farmId, dto ?? {});
  }

  @Post('farms/:farmId/archive')
  @HttpCode(HttpStatus.OK)
  public async archiveFarm(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<FarmResponseDto & { readonly alreadyArchived: boolean }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.archiveFarm(actor, farmId, body?.reason);
  }

  @Post('farms/:farmId/assignments')
  @HttpCode(HttpStatus.CREATED)
  public async assignFarmManagement(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: AssignFarmManagementRequestDto
  ): Promise<FarmManagementAssignmentResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.assignFarmManagement(
      actor,
      farmId,
      dto ?? ({} as AssignFarmManagementRequestDto)
    );
  }

  @Get('farms/:farmId/staff')
  public async listFarmStaff(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly FarmStaffMemberResponseDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.listFarmStaffMembers(actor, farmId);
  }

  @Post('farms/:farmId/staff')
  @HttpCode(HttpStatus.CREATED)
  public async addFarmStaff(
    @Param('farmId') farmId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: AddFarmStaffMemberRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.addFarmStaffMember(
      actor,
      farmId,
      dto ?? ({} as AddFarmStaffMemberRequestDto)
    );
  }

  @Patch('farms/:farmId/staff/:assignmentId')
  public async updateFarmStaff(
    @Param('farmId') farmId: string,
    @Param('assignmentId') assignmentId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateFarmStaffAssignmentRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.updateFarmStaffAssignment(
      actor,
      farmId,
      assignmentId,
      dto ?? ({} as UpdateFarmStaffAssignmentRequestDto)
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
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<LandParcelResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<LandParcelResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.getLandParcelById(actor, parcelId);
  }

  @Patch('parcels/:parcelId')
  public async updateParcel(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.updateLandParcel(actor, parcelId, dto ?? {});
  }

  @Post('parcels/:parcelId/archive')
  @HttpCode(HttpStatus.OK)
  public async archiveParcel(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<LandParcelResponseDto & { readonly alreadyArchived: boolean }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.archiveLandParcel(actor, parcelId, body?.reason);
  }

  @Post('parcels/:parcelId/relationships')
  @HttpCode(HttpStatus.CREATED)
  public async addLandRelationship(
    @Param('parcelId') parcelId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: AddLandRelationshipRequestDto
  ): Promise<LandRelationshipResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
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
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Body() dto?: CreatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('authorization') authorization?: string,
    @Query('farmId') farmId?: string,
    @Query('parcelId') parcelId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string
  ): Promise<PaginatedListResponse<PlotResponseDto>> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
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
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<PlotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.getPlotById(actor, plotId);
  }

  @Patch('plots/:plotId')
  public async updatePlot(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() dto?: UpdatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.updatePlot(actor, plotId, dto ?? {});
  }

  @Post('plots/:plotId/archive')
  @HttpCode(HttpStatus.OK)
  public async archivePlot(
    @Param('plotId') plotId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Body() body?: { reason?: string }
  ): Promise<PlotResponseDto & { readonly alreadyArchived: boolean }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.domainService.archivePlot(actor, plotId, body?.reason);
  }
}
