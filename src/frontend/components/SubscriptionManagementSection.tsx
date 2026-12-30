import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type {
  AdminSubscriptionReportDto,
  SubscriptionBillingFrequency,
  SubscriptionCustomerCategory,
  SubscriptionEventDto,
  SubscriptionInvoiceDto,
  SubscriptionPaymentDto,
  SubscriptionPlanDto,
  SubscriptionPlanVersionDto,
  SubscriptionPromotionDto,
  SubscriptionUsageItemDto,
  TenantSubscriptionDto,
  TenantSubscriptionUsageResponseDto,
} from '../../backend/core-domain/dto/subscription.dto';
import {
  type ActiveFarmerSession,
  FarmerApiClientError,
  type KrishiSetuApiClient,
} from '../api/krishisetu-api.client';

interface SubscriptionCopy {
  readonly heading: string;
  readonly subheading: string;
  readonly backHome: string;
  readonly tabOverview: string;
  readonly tabPlans: string;
  readonly tabBilling: string;
  readonly tabAdmin: string;
  readonly sandboxNoticeTitle: string;
  readonly sandboxNoticeBody: string;
  readonly currentPlan: string;
  readonly statusLabel: string;
  readonly billingCycle: string;
  readonly renewalDate: string;
  readonly trialEndsIn: string;
  readonly daysWord: string;
  readonly noAutoDebitNotice: string;
  readonly usageHeading: string;
  readonly preservedNote: string;
  readonly featuresHeading: string;
  readonly monthlyLabel: string;
  readonly annualLabel: string;
  readonly freeForever: string;
  readonly noCardRequired: string;
  readonly startTrialCta: string;
  readonly subscribeSandboxCta: string;
  readonly switchToPlanCta: string;
  readonly currentPlanLabel: string;
  readonly trialModalTitle: string;
  readonly trialConsentLabel: string;
  readonly trialConfirmCta: string;
  readonly cancelBtn: string;
  readonly manageHeading: string;
  readonly switchFrequencyTitle: string;
  readonly cancelSubscriptionTitle: string;
  readonly cancelAtPeriodEndLabel: string;
  readonly cancelImmediatelyLabel: string;
  readonly dataPreservedGuarantee: string;
  readonly invoicesHeading: string;
  readonly paymentsHeading: string;
  readonly auditHeading: string;
  readonly confirmSandboxPaymentCta: string;
  readonly simulateFailureCta: string;
  readonly promoCodePlaceholder: string;
  readonly adminAccessRestricted: string;
  readonly adminPlansHeading: string;
  readonly adminCreatePlanCta: string;
  readonly adminSaveDraftCta: string;
  readonly adminPublishCta: string;
  readonly adminSubscriptionsHeading: string;
  readonly adminReportsHeading: string;
  readonly exportCsv: string;
  readonly exportJson: string;
  readonly refresh: string;
}

