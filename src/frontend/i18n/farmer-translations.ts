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
  },
};
