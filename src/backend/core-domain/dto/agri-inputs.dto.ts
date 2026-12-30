export type AgriInputSellerType =
  | 'MANUFACTURER'
  | 'AUTHORISED_DEALER_DISTRIBUTOR'
  | 'AGRI_INPUT_RETAILER'
  | 'FPO_COOPERATIVE'
  | 'ELIGIBLE_FARMER_PRODUCER';

export type AgriInputSellerVerificationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED';

export type AgriInputLicenceType =
  | 'FERTILISER_LICENCE'
  | 'SEED_LICENCE'
  | 'INSECTICIDE_PESTICIDE_LICENCE'
  | 'BIOINPUT_REGISTRATION'
  | 'FPO_COOPERATIVE_REGISTRATION'
  | 'DEALER_AUTHORISATION_LETTER'
  | 'MANUFACTURING_LICENCE'
  | 'LAB_QUALITY_CERTIFICATE'
  | 'OTHER_STATUTORY_LICENCE';

export type AgriInputLicenceStatus =
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SUSPENDED';

export type AgriInputDocumentEntityType =
  | 'SELLER_PROFILE'
  | 'SELLER_LICENCE'
  | 'PRODUCT'
  | 'COMPLAINT';

export type AgriInputDocumentType =
  | 'LICENCE_COPY'
  | 'DEALER_AUTHORISATION'
  | 'LAB_TEST_REPORT'
  | 'PRODUCT_SPEC_SHEET'
  | 'PACKAGING_LABEL'
  | 'GST_CERTIFICATE'
  | 'FPO_REGISTRATION'
  | 'COMPLAINT_EVIDENCE'
  | 'PRODUCT_PHOTO'
  | 'OTHER';

export type AgriInputProductListingStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'PUBLISHED'
  | 'PAUSED'
  | 'OUT_OF_STOCK'
  | 'WITHDRAWN'
  | 'ARCHIVED'
  | 'REJECTED'
  | 'SUSPENDED';

export type OrganicSchemeEligibilityStatus =
  | 'UNKNOWN_UNDER_REVIEW'
  | 'PERMITTED_VERIFIED'
  | 'RESTRICTED_VERIFIED'
  | 'NOT_PERMITTED_VERIFIED';

export type AgriInputPackUnit =
  | 'KG'
  | 'GRAM'
  | 'LITRE'
  | 'MILLILITRE'
  | 'PIECE_UNIT'
  | 'QUINTAL'
  | 'METRIC_TONNE';

export type AgriInputComplaintCategory =
  | 'DAMAGED_PACKAGING'
  | 'WRONG_PRODUCT'
  | 'INCORRECT_QUANTITY'
  | 'EXPIRED_PRODUCT'
  | 'SUSPECTED_COUNTERFEIT'
  | 'QUALITY_ISSUE'
  | 'MISSING_DOCUMENTATION';

export type AgriInputComplaintStatus =
  | 'REPORTED'
  | 'UNDER_INVESTIGATION'
  | 'SUPPLIER_RESPONSE_REQUESTED'
  | 'VERIFIED_DEFECT'
  | 'RESOLVED_REFUNDED'
  | 'RESOLVED_REPLACED'
  | 'DISMISSED'
  | 'ESCALATED_REGULATORY';

export interface AgriInputCategoryDto {
  readonly id: string;
  readonly categoryCode: string;
  readonly categoryName: string;
  readonly categoryNameHi: string;
  readonly categoryNameMr: string;
  readonly description: string;
  readonly subcategories: readonly string[];
  readonly mandatoryAttributes: readonly string[];
  readonly requiredSellerLicenceTypes: readonly AgriInputLicenceType[];
  readonly requiredProductDocTypes: readonly AgriInputDocumentType[];
  readonly requiresBatchNumber: boolean;
  readonly requiresMfgExpiryDates: boolean;
  readonly defaultGstRateBps: number;
  readonly organicSchemeReviewRequired: boolean;
  readonly displayOrder: number;
  readonly isActive: boolean;
}

