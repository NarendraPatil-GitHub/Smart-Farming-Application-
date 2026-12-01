import { FarmerFriendlyFeedback } from '../common/farmer-ux-feedback';
import { ActivityPhotoAttachmentInputDto } from './crop-activity.dto';

export type AgriculturalUnitType =
  | 'KG'
  | 'GRAM'
  | 'QUINTAL'
  | 'METRIC_TONNE'
  | 'PIECE_UNIT'
  | 'CRATE'
  | 'OTHER';

export type AgriculturalUnitDimension = 'WEIGHT_MASS' | 'COUNT_CONTAINER';

export type HarvestEventType =
  | 'MAIN_HARVEST'
  | 'PARTIAL_HARVEST'
  | 'SUBSEQUENT_HARVEST';

export type HarvestingMethodType =
  | 'MANUAL_HAND'
  | 'MECHANIZED_HARVESTER'
  | 'COMBINED'
  | 'OTHER';

export type ProduceQualityGrade =
  | 'GRADE_A'
  | 'GRADE_B'
  | 'GRADE_C'
  | 'OTHER'
  | 'NOT_GRADED';

export type QualityDeclarationType =
  | 'FARMER_SELF_DECLARED'
  | 'VERIFIED_CERTIFIED';

export type ProduceLotSeparationBasis =
  | 'QUALITY'
  | 'SIZE'
  | 'STORAGE'
  | 'PACKAGING'
  | 'INTENDED_DESTINATION'
  | 'GENERAL';

export type ProduceLotLifecycleStatus =
  | 'HARVESTED'
  | 'STORED'
  | 'RESERVED'
  | 'SOLD'
  | 'DISPATCHED'
  | 'CLOSED';

export type ProduceStorageType =
  | 'FARM_STORAGE'
  | 'WAREHOUSE'
  | 'COLD_STORAGE'
  | 'OTHER';

export interface HarvestPhotoResponseDto {
  readonly photoId: string;
  readonly parentId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
  readonly caption: string | null;
  readonly presignedDownloadUrl: string;
  readonly presignedExpiresInSeconds: number;
  readonly createdAtIso: string;
}

export interface CreateHarvestRequestDto {
  readonly farmId?: string;
  readonly plotId: string;
  readonly cropCycleId: string;
  readonly clientHarvestId?: string;
  readonly cropName?: string;
  readonly varietyOrSeedName?: string | null;
  readonly harvestDate: string; // YYYY-MM-DD
  readonly harvestType?: HarvestEventType;
  readonly quantity: number;
  readonly unit: AgriculturalUnitType;
  readonly estimatedQualityGrade?: ProduceQualityGrade;
  readonly harvestingMethod?: HarvestingMethodType | null;
  readonly labourCount?: number | null;
  readonly harvestCostInr?: number | null;
  readonly harvestNotes: string;
  readonly additionalNotes?: string | null;
  readonly photos?: readonly ActivityPhotoAttachmentInputDto[];
}

export interface UpdateHarvestRequestDto {
  readonly harvestDate?: string;
  readonly harvestType?: HarvestEventType;
  readonly quantity?: number;
  readonly unit?: AgriculturalUnitType;
  readonly estimatedQualityGrade?: ProduceQualityGrade;
  readonly harvestingMethod?: HarvestingMethodType | null;
  readonly labourCount?: number | null;
  readonly harvestCostInr?: number | null;
  readonly harvestNotes?: string;
  readonly additionalNotes?: string | null;
  readonly photos?: readonly ActivityPhotoAttachmentInputDto[];
}

export interface HarvestQuantityReconciliationDto {
  readonly unit: AgriculturalUnitType;
  readonly unitDimension: AgriculturalUnitDimension;
  readonly totalHarvestedQuantity: number;
  readonly allocatedToLotsQuantity: number;
  readonly availableForLotQuantity: number;
  readonly totalHarvestedKgEquivalent: number | null;
  readonly allocatedToLotsKgEquivalent: number | null;
  readonly availableForLotKgEquivalent: number | null;
  readonly lotCount: number;
}

