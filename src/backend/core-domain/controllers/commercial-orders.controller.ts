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
  Post,
  Query,
} from '@nestjs/common';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type {
  AcceptQuotationRequestDto,
  AdvanceOrderStatusRequestDto,
  CancelRfqRequestDto,
  CommerceDashboardSummaryDto,
  ConfirmOrderRequestDto,
  CreateQuotationRequestDto,
  CreateRfqRequestDto,
  DecideOrderCancellationRequestDto,
  MarketplaceOrderDetailDto,
  MarketplaceOrderStatus,
  MarketplaceQuotationDetailDto,
  MarketplaceRfqDetailDto,
  OrderListResponseDto,
  ProduceLotInventorySummaryDto,
  QuotationListResponseDto,
  QuotationStatus,
  RaiseOrResolveOrderDisputeRequestDto,
  RejectOrderRequestDto,
  RejectOrWithdrawQuotationRequestDto,
  RequestOrderCancellationRequestDto,
  ReviseOrCounterQuotationRequestDto,
  RfqListResponseDto,
  RfqStatus,
} from '../dto/commercial-orders.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import { CommercialOrdersService } from '../services/commercial-orders.service';
import { CoreDomainService } from '../services/core-domain.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1')
export class CommercialOrdersController {
  constructor(
    @Inject(CommercialOrdersService)
    private readonly commerceService: CommercialOrdersService,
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
  // 1. BUYER & FARMER RFQs
  // ==========================================================================
  @Post('rfqs')
  @HttpCode(HttpStatus.CREATED)
  public async createRfq(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: CreateRfqRequestDto
  ): Promise<MarketplaceRfqDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.createRfq(actor, body ?? ({} as CreateRfqRequestDto));
  }

