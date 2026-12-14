import type { SupportedFarmerLocale } from '../common/farmer-ux-feedback';
import type { AuthenticatedFarmerSessionResponseDto } from './core-domain.dto';
import type {
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
} from './marketplace.dto';

export type TransporterEntityType = 'INDIVIDUAL' | 'COMPANY';

export type TransporterVerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type TransporterVehicleType =
  | 'MINI_TRUCK'
  | 'PICKUP_VAN'
  | 'TEMPO'
  | 'TRACTOR_TROLLEY'
  | 'TRUCK_6_WHEELER'
  | 'TRUCK_10_WHEELER'
  | 'REFRIGERATED_VAN'
  | 'OTHER';

export type VehicleCapacityUnit = 'KG' | 'METRIC_TONNE';

export type LogisticsMode =
  | 'BUYER_PICKUP'
  | 'FARMER_ARRANGED'
  | 'BUYER_ARRANGED'
  | 'THIRD_PARTY_TRANSPORTER';

export type TransportPaymentResponsibility =
  | 'FARMER_PAID'
  | 'BUYER_PAID'
  | 'SHARED'
  | 'BUYER_PICKUP_NONE';

export type ShipmentStatus =
  | 'PLANNED'
  | 'TRANSPORTER_ASSIGNED'
  | 'PICKUP_SCHEDULED'
  | 'READY_FOR_PICKUP'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'ARRIVED_AT_DESTINATION'
  | 'DELIVERY_PENDING_CONFIRMATION'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'DELIVERY_FAILED'
  | 'RETURN_INITIATED'
  | 'RETURNED'
  | 'DISPUTED';

export type ShipmentAssignmentStatus =
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'REPLACED'
  | 'CANCELLED';

export type ProofMediaStage =
  | 'PICKUP_LOADING'
  | 'TRANSIT_CHECKPOINT'
  | 'DELIVERY_PROOF'
  | 'POD_DOCUMENT'
  | 'DAMAGE_EVIDENCE'
  | 'RETURN_PROOF';

export type QualityInspectionOutcome =
  | 'PENDING'
  | 'ACCEPTED_GOOD'
  | 'ACCEPTED_WITH_REMARKS'
  | 'PARTIALLY_REJECTED'
  | 'REJECTED';

export type OrderFulfilmentStatus =
  | 'UNPLANNED'
  | 'PLANNED'
  | 'IN_PROGRESS'
  | 'PARTIALLY_DELIVERED'
  | 'FULFILLED'
  | 'DISPUTED'
  | 'RETURNED';

export type DeliveryExceptionType =
  | 'BUYER_UNAVAILABLE'
  | 'PARTIAL_DELIVERY'
  | 'DAMAGED_PRODUCE'
  | 'QUANTITY_MISMATCH'
  | 'QUALITY_REJECTION'
  | 'TRANSPORTER_UNABLE_TO_DELIVER'
  | 'PICKUP_DISCREPANCY'
  | 'OTHER';

export type DeliveryExceptionStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'RESOLVED_BUYER_FAVOR'
  | 'RESOLVED_FARMER_FAVOR'
  | 'RESOLVED_PARTIAL_ADJUSTMENT'
  | 'RESOLVED_RETURN_INITIATED'
  | 'RESOLVED_REDELIVERY_SCHEDULED'
  | 'CLOSED';

export type TransportChargePayerRole = 'FARMER' | 'BUYER' | 'SHARED' | 'NONE';
export type TransportChargePayeeType =
  | 'TRANSPORTER'
  | 'FARMER'
  | 'BUYER_SELF'
  | 'NONE';
export type TransportChargeStatus =
  | 'QUOTED'
  | 'AGREED'
  | 'ADJUSTED'
  | 'PAYABLE_RECORDED'
  | 'CANCELLED';

// ============================================================================
// 1. TRANSPORTER REGISTRATION, PROFILE & VEHICLES
// ============================================================================
export interface RequestTransporterOtpDto {
  readonly phoneE164: string;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly clientDeviceFingerprint?: string;
}

export interface RequestTransporterOtpResponseDto {
  readonly challengeId: string;
  readonly maskedPhone: string;
  readonly expiresAtIso: string;
  readonly deliveryMode: 'MOCK' | 'SMS';
  readonly demoOtpCode?: string;
  readonly devNotice?: string;
}

