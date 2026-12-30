export type FpoOrganisationType =
  | 'FPO'
  | 'FPC'
  | 'COOPERATIVE'
  | 'SHG'
  | 'FIG'
  | 'PGS_LOCAL_GROUP'
  | 'INFORMAL_COLLECTIVE'
  | 'ORGANIC_CLUSTER';

export type FpoPlatformVerificationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED';

export type FpoExternalRegistrationStatus =
  | 'NOT_EXTERNALLY_VERIFIED'
  | 'EXTERNAL_REGISTRATION_SUBMITTED'
  | 'EXTERNALLY_REGISTERED_VERIFIED';

export type FpoBankVerificationStatus =
  | 'NOT_CONFIGURED'
  | 'VERIFICATION_PENDING'
  | 'VERIFIED'
  | 'FAILED';

export type FpoMembershipRole =
  | 'FPO_OWNER'
  | 'CHAIRPERSON'
  | 'FPO_ADMINISTRATOR'
  | 'BOARD_MEMBER'
  | 'CEO_MANAGER'
  | 'PROCUREMENT_MANAGER'
  | 'SALES_MANAGER'
  | 'ACCOUNTANT_FINANCE_MANAGER'
  | 'CERTIFICATION_COORDINATOR'
  | 'FIELD_COORDINATOR'
  | 'MEMBER_FARMER'
  | 'WORKER_FIELD_STAFF'
  | 'FARMER'
  | 'FARMER_GROUP_LEADER';

export type FpoMembershipStatus =
  | 'INVITED'
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'WITHDRAWN'
  | 'TERMINATED';

export type FpoAssetAssociationType =
  | 'FARM'
  | 'LAND_PARCEL'
  | 'PLOT'
  | 'CROP_CYCLE'
  | 'HARVEST_RECORD'
  | 'PRODUCE_LOT'
  | 'ORGANIC_CERTIFICATION_PROFILE';

export type FpoAssetAssociationStatus = 'ACTIVE' | 'SUSPENDED' | 'WITHDRAWN' | 'EXPIRED';

export type FpoProduceOwnershipModel = 'MEMBER_OWNED_FPO_CUSTODY' | 'FPO_OWNED';

export type FpoCollectiveListingOwnershipModel =
  | 'FPO_OWNED'
  | 'MEMBER_OWNED_AUTHORIZED_MARKETING';

export type FpoQualityGrade =
  | 'GRADE_A'
  | 'GRADE_B'
  | 'GRADE_C'
  | 'FAQ'
  | 'ORGANIC_CERTIFIED'
  | 'DOWNGRADED'
  | 'REJECTED';

export type FpoFinancialAllocationMethod =
  | 'QUANTITY_BASED'
  | 'GRADE_QUALITY_BASED'
  | 'PRE_AGREED_MEMBER_PRICE'
  | 'CUSTOM_DOCUMENTED_AGREEMENT';

export type FpoGovernanceWorkflowType =
  | 'MEMBERSHIP'
  | 'FARM_ASSOCIATION'
  | 'COLLECTIVE_PROCUREMENT'
  | 'BULK_RFQ'
  | 'PRODUCE_AGGREGATION'
  | 'PRODUCT_LISTING'
  | 'BUYER_QUOTATION'
  | 'SALES_ORDER'
  | 'INVENTORY_ADJUSTMENT'
  | 'MEMBER_FINANCIAL_ALLOCATION'
  | 'FINANCIAL_DEDUCTION'
  | 'SETTLEMENT_APPROVAL';

export type FpoDocumentEntityType =
  | 'FPO_REGISTRATION'
  | 'COLLECTION_CENTRE'
  | 'PRODUCE_AGGREGATION'
  | 'QUALITY_INSPECTION'
  | 'FINANCIAL_AGREEMENT'
  | 'GOVERNANCE_RESOLUTION';

