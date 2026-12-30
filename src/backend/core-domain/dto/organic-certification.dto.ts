import type { SupportedFarmerLocale } from '../common/farmer-ux-feedback';

// ============================================================================
// GC-14: ORGANIC CERTIFICATION, FARM EVIDENCE & GOVERNMENT SCHEME CONNECTIVITY
// ============================================================================

export type CertificationSchemeType = 'PGS_INDIA' | 'NPOP';
export type CertificationPathwaySelection = 'UNDECIDED' | CertificationSchemeType;
export type CertificationApplicationMode = 'INDIVIDUAL' | 'GROUP_FPO';

export type CertificationApplicationStatus =
  | 'NOT_STARTED'
  | 'ELIGIBILITY_REVIEW'
  | 'GROUP_FORMATION'
  | 'APPLICATION_DRAFT'
  | 'APPLICATION_SUBMITTED'
  | 'UNDER_REVIEW'
  | 'INSPECTION_PENDING'
  | 'INSPECTION_COMPLETED'
  | 'CORRECTIVE_ACTION_PENDING'
  | 'APPROVED'
  | 'CERTIFIED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED'
  | 'RENEWAL_PENDING';

export type OrganicMarketplaceClaimLabel =
  | 'CONVENTIONAL'
  | 'ORGANIC_PRACTICES_DECLARED'
  | 'IN_CONVERSION'
  | 'PGS_CERTIFIED'
  | 'NPOP_CERTIFIED';

export type CertificationOrganisationType =
  | 'PGS_REGIONAL_COUNCIL'
  | 'NPOP_CERTIFICATION_BODY'
  | 'FPO_FACILITATOR'
  | 'CERTIFICATION_SERVICE_PROVIDER'
  | 'STATE_AGRICULTURE_OFFICE'
  | 'STATUTORY_AUTHORITY_PORTAL';

export type VerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';

export type FarmerGroupType =
  | 'PGS_LOCAL_GROUP'
  | 'FPO'
  | 'ORGANIC_CLUSTER'
  | 'COOPERATIVE';

export type FarmerGroupMemberRole =
  | 'FARMER'
  | 'FARMER_GROUP_LEADER'
  | 'FPO_ADMINISTRATOR'
  | 'CERTIFICATION_COORDINATOR';

export type FarmerGroupMembershipStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'WITHDRAWN';

export type OrganicInputCategory =
  | 'SEED'
  | 'MANURE_COMPOST'
  | 'BIOFERTILISER'
  | 'FERTILISER'
  | 'PEST_DISEASE_MANAGEMENT'
  | 'SOIL_AMENDMENT'
  | 'OTHER';

export type OrganicInputUnit =
  | 'KG'
  | 'GRAM'
  | 'LITRE'
  | 'MILLILITRE'
  | 'QUINTAL'
  | 'TONNE'
  | 'BAG'
  | 'PACKET'
  | 'UNIT'
  | 'OTHER';

export type CertificationDocumentCategory =
  | 'LAND_RECORD'
  | 'FARMER_IDENTITY_CONSENTED'
  | 'ORGANIC_SYSTEM_PLAN'
  | 'INPUT_PURCHASE_BILL'
  | 'INSPECTION_REPORT'
  | 'CORRECTIVE_ACTION_EVIDENCE'
  | 'APPLICATION_RECEIPT'
  | 'ORGANIC_CERTIFICATE'
  | 'RENEWAL_DOCUMENT'
  | 'OTHER';

export type CertificationInspectionType =
  | 'PGS_PEER_INSPECTION'
  | 'NPOP_EXTERNAL_INSPECTION'
  | 'PRE_INSPECTION_SELF_AUDIT'
  | 'SURVEILLANCE_INSPECTION';

export type CertificationInspectionStatus =
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type CorrectiveActionStatus =
  | 'OPEN'
  | 'EVIDENCE_SUBMITTED'
  | 'VERIFIED_CLOSED'
  | 'OVERDUE';

export type FarmConversionStage =
  | 'CONVENTIONAL'
  | 'YEAR_1_CONVERSION'
  | 'YEAR_2_CONVERSION'
  | 'YEAR_3_CONVERSION'
  | 'ORGANIC_READY'
  | 'CERTIFIED_ORGANIC';

export type GovernmentSchemeGeographyScope =
  | 'CENTRAL_ALL_INDIA'
  | 'STATE_SPECIFIC'
  | 'REGIONAL_NORTH_EAST';

