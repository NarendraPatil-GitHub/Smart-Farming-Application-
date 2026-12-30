import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';

export interface IndianLocationPreset {
  readonly stateCode: string;
  readonly stateLabels: Record<SupportedFarmerLocale, string>;
  readonly districts: readonly {
    readonly districtName: string;
    readonly districtLabels: Record<SupportedFarmerLocale, string>;
    readonly centerLat: number;
    readonly centerLon: number;
    readonly talukas: readonly {
      readonly talukaName: string;
      readonly villages: readonly string[];
    }[];
  }[];
}

export const INDIAN_LOCATION_PRESETS: readonly IndianLocationPreset[] = [
  {
    stateCode: 'MH',
    stateLabels: {
      en: 'Maharashtra',
      hi: 'महाराष्ट्र',
      mr: 'महाराष्ट्र',
    },
    districts: [
      {
        districtName: 'Nashik',
        districtLabels: { en: 'Nashik', hi: 'नाशिक', mr: 'नाशिक' },
        centerLat: 20.006,
        centerLon: 73.786,
        talukas: [
          {
            talukaName: 'Niphad',
            villages: ['Pimpalgaon Baswant', 'Ozar', 'Lasalgaon', 'Ugaon'],
          },
          {
            talukaName: 'Dindori',
            villages: ['Vani', 'Mohadi', 'Khedgaon', 'Janori'],
          },
          {
            talukaName: 'Sinnar',
            villages: ['Musalgaon', 'Wavi', 'Nandur Shingote'],
          },
        ],
      },
      {
        districtName: 'Pune',
        districtLabels: { en: 'Pune', hi: 'पुणे', mr: 'पुणे' },
        centerLat: 18.151,
        centerLon: 74.577,
        talukas: [
          {
            talukaName: 'Baramati',
            villages: ['Malegaon Budruk', 'Dorlewadi', 'Katewadi', 'Supe'],
          },
          {
            talukaName: 'Junnar',
            villages: ['Narayangaon', 'Otur', 'Alephata'],
          },
        ],
      },
      {
        districtName: 'Sangli',
        districtLabels: { en: 'Sangli', hi: 'सांगली', mr: 'सांगली' },
        centerLat: 16.852,
        centerLon: 74.581,
        talukas: [
          {
            talukaName: 'Miraj',
            villages: ['Bedag', 'Arag', 'Kavalapur'],
          },
          {
            talukaName: 'Tasgaon',
            villages: ['Savalaj', 'Manerajuri', 'Visapur'],
          },
        ],
      },
    ],
  },
  {
    stateCode: 'GJ',
    stateLabels: {
      en: 'Gujarat',
      hi: 'गुजरात',
      mr: 'गुजरात',
    },
    districts: [
      {
        districtName: 'Anand',
        districtLabels: { en: 'Anand', hi: 'आणंद', mr: 'आणंद' },
        centerLat: 22.564,
        centerLon: 72.928,
        talukas: [
          {
            talukaName: 'Anand',
            villages: ['Karamsad', 'mogri', 'Lambhvel'],
          },
        ],
      },
    ],
  },
  {
    stateCode: 'KA',
    stateLabels: {
      en: 'Karnataka',
      hi: 'कर्नाटक',
      mr: 'कर्नाटक',
    },
    districts: [
      {
        districtName: 'Belagavi',
        districtLabels: { en: 'Belagavi', hi: 'बेलगावी', mr: 'बेळगाव' },
        centerLat: 16.728,
        centerLon: 75.061,
        talukas: [
          {
            talukaName: 'Athani',
            villages: ['Ugar Khurd', 'Kagwad', 'Ainapur'],
          },
        ],
      },
    ],
  },
  {
    stateCode: 'MP',
    stateLabels: {
      en: 'Madhya Pradesh',
      hi: 'मध्य प्रदेश',
      mr: 'मध्य प्रदेश',
    },
    districts: [
      {
        districtName: 'Indore',
        districtLabels: { en: 'Indore', hi: 'इंदौर', mr: 'इंदूर' },
        centerLat: 22.552,
        centerLon: 75.765,
        talukas: [
          {
            talukaName: 'Mhow',
            villages: ['Simrol', 'Kodariya', 'Harsola'],
          },
        ],
      },
    ],
  },
];

export interface FarmerTranslations {
  readonly brandName: string;
  readonly navHome: string;
  readonly navFarms: string;
  readonly navParcels: string;
  readonly navPlots: string;
  readonly ctaAddFarm: string;
  readonly languageLabel: string;
  readonly signOutLabel: string;
  readonly connectionOnline: string;
  readonly connectionOffline: string;

  // Onboarding / Sign-In
  readonly signInHeading: string;
  readonly signInSubheading: string;
  readonly farmerNameLabel: string;
  readonly farmerNamePlaceholder: string;
  readonly mobileNumberLabel: string;
  readonly mobileNumberHint: string;
  readonly villageOrFarmGroupLabel: string;
  readonly villageOrFarmGroupPlaceholder: string;
  readonly roleLabel: string;
  readonly roleFarmOperator: string;
  readonly roleFarmManager: string;
  readonly roleLandOwner: string;
  readonly startUsingKrishiSetu: string;
  readonly quickFillSampleFarmer: string;

  // Home Screen
  readonly welcomeGreeting: string;
  readonly homeTagline: string;
  readonly summaryFarms: string;
  readonly summaryParcels: string;
  readonly summaryPlots: string;
  readonly summaryStatus: string;
  readonly statusReady: string;
  readonly statusSetupNeeded: string;
  readonly quickActionsHeading: string;
  readonly actionAddFarm: string;
  readonly actionAddFarmDesc: string;
  readonly actionAddParcel: string;
  readonly actionAddParcelDesc: string;
  readonly actionAddPlot: string;
  readonly actionAddPlotDesc: string;
  readonly myFarmsHeading: string;
  readonly emptyFarmsTitle: string;
  readonly emptyFarmsDescription: string;
  readonly viewDetails: string;
  readonly editDetails: string;
  readonly backToHome: string;
  readonly backToFarm: string;
  readonly backToParcel: string;

  // Farm Form & Details
  readonly createFarmTitle: string;
  readonly editFarmTitle: string;
  readonly farmNameLabel: string;
  readonly farmNamePlaceholder: string;
  readonly stateLabel: string;
  readonly districtLabel: string;
  readonly talukaLabel: string;
  readonly villageLabel: string;
  readonly totalAreaHectaresLabel: string;
  readonly areaAcresHelper: string;
  readonly farmNotesLabel: string;
  readonly farmNotesPlaceholder: string;
  readonly farmStatusLabel: string;
  readonly saveFarmButton: string;
  readonly savingLabel: string;
  readonly cancelButton: string;

  // Parcel Form & Details
  readonly landParcelsHeading: string;
  readonly addLandParcelButton: string;
  readonly emptyParcelsTitle: string;
  readonly emptyParcelsDescription: string;
  readonly createParcelTitle: string;
  readonly editParcelTitle: string;
  readonly parcelNameLabel: string;
  readonly parcelNamePlaceholder: string;
  readonly surveyGatNumberLabel: string;
  readonly surveyGatNumberPlaceholder: string;
  readonly parcelAreaHectaresLabel: string;
  readonly parcelInitialModeLabel: string;
  readonly parcelModeProvisional: string;
  readonly parcelModeDraft: string;
  readonly ownershipRelationshipLabel: string;
  readonly landownerNameLabel: string;
  readonly relationshipOwner: string;
  readonly relationshipCoOwner: string;
  readonly relationshipLeaseholder: string;
  readonly relationshipBatai: string;
  readonly relationshipFamily: string;
  readonly grantOperationalAccessLabel: string;
  readonly grantFinancialAccessLabel: string;
  readonly boundarySectionTitle: string;
  readonly boundarySectionHelp: string;
  readonly saveParcelButton: string;
  readonly verifyParcelButton: string;
  readonly markDisputedButton: string;
  readonly checkMarketplaceEligibilityButton: string;

  // Plot Form & Details
  readonly plotsHeading: string;
  readonly addPlotButton: string;
  readonly emptyPlotsTitle: string;
  readonly emptyPlotsDescription: string;
  readonly createPlotTitle: string;
  readonly editPlotTitle: string;
  readonly plotNameLabel: string;
  readonly plotNamePlaceholder: string;
  readonly selectParentParcelLabel: string;
  readonly plotPositionPresetLabel: string;
  readonly plotPositionWest: string;
  readonly plotPositionEast: string;
  readonly plotPositionNorth: string;
  readonly plotPositionSouth: string;
  readonly plotPositionFull: string;
  readonly plotAreaHectaresLabel: string;
  readonly soilTypeLabel: string;
  readonly soilBlackCotton: string;
  readonly soilRedLoam: string;
  readonly soilAlluvial: string;
  readonly soilLaterite: string;
  readonly irrigationLabel: string;
  readonly irrigationDrip: string;
  readonly irrigationWell: string;
  readonly irrigationCanal: string;
  readonly irrigationRainfed: string;
  readonly plotStatusLabel: string;
  readonly plotStatusActive: string;
  readonly plotStatusFallow: string;
  readonly plotStatusDraft: string;
  readonly savePlotButton: string;

  // Units & Common Labels
  readonly unitHectares: string;
  readonly unitAcres: string;
  readonly parcelsCountLabel: string;
  readonly plotsCountLabel: string;
  readonly surveyLabelShort: string;
  readonly fieldMapHeading: string;
  readonly mandatoryFieldsNote: string;
  readonly optionalTag: string;

  // WU-P0-33: Crop Cycle & Farm Activity Management
  readonly navCrops: string;
  readonly myCropsHeading: string;
  readonly myCropsSubheading: string;
  readonly activeCropsCountLabel: string;
  readonly nearingHarvestCountLabel: string;
  readonly recentActivitiesCountLabel: string;
  readonly startCropButton: string;
  readonly recordActivityButton: string;
  readonly viewActivityHistoryButton: string;
  readonly completeCropButton: string;
  readonly cancelCropButton: string;
  readonly emptyCropsTitle: string;
  readonly emptyCropsDescription: string;
  readonly emptyActivitiesTitle: string;
  readonly emptyActivitiesDescription: string;

  // Start Crop Workflow
  readonly startCropModalTitle: string;
  readonly selectFarmLabel: string;
  readonly selectPlotLabel: string;
  readonly cropNameLabel: string;
  readonly cropNamePlaceholder: string;
  readonly cropCategoryLabel: string;
  readonly categoryCerealsMillets: string;
  readonly categoryPulsesOilseeds: string;
  readonly categoryFruitsOrchard: string;
  readonly categoryVegetables: string;
  readonly categoryCashCropsSpices: string;
  readonly categoryFodderOther: string;
  readonly varietyOrSeedLabel: string;
  readonly varietyOrSeedPlaceholder: string;
  readonly seasonLabel: string;
  readonly seasonKharif: string;
  readonly seasonRabi: string;
  readonly seasonZaid: string;
  readonly seasonAnnual: string;
  readonly seasonPerennial: string;
  readonly seasonOther: string;
  readonly sowingDateLabel: string;
  readonly expectedHarvestDateLabel: string;
  readonly cropStatusInitialLabel: string;
  readonly cropStatusActiveOption: string;
  readonly cropStatusPlannedOption: string;
  readonly cropNotesLabel: string;
  readonly saveCropCycleButton: string;

  // Record Activity Workflow & 13 Activity Types
  readonly recordActivityModalTitle: string;
  readonly selectCropCycleLabel: string;
  readonly activityTypeLabel: string;
  readonly activityDateLabel: string;
  readonly actSowingPlanting: string;
  readonly actIrrigation: string;
  readonly actFertilizer: string;
  readonly actOrganicManure: string;
  readonly actPestControl: string;
  readonly actDiseaseManagement: string;
  readonly actWeedControl: string;
  readonly actSoilPreparation: string;
  readonly actPruning: string;
  readonly actLabourActivity: string;
  readonly actCropInspection: string;
  readonly actHarvest: string;
  readonly actOther: string;

  // Dynamic Activity Fields
  readonly irrigationMethodLabel: string;
  readonly irrMethodDrip: string;
  readonly irrMethodSprinkler: string;
  readonly irrMethodFlood: string;
  readonly irrMethodRainfed: string;
  readonly irrMethodOther: string;
  readonly durationHoursLabel: string;
  readonly waterQuantityLabel: string;
  readonly productOrMaterialNameLabel: string;
  readonly productOrMaterialPlaceholder: string;
  readonly materialSubtypeLabel: string;
  readonly quantityLabel: string;
  readonly unitLabel: string;
  readonly applicationMethodLabel: string;
  readonly pestOrDiseaseNameLabel: string;
  readonly pestOrDiseasePlaceholder: string;
  readonly labourCountLabel: string;
  readonly costInrLabel: string;
  readonly activityNotesLabel: string;
  readonly attachPhotoLabel: string;
  readonly attachPhotoHelp: string;
  readonly saveActivityButton: string;

  // Timeline & Filters
  readonly timelineHeading: string;
  readonly filterByActivityTypeLabel: string;
  readonly filterAllActivitiesOption: string;
  readonly filterFromDateLabel: string;
  readonly filterToDateLabel: string;
  readonly clearFiltersButton: string;
  readonly photoAttachedBadge: string;
  readonly offlineQueuedBadge: string;
  readonly syncPendingButton: string;

  // WU-P0-34: Harvest & Produce Lot Management
  readonly navProduceLots: string;
  readonly harvestSectionHeading: string;
  readonly harvestSectionSubheading: string;
  readonly recordHarvestButton: string;
  readonly manageProduceButton: string;
  readonly createProduceLotButton: string;
  readonly viewHarvestHistoryButton: string;
  readonly totalHarvestRecordsLabel: string;
  readonly totalHarvestedProduceLabel: string;
  readonly assignedToLotsLabel: string;
  readonly availableForLotsLabel: string;
  readonly inStorageProduceLabel: string;
  readonly remainingProduceLabel: string;

  // Agricultural Units
  readonly unitKg: string;
  readonly unitGram: string;
  readonly unitQuintal: string;
  readonly unitMetricTonne: string;
  readonly unitPiece: string;
  readonly unitCrate: string;
  readonly unitOther: string;

  // Harvest Types & Methods
  readonly harvestTypeLabel: string;
  readonly harvestTypeMain: string;
  readonly harvestTypePartial: string;
  readonly harvestTypeSubsequent: string;
  readonly harvestMethodLabel: string;
  readonly harvestMethodManual: string;
  readonly harvestMethodMechanized: string;
  readonly harvestMethodCombined: string;
  readonly harvestMethodOther: string;

  // Produce Quality & Self-Declared Distinction
  readonly qualityGradeLabel: string;
  readonly gradeAOption: string;
  readonly gradeBOption: string;
  readonly gradeCOption: string;
  readonly gradeOtherOption: string;
  readonly gradeNotGradedOption: string;
  readonly selfDeclaredQualityDisclaimer: string;
  readonly qualityNotesLabel: string;
  readonly visualQualityLabel: string;

  // Guided Record Harvest Workflow
  readonly recordHarvestModalTitle: string;
  readonly editHarvestModalTitle: string;
  readonly harvestDateLabel: string;
  readonly harvestQuantityLabel: string;
  readonly harvestNotesLabel: string;
  readonly harvestNotesPlaceholder: string;
  readonly saveHarvestButton: string;
  readonly harvestSavedNextStepTitle: string;
  readonly harvestSavedNextStepDesc: string;
  readonly createProduceLotNowButton: string;
  readonly doneForNowButton: string;

  // Produce Lot & Storage Management
  readonly produceLotsScreenHeading: string;
  readonly produceLotsScreenSubheading: string;
  readonly createProduceLotModalTitle: string;
  readonly editProduceLotModalTitle: string;
  readonly updateStorageModalTitle: string;
  readonly selectHarvestRecordLabel: string;
  readonly availableFromHarvestHelper: string;
  readonly lotQuantityLabel: string;
  readonly lotSeparationBasisLabel: string;
  readonly basisQuality: string;
  readonly basisSize: string;
  readonly basisStorage: string;
  readonly basisPackaging: string;
  readonly basisDestination: string;
  readonly basisGeneral: string;
  readonly storageTypeLabel: string;
  readonly storageFarmStorage: string;
  readonly storageWarehouse: string;
  readonly storageColdStorage: string;
  readonly storageOther: string;
  readonly storageNoneYet: string;
  readonly storageLocationNameLabel: string;
  readonly storageLocationPlaceholder: string;
  readonly storageDateLabel: string;
  readonly packagingTypeLabel: string;
  readonly packagingTypePlaceholder: string;
  readonly bagOrCrateCountLabel: string;
  readonly storageNotesLabel: string;
  readonly intendedDestinationLabel: string;
  readonly lotStatusLabel: string;
  readonly lotStatusHarvested: string;
  readonly lotStatusStored: string;
  readonly lotStatusClosed: string;
  readonly saveProduceLotButton: string;
  readonly saveStorageButton: string;
  readonly updateStorageButton: string;
  readonly emptyHarvestsTitle: string;
  readonly emptyHarvestsDescription: string;
  readonly emptyProduceLotsTitle: string;
  readonly emptyProduceLotsDescription: string;
  readonly syncPendingHarvestsButton: string;

  // GC-01: Authentication (OTP Login & Logout), Switch Farmer, Area Units, Voice Input & PWA
  readonly sendOtpButton: string;
  readonly verifyOtpAndSignInButton: string;
  readonly otpCodeLabel: string;
  readonly otpCodePlaceholder: string;
  readonly resendOtpButton: string;
  readonly resendOtpWaitLabel: string;
  readonly changeMobileNumberButton: string;
  readonly devModeOtpHintLabel: string;
  readonly logoutButton: string;
  readonly sessionExpiredBanner: string;

  readonly switchFarmerButton: string;
  readonly switchFarmerModalTitle: string;
  readonly switchFarmerModalSubheading: string;
  readonly currentWorkspaceBadge: string;
  readonly switchToThisWorkspaceButton: string;
  readonly singleWorkspaceNotice: string;
  readonly addAnotherWorkspaceButton: string;
  readonly newWorkspaceNameLabel: string;
  readonly createWorkspaceButton: string;
  readonly permissionsSummaryLabel: string;
  readonly permOperationalFull: string;
  readonly permPassiveOwnerReadOnly: string;

  readonly areaUnitLabel: string;
  readonly unitHectareOption: string;
  readonly unitAcreOption: string;
  readonly unitSqMeterOption: string;
  readonly unitGunthaOption: string;
  readonly convertedHectaresPreviewLabel: string;

  readonly voiceInputButtonLabel: string;
  readonly voiceListeningLabel: string;
  readonly voiceTranscribingLabel: string;
  readonly voiceDraftHeading: string;
  readonly voiceConfirmInsertButton: string;
  readonly voiceRetryButton: string;
  readonly voiceCancelButton: string;
  readonly voicePermissionDeniedError: string;
  readonly voiceFallbackNotice: string;

  readonly installAppButton: string;
  readonly appInstalledBadge: string;
  readonly pwaInstallModalTitle: string;
  readonly pwaInstallModalStepsIos: string;
  readonly pwaInstallModalStepsAndroid: string;

  // GC-07: Farmer Marketplace Foundation & Produce Listings
  readonly navMarketplace: string;
  readonly navOrganicCertification: string;
  readonly navAgriInputs: string;
  readonly navFpoGroups: string;
  readonly navSubscriptions: string;
  readonly navDisputes: string;
  readonly marketplaceHeading: string;
  readonly marketplaceSubheading: string;
  readonly createListingButton: string;
  readonly listForSaleButton: string;
  readonly editListingButton: string;
  readonly myListingsCountLabel: string;
  readonly activePublishedCountLabel: string;
  readonly pendingReviewCountLabel: string;
  readonly draftsCountLabel: string;
  readonly soldOutCountLabel: string;
  readonly withdrawnArchivedCountLabel: string;
  readonly totalListedQtyLabel: string;
  readonly filterAllListings: string;
  readonly filterPublished: string;
  readonly filterPendingReview: string;
  readonly filterDrafts: string;
  readonly filterPaused: string;
  readonly filterSoldOut: string;
  readonly filterWithdrawnArchived: string;
  readonly filterRejected: string;
  readonly listingStatusDraft: string;
  readonly listingStatusPendingReview: string;
  readonly listingStatusPublished: string;
  readonly listingStatusPaused: string;
  readonly listingStatusSoldOut: string;
  readonly listingStatusWithdrawn: string;
  readonly listingStatusArchived: string;
  readonly listingStatusRejected: string;
  readonly emptyListingsTitle: string;
  readonly emptyListingsDescription: string;
  readonly noEligibleLotsTitle: string;
  readonly noEligibleLotsDescription: string;
  readonly createListingModalTitle: string;
  readonly editListingModalTitle: string;
  readonly selectProduceLotStepLabel: string;
  readonly listingTitleLabel: string;
  readonly listingTitlePlaceholder: string;
  readonly listingDescriptionLabel: string;
  readonly listingDescriptionPlaceholder: string;
  readonly availableQuantityLabel: string;
  readonly listingUnitLabel: string;
  readonly minimumOrderQuantityLabel: string;
  readonly expectedPriceLabel: string;
  readonly priceUnitLabel: string;
  readonly pricingModeLabel: string;
  readonly pricingModeFixed: string;
  readonly pricingModeNegotiable: string;
  readonly availableFromDateLabel: string;
  readonly availableUntilDateLabel: string;
  readonly pickupLocationLabel: string;
  readonly pickupLocationPlaceholder: string;
  readonly deliveryOptionLabel: string;
  readonly deliveryFarmGate: string;
  readonly deliveryLocalPossible: string;
  readonly deliveryMandiDrop: string;
  readonly deliveryBuyerTransport: string;
  readonly contactPreferenceLabel: string;
  readonly contactPlatformInquiry: string;
  readonly contactPhoneCallback: string;
  readonly contactWhatsAppCallback: string;
  readonly unitLitre: string;
  readonly unitMillilitre: string;
  readonly pricePerKg: string;
  readonly pricePerQuintal: string;
  readonly pricePerMetricTonne: string;
  readonly pricePerGram: string;
  readonly pricePerLitre: string;
  readonly pricePerCrate: string;
  readonly pricePerPiece: string;
  readonly pricePerLot: string;
  readonly priceOther: string;
  readonly numericConfirmationText: string;
  readonly voiceConfirmationWarning: string;
  readonly voiceConfirmedCheckText: string;
  readonly saveAsDraftButton: string;
  readonly saveOfflineDraftButton: string;
  readonly submitForReviewButton: string;
  readonly publishDirectlyButton: string;
  readonly pauseListingButton: string;
  readonly resumeListingButton: string;
  readonly markSoldOutButton: string;
  readonly withdrawListingButton: string;
  readonly archiveListingButton: string;
  readonly deleteDraftButton: string;
  readonly returnToDraftButton: string;
  readonly approveListingButton: string;
  readonly rejectListingButton: string;
  readonly moderationQueueBanner: string;
  readonly rejectionReasonLabel: string;
  readonly offlineDraftsHeading: string;
  readonly syncOfflineDraftButton: string;
  readonly discardOfflineDraftButton: string;
  readonly remainingInLotLabel: string;
  readonly reusedLotPhotosLabel: string;
  readonly uploadProduceMediaLabel: string;
  readonly traceabilitySummaryLabel: string;
  // GC-08: Buyer Marketplace, Discovery, Saved Listings, Enquiries & Notifications
  readonly signInAsFarmerTab: string;
  readonly signInAsBuyerTab: string;
  readonly buyerRegistrationHeading: string;
  readonly buyerRegistrationSubtitle: string;
  readonly buyerNavHome: string;
  readonly buyerNavSearch: string;
  readonly buyerNavSaved: string;
  readonly buyerNavEnquiries: string;
  readonly buyerNavProfile: string;
  readonly switchToBuyerModeButton: string;
  readonly switchToFarmerModeButton: string;
  readonly buyerHomeHeading: string;
  readonly buyerHomeSubtitle: string;
  readonly buyerSearchPlaceholder: string;
  readonly buyerCategoriesHeading: string;
  readonly buyerRecentlyPublishedHeading: string;
  readonly buyerNearLocationHeading: string;
  readonly buyerVerifiedListingsHeading: string;
  readonly buyerNoListingsTitle: string;
  readonly buyerNoListingsHint: string;
  readonly catVegetables: string;
  readonly catFruits: string;
  readonly catGrainsCereals: string;
  readonly catPulses: string;
  readonly catSpices: string;
  readonly catOilseeds: string;
  readonly catOrganicProduce: string;
  readonly catOtherProduce: string;
  readonly buyerTypeIndividual: string;
  readonly buyerTypeRetailer: string;
  readonly buyerTypeWholesaler: string;
  readonly buyerTypeFoodProcessor: string;
  readonly buyerTypeExporter: string;
  readonly buyerTypeRestaurantHotel: string;
  readonly buyerTypeInstitutional: string;
  readonly buyerTypeOther: string;
  readonly buyerFullNameLabel: string;
  readonly buyerEmailOptionalLabel: string;
  readonly buyerTypeLabel: string;
  readonly buyerBusinessNameOptionalLabel: string;
  readonly buyerGstinOptionalLabel: string;
  readonly buyerStateLabel: string;
  readonly buyerDistrictLabel: string;
  readonly buyerTalukaCityLabel: string;
  readonly buyerPreferredCategoriesLabel: string;
  readonly buyerPreferredRegionsLabel: string;
  readonly createBuyerProfileButton: string;
  readonly addAnotherBuyerProfileButton: string;
  readonly editBuyerProfileButton: string;
  readonly deactivateBuyerProfileButton: string;
  readonly setDefaultProfileButton: string;
  readonly verifiedListingBadge: string;
  readonly farmerDeclaredBadge: string;
  readonly saveListingButton: string;
  readonly savedListingButton: string;
  readonly removeSavedButton: string;
  readonly submitEnquiryButton: string;
  readonly requestedQuantityLabel: string;
  readonly buyerExpectedPriceLabel: string;
  readonly requestQuotationOnlyLabel: string;
  readonly buyerMessageLabel: string;
  readonly preferredContactMethodLabel: string;
  readonly shareBuyerContactConsentLabel: string;
  readonly shareFarmerContactConsentLabel: string;
  readonly contactHiddenUntilConsentNote: string;
  readonly enquiryStatusSubmitted: string;
  readonly enquiryStatusViewed: string;
  readonly enquiryStatusResponded: string;
  readonly enquiryStatusDeclined: string;
  readonly enquiryStatusCancelled: string;
  readonly myEnquiriesHeading: string;
  readonly myEnquiriesEmpty: string;
  readonly cancelEnquiryButton: string;
  readonly savedListingsHeading: string;
  readonly savedListingsEmpty: string;
  readonly listingUnavailableSoldOut: string;
  readonly listingUnavailableWithdrawn: string;
  readonly listingUnavailablePaused: string;
  readonly listingUnavailableRemoved: string;
  readonly incomingEnquiriesTab: string;
  readonly myListingsTab: string;
  readonly incomingEnquiriesHeading: string;
  readonly incomingEnquiriesEmpty: string;
  readonly respondToEnquiryButton: string;
  readonly declineEnquiryButton: string;
  readonly quotedPriceOptionalLabel: string;
  readonly farmerReplyMessageLabel: string;
  readonly declineReasonLabel: string;
  readonly notificationsHeading: string;
  readonly notificationsEmpty: string;
  readonly markAllReadButton: string;
  readonly sortNewestLabel: string;
  readonly sortPriceAscLabel: string;
  readonly sortPriceDescLabel: string;
  readonly sortQtyDescLabel: string;
  readonly sortNearestLabel: string;
  readonly verifiedOnlyFilterLabel: string;

