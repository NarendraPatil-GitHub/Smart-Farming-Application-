import { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';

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
  },
};

