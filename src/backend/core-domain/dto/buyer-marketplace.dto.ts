import type {
  FarmerFriendlyFeedback,
  MultilingualMessage,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import type { AuthenticatedFarmerSessionResponseDto } from './core-domain.dto';
import type {
  ProduceQualityGrade,
  QualityDeclarationType,
} from './harvest-produce.dto';
import type {
  MarketplaceContactPreference,
  MarketplaceDeliveryOption,
  MarketplacePriceUnit,
  MarketplacePricingMode,
  MarketplaceQuantityUnit,
  MarketplaceUnitDimension,
} from './marketplace.dto';

export type BuyerType =
  | 'INDIVIDUAL'
  | 'RETAILER'
  | 'WHOLESALER'
  | 'FOOD_PROCESSOR'
  | 'EXPORTER'
  | 'RESTAURANT_HOTEL'
  | 'INSTITUTIONAL_BUYER'
  | 'OTHER';

export type BuyerVerificationStatus =
  | 'UNVERIFIED'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED';

export type BuyerProfileStatus = 'ACTIVE' | 'DEACTIVATED' | 'SUSPENDED';

export type BuyerProduceCategory =
  | 'VEGETABLES'
  | 'FRUITS'
  | 'GRAINS_CEREALS'
  | 'PULSES'
  | 'SPICES'
  | 'OILSEEDS'
  | 'ORGANIC_PRODUCE'
  | 'OTHER_AGRICULTURAL_PRODUCE';

export type BuyerDiscoverySortBy =
  | 'NEWEST'
  | 'PRICE_ASC'
  | 'PRICE_DESC'
  | 'QTY_DESC'
  | 'NEAREST';

export type MarketplaceEnquiryStatus =
  | 'SUBMITTED'
  | 'VIEWED'
  | 'RESPONDED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED';

export type EnquiryPreferredContactMethod =
  | 'PLATFORM_INQUIRY_ONLY'
  | 'PHONE_CALLBACK_REQUEST'
  | 'WHATSAPP_CALLBACK_REQUEST'
  | 'EMAIL_REPLY';

export type EnquiryResponseType =
  | 'FARMER_RESPONSE'
  | 'DECLINE_NOTE'
  | 'CANCELLATION_NOTE'
  | 'FOLLOW_UP'
  | 'MODERATION_NOTE';

export type InAppNotificationType =
  | 'NEW_ENQUIRY_RECEIVED'
  | 'FARMER_RESPONSE_RECEIVED'
  | 'ENQUIRY_DECLINED'
  | 'ENQUIRY_CANCELLED'
  | 'BUYER_MODERATION_NOTICE'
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
  | 'ORDER_DISPUTE_UPDATED'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_SUCCESSFUL'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_RECEIVED'
  | 'REFUND_INITIATED'
  | 'REFUND_COMPLETED'
  | 'REFUND_FAILED'
  | 'SETTLEMENT_APPROVED'
  | 'SETTLEMENT_PROCESSED'
  | 'SETTLEMENT_FAILED'
  | 'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED'
  | 'BANK_VERIFICATION_COMPLETED'
  | 'PAYOUT_INITIATED'
  | 'PAYOUT_SUCCESSFUL'
  | 'PAYOUT_FAILED'
  | 'SETTLEMENT_DISCREPANCY'
  | 'SHIPMENT_CREATED'
  | 'TRANSPORTER_ASSIGNED'
  | 'PICKUP_SCHEDULED'
  | 'PICKUP_CONFIRMED'
  | 'SHIPMENT_DISPATCHED'
  | 'SHIPMENT_DELAYED'
  | 'SHIPMENT_ARRIVED'
  | 'DELIVERY_AWAITING_CONFIRMATION'
  | 'DELIVERY_CONFIRMED'
  | 'PARTIAL_DELIVERY_RECORDED'
  | 'DELIVERY_FAILED'
  | 'DELIVERY_DISPUTE_UPDATED'
  | 'CERTIFICATION_DOC_MISSING'
  | 'CERTIFICATION_APPLICATION_SUBMITTED'
  | 'CERTIFICATION_INSPECTION_SCHEDULED'
  | 'CERTIFICATION_CORRECTIVE_ACTION_DUE'
  | 'CERTIFICATION_DECISION_UPDATED'
  | 'CERTIFICATION_EXPIRY_REMINDER'
  | 'CERTIFICATION_RENEWAL_REMINDER'
  | 'FARMER_GROUP_MEMBERSHIP_UPDATED'
  | 'GOVERNMENT_SCHEME_DEADLINE_ALERT'
  | 'INPUT_SELLER_VERIFICATION_UPDATED'
  | 'INPUT_PRODUCT_REVIEW_UPDATED'
  | 'INPUT_ORDER_PLACED'
  | 'INPUT_ORDER_CONFIRMED'
  | 'INPUT_BULK_RFQ_RECEIVED'
  | 'INPUT_BULK_QUOTATION_RECEIVED'
  | 'INPUT_COMPLAINT_UPDATED'
  | 'FPO_REGISTRATION_UPDATED'
  | 'FPO_MEMBERSHIP_INVITED'
  | 'FPO_CONSENT_UPDATED'
  | 'FPO_PROCUREMENT_DISTRIBUTION_UPDATED'
  | 'FPO_COLLECTION_SCHEDULED'
  | 'FPO_PRODUCE_AGGREGATED'
  | 'FPO_COLLECTIVE_LISTING_PUBLISHED'
  | 'FPO_FINANCIAL_STATEMENT_PUBLISHED'
  | 'FPO_GOVERNANCE_APPROVAL_UPDATED'
  | 'SUBSCRIPTION_TRIAL_STARTED'
  | 'SUBSCRIPTION_TRIAL_EXPIRY_APPROACHING'
  | 'SUBSCRIPTION_TRIAL_EXPIRED'
  | 'SUBSCRIPTION_ACTIVATED'
  | 'SUBSCRIPTION_PAYMENT_PENDING'
  | 'SUBSCRIPTION_PAYMENT_SUCCESSFUL'
  | 'SUBSCRIPTION_PAYMENT_FAILED'
  | 'SUBSCRIPTION_RENEWAL_APPROACHING'
  | 'SUBSCRIPTION_RENEWAL_COMPLETED'
  | 'SUBSCRIPTION_CANCELLED'
  | 'SUBSCRIPTION_SUSPENDED'
  | 'SUBSCRIPTION_PLAN_CHANGED'
  | 'SUBSCRIPTION_USAGE_APPROACHING_LIMIT'
  | 'SUBSCRIPTION_USAGE_LIMIT_REACHED'
  | 'DISPUTE_SUBMITTED'
  | 'DISPUTE_FARMER_RESPONSE_REQUIRED'
  | 'DISPUTE_FARMER_RESPONSE_RECEIVED'
  | 'DISPUTE_BUYER_RESPONSE_REQUIRED'
  | 'DISPUTE_EVIDENCE_REQUESTED'
  | 'DISPUTE_ESCALATED'
  | 'DISPUTE_RESOLUTION_PROPOSED'
  | 'DISPUTE_RESOLUTION_DECIDED'
  | 'RETURN_REQUEST_DECIDED'
  | 'RETURN_PICKUP_SCHEDULED'
  | 'DISPUTE_REFUND_INITIATED'
  | 'DISPUTE_REFUND_COMPLETED_OR_FAILED'
  | 'DISPUTE_CLOSED'
  | 'CROP_CYCLE_CREATED'
  | 'CROP_CYCLE_STATUS_CHANGED'
  | 'FARM_ACTIVITY_RECORDED'
  | 'IRRIGATION_ACTIVITY_RECORDED'
  | 'FERTILISER_ACTIVITY_RECORDED'
  | 'PEST_INSPECTION_ACTIVITY_RECORDED'
  | 'HARVEST_RECORDED'
  | 'REMINDER_DUE'
  | 'REMINDER_OVERDUE'
  | 'REMINDER_SNOOZED'
  | 'IRRIGATION_REMINDER_DUE'
  | 'FERTILISER_REMINDER_DUE'
  | 'PEST_INSPECTION_REMINDER_DUE'
  | 'HARVEST_READINESS_REMINDER_DUE'
  | 'FPO_GROUP_ANNOUNCEMENT_POSTED'
  | 'QUOTA_WARNING_ALERT'
  | 'ACCOUNT_SECURITY_NOTICE'
  | 'WEATHER_HEAVY_RAIN_ALERT'
  | 'WEATHER_HEAT_ALERT'
  | 'WEATHER_COLD_ALERT'
  | 'WEATHER_STRONG_WIND_ALERT'
  | 'WEATHER_SEVERE_STORM_ALERT';

export type SavedListingAvailabilityStatus =
  | 'AVAILABLE'
  | 'UNAVAILABLE_SOLD_OUT'
  | 'UNAVAILABLE_WITHDRAWN'
  | 'UNAVAILABLE_PAUSED'
  | 'UNAVAILABLE_REMOVED';

// ============================================================================
// 1. BUYER AUTH & PROFILE DTOs
// ============================================================================
export interface RequestBuyerOtpDto {
  readonly phoneE164: string;
  readonly clientDeviceFingerprint?: string;
  readonly idempotencyKey?: string;
  readonly preferredLocale?: SupportedFarmerLocale;
}

export interface RequestBuyerOtpResponseDto {
  readonly challengeId: string;
  readonly maskedPhone: string;
  readonly otpDeliveryMode: 'MOCK' | 'SMS';
  readonly deliveryStatus: 'MOCK_DISPLAY_ONLY' | 'SMS_ACCEPTED_BY_PROVIDER';
  readonly genericStatus: string;
  readonly message: string;
  readonly expiresInSeconds: number;
  readonly resendCooldownSeconds: number;
  readonly demoOtpLabel?: 'Development Demo OTP — Not an SMS';
  readonly demoOtpCode?: string;
}

export interface RegisterBuyerWithOtpDto {
  readonly challengeId: string;
  readonly phoneE164: string;
  readonly otpCode: string;
  readonly fullName?: string;
  readonly email?: string;
  readonly buyerType?: BuyerType;
  readonly businessName?: string;
  readonly gstinOrRegNumber?: string;
  readonly stateCode?: string;
  readonly stateName?: string;
  readonly districtName?: string;
  readonly talukaOrCity?: string;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly preferredProduceCategories?: readonly BuyerProduceCategory[];
  readonly preferredSourcingRegions?: readonly string[];
  readonly clientDeviceFingerprint?: string;
  readonly sessionTtlSeconds?: number;
}

export interface CreateBuyerProfileRequestDto {
  readonly fullName: string;
  readonly email?: string;
  readonly buyerType: BuyerType;
  readonly businessName?: string;
  readonly gstinOrRegNumber?: string;
  readonly stateCode?: string;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaOrCity: string;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly preferredProduceCategories?: readonly BuyerProduceCategory[];
  readonly preferredSourcingRegions?: readonly string[];
  readonly makeDefault?: boolean;
}

export interface UpdateBuyerProfileRequestDto {
  readonly fullName?: string;
  readonly email?: string | null;
  readonly buyerType?: BuyerType;
  readonly businessName?: string | null;
  readonly gstinOrRegNumber?: string | null;
  readonly stateCode?: string | null;
  readonly stateName?: string;
  readonly districtName?: string;
  readonly talukaOrCity?: string;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly preferredProduceCategories?: readonly BuyerProduceCategory[];
  readonly preferredSourcingRegions?: readonly string[];
}

export interface DeactivateBuyerProfileRequestDto {
  readonly reason?: string;
}

export interface BuyerProfileResponseDto {
  readonly id: string;
  readonly tenantId: string;
  readonly profileCode: string;
  readonly publicDisplayId: string;
  readonly fullName: string;
  readonly phoneE164: string;
  readonly maskedPhone: string;
  readonly email: string | null;
  readonly buyerType: BuyerType;
  readonly businessName: string | null;
  readonly gstinOrRegNumber: string | null;
  readonly verificationStatus: BuyerVerificationStatus;
  readonly verificationNotes: string | null;
  readonly verifiedAt: string | null;
  readonly stateCode: string | null;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaOrCity: string;
  readonly preferredLocale: SupportedFarmerLocale;
  readonly preferredProduceCategories: readonly BuyerProduceCategory[];
  readonly preferredSourcingRegions: readonly string[];
  readonly isDefault: boolean;
  readonly profileStatus: BuyerProfileStatus;
  readonly deactivatedAt: string | null;
  readonly deactivationReason: string | null;
  readonly moderationFlag: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface BuyerRegistrationSessionResponseDto {
  readonly session: AuthenticatedFarmerSessionResponseDto;
  readonly buyerProfile: BuyerProfileResponseDto;
  readonly profiles: readonly BuyerProfileResponseDto[];
  readonly hasFarmerWorkspace: boolean;
  readonly hasBuyerWorkspace: boolean;
  readonly feedback: FarmerFriendlyFeedback;
}

export interface BuyerAccountOverviewResponseDto {
  readonly activeProfile: BuyerProfileResponseDto | null;
  readonly profiles: readonly BuyerProfileResponseDto[];
  readonly hasFarmerWorkspace: boolean;
  readonly hasBuyerWorkspace: boolean;
  readonly farmerWorkspaces: ReadonlyArray<{
    readonly tenantId: string;
    readonly workspaceName: string;
    readonly membershipRole: string;
    readonly associatedFarmCount: number;
  }>;
  readonly buyerWorkspaceTenantId: string | null;
  readonly unreadNotificationCount: number;
}

export interface SwitchToFarmerModeRequestDto {
  readonly farmerName?: string;
  readonly villageOrFarmGroupName?: string;
  readonly targetFarmerTenantId?: string;
  readonly preferredLocale?: SupportedFarmerLocale;
}

// ============================================================================
// 2. BUYER MARKETPLACE DISCOVERY & LISTING DETAIL DTOs
// ============================================================================
export interface BuyerDiscoveryQueryDto {
  readonly search?: string;
  readonly cropName?: string;
  readonly variety?: string;
  readonly category?: BuyerProduceCategory;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly state?: string;
  readonly district?: string;
  readonly taluka?: string;
  readonly location?: string;
  readonly unit?: MarketplaceQuantityUnit;
  readonly minAvailableKg?: number;
  readonly maxMinOrderKg?: number;
  readonly minPriceInr?: number;
  readonly maxPriceInr?: number;
  readonly priceUnit?: MarketplacePriceUnit;
  readonly availableOnDate?: string;
  readonly publishedSinceDays?: number;
  readonly verifiedOnly?: boolean;
  readonly sortBy?: BuyerDiscoverySortBy;
  readonly buyerProfileId?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export interface BuyerListingMediaPublicDto {
  readonly id: string;
  readonly listingId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaKind: 'IMAGE' | 'VIDEO';
  readonly sizeBytes: number;
  readonly caption: string | null;
  readonly displayOrder: number;
  readonly isPrimary: boolean;
  readonly createdAt: string;
  readonly contentUrl: string;
  readonly streamUrl: string;
  readonly playbackTokenUrl: string;
}

export interface BuyerDiscoveryListingCardDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly listingCode: string;
  readonly displayTitle: string;
  readonly description: string | null;
  readonly listingLocale: SupportedFarmerLocale;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly produceCategory: BuyerProduceCategory;
  readonly harvestDate: string;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityDeclarationType: QualityDeclarationType;
  readonly qualityNotes: string | null;
  readonly organicClaimLabel?:
    | 'CONVENTIONAL'
    | 'ORGANIC_PRACTICES_DECLARED'
    | 'IN_CONVERSION'
    | 'PGS_CERTIFIED'
    | 'NPOP_CERTIFIED';
  readonly verifiedCertificateNumber?: string | null;
  readonly verifiedCertificationScheme?: 'PGS_INDIA' | 'NPOP' | null;
  readonly verifiedCertificationAuthority?: string | null;
  readonly verifiedCertificateValidUntil?: string | null;
  readonly organicClaimNote?: string | null;
  readonly isVerifiedListing: boolean;
  readonly verificationBasis:
    | 'CERTIFIED_QUALITY'
    | 'GOVT_LAND_RECORD_VERIFIED'
    | 'LAND_DOCUMENT_VERIFIED'
    | 'FARMER_DECLARED';
  readonly availableQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly minimumOrderQuantity: number | null;
  readonly minimumOrderUnit: MarketplaceQuantityUnit | null;
  readonly expectedPriceInr: number;
  readonly priceUnit: MarketplacePriceUnit;
  readonly normalizedPricePerKgInr: number | null;
  readonly pricingMode: MarketplacePricingMode;
  readonly availableFromDate: string;
  readonly availableUntilDate: string | null;
  readonly pickupStateName: string | null;
  readonly pickupDistrictName: string | null;
  readonly pickupTalukaName: string | null;
  readonly pickupVillageName: string | null;
  readonly pickupLocationLabel: string;
  readonly deliveryOption: MarketplaceDeliveryOption;
  readonly contactPreference: MarketplaceContactPreference;
  readonly publishedAt: string | null;
  readonly updatedAt: string;
  readonly farmerDisplayName: string;
  readonly farmDisplayAlias: string;
  readonly traceability: {
    readonly farmPublicDisplayId: string;
    readonly plotPublicDisplayId: string;
    readonly harvestPublicDisplayId: string;
    readonly produceLotPublicDisplayId: string;
  };
  readonly primaryMediaId: string | null;
  readonly primaryMediaMimeType: string | null;
  readonly primaryMediaContentUrl: string | null;
  readonly mediaCount: number;
  readonly isSaved: boolean;
}

export interface BuyerDiscoveryResponseDto {
  readonly items: readonly BuyerDiscoveryListingCardDto[];
  readonly totalCount: number;
  readonly totalReturned: number;
  readonly limit: number;
  readonly offset: number;
  readonly hasMore: boolean;
  readonly appliedSortBy: BuyerDiscoverySortBy;
}

export interface BuyerCategorySummaryDto {
  readonly category: BuyerProduceCategory;
  readonly count: number;
}

export interface BuyerMarketplaceHomeResponseDto {
  readonly activeProfile: BuyerProfileResponseDto | null;
  readonly totalPublishedListings: number;
  readonly categories: readonly BuyerCategorySummaryDto[];
  readonly recentlyPublished: readonly BuyerDiscoveryListingCardDto[];
  readonly nearBuyerLocation: readonly BuyerDiscoveryListingCardDto[];
  readonly verifiedListings: readonly BuyerDiscoveryListingCardDto[];
  readonly savedListingsCount: number;
  readonly recentEnquiriesCount: number;
  readonly unreadNotificationCount: number;
}

export interface BuyerListingDetailResponseDto
  extends BuyerDiscoveryListingCardDto {
  readonly cropSeason: string;
  readonly lotStorageType: string | null;
  readonly media: readonly BuyerListingMediaPublicDto[];
}

export interface BuyerMediaPlaybackTokenResponseDto {
  readonly mediaId: string;
  readonly listingId: string;
  readonly playbackToken: string;
  readonly streamUrl: string;
  readonly contentUrl: string;
  readonly expiresAtIso: string;
  readonly expiresInSeconds: number;
}

// ============================================================================
// 3. SAVED LISTINGS (FAVOURITES) DTOs
// ============================================================================
export interface SaveBuyerListingRequestDto {
  readonly listingId: string;
  readonly buyerProfileId?: string;
  readonly notes?: string;
}

export interface BuyerSavedListingItemDto {
  readonly savedId: string;
  readonly buyerProfileId: string;
  readonly listingId: string;
  readonly listingPublicDisplayId: string;
  readonly displayTitle: string;
  readonly cropName: string;
  readonly qualityGrade: ProduceQualityGrade | null;
  readonly expectedPriceInr: number | null;
  readonly priceUnit: MarketplacePriceUnit | null;
  readonly pricingMode: MarketplacePricingMode | null;
  readonly availableQuantity: number | null;
  readonly unit: MarketplaceQuantityUnit | null;
  readonly pickupLocationLabel: string | null;
  readonly pickupDistrictName: string | null;
  readonly pickupStateName: string | null;
  readonly primaryMediaId: string | null;
  readonly primaryMediaContentUrl: string | null;
  readonly availabilityStatus: SavedListingAvailabilityStatus;
  readonly isAvailable: boolean;
  readonly notes: string | null;
  readonly savedAt: string;
}

// ============================================================================
// 4. BUYER <-> FARMER ENQUIRY DTOs
// ============================================================================
export interface SubmitEnquiryRequestDto {
  readonly listingId: string;
  readonly buyerProfileId?: string;
  readonly clientEnquiryId?: string;
  readonly requestedQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly expectedPriceInr?: number | null;
  readonly priceUnit?: MarketplacePriceUnit | null;
  readonly requestQuotationOnly?: boolean;
  readonly buyerMessage: string;
  readonly preferredContactMethod?: EnquiryPreferredContactMethod;
  readonly shareBuyerContactConsent?: boolean;
}

export interface RespondEnquiryRequestDto {
  readonly message: string;
  readonly quotedPriceInr?: number | null;
  readonly quotedPriceUnit?: MarketplacePriceUnit | null;
  readonly availableQuantityNote?: string;
  readonly shareFarmerContactConsent?: boolean;
}

export interface DeclineEnquiryRequestDto {
  readonly reason: string;
}

export interface CancelEnquiryRequestDto {
  readonly reason?: string;
}

export interface ModerateBuyerOrEnquiryRequestDto {
  readonly action: 'FLAG' | 'SUSPEND_PROFILE' | 'CLEAR_FLAG';
  readonly notes: string;
}

export interface MarketplaceEnquiryResponseItemDto {
  readonly id: string;
  readonly enquiryId: string;
  readonly responderRole: 'FARMER' | 'BUYER' | 'MODERATOR';
  readonly responderDisplayName: string;
  readonly responseType: EnquiryResponseType;
  readonly quotedPriceInr: number | null;
  readonly quotedPriceUnit: MarketplacePriceUnit | null;
  readonly availableQuantityNote: string | null;
  readonly message: string;
  readonly shareContactConsent: boolean;
  readonly createdAt: string;
}

export interface MarketplaceEnquiryCounterpartyDto {
  readonly buyerPublicDisplayId: string;
  readonly buyerFullName: string;
  readonly buyerType: BuyerType;
  readonly buyerBusinessName: string | null;
  readonly buyerVerificationStatus: BuyerVerificationStatus;
  readonly buyerLocationLabel: string;
  readonly buyerContactShared: boolean;
  readonly buyerPhoneE164: string | null;
  readonly buyerEmail: string | null;
  readonly farmerDisplayName: string;
  readonly farmDisplayAlias: string;
  readonly farmPublicDisplayId: string;
  readonly pickupLocationLabel: string;
  readonly farmerContactShared: boolean;
  readonly farmerPhoneE164: string | null;
}

export interface MarketplaceEnquiryDetailDto {
  readonly id: string;
  readonly enquiryCode: string;
  readonly publicDisplayId: string;
  readonly clientEnquiryId: string;
  readonly listingId: string;
  readonly listingPublicDisplayId: string;
  readonly listingTitle: string;
  readonly cropName: string;
  readonly buyerProfileId: string;
  readonly requestedQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly expectedPriceInr: number | null;
  readonly priceUnit: MarketplacePriceUnit | null;
  readonly requestQuotationOnly: boolean;
  readonly buyerMessage: string;
  readonly preferredContactMethod: EnquiryPreferredContactMethod;
  readonly buyerContactConsentGranted: boolean;
  readonly farmerContactConsentGranted: boolean;
  readonly enquiryStatus: MarketplaceEnquiryStatus;
  readonly viewedAt: string | null;
  readonly respondedAt: string | null;
  readonly declinedAt: string | null;
  readonly cancelledAt: string | null;
  readonly statusReason: string | null;
  readonly moderationFlag: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
  readonly counterparty: MarketplaceEnquiryCounterpartyDto;
  readonly responses: readonly MarketplaceEnquiryResponseItemDto[];
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface EnquiryListResponseDto {
  readonly items: readonly MarketplaceEnquiryDetailDto[];
  readonly totalCount: number;
  readonly summary: {
    readonly total: number;
    readonly submittedCount: number;
    readonly viewedCount: number;
    readonly respondedCount: number;
    readonly declinedCount: number;
    readonly cancelledCount: number;
  };
}

// ============================================================================
// 5. IN-APP NOTIFICATION DTOs
// ============================================================================
export interface InAppNotificationDto {
  readonly id: string;
  readonly recipientRole:
    | 'BUYER'
    | 'FARMER'
    | 'MODERATOR'
    | 'FPO_MANAGER'
    | 'TRANSPORTER'
    | 'PLATFORM_ADMIN'
    | 'WORKER';
  readonly notificationType: InAppNotificationType;
  readonly category?: string;
  readonly priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  readonly sourceEventType?: string | null;
  readonly entityType: string;
  readonly entityId: string;
  readonly farmId?: string | null;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly reminderScheduleId?: string | null;
  readonly reminderOccurrenceId?: string | null;
  readonly actionUrl?: string | null;
  readonly titleKey: string;
  readonly bodyKey: string;
  readonly localizedTitle: MultilingualMessage;
  readonly localizedBody: MultilingualMessage;
  readonly title: string;
  readonly body: string;
  readonly previewText: string;
  readonly channelDispatchStatus: Record<string, unknown>;
  readonly isRead: boolean;
  readonly readAt: string | null;
  readonly isArchived?: boolean;
  readonly syncSource?: 'SERVER_CONFIRMED' | 'LOCAL_QUEUED';
  readonly createdAt: string;
}

export interface NotificationsListResponseDto {
  readonly items: readonly InAppNotificationDto[];
  readonly unreadCount: number;
  readonly totalCount: number;
  readonly overdueRemindersCount?: number;
  readonly unreadByCategory?: Readonly<Record<string, number>>;
  readonly serverTimeIso?: string;
}
