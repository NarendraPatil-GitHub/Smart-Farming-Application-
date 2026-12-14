// ============================================================================
// GC-10: PAYMENT MANAGEMENT, MARKETPLACE COMMISSION & FARMER SETTLEMENT DTOs
// ============================================================================

export type OrderFinancialStatus =
  | 'ORDER_CONFIRMED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_PROCESSING'
  | 'PARTIALLY_PAID'
  | 'PAYMENT_SUCCESS'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'PAYMENT_RECONCILIATION'
  | 'COMMISSION_CALCULATED'
  | 'FARMER_PAYABLE_CREATED'
  | 'SETTLEMENT_PENDING'
  | 'SETTLEMENT_PROCESSING'
  | 'SETTLEMENT_COMPLETED'
  | 'SETTLEMENT_FAILED'
  | 'SETTLEMENT_ON_HOLD'
  | 'REFUND_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'DISPUTED';

export type PaymentProviderType =
  | 'SANDBOX_MOCK'
  | 'MANUAL_OFFLINE'
  | 'UPI_ADAPTER'
  | 'GATEWAY_ADAPTER'
  | 'BANK_NEFT_IMPS';

export type PaymentExecutionMode = 'SANDBOX' | 'MANUAL' | 'LIVE_ADAPTER';

export type PaymentMethodType =
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'PAYMENT_GATEWAY'
  | 'MANUAL_RECORD'
  | 'CASH';

export type PaymentStageType = 'FULL' | 'ADVANCE' | 'BALANCE' | 'PARTIAL';

export type PaymentTransactionStatus =
  | 'PAYMENT_PENDING'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_PROCESSING'
  | 'PAYMENT_SUCCESS'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_CANCELLED'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'DISPUTED';

export type PaymentReconciliationStatus =
  | 'UNRECONCILED'
  | 'MATCHED'
  | 'DISCREPANCY'
  | 'RECONCILED';

export type CommissionScopeType =
  | 'GLOBAL_DEFAULT'
  | 'CATEGORY'
  | 'PRODUCT_CROP'
  | 'FARMER_SPECIFIC'
  | 'BUYER_SPECIFIC'
  | 'PROMOTIONAL_WAIVER';

export type CommissionCalculationType =
  | 'PERCENTAGE'
  | 'FIXED_FEE'
  | 'HYBRID_FIXED_PLUS_PCT'
  | 'WAIVER_ZERO';

export type PayoutMethodType = 'BANK_ACCOUNT' | 'UPI';

export type PayoutAccountVerificationStatus =
  | 'UNVERIFIED'
  | 'VERIFICATION_PENDING'
  | 'VERIFIED'
  | 'REJECTED';

export type FarmerPayableStatus =
  | 'NOT_ELIGIBLE'
  | 'ELIGIBLE'
  | 'PARTIALLY_SETTLED'
  | 'SETTLEMENT_PENDING'
  | 'SETTLEMENT_PROCESSING'
  | 'SETTLEMENT_COMPLETED'
  | 'SETTLEMENT_ON_HOLD'
  | 'SETTLEMENT_FAILED'
  | 'CANCELLED_REFUNDED'
  | 'DISPUTED';

export type SettlementBatchStatus =
  | 'SETTLEMENT_PENDING'
  | 'APPROVED'
  | 'SETTLEMENT_PROCESSING'
  | 'SETTLEMENT_COMPLETED'
  | 'SETTLEMENT_FAILED'
  | 'SETTLEMENT_ON_HOLD'
  | 'CANCELLED';

export type SettlementPayoutProvider =
  | 'SANDBOX_MOCK'
  | 'MANUAL_BANK_TRANSFER'
  | 'UPI_PAYOUT_ADAPTER'
  | 'IMPS_NEFT_ADAPTER';

export type RefundType =
  | 'FULL'
  | 'PARTIAL'
  | 'ORDER_CANCELLATION'
  | 'DISPUTE_APPROVED'
  | 'DUPLICATE_PAYMENT_REVERSAL';

