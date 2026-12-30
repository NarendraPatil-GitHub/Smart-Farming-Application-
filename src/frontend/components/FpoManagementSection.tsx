import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Leaf,
  Mic,
  MicOff,
  Package,
  Printer,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Store,
  UserPlus,
  Users,
  Warehouse,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type {
  FarmResponseDto,
  LandParcelResponseDto,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import type { CropCycleResponseDto } from '../../backend/core-domain/dto/crop-activity.dto';
import type {
  FpoAssetAssociationType,
  FpoCertificationCoordinationDto,
  FpoCollectionCentreDto,
  FpoCollectionScheduleDto,
  FpoCollectiveListingOwnershipModel,
  FpoCollectiveListingSummaryDto,
  FpoFinancialAllocationMethod,
  FpoGovernanceApprovalDto,
  FpoInputProcurementDistributionDto,
  FpoMemberAssetAssociationDto,
  FpoMemberFinancialAllocationDto,
  FpoMemberPersonalSummaryDto,
  FpoMemberRecordDto,
  FpoMembershipHistoryEventDto,
  FpoMembershipRole,
  FpoOperationsDashboardDto,
  FpoOrganisationProfileDto,
  FpoOrganisationType,
  FpoProduceAggregationDto,
  FpoProduceOwnershipModel,
  FpoQualityGrade,
  FpoReportExportDto,
} from '../../backend/core-domain/dto/fpo-management.dto';
import type {
  HarvestRecordResponseDto,
  ProduceLotResponseDto,
} from '../../backend/core-domain/dto/harvest-produce.dto';
import type {
  ActiveFarmerSession,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';

interface FpoManagementSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly farms: readonly FarmResponseDto[];
  readonly parcels: readonly LandParcelResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly harvests: readonly HarvestRecordResponseDto[];
  readonly produceLots: readonly ProduceLotResponseDto[];
  readonly onBackToHome: () => void;
}

type FpoWorkspaceTab =
  | 'OVERVIEW'
  | 'DASHBOARD'
  | 'MEMBERS'
  | 'ASSETS'
  | 'PROCUREMENT'
  | 'AGGREGATION'
  | 'SALES'
  | 'FINANCE'
  | 'CERTIFICATION'
  | 'REPORTS'
  | 'ADMIN';

const FPO_ORG_TYPES: readonly { value: FpoOrganisationType; label: Record<SupportedFarmerLocale, string> }[] = [
  { value: 'FPO', label: { en: 'Farmer Producer Organisation (FPO)', hi: 'किसान उत्पादक संगठन (FPO)', mr: 'शेतकरी उत्पादक संस्था (FPO)' } },
  { value: 'FPC', label: { en: 'Farmer Producer Company (FPC)', hi: 'किसान उत्पादक कंपनी (FPC)', mr: 'शेतकरी उत्पादक कंपनी (FPC)' } },
  { value: 'COOPERATIVE', label: { en: 'Cooperative Society', hi: 'सहकारी समिति', mr: 'सहकारी संस्था' } },
  { value: 'SHG', label: { en: 'Self-Help Group (SHG)', hi: 'स्वयं सहायता समूह (SHG)', mr: 'बचत गट (SHG)' } },
  { value: 'FIG', label: { en: 'Farmer Interest Group (FIG)', hi: 'किसान हित समूह (FIG)', mr: 'शेतकरी हित गट (FIG)' } },
  { value: 'PGS_LOCAL_GROUP', label: { en: 'PGS Organic Local Group', hi: 'PGS जैविक स्थानीय समूह', mr: 'PGS सेंद्रिय स्थानिक गट' } },
  { value: 'INFORMAL_COLLECTIVE', label: { en: 'Informal Collective / Village Group', hi: 'अनौपचारिक किसान समूह', mr: 'अनौपचारिक शेतकरी गट' } },
];

const FPO_ROLES: readonly FpoMembershipRole[] = [
  'FPO_OWNER',
  'CHAIRPERSON',
  'FPO_ADMINISTRATOR',
  'BOARD_MEMBER',
  'CEO_MANAGER',
  'PROCUREMENT_MANAGER',
  'SALES_MANAGER',
  'ACCOUNTANT_FINANCE_MANAGER',
  'CERTIFICATION_COORDINATOR',
  'FIELD_COORDINATOR',
  'MEMBER_FARMER',
  'WORKER_FIELD_STAFF',
];

const REPORT_TYPES = [
  'MEMBER_DIRECTORY',
  'ASSET_ASSOCIATIONS',
  'CROP_CULTIVATION',
  'AGGREGATION_INVENTORY',
  'COLLECTIVE_PROCUREMENT',
  'MEMBER_FINANCIAL_ENTITLEMENTS',
  'ORGANIC_CERTIFICATION',
  'OPERATIONAL_PERFORMANCE',
] as const;

const COPY: Record<
  SupportedFarmerLocale,
  {
    readonly heading: string;
    readonly subheading: string;
    readonly backHome: string;
    readonly tabs: Record<FpoWorkspaceTab, string>;
    readonly registerTitle: string;
    readonly registerCta: string;
    readonly discoverTitle: string;
    readonly myGroupsTitle: string;
    readonly activeGroupLabel: string;
    readonly legalNotice: string;
    readonly sandboxNotice: string;
    readonly voiceStart: string;
    readonly voiceStop: string;
    readonly voiceConfirmTitle: string;
    readonly voiceApply: string;
    readonly voiceDiscard: string;
  }
> = {
  en: {
    heading: 'FPO & Farmer Group Operations',
    subheading:
      'Organise collectively, govern memberships, protect member farm ownership, aggregate produce, sell to B2B buyers, and track member-wise payouts transparently.',
    backHome: 'Home',
    tabs: {
      OVERVIEW: 'My Groups & Member View',
      DASHBOARD: 'Operations Dashboard',
      MEMBERS: 'Members & Roles',
      ASSETS: 'Farm Consent',
      PROCUREMENT: 'Input Procurement',
      AGGREGATION: 'Aggregation & Storage',
      SALES: 'Collective Sales',
      FINANCE: 'Finance & Governance',
      CERTIFICATION: 'Organic Coordination',
      REPORTS: 'Reports & CSV',
      ADMIN: 'Platform Verification',
    },
    registerTitle: 'Register an FPO, Cooperative, SHG, FIG or Farmer Group',
    registerCta: 'Create Organisation',
    discoverTitle: 'Discover & Request to Join Groups',
    myGroupsTitle: 'Your Organisations & Memberships',
    activeGroupLabel: 'Selected FPO Workspace',
    legalNotice:
      'Platform registration enables digital coordination on KrishiSetu and is strictly separate from statutory legal incorporation under the Companies Act or Cooperative Societies Act.',
    sandboxNotice:
      'Financial Sandbox Mode Active (PAYMENT_LIVE_MODE_ENABLED=false, PAYOUT_LIVE_MODE_ENABLED=false). No real INR payments or bank transfers are initiated.',
    voiceStart: 'Voice Fill',
    voiceStop: 'Stop Voice',
    voiceConfirmTitle: 'Confirm voice transcript before applying',
    voiceApply: 'Confirm & Apply',
    voiceDiscard: 'Discard',
  },
  hi: {
    heading: 'FPO एवं किसान समूह प्रबंधन',
    subheading:
      'सामूहिक रूप से संगठित हों, सदस्यता व भूमिकाएँ प्रबंधित करें, खेत का मालिकाना हक सुरक्षित रखें, उपज एकत्रीकरण, सामूहिक बिक्री और पारदर्शी भुगतान विवरण देखें।',
    backHome: 'होम',
    tabs: {
      OVERVIEW: 'मेरे समूह और सदस्य दृश्य',
      DASHBOARD: 'संचालन डैशबोर्ड',
      MEMBERS: 'सदस्य एवं भूमिकाएँ',
      ASSETS: 'खेत सहमति',
      PROCUREMENT: 'सामूहिक आदान खरीद',
      AGGREGATION: 'एकत्रीकरण एवं भंडारण',
      SALES: 'सामूहिक बिक्री',
      FINANCE: 'वित्त एवं अनुमोदन',
      CERTIFICATION: 'जैविक समन्वय',
      REPORTS: 'रिपोर्ट एवं CSV',
      ADMIN: 'प्लेटफ़ॉर्म सत्यापन',
    },
    registerTitle: 'नया FPO, सहकारी समिति, SHG, FIG या किसान समूह पंजीकृत करें',
    registerCta: 'संगठन बनाएँ',
    discoverTitle: 'समूह खोजें और जुड़ने का अनुरोध करें',
    myGroupsTitle: 'आपके संगठन एवं सदस्यताएँ',
    activeGroupLabel: 'चयनित FPO कार्यक्षेत्र',
    legalNotice:
      'कृषिसेतु पर प्लेटफ़ॉर्म पंजीकरण केवल डिजिटल समन्वय हेतु है और कंपनी/सहकारी अधिनियम के अंतर्गत वैधानिक पंजीकरण से अलग है।',
    sandboxNotice:
      'वित्तीय सैंडबॉक्स मोड सक्रिय है। कोई वास्तविक INR भुगतान या बैंक ट्रांसफर नहीं किया जाता।',
    voiceStart: 'आवाज़ से भरें',
    voiceStop: 'रिकॉर्डिंग रोकें',
    voiceConfirmTitle: 'लागू करने से पहले आवाज़ पाठ की पुष्टि करें',
    voiceApply: 'पुष्टि करें व लागू करें',
    voiceDiscard: 'रद्द करें',
  },
  mr: {
    heading: 'FPO व शेतकरी गट व्यवस्थापन',
    subheading:
      'सामूहिक संघटन करा, सभासदत्व व भूमिका व्यवस्थापित करा, शेतमालकी सुरक्षित ठेवा, शेतमाल संकलन, सामूहिक विक्री व पारदर्शक देयके ट्रॅक करा.',
    backHome: 'मुख्यपृष्ठ',
    tabs: {
      OVERVIEW: 'माझे गट व सभासद दृश्य',
      DASHBOARD: 'ऑपरेशन्स डॅशबोर्ड',
      MEMBERS: 'सभासद व भूमिका',
      ASSETS: 'शेत संमती',
      PROCUREMENT: 'सामूहिक निविष्ठा खरेदी',
      AGGREGATION: 'संकलन व साठवणूक',
      SALES: 'सामूहिक विक्री',
      FINANCE: 'अर्थ व मंजुरी',
      CERTIFICATION: 'सेंद्रिय समन्वय',
      REPORTS: 'अहवाल व CSV',
      ADMIN: 'प्लॅटफॉर्म पडताळणी',
    },
    registerTitle: 'नवीन FPO, सहकारी संस्था, बचत गट किंवा शेतकरी गट नोंदणी करा',
    registerCta: 'संस्था तयार करा',
    discoverTitle: 'गट शोधा व सहभागी होण्याची विनंती करा',
    myGroupsTitle: 'तुमच्या संस्था व सभासदत्व',
    activeGroupLabel: 'निवडलेले FPO कार्यक्षेत्र',
    legalNotice:
      'कृषीसेतूवरील प्लॅटफॉर्म नोंदणी ही डिजिटल समन्वयासाठी आहे; ती कंपनी किंवा सहकारी कायद्यांतर्गत वैधानिक नोंदणीपेक्षा पूर्णपणे वेगळी आहे.',
    sandboxNotice:
      'आर्थिक सँडबॉक्स मोड सक्रिय आहे. कोणताही प्रत्यक्ष INR व्यवहार किंवा बँक ट्रान्सफर केला जात नाही.',
    voiceStart: 'आवाजाने भरा',
    voiceStop: 'रेकॉर्डिंग थांबवा',
    voiceConfirmTitle: 'लागू करण्यापूर्वी आवाज मजकूर तपासा',
    voiceApply: 'खात्री करा व लागू करा',
    voiceDiscard: 'रद्द करा',
  },
};

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatKg(baseMilli: number): string {
  return `${(baseMilli / 1000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`;
}

export const FpoManagementSection: React.FC<FpoManagementSectionProps> = ({
  session,
  apiClient,
  locale,
  farms,
  parcels,
  plots,
  cropCycles,
  harvests,
  produceLots,
  onBackToHome,
}) => {
  const c = COPY[locale] ?? COPY.en;
  const [activeTab, setActiveTab] = useState<FpoWorkspaceTab>('OVERVIEW');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Core data state
  const [myOrgs, setMyOrgs] = useState<FpoOrganisationProfileDto[]>([]);
  const [discoverOrgs, setDiscoverOrgs] = useState<FpoOrganisationProfileDto[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [personalSummary, setPersonalSummary] = useState<FpoMemberPersonalSummaryDto | null>(null);

  // Selected FPO workspace data
  const [dashboard, setDashboard] = useState<FpoOperationsDashboardDto | null>(null);
  const [members, setMembers] = useState<FpoMemberRecordDto[]>([]);
  const [membershipHistory, setMembershipHistory] = useState<FpoMembershipHistoryEventDto[]>([]);
  const [assetAssocs, setAssetAssocs] = useState<FpoMemberAssetAssociationDto[]>([]);
  const [procurementDists, setProcurementDists] = useState<FpoInputProcurementDistributionDto[]>([]);
  const [centres, setCentres] = useState<FpoCollectionCentreDto[]>([]);
  const [schedules, setSchedules] = useState<FpoCollectionScheduleDto[]>([]);
  const [aggregations, setAggregations] = useState<FpoProduceAggregationDto[]>([]);
  const [collectiveListings, setCollectiveListings] = useState<FpoCollectiveListingSummaryDto[]>([]);
  const [collectiveOrders, setCollectiveOrders] = useState<Record<string, unknown>[]>([]);
  const [financialAllocations, setFinancialAllocations] = useState<FpoMemberFinancialAllocationDto[]>([]);
  const [governanceApprovals, setGovernanceApprovals] = useState<FpoGovernanceApprovalDto[]>([]);
  const [certCoord, setCertCoord] = useState<FpoCertificationCoordinationDto | null>(null);
  const [reportExport, setReportExport] = useState<FpoReportExportDto | null>(null);
  const [adminOrgs, setAdminOrgs] = useState<FpoOrganisationProfileDto[]>([]);

  // Dashboard filters
  const [dashDistrict, setDashDistrict] = useState('');
  const [dashVillage, setDashVillage] = useState('');
  const [dashCrop, setDashCrop] = useState('');
  const [dashSeason, setDashSeason] = useState('');

  // Voice entry with mandatory confirmation
  const [listeningField, setListeningField] = useState<string | null>(null);
  const [pendingVoice, setPendingVoice] = useState<{ field: string; transcript: string } | null>(null);

  // Registration form
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<FpoOrganisationType>('FPO');
  const [orgState, setOrgState] = useState('Maharashtra');
  const [orgDistrict, setOrgDistrict] = useState('Nashik');
  const [orgBlock, setOrgBlock] = useState('Niphad');
  const [orgVillage, setOrgVillage] = useState('');
  const [orgRegNum, setOrgRegNum] = useState('');
  const [orgRegAuthority, setOrgRegAuthority] = useState('');
  const [orgCrops, setOrgCrops] = useState('Onion, Grapes');
  const [orgObjectives, setOrgObjectives] = useState('');
  const [orgSubmitNow, setOrgSubmitNow] = useState(true);

  // Invite member form
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<FpoMembershipRole>('MEMBER_FARMER');
  const [inviteNote, setInviteNote] = useState('');

  // Asset consent form
  const [assocAssetType, setAssocAssetType] = useState<FpoAssetAssociationType>('FARM');
  const [assocAssetId, setAssocAssetId] = useState('');
  const [assocOpMgmt, setAssocOpMgmt] = useState(false);
  const [assocCustody, setAssocCustody] = useState(true);
  const [assocAgg, setAssocAgg] = useState(true);
  const [assocMkt, setAssocMkt] = useState(true);
  const [assocConsentChecked, setAssocConsentChecked] = useState(false);
  const [assocNotes, setAssocNotes] = useState('');

  // Collection centre & schedule forms
  const [centreName, setCentreName] = useState('');
  const [centreAddress, setCentreAddress] = useState('');
  const [centreCapacityKg, setCentreCapacityKg] = useState('15000');
  const [schedCentreId, setSchedCentreId] = useState('');
  const [schedCrop, setSchedCrop] = useState('');
  const [schedDate, setSchedDate] = useState(new Date().toISOString().slice(0, 10));

  // Aggregation form
  const [aggMemberTenantId, setAggMemberTenantId] = useState(session.tenantId);
  const [aggCentreId, setAggCentreId] = useState('');
  const [aggLotId, setAggLotId] = useState('');
  const [aggOwnership, setAggOwnership] = useState<FpoProduceOwnershipModel>('MEMBER_OWNED_FPO_CUSTODY');
  const [aggGrossKg, setAggGrossKg] = useState('');
  const [aggAcceptedKg, setAggAcceptedKg] = useState('');
  const [aggRejectedKg, setAggRejectedKg] = useState('0');
  const [aggGrade, setAggGrade] = useState<FpoQualityGrade>('GRADE_A');
  const [aggMoisturePct, setAggMoisturePct] = useState('11.5');
  const [aggSlipRef, setAggSlipRef] = useState('');

  // Collective listing form
  const [saleAggId, setSaleAggId] = useState('');
  const [saleQtyKg, setSaleQtyKg] = useState('');
  const [saleOwnership, setSaleOwnership] = useState<FpoCollectiveListingOwnershipModel>('MEMBER_OWNED_AUTHORIZED_MARKETING');
  const [saleTitle, setSaleTitle] = useState('');
  const [salePriceInr, setSalePriceInr] = useState('');
  const [salePickupLabel, setSalePickupLabel] = useState('');
  const [saleOrganicClaim, setSaleOrganicClaim] = useState(false);

  // Procurement distribution form
  const [distRfqId, setDistRfqId] = useState('');
  const [distMemberTenantId, setDistMemberTenantId] = useState(session.tenantId);
  const [distMemberName, setDistMemberName] = useState(session.displayName);
  const [distRequestedPacks, setDistRequestedPacks] = useState('10');
  const [distDistributedPacks, setDistDistributedPacks] = useState('5');
  const [distBatchNo, setDistBatchNo] = useState('');
  const [distConsent, setDistConsent] = useState(true);

  // Financial allocation form
  const [finOrderId, setFinOrderId] = useState('');
  const [finAggId, setFinAggId] = useState('');
  const [finMethod, setFinMethod] = useState<FpoFinancialAllocationMethod>('QUANTITY_BASED');
  const [finQtyKg, setFinQtyKg] = useState('');
  const [finUnitPriceInr, setFinUnitPriceInr] = useState('');
  const [finCommissionInr, setFinCommissionInr] = useState('0');
  const [finCommissionReason, setFinCommissionReason] = useState('Board-approved FPO handling & marketing fee');
  const [finNotes, setFinNotes] = useState('');

  const selectedOrg = useMemo(
    () => myOrgs.find((o) => o.id === selectedGroupId) ?? myOrgs[0] ?? null,
    [myOrgs, selectedGroupId]
  );

  const startVoiceCapture = (field: string) => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setFeedback({
        kind: 'error',
        text: 'Voice recognition is not available in this browser; please type directly.',
      });
      return;
    }
    const rec = new SpeechRec();
    rec.lang = locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
    rec.interimResults = false;
    setListeningField(field);
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
      if (text) {
        setPendingVoice({ field, transcript: text });
      }
    };
    rec.onerror = () => setListeningField(null);
    rec.onend = () => setListeningField(null);
    rec.start();
  };

  const applyConfirmedVoice = () => {
    if (!pendingVoice) return;
    if (pendingVoice.field === 'orgName') setOrgName(pendingVoice.transcript);
    if (pendingVoice.field === 'orgObjectives') setOrgObjectives(pendingVoice.transcript);
    if (pendingVoice.field === 'saleTitle') setSaleTitle(pendingVoice.transcript);
    setPendingVoice(null);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [mine, disc, summary] = await Promise.all([
        apiClient.listMyFpoOrganisations(session),
        apiClient.discoverFpoOrganisations(session),
        apiClient.getFpoMemberPersonalSummary(session),
      ]);
      setMyOrgs(mine);
      setDiscoverOrgs(disc);
      setPersonalSummary(summary);
      setSelectedGroupId((prev) => (prev && mine.some((m) => m.id === prev) ? prev : mine[0]?.id ?? ''));
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load FPO records.',
      });
    } finally {
      setLoading(false);
    }
  }, [apiClient, session]);

  const loadSelectedGroupTab = useCallback(
    async (groupId: string, tab: FpoWorkspaceTab) => {
      if (!groupId && tab !== 'OVERVIEW' && tab !== 'ADMIN') return;
      setLoading(true);
      try {
        if (tab === 'DASHBOARD') {
          const d = await apiClient.getFpoOperationsDashboard(session, groupId, {
            district: dashDistrict || undefined,
            village: dashVillage || undefined,
            crop: dashCrop || undefined,
            season: dashSeason || undefined,
          });
          setDashboard(d);
        } else if (tab === 'MEMBERS') {
          const [m, h] = await Promise.all([
            apiClient.listFpoMembers(session, groupId),
            apiClient.listFpoMembershipHistory(session, groupId),
          ]);
          setMembers(m);
          setMembershipHistory(h);
        } else if (tab === 'ASSETS') {
          const a = await apiClient.listFpoAssetAssociations(session, groupId);
          setAssetAssocs(a);
        } else if (tab === 'PROCUREMENT') {
          const d = await apiClient.listFpoProcurementDistributions(session, groupId);
          setProcurementDists(d);
        } else if (tab === 'AGGREGATION') {
          const [ctrs, schs, aggs] = await Promise.all([
            apiClient.listFpoCollectionCentres(session, groupId),
            apiClient.listFpoCollectionSchedules(session, groupId),
            apiClient.listFpoProduceAggregations(session, groupId),
          ]);
          setCentres(ctrs);
          setSchedules(schs);
          setAggregations(aggs);
          if (ctrs[0] && !aggCentreId) setAggCentreId(ctrs[0].id);
          if (ctrs[0] && !schedCentreId) setSchedCentreId(ctrs[0].id);
        } else if (tab === 'SALES') {
          const [aggs, sales] = await Promise.all([
            apiClient.listFpoProduceAggregations(session, groupId),
            apiClient.listFpoCollectiveSalesAndOrders(session, groupId),
          ]);
          setAggregations(aggs);
          setCollectiveListings(sales.listings);
          setCollectiveOrders(sales.orders);
        } else if (tab === 'FINANCE') {
          const [fins, govs, aggs, sales] = await Promise.all([
            apiClient.listFpoMemberFinancialAllocations(session, groupId),
            apiClient.listFpoGovernanceApprovals(session, groupId),
            apiClient.listFpoProduceAggregations(session, groupId),
            apiClient.listFpoCollectiveSalesAndOrders(session, groupId),
          ]);
          setFinancialAllocations(fins);
          setGovernanceApprovals(govs);
          setAggregations(aggs);
          setCollectiveOrders(sales.orders);
        } else if (tab === 'CERTIFICATION') {
          const cert = await apiClient.getFpoCertificationCoordination(session, groupId);
          setCertCoord(cert);
        } else if (tab === 'ADMIN') {
          const list = await apiClient.adminListFpoOrganisations(session, 'ALL');
          setAdminOrgs(list);
        }
      } catch (err) {
        setFeedback({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Could not load section data.',
        });
      } finally {
        setLoading(false);
      }
    },
    [apiClient, session, dashDistrict, dashVillage, dashCrop, dashSeason, aggCentreId, schedCentreId]
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab !== 'OVERVIEW') {
      void loadSelectedGroupTab(selectedOrg?.id ?? '', activeTab);
    }
  }, [activeTab, selectedOrg?.id, loadSelectedGroupTab]);

  // Helper to run an action cleanly
  const runAction = async (fn: () => Promise<void>, successMsg: string) => {
    setFeedback(null);
    setLoading(true);
    try {
      await fn();
      setFeedback({ kind: 'success', text: successMsg });
      await loadOverview();
      if (selectedOrg?.id && activeTab !== 'OVERVIEW') {
        await loadSelectedGroupTab(selectedOrg.id, activeTab);
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadCsv = (rep: FpoReportExportDto) => {
    const blob = new Blob([rep.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rep.groupName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${rep.reportType.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectableAssets = useMemo(() => {
    switch (assocAssetType) {
      case 'FARM':
        return farms.map((f) => ({ id: f.farmId, label: `${f.farmName} (${f.location.villageName || f.location.districtName})` }));
      case 'LAND_PARCEL':
        return parcels.map((p) => ({ id: p.parcelId, label: `${p.parcelName} (${p.surveyOrGatNumber ?? 'Survey'})` }));
      case 'PLOT':
        return plots.map((p) => ({ id: p.plotId, label: `${p.plotName} (${p.declaredAreaHectares} ha)` }));
      case 'CROP_CYCLE':
        return cropCycles.map((cc) => ({ id: cc.cropCycleId, label: `${cc.cropName} — ${cc.season}` }));
      case 'HARVEST_RECORD':
        return harvests.map((h) => ({ id: h.harvestId, label: `${h.harvestCode} — ${h.cropName} (${h.quantity} ${h.unit})` }));
      case 'PRODUCE_LOT':
        return produceLots.map((l) => ({ id: l.lotId, label: `${l.lotCode} — ${l.cropName} (${l.quantity} ${l.unit})` }));
      default:
        return [];
    }
  }, [assocAssetType, farms, parcels, plots, cropCycles, harvests, produceLots]);

  return (
    <section className="space-y-6 pb-16" data-testid="fpo-management-platform">
      {/* Header Bar */}
      <div className="border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              {c.backHome}
            </button>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                {c.heading}
              </h1>
              <p className="mt-0.5 text-sm text-slate-600">{c.subheading}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {myOrgs.length > 0 && (
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <span>{c.activeGroupLabel}:</span>
                <select
                  aria-label={c.activeGroupLabel}
                  value={selectedOrg?.id ?? ''}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                >
                  {myOrgs.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.groupName} ({org.myMembershipRole ?? org.groupType})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              onClick={() => {
                void loadOverview();
                if (selectedOrg?.id && activeTab !== 'OVERVIEW') {
                  void loadSelectedGroupTab(selectedOrg.id, activeTab);
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Inline governance/sandbox strip (clean hairline, zero pill clutter) */}
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            {c.legalNotice}
          </span>
          <span className="text-slate-500">{c.sandboxNotice}</span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-4 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Voice Confirmation Bar */}
      {pendingVoice && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            {c.voiceConfirmTitle}
          </p>
          <p className="mt-1 text-sm font-medium text-slate-900">“{pendingVoice.transcript}”</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={applyConfirmedVoice}
              className="min-h-[44px] rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              {c.voiceApply}
            </button>
            <button
              type="button"
              onClick={() => setPendingVoice(null)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"
            >
              {c.voiceDiscard}
            </button>
          </div>
        </div>
      )}

      {/* Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="FPO Platform Modules"
        className="flex gap-1 overflow-x-auto border-b border-slate-200 pb-px"
      >
        {(Object.keys(c.tabs) as FpoWorkspaceTab[]).map((tabKey) => {
          const active = activeTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`fpo-tab-${tabKey.toLowerCase()}`}
              onClick={() => setActiveTab(tabKey)}
              className={`min-h-[44px] whitespace-nowrap border-b-2 px-3.5 text-sm font-semibold transition-colors ${
                active
                  ? 'border-emerald-700 text-emerald-900'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {c.tabs[tabKey]}
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          TAB 1: MEMBER PERSONAL VIEW, MY GROUPS, DISCOVERY & REGISTRATION
          ==================================================================== */}
      {activeTab === 'OVERVIEW' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left 7 cols: My Memberships + Personal Member Ledger + Discovery */}
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Building2 className="h-5 w-5 text-emerald-700" />
                  {c.myGroupsTitle}
                </h2>
                <span className="text-xs font-semibold tabular-nums text-slate-500">
                  {personalSummary?.memberships.length ?? myOrgs.length} memberships
                </span>
              </div>

              {personalSummary && personalSummary.memberships.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {personalSummary.memberships.map((m) => (
                    <li key={m.id} className="py-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">{m.groupName}</p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {m.groupType} · {m.districtName}, {m.stateName} · Role:{' '}
                            <strong className="text-slate-800">{m.memberRole}</strong> · Status:{' '}
                            <strong className="text-emerald-800">{m.membershipStatus}</strong>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Platform Verification: {m.platformVerificationStatus} · Legal Entity:{' '}
                            {m.isLegallyRegisteredEntity ? 'Verified Statutory Entity' : 'Platform Coordination / Unverified'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {m.membershipStatus === 'INVITED' && (
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  () => apiClient.acceptFpoInvitation(session, m.farmerGroupId).then(() => undefined),
                                  'Invitation accepted.'
                                )
                              }
                              className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              Accept Invitation
                            </button>
                          )}
                          {m.membershipStatus === 'APPROVED' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedGroupId(m.farmerGroupId);
                                  setActiveTab('DASHBOARD');
                                }}
                                className="min-h-[44px] rounded-lg border border-emerald-700 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                              >
                                Open Workspace
                              </button>
                              {m.memberRole !== 'FPO_OWNER' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void runAction(
                                      () =>
                                        apiClient
                                          .exitFpoOrganisation(session, m.farmerGroupId, 'Voluntary member exit')
                                          .then(() => undefined),
                                      'Exited organisation and withdrew active asset consent.'
                                    )
                                  }
                                  className="min-h-[44px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                                >
                                  Exit Group
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-sm text-slate-500">
                  You have not joined or created an FPO or farmer group yet. Register one on the right or request to join a group below.
                </p>
              )}
            </div>

            {/* Member Self-Service Receipts & Entitlements */}
            {personalSummary && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="text-base font-bold text-slate-900">
                  Member Self-Service Ledger (Your Produce, Inputs & Payout Entitlements)
                </h2>
                <div className="grid grid-cols-2 gap-3 border-b border-slate-100 pb-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Consented Assets</p>
                    <p className="text-lg font-bold tabular-nums text-slate-900">
                      {personalSummary.assetAssociations.filter((a) => a.associationStatus === 'ACTIVE').length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Collection Receipts</p>
                    <p className="text-lg font-bold tabular-nums text-slate-900">
                      {personalSummary.produceAggregations.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Input Allocations</p>
                    <p className="text-lg font-bold tabular-nums text-slate-900">
                      {personalSummary.procurementDistributions.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Financial Statements</p>
                    <p className="text-lg font-bold tabular-nums text-emerald-800">
                      {personalSummary.financialAllocations.length}
                    </p>
                  </div>
                </div>

                {personalSummary.procurementDistributions.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Pending Input Receipt Acknowledgements
                    </h3>
                    <ul className="mt-2 divide-y divide-slate-100">
                      {personalSummary.procurementDistributions.map((d) => (
                        <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                          <div>
                            <p className="font-semibold text-slate-800">
                              Distributed {d.distributedPacks}/{d.approvedPacks} packs · Batch: {d.productBatchNumber ?? 'N/A'}
                            </p>
                            <p className="text-xs text-slate-500">
                              Status: {d.distributionStatus} · Outstanding: {d.outstandingPacks} packs
                            </p>
                          </div>
                          {!d.memberAcknowledgedReceipt && d.distributedPacks > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  () =>
                                    apiClient
                                      .acknowledgeFpoProcurementDistribution(session, d.id, 'Received in good condition')
                                      .then(() => undefined),
                                  'Input receipt acknowledged.'
                                )
                              }
                              className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white"
                            >
                              Acknowledge Receipt
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Discover Groups */}
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
                {c.discoverTitle}
              </h2>
              {discoverOrgs.length === 0 ? (
                <p className="py-4 text-sm text-slate-500">No discoverable organisations found yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {discoverOrgs.map((org) => (
                    <li key={org.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-semibold text-slate-900">{org.groupName}</p>
                        <p className="text-xs text-slate-600">
                          {org.groupType} · {org.districtName}, {org.stateName} · {org.platformVerificationStatus}
                        </p>
                      </div>
                      {!org.myMembershipStatus ? (
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () =>
                                apiClient
                                  .requestToJoinFpo(session, org.id, { requestNote: 'Requesting membership via KrishiSetu' })
                                  .then(() => undefined),
                              `Join request sent to ${org.groupName}.`
                            )
                          }
                          className="min-h-[44px] rounded-lg border border-emerald-700 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                        >
                          Request to Join
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-slate-500">
                          {org.myMembershipStatus} ({org.myMembershipRole})
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right 5 cols: Register New FPO/FPC/Coop/SHG/FIG/PGS/Informal Collective */}
          <div className="lg:col-span-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  const created = await apiClient.createOrUpdateFpoOrganisation(session, {
                    groupName: orgName,
                    groupType: orgType,
                    stateName: orgState,
                    districtName: orgDistrict,
                    talukaName: orgBlock || null,
                    villageName: orgVillage || null,
                    externalRegistrationNumber: orgRegNum || null,
                    externalAuthorityName: orgRegAuthority || null,
                    cropsFocus: orgCrops
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                    objectives: orgObjectives || null,
                    submitForVerification: orgSubmitNow,
                  });
                  setSelectedGroupId(created.id);
                  setOrgName('');
                  setOrgRegNum('');
                  setOrgObjectives('');
                }, 'Organisation created cleanly.');
              }}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
                {c.registerTitle}
              </h2>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">Organisation Name *</label>
                  <button
                    type="button"
                    onClick={() => startVoiceCapture('orgName')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"
                  >
                    {listeningField === 'orgName' ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {listeningField === 'orgName' ? c.voiceStop : c.voiceStart}
                  </button>
                </div>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. Sahyadri Onion Producers FPC"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Organisation Type *</label>
                <select
                  value={orgType}
                  onChange={(e) => setOrgType(e.target.value as FpoOrganisationType)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  {FPO_ORG_TYPES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label[locale] ?? opt.label.en}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700">State *</label>
                  <input
                    required
                    value={orgState}
                    onChange={(e) => setOrgState(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">District *</label>
                  <input
                    required
                    value={orgDistrict}
                    onChange={(e) => setOrgDistrict(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Block / Taluka</label>
                  <input
                    value={orgBlock}
                    onChange={(e) => setOrgBlock(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Village</label>
                  <input
                    value={orgVillage}
                    onChange={(e) => setOrgVillage(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              {orgType !== 'INFORMAL_COLLECTIVE' && orgType !== 'PGS_LOCAL_GROUP' && (
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">
                      CIN / Reg. Number (Optional)
                    </label>
                    <input
                      value={orgRegNum}
                      onChange={(e) => setOrgRegNum(e.target.value)}
                      placeholder="External statutory ID"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Registering Authority</label>
                    <input
                      value={orgRegAuthority}
                      onChange={(e) => setOrgRegAuthority(e.target.value)}
                      placeholder="MCA / Registrar of Co-ops"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-700">Primary Crops Focus</label>
                <input
                  value={orgCrops}
                  onChange={(e) => setOrgCrops(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Objectives</label>
                <textarea
                  rows={2}
                  value={orgObjectives}
                  onChange={(e) => setOrgObjectives(e.target.value)}
                  placeholder="Collective input procurement, grading, direct B2B sales"
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={orgSubmitNow}
                  onChange={(e) => setOrgSubmitNow(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                />
                Submit immediately for KrishiSetu platform verification review
              </label>

              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {c.registerCta}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 2: FPO OPERATIONS DASHBOARD (100% LIVE DB METRICS + FILTERS)
          ==================================================================== */}
      {activeTab === 'DASHBOARD' && (
        <div className="space-y-6">
          {!selectedOrg ? (
            <p className="text-sm text-slate-600">Select or create an FPO organisation first.</p>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="grid gap-3 sm:grid-cols-5">
                  <input
                    value={dashDistrict}
                    onChange={(e) => setDashDistrict(e.target.value)}
                    placeholder="Filter by District"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    value={dashVillage}
                    onChange={(e) => setDashVillage(e.target.value)}
                    placeholder="Filter by Village"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    value={dashCrop}
                    onChange={(e) => setDashCrop(e.target.value)}
                    placeholder="Filter by Crop"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    value={dashSeason}
                    onChange={(e) => setDashSeason(e.target.value)}
                    placeholder="Filter by Season"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void loadSelectedGroupTab(selectedOrg.id, 'DASHBOARD')}
                    className="min-h-[44px] rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Apply Filters
                  </button>
                </div>
              </div>

              {dashboard && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Active / Total Members
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                        {dashboard.metrics.activeMembers} / {dashboard.metrics.totalMembers}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {dashboard.metrics.pendingMemberships} pending requests/invites
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Consented Farms & Area
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                        {dashboard.metrics.associatedFarmsCount} farms ·{' '}
                        {dashboard.metrics.totalAssociatedAreaHectares} ha
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {dashboard.metrics.associatedPlotsCount} plots ·{' '}
                        {dashboard.metrics.activeCropCyclesCount} active crop cycles
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Aggregated Available Stock
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">
                        {formatKg(dashboard.metrics.availableInventoryBaseMilli)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Accepted: {formatKg(dashboard.metrics.aggregatedAcceptedBaseMilli)} · Allocated/Sold:{' '}
                        {formatKg(dashboard.metrics.allocatedOrSoldBaseMilli)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Member Net Payables (Sandbox)
                      </p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                        {formatInr(dashboard.metrics.totalNetMemberPayablePaise)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Outstanding: {formatInr(dashboard.metrics.outstandingMemberPayablePaise)} · Pending Approvals:{' '}
                        {dashboard.metrics.pendingGovernanceApprovalsCount}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                        Crop-Wise Associated Cultivation Area
                      </h3>
                      {dashboard.metrics.cropWiseArea.length === 0 ? (
                        <p className="py-4 text-sm text-slate-500">No consented active crop cycles yet.</p>
                      ) : (
                        <table className="mt-2 w-full text-left text-sm">
                          <thead className="border-b border-slate-200 text-xs text-slate-500">
                            <tr>
                              <th className="py-2">Crop</th>
                              <th className="py-2">Season</th>
                              <th className="py-2 text-right">Cycles</th>
                              <th className="py-2 text-right">Area (ha)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 tabular-nums">
                            {dashboard.metrics.cropWiseArea.map((row, idx) => (
                              <tr key={`${row.cropName}-${row.season}-${idx}`}>
                                <td className="py-2 font-medium text-slate-900">{row.cropName}</td>
                                <td className="py-2 text-slate-600">{row.season}</td>
                                <td className="py-2 text-right">{row.cyclesCount}</td>
                                <td className="py-2 text-right font-semibold">{row.areaHectares}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-sm">
                      <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                        Commerce, Procurement & Organic Readiness
                      </h3>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600">Bulk Input Procurement RFQs</span>
                        <span className="font-semibold tabular-nums">{dashboard.metrics.procurementRfqsCount}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600">Collective Produce Listings</span>
                        <span className="font-semibold tabular-nums">{dashboard.metrics.collectiveListingsCount}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600">Open B2B Buyer Orders / Shipments</span>
                        <span className="font-semibold tabular-nums">
                          {dashboard.metrics.openBuyerOrdersCount} / {dashboard.metrics.dispatchedShipmentsCount}
                        </span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600">Group Organic Applications</span>
                        <span className="font-semibold tabular-nums">
                          {dashboard.metrics.certificationSummary.groupApplicationsCount}
                        </span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600">Explicitly Certified Member Farms</span>
                        <span className="font-semibold tabular-nums text-emerald-800">
                          {dashboard.metrics.certificationSummary.certifiedMemberFarmsCount}
                        </span>
                      </div>
                      <p className="border-t border-slate-100 pt-2 text-xs text-slate-500">
                        {dashboard.organisation.legalDistinctionNotice}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 3: MEMBERS, 11-ROLE RBAC & MEMBERSHIP HISTORY
          ==================================================================== */}
      {activeTab === 'MEMBERS' && selectedOrg && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
                <Users className="h-5 w-5 text-emerald-700" />
                Members & Role Assignments ({members.length})
              </h2>
              <ul className="divide-y divide-slate-100">
                {members.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {m.memberDisplayName}{' '}
                        <span className="text-xs font-normal text-slate-500">{m.memberPhoneMasked}</span>
                      </p>
                      <p className="text-xs text-slate-600">
                        Role: <strong>{m.memberRole}</strong> · Status: <strong>{m.membershipStatus}</strong> ·
                        Rejoins: {m.rejoinCount}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {m.membershipStatus === 'REQUESTED' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                () =>
                                  apiClient
                                    .manageFpoMember(session, selectedOrg.id, m.id, { action: 'APPROVE' })
                                    .then(() => undefined),
                                `${m.memberDisplayName} approved.`
                              )
                            }
                            className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                () =>
                                  apiClient
                                    .manageFpoMember(session, selectedOrg.id, m.id, { action: 'REJECT' })
                                    .then(() => undefined),
                                'Membership request rejected.'
                              )
                            }
                            className="min-h-[44px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {m.membershipStatus === 'APPROVED' && (
                        <select
                          aria-label={`Change role for ${m.memberDisplayName}`}
                          value={m.memberRole}
                          onChange={(e) =>
                            void runAction(
                              () =>
                                apiClient
                                  .manageFpoMember(session, selectedOrg.id, m.id, {
                                    action: 'UPDATE_ROLE',
                                    memberRole: e.target.value as FpoMembershipRole,
                                  })
                                  .then(() => undefined),
                              `Updated role for ${m.memberDisplayName}.`
                            )
                          }
                          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                        >
                          {FPO_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                Immutable Membership Lifecycle History
              </h3>
              <ul className="mt-2 divide-y divide-slate-100 text-xs text-slate-600">
                {membershipHistory.slice(0, 15).map((h) => (
                  <li key={h.id} className="flex justify-between py-2">
                    <span>
                      <strong>{h.eventType}</strong>: {h.previousStatus ?? 'NEW'} → {h.newStatus} ({h.newRole})
                      {h.reason ? ` — ${h.reason}` : ''}
                    </span>
                    <span className="tabular-nums text-slate-400">{h.createdAtIso.slice(0, 16)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await apiClient.inviteFpoMember(session, selectedOrg.id, {
                  phoneE164: invitePhone,
                  memberRole: inviteRole,
                  invitationNote: inviteNote || null,
                });
                setInvitePhone('');
                setInviteNote('');
              }, 'Member invited by mobile number.');
            }}
            className="h-fit rounded-xl border border-slate-200 bg-white p-5 space-y-4 lg:col-span-4"
          >
            <h2 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
              <UserPlus className="h-5 w-5 text-emerald-700" />
              Invite Member by Mobile Number
            </h2>
            <div>
              <label className="text-xs font-semibold text-slate-700">Mobile Number (E.164) *</label>
              <input
                required
                value={invitePhone}
                onChange={(e) => setInvitePhone(e.target.value)}
                placeholder="+9198XXXXXXXX"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Assigned Role *</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as FpoMembershipRole)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {FPO_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Invitation Note</label>
              <input
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="Role responsibilities"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Send Invitation
            </button>
          </form>
        </div>
      )}

      {/* ====================================================================
          TAB 4: CONSENT-GATED MEMBER FARM & PRODUCE ASSET ASSOCIATIONS
          ==================================================================== */}
      {activeTab === 'ASSETS' && selectedOrg && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
              Consented Member Farm, Plot, Harvest & Lot Associations
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              Legal ownership always stays with the Member Farmer. Withdrawing consent immediately stops future aggregation or collective sale authorization.
            </p>
            <ul className="mt-3 divide-y divide-slate-100">
              {assetAssocs.map((a) => (
                <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">{a.assetLabel}</p>
                    <p className="text-xs text-slate-600">
                      Legal Owner: <strong>{a.legalOwnerParty}</strong> · Status: <strong>{a.associationStatus}</strong>
                    </p>
                    <p className="text-xs text-slate-500">
                      Rights: {a.aggregationAuthorized ? 'Aggregation ' : ''}
                      {a.marketingSellingAuthorized ? '· Collective Marketing ' : ''}
                      {a.custodyAuthorized ? '· Custody ' : ''}
                      · Valid from {a.consentValidFrom}
                    </p>
                  </div>
                  {a.memberTenantId === session.tenantId && a.associationStatus === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () =>
                            apiClient
                              .updateFpoAssetAssociationStatus(session, a.id, {
                                action: 'WITHDRAW',
                                reason: 'Member withdrew association consent',
                              })
                              .then(() => undefined),
                          'Asset consent withdrawn.'
                        )
                      }
                      className="min-h-[44px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700"
                    >
                      Withdraw Consent
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await apiClient.associateFpoMemberAsset(session, {
                  farmerGroupId: selectedOrg.id,
                  assetType: assocAssetType,
                  assetId: assocAssetId,
                  operationalManagementAuthorized: assocOpMgmt,
                  custodyAuthorized: assocCustody,
                  aggregationAuthorized: assocAgg,
                  marketingSellingAuthorized: assocMkt,
                  consentScopeNotes: assocNotes || null,
                  memberExplicitConsentGranted: assocConsentChecked,
                });
                setAssocConsentChecked(false);
              }, 'Asset associated with explicit member consent.');
            }}
            className="h-fit rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5"
          >
            <h2 className="border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
              Associate Your Farm / Plot / Lot with Explicit Consent
            </h2>
            <div>
              <label className="text-xs font-semibold text-slate-700">Asset Type *</label>
              <select
                value={assocAssetType}
                onChange={(e) => {
                  setAssocAssetType(e.target.value as FpoAssetAssociationType);
                  setAssocAssetId('');
                }}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="FARM">Farm</option>
                <option value="LAND_PARCEL">Land Parcel</option>
                <option value="PLOT">Plot</option>
                <option value="CROP_CYCLE">Crop Cycle</option>
                <option value="HARVEST_RECORD">Harvest Record</option>
                <option value="PRODUCE_LOT">Produce Lot</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Select Your Record *</label>
              <select
                required
                value={assocAssetId}
                onChange={(e) => setAssocAssetId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">-- Choose record --</option>
                {selectableAssets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-2 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={assocAgg} onChange={(e) => setAssocAgg(e.target.checked)} />
                Authorize Produce Aggregation at FPO Collection Centre
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={assocMkt} onChange={(e) => setAssocMkt(e.target.checked)} />
                Authorize Collective Marketing & Selling (Member Retains Ownership)
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={assocCustody} onChange={(e) => setAssocCustody(e.target.checked)} />
                Authorize Physical Custody at Collection Centre / Warehouse
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={assocOpMgmt} onChange={(e) => setAssocOpMgmt(e.target.checked)} />
                Authorize Operational Advisory / Coordination
              </label>
            </div>
            <input
              value={assocNotes}
              onChange={(e) => setAssocNotes(e.target.value)}
              placeholder="Consent scope notes (optional)"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <label className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950">
              <input
                required
                type="checkbox"
                checked={assocConsentChecked}
                onChange={(e) => setAssocConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              I explicitly grant consent to associate this record with {selectedOrg.groupName}. Legal ownership remains with me.
            </label>
            <button
              type="submit"
              disabled={loading || !assocConsentChecked}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Grant Consent & Associate
            </button>
          </form>
        </div>
      )}

      {/* ====================================================================
          TAB 5: COLLECTIVE INPUT PROCUREMENT DISTRIBUTIONS (EXTENDS GC-15)
          ==================================================================== */}
      {activeTab === 'PROCUREMENT' && selectedOrg && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <h2 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
              <ShoppingCart className="h-5 w-5 text-emerald-700" />
              Member-Wise Collective Input Procurement & Distribution
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              Extends GC-15 Bulk RFQs & Quotations with member-wise requested, approved, procured, distributed, and acknowledged pack tracking.
            </p>
            <ul className="mt-3 divide-y divide-slate-100">
              {procurementDists.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{d.memberDisplayName}</p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Req: {d.requestedPacks} · Approved: {d.approvedPacks} · Distributed: {d.distributedPacks} ·
                      Outstanding: {d.outstandingPacks} · Status: {d.distributionStatus}
                    </p>
                    <p className="text-xs text-slate-500">
                      Batch: {d.productBatchNumber ?? 'Pending'} · Consent: {d.memberConsentRecorded ? 'Yes' : 'No'} ·
                      Receipt Ack: {d.memberAcknowledgedReceipt ? 'Confirmed' : 'Pending'}
                    </p>
                  </div>
                  {d.memberTenantId === session.tenantId && !d.memberAcknowledgedReceipt && (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () =>
                            apiClient
                              .acknowledgeFpoProcurementDistribution(session, d.id, 'Verified packs received')
                              .then(() => undefined),
                          'Member receipt acknowledged.'
                        )
                      }
                      className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white"
                    >
                      Acknowledge Receipt
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await apiClient.recordFpoProcurementDistribution(session, selectedOrg.id, {
                  bulkRfqId: distRfqId,
                  memberTenantId: distMemberTenantId,
                  memberDisplayName: distMemberName,
                  requestedPacks: Number(distRequestedPacks),
                  approvedPacks: Number(distRequestedPacks),
                  procuredPacks: Number(distRequestedPacks),
                  distributedPacks: Number(distDistributedPacks),
                  productBatchNumber: distBatchNo || null,
                  memberConsentRecorded: distConsent,
                });
              }, 'Member procurement distribution saved.');
            }}
            className="h-fit rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5"
          >
            <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
              Record Member Distribution (Linked to GC-15 Bulk RFQ)
            </h3>
            <input
              required
              value={distRfqId}
              onChange={(e) => setDistRfqId(e.target.value)}
              placeholder="GC-15 Bulk RFQ UUID *"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              value={distMemberTenantId}
              onChange={(e) => setDistMemberTenantId(e.target.value)}
              placeholder="Member Tenant UUID *"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              value={distMemberName}
              onChange={(e) => setDistMemberName(e.target.value)}
              placeholder="Member Name *"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                min="1"
                value={distRequestedPacks}
                onChange={(e) => setDistRequestedPacks(e.target.value)}
                placeholder="Requested Packs"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                required
                type="number"
                min="0"
                value={distDistributedPacks}
                onChange={(e) => setDistDistributedPacks(e.target.value)}
                placeholder="Distributed Packs"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <input
              value={distBatchNo}
              onChange={(e) => setDistBatchNo(e.target.value)}
              placeholder="Supplier Batch Number"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={distConsent} onChange={(e) => setDistConsent(e.target.checked)} />
              Member procurement consent verified
            </label>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
            >
              Save Member Distribution
            </button>
          </form>
        </div>
      )}

      {/* ====================================================================
          TAB 6: COLLECTION CENTRES, SCHEDULES & ATOMIC PRODUCE AGGREGATION
          ==================================================================== */}
      {activeTab === 'AGGREGATION' && selectedOrg && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Create Collection Centre */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  await apiClient.createFpoCollectionCentre(session, selectedOrg.id, {
                    centreName,
                    stateName: selectedOrg.stateName,
                    districtName: selectedOrg.districtName,
                    addressText: centreAddress,
                    storageCapacityKg: Number(centreCapacityKg) || null,
                  });
                  setCentreName('');
                  setCentreAddress('');
                }, 'Collection centre registered.');
              }}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <h2 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                <Warehouse className="h-4 w-4 text-emerald-700" />
                Collection Centres & Warehouses ({centres.length})
              </h2>
              <input
                required
                value={centreName}
                onChange={(e) => setCentreName(e.target.value)}
                placeholder="Centre / Packhouse Name *"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                required
                value={centreAddress}
                onChange={(e) => setCentreAddress(e.target.value)}
                placeholder="Address *"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                type="number"
                value={centreCapacityKg}
                onChange={(e) => setCentreCapacityKg(e.target.value)}
                placeholder="Storage Capacity (kg)"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
              >
                Add Collection Centre
              </button>
              {centres.length > 0 && (
                <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs">
                  {centres.map((ctr) => (
                    <li key={ctr.id} className="py-2">
                      <strong>{ctr.centreName}</strong> ({ctr.centreCode}) · {ctr.addressText}
                    </li>
                  ))}
                </ul>
              )}
            </form>

            {/* Record Produce Aggregation (Weighment + Grading + Anti-Duplicate) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  await apiClient.recordFpoProduceAggregation(session, selectedOrg.id, {
                    memberTenantId: aggMemberTenantId,
                    collectionCentreId: aggCentreId,
                    produceLotId: aggLotId,
                    ownershipModel: aggOwnership,
                    grossDeliveredQuantity: Number(aggGrossKg),
                    acceptedQuantity: Number(aggAcceptedKg),
                    rejectedQuantity: Number(aggRejectedKg || 0),
                    qualityGrade: aggGrade,
                    moisturePct: aggMoisturePct ? Number(aggMoisturePct) : null,
                    weighmentSlipReference: aggSlipRef || null,
                  });
                  setAggGrossKg('');
                  setAggAcceptedKg('');
                }, 'Weighment & produce aggregation receipt recorded.');
              }}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <h2 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                <Scale className="h-4 w-4 text-emerald-700" />
                Record Weighment, Grading & Produce Aggregation
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <select
                  required
                  value={aggCentreId}
                  onChange={(e) => setAggCentreId(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                >
                  <option value="">Collection Centre *</option>
                  {centres.map((ctr) => (
                    <option key={ctr.id} value={ctr.id}>
                      {ctr.centreName}
                    </option>
                  ))}
                </select>
                <select
                  value={aggOwnership}
                  onChange={(e) => setAggOwnership(e.target.value as FpoProduceOwnershipModel)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                >
                  <option value="MEMBER_OWNED_FPO_CUSTODY">Member-Owned (FPO Custody)</option>
                  <option value="FPO_OWNED">FPO-Owned Stock</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  value={aggMemberTenantId}
                  onChange={(e) => setAggMemberTenantId(e.target.value)}
                  placeholder="Member Tenant UUID *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <input
                  required
                  value={aggLotId}
                  onChange={(e) => setAggLotId(e.target.value)}
                  placeholder="Source Produce Lot UUID *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  type="number"
                  step="0.1"
                  value={aggGrossKg}
                  onChange={(e) => setAggGrossKg(e.target.value)}
                  placeholder="Gross kg *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm"
                />
                <input
                  required
                  type="number"
                  step="0.1"
                  value={aggAcceptedKg}
                  onChange={(e) => setAggAcceptedKg(e.target.value)}
                  placeholder="Accepted kg *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm"
                />
                <input
                  type="number"
                  step="0.1"
                  value={aggRejectedKg}
                  onChange={(e) => setAggRejectedKg(e.target.value)}
                  placeholder="Rejected kg"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={aggGrade}
                  onChange={(e) => setAggGrade(e.target.value as FpoQualityGrade)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2 text-sm"
                >
                  <option value="GRADE_A">GRADE_A</option>
                  <option value="GRADE_B">GRADE_B</option>
                  <option value="GRADE_C">GRADE_C</option>
                  <option value="FAQ">FAQ</option>
                  <option value="ORGANIC_CERTIFIED">ORGANIC_CERTIFIED</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  value={aggMoisturePct}
                  onChange={(e) => setAggMoisturePct(e.target.value)}
                  placeholder="Moisture %"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm"
                />
                <input
                  value={aggSlipRef}
                  onChange={(e) => setAggSlipRef(e.target.value)}
                  placeholder="Weighment Slip #"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
              >
                Issue Weighment & Aggregation Receipt
              </button>
            </form>
          </div>

          {/* Aggregated Stock Ledger */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Package className="h-5 w-5 text-emerald-700" />
                Aggregated Produce Inventory ({aggregations.length} receipts)
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    () =>
                      apiClient
                        .createFpoCollectionSchedule(session, selectedOrg.id, {
                          collectionCentreId: schedCentreId || centres[0]?.id || '',
                          cropName: schedCrop,
                          scheduledDate: schedDate,
                        })
                        .then(() => setSchedCrop('')),
                    'Collection schedule posted.'
                  );
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  required
                  value={schedCrop}
                  onChange={(e) => setSchedCrop(e.target.value)}
                  placeholder="Schedule crop..."
                  className="min-h-[40px] rounded-lg border border-slate-300 px-2.5 text-xs"
                />
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-300 px-2 text-xs"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg border border-emerald-700 px-3 text-xs font-semibold text-emerald-800"
                >
                  Add Schedule ({schedules.length})
                </button>
              </form>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2">Receipt / Batch</th>
                    <th className="py-2">Member & Crop</th>
                    <th className="py-2">Ownership</th>
                    <th className="py-2 text-right">Accepted</th>
                    <th className="py-2 text-right">Available</th>
                    <th className="py-2">Organic Verified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {aggregations.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5">
                        <p className="font-semibold text-slate-900">{a.receiptNumber}</p>
                        <p className="text-xs text-slate-500">{a.aggregationBatchCode}</p>
                      </td>
                      <td className="py-2.5">
                        <p className="font-medium text-slate-900">
                          {a.memberDisplayName} · {a.cropName} ({a.qualityGrade})
                        </p>
                      </td>
                      <td className="py-2.5 text-xs text-slate-600">{a.ownershipModel}</td>
                      <td className="py-2.5 text-right">{formatKg(a.acceptedBaseMilli)}</td>
                      <td className="py-2.5 text-right font-semibold text-emerald-800">
                        {formatKg(a.availableInventoryBaseMilli)}
                      </td>
                      <td className="py-2.5 text-xs">
                        {a.verifiedOrganicEligible ? `Verified (${a.verifiedCertificateNumber})` : 'No'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 7: COLLECTIVE PRODUCE SALES (REUSES GC-07/08/09/10/11)
          ==================================================================== */}
      {activeTab === 'SALES' && selectedOrg && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
                <Store className="h-5 w-5 text-emerald-700" />
                Collective Produce Listings ({collectiveListings.length})
              </h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {collectiveListings.map((l) => (
                  <li key={l.listingId} className="py-3">
                    <p className="font-semibold text-slate-900">
                      {l.displayTitle} ({l.listingCode})
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {l.cropName} · {l.availableQuantity} {l.unit} · ₹{l.expectedPriceInr} ·{' '}
                      {l.collectiveOwnershipModel} · {l.organicClaimLabel} · {l.allocations.length} source lots
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
                Linked B2B Buyer Orders (GC-09 / GC-10 / GC-11) ({collectiveOrders.length})
              </h3>
              <ul className="mt-2 divide-y divide-slate-100 text-xs">
                {collectiveOrders.map((o) => (
                  <li key={String(o.id)} className="flex justify-between py-2.5">
                    <span>
                      <strong>{String(o.orderReference)}</strong> · {String(o.buyerDisplayName)} ·{' '}
                      {String(o.cropName)} ({String(o.orderedQuantity)} {String(o.unit)})
                    </span>
                    <span className="font-semibold tabular-nums">
                      ₹{String(o.totalAmountInr)} · {String(o.orderStatus)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAction(async () => {
                await apiClient.createFpoCollectiveListing(session, selectedOrg.id, {
                  ownershipModel: saleOwnership,
                  displayTitle: saleTitle,
                  qualityGrade: 'GRADE_A',
                  expectedPriceInr: Number(salePriceInr),
                  pickupLocationLabel: salePickupLabel || `${selectedOrg.districtName} Collection Centre`,
                  requestOrganicCertifiedClaim: saleOrganicClaim,
                  allocations: [{ aggregationId: saleAggId, allocateQuantityKg: Number(saleQtyKg) }],
                });
                setSaleTitle('');
                setSaleQtyKg('');
                setSalePriceInr('');
              }, 'Collective listing published to KrishiSetu B2B Marketplace.');
            }}
            className="h-fit rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5"
          >
            <h2 className="border-b border-slate-100 pb-2 text-base font-bold text-slate-900">
              Publish Collective Produce Listing
            </h2>
            <select
              required
              value={saleAggId}
              onChange={(e) => setSaleAggId(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Select Aggregated Source Batch *</option>
              {aggregations
                .filter((a) => a.availableInventoryBaseMilli > 0)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.receiptNumber} — {a.cropName} ({formatKg(a.availableInventoryBaseMilli)} avail, {a.ownershipModel})
                  </option>
                ))}
            </select>
            <select
              value={saleOwnership}
              onChange={(e) => setSaleOwnership(e.target.value as FpoCollectiveListingOwnershipModel)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="MEMBER_OWNED_AUTHORIZED_MARKETING">Member-Owned (Authorized Collective Marketing)</option>
              <option value="FPO_OWNED">FPO-Owned Stock</option>
            </select>
            <input
              required
              value={saleTitle}
              onChange={(e) => setSaleTitle(e.target.value)}
              placeholder="Listing Title *"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                step="0.1"
                value={saleQtyKg}
                onChange={(e) => setSaleQtyKg(e.target.value)}
                placeholder="Allocate Qty (kg) *"
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                required
                type="number"
                step="0.5"
                value={salePriceInr}
                onChange={(e) => setSalePriceInr(e.target.value)}
                placeholder="Price (INR/kg) *"
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <input
              required
              value={salePickupLabel}
              onChange={(e) => setSalePickupLabel(e.target.value)}
              placeholder="Collection Centre Pickup Location *"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={saleOrganicClaim}
                onChange={(e) => setSaleOrganicClaim(e.target.checked)}
              />
              Claim Certified Organic (verified strictly per contributing farm certificate)
            </label>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
            >
              Publish Collective Listing
            </button>
          </form>
        </div>
      )}

      {/* ====================================================================
          TAB 8: MEMBER FINANCIAL ALLOCATIONS & MAKER-CHECKER GOVERNANCE
          ==================================================================== */}
      {activeTab === 'FINANCE' && selectedOrg && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Pending & Decided Governance Approvals */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
              <h2 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
                <ClipboardCheck className="h-5 w-5 text-emerald-700" />
                Maker-Checker Governance Approvals ({governanceApprovals.length})
              </h2>
              <p className="mt-2 text-xs text-slate-600">
                Sensitive financial allocations, deductions, and inventory adjustments require approval by a different authorised office-bearer than the initiator.
              </p>
              <ul className="mt-3 divide-y divide-slate-100">
                {governanceApprovals.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {g.approvalReference} · {g.workflowType} ({g.approvalStatus})
                      </p>
                      <p className="text-xs text-slate-600">{g.requestSummary}</p>
                      {g.decisionReason && (
                        <p className="mt-0.5 text-xs text-slate-500">Decision: {g.decisionReason}</p>
                      )}
                    </div>
                    {g.approvalStatus === 'PENDING' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () =>
                                apiClient
                                  .decideFpoGovernanceApproval(session, selectedOrg.id, g.id, {
                                    decision: 'APPROVED',
                                    decisionReason: 'Verified and approved by checker',
                                  })
                                  .then(() => undefined),
                              'Governance request approved and locked.'
                            )
                          }
                          className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () =>
                                apiClient
                                  .decideFpoGovernanceApproval(session, selectedOrg.id, g.id, {
                                    decision: 'REJECTED',
                                    decisionReason: 'Rejected after governance review',
                                  })
                                  .then(() => undefined),
                              'Governance request rejected.'
                            )
                          }
                          className="min-h-[44px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {/* Create Member Financial Allocation */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(async () => {
                  const commPaise = Math.round(Number(finCommissionInr || 0) * 100);
                  await apiClient.createFpoMemberFinancialAllocation(session, selectedOrg.id, {
                    orderId: finOrderId,
                    aggregationId: finAggId,
                    allocationMethod: finMethod,
                    contributedQuantityKg: Number(finQtyKg),
                    agreedUnitPricePaise: Math.round(Number(finUnitPriceInr) * 100),
                    deductions:
                      commPaise > 0
                        ? [
                            {
                              deductionType: 'FPO_COMMISSION',
                              amountPaise: commPaise,
                              reason: finCommissionReason,
                            },
                          ]
                        : [],
                    allocationAgreementNotes: finNotes || null,
                  });
                }, 'Member financial allocation created and queued for maker-checker approval.');
              }}
              className="h-fit rounded-xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-5"
            >
              <h2 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-base font-bold text-slate-900">
                <IndianRupee className="h-4 w-4 text-emerald-700" />
                Allocate Member Sale Entitlement
              </h2>
              <input
                required
                value={finOrderId}
                onChange={(e) => setFinOrderId(e.target.value)}
                placeholder="Collective Order UUID *"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <select
                required
                value={finAggId}
                onChange={(e) => setFinAggId(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Source Aggregation Receipt *</option>
                {aggregations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.receiptNumber} — {a.memberDisplayName} ({a.cropName})
                  </option>
                ))}
              </select>
              <select
                value={finMethod}
                onChange={(e) => setFinMethod(e.target.value as FpoFinancialAllocationMethod)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="QUANTITY_BASED">Quantity-Based Proportional</option>
                <option value="GRADE_QUALITY_BASED">Grade / Quality-Based</option>
                <option value="PRE_AGREED_MEMBER_PRICE">Pre-Agreed Member Price</option>
                <option value="CUSTOM_DOCUMENTED_AGREEMENT">Custom Documented Agreement</option>
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.1"
                  value={finQtyKg}
                  onChange={(e) => setFinQtyKg(e.target.value)}
                  placeholder="Contributed kg *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <input
                  required
                  type="number"
                  step="0.5"
                  value={finUnitPriceInr}
                  onChange={(e) => setFinUnitPriceInr(e.target.value)}
                  placeholder="Rate (INR/kg) *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="1"
                  value={finCommissionInr}
                  onChange={(e) => setFinCommissionInr(e.target.value)}
                  placeholder="FPO Fee (INR)"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <input
                  value={finCommissionReason}
                  onChange={(e) => setFinCommissionReason(e.target.value)}
                  placeholder="Deduction Reason *"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <input
                value={finNotes}
                onChange={(e) => setFinNotes(e.target.value)}
                placeholder="Agreement / payout reference notes"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white"
              >
                Submit for Maker-Checker Approval
              </button>
            </form>
          </div>

          {/* Transparent Member Financial Statements Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-slate-900">
              Member-Wise Financial Statements ({financialAllocations.length})
            </h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-2">Statement #</th>
                    <th className="py-2">Member</th>
                    <th className="py-2 text-right">Gross</th>
                    <th className="py-2 text-right">Deductions</th>
                    <th className="py-2 text-right">Net Payable</th>
                    <th className="py-2">Approval / Lock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {financialAllocations.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 font-semibold text-slate-900">{f.statementReference}</td>
                      <td className="py-2">{f.memberDisplayName}</td>
                      <td className="py-2 text-right">{formatInr(f.grossSaleSharePaise)}</td>
                      <td className="py-2 text-right text-amber-800">{formatInr(f.totalDeductionsPaise)}</td>
                      <td className="py-2 text-right font-bold text-emerald-800">
                        {formatInr(f.netPayableToMemberPaise)}
                      </td>
                      <td className="py-2 text-xs">
                        {f.approvalStatus} {f.isImmutableLocked ? '· Locked' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 9: ORGANIC CERTIFICATION COORDINATION (REUSES GC-14)
          ==================================================================== */}
      {activeTab === 'CERTIFICATION' && selectedOrg && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Leaf className="h-5 w-5 text-emerald-700" />
              Organic Certification Coordination (Per-Farm Scope Verified)
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-amber-900">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {certCoord?.disclaimer ??
                'An FPO is not a certification authority. Group certification applications never certify individual farms unless explicitly covered by a valid, authority-issued certificate.'}
            </p>
          </div>

          {certCoord && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Member Farms Explicit Certification Scope ({certCoord.memberFarmCoverage.length})
                </h3>
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {certCoord.memberFarmCoverage.map((f) => (
                    <li key={f.farmId} className="py-2.5">
                      <p className="font-semibold text-slate-900">
                        {f.farmName} ({f.village ?? f.district ?? 'Location'})
                      </p>
                      <p className="text-xs text-slate-600">
                        Pathway: {f.selectedPathway} · Organic Inputs Logged: {f.organicInputsLoggedCount} ·{' '}
                        <strong className={f.isExplicitlyCertified ? 'text-emerald-800' : 'text-slate-700'}>
                          {f.isExplicitlyCertified
                            ? `Explicitly Certified (${f.certificateNumber})`
                            : 'Not Explicitly Certified'}
                        </strong>
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Group Applications ({certCoord.groupApplications.length}) & Inspections ({certCoord.inspections.length})
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Open Corrective Actions: {certCoord.openCorrectiveActionsCount}
                </p>
                <ul className="mt-2 divide-y divide-slate-100 text-xs">
                  {certCoord.groupApplications.map((app) => (
                    <li key={app.id} className="py-2">
                      <strong>{app.applicationReference}</strong> · {app.scheme} · {app.applicationStatus}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 10: OPERATIONAL REPORTS, CSV EXPORT & PRINTABLE VIEW
          ==================================================================== */}
      {activeTab === 'REPORTS' && selectedOrg && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
              Operational Reports & CSV Exports
            </h2>
            {reportExport && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadCsv(reportExport)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white"
                >
                  <Download className="h-4 w-4" />
                  Download CSV ({reportExport.rowCount} rows)
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700"
                >
                  <Printer className="h-4 w-4" />
                  Print Summary
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={async () => {
                  setLoading(true);
                  try {
                    const rep = await apiClient.generateFpoReportExport(session, selectedOrg.id, rt);
                    setReportExport(rep);
                  } catch (err) {
                    setFeedback({
                      kind: 'error',
                      text: err instanceof Error ? err.message : 'Report export failed.',
                    });
                  } finally {
                    setLoading(false);
                  }
                }}
                className="min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-left text-xs font-semibold text-slate-800 hover:border-emerald-600 hover:bg-emerald-50"
              >
                {rt.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          {reportExport && (
            <div className="overflow-x-auto border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs text-slate-500">
                {reportExport.reportType} · Generated {reportExport.generatedAtIso} · {reportExport.rowCount} rows
              </p>
              {reportExport.rows.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      {Object.keys(reportExport.rows[0]).map((col) => (
                        <th key={col} className="py-2 pr-4 font-semibold">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {reportExport.rows.map((row, i) => (
                      <tr key={i}>
                        {Object.values(row).map((val, j) => (
                          <td key={j} className="py-2 pr-4 text-slate-800">
                            {String(val ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-slate-500">No records in this report for the selected FPO.</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 11: PLATFORM ADMIN VERIFICATION QUEUE
          ==================================================================== */}
      {activeTab === 'ADMIN' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            KrishiSetu Platform Verification Queue ({adminOrgs.length})
          </h2>
          {adminOrgs.length === 0 ? (
            <p className="text-sm text-slate-500">
              Sign in with an authorised KrishiSetu platform admin account to review submitted FPO registrations.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {adminOrgs.map((org) => (
                <li key={org.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {org.groupName} ({org.groupType})
                    </p>
                    <p className="text-xs text-slate-600">
                      {org.districtName}, {org.stateName} · Platform Status: <strong>{org.platformVerificationStatus}</strong>{' '}
                      · Ext Reg: {org.externalRegistrationNumber ?? 'None'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () =>
                            apiClient
                              .adminReviewFpoOrganisation(session, org.id, {
                                platformVerificationStatus: 'VERIFIED',
                                isLegallyRegisteredEntity:
                                  org.groupType !== 'INFORMAL_COLLECTIVE' &&
                                  org.groupType !== 'PGS_LOCAL_GROUP' &&
                                  Boolean(org.externalRegistrationNumber),
                                verificationNotes: 'Verified via KrishiSetu admin review',
                              })
                              .then(() => undefined),
                          `${org.groupName} verified.`
                        )
                      }
                      className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () =>
                            apiClient
                              .adminReviewFpoOrganisation(session, org.id, {
                                platformVerificationStatus: 'REJECTED',
                                verificationNotes: 'Additional documents required',
                              })
                              .then(() => undefined),
                          `${org.groupName} marked rejected.`
                        )
                      }
                      className="min-h-[44px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700"
                    >
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