export type FpoDocumentType =
  | 'REGISTRATION_CERTIFICATE'
  | 'BYLAWS_MOA_AOA'
  | 'BOARD_RESOLUTION'
  | 'BANK_PROOF'
  | 'WEIGHMENT_SLIP'
  | 'QUALITY_TEST_REPORT'
  | 'PRODUCE_PHOTO'
  | 'ALLOCATION_AGREEMENT'
  | 'SUPPORTING_DOCUMENT';

export interface FpoOrganisationProfileDto {
  readonly id: string;
  readonly groupCode: string;
  readonly publicDisplayId: string;
  readonly groupName: string;
  readonly groupType: FpoOrganisationType;
  readonly ownerTenantId: string;
  readonly leaderUserId: string;
  readonly leaderDisplayName: string;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaName: string | null;
  readonly villageName: string | null;
  readonly registeredAddress: string | null;
  readonly operatingArea: string | null;
  readonly primaryContactName: string | null;
  readonly primaryContactPhoneE164: string | null;
  readonly primaryContactEmail: string | null;
  readonly registrationDate: string | null;
  readonly externalRegistrationStatus: FpoExternalRegistrationStatus;
  readonly externalRegistrationNumber: string | null;
  readonly externalAuthorityName: string | null;
  readonly isLegallyRegisteredEntity: boolean;
  readonly platformVerificationStatus: FpoPlatformVerificationStatus;
  readonly platformVerificationNotes: string | null;
  readonly platformVerifiedAtIso: string | null;
  readonly platformVerificationExpiresAt: string | null;
  readonly bankAccountVerificationStatus: FpoBankVerificationStatus;
  readonly linkedPayoutAccountId: string | null;
  readonly supportedSchemes: readonly string[];
  readonly cropsFocus: readonly string[];
  readonly agriculturalActivities: readonly string[];
  readonly approximateMemberCount: number;
  readonly targetMemberCount: number;
  readonly objectives: string | null;
  readonly description: string | null;
  readonly groupStatus: 'FORMING' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
  readonly acceptingMembers: boolean;
  readonly makerCheckerRequired: boolean;
  readonly legalDistinctionNotice: string;
  readonly myMembershipStatus: FpoMembershipStatus | null;
  readonly myMembershipRole: FpoMembershipRole | null;
  readonly myPermissions: readonly string[];
  readonly activeMembersCount: number;
  readonly pendingMembersCount: number;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface CreateOrUpdateFpoOrganisationRequestDto {
  readonly id?: string;
  readonly groupName: string;
  readonly groupType: FpoOrganisationType;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaName?: string | null;
  readonly villageName?: string | null;
  readonly registeredAddress?: string | null;
  readonly operatingArea?: string | null;
  readonly primaryContactName?: string | null;
  readonly primaryContactPhoneE164?: string | null;
  readonly primaryContactEmail?: string | null;
  readonly externalRegistrationNumber?: string | null;
  readonly externalAuthorityName?: string | null;
  readonly registrationDate?: string | null;
  readonly cropsFocus?: readonly string[];
  readonly agriculturalActivities?: readonly string[];
  readonly supportedSchemes?: readonly string[];
  readonly approximateMemberCount?: number;
  readonly targetMemberCount?: number;
  readonly objectives?: string | null;
  readonly description?: string | null;
  readonly acceptingMembers?: boolean;
  readonly makerCheckerRequired?: boolean;
  readonly linkedPayoutAccountId?: string | null;
  readonly submitForVerification?: boolean;
}

export interface AdminReviewFpoRegistrationRequestDto {
  readonly platformVerificationStatus: Exclude<FpoPlatformVerificationStatus, 'DRAFT' | 'SUBMITTED'>;
  readonly externalRegistrationStatus?: FpoExternalRegistrationStatus;
  readonly isLegallyRegisteredEntity?: boolean;
  readonly verificationNotes?: string | null;
  readonly expiresAt?: string | null;
}

export interface UploadFpoDocumentRequestDto {
  readonly farmerGroupId: string;
  readonly entityType: FpoDocumentEntityType;
  readonly entityId: string;
  readonly documentType: FpoDocumentType;
  readonly documentTitle: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly contentBase64: string;
}

export interface FpoDocumentDto {
  readonly id: string;
  readonly farmerGroupId: string;
  readonly entityType: FpoDocumentEntityType;
  readonly entityId: string;
  readonly documentType: FpoDocumentType;
  readonly documentTitle: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256Checksum: string;
  readonly verificationStatus: 'UPLOADED' | 'VERIFIED' | 'REJECTED';
  readonly verificationNotes: string | null;
  readonly createdAtIso: string;
}

export interface FpoMemberRecordDto {
  readonly id: string;
  readonly farmerGroupId: string;
  readonly memberTenantId: string;
  readonly memberUserId: string;
  readonly memberDisplayName: string;
  readonly memberPhoneMasked: string | null;
  readonly memberRole: FpoMembershipRole;
  readonly membershipStatus: FpoMembershipStatus;
  readonly effectivePermissions: readonly string[];
  readonly rejoinCount: number;
  readonly requestNote: string | null;
  readonly decisionNote: string | null;
  readonly exitOrTerminationReason: string | null;
  readonly invitedAtIso: string | null;
  readonly acceptedAtIso: string | null;
  readonly exitedAtIso: string | null;
  readonly terminatedAtIso: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface FpoMembershipHistoryEventDto {
  readonly id: string;
  readonly farmerGroupId: string;
  readonly membershipId: string;
  readonly memberTenantId: string;
  readonly memberUserId: string;
  readonly eventType: string;
  readonly previousStatus: string | null;
  readonly newStatus: string;
  readonly previousRole: string | null;
  readonly newRole: string;
  readonly actorUserId: string;
  readonly reason: string | null;
  readonly createdAtIso: string;
}

export interface InviteFpoMemberRequestDto {
  readonly phoneE164: string;
  readonly memberRole?: FpoMembershipRole;
  readonly invitationNote?: string | null;
}

export interface JoinFpoRequestDto {
  readonly requestNote?: string | null;
}

export interface ManageFpoMemberRequestDto {
  readonly action: 'APPROVE' | 'REJECT' | 'UPDATE_ROLE' | 'SUSPEND' | 'TERMINATE' | 'REINSTATE';
  readonly memberRole?: FpoMembershipRole;
  readonly reason?: string | null;
}

export interface CreateMemberAssetAssociationRequestDto {
  readonly farmerGroupId: string;
  readonly assetType: FpoAssetAssociationType;
  readonly assetId: string;
  readonly operationalManagementAuthorized?: boolean;
  readonly custodyAuthorized?: boolean;
  readonly aggregationAuthorized?: boolean;
  readonly marketingSellingAuthorized?: boolean;
  readonly financialEntitlementModel?:
    | 'MEMBER_RETAINS_ENTITLEMENT'
    | 'PROPORTIONAL_POOL_ALLOCATION'
    | 'PRE_AGREED_MEMBER_PRICE';
  readonly consentScopeNotes?: string | null;
  readonly consentValidFrom?: string;
  readonly consentValidUntil?: string | null;
  readonly memberExplicitConsentGranted: boolean;
}

export interface FpoMemberAssetAssociationDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly memberTenantId: string;
  readonly memberUserId: string;
  readonly assetType: FpoAssetAssociationType;
  readonly assetId: string;
  readonly farmId: string | null;
  readonly landParcelId: string | null;
  readonly plotId: string | null;
  readonly cropCycleId: string | null;
  readonly assetLabel: string;
  readonly legalOwnerParty: 'MEMBER_FARMER' | 'JOINT_WRITTEN_AGREEMENT';
  readonly operationalManagementAuthorized: boolean;
  readonly custodyAuthorized: boolean;
  readonly aggregationAuthorized: boolean;
  readonly marketingSellingAuthorized: boolean;
  readonly financialEntitlementModel: string;
  readonly consentScopeNotes: string | null;
  readonly memberExplicitConsentGranted: boolean;
  readonly consentGrantedAtIso: string | null;
  readonly consentValidFrom: string;
  readonly consentValidUntil: string | null;
  readonly associationStatus: FpoAssetAssociationStatus;
  readonly statusReason: string | null;
  readonly withdrawnAtIso: string | null;
  readonly suspendedAtIso: string | null;
  readonly ownershipNotice: string;
  readonly createdAtIso: string;
}

export interface UpdateAssetAssociationStatusRequestDto {
  readonly action: 'WITHDRAW' | 'SUSPEND' | 'REACTIVATE';
  readonly reason?: string | null;
}

export interface CreateCollectionCentreRequestDto {
  readonly centreCode?: string;
  readonly centreName: string;
  readonly facilityType?: 'COLLECTION_CENTRE' | 'WAREHOUSE' | 'COLD_STORAGE' | 'PACK_HOUSE';
  readonly stateName: string;
  readonly districtName: string;
  readonly blockTalukaName?: string | null;
  readonly villageName?: string | null;
  readonly addressText: string;
  readonly storageCapacityKg?: number | null;
  readonly storageConditionsNote?: string | null;
  readonly inChargeName?: string | null;
  readonly contactPhoneE164?: string | null;
}

export interface FpoCollectionCentreDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly centreCode: string;
  readonly centreName: string;
  readonly facilityType: string;
  readonly stateName: string;
  readonly districtName: string;
  readonly blockTalukaName: string | null;
  readonly villageName: string | null;
  readonly addressText: string;
  readonly storageCapacityKg: number | null;
  readonly storageConditionsNote: string | null;
  readonly inChargeName: string | null;
  readonly contactPhoneE164: string | null;
  readonly centreStatus: string;
  readonly createdAtIso: string;
}