export type RefundRequestStatus =
  | 'REFUND_PENDING'
  | 'APPROVED'
  | 'PROCESSING'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED'
  | 'REJECTED'
  | 'FAILED';

// ============================================================================
// 1. PAYMENT DTOs
// ============================================================================
export interface InitiatePaymentRequestDto {
  readonly orderId: string;
  readonly clientPaymentId?: string;
  readonly paymentMethod: PaymentMethodType;
  readonly paymentProvider?: PaymentProviderType;
  readonly paymentStage?: PaymentStageType;
  /** Optional partial/advance amount in integer paise; defaults to remaining order balance. */
  readonly amountPaise?: number;
  readonly manualEvidenceReference?: string | null;
  readonly paymentNotes?: string | null;
}

export interface ConfirmPaymentRequestDto {
  readonly gatewayReference: string;
  readonly callbackIdempotencyKey?: string;
  readonly settledAmountPaise?: number;
  readonly providerPayload?: Record<string, unknown>;
  readonly notes?: string | null;
}

export interface FailPaymentRequestDto {
  readonly failureReason: string;
  readonly callbackIdempotencyKey?: string;
  readonly cancelInsteadOfFail?: boolean;
  readonly providerPayload?: Record<string, unknown>;
}

export interface ReconcilePaymentRequestDto {
  readonly settledProviderAmountPaise: number;
  readonly gatewaySettlementReference?: string | null;
  readonly notes?: string | null;
  readonly markReconciled?: boolean;
}

export interface PaymentEventDto {
  readonly id: string;
  readonly paymentTransactionId: string;
  readonly fromStatus: string | null;
  readonly toStatus: string;
  readonly eventType: string;
  readonly idempotencyKey: string | null;
  readonly actorRole: 'BUYER' | 'FARMER' | 'ADMIN' | 'PROVIDER' | 'SYSTEM';
  readonly actorDisplayName: string;
  readonly reasonText: string | null;
  readonly providerPayload: Record<string, unknown>;
  readonly createdAt: string;
}

export interface PaymentReconciliationDto {
  readonly id: string;
  readonly paymentTransactionId: string;
  readonly expectedAmountPaise: number;
  readonly settledProviderAmountPaise: number;
  readonly variancePaise: number;
  readonly gatewaySettlementReference: string | null;
  readonly reconciliationStatus: 'MATCHED' | 'DISCREPANCY' | 'RECONCILED';
  readonly reconciliationNotes: string | null;
  readonly reconciledByDisplayName: string;
  readonly reconciledAt: string;
}

