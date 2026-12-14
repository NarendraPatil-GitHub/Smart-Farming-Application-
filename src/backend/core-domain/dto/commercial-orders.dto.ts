import type { FarmerFriendlyFeedback } from '../common/farmer-ux-feedback';
import type { ProduceQualityGrade } from './harvest-produce.dto';
import type {
  MarketplaceDeliveryOption,
  MarketplacePriceUnit,
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
} from './marketplace.dto';

// ============================================================================
// GC-09: RFQ, QUOTATIONS, NEGOTIATION & ORDER MANAGEMENT DTOs
// ============================================================================

export type RfqStatus =
  | 'DRAFT'
  | 'OPEN'
  | 'QUOTED'
  | 'NEGOTIATING'
  | 'ACCEPTED'
  | 'CLOSED'
  | 'CANCELLED'
  | 'EXPIRED';

export type QuotationStatus =
  | 'DRAFT'
  | 'SENT'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'COUNTERED'
  | 'EXPIRED'
  | 'WITHDRAWN';

export type QuotationVersionStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'SUPERSEDED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'EXPIRED';

export type NegotiationEventType =
  | 'RFQ_CREATED'
  | 'RFQ_CANCELLED'
  | 'QUOTATION_DRAFTED'
  | 'QUOTATION_SENT'
  | 'QUOTATION_REVISED'
  | 'BUYER_COUNTEROFFER'
  | 'FARMER_COUNTEROFFER'
  | 'QUOTATION_ACCEPTED'
  | 'QUOTATION_REJECTED'
  | 'QUOTATION_WITHDRAWN'
  | 'QUOTATION_EXPIRED';

export type MarketplaceOrderStatus =
  | 'DRAFT'
  | 'PENDING_FARMER_CONFIRMATION'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'READY_FOR_PICKUP'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'DISPUTED';

export type InventoryReservationStatus =
  | 'RESERVED'
  | 'CONFIRMED'
  | 'FULFILLED'
  | 'RELEASED';

export type CancellationRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'ESCALATED_DISPUTE';

export type CommercialNotificationType =
  | 'RFQ_CREATED'
  | 'RFQ_CANCELLED'
  | 'QUOTATION_RECEIVED'
  | 'QUOTATION_REVISED'
  | 'QUOTATION_COUNTEROFFER_RECEIVED'
  | 'QUOTATION_ACCEPTED'
  | 'QUOTATION_REJECTED'
  | 'QUOTATION_EXPIRED'
  | 'QUOTATION_WITHDRAWN'
  | 'ORDER_AWAITING_CONFIRMATION'
  | 'ORDER_CONFIRMED'
  | 'ORDER_REJECTED'
  | 'ORDER_STATUS_CHANGED'
  | 'ORDER_CANCELLATION_REQUESTED'
  | 'ORDER_CANCELLATION_DECIDED'
  | 'ORDER_DISPUTE_UPDATED';

// ============================================================================
// 1. RFQ DTOs
// ============================================================================
export interface CreateRfqRequestDto {
  readonly listingId: string;
  readonly buyerProfileId?: string;
  readonly sourceEnquiryId?: string | null;
  readonly clientRfqId?: string;
  readonly requiredQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly targetPriceInr?: number | null;
  readonly targetPriceUnit?: MarketplacePriceUnit | null;
  readonly preferredFulfilmentDate?: string | null;
  readonly deliveryPreference?: MarketplaceDeliveryOption;
  readonly deliveryLocationLabel?: string | null;
  readonly qualityRequirements?: string | null;
  readonly additionalSpecifications?: string | null;
  readonly buyerMessage: string;
  readonly validUntilIso?: string | null;
  readonly saveAsDraft?: boolean;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByActor?: boolean;
}

export interface CancelRfqRequestDto {
  readonly reason: string;
}