export interface CreateCollectionScheduleRequestDto {
  readonly collectionCentreId: string;
  readonly cropName: string;
  readonly varietyName?: string | null;
  readonly seasonLabel?: string | null;
  readonly scheduledDate: string;
  readonly timeWindowLabel?: string | null;
  readonly expectedQuantityKg?: number | null;
  readonly instructions?: string | null;
}

export interface FpoCollectionScheduleDto {
  readonly id: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly collectionCentreId: string;
  readonly cropName: string;
  readonly varietyName: string | null;
  readonly seasonLabel: string | null;
  readonly scheduledDate: string;
  readonly timeWindowLabel: string | null;
  readonly expectedQuantityKg: number | null;
  readonly scheduleStatus: string;
  readonly instructions: string | null;
  readonly createdAtIso: string;
}

export interface RecordProduceAggregationRequestDto {
  readonly clientAggregationId?: string;
  readonly memberTenantId: string;
  readonly collectionCentreId: string;
  readonly collectionScheduleId?: string | null;
  readonly produceLotId: string;
  readonly aggregationBatchCode?: string;
  readonly seasonLabel?: string | null;
  readonly ownershipModel: FpoProduceOwnershipModel;
  readonly grossDeliveredQuantity: number;
  readonly acceptedQuantity: number;
  readonly rejectedQuantity?: number;
  readonly downgradedQuantity?: number;
  readonly qualityGrade: FpoQualityGrade;
  readonly moisturePct?: number | null;
  readonly qualityParameters?: Record<string, string | number | boolean>;
  readonly rejectionOrDowngradeReason?: string | null;
  readonly storageLocationLabel?: string | null;
  readonly storageConditionsNote?: string | null;
  readonly weighmentSlipReference?: string | null;
  readonly evidenceDocumentIds?: readonly string[];
}