  // GC-09: RFQ, Quotations, Negotiation & Order Management
  readonly buyerNavOrders: string;
  readonly farmerCommerceTab: string;
  readonly requestQuotationButton: string;
  readonly rfqModalTitle: string;
  readonly rfqModalSubtitle: string;
  readonly rfqRequiredQtyLabel: string;
  readonly rfqTargetPriceLabel: string;
  readonly rfqDeliveryTermsLabel: string;
  readonly rfqPreferredDateLabel: string;
  readonly rfqValidUntilLabel: string;
  readonly rfqNotesLabel: string;
  readonly rfqSubmitButton: string;
  readonly rfqNoReservationNote: string;
  readonly deliveryTermFarmPickup: string;
  readonly deliveryTermFarmerDelivery: string;
  readonly deliveryTermBuyerPickup: string;
  readonly deliveryTermMutual: string;
  readonly commerceMyRfqsTab: string;
  readonly commerceIncomingRfqsTab: string;
  readonly commerceQuotationsTab: string;
  readonly commerceOrdersTab: string;
  readonly sendQuotationButton: string;
  readonly reviseQuotationButton: string;
  readonly withdrawQuotationButton: string;
  readonly acceptQuotationButton: string;
  readonly rejectQuotationButton: string;
  readonly counterofferButton: string;
  readonly quotationVersionHistoryTitle: string;
  readonly quotationUnitPriceLabel: string;
  readonly quotationDeliveryChargesLabel: string;
  readonly quotationExplicitChargesLabel: string;
  readonly quotationExplicitChargesNoteLabel: string;
  readonly quotationTotalValueLabel: string;
  readonly quotationValidityLabel: string;
  readonly quotationRemarksLabel: string;
  readonly voiceConfirmCheckboxLabel: string;
  readonly confirmOrderButton: string;
  readonly rejectOrderButton: string;
  readonly advanceOrderStatusButton: string;
  readonly requestOrderCancelButton: string;
  readonly cancelOrderButton: string;
  readonly approveCancelRequestButton: string;
  readonly rejectCancelRequestButton: string;
  readonly raiseDisputeButton: string;
  readonly archiveOrderButton: string;
  readonly orderTraceabilityHeading: string;
  readonly orderAuditTimelineHeading: string;
  readonly inventoryBreakdownHeading: string;
  readonly inventoryHarvestedTotal: string;
  readonly inventoryReserved: string;
  readonly inventoryConfirmed: string;
  readonly inventoryFulfilled: string;
  readonly inventoryAvailableNow: string;
  readonly orderStatusPendingConfirm: string;
  readonly orderStatusConfirmed: string;
  readonly orderStatusProcessing: string;
  readonly orderStatusReadyForPickup: string;
  readonly orderStatusDispatched: string;
  readonly orderStatusDelivered: string;
  readonly orderStatusCompleted: string;
  readonly orderStatusCancelled: string;
  readonly orderStatusRejected: string;
  readonly orderStatusExpired: string;
  readonly rfqStatusDraft: string;
  readonly rfqStatusOpen: string;
  readonly rfqStatusQuoted: string;
  readonly rfqStatusUnderNegotiation: string;
  readonly rfqStatusAccepted: string;
  readonly rfqStatusRejected: string;
  readonly rfqStatusCancelled: string;
  readonly rfqStatusExpired: string;
  readonly qtnStatusDraft: string;
  readonly qtnStatusSent: string;
  readonly qtnStatusCountered: string;
  readonly qtnStatusAccepted: string;
  readonly qtnStatusRejected: string;
  readonly qtnStatusExpired: string;
  readonly qtnStatusWithdrawn: string;
  readonly orderSearchPlaceholder: string;
  readonly noRfqsEmpty: string;
  readonly noQuotationsEmpty: string;
  readonly noOrdersEmpty: string;
  readonly offlineCommerceNotice: string;
  // GC-10: Payments, Commissions, Farmer Settlements & Refunds
  readonly financeTabLabel: string;
  readonly buyerPaymentsAndRefundsTab: string;
  readonly farmerEarningsTitle: string;
  readonly farmerEarningsSubtitle: string;
  readonly totalSalesLabel: string;
  readonly pendingPaymentsLabel: string;
  readonly confirmedReceivablesLabel: string;
  readonly commissionDeductionsLabel: string;
  readonly netPayableLabel: string;
  readonly settledTotalLabel: string;
  readonly orderPayablesTitle: string;
  readonly payoutAccountsTitle: string;
  readonly addPayoutAccountButton: string;
  readonly maskedPayoutPrivacyNote: string;
  readonly settlementHistoryTitle: string;
  readonly buyerPaymentsTitle: string;
  readonly buyerPaymentsSubtitle: string;
  readonly committedOrdersLabel: string;
  readonly paidTotalLabel: string;
  readonly outstandingObligationsLabel: string;
  readonly refundedTotalLabel: string;
  readonly initiatePaymentButton: string;
  readonly paymentHistoryTitle: string;
  readonly refundStatusTitle: string;
  readonly requestRefundButton: string;
  readonly sandboxPaymentNotice: string;
  readonly adminFinanceTitle: string;
  readonly commissionPoliciesTitle: string;
  readonly createPolicyButton: string;
  readonly reconciliationTitle: string;
  readonly settlementBatchesTitle: string;
  readonly failedSettlementsLabel: string;
  readonly pendingRefundsLabel: string;
  readonly noPayablesEmpty: string;
  readonly noSettlementsEmpty: string;
  readonly noPaymentsEmpty: string;
  readonly noRefundsEmpty: string;
  // GC-11: Logistics, Dispatch, Delivery & Proof of Fulfilment
  readonly logisticsTabLabel: string;
  readonly buyerDeliveriesTabLabel: string;
  readonly signInAsTransporterTab: string;
  readonly transporterRegistrationHeading: string;
  readonly transporterRegistrationSubtitle: string;
  readonly transporterPortalTitle: string;
  readonly transporterNameLabel: string;
  readonly transporterEntityTypeLabel: string;
  readonly operatingRegionsLabel: string;
  readonly vehicleFleetTitle: string;
  readonly addVehicleButton: string;
  readonly farmerLogisticsTitle: string;
  readonly farmerLogisticsSubtitle: string;
  readonly buyerLogisticsTitle: string;
  readonly buyerLogisticsSubtitle: string;
  readonly adminLogisticsTitle: string;
  readonly createShipmentButton: string;
  readonly assignTransporterButton: string;
  readonly schedulePickupButton: string;
  readonly markReadyForPickupButton: string;
  readonly acceptPickupButton: string;
  readonly confirmPickupHandoverButton: string;
  readonly updateTransitStatusButton: string;
  readonly submitDeliveryProofButton: string;
  readonly confirmDeliveryAcceptanceButton: string;
  readonly uploadProofMediaButton: string;
  readonly raiseExceptionButton: string;
  readonly syncOfflineLogisticsButton: string;
  readonly locationConsentLabel: string;
  readonly transportChargesTitle: string;
  readonly orderReconciliationTitle: string;
  readonly noShipmentsEmpty: string;
  readonly ordersAwaitingPlanningTitle: string;
  readonly archiveViewButton: string;
  // GC-12: Live Payment Gateway, UPI Collection, Reconciliation & Farmer Bank Payouts
  readonly upiIntentOptionLabel: string;
  readonly upiQrOptionLabel: string;
  readonly netBankingOptionLabel: string;
  readonly cardPaymentOptionLabel: string;
  readonly paymentPendingWebhookNotice: string;
  readonly retryPaymentButton: string;
  readonly downloadReceiptButton: string;
  readonly downloadStatementButton: string;
  readonly verifyAccountViaBankButton: string;
  readonly payoutVerificationConsentLabel: string;
  readonly activationGatesTitle: string;
  readonly paymentLiveGateLabel: string;
  readonly payoutLiveGateLabel: string;
  readonly runReconciliationButton: string;
  readonly reconciliationExceptionsTitle: string;
  readonly executeBankPayoutButton: string;
  readonly submitProviderRefundButton: string;
  readonly providerFeesLabel: string;
  readonly bankChargesLabel: string;
  readonly suspiciousAlertsLabel: string;
  // GC-12.2: Localized financial controls, safe archiving & empty states
  readonly financeRefreshButton: string;
  readonly financeCloseButton: string;
  readonly financeCancelButton: string;
  readonly cancelPaymentButton: string;
  readonly confirmSandboxPaymentButton: string;
  readonly archivePayoutAccountButton: string;
  readonly archivePolicyButton: string;
  readonly reactivatePolicyButton: string;
  readonly payoutMethodLabel: string;
  readonly accountHolderNameLabel: string;
  readonly bankNameLabel: string;
  readonly ifscCodeLabel: string;
  readonly accountNumberLabel: string;
  readonly upiIdLabel: string;
  readonly savePayoutAccountButton: string;
  readonly ordersAndObligationsTitle: string;
  readonly paymentMethodLabel: string;
  readonly paymentStageLabel: string;
  readonly amountInrLabel: string;
  readonly submitPaymentButton: string;
  readonly refundTypeLabel: string;
  readonly refundReasonLabel: string;
  readonly submitRefundButton: string;
  readonly farmerRefundsTitle: string;
  readonly payoutVerificationQueueTitle: string;
  readonly refundGovernanceTitle: string;
  readonly confirmedPaymentsLabel: string;
  readonly commissionRevenueLabel: string;
  readonly outstandingPayablesLabel: string;
  readonly verifyButton: string;
  readonly rejectButton: string;
  readonly approveButton: string;
  readonly resolveButton: string;
  readonly escalateButton: string;
  readonly markReconciledButton: string;
  readonly createSettlementBatchButton: string;
  readonly markCompletedButton: string;
  readonly retryButton: string;
  readonly completeReversalButton: string;
  readonly noPayoutAccountsEmpty: string;
  readonly noPayableOrdersEmpty: string;
  readonly noCommissionPoliciesEmpty: string;
  readonly noReconciliationPaymentsEmpty: string;
  readonly noAdminPayoutAccountsEmpty: string;
  readonly immutableLedgerNotice: string;
  // GC-19 Farmer Notifications, Alerts & Smart Reminders
  readonly navNotifications: string;
  readonly gc19Title: string;
  readonly gc19Subtitle: string;
  readonly gc19TabNotifications: string;
  readonly gc19TabReminders: string;
  readonly gc19TabPreferences: string;
  readonly gc19OpenNotificationCentre: string;
  readonly gc19SearchPlaceholder: string;
  readonly gc19FilterAll: string;
  readonly gc19FilterUnread: string;
  readonly gc19FilterOverdue: string;
  readonly gc19FilterToday: string;
  readonly gc19FilterUpcoming: string;
  readonly gc19FilterCompleted: string;
  readonly gc19MarkRead: string;
  readonly gc19MarkAllRead: string;
  readonly gc19UnreadCountLabel: string;
  readonly gc19OverdueAlertBanner: string;
  readonly gc19EmptyNotifications: string;
  readonly gc19EmptyReminders: string;
  readonly gc19LoadingLabel: string;
  readonly gc19RetryLoadLabel: string;
  readonly gc19AddReminderButton: string;
  readonly gc19EditReminderTitle: string;
  readonly gc19CreateReminderTitle: string;
  readonly gc19ReminderTitleLabel: string;
  readonly gc19ReminderTitlePlaceholder: string;
  readonly gc19ReminderNotesLabel: string;
  readonly gc19ReminderNotesPlaceholder: string;
  readonly gc19ReminderCategoryLabel: string;
  readonly gc19ReminderPriorityLabel: string;
  readonly gc19ReminderDateTimeLabel: string;
  readonly gc19ReminderTimezoneLabel: string;
  readonly gc19ReminderRecurrenceLabel: string;
  readonly gc19ReminderCustomDaysLabel: string;
  readonly gc19ReminderFarmLabel: string;
  readonly gc19ReminderPlotLabel: string;
  readonly gc19ReminderCropCycleLabel: string;
  readonly gc19ReminderOptionalNone: string;
  readonly gc19SaveReminderButton: string;
  readonly gc19CancelButton: string;
  readonly gc19Snooze1HourButton: string;
  readonly gc19SnoozeTomorrowButton: string;
  readonly gc19MarkCompleteButton: string;
  readonly gc19EditButton: string;
  readonly gc19DeleteButton: string;
  readonly gc19QuotaUsageLabel: string;
  readonly gc19QuotaLimitReachedNotice: string;
  readonly gc19SyncStatusServerConfirmed: string;
  readonly gc19SyncStatusLocalQueued: string;
  readonly gc19OfflineBannerText: string;
  readonly gc19PendingQueueBannerText: string;
  readonly gc19SyncNowButton: string;
  readonly gc19SyncingLabel: string;
  readonly gc19CalendarStripTitle: string;
  readonly gc19AllDatesButton: string;
  readonly gc19PreferencesTitle: string;
  readonly gc19SavePreferencesButton: string;
  readonly gc19InAppChannelLabel: string;
  readonly gc19PwaPushChannelLabel: string;
  readonly gc19PwaEnableButton: string;
  readonly gc19PwaStatusGranted: string;
  readonly gc19PwaStatusDenied: string;
  readonly gc19PwaStatusUnsupported: string;
  readonly gc19PwaStatusDefault: string;
  readonly gc19PwaFallbackHint: string;
  readonly gc19EmailSmsDisabledTitle: string;
  readonly gc19EmailSmsDisabledNotice: string;
  readonly gc19QuietHoursLabel: string;
  readonly gc19QuietHoursStartLabel: string;
  readonly gc19QuietHoursEndLabel: string;
  readonly gc19CategoryPreferencesTitle: string;
  readonly gc19EssentialAlwaysOnLabel: string;
  readonly gc19RegisteredDevicesTitle: string;
  readonly gc19NoDevicesRegistered: string;
  readonly gc19RevokeDeviceButton: string;
  readonly gc19FpoAnnouncementTitle: string;
  readonly gc19FpoAnnouncementHeadingPlaceholder: string;
  readonly gc19FpoAnnouncementBodyPlaceholder: string;
  readonly gc19SendAnnouncementButton: string;
  readonly gc19CatCropCycle: string;
  readonly gc19CatFarmingActivity: string;
  readonly gc19CatIrrigation: string;
  readonly gc19CatFertiliser: string;
  readonly gc19CatPestDisease: string;
  readonly gc19CatHarvestReadiness: string;
  readonly gc19CatMarketplace: string;
  readonly gc19CatOrderDelivery: string;
  readonly gc19CatPaymentRefund: string;
  readonly gc19CatFpoGroup: string;
  readonly gc19CatAccountSubscription: string;
  readonly gc19CatWeatherClimate: string;
  readonly gc19PriorityLow: string;
  // GC-20 Weather & Climate Intelligence
  readonly navWeather: string;
  readonly gc20Title: string;
  readonly gc20Subtitle: string;
  readonly gc20RefreshButton: string;
  readonly gc20RefreshingLabel: string;
  readonly gc20FarmSelectorLabel: string;
  readonly gc20PlotSelectorLabel: string;
  readonly gc20AllFarmWeatherOption: string;
  readonly gc20ManualLocationButton: string;
  readonly gc20SaveLocationButton: string;
  readonly gc20ManualLocationNameLabel: string;
  readonly gc20ManualLatitudeLabel: string;
  readonly gc20ManualLongitudeLabel: string;
  readonly gc20AlertsToggleLabel: string;
  readonly gc20CurrentWeatherTitle: string;
  readonly gc20FeelsLikeLabel: string;
  readonly gc20HumidityLabel: string;
  readonly gc20WindLabel: string;
  readonly gc20PressureLabel: string;
  readonly gc20CloudCoverLabel: string;
  readonly gc20UvIndexLabel: string;
  readonly gc20Rain1hLabel: string;
  readonly gc20DataSourceModelLabel: string;
  readonly gc20DataSourceObservationLabel: string;
  readonly gc20HourlyForecastTitle: string;
  readonly gc20DailyForecastTitle: string;
  readonly gc20RainfallIntelligenceTitle: string;
  readonly gc20TodayRainLabel: string;
  readonly gc20Next24hRainLabel: string;
  readonly gc20WeeklyRainLabel: string;
  readonly gc20DrySpellLabel: string;
  readonly gc20LoadHistoricalButton: string;
  readonly gc20HistoricalTitle: string;
  readonly gc20WeatherAlertsTitle: string;
  readonly gc20NoActiveAlertsLabel: string;
  readonly gc20AgriculturalInsightsTitle: string;
  readonly gc20NoInsightsLabel: string;
  readonly gc20SunriseLabel: string;
  readonly gc20SunsetLabel: string;
  readonly gc20LastUpdatedLabel: string;
  readonly gc20CachedSnapshotLabel: string;
  readonly gc20OfflineBanner: string;
  readonly gc20MissingCoordsTitle: string;
  readonly gc20ProviderAttributionTitle: string;
  readonly gc20LoadingLabel: string;
  readonly gc19PriorityNormal: string;
  readonly gc19PriorityHigh: string;
  readonly gc19PriorityUrgent: string;
  readonly gc19RecurrenceNone: string;
  readonly gc19RecurrenceDaily: string;
  readonly gc19RecurrenceWeekly: string;
  readonly gc19RecurrenceBiweekly: string;
  readonly gc19RecurrenceMonthly: string;
  readonly gc19RecurrenceCustomDays: string;
}

export const FARMER_TRANSLATIONS: Record<
  SupportedFarmerLocale,
  FarmerTranslations
