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
  Put,
  Query,
} from '@nestjs/common';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminFinanceDashboardDto,
  ApproveRefundRequestDto,
  ApproveSettlementBatchRequestDto,
  BuyerFinanceDashboardDto,
  CancelPaymentIntentRequestDto,
  CommissionEntryDto,
  CommissionPolicyDto,
  CompleteRefundRequestDto,
  ConfirmPaymentRequestDto,
  CreateRefundRequestDto,
  CreateSettlementBatchRequestDto,
  ExecuteSettlementPayoutRequestDto,
  FailPaymentRequestDto,
  FarmerFinanceDashboardDto,
  FarmerPayableDto,
  FarmerPayoutAccountDto,
  FarmerSettlementStatementDto,
  InitiatePaymentRequestDto,
  InitiateProviderRefundRequestDto,
  PaymentListResponseDto,
  PaymentReceiptDto,
  PaymentTransactionDetailDto,
  PayoutAccountVerificationEventDto,
  PayoutExecutionAttemptDto,
  ProcessSettlementBatchRequestDto,
  ProviderSettlementReportDto,
  ReconcilePaymentRequestDto,
  ReconciliationExceptionDto,
  RefundRequestDetailDto,
  RejectRefundRequestDto,
  RequestPayoutAccountVerificationDto,
  RetryPaymentRequestDto,
  ReviewReconciliationExceptionRequestDto,
  RunReconciliationBatchRequestDto,
  SettlementBatchDetailDto,
  TogglePayableHoldRequestDto,
  UpsertCommissionPolicyRequestDto,
  UpsertFarmerPayoutAccountRequestDto,
  VerifyFarmerPayoutAccountRequestDto,
} from '../dto/financial-management.dto';
import type { FinancialActivationGateStatus } from '../finance/payment-provider.adapter';
import { CoreDomainService } from '../services/core-domain.service';
import { FinancialManagementService } from '../services/financial-management.service';
import { PaymentGatewayOperationsService } from '../services/payment-gateway-operations.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1')
export class FinancialManagementController {
  constructor(
    @Inject(FinancialManagementService)
    private readonly financeService: FinancialManagementService,
    @Inject(PaymentGatewayOperationsService)
    private readonly gatewayOps: PaymentGatewayOperationsService,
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

    if (
      !tenantIdHeader ||
      !UUID_REGEX.test(tenantIdHeader.trim()) ||
      !userIdHeader ||
      !UUID_REGEX.test(userIdHeader.trim())
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_CONTEXT_MISSING',
        title: 'Sign-In Required',
        farmerFriendlyDetail: 'Please sign in to your KrishiSetu account to continue.',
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
  // 1. PAYMENTS & RECONCILIATION
  // ==========================================================================
  @Post('payments')
  @HttpCode(HttpStatus.CREATED)
  public async initiatePayment(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: InitiatePaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.initiatePayment(actor, body ?? ({} as InitiatePaymentRequestDto));
  }

  @Get('payments')
  @HttpCode(HttpStatus.OK)
  public async listPayments(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string
  ): Promise<PaymentListResponseDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const upperRole = (role ?? '').toUpperCase();
    const normalizedRole =
      upperRole === 'ADMIN' || upperRole === 'FARMER' || upperRole === 'BUYER'
        ? (upperRole as 'ADMIN' | 'FARMER' | 'BUYER')
        : undefined;
    return this.financeService.listPayments(actor, {
      role: normalizedRole,
      orderId,
      status,
    });
  }

  @Get('payments/:paymentId')
  @HttpCode(HttpStatus.OK)
  public async getPaymentDetail(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getPaymentDetail(actor, paymentId);
  }

  @Post('payments/:paymentId/confirm')
  @HttpCode(HttpStatus.OK)
  public async confirmPayment(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string,
    @Body() body: ConfirmPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.confirmPayment(
      actor,
      paymentId,
      body ?? ({} as ConfirmPaymentRequestDto)
    );
  }

  @Post('payments/:paymentId/fail')
  @HttpCode(HttpStatus.OK)
  public async failPayment(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string,
    @Body() body: FailPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.failPayment(
      actor,
      paymentId,
      body ?? ({ failureReason: '' } as FailPaymentRequestDto)
    );
  }

  @Post('payments/:paymentId/reconcile')
  @HttpCode(HttpStatus.OK)
  public async reconcilePayment(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string,
    @Body() body: ReconcilePaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.reconcilePayment(
      actor,
      paymentId,
      body ?? ({} as ReconcilePaymentRequestDto)
    );
  }

  // ==========================================================================
  // 2. COMMISSIONS & POLICIES
  // ==========================================================================
  @Get('commissions')
  @HttpCode(HttpStatus.OK)
  public async listCommissionEntries(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ): Promise<{ readonly items: readonly CommissionEntryDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.listCommissionEntries(actor);
  }

  @Post('commissions/policies')
  @HttpCode(HttpStatus.CREATED)
  public async createCommissionPolicy(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpsertCommissionPolicyRequestDto
  ): Promise<CommissionPolicyDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.createCommissionPolicy(
      actor,
      body ?? ({} as UpsertCommissionPolicyRequestDto)
    );
  }