export interface MarketplaceRfqDetailDto {
  readonly id: string;
  readonly rfqCode: string;
  readonly publicDisplayId: string;
  readonly clientRfqId: string;
  readonly listingId: string;
  readonly listingPublicDisplayId: string;
  readonly enquiryId: string | null;
  readonly produceLotId: string;
  readonly farmId: string;
  readonly buyerProfileId: string;
  readonly listingTitleSnapshot: string;
  readonly cropNameSnapshot: string;
  readonly varietySeedNameSnapshot: string | null;
  readonly requiredQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly targetPriceInr: number | null;
  readonly targetPriceUnit: MarketplacePriceUnit | null;
  readonly preferredFulfilmentDate: string | null;
  readonly deliveryPreference: MarketplaceDeliveryOption;
  readonly deliveryLocationLabel: string | null;
  readonly qualityRequirements: string | null;
  readonly additionalSpecifications: string | null;
  readonly buyerMessage: string;
  readonly validUntil: string;
  readonly voiceAssistedEntry: boolean;
  readonly voiceConfirmedByActor: boolean;
  readonly rfqStatus: RfqStatus;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly archivedByBuyer: boolean;
  readonly archivedByFarmer: boolean;
  readonly buyerDisplayName: string;
  readonly buyerBusinessName: string | null;
  readonly buyerPublicDisplayId: string;
  readonly farmerDisplayName: string;
  readonly farmDisplayAlias: string;
  readonly pickupLocationLabel: string;
  readonly quotationCount: number;
  readonly latestQuotationId: string | null;
  readonly latestQuotationStatus: QuotationStatus | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface RfqListResponseDto {
  readonly items: readonly MarketplaceRfqDetailDto[];
  readonly totalCount: number;
  readonly summary: {
    readonly total: number;
    readonly draftCount: number;
    readonly openCount: number;
    readonly quotedCount: number;
    readonly negotiatingCount: number;
    readonly acceptedCount: number;
    readonly cancelledCount: number;
    readonly expiredCount: number;
  };
}

// ============================================================================
// 2. QUOTATION & NEGOTIATION DTOs
// ============================================================================
export interface CreateQuotationRequestDto {
  readonly rfqId: string;
  readonly clientQuotationId?: string;
  readonly offeredQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitPriceInr: number;
  readonly priceBasis: MarketplacePriceUnit;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityNotes?: string | null;
  readonly deliveryTerms: MarketplaceDeliveryOption;
  readonly deliveryLocationLabel?: string | null;
  readonly deliveryChargesInr?: number;
  readonly taxOrOtherChargesInr?: number;
  readonly taxOrOtherChargesLabel?: string | null;
  readonly expectedFulfilmentDate?: string | null;
  readonly validUntilIso: string;
  readonly farmerRemarks?: string | null;
  readonly saveAsDraft?: boolean;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByActor?: boolean;
}

export interface ReviseOrCounterQuotationRequestDto {
  readonly offeredQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitPriceInr: number;
  readonly priceBasis: MarketplacePriceUnit;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityNotes?: string | null;
  readonly deliveryTerms: MarketplaceDeliveryOption;
  readonly deliveryLocationLabel?: string | null;
  readonly deliveryChargesInr?: number;
  readonly taxOrOtherChargesInr?: number;
  readonly taxOrOtherChargesLabel?: string | null;
  readonly expectedFulfilmentDate?: string | null;
  readonly validUntilIso?: string;
  readonly remarks: string;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByActor?: boolean;
}

export interface RejectOrWithdrawQuotationRequestDto {
  readonly reason: string;
}

export interface AcceptQuotationRequestDto {
  readonly clientAcceptanceId?: string;
  readonly buyerComment?: string | null;
}

export interface QuotationVersionDto {
  readonly id: string;
  readonly quotationId: string;
  readonly versionNumber: number;
  readonly proposedByRole: 'FARMER' | 'BUYER';
  readonly proposedByDisplayName: string;
  readonly offeredQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly unitPriceInr: number;
  readonly priceBasis: MarketplacePriceUnit;
  readonly subtotalInr: number;
  readonly deliveryChargesInr: number;
  readonly taxOrOtherChargesInr: number;
  readonly taxOrOtherChargesLabel: string | null;
  readonly totalValueInr: number;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityNotes: string | null;
  readonly deliveryTerms: MarketplaceDeliveryOption;
  readonly deliveryLocationLabel: string | null;
  readonly expectedFulfilmentDate: string | null;
  readonly validUntil: string;
  readonly remarks: string | null;
  readonly voiceAssistedEntry: boolean;
  readonly voiceConfirmedByActor: boolean;
  readonly previousTerms: Record<string, unknown> | null;
  readonly proposedTerms: Record<string, unknown>;
  readonly versionStatus: QuotationVersionStatus;
  readonly createdAt: string;
}

export interface NegotiationEventDto {
  readonly id: string;
  readonly rfqId: string;
  readonly quotationId: string | null;
  readonly quotationVersionId: string | null;
  readonly versionNumber: number | null;
  readonly actorRole: 'BUYER' | 'FARMER' | 'ADMIN' | 'SYSTEM';
  readonly actorDisplayName: string;
  readonly eventType: NegotiationEventType;
  readonly responseStatus: string;
  readonly previousTerms: Record<string, unknown> | null;
  readonly proposedTerms: Record<string, unknown> | null;
  readonly commentText: string | null;
  readonly voiceAssistedEntry: boolean;
  readonly createdAt: string;
}

export interface MarketplaceQuotationDetailDto {
  readonly id: string;
  readonly quotationCode: string;
  readonly publicDisplayId: string;
  readonly clientQuotationId: string;
  readonly rfqId: string;
  readonly rfqPublicDisplayId: string;
  readonly listingId: string;
  readonly listingPublicDisplayId: string;
  readonly listingTitle: string;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly produceLotId: string;
  readonly buyerProfileId: string;
  readonly buyerDisplayName: string;
  readonly buyerBusinessName: string | null;
  readonly farmerDisplayName: string;
  readonly farmDisplayAlias: string;
  readonly currentVersionNumber: number;
  readonly currentVersionId: string | null;
  readonly offeredQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly unitPriceInr: number;
  readonly priceBasis: MarketplacePriceUnit;
  readonly subtotalInr: number;
  readonly deliveryChargesInr: number;
  readonly taxOrOtherChargesInr: number;
  readonly taxOrOtherChargesLabel: string | null;
  readonly totalValueInr: number;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityNotes: string | null;
  readonly deliveryTerms: MarketplaceDeliveryOption;
  readonly deliveryLocationLabel: string | null;
  readonly expectedFulfilmentDate: string | null;
  readonly validUntil: string;
  readonly isExpired: boolean;
  readonly farmerRemarks: string | null;
  readonly quotationStatus: QuotationStatus;
  readonly lastProposedByRole: 'FARMER' | 'BUYER';
  readonly sentAt: string | null;
  readonly acceptedAt: string | null;
  readonly rejectedAt: string | null;
  readonly withdrawnAt: string | null;
  readonly expiredAt: string | null;
  readonly statusReason: string | null;
  readonly linkedOrderId: string | null;
  readonly linkedOrderReference: string | null;
  readonly versions: readonly QuotationVersionDto[];
  readonly negotiationEvents: readonly NegotiationEventDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface QuotationListResponseDto {
  readonly items: readonly MarketplaceQuotationDetailDto[];
  readonly totalCount: number;
  readonly summary: {
    readonly total: number;
    readonly draftCount: number;
    readonly sentCount: number;
    readonly counteredCount: number;
    readonly acceptedCount: number;
    readonly rejectedCount: number;
    readonly withdrawnCount: number;
    readonly expiredCount: number;
  };
}

// ============================================================================
// 3. ORDER & INVENTORY RESERVATION DTOs
// ============================================================================
export interface ConfirmOrderRequestDto {
  readonly notes?: string | null;
}

export interface RejectOrderRequestDto {
  readonly reason: string;
}

export interface AdvanceOrderStatusRequestDto {
  readonly targetStatus:
    | 'PROCESSING'
    | 'READY_FOR_PICKUP'
    | 'DISPATCHED'
    | 'DELIVERED'
    | 'COMPLETED';
  readonly notes?: string | null;
}

export interface RequestOrderCancellationRequestDto {
  readonly reason: string;
}

export interface DecideOrderCancellationRequestDto {
  readonly decision: 'APPROVE' | 'REJECT';
  readonly decisionNotes: string;
}

export interface RaiseOrResolveOrderDisputeRequestDto {
  readonly reason: string;
  readonly resolutionAction?: 'MARK_DISPUTED' | 'ADMIN_CANCEL_RELEASE' | 'ADMIN_KEEP_ACTIVE';
}

export interface OrderLineItemDto {
  readonly id: string;
  readonly lineNumber: number;
  readonly listingId: string;
  readonly produceLotId: string;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly qualityGrade: ProduceQualityGrade;
  readonly quantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly unitPriceInr: number;
  readonly priceBasis: MarketplacePriceUnit;
  readonly lineSubtotalInr: number;
}

export interface InventoryReservationDto {
  readonly id: string;
  readonly orderId: string;
  readonly quotationId: string;
  readonly listingId: string;
  readonly produceLotId: string;
  readonly reservedQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly reservedBaseMilli: number;
  readonly confirmedBaseMilli: number;
  readonly fulfilledBaseMilli: number;
  readonly releasedBaseMilli: number;
  readonly reservationStatus: InventoryReservationStatus;
  readonly reservedAt: string;
  readonly confirmedAt: string | null;
  readonly fulfilledAt: string | null;
  readonly releasedAt: string | null;
  readonly releaseReason: string | null;
}

export interface OrderCancellationRequestDto {
  readonly id: string;
  readonly orderId: string;
  readonly requestedByRole: 'BUYER' | 'FARMER' | 'ADMIN';
  readonly requestedByDisplayName: string;
  readonly requestReason: string;
  readonly requestStatus: CancellationRequestStatus;
  readonly decidedByRole: 'BUYER' | 'FARMER' | 'ADMIN' | null;
  readonly decisionNotes: string | null;
  readonly decidedAt: string | null;
  readonly createdAt: string;
}

export interface OrderHistoryEventDto {
  readonly id: string;
  readonly orderId: string;
  readonly fromStatus: string | null;
  readonly toStatus: string;
  readonly eventType: string;
  readonly actorRole: 'BUYER' | 'FARMER' | 'ADMIN' | 'SYSTEM';
  readonly actorDisplayName: string;
  readonly reasonText: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
}

export interface ProduceLotInventorySummaryDto {
  readonly produceLotId: string;
  readonly listingId: string;
  readonly physicalHarvestedLotBaseMilli: number;
  readonly listingCapacityBaseMilli: number;
  readonly reservedBaseMilli: number;
  readonly confirmedBaseMilli: number;
  readonly fulfilledBaseMilli: number;
  readonly availableUnreservedBaseMilli: number;
  readonly unit: MarketplaceQuantityUnit;
}

export interface MarketplaceOrderDetailDto {
  readonly id: string;
  readonly orderReference: string;
  readonly publicDisplayId: string;
  readonly clientAcceptanceId: string;
  readonly quotationId: string;
  readonly quotationVersionId: string;
  readonly rfqId: string;
  readonly enquiryId: string | null;
  readonly traceability: {
    readonly farmId: string;
    readonly farmPublicDisplayId: string;
    readonly landParcelId: string;
    readonly plotId: string;
    readonly plotPublicDisplayId: string;
    readonly cropCycleId: string;
    readonly harvestId: string;
    readonly harvestPublicDisplayId: string;
    readonly produceLotId: string;
    readonly produceLotPublicDisplayId: string;
    readonly listingId: string;
    readonly listingPublicDisplayId: string;
  };
  readonly farmerDisplayName: string;
  readonly farmDisplayAlias: string;
  readonly buyerProfileId: string;
  readonly buyerPublicDisplayId: string;
  readonly buyerDisplayName: string;
  readonly buyerBusinessName: string | null;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityNotes: string | null;
  readonly quantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly agreedUnitPriceInr: number;
  readonly priceBasis: MarketplacePriceUnit;
  readonly currencyCode: 'INR';
  readonly subtotalInr: number;
  readonly deliveryChargesInr: number;
  readonly taxOrOtherChargesInr: number;
  readonly taxOrOtherChargesLabel: string | null;
  readonly totalOrderValueInr: number;
  readonly deliveryTerms: MarketplaceDeliveryOption;
  readonly pickupLocationLabel: string;
  readonly deliveryLocationLabel: string | null;
  readonly expectedFulfilmentDate: string | null;
  readonly commercialRemarks: string | null;
  readonly orderStatus: MarketplaceOrderStatus;
  readonly buyerAcceptedAt: string;
  readonly farmerConfirmedAt: string | null;
  readonly processingStartedAt: string | null;
  readonly readyForPickupAt: string | null;
  readonly dispatchedAt: string | null;
  readonly deliveredAt: string | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly rejectedAt: string | null;
  readonly expiredAt: string | null;
  readonly disputedAt: string | null;
  readonly statusReason: string | null;
  readonly archivedByBuyer: boolean;
  readonly archivedByFarmer: boolean;
  readonly lineItems: readonly OrderLineItemDto[];
  readonly reservation: InventoryReservationDto | null;
  readonly cancellationRequests: readonly OrderCancellationRequestDto[];
  readonly history: readonly OrderHistoryEventDto[];
  readonly inventorySummary?: ProduceLotInventorySummaryDto;
  readonly idempotentReplay?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface OrderListResponseDto {
  readonly items: readonly MarketplaceOrderDetailDto[];
  readonly totalCount: number;
  readonly summary: {
    readonly total: number;
    readonly pendingConfirmationCount: number;
    readonly confirmedCount: number;
    readonly processingCount: number;
    readonly readyForPickupCount: number;
    readonly dispatchedCount: number;
    readonly deliveredCount: number;
    readonly completedCount: number;
    readonly cancelledCount: number;
    readonly rejectedCount: number;
    readonly disputedCount: number;
    readonly activeCount: number;
  };
}

export interface CommerceDashboardSummaryDto {
  readonly role: 'BUYER' | 'FARMER';
  readonly rfqSummary: RfqListResponseDto['summary'];
  readonly quotationSummary: QuotationListResponseDto['summary'];
  readonly orderSummary: OrderListResponseDto['summary'];
}