export interface UpsertAgriInputCategoryRequestDto {
  readonly id?: string;
  readonly categoryCode: string;
  readonly categoryName: string;
  readonly categoryNameHi?: string;
  readonly categoryNameMr?: string;
  readonly description: string;
  readonly subcategories?: readonly string[];
  readonly mandatoryAttributes?: readonly string[];
  readonly requiredSellerLicenceTypes?: readonly AgriInputLicenceType[];
  readonly requiredProductDocTypes?: readonly AgriInputDocumentType[];
  readonly requiresBatchNumber?: boolean;
  readonly requiresMfgExpiryDates?: boolean;
  readonly defaultGstRateBps?: number;
  readonly organicSchemeReviewRequired?: boolean;
  readonly displayOrder?: number;
  readonly isActive?: boolean;
}

export interface AgriInputComplianceRuleDto {
  readonly id: string;
  readonly ruleCode: string;
  readonly categoryId: string;
  readonly stateCode: string;
  readonly ruleTitle: string;
  readonly requiredLicenceTypes: readonly AgriInputLicenceType[];
  readonly requiredProductDocTypes: readonly AgriInputDocumentType[];
  readonly mandatoryAttributes: readonly string[];
  readonly enforceExpiryCheck: boolean;
  readonly statutoryReferenceNote: string | null;
  readonly isActive: boolean;
  readonly updatedAtIso: string;
}

export interface UpsertComplianceRuleRequestDto {
  readonly id?: string;
  readonly ruleCode: string;
  readonly categoryId: string;
  readonly stateCode: string;
  readonly ruleTitle: string;
  readonly requiredLicenceTypes?: readonly AgriInputLicenceType[];
  readonly requiredProductDocTypes?: readonly AgriInputDocumentType[];
  readonly mandatoryAttributes?: readonly string[];
  readonly enforceExpiryCheck?: boolean;
  readonly statutoryReferenceNote?: string;
  readonly isActive?: boolean;
}

export interface AgriInputSellerLicenceDto {
  readonly id: string;
  readonly sellerProfileId: string;
  readonly licenceType: AgriInputLicenceType;
  readonly licenceNumber: string;
  readonly issuingAuthority: string;
  readonly applicableStateCode: string;
  readonly validFrom: string;
  readonly validUntil: string;
  readonly isCurrentlyExpired: boolean;
  readonly verificationStatus: AgriInputLicenceStatus;
  readonly verificationNotes: string | null;
  readonly verifiedAtIso: string | null;
}

export interface AgriInputDocumentDto {
  readonly id: string;
  readonly tenantId: string;
  readonly entityType: AgriInputDocumentEntityType;
  readonly entityId: string;
  readonly documentType: AgriInputDocumentType;
  readonly documentTitle: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256Checksum: string;
  readonly verificationStatus: 'UPLOADED' | 'VERIFIED' | 'REJECTED';
  readonly verificationNotes: string | null;
  readonly createdAtIso: string;
}

