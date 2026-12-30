import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Mic,
  Package,
  Scale,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sprout,
  Truck,
  Users,
  X,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type {
  AdminGovernanceOverviewDto,
  AgriInputBulkRfqDto,
  AgriInputCartSummaryDto,
  AgriInputCategoryDto,
  AgriInputComplaintCategory,
  AgriInputComplaintDto,
  AgriInputDocumentType,
  AgriInputLicenceType,
  AgriInputOrderSummaryDto,
  AgriInputPackUnit,
  AgriInputProductDto,
  AgriInputSellerProfileDto,
  AgriInputSellerType,
  OrganicSchemeEligibilityStatus,
} from '../../backend/core-domain/dto/agri-inputs.dto';
import type {
  FarmResponseDto,
  LandParcelResponseDto,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import type { FarmerGroupProfileDto } from '../../backend/core-domain/dto/organic-certification.dto';
import type {
  ActiveFarmerSession,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';

interface AgriInputsMarketplaceSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly isOnline: boolean;
  readonly farms: readonly FarmResponseDto[];
  readonly parcels: readonly LandParcelResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly onBackToHome: () => void;
}

type InputsSubTab = 'BROWSE' | 'CART_ORDERS' | 'FPO_BULK' | 'SELLER' | 'ADMIN';

const COPY: Readonly<
  Record<
    SupportedFarmerLocale,
    {
      readonly title: string;
      readonly subtitle: string;
      readonly tabBrowse: string;
      readonly tabCartOrders: string;
      readonly tabFpoBulk: string;
      readonly tabSeller: string;
      readonly tabAdmin: string;
      readonly searchPlaceholder: string;
      readonly voiceSearchLabel: string;
      readonly allCategories: string;
      readonly emptyCatalogTitle: string;
      readonly emptyCatalogBody: string;
      readonly addToCart: string;
      readonly compare: string;
      readonly comparing: string;
      readonly viewDetails: string;
      readonly confirmOrderCheckbox: string;
      readonly placeOrderBtn: string;
      readonly recordOrganicAppBtn: string;
      readonly reportIssueBtn: string;
      readonly sandboxNotice: string;
      readonly organicDisclaimer: string;
    }
  >
> = {
  en: {
    title: 'Agricultural Inputs Marketplace',
    subtitle:
      'Discover and purchase verified seeds, organic manures, vermicompost, biofertilisers, and crop inputs directly from licensed suppliers and FPOs.',
    tabBrowse: 'Browse Inputs',
    tabCartOrders: 'Cart & Orders',
    tabFpoBulk: 'FPO Bulk Procurement',
    tabSeller: 'Seller Portal',
    tabAdmin: 'Governance',
    searchPlaceholder: 'Search seeds, vermicompost, neem cake, brand, or supplier...',
    voiceSearchLabel: 'Voice Search',
    allCategories: 'All Categories',
    emptyCatalogTitle: 'No Verified Input Products Published Yet',
    emptyCatalogBody:
      'KrishiSetu only displays products from verified sellers with active statutory licences and approved compliance documentation. No sample or placeholder listings are shown.',
    addToCart: 'Add to Cart',
    compare: 'Compare',
    comparing: 'In Compare',
    viewDetails: 'Specs & Licences',
    confirmOrderCheckbox:
      'I have reviewed the product specifications, GST, delivery charges, and total payable amount and confirm placing this order.',
    placeOrderBtn: 'Confirm & Place Order',
    recordOrganicAppBtn: 'Record Field Application (GC-14)',
    reportIssueBtn: 'Report Quality / Delivery Issue',
    sandboxNotice:
      'Sandbox financial mode active (PAYMENT_LIVE_MODE_ENABLED=false). Orders integrate directly with KrishiSetu order, payment, and logistics ledgers without moving real money.',
    organicDisclaimer:
      'Scheme-specific eligibility (PGS-India / NPOP) is verified independently. Purchasing an input never automatically records field application or changes organic certification status.',
  },
  hi: {
    title: 'कृषि आदान बाज़ार (Agri Inputs)',
    subtitle:
      'प्रमाणित विक्रेताओं और एफपीओ से सीधे बीज, जैविक खाद, वर्मीकम्पोस्ट, जैव उर्वरक और कृषि आदान खोजें और खरीदें।',
    tabBrowse: 'उत्पाद खोजें',
    tabCartOrders: 'कार्ट और ऑर्डर',
    tabFpoBulk: 'FPO थोक खरीद',
    tabSeller: 'विक्रेता पोर्टल',
    tabAdmin: 'प्रशासन एवं जाँच',
    searchPlaceholder: 'बीज, वर्मीकम्पोस्ट, नीम खली, ब्रांड या विक्रेता खोजें...',
    voiceSearchLabel: 'बोलकर खोजें',
    allCategories: 'सभी श्रेणियाँ',
    emptyCatalogTitle: 'अभी कोई प्रमाणित उत्पाद प्रकाशित नहीं है',
    emptyCatalogBody:
      'कृषिसेतु केवल वैध लाइसेंस और अनुमोदित दस्तावेज़ों वाले सत्यापित विक्रेताओं के उत्पाद दिखाता है। कोई नकली या नमूना सूची नहीं दिखाई जाती।',
    addToCart: 'कार्ट में जोड़ें',
    compare: 'तुलना करें',
    comparing: 'तुलना में',
    viewDetails: 'विवरण व लाइसेंस',
    confirmOrderCheckbox:
      'मैंने उत्पाद विवरण, जीएसटी, डिलीवरी शुल्क और कुल राशि की जाँच कर ली है और ऑर्डर की पुष्टि करता/करती हूँ।',
    placeOrderBtn: 'ऑर्डर की पुष्टि करें',
    recordOrganicAppBtn: 'खेत में उपयोग दर्ज करें (GC-14)',
    reportIssueBtn: 'गुणवत्ता / डिलीवरी शिकायत दर्ज करें',
    sandboxNotice:
      'सैंडबॉक्स भुगतान मोड सक्रिय है (PAYMENT_LIVE_MODE_ENABLED=false)। कोई वास्तविक धन लेनदेन नहीं होता।',
    organicDisclaimer:
      'PGS-India / NPOP पात्रता स्वतंत्र रूप से सत्यापित होती है। खरीद से खेत में उपयोग अपने-आप दर्ज नहीं होता और प्रमाणन स्थिति नहीं बदलती।',
  },
  mr: {
    title: 'कृषी निविष्ठा बाजारपेठ (Agri Inputs)',
    subtitle:
      'प्रमाणित विक्रेते व एफपीओंकडून बियाणे, सेंद्रिय खत, गांडूळ खत, जिवाणू खते व इतर कृषी निविष्ठा थेट शोधा आणि खरेदी करा.',
    tabBrowse: 'निविष्ठा शोधा',
    tabCartOrders: 'कार्ट व ऑर्डर्स',
    tabFpoBulk: 'FPO घाऊक खरेदी',
    tabSeller: 'विक्रेता पोर्टल',
    tabAdmin: 'प्रशासन व पडताळणी',
    searchPlaceholder: 'बियाणे, गांडूळ खत, निंबोळी पेंड, ब्रँड किंवा विक्रेता शोधा...',
    voiceSearchLabel: 'बोलून शोधा',
    allCategories: 'सर्व वर्गवारी',
    emptyCatalogTitle: 'अद्याप कोणतीही प्रमाणित निविष्ठा प्रकाशित नाही',
    emptyCatalogBody:
      'कृषीसेतू केवळ वैध परवाना आणि मंजूर कागदपत्रे असलेल्या प्रमाणित विक्रेत्यांची उत्पादने दाखवते. कोणतीही नमुना किंवा खोटी यादी दाखवली जात नाही.',
    addToCart: 'कार्टमध्ये जोडा',
    compare: 'तुलना करा',
    comparing: 'तुलनेत आहे',
    viewDetails: 'तपशील व परवाने',
    confirmOrderCheckbox:
      'मी उत्पादनाचा तपशील, जीएसटी, वाहतूक खर्च आणि एकूण रक्कम तपासली आहे व ऑर्डर निश्चित करत आहे.',
    placeOrderBtn: 'ऑर्डर निश्चित करा',
    recordOrganicAppBtn: 'शेतात वापर नोंदवा (GC-14)',
    reportIssueBtn: 'दर्जा / डिलिव्हरी तक्रार नोंदवा',
    sandboxNotice:
      'सँडबॉक्स पेमेंट मोड सुरू आहे (PAYMENT_LIVE_MODE_ENABLED=false). कोणतेही वास्तविक आर्थिक व्यवहार होत नाहीत.',
    organicDisclaimer:
      'PGS-India / NPOP पात्रता स्वतंत्रपणे पडताळली जाते. खरेदी केल्याने शेतातील वापर आपोआप नोंदवला जात नाही किंवा प्रमाणपत्र स्थिती बदलत नाही.',
  },
};

function formatInrFromPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatEligibilityLabel(status: OrganicSchemeEligibilityStatus): string {
  switch (status) {
    case 'PERMITTED_VERIFIED':
      return 'Permitted (Verified)';
    case 'RESTRICTED_VERIFIED':
      return 'Restricted (Verified)';
    case 'NOT_PERMITTED_VERIFIED':
      return 'Not Permitted';
    default:
      return 'Under Review / Unverified';
  }
}

export const AgriInputsMarketplaceSection: React.FC<AgriInputsMarketplaceSectionProps> = ({
  session,
  apiClient,
  locale,
  isOnline,
  farms,
  parcels,
  plots,
  onBackToHome,
}) => {
  const c = COPY[locale];
  const [activeTab, setActiveTab] = useState<InputsSubTab>('BROWSE');
  const [loading, setLoading] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Core data
  const [categories, setCategories] = useState<readonly AgriInputCategoryDto[]>([]);
  const [products, setProducts] = useState<readonly AgriInputProductDto[]>([]);
  const [cart, setCart] = useState<AgriInputCartSummaryDto>({
    items: [],
    subtotalPaise: 0,
    gstPaise: 0,
    deliveryPaise: 0,
    grandTotalPaise: 0,
  });
  const [orders, setOrders] = useState<readonly AgriInputOrderSummaryDto[]>([]);
  const [complaints, setComplaints] = useState<readonly AgriInputComplaintDto[]>([]);
  const [bulkRfqs, setBulkRfqs] = useState<readonly AgriInputBulkRfqDto[]>([]);
  const [farmerGroups, setFarmerGroups] = useState<readonly FarmerGroupProfileDto[]>([]);
  const [sellerProfile, setSellerProfile] = useState<AgriInputSellerProfileDto | null>(null);
  const [sellerProducts, setSellerProducts] = useState<readonly AgriInputProductDto[]>([]);
  const [adminOverview, setAdminOverview] = useState<AdminGovernanceOverviewDto | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);

  // Discovery filters & comparison
  const [selectedCategoryCode, setSelectedCategoryCode] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [sellerTypeFilter, setSellerTypeFilter] = useState('');
  const [pgsFilter, setPgsFilter] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [detailProduct, setDetailProduct] = useState<AgriInputProductDto | null>(null);
  const [isListeningVoice, setIsListeningVoice] = useState(false);

  // Checkout state
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState<
    'LOCAL_DELIVERY_POSSIBLE' | 'FARM_GATE_PICKUP' | 'BUYER_ARRANGED_TRANSPORT'
  >('LOCAL_DELIVERY_POSSIBLE');
  const [confirmPurchaseChecked, setConfirmPurchaseChecked] = useState(false);

  // Modals: Record Organic Field Application & Report Complaint
  const [organicOrderModal, setOrganicOrderModal] = useState<AgriInputOrderSummaryDto | null>(null);
  const [orgFarmId, setOrgFarmId] = useState(farms[0]?.farmId ?? '');
  const [orgParcelId, setOrgParcelId] = useState('');
  const [orgPlotId, setOrgPlotId] = useState('');
  const [orgDate, setOrgDate] = useState(new Date().toISOString().slice(0, 10));
  const [orgQty, setOrgQty] = useState('1');
  const [orgUnit, setOrgUnit] = useState('KG');
  const [orgMethod, setOrgMethod] = useState('Soil Application');
  const [orgNotes, setOrgNotes] = useState('');
  const [orgConfirmed, setOrgConfirmed] = useState(false);

  const [complaintOrderModal, setComplaintOrderModal] = useState<AgriInputOrderSummaryDto | null>(null);
  const [cmpCategory, setCmpCategory] = useState<AgriInputComplaintCategory>('QUALITY_ISSUE');
  const [cmpBatch, setCmpBatch] = useState('');
  const [cmpDesc, setCmpDesc] = useState('');
  const [cmpMarkDisputed, setCmpMarkDisputed] = useState(false);

  // Seller onboarding form state
  const [sellerType, setSellerType] = useState<AgriInputSellerType>('MANUFACTURER');
  const [businessName, setBusinessName] = useState('');
  const [contactPersonName, setContactPersonName] = useState(session.displayName || '');
  const [contactPhone, setContactPhone] = useState(session.phoneE164 || '');
  const [gstinInput, setGstinInput] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [sellerDistrict, setSellerDistrict] = useState('');
  const [sellerStateCode, setSellerStateCode] = useState('MH');

  // Licence form state
  const [licType, setLicType] = useState<AgriInputLicenceType>('FERTILISER_LICENCE');
  const [licNumber, setLicNumber] = useState('');
  const [licAuthority, setLicAuthority] = useState('');
  const [licValidFrom, setLicValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const [licValidUntil, setLicValidUntil] = useState(
    new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10)
  );

  // Product creation form state
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodManufacturer, setProdManufacturer] = useState('');
  const [prodComposition, setProdComposition] = useState('');
  const [prodDescription, setProdDescription] = useState('');
  const [prodPackValue, setProdPackValue] = useState('5');
  const [prodPackUnit, setProdPackUnit] = useState<AgriInputPackUnit>('KG');
  const [prodPriceInr, setProdPriceInr] = useState('450');
  const [prodStock, setProdStock] = useState('25');
  const [prodBatch, setProdBatch] = useState('');
  const [prodMfgDate, setProdMfgDate] = useState(new Date().toISOString().slice(0, 10));
  const [prodExpDate, setProdExpDate] = useState(
    new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10)
  );
  const [prodOrganicMarketing, setProdOrganicMarketing] = useState(false);
  const [prodSpecValues, setProdSpecValues] = useState<Record<string, string>>({});

  // FPO Bulk RFQ state
  const [rfqGroupId, setRfqGroupId] = useState('');
  const [rfqProductId, setRfqProductId] = useState('');
  const [rfqMemberName, setRfqMemberName] = useState(session.displayName || 'Member Farmer');
  const [rfqMemberPacks, setRfqMemberPacks] = useState('10');
  const [rfqMemberConsent, setRfqMemberConsent] = useState(true);
  const [rfqDeliveryAddr, setRfqDeliveryAddr] = useState('');

  const showSuccess = (msg: string) => {
    setBannerError(null);
    setBannerSuccess(msg);
  };
  const showError = (err: unknown) => {
    setBannerSuccess(null);
    setBannerError(err instanceof Error ? err.message : 'Request failed. Please try again.');
  };

  const refreshMarketplace = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, discovered, cartData, orderData, complaintData, rfqData, sellerData] =
        await Promise.all([
          apiClient.listAgriInputCategories(),
          apiClient.discoverAgriInputProducts({
            categoryCode: selectedCategoryCode || undefined,
            search: searchQuery || undefined,
            stateCode: stateFilter || undefined,
            sellerType: sellerTypeFilter || undefined,
            pgsStatus: pgsFilter || undefined,
            inStockOnly,
          }),
          apiClient.getAgriInputCart(session),
          apiClient.listAgriInputOrders(session, 'ALL'),
          apiClient.listAgriInputComplaints(session),
          apiClient.listAgriInputBulkRfqs(session),
          apiClient.getMyAgriInputSellerProfile(session),
        ]);

      setCategories(cats);
      if (!prodCategoryId && cats[0]) setProdCategoryId(cats[0].id);
      setProducts(discovered);
      setCart(cartData);
      setOrders(orderData);
      setComplaints(complaintData);
      setBulkRfqs(rfqData);
      setSellerProfile(sellerData);
      if (sellerData) {
        setBusinessName(sellerData.businessName);
        setSellerType(sellerData.sellerType);
        setContactPersonName(sellerData.contactPersonName);
        setContactPhone(sellerData.contactPhoneE164);
        setGstinInput(sellerData.gstin ?? '');
        setBusinessAddress(sellerData.businessAddress);
        setSellerDistrict(sellerData.district);
        setSellerStateCode(sellerData.stateCode);
        const myProds = await apiClient.listMyAgriInputProducts(session);
        setSellerProducts(myProds);
      }

      try {
        const certDash = await apiClient.getOrganicCertificationDashboard(session);
        setFarmerGroups(certDash.myGroups ?? []);
        if (!rfqGroupId && certDash.myGroups?.[0]) {
          setRfqGroupId(certDash.myGroups[0].id);
        }
      } catch {
        // Optional GC-14 group list
      }

      try {
        const adm = await apiClient.getAgriInputsAdminOverview(session);
        setAdminOverview(adm);
        setIsAdminUser(true);
      } catch {
        setIsAdminUser(false);
      }
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  }, [
    apiClient,
    inStockOnly,
    pgsFilter,
    prodCategoryId,
    rfqGroupId,
    searchQuery,
    selectedCategoryCode,
    sellerTypeFilter,
    session,
    stateFilter,
  ]);

  useEffect(() => {
    void refreshMarketplace();
  }, [refreshMarketplace]);

  const selectedCategoryObj = useMemo(
    () => categories.find((cat) => cat.id === prodCategoryId) ?? null,
    [categories, prodCategoryId]
  );

  const comparedProducts = useMemo(
    () => products.filter((p) => compareIds.includes(p.id)),
    [products, compareIds]
  );

  const localizedCategoryName = (cat: AgriInputCategoryDto): string => {
    if (locale === 'hi') return cat.categoryNameHi || cat.categoryName;
    if (locale === 'mr') return cat.categoryNameMr || cat.categoryName;
    return cat.categoryName;
  };

  const triggerVoiceSearch = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void }; webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void } })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void } })
        .webkitSpeechRecognition;
    if (!SpeechRec) {
      showError(new Error('Voice recognition is not supported in this browser. Type your search query instead.'));
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
    setIsListeningVoice(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript) setSearchQuery(transcript.trim());
    };
    recognition.onend = () => setIsListeningVoice(false);
    recognition.start();
  };

  const handleAddToCart = async (product: AgriInputProductDto) => {
    try {
      const updated = await apiClient.upsertAgriInputCartItem(session, {
        productId: product.id,
        quantityPacks: product.minOrderQuantity,
      });
      setCart(updated);
      showSuccess(`Added ${product.minOrderQuantity} pack(s) of "${product.productName}" to cart.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleCheckoutCart = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const placed = await apiClient.checkoutAgriInputOrder(session, {
        fromCart: true,
        deliveryLocationLabel: deliveryLocation,
        deliveryTerms,
        farmerConfirmedOrder: confirmPurchaseChecked,
      });
      setConfirmPurchaseChecked(false);
      showSuccess(`Placed ${placed.length} order(s): ${placed.map((o) => o.orderReference).join(', ')}`);
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  const handleRecordOrganicApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organicOrderModal) return;
    try {
      await apiClient.recordOrganicApplicationFromInputOrder(session, organicOrderModal.id, {
        farmId: orgFarmId,
        landParcelId: orgParcelId || undefined,
        plotId: orgPlotId || undefined,
        applicationDate: orgDate,
        quantity: Number(orgQty),
        unit: orgUnit,
        applicationMethod: orgMethod,
        notes: orgNotes || undefined,
        farmerConfirmedApplication: orgConfirmed,
      });
      setOrganicOrderModal(null);
      setOrgConfirmed(false);
      showSuccess('Field application recorded in GC-14 Organic Input Register with purchase traceability.');
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaintOrderModal) return;
    try {
      const created = await apiClient.createAgriInputComplaint(session, {
        orderId: complaintOrderModal.id,
        complaintCategory: cmpCategory,
        batchNumber: cmpBatch || undefined,
        description: cmpDesc,
        markOrderDisputed: cmpMarkDisputed,
      });
      setComplaintOrderModal(null);
      setCmpDesc('');
      showSuccess(`Complaint ${created.complaintReference} submitted for compliance investigation.`);
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  const handleSaveSellerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = await apiClient.upsertAgriInputSellerProfile(session, {
        sellerType,
        businessName,
        contactPersonName,
        contactPhoneE164: contactPhone,
        gstin: gstinInput || undefined,
        businessAddress,
        district: sellerDistrict,
        stateCode: sellerStateCode,
        operatingStates: [sellerStateCode],
      });
      setSellerProfile(saved);
      showSuccess(`Seller profile "${saved.businessName}" saved (${saved.verificationStatus}).`);
    } catch (err) {
      showError(err);
    }
  };

  const handleAddLicence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellerProfile) return;
    try {
      await apiClient.addAgriInputSellerLicence(session, {
        sellerProfileId: sellerProfile.id,
        licenceType: licType,
        licenceNumber: licNumber,
        issuingAuthority: licAuthority,
        applicableStateCode: sellerProfile.stateCode,
        validFrom: licValidFrom,
        validUntil: licValidUntil,
      });
      setLicNumber('');
      setLicAuthority('');
      showSuccess('Statutory licence added for verification.');
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  const handleUploadDocFile = async (
    entityType: 'SELLER_PROFILE' | 'PRODUCT',
    entityId: string,
    documentType: AgriInputDocumentType,
    file: File
  ) => {
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await apiClient.uploadAgriInputDocument(session, {
        entityType,
        entityId,
        documentType,
        documentTitle: file.name,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        contentBase64: base64,
      });
      showSuccess(`Private compliance document "${file.name}" uploaded securely.`);
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellerProfile || !prodCategoryId) return;
    try {
      const saved = await apiClient.upsertAgriInputProduct(session, {
        sellerProfileId: sellerProfile.id,
        categoryId: prodCategoryId,
        skuCode: prodSku,
        productName: prodName,
        brandName: prodBrand,
        manufacturerName: prodManufacturer,
        compositionText: prodComposition,
        description: prodDescription,
        specifications: prodSpecValues,
        packSizeValue: Number(prodPackValue),
        packSizeUnit: prodPackUnit,
        packSizeLabel: `${prodPackValue} ${prodPackUnit}`,
        unitPricePaise: Math.round(Number(prodPriceInr) * 100),
        availableStockUnits: Math.round(Number(prodStock)),
        batchNumber: prodBatch || undefined,
        manufacturingDate: prodMfgDate || undefined,
        expiryDate: prodExpDate || undefined,
        sellerClaimsOrganicMarketing: prodOrganicMarketing,
      });
      setProdSku('');
      setProdName('');
      showSuccess(`Product "${saved.productName}" saved as DRAFT. Upload required compliance documents before submitting for review.`);
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateBulkRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiClient.createAgriInputBulkRfq(session, {
        farmerGroupId: rfqGroupId,
        productId: rfqProductId,
        deliveryLocationLabel: rfqDeliveryAddr,
        memberAggregations: [
          {
            memberUserId: session.userId,
            memberName: rfqMemberName,
            requestedPacks: Math.max(1, Math.round(Number(rfqMemberPacks))),
            consentRecorded: rfqMemberConsent,
          },
        ],
      });
      setRfqDeliveryAddr('');
      showSuccess(`FPO bulk RFQ ${created.rfqReference} submitted for ${created.totalRequestedPacks} packs.`);
      await refreshMarketplace();
    } catch (err) {
      showError(err);
    }
  };

  return (
    <section className="space-y-6" data-testid="agri-inputs-marketplace-section">
      {/* Page Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
            KrishiSetu Inputs · Separate from Produce Marketplace
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {c.title}
          </h1>
          <p className="max-w-3xl text-sm text-slate-600">{c.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onBackToHome}
          className="min-h-[44px] self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:self-auto"
        >
          ← Dashboard
        </button>
      </div>

      {/* Notices */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">Organic Scheme Rule: </span>
          {c.organicDisclaimer}
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <span className="font-semibold">Financial Safety: </span>
          {c.sandboxNotice}
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You are offline. Browsing cached catalog data; checkout and compliance uploads require connectivity.
        </div>
      )}
      {bannerError && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError(null)} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {bannerSuccess && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>{bannerSuccess}</span>
          <button type="button" onClick={() => setBannerSuccess(null)} aria-label="Dismiss notice">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'BROWSE', label: c.tabBrowse, icon: Sprout },
            {
              id: 'CART_ORDERS',
              label: `${c.tabCartOrders} (${cart.items.length})`,
              icon: ShoppingCart,
            },
            { id: 'FPO_BULK', label: c.tabFpoBulk, icon: Users },
            { id: 'SELLER', label: c.tabSeller, icon: Building2 },
            ...(isAdminUser ? [{ id: 'ADMIN' as const, label: c.tabAdmin, icon: ShieldCheck }] : []),
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`agri-inputs-tab-${tab.id.toLowerCase()}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-emerald-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: FARMER DISCOVERY, CATEGORY BROWSING & COMPARISON              */}
      {/* ==================================================================== */}
      {activeTab === 'BROWSE' && (
        <div className="space-y-6">
          {/* Search & Filters */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={c.searchPlaceholder}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={triggerVoiceSearch}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium ${
                  isListeningVoice
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Mic className="h-4 w-4" />
                {c.voiceSearchLabel}
              </button>
            </div>

            {/* Category Selector Row */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategoryCode('')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  selectedCategoryCode === ''
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {c.allCategories}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryCode(cat.categoryCode)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    selectedCategoryCode === cat.categoryCode
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {localizedCategoryName(cat)}
                </button>
              ))}
            </div>

            {/* Secondary Filter Bar */}
            <div className="grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value.toUpperCase())}
                placeholder="State Code (e.g. MH, PB)"
                className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
              />
              <select
                value={sellerTypeFilter}
                onChange={(e) => setSellerTypeFilter(e.target.value)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
              >
                <option value="">All Seller Types</option>
                <option value="MANUFACTURER">Manufacturer</option>
                <option value="AUTHORISED_DEALER_DISTRIBUTOR">Authorised Dealer / Distributor</option>
                <option value="AGRI_INPUT_RETAILER">Agri-Input Retailer</option>
                <option value="FPO_COOPERATIVE">FPO / Cooperative</option>
                <option value="ELIGIBLE_FARMER_PRODUCER">Eligible Farmer Producer</option>
              </select>
              <select
                value={pgsFilter}
                onChange={(e) => setPgsFilter(e.target.value)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
              >
                <option value="">Any PGS-India Eligibility</option>
                <option value="PERMITTED_VERIFIED">PGS-India Permitted (Verified)</option>
                <option value="RESTRICTED_VERIFIED">PGS-India Restricted (Verified)</option>
                <option value="UNKNOWN_UNDER_REVIEW">Under Review</option>
              </select>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                />
                In-stock only
              </label>
            </div>
          </div>

          {/* Comparison Strip */}
          {comparedProducts.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Scale className="h-4 w-4 text-emerald-800" />
                  Side-by-Side Comparison ({comparedProducts.length}/3)
                </h2>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Clear comparison
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4 font-medium">Attribute</th>
                      {comparedProducts.map((p) => (
                        <th key={p.id} className="py-2 pr-4 font-semibold text-slate-900">
                          {p.productName} ({p.packSizeLabel})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    <tr>
                      <td className="py-2 pr-4 text-slate-500">Total / Pack (incl. GST & Delivery)</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="py-2 pr-4 font-semibold tabular-nums text-slate-900">
                          {formatInrFromPaise(p.estimatedTotalPerPackPaise)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-500">Composition</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="py-2 pr-4">{p.compositionText}</td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-500">PGS-India / NPOP Status</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="py-2 pr-4">
                          PGS: {formatEligibilityLabel(p.pgsIndiaEligibilityStatus)} · NPOP:{' '}
                          {formatEligibilityLabel(p.npopEligibilityStatus)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-500">Available Stock / Batch</td>
                      {comparedProducts.map((p) => (
                        <td key={p.id} className="py-2 pr-4 tabular-nums">
                          {p.availableStockUnits} packs · Batch {p.batchNumber ?? 'N/A'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Product Grid */}
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading verified agricultural inputs…</p>
          ) : products.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center space-y-2">
              <Package className="mx-auto h-8 w-8 text-slate-400" />
              <h3 className="text-base font-semibold text-slate-900">{c.emptyCatalogTitle}</h3>
              <p className="mx-auto max-w-xl text-sm text-slate-600">{c.emptyCatalogBody}</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => {
                const isCompared = compareIds.includes(product.id);
                return (
                  <article
                    key={product.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-medium text-emerald-900">{product.categoryName}</span>
                        <span className="tabular-nums">{product.packSizeLabel}</span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">{product.productName}</h3>
                      <p className="text-xs text-slate-600">
                        {product.brandName} · Mfg: {product.manufacturerName}
                      </p>
                      <p className="line-clamp-2 text-xs text-slate-700">{product.compositionText}</p>

                      {/* Verified Seller & Scheme Metadata (Unboxed typography) */}
                      <div className="border-t border-slate-100 pt-2 text-xs text-slate-600 space-y-1">
                        <div className="flex items-center gap-1.5 text-slate-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                          <span className="font-medium">{product.sellerSummary?.businessName}</span>
                          <span className="text-slate-500">
                            ({product.sellerSummary?.district}, {product.sellerSummary?.stateCode})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          PGS-India: <strong className="text-slate-800">{formatEligibilityLabel(product.pgsIndiaEligibilityStatus)}</strong>{' '}
                          · NPOP: <strong className="text-slate-800">{formatEligibilityLabel(product.npopEligibilityStatus)}</strong>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Stock: {product.availableStockUnits} packs · MOQ: {product.minOrderQuantity} · Batch:{' '}
                          {product.batchNumber ?? '—'}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 border-t border-slate-100 pt-3">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <div className="text-lg font-bold tabular-nums text-slate-900">
                            {formatInrFromPaise(product.unitPricePaise)}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            + {(product.gstRateBps / 100).toFixed(1)}% GST · Est. Total{' '}
                            {formatInrFromPaise(product.estimatedTotalPerPackPaise)}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleAddToCart(product)}
                          disabled={product.availableStockUnits < product.minOrderQuantity}
                          className="flex-1 min-h-[40px] rounded-lg bg-emerald-900 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-300"
                        >
                          {c.addToCart}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailProduct(product)}
                          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {c.viewDetails}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCompareIds((prev) =>
                              prev.includes(product.id)
                                ? prev.filter((id) => id !== product.id)
                                : prev.length < 3
                                  ? [...prev, product.id]
                                  : prev
                            )
                          }
                          className={`min-h-[40px] rounded-lg border px-3 py-2 text-xs font-medium ${
                            isCompared
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {isCompared ? c.comparing : c.compare}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: CART, EXPLICIT CHECKOUT, ORDERS & GC-14 EVIDENCE RECORDING    */}
      {/* ==================================================================== */}
      {activeTab === 'CART_ORDERS' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Cart Panel */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Your Inputs Cart</h2>
              {cart.items.length === 0 ? (
                <p className="text-sm text-slate-500">Your cart is empty. Browse verified agricultural inputs to add packs.</p>
              ) : (
                <>
                  <div className="divide-y divide-slate-100">
                    {cart.items.map((item) => (
                      <div key={item.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                        <div>
                          <div className="font-medium text-slate-900">{item.productName}</div>
                          <div className="text-xs text-slate-500">
                            {item.sellerBusinessName} · {item.packSizeLabel} × {item.quantityPacks}
                          </div>
                          <div className="mt-1 text-xs tabular-nums text-slate-700">
                            Subtotal {formatInrFromPaise(item.lineSubtotalPaise)} + GST{' '}
                            {formatInrFromPaise(item.lineGstPaise)} + Delivery{' '}
                            {formatInrFromPaise(item.lineDeliveryPaise)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold tabular-nums text-slate-900">
                            {formatInrFromPaise(item.lineTotalPaise)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void apiClient
                                .removeAgriInputCartItem(session, item.productId)
                                .then(setCart)
                                .catch(showError)
                            }
                            className="mt-1 text-xs text-red-700 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Transparent Breakdown */}
                  <div className="space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-700 tabular-nums">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{formatInrFromPaise(cart.subtotalPaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Applicable GST</span>
                      <span>{formatInrFromPaise(cart.gstPaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Delivery Charges</span>
                      <span>{formatInrFromPaise(cart.deliveryPaise)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                      <span>Total Payable</span>
                      <span>{formatInrFromPaise(cart.grandTotalPaise)}</span>
                    </div>
                  </div>

                  <form onSubmit={handleCheckoutCart} className="space-y-3 border-t border-slate-200 pt-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Delivery Village / Address *
                      </label>
                      <input
                        type="text"
                        required
                        value={deliveryLocation}
                        onChange={(e) => setDeliveryLocation(e.target.value)}
                        placeholder="Village, Taluka, District, Pincode"
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Delivery Option</label>
                      <select
                        value={deliveryTerms}
                        onChange={(e) =>
                          setDeliveryTerms(
                            e.target.value as
                              | 'LOCAL_DELIVERY_POSSIBLE'
                              | 'FARM_GATE_PICKUP'
                              | 'BUYER_ARRANGED_TRANSPORT'
                          )
                        }
                        className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                      >
                        <option value="LOCAL_DELIVERY_POSSIBLE">Supplier Delivery</option>
                        <option value="FARM_GATE_PICKUP">Pickup from Seller / Dealer</option>
                        <option value="BUYER_ARRANGED_TRANSPORT">Buyer-Arranged Transport</option>
                      </select>
                    </div>
                    <label className="flex items-start gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={confirmPurchaseChecked}
                        onChange={(e) => setConfirmPurchaseChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                      />
                      <span>{c.confirmOrderCheckbox}</span>
                    </label>
                    <button
                      type="submit"
                      disabled={!confirmPurchaseChecked || !deliveryLocation.trim()}
                      className="min-h-[44px] w-full rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-300"
                    >
                      {c.placeOrderBtn}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>

          {/* Orders & Complaints List */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">
                Agricultural Inputs Orders ({orders.length})
              </h2>
              {orders.length === 0 ? (
                <p className="text-sm text-slate-500">No agricultural input orders yet.</p>
              ) : (
                <div className="space-y-3">
                  {orders.map((ord) => {
                    const isBuyer = ord.buyerTenantId === session.tenantId;
                    return (
                      <div key={ord.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {ord.orderReference} · {ord.invoiceNumber ?? 'Pending Invoice'}
                            </div>
                            <div className="text-xs text-slate-600">
                              Supplier: {ord.sellerBusinessName} · Type: {ord.inputOrderType}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-sm font-bold tabular-nums text-slate-900">
                              {formatInrFromPaise(ord.totalOrderPaise)}
                            </div>
                            <div className="text-xs font-medium text-emerald-800">
                              {ord.orderStatus} · {ord.financialStatus}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-700">
                          {ord.lineItems.map((li) => (
                            <div key={li.id} className="flex justify-between">
                              <span>
                                {li.productName} ({li.packSizeLabel ?? li.unit}) × {li.quantityPacks} · Batch{' '}
                                {li.batchNumber ?? '—'}
                              </span>
                              <span className="tabular-nums">₹{li.lineSubtotalInr.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                            <Truck className="h-3.5 w-3.5" />
                            Shipments: {ord.shipmentsCount} ({ord.latestShipmentStatus ?? 'Not dispatched'})
                          </span>
                          {isBuyer && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setOrganicOrderModal(ord);
                                  setOrgFarmId(farms[0]?.farmId ?? '');
                                  setOrgConfirmed(false);
                                }}
                                className="min-h-[36px] rounded-md border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
                              >
                                {c.recordOrganicAppBtn}
                                {ord.recordedOrganicApplicationsCount > 0
                                  ? ` (${ord.recordedOrganicApplicationsCount} logged)`
                                  : ''}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setComplaintOrderModal(ord);
                                  setCmpBatch(ord.lineItems[0]?.batchNumber ?? '');
                                }}
                                className="min-h-[36px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {c.reportIssueBtn}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {complaints.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Product Quality Complaints ({complaints.length})
                </h3>
                {complaints.map((cmp) => (
                  <div key={cmp.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                    <div className="flex justify-between font-medium text-slate-900">
                      <span>
                        {cmp.complaintReference} · {cmp.complaintCategory}
                      </span>
                      <span className="text-amber-800">{cmp.investigationStatus}</span>
                    </div>
                    <p className="text-slate-700">{cmp.description}</p>
                    <p className="text-slate-500">
                      Batch: {cmp.batchNumber ?? '—'} · Invoice: {cmp.invoiceNumber ?? '—'} · Authority Counterfeit Confirmed:{' '}
                      {cmp.confirmedCounterfeitByAuthority ? 'Yes' : 'No (Investigation Only)'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: FPO / FARMER GROUP BULK PROCUREMENT                           */}
      {/* ==================================================================== */}
      {activeTab === 'FPO_BULK' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateBulkRfq}
            className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Create FPO Bulk Procurement RFQ</h2>
              <p className="text-xs text-slate-600">
                Only authorised FPO administrators, group leaders, or coordinators can initiate group purchases, and explicit member consent is required for every aggregated quantity.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Farmer Group / FPO *</label>
              <select
                required
                value={rfqGroupId}
                onChange={(e) => setRfqGroupId(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Farmer Group (from GC-14)</option>
                {farmerGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.groupName} ({g.districtName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Published Input Product *</label>
              <select
                required
                value={rfqProductId}
                onChange={(e) => setRfqProductId(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Verified Input Product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productName} ({p.packSizeLabel}) — {formatInrFromPaise(p.unitPricePaise)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Member Name *</label>
                <input
                  type="text"
                  required
                  value={rfqMemberName}
                  onChange={(e) => setRfqMemberName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Aggregated Packs *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={rfqMemberPacks}
                  onChange={(e) => setRfqMemberPacks(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">FPO Delivery Point *</label>
              <input
                type="text"
                required
                value={rfqDeliveryAddr}
                onChange={(e) => setRfqDeliveryAddr(e.target.value)}
                placeholder="FPO Godown / Collection Centre Address"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={rfqMemberConsent}
                onChange={(e) => setRfqMemberConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              <span>Explicit member quantity and budget consent recorded for this bulk enquiry.</span>
            </label>
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Submit Bulk RFQ to Supplier
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Bulk RFQs & Supplier Quotations ({bulkRfqs.length})
            </h2>
            {bulkRfqs.length === 0 ? (
              <p className="text-sm text-slate-500">No FPO bulk RFQs found for your workspace.</p>
            ) : (
              <div className="space-y-3">
                {bulkRfqs.map((rfq) => (
                  <div key={rfq.id} className="rounded-lg border border-slate-200 p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-900">
                        {rfq.rfqReference} · {rfq.productName ?? rfq.productId}
                      </span>
                      <span className="font-medium text-emerald-800">{rfq.rfqStatus}</span>
                    </div>
                    <div className="text-slate-600">
                      Total Packs: {rfq.totalRequestedPacks} · Delivery: {rfq.deliveryLocationLabel}
                    </div>
                    {rfq.quotations.map((q) => (
                      <div key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 p-2.5">
                        <div>
                          <div className="font-medium text-slate-900">
                            {q.quotationReference} (v{q.versionNumber}) — {formatInrFromPaise(q.totalPayablePaise)}
                          </div>
                          <div className="text-slate-600">
                            {q.offeredPacks} packs @ {formatInrFromPaise(q.offeredUnitPricePaise)} · Status: {q.quotationStatus}
                          </div>
                        </div>
                        {rfq.buyerTenantId === session.tenantId && q.quotationStatus === 'SUBMITTED' && (
                          <button
                            type="button"
                            onClick={() =>
                              void apiClient
                                .acceptAgriInputBulkQuotation(session, q.id)
                                .then((ord) => {
                                  showSuccess(`Converted bulk quotation to unified order ${ord.orderReference}.`);
                                  return refreshMarketplace();
                                })
                                .catch(showError)
                            }
                            className="rounded-md bg-emerald-900 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                          >
                            Accept & Create Order
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: SELLER ONBOARDING, LICENCES, DOCUMENTS & CATALOGUE            */}
      {/* ==================================================================== */}
      {activeTab === 'SELLER' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Seller Profile & Licences */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleSaveSellerProfile}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Seller Profile & Verification</h2>
                {sellerProfile && (
                  <span className="text-xs font-semibold text-emerald-800">
                    {sellerProfile.verificationStatus}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                GSTIN is optional. Aadhaar is never required. Upload statutory licences before submitting for verification.
              </p>
              <select
                value={sellerType}
                onChange={(e) => setSellerType(e.target.value as AgriInputSellerType)}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="MANUFACTURER">Manufacturer</option>
                <option value="AUTHORISED_DEALER_DISTRIBUTOR">Authorised Dealer / Distributor</option>
                <option value="AGRI_INPUT_RETAILER">Agri-Input Retailer</option>
                <option value="FPO_COOPERATIVE">FPO / Cooperative</option>
                <option value="ELIGIBLE_FARMER_PRODUCER">Eligible Farmer / Group Producer</option>
              </select>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Business / FPO Name *"
                className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={contactPersonName}
                  onChange={(e) => setContactPersonName(e.target.value)}
                  placeholder="Contact Person *"
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <input
                  type="text"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Phone (+91...) *"
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <input
                type="text"
                value={gstinInput}
                onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
                placeholder="GSTIN (Optional)"
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                type="text"
                required
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder="Registered Business Address *"
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={sellerDistrict}
                  onChange={(e) => setSellerDistrict(e.target.value)}
                  placeholder="District *"
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
                <input
                  type="text"
                  required
                  value={sellerStateCode}
                  onChange={(e) => setSellerStateCode(e.target.value.toUpperCase())}
                  placeholder="State Code (MH) *"
                  className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 min-h-[42px] rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Save Profile
                </button>
                {sellerProfile && ['DRAFT', 'REJECTED', 'EXPIRED'].includes(sellerProfile.verificationStatus) && (
                  <button
                    type="button"
                    onClick={() =>
                      void apiClient
                        .submitAgriInputSellerForVerification(session, sellerProfile.id)
                        .then((upd) => {
                          setSellerProfile(upd);
                          showSuccess('Seller profile submitted for admin compliance review.');
                        })
                        .catch(showError)
                    }
                    className="min-h-[42px] rounded-lg bg-emerald-900 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Submit for Verification
                  </button>
                )}
              </div>
            </form>

            {sellerProfile && (
              <form
                onSubmit={handleAddLicence}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <h3 className="text-sm font-semibold text-slate-900">
                  Statutory Licences ({sellerProfile.licences.length})
                </h3>
                {sellerProfile.licences.map((lic) => (
                  <div key={lic.id} className="rounded border border-slate-100 bg-slate-50 p-2.5 text-xs">
                    <div className="font-medium text-slate-900">
                      {lic.licenceType} · {lic.licenceNumber}
                    </div>
                    <div className="text-slate-600">
                      {lic.issuingAuthority} · Valid till {lic.validUntil} ·{' '}
                      <strong>{lic.isCurrentlyExpired ? 'EXPIRED' : lic.verificationStatus}</strong>
                    </div>
                  </div>
                ))}
                <select
                  value={licType}
                  onChange={(e) => setLicType(e.target.value as AgriInputLicenceType)}
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="FERTILISER_LICENCE">Fertiliser Licence (FCO)</option>
                  <option value="SEED_LICENCE">Seed Licence</option>
                  <option value="INSECTICIDE_PESTICIDE_LICENCE">Insecticide / Biopesticide Licence</option>
                  <option value="DEALER_AUTHORISATION_LETTER">Authorised Dealer Letter</option>
                  <option value="FPO_COOPERATIVE_REGISTRATION">FPO / Cooperative Registration</option>
                  <option value="MANUFACTURING_LICENCE">Manufacturing Licence</option>
                </select>
                <input
                  type="text"
                  required
                  value={licNumber}
                  onChange={(e) => setLicNumber(e.target.value)}
                  placeholder="Licence / Registration Number *"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-xs"
                />
                <input
                  type="text"
                  required
                  value={licAuthority}
                  onChange={(e) => setLicAuthority(e.target.value)}
                  placeholder="Issuing Authority *"
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    required
                    value={licValidFrom}
                    onChange={(e) => setLicValidFrom(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2 text-xs"
                  />
                  <input
                    type="date"
                    required
                    value={licValidUntil}
                    onChange={(e) => setLicValidUntil(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] w-full rounded-lg border border-slate-900 bg-white px-3 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                >
                  Add Licence Record
                </button>
              </form>
            )}
          </div>

          {/* Product Catalogue Management */}
          <div className="lg:col-span-7 space-y-4">
            {sellerProfile && (
              <form
                onSubmit={handleCreateProduct}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <h2 className="text-base font-semibold text-slate-900">List Agricultural Input Product</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    required
                    value={prodCategoryId}
                    onChange={(e) => {
                      setProdCategoryId(e.target.value);
                      setProdSpecValues({});
                    }}
                    className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.categoryName}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    placeholder="SKU Code (e.g. VC-25KG-01) *"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Product Name *"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={prodBrand}
                    onChange={(e) => setProdBrand(e.target.value)}
                    placeholder="Brand Name *"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={prodManufacturer}
                    onChange={(e) => setProdManufacturer(e.target.value)}
                    placeholder="Manufacturer Name *"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={prodComposition}
                    onChange={(e) => setProdComposition(e.target.value)}
                    placeholder="Composition / Active Ingredients *"
                    className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>

                {/* Dynamic Mandatory Category Attributes */}
                {selectedCategoryObj && selectedCategoryObj.mandatoryAttributes.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-800">
                      Mandatory Attributes for {selectedCategoryObj.categoryName}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {selectedCategoryObj.mandatoryAttributes.map((attr) => (
                        <input
                          key={attr}
                          type="text"
                          value={prodSpecValues[attr] ?? ''}
                          onChange={(e) =>
                            setProdSpecValues((prev) => ({ ...prev, [attr]: e.target.value }))
                          }
                          placeholder={`${attr} *`}
                          className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                        />
                      ))}
                    </div>
                  </div>
                )}

                <textarea
                  required
                  rows={2}
                  value={prodDescription}
                  onChange={(e) => setProdDescription(e.target.value)}
                  placeholder="Product description, usage & safety notes *"
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                />

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={prodPackValue}
                    onChange={(e) => setProdPackValue(e.target.value)}
                    placeholder="Pack Size"
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                  <select
                    value={prodPackUnit}
                    onChange={(e) => setProdPackUnit(e.target.value as AgriInputPackUnit)}
                    className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="KG">KG</option>
                    <option value="GRAM">GRAM</option>
                    <option value="LITRE">LITRE</option>
                    <option value="MILLILITRE">ML</option>
                    <option value="PIECE_UNIT">PACK / UNIT</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    required
                    value={prodPriceInr}
                    onChange={(e) => setProdPriceInr(e.target.value)}
                    placeholder="Unit Price (INR)"
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    required
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    placeholder="Available Stock"
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={prodBatch}
                    onChange={(e) => setProdBatch(e.target.value)}
                    placeholder="Batch / Lot No."
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                  <input
                    type="date"
                    value={prodMfgDate}
                    onChange={(e) => setProdMfgDate(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2 text-xs"
                  />
                  <input
                    type="date"
                    value={prodExpDate}
                    onChange={(e) => setProdExpDate(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-slate-300 px-2 text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={prodOrganicMarketing}
                    onChange={(e) => setProdOrganicMarketing(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  Seller markets this input as organic (PGS-India / NPOP eligibility remains Under Review until independently verified)
                </label>

                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-emerald-900 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Save Draft Product
                </button>
              </form>
            )}

            {/* Seller's Product List */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Your Seller Catalogue ({sellerProducts.length})
              </h3>
              {sellerProducts.length === 0 ? (
                <p className="text-xs text-slate-500">No products in your seller catalogue yet.</p>
              ) : (
                sellerProducts.map((p) => (
                  <div key={p.id} className="rounded-lg border border-slate-200 p-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <div>
                        <span className="font-semibold text-slate-900">{p.productName}</span>{' '}
                        <span className="text-slate-500">({p.skuCode})</span>
                      </div>
                      <span className="font-semibold text-emerald-800">{p.listingStatus}</span>
                    </div>
                    <div className="text-slate-600 tabular-nums">
                      {formatInrFromPaise(p.unitPricePaise)} · Stock: {p.availableStockUnits} · Batch: {p.batchNumber ?? '—'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">
                        <FileText className="h-3.5 w-3.5" />
                        Upload Spec Sheet
                        <input
                          type="file"
                          accept=".pdf,image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadDocFile('PRODUCT', p.id, 'PRODUCT_SPEC_SHEET', f);
                          }}
                        />
                      </label>
                      {p.listingStatus === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() =>
                            void apiClient
                              .updateAgriInputProductLifecycle(session, p.id, {
                                targetStatus: 'PENDING_REVIEW',
                              })
                              .then(() => {
                                showSuccess(`Submitted "${p.productName}" for compliance review.`);
                                return refreshMarketplace();
                              })
                              .catch(showError)
                          }
                          className="rounded bg-emerald-900 px-3 py-1 font-medium text-white hover:bg-emerald-800"
                        >
                          Submit for Review
                        </button>
                      )}
                      {p.listingStatus === 'PUBLISHED' && (
                        <button
                          type="button"
                          onClick={() =>
                            void apiClient
                              .updateAgriInputProductLifecycle(session, p.id, {
                                targetStatus: 'PAUSED',
                              })
                              .then(() => refreshMarketplace())
                              .catch(showError)
                          }
                          className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700"
                        >
                          Pause
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: ADMIN GOVERNANCE & SUPPLIER QUALITY MONITORING                */}
      {/* ==================================================================== */}
      {activeTab === 'ADMIN' && isAdminUser && adminOverview && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Categories Configured</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {adminOverview.categories.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Registered Sellers</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {adminOverview.sellers.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Catalogue Products</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {adminOverview.products.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Quality Complaints</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                {adminOverview.complaints.length}
              </div>
            </div>
          </div>

          {/* Seller Verification Queue */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Seller & Licence Verification</h2>
            {adminOverview.sellers.length === 0 ? (
              <p className="text-sm text-slate-500">No seller applications registered yet.</p>
            ) : (
              adminOverview.sellers.map((s) => (
                <div key={s.id} className="rounded-lg border border-slate-200 p-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{s.businessName}</span> · {s.sellerType} ·{' '}
                      {s.district}, {s.stateCode}
                    </div>
                    <div className="flex gap-2">
                      <span className="font-semibold text-emerald-800">{s.verificationStatus}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void apiClient
                            .adminReviewAgriInputSeller(session, s.id, { verificationStatus: 'VERIFIED' })
                            .then(() => refreshMarketplace())
                            .catch(showError)
                        }
                        className="rounded bg-emerald-900 px-2.5 py-1 text-white"
                      >
                        Verify Seller
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void apiClient
                            .adminReviewAgriInputSeller(session, s.id, {
                              verificationStatus: 'SUSPENDED',
                              rejectionOrSuspensionReason: 'Suspended by marketplace governance',
                            })
                            .then(() => refreshMarketplace())
                            .catch(showError)
                        }
                        className="rounded border border-red-300 px-2.5 py-1 text-red-700"
                      >
                        Suspend
                      </button>
                    </div>
                  </div>
                  {s.licences.map((lic) => (
                    <div key={lic.id} className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5">
                      <span>
                        {lic.licenceType}: {lic.licenceNumber} (Valid till {lic.validUntil}) —{' '}
                        <strong>{lic.verificationStatus}</strong>
                      </span>
                      {lic.verificationStatus !== 'VERIFIED' && (
                        <button
                          type="button"
                          onClick={() =>
                            void apiClient
                              .adminReviewAgriInputLicence(session, lic.id, { verificationStatus: 'VERIFIED' })
                              .then(() => refreshMarketplace())
                              .catch(showError)
                          }
                          className="rounded border border-emerald-700 px-2 py-0.5 text-emerald-900"
                        >
                          Verify Licence
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>

          {/* Product Approval & Independent Organic Scheme Eligibility Review */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Product Compliance Approval & Scheme Eligibility Review
            </h2>
            {adminOverview.products.length === 0 ? (
              <p className="text-sm text-slate-500">No products submitted for review yet.</p>
            ) : (
              adminOverview.products.map((p) => (
                <div key={p.id} className="rounded-lg border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {p.productName} ({p.packSizeLabel}) — {p.listingStatus}
                    </div>
                    <div className="text-slate-600">
                      PGS-India: {p.pgsIndiaEligibilityStatus} · NPOP: {p.npopEligibilityStatus}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void apiClient
                          .adminReviewAgriInputProduct(session, p.id, { targetStatus: 'PUBLISHED' })
                          .then(() => refreshMarketplace())
                          .catch(showError)
                      }
                      className="rounded bg-emerald-900 px-2.5 py-1 text-white"
                    >
                      Approve & Publish
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void apiClient
                          .adminReviewAgriInputProduct(session, p.id, {
                            targetStatus: 'SUSPENDED',
                            reviewNotes: 'Suspended pending compliance verification',
                          })
                          .then(() => refreshMarketplace())
                          .catch(showError)
                      }
                      className="rounded border border-red-300 px-2.5 py-1 text-red-700"
                    >
                      Suspend
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void apiClient
                          .adminReviewAgriInputOrganicEligibility(session, p.id, {
                            pgsIndiaEligibilityStatus: 'PERMITTED_VERIFIED',
                            npopEligibilityStatus: 'PERMITTED_VERIFIED',
                            organicEligibilitySource: 'NPOP Annex 1 & PGS-India Input Standard Review',
                          })
                          .then(() => refreshMarketplace())
                          .catch(showError)
                      }
                      className="rounded border border-emerald-700 px-2.5 py-1 text-emerald-900"
                    >
                      Verify PGS/NPOP Eligibility
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PRODUCT DETAIL MODAL                                                 */}
      {/* ==================================================================== */}
      {detailProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-emerald-800">{detailProduct.categoryName}</p>
                <h2 className="text-lg font-bold text-slate-900">{detailProduct.productName}</h2>
                <p className="text-xs text-slate-600">
                  {detailProduct.brandName} · Manufacturer: {detailProduct.manufacturerName} · Pack:{' '}
                  {detailProduct.packSizeLabel}
                </p>
              </div>
              <button type="button" onClick={() => setDetailProduct(null)} aria-label="Close details">
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-lg border border-slate-200 p-3 space-y-1">
                <div className="font-semibold text-slate-900">Transparent Pricing</div>
                <div className="tabular-nums">Unit Price: {formatInrFromPaise(detailProduct.unitPricePaise)}</div>
                <div className="tabular-nums">
                  GST ({(detailProduct.gstRateBps / 100).toFixed(1)}%):{' '}
                  {formatInrFromPaise(detailProduct.estimatedGstPerPackPaise)}
                </div>
                <div className="tabular-nums">
                  Delivery / Pack: {formatInrFromPaise(detailProduct.deliveryChargePerPackPaise)}
                </div>
                <div className="font-bold tabular-nums text-slate-900">
                  Total / Pack: {formatInrFromPaise(detailProduct.estimatedTotalPerPackPaise)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 space-y-1">
                <div className="font-semibold text-slate-900">Scheme-Specific Organic Eligibility</div>
                <div>PGS-India: <strong>{formatEligibilityLabel(detailProduct.pgsIndiaEligibilityStatus)}</strong></div>
                <div>NPOP: <strong>{formatEligibilityLabel(detailProduct.npopEligibilityStatus)}</strong></div>
                {detailProduct.organicEligibilitySource && (
                  <div className="text-slate-500">Source: {detailProduct.organicEligibilitySource}</div>
                )}
              </div>
            </div>

            <div className="text-xs text-slate-700 space-y-2">
              <p><strong>Composition:</strong> {detailProduct.compositionText}</p>
              <p><strong>Batch / Dates:</strong> Batch {detailProduct.batchNumber ?? '—'} · Mfg {detailProduct.manufacturingDate ?? '—'} · Exp {detailProduct.expiryDate ?? '—'}</p>
              {detailProduct.usageInstructions && <p><strong>Usage:</strong> {detailProduct.usageInstructions}</p>}
              {detailProduct.safetyWarnings && <p className="text-amber-900"><strong>Safety Warnings:</strong> {detailProduct.safetyWarnings}</p>}
            </div>

            {detailProduct.verifiedLicences && detailProduct.verifiedLicences.length > 0 && (
              <div className="border-t border-slate-200 pt-3 text-xs space-y-1">
                <div className="font-semibold text-slate-900">Verified Seller Licences</div>
                {detailProduct.verifiedLicences.map((l) => (
                  <div key={l.id} className="text-slate-700">
                    {l.licenceType} · {l.licenceNumber} ({l.issuingAuthority}, valid till {l.validUntil})
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 text-xs font-medium text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleAddToCart(detailProduct);
                  setDetailProduct(null);
                }}
                className="min-h-[40px] rounded-lg bg-emerald-900 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {c.addToCart}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* EXPLICIT GC-14 ORGANIC FIELD APPLICATION MODAL                       */}
      {/* ==================================================================== */}
      {organicOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleRecordOrganicApplication}
            className="w-full max-w-lg rounded-xl bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Record Field Application in Organic Input Register
                </h2>
                <p className="text-xs text-slate-600">
                  Links order {organicOrderModal.orderReference} ({organicOrderModal.invoiceNumber}) to your GC-14 evidence register. Does NOT alter certification status.
                </p>
              </div>
              <button type="button" onClick={() => setOrganicOrderModal(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="block font-medium text-slate-700">Farm *</label>
                <select
                  required
                  value={orgFarmId}
                  onChange={(e) => setOrgFarmId(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2"
                >
                  {farms.map((f) => (
                    <option key={f.farmId} value={f.farmId}>
                      {f.farmName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Plot (Optional)</label>
                <select
                  value={orgPlotId}
                  onChange={(e) => setOrgPlotId(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2"
                >
                  <option value="">All / Whole Farm</option>
                  {plots
                    .filter((pl) => !orgFarmId || pl.farmId === orgFarmId)
                    .map((pl) => (
                      <option key={pl.plotId} value={pl.plotId}>
                        {pl.plotName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Land Parcel (Optional)</label>
                <select
                  value={orgParcelId}
                  onChange={(e) => setOrgParcelId(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2"
                >
                  <option value="">None</option>
                  {parcels
                    .filter((pr) => !orgFarmId || pr.farmId === orgFarmId)
                    .map((pr) => (
                      <option key={pr.parcelId} value={pr.parcelId}>
                        {pr.parcelName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Application Date *</label>
                <input
                  type="date"
                  required
                  value={orgDate}
                  onChange={(e) => setOrgDate(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Applied Quantity *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={orgQty}
                  onChange={(e) => setOrgQty(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Unit *</label>
                <input
                  type="text"
                  required
                  value={orgUnit}
                  onChange={(e) => setOrgUnit(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-2"
                />
              </div>
            </div>
            <input
              type="text"
              required
              value={orgMethod}
              onChange={(e) => setOrgMethod(e.target.value)}
              placeholder="Application Method (e.g. Soil Basal Application, Foliar Spray)"
              className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-xs"
            />
            <textarea
              rows={2}
              value={orgNotes}
              onChange={(e) => setOrgNotes(e.target.value)}
              placeholder="Field notes (optional)"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
            <label className="flex items-start gap-2 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={orgConfirmed}
                onChange={(e) => setOrgConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              <span>
                I explicitly confirm that I physically applied this purchased input on the selected farm/plot on the stated date.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOrganicOrderModal(null)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!orgConfirmed || !orgFarmId}
                className="min-h-[40px] rounded-lg bg-emerald-900 px-4 text-xs font-semibold text-white disabled:bg-slate-300"
              >
                Confirm & Record Application
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PRODUCT QUALITY / DELIVERY COMPLAINT MODAL                           */}
      {/* ==================================================================== */}
      {complaintOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateComplaint}
            className="w-full max-w-lg rounded-xl bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Report Product Quality / Delivery Issue</h2>
                <p className="text-xs text-slate-600">
                  Order {complaintOrderModal.orderReference} · Complaints initiate formal investigation and never auto-label a product counterfeit.
                </p>
              </div>
              <button type="button" onClick={() => setComplaintOrderModal(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <select
              value={cmpCategory}
              onChange={(e) => setCmpCategory(e.target.value as AgriInputComplaintCategory)}
              className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs"
            >
              <option value="DAMAGED_PACKAGING">Damaged Packaging</option>
              <option value="WRONG_PRODUCT">Wrong Product Delivered</option>
              <option value="INCORRECT_QUANTITY">Incorrect Quantity</option>
              <option value="EXPIRED_PRODUCT">Expired Product</option>
              <option value="SUSPECTED_COUNTERFEIT">Suspected Counterfeit (Triggers Investigation)</option>
              <option value="QUALITY_ISSUE">Quality Issue</option>
              <option value="MISSING_DOCUMENTATION">Missing Invoice / Documentation</option>
            </select>
            <input
              type="text"
              value={cmpBatch}
              onChange={(e) => setCmpBatch(e.target.value)}
              placeholder="Observed Batch / Lot Number"
              className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-xs"
            />
            <textarea
              required
              minLength={10}
              rows={3}
              value={cmpDesc}
              onChange={(e) => setCmpDesc(e.target.value)}
              placeholder="Describe the observed defect, damage, or discrepancy in detail *"
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={cmpMarkDisputed}
                onChange={(e) => setCmpMarkDisputed(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700"
              />
              Also mark order as DISPUTED and link delivery exception (if dispatched)
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setComplaintOrderModal(null)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Submit Complaint
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
