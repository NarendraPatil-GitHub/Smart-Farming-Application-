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
import { FoundationConfigService } from '../../foundation/config/foundation-config.service';
import {
  type SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminApproveTrialExceptionRequestDto,
  AdminComplimentarySubscriptionRequestDto,
  AdminCreateOrUpdatePlanRequestDto,
  AdminCreatePromotionRequestDto,
  AdminPublishPlanRequestDto,
  AdminReactivateSubscriptionRequestDto,
  AdminSuspendSubscriptionRequestDto,
  CancelSubscriptionRequestDto,
  ChangeBillingFrequencyRequestDto,
  ChangeSubscriptionPlanRequestDto,
  ConfirmSandboxSubscriptionPaymentRequestDto,
  StartTrialRequestDto,
  SubscriptionCheckoutRequestDto,
  SubscriptionPlanStatus,
} from '../dto/subscription.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { SubscriptionBillingService } from '../services/subscription-billing.service';
import { SubscriptionEntitlementService } from '../services/subscription-entitlement.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveLocale(localeHeader?: string): SupportedFarmerLocale {
  return localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
}

/**
 * GC-17 Customer Subscription, Plans, Trial, Billing & Entitlement Controller
 */
@Controller('api/v1/subscriptions')
export class SubscriptionController {
  constructor(
    @Inject(SubscriptionBillingService)
    private readonly billingService: SubscriptionBillingService,
    @Inject(SubscriptionEntitlementService)
    private readonly entitlementService: SubscriptionEntitlementService,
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
        'Please sign in to access subscription and billing features.',
    });
  }

  private async extractOptionalActorContext(
    tenantIdHeader?: string,
    userIdHeader?: string,
    localeHeader?: string,
    authorizationHeader?: string
  ): Promise<RequestActorContext | null> {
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
    return null;
  }

  @Get('plans')
  public async listPublishedPlans(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string,
    @Query('category') category?: string
  ) {
    const actor = await this.extractOptionalActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    return this.billingService.listPublishedPlans(actor, category);
  }

  @Get('current')
  public async getCurrentSubscription(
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
    return this.billingService.getCurrentSubscription(actor);
  }

  @Get('usage')
  public async getUsageSummary(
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
    return this.entitlementService.getTenantUsageSummary(actor);
  }

  @Get('entitlements/check')
  public async checkFeatureEntitlement(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string,
    @Query('featureCode') featureCode?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    const code = (featureCode ?? '').trim();
    if (!code) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_FEATURE_CODE_REQUIRED',
        title: 'Feature Code Required',
        farmerFriendlyDetail: 'Specify a featureCode query parameter to evaluate.',
      });
    }
    return this.entitlementService.evaluateFeatureEntitlement(actor, code);
  }

  @Post('trial')
  @HttpCode(HttpStatus.CREATED)
  public async startTrial(
    @Body() body: StartTrialRequestDto,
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
    return this.billingService.startFreeTrial(actor, body);
  }

  @Post('trial/process-expiry')
  @HttpCode(HttpStatus.OK)
  public async processTrialExpiry(
    @Body() body: { readonly referenceNowIso?: string } | undefined,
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
    return this.billingService.processTrialExpiryForTenant(
      actor,
      body?.referenceNowIso
    );
  }

  @Post('reminders/dispatch')
  @HttpCode(HttpStatus.OK)
  public async dispatchLifecycleReminders(
    @Body() body: { readonly referenceNowIso?: string } | undefined,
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
    return this.billingService.dispatchLifecycleRemindersForTenant(
      actor,
      body?.referenceNowIso
    );
  }

  @Post('checkout')
  @HttpCode(HttpStatus.CREATED)
  public async checkout(
    @Body() body: SubscriptionCheckoutRequestDto,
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
    return this.billingService.checkoutSubscription(actor, body);
  }

  @Post('payments/sandbox-confirm')
  @HttpCode(HttpStatus.OK)
  public async confirmOrFailSandboxPayment(
    @Body() body: ConfirmSandboxSubscriptionPaymentRequestDto,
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
    return this.billingService.confirmOrFailSandboxPayment(actor, body);
  }

  @Post('renew')
  @HttpCode(HttpStatus.CREATED)
  public async generateContractedRenewal(
    @Body() body: { readonly idempotencyKey?: string } | undefined,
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
    return this.billingService.generateContractedRenewalInvoice(
      actor,
      body?.idempotencyKey
    );
  }

  @Post('change-plan')
  @HttpCode(HttpStatus.OK)
  public async changePlan(
    @Body() body: ChangeSubscriptionPlanRequestDto,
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
    return this.billingService.changePlan(actor, body);
  }

  @Post('change-billing-frequency')
  @HttpCode(HttpStatus.OK)
  public async changeBillingFrequency(
    @Body() body: ChangeBillingFrequencyRequestDto,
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
    return this.billingService.changeBillingFrequency(actor, body);
  }

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  public async cancelSubscription(
    @Body() body: CancelSubscriptionRequestDto,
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
    return this.billingService.cancelSubscription(actor, body);
  }

  @Get('invoices')
  public async listInvoices(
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
    const invoices = await this.billingService.listTenantInvoices(actor);
    return { invoices };
  }

  @Get('payments')
  public async listPayments(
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
    const payments = await this.billingService.listTenantPayments(actor);
    return { payments };
  }

  @Get('events')
  public async listEvents(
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
    const events = await this.billingService.listTenantSubscriptionEvents(actor);
    return { events };
  }
}

