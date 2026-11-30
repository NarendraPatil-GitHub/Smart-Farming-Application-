import {
  FarmerFriendlyFeedback,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import {
  AreaValidationStatus,
  GeoJsonMultiPolygon,
  GeoJsonPolygon,
  SupportedGeoJsonBoundary,
} from '../spatial/geospatial-validation.service';

export type DomainRole =
  | 'LAND_OWNER'
  | 'FARM_OPERATOR'
  | 'FARM_MANAGER'
  | 'WORKER'
  | 'VIEWER';

export type FarmLifecycleStatus =
  | 'SETUP_IN_PROGRESS'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'ARCHIVED';

export type ParcelLifecycleStatus =
  | 'DRAFT'
  | 'PROVISIONAL'
  | 'VERIFIED'
  | 'DISPUTED'
  | 'ARCHIVED';

export type RegistryVerificationLevel =
  | 'USER_DECLARED_ONLY'
  | 'DOCUMENTARY_EVIDENCE_ATTACHED'
  | 'HEURISTIC_NAME_SURVEY_MATCH'
  | 'GOVT_SOURCE_RECORD_MATCHED';

export type LandRelationshipType =
  | 'OWNER'
  | 'CO_OWNER'
  | 'LEASEHOLDER'
  | 'SHARE_CROPPER_BATAI'
  | 'FAMILY_OPERATOR';

export type PlotLifecycleStatus = 'DRAFT' | 'ACTIVE' | 'FALLOW' | 'ARCHIVED';

export interface RequestActorContext {
  readonly tenantId: string;
  readonly userId: string;
  readonly locale: SupportedFarmerLocale;
}

export interface PaginatedListResponse<T> {
  readonly items: readonly T[];
  readonly totalCount: number;
  readonly page: number;
  readonly pageSize: number;
}

// ============================================================================
// ONBOARDING / TENANT & USER SETUP DTOs
// ============================================================================
export interface BootstrapFarmerWorkspaceRequestDto {
  readonly tenantId?: string;
  readonly userId?: string;
  readonly farmerName: string;
  readonly phoneE164: string;
  readonly primaryRole?: DomainRole;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly villageOrFarmGroupName?: string;
}

export interface RegisterTenantMemberRequestDto {
  readonly userId?: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly role: DomainRole;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly canManageFarms?: boolean;
  readonly canManageParcels?: boolean;
  readonly canManagePlots?: boolean;
  readonly canViewFinancials?: boolean;
}

export interface FarmerUserAccountResponseDto {
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly phoneE164: string | null;
  readonly primaryRole: DomainRole;
  readonly preferredLocale: SupportedFarmerLocale;
  readonly status: string;
}

export interface FarmerWorkspaceBootstrapResponseDto {
  readonly tenantId: string;
  readonly workspaceName: string;
  readonly tenantCode: string;
  readonly farmer: FarmerUserAccountResponseDto;
  readonly feedback: FarmerFriendlyFeedback;
}

// ============================================================================
// FARM DTOs
// ============================================================================
export interface CreateFarmRequestDto {
  readonly farmName: string;
  readonly farmCode?: string;
  readonly stateCode: string;
  readonly districtName: string;
  readonly talukaName: string;
  readonly villageName: string;
  readonly declaredAreaHectares: number;
  readonly primaryOwnerUserId?: string;
  readonly primaryOperatorUserId?: string;
  readonly boundaryGeoJson?: SupportedGeoJsonBoundary;
  readonly areaDiscrepancyAcknowledged?: boolean;
  readonly notes?: string;
}

export interface UpdateFarmRequestDto {
  readonly farmName?: string;
  readonly districtName?: string;
  readonly talukaName?: string;
  readonly villageName?: string;
  readonly declaredAreaHectares?: number;
  readonly farmStatus?: FarmLifecycleStatus;
  readonly notes?: string;
}

export interface AssignFarmManagementRequestDto {
  readonly assignedUserId: string;
  readonly assignmentRole: 'FARM_OPERATOR' | 'FARM_MANAGER' | 'WORKER' | 'VIEWER';
  readonly canAccessOperationalData?: boolean;
  readonly canAccessFinancialData?: boolean;
  readonly canModifyParcelsAndPlots?: boolean;
  readonly validFrom?: string;
  readonly validTo?: string;
}

export interface FarmManagementAssignmentResponseDto {
  readonly assignmentId: string;
  readonly farmId: string;
  readonly assignedUserId: string;
  readonly assignmentRole: string;
  readonly canAccessOperationalData: boolean;
  readonly canAccessFinancialData: boolean;
  readonly canModifyParcelsAndPlots: boolean;
  readonly status: string;
}

export interface FarmResponseDto {
  readonly farmId: string;
  readonly publicDisplayId: string;
  readonly farmCode: string;
  readonly farmName: string;
  readonly primaryOwnerUserId: string | null;
  readonly primaryOperatorUserId: string;
  readonly location: {
    readonly stateCode: string;
    readonly districtName: string;
    readonly talukaName: string;
    readonly villageName: string;
    readonly centerLatitude: number | null;
    readonly centerLongitude: number | null;
  };
  readonly declaredAreaHectares: number;
  readonly computedAreaHectares: number | null;
  readonly farmStatus: FarmLifecycleStatus;
  readonly statusLabel: string;
  readonly boundaryGeoJson: GeoJsonMultiPolygon | null;
  readonly notes: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

// ============================================================================
// LAND PARCEL & LAND OWNERSHIP RELATIONSHIP DTOs
// ============================================================================
export interface CreateLandParcelRequestDto {
  readonly farmId: string;
  readonly parcelName: string;
  readonly parcelCode?: string;
  readonly stateCode: string;
  readonly districtName: string;
  readonly talukaName: string;
  readonly villageName: string;
  readonly surveyOrGatNumber: string;
  readonly declaredAreaHectares: number;
  readonly boundaryGeoJson: SupportedGeoJsonBoundary;
  readonly areaDiscrepancyAcknowledged?: boolean;
  readonly ownerOverrideReason?: string;
  readonly initialStatus?: 'DRAFT' | 'PROVISIONAL';
  readonly operationalControlUserId?: string;
  readonly landownerUserId?: string;
  readonly landownerDisplayName?: string;
  readonly relationshipType?: LandRelationshipType;
  readonly ownershipSharePct?: number;
  /**
   * Separation of ownership vs. operational/financial control:
   * Defaults to `false` for pure passive landowners unless explicitly authorized.
   */
  readonly grantLandownerOperationalAccess?: boolean;
  readonly grantLandownerFinancialAccess?: boolean;
}

export interface UpdateLandParcelRequestDto {
  readonly parcelName?: string;
  readonly surveyOrGatNumber?: string;
  readonly declaredAreaHectares?: number;
  readonly boundaryGeoJson?: SupportedGeoJsonBoundary;
  readonly areaDiscrepancyAcknowledged?: boolean;
  readonly ownerOverrideReason?: string;
  readonly targetLifecycleStatus?: ParcelLifecycleStatus;
  readonly registryVerificationLevel?: RegistryVerificationLevel;
  readonly disputeReason?: string;
}

export interface AddLandRelationshipRequestDto {
  readonly holderUserId?: string;
  readonly holderDisplayName: string;
  readonly relationshipType: LandRelationshipType;
  readonly ownershipSharePct: number;
  readonly grantsOperationalAccess?: boolean;
  readonly grantsFinancialAccess?: boolean;
}

export interface LandRelationshipResponseDto {
  readonly relationshipId: string;
  readonly parcelId: string;
  readonly holderUserId: string | null;
  readonly holderDisplayName: string;
  readonly relationshipType: LandRelationshipType;
  readonly ownershipSharePct: number;
  readonly grantsOperationalAccess: boolean;
  readonly grantsFinancialAccess: boolean;
  readonly verificationStatus: string;
}

export interface LandParcelResponseDto {
  readonly parcelId: string;
  readonly farmId: string;
  readonly publicDisplayId: string;
  readonly parcelCode: string;
  readonly parcelName: string;
  readonly surveyOrGatNumber: string;
  readonly location: {
    readonly stateCode: string;
    readonly districtName: string;
    readonly talukaName: string;
    readonly villageName: string;
  };
  readonly lifecycleStatus: ParcelLifecycleStatus;
  readonly farmerFriendlyStatusBadge: string;
  readonly registryVerificationLevel: RegistryVerificationLevel;
  readonly legalTitleDisclaimer: 'OPERATIONAL_AND_REVENUE_RECORD_MATCH_ONLY_NOT_JUDICIAL_TITLE';
  readonly operationalControlUserId: string;
  readonly declaredAreaHectares: number;
  readonly computedAreaHectares: number;
  readonly areaDiscrepancyPct: number;
  readonly areaValidationStatus: AreaValidationStatus;
  readonly eligibility: {
    readonly canAddPlotsAndFarmOperations: boolean;
    readonly marketplaceListingEligible: boolean;
    readonly organicCertificationEligible: boolean;
    readonly standaloneEstateActivationEligible: boolean;
  };
  readonly disputeReason: string | null;
  readonly boundaryGeoJson: GeoJsonMultiPolygon;
  readonly relationships: readonly LandRelationshipResponseDto[];
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

// ============================================================================
// PLOT DTOs
// ============================================================================
export interface CreatePlotRequestDto {
  readonly farmId: string;
  readonly parcelId: string;
  readonly plotName: string;
  readonly plotCode?: string;
  readonly declaredAreaHectares: number;
  readonly boundaryGeoJson: SupportedGeoJsonBoundary;
  readonly areaDiscrepancyAcknowledged?: boolean;
  readonly ownerOverrideReason?: string;
  readonly soilType?: string;
  readonly irrigationSource?: string;
  readonly slopeCategory?: string;
  readonly initialStatus?: 'DRAFT' | 'ACTIVE' | 'FALLOW';
}

export interface UpdatePlotRequestDto {
  readonly plotName?: string;
  readonly declaredAreaHectares?: number;
  readonly boundaryGeoJson?: SupportedGeoJsonBoundary;
  readonly areaDiscrepancyAcknowledged?: boolean;
  readonly ownerOverrideReason?: string;
  readonly soilType?: string;
  readonly irrigationSource?: string;
  readonly plotStatus?: PlotLifecycleStatus;
}

export interface PlotResponseDto {
  readonly plotId: string;
  readonly farmId: string;
  readonly parcelId: string;
  readonly publicDisplayId: string;
  readonly plotCode: string;
  readonly plotName: string;
  readonly plotStatus: PlotLifecycleStatus;
  readonly farmerFriendlyStatusLabel: string;
  readonly soilType: string;
  readonly irrigationSource: string;
  readonly slopeCategory: string;
  readonly declaredAreaHectares: number;
  readonly computedAreaHectares: number;
  readonly areaDiscrepancyPct: number;
  readonly areaValidationStatus: AreaValidationStatus;
  readonly boundaryGeoJson: GeoJsonPolygon;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly feedback?: FarmerFriendlyFeedback;
}
