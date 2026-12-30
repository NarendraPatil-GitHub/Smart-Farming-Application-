import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  Filter,
  Loader2,
  PackageX,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  Truck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  ActiveFarmerSession,
  AdminDisputeSlaSummaryDto,
  DisputeCategory,
  DisputeDetailDto,
  DisputeEvidenceDto,
  DisputeResolutionType,
  DisputeSummaryDto,
  KrishiSetuApiClient,
  OrderCancellationEligibilityDto,
  ReturnDispositionAction,
  ReturnInspectionStatus,
  ReturnRequestDto,
  TransporterReturnPickupDto,
} from '../api/krishisetu-api.client';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';

export interface DisputesReturnsSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly initialTab?: WorkspaceTab;
  readonly onBackToHome?: () => void;
}

type WorkspaceTab =
  | 'DISPUTES'
  | 'RETURNS_CANCELLATIONS'
  | 'TRANSPORTER_PICKUPS'
  | 'ADMIN_CONSOLE';

const DISPUTE_CATEGORIES: readonly DisputeCategory[] = [
  'QUALITY_MISMATCH',
  'DAMAGED_OR_SPOILED_PRODUCE',
  'QUANTITY_SHORTAGE',
  'WRONG_ITEM_OR_VARIETY',
  'LATE_OR_NON_DELIVERY',
  'PACKAGING_DAMAGE',
  'PAYMENT_OR_BILLING_ISSUE',
  'CANCELLATION_DISPUTE',
  'UNAUTHORIZED_OR_FRAUDULENT_ACTIVITY',
  'OTHER',
];

const RESOLUTION_TYPES: readonly DisputeResolutionType[] = [
  'PARTIAL_REFUND',
  'FULL_REFUND',
  'RETURN_AND_REFUND',
  'REPLACEMENT',
  'ORDER_CANCELLATION',
  'PRICE_ADJUSTMENT',
  'NO_REFUND_REJECTED',
  'OTHER',
];

type CreateDisputeResolutionType = Exclude<
  DisputeResolutionType,
  'NO_REFUND_REJECTED'
>;

const CREATE_DISPUTE_RESOLUTION_TYPES: readonly CreateDisputeResolutionType[] = [
  'PARTIAL_REFUND',
  'FULL_REFUND',
  'RETURN_AND_REFUND',
  'REPLACEMENT',
  'ORDER_CANCELLATION',
  'PRICE_ADJUSTMENT',
  'OTHER',
];

interface AdminDisputeQueueState {
  readonly disputes: readonly DisputeSummaryDto[];
  readonly slaSummary: AdminDisputeSlaSummaryDto;
}

interface LocalizedCopy {
  readonly heading: string;
  readonly subheading: string;
  readonly backHome: string;
  readonly sandboxNotice: string;
  readonly tabDisputes: string;
  readonly tabReturnsCancel: string;
  readonly tabTransporter: string;
  readonly tabAdmin: string;
  readonly kpiTotalDisputes: string;
  readonly kpiActiveDisputes: string;
  readonly kpiEscalated: string;
  readonly kpiResolved: string;
  readonly raiseDisputeBtn: string;
  readonly refreshBtn: string;
  readonly noDisputes: string;
  readonly selectDisputePrompt: string;
  readonly orderIdLabel: string;
  readonly categoryLabel: string;
  readonly titleLabel: string;
  readonly descriptionLabel: string;
  readonly requestedResolutionLabel: string;
  readonly requestedRefundLabel: string;
  readonly affectedQtyLabel: string;
  readonly submitDisputeBtn: string;
  readonly cancelBtn: string;
  readonly messageThreadHeading: string;
  readonly evidenceLockerHeading: string;
  readonly uploadEvidenceBtn: string;
  readonly downloadEvidenceBtn: string;
  readonly farmerResponseHeading: string;
  readonly buyerResponseHeading: string;
  readonly auditTrailHeading: string;
  readonly returnRequestsHeading: string;
  readonly requestReturnBtn: string;
  readonly perishabilityPolicyBanner: string;
  readonly orderCancellationHeading: string;
  readonly checkEligibilityBtn: string;
  readonly executeCancelBtn: string;
  readonly transporterHeading: string;
  readonly transporterSubheading: string;
  readonly noTransporterPickups: string;
  readonly adminHeading: string;
  readonly adminSubheading: string;
  readonly adminRestrictedTitle: string;
  readonly adminRestrictedBody: string;
  readonly slaMonitorHeading: string;
  readonly approveReturnBtn: string;
  readonly rejectReturnBtn: string;
  readonly schedulePickupBtn: string;
  readonly inspectReturnBtn: string;
}

