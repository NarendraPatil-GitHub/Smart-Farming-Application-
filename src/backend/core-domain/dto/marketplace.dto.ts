import type {
  FarmerFriendlyFeedback,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import type {
  ProduceLotLifecycleStatus,
  ProduceQualityGrade,
  QualityDeclarationType,
} from './harvest-produce.dto';
import type {
  CertificationSchemeType,
  OrganicMarketplaceClaimLabel,
} from './organic-certification.dto';

export type MarketplaceQuantityUnit =
  | 'KG'
  | 'GRAM'
  | 'QUINTAL'
  | 'METRIC_TONNE'
  | 'LITRE'
  | 'MILLILITRE'
  | 'PIECE_UNIT'
  | 'CRATE'
  | 'OTHER';

export type MarketplaceUnitDimension =
  | 'WEIGHT_MASS'
  | 'VOLUME'
  | 'COUNT_CONTAINER';

export type MarketplacePriceUnit =
  | 'PER_KG'
  | 'PER_QUINTAL'
  | 'PER_METRIC_TONNE'
  | 'PER_GRAM'
  | 'PER_LITRE'
  | 'PER_CRATE'
  | 'PER_PIECE_UNIT'
  | 'PER_LOT'
  | 'OTHER';

export type MarketplacePricingMode = 'FIXED' | 'NEGOTIABLE';

export type MarketplaceDeliveryOption =
  | 'FARM_GATE_PICKUP'
  | 'LOCAL_DELIVERY_POSSIBLE'
  | 'MANDI_DROP_POSSIBLE'
  | 'BUYER_ARRANGED_TRANSPORT';

export type MarketplaceContactPreference =
  | 'PLATFORM_INQUIRY_ONLY'
  | 'PHONE_CALLBACK_REQUEST'
  | 'WHATSAPP_CALLBACK_REQUEST';

export type MarketplaceListingStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'PUBLISHED'
  | 'PAUSED'
  | 'SOLD_OUT'
  | 'WITHDRAWN'
  | 'ARCHIVED'
  | 'REJECTED';

export type MarketplaceLifecycleAction =
  | 'SUBMIT_FOR_REVIEW'
  | 'PUBLISH'
  | 'PAUSE'
  | 'RESUME'
  | 'MARK_SOLD_OUT'
  | 'WITHDRAW'
  | 'ARCHIVE'
  | 'RETURN_TO_DRAFT';

export type MarketplaceMediaSourceType =
  | 'LOT_REFERENCE'
  | 'HARVEST_REFERENCE'
  | 'LISTING_UPLOAD';

export interface MarketplaceListingMediaDto {
  readonly id: string;
  readonly listingId: string;
  readonly sourceType: MarketplaceMediaSourceType;
  readonly sourceMediaId: string | null;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaKind: 'IMAGE' | 'VIDEO';
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
  readonly caption: string | null;
  readonly displayOrder: number;
  readonly isPrimary: boolean;
  readonly createdAt: string;
  readonly contentUrl: string;
  readonly streamUrl: string;
}

export interface MarketplaceLotMediaReferenceDto {
  readonly sourceType: 'LOT_REFERENCE' | 'HARVEST_REFERENCE';
  readonly sourceMediaId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly caption: string | null;
  readonly contentUrl: string;
}

export interface EligibleProduceLotForListingDto {
  readonly produceLotId: string;
  readonly lotCode: string;
  readonly publicDisplayId: string;
  readonly lotStatus: ProduceLotLifecycleStatus;
  readonly farmId: string;
  readonly farmDisplayAlias: string;
  readonly landParcelId: string;
  readonly parcelDisplayLabel: string;
  readonly plotId: string;
  readonly plotDisplayAlias: string;
  readonly cropCycleId: string;
  readonly harvestId: string;
  readonly harvestCode: string;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly harvestDate: string;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityDeclarationType: QualityDeclarationType;
  readonly qualityNotes: string | null;
  readonly originalHarvestQuantity: number;
  readonly originalHarvestUnit: string;
  readonly lotQuantity: number;
  readonly lotUnit: MarketplaceQuantityUnit;
  readonly lotUnitDimension: MarketplaceUnitDimension;
  readonly lotNormalizedBaseMilli: number;
  readonly alreadyListedBaseMilli: number;
  readonly remainingAvailableBaseMilli: number;
  readonly remainingAvailableInLotUnit: number;
  readonly activeListingCount: number;
  readonly defaultPickupState: string | null;
  readonly defaultPickupDistrict: string | null;
  readonly defaultPickupTaluka: string | null;
  readonly defaultPickupVillage: string | null;
  readonly defaultPickupLocationLabel: string;
  readonly availableMediaReferences: readonly MarketplaceLotMediaReferenceDto[];
}

export interface CreateMarketplaceListingRequestDto {
  readonly produceLotId: string;
  readonly clientListingId?: string;
  readonly displayTitle: string;
  readonly description?: string;
  readonly listingLocale?: SupportedFarmerLocale;
  readonly availableQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly minimumOrderQuantity?: number | null;
  readonly minimumOrderUnit?: MarketplaceQuantityUnit | null;
  readonly expectedPriceInr: number;
  readonly priceUnit: MarketplacePriceUnit;
  readonly pricingMode?: MarketplacePricingMode;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly qualityNotes?: string;
  readonly availableFromDate: string;
  readonly availableUntilDate?: string | null;
  readonly pickupStateName?: string;
  readonly pickupDistrictName?: string;
  readonly pickupTalukaName?: string;
  readonly pickupVillageName?: string;
  readonly pickupLocationLabel: string;
  readonly deliveryOption?: MarketplaceDeliveryOption;
  readonly contactPreference?: MarketplaceContactPreference;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByFarmer?: boolean;
  readonly numericConfirmationChecked?: boolean;
  readonly submitForReview?: boolean;
  readonly reuseLotPhotoIds?: readonly string[];
  readonly syncStatus?: 'SYNCHRONIZED' | 'PENDING_SYNC';
  readonly organicClaimLabel?: OrganicMarketplaceClaimLabel;
  readonly certificationApplicationId?: string | null;
}

export interface UpdateMarketplaceListingRequestDto {
  readonly displayTitle?: string;
  readonly description?: string | null;
  readonly listingLocale?: SupportedFarmerLocale;
  readonly availableQuantity?: number;
  readonly unit?: MarketplaceQuantityUnit;
  readonly minimumOrderQuantity?: number | null;
  readonly minimumOrderUnit?: MarketplaceQuantityUnit | null;
  readonly expectedPriceInr?: number;
  readonly priceUnit?: MarketplacePriceUnit;
  readonly pricingMode?: MarketplacePricingMode;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly qualityNotes?: string | null;
  readonly availableFromDate?: string;
  readonly availableUntilDate?: string | null;
  readonly pickupStateName?: string | null;
  readonly pickupDistrictName?: string | null;
  readonly pickupTalukaName?: string | null;
  readonly pickupVillageName?: string | null;
  readonly pickupLocationLabel?: string;
  readonly deliveryOption?: MarketplaceDeliveryOption;
  readonly contactPreference?: MarketplaceContactPreference;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByFarmer?: boolean;
  readonly numericConfirmationChecked?: boolean;
  readonly reuseLotPhotoIds?: readonly string[];
  readonly organicClaimLabel?: OrganicMarketplaceClaimLabel;
  readonly certificationApplicationId?: string | null;
}

export interface TransitionMarketplaceListingStatusRequestDto {
  readonly action: MarketplaceLifecycleAction;
  readonly reason?: string;
  readonly voiceConfirmedByFarmer?: boolean;
  readonly numericConfirmationChecked?: boolean;
}

export interface ModerateMarketplaceListingRequestDto {
  readonly decision: 'APPROVE' | 'REJECT';
  readonly moderationNotes?: string;
}

export interface MarketplaceListingResponseDto {
  readonly id: string;
  readonly tenantId: string;
  readonly listingCode: string;
  readonly publicDisplayId: string;
  readonly clientListingId: string;
  readonly farmId: string;
  readonly farmDisplayAlias: string;
  readonly landParcelId: string;
  readonly plotId: string;
  readonly plotDisplayAlias: string;
  readonly cropCycleId: string;
  readonly harvestId: string;
  readonly harvestCode: string;
  readonly produceLotId: string;
  readonly produceLotCode: string;
  readonly produceLotPublicDisplayId: string;
  readonly produceLotStatus: ProduceLotLifecycleStatus;
  readonly lotQuantity: number;
  readonly lotUnit: MarketplaceQuantityUnit;
  readonly lotRemainingAvailableInLotUnit: number;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly harvestDate: string;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityDeclarationType: QualityDeclarationType;
  readonly qualityNotes: string | null;
  readonly organicClaimLabel: OrganicMarketplaceClaimLabel;
  readonly certificationApplicationId: string | null;
  readonly verifiedCertificateNumber: string | null;
  readonly verifiedCertificationScheme: CertificationSchemeType | null;
  readonly verifiedCertificationAuthority: string | null;
  readonly verifiedCertificateValidUntil: string | null;
  readonly organicClaimNote: string | null;
  readonly displayTitle: string;
  readonly description: string | null;
  readonly listingLocale: SupportedFarmerLocale;
  readonly availableQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly reservedBaseMilli: number;
  readonly unreservedBaseMilli: number;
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
  readonly voiceAssistedEntry: boolean;
  readonly voiceConfirmedByFarmer: boolean;
  readonly numericConfirmationChecked: boolean;
  readonly listingStatus: MarketplaceListingStatus;
  readonly submittedForReviewAt: string | null;
  readonly publishedAt: string | null;
  readonly moderatedByUserId: string | null;
  readonly moderatedAt: string | null;
  readonly moderationDecision: 'APPROVED' | 'REJECTED' | null;
  readonly moderationNotes: string | null;
  readonly statusReason: string | null;
  readonly syncStatus: 'SYNCHRONIZED' | 'PENDING_SYNC';
  readonly createdByUserId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
  readonly media: readonly MarketplaceListingMediaDto[];
  readonly farmerFeedback?: FarmerFriendlyFeedback;
}

export interface MarketplaceDashboardSummaryDto {
  readonly totalListings: number;
  readonly publishedCount: number;
  readonly pendingReviewCount: number;
  readonly draftCount: number;
  readonly pausedCount: number;
  readonly soldOutCount: number;
  readonly withdrawnOrArchivedCount: number;
  readonly rejectedCount: number;
  readonly totalActiveListedKgEquivalent: number;
  readonly totalActiveListedLitreEquivalent: number;
  readonly totalActiveListedCountUnits: number;
  readonly eligibleProduceLotsCount: number;
  readonly moderationRequired: boolean;
  readonly actorCanModerate: boolean;
}

export interface MarketplaceDashboardResponseDto {
  readonly summary: MarketplaceDashboardSummaryDto;
  readonly items: readonly MarketplaceListingResponseDto[];
  readonly totalCount: number;
}

export interface MarketplaceListingFilterQueryDto {
  readonly status?: MarketplaceListingStatus | 'ALL' | 'WITHDRAWN_OR_ARCHIVED';
  readonly farmId?: string;
  readonly produceLotId?: string;
  readonly search?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export interface MarketplaceDiscoveryQueryDto {
  readonly search?: string;
  readonly cropName?: string;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly location?: string;
  readonly unit?: MarketplaceQuantityUnit;
  readonly minPriceInr?: number;
  readonly maxPriceInr?: number;
  readonly availableOnDate?: string;
  readonly limit?: number;
  readonly offset?: number;
}

/**
 * Buyer Discovery Readiness DTO (GC-08 ready):
 * Strictly excludes farmer phone numbers, personal user identifiers,
 * and unpublished/draft/rejected/withdrawn/deleted records.
 */
export interface MarketplaceDiscoveryListingDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly listingCode: string;
  readonly displayTitle: string;
  readonly description: string | null;
  readonly listingLocale: SupportedFarmerLocale;
  readonly cropName: string;
  readonly varietySeedName: string | null;
  readonly harvestDate: string;
  readonly qualityGrade: ProduceQualityGrade;
  readonly qualityDeclarationType: QualityDeclarationType;
  readonly qualityNotes: string | null;
  readonly availableQuantity: number;
  readonly unit: MarketplaceQuantityUnit;
  readonly unitDimension: MarketplaceUnitDimension;
  readonly normalizedBaseMilli: number;
  readonly reservedBaseMilli: number;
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
  readonly traceability: {
    readonly farmPublicDisplayId: string;
    readonly plotPublicDisplayId: string;
    readonly harvestPublicDisplayId: string;
    readonly produceLotPublicDisplayId: string;
  };
  readonly mediaCount: number;
}

export interface MarketplaceDiscoveryResponseDto {
  readonly items: readonly MarketplaceDiscoveryListingDto[];
  readonly totalReturned: number;
  readonly limit: number;
  readonly offset: number;
}

export interface MarketplaceMediaPlaybackTokenResponseDto {
  readonly mediaId: string;
  readonly listingId: string;
  readonly playbackToken: string;
  readonly streamUrl: string;
  readonly expiresAtIso: string;
  readonly expiresInSeconds: number;
}

export interface DeleteMarketplaceListingResponseDto {
  readonly listingId: string;
  readonly deleted: true;
  readonly alreadyDeleted: boolean;
  readonly deletedMediaCount: number;
  readonly preservedSharedBlobsCount: number;
  readonly farmerFeedback: FarmerFriendlyFeedback;
}

export interface DeleteMarketplaceMediaResponseDto {
  readonly listingId: string;
  readonly mediaId: string;
  readonly deleted: true;
  readonly alreadyDeleted: boolean;
  readonly binaryRemovedFromStorage: boolean;
  readonly preservedSharedReference: boolean;
  readonly farmerFeedback: FarmerFriendlyFeedback;
}