export interface HarvestRecordResponseDto {
  readonly harvestId: string;
  readonly tenantId: string;
  readonly farmId: string;
  readonly parcelId: string;
  readonly plotId: string;
  readonly cropCycleId: string;
  readonly harvestCode: string;
  readonly publicDisplayId: string;
  readonly clientHarvestId: string;
  readonly cropName: string;
  readonly varietyOrSeedName: string | null;
  readonly harvestDate: string;
  readonly harvestType: HarvestEventType;
  readonly farmerFriendlyHarvestTypeLabel: string;
  readonly quantity: number;
  readonly unit: AgriculturalUnitType;
  readonly unitDimension: AgriculturalUnitDimension;
  readonly estimatedQualityGrade: ProduceQualityGrade;
  readonly farmerFriendlyQualityLabel: string;
  readonly qualityDeclarationType: QualityDeclarationType;
  readonly farmerFriendlyQualityDeclarationLabel: string;
  readonly harvestingMethod: HarvestingMethodType | null;
  readonly labourCount: number | null;
  readonly harvestCostInr: number | null;
  readonly harvestNotes: string;
  readonly additionalNotes: string | null;
  readonly linkedFarmActivityId: string | null;
  readonly reconciliation: HarvestQuantityReconciliationDto;
  readonly photos: readonly HarvestPhotoResponseDto[];
  readonly syncStatus: 'SYNCHRONIZED' | 'PENDING_SYNC';
  readonly deduplicatedRetry: boolean;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface CreateProduceLotRequestDto {
  readonly harvestId: string;
  readonly clientLotId?: string;
  readonly quantity: number;
  readonly unit: AgriculturalUnitType;
  readonly separationBasis?: ProduceLotSeparationBasis;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly qualityNotes?: string | null;
  readonly visualQualityObservations?: string | null;
  readonly cropSpecificQualityAttributes?: Record<string, string | number | boolean> | null;
  readonly storageType?: ProduceStorageType | null;
  readonly storageLocationName?: string | null;
  readonly storageDate?: string | null;
  readonly packagingType?: string | null;
  readonly bagOrCrateCount?: number | null;
  readonly storageNotes?: string | null;
  readonly intendedDestination?: string | null;
  readonly farmerNotes?: string | null;
  readonly photos?: readonly ActivityPhotoAttachmentInputDto[];
}

export interface UpdateProduceLotRequestDto {
  readonly quantity?: number;
  readonly unit?: AgriculturalUnitType;
  readonly separationBasis?: ProduceLotSeparationBasis;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly qualityNotes?: string | null;
  readonly visualQualityObservations?: string | null;
  readonly cropSpecificQualityAttributes?: Record<string, string | number | boolean> | null;
  readonly lotStatus?: ProduceLotLifecycleStatus;
  readonly intendedDestination?: string | null;
  readonly farmerNotes?: string | null;
  readonly photos?: readonly ActivityPhotoAttachmentInputDto[];
}

export interface UpdateProduceLotStorageRequestDto {
  readonly storageType: ProduceStorageType | null;
  readonly storageLocationName?: string | null;
  readonly storageDate?: string | null;
  readonly packagingType?: string | null;
  readonly bagOrCrateCount?: number | null;
  readonly storageNotes?: string | null;
  readonly lotStatus?: 'HARVESTED' | 'STORED' | 'CLOSED';
}

export interface ProduceLotResponseDto {
  readonly lotId: string;
  readonly tenantId: string;
  readonly farmId: string;
  readonly parcelId: string;
  readonly plotId: string;
  readonly cropCycleId: string;
  readonly harvestId: string;
  readonly lotCode: string;
  readonly publicDisplayId: string;
  readonly clientLotId: string;
  readonly cropName: string;
  readonly varietyOrSeedName: string | null;
  readonly harvestDate: string;
  readonly quantity: number;
  readonly unit: AgriculturalUnitType;
  readonly unitDimension: AgriculturalUnitDimension;
  readonly quantityKgEquivalent: number | null;
  readonly separationBasis: ProduceLotSeparationBasis;
  readonly qualityGrade: ProduceQualityGrade;
  readonly farmerFriendlyQualityLabel: string;
  readonly qualityDeclarationType: QualityDeclarationType;
  readonly farmerFriendlyQualityDeclarationLabel: string;
  readonly qualityNotes: string | null;
  readonly visualQualityObservations: string | null;
  readonly cropSpecificQualityAttributes: Record<string, string | number | boolean>;
  readonly lotStatus: ProduceLotLifecycleStatus;
  readonly farmerFriendlyStatusLabel: string;
  readonly storageType: ProduceStorageType | null;
  readonly farmerFriendlyStorageTypeLabel: string | null;
  readonly storageLocationName: string | null;
  readonly storageDate: string | null;
  readonly packagingType: string | null;
  readonly bagOrCrateCount: number | null;
  readonly storageNotes: string | null;
  readonly intendedDestination: string | null;
  readonly farmerNotes: string | null;
  readonly photos: readonly HarvestPhotoResponseDto[];
  readonly deduplicatedRetry: boolean;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface HarvestFilterQueryDto {
  readonly farmId?: string;
  readonly plotId?: string;
  readonly cropCycleId?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface ProduceLotFilterQueryDto {
  readonly farmId?: string;
  readonly plotId?: string;
  readonly cropCycleId?: string;
  readonly harvestId?: string;
  readonly status?: ProduceLotLifecycleStatus;
  readonly storageType?: ProduceStorageType;
  readonly qualityGrade?: ProduceQualityGrade;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface ProduceInventoryOverviewDto {
  readonly totalHarvestCount: number;
  readonly totalProduceLotCount: number;
  readonly totalHarvestedWeightKg: number;
  readonly totalAllocatedToLotsWeightKg: number;
  readonly totalAvailableForLotsWeightKg: number;
  readonly totalStoredWeightKg: number;
  readonly totalRemainingActiveLotWeightKg: number;
  readonly totalHarvestedContainerCount: number;
  readonly totalAllocatedToLotsContainerCount: number;
  readonly totalAvailableForLotsContainerCount: number;
  readonly totalStoredContainerCount: number;
  readonly totalRemainingActiveLotContainerCount: number;
}
