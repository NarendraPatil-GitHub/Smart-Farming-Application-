import type {
  FarmerFriendlyFeedback,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import type {
  AreaValidationStatus,
  GeoJsonMultiPolygon,
  GeoJsonPolygon,
  SupportedAreaUnit,
  SupportedGeoJsonBoundary,
} from '../../../shared/spatial/area-units';

export type DomainRole =
  | 'LAND_OWNER'
  | 'FARM_OPERATOR'
  | 'FAMILY_MEMBER'
  | 'FARM_MANAGER'
  | 'WORKER'
  | 'VIEWER'
  | 'BUYER'
  | 'TRANSPORTER';

export type FarmStaffAssignmentRole =
  | 'FARM_OPERATOR'
  | 'FAMILY_MEMBER'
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
  readonly sessionId?: string;
  readonly phoneE164?: string;
}

export interface PaginatedListResponse<T> {
  readonly items: readonly T[];
  readonly totalCount: number;
  readonly page: number;
  readonly pageSize: number;
}

// ============================================================================
// GC-01 AUTHENTICATION, OTP, SESSION & WORKSPACE SWITCHING DTOs
// ============================================================================
export interface RequestLoginOtpDto {
  readonly phoneE164: string;
  readonly clientDeviceFingerprint?: string;
  readonly idempotencyKey?: string;
  readonly preferredLocale?: SupportedFarmerLocale;
}

export interface RequestLoginOtpResponseDto {
  readonly challengeId: string;
  readonly phoneE164: string;
  readonly maskedPhone: string;
  readonly isExistingFarmer: boolean;
  readonly otpDeliveryMode: 'MOCK' | 'SMS';
  readonly deliveryStatus: 'MOCK_DISPLAY_ONLY' | 'SMS_ACCEPTED_BY_PROVIDER';
  readonly genericStatus: string;
  readonly farmerFriendlyMessage: string;
  readonly feedback: FarmerFriendlyFeedback;
  readonly expiresInSeconds: number;
  readonly resendCooldownSeconds: number;
  readonly resendAvailableInSeconds: number;
  readonly existingWorkspaceCount: number;
  readonly demoOtpLabel?: 'Development Demo OTP — Not an SMS';
  readonly demoOtpCode?: string;
  readonly smsDispatchId?: string;
  readonly testOnlyDeterministicOtp?: string;
  readonly devTestOtpCode?: string;
}

export interface VerifyLoginOtpDto {
  readonly challengeId: string;
  readonly phoneE164: string;
  readonly otpCode: string;
  readonly farmerName?: string;
  readonly villageOrFarmGroupName?: string;
  readonly primaryRole?: DomainRole;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly clientDeviceFingerprint?: string;
  readonly targetTenantId?: string;
  readonly sessionTtlSeconds?: number;
}

export interface AuthorizedWorkspaceSummaryDto {
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly workspaceName: string;
  readonly primaryLocale: SupportedFarmerLocale;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly farmerDisplayName: string;
  readonly phoneE164: string;
  readonly membershipRole: DomainRole;
  readonly primaryRole: DomainRole;
  readonly role: DomainRole;
  readonly canManageFarms: boolean;
  readonly canManageParcels: boolean;
  readonly canManagePlots: boolean;
  readonly canViewFinancials: boolean;
  readonly associatedFarmCount: number;
  readonly farmCount: number;
  readonly primaryFarmName: string | null;
  readonly isCurrentWorkspace: boolean;
  readonly isCurrent: boolean;
}

export interface AuthorizedFarmSummaryDto {
  readonly farmId: string;
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly workspaceName: string;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly farmCode: string;
  readonly farmPublicDisplayId: string;
  readonly farmName: string;
  readonly ownerUserId: string;
  readonly ownerDisplayName: string;
  readonly villageName: string;
  readonly talukaName: string;
  readonly districtName: string;
  readonly stateCode: string;
  readonly declaredAreaHectares: number;
  readonly computedAreaHectares: number | null;
  readonly myFarmRole: string;
  readonly myFarmRoleLabel: string;
  readonly roleLabel?: string;
  readonly myPermissions: FarmUserPermissionsDto;
  readonly isCurrentFarm: boolean;
}

export interface SelectActiveFarmRequestDto {
  readonly farmId: string;
}

export interface AuthenticatedFarmerSessionResponseDto {
  readonly sessionId: string;
  readonly sessionToken: string;
  readonly expiresAtIso: string;
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly workspaceName: string;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly primaryRole: DomainRole;
  readonly farmer: FarmerUserAccountResponseDto;
  readonly activeWorkspace: AuthorizedWorkspaceSummaryDto;
  readonly availableWorkspaces: readonly AuthorizedWorkspaceSummaryDto[];
  readonly workspaces: readonly AuthorizedWorkspaceSummaryDto[];
  readonly authorizedFarms: readonly AuthorizedFarmSummaryDto[];
  readonly activeFarmId: string | null;
  readonly requiresFarmSelection: boolean;
  readonly feedback: FarmerFriendlyFeedback;
}

export interface SwitchWorkspaceRequestDto {
  readonly targetTenantId: string;
}

export interface CreateAdditionalWorkspaceRequestDto {
  readonly workspaceName: string;
  readonly farmerName?: string;
  readonly farmerDisplayName?: string;
  readonly primaryRole?: DomainRole;
  readonly preferredLocale?: SupportedFarmerLocale;
}

