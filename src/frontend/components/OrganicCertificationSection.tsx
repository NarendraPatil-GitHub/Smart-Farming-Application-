import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileCheck2,
  FileUp,
  FolderLock,
  Landmark,
  Leaf,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Upload,
  Users,
  WifiOff,
} from 'lucide-react';
import type {
  FarmResponseDto,
  LandParcelResponseDto,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import type {
  CertificationApplicationDto,
  CertificationApplicationMode,
  CertificationApplicationStatus,
  CertificationDocumentCategory,
  CertificationInspectionType,
  CertificationOrganisationDto,
  CertificationOrganisationType,
  CertificationPreparationReportDto,
  CertificationSchemeType,
  FarmEvidenceRegisterSummaryDto,
  FarmerGroupMembershipDto,
  FarmerGroupProfileDto,
  FarmerGroupType,
  GovernmentSchemeDto,
  OrganicCertificationDashboardDto,
  OrganicInputCategory,
  OrganicInputUnit,
} from '../../backend/core-domain/dto/organic-certification.dto';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import {
  ActiveFarmerSession,
  enqueuePendingOfflineOrganicInput,
  FarmerApiClientError,
  KrishiSetuApiClient,
  loadPendingOfflineOrganicInputs,
  PendingOfflineOrganicInputDraft,
  removePendingOfflineOrganicInput,
} from '../api/krishisetu-api.client';
import { FarmerVoiceInputButton } from './FarmerVoiceAndPwa';
import { FARMER_TRANSLATIONS } from '../i18n/farmer-translations';

export type OrganicSubTab =
  | 'OVERVIEW'
  | 'APPLY'
  | 'AGENCIES'
  | 'GROUPS'
  | 'EVIDENCE'
  | 'INPUTS'
  | 'INSPECTIONS'
  | 'CERTIFICATES'
  | 'SCHEMES';

interface OrganicCopy {
  readonly heading: string;
  readonly subheading: string;
  readonly disclaimerTitle: string;
  readonly disclaimerBody: string;
  readonly tabs: Record<OrganicSubTab, string>;
  readonly checkReminders: string;
  readonly refresh: string;
  readonly pathwayCompareHeading: string;
  readonly applyNow: string;
  readonly saveDraft: string;
  readonly confirmExternalSubmit: string;
  readonly externalSubmitDisclaimer: string;
  readonly officialPortal: string;
  readonly downloadPrepReport: string;
  readonly reportDisclaimerBanner: string;
  readonly privateVaultNotice: string;
  readonly aadhaarNotRequired: string;
  readonly offlineQueueBanner: string;
  readonly syncNow: string;
  readonly voiceReviewCheckbox: string;
}

const ORGANIC_COPY: Record<SupportedFarmerLocale, OrganicCopy> = {
  en: {
    heading: 'Organic Certification & Farm Evidence',
    subheading:
      'Prepare PGS-India or NPOP records, connect with verified agencies & farmer groups, and discover official government organic schemes.',
    disclaimerTitle: 'Farmer Enablement Platform — Not a Certification Authority',
    disclaimerBody:
      'KrishiSetu helps you prepare records, evidence, and applications. Official organic certificates are issued exclusively by authorised PGS-India Regional Councils or APEDA-accredited NPOP Certification Bodies.',
    tabs: {
      OVERVIEW: 'Overview',
      APPLY: 'Apply',
      AGENCIES: 'Find Agency',
      GROUPS: 'Farmer Groups / FPOs',
      EVIDENCE: 'Farm Evidence',
      INPUTS: 'Input Register',
      INSPECTIONS: 'Inspection Prep',
      CERTIFICATES: 'Certificates & Vault',
      SCHEMES: 'Govt Schemes',
    },
    checkReminders: 'Check Reminders',
    refresh: 'Refresh',
    pathwayCompareHeading: 'Compare Indian Organic Certification Pathways',
    applyNow: 'Start Application Draft',
    saveDraft: 'Save Draft Application',
    confirmExternalSubmit: 'Confirm External Portal Submission',
    externalSubmitDisclaimer:
      'KrishiSetu does not submit directly to government portals. Confirm below only after submitting on the official PGS-India / APEDA / agency channel.',
    officialPortal: 'Official Portal',
    downloadPrepReport: 'Download Evidence Report (HTML/Print)',
    reportDisclaimerBanner:
      'KrishiSetu Farmer Evidence Report — Not an Official Organic Certificate.',
    privateVaultNotice:
      'Documents are stored in a private, tenant-isolated vault with SHA-256 integrity checksums and authenticated downloads only. No public URLs are created.',
    aadhaarNotRequired:
      'Identity documents (such as Aadhaar) are NEVER required by KrishiSetu. Only upload optional identity proof with your explicit consent.',
    offlineQueueBanner: 'Offline input entries queued for sync',
    syncNow: 'Sync Queued Inputs',
    voiceReviewCheckbox:
      'I have reviewed and verified the voice-transcribed text before saving.',
  },
  hi: {
    heading: 'जैविक प्रमाणन और खेत साक्ष्य',
    subheading:
      'PGS-India या NPOP के लिए दस्तावेज़ तैयार करें, सत्यापित एजेंसियों व किसान समूहों से जुड़ें और सरकारी जैविक योजनाएँ खोजें।',
    disclaimerTitle: 'किसान सहायता मंच — आधिकारिक प्रमाणन प्राधिकरण नहीं',
    disclaimerBody:
      'KrishiSetu केवल रिकॉर्ड, साक्ष्य और आवेदन तैयारी में सहायता करता है। आधिकारिक जैविक प्रमाणपत्र केवल अधिकृत PGS-India क्षेत्रीय परिषद या APEDA मान्यता प्राप्त NPOP प्रमाणन निकाय द्वारा जारी किए जाते हैं।',
    tabs: {
      OVERVIEW: 'सारांश',
      APPLY: 'आवेदन तैयारी',
      AGENCIES: 'एजेंसी खोजें',
      GROUPS: 'किसान समूह / FPO',
      EVIDENCE: 'खेत साक्ष्य',
      INPUTS: 'जैविक आदान रजिस्टर',
      INSPECTIONS: 'निरीक्षण तैयारी',
      CERTIFICATES: 'प्रमाणपत्र व तिजोरी',
      SCHEMES: 'सरकारी योजनाएँ',
    },
    checkReminders: 'रिमाइंडर जाँचें',
    refresh: 'रीफ़्रेश',
    pathwayCompareHeading: 'भारतीय जैविक प्रमाणन मार्गों की तुलना (PGS-India बनाम NPOP)',
    applyNow: 'आवेदन ड्राफ्ट शुरू करें',
    saveDraft: 'ड्राफ्ट सहेजें',
    confirmExternalSubmit: 'बाहरी पोर्टल जमा करने की पुष्टि करें',
    externalSubmitDisclaimer:
      'KrishiSetu सरकारी पोर्टल पर सीधे आवेदन जमा नहीं करता। आधिकारिक PGS-India / APEDA / एजेंसी पर जमा करने के बाद ही यहाँ पुष्टि करें।',
    officialPortal: 'आधिकारिक पोर्टल',
    downloadPrepReport: 'साक्ष्य रिपोर्ट डाउनलोड करें',
    reportDisclaimerBanner:
      'KrishiSetu किसान साक्ष्य रिपोर्ट — यह आधिकारिक जैविक प्रमाणपत्र नहीं है।',
    privateVaultNotice:
      'दस्तावेज़ निजी व सुरक्षित तिजोरी में SHA-256 जाँच के साथ सहेजे जाते हैं। कोई सार्वजनिक लिंक नहीं बनता।',
    aadhaarNotRequired:
      'KrishiSetu में आधार या पहचान पत्र कभी अनिवार्य नहीं है। केवल अपनी स्पष्ट सहमति से ही अपलोड करें।',
    offlineQueueBanner: 'ऑफ़लाइन आदान प्रविष्टियाँ सिंक के लिए कतार में हैं',
    syncNow: 'अभी सिंक करें',
    voiceReviewCheckbox:
      'मैंने सहेजने से पहले बोलकर दर्ज किए गए पाठ की जाँच और पुष्टि कर ली है।',
  },
  mr: {
    heading: 'सेंद्रिय प्रमाणन व शेत पुरावे',
    subheading:
      'PGS-India किंवा NPOP साठी नोंदी तयार करा, प्रमाणित संस्था व शेतकरी गटांशी जोडा आणि शासकीय सेंद्रिय योजना शोधा.',
    disclaimerTitle: 'शेतकरी सहाय्य मंच — अधिकृत प्रमाणन प्राधिकरण नाही',
    disclaimerBody:
      'KrishiSetu केवळ नोंदी, पुरावे आणि अर्ज तयारीस मदत करते. अधिकृत सेंद्रिय प्रमाणपत्रे केवळ मान्यताप्राप्त PGS-India प्रादेशिक परिषद किंवा APEDA मान्यताप्राप्त NPOP प्रमाणन संस्थांद्वारेच दिली जातात.',
    tabs: {
      OVERVIEW: 'आढावा',
      APPLY: 'अर्ज तयारी',
      AGENCIES: 'संस्था शोधा',
      GROUPS: 'शेतकरी गट / FPO',
      EVIDENCE: 'शेत पुरावे नोंदवही',
      INPUTS: 'सेंद्रिय निविष्ठा नोंद',
      INSPECTIONS: 'तपासणी तयारी',
      CERTIFICATES: 'प्रमाणपत्रे व कागदपत्रे',
      SCHEMES: 'शासकीय योजना',
    },
    checkReminders: 'स्मरणपत्रे तपासा',
    refresh: 'ताजे करा',
    pathwayCompareHeading: 'भारतीय सेंद्रिय प्रमाणन मार्गांची तुलना (PGS-India विरुद्ध NPOP)',
    applyNow: 'अर्ज मसुदा सुरू करा',
    saveDraft: 'मसुदा जतन करा',
    confirmExternalSubmit: 'बाह्य पोर्टल अर्जाची पुष्टी करा',
    externalSubmitDisclaimer:
      'KrishiSetu शासकीय पोर्टलवर थेट अर्ज पाठवत नाही. अधिकृत PGS-India / APEDA / संस्थेकडे अर्ज सादर केल्यानंतरच येथे पुष्टी करा.',
    officialPortal: 'अधिकृत पोर्टल',
    downloadPrepReport: 'पुरावा अहवाल डाउनलोड करा',
    reportDisclaimerBanner:
      'KrishiSetu शेतकरी पुरावा अहवाल — हे अधिकृत सेंद्रिय प्रमाणपत्र नाही.',
    privateVaultNotice:
      'कागदपत्रे खाजगी व सुरक्षित संग्रहात SHA-256 पडताळणीसह ठेवली जातात. कोणतीही सार्वजनिक लिंक तयार होत नाही.',
    aadhaarNotRequired:
      'KrishiSetu मध्ये आधार किंवा ओळखपत्र कधीही बंधनकारक नाही. केवळ तुमच्या स्पष्ट संमतीनेच अपलोड करा.',
    offlineQueueBanner: 'ऑफलाइन निविष्ठा नोंदी सिंकसाठी प्रतीक्षेत आहेत',
    syncNow: 'आता सिंक करा',
    voiceReviewCheckbox:
      'जतन करण्यापूर्वी मी आवाजाद्वारे नोंदवलेला मजकूर तपासला व मंजूर केला आहे.',
  },
};

export interface OrganicCertificationSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly isOnline: boolean;
  readonly farms: readonly FarmResponseDto[];
  readonly parcels: readonly LandParcelResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly onBackToHome?: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function formatStatusLabel(status: string): string {
  return status
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export const OrganicCertificationSection: React.FC<
  OrganicCertificationSectionProps
> = ({ session, apiClient, locale, isOnline, farms, parcels, plots }) => {
  const copy = ORGANIC_COPY[locale] ?? ORGANIC_COPY.en;
  const [activeTab, setActiveTab] = useState<OrganicSubTab>('OVERVIEW');
  const [dashboard, setDashboard] =
    useState<OrganicCertificationDashboardDto | null>(null);
  const [organisations, setOrganisations] = useState<
    readonly CertificationOrganisationDto[]
  >([]);
  const [groups, setGroups] = useState<readonly FarmerGroupProfileDto[]>([]);
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<
    Record<string, readonly FarmerGroupMembershipDto[]>
  >({});
  const [evidence, setEvidence] =
    useState<FarmEvidenceRegisterSummaryDto | null>(null);
  const [schemes, setSchemes] = useState<readonly GovernmentSchemeDto[]>([]);
  const [selectedReport, setSelectedReport] =
    useState<CertificationPreparationReportDto | null>(null);
  const [offlineInputs, setOfflineInputs] = useState<
    readonly PendingOfflineOrganicInputDraft[]
  >(() => loadPendingOfflineOrganicInputs(session.tenantId));

  const [isLoading, setIsLoading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filters
  const [orgSchemeFilter, setOrgSchemeFilter] = useState<string>('ALL');
  const [orgStateFilter, setOrgStateFilter] = useState<string>('');
  const [schemeStateFilter, setSchemeStateFilter] = useState<string>('');
  const [schemeCertFilter, setSchemeCertFilter] = useState<string>('ALL');

  // Application draft form
  const [appScheme, setAppScheme] =
    useState<CertificationSchemeType>('PGS_INDIA');
  const [appMode, setAppMode] =
    useState<CertificationApplicationMode>('INDIVIDUAL');
  const [appFarmId, setAppFarmId] = useState<string>(farms[0]?.farmId ?? '');
  const [appParcelId, setAppParcelId] = useState<string>('');
  const [appCropName, setAppCropName] = useState<string>('');
  const [appAreaHa, setAppAreaHa] = useState<string>('1.0');
  const [appGroupId, setAppGroupId] = useState<string>('');
  const [appOrgId, setAppOrgId] = useState<string>('');
  const [appNotes, setAppNotes] = useState<string>('');

  // External submission confirmation modal/inline state
  const [submittingAppId, setSubmittingAppId] = useState<string | null>(null);
  const [externalPortalName, setExternalPortalName] = useState<string>('');
  const [externalRef, setExternalRef] = useState<string>('');
  const [externalConfirmed, setExternalConfirmed] = useState<boolean>(false);

  // Admin decision state (visible ONLY to authorised certification admins)
  const [adminApps, setAdminApps] = useState<
    readonly CertificationApplicationDto[]
  >([]);
  const [adminTargetAppId, setAdminTargetAppId] = useState<string>('');
  const [adminTargetStatus, setAdminTargetStatus] =
    useState<CertificationApplicationStatus>('UNDER_REVIEW');
  const [adminCertNumber, setAdminCertNumber] = useState<string>('');
  const [adminAuthority, setAdminAuthority] = useState<string>('');
  const [adminValidFrom, setAdminValidFrom] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [adminValidUntil, setAdminValidUntil] = useState<string>(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [adminReason, setAdminReason] = useState<string>('');

  // Admin directory add/verify form
  const [newOrgName, setNewOrgName] = useState<string>('');
  const [newOrgType, setNewOrgType] = useState<CertificationOrganisationType>(
    'PGS_REGIONAL_COUNCIL'
  );
  const [newOrgWebsite, setNewOrgWebsite] = useState<string>('');
  const [newOrgSource, setNewOrgSource] = useState<string>('');
  const [newOrgStates, setNewOrgStates] = useState<string>('Maharashtra');

  // Enquiry form
  const [enquiryOrgId, setEnquiryOrgId] = useState<string | null>(null);
  const [enquiryMessage, setEnquiryMessage] = useState<string>('');

  // Farmer Group create form
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [newGroupType, setNewGroupType] =
    useState<FarmerGroupType>('PGS_LOCAL_GROUP');
  const [newGroupState, setNewGroupState] = useState<string>('Maharashtra');
  const [newGroupDistrict, setNewGroupDistrict] = useState<string>('Pune');
  const [newGroupCrops, setNewGroupCrops] = useState<string>('Grapes, Onion');
  const [newGroupDesc, setNewGroupDesc] = useState<string>('');

  // Conversion Profile form
  const [profFarmId, setProfFarmId] = useState<string>(farms[0]?.farmId ?? '');
  const [profPathway, setProfPathway] = useState<'UNDECIDED' | 'PGS_INDIA' | 'NPOP'>('PGS_INDIA');
  const [profStartDate, setProfStartDate] = useState<string>('');
  const [profLandUse, setProfLandUse] = useState<string>('');
  const [profPrevChem, setProfPrevChem] = useState<string>('');
  const [profPractices, setProfPractices] = useState<string>('');
  const [profDeclared, setProfDeclared] = useState<boolean>(true);
  const [profVoiceUsed, setProfVoiceUsed] = useState<boolean>(false);
  const [profVoiceConfirmed, setProfVoiceConfirmed] = useState<boolean>(false);

  // Organic Input Register form
  const [inpFarmId, setInpFarmId] = useState<string>(farms[0]?.farmId ?? '');
  const [inpPlotId, setInpPlotId] = useState<string>('');
  const [inpCategory, setInpCategory] =
    useState<OrganicInputCategory>('MANURE_COMPOST');
  const [inpProduct, setInpProduct] = useState<string>('');
  const [inpManufacturer, setInpManufacturer] = useState<string>('');
  const [inpDate, setInpDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [inpQty, setInpQty] = useState<string>('25');
  const [inpUnit, setInpUnit] = useState<OrganicInputUnit>('KG');
  const [inpMethod, setInpMethod] = useState<string>('Soil Incorporation');
  const [inpNotes, setInpNotes] = useState<string>('');
  const [inpVoiceUsed, setInpVoiceUsed] = useState<boolean>(false);
  const [inpVoiceConfirmed, setInpVoiceConfirmed] = useState<boolean>(false);

  // Inspection & Corrective action forms
  const [inspAppId, setInspAppId] = useState<string>('');
  const [inspType, setInspType] = useState<CertificationInspectionType>(
    'PGS_PEER_INSPECTION'
  );
  const [inspDate, setInspDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [inspInspector, setInspInspector] = useState<string>('');
  const [inspFindings, setInspFindings] = useState<string>('');

  const [caAppId, setCaAppId] = useState<string>('');
  const [caTitle, setCaTitle] = useState<string>('');
  const [caDetails, setCaDetails] = useState<string>('');
  const [caDueDate, setCaDueDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });

  // Private Document Vault Upload form
  const [docAppId, setDocAppId] = useState<string>('');
  const [docFarmId, setDocFarmId] = useState<string>(farms[0]?.farmId ?? '');
  const [docCategory, setDocCategory] =
    useState<CertificationDocumentCategory>('LAND_RECORD');
  const [docTitle, setDocTitle] = useState<string>('');
  const [docExpiry, setDocExpiry] = useState<string>('');
  const [docPreviousId, setDocPreviousId] = useState<string>('');
  const [docConsent, setDocConsent] = useState<boolean>(false);
  const [docFile, setDocFile] = useState<File | null>(null);

  useEffect(() => {
    if (!appFarmId && farms[0]?.farmId) setAppFarmId(farms[0].farmId);
    if (!profFarmId && farms[0]?.farmId) setProfFarmId(farms[0].farmId);
    if (!inpFarmId && farms[0]?.farmId) setInpFarmId(farms[0].farmId);
    if (!docFarmId && farms[0]?.farmId) setDocFarmId(farms[0].farmId);
  }, [farms, appFarmId, profFarmId, inpFarmId, docFarmId]);

  const showError = useCallback((err: unknown) => {
    const text =
      err instanceof FarmerApiClientError
        ? err.farmerFriendlyMessage
        : err instanceof Error
          ? err.message
          : 'Action could not be completed. Please try again.';
    setNotice({ type: 'error', text });
  }, []);

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [dash, orgs, grpList, ev, sch] = await Promise.all([
        apiClient.getOrganicCertificationDashboard(session),
        apiClient.listCertificationOrganisations(session, {
          scheme: orgSchemeFilter !== 'ALL' ? orgSchemeFilter : undefined,
          state: orgStateFilter || undefined,
        }),
        apiClient.listFarmerGroups(session),
        apiClient.getFarmEvidenceRegister(session),
        apiClient.listGovernmentSchemes(session, {
          state: schemeStateFilter || undefined,
          certificationScheme:
            schemeCertFilter !== 'ALL' ? schemeCertFilter : undefined,
        }),
      ]);
      setDashboard(dash);
      setOrganisations(orgs);
      setGroups(grpList);
      setEvidence(ev);
      setSchemes(sch);
      if (dash.applications[0]?.id) {
        if (!inspAppId) setInspAppId(dash.applications[0].id);
        if (!caAppId) setCaAppId(dash.applications[0].id);
        if (!docAppId) setDocAppId(dash.applications[0].id);
      }
      if (dash.isCertificationAdmin) {
        const allApps = await apiClient.listCertificationApplications(
          session,
          true
        );
        setAdminApps(allApps);
      }
    } catch (err) {
      showError(err);
    } finally {
      setIsLoading(false);
    }
  }, [
    apiClient,
    session,
    orgSchemeFilter,
    orgStateFilter,
    schemeStateFilter,
    schemeCertFilter,
    inspAppId,
    caAppId,
    docAppId,
    showError,
  ]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const parcelsForSelectedAppFarm = useMemo(
    () => parcels.filter((p) => p.farmId === appFarmId),
    [parcels, appFarmId]
  );

  const plotsForSelectedInputFarm = useMemo(
    () => plots.filter((p) => p.farmId === inpFarmId),
    [plots, inpFarmId]
  );

  const handleCreateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appFarmId || !appCropName.trim()) {
      setNotice({
        type: 'error',
        text: 'Select a farm and enter the covered crop name.',
      });
      return;
    }
    setIsBusy(true);
    setNotice(null);
    try {
      const created = await apiClient.createCertificationApplication(session, {
        certificationScheme: appScheme,
        applicationMode: appMode,
        farmerGroupId: appGroupId || null,
        organisationId: appOrgId || null,
        statusNotes: appNotes || null,
        farmCoverage: [
          {
            farmId: appFarmId,
            landParcelId: appParcelId || null,
            coveredCropName: appCropName.trim(),
            coveredAreaHectares: Math.max(0.01, Number(appAreaHa) || 1),
            conversionStage: 'YEAR_1_CONVERSION',
          },
        ],
      });
      setNotice({
        type: 'success',
        text: `Draft ${created.applicationReference} saved. Remember to submit on the official portal before confirming external submission.`,
      });
      setAppCropName('');
      setAppNotes('');
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmExternalSubmission = async (applicationId: string) => {
    setIsBusy(true);
    setNotice(null);
    try {
      await apiClient.transitionCertificationApplicationStatus(
        session,
        applicationId,
        {
          targetStatus: 'APPLICATION_SUBMITTED',
          externalSubmissionConfirmed: externalConfirmed,
          externalPortalName,
          externalSubmissionReference: externalRef || null,
          reasonNote: `Farmer confirmed external submission on ${externalPortalName}`,
        }
      );
      setSubmittingAppId(null);
      setExternalConfirmed(false);
      setExternalPortalName('');
      setExternalRef('');
      setNotice({
        type: 'success',
        text: 'External submission recorded. You can now track inspections and corrective actions.',
      });
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAdminStatusDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminTargetAppId) return;
    setIsBusy(true);
    setNotice(null);
    try {
      await apiClient.transitionCertificationApplicationStatus(
        session,
        adminTargetAppId,
        {
          targetStatus: adminTargetStatus,
          reasonNote: adminReason || undefined,
          certificateNumber:
            adminTargetStatus === 'CERTIFIED' ? adminCertNumber : undefined,
          issuingAuthorityName:
            adminTargetStatus === 'CERTIFIED' ? adminAuthority : undefined,
          certificateValidFrom:
            adminTargetStatus === 'CERTIFIED' ? adminValidFrom : undefined,
          certificateValidUntil:
            adminTargetStatus === 'CERTIFIED' ? adminValidUntil : undefined,
          suspensionOrRevocationReason:
            adminTargetStatus === 'SUSPENDED' ||
            adminTargetStatus === 'REJECTED' ||
            adminTargetStatus === 'EXPIRED'
              ? adminReason || 'Updated by certification administrator'
              : undefined,
        }
      );
      setNotice({
        type: 'success',
        text: `Application updated to ${adminTargetStatus}.`,
      });
      setAdminReason('');
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profFarmId) return;
    setIsBusy(true);
    setNotice(null);
    try {
      await apiClient.upsertOrganicCertificationProfile(session, {
        farmId: profFarmId,
        selectedPathway: profPathway,
        conversionStartDate: profStartDate || null,
        previousLandUseDeclaration: profLandUse || null,
        previousChemicalInputUsage: profPrevChem || null,
        historicalFarmingPractices: profPractices || null,
        organicPracticesDeclared: profDeclared,
        voiceAssistedEntry: profVoiceUsed,
        voiceConfirmedByFarmer: profVoiceUsed ? profVoiceConfirmed : false,
      });
      setNotice({
        type: 'success',
        text: 'Organic conversion history saved to your farm evidence register.',
      });
      setProfVoiceUsed(false);
      setProfVoiceConfirmed(false);
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddOrganicInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inpFarmId || !inpProduct.trim()) return;
    const payload = {
      clientInputId: `inp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      farmId: inpFarmId,
      plotId: inpPlotId || null,
      inputCategory: inpCategory,
      productName: inpProduct.trim(),
      manufacturerName: inpManufacturer.trim() || null,
      applicationDate: inpDate,
      quantity: Math.max(0.01, Number(inpQty) || 1),
      unit: inpUnit,
      applicationMethod: inpMethod.trim() || 'Soil Application',
      isOrganicCompliantDeclared: true,
      notes: inpNotes.trim() || null,
      voiceAssistedEntry: inpVoiceUsed,
      voiceConfirmedByFarmer: inpVoiceUsed ? inpVoiceConfirmed : false,
    };

    if (!isOnline) {
      if (inpVoiceUsed && !inpVoiceConfirmed) {
        setNotice({
          type: 'error',
          text: 'Please review and confirm your voice-captured text before queuing offline.',
        });
        return;
      }
      const next = enqueuePendingOfflineOrganicInput({
        clientInputId: payload.clientInputId,
        tenantId: session.tenantId,
        capturedAtIso: new Date().toISOString(),
        payload,
      });
      setOfflineInputs(next);
      setInpProduct('');
      setInpNotes('');
      setNotice({
        type: 'success',
        text: 'Saved offline. Tap Sync when your internet connection returns.',
      });
      return;
    }

    setIsBusy(true);
    setNotice(null);
    try {
      await apiClient.createOrganicInput(session, payload);
      setInpProduct('');
      setInpManufacturer('');
      setInpNotes('');
      setInpVoiceUsed(false);
      setInpVoiceConfirmed(false);
      setNotice({
        type: 'success',
        text: 'Organic input recorded in your traceable farm evidence register.',
      });
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSyncOfflineInputs = async () => {
    if (!isOnline || offlineInputs.length === 0) return;
    setIsBusy(true);
    setNotice(null);
    let synced = 0;
    try {
      for (const draft of offlineInputs) {
        await apiClient.createOrganicInput(session, draft.payload);
        const remaining = removePendingOfflineOrganicInput(
          session.tenantId,
          draft.clientInputId
        );
        setOfflineInputs(remaining);
        synced += 1;
      }
      setNotice({
        type: 'success',
        text: `${synced} offline input record(s) synchronized cleanly.`,
      });
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || !docTitle.trim()) {
      setNotice({
        type: 'error',
        text: 'Choose a file (PDF/JPEG/PNG/WebP/TXT/CSV) and enter a document title.',
      });
      return;
    }
    setIsBusy(true);
    setNotice(null);
    try {
      const base64Content = await readFileAsBase64(docFile);
      await apiClient.uploadCertificationDocument(session, {
        certificationApplicationId: docAppId || null,
        farmId: docFarmId || null,
        documentCategory: docCategory,
        documentTitle: docTitle.trim(),
        previousDocumentId: docPreviousId || null,
        fileName: docFile.name,
        mimeType: docFile.type || 'application/pdf',
        base64Content,
        documentExpiryDate: docExpiry || null,
        isSensitiveIdentity: docCategory === 'FARMER_IDENTITY_CONSENTED',
        consentGranted:
          docCategory === 'FARMER_IDENTITY_CONSENTED' ? docConsent : true,
      });
      setDocTitle('');
      setDocFile(null);
      setDocPreviousId('');
      setDocConsent(false);
      setNotice({
        type: 'success',
        text: 'Document uploaded securely into your private vault with SHA-256 verification.',
      });
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadPrivateDoc = async (docId: string, fileName: string) => {
    try {
      const blob = await apiClient.downloadCertificationDocumentBlob(
        session,
        docId
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      showError(err);
    }
  };

  const handleDownloadReportHtml = async (applicationId: string, ref: string) => {
    setIsBusy(true);
    try {
      const [jsonReport, html] = await Promise.all([
        apiClient.getCertificationPreparationReport(session, applicationId),
        apiClient.downloadCertificationPreparationReportHtml(
          session,
          applicationId
        ),
      ]);
      setSelectedReport(jsonReport);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `krishisetu-evidence-report-${ref}.html`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setIsBusy(true);
    setNotice(null);
    try {
      await apiClient.createFarmerGroup(session, {
        groupName: newGroupName.trim(),
        groupType: newGroupType,
        stateName: newGroupState.trim(),
        districtName: newGroupDistrict.trim(),
        cropsFocus: newGroupCrops
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        description: newGroupDesc.trim() || null,
      });
      setNewGroupName('');
      setNewGroupDesc('');
      setNotice({
        type: 'success',
        text: 'Farmer group created in KrishiSetu. Remember: platform group creation does not imply official government registration.',
      });
      await refreshAll();
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadGroupMembers = async (groupId: string) => {
    try {
      const members = await apiClient.listFarmerGroupMembers(session, groupId);
      setSelectedGroupMembers((prev) => ({ ...prev, [groupId]: members }));
    } catch (err) {
      showError(err);
    }
  };

  const handleCheckReminders = async () => {
    setIsBusy(true);
    setNotice(null);
    try {
      const res = await apiClient.evaluateCertificationReminders(session);
      setNotice({
        type: 'success',
        text:
          res.notificationsGenerated > 0
            ? `${res.notificationsGenerated} reminder notification(s) added to your bell inbox.`
            : 'All checked — no urgent missing documents or expiring certificates right now.',
      });
    } catch (err) {
      showError(err);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section
      data-testid="organic-certification-section"
      className="mx-auto max-w-6xl space-y-5 pb-20 md:pb-8"
    >
      {/* Header & Mandatory Non-Authority Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
            <Leaf className="h-6 w-6 text-emerald-700 shrink-0" />
            {copy.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{copy.subheading}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCheckReminders()}
            disabled={isBusy}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-stone-50"
          >
            <ClipboardCheck className="h-4 w-4 text-emerald-700" />
            {copy.checkReminders}
          </button>
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={isLoading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            {copy.refresh}
          </button>
        </div>
      </div>

      {/* Explicit Platform Role Disclaimer (Never claims to be a certifying authority) */}
      <div
        role="note"
        data-testid="organic-certification-disclaimer"
        className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm text-amber-950"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">{copy.disclaimerTitle}</p>
          <p className="mt-0.5 text-amber-900">{copy.disclaimerBody}</p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-rose-300 bg-rose-50 text-rose-950'
          }`}
        >
          {notice.text}
        </div>
      )}

      {offlineInputs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <span className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 text-amber-700" />
            {copy.offlineQueueBanner}:{' '}
            <strong className="tabular-nums">{offlineInputs.length}</strong>
          </span>
          <button
            type="button"
            disabled={!isOnline || isBusy}
            onClick={() => void handleSyncOfflineInputs()}
            className="min-h-[44px] rounded-xl bg-amber-800 px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {copy.syncNow}
          </button>
        </div>
      )}

      {/* Mobile-First Horizontally Scrollable Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Organic Certification Sections"
        className="flex gap-1.5 overflow-x-auto border-b border-stone-200 pb-2"
      >
        {(Object.keys(copy.tabs) as OrganicSubTab[]).map((tabKey) => {
          const active = activeTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tabKey)}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-emerald-800 text-white'
                  : 'bg-stone-100 text-slate-700 hover:bg-stone-200'
              }`}
            >
              {copy.tabs[tabKey]}
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          1. CERTIFICATION OVERVIEW & PATHWAY COMPARISON
         ==================================================================== */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          {/* Clean Unboxed KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Active Verified Certificates
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-900">
                {dashboard?.activeCertificates.length ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Applications Tracked
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {dashboard?.applications.length ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Organic Input Logs
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {dashboard?.evidenceCounts.organicInputsCount ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">
                Vault Documents · Saved Schemes
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {dashboard?.evidenceCounts.documentsCount ?? 0} ·{' '}
                {dashboard?.savedSchemesCount ?? 0}
              </p>
            </div>
          </div>

          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {copy.pathwayCompareHeading}
            </h2>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              {(dashboard?.pathwayGuides ?? []).map((guide) => (
                <article
                  key={guide.scheme}
                  className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {locale === 'hi'
                          ? guide.titleHi
                          : locale === 'mr'
                            ? guide.titleMr
                            : guide.title}
                      </h3>
                      <span className="shrink-0 text-xs font-semibold text-emerald-800">
                        {guide.scheme === 'PGS_INDIA' ? 'Domestic' : 'Export & Domestic'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {guide.administeringAuthority}
                    </p>
                    <dl className="space-y-2 border-t border-stone-100 pt-3 text-sm">
                      <div>
                        <dt className="text-xs font-semibold text-slate-500">
                          Certification Model
                        </dt>
                        <dd className="text-slate-800">{guide.certificationModel}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-slate-500">
                          Group / Individual
                        </dt>
                        <dd className="text-slate-800">{guide.groupOrIndividual}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-slate-500">
                          Typical Conversion Period
                        </dt>
                        <dd className="text-slate-800">
                          {guide.typicalConversionPeriod}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-slate-500">
                          Cost Guidance
                        </dt>
                        <dd className="text-slate-800">{guide.costGuidance}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-amber-900 bg-amber-50 rounded-lg p-2.5 border border-amber-200">
                      {guide.disclaimer}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 pt-3 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => {
                        setAppScheme(guide.scheme);
                        setActiveTab('APPLY');
                      }}
                      className="min-h-[44px] flex-1 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
                    >
                      {copy.applyNow}
                    </button>
                    <a
                      href={guide.officialPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-stone-50"
                    >
                      {copy.officialPortal}
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          2. APPLY FOR CERTIFICATION & LIFECYCLE TRACKING
         ==================================================================== */}
      {activeTab === 'APPLY' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleCreateApplication}
            className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-2"
          >
            <h2 className="text-base font-bold text-slate-900">
              Prepare Certification Application Draft
            </h2>
            <p className="text-xs text-slate-600">
              Links directly to your existing registered KrishiSetu farm, parcel, and crop records without duplicating farm data.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Certification Pathway
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(['PGS_INDIA', 'NPOP'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setAppScheme(s)}
                    className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${
                      appScheme === s
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-stone-200 bg-white text-slate-700'
                    }`}
                  >
                    {s === 'PGS_INDIA' ? 'PGS-India' : 'NPOP (APEDA)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Application Mode
              </label>
              <select
                value={appMode}
                onChange={(e) =>
                  setAppMode(e.target.value as CertificationApplicationMode)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="INDIVIDUAL">Individual Farmer</option>
                <option value="GROUP_FPO">Farmer Group / FPO Cluster</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Registered Farm
              </label>
              <select
                value={appFarmId}
                onChange={(e) => {
                  setAppFarmId(e.target.value);
                  setAppParcelId('');
                }}
                required
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Select Farm</option>
                {farms.map((f) => (
                  <option key={f.farmId} value={f.farmId}>
                    {f.farmName} ({f.declaredAreaHectares} ha)
                  </option>
                ))}
              </select>
            </div>

            {parcelsForSelectedAppFarm.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Land Parcel (Optional Scope)
                </label>
                <select
                  value={appParcelId}
                  onChange={(e) => setAppParcelId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="">Whole Farm</option>
                  {parcelsForSelectedAppFarm.map((p) => (
                    <option key={p.parcelId} value={p.parcelId}>
                      {p.parcelName} ({p.declaredAreaHectares} ha)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Covered Crop
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Turmeric, Grapes"
                  value={appCropName}
                  onChange={(e) => setAppCropName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Area (ha)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={appAreaHa}
                  onChange={(e) => setAppAreaHa(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            {appMode === 'GROUP_FPO' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Farmer Group / FPO (Optional)
                </label>
                <select
                  value={appGroupId}
                  onChange={(e) => setAppGroupId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="">Group formation in progress</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.groupName} ({g.districtName})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Target Verified Agency / Portal (Optional)
              </label>
              <select
                value={appOrgId}
                onChange={(e) => setAppOrgId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Choose later</option>
                {organisations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.organisationName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Organic System Plan Notes
              </label>
              <textarea
                rows={2}
                value={appNotes}
                onChange={(e) => setAppNotes(e.target.value)}
                placeholder="Buffer zones, compost source, seed treatment plan..."
                className="mt-1 w-full rounded-xl border border-stone-300 p-3 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {copy.saveDraft}
            </button>
          </form>

          {/* Applications List & External Submission Confirmation */}
          <div className="space-y-4 lg:col-span-3">
            <h2 className="text-base font-bold text-slate-900">
              My Certification Applications ({dashboard?.applications.length ?? 0})
            </h2>
            {(dashboard?.applications ?? []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-slate-600">
                No certification drafts yet. Start a PGS-India or NPOP draft on the left.
              </div>
            ) : (
              (dashboard?.applications ?? []).map((app) => (
                <article
                  key={app.id}
                  className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {app.applicationReference} ·{' '}
                        {app.certificationScheme === 'PGS_INDIA'
                          ? 'PGS-India'
                          : 'NPOP'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {app.applicationMode === 'GROUP_FPO'
                          ? 'Group / FPO'
                          : 'Individual'}{' '}
                        · Status:{' '}
                        <strong className="text-emerald-900">
                          {formatStatusLabel(app.applicationStatus)}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadReportHtml(
                          app.id,
                          app.applicationReference
                        )
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 px-3 text-xs font-semibold text-slate-800 hover:bg-stone-50"
                    >
                      <Download className="h-4 w-4 text-emerald-700" />
                      {copy.downloadPrepReport}
                    </button>
                  </div>

                  {/* Linked Farm Coverage */}
                  <div className="text-xs text-slate-700">
                    {app.farmCoverage.map((cov) => (
                      <p key={cov.id}>
                        {cov.farmDisplayAlias}
                        {cov.parcelDisplayLabel ? ` · ${cov.parcelDisplayLabel}` : ''}{' '}
                        · <strong>{cov.coveredCropName}</strong> ·{' '}
                        <span className="tabular-nums">
                          {cov.coveredAreaHectares} ha
                        </span>
                      </p>
                    ))}
                  </div>

                  {app.externalSubmissionConfirmed && (
                    <p className="text-xs text-emerald-900">
                      Externally submitted to{' '}
                      <strong>{app.externalPortalName}</strong>
                      {app.externalSubmissionReference
                        ? ` · Ref: ${app.externalSubmissionReference}`
                        : ''}
                    </p>
                  )}

                  {app.certificateNumber && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                      <p className="font-bold">
                        Verified Certificate #{app.certificateNumber} ·{' '}
                        {app.issuingAuthorityName}
                      </p>
                      <p className="mt-0.5 tabular-nums">
                        Valid: {app.certificateValidFrom} to{' '}
                        {app.certificateValidUntil} · Crops:{' '}
                        {app.certificateScopeCrops.join(', ')}
                      </p>
                    </div>
                  )}

                  {app.applicationStatus === 'APPLICATION_DRAFT' && (
                    <div className="border-t border-stone-100 pt-3">
                      {submittingAppId === app.id ? (
                        <div className="space-y-2.5 rounded-xl bg-stone-50 p-3">
                          <p className="text-xs text-amber-900">
                            {copy.externalSubmitDisclaimer}
                          </p>
                          <input
                            type="text"
                            placeholder="External portal or agency name (e.g. pgsindia-ncof.gov.in)"
                            value={externalPortalName}
                            onChange={(e) => setExternalPortalName(e.target.value)}
                            className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                          />
                          <input
                            type="text"
                            placeholder="External submission receipt / reference (optional)"
                            value={externalRef}
                            onChange={(e) => setExternalRef(e.target.value)}
                            className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                          />
                          <label className="flex items-start gap-2 text-xs text-slate-800">
                            <input
                              type="checkbox"
                              checked={externalConfirmed}
                              onChange={(e) =>
                                setExternalConfirmed(e.target.checked)
                              }
                              className="mt-0.5 h-4 w-4"
                            />
                            I confirm I have submitted this application externally on the official portal or certification body.
                          </label>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleConfirmExternalSubmission(app.id)
                              }
                              className="min-h-[44px] rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white"
                            >
                              {copy.confirmExternalSubmit}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSubmittingAppId(null)}
                              className="min-h-[44px] rounded-xl border border-stone-300 px-3.5 text-xs font-semibold text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSubmittingAppId(app.id)}
                          className="min-h-[44px] rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white"
                        >
                          {copy.confirmExternalSubmit}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))
            )}

            {/* Admin / Authorised Certification Coordinator Governance Panel */}
            {dashboard?.isCertificationAdmin && (
              <form
                onSubmit={handleAdminStatusDecision}
                className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50/40 p-5"
              >
                <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                  <ShieldCheck className="h-4 w-4 text-emerald-800" />
                  Administrator Verification & Decision Governance
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <select
                    value={adminTargetAppId}
                    onChange={(e) => setAdminTargetAppId(e.target.value)}
                    required
                    className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                  >
                    <option value="">Select Application</option>
                    {adminApps.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.applicationReference} ({a.applicationStatus})
                      </option>
                    ))}
                  </select>
                  <select
                    value={adminTargetStatus}
                    onChange={(e) =>
                      setAdminTargetStatus(
                        e.target.value as CertificationApplicationStatus
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                  >
                    <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                    <option value="INSPECTION_PENDING">INSPECTION_PENDING</option>
                    <option value="INSPECTION_COMPLETED">
                      INSPECTION_COMPLETED
                    </option>
                    <option value="CORRECTIVE_ACTION_PENDING">
                      CORRECTIVE_ACTION_PENDING
                    </option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="CERTIFIED">CERTIFIED (Requires Verified Cert)</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
                {adminTargetStatus === 'CERTIFIED' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      placeholder="Verified Certificate Number"
                      value={adminCertNumber}
                      onChange={(e) => setAdminCertNumber(e.target.value)}
                      className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Issuing Authority (e.g. PGS Regional Council / APEDA CB)"
                      value={adminAuthority}
                      onChange={(e) => setAdminAuthority(e.target.value)}
                      className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                    />
                    <input
                      type="date"
                      required
                      value={adminValidFrom}
                      onChange={(e) => setAdminValidFrom(e.target.value)}
                      className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                    />
                    <input
                      type="date"
                      required
                      value={adminValidUntil}
                      onChange={(e) => setAdminValidUntil(e.target.value)}
                      className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                    />
                  </div>
                )}
                <input
                  type="text"
                  placeholder="Verification / decision notes"
                  value={adminReason}
                  onChange={(e) => setAdminReason(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={isBusy}
                  className="min-h-[44px] rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
                >
                  Record Verified Decision
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          3. FIND CERTIFICATION AGENCY / REGIONAL COUNCIL DIRECTORY
         ==================================================================== */}
      {activeTab === 'AGENCIES' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <select
              value={orgSchemeFilter}
              onChange={(e) => setOrgSchemeFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="ALL">All Schemes</option>
              <option value="PGS_INDIA">PGS-India</option>
              <option value="NPOP">NPOP (APEDA)</option>
            </select>
            <input
              type="text"
              placeholder="Filter by state (e.g. Maharashtra)"
              value={orgStateFilter}
              onChange={(e) => setOrgStateFilter(e.target.value)}
              className="min-h-[44px] flex-1 rounded-xl border border-stone-300 px-3 text-sm"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {organisations.map((org) => (
              <article
                key={org.id}
                className="flex flex-col justify-between space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {org.organisationName}
                    </h3>
                    <Building2 className="h-5 w-5 shrink-0 text-emerald-700" />
                  </div>
                  <p className="text-xs text-slate-600">
                    {formatStatusLabel(org.organisationType)} ·{' '}
                    {org.supportedSchemes.join(' / ')} ·{' '}
                    {org.statesServed.join(', ')}
                  </p>
                  <p className="text-sm text-slate-700">
                    {org.accreditationStatusNote}
                  </p>
                  <p className="text-xs text-slate-500">
                    Source: {org.sourceAttribution}
                  </p>
                </div>

                <div className="space-y-2 border-t border-stone-100 pt-3">
                  <div className="flex flex-wrap gap-2">
                    {org.officialWebsiteUrl && (
                      <a
                        href={org.officialWebsiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 text-sm font-semibold text-slate-800 hover:bg-stone-50"
                      >
                        {copy.officialPortal}
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setEnquiryOrgId(enquiryOrgId === org.id ? null : org.id)
                      }
                      className="min-h-[44px] rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
                    >
                      Enquire / Referral
                    </button>
                  </div>

                  {enquiryOrgId === org.id && (
                    <div className="space-y-2 rounded-xl bg-stone-50 p-3">
                      <textarea
                        rows={2}
                        placeholder="Describe your farm location, crop, and certification question..."
                        value={enquiryMessage}
                        onChange={(e) => setEnquiryMessage(e.target.value)}
                        className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-sm"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setIsBusy(true);
                          try {
                            const created =
                              await apiClient.createCertificationOrganisationEnquiry(
                                session,
                                {
                                  organisationId: org.id,
                                  farmId: farms[0]?.farmId ?? null,
                                  preferredScheme:
                                    org.supportedSchemes[0] ?? 'UNDECIDED',
                                  enquiryMessage,
                                }
                              );
                            setEnquiryOrgId(null);
                            setEnquiryMessage('');
                            setNotice({
                              type: 'success',
                              text: `Enquiry logged (${created.referralReference}).`,
                            });
                            await refreshAll();
                          } catch (err) {
                            showError(err);
                          } finally {
                            setIsBusy(false);
                          }
                        }}
                        className="min-h-[44px] rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white"
                      >
                        Submit Enquiry
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>

          {/* Admin Directory Verification Form */}
          {dashboard?.isCertificationAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setIsBusy(true);
                try {
                  await apiClient.adminUpsertCertificationOrganisation(session, {
                    organisationName: newOrgName,
                    organisationType: newOrgType,
                    supportedSchemes:
                      newOrgType === 'NPOP_CERTIFICATION_BODY'
                        ? ['NPOP']
                        : ['PGS_INDIA'],
                    accreditationStatusNote:
                      'Verified by KrishiSetu administrator against official registry.',
                    statesServed: newOrgStates
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                    officialWebsiteUrl: newOrgWebsite || null,
                    verificationStatus: 'VERIFIED',
                    sourceAttribution: newOrgSource,
                  });
                  setNewOrgName('');
                  setNewOrgWebsite('');
                  setNewOrgSource('');
                  setNotice({
                    type: 'success',
                    text: 'Verified certification organisation added to directory.',
                  });
                  await refreshAll();
                } catch (err) {
                  showError(err);
                } finally {
                  setIsBusy(false);
                }
              }}
              className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50/40 p-5"
            >
              <h3 className="text-sm font-bold text-emerald-950">
                Admin: Add & Verify Certification Organisation
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  placeholder="Official Organisation Name"
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
                <select
                  value={newOrgType}
                  onChange={(e) =>
                    setNewOrgType(e.target.value as CertificationOrganisationType)
                  }
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="PGS_REGIONAL_COUNCIL">PGS Regional Council</option>
                  <option value="NPOP_CERTIFICATION_BODY">
                    NPOP Certification Body
                  </option>
                  <option value="FPO_FACILITATOR">FPO Facilitator</option>
                  <option value="STATE_AGRICULTURE_OFFICE">
                    State Agriculture Office
                  </option>
                </select>
                <input
                  type="url"
                  placeholder="Official HTTPS Website (https://...)"
                  value={newOrgWebsite}
                  onChange={(e) => setNewOrgWebsite(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Official Source Attribution"
                  value={newOrgSource}
                  onChange={(e) => setNewOrgSource(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
                <input
                  type="text"
                  placeholder="States Served (comma-separated)"
                  value={newOrgStates}
                  onChange={(e) => setNewOrgStates(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy}
                className="min-h-[44px] rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
              >
                Verify & Publish Organisation
              </button>
            </form>
          )}
        </div>
      )}

      {/* ====================================================================
          4. FARMER GROUPS / FPOs CONNECTIVITY
         ==================================================================== */}
      {activeTab === 'GROUPS' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleCreateGroup}
            className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-2"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Users className="h-5 w-5 text-emerald-700" />
              Form a Farmer Group / FPO Cluster
            </h2>
            <p className="text-xs text-amber-900 bg-amber-50 rounded-lg p-2.5 border border-amber-200">
              Creating a group in KrishiSetu helps nearby farmers coordinate for PGS-India or NPOP ICS. It does NOT constitute official government registration.
            </p>
            <input
              type="text"
              required
              placeholder="Group / FPO Name"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
            <select
              value={newGroupType}
              onChange={(e) => setNewGroupType(e.target.value as FarmerGroupType)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="PGS_LOCAL_GROUP">PGS Local Group (5+ Farmers)</option>
              <option value="FPO">Farmer Producer Organisation (FPO)</option>
              <option value="ORGANIC_CLUSTER">Organic Cluster</option>
              <option value="COOPERATIVE">Farmer Cooperative</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="State"
                value={newGroupState}
                onChange={(e) => setNewGroupState(e.target.value)}
                className="min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm"
              />
              <input
                type="text"
                required
                placeholder="District"
                value={newGroupDistrict}
                onChange={(e) => setNewGroupDistrict(e.target.value)}
                className="min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Focus Crops (comma-separated)"
              value={newGroupCrops}
              onChange={(e) => setNewGroupCrops(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
            <textarea
              rows={2}
              placeholder="Group coordination goals..."
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
              className="w-full rounded-xl border border-stone-300 p-3 text-sm"
            />
            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
            >
              Create Coordination Group
            </button>
          </form>

          <div className="space-y-4 lg:col-span-3">
            <h2 className="text-base font-bold text-slate-900">
              Discoverable Farmer Groups & FPOs ({groups.length})
            </h2>
            {groups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-slate-600">
                No farmer groups found yet. Create a PGS Local Group or FPO cluster to start coordinating with nearby farmers.
              </div>
            ) : (
              groups.map((grp) => (
                <article
                  key={grp.id}
                  className="space-y-2.5 rounded-2xl border border-stone-200 bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        {grp.groupName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {grp.groupCode} · {formatStatusLabel(grp.groupType)} ·{' '}
                        {grp.districtName}, {grp.stateName} ·{' '}
                        <span className="tabular-nums">
                          {grp.approvedMemberCount} member(s)
                        </span>
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-amber-800">
                      {formatStatusLabel(grp.externalRegistrationStatus)}
                    </span>
                  </div>
                  {grp.cropsFocus.length > 0 && (
                    <p className="text-xs text-slate-700">
                      Crops: {grp.cropsFocus.join(', ')}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    {!grp.isCurrentTenantOwner &&
                      !grp.currentTenantMembershipStatus && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setIsBusy(true);
                            try {
                              await apiClient.requestFarmerGroupMembership(
                                session,
                                grp.id,
                                {
                                  linkedFarmIds: farms[0]?.farmId
                                    ? [farms[0].farmId]
                                    : [],
                                  requestNote:
                                    'Requesting to join for organic certification coordination.',
                                }
                              );
                              setNotice({
                                type: 'success',
                                text: `Membership request sent to ${grp.groupName}.`,
                              });
                              await refreshAll();
                            } catch (err) {
                              showError(err);
                            } finally {
                              setIsBusy(false);
                            }
                          }}
                          className="min-h-[44px] rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white"
                        >
                          Request to Join
                        </button>
                      )}
                    {grp.currentTenantMembershipStatus && (
                      <span className="inline-flex min-h-[44px] items-center text-xs font-semibold text-emerald-900">
                        My Status:{' '}
                        {formatStatusLabel(grp.currentTenantMembershipStatus)}
                      </span>
                    )}
                    {grp.isCurrentTenantOwner && (
                      <button
                        type="button"
                        onClick={() => void handleLoadGroupMembers(grp.id)}
                        className="min-h-[44px] rounded-xl border border-stone-300 px-3.5 text-xs font-semibold text-slate-800"
                      >
                        Manage Members ({grp.pendingRequestCount} pending)
                      </button>
                    )}
                  </div>

                  {selectedGroupMembers[grp.id] && (
                    <div className="mt-2 space-y-2 border-t border-stone-100 pt-3">
                      {selectedGroupMembers[grp.id].map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 p-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {m.memberDisplayName} · {m.memberRole}
                            </p>
                            <p className="text-slate-600">
                              {m.membershipStatus} · Farms linked:{' '}
                              {m.linkedFarmIds.length}
                            </p>
                          </div>
                          {grp.isCurrentTenantOwner &&
                            m.membershipStatus === 'REQUESTED' && (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiClient.decideFarmerGroupMembership(
                                      session,
                                      grp.id,
                                      m.id,
                                      { decision: 'APPROVED' }
                                    );
                                    await handleLoadGroupMembers(grp.id);
                                    await refreshAll();
                                  }}
                                  className="min-h-[44px] rounded-lg bg-emerald-800 px-3 font-semibold text-white"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiClient.decideFarmerGroupMembership(
                                      session,
                                      grp.id,
                                      m.id,
                                      { decision: 'REJECTED' }
                                    );
                                    await handleLoadGroupMembers(grp.id);
                                    await refreshAll();
                                  }}
                                  className="min-h-[44px] rounded-lg border border-rose-300 px-3 font-semibold text-rose-800"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          5. FARM EVIDENCE REGISTER & ORGANIC CONVERSION HISTORY
         ==================================================================== */}
      {activeTab === 'EVIDENCE' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleSaveProfile}
            className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-2"
          >
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Sprout className="h-5 w-5 text-emerald-700" />
              Organic Conversion History
            </h2>
            <select
              value={profFarmId}
              onChange={(e) => setProfFarmId(e.target.value)}
              required
              className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="">Select Registered Farm</option>
              {farms.map((f) => (
                <option key={f.farmId} value={f.farmId}>
                  {f.farmName}
                </option>
              ))}
            </select>
            <select
              value={profPathway}
              onChange={(e) =>
                setProfPathway(
                  e.target.value as 'UNDECIDED' | 'PGS_INDIA' | 'NPOP'
                )
              }
              className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="PGS_INDIA">PGS-India Pathway</option>
              <option value="NPOP">NPOP (APEDA) Pathway</option>
              <option value="UNDECIDED">Still Deciding</option>
            </select>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Organic Conversion Start Date
              </label>
              <input
                type="date"
                value={profStartDate}
                onChange={(e) => setProfStartDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Previous Land Use & Historical Farming Practices
                </label>
                <FarmerVoiceInputButton
                  t={FARMER_TRANSLATIONS[locale]}
                  locale={locale}
                  fieldContext="ACTIVITY_NOTES"
                  session={session}
                  apiClient={apiClient}
                  currentValue={profLandUse}
                  onConfirmInsert={(text: string) => {
                    setProfLandUse((prev) =>
                      prev ? `${prev} ${text}` : text
                    );
                    setProfVoiceUsed(true);
                  }}
                />
              </div>
              <textarea
                rows={2}
                value={profLandUse}
                onChange={(e) => setProfLandUse(e.target.value)}
                placeholder="e.g. No synthetic urea or pesticides used since Kharif 2024..."
                className="mt-1 w-full rounded-xl border border-stone-300 p-3 text-sm"
              />
            </div>
            <textarea
              rows={2}
              value={profPrevChem}
              onChange={(e) => setProfPrevChem(e.target.value)}
              placeholder="Previous chemical input history (last 3 years)"
              className="w-full rounded-xl border border-stone-300 p-3 text-sm"
            />
            <textarea
              rows={2}
              value={profPractices}
              onChange={(e) => setProfPractices(e.target.value)}
              placeholder="Current organic soil, compost, water buffer practices"
              className="w-full rounded-xl border border-stone-300 p-3 text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={profDeclared}
                onChange={(e) => setProfDeclared(e.target.checked)}
                className="h-4 w-4"
              />
              Declare organic farming practices on this farm (self-declared, not certified)
            </label>
            {profVoiceUsed && (
              <label className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                <input
                  type="checkbox"
                  checked={profVoiceConfirmed}
                  onChange={(e) => setProfVoiceConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                {copy.voiceReviewCheckbox}
              </label>
            )}
            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
            >
              Save Conversion Profile
            </button>
          </form>

          <div className="space-y-4 lg:col-span-3">
            <h2 className="text-base font-bold text-slate-900">
              Traceable Farm Evidence Summary (Reusing GC-01–GC-06 Records)
            </h2>
            {(evidence?.farms ?? []).map((f) => (
              <article
                key={f.farmId}
                className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {f.farmDisplayAlias}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {f.locationLabel} ·{' '}
                      <span className="tabular-nums">
                        {f.totalAreaHectares} ha
                      </span>
                    </p>
                  </div>
                  {f.profile?.conversionStartDate && (
                    <span className="text-xs font-semibold text-emerald-800 tabular-nums">
                      Conversion: {f.profile.conversionMonthsCompleted} /{' '}
                      {f.profile.conversionPeriodMonths} mo
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-700 tabular-nums">
                  {f.parcelCount} parcels · {f.plotCount} plots ·{' '}
                  {f.activeCropCycleCount} crop cycles · {f.activityLogCount}{' '}
                  activities ({f.activityMediaCount} photos/videos) ·{' '}
                  {f.harvestRecordCount} harvests · {f.produceLotCount} produce
                  lots · {f.organicInputCount} organic inputs
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
          6. ORGANIC AGRICULTURAL INPUT REGISTER (VOICE + OFFLINE DRAFT SUPPORT)
         ==================================================================== */}
      {activeTab === 'INPUTS' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleAddOrganicInput}
            className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-2"
          >
            <h2 className="text-base font-bold text-slate-900">
              Record Organic Agricultural Input
            </h2>
            <select
              value={inpFarmId}
              onChange={(e) => {
                setInpFarmId(e.target.value);
                setInpPlotId('');
              }}
              required
              className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="">Select Farm</option>
              {farms.map((f) => (
                <option key={f.farmId} value={f.farmId}>
                  {f.farmName}
                </option>
              ))}
            </select>
            {plotsForSelectedInputFarm.length > 0 && (
              <select
                value={inpPlotId}
                onChange={(e) => setInpPlotId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">All Plots / Farm-wide</option>
                {plotsForSelectedInputFarm.map((p) => (
                  <option key={p.plotId} value={p.plotId}>
                    {p.plotName}
                  </option>
                ))}
              </select>
            )}
            <select
              value={inpCategory}
              onChange={(e) =>
                setInpCategory(e.target.value as OrganicInputCategory)
              }
              className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="SEED">Organic / Untreated Seed</option>
              <option value="MANURE_COMPOST">FYM / Vermicompost / Compost</option>
              <option value="BIOFERTILISER">Biofertiliser / Jeevamrut</option>
              <option value="PEST_DISEASE_MANAGEMENT">
                Neem / Botanical Pest & Disease Control
              </option>
              <option value="SOIL_AMENDMENT">Soil Amendment / Mulch</option>
              <option value="FERTILISER">Permitted Organic Fertiliser</option>
              <option value="OTHER">Other Input</option>
            </select>
            <input
              type="text"
              required
              placeholder="Product / Input Name (e.g. Vermicompost, Neem Oil)"
              value={inpProduct}
              onChange={(e) => setInpProduct(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                required
                value={inpDate}
                onChange={(e) => setInpDate(e.target.value)}
                className="min-h-[44px] rounded-xl border border-stone-300 px-2 text-sm"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={inpQty}
                onChange={(e) => setInpQty(e.target.value)}
                className="min-h-[44px] rounded-xl border border-stone-300 px-3 text-sm tabular-nums"
              />
              <select
                value={inpUnit}
                onChange={(e) => setInpUnit(e.target.value as OrganicInputUnit)}
                className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-2 text-sm"
              >
                <option value="KG">kg</option>
                <option value="LITRE">Litre</option>
                <option value="QUINTAL">Quintal</option>
                <option value="TONNE">Tonne</option>
                <option value="GRAM">Gram</option>
                <option value="BAG">Bag</option>
              </select>
            </div>
            <input
              type="text"
              placeholder="Manufacturer / Self-prepared source (optional)"
              value={inpManufacturer}
              onChange={(e) => setInpManufacturer(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
            <input
              type="text"
              placeholder="Application method (e.g. Foliar spray, Drip, Basal)"
              value={inpMethod}
              onChange={(e) => setInpMethod(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Notes (Voice Supported)
                </label>
                <FarmerVoiceInputButton
                  t={FARMER_TRANSLATIONS[locale]}
                  locale={locale}
                  fieldContext="ACTIVITY_NOTES"
                  session={session}
                  apiClient={apiClient}
                  currentValue={inpNotes}
                  onConfirmInsert={(text: string) => {
                    setInpNotes((prev) => (prev ? `${prev} ${text}` : text));
                    setInpVoiceUsed(true);
                  }}
                />
              </div>
              <textarea
                rows={2}
                value={inpNotes}
                onChange={(e) => setInpNotes(e.target.value)}
                placeholder="Batch details, field observations..."
                className="mt-1 w-full rounded-xl border border-stone-300 p-3 text-sm"
              />
            </div>
            {inpVoiceUsed && (
              <label className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                <input
                  type="checkbox"
                  checked={inpVoiceConfirmed}
                  onChange={(e) => setInpVoiceConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                {copy.voiceReviewCheckbox}
              </label>
            )}
            <button
              type="submit"
              disabled={isBusy}
              className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
            >
              {isOnline ? 'Save Input Record' : 'Save Offline Draft'}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-3">
            <h2 className="text-base font-bold text-slate-900">
              Recorded Organic Inputs ({evidence?.organicInputs.length ?? 0})
            </h2>
            {(evidence?.organicInputs ?? []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-slate-600">
                No organic inputs logged yet. Record compost, biofertilisers, neem sprays, and untreated seeds to build inspection evidence.
              </div>
            ) : (
              (evidence?.organicInputs ?? []).map((inp) => (
                <article
                  key={inp.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {inp.productName}
                    </h3>
                    <span className="text-xs font-semibold tabular-nums text-emerald-900">
                      {inp.quantity} {inp.unit} · {inp.applicationDate}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatStatusLabel(inp.inputCategory)} ·{' '}
                    {inp.farmDisplayAlias}
                    {inp.plotDisplayAlias ? ` · ${inp.plotDisplayAlias}` : ''} ·{' '}
                    {inp.applicationMethod}
                  </p>
                  {inp.notes && (
                    <p className="mt-1 text-xs text-slate-700">{inp.notes}</p>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          7. INSPECTION PREPARATION & CORRECTIVE ACTIONS
         ==================================================================== */}
      {activeTab === 'INSPECTIONS' && (
        <div className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            {/* Schedule / Log Inspection */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!inspAppId || !inspInspector.trim()) return;
                setIsBusy(true);
                try {
                  await apiClient.createCertificationInspection(session, {
                    certificationApplicationId: inspAppId,
                    inspectionType: inspType,
                    scheduledDate: inspDate,
                    inspectorName: inspInspector.trim(),
                    findingsSummary: inspFindings.trim() || null,
                  });
                  setInspInspector('');
                  setInspFindings('');
                  setNotice({
                    type: 'success',
                    text: 'Inspection record saved and notification created.',
                  });
                  await refreshAll();
                } catch (err) {
                  showError(err);
                } finally {
                  setIsBusy(false);
                }
              }}
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
            >
              <h2 className="text-base font-bold text-slate-900">
                Schedule / Log Farm Inspection
              </h2>
              <select
                value={inspAppId}
                onChange={(e) => setInspAppId(e.target.value)}
                required
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Select Certification Application</option>
                {(dashboard?.applications ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationReference} ({a.certificationScheme})
                  </option>
                ))}
              </select>
              <select
                value={inspType}
                onChange={(e) =>
                  setInspType(e.target.value as CertificationInspectionType)
                }
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="PGS_PEER_INSPECTION">PGS Peer Inspection</option>
                <option value="NPOP_EXTERNAL_INSPECTION">
                  NPOP External Third-Party Inspection
                </option>
                <option value="PRE_INSPECTION_SELF_AUDIT">
                  Pre-Inspection Self Audit
                </option>
                <option value="SURVEILLANCE_INSPECTION">
                  Surveillance / Renewal Inspection
                </option>
              </select>
              <input
                type="date"
                required
                value={inspDate}
                onChange={(e) => setInspDate(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Inspector / Peer Reviewer Name"
                value={inspInspector}
                onChange={(e) => setInspInspector(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
              <textarea
                rows={2}
                placeholder="Inspection notes or observations"
                value={inspFindings}
                onChange={(e) => setInspFindings(e.target.value)}
                className="w-full rounded-xl border border-stone-300 p-3 text-sm"
              />
              <button
                type="submit"
                disabled={isBusy}
                className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
              >
                Save Inspection
              </button>
            </form>

            {/* Open Corrective Action */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!caAppId || !caTitle.trim() || !caDetails.trim()) return;
                setIsBusy(true);
                try {
                  await apiClient.createCertificationCorrectiveAction(session, {
                    certificationApplicationId: caAppId,
                    actionTitle: caTitle.trim(),
                    nonConformityDetails: caDetails.trim(),
                    dueDate: caDueDate,
                  });
                  setCaTitle('');
                  setCaDetails('');
                  setNotice({
                    type: 'success',
                    text: 'Corrective action logged with due-date reminder.',
                  });
                  await refreshAll();
                } catch (err) {
                  showError(err);
                } finally {
                  setIsBusy(false);
                }
              }}
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
            >
              <h2 className="text-base font-bold text-slate-900">
                Log Inspection Corrective Action
              </h2>
              <select
                value={caAppId}
                onChange={(e) => setCaAppId(e.target.value)}
                required
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">Select Certification Application</option>
                {(dashboard?.applications ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationReference}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Action Title (e.g. Establish 3m border buffer hedge)"
                value={caTitle}
                onChange={(e) => setCaTitle(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
              <textarea
                rows={2}
                required
                placeholder="Non-conformity details from inspection"
                value={caDetails}
                onChange={(e) => setCaDetails(e.target.value)}
                className="w-full rounded-xl border border-stone-300 p-3 text-sm"
              />
              <input
                type="date"
                required
                value={caDueDate}
                onChange={(e) => setCaDueDate(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
              <button
                type="submit"
                disabled={isBusy}
                className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
              >
                Add Corrective Action
              </button>
            </form>
          </div>

          {/* Corrective Actions & Inspection List */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-900">
              Corrective Actions ({dashboard?.correctiveActions.length ?? 0})
            </h3>
            {(dashboard?.correctiveActions ?? []).map((ca) => (
              <div
                key={ca.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {ca.actionTitle}
                  </p>
                  <p className="text-xs text-slate-600">
                    {ca.nonConformityDetails} · Due:{' '}
                    <span className="tabular-nums">{ca.dueDate}</span> · Status:{' '}
                    <strong>{formatStatusLabel(ca.actionStatus)}</strong>
                  </p>
                </div>
                {ca.actionStatus === 'OPEN' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await apiClient.updateCertificationCorrectiveAction(
                        session,
                        ca.id,
                        {
                          actionStatus: 'EVIDENCE_SUBMITTED',
                          farmerResponse:
                            'Corrective measure completed and evidence uploaded.',
                        }
                      );
                      await refreshAll();
                    }}
                    className="min-h-[44px] rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white"
                  >
                    Mark Evidence Submitted
                  </button>
                )}
              </div>
            ))}
          </div>

          {selectedReport && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-5">
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950">
                {selectedReport.officialDisclaimerBanner}
              </div>
              <p className="text-sm font-bold text-slate-900">
                {selectedReport.reportTitle} · Readiness:{' '}
                <span className="tabular-nums text-emerald-800">
                  {selectedReport.readinessScorePercent}%
                </span>
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {selectedReport.checklistStatus.map((c) => (
                  <li key={c.key} className="flex items-center gap-2">
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        c.completed ? 'text-emerald-700' : 'text-stone-300'
                      }`}
                    />
                    <span>
                      <strong>{c.label}:</strong> {c.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          8. CERTIFICATES & PRIVATE AUTHENTICATED DOCUMENT VAULT
         ==================================================================== */}
      {activeTab === 'CERTIFICATES' && (
        <div className="space-y-6">
          {/* Active Verified Certificates */}
          <div className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Award className="h-5 w-5 text-emerald-700" />
              Verified Active Organic Certificates (
              {dashboard?.activeCertificates.length ?? 0})
            </h2>
            {(dashboard?.activeCertificates ?? []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-slate-600">
                No verified active organic certificates yet. Once an authorised PGS-India Regional Council or APEDA Certification Body issues your certificate and it is verified, it will appear here and can be linked to scope-matched Marketplace produce listings.
              </div>
            ) : (
              (dashboard?.activeCertificates ?? []).map((cert) => (
                <article
                  key={cert.id}
                  className="rounded-2xl border border-emerald-300 bg-emerald-50/50 p-5"
                >
                  <p className="text-base font-bold text-emerald-950">
                    {cert.certificationScheme === 'PGS_INDIA'
                      ? 'PGS-India Certified'
                      : 'NPOP Certified'}{' '}
                    · #{cert.certificateNumber}
                  </p>
                  <p className="mt-1 text-sm text-emerald-900">
                    Issued by {cert.issuingAuthorityName} · Valid{' '}
                    <span className="tabular-nums">
                      {cert.certificateValidFrom} to {cert.certificateValidUntil}
                    </span>
                    {cert.daysUntilExpiry !== null
                      ? ` (${cert.daysUntilExpiry} days remaining)`
                      : ''}
                  </p>
                  <p className="mt-1 text-xs text-emerald-900">
                    Covered Crops: {cert.certificateScopeCrops.join(', ')}
                  </p>
                </article>
              ))
            )}
          </div>

          {/* Private Document Vault Upload + List */}
          <div className="grid gap-6 lg:grid-cols-5">
            <form
              onSubmit={handleUploadDocument}
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 lg:col-span-2"
            >
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <FolderLock className="h-5 w-5 text-emerald-700" />
                Private Document Vault Upload
              </h2>
              <p className="text-xs text-slate-600">{copy.privateVaultNotice}</p>
              <p className="rounded-lg border border-stone-200 bg-stone-50 p-2.5 text-xs text-slate-700">
                {copy.aadhaarNotRequired}
              </p>

              <select
                value={docCategory}
                onChange={(e) =>
                  setDocCategory(e.target.value as CertificationDocumentCategory)
                }
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="LAND_RECORD">Land Record (7/12 / Khatauni)</option>
                <option value="ORGANIC_SYSTEM_PLAN">Organic System Plan</option>
                <option value="INPUT_PURCHASE_BILL">
                  Organic Input Purchase Receipt
                </option>
                <option value="INSPECTION_REPORT">Inspection Report</option>
                <option value="CORRECTIVE_ACTION_EVIDENCE">
                  Corrective Action Evidence
                </option>
                <option value="APPLICATION_RECEIPT">
                  External Portal Application Receipt
                </option>
                <option value="ORGANIC_CERTIFICATE">
                  External Organic Certificate Copy
                </option>
                <option value="RENEWAL_DOCUMENT">Renewal Document</option>
                <option value="FARMER_IDENTITY_CONSENTED">
                  Optional Identity Proof (Consented Only)
                </option>
              </select>

              <input
                type="text"
                required
                placeholder="Document Title (e.g. 7/12 Extract Survey 42)"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
              />

              <select
                value={docAppId}
                onChange={(e) => setDocAppId(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="">General Farm Vault Document</option>
                {(dashboard?.applications ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationReference}
                  </option>
                ))}
              </select>

              {(dashboard?.documents ?? []).length > 0 && (
                <select
                  value={docPreviousId}
                  onChange={(e) => setDocPreviousId(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  <option value="">New Document (Version 1)</option>
                  {(dashboard?.documents ?? [])
                    .filter((d) => d.isLatestVersion)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        Upload New Version of: {d.documentTitle} (v
                        {d.versionNumber})
                      </option>
                    ))}
                </select>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Expiry Date (Optional — for reminders)
                </label>
                <input
                  type="date"
                  value={docExpiry}
                  onChange={(e) => setDocExpiry(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-stone-300 px-3 text-sm"
                />
              </div>

              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.csv"
                onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                className="w-full text-sm text-slate-700 file:mr-3 file:min-h-[44px] file:rounded-xl file:border-0 file:bg-stone-100 file:px-3 file:text-sm file:font-semibold"
              />

              {docCategory === 'FARMER_IDENTITY_CONSENTED' && (
                <label className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                  <input
                    type="checkbox"
                    checked={docConsent}
                    onChange={(e) => setDocConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4"
                  />
                  I voluntarily consent to store this optional identity document in my private KrishiSetu vault.
                </label>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white"
              >
                <Upload className="h-4 w-4" />
                Upload to Private Vault
              </button>
            </form>

            <div className="space-y-3 lg:col-span-3">
              <h3 className="text-base font-bold text-slate-900">
                Stored Documents ({dashboard?.documents.length ?? 0})
              </h3>
              {(dashboard?.documents ?? []).map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4"
                >
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <FileCheck2 className="h-4 w-4 text-emerald-700" />
                      {doc.documentTitle} · v{doc.versionNumber}
                      {!doc.isLatestVersion ? ' (Archived Version)' : ''}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {formatStatusLabel(doc.documentCategory)} · {doc.fileName}{' '}
                      · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB ·
                      SHA-256: {doc.sha256Checksum.slice(0, 12)}…
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleDownloadPrivateDoc(doc.id, doc.fileName)
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 text-xs font-semibold text-slate-800 hover:bg-stone-50"
                  >
                    <FileUp className="h-4 w-4 rotate-180 text-emerald-700" />
                    Private Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          9. VERIFIED GOVERNMENT ORGANIC SCHEMES DISCOVERY
         ==================================================================== */}
      {activeTab === 'SCHEMES' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <select
              value={schemeCertFilter}
              onChange={(e) => setSchemeCertFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-stone-300 bg-white px-3 text-sm"
            >
              <option value="ALL">All Certification Pathways</option>
              <option value="PGS_INDIA">PGS-India</option>
              <option value="NPOP">NPOP</option>
            </select>
            <input
              type="text"
              placeholder="Filter by state (e.g. Maharashtra, Assam)"
              value={schemeStateFilter}
              onChange={(e) => setSchemeStateFilter(e.target.value)}
              className="min-h-[44px] flex-1 rounded-xl border border-stone-300 px-3 text-sm"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {schemes.map((sch) => (
              <article
                key={sch.id}
                className="flex flex-col justify-between space-y-3 rounded-2xl border border-stone-200 bg-white p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {locale === 'hi' && sch.schemeNameHi
                        ? sch.schemeNameHi
                        : locale === 'mr' && sch.schemeNameMr
                          ? sch.schemeNameMr
                          : sch.schemeName}
                    </h3>
                    <Landmark className="h-5 w-5 shrink-0 text-emerald-700" />
                  </div>
                  <p className="text-xs text-slate-500">
                    {sch.issuingAuthority} · {sch.statesApplicable.join(', ')}
                  </p>
                  <div className="space-y-1.5 text-sm text-slate-700">
                    <p>
                      <strong className="text-slate-900">Eligibility: </strong>
                      {locale === 'hi' && sch.eligibilitySummaryHi
                        ? sch.eligibilitySummaryHi
                        : locale === 'mr' && sch.eligibilitySummaryMr
                          ? sch.eligibilitySummaryMr
                          : sch.eligibilitySummary}
                    </p>
                    <p>
                      <strong className="text-slate-900">Overview: </strong>
                      {locale === 'hi' && sch.benefitsOverviewHi
                        ? sch.benefitsOverviewHi
                        : locale === 'mr' && sch.benefitsOverviewMr
                          ? sch.benefitsOverviewMr
                          : sch.benefitsOverview}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600">
                    <strong>Documents:</strong> {sch.requiredDocuments.join(' · ')}
                  </p>
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
                    {sch.disclaimerText}
                  </p>
                  <p className="text-xs text-slate-500">
                    Verified Source: {sch.verifiedSourceAttribution} (
                    {sch.lastVerifiedDate})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                  <a
                    href={sch.officialPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 text-xs font-semibold text-slate-800 hover:bg-stone-50"
                  >
                    <BookOpen className="h-4 w-4 text-emerald-700" />
                    {copy.officialPortal}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await apiClient.trackGovernmentScheme(session, {
                        schemeId: sch.id,
                        farmId: farms[0]?.farmId ?? null,
                        status:
                          sch.farmerStatus === 'SAVED'
                            ? 'ASSISTANCE_REQUESTED'
                            : 'SAVED',
                        assistanceRequestNotes:
                          sch.farmerStatus === 'SAVED'
                            ? 'Requested preparation guidance for official portal application.'
                            : null,
                      });
                      await refreshAll();
                    }}
                    className="min-h-[44px] rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white"
                  >
                    {sch.farmerStatus === 'SAVED'
                      ? 'Request Prep Assistance'
                      : sch.farmerStatus === 'ASSISTANCE_REQUESTED'
                        ? 'Assistance Requested'
                        : 'Save Scheme'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
