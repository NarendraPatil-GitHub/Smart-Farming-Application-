export type DisputeCategory =
  | 'QUALITY_MISMATCH'
  | 'DAMAGED_OR_SPOILED_PRODUCE'
  | 'QUANTITY_SHORTAGE'
  | 'WRONG_ITEM_OR_VARIETY'
  | 'LATE_OR_NON_DELIVERY'
  | 'PACKAGING_DAMAGE'
  | 'PAYMENT_OR_BILLING_ISSUE'
  | 'CANCELLATION_DISPUTE'
  | 'UNAUTHORIZED_OR_FRAUDULENT_ACTIVITY'
  | 'OTHER';

export type DisputeSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type DisputeStatus =
  | 'OPEN'
  | 'AWAITING_FARMER_RESPONSE'
  | 'AWAITING_BUYER_RESPONSE'
  | 'UNDER_REVIEW'
  | 'RESOLUTION_PROPOSED'
  | 'RESOLVED'
  | 'REJECTED'
  | 'ESCALATED'
  | 'CLOSED';

export type DisputeResolutionType =
  | 'FULL_REFUND'
  | 'PARTIAL_REFUND'
  | 'RETURN_AND_REFUND'
  | 'REPLACEMENT'
  | 'ORDER_CANCELLATION'
  | 'PRICE_ADJUSTMENT'
  | 'NO_REFUND_REJECTED'
  | 'OTHER';

export type ReturnScope = 'FULL' | 'PARTIAL' | 'PRE_DELIVERY';

export type PerishabilityTier =
  | 'PERISHABLE_FRESH'
  | 'SEMI_PERISHABLE'
  | 'NON_PERISHABLE_DRY';

export type ReturnRequestStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PICKUP_SCHEDULED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'RETURN_DELIVERED'
  | 'INSPECTED_ACCEPTED'
  | 'INSPECTED_DISPUTED'
  | 'COMPLETED'
  | 'CANCELLED';

export type ReturnInspectionStatus =
  | 'PENDING'
  | 'PASSED_RESTOCK'
  | 'PASSED_DISPOSE'
  | 'PARTIAL_DAMAGE'
  | 'REJECTED_AT_INSPECTION';

export type ReturnDispositionAction =
  | 'RESTOCK_LOT'
  | 'COMPOST_OR_DISPOSE'
  | 'SECONDARY_PROCESSING'
  | 'SALVAGE_LOCAL'
  | 'RETURN_TO_BUYER'
  | 'PENDING_ADMIN';

export interface CreateDisputeRequestDto {
  readonly orderId: string;
  readonly orderItemId?: string | null;
  readonly produceLotId?: string | null;
  readonly listingId?: string | null;
  readonly shipmentId?: string | null;
  readonly disputeCategory: DisputeCategory;
  readonly severity?: DisputeSeverity;
  readonly title: string;
  readonly description: string;
  readonly affectedQuantity?: number | null;
  readonly affectedUnit?: string | null;
  readonly requestedResolutionType?: Exclude<
    DisputeResolutionType,
    'NO_REFUND_REJECTED'
  >;
  readonly requestedRefundPaise?: number;
  readonly idempotencyKey?: string;
}

export interface FarmerRespondDisputeRequestDto {
  readonly action: 'ACCEPT' | 'CONTEST' | 'PROPOSE_RESOLUTION';
  readonly message: string;
  readonly proposedResolutionType?: DisputeResolutionType;
  readonly proposedRefundPaise?: number;
  readonly requiresReturn?: boolean;
  readonly resolutionTerms?: string;
  readonly idempotencyKey?: string;
}

export interface BuyerRespondDisputeRequestDto {
  readonly action: 'REPLY' | 'ACCEPT_PROPOSAL' | 'REJECT_PROPOSAL' | 'ESCALATE';
  readonly message: string;
  readonly resolutionId?: string | null;
  readonly escalationReason?: string | null;
}