export interface AgriInputSellerProfileDto {
  readonly id: string;
  readonly tenantId: string;
  readonly ownerUserId: string;
  readonly publicDisplayId: string;
  readonly sellerType: AgriInputSellerType;
  readonly businessName: string;
  readonly legalEntityName: string | null;
  readonly contactPersonName: string;
  readonly contactPhoneE164: string;
  readonly contactEmail: string | null;
  readonly gstin: string | null;
  readonly businessAddress: string;
  readonly district: string;
  readonly stateCode: string;
  readonly pincode: string | null;
  readonly operatingStates: readonly string[];
  readonly verificationStatus: AgriInputSellerVerificationStatus;
  readonly verificationNotes: string | null;
  readonly rejectionOrSuspensionReason: string | null;
  readonly verifiedAtIso: string | null;
  readonly submittedAtIso: string | null;
  readonly expiresAt: string | null;
  readonly farmerGroupId: string | null;
  readonly isActive: boolean;
  readonly licences: readonly AgriInputSellerLicenceDto[];
  readonly documents: readonly AgriInputDocumentDto[];
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface UpsertSellerProfileRequestDto {
  readonly sellerType: AgriInputSellerType;
  readonly businessName: string;
  readonly legalEntityName?: string;
  readonly contactPersonName: string;
  readonly contactPhoneE164: string;
  readonly contactEmail?: string;
  readonly gstin?: string;
  readonly businessAddress: string;
  readonly district: string;
  readonly stateCode: string;
  readonly pincode?: string;
  readonly operatingStates?: readonly string[];
  readonly farmerGroupId?: string;
}

export interface AddSellerLicenceRequestDto {
  readonly sellerProfileId: string;
  readonly licenceType: AgriInputLicenceType;
  readonly licenceNumber: string;
  readonly issuingAuthority: string;
  readonly applicableStateCode?: string;
  readonly validFrom: string;
  readonly validUntil: string;
}

export interface UploadAgriInputDocumentRequestDto {
  readonly entityType: AgriInputDocumentEntityType;
  readonly entityId: string;
  readonly documentType: AgriInputDocumentType;
  readonly documentTitle: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly contentBase64: string;
}

export interface AdminReviewSellerRequestDto {
  readonly verificationStatus: AgriInputSellerVerificationStatus;
  readonly verificationNotes?: string;
  readonly rejectionOrSuspensionReason?: string;
  readonly expiresAt?: string;
}

export interface AdminReviewLicenceRequestDto {
  readonly verificationStatus: AgriInputLicenceStatus;
  readonly verificationNotes?: string;
}

export interface AgriInputProductDto {
  readonly id: string;
  readonly tenantId: string;
  readonly sellerProfileId: string;
  readonly categoryId: string;
  readonly categoryCode?: string;
  readonly categoryName?: string;
  readonly subcategoryName: string | null;
  readonly publicDisplayId: string;
  readonly skuCode: string;
  readonly productName: string;
  readonly productNameHi: string | null;
  readonly productNameMr: string | null;
  readonly brandName: string;
  readonly manufacturerName: string;
  readonly description: string;
  readonly specifications: Record<string, string | number | boolean>;
  readonly compositionText: string;
  readonly packSizeValue: number;
  readonly packSizeUnit: AgriInputPackUnit;
  readonly packSizeLabel: string;
  readonly unitPricePaise: number;
  readonly unitPriceInr: number;
  readonly gstRateBps: number;
  readonly deliveryChargePerPackPaise: number;
  readonly estimatedGstPerPackPaise: number;
  readonly estimatedTotalPerPackPaise: number;
  readonly minOrderQuantity: number;
  readonly maxOrderQuantity: number | null;
  readonly availableStockUnits: number;
  readonly reservedStockUnits: number;
  readonly batchNumber: string | null;
  readonly manufacturingDate: string | null;
  readonly expiryDate: string | null;
  readonly storageInstructions: string | null;
  readonly handlingPrecautions: string | null;
  readonly usageInstructions: string | null;
  readonly safetyWarnings: string | null;
  readonly applicableStates: readonly string[];
  readonly linkedLicenceIds: readonly string[];
  readonly listingStatus: AgriInputProductListingStatus;
  readonly reviewNotes: string | null;
  readonly sellerClaimsOrganicMarketing: boolean;
  readonly pgsIndiaEligibilityStatus: OrganicSchemeEligibilityStatus;
  readonly npopEligibilityStatus: OrganicSchemeEligibilityStatus;
  readonly organicEligibilitySource: string | null;
  readonly organicEligibilityNotes: string | null;
  readonly organicEligibilityVerifiedAtIso: string | null;
  readonly sellerSummary?: {
    readonly id: string;
    readonly publicDisplayId: string;
    readonly sellerType: AgriInputSellerType;
    readonly businessName: string;
    readonly district: string;
    readonly stateCode: string;
    readonly verificationStatus: AgriInputSellerVerificationStatus;
    readonly gstinPresent: boolean;
  };
  readonly verifiedLicences?: readonly {
    readonly id: string;
    readonly licenceType: AgriInputLicenceType;
    readonly licenceNumber: string;
    readonly issuingAuthority: string;
    readonly validUntil: string;
  }[];
  readonly productDocuments?: readonly {
    readonly id: string;
    readonly documentType: AgriInputDocumentType;
    readonly documentTitle: string;
    readonly mimeType: string;
    readonly byteSize: number;
    readonly verificationStatus: string;
  }[];
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface UpsertAgriInputProductRequestDto {
  readonly id?: string;
  readonly sellerProfileId: string;
  readonly categoryId: string;
  readonly subcategoryName?: string;
  readonly skuCode: string;
  readonly productName: string;
  readonly productNameHi?: string;
  readonly productNameMr?: string;
  readonly brandName: string;
  readonly manufacturerName: string;
  readonly description: string;
  readonly specifications?: Record<string, string | number | boolean>;
  readonly compositionText: string;
  readonly packSizeValue: number;
  readonly packSizeUnit: AgriInputPackUnit;
  readonly packSizeLabel: string;
  readonly unitPricePaise: number;
  readonly gstRateBps?: number;
  readonly deliveryChargePerPackPaise?: number;
  readonly minOrderQuantity?: number;
  readonly maxOrderQuantity?: number;
  readonly availableStockUnits: number;
  readonly batchNumber?: string;
  readonly manufacturingDate?: string;
  readonly expiryDate?: string;
  readonly storageInstructions?: string;
  readonly handlingPrecautions?: string;
  readonly usageInstructions?: string;
  readonly safetyWarnings?: string;
  readonly applicableStates?: readonly string[];
  readonly linkedLicenceIds?: readonly string[];
  readonly sellerClaimsOrganicMarketing?: boolean;
}

export interface UpdateProductLifecycleRequestDto {
  readonly targetStatus: 'PENDING_REVIEW' | 'PUBLISHED' | 'PAUSED' | 'WITHDRAWN' | 'ARCHIVED';
  readonly availableStockUnits?: number;
  readonly notes?: string;
}

export interface AdminReviewProductRequestDto {
  readonly targetStatus: 'PUBLISHED' | 'REJECTED' | 'SUSPENDED';
  readonly reviewNotes?: string;
}

export interface AdminReviewOrganicEligibilityRequestDto {
  readonly pgsIndiaEligibilityStatus: OrganicSchemeEligibilityStatus;
  readonly npopEligibilityStatus: OrganicSchemeEligibilityStatus;
  readonly organicEligibilitySource: string;
  readonly organicEligibilityNotes?: string;
}

export interface AgriInputCartItemDto {
  readonly id: string;
  readonly productId: string;
  readonly sellerProfileId: string;
  readonly quantityPacks: number;
  readonly notes: string | null;
  readonly productName: string;
  readonly brandName: string;
  readonly packSizeLabel: string;
  readonly sellerBusinessName: string;
  readonly unitPricePaise: number;
  readonly gstRateBps: number;
  readonly deliveryChargePerPackPaise: number;
  readonly lineSubtotalPaise: number;
  readonly lineGstPaise: number;
  readonly lineDeliveryPaise: number;
  readonly lineTotalPaise: number;
  readonly availableStockUnits: number;
  readonly listingStatus: AgriInputProductListingStatus;
}

export interface AgriInputCartSummaryDto {
  readonly items: readonly AgriInputCartItemDto[];
  readonly subtotalPaise: number;
  readonly gstPaise: number;
  readonly deliveryPaise: number;
  readonly grandTotalPaise: number;
}

export interface CheckoutInputOrderRequestDto {
  readonly fromCart?: boolean;
  readonly items?: readonly {
    readonly productId: string;
    readonly quantityPacks: number;
  }[];
  readonly deliveryLocationLabel: string;
  readonly deliveryTerms?: 'LOCAL_DELIVERY_POSSIBLE' | 'FARM_GATE_PICKUP' | 'BUYER_ARRANGED_TRANSPORT';
  readonly expectedFulfilmentDate?: string;
  readonly commercialRemarks?: string;
  readonly clientOrderKey?: string;
  readonly farmerConfirmedOrder: boolean;
}

export interface AgriInputOrderLineItemDto {
  readonly id: string;
  readonly lineNumber: number;
  readonly inputProductId: string | null;
  readonly productName: string;
  readonly brandOrVariety: string | null;
  readonly packSizeLabel: string | null;
  readonly batchNumber: string | null;
  readonly quantityPacks: number;
  readonly unit: string;
  readonly unitPriceInr: number;
  readonly lineSubtotalInr: number;
  readonly taxRateBps: number;
  readonly taxAmountInr: number;
  readonly deliveryChargeInr: number;
}

export interface AgriInputOrderSummaryDto {
  readonly id: string;
  readonly orderReference: string;
  readonly publicDisplayId: string;
  readonly invoiceNumber: string | null;
  readonly inputOrderType: 'DIRECT_CART' | 'FPO_BULK_RFQ';
  readonly farmerGroupId: string | null;
  readonly sellerProfileId: string | null;
  readonly sellerTenantId: string;
  readonly sellerBusinessName: string;
  readonly buyerTenantId: string;
  readonly buyerDisplayName: string;
  readonly orderStatus: string;
  readonly financialStatus: string;
  readonly subtotalInr: number;
  readonly taxOrOtherChargesInr: number;
  readonly deliveryChargesInr: number;
  readonly totalOrderValueInr: number;
  readonly totalOrderPaise: number;
  readonly paidAmountPaise: number;
  readonly deliveryTerms: string;
  readonly pickupLocationLabel: string;
  readonly deliveryLocationLabel: string | null;
  readonly lineItems: readonly AgriInputOrderLineItemDto[];
  readonly shipmentsCount: number;
  readonly latestShipmentStatus: string | null;
  readonly complaintsCount: number;
  readonly recordedOrganicApplicationsCount: number;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface BulkRfqMemberAggregationDto {
  readonly memberUserId?: string;
  readonly memberName: string;
  readonly farmId?: string;
  readonly requestedPacks: number;
  readonly consentRecorded: boolean;
}

export interface CreateBulkRfqRequestDto {
  readonly farmerGroupId: string;
  readonly productId: string;
  readonly memberAggregations: readonly BulkRfqMemberAggregationDto[];
  readonly targetUnitPricePaise?: number;
  readonly deliveryLocationLabel: string;
  readonly expectedDeliveryDate?: string;
  readonly notes?: string;
}

export interface SubmitBulkQuotationRequestDto {
  readonly offeredPacks: number;
  readonly offeredUnitPricePaise: number;
  readonly gstRateBps?: number;
  readonly deliveryChargePaise?: number;
  readonly validDays?: number;
  readonly sellerNotes?: string;
}

export interface CounterBulkQuotationRequestDto {
  readonly counterUnitPricePaise: number;
  readonly counterNotes?: string;
}

export interface AgriInputBulkQuotationDto {
  readonly id: string;
  readonly quotationReference: string;
  readonly publicDisplayId: string;
  readonly bulkRfqId: string;
  readonly versionNumber: number;
  readonly offeredPacks: number;
  readonly offeredUnitPricePaise: number;
  readonly gstRateBps: number;
  readonly deliveryChargePaise: number;
  readonly totalPayablePaise: number;
  readonly validUntilIso: string;
  readonly quotationStatus: string;
  readonly counterUnitPricePaise: number | null;
  readonly counterNotes: string | null;
  readonly sellerNotes: string | null;
  readonly convertedOrderId: string | null;
  readonly createdAtIso: string;
}

export interface AgriInputBulkRfqDto {
  readonly id: string;
  readonly rfqReference: string;
  readonly publicDisplayId: string;
  readonly farmerGroupId: string;
  readonly farmerGroupName?: string;
  readonly buyerTenantId: string;
  readonly sellerTenantId: string;
  readonly sellerProfileId: string;
  readonly sellerBusinessName?: string;
  readonly productId: string;
  readonly productName?: string;
  readonly totalRequestedPacks: number;
  readonly memberAggregations: readonly BulkRfqMemberAggregationDto[];
  readonly targetUnitPricePaise: number | null;
  readonly deliveryLocationLabel: string;
  readonly expectedDeliveryDate: string | null;
  readonly rfqStatus: string;
  readonly notes: string | null;
  readonly quotations: readonly AgriInputBulkQuotationDto[];
  readonly createdAtIso: string;
}

export interface RecordOrganicApplicationFromOrderRequestDto {
  readonly orderLineItemId?: string;
  readonly farmId: string;
  readonly landParcelId?: string;
  readonly plotId?: string;
  readonly cropCycleId?: string;
  readonly applicationDate: string;
  readonly quantity: number;
  readonly unit: string;
  readonly applicationMethod: string;
  readonly notes?: string;
  readonly voiceAssistedEntry?: boolean;
  readonly farmerConfirmedApplication: boolean;
}

export interface CreateProductComplaintRequestDto {
  readonly orderId: string;
  readonly orderLineItemId?: string;
  readonly productId?: string;
  readonly complaintCategory: AgriInputComplaintCategory;
  readonly batchNumber?: string;
  readonly description: string;
  readonly evidenceDocumentIds?: readonly string[];
  readonly markOrderDisputed?: boolean;
}

export interface AgriInputComplaintDto {
  readonly id: string;
  readonly complaintReference: string;
  readonly publicDisplayId: string;
  readonly orderId: string;
  readonly orderLineItemId: string | null;
  readonly productId: string;
  readonly productName?: string;
  readonly sellerProfileId: string;
  readonly sellerBusinessName?: string;
  readonly complaintCategory: AgriInputComplaintCategory;
  readonly batchNumber: string | null;
  readonly invoiceNumber: string | null;
  readonly description: string;
  readonly evidenceDocumentIds: readonly string[];
  readonly deliveryExceptionId: string | null;
  readonly investigationStatus: AgriInputComplaintStatus;
  readonly supplierResponseNotes: string | null;
  readonly adminInvestigationNotes: string | null;
  readonly confirmedCounterfeitByAuthority: boolean;
  readonly resolvedAtIso: string | null;
  readonly createdAtIso: string;
}

export interface AdminGovernanceOverviewDto {
  readonly categories: readonly AgriInputCategoryDto[];
  readonly complianceRules: readonly AgriInputComplianceRuleDto[];
  readonly sellers: readonly AgriInputSellerProfileDto[];
  readonly products: readonly AgriInputProductDto[];
  readonly complaints: readonly AgriInputComplaintDto[];
  readonly supplierQualitySummary: readonly {
    readonly sellerProfileId: string;
    readonly businessName: string;
    readonly verificationStatus: AgriInputSellerVerificationStatus;
    readonly totalComplaints: number;
    readonly openComplaints: number;
    readonly verifiedDefects: number;
    readonly expiredLicencesCount: number;
  }[];
  readonly financialSafety: {
    readonly paymentLiveModeEnabled: boolean;
    readonly payoutLiveModeEnabled: boolean;
    readonly sandboxModeEnforced: boolean;
  };
}
