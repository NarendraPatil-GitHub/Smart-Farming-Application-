import type { FarmerFriendlyFeedback } from '../common/farmer-ux-feedback';

export type CropCycleLifecycleStatus =
  | 'PLANNED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type CropSeasonType =
  | 'KHARIF'
  | 'RABI'
  | 'ZAID'
  | 'ANNUAL'
  | 'PERENNIAL'
  | 'OTHER';

export type CropCategoryType =
  | 'CEREALS_MILLETS'
  | 'PULSES_OILSEEDS'
  | 'FRUITS_ORCHARD'
  | 'VEGETABLES_HORTICULTURE'
  | 'CASH_CROPS_SPICES'
  | 'FODDER_OTHER';

export type FarmActivityType =
  | 'SOWING_PLANTING'
  | 'IRRIGATION'
  | 'FERTILIZER_APPLICATION'
  | 'ORGANIC_MANURE_APPLICATION'
  | 'PEST_CONTROL'
  | 'DISEASE_MANAGEMENT'
  | 'WEED_CONTROL'
  | 'SOIL_PREPARATION'
  | 'PRUNING'
  | 'LABOUR_ACTIVITY'
  | 'CROP_INSPECTION'
  | 'HARVEST'
  | 'OTHER';

export type IrrigationMethodType =
  | 'DRIP'
  | 'SPRINKLER'
  | 'FLOOD'
  | 'RAINFED'
  | 'OTHER';

export type ActivitySyncStatus = 'SYNCHRONIZED' | 'PENDING_SYNC';

export type FarmActivityScope = 'PLOT_SPECIFIC' | 'FARM_WIDE';

// ============================================================================
// CROP CYCLE DTOs
// ============================================================================
export interface CreateCropCycleRequestDto {
  readonly farmId: string;
  readonly plotId: string;
  readonly cropName: string;
  readonly cropCategory?: CropCategoryType;
  readonly varietyOrSeedName?: string;
  readonly season: CropSeasonType;
  readonly sowingDate: string; // YYYY-MM-DD
  readonly expectedHarvestDate?: string; // YYYY-MM-DD
  readonly initialStatus?: 'PLANNED' | 'ACTIVE';
  readonly notes?: string;
}

export interface UpdateCropCycleRequestDto {
  readonly cropName?: string;
  readonly cropCategory?: CropCategoryType;
  readonly varietyOrSeedName?: string;
  readonly season?: CropSeasonType;
  readonly sowingDate?: string;
  readonly expectedHarvestDate?: string;
  readonly actualHarvestDate?: string;
  readonly targetStatus?: CropCycleLifecycleStatus;
  readonly notes?: string;
}