export interface UploadDisputeEvidenceRequestDto {
  readonly fileName: string;
  readonly mimeType: string;
  readonly contentBase64: string;
  readonly caption?: string | null;
  readonly evidencePurpose?:
    | 'DISPUTE_CLAIM'
    | 'FARMER_RESPONSE'
    | 'RETURN_REQUEST'
    | 'RETURN_REJECTION'
    | 'RETURN_POD'
    | 'RETURN_INSPECTION'
    | 'ADMIN_REVIEW';
  readonly returnRequestId?: string | null;
}

export interface CreateReturnRequestDto {
  readonly orderId: string;
  readonly disputeId?: string | null;
  readonly returnScope?: ReturnScope;
  readonly returnedQuantity: number;
  readonly unit?: string;
  readonly reasonText: string;
  readonly pickupAddressLabel?: string;
  readonly requestedRefundPaise?: number;
  readonly conditionNotes?: string;
  readonly idempotencyKey?: string;
}

export interface DecideReturnRequestDto {
  readonly decision: 'APPROVE' | 'REJECT';
  readonly decisionReason: string;
  readonly evidenceId?: string | null;
}

export interface ScheduleReturnPickupRequestDto {
  readonly transporterProfileId?: string | null;
  readonly vehicleId?: string | null;
  readonly scheduledPickupAt: string;
  readonly pickupAddressLabel?: string;
  readonly returnDestinationLabel?: string;
  readonly remarks?: string;
}

export interface UpdateReturnLogisticsRequestDto {
  readonly status: 'PICKED_UP' | 'IN_TRANSIT' | 'RETURN_DELIVERED';
  readonly locationLabel?: string;
  readonly remarks?: string;
  readonly returnPodReference?: string;
  readonly returnPodEvidenceId?: string | null;
}

export interface InspectReturnRequestDto {
  readonly inspectionStatus: Exclude<ReturnInspectionStatus, 'PENDING'>;
  readonly dispositionAction: ReturnDispositionAction;
  readonly inspectionNotes: string;
  readonly triggerRefundExecution?: boolean;
  readonly approvedRefundPaise?: number;
  readonly idempotencyKey?: string;
}

export interface AdminRequestDisputeInfoDto {
  readonly targetParty: 'BUYER' | 'FARMER';
  readonly message: string;
  readonly responseWindowHours?: number;
}

export interface AdminEscalateDisputeDto {
  readonly reason: string;
  readonly severity?: DisputeSeverity;
}

export interface AdminDecideDisputeDto {
  readonly decision: 'RESOLVE' | 'REJECT';
  readonly resolutionType: DisputeResolutionType;
  readonly decisionNotes: string;
  readonly approvedRefundPaise?: number;
  readonly executeRefundImmediately?: boolean;
  readonly idempotencyKey?: string;
}

export interface AdminCloseDisputeDto {
  readonly closingNotes: string;
}

export interface EvaluateOrderCancellationDto {
  readonly cancellationScope?: 'FULL' | 'PARTIAL';
  readonly cancelledQuantity?: number;
  readonly reason: string;
  readonly initiateRefundIfPaid?: boolean;
  readonly idempotencyKey?: string;
}

export interface DisputeMessageDto {
  readonly id: string;
  readonly disputeId: string;
  readonly senderRole: 'BUYER' | 'FARMER' | 'ADMIN' | 'SYSTEM';
  readonly senderUserId: string;
  readonly senderDisplayName: string;
  readonly responseAction: string;
  readonly messageText: string;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
}

export interface DisputeEvidenceDto {
  readonly id: string;
  readonly disputeId: string;
  readonly returnRequestId: string | null;
  readonly originalFileName: string;
  readonly mimeType: string;
  readonly fileSizeBytes: number;
  readonly sha256Checksum: string;
  readonly evidencePurpose: string;
  readonly caption: string | null;
  readonly uploadedByRole: 'BUYER' | 'FARMER' | 'TRANSPORTER' | 'ADMIN';
  readonly uploadedByUserId: string;
  readonly uploadedByDisplayName: string;
  readonly downloadPath: string;
  readonly createdAt: string;
}