> = {
  en: {
    brandName: 'KrishiSetu',
    navHome: 'Home',
    navFarms: 'My Farms',
    navParcels: 'Land Parcels',
    navPlots: 'Plots',
    ctaAddFarm: '+ Add Farm',
    languageLabel: 'Language',
    signOutLabel: 'Switch Farmer',
    connectionOnline: 'Saved to Farm Ledger',
    connectionOffline: 'Offline — Check Connection',

    signInHeading: 'Welcome to KrishiSetu',
    signInSubheading:
      'Simple farm, land parcel (7/12 Gat), and crop plot record keeping for Indian farmers.',
    farmerNameLabel: 'Farmer Full Name',
    farmerNamePlaceholder: 'e.g. Ramesh Tukaram Patil',
    mobileNumberLabel: 'Mobile Number (+91)',
    mobileNumberHint: '10-digit Indian mobile number starting with +91',
    villageOrFarmGroupLabel: 'Village or Family Farm Name',
    villageOrFarmGroupPlaceholder: 'e.g. Pimpalgaon Krishi Kutumb',
    roleLabel: 'Your Role on the Farm',
    roleFarmOperator: 'Main Farmer (Daily Cultivation & Accounts)',
    roleFarmManager: 'Farm Supervisor / Manager',
    roleLandOwner: 'Landholder (Record Owner Only)',
    startUsingKrishiSetu: 'Open My Farm Diary',
    quickFillSampleFarmer: 'Fill Sample Farmer Details',

    welcomeGreeting: 'Namaste',
    homeTagline:
      'Manage your farms, 7/12 land parcels, and cultivation plots in one simple place.',
    summaryFarms: 'My Farms',
    summaryParcels: 'Land Parcels',
    summaryPlots: 'Crop Plots',
    summaryStatus: 'Farm Status',
    statusReady: 'Active & Ready',
    statusSetupNeeded: 'Ready to Add First Farm',
    quickActionsHeading: 'Quick Actions',
    actionAddFarm: 'Add Farm',
    actionAddFarmDesc: 'Start a new farm in your village',
    actionAddParcel: 'Add Land',
    actionAddParcelDesc: 'Record a 7/12 survey or gat land parcel',
    actionAddPlot: 'Add Plot',
    actionAddPlotDesc: 'Divide land into crop cultivation plots',
    myFarmsHeading: 'My Farms',
    emptyFarmsTitle: 'No farms added yet',
    emptyFarmsDescription:
      'Tap "Add Farm" below to register your first farm in just 30 seconds.',
    viewDetails: 'Open',
    editDetails: 'Edit',
    backToHome: 'Back to Home',
    backToFarm: 'Back to Farm',
    backToParcel: 'Back to Land Parcel',

    createFarmTitle: 'Add Your Farm',
    editFarmTitle: 'Edit Farm Details',
    farmNameLabel: 'Farm Name',
    farmNamePlaceholder: 'e.g. Sahyadri Grape & Onion Farm',
    stateLabel: 'State',
    districtLabel: 'District',
    talukaLabel: 'Taluka / Tehsil',
    villageLabel: 'Village',
    totalAreaHectaresLabel: 'Total Farm Area (Hectares)',
    areaAcresHelper: '1 Hectare = 2.47 Acres',
    farmNotesLabel: 'Notes or Landmark',
    farmNotesPlaceholder: 'e.g. Near Palkhed Left Bank Canal Road',
    farmStatusLabel: 'Farm Status',
    saveFarmButton: 'Save Farm',
    savingLabel: 'Saving...',
    cancelButton: 'Cancel',

    landParcelsHeading: 'Land Parcels (7/12 Survey / Gat)',
    addLandParcelButton: '+ Add Land Parcel',
    emptyParcelsTitle: 'No land parcels recorded in this farm yet',
    emptyParcelsDescription:
      'Add your 7/12 survey or gat land parcel so you can organize cultivation plots inside it.',
    createParcelTitle: 'Add Land Parcel (7/12 Gat)',
    editParcelTitle: 'Edit Land Parcel',
    parcelNameLabel: 'Land Parcel Name',
    parcelNamePlaceholder: 'e.g. Gat 142 Canal Side Field',
    surveyGatNumberLabel: '7/12 Survey or Gat Number',
    surveyGatNumberPlaceholder: 'e.g. 142/A',
    parcelAreaHectaresLabel: 'Land Area (Hectares)',
    parcelInitialModeLabel: 'How would you like to save this land?',
    parcelModeProvisional:
      'Ready for Farm Use (Start adding plots immediately)',
    parcelModeDraft: 'Save as Draft (Finish details later)',
    ownershipRelationshipLabel: 'Landholding Arrangement',
    landownerNameLabel: 'Landholder Name on Record',
    relationshipOwner: 'Self-Owned Land',
    relationshipCoOwner: 'Joint Family Co-Owner',
    relationshipLeaseholder: 'Leased Land (Thoka /Karar)',
    relationshipBatai: 'Sharecropping (Batai / Vata)',
    relationshipFamily: 'Family Managed Land',
    grantOperationalAccessLabel:
      'Allow co-owner to edit daily farm & plot operations',
    grantFinancialAccessLabel:
      'Allow co-owner to view farm sales & financial accounts',
    boundarySectionTitle: 'Field Map Boundary',
    boundarySectionHelp:
      'Field boundary is automatically sized to match your village location and entered area.',
    saveParcelButton: 'Save Land Parcel',
    verifyParcelButton: 'Mark Record Verified',
    markDisputedButton: 'Hold for Boundary Review',
    checkMarketplaceEligibilityButton: 'Check Market & Organic Readiness',

    plotsHeading: 'Cultivation Plots',
    addPlotButton: '+ Add Plot',
    emptyPlotsTitle: 'No cultivation plots added yet',
    emptyPlotsDescription:
      'Divide your land parcel into cultivation plots for different crops or irrigation blocks.',
    createPlotTitle: 'Add Cultivation Plot',
    editPlotTitle: 'Edit Cultivation Plot',
    plotNameLabel: 'Plot Name',
    plotNamePlaceholder: 'e.g. West Thompson Grape Block A1',
    selectParentParcelLabel: 'Which Land Parcel is this plot inside?',
    plotPositionPresetLabel: 'Plot Section Inside Land Parcel',
    plotPositionWest: 'West Half Section (Shares central bund)',
    plotPositionEast: 'East Half Section (Shares central bund)',
    plotPositionNorth: 'North Quarter Block',
    plotPositionSouth: 'South Quarter Block',
    plotPositionFull: 'Full Parcel Single Plot',
    plotAreaHectaresLabel: 'Plot Area (Hectares)',
    soilTypeLabel: 'Soil Type',
    soilBlackCotton: 'Black Cotton Soil (Regur / Kali Mati)',
    soilRedLoam: 'Red Loam Soil (Tambadi Mati)',
    soilAlluvial: 'River Alluvial Soil (Poita)',
    soilLaterite: 'Laterite Soil (Jambha)',
    irrigationLabel: 'Water / Irrigation Source',
    irrigationDrip: 'Drip Irrigation (Thibak)',
    irrigationWell: 'Well / Borewell',
    irrigationCanal: 'Canal Water (Patbandhare)',
    irrigationRainfed: 'Rainfed (Koradvahu)',
    plotStatusLabel: 'Plot Status',
    plotStatusActive: 'Ready for Cultivation',
    plotStatusFallow: 'Resting / Fallow',
    plotStatusDraft: 'Draft Plot',
    savePlotButton: 'Save Cultivation Plot',

    unitHectares: 'ha',
    unitAcres: 'acres',
    parcelsCountLabel: 'Land Parcels',
    plotsCountLabel: 'Plots',
    surveyLabelShort: 'Survey/Gat',
    fieldMapHeading: 'Farm & Plot Boundary Map',
    mandatoryFieldsNote: 'Fields marked with * are required',
    optionalTag: 'Optional',

    // WU-P0-33: Crop Cycle & Farm Activity Management
    navCrops: 'Crops & Diary',
    myCropsHeading: 'My Crops & Field Diary',
    myCropsSubheading:
      'Track what is growing in each plot, record irrigation, fertilizer, labour, and view your crop timeline.',
    activeCropsCountLabel: 'Active Crops',
    nearingHarvestCountLabel: 'Nearing Harvest',
    recentActivitiesCountLabel: 'Recorded Activities',
    startCropButton: '+ Start Crop',
    recordActivityButton: '+ Record Activity',
    viewActivityHistoryButton: 'View History',
    completeCropButton: 'Mark Harvest Complete',
    cancelCropButton: 'Cancel Crop',
    emptyCropsTitle: 'No crops started on your plots yet',
    emptyCropsDescription:
      'Select any cultivation plot and tap "Start Crop" to record sowing date, seed variety, and daily farming activities.',
    emptyActivitiesTitle: 'No farming activities recorded yet',
    emptyActivitiesDescription:
      'Tap "Record Activity" to log irrigation, fertilizer, weeding, pest care, labour, or harvest work.',

    startCropModalTitle: 'Start a New Crop on Plot',
    selectFarmLabel: 'Select Farm',
    selectPlotLabel: 'Select Cultivation Plot',
    cropNameLabel: 'Crop Name',
    cropNamePlaceholder: 'e.g. Thompson Seedless Grape, Red Onion, Soybean',
    cropCategoryLabel: 'Crop Category',
    categoryCerealsMillets: 'Cereals & Millets (Wheat, Jowar, Bajra, Paddy)',
    categoryPulsesOilseeds: 'Pulses & Oilseeds (Soybean, Tur, Chana, Groundnut)',
    categoryFruitsOrchard: 'Fruits & Orchard (Grapes, Pomegranate, Banana, Mango)',
    categoryVegetables: 'Vegetables (Onion, Tomato, Chilli, Brinjal)',
    categoryCashCropsSpices: 'Cash Crops & Spices (Sugarcane, Cotton, Turmeric)',
    categoryFodderOther: 'Fodder & Other Crops',
    varietyOrSeedLabel: 'Seed / Variety Name',
    varietyOrSeedPlaceholder: 'e.g. Nashik Red N-53, Thompson Clone 2A',
    seasonLabel: 'Growing Season',
    seasonKharif: 'Kharif (Monsoon Season)',
    seasonRabi: 'Rabi (Winter Season)',
    seasonZaid: 'Zaid (Summer Season)',
    seasonAnnual: 'Annual Crop (Full Year)',
    seasonPerennial: 'Perennial Orchard (Multi-Year)',
    seasonOther: 'Other Season',
    sowingDateLabel: 'Sowing / Planting Date',
    expectedHarvestDateLabel: 'Expected Harvest Date',
    cropStatusInitialLabel: 'Crop Stage',
    cropStatusActiveOption: 'Growing in Field Now (Active)',
    cropStatusPlannedOption: 'Planned for Upcoming Sowing',
    cropNotesLabel: 'Sowing Notes or Spacing',
    saveCropCycleButton: 'Start & Save Crop Cycle',

    recordActivityModalTitle: 'Record Farming Activity',
    selectCropCycleLabel: 'Crop Cycle on This Plot',
    activityTypeLabel: 'What work was done in the field?',
    activityDateLabel: 'Date of Activity',
    actSowingPlanting: 'Sowing / Planting',
    actIrrigation: 'Irrigation (Watering)',
    actFertilizer: 'Fertilizer Application',
    actOrganicManure: 'Organic Manure / Compost',
    actPestControl: 'Pest Control',
    actDiseaseManagement: 'Crop Disease Care',
    actWeedControl: 'Weeding / Inter-cultivation',
    actSoilPreparation: 'Soil Preparation / Ploughing',
    actPruning: 'Pruning / Canopy Care',
    actLabourActivity: 'Farm Labour Work',
    actCropInspection: 'Crop Inspection / Scouting',
    actHarvest: 'Harvesting',
    actOther: 'Other Farm Work',

    irrigationMethodLabel: 'Irrigation Method',
    irrMethodDrip: 'Drip Irrigation',
    irrMethodSprinkler: 'Sprinkler',
    irrMethodFlood: 'Flood / Furrow Irrigation',
    irrMethodRainfed: 'Rain-fed',
    irrMethodOther: 'Other Watering Method',
    durationHoursLabel: 'Duration (Hours)',
    waterQuantityLabel: 'Water / Output Quantity',
    productOrMaterialNameLabel: 'Fertilizer / Manure / Product Name',
    productOrMaterialPlaceholder: 'e.g. NPK 19:19:19, Vermicompost, Neem Oil',
    materialSubtypeLabel: 'Type / Grade',
    quantityLabel: 'Quantity Used / Harvested',
    unitLabel: 'Unit (kg, litres, bags, quintals)',
    applicationMethodLabel: 'Application Method (Drip, Foliar Spray, Soil Basal)',
    pestOrDiseaseNameLabel: 'Pest or Disease Observed',
    pestOrDiseasePlaceholder: 'e.g. Thrips, Powdery Mildew, Stem Borer',
    labourCountLabel: 'Number of Workers',
    costInrLabel: 'Expense / Cost (₹)',
    activityNotesLabel: 'Field Observation or Notes',
    attachPhotoLabel: 'Attach Field Photo',
    attachPhotoHelp: 'Optional photo of crop condition, input label, or harvest.',
    saveActivityButton: 'Save Farming Activity',

    timelineHeading: 'Crop Activity History Timeline',
    filterByActivityTypeLabel: 'Filter by Activity',
    filterAllActivitiesOption: 'All Farming Activities',
    filterFromDateLabel: 'From Date',
    filterToDateLabel: 'To Date',
    clearFiltersButton: 'Reset Filters',
    photoAttachedBadge: 'Field Photo Saved',
    offlineQueuedBadge: 'Saved Offline (Pending Sync)',
    syncPendingButton: 'Sync Pending Activities',

    // WU-P0-34: Harvest & Produce Lot Management
    navProduceLots: 'Harvest & Produce',
    harvestSectionHeading: 'Harvest & Produce Lots',
    harvestSectionSubheading:
      'Record harvested crop quantities, create graded produce lots, and track where your produce is stored.',
    recordHarvestButton: '+ Record Harvest',
    manageProduceButton: 'Manage Produce Lots',
    createProduceLotButton: '+ Create Produce Lot',
    viewHarvestHistoryButton: 'Harvest History',
    totalHarvestRecordsLabel: 'Harvest Records',
    totalHarvestedProduceLabel: 'Total Harvested',
    assignedToLotsLabel: 'Assigned to Lots',
    availableForLotsLabel: 'Available for Lots',
    inStorageProduceLabel: 'In Storage',
    remainingProduceLabel: 'Remaining Produce',

    unitKg: 'Kilogram (kg)',
    unitGram: 'Gram (g)',
    unitQuintal: 'Quintal (100 kg)',
    unitMetricTonne: 'Metric Tonne (1000 kg)',
    unitPiece: 'Piece / Unit',
    unitCrate: 'Crate',
    unitOther: 'Other Unit',

    harvestTypeLabel: 'Harvest Type',
    harvestTypeMain: 'Main Harvest',
    harvestTypePartial: 'Partial Harvest / First Picking',
    harvestTypeSubsequent: 'Subsequent Picking',
    harvestMethodLabel: 'Harvesting Method',
    harvestMethodManual: 'Manual Hand Harvesting',
    harvestMethodMechanized: 'Mechanized Harvester',
    harvestMethodCombined: 'Combined Manual & Machine',
    harvestMethodOther: 'Other Method',

    qualityGradeLabel: 'Farmer Estimated Quality Grade',
    gradeAOption: 'Grade A (Best Quality)',
    gradeBOption: 'Grade B (Standard Quality)',
    gradeCOption: 'Grade C (Processing / Mixed)',
    gradeOtherOption: 'Other Grade',
    gradeNotGradedOption: 'Not Graded Yet',
    selfDeclaredQualityDisclaimer:
      'Self-Declared Farmer Quality — Not Laboratory Certified',
    qualityNotesLabel: 'Quality Notes',
    visualQualityLabel: 'Visual Observations (Size, Color, Dryness)',

    recordHarvestModalTitle: 'Record Crop Harvest',
    editHarvestModalTitle: 'Edit Harvest Record',
    harvestDateLabel: 'Harvest Date',
    harvestQuantityLabel: 'Harvested Quantity',
    harvestNotesLabel: 'Harvest Notes',
    harvestNotesPlaceholder:
      'e.g. First picking of cured red onion bulbs from West beds',
    saveHarvestButton: 'Save Harvest Record',
    harvestSavedNextStepTitle: 'Harvest Saved Successfully',
    harvestSavedNextStepDesc:
      'Would you like to divide or assign this harvested produce into a Produce Lot with quality grade and storage details now?',
    createProduceLotNowButton: '+ Create Produce Lot Now',
    doneForNowButton: 'Done for Now',

    produceLotsScreenHeading: 'My Produce Lots & Storage Inventory',
    produceLotsScreenSubheading:
      'Manage harvested produce lots, farmer quality grades, and on-farm, warehouse, or cold storage details.',
    createProduceLotModalTitle: 'Create Produce Lot from Harvest',
    editProduceLotModalTitle: 'Edit Produce Lot',
    updateStorageModalTitle: 'Update Produce Storage Details',
    selectHarvestRecordLabel: 'Select Harvest Record',
    availableFromHarvestHelper: 'Remaining available from this harvest',
    lotQuantityLabel: 'Produce Lot Quantity',
    lotSeparationBasisLabel: 'How is this lot separated?',
    basisQuality: 'By Quality Grade (Grade A / B / C)',
    basisSize: 'By Produce Size',
    basisStorage: 'By Storage Location',
    basisPackaging: 'By Packaging (Bags / Crates)',
    basisDestination: 'By Intended Market / Buyer',
    basisGeneral: 'Full or General Lot',
    storageTypeLabel: 'Where is this produce stored?',
    storageFarmStorage: 'On-Farm Storage / Kanda Chawl / Shed',
    storageWarehouse: 'Warehouse / Godown',
    storageColdStorage: 'Cold Storage',
    storageOther: 'Other Storage',
    storageNoneYet: 'Not Placed in Storage Yet (Freshly Harvested)',
    storageLocationNameLabel: 'Storage Location or Godown Name',
    storageLocationPlaceholder: 'e.g. Pimpalgaon Kanda Chawl Shed #2',
    storageDateLabel: 'Date Placed in Storage',
    packagingTypeLabel: 'Packaging Type',
    packagingTypePlaceholder: 'e.g. 50 kg Jute Bags, 20 kg Plastic Crates',
    bagOrCrateCountLabel: 'Number of Bags / Crates',
    storageNotesLabel: 'Storage Notes',
    intendedDestinationLabel: 'Intended Market or Destination',
    lotStatusLabel: 'Produce Lot Status',
    lotStatusHarvested: 'Freshly Harvested',
    lotStatusStored: 'In Storage',
    lotStatusClosed: 'Lot Closed',
    saveProduceLotButton: 'Save Produce Lot',
    saveStorageButton: 'Save Storage Details',
    updateStorageButton: 'Storage Details',
    emptyHarvestsTitle: 'No harvests recorded yet',
    emptyHarvestsDescription:
      'Select any active crop and tap "Record Harvest" to log harvested quantities and create produce lots.',
    emptyProduceLotsTitle: 'No produce lots created yet',
    emptyProduceLotsDescription:
      'Create produce lots from your harvest records to organize quality grades and track storage.',
    syncPendingHarvestsButton: 'Sync Pending Harvests',

    // GC-01: Authentication, Switch Farmer, Area Units, Voice Input & PWA
    sendOtpButton: 'Send OTP to Mobile',
    verifyOtpAndSignInButton: 'Verify OTP & Open Farm Diary',
    otpCodeLabel: '6-Digit Verification OTP',
    otpCodePlaceholder: 'Enter 6-digit OTP',
    resendOtpButton: 'Resend OTP',
    resendOtpWaitLabel: 'Resend OTP in',
    changeMobileNumberButton: 'Change Mobile Number',
    devModeOtpHintLabel: 'Development Test OTP',
    logoutButton: 'Logout',
    sessionExpiredBanner:
      'Your login session has expired or signed out. Please verify your mobile number with OTP to continue.',

    switchFarmerButton: 'Switch Farmer / Farm Group',
    switchFarmerModalTitle: 'Switch Farmer or Farm Workspace',
    switchFarmerModalSubheading:
      'View your authorized farm workspaces, active role, and operational permissions.',
    currentWorkspaceBadge: 'Active Workspace',
    switchToThisWorkspaceButton: 'Switch to This Workspace',
    singleWorkspaceNotice:
      'You currently have 1 authorized farm workspace linked to your mobile number. You can add another family or cooperative workspace below if you manage multiple farms.',
    addAnotherWorkspaceButton: '+ Add Another Authorized Workspace',
    newWorkspaceNameLabel: 'New Farm Group / Workspace Name',
    createWorkspaceButton: 'Create & Switch Workspace',
    permissionsSummaryLabel: 'Access & Permissions',
    permOperationalFull: 'Full Farm, Plot, Crop & Harvest Operations',
    permPassiveOwnerReadOnly: 'Passive Landowner Record View Only',

    areaUnitLabel: 'Area Measurement Unit',
    unitHectareOption: 'Hectares (ha)',
    unitAcreOption: 'Acres',
    unitSqMeterOption: 'Square Meters (sq.m)',
    unitGunthaOption: 'Guntha (1/40 Acre)',
    convertedHectaresPreviewLabel: 'Standardized Farm Record Area',

    voiceInputButtonLabel: 'Speak (Voice Input)',
    voiceListeningLabel: 'Listening... Speak now',
    voiceTranscribingLabel: 'Preparing voice draft...',
    voiceDraftHeading: 'Review & Edit Voice Draft Before Inserting',
    voiceConfirmInsertButton: 'Confirm & Insert Text',
    voiceRetryButton: 'Speak Again',
    voiceCancelButton: 'Cancel Voice',
    voicePermissionDeniedError:
      'Microphone permission was denied. You can type normally or use the sample voice assistant draft below.',
    voiceFallbackNotice:
      'Voice draft ready for review. You can edit the text below before confirming.',

    installAppButton: 'Install App',
    appInstalledBadge: 'App Installed',
    pwaInstallModalTitle: 'Install KrishiSetu on Your Phone',
    pwaInstallModalStepsIos:
      'On iPhone/iPad Safari: Tap the Share button at the bottom of your screen, then tap "Add to Home Screen".',
    pwaInstallModalStepsAndroid:
      'On Android Chrome: Tap the browser menu (⋮) in the top-right corner, then tap "Install App" or "Add to Home screen".',

    // GC-07: Farmer Marketplace Foundation & Produce Listings
    navMarketplace: 'Marketplace',
    navOrganicCertification: 'Organic & Certification',
    navAgriInputs: 'Agri Inputs',
    navFpoGroups: 'FPO & Groups',
    navSubscriptions: 'Plans',
    navDisputes: 'Disputes & Returns',
    marketplaceHeading: 'Farmer Marketplace & Produce Listings',
    marketplaceSubheading:
      'List your harvested produce lots directly for B2B buyers with verified farm and harvest traceability.',
    createListingButton: '+ List Produce for Sale',
    listForSaleButton: 'List for Sale',
    editListingButton: 'Edit Listing',
    myListingsCountLabel: 'My Listings',
    activePublishedCountLabel: 'Active / Published',
    pendingReviewCountLabel: 'Pending Review',
    draftsCountLabel: 'Drafts',
    soldOutCountLabel: 'Sold Out',
    withdrawnArchivedCountLabel: 'Withdrawn / Archived',
    totalListedQtyLabel: 'Currently Listed',
    filterAllListings: 'All',
    filterPublished: 'Published',
    filterPendingReview: 'Pending Review',
    filterDrafts: 'Drafts',
    filterPaused: 'Paused',
    filterSoldOut: 'Sold Out',
    filterWithdrawnArchived: 'Withdrawn / Archived',
    filterRejected: 'Rejected',
    listingStatusDraft: 'Draft',
    listingStatusPendingReview: 'Pending Review',
    listingStatusPublished: 'Published',
    listingStatusPaused: 'Paused',
    listingStatusSoldOut: 'Sold Out',
    listingStatusWithdrawn: 'Withdrawn',
    listingStatusArchived: 'Archived',
    listingStatusRejected: 'Rejected',
    emptyListingsTitle: 'No Produce Listings Yet',
    emptyListingsDescription:
      'Select any harvested or stored Produce Lot to publish your produce for buyers.',
    noEligibleLotsTitle: 'No Eligible Produce Lots Available',
    noEligibleLotsDescription:
      'Record a harvest and create a Harvested or Stored Produce Lot first before publishing to the marketplace.',
    createListingModalTitle: 'Create Produce Listing',
    editListingModalTitle: 'Edit Produce Listing',
    selectProduceLotStepLabel: 'Select Eligible Produce Lot',
    listingTitleLabel: 'Produce Display Title',
    listingTitlePlaceholder: 'e.g. Fresh Nashik Red Onion — Grade A',
    listingDescriptionLabel: 'Produce Description & Quality Highlights',
    listingDescriptionPlaceholder:
      'Describe freshness, grading, packaging, and pickup readiness for buyers...',
    availableQuantityLabel: 'Quantity to List for Sale',
    listingUnitLabel: 'Quantity Unit',
    minimumOrderQuantityLabel: 'Minimum Order Quantity (Optional)',
    expectedPriceLabel: 'Expected Price (₹)',
    priceUnitLabel: 'Price Per Unit',
    pricingModeLabel: 'Price Type',
    pricingModeFixed: 'Fixed Price',
    pricingModeNegotiable: 'Negotiable',
    availableFromDateLabel: 'Available From',
    availableUntilDateLabel: 'Available Until (Optional)',
    pickupLocationLabel: 'Pickup Village / Taluka / Farm Gate',
    pickupLocationPlaceholder: 'e.g. Pimpalgaon Baswant, Niphad, Nashik',
    deliveryOptionLabel: 'Pickup / Delivery Preference',
    deliveryFarmGate: 'Farm-Gate Pickup',
    deliveryLocalPossible: 'Local Delivery Possible',
    deliveryMandiDrop: 'Mandi / Collection Point Drop',
    deliveryBuyerTransport: 'Buyer-Arranged Transport',
    contactPreferenceLabel: 'Buyer Contact Preference',
    contactPlatformInquiry: 'Platform Inquiry Only (Phone Private)',
    contactPhoneCallback: 'Callback Request via Platform',
    contactWhatsAppCallback: 'WhatsApp Callback Request',
    unitLitre: 'Litre (L)',
    unitMillilitre: 'Millilitre (mL)',
    pricePerKg: 'Per Kilogram (₹/kg)',
    pricePerQuintal: 'Per Quintal (₹/qtl)',
    pricePerMetricTonne: 'Per Metric Tonne (₹/MT)',
    pricePerGram: 'Per Gram (₹/g)',
    pricePerLitre: 'Per Litre (₹/L)',
    pricePerCrate: 'Per Crate (₹/crate)',
    pricePerPiece: 'Per Piece / Unit',
    pricePerLot: 'For Entire Listed Lot',
    priceOther: 'Other Price Unit',
    numericConfirmationText:
      'I have verified the listed quantity, unit, and expected price in ₹.',
    voiceConfirmationWarning:
      'Voice-assisted entry detected. Please review all spoken text carefully before submitting.',
    voiceConfirmedCheckText:
      'I have reviewed and confirmed all voice-entered text.',
    saveAsDraftButton: 'Save as Draft',
    saveOfflineDraftButton: 'Save Offline Draft',
    submitForReviewButton: 'Submit for Review',
    publishDirectlyButton: 'Publish Listing',
    pauseListingButton: 'Pause',
    resumeListingButton: 'Resume',
    markSoldOutButton: 'Mark Sold Out',
    withdrawListingButton: 'Withdraw',
    archiveListingButton: 'Archive',
    deleteDraftButton: 'Delete Draft',
    returnToDraftButton: 'Move to Draft',
    approveListingButton: 'Approve & Publish',
    rejectListingButton: 'Reject',
    moderationQueueBanner:
      'Listings undergo review before going live so buyers see verified farm traceability.',
    rejectionReasonLabel: 'Reason for Rejection (Shown to Farmer)',
    offlineDraftsHeading: 'Saved Offline Listing Drafts',
    syncOfflineDraftButton: 'Sync Now',
    discardOfflineDraftButton: 'Discard',
    remainingInLotLabel: 'Remaining in Lot',
    reusedLotPhotosLabel: 'Existing Produce Lot & Harvest Photos (Reused)',
    uploadProduceMediaLabel: 'Add Produce Photos or MP4 Video (Max 20 MB)',
    traceabilitySummaryLabel: 'Verified Farm & Harvest Traceability',
    signInAsFarmerTab: 'Farmer',
    signInAsBuyerTab: 'Buyer',
    buyerRegistrationHeading: 'Buyer Registration & Sign-In',
    buyerRegistrationSubtitle:
      'Discover genuine farm produce directly from verified Indian farmers and send enquiries.',
    buyerNavHome: 'Home',
    buyerNavSearch: 'Search',
    buyerNavSaved: 'Saved',
    buyerNavEnquiries: 'Enquiries',
    buyerNavProfile: 'Profile',
    switchToBuyerModeButton: 'Switch to Buyer Mode',
    switchToFarmerModeButton: 'Switch to Farmer Mode',
    buyerHomeHeading: 'KrishiSetu Produce Marketplace',
    buyerHomeSubtitle:
      'Source genuine, traceable produce directly from farmers across India.',
    buyerSearchPlaceholder: 'Search crop, variety, district or village...',
    buyerCategoriesHeading: 'Browse by Produce Category',
    buyerRecentlyPublishedHeading: 'Recently Published Produce',
    buyerNearLocationHeading: 'Near Your Sourcing Region',
    buyerVerifiedListingsHeading: 'Verified Traceability Listings',
    buyerNoListingsTitle: 'No published produce listings match yet',
    buyerNoListingsHint:
      'Only genuine farmer-published produce listings appear here. Adjust filters or check back when farmers publish fresh harvests.',
    catVegetables: 'Vegetables',
    catFruits: 'Fruits',
    catGrainsCereals: 'Grains & Cereals',
    catPulses: 'Pulses',
    catSpices: 'Spices',
    catOilseeds: 'Oilseeds',
    catOrganicProduce: 'Organic Produce',
    catOtherProduce: 'Other Produce',
    buyerTypeIndividual: 'Individual Buyer',
    buyerTypeRetailer: 'Retailer',
    buyerTypeWholesaler: 'Wholesaler',
    buyerTypeFoodProcessor: 'Food Processor',
    buyerTypeExporter: 'Exporter',
    buyerTypeRestaurantHotel: 'Restaurant / Hotel',
    buyerTypeInstitutional: 'Institutional Buyer',
    buyerTypeOther: 'Other',
    buyerFullNameLabel: 'Full Name',
    buyerEmailOptionalLabel: 'Email Address (Optional)',
    buyerTypeLabel: 'Buyer Type',
    buyerBusinessNameOptionalLabel: 'Business / Organization Name (Optional)',
    buyerGstinOptionalLabel: 'GSTIN / Registration No. (Optional)',
    buyerStateLabel: 'State',
    buyerDistrictLabel: 'District',
    buyerTalukaCityLabel: 'Taluka / City',
    buyerPreferredCategoriesLabel: 'Preferred Produce Categories',
    buyerPreferredRegionsLabel: 'Preferred Sourcing Districts / Regions',
    createBuyerProfileButton: 'Create Buyer Profile',
    addAnotherBuyerProfileButton: '+ Add Buyer Profile',
    editBuyerProfileButton: 'Edit Profile',
    deactivateBuyerProfileButton: 'Deactivate Profile',
    setDefaultProfileButton: 'Use This Profile',
    verifiedListingBadge: 'Verified Record',
    farmerDeclaredBadge: 'Farmer Declared',
    saveListingButton: 'Save',
    savedListingButton: 'Saved',
    removeSavedButton: 'Remove',
    submitEnquiryButton: 'Send Enquiry to Farmer',
    requestedQuantityLabel: 'Requested Quantity',
    buyerExpectedPriceLabel: 'Your Expected Price (₹)',
    requestQuotationOnlyLabel: 'Request Quotation from Farmer (no price offer yet)',
    buyerMessageLabel: 'Message / Requirement Details',
    preferredContactMethodLabel: 'Preferred Contact Method',
    shareBuyerContactConsentLabel:
      'Share my mobile number / email with this farmer for callback',
    shareFarmerContactConsentLabel:
      'Share my mobile number with this buyer so they can call me directly',
    contactHiddenUntilConsentNote:
      'Direct phone numbers remain private until explicitly shared with consent.',
    enquiryStatusSubmitted: 'Submitted',
    enquiryStatusViewed: 'Viewed by Farmer',
    enquiryStatusResponded: 'Responded',
    enquiryStatusDeclined: 'Declined',
    enquiryStatusCancelled: 'Cancelled',
    myEnquiriesHeading: 'My Produce Enquiries',
    myEnquiriesEmpty:
      'You have not sent any enquiries yet. Open a published listing to enquire directly with the farmer.',
    cancelEnquiryButton: 'Cancel Enquiry',
    savedListingsHeading: 'Saved Produce Listings',
    savedListingsEmpty:
      'You have not saved any listings yet. Tap Save on any listing to shortlist it here.',
    listingUnavailableSoldOut: 'Sold Out — No Longer Available',
    listingUnavailableWithdrawn: 'Withdrawn by Farmer',
    listingUnavailablePaused: 'Temporarily Paused',
    listingUnavailableRemoved: 'Listing Unavailable',
    incomingEnquiriesTab: 'Incoming Enquiries',
    myListingsTab: 'My Listings',
    incomingEnquiriesHeading: 'Buyer Enquiries for Your Produce',
    incomingEnquiriesEmpty:
      'No buyer enquiries received yet. Published produce listings allow registered buyers to contact you here.',
    respondToEnquiryButton: 'Send Reply / Quote',
    declineEnquiryButton: 'Decline Enquiry',
    quotedPriceOptionalLabel: 'Your Quoted Price in ₹ (Optional)',
    farmerReplyMessageLabel: 'Reply to Buyer',
    declineReasonLabel: 'Reason for Declining',
    notificationsHeading: 'Notifications',
    notificationsEmpty: 'No notifications yet.',
    markAllReadButton: 'Mark all read',
    sortNewestLabel: 'Newest First',
    sortPriceAscLabel: 'Price: Low to High',
    sortPriceDescLabel: 'Price: High to Low',
    sortQtyDescLabel: 'Largest Quantity',
    sortNearestLabel: 'Near My Location',
    verifiedOnlyFilterLabel: 'Verified listings only',

    // GC-09: RFQ, Quotations, Negotiation & Order Management
    buyerNavOrders: 'RFQs & Orders',
    farmerCommerceTab: 'RFQs & Orders',
    requestQuotationButton: 'Request Quotation (RFQ)',
    rfqModalTitle: 'Request Commercial Quotation',
    rfqModalSubtitle:
      'Send required quantity and target terms directly to the farmer. No produce stock is reserved until you accept a quotation.',
    rfqRequiredQtyLabel: 'Required Quantity',
    rfqTargetPriceLabel: 'Target Price in ₹ (Optional)',
    rfqDeliveryTermsLabel: 'Delivery / Pickup Terms',
    rfqPreferredDateLabel: 'Preferred Pickup / Delivery Date',
    rfqValidUntilLabel: 'RFQ Valid Until',
    rfqNotesLabel: 'Commercial Notes / Quality Requirements',
    rfqSubmitButton: 'Submit RFQ to Farmer',
    rfqNoReservationNote:
      'Submitting an RFQ does not lock or reserve produce inventory.',
    deliveryTermFarmPickup: 'Farm-gate Pickup',
    deliveryTermFarmerDelivery: 'Farmer Delivery',
    deliveryTermBuyerPickup: 'Buyer Arranged Pickup',
    deliveryTermMutual: 'Mutually Agreed',
    commerceMyRfqsTab: 'My RFQs',
    commerceIncomingRfqsTab: 'Incoming RFQs',
    commerceQuotationsTab: 'Quotations & Negotiation',
    commerceOrdersTab: 'Orders',
    sendQuotationButton: 'Send Quotation',
    reviseQuotationButton: 'Revise Quotation',
    withdrawQuotationButton: 'Withdraw Quotation',
    acceptQuotationButton: 'Accept & Place Order',
    rejectQuotationButton: 'Reject Quotation',
    counterofferButton: 'Send Counteroffer',
    quotationVersionHistoryTitle: 'Negotiation & Version History',
    quotationUnitPriceLabel: 'Quoted Unit Price (₹)',
    quotationDeliveryChargesLabel: 'Delivery / Handling Charges (₹)',
    quotationExplicitChargesLabel: 'Other Explicit Charges (₹, optional)',
    quotationExplicitChargesNoteLabel: 'Explicit Charge Description (optional)',
    quotationTotalValueLabel: 'Total Quotation Value',
    quotationValidityLabel: 'Quotation Valid Until',
    quotationRemarksLabel: 'Commercial Remarks',
    voiceConfirmCheckboxLabel:
      'I have reviewed and confirm the dictated commercial terms and remarks above.',
    confirmOrderButton: 'Confirm Order',
    rejectOrderButton: 'Reject Order',
    advanceOrderStatusButton: 'Update Order Stage',
    requestOrderCancelButton: 'Request Cancellation',
    cancelOrderButton: 'Cancel Order & Release Stock',
    approveCancelRequestButton: 'Approve Cancellation',
    rejectCancelRequestButton: 'Reject Cancellation Request',
    raiseDisputeButton: 'Open Issue / Dispute',
    archiveOrderButton: 'Archive from Active View',
    orderTraceabilityHeading: 'Verified Farm-to-Order Traceability',
    orderAuditTimelineHeading: 'Immutable Order Status History',
    inventoryBreakdownHeading: 'Produce Lot Inventory Reconciliation',
    inventoryHarvestedTotal: 'Listed / Harvested',
    inventoryReserved: 'Reserved (Pending)',
    inventoryConfirmed: 'Confirmed',
    inventoryFulfilled: 'Fulfilled',
    inventoryAvailableNow: 'Available Now',
    orderStatusPendingConfirm: 'Awaiting Farmer Confirmation',
    orderStatusConfirmed: 'Confirmed',
    orderStatusProcessing: 'Processing / Packing',
    orderStatusReadyForPickup: 'Ready for Pickup',
    orderStatusDispatched: 'Dispatched',
    orderStatusDelivered: 'Delivered',
    orderStatusCompleted: 'Completed',
    orderStatusCancelled: 'Cancelled',
    orderStatusRejected: 'Rejected',
    orderStatusExpired: 'Expired',
    rfqStatusDraft: 'Draft',
    rfqStatusOpen: 'Open',
    rfqStatusQuoted: 'Quoted',
    rfqStatusUnderNegotiation: 'Under Negotiation',
    rfqStatusAccepted: 'Accepted',
    rfqStatusRejected: 'Rejected',
    rfqStatusCancelled: 'Cancelled',
    rfqStatusExpired: 'Expired',
    qtnStatusDraft: 'Draft',
    qtnStatusSent: 'Sent',
    qtnStatusCountered: 'Countered',
    qtnStatusAccepted: 'Accepted',
    qtnStatusRejected: 'Rejected',
    qtnStatusExpired: 'Expired',
    qtnStatusWithdrawn: 'Withdrawn',
    orderSearchPlaceholder: 'Search by Order Ref (ORD-...) or crop',
    noRfqsEmpty: 'No RFQs yet.',
    noQuotationsEmpty: 'No quotations or active negotiations yet.',
    noOrdersEmpty: 'No orders match the current filter.',
    offlineCommerceNotice:
      'Commercial order confirmations and inventory reservations require an active connection.',
    financeTabLabel: 'Earnings & Settlements',
    buyerPaymentsAndRefundsTab: 'Payments & Refunds',
    farmerEarningsTitle: 'Farmer Earnings & Settlements',
    farmerEarningsSubtitle:
      'Track confirmed produce sales, marketplace commission deductions, verified payout accounts, and settlement statements.',
    totalSalesLabel: 'Total Sales',
    pendingPaymentsLabel: 'Pending Payments',
    confirmedReceivablesLabel: 'Confirmed Payments',
    commissionDeductionsLabel: 'Commission Deducted',
    netPayableLabel: 'Net Payable',
    settledTotalLabel: 'Settled Total',
    orderPayablesTitle: 'Order-Wise Payables & Eligibility',
    payoutAccountsTitle: 'Bank & UPI Payout Accounts',
    addPayoutAccountButton: '+ Add Bank / UPI Account',
    maskedPayoutPrivacyNote:
      'Account numbers and UPI IDs are encrypted at rest and displayed strictly masked.',
    settlementHistoryTitle: 'Settlement Statements',
    buyerPaymentsTitle: 'Buyer Payments & Refunds',
    buyerPaymentsSubtitle:
      'Initiate UPI, bank transfer, or gateway payments for confirmed orders, monitor payment confirmations, and track refunds.',
    committedOrdersLabel: 'Committed Orders',
    paidTotalLabel: 'Confirmed Paid',
    outstandingObligationsLabel: 'Outstanding Balance',
    refundedTotalLabel: 'Refunded Total',
    initiatePaymentButton: 'Initiate Payment',
    paymentHistoryTitle: 'Payment History',
    refundStatusTitle: 'Refund Requests & Reversals',
    requestRefundButton: 'Request Refund',
    sandboxPaymentNotice:
      'Sandbox & manual payment records start unconfirmed until a verified gateway or bank reference is confirmed.',
    adminFinanceTitle: 'Financial Governance Console',
    commissionPoliciesTitle: 'Commission Policies',
    createPolicyButton: '+ Add Commission Policy',
    reconciliationTitle: 'Payment Reconciliation',
    settlementBatchesTitle: 'Settlement Batches',
    failedSettlementsLabel: 'Failed Settlements',
    pendingRefundsLabel: 'Pending Refunds',
    noPayablesEmpty: 'No order payables generated yet.',
    noSettlementsEmpty: 'No settlement batches recorded yet.',
    noPaymentsEmpty: 'No payments initiated yet.',
    noRefundsEmpty: 'No refund requests recorded yet.',
    logisticsTabLabel: 'Logistics & Delivery',
    buyerDeliveriesTabLabel: 'Deliveries & Shipments',
    signInAsTransporterTab: 'Transporter',
    transporterRegistrationHeading: 'Transporter Portal Sign-In',
    transporterRegistrationSubtitle:
      'Register or sign in as an agricultural transporter to manage vehicles, pickups, transit updates, and proof of delivery.',
    transporterPortalTitle: 'KrishiSetu Transporter Portal',
    transporterNameLabel: 'Transporter / Fleet Name',
    transporterEntityTypeLabel: 'Account Type',
    operatingRegionsLabel: 'Operating Regions (comma-separated)',
    vehicleFleetTitle: 'Registered Vehicles & Drivers',
    addVehicleButton: '+ Add Vehicle',
    farmerLogisticsTitle: 'Farm Dispatch & Logistics',
    farmerLogisticsSubtitle:
      'Plan shipments from confirmed orders, assign verified transporters, confirm produce handover, and track buyer delivery acceptance.',
    buyerLogisticsTitle: 'Deliveries & Proof of Fulfilment',
    buyerLogisticsSubtitle:
      'Track incoming produce shipments, inspect driver details and proof of delivery photos, and confirm accepted produce quantity.',
    adminLogisticsTitle: 'Logistics Governance Console',
    createShipmentButton: '+ Plan Shipment',
    assignTransporterButton: 'Assign Transporter',
    schedulePickupButton: 'Schedule Pickup',
    markReadyForPickupButton: 'Mark Ready for Pickup',
    acceptPickupButton: 'Accept Pickup',
    confirmPickupHandoverButton: 'Confirm Pickup Handover',
    updateTransitStatusButton: 'Update Transit Status',
    submitDeliveryProofButton: 'Submit Delivery Proof',
    confirmDeliveryAcceptanceButton: 'Confirm Delivery Received',
    uploadProofMediaButton: 'Upload Proof Photo / PDF',
    raiseExceptionButton: 'Report Delivery Issue',
    syncOfflineLogisticsButton: 'Sync Offline Updates',
    locationConsentLabel:
      'I consent to share optional GPS coordinates for this transit update',
    transportChargesTitle: 'Transport Charges (Separate from Marketplace Commission)',
    orderReconciliationTitle: 'Order Quantity Reconciliation',
    noShipmentsEmpty: 'No shipments recorded yet.',
    ordersAwaitingPlanningTitle: 'Confirmed Orders Awaiting Dispatch Planning',
    archiveViewButton: 'Archive Completed View',
    upiIntentOptionLabel: 'UPI App Intent (GPay / PhonePe / BHIM)',
    upiQrOptionLabel: 'UPI Dynamic QR Code',
    netBankingOptionLabel: 'Net Banking (Razorpay)',
    cardPaymentOptionLabel: 'Debit / Credit Card (Razorpay)',
    paymentPendingWebhookNotice:
      'Payment stays pending until confirmed by the payment gateway webhook. Never treated as paid from browser redirect alone.',
    retryPaymentButton: 'Retry Payment',
    downloadReceiptButton: 'Receipt',
    downloadStatementButton: 'Download Statement',
    verifyAccountViaBankButton: 'Verify via Bank / UPI',
    payoutVerificationConsentLabel:
      'I consent to verify my bank account / UPI beneficiary name with the banking provider.',
    activationGatesTitle: 'Gateway & Payout Activation Gates',
    paymentLiveGateLabel: 'Live Payment Collection',
    payoutLiveGateLabel: 'Live Farmer Bank Payouts',
    runReconciliationButton: 'Run Reconciliation Batch',
    reconciliationExceptionsTitle: 'Discrepancy & Manual Review Queue',
    executeBankPayoutButton: 'Execute Payout (IMPS/NEFT)',
    submitProviderRefundButton: 'Submit Gateway Refund',
    providerFeesLabel: 'Gateway Fees & Tax',
    bankChargesLabel: 'Payout Bank Charges',
    suspiciousAlertsLabel: 'Webhook / Exception Alerts',
    financeRefreshButton: 'Refresh',
    financeCloseButton: 'Close',
    financeCancelButton: 'Cancel',
    cancelPaymentButton: 'Cancel Payment',
    confirmSandboxPaymentButton: 'Confirm Sandbox Reference',
    archivePayoutAccountButton: 'Archive Account',
    archivePolicyButton: 'Archive Policy',
    reactivatePolicyButton: 'Reactivate Policy',
    payoutMethodLabel: 'Payout Method',
    accountHolderNameLabel: 'Account Holder Name',
    bankNameLabel: 'Bank Name',
    ifscCodeLabel: 'IFSC Code',
    accountNumberLabel: 'Account Number',
    upiIdLabel: 'UPI ID',
    savePayoutAccountButton: 'Save Payout Account',
    ordersAndObligationsTitle: 'Orders & Payment Obligations',
    paymentMethodLabel: 'Payment Method',
    paymentStageLabel: 'Payment Stage',
    amountInrLabel: 'Amount (INR)',
    submitPaymentButton: 'Submit Payment Initiation',
    refundTypeLabel: 'Refund Type',
    refundReasonLabel: 'Reason',
    submitRefundButton: 'Submit Refund Request',
    farmerRefundsTitle: 'Order Refund & Adjustment Status',
    payoutVerificationQueueTitle: 'Payout Account Verification',
    refundGovernanceTitle: 'Refund Governance',
    confirmedPaymentsLabel: 'Confirmed Payments',
    commissionRevenueLabel: 'Commission Revenue',
    outstandingPayablesLabel: 'Outstanding Payables',
    verifyButton: 'Verify',
    rejectButton: 'Reject',
    approveButton: 'Approve',
    resolveButton: 'Resolve',
    escalateButton: 'Escalate',
    markReconciledButton: 'Mark Reconciled',
    createSettlementBatchButton: 'Create Settlement Batch',
    markCompletedButton: 'Mark Completed',
    retryButton: 'Retry',
    completeReversalButton: 'Complete Reversal',
    noPayoutAccountsEmpty:
      'No verified bank or UPI payout account added yet. Add and verify an account to receive settlements.',
    noPayableOrdersEmpty:
      'No active orders available for payment yet. Confirm an order from an accepted quotation first.',
    noCommissionPoliciesEmpty:
      'No commission policies configured yet. Add a policy to govern future order commissions.',
    noReconciliationPaymentsEmpty: 'No payment transactions awaiting reconciliation.',
    noAdminPayoutAccountsEmpty: 'No farmer payout accounts submitted for verification yet.',
    immutableLedgerNotice:
      'Completed payments, commissions, settlements, and refunds are immutable ledger records and are never deleted.',
    navNotifications: 'Alerts & Reminders',
    gc19Title: 'Farmer Alerts & Smart Reminders',
    gc19Subtitle:
      'Stay on top of irrigation, crop activities, harvest readiness, marketplace enquiries, orders, and payments.',
    gc19TabNotifications: 'Notifications',
    gc19TabReminders: 'Reminders & Calendar',
    gc19TabPreferences: 'Alert Settings',
    gc19OpenNotificationCentre: 'Open Alert & Reminder Centre',
    gc19SearchPlaceholder: 'Search alerts, orders, or crop reminders...',
    gc19FilterAll: 'All',
    gc19FilterUnread: 'Unread',
    gc19FilterOverdue: 'Overdue',
    gc19FilterToday: 'Today',
    gc19FilterUpcoming: 'Active',
    gc19FilterCompleted: 'Completed',
    gc19MarkRead: 'Mark read',
    gc19MarkAllRead: 'Mark all read',
    gc19UnreadCountLabel: 'Unread',
    gc19OverdueAlertBanner: 'Overdue farm reminders need attention',
    gc19EmptyNotifications:
      'No notifications match this filter yet. Crop, marketplace, order, and reminder alerts appear here automatically.',
    gc19EmptyReminders:
      'No reminders scheduled yet. Create a reminder for irrigation, fertiliser, pest check, or harvest readiness.',
    gc19LoadingLabel: 'Loading alerts and reminders...',
    gc19RetryLoadLabel: 'Retry',
    gc19AddReminderButton: '+ Add Reminder',
    gc19EditReminderTitle: 'Edit Farm Reminder',
    gc19CreateReminderTitle: 'New Farm Reminder',
    gc19ReminderTitleLabel: 'Reminder Title',
    gc19ReminderTitlePlaceholder: 'e.g., Drip irrigation check on Plot A',
    gc19ReminderNotesLabel: 'Notes (optional)',
    gc19ReminderNotesPlaceholder: 'Add dosage, valve number, or inspection instructions',
    gc19ReminderCategoryLabel: 'Category',
    gc19ReminderPriorityLabel: 'Priority',
    gc19ReminderDateTimeLabel: 'Date & Time',
    gc19ReminderTimezoneLabel: 'Time Zone',
    gc19ReminderRecurrenceLabel: 'Repeat Schedule',
    gc19ReminderCustomDaysLabel: 'Repeat every (days)',
    gc19ReminderFarmLabel: 'Farm (optional)',
    gc19ReminderPlotLabel: 'Plot (optional)',
    gc19ReminderCropCycleLabel: 'Crop Cycle (optional)',
    gc19ReminderOptionalNone: 'None selected',
    gc19SaveReminderButton: 'Save Reminder',
    gc19CancelButton: 'Cancel',
    gc19Snooze1HourButton: 'Snooze 1h',
    gc19SnoozeTomorrowButton: 'Tomorrow',
    gc19MarkCompleteButton: 'Mark Done',
    gc19EditButton: 'Edit',
    gc19DeleteButton: 'Delete',
    gc19QuotaUsageLabel: 'Active reminders quota',
    gc19QuotaLimitReachedNotice:
      'Active reminder limit reached for your current plan. Complete or delete an existing reminder to add another.',
    gc19SyncStatusServerConfirmed: 'Saved on server',
    gc19SyncStatusLocalQueued: 'Queued offline',
    gc19OfflineBannerText:
      'You are offline. Showing saved alerts and reminders; new actions will queue safely on this device.',
    gc19PendingQueueBannerText: 'Offline actions waiting to sync safely',
    gc19SyncNowButton: 'Sync Now',
    gc19SyncingLabel: 'Syncing...',
    gc19CalendarStripTitle: 'Schedule Calendar',
    gc19AllDatesButton: 'All Dates',
    gc19PreferencesTitle: 'Notification & Delivery Settings',
    gc19SavePreferencesButton: 'Save Settings',
    gc19InAppChannelLabel: 'In-App Notification Centre',
    gc19PwaPushChannelLabel: 'Browser Push Alerts (Optional)',
    gc19PwaEnableButton: 'Enable Browser Alerts',
    gc19PwaStatusGranted: 'Allowed on this browser',
    gc19PwaStatusDenied: 'Blocked in browser settings (in-app alerts remain active)',
    gc19PwaStatusUnsupported: 'Not supported on this browser (in-app alerts remain active)',
    gc19PwaStatusDefault: 'Not enabled yet (optional)',
    gc19PwaFallbackHint:
      'Push permission is optional. All farm reminders and order alerts always remain available inside KrishiSetu.',
    gc19EmailSmsDisabledTitle: 'Email & SMS External Delivery',
    gc19EmailSmsDisabledNotice:
      'External SMS and email gateways are disabled by default to avoid messaging charges. Provider interfaces are ready when explicitly configured.',
    gc19QuietHoursLabel: 'Quiet Hours (non-urgent alerts)',
    gc19QuietHoursStartLabel: 'Start (HH:MM)',
    gc19QuietHoursEndLabel: 'End (HH:MM)',
    gc19CategoryPreferencesTitle: 'Category Preferences',
    gc19EssentialAlwaysOnLabel: 'Essential transactional alert (always on)',
    gc19RegisteredDevicesTitle: 'Registered Browser Devices',
    gc19NoDevicesRegistered: 'No browser push devices registered yet.',
    gc19RevokeDeviceButton: 'Remove',
    gc19FpoAnnouncementTitle: 'Post FPO / Workspace Group Announcement',
    gc19FpoAnnouncementHeadingPlaceholder: 'Announcement title (e.g., Collection centre timing)',
    gc19FpoAnnouncementBodyPlaceholder: 'Message for workspace or FPO members...',
    gc19SendAnnouncementButton: 'Send Announcement',
    gc19CatCropCycle: 'Crop Cycle',
    gc19CatFarmingActivity: 'Farm Activity',
    gc19CatIrrigation: 'Irrigation',
    gc19CatFertiliser: 'Fertiliser & Nutrients',
    gc19CatPestDisease: 'Pest & Disease Check',
    gc19CatHarvestReadiness: 'Harvest Readiness',
    gc19CatMarketplace: 'Marketplace & Quotes',
    gc19CatOrderDelivery: 'Orders & Delivery',
    gc19CatPaymentRefund: 'Payments & Refunds',
    gc19CatFpoGroup: 'FPO & Group',
    gc19CatAccountSubscription: 'Account & Plan',
    gc19CatWeatherClimate: 'Weather & Climate Alert',
    gc19PriorityLow: 'Low',
    navWeather: 'Weather & Climate',
    gc20Title: 'Weather & Climate Intelligence',
    gc20Subtitle:
      'Verified farm-level forecasts, rainfall planning, and field weather advisories.',
    gc20RefreshButton: 'Refresh',
    gc20RefreshingLabel: 'Updating...',
    gc20FarmSelectorLabel: 'Farm',
    gc20PlotSelectorLabel: 'Plot',
    gc20AllFarmWeatherOption: 'Whole Farm',
    gc20ManualLocationButton: 'Manual GPS',
    gc20SaveLocationButton: 'Save Location & Settings',
    gc20ManualLocationNameLabel: 'Location Name',
    gc20ManualLatitudeLabel: 'Latitude (-90 to 90)',
    gc20ManualLongitudeLabel: 'Longitude (-180 to 180)',
    gc20AlertsToggleLabel: 'Send in-app weather alerts to Notification Centre',
    gc20CurrentWeatherTitle: 'Current Conditions',
    gc20FeelsLikeLabel: 'Feels like',
    gc20HumidityLabel: 'Humidity',
    gc20WindLabel: 'Wind',
    gc20PressureLabel: 'Pressure',
    gc20CloudCoverLabel: 'Cloud cover',
    gc20UvIndexLabel: 'UV index',
    gc20Rain1hLabel: 'Rain (1h)',
    gc20DataSourceModelLabel: 'High-resolution model forecast',
    gc20DataSourceObservationLabel: 'Station observation',
    gc20HourlyForecastTitle: 'Next 24 Hours',
    gc20DailyForecastTitle: '7-Day Outlook',
    gc20RainfallIntelligenceTitle: 'Rainfall Intelligence',
    gc20TodayRainLabel: 'Today',
    gc20Next24hRainLabel: 'Next 24h',
    gc20WeeklyRainLabel: '7-Day Total',
    gc20DrySpellLabel: 'Dry spell',
    gc20LoadHistoricalButton: 'Compare Recent Satellite Rainfall',
    gc20HistoricalTitle: 'Recent 7-Day Satellite Rainfall (NASA POWER)',
    gc20WeatherAlertsTitle: 'Weather Advisories & Warnings',
    gc20NoActiveAlertsLabel: 'No severe weather advisories are active for this location right now.',
    gc20AgriculturalInsightsTitle: 'Field Planning Suggestions',
    gc20NoInsightsLabel: 'Weather conditions look moderate over the next few days.',
    gc20SunriseLabel: 'Sunrise',
    gc20SunsetLabel: 'Sunset',
    gc20LastUpdatedLabel: 'Updated',
    gc20CachedSnapshotLabel: 'Saved forecast',
    gc20OfflineBanner: 'Offline mode — showing your last saved farm weather snapshot.',
    gc20MissingCoordsTitle: 'Farm GPS Coordinates Needed',
    gc20ProviderAttributionTitle: 'Data Source & Attribution',
    gc20LoadingLabel: 'Loading verified farm weather...',
    gc19PriorityNormal: 'Normal',
    gc19PriorityHigh: 'High',
    gc19PriorityUrgent: 'Urgent',
    gc19RecurrenceNone: 'Does not repeat',
    gc19RecurrenceDaily: 'Daily',
    gc19RecurrenceWeekly: 'Weekly',
    gc19RecurrenceBiweekly: 'Every 2 weeks',
    gc19RecurrenceMonthly: 'Monthly',
    gc19RecurrenceCustomDays: 'Custom days',
  },

  hi: {
    brandName: 'कृषिसेतु',
    navHome: 'मुख्य पृष्ठ',
    navFarms: 'मेरे खेत',
    navParcels: 'ज़मीन (गट)',
    navPlots: 'फसल प्लॉट',
    ctaAddFarm: '+ नया खेत जोड़ें',
    languageLabel: 'भाषा',
    signOutLabel: 'किसान बदलें',
    connectionOnline: 'डेटा सुरक्षित है',
    connectionOffline: 'ऑफ़लाइन — नेटवर्क जांचें',

    signInHeading: 'कृषिसेतु में आपका स्वागत है',
    signInSubheading:
      'भारतीय किसानों के लिए अपने खेत, ७/१२ गट ज़मीन और फसल प्लॉट का आसान हिसाब-किताब।',
    farmerNameLabel: 'किसान का पूरा नाम',
    farmerNamePlaceholder: 'उदा. रमेश तुकाराम पाटिल',
    mobileNumberLabel: 'मोबाइल नंबर (+91)',
    mobileNumberHint: '+91 से शुरू होने वाला १० अंकों का मोबाइल नंबर',
    villageOrFarmGroupLabel: 'गाँव या परिवार के खेत का नाम',
    villageOrFarmGroupPlaceholder: 'उदा. पिंपलगाँव कृषि परिवार',
    roleLabel: 'खेत में आपकी भूमिका',
    roleFarmOperator: 'मुख्य किसान (दैनिक खेती और हिसाब)',
    roleFarmManager: 'खेत प्रबंधक / देखरेख',
    roleLandOwner: 'भूमि स्वामी (केवल ज़मीन रिकॉर्ड)',
    startUsingKrishiSetu: 'मेरी खेत डायरी खोलें',
    quickFillSampleFarmer: 'उदाहरण किसान विवरण भरें',

    welcomeGreeting: 'नमस्ते',
    homeTagline:
      'अपने खेत, ७/१२ गट ज़मीन और बुवाई प्लॉट को एक ही आसान जगह पर संभालें।',
    summaryFarms: 'मेरे खेत',
    summaryParcels: 'ज़मीन के टुकड़े',
    summaryPlots: 'फसल प्लॉट',
    summaryStatus: 'खेत की स्थिति',
    statusReady: 'सक्रिय और तैयार',
    statusSetupNeeded: 'पहला खेत जोड़ने के लिए तैयार',
    quickActionsHeading: 'त्वरित कार्य',
    actionAddFarm: 'खेत जोड़ें',
    actionAddFarmDesc: 'अपने गाँव में नया खेत दर्ज करें',
    actionAddParcel: 'ज़मीन जोड़ें',
    actionAddParcelDesc: '७/१२ सर्वे या गट नंबर की ज़मीन जोड़ें',
    actionAddPlot: 'प्लॉट जोड़ें',
    actionAddPlotDesc: 'ज़मीन को फसल प्लॉट में बाँटें',
    myFarmsHeading: 'मेरे खेत',
    emptyFarmsTitle: 'अभी तक कोई खेत नहीं जोड़ा गया है',
    emptyFarmsDescription:
      'अपना पहला खेत दर्ज करने के लिए नीचे "खेत जोड़ें" बटन दबाएँ।',
    viewDetails: 'खोलें',
    editDetails: 'बदलें',
    backToHome: 'मुख्य पृष्ठ पर लौटें',
    backToFarm: 'खेत पर वापस जाएँ',
    backToParcel: 'ज़मीन विवरण पर लौटें',

    createFarmTitle: 'नया खेत जोड़ें',
    editFarmTitle: 'खेत की जानकारी बदलें',
    farmNameLabel: 'खेत का नाम',
    farmNamePlaceholder: 'उदा. सह्याद्री अंगूर एवं प्याज फार्म',
    stateLabel: 'राज्य',
    districtLabel: 'ज़िला',
    talukaLabel: 'तालुका / तहसील',
    villageLabel: 'गाँव',
    totalAreaHectaresLabel: 'कुल क्षेत्रफल (हेक्टेयर में)',
    areaAcresHelper: '१ हेक्टेयर = २.४७ एकड़',
    farmNotesLabel: 'पहचान या टिप्पणी',
    farmNotesPlaceholder: 'उदा. पालखेड नहर रोड के पास',
    farmStatusLabel: 'खेत की स्थिति',
    saveFarmButton: 'खेत सुरक्षित करें',
    savingLabel: 'सुरक्षित हो रहा है...',
    cancelButton: 'रद्द करें',

    landParcelsHeading: 'ज़मीन के टुकड़े (७/१२ सर्वे / गट)',
    addLandParcelButton: '+ ज़मीन जोड़ें',
    emptyParcelsTitle: 'इस खेत में अभी कोई ज़मीन (गट) दर्ज नहीं है',
    emptyParcelsDescription:
      'फसल प्लॉट बनाने के लिए पहले अपना ७/१२ सर्वे या गट नंबर जोड़ें।',
    createParcelTitle: 'ज़मीन जोड़ें (७/१२ गट)',
    editParcelTitle: 'ज़मीन की जानकारी बदलें',
    parcelNameLabel: 'ज़मीन का नाम',
    parcelNamePlaceholder: 'उदा. गट १४२ नहर वाला खेत',
    surveyGatNumberLabel: '७/१२ सर्वे या गट नंबर',
    surveyGatNumberPlaceholder: 'उदा. 142/A',
    parcelAreaHectaresLabel: 'ज़मीन का क्षेत्रफल (हेक्टेयर)',
    parcelInitialModeLabel: 'आप इसे कैसे सहेजना चाहते हैं?',
    parcelModeProvisional: 'खेती के लिए तैयार (तुरंत प्लॉट जोड़ें)',
    parcelModeDraft: 'ड्राफ्ट के रूप में सहेजें',
    ownershipRelationshipLabel: 'ज़मीन का संबंध',
    landownerNameLabel: 'खातेदार / मालिक का नाम',
    relationshipOwner: 'स्वयं की ज़मीन',
    relationshipCoOwner: 'संयुक्त परिवार सह-खातेदार',
    relationshipLeaseholder: 'लीज़ / ठेके की ज़मीन',
    relationshipBatai: 'बटाई / हिस्सेदारी खेती',
    relationshipFamily: 'परिवार द्वारा संचालित',
    grantOperationalAccessLabel:
      'सह-खातेदार को दैनिक खेती और प्लॉट बदलने की अनुमति दें',
    grantFinancialAccessLabel:
      'सह-खातेदार को बिक्री और वित्तीय हिसाब देखने की अनुमति दें',
    boundarySectionTitle: 'खेत की सीमा (नक्शा)',
    boundarySectionHelp:
      'आपके गाँव और दर्ज क्षेत्रफल के अनुसार खेत की सीमा स्वतः तैयार की गई है।',
    saveParcelButton: 'ज़मीन सुरक्षित करें',
    verifyParcelButton: 'रिकॉर्ड सत्यापित करें',
    markDisputedButton: 'सीमा जाँच हेतु रोकें',
    checkMarketplaceEligibilityButton: 'बाज़ार और जैविक पात्रता जाँचें',

    plotsHeading: 'फसल प्लॉट',
    addPlotButton: '+ प्लॉट जोड़ें',
    emptyPlotsTitle: 'अभी कोई फसल प्लॉट नहीं जोड़ा गया है',
    emptyPlotsDescription:
      'अलग-अलग फसलों और सिंचाई के लिए अपनी ज़मीन को प्लॉट में विभाजित करें।',
    createPlotTitle: 'नया फसल प्लॉट जोड़ें',
    editPlotTitle: 'प्लॉट की जानकारी बदलें',
    plotNameLabel: 'प्लॉट का नाम',
    plotNamePlaceholder: 'उदा. पश्चिम अंगूर ब्लॉक A1',
    selectParentParcelLabel: 'यह प्लॉट किस ज़मीन (गट) के अंदर है?',
    plotPositionPresetLabel: 'ज़मीन के अंदर प्लॉट का हिस्सा चुनें',
    plotPositionWest: 'पश्चिम आधा हिस्सा (बीच की मेड़ साझा)',
    plotPositionEast: 'पूर्व आधा हिस्सा (बीच की मेड़ साझा)',
    plotPositionNorth: 'उत्तर चौथाई हिस्सा',
    plotPositionSouth: 'दक्षिण चौथाई हिस्सा',
    plotPositionFull: 'पूरी ज़मीन का एक प्लॉट',
    plotAreaHectaresLabel: 'प्लॉट का क्षेत्रफल (हेक्टेयर)',
    soilTypeLabel: 'मिट्टी का प्रकार',
    soilBlackCotton: 'काली मिट्टी (रेगुर)',
    soilRedLoam: 'लाल दोमट मिट्टी',
    soilAlluvial: 'जलोढ़ / नदी की मिट्टी',
    soilLaterite: 'मुरुम / लैटेराइट मिट्टी',
    irrigationLabel: 'पानी / सिंचाई का साधन',
    irrigationDrip: 'ड्रिप सिंचाई (टपक)',
    irrigationWell: 'कुआँ / बोरवेल',
    irrigationCanal: 'नहर का पानी',
    irrigationRainfed: 'वर्षा आधारित (बारानी)',
    plotStatusLabel: 'प्लॉट की स्थिति',
    plotStatusActive: 'बुवाई के लिए तैयार',
    plotStatusFallow: 'खाली / विश्राम (परती)',
    plotStatusDraft: 'ड्राफ्ट प्लॉट',
    savePlotButton: 'प्लॉट सुरक्षित करें',

    unitHectares: 'हेक्टेयर',
    unitAcres: 'एकड़',
    parcelsCountLabel: 'ज़मीन गट',
    plotsCountLabel: 'प्लॉट',
    surveyLabelShort: 'गट नं.',
    fieldMapHeading: 'खेत और प्लॉट का नक्शा',
    mandatoryFieldsNote: '* चिह्नित जानकारी भरना आवश्यक है',
    optionalTag: 'वैकल्पिक',

    // WU-P0-33: Crop Cycle & Farm Activity Management
    navCrops: 'फसल और डायरी',
    myCropsHeading: 'मेरी फसलें और खेत डायरी',
    myCropsSubheading:
      'हर प्लॉट में लगी फसल, सिंचाई, खाद, मज़दूरी और खेती के कार्यों का पूरा हिसाब रखें।',
    activeCropsCountLabel: 'खड़ी फसलें',
    nearingHarvestCountLabel: 'कटाई के करीब',
    recentActivitiesCountLabel: 'दर्ज कृषि कार्य',
    startCropButton: '+ नई फसल शुरू करें',
    recordActivityButton: '+ कृषि कार्य लिखें',
    viewActivityHistoryButton: 'इतिहास देखें',
    completeCropButton: 'फसल कटाई पूर्ण करें',
    cancelCropButton: 'फसल रद्द करें',
    emptyCropsTitle: 'अभी किसी प्लॉट में फसल शुरू नहीं की गई है',
    emptyCropsDescription:
      'किसी भी प्लॉट को चुनें और बुवाई की तारीख, बीज की किस्म और दैनिक कार्य लिखने के लिए "नई फसल शुरू करें" दबाएँ।',
    emptyActivitiesTitle: 'अभी कोई कृषि कार्य दर्ज नहीं किया गया है',
    emptyActivitiesDescription:
      'सिंचाई, खाद, निराई-गुड़ाई, कीट नियंत्रण, मज़दूरी या कटाई दर्ज करने के लिए "कृषि कार्य लिखें" दबाएँ।',

    startCropModalTitle: 'प्लॉट में नई फसल शुरू करें',
    selectFarmLabel: 'खेत चुनें',
    selectPlotLabel: 'फसल प्लॉट चुनें',
    cropNameLabel: 'फसल का नाम',
    cropNamePlaceholder: 'उदा. थॉम्पसन अंगूर, लाल प्याज, सोयाबीन',
    cropCategoryLabel: 'फसल श्रेणी',
    categoryCerealsMillets: 'अनाज एवं मोटे अनाज (गेहूँ, ज्वार, बाजरा, धान)',
    categoryPulsesOilseeds: 'दालें एवं तिलहन (सोयाबीन, तुअर, चना, मूँगफली)',
    categoryFruitsOrchard: 'फल एवं बागवानी (अंगूर, अनार, केला, आम)',
    categoryVegetables: 'सब्जियाँ (प्याज, टमाटर, मिर्च, बैंगन)',
    categoryCashCropsSpices: 'नकदी फसलें एवं मसाले (गन्ना, कपास, हल्दी)',
    categoryFodderOther: 'चारा एवं अन्य फसलें',
    varietyOrSeedLabel: 'बीज / किस्म का नाम',
    varietyOrSeedPlaceholder: 'उदा. नाशिक रेड N-53, थॉम्पसन क्लोन 2A',
    seasonLabel: 'फसल मौसम (सीजन)',
    seasonKharif: 'खरीफ (मानसून सीजन)',
    seasonRabi: 'रबी (सर्दी सीजन)',
    seasonZaid: 'ज़ायद (गर्मी सीजन)',
    seasonAnnual: 'वार्षिक फसल (पूरे साल)',
    seasonPerennial: 'बहुवर्षीय बागवानी',
    seasonOther: 'अन्य सीजन',
    sowingDateLabel: 'बुवाई / रोपाई की तारीख',
    expectedHarvestDateLabel: 'संभावित कटाई की तारीख',
    cropStatusInitialLabel: 'फसल की अवस्था',
    cropStatusActiveOption: 'खेत में खड़ी फसल (सक्रिय)',
    cropStatusPlannedOption: 'आगामी बुवाई हेतु नियोजित',
    cropNotesLabel: 'बुवाई टिप्पणी',
    saveCropCycleButton: 'फसल चक्र सुरक्षित करें',

    recordActivityModalTitle: 'कृषि कार्य दर्ज करें',
    selectCropCycleLabel: 'इस प्लॉट की फसल चुनें',
    activityTypeLabel: 'खेत में कौन-सा कार्य किया गया?',
    activityDateLabel: 'कार्य की तारीख',
    actSowingPlanting: 'बुवाई / रोपाई',
    actIrrigation: 'सिंचाई (पानी देना)',
    actFertilizer: 'खाद / उर्वरक डालना',
    actOrganicManure: 'जैविक खाद / गोबर खाद',
    actPestControl: 'कीट नियंत्रण',
    actDiseaseManagement: 'रोग नियंत्रण',
    actWeedControl: 'निराई-गुड़ाई (खरपतवार)',
    actSoilPreparation: 'खेत की तैयारी / जुताई',
    actPruning: 'छंटाई / कटिंग',
    actLabourActivity: 'मज़दूरी कार्य',
    actCropInspection: 'फसल निरीक्षण',
    actHarvest: 'फसल कटाई / तुड़ाई',
    actOther: 'अन्य कृषि कार्य',

    irrigationMethodLabel: 'सिंचाई की विधि',
    irrMethodDrip: 'ड्रिप सिंचाई (टपक)',
    irrMethodSprinkler: 'स्प्रिंकलर (फव्वारा)',
    irrMethodFlood: 'खुला पानी / क्यारी सिंचाई',
    irrMethodRainfed: 'वर्षा आधारित',
    irrMethodOther: 'अन्य सिंचाई विधि',
    durationHoursLabel: 'समय अवधि (घंटे)',
    waterQuantityLabel: 'पानी / उत्पादन मात्रा',
    productOrMaterialNameLabel: 'खाद / दवा / सामग्री का नाम',
    productOrMaterialPlaceholder: 'उदा. NPK 19:19:19, वर्मीकम्पोस्ट, नीम तेल',
    materialSubtypeLabel: 'प्रकार / ग्रेड',
    quantityLabel: 'उपयोग / कटाई की मात्रा',
    unitLabel: 'इकाई (किलो, लीटर, बोरी, क्विंटल)',
    applicationMethodLabel: 'देने की विधि (ड्रिप, छिड़काव, मिट्टी में)',
    pestOrDiseaseNameLabel: 'देखा गया कीट या रोग',
    pestOrDiseasePlaceholder: 'उदा. थ्रिप्स, भभूतिया रोग, तना छेदक',
    labourCountLabel: 'मज़दूरों की संख्या',
    costInrLabel: 'खर्च / लागत (₹)',
    activityNotesLabel: 'खेत निरीक्षण या टिप्पणी',
    attachPhotoLabel: 'खेत का फोटो जोड़ें',
    attachPhotoHelp: 'फसल की स्थिति या कार्य का वैकल्पिक फोटो जोड़ें।',
    saveActivityButton: 'कृषि कार्य सुरक्षित करें',

    timelineHeading: 'फसल कार्य इतिहास (टाइमलाइन)',
    filterByActivityTypeLabel: 'कार्य के अनुसार छांटें',
    filterAllActivitiesOption: 'सभी कृषि कार्य',
    filterFromDateLabel: 'शुरुआती तारीख',
    filterToDateLabel: 'अंतिम तारीख',
    clearFiltersButton: 'फ़िल्टर हटाएँ',
    photoAttachedBadge: 'फोटो सुरक्षित',
    offlineQueuedBadge: 'ऑफ़लाइन सुरक्षित (सिंक बाकी)',
    syncPendingButton: 'बाकी कार्य सिंक करें',

    // WU-P0-34: Harvest & Produce Lot Management
    navProduceLots: 'उपज और भंडारण',
    harvestSectionHeading: 'फसल कटाई और उपज लॉट (Produce Lots)',
    harvestSectionSubheading:
      'कटाई की गई उपज की मात्रा दर्ज करें, गुणवत्ता के अनुसार उपज लॉट बनाएँ और भंडारण (स्टोरेज) का हिसाब रखें।',
    recordHarvestButton: '+ कटाई / उपज दर्ज करें',
    manageProduceButton: 'उपज लॉट संभालें',
    createProduceLotButton: '+ नया उपज लॉट बनाएँ',
    viewHarvestHistoryButton: 'कटाई इतिहास',
    totalHarvestRecordsLabel: 'कटाई रिकॉर्ड',
    totalHarvestedProduceLabel: 'कुल कटाई / उपज',
    assignedToLotsLabel: 'लॉट में बाँटी गई उपज',
    availableForLotsLabel: 'लॉट बनाने हेतु शेष',
    inStorageProduceLabel: 'भंडारण (स्टोरेज) में',
    remainingProduceLabel: 'कुल उपलब्ध उपज',

    unitKg: 'किलोग्राम (kg)',
    unitGram: 'ग्राम (g)',
    unitQuintal: 'क्विंटल (100 किलो)',
    unitMetricTonne: 'मीट्रिक टन (1000 किलो)',
    unitPiece: 'नग / पीस',
    unitCrate: 'क्रेट (Crate)',
    unitOther: 'अन्य इकाई',

    harvestTypeLabel: 'कटाई का प्रकार',
    harvestTypeMain: 'मुख्य कटाई',
    harvestTypePartial: 'आंशिक तुड़ाई / पहली खेप',
    harvestTypeSubsequent: 'अगली तुड़ाई / कटाई',
    harvestMethodLabel: 'कटाई की विधि',
    harvestMethodManual: 'हाथ से कटाई / तुड़ाई',
    harvestMethodMechanized: 'मशीन / हार्वेस्टर द्वारा',
    harvestMethodCombined: 'मज़दूर और मशीन दोनों',
    harvestMethodOther: 'अन्य विधि',

    qualityGradeLabel: 'किसान द्वारा अनुमानित गुणवत्ता ग्रेड',
    gradeAOption: 'ग्रेड A (उत्तम गुणवत्ता)',
    gradeBOption: 'ग्रेड B (मध्यम गुणवत्ता)',
    gradeCOption: 'ग्रेड C (सामान्य / मिश्रित)',
    gradeOtherOption: 'अन्य ग्रेड',
    gradeNotGradedOption: 'अभी ग्रेडिंग नहीं हुई',
    selfDeclaredQualityDisclaimer:
      'किसान द्वारा घोषित गुणवत्ता — प्रयोगशाला (लैब) प्रमाणित नहीं',
    qualityNotesLabel: 'गुणवत्ता टिप्पणी',
    visualQualityLabel: 'दिखावट (आकार, रंग, सूखापन)',

    recordHarvestModalTitle: 'फसल कटाई / उपज दर्ज करें',
    editHarvestModalTitle: 'कटाई विवरण बदलें',
    harvestDateLabel: 'कटाई की तारीख',
    harvestQuantityLabel: 'कटाई की कुल मात्रा',
    harvestNotesLabel: 'कटाई टिप्पणी',
    harvestNotesPlaceholder: 'उदा. पश्चिम प्लॉट से लाल प्याज की पहली खुदाई',
    saveHarvestButton: 'कटाई सुरक्षित करें',
    harvestSavedNextStepTitle: 'कटाई सफलतापूर्वक दर्ज हो गई',
    harvestSavedNextStepDesc:
      'क्या आप अभी इस उपज से गुणवत्ता ग्रेड और भंडारण विवरण के साथ एक उपज लॉट (Produce Lot) बनाना चाहते हैं?',
    createProduceLotNowButton: '+ अभी उपज लॉट बनाएँ',
    doneForNowButton: 'अभी के लिए पूर्ण',

    produceLotsScreenHeading: 'मेरे उपज लॉट और भंडारण (स्टोरेज) स्टॉक',
    produceLotsScreenSubheading:
      'कटाई के बाद बनाए गए उपज लॉट, गुणवत्ता ग्रेड और खेत गोदाम, वेयरहाउस या कोल्ड स्टोरेज की जानकारी संभालें।',
    createProduceLotModalTitle: 'कटाई से नया उपज लॉट बनाएँ',
    editProduceLotModalTitle: 'उपज लॉट विवरण बदलें',
    updateStorageModalTitle: 'भंडारण (स्टोरेज) जानकारी अपडेट करें',
    selectHarvestRecordLabel: 'कटाई रिकॉर्ड चुनें',
    availableFromHarvestHelper: 'इस कटाई से लॉट बनाने के लिए उपलब्ध शेष मात्रा',
    lotQuantityLabel: 'उपज लॉट की मात्रा',
    lotSeparationBasisLabel: 'यह लॉट किस आधार पर अलग किया गया है?',
    basisQuality: 'गुणवत्ता ग्रेड के अनुसार (Grade A / B / C)',
    basisSize: 'आकार (Size) के अनुसार',
    basisStorage: 'भंडारण स्थान के अनुसार',
    basisPackaging: 'पैकिंग (बोरी / क्रेट) के अनुसार',
    basisDestination: 'मंडी / गंतव्य के अनुसार',
    basisGeneral: 'सामान्य / पूरा लॉट',
    storageTypeLabel: 'यह उपज कहाँ रखी गई है?',
    storageFarmStorage: 'खेत गोदाम / प्याज चाल / शेड',
    storageWarehouse: 'वेयरहाउस / गोदाम',
    storageColdStorage: 'कोल्ड स्टोरेज (शीतगृह)',
    storageOther: 'अन्य भंडारण',
    storageNoneYet: 'अभी स्टोरेज में नहीं रखा गया (ताज़ा कटाई)',
    storageLocationNameLabel: 'गोदाम या स्टोरेज का नाम / स्थान',
    storageLocationPlaceholder: 'उदा. पिंपलगाँव प्याज चाल शेड नं. २',
    storageDateLabel: 'भंडारण की तारीख',
    packagingTypeLabel: 'पैकिंग का प्रकार',
    packagingTypePlaceholder: 'उदा. ५० किलो जूट बोरी, २० किलो प्लास्टिक क्रेट',
    bagOrCrateCountLabel: 'बोरियों / क्रेट की संख्या',
    storageNotesLabel: 'भंडारण टिप्पणी',
    intendedDestinationLabel: 'संभावित मंडी या गंतव्य',
    lotStatusLabel: 'उपज लॉट की स्थिति',
    lotStatusHarvested: 'कटाई पूर्ण (खेत में)',
    lotStatusStored: 'भंडारण (स्टोरेज) में',
    lotStatusClosed: 'लॉट बंद / पूर्ण',
    saveProduceLotButton: 'उपज लॉट सुरक्षित करें',
    saveStorageButton: 'भंडारण जानकारी सुरक्षित करें',
    updateStorageButton: 'स्टोरेज विवरण',
    emptyHarvestsTitle: 'अभी कोई फसल कटाई दर्ज नहीं की गई है',
    emptyHarvestsDescription:
      'किसी भी फसल को चुनें और उपज की मात्रा व लॉट दर्ज करने के लिए "कटाई / उपज दर्ज करें" दबाएँ।',
    emptyProduceLotsTitle: 'अभी कोई उपज लॉट नहीं बनाया गया है',
    emptyProduceLotsDescription:
      'अपनी कटाई से उपज लॉट बनाएँ ताकि आप ग्रेडिंग और गोदाम/कोल्ड स्टोरेज का हिसाब रख सकें।',
    syncPendingHarvestsButton: 'बाकी कटाई सिंक करें',

    // GC-01: Authentication, Switch Farmer, Area Units, Voice Input & PWA
    sendOtpButton: 'मोबाइल पर OTP भेजें',
    verifyOtpAndSignInButton: 'OTP सत्यापित करें और डायरी खोलें',
    otpCodeLabel: '६ अंकों का OTP कोड',
    otpCodePlaceholder: '६ अंकों का OTP दर्ज करें',
    resendOtpButton: 'OTP दोबारा भेजें',
    resendOtpWaitLabel: 'दोबारा OTP भेजें:',
    changeMobileNumberButton: 'मोबाइल नंबर बदलें',
    devModeOtpHintLabel: 'डेवलपमेंट टेस्ट OTP',
    logoutButton: 'लॉग आउट (बाहर निकलें)',
    sessionExpiredBanner:
      'आपका लॉगिन सत्र समाप्त हो गया है। कृपया जारी रखने के लिए OTP से लॉगिन करें।',

    switchFarmerButton: 'किसान / खेत समूह बदलें',
    switchFarmerModalTitle: 'किसान या खेत कार्यक्षेत्र (Workspace) बदलें',
    switchFarmerModalSubheading:
      'अपने मोबाइल नंबर से जुड़े अधिकृत खेत समूह, भूमिका और अनुमतियाँ देखें।',
    currentWorkspaceBadge: 'वर्तमान सक्रिय खेत समूह',
    switchToThisWorkspaceButton: 'इस खेत समूह को खोलें',
    singleWorkspaceNotice:
      'आपके मोबाइल नंबर पर अभी १ अधिकृत खेत समूह जुड़ा है। यदि आप किसी अन्य पारिवारिक या सहकारी खेत का काम भी संभालते हैं, तो नीचे नया अधिकृत समूह जोड़ सकते हैं।',
    addAnotherWorkspaceButton: '+ अन्य अधिकृत खेत समूह जोड़ें',
    newWorkspaceNameLabel: 'नए खेत समूह / परिवार का नाम',
    createWorkspaceButton: 'नया समूह बनाएँ और खोलें',
    permissionsSummaryLabel: 'अधिकार और अनुमतियाँ',
    permOperationalFull: 'खेत, प्लॉट, फसल और उपज के सभी दैनिक कार्य',
    permPassiveOwnerReadOnly: 'केवल भूमि स्वामी रिकॉर्ड देखने की अनुमति',

    areaUnitLabel: 'क्षेत्रफल की इकाई',
    unitHectareOption: 'हेक्टेयर (ha)',
    unitAcreOption: 'एकड़ (Acre)',
    unitSqMeterOption: 'वर्ग मीटर (sq.m)',
    unitGunthaOption: 'गुंठा (Guntha)',
    convertedHectaresPreviewLabel: 'मानक रिकॉर्ड क्षेत्रफल (हेक्टेयर)',

    voiceInputButtonLabel: 'बोलकर लिखें (Voice)',
    voiceListeningLabel: 'सुन रहे हैं... कृपया बोलें',
    voiceTranscribingLabel: 'आवाज़ को शब्दों में बदला जा रहा है...',
    voiceDraftHeading: 'फॉर्म में जोड़ने से पहले बोले गए शब्दों की जाँच करें',
    voiceConfirmInsertButton: 'पुष्टि करें और जोड़ें',
    voiceRetryButton: 'दोबारा बोलें',
    voiceCancelButton: 'रद्द करें',
    voicePermissionDeniedError:
      'माइक्रोफ़ोन की अनुमति नहीं मिली। आप टाइप कर सकते हैं या नीचे आवाज़ ड्राफ्ट का उपयोग कर सकते हैं।',
    voiceFallbackNotice:
      'बोला गया ड्राफ्ट तैयार है। पुष्टि करने से पहले आप इसे बदल भी सकते हैं।',

    installAppButton: 'ऐप इंस्टॉल करें',
    appInstalledBadge: 'ऐप इंस्टॉल है',
    pwaInstallModalTitle: 'अपने फ़ोन पर कृषिसेतु ऐप इंस्टॉल करें',
    pwaInstallModalStepsIos:
      'iPhone Safari पर: नीचे Share बटन दबाएँ और फिर "Add to Home Screen" चुनें।',
    pwaInstallModalStepsAndroid:
      'Android Chrome पर: ऊपर दाईं ओर मेनू (⋮) दबाएँ और "Install App" या "Add to Home screen" चुनें।',

    // GC-07: Farmer Marketplace Foundation & Produce Listings
    navMarketplace: 'बाज़ार (बिक्री)',
    navOrganicCertification: 'जैविक प्रमाणन',
    navAgriInputs: 'कृषि आदान',
    navFpoGroups: 'FPO एवं समूह',
    navSubscriptions: 'योजनाएँ',
    navDisputes: 'विवाद व वापसी',
    marketplaceHeading: 'किसान बाज़ार और उपज बिक्री लिस्टिंग',
    marketplaceSubheading:
      'अपने खेत और कटाई लॉट की प्रमाणित जानकारी के साथ B2B खरीदारों के लिए सीधे उपज बिक्री पर लगाएँ।',
    createListingButton: '+ उपज बिक्री पर लगाएँ',
    listForSaleButton: 'बिक्री पर लगाएँ',
    editListingButton: 'लिस्टिंग बदलें',
    myListingsCountLabel: 'मेरी लिस्टिंग',
    activePublishedCountLabel: 'सक्रिय / प्रकाशित',
    pendingReviewCountLabel: 'समीक्षा में (Pending)',
    draftsCountLabel: 'ड्राफ्ट',
    soldOutCountLabel: 'बिक चुकी (Sold Out)',
    withdrawnArchivedCountLabel: 'वापस ली / संग्रहित',
    totalListedQtyLabel: 'कुल बिक्री हेतु मात्रा',
    filterAllListings: 'सभी',
    filterPublished: 'प्रकाशित',
    filterPendingReview: 'समीक्षा में',
    filterDrafts: 'ड्राफ्ट',
    filterPaused: 'रोकी गई',
    filterSoldOut: 'बिक चुकी',
    filterWithdrawnArchived: 'वापस ली / संग्रहित',
    filterRejected: 'अस्वीकृत',
    listingStatusDraft: 'ड्राफ्ट',
    listingStatusPendingReview: 'समीक्षा में',
    listingStatusPublished: 'प्रकाशित (लाइव)',
    listingStatusPaused: 'अस्थायी रोकी गई',
    listingStatusSoldOut: 'बिक चुकी',
    listingStatusWithdrawn: 'वापस ली गई',
    listingStatusArchived: 'संग्रहित',
    listingStatusRejected: 'सुधार आवश्यक',
    emptyListingsTitle: 'अभी कोई उपज बिक्री लिस्टिंग नहीं है',
    emptyListingsDescription:
      'खरीदारों को दिखाने के लिए किसी भी कटाई या भंडारित उपज लॉट (Produce Lot) से नई लिस्टिंग बनाएँ।',
    noEligibleLotsTitle: 'बिक्री के लिए कोई उपलब्ध उपज लॉट नहीं है',
    noEligibleLotsDescription:
      'बाज़ार में उपज लगाने से पहले कृपया फसल कटाई दर्ज करें और उपज लॉट बनाएँ।',
    createListingModalTitle: 'नई उपज बिक्री लिस्टिंग बनाएँ',
    editListingModalTitle: 'उपज बिक्री लिस्टिंग बदलें',
    selectProduceLotStepLabel: 'उपलब्ध उपज लॉट चुनें',
    listingTitleLabel: 'उपज का शीर्षक (Display Title)',
    listingTitlePlaceholder: 'उदा. ताज़ा नाशिक लाल प्याज — ग्रेड A',
    listingDescriptionLabel: 'उपज का विवरण और गुणवत्ता जानकारी',
    listingDescriptionPlaceholder:
      'उपज की ताज़गी, छँटाई, पैकिंग और लोडिंग की जानकारी लिखें...',
    availableQuantityLabel: 'बिक्री के लिए उपलब्ध मात्रा',
    listingUnitLabel: 'मात्रा की इकाई',
    minimumOrderQuantityLabel: 'न्यूनतम ऑर्डर मात्रा (वैकल्पिक)',
    expectedPriceLabel: 'अपेक्षित भाव (₹)',
    priceUnitLabel: 'भाव प्रति इकाई',
    pricingModeLabel: 'भाव का प्रकार',
    pricingModeFixed: 'निश्चित भाव (Fixed)',
    pricingModeNegotiable: 'मोलभाव संभव (Negotiable)',
    availableFromDateLabel: 'उपलब्धता प्रारंभ तिथि',
    availableUntilDateLabel: 'उपलब्धता अंतिम तिथि (वैकल्पिक)',
    pickupLocationLabel: 'पिकअप स्थान (गाँव / तालुका / खेत)',
    pickupLocationPlaceholder: 'उदा. पिंपलगाँव बसवंत, निफाड़, नाशिक',
    deliveryOptionLabel: 'पिकअप / डिलीवरी विकल्प',
    deliveryFarmGate: 'खेत से सीधे पिकअप (Farm Gate)',
    deliveryLocalPossible: 'स्थानीय डिलीवरी संभव',
    deliveryMandiDrop: 'मंडी / संग्रहण केंद्र तक पहुँचाना संभव',
    deliveryBuyerTransport: 'खरीदार द्वारा वाहन व्यवस्था',
    contactPreferenceLabel: 'खरीदार संपर्क पसंद',
    contactPlatformInquiry: 'केवल प्लेटफॉर्म पूछताछ (मोबाइल नंबर सुरक्षित)',
    contactPhoneCallback: 'प्लेटफॉर्म द्वारा कॉलबैक अनुरोध',
    contactWhatsAppCallback: 'व्हाट्सऐप कॉलबैक अनुरोध',
    unitLitre: 'लीटर (L)',
    unitMillilitre: 'मिलीलीटर (mL)',
    pricePerKg: 'प्रति किलोग्राम (₹/kg)',
    pricePerQuintal: 'प्रति क्विंटल (₹/क्विंटल)',
    pricePerMetricTonne: 'प्रति मीट्रिक टन (₹/MT)',
    pricePerGram: 'प्रति ग्राम (₹/g)',
    pricePerLitre: 'प्रति लीटर (₹/L)',
    pricePerCrate: 'प्रति क्रेट (₹/क्रेट)',
    pricePerPiece: 'प्रति नग / पीस',
    pricePerLot: 'पूरे लॉट का भाव',
    priceOther: 'अन्य भाव इकाई',
    numericConfirmationText:
      'मैंने बिक्री की मात्रा, इकाई और अपेक्षित भाव (₹) की जांच कर ली है।',
    voiceConfirmationWarning:
      'आवाज़ से भरी गई जानकारी मौजूद है। जमा करने से पहले कृपया पूरा विवरण जांचें।',
    voiceConfirmedCheckText:
      'मैंने आवाज़ से दर्ज की गई जानकारी को पढ़कर सत्यापित कर लिया है।',
    saveAsDraftButton: 'ड्राफ्ट सहेजें',
    saveOfflineDraftButton: 'ऑफ़लाइन ड्राफ्ट सहेजें',
    submitForReviewButton: 'समीक्षा के लिए भेजें',
    publishDirectlyButton: 'बिक्री पर प्रकाशित करें',
    pauseListingButton: 'रोकें (Pause)',
    resumeListingButton: 'फिर शुरू करें',
    markSoldOutButton: 'बिक चुकी चिह्नित करें',
    withdrawListingButton: 'वापस लें',
    archiveListingButton: 'संग्रहित करें',
    deleteDraftButton: 'ड्राफ्ट हटाएँ',
    returnToDraftButton: 'ड्राफ्ट में लाएँ',
    approveListingButton: 'स्वीकृत व प्रकाशित करें',
    rejectListingButton: 'अस्वीकृत करें',
    moderationQueueBanner:
      'प्रकाशित होने से पहले लिस्टिंग की समीक्षा की जाती है ताकि खरीदारों को विश्वसनीय जानकारी मिले।',
    rejectionReasonLabel: 'अस्वीकृति का कारण (किसान को दिखेगा)',
    offlineDraftsHeading: 'ऑफ़लाइन सहेजे गए लिस्टिंग ड्राफ्ट',
    syncOfflineDraftButton: 'अभी सिंक करें',
    discardOfflineDraftButton: 'हटाएँ',
    remainingInLotLabel: 'लॉट में शेष उपलब्ध',
    reusedLotPhotosLabel: 'उपज लॉट और कटाई के मौजूदा फोटो (पुनः उपयोग)',
    uploadProduceMediaLabel: 'उपज के अतिरिक्त फोटो या MP4 वीडियो जोड़ें (अधिकतम 20 MB)',
    traceabilitySummaryLabel: 'प्रमाणित खेत और कटाई विवरण',
    signInAsFarmerTab: 'किसान',
    signInAsBuyerTab: 'खरीदार',
    buyerRegistrationHeading: 'खरीदार पंजीकरण और लॉगिन',
    buyerRegistrationSubtitle:
      'सीधे भारतीय किसानों की प्रकाशित उपज खोजें और सुरक्षित पूछताछ भेजें।',
    buyerNavHome: 'होम',
    buyerNavSearch: 'खोजें',
    buyerNavSaved: 'सहेजे गए',
    buyerNavEnquiries: 'पूछताछ',
    buyerNavProfile: 'प्रोफ़ाइल',
    switchToBuyerModeButton: 'खरीदार मोड पर जाएं',
    switchToFarmerModeButton: 'किसान मोड पर जाएं',
    buyerHomeHeading: 'कृषिसेतु उपज बाज़ार',
    buyerHomeSubtitle: 'किसानों से सीधे ताज़ा और प्रामाणिक कृषि उपज प्राप्त करें।',
    buyerSearchPlaceholder: 'फसल, किस्म, जिला या गाँव खोजें...',
    buyerCategoriesHeading: 'श्रेणी के अनुसार उपज देखें',
    buyerRecentlyPublishedHeading: 'हाल ही में प्रकाशित उपज',
    buyerNearLocationHeading: 'आपके क्षेत्र के पास उपलब्ध',
    buyerVerifiedListingsHeading: 'सत्यापित विवरण वाली उपज',
    buyerNoListingsTitle: 'अभी कोई प्रकाशित उपज उपलब्ध नहीं है',
    buyerNoListingsHint:
      'यहाँ केवल किसानों द्वारा प्रकाशित वास्तविक उपज दिखाई देती है। फ़िल्टर बदलें या बाद में पुनः देखें।',
    catVegetables: 'सब्ज़ियाँ',
    catFruits: 'फल',
    catGrainsCereals: 'अनाज',
    catPulses: 'दालें',
    catSpices: 'मसाले',
    catOilseeds: 'तिलहन',
    catOrganicProduce: 'जैविक उपज',
    catOtherProduce: 'अन्य कृषि उपज',
    buyerTypeIndividual: 'व्यक्तिगत खरीदार',
    buyerTypeRetailer: 'खुदरा विक्रेता (रिटेलर)',
    buyerTypeWholesaler: 'थोक विक्रेता (होलसेलर)',
    buyerTypeFoodProcessor: 'खाद्य प्रसंस्करण (फूड प्रोसेसर)',
    buyerTypeExporter: 'निर्यातक (एक्सपोर्टर)',
    buyerTypeRestaurantHotel: 'रेस्टोरेंट / होटल',
    buyerTypeInstitutional: 'संस्थागत खरीदार',
    buyerTypeOther: 'अन्य',
    buyerFullNameLabel: 'पूरा नाम',
    buyerEmailOptionalLabel: 'ईमेल पता (वैकल्पिक)',
    buyerTypeLabel: 'खरीदार का प्रकार',
    buyerBusinessNameOptionalLabel: 'व्यवसाय / संस्था का नाम (वैकल्पिक)',
    buyerGstinOptionalLabel: 'GSTIN / पंजीकरण संख्या (वैकल्पिक)',
    buyerStateLabel: 'राज्य',
    buyerDistrictLabel: 'जिला',
    buyerTalukaCityLabel: 'तालुका / शहर',
    buyerPreferredCategoriesLabel: 'पसंदीदा उपज श्रेणियाँ',
    buyerPreferredRegionsLabel: 'पसंदीदा खरीद क्षेत्र / जिले',
    createBuyerProfileButton: 'खरीदार प्रोफ़ाइल बनाएं',
    addAnotherBuyerProfileButton: '+ नई खरीदार प्रोफ़ाइल जोड़ें',
    editBuyerProfileButton: 'प्रोफ़ाइल संपादित करें',
    deactivateBuyerProfileButton: 'प्रोफ़ाइल निष्क्रिय करें',
    setDefaultProfileButton: 'यह प्रोफ़ाइल चुनें',
    verifiedListingBadge: 'सत्यापित रिकॉर्ड',
    farmerDeclaredBadge: 'किसान द्वारा घोषित',
    saveListingButton: 'सहेजें',
    savedListingButton: 'सहेजा गया',
    removeSavedButton: 'हटाएँ',
    submitEnquiryButton: 'किसान को पूछताछ भेजें',
    requestedQuantityLabel: 'आवश्यक मात्रा',
    buyerExpectedPriceLabel: 'आपका अपेक्षित मूल्य (₹)',
    requestQuotationOnlyLabel: 'किसान से भाव (कोटेशन) माँगें',
    buyerMessageLabel: 'संदेश / आवश्यकता विवरण',
    preferredContactMethodLabel: 'पसंदीदा संपर्क माध्यम',
    shareBuyerContactConsentLabel:
      'कॉल के लिए मेरा मोबाइल नंबर / ईमेल इस किसान के साथ साझा करें',
    shareFarmerContactConsentLabel:
      'सीधे संपर्क के लिए मेरा मोबाइल नंबर इस खरीदार के साथ साझा करें',
    contactHiddenUntilConsentNote:
      'स्पष्ट सहमति के बिना व्यक्तिगत मोबाइल नंबर गोपनीय रहते हैं।',
    enquiryStatusSubmitted: 'भेजी गई',
    enquiryStatusViewed: 'किसान ने देखी',
    enquiryStatusResponded: 'जवाब मिला',
    enquiryStatusDeclined: 'अस्वीकृत',
    enquiryStatusCancelled: 'रद्द',
    myEnquiriesHeading: 'मेरी उपज पूछताछ',
    myEnquiriesEmpty:
      'आपने अभी तक कोई पूछताछ नहीं भेजी है। किसी प्रकाशित उपज पर जाकर किसान को पूछताछ भेजें।',
    cancelEnquiryButton: 'पूछताछ रद्द करें',
    savedListingsHeading: 'सहेजी गई उपज लिस्टिंग',
    savedListingsEmpty:
      'अभी कोई उपज सहेजी नहीं गई है। पसंदीदा बनाने के लिए किसी भी लिस्टिंग पर सहेजें दबाएँ।',
    listingUnavailableSoldOut: 'बिक चुकी — अब उपलब्ध नहीं',
    listingUnavailableWithdrawn: 'किसान द्वारा वापस ली गई',
    listingUnavailablePaused: 'अस्थायी रूप से रुकी हुई',
    listingUnavailableRemoved: 'लिस्टिंग उपलब्ध नहीं',
    incomingEnquiriesTab: 'प्राप्त पूछताछ',
    myListingsTab: 'मेरी लिस्टिंग',
    incomingEnquiriesHeading: 'आपकी उपज के लिए खरीदार पूछताछ',
    incomingEnquiriesEmpty:
      'अभी तक कोई खरीदार पूछताछ नहीं आई है। प्रकाशित उपज पर खरीदार आपसे यहाँ संपर्क कर सकते हैं।',
    respondToEnquiryButton: 'जवाब / भाव भेजें',
    declineEnquiryButton: 'पूछताछ अस्वीकार करें',
    quotedPriceOptionalLabel: 'आपका भाव ₹ में (वैकल्पिक)',
    farmerReplyMessageLabel: 'खरीदार को जवाब लिखें',
    declineReasonLabel: 'अस्वीकार करने का कारण',
    notificationsHeading: 'सूचनाएँ',
    notificationsEmpty: 'अभी कोई सूचना नहीं है।',
    markAllReadButton: 'सभी पठित करें',
    sortNewestLabel: 'नवीनतम पहले',
    sortPriceAscLabel: 'मूल्य: कम से अधिक',
    sortPriceDescLabel: 'मूल्य: अधिक से कम',
    sortQtyDescLabel: 'अधिकतम मात्रा',
    sortNearestLabel: 'मेरे स्थान के पास',
    verifiedOnlyFilterLabel: 'केवल सत्यापित लिस्टिंग',

    // GC-09: RFQ, Quotations, Negotiation & Order Management
    buyerNavOrders: 'कोटेशन व ऑर्डर',
    farmerCommerceTab: 'कोटेशन व ऑर्डर',
    requestQuotationButton: 'कोटेशन माँगें (RFQ)',
    rfqModalTitle: 'कोटेशन अनुरोध (RFQ) भेजें',
    rfqModalSubtitle:
      'किसान को आवश्यक मात्रा और अनुमानित दर भेजें। कोटेशन स्वीकार करने से पहले कोई स्टॉक आरक्षित नहीं होता।',
    rfqRequiredQtyLabel: 'आवश्यक मात्रा',
    rfqTargetPriceLabel: 'लक्ष्य भाव ₹ में (वैकल्पिक)',
    rfqDeliveryTermsLabel: 'डिलीवरी / पिकअप शर्तें',
    rfqPreferredDateLabel: 'पसंदीदा पिकअप / डिलीवरी तारीख',
    rfqValidUntilLabel: 'अनुरोध की वैधता तारीख',
    rfqNotesLabel: 'व्यावसायिक टिप्पणी / गुणवत्ता आवश्यकताएँ',
    rfqSubmitButton: 'किसान को RFQ भेजें',
    rfqNoReservationNote: 'RFQ भेजने से उपज का स्टॉक आरक्षित नहीं होता।',
    deliveryTermFarmPickup: 'खेत से पिकअप',
    deliveryTermFarmerDelivery: 'किसान द्वारा डिलीवरी',
    deliveryTermBuyerPickup: 'खरीदार द्वारा पिकअप',
    deliveryTermMutual: 'आपसी सहमति से',
    commerceMyRfqsTab: 'मेरे RFQ',
    commerceIncomingRfqsTab: 'आए हुए RFQ',
    commerceQuotationsTab: 'कोटेशन व मोलभाव',
    commerceOrdersTab: 'ऑर्डर',
    sendQuotationButton: 'कोटेशन भेजें',
    reviseQuotationButton: 'कोटेशन संशोधित करें',
    withdrawQuotationButton: 'कोटेशन वापस लें',
    acceptQuotationButton: 'स्वीकारें व ऑर्डर करें',
    rejectQuotationButton: 'कोटेशन अस्वीकार करें',
    counterofferButton: 'काउंटर-ऑफ़र भेजें',
    quotationVersionHistoryTitle: 'मोलभाव और संस्करण इतिहास',
    quotationUnitPriceLabel: 'प्रस्तावित भाव (₹)',
    quotationDeliveryChargesLabel: 'डिलीवरी / हैंडलिंग शुल्क (₹)',
    quotationExplicitChargesLabel: 'अन्य स्पष्ट शुल्क (₹, वैकल्पिक)',
    quotationExplicitChargesNoteLabel: 'अन्य शुल्क विवरण (वैकल्पिक)',
    quotationTotalValueLabel: 'कुल कोटेशन मूल्य',
    quotationValidityLabel: 'कोटेशन वैधता तारीख',
    quotationRemarksLabel: 'व्यावसायिक टिप्पणी',
    voiceConfirmCheckboxLabel:
      'मैंने बोलकर दर्ज की गई उपरोक्त शर्तों और टिप्पणी की जांच कर पुष्टि कर ली है।',
    confirmOrderButton: 'ऑर्डर पक्का करें',
    rejectOrderButton: 'ऑर्डर अस्वीकार करें',
    advanceOrderStatusButton: 'ऑर्डर स्थिति अपडेट करें',
    requestOrderCancelButton: 'रद्द करने का अनुरोध करें',
    cancelOrderButton: 'ऑर्डर रद्द करें और स्टॉक मुक्त करें',
    approveCancelRequestButton: 'रद्दीकरण स्वीकार करें',
    rejectCancelRequestButton: 'रद्दीकरण अनुरोध अस्वीकार करें',
    raiseDisputeButton: 'समस्या / विवाद दर्ज करें',
    archiveOrderButton: 'सक्रिय सूची से हटाएँ (आर्काइव)',
    orderTraceabilityHeading: 'सत्यापित खेत-से-ऑर्डर ट्रेसेबिलिटी',
    orderAuditTimelineHeading: 'अपरिवर्तनीय ऑर्डर स्थिति इतिहास',
    inventoryBreakdownHeading: 'प्रोड्यूस लॉट स्टॉक हिसाब',
    inventoryHarvestedTotal: 'सूचीबद्ध / कुल उपज',
    inventoryReserved: 'आरक्षित (लंबित)',
    inventoryConfirmed: 'पक्का ऑर्डर',
    inventoryFulfilled: 'पूर्ण डिलीवरी',
    inventoryAvailableNow: 'अभी उपलब्ध',
    orderStatusPendingConfirm: 'किसान पुष्टि की प्रतीक्षा',
    orderStatusConfirmed: 'पक्का ऑर्डर',
    orderStatusProcessing: 'तैयारी / पैकिंग',
    orderStatusReadyForPickup: 'पिकअप के लिए तैयार',
    orderStatusDispatched: 'रवाना हो चुका',
    orderStatusDelivered: 'डिलीवर हो चुका',
    orderStatusCompleted: 'पूर्ण',
    orderStatusCancelled: 'रद्द',
    orderStatusRejected: 'अस्वीकृत',
    orderStatusExpired: 'समय समाप्त',
    rfqStatusDraft: 'ड्राफ़्ट',
    rfqStatusOpen: 'खुला',
    rfqStatusQuoted: 'कोटेशन मिला',
    rfqStatusUnderNegotiation: 'मोलभाव जारी',
    rfqStatusAccepted: 'स्वीकृत',
    rfqStatusRejected: 'अस्वीकृत',
    rfqStatusCancelled: 'रद्द',
    rfqStatusExpired: 'समय समाप्त',
    qtnStatusDraft: 'ड्राफ़्ट',
    qtnStatusSent: 'भेजा गया',
    qtnStatusCountered: 'काउंटर-ऑफ़र',
    qtnStatusAccepted: 'स्वीकृत',
    qtnStatusRejected: 'अस्वीकृत',
    qtnStatusExpired: 'समय समाप्त',
    qtnStatusWithdrawn: 'वापस लिया गया',
    orderSearchPlaceholder: 'ऑर्डर नंबर (ORD-...) या फसल खोजें',
    noRfqsEmpty: 'अभी कोई RFQ नहीं है।',
    noQuotationsEmpty: 'अभी कोई कोटेशन या मोलभाव नहीं है।',
    noOrdersEmpty: 'इस फ़िल्टर में कोई ऑर्डर नहीं मिला।',
    offlineCommerceNotice:
      'ऑर्डर पुष्टि और स्टॉक आरक्षण के लिए इंटरनेट कनेक्शन आवश्यक है।',
    financeTabLabel: 'आय और सेटलमेंट',
    buyerPaymentsAndRefundsTab: 'भुगतान और रिफंड',
    farmerEarningsTitle: 'किसान आय और सेटलमेंट',
    farmerEarningsSubtitle:
      'अपनी बिक्री, मार्केटप्लेस कमीशन कटौती, सत्यापित बैंक/UPI खाते और सेटलमेंट स्टेटमेंट देखें।',
    totalSalesLabel: 'कुल बिक्री',
    pendingPaymentsLabel: 'लंबित भुगतान',
    confirmedReceivablesLabel: 'पुष्ट भुगतान',
    commissionDeductionsLabel: 'कमीशन कटौती',
    netPayableLabel: 'शुद्ध देय राशि',
    settledTotalLabel: 'कुल सेटल राशि',
    orderPayablesTitle: 'ऑर्डर-वार देय राशि और पात्रता',
    payoutAccountsTitle: 'बैंक और UPI पेआउट खाते',
    addPayoutAccountButton: '+ बैंक / UPI खाता जोड़ें',
    maskedPayoutPrivacyNote:
      'खाता संख्या और UPI ID एन्क्रिप्टेड रूप में सुरक्षित हैं और केवल मास्क किए हुए दिखते हैं।',
    settlementHistoryTitle: 'सेटलमेंट स्टेटमेंट',
    buyerPaymentsTitle: 'खरीदार भुगतान और रिफंड',
    buyerPaymentsSubtitle:
      'पक्के ऑर्डर के लिए UPI, बैंक ट्रांसफ़र या गेटवे भुगतान शुरू करें और रिफंड की स्थिति देखें।',
    committedOrdersLabel: 'कुल ऑर्डर मूल्य',
    paidTotalLabel: 'पुष्ट भुगतान',
    outstandingObligationsLabel: 'बकाया राशि',
    refundedTotalLabel: 'कुल रिफंड',
    initiatePaymentButton: 'भुगतान शुरू करें',
    paymentHistoryTitle: 'भुगतान इतिहास',
    refundStatusTitle: 'रिफंड अनुरोध और रिवर्सल',
    requestRefundButton: 'रिफंड का अनुरोध करें',
    sandboxPaymentNotice:
      'सैंडबॉक्स और मैनुअल भुगतान तब तक अपुष्ट रहते हैं जब तक सत्यापित संदर्भ की पुष्टि न हो जाए।',
    adminFinanceTitle: 'वित्तीय प्रशासन कंसोल',
    commissionPoliciesTitle: 'कमीशन नीतियाँ',
    createPolicyButton: '+ नई कमीशन नीति',
    reconciliationTitle: 'भुगतान मिलान (रिकंसिलिएशन)',
    settlementBatchesTitle: 'सेटलमेंट बैच',
    failedSettlementsLabel: 'विफल सेटलमेंट',
    pendingRefundsLabel: 'लंबित रिफंड',
    noPayablesEmpty: 'अभी कोई ऑर्डर देय राशि दर्ज नहीं है।',
    noSettlementsEmpty: 'अभी कोई सेटलमेंट बैच दर्ज नहीं है।',
    noPaymentsEmpty: 'अभी कोई भुगतान शुरू नहीं किया गया है।',
    noRefundsEmpty: 'अभी कोई रिफंड अनुरोध दर्ज नहीं है।',
    logisticsTabLabel: 'परिवहन और डिलीवरी',
    buyerDeliveriesTabLabel: 'डिलीवरी और शिपमेंट',
    signInAsTransporterTab: 'ट्रांसपोर्टर',
    transporterRegistrationHeading: 'ट्रांसपोर्टर पोर्टल लॉगिन',
    transporterRegistrationSubtitle:
      'वाहन, पिकअप, ट्रांज़िट अपडेट और डिलीवरी प्रमाण प्रबंधित करने के लिए ट्रांसपोर्टर के रूप में लॉगिन या पंजीकरण करें।',
    transporterPortalTitle: 'कृषिसेतु ट्रांसपोर्टर पोर्टल',
    transporterNameLabel: 'ट्रांसपोर्टर / कंपनी का नाम',
    transporterEntityTypeLabel: 'खाता प्रकार',
    operatingRegionsLabel: 'सेवा क्षेत्र (अल्पविराम से अलग)',
    vehicleFleetTitle: 'पंजीकृत वाहन और ड्राइवर',
    addVehicleButton: '+ वाहन जोड़ें',
    farmerLogisticsTitle: 'उपज डिस्पैच और परिवहन',
    farmerLogisticsSubtitle:
      'पक्के ऑर्डर के लिए शिपमेंट बनाएं, सत्यापित ट्रांसपोर्टर चुनें, पिकअप हैंडओवर की पुष्टि करें और डिलीवरी ट्रैक करें।',
    buyerLogisticsTitle: 'डिलीवरी और प्राप्ति प्रमाण',
    buyerLogisticsSubtitle:
      'आने वाले शिपमेंट ट्रैक करें, ड्राइवर और डिलीवरी फोटो देखें और प्राप्त उपज की मात्रा की पुष्टि करें।',
    adminLogisticsTitle: 'लॉजिस्टिक्स प्रशासन कंसोल',
    createShipmentButton: '+ शिपमेंट बनाएं',
    assignTransporterButton: 'ट्रांसपोर्टर नियुक्त करें',
    schedulePickupButton: 'पिकअप समय तय करें',
    markReadyForPickupButton: 'पिकअप के लिए तैयार चिह्नित करें',
    acceptPickupButton: 'पिकअप स्वीकार करें',
    confirmPickupHandoverButton: 'पिकअप हैंडओवर की पुष्टि करें',
    updateTransitStatusButton: 'ट्रांज़िट स्थिति अपडेट करें',
    submitDeliveryProofButton: 'डिलीवरी प्रमाण जमा करें',
    confirmDeliveryAcceptanceButton: 'डिलीवरी प्राप्ति की पुष्टि करें',
    uploadProofMediaButton: 'प्रमाण फोटो / PDF अपलोड करें',
    raiseExceptionButton: 'डिलीवरी समस्या दर्ज करें',
    syncOfflineLogisticsButton: 'ऑफ़लाइन अपडेट सिंक करें',
    locationConsentLabel:
      'मैं इस ट्रांज़िट अपडेट के लिए वैकल्पिक GPS स्थान साझा करने की सहमति देता/देती हूँ',
    transportChargesTitle: 'परिवहन शुल्क (मार्केटप्लेस कमीशन से अलग)',
    orderReconciliationTitle: 'ऑर्डर मात्रा मिलान',
    noShipmentsEmpty: 'अभी कोई शिपमेंट दर्ज नहीं है।',
    ordersAwaitingPlanningTitle: 'डिस्पैच योजना के लिए प्रतीक्षारत पक्के ऑर्डर',
    archiveViewButton: 'पूर्ण दृश्य आर्काइव करें',
    upiIntentOptionLabel: 'UPI ऐप इंटेंट (GPay / PhonePe / BHIM)',
    upiQrOptionLabel: 'UPI डायनामिक QR कोड',
    netBankingOptionLabel: 'नेट बैंकिंग (Razorpay)',
    cardPaymentOptionLabel: 'डेबिट / क्रेडिट कार्ड (Razorpay)',
    paymentPendingWebhookNotice:
      'जब तक पेमेंट गेटवे वेबहुक से पुष्टि नहीं होती, भुगतान लंबित रहता है। केवल रीडायरेक्ट से भुगतान सफल नहीं माना जाता।',
    retryPaymentButton: 'भुगतान पुनः प्रयास करें',
    downloadReceiptButton: 'रसीद',
    downloadStatementButton: 'स्टेटमेंट डाउनलोड करें',
    verifyAccountViaBankButton: 'बैंक / UPI से सत्यापित करें',
    payoutVerificationConsentLabel:
      'मैं बैंकिंग प्रदाता के माध्यम से अपने बैंक खाते / UPI लाभार्थी नाम के सत्यापन की सहमति देता/देती हूँ।',
    activationGatesTitle: 'गेटवे और पेआउट सक्रियण नियंत्रण',
    paymentLiveGateLabel: 'लाइव भुगतान संग्रह',
    payoutLiveGateLabel: 'लाइव किसान बैंक पेआउट',
    runReconciliationButton: 'रिकंसिलिएशन बैच चलाएं',
    reconciliationExceptionsTitle: 'विसंगति और मैनुअल समीक्षा कतार',
    executeBankPayoutButton: 'पेआउट निष्पादित करें (IMPS/NEFT)',
    submitProviderRefundButton: 'गेटवे रिफंड भेजें',
    providerFeesLabel: 'गेटवे शुल्क और कर',
    bankChargesLabel: 'पेआउट बैंक शुल्क',
    suspiciousAlertsLabel: 'वेबहुक / विसंगति अलर्ट',
    financeRefreshButton: 'ताज़ा करें',
    financeCloseButton: 'बंद करें',
    financeCancelButton: 'रद्द करें',
    cancelPaymentButton: 'भुगतान रद्द करें',
    confirmSandboxPaymentButton: 'सैंडबॉक्स संदर्भ की पुष्टि करें',
    archivePayoutAccountButton: 'खाता निष्क्रिय करें',
    archivePolicyButton: 'नीति आर्काइव करें',
    reactivatePolicyButton: 'नीति पुनः सक्रिय करें',
    payoutMethodLabel: 'पेआउट माध्यम',
    accountHolderNameLabel: 'खाताधारक का नाम',
    bankNameLabel: 'बैंक का नाम',
    ifscCodeLabel: 'IFSC कोड',
    accountNumberLabel: 'खाता संख्या',
    upiIdLabel: 'UPI आईडी',
    savePayoutAccountButton: 'पेआउट खाता सहेजें',
    ordersAndObligationsTitle: 'ऑर्डर और भुगतान दायित्व',
    paymentMethodLabel: 'भुगतान माध्यम',
    paymentStageLabel: 'भुगतान चरण',
    amountInrLabel: 'राशि (₹)',
    submitPaymentButton: 'भुगतान प्रारंभ करें',
    refundTypeLabel: 'रिफंड प्रकार',
    refundReasonLabel: 'कारण',
    submitRefundButton: 'रिफंड अनुरोध भेजें',
    farmerRefundsTitle: 'ऑर्डर रिफंड और समायोजन स्थिति',
    payoutVerificationQueueTitle: 'पेआउट खाता सत्यापन',
    refundGovernanceTitle: 'रिफंड प्रशासन',
    confirmedPaymentsLabel: 'पुष्ट भुगतान',
    commissionRevenueLabel: 'कमीशन आय',
    outstandingPayablesLabel: 'बकाया किसान देय',
    verifyButton: 'सत्यापित करें',
    rejectButton: 'अस्वीकार करें',
    approveButton: 'स्वीकृत करें',
    resolveButton: 'निपटारा करें',
    escalateButton: 'आगे बढ़ाएं',
    markReconciledButton: 'मिलान पूर्ण चिह्नित करें',
    createSettlementBatchButton: 'सेटलमेंट बैच बनाएं',
    markCompletedButton: 'पूर्ण चिह्नित करें',
    retryButton: 'पुनः प्रयास करें',
    completeReversalButton: 'रिफंड पूर्ण करें',
    noPayoutAccountsEmpty:
      'अभी तक कोई सत्यापित बैंक या UPI पेआउट खाता नहीं जोड़ा गया है। सेटलमेंट प्राप्त करने के लिए खाता जोड़ें।',
    noPayableOrdersEmpty:
      'अभी भुगतान के लिए कोई सक्रिय ऑर्डर उपलब्ध नहीं है। पहले स्वीकृत कोटेशन से ऑर्डर पक्का करें।',
    noCommissionPoliciesEmpty:
      'अभी कोई कमीशन नीति कॉन्फ़िगर नहीं है। भविष्य के ऑर्डर के लिए नीति जोड़ें।',
    noReconciliationPaymentsEmpty: 'मिलान के लिए कोई भुगतान लेनदेन लंबित नहीं है।',
    noAdminPayoutAccountsEmpty: 'सत्यापन के लिए अभी कोई किसान पेआउट खाता दर्ज नहीं है।',
    immutableLedgerNotice:
      'पूर्ण भुगतान, कमीशन, सेटलमेंट और रिफंड अपरिवर्तनीय वित्तीय बहीखाता हैं और इन्हें कभी हटाया नहीं जाता।',
    navNotifications: 'सूचनाएं व रिमाइंडर',
    gc19Title: 'किसान सूचनाएं और स्मार्ट रिमाइंडर',
    gc19Subtitle:
      'सिंचाई, कृषि कार्य, कटाई तैयारी, बाज़ार पूछताछ, ऑर्डर और भुगतान की समय पर जानकारी पाएं।',
    gc19TabNotifications: 'सूचनाएं',
    gc19TabReminders: 'रिमाइंडर व कैलेंडर',
    gc19TabPreferences: 'सूचना सेटिंग्स',
    gc19OpenNotificationCentre: 'सूचना और रिमाइंडर केंद्र खोलें',
    gc19SearchPlaceholder: 'सूचनाएं, ऑर्डर या फसल रिमाइंडर खोजें...',
    gc19FilterAll: 'सभी',
    gc19FilterUnread: 'अपठित',
    gc19FilterOverdue: 'समय बीता',
    gc19FilterToday: 'आज',
    gc19FilterUpcoming: 'सक्रिय',
    gc19FilterCompleted: 'पूर्ण',
    gc19MarkRead: 'पढ़ा चिह्नित करें',
    gc19MarkAllRead: 'सभी पढ़ा चिह्नित करें',
    gc19UnreadCountLabel: 'अपठित',
    gc19OverdueAlertBanner: 'समय बीत चुके कृषि रिमाइंडर पर ध्यान दें',
    gc19EmptyNotifications:
      'इस फ़िल्टर के लिए अभी कोई सूचना नहीं है। फसल, बाज़ार, ऑर्डर और रिमाइंडर सूचनाएं यहां स्वतः दिखेंगी।',
    gc19EmptyReminders:
      'अभी कोई रिमाइंडर निर्धारित नहीं है। सिंचाई, खाद, कीट जांच या कटाई के लिए रिमाइंडर बनाएं।',
    gc19LoadingLabel: 'सूचनाएं और रिमाइंडर लोड हो रहे हैं...',
    gc19RetryLoadLabel: 'पुनः प्रयास करें',
    gc19AddReminderButton: '+ रिमाइंडर जोड़ें',
    gc19EditReminderTitle: 'कृषि रिमाइंडर संपादित करें',
    gc19CreateReminderTitle: 'नया कृषि रिमाइंडर',
    gc19ReminderTitleLabel: 'रिमाइंडर शीर्षक',
    gc19ReminderTitlePlaceholder: 'जैसे: प्लॉट A में ड्रिप सिंचाई जांच',
    gc19ReminderNotesLabel: 'नोट्स (वैकल्पिक)',
    gc19ReminderNotesPlaceholder: 'मात्रा, वाल्व नंबर या निरीक्षण निर्देश लिखें',
    gc19ReminderCategoryLabel: 'श्रेणी',
    gc19ReminderPriorityLabel: 'प्राथमिकता',
    gc19ReminderDateTimeLabel: 'तारीख और समय',
    gc19ReminderTimezoneLabel: 'समय क्षेत्र',
    gc19ReminderRecurrenceLabel: 'दोहराव',
    gc19ReminderCustomDaysLabel: 'हर कितने दिनों में दोहराएं',
    gc19ReminderFarmLabel: 'खेत (वैकल्पिक)',
    gc19ReminderPlotLabel: 'प्लॉट (वैकल्पिक)',
    gc19ReminderCropCycleLabel: 'फसल चक्र (वैकल्पिक)',
    gc19ReminderOptionalNone: 'कोई चयन नहीं',
    gc19SaveReminderButton: 'रिमाइंडर सहेजें',
    gc19CancelButton: 'रद्द करें',
    gc19Snooze1HourButton: '1 घंटा टालें',
    gc19SnoozeTomorrowButton: 'कल के लिए टालें',
    gc19MarkCompleteButton: 'पूर्ण करें',
    gc19EditButton: 'संपादित करें',
    gc19DeleteButton: 'हटाएं',
    gc19QuotaUsageLabel: 'सक्रिय रिमाइंडर सीमा',
    gc19QuotaLimitReachedNotice:
      'आपके वर्तमान प्लान की सक्रिय रिमाइंडर सीमा पूरी हो गई है। नया रिमाइंडर जोड़ने के लिए किसी पुराने रिमाइंडर को पूर्ण करें या हटाएं।',
    gc19SyncStatusServerConfirmed: 'सर्वर पर सुरक्षित',
    gc19SyncStatusLocalQueued: 'ऑफ़लाइन कतार में',
    gc19OfflineBannerText:
      'आप ऑफ़लाइन हैं। सहेजी गई सूचनाएं दिख रही हैं; नए कार्य सुरक्षित रूप से कतार में जुड़ेंगे।',
    gc19PendingQueueBannerText: 'ऑफ़लाइन कार्य सिंक की प्रतीक्षा में',
    gc19SyncNowButton: 'अभी सिंक करें',
    gc19SyncingLabel: 'सिंक हो रहा है...',
    gc19CalendarStripTitle: 'समय-सारणी कैलेंडर',
    gc19AllDatesButton: 'सभी तिथियां',
    gc19PreferencesTitle: 'सूचना और वितरण सेटिंग्स',
    gc19SavePreferencesButton: 'सेटिंग्स सहेजें',
    gc19InAppChannelLabel: 'इन-ऐप सूचना केंद्र',
    gc19PwaPushChannelLabel: 'ब्राउज़र पुश सूचनाएं (वैकल्पिक)',
    gc19PwaEnableButton: 'ब्राउज़र अलर्ट चालू करें',
    gc19PwaStatusGranted: 'इस ब्राउज़र पर अनुमति प्राप्त',
    gc19PwaStatusDenied: 'ब्राउज़र सेटिंग्स में अवरुद्ध (इन-ऐप सूचनाएं चालू रहेंगी)',
    gc19PwaStatusUnsupported: 'इस ब्राउज़र पर समर्थित नहीं (इन-ऐप सूचनाएं चालू रहेंगी)',
    gc19PwaStatusDefault: 'अभी चालू नहीं (वैकल्पिक)',
    gc19PwaFallbackHint:
      'पुश अनुमति वैकल्पिक है। सभी कृषि रिमाइंडर और ऑर्डर सूचनाएं कृषिसेतु ऐप में हमेशा उपलब्ध रहेंगी।',
    gc19EmailSmsDisabledTitle: 'ईमेल और SMS बाहरी वितरण',
    gc19EmailSmsDisabledNotice:
      'अतिरिक्त शुल्क से बचने के लिए बाहरी SMS और ईमेल सेवाएं डिफ़ॉल्ट रूप से बंद हैं।',
    gc19QuietHoursLabel: 'शांत समय (गैर-अत्यावश्यक सूचनाएं)',
    gc19QuietHoursStartLabel: 'प्रारंभ (HH:MM)',
    gc19QuietHoursEndLabel: 'समाप्ति (HH:MM)',
    gc19CategoryPreferencesTitle: 'श्रेणी प्राथमिकताएं',
    gc19EssentialAlwaysOnLabel: 'आवश्यक लेनदेन सूचना (हमेशा चालू)',
    gc19RegisteredDevicesTitle: 'पंजीकृत ब्राउज़र डिवाइस',
    gc19NoDevicesRegistered: 'अभी कोई ब्राउज़र पुश डिवाइस पंजीकृत नहीं है।',
    gc19RevokeDeviceButton: 'हटाएं',
    gc19FpoAnnouncementTitle: 'FPO / समूह घोषणा भेजें',
    gc19FpoAnnouncementHeadingPlaceholder: 'घोषणा शीर्षक (जैसे: संग्रहण केंद्र समय)',
    gc19FpoAnnouncementBodyPlaceholder: 'सदस्यों के लिए संदेश लिखें...',
    gc19SendAnnouncementButton: 'घोषणा भेजें',
    gc19CatCropCycle: 'फसल चक्र',
    gc19CatFarmingActivity: 'कृषि कार्य',
    gc19CatIrrigation: 'सिंचाई',
    gc19CatFertiliser: 'खाद व पोषक तत्व',
    gc19CatPestDisease: 'कीट व रोग जांच',
    gc19CatHarvestReadiness: 'कटाई तैयारी',
    gc19CatMarketplace: 'बाज़ार व कोटेशन',
    gc19CatOrderDelivery: 'ऑर्डर व डिलीवरी',
    gc19CatPaymentRefund: 'भुगतान व रिफंड',
    gc19CatFpoGroup: 'FPO व समूह',
    gc19CatAccountSubscription: 'खाता व प्लान',
    gc19CatWeatherClimate: 'मौसम व जलवायु चेतावनी',
    gc19PriorityLow: 'कम',
    navWeather: 'मौसम व जलवायु',
    gc20Title: 'मौसम और जलवायु जानकारी',
    gc20Subtitle:
      'आपके खेत और प्लॉट के लिए सत्यापित मौसम पूर्वानुमान, वर्षा जानकारी और कृषि सुझाव।',
    gc20RefreshButton: 'रीफ़्रेश करें',
    gc20RefreshingLabel: 'अपडेट हो रहा है...',
    gc20FarmSelectorLabel: 'खेत',
    gc20PlotSelectorLabel: 'प्लॉट',
    gc20AllFarmWeatherOption: 'पूरा खेत',
    gc20ManualLocationButton: 'मैन्युअल GPS',
    gc20SaveLocationButton: 'स्थान और सेटिंग्स सहेजें',
    gc20ManualLocationNameLabel: 'स्थान का नाम',
    gc20ManualLatitudeLabel: 'अक्षांश (-90 से 90)',
    gc20ManualLongitudeLabel: 'देशांतर (-180 से 180)',
    gc20AlertsToggleLabel: 'सूचना केंद्र में मौसम अलर्ट भेजें',
    gc20CurrentWeatherTitle: 'वर्तमान मौसम',
    gc20FeelsLikeLabel: 'महसूस तापमान',
    gc20HumidityLabel: 'नमी',
    gc20WindLabel: 'हवा',
    gc20PressureLabel: 'वायुदाब',
    gc20CloudCoverLabel: 'बादल',
    gc20UvIndexLabel: 'यूवी सूचकांक',
    gc20Rain1hLabel: 'वर्षा (1 घंटा)',
    gc20DataSourceModelLabel: 'मॉडल आधारित पूर्वानुमान',
    gc20DataSourceObservationLabel: 'स्टेशन अवलोकन',
    gc20HourlyForecastTitle: 'अगले 24 घंटे',
    gc20DailyForecastTitle: '7-दिन का पूर्वानुमान',
    gc20RainfallIntelligenceTitle: 'वर्षा विश्लेषण',
    gc20TodayRainLabel: 'आज',
    gc20Next24hRainLabel: 'अगले 24 घंटे',
    gc20WeeklyRainLabel: '7 दिन कुल',
    gc20DrySpellLabel: 'सूखा दौर',
    gc20LoadHistoricalButton: 'हालिया उपग्रह वर्षा से तुलना करें',
    gc20HistoricalTitle: 'पिछले 7 दिनों की उपग्रह वर्षा (NASA POWER)',
    gc20WeatherAlertsTitle: 'मौसम सलाह और चेतावनियां',
    gc20NoActiveAlertsLabel: 'इस स्थान के लिए अभी कोई गंभीर मौसम सलाह सक्रिय नहीं है।',
    gc20AgriculturalInsightsTitle: 'खेत नियोजन सुझाव',
    gc20NoInsightsLabel: 'आगामी कुछ दिनों में मौसम सामान्य रहने का अनुमान है।',
    gc20SunriseLabel: 'सूर्योदय',
    gc20SunsetLabel: 'सूर्यास्त',
    gc20LastUpdatedLabel: 'अपडेट',
    gc20CachedSnapshotLabel: 'सहेजा गया डेटा',
    gc20OfflineBanner: 'ऑफ़लाइन मोड — अंतिम सहेजा गया मौसम पूर्वानुमान दिखाया जा रहा है।',
    gc20MissingCoordsTitle: 'खेत के GPS निर्देशांक आवश्यक हैं',
    gc20ProviderAttributionTitle: 'डेटा स्रोत और श्रेय',
    gc20LoadingLabel: 'सत्यापित खेत मौसम लोड हो रहा है...',
    gc19PriorityNormal: 'सामान्य',
    gc19PriorityHigh: 'उच्च',
    gc19PriorityUrgent: 'अत्यावश्यक',
    gc19RecurrenceNone: 'दोहराएं नहीं',
    gc19RecurrenceDaily: 'दैनिक',
    gc19RecurrenceWeekly: 'साप्ताहिक',
    gc19RecurrenceBiweekly: 'हर 2 सप्ताह',
    gc19RecurrenceMonthly: 'मासिक',
    gc19RecurrenceCustomDays: 'कस्टम दिन',
  },

  mr: {
    brandName: 'कृषीसेतू',
    navHome: 'मुख्य पान',
    navFarms: 'माझी शेती',
    navParcels: 'जमीन (७/१२ गट)',
    navPlots: 'पीक प्लॉट',
    ctaAddFarm: '+ नवीन शेत जोडा',
    languageLabel: 'भाषा',
    signOutLabel: 'शेतकरी बदला',
    connectionOnline: 'माहिती सुरक्षित आहे',
    connectionOffline: 'ऑफलाइन — नेटवर्क तपासा',

    signInHeading: 'कृषीसेतूमध्ये आपले स्वागत आहे',
    signInSubheading:
      'शेतकऱ्यांसाठी आपले शेत, ७/१२ गट जमीन आणि पीक प्लॉटचे सोपे नियोजन.',
    farmerNameLabel: 'शेतकऱ्याचे पूर्ण नाव',
    farmerNamePlaceholder: 'उदा. रमेश तुकाराम पाटील',
    mobileNumberLabel: 'मोबाईल नंबर (+91)',
    mobileNumberHint: '+91 ने सुरू होणारा १० अंकी मोबाईल नंबर',
    villageOrFarmGroupLabel: 'गाव किंवा कुटुंबाच्या शेताचे नाव',
    villageOrFarmGroupPlaceholder: 'उदा. पिंपळगाव कृषी कुटुंब',
    roleLabel: 'शेतातील तुमची भूमिका',
    roleFarmOperator: 'मुख्य शेतकरी (दैनंदिन शेती व हिशोब)',
    roleFarmManager: 'शेत व्यवस्थापक / देखरेख',
    roleLandOwner: 'जमीन मालक (फक्त ७/१२ नोंद)',
    startUsingKrishiSetu: 'माझी शेत डायरी उघडा',
    quickFillSampleFarmer: 'नमुना शेतकरी माहिती भरा',

    welcomeGreeting: 'नमस्कार',
    homeTagline:
      'तुमचे शेत, ७/१२ गट जमीन आणि लागवडीचे प्लॉट एकाच सोप्या ठिकाणी सांभाळा.',
    summaryFarms: 'माझी शेते',
    summaryParcels: 'जमीन गट',
    summaryPlots: 'पीक प्लॉट',
    summaryStatus: 'शेताची स्थिती',
    statusReady: 'सक्रिय आणि तयार',
    statusSetupNeeded: 'पहिले शेत जोडण्यासाठी तयार',
    quickActionsHeading: 'जलद कृती',
    actionAddFarm: 'शेत जोडा',
    actionAddFarmDesc: 'तुमच्या गावातील नवीन शेत नोंदवा',
    actionAddParcel: 'जमीन जोडा',
    actionAddParcelDesc: '७/१२ सर्वे किंवा गट नंबरची जमीन जोडा',
    actionAddPlot: 'प्लॉट जोडा',
    actionAddPlotDesc: 'जमिनीचे पिकासाठी प्लॉटमध्ये विभाजन करा',
    myFarmsHeading: 'माझी शेती',
    emptyFarmsTitle: 'अजून कोणतेही शेत जोडलेले नाही',
    emptyFarmsDescription:
      'तुमचे पहिले शेत ३० सेकंदात नोंदवण्यासाठी खालील "शेत जोडा" बटण दाबा.',
    viewDetails: 'उघडा',
    editDetails: 'बदला',
    backToHome: 'मुख्य पानावर जा',
    backToFarm: 'शेतावर परत जा',
    backToParcel: 'जमीन गटावर परत जा',

    createFarmTitle: 'तुमचे शेत जोडा',
    editFarmTitle: 'शेताची माहिती बदला',
    farmNameLabel: 'शेताचे नाव',
    farmNamePlaceholder: 'उदा. सह्याद्री द्राक्ष व कांदा फार्म',
    stateLabel: 'राज्य',
    districtLabel: 'जिल्हा',
    talukaLabel: 'तालुका',
    villageLabel: 'गाव',
    totalAreaHectaresLabel: 'एकूण क्षेत्रफळ (हेक्टरमध्ये)',
    areaAcresHelper: '१ हेक्टर = २.४७ एकर',
    farmNotesLabel: 'ओळख किंवा टीप',
    farmNotesPlaceholder: 'उदा. पालखेड कालवा रस्त्याजवळ',
    farmStatusLabel: 'शेताची स्थिती',
    saveFarmButton: 'शेत जतन करा',
    savingLabel: 'जतन होत आहे...',
    cancelButton: 'रद्द करा',

    landParcelsHeading: 'जमीन गट (७/१२ सर्वे / गट)',
    addLandParcelButton: '+ जमीन गट जोडा',
    emptyParcelsTitle: 'या शेतात अजून कोणतीही जमीन (गट) नोंदवलेली नाही',
    emptyParcelsDescription:
      'लागवडीचे प्लॉट तयार करण्यासाठी प्रथम तुमचा ७/१२ सर्वे किंवा गट नंबर जोडा.',
    createParcelTitle: 'जमीन जोडा (७/१२ गट)',
    editParcelTitle: 'जमीन गटाची माहिती बदला',
    parcelNameLabel: 'जमिनीचे नाव',
    parcelNamePlaceholder: 'उदा. गट १४२ कालव्याकडील वावर',
    surveyGatNumberLabel: '७/१२ सर्वे किंवा गट नंबर',
    surveyGatNumberPlaceholder: 'उदा. 142/A',
    parcelAreaHectaresLabel: 'जमिनीचे क्षेत्रफळ (हेक्टर)',
    parcelInitialModeLabel: 'ही जमीन कशी जतन करायची आहे?',
    parcelModeProvisional: 'शेती कामासाठी तयार (लगेच प्लॉट जोडा)',
    parcelModeDraft: 'कच्चा मसुदा (ड्राफ्ट) म्हणून जतन करा',
    ownershipRelationshipLabel: 'जमीन धारणा प्रकार',
    landownerNameLabel: 'खातेदाराचे नाव',
    relationshipOwner: 'स्वतःची मालकी',
    relationshipCoOwner: 'संयुक्त कुटुंब सह-खातेदार',
    relationshipLeaseholder: 'भाडेपट्टा / कराराची जमीन',
    relationshipBatai: 'वाटेकरी / बटाई शेती',
    relationshipFamily: 'कुटुंब संचालित जमीन',
    grantOperationalAccessLabel:
      'सह-खातेदाराला दैनंदिन शेती व प्लॉट बदलण्याची परवानगी द्या',
    grantFinancialAccessLabel:
      'सह-खातेदाराला विक्री व आर्थिक हिशोब पाहण्याची परवानगी द्या',
    boundarySectionTitle: 'शेताची हद्द (नकाशा)',
    boundarySectionHelp:
      'तुमच्या गावाचे स्थान आणि क्षेत्रफळानुसार शेताची हद्द आपोआप तयार केली आहे.',
    saveParcelButton: 'जमीन गट जतन करा',
    verifyParcelButton: 'नोंद पडताळणी पूर्ण करा',
    markDisputedButton: 'हद्द तपासणीसाठी थांबवा',
    checkMarketplaceEligibilityButton: 'बाजारपेठ व सेंद्रिय पात्रता तपासा',

    plotsHeading: 'लागवडीचे प्लॉट',
    addPlotButton: '+ प्लॉट जोडा',
    emptyPlotsTitle: 'अजून कोणताही लागवड प्लॉट जोडलेला नाही',
    emptyPlotsDescription:
      'वेगवेगळ्या पिकांसाठी आणि पाण्याच्या नियोजनासाठी जमिनीचे प्लॉट पाडा.',
    createPlotTitle: 'नवीन लागवड प्लॉट जोडा',
    editPlotTitle: 'प्लॉटची माहिती बदला',
    plotNameLabel: 'प्लॉटचे नाव',
    plotNamePlaceholder: 'उदा. पश्चिम द्राक्ष ब्लॉक A1',
    selectParentParcelLabel: 'हा प्लॉट कोणत्या जमीन गटामध्ये आहे?',
    plotPositionPresetLabel: 'जमीन गटातील प्लॉटचा भाग निवडा',
    plotPositionWest: 'पश्चिम अर्धा भाग (मधला बांध सामायिक)',
    plotPositionEast: 'पूर्व अर्धा भाग (मधला बांध सामायिक)',
    plotPositionNorth: 'उत्तर पाव भाग',
    plotPositionSouth: 'दक्षिण पाव भाग',
    plotPositionFull: 'संपूर्ण गटाचा एकच प्लॉट',
    plotAreaHectaresLabel: 'प्लॉटचे क्षेत्रफळ (हेक्टर)',
    soilTypeLabel: 'मातीचा प्रकार',
    soilBlackCotton: 'काळी कसदार माती (रेगूर)',
    soilRedLoam: 'तांबडी माती',
    soilAlluvial: 'गाळाची माती (पोयटा)',
    soilLaterite: 'मुरमाड / जांभा माती',
    irrigationLabel: 'पाणी / सिंचनाचा स्रोत',
    irrigationDrip: 'ठिबक सिंचन (Drip)',
    irrigationWell: 'विहीर / बोअरवेल',
    irrigationCanal: 'कालव्याचे पाणी (पाटबंधारे)',
    irrigationRainfed: 'जिरायती / कोरडवाहू',
    plotStatusLabel: 'प्लॉटची स्थिती',
    plotStatusActive: 'लागवडीसाठी तयार',
    plotStatusFallow: 'पडीक / विश्रांती',
    plotStatusDraft: 'कच्चा (ड्राफ्ट) प्लॉट',
    savePlotButton: 'प्लॉट जतन करा',

    unitHectares: 'हेक्टर',
    unitAcres: 'एकर',
    parcelsCountLabel: 'जमीन गट',
    plotsCountLabel: 'प्लॉट',
    surveyLabelShort: 'गट क्र.',
    fieldMapHeading: 'शेत आणि प्लॉट हद्द नकाशा',
    mandatoryFieldsNote: '* चिन्हांकित माहिती भरणे आवश्यक आहे',
    optionalTag: 'ऐच्छिक',

    // WU-P0-33: Crop Cycle & Farm Activity Management
    navCrops: 'पिके व डायरी',
    myCropsHeading: 'माझी पिके आणि शेत डायरी',
    myCropsSubheading:
      'प्रत्येक प्लॉटमधील उभे पीक, पाणी, खत, मजुरी आणि शेती कामांची संपूर्ण नोंद ठेवा.',
    activeCropsCountLabel: 'उभी पिके',
    nearingHarvestCountLabel: 'काढणीला आलेली पिके',
    recentActivitiesCountLabel: 'नोंदवलेली शेती कामे',
    startCropButton: '+ नवीन पीक सुरू करा',
    recordActivityButton: '+ शेती काम नोंदवा',
    viewActivityHistoryButton: 'इतिहास पहा',
    completeCropButton: 'पीक काढणी पूर्ण करा',
    cancelCropButton: 'पीक रद्द करा',
    emptyCropsTitle: 'अजून कोणत्याही प्लॉटवर पीक सुरू केलेले नाही',
    emptyCropsDescription:
      'कोणताही प्लॉट निवडा आणि पेरणीची तारीख, बियाणे वाण व शेती कामे नोंदवण्यासाठी "नवीन पीक सुरू करा" दाबा.',
    emptyActivitiesTitle: 'अजून कोणतेही शेती काम नोंदवलेले नाही',
    emptyActivitiesDescription:
      'पाणी देणे, खत, खुरपणी, फवारणी, मजुरी किंवा काढणीची नोंद करण्यासाठी "शेती काम नोंदवा" दाबा.',

    startCropModalTitle: 'प्लॉटवर नवीन पीक सुरू करा',
    selectFarmLabel: 'शेत निवडा',
    selectPlotLabel: 'लागवड प्लॉट निवडा',
    cropNameLabel: 'पिकाचे नाव',
    cropNamePlaceholder: 'उदा. थॉम्पसन द्राक्ष, लाल कांदा, सोयाबीन',
    cropCategoryLabel: 'पीक प्रकार',
    categoryCerealsMillets: 'तृणधान्ये (गहू, ज्वारी, बाजरी, भात)',
    categoryPulsesOilseeds: 'कडधान्ये व गळीत धान्ये (सोयाबीन, तूर, हरभरा, भुईमूग)',
    categoryFruitsOrchard: 'फळबाग (द्राक्ष, डाळिंब, केळी, आंबा)',
    categoryVegetables: 'भाजीपाला (कांदा, टोमॅटो, मिरची, वांगी)',
    categoryCashCropsSpices: 'नगदी पिके व मसाले (ऊस, कापूस, हळद)',
    categoryFodderOther: 'चारा व इतर पिके',
    varietyOrSeedLabel: 'बियाणे / वाणाचे नाव',
    varietyOrSeedPlaceholder: 'उदा. नाशिक रेड N-53, थॉम्पसन क्लोन 2A',
    seasonLabel: 'हंगाम (सीझन)',
    seasonKharif: 'खरीप हंगाम (पावसाळी)',
    seasonRabi: 'रब्बी हंगाम (हिवाळी)',
    seasonZaid: 'उन्हाळी हंगाम',
    seasonAnnual: 'वार्षिक पीक (पूर्ण वर्ष)',
    seasonPerennial: 'बहुवार्षिक फळबाग',
    seasonOther: 'इतर हंगाम',
    sowingDateLabel: 'पेरणी / लागवडीची तारीख',
    expectedHarvestDateLabel: 'अपेक्षित काढणीची तारीख',
    cropStatusInitialLabel: 'पिकाची स्थिती',
    cropStatusActiveOption: 'शेतात उभे पीक (सक्रिय)',
    cropStatusPlannedOption: 'पुढील पेरणीसाठी नियोजित',
    cropNotesLabel: 'लागवड टीप किंवा अंतर',
    saveCropCycleButton: 'पीक नोंद जतन करा',

    recordActivityModalTitle: 'शेती काम नोंदवा',
    selectCropCycleLabel: 'या प्लॉटवरील पीक निवडा',
    activityTypeLabel: 'शेतात कोणते काम केले?',
    activityDateLabel: 'कामाची तारीख',
    actSowingPlanting: 'पेरणी / लागवड',
    actIrrigation: 'पाणी देणे (सिंचन)',
    actFertilizer: 'खत मात्रा देणे',
    actOrganicManure: 'शेणखत / सेंद्रिय खत',
    actPestControl: 'कीड नियंत्रण (फवारणी)',
    actDiseaseManagement: 'रोग नियंत्रण',
    actWeedControl: 'खुरपणी / तण नियंत्रण',
    actSoilPreparation: 'मशागत / नांगरणी',
    actPruning: 'छाटणी / बागायत काम',
    actLabourActivity: 'मजुरी काम',
    actCropInspection: 'पीक पाहणी',
    actHarvest: 'काढणी / तोडणी',
    actOther: 'इतर शेती काम',

    irrigationMethodLabel: 'सिंचन पद्धत',
    irrMethodDrip: 'ठिबक सिंचन (Drip)',
    irrMethodSprinkler: 'तुषार सिंचन (Sprinkler)',
    irrMethodFlood: 'पाटाने पाणी (Flood)',
    irrMethodRainfed: 'पावसावर आधारित',
    irrMethodOther: 'इतर पद्धत',
    durationHoursLabel: 'वेळ (तास)',
    waterQuantityLabel: 'पाणी / उत्पादन प्रमाण',
    productOrMaterialNameLabel: 'खत / औषध / साहित्याचे नाव',
    productOrMaterialPlaceholder: 'उदा. NPK 19:19:19, गांडूळ खत, निंबोळी अर्क',
    materialSubtypeLabel: 'प्रकार / ग्रेड',
    quantityLabel: 'वापरलेले / काढणी प्रमाण',
    unitLabel: 'परिमाण (किलो, लिटर, गोणी, क्विंटल)',
    applicationMethodLabel: 'देण्याची पद्धत (ठिबक, फवारणी, मातीत)',
    pestOrDiseaseNameLabel: 'आढळलेली कीड किंवा रोग',
    pestOrDiseasePlaceholder: 'उदा. थ्रिप्स, भुरी रोग, खोडकिडा',
    labourCountLabel: 'मजुरांची संख्या',
    costInrLabel: 'खर्च (₹)',
    activityNotesLabel: 'पीक निरीक्षण किंवा टीप',
    attachPhotoLabel: 'शेताचा फोटो जोडा',
    attachPhotoHelp: 'पिकाची स्थिती किंवा कामाचा ऐच्छिक फोटो जोडा.',
    saveActivityButton: 'शेती काम जतन करा',

    timelineHeading: 'पीक काम इतिहास (टाईमलाईन)',
    filterByActivityTypeLabel: 'कामानुसार निवडा',
    filterAllActivitiesOption: 'सर्व शेती कामे',
    filterFromDateLabel: 'पासून तारीख',
    filterToDateLabel: 'पर्यंत तारीख',
    clearFiltersButton: 'फिल्टर काढा',
    photoAttachedBadge: 'फोटो जोडला आहे',
    offlineQueuedBadge: 'ऑफलाइन जतन (सिंक बाकी)',
    syncPendingButton: 'बाकी कामे सिंक करा',

    // WU-P0-34: Harvest & Produce Lot Management
    navProduceLots: 'शेतमाल व साठवणूक',
    harvestSectionHeading: 'पीक काढणी आणि शेतमाल लॉट (Produce Lots)',
    harvestSectionSubheading:
      'काढणी केलेल्या शेतमालाचे प्रमाण नोंदवा, प्रतवारीनुसार (ग्रेड) लॉट तयार करा आणि साठवणुकीचा हिशोब ठेवा.',
    recordHarvestButton: '+ काढणी / उत्पन्न नोंदवा',
    manageProduceButton: 'शेतमाल लॉट पहा',
    createProduceLotButton: '+ नवीन शेतमाल लॉट बनवा',
    viewHarvestHistoryButton: 'काढणी इतिहास',
    totalHarvestRecordsLabel: 'काढणी नोंदी',
    totalHarvestedProduceLabel: 'एकूण काढणी / उत्पन्न',
    assignedToLotsLabel: 'लॉटमध्ये विभागलेला माल',
    availableForLotsLabel: 'लॉटसाठी शिल्लक माल',
    inStorageProduceLabel: 'साठवणुकीत (स्टोरेज)',
    remainingProduceLabel: 'उपलब्ध शिल्लक शेतमाल',

    unitKg: 'किलोग्रॅम (kg)',
    unitGram: 'ग्रॅम (g)',
    unitQuintal: 'क्विंटल (१०० किलो)',
    unitMetricTonne: 'मेट्रिक टन (१००० किलो)',
    unitPiece: 'नग / युनिट',
    unitCrate: 'क्रेट (Crate)',
    unitOther: 'इतर परिमाण',

    harvestTypeLabel: 'काढणीचा प्रकार',
    harvestTypeMain: 'मुख्य काढणी',
    harvestTypePartial: 'आंशिक तोडणी / पहिला हप्ता',
    harvestTypeSubsequent: 'पुढील तोडणी / काढणी',
    harvestMethodLabel: 'काढणीची पद्धत',
    harvestMethodManual: 'मजुरांमार्फत हाताने काढणी',
    harvestMethodMechanized: 'मशीन / हार्वेस्टरने काढणी',
    harvestMethodCombined: 'मजूर आणि मशीन एकत्रित',
    harvestMethodOther: 'इतर पद्धत',

    qualityGradeLabel: 'शेतकरी घोषित प्रतवारी (Quality Grade)',
    gradeAOption: 'ग्रेड A (उत्तम प्रत)',
    gradeBOption: 'ग्रेड B (मध्यम प्रत)',
    gradeCOption: 'ग्रेड C (साधारण / मिश्र)',
    gradeOtherOption: 'इतर प्रत',
    gradeNotGradedOption: 'अजून प्रतवारी नाही',
    selfDeclaredQualityDisclaimer:
      'शेतकरी घोषित प्रतवारी — प्रयोगशाळा (लॅब) प्रमाणित नाही',
    qualityNotesLabel: 'प्रतवारी टीप',
    visualQualityLabel: 'पाहणी निरीक्षण (आकार, रंग, सुकवण)',

    recordHarvestModalTitle: 'पीक काढणी / उत्पन्न नोंदवा',
    editHarvestModalTitle: 'काढणी माहिती बदला',
    harvestDateLabel: 'काढणीची तारीख',
    harvestQuantityLabel: 'काढणी केलेले प्रमाण',
    harvestNotesLabel: 'काढणी टीप',
    harvestNotesPlaceholder: 'उदा. पश्चिम प्लॉटमधील लाल कांद्याची पहिली काढणी',
    saveHarvestButton: 'काढणी नोंद जतन करा',
    harvestSavedNextStepTitle: 'काढणी यशस्वीरित्या जतन झाली',
    harvestSavedNextStepDesc:
      'या काढणी केलेल्या शेतमालातून प्रतवारी आणि साठवणूक माहितीसह शेतमाल लॉट (Produce Lot) आता तयार करायचा का?',
    createProduceLotNowButton: '+ आता शेतमाल लॉट बनवा',
    doneForNowButton: 'आतासाठी पूर्ण',

    produceLotsScreenHeading: 'माझे शेतमाल लॉट आणि साठवणूक (स्टोरेज) साठा',
    produceLotsScreenSubheading:
      'काढणीनंतर तयार केलेले शेतमाल लॉट, प्रतवारी (ग्रेड) आणि कांदा चाळ, वखार किंवा कोल्ड स्टोरेजची माहिती सांभाळा.',
    createProduceLotModalTitle: 'काढणीतून नवीन शेतमाल लॉट तयार करा',
    editProduceLotModalTitle: 'शेतमाल लॉट माहिती बदला',
    updateStorageModalTitle: 'साठवणूक (स्टोरेज) माहिती अद्ययावत करा',
    selectHarvestRecordLabel: 'काढणी नोंद निवडा',
    availableFromHarvestHelper: 'या काढणीतून लॉटसाठी उपलब्ध शिल्लक शेतमाल',
    lotQuantityLabel: 'शेतमाल लॉटचे प्रमाण',
    lotSeparationBasisLabel: 'हा लॉट कशाच्या आधारे वेगळा केला आहे?',
    basisQuality: 'प्रतवारीनुसार (Grade A / B / C)',
    basisSize: 'आकारानुसार (Size)',
    basisStorage: 'साठवणूक ठिकाणानुसार',
    basisPackaging: 'पॅकिंगनुसार (गोणी / क्रेट)',
    basisDestination: 'बाजारपेठ / विक्री नियोजनानुसार',
    basisGeneral: 'सर्वसाधारण / संपूर्ण लॉट',
    storageTypeLabel: 'हा शेतमाल कुठे साठवला आहे?',
    storageFarmStorage: 'शेत गोदाम / कांदा चाळ / शेड',
    storageWarehouse: 'वखार / गोदाम (Warehouse)',
    storageColdStorage: 'कोल्ड स्टोरेज (शीतगृह)',
    storageOther: 'इतर साठवणूक',
    storageNoneYet: 'अजून साठवणुकीत ठेवलेला नाही (ताजी काढणी)',
    storageLocationNameLabel: 'साठवणूक ठिकाण किंवा गोदामाचे नाव',
    storageLocationPlaceholder: 'उदा. पिंपळगाव कांदा चाळ शेड क्र. २',
    storageDateLabel: 'साठवणुकीची तारीख',
    packagingTypeLabel: 'पॅकिंग प्रकार',
    packagingTypePlaceholder: 'उदा. ५० किलो गोणी, २० किलो प्लास्टिक क्रेट',
    bagOrCrateCountLabel: 'गोणी / क्रेटची संख्या',
    storageNotesLabel: 'साठवणूक टीप',
    intendedDestinationLabel: 'नियोजित बाजारपेठ किंवा ठिकाण',
    lotStatusLabel: 'शेतमाल लॉटची स्थिती',
    lotStatusHarvested: 'ताजी काढणी (शेतात)',
    lotStatusStored: 'साठवणुकीत (स्टोरेज)',
    lotStatusClosed: 'लॉट बंद / पूर्ण',
    saveProduceLotButton: 'शेतमाल लॉट जतन करा',
    saveStorageButton: 'साठवणूक माहिती जतन करा',
    updateStorageButton: 'साठवणूक माहिती',
    emptyHarvestsTitle: 'अजून कोणतीही पीक काढणी नोंदवलेली नाही',
    emptyHarvestsDescription:
      'कोणतेही पीक निवडा आणि काढणीचे प्रमाण व लॉट तयार करण्यासाठी "काढणी / उत्पन्न नोंदवा" दाबा.',
    emptyProduceLotsTitle: 'अजून कोणताही शेतमाल लॉट तयार केलेला नाही',
    emptyProduceLotsDescription:
      'प्रतवारी (ग्रेड) आणि कांदा चाळ / कोल्ड स्टोरेजचा हिशोब ठेवण्यासाठी काढणीतून शेतमाल लॉट तयार करा.',
    syncPendingHarvestsButton: 'बाकी काढणी नोंदी सिंक करा',

    // GC-01: Authentication, Switch Farmer, Area Units, Voice Input & PWA
    sendOtpButton: 'मोबाईलवर OTP पाठवा',
    verifyOtpAndSignInButton: 'OTP तपासा आणि शेत डायरी उघडा',
    otpCodeLabel: '६ अंकी पडताळणी OTP',
    otpCodePlaceholder: '६ अंकी OTP टाका',
    resendOtpButton: 'OTP पुन्हा पाठवा',
    resendOtpWaitLabel: 'पुन्हा OTP पाठवण्यासाठी वेळ:',
    changeMobileNumberButton: 'मोबाईल नंबर बदला',
    devModeOtpHintLabel: 'डेव्हलपमेंट टेस्ट OTP',
    logoutButton: 'लॉग आउट (बाहेर पडा)',
    sessionExpiredBanner:
      'तुमचे लॉगिन सत्र संपले आहे. पुढे जाण्यासाठी कृपया मोबाईल OTP ने पुन्हा लॉगिन करा.',

    switchFarmerButton: 'शेतकरी / शेत गट बदला',
    switchFarmerModalTitle: 'शेतकरी किंवा शेत कार्यक्षेत्र (Workspace) बदला',
    switchFarmerModalSubheading:
      'तुमच्या मोबाईल नंबरशी जोडलेले अधिकृत शेत गट, तुमची भूमिका आणि अधिकार पहा.',
    currentWorkspaceBadge: 'सध्याचा सक्रिय शेत गट',
    switchToThisWorkspaceButton: 'हा शेत गट उघडा',
    singleWorkspaceNotice:
      'तुमच्या मोबाईल नंबरशी सध्या १ अधिकृत शेत गट जोडलेला आहे. तुम्ही दुसऱ्या कौटुंबिक किंवा संयुक्त शेताचे काम पाहत असाल तर खाली नवीन अधिकृत शेत गट जोडू शकता.',
    addAnotherWorkspaceButton: '+ दुसरा अधिकृत शेत गट जोडा',
    newWorkspaceNameLabel: 'नवीन शेत गट / कुटुंबाचे नाव',
    createWorkspaceButton: 'नवीन शेत गट तयार करा आणि उघडा',
    permissionsSummaryLabel: 'अधिकार आणि परवानग्या',
    permOperationalFull: 'शेत, प्लॉट, पीक आणि काढणीचे सर्व दैनंदिन अधिकार',
    permPassiveOwnerReadOnly: 'फक्त जमीन मालक ७/१२ नोंद पाहण्याचा अधिकार',

    areaUnitLabel: 'क्षेत्रफळ मोजण्याचे एकक',
    unitHectareOption: 'हेक्टर (ha)',
    unitAcreOption: 'एकर (Acre)',
    unitSqMeterOption: 'चौरस मीटर (sq.m)',
    unitGunthaOption: 'गुंठा (Guntha)',
    convertedHectaresPreviewLabel: 'प्रमाणित नोंद क्षेत्रफळ (हेक्टर)',

    voiceInputButtonLabel: 'बोलून लिहा (Voice)',
    voiceListeningLabel: 'ऐकत आहे... कृपया बोला',
    voiceTranscribingLabel: 'आवाजाचे शब्दात रूपांतर होत आहे...',
    voiceDraftHeading: 'फॉर्ममध्ये भरण्यापूर्वी बोललेला मजकूर तपासा',
    voiceConfirmInsertButton: 'तपासून मजकूर भरा',
    voiceRetryButton: 'पुन्हा बोला',
    voiceCancelButton: 'रद्द करा',
    voicePermissionDeniedError:
      'मायक्रोफोन परवानगी मिळाली नाही. तुम्ही टाईप करू शकता किंवा खालील व्हॉइस मसुदा वापरू शकता.',
    voiceFallbackNotice:
      'बोललेला मजकूर तयार आहे. फॉर्ममध्ये भरण्यापूर्वी तुम्ही यात बदल करू शकता.',

    installAppButton: 'ॲप इन्स्टॉल करा',
    appInstalledBadge: 'ॲप इन्स्टॉल आहे',
    pwaInstallModalTitle: 'तुमच्या मोबाईलवर कृषीसेतू ॲप इन्स्टॉल करा',
    pwaInstallModalStepsIos:
      'iPhone Safari वर: खालील Share बटण दाबा आणि "Add to Home Screen" निवडा.',
    pwaInstallModalStepsAndroid:
      'Android Chrome वर: वरच्या उजव्या कोपऱ्यातील मेनू (⋮) दाबा आणि "Install App" किंवा "Add to Home screen" निवडा.',

    // GC-07: Farmer Marketplace Foundation & Produce Listings
    navMarketplace: 'बाजारपेठ (विक्री)',
    navOrganicCertification: 'सेंद्रिय प्रमाणन',
    navAgriInputs: 'कृषी निविष्ठा',
    navFpoGroups: 'FPO व गट',
    navSubscriptions: 'योजना',
    navDisputes: 'तक्रारी व परतफेड',
    marketplaceHeading: 'शेतकरी बाजारपेठ व शेतीमाल विक्री यादी',
    marketplaceSubheading:
      'तुमच्या शेत व काढणी लॉटच्या विश्वासार्ह नोंदींसह B2B खरेदीदारांसाठी थेट शेतीमाल विक्रीस ठेवा.',
    createListingButton: '+ शेतीमाल विक्रीस ठेवा',
    listForSaleButton: 'विक्रीस ठेवा',
    editListingButton: 'यादी बदला',
    myListingsCountLabel: 'माझ्या याद्या',
    activePublishedCountLabel: 'सक्रिय / प्रकाशित',
    pendingReviewCountLabel: 'तपासणी प्रलंबित',
    draftsCountLabel: 'मसुदे (Drafts)',
    soldOutCountLabel: 'विक्री पूर्ण',
    withdrawnArchivedCountLabel: 'मागे घेतले / संग्रहित',
    totalListedQtyLabel: 'सध्या विक्रीसाठी एकूण',
    filterAllListings: 'सर्व',
    filterPublished: 'प्रकाशित',
    filterPendingReview: 'तपासणीत',
    filterDrafts: 'मसुदे',
    filterPaused: 'थांबवलेले',
    filterSoldOut: 'विक्री पूर्ण',
    filterWithdrawnArchived: 'मागे घेतले / संग्रहित',
    filterRejected: 'दुरुस्ती आवश्यक',
    listingStatusDraft: 'मसुदा (Draft)',
    listingStatusPendingReview: 'तपासणी प्रलंबित',
    listingStatusPublished: 'प्रकाशित (लाइव्ह)',
    listingStatusPaused: 'तात्पुरते थांबवलेले',
    listingStatusSoldOut: 'विक्री पूर्ण',
    listingStatusWithdrawn: 'मागे घेतलेले',
    listingStatusArchived: 'संग्रहित',
    listingStatusRejected: 'दुरुस्ती आवश्यक',
    emptyListingsTitle: 'अजून कोणताही शेतीमाल विक्रीस ठेवलेला नाही',
    emptyListingsDescription:
      'खरेदीदारांसाठी तुमचा शेतीमाल प्रकाशित करण्यासाठी काढणी किंवा साठवणूक केलेला उपज लॉट निवडा.',
    noEligibleLotsTitle: 'विक्रीसाठी पात्र उपज लॉट उपलब्ध नाही',
    noEligibleLotsDescription:
      'बाजारपेठेत शेतीमाल विक्रीस ठेवण्यापूर्वी कृपया काढणी नोंदवा आणि उपज लॉट तयार करा.',
    createListingModalTitle: 'नवीन शेतीमाल विक्री यादी तयार करा',
    editListingModalTitle: 'शेतीमाल विक्री यादी बदला',
    selectProduceLotStepLabel: 'पात्र शेतीमाल लॉट निवडा',
    listingTitleLabel: 'शेतीमालाचे शीर्षक (Title)',
    listingTitlePlaceholder: 'उदा. ताजा नाशिक लाल कांदा — ग्रेड A',
    listingDescriptionLabel: 'शेतीमालाची माहिती व प्रतवारी तपशील',
    listingDescriptionPlaceholder:
      'ताजेपणा, प्रतवारी, पॅकिंग आणि लोडिंगची सोय याबद्दल माहिती लिहा...',
    availableQuantityLabel: 'विक्रीसाठी उपलब्ध प्रमाण',
    listingUnitLabel: 'मोजमापाचे एकक',
    minimumOrderQuantityLabel: 'किमान ऑर्डर प्रमाण (ऐच्छिक)',
    expectedPriceLabel: 'अपेक्षित दर (₹)',
    priceUnitLabel: 'दर प्रति एकक',
    pricingModeLabel: 'दराचा प्रकार',
    pricingModeFixed: 'ठरलेला दर (Fixed)',
    pricingModeNegotiable: 'चर्चेद्वारे दर (Negotiable)',
    availableFromDateLabel: 'उपलब्धता सुरुवातीची तारीख',
    availableUntilDateLabel: 'उपलब्धता शेवटची तारीख (ऐच्छिक)',
    pickupLocationLabel: 'पिकअप ठिकाण (गाव / तालुका / शेत)',
    pickupLocationPlaceholder: 'उदा. पिंपळगाव बसवंत, निफाड, नाशिक',
    deliveryOptionLabel: 'पिकअप / वाहतूक पर्याय',
    deliveryFarmGate: 'शेतावरून थेट पिकअप (Farm Gate)',
    deliveryLocalPossible: 'स्थानिक डिलिव्हरी शक्य',
    deliveryMandiDrop: 'बाजार समिती / केंद्रापर्यंत पोहोचवणे शक्य',
    deliveryBuyerTransport: 'खरेदीदाराची वाहतूक व्यवस्था',
    contactPreferenceLabel: 'खरेदीदार संपर्क पसंती',
    contactPlatformInquiry: 'फक्त प्लॅटफॉर्म चौकशी (मोबाईल नंबर गोपनीय)',
    contactPhoneCallback: 'प्लॅटफॉर्मद्वारे कॉलबॅक विनंती',
    contactWhatsAppCallback: 'व्हॉट्सॲप कॉलबॅक विनंती',
    unitLitre: 'लिटर (L)',
    unitMillilitre: 'मिलिलिटर (mL)',
    pricePerKg: 'प्रति किलोग्रॅम (₹/kg)',
    pricePerQuintal: 'प्रति क्विंटल (₹/क्विंटल)',
    pricePerMetricTonne: 'प्रति मेट्रिक टन (₹/MT)',
    pricePerGram: 'प्रति ग्रॅम (₹/g)',
    pricePerLitre: 'प्रति लिटर (₹/L)',
    pricePerCrate: 'प्रति क्रेट (₹/क्रेट)',
    pricePerPiece: 'प्रति नग / पीस',
    pricePerLot: 'संपूर्ण लॉटसाठी दर',
    priceOther: 'इतर दर एकक',
    numericConfirmationText:
      'मी विक्रीचे प्रमाण, एकक आणि अपेक्षित दर (₹) तपासून खात्री केली आहे.',
    voiceConfirmationWarning:
      'व्हॉइसद्वारे भरलेला मजकूर आहे. पाठवण्यापूर्वी कृपया सर्व मजकूर नीट तपासा.',
    voiceConfirmedCheckText:
      'मी व्हॉइसद्वारे भरलेला मजकूर वाचून खात्री केली आहे.',
    saveAsDraftButton: 'मसुदा जतन करा',
    saveOfflineDraftButton: 'ऑफलाइन मसुदा जतन करा',
    submitForReviewButton: 'तपासणीसाठी पाठवा',
    publishDirectlyButton: 'विक्रीसाठी प्रकाशित करा',
    pauseListingButton: 'थांबवा (Pause)',
    resumeListingButton: 'पुन्हा सुरू करा',
    markSoldOutButton: 'विक्री पूर्ण नोंदवा',
    withdrawListingButton: 'मागे घ्या',
    archiveListingButton: 'संग्रहित करा',
    deleteDraftButton: 'मसुदा हटवा',
    returnToDraftButton: 'मसुद्यात परत घ्या',
    approveListingButton: 'मंजूर व प्रकाशित करा',
    rejectListingButton: 'नाकारा (Reject)',
    moderationQueueBanner:
      'खरेदीदारांना विश्वासार्ह माहिती मिळावी म्हणून प्रकाशित होण्यापूर्वी यादीची तपासणी केली जाते.',
    rejectionReasonLabel: 'नाकारण्याचे कारण (शेतकऱ्यास दिसेल)',
    offlineDraftsHeading: 'ऑफलाइन जतन केलेले विक्री मसुदे',
    syncOfflineDraftButton: 'आता सिंक करा',
    discardOfflineDraftButton: 'काढून टाका',
    remainingInLotLabel: 'लॉटमध्ये शिल्लक',
    reusedLotPhotosLabel: 'लॉट व काढणीचे विद्यमान फोटो (पुन्हा वापरलेले)',
    uploadProduceMediaLabel: 'शेतीमालाचे फोटो किंवा MP4 व्हिडिओ जोडा (कमाल 20 MB)',
    traceabilitySummaryLabel: 'प्रमाणित शेत व काढणी तपशील',
    signInAsFarmerTab: 'शेतकरी',
    signInAsBuyerTab: 'खरेदीदार',
    buyerRegistrationHeading: 'खरेदीदार नोंदणी व लॉगिन',
    buyerRegistrationSubtitle:
      'थेट शेतकऱ्यांचा प्रकाशित शेतमाल शोधा आणि सुरक्षित चौकशी पाठवा.',
    buyerNavHome: 'होम',
    buyerNavSearch: 'शोधा',
    buyerNavSaved: 'जतन केलेले',
    buyerNavEnquiries: 'चौकशा',
    buyerNavProfile: 'प्रोफाइल',
    switchToBuyerModeButton: 'खरेदीदार मोडवर जा',
    switchToFarmerModeButton: 'शेतकरी मोडवर जा',
    buyerHomeHeading: 'कृषीसेतू शेतमाल बाजारपेठ',
    buyerHomeSubtitle: 'शेतकऱ्यांकडून थेट ताजा आणि खात्रीशीर शेतमाल खरेदी करा.',
    buyerSearchPlaceholder: 'पीक, वाण, जिल्हा किंवा गाव शोधा...',
    buyerCategoriesHeading: 'वर्गवारीनुसार शेतमाल पहा',
    buyerRecentlyPublishedHeading: 'नुकताच प्रकाशित शेतमाल',
    buyerNearLocationHeading: 'तुमच्या भागाजवळ उपलब्ध',
    buyerVerifiedListingsHeading: 'पडताळणी केलेली उत्पादने',
    buyerNoListingsTitle: 'सध्या कोणताही प्रकाशित शेतमाल उपलब्ध नाही',
    buyerNoListingsHint:
      'येथे फक्त शेतकऱ्यांनी प्रकाशित केलेला खरा शेतमाल दिसतो. फिल्टर बदला किंवा नंतर पुन्हा पहा.',
    catVegetables: 'भाजीपाला',
    catFruits: 'फळे',
    catGrainsCereals: 'धान्य',
    catPulses: 'कडधान्ये',
    catSpices: 'मसाले',
    catOilseeds: 'तेलबिया',
    catOrganicProduce: 'सेंद्रिय शेतमाल',
    catOtherProduce: 'इतर शेतमाल',
    buyerTypeIndividual: 'वैयक्तिक खरेदीदार',
    buyerTypeRetailer: 'किरकोळ विक्रेता (रिटेलर)',
    buyerTypeWholesaler: 'घाऊक विक्रेता (होलसेलर)',
    buyerTypeFoodProcessor: 'अन्न प्रक्रिया उद्योग',
    buyerTypeExporter: 'निर्यातदार (एक्सपोर्टर)',
    buyerTypeRestaurantHotel: 'हॉटेल / रेस्टॉरंट',
    buyerTypeInstitutional: 'संस्थात्मक खरेदीदार',
    buyerTypeOther: 'इतर',
    buyerFullNameLabel: 'पूर्ण नाव',
    buyerEmailOptionalLabel: 'ईमेल पत्ता (ऐच्छिक)',
    buyerTypeLabel: 'खरेदीदार प्रकार',
    buyerBusinessNameOptionalLabel: 'व्यवसाय / संस्थेचे नाव (ऐच्छिक)',
    buyerGstinOptionalLabel: 'GSTIN / नोंदणी क्रमांक (ऐच्छिक)',
    buyerStateLabel: 'राज्य',
    buyerDistrictLabel: 'जिल्हा',
    buyerTalukaCityLabel: 'तालुका / शहर',
    buyerPreferredCategoriesLabel: 'आवडते शेतमाल प्रकार',
    buyerPreferredRegionsLabel: 'पसंतीचे खरेदी जिल्हे / भाग',
    createBuyerProfileButton: 'खरेदीदार प्रोफाइल तयार करा',
    addAnotherBuyerProfileButton: '+ नवीन खरेदीदार प्रोफाइल जोडा',
    editBuyerProfileButton: 'प्रोफाइल बदला',
    deactivateBuyerProfileButton: 'प्रोफाइल निष्क्रिय करा',
    setDefaultProfileButton: 'हे प्रोफाइल वापरा',
    verifiedListingBadge: 'पडताळणी केलेले',
    farmerDeclaredBadge: 'शेतकरी घोषित',
    saveListingButton: 'जतन करा',
    savedListingButton: 'जतन केले',
    removeSavedButton: 'काढा',
    submitEnquiryButton: 'शेतकऱ्याला चौकशी पाठवा',
    requestedQuantityLabel: 'आवश्यक प्रमाण',
    buyerExpectedPriceLabel: 'तुमचा अपेक्षित दर (₹)',
    requestQuotationOnlyLabel: 'शेतकऱ्याकडून दरपत्रक (कोटेशन) मागवा',
    buyerMessageLabel: 'संदेश / गरजेचा तपशील',
    preferredContactMethodLabel: 'पसंतीचे संपर्क माध्यम',
    shareBuyerContactConsentLabel:
      'संपर्कासाठी माझा मोबाईल नंबर / ईमेल या शेतकऱ्यासोबत शेअर करा',
    shareFarmerContactConsentLabel:
      'थेट कॉलसाठी माझा मोबाईल नंबर या खरेदीदारासोबत शेअर करा',
    contactHiddenUntilConsentNote:
      'स्पष्ट संमतीशिवाय वैयक्तिक मोबाईल नंबर गुप्त ठेवले जातात.',
    enquiryStatusSubmitted: 'पाठवली',
    enquiryStatusViewed: 'शेतकऱ्याने पाहिली',
    enquiryStatusResponded: 'उत्तर आले',
    enquiryStatusDeclined: 'नाकारली',
    enquiryStatusCancelled: 'रद्द केली',
    myEnquiriesHeading: 'माझ्या शेतमाल चौकशा',
    myEnquiriesEmpty:
      'तुम्ही अद्याप कोणतीही चौकशी पाठवलेली नाही. कोणत्याही प्रकाशित शेतमालावर जाऊन चौकशी पाठवा.',
    cancelEnquiryButton: 'चौकशी रद्द करा',
    savedListingsHeading: 'जतन केलेला शेतमाल',
    savedListingsEmpty:
      'सध्या कोणताही शेतमाल जतन केलेला नाही. आवडत्या यादीसाठी जतन करा दाबा.',
    listingUnavailableSoldOut: 'विक्री पूर्ण — आता उपलब्ध नाही',
    listingUnavailableWithdrawn: 'शेतकऱ्याने मागे घेतले',
    listingUnavailablePaused: 'तात्पुरते थांबवलेले',
    listingUnavailableRemoved: 'उपलब्ध नाही',
    incomingEnquiriesTab: 'आलेल्या चौकशा',
    myListingsTab: 'माझ्या याद्या',
    incomingEnquiriesHeading: 'तुमच्या शेतमालासाठी खरेदीदार चौकशा',
    incomingEnquiriesEmpty:
      'अद्याप कोणतीही खरेदीदार चौकशी आलेली नाही. प्रकाशित शेतमालावर खरेदीदार येथे संपर्क करू शकतात.',
    respondToEnquiryButton: 'उत्तर / दर पाठवा',
    declineEnquiryButton: 'चौकशी नाकारा',
    quotedPriceOptionalLabel: 'तुमचा दर ₹ मध्ये (ऐच्छिक)',
    farmerReplyMessageLabel: 'खरेदीदाराला उत्तर लिहा',
    declineReasonLabel: 'नाकारण्याचे कारण',
    notificationsHeading: 'सूचना',
    notificationsEmpty: 'सध्या कोणत्याही सूचना नाहीत.',
    markAllReadButton: 'सर्व वाचले करा',
    sortNewestLabel: 'नवीन प्रथम',
    sortPriceAscLabel: 'दर: कमी ते जास्त',
    sortPriceDescLabel: 'दर: जास्त ते कमी',
    sortQtyDescLabel: 'जास्त प्रमाण',
    sortNearestLabel: 'माझ्या जवळचे',
    verifiedOnlyFilterLabel: 'फक्त पडताळणी केलेले',

    // GC-09: RFQ, Quotations, Negotiation & Order Management
    buyerNavOrders: 'कोटेशन व ऑर्डर',
    farmerCommerceTab: 'कोटेशन व ऑर्डर',
    requestQuotationButton: 'कोटेशन मागा (RFQ)',
    rfqModalTitle: 'कोटेशन विनंती (RFQ) पाठवा',
    rfqModalSubtitle:
      'शेतकऱ्याला लागणारे प्रमाण आणि अपेक्षित दर पाठवा. कोटेशन स्वीकारेपर्यंत कोणताही माल आरक्षित केला जात नाही.',
    rfqRequiredQtyLabel: 'आवश्यक प्रमाण',
    rfqTargetPriceLabel: 'अपेक्षित दर ₹ मध्ये (ऐच्छिक)',
    rfqDeliveryTermsLabel: 'डिलिव्हरी / पिकअप अटी',
    rfqPreferredDateLabel: 'पसंतीची पिकअप / डिलिव्हरी तारीख',
    rfqValidUntilLabel: 'विनंती वैधता तारीख',
    rfqNotesLabel: 'व्यावसायिक टीप / दर्जा अपेक्षा',
    rfqSubmitButton: 'शेतकऱ्याला RFQ पाठवा',
    rfqNoReservationNote: 'RFQ पाठवल्याने शेतमालाचा साठा आरक्षित होत नाही.',
    deliveryTermFarmPickup: 'शेतातून पिकअप',
    deliveryTermFarmerDelivery: 'शेतकऱ्याकडून डिलिव्हरी',
    deliveryTermBuyerPickup: 'खरेदीदाराकडून पिकअप',
    deliveryTermMutual: 'परस्पर संमतीने',
    commerceMyRfqsTab: 'माझे RFQ',
    commerceIncomingRfqsTab: 'आलेले RFQ',
    commerceQuotationsTab: 'कोटेशन व वाटाघाटी',
    commerceOrdersTab: 'ऑर्डर्स',
    sendQuotationButton: 'कोटेशन पाठवा',
    reviseQuotationButton: 'कोटेशन सुधारा',
    withdrawQuotationButton: 'कोटेशन मागे घ्या',
    acceptQuotationButton: 'स्वीकारा व ऑर्डर करा',
    rejectQuotationButton: 'कोटेशन नाकारा',
    counterofferButton: 'काउंटर-ऑफर पाठवा',
    quotationVersionHistoryTitle: 'वाटाघाटी व आवृत्ती इतिहास',
    quotationUnitPriceLabel: 'दिलेला दर (₹)',
    quotationDeliveryChargesLabel: 'डिलिव्हरी / हाताळणी खर्च (₹)',
    quotationExplicitChargesLabel: 'इतर स्पष्ट खर्च (₹, ऐच्छिक)',
    quotationExplicitChargesNoteLabel: 'इतर खर्चाचे वर्णन (ऐच्छिक)',
    quotationTotalValueLabel: 'एकूण कोटेशन रक्कम',
    quotationValidityLabel: 'कोटेशन वैधता तारीख',
    quotationRemarksLabel: 'व्यावसायिक टीप',
    voiceConfirmCheckboxLabel:
      'मी बोलून नोंदवलेल्या वरील अटी व टीप तपासल्या आहेत आणि त्यास संमती देतो.',
    confirmOrderButton: 'ऑर्डर निश्चित करा',
    rejectOrderButton: 'ऑर्डर नाकारा',
    advanceOrderStatusButton: 'ऑर्डर टप्पा पुढे न्या',
    requestOrderCancelButton: 'रद्द करण्याची विनंती करा',
    cancelOrderButton: 'ऑर्डर रद्द करा व साठा मोकळा करा',
    approveCancelRequestButton: 'रद्द विनंती मंजूर करा',
    rejectCancelRequestButton: 'रद्द विनंती नाकारा',
    raiseDisputeButton: 'तक्रार / वाद नोंदवा',
    archiveOrderButton: 'सक्रिय यादीतून लपवा (आर्काइव्ह)',
    orderTraceabilityHeading: 'पडताळणी केलेली शेत-ते-ऑर्डर ट्रेसेबिलिटी',
    orderAuditTimelineHeading: 'अपरिवर्तनीय ऑर्डर स्थिती इतिहास',
    inventoryBreakdownHeading: 'शेतमाल लॉट साठा ताळमेळ',
    inventoryHarvestedTotal: 'यादीतील / एकूण साठा',
    inventoryReserved: 'आरक्षित (प्रलंबित)',
    inventoryConfirmed: 'निश्चित ऑर्डर',
    inventoryFulfilled: 'पूर्ण वितरण',
    inventoryAvailableNow: 'सध्या उपलब्ध',
    orderStatusPendingConfirm: 'शेतकरी संमतीची प्रतीक्षा',
    orderStatusConfirmed: 'निश्चित ऑर्डर',
    orderStatusProcessing: 'तयारी / पॅकिंग',
    orderStatusReadyForPickup: 'पिकअपसाठी तयार',
    orderStatusDispatched: 'पाठवले आहे',
    orderStatusDelivered: 'पोहोचले आहे',
    orderStatusCompleted: 'पूर्ण झाले',
    orderStatusCancelled: 'रद्द झाले',
    orderStatusRejected: 'नाकारले',
    orderStatusExpired: 'मुदत संपली',
    rfqStatusDraft: 'मसुदा',
    rfqStatusOpen: 'खुले',
    rfqStatusQuoted: 'कोटेशन आले',
    rfqStatusUnderNegotiation: 'वाटाघाटी सुरू',
    rfqStatusAccepted: 'स्वीकृत',
    rfqStatusRejected: 'नाकारले',
    rfqStatusCancelled: 'रद्द',
    rfqStatusExpired: 'मुदत संपली',
    qtnStatusDraft: 'मसुदा',
    qtnStatusSent: 'पाठवले',
    qtnStatusCountered: 'काउंटर-ऑफर',
    qtnStatusAccepted: 'स्वीकृत',
    qtnStatusRejected: 'नाकारले',
    qtnStatusExpired: 'मुदत संपली',
    qtnStatusWithdrawn: 'मागे घेतले',
    orderSearchPlaceholder: 'ऑर्डर क्रमांक (ORD-...) किंवा पीक शोधा',
    noRfqsEmpty: 'अद्याप कोणताही RFQ नाही.',
    noQuotationsEmpty: 'अद्याप कोणतेही कोटेशन किंवा वाटाघाटी नाहीत.',
    noOrdersEmpty: 'या फिल्टरमध्ये कोणतीही ऑर्डर नाही.',
    offlineCommerceNotice:
      'ऑर्डर निश्चिती व साठा आरक्षणासाठी इंटरनेट कनेक्शन आवश्यक आहे.',
    financeTabLabel: 'उत्पन्न आणि सेटलमेंट',
    buyerPaymentsAndRefundsTab: 'पेमेंट आणि परतावा',
    farmerEarningsTitle: 'शेतकरी उत्पन्न आणि सेटलमेंट',
    farmerEarningsSubtitle:
      'विक्री रक्कम, मार्केटप्लेस कमिशन कपात, सत्यापित बँक/UPI खाती आणि सेटलमेंट तपशील पहा.',
    totalSalesLabel: 'एकूण विक्री',
    pendingPaymentsLabel: 'प्रलंबित पेमेंट',
    confirmedReceivablesLabel: 'निश्चित पेमेंट',
    commissionDeductionsLabel: 'कमिशन कपात',
    netPayableLabel: 'निव्वळ देय रक्कम',
    settledTotalLabel: 'एकूण सेटल रक्कम',
    orderPayablesTitle: 'ऑर्डरनिहाय देय रक्कम व पात्रता',
    payoutAccountsTitle: 'बँक आणि UPI पेआउट खाती',
    addPayoutAccountButton: '+ बँक / UPI खाते जोडा',
    maskedPayoutPrivacyNote:
      'खाते क्रमांक आणि UPI ID एनक्रिप्टेड स्वरूपात सुरक्षित असून फक्त मास्क करून दाखवले जातात.',
    settlementHistoryTitle: 'सेटलमेंट विवरणपत्रे',
    buyerPaymentsTitle: 'खरेदीदार पेमेंट आणि परतावा',
    buyerPaymentsSubtitle:
      'निश्चित ऑर्डरसाठी UPI, बँक ट्रान्सफर किंवा गेटवे पेमेंट सुरू करा आणि परताव्याची स्थिती पहा.',
    committedOrdersLabel: 'एकूण ऑर्डर मूल्य',
    paidTotalLabel: 'निश्चित भरलेले',
    outstandingObligationsLabel: 'थकीत रक्कम',
    refundedTotalLabel: 'एकूण परतावा',
    initiatePaymentButton: 'पेमेंट सुरू करा',
    paymentHistoryTitle: 'पेमेंट इतिहास',
    refundStatusTitle: 'परतावा विनंत्या आणि रिव्हर्सल',
    requestRefundButton: 'परतावा विनंती करा',
    sandboxPaymentNotice:
      'सँडबॉक्स व मॅन्युअल पेमेंट संदर्भ सत्यापित होईपर्यंत अपुष्ट स्थितीत राहतात.',
    adminFinanceTitle: 'वित्तीय प्रशासन कन्सोल',
    commissionPoliciesTitle: 'कमिशन धोरणे',
    createPolicyButton: '+ नवीन कमिशन धोरण',
    reconciliationTitle: 'पेमेंट ताळमेळ',
    settlementBatchesTitle: 'सेटलमेंट बॅचेस',
    failedSettlementsLabel: 'अयशस्वी सेटलमेंट',
    pendingRefundsLabel: 'प्रलंबित परतावे',
    noPayablesEmpty: 'अद्याप कोणतीही देय रक्कम तयार झालेली नाही.',
    noSettlementsEmpty: 'अद्याप कोणतीही सेटलमेंट बॅच नाही.',
    noPaymentsEmpty: 'अद्याप कोणतेही पेमेंट सुरू केलेले नाही.',
    noRefundsEmpty: 'अद्याप कोणतीही परतावा विनंती नाही.',
    logisticsTabLabel: 'वाहतूक आणि डिलिव्हरी',
    buyerDeliveriesTabLabel: 'डिलिव्हरी आणि शिपमेंट',
    signInAsTransporterTab: 'वाहतूकदार',
    transporterRegistrationHeading: 'वाहतूकदार पोर्टल लॉगिन',
    transporterRegistrationSubtitle:
      'वाहने, पिकअप, वाहतूक स्थिती आणि डिलिव्हरी पुरावा व्यवस्थापित करण्यासाठी वाहतूकदार म्हणून नोंदणी किंवा लॉगिन करा.',
    transporterPortalTitle: 'कृषीसेतू वाहतूकदार पोर्टल',
    transporterNameLabel: 'वाहतूकदार / कंपनीचे नाव',
    transporterEntityTypeLabel: 'खाते प्रकार',
    operatingRegionsLabel: 'कार्यक्षेत्र (स्वल्पविरामाने वेगळे करा)',
    vehicleFleetTitle: 'नोंदणीकृत वाहने आणि चालक',
    addVehicleButton: '+ वाहन जोडा',
    farmerLogisticsTitle: 'शेतमाल पाठवणी आणि वाहतूक',
    farmerLogisticsSubtitle:
      'निश्चित ऑर्डरसाठी शिपमेंट नियोजित करा, सत्यापित वाहतूकदार नेमा, पिकअप सुपूर्दगी निश्चित करा आणि डिलिव्हरी ट्रॅक करा.',
    buyerLogisticsTitle: 'डिलिव्हरी आणि पूर्तता पुरावा',
    buyerLogisticsSubtitle:
      'येणाऱ्या शिपमेंटचा मागोवा घ्या, चालक तपशील आणि डिलिव्हरी फोटो पहा आणि स्वीकारलेल्या शेतमालाची खात्री करा.',
    adminLogisticsTitle: 'वाहतूक प्रशासन कन्सोल',
    createShipmentButton: '+ शिपमेंट तयार करा',
    assignTransporterButton: 'वाहतूकदार नेमा',
    schedulePickupButton: 'पिकअप वेळ निश्चित करा',
    markReadyForPickupButton: 'पिकअपसाठी तयार नोंदवा',
    acceptPickupButton: 'पिकअप स्वीकारा',
    confirmPickupHandoverButton: 'पिकअप सुपूर्दगी निश्चित करा',
    updateTransitStatusButton: 'वाहतूक स्थिती अपडेट करा',
    submitDeliveryProofButton: 'डिलिव्हरी पुरावा सादर करा',
    confirmDeliveryAcceptanceButton: 'डिलिव्हरी प्राप्ती निश्चित करा',
    uploadProofMediaButton: 'पुरावा फोटो / PDF अपलोड करा',
    raiseExceptionButton: 'डिलिव्हरी तक्रार नोंदवा',
    syncOfflineLogisticsButton: 'ऑफलाइन अपडेट सिंक करा',
    locationConsentLabel:
      'मी या वाहतूक अपडेटसाठी ऐच्छिक GPS स्थान सामायिक करण्यास संमती देतो/देते',
    transportChargesTitle: 'वाहतूक शुल्क (मार्केटप्लेस कमिशनपासून स्वतंत्र)',
    orderReconciliationTitle: 'ऑर्डर प्रमाण ताळमेळ',
    noShipmentsEmpty: 'अद्याप कोणतेही शिपमेंट नोंदवलेले नाही.',
    ordersAwaitingPlanningTitle: 'पाठवणी नियोजनासाठी प्रलंबित निश्चित ऑर्डर',
    archiveViewButton: 'पूर्ण दृश्य आर्काइव्ह करा',
    upiIntentOptionLabel: 'UPI ॲप इंटेंट (GPay / PhonePe / BHIM)',
    upiQrOptionLabel: 'UPI डायनॅमिक QR कोड',
    netBankingOptionLabel: 'नेट बँकिंग (Razorpay)',
    cardPaymentOptionLabel: 'डेबिट / क्रेडिट कार्ड (Razorpay)',
    paymentPendingWebhookNotice:
      'पेमेंट गेटवे वेबहुकद्वारे खात्री होईपर्यंत पेमेंट प्रलंबित राहते. केवळ ब्राउझर रीडायरेक्टवर पेमेंट पूर्ण मानले जात नाही.',
    retryPaymentButton: 'पुन्हा पेमेंट करा',
    downloadReceiptButton: 'पावती',
    downloadStatementButton: 'स्टेटमेंट डाउनलोड करा',
    verifyAccountViaBankButton: 'बँक / UPI द्वारे पडताळणी करा',
    payoutVerificationConsentLabel:
      'मी बँकिंग प्रदात्याद्वारे माझ्या बँक खाते / UPI लाभार्थी नावाच्या पडताळणीसाठी संमती देतो/देते.',
    activationGatesTitle: 'गेटवे आणि पेआउट सक्रियण नियंत्रणे',
    paymentLiveGateLabel: 'लाइव्ह पेमेंट संकलन',
    payoutLiveGateLabel: 'लाइव्ह शेतकरी बँक पेआउट',
    runReconciliationButton: 'ताळमेळ बॅच चालवा',
    reconciliationExceptionsTitle: 'तफावत आणि मॅन्युअल तपासणी रांग',
    executeBankPayoutButton: 'पेआउट पाठवा (IMPS/NEFT)',
    submitProviderRefundButton: 'गेटवे परतावा पाठवा',
    providerFeesLabel: 'गेटवे शुल्क आणि कर',
    bankChargesLabel: 'पेआउट बँक शुल्क',
    suspiciousAlertsLabel: 'वेबहुक / तफावत सूचना',
    financeRefreshButton: 'रीफ्रेश करा',
    financeCloseButton: 'बंद करा',
    financeCancelButton: 'रद्द करा',
    cancelPaymentButton: 'पेमेंट रद्द करा',
    confirmSandboxPaymentButton: 'सँडबॉक्स संदर्भ निश्चित करा',
    archivePayoutAccountButton: 'खाते निष्क्रिय करा',
    archivePolicyButton: 'धोरण आर्काइव्ह करा',
    reactivatePolicyButton: 'धोरण पुन्हा सक्रिय करा',
    payoutMethodLabel: 'पेआउट माध्यम',
    accountHolderNameLabel: 'खातेदाराचे नाव',
    bankNameLabel: 'बँकेचे नाव',
    ifscCodeLabel: 'IFSC कोड',
    accountNumberLabel: 'खाते क्रमांक',
    upiIdLabel: 'UPI आयडी',
    savePayoutAccountButton: 'पेआउट खाते जतन करा',
    ordersAndObligationsTitle: 'ऑर्डर आणि पेमेंट दायित्वे',
    paymentMethodLabel: 'पेमेंट माध्यम',
    paymentStageLabel: 'पेमेंट टप्पा',
    amountInrLabel: 'रक्कम (₹)',
    submitPaymentButton: 'पेमेंट सुरू करा',
    refundTypeLabel: 'परतावा प्रकार',
    refundReasonLabel: 'कारण',
    submitRefundButton: 'परतावा विनंती पाठवा',
    farmerRefundsTitle: 'ऑर्डर परतावा आणि समायोजन स्थिती',
    payoutVerificationQueueTitle: 'पेआउट खाते पडताळणी',
    refundGovernanceTitle: 'परतावा प्रशासन',
    confirmedPaymentsLabel: 'निश्चित पेमेंट',
    commissionRevenueLabel: 'कमिशन उत्पन्न',
    outstandingPayablesLabel: 'प्रलंबित शेतकरी देय',
    verifyButton: 'पडताळणी करा',
    rejectButton: 'नाकारा',
    approveButton: 'मंजूर करा',
    resolveButton: 'निराकरण करा',
    escalateButton: 'पुढे पाठवा',
    markReconciledButton: 'ताळमेळ पूर्ण नोंदवा',
    createSettlementBatchButton: 'सेटलमेंट बॅच तयार करा',
    markCompletedButton: 'पूर्ण नोंदवा',
    retryButton: 'पुन्हा प्रयत्न करा',
    completeReversalButton: 'परतावा पूर्ण करा',
    noPayoutAccountsEmpty:
      'अद्याप कोणतेही पडताळलेले बँक किंवा UPI पेआउट खाते जोडलेले नाही. सेटलमेंट मिळवण्यासाठी खाते जोडा.',
    noPayableOrdersEmpty:
      'पेमेंटसाठी सध्या कोणतीही सक्रिय ऑर्डर उपलब्ध नाही. प्रथम मंजूर कोटेशनमधून ऑर्डर निश्चित करा.',
    noCommissionPoliciesEmpty:
      'अद्याप कोणतेही कमिशन धोरण तयार केलेले नाही. भविष्यातील ऑर्डरसाठी धोरण जोडा.',
    noReconciliationPaymentsEmpty: 'ताळमेळासाठी कोणतेही पेमेंट प्रलंबित नाही.',
    noAdminPayoutAccountsEmpty: 'पडताळणीसाठी अद्याप कोणतेही शेतकरी पेआउट खाते आलेले नाही.',
    immutableLedgerNotice:
      'पूर्ण झालेले पेमेंट, कमिशन, सेटलमेंट आणि परतावे हे अपरिवर्तनीय आर्थिक नोंदी आहेत व त्या कधीही हटवल्या जात नाहीत.',
    navNotifications: 'सूचना व स्मरणपत्रे',
    gc19Title: 'शेतकरी सूचना व स्मार्ट स्मरणपत्रे',
    gc19Subtitle:
      'सिंचन, शेती कामे, कापणी तयारी, बाजार चौकशी, ऑर्डर आणि पेमेंटची वेळेवर माहिती मिळवा.',
    gc19TabNotifications: 'सूचना',
    gc19TabReminders: 'स्मरणपत्रे व दिनदर्शिका',
    gc19TabPreferences: 'सूचना सेटिंग्ज',
    gc19OpenNotificationCentre: 'सूचना व स्मरणपत्र केंद्र उघडा',
    gc19SearchPlaceholder: 'सूचना, ऑर्डर किंवा पीक स्मरणपत्रे शोधा...',
    gc19FilterAll: 'सर्व',
    gc19FilterUnread: 'न वाचलेल्या',
    gc19FilterOverdue: 'मुदत उलटलेली',
    gc19FilterToday: 'आज',
    gc19FilterUpcoming: 'सक्रिय',
    gc19FilterCompleted: 'पूर्ण',
    gc19MarkRead: 'वाचलेले नोंदवा',
    gc19MarkAllRead: 'सर्व वाचलेले नोंदवा',
    gc19UnreadCountLabel: 'न वाचलेल्या',
    gc19OverdueAlertBanner: 'मुदत उलटलेली शेती स्मरणपत्रे तपासा',
    gc19EmptyNotifications:
      'या फिल्टरसाठी अद्याप कोणतीही सूचना नाही. पीक, बाजार, ऑर्डर आणि स्मरणपत्र सूचना येथे आपोआप दिसतील.',
    gc19EmptyReminders:
      'अद्याप कोणतेही स्मरणपत्र तयार केलेले नाही. सिंचन, खत, कीड तपासणी किंवा कापणीसाठी स्मरणपत्र तयार करा.',
    gc19LoadingLabel: 'सूचना आणि स्मरणपत्रे लोड होत आहेत...',
    gc19RetryLoadLabel: 'पुन्हा प्रयत्न करा',
    gc19AddReminderButton: '+ स्मरणपत्र जोडा',
    gc19EditReminderTitle: 'शेती स्मरणपत्र संपादित करा',
    gc19CreateReminderTitle: 'नवीन शेती स्मरणपत्र',
    gc19ReminderTitleLabel: 'स्मरणपत्र शीर्षक',
    gc19ReminderTitlePlaceholder: 'उदा. प्लॉट A मध्ये ठिबक सिंचन तपासणी',
    gc19ReminderNotesLabel: 'नोंदी (ऐच्छिक)',
    gc19ReminderNotesPlaceholder: 'प्रमाण, व्हॉल्व क्रमांक किंवा तपासणी सूचना लिहा',
    gc19ReminderCategoryLabel: 'श्रेणी',
    gc19ReminderPriorityLabel: 'प्राधान्य',
    gc19ReminderDateTimeLabel: 'तारीख व वेळ',
    gc19ReminderTimezoneLabel: 'वेळ क्षेत्र',
    gc19ReminderRecurrenceLabel: 'पुनरावृत्ती',
    gc19ReminderCustomDaysLabel: 'दर किती दिवसांनी पुन्हा',
    gc19ReminderFarmLabel: 'शेत (ऐच्छिक)',
    gc19ReminderPlotLabel: 'प्लॉट (ऐच्छिक)',
    gc19ReminderCropCycleLabel: 'पीक चक्र (ऐच्छिक)',
    gc19ReminderOptionalNone: 'काहीही निवडलेले नाही',
    gc19SaveReminderButton: 'स्मरणपत्र जतन करा',
    gc19CancelButton: 'रद्द करा',
    gc19Snooze1HourButton: '1 तास पुढे ढकला',
    gc19SnoozeTomorrowButton: 'उद्या ढकला',
    gc19MarkCompleteButton: 'पूर्ण करा',
    gc19EditButton: 'बदला',
    gc19DeleteButton: 'हटवा',
    gc19QuotaUsageLabel: 'सक्रिय स्मरणपत्र मर्यादा',
    gc19QuotaLimitReachedNotice:
      'तुमच्या सध्याच्या प्लॅनची सक्रिय स्मरणपत्र मर्यादा पूर्ण झाली आहे. नवीन जोडण्यासाठी जुने स्मरणपत्र पूर्ण करा किंवा हटवा.',
    gc19SyncStatusServerConfirmed: 'सर्व्हरवर जतन',
    gc19SyncStatusLocalQueued: 'ऑफलाइन रांगेत',
    gc19OfflineBannerText:
      'तुम्ही ऑफलाइन आहात. जतन केलेल्या सूचना दिसत आहेत; नवीन कामे सुरक्षितपणे रांगेत राहतील.',
    gc19PendingQueueBannerText: 'ऑफलाइन कामे सिंकसाठी प्रलंबित',
    gc19SyncNowButton: 'आत्ता सिंक करा',
    gc19SyncingLabel: 'सिंक होत आहे...',
    gc19CalendarStripTitle: 'वेळापत्रक दिनदर्शिका',
    gc19AllDatesButton: 'सर्व तारखा',
    gc19PreferencesTitle: 'सूचना व वितरण सेटिंग्ज',
    gc19SavePreferencesButton: 'सेटिंग्ज जतन करा',
    gc19InAppChannelLabel: 'इन-अ‍ॅप सूचना केंद्र',
    gc19PwaPushChannelLabel: 'ब्राउझर पुश सूचना (ऐच्छिक)',
    gc19PwaEnableButton: 'ब्राउझर सूचना सुरू करा',
    gc19PwaStatusGranted: 'या ब्राउझरवर परवानगी आहे',
    gc19PwaStatusDenied: 'ब्राउझर सेटिंग्जमध्ये बंद (इन-अ‍ॅप सूचना सुरू राहतील)',
    gc19PwaStatusUnsupported: 'या ब्राउझरवर समर्थित नाही (इन-अ‍ॅप सूचना सुरू राहतील)',
    gc19PwaStatusDefault: 'अद्याप सुरू नाही (ऐच्छिक)',
    gc19PwaFallbackHint:
      'पुश परवानगी ऐच्छिक आहे. सर्व शेती स्मरणपत्रे आणि ऑर्डर सूचना कृषीसेतू अ‍ॅपमध्ये नेहमी उपलब्ध राहतील.',
    gc19EmailSmsDisabledTitle: 'ईमेल व SMS बाह्य वितरण',
    gc19EmailSmsDisabledNotice:
      'अतिरिक्त खर्च टाळण्यासाठी बाह्य SMS आणि ईमेल सेवा मूळतः बंद ठेवल्या आहेत.',
    gc19QuietHoursLabel: 'शांत वेळ (अत्यावश्यक नसलेल्या सूचना)',
    gc19QuietHoursStartLabel: 'सुरुवात (HH:MM)',
    gc19QuietHoursEndLabel: 'शेवट (HH:MM)',
    gc19CategoryPreferencesTitle: 'श्रेणी प्राधान्ये',
    gc19EssentialAlwaysOnLabel: 'अत्यावश्यक व्यवहार सूचना (नेहमी सुरू)',
    gc19RegisteredDevicesTitle: 'नोंदणीकृत ब्राउझर उपकरणे',
    gc19NoDevicesRegistered: 'अद्याप कोणतेही ब्राउझर पुश उपकरण नोंदणीकृत नाही.',
    gc19RevokeDeviceButton: 'काढा',
    gc19FpoAnnouncementTitle: 'FPO / गट घोषणा पाठवा',
    gc19FpoAnnouncementHeadingPlaceholder: 'घोषणा शीर्षक (उदा. संकलन केंद्र वेळ)',
    gc19FpoAnnouncementBodyPlaceholder: 'सदस्यांसाठी संदेश लिहा...',
    gc19SendAnnouncementButton: 'घोषणा पाठवा',
    gc19CatCropCycle: 'पीक चक्र',
    gc19CatFarmingActivity: 'शेती कामे',
    gc19CatIrrigation: 'सिंचन',
    gc19CatFertiliser: 'खते व पोषक द्रव्ये',
    gc19CatPestDisease: 'कीड व रोग तपासणी',
    gc19CatHarvestReadiness: 'कापणी तयारी',
    gc19CatMarketplace: 'बाजार व कोटेशन',
    gc19CatOrderDelivery: 'ऑर्डर व वितरण',
    gc19CatPaymentRefund: 'पेमेंट व परतावा',
    gc19CatFpoGroup: 'FPO व गट',
    gc19CatAccountSubscription: 'खाते व प्लॅन',
    gc19CatWeatherClimate: 'हवामान व वातावरण इशारा',
    gc19PriorityLow: 'कमी',
    navWeather: 'हवामान व अंदाज',
    gc20Title: 'हवामान व कृषी मार्गदर्शन',
    gc20Subtitle:
      'तुमच्या शेत व प्लॉटसाठी प्रमाणित हवामान अंदाज, पाऊस नियोजन आणि शेती सल्ले.',
    gc20RefreshButton: 'रिफ्रेश करा',
    gc20RefreshingLabel: 'अपडेट होत आहे...',
    gc20FarmSelectorLabel: 'शेत',
    gc20PlotSelectorLabel: 'प्लॉट',
    gc20AllFarmWeatherOption: 'संपूर्ण शेत',
    gc20ManualLocationButton: 'मॅन्युअल GPS',
    gc20SaveLocationButton: 'ठिकाण व सेटिंग्ज जतन करा',
    gc20ManualLocationNameLabel: 'ठिकाणाचे नाव',
    gc20ManualLatitudeLabel: 'अक्षांश (-90 ते 90)',
    gc20ManualLongitudeLabel: 'रेखांश (-180 ते 180)',
    gc20AlertsToggleLabel: 'सूचना केंद्रात हवामान इशारे पाठवा',
    gc20CurrentWeatherTitle: 'सध्याचे हवामान',
    gc20FeelsLikeLabel: 'जाणवणारे तापमान',
    gc20HumidityLabel: 'आर्द्रता',
    gc20WindLabel: 'वारा',
    gc20PressureLabel: 'हवेचा दाब',
    gc20CloudCoverLabel: 'ढगाळपणा',
    gc20UvIndexLabel: 'यूव्ही निर्देशांक',
    gc20Rain1hLabel: 'पाऊस (1 तास)',
    gc20DataSourceModelLabel: 'मॉडेल आधारित अंदाज',
    gc20DataSourceObservationLabel: 'स्थानिक केंद्र नोंद',
    gc20HourlyForecastTitle: 'पुढील 24 तास',
    gc20DailyForecastTitle: '7 दिवसांचा अंदाज',
    gc20RainfallIntelligenceTitle: 'पाऊस विश्लेषण',
    gc20TodayRainLabel: 'आज',
    gc20Next24hRainLabel: 'पुढील 24 तास',
    gc20WeeklyRainLabel: '7 दिवस एकूण',
    gc20DrySpellLabel: 'कोरडा काळ',
    gc20LoadHistoricalButton: 'अलीकडील उपग्रह पावसाशी तुलना करा',
    gc20HistoricalTitle: 'मागील 7 दिवसांचा उपग्रह पाऊस (NASA POWER)',
    gc20WeatherAlertsTitle: 'हवामान सल्ले व इशारे',
    gc20NoActiveAlertsLabel: 'या ठिकाणासाठी सध्या कोणताही गंभीर हवामान सल्ला सक्रिय नाही.',
    gc20AgriculturalInsightsTitle: 'शेती नियोजन सूचना',
    gc20NoInsightsLabel: 'पुढील काही दिवस हवामान सामान्य राहण्याचा अंदाज आहे.',
    gc20SunriseLabel: 'सूर्योदय',
    gc20SunsetLabel: 'सूर्यास्त',
    gc20LastUpdatedLabel: 'अपडेट',
    gc20CachedSnapshotLabel: 'जतन केलेला अंदाज',
    gc20OfflineBanner: 'ऑफलाइन मोड — शेवटचा जतन केलेला हवामान अंदाज दाखवला जात आहे.',
    gc20MissingCoordsTitle: 'शेताचे GPS निर्देशांक आवश्यक आहेत',
    gc20ProviderAttributionTitle: 'डेटा स्रोत व श्रेय',
    gc20LoadingLabel: 'प्रमाणित शेत हवामान लोड होत आहे...',
    gc19PriorityNormal: 'सामान्य',
    gc19PriorityHigh: 'उच्च',
    gc19PriorityUrgent: 'तातडीचे',
    gc19RecurrenceNone: 'पुन्हा नाही',
    gc19RecurrenceDaily: 'दररोज',
    gc19RecurrenceWeekly: 'साप्ताहिक',
    gc19RecurrenceBiweekly: 'दर 2 आठवड्यांनी',
    gc19RecurrenceMonthly: 'मासिक',
    gc19RecurrenceCustomDays: 'ठराविक दिवस',
  },
};