export interface FpoProduceAggregationDto {
  readonly id: string;
  readonly receiptNumber: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly memberTenantId: string;
  readonly memberUserId: string;
  readonly memberDisplayName: string;
  readonly collectionCentreId: string;
  readonly collectionScheduleId: string | null;
  readonly farmId: string;
  readonly landParcelId: string;
  readonly plotId: string;
  readonly cropCycleId: string;
  readonly harvestId: string;
  readonly produceLotId: string;
  readonly aggregationBatchCode: string;
  readonly cropName: string;
  readonly varietyName: string | null;
  readonly seasonLabel: string | null;
  readonly ownershipModel: FpoProduceOwnershipModel;
  readonly marketingAuthorityVerified: boolean;
  readonly unit: string;
  readonly grossDeliveredQuantity: number;
  readonly acceptedQuantity: number;
  readonly rejectedQuantity: number;
  readonly downgradedQuantity: number;
  readonly acceptedBaseMilli: number;
  readonly allocatedForSaleBaseMilli: number;
  readonly soldBaseMilli: number;
  readonly adjustedBaseMilli: number;
  readonly availableInventoryBaseMilli: number;
  readonly qualityGrade: FpoQualityGrade;
  readonly moisturePct: number | null;
  readonly qualityParameters: Record<string, unknown>;
  readonly rejectionOrDowngradeReason: string | null;
  readonly storageLocationLabel: string | null;
  readonly storageConditionsNote: string | null;
  readonly weighmentSlipReference: string | null;
  readonly verifiedOrganicEligible: boolean;
  readonly verifiedCertificateNumber: string | null;
  readonly aggregationStatus: string;
  readonly weighmentRecordedAtIso: string;
  readonly createdAtIso: string;
}