  @Get('commissions/policies')
  @HttpCode(HttpStatus.OK)
  public async listCommissionPolicies(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('includeInactive') includeInactive?: string
  ): Promise<{ readonly items: readonly CommissionPolicyDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.listCommissionPolicies(actor, includeInactive !== 'false');
  }

  @Put('commissions/policies/:policyId')
  @HttpCode(HttpStatus.OK)
  public async updateCommissionPolicy(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('policyId') policyId: string,
    @Body() body: Partial<UpsertCommissionPolicyRequestDto>
  ): Promise<CommissionPolicyDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.updateCommissionPolicy(
      actor,
      policyId,
      body ?? {}
    );
  }

  @Get('orders/:orderId/commission')
  @HttpCode(HttpStatus.OK)
  public async getOrderCommission(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string
  ): Promise<CommissionEntryDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getOrderCommission(actor, orderId);
  }

  // ==========================================================================
  // 3. FARMER PAYOUT ACCOUNTS, PAYABLES & SETTLEMENTS
  // ==========================================================================
  @Post('farmer/payout-accounts')
  @HttpCode(HttpStatus.CREATED)
  public async upsertFarmerPayoutAccount(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpsertFarmerPayoutAccountRequestDto
  ): Promise<FarmerPayoutAccountDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.upsertFarmerPayoutAccount(
      actor,
      body ?? ({} as UpsertFarmerPayoutAccountRequestDto)
    );
  }

  @Get('farmer/payout-accounts')
  @HttpCode(HttpStatus.OK)
  public async listFarmerPayoutAccounts(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string
  ): Promise<{ readonly items: readonly FarmerPayoutAccountDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.listFarmerPayoutAccounts(actor, (role ?? '').toUpperCase() === 'ADMIN');
  }

  @Post('farmer/payout-accounts/:accountId/deactivate')
  @HttpCode(HttpStatus.OK)
  public async deactivateFarmerPayoutAccount(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('accountId') accountId: string,
    @Body() body?: { readonly reason?: string }
  ): Promise<FarmerPayoutAccountDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.deactivateFarmerPayoutAccount(actor, accountId, body?.reason);
  }

  @Post('admin/payout-accounts/:accountId/verify')
  @HttpCode(HttpStatus.OK)
  public async verifyFarmerPayoutAccount(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('accountId') accountId: string,
    @Body() body: VerifyFarmerPayoutAccountRequestDto
  ): Promise<FarmerPayoutAccountDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.verifyFarmerPayoutAccount(
      actor,
      accountId,
      body ?? ({ decision: 'VERIFIED' } as VerifyFarmerPayoutAccountRequestDto)
    );
  }

  @Get('farmer/payables')
  @HttpCode(HttpStatus.OK)
  public async listFarmerPayables(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('status') status?: string
  ): Promise<{ readonly items: readonly FarmerPayableDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.listFarmerPayables(actor, {
      asAdmin: (role ?? '').toUpperCase() === 'ADMIN',
      status,
    });
  }

  @Post('admin/payables/:payableId/hold')
  @HttpCode(HttpStatus.OK)
  public async togglePayableHold(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('payableId') payableId: string,
    @Body() body: TogglePayableHoldRequestDto
  ): Promise<FarmerPayableDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.togglePayableHold(
      actor,
      payableId,
      body ?? ({ hold: true, reason: '' } as TogglePayableHoldRequestDto)
    );
  }

  @Get('farmer/settlements')
  @HttpCode(HttpStatus.OK)
  public async listFarmerSettlements(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('status') status?: string
  ): Promise<{ readonly items: readonly SettlementBatchDetailDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.listSettlements(actor, {
      asAdmin: (role ?? '').toUpperCase() === 'ADMIN',
      status,
    });
  }

  @Get('farmer/settlements/:settlementId')
  @HttpCode(HttpStatus.OK)
  public async getSettlementDetail(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('settlementId') settlementId: string
  ): Promise<SettlementBatchDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getSettlementDetail(actor, settlementId);
  }

  @Post('admin/settlements/batches')
  @HttpCode(HttpStatus.CREATED)
  public async createSettlementBatch(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: CreateSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.createSettlementBatch(
      actor,
      body ?? ({} as CreateSettlementBatchRequestDto)
    );
  }

  @Post('admin/settlements/:settlementId/approve')
  @HttpCode(HttpStatus.OK)
  public async approveSettlementBatch(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('settlementId') settlementId: string,
    @Body() body?: ApproveSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.approveSettlementBatch(actor, settlementId, body ?? {});
  }

  @Post('admin/settlements/:settlementId/process')
  @HttpCode(HttpStatus.OK)
  public async processSettlementBatch(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('settlementId') settlementId: string,
    @Body() body: ProcessSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.processSettlementBatch(
      actor,
      settlementId,
      body ?? ({} as ProcessSettlementBatchRequestDto)
    );
  }

  // ==========================================================================
  // 4. REFUNDS & PAYMENT REVERSALS
  // ==========================================================================
  @Post('orders/:orderId/refunds')
  @HttpCode(HttpStatus.CREATED)
  public async createRefundRequest(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body: CreateRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.createRefundRequest(
      actor,
      orderId,
      body ?? ({} as CreateRefundRequestDto)
    );
  }

  @Get('refunds')
  @HttpCode(HttpStatus.OK)
  public async listRefunds(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('role') role?: string,
    @Query('status') status?: string
  ): Promise<{ readonly items: readonly RefundRequestDetailDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const upperRole = (role ?? '').toUpperCase();
    const normalizedRole =
      upperRole === 'ADMIN' || upperRole === 'FARMER' || upperRole === 'BUYER'
        ? (upperRole as 'ADMIN' | 'FARMER' | 'BUYER')
        : undefined;
    return this.financeService.listRefunds(actor, { role: normalizedRole, status });
  }

  @Get('refunds/:refundId')
  @HttpCode(HttpStatus.OK)
  public async getRefundDetail(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('refundId') refundId: string
  ): Promise<RefundRequestDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getRefundDetail(actor, refundId);
  }

  @Post('refunds/:refundId/approve')
  @HttpCode(HttpStatus.OK)
  public async approveRefundRequest(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('refundId') refundId: string,
    @Body() body?: ApproveRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.approveRefundRequest(actor, refundId, body ?? {});
  }

  @Post('refunds/:refundId/reject')
  @HttpCode(HttpStatus.OK)
  public async rejectRefundRequest(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('refundId') refundId: string,
    @Body() body: RejectRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.rejectRefundRequest(
      actor,
      refundId,
      body ?? ({ decisionNotes: '' } as RejectRefundRequestDto)
    );
  }

  @Post('refunds/:refundId/complete')
  @HttpCode(HttpStatus.OK)
  public async completeRefundRequest(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('refundId') refundId: string,
    @Body() body?: CompleteRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.completeRefundRequest(actor, refundId, body ?? {});
  }

  // ==========================================================================
  // 5. FINANCIAL DASHBOARDS (ADMIN, FARMER, BUYER)
  // ==========================================================================
  @Get('finance/dashboard')
  @HttpCode(HttpStatus.OK)
  public async getAdminFinanceDashboard(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ): Promise<AdminFinanceDashboardDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getAdminFinanceDashboard(actor);
  }

  @Get('farmer/finance/dashboard')
  @HttpCode(HttpStatus.OK)
  public async getFarmerFinanceDashboard(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ): Promise<FarmerFinanceDashboardDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getFarmerFinanceDashboard(actor);
  }

  @Get('buyer/finance/dashboard')
  @HttpCode(HttpStatus.OK)
  public async getBuyerFinanceDashboard(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ): Promise<BuyerFinanceDashboardDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.financeService.getBuyerFinanceDashboard(actor);
  }

  // ==========================================================================
  // 6. GC-12 LIVE GATEWAY, RECEIPTS, RECONCILIATION, REFUNDS & BANK PAYOUTS
  // ==========================================================================
  @Post('payments/:paymentId/cancel')
  @HttpCode(HttpStatus.OK)
  public async cancelPendingPaymentIntent(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string,
    @Body() body?: CancelPaymentIntentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.cancelPendingPaymentIntent(actor, paymentId, body ?? { reason: '' });
  }

  @Post('payments/:paymentId/retry')
  @HttpCode(HttpStatus.CREATED)
  public async retryFailedPayment(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string,
    @Body() body?: RetryPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.retryFailedPayment(actor, paymentId, body ?? {});
  }

  @Get('payments/:paymentId/receipt')
  @HttpCode(HttpStatus.OK)
  public async getPaymentReceipt(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('paymentId') paymentId: string
  ): Promise<PaymentReceiptDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.getPaymentReceipt(actor, paymentId);
  }

  @Post('refunds/:refundId/initiate-provider')
  @HttpCode(HttpStatus.OK)
  public async initiateProviderRefund(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('refundId') refundId: string,
    @Body() body?: InitiateProviderRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.initiateProviderRefund(actor, refundId, body ?? {});
  }

  @Post('farmer/payout-accounts/:accountId/verify-provider')
  @HttpCode(HttpStatus.OK)
  public async requestPayoutAccountVerification(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('accountId') accountId: string,
    @Body() body: RequestPayoutAccountVerificationDto
  ): Promise<{
    readonly account: FarmerPayoutAccountDto;
    readonly verificationEvent: PayoutAccountVerificationEventDto;
  }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.requestPayoutAccountVerification(
      actor,
      accountId,
      body ?? ({ consentGranted: false } as RequestPayoutAccountVerificationDto)
    );
  }

  @Get('farmer/payout-accounts/:accountId/verification-events')
  @HttpCode(HttpStatus.OK)
  public async listPayoutAccountVerificationEvents(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('accountId') accountId: string
  ): Promise<{ readonly items: readonly PayoutAccountVerificationEventDto[] }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.listPayoutAccountVerificationEvents(actor, accountId);
  }

  @Post('admin/payout-accounts/:accountId/rotate-key')
  @HttpCode(HttpStatus.OK)
  public async rotatePayoutAccountEncryptionKey(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('accountId') accountId: string
  ): Promise<{ readonly account: FarmerPayoutAccountDto; readonly newKeyId: string }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.rotatePayoutAccountEncryptionKey(actor, accountId);
  }

  @Post('admin/settlements/:settlementId/execute-payout')
  @HttpCode(HttpStatus.OK)
  public async executeSettlementPayout(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('settlementId') settlementId: string,
    @Body() body?: ExecuteSettlementPayoutRequestDto
  ): Promise<{
    readonly settlement: SettlementBatchDetailDto;
    readonly attempt: PayoutExecutionAttemptDto;
    readonly idempotentReplay: boolean;
  }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.executeSettlementPayout(actor, settlementId, body ?? { payoutRail: 'IMPS' });
  }

  @Get('farmer/settlements/:settlementId/statement')
  @HttpCode(HttpStatus.OK)
  public async getFarmerSettlementStatement(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('settlementId') settlementId: string
  ): Promise<FarmerSettlementStatementDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.getFarmerSettlementStatement(actor, settlementId);
  }

  @Get('admin/finance/activation-gates')
  @HttpCode(HttpStatus.OK)
  public async getActivationGateStatus(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ): Promise<FinancialActivationGateStatus> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.getActivationGateStatus(actor);
  }

  @Post('admin/finance/reconciliation/run')
  @HttpCode(HttpStatus.OK)
  public async runReconciliationBatch(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body?: RunReconciliationBatchRequestDto
  ): Promise<{
    readonly report: ProviderSettlementReportDto;
    readonly exceptions: readonly ReconciliationExceptionDto[];
  }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.runReconciliationBatch(actor, body ?? {});
  }

  @Get('admin/finance/reconciliation/reports')
  @HttpCode(HttpStatus.OK)
  public async listSettlementReports(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ): Promise<{ readonly items: readonly ProviderSettlementReportDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.listSettlementReports(actor);
  }

  @Get('admin/finance/reconciliation/exceptions')
  @HttpCode(HttpStatus.OK)
  public async listReconciliationExceptions(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('status') status?: string
  ): Promise<{ readonly items: readonly ReconciliationExceptionDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.listReconciliationExceptions(actor, status);
  }

  @Post('admin/finance/reconciliation/exceptions/:exceptionId/review')
  @HttpCode(HttpStatus.OK)
  public async reviewReconciliationException(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('exceptionId') exceptionId: string,
    @Body() body: ReviewReconciliationExceptionRequestDto
  ): Promise<ReconciliationExceptionDto> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.reviewReconciliationException(
      actor,
      exceptionId,
      body ?? ({ action: 'UNDER_REVIEW', reviewNotes: '' } as ReviewReconciliationExceptionRequestDto)
    );
  }

  @Get('admin/finance/webhooks')
  @HttpCode(HttpStatus.OK)
  public async listAdminWebhookEvents(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('status') status?: string
  ): Promise<{ readonly items: readonly Record<string, unknown>[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.listAdminWebhookEvents(actor, status);
  }

  @Get('admin/finance/payout-attempts')
  @HttpCode(HttpStatus.OK)
  public async listAdminPayoutAttempts(
    @Headers('x-tenant-id') tenantId: string | undefined,
    @Headers('x-user-id') userId: string | undefined,
    @Headers('x-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('status') status?: string
  ): Promise<{ readonly items: readonly PayoutExecutionAttemptDto[]; readonly totalCount: number }> {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.gatewayOps.listAdminPayoutAttempts(actor, status);
  }
}