const SUBSCRIPTION_COPY: Record<SupportedFarmerLocale, SubscriptionCopy> = {
  en: {
    heading: 'Plans, Usage & Billing',
    subheading:
      'Manage your workspace subscription, 14-day free trial, usage limits, and INR billing history.',
    backHome: 'Back to Home',
    tabOverview: 'Overview & Usage',
    tabPlans: 'Compare Plans',
    tabBilling: 'Manage & Invoices',
    tabAdmin: 'Platform Admin',
    sandboxNoticeTitle: 'Sandbox Billing Mode Active',
    sandboxNoticeBody:
      'Live payments are disabled. No real INR payment or bank debit occurs. Free plans never require a payment method.',
    currentPlan: 'Current Plan',
    statusLabel: 'Status',
    billingCycle: 'Billing Cycle',
    renewalDate: 'Period End / Renewal',
    trialEndsIn: 'Free trial remaining',
    daysWord: 'days',
    noAutoDebitNotice:
      'No payment method on file. Your trial ends automatically with zero automatic charges and your farm data stays intact.',
    usageHeading: 'Workspace Usage & Quotas',
    preservedNote:
      'Existing records above limit remain safely preserved; only new creations above quota are paused.',
    featuresHeading: 'Included Capabilities',
    monthlyLabel: 'Monthly',
    annualLabel: 'Annual',
    freeForever: '₹0 / Forever',
    noCardRequired: 'No payment method required',
    startTrialCta: 'Start 14-Day Free Trial',
    subscribeSandboxCta: 'Subscribe (Sandbox)',
    switchToPlanCta: 'Switch to This Plan',
    currentPlanLabel: 'Current Plan',
    trialModalTitle: 'Confirm 14-Day Free Trial',
    trialConsentLabel:
      'I confirm starting this 14-day free trial. I understand no payment details are required and no automatic charge will happen when the trial ends.',
    trialConfirmCta: 'Start Free Trial Now',
    cancelBtn: 'Cancel',
    manageHeading: 'Manage Subscription & Billing',
    switchFrequencyTitle: 'Change Billing Frequency',
    cancelSubscriptionTitle: 'Cancel Subscription',
    cancelAtPeriodEndLabel: 'Cancel at end of current billing period',
    cancelImmediatelyLabel: 'Cancel immediately',
    dataPreservedGuarantee:
      'Cancelling or downgrading never deletes your farms, parcels, crops, harvests, or order history.',
    invoicesHeading: 'Subscription Invoices (INR)',
    paymentsHeading: 'Payment Transactions & Receipts',
    auditHeading: 'Subscription Activity Timeline',
    confirmSandboxPaymentCta: 'Confirm Sandbox Payment',
    simulateFailureCta: 'Simulate Failure',
    promoCodePlaceholder: 'Optional promo code (e.g. HARVEST20)',
    adminAccessRestricted:
      'Platform Administrator authorization is required to manage commercial plans, pricing, and subscription analytics.',
    adminPlansHeading: 'Commercial Plan Catalogue & Pricing Versions',
    adminCreatePlanCta: 'Create Draft Plan',
    adminSaveDraftCta: 'Save Draft Price / Limits',
    adminPublishCta: 'Publish Immutable Version',
    adminSubscriptionsHeading: 'Tenant Subscriptions & Overrides',
    adminReportsHeading: 'Subscription Analytics & Revenue Separation',
    exportCsv: 'Export CSV',
    exportJson: 'Export JSON',
    refresh: 'Refresh',
  },
  hi: {
    heading: 'योजनाएँ, उपयोग और बिलिंग',
    subheading:
      'अपनी कार्यक्षेत्र सदस्यता, 14-दिन का निःशुल्क ट्रायल, उपयोग सीमाएँ और INR बिलिंग इतिहास प्रबंधित करें।',
    backHome: 'होम पर वापस जाएँ',
    tabOverview: 'सारांश और उपयोग',
    tabPlans: 'योजनाओं की तुलना',
    tabBilling: 'प्रबंधन और बिल',
    tabAdmin: 'प्लेटफ़ॉर्म एडमिन',
    sandboxNoticeTitle: 'सैंडबॉक्स बिलिंग मोड सक्रिय',
    sandboxNoticeBody:
      'लाइव भुगतान बंद हैं। कोई वास्तविक INR भुगतान या ऑटो-डेबिट नहीं होगा। निःशुल्क योजना के लिए भुगतान माध्यम आवश्यक नहीं है।',
    currentPlan: 'वर्तमान योजना',
    statusLabel: 'स्थिति',
    billingCycle: 'बिलिंग अवधि',
    renewalDate: 'अवधि समाप्ति / नवीनीकरण',
    trialEndsIn: 'निःशुल्क ट्रायल शेष',
    daysWord: 'दिन',
    noAutoDebitNotice:
      'कोई भुगतान विवरण सहेजा नहीं गया है। ट्रायल बिना किसी स्वचालित शुल्क के समाप्त होता है और आपका खेत डेटा सुरक्षित रहता है।',
    usageHeading: 'कार्यक्षेत्र उपयोग और सीमाएँ',
    preservedNote:
      'सीमा से अधिक मौजूदा रिकॉर्ड सुरक्षित रहते हैं; केवल नए रिकॉर्ड बनाने पर रोक लगती है।',
    featuresHeading: 'शामिल सुविधाएँ',
    monthlyLabel: 'मासिक',
    annualLabel: 'वार्षिक',
    freeForever: '₹0 / हमेशा निःशुल्क',
    noCardRequired: 'भुगतान माध्यम आवश्यक नहीं',
    startTrialCta: '14-दिन निःशुल्क ट्रायल शुरू करें',
    subscribeSandboxCta: 'सदस्यता लें (सैंडबॉक्स)',
    switchToPlanCta: 'इस योजना पर बदलें',
    currentPlanLabel: 'वर्तमान योजना',
    trialModalTitle: '14-दिन निःशुल्क ट्रायल की पुष्टि करें',
    trialConsentLabel:
      'मैं 14-दिन का निःशुल्क ट्रायल शुरू करने की पुष्टि करता/करती हूँ। कोई भुगतान विवरण नहीं चाहिए और ट्रायल समाप्त होने पर कोई स्वचालित शुल्क नहीं कटेगा।',
    trialConfirmCta: 'निःशुल्क ट्रायल शुरू करें',
    cancelBtn: 'रद्द करें',
    manageHeading: 'सदस्यता और बिलिंग प्रबंधन',
    switchFrequencyTitle: 'बिलिंग अवधि बदलें',
    cancelSubscriptionTitle: 'सदस्यता रद्द करें',
    cancelAtPeriodEndLabel: 'वर्तमान अवधि के अंत में रद्द करें',
    cancelImmediatelyLabel: 'तुरंत रद्द करें',
    dataPreservedGuarantee:
      'रद्द करने या डाउनग्रेड करने पर आपके खेत, फसल, उपज या ऑर्डर का डेटा कभी नहीं मिटता।',
    invoicesHeading: 'सदस्यता बिल (INR)',
    paymentsHeading: 'भुगतान लेन-देन और रसीदें',
    auditHeading: 'सदस्यता गतिविधि इतिहास',
    confirmSandboxPaymentCta: 'सैंडबॉक्स भुगतान पुष्टि करें',
    simulateFailureCta: 'विफलता परीक्षण',
    promoCodePlaceholder: 'प्रोमो कोड (वैकल्पिक)',
    adminAccessRestricted:
      'व्यावसायिक योजनाओं, मूल्य निर्धारण और एनालिटिक्स के लिए प्लेटफ़ॉर्म एडमिन अनुमति आवश्यक है।',
    adminPlansHeading: 'व्यावसायिक योजना सूची और मूल्य संस्करण',
    adminCreatePlanCta: 'नई ड्राफ्ट योजना बनाएँ',
    adminSaveDraftCta: 'ड्राफ्ट मूल्य / सीमा सहेजें',
    adminPublishCta: 'संस्करण प्रकाशित करें',
    adminSubscriptionsHeading: 'टेनेंट सदस्यताएँ और नियंत्रण',
    adminReportsHeading: 'सदस्यता एनालिटिक्स और राजस्व विवरण',
    exportCsv: 'CSV निर्यात',
    exportJson: 'JSON निर्यात',
    refresh: 'ताज़ा करें',
  },
  mr: {
    heading: 'योजना, वापर आणि बिलिंग',
    subheading:
      'तुमचे कार्यक्षेत्र सबस्क्रिप्शन, 14 दिवसांची मोफत चाचणी, वापर मर्यादा आणि INR बिलिंग इतिहास व्यवस्थापित करा.',
    backHome: 'मुख्यपृष्ठावर परत जा',
    tabOverview: 'सारांश व वापर',
    tabPlans: 'योजनांची तुलना',
    tabBilling: 'व्यवस्थापन व बिले',
    tabAdmin: 'प्लॅटफॉर्म ॲडमिन',
    sandboxNoticeTitle: 'सँडबॉक्स बिलिंग मोड सुरू',
    sandboxNoticeBody:
      'थेट पेमेंट बंद आहेत. कोणतेही वास्तविक INR पेमेंट किंवा ऑटो-डेबिट होणार नाही. मोफत योजनेसाठी पेमेंट तपशील आवश्यक नाही.',
    currentPlan: 'सध्याची योजना',
    statusLabel: 'स्थिती',
    billingCycle: 'बिलिंग कालावधी',
    renewalDate: 'कालावधी समाप्ती / नूतनीकरण',
    trialEndsIn: 'मोफत चाचणी शिल्लक',
    daysWord: 'दिवस',
    noAutoDebitNotice:
      'कोणतेही पेमेंट तपशील नोंदवलेले नाहीत. चाचणी कोणत्याही स्वयंचलित शुल्काशिवाय संपते आणि तुमचा शेती डेटा सुरक्षित राहतो.',
    usageHeading: 'कार्यक्षेत्र वापर आणि मर्यादा',
    preservedNote:
      'मर्यादेपेक्षा जास्त असलेली जुनी माहिती सुरक्षित राहते; फक्त नवीन नोंदी तात्पुरत्या थांबवल्या जातात.',
    featuresHeading: 'समाविष्ट सुविधा',
    monthlyLabel: 'मासिक',
    annualLabel: 'वार्षिक',
    freeForever: '₹0 / कायम मोफत',
    noCardRequired: 'पेमेंट तपशील आवश्यक नाही',
    startTrialCta: '14-दिवस मोफत चाचणी सुरू करा',
    subscribeSandboxCta: 'सबस्क्राईब करा (सँडबॉक्स)',
    switchToPlanCta: 'या योजनेवर बदला',
    currentPlanLabel: 'सध्याची योजना',
    trialModalTitle: '14-दिवस मोफत चाचणीची पुष्टी करा',
    trialConsentLabel:
      'मी 14-दिवसांची मोफत चाचणी सुरू करण्याची पुष्टी करतो/करते. पेमेंट तपशील आवश्यक नाहीत आणि चाचणी संपल्यावर कोणतेही स्वयंचलित शुल्क आकारले जाणार नाही.',
    trialConfirmCta: 'मोफत चाचणी सुरू करा',
    cancelBtn: 'रद्द करा',
    manageHeading: 'सबस्क्रिप्शन आणि बिलिंग व्यवस्थापन',
    switchFrequencyTitle: 'बिलिंग कालावधी बदला',
    cancelSubscriptionTitle: 'सबस्क्रिप्शन रद्द करा',
    cancelAtPeriodEndLabel: 'सध्याच्या कालावधीच्या शेवटी रद्द करा',
    cancelImmediatelyLabel: 'त्वरित रद्द करा',
    dataPreservedGuarantee:
      'रद्द किंवा डाऊनग्रेड केल्याने तुमची शेते, पिके, काढणी किंवा ऑर्डर इतिहास कधीही हटवला जात नाही.',
    invoicesHeading: 'सबस्क्रिप्शन बिले (INR)',
    paymentsHeading: 'पेमेंट व्यवहार आणि पावत्या',
    auditHeading: 'सबस्क्रिप्शन कृती इतिहास',
    confirmSandboxPaymentCta: 'सँडबॉक्स पेमेंट पुष्टी करा',
    simulateFailureCta: 'अयशस्वी चाचणी',
    promoCodePlaceholder: 'प्रोमो कोड (ऐच्छिक)',
    adminAccessRestricted:
      'व्यावसायिक योजना, किंमत आणि अहवाल व्यवस्थापनासाठी प्लॅटफॉर्म ॲडमिन अधिकार आवश्यक आहेत.',
    adminPlansHeading: 'व्यावसायिक योजना व किंमत आवृत्त्या',
    adminCreatePlanCta: 'नवीन ड्राफ्ट योजना तयार करा',
    adminSaveDraftCta: 'ड्राफ्ट किंमत / मर्यादा जतन करा',
    adminPublishCta: 'आवृत्ती प्रकाशित करा',
    adminSubscriptionsHeading: 'टेनंट सबस्क्रिप्शन व नियंत्रणे',
    adminReportsHeading: 'सबस्क्रिप्शन विश्लेषणे व महसूल विभाजन',
    exportCsv: 'CSV निर्यात',
    exportJson: 'JSON निर्यात',
    refresh: 'ताजे करा',
  },
};

const METRIC_TITLES: Record<
  string,
  Record<SupportedFarmerLocale, string>
> = {
  max_farms: { en: 'Farms', hi: 'खेत', mr: 'शेते' },
  max_parcels: { en: 'Land Parcels', hi: 'भूमि गट', mr: 'जमिनीचे गट' },
  max_plots: { en: 'Cultivation Plots', hi: 'प्लॉट', mr: 'प्लॉट' },
  max_active_crop_cycles: {
    en: 'Active Crop Cycles',
    hi: 'सक्रिय फसल चक्र',
    mr: 'सक्रिय पीक चक्रे',
  },
  max_marketplace_listings: {
    en: 'Marketplace Listings',
    hi: 'मंडी लिस्टिंग',
    mr: 'बाजार लिस्टिंग',
  },
  max_fpo_members: { en: 'FPO Members', hi: 'एफपीओ सदस्य', mr: 'एफपीओ सभासद' },
  max_worker_accounts: {
    en: 'Worker & Staff Accounts',
    hi: 'कर्मचारी खाते',
    mr: 'कामगार खाती',
  },
  max_storage_mb: { en: 'Document Storage (MB)', hi: 'स्टोरेज (MB)', mr: 'स्टोरेज (MB)' },
  max_monthly_report_exports: {
    en: 'Monthly Report Exports',
    hi: 'मासिक रिपोर्ट निर्यात',
    mr: 'मासिक अहवाल निर्यात',
  },
  max_business_profiles: {
    en: 'Business Profiles',
    hi: 'व्यापार प्रोफ़ाइल',
    mr: 'व्यवसाय प्रोफाइल',
  },
  max_business_locations: {
    en: 'Business Locations',
    hi: 'व्यापार स्थान',
    mr: 'व्यवसाय ठिकाणे',
  },
};

