import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type {
  AddSellerLicenceRequestDto,
  AdminGovernanceOverviewDto,
  AdminReviewLicenceRequestDto,
  AdminReviewOrganicEligibilityRequestDto,
  AdminReviewProductRequestDto,
  AdminReviewSellerRequestDto,
  AgriInputBulkQuotationDto,
  AgriInputBulkRfqDto,
  AgriInputCartSummaryDto,
  AgriInputCategoryDto,
  AgriInputComplaintDto,
  AgriInputComplaintStatus,
  AgriInputComplianceRuleDto,
  AgriInputDocumentDto,
  AgriInputOrderSummaryDto,
  AgriInputProductDto,
  AgriInputSellerLicenceDto,
  AgriInputSellerProfileDto,
  CheckoutInputOrderRequestDto,
  CounterBulkQuotationRequestDto,
  CreateBulkRfqRequestDto,
  CreateProductComplaintRequestDto,
  RecordOrganicApplicationFromOrderRequestDto,
  SubmitBulkQuotationRequestDto,
  UpdateProductLifecycleRequestDto,
  UploadAgriInputDocumentRequestDto,
  UpsertAgriInputCategoryRequestDto,
  UpsertAgriInputProductRequestDto,
  UpsertComplianceRuleRequestDto,
  UpsertSellerProfileRequestDto,
} from '../../backend/core-domain/dto/agri-inputs.dto';
import type {
  AdminApproveTrialExceptionRequestDto,
  AdminComplimentarySubscriptionRequestDto,
  AdminCreateOrUpdatePlanRequestDto,
  AdminCreatePromotionRequestDto,
  AdminPublishPlanRequestDto,
  AdminReactivateSubscriptionRequestDto,
  AdminSubscriptionReportDto,
  AdminSuspendSubscriptionRequestDto,
  CancelSubscriptionRequestDto,
  ChangeBillingFrequencyRequestDto,
  ChangeSubscriptionPlanRequestDto,
  ConfirmSandboxSubscriptionPaymentRequestDto,
  EntitlementEvaluationResultDto,
  StartTrialRequestDto,
  SubscriptionCheckoutRequestDto,
  SubscriptionEventDto,
  SubscriptionInvoiceDto,
  SubscriptionPaymentDto,
  SubscriptionPlanDto,
  SubscriptionPlanStatus,
  SubscriptionPromotionDto,
  TenantSubscriptionDto,
  TenantSubscriptionUsageResponseDto,
} from '../../backend/core-domain/dto/subscription.dto';
import type {
  BroadcastFpoAnnouncementRequestDto,
  BroadcastFpoAnnouncementResponseDto,
  CompleteReminderRequestDto,
  CreateReminderScheduleRequestDto,
  DeviceSubscriptionDto,
  EnhancedNotificationsListResponseDto,
  ListNotificationsQueryDto,
  NotificationCategory,
  OfflineSyncRequestDto,
  OfflineSyncResponseDto,
  RegisterDeviceSubscriptionRequestDto,
  ReminderMutationResponseDto,
  ReminderScheduleDto,
  RemindersListResponseDto,
  SnoozeReminderRequestDto,
  UpdateNotificationPreferencesRequestDto,
  UpdateReminderScheduleRequestDto,
  UserNotificationPreferencesDto,
} from '../../backend/core-domain/dto/notifications-reminders.dto';
import type {
  GetWeatherQueryDto,
  HistoricalWeatherComparisonDto,
  ResolvedFarmWeatherLocationDto,
  UpdateWeatherPreferencesRequestDto,
  WeatherDashboardResponseDto,
  WeatherEntitlementSummaryDto,
  WeatherLocationPreferenceDto,
  WeatherProviderInfoDto,
} from '../../backend/core-domain/dto/weather-climate.dto';
import type { InAppNotificationDto } from '../../backend/core-domain/dto/buyer-marketplace.dto';
import type {
  AdminReviewFpoRegistrationRequestDto,
  CreateCollectionCentreRequestDto,
  CreateCollectionScheduleRequestDto,
  CreateCollectiveProduceListingRequestDto,
  CreateMemberAssetAssociationRequestDto,
  CreateMemberFinancialAllocationRequestDto,
  CreateOrUpdateFpoOrganisationRequestDto,
  DecideGovernanceApprovalRequestDto,
  FpoCertificationCoordinationDto,
  FpoCollectionCentreDto,
  FpoCollectionScheduleDto,
  FpoCollectiveListingSummaryDto,
  FpoDashboardFilterQuery,
  FpoDocumentDto,
  FpoGovernanceApprovalDto,
  FpoInputProcurementDistributionDto,
  FpoMemberAssetAssociationDto,
  FpoMemberFinancialAllocationDto,
  FpoMemberPersonalSummaryDto,
  FpoMemberRecordDto,
  FpoMembershipHistoryEventDto,
  FpoOperationsDashboardDto,
  FpoOrganisationProfileDto,
  FpoProduceAggregationDto,
  FpoReportExportDto,
  InviteFpoMemberRequestDto,
  JoinFpoRequestDto,
  ManageFpoMemberRequestDto,
  RecordInputProcurementDistributionRequestDto,
  RecordProduceAggregationRequestDto,
  RequestInventoryMovementOrAdjustmentRequestDto,
  UpdateAssetAssociationStatusRequestDto,
  UploadFpoDocumentRequestDto,
} from '../../backend/core-domain/dto/fpo-management.dto';
import {
  AddFarmStaffMemberRequestDto,
  AuthenticatedFarmerSessionResponseDto,
  AuthorizedFarmSummaryDto,
  AuthorizedWorkspaceSummaryDto,
  BootstrapFarmerWorkspaceRequestDto,
  CreateAdditionalWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  DomainRole,
  FarmerWorkspaceBootstrapResponseDto,
  FarmResponseDto,
  FarmStaffMemberResponseDto,
  LandParcelResponseDto,
  PaginatedListResponse,
  PlotResponseDto,
  RequestLoginOtpDto,
  RequestLoginOtpResponseDto,
  UpdateFarmRequestDto,
  UpdateFarmStaffAssignmentRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
  VerifyLoginOtpDto,
  VoiceTranscribeRequestDto,
  VoiceTranscribeResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import {
  ActivityMediaPlaybackTokenResponseDto,
  ActivityMediaUploadPolicyResponseDto,
  ActivityPhotoAttachmentInputDto,
  ActivityPhotoResponseDto,
  ArchiveFarmActivityResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCycleLifecycleStatus,
  CropCycleResponseDto,
  DeleteActivityMediaResponseDto,
  FarmActivityFilterQueryDto,
  FarmActivityResponseDto,
  UpdateCropCycleRequestDto,
  UpdateFarmActivityRequestDto,
} from '../../backend/core-domain/dto/crop-activity.dto';
import { resolveActivityMediaMimeType } from '../../shared/validation/activity-media-validation';
export type {
  ActivityMediaPlaybackTokenResponseDto,
  ActivityMediaUploadPolicyResponseDto,
  ActivityPhotoResponseDto,
};
import {
  CreateHarvestRequestDto,
  CreateProduceLotRequestDto,
  HarvestFilterQueryDto,
  HarvestRecordResponseDto,
  ProduceInventoryOverviewDto,
  ProduceLotFilterQueryDto,
  ProduceLotResponseDto,
  UpdateHarvestRequestDto,
  UpdateProduceLotRequestDto,
  UpdateProduceLotStorageRequestDto,
} from '../../backend/core-domain/dto/harvest-produce.dto';
import {
  CreateMarketplaceListingRequestDto,
  DeleteMarketplaceListingResponseDto,
  DeleteMarketplaceMediaResponseDto,
  EligibleProduceLotForListingDto,
  MarketplaceDashboardResponseDto,
  MarketplaceDiscoveryQueryDto,
  MarketplaceDiscoveryResponseDto,
  MarketplaceListingFilterQueryDto,
  MarketplaceListingMediaDto,
  MarketplaceListingResponseDto,
  MarketplaceMediaPlaybackTokenResponseDto,
  ModerateMarketplaceListingRequestDto,
  TransitionMarketplaceListingStatusRequestDto,
  UpdateMarketplaceListingRequestDto,
} from '../../backend/core-domain/dto/marketplace.dto';
import {
  BuyerAccountOverviewResponseDto,
  BuyerDiscoveryQueryDto,
  BuyerDiscoveryResponseDto,
  BuyerListingDetailResponseDto,
  BuyerMarketplaceHomeResponseDto,
  BuyerMediaPlaybackTokenResponseDto,
  BuyerProfileResponseDto,
  BuyerRegistrationSessionResponseDto,
  BuyerSavedListingItemDto,
  CancelEnquiryRequestDto,
  CreateBuyerProfileRequestDto,
  DeactivateBuyerProfileRequestDto,
  DeclineEnquiryRequestDto,
  EnquiryListResponseDto,
  MarketplaceEnquiryDetailDto,
  MarketplaceEnquiryStatus,
  NotificationsListResponseDto,
  RegisterBuyerWithOtpDto,
  RequestBuyerOtpDto,
  RequestBuyerOtpResponseDto,
  RespondEnquiryRequestDto,
  SaveBuyerListingRequestDto,
  SubmitEnquiryRequestDto,
  SwitchToFarmerModeRequestDto,
  UpdateBuyerProfileRequestDto,
} from '../../backend/core-domain/dto/buyer-marketplace.dto';

import {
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
} from '../../backend/core-domain/dto/commercial-orders.dto';
import {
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
} from '../../backend/core-domain/dto/financial-management.dto';
import type { FinancialActivationGateStatus } from '../../backend/core-domain/finance/payment-provider.adapter';
import {
  AdminLogisticsDashboardDto,
  AssignTransporterRequestDto,
  BuyerLogisticsDashboardDto,
  CancelOrReplaceAssignmentRequestDto,
  CancelShipmentRequestDto,
  ConfirmBuyerDeliveryRequestDto,
  ConfirmPickupHandoverRequestDto,
  CreateDeliveryExceptionRequestDto,
  CreateShipmentRequestDto,
  DeliveryConfirmationDto,
  DeliveryExceptionDto,
  DeliveryExceptionStatus,
  DeliveryExceptionType,
  FarmerLogisticsDashboardDto,
  LogisticsMode,
  MarkReadyForPickupRequestDto,
  OfflineStatusSyncBatchRequestDto,
  OrderFulfilmentStatus,
  OrderQuantityReconciliationDto,
  PickupConfirmationDto,
  ProofMediaStage,
  QualityInspectionOutcome,
  RegisterTransporterWithOtpDto,
  RequestTransporterOtpDto,
  RequestTransporterOtpResponseDto,
  ResolveDeliveryExceptionRequestDto,
  SchedulePickupRequestDto,
  ShipmentDetailDto,
  ShipmentListResponseDto,
  ShipmentProofMediaDto,
  ShipmentStatus,
  ShipmentStatusHistoryDto,
  ShipmentSummaryDto,
  SubmitDeliveryProofRequestDto,
  TransportChargeDto,
  TransportChargePayeeType,
  TransportChargePayerRole,
  TransportChargeStatus,
  TransportPaymentResponsibility,
  TransporterAcceptPickupRequestDto,
  TransporterEntityType,
  TransporterLogisticsDashboardDto,
  TransporterProfileDto,
  TransporterRegistrationSessionResponseDto,
  TransporterVehicleDto,
  TransporterVehicleType,
  TransporterVerificationStatus,
  UpdateShipmentTransitStatusRequestDto,
  UpdateTransportChargeRequestDto,
  UpdateTransporterProfileDto,
  UploadShipmentProofMediaRequestDto,
  UpsertTransporterVehicleDto,
  VehicleCapacityUnit,
  VerifiedTransporterDirectoryItemDto,
  VerifyTransporterDto,
} from '../../backend/core-domain/dto/logistics-fulfilment.dto';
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
} from '../../backend/core-domain/dto/organic-certification.dto';
import type {
  AdminCloseDisputeDto,
  AdminDecideDisputeDto,
  AdminDisputeSlaSummaryDto,
  AdminEscalateDisputeDto,
  AdminRequestDisputeInfoDto,
  BuyerRespondDisputeRequestDto,
  CreateDisputeRequestDto,
  CreateReturnRequestDto,
  DecideReturnRequestDto,
  DisputeCategory,
  DisputeDetailDto,
  DisputeEventDto,
  DisputeEvidenceDto,
  DisputeMessageDto,
  DisputeResolutionDto,
  DisputeResolutionType,
  DisputeSeverity,
  DisputeStatus,
  DisputeSummaryDto,
  EvaluateOrderCancellationDto,
  FarmerRespondDisputeRequestDto,
  InspectReturnRequestDto,
  OrderCancellationEligibilityDto,
  ReturnDispositionAction,
  ReturnInspectionStatus,
  ReturnRequestDto,
  ReturnRequestStatus,
  ScheduleReturnPickupRequestDto,
  TransporterReturnPickupDto,
  UpdateReturnLogisticsRequestDto,
  UploadDisputeEvidenceRequestDto,
} from '../../backend/core-domain/dto/dispute-returns.dto';

export type {
  AdminCloseDisputeDto,
  AdminDecideDisputeDto,
  AdminDisputeSlaSummaryDto,
  AdminEscalateDisputeDto,
  AdminRequestDisputeInfoDto,
  BuyerRespondDisputeRequestDto,
  CreateDisputeRequestDto,
  CreateReturnRequestDto,
  DecideReturnRequestDto,
  DisputeCategory,
  DisputeDetailDto,
  DisputeEventDto,
  DisputeEvidenceDto,
  DisputeMessageDto,
  DisputeResolutionDto,
  DisputeResolutionType,
  DisputeSeverity,
  DisputeStatus,
  DisputeSummaryDto,
  EvaluateOrderCancellationDto,
  FarmerRespondDisputeRequestDto,
  InspectReturnRequestDto,
  OrderCancellationEligibilityDto,
  ReturnDispositionAction,
  ReturnInspectionStatus,
  ReturnRequestDto,
  ReturnRequestStatus,
  ScheduleReturnPickupRequestDto,
  TransporterReturnPickupDto,
  UpdateReturnLogisticsRequestDto,
  UploadDisputeEvidenceRequestDto,
};

export type {
  AdminLogisticsDashboardDto,
  AssignTransporterRequestDto,
  BuyerLogisticsDashboardDto,
  CancelOrReplaceAssignmentRequestDto,
  CancelShipmentRequestDto,
  ConfirmBuyerDeliveryRequestDto,
  ConfirmPickupHandoverRequestDto,
  CreateDeliveryExceptionRequestDto,
  CreateShipmentRequestDto,
  DeliveryConfirmationDto,
  DeliveryExceptionDto,
  DeliveryExceptionStatus,
  DeliveryExceptionType,
  FarmerLogisticsDashboardDto,
  LogisticsMode,
  MarkReadyForPickupRequestDto,
  OfflineStatusSyncBatchRequestDto,
  OrderFulfilmentStatus,
  OrderQuantityReconciliationDto,
  PickupConfirmationDto,
  ProofMediaStage,
  QualityInspectionOutcome,
  RegisterTransporterWithOtpDto,
  RequestTransporterOtpDto,
  RequestTransporterOtpResponseDto,
  ResolveDeliveryExceptionRequestDto,
  SchedulePickupRequestDto,
  ShipmentDetailDto,
  ShipmentListResponseDto,
  ShipmentProofMediaDto,
  ShipmentStatus,
  ShipmentStatusHistoryDto,
  ShipmentSummaryDto,
  SubmitDeliveryProofRequestDto,
  TransportChargeDto,
  TransportChargePayeeType,
  TransportChargePayerRole,
  TransportChargeStatus,
  TransportPaymentResponsibility,
  TransporterAcceptPickupRequestDto,
  TransporterEntityType,
  TransporterLogisticsDashboardDto,
  TransporterProfileDto,
  TransporterRegistrationSessionResponseDto,
  TransporterVehicleDto,
  TransporterVehicleType,
  TransporterVerificationStatus,
  UpdateShipmentTransitStatusRequestDto,
  UpdateTransportChargeRequestDto,
  UpdateTransporterProfileDto,
  UploadShipmentProofMediaRequestDto,
  UpsertTransporterVehicleDto,
  VehicleCapacityUnit,
  VerifiedTransporterDirectoryItemDto,
  VerifyTransporterDto,
  AdminFinanceDashboardDto,
  ApproveRefundRequestDto,
  ApproveSettlementBatchRequestDto,
  BuyerFinanceDashboardDto,
  CommissionEntryDto,
  CommissionPolicyDto,
  CompleteRefundRequestDto,
  ConfirmPaymentRequestDto,
  CreateRefundRequestDto,
  CreateSettlementBatchRequestDto,
  FailPaymentRequestDto,
  FarmerFinanceDashboardDto,
  FarmerPayableDto,
  FarmerPayoutAccountDto,
  InitiatePaymentRequestDto,
  PaymentListResponseDto,
  PaymentTransactionDetailDto,
  ProcessSettlementBatchRequestDto,
  ReconcilePaymentRequestDto,
  RefundRequestDetailDto,
  RejectRefundRequestDto,
  SettlementBatchDetailDto,
  TogglePayableHoldRequestDto,
  UpsertCommissionPolicyRequestDto,
  UpsertFarmerPayoutAccountRequestDto,
  VerifyFarmerPayoutAccountRequestDto,
  AcceptQuotationRequestDto,
  AdvanceOrderStatusRequestDto,
  CancelRfqRequestDto,
  CommerceDashboardSummaryDto,
  ConfirmOrderRequestDto,
  CreateMarketplaceListingRequestDto,
  CreateQuotationRequestDto,
  CreateRfqRequestDto,
  DecideOrderCancellationRequestDto,
  DeleteMarketplaceListingResponseDto,
  DeleteMarketplaceMediaResponseDto,
  EligibleProduceLotForListingDto,
  MarketplaceDashboardResponseDto,
  MarketplaceDiscoveryQueryDto,
  MarketplaceDiscoveryResponseDto,
  MarketplaceListingFilterQueryDto,
  MarketplaceListingMediaDto,
  MarketplaceListingResponseDto,
  MarketplaceMediaPlaybackTokenResponseDto,
  MarketplaceOrderDetailDto,
  MarketplaceOrderStatus,
  MarketplaceQuotationDetailDto,
  MarketplaceRfqDetailDto,
  ModerateMarketplaceListingRequestDto,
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
  TransitionMarketplaceListingStatusRequestDto,
  UpdateMarketplaceListingRequestDto,
};

export interface ActiveFarmerSession {
  readonly sessionId?: string;
  readonly sessionToken?: string;
  readonly expiresAtIso?: string;
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly workspaceName: string;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly primaryRole: DomainRole;
  readonly locale: SupportedFarmerLocale;
  readonly canManageFarms?: boolean;
  readonly canManageParcels?: boolean;
  readonly canManagePlots?: boolean;
  readonly canViewFinancials?: boolean;
  readonly availableWorkspaces?: readonly AuthorizedWorkspaceSummaryDto[];
  readonly authorizedFarms?: readonly AuthorizedFarmSummaryDto[];
  readonly activeFarmId?: string | null;
  readonly requiresFarmSelection?: boolean;
}

export function mapAuthSessionDtoToActiveSession(
  dto: AuthenticatedFarmerSessionResponseDto,
  fallbackLocale?: SupportedFarmerLocale
): ActiveFarmerSession {
  return {
    sessionId: dto.sessionId,
    sessionToken: dto.sessionToken,
    expiresAtIso: dto.expiresAtIso,
    tenantId: dto.activeWorkspace.tenantId,
    tenantCode: dto.activeWorkspace.tenantCode,
    workspaceName: dto.activeWorkspace.workspaceName,
    userId: dto.farmer.userId,
    publicDisplayId: dto.farmer.publicDisplayId,
    displayName: dto.farmer.displayName,
    phoneE164: dto.farmer.phoneE164 ?? '',
    primaryRole: dto.activeWorkspace.primaryRole,
    locale: dto.farmer.preferredLocale ?? fallbackLocale ?? 'en',
    canManageFarms: dto.activeWorkspace.canManageFarms,
    canManageParcels: dto.activeWorkspace.canManageParcels,
    canManagePlots: dto.activeWorkspace.canManagePlots,
    canViewFinancials: dto.activeWorkspace.canViewFinancials,
    availableWorkspaces: dto.availableWorkspaces,
    authorizedFarms: dto.authorizedFarms ?? [],
    activeFarmId: dto.activeFarmId ?? null,
    requiresFarmSelection: dto.requiresFarmSelection ?? false,
  };
}

