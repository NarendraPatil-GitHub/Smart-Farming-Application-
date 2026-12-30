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
  CertificationApplicationDto,
  CertificationCorrectiveActionDto,
  CertificationDocumentDto,
  CertificationInspectionDto,
  CertificationOrganisationDto,
  CertificationOrganisationEnquiryDto,
  CertificationPreparationReportDto,
  CreateCertificationApplicationRequestDto,
  CreateCertificationInspectionRequestDto,
  CreateCorrectiveActionRequestDto,
  CreateFarmerGroupRequestDto,
  CreateOrganicInputApplicationRequestDto,
  CreateOrganisationEnquiryRequestDto,
  DecideGroupMembershipDto,
  FarmEvidenceRegisterSummaryDto,
  FarmerGroupMembershipDto,
  FarmerGroupProfileDto,
  GovernmentSchemeDto,
  OrganicCertificationDashboardDto,
  OrganicCertificationProfileDto,
  OrganicInputApplicationDto,
  RequestGroupMembershipDto,
  TransitionCertificationApplicationRequestDto,
  UpdateCertificationInspectionRequestDto,
  UpdateCorrectiveActionRequestDto,
  UploadCertificationDocumentRequestDto,
  UpsertCertificationOrganisationRequestDto,
  UpsertFarmerSchemeApplicationRequestDto,
  UpsertOrganicProfileRequestDto,
} from '../dto/organic-certification.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { OrganicCertificationService } from '../services/organic-certification.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1/organic-certification')
export class OrganicCertificationController {
  constructor(
    @Inject(OrganicCertificationService)
    private readonly certificationService: OrganicCertificationService,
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
      farmerFriendlyDetail:
        'Please sign in to access KrishiSetu Organic Certification & Farm Evidence.',
    });
  }

  // 1. OVERVIEW DASHBOARD
  @Get('dashboard')
  public async getDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<OrganicCertificationDashboardDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.getDashboard(
      actor,
      this.resolveLocale(locale)
    );
  }

  // 2. VERIFIED ORGANISATION DIRECTORY & ENQUIRIES
  @Get('organisations')
  public async listOrganisations(
    @Query('scheme') scheme?: string,
    @Query('state') state?: string,
    @Query('district') district?: string,
    @Query('crop') crop?: string,
    @Query('organisationType') organisationType?: string,
    @Query('includeUnverifiedForAdmin') includeUnverifiedForAdmin?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly CertificationOrganisationDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.listOrganisations(actor, {
      scheme,
      state,
      district,
      crop,
      organisationType,
      includeUnverifiedForAdmin: includeUnverifiedForAdmin === 'true',
    });
  }

  @Post('admin/organisations')
  @HttpCode(HttpStatus.OK)
  public async adminUpsertOrganisation(
    @Body() dto: UpsertCertificationOrganisationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationOrganisationDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.adminUpsertOrganisation(actor, dto);
  }

  @Post('enquiries')
  @HttpCode(HttpStatus.CREATED)
  public async createOrganisationEnquiry(
    @Body() dto: CreateOrganisationEnquiryRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationOrganisationEnquiryDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.createOrganisationEnquiry(actor, dto);
  }

  // 3. FARMER GROUPS & FPO CONNECTIVITY
  @Get('groups')
  public async listFarmerGroups(
    @Query('state') state?: string,
    @Query('district') district?: string,
    @Query('onlyMine') onlyMine?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly FarmerGroupProfileDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.listFarmerGroups(actor, {
      state,
      district,
      onlyMine: onlyMine === 'true',
    });
  }

  @Post('groups')
  @HttpCode(HttpStatus.CREATED)
  public async createFarmerGroup(
    @Body() dto: CreateFarmerGroupRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<FarmerGroupProfileDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.createFarmerGroup(actor, dto);
  }

  @Post('groups/:groupId/membership-requests')
  @HttpCode(HttpStatus.CREATED)
  public async requestGroupMembership(
    @Param('groupId') groupId: string,
    @Body() dto: RequestGroupMembershipDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<FarmerGroupMembershipDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.requestGroupMembership(
      actor,
      groupId,
      dto
    );
  }

  @Get('groups/:groupId/members')
  public async listGroupMembers(
    @Param('groupId') groupId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly FarmerGroupMembershipDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.listGroupMembers(actor, groupId);
  }

  @Patch('groups/:groupId/members/:membershipId')
  public async decideGroupMembership(
    @Param('groupId') groupId: string,
    @Param('membershipId') membershipId: string,
    @Body() dto: DecideGroupMembershipDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<FarmerGroupMembershipDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.decideGroupMembership(
      actor,
      groupId,
      membershipId,
      dto
    );
  }

  // 4. ORGANIC CONVERSION PROFILES & EVIDENCE REGISTER
  @Post('profiles')
  @HttpCode(HttpStatus.OK)
  public async upsertOrganicProfile(
    @Body() dto: UpsertOrganicProfileRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<OrganicCertificationProfileDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.upsertOrganicProfile(actor, dto);
  }

  @Get('evidence-register')
  public async getFarmEvidenceRegister(
    @Query('farmId') farmId?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<FarmEvidenceRegisterSummaryDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.getFarmEvidenceRegister(actor, farmId);
  }

  // 5. ORGANIC AGRICULTURAL INPUT REGISTER
  @Get('inputs')
  public async listOrganicInputs(
    @Query('farmId') farmId?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly OrganicInputApplicationDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.listOrganicInputs(actor, farmId);
  }

  @Post('inputs')
  @HttpCode(HttpStatus.CREATED)
  public async createOrganicInput(
    @Body() dto: CreateOrganicInputApplicationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<OrganicInputApplicationDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.createOrganicInput(actor, dto);
  }

  // 6. CERTIFICATION APPLICATIONS & STRICT LIFECYCLE
  @Get('applications')
  public async listApplications(
    @Query('adminAll') adminAll?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly CertificationApplicationDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.listApplications(
      actor,
      adminAll === 'true'
    );
  }

  @Post('applications')
  @HttpCode(HttpStatus.CREATED)
  public async createApplication(
    @Body() dto: CreateCertificationApplicationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationApplicationDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.createApplication(actor, dto);
  }

  @Patch('applications/:applicationId/status')
  public async transitionApplicationStatus(
    @Param('applicationId') applicationId: string,
    @Body() dto: TransitionCertificationApplicationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationApplicationDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.transitionApplicationStatus(
      actor,
      applicationId,
      dto
    );
  }

  @Get('applications/:applicationId/evidence-report')
  public async getPreparationReport(
    @Param('applicationId') applicationId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationPreparationReportDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.getPreparationReport(actor, applicationId);
  }

  @Get('applications/:applicationId/evidence-report/export')
  public async exportPreparationReportHtml(
    @Param('applicationId') applicationId: string,
    @Res() res: Response,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<void> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    const report = await this.certificationService.getPreparationReport(
      actor,
      applicationId
    );
    const html = this.certificationService.renderPreparationReportHtml(report);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="krishisetu-evidence-report-${report.application.applicationReference}.html"`
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(HttpStatus.OK).send(html);
  }

  // 7. PRIVATE AUTHENTICATED DOCUMENT VAULT
  @Post('documents')
  @HttpCode(HttpStatus.CREATED)
  public async uploadDocument(
    @Body() dto: UploadCertificationDocumentRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationDocumentDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.uploadDocument(actor, dto);
  }

  @Get('documents/:documentId/download')
  public async downloadDocument(
    @Param('documentId') documentId: string,
    @Res() res: Response,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<void> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    const file = await this.certificationService.downloadDocument(
      actor,
      documentId
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.fileName}"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Content-Sha256', file.sha256Checksum);
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(HttpStatus.OK).send(file.buffer);
  }

  // 8. INSPECTIONS & CORRECTIVE ACTIONS
  @Post('inspections')
  @HttpCode(HttpStatus.CREATED)
  public async createInspection(
    @Body() dto: CreateCertificationInspectionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationInspectionDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.createInspection(actor, dto);
  }

  @Patch('inspections/:inspectionId')
  public async updateInspection(
    @Param('inspectionId') inspectionId: string,
    @Body() dto: UpdateCertificationInspectionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationInspectionDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.updateInspection(actor, inspectionId, dto);
  }

  @Post('corrective-actions')
  @HttpCode(HttpStatus.CREATED)
  public async createCorrectiveAction(
    @Body() dto: CreateCorrectiveActionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationCorrectiveActionDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.createCorrectiveAction(actor, dto);
  }

  @Patch('corrective-actions/:actionId')
  public async updateCorrectiveAction(
    @Param('actionId') actionId: string,
    @Body() dto: UpdateCorrectiveActionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<CertificationCorrectiveActionDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.updateCorrectiveAction(
      actor,
      actionId,
      dto
    );
  }

  // 9. GOVERNMENT SCHEMES & REMINDERS
  @Get('schemes')
  public async listGovernmentSchemes(
    @Query('state') state?: string,
    @Query('certificationScheme') certificationScheme?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<readonly GovernmentSchemeDto[]> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.listGovernmentSchemes(actor, {
      state,
      certificationScheme,
    });
  }

  @Post('schemes/track')
  @HttpCode(HttpStatus.OK)
  public async upsertFarmerSchemeApplication(
    @Body() dto: UpsertFarmerSchemeApplicationRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<GovernmentSchemeDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.upsertFarmerSchemeApplication(actor, dto);
  }

  @Post('reminders/evaluate')
  @HttpCode(HttpStatus.OK)
  public async evaluateTenantReminders(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-farmer-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<{
    readonly notificationsGenerated: number;
    readonly summary: readonly string[];
  }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.certificationService.evaluateTenantReminders(
      actor,
      this.resolveLocale(locale)
    );
  }
}