export interface RequestInventoryMovementOrAdjustmentRequestDto {
  readonly aggregationId: string;
  readonly movementType:
    | 'CENTRE_TRANSFER'
    | 'DAMAGE_SHRINKAGE_ADJUSTMENT'
    | 'QUALITY_DOWNGRADE_ADJUSTMENT'
    | 'RETURN_TO_MEMBER';
  readonly toCentreId?: string | null;
  readonly quantityDeltaBaseMilli: number;
  readonly reason: string;
}

export interface CreateCollectiveProduceListingRequestDto {
  readonly clientListingId?: string;
  readonly ownershipModel: FpoCollectiveListingOwnershipModel;
  readonly displayTitle: string;
  readonly description?: string | null;
  readonly qualityGrade: string;
  readonly expectedPriceInr: number;
  readonly priceUnit?: 'PER_KG' | 'PER_QUINTAL' | 'PER_TONNE' | 'PER_PIECE_UNIT';
  readonly pricingMode?: 'FIXED' | 'NEGOTIABLE';
  readonly minimumOrderQuantity?: number | null;
  readonly pickupLocationLabel: string;
  readonly deliveryOption?: 'FARM_GATE_PICKUP' | 'LOCAL_DELIVERY_POSSIBLE' | 'BUYER_ARRANGED_TRANSPORT';
  readonly availableFromDate?: string;
  readonly availableUntilDate?: string | null;
  readonly requestOrganicCertifiedClaim?: boolean;
  readonly allocations: readonly {
    readonly aggregationId: string;
    readonly allocateQuantityKg: number;
    readonly agreedMemberUnitPricePaise?: number | null;
  }[];
}

export interface FpoCollectiveListingSummaryDto {
  readonly listingId: string;
  readonly listingCode: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly collectiveOwnershipModel: FpoCollectiveListingOwnershipModel;
  readonly aggregationBatchCode: string | null;
  readonly cropName: string;
  readonly displayTitle: string;
  readonly qualityGrade: string;
  readonly availableQuantity: number;
  readonly unit: string;
  readonly expectedPriceInr: number;
  readonly listingStatus: string;
  readonly organicClaimLabel: string;
  readonly verifiedCertificateNumber: string | null;
  readonly allocations: readonly {
    readonly id: string;
    readonly aggregationId: string;
    readonly memberTenantId: string;
    readonly produceLotId: string;
    readonly ownershipModel: FpoProduceOwnershipModel;
    readonly allocatedBaseMilli: number;
    readonly soldBaseMilli: number;
    readonly qualityGrade: string;
  }[];
  readonly createdAtIso: string;
}

export interface RecordInputProcurementDistributionRequestDto {
  readonly bulkRfqId: string;
  readonly orderId?: string | null;
  readonly memberTenantId: string;
  readonly memberUserId?: string;
  readonly memberDisplayName: string;
  readonly requestedPacks: number;
  readonly approvedPacks?: number;
  readonly procuredPacks?: number;
  readonly distributedPacks?: number;
  readonly productBatchNumber?: string | null;
  readonly supplierName?: string | null;
  readonly memberConsentRecorded: boolean;
}

