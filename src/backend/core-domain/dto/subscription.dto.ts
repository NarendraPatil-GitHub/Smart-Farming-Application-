import type { MultilingualMessage } from '../common/farmer-ux-feedback';

export type SubscriptionCustomerCategory =
  | 'INDIVIDUAL_FARMER'
  | 'FPO_FARMER_GROUP'
  | 'BUYER_BUSINESS'
  | 'ESTATE_ENTERPRISE'
  | 'PLATFORM_ADMIN';

export type SubscriptionPlanStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type SubscriptionBillingFrequency = 'FREE' | 'MONTHLY' | 'ANNUAL';

export type SubscriptionStatus =
  | 'TRIAL'
  | 'ACTIVE'
  | 'PAYMENT_PENDING'
  | 'GRACE_PERIOD'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'CANCELLED';

export type SubscriptionInvoiceStatus =
  | 'DRAFT'
  | 'OPEN'
  | 'PAID'
  | 'VOID'
  | 'UNCOLLECTIBLE'
  | 'CREDITED'
  | 'REFUNDED';

export type SubscriptionPaymentStatus =
  | 'INITIATED'
  | 'PENDING'
  | 'CONFIRMED'
  | 'FAILED'
  | 'CANCELLED'
  | 'REFUNDED';

export type SubscriptionExecutionMode =
  | 'SANDBOX_MOCK'
  | 'MANUAL_ADMIN'
  | 'LIVE_GATEWAY';

export type EntitlementDecisionCode =
  | 'ALLOWED'
  | 'FEATURE_NOT_INCLUDED'
  | 'USAGE_LIMIT_REACHED'
  | 'SUBSCRIPTION_EXPIRED'
  | 'SUBSCRIPTION_REQUIRED'
  | 'TENANT_NOT_AUTHORIZED';

export type SubscriptionFeatureCode =
  | 'farm_management'
  | 'parcel_plot_management'
  | 'crop_cycle_management'
  | 'farm_activity_tracking'
  | 'harvest_records'
  | 'marketplace_discovery'
  | 'marketplace_selling'
  | 'organic_certification_tracking'
  | 'agri_inputs_buying'
  | 'basic_account_reports'
  | 'advanced_analytics'
  | 'fpo_collective_operations'
  | 'buyer_multi_location_procurement'
  | 'enterprise_data_exports'
  | 'weather_climate_intelligence';

export type SubscriptionUsageMetricCode =
  | 'max_farms'
  | 'max_parcels'
  | 'max_plots'
  | 'max_active_crop_cycles'
  | 'max_marketplace_listings'
  | 'max_fpo_members'
  | 'max_worker_accounts'
  | 'max_storage_mb'
  | 'max_monthly_report_exports'
  | 'max_business_profiles'
  | 'max_business_locations'
  | 'max_active_reminders';

export interface SubscriptionTaxConfigurationDto {
  readonly taxEnabled: boolean;
  readonly taxType: 'GST' | 'NONE';
  readonly taxRateBps: number; // e.g., 1800 = 18.00%; default 0 (admin-configurable, never hardcoded)
  readonly taxInclusive: boolean;
  readonly sacCode: string | null;
  readonly gstinRequired: boolean;
  readonly cgstBps?: number;
  readonly sgstBps?: number;
  readonly igstBps?: number;
}

export interface SubscriptionPlanVersionDto {
  readonly id: string;
  readonly planId: string;
  readonly versionNumber: number;
  readonly effectiveFrom: string;
  readonly effectiveUntil: string | null;
  readonly currency: 'INR';
  readonly billingFrequency: SubscriptionBillingFrequency;
  readonly amountPaise: number;
  readonly annualDiscountPct: number;
  readonly taxConfiguration: SubscriptionTaxConfigurationDto;
  readonly featureConfiguration: Readonly<Record<string, boolean>>;
  readonly usageLimitConfiguration: Readonly<Record<string, number>>;
  readonly graceRestrictedFeatures: readonly string[];
  readonly publishedStatus: SubscriptionPlanStatus;
  readonly publishedAt: string | null;
  readonly createdAt: string;
}

