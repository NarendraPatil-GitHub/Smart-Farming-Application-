import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Compass,
  CreditCard,
  Edit3,
  FolderPlus,
  Globe,
  Home,
  Layers,
  Leaf,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Store,
  Tractor,
  Trash2,
  User,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ActionConfirmationModal } from './frontend/components/ActionConfirmationModal';
import type { SupportedFarmerLocale } from './backend/core-domain/common/farmer-ux-feedback';
import {
  AuthorizedFarmSummaryDto,
  DomainRole,
  FarmLifecycleStatus,
  FarmResponseDto,
  LandParcelResponseDto,
  LandRelationshipType,
  PlotLifecycleStatus,
  PlotResponseDto,
} from './backend/core-domain/dto/core-domain.dto';
import {
  ActivityMediaUploadPolicyResponseDto,
  ActivityPhotoResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCycleResponseDto,
  FarmActivityResponseDto,
} from './backend/core-domain/dto/crop-activity.dto';
import {
  CreateHarvestRequestDto,
  CreateProduceLotRequestDto,
  HarvestRecordResponseDto,
  ProduceInventoryOverviewDto,
  ProduceLotResponseDto,
  UpdateHarvestRequestDto,
  UpdateProduceLotRequestDto,
  UpdateProduceLotStorageRequestDto,
} from './backend/core-domain/dto/harvest-produce.dto';
import {
  ActiveFarmerSession,
  CreateMarketplaceListingRequestDto,
  defaultKrishiSetuApi,
  EligibleProduceLotForListingDto,
  enqueuePendingOfflineActivity,
  enqueuePendingOfflineHarvest,
  FarmerApiClientError,
  KrishiSetuApiClient,
  loadOfflineMarketplaceDrafts,
  loadPendingOfflineActivities,
  loadPendingOfflineHarvests,
  loadSavedFarmerSession,
  mapAuthSessionDtoToActiveSession,
  MarketplaceDashboardResponseDto,
  MarketplaceListingResponseDto,
  PendingOfflineActivityItem,
  PendingOfflineHarvestItem,
  PendingOfflineMarketplaceDraft,
  removeOfflineMarketplaceDraft,
  removePendingOfflineActivity,
  removePendingOfflineHarvest,
  saveFarmerSession,
  saveOfflineMarketplaceDraft,
  UpdateMarketplaceListingRequestDto,
} from './frontend/api/krishisetu-api.client';
import type { MarketplaceLifecycleAction } from './backend/core-domain/dto/marketplace.dto';
import {
  BoundaryMapPreview,
} from './frontend/components/BoundaryMapPreview';
import {
  ActivityBinaryMediaUploadOptions,
  CropActivityTimelineModal,
  HomeMyCropsSection,
  PlotCropAndActivitiesCard,
  RecordActivityModal,
  StartCropModal,
} from './frontend/components/CropActivitySection';
import {
  FarmStaffManagementModal,
  PWAInstallAction,
  SwitchFarmerWorkspaceModal,
} from './frontend/components/FarmerVoiceAndPwa';
import {
  FarmWorkflowModal,
  ParcelWorkflowModal,
  PlotWorkflowModal,
} from './frontend/components/FarmerWorkflowModals';
import {
  CreateOrEditProduceLotModal,
  HomeHarvestProduceSection,
  PlotHarvestSummaryStrip,
  ProduceLotsManagementScreen,
  RecordHarvestModal,
  UpdateProduceLotStorageModal,
} from './frontend/components/HarvestProduceSection';
import {
  CreateOrEditMarketplaceListingModal,
  MarketplaceDashboardScreen,
} from './frontend/components/MarketplaceSection';
import { OrganicCertificationSection } from './frontend/components/OrganicCertificationSection';
import { AgriInputsMarketplaceSection } from './frontend/components/AgriInputsMarketplaceSection';
import { FpoManagementSection } from './frontend/components/FpoManagementSection';
import { SubscriptionManagementSection } from './frontend/components/SubscriptionManagementSection';
import { DisputesReturnsSection } from './frontend/components/DisputesReturnsSection';
import { NotificationsRemindersSection } from './frontend/components/NotificationsRemindersSection';
import { WeatherClimateSection } from './frontend/components/WeatherClimateSection';
import {
  BuyerMarketplaceWorkspace,
  BuyerNavTab,
  EnableBuyerModeModal,
  FarmerIncomingEnquiriesPanel,
  getBuyerTypeLabel,
  InAppNotificationBell,
} from './frontend/components/BuyerMarketplaceSection';
import { CommercialHubPanel } from './frontend/components/CommerceRfqOrdersSection';
import { FinancialManagementHub } from './frontend/components/FinancialManagementSection';
import { LogisticsFulfilmentHub } from './frontend/components/LogisticsFulfilmentSection';
import type { BuyerType } from './backend/core-domain/dto/buyer-marketplace.dto';
import type { TransporterEntityType } from './backend/core-domain/dto/logistics-fulfilment.dto';
import {
  FARMER_TRANSLATIONS,
  INDIAN_LOCATION_PRESETS,
} from './frontend/i18n/farmer-translations';
import {
  buildCalibratedParcelPolygon,
  buildSubdividedPlotPolygon,
  hectaresToAcres,
  lookupDistrictCenter,
  PlotSubdivisionPreset,
} from './frontend/spatial/farmer-boundary-helper';
import {
  validateKrishiSetuNumericField,
} from './shared/validation/krishisetu-numeric-validation';
import {
  buildDuplicatePlotNameErrorMessage,
  computeCanonicalPlotNameKey,
  normalizeAndValidateIndianMobileE164,
  validateAndNormalizeFarmName,
  validateAndNormalizePlotName,
} from './shared/validation/krishisetu-identity-and-name-validation';

const HERO_SUNRISE_IMAGE =
  '/src/assets/images/krishisetu_indian_farm_sunrise_1796069864475.jpg';
const PARCEL_AERIAL_IMAGE =
  '/src/assets/images/krishisetu_parcel_plot_map_1796069865764.jpg';

export type ActiveScreen =
  | 'HOME'
  | 'FARMS_LIST'
  | 'FARM_DETAIL'
  | 'PARCELS_LIST'
  | 'PARCEL_DETAIL'
  | 'PLOTS_LIST'
  | 'PRODUCE_LOTS'
  | 'MARKETPLACE'
  | 'ORGANIC_CERTIFICATION'
  | 'AGRI_INPUTS'
  | 'FPO_PLATFORM'
  | 'SUBSCRIPTIONS'
  | 'DISPUTES'
  | 'NOTIFICATIONS'
  | 'WEATHER';

export type ActiveModal =
  | null
  | 'CREATE_FARM'
  | 'EDIT_FARM'
  | 'CREATE_PARCEL'
  | 'EDIT_PARCEL'
  | 'CREATE_PLOT'
  | 'EDIT_PLOT'
  | 'START_CROP'
  | 'RECORD_ACTIVITY'
  | 'ACTIVITY_TIMELINE'
  | 'RECORD_HARVEST'
  | 'EDIT_HARVEST'
  | 'CREATE_PRODUCE_LOT'
  | 'EDIT_PRODUCE_LOT'
  | 'UPDATE_LOT_STORAGE'
  | 'CREATE_LISTING'
  | 'EDIT_LISTING'
  | 'SWITCH_FARMER'
  | 'MANAGE_FARM_STAFF';

export interface KrishiSetuAppProps {
  readonly apiClient?: KrishiSetuApiClient;
  readonly initialSession?: ActiveFarmerSession | null;
  readonly initialAccountMenuOpen?: boolean;
}