export type FarmerSchemeApplicationStatus =
  | 'SAVED'
  | 'ASSISTANCE_REQUESTED'
  | 'PREPARING_DOCS'
  | 'EXTERNAL_APPLIED'
  | 'CLOSED';

export interface CertificationPathwayGuideDto {
  readonly scheme: CertificationSchemeType;
  readonly title: string;
  readonly titleHi: string;
  readonly titleMr: string;
  readonly administeringAuthority: string;
  readonly officialPortalUrl: string;
  readonly marketFocus: string;
  readonly certificationModel: string;
  readonly groupOrIndividual: string;
  readonly typicalConversionPeriod: string;
  readonly costGuidance: string;
  readonly bestSuitedFor: readonly string[];
  readonly keyRequirements: readonly string[];
  readonly disclaimer: string;
}

export interface CertificationOrganisationDto {
  readonly id: string;
  readonly organisationCode: string;
  readonly organisationName: string;
  readonly organisationType: CertificationOrganisationType;
  readonly supportedSchemes: readonly CertificationSchemeType[];
  readonly accreditationReference: string | null;
  readonly accreditationStatusNote: string;
  readonly statesServed: readonly string[];
  readonly districtsServed: readonly string[];
  readonly cropsSupported: readonly string[];
  readonly servicesOffered: readonly string[];
  readonly officialWebsiteUrl: string | null;
  readonly contactPhone: string | null;
  readonly contactEmail: string | null;
  readonly officeAddress: string | null;
  readonly verificationStatus: VerificationStatus;
  readonly sourceAttribution: string;
  readonly verifiedAt: string | null;
  readonly verificationNotes: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface UpsertCertificationOrganisationRequestDto {
  readonly id?: string;
  readonly organisationCode?: string;
  readonly organisationName: string;
  readonly organisationType: CertificationOrganisationType;
  readonly supportedSchemes: readonly CertificationSchemeType[];
  readonly accreditationReference?: string | null;
  readonly accreditationStatusNote: string;
  readonly statesServed?: readonly string[];
  readonly districtsServed?: readonly string[];
  readonly cropsSupported?: readonly string[];
  readonly servicesOffered?: readonly string[];
  readonly officialWebsiteUrl?: string | null;
  readonly contactPhone?: string | null;
  readonly contactEmail?: string | null;
  readonly officeAddress?: string | null;
  readonly verificationStatus?: VerificationStatus;
  readonly sourceAttribution: string;
  readonly verificationNotes?: string | null;
  readonly isActive?: boolean;
}

export interface CreateOrganisationEnquiryRequestDto {
  readonly organisationId: string;
  readonly farmId?: string | null;
  readonly certificationApplicationId?: string | null;
  readonly preferredScheme: CertificationPathwaySelection;
  readonly enquiryMessage: string;
}

export interface CertificationOrganisationEnquiryDto {
  readonly id: string;
  readonly organisationId: string;
  readonly organisationName: string;
  readonly farmId: string | null;
  readonly certificationApplicationId: string | null;
  readonly referralReference: string;
  readonly preferredScheme: CertificationPathwaySelection;
  readonly enquiryMessage: string;
  readonly enquiryStatus: 'SUBMITTED' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'CLOSED';
  readonly responseNotes: string | null;
  readonly createdAt: string;
}

export interface FarmerGroupProfileDto {
  readonly id: string;
  readonly groupCode: string;
  readonly publicDisplayId: string;
  readonly groupName: string;
  readonly groupType: FarmerGroupType;
  readonly ownerTenantId: string;
  readonly leaderDisplayName: string;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaName: string | null;
  readonly villageName: string | null;
  readonly supportedSchemes: readonly CertificationSchemeType[];
  readonly cropsFocus: readonly string[];
  readonly targetMemberCount: number;
  readonly approvedMemberCount: number;
  readonly pendingRequestCount: number;
  readonly description: string | null;
  readonly externalRegistrationStatus:
    | 'NOT_EXTERNALLY_VERIFIED'
    | 'EXTERNAL_REGISTRATION_SUBMITTED'
    | 'EXTERNALLY_REGISTERED_VERIFIED';
  readonly externalRegistrationNumber: string | null;
  readonly externalAuthorityName: string | null;
  readonly groupStatus: 'FORMING' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
  readonly acceptingMembers: boolean;
  readonly isCurrentTenantOwner: boolean;
  readonly currentTenantMembershipStatus: FarmerGroupMembershipStatus | null;
  readonly currentTenantMemberRole: FarmerGroupMemberRole | null;
  readonly governanceNotice: string;
  readonly createdAt: string;
}

export interface CreateFarmerGroupRequestDto {
  readonly groupName: string;
  readonly groupType: FarmerGroupType;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaName?: string | null;
  readonly villageName?: string | null;
  readonly supportedSchemes?: readonly CertificationSchemeType[];
  readonly cropsFocus?: readonly string[];
  readonly targetMemberCount?: number;
  readonly description?: string | null;
  readonly acceptingMembers?: boolean;
}

export interface FarmerGroupMembershipDto {
  readonly id: string;
  readonly farmerGroupId: string;
  readonly memberTenantId: string;
  readonly memberDisplayName: string;
  readonly memberPhoneMasked: string | null;
  readonly memberRole: FarmerGroupMemberRole;
  readonly membershipStatus: FarmerGroupMembershipStatus;
  readonly linkedFarmIds: readonly string[];
  readonly linkedPlotIds: readonly string[];
  readonly memberCertificationStatus: CertificationApplicationStatus;
  readonly requestNote: string | null;
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly createdAt: string;
}

export interface RequestGroupMembershipDto {
  readonly linkedFarmIds?: readonly string[];
  readonly linkedPlotIds?: readonly string[];
  readonly requestNote?: string | null;
}

export interface DecideGroupMembershipDto {
  readonly decision: 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  readonly memberRole?: FarmerGroupMemberRole;
  readonly memberCertificationStatus?: CertificationApplicationStatus;
  readonly decisionNote?: string | null;
}

export interface OrganicCertificationProfileDto {
  readonly id: string;
  readonly farmId: string;
  readonly farmDisplayAlias: string;
  readonly selectedPathway: CertificationPathwaySelection;
  readonly applicationMode: CertificationApplicationMode;
  readonly conversionStartDate: string | null;
  readonly conversionPeriodMonths: number;
  readonly conversionMonthsCompleted: number;
  readonly previousLandUseDeclaration: string | null;
  readonly previousChemicalInputUsage: string | null;
  readonly historicalFarmingPractices: string | null;
  readonly previousCropHistory: string | null;
  readonly waterSourceAndBufferNotes: string | null;
  readonly organicPracticesDeclared: boolean;
  readonly voiceAssistedEntry: boolean;
  readonly voiceConfirmedByFarmer: boolean;
  readonly updatedAt: string;
}

export interface UpsertOrganicProfileRequestDto {
  readonly farmId: string;
  readonly selectedPathway?: CertificationPathwaySelection;
  readonly applicationMode?: CertificationApplicationMode;
  readonly conversionStartDate?: string | null;
  readonly conversionPeriodMonths?: number;
  readonly previousLandUseDeclaration?: string | null;
  readonly previousChemicalInputUsage?: string | null;
  readonly historicalFarmingPractices?: string | null;
  readonly previousCropHistory?: string | null;
  readonly waterSourceAndBufferNotes?: string | null;
  readonly organicPracticesDeclared?: boolean;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByFarmer?: boolean;
}

export interface CertificationFarmCoverageInputDto {
  readonly farmId: string;
  readonly landParcelId?: string | null;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly coveredCropName: string;
  readonly coveredAreaHectares: number;
  readonly conversionStage?: FarmConversionStage;
  readonly notes?: string | null;
}

export interface CertificationFarmCoverageDto {
  readonly id: string;
  readonly certificationApplicationId: string;
  readonly farmId: string;
  readonly farmDisplayAlias: string;
  readonly landParcelId: string | null;
  readonly parcelDisplayLabel: string | null;
  readonly plotId: string | null;
  readonly plotDisplayAlias: string | null;
  readonly cropCycleId: string | null;
  readonly coveredCropName: string;
  readonly coveredAreaHectares: number;
  readonly conversionStage: FarmConversionStage;
  readonly notes: string | null;
}

export interface CreateCertificationApplicationRequestDto {
  readonly clientApplicationId?: string;
  readonly certificationScheme: CertificationSchemeType;
  readonly applicationMode: CertificationApplicationMode;
  readonly farmerGroupId?: string | null;
  readonly organisationId?: string | null;
  readonly organicSystemPlan?: Record<string, unknown>;
  readonly documentChecklist?: Record<string, boolean>;
  readonly statusNotes?: string | null;
  readonly farmCoverage: readonly CertificationFarmCoverageInputDto[];
}

export interface TransitionCertificationApplicationRequestDto {
  readonly targetStatus: CertificationApplicationStatus;
  readonly reasonNote?: string | null;
  readonly externalSubmissionConfirmed?: boolean;
  readonly externalSubmissionReference?: string | null;
  readonly externalPortalName?: string | null;
  readonly organisationId?: string | null;
  readonly certificateNumber?: string | null;
  readonly certificateScopeCrops?: readonly string[];
  readonly certificateIssuedAt?: string | null;
  readonly certificateValidFrom?: string | null;
  readonly certificateValidUntil?: string | null;
  readonly issuingAuthorityName?: string | null;
  readonly certificateVerificationNotes?: string | null;
  readonly suspensionOrRevocationReason?: string | null;
}

export interface CertificationStatusHistoryDto {
  readonly id: string;
  readonly fromStatus: CertificationApplicationStatus | null;
  readonly toStatus: CertificationApplicationStatus;
  readonly actorRole: string;
  readonly actorDisplayName: string;
  readonly reasonNote: string | null;
  readonly createdAt: string;
}

export interface CertificationApplicationDto {
  readonly id: string;
  readonly tenantId: string;
  readonly applicationReference: string;
  readonly publicDisplayId: string;
  readonly clientApplicationId: string;
  readonly certificationScheme: CertificationSchemeType;
  readonly applicationMode: CertificationApplicationMode;
  readonly farmerGroupId: string | null;
  readonly farmerGroupName: string | null;
  readonly organisationId: string | null;
  readonly organisationName: string | null;
  readonly applicantDisplayName: string;
  readonly applicationStatus: CertificationApplicationStatus;
  readonly externalSubmissionConfirmed: boolean;
  readonly externalSubmissionReference: string | null;
  readonly externalPortalName: string | null;
  readonly externalSubmittedAt: string | null;
  readonly organicSystemPlan: Record<string, unknown>;
  readonly documentChecklist: Record<string, boolean>;
  readonly statusNotes: string | null;
  readonly certificateNumber: string | null;
  readonly certificateScopeCrops: readonly string[];
  readonly certificateIssuedAt: string | null;
  readonly certificateValidFrom: string | null;
  readonly certificateValidUntil: string | null;
  readonly issuingAuthorityName: string | null;
  readonly certificateVerifiedAt: string | null;
  readonly certificateVerifiedByRole: string | null;
  readonly certificateVerificationNotes: string | null;
  readonly suspensionOrRevocationReason: string | null;
  readonly isCertificateCurrentlyActive: boolean;
  readonly daysUntilExpiry: number | null;
  readonly farmCoverage: readonly CertificationFarmCoverageDto[];
  readonly statusHistory: readonly CertificationStatusHistoryDto[];
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateOrganicInputApplicationRequestDto {
  readonly clientInputId?: string;
  readonly farmId: string;
  readonly landParcelId?: string | null;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly inputCategory: OrganicInputCategory;
  readonly productName: string;
  readonly manufacturerName?: string | null;
  readonly batchNumber?: string | null;
  readonly applicationDate: string;
  readonly quantity: number;
  readonly unit: OrganicInputUnit;
  readonly applicationMethod: string;
  readonly isOrganicCompliantDeclared?: boolean;
  readonly receiptDocumentId?: string | null;
  readonly notes?: string | null;
  readonly voiceAssistedEntry?: boolean;
  readonly voiceConfirmedByFarmer?: boolean;
}

export interface OrganicInputApplicationDto {
  readonly id: string;
  readonly farmId: string;
  readonly farmDisplayAlias: string;
  readonly landParcelId: string | null;
  readonly plotId: string | null;
  readonly plotDisplayAlias: string | null;
  readonly cropCycleId: string | null;
  readonly clientInputId: string;
  readonly inputCategory: OrganicInputCategory;
  readonly productName: string;
  readonly manufacturerName: string | null;
  readonly batchNumber: string | null;
  readonly applicationDate: string;
  readonly quantity: number;
  readonly unit: OrganicInputUnit;
  readonly applicationMethod: string;
  readonly isOrganicCompliantDeclared: boolean;
  readonly receiptDocumentId: string | null;
  readonly notes: string | null;
  readonly voiceAssistedEntry: boolean;
  readonly voiceConfirmedByFarmer: boolean;
  readonly createdAt: string;
}

export interface UploadCertificationDocumentRequestDto {
  readonly certificationApplicationId?: string | null;
  readonly farmId?: string | null;
  readonly farmerGroupId?: string | null;
  readonly documentCategory: CertificationDocumentCategory;
  readonly documentTitle: string;
  readonly previousDocumentId?: string | null;
  readonly fileName: string;
  readonly mimeType: string;
  readonly base64Content: string;
  readonly documentExpiryDate?: string | null;
  readonly isSensitiveIdentity?: boolean;
  readonly consentGranted?: boolean;
  readonly notes?: string | null;
}

export interface CertificationDocumentDto {
  readonly id: string;
  readonly certificationApplicationId: string | null;
  readonly farmId: string | null;
  readonly farmerGroupId: string | null;
  readonly documentCategory: CertificationDocumentCategory;
  readonly documentTitle: string;
  readonly versionNumber: number;
  readonly previousDocumentId: string | null;
  readonly isLatestVersion: boolean;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
  readonly documentExpiryDate: string | null;
  readonly isSensitiveIdentity: boolean;
  readonly consentGranted: boolean;
  readonly notes: string | null;
  readonly uploadedByDisplayName: string;
  readonly downloadPath: string;
  readonly createdAt: string;
}

export interface CreateCertificationInspectionRequestDto {
  readonly certificationApplicationId: string;
  readonly farmerGroupId?: string | null;
  readonly inspectionType: CertificationInspectionType;
  readonly scheduledDate: string;
  readonly inspectorName: string;
  readonly inspectorOrganisation?: string | null;
  readonly inspectorRole?: string | null;
  readonly checklist?: readonly {
    readonly item: string;
    readonly checked: boolean;
    readonly note?: string;
  }[];
  readonly findingsSummary?: string | null;
  readonly nonConformitiesCount?: number;
  readonly reportDocumentId?: string | null;
}

export interface UpdateCertificationInspectionRequestDto {
  readonly inspectionStatus?: CertificationInspectionStatus;
  readonly findingsSummary?: string | null;
  readonly nonConformitiesCount?: number;
  readonly checklist?: readonly {
    readonly item: string;
    readonly checked: boolean;
    readonly note?: string;
  }[];
  readonly reportDocumentId?: string | null;
}

export interface CertificationInspectionDto {
  readonly id: string;
  readonly certificationApplicationId: string;
  readonly farmerGroupId: string | null;
  readonly inspectionType: CertificationInspectionType;
  readonly scheduledDate: string;
  readonly completedAt: string | null;
  readonly inspectorName: string;
  readonly inspectorOrganisation: string | null;
  readonly inspectorRole: string | null;
  readonly inspectionStatus: CertificationInspectionStatus;
  readonly checklist: readonly {
    readonly item: string;
    readonly checked: boolean;
    readonly note?: string;
  }[];
  readonly findingsSummary: string | null;
  readonly nonConformitiesCount: number;
  readonly reportDocumentId: string | null;
  readonly createdAt: string;
}

export interface CreateCorrectiveActionRequestDto {
  readonly certificationApplicationId: string;
  readonly inspectionId?: string | null;
  readonly actionTitle: string;
  readonly nonConformityDetails: string;
  readonly dueDate: string;
}

export interface UpdateCorrectiveActionRequestDto {
  readonly actionStatus?: CorrectiveActionStatus;
  readonly farmerResponse?: string | null;
  readonly evidenceDocumentId?: string | null;
  readonly verificationNotes?: string | null;
}

export interface CertificationCorrectiveActionDto {
  readonly id: string;
  readonly certificationApplicationId: string;
  readonly inspectionId: string | null;
  readonly actionTitle: string;
  readonly nonConformityDetails: string;
  readonly dueDate: string;
  readonly actionStatus: CorrectiveActionStatus;
  readonly farmerResponse: string | null;
  readonly evidenceDocumentId: string | null;
  readonly verifiedAt: string | null;
  readonly verificationNotes: string | null;
  readonly createdAt: string;
}

export interface GovernmentSchemeDto {
  readonly id: string;
  readonly schemeCode: string;
  readonly schemeName: string;
  readonly schemeNameHi: string | null;
  readonly schemeNameMr: string | null;
  readonly issuingAuthority: string;
  readonly geographyScope: GovernmentSchemeGeographyScope;
  readonly statesApplicable: readonly string[];
  readonly supportedCertificationSchemes: readonly CertificationSchemeType[];
  readonly eligibilitySummary: string;
  readonly eligibilitySummaryHi: string | null;
  readonly eligibilitySummaryMr: string | null;
  readonly benefitsOverview: string;
  readonly benefitsOverviewHi: string | null;
  readonly benefitsOverviewMr: string | null;
  readonly requiredDocuments: readonly string[];
  readonly applicationPeriodNote: string;
  readonly officialPortalUrl: string;
  readonly verificationStatus: 'VERIFIED' | 'PENDING_VERIFICATION' | 'ARCHIVED';
  readonly verifiedSourceAttribution: string;
  readonly lastVerifiedDate: string;
  readonly disclaimerText: string;
  readonly farmerStatus: FarmerSchemeApplicationStatus | null;
  readonly farmerAssistanceNotes: string | null;
  readonly externalApplicationReference: string | null;
}

export interface UpsertFarmerSchemeApplicationRequestDto {
  readonly schemeId: string;
  readonly farmId?: string | null;
  readonly status: FarmerSchemeApplicationStatus;
  readonly assistanceRequestNotes?: string | null;
  readonly externalApplicationReference?: string | null;
}

export interface FarmEvidenceRegisterSummaryDto {
  readonly generatedAt: string;
  readonly reportDisclaimer: string;
  readonly farms: readonly {
    readonly farmId: string;
    readonly farmDisplayAlias: string;
    readonly locationLabel: string;
    readonly totalAreaHectares: number;
    readonly parcelCount: number;
    readonly plotCount: number;
    readonly activeCropCycleCount: number;
    readonly activityLogCount: number;
    readonly activityMediaCount: number;
    readonly harvestRecordCount: number;
    readonly produceLotCount: number;
    readonly organicInputCount: number;
    readonly profile: OrganicCertificationProfileDto | null;
  }[];
  readonly recentActivities: readonly {
    readonly activityId: string;
    readonly farmId: string;
    readonly farmDisplayAlias: string;
    readonly plotDisplayAlias: string;
    readonly activityType: string;
    readonly activityDate: string;
    readonly notes: string | null;
    readonly photoCount: number;
  }[];
  readonly recentHarvestsAndLots: readonly {
    readonly lotId: string;
    readonly lotCode: string;
    readonly cropName: string;
    readonly harvestDate: string;
    readonly quantity: number;
    readonly unit: string;
    readonly farmDisplayAlias: string;
    readonly qualityDeclarationType: string;
  }[];
  readonly organicInputs: readonly OrganicInputApplicationDto[];
  readonly documents: readonly CertificationDocumentDto[];
}

export interface CertificationPreparationReportDto {
  readonly reportTitle: string;
  readonly officialDisclaimerBanner: string;
  readonly generatedAt: string;
  readonly application: CertificationApplicationDto;
  readonly readinessScorePercent: number;
  readonly checklistStatus: readonly {
    readonly key: string;
    readonly label: string;
    readonly completed: boolean;
    readonly detail: string;
  }[];
  readonly organicProfiles: readonly OrganicCertificationProfileDto[];
  readonly evidenceSummary: FarmEvidenceRegisterSummaryDto;
  readonly inspections: readonly CertificationInspectionDto[];
  readonly correctiveActions: readonly CertificationCorrectiveActionDto[];
}

export interface OrganicCertificationDashboardDto {
  readonly isCertificationAdmin: boolean;
  readonly platformDisclaimer: string;
  readonly pathwayGuides: readonly CertificationPathwayGuideDto[];
  readonly profiles: readonly OrganicCertificationProfileDto[];
  readonly applications: readonly CertificationApplicationDto[];
  readonly activeCertificates: readonly CertificationApplicationDto[];
  readonly documents: readonly CertificationDocumentDto[];
  readonly inspections: readonly CertificationInspectionDto[];
  readonly correctiveActions: readonly CertificationCorrectiveActionDto[];
  readonly myGroups: readonly FarmerGroupProfileDto[];
  readonly myEnquiries: readonly CertificationOrganisationEnquiryDto[];
  readonly savedSchemesCount: number;
  readonly evidenceCounts: {
    readonly farmsCount: number;
    readonly parcelsCount: number;
    readonly plotsCount: number;
    readonly cropCyclesCount: number;
    readonly activitiesCount: number;
    readonly harvestsCount: number;
    readonly produceLotsCount: number;
    readonly organicInputsCount: number;
    readonly documentsCount: number;
  };
  readonly locale: SupportedFarmerLocale;
}