export interface FpoInputProcurementDistributionDto {
  readonly id: string;
  readonly farmerGroupId: string;
  readonly memberTenantId: string;
  readonly memberUserId: string;
  readonly memberDisplayName: string;
  readonly bulkRfqId: string;
  readonly orderId: string | null;
  readonly productId: string;
  readonly supplierName: string | null;
  readonly productBatchNumber: string | null;
  readonly requestedPacks: number;
  readonly approvedPacks: number;
  readonly procuredPacks: number;
  readonly distributedPacks: number;
  readonly outstandingPacks: number;
  readonly memberConsentRecorded: boolean;
  readonly memberConsentAtIso: string | null;
  readonly memberAcknowledgedReceipt: boolean;
  readonly memberAcknowledgedAtIso: string | null;
  readonly memberAcknowledgementNotes: string | null;
  readonly distributionStatus: string;
  readonly updatedAtIso: string;
}

export interface FinancialDeductionItemDto {
  readonly deductionType: 'PACKAGING_HANDLING' | 'TRANSPORTATION' | 'FPO_COMMISSION' | 'GRADING_WEIGHMENT' | 'OTHER_AUTHORIZED';
  readonly amountPaise: number;
  readonly reason: string;
  readonly authorizationReference?: string | null;
}

export interface CreateMemberFinancialAllocationRequestDto {
  readonly orderId: string;
  readonly aggregationId: string;
  readonly allocationMethod: FpoFinancialAllocationMethod;
  readonly contributedQuantityKg: number;
  readonly agreedUnitPricePaise: number;
  readonly deductions?: readonly FinancialDeductionItemDto[];
  readonly allocationAgreementNotes?: string | null;
  readonly adjustmentParentId?: string | null;
}

export interface FpoMemberFinancialAllocationDto {
  readonly id: string;
  readonly statementReference: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly memberTenantId: string;
  readonly memberUserId: string;
  readonly memberDisplayName: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly aggregationId: string;
  readonly allocationMethod: FpoFinancialAllocationMethod;
  readonly contributedQuantityBaseMilli: number;
  readonly qualityGrade: string;
  readonly agreedUnitPricePaise: number;
  readonly grossSaleSharePaise: number;
  readonly packagingHandlingDeductionPaise: number;
  readonly transportDeductionPaise: number;
  readonly fpoCommissionDeductionPaise: number;
  readonly otherAuthorizedDeductionsPaise: number;
  readonly deductionsBreakdown: readonly FinancialDeductionItemDto[];
  readonly totalDeductionsPaise: number;
  readonly netPayableToMemberPaise: number;
  readonly allocationAgreementNotes: string | null;
  readonly approvalStatus: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'ADJUSTED';
  readonly createdByUserId: string;
  readonly approvedByUserId: string | null;
  readonly approvedAtIso: string | null;
  readonly approvalNotes: string | null;
  readonly linkedGc10PayableId: string | null;
  readonly linkedGc10SettlementBatchId: string | null;
  readonly memberSettlementStatus: string;
  readonly settlementReference: string | null;
  readonly adjustmentParentId: string | null;
  readonly isImmutableLocked: boolean;
  readonly createdAtIso: string;
}

export interface FpoGovernanceApprovalDto {
  readonly id: string;
  readonly approvalReference: string;
  readonly farmerGroupId: string;
  readonly workflowType: FpoGovernanceWorkflowType;
  readonly entityType: string;
  readonly entityId: string;
  readonly requiresMakerChecker: boolean;
  readonly approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  readonly requestedByUserId: string;
  readonly requestedByRole: FpoMembershipRole;
  readonly requestSummary: string;
  readonly requestPayload: Record<string, unknown>;
  readonly decidedByUserId: string | null;
  readonly decidedByRole: string | null;
  readonly decisionReason: string | null;
  readonly decidedAtIso: string | null;
  readonly createdAtIso: string;
}

export interface DecideGovernanceApprovalRequestDto {
  readonly decision: 'APPROVED' | 'REJECTED';
  readonly decisionReason: string;
}