export function App(props: KrishiSetuAppProps) {
  const apiClient = props.apiClient ?? defaultKrishiSetuApi;
  const initialSession = props.initialSession;
  const [session, setSession] = useState<ActiveFarmerSession | null>(() =>
    initialSession !== undefined ? initialSession : loadSavedFarmerSession()
  );
  const [locale, setLocale] = useState<SupportedFarmerLocale>(
    () => session?.locale ?? 'en'
  );
  const t = FARMER_TRANSLATIONS[locale];

  // Navigation & Workflow state
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('HOME');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(
    () => session?.activeFarmId ?? null
  );
  const [showFarmSelectionScreen, setShowFarmSelectionScreen] =
    useState<boolean>(() =>
      Boolean(
        initialSession?.requiresFarmSelection &&
          (initialSession?.authorizedFarms?.length ?? 0) > 1
      )
    );
  const [selectedParcelId, setSelectedParcelId] = useState<string | null>(null);
  const [editingPlotId, setEditingPlotId] = useState<string | null>(null);
  const [selectedPlotIdForCrop, setSelectedPlotIdForCrop] = useState<
    string | null
  >(null);
  const [selectedCropCycleIdForActivity, setSelectedCropCycleIdForActivity] =
    useState<string | null>(null);
  const [selectedHarvestIdForLot, setSelectedHarvestIdForLot] = useState<
    string | null
  >(null);
  const [editingHarvest, setEditingHarvest] =
    useState<HarvestRecordResponseDto | null>(null);
  const [editingProduceLot, setEditingProduceLot] =
    useState<ProduceLotResponseDto | null>(null);
  const [storageTargetLot, setStorageTargetLot] =
    useState<ProduceLotResponseDto | null>(null);

  // Persisted Domain Data
  const [farms, setFarms] = useState<readonly FarmResponseDto[]>([]);
  const [parcels, setParcels] = useState<readonly LandParcelResponseDto[]>([]);
  const [plots, setPlots] = useState<readonly PlotResponseDto[]>([]);
  const [cropCycles, setCropCycles] = useState<readonly CropCycleResponseDto[]>(
    []
  );
  const [activities, setActivities] = useState<
    readonly FarmActivityResponseDto[]
  >([]);
  const [mediaUploadPolicy, setMediaUploadPolicy] = useState<
    ActivityMediaUploadPolicyResponseDto | undefined
  >(undefined);
  const [pendingOfflineActivities, setPendingOfflineActivities] = useState<
    readonly PendingOfflineActivityItem[]
  >([]);
  const [harvests, setHarvests] = useState<readonly HarvestRecordResponseDto[]>(
    []
  );
  const [produceLots, setProduceLots] = useState<
    readonly ProduceLotResponseDto[]
  >([]);
  const [inventoryOverview, setInventoryOverview] =
    useState<ProduceInventoryOverviewDto | null>(null);
  const [pendingOfflineHarvests, setPendingOfflineHarvests] = useState<
    readonly PendingOfflineHarvestItem[]
  >([]);

  // GC-07: Farmer Marketplace Foundation & Produce Listings state
  const [marketplaceDashboard, setMarketplaceDashboard] =
    useState<MarketplaceDashboardResponseDto | null>(null);
  const [eligibleProduceLots, setEligibleProduceLots] = useState<
    readonly EligibleProduceLotForListingDto[]
  >([]);
  const [offlineMarketplaceDrafts, setOfflineMarketplaceDrafts] = useState<
    readonly PendingOfflineMarketplaceDraft[]
  >([]);
  const [selectedLotIdForListing, setSelectedLotIdForListing] = useState<
    string | null
  >(null);
  const [editingMarketplaceListing, setEditingMarketplaceListing] =
    useState<MarketplaceListingResponseDto | null>(null);

  // UI Feedback & Loading states
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [failedDashboardPanels, setFailedDashboardPanels] = useState<
    readonly string[]
  >([]);
  const [bannerMessage, setBannerMessage] = useState<{
    readonly type: 'success' | 'error' | 'info';
    readonly title: string;
    readonly detail: string;
    readonly retryAction?: () => void;
  } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [heroImgBroken, setHeroImgBroken] = useState<boolean>(false);
  const [aerialImgBroken, setAerialImgBroken] = useState<boolean>(false);
  const [showAccountMenu, setShowAccountMenu] = useState<boolean>(
    () => props.initialAccountMenuOpen ?? false
  );
  const [pendingLifecycleConfirm, setPendingLifecycleConfirm] = useState<{
    readonly kind:
      | 'ARCHIVE_FARM'
      | 'ARCHIVE_PARCEL'
      | 'ARCHIVE_PLOT'
      | 'CANCEL_CROP'
      | 'CLOSE_LOT';
    readonly id: string;
    readonly title: string;
    readonly entityLabel: string;
    readonly description: string;
    readonly confirmButtonLabel: string;
    readonly tone: 'danger' | 'warning';
  } | null>(null);
  const [lifecycleConfirmBusy, setLifecycleConfirmBusy] =
    useState<boolean>(false);
  const [lifecycleConfirmError, setLifecycleConfirmError] = useState<
    string | null
  >(null);

  // Sign-In & OTP Authentication Form State (GC-01.1 / GC-02 Final Remediation)
  const [signInName, setSignInName] = useState<string>('');
  const [signInPhone, setSignInPhone] = useState<string>('');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [isExistingUserOtpFlow, setIsExistingUserOtpFlow] = useState<
    boolean | null
  >(null);
  const [otpCodeInput, setOtpCodeInput] = useState<string>('');
  const [otpResendCooldownSec, setOtpResendCooldownSec] = useState<number>(0);
  const [demoOtpBanner, setDemoOtpBanner] = useState<{
    readonly label: string;
    readonly code: string;
  } | null>(null);
  const [otpDeliveryStatus, setOtpDeliveryStatus] = useState<
    'MOCK_DISPLAY_ONLY' | 'SMS_ACCEPTED_BY_PROVIDER' | null
  >(null);
  const [otpDeliveryError, setOtpDeliveryError] = useState<{
    readonly title: string;
    readonly message: string;
  } | null>(null);

  // GC-08/GC-11: Buyer & Transporter Sign-In, Navigation & Role Switching State
  const [signInMode, setSignInMode] = useState<'FARMER' | 'BUYER' | 'TRANSPORTER'>('FARMER');
  const [transporterSignInEntityType, setTransporterSignInEntityType] =
    useState<TransporterEntityType>('INDIVIDUAL');
  const [transporterSignInRegions, setTransporterSignInRegions] =
    useState<string>('Nashik, Pune');
  const [buyerSignInType, setBuyerSignInType] =
    useState<BuyerType>('WHOLESALER');
  const [buyerSignInBusinessName, setBuyerSignInBusinessName] =
    useState<string>('');
  const [buyerSignInGstin, setBuyerSignInGstin] = useState<string>('');
  const [buyerSignInEmail, setBuyerSignInEmail] = useState<string>('');
  const [buyerSignInState, setBuyerSignInState] =
    useState<string>('Maharashtra');
  const [buyerSignInDistrict, setBuyerSignInDistrict] =
    useState<string>('Nashik');
  const [buyerSignInTaluka, setBuyerSignInTaluka] = useState<string>('Niphad');
  const [buyerActiveTab, setBuyerActiveTab] = useState<BuyerNavTab>('HOME');
  const [showEnableBuyerModal, setShowEnableBuyerModal] =
    useState<boolean>(false);
  const [farmerIncomingEnquiriesCount, setFarmerIncomingEnquiriesCount] =
    useState<number>(0);
  const [farmerCommerceBadgeCount, setFarmerCommerceBadgeCount] =
    useState<number>(0);
  const [farmerMarketplaceInitialSubTab, setFarmerMarketplaceInitialSubTab] =
    useState<'LISTINGS' | 'INCOMING_ENQUIRIES' | 'COMMERCE' | 'FINANCE' | 'LOGISTICS'>('LISTINGS');

  const isBuyerMode = session?.primaryRole === 'BUYER';
  const isTransporterMode = session?.primaryRole === 'TRANSPORTER';

  // Farm Form State
  const [farmNameInput, setFarmNameInput] = useState<string>('');
  const [farmStateCode, setFarmStateCode] = useState<string>('MH');
  const [farmDistrictName, setFarmDistrictName] = useState<string>('Nashik');
  const [farmTalukaName, setFarmTalukaName] = useState<string>('Niphad');
  const [farmVillageName, setFarmVillageName] = useState<string>(
    'Pimpalgaon Baswant'
  );
  const [farmAreaHaInput, setFarmAreaHaInput] = useState<string>('4.0');
  const [farmNotesInput, setFarmNotesInput] = useState<string>('');
  const [farmStatusInput, setFarmStatusInput] =
    useState<FarmLifecycleStatus>('ACTIVE');

  // Parcel Form State
  const [parcelFarmIdInput, setParcelFarmIdInput] = useState<string>('');
  const [parcelNameInput, setParcelNameInput] = useState<string>('');
  const [parcelSurveyInput, setParcelSurveyInput] = useState<string>('');
  const [parcelAreaHaInput, setParcelAreaHaInput] = useState<string>('4.0');
  const [parcelInitialMode, setParcelInitialMode] = useState<
    'PROVISIONAL' | 'DRAFT'
  >('PROVISIONAL');
  const [parcelRelationshipType, setParcelRelationshipType] =
    useState<LandRelationshipType>('OWNER');
  const [parcelLandownerName, setParcelLandownerName] = useState<string>('');
  const [parcelGrantOperational, setParcelGrantOperational] =
    useState<boolean>(true);
  const [parcelGrantFinancial, setParcelGrantFinancial] =
    useState<boolean>(false);

  // Plot Form State
  const [plotParcelIdInput, setPlotParcelIdInput] = useState<string>('');
  const [plotNameInput, setPlotNameInput] = useState<string>('');
  const [plotSubdivisionPreset, setPlotSubdivisionPreset] =
    useState<PlotSubdivisionPreset>('WEST_HALF');
  const [plotAreaHaInput, setPlotAreaHaInput] = useState<string>('2.0');
  const [plotSoilType, setPlotSoilType] = useState<string>(
    'BLACK_COTTON_REGUR'
  );
  const [plotIrrigationSource, setPlotIrrigationSource] =
    useState<string>('DRIP_IRRIGATION');
  const [plotStatusInput, setPlotStatusInput] =
    useState<PlotLifecycleStatus>('ACTIVE');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (otpResendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setOtpResendCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpResendCooldownSec]);

  const currentStatePreset = useMemo(
    () =>
      INDIAN_LOCATION_PRESETS.find((s) => s.stateCode === farmStateCode) ??
      INDIAN_LOCATION_PRESETS[0],
    [farmStateCode]
  );

  const currentDistrictPreset = useMemo(
    () =>
      currentStatePreset.districts.find(
        (d) => d.districtName === farmDistrictName
      ) ?? currentStatePreset.districts[0],
    [currentStatePreset, farmDistrictName]
  );

  const handleStateChange = (newStateCode: string) => {
    setFarmStateCode(newStateCode);
    const st =
      INDIAN_LOCATION_PRESETS.find((s) => s.stateCode === newStateCode) ??
      INDIAN_LOCATION_PRESETS[0];
    const dist = st.districts[0];
    const tal = dist.talukas[0];
    setFarmDistrictName(dist.districtName);
    setFarmTalukaName(tal.talukaName);
    setFarmVillageName(tal.villages[0]);
  };

  const handleDistrictChange = (newDistrictName: string) => {
    setFarmDistrictName(newDistrictName);
    const dist =
      currentStatePreset.districts.find(
        (d) => d.districtName === newDistrictName
      ) ?? currentStatePreset.districts[0];
    const tal = dist.talukas[0];
    setFarmTalukaName(tal.talukaName);
    setFarmVillageName(tal.villages[0]);
  };

  const handleTalukaChange = (newTalukaName: string) => {
    setFarmTalukaName(newTalukaName);
    const tal =
      currentDistrictPreset.talukas.find(
        (tl) => tl.talukaName === newTalukaName
      ) ?? currentDistrictPreset.talukas[0];
    setFarmVillageName(tal.villages[0]);
  };

  const loadAllWorkspaceData = useCallback(
    async (
      activeSession: ActiveFarmerSession,
      options?: { silent?: boolean }
    ) => {
      if (
        activeSession.primaryRole === 'BUYER' ||
        activeSession.primaryRole === 'TRANSPORTER'
      ) {
        setIsLoadingData(false);
        return;
      }
      if (!options?.silent) {
        setIsLoadingData(true);
      }

      const activeLocale: SupportedFarmerLocale =
        activeSession.locale ?? locale ?? 'en';
      const localizedLoadTitles: Record<SupportedFarmerLocale, string> = {
        en: 'Unable to Load Records',
        hi: 'रिकॉर्ड लोड नहीं हो सके',
        mr: 'नोंदी लोड करता आल्या नाहीत',
      };
      const localizedPartialTitles: Record<SupportedFarmerLocale, string> = {
        en: 'Some Farm Sections Could Not Load',
        hi: 'कुछ फार्म अनुभाग लोड नहीं हो सके',
        mr: 'काही शेत विभाग लोड होऊ शकले नाहीत',
      };
      const localizedFallbackMsg: Record<SupportedFarmerLocale, string> = {
        en: 'Could not load your farm records right now due to a temporary connection issue. Please tap Retry.',
        hi: 'अस्थायी कनेक्शन समस्या के कारण आपके फार्म रिकॉर्ड अभी लोड नहीं हो सके। कृपया पुनः प्रयास करें।',
        mr: 'तात्पुरत्या संपर्क अडचणीमुळे तुमच्या शेत नोंदी सध्या लोड होऊ शकल्या नाहीत. कृपया पुन्हा प्रयत्न करा.',
      };

      const handleExpiredSession = (err: FarmerApiClientError) => {
        saveFarmerSession(null);
        setSession(null);
        setShowAccountMenu(false);
        setFarms([]);
        setParcels([]);
        setPlots([]);
        setCropCycles([]);
        setActivities([]);
        setHarvests([]);
        setProduceLots([]);
        setInventoryOverview(null);
        setFailedDashboardPanels([]);
        setBannerMessage({
          type: 'info',
          title: err.title,
          detail: t.sessionExpiredBanner,
        });
      };

      try {
        // 1. Always restore & verify authentication session BEFORE firing protected record requests
        const effectiveSession = await apiClient.ensureSessionReady(activeSession);
        if (
          effectiveSession.sessionToken &&
          effectiveSession.expiresAtIso !== activeSession.expiresAtIso
        ) {
          saveFarmerSession(effectiveSession);
        }

        // 2. Load core workspace panels in two bounded concurrency waves (max 4 concurrent GETs)
        // using Promise.allSettled so one transient panel error never blocks unrelated panels.
        const [farmsSettled, parcelsSettled, plotsSettled, cropsSettled] =
          await Promise.allSettled([
            apiClient.listFarms(effectiveSession),
            apiClient.listParcels(effectiveSession),
            apiClient.listPlots(effectiveSession),
            apiClient.listCropCycles(effectiveSession),
          ]);

        const [
          activitiesSettled,
          harvestsSettled,
          produceLotsSettled,
          inventorySettled,
        ] = await Promise.allSettled([
          apiClient.listActivities(effectiveSession),
          apiClient.listHarvests(effectiveSession),
          apiClient.listProduceLots(effectiveSession),
          apiClient.getProduceInventoryOverview(effectiveSession),
        ]);

        const panelOutcomes: readonly {
          readonly key: string;
          readonly label: Record<SupportedFarmerLocale, string>;
          readonly settled: PromiseSettledResult<unknown>;
        }[] = [
          {
            key: 'farms',
            label: { en: 'Farms', hi: 'खेत', mr: 'शेती' },
            settled: farmsSettled,
          },
          {
            key: 'parcels',
            label: { en: 'Land Parcels', hi: 'भूमि खंड', mr: 'जमीन गट' },
            settled: parcelsSettled,
          },
          {
            key: 'plots',
            label: { en: 'Plots', hi: 'प्लॉट', mr: 'प्लॉट' },
            settled: plotsSettled,
          },
          {
            key: 'cropCycles',
            label: { en: 'Crop Cycles', hi: 'फसल चक्र', mr: 'पीक चक्र' },
            settled: cropsSettled,
          },
          {
            key: 'activities',
            label: { en: 'Activities', hi: 'गतिविधियाँ', mr: 'कामे' },
            settled: activitiesSettled,
          },
          {
            key: 'harvests',
            label: { en: 'Harvests', hi: 'कटाई', mr: 'काढणी' },
            settled: harvestsSettled,
          },
          {
            key: 'produceLots',
            label: { en: 'Produce Lots', hi: 'उपज लॉट', mr: 'शेतमाल लॉट' },
            settled: produceLotsSettled,
          },
          {
            key: 'inventory',
            label: { en: 'Inventory', hi: 'भंडार', mr: 'साठा' },
            settled: inventorySettled,
          },
        ];

        // If any panel failed with 401 Unauthorized, trigger clean session-expired flow immediately
        for (const p of panelOutcomes) {
          if (
            p.settled.status === 'rejected' &&
            p.settled.reason instanceof FarmerApiClientError &&
            p.settled.reason.status === 401
          ) {
            handleExpiredSession(p.settled.reason);
            return;
          }
        }

        // Apply every fulfilled panel independently
        if (farmsSettled.status === 'fulfilled') {
          const farmItems = farmsSettled.value.items;
          setFarms(farmItems);
          setSelectedFarmId((prevSelected) => {
            if (
              effectiveSession.activeFarmId &&
              farmItems.some((f) => f.farmId === effectiveSession.activeFarmId)
            ) {
              return effectiveSession.activeFarmId;
            }
            if (prevSelected && farmItems.some((f) => f.farmId === prevSelected)) {
              return prevSelected;
            }
            if (farmItems.length === 1) {
              return farmItems[0].farmId;
            }
            return farmItems[0]?.farmId ?? null;
          });
        }
        if (parcelsSettled.status === 'fulfilled') {
          setParcels(parcelsSettled.value.items);
        }
        if (plotsSettled.status === 'fulfilled') {
          setPlots(plotsSettled.value.items);
        }
        if (cropsSettled.status === 'fulfilled') {
          setCropCycles(cropsSettled.value.items);
        }
        if (activitiesSettled.status === 'fulfilled') {
          setActivities(activitiesSettled.value.items);
        }
        if (harvestsSettled.status === 'fulfilled') {
          setHarvests(harvestsSettled.value.items);
        }
        if (produceLotsSettled.status === 'fulfilled') {
          setProduceLots(produceLotsSettled.value.items);
        }
        if (inventorySettled.status === 'fulfilled') {
          setInventoryOverview(inventorySettled.value);
        }

        setPendingOfflineActivities(
          loadPendingOfflineActivities(effectiveSession.tenantId)
        );
        setPendingOfflineHarvests(
          loadPendingOfflineHarvests(effectiveSession.tenantId)
        );
        setOfflineMarketplaceDrafts(
          loadOfflineMarketplaceDrafts(effectiveSession.tenantId)
        );

        const failedPanels = panelOutcomes.filter(
          (p) => p.settled.status === 'rejected'
        );
        setFailedDashboardPanels(failedPanels.map((p) => p.key));

        if (failedPanels.length > 0) {
          const firstReason = (
            failedPanels[0].settled as PromiseRejectedResult
          ).reason;
          const isPermissionError =
            firstReason instanceof FarmerApiClientError &&
            firstReason.status === 403;
          const firstMsg =
            firstReason instanceof FarmerApiClientError
              ? firstReason.farmerFriendlyMessage
              : localizedFallbackMsg[activeLocale];
          const affectedNames = failedPanels
            .map((p) => p.label[activeLocale])
            .join(', ');
          const allFailed = failedPanels.length === panelOutcomes.length;
          setBannerMessage({
            type: 'error',
            title: isPermissionError
              ? (firstReason as FarmerApiClientError).title ||
                'Permission Restricted'
              : allFailed
                ? localizedLoadTitles[activeLocale]
                : localizedPartialTitles[activeLocale],
            detail: allFailed
              ? firstMsg
              : `${affectedNames}: ${firstMsg}`,
            retryAction: isPermissionError
              ? undefined
              : () => {
                  void loadAllWorkspaceData(effectiveSession);
                },
          });
        } else if (!options?.silent) {
          setBannerMessage((prev) =>
            prev?.type === 'error' &&
            (prev.title === localizedLoadTitles[activeLocale] ||
              prev.title === localizedPartialTitles[activeLocale] ||
              prev.title === 'Unable to Load Records')
              ? null
              : prev
          );
        }

        // 3. Secondary non-blocking panels run after core waves settle to avoid connection pool spikes
        if (typeof apiClient.getMarketplaceDashboard === 'function') {
          void Promise.allSettled([
            apiClient.getMarketplaceDashboard(effectiveSession),
            apiClient.getEligibleProduceLots(effectiveSession),
            apiClient.getActivityMediaPolicy(effectiveSession),
          ]).then(([mktRes, eligibleRes, policyRes]) => {
            if (
              mktRes.status === 'fulfilled' &&
              mktRes.value?.summary
            ) {
              setMarketplaceDashboard(mktRes.value);
            }
            if (eligibleRes.status === 'fulfilled') {
              setEligibleProduceLots(
                Array.isArray(eligibleRes.value) ? eligibleRes.value : []
              );
            }
            if (policyRes.status === 'fulfilled') {
              setMediaUploadPolicy(policyRes.value);
            }
          });
        }
      } catch (err) {
        if (err instanceof FarmerApiClientError && err.status === 401) {
          handleExpiredSession(err);
          return;
        }
        if (err instanceof FarmerApiClientError && err.status === 403) {
          setBannerMessage({
            type: 'error',
            title: err.title || 'Permission Restricted',
            detail:
              err.farmerFriendlyMessage ||
              'You do not have permission to perform this action.',
          });
          return;
        }
        const msg =
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : localizedFallbackMsg[activeLocale];
        setBannerMessage({
          type: 'error',
          title: localizedLoadTitles[activeLocale],
          detail: msg,
          retryAction: () => {
            void loadAllWorkspaceData(activeSession);
          },
        });
      } finally {
        setIsLoadingData(false);
      }
    },
    [apiClient, locale, t.sessionExpiredBanner]
  );

  useEffect(() => {
    if (session) {
      void loadAllWorkspaceData(session);
    }
  }, [session, loadAllWorkspaceData]);

  const handleLocaleSwitch = (nextLocale: SupportedFarmerLocale) => {
    setLocale(nextLocale);
    if (session) {
      const updated: ActiveFarmerSession = {
        ...session,
        locale: nextLocale,
      };
      setSession(updated);
      saveFarmerSession(updated);
    }
  };

  const handleRequestOtpSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const mobileCheck = normalizeAndValidateIndianMobileE164(
      signInPhone,
      locale
    );
    if (!mobileCheck.isValid || !mobileCheck.phoneE164) {
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError({
        title: mobileCheck.title,
        message: mobileCheck.farmerFriendlyMessage,
      });
      setBannerMessage({
        type: 'error',
        title: mobileCheck.title,
        detail: mobileCheck.farmerFriendlyMessage,
      });
      return;
    }

    setIsSubmitting(true);
    setBannerMessage(null);
    setOtpDeliveryError(null);
    try {
      const otpRes = await apiClient.requestLoginOtp(
        {
          phoneE164: mobileCheck.phoneE164,
          preferredLocale: locale,
        },
        locale
      );
      setSignInPhone(mobileCheck.phoneE164);
      setOtpChallengeId(otpRes.challengeId);
      setIsExistingUserOtpFlow(otpRes.isExistingFarmer);
      // Do NOT auto-fill OTP code: farmer/tester must enter manually and verify
      setOtpCodeInput('');
      setOtpResendCooldownSec(otpRes.resendAvailableInSeconds || 30);

      if (otpRes.otpDeliveryMode === 'MOCK' && otpRes.demoOtpCode) {
        setDemoOtpBanner({
          label: otpRes.demoOtpLabel ?? 'Development Demo OTP — Not an SMS',
          code: otpRes.demoOtpCode,
        });
        setOtpDeliveryStatus('MOCK_DISPLAY_ONLY');
      } else if (otpRes.deliveryStatus === 'SMS_ACCEPTED_BY_PROVIDER') {
        setDemoOtpBanner(null);
        setOtpDeliveryStatus('SMS_ACCEPTED_BY_PROVIDER');
      } else {
        setDemoOtpBanner(null);
        setOtpDeliveryStatus(otpRes.deliveryStatus ?? null);
      }

      setBannerMessage({
        type: 'info',
        title:
          otpRes.deliveryStatus === 'SMS_ACCEPTED_BY_PROVIDER'
            ? 'OTP sent to your registered mobile number'
            : otpRes.feedback.message,
        detail: otpRes.isExistingFarmer
          ? otpRes.deliveryStatus === 'SMS_ACCEPTED_BY_PROVIDER'
            ? `OTP sent to your registered mobile number (${otpRes.maskedPhone}). Enter the 6-digit code below to sign in.`
            : `Welcome back! Enter the 6-digit code for ${otpRes.maskedPhone} to sign in to your authorized farms.`
          : `New mobile number (${otpRes.maskedPhone}). Enter your full name and the 6-digit OTP to create your KrishiSetu account.`,
      });
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Please enter a valid 10-digit Indian mobile number starting with +91.';
      const errTitle =
        err instanceof FarmerApiClientError
          ? err.title
          : 'OTP Delivery Failed';
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError({
        title: errTitle,
        message: msg,
      });
      setBannerMessage({
        type: 'error',
        title: errTitle,
        detail: msg,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtpAndSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallengeId) {
      await handleRequestOtpSubmit();
      return;
    }
    const mobileCheck = normalizeAndValidateIndianMobileE164(
      signInPhone,
      locale
    );
    if (!mobileCheck.isValid || !mobileCheck.phoneE164) {
      setBannerMessage({
        type: 'error',
        title: mobileCheck.title,
        detail: mobileCheck.farmerFriendlyMessage,
      });
      return;
    }
    if (isExistingUserOtpFlow === false && signInName.trim().length < 2) {
      setBannerMessage({
        type: 'error',
        title: 'Please Enter Your Full Name',
        detail:
          'Please enter your full name to complete your new KrishiSetu account registration.',
      });
      return;
    }
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const verifiedDto = await apiClient.verifyLoginOtp(
        {
          challengeId: otpChallengeId,
          phoneE164: mobileCheck.phoneE164,
          otpCode: otpCodeInput.trim(),
          ...(isExistingUserOtpFlow === false
            ? {
                farmerName: signInName.trim(),
              }
            : {}),
          preferredLocale: locale,
        },
        locale
      );

      const newSession = mapAuthSessionDtoToActiveSession(verifiedDto, locale);
      saveFarmerSession(newSession);
      setSession(newSession);
      if (newSession.activeFarmId) {
        setSelectedFarmId(newSession.activeFarmId);
      }
      setShowFarmSelectionScreen(
        Boolean(
          newSession.requiresFarmSelection &&
            (newSession.authorizedFarms?.length ?? 0) > 1
        )
      );
      setOtpChallengeId(null);
      setIsExistingUserOtpFlow(null);
      setOtpCodeInput('');
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError(null);
      setSignInName('');
      setBannerMessage({
        type: 'success',
        title: verifiedDto.feedback.message,
        detail: verifiedDto.feedback.nextStepHint,
      });
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Please check the 6-digit OTP code and try again.';
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'OTP Verification Failed',
        detail: msg,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // GC-08: Buyer OTP Request & Registration/Sign-In Handlers
  const handleRequestBuyerOtpSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const mobileCheck = normalizeAndValidateIndianMobileE164(
      signInPhone,
      locale
    );
    if (!mobileCheck.isValid || !mobileCheck.phoneE164) {
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError({
        title: mobileCheck.title,
        message: mobileCheck.farmerFriendlyMessage,
      });
      setBannerMessage({
        type: 'error',
        title: mobileCheck.title,
        detail: mobileCheck.farmerFriendlyMessage,
      });
      return;
    }

    setIsSubmitting(true);
    setBannerMessage(null);
    setOtpDeliveryError(null);
    try {
      const otpRes = await apiClient.requestBuyerOtp({
        phoneE164: mobileCheck.phoneE164,
        preferredLocale: locale,
      });
      setSignInPhone(mobileCheck.phoneE164);
      setOtpChallengeId(otpRes.challengeId);
      setOtpCodeInput('');
      setOtpResendCooldownSec(otpRes.resendCooldownSeconds || 30);
      if (otpRes.otpDeliveryMode === 'MOCK' && otpRes.demoOtpCode) {
        setDemoOtpBanner({
          label: otpRes.demoOtpLabel ?? 'Development Demo OTP — Not an SMS',
          code: otpRes.demoOtpCode,
        });
        setOtpDeliveryStatus('MOCK_DISPLAY_ONLY');
      } else {
        setDemoOtpBanner(null);
        setOtpDeliveryStatus(otpRes.deliveryStatus ?? null);
      }
      setBannerMessage({
        type: 'info',
        title: t.buyerRegistrationHeading,
        detail: otpRes.message,
      });
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not send OTP. Please check your mobile number.';
      setOtpDeliveryError({ title: 'OTP Delivery Failed', message: msg });
      setBannerMessage({ type: 'error', title: 'OTP Delivery Failed', detail: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyBuyerOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallengeId) {
      await handleRequestBuyerOtpSubmit();
      return;
    }
    const mobileCheck = normalizeAndValidateIndianMobileE164(
      signInPhone,
      locale
    );
    if (!mobileCheck.isValid || !mobileCheck.phoneE164) {
      setBannerMessage({
        type: 'error',
        title: mobileCheck.title,
        detail: mobileCheck.farmerFriendlyMessage,
      });
      return;
    }
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const res = await apiClient.registerOrSignInBuyerWithOtp({
        challengeId: otpChallengeId,
        phoneE164: mobileCheck.phoneE164,
        otpCode: otpCodeInput.trim(),
        fullName: signInName.trim() || undefined,
        email: buyerSignInEmail.trim() || undefined,
        buyerType: buyerSignInType,
        businessName:
          buyerSignInType !== 'INDIVIDUAL'
            ? buyerSignInBusinessName.trim() || undefined
            : undefined,
        gstinOrRegNumber:
          buyerSignInType !== 'INDIVIDUAL'
            ? buyerSignInGstin.trim() || undefined
            : undefined,
        stateName: buyerSignInState.trim() || undefined,
        districtName: buyerSignInDistrict.trim() || undefined,
        talukaOrCity: buyerSignInTaluka.trim() || undefined,
        preferredLocale: locale,
      });
      const nextSession = mapAuthSessionDtoToActiveSession(res.session, locale);
      saveFarmerSession(nextSession);
      setSession(nextSession);
      setBuyerActiveTab('HOME');
      setShowFarmSelectionScreen(false);
      setOtpChallengeId(null);
      setOtpCodeInput('');
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError(null);
      setSignInName('');
      setBannerMessage({
        type: 'success',
        title: res.feedback.message,
        detail: res.feedback.nextStepHint,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Buyer Registration Failed',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please verify your OTP and buyer details.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // GC-11: Transporter OTP Request & Registration/Sign-In Handlers
  const handleRequestTransporterOtpSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const mobileCheck = normalizeAndValidateIndianMobileE164(
      signInPhone,
      locale
    );
    if (!mobileCheck.isValid || !mobileCheck.phoneE164) {
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError({
        title: mobileCheck.title,
        message: mobileCheck.farmerFriendlyMessage,
      });
      setBannerMessage({
        type: 'error',
        title: mobileCheck.title,
        detail: mobileCheck.farmerFriendlyMessage,
      });
      return;
    }

    setIsSubmitting(true);
    setBannerMessage(null);
    setOtpDeliveryError(null);
    try {
      const otpRes = await apiClient.requestTransporterOtp(
        {
          phoneE164: mobileCheck.phoneE164,
          preferredLocale: locale,
        },
        locale
      );
      setSignInPhone(mobileCheck.phoneE164);
      setOtpChallengeId(otpRes.challengeId);
      setOtpCodeInput('');
      setOtpResendCooldownSec(30);
      if (otpRes.deliveryMode === 'MOCK' && otpRes.demoOtpCode) {
        setDemoOtpBanner({
          label: 'Development Demo OTP — Not an SMS',
          code: otpRes.demoOtpCode,
        });
        setOtpDeliveryStatus('MOCK_DISPLAY_ONLY');
      } else {
        setDemoOtpBanner(null);
        setOtpDeliveryStatus('SMS_ACCEPTED_BY_PROVIDER');
      }
      setBannerMessage({
        type: 'info',
        title: t.transporterRegistrationHeading,
        detail: `Enter the 6-digit OTP sent to ${otpRes.maskedPhone} to sign in to the Transporter Portal.`,
      });
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not send transporter OTP. Please verify your mobile number.';
      setOtpDeliveryError({ title: 'OTP Delivery Failed', message: msg });
      setBannerMessage({
        type: 'error',
        title: 'OTP Delivery Failed',
        detail: msg,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyTransporterOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallengeId) {
      await handleRequestTransporterOtpSubmit();
      return;
    }
    const mobileCheck = normalizeAndValidateIndianMobileE164(
      signInPhone,
      locale
    );
    if (!mobileCheck.isValid || !mobileCheck.phoneE164) {
      setBannerMessage({
        type: 'error',
        title: mobileCheck.title,
        detail: mobileCheck.farmerFriendlyMessage,
      });
      return;
    }
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const regions = transporterSignInRegions
        .split(',')
        .map((r) => r.trim())
        .filter((r) => r.length > 0);
      const res = await apiClient.registerOrSignInTransporter(
        {
          phoneE164: mobileCheck.phoneE164,
          challengeId: otpChallengeId,
          otpCode: otpCodeInput.trim(),
          transporterName: signInName.trim() || 'KrishiSetu Transporter',
          entityType: transporterSignInEntityType,
          operatingRegions: regions,
          preferredLocale: locale,
        },
        locale
      );
      const nextSession = mapAuthSessionDtoToActiveSession(res.session, locale);
      saveFarmerSession(nextSession);
      setSession(nextSession);
      setShowFarmSelectionScreen(false);
      setOtpChallengeId(null);
      setOtpCodeInput('');
      setDemoOtpBanner(null);
      setOtpDeliveryStatus(null);
      setOtpDeliveryError(null);
      setSignInName('');
      setBannerMessage({
        type: 'success',
        title: t.transporterPortalTitle,
        detail: res.isNewTransporter
          ? `Registered ${res.transporterProfile.transporterName} (${res.transporterProfile.verificationStatus}).`
          : `Welcome back, ${res.transporterProfile.transporterName}.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Transporter Sign-In Failed',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please verify your OTP and transporter details.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSwitchToBuyerModeClick = async () => {
    if (!session) return;
    setShowAccountMenu(false);
    const existingBuyerWs = session.availableWorkspaces?.find(
      (ws) => ws.primaryRole === 'BUYER'
    );
    if (existingBuyerWs) {
      setIsSubmitting(true);
      try {
        const switchedDto = await apiClient.switchWorkspace(
          session,
          existingBuyerWs.tenantId
        );
        const nextSession = mapAuthSessionDtoToActiveSession(switchedDto, locale);
        saveFarmerSession(nextSession);
        setSession(nextSession);
        setBuyerActiveTab('HOME');
        setBannerMessage({
          type: 'success',
          title: t.switchToBuyerModeButton,
          detail: switchedDto.feedback?.message ?? nextSession.workspaceName,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          title: 'Could Not Switch Mode',
          detail:
            err instanceof FarmerApiClientError
              ? err.farmerFriendlyMessage
              : 'Unable to switch to Buyer Mode right now.',
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }
    setShowEnableBuyerModal(true);
  };

  const handleSwitchToFarmerModeFromMenu = async () => {
    if (!session) return;
    setShowAccountMenu(false);
    const existingFarmerWs = session.availableWorkspaces?.find(
      (ws) => ws.primaryRole !== 'BUYER'
    );
    if (!existingFarmerWs) {
      setBuyerActiveTab('PROFILE');
      return;
    }
    setIsSubmitting(true);
    try {
      const switchedDto = await apiClient.switchToFarmerMode(session, {
        targetFarmerTenantId: existingFarmerWs.tenantId,
        preferredLocale: locale,
      });
      const nextSession = mapAuthSessionDtoToActiveSession(switchedDto, locale);
      saveFarmerSession(nextSession);
      setSession(nextSession);
      setActiveScreen('HOME');
      setBannerMessage({
        type: 'success',
        title: t.switchToFarmerModeButton,
        detail: switchedDto.feedback?.message ?? nextSession.workspaceName,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title: 'Could Not Switch Mode',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Unable to switch to Farmer Mode right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectAuthorizedFarm = async (
    farm: AuthorizedFarmSummaryDto
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      let nextSession: ActiveFarmerSession;
      if (session.sessionToken) {
        const dto = await apiClient.selectActiveFarm(session, farm.farmId);
        nextSession =
          'locale' in dto
            ? (dto as unknown as ActiveFarmerSession)
            : mapAuthSessionDtoToActiveSession(dto, session.locale);
      } else {
        nextSession = {
          ...session,
          tenantId: farm.tenantId,
          workspaceName: farm.workspaceName,
          activeFarmId: farm.farmId,
          requiresFarmSelection: false,
        };
      }
      saveFarmerSession(nextSession);
      setSession(nextSession);
      setSelectedFarmId(farm.farmId);
      setSelectedParcelId(null);
      setShowFarmSelectionScreen(false);
      setShowAccountMenu(false);
      if (nextSession.tenantId !== session.tenantId || session.sessionToken) {
        await loadAllWorkspaceData(nextSession);
      }
      setBannerMessage({
        type: 'success',
        title: 'Active Farm Selected',
        detail: `Now working on "${farm.farmName}" (${farm.roleLabel ?? farm.myFarmRoleLabel}) owned by ${farm.ownerDisplayName}.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Switch Farm',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Your farm access may have changed. Please refresh or sign in again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    const active = session;
    if (active && active.sessionToken) {
      try {
        await apiClient.logoutSession(active);
      } catch {
        // Proceed with local cleanup even if network is offline
      }
    }
    saveFarmerSession(null);
    setSession(null);
    setShowAccountMenu(false);
    setShowFarmSelectionScreen(false);
    setOtpChallengeId(null);
    setIsExistingUserOtpFlow(null);
    setOtpCodeInput('');
    setDemoOtpBanner(null);
    setOtpDeliveryStatus(null);
    setOtpDeliveryError(null);
    setSignInName('');
    setSignInPhone('');
    setFarms([]);
    setParcels([]);
    setPlots([]);
    setCropCycles([]);
    setActivities([]);
    setHarvests([]);
    setProduceLots([]);
    setInventoryOverview(null);
    setSelectedFarmId(null);
    setSelectedParcelId(null);
    setActiveScreen('HOME');
    setActiveModal(null);
    setBannerMessage(null);
  };

  const switchableAuthorizedFarms = useMemo<readonly AuthorizedFarmSummaryDto[]>(
    () => {
      if (session?.authorizedFarms && session.authorizedFarms.length > 0) {
        return session.authorizedFarms;
      }
      return farms.map((f) => ({
        farmId: f.farmId,
        tenantId: session?.tenantId ?? '',
        tenantCode: session?.tenantCode ?? 'KRS',
        workspaceName: session?.workspaceName ?? 'KrishiSetu Workspace',
        userId: session?.userId ?? '',
        publicDisplayId: f.publicDisplayId,
        farmCode: f.farmCode,
        farmPublicDisplayId: f.publicDisplayId,
        farmName: f.farmName,
        ownerUserId: f.primaryOwnerUserId ?? f.primaryOperatorUserId,
        ownerDisplayName: session?.displayName ?? 'Farm Owner',
        villageName: f.location.villageName,
        talukaName: f.location.talukaName,
        districtName: f.location.districtName,
        stateCode: f.location.stateCode,
        declaredAreaHectares: f.declaredAreaHectares,
        computedAreaHectares: f.computedAreaHectares,
        myFarmRole: f.myFarmRole ?? 'FARM_OWNER',
        myFarmRoleLabel: f.myFarmRoleLabel ?? 'Farm Owner',
        roleLabel: f.myFarmRoleLabel ?? 'Farm Owner',
        myPermissions: f.myPermissions ?? {
          canAccessOperationalData: true,
          canManageStaff: true,
          canModifyParcelsAndPlots: true,
          canRecordActivities: true,
          canViewFinancials: true,
        },
        isCurrentFarm: f.farmId === (selectedFarmId ?? farms[0]?.farmId),
      }));
    },
    [session, farms, selectedFarmId]
  );

  const selectedFarm = useMemo(
    () =>
      farms.find((f) => f.farmId === selectedFarmId) ??
      farms[0] ??
      null,
    [farms, selectedFarmId]
  );

  const selectedParcel = useMemo(
    () =>
      parcels.find((p) => p.parcelId === selectedParcelId) ??
      parcels.find((p) => p.farmId === selectedFarm?.farmId) ??
      parcels[0] ??
      null,
    [parcels, selectedParcelId, selectedFarm]
  );

  const parcelsForSelectedFarm = useMemo(
    () =>
      selectedFarm
        ? parcels.filter((p) => p.farmId === selectedFarm.farmId)
        : [],
    [parcels, selectedFarm]
  );

  const plotsForSelectedFarm = useMemo(
    () =>
      selectedFarm
        ? plots.filter((pl) => pl.farmId === selectedFarm.farmId)
        : [],
    [plots, selectedFarm]
  );

  const cropCyclesForSelectedFarm = useMemo(
    () =>
      selectedFarm
        ? cropCycles.filter((c) => c.farmId === selectedFarm.farmId)
        : cropCycles,
    [cropCycles, selectedFarm]
  );

  const activitiesForSelectedFarm = useMemo(
    () =>
      selectedFarm
        ? activities.filter((a) => a.farmId === selectedFarm.farmId)
        : activities,
    [activities, selectedFarm]
  );

  const harvestsForSelectedFarm = useMemo(
    () =>
      selectedFarm
        ? harvests.filter((h) => h.farmId === selectedFarm.farmId)
        : harvests,
    [harvests, selectedFarm]
  );

  const produceLotsForSelectedFarm = useMemo(
    () =>
      selectedFarm
        ? produceLots.filter((l) => l.farmId === selectedFarm.farmId)
        : produceLots,
    [produceLots, selectedFarm]
  );

  const plotsForSelectedParcel = useMemo(
    () =>
      selectedParcel
        ? plots.filter((pl) => pl.parcelId === selectedParcel.parcelId)
        : [],
    [plots, selectedParcel]
  );

  const openCreateFarmModal = () => {
    setFarmNameInput('');
    setFarmStateCode('MH');
    setFarmDistrictName('Nashik');
    setFarmTalukaName('Niphad');
    setFarmVillageName('Pimpalgaon Baswant');
    setFarmAreaHaInput('4.0');
    setFarmNotesInput('');
    setBannerMessage(null);
    setActiveModal('CREATE_FARM');
  };

  const openEditFarmModal = (farm: FarmResponseDto) => {
    setSelectedFarmId(farm.farmId);
    setFarmNameInput(farm.farmName);
    setFarmStateCode(farm.location.stateCode);
    setFarmDistrictName(farm.location.districtName);
    setFarmTalukaName(farm.location.talukaName);
    setFarmVillageName(farm.location.villageName);
    setFarmAreaHaInput(String(farm.declaredAreaHectares));
    setFarmNotesInput(farm.notes ?? '');
    setFarmStatusInput(farm.farmStatus);
    setBannerMessage(null);
    setActiveModal('EDIT_FARM');
  };

  const openCreateParcelModal = (targetFarmId?: string) => {
    const defaultFarm =
      farms.find((f) => f.farmId === (targetFarmId ?? selectedFarm?.farmId)) ??
      farms[0];
    if (!defaultFarm) {
      openCreateFarmModal();
      return;
    }
    setParcelFarmIdInput(defaultFarm.farmId);
    setParcelNameInput('');
    setParcelSurveyInput('');
    setParcelAreaHaInput(String(defaultFarm.declaredAreaHectares));
    setParcelInitialMode('PROVISIONAL');
    setParcelRelationshipType('OWNER');
    setParcelLandownerName(session?.displayName ?? '');
    setParcelGrantOperational(true);
    setParcelGrantFinancial(false);
    setBannerMessage(null);
    setActiveModal('CREATE_PARCEL');
  };

  const openEditParcelModal = (parcel: LandParcelResponseDto) => {
    setSelectedParcelId(parcel.parcelId);
    setParcelFarmIdInput(parcel.farmId);
    setParcelNameInput(parcel.parcelName);
    setParcelSurveyInput(parcel.surveyOrGatNumber);
    setParcelAreaHaInput(String(parcel.declaredAreaHectares));
    setBannerMessage(null);
    setActiveModal('EDIT_PARCEL');
  };

  const applyPlotPresetForParcel = (
    parentParcel: LandParcelResponseDto,
    preset: PlotSubdivisionPreset
  ) => {
    setPlotSubdivisionPreset(preset);
    const sub = buildSubdividedPlotPolygon({
      parentBoundary: parentParcel.boundaryGeoJson,
      preset,
    });
    setPlotAreaHaInput(String(sub.computedAreaHectares));
  };

  const openCreatePlotModal = (targetParcelId?: string) => {
    const activeParcels = parcels.filter(
      (p) => p.lifecycleStatus !== 'DISPUTED' && p.lifecycleStatus !== 'ARCHIVED'
    );
    const defaultParcel =
      activeParcels.find(
        (p) => p.parcelId === (targetParcelId ?? selectedParcel?.parcelId)
      ) ??
      activeParcels[0] ??
      parcels[0];

    if (!defaultParcel) {
      openCreateParcelModal(selectedFarm?.farmId);
      return;
    }

    const existingSiblingCount = plots.filter(
      (pl) => pl.parcelId === defaultParcel.parcelId
    ).length;
    const defaultPreset: PlotSubdivisionPreset =
      existingSiblingCount === 0
        ? 'WEST_HALF'
        : existingSiblingCount === 1
          ? 'EAST_HALF'
          : 'SOUTH_QUARTER';

    setPlotParcelIdInput(defaultParcel.parcelId);
    setPlotNameInput('');
    setPlotSoilType('BLACK_COTTON_REGUR');
    setPlotIrrigationSource('DRIP_IRRIGATION');
    setPlotStatusInput('ACTIVE');
    applyPlotPresetForParcel(defaultParcel, defaultPreset);
    setBannerMessage(null);
    setActiveModal('CREATE_PLOT');
  };

  const openEditPlotModal = (plot: PlotResponseDto) => {
    setEditingPlotId(plot.plotId);
    setPlotParcelIdInput(plot.parcelId);
    setPlotNameInput(plot.plotName);
    setPlotAreaHaInput(String(plot.declaredAreaHectares));
    setPlotSoilType(plot.soilType);
    setPlotIrrigationSource(plot.irrigationSource);
    setPlotStatusInput(plot.plotStatus);
    setBannerMessage(null);
    setActiveModal('EDIT_PLOT');
  };

  const createParcelBoundaryPreview = useMemo(() => {
    const parentFarm =
      farms.find((f) => f.farmId === parcelFarmIdInput) ?? selectedFarm;
    const stateCode = parentFarm?.location.stateCode ?? farmStateCode;
    const districtName = parentFarm?.location.districtName ?? farmDistrictName;
    const center = lookupDistrictCenter(stateCode, districtName);
    const areaHa = Math.max(0.01, Number.parseFloat(parcelAreaHaInput) || 1.0);
    return buildCalibratedParcelPolygon({
      centerLat: center.lat,
      centerLon: center.lon,
      targetAreaHectares: areaHa,
      parcelIndexOffset: parcels.length,
    });
  }, [
    farms,
    parcelFarmIdInput,
    selectedFarm,
    farmStateCode,
    farmDistrictName,
    parcelAreaHaInput,
    parcels.length,
  ]);

  const parentParcelForPlotModal = useMemo(
    () =>
      parcels.find((p) => p.parcelId === plotParcelIdInput) ??
      selectedParcel ??
      parcels[0] ??
      null,
    [parcels, plotParcelIdInput, selectedParcel]
  );

  const createPlotBoundaryPreview = useMemo(() => {
    if (!parentParcelForPlotModal) return null;
    return buildSubdividedPlotPolygon({
      parentBoundary: parentParcelForPlotModal.boundaryGeoJson,
      preset: plotSubdivisionPreset,
    });
  }, [parentParcelForPlotModal, plotSubdivisionPreset]);

  const handleCreateFarmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const nameCheck = validateAndNormalizeFarmName(farmNameInput, locale);
    if (!nameCheck.isValid) {
      setBannerMessage({
        type: 'error',
        title: nameCheck.title,
        detail: nameCheck.farmerFriendlyMessage,
      });
      return;
    }
    const areaValidation = validateKrishiSetuNumericField(
      'FARM_AREA_HECTARES',
      farmAreaHaInput
    );
    if (!areaValidation.isValid || areaValidation.value === null) {
      setBannerMessage({
        type: 'error',
        title: 'Invalid Farm Area',
        detail:
          areaValidation.errorMessage ??
          'Please enter a valid farm area in hectares.',
      });
      return;
    }
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const areaHa = areaValidation.value;
      const center = lookupDistrictCenter(farmStateCode, farmDistrictName);
      const calibrated = buildCalibratedParcelPolygon({
        centerLat: center.lat,
        centerLon: center.lon,
        targetAreaHectares: Number.isFinite(areaHa) && areaHa > 0 ? areaHa : 1,
        parcelIndexOffset: farms.length,
      });

      const created = await apiClient.createFarm(session, {
        farmName: nameCheck.normalizedName,
        stateCode: farmStateCode,
        districtName: farmDistrictName,
        talukaName: farmTalukaName,
        villageName: farmVillageName,
        declaredAreaHectares: areaHa,
        boundaryGeoJson: calibrated.polygon,
        areaDiscrepancyAcknowledged: true,
        notes: farmNotesInput.trim() || undefined,
      });

      setFarms((prev) => [
        created,
        ...prev.filter((f) => f.farmId !== created.farmId),
      ]);
      setSelectedFarmId(created.farmId);
      setActiveModal(null);
      setActiveScreen('FARM_DETAIL');
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Farm Added',
        detail:
          created.feedback?.nextStepHint ??
          `Your farm "${created.farmName}" has been saved. Next step: add your 7/12 land parcel.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Please Check Farm Details',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please enter a valid farm name, village, and area in hectares.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditFarmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !selectedFarm) return;
    const nameCheck = validateAndNormalizeFarmName(farmNameInput, locale);
    if (!nameCheck.isValid) {
      setBannerMessage({
        type: 'error',
        title: nameCheck.title,
        detail: nameCheck.farmerFriendlyMessage,
      });
      return;
    }
    const areaValidation = validateKrishiSetuNumericField(
      'FARM_AREA_HECTARES',
      farmAreaHaInput
    );
    if (!areaValidation.isValid || areaValidation.value === null) {
      setBannerMessage({
        type: 'error',
        title: 'Invalid Farm Area',
        detail:
          areaValidation.errorMessage ??
          'Please enter a valid farm area in hectares.',
      });
      return;
    }
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.updateFarm(session, selectedFarm.farmId, {
        farmName: nameCheck.normalizedName,
        districtName: farmDistrictName,
        talukaName: farmTalukaName,
        villageName: farmVillageName,
        declaredAreaHectares: areaValidation.value,
        farmStatus: farmStatusInput,
        notes: farmNotesInput.trim(),
      });

      setFarms((prev) =>
        prev.map((f) => (f.farmId === updated.farmId ? updated : f))
      );
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: updated.feedback?.message ?? 'Farm Updated',
        detail:
          updated.feedback?.nextStepHint ??
          `Updated details for "${updated.farmName}".`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Update Farm',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the farm name and area.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateParcelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const parentFarm =
      farms.find((f) => f.farmId === parcelFarmIdInput) ?? selectedFarm;
    if (!parentFarm) return;

    const areaValidation = validateKrishiSetuNumericField(
      'PARCEL_AREA_HECTARES',
      parcelAreaHaInput
    );
    if (!areaValidation.isValid || areaValidation.value === null) {
      setBannerMessage({
        type: 'error',
        title: 'Invalid Land Parcel Area',
        detail:
          areaValidation.errorMessage ??
          'Please enter a valid land parcel area in hectares.',
      });
      return;
    }

    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const areaHa = areaValidation.value;
      const created = await apiClient.createParcel(session, {
        farmId: parentFarm.farmId,
        parcelName: parcelNameInput.trim(),
        stateCode: parentFarm.location.stateCode,
        districtName: parentFarm.location.districtName,
        talukaName: parentFarm.location.talukaName,
        villageName: parentFarm.location.villageName,
        surveyOrGatNumber: parcelSurveyInput.trim(),
        declaredAreaHectares: areaHa,
        boundaryGeoJson: createParcelBoundaryPreview.polygon,
        areaDiscrepancyAcknowledged: true,
        initialStatus: parcelInitialMode,
        landownerDisplayName:
          parcelLandownerName.trim() || session.displayName,
        relationshipType: parcelRelationshipType,
        grantLandownerOperationalAccess: parcelGrantOperational,
        grantLandownerFinancialAccess: parcelGrantFinancial,
      });

      setParcels((prev) => [
        created,
        ...prev.filter((p) => p.parcelId !== created.parcelId),
      ]);
      setSelectedFarmId(parentFarm.farmId);
      setSelectedParcelId(created.parcelId);
      setActiveModal(null);
      setActiveScreen('PARCEL_DETAIL');
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Land Parcel Saved',
        detail:
          created.feedback?.nextStepHint ??
          `Saved "${created.parcelName}" (Survey/Gat ${created.surveyOrGatNumber}). You can now add cultivation plots.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Check Land Parcel Details',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the parcel name, 7/12 survey number, and land area.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditParcelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !selectedParcel) return;
    const areaValidation = validateKrishiSetuNumericField(
      'PARCEL_AREA_HECTARES',
      parcelAreaHaInput
    );
    if (!areaValidation.isValid || areaValidation.value === null) {
      setBannerMessage({
        type: 'error',
        title: 'Invalid Land Parcel Area',
        detail:
          areaValidation.errorMessage ??
          'Please enter a valid land parcel area in hectares.',
      });
      return;
    }
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const areaHa = areaValidation.value;
      const center = lookupDistrictCenter(
        selectedParcel.location.stateCode,
        selectedParcel.location.districtName
      );
      const calibrated = buildCalibratedParcelPolygon({
        centerLat: center.lat,
        centerLon: center.lon,
        targetAreaHectares: areaHa,
      });

      const updated = await apiClient.updateParcel(
        session,
        selectedParcel.parcelId,
        {
          parcelName: parcelNameInput.trim(),
          surveyOrGatNumber: parcelSurveyInput.trim(),
          declaredAreaHectares: areaHa,
          boundaryGeoJson: calibrated.polygon,
          areaDiscrepancyAcknowledged: true,
        }
      );

      setParcels((prev) =>
        prev.map((p) => (p.parcelId === updated.parcelId ? updated : p))
      );
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: updated.feedback?.message ?? 'Land Parcel Updated',
        detail:
          updated.feedback?.nextStepHint ??
          `Updated "${updated.parcelName}" (Survey/Gat ${updated.surveyOrGatNumber}).`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Update Land Parcel',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the land parcel details.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleParcelStatusTransition = async (
    parcel: LandParcelResponseDto,
    targetStatus: 'PROVISIONAL' | 'VERIFIED' | 'DISPUTED',
    disputeNote?: string
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.updateParcel(session, parcel.parcelId, {
        targetLifecycleStatus: targetStatus,
        disputeReason: disputeNote,
      });
      setParcels((prev) =>
        prev.map((p) => (p.parcelId === updated.parcelId ? updated : p))
      );
      setBannerMessage({
        type: 'success',
        title: updated.feedback?.message ?? 'Land Status Updated',
        detail:
          updated.feedback?.nextStepHint ??
          `Land status updated to ${updated.farmerFriendlyStatusBadge}.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Status Change Not Allowed',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Unable to update land status.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckMarketplaceReadiness = async (
    parcel: LandParcelResponseDto
  ) => {
    if (!session) return;
    setBannerMessage(null);
    try {
      await apiClient.checkParcelWorkflowEligibility(
        session,
        parcel.parcelId,
        'MARKETPLACE_LISTING'
      );
      setBannerMessage({
        type: 'success',
        title: 'Eligible for Marketplace & Organic Certification',
        detail: `"${parcel.parcelName}" (Survey/Gat ${parcel.surveyOrGatNumber}) is verified and ready for produce marketplace listings and organic certification.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'info',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Verification Needed for Marketplace',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'This land parcel can be used for daily farming and plots, but marketplace selling requires record verification first.',
      });
    }
  };

  const handleCreatePlotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !parentParcelForPlotModal || !createPlotBoundaryPreview) {
      return;
    }
    const plotNameCheck = validateAndNormalizePlotName(plotNameInput, locale);
    if (!plotNameCheck.isValid) {
      setBannerMessage({
        type: 'error',
        title: plotNameCheck.title,
        detail: plotNameCheck.farmerFriendlyMessage,
      });
      return;
    }
    const candidateKey = computeCanonicalPlotNameKey(
      plotNameCheck.normalizedName
    );
    const duplicateInParcel = plots.find(
      (p) =>
        p.parcelId === parentParcelForPlotModal.parcelId &&
        p.plotStatus !== 'ARCHIVED' &&
        computeCanonicalPlotNameKey(p.plotName) === candidateKey
    );
    if (duplicateInParcel) {
      const dupErr = buildDuplicatePlotNameErrorMessage(
        plotNameCheck.normalizedName,
        locale
      );
      setBannerMessage({
        type: 'error',
        title: dupErr.title,
        detail: dupErr.farmerFriendlyMessage,
      });
      return;
    }

    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const areaHa = Number.parseFloat(plotAreaHaInput);
      const created = await apiClient.createPlot(session, {
        farmId: parentParcelForPlotModal.farmId,
        parcelId: parentParcelForPlotModal.parcelId,
        plotName: plotNameCheck.normalizedName,
        declaredAreaHectares: areaHa,
        boundaryGeoJson: createPlotBoundaryPreview.polygon,
        areaDiscrepancyAcknowledged: true,
        soilType: plotSoilType,
        irrigationSource: plotIrrigationSource,
        initialStatus:
          plotStatusInput === 'ARCHIVED' ? 'ACTIVE' : plotStatusInput,
      });

      setPlots((prev) => [
        created,
        ...prev.filter((p) => p.plotId !== created.plotId),
      ]);
      setSelectedFarmId(parentParcelForPlotModal.farmId);
      setSelectedParcelId(parentParcelForPlotModal.parcelId);
      setActiveModal(null);
      setActiveScreen('PARCEL_DETAIL');
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Cultivation Plot Saved',
        detail:
          created.feedback?.nextStepHint ??
          `Created plot "${created.plotName}" (${created.computedAreaHectares} ha).`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Please Check Plot Section',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please select a plot section that does not overlap an existing plot inside this land parcel.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditPlotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !editingPlotId) return;
    const plotNameCheck = validateAndNormalizePlotName(plotNameInput, locale);
    if (!plotNameCheck.isValid) {
      setBannerMessage({
        type: 'error',
        title: plotNameCheck.title,
        detail: plotNameCheck.farmerFriendlyMessage,
      });
      return;
    }
    const editingPlot = plots.find((p) => p.plotId === editingPlotId);
    if (editingPlot) {
      const candidateKey = computeCanonicalPlotNameKey(
        plotNameCheck.normalizedName
      );
      const duplicateInParcel = plots.find(
        (p) =>
          p.parcelId === editingPlot.parcelId &&
          p.plotId !== editingPlotId &&
          p.plotStatus !== 'ARCHIVED' &&
          computeCanonicalPlotNameKey(p.plotName) === candidateKey
      );
      if (duplicateInParcel) {
        const dupErr = buildDuplicatePlotNameErrorMessage(
          plotNameCheck.normalizedName,
          locale
        );
        setBannerMessage({
          type: 'error',
          title: dupErr.title,
          detail: dupErr.farmerFriendlyMessage,
        });
        return;
      }
    }

    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.updatePlot(session, editingPlotId, {
        plotName: plotNameCheck.normalizedName,
        soilType: plotSoilType,
        irrigationSource: plotIrrigationSource,
        plotStatus: plotStatusInput,
      });

      setPlots((prev) =>
        prev.map((p) => (p.plotId === updated.plotId ? updated : p))
      );
      setActiveModal(null);
      setEditingPlotId(null);
      setBannerMessage({
        type: 'success',
        title: updated.feedback?.message ?? 'Plot Updated',
        detail:
          updated.feedback?.nextStepHint ??
          `Updated plot "${updated.plotName}" (${updated.farmerFriendlyStatusLabel}).`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Update Plot',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the plot name and details.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================================================
  // WU-P0-33: CROP CYCLE & FARM ACTIVITY WORKFLOW HANDLERS
  // ==========================================================================
  const openStartCropModal = (targetPlotId?: string) => {
    if (plots.length === 0) {
      openCreatePlotModal(selectedParcel?.parcelId);
      return;
    }
    setSelectedPlotIdForCrop(targetPlotId ?? plots[0]?.plotId ?? null);
    setBannerMessage(null);
    setActiveModal('START_CROP');
  };

  const openRecordActivityModal = (
    targetPlotId?: string | null,
    targetCropCycleId?: string | null
  ) => {
    setSelectedPlotIdForCrop(targetPlotId ?? null);
    setSelectedCropCycleIdForActivity(targetCropCycleId ?? null);
    setBannerMessage(null);
    setActiveModal('RECORD_ACTIVITY');
  };

  const openActivityTimelineModal = (
    targetCropCycleId?: string,
    targetPlotId?: string
  ) => {
    setSelectedCropCycleIdForActivity(targetCropCycleId ?? null);
    setSelectedPlotIdForCrop(targetPlotId ?? null);
    setBannerMessage(null);
    setActiveModal('ACTIVITY_TIMELINE');
  };

  const handleStartCropSubmit = async (dto: CreateCropCycleRequestDto) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const created = await apiClient.createCropCycle(session, dto);
      setCropCycles((prev) => [
        created,
        ...prev.filter((c) => c.cropCycleId !== created.cropCycleId),
      ]);
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Crop Cycle Started',
        detail:
          created.feedback?.nextStepHint ??
          `Started "${created.cropName}" (${created.farmerFriendlyStatusLabel}). You can now record farming activities.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Please Check Crop Details',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the crop name, sowing date, and plot status.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecordActivitySubmit = async (
    dto: CreateFarmActivityRequestDto,
    options?: { readonly keepOpenForMediaUpload?: boolean }
  ): Promise<FarmActivityResponseDto | void> => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);

    if (!isOnline) {
      enqueuePendingOfflineActivity(session.tenantId, dto);
      setPendingOfflineActivities(
        loadPendingOfflineActivities(session.tenantId)
      );
      setActiveModal(null);
      setIsSubmitting(false);
      setBannerMessage({
        type: 'info',
        title: t.offlineQueuedBadge,
        detail:
          'Your farming activity was saved offline on this device and will synchronize without duplicates when connection returns.',
      });
      return;
    }

    try {
      const created = await apiClient.recordActivity(session, dto);
      setActivities((prev) => [
        created,
        ...prev.filter((a) => a.activityId !== created.activityId),
      ]);
      if (!options?.keepOpenForMediaUpload) {
        setActiveModal(null);
      }
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Farming Activity Saved',
        detail:
          created.feedback?.nextStepHint ??
          `Recorded ${created.farmerFriendlyTypeLabel} on ${created.activityDate}.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
      return created;
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Save Activity',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the activity details and try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUploadActivityMediaFile = async (
    activityId: string,
    file: File,
    options: ActivityBinaryMediaUploadOptions
  ): Promise<ActivityPhotoResponseDto | void> => {
    if (!session) return;
    const uploaded = await apiClient.uploadActivityMediaBinary(
      session,
      activityId,
      file,
      {
        fileName: file.name,
        mimeType: file.type,
        caption: options.caption,
        durationSeconds: options.durationSeconds,
        clientUploadId: options.clientUploadId,
        onProgress: options.onProgress,
        signal: options.signal,
      }
    );
    setActivities((prev) =>
      prev.map((act) => {
        if (act.activityId !== activityId) return act;
        const alreadyExists = act.photos.some(
          (p) => p.photoId === uploaded.photoId
        );
        return {
          ...act,
          photos: alreadyExists
            ? act.photos.map((p) =>
                p.photoId === uploaded.photoId ? uploaded : p
              )
            : [...act.photos, uploaded],
        };
      })
    );
    void loadAllWorkspaceData(session, { silent: true });
    setBannerMessage({
      type: 'success',
      title:
        uploaded.mediaType === 'VIDEO'
          ? 'Video Uploaded Successfully'
          : 'Photo Uploaded Successfully',
      detail: `Attached "${uploaded.originalFileName || uploaded.fileName}" to your farming activity.`,
    });
    return uploaded;
  };

  const handleCompleteCropCycle = async (cropCycleId: string) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const completed = await apiClient.completeCropCycle(session, cropCycleId);
      setCropCycles((prev) =>
        prev.map((c) =>
          c.cropCycleId === completed.cropCycleId ? completed : c
        )
      );
      setBannerMessage({
        type: 'success',
        title: completed.feedback?.message ?? 'Harvest Completed',
        detail:
          completed.feedback?.nextStepHint ??
          `Crop "${completed.cropName}" marked as completed. The plot is ready for the next season.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Complete Crop',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Unable to complete the crop cycle right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSyncOfflineActivities = async () => {
    if (!session) return;
    const queue = loadPendingOfflineActivities(session.tenantId);
    if (queue.length === 0) return;

    setIsSubmitting(true);
    try {
      for (const item of queue) {
        await apiClient.recordActivity(session, item.payload);
        removePendingOfflineActivity(session.tenantId, item.clientActivityId);
      }
      await loadAllWorkspaceData(session, { silent: true });
      setBannerMessage({
        type: 'success',
        title: 'Offline Activities Synchronized',
        detail: `Synchronized ${queue.length} pending farming activity record(s) to your farm diary.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title: 'Sync Interrupted',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Some offline activities could not be synced yet. They remain safely queued.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================================================
  // GC-06.1: DELETE, ARCHIVE, CANCEL & CLOSE LIFECYCLE HANDLERS
  // ==========================================================================
  const handleDeleteActivityMedia = async (
    activityId: string,
    mediaId: string,
    reason?: string
  ): Promise<void> => {
    if (!session) return;
    const result = await apiClient.deleteActivityMedia(
      session,
      activityId,
      mediaId,
      reason
    );
    setActivities((prev) =>
      prev.map((act) =>
        act.activityId === activityId
          ? {
              ...act,
              photos: act.photos.filter((p) => p.photoId !== mediaId),
            }
          : act
      )
    );
    setBannerMessage({
      type: 'success',
      title:
        result.mediaType === 'VIDEO'
          ? 'Activity Video Deleted'
          : 'Activity Photo Deleted',
      detail: `Removed "${result.fileName}" from your farming activity.`,
    });
    void loadAllWorkspaceData(session, { silent: true });
  };

  const handleArchiveFarmActivity = async (
    activityId: string,
    reason?: string
  ): Promise<void> => {
    if (!session) return;
    await apiClient.archiveActivity(session, activityId, reason);
    setActivities((prev) => prev.filter((a) => a.activityId !== activityId));
    setBannerMessage({
      type: 'success',
      title: 'Farming Activity Removed',
      detail:
        'The erroneous farming activity has been archived out of your active timeline and logged in the audit trail.',
    });
    void loadAllWorkspaceData(session, { silent: true });
  };

  const requestArchiveFarm = (farm: FarmResponseDto) => {
    setLifecycleConfirmError(null);
    setPendingLifecycleConfirm({
      kind: 'ARCHIVE_FARM',
      id: farm.farmId,
      title: 'Archive Farm?',
      entityLabel: `${farm.farmName} (${farm.publicDisplayId})`,
      description:
        'Archiving moves this farm out of active operations while keeping historical audit records intact. Archiving is blocked if active land parcels, plots, crop cycles, or open produce lots still exist.',
      confirmButtonLabel: 'Archive Farm',
      tone: 'warning',
    });
  };

  const requestArchiveParcel = (parcel: LandParcelResponseDto) => {
    setLifecycleConfirmError(null);
    setPendingLifecycleConfirm({
      kind: 'ARCHIVE_PARCEL',
      id: parcel.parcelId,
      title: 'Archive Land Parcel?',
      entityLabel: `${parcel.parcelName} · Survey ${parcel.surveyOrGatNumber}`,
      description:
        'Archiving retires this land parcel from active cultivation while preserving historical land records. All child plots and active crop cycles must be archived or completed first.',
      confirmButtonLabel: 'Archive Parcel',
      tone: 'warning',
    });
  };

  const requestArchivePlot = (plot: PlotResponseDto) => {
    setLifecycleConfirmError(null);
    setPendingLifecycleConfirm({
      kind: 'ARCHIVE_PLOT',
      id: plot.plotId,
      title: 'Archive Cultivation Plot?',
      entityLabel: `${plot.plotName} (${plot.computedAreaHectares.toFixed(2)} ha)`,
      description:
        'Archiving retires this plot from active cultivation while preserving historical records. Active crop cycles and open produce lots must be finished or closed first.',
      confirmButtonLabel: 'Archive Plot',
      tone: 'warning',
    });
  };

  const requestCancelCropCycle = (crop: CropCycleResponseDto) => {
    setLifecycleConfirmError(null);
    setPendingLifecycleConfirm({
      kind: 'CANCEL_CROP',
      id: crop.cropCycleId,
      title: 'Cancel Crop Cycle?',
      entityLabel: `${crop.cropName}${crop.varietyOrSeedName ? ` (${crop.varietyOrSeedName})` : ''} · Sown ${crop.sowingDate}`,
      description:
        'Cancelling marks this crop cycle as cancelled and removes it from active crops. If harvests have already been recorded, please use Complete Crop instead.',
      confirmButtonLabel: 'Cancel Crop',
      tone: 'danger',
    });
  };

  const requestCloseProduceLot = (lot: ProduceLotResponseDto) => {
    setLifecycleConfirmError(null);
    setPendingLifecycleConfirm({
      kind: 'CLOSE_LOT',
      id: lot.lotId,
      title: 'Close Produce Lot?',
      entityLabel: `${lot.lotCode} · ${lot.quantity} ${lot.unit} (${lot.cropName})`,
      description:
        'Closing marks this produce lot as Closed while preserving harvest quantity reconciliation and audit history. Reserved lots cannot be closed until released.',
      confirmButtonLabel: 'Close Lot',
      tone: 'warning',
    });
  };

  const executePendingLifecycleConfirm = async (reason?: string) => {
    if (!session || !pendingLifecycleConfirm || lifecycleConfirmBusy) return;
    setLifecycleConfirmBusy(true);
    setLifecycleConfirmError(null);
    try {
      const target = pendingLifecycleConfirm;
      if (target.kind === 'ARCHIVE_FARM') {
        const updated = await apiClient.archiveFarm(session, target.id, reason);
        setFarms((prev) =>
          prev.map((f) => (f.farmId === updated.farmId ? updated : f))
        );
        setBannerMessage({
          type: 'success',
          title: 'Farm Archived',
          detail: `"${updated.farmName}" has been archived and recorded in the audit log.`,
        });
      } else if (target.kind === 'ARCHIVE_PARCEL') {
        const updated = await apiClient.archiveParcel(
          session,
          target.id,
          reason
        );
        setParcels((prev) =>
          prev.map((p) => (p.parcelId === updated.parcelId ? updated : p))
        );
        setBannerMessage({
          type: 'success',
          title: 'Land Parcel Archived',
          detail: `"${updated.parcelName}" has been archived and recorded in the audit log.`,
        });
      } else if (target.kind === 'ARCHIVE_PLOT') {
        const updated = await apiClient.archivePlot(session, target.id, reason);
        setPlots((prev) =>
          prev.map((p) => (p.plotId === updated.plotId ? updated : p))
        );
        setBannerMessage({
          type: 'success',
          title: 'Plot Archived',
          detail: `"${updated.plotName}" has been archived and recorded in the audit log.`,
        });
      } else if (target.kind === 'CANCEL_CROP') {
        const updated = await apiClient.cancelCropCycle(
          session,
          target.id,
          reason,
          reason
        );
        setCropCycles((prev) =>
          prev.map((c) => (c.cropCycleId === updated.cropCycleId ? updated : c))
        );
        setBannerMessage({
          type: 'success',
          title: 'Crop Cycle Cancelled',
          detail: `"${updated.cropName}" has been marked as cancelled.`,
        });
      } else if (target.kind === 'CLOSE_LOT') {
        const updated = await apiClient.closeProduceLot(
          session,
          target.id,
          reason
        );
        setProduceLots((prev) =>
          prev.map((l) => (l.lotId === updated.lotId ? updated : l))
        );
        setBannerMessage({
          type: 'success',
          title: 'Produce Lot Closed',
          detail: `Lot "${updated.lotCode}" is now closed while preserving harvest yield reconciliation.`,
        });
      }
      setPendingLifecycleConfirm(null);
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setLifecycleConfirmError(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Could not complete this action. Please check dependencies and retry.'
      );
    } finally {
      setLifecycleConfirmBusy(false);
    }
  };

  // ==========================================================================
  // WU-P0-34: HARVEST & PRODUCE LOT WORKFLOW HANDLERS
  // ==========================================================================
  const openRecordHarvestModal = (
    targetPlotId?: string,
    targetCropCycleId?: string
  ) => {
    if (cropCycles.length === 0) {
      openStartCropModal(targetPlotId);
      return;
    }
    setEditingHarvest(null);
    setSelectedPlotIdForCrop(targetPlotId ?? cropCycles[0]?.plotId ?? null);
    setSelectedCropCycleIdForActivity(
      targetCropCycleId ?? cropCycles[0]?.cropCycleId ?? null
    );
    setBannerMessage(null);
    setActiveModal('RECORD_HARVEST');
  };

  const openEditHarvestModal = (harvest: HarvestRecordResponseDto) => {
    setEditingHarvest(harvest);
    setSelectedPlotIdForCrop(harvest.plotId);
    setSelectedCropCycleIdForActivity(harvest.cropCycleId);
    setBannerMessage(null);
    setActiveModal('EDIT_HARVEST');
  };

  const openCreateProduceLotModal = (targetHarvestId?: string) => {
    if (harvests.length === 0) {
      openRecordHarvestModal();
      return;
    }
    setEditingProduceLot(null);
    setSelectedHarvestIdForLot(
      targetHarvestId ?? harvests[0]?.harvestId ?? null
    );
    setBannerMessage(null);
    setActiveModal('CREATE_PRODUCE_LOT');
  };

  const openEditProduceLotModal = (lot: ProduceLotResponseDto) => {
    setEditingProduceLot(lot);
    setSelectedHarvestIdForLot(lot.harvestId);
    setBannerMessage(null);
    setActiveModal('EDIT_PRODUCE_LOT');
  };

  const openUpdateLotStorageModal = (lot: ProduceLotResponseDto) => {
    setStorageTargetLot(lot);
    setBannerMessage(null);
    setActiveModal('UPDATE_LOT_STORAGE');
  };

  const handleRecordHarvestSubmit = async (
    dto: CreateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto | null> => {
    if (!session) return null;
    setIsSubmitting(true);
    setBannerMessage(null);

    if (editingHarvest) {
      try {
        const updated = await apiClient.updateHarvest(
          session,
          editingHarvest.harvestId,
          {
            harvestDate: dto.harvestDate,
            harvestType: dto.harvestType,
            quantity: dto.quantity,
            unit: dto.unit,
            estimatedQualityGrade: dto.estimatedQualityGrade,
            harvestingMethod: dto.harvestingMethod,
            labourCount: dto.labourCount,
            harvestCostInr: dto.harvestCostInr,
            harvestNotes: dto.harvestNotes,
            photos: dto.photos,
          }
        );
        setHarvests((prev) =>
          prev.map((h) => (h.harvestId === updated.harvestId ? updated : h))
        );
        setEditingHarvest(null);
        setActiveModal(null);
        setBannerMessage({
          type: 'success',
          title: updated.feedback?.message ?? 'Harvest Updated',
          detail:
            updated.feedback?.nextStepHint ??
            `Updated harvest record for ${updated.cropName}.`,
        });
        void loadAllWorkspaceData(session, { silent: true });
        return updated;
      } catch (err) {
        setBannerMessage({
          type: 'error',
          title:
            err instanceof FarmerApiClientError
              ? err.title
              : 'Could Not Update Harvest',
          detail:
            err instanceof FarmerApiClientError
              ? err.farmerFriendlyMessage
              : 'Please check the updated harvest quantity and date.',
        });
        return null;
      } finally {
        setIsSubmitting(false);
      }
    }

    if (!isOnline) {
      enqueuePendingOfflineHarvest(session.tenantId, dto);
      setPendingOfflineHarvests(
        loadPendingOfflineHarvests(session.tenantId)
      );
      setActiveModal(null);
      setIsSubmitting(false);
      setBannerMessage({
        type: 'info',
        title: t.offlineQueuedBadge,
        detail:
          'Your harvest record was saved offline on this device and will synchronize without duplicates when connection returns.',
      });
      return null;
    }

    try {
      const created = await apiClient.createHarvest(session, dto);
      setHarvests((prev) => [
        created,
        ...prev.filter((h) => h.harvestId !== created.harvestId),
      ]);
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Harvest Recorded',
        detail:
          created.feedback?.nextStepHint ??
          `Recorded ${created.quantity} ${created.unit} of ${created.cropName}.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
      return created;
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Save Harvest',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the harvest date, quantity, and unit.',
      });
      return null;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateProduceLotSubmit = async (
    dto: CreateProduceLotRequestDto
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const created = await apiClient.createProduceLot(session, dto);
      setProduceLots((prev) => [
        created,
        ...prev.filter((l) => l.lotId !== created.lotId),
      ]);
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: created.feedback?.message ?? 'Produce Lot Created',
        detail:
          created.feedback?.nextStepHint ??
          `Created lot ${created.publicDisplayId} (${created.quantity} ${created.unit}).`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Check Lot Quantity',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please make sure the lot quantity does not exceed the remaining harvest balance.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateProduceLotSubmit = async (
    lotId: string,
    dto: UpdateProduceLotRequestDto
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.updateProduceLot(session, lotId, dto);
      setProduceLots((prev) =>
        prev.map((l) => (l.lotId === updated.lotId ? updated : l))
      );
      setEditingProduceLot(null);
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: updated.feedback?.message ?? 'Produce Lot Updated',
        detail:
          updated.feedback?.nextStepHint ??
          `Updated lot ${updated.publicDisplayId} (${updated.farmerFriendlyStatusLabel}).`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Update Produce Lot',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the lot quantity and quality details.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateProduceLotStorageSubmit = async (
    lotId: string,
    dto: UpdateProduceLotStorageRequestDto
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.updateProduceLotStorage(
        session,
        lotId,
        dto
      );
      setProduceLots((prev) =>
        prev.map((l) => (l.lotId === updated.lotId ? updated : l))
      );
      setStorageTargetLot(null);
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: updated.feedback?.message ?? 'Storage Details Saved',
        detail:
          updated.feedback?.nextStepHint ??
          `Saved storage information for ${updated.publicDisplayId}.`,
      });
      void loadAllWorkspaceData(session, { silent: true });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Could Not Save Storage Details',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Please check the storage type, location, and date.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSyncOfflineHarvests = async () => {
    if (!session) return;
    const queue = loadPendingOfflineHarvests(session.tenantId);
    if (queue.length === 0) return;

    setIsSubmitting(true);
    try {
      for (const item of queue) {
        await apiClient.createHarvest(session, item.payload);
        removePendingOfflineHarvest(session.tenantId, item.clientHarvestId);
      }
      await loadAllWorkspaceData(session);
      setBannerMessage({
        type: 'success',
        title: 'Offline Harvests Synchronized',
        detail: `Synchronized ${queue.length} pending harvest record(s).`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title: 'Harvest Sync Interrupted',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Some offline harvest records could not be synced yet. They remain safely queued.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ==========================================================================
  // GC-07: FARMER MARKETPLACE WORKFLOW HANDLERS
  // ==========================================================================
  const refreshMarketplaceData = useCallback(
    async (activeSession: ActiveFarmerSession) => {
      if (typeof apiClient.getMarketplaceDashboard !== 'function') return;
      try {
        const [mktDashboard, eligibleLots] = await Promise.all([
          apiClient.getMarketplaceDashboard(activeSession),
          apiClient.getEligibleProduceLots(activeSession),
        ]);
        if (mktDashboard?.summary) {
          setMarketplaceDashboard(mktDashboard);
        }
        setEligibleProduceLots(Array.isArray(eligibleLots) ? eligibleLots : []);
        setOfflineMarketplaceDrafts(
          loadOfflineMarketplaceDrafts(activeSession.tenantId)
        );
      } catch {
        // Ignore silent refresh failures
      }
    },
    [apiClient]
  );

  const openCreateMarketplaceListingModal = (produceLotId?: string) => {
    setSelectedLotIdForListing(produceLotId ?? null);
    setEditingMarketplaceListing(null);
    setActiveModal('CREATE_LISTING');
  };

  const openEditMarketplaceListingModal = (
    listing: MarketplaceListingResponseDto
  ) => {
    setEditingMarketplaceListing(listing);
    setSelectedLotIdForListing(listing.produceLotId);
    setActiveModal('EDIT_LISTING');
  };

  const handleCreateMarketplaceListingSubmit = async (
    dto: CreateMarketplaceListingRequestDto,
    queuedFiles: readonly File[]
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const created = await apiClient.createMarketplaceListing(session, dto);
      let uploadedCount = 0;
      for (const file of queuedFiles) {
        try {
          await apiClient.uploadMarketplaceListingMediaBinary(
            session,
            created.id,
            file
          );
          uploadedCount += 1;
        } catch {
          // Keep created listing intact even if one optional media upload fails
        }
      }
      setActiveModal(null);
      setActiveScreen('MARKETPLACE');
      setBannerMessage({
        type: 'success',
        title: created.farmerFeedback?.message ?? 'Produce Listing Saved',
        detail:
          uploadedCount > 0
            ? `${created.farmerFeedback?.nextStepHint ?? `Saved ${created.listingCode}.`} Uploaded ${uploadedCount} produce media file(s).`
            : (created.farmerFeedback?.nextStepHint ??
              `Saved produce listing ${created.listingCode}.`),
      });
      await refreshMarketplaceData(session);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateMarketplaceListingSubmit = async (
    listingId: string,
    dto: UpdateMarketplaceListingRequestDto,
    queuedFiles: readonly File[]
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.updateMarketplaceListing(
        session,
        listingId,
        dto
      );
      for (const file of queuedFiles) {
        try {
          await apiClient.uploadMarketplaceListingMediaBinary(
            session,
            listingId,
            file
          );
        } catch {
          // Non-fatal optional media error
        }
      }
      setEditingMarketplaceListing(null);
      setActiveModal(null);
      setBannerMessage({
        type: 'success',
        title: updated.farmerFeedback?.message ?? 'Produce Listing Updated',
        detail:
          updated.farmerFeedback?.nextStepHint ??
          `Updated listing ${updated.listingCode}.`,
      });
      await refreshMarketplaceData(session);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTransitionMarketplaceListing = async (
    listing: MarketplaceListingResponseDto,
    action: MarketplaceLifecycleAction,
    reason?: string
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.transitionMarketplaceListingStatus(
        session,
        listing.id,
        { action, reason }
      );
      setBannerMessage({
        type: 'success',
        title: updated.farmerFeedback?.message ?? 'Listing Status Updated',
        detail:
          updated.farmerFeedback?.nextStepHint ??
          `Listing ${updated.listingCode} is now ${updated.listingStatus}.`,
      });
      await refreshMarketplaceData(session);
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Status Change Blocked',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not update listing status.',
      });
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleModerateMarketplaceListing = async (
    listing: MarketplaceListingResponseDto,
    decision: 'APPROVE' | 'REJECT',
    notes?: string
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const updated = await apiClient.moderateMarketplaceListing(
        session,
        listing.id,
        { decision, moderationNotes: notes }
      );
      setBannerMessage({
        type: 'success',
        title:
          decision === 'APPROVE' ? 'Listing Approved & Published' : 'Listing Rejected',
        detail:
          updated.farmerFeedback?.nextStepHint ??
          `Updated moderation decision for ${updated.listingCode}.`,
      });
      await refreshMarketplaceData(session);
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError
            ? err.title
            : 'Moderation Not Permitted',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not moderate this listing.',
      });
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteMarketplaceListing = async (
    listing: MarketplaceListingResponseDto,
    reason?: string
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    setBannerMessage(null);
    try {
      const res = await apiClient.deleteMarketplaceListing(
        session,
        listing.id,
        reason
      );
      setBannerMessage({
        type: 'success',
        title: 'Draft Listing Deleted',
        detail: res.farmerFeedback.nextStepHint,
      });
      await refreshMarketplaceData(session);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteMarketplaceListingMedia = async (
    listingId: string,
    mediaId: string,
    reason?: string
  ) => {
    if (!session) return;
    const res = await apiClient.deleteMarketplaceListingMedia(
      session,
      listingId,
      mediaId,
      reason
    );
    setBannerMessage({
      type: 'success',
      title: 'Listing Media Removed',
      detail: res.farmerFeedback.nextStepHint,
    });
    if (editingMarketplaceListing?.id === listingId) {
      const refreshed = await apiClient.getMarketplaceListing(
        session,
        listingId
      );
      setEditingMarketplaceListing(refreshed);
    }
    await refreshMarketplaceData(session);
  };

  const handleSaveOfflineMarketplaceDraft = (
    draft: PendingOfflineMarketplaceDraft
  ) => {
    const next = saveOfflineMarketplaceDraft(draft);
    setOfflineMarketplaceDrafts(next);
    setBannerMessage({
      type: 'info',
      title: 'Offline Listing Draft Saved',
      detail:
        'Saved safely on this device. You can review and sync it when network connectivity returns.',
    });
  };

  const handleSyncOfflineMarketplaceDraft = async (
    draft: PendingOfflineMarketplaceDraft
  ) => {
    if (!session) return;
    setIsSubmitting(true);
    try {
      const created = await apiClient.createMarketplaceListing(
        session,
        draft.payload
      );
      const remaining = removeOfflineMarketplaceDraft(
        session.tenantId,
        draft.clientListingId
      );
      setOfflineMarketplaceDrafts(remaining);
      setBannerMessage({
        type: 'success',
        title: 'Offline Listing Draft Synced',
        detail: `Synchronized ${created.listingCode} cleanly to your Marketplace drafts.`,
      });
      await refreshMarketplaceData(session);
    } catch (err) {
      setBannerMessage({
        type: 'error',
        title:
          err instanceof FarmerApiClientError ? err.title : 'Draft Sync Failed',
        detail:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not sync offline draft yet. It remains safely saved.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDiscardOfflineMarketplaceDraft = (clientListingId: string) => {
    if (!session) return;
    const remaining = removeOfflineMarketplaceDraft(
      session.tenantId,
      clientListingId
    );
    setOfflineMarketplaceDrafts(remaining);
  };

  const formatSoilLabel = (code: string): string => {
    switch (code) {
      case 'BLACK_COTTON_REGUR':
        return t.soilBlackCotton;
      case 'RED_LOAM':
        return t.soilRedLoam;
      case 'ALLUVIAL_RIVER':
        return t.soilAlluvial;
      case 'LATERITE':
        return t.soilLaterite;
      default:
        return code;
    }
  };

  const formatIrrigationLabel = (code: string): string => {
    switch (code) {
      case 'DRIP_IRRIGATION':
        return t.irrigationDrip;
      case 'WELL_BOREWELL':
        return t.irrigationWell;
      case 'CANAL_WATER':
        return t.irrigationCanal;
      case 'RAINFED':
        return t.irrigationRainfed;
      default:
        return code;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 md:pb-12">
      {/* ====================================================================
          TOP BAR CONTRACT (3 Zones separated by gap-8: Brand | 4 Nav Links | 1 Primary CTA)
          ==================================================================== */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-md sm:px-6">
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            setActiveScreen('HOME');
          }}
          className="font-display text-lg font-bold tracking-tight text-emerald-950 whitespace-nowrap shrink-0"
        >
          {t.brandName}
        </a>

        {session ? (
          isTransporterMode ? (
            <div className="flex items-center gap-3 text-sm font-semibold text-emerald-900">
              <span>{t.transporterPortalTitle}</span>
            </div>
          ) : isBuyerMode ? (
            <>
              <nav
                aria-label="Buyer Navigation"
                className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
              >
                {(
                  [
                    { key: 'HOME', label: t.buyerNavHome },
                    { key: 'SEARCH', label: t.buyerNavSearch },
                    { key: 'SAVED', label: t.buyerNavSaved },
                    { key: 'ENQUIRIES', label: t.buyerNavEnquiries },
                    { key: 'ORDERS', label: t.buyerNavOrders },
                    { key: 'PROFILE', label: t.buyerNavProfile },
                  ] as const
                ).map((item) => (
                  <a
                    key={item.key}
                    href={`#buyer-${item.key.toLowerCase()}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setBuyerActiveTab(item.key);
                    }}
                    className={`transition-colors whitespace-nowrap shrink-0 ${
                      buyerActiveTab === item.key
                        ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setBuyerActiveTab('SEARCH')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 whitespace-nowrap shrink-0"
                >
                  <Search className="h-4 w-4" />
                  <span>{t.buyerNavSearch}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <nav
                aria-label="Primary Navigation"
                className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
              >
                <a
                  href="#home"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('HOME');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'HOME'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navHome}
                </a>
                <a
                  href="#farms"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('FARMS_LIST');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'FARMS_LIST' || activeScreen === 'FARM_DETAIL'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navFarms}
                </a>
                <a
                  href="#parcels"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('PARCELS_LIST');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'PARCELS_LIST' ||
                    activeScreen === 'PARCEL_DETAIL'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navParcels}
                </a>
                <a
                  href="#plots"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('PLOTS_LIST');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'PLOTS_LIST'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navPlots}
                </a>
                <a
                  href="#produce-lots"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('PRODUCE_LOTS');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'PRODUCE_LOTS'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navProduceLots}
                </a>
                <a
                  href="#marketplace"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('MARKETPLACE');
                    if (session) void refreshMarketplaceData(session);
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'MARKETPLACE'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navMarketplace}
                </a>
                <a
                  href="#organic-certification"
                  data-testid="nav-organic-certification"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('ORGANIC_CERTIFICATION');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'ORGANIC_CERTIFICATION'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navOrganicCertification}
                </a>
                <a
                  href="#agri-inputs"
                  data-testid="nav-agri-inputs"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('AGRI_INPUTS');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'AGRI_INPUTS'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navAgriInputs}
                </a>
                <a
                  href="#fpo-platform"
                  data-testid="nav-fpo-platform"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('FPO_PLATFORM');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'FPO_PLATFORM'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navFpoGroups}
                </a>
                <a
                  href="#subscriptions"
                  data-testid="nav-subscriptions"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('SUBSCRIPTIONS');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'SUBSCRIPTIONS'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navSubscriptions}
                </a>
                <a
                  href="#disputes"
                  data-testid="nav-disputes"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('DISPUTES');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'DISPUTES'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navDisputes}
                </a>
                <a
                  href="#notifications"
                  data-testid="nav-notifications"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('NOTIFICATIONS');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'NOTIFICATIONS'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navNotifications}
                </a>
                <a
                  href="#weather"
                  data-testid="nav-weather"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveScreen('WEATHER');
                  }}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    activeScreen === 'WEATHER'
                      ? 'text-emerald-900 font-semibold underline decoration-emerald-700 decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {t.navWeather}
                </a>
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                {session.canManageFarms !== false && (
                  <button
                    type="button"
                    onClick={openCreateFarmModal}
                    className="min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
                  >
                    {t.ctaAddFarm}
                  </button>
                )}
              </div>
            </>
          )
        ) : (
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-900">
            <ShieldCheck className="h-4 w-4 text-emerald-800" />
            <span>+91 Mobile OTP Login</span>
          </div>
        )}
      </header>

      {/* ====================================================================
          WORKSPACE UTILITY BAR (Language Switcher & Farmer Profile / Offline Indicator)
          ==================================================================== */}
      <div className="border-b border-slate-200/80 bg-white px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-600">
              {t.languageLabel}:
            </span>
            <div
              role="group"
              aria-label="Select Language"
              className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            >
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'hi', label: 'हिन्दी' },
                  { code: 'mr', label: 'मराठी' },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleLocaleSwitch(lang.code)}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    locale === lang.code
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <PWAInstallAction t={t} />

            <span aria-hidden="true">·</span>

            <span className="flex items-center gap-1.5">
              {isOnline ? (
                <>
                  <Wifi
                    className="h-3.5 w-3.5 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>{t.connectionOnline}</span>
                </>
              ) : (
                <>
                  <WifiOff
                    className="h-3.5 w-3.5 text-amber-700"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-amber-800">
                    {t.connectionOffline}
                  </span>
                </>
              )}
            </span>

            {session && (
              <>
                <span aria-hidden="true">·</span>
                <InAppNotificationBell
                  session={session}
                  apiClient={apiClient}
                  t={t}
                  locale={locale}
                  onOpenNotificationCentre={
                    !isBuyerMode && !isTransporterMode
                      ? () => setActiveScreen('NOTIFICATIONS')
                      : undefined
                  }
                  onSelectNotification={(notif) => {
                    const nType =
                      notif && typeof notif.notificationType === 'string'
                        ? notif.notificationType
                        : '';
                    const isLogisticsNotif =
                      nType.startsWith('SHIPMENT_') ||
                      nType.startsWith('TRANSPORTER_') ||
                      nType.startsWith('PICKUP_') ||
                      nType.startsWith('DELIVERY_') ||
                      nType.startsWith('PARTIAL_DELIVERY_');
                    const isCommercialNotif =
                      nType.startsWith('RFQ_') ||
                      nType.startsWith('QUOTATION_') ||
                      nType.startsWith('ORDER_');
                    const isReminderOrCropNotif =
                      nType.includes('REMINDER') ||
                      nType.startsWith('CROP_CYCLE_') ||
                      nType.startsWith('FARM_ACTIVITY_') ||
                      nType.startsWith('IRRIGATION_') ||
                      nType.startsWith('FERTILISER_') ||
                      nType.startsWith('PEST_') ||
                      nType === 'HARVEST_RECORDED' ||
                      nType === 'FPO_GROUP_ANNOUNCEMENT_POSTED';
                    if (isTransporterMode) {
                      return;
                    }
                    if (isBuyerMode) {
                      setBuyerActiveTab(
                        isCommercialNotif || isLogisticsNotif
                          ? 'ORDERS'
                          : 'ENQUIRIES'
                      );
                    } else if (isReminderOrCropNotif) {
                      setActiveScreen('NOTIFICATIONS');
                    } else {
                      setFarmerMarketplaceInitialSubTab(
                        isLogisticsNotif
                          ? 'LOGISTICS'
                          : isCommercialNotif
                            ? 'COMMERCE'
                            : 'INCOMING_ENQUIRIES'
                      );
                      setActiveScreen('MARKETPLACE');
                      void refreshMarketplaceData(session);
                    }
                  }}
                />
                {!isBuyerMode && !isTransporterMode && (
                  <button
                    type="button"
                    onClick={() => void loadAllWorkspaceData(session)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        isLoadingData ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Refresh</span>
                  </button>
                )}

                {/* Account / Profile Menu Trigger (Consolidated Single Account Menu) */}
                <div className="relative">
                  <button
                    type="button"
                    data-testid="account-profile-menu-btn"
                    aria-expanded={showAccountMenu}
                    onClick={() => setShowAccountMenu((prev) => !prev)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-emerald-800" />
                    <span data-testid="active-farmer-summary">
                      {session.displayName}
                      {!isBuyerMode && !isTransporterMode && selectedFarm
                        ? ` · ${selectedFarm.farmName}`
                        : isBuyerMode
                          ? ` · ${t.signInAsBuyerTab}`
                          : isTransporterMode
                            ? ` · ${t.signInAsTransporterTab}`
                            : ''}
                    </span>
                  </button>

                  {showAccountMenu && (
                    <div
                      data-testid="account-profile-dropdown"
                      className="right-0 top-11 z-40 mt-1 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:absolute"
                    >
                      <div className="border-b border-slate-100 pb-3">
                        <p
                          data-testid="account-menu-user-name"
                          className="font-display text-sm font-bold text-slate-900"
                        >
                          {session.displayName}
                        </p>
                        <p
                          data-testid="account-menu-masked-phone"
                          className="mt-0.5 text-xs text-slate-600 tabular-nums"
                        >
                          {session.phoneE164
                            ? `+91 ******${session.phoneE164.slice(-4)}`
                            : 'Verified Mobile'}{' '}
                          · {session.publicDisplayId}
                        </p>
                        <div className="mt-2 space-y-1">
                          <p
                            data-testid="account-menu-current-farm-role"
                            className="inline-block rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-950"
                          >
                            {isTransporterMode
                              ? `${session.workspaceName} (${t.signInAsTransporterTab})`
                              : isBuyerMode
                                ? `${session.workspaceName} (${t.signInAsBuyerTab})`
                                : selectedFarm
                                  ? `${selectedFarm.farmName} (${selectedFarm.myFarmRoleLabel ?? 'Farm Owner'})`
                                  : `${session.workspaceName} (No Active Farm Yet)`}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Workspace: {session.workspaceName}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2">
                        {!isBuyerMode &&
                          !isTransporterMode &&
                          switchableAuthorizedFarms.length > 1 && (
                            <button
                              type="button"
                              data-testid="open-farm-selection-screen-btn"
                              onClick={() => {
                                setShowAccountMenu(false);
                                setShowFarmSelectionScreen(true);
                              }}
                              className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
                            >
                              Switch Active Farm (
                              {switchableAuthorizedFarms.length} Farms)
                            </button>
                          )}

                        {!isBuyerMode && !isTransporterMode && (
                          <button
                            type="button"
                            data-testid="switch-farmer-btn"
                            onClick={() => {
                              setShowAccountMenu(false);
                              setActiveModal('SWITCH_FARMER');
                            }}
                            className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-950"
                          >
                            {t.switchFarmerButton}
                          </button>
                        )}

                        {isBuyerMode ? (
                          <button
                            type="button"
                            data-testid="switch-to-farmer-mode-btn"
                            onClick={() =>
                              void handleSwitchToFarmerModeFromMenu()
                            }
                            className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
                          >
                            {t.switchToFarmerModeButton}
                          </button>
                        ) : !isTransporterMode ? (
                          <button
                            type="button"
                            data-testid="switch-to-buyer-mode-btn"
                            onClick={() => void handleSwitchToBuyerModeClick()}
                            className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
                          >
                            {t.switchToBuyerModeButton}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          data-testid="logout-btn"
                          onClick={() => void handleSignOut()}
                          className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
                        >
                          {t.logoutButton}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ====================================================================
          MAIN CONTENT CONTAINER
          ==================================================================== */}
      <main
        data-failed-panels={failedDashboardPanels.join(',')}
        className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8"
      >
        {bannerMessage && (
          <div
            role="status"
            aria-live="polite"
            className={`mb-6 flex items-start justify-between gap-4 rounded-2xl border p-4 ${
              bannerMessage.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-950'
                : bannerMessage.type === 'info'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            <div className="flex items-start gap-3">
              <CheckCircle2
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  bannerMessage.type === 'error'
                    ? 'text-red-700'
                    : bannerMessage.type === 'info'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              />
              <div>
                <p className="text-sm font-semibold">{bannerMessage.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed">
                  {bannerMessage.detail}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {bannerMessage.retryAction && (
                <button
                  type="button"
                  data-testid="retry-load-records-btn"
                  disabled={isLoadingData}
                  onClick={bannerMessage.retryAction}
                  className="min-h-[36px] rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
                >
                  {locale === 'hi'
                    ? 'पुनः प्रयास करें'
                    : locale === 'mr'
                      ? 'पुन्हा प्रयत्न करा'
                      : 'Retry'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg px-2 text-xs font-semibold hover:bg-black/5 whitespace-nowrap shrink-0"
              >
                {locale === 'hi' ? 'बंद करें' : locale === 'mr' ? 'बंद करा' : 'Close'}
              </button>
            </div>
          </div>
        )}

        {/* ==================================================================
            VIEW 0: FARMER SIGN-IN / ONBOARDING (When no session is active)
            ================================================================== */}
        {!session ? (
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            <div className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-3xl border border-slate-200 bg-emerald-950 text-white lg:col-span-7">
              {!heroImgBroken ? (
                <img
                  src={HERO_SUNRISE_IMAGE}
                  alt="Sunrise over green Indian terraced farmland in Maharashtra"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgBroken(true)}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-950" />
              )}
              <div className="relative z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6 sm:p-8">
                <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
                  {t.signInHeading}
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-100 sm:text-base">
                  {t.signInSubheading}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-emerald-100">
                  <span>7/12 Survey &amp; Gat Records</span>
                  <span aria-hidden="true">·</span>
                  <span>English, हिन्दी &amp; मराठी</span>
                  <span aria-hidden="true">·</span>
                  <span>Crop Plot Boundaries</span>
                </div>
              </div>
            </div>

            <div
              id="farmer-signin-card"
              className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5"
            >
              {/* GC-08/GC-11: Role Mode Toggle (Farmer | Buyer | Transporter) */}
              <div
                role="tablist"
                aria-label="Sign-In Account Type"
                className="mb-4 grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={signInMode === 'FARMER'}
                  data-testid="signin-mode-farmer-tab"
                  onClick={() => {
                    setSignInMode('FARMER');
                    setOtpChallengeId(null);
                    setDemoOtpBanner(null);
                    setOtpDeliveryError(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold transition ${
                    signInMode === 'FARMER'
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {t.signInAsFarmerTab}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={signInMode === 'BUYER'}
                  data-testid="signin-mode-buyer-tab"
                  onClick={() => {
                    setSignInMode('BUYER');
                    setOtpChallengeId(null);
                    setDemoOtpBanner(null);
                    setOtpDeliveryError(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold transition ${
                    signInMode === 'BUYER'
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {t.signInAsBuyerTab}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={signInMode === 'TRANSPORTER'}
                  data-testid="signin-mode-transporter-tab"
                  onClick={() => {
                    setSignInMode('TRANSPORTER');
                    setOtpChallengeId(null);
                    setDemoOtpBanner(null);
                    setOtpDeliveryError(null);
                  }}
                  className={`min-h-[42px] rounded-xl text-xs font-bold transition ${
                    signInMode === 'TRANSPORTER'
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {t.signInAsTransporterTab}
                </button>
              </div>

              <div className="mb-4">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {signInMode === 'TRANSPORTER'
                    ? t.transporterRegistrationHeading
                    : signInMode === 'BUYER'
                      ? t.buyerRegistrationHeading
                      : t.startUsingKrishiSetu}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {signInMode === 'TRANSPORTER'
                    ? t.transporterRegistrationSubtitle
                    : signInMode === 'BUYER'
                      ? t.buyerRegistrationSubtitle
                      : otpChallengeId
                        ? isExistingUserOtpFlow
                          ? 'Existing farmer account found. Enter your 6-digit OTP to sign in.'
                          : 'New farmer registration. Enter your full name and 6-digit OTP to create your account.'
                        : 'Sign in with your Indian mobile number (+91) and 6-digit OTP.'}
                </p>
              </div>

              <form
                onSubmit={
                  signInMode === 'TRANSPORTER'
                    ? otpChallengeId
                      ? handleVerifyTransporterOtpSubmit
                      : handleRequestTransporterOtpSubmit
                    : signInMode === 'BUYER'
                      ? otpChallengeId
                        ? handleVerifyBuyerOtpSubmit
                        : handleRequestBuyerOtpSubmit
                      : otpChallengeId
                        ? handleVerifyOtpAndSignInSubmit
                        : handleRequestOtpSubmit
                }
                className="space-y-4"
              >
                <div>
                  <label
                    htmlFor="signin-phone"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    {t.mobileNumberLabel} *
                  </label>
                  <input
                    id="signin-phone"
                    type="tel"
                    required
                    disabled={Boolean(otpChallengeId)}
                    value={signInPhone}
                    onChange={(e) => setSignInPhone(e.target.value)}
                    placeholder="+91 10-digit mobile number"
                    className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none disabled:bg-slate-100"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    {t.mobileNumberHint}
                  </p>
                </div>

                {signInMode === 'FARMER' &&
                  otpChallengeId &&
                  isExistingUserOtpFlow === false && (
                    <div
                      data-testid="new-user-registration-fields"
                      className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4"
                    >
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-950">
                        New Farmer Account Registration
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        This mobile number is not yet registered. Enter your full name below. After signing in, you can create your farm or access a farm where the owner added your mobile number.
                      </p>
                      <div className="mt-3">
                        <label
                          htmlFor="signin-farmer-name"
                          className="block text-sm font-semibold text-slate-800"
                        >
                          {t.farmerNameLabel} *
                        </label>
                        <input
                          id="signin-farmer-name"
                          data-testid="signin-farmer-name-input"
                          type="text"
                          required
                          value={signInName}
                          onChange={(e) => setSignInName(e.target.value)}
                          placeholder={t.farmerNamePlaceholder}
                          className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                {signInMode === 'BUYER' && otpChallengeId && (
                  <div
                    data-testid="buyer-registration-fields"
                    className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-800">
                        {t.buyerFullNameLabel}
                      </label>
                      <input
                        type="text"
                        data-testid="buyer-signin-name-input"
                        value={signInName}
                        onChange={(e) => setSignInName(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {t.buyerTypeLabel}
                        </label>
                        <select
                          data-testid="buyer-signin-type-select"
                          value={buyerSignInType}
                          onChange={(e) =>
                            setBuyerSignInType(e.target.value as BuyerType)
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          {(
                            [
                              'INDIVIDUAL',
                              'RETAILER',
                              'WHOLESALER',
                              'FOOD_PROCESSOR',
                              'EXPORTER',
                              'RESTAURANT_HOTEL',
                              'INSTITUTIONAL_BUYER',
                              'OTHER',
                            ] as const
                          ).map((bt) => (
                            <option key={bt} value={bt}>
                              {getBuyerTypeLabel(bt, t)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {t.buyerEmailOptionalLabel}
                        </label>
                        <input
                          type="email"
                          value={buyerSignInEmail}
                          onChange={(e) => setBuyerSignInEmail(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    {buyerSignInType !== 'INDIVIDUAL' && (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-800">
                            {t.buyerBusinessNameOptionalLabel}
                          </label>
                          <input
                            type="text"
                            value={buyerSignInBusinessName}
                            onChange={(e) =>
                              setBuyerSignInBusinessName(e.target.value)
                            }
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-800">
                            {t.buyerGstinOptionalLabel}
                          </label>
                          <input
                            type="text"
                            value={buyerSignInGstin}
                            onChange={(e) => setBuyerSignInGstin(e.target.value)}
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-800">
                          {t.buyerStateLabel}
                        </label>
                        <input
                          type="text"
                          value={buyerSignInState}
                          onChange={(e) => setBuyerSignInState(e.target.value)}
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-800">
                          {t.buyerDistrictLabel}
                        </label>
                        <input
                          type="text"
                          value={buyerSignInDistrict}
                          onChange={(e) =>
                            setBuyerSignInDistrict(e.target.value)
                          }
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-800">
                          {t.buyerTalukaCityLabel}
                        </label>
                        <input
                          type="text"
                          value={buyerSignInTaluka}
                          onChange={(e) => setBuyerSignInTaluka(e.target.value)}
                          className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {signInMode === 'TRANSPORTER' && otpChallengeId && (
                  <div
                    data-testid="transporter-registration-fields"
                    className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/50 p-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-800">
                        {t.transporterNameLabel} *
                      </label>
                      <input
                        type="text"
                        required
                        data-testid="transporter-signin-name-input"
                        value={signInName}
                        onChange={(e) => setSignInName(e.target.value)}
                        placeholder="Sahyadri Agro Transport"
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {t.transporterEntityTypeLabel}
                        </label>
                        <select
                          value={transporterSignInEntityType}
                          onChange={(e) =>
                            setTransporterSignInEntityType(
                              e.target.value as TransporterEntityType
                            )
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="INDIVIDUAL">Individual Driver</option>
                          <option value="COMPANY">Transport Company</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {t.operatingRegionsLabel}
                        </label>
                        <input
                          type="text"
                          value={transporterSignInRegions}
                          onChange={(e) =>
                            setTransporterSignInRegions(e.target.value)
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {otpDeliveryError && (
                  <div
                    data-testid="otp-delivery-error-banner"
                    role="alert"
                    className="rounded-2xl border border-red-300 bg-red-50 p-4 text-red-950"
                  >
                    <p className="text-xs font-bold uppercase tracking-wide text-red-900">
                      {otpDeliveryError.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-red-900">
                      {otpDeliveryError.message}
                    </p>
                    <button
                      type="button"
                      data-testid="otp-delivery-retry-btn"
                      disabled={isSubmitting}
                      onClick={() => void handleRequestOtpSubmit()}
                      className="mt-3 inline-flex min-h-[40px] items-center justify-center rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                    >
                      Retry Sending OTP
                    </button>
                  </div>
                )}

                {otpChallengeId && (
                  <div
                    data-testid="otp-verification-panel"
                    className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4"
                  >
                    {demoOtpBanner && (
                      <div
                        data-testid="mock-demo-otp-banner"
                        className="rounded-xl border border-amber-300 bg-amber-100/90 p-3 text-amber-950"
                      >
                        <p
                          data-testid="mock-demo-otp-label"
                          className="text-xs font-bold uppercase tracking-wide text-amber-900"
                        >
                          {demoOtpBanner.label}
                        </p>
                        <p className="mt-1 text-xs text-amber-900">
                          Enter this 6-digit code manually in the box below to
                          verify (valid for 5 minutes):
                        </p>
                        <p
                          data-testid="mock-demo-otp-code"
                          className="mt-1.5 inline-block rounded-lg border border-amber-400 bg-white px-3 py-1 font-mono text-lg font-extrabold tracking-widest text-amber-950"
                        >
                          {demoOtpBanner.code}
                        </p>
                      </div>
                    )}

                    {otpDeliveryStatus === 'SMS_ACCEPTED_BY_PROVIDER' && (
                      <div
                        data-testid="sms-otp-confirmed-banner"
                        className="rounded-xl border border-emerald-300 bg-emerald-100/80 p-3 text-emerald-950"
                      >
                        <p className="text-xs font-bold text-emerald-950">
                          OTP sent to your registered mobile number
                        </p>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="signin-otp-code"
                        className="block text-sm font-bold text-emerald-950"
                      >
                        {t.otpCodeLabel} *
                      </label>
                      <input
                        id="signin-otp-code"
                        data-testid="signin-otp-input"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        value={otpCodeInput}
                        onChange={(e) =>
                          setOtpCodeInput(
                            e.target.value.replace(/[^0-9]/g, '').slice(0, 6)
                          )
                        }
                        placeholder={t.otpCodePlaceholder}
                        className="mt-1.5 w-full min-h-[46px] rounded-xl border border-emerald-400 bg-white px-3.5 py-2 text-base font-bold tracking-widest text-slate-900 tabular-nums focus:border-emerald-800 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        disabled={otpResendCooldownSec > 0 || isSubmitting}
                        onClick={() => void handleRequestOtpSubmit()}
                        className="min-h-[36px] font-semibold text-emerald-900 underline disabled:no-underline disabled:opacity-50"
                      >
                        {otpResendCooldownSec > 0
                          ? `${t.resendOtpWaitLabel} ${otpResendCooldownSec}s`
                          : t.resendOtpButton}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOtpChallengeId(null);
                          setIsExistingUserOtpFlow(null);
                          setOtpCodeInput('');
                          setDemoOtpBanner(null);
                          setOtpDeliveryStatus(null);
                          setOtpDeliveryError(null);
                          setSignInName('');
                        }}
                        className="min-h-[36px] font-semibold text-slate-700 underline hover:text-slate-950"
                      >
                        {t.changeMobileNumberButton}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="signin-primary-submit-btn"
                  disabled={isSubmitting}
                  className="w-full min-h-[48px] rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {isSubmitting
                    ? t.savingLabel
                    : otpChallengeId
                      ? t.verifyOtpAndSignInButton
                      : t.sendOtpButton}
                </button>
              </form>
            </div>
          </div>
        ) : isTransporterMode ? (
          /* ==================================================================
             GC-11: DEDICATED AUTHENTICATED TRANSPORTER PORTAL
             ================================================================== */
          <LogisticsFulfilmentHub
            role="TRANSPORTER"
            session={session}
            apiClient={apiClient}
            locale={locale}
            t={t}
            isOnline={isOnline}
          />
        ) : isBuyerMode ? (
          /* ==================================================================
             GC-08: AUTHENTICATED BUYER MARKETPLACE EXPERIENCE
             ================================================================== */
          <BuyerMarketplaceWorkspace
            session={session}
            apiClient={apiClient}
            t={t}
            locale={locale}
            activeTab={buyerActiveTab}
            onTabChange={setBuyerActiveTab}
            onSessionUpdated={(nextSession, bannerTitle, bannerDetail) => {
              saveFarmerSession(nextSession);
              setSession(nextSession);
              setActiveScreen('HOME');
              setBannerMessage({
                type: 'success',
                title: bannerTitle,
                detail: bannerDetail,
              });
            }}
          />
        ) : showFarmSelectionScreen && switchableAuthorizedFarms.length > 1 ? (
          /* ==================================================================
             GC-03: MULTI-FARM WORKER / SERVANT FARM SELECTION SCREEN
             ================================================================== */
          <section
            data-testid="multi-farm-selection-screen"
            className="mx-auto max-w-3xl rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="border-b border-slate-100 pb-4">
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                {session.displayName} · {session.publicDisplayId}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                Select Which Farm You Are Working On Today
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Your mobile account is authorized on {switchableAuthorizedFarms.length} farms. Tap a farm below to open its plots, crops, daily activities, and harvest records. You can switch between farms at any time.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {switchableAuthorizedFarms.map((farm) => {
                const isActive =
                  selectedFarm?.farmId === farm.farmId ||
                  session.activeFarmId === farm.farmId;
                return (
                  <div
                    key={farm.farmId}
                    data-testid={`authorized-farm-card-${farm.farmId}`}
                    className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                      isActive
                        ? 'border-emerald-800 bg-emerald-50/60'
                        : 'border-slate-200 bg-slate-50/40 hover:border-emerald-300 hover:bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2
                          data-testid={`authorized-farm-name-${farm.farmId}`}
                          className="font-display text-lg font-bold text-slate-900"
                        >
                          {farm.farmName}
                        </h2>
                        <span
                          data-testid={`authorized-farm-role-${farm.farmId}`}
                          className="rounded-lg bg-emerald-800 px-2.5 py-0.5 text-xs font-semibold text-white shrink-0"
                        >
                          {farm.roleLabel ?? farm.myFarmRoleLabel}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1 text-xs text-slate-700">
                        <p data-testid={`authorized-farm-owner-${farm.farmId}`}>
                          <span className="font-semibold text-slate-900">
                            Farm Owner:
                          </span>{' '}
                          {farm.ownerDisplayName}
                        </p>
                        <p
                          data-testid={`authorized-farm-location-${farm.farmId}`}
                        >
                          <span className="font-semibold text-slate-900">
                            Location:
                          </span>{' '}
                          {farm.villageName}, {farm.talukaName},{' '}
                          {farm.districtName}
                        </p>
                        <p className="text-slate-500 tabular-nums">
                          {farm.publicDisplayId} ·{' '}
                          {farm.declaredAreaHectares.toFixed(2)} ha
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSubmitting}
                      data-testid={`choose-authorized-farm-btn-${farm.farmId}`}
                      onClick={() => void handleSelectAuthorizedFarm(farm)}
                      className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                    >
                      Open {farm.farmName}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          /* ==================================================================
             AUTHENTICATED FARMER APPLICATION SCREENS
             ================================================================== */
          <div className="space-y-8">
             {/* ==============================================================
                SCREEN 1: HOME SCREEN
                ============================================================== */}
            {activeScreen === 'HOME' && (
              <div className="space-y-8">
                {/* GC-02.2 / GC-03: Post-Login Farm Selection Bar when user has multiple authorized farms */}
                {switchableAuthorizedFarms.length > 1 && (
                  <section
                    data-testid="active-farm-selector-banner"
                    className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                          Select Active Farm ({switchableAuthorizedFarms.length} Authorized Farms)
                        </p>
                        <p className="text-xs text-slate-600">
                          Choose the farm you want to work on right now. Each farm shows its owner, village location, and your assigned role.
                        </p>
                      </div>
                      {selectedFarm && (
                        <span className="rounded-lg bg-emerald-800 px-3 py-1 text-xs font-semibold text-white">
                          Working on: {selectedFarm.farmName} (
                          {selectedFarm.myFarmRoleLabel ?? 'Farm Owner'})
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {switchableAuthorizedFarms.map((farm) => {
                        const isSelected =
                          selectedFarm?.farmId === farm.farmId;
                        return (
                          <button
                            key={farm.farmId}
                            type="button"
                            data-testid={`select-active-farm-btn-${farm.farmId}`}
                            onClick={() => {
                              if (
                                farm.tenantId !== session.tenantId ||
                                session.sessionToken
                              ) {
                                void handleSelectAuthorizedFarm(farm);
                              } else {
                                setSelectedFarmId(farm.farmId);
                              }
                            }}
                            className={`flex flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                              isSelected
                                ? 'border-emerald-800 bg-white shadow-xs'
                                : 'border-emerald-200/80 bg-white/70 hover:bg-white'
                            }`}
                          >
                            <div className="flex w-full items-start justify-between gap-2">
                              <span className="font-display text-sm font-bold text-slate-900">
                                {farm.farmName}
                              </span>
                              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-950">
                                {farm.roleLabel}
                              </span>
                            </div>
                            <span className="mt-1 text-xs text-slate-600">
                              Owner: {farm.ownerDisplayName} · {farm.villageName},{' '}
                              {farm.districtName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Welcome Banner + Summary Strip */}
                <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
                  <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
                    <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
                      <div>
                        <p className="text-xs font-medium text-emerald-800">
                          {session.workspaceName} · {session.publicDisplayId}
                          {selectedFarm?.myFarmRoleLabel
                            ? ` · ${selectedFarm.myFarmRoleLabel}`
                            : ''}
                        </p>
                        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                          {t.welcomeGreeting}, {session.displayName}
                        </h1>
                        <p className="mt-2 max-w-xl text-sm text-slate-600 sm:text-base">
                          {t.homeTagline}
                        </p>
                      </div>

                      {/* Primary Quick Actions (Add Farm, Add Land, Add Plot) */}
                      <div className="mt-6">
                        <p className="mb-2.5 text-xs font-semibold text-slate-500">
                          {t.quickActionsHeading}
                        </p>
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={openCreateFarmModal}
                            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 whitespace-nowrap shrink-0"
                          >
                            <Plus className="h-4 w-4" />
                            <span>{t.actionAddFarm}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openCreateParcelModal()}
                            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <FolderPlus className="h-4 w-4 text-emerald-800" />
                            <span>{t.actionAddParcel}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openCreatePlotModal()}
                            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <Sprout className="h-4 w-4 text-emerald-800" />
                            <span>{t.actionAddPlot}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="relative min-h-[220px] bg-emerald-950 lg:col-span-5">
                      {!heroImgBroken ? (
                        <img
                          src={HERO_SUNRISE_IMAGE}
                          alt="Green irrigated farmland at sunrise"
                          referrerPolicy="no-referrer"
                          onError={() => setHeroImgBroken(true)}
                          className="h-full w-full object-cover lg:h-full"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-900 to-teal-950 p-6 text-white">
                          <Tractor className="h-12 w-12 opacity-60" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4-Column Farm Summary Strip (Full-width below hero split) */}
                  <div className="grid grid-cols-2 gap-4 border-t border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-4 sm:p-6">
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        {t.summaryFarms}
                      </p>
                      <p
                        data-testid="home-farm-count"
                        className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums"
                      >
                        {farms.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        {t.summaryParcels}
                        {selectedFarm && farms.length > 1
                          ? ` (${selectedFarm.farmName})`
                          : ''}
                      </p>
                      <p
                        data-testid="home-parcel-count"
                        className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums"
                      >
                        {selectedFarm
                          ? parcelsForSelectedFarm.length
                          : parcels.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        {t.summaryPlots}
                        {selectedFarm && farms.length > 1
                          ? ` (${selectedFarm.farmName})`
                          : ''}
                      </p>
                      <p
                        data-testid="home-plot-count"
                        className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums"
                      >
                        {selectedFarm
                          ? plotsForSelectedFarm.length
                          : plots.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        {t.summaryStatus}
                      </p>
                      <p className="mt-1 text-base font-semibold text-emerald-900">
                        {farms.length > 0
                          ? t.statusReady
                          : t.statusSetupNeeded}
                      </p>
                    </div>
                  </div>
                </section>

                {/* WU-P0-33: My Crops & Field Diary Section on Home Screen (Scoped to Selected Farm) */}
                <HomeMyCropsSection
                  t={t}
                  farms={selectedFarm ? [selectedFarm] : farms}
                  plots={selectedFarm ? plotsForSelectedFarm : plots}
                  cropCycles={
                    selectedFarm ? cropCyclesForSelectedFarm : cropCycles
                  }
                  activities={
                    selectedFarm ? activitiesForSelectedFarm : activities
                  }
                  pendingOfflineActivities={pendingOfflineActivities}
                  session={session}
                  apiClient={apiClient}
                  onOpenStartCrop={(plotId) => openStartCropModal(plotId)}
                  onOpenRecordActivity={(plotId, cropCycleId) =>
                    openRecordActivityModal(plotId, cropCycleId)
                  }
                  onOpenTimeline={(cropCycleId, plotId) =>
                    openActivityTimelineModal(cropCycleId, plotId)
                  }
                  onCompleteCropCycle={(cropCycleId) =>
                    void handleCompleteCropCycle(cropCycleId)
                  }
                  onCancelCropCycle={(crop) => requestCancelCropCycle(crop)}
                  onDeleteActivityMedia={handleDeleteActivityMedia}
                  onSyncOfflineActivities={() =>
                    void handleSyncOfflineActivities()
                  }
                />

                {/* WU-P0-34: Harvest & Produce Lots Section on Home Screen (Scoped to Selected Farm) */}
                <HomeHarvestProduceSection
                  t={t}
                  farms={selectedFarm ? [selectedFarm] : farms}
                  plots={selectedFarm ? plotsForSelectedFarm : plots}
                  cropCycles={
                    selectedFarm ? cropCyclesForSelectedFarm : cropCycles
                  }
                  harvests={selectedFarm ? harvestsForSelectedFarm : harvests}
                  produceLots={
                    selectedFarm ? produceLotsForSelectedFarm : produceLots
                  }
                  inventoryOverview={inventoryOverview}
                  pendingOfflineHarvests={pendingOfflineHarvests}
                  onOpenRecordHarvest={(plotId, cropCycleId) =>
                    openRecordHarvestModal(plotId, cropCycleId)
                  }
                  onOpenCreateProduceLot={(harvestId) =>
                    openCreateProduceLotModal(harvestId)
                  }
                  onOpenUpdateStorage={(lot) => openUpdateLotStorageModal(lot)}
                  onOpenManageProduceScreen={() =>
                    setActiveScreen('PRODUCE_LOTS')
                  }
                  onSyncOfflineHarvests={() =>
                    void handleSyncOfflineHarvests()
                  }
                />

                {/* My Farms Section */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {t.myFarmsHeading}
                    </h2>
                    <button
                      type="button"
                      onClick={openCreateFarmModal}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.actionAddFarm}</span>
                    </button>
                  </div>

                  {isLoadingData && farms.length === 0 ? (
                    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                      Loading your farm records...
                    </div>
                  ) : farms.length === 0 ? (
                    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center sm:p-10">
                      <Tractor className="mx-auto h-10 w-10 text-emerald-800" />
                      <h3 className="mt-3 font-display text-lg font-bold text-slate-900">
                        {t.emptyFarmsTitle}
                      </h3>
                      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                        {t.emptyFarmsDescription}
                      </p>
                      <button
                        type="button"
                        onClick={openCreateFarmModal}
                        className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-emerald-800 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                      >
                        <Plus className="h-4 w-4" />
                        <span>{t.actionAddFarm}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {farms.map((farm) => {
                        const farmParcelsCount = parcels.filter(
                          (p) => p.farmId === farm.farmId
                        ).length;
                        const farmPlotsCount = plots.filter(
                          (pl) => pl.farmId === farm.farmId
                        ).length;
                        return (
                          <div
                            key={farm.farmId}
                            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <h3 className="font-display text-lg font-bold text-slate-900">
                                    {farm.farmName}
                                  </h3>
                                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                                    <MapPin className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
                                    <span>
                                      {farm.location.villageName},{' '}
                                      {farm.location.talukaName},{' '}
                                      {farm.location.districtName} (
                                      {farm.location.stateCode})
                                    </span>
                                  </p>
                                </div>
                                  <span className="text-xs font-medium text-emerald-900">
                                    {farm.myFarmRoleLabel ?? farm.statusLabel}
                                  </span>
                                </div>

                                {/* Clean unboxed metadata with typographic separators */}
                                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600 tabular-nums">
                                  <span className="font-semibold text-slate-900">
                                    {farm.declaredAreaHectares.toFixed(2)}{' '}
                                    {t.unitHectares} (
                                    {hectaresToAcres(farm.declaredAreaHectares)}{' '}
                                    {t.unitAcres})
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {farmParcelsCount} {t.parcelsCountLabel}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {farmPlotsCount} {t.plotsCountLabel}
                                  </span>
                                </div>
                              </div>

                              <div className="mt-4 flex flex-wrap items-center gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedFarmId(farm.farmId);
                                    setActiveScreen('FARM_DETAIL');
                                  }}
                                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                                >
                                  <span>{t.viewDetails}</span>
                                  <ChevronRight className="h-4 w-4" />
                                </button>
                                {farm.myPermissions?.canManageStaff !== false && (
                                  <button
                                    type="button"
                                    data-testid={`open-farm-staff-btn-${farm.farmId}`}
                                    onClick={() => {
                                      setSelectedFarmId(farm.farmId);
                                      setActiveModal('MANAGE_FARM_STAFF');
                                    }}
                                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                    <span>Team &amp; Workers</span>
                                  </button>
                                )}
                                {farm.myPermissions?.canModifyParcelsAndPlots !==
                                  false && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditFarmModal(farm)}
                                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                      <span>{t.editDetails}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openCreateParcelModal(farm.farmId)
                                      }
                                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 whitespace-nowrap shrink-0"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      <span>{t.actionAddParcel}</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ==============================================================
                SCREEN 2: ALL FARMS LIST
                ============================================================== */}
            {activeScreen === 'FARMS_LIST' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('HOME')}
                      className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>{t.backToHome}</span>
                    </button>
                    <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                      {t.myFarmsHeading} ({farms.length})
                    </h1>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateFarmModal}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t.actionAddFarm}</span>
                  </button>
                </div>

                {farms.length === 0 ? (
                  <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
                    <p className="font-display text-lg font-bold text-slate-900">
                      {t.emptyFarmsTitle}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {t.emptyFarmsDescription}
                    </p>
                    <button
                      type="button"
                      onClick={openCreateFarmModal}
                      className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.actionAddFarm}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {farms.map((farm) => {
                      const farmParcelsCount = parcels.filter(
                        (p) => p.farmId === farm.farmId
                      ).length;
                      const farmPlotsCount = plots.filter(
                        (pl) => pl.farmId === farm.farmId
                      ).length;
                      return (
                        <div
                          key={farm.farmId}
                          className="rounded-2xl border border-slate-200 bg-white p-5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="font-display text-lg font-bold text-slate-900">
                                {farm.farmName}
                              </h2>
                              <p className="mt-1 text-xs text-slate-600">
                                {farm.location.villageName},{' '}
                                {farm.location.talukaName},{' '}
                                {farm.location.districtName} (
                                {farm.location.stateCode})
                              </p>
                            </div>
                            <span className="text-xs font-medium text-emerald-900">
                              {farm.statusLabel}
                            </span>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                            <span className="font-semibold text-slate-900">
                              {farm.declaredAreaHectares.toFixed(2)}{' '}
                              {t.unitHectares}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {farmParcelsCount} {t.parcelsCountLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {farmPlotsCount} {t.plotsCountLabel}
                            </span>
                          </div>

                          <div className="mt-4 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedFarmId(farm.farmId);
                                setActiveScreen('FARM_DETAIL');
                              }}
                              className="min-h-[44px] flex-1 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                            >
                              {t.viewDetails}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditFarmModal(farm)}
                              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {t.editDetails}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==============================================================
                SCREEN 3: FARM DETAILS (Farm Info + Land Parcels + Plots)
                ============================================================== */}
            {activeScreen === 'FARM_DETAIL' && selectedFarm && (
              <div className="space-y-8">
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveScreen('HOME')}
                    className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>{t.backToHome}</span>
                  </button>

                  <div className="mt-2 rounded-3xl border border-slate-200 bg-white p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          {selectedFarm.publicDisplayId} ·{' '}
                          {selectedFarm.statusLabel}
                        </p>
                        <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl">
                          {selectedFarm.farmName}
                        </h1>
                        <p className="mt-1 text-sm text-slate-600">
                          {selectedFarm.location.villageName},{' '}
                          {selectedFarm.location.talukaName},{' '}
                          {selectedFarm.location.districtName} (
                          {selectedFarm.location.stateCode})
                        </p>
                        {selectedFarm.notes && (
                          <p className="mt-1.5 text-xs text-slate-500">
                            {selectedFarm.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedFarm.myPermissions?.canManageStaff !==
                          false && (
                          <button
                            type="button"
                            data-testid="farm-detail-open-staff-btn"
                            onClick={() => setActiveModal('MANAGE_FARM_STAFF')}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                          >
                            <UserCheck className="h-4 w-4 text-emerald-800" />
                            <span>Farm Team &amp; Workers</span>
                          </button>
                        )}
                        {selectedFarm.myPermissions?.canModifyParcelsAndPlots !==
                          false && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditFarmModal(selectedFarm)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>{t.editDetails}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openCreateParcelModal(selectedFarm.farmId)
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                            >
                              <Plus className="h-4 w-4" />
                              <span>{t.addLandParcelButton}</span>
                            </button>
                            {selectedFarm.farmStatus !== 'ARCHIVED' && (
                              <button
                                type="button"
                                data-testid="farm-detail-archive-btn"
                                onClick={() => requestArchiveFarm(selectedFarm)}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Archive Farm</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-4">
                      <div>
                        <p className="text-xs text-slate-500">
                          {t.totalAreaHectaresLabel}
                        </p>
                        <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                          {selectedFarm.declaredAreaHectares.toFixed(2)}{' '}
                          {t.unitHectares} (
                          {hectaresToAcres(selectedFarm.declaredAreaHectares)}{' '}
                          {t.unitAcres})
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">
                          {t.summaryParcels}
                        </p>
                        <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                          {parcelsForSelectedFarm.length}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">
                          {t.summaryPlots}
                        </p>
                        <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                          {plotsForSelectedFarm.length}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">
                          Operational Authority
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-emerald-900">
                          {session.displayName}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Land Parcels inside this Farm */}
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {t.landParcelsHeading} ({parcelsForSelectedFarm.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => openCreateParcelModal(selectedFarm.farmId)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                    >
                      <span>{t.addLandParcelButton}</span>
                    </button>
                  </div>

                  {parcelsForSelectedFarm.length === 0 ? (
                    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
                      <Layers className="mx-auto h-9 w-9 text-emerald-800" />
                      <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                        {t.emptyParcelsTitle}
                      </h3>
                      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                        {t.emptyParcelsDescription}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          openCreateParcelModal(selectedFarm.farmId)
                        }
                        className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                      >
                        <span>{t.addLandParcelButton}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {parcelsForSelectedFarm.map((parcel) => {
                        const parcelPlots = plots.filter(
                          (pl) => pl.parcelId === parcel.parcelId
                        );
                        return (
                          <div
                            key={parcel.parcelId}
                            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-xs font-semibold text-emerald-900">
                                    {t.surveyLabelShort}{' '}
                                    {parcel.surveyOrGatNumber}
                                  </p>
                                  <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                                    {parcel.parcelName}
                                  </h3>
                                </div>
                                <span className="text-xs font-medium text-slate-700">
                                  {parcel.farmerFriendlyStatusBadge}
                                </span>
                              </div>

                              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                                <span className="font-semibold text-slate-900">
                                  {parcel.computedAreaHectares.toFixed(2)}{' '}
                                  {t.unitHectares} (
                                  {hectaresToAcres(parcel.computedAreaHectares)}{' '}
                                  {t.unitAcres})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{parcel.location.villageName}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {parcelPlots.length} {t.plotsCountLabel}
                                </span>
                              </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedParcelId(parcel.parcelId);
                                  setActiveScreen('PARCEL_DETAIL');
                                }}
                                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                              >
                                <span>{t.viewDetails}</span>
                                <ChevronRight className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditParcelModal(parcel)}
                                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>{t.editDetails}</span>
                              </button>
                              {parcel.eligibility
                                .canAddPlotsAndFarmOperations && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCreatePlotModal(parcel.parcelId)
                                  }
                                  className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 whitespace-nowrap shrink-0"
                                >
                                  <span>{t.addPlotButton}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Plots inside this Farm */}
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {t.plotsHeading} ({plotsForSelectedFarm.length})
                    </h2>
                    {parcelsForSelectedFarm.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          openCreatePlotModal(
                            parcelsForSelectedFarm[0]?.parcelId
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <span>{t.addPlotButton}</span>
                      </button>
                    )}
                  </div>

                  {plotsForSelectedFarm.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
                      {t.emptyPlotsDescription}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {plotsForSelectedFarm.map((plot) => {
                        const parentParcel = parcels.find(
                          (p) => p.parcelId === plot.parcelId
                        );
                        const plotCropCycles = cropCycles.filter(
                          (c) => c.plotId === plot.plotId
                        );
                        const plotActivities = activities.filter(
                          (a) => a.plotId === plot.plotId
                        );
                        return (
                          <div
                            key={plot.plotId}
                            className="rounded-2xl border border-slate-200 bg-white p-4"
                          >
                            <div className="flex items-center justify-between gap-4">
                              <div>
                                <h3 className="font-display text-base font-bold text-slate-900">
                                  {plot.plotName}
                                </h3>
                                <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                  {plot.computedAreaHectares.toFixed(2)}{' '}
                                  {t.unitHectares} ·{' '}
                                  {plot.farmerFriendlyStatusLabel}
                                  {parentParcel
                                    ? ` · ${parentParcel.parcelName}`
                                    : ''}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {formatSoilLabel(plot.soilType)} ·{' '}
                                  {formatIrrigationLabel(plot.irrigationSource)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => openEditPlotModal(plot)}
                                className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                              >
                                {t.editDetails}
                              </button>
                            </div>

                            <PlotCropAndActivitiesCard
                              t={t}
                              plot={plot}
                              plotCropCycles={plotCropCycles}
                              plotActivities={plotActivities}
                              onStartCropForPlot={(pId) =>
                                openStartCropModal(pId)
                              }
                              onRecordActivityForPlot={(pId, cId) =>
                                openRecordActivityModal(pId, cId)
                              }
                              onViewTimelineForPlot={(pId, cId) =>
                                openActivityTimelineModal(cId, pId)
                              }
                              onCompleteCropCycle={(cId) =>
                                void handleCompleteCropCycle(cId)
                              }
                            />

                            <PlotHarvestSummaryStrip
                              t={t}
                              plot={plot}
                              plotCropCycles={plotCropCycles}
                              plotHarvests={harvests.filter(
                                (h) => h.plotId === plot.plotId
                              )}
                              plotProduceLots={produceLots.filter(
                                (l) => l.plotId === plot.plotId
                              )}
                              onRecordHarvestForPlot={(pId, cId) =>
                                openRecordHarvestModal(pId, cId)
                              }
                              onCreateProduceLotForHarvest={(hId) =>
                                openCreateProduceLotModal(hId)
                              }
                              onOpenManageProduceForPlot={() =>
                                setActiveScreen('PRODUCE_LOTS')
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ==============================================================
                SCREEN 4: PARCEL DETAILS (Map + Status + Ownership + Plots)
                ============================================================== */}
            {activeScreen === 'PARCEL_DETAIL' && selectedParcel && (
              <div className="space-y-8">
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFarmId(selectedParcel.farmId);
                      setActiveScreen('FARM_DETAIL');
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>{t.backToFarm}</span>
                  </button>

                  <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="rounded-3xl border border-slate-200 bg-white p-6 lg:col-span-7">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-emerald-900">
                            {t.surveyLabelShort}{' '}
                            {selectedParcel.surveyOrGatNumber} ·{' '}
                            {selectedParcel.farmerFriendlyStatusBadge}
                          </p>
                          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                            {selectedParcel.parcelName}
                          </h1>
                          <p className="mt-1 text-sm text-slate-600">
                            {selectedParcel.location.villageName},{' '}
                            {selectedParcel.location.talukaName},{' '}
                            {selectedParcel.location.districtName} (
                            {selectedParcel.location.stateCode})
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditParcelModal(selectedParcel)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>{t.editDetails}</span>
                          </button>
                          {selectedParcel.eligibility
                            .canAddPlotsAndFarmOperations && (
                            <button
                              type="button"
                              onClick={() =>
                                openCreatePlotModal(selectedParcel.parcelId)
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                            >
                              <span>{t.addPlotButton}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3 tabular-nums">
                        <div>
                          <p className="text-xs text-slate-500">
                            {t.parcelAreaHectaresLabel}
                          </p>
                          <p className="mt-0.5 text-base font-bold text-slate-900">
                            {selectedParcel.computedAreaHectares.toFixed(2)}{' '}
                            {t.unitHectares} (
                            {hectaresToAcres(
                              selectedParcel.computedAreaHectares
                            )}{' '}
                            {t.unitAcres})
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">
                            {t.plotsCountLabel}
                          </p>
                          <p className="mt-0.5 text-base font-bold text-slate-900">
                            {plotsForSelectedParcel.length}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Record Note</p>
                          <p className="mt-0.5 text-xs font-medium text-slate-700">
                            7/12 Farm Record
                          </p>
                        </div>
                      </div>

                      {/* Landholding & Operational Permission Summary */}
                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <p className="text-xs font-semibold text-slate-700">
                          {t.ownershipRelationshipLabel}
                        </p>
                        <div className="mt-2 space-y-2">
                          {selectedParcel.relationships.map((rel) => (
                            <div
                              key={rel.relationshipId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
                            >
                              <span className="font-semibold text-slate-900">
                                {rel.holderDisplayName} ({rel.relationshipType}{' '}
                                · {rel.ownershipSharePct}%)
                              </span>
                              <span>
                                {rel.grantsOperationalAccess
                                  ? 'Daily Farm Operations Enabled'
                                  : 'Record Owner Only (No Daily Edit)'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Guided Status & Readiness Actions */}
                      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                        {selectedParcel.lifecycleStatus !== 'VERIFIED' &&
                          selectedParcel.lifecycleStatus !== 'ARCHIVED' && (
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() =>
                                void handleParcelStatusTransition(
                                  selectedParcel,
                                  'VERIFIED'
                                )
                              }
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                            >
                              <ShieldCheck className="h-4 w-4 text-emerald-800" />
                              <span>{t.verifyParcelButton}</span>
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={() =>
                            void handleCheckMarketplaceReadiness(selectedParcel)
                          }
                          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <UserCheck className="h-4 w-4 text-slate-600" />
                          <span>{t.checkMarketplaceEligibilityButton}</span>
                        </button>

                        {selectedParcel.lifecycleStatus !== 'ARCHIVED' && (
                          <button
                            type="button"
                            data-testid="parcel-detail-archive-btn"
                            onClick={() => requestArchiveParcel(selectedParcel)}
                            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Archive Parcel</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Right Column: Live SVG Boundary Map of Parcel + Child Plots */}
                    <div className="lg:col-span-5">
                      <BoundaryMapPreview
                        parcelName={`${selectedParcel.parcelName} (${t.surveyLabelShort} ${selectedParcel.surveyOrGatNumber})`}
                        parcelAreaHectares={selectedParcel.computedAreaHectares}
                        parcelBoundary={selectedParcel.boundaryGeoJson}
                        plots={plotsForSelectedParcel.map((pl) => ({
                          id: pl.plotId,
                          name: pl.plotName,
                          areaHectares: pl.computedAreaHectares,
                          status: pl.farmerFriendlyStatusLabel,
                          boundary: pl.boundaryGeoJson,
                        }))}
                        unitHectaresLabel={t.unitHectares}
                        unitAcresLabel={t.unitAcres}
                      />
                    </div>
                  </div>
                </div>

                {/* Child Cultivation Plots inside this Land Parcel */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {t.plotsHeading} ({plotsForSelectedParcel.length})
                    </h2>
                    {selectedParcel.eligibility
                      .canAddPlotsAndFarmOperations && (
                      <button
                        type="button"
                        onClick={() =>
                          openCreatePlotModal(selectedParcel.parcelId)
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                      >
                        <span>{t.addPlotButton}</span>
                      </button>
                    )}
                  </div>

                  {plotsForSelectedParcel.length === 0 ? (
                    <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
                      <Sprout className="mx-auto h-9 w-9 text-emerald-800" />
                      <h3 className="mt-2 font-display text-lg font-bold text-slate-900">
                        {t.emptyPlotsTitle}
                      </h3>
                      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                        {t.emptyPlotsDescription}
                      </p>
                      {selectedParcel.eligibility
                        .canAddPlotsAndFarmOperations && (
                        <button
                          type="button"
                          onClick={() =>
                            openCreatePlotModal(selectedParcel.parcelId)
                          }
                          className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                        >
                          <span>{t.addPlotButton}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {plotsForSelectedParcel.map((plot) => {
                        const plotCropCycles = cropCycles.filter(
                          (c) => c.plotId === plot.plotId
                        );
                        const plotActivities = activities.filter(
                          (a) => a.plotId === plot.plotId
                        );
                        return (
                          <div
                            key={plot.plotId}
                            className="rounded-2xl border border-slate-200 bg-white p-5"
                          >
                            <div className="flex items-center justify-between gap-4">
                              <div>
                                <h3 className="font-display text-lg font-bold text-slate-900">
                                  {plot.plotName}
                                </h3>
                                <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                  {plot.computedAreaHectares.toFixed(2)}{' '}
                                  {t.unitHectares} (
                                  {hectaresToAcres(plot.computedAreaHectares)}{' '}
                                  {t.unitAcres}) ·{' '}
                                  {plot.farmerFriendlyStatusLabel}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {formatSoilLabel(plot.soilType)} ·{' '}
                                  {formatIrrigationLabel(plot.irrigationSource)}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditPlotModal(plot)}
                                  className="min-h-[44px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                                >
                                  {t.editDetails}
                                </button>
                                {plot.plotStatus !== 'ARCHIVED' && (
                                  <button
                                    type="button"
                                    data-testid={`parcel-archive-plot-btn-${plot.plotId}`}
                                    onClick={() => requestArchivePlot(plot)}
                                    className="min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
                                  >
                                    Archive
                                  </button>
                                )}
                              </div>
                            </div>

                            <PlotCropAndActivitiesCard
                              t={t}
                              plot={plot}
                              plotCropCycles={plotCropCycles}
                              plotActivities={plotActivities}
                              onStartCropForPlot={(pId) =>
                                openStartCropModal(pId)
                              }
                              onRecordActivityForPlot={(pId, cId) =>
                                openRecordActivityModal(pId, cId)
                              }
                              onViewTimelineForPlot={(pId, cId) =>
                                openActivityTimelineModal(cId, pId)
                              }
                              onCompleteCropCycle={(cId) =>
                                void handleCompleteCropCycle(cId)
                              }
                              onCancelCropCycle={(crop) =>
                                requestCancelCropCycle(crop)
                              }
                            />

                            <PlotHarvestSummaryStrip
                              t={t}
                              plot={plot}
                              plotCropCycles={plotCropCycles}
                              plotHarvests={harvests.filter(
                                (h) => h.plotId === plot.plotId
                              )}
                              plotProduceLots={produceLots.filter(
                                (l) => l.plotId === plot.plotId
                              )}
                              onRecordHarvestForPlot={(pId, cId) =>
                                openRecordHarvestModal(pId, cId)
                              }
                              onCreateProduceLotForHarvest={(hId) =>
                                openCreateProduceLotModal(hId)
                              }
                              onOpenManageProduceForPlot={() =>
                                setActiveScreen('PRODUCE_LOTS')
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ==============================================================
                SCREEN 5: ALL LAND PARCELS LIST
                ============================================================== */}
            {activeScreen === 'PARCELS_LIST' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('HOME')}
                      className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>{t.backToHome}</span>
                    </button>
                    <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                      {t.landParcelsHeading} ({parcels.length})
                    </h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateParcelModal()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <span>{t.addLandParcelButton}</span>
                  </button>
                </div>

                {parcels.length === 0 ? (
                  <div className="grid grid-cols-1 items-center gap-6 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 lg:grid-cols-12">
                    <div className="lg:col-span-7">
                      <h2 className="font-display text-xl font-bold text-slate-900">
                        {t.emptyParcelsTitle}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        {t.emptyParcelsDescription}
                      </p>
                      <button
                        type="button"
                        onClick={() => openCreateParcelModal()}
                        className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                      >
                        <span>{t.addLandParcelButton}</span>
                      </button>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-slate-200 lg:col-span-5">
                      {!aerialImgBroken ? (
                        <img
                          src={PARCEL_AERIAL_IMAGE}
                          alt="Aerial view of Indian agricultural land parcels and earthen bunds"
                          referrerPolicy="no-referrer"
                          onError={() => setAerialImgBroken(true)}
                          className="h-48 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-48 items-center justify-center bg-emerald-900 text-white">
                          <Compass className="h-10 w-10 opacity-70" />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {parcels.map((parcel) => {
                      const parcelPlotsCount = plots.filter(
                        (pl) => pl.parcelId === parcel.parcelId
                      ).length;
                      return (
                        <div
                          key={parcel.parcelId}
                          className="rounded-2xl border border-slate-200 bg-white p-5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-emerald-900">
                                {t.surveyLabelShort}{' '}
                                {parcel.surveyOrGatNumber}
                              </p>
                              <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                                {parcel.parcelName}
                              </h2>
                            </div>
                            <span className="text-xs font-medium text-slate-700">
                              {parcel.farmerFriendlyStatusBadge}
                            </span>
                          </div>

                          <p className="mt-2 text-xs text-slate-600 tabular-nums">
                            {parcel.computedAreaHectares.toFixed(2)}{' '}
                            {t.unitHectares} · {parcel.location.villageName} ·{' '}
                            {parcelPlotsCount} {t.plotsCountLabel}
                          </p>

                          <div className="mt-4 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedParcelId(parcel.parcelId);
                                setActiveScreen('PARCEL_DETAIL');
                              }}
                              className="min-h-[44px] flex-1 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                            >
                              {t.viewDetails}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditParcelModal(parcel)}
                              className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {t.editDetails}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==============================================================
                SCREEN 6: ALL CULTIVATION PLOTS LIST
                ============================================================== */}
            {activeScreen === 'PLOTS_LIST' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('HOME')}
                      className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>{t.backToHome}</span>
                    </button>
                    <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                      {t.plotsHeading} ({plots.length})
                    </h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreatePlotModal()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <span>{t.addPlotButton}</span>
                  </button>
                </div>

                {plots.length === 0 ? (
                  <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
                    <Sprout className="mx-auto h-9 w-9 text-emerald-800" />
                    <h2 className="mt-2 font-display text-lg font-bold text-slate-900">
                      {t.emptyPlotsTitle}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {t.emptyPlotsDescription}
                    </p>
                    <button
                      type="button"
                      onClick={() => openCreatePlotModal()}
                      className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                    >
                      <span>{t.addPlotButton}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {plots.map((plot) => {
                      const parentParcel = parcels.find(
                        (p) => p.parcelId === plot.parcelId
                      );
                      const plotCropCycles = cropCycles.filter(
                        (c) => c.plotId === plot.plotId
                      );
                      const plotActivities = activities.filter(
                        (a) => a.plotId === plot.plotId
                      );
                      return (
                        <div
                          key={plot.plotId}
                          className="rounded-2xl border border-slate-200 bg-white p-5"
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <h2 className="font-display text-lg font-bold text-slate-900">
                                {plot.plotName}
                              </h2>
                              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                                {plot.computedAreaHectares.toFixed(2)}{' '}
                                {t.unitHectares} ·{' '}
                                {plot.farmerFriendlyStatusLabel}
                                {parentParcel
                                  ? ` · ${parentParcel.parcelName} (${t.surveyLabelShort} ${parentParcel.surveyOrGatNumber})`
                                  : ''}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                {formatSoilLabel(plot.soilType)} ·{' '}
                                {formatIrrigationLabel(plot.irrigationSource)}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditPlotModal(plot)}
                                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                              >
                                {t.editDetails}
                              </button>
                              {plot.plotStatus !== 'ARCHIVED' && (
                                <button
                                  type="button"
                                  data-testid={`plots-archive-plot-btn-${plot.plotId}`}
                                  onClick={() => requestArchivePlot(plot)}
                                  className="min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
                                >
                                  Archive
                                </button>
                              )}
                            </div>
                          </div>

                          <PlotCropAndActivitiesCard
                            t={t}
                            plot={plot}
                            plotCropCycles={plotCropCycles}
                            plotActivities={plotActivities}
                            onStartCropForPlot={(pId) =>
                              openStartCropModal(pId)
                            }
                            onRecordActivityForPlot={(pId, cId) =>
                              openRecordActivityModal(pId, cId)
                            }
                            onViewTimelineForPlot={(pId, cId) =>
                              openActivityTimelineModal(cId, pId)
                            }
                            onCompleteCropCycle={(cId) =>
                              void handleCompleteCropCycle(cId)
                            }
                            onCancelCropCycle={(crop) =>
                              requestCancelCropCycle(crop)
                            }
                          />

                          <PlotHarvestSummaryStrip
                            t={t}
                            plot={plot}
                            plotCropCycles={plotCropCycles}
                            plotHarvests={harvests.filter(
                              (h) => h.plotId === plot.plotId
                            )}
                            plotProduceLots={produceLots.filter(
                              (l) => l.plotId === plot.plotId
                            )}
                            onRecordHarvestForPlot={(pId, cId) =>
                              openRecordHarvestModal(pId, cId)
                            }
                            onCreateProduceLotForHarvest={(hId) =>
                              openCreateProduceLotModal(hId)
                            }
                            onOpenManageProduceForPlot={() =>
                              setActiveScreen('PRODUCE_LOTS')
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==============================================================
                SCREEN 7: HARVEST & PRODUCE LOTS MANAGEMENT SCREEN (WU-P0-34)
                ============================================================== */}
            {activeScreen === 'PRODUCE_LOTS' && (
              <ProduceLotsManagementScreen
                t={t}
                farms={farms}
                plots={plots}
                cropCycles={cropCycles}
                harvests={harvests}
                produceLots={produceLots}
                inventoryOverview={inventoryOverview}
                onBackToHome={() => setActiveScreen('HOME')}
                onOpenRecordHarvest={(plotId, cropCycleId) =>
                  openRecordHarvestModal(plotId, cropCycleId)
                }
                onOpenEditHarvest={(harvest) => openEditHarvestModal(harvest)}
                onOpenCreateProduceLot={(harvestId) =>
                  openCreateProduceLotModal(harvestId)
                }
                onOpenEditProduceLot={(lot) => openEditProduceLotModal(lot)}
                onOpenUpdateStorage={(lot) => openUpdateLotStorageModal(lot)}
                onCloseProduceLot={(lot) => requestCloseProduceLot(lot)}
                onListProduceLotForSale={(lot) => {
                  if (session) void refreshMarketplaceData(session);
                  openCreateMarketplaceListingModal(lot.lotId);
                }}
              />
            )}

            {/* ==============================================================
                SCREEN 8: FARMER MARKETPLACE & PRODUCE LISTINGS (GC-07)
                ============================================================== */}
            {activeScreen === 'MARKETPLACE' && session && (
              <MarketplaceDashboardScreen
                t={t}
                locale={locale}
                session={session}
                apiClient={apiClient}
                dashboard={marketplaceDashboard}
                eligibleLots={eligibleProduceLots}
                offlineDrafts={offlineMarketplaceDrafts}
                isOnline={isOnline}
                isLoading={isLoadingData}
                onBackToHome={() => setActiveScreen('HOME')}
                onRefresh={() => void refreshMarketplaceData(session)}
                onOpenCreateListing={(lotId) =>
                  openCreateMarketplaceListingModal(lotId)
                }
                onOpenEditListing={(listing) =>
                  openEditMarketplaceListingModal(listing)
                }
                onTransitionListing={(listing, action, reason) =>
                  handleTransitionMarketplaceListing(listing, action, reason)
                }
                onModerateListing={(listing, decision, notes) =>
                  handleModerateMarketplaceListing(listing, decision, notes)
                }
                onDeleteListing={(listing, reason) =>
                  handleDeleteMarketplaceListing(listing, reason)
                }
                onDeleteListingMedia={(listingId, mediaId, reason) =>
                  handleDeleteMarketplaceListingMedia(listingId, mediaId, reason)
                }
                onSyncOfflineDraft={(draft) =>
                  handleSyncOfflineMarketplaceDraft(draft)
                }
                onDiscardOfflineDraft={(clientListingId) =>
                  handleDiscardOfflineMarketplaceDraft(clientListingId)
                }
                initialSubTab={farmerMarketplaceInitialSubTab}
                incomingEnquiriesBadgeCount={farmerIncomingEnquiriesCount}
                incomingEnquiriesContent={
                  <FarmerIncomingEnquiriesPanel
                    session={session}
                    apiClient={apiClient}
                    t={t}
                    onCountChange={setFarmerIncomingEnquiriesCount}
                  />
                }
                commercialOrdersBadgeCount={farmerCommerceBadgeCount}
                commercialOrdersContent={
                  <CommercialHubPanel
                    role="FARMER"
                    session={session}
                    apiClient={apiClient}
                    locale={locale}
                    t={t}
                    isOnline={isOnline}
                    onBadgeCountChange={setFarmerCommerceBadgeCount}
                  />
                }
                financeContent={
                  <FinancialManagementHub
                    role="FARMER"
                    session={session}
                    apiClient={apiClient}
                    locale={locale}
                    t={t}
                    isOnline={isOnline}
                  />
                }
                logisticsContent={
                  <LogisticsFulfilmentHub
                    role="FARMER"
                    session={session}
                    apiClient={apiClient}
                    locale={locale}
                    t={t}
                    isOnline={isOnline}
                  />
                }
              />
            )}

            {/* SCREEN 9 (GC-14): ORGANIC CERTIFICATION, FARM EVIDENCE & SCHEMES */}
            {activeScreen === 'ORGANIC_CERTIFICATION' && (
              <OrganicCertificationSection
                session={session}
                apiClient={apiClient}
                locale={locale}
                isOnline={isOnline}
                farms={farms}
                parcels={parcels}
                plots={plots}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}

            {/* SCREEN 10 (GC-15): AGRICULTURAL INPUTS MARKETPLACE */}
            {activeScreen === 'AGRI_INPUTS' && (
              <AgriInputsMarketplaceSection
                session={session}
                apiClient={apiClient}
                locale={locale}
                isOnline={isOnline}
                farms={farms}
                parcels={parcels}
                plots={plots}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}

            {/* SCREEN 11 (GC-16): FPO & FARMER GROUP MANAGEMENT PLATFORM */}
            {activeScreen === 'FPO_PLATFORM' && (
              <FpoManagementSection
                session={session}
                apiClient={apiClient}
                locale={locale}
                farms={farms}
                parcels={parcels}
                plots={plots}
                cropCycles={cropCycles}
                harvests={harvests}
                produceLots={produceLots}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}

            {/* SCREEN 12 (GC-17): SAAS SUBSCRIPTIONS, PLANS, BILLING & ADMIN */}
            {activeScreen === 'SUBSCRIPTIONS' && (
              <SubscriptionManagementSection
                session={session}
                apiClient={apiClient}
                locale={locale}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}

            {/* SCREEN 13 (GC-18): DISPUTES, RETURNS, CANCELLATIONS & RESOLUTION */}
            {activeScreen === 'DISPUTES' && (
              <DisputesReturnsSection
                session={session}
                apiClient={apiClient}
                locale={locale}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}

            {/* SCREEN 14 (GC-19): FARMER NOTIFICATIONS, ALERTS & SMART REMINDERS */}
            {activeScreen === 'NOTIFICATIONS' && (
              <NotificationsRemindersSection
                session={session}
                apiClient={apiClient}
                t={t}
                locale={locale}
                isOnline={isOnline}
                farms={farms}
                plots={plots}
                cropCycles={cropCycles}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}

            {/* SCREEN 15 (GC-20): WEATHER & CLIMATE INTELLIGENCE PLATFORM */}
            {activeScreen === 'WEATHER' && (
              <WeatherClimateSection
                session={session}
                apiClient={apiClient}
                t={t}
                locale={locale}
                isOnline={isOnline}
                onBackToHome={() => setActiveScreen('HOME')}
              />
            )}
          </div>
        )}
      </main>

      {/* ====================================================================
          MOBILE THUMB-ZONE BOTTOM NAVIGATION BAR (Only on small screens when signed in)
          ==================================================================== */}
      {session && isTransporterMode ? null : session && isBuyerMode ? (
        <nav
          aria-label="Buyer Mobile Bottom Navigation"
          data-testid="buyer-mobile-bottom-nav"
          className="fixed bottom-0 left-0 right-0 z-30 grid h-16 grid-cols-6 items-center border-t border-slate-200 bg-white/95 px-1 backdrop-blur-md md:hidden"
        >
          <button
            type="button"
            onClick={() => setBuyerActiveTab('HOME')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              buyerActiveTab === 'HOME' ? 'text-emerald-900' : 'text-slate-500'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.buyerNavHome}</span>
          </button>
          <button
            type="button"
            onClick={() => setBuyerActiveTab('SEARCH')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              buyerActiveTab === 'SEARCH' ? 'text-emerald-900' : 'text-slate-500'
            }`}
          >
            <Search className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.buyerNavSearch}</span>
          </button>
          <button
            type="button"
            onClick={() => setBuyerActiveTab('SAVED')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              buyerActiveTab === 'SAVED' ? 'text-emerald-900' : 'text-slate-500'
            }`}
          >
            <Bookmark className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.buyerNavSaved}</span>
          </button>
          <button
            type="button"
            onClick={() => setBuyerActiveTab('ENQUIRIES')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              buyerActiveTab === 'ENQUIRIES'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.buyerNavEnquiries}</span>
          </button>
          <button
            type="button"
            onClick={() => setBuyerActiveTab('ORDERS')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              buyerActiveTab === 'ORDERS'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Package className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.buyerNavOrders}</span>
          </button>
          <button
            type="button"
            onClick={() => setBuyerActiveTab('PROFILE')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              buyerActiveTab === 'PROFILE'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <User className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.buyerNavProfile}</span>
          </button>
        </nav>
      ) : session ? (
        <nav
          aria-label="Mobile Bottom Navigation"
          className="fixed bottom-0 left-0 right-0 z-30 flex h-16 items-center gap-1 overflow-x-auto border-t border-slate-200 bg-white/95 px-1 backdrop-blur-md md:hidden"
        >
          <button
            type="button"
            onClick={() => setActiveScreen('HOME')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'HOME' ? 'text-emerald-900' : 'text-slate-500'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navHome}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('FARMS_LIST')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'FARMS_LIST' || activeScreen === 'FARM_DETAIL'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Tractor className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navFarms}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('PARCELS_LIST')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'PARCELS_LIST' ||
              activeScreen === 'PARCEL_DETAIL'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Layers className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navParcels}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('PLOTS_LIST')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'PLOTS_LIST'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Sprout className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navPlots}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveScreen('PRODUCE_LOTS')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'PRODUCE_LOTS'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Package className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navProduceLots}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveScreen('MARKETPLACE');
              void refreshMarketplaceData(session);
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'MARKETPLACE'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Store className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navMarketplace}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-organic-certification"
            onClick={() => setActiveScreen('ORGANIC_CERTIFICATION')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'ORGANIC_CERTIFICATION'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Leaf className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navOrganicCertification}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-agri-inputs"
            onClick={() => setActiveScreen('AGRI_INPUTS')}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'AGRI_INPUTS'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <ShoppingBag className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navAgriInputs}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-fpo-platform"
            onClick={() => setActiveScreen('FPO_PLATFORM')}
            className={`flex min-h-[44px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'FPO_PLATFORM'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Users className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navFpoGroups}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-subscriptions"
            onClick={() => setActiveScreen('SUBSCRIPTIONS')}
            className={`flex min-h-[44px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'SUBSCRIPTIONS'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <CreditCard className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navSubscriptions}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-disputes"
            onClick={() => setActiveScreen('DISPUTES')}
            className={`flex min-h-[44px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'DISPUTES'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Scale className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navDisputes}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-notifications"
            onClick={() => setActiveScreen('NOTIFICATIONS')}
            className={`flex min-h-[44px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'NOTIFICATIONS'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <Bell className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navNotifications}</span>
          </button>
          <button
            type="button"
            data-testid="mobile-nav-weather"
            onClick={() => setActiveScreen('WEATHER')}
            className={`flex min-h-[44px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-semibold ${
              activeScreen === 'WEATHER'
                ? 'text-emerald-900'
                : 'text-slate-500'
            }`}
          >
            <CloudSun className="h-5 w-5" />
            <span className="mt-0.5 truncate">{t.navWeather}</span>
          </button>
        </nav>
      ) : null}

      {/* ====================================================================
          GUIDED WORKFLOW MODALS (Farm, Land Parcel, Cultivation Plot)
          ==================================================================== */}
      {(activeModal === 'CREATE_FARM' || activeModal === 'EDIT_FARM') && (
        <FarmWorkflowModal
          mode={activeModal}
          t={t}
          isSubmitting={isSubmitting}
          farmNameInput={farmNameInput}
          setFarmNameInput={setFarmNameInput}
          farmStateCode={farmStateCode}
          onStateChange={handleStateChange}
          farmDistrictName={farmDistrictName}
          onDistrictChange={handleDistrictChange}
          farmTalukaName={farmTalukaName}
          onTalukaChange={handleTalukaChange}
          farmVillageName={farmVillageName}
          setFarmVillageName={setFarmVillageName}
          farmAreaHaInput={farmAreaHaInput}
          setFarmAreaHaInput={setFarmAreaHaInput}
          farmNotesInput={farmNotesInput}
          setFarmNotesInput={setFarmNotesInput}
          farmStatusInput={farmStatusInput}
          setFarmStatusInput={setFarmStatusInput}
          onSubmit={
            activeModal === 'CREATE_FARM'
              ? handleCreateFarmSubmit
              : handleEditFarmSubmit
          }
          onCancel={() => setActiveModal(null)}
        />
      )}

      {(activeModal === 'CREATE_PARCEL' || activeModal === 'EDIT_PARCEL') && (
        <ParcelWorkflowModal
          mode={activeModal}
          t={t}
          isSubmitting={isSubmitting}
          farms={farms}
          parcelFarmIdInput={parcelFarmIdInput}
          setParcelFarmIdInput={setParcelFarmIdInput}
          parcelNameInput={parcelNameInput}
          setParcelNameInput={setParcelNameInput}
          parcelSurveyInput={parcelSurveyInput}
          setParcelSurveyInput={setParcelSurveyInput}
          parcelAreaHaInput={parcelAreaHaInput}
          setParcelAreaHaInput={setParcelAreaHaInput}
          parcelInitialMode={parcelInitialMode}
          setParcelInitialMode={setParcelInitialMode}
          parcelRelationshipType={parcelRelationshipType}
          setParcelRelationshipType={setParcelRelationshipType}
          parcelLandownerName={parcelLandownerName}
          setParcelLandownerName={setParcelLandownerName}
          parcelGrantOperational={parcelGrantOperational}
          setParcelGrantOperational={setParcelGrantOperational}
          parcelGrantFinancial={parcelGrantFinancial}
          setParcelGrantFinancial={setParcelGrantFinancial}
          previewPolygon={createParcelBoundaryPreview.polygon}
          previewAreaHectares={createParcelBoundaryPreview.computedAreaHectares}
          onSubmit={
            activeModal === 'CREATE_PARCEL'
              ? handleCreateParcelSubmit
              : handleEditParcelSubmit
          }
          onCancel={() => setActiveModal(null)}
        />
      )}

      {(activeModal === 'CREATE_PLOT' || activeModal === 'EDIT_PLOT') && (
        <PlotWorkflowModal
          mode={activeModal}
          t={t}
          isSubmitting={isSubmitting}
          parcels={parcels}
          existingPlotsInParcel={plots.filter(
            (pl) => pl.parcelId === plotParcelIdInput
          )}
          plotParcelIdInput={plotParcelIdInput}
          onSelectParentParcel={(newParcelId) => {
            setPlotParcelIdInput(newParcelId);
            const p = parcels.find((item) => item.parcelId === newParcelId);
            if (p) {
              applyPlotPresetForParcel(p, plotSubdivisionPreset);
            }
          }}
          plotNameInput={plotNameInput}
          setPlotNameInput={setPlotNameInput}
          plotSubdivisionPreset={plotSubdivisionPreset}
          onSelectPreset={(preset) => {
            if (parentParcelForPlotModal) {
              applyPlotPresetForParcel(parentParcelForPlotModal, preset);
            } else {
              setPlotSubdivisionPreset(preset);
            }
          }}
          plotAreaHaInput={plotAreaHaInput}
          plotSoilType={plotSoilType}
          setPlotSoilType={setPlotSoilType}
          plotIrrigationSource={plotIrrigationSource}
          setPlotIrrigationSource={setPlotIrrigationSource}
          plotStatusInput={plotStatusInput}
          setPlotStatusInput={setPlotStatusInput}
          parentParcel={parentParcelForPlotModal}
          previewPlotBoundary={createPlotBoundaryPreview?.polygon ?? null}
          onSubmit={
            activeModal === 'CREATE_PLOT'
              ? handleCreatePlotSubmit
              : handleEditPlotSubmit
          }
          onCancel={() => {
            setActiveModal(null);
            setEditingPlotId(null);
          }}
        />
      )}

      {/* WU-P0-33: Crop Cycle & Farm Activity Modals */}
      {activeModal === 'START_CROP' && (
        <StartCropModal
          t={t}
          isSubmitting={isSubmitting}
          farms={farms}
          plots={plots}
          initialPlotId={selectedPlotIdForCrop}
          onSubmit={handleStartCropSubmit}
          onCancel={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'RECORD_ACTIVITY' && (
        <RecordActivityModal
          t={t}
          isSubmitting={isSubmitting}
          farms={farms}
          plots={plots}
          cropCycles={cropCycles}
          initialPlotId={selectedPlotIdForCrop}
          initialCropCycleId={selectedCropCycleIdForActivity}
          session={session}
          apiClient={apiClient}
          mediaUploadPolicy={mediaUploadPolicy}
          onSubmit={handleRecordActivitySubmit}
          onUploadMediaFileToActivity={handleUploadActivityMediaFile}
          onMediaUploadsCompleted={() => setActiveModal(null)}
          onCancel={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'ACTIVITY_TIMELINE' && (
        <CropActivityTimelineModal
          t={t}
          farms={farms}
          plots={plots}
          cropCycles={cropCycles}
          activities={activities}
          initialFarmId={
            selectedPlotIdForCrop
              ? (plots.find((p) => p.plotId === selectedPlotIdForCrop)
                  ?.farmId ??
                selectedFarm?.farmId ??
                null)
              : (selectedFarm?.farmId ?? null)
          }
          initialCropCycleId={selectedCropCycleIdForActivity}
          initialPlotId={selectedPlotIdForCrop}
          session={session}
          apiClient={apiClient}
          mediaUploadPolicy={mediaUploadPolicy}
          onRecordNewActivity={(plotId, cropCycleId) =>
            openRecordActivityModal(plotId, cropCycleId)
          }
          onUploadPhotoToActivity={async (activityId, photoInput) => {
            if (!session) return;
            const uploaded = await apiClient.uploadActivityPhoto(
              session,
              activityId,
              photoInput
            );
            await loadAllWorkspaceData(session);
            setBannerMessage({
              type: 'success',
              title: 'Photo Uploaded Successfully',
              detail: `Attached photo "${uploaded.fileName}" to your farming activity.`,
            });
          }}
          onUploadMediaFileToActivity={handleUploadActivityMediaFile}
          onDeleteActivityMedia={handleDeleteActivityMedia}
          onArchiveActivity={handleArchiveFarmActivity}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* WU-P0-34: Harvest & Produce Lot Modals */}
      {(activeModal === 'RECORD_HARVEST' || activeModal === 'EDIT_HARVEST') && (
        <RecordHarvestModal
          t={t}
          isSubmitting={isSubmitting}
          plots={plots}
          cropCycles={cropCycles}
          initialPlotId={selectedPlotIdForCrop}
          initialCropCycleId={selectedCropCycleIdForActivity}
          editingHarvest={editingHarvest}
          onSubmit={(dto) => handleRecordHarvestSubmit(dto)}
          onOfferCreateProduceLot={(harvestId) => {
            setSelectedHarvestIdForLot(harvestId);
            setEditingProduceLot(null);
            setActiveModal('CREATE_PRODUCE_LOT');
          }}
          onCancel={() => {
            setEditingHarvest(null);
            setActiveModal(null);
          }}
        />
      )}

      {(activeModal === 'CREATE_PRODUCE_LOT' ||
        activeModal === 'EDIT_PRODUCE_LOT') && (
        <CreateOrEditProduceLotModal
          t={t}
          isSubmitting={isSubmitting}
          harvests={harvests}
          initialHarvestId={selectedHarvestIdForLot}
          editingLot={editingProduceLot}
          onSubmitCreate={(dto) => handleCreateProduceLotSubmit(dto)}
          onSubmitUpdate={(lotId, dto) =>
            handleUpdateProduceLotSubmit(lotId, dto)
          }
          onCancel={() => {
            setEditingProduceLot(null);
            setActiveModal(null);
          }}
        />
      )}

      {activeModal === 'UPDATE_LOT_STORAGE' && storageTargetLot && (
        <UpdateProduceLotStorageModal
          t={t}
          isSubmitting={isSubmitting}
          lot={storageTargetLot}
          onSubmit={(lotId, dto) =>
            handleUpdateProduceLotStorageSubmit(lotId, dto)
          }
          onCancel={() => {
            setStorageTargetLot(null);
            setActiveModal(null);
          }}
        />
      )}

      {/* GC-07: Create or Edit Farmer Marketplace Produce Listing Modal */}
      {(activeModal === 'CREATE_LISTING' || activeModal === 'EDIT_LISTING') &&
        session && (
          <CreateOrEditMarketplaceListingModal
            t={t}
            locale={locale}
            session={session}
            apiClient={apiClient}
            eligibleLots={eligibleProduceLots}
            initialProduceLotId={selectedLotIdForListing}
            editingListing={
              activeModal === 'EDIT_LISTING' ? editingMarketplaceListing : null
            }
            moderationRequired={
              marketplaceDashboard?.summary?.moderationRequired ?? true
            }
            isOnline={isOnline}
            isSubmitting={isSubmitting}
            onSubmitCreate={(dto, files) =>
              handleCreateMarketplaceListingSubmit(dto, files)
            }
            onSubmitUpdate={(listingId, dto, files) =>
              handleUpdateMarketplaceListingSubmit(listingId, dto, files)
            }
            onSaveOfflineDraft={(draft) =>
              handleSaveOfflineMarketplaceDraft(draft)
            }
            onDeleteExistingMedia={(listingId, mediaId, reason) =>
              handleDeleteMarketplaceListingMedia(listingId, mediaId, reason)
            }
            onCancel={() => {
              setEditingMarketplaceListing(null);
              setSelectedLotIdForListing(null);
              setActiveModal(null);
            }}
          />
        )}

      {/* GC-01.3: Switch Farmer / Switch Workspace Modal */}
      {activeModal === 'SWITCH_FARMER' && session && (
        <SwitchFarmerWorkspaceModal
          t={t}
          session={session}
          apiClient={apiClient}
          onWorkspaceSwitched={(nextSession, bannerTitle, bannerDetail) => {
            saveFarmerSession(nextSession);
            setSession(nextSession);
            setSelectedFarmId(null);
            setSelectedParcelId(null);
            setActiveScreen('HOME');
            setActiveModal(null);
            setBannerMessage({
              type: 'success',
              title: bannerTitle,
              detail: bannerDetail,
            });
          }}
          onSignOutToDifferentMobile={() => {
            void handleSignOut();
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* GC-02.2: Farm Team, Family & Workers Management Modal */}
      {activeModal === 'MANAGE_FARM_STAFF' && session && selectedFarm && (
        <FarmStaffManagementModal
          t={t}
          session={session}
          farm={selectedFarm}
          apiClient={apiClient}
          onStaffUpdated={(bannerTitle, bannerDetail) => {
            void loadAllWorkspaceData(session);
            setBannerMessage({
              type: 'success',
              title: bannerTitle,
              detail: bannerDetail,
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* GC-06.1: Confirmation Modal for Farm / Parcel / Plot Archive, Crop Cancel & Lot Close */}
      {pendingLifecycleConfirm && (
        <ActionConfirmationModal
          testId="lifecycle-action-confirm-modal"
          title={pendingLifecycleConfirm.title}
          entityLabel={pendingLifecycleConfirm.entityLabel}
          description={pendingLifecycleConfirm.description}
          confirmButtonLabel={pendingLifecycleConfirm.confirmButtonLabel}
          tone={pendingLifecycleConfirm.tone}
          showReasonInput
          isSubmitting={lifecycleConfirmBusy}
          errorMessage={lifecycleConfirmError}
          onConfirm={executePendingLifecycleConfirm}
          onCancel={() => {
            if (!lifecycleConfirmBusy) {
              setPendingLifecycleConfirm(null);
              setLifecycleConfirmError(null);
            }
          }}
        />
      )}
      {/* GC-08: Enable Buyer Mode Modal for Signed-In Farmers */}
      {showEnableBuyerModal && session && (
        <EnableBuyerModeModal
          session={session}
          apiClient={apiClient}
          t={t}
          locale={locale}
          onEnabled={(nextSession) => {
            setShowEnableBuyerModal(false);
            saveFarmerSession(nextSession);
            setSession(nextSession);
            setBuyerActiveTab('HOME');
            setBannerMessage({
              type: 'success',
              title: t.switchToBuyerModeButton,
              detail: nextSession.workspaceName,
            });
          }}
          onCancel={() => setShowEnableBuyerModal(false)}
        />
      )}
    </div>
  );
}

export default App;