export interface PendingOfflineActivityItem {
  readonly clientActivityId: string;
  readonly tenantId: string;
  readonly payload: CreateFarmActivityRequestDto;
  readonly queuedAtIso: string;
}

export interface PendingOfflineHarvestItem {
  readonly clientHarvestId: string;
  readonly tenantId: string;
  readonly payload: CreateHarvestRequestDto;
  readonly queuedAtIso: string;
}

export class FarmerApiClientError extends Error {
  public readonly status: number;
  public readonly errorCode: string;
  public readonly title: string;
  public readonly farmerFriendlyMessage: string;
  public readonly traceId?: string;
  public readonly isTransient: boolean;

  constructor(params: {
    status: number;
    errorCode: string;
    title: string;
    farmerFriendlyMessage: string;
    traceId?: string;
    isTransient?: boolean;
  }) {
    super(params.farmerFriendlyMessage);
    this.name = 'FarmerApiClientError';
    this.status = params.status;
    this.errorCode = params.errorCode;
    this.title = params.title;
    this.farmerFriendlyMessage = params.farmerFriendlyMessage;
    this.traceId = params.traceId;
    this.isTransient = Boolean(params.isTransient);
  }
}

const SESSION_STORAGE_KEY = 'krishisetu_farmer_session_v1';
const OFFLINE_ACTIVITY_QUEUE_KEY = 'krishisetu_pending_activities_v1';
const OFFLINE_HARVEST_QUEUE_KEY = 'krishisetu_pending_harvests_v1';

export function loadSavedFarmerSession(): ActiveFarmerSession | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveFarmerSession;
    if (parsed && parsed.tenantId && parsed.userId && parsed.displayName) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveFarmerSession(session: ActiveFarmerSession | null): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function loadPendingOfflineActivities(
  tenantId: string
): readonly PendingOfflineActivityItem[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACTIVITY_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineActivityItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function enqueuePendingOfflineActivity(
  tenantId: string,
  payload: CreateFarmActivityRequestDto
): PendingOfflineActivityItem {
  const clientActivityId =
    payload.clientActivityId?.trim() ||
    `offline-act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const item: PendingOfflineActivityItem = {
    clientActivityId,
    tenantId,
    payload: {
      ...payload,
      clientActivityId,
    },
    queuedAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_ACTIVITY_QUEUE_KEY);
      const existing: PendingOfflineActivityItem[] = raw ? JSON.parse(raw) : [];
      const deduplicated = existing.filter(
        (e) =>
          !(
            e.tenantId === tenantId &&
            e.clientActivityId === item.clientActivityId
          )
      );
      deduplicated.push(item);
      window.localStorage.setItem(
        OFFLINE_ACTIVITY_QUEUE_KEY,
        JSON.stringify(deduplicated)
      );
    } catch {
      // Ignore quota issues
    }
  }

  return item;
}

export function removePendingOfflineActivity(
  tenantId: string,
  clientActivityId: string
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACTIVITY_QUEUE_KEY);
    if (!raw) return;
    const existing: PendingOfflineActivityItem[] = JSON.parse(raw);
    const remaining = existing.filter(
      (e) =>
        !(e.tenantId === tenantId && e.clientActivityId === clientActivityId)
    );
    window.localStorage.setItem(
      OFFLINE_ACTIVITY_QUEUE_KEY,
      JSON.stringify(remaining)
    );
  } catch {
    // Ignore storage issues
  }
}

export function loadPendingOfflineHarvests(
  tenantId: string
): readonly PendingOfflineHarvestItem[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_HARVEST_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineHarvestItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function enqueuePendingOfflineHarvest(
  tenantId: string,
  payload: CreateHarvestRequestDto
): PendingOfflineHarvestItem {
  const clientHarvestId =
    payload.clientHarvestId?.trim() ||
    `offline-hrv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const item: PendingOfflineHarvestItem = {
    clientHarvestId,
    tenantId,
    payload: {
      ...payload,
      clientHarvestId,
    },
    queuedAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_HARVEST_QUEUE_KEY);
      const existing: PendingOfflineHarvestItem[] = raw ? JSON.parse(raw) : [];
      const deduplicated = existing.filter(
        (e) =>
          !(
            e.tenantId === tenantId &&
            e.clientHarvestId === item.clientHarvestId
          )
      );
      deduplicated.push(item);
      window.localStorage.setItem(
        OFFLINE_HARVEST_QUEUE_KEY,
        JSON.stringify(deduplicated)
      );
    } catch {
      // Ignore quota issues
    }
  }

  return item;
}

export function removePendingOfflineHarvest(
  tenantId: string,
  clientHarvestId: string
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_HARVEST_QUEUE_KEY);
    if (!raw) return;
    const existing: PendingOfflineHarvestItem[] = JSON.parse(raw);
    const remaining = existing.filter(
      (e) =>
        !(e.tenantId === tenantId && e.clientHarvestId === clientHarvestId)
    );
    window.localStorage.setItem(
      OFFLINE_HARVEST_QUEUE_KEY,
      JSON.stringify(remaining)
    );
  } catch {
    // Ignore storage issues
  }
}

const RAW_SOCKET_OR_DB_RESET_PATTERN =
  /read ECONNRESET|write EPIPE|ECONNRESET|ECONNREFUSED|ETIMEDOUT|Connection terminated|Client has encountered a connection error|socket hang up|cannot connect now|Failed to fetch|NetworkError/i;

function localizedTransientConnectionMessage(
  locale: SupportedFarmerLocale = 'en'
): { readonly title: string; readonly detail: string } {
  if (locale === 'hi') {
    return {
      title: 'अस्थायी कनेक्शन समस्या',
      detail:
        'सर्वर से कनेक्शन अस्थायी रूप से बाधित हुआ था। कृपया कुछ पल बाद पुनः प्रयास करें।',
    };
  }
  if (locale === 'mr') {
    return {
      title: 'तात्पुरती संपर्क अडचण',
      detail:
        'सर्व्हरशी संपर्क तात्पुरता खंडित झाला होता. कृपया काही क्षणांनी पुन्हा प्रयत्न करा.',
    };
  }
  return {
    title: 'Temporary Connection Interruption',
    detail:
      'The connection to KrishiSetu was briefly interrupted. Please tap Retry in a moment.',
  };
}