const FEATURE_TITLES: Record<
  string,
  Record<SupportedFarmerLocale, string>
> = {
  basic_farm_management: {
    en: 'Core Farm, Parcel & Plot Management',
    hi: 'मुख्य खेत, भूमि गट और प्लॉट प्रबंधन',
    mr: 'मुख्य शेती, जमीन गट व प्लॉट व्यवस्थापन',
  },
  crop_activity_logging: {
    en: 'Crop Cycle & Field Activity Logging',
    hi: 'फसल चक्र और खेत गतिविधि लॉगिंग',
    mr: 'पीक चक्र व शेतकाम नोंदणी',
  },
  harvest_and_lots: {
    en: 'Harvest & Produce Lot Inventory',
    hi: 'कटाई और उपज लॉट इन्वेंटरी',
    mr: 'काढणी व उत्पाद लॉट साठा',
  },
  marketplace_produce_listing: {
    en: 'Produce Marketplace Listings',
    hi: 'उपज मंडी लिस्टिंग',
    mr: 'शेतमाल बाजार लिस्टिंग',
  },
  agri_inputs_discovery: {
    en: 'Agri-Inputs Marketplace Discovery',
    hi: 'कृषि इनपुट मार्केटप्लेस',
    mr: 'कृषी निविष्ठा बाजारपेठ',
  },
  organic_certification_workspace: {
    en: 'Organic Certification & Evidence Vault',
    hi: 'जैविक प्रमाणन और साक्ष्य वॉल्ट',
    mr: 'सेंद्रिय प्रमाणन व पुरावा कक्ष',
  },
  advanced_analytics_reports: {
    en: 'Advanced Farm Analytics & Exports',
    hi: 'उन्नत कृषि एनालिटिक्स और निर्यात',
    mr: 'प्रगत कृषी विश्लेषणे व निर्यात',
  },
  fpo_collective_operations: {
    en: 'FPO Collective Aggregation & Settlements',
    hi: 'एफपीओ सामूहिक एकत्रीकरण और निपटान',
    mr: 'एफपीओ सामूहिक संकलन व हिशोब',
  },
  buyer_multi_location_procurement: {
    en: 'Buyer Multi-Location Procurement & RFQs',
    hi: 'खरीदार बहु-स्थान खरीद और RFQ',
    mr: 'खरेदीदार बहु-ठिकाण खरेदी व RFQ',
  },
  enterprise_data_exports: {
    en: 'Enterprise Audit & Bulk Data Exports',
    hi: 'एंटरप्राइज ऑडिट और बल्क डेटा निर्यात',
    mr: 'एंटरप्राइझ ऑडिट व बल्क डेटा निर्यात',
  },
};