export interface PaymentTransactionDetailDto {
  readonly id: string;
  readonly paymentReference: string;
  readonly publicDisplayId: string;
  readonly clientPaymentId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly buyerTenantId: string;
  readonly farmerTenantId: string;
  readonly paymentProvider: PaymentProviderType;
  readonly paymentMode: PaymentExecutionMode;
  readonly paymentMethod: PaymentMethodType;
  readonly paymentStage: PaymentStageType;
  readonly grossAmountPaise: number;
  readonly grossAmountInr: number;
  readonly currencyCode: 'INR';
  readonly transactionStatus: PaymentTransactionStatus;
  readonly reconciliationStatus: PaymentReconciliationStatus;
  readonly gatewayReference: string | null;
  readonly callbackIdempotencyKey: string | null;
  readonly providerIntentId: string | null;
  readonly manualEvidenceReference: string | null;
  readonly failureReason: string | null;
  readonly paymentNotes: string | null;
  readonly initiatedAt: string;
  readonly confirmedAt: string | null;
  readonly failedAt: string | null;
  readonly reconciledAt: string | null;
  readonly reconciliation: PaymentReconciliationDto | null;
  readonly events: readonly PaymentEventDto[];
  readonly idempotentReplay?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface PaymentListResponseDto {
  readonly items: readonly PaymentTransactionDetailDto[];
  readonly totalCount: number;
}

// ============================================================================
// 2. COMMISSION POLICY & SNAPSHOT DTOs
// ============================================================================
export interface UpsertCommissionPolicyRequestDto {
  readonly policyCode?: string;
  readonly policyName: string;
  readonly description?: string | null;
  readonly scopeType: CommissionScopeType;
  readonly scopeCategory?: string | null;
  readonly scopeCropName?: string | null;
  readonly scopeFarmerTenantId?: string | null;
  readonly scopeBuyerTenantId?: string | null;
  readonly calculationType: CommissionCalculationType;
  /** Basis points (e.g., 250 = 2.50%). */
  readonly rateBps?: number;
  readonly fixedFeePaise?: number;
  readonly minCommissionPaise?: number | null;
  readonly maxCommissionPaise?: number | null;
  readonly applicableChargesPaise?: number;
  readonly applicableChargesLabel?: string | null;
  readonly taxPolicyEnabled?: boolean;
  readonly taxRateBps?: number;
  readonly taxPolicyLabel?: string | null;
  readonly priorityOrder?: number;
  readonly effectiveFromIso?: string;
  readonly effectiveUntilIso?: string | null;
  readonly isActive?: boolean;
}

export interface CommissionPolicyDto {
  readonly id: string;
  readonly policyCode: string;
  readonly publicDisplayId: string;
  readonly policyName: string;
  readonly description: string | null;
  readonly scopeType: CommissionScopeType;
  readonly scopeCategory: string | null;
  readonly scopeCropName: string | null;
  readonly scopeFarmerTenantId: string | null;
  readonly scopeBuyerTenantId: string | null;
  readonly calculationType: CommissionCalculationType;
  readonly rateBps: number;
  readonly ratePercent: number;
  readonly fixedFeePaise: number;
  readonly minCommissionPaise: number | null;
  readonly maxCommissionPaise: number | null;
  readonly applicableChargesPaise: number;
  readonly applicableChargesLabel: string | null;
  readonly taxPolicyEnabled: boolean;
  readonly taxRateBps: number;
  readonly taxPolicyLabel: string | null;
  readonly priorityOrder: number;
  readonly effectiveFrom: string;
  readonly effectiveUntil: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface CommissionEntryDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly farmerTenantId: string;
  readonly buyerTenantId: string;
  readonly policyId: string | null;
  readonly policyCodeSnapshot: string;
  readonly policySnapshot: Record<string, unknown>;
  readonly originalOrderAmountPaise: number;
  readonly commissionBasis: CommissionCalculationType;
  readonly commissionRateBps: number;
  readonly commissionRatePercent: number;
  readonly fixedFeePaise: number;
  readonly commissionAmountPaise: number;
  readonly applicableChargesPaise: number;
  readonly taxAmountPaise: number;
  readonly farmerGrossPayablePaise: number;
  readonly farmerNetPayablePaise: number;
  readonly isReversal: boolean;
  readonly reversedEntryId: string | null;
  readonly createdAt: string;
}

// ============================================================================
// 3. FARMER PAYOUT ACCOUNT, PAYABLE & SETTLEMENT DTOs
// ============================================================================
export interface UpsertFarmerPayoutAccountRequestDto {
  readonly payoutMethod: PayoutMethodType;
  readonly accountHolderName: string;
  readonly bankName?: string | null;
  readonly ifscCode?: string | null;
  readonly accountNumber?: string | null;
  readonly upiId?: string | null;
  readonly setAsDefault?: boolean;
}

export interface VerifyFarmerPayoutAccountRequestDto {
  readonly decision: 'VERIFIED' | 'REJECTED';
  readonly notes?: string | null;
}

export interface FarmerPayoutAccountDto {
  readonly id: string;
  readonly tenantId: string;
  readonly publicDisplayId: string;
  readonly payoutMethod: PayoutMethodType;
  readonly accountHolderName: string;
  readonly bankName: string | null;
  readonly ifscCode: string | null;
  readonly maskedAccountNumber: string | null;
  readonly maskedUpiId: string | null;
  readonly verificationStatus: PayoutAccountVerificationStatus;
  readonly verificationNotes: string | null;
  readonly verifiedAt: string | null;
  readonly isDefault: boolean;
  readonly accountStatus: 'ACTIVE' | 'INACTIVE';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface FarmerPayableDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly commissionEntryId: string | null;
  readonly farmerTenantId: string;
  readonly buyerTenantId: string;
  readonly grossOrderAmountPaise: number;
  readonly confirmedPaidPaise: number;
  readonly commissionDeductedPaise: number;
  readonly otherChargesPaise: number;
  readonly refundAdjustedPaise: number;
  readonly netPayablePaise: number;
  readonly settledAmountPaise: number;
  readonly remainingPayablePaise: number;
  readonly currencyCode: 'INR';
  readonly payableStatus: FarmerPayableStatus;
  readonly isOnHold: boolean;
  readonly holdReason: string | null;
  readonly eligibilitySnapshot: Record<string, unknown>;
  readonly eligibleAt: string | null;
  readonly fullySettledAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSettlementBatchRequestDto {
  readonly farmerTenantId: string;
  readonly idempotencyKey?: string;
  readonly payoutAccountId?: string;
  readonly payoutProvider?: SettlementPayoutProvider;
  readonly payableAllocations: readonly {
    readonly payableId: string;
    /** Optional partial allocation in integer paise; defaults to full remaining payable. */
    readonly allocatedPayoutPaise?: number;
  }[];
  readonly notes?: string | null;
}

export interface ApproveSettlementBatchRequestDto {
  readonly notes?: string | null;
}

export interface ProcessSettlementBatchRequestDto {
  readonly action: 'COMPLETE' | 'FAIL' | 'HOLD' | 'RETRY';
  readonly payoutReference?: string | null;
  readonly reason?: string | null;
}

export interface TogglePayableHoldRequestDto {
  readonly hold: boolean;
  readonly reason: string;
}

export interface SettlementItemDto {
  readonly id: string;
  readonly settlementBatchId: string;
  readonly farmerPayableId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly allocatedPayoutPaise: number;
  readonly itemStatus: 'PENDING' | 'APPROVED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  readonly createdAt: string;
}

export interface SettlementEventDto {
  readonly id: string;
  readonly settlementBatchId: string;
  readonly fromStatus: string | null;
  readonly toStatus: string;
  readonly eventType: string;
  readonly actorRole: 'FARMER' | 'ADMIN' | 'PROVIDER' | 'SYSTEM';
  readonly actorDisplayName: string;
  readonly reasonText: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
}

export interface SettlementBatchDetailDto {
  readonly id: string;
  readonly batchReference: string;
  readonly publicDisplayId: string;
  readonly idempotencyKey: string;
  readonly farmerTenantId: string;
  readonly payoutAccountId: string | null;
  readonly payoutAccountSnapshot: Record<string, unknown>;
  readonly totalGrossPaise: number;
  readonly totalCommissionPaise: number;
  readonly totalRefundAdjustmentsPaise: number;
  readonly totalNetPayoutPaise: number;
  readonly currencyCode: 'INR';
  readonly itemCount: number;
  readonly settlementStatus: SettlementBatchStatus;
  readonly payoutProvider: SettlementPayoutProvider;
  readonly payoutReference: string | null;
  readonly approvedAt: string | null;
  readonly processedAt: string | null;
  readonly completedAt: string | null;
  readonly failureReason: string | null;
  readonly holdReason: string | null;
  readonly notes: string | null;
  readonly retryCount: number;
  readonly items: readonly SettlementItemDto[];
  readonly events: readonly SettlementEventDto[];
  readonly idempotentReplay?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ============================================================================
// 4. REFUND & REVERSAL DTOs
// ============================================================================
export interface CreateRefundRequestDto {
  readonly paymentTransactionId: string;
  readonly refundType: RefundType;
  readonly requestedAmountPaise?: number;
  readonly reason: string;
  readonly clientRefundId?: string;
}

export interface ApproveRefundRequestDto {
  readonly approvedAmountPaise?: number;
  readonly decisionNotes?: string | null;
}

export interface RejectRefundRequestDto {
  readonly decisionNotes: string;
}

export interface CompleteRefundRequestDto {
  readonly idempotencyKey?: string;
  readonly providerRefundReference?: string | null;
  readonly notes?: string | null;
}

export interface RefundTransactionDto {
  readonly id: string;
  readonly refundRequestId: string;
  readonly paymentTransactionId: string;
  readonly orderId: string;
  readonly idempotencyKey: string;
  readonly providerName: string;
  readonly providerRefundReference: string;
  readonly amountPaise: number;
  readonly currencyCode: 'INR';
  readonly transactionStatus: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  readonly failureReason: string | null;
  readonly createdAt: string;
}

export interface RefundRequestDetailDto {
  readonly id: string;
  readonly refundReference: string;
  readonly publicDisplayId: string;
  readonly clientRefundId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly paymentTransactionId: string;
  readonly buyerTenantId: string;
  readonly farmerTenantId: string;
  readonly refundType: RefundType;
  readonly requestedAmountPaise: number;
  readonly approvedAmountPaise: number | null;
  readonly currencyCode: 'INR';
  readonly refundStatus: RefundRequestStatus;
  readonly reasonText: string;
  readonly requestedByRole: 'BUYER' | 'FARMER' | 'ADMIN';
  readonly requestedByDisplayName: string;
  readonly decidedByDisplayName: string | null;
  readonly decisionNotes: string | null;
  readonly decidedAt: string | null;
  readonly completedAt: string | null;
  readonly transactions: readonly RefundTransactionDto[];
  readonly idempotentReplay?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ============================================================================
// 5. FINANCIAL DASHBOARD DTOs (FARMER, BUYER, ADMIN)
// ============================================================================
export interface FarmerFinanceDashboardDto {
  readonly currencyCode: 'INR';
  readonly totalSalesPaise: number;
  readonly pendingPaymentsPaise: number;
  readonly confirmedReceivablesPaise: number;
  readonly totalCommissionDeductedPaise: number;
  readonly totalRefundAdjustmentsPaise: number;
  readonly netPayablePaise: number;
  readonly eligibleForSettlementPaise: number;
  readonly settledTotalPaise: number;
  readonly onHoldPayablesCount: number;
  readonly verifiedPayoutAccountsCount: number;
  readonly unverifiedPayoutAccountsCount: number;
  readonly recentPayables: readonly FarmerPayableDto[];
  readonly recentSettlements: readonly SettlementBatchDetailDto[];
}

export interface BuyerFinanceDashboardDto {
  readonly currencyCode: 'INR';
  readonly totalCommittedOrdersPaise: number;
  readonly totalPaidPaise: number;
  readonly outstandingObligationsPaise: number;
  readonly pendingPaymentTransactionsCount: number;
  readonly failedPaymentTransactionsCount: number;
  readonly totalRefundedPaise: number;
  readonly pendingRefundsCount: number;
  readonly recentPayments: readonly PaymentTransactionDetailDto[];
  readonly recentRefunds: readonly RefundRequestDetailDto[];
}

export interface AdminFinanceDashboardDto {
  readonly currencyCode: 'INR';
  readonly totalOrdersValuePaise: number;
  readonly confirmedOrdersCount: number;
  readonly totalPaymentsCount: number;
  readonly successfulPaymentsCount: number;
  readonly failedPaymentsCount: number;
  readonly totalConfirmedPaymentsPaise: number;
  readonly pendingReconciliationCount: number;
  readonly reconciliationDiscrepancyCount: number;
  readonly totalCommissionRevenuePaise: number;
  readonly totalFarmerOutstandingPayablesPaise: number;
  readonly eligiblePayablesCount: number;
  readonly onHoldPayablesCount: number;
  readonly totalSettledToFarmersPaise: number;
  readonly pendingSettlementBatchesCount: number;
  readonly failedSettlementBatchesCount: number;
  readonly pendingRefundsCount: number;
  readonly totalRefundedPaise: number;
  readonly pendingPayoutAccountsCount: number;
}