function generateClientTraceId(): string {
  return `ks-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function parseApiResponse<T>(
  res: Response,
  locale: SupportedFarmerLocale = 'en'
): Promise<T> {
  const text = await res.text();
  let body: Record<string, unknown> = {};
  let jsonParseFailed = false;
  if (text && text.trim().length > 0) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>;
      } else {
        jsonParseFailed = true;
      }
    } catch {
      jsonParseFailed = true;
      body = {};
    }
  }

  const traceId =
    typeof body.traceId === 'string' && body.traceId.trim().length > 0
      ? body.traceId.trim()
      : undefined;

  if (!res.ok) {
    const rawDetail =
      (typeof body.farmerFriendlyDetail === 'string' &&
        body.farmerFriendlyDetail) ||
      (typeof body.detail === 'string' && body.detail) ||
      'Unable to complete this action right now. Please check the information entered and try again.';

    const rawTitle =
      (typeof body.title === 'string' && body.title) || 'Please Check Details';
    const rawErrorCode =
      (typeof body.errorCode === 'string' && body.errorCode) ||
      'ERR_API_REQUEST';

    const isTransient =
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      rawErrorCode === 'ERR_TEMPORARY_CONNECTION_ERROR' ||
      RAW_SOCKET_OR_DB_RESET_PATTERN.test(rawDetail);

    const localized = localizedTransientConnectionMessage(locale);
    const farmerFriendlyMessage = RAW_SOCKET_OR_DB_RESET_PATTERN.test(rawDetail)
      ? localized.detail
      : rawDetail;
    const title = RAW_SOCKET_OR_DB_RESET_PATTERN.test(rawDetail)
      ? localized.title
      : rawTitle;
    const errorCode = RAW_SOCKET_OR_DB_RESET_PATTERN.test(rawDetail)
      ? 'ERR_TEMPORARY_CONNECTION_ERROR'
      : rawErrorCode;

    throw new FarmerApiClientError({
      status: res.status,
      errorCode,
      title,
      farmerFriendlyMessage,
      traceId,
      isTransient,
    });
  }

  if (jsonParseFailed) {
    const localized = localizedTransientConnectionMessage(locale);
    throw new FarmerApiClientError({
      status: res.status || 502,
      errorCode: 'ERR_INVALID_API_RESPONSE',
      title: localized.title,
      farmerFriendlyMessage: localized.detail,
      traceId,
      isTransient: true,
    });
  }

  return body as unknown as T;
}

export class KrishiSetuApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  private buildHeaders(session: ActiveFarmerSession): HeadersInit {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-tenant-id': session.tenantId,
      'x-user-id': session.userId,
      'x-locale': session.locale,
      'x-trace-id': generateClientTraceId(),
    };
    if (session.sessionToken) {
      headers['Authorization'] = `Bearer ${session.sessionToken}`;
    }
    return headers;
  }

  /**
   * Executes an idempotent read-only GET request with bounded exponential backoff
   * on transient socket/network resets and 502/503/504 responses.
   * Never used for state-changing or financial POST/PATCH/PUT/DELETE requests.
   */
  private async fetchReadOnlyWithRetry(
    url: string,
    headers: HeadersInit,
    locale: SupportedFarmerLocale = 'en',
    maxRetries = 2
  ): Promise<Response> {
    let attempt = 0;
    let lastNetworkError: unknown = null;
    while (attempt <= maxRetries) {
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers,
        });
        const retryableStatus =
          res.status === 502 || res.status === 503 || res.status === 504;
        if (!retryableStatus || attempt === maxRetries) {
          return res;
        }
      } catch (err) {
        lastNetworkError = err;
        if (attempt === maxRetries) {
          const localized = localizedTransientConnectionMessage(locale);
          throw new FarmerApiClientError({
            status: 503,
            errorCode: 'ERR_TEMPORARY_CONNECTION_ERROR',
            title: localized.title,
            farmerFriendlyMessage: localized.detail,
            traceId: generateClientTraceId(),
            isTransient: true,
          });
        }
      }
      attempt += 1;
      const delayMs = attempt === 1 ? 250 : 600;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
    }
    const localized = localizedTransientConnectionMessage(locale);
    throw new FarmerApiClientError({
      status: 503,
      errorCode: 'ERR_TEMPORARY_CONNECTION_ERROR',
      title: localized.title,
      farmerFriendlyMessage:
        lastNetworkError instanceof Error &&
        !RAW_SOCKET_OR_DB_RESET_PATTERN.test(lastNetworkError.message)
          ? lastNetworkError.message
          : localized.detail,
      traceId: generateClientTraceId(),
      isTransient: true,
    });
  }

  // ==========================================================================
  // GC-01.1: OTP AUTHENTICATION, SESSION & LOGOUT
  // ==========================================================================
  public async requestLoginOtp(
    dto: RequestLoginOtpDto,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<RequestLoginOtpResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/otp/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': locale,
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<RequestLoginOtpResponseDto>(res);
  }

  public async verifyLoginOtp(
    dto: VerifyLoginOtpDto,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/otp/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': locale,
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async getAuthenticatedSession(
    sessionOrToken: ActiveFarmerSession | string,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const token =
      typeof sessionOrToken === 'string'
        ? sessionOrToken
        : (sessionOrToken.sessionToken ?? '');
    const effectiveLocale =
      typeof sessionOrToken === 'string'
        ? locale
        : (sessionOrToken.locale ?? locale);
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/auth/session`,
      {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-locale': effectiveLocale,
        'x-trace-id': generateClientTraceId(),
      },
      effectiveLocale
    );
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(
      res,
      effectiveLocale
    );
  }

  public async logoutSession(session: ActiveFarmerSession): Promise<{
    loggedOut: true;
    revokedSessionId: string;
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      loggedOut: true;
      revokedSessionId: string;
    }>(res);
  }

  // ==========================================================================
  // GC-01.3: AUTHORIZED WORKSPACE LISTING & SWITCHING
  // ==========================================================================
  public async listAuthorizedWorkspaces(
    session: ActiveFarmerSession
  ): Promise<{
    activeTenantId: string;
    workspaces: readonly AuthorizedWorkspaceSummaryDto[];
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/workspaces`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      activeTenantId: string;
      workspaces: readonly AuthorizedWorkspaceSummaryDto[];
    }>(res);
  }

  public async switchWorkspace(
    session: ActiveFarmerSession,
    targetTenantId: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/workspaces/switch`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ targetTenantId }),
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async createAdditionalWorkspace(
    session: ActiveFarmerSession,
    dto: CreateAdditionalWorkspaceRequestDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/auth/workspaces/create-additional`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async listAuthorizedFarms(
    session: ActiveFarmerSession,
    activeFarmId?: string | null
  ): Promise<{
    activeTenantId: string;
    activeFarmId: string | null;
    requiresFarmSelection: boolean;
    authorizedFarms: readonly AuthorizedFarmSummaryDto[];
  }> {
    const query = activeFarmId
      ? `?activeFarmId=${encodeURIComponent(activeFarmId)}`
      : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/auth/authorized-farms${query}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      activeTenantId: string;
      activeFarmId: string | null;
      requiresFarmSelection: boolean;
      authorizedFarms: readonly AuthorizedFarmSummaryDto[];
    }>(res);
  }

  public async selectActiveFarm(
    session: ActiveFarmerSession,
    farmId: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/select-farm`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ farmId }),
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  // ==========================================================================
  // GC-01.5: FARMER VOICE INPUT TRANSCRIPTION
  // ==========================================================================
  public async transcribeVoiceDraft(
    session: ActiveFarmerSession,
    dto: VoiceTranscribeRequestDto
  ): Promise<VoiceTranscribeResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/voice/transcribe`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<VoiceTranscribeResponseDto>(res);
  }

  public async bootstrapWorkspace(
    dto: BootstrapFarmerWorkspaceRequestDto
  ): Promise<FarmerWorkspaceBootstrapResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/workspaces/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmerWorkspaceBootstrapResponseDto>(res);
  }

  /**
   * Validates an authenticated Bearer session token against the backend when present,
   * or ensures legacy/test bootstrap workspace exists when no token is attached.
   */
  public async ensureSessionReady(
    session: ActiveFarmerSession
  ): Promise<ActiveFarmerSession> {
    if (session.sessionToken) {
      const verified = await this.getAuthenticatedSession(
        session.sessionToken,
        session.locale
      );
      return mapAuthSessionDtoToActiveSession(verified, session.locale);
    }

    await this.bootstrapWorkspace({
      tenantId: session.tenantId,
      userId: session.userId,
      farmerName: session.displayName,
      phoneE164: session.phoneE164,
      primaryRole: session.primaryRole,
      preferredLocale: session.locale,
      villageOrFarmGroupName: session.workspaceName,
    });
    return session;
  }

  public async listFarms(
    session: ActiveFarmerSession
  ): Promise<PaginatedListResponse<FarmResponseDto>> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/farms?page=1&pageSize=50`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<FarmResponseDto>>(
      res,
      session.locale
    );
  }

  public async getFarm(
    session: ActiveFarmerSession,
    farmId: string
  ): Promise<FarmResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FarmResponseDto>(res);
  }

  public async createFarm(
    session: ActiveFarmerSession,
    dto: CreateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmResponseDto>(res);
  }

  public async updateFarm(
    session: ActiveFarmerSession,
    farmId: string,
    dto: UpdateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmResponseDto>(res);
  }

  public async archiveFarm(
    session: ActiveFarmerSession,
    farmId: string,
    reason?: string
  ): Promise<FarmResponseDto & { readonly alreadyArchived: boolean }> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}/archive`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ reason }),
    });
    return parseApiResponse<FarmResponseDto & { readonly alreadyArchived: boolean }>(
      res
    );
  }

  public async listParcels(
    session: ActiveFarmerSession,
    farmId?: string
  ): Promise<PaginatedListResponse<LandParcelResponseDto>> {
    const query = farmId
      ? `?farmId=${encodeURIComponent(farmId)}&page=1&pageSize=50`
      : '?page=1&pageSize=50';
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/parcels${query}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<LandParcelResponseDto>>(
      res,
      session.locale
    );
  }

  public async getParcel(
    session: ActiveFarmerSession,
    parcelId: string
  ): Promise<LandParcelResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/parcels/${parcelId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<LandParcelResponseDto>(res);
  }

  public async createParcel(
    session: ActiveFarmerSession,
    dto: CreateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/parcels`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<LandParcelResponseDto>(res);
  }

  public async updateParcel(
    session: ActiveFarmerSession,
    parcelId: string,
    dto: UpdateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/parcels/${parcelId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<LandParcelResponseDto>(res);
  }

  public async archiveParcel(
    session: ActiveFarmerSession,
    parcelId: string,
    reason?: string
  ): Promise<LandParcelResponseDto & { readonly alreadyArchived: boolean }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/parcels/${parcelId}/archive`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<
      LandParcelResponseDto & { readonly alreadyArchived: boolean }
    >(res);
  }

  public async checkParcelWorkflowEligibility(
    session: ActiveFarmerSession,
    parcelId: string,
    workflow:
      | 'MARKETPLACE_LISTING'
      | 'ORGANIC_CERTIFICATION'
      | 'STANDALONE_ESTATE_ACTIVATION'
  ): Promise<{ eligible: true; parcelId: string; lifecycleStatus: 'VERIFIED' }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/parcels/${parcelId}/check-eligibility`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ workflow }),
      }
    );
    return parseApiResponse<{
      eligible: true;
      parcelId: string;
      lifecycleStatus: 'VERIFIED';
    }>(res);
  }

  public async listPlots(
    session: ActiveFarmerSession,
    filters?: { farmId?: string; parcelId?: string }
  ): Promise<PaginatedListResponse<PlotResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '50' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.parcelId) params.set('parcelId', filters.parcelId);
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/plots?${params.toString()}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<PlotResponseDto>>(
      res,
      session.locale
    );
  }

  public async createPlot(
    session: ActiveFarmerSession,
    dto: CreatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/plots`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<PlotResponseDto>(res);
  }

  public async updatePlot(
    session: ActiveFarmerSession,
    plotId: string,
    dto: UpdatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/plots/${plotId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<PlotResponseDto>(res);
  }

  public async archivePlot(
    session: ActiveFarmerSession,
    plotId: string,
    reason?: string
  ): Promise<PlotResponseDto & { readonly alreadyArchived: boolean }> {
    const res = await fetch(`${this.baseUrl}/api/v1/plots/${plotId}/archive`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ reason }),
    });
    return parseApiResponse<PlotResponseDto & { readonly alreadyArchived: boolean }>(
      res
    );
  }

  // ==========================================================================
  // WU-P0-33: CROP CYCLE & FARM ACTIVITY API CLIENT METHODS
  // ==========================================================================
  public async listCropCycles(
    session: ActiveFarmerSession,
    filters?: {
      farmId?: string;
      plotId?: string;
      status?: CropCycleLifecycleStatus;
    }
  ): Promise<PaginatedListResponse<CropCycleResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.status) params.set('status', filters.status);

    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/crop-cycles?${params.toString()}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<CropCycleResponseDto>>(
      res,
      session.locale
    );
  }

  public async getCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async createCropCycle(
    session: ActiveFarmerSession,
    dto: CreateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/crop-cycles`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async updateCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string,
    dto: UpdateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async completeCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string,
    actualHarvestDate?: string,
    notes?: string
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}/complete`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ actualHarvestDate, notes }),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async cancelCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string,
    notes?: string,
    reason?: string
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}/cancel`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ notes, reason }),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async listActivities(
    session: ActiveFarmerSession,
    filters?: FarmActivityFilterQueryDto
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const params = new URLSearchParams({
      page: String(filters?.page ?? 1),
      pageSize: String(filters?.pageSize ?? 250),
    });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    if (filters?.activityScope)
      params.set('activityScope', filters.activityScope);
    if (filters?.activityType) params.set('activityType', filters.activityType);
    if (filters?.fromDate) params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params.set('toDate', filters.toDate);

    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/activities?${params.toString()}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<FarmActivityResponseDto>>(
      res,
      session.locale
    );
  }

  public async recordActivity(
    session: ActiveFarmerSession,
    dto: CreateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/activities`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmActivityResponseDto>(res);
  }

  public async updateActivity(
    session: ActiveFarmerSession,
    activityId: string,
    dto: UpdateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmActivityResponseDto>(res);
  }

  public async archiveActivity(
    session: ActiveFarmerSession,
    activityId: string,
    reason?: string
  ): Promise<ArchiveFarmActivityResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/activities/${activityId}`, {
      method: 'DELETE',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ reason }),
    });
    return parseApiResponse<ArchiveFarmActivityResponseDto>(res);
  }

  public async deleteActivityMedia(
    session: ActiveFarmerSession,
    activityId: string,
    mediaId: string,
    reason?: string
  ): Promise<DeleteActivityMediaResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/media/${mediaId}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<DeleteActivityMediaResponseDto>(res);
  }

  // ==========================================================================
  // GC-02.2: MULTI-USER FARM STAFFING & ACCESS MANAGEMENT
  // ==========================================================================
  public async listFarmStaff(
    session: ActiveFarmerSession,
    farmId: string
  ): Promise<readonly FarmStaffMemberResponseDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}/staff`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<
      | readonly FarmStaffMemberResponseDto[]
      | {
          farmId: string;
          items: readonly FarmStaffMemberResponseDto[];
        }
    >(res);
    return 'items' in data ? data.items : data;
  }

  public async addFarmStaff(
    session: ActiveFarmerSession,
    farmId: string,
    dto: AddFarmStaffMemberRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}/staff`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmStaffMemberResponseDto>(res);
  }

  public async updateFarmStaff(
    session: ActiveFarmerSession,
    farmId: string,
    assignmentId: string,
    dto: UpdateFarmStaffAssignmentRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farms/${farmId}/staff/${assignmentId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmStaffMemberResponseDto>(res);
  }

  // ==========================================================================
  // GC-02.3 & GC-06: ACTIVITY PHOTO & VIDEO UPLOAD, PROGRESS, RETRY & STREAMING
  // ==========================================================================
  public async getActivityMediaPolicy(
    session: ActiveFarmerSession
  ): Promise<ActivityMediaUploadPolicyResponseDto> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/activities/media-policy`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<ActivityMediaUploadPolicyResponseDto>(
      res,
      session.locale
    );
  }

  public async uploadActivityPhoto(
    session: ActiveFarmerSession,
    activityId: string,
    dto: ActivityPhotoAttachmentInputDto
  ): Promise<ActivityPhotoResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/photos`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ActivityPhotoResponseDto>(res);
  }

  /**
   * GC-06: Uploads a photo or MP4 video as raw binary with real progress callbacks,
   * cancellation support (`AbortSignal`), and retry idempotency (`clientUploadId`).
   */
  public async uploadActivityMediaBinary(
    session: ActiveFarmerSession,
    activityId: string,
    file: File | Blob,
    options: {
      readonly fileName?: string;
      readonly mimeType?: string;
      readonly caption?: string;
      readonly durationSeconds?: number | null;
      readonly clientUploadId?: string;
      readonly onProgress?: (
        percent: number,
        loadedBytes: number,
        totalBytes: number
      ) => void;
      readonly signal?: AbortSignal;
    } = {}
  ): Promise<ActivityPhotoResponseDto> {
    const fileName =
      options.fileName ??
      ('name' in file && typeof file.name === 'string' && file.name
        ? file.name
        : 'activity_media.mp4');
    const resolvedMime =
      resolveActivityMediaMimeType(
        fileName,
        options.mimeType ?? (file.type || undefined)
      ) ??
      options.mimeType ??
      file.type ??
      'application/octet-stream';

    const url = `${this.baseUrl}/api/v1/activities/${activityId}/media`;
    const headers: Record<string, string> = {
      'x-tenant-id': session.tenantId,
      'x-user-id': session.userId,
      'x-locale': session.locale,
      'Content-Type': resolvedMime,
      'x-file-name': encodeURIComponent(fileName),
    };
    if (session.sessionToken) {
      headers.Authorization = `Bearer ${session.sessionToken}`;
    }
    if (options.caption && options.caption.trim()) {
      headers['x-media-caption'] = encodeURIComponent(options.caption.trim());
    }
    if (
      typeof options.durationSeconds === 'number' &&
      Number.isFinite(options.durationSeconds) &&
      options.durationSeconds >= 0
    ) {
      headers['x-media-duration-seconds'] = String(
        Math.round(options.durationSeconds * 100) / 100
      );
    }
    if (options.clientUploadId && options.clientUploadId.trim()) {
      headers['x-upload-id'] = options.clientUploadId.trim();
    }

    if (typeof XMLHttpRequest !== 'undefined') {
      return new Promise<ActivityPhotoResponseDto>((resolvePromise, rejectPromise) => {
        if (options.signal?.aborted) {
          rejectPromise(
            new FarmerApiClientError({
              status: 0,
              errorCode: 'ERR_UPLOAD_CANCELLED',
              title: 'Upload Cancelled',
              farmerFriendlyMessage:
                'Media upload was cancelled. You can retry whenever you are ready.',
            })
          );
          return;
        }

        const xhr = new XMLHttpRequest();
        xhr.open('POST', url, true);
        for (const [k, v] of Object.entries(headers)) {
          xhr.setRequestHeader(k, v);
        }

        const onAbortSignal = () => {
          xhr.abort();
        };
        if (options.signal) {
          options.signal.addEventListener('abort', onAbortSignal, { once: true });
        }

        const cleanup = () => {
          if (options.signal) {
            options.signal.removeEventListener('abort', onAbortSignal);
          }
        };

        xhr.upload.onprogress = (ev) => {
          const total = ev.lengthComputable && ev.total > 0 ? ev.total : file.size;
          const pct =
            total > 0 ? Math.min(99, Math.round((ev.loaded / total) * 100)) : 0;
          options.onProgress?.(pct, ev.loaded, total);
        };

        xhr.onabort = () => {
          cleanup();
          rejectPromise(
            new FarmerApiClientError({
              status: 0,
              errorCode: 'ERR_UPLOAD_CANCELLED',
              title: 'Upload Cancelled',
              farmerFriendlyMessage:
                'Media upload was cancelled. Tap Retry Upload to resume without duplicates.',
            })
          );
        };

        xhr.onerror = () => {
          cleanup();
          rejectPromise(
            new FarmerApiClientError({
              status: 0,
              errorCode: 'ERR_UPLOAD_NETWORK_INTERRUPTED',
              title: 'Upload Interrupted',
              farmerFriendlyMessage:
                'Network connection was interrupted during upload. Tap Retry Upload to try again safely.',
            })
          );
        };

        xhr.onload = () => {
          cleanup();
          let parsed: unknown = null;
          try {
            parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch {
            parsed = null;
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            options.onProgress?.(100, file.size, file.size);
            resolvePromise(parsed as ActivityPhotoResponseDto);
            return;
          }
          const problem = (parsed ?? {}) as {
            errorCode?: string;
            title?: string;
            detail?: string;
            message?: string;
          };
          rejectPromise(
            new FarmerApiClientError({
              status: xhr.status || 500,
              errorCode: problem.errorCode ?? 'ERR_MEDIA_UPLOAD_FAILED',
              title: problem.title ?? 'Media Upload Failed',
              farmerFriendlyMessage:
                problem.detail ??
                problem.message ??
                'Could not upload media file. Please verify format/size and retry.',
            })
          );
        };

        xhr.send(file);
      });
    }

    // Fallback for Node/test environments without XMLHttpRequest
    if (options.signal?.aborted) {
      throw new FarmerApiClientError({
        status: 0,
        errorCode: 'ERR_UPLOAD_CANCELLED',
        title: 'Upload Cancelled',
        farmerFriendlyMessage:
          'Media upload was cancelled. Tap Retry Upload to resume without duplicates.',
      });
    }
    options.onProgress?.(10, 0, file.size);
    const bodyBuffer = new Uint8Array(await file.arrayBuffer());
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: bodyBuffer,
        signal: options.signal,
      });
    } catch (err) {
      if (
        options.signal?.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw new FarmerApiClientError({
          status: 0,
          errorCode: 'ERR_UPLOAD_CANCELLED',
          title: 'Upload Cancelled',
          farmerFriendlyMessage:
            'Media upload was cancelled. Tap Retry Upload to resume without duplicates.',
        });
      }
      throw err;
    }
    const result = await parseApiResponse<ActivityPhotoResponseDto>(res);
    options.onProgress?.(100, file.size, file.size);
    return result;
  }

  public async createActivityMediaPlaybackToken(
    session: ActiveFarmerSession,
    activityId: string,
    mediaId: string
  ): Promise<ActivityMediaPlaybackTokenResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/media/${mediaId}/playback-token`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    const data =
      await parseApiResponse<ActivityMediaPlaybackTokenResponseDto>(res);
    return {
      ...data,
      streamUrl: data.streamUrl.startsWith('http')
        ? data.streamUrl
        : `${this.baseUrl}${data.streamUrl}`,
    };
  }

  public async fetchAuthenticatedActivityPhotoBlobUrl(
    session: ActiveFarmerSession,
    activityId: string,
    photoId: string,
    signal?: AbortSignal
  ): Promise<string> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/photos/${photoId}/content`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
        signal,
      }
    );
    if (!res.ok) {
      await parseApiResponse<never>(res);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  public async getActivityPhotoContent(
    session: ActiveFarmerSession,
    activityId: string,
    photoId: string
  ): Promise<{
    photoId: string;
    farmActivityId: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Checksum: string;
    sha256Verified: boolean;
    base64Content: string;
    dataUrl: string;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/photos/${photoId}/content?format=json`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      photoId: string;
      farmActivityId: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      sha256Checksum: string;
      sha256Verified: boolean;
      base64Content: string;
      dataUrl: string;
    }>(res);
  }

  // ==========================================================================
  // WU-P0-34: HARVEST & PRODUCE LOT MANAGEMENT API CLIENT METHODS
  // ==========================================================================
  public async listHarvests(
    session: ActiveFarmerSession,
    filters?: HarvestFilterQueryDto
  ): Promise<PaginatedListResponse<HarvestRecordResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    if (filters?.fromDate) params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params.set('toDate', filters.toDate);

    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/harvests?${params.toString()}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<HarvestRecordResponseDto>>(
      res,
      session.locale
    );
  }

  public async getHarvest(
    session: ActiveFarmerSession,
    harvestId: string
  ): Promise<HarvestRecordResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/harvests/${harvestId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<HarvestRecordResponseDto>(res);
  }

  public async createHarvest(
    session: ActiveFarmerSession,
    dto: CreateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/harvests`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<HarvestRecordResponseDto>(res);
  }

  public async updateHarvest(
    session: ActiveFarmerSession,
    harvestId: string,
    dto: UpdateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/harvests/${harvestId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<HarvestRecordResponseDto>(res);
  }

  public async listProduceLots(
    session: ActiveFarmerSession,
    filters?: ProduceLotFilterQueryDto
  ): Promise<PaginatedListResponse<ProduceLotResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    if (filters?.harvestId) params.set('harvestId', filters.harvestId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.storageType) params.set('storageType', filters.storageType);
    if (filters?.qualityGrade) params.set('qualityGrade', filters.qualityGrade);

    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/produce-lots?${params.toString()}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<PaginatedListResponse<ProduceLotResponseDto>>(
      res,
      session.locale
    );
  }

  public async getProduceLot(
    session: ActiveFarmerSession,
    lotId: string
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/produce-lots/${lotId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async createProduceLot(
    session: ActiveFarmerSession,
    dto: CreateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/produce-lots`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async updateProduceLot(
    session: ActiveFarmerSession,
    lotId: string,
    dto: UpdateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/produce-lots/${lotId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async closeProduceLot(
    session: ActiveFarmerSession,
    lotId: string,
    reason?: string
  ): Promise<ProduceLotResponseDto & { readonly alreadyClosed: boolean }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/produce-lots/${lotId}/close`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<
      ProduceLotResponseDto & { readonly alreadyClosed: boolean }
    >(res);
  }

  public async updateProduceLotStorage(
    session: ActiveFarmerSession,
    lotId: string,
    dto: UpdateProduceLotStorageRequestDto
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/produce-lots/${lotId}/storage`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async getProduceInventoryOverview(
    session: ActiveFarmerSession,
    filters?: { farmId?: string; plotId?: string; cropCycleId?: string }
  ): Promise<ProduceInventoryOverviewDto> {
    const params = new URLSearchParams();
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    const queryStr = params.toString() ? `?${params.toString()}` : '';

    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/produce-inventory/overview${queryStr}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<ProduceInventoryOverviewDto>(res, session.locale);
  }

  // ==========================================================================
  // GC-07: FARMER MARKETPLACE FOUNDATION & PRODUCE LISTINGS API CLIENT
  // ==========================================================================
  public async getEligibleProduceLots(
    session: ActiveFarmerSession,
    farmId?: string
  ): Promise<readonly EligibleProduceLotForListingDto[]> {
    const queryStr = farmId ? `?farmId=${encodeURIComponent(farmId)}` : '';
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/marketplace/eligible-produce-lots${queryStr}`,
      this.buildHeaders(session),
      session.locale
    );
    const data = await parseApiResponse<unknown>(res, session.locale);
    if (Array.isArray(data)) {
      return data as readonly EligibleProduceLotForListingDto[];
    }
    if (
      data &&
      typeof data === 'object' &&
      Array.isArray((data as { items?: unknown }).items)
    ) {
      return (data as { items: readonly EligibleProduceLotForListingDto[] })
        .items;
    }
    return [];
  }

  public async getMarketplaceDashboard(
    session: ActiveFarmerSession,
    filters?: MarketplaceListingFilterQueryDto
  ): Promise<MarketplaceDashboardResponseDto> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.produceLotId) params.set('produceLotId', filters.produceLotId);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.limit !== undefined) params.set('limit', String(filters.limit));
    if (filters?.offset !== undefined) params.set('offset', String(filters.offset));
    const queryStr = params.toString() ? `?${params.toString()}` : '';

    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/marketplace/listings${queryStr}`,
      this.buildHeaders(session),
      session.locale
    );
    const data = await parseApiResponse<MarketplaceDashboardResponseDto>(
      res,
      session.locale
    );
    return {
      ...data,
      items: Array.isArray(data?.items) ? data.items : [],
      totalCount:
        typeof data?.totalCount === 'number'
          ? data.totalCount
          : Array.isArray(data?.items)
            ? data.items.length
            : 0,
    };
  }

  public async getMarketplaceListing(
    session: ActiveFarmerSession,
    listingId: string
  ): Promise<MarketplaceListingResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<MarketplaceListingResponseDto>(res);
  }

  public async createMarketplaceListing(
    session: ActiveFarmerSession,
    dto: CreateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/marketplace/listings`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceListingResponseDto>(res);
  }

  public async updateMarketplaceListing(
    session: ActiveFarmerSession,
    listingId: string,
    dto: UpdateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceListingResponseDto>(res);
  }

  public async transitionMarketplaceListingStatus(
    session: ActiveFarmerSession,
    listingId: string,
    dto: TransitionMarketplaceListingStatusRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/transition`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceListingResponseDto>(res);
  }

  public async moderateMarketplaceListing(
    session: ActiveFarmerSession,
    listingId: string,
    dto: ModerateMarketplaceListingRequestDto
  ): Promise<MarketplaceListingResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/moderate`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceListingResponseDto>(res);
  }

  public async deleteMarketplaceListing(
    session: ActiveFarmerSession,
    listingId: string,
    reason?: string
  ): Promise<DeleteMarketplaceListingResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<DeleteMarketplaceListingResponseDto>(res);
  }

  public async uploadMarketplaceListingMediaBinary(
    session: ActiveFarmerSession,
    listingId: string,
    file: File | Blob,
    options: {
      readonly fileName?: string;
      readonly mimeType?: string;
      readonly caption?: string;
      readonly isPrimary?: boolean;
      readonly onProgress?: (
        percent: number,
        loadedBytes: number,
        totalBytes: number
      ) => void;
      readonly signal?: AbortSignal;
    } = {}
  ): Promise<MarketplaceListingMediaDto> {
    const fileName =
      options.fileName ??
      ('name' in file && typeof file.name === 'string' && file.name
        ? file.name
        : 'produce_media.jpg');
    const resolvedMime =
      resolveActivityMediaMimeType(
        fileName,
        options.mimeType ?? (file.type || undefined)
      ) ??
      options.mimeType ??
      file.type ??
      'application/octet-stream';

    const url = `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/media`;
    const headers: Record<string, string> = {
      'x-tenant-id': session.tenantId,
      'x-user-id': session.userId,
      'x-locale': session.locale,
      'Content-Type': resolvedMime,
      'x-media-filename': encodeURIComponent(fileName),
    };
    if (session.sessionToken) {
      headers.Authorization = `Bearer ${session.sessionToken}`;
    }
    if (options.caption && options.caption.trim()) {
      headers['x-media-caption'] = encodeURIComponent(options.caption.trim());
    }
    if (options.isPrimary) {
      headers['x-media-is-primary'] = 'true';
    }

    if (typeof XMLHttpRequest !== 'undefined') {
      return new Promise<MarketplaceListingMediaDto>((resolvePromise, rejectPromise) => {
        if (options.signal?.aborted) {
          rejectPromise(
            new FarmerApiClientError({
              status: 0,
              errorCode: 'ERR_UPLOAD_CANCELLED',
              title: 'Upload Cancelled',
              farmerFriendlyMessage: 'Media upload was cancelled.',
            })
          );
          return;
        }
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url, true);
        for (const [k, v] of Object.entries(headers)) {
          xhr.setRequestHeader(k, v);
        }
        const onAbortSignal = () => xhr.abort();
        if (options.signal) {
          options.signal.addEventListener('abort', onAbortSignal, { once: true });
        }
        const cleanup = () => {
          if (options.signal) {
            options.signal.removeEventListener('abort', onAbortSignal);
          }
        };
        xhr.upload.onprogress = (ev) => {
          const total = ev.lengthComputable && ev.total > 0 ? ev.total : file.size;
          const pct =
            total > 0 ? Math.min(99, Math.round((ev.loaded / total) * 100)) : 0;
          options.onProgress?.(pct, ev.loaded, total);
        };
        xhr.onabort = () => {
          cleanup();
          rejectPromise(
            new FarmerApiClientError({
              status: 0,
              errorCode: 'ERR_UPLOAD_CANCELLED',
              title: 'Upload Cancelled',
              farmerFriendlyMessage: 'Upload cancelled. You can retry anytime.',
            })
          );
        };
        xhr.onerror = () => {
          cleanup();
          rejectPromise(
            new FarmerApiClientError({
              status: 0,
              errorCode: 'ERR_UPLOAD_NETWORK_INTERRUPTED',
              title: 'Upload Interrupted',
              farmerFriendlyMessage:
                'Network connection was interrupted during upload. Please retry.',
            })
          );
        };
        xhr.onload = () => {
          cleanup();
          let parsed: unknown = null;
          try {
            parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch {
            parsed = null;
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            options.onProgress?.(100, file.size, file.size);
            resolvePromise(parsed as MarketplaceListingMediaDto);
            return;
          }
          const problem = (parsed ?? {}) as {
            errorCode?: string;
            title?: string;
            detail?: string;
            message?: string;
          };
          rejectPromise(
            new FarmerApiClientError({
              status: xhr.status || 500,
              errorCode: problem.errorCode ?? 'ERR_MEDIA_UPLOAD_FAILED',
              title: problem.title ?? 'Media Upload Failed',
              farmerFriendlyMessage:
                problem.detail ??
                problem.message ??
                'Could not upload produce media. Please check format/size and retry.',
            })
          );
        };
        xhr.send(file);
      });
    }

    const bodyBuffer = new Uint8Array(await file.arrayBuffer());
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: bodyBuffer,
      signal: options.signal,
    });
    const result = await parseApiResponse<MarketplaceListingMediaDto>(res);
    options.onProgress?.(100, file.size, file.size);
    return result;
  }

  public async createMarketplaceMediaPlaybackToken(
    session: ActiveFarmerSession,
    listingId: string,
    mediaId: string
  ): Promise<MarketplaceMediaPlaybackTokenResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/media/${mediaId}/playback-token`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    const data =
      await parseApiResponse<MarketplaceMediaPlaybackTokenResponseDto>(res);
    return {
      ...data,
      streamUrl: data.streamUrl.startsWith('http')
        ? data.streamUrl
        : `${this.baseUrl}${data.streamUrl}`,
    };
  }

  public async fetchAuthenticatedMarketplaceMediaBlobUrl(
    session: ActiveFarmerSession,
    listingId: string,
    mediaId: string,
    signal?: AbortSignal
  ): Promise<string> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/media/${mediaId}/content`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
        signal,
      }
    );
    if (!res.ok) {
      await parseApiResponse<never>(res);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  public async deleteMarketplaceListingMedia(
    session: ActiveFarmerSession,
    listingId: string,
    mediaId: string,
    reason?: string
  ): Promise<DeleteMarketplaceMediaResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/listings/${listingId}/media/${mediaId}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<DeleteMarketplaceMediaResponseDto>(res);
  }

  public async searchMarketplaceDiscoveryListings(
    session: ActiveFarmerSession,
    query?: MarketplaceDiscoveryQueryDto
  ): Promise<MarketplaceDiscoveryResponseDto> {
    const params = new URLSearchParams();
    if (query?.search) params.set('search', query.search);
    if (query?.cropName) params.set('cropName', query.cropName);
    if (query?.qualityGrade) params.set('qualityGrade', query.qualityGrade);
    if (query?.location) params.set('location', query.location);
    if (query?.unit) params.set('unit', query.unit);
    if (query?.minPriceInr !== undefined)
      params.set('minPriceInr', String(query.minPriceInr));
    if (query?.maxPriceInr !== undefined)
      params.set('maxPriceInr', String(query.maxPriceInr));
    if (query?.availableOnDate)
      params.set('availableOnDate', query.availableOnDate);
    if (query?.limit !== undefined) params.set('limit', String(query.limit));
    if (query?.offset !== undefined) params.set('offset', String(query.offset));
    const queryStr = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/discovery/listings${queryStr}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<MarketplaceDiscoveryResponseDto>(res);
  }

  // ==========================================================================
  // GC-08: BUYER REGISTRATION, MARKETPLACE DISCOVERY, FAVOURITES & ENQUIRIES
  // ==========================================================================
  public async requestBuyerOtp(
    dto: RequestBuyerOtpDto
  ): Promise<RequestBuyerOtpResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/auth/otp/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': dto.preferredLocale ?? 'en',
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<RequestBuyerOtpResponseDto>(res);
  }

  public async registerOrSignInBuyerWithOtp(
    dto: RegisterBuyerWithOtpDto
  ): Promise<BuyerRegistrationSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': dto.preferredLocale ?? 'en',
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<BuyerRegistrationSessionResponseDto>(res);
  }

  public async enableBuyerAccount(
    session: ActiveFarmerSession,
    dto: CreateBuyerProfileRequestDto
  ): Promise<BuyerRegistrationSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/profiles/enable`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<BuyerRegistrationSessionResponseDto>(res);
  }

  public async switchToFarmerMode(
    session: ActiveFarmerSession,
    dto: SwitchToFarmerModeRequestDto = {}
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/mode/switch-to-farmer`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async getBuyerAccountOverview(
    session: ActiveFarmerSession
  ): Promise<BuyerAccountOverviewResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/profiles`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<BuyerAccountOverviewResponseDto>(res);
    return {
      ...data,
      profiles: Array.isArray(data?.profiles) ? data.profiles : [],
      farmerWorkspaces: Array.isArray(data?.farmerWorkspaces)
        ? data.farmerWorkspaces
        : [],
    };
  }

  public async createAdditionalBuyerProfile(
    session: ActiveFarmerSession,
    dto: CreateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/profiles`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<BuyerProfileResponseDto>(res);
  }

  public async updateBuyerProfile(
    session: ActiveFarmerSession,
    profileId: string,
    dto: UpdateBuyerProfileRequestDto
  ): Promise<BuyerProfileResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/profiles/${profileId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<BuyerProfileResponseDto>(res);
  }

  public async setDefaultBuyerProfile(
    session: ActiveFarmerSession,
    profileId: string
  ): Promise<BuyerProfileResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/profiles/${profileId}/set-default`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<BuyerProfileResponseDto>(res);
  }

  public async deactivateBuyerProfile(
    session: ActiveFarmerSession,
    profileId: string,
    dto: DeactivateBuyerProfileRequestDto = {}
  ): Promise<BuyerProfileResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/profiles/${profileId}/deactivate`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<BuyerProfileResponseDto>(res);
  }

  public async getBuyerMarketplaceHome(
    session: ActiveFarmerSession,
    buyerProfileId?: string
  ): Promise<BuyerMarketplaceHomeResponseDto> {
    const q = buyerProfileId
      ? `?buyerProfileId=${encodeURIComponent(buyerProfileId)}`
      : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/marketplace/home${q}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<BuyerMarketplaceHomeResponseDto>(res);
    return {
      ...data,
      categories: Array.isArray(data?.categories) ? data.categories : [],
      recentlyPublished: Array.isArray(data?.recentlyPublished)
        ? data.recentlyPublished
        : [],
      nearBuyerLocation: Array.isArray(data?.nearBuyerLocation)
        ? data.nearBuyerLocation
        : [],
      verifiedListings: Array.isArray(data?.verifiedListings)
        ? data.verifiedListings
        : [],
    };
  }

  public async searchBuyerDiscoveryListings(
    session: ActiveFarmerSession,
    query: BuyerDiscoveryQueryDto = {}
  ): Promise<BuyerDiscoveryResponseDto> {
    const params = new URLSearchParams();
    if (query.search) params.set('search', query.search);
    if (query.cropName) params.set('cropName', query.cropName);
    if (query.variety) params.set('variety', query.variety);
    if (query.category) params.set('category', query.category);
    if (query.qualityGrade) params.set('qualityGrade', query.qualityGrade);
    if (query.state) params.set('state', query.state);
    if (query.district) params.set('district', query.district);
    if (query.taluka) params.set('taluka', query.taluka);
    if (query.location) params.set('location', query.location);
    if (query.unit) params.set('unit', query.unit);
    if (query.minAvailableKg !== undefined)
      params.set('minAvailableKg', String(query.minAvailableKg));
    if (query.maxMinOrderKg !== undefined)
      params.set('maxMinOrderKg', String(query.maxMinOrderKg));
    if (query.minPriceInr !== undefined)
      params.set('minPriceInr', String(query.minPriceInr));
    if (query.maxPriceInr !== undefined)
      params.set('maxPriceInr', String(query.maxPriceInr));
    if (query.priceUnit) params.set('priceUnit', query.priceUnit);
    if (query.availableOnDate)
      params.set('availableOnDate', query.availableOnDate);
    if (query.publishedSinceDays !== undefined)
      params.set('publishedSinceDays', String(query.publishedSinceDays));
    if (query.verifiedOnly) params.set('verifiedOnly', 'true');
    if (query.sortBy) params.set('sortBy', query.sortBy);
    if (query.buyerProfileId)
      params.set('buyerProfileId', query.buyerProfileId);
    if (query.limit !== undefined) params.set('limit', String(query.limit));
    if (query.offset !== undefined) params.set('offset', String(query.offset));
    const q = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/marketplace/listings${q}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<BuyerDiscoveryResponseDto>(res);
    return {
      ...data,
      items: Array.isArray(data?.items) ? data.items : [],
    };
  }

  public async getBuyerListingDetail(
    session: ActiveFarmerSession,
    listingId: string,
    buyerProfileId?: string
  ): Promise<BuyerListingDetailResponseDto> {
    const q = buyerProfileId
      ? `?buyerProfileId=${encodeURIComponent(buyerProfileId)}`
      : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/marketplace/listings/${listingId}${q}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<BuyerListingDetailResponseDto>(res);
    return {
      ...data,
      media: Array.isArray(data?.media) ? data.media : [],
    };
  }

  public async mintBuyerMediaPlaybackToken(
    session: ActiveFarmerSession,
    listingId: string,
    mediaId: string
  ): Promise<BuyerMediaPlaybackTokenResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/marketplace/listings/${listingId}/media/${mediaId}/playback-token`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<BuyerMediaPlaybackTokenResponseDto>(res);
  }

  public async fetchBuyerListingMediaBlobUrl(
    session: ActiveFarmerSession,
    listingId: string,
    mediaId: string
  ): Promise<string> {
    const tokenRes = await this.mintBuyerMediaPlaybackToken(
      session,
      listingId,
      mediaId
    );
    const mediaRes = await fetch(`${this.baseUrl}${tokenRes.contentUrl}`, {
      method: 'GET',
      headers: { 'x-locale': session.locale ?? 'en' },
    });
    if (!mediaRes.ok) {
      throw new FarmerApiClientError({
        status: mediaRes.status,
        errorCode: 'ERR_BUYER_MEDIA_LOAD_FAILED',
        title: 'Could not load media',
        farmerFriendlyMessage: 'Unable to load this produce photo or video.',
      });
    }
    const blob = await mediaRes.blob();
    return URL.createObjectURL(blob);
  }

  public async listBuyerSavedListings(
    session: ActiveFarmerSession,
    buyerProfileId?: string
  ): Promise<readonly BuyerSavedListingItemDto[]> {
    const q = buyerProfileId
      ? `?buyerProfileId=${encodeURIComponent(buyerProfileId)}`
      : '';
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/saved-listings${q}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<{
      items?: readonly BuyerSavedListingItemDto[];
    }>(res);
    return Array.isArray(data?.items) ? data.items : [];
  }

  public async saveBuyerListing(
    session: ActiveFarmerSession,
    dto: SaveBuyerListingRequestDto
  ): Promise<{ readonly saved: true; readonly alreadySaved: boolean }> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/saved-listings`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse(res);
  }

  public async removeBuyerSavedListing(
    session: ActiveFarmerSession,
    listingId: string,
    buyerProfileId?: string
  ): Promise<{ readonly removed: true }> {
    const q = buyerProfileId
      ? `?buyerProfileId=${encodeURIComponent(buyerProfileId)}`
      : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/saved-listings/${listingId}${q}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res);
  }

  public async submitBuyerEnquiry(
    session: ActiveFarmerSession,
    dto: SubmitEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/enquiries`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceEnquiryDetailDto>(res);
  }

  public async listBuyerEnquiries(
    session: ActiveFarmerSession,
    filters?: {
      buyerProfileId?: string;
      status?: MarketplaceEnquiryStatus | 'ALL';
    }
  ): Promise<EnquiryListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.buyerProfileId)
      params.set('buyerProfileId', filters.buyerProfileId);
    if (filters?.status) params.set('status', filters.status);
    const q = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(`${this.baseUrl}/api/v1/buyer/enquiries${q}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<EnquiryListResponseDto>(res);
    return {
      ...data,
      items: Array.isArray(data?.items) ? data.items : [],
    };
  }

  public async cancelBuyerEnquiry(
    session: ActiveFarmerSession,
    enquiryId: string,
    dto: CancelEnquiryRequestDto = {}
  ): Promise<MarketplaceEnquiryDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/buyer/enquiries/${enquiryId}/cancel`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceEnquiryDetailDto>(res);
  }

  public async listFarmerIncomingEnquiries(
    session: ActiveFarmerSession,
    filters?: { status?: MarketplaceEnquiryStatus | 'ALL'; listingId?: string }
  ): Promise<EnquiryListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.listingId) params.set('listingId', filters.listingId);
    const q = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/enquiries/incoming${q}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<EnquiryListResponseDto>(res);
    return {
      ...data,
      items: Array.isArray(data?.items) ? data.items : [],
    };
  }

  public async getFarmerIncomingEnquiryDetail(
    session: ActiveFarmerSession,
    enquiryId: string
  ): Promise<MarketplaceEnquiryDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/enquiries/incoming/${enquiryId}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<MarketplaceEnquiryDetailDto>(res);
  }

  public async respondToIncomingEnquiry(
    session: ActiveFarmerSession,
    enquiryId: string,
    dto: RespondEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/enquiries/incoming/${enquiryId}/respond`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceEnquiryDetailDto>(res);
  }

  public async declineIncomingEnquiry(
    session: ActiveFarmerSession,
    enquiryId: string,
    dto: DeclineEnquiryRequestDto
  ): Promise<MarketplaceEnquiryDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/marketplace/enquiries/incoming/${enquiryId}/decline`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceEnquiryDetailDto>(res);
  }

  public async listNotifications(
    session: ActiveFarmerSession,
    filters?: ListNotificationsQueryDto
  ): Promise<EnhancedNotificationsListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.priority) params.set('priority', filters.priority);
    if (typeof filters?.isRead === 'boolean') {
      params.set('isRead', String(filters.isRead));
    }
    if (filters?.includeArchived) params.set('includeArchived', 'true');
    if (filters?.search && filters.search.trim()) {
      params.set('search', filters.search.trim());
    }
    if (filters?.limit !== undefined) params.set('limit', String(filters.limit));
    if (filters?.offset !== undefined) params.set('offset', String(filters.offset));
    if (filters?.adminScopeAllTenantUsers) {
      params.set('adminScopeAllTenantUsers', 'true');
    }
    const queryStr = params.toString() ? `?${params.toString()}` : '';
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/notifications${queryStr}`,
      this.buildHeaders(session),
      session.locale
    );
    const data = await parseApiResponse<EnhancedNotificationsListResponseDto>(
      res,
      session.locale
    );
    return {
      ...data,
      items: Array.isArray(data?.items) ? data.items : [],
      unreadCount: typeof data?.unreadCount === 'number' ? data.unreadCount : 0,
      totalCount: typeof data?.totalCount === 'number' ? data.totalCount : 0,
      overdueRemindersCount:
        typeof data?.overdueRemindersCount === 'number'
          ? data.overdueRemindersCount
          : 0,
      unreadByCategory: data?.unreadByCategory ?? {},
      serverTimeIso: data?.serverTimeIso ?? new Date().toISOString(),
    };
  }

  public async getNotificationById(
    session: ActiveFarmerSession,
    notificationId: string
  ): Promise<InAppNotificationDto> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/notifications/${notificationId}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<InAppNotificationDto>(res, session.locale);
  }

  public async markNotificationRead(
    session: ActiveFarmerSession,
    notificationId: string
  ): Promise<{ readonly read: true }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/notifications/${notificationId}/read`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res, session.locale);
  }

  public async markAllNotificationsRead(
    session: ActiveFarmerSession,
    category?: NotificationCategory
  ): Promise<{ readonly markedCount: number }> {
    const res = await fetch(`${this.baseUrl}/api/v1/notifications/read-all`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(category ? { category } : {}),
    });
    return parseApiResponse(res, session.locale);
  }

  // ==========================================================================
  // GC-19: NOTIFICATION PREFERENCES, PWA DEVICES, FPO ANNOUNCEMENTS & REMINDERS
  // ==========================================================================
  public async getNotificationPreferences(
    session: ActiveFarmerSession
  ): Promise<UserNotificationPreferencesDto> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/notifications/preferences`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<UserNotificationPreferencesDto>(res, session.locale);
  }

  public async updateNotificationPreferences(
    session: ActiveFarmerSession,
    dto: UpdateNotificationPreferencesRequestDto
  ): Promise<UserNotificationPreferencesDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/notifications/preferences`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<UserNotificationPreferencesDto>(res, session.locale);
  }

  public async listNotificationDeviceSubscriptions(
    session: ActiveFarmerSession
  ): Promise<readonly DeviceSubscriptionDto[]> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/notifications/device-subscriptions`,
      this.buildHeaders(session),
      session.locale
    );
    const data = await parseApiResponse<
      readonly DeviceSubscriptionDto[] | { readonly items?: readonly DeviceSubscriptionDto[] }
    >(res, session.locale);
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object' && 'items' in data && Array.isArray(data.items)) {
      return data.items;
    }
    return [];
  }

  public async registerNotificationDeviceSubscription(
    session: ActiveFarmerSession,
    dto: RegisterDeviceSubscriptionRequestDto
  ): Promise<DeviceSubscriptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/notifications/device-subscriptions`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DeviceSubscriptionDto>(res, session.locale);
  }

  public async revokeNotificationDeviceSubscription(
    session: ActiveFarmerSession,
    subscriptionId: string
  ): Promise<{ readonly revoked: true }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/notifications/device-subscriptions/${subscriptionId}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{ readonly revoked: true }>(res, session.locale);
  }

  public async broadcastFpoAnnouncement(
    session: ActiveFarmerSession,
    dto: BroadcastFpoAnnouncementRequestDto
  ): Promise<BroadcastFpoAnnouncementResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/notifications/announcements`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<BroadcastFpoAnnouncementResponseDto>(
      res,
      session.locale
    );
  }

  public async listReminders(
    session: ActiveFarmerSession,
    filters?: {
      readonly status?: string;
      readonly category?: NotificationCategory;
      readonly farmId?: string;
      readonly overdueOnly?: boolean;
      readonly dateFrom?: string;
      readonly dateTo?: string;
    }
  ): Promise<RemindersListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.overdueOnly) params.set('overdueOnly', 'true');
    if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.set('dateTo', filters.dateTo);
    const queryStr = params.toString() ? `?${params.toString()}` : '';
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/reminders${queryStr}`,
      this.buildHeaders(session),
      session.locale
    );
    const data = await parseApiResponse<RemindersListResponseDto>(
      res,
      session.locale
    );
    return {
      ...data,
      items: Array.isArray(data?.items) ? data.items : [],
    };
  }

  public async createReminder(
    session: ActiveFarmerSession,
    dto: CreateReminderScheduleRequestDto
  ): Promise<ReminderMutationResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/reminders`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ReminderMutationResponseDto>(res, session.locale);
  }

  public async updateReminder(
    session: ActiveFarmerSession,
    reminderId: string,
    dto: UpdateReminderScheduleRequestDto
  ): Promise<ReminderScheduleDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/reminders/${reminderId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ReminderScheduleDto>(res, session.locale);
  }

  public async deleteReminder(
    session: ActiveFarmerSession,
    reminderId: string
  ): Promise<{ readonly deleted: true }> {
    const res = await fetch(`${this.baseUrl}/api/v1/reminders/${reminderId}`, {
      method: 'DELETE',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{ readonly deleted: true }>(res, session.locale);
  }

  public async snoozeReminder(
    session: ActiveFarmerSession,
    reminderId: string,
    dto: SnoozeReminderRequestDto
  ): Promise<ReminderScheduleDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/reminders/${reminderId}/snooze`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReminderScheduleDto>(res, session.locale);
  }

  public async completeReminder(
    session: ActiveFarmerSession,
    reminderId: string,
    dto: CompleteReminderRequestDto = {}
  ): Promise<ReminderMutationResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/reminders/${reminderId}/complete`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReminderMutationResponseDto>(res, session.locale);
  }

  public async syncOfflineReminderOperations(
    session: ActiveFarmerSession,
    dto: OfflineSyncRequestDto
  ): Promise<OfflineSyncResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/reminders/offline-sync`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<OfflineSyncResponseDto>(res, session.locale);
  }

  // ==========================================================================
  // GC-20: WEATHER & CLIMATE INTELLIGENCE API METHODS
  // ==========================================================================
  private buildWeatherQueryString(
    query?: GetWeatherQueryDto & {
      readonly startDate?: string;
      readonly endDate?: string;
    }
  ): string {
    if (!query) return '';
    const params = new URLSearchParams();
    if (query.farmId) params.set('farmId', query.farmId);
    if (query.plotId) params.set('plotId', query.plotId);
    if (query.useManualLocation) params.set('useManualLocation', 'true');
    if (query.forceRefresh) params.set('forceRefresh', 'true');
    if (query.includeHistorical) params.set('includeHistorical', 'true');
    if (query.startDate) params.set('startDate', query.startDate);
    if (query.endDate) params.set('endDate', query.endDate);
    const str = params.toString();
    return str ? `?${str}` : '';
  }

  public async getWeatherDashboard(
    session: ActiveFarmerSession,
    query?: GetWeatherQueryDto
  ): Promise<WeatherDashboardResponseDto> {
    const qs = this.buildWeatherQueryString(query);
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/weather/dashboard${qs}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<WeatherDashboardResponseDto>(res, session.locale);
  }

  public async getHistoricalWeather(
    session: ActiveFarmerSession,
    query?: GetWeatherQueryDto & {
      readonly startDate?: string;
      readonly endDate?: string;
    }
  ): Promise<{
    readonly location: ResolvedFarmWeatherLocationDto;
    readonly entitlement: WeatherEntitlementSummaryDto;
    readonly historical: HistoricalWeatherComparisonDto;
  }> {
    const qs = this.buildWeatherQueryString(query);
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/weather/historical${qs}`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<{
      readonly location: ResolvedFarmWeatherLocationDto;
      readonly entitlement: WeatherEntitlementSummaryDto;
      readonly historical: HistoricalWeatherComparisonDto;
    }>(res, session.locale);
  }

  public async getWeatherPreferences(
    session: ActiveFarmerSession
  ): Promise<WeatherLocationPreferenceDto> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/weather/preferences`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<WeatherLocationPreferenceDto>(res, session.locale);
  }

  public async updateWeatherPreferences(
    session: ActiveFarmerSession,
    dto: UpdateWeatherPreferencesRequestDto
  ): Promise<WeatherLocationPreferenceDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/weather/preferences`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<WeatherLocationPreferenceDto>(res, session.locale);
  }

  public async listWeatherProviders(
    session: ActiveFarmerSession
  ): Promise<readonly WeatherProviderInfoDto[]> {
    const res = await this.fetchReadOnlyWithRetry(
      `${this.baseUrl}/api/v1/weather/providers`,
      this.buildHeaders(session),
      session.locale
    );
    return parseApiResponse<readonly WeatherProviderInfoDto[]>(
      res,
      session.locale
    );
  }

  // ==========================================================================
  // GC-09: RFQ, QUOTATIONS, NEGOTIATION & ORDER MANAGEMENT API METHODS
  // ==========================================================================
  public async createRfq(
    session: ActiveFarmerSession,
    dto: CreateRfqRequestDto
  ): Promise<MarketplaceRfqDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/rfqs`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceRfqDetailDto>(res);
  }

  public async listRfqs(
    session: ActiveFarmerSession,
    filters?: {
      role?: 'BUYER' | 'FARMER';
      buyerProfileId?: string;
      status?: RfqStatus | 'ALL';
      search?: string;
      includeArchived?: boolean;
    }
  ): Promise<RfqListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.role) params.set('role', filters.role);
    if (filters?.buyerProfileId) params.set('buyerProfileId', filters.buyerProfileId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.includeArchived) params.set('includeArchived', 'true');
    const q = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/rfqs${q}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<RfqListResponseDto>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async getRfqDetail(
    session: ActiveFarmerSession,
    rfqId: string
  ): Promise<MarketplaceRfqDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/rfqs/${rfqId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<MarketplaceRfqDetailDto>(res);
  }

  public async submitDraftRfq(
    session: ActiveFarmerSession,
    rfqId: string
  ): Promise<MarketplaceRfqDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/rfqs/${rfqId}/submit`, {
      method: 'POST',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<MarketplaceRfqDetailDto>(res);
  }

  public async deleteDraftRfq(
    session: ActiveFarmerSession,
    rfqId: string
  ): Promise<{ readonly deleted: true; readonly rfqId: string }> {
    const res = await fetch(`${this.baseUrl}/api/v1/rfqs/${rfqId}`, {
      method: 'DELETE',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async cancelRfq(
    session: ActiveFarmerSession,
    rfqId: string,
    dto: CancelRfqRequestDto
  ): Promise<MarketplaceRfqDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/rfqs/${rfqId}/cancel`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceRfqDetailDto>(res);
  }

  public async createQuotation(
    session: ActiveFarmerSession,
    dto: CreateQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/quotations`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async listQuotations(
    session: ActiveFarmerSession,
    filters?: {
      role?: 'BUYER' | 'FARMER';
      buyerProfileId?: string;
      status?: QuotationStatus | 'ALL';
      rfqId?: string;
      search?: string;
    }
  ): Promise<QuotationListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.role) params.set('role', filters.role);
    if (filters?.buyerProfileId) params.set('buyerProfileId', filters.buyerProfileId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.rfqId) params.set('rfqId', filters.rfqId);
    if (filters?.search) params.set('search', filters.search);
    const q = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/quotations${q}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<QuotationListResponseDto>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async getQuotationDetail(
    session: ActiveFarmerSession,
    quotationId: string
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/quotations/${quotationId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async sendDraftQuotation(
    session: ActiveFarmerSession,
    quotationId: string
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/quotations/${quotationId}/send`, {
      method: 'POST',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async reviseQuotation(
    session: ActiveFarmerSession,
    quotationId: string,
    dto: ReviseOrCounterQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/quotations/${quotationId}/revise`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async submitCounteroffer(
    session: ActiveFarmerSession,
    quotationId: string,
    dto: ReviseOrCounterQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/quotations/${quotationId}/counteroffer`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async withdrawQuotation(
    session: ActiveFarmerSession,
    quotationId: string,
    dto: RejectOrWithdrawQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/quotations/${quotationId}/withdraw`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async rejectQuotation(
    session: ActiveFarmerSession,
    quotationId: string,
    dto: RejectOrWithdrawQuotationRequestDto
  ): Promise<MarketplaceQuotationDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/quotations/${quotationId}/reject`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceQuotationDetailDto>(res);
  }

  public async acceptQuotationAndCreateOrder(
    session: ActiveFarmerSession,
    quotationId: string,
    dto: AcceptQuotationRequestDto = {}
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/quotations/${quotationId}/accept`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async listOrders(
    session: ActiveFarmerSession,
    filters?: {
      role?: 'BUYER' | 'FARMER';
      buyerProfileId?: string;
      status?: MarketplaceOrderStatus | 'ALL' | 'ACTIVE';
      search?: string;
      fromDate?: string;
      toDate?: string;
      includeArchived?: boolean;
    }
  ): Promise<OrderListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.role) params.set('role', filters.role);
    if (filters?.buyerProfileId) params.set('buyerProfileId', filters.buyerProfileId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.fromDate) params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params.set('toDate', filters.toDate);
    if (filters?.includeArchived) params.set('includeArchived', 'true');
    const q = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/orders${q}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<OrderListResponseDto>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async getOrderDetail(
    session: ActiveFarmerSession,
    orderId: string
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders/${orderId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async confirmOrder(
    session: ActiveFarmerSession,
    orderId: string,
    dto: ConfirmOrderRequestDto = {}
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders/${orderId}/confirm`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async rejectOrder(
    session: ActiveFarmerSession,
    orderId: string,
    dto: RejectOrderRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders/${orderId}/reject`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async advanceOrderStatus(
    session: ActiveFarmerSession,
    orderId: string,
    dto: AdvanceOrderStatusRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders/${orderId}/status`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async requestOrExecuteOrderCancellation(
    session: ActiveFarmerSession,
    orderId: string,
    dto: RequestOrderCancellationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/orders/${orderId}/cancellations`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async decideOrderCancellationRequest(
    session: ActiveFarmerSession,
    orderId: string,
    requestId: string,
    dto: DecideOrderCancellationRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/orders/${orderId}/cancellations/${requestId}/decide`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async raiseOrResolveDispute(
    session: ActiveFarmerSession,
    orderId: string,
    dto: RaiseOrResolveOrderDisputeRequestDto
  ): Promise<MarketplaceOrderDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders/${orderId}/dispute`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<MarketplaceOrderDetailDto>(res);
  }

  public async archiveOrderForView(
    session: ActiveFarmerSession,
    orderId: string
  ): Promise<{ readonly archived: true; readonly orderId: string }> {
    const res = await fetch(`${this.baseUrl}/api/v1/orders/${orderId}/archive`, {
      method: 'POST',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async getCommerceDashboardSummary(
    session: ActiveFarmerSession,
    role: 'BUYER' | 'FARMER',
    buyerProfileId?: string
  ): Promise<CommerceDashboardSummaryDto> {
    const params = new URLSearchParams({ role });
    if (buyerProfileId) params.set('buyerProfileId', buyerProfileId);
    const res = await fetch(
      `${this.baseUrl}/api/v1/commerce/dashboard?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<CommerceDashboardSummaryDto>(res);
  }

  public async getListingInventorySummary(
    session: ActiveFarmerSession,
    listingId: string
  ): Promise<ProduceLotInventorySummaryDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/commerce/inventory/${listingId}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<ProduceLotInventorySummaryDto>(res);
  }

  // ==========================================================================
  // GC-10: PAYMENT MANAGEMENT, COMMISSIONS, FARMER SETTLEMENTS & REFUNDS
  // ==========================================================================
  public async initiatePayment(
    session: ActiveFarmerSession,
    dto: InitiatePaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/payments`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async listPayments(
    session: ActiveFarmerSession,
    filters?: {
      readonly role?: 'BUYER' | 'FARMER' | 'ADMIN';
      readonly orderId?: string;
      readonly status?: string;
    }
  ): Promise<PaymentListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.role) params.set('role', filters.role);
    if (filters?.orderId) params.set('orderId', filters.orderId);
    if (filters?.status) params.set('status', filters.status);
    const qs = params.toString();
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments${qs ? `?${qs}` : ''}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<PaymentListResponseDto>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async getPaymentDetail(
    session: ActiveFarmerSession,
    paymentId: string
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/payments/${paymentId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async confirmPayment(
    session: ActiveFarmerSession,
    paymentId: string,
    dto: ConfirmPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${paymentId}/confirm`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async failPayment(
    session: ActiveFarmerSession,
    paymentId: string,
    dto: FailPaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${paymentId}/fail`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async reconcilePayment(
    session: ActiveFarmerSession,
    paymentId: string,
    dto: ReconcilePaymentRequestDto
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${paymentId}/reconcile`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async listCommissionEntries(
    session: ActiveFarmerSession
  ): Promise<{ readonly items: readonly CommissionEntryDto[]; readonly totalCount: number }> {
    const res = await fetch(`${this.baseUrl}/api/v1/commissions`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<{
      readonly items: readonly CommissionEntryDto[];
      readonly totalCount: number;
    }>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async listCommissionPolicies(
    session: ActiveFarmerSession,
    includeInactive = true
  ): Promise<{ readonly items: readonly CommissionPolicyDto[]; readonly totalCount: number }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/commissions/policies?includeInactive=${includeInactive ? 'true' : 'false'}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<{
      readonly items: readonly CommissionPolicyDto[];
      readonly totalCount: number;
    }>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async createCommissionPolicy(
    session: ActiveFarmerSession,
    dto: UpsertCommissionPolicyRequestDto
  ): Promise<CommissionPolicyDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/commissions/policies`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<CommissionPolicyDto>(res);
  }

  public async updateCommissionPolicy(
    session: ActiveFarmerSession,
    policyId: string,
    dto: Partial<UpsertCommissionPolicyRequestDto>
  ): Promise<CommissionPolicyDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/commissions/policies/${policyId}`,
      {
        method: 'PUT',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CommissionPolicyDto>(res);
  }

  public async getOrderCommission(
    session: ActiveFarmerSession,
    orderId: string
  ): Promise<CommissionEntryDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/orders/${orderId}/commission`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<CommissionEntryDto>(res);
  }

  public async upsertFarmerPayoutAccount(
    session: ActiveFarmerSession,
    dto: UpsertFarmerPayoutAccountRequestDto
  ): Promise<FarmerPayoutAccountDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farmer/payout-accounts`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmerPayoutAccountDto>(res);
  }

  public async listFarmerPayoutAccounts(
    session: ActiveFarmerSession,
    asAdmin = false
  ): Promise<{ readonly items: readonly FarmerPayoutAccountDto[]; readonly totalCount: number }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/payout-accounts${asAdmin ? '?role=ADMIN' : ''}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<{
      readonly items: readonly FarmerPayoutAccountDto[];
      readonly totalCount: number;
    }>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async verifyFarmerPayoutAccount(
    session: ActiveFarmerSession,
    accountId: string,
    dto: VerifyFarmerPayoutAccountRequestDto
  ): Promise<FarmerPayoutAccountDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/payout-accounts/${accountId}/verify`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmerPayoutAccountDto>(res);
  }

  public async listFarmerPayables(
    session: ActiveFarmerSession,
    filters?: { readonly asAdmin?: boolean; readonly status?: string }
  ): Promise<{ readonly items: readonly FarmerPayableDto[]; readonly totalCount: number }> {
    const params = new URLSearchParams();
    if (filters?.asAdmin) params.set('role', 'ADMIN');
    if (filters?.status) params.set('status', filters.status);
    const qs = params.toString();
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/payables${qs ? `?${qs}` : ''}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<{
      readonly items: readonly FarmerPayableDto[];
      readonly totalCount: number;
    }>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async togglePayableHold(
    session: ActiveFarmerSession,
    payableId: string,
    dto: TogglePayableHoldRequestDto
  ): Promise<FarmerPayableDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/payables/${payableId}/hold`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmerPayableDto>(res);
  }

  public async listFarmerSettlements(
    session: ActiveFarmerSession,
    filters?: { readonly asAdmin?: boolean; readonly status?: string }
  ): Promise<{ readonly items: readonly SettlementBatchDetailDto[]; readonly totalCount: number }> {
    const params = new URLSearchParams();
    if (filters?.asAdmin) params.set('role', 'ADMIN');
    if (filters?.status) params.set('status', filters.status);
    const qs = params.toString();
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/settlements${qs ? `?${qs}` : ''}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<{
      readonly items: readonly SettlementBatchDetailDto[];
      readonly totalCount: number;
    }>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async getSettlementDetail(
    session: ActiveFarmerSession,
    settlementId: string
  ): Promise<SettlementBatchDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/settlements/${settlementId}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<SettlementBatchDetailDto>(res);
  }

  public async createSettlementBatch(
    session: ActiveFarmerSession,
    dto: CreateSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/settlements/batches`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<SettlementBatchDetailDto>(res);
  }

  public async approveSettlementBatch(
    session: ActiveFarmerSession,
    settlementId: string,
    dto: ApproveSettlementBatchRequestDto = {}
  ): Promise<SettlementBatchDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/settlements/${settlementId}/approve`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<SettlementBatchDetailDto>(res);
  }

  public async processSettlementBatch(
    session: ActiveFarmerSession,
    settlementId: string,
    dto: ProcessSettlementBatchRequestDto
  ): Promise<SettlementBatchDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/settlements/${settlementId}/process`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<SettlementBatchDetailDto>(res);
  }

  public async createRefundRequest(
    session: ActiveFarmerSession,
    orderId: string,
    dto: CreateRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/orders/${orderId}/refunds`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<RefundRequestDetailDto>(res);
  }

  public async listRefunds(
    session: ActiveFarmerSession,
    filters?: {
      readonly role?: 'BUYER' | 'FARMER' | 'ADMIN';
      readonly status?: string;
    }
  ): Promise<{ readonly items: readonly RefundRequestDetailDto[]; readonly totalCount: number }> {
    const params = new URLSearchParams();
    if (filters?.role) params.set('role', filters.role);
    if (filters?.status) params.set('status', filters.status);
    const qs = params.toString();
    const res = await fetch(
      `${this.baseUrl}/api/v1/refunds${qs ? `?${qs}` : ''}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    const data = await parseApiResponse<{
      readonly items: readonly RefundRequestDetailDto[];
      readonly totalCount: number;
    }>(res);
    return { ...data, items: Array.isArray(data?.items) ? data.items : [] };
  }

  public async getRefundDetail(
    session: ActiveFarmerSession,
    refundId: string
  ): Promise<RefundRequestDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/refunds/${refundId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<RefundRequestDetailDto>(res);
  }

  public async approveRefundRequest(
    session: ActiveFarmerSession,
    refundId: string,
    dto: ApproveRefundRequestDto = {}
  ): Promise<RefundRequestDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/refunds/${refundId}/approve`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<RefundRequestDetailDto>(res);
  }

  public async rejectRefundRequest(
    session: ActiveFarmerSession,
    refundId: string,
    dto: RejectRefundRequestDto
  ): Promise<RefundRequestDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/refunds/${refundId}/reject`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<RefundRequestDetailDto>(res);
  }

  public async completeRefundRequest(
    session: ActiveFarmerSession,
    refundId: string,
    dto: CompleteRefundRequestDto = {}
  ): Promise<RefundRequestDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/refunds/${refundId}/complete`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<RefundRequestDetailDto>(res);
  }

  public async getAdminFinanceDashboard(
    session: ActiveFarmerSession
  ): Promise<AdminFinanceDashboardDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/finance/dashboard`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<AdminFinanceDashboardDto>(res);
  }

  public async getFarmerFinanceDashboard(
    session: ActiveFarmerSession
  ): Promise<FarmerFinanceDashboardDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farmer/finance/dashboard`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FarmerFinanceDashboardDto>(res);
  }

  public async getBuyerFinanceDashboard(
    session: ActiveFarmerSession
  ): Promise<BuyerFinanceDashboardDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/finance/dashboard`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<BuyerFinanceDashboardDto>(res);
  }

  // ==========================================================================
  // GC-11: LOGISTICS, DISPATCH, DELIVERY & PROOF OF FULFILMENT
  // ==========================================================================
  public async requestTransporterOtp(
    dto: RequestTransporterOtpDto,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<RequestTransporterOtpResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/transporter/auth/otp/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': locale,
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<RequestTransporterOtpResponseDto>(res);
  }

  public async registerOrSignInTransporter(
    dto: RegisterTransporterWithOtpDto,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<TransporterRegistrationSessionResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/transporter/auth/otp/register-or-login`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-locale': locale,
        },
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<TransporterRegistrationSessionResponseDto>(res);
  }

  public async getMyTransporterProfile(
    session: ActiveFarmerSession
  ): Promise<TransporterProfileDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/transporter/profile`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<TransporterProfileDto>(res);
  }

  public async updateMyTransporterProfile(
    session: ActiveFarmerSession,
    dto: UpdateTransporterProfileDto
  ): Promise<TransporterProfileDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/transporter/profile`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<TransporterProfileDto>(res);
  }

  public async upsertTransporterVehicle(
    session: ActiveFarmerSession,
    dto: UpsertTransporterVehicleDto
  ): Promise<TransporterVehicleDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/transporter/vehicles`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<TransporterVehicleDto>(res);
  }

  public async listVerifiedTransporters(
    session: ActiveFarmerSession,
    filters?: { readonly region?: string; readonly vehicleType?: string }
  ): Promise<{ readonly items: readonly VerifiedTransporterDirectoryItemDto[] }> {
    const params = new URLSearchParams();
    if (filters?.region) params.set('region', filters.region);
    if (filters?.vehicleType) params.set('vehicleType', filters.vehicleType);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/transporters/verified${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      readonly items: readonly VerifiedTransporterDirectoryItemDto[];
    }>(res);
  }

  public async verifyTransporterAsAdmin(
    session: ActiveFarmerSession,
    transporterProfileId: string,
    dto: VerifyTransporterDto
  ): Promise<TransporterProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/logistics/transporters/${encodeURIComponent(transporterProfileId)}/verify`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<TransporterProfileDto>(res);
  }

  public async createShipment(
    session: ActiveFarmerSession,
    dto: CreateShipmentRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/logistics/shipments`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async listShipments(
    session: ActiveFarmerSession,
    filters?: {
      readonly orderId?: string;
      readonly status?: string;
      readonly includeArchived?: boolean;
    }
  ): Promise<ShipmentListResponseDto> {
    const params = new URLSearchParams();
    if (filters?.orderId) params.set('orderId', filters.orderId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.includeArchived) params.set('includeArchived', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/logistics/shipments${qs}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<ShipmentListResponseDto>(res);
  }

  public async getShipmentDetail(
    session: ActiveFarmerSession,
    shipmentId: string
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async assignTransporter(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: AssignTransporterRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/assign`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async cancelOrReplaceAssignment(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: CancelOrReplaceAssignmentRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/assignment/cancel-or-replace`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async cancelShipment(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: CancelShipmentRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/cancel`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async schedulePickup(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: SchedulePickupRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/schedule-pickup`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async markReadyForPickup(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: MarkReadyForPickupRequestDto = { generatePickupOtp: true }
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/ready-for-pickup`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async transporterAcceptPickup(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: TransporterAcceptPickupRequestDto = {}
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/transporter-accept`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async confirmPickupHandover(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: ConfirmPickupHandoverRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/confirm-pickup`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async updateTransitStatus(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: UpdateShipmentTransitStatusRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/transit-status`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async syncOfflineStatusBatch(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: OfflineStatusSyncBatchRequestDto
  ): Promise<{ readonly syncedCount: number; readonly shipment: ShipmentDetailDto }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/offline-sync`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<{
      readonly syncedCount: number;
      readonly shipment: ShipmentDetailDto;
    }>(res);
  }

  public async uploadProofMedia(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: UploadShipmentProofMediaRequestDto
  ): Promise<ShipmentProofMediaDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/media`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentProofMediaDto>(res);
  }

  public async fetchProofMediaBlob(
    session: ActiveFarmerSession,
    downloadPath: string
  ): Promise<Blob> {
    const headers: Record<string, string> = {
      'x-tenant-id': session.tenantId,
      'x-user-id': session.userId,
      'x-locale': session.locale,
    };
    if (session.sessionToken) {
      headers['Authorization'] = `Bearer ${session.sessionToken}`;
    }
    const url = downloadPath.startsWith('http')
      ? downloadPath
      : `${this.baseUrl}${downloadPath}`;
    const res = await fetch(url, {
      method: 'GET',
      headers,
    });
    if (!res.ok) {
      throw new FarmerApiClientError({
        status: res.status,
        errorCode: 'ERR_POD_DOWNLOAD_FAILED',
        title: 'Could Not Load Proof Media',
        farmerFriendlyMessage:
          'Unable to load this proof of delivery file right now.',
      });
    }
    return res.blob();
  }

  public async submitDeliveryProof(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: SubmitDeliveryProofRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/submit-delivery`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async confirmBuyerDelivery(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: ConfirmBuyerDeliveryRequestDto
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/confirm-delivery`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async createDeliveryException(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: CreateDeliveryExceptionRequestDto
  ): Promise<DeliveryExceptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/exceptions`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DeliveryExceptionDto>(res);
  }

  public async resolveDeliveryException(
    session: ActiveFarmerSession,
    exceptionId: string,
    dto: ResolveDeliveryExceptionRequestDto
  ): Promise<DeliveryExceptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/logistics/exceptions/${encodeURIComponent(exceptionId)}/resolve`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DeliveryExceptionDto>(res);
  }

  public async updateTransportCharge(
    session: ActiveFarmerSession,
    shipmentId: string,
    dto: UpdateTransportChargeRequestDto
  ): Promise<TransportChargeDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/transport-charge`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<TransportChargeDto>(res);
  }

  public async archiveShipmentView(
    session: ActiveFarmerSession,
    shipmentId: string
  ): Promise<ShipmentDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/shipments/${encodeURIComponent(shipmentId)}/archive`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({}),
      }
    );
    return parseApiResponse<ShipmentDetailDto>(res);
  }

  public async getOrderQuantityReconciliation(
    session: ActiveFarmerSession,
    orderId: string
  ): Promise<OrderQuantityReconciliationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/logistics/orders/${encodeURIComponent(orderId)}/reconciliation`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<OrderQuantityReconciliationDto>(res);
  }

  public async getFarmerLogisticsDashboard(
    session: ActiveFarmerSession
  ): Promise<FarmerLogisticsDashboardDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farmer/logistics/dashboard`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FarmerLogisticsDashboardDto>(res);
  }

  public async getBuyerLogisticsDashboard(
    session: ActiveFarmerSession
  ): Promise<BuyerLogisticsDashboardDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/buyer/logistics/dashboard`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<BuyerLogisticsDashboardDto>(res);
  }

  public async getTransporterLogisticsDashboard(
    session: ActiveFarmerSession
  ): Promise<TransporterLogisticsDashboardDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/transporter/logistics/dashboard`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<TransporterLogisticsDashboardDto>(res);
  }

  public async getAdminLogisticsDashboard(
    session: ActiveFarmerSession
  ): Promise<AdminLogisticsDashboardDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/logistics/dashboard`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<AdminLogisticsDashboardDto>(res);
  }

  // ==========================================================================
  // GC-12: LIVE PAYMENT GATEWAY, RECEIPTS, RECONCILIATION, REFUNDS & PAYOUTS
  // ==========================================================================
  public async cancelPendingPaymentIntent(
    session: ActiveFarmerSession,
    paymentId: string,
    dto: CancelPaymentIntentRequestDto = { reason: '' }
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${encodeURIComponent(paymentId)}/cancel`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async retryFailedPayment(
    session: ActiveFarmerSession,
    paymentId: string,
    dto: RetryPaymentRequestDto = {}
  ): Promise<PaymentTransactionDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${encodeURIComponent(paymentId)}/retry`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<PaymentTransactionDetailDto>(res);
  }

  public async getPaymentReceipt(
    session: ActiveFarmerSession,
    paymentId: string
  ): Promise<PaymentReceiptDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/payments/${encodeURIComponent(paymentId)}/receipt`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<PaymentReceiptDto>(res);
  }

  public async initiateProviderRefund(
    session: ActiveFarmerSession,
    refundId: string,
    dto: InitiateProviderRefundRequestDto = {}
  ): Promise<RefundRequestDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/refunds/${encodeURIComponent(refundId)}/initiate-provider`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<RefundRequestDetailDto>(res);
  }

  public async deactivateFarmerPayoutAccount(
    session: ActiveFarmerSession,
    accountId: string,
    reason?: string
  ): Promise<FarmerPayoutAccountDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/payout-accounts/${encodeURIComponent(accountId)}/deactivate`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<FarmerPayoutAccountDto>(res);
  }

  public async requestPayoutAccountVerification(
    session: ActiveFarmerSession,
    accountId: string,
    dto: RequestPayoutAccountVerificationDto
  ): Promise<{
    readonly account: FarmerPayoutAccountDto;
    readonly verificationEvent: PayoutAccountVerificationEventDto;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/payout-accounts/${encodeURIComponent(accountId)}/verify-provider`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<{
      readonly account: FarmerPayoutAccountDto;
      readonly verificationEvent: PayoutAccountVerificationEventDto;
    }>(res);
  }

  public async listPayoutAccountVerificationEvents(
    session: ActiveFarmerSession,
    accountId: string
  ): Promise<{ readonly items: readonly PayoutAccountVerificationEventDto[] }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/payout-accounts/${encodeURIComponent(accountId)}/verification-events`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{ readonly items: readonly PayoutAccountVerificationEventDto[] }>(res);
  }

  public async rotatePayoutAccountEncryptionKey(
    session: ActiveFarmerSession,
    accountId: string
  ): Promise<{ readonly account: FarmerPayoutAccountDto; readonly newKeyId: string }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/payout-accounts/${encodeURIComponent(accountId)}/rotate-key`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({}),
      }
    );
    return parseApiResponse<{ readonly account: FarmerPayoutAccountDto; readonly newKeyId: string }>(
      res
    );
  }

  public async executeSettlementPayout(
    session: ActiveFarmerSession,
    settlementId: string,
    dto: ExecuteSettlementPayoutRequestDto = { payoutRail: 'IMPS' }
  ): Promise<{
    readonly settlement: SettlementBatchDetailDto;
    readonly attempt: PayoutExecutionAttemptDto;
    readonly idempotentReplay: boolean;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/settlements/${encodeURIComponent(settlementId)}/execute-payout`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<{
      readonly settlement: SettlementBatchDetailDto;
      readonly attempt: PayoutExecutionAttemptDto;
      readonly idempotentReplay: boolean;
    }>(res);
  }

  public async getFarmerSettlementStatement(
    session: ActiveFarmerSession,
    settlementId: string
  ): Promise<FarmerSettlementStatementDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farmer/settlements/${encodeURIComponent(settlementId)}/statement`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FarmerSettlementStatementDto>(res);
  }

  public async getActivationGateStatus(
    session: ActiveFarmerSession
  ): Promise<FinancialActivationGateStatus> {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/finance/activation-gates`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FinancialActivationGateStatus>(res);
  }

  public async runReconciliationBatch(
    session: ActiveFarmerSession,
    dto: RunReconciliationBatchRequestDto = {}
  ): Promise<{
    readonly report: ProviderSettlementReportDto;
    readonly exceptions: readonly ReconciliationExceptionDto[];
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/finance/reconciliation/run`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<{
      readonly report: ProviderSettlementReportDto;
      readonly exceptions: readonly ReconciliationExceptionDto[];
    }>(res);
  }

  public async listSettlementReports(
    session: ActiveFarmerSession
  ): Promise<{ readonly items: readonly ProviderSettlementReportDto[]; readonly totalCount: number }> {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/finance/reconciliation/reports`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      readonly items: readonly ProviderSettlementReportDto[];
      readonly totalCount: number;
    }>(res);
  }

  public async listReconciliationExceptions(
    session: ActiveFarmerSession,
    status?: string
  ): Promise<{ readonly items: readonly ReconciliationExceptionDto[]; readonly totalCount: number }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/finance/reconciliation/exceptions${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      readonly items: readonly ReconciliationExceptionDto[];
      readonly totalCount: number;
    }>(res);
  }

  public async reviewReconciliationException(
    session: ActiveFarmerSession,
    exceptionId: string,
    dto: ReviewReconciliationExceptionRequestDto
  ): Promise<ReconciliationExceptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/finance/reconciliation/exceptions/${encodeURIComponent(exceptionId)}/review`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReconciliationExceptionDto>(res);
  }

  public async listAdminWebhookEvents(
    session: ActiveFarmerSession,
    status?: string
  ): Promise<{ readonly items: readonly Record<string, unknown>[]; readonly totalCount: number }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/admin/finance/webhooks${qs}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      readonly items: readonly Record<string, unknown>[];
      readonly totalCount: number;
    }>(res);
  }

  public async listAdminPayoutAttempts(
    session: ActiveFarmerSession,
    status?: string
  ): Promise<{ readonly items: readonly PayoutExecutionAttemptDto[]; readonly totalCount: number }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/admin/finance/payout-attempts${qs}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      readonly items: readonly PayoutExecutionAttemptDto[];
      readonly totalCount: number;
    }>(res);
  }

  // ==========================================================================
  // GC-14: ORGANIC CERTIFICATION, FARM EVIDENCE & GOVERNMENT SCHEMES
  // ==========================================================================
  public async getOrganicCertificationDashboard(
    session: ActiveFarmerSession
  ): Promise<OrganicCertificationDashboardDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/dashboard`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<OrganicCertificationDashboardDto>(res);
  }

  public async listCertificationOrganisations(
    session: ActiveFarmerSession,
    filters?: {
      readonly scheme?: string;
      readonly state?: string;
      readonly district?: string;
      readonly crop?: string;
      readonly organisationType?: string;
      readonly includeUnverifiedForAdmin?: boolean;
    }
  ): Promise<readonly CertificationOrganisationDto[]> {
    const params = new URLSearchParams();
    if (filters?.scheme) params.set('scheme', filters.scheme);
    if (filters?.state) params.set('state', filters.state);
    if (filters?.district) params.set('district', filters.district);
    if (filters?.crop) params.set('crop', filters.crop);
    if (filters?.organisationType)
      params.set('organisationType', filters.organisationType);
    if (filters?.includeUnverifiedForAdmin)
      params.set('includeUnverifiedForAdmin', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/organisations${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<readonly CertificationOrganisationDto[]>(res);
  }

  public async adminUpsertCertificationOrganisation(
    session: ActiveFarmerSession,
    dto: UpsertCertificationOrganisationRequestDto
  ): Promise<CertificationOrganisationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/admin/organisations`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationOrganisationDto>(res);
  }

  public async createCertificationOrganisationEnquiry(
    session: ActiveFarmerSession,
    dto: CreateOrganisationEnquiryRequestDto
  ): Promise<CertificationOrganisationEnquiryDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/enquiries`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationOrganisationEnquiryDto>(res);
  }

  public async listFarmerGroups(
    session: ActiveFarmerSession,
    filters?: {
      readonly state?: string;
      readonly district?: string;
      readonly onlyMine?: boolean;
    }
  ): Promise<readonly FarmerGroupProfileDto[]> {
    const params = new URLSearchParams();
    if (filters?.state) params.set('state', filters.state);
    if (filters?.district) params.set('district', filters.district);
    if (filters?.onlyMine) params.set('onlyMine', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/groups${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<readonly FarmerGroupProfileDto[]>(res);
  }

  public async createFarmerGroup(
    session: ActiveFarmerSession,
    dto: CreateFarmerGroupRequestDto
  ): Promise<FarmerGroupProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/groups`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmerGroupProfileDto>(res);
  }

  public async requestFarmerGroupMembership(
    session: ActiveFarmerSession,
    groupId: string,
    dto: RequestGroupMembershipDto
  ): Promise<FarmerGroupMembershipDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/groups/${groupId}/membership-requests`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmerGroupMembershipDto>(res);
  }

  public async listFarmerGroupMembers(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<readonly FarmerGroupMembershipDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/groups/${groupId}/members`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<readonly FarmerGroupMembershipDto[]>(res);
  }

  public async decideFarmerGroupMembership(
    session: ActiveFarmerSession,
    groupId: string,
    membershipId: string,
    dto: DecideGroupMembershipDto
  ): Promise<FarmerGroupMembershipDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/groups/${groupId}/members/${membershipId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmerGroupMembershipDto>(res);
  }

  public async upsertOrganicCertificationProfile(
    session: ActiveFarmerSession,
    dto: UpsertOrganicProfileRequestDto
  ): Promise<OrganicCertificationProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/profiles`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<OrganicCertificationProfileDto>(res);
  }

  public async getFarmEvidenceRegister(
    session: ActiveFarmerSession,
    farmId?: string
  ): Promise<FarmEvidenceRegisterSummaryDto> {
    const qs = farmId ? `?farmId=${encodeURIComponent(farmId)}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/evidence-register${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FarmEvidenceRegisterSummaryDto>(res);
  }

  public async listOrganicInputs(
    session: ActiveFarmerSession,
    farmId?: string
  ): Promise<readonly OrganicInputApplicationDto[]> {
    const qs = farmId ? `?farmId=${encodeURIComponent(farmId)}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/inputs${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<readonly OrganicInputApplicationDto[]>(res);
  }

  public async createOrganicInput(
    session: ActiveFarmerSession,
    dto: CreateOrganicInputApplicationRequestDto
  ): Promise<OrganicInputApplicationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/inputs`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<OrganicInputApplicationDto>(res);
  }

  public async listCertificationApplications(
    session: ActiveFarmerSession,
    adminAll = false
  ): Promise<readonly CertificationApplicationDto[]> {
    const qs = adminAll ? '?adminAll=true' : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/applications${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<readonly CertificationApplicationDto[]>(res);
  }

  public async createCertificationApplication(
    session: ActiveFarmerSession,
    dto: CreateCertificationApplicationRequestDto
  ): Promise<CertificationApplicationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/applications`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationApplicationDto>(res);
  }

  public async transitionCertificationApplicationStatus(
    session: ActiveFarmerSession,
    applicationId: string,
    dto: TransitionCertificationApplicationRequestDto
  ): Promise<CertificationApplicationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/applications/${applicationId}/status`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationApplicationDto>(res);
  }

  public async getCertificationPreparationReport(
    session: ActiveFarmerSession,
    applicationId: string
  ): Promise<CertificationPreparationReportDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/applications/${applicationId}/evidence-report`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<CertificationPreparationReportDto>(res);
  }

  public async downloadCertificationPreparationReportHtml(
    session: ActiveFarmerSession,
    applicationId: string
  ): Promise<string> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/applications/${applicationId}/evidence-report/export`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    if (!res.ok) {
      await parseApiResponse<never>(res);
    }
    return res.text();
  }

  public async uploadCertificationDocument(
    session: ActiveFarmerSession,
    dto: UploadCertificationDocumentRequestDto
  ): Promise<CertificationDocumentDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/documents`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationDocumentDto>(res);
  }

  public async downloadCertificationDocumentBlob(
    session: ActiveFarmerSession,
    documentId: string
  ): Promise<Blob> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/documents/${documentId}/download`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    if (!res.ok) {
      await parseApiResponse<never>(res);
    }
    return res.blob();
  }

  public async createCertificationInspection(
    session: ActiveFarmerSession,
    dto: CreateCertificationInspectionRequestDto
  ): Promise<CertificationInspectionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/inspections`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationInspectionDto>(res);
  }

  public async updateCertificationInspection(
    session: ActiveFarmerSession,
    inspectionId: string,
    dto: UpdateCertificationInspectionRequestDto
  ): Promise<CertificationInspectionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/inspections/${inspectionId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationInspectionDto>(res);
  }

  public async createCertificationCorrectiveAction(
    session: ActiveFarmerSession,
    dto: CreateCorrectiveActionRequestDto
  ): Promise<CertificationCorrectiveActionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/corrective-actions`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationCorrectiveActionDto>(res);
  }

  public async updateCertificationCorrectiveAction(
    session: ActiveFarmerSession,
    actionId: string,
    dto: UpdateCorrectiveActionRequestDto
  ): Promise<CertificationCorrectiveActionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/corrective-actions/${actionId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CertificationCorrectiveActionDto>(res);
  }

  public async listGovernmentSchemes(
    session: ActiveFarmerSession,
    filters?: { readonly state?: string; readonly certificationScheme?: string }
  ): Promise<readonly GovernmentSchemeDto[]> {
    const params = new URLSearchParams();
    if (filters?.state) params.set('state', filters.state);
    if (filters?.certificationScheme)
      params.set('certificationScheme', filters.certificationScheme);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/schemes${qs}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<readonly GovernmentSchemeDto[]>(res);
  }

  public async trackGovernmentScheme(
    session: ActiveFarmerSession,
    dto: UpsertFarmerSchemeApplicationRequestDto
  ): Promise<GovernmentSchemeDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/schemes/track`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<GovernmentSchemeDto>(res);
  }

  public async evaluateCertificationReminders(
    session: ActiveFarmerSession
  ): Promise<{
    readonly notificationsGenerated: number;
    readonly summary: readonly string[];
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/organic-certification/reminders/evaluate`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res);
  }

  // ==========================================================================
  // GC-15: AGRICULTURAL INPUTS MARKETPLACE API CLIENT
  // ==========================================================================

  public async listAgriInputCategories(
    includeInactive = false
  ): Promise<readonly AgriInputCategoryDto[]> {
    const qs = includeInactive ? '?includeInactive=true' : '';
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/categories${qs}`, {
      method: 'GET',
    });
    return parseApiResponse<readonly AgriInputCategoryDto[]>(res);
  }

  public async discoverAgriInputProducts(filters?: {
    categoryCode?: string;
    search?: string;
    stateCode?: string;
    sellerType?: string;
    pgsStatus?: string;
    npopStatus?: string;
    inStockOnly?: boolean;
  }): Promise<readonly AgriInputProductDto[]> {
    const params = new URLSearchParams();
    if (filters?.categoryCode) params.set('categoryCode', filters.categoryCode);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.stateCode) params.set('stateCode', filters.stateCode);
    if (filters?.sellerType) params.set('sellerType', filters.sellerType);
    if (filters?.pgsStatus) params.set('pgsStatus', filters.pgsStatus);
    if (filters?.npopStatus) params.set('npopStatus', filters.npopStatus);
    if (filters?.inStockOnly) params.set('inStockOnly', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/products${qs}`, {
      method: 'GET',
    });
    return parseApiResponse<readonly AgriInputProductDto[]>(res);
  }

  public async getAgriInputProductDetail(
    session: ActiveFarmerSession,
    productId: string
  ): Promise<AgriInputProductDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/products/${productId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<AgriInputProductDto>(res);
  }

  public async getAgriInputCart(
    session: ActiveFarmerSession
  ): Promise<AgriInputCartSummaryDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/cart`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<AgriInputCartSummaryDto>(res);
  }

  public async upsertAgriInputCartItem(
    session: ActiveFarmerSession,
    dto: { productId: string; quantityPacks: number; notes?: string }
  ): Promise<AgriInputCartSummaryDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/cart/items`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputCartSummaryDto>(res);
  }

  public async removeAgriInputCartItem(
    session: ActiveFarmerSession,
    productId: string
  ): Promise<AgriInputCartSummaryDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/cart/items/${productId}`, {
      method: 'DELETE',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<AgriInputCartSummaryDto>(res);
  }

  public async checkoutAgriInputOrder(
    session: ActiveFarmerSession,
    dto: CheckoutInputOrderRequestDto
  ): Promise<readonly AgriInputOrderSummaryDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/orders/checkout`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<readonly AgriInputOrderSummaryDto[]>(res);
  }

  public async listAgriInputOrders(
    session: ActiveFarmerSession,
    roleScope: 'BUYER' | 'SELLER' | 'ALL' = 'ALL'
  ): Promise<readonly AgriInputOrderSummaryDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/orders?roleScope=${roleScope}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<readonly AgriInputOrderSummaryDto[]>(res);
  }

  public async updateAgriInputOrderStatus(
    session: ActiveFarmerSession,
    orderId: string,
    targetStatus: 'PROCESSING' | 'READY_FOR_PICKUP' | 'DISPATCHED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED',
    reason?: string
  ): Promise<AgriInputOrderSummaryDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ targetStatus, reason }),
    });
    return parseApiResponse<AgriInputOrderSummaryDto>(res);
  }

  public async recordOrganicApplicationFromInputOrder(
    session: ActiveFarmerSession,
    orderId: string,
    dto: RecordOrganicApplicationFromOrderRequestDto
  ): Promise<OrganicInputApplicationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/orders/${orderId}/record-organic-application`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<OrganicInputApplicationDto>(res);
  }

  public async getMyAgriInputSellerProfile(
    session: ActiveFarmerSession
  ): Promise<AgriInputSellerProfileDto | null> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/seller/profile`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const parsed = await parseApiResponse<Partial<AgriInputSellerProfileDto> | null>(res);
    return parsed && typeof parsed === 'object' && typeof parsed.id === 'string'
      ? (parsed as AgriInputSellerProfileDto)
      : null;
  }

  public async upsertAgriInputSellerProfile(
    session: ActiveFarmerSession,
    dto: UpsertSellerProfileRequestDto
  ): Promise<AgriInputSellerProfileDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/seller/profile`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputSellerProfileDto>(res);
  }

  public async addAgriInputSellerLicence(
    session: ActiveFarmerSession,
    dto: AddSellerLicenceRequestDto
  ): Promise<AgriInputSellerLicenceDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/seller/licences`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputSellerLicenceDto>(res);
  }

  public async submitAgriInputSellerForVerification(
    session: ActiveFarmerSession,
    sellerProfileId: string
  ): Promise<AgriInputSellerProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/seller/${sellerProfileId}/submit`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<AgriInputSellerProfileDto>(res);
  }

  public async uploadAgriInputDocument(
    session: ActiveFarmerSession,
    dto: UploadAgriInputDocumentRequestDto
  ): Promise<AgriInputDocumentDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/documents`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputDocumentDto>(res);
  }

  public async listMyAgriInputProducts(
    session: ActiveFarmerSession
  ): Promise<readonly AgriInputProductDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/seller/products`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<readonly AgriInputProductDto[]>(res);
  }

  public async upsertAgriInputProduct(
    session: ActiveFarmerSession,
    dto: UpsertAgriInputProductRequestDto
  ): Promise<AgriInputProductDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/seller/products`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputProductDto>(res);
  }

  public async updateAgriInputProductLifecycle(
    session: ActiveFarmerSession,
    productId: string,
    dto: UpdateProductLifecycleRequestDto
  ): Promise<AgriInputProductDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/seller/products/${productId}/lifecycle`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputProductDto>(res);
  }

  public async listAgriInputBulkRfqs(
    session: ActiveFarmerSession
  ): Promise<readonly AgriInputBulkRfqDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/bulk-rfqs`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<readonly AgriInputBulkRfqDto[]>(res);
  }

  public async createAgriInputBulkRfq(
    session: ActiveFarmerSession,
    dto: CreateBulkRfqRequestDto
  ): Promise<AgriInputBulkRfqDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/bulk-rfqs`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputBulkRfqDto>(res);
  }

  public async submitAgriInputBulkQuotation(
    session: ActiveFarmerSession,
    bulkRfqId: string,
    dto: SubmitBulkQuotationRequestDto
  ): Promise<AgriInputBulkQuotationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/bulk-rfqs/${bulkRfqId}/quotations`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputBulkQuotationDto>(res);
  }

  public async counterAgriInputBulkQuotation(
    session: ActiveFarmerSession,
    quotationId: string,
    dto: CounterBulkQuotationRequestDto
  ): Promise<AgriInputBulkQuotationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/bulk-quotations/${quotationId}/counter`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputBulkQuotationDto>(res);
  }

  public async acceptAgriInputBulkQuotation(
    session: ActiveFarmerSession,
    quotationId: string
  ): Promise<AgriInputOrderSummaryDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/bulk-quotations/${quotationId}/accept`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<AgriInputOrderSummaryDto>(res);
  }

  public async listAgriInputComplaints(
    session: ActiveFarmerSession
  ): Promise<readonly AgriInputComplaintDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/complaints`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<readonly AgriInputComplaintDto[]>(res);
  }

  public async createAgriInputComplaint(
    session: ActiveFarmerSession,
    dto: CreateProductComplaintRequestDto
  ): Promise<AgriInputComplaintDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/complaints`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputComplaintDto>(res);
  }

  public async respondToAgriInputComplaint(
    session: ActiveFarmerSession,
    complaintId: string,
    supplierResponseNotes: string
  ): Promise<AgriInputComplaintDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/complaints/${complaintId}/supplier-response`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ supplierResponseNotes }),
      }
    );
    return parseApiResponse<AgriInputComplaintDto>(res);
  }

  public async getAgriInputsAdminOverview(
    session: ActiveFarmerSession
  ): Promise<AdminGovernanceOverviewDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/admin/overview`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<AdminGovernanceOverviewDto>(res);
  }

  public async adminUpsertAgriInputCategory(
    session: ActiveFarmerSession,
    dto: UpsertAgriInputCategoryRequestDto
  ): Promise<AgriInputCategoryDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/admin/categories`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputCategoryDto>(res);
  }

  public async listAgriInputComplianceRules(
    categoryId?: string
  ): Promise<readonly AgriInputComplianceRuleDto[]> {
    const qs = categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/compliance-rules${qs}`);
    return parseApiResponse<readonly AgriInputComplianceRuleDto[]>(res);
  }

  public async adminUpsertAgriInputComplianceRule(
    session: ActiveFarmerSession,
    dto: UpsertComplianceRuleRequestDto
  ): Promise<AgriInputComplianceRuleDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/agri-inputs/admin/compliance-rules`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AgriInputComplianceRuleDto>(res);
  }

  public async adminReviewAgriInputSeller(
    session: ActiveFarmerSession,
    sellerProfileId: string,
    dto: AdminReviewSellerRequestDto
  ): Promise<AgriInputSellerProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/admin/sellers/${sellerProfileId}/review`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputSellerProfileDto>(res);
  }

  public async adminReviewAgriInputLicence(
    session: ActiveFarmerSession,
    licenceId: string,
    dto: AdminReviewLicenceRequestDto
  ): Promise<AgriInputSellerLicenceDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/admin/licences/${licenceId}/review`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputSellerLicenceDto>(res);
  }

  public async adminReviewAgriInputProduct(
    session: ActiveFarmerSession,
    productId: string,
    dto: AdminReviewProductRequestDto
  ): Promise<AgriInputProductDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/admin/products/${productId}/review`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputProductDto>(res);
  }

  public async adminReviewAgriInputOrganicEligibility(
    session: ActiveFarmerSession,
    productId: string,
    dto: AdminReviewOrganicEligibilityRequestDto
  ): Promise<AgriInputProductDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/admin/products/${productId}/organic-eligibility`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputProductDto>(res);
  }

  public async adminUpdateAgriInputComplaint(
    session: ActiveFarmerSession,
    complaintId: string,
    dto: {
      investigationStatus: AgriInputComplaintStatus;
      adminInvestigationNotes?: string;
      confirmedCounterfeitByAuthority?: boolean;
    }
  ): Promise<AgriInputComplaintDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/agri-inputs/admin/complaints/${complaintId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AgriInputComplaintDto>(res);
  }

  // ============================================================================
  // GC-16 FPO & FARMER GROUP MANAGEMENT PLATFORM APIs
  // ============================================================================

  public async createOrUpdateFpoOrganisation(
    session: ActiveFarmerSession,
    dto: CreateOrUpdateFpoOrganisationRequestDto
  ): Promise<FpoOrganisationProfileDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/organisations`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FpoOrganisationProfileDto>(res);
  }

  public async submitFpoForVerification(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoOrganisationProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/submit-verification`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoOrganisationProfileDto>(res);
  }

  public async listMyFpoOrganisations(
    session: ActiveFarmerSession
  ): Promise<FpoOrganisationProfileDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/organisations/mine`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FpoOrganisationProfileDto[]>(res);
  }

  public async discoverFpoOrganisations(
    session: ActiveFarmerSession,
    filters?: { state?: string; district?: string; groupType?: string; search?: string }
  ): Promise<FpoOrganisationProfileDto[]> {
    const qs = new URLSearchParams();
    if (filters?.state) qs.set('state', filters.state);
    if (filters?.district) qs.set('district', filters.district);
    if (filters?.groupType) qs.set('groupType', filters.groupType);
    if (filters?.search) qs.set('search', filters.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/organisations/discover${suffix}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FpoOrganisationProfileDto[]>(res);
  }

  public async getFpoMemberPersonalSummary(
    session: ActiveFarmerSession
  ): Promise<FpoMemberPersonalSummaryDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/me/summary`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FpoMemberPersonalSummaryDto>(res);
  }

  public async adminListFpoOrganisations(
    session: ActiveFarmerSession,
    status?: string
  ): Promise<FpoOrganisationProfileDto[]> {
    const suffix = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/admin/organisations${suffix}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FpoOrganisationProfileDto[]>(res);
  }

  public async adminReviewFpoOrganisation(
    session: ActiveFarmerSession,
    groupId: string,
    dto: AdminReviewFpoRegistrationRequestDto
  ): Promise<FpoOrganisationProfileDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/admin/organisations/${groupId}/review`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoOrganisationProfileDto>(res);
  }

  public async uploadFpoDocument(
    session: ActiveFarmerSession,
    dto: UploadFpoDocumentRequestDto
  ): Promise<FpoDocumentDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/documents`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FpoDocumentDto>(res);
  }

  public async listFpoDocuments(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoDocumentDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/organisations/${groupId}/documents`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FpoDocumentDto[]>(res);
  }

  public async inviteFpoMember(
    session: ActiveFarmerSession,
    groupId: string,
    dto: InviteFpoMemberRequestDto
  ): Promise<FpoMemberRecordDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/members/invite`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoMemberRecordDto>(res);
  }

  public async requestToJoinFpo(
    session: ActiveFarmerSession,
    groupId: string,
    dto: JoinFpoRequestDto
  ): Promise<FpoMemberRecordDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/members/join-request`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoMemberRecordDto>(res);
  }

  public async acceptFpoInvitation(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoMemberRecordDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/members/accept-invitation`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoMemberRecordDto>(res);
  }

  public async exitFpoOrganisation(
    session: ActiveFarmerSession,
    groupId: string,
    reason?: string
  ): Promise<FpoMemberRecordDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/members/exit`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ reason }),
      }
    );
    return parseApiResponse<FpoMemberRecordDto>(res);
  }

  public async manageFpoMember(
    session: ActiveFarmerSession,
    groupId: string,
    membershipId: string,
    dto: ManageFpoMemberRequestDto
  ): Promise<FpoMemberRecordDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/members/${membershipId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoMemberRecordDto>(res);
  }

  public async listFpoMembers(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoMemberRecordDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/organisations/${groupId}/members`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FpoMemberRecordDto[]>(res);
  }

  public async listFpoMembershipHistory(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoMembershipHistoryEventDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/membership-history`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoMembershipHistoryEventDto[]>(res);
  }

  public async associateFpoMemberAsset(
    session: ActiveFarmerSession,
    dto: CreateMemberAssetAssociationRequestDto
  ): Promise<FpoMemberAssetAssociationDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/fpo/asset-associations`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FpoMemberAssetAssociationDto>(res);
  }

  public async updateFpoAssetAssociationStatus(
    session: ActiveFarmerSession,
    associationId: string,
    dto: UpdateAssetAssociationStatusRequestDto
  ): Promise<FpoMemberAssetAssociationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/asset-associations/${associationId}/status`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoMemberAssetAssociationDto>(res);
  }

  public async listFpoAssetAssociations(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoMemberAssetAssociationDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/asset-associations`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoMemberAssetAssociationDto[]>(res);
  }

  public async recordFpoProcurementDistribution(
    session: ActiveFarmerSession,
    groupId: string,
    dto: RecordInputProcurementDistributionRequestDto
  ): Promise<FpoInputProcurementDistributionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/procurement-distributions`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoInputProcurementDistributionDto>(res);
  }

  public async acknowledgeFpoProcurementDistribution(
    session: ActiveFarmerSession,
    distributionId: string,
    notes?: string
  ): Promise<FpoInputProcurementDistributionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/procurement-distributions/${distributionId}/acknowledge`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ notes }),
      }
    );
    return parseApiResponse<FpoInputProcurementDistributionDto>(res);
  }

  public async listFpoProcurementDistributions(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoInputProcurementDistributionDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/procurement-distributions`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoInputProcurementDistributionDto[]>(res);
  }

  public async createFpoCollectionCentre(
    session: ActiveFarmerSession,
    groupId: string,
    dto: CreateCollectionCentreRequestDto
  ): Promise<FpoCollectionCentreDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/collection-centres`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoCollectionCentreDto>(res);
  }

  public async listFpoCollectionCentres(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoCollectionCentreDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/collection-centres`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoCollectionCentreDto[]>(res);
  }

  public async createFpoCollectionSchedule(
    session: ActiveFarmerSession,
    groupId: string,
    dto: CreateCollectionScheduleRequestDto
  ): Promise<FpoCollectionScheduleDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/collection-schedules`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoCollectionScheduleDto>(res);
  }

  public async listFpoCollectionSchedules(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoCollectionScheduleDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/collection-schedules`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoCollectionScheduleDto[]>(res);
  }

  public async recordFpoProduceAggregation(
    session: ActiveFarmerSession,
    groupId: string,
    dto: RecordProduceAggregationRequestDto
  ): Promise<FpoProduceAggregationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/aggregations`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoProduceAggregationDto>(res);
  }

  public async listFpoProduceAggregations(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoProduceAggregationDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/aggregations`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoProduceAggregationDto[]>(res);
  }

  public async requestFpoInventoryMovement(
    session: ActiveFarmerSession,
    groupId: string,
    dto: RequestInventoryMovementOrAdjustmentRequestDto
  ): Promise<{ status: 'EXECUTED' | 'PENDING_APPROVAL'; governanceApproval?: FpoGovernanceApprovalDto }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/inventory-movements`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<{
      status: 'EXECUTED' | 'PENDING_APPROVAL';
      governanceApproval?: FpoGovernanceApprovalDto;
    }>(res);
  }

  public async createFpoCollectiveListing(
    session: ActiveFarmerSession,
    groupId: string,
    dto: CreateCollectiveProduceListingRequestDto
  ): Promise<FpoCollectiveListingSummaryDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/collective-listings`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoCollectiveListingSummaryDto>(res);
  }

  public async listFpoCollectiveSalesAndOrders(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<{ listings: FpoCollectiveListingSummaryDto[]; orders: Record<string, unknown>[] }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/collective-sales`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      listings: FpoCollectiveListingSummaryDto[];
      orders: Record<string, unknown>[];
    }>(res);
  }

  public async createFpoMemberFinancialAllocation(
    session: ActiveFarmerSession,
    groupId: string,
    dto: CreateMemberFinancialAllocationRequestDto
  ): Promise<{
    allocation: FpoMemberFinancialAllocationDto;
    governanceApproval: FpoGovernanceApprovalDto;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/financial-allocations`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<{
      allocation: FpoMemberFinancialAllocationDto;
      governanceApproval: FpoGovernanceApprovalDto;
    }>(res);
  }

  public async listFpoMemberFinancialAllocations(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoMemberFinancialAllocationDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/financial-allocations`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoMemberFinancialAllocationDto[]>(res);
  }

  public async listFpoGovernanceApprovals(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoGovernanceApprovalDto[]> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/governance-approvals`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoGovernanceApprovalDto[]>(res);
  }

  public async decideFpoGovernanceApproval(
    session: ActiveFarmerSession,
    groupId: string,
    approvalId: string,
    dto: DecideGovernanceApprovalRequestDto
  ): Promise<FpoGovernanceApprovalDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/governance-approvals/${approvalId}/decide`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FpoGovernanceApprovalDto>(res);
  }

  public async getFpoOperationsDashboard(
    session: ActiveFarmerSession,
    groupId: string,
    filters?: FpoDashboardFilterQuery
  ): Promise<FpoOperationsDashboardDto> {
    const qs = new URLSearchParams();
    if (filters?.village) qs.set('village', filters.village);
    if (filters?.block) qs.set('block', filters.block);
    if (filters?.district) qs.set('district', filters.district);
    if (filters?.crop) qs.set('crop', filters.crop);
    if (filters?.season) qs.set('season', filters.season);
    if (filters?.memberTenantId) qs.set('memberTenantId', filters.memberTenantId);
    if (filters?.farmId) qs.set('farmId', filters.farmId);
    if (filters?.status) qs.set('status', filters.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/dashboard${suffix}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoOperationsDashboardDto>(res);
  }

  public async getFpoCertificationCoordination(
    session: ActiveFarmerSession,
    groupId: string
  ): Promise<FpoCertificationCoordinationDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/certification-coordination`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoCertificationCoordinationDto>(res);
  }

  public async generateFpoReportExport(
    session: ActiveFarmerSession,
    groupId: string,
    reportType: string
  ): Promise<FpoReportExportDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/fpo/organisations/${groupId}/reports/${encodeURIComponent(reportType)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<FpoReportExportDto>(res);
  }

  // ============================================================================
  // GC-17 SAAS SUBSCRIPTION, PLANS, ENTITLEMENTS, BILLING & ADMIN APIS
  // ============================================================================

  public async listPublishedSubscriptionPlans(
    session?: ActiveFarmerSession | null,
    category?: string
  ): Promise<{
    readonly plans: readonly SubscriptionPlanDto[];
    readonly sandboxModeEnforced: boolean;
    readonly currency: 'INR';
  }> {
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/plans${qs}`, {
      method: 'GET',
      headers: session ? this.buildHeaders(session) : {},
    });
    return parseApiResponse(res);
  }

  public async getCurrentSubscription(session: ActiveFarmerSession): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly autoProvisionedFreePlan: boolean;
    readonly trialHistory: readonly {
      readonly planId: string;
      readonly planCode: string;
      readonly trialStartedAt: string;
      readonly trialEndsAt: string;
      readonly trialStatus: string;
      readonly isAdminException: boolean;
    }[];
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/current`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async getSubscriptionUsage(
    session: ActiveFarmerSession
  ): Promise<TenantSubscriptionUsageResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/usage`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<TenantSubscriptionUsageResponseDto>(res);
  }

  public async checkSubscriptionFeatureEntitlement(
    session: ActiveFarmerSession,
    featureCode: string
  ): Promise<EntitlementEvaluationResultDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/subscriptions/entitlements/check?featureCode=${encodeURIComponent(featureCode)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<EntitlementEvaluationResultDto>(res);
  }

  public async startSubscriptionTrial(
    session: ActiveFarmerSession,
    payload: StartTrialRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly trialDurationDays: number;
    readonly autoDebitEnabled: false;
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/trial`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(payload),
    });
    return parseApiResponse(res);
  }

  public async checkoutSubscription(
    session: ActiveFarmerSession,
    payload: SubscriptionCheckoutRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoice: SubscriptionInvoiceDto | null;
    readonly payment: SubscriptionPaymentDto | null;
    readonly checkoutPayload: Record<string, unknown> | null;
    readonly sandboxModeEnforced: boolean;
    readonly idempotentReplay: boolean;
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/checkout`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(payload),
    });
    return parseApiResponse(res);
  }

  public async confirmSandboxSubscriptionPayment(
    session: ActiveFarmerSession,
    payload: ConfirmSandboxSubscriptionPaymentRequestDto
  ): Promise<{
    readonly payment: SubscriptionPaymentDto;
    readonly invoice: SubscriptionInvoiceDto;
    readonly subscription: TenantSubscriptionDto;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/subscriptions/payments/sandbox-confirm`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse(res);
  }

  public async changeSubscriptionPlan(
    session: ActiveFarmerSession,
    payload: ChangeSubscriptionPlanRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoice: SubscriptionInvoiceDto | null;
    readonly payment: SubscriptionPaymentDto | null;
    readonly existingDataPreserved: true;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/subscriptions/change-plan`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse(res);
  }

  public async changeSubscriptionBillingFrequency(
    session: ActiveFarmerSession,
    payload: ChangeBillingFrequencyRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoice: SubscriptionInvoiceDto | null;
    readonly payment: SubscriptionPaymentDto | null;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/subscriptions/change-billing-frequency`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse(res);
  }

  public async cancelSubscription(
    session: ActiveFarmerSession,
    payload: CancelSubscriptionRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly effectiveDateIso: string;
    readonly immediate: boolean;
    readonly existingDataPreserved: true;
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/cancel`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(payload),
    });
    return parseApiResponse(res);
  }

  public async listSubscriptionInvoices(
    session: ActiveFarmerSession
  ): Promise<{ readonly invoices: readonly SubscriptionInvoiceDto[] }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/invoices`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async listSubscriptionPayments(
    session: ActiveFarmerSession
  ): Promise<{ readonly payments: readonly SubscriptionPaymentDto[] }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/payments`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async listSubscriptionEvents(
    session: ActiveFarmerSession
  ): Promise<{ readonly events: readonly SubscriptionEventDto[] }> {
    const res = await fetch(`${this.baseUrl}/api/v1/subscriptions/events`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async adminListSubscriptionPlans(
    session: ActiveFarmerSession
  ): Promise<{ readonly plans: readonly SubscriptionPlanDto[] }> {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/subscription-plans`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async adminCreateSubscriptionPlan(
    session: ActiveFarmerSession,
    payload: AdminCreateOrUpdatePlanRequestDto
  ): Promise<SubscriptionPlanDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/admin/subscription-plans`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(payload),
    });
    return parseApiResponse<SubscriptionPlanDto>(res);
  }

  public async adminUpdateSubscriptionPlan(
    session: ActiveFarmerSession,
    planId: string,
    payload: Partial<AdminCreateOrUpdatePlanRequestDto> & {
      readonly status?: SubscriptionPlanStatus;
    }
  ): Promise<SubscriptionPlanDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-plans/${encodeURIComponent(planId)}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse<SubscriptionPlanDto>(res);
  }

  public async adminPublishSubscriptionPlan(
    session: ActiveFarmerSession,
    planId: string,
    payload?: AdminPublishPlanRequestDto
  ): Promise<SubscriptionPlanDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-plans/${encodeURIComponent(planId)}/publish`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload ?? {}),
      }
    );
    return parseApiResponse<SubscriptionPlanDto>(res);
  }

  public async adminListTenantSubscriptions(
    session: ActiveFarmerSession,
    filters?: { readonly status?: string; readonly planCode?: string }
  ): Promise<{ readonly subscriptions: readonly Record<string, unknown>[] }> {
    const qs = new URLSearchParams();
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.planCode) qs.set('planCode', filters.planCode);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscriptions${suffix}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res);
  }

  public async adminGetSubscriptionDetail(
    session: ActiveFarmerSession,
    subscriptionId: string
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoices: readonly SubscriptionInvoiceDto[];
    readonly payments: readonly SubscriptionPaymentDto[];
    readonly events: readonly SubscriptionEventDto[];
    readonly usageCounters: readonly {
      readonly featureCode: string;
      readonly usagePeriod: string;
      readonly currentUsage: number;
    }[];
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res);
  }

  public async adminGrantComplimentarySubscription(
    session: ActiveFarmerSession,
    subscriptionId: string,
    payload: AdminComplimentarySubscriptionRequestDto
  ): Promise<TenantSubscriptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscriptions/${encodeURIComponent(subscriptionId)}/complimentary`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse<TenantSubscriptionDto>(res);
  }

  public async adminSuspendSubscription(
    session: ActiveFarmerSession,
    subscriptionId: string,
    payload: AdminSuspendSubscriptionRequestDto
  ): Promise<TenantSubscriptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscriptions/${encodeURIComponent(subscriptionId)}/suspend`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse<TenantSubscriptionDto>(res);
  }

  public async adminReactivateSubscription(
    session: ActiveFarmerSession,
    subscriptionId: string,
    payload: AdminReactivateSubscriptionRequestDto
  ): Promise<TenantSubscriptionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscriptions/${encodeURIComponent(subscriptionId)}/reactivate`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse<TenantSubscriptionDto>(res);
  }

  public async adminApproveTrialException(
    session: ActiveFarmerSession,
    payload: AdminApproveTrialExceptionRequestDto
  ): Promise<{
    readonly exceptionId: string;
    readonly tenantId: string;
    readonly planCode: string;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-trial-exceptions`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse(res);
  }

  public async adminListSubscriptionPromotions(
    session: ActiveFarmerSession
  ): Promise<{ readonly promotions: readonly SubscriptionPromotionDto[] }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-promotions`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res);
  }

  public async adminCreateSubscriptionPromotion(
    session: ActiveFarmerSession,
    payload: AdminCreatePromotionRequestDto
  ): Promise<SubscriptionPromotionDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-promotions`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(payload),
      }
    );
    return parseApiResponse<SubscriptionPromotionDto>(res);
  }

  public async adminListFailedSubscriptionPayments(
    session: ActiveFarmerSession
  ): Promise<{ readonly failedPayments: readonly Record<string, unknown>[] }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-failed-payments`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse(res);
  }

  public async adminGetSubscriptionReports(
    session: ActiveFarmerSession
  ): Promise<AdminSubscriptionReportDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/subscription-reports`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<AdminSubscriptionReportDto>(res);
  }

  // ============================================================================
  // GC-18: DISPUTES, RETURNS, CANCELLATIONS & RESOLUTION API METHODS
  // ============================================================================

  public async createDispute(
    session: ActiveFarmerSession,
    dto: CreateDisputeRequestDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/disputes`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async listMyDisputes(
    session: ActiveFarmerSession,
    filters?: { role?: 'BUYER' | 'FARMER' | 'ALL'; status?: string; category?: string }
  ): Promise<{ readonly disputes: readonly DisputeSummaryDto[] }> {
    const params = new URLSearchParams();
    if (filters?.role) params.set('role', filters.role);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.category) params.set('category', filters.category);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/disputes${qs}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async getDisputeDetail(
    session: ActiveFarmerSession,
    disputeId: string
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/disputes/${encodeURIComponent(disputeId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async farmerRespondDispute(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: FarmerRespondDisputeRequestDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/disputes/${encodeURIComponent(disputeId)}/farmer-response`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async buyerRespondDispute(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: BuyerRespondDisputeRequestDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/disputes/${encodeURIComponent(disputeId)}/buyer-response`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async uploadDisputeEvidence(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: UploadDisputeEvidenceRequestDto
  ): Promise<DisputeEvidenceDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/disputes/${encodeURIComponent(disputeId)}/evidence`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeEvidenceDto>(res);
  }

  public async createReturnRequest(
    session: ActiveFarmerSession,
    dto: CreateReturnRequestDto
  ): Promise<ReturnRequestDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/returns`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ReturnRequestDto>(res);
  }

  public async listMyReturns(
    session: ActiveFarmerSession
  ): Promise<{ readonly returns: readonly ReturnRequestDto[] }> {
    const res = await fetch(`${this.baseUrl}/api/v1/returns`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async listTransporterReturnPickups(
    session: ActiveFarmerSession
  ): Promise<{ readonly pickups: readonly TransporterReturnPickupDto[] }> {
    const res = await fetch(`${this.baseUrl}/api/v1/returns/transporter-pickups`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async decideReturnRequest(
    session: ActiveFarmerSession,
    returnId: string,
    dto: DecideReturnRequestDto
  ): Promise<ReturnRequestDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/returns/${encodeURIComponent(returnId)}/decision`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReturnRequestDto>(res);
  }

  public async scheduleReturnPickup(
    session: ActiveFarmerSession,
    returnId: string,
    dto: ScheduleReturnPickupRequestDto
  ): Promise<ReturnRequestDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/returns/${encodeURIComponent(returnId)}/schedule-pickup`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReturnRequestDto>(res);
  }

  public async updateReturnLogistics(
    session: ActiveFarmerSession,
    returnId: string,
    dto: UpdateReturnLogisticsRequestDto
  ): Promise<ReturnRequestDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/returns/${encodeURIComponent(returnId)}/logistics-update`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReturnRequestDto>(res);
  }

  public async inspectReturnedProduce(
    session: ActiveFarmerSession,
    returnId: string,
    dto: InspectReturnRequestDto
  ): Promise<ReturnRequestDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/returns/${encodeURIComponent(returnId)}/inspect`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ReturnRequestDto>(res);
  }

  public async getOrderCancellationEligibility(
    session: ActiveFarmerSession,
    orderId: string
  ): Promise<OrderCancellationEligibilityDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/orders/${encodeURIComponent(orderId)}/cancellation-eligibility`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<OrderCancellationEligibilityDto>(res);
  }

  public async executePolicyOrderCancellation(
    session: ActiveFarmerSession,
    orderId: string,
    dto: EvaluateOrderCancellationDto
  ): Promise<Record<string, unknown>> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/orders/${encodeURIComponent(orderId)}/policy-cancel`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse(res);
  }

  public async adminListDisputes(
    session: ActiveFarmerSession,
    filters?: { status?: string; category?: string; severity?: string; minAgeHours?: number }
  ): Promise<{
    readonly disputes: readonly DisputeSummaryDto[];
    readonly slaSummary: AdminDisputeSlaSummaryDto;
  }> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.severity) params.set('severity', filters.severity);
    if (filters?.minAgeHours !== undefined) params.set('minAgeHours', String(filters.minAgeHours));
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`${this.baseUrl}/api/v1/admin/disputes${qs}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse(res);
  }

  public async adminGetDisputeDetail(
    session: ActiveFarmerSession,
    disputeId: string
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/disputes/${encodeURIComponent(disputeId)}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async adminRequestDisputeInfo(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: AdminRequestDisputeInfoDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/request-info`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async adminEscalateDispute(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: AdminEscalateDisputeDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/escalate`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async adminDecideDispute(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: AdminDecideDisputeDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/decide`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }

  public async adminCloseDispute(
    session: ActiveFarmerSession,
    disputeId: string,
    dto: AdminCloseDisputeDto
  ): Promise<DisputeDetailDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/admin/disputes/${encodeURIComponent(disputeId)}/close`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<DisputeDetailDto>(res);
  }
}

// GC-07 Offline Marketplace Draft Storage (tenant-isolated localStorage)
export interface PendingOfflineMarketplaceDraft {
  readonly clientListingId: string;
  readonly tenantId: string;
  readonly savedAtIso: string;
  readonly cropLabel: string;
  readonly lotCode: string;
  readonly payload: CreateMarketplaceListingRequestDto;
}

const OFFLINE_MARKETPLACE_DRAFTS_KEY = 'krishisetu_offline_marketplace_drafts_v1';

function getOfflineDraftStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  const globalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  return globalStorage ?? null;
}

export function loadOfflineMarketplaceDrafts(
  tenantId: string
): readonly PendingOfflineMarketplaceDraft[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_MARKETPLACE_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineMarketplaceDraft[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((d) => d && d.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function saveOfflineMarketplaceDraft(
  draft: PendingOfflineMarketplaceDraft
): readonly PendingOfflineMarketplaceDraft[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_MARKETPLACE_DRAFTS_KEY);
    const existing: PendingOfflineMarketplaceDraft[] = raw
      ? (JSON.parse(raw) as PendingOfflineMarketplaceDraft[])
      : [];
    const filtered = Array.isArray(existing)
      ? existing.filter(
          (d) =>
            !(
              d.tenantId === draft.tenantId &&
              d.clientListingId === draft.clientListingId
            )
        )
      : [];
    const updated = [draft, ...filtered];
    storage.setItem(OFFLINE_MARKETPLACE_DRAFTS_KEY, JSON.stringify(updated));
    return updated.filter((d) => d.tenantId === draft.tenantId);
  } catch {
    return [];
  }
}

export function removeOfflineMarketplaceDraft(
  tenantId: string,
  clientListingId: string
): readonly PendingOfflineMarketplaceDraft[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_MARKETPLACE_DRAFTS_KEY);
    const existing: PendingOfflineMarketplaceDraft[] = raw
      ? (JSON.parse(raw) as PendingOfflineMarketplaceDraft[])
      : [];
    const updated = Array.isArray(existing)
      ? existing.filter(
          (d) =>
            !(d.tenantId === tenantId && d.clientListingId === clientListingId)
        )
      : [];
    storage.setItem(OFFLINE_MARKETPLACE_DRAFTS_KEY, JSON.stringify(updated));
    return updated.filter((d) => d.tenantId === tenantId);
  } catch {
    return [];
  }
}

export const defaultKrishiSetuApi = new KrishiSetuApiClient();

// GC-11 Offline Logistics Transit Status Queue (tenant-isolated localStorage)
export interface PendingOfflineLogisticsUpdate {
  readonly idempotencyKey: string;
  readonly tenantId: string;
  readonly shipmentId: string;
  readonly shipmentReference: string;
  readonly capturedAtIso: string;
  readonly payload: UpdateShipmentTransitStatusRequestDto;
}

const OFFLINE_LOGISTICS_QUEUE_KEY = 'krishisetu_offline_logistics_updates_v1';

export function loadPendingOfflineLogisticsUpdates(
  tenantId: string
): readonly PendingOfflineLogisticsUpdate[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_LOGISTICS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineLogisticsUpdate[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function enqueuePendingOfflineLogisticsUpdate(
  item: PendingOfflineLogisticsUpdate
): readonly PendingOfflineLogisticsUpdate[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [item];
  try {
    const raw = storage.getItem(OFFLINE_LOGISTICS_QUEUE_KEY);
    const existing: PendingOfflineLogisticsUpdate[] = raw
      ? (JSON.parse(raw) as PendingOfflineLogisticsUpdate[])
      : [];
    const deduplicated = Array.isArray(existing)
      ? existing.filter(
          (e) =>
            !(
              e.tenantId === item.tenantId &&
              e.idempotencyKey === item.idempotencyKey
            )
        )
      : [];
    const updated = [...deduplicated, item];
    storage.setItem(OFFLINE_LOGISTICS_QUEUE_KEY, JSON.stringify(updated));
    return updated.filter((e) => e.tenantId === item.tenantId);
  } catch {
    return [item];
  }
}

export function removePendingOfflineLogisticsUpdates(
  tenantId: string,
  idempotencyKeys: readonly string[]
): readonly PendingOfflineLogisticsUpdate[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_LOGISTICS_QUEUE_KEY);
    const existing: PendingOfflineLogisticsUpdate[] = raw
      ? (JSON.parse(raw) as PendingOfflineLogisticsUpdate[])
      : [];
    const keySet = new Set(idempotencyKeys);
    const updated = Array.isArray(existing)
      ? existing.filter(
          (e) => !(e.tenantId === tenantId && keySet.has(e.idempotencyKey))
        )
      : [];
    storage.setItem(OFFLINE_LOGISTICS_QUEUE_KEY, JSON.stringify(updated));
    return updated.filter((e) => e.tenantId === tenantId);
  } catch {
    return [];
  }
}

// GC-14 Offline Organic Input Draft Queue (tenant-isolated localStorage)
export interface PendingOfflineOrganicInputDraft {
  readonly clientInputId: string;
  readonly tenantId: string;
  readonly capturedAtIso: string;
  readonly payload: CreateOrganicInputApplicationRequestDto;
}

const OFFLINE_ORGANIC_INPUTS_KEY = 'krishisetu_offline_organic_inputs_v1';

export function loadPendingOfflineOrganicInputs(
  tenantId: string
): readonly PendingOfflineOrganicInputDraft[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_ORGANIC_INPUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineOrganicInputDraft[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function enqueuePendingOfflineOrganicInput(
  item: PendingOfflineOrganicInputDraft
): readonly PendingOfflineOrganicInputDraft[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [item];
  try {
    const raw = storage.getItem(OFFLINE_ORGANIC_INPUTS_KEY);
    const existing: PendingOfflineOrganicInputDraft[] = raw
      ? (JSON.parse(raw) as PendingOfflineOrganicInputDraft[])
      : [];
    const deduplicated = Array.isArray(existing)
      ? existing.filter(
          (e) =>
            !(
              e.tenantId === item.tenantId &&
              e.clientInputId === item.clientInputId
            )
        )
      : [];
    const updated = [item, ...deduplicated];
    storage.setItem(OFFLINE_ORGANIC_INPUTS_KEY, JSON.stringify(updated));
    return updated.filter((e) => e.tenantId === item.tenantId);
  } catch {
    return [item];
  }
}

export function removePendingOfflineOrganicInput(
  tenantId: string,
  clientInputId: string
): readonly PendingOfflineOrganicInputDraft[] {
  const storage = getOfflineDraftStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_ORGANIC_INPUTS_KEY);
    const existing: PendingOfflineOrganicInputDraft[] = raw
      ? (JSON.parse(raw) as PendingOfflineOrganicInputDraft[])
      : [];
    const updated = Array.isArray(existing)
      ? existing.filter(
          (e) => !(e.tenantId === tenantId && e.clientInputId === clientInputId)
        )
      : [];
    storage.setItem(OFFLINE_ORGANIC_INPUTS_KEY, JSON.stringify(updated));
    return updated.filter((e) => e.tenantId === tenantId);
  } catch {
    return [];
  }
}


