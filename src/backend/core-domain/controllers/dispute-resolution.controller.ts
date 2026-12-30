import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { FoundationConfigService } from '../../foundation/config/foundation-config.service';
import {
  type SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminCloseDisputeDto,
  AdminDecideDisputeDto,
  AdminEscalateDisputeDto,
  AdminRequestDisputeInfoDto,
  BuyerRespondDisputeRequestDto,
  CreateDisputeRequestDto,
  CreateReturnRequestDto,
  DecideReturnRequestDto,
  EvaluateOrderCancellationDto,
  FarmerRespondDisputeRequestDto,
  InspectReturnRequestDto,
  ScheduleReturnPickupRequestDto,
  UpdateReturnLogisticsRequestDto,
  UploadDisputeEvidenceRequestDto,
} from '../dto/dispute-returns.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { DisputeResolutionService } from '../services/dispute-resolution.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveLocale(localeHeader?: string): SupportedFarmerLocale {
  return localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
}

/**
 * GC-18 Customer, Farmer & Transporter Disputes, Returns & Order Cancellation Controller
 */
@Controller('api/v1')
export class DisputeResolutionController {
  constructor(
    @Inject(DisputeResolutionService)
    private readonly disputeService: DisputeResolutionService,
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
        'Please sign in to access disputes, returns, and cancellation workflows.',
    });
  }

  @Post('disputes')
  @HttpCode(HttpStatus.CREATED)
  public async createDispute(
    @Body() body: CreateDisputeRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.createDispute(actor, body);
  }

  @Get('disputes')
  public async listMyDisputes(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string,
    @Query('role') role?: 'BUYER' | 'FARMER' | 'ALL',
    @Query('status') status?: string,
    @Query('category') category?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.listMyDisputes(actor, { role, status, category });
  }

  @Get('disputes/:id')
  public async getDisputeDetail(
    @Param('id') disputeId: string,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.getDisputeDetail(actor, disputeId);
  }

  @Post('disputes/:id/farmer-response')
  @HttpCode(HttpStatus.OK)
  public async farmerRespond(
    @Param('id') disputeId: string,
    @Body() body: FarmerRespondDisputeRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.farmerRespondToDispute(actor, disputeId, body);
  }

  @Post('disputes/:id/buyer-response')
  @HttpCode(HttpStatus.OK)
  public async buyerRespond(
    @Param('id') disputeId: string,
    @Body() body: BuyerRespondDisputeRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.buyerRespondToDispute(actor, disputeId, body);
  }

  @Post('disputes/:id/evidence')
  @HttpCode(HttpStatus.CREATED)
  public async uploadEvidence(
    @Param('id') disputeId: string,
    @Body() body: UploadDisputeEvidenceRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.uploadDisputeEvidence(actor, disputeId, body);
  }

  @Get('disputes/:id/evidence/:evidenceId/download')
  public async downloadEvidence(
    @Param('id') disputeId: string,
    @Param('evidenceId') evidenceId: string,
    @Res() res: Response,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    const file = await this.disputeService.downloadDisputeEvidence(
      actor,
      disputeId,
      evidenceId
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
    );
    res.setHeader('X-Evidence-SHA256', file.sha256Checksum);
    res.status(HttpStatus.OK).send(file.buffer);
  }

  // ---- RETURNS & RETURN LOGISTICS ----

  @Post('returns')
  @HttpCode(HttpStatus.CREATED)
  public async createReturn(
    @Body() body: CreateReturnRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.createReturnRequest(actor, body);
  }

  @Get('returns')
  public async listMyReturns(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.listMyReturns(actor);
  }

  @Get('returns/transporter-pickups')
  public async listTransporterReturnPickups(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.listTransporterReturnPickups(actor);
  }

  @Post('returns/:id/decision')
  @HttpCode(HttpStatus.OK)
  public async decideReturn(
    @Param('id') returnId: string,
    @Body() body: DecideReturnRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.decideReturnRequest(actor, returnId, body);
  }

  @Post('returns/:id/schedule-pickup')
  @HttpCode(HttpStatus.OK)
  public async scheduleReturnPickup(
    @Param('id') returnId: string,
    @Body() body: ScheduleReturnPickupRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.scheduleReturnPickup(actor, returnId, body);
  }

  @Post('returns/:id/logistics-update')
  @HttpCode(HttpStatus.OK)
  public async updateReturnLogistics(
    @Param('id') returnId: string,
    @Body() body: UpdateReturnLogisticsRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.updateReturnLogistics(actor, returnId, body);
  }

  @Post('returns/:id/inspect')
  @HttpCode(HttpStatus.OK)
  public async inspectReturn(
    @Param('id') returnId: string,
    @Body() body: InspectReturnRequestDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.inspectReturnedProduce(actor, returnId, body);
  }

  // ---- LIVE ORDER CANCELLATION POLICY ENGINE ----

  @Get('orders/:orderId/cancellation-eligibility')
  public async getCancellationEligibility(
    @Param('orderId') orderId: string,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.getOrderCancellationEligibility(actor, orderId);
  }

  @Post('orders/:orderId/policy-cancel')
  @HttpCode(HttpStatus.OK)
  public async executePolicyCancellation(
    @Param('orderId') orderId: string,
    @Body() body: EvaluateOrderCancellationDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.executePolicyOrderCancellation(
      actor,
      orderId,
      body
    );
  }
}

/**
 * GC-18 Restricted Platform Administrator Dispute Moderation Controller
 * Strictly scoped to dispute/return queues, SLA monitoring, evidence review,
 * and reasoned dispute decisions — NEVER exposes tenant farm operational records.
 */
@Controller('api/v1/admin/disputes')
export class AdminDisputeController {
  constructor(
    @Inject(DisputeResolutionService)
    private readonly disputeService: DisputeResolutionService,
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
      title: 'Administrator Sign-In Required',
      farmerFriendlyDetail:
        'Please sign in with a Platform Administrator account to access the dispute moderation console.',
    });
  }

  @Get()
  public async listAdminQueue(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('severity') severity?: string,
    @Query('minAgeHours') minAgeHours?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.adminListDisputes(actor, {
      status,
      category,
      severity,
      minAgeHours: minAgeHours ? Number(minAgeHours) : undefined,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get(':id')
  public async getAdminDisputeDetail(
    @Param('id') disputeId: string,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.adminGetDisputeDetail(actor, disputeId);
  }

  @Post(':id/request-info')
  @HttpCode(HttpStatus.OK)
  public async requestInfo(
    @Param('id') disputeId: string,
    @Body() body: AdminRequestDisputeInfoDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.adminRequestAdditionalInfo(actor, disputeId, body);
  }

  @Post(':id/escalate')
  @HttpCode(HttpStatus.OK)
  public async escalate(
    @Param('id') disputeId: string,
    @Body() body: AdminEscalateDisputeDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.adminEscalateDispute(actor, disputeId, body);
  }

  @Post(':id/decide')
  @HttpCode(HttpStatus.OK)
  public async decide(
    @Param('id') disputeId: string,
    @Body() body: AdminDecideDisputeDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.adminDecideDispute(actor, disputeId, body);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  public async close(
    @Param('id') disputeId: string,
    @Body() body: AdminCloseDisputeDto,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.disputeService.adminCloseDispute(actor, disputeId, body);
  }
}