export interface DisputeEventDto {
  readonly id: string;
  readonly disputeId: string;
  readonly fromStatus: string | null;
  readonly toStatus: string;
  readonly eventType: string;
  readonly actorRole: string;
  readonly actorUserId: string | null;
  readonly actorDisplayName: string;
  readonly reasonText: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
}

export interface DisputeResolutionDto {
  readonly id: string;
  readonly disputeId: string;
  readonly proposedByRole: 'BUYER' | 'FARMER' | 'ADMIN';
  readonly proposedByUserId: string;
  readonly proposedByDisplayName: string;
  readonly resolutionType: DisputeResolutionType;
  readonly proposedRefundPaise: number;
  readonly currencyCode: 'INR';
  readonly requiresReturn: boolean;
  readonly resolutionTerms: string;
  readonly proposalStatus: string;
  readonly decidedByRole: string | null;
  readonly decisionNotes: string | null;
  readonly linkedRefundRequestId: string | null;
  readonly decidedAt: string | null;
  readonly executedAt: string | null;
  readonly createdAt: string;
}

export interface DisputeSummaryDto {
  readonly id: string;
  readonly disputeCode: string;
  readonly publicDisplayId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly orderItemId: string | null;
  readonly produceLotId: string | null;
  readonly listingId: string | null;
  readonly shipmentId: string | null;
  readonly buyerTenantId: string;
  readonly buyerDisplayName: string;
  readonly farmerTenantId: string;
  readonly farmerDisplayName: string;
  readonly cropName: string;
  readonly disputeCategory: DisputeCategory;
  readonly severity: DisputeSeverity;
  readonly disputeStatus: DisputeStatus;
  readonly title: string;
  readonly description: string;
  readonly affectedQuantity: number | null;
  readonly affectedUnit: string | null;
  readonly requestedResolutionType: string;
  readonly requestedRefundPaise: number;
  readonly approvedRefundPaise: number | null;
  readonly linkedRefundRequestId: string | null;
  readonly currencyCode: 'INR';
  readonly farmerResponseDueAt: string;
  readonly buyerResponseDueAt: string | null;
  readonly resolutionSlaDueAt: string;
  readonly slaBreached: boolean;
  readonly escalatedAt: string | null;
  readonly escalationReason: string | null;
  readonly resolvedAt: string | null;
  readonly closedAt: string | null;
  readonly resolutionSummary: string | null;
  readonly decidedByRole: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReturnEventDto {
  readonly id: string;
  readonly returnRequestId: string;
  readonly fromStatus: string | null;
  readonly toStatus: string;
  readonly eventType: string;
  readonly actorRole: string;
  readonly actorDisplayName: string;
  readonly locationLabel: string | null;
  readonly reasonText: string | null;
  readonly createdAt: string;
}

export interface ReturnRequestDto {
  readonly id: string;
  readonly returnCode: string;
  readonly publicDisplayId: string;
  readonly disputeId: string | null;
  readonly orderId: string;
  readonly orderReference: string;
  readonly outboundShipmentId: string | null;
  readonly buyerTenantId: string;
  readonly farmerTenantId: string;
  readonly transporterTenantId: string | null;
  readonly transporterProfileId: string | null;
  readonly vehicleId: string | null;
  readonly returnScope: ReturnScope;
  readonly cropName: string;
  readonly returnedQuantity: number;
  readonly unit: string;
  readonly isPerishableProduce: boolean;
  readonly perishabilityTier: PerishabilityTier;
  readonly autoApprovalBlocked: boolean;
  readonly perishabilityPolicyNote: string;
  readonly returnStatus: ReturnRequestStatus;
  readonly reasonText: string;
  readonly decisionReason: string | null;
  readonly decidedByRole: string | null;
  readonly decidedAt: string | null;
  readonly pickupAddressLabel: string;
  readonly returnDestinationLabel: string;
  readonly scheduledPickupAt: string | null;
  readonly pickedUpAt: string | null;
  readonly returnDeliveredAt: string | null;
  readonly returnPodReference: string | null;
  readonly returnPodEvidenceId: string | null;
  readonly lastTransitLocation: string | null;
  readonly lastTransitRemarks: string | null;
  readonly inspectionStatus: ReturnInspectionStatus;
  readonly dispositionAction: ReturnDispositionAction | null;
  readonly inspectionNotes: string | null;
  readonly inspectedAt: string | null;
  readonly requestedRefundPaise: number;
  readonly linkedRefundRequestId: string | null;
  readonly events?: readonly ReturnEventDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TransporterReturnPickupDto {
  readonly returnId: string;
  readonly returnCode: string;
  readonly publicDisplayId: string;
  readonly orderReference: string;
  readonly cropName: string;
  readonly returnedQuantity: number;
  readonly unit: string;
  readonly returnStatus: ReturnRequestStatus;
  readonly pickupAddressLabel: string;
  readonly returnDestinationLabel: string;
  readonly scheduledPickupAt: string | null;
  readonly pickedUpAt: string | null;
  readonly returnDeliveredAt: string | null;
  readonly returnPodReference: string | null;
  readonly lastTransitLocation: string | null;
  readonly lastTransitRemarks: string | null;
  readonly updatedAt: string;
}

export interface DisputeDetailDto {
  readonly dispute: DisputeSummaryDto;
  readonly messages: readonly DisputeMessageDto[];
  readonly evidence: readonly DisputeEvidenceDto[];
  readonly resolutions: readonly DisputeResolutionDto[];
  readonly returns: readonly ReturnRequestDto[];
  readonly events: readonly DisputeEventDto[];
  readonly refundSummary: {
    readonly totalOrderPaise: number;
    readonly confirmedPaidPaise: number;
    readonly totalRefundedPaise: number;
    readonly remainingRefundablePaise: number;
    readonly sandboxModeEnforced: boolean;
    readonly linkedRefundStatus: string | null;
    readonly linkedRefundReference: string | null;
  };
  readonly idempotentReplay?: boolean;
}

export interface OrderCancellationEligibilityDto {
  readonly orderId: string;
  readonly orderReference: string;
  readonly orderStatus: string;
  readonly shipmentStatus: string | null;
  readonly stageCategory:
    | 'PRE_FARMER_ACCEPTANCE'
    | 'POST_ACCEPTANCE_PRE_DISPATCH'
    | 'IN_TRANSIT_OR_DISPATCHED'
    | 'POST_DELIVERY'
    | 'TERMINAL_CANCELLED_OR_REJECTED';
  readonly directCancellationAllowed: boolean;
  readonly approvalRequiredCancellationAllowed: boolean;
  readonly partialCancellationAllowed: boolean;
  readonly disputeOrReturnRequired: boolean;
  readonly confirmedPaidPaise: number;
  readonly refundableOnCancelPaise: number;
  readonly policyExplanation: string;
}

export interface AdminDisputeSlaSummaryDto {
  readonly totalDisputes: number;
  readonly openDisputes: number;
  readonly escalatedDisputes: number;
  readonly resolvedDisputes: number;
  readonly rejectedDisputes: number;
  readonly slaBreachedCount: number;
  readonly farmerResponseOverdueCount: number;
  readonly pendingReturnsCount: number;
  readonly byCategory: readonly { readonly category: string; readonly count: number }[];
  readonly bySeverity: readonly { readonly severity: string; readonly count: number }[];
  readonly sandboxModeEnforced: boolean;
}