export interface VoiceTranscribeRequestDto {
  readonly locale: SupportedFarmerLocale;
  readonly fieldContext?: string;
  readonly fieldContextHint?: string;
  readonly audioBase64?: string;
  readonly audioDurationSeconds?: number;
  readonly deterministicScenarioHint?:
    | 'IRRIGATION_LOG'
    | 'NEEM_SPRAY_LOG'
    | 'LOW_CONFIDENCE_NOISY';
}

export interface VoiceTranscribeResponseDto {
  readonly transcriptId: string;
  readonly locale: SupportedFarmerLocale;
  readonly detectedLanguage: SupportedFarmerLocale;
  readonly transcriptText: string;
  readonly transcript: string;
  readonly confidenceScore: number;
  readonly requiresFarmerConfirmation: true;
  readonly autoExecutionPermitted: false;
  readonly providerMode: 'DETERMINISTIC_MOCK_STT';
  readonly mockTranscriptDisclaimer: string;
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
  readonly allowExistingIdentity?: boolean;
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
  readonly declaredAreaHectares?: number;
  readonly declaredAreaValue?: number | string;
  readonly declaredAreaUnit?: SupportedAreaUnit;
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
  readonly declaredAreaValue?: number | string;
  readonly declaredAreaUnit?: SupportedAreaUnit;
  readonly farmStatus?: FarmLifecycleStatus;
  readonly notes?: string;
}

export interface AssignFarmManagementRequestDto {
  readonly assignedUserId: string;
  readonly assignmentRole: FarmStaffAssignmentRole;
  readonly canAccessOperationalData?: boolean;
  readonly canAccessFinancialData?: boolean;
  readonly canModifyParcelsAndPlots?: boolean;
  readonly canRecordActivities?: boolean;
  readonly relationshipLabel?: string;
  readonly validFrom?: string;
  readonly validTo?: string;
}

export interface AddFarmStaffMemberRequestDto {
  readonly displayName: string;
  readonly phoneE164: string;
  readonly assignmentRole?: FarmStaffAssignmentRole;
  readonly assignedRole?: FarmStaffAssignmentRole;
  readonly relationshipLabel?: string;
  readonly canAccessOperationalData?: boolean;
  readonly canAccessFinancialData?: boolean;
  readonly canModifyParcelsAndPlots?: boolean;
  readonly canRecordActivities?: boolean;
}

export interface UpdateFarmStaffAssignmentRequestDto {
  readonly assignmentRole?: FarmStaffAssignmentRole;
  readonly assignedRole?: FarmStaffAssignmentRole;
  readonly relationshipLabel?: string;
  readonly canAccessOperationalData?: boolean;
  readonly canAccessFinancialData?: boolean;
  readonly canModifyParcelsAndPlots?: boolean;
  readonly canRecordActivities?: boolean;
  readonly status?: 'ACTIVE' | 'REVOKED';
  readonly revokeAccess?: boolean;
}

export interface FarmStaffMemberResponseDto {
  readonly assignmentId: string;
  readonly farmId: string;
  readonly assignedUserId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly assignmentRole: FarmStaffAssignmentRole;
  readonly assignedRole: FarmStaffAssignmentRole;
  readonly roleLabel: string;
  readonly assignedRoleLabel: string;
  readonly relationshipLabel: string | null;
  readonly isPrimaryOwnerOrOperator: boolean;
  readonly canAccessOperationalData: boolean;
  readonly canAccessFinancialData: boolean;
  readonly canModifyParcelsAndPlots: boolean;
  readonly canRecordActivities: boolean;
  readonly status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  readonly isActive: boolean;
  readonly createdAtIso: string;
  readonly revokedAtIso: string | null;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface FarmManagementAssignmentResponseDto {
  readonly assignmentId: string;
  readonly farmId: string;
  readonly assignedUserId: string;
  readonly assignmentRole: string;
  readonly canAccessOperationalData: boolean;
  readonly canAccessFinancialData: boolean;
  readonly canModifyParcelsAndPlots: boolean;
  readonly canRecordActivities?: boolean;
  readonly status: string;
}

export interface FarmUserPermissionsDto {
  readonly canAccessOperationalData?: boolean;
  readonly canManageStaff: boolean;
  readonly canModifyParcelsAndPlots: boolean;
  readonly canRecordActivities: boolean;
  readonly canViewFinancials: boolean;
}

export interface FarmResponseDto {
  readonly farmId: string;
  readonly publicDisplayId: string;
  readonly farmCode: string;
  readonly farmName: string;
  readonly primaryOwnerUserId: string | null;
  readonly primaryOperatorUserId: string;
  readonly myFarmRole?: string;
  readonly myFarmRoleLabel?: string;
  readonly myPermissions?: FarmUserPermissionsDto;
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
  readonly declaredAreaHectares?: number;
  readonly declaredAreaValue?: number | string;
  readonly declaredAreaUnit?: SupportedAreaUnit;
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
  readonly declaredAreaValue?: number | string;
  readonly declaredAreaUnit?: SupportedAreaUnit;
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
  readonly declaredAreaHectares?: number;
  readonly declaredAreaValue?: number | string;
  readonly declaredAreaUnit?: SupportedAreaUnit;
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
  readonly declaredAreaValue?: number | string;
  readonly declaredAreaUnit?: SupportedAreaUnit;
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
