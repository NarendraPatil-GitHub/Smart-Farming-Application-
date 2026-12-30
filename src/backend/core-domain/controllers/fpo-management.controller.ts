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
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminReviewFpoRegistrationRequestDto,
  CreateCollectionCentreRequestDto,
  CreateCollectionScheduleRequestDto,
  CreateCollectiveProduceListingRequestDto,
  CreateMemberAssetAssociationRequestDto,
  CreateMemberFinancialAllocationRequestDto,
  CreateOrUpdateFpoOrganisationRequestDto,
  DecideGovernanceApprovalRequestDto,
  InviteFpoMemberRequestDto,
  JoinFpoRequestDto,
  ManageFpoMemberRequestDto,
  RecordInputProcurementDistributionRequestDto,
  RecordProduceAggregationRequestDto,
  RequestInventoryMovementOrAdjustmentRequestDto,
  UpdateAssetAssociationStatusRequestDto,
  UploadFpoDocumentRequestDto,
} from '../dto/fpo-management.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { FpoManagementService } from '../services/fpo-management.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1/fpo')
export class FpoManagementController {
  constructor(
    @Inject(FpoManagementService)
    private readonly fpoService: FpoManagementService,
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService
  ) {}

  private resolveLocale(localeHeader?: string): SupportedFarmerLocale {
    return localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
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
      process.env.NODE_ENV === 'test' &&
      tenantIdHeader &&
      userIdHeader &&
      UUID_REGEX.test(tenantIdHeader.trim()) &&
      UUID_REGEX.test(userIdHeader.trim())
    ) {
      return {
        tenantId: tenantIdHeader.trim(),
        userId: userIdHeader.trim(),
        locale: this.resolveLocale(localeHeader),
      };
    }