export interface RegisterTransporterWithOtpDto {
  readonly phoneE164: string;
  readonly challengeId: string;
  readonly otpCode: string;
  readonly transporterName: string;
  readonly entityType?: TransporterEntityType;
  readonly email?: string | null;
  readonly operatingRegions?: readonly string[];
  readonly vehicleCategories?: readonly TransporterVehicleType[];
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly clientDeviceFingerprint?: string;
}

export interface TransporterVehicleDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly transporterProfileId: string;
  readonly vehicleType: TransporterVehicleType;
  readonly registrationNumber: string;
  readonly capacityValue: number;
  readonly capacityUnit: VehicleCapacityUnit;
  readonly capacityKg: number;
  readonly driverName: string;
  readonly driverMobileMasked: string;
  /** Visible ONLY to the owning transporter or active shipment participants/admin. */
  readonly driverMobileE164?: string | null;
  readonly isAvailable: boolean;
  readonly isArchived: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TransporterProfileDto {
  readonly id: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly transporterName: string;
  readonly entityType: TransporterEntityType;
  readonly mobileMasked: string;
  readonly email: string | null;
  readonly operatingRegions: readonly string[];
  readonly vehicleCategories: readonly TransporterVehicleType[];
  readonly serviceAvailable: boolean;
  readonly verificationStatus: TransporterVerificationStatus;
  readonly verificationNotes: string | null;
  readonly verifiedAt: string | null;
  readonly preferredLocale: SupportedFarmerLocale;
  readonly vehicles: readonly TransporterVehicleDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TransporterRegistrationSessionResponseDto {
  readonly session: AuthenticatedFarmerSessionResponseDto;
  readonly transporterProfile: TransporterProfileDto;
  readonly isNewTransporter: boolean;
}

export interface UpdateTransporterProfileDto {
  readonly transporterName?: string;
  readonly entityType?: TransporterEntityType;
  readonly email?: string | null;
  readonly operatingRegions?: readonly string[];
  readonly vehicleCategories?: readonly TransporterVehicleType[];
  readonly serviceAvailable?: boolean;
  readonly preferredLocale?: SupportedFarmerLocale;
}

export interface UpsertTransporterVehicleDto {
  readonly vehicleType: TransporterVehicleType;
  readonly registrationNumber: string;
  readonly capacityValue: number;
  readonly capacityUnit: VehicleCapacityUnit;
  readonly driverName: string;
  readonly driverMobileE164: string;
  readonly isAvailable?: boolean;
}

export interface VerifyTransporterDto {
  readonly decision: 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
  readonly notes?: string | null;
}

export interface VerifiedTransporterDirectoryItemDto {
  readonly id: string;
  readonly tenantId: string;
  readonly publicDisplayId: string;
  readonly transporterName: string;
  readonly entityType: TransporterEntityType;
  readonly maskedMobile: string;
  readonly operatingRegions: readonly string[];
  readonly vehicleCategories: readonly TransporterVehicleType[];
  readonly serviceAvailable: boolean;
  readonly verificationStatus: TransporterVerificationStatus;
  readonly preferredLocale: SupportedFarmerLocale;
  readonly availableVehicles: readonly {
    readonly id: string;
    readonly publicDisplayId: string;
    readonly vehicleType: TransporterVehicleType;
    readonly registrationNumber: string;
    readonly capacityValue: number;
    readonly capacityUnit: VehicleCapacityUnit;
    readonly capacityKg: number;
    readonly driverName: string;
    readonly maskedDriverMobile: string;
    readonly isAvailable: boolean;
  }[];
}

// ============================================================================
// 2. SHIPMENTS, ASSIGNMENTS, PICKUP, TRACKING, DELIVERY & POD
// ============================================================================
export interface CreateShipmentRequestDto {
  readonly orderId: string;
  readonly clientShipmentId?: string;
  readonly logisticsMode: LogisticsMode;
  readonly plannedQuantity?: number;
  readonly pickupLocationLabel?: string;
  readonly deliveryLocationLabel?: string;
  readonly transporterProfileId?: string | null;
  readonly vehicleId?: string | null;
  readonly scheduledPickupAtIso?: string | null;
  readonly expectedDeliveryAtIso?: string | null;
  readonly quotedTransportChargesPaise?: number;
  readonly agreedTransportChargesPaise?: number;
  readonly transportPaymentResponsibility?: TransportPaymentResponsibility;
  readonly specialHandlingInstructions?: string | null;
}

export interface AssignTransporterRequestDto {
  readonly transporterProfileId: string;
  readonly vehicleId?: string | null;
  readonly reason?: string | null;
}

export interface CancelOrReplaceAssignmentRequestDto {
  readonly reason: string;
  readonly replacementTransporterProfileId?: string | null;
  readonly replacementVehicleId?: string | null;
}

export interface SchedulePickupRequestDto {
  readonly scheduledPickupAtIso: string;
  readonly expectedDeliveryAtIso?: string | null;
  readonly remarks?: string | null;
}

export interface MarkReadyForPickupRequestDto {
  readonly remarks?: string | null;
  readonly generatePickupOtp?: boolean;
}

export interface TransporterAcceptPickupRequestDto {
  readonly vehicleId?: string | null;
  readonly driverAcknowledgementName?: string | null;
  readonly remarks?: string | null;
}

export interface ConfirmPickupHandoverRequestDto {
  readonly confirmedPickupQuantity?: number;
  readonly pickupOtpCode?: string | null;
  readonly driverAcknowledgementName?: string | null;
  readonly actualPickupAtIso?: string | null;
  readonly discrepancyNotes?: string | null;
  readonly remarks?: string | null;
  readonly idempotencyKey?: string;
}

export interface UpdateShipmentTransitStatusRequestDto {
  readonly targetStatus:
    | 'IN_TRANSIT'
    | 'ARRIVED_AT_DESTINATION'
    | 'DELIVERY_FAILED'
    | 'RETURN_INITIATED'
    | 'RETURNED';
  readonly remarks?: string | null;
  readonly reason?: string | null;
  readonly estimatedArrivalAtIso?: string | null;
  readonly isDelayed?: boolean;
  readonly locationLabel?: string | null;
  readonly locationLat?: number | null;
  readonly locationLng?: number | null;
  readonly locationConsentGranted?: boolean;
  readonly offlineCapturedAtIso?: string | null;
  readonly idempotencyKey?: string;
}

export interface OfflineStatusSyncBatchRequestDto {
  readonly events: readonly UpdateShipmentTransitStatusRequestDto[];
}

export interface SubmitDeliveryProofRequestDto {
  readonly deliveredQuantity: number;
  readonly actualDeliveryAtIso?: string | null;
  readonly recipientName?: string | null;
  readonly remarks?: string | null;
  readonly generateDeliveryOtp?: boolean;
  readonly idempotencyKey?: string;
}

export interface ConfirmBuyerDeliveryRequestDto {
  readonly acceptedQuantity: number;
  readonly rejectedQuantity?: number;
  readonly qualityInspectionOutcome: Exclude<QualityInspectionOutcome, 'PENDING'>;
  readonly recipientName?: string | null;
  readonly deliveryOtpCode?: string | null;
  readonly damageOrRejectionReason?: string | null;
  readonly buyerRemarks?: string | null;
  readonly deliveryIdempotencyKey?: string;
}

export interface UploadShipmentProofMediaRequestDto {
  readonly proofStage: ProofMediaStage;
  readonly fileName: string;
  readonly mimeType: string;
  readonly contentBase64: string;
  readonly caption?: string | null;
}

export interface CreateDeliveryExceptionRequestDto {
  readonly exceptionType: DeliveryExceptionType;
  readonly affectedQuantity?: number | null;
  readonly description: string;
}

export interface ResolveDeliveryExceptionRequestDto {
  readonly resolutionStatus: Exclude<DeliveryExceptionStatus, 'OPEN' | 'UNDER_REVIEW'>;
  readonly resolutionNotes: string;
  readonly acceptedQuantityOverride?: number | null;
  readonly rejectedQuantityOverride?: number | null;
  readonly returnedQuantityOverride?: number | null;
  readonly rescheduleDeliveryAtIso?: string | null;
}

export interface UpdateTransportChargeRequestDto {
  readonly quotedAmountPaise?: number;
  readonly agreedAmountPaise?: number;
  readonly adjustmentAmountPaise?: number;
  readonly payerRole?: TransportChargePayerRole;
  readonly payeeType?: TransportChargePayeeType;
  readonly chargeStatus?: TransportChargeStatus;
  readonly adjustmentReason?: string | null;
  readonly notes?: string | null;
}

export interface CancelShipmentRequestDto {
  readonly reason: string;
}

// ============================================================================
// 3. RESPONSE DTOs
// ============================================================================
export interface ShipmentStatusHistoryDto {
  readonly id: string;
  readonly fromStatus: ShipmentStatus | null;
  readonly toStatus: ShipmentStatus;
  readonly eventType: string;
  readonly idempotencyKey: string | null;
  readonly actorRole: 'FARMER' | 'BUYER' | 'TRANSPORTER' | 'ADMIN' | 'SYSTEM';
  readonly actorDisplayName: string;
  readonly reasonText: string | null;
  readonly remarks: string | null;
  readonly locationLabel: string | null;
  readonly locationLat: number | null;
  readonly locationLng: number | null;
  readonly locationConsentGranted: boolean;
  readonly offlineCapturedAt: string | null;
  readonly createdAt: string;
}

export interface ShipmentProofMediaDto {
  readonly id: string;
  readonly shipmentId: string;
  readonly proofStage: ProofMediaStage;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
  readonly caption: string | null;
  readonly uploadedByRole: 'FARMER' | 'BUYER' | 'TRANSPORTER' | 'ADMIN';
  readonly uploadedByDisplayName: string;
  readonly downloadPath: string;
  readonly createdAt: string;
}

export interface PickupConfirmationDto {
  readonly id: string;
  readonly farmerReadyAt: string | null;
  readonly transporterAcceptedAt: string | null;
  readonly driverAcknowledgedAt: string | null;
  readonly driverAcknowledgementName: string | null;
  readonly farmerHandoverConfirmedAt: string | null;
  readonly pickupOtpVerified: boolean;
  readonly actualPickupAt: string | null;
  readonly confirmedPickupQuantity: number | null;
  readonly discrepancyRecorded: boolean;
  readonly discrepancyNotes: string | null;
  readonly pickupRemarks: string | null;
}

export interface DeliveryConfirmationDto {
  readonly id: string;
  readonly deliverySubmittedAt: string | null;
  readonly deliverySubmittedByRole: string | null;
  readonly buyerConfirmedAt: string | null;
  readonly recipientName: string | null;
  readonly deliveryOtpVerified: boolean;
  readonly actualDeliveryAt: string | null;
  readonly deliveredQuantity: number;
  readonly acceptedQuantity: number;
  readonly rejectedQuantity: number;
  readonly qualityInspectionOutcome: QualityInspectionOutcome;
  readonly quantityDiscrepancyRecorded: boolean;
  readonly damageOrRejectionReason: string | null;
  readonly buyerRemarks: string | null;
}

export interface DeliveryExceptionDto {
  readonly id: string;
  readonly exceptionReference: string;
  readonly publicDisplayId: string;
  readonly shipmentId: string;
  readonly orderId: string;
  readonly exceptionType: DeliveryExceptionType;
  readonly exceptionStatus: DeliveryExceptionStatus;
  readonly affectedQuantity: number | null;
  readonly raisedByRole: string;
  readonly raisedByDisplayName: string;
  readonly description: string;
  readonly resolutionNotes: string | null;
  readonly resolvedByDisplayName: string | null;
  readonly resolvedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TransportChargeDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly shipmentId: string;
  readonly orderId: string;
  readonly quotedAmountPaise: number;
  readonly agreedAmountPaise: number;
  readonly adjustmentAmountPaise: number;
  readonly finalAmountPaise: number;
  readonly currencyCode: 'INR';
  readonly payerRole: TransportChargePayerRole;
  readonly payeeType: TransportChargePayeeType;
  readonly chargeStatus: TransportChargeStatus;
  readonly adjustmentReason: string | null;
  readonly notes: string | null;
  readonly updatedAt: string;
}

export interface OrderQuantityReconciliationDto {
  readonly orderId: string;
  readonly orderReference: string;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly originalConfirmedQuantity: number;
  readonly originalConfirmedBaseMilli: number;
  readonly reservedQuantity: number;
  readonly plannedShipmentQuantity: number;
  readonly dispatchedQuantity: number;
  readonly deliveredQuantity: number;
  readonly acceptedQuantity: number;
  readonly rejectedQuantity: number;
  readonly returnedQuantity: number;
  readonly outstandingQuantity: number;
  readonly fulfilmentStatus: OrderFulfilmentStatus;
  readonly updatedAt: string;
}

export interface ShipmentSummaryDto {
  readonly id: string;
  readonly shipmentReference: string;
  readonly publicDisplayId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly farmerTenantId: string;
  readonly farmerDisplayName: string;
  readonly buyerTenantId: string;
  readonly buyerDisplayName: string;
  readonly transporterTenantId: string | null;
  readonly transporterProfileId: string | null;
  readonly transporterName: string | null;
  readonly vehicleId: string | null;
  readonly vehicleRegistrationNumber: string | null;
  readonly vehicleType: TransporterVehicleType | null;
  readonly driverName: string | null;
  readonly driverMobileMasked: string | null;
  readonly driverMobileForParticipant: string | null;
  readonly logisticsMode: LogisticsMode;
  readonly pickupLocationLabel: string;
  readonly deliveryLocationLabel: string;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly plannedQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly dispatchedQuantity: number;
  readonly deliveredQuantity: number;
  readonly acceptedQuantity: number;
  readonly rejectedQuantity: number;
  readonly returnedQuantity: number;
  readonly scheduledPickupAt: string | null;
  readonly actualPickupAt: string | null;
  readonly expectedDeliveryAt: string | null;
  readonly actualDeliveryAt: string | null;
  readonly estimatedArrivalAt: string | null;
  readonly agreedTransportChargesPaise: number;
  readonly transportPaymentResponsibility: TransportPaymentResponsibility;
  readonly specialHandlingInstructions: string | null;
  readonly shipmentStatus: ShipmentStatus;
  readonly lastStatusRemarks: string | null;
  readonly lastLocationLabel: string | null;
  readonly lastLocationLat: number | null;
  readonly lastLocationLng: number | null;
  readonly locationConsentGranted: boolean;
  readonly archivedByCurrentRole: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface ShipmentDetailDto extends ShipmentSummaryDto {
  readonly pickupConfirmation: PickupConfirmationDto | null;
  readonly deliveryConfirmation: DeliveryConfirmationDto | null;
  readonly transportCharge: TransportChargeDto | null;
  readonly orderReconciliation: OrderQuantityReconciliationDto | null;
  readonly proofMedia: readonly ShipmentProofMediaDto[];
  readonly exceptions: readonly DeliveryExceptionDto[];
  readonly statusHistory: readonly ShipmentStatusHistoryDto[];
  /** Returned ONLY once at OTP generation time in dev/mock or to the OTP generator (farmer for pickup, buyer/transporter flow). */
  readonly generatedOtpCode?: string | null;
}

export interface ShipmentListResponseDto {
  readonly items: readonly ShipmentSummaryDto[];
  readonly total: number;
}

export interface FarmerLogisticsDashboardDto {
  readonly ordersAwaitingPlanningCount: number;
  readonly readyForPickupCount: number;
  readonly shipmentsInProgressCount: number;
  readonly deliveriesPendingConfirmationCount: number;
  readonly completedDeliveriesCount: number;
  readonly disputesAndExceptionsCount: number;
  readonly recentShipments: readonly ShipmentSummaryDto[];
  readonly ordersAwaitingPlanning: readonly {
    readonly orderId: string;
    readonly orderReference: string;
    readonly cropName: string;
    readonly buyerDisplayName: string;
    readonly confirmedQuantity: number;
    readonly outstandingQuantity: number;
    readonly unit: MarketplaceQuantityUnit;
    readonly deliveryTerms: string;
    readonly pickupLocationLabel: string;
    readonly deliveryLocationLabel: string | null;
  }[];
}

export interface BuyerLogisticsDashboardDto {
  readonly expectedDeliveriesCount: number;
  readonly upcomingShipmentsCount: number;
  readonly inTransitShipmentsCount: number;
  readonly awaitingConfirmationCount: number;
  readonly partialDeliveriesCount: number;
  readonly completedOrdersCount: number;
  readonly deliveryDisputesCount: number;
  readonly recentShipments: readonly ShipmentSummaryDto[];
}

export interface TransporterLogisticsDashboardDto {
  readonly profile: TransporterProfileDto;
  readonly assignedShipmentsCount: number;
  readonly upcomingPickupsCount: number;
  readonly activeTripsCount: number;
  readonly deliveryPendingCount: number;
  readonly completedShipmentsCount: number;
  readonly failedDeliveriesCount: number;
  readonly recentShipments: readonly ShipmentSummaryDto[];
}

export interface AdminLogisticsDashboardDto {
  readonly activeShipmentsCount: number;
  readonly unassignedShipmentsCount: number;
  readonly delayedShipmentsCount: number;
  readonly failedDeliveriesCount: number;
  readonly disputedShipmentsCount: number;
  readonly completedShipmentsCount: number;
  readonly pendingTransporterVerificationsCount: number;
  readonly verifiedTransportersCount: number;
  readonly openExceptionsCount: number;
  readonly totalAgreedTransportChargesPaise: number;
  readonly pendingTransporters: readonly TransporterProfileDto[];
  readonly recentShipments: readonly ShipmentSummaryDto[];
  readonly openExceptions: readonly DeliveryExceptionDto[];
}