function formatInrPaise(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function statusTagClass(status: string): string {
  switch (status) {
    case 'ACTIVE':
    case 'PUBLISHED':
    case 'PAID':
    case 'CONFIRMED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'TRIAL':
    case 'GRACE_PERIOD':
    case 'PENDING':
    case 'OPEN':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'SUSPENDED':
    case 'FAILED':
    case 'EXPIRED':
    case 'CANCELLED':
      return 'border-rose-200 bg-rose-50 text-rose-800';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

export interface SubscriptionRestrictionBannerProps {
  readonly locale: SupportedFarmerLocale;
  readonly reason: string;
  readonly recommendedPlanCode?: string | null;
  readonly onViewPlans: () => void;
}

export function SubscriptionRestrictionBanner({
  locale,
  reason,
  recommendedPlanCode,
  onViewPlans,
}: SubscriptionRestrictionBannerProps) {
  const ctaText =
    locale === 'hi'
      ? 'योजनाएँ देखें और अपग्रेड करें'
      : locale === 'mr'
        ? 'योजना पहा व अपग्रेड करा'
        : 'Compare Plans & Upgrade';
  return (
    <div
      data-testid="subscription-restriction-banner"
      className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-slate-900"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
          <div>
            <p className="text-sm font-semibold text-slate-900">{reason}</p>
            {recommendedPlanCode ? (
              <p className="mt-1 text-xs text-slate-600">
                {locale === 'hi'
                  ? `अनुशंसित योजना: ${recommendedPlanCode}`
                  : locale === 'mr'
                    ? `शिफारस केलेली योजना: ${recommendedPlanCode}`
                    : `Recommended plan: ${recommendedPlanCode}`}
              </p>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onViewPlans}
          className="min-h-[44px] shrink-0 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
        >
          {ctaText}
        </button>
      </div>
    </div>
  );
}

export interface SubscriptionManagementSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly onBackToHome: () => void;
}

type SubscriptionTab = 'OVERVIEW' | 'PLANS' | 'BILLING' | 'ADMIN';

export function SubscriptionManagementSection({
  session,
  apiClient,
  locale,
  onBackToHome,
}: SubscriptionManagementSectionProps) {
  const t = SUBSCRIPTION_COPY[locale] ?? SUBSCRIPTION_COPY.en;

  const [activeTab, setActiveTab] = useState<SubscriptionTab>('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Customer data state
  const [subscription, setSubscription] =
    useState<TenantSubscriptionDto | null>(null);
  const [trialHistory, setTrialHistory] = useState<
    readonly {
      readonly planId: string;
      readonly planCode: string;
      readonly trialStartedAt: string;
      readonly trialEndsAt: string;
      readonly trialStatus: string;
      readonly isAdminException: boolean;
    }[]
  >([]);
  const [usageSummary, setUsageSummary] =
    useState<TenantSubscriptionUsageResponseDto | null>(null);
  const [publishedPlans, setPublishedPlans] = useState<
    readonly SubscriptionPlanDto[]
  >([]);
  const [sandboxModeEnforced, setSandboxModeEnforced] = useState(true);
  const [invoices, setInvoices] = useState<readonly SubscriptionInvoiceDto[]>(
    []
  );
  const [payments, setPayments] = useState<readonly SubscriptionPaymentDto[]>(
    []
  );
  const [events, setEvents] = useState<readonly SubscriptionEventDto[]>([]);

  // Compare Plans controls
  const [selectedFrequency, setSelectedFrequency] = useState<
    'MONTHLY' | 'ANNUAL'
  >('MONTHLY');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [promoCodeInput, setPromoCodeInput] = useState('');

  // Trial modal state
  const [trialModalPlan, setTrialModalPlan] =
    useState<SubscriptionPlanDto | null>(null);
  const [trialConsentChecked, setTrialConsentChecked] = useState(false);

  // Cancel form state
  const [cancelImmediate, setCancelImmediate] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Admin state
  const [adminForbidden, setAdminForbidden] = useState(false);
  const [adminPlans, setAdminPlans] = useState<readonly SubscriptionPlanDto[]>(
    []
  );
  const [adminSubscriptions, setAdminSubscriptions] = useState<
    readonly Record<string, unknown>[]
  >([]);
  const [adminPromotions, setAdminPromotions] = useState<
    readonly SubscriptionPromotionDto[]
  >([]);
  const [adminFailedPayments, setAdminFailedPayments] = useState<
    readonly Record<string, unknown>[]
  >([]);
  const [adminReport, setAdminReport] =
    useState<AdminSubscriptionReportDto | null>(null);
  const [selectedAdminSubDetail, setSelectedAdminSubDetail] = useState<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoices: readonly SubscriptionInvoiceDto[];
    readonly payments: readonly SubscriptionPaymentDto[];
    readonly events: readonly SubscriptionEventDto[];
  } | null>(null);

  // Admin Plan Price Editor
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editMonthlyInr, setEditMonthlyInr] = useState('499');
  const [editAnnualInr, setEditAnnualInr] = useState('4990');
  const [editGstEnabled, setEditGstEnabled] = useState(true);
  const [editGstRateBps, setEditGstRateBps] = useState('1800');
  const [editMaxFarms, setEditMaxFarms] = useState('5');
  const [editMaxPlots, setEditMaxPlots] = useState('40');

  // Admin Create Promotion Form
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'PERCENTAGE' | 'FIXED_PAISE'>(
    'PERCENTAGE'
  );
  const [newPromoValue, setNewPromoValue] = useState('20');

  // Admin Action Reason Input
  const [adminActionReason, setAdminActionReason] = useState('');
  const [adminCompPlanCode, setAdminCompPlanCode] = useState('FARMER_PRO');
  const [adminCompDays, setAdminCompDays] = useState('90');

  const loadCustomerData = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      // GC-17.1: Fetch current subscription FIRST so initial Free plan enrollment
      // commits before usage quotas are queried (prevents racing with legacy fallback limits).
      const curRes = await apiClient.getCurrentSubscription(session);
      const [usageRes, plansRes, invRes, payRes, evtRes] =
        await Promise.all([
          apiClient.getSubscriptionUsage(session),
          apiClient.listPublishedSubscriptionPlans(session),
          apiClient.listSubscriptionInvoices(session),
          apiClient.listSubscriptionPayments(session),
          apiClient.listSubscriptionEvents(session),
        ]);
      setSubscription(curRes.subscription);
      setTrialHistory(curRes.trialHistory);
      setUsageSummary(usageRes);
      setPublishedPlans(plansRes.plans);
      setSandboxModeEnforced(plansRes.sandboxModeEnforced);
      setInvoices(invRes.invoices);
      setPayments(payRes.payments);
      setEvents(evtRes.events);
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not load subscription workspace.';
      setErrorBanner(msg);
    } finally {
      setLoading(false);
    }
  }, [apiClient, session]);

  const loadAdminData = useCallback(async () => {
    setErrorBanner(null);
    setAdminForbidden(false);
    try {
      const [plansRes, subsRes, promosRes, failedRes, reportRes] =
        await Promise.all([
          apiClient.adminListSubscriptionPlans(session),
          apiClient.adminListTenantSubscriptions(session),
          apiClient.adminListSubscriptionPromotions(session),
          apiClient.adminListFailedSubscriptionPayments(session),
          apiClient.adminGetSubscriptionReports(session),
        ]);
      setAdminPlans(plansRes.plans);
      setAdminSubscriptions(subsRes.subscriptions);
      setAdminPromotions(promosRes.promotions);
      setAdminFailedPayments(failedRes.failedPayments);
      setAdminReport(reportRes);
    } catch (err) {
      if (err instanceof FarmerApiClientError && err.status === 403) {
        setAdminForbidden(true);
      } else {
        setErrorBanner(
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Failed to load Platform Admin console.'
        );
      }
    }
  }, [apiClient, session]);

  useEffect(() => {
    void loadCustomerData();
  }, [loadCustomerData]);

  useEffect(() => {
    if (activeTab === 'ADMIN') {
      void loadAdminData();
    }
  }, [activeTab, loadAdminData]);

  const filteredPublishedPlans = useMemo(() => {
    if (selectedCategory === 'ALL') return publishedPlans;
    return publishedPlans.filter((p) => p.customerCategory === selectedCategory);
  }, [publishedPlans, selectedCategory]);

  const getVersionForPlan = (
    plan: SubscriptionPlanDto,
    freq: 'MONTHLY' | 'ANNUAL'
  ): SubscriptionPlanVersionDto | undefined => {
    if (plan.isFreePlan) {
      return plan.versions.find((v) => v.billingFrequency === 'FREE') ?? plan.versions[0];
    }
    return (
      plan.versions.find((v) => v.billingFrequency === freq) ?? plan.versions[0]
    );
  };

  const hasUsedTrialForPlan = (planCode: string): boolean => {
    const entries = trialHistory.filter((h) => h.planCode === planCode);
    const hasUnusedException = entries.some(
      (e) => e.isAdminException && e.trialStatus === 'ACTIVE'
    );
    if (hasUnusedException) return false;
    return entries.some((e) => !e.isAdminException);
  };

  const handleStartTrialConfirm = async () => {
    if (!trialModalPlan || !trialConsentChecked) return;
    setBusyAction('START_TRIAL');
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const res = await apiClient.startSubscriptionTrial(session, {
        planCode: trialModalPlan.planCode,
        billingFrequency: selectedFrequency,
        explicitTrialConsentAccepted: true,
      });
      setTrialModalPlan(null);
      setTrialConsentChecked(false);
      setSuccessBanner(
        locale === 'hi'
          ? `${res.subscription.planName} का ${res.trialDurationDays}-दिन का निःशुल्क ट्रायल शुरू हो गया है।`
          : locale === 'mr'
            ? `${res.subscription.planName} ची ${res.trialDurationDays} दिवसांची मोफत चाचणी सुरू झाली आहे.`
            : `${res.trialDurationDays}-day free trial started for ${res.subscription.planName}. No payment method or automatic debit is enabled.`
      );
      setActiveTab('OVERVIEW');
      await loadCustomerData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not start free trial.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckoutOrSwitchPlan = async (plan: SubscriptionPlanDto) => {
    setBusyAction(`CHECKOUT_${plan.planCode}`);
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const freq: SubscriptionBillingFrequency = plan.isFreePlan
        ? 'FREE'
        : selectedFrequency;
      const res = await apiClient.changeSubscriptionPlan(session, {
        targetPlanCode: plan.planCode,
        billingFrequency: freq,
        promotionCode: promoCodeInput.trim() || undefined,
        idempotencyKey: `ui-${plan.planCode}-${freq}-${Date.now()}`,
      });
      if (res.payment && res.payment.paymentStatus === 'PENDING') {
        setSuccessBanner(
          locale === 'hi'
            ? `सैंडबॉक्स बिल तैयार हो गया (${formatInrPaise(res.payment.amountPaise)})। नीचे 'सैंडबॉक्स भुगतान पुष्टि करें' पर क्लिक करें।`
            : locale === 'mr'
              ? `सँडबॉक्स बिल तयार झाले (${formatInrPaise(res.payment.amountPaise)}). खाली 'सँडबॉक्स पेमेंट पुष्टी करा' वर क्लिक करा.`
              : `Sandbox invoice generated (${formatInrPaise(res.payment.amountPaise)}). Confirm the sandbox payment in Manage & Invoices to activate.`
        );
        setActiveTab('BILLING');
      } else {
        setSuccessBanner(
          `Subscription updated to ${res.subscription.planName}. All existing workspace records remain preserved.`
        );
        setActiveTab('OVERVIEW');
      }
      await loadCustomerData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not update subscription plan.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmSandboxPayment = async (
    paymentId: string,
    simulateFailure: boolean
  ) => {
    setBusyAction(`PAY_${paymentId}`);
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const res = await apiClient.confirmSandboxSubscriptionPayment(session, {
        paymentId,
        simulateFailure,
        failureReason: simulateFailure
          ? 'Simulated sandbox gateway decline'
          : undefined,
      });
      setSuccessBanner(
        simulateFailure
          ? `Sandbox payment marked FAILED (subscription status: ${res.subscription.subscriptionStatus}).`
          : `Sandbox payment confirmed! Receipt ${res.payment.receiptNumber ?? ''} issued and ${res.subscription.planName} is now ACTIVE.`
      );
      await loadCustomerData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not process sandbox payment confirmation.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSwitchFrequency = async (target: 'MONTHLY' | 'ANNUAL') => {
    setBusyAction(`FREQ_${target}`);
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const res = await apiClient.changeSubscriptionBillingFrequency(session, {
        billingFrequency: target,
        idempotencyKey: `freq-${target}-${Date.now()}`,
      });
      setSuccessBanner(
        res.payment
          ? `Billing cycle switch to ${target} initiated. Confirm the sandbox invoice below.`
          : `Billing cycle updated to ${target}.`
      );
      await loadCustomerData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not change billing frequency.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelSubscription = async () => {
    setBusyAction('CANCEL_SUB');
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const res = await apiClient.cancelSubscription(session, {
        immediate: cancelImmediate,
        reason: cancelReason.trim() || undefined,
      });
      setSuccessBanner(
        res.immediate
          ? 'Subscription cancelled immediately. All existing farm, crop, and order records remain safely preserved.'
          : `Cancellation scheduled for ${formatDateShort(res.effectiveDateIso)}. Access continues until then and all data remains preserved.`
      );
      setCancelReason('');
      await loadCustomerData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not cancel subscription.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const openAdminPlanEditor = (plan: SubscriptionPlanDto) => {
    setEditingPlanId(plan.id);
    const monthly = plan.versions.find((v) => v.billingFrequency === 'MONTHLY');
    const annual = plan.versions.find((v) => v.billingFrequency === 'ANNUAL');
    const refVer = monthly ?? annual ?? plan.versions[0];
    setEditMonthlyInr(String(Math.round((monthly?.amountPaise ?? 0) / 100)));
    setEditAnnualInr(String(Math.round((annual?.amountPaise ?? 0) / 100)));
    setEditGstEnabled(Boolean(refVer?.taxConfiguration?.taxEnabled));
    setEditGstRateBps(String(refVer?.taxConfiguration?.taxRateBps ?? 1800));
    setEditMaxFarms(String(refVer?.usageLimitConfiguration?.max_farms ?? 5));
    setEditMaxPlots(String(refVer?.usageLimitConfiguration?.max_plots ?? 40));
  };

  const handleAdminSavePlanDraft = async (plan: SubscriptionPlanDto) => {
    setBusyAction(`ADMIN_SAVE_${plan.id}`);
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const monthlyPaise = Math.max(
        0,
        Math.round(Number(editMonthlyInr || '0') * 100)
      );
      const annualPaise = Math.max(
        0,
        Math.round(Number(editAnnualInr || '0') * 100)
      );
      const gstBps = Math.max(0, Math.min(5000, Number(editGstRateBps || '0')));
      const refVer = plan.versions[0];
      const nextLimits: Record<string, number> = {
        ...(refVer?.usageLimitConfiguration ?? {}),
        max_farms: Math.max(1, Number(editMaxFarms || '1')),
        max_plots: Math.max(1, Number(editMaxPlots || '1')),
      };
      const nextTax = {
        taxEnabled: editGstEnabled,
        taxType: editGstEnabled ? ('GST' as const) : ('NONE' as const),
        taxRateBps: editGstEnabled ? gstBps : 0,
        taxInclusive: false,
        sacCode: '998314',
        gstinRequired: false,
      };
      const versions = plan.isFreePlan
        ? [
            {
              billingFrequency: 'FREE' as const,
              amountPaise: 0,
              taxConfiguration: nextTax,
              featureConfiguration: refVer?.featureConfiguration ?? {},
              usageLimitConfiguration: nextLimits,
            },
          ]
        : [
            {
              billingFrequency: 'MONTHLY' as const,
              amountPaise: monthlyPaise,
              taxConfiguration: nextTax,
              featureConfiguration: refVer?.featureConfiguration ?? {},
              usageLimitConfiguration: nextLimits,
            },
            {
              billingFrequency: 'ANNUAL' as const,
              amountPaise: annualPaise,
              annualDiscountPct:
                monthlyPaise > 0
                  ? Math.max(
                      0,
                      Math.round(
                        (1 - annualPaise / (monthlyPaise * 12)) * 10000
                      ) / 100
                    )
                  : 0,
              taxConfiguration: nextTax,
              featureConfiguration: refVer?.featureConfiguration ?? {},
              usageLimitConfiguration: nextLimits,
            },
          ];

      await apiClient.adminUpdateSubscriptionPlan(session, plan.id, {
        versions,
      });
      setEditingPlanId(null);
      setSuccessBanner(
        `Saved new draft version for ${plan.planCode}. Published versions remain immutable.`
      );
      await loadAdminData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not save draft plan version.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminPublishPlan = async (planId: string, planCode: string) => {
    setBusyAction(`ADMIN_PUB_${planId}`);
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      await apiClient.adminPublishSubscriptionPlan(session, planId);
      setSuccessBanner(
        `Published ${planCode}. Existing subscribers retain their contracted version.`
      );
      await Promise.all([loadAdminData(), loadCustomerData()]);
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not publish plan.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminCreatePromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPromoCode.trim()) return;
    setBusyAction('ADMIN_PROMO');
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      const val =
        newPromoType === 'PERCENTAGE'
          ? Math.trunc(Number(newPromoValue || '0'))
          : Math.round(Number(newPromoValue || '0') * 100);
      await apiClient.adminCreateSubscriptionPromotion(session, {
        promotionCode: newPromoCode.trim().toUpperCase(),
        discountType: newPromoType,
        discountValue: val,
      });
      setNewPromoCode('');
      setSuccessBanner('Promotion code created.');
      await loadAdminData();
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not create promotion code.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdminSubAction = async (
    subId: string,
    action: 'COMPLIMENTARY' | 'SUSPEND' | 'REACTIVATE'
  ) => {
    const reason = adminActionReason.trim();
    if (reason.length < 5) {
      setErrorBanner(
        'Enter an audit reason (minimum 5 characters) before performing an administrative override.'
      );
      return;
    }
    setBusyAction(`ADMIN_${action}_${subId}`);
    setErrorBanner(null);
    setSuccessBanner(null);
    try {
      if (action === 'COMPLIMENTARY') {
        await apiClient.adminGrantComplimentarySubscription(session, subId, {
          planCode: adminCompPlanCode,
          durationDays: Math.max(1, Number(adminCompDays || '90')),
          reason,
        });
      } else if (action === 'SUSPEND') {
        await apiClient.adminSuspendSubscription(session, subId, { reason });
      } else {
        await apiClient.adminReactivateSubscription(session, subId, { reason });
      }
      setAdminActionReason('');
      setSuccessBanner(`Administrative action (${action}) logged and applied.`);
      await loadAdminData();
      const detail = await apiClient.adminGetSubscriptionDetail(session, subId);
      setSelectedAdminSubDetail(detail);
    } catch (err) {
      setErrorBanner(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not apply administrative action.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const exportAnalytics = (format: 'json' | 'csv') => {
    if (!adminReport) return;
    let content: string;
    let mime: string;
    let ext: string;
    if (format === 'json') {
      content = JSON.stringify(adminReport, null, 2);
      mime = 'application/json';
      ext = 'json';
    } else {
      const rows = [
        ['metric', 'value'],
        ['generated_at_iso', adminReport.generatedAtIso],
        ['live_payment_mode_enabled', String(adminReport.livePaymentModeEnabled)],
        ['free_subscriptions', String(adminReport.freeSubscriptionsCount)],
        ['paid_active_subscriptions', String(adminReport.paidActiveSubscriptionsCount)],
        ['complimentary_subscriptions', String(adminReport.complimentarySubscriptionsCount)],
        ['active_trials', String(adminReport.activeTrialsCount)],
        ['trial_to_paid_conversion_pct', String(adminReport.trialToPaidConversionRatePct)],
        ['contracted_mrr_paise', String(adminReport.contractedMrrPaise)],
        ['contracted_arr_paise', String(adminReport.contractedArrPaise)],
        ['actual_collected_live_revenue_paise', String(adminReport.actualCollectedLiveRevenuePaise)],
        ['sandbox_confirmed_payments_paise', String(adminReport.sandboxConfirmedPaymentsPaise)],
        ['cancellations', String(adminReport.cancellationsCount)],
        ['failed_payments', String(adminReport.failedPaymentsCount)],
      ];
      content = rows.map((r) => r.join(',')).join('\n');
      mime = 'text/csv;charset=utf-8';
      ext = 'csv';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `krishisetu-subscription-analytics.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const localizedPlanName = (plan: SubscriptionPlanDto): string =>
    plan.localizedNames?.[locale] || plan.planName;

  const localizedPlanDesc = (plan: SubscriptionPlanDto): string =>
    plan.localizedDescriptions?.[locale] || plan.description;

  const renderUsageRow = (item: SubscriptionUsageItemDto) => {
    const label =
      METRIC_TITLES[item.metricCode]?.[locale] ?? item.metricCode;
    const barPct = Math.min(100, Math.max(0, item.utilizationPct));
    const barColor = item.overLimitPreservedExisting
      ? 'bg-rose-600'
      : item.approachingLimit
        ? 'bg-amber-600'
        : 'bg-emerald-700';

    return (
      <div
        key={`${item.metricCode}-${item.usagePeriod}`}
        className="rounded-lg border border-slate-200 bg-white p-3.5"
      >
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-medium text-slate-800">{label}</span>
          <span className="font-semibold tabular-nums text-slate-900">
            {item.currentUsage.toLocaleString('en-IN')} /{' '}
            {item.limit.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-slate-100">
          <div
            className={`h-full transition-all ${barColor}`}
            style={{ width: `${barPct}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">{barPct.toFixed(0)}%</span>
          {item.overLimitPreservedExisting ? (
            <span className="font-medium text-rose-700">
              {locale === 'hi'
                ? 'मौजूदा सुरक्षित — नए रोके गए'
                : locale === 'mr'
                  ? 'जुनी माहिती सुरक्षित — नवीन थांबवले'
                  : 'Existing preserved · new blocked'}
            </span>
          ) : (
            <span className="tabular-nums">
              {item.remaining.toLocaleString('en-IN')}{' '}
              {locale === 'hi'
                ? 'शेष'
                : locale === 'mr'
                  ? 'शिल्लक'
                  : 'remaining'}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      data-testid="subscription-management-section"
      className="mx-auto max-w-6xl space-y-6 pb-20"
    >
      {/* Top Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBackToHome}
            className="mb-2 inline-flex min-h-[36px] items-center gap-1.5 text-sm font-medium text-emerald-800 hover:text-emerald-950"
          >
            <ArrowLeft className="h-4 w-4" />
            {t.backHome}
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t.subheading}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadCustomerData();
            if (activeTab === 'ADMIN') void loadAdminData();
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:self-center"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {t.refresh}
        </button>
      </div>

      {/* Sandbox Financial Safety Banner */}
      {sandboxModeEnforced ? (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" />
          <div>
            <p className="font-semibold">{t.sandboxNoticeTitle}</p>
            <p className="mt-0.5 text-emerald-900/90">{t.sandboxNoticeBody}</p>
          </div>
        </div>
      ) : null}

      {/* Feedback Banners */}
      {errorBanner ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Close alert"
            className="text-rose-700 hover:text-rose-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {successBanner ? (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <span>{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            aria-label="Close message"
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Primary Navigation Tabs */}
      <div
        role="tablist"
        className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-px"
      >
        {(
          [
            { id: 'OVERVIEW', label: t.tabOverview, icon: Sparkles },
            { id: 'PLANS', label: t.tabPlans, icon: Tag },
            { id: 'BILLING', label: t.tabBilling, icon: CreditCard },
            { id: 'ADMIN', label: t.tabAdmin, icon: Shield },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`subscription-tab-${id.toLowerCase()}`}
              onClick={() => setActiveTab(id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
                isActive
                  ? 'border-emerald-800 text-emerald-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          TAB 1: OVERVIEW & USAGE
          ==================================================================== */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          {subscription ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t.currentPlan}
                </p>
                <p className="mt-2 text-xl font-bold text-slate-900">
                  {subscription.localizedPlanNames?.[locale] ||
                    subscription.planName}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  {subscription.planCode} · v{subscription.versionNumber}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t.statusLabel}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className={`inline-block rounded-md border px-2.5 py-1 text-xs font-semibold ${statusTagClass(
                      subscription.subscriptionStatus
                    )}`}
                  >
                    {subscription.subscriptionStatus}
                  </span>
                  {subscription.isComplimentary ? (
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700">
                      COMPLIMENTARY
                    </span>
                  ) : null}
                </div>
                {subscription.cancelAtPeriodEnd ? (
                  <p className="mt-1.5 text-xs text-amber-800">
                    Cancels on{' '}
                    {formatDateShort(subscription.cancellationEffectiveAt)}
                  </p>
                ) : null}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t.billingCycle}
                </p>
                <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                  {subscription.isFreePlan
                    ? t.freeForever
                    : `${formatInrPaise(subscription.contractedAmountPaise)} / ${
                        subscription.billingFrequency === 'ANNUAL'
                          ? t.annualLabel
                          : t.monthlyLabel
                      }`}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {subscription.isFreePlan
                    ? t.noCardRequired
                    : subscription.contractedCurrency}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {subscription.subscriptionStatus === 'TRIAL'
                    ? t.trialEndsIn
                    : t.renewalDate}
                </p>
                <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                  {subscription.subscriptionStatus === 'TRIAL' &&
                  subscription.trialDaysRemaining !== null
                    ? `${subscription.trialDaysRemaining} ${t.daysWord}`
                    : formatDateShort(
                        subscription.nextBillingAt ??
                          subscription.currentPeriodEnd
                      )}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {subscription.subscriptionStatus === 'TRIAL'
                    ? formatDateShort(subscription.trialEndsAt)
                    : subscription.isFreePlan
                      ? 'No expiry'
                      : 'INR Billing'}
                </p>
              </div>
            </div>
          ) : null}

          {subscription?.subscriptionStatus === 'TRIAL' ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
              <div className="flex-1">
                <p className="font-semibold">
                  {t.trialEndsIn}: {subscription.trialDaysRemaining ?? 0}{' '}
                  {t.daysWord} ({formatDateShort(subscription.trialEndsAt)})
                </p>
                <p className="mt-0.5 text-amber-900">{t.noAutoDebitNotice}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('PLANS')}
                className="min-h-[40px] shrink-0 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                {t.tabPlans}
              </button>
            </div>
          ) : null}

          {/* Usage Quotas Grid */}
          <div className="space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  {t.usageHeading}
                </h2>
                {usageSummary?.planCode ? (
                  <span
                    data-testid="usage-authoritative-plan-code"
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700"
                  >
                    {usageSummary.planCode}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-500">{t.preservedNote}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(usageSummary?.items ?? []).map(renderUsageRow)}
            </div>
          </div>

          {/* Included Features */}
          {subscription ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-slate-900">
                {t.featuresHeading}
              </h2>
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {Object.entries(subscription.featureConfiguration).map(
                  ([code, enabled]) => (
                    <div
                      key={code}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-sm"
                    >
                      <span className="text-slate-800">
                        {FEATURE_TITLES[code]?.[locale] ?? code}
                      </span>
                      {enabled ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                          <Check className="h-4 w-4" />
                          Enabled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          <Lock className="h-3.5 w-3.5" />
                          Upgrade
                        </span>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* ====================================================================
          TAB 2: COMPARE PLANS
          ==================================================================== */}
      {activeTab === 'PLANS' && (
        <div className="space-y-5">
          {/* Controls bar */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedFrequency('MONTHLY')}
                className={`min-h-[40px] rounded-lg border px-4 py-1.5 text-sm font-semibold ${
                  selectedFrequency === 'MONTHLY'
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.monthlyLabel}
              </button>
              <button
                type="button"
                onClick={() => setSelectedFrequency('ANNUAL')}
                className={`min-h-[40px] rounded-lg border px-4 py-1.5 text-sm font-semibold ${
                  selectedFrequency === 'ANNUAL'
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.annualLabel}
              </button>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filter plan category"
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800"
              >
                <option value="ALL">All Categories</option>
                <option value="INDIVIDUAL_FARMER">Individual Farmer</option>
                <option value="FPO_FARMER_GROUP">FPO / Farmer Group</option>
                <option value="BUYER_BUSINESS">Buyer / Business</option>
                <option value="ESTATE_ENTERPRISE">Estate / Enterprise</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                placeholder={t.promoCodePlaceholder}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm sm:w-56"
              />
            </div>
          </div>

          {/* Published Plan Cards */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredPublishedPlans.map((plan) => {
              const ver = getVersionForPlan(plan, selectedFrequency);
              const isCurrent = subscription?.planCode === plan.planCode;
              const trialAlreadyUsed = hasUsedTrialForPlan(plan.planCode);
              const canStartTrial =
                !plan.isFreePlan &&
                plan.trialEligible &&
                !trialAlreadyUsed &&
                !(
                  isCurrent && subscription?.subscriptionStatus === 'TRIAL'
                );

              return (
                <div
                  key={plan.id}
                  data-testid={`plan-card-${plan.planCode}`}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-5 ${
                    isCurrent
                      ? 'border-emerald-700 ring-1 ring-emerald-700/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {plan.customerCategory.replace(/_/g, ' ')}
                        </p>
                        <h3 className="mt-1 text-lg font-bold text-slate-900">
                          {localizedPlanName(plan)}
                        </h3>
                      </div>
                      {isCurrent ? (
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                          {t.currentPlanLabel}
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-2 text-sm text-slate-600">
                      {localizedPlanDesc(plan)}
                    </p>

                    <div className="mt-4 border-y border-slate-100 py-3">
                      <p className="text-2xl font-bold tabular-nums text-slate-900">
                        {plan.isFreePlan
                          ? t.freeForever
                          : ver
                            ? `${formatInrPaise(ver.amountPaise)} / ${
                                selectedFrequency === 'ANNUAL'
                                  ? t.annualLabel
                                  : t.monthlyLabel
                              }`
                            : '—'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {plan.isFreePlan
                          ? t.noCardRequired
                          : ver?.taxConfiguration?.taxEnabled
                            ? `+ ${(ver.taxConfiguration.taxRateBps / 100).toFixed(0)}% ${ver.taxConfiguration.taxType} · INR`
                            : 'INR · Sandbox billing active'}
                      </p>
                    </div>

                    {/* Concrete Limits */}
                    {ver ? (
                      <dl className="mt-4 space-y-1.5 text-xs">
                        {(
                          [
                            'max_farms',
                            'max_parcels',
                            'max_plots',
                            'max_active_crop_cycles',
                            'max_marketplace_listings',
                            'max_worker_accounts',
                            'max_fpo_members',
                          ] as const
                        ).map((metric) => {
                          const val = ver.usageLimitConfiguration[metric];
                          if (val === undefined) return null;
                          return (
                            <div
                              key={metric}
                              className="flex items-center justify-between text-slate-700"
                            >
                              <dt>{METRIC_TITLES[metric]?.[locale] ?? metric}</dt>
                              <dd className="font-semibold tabular-nums text-slate-900">
                                {val.toLocaleString('en-IN')}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    ) : null}
                  </div>

                  <div className="mt-5 space-y-2">
                    {canStartTrial ? (
                      <button
                        type="button"
                        data-testid={`start-trial-btn-${plan.planCode}`}
                        onClick={() => {
                          setTrialModalPlan(plan);
                          setTrialConsentChecked(false);
                        }}
                        className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
                      >
                        {t.startTrialCta}
                      </button>
                    ) : null}

                    {!isCurrent ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        data-testid={`checkout-plan-btn-${plan.planCode}`}
                        onClick={() => void handleCheckoutOrSwitchPlan(plan)}
                        className={`min-h-[44px] w-full rounded-xl px-4 py-2 text-sm font-semibold ${
                          canStartTrial
                            ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                            : 'bg-emerald-800 text-white hover:bg-emerald-900'
                        }`}
                      >
                        {plan.isFreePlan
                          ? t.switchToPlanCta
                          : t.subscribeSandboxCta}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 3: MANAGE SUBSCRIPTION & INVOICES
          ==================================================================== */}
      {activeTab === 'BILLING' && (
        <div className="space-y-6">
          {/* Pending Sandbox Payments Action Panel */}
          {payments.some((p) => p.paymentStatus === 'PENDING') ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
              <h3 className="text-base font-bold text-slate-900">
                Pending Sandbox Subscription Payments
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Complete or simulate failure on pending sandbox payments. No real
                INR funds are moved.
              </p>
              <div className="mt-3 space-y-3">
                {payments
                  .filter((p) => p.paymentStatus === 'PENDING')
                  .map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="text-sm">
                        <p className="font-semibold tabular-nums text-slate-900">
                          {formatInrPaise(p.amountPaise)} · {p.paymentProvider}
                        </p>
                        <p className="text-xs text-slate-500">
                          Ref: {p.providerReference ?? p.id}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleConfirmSandboxPayment(p.id, false)
                          }
                          className="min-h-[40px] rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          {t.confirmSandboxPaymentCta}
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleConfirmSandboxPayment(p.id, true)
                          }
                          className="min-h-[40px] rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          {t.simulateFailureCta}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ) : null}

          {/* Billing Frequency & Cancellation Controls */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-base font-bold text-slate-900">
                {t.switchFrequencyTitle}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {subscription?.isFreePlan
                  ? 'You are on the Free plan. Choose a paid plan in Compare Plans to switch between Monthly and Annual billing.'
                  : `Current frequency: ${subscription?.billingFrequency ?? '—'}`}
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    !subscription ||
                    subscription.isFreePlan ||
                    subscription.billingFrequency === 'MONTHLY'
                  }
                  onClick={() => void handleSwitchFrequency('MONTHLY')}
                  className="min-h-[42px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 disabled:opacity-40"
                >
                  {t.monthlyLabel}
                </button>
                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    !subscription ||
                    subscription.isFreePlan ||
                    subscription.billingFrequency === 'ANNUAL'
                  }
                  onClick={() => void handleSwitchFrequency('ANNUAL')}
                  className="min-h-[42px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 disabled:opacity-40"
                >
                  {t.annualLabel}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="text-base font-bold text-slate-900">
                {t.cancelSubscriptionTitle}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                {t.dataPreservedGuarantee}
              </p>
              <div className="mt-3 space-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="cancelMode"
                    checked={!cancelImmediate}
                    onChange={() => setCancelImmediate(false)}
                  />
                  <span>{t.cancelAtPeriodEndLabel}</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="cancelMode"
                    checked={cancelImmediate}
                    onChange={() => setCancelImmediate(true)}
                  />
                  <span>{t.cancelImmediatelyLabel}</span>
                </label>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Optional reason for cancellation"
                  className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={busyAction !== null || !subscription}
                  onClick={() => void handleCancelSubscription()}
                  className="mt-2 min-h-[42px] rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                >
                  {t.cancelSubscriptionTitle}
                </button>
              </div>
            </div>
          </div>

          {/* Invoices Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileText className="h-4 w-4 text-emerald-800" />
              {t.invoicesHeading}
            </h3>
            {invoices.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No subscription invoices yet.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Invoice</th>
                      <th className="py-2 pr-4">Period</th>
                      <th className="py-2 pr-4 text-right">Subtotal</th>
                      <th className="py-2 pr-4 text-right">Discount</th>
                      <th className="py-2 pr-4 text-right">Tax</th>
                      <th className="py-2 pr-4 text-right">Total</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">
                          {inv.invoiceNumber}
                          {inv.isSandboxInvoice ? (
                            <span className="ml-1.5 text-[11px] text-slate-500">
                              (SANDBOX)
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600 tabular-nums">
                          {formatDateShort(inv.billingPeriodStart)} –{' '}
                          {formatDateShort(inv.billingPeriodEnd)}
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">
                          {formatInrPaise(inv.subtotalPaise)}
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums text-emerald-700">
                          {inv.discountPaise > 0
                            ? `-${formatInrPaise(inv.discountPaise)}`
                            : '—'}
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">
                          {formatInrPaise(inv.taxPaise)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-semibold tabular-nums">
                          {formatInrPaise(inv.totalPaise)}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusTagClass(
                              inv.invoiceStatus
                            )}`}
                          >
                            {inv.invoiceStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Audit Events */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-base font-bold text-slate-900">
              {t.auditHeading}
            </h3>
            <div className="mt-3 divide-y divide-slate-100 text-sm">
              {events.slice(0, 12).map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {evt.eventType.replace(/_/g, ' ')}
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      {evt.previousStatus ? `${evt.previousStatus} → ` : ''}
                      {evt.newStatus ?? ''}
                    </span>
                  </div>
                  <span className="text-xs tabular-nums text-slate-500">
                    {formatDateShort(evt.createdAt)} · {evt.actorRole}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 4: PLATFORM ADMINISTRATOR CONSOLE (STRICTLY RESTRICTED)
          ==================================================================== */}
      {activeTab === 'ADMIN' && (
        <div className="space-y-6">
          {adminForbidden ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
              <Lock className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-900">
                {t.adminAccessRestricted}
              </p>
            </div>
          ) : (
            <>
              {/* Revenue & Analytics KPI Strip */}
              {adminReport ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                        <BarChart3 className="h-5 w-5 text-emerald-800" />
                        {t.adminReportsHeading}
                      </h2>
                      <p className="mt-1 text-xs text-slate-600">
                        {adminReport.revenueDisclaimer}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => exportAnalytics('csv')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {t.exportCsv}
                      </button>
                      <button
                        type="button"
                        onClick={() => exportAnalytics('json')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {t.exportJson}
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        Collected Live Revenue
                      </p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                        {formatInrPaise(
                          adminReport.actualCollectedLiveRevenuePaise
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Live mode:{' '}
                        {adminReport.livePaymentModeEnabled ? 'ON' : 'DISABLED'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        Sandbox Confirmed
                      </p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                        {formatInrPaise(
                          adminReport.sandboxConfirmedPaymentsPaise
                        )}
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {adminReport.sandboxConfirmedPaymentsCount} test payments
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        Contracted MRR / ARR
                      </p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                        {formatInrPaise(adminReport.contractedMrrPaise)}
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        ARR: {formatInrPaise(adminReport.contractedArrPaise)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                      <p className="text-xs font-semibold uppercase text-slate-500">
                        Trials / Conversion
                      </p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                        {adminReport.activeTrialsCount} active
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {adminReport.trialToPaidConversionRatePct.toFixed(1)}%
                        conversion · {adminReport.freeSubscriptionsCount} free
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Admin Plans Management */}
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-bold text-slate-900">
                  {t.adminPlansHeading}
                </h2>
                <div className="space-y-3">
                  {adminPlans.map((plan) => {
                    const monthly = plan.versions.find(
                      (v) => v.billingFrequency === 'MONTHLY'
                    );
                    const annual = plan.versions.find(
                      (v) => v.billingFrequency === 'ANNUAL'
                    );
                    const isEditing = editingPlanId === plan.id;

                    return (
                      <div
                        key={plan.id}
                        className="rounded-lg border border-slate-200 p-4"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {plan.planName}
                              </span>
                              <span className="text-xs text-slate-500">
                                ({plan.planCode})
                              </span>
                              <span
                                className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusTagClass(
                                  plan.status
                                )}`}
                              >
                                {plan.status}
                              </span>
                            </div>
                            <p className="mt-1 text-xs tabular-nums text-slate-600">
                              {plan.isFreePlan
                                ? 'FREE (₹0)'
                                : `Monthly: ${formatInrPaise(monthly?.amountPaise ?? 0)} · Annual: ${formatInrPaise(annual?.amountPaise ?? 0)} · Versions: ${plan.versions.length}`}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                isEditing
                                  ? setEditingPlanId(null)
                                  : openAdminPlanEditor(plan)
                              }
                              className="min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {isEditing ? 'Close Editor' : 'Configure Price & Limits'}
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void handleAdminPublishPlan(
                                  plan.id,
                                  plan.planCode
                                )
                              }
                              className="min-h-[38px] rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                            >
                              {t.adminPublishCta}
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
                            {!plan.isFreePlan ? (
                              <>
                                <label className="text-xs font-medium text-slate-700">
                                  Monthly Price (INR ₹)
                                  <input
                                    type="number"
                                    min="0"
                                    value={editMonthlyInr}
                                    onChange={(e) =>
                                      setEditMonthlyInr(e.target.value)
                                    }
                                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                                  />
                                </label>
                                <label className="text-xs font-medium text-slate-700">
                                  Annual Price (INR ₹)
                                  <input
                                    type="number"
                                    min="0"
                                    value={editAnnualInr}
                                    onChange={(e) =>
                                      setEditAnnualInr(e.target.value)
                                    }
                                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                                  />
                                </label>
                              </>
                            ) : null}
                            <label className="text-xs font-medium text-slate-700">
                              GST Rate (bps, e.g. 1800 = 18%)
                              <div className="mt-1 flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={editGstEnabled}
                                  onChange={(e) =>
                                    setEditGstEnabled(e.target.checked)
                                  }
                                />
                                <input
                                  type="number"
                                  min="0"
                                  max="5000"
                                  disabled={!editGstEnabled}
                                  value={editGstRateBps}
                                  onChange={(e) =>
                                    setEditGstRateBps(e.target.value)
                                  }
                                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums disabled:opacity-40"
                                />
                              </div>
                            </label>
                            <label className="text-xs font-medium text-slate-700">
                              Max Farms
                              <input
                                type="number"
                                min="1"
                                value={editMaxFarms}
                                onChange={(e) =>
                                  setEditMaxFarms(e.target.value)
                                }
                                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                              />
                            </label>
                            <label className="text-xs font-medium text-slate-700">
                              Max Plots
                              <input
                                type="number"
                                min="1"
                                value={editMaxPlots}
                                onChange={(e) =>
                                  setEditMaxPlots(e.target.value)
                                }
                                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                              />
                            </label>
                            <div className="flex items-end">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void handleAdminSavePlanDraft(plan)
                                }
                                className="min-h-[40px] w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                              >
                                {t.adminSaveDraftCta}
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Admin Promotions */}
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-slate-900">
                  Promotions & Discounts ({adminPromotions.length})
                </h2>
                <form
                  onSubmit={handleAdminCreatePromotion}
                  className="mt-3 flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    value={newPromoCode}
                    onChange={(e) =>
                      setNewPromoCode(e.target.value.toUpperCase())
                    }
                    placeholder="CODE (e.g. KHARIF20)"
                    className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  />
                  <select
                    value={newPromoType}
                    onChange={(e) =>
                      setNewPromoType(
                        e.target.value as 'PERCENTAGE' | 'FIXED_PAISE'
                      )
                    }
                    className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  >
                    <option value="PERCENTAGE">% Off</option>
                    <option value="FIXED_PAISE">Fixed INR ₹ Off</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={newPromoValue}
                    onChange={(e) => setNewPromoValue(e.target.value)}
                    className="min-h-[40px] w-28 rounded-lg border border-slate-200 px-3 py-1.5 text-sm tabular-nums"
                  />
                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    <Plus className="h-4 w-4" />
                    Add Promo
                  </button>
                </form>
                {adminPromotions.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {adminPromotions.map((pr) => (
                      <div
                        key={pr.id}
                        className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 tabular-nums"
                      >
                        <span className="font-bold text-slate-900">
                          {pr.promotionCode}
                        </span>{' '}
                        ·{' '}
                        {pr.discountType === 'PERCENTAGE'
                          ? `${pr.discountValue}%`
                          : formatInrPaise(pr.discountValue)}{' '}
                        · Used {pr.currentRedemptions}
                        {pr.usageLimit ? `/${pr.usageLimit}` : ''}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Admin Tenant Subscriptions Directory */}
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-slate-900">
                  {t.adminSubscriptionsHeading} ({adminSubscriptions.length})
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Scoped strictly to subscription billing records. Tenant farm,
                  plot, crop, and marketplace order data are never exposed here.
                </p>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Tenant</th>
                        <th className="py-2 pr-3">Plan</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3 text-right">Contracted</th>
                        <th className="py-2">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {adminSubscriptions.map((row) => {
                        const subId = String(row.subscriptionId);
                        return (
                          <tr key={subId}>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">
                              {String(row.tenantDisplayName)}
                              <span className="block text-xs text-slate-500">
                                {String(row.tenantCode)}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              {String(row.planCode)} ({String(row.billingFrequency)})
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusTagClass(
                                  String(row.subscriptionStatus)
                                )}`}
                              >
                                {String(row.subscriptionStatus)}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-right tabular-nums">
                              {formatInrPaise(
                                Number(row.contractedAmountPaise ?? 0)
                              )}
                            </td>
                            <td className="py-2.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  const d =
                                    await apiClient.adminGetSubscriptionDetail(
                                      session,
                                      subId
                                    );
                                  setSelectedAdminSubDetail(d);
                                }}
                                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Manage
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {selectedAdminSubDetail ? (
                  <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-slate-900">
                        Subscription Controls:{' '}
                        {selectedAdminSubDetail.subscription.planCode} (
                        {selectedAdminSubDetail.subscription.subscriptionStatus})
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedAdminSubDetail(null)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={adminActionReason}
                        onChange={(e) => setAdminActionReason(e.target.value)}
                        placeholder="Mandatory audit reason (min 5 chars)"
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={adminCompPlanCode}
                          onChange={(e) =>
                            setAdminCompPlanCode(e.target.value.toUpperCase())
                          }
                          placeholder="Plan Code"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                        />
                        <input
                          type="number"
                          min="1"
                          value={adminCompDays}
                          onChange={(e) => setAdminCompDays(e.target.value)}
                          className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleAdminSubAction(
                            selectedAdminSubDetail.subscription.id,
                            'COMPLIMENTARY'
                          )
                        }
                        className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        Grant Complimentary
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleAdminSubAction(
                            selectedAdminSubDetail.subscription.id,
                            'SUSPEND'
                          )
                        }
                        className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Suspend
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleAdminSubAction(
                            selectedAdminSubDetail.subscription.id,
                            'REACTIVATE'
                          )
                        }
                        className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        Reactivate
                      </button>
                    </div>
                  </div>
                ) : null}

                {adminFailedPayments.length > 0 ? (
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <h3 className="text-sm font-bold text-rose-800">
                      Failed Subscription Payments ({adminFailedPayments.length})
                    </h3>
                    <div className="mt-2 space-y-1.5 text-xs">
                      {adminFailedPayments.slice(0, 8).map((fp) => (
                        <div
                          key={String(fp.paymentId)}
                          className="flex items-center justify-between rounded-md border border-rose-100 bg-rose-50/50 px-3 py-2"
                        >
                          <span className="font-medium text-slate-900">
                            {formatInrPaise(Number(fp.amountPaise ?? 0))} ·{' '}
                            {String(fp.failureReason ?? fp.failureCode ?? 'Failed')}
                          </span>
                          <span className="tabular-nums text-slate-500">
                            {formatDateShort(String(fp.createdAt ?? ''))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      )}

      {/* ====================================================================
          14-DAY FREE TRIAL EXPLICIT CONSENT MODAL
          ==================================================================== */}
      {trialModalPlan ? (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="start-trial-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {t.trialModalTitle}
                </h2>
                <p className="mt-1 text-sm font-medium text-emerald-800">
                  {localizedPlanName(trialModalPlan)} ·{' '}
                  {trialModalPlan.trialDays} {t.daysWord}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrialModalPlan(null)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
              <p className="font-semibold">{t.noCardRequired}</p>
              <p className="mt-1">{t.noAutoDebitNotice}</p>
              <p className="mt-1.5 font-medium tabular-nums">
                Start: {formatDateShort(new Date().toISOString())} → Ends:{' '}
                {formatDateShort(
                  new Date(
                    Date.now() +
                      trialModalPlan.trialDays * 24 * 60 * 60 * 1000
                  ).toISOString()
                )}
              </p>
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-slate-800">
              <input
                type="checkbox"
                data-testid="trial-consent-checkbox"
                checked={trialConsentChecked}
                onChange={(e) => setTrialConsentChecked(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <span>{t.trialConsentLabel}</span>
            </label>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTrialModalPlan(null)}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                data-testid="confirm-start-trial-btn"
                disabled={!trialConsentChecked || busyAction !== null}
                onClick={() => void handleStartTrialConfirm()}
                className="min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-40"
              >
                {t.trialConfirmCta}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