export interface SubscriptionPlanDto {
  readonly id: string;
  readonly planCode: string;
  readonly planName: string;
  readonly localizedNames: MultilingualMessage;
  readonly customerCategory: SubscriptionCustomerCategory;
  readonly description: string;
  readonly localizedDescriptions: MultilingualMessage;
  readonly status: SubscriptionPlanStatus;
  readonly displayOrder: number;
  readonly trialDays: number;
  readonly trialEligible: boolean;
  readonly isFreePlan: boolean;
  readonly gracePeriodDays: number;
  readonly versions: readonly SubscriptionPlanVersionDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TenantSubscriptionDto {
  readonly id: string;
  readonly tenantId: string;
  readonly planId: string;
  readonly planCode: string;
  readonly planName: string;
  readonly localizedPlanNames: MultilingualMessage;
  readonly customerCategory: SubscriptionCustomerCategory;
  readonly planVersionId: string;
  readonly versionNumber: number;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly billingFrequency: SubscriptionBillingFrequency;
  readonly contractedAmountPaise: number;
  readonly contractedCurrency: 'INR';
  readonly isFreePlan: boolean;
  readonly isComplimentary: boolean;
  readonly complimentaryReason: string | null;
  readonly trialStartedAt: string | null;
  readonly trialEndsAt: string | null;
  readonly trialDaysRemaining: number | null;
  readonly currentPeriodStart: string;
  readonly currentPeriodEnd: string | null;
  readonly nextBillingAt: string | null;
  readonly gracePeriodEndsAt: string | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly cancelledAt: string | null;
  readonly cancellationEffectiveAt: string | null;
  readonly cancellationReason: string | null;
  readonly suspendedAt: string | null;
  readonly suspensionReason: string | null;
  readonly featureConfiguration: Readonly<Record<string, boolean>>;
  readonly usageLimitConfiguration: Readonly<Record<string, number>>;
  readonly taxConfiguration: SubscriptionTaxConfigurationDto;
  readonly sandboxModeEnforced: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SubscriptionUsageItemDto {
  readonly metricCode: SubscriptionUsageMetricCode;
  readonly usagePeriod: string;
  readonly currentUsage: number;
  readonly limit: number;
  readonly remaining: number;
  readonly utilizationPct: number;
  readonly overLimitPreservedExisting: boolean;
  readonly approachingLimit: boolean;
}

export interface TenantSubscriptionUsageResponseDto {
  readonly tenantId: string;
  readonly planCode: string;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly items: readonly SubscriptionUsageItemDto[];
  readonly evaluatedAtIso: string;
}

export interface EntitlementEvaluationResultDto {
  readonly decision: EntitlementDecisionCode;
  readonly allowed: boolean;
  readonly tenantId: string;
  readonly subscriptionId: string | null;
  readonly planCode: string;
  readonly subscriptionStatus: SubscriptionStatus | 'LEGACY_DEFAULT';
  readonly featureCode: string;
  readonly currentUsage?: number;
  readonly limit?: number;
  readonly recommendedPlanCode?: string | null;
  readonly reason: string;
  readonly localizedReason: MultilingualMessage;
}

export interface SubscriptionInvoiceDto {
  readonly id: string;
  readonly tenantId: string;
  readonly subscriptionId: string;
  readonly planVersionId: string;
  readonly invoiceNumber: string;
  readonly invoiceStatus: SubscriptionInvoiceStatus;
  readonly billingFrequency: SubscriptionBillingFrequency;
  readonly subtotalPaise: number;
  readonly discountPaise: number;
  readonly creditAdjustmentPaise: number;
  readonly taxableAmountPaise: number;
  readonly taxPaise: number;
  readonly taxBreakdown: Readonly<Record<string, unknown>>;
  readonly totalPaise: number;
  readonly currency: 'INR';
  readonly billingPeriodStart: string;
  readonly billingPeriodEnd: string;
  readonly dueDate: string;
  readonly paidAt: string | null;
  readonly isSandboxInvoice: boolean;
  readonly promotionCode: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface SubscriptionPaymentDto {
  readonly id: string;
  readonly tenantId: string;
  readonly subscriptionId: string;
  readonly invoiceId: string;
  readonly paymentProvider: string;
  readonly executionMode: SubscriptionExecutionMode;
  readonly paymentMethod: string;
  readonly providerOrderId: string | null;
  readonly providerReference: string | null;
  readonly amountPaise: number;
  readonly currency: 'INR';
  readonly paymentStatus: SubscriptionPaymentStatus;
  readonly idempotencyKey: string;
  readonly receiptNumber: string | null;
  readonly failureCode: string | null;
  readonly failureReason: string | null;
  readonly isSandboxPayment: boolean;
  readonly paymentConfirmedAt: string | null;
  readonly createdAt: string;
}

export interface SubscriptionEventDto {
  readonly id: string;
  readonly tenantId: string;
  readonly subscriptionId: string;
  readonly eventType: string;
  readonly previousStatus: string | null;
  readonly newStatus: string | null;
  readonly actorUserId: string | null;
  readonly actorRole: string;
  readonly eventMetadata: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface SubscriptionPromotionDto {
  readonly id: string;
  readonly promotionCode: string;
  readonly description: string | null;
  readonly discountType: 'PERCENTAGE' | 'FIXED_PAISE';
  readonly discountValue: number;
  readonly applicablePlanIds: readonly string[];
  readonly startAt: string;
  readonly endAt: string | null;
  readonly usageLimit: number | null;
  readonly currentRedemptions: number;
  readonly status: 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'ARCHIVED';
  readonly createdAt: string;
}

// ============================================================================
// REQUEST DTOs
// ============================================================================

export interface StartTrialRequestDto {
  readonly planCode: string;
  readonly billingFrequency?: 'MONTHLY' | 'ANNUAL';
  readonly explicitTrialConsentAccepted: boolean;
}

export interface SubscriptionCheckoutRequestDto {
  readonly planCode: string;
  readonly billingFrequency: SubscriptionBillingFrequency;
  readonly paymentMethod?: 'UPI' | 'NETBANKING' | 'CARD' | 'BANK_TRANSFER' | 'SANDBOX_MOCK';
  readonly promotionCode?: string;
  readonly idempotencyKey?: string;
}

export interface ConfirmSandboxSubscriptionPaymentRequestDto {
  readonly paymentId: string;
  readonly providerReference?: string;
  readonly simulateFailure?: boolean;
  readonly failureReason?: string;
}

export interface ChangeSubscriptionPlanRequestDto {
  readonly targetPlanCode: string;
  readonly billingFrequency: SubscriptionBillingFrequency;
  readonly promotionCode?: string;
  readonly idempotencyKey?: string;
}

export interface CancelSubscriptionRequestDto {
  readonly immediate?: boolean;
  readonly reason?: string;
}

export interface ChangeBillingFrequencyRequestDto {
  readonly billingFrequency: 'MONTHLY' | 'ANNUAL';
  readonly idempotencyKey?: string;
}

export interface AdminCreateOrUpdatePlanRequestDto {
  readonly planCode: string;
  readonly planName: string;
  readonly localizedNames?: Partial<MultilingualMessage>;
  readonly customerCategory: SubscriptionCustomerCategory;
  readonly description: string;
  readonly localizedDescriptions?: Partial<MultilingualMessage>;
  readonly displayOrder?: number;
  readonly trialDays?: number;
  readonly trialEligible?: boolean;
  readonly isFreePlan?: boolean;
  readonly gracePeriodDays?: number;
  readonly versions?: readonly {
    readonly billingFrequency: SubscriptionBillingFrequency;
    readonly amountPaise: number;
    readonly annualDiscountPct?: number;
    readonly taxConfiguration?: Partial<SubscriptionTaxConfigurationDto>;
    readonly featureConfiguration?: Record<string, boolean>;
    readonly usageLimitConfiguration?: Record<string, number>;
    readonly graceRestrictedFeatures?: string[];
  }[];
}

export interface AdminPublishPlanRequestDto {
  readonly billingFrequencies?: readonly SubscriptionBillingFrequency[];
  readonly effectiveFromIso?: string;
}

export interface AdminComplimentarySubscriptionRequestDto {
  readonly planCode?: string;
  readonly billingFrequency?: SubscriptionBillingFrequency;
  readonly durationDays?: number;
  readonly reason: string;
}

export interface AdminSuspendSubscriptionRequestDto {
  readonly reason: string;
}

export interface AdminReactivateSubscriptionRequestDto {
  readonly reason: string;
}

export interface AdminApproveTrialExceptionRequestDto {
  readonly tenantId: string;
  readonly planCode: string;
  readonly trialDays?: number;
  readonly reason: string;
}

export interface AdminCreatePromotionRequestDto {
  readonly promotionCode: string;
  readonly description?: string;
  readonly discountType: 'PERCENTAGE' | 'FIXED_PAISE';
  readonly discountValue: number;
  readonly applicablePlanIds?: readonly string[];
  readonly startAtIso?: string;
  readonly endAtIso?: string | null;
  readonly usageLimit?: number | null;
}

export interface AdminSubscriptionReportDto {
  readonly generatedAtIso: string;
  readonly currency: 'INR';
  readonly livePaymentModeEnabled: boolean;
  readonly payoutLiveModeEnabled: boolean;
  readonly revenueDisclaimer: string;
  readonly tenantsByPlan: readonly {
    readonly planCode: string;
    readonly planName: string;
    readonly customerCategory: string;
    readonly totalTenants: number;
    readonly activeTenants: number;
    readonly trialTenants: number;
  }[];
  readonly freeSubscriptionsCount: number;
  readonly paidActiveSubscriptionsCount: number;
  readonly complimentarySubscriptionsCount: number;
  readonly activeTrialsCount: number;
  readonly totalTrialsStartedCount: number;
  readonly trialsConvertedCount: number;
  readonly trialToPaidConversionRatePct: number;
  readonly contractedMrrPaise: number;
  readonly contractedArrPaise: number;
  readonly actualCollectedLiveRevenuePaise: number;
  readonly sandboxConfirmedPaymentsPaise: number;
  readonly sandboxConfirmedPaymentsCount: number;
  readonly monthlyBillingCount: number;
  readonly annualBillingCount: number;
  readonly cancellationsCount: number;
  readonly failedPaymentsCount: number;
  readonly renewalsCompletedCount: number;
  readonly renewalRatePct: number;
  readonly averageRevenuePerPayingTenantPaise: number;
  readonly usageDistribution: readonly {
    readonly featureCode: string;
    readonly tenantsTracked: number;
    readonly totalUsage: number;
  }[];
}