    throwFarmerDomainError({
      status: HttpStatus.UNAUTHORIZED,
      errorCode: 'ERR_AUTH_REQUIRED',
      title: 'Sign-In Required',
      farmerFriendlyDetail: 'Please sign in to access the FPO & Farmer Group Management Platform.',
    });
  }

  // ============================================================================
  // 1. ORGANISATION REGISTRATION, DISCOVERY, VERIFICATION & PRIVATE DOCUMENTS
  // ============================================================================

  @Post('organisations')
  @HttpCode(HttpStatus.CREATED)
  public async createOrUpdateOrganisation(
    @Body() body: CreateOrUpdateFpoOrganisationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.createOrUpdateOrganisation(actor, body);
  }

  @Post('organisations/:groupId/submit-verification')
  @HttpCode(HttpStatus.OK)
  public async submitVerification(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.submitOrganisationForVerification(actor, groupId);
  }

  @Get('organisations/mine')
  public async listMyOrganisations(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listMyOrganisations(actor);
  }

  @Get('organisations/discover')
  public async discoverOrganisations(
    @Query('state') state?: string,
    @Query('district') district?: string,
    @Query('groupType') groupType?: string,
    @Query('search') search?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.discoverOrganisations(actor, { state, district, groupType, search });
  }

  @Get('organisations/:groupId')
  public async getOrganisationDetail(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.getOrganisationDetail(actor, groupId);
  }

  @Get('admin/organisations')
  public async adminListOrganisations(
    @Query('status') status?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.adminListOrganisations(actor, status);
  }

  @Post('admin/organisations/:groupId/review')
  @HttpCode(HttpStatus.OK)
  public async adminReviewOrganisation(
    @Param('groupId') groupId: string,
    @Body() body: AdminReviewFpoRegistrationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.adminReviewOrganisation(actor, groupId, body);
  }

  @Post('documents')
  @HttpCode(HttpStatus.CREATED)
  public async uploadDocument(
    @Body() body: UploadFpoDocumentRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.uploadDocument(actor, body);
  }

  @Get('organisations/:groupId/documents')
  public async listDocuments(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listDocuments(actor, groupId);
  }

  @Get('organisations/:groupId/documents/:documentId/download')
  public async downloadDocument(
    @Param('groupId') groupId: string,
    @Param('documentId') documentId: string,
    @Res() res: Response,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const file = await this.fpoService.downloadDocument(actor, groupId, documentId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(HttpStatus.OK).send(file.buffer);
  }

  // ============================================================================
  // 2. MEMBERSHIP LIFECYCLE, ROLES & MEMBER SELF-SERVICE SUMMARY
  // ============================================================================

  @Get('me/summary')
  public async getMemberPersonalSummary(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.getMemberPersonalSummary(actor);
  }

  @Post('organisations/:groupId/members/invite')
  @HttpCode(HttpStatus.CREATED)
  public async inviteMember(
    @Param('groupId') groupId: string,
    @Body() body: InviteFpoMemberRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.inviteMemberByPhone(actor, groupId, body);
  }

  @Post('organisations/:groupId/members/join-request')
  @HttpCode(HttpStatus.CREATED)
  public async requestToJoin(
    @Param('groupId') groupId: string,
    @Body() body: JoinFpoRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.requestToJoinOrganisation(actor, groupId, body);
  }

  @Post('organisations/:groupId/members/accept-invitation')
  @HttpCode(HttpStatus.OK)
  public async acceptInvitation(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.acceptInvitation(actor, groupId);
  }

  @Post('organisations/:groupId/members/exit')
  @HttpCode(HttpStatus.OK)
  public async voluntaryExit(
    @Param('groupId') groupId: string,
    @Body() body: { reason?: string | null },
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.voluntaryExit(actor, groupId, body?.reason);
  }

  @Patch('organisations/:groupId/members/:membershipId')
  public async manageMember(
    @Param('groupId') groupId: string,
    @Param('membershipId') membershipId: string,
    @Body() body: ManageFpoMemberRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.manageMember(actor, groupId, membershipId, body);
  }

  @Get('organisations/:groupId/members')
  public async listMembers(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listMembers(actor, groupId);
  }

  @Get('organisations/:groupId/membership-history')
  public async listMembershipHistory(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listMembershipHistory(actor, groupId);
  }

  // ============================================================================
  // 3. CONSENT-GATED MEMBER ASSET ASSOCIATIONS
  // ============================================================================

  @Post('asset-associations')
  @HttpCode(HttpStatus.CREATED)
  public async associateMemberAsset(
    @Body() body: CreateMemberAssetAssociationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.associateMemberAsset(actor, body);
  }

  @Patch('asset-associations/:associationId/status')
  public async updateAssetAssociationStatus(
    @Param('associationId') associationId: string,
    @Body() body: UpdateAssetAssociationStatusRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.updateAssetAssociationStatus(actor, associationId, body);
  }

  @Get('organisations/:groupId/asset-associations')
  public async listAssetAssociations(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listAssetAssociations(actor, groupId);
  }

  // ============================================================================
  // 4. COLLECTIVE INPUT PROCUREMENT DISTRIBUTIONS (EXTENDS GC-15)
  // ============================================================================

  @Post('organisations/:groupId/procurement-distributions')
  @HttpCode(HttpStatus.CREATED)
  public async recordInputProcurementDistribution(
    @Param('groupId') groupId: string,
    @Body() body: RecordInputProcurementDistributionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.recordInputProcurementDistribution(actor, groupId, body);
  }

  @Post('procurement-distributions/:distributionId/acknowledge')
  @HttpCode(HttpStatus.OK)
  public async acknowledgeInputDistribution(
    @Param('distributionId') distributionId: string,
    @Body() body: { notes?: string | null },
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.acknowledgeInputDistributionByMember(actor, distributionId, body?.notes);
  }

  @Get('organisations/:groupId/procurement-distributions')
  public async listInputProcurementDistributions(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listInputProcurementDistributions(actor, groupId);
  }

  // ============================================================================
  // 5. COLLECTION CENTRES, SCHEDULES, PRODUCE AGGREGATION & INVENTORY MOVEMENTS
  // ============================================================================

  @Post('organisations/:groupId/collection-centres')
  @HttpCode(HttpStatus.CREATED)
  public async createCollectionCentre(
    @Param('groupId') groupId: string,
    @Body() body: CreateCollectionCentreRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.createCollectionCentre(actor, groupId, body);
  }

  @Get('organisations/:groupId/collection-centres')
  public async listCollectionCentres(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listCollectionCentres(actor, groupId);
  }

  @Post('organisations/:groupId/collection-schedules')
  @HttpCode(HttpStatus.CREATED)
  public async createCollectionSchedule(
    @Param('groupId') groupId: string,
    @Body() body: CreateCollectionScheduleRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.createCollectionSchedule(actor, groupId, body);
  }

  @Get('organisations/:groupId/collection-schedules')
  public async listCollectionSchedules(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listCollectionSchedules(actor, groupId);
  }

  @Post('organisations/:groupId/aggregations')
  @HttpCode(HttpStatus.CREATED)
  public async recordProduceAggregation(
    @Param('groupId') groupId: string,
    @Body() body: RecordProduceAggregationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.recordProduceAggregation(actor, groupId, body);
  }

  @Get('organisations/:groupId/aggregations')
  public async listProduceAggregations(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listProduceAggregations(actor, groupId);
  }

  @Post('organisations/:groupId/inventory-movements')
  @HttpCode(HttpStatus.CREATED)
  public async requestInventoryMovementOrAdjustment(
    @Param('groupId') groupId: string,
    @Body() body: RequestInventoryMovementOrAdjustmentRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.requestInventoryMovementOrAdjustment(actor, groupId, body);
  }

  // ============================================================================
  // 6. COLLECTIVE PRODUCE SALES & ORDERS
  // ============================================================================

  @Post('organisations/:groupId/collective-listings')
  @HttpCode(HttpStatus.CREATED)
  public async createCollectiveProduceListing(
    @Param('groupId') groupId: string,
    @Body() body: CreateCollectiveProduceListingRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.createCollectiveProduceListing(actor, groupId, body);
  }

  @Get('organisations/:groupId/collective-sales')
  public async listCollectiveSalesAndOrders(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listCollectiveSalesAndOrders(actor, groupId);
  }

  // ============================================================================
  // 7. MEMBER FINANCIAL ALLOCATIONS & MAKER-CHECKER GOVERNANCE
  // ============================================================================

  @Post('organisations/:groupId/financial-allocations')
  @HttpCode(HttpStatus.CREATED)
  public async createMemberFinancialAllocation(
    @Param('groupId') groupId: string,
    @Body() body: CreateMemberFinancialAllocationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.createMemberFinancialAllocation(actor, groupId, body);
  }

  @Get('organisations/:groupId/financial-allocations')
  public async listMemberFinancialAllocations(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listMemberFinancialAllocations(actor, groupId);
  }

  @Get('organisations/:groupId/governance-approvals')
  public async listGovernanceApprovals(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.listGovernanceApprovals(actor, groupId);
  }

  @Post('organisations/:groupId/governance-approvals/:approvalId/decide')
  @HttpCode(HttpStatus.OK)
  public async decideGovernanceApproval(
    @Param('groupId') groupId: string,
    @Param('approvalId') approvalId: string,
    @Body() body: DecideGovernanceApprovalRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.decideGovernanceApproval(actor, groupId, approvalId, body);
  }

  // ============================================================================
  // 8. LIVE OPERATIONS DASHBOARD, ORGANIC CERTIFICATION COORDINATION & REPORTS
  // ============================================================================

  @Get('organisations/:groupId/dashboard')
  public async getOperationsDashboard(
    @Param('groupId') groupId: string,
    @Query('village') village?: string,
    @Query('block') block?: string,
    @Query('district') district?: string,
    @Query('crop') crop?: string,
    @Query('season') season?: string,
    @Query('memberTenantId') memberTenantId?: string,
    @Query('farmId') farmId?: string,
    @Query('status') status?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.getOperationsDashboard(actor, groupId, {
      village,
      block,
      district,
      crop,
      season,
      memberTenantId,
      farmId,
      status,
    });
  }

  @Get('organisations/:groupId/certification-coordination')
  public async getGroupCertificationCoordination(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.getGroupCertificationCoordination(actor, groupId);
  }

  @Get('organisations/:groupId/reports/:reportType')
  public async generateReportExport(
    @Param('groupId') groupId: string,
    @Param('reportType') reportType: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.fpoService.generateReportExport(actor, groupId, reportType);
  }
}