export interface CropCycleResponseDto {
  readonly cropCycleId: string;
  readonly farmId: string;
  readonly parcelId: string;
  readonly plotId: string;
  readonly cropCycleCode: string;
  readonly publicDisplayId: string;
  readonly cropName: string;
  readonly cropCategory: CropCategoryType;
  readonly varietyOrSeedName: string | null;
  readonly season: CropSeasonType;
  readonly lifecycleStatus: CropCycleLifecycleStatus;
  readonly farmerFriendlyStatusLabel: string;
  readonly sowingDate: string;
  readonly expectedHarvestDate: string | null;
  readonly actualHarvestDate: string | null;
  readonly isNearingHarvest: boolean;
  readonly daysToExpectedHarvest: number | null;
  readonly notes: string | null;
  readonly createdByUserId: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

// ============================================================================
// FARM ACTIVITY & MEDIA (PHOTO / VIDEO) ATTACHMENT DTOs
// ============================================================================
export type ActivityMediaMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'video/mp4';

export type ActivityMediaKind = 'IMAGE' | 'VIDEO';
export type ActivityMediaUploadStatus = 'COMPLETED' | 'PENDING' | 'FAILED';

export interface ActivityPhotoAttachmentInputDto {
  readonly fileName: string;
  readonly mimeType: ActivityMediaMimeType;
  readonly base64Content: string;
  readonly caption?: string;
  readonly durationSeconds?: number | null;
  readonly clientUploadId?: string;
}

export interface ActivityPhotoResponseDto {
  readonly photoId: string;
  readonly activityId: string;
  readonly fileName: string;
  readonly originalFileName?: string;
  readonly mimeType: string;
  readonly mediaType?: ActivityMediaKind;
  readonly sizeBytes: number;
  readonly fileSizeBytes: number;
  readonly durationSeconds?: number | null;
  readonly uploadStatus?: ActivityMediaUploadStatus;
  readonly bucketName: string;
  readonly objectKey: string;
  readonly storageReference?: string;
  readonly sha256Checksum: string;
  readonly caption: string | null;
  readonly presignedDownloadUrl: string;
  readonly presignedExpiresInSeconds: number;
  readonly contentUrl?: string;
  readonly streamUrl?: string;
  readonly previewDataUrl?: string;
  readonly createdAtIso: string;
}

export interface ActivityMediaPlaybackTokenResponseDto {
  readonly mediaId: string;
  readonly activityId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaType: ActivityMediaKind;
  readonly sizeBytes: number;
  readonly durationSeconds: number | null;
  readonly playbackToken: string;
  readonly streamUrl: string;
  readonly expiresInSeconds: number;
}

export interface ActivityMediaUploadPolicyResponseDto {
  readonly maxPhotoBytes: number;
  readonly maxVideoBytes: number;
  readonly supportedPhotoMimeTypes: readonly string[];
  readonly supportedVideoMimeTypes: readonly string[];
}

export interface DeleteActivityMediaResponseDto {
  readonly deleted: true;
  readonly alreadyDeleted: boolean;
  readonly mediaId: string;
  readonly activityId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaType: ActivityMediaKind;
  readonly storageBinaryDeleted: boolean;
  readonly sharedBinaryPreserved: boolean;
  readonly deletedByUserId: string;
  readonly deletedAtIso: string;
  readonly reason: string | null;
}

export interface ArchiveFarmActivityResponseDto {
  readonly archived: true;
  readonly alreadyArchived: boolean;
  readonly activityId: string;
  readonly farmId: string;
  readonly archivedMediaCount: number;
  readonly deletedBinaryCount: number;
  readonly archivedByUserId: string;
  readonly archivedAtIso: string;
  readonly reason: string | null;
}

export interface CreateFarmActivityRequestDto {
  readonly farmId?: string;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly activityScope?: FarmActivityScope;
  /**
   * Stable client-generated idempotency key for offline-first retry safety.
   * Retrying with the same `clientActivityId` returns the existing activity without duplicating it.
   */
  readonly clientActivityId?: string;
  readonly activityType: FarmActivityType;
  readonly activityDate: string; // YYYY-MM-DD
  readonly activityTimeIso?: string; // Full ISO timestamp
  readonly descriptionNotes?: string;
  readonly quantity?: number;
  readonly unit?: string;
  readonly productOrMaterialName?: string;
  readonly applicationDosage?: string;
  readonly applicationMethod?: string;
  readonly irrigationMethod?: IrrigationMethodType;
  readonly pestOrDiseaseName?: string;
  readonly materialSubtype?: string;
  readonly labourCount?: number;
  readonly durationHours?: number;
  readonly costInr?: number;
  readonly photos?: readonly ActivityPhotoAttachmentInputDto[];
}

export interface UpdateFarmActivityRequestDto {
  readonly activityDate?: string;
  readonly descriptionNotes?: string;
  readonly quantity?: number;
  readonly unit?: string;
  readonly productOrMaterialName?: string;
  readonly applicationDosage?: string;
  readonly applicationMethod?: string;
  readonly irrigationMethod?: IrrigationMethodType;
  readonly pestOrDiseaseName?: string;
  readonly materialSubtype?: string;
  readonly labourCount?: number;
  readonly durationHours?: number;
  readonly costInr?: number;
}

export interface FarmActivityFilterQueryDto {
  readonly farmId?: string;
  readonly plotId?: string;
  readonly cropCycleId?: string;
  readonly activityScope?: FarmActivityScope;
  readonly activityType?: FarmActivityType;
  readonly fromDate?: string; // YYYY-MM-DD
  readonly toDate?: string; // YYYY-MM-DD
  readonly page?: number;
  readonly pageSize?: number;
}

export interface FarmActivityResponseDto {
  readonly activityId: string;
  readonly clientActivityId: string;
  readonly farmId: string;
  readonly parcelId: string | null;
  readonly plotId: string | null;
  readonly cropCycleId: string | null;
  readonly activityScope: FarmActivityScope;
  readonly activityType: FarmActivityType;
  readonly farmerFriendlyTypeLabel: string;
  readonly activityDate: string;
  readonly activityAtIso: string;
  readonly descriptionNotes: string | null;
  readonly quantity: number | null;
  readonly unit: string | null;
  readonly productOrMaterialName: string | null;
  readonly applicationDosage: string | null;
  readonly applicationMethod: string | null;
  readonly irrigationMethod: IrrigationMethodType | null;
  readonly pestOrDiseaseName: string | null;
  readonly materialSubtype: string | null;
  readonly labourCount: number | null;
  readonly durationHours: number | null;
  readonly costInr: number | null;
  readonly syncStatus: ActivitySyncStatus;
  readonly deduplicatedRetry: boolean;
  readonly photos: readonly ActivityPhotoResponseDto[];
  readonly createdByUserId: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