/**
 * GC-17 Restricted Platform Administrator Subscription Console Controller
 *
 * Strictly restricted to authorized Platform Administrators.
 * Scoped exclusively to subscription plans, versions, promotions, billing overrides,
 * and aggregate subscription analytics — NEVER exposes tenant farm, crop, harvest,
 * or marketplace order data.
 */
@Controller('api/v1/admin')
export class AdminSubscriptionController {
  constructor(
    @Inject(SubscriptionBillingService)
    private readonly billingService: SubscriptionBillingService,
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
        'Please sign in with a Platform Administrator account to access subscription administration.',
    });
  }

  @Get('subscription-plans')
  public async listPlans(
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
    const plans = await this.billingService.adminListPlans(actor);
    return { plans };
  }

  @Post('subscription-plans')
  @HttpCode(HttpStatus.CREATED)
  public async createPlan(
    @Body() body: AdminCreateOrUpdatePlanRequestDto,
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
    return this.billingService.adminCreatePlan(actor, body);
  }

  @Patch('subscription-plans/:id')
  public async updatePlan(
    @Param('id') planId: string,
    @Body()
    body: Partial<AdminCreateOrUpdatePlanRequestDto> & {
      readonly status?: SubscriptionPlanStatus;
    },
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
    return this.billingService.adminUpdatePlan(actor, planId, body);
  }

  @Post('subscription-plans/:id/publish')
  @HttpCode(HttpStatus.OK)
  public async publishPlan(
    @Param('id') planId: string,
    @Body() body: AdminPublishPlanRequestDto | undefined,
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
    return this.billingService.adminPublishPlan(actor, planId, body);
  }

  @Get('subscriptions')
  public async listSubscriptions(
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('x-user-id') userIdHeader?: string,
    @Headers('x-locale') localeHeader?: string,
    @Headers('authorization') authorizationHeader?: string,
    @Query('status') status?: string,
    @Query('planCode') planCode?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    const actor = await this.extractActorContext(
      tenantIdHeader,
      userIdHeader,
      localeHeader,
      authorizationHeader
    );
    const subscriptions = await this.billingService.adminListSubscriptions(
      actor,
      {
        status,
        planCode,
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
      }
    );
    return { subscriptions };
  }

  @Get('subscriptions/:id')
  public async getSubscriptionDetail(
    @Param('id') subscriptionId: string,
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
    return this.billingService.adminGetSubscriptionDetail(
      actor,
      subscriptionId
    );
  }

  @Post('subscriptions/:id/complimentary')
  @HttpCode(HttpStatus.OK)
  public async grantComplimentary(
    @Param('id') subscriptionId: string,
    @Body() body: AdminComplimentarySubscriptionRequestDto,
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
    return this.billingService.adminGrantComplimentarySubscription(
      actor,
      subscriptionId,
      body
    );
  }

  @Post('subscriptions/:id/suspend')
  @HttpCode(HttpStatus.OK)
  public async suspendSubscription(
    @Param('id') subscriptionId: string,
    @Body() body: AdminSuspendSubscriptionRequestDto,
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
    return this.billingService.adminSuspendSubscription(
      actor,
      subscriptionId,
      body
    );
  }

  @Post('subscriptions/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  public async reactivateSubscription(
    @Param('id') subscriptionId: string,
    @Body() body: AdminReactivateSubscriptionRequestDto,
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
    return this.billingService.adminReactivateSubscription(
      actor,
      subscriptionId,
      body
    );
  }

  @Post('subscription-trial-exceptions')
  @HttpCode(HttpStatus.CREATED)
  public async approveTrialException(
    @Body() body: AdminApproveTrialExceptionRequestDto,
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
    return this.billingService.adminApproveTrialException(actor, body);
  }

  @Get('subscription-promotions')
  public async listPromotions(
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
    const promotions = await this.billingService.adminListPromotions(actor);
    return { promotions };
  }

  @Post('subscription-promotions')
  @HttpCode(HttpStatus.CREATED)
  public async createPromotion(
    @Body() body: AdminCreatePromotionRequestDto,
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
    return this.billingService.adminCreatePromotion(actor, body);
  }

  @Get('subscription-failed-payments')
  public async listFailedPayments(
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
    const failedPayments =
      await this.billingService.adminListFailedPayments(actor);
    return { failedPayments };
  }

  @Get('subscription-reports')
  public async getSubscriptionReports(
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
    return this.billingService.adminGetSubscriptionReports(actor);
  }
}