export interface FpoOperationsDashboardDto {
  readonly organisation: FpoOrganisationProfileDto;
  readonly metrics: {
    readonly totalMembers: number;
    readonly activeMembers: number;
    readonly pendingMemberships: number;
    readonly associatedFarmsCount: number;
    readonly associatedPlotsCount: number;
    readonly totalAssociatedAreaHectares: number;
    readonly activeCropCyclesCount: number;
    readonly cropWiseArea: readonly {
      readonly cropName: string;
      readonly season: string;
      readonly cyclesCount: number;
      readonly areaHectares: number;
    }[];
    readonly actualHarvestedBaseMilli: number;
    readonly aggregatedAcceptedBaseMilli: number;
    readonly availableInventoryBaseMilli: number;
    readonly allocatedOrSoldBaseMilli: number;
    readonly procurementRfqsCount: number;
    readonly pendingBulkQuotationsCount: number;
    readonly collectiveListingsCount: number;
    readonly openBuyerOrdersCount: number;
    readonly dispatchedShipmentsCount: number;
    readonly totalGrossMemberAllocationsPaise: number;
    readonly totalNetMemberPayablePaise: number;
    readonly outstandingMemberPayablePaise: number;
    readonly certificationSummary: {
      readonly groupApplicationsCount: number;
      readonly certifiedMemberFarmsCount: number;
      readonly inConversionMemberFarmsCount: number;
    };
    readonly pendingGovernanceApprovalsCount: number;
  };
  readonly financialSandboxNotice: string;
}

export interface FpoDashboardFilterQuery {
  readonly village?: string;
  readonly block?: string;
  readonly district?: string;
  readonly crop?: string;
  readonly season?: string;
  readonly memberTenantId?: string;
  readonly farmId?: string;
  readonly status?: string;
}

export interface FpoMemberPersonalSummaryDto {
  readonly memberships: readonly (FpoMemberRecordDto & {
    readonly groupName: string;
    readonly groupType: FpoOrganisationType;
    readonly districtName: string;
    readonly stateName: string;
    readonly platformVerificationStatus: FpoPlatformVerificationStatus;
    readonly isLegallyRegisteredEntity: boolean;
  })[];
  readonly membershipHistory: readonly FpoMembershipHistoryEventDto[];
  readonly assetAssociations: readonly FpoMemberAssetAssociationDto[];
  readonly produceAggregations: readonly FpoProduceAggregationDto[];
  readonly procurementDistributions: readonly FpoInputProcurementDistributionDto[];
  readonly financialAllocations: readonly FpoMemberFinancialAllocationDto[];
}

export interface FpoCertificationCoordinationDto {
  readonly disclaimer: string;
  readonly groupApplications: readonly {
    readonly id: string;
    readonly applicationReference: string;
    readonly scheme: string;
    readonly applicationStatus: string;
    readonly certificateNumber: string | null;
    readonly certificateValidUntil: string | null;
    readonly updatedAt: string;
  }[];
  readonly memberFarmCoverage: readonly {
    readonly memberTenantId: string;
    readonly farmId: string;
    readonly farmName: string;
    readonly village: string | null;
    readonly district: string | null;
    readonly selectedPathway: string;
    readonly conversionStartDate: string | null;
    readonly organicInputsLoggedCount: number;
    readonly isExplicitlyCertified: boolean;
    readonly certificateNumber: string | null;
    readonly certificateValidUntil: string | null;
  }[];
  readonly inspections: readonly {
    readonly id: string;
    readonly inspectionType: string;
    readonly scheduledDate: string;
    readonly inspectorName: string;
    readonly inspectionStatus: string;
    readonly nonConformitiesCount: number;
  }[];
  readonly openCorrectiveActionsCount: number;
}

export interface FpoReportExportDto {
  readonly reportType: string;
  readonly generatedAtIso: string;
  readonly farmerGroupId: string;
  readonly groupName: string;
  readonly rowCount: number;
  readonly csvContent: string;
  readonly rows: readonly Record<string, unknown>[];
}