const COPY: Record<SupportedFarmerLocale, LocalizedCopy> = {
  en: {
    heading: 'Disputes, Returns & Cancellations',
    subheading:
      'Transparent evidence-backed resolution for marketplace orders, perishable produce returns, and policy-governed cancellations.',
    backHome: 'Back to Home',
    sandboxNotice:
      'Sandbox refund mode active (PAYMENT_LIVE_MODE_ENABLED=false) — all refund actions execute safely in sandbox with zero live INR debits.',
    tabDisputes: 'My Disputes',
    tabReturnsCancel: 'Returns & Cancellations',
    tabTransporter: 'Transporter Pickups',
    tabAdmin: 'Platform Admin',
    kpiTotalDisputes: 'Total Disputes',
    kpiActiveDisputes: 'Active / Open',
    kpiEscalated: 'Escalated',
    kpiResolved: 'Resolved / Closed',
    raiseDisputeBtn: 'Raise Dispute',
    refreshBtn: 'Refresh',
    noDisputes: 'No disputes recorded for this workspace yet.',
    selectDisputePrompt: 'Select a dispute from the list to review messages, evidence, and resolution actions.',
    orderIdLabel: 'Marketplace Order ID (UUID)',
    categoryLabel: 'Dispute Category',
    titleLabel: 'Short Issue Title',
    descriptionLabel: 'Detailed Description',
    requestedResolutionLabel: 'Requested Resolution',
    requestedRefundLabel: 'Requested Refund (INR)',
    affectedQtyLabel: 'Affected Quantity',
    submitDisputeBtn: 'Submit Dispute',
    cancelBtn: 'Cancel',
    messageThreadHeading: 'Conversation Thread',
    evidenceLockerHeading: 'Private Evidence Vault (Authenticated Access Only)',
    uploadEvidenceBtn: 'Upload Evidence',
    downloadEvidenceBtn: 'Download',
    farmerResponseHeading: 'Farmer Response Actions',
    buyerResponseHeading: 'Buyer Response Actions',
    auditTrailHeading: 'Immutable Audit Trail',
    returnRequestsHeading: 'Produce Return Requests',
    requestReturnBtn: 'Request Return',
    perishabilityPolicyBanner:
      'Fresh & semi-perishable agricultural produce: automatic return approval is strictly disabled. Evidence and explicit farmer or admin approval are required.',
    orderCancellationHeading: 'Order Cancellation Policy Engine',
    checkEligibilityBtn: 'Check Eligibility',
    executeCancelBtn: 'Submit Cancellation',
    transporterHeading: 'Assigned Return Pickups',
    transporterSubheading:
      'Minimal return logistics view — pickup/drop coordinates and return POD only. Original outbound delivery confirmations remain immutable.',
    noTransporterPickups: 'No return pickups are currently assigned to your transporter profile.',
    adminHeading: 'Platform Dispute Administration Console',
    adminSubheading:
      'Restricted resolution desk for escalated disputes, SLA monitoring, reasoned rulings, and sandbox GC-10 refund authorization.',
    adminRestrictedTitle: 'Platform Administrator Access Required',
    adminRestrictedBody:
      'This console is strictly restricted to verified Platform Administrators. Standard farmer, buyer, worker, and transporter accounts cannot access cross-tenant dispute resolution.',
    slaMonitorHeading: 'Live SLA Monitor',
    approveReturnBtn: 'Approve Return',
    rejectReturnBtn: 'Reject Return',
    schedulePickupBtn: 'Schedule Pickup',
    inspectReturnBtn: 'Record Inspection',
  },
  hi: {
    heading: 'विवाद, वापसी और रद्दीकरण',
    subheading:
      'बाज़ार ऑर्डर विवादों, नाशवान उपज वापसी और नीति-आधारित ऑर्डर रद्दीकरण के लिए पारदर्शी व साक्ष्य-आधारित समाधान।',
    backHome: 'होम पर वापस जाएं',
    sandboxNotice:
      'सैंडबॉक्स रिफंड मोड सक्रिय (PAYMENT_LIVE_MODE_ENABLED=false) — सभी रिफंड केवल सैंडबॉक्स में सुरक्षित रूप से चलते हैं, कोई लाइव ₹ कटौती नहीं होती।',
    tabDisputes: 'मेरे विवाद',
    tabReturnsCancel: 'वापसी व रद्दीकरण',
    tabTransporter: 'ट्रांसपोर्टर पिकअप',
    tabAdmin: 'प्लेटफ़ॉर्म एडमिन',
    kpiTotalDisputes: 'कुल विवाद',
    kpiActiveDisputes: 'सक्रिय / खुले',
    kpiEscalated: 'एस्केलेटेड',
    kpiResolved: 'समाधान / बंद',
    raiseDisputeBtn: 'विवाद दर्ज करें',
    refreshBtn: 'रिफ्रेश',
    noDisputes: 'इस कार्यक्षेत्र में अभी कोई विवाद दर्ज नहीं है।',
    selectDisputePrompt: 'संदेश, साक्ष्य और समाधान विकल्प देखने के लिए सूची से किसी विवाद को चुनें।',
    orderIdLabel: 'मार्केटप्लेस ऑर्डर आईडी (UUID)',
    categoryLabel: 'विवाद श्रेणी',
    titleLabel: 'संक्षिप्त शीर्षक',
    descriptionLabel: 'विस्तृत विवरण',
    requestedResolutionLabel: 'अपेक्षित समाधान',
    requestedRefundLabel: 'अपेक्षित रिफंड (₹)',
    affectedQtyLabel: 'प्रभावित मात्रा',
    submitDisputeBtn: 'विवाद सबमिट करें',
    cancelBtn: 'रद्द करें',
    messageThreadHeading: 'संवाद इतिहास',
    evidenceLockerHeading: 'निजी साक्ष्य वॉल्ट (केवल प्रमाणित पहुंच)',
    uploadEvidenceBtn: 'साक्ष्य अपलोड करें',
    downloadEvidenceBtn: 'डाउनलोड',
    farmerResponseHeading: 'किसान प्रतिक्रिया विकल्प',
    buyerResponseHeading: 'खरीदार प्रतिक्रिया विकल्प',
    auditTrailHeading: 'अपरिवर्तनीय ऑडिट ट्रेल',
    returnRequestsHeading: 'उपज वापसी अनुरोध',
    requestReturnBtn: 'वापसी का अनुरोध करें',
    perishabilityPolicyBanner:
      'ताज़ी व शीघ्र नाशवान कृषि उपज के लिए स्वतः वापसी स्वीकृति बंद है। साक्ष्य और किसान या एडमिन की स्पष्ट स्वीकृति आवश्यक है।',
    orderCancellationHeading: 'ऑर्डर रद्दीकरण नीति इंजन',
    checkEligibilityBtn: 'पात्रता जांचें',
    executeCancelBtn: 'रद्दीकरण सबमिट करें',
    transporterHeading: 'नियुक्त वापसी पिकअप',
    transporterSubheading:
      'सीमित लॉजिस्टिक्स दृश्य — केवल पिकअप/ड्रॉप पता व वापसी POD। मूल डिलीवरी पुष्टि अपरिवर्तित रहती है।',
    noTransporterPickups: 'आपके ट्रांसपोर्टर प्रोफ़ाइल को अभी कोई वापसी पिकअप नहीं सौंपा गया है।',
    adminHeading: 'प्लेटफ़ॉर्म विवाद प्रशासन कंसोल',
    adminSubheading:
      'एस्केलेटेड विवादों, SLA निगरानी, तर्कसंगत निर्णयों और सैंडबॉक्स GC-10 रिफंड स्वीकृति हेतु प्रतिबंधित डेस्क।',
    adminRestrictedTitle: 'प्लेटफ़ॉर्म एडमिनिस्ट्रेटर अनुमति आवश्यक',
    adminRestrictedBody:
      'यह कंसोल केवल सत्यापित प्लेटफ़ॉर्म एडमिनिस्ट्रेटर के लिए प्रतिबंधित है।',
    slaMonitorHeading: 'लाइव SLA मॉनिटर',
    approveReturnBtn: 'वापसी स्वीकृत करें',
    rejectReturnBtn: 'वापसी अस्वीकार करें',
    schedulePickupBtn: 'पिकअप शेड्यूल करें',
    inspectReturnBtn: 'निरीक्षण दर्ज करें',
  },
  mr: {
    heading: 'तक्रारी, परतफेड व ऑर्डर रद्दीकरण',
    subheading:
      'बाजारपेठ ऑर्डर तक्रारी, नाशवंत शेतमाल परतावा आणि धोरणानुसार ऑर्डर रद्दीकरणासाठी पारदर्शक व पुरावा-आधारित निराकरण.',
    backHome: 'मुख्यपृष्ठावर जा',
    sandboxNotice:
      'सँडबॉक्स रिफंड मोड सुरू (PAYMENT_LIVE_MODE_ENABLED=false) — सर्व रिफंड फक्त सँडबॉक्समध्ये सुरक्षित चालतात, कोणतीही थेट ₹ कपात नाही.',
    tabDisputes: 'माझ्या तक्रारी',
    tabReturnsCancel: 'परतावा व रद्दीकरण',
    tabTransporter: 'ट्रान्सपोर्टर पिकअप',
    tabAdmin: 'प्लॅटफॉर्म ॲडमिन',
    kpiTotalDisputes: 'एकूण तक्रारी',
    kpiActiveDisputes: 'सक्रिय / उघड्या',
    kpiEscalated: 'एस्केलेटेड',
    kpiResolved: 'निकाली / बंद',
    raiseDisputeBtn: 'तक्रार नोंदवा',
    refreshBtn: 'रिफ्रेश',
    noDisputes: 'या कार्यक्षेत्रात अद्याप कोणतीही तक्रार नोंदवलेली नाही.',
    selectDisputePrompt: 'संदेश, पुरावे आणि कृती पाहण्यासाठी यादीतून एखादी तक्रार निवडा.',
    orderIdLabel: 'मार्केटप्लेस ऑर्डर आयडी (UUID)',
    categoryLabel: 'तक्रारीचा प्रकार',
    titleLabel: 'संक्षिप्त शीर्षक',
    descriptionLabel: 'सविस्तर वर्णन',
    requestedResolutionLabel: 'अपेक्षित निराकरण',
    requestedRefundLabel: 'अपेक्षित परतावा (₹)',
    affectedQtyLabel: 'प्रभावित प्रमाण',
    submitDisputeBtn: 'तक्रार सादर करा',
    cancelBtn: 'रद्द करा',
    messageThreadHeading: 'संवाद नोंद',
    evidenceLockerHeading: 'खाजगी पुरावा कक्ष (केवळ अधिकृत प्रवेश)',
    uploadEvidenceBtn: 'पुरावा अपलोड करा',
    downloadEvidenceBtn: 'डाउनलोड',
    farmerResponseHeading: 'शेतकरी प्रतिसाद पर्याय',
    buyerResponseHeading: 'खरेदीदार प्रतिसाद पर्याय',
    auditTrailHeading: 'अपरिवर्तनीय ऑडिट नोंद',
    returnRequestsHeading: 'शेतमाल परतावा विनंत्या',
    requestReturnBtn: 'परताव्याची विनंती करा',
    perishabilityPolicyBanner:
      'ताज्या व नाशवंत शेतमालासाठी स्वयंचलित परतावा मंजुरी बंद आहे. पुरावे व शेतकरी किंवा ॲडमिनची स्पष्ट मंजुरी आवश्यक आहे.',
    orderCancellationHeading: 'ऑर्डर रद्दीकरण धोरण प्रणाली',
    checkEligibilityBtn: 'पात्रता तपासा',
    executeCancelBtn: 'रद्दीकरण सादर करा',
    transporterHeading: 'नेमलेले परतावा पिकअप',
    transporterSubheading:
      'मर्यादित लॉजिस्टिक्स दृश्य — फक्त पिकअप/ड्रॉप पत्ता व परतावा POD. मूळ डिलिव्हरी पुष्टी सुरक्षित राहते.',
    noTransporterPickups: 'तुमच्या ट्रान्सपोर्टर प्रोफाइलला सध्या कोणताही परतावा पिकअप नेमलेला नाही.',
    adminHeading: 'प्लॅटफॉर्म तक्रार प्रशासन कक्ष',
    adminSubheading:
      'एस्केलेटेड तक्रारी, SLA निरीक्षण, सकारण निर्णय आणि सँडबॉक्स GC-10 रिफंड मंजुरीसाठी मर्यादित कक्ष.',
    adminRestrictedTitle: 'प्लॅटफॉर्म ॲडमिनिस्ट्रेटर प्रवेश आवश्यक',
    adminRestrictedBody:
      'हा कक्ष केवळ सत्यापित प्लॅटफॉर्म ॲडमिनिस्ट्रेटरसाठी मर्यादित आहे.',
    slaMonitorHeading: 'थेट SLA निरीक्षण',
    approveReturnBtn: 'परतावा मंजूर करा',
    rejectReturnBtn: 'परतावा नाकारा',
    schedulePickupBtn: 'पिकअप वेळापत्रक ठरवा',
    inspectReturnBtn: 'तपासणी नोंदवा',
  },
};