  @Get('rfqs')
  @HttpCode(HttpStatus.OK)
  public async listRfqs(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('buyerProfileId') buyerProfileId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('includeArchived') includeArchived?: string
  ): Promise<RfqListResponseDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const normalizedRole: 'BUYER' | 'FARMER' =
      (role ?? '').toUpperCase() === 'FARMER' ? 'FARMER' : 'BUYER';
    return this.commerceService.listRfqs(actor, {
      role: normalizedRole,
      buyerProfileId,
      status: (status as RfqStatus | 'ALL' | undefined) ?? 'ALL',
      search,
      includeArchived: includeArchived === 'true',
    });
  }

  @Get('rfqs/:rfqId')
  @HttpCode(HttpStatus.OK)
  public async getRfqDetail(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('rfqId') rfqId: string
  ): Promise<MarketplaceRfqDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.getRfqDetail(actor, rfqId);
  }

  @Post('rfqs/:rfqId/submit')
  @HttpCode(HttpStatus.OK)
  public async submitDraftRfq(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('rfqId') rfqId: string
  ): Promise<MarketplaceRfqDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.submitDraftRfq(actor, rfqId);
  }

  @Delete('rfqs/:rfqId')
  @HttpCode(HttpStatus.OK)
  public async deleteDraftRfq(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('rfqId') rfqId: string
  ): Promise<{ readonly deleted: true; readonly rfqId: string }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.deleteDraftRfq(actor, rfqId);
  }

  @Post('rfqs/:rfqId/cancel')
  @HttpCode(HttpStatus.OK)
  public async cancelRfq(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('rfqId') rfqId: string,
    @Body() body: CancelRfqRequestDto
  ): Promise<MarketplaceRfqDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.cancelRfq(actor, rfqId, body ?? { reason: '' });
  }

  // ==========================================================================
  // 2. QUOTATIONS & STRUCTURED NEGOTIATION
  // ==========================================================================
  @Post('quotations')
  @HttpCode(HttpStatus.CREATED)
  public async createQuotation(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: CreateQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.createQuotation(
      actor,
      body ?? ({} as CreateQuotationRequestDto)
    );
  }

  @Get('quotations')
  @HttpCode(HttpStatus.OK)
  public async listQuotations(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('buyerProfileId') buyerProfileId?: string,
    @Query('rfqId') rfqId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string
  ): Promise<QuotationListResponseDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const normalizedRole: 'BUYER' | 'FARMER' =
      (role ?? '').toUpperCase() === 'FARMER' ? 'FARMER' : 'BUYER';
    return this.commerceService.listQuotations(actor, {
      role: normalizedRole,
      buyerProfileId,
      rfqId,
      status: (status as QuotationStatus | 'ALL' | undefined) ?? 'ALL',
      search,
    });
  }

  @Get('quotations/:quotationId')
  @HttpCode(HttpStatus.OK)
  public async getQuotationDetail(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.getQuotationDetail(actor, quotationId);
  }

  @Post('quotations/:quotationId/send')
  @HttpCode(HttpStatus.OK)
  public async sendDraftQuotation(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.sendDraftQuotation(actor, quotationId);
  }

  @Post('quotations/:quotationId/revise')
  @HttpCode(HttpStatus.OK)
  public async reviseQuotation(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string,
    @Body() body: ReviseOrCounterQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.reviseOrCounterQuotation(
      actor,
      quotationId,
      'FARMER_REVISE',
      body ?? ({} as ReviseOrCounterQuotationRequestDto)
    );
  }

  @Post('quotations/:quotationId/counteroffer')
  @HttpCode(HttpStatus.OK)
  public async submitCounteroffer(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string,
    @Body() body: ReviseOrCounterQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.reviseOrCounterQuotation(
      actor,
      quotationId,
      'COUNTEROFFER',
      body ?? ({} as ReviseOrCounterQuotationRequestDto)
    );
  }

  @Post('quotations/:quotationId/withdraw')
  @HttpCode(HttpStatus.OK)
  public async withdrawQuotation(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string,
    @Body() body: RejectOrWithdrawQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.withdrawQuotation(
      actor,
      quotationId,
      body ?? { reason: '' }
    );
  }

  @Post('quotations/:quotationId/reject')
  @HttpCode(HttpStatus.OK)
  public async rejectQuotation(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string,
    @Body() body: RejectOrWithdrawQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.rejectQuotation(
      actor,
      quotationId,
      body ?? { reason: '' }
    );
  }

  @Post('quotations/:quotationId/accept')
  @HttpCode(HttpStatus.CREATED)
  public async acceptQuotationAndCreateOrder(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string,
    @Body() body?: AcceptQuotationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.acceptQuotationAndCreateOrder(
      actor,
      quotationId,
      body ?? {}
    );
  }

  // ==========================================================================
  // 3. ORDER MANAGEMENT, INVENTORY RESERVATIONS, CANCELLATIONS & DISPUTES
  // ==========================================================================
  @Get('orders')
  @HttpCode(HttpStatus.OK)
  public async listOrders(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('buyerProfileId') buyerProfileId?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('includeArchived') includeArchived?: string
  ): Promise<OrderListResponseDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const normalizedRole: 'BUYER' | 'FARMER' =
      (role ?? '').toUpperCase() === 'FARMER' ? 'FARMER' : 'BUYER';
    return this.commerceService.listOrders(actor, {
      role: normalizedRole,
      buyerProfileId,
      status: (status as MarketplaceOrderStatus | 'ALL' | 'ACTIVE' | undefined) ?? 'ALL',
      search,
      fromDate,
      toDate,
      includeArchived: includeArchived === 'true',
    });
  }

  @Get('orders/:orderId')
  @HttpCode(HttpStatus.OK)
  public async getOrderDetail(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.getOrderDetail(actor, orderId);
  }

  @Post('orders/:orderId/confirm')
  @HttpCode(HttpStatus.OK)
  public async confirmOrder(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body?: ConfirmOrderRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.confirmOrder(actor, orderId, body ?? {});
  }

  @Post('orders/:orderId/reject')
  @HttpCode(HttpStatus.OK)
  public async rejectOrder(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body: RejectOrderRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.rejectOrder(actor, orderId, body ?? { reason: '' });
  }

  @Post('orders/:orderId/status')
  @HttpCode(HttpStatus.OK)
  public async advanceOrderStatus(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body: AdvanceOrderStatusRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.advanceOrderStatus(
      actor,
      orderId,
      body ?? ({} as AdvanceOrderStatusRequestDto)
    );
  }

  @Post('orders/:orderId/cancellations')
  @HttpCode(HttpStatus.OK)
  public async requestOrExecuteOrderCancellation(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body: RequestOrderCancellationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.requestOrExecuteOrderCancellation(
      actor,
      orderId,
      body ?? { reason: '' }
    );
  }

  @Post('orders/:orderId/cancellations/:cancellationRequestId/decide')
  @HttpCode(HttpStatus.OK)
  public async decideOrderCancellationRequest(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Param('cancellationRequestId') cancellationRequestId: string,
    @Body() body: DecideOrderCancellationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.decideOrderCancellationRequest(
      actor,
      orderId,
      cancellationRequestId,
      body ?? ({ decision: 'REJECT', decisionNotes: '' } as DecideOrderCancellationRequestDto)
    );
  }

  @Post('orders/:orderId/dispute')
  @HttpCode(HttpStatus.OK)
  public async raiseOrResolveDispute(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body: RaiseOrResolveOrderDisputeRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.raiseOrResolveDispute(
      actor,
      orderId,
      body ?? { reason: '' }
    );
  }

  @Post('orders/:orderId/archive')
  @HttpCode(HttpStatus.OK)
  public async archiveOrderForView(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string
  ): Promise<{ readonly archived: true; readonly orderId: string }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.archiveOrderForView(actor, orderId);
  }

  // ==========================================================================
  // 4. COMMERCE DASHBOARD SUMMARY & LIVE INVENTORY SUMMARY
  // ==========================================================================
  @Get('commerce/dashboard')
  @HttpCode(HttpStatus.OK)
  public async getCommerceDashboardSummary(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('buyerProfileId') buyerProfileId?: string
  ): Promise<CommerceDashboardSummaryDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const normalizedRole: 'BUYER' | 'FARMER' =
      (role ?? '').toUpperCase() === 'FARMER' ? 'FARMER' : 'BUYER';
    return this.commerceService.getCommerceDashboardSummary(
      actor,
      normalizedRole,
      buyerProfileId
    );
  }

  @Get('commerce/inventory/:listingId')
  @HttpCode(HttpStatus.OK)
  public async getListingInventorySummary(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('listingId') listingId: string
  ): Promise<ProduceLotInventorySummaryDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.commerceService.getListingInventorySummary(actor, listingId);
  }
}