function formatInrFromPaise(paise: number | null | undefined): string {
  if (typeof paise !== 'number' || Number.isNaN(paise)) return '₹0.00';
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'RESOLVED':
    case 'CLOSED':
    case 'APPROVED':
    case 'RETURN_DELIVERED':
    case 'INSPECTED_ACCEPTED':
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'ESCALATED':
    case 'REJECTED':
    case 'INSPECTED_DISPUTED':
    case 'CRITICAL':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'UNDER_REVIEW':
    case 'AWAITING_FARMER_RESPONSE':
    case 'AWAITING_BUYER_RESPONSE':
    case 'REQUESTED':
    case 'PICKUP_SCHEDULED':
    case 'PICKED_UP':
    case 'IN_TRANSIT':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function labelize(code: string): string {
  return code
    .split('_')
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ');
}

export const DisputesReturnsSection: React.FC<DisputesReturnsSectionProps> = ({
  session,
  apiClient,
  locale,
  initialTab = 'DISPUTES',
  onBackToHome,
}) => {
  const t = COPY[locale] ?? COPY.en;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Disputes state
  const [disputes, setDisputes] = useState<DisputeSummaryDto[]>([]);
  const [selectedDisputeId, setSelectedDisputeId] = useState<string | null>(null);
  const [selectedDispute, setSelectedDispute] = useState<DisputeDetailDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [showCreateDispute, setShowCreateDispute] = useState(false);

  // Create Dispute form
  const [newDisputeOrderId, setNewDisputeOrderId] = useState('');
  const [newDisputeCategory, setNewDisputeCategory] =
    useState<DisputeCategory>('QUALITY_MISMATCH');
  const [newDisputeTitle, setNewDisputeTitle] = useState('');
  const [newDisputeDesc, setNewDisputeDesc] = useState('');
  const [newDisputeResolution, setNewDisputeResolution] =
    useState<CreateDisputeResolutionType>('PARTIAL_REFUND');
  const [newDisputeRefundInr, setNewDisputeRefundInr] = useState('');
  const [newDisputeAffectedQty, setNewDisputeAffectedQty] = useState('');

  // Farmer / Buyer response form
  const [farmerAction, setFarmerAction] = useState<
    'ACCEPT' | 'CONTEST' | 'PROPOSE_RESOLUTION'
  >('PROPOSE_RESOLUTION');
  const [farmerMessage, setFarmerMessage] = useState('');
  const [farmerProposedType, setFarmerProposedType] =
    useState<DisputeResolutionType>('PARTIAL_REFUND');
  const [farmerProposedRefundInr, setFarmerProposedRefundInr] = useState('');

  const [buyerAction, setBuyerAction] = useState<
    'REPLY' | 'ACCEPT_PROPOSAL' | 'REJECT_PROPOSAL' | 'ESCALATE'
  >('REPLY');
  const [buyerMessage, setBuyerMessage] = useState('');

  // Evidence upload form
  const [evidenceCaption, setEvidenceCaption] = useState('');
  const [evidenceUploading, setEvidenceUploading] = useState(false);

  // Returns & Cancellations state
  const [returnsList, setReturnsList] = useState<ReturnRequestDto[]>([]);
  const [showCreateReturn, setShowCreateReturn] = useState(false);
  const [returnOrderId, setReturnOrderId] = useState('');
  const [returnReasonCategory, setReturnReasonCategory] = useState('QUALITY_MISMATCH');
  const [returnReasonText, setReturnReasonText] = useState('');
  const [returnQty, setReturnQty] = useState('');
  const [returnPickupAddr, setReturnPickupAddr] = useState('');
  const [returnDecisionReasons, setReturnDecisionReasons] = useState<Record<string, string>>({});
  const [scheduleReturnId, setScheduleReturnId] = useState<string | null>(null);
  const [schedulePickupAddr, setSchedulePickupAddr] = useState('');
  const [scheduleDestAddr, setScheduleDestAddr] = useState('');
  const [scheduleTransporterId, setScheduleTransporterId] = useState('');
  const [inspectReturnId, setInspectReturnId] = useState<string | null>(null);
  const [inspectStatus, setInspectStatus] = useState<
    Exclude<ReturnInspectionStatus, 'PENDING'>
  >('PASSED_RESTOCK');
  const [inspectNotes, setInspectNotes] = useState('');
  const [inspectRefundInr, setInspectRefundInr] = useState('');

  // Order Cancellation Engine state
  const [cancelOrderId, setCancelOrderId] = useState('');
  const [cancelEligibility, setCancelEligibility] =
    useState<OrderCancellationEligibilityDto | null>(null);
  const [cancelScope, setCancelScope] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [cancelQty, setCancelQty] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  // Transporter Return Pickups state
  const [transporterPickups, setTransporterPickups] = useState<
    TransporterReturnPickupDto[]
  >([]);
  const [podReceiverName, setPodReceiverName] = useState('');
  const [podNotes, setPodNotes] = useState('');

  // Admin Console state
  const [adminRestricted, setAdminRestricted] = useState(false);
  const [adminQueue, setAdminQueue] = useState<AdminDisputeQueueState | null>(null);
  const [adminSla, setAdminSla] = useState<AdminDisputeSlaSummaryDto | null>(null);
  const [adminSelectedDispute, setAdminSelectedDispute] =
    useState<DisputeDetailDto | null>(null);
  const [adminStatusFilter, setAdminStatusFilter] = useState('');
  const [adminSeverityFilter, setAdminSeverityFilter] = useState('');
  const [adminDecisionType, setAdminDecisionType] = useState<'RESOLVE' | 'REJECT'>(
    'RESOLVE'
  );
  const [adminResolutionType, setAdminResolutionType] =
    useState<DisputeResolutionType>('PARTIAL_REFUND');
  const [adminApprovedRefundInr, setAdminApprovedRefundInr] = useState('');
  const [adminDecisionReason, setAdminDecisionReason] = useState('');
  const [adminExecuteRefundNow, setAdminExecuteRefundNow] = useState(true);
  const [adminInfoPrompt, setAdminInfoPrompt] = useState('');
  const [adminInfoTarget, setAdminInfoTarget] = useState<'BUYER' | 'FARMER'>('FARMER');

  const clearFeedback = () => {
    setBannerError(null);
    setBannerSuccess(null);
  };

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listMyDisputes(session, {
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
      });
      setDisputes([...res.disputes]);
      if (selectedDisputeId) {
        try {
          const detail = await apiClient.getDisputeDetail(session, selectedDisputeId);
          setSelectedDispute(detail);
        } catch {
          // ignore if filtered out
        }
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load disputes.');
    } finally {
      setLoading(false);
    }
  }, [apiClient, session, statusFilter, categoryFilter, selectedDisputeId]);

  const loadReturns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listMyReturns(session);
      setReturnsList([...res.returns]);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load return requests.');
    } finally {
      setLoading(false);
    }
  }, [apiClient, session]);

  const loadTransporterPickups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listTransporterReturnPickups(session);
      setTransporterPickups([...res.pickups]);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Failed to load transporter return pickups.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiClient, session]);

  const loadAdminConsole = useCallback(async () => {
    setLoading(true);
    setAdminRestricted(false);
    try {
      const queue = await apiClient.adminListDisputes(session, {
        status: adminStatusFilter || undefined,
        severity: adminSeverityFilter || undefined,
      });
      setAdminQueue(queue);
      setAdminSla(queue.slaSummary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin access denied.';
      if (msg.toLowerCase().includes('admin') || msg.includes('403') || msg.includes('forbidden')) {
        setAdminRestricted(true);
      } else {
        setBannerError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [apiClient, session, adminStatusFilter, adminSeverityFilter]);

  useEffect(() => {
    if (activeTab === 'DISPUTES') {
      void loadDisputes();
    } else if (activeTab === 'RETURNS_CANCELLATIONS') {
      void loadReturns();
    } else if (activeTab === 'TRANSPORTER_PICKUPS') {
      void loadTransporterPickups();
    } else if (activeTab === 'ADMIN_CONSOLE') {
      void loadAdminConsole();
    }
  }, [
    activeTab,
    loadDisputes,
    loadReturns,
    loadTransporterPickups,
    loadAdminConsole,
  ]);

  const openDisputeDetail = async (id: string) => {
    clearFeedback();
    setSelectedDisputeId(id);
    setLoading(true);
    try {
      const detail = await apiClient.getDisputeDetail(session, id);
      setSelectedDispute(detail);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load dispute details.');
    } finally {
      setLoading(false);
    }
  };

  const openAdminDisputeDetail = async (id: string) => {
    clearFeedback();
    setLoading(true);
    try {
      const detail = await apiClient.adminGetDisputeDetail(session, id);
      setAdminSelectedDispute(detail);
      setAdminApprovedRefundInr(
        detail.dispute.requestedRefundPaise
          ? String(detail.dispute.requestedRefundPaise / 100)
          : ''
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load admin case details.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!newDisputeOrderId.trim() || !newDisputeTitle.trim() || !newDisputeDesc.trim()) {
      setBannerError('Please provide Order ID, issue title, and description.');
      return;
    }
    setSubmitting(true);
    try {
      const refundPaise = newDisputeRefundInr
        ? Math.round(Number(newDisputeRefundInr) * 100)
        : undefined;
      const created = await apiClient.createDispute(session, {
        orderId: newDisputeOrderId.trim(),
        disputeCategory: newDisputeCategory,
        title: newDisputeTitle.trim(),
        description: newDisputeDesc.trim(),
        requestedResolutionType: newDisputeResolution,
        requestedRefundPaise:
          refundPaise && refundPaise > 0 ? refundPaise : undefined,
        affectedQuantity: newDisputeAffectedQty
          ? Number(newDisputeAffectedQty)
          : undefined,
      });
      setShowCreateDispute(false);
      setNewDisputeTitle('');
      setNewDisputeDesc('');
      setNewDisputeRefundInr('');
      setNewDisputeAffectedQty('');
      setSelectedDisputeId(created.dispute.id);
      setSelectedDispute(created);
      setBannerSuccess(`Dispute ${created.dispute.disputeCode} submitted and farmer notified.`);
      await loadDisputes();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not create dispute.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFarmerResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispute) return;
    clearFeedback();
    if (!farmerMessage.trim()) {
      setBannerError('Please enter a response explanation.');
      return;
    }
    setSubmitting(true);
    try {
      const proposedPaise = farmerProposedRefundInr
        ? Math.round(Number(farmerProposedRefundInr) * 100)
        : undefined;
      const updated = await apiClient.farmerRespondDispute(
        session,
        selectedDispute.dispute.id,
        {
          action: farmerAction,
          message: farmerMessage.trim(),
          proposedResolutionType:
            farmerAction === 'PROPOSE_RESOLUTION' ? farmerProposedType : undefined,
          proposedRefundPaise:
            farmerAction === 'PROPOSE_RESOLUTION' && proposedPaise
              ? proposedPaise
              : undefined,
        }
      );
      setSelectedDispute(updated);
      setFarmerMessage('');
      setBannerSuccess(`Farmer response recorded (${updated.dispute.disputeStatus}).`);
      await loadDisputes();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Farmer response failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBuyerResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDispute) return;
    clearFeedback();
    if (!buyerMessage.trim()) {
      setBannerError('Please enter a message or escalation reason.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await apiClient.buyerRespondDispute(
        session,
        selectedDispute.dispute.id,
        {
          action: buyerAction,
          message: buyerMessage.trim(),
          escalationReason: buyerAction === 'ESCALATE' ? buyerMessage.trim() : undefined,
        }
      );
      setSelectedDispute(updated);
      setBuyerMessage('');
      setBannerSuccess(`Buyer update recorded (${updated.dispute.disputeStatus}).`);
      await loadDisputes();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Buyer action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEvidenceFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (!selectedDispute) return;
    const file = e.target.files?.[0];
    if (!file) return;
    clearFeedback();
    setEvidenceUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });
      await apiClient.uploadDisputeEvidence(session, selectedDispute.dispute.id, {
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        contentBase64: base64,
        evidencePurpose:
          selectedDispute.dispute.farmerTenantId === session.tenantId
            ? 'FARMER_RESPONSE'
            : 'DISPUTE_CLAIM',
        caption: evidenceCaption.trim() || file.name,
      });
      setEvidenceCaption('');
      const refreshed = await apiClient.getDisputeDetail(session, selectedDispute.dispute.id);
      setSelectedDispute(refreshed);
      setBannerSuccess(`Evidence "${file.name}" securely stored in private vault.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Evidence upload failed.');
    } finally {
      setEvidenceUploading(false);
      e.target.value = '';
    }
  };

  const handleDownloadEvidence = async (ev: DisputeEvidenceDto) => {
    clearFeedback();
    try {
      const resp = await fetch(ev.downloadPath, {
        headers: {
          Authorization: `Bearer ${session.sessionToken ?? ''}`,
          'x-tenant-id': session.tenantId,
          'x-user-id': session.userId,
        },
      });
      if (!resp.ok) {
        throw new Error(`Evidence download denied (HTTP ${resp.status}).`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = ev.originalFileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to download evidence.');
    }
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!returnOrderId.trim() || !returnReasonText.trim()) {
      setBannerError('Please provide Order ID and return reason.');
      return;
    }
    const parsedQty = returnQty ? Number(returnQty) : 1;
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setBannerError('Please provide a positive return quantity.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await apiClient.createReturnRequest(session, {
        orderId: returnOrderId.trim(),
        returnedQuantity: parsedQty,
        reasonText: `${labelize(returnReasonCategory)}: ${returnReasonText.trim()}`,
        pickupAddressLabel: returnPickupAddr.trim() || undefined,
      });
      setShowCreateReturn(false);
      setReturnReasonText('');
      setReturnQty('');
      setReturnPickupAddr('');
      setBannerSuccess(
        `Return ${created.returnCode} submitted (${created.perishabilityTier}${
          created.autoApprovalBlocked ? ' — auto-approval disabled' : ''
        }).`
      );
      await loadReturns();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not submit return request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecideReturn = async (
    returnId: string,
    decision: 'APPROVE' | 'REJECT'
  ) => {
    clearFeedback();
    const reason = (returnDecisionReasons[returnId] ?? '').trim();
    if (!reason) {
      setBannerError('Please enter a mandatory decision reason before approving or rejecting.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await apiClient.decideReturnRequest(session, returnId, {
        decision,
        decisionReason: reason,
      });
      setBannerSuccess(`Return ${updated.returnCode} marked ${updated.returnStatus}.`);
      await loadReturns();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Return decision failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleScheduleReturnPickup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleReturnId) return;
    clearFeedback();
    if (!schedulePickupAddr.trim() || !scheduleDestAddr.trim()) {
      setBannerError('Pickup address and return destination are required.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await apiClient.scheduleReturnPickup(
        session,
        scheduleReturnId,
        {
          pickupAddressLabel: schedulePickupAddr.trim(),
          returnDestinationLabel: scheduleDestAddr.trim(),
          transporterProfileId: scheduleTransporterId.trim() || undefined,
          scheduledPickupAt: new Date(Date.now() + 3600_000).toISOString(),
        }
      );
      setScheduleReturnId(null);
      setBannerSuccess(`Return pickup scheduled for ${updated.returnCode}.`);
      await loadReturns();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to schedule return pickup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectReturnId) return;
    clearFeedback();
    setSubmitting(true);
    try {
      const refundPaise = inspectRefundInr
        ? Math.round(Number(inspectRefundInr) * 100)
        : undefined;
      const dispositionMap: Record<
        Exclude<ReturnInspectionStatus, 'PENDING'>,
        ReturnDispositionAction
      > = {
        PASSED_RESTOCK: 'RESTOCK_LOT',
        PASSED_DISPOSE: 'COMPOST_OR_DISPOSE',
        PARTIAL_DAMAGE: 'SECONDARY_PROCESSING',
        REJECTED_AT_INSPECTION: 'RETURN_TO_BUYER',
      };
      const updated = await apiClient.inspectReturnedProduce(
        session,
        inspectReturnId,
        {
          inspectionStatus: inspectStatus,
          dispositionAction: dispositionMap[inspectStatus],
          inspectionNotes: inspectNotes.trim() || 'Inspected at farm gate.',
          triggerRefundExecution: Boolean(refundPaise && refundPaise > 0),
          approvedRefundPaise:
            refundPaise && refundPaise > 0 ? refundPaise : undefined,
        }
      );
      setInspectReturnId(null);
      setInspectNotes('');
      setInspectRefundInr('');
      setBannerSuccess(
        `Inspection recorded for ${updated.returnCode} (${updated.returnStatus}).`
      );
      await loadReturns();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Inspection update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckCancelEligibility = async () => {
    clearFeedback();
    if (!cancelOrderId.trim()) {
      setBannerError('Enter a Marketplace Order ID to check cancellation eligibility.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.getOrderCancellationEligibility(
        session,
        cancelOrderId.trim()
      );
      setCancelEligibility(res);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Could not fetch cancellation eligibility.'
      );
      setCancelEligibility(null);
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteCancellation = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!cancelOrderId.trim() || !cancelReason.trim()) {
      setBannerError('Provide Order ID and cancellation reason.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.executePolicyOrderCancellation(
        session,
        cancelOrderId.trim(),
        {
          cancellationScope: cancelScope,
          cancelledQuantity:
            cancelScope === 'PARTIAL' && cancelQty ? Number(cancelQty) : undefined,
          reason: cancelReason.trim(),
        }
      );
      const reqStatus = String(res.requestStatus ?? 'SUBMITTED');
      const ordStatus = String(res.orderStatus ?? 'UPDATED');
      setBannerSuccess(
        `Cancellation request ${reqStatus} (Order status: ${ordStatus}).`
      );
      setCancelReason('');
      await handleCheckCancelEligibility();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Cancellation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransporterStatusUpdate = async (
    returnId: string,
    status: 'PICKED_UP' | 'IN_TRANSIT' | 'RETURN_DELIVERED'
  ) => {
    clearFeedback();
    setSubmitting(true);
    try {
      const updated = await apiClient.updateReturnLogistics(session, returnId, {
        status,
        remarks: podNotes.trim() || `Updated to ${status} by transporter`,
        returnPodReference:
          status === 'RETURN_DELIVERED'
            ? podReceiverName.trim() || 'Farm Gate Receiver'
            : undefined,
      });
      setBannerSuccess(`Return ${updated.returnCode} updated to ${updated.returnStatus}.`);
      await loadTransporterPickups();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Logistics update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminRequestInfo = async () => {
    if (!adminSelectedDispute || !adminInfoPrompt.trim()) return;
    clearFeedback();
    setSubmitting(true);
    try {
      const updated = await apiClient.adminRequestDisputeInfo(
        session,
        adminSelectedDispute.dispute.id,
        {
          targetParty: adminInfoTarget,
          message: adminInfoPrompt.trim(),
        }
      );
      setAdminSelectedDispute(updated);
      setAdminInfoPrompt('');
      setBannerSuccess(`Information request sent to ${adminInfoTarget}.`);
      await loadAdminConsole();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Admin request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminDecide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSelectedDispute) return;
    clearFeedback();
    if (!adminDecisionReason.trim()) {
      setBannerError('A mandatory written decision rationale is required.');
      return;
    }
    setSubmitting(true);
    try {
      const refundPaise = adminApprovedRefundInr
        ? Math.round(Number(adminApprovedRefundInr) * 100)
        : 0;
      const updated = await apiClient.adminDecideDispute(
        session,
        adminSelectedDispute.dispute.id,
        {
          decision: adminDecisionType,
          resolutionType:
            adminDecisionType === 'REJECT'
              ? 'NO_REFUND_REJECTED'
              : adminResolutionType,
          approvedRefundPaise: adminDecisionType === 'REJECT' ? 0 : refundPaise,
          decisionNotes: adminDecisionReason.trim(),
          executeRefundImmediately:
            adminDecisionType === 'RESOLVE' &&
            refundPaise > 0 &&
            adminExecuteRefundNow,
        }
      );
      setAdminSelectedDispute(updated);
      setAdminDecisionReason('');
      setBannerSuccess(
        `Admin decision recorded (${updated.dispute.disputeStatus}). ${
          updated.refundSummary.linkedRefundStatus
            ? `GC-10 Refund: ${updated.refundSummary.linkedRefundStatus}`
            : ''
        }`
      );
      await loadAdminConsole();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Admin decision failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminClose = async () => {
    if (!adminSelectedDispute) return;
    clearFeedback();
    setSubmitting(true);
    try {
      const updated = await apiClient.adminCloseDispute(
        session,
        adminSelectedDispute.dispute.id,
        {
          closingNotes: 'Dispute closed after verified resolution.',
        }
      );
      setAdminSelectedDispute(updated);
      setBannerSuccess(`Dispute ${updated.dispute.disputeCode} closed.`);
      await loadAdminConsole();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Close dispute failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const kpis = useMemo(() => {
    const total = disputes.length;
    const escalated = disputes.filter((d) => d.disputeStatus === 'ESCALATED').length;
    const resolved = disputes.filter(
      (d) =>
        d.disputeStatus === 'RESOLVED' ||
        d.disputeStatus === 'CLOSED' ||
        d.disputeStatus === 'REJECTED'
    ).length;
    const active = total - resolved;
    return { total, active, escalated, resolved };
  }, [disputes]);

  const isSelectedDisputeFarmer =
    selectedDispute?.dispute.farmerTenantId === session.tenantId;
  const isSelectedDisputeBuyer =
    selectedDispute?.dispute.buyerTenantId === session.tenantId;

  return (
    <section
      data-testid="gc18-disputes-returns-section"
      className="mx-auto max-w-7xl space-y-6 pb-16"
    >
      {/* Top Header & Navigation */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.backHome}
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <Scale className="h-6 w-6 text-emerald-800" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {t.heading}
            </h1>
          </div>
          <p className="max-w-3xl text-sm text-slate-600">{t.subheading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'DISPUTES') void loadDisputes();
              else if (activeTab === 'RETURNS_CANCELLATIONS') void loadReturns();
              else if (activeTab === 'TRANSPORTER_PICKUPS') void loadTransporterPickups();
              else void loadAdminConsole();
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t.refreshBtn}
          </button>
          {activeTab === 'DISPUTES' && (
            <button
              type="button"
              data-testid="gc18-open-create-dispute"
              onClick={() => {
                clearFeedback();
                setShowCreateDispute((v) => !v);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              <Plus className="h-4 w-4" />
              {t.raiseDisputeBtn}
            </button>
          )}
        </div>
      </div>

      {/* Sandbox Safety Notice */}
      <div
        data-testid="gc18-sandbox-banner"
        className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950"
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <span>{t.sandboxNotice}</span>
      </div>

      {/* Feedback Banners */}
      {bannerError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <div className="flex items-start gap-2">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <span>{bannerError}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            ×
          </button>
        </div>
      )}
      {bannerSuccess && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>{bannerSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerSuccess(null)}
            className="text-xs font-semibold text-emerald-800 hover:underline"
          >
            ×
          </button>
        </div>
      )}

      {/* Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Disputes and Returns Workspace Tabs"
        className="flex flex-wrap gap-1 border-b border-slate-200"
      >
        {(
          [
            { id: 'DISPUTES', label: t.tabDisputes, icon: Scale },
            { id: 'RETURNS_CANCELLATIONS', label: t.tabReturnsCancel, icon: PackageX },
            { id: 'TRANSPORTER_PICKUPS', label: t.tabTransporter, icon: Truck },
            { id: 'ADMIN_CONSOLE', label: t.tabAdmin, icon: ShieldAlert },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              data-testid={`gc18-tab-${tab.id.toLowerCase()}`}
              onClick={() => {
                clearFeedback();
                setActiveTab(tab.id);
              }}
              className={`inline-flex min-h-[42px] items-center gap-2 border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
                isActive
                  ? 'border-emerald-800 text-emerald-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: MY DISPUTES (BUYER & FARMER)
         ===================================================================== */}
      {activeTab === 'DISPUTES' && (
        <div className="space-y-6">
          {/* Unboxed Tabular KPI Strip */}
          <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 md:grid-cols-4">
            <div>
              <div className="text-xs font-medium text-slate-500">
                {t.kpiTotalDisputes}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {kpis.total}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">
                {t.kpiActiveDisputes}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-800">
                {kpis.active}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">
                {t.kpiEscalated}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-rose-700">
                {kpis.escalated}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">
                {t.kpiResolved}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">
                {kpis.resolved}
              </div>
            </div>
          </div>

          {/* Raise Dispute Form */}
          {showCreateDispute && (
            <form
              onSubmit={handleCreateDispute}
              data-testid="gc18-create-dispute-form"
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  {t.raiseDisputeBtn}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCreateDispute(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  {t.cancelBtn}
                </button>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.orderIdLabel}</span>
                  <input
                    type="text"
                    required
                    value={newDisputeOrderId}
                    onChange={(e) => setNewDisputeOrderId(e.target.value)}
                    placeholder="0195..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.categoryLabel}</span>
                  <select
                    value={newDisputeCategory}
                    onChange={(e) =>
                      setNewDisputeCategory(e.target.value as DisputeCategory)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
                  >
                    {DISPUTE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {labelize(cat)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.titleLabel}</span>
                  <input
                    type="text"
                    required
                    value={newDisputeTitle}
                    onChange={(e) => setNewDisputeTitle(e.target.value)}
                    placeholder="e.g., Grade-A tomatoes arrived bruised"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.requestedResolutionLabel}</span>
                  <select
                    value={newDisputeResolution}
                    onChange={(e) =>
                      setNewDisputeResolution(
                        e.target.value as CreateDisputeResolutionType
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
                  >
                    {CREATE_DISPUTE_RESOLUTION_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {labelize(rt)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.requestedRefundLabel}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newDisputeRefundInr}
                    onChange={(e) => setNewDisputeRefundInr(e.target.value)}
                    placeholder="500.00"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold text-slate-700">
                  <span>{t.affectedQtyLabel}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={newDisputeAffectedQty}
                    onChange={(e) => setNewDisputeAffectedQty(e.target.value)}
                    placeholder="10"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs font-semibold text-slate-700">
                <span>{t.descriptionLabel}</span>
                <textarea
                  rows={3}
                  required
                  value={newDisputeDesc}
                  onChange={(e) => setNewDisputeDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateDispute(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {t.submitDisputeBtn}
                </button>
              </div>
            </form>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Filter className="h-3.5 w-3.5" />
              Filters:
            </div>
            <select
              aria-label="Filter disputes by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="">All Statuses</option>
              <option value="AWAITING_FARMER_RESPONSE">Awaiting Farmer</option>
              <option value="AWAITING_BUYER_RESPONSE">Awaiting Buyer</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="ESCALATED">Escalated</option>
              <option value="RESOLVED">Resolved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CLOSED">Closed</option>
            </select>
            <select
              aria-label="Filter disputes by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="">All Categories</option>
              {DISPUTE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {labelize(cat)}
                </option>
              ))}
            </select>
          </div>

          {/* Two-Column Split: List + Case Detail */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* List Pane */}
            <div className="space-y-2.5 lg:col-span-5">
              {disputes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  {t.noDisputes}
                </div>
              ) : (
                disputes.map((d) => {
                  const selected = d.id === selectedDisputeId;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => void openDisputeDetail(d.id)}
                      className={`w-full rounded-xl border p-4 text-left transition-colors ${
                        selected
                          ? 'border-emerald-700 bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {d.disputeCode}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                            d.disputeStatus
                          )}`}
                        >
                          {labelize(d.disputeStatus)}
                        </span>
                      </div>
                      <div className="mt-1.5 text-sm font-semibold text-slate-900 line-clamp-1">
                        {d.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span>{d.cropName}</span>
                        <span>•</span>
                        <span>{labelize(d.disputeCategory)}</span>
                        <span>•</span>
                        <span className="font-medium text-slate-800 tabular-nums">
                          {formatInrFromPaise(d.requestedRefundPaise)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Order: {d.orderReference}</span>
                        <span>{formatDateTime(d.createdAt)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Detail Pane */}
            <div className="lg:col-span-7">
              {!selectedDispute ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  {t.selectDisputePrompt}
                </div>
              ) : (
                <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
                  {/* Case Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-900">
                          {selectedDispute.dispute.disputeCode}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                            selectedDispute.dispute.disputeStatus
                          )}`}
                        >
                          {labelize(selectedDispute.dispute.disputeStatus)}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {selectedDispute.dispute.severity}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-lg font-bold text-slate-900">
                        {selectedDispute.dispute.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        Order {selectedDispute.dispute.orderReference} • {selectedDispute.dispute.cropName} • Buyer:{' '}
                        {selectedDispute.dispute.buyerDisplayName} • Farmer:{' '}
                        {selectedDispute.dispute.farmerDisplayName}
                      </p>
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <div className="text-slate-500">Requested Refund</div>
                      <div className="text-base font-bold text-slate-900">
                        {formatInrFromPaise(selectedDispute.dispute.requestedRefundPaise)}
                      </div>
                      {(selectedDispute.dispute.approvedRefundPaise ?? 0) > 0 && (
                        <div className="mt-0.5 font-semibold text-emerald-800">
                          Approved:{' '}
                          {formatInrFromPaise(selectedDispute.dispute.approvedRefundPaise)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Description & Linked GC-10 Refund Banner */}
                  <p className="text-sm text-slate-700 whitespace-pre-wrap">
                    {selectedDispute.dispute.description}
                  </p>

                  {(selectedDispute.dispute.linkedRefundRequestId ||
                    selectedDispute.refundSummary.linkedRefundStatus) && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                      <div className="font-semibold">
                        Linked GC-10 Refund ({selectedDispute.refundSummary.linkedRefundStatus ?? 'PENDING'}) —{' '}
                        {formatInrFromPaise(
                          selectedDispute.dispute.approvedRefundPaise ??
                            selectedDispute.refundSummary.totalRefundedPaise
                        )}
                      </div>
                      <div className="mt-0.5 text-emerald-800">
                        Mode:{' '}
                        {selectedDispute.refundSummary.sandboxModeEnforced
                          ? 'Sandbox (no real INR transfer)'
                          : 'Live'}{' '}
                        • Refund Ref:{' '}
                        <span className="font-mono">
                          {selectedDispute.refundSummary.linkedRefundReference ??
                            selectedDispute.dispute.linkedRefundRequestId ??
                            '—'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Message Thread */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t.messageThreadHeading} ({selectedDispute.messages.length})
                    </h4>
                    <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      {selectedDispute.messages.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-slate-500">
                            <span className="font-semibold text-slate-800">
                              {m.senderDisplayName} ({m.senderRole})
                            </span>
                            <span>{formatDateTime(m.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-slate-700">{m.messageText}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Private Evidence Locker */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t.evidenceLockerHeading} ({selectedDispute.evidence.length})
                    </h4>
                    <div className="space-y-2">
                      {selectedDispute.evidence.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-slate-500" />
                            <div>
                              <div className="font-semibold text-slate-800">
                                {ev.originalFileName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {ev.evidencePurpose} • {Math.max(1, Math.round(ev.fileSizeBytes / 1024))} KB •{' '}
                                {ev.uploadedByRole}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDownloadEvidence(ev)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {t.downloadEvidenceBtn}
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={evidenceCaption}
                        onChange={(e) => setEvidenceCaption(e.target.value)}
                        placeholder="Evidence caption (optional)"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100">
                        <Upload className="h-3.5 w-3.5" />
                        {evidenceUploading ? 'Uploading...' : t.uploadEvidenceBtn}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf"
                          className="hidden"
                          onChange={(e) => void handleEvidenceFileUpload(e)}
                          disabled={evidenceUploading}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Role-Specific Action Panels */}
                  {isSelectedDisputeFarmer &&
                    !['RESOLVED', 'REJECTED', 'CLOSED'].includes(
                      selectedDispute.dispute.disputeStatus
                    ) && (
                      <form
                        onSubmit={handleFarmerResponse}
                        className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                      >
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          {t.farmerResponseHeading}
                        </h4>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <select
                            value={farmerAction}
                            onChange={(e) =>
                              setFarmerAction(
                                e.target.value as
                                  | 'ACCEPT'
                                  | 'CONTEST'
                                  | 'PROPOSE_RESOLUTION'
                              )
                            }
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          >
                            <option value="PROPOSE_RESOLUTION">
                              Propose Partial / Full Resolution
                            </option>
                            <option value="ACCEPT">Accept Buyer Claim</option>
                            <option value="CONTEST">Contest Claim with Evidence</option>
                          </select>
                          {farmerAction === 'PROPOSE_RESOLUTION' && (
                            <select
                              value={farmerProposedType}
                              onChange={(e) =>
                                setFarmerProposedType(
                                  e.target.value as DisputeResolutionType
                                )
                              }
                              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                            >
                              {RESOLUTION_TYPES.map((rt) => (
                                <option key={rt} value={rt}>
                                  {labelize(rt)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        {farmerAction === 'PROPOSE_RESOLUTION' && (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={farmerProposedRefundInr}
                            onChange={(e) => setFarmerProposedRefundInr(e.target.value)}
                            placeholder="Proposed refund amount (INR)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                          />
                        )}
                        <textarea
                          rows={2}
                          required
                          value={farmerMessage}
                          onChange={(e) => setFarmerMessage(e.target.value)}
                          placeholder="Write your response or settlement terms..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Submit Farmer Response
                        </button>
                      </form>
                    )}

                  {isSelectedDisputeBuyer &&
                    !['RESOLVED', 'REJECTED', 'CLOSED'].includes(
                      selectedDispute.dispute.disputeStatus
                    ) && (
                      <form
                        onSubmit={handleBuyerResponse}
                        className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
                      >
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          {t.buyerResponseHeading}
                        </h4>
                        <select
                          value={buyerAction}
                          onChange={(e) =>
                            setBuyerAction(
                              e.target.value as
                                | 'REPLY'
                                | 'ACCEPT_PROPOSAL'
                                | 'REJECT_PROPOSAL'
                                | 'ESCALATE'
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="REPLY">Send Reply</option>
                          <option value="ACCEPT_PROPOSAL">
                            Accept Farmer Proposal & Trigger Refund
                          </option>
                          <option value="REJECT_PROPOSAL">Reject Farmer Proposal</option>
                          <option value="ESCALATE">Escalate to Platform Admin</option>
                        </select>
                        <textarea
                          rows={2}
                          required
                          value={buyerMessage}
                          onChange={(e) => setBuyerMessage(e.target.value)}
                          placeholder="Enter message, acceptance note, or escalation reason..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Submit Buyer Action
                        </button>
                      </form>
                    )}

                  {/* Audit Trail */}
                  <div className="space-y-2 border-t border-slate-200 pt-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t.auditTrailHeading} ({selectedDispute.events.length})
                    </h4>
                    <div className="space-y-1.5">
                      {selectedDispute.events.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                        >
                          <span>
                            <span className="font-semibold text-slate-800">
                              {labelize(ev.eventType)}
                            </span>{' '}
                            ({ev.fromStatus ?? 'NEW'} → {ev.toStatus}) by{' '}
                            {ev.actorDisplayName}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTime(ev.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: RETURNS & ORDER CANCELLATION POLICY ENGINE
         ===================================================================== */}
      {activeTab === 'RETURNS_CANCELLATIONS' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left 7 cols: Produce Return Requests */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {t.returnRequestsHeading}
              </h2>
              <button
                type="button"
                data-testid="gc18-open-create-return"
                onClick={() => setShowCreateReturn((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.requestReturnBtn}
              </button>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
              <AlertTriangle className="mr-1.5 inline h-4 w-4 text-amber-700" />
              {t.perishabilityPolicyBanner}
            </div>

            {showCreateReturn && (
              <form
                onSubmit={handleCreateReturn}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={returnOrderId}
                    onChange={(e) => setReturnOrderId(e.target.value)}
                    placeholder="Marketplace Order ID (UUID)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
                    value={returnReasonCategory}
                    onChange={(e) => setReturnReasonCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="QUALITY_MISMATCH">Quality Mismatch</option>
                    <option value="SPOILAGE_OR_DAMAGE">Spoilage / Damage</option>
                    <option value="WRONG_PRODUCT">Wrong Product</option>
                    <option value="PACKAGING_DAMAGE">Packaging Damage</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={returnQty}
                    onChange={(e) => setReturnQty(e.target.value)}
                    placeholder="Return Quantity (optional for full)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={returnPickupAddr}
                    onChange={(e) => setReturnPickupAddr(e.target.value)}
                    placeholder="Buyer pickup address"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={returnReasonText}
                  onChange={(e) => setReturnReasonText(e.target.value)}
                  placeholder="Describe why return is requested..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateReturn(false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    Submit Return Request
                  </button>
                </div>
              </form>
            )}

            {returnsList.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No return requests recorded yet.
              </div>
            ) : (
              <div className="space-y-3">
                {returnsList.map((ret) => {
                  const isFarmer = ret.farmerTenantId === session.tenantId;
                  return (
                    <div
                      key={ret.id}
                      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {ret.returnCode}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                              ret.returnStatus
                            )}`}
                          >
                            {labelize(ret.returnStatus)}
                          </span>
                          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            {labelize(ret.perishabilityTier)}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          Order {ret.orderReference}
                        </span>
                      </div>

                      <div className="text-xs text-slate-700">
                        <span className="font-semibold">{ret.cropName}</span> —{' '}
                        {ret.returnedQuantity} {ret.unit} ({ret.returnScope}) •{' '}
                        {ret.reasonText}
                      </div>

                      {ret.autoApprovalBlocked && (
                        <div className="text-[11px] font-medium text-amber-800">
                          Perishable Policy: Auto-approval blocked — manual farmer/admin decision required.
                        </div>
                      )}

                      {isFarmer && ret.returnStatus === 'REQUESTED' && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
                          <input
                            type="text"
                            value={returnDecisionReasons[ret.id] ?? ''}
                            onChange={(e) =>
                              setReturnDecisionReasons((prev) => ({
                                ...prev,
                                [ret.id]: e.target.value,
                              }))
                            }
                            placeholder="Mandatory approval/rejection reason"
                            className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleDecideReturn(ret.id, 'APPROVE')}
                            className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            {t.approveReturnBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecideReturn(ret.id, 'REJECT')}
                            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            {t.rejectReturnBtn}
                          </button>
                        </div>
                      )}

                      {ret.returnStatus === 'APPROVED' && (
                        <div className="border-t border-slate-100 pt-2">
                          {scheduleReturnId === ret.id ? (
                            <form
                              onSubmit={handleScheduleReturnPickup}
                              className="space-y-2"
                            >
                              <input
                                type="text"
                                required
                                value={schedulePickupAddr}
                                onChange={(e) => setSchedulePickupAddr(e.target.value)}
                                placeholder="Buyer pickup address"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                required
                                value={scheduleDestAddr}
                                onChange={(e) => setScheduleDestAddr(e.target.value)}
                                placeholder="Farm return destination address"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                value={scheduleTransporterId}
                                onChange={(e) =>
                                  setScheduleTransporterId(e.target.value)
                                }
                                placeholder="Optional GC-11 Transporter Profile UUID"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                                >
                                  Confirm Schedule
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setScheduleReturnId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                                >
                                  {t.cancelBtn}
                                </button>
                              </div>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setScheduleReturnId(ret.id);
                                setSchedulePickupAddr(ret.pickupAddressLabel ?? '');
                                setScheduleDestAddr(
                                  ret.returnDestinationLabel ?? ''
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                            >
                              <Truck className="h-3.5 w-3.5" />
                              {t.schedulePickupBtn}
                            </button>
                          )}
                        </div>
                      )}

                      {isFarmer && ret.returnStatus === 'RETURN_DELIVERED' && (
                        <div className="border-t border-slate-100 pt-2">
                          {inspectReturnId === ret.id ? (
                            <form onSubmit={handleInspectReturn} className="space-y-2">
                              <select
                                value={inspectStatus}
                                onChange={(e) =>
                                  setInspectStatus(
                                    e.target.value as Exclude<
                                      ReturnInspectionStatus,
                                      'PENDING'
                                    >
                                  )
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                              >
                                <option value="PASSED_RESTOCK">
                                  Passed — Restock Produce
                                </option>
                                <option value="PASSED_DISPOSE">
                                  Damaged — Compost / Safe Disposal
                                </option>
                                <option value="PARTIAL_DAMAGE">
                                  Partial Damage — Secondary Processing
                                </option>
                                <option value="REJECTED_AT_INSPECTION">
                                  Rejected at Inspection
                                </option>
                              </select>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={inspectRefundInr}
                                onChange={(e) => setInspectRefundInr(e.target.value)}
                                placeholder="Approved sandbox refund (INR)"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                value={inspectNotes}
                                onChange={(e) => setInspectNotes(e.target.value)}
                                placeholder="Inspection notes"
                                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                                >
                                  Save Inspection
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInspectReturnId(null)}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                                >
                                  {t.cancelBtn}
                                </button>
                              </div>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setInspectReturnId(ret.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              {t.inspectReturnBtn}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right 5 cols: Order Cancellation Policy Engine */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                {t.orderCancellationHeading}
              </h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={cancelOrderId}
                  onChange={(e) => setCancelOrderId(e.target.value)}
                  placeholder="Marketplace Order ID (UUID)"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleCheckCancelEligibility()}
                  className="rounded-lg border border-emerald-800 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  {t.checkEligibilityBtn}
                </button>
              </div>

              {cancelEligibility && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">
                      {cancelEligibility.orderReference}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                        cancelEligibility.orderStatus
                      )}`}
                    >
                      {cancelEligibility.orderStatus}
                    </span>
                  </div>
                  <div className="text-slate-700">
                    Policy Stage:{' '}
                    <span className="font-semibold">
                      {labelize(cancelEligibility.stageCategory)}
                    </span>
                    {cancelEligibility.shipmentStatus
                      ? ` • Shipment: ${cancelEligibility.shipmentStatus}`
                      : ''}
                  </div>
                  <p className="text-slate-600">
                    {cancelEligibility.policyExplanation}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-semibold">
                    <span
                      className={
                        cancelEligibility.directCancellationAllowed
                          ? 'text-emerald-800'
                          : 'text-slate-500'
                      }
                    >
                      Direct Cancel: {cancelEligibility.directCancellationAllowed ? 'Yes' : 'No'}
                    </span>
                    <span>•</span>
                    <span
                      className={
                        cancelEligibility.partialCancellationAllowed
                          ? 'text-emerald-800'
                          : 'text-slate-500'
                      }
                    >
                      Partial Cancel: {cancelEligibility.partialCancellationAllowed ? 'Yes' : 'No'}
                    </span>
                    <span>•</span>
                    <span
                      className={
                        cancelEligibility.disputeOrReturnRequired
                          ? 'text-rose-700'
                          : 'text-slate-500'
                      }
                    >
                      Dispute/Return Required:{' '}
                      {cancelEligibility.disputeOrReturnRequired ? 'Yes' : 'No'}
                    </span>
                  </div>
                </div>
              )}

              <form onSubmit={handleExecuteCancellation} className="space-y-3 pt-1">
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={cancelScope}
                    onChange={(e) =>
                      setCancelScope(e.target.value as 'FULL' | 'PARTIAL')
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="FULL">Full Cancellation</option>
                    <option value="PARTIAL">Pre-Dispatch Partial Cancellation</option>
                  </select>
                  {cancelScope === 'PARTIAL' && (
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={cancelQty}
                      onChange={(e) => setCancelQty(e.target.value)}
                      placeholder="Quantity to cancel"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  )}
                </div>
                <textarea
                  rows={2}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Cancellation reason..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {t.executeCancelBtn}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: TRANSPORTER RETURN PICKUPS (MINIMAL DATA SCOPING)
         ===================================================================== */}
      {activeTab === 'TRANSPORTER_PICKUPS' && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t.transporterHeading}
            </h2>
            <p className="text-xs text-slate-600">{t.transporterSubheading}</p>
          </div>

          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
            <input
              type="text"
              value={podReceiverName}
              onChange={(e) => setPodReceiverName(e.target.value)}
              placeholder="Return POD Receiver Name (for Return Delivery)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={podNotes}
              onChange={(e) => setPodNotes(e.target.value)}
              placeholder="Logistics / Return POD notes"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          {transporterPickups.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              {t.noTransporterPickups}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {transporterPickups.map((p) => (
                <div
                  key={p.returnId}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {p.returnCode}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                        p.returnStatus
                      )}`}
                    >
                      {labelize(p.returnStatus)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 space-y-1">
                    <div>
                      <span className="font-semibold">Produce:</span> {p.cropName} (
                      {p.returnedQuantity} {p.unit})
                    </div>
                    <div>
                      <span className="font-semibold">Pickup:</span>{' '}
                      {p.pickupAddressLabel ?? '—'}
                    </div>
                    <div>
                      <span className="font-semibold">Return Destination:</span>{' '}
                      {p.returnDestinationLabel ?? '—'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {p.returnStatus === 'PICKUP_SCHEDULED' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTransporterStatusUpdate(
                            p.returnId,
                            'PICKED_UP'
                          )
                        }
                        className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Confirm Pickup
                      </button>
                    )}
                    {p.returnStatus === 'PICKED_UP' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTransporterStatusUpdate(
                            p.returnId,
                            'IN_TRANSIT'
                          )
                        }
                        className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Mark In Transit
                      </button>
                    )}
                    {(p.returnStatus === 'PICKED_UP' ||
                      p.returnStatus === 'IN_TRANSIT') && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTransporterStatusUpdate(
                            p.returnId,
                            'RETURN_DELIVERED'
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Confirm Return Delivery (POD)
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 4: RESTRICTED PLATFORM ADMIN CONSOLE
         ===================================================================== */}
      {activeTab === 'ADMIN_CONSOLE' && (
        <div className="space-y-5">
          {adminRestricted ? (
            <div
              data-testid="gc18-admin-restricted-notice"
              className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 space-y-2"
            >
              <div className="flex items-center gap-2 text-rose-900 font-bold text-sm">
                <ShieldAlert className="h-5 w-5" />
                {t.adminRestrictedTitle}
              </div>
              <p className="text-xs text-rose-800">{t.adminRestrictedBody}</p>
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {t.adminHeading}
                </h2>
                <p className="text-xs text-slate-600">{t.adminSubheading}</p>
              </div>

              {/* SLA Monitor Strip */}
              {adminSla && (
                <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-4 md:grid-cols-6">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Total Queue
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-slate-900">
                      {adminSla.totalDisputes}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Open Disputes
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-amber-800">
                      {adminSla.openDisputes}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Escalated
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-rose-700">
                      {adminSla.escalatedDisputes}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Resolved
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-emerald-800">
                      {adminSla.resolvedDisputes}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      Farmer Overdue
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-rose-800">
                      {adminSla.farmerResponseOverdueCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500">
                      SLA Breached
                    </div>
                    <div className="mt-0.5 text-xl font-bold tabular-nums text-rose-800">
                      {adminSla.slaBreachedCount}
                    </div>
                  </div>
                </div>
              )}

              {/* Admin Filters */}
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={adminStatusFilter}
                  onChange={(e) => setAdminStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="ESCALATED">Escalated</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="AWAITING_FARMER_RESPONSE">Awaiting Farmer</option>
                  <option value="AWAITING_BUYER_RESPONSE">Awaiting Buyer</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="CLOSED">Closed</option>
                </select>
                <select
                  value={adminSeverityFilter}
                  onChange={(e) => setAdminSeverityFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">All Severities</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-5">
                  {(adminQueue?.disputes ?? []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void openAdminDisputeDetail(item.id)}
                      className={`w-full rounded-xl border p-3.5 text-left ${
                        adminSelectedDispute?.dispute.id === item.id
                          ? 'border-emerald-700 bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {item.disputeCode}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(
                            item.disputeStatus
                          )}`}
                        >
                          {labelize(item.disputeStatus)}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-900 line-clamp-1">
                        {item.title}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {item.severity} • {labelize(item.disputeCategory)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatInrFromPaise(item.requestedRefundPaise)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="lg:col-span-7">
                  {!adminSelectedDispute ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                      Select a case from the admin queue to inspect evidence and issue a reasoned decision.
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                        <div>
                          <div className="font-mono text-xs font-bold text-emerald-900">
                            {adminSelectedDispute.dispute.disputeCode} ({adminSelectedDispute.dispute.disputeStatus})
                          </div>
                          <h3 className="text-base font-bold text-slate-900">
                            {adminSelectedDispute.dispute.title}
                          </h3>
                          <p className="text-xs text-slate-600">
                            Order {adminSelectedDispute.dispute.orderReference} • Requested:{' '}
                            {formatInrFromPaise(
                              adminSelectedDispute.dispute.requestedRefundPaise
                            )}
                          </p>
                        </div>
                        {adminSelectedDispute.dispute.disputeStatus !== 'CLOSED' && (
                          <button
                            type="button"
                            onClick={() => void handleAdminClose()}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Close Case
                          </button>
                        )}
                      </div>

                      {/* Request Info */}
                      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="text-xs font-bold text-slate-700">
                          Request Additional Information
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={adminInfoTarget}
                            onChange={(e) =>
                              setAdminInfoTarget(
                                e.target.value as 'BUYER' | 'FARMER'
                              )
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="FARMER">Farmer</option>
                            <option value="BUYER">Buyer</option>
                          </select>
                          <input
                            type="text"
                            value={adminInfoPrompt}
                            onChange={(e) => setAdminInfoPrompt(e.target.value)}
                            placeholder="What evidence or clarification is needed?"
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAdminRequestInfo()}
                            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Send Prompt
                          </button>
                        </div>
                      </div>

                      {/* Reasoned Decision Form */}
                      <form
                        onSubmit={handleAdminDecide}
                        className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-4"
                      >
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                          Issue Reasoned Administrative Decision
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <select
                            value={adminDecisionType}
                            onChange={(e) =>
                              setAdminDecisionType(
                                e.target.value as 'RESOLVE' | 'REJECT'
                              )
                            }
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          >
                            <option value="RESOLVE">Resolve Dispute</option>
                            <option value="REJECT">Reject Dispute</option>
                          </select>
                          <select
                            value={adminResolutionType}
                            onChange={(e) =>
                              setAdminResolutionType(
                                e.target.value as DisputeResolutionType
                              )
                            }
                            disabled={adminDecisionType === 'REJECT'}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          >
                            {RESOLUTION_TYPES.map((rt) => (
                              <option key={rt} value={rt}>
                                {labelize(rt)}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={adminDecisionType === 'REJECT'}
                            value={adminApprovedRefundInr}
                            onChange={(e) =>
                              setAdminApprovedRefundInr(e.target.value)
                            }
                            placeholder="Approved Refund (INR)"
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                        <textarea
                          rows={2}
                          required
                          value={adminDecisionReason}
                          onChange={(e) => setAdminDecisionReason(e.target.value)}
                          placeholder="Mandatory written rationale citing evidence reviewed..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={adminExecuteRefundNow}
                            onChange={(e) =>
                              setAdminExecuteRefundNow(e.target.checked)
                            }
                          />
                          Execute linked GC-10 sandbox refund immediately upon approval
                        </label>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          Record Administrative Decision
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
