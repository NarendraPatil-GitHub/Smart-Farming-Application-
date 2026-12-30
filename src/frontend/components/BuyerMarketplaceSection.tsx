import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Film,
  Filter,
  Heart,
  Image as ImageIcon,
  Inbox,
  Leaf,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tractor,
  Trash2,
  User,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type {
  BuyerAccountOverviewResponseDto,
  BuyerDiscoveryListingCardDto,
  BuyerDiscoveryQueryDto,
  BuyerDiscoverySortBy,
  BuyerListingDetailResponseDto,
  BuyerMarketplaceHomeResponseDto,
  BuyerProduceCategory,
  BuyerProfileResponseDto,
  BuyerSavedListingItemDto,
  BuyerType,
  CreateBuyerProfileRequestDto,
  EnquiryListResponseDto,
  EnquiryPreferredContactMethod,
  InAppNotificationDto,
  MarketplaceEnquiryDetailDto,
  MarketplaceEnquiryStatus,
  NotificationsListResponseDto,
  SavedListingAvailabilityStatus,
} from '../../backend/core-domain/dto/buyer-marketplace.dto';
import type { ProduceQualityGrade } from '../../backend/core-domain/dto/harvest-produce.dto';
import type {
  MarketplacePriceUnit,
  MarketplaceQuantityUnit,
} from '../../backend/core-domain/dto/marketplace.dto';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import { INDIAN_LOCATION_PRESETS } from '../i18n/farmer-translations';
import { ActionConfirmationModal } from './ActionConfirmationModal';
import {
  ActivityLightboxMediaItem,
  ActivityMediaLightbox,
} from './ActivityMediaLightbox';
import {
  getMarketplacePriceUnitLabel,
  getMarketplaceUnitLabel,
  getShortMarketplaceUnit,
  getShortPriceUnit,
} from './MarketplaceSection';

import {
  CommercialHubPanel,
  CreateRfqModal,
} from './CommerceRfqOrdersSection';
import { FinancialManagementHub } from './FinancialManagementSection';
import { LogisticsFulfilmentHub } from './LogisticsFulfilmentSection';

export type BuyerNavTab =
  | 'HOME'
  | 'SEARCH'
  | 'SAVED'
  | 'ENQUIRIES'
  | 'ORDERS'
  | 'PROFILE';

const ALL_PRODUCE_CATEGORIES: readonly BuyerProduceCategory[] = [
  'VEGETABLES',
  'FRUITS',
  'GRAINS_CEREALS',
  'PULSES',
  'SPICES',
  'OILSEEDS',
  'ORGANIC_PRODUCE',
  'OTHER_AGRICULTURAL_PRODUCE',
];

const ALL_BUYER_TYPES: readonly BuyerType[] = [
  'INDIVIDUAL',
  'RETAILER',
  'WHOLESALER',
  'FOOD_PROCESSOR',
  'EXPORTER',
  'RESTAURANT_HOTEL',
  'INSTITUTIONAL_BUYER',
  'OTHER',
];

const ALL_QUANTITY_UNITS: readonly MarketplaceQuantityUnit[] = [
  'KG',
  'QUINTAL',
  'METRIC_TONNE',
  'GRAM',
  'LITRE',
  'MILLILITRE',
  'CRATE',
  'PIECE_UNIT',
  'OTHER',
];

const ALL_PRICE_UNITS: readonly MarketplacePriceUnit[] = [
  'PER_KG',
  'PER_QUINTAL',
  'PER_METRIC_TONNE',
  'PER_GRAM',
  'PER_LITRE',
  'PER_CRATE',
  'PER_PIECE_UNIT',
  'PER_LOT',
  'OTHER',
];

export function getProduceCategoryLabel(
  category: BuyerProduceCategory,
  t: FarmerTranslations
): string {
  switch (category) {
    case 'VEGETABLES':
      return t.catVegetables;
    case 'FRUITS':
      return t.catFruits;
    case 'GRAINS_CEREALS':
      return t.catGrainsCereals;
    case 'PULSES':
      return t.catPulses;
    case 'SPICES':
      return t.catSpices;
    case 'OILSEEDS':
      return t.catOilseeds;
    case 'ORGANIC_PRODUCE':
      return t.catOrganicProduce;
    case 'OTHER_AGRICULTURAL_PRODUCE':
    default:
      return t.catOtherProduce;
  }
}

export function getBuyerTypeLabel(
  buyerType: BuyerType,
  t: FarmerTranslations
): string {
  switch (buyerType) {
    case 'INDIVIDUAL':
      return t.buyerTypeIndividual;
    case 'RETAILER':
      return t.buyerTypeRetailer;
    case 'WHOLESALER':
      return t.buyerTypeWholesaler;
    case 'FOOD_PROCESSOR':
      return t.buyerTypeFoodProcessor;
    case 'EXPORTER':
      return t.buyerTypeExporter;
    case 'RESTAURANT_HOTEL':
      return t.buyerTypeRestaurantHotel;
    case 'INSTITUTIONAL_BUYER':
      return t.buyerTypeInstitutional;
    case 'OTHER':
    default:
      return t.buyerTypeOther;
  }
}

export function getEnquiryStatusBadge(
  status: MarketplaceEnquiryStatus,
  t: FarmerTranslations
): { label: string; className: string } {
  switch (status) {
    case 'SUBMITTED':
      return {
        label: t.enquiryStatusSubmitted,
        className: 'bg-sky-50 text-sky-900 border-sky-200',
      };
    case 'VIEWED':
      return {
        label: t.enquiryStatusViewed,
        className: 'bg-amber-50 text-amber-900 border-amber-200',
      };
    case 'RESPONDED':
    case 'ACCEPTED':
      return {
        label: t.enquiryStatusResponded,
        className: 'bg-emerald-50 text-emerald-900 border-emerald-200',
      };
    case 'DECLINED':
      return {
        label: t.enquiryStatusDeclined,
        className: 'bg-rose-50 text-rose-900 border-rose-200',
      };
    case 'CANCELLED':
    case 'EXPIRED':
    default:
      return {
        label: t.enquiryStatusCancelled,
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

function getSavedAvailabilityLabel(
  status: SavedListingAvailabilityStatus,
  t: FarmerTranslations
): string | null {
  switch (status) {
    case 'UNAVAILABLE_SOLD_OUT':
      return t.listingUnavailableSoldOut;
    case 'UNAVAILABLE_WITHDRAWN':
      return t.listingUnavailableWithdrawn;
    case 'UNAVAILABLE_PAUSED':
      return t.listingUnavailablePaused;
    case 'UNAVAILABLE_REMOVED':
      return t.listingUnavailableRemoved;
    case 'AVAILABLE':
    default:
      return null;
  }
}

function getQualityGradeLabel(
  grade: ProduceQualityGrade | null,
  t: FarmerTranslations
): string {
  switch (grade) {
    case 'GRADE_A':
      return t.gradeAOption;
    case 'GRADE_B':
      return t.gradeBOption;
    case 'GRADE_C':
      return t.gradeCOption;
    case 'OTHER':
      return t.gradeOtherOption;
    case 'NOT_GRADED':
    default:
      return t.gradeNotGradedOption;
  }
}

function generateClientEnquiryKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `enq-${crypto.randomUUID()}`;
  }
  return `enq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ============================================================================
// AUTHENTICATED BUYER LISTING THUMBNAIL (Mints short-lived 5-min token)
// ============================================================================
function BuyerListingThumbnail(props: {
  readonly listingId: string;
  readonly mediaId: string | null;
  readonly mimeType?: string | null;
  readonly alt: string;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly className?: string;
}) {
  const { listingId, mediaId, mimeType, alt, session, apiClient, className } =
    props;
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState<boolean>(false);
  const isVideo = Boolean(mimeType && mimeType.toLowerCase().startsWith('video/'));

  useEffect(() => {
    if (!mediaId || isVideo) {
      setSrc(null);
      return;
    }
    let cancelled = false;
    setFailed(false);
    void apiClient
      .mintBuyerMediaPlaybackToken(session, listingId, mediaId)
      .then((res) => {
        if (!cancelled) {
          setSrc(res.contentUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiClient, isVideo, listingId, mediaId, session]);

  if (!mediaId || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-emerald-50/70 text-emerald-700/60 ${
          className ?? 'h-36 w-full'
        }`}
      >
        <Package className="h-8 w-8" />
      </div>
    );
  }

  if (isVideo) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-slate-900 text-white ${
          className ?? 'h-36 w-full'
        }`}
      >
        <Film className="h-7 w-7 text-emerald-400" />
        <span className="text-[11px] font-semibold">MP4 Video</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-100 text-slate-400 ${
          className ?? 'h-36 w-full'
        }`}
      >
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={`object-cover bg-slate-100 ${className ?? 'h-36 w-full'}`}
    />
  );
}

// ============================================================================
// IN-APP NOTIFICATION BELL (Reusable in both Farmer & Buyer Headers)
// ============================================================================
export function InAppNotificationBell(props: {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly onSelectNotification?: (n: InAppNotificationDto) => void;
  readonly onOpenNotificationCentre?: () => void;
}) {
  const {
    session,
    apiClient,
    t,
    locale,
    onSelectNotification,
    onOpenNotificationCentre,
  } = props;
  const [open, setOpen] = useState<boolean>(false);
  const [data, setData] = useState<NotificationsListResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async () => {
    if (typeof apiClient.listNotifications !== 'function') return;
    setLoading(true);
    try {
      const res = await apiClient.listNotifications(session);
      setData(res);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [apiClient, session]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [open]);

  const unreadCount = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  const handleMarkRead = async (n: InAppNotificationDto) => {
    if (!n.isRead && typeof apiClient.markNotificationRead === 'function') {
      try {
        await apiClient.markNotificationRead(session, n.id);
        setData((prev) =>
          prev
            ? {
                ...prev,
                unreadCount: Math.max(0, prev.unreadCount - 1),
                items: prev.items.map((item) =>
                  item.id === n.id ? { ...item, isRead: true } : item
                ),
              }
            : prev
        );
      } catch {
        // Ignore transient failure
      }
    }
    onSelectNotification?.(n);
    setOpen(false);
  };

  const handleMarkAllRead = async () => {
    if (typeof apiClient.markAllNotificationsRead !== 'function') return;
    try {
      await apiClient.markAllNotificationsRead(session);
      setData((prev) =>
        prev
          ? {
              ...prev,
              unreadCount: 0,
              items: prev.items.map((item) => ({ ...item, isRead: true })),
            }
          : prev
      );
    } catch {
      // Ignore
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="notifications-bell-btn"
        aria-label={t.notificationsHeading}
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white px-2 text-slate-700 hover:bg-slate-50"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="notifications-unread-badge"
            className="absolute -right-1 -top-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-700 px-1 text-[10px] font-bold text-white tabular-nums"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          data-testid="notifications-dropdown"
          className="right-0 top-11 z-50 mt-1 w-80 max-w-[92vw] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:absolute"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900">
              {t.notificationsHeading}
            </h3>
            {unreadCount > 0 && (
              <button
                type="button"
                data-testid="notifications-mark-all-read-btn"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>{t.markAllReadButton}</span>
              </button>
            )}
          </div>

          <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center py-6 text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                {t.notificationsEmpty}
              </p>
            ) : (
              items.map((n) => {
                const title = n.localizedTitle?.[locale] ?? n.title;
                const body = n.localizedBody?.[locale] ?? n.body;
                return (
                  <button
                    key={n.id}
                    type="button"
                    data-testid={`notification-item-${n.id}`}
                    onClick={() => void handleMarkRead(n)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      n.isRead
                        ? 'border-slate-100 bg-slate-50/60 text-slate-700'
                        : 'border-emerald-200 bg-emerald-50/70 text-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold leading-snug">{title}</p>
                      {!n.isRead && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-700" />
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {body}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-400 tabular-nums">
                      {n.createdAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </button>
                );
              })
            )}
          </div>
          {onOpenNotificationCentre && (
            <div className="mt-3 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                data-testid="notifications-open-centre-btn"
                onClick={() => {
                  setOpen(false);
                  onOpenNotificationCentre();
                }}
                className="flex min-h-[40px] w-full items-center justify-center rounded-xl bg-emerald-800 px-3 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                {t.gc19OpenNotificationCentre}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// ENABLE BUYER MODE MODAL (For signed-in Farmers adding a Buyer Profile)
// ============================================================================
export function EnableBuyerModeModal(props: {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly onEnabled: (nextSession: ActiveFarmerSession) => void;
  readonly onCancel: () => void;
}) {
  const { session, apiClient, t, locale, onEnabled, onCancel } = props;
  const [fullName, setFullName] = useState<string>(session.displayName || '');
  const [buyerType, setBuyerType] = useState<BuyerType>('WHOLESALER');
  const [businessName, setBusinessName] = useState<string>('');
  const [gstin, setGstin] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [stateName, setStateName] = useState<string>(
    INDIAN_LOCATION_PRESETS[0]?.stateLabels?.en ?? 'Maharashtra'
  );
  const [districtName, setDistrictName] = useState<string>(
    INDIAN_LOCATION_PRESETS[0]?.districts[0]?.districtName ?? 'Nashik'
  );
  const [talukaOrCity, setTalukaOrCity] = useState<string>(
    INDIAN_LOCATION_PRESETS[0]?.districts[0]?.talukas[0]?.talukaName ?? 'Niphad'
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.enableBuyerAccount(session, {
        fullName: fullName.trim(),
        buyerType,
        businessName: businessName.trim() || undefined,
        gstinOrRegNumber: gstin.trim() || undefined,
        email: email.trim() || undefined,
        stateName: stateName.trim(),
        districtName: districtName.trim(),
        talukaOrCity: talukaOrCity.trim(),
        preferredLocale: locale,
      });
      onEnabled(mapAuthSessionDtoToActiveSession(res.session));
    } catch (err) {
      setError(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Could not activate Buyer mode. Please check your details.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="enable-buyer-mode-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              {t.createBuyerProfileButton}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {t.buyerRegistrationSubtitle}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
            >
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              {t.buyerFullNameLabel} *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t.buyerTypeLabel} *
              </label>
              <select
                value={buyerType}
                onChange={(e) => setBuyerType(e.target.value as BuyerType)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {ALL_BUYER_TYPES.map((bt) => (
                  <option key={bt} value={bt}>
                    {getBuyerTypeLabel(bt, t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t.buyerEmailOptionalLabel}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {buyerType !== 'INDIVIDUAL' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.buyerBusinessNameOptionalLabel}
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.buyerGstinOptionalLabel}
                </label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t.buyerStateLabel} *
              </label>
              <input
                type="text"
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t.buyerDistrictLabel} *
              </label>
              <input
                type="text"
                required
                value={districtName}
                onChange={(e) => setDistrictName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t.buyerTalukaCityLabel} *
              </label>
              <input
                type="text"
                required
                value={talukaOrCity}
                onChange={(e) => setTalukaOrCity(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="enable-buyer-mode-submit-btn"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t.switchToBuyerModeButton}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// FARMER INCOMING ENQUIRIES PANEL (Embedded inside Farmer MarketplaceSection)
// ============================================================================
export function FarmerIncomingEnquiriesPanel(props: {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly t: FarmerTranslations;
  readonly onCountChange?: (openCount: number) => void;
}) {
  const { session, apiClient, t, onCountChange } = props;
  const [data, setData] = useState<EnquiryListResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<
    MarketplaceEnquiryStatus | 'ALL'
  >('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyMessage, setReplyMessage] = useState<string>('');
  const [replyPrice, setReplyPrice] = useState<string>('');
  const [replyPriceUnit, setReplyPriceUnit] =
    useState<MarketplacePriceUnit>('PER_KG');
  const [replyQtyNote, setReplyQtyNote] = useState<string>('');
  const [shareFarmerPhone, setShareFarmerPhone] = useState<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [declineTarget, setDeclineTarget] =
    useState<MarketplaceEnquiryDetailDto | null>(null);
  const [declineError, setDeclineError] = useState<string | null>(null);

  const loadEnquiries = useCallback(async () => {
    if (typeof apiClient.listFarmerIncomingEnquiries !== 'function') return;
    setLoading(true);
    try {
      const res = await apiClient.listFarmerIncomingEnquiries(session, {
        status: statusFilter,
      });
      setData(res);
      onCountChange?.(
        (res.summary?.submittedCount ?? 0) + (res.summary?.viewedCount ?? 0)
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not load incoming buyer enquiries.',
      });
    } finally {
      setLoading(false);
    }
  }, [apiClient, onCountChange, session, statusFilter]);

  useEffect(() => {
    void loadEnquiries();
  }, [loadEnquiries]);

  const handleExpandEnquiry = async (enquiry: MarketplaceEnquiryDetailDto) => {
    if (expandedId === enquiry.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(enquiry.id);
    setReplyMessage('');
    setReplyPrice(
      enquiry.expectedPriceInr !== null ? String(enquiry.expectedPriceInr) : ''
    );
    setReplyPriceUnit(enquiry.priceUnit ?? 'PER_KG');
    setReplyQtyNote('');
    setShareFarmerPhone(enquiry.farmerContactConsentGranted);
    setFeedback(null);

    if (
      enquiry.enquiryStatus === 'SUBMITTED' &&
      typeof apiClient.getFarmerIncomingEnquiryDetail === 'function'
    ) {
      try {
        const viewed = await apiClient.getFarmerIncomingEnquiryDetail(
          session,
          enquiry.id
        );
        setData((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((item) =>
                  item.id === viewed.id ? viewed : item
                ),
              }
            : prev
        );
      } catch {
        // Non-fatal
      }
    }
  };

  const handleRespondSubmit = async (
    e: React.FormEvent,
    enquiry: MarketplaceEnquiryDetailDto
  ) => {
    e.preventDefault();
    if (!replyMessage.trim() || actionBusy) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const parsedPrice = replyPrice.trim() ? Number(replyPrice.trim()) : null;
      const updated = await apiClient.respondToIncomingEnquiry(
        session,
        enquiry.id,
        {
          message: replyMessage.trim(),
          quotedPriceInr:
            parsedPrice !== null && Number.isFinite(parsedPrice) && parsedPrice > 0
              ? parsedPrice
              : null,
          quotedPriceUnit:
            parsedPrice !== null && Number.isFinite(parsedPrice) && parsedPrice > 0
              ? replyPriceUnit
              : null,
          availableQuantityNote: replyQtyNote.trim() || undefined,
          shareFarmerContactConsent: shareFarmerPhone,
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      setReplyMessage('');
      setFeedback({
        type: 'success',
        text: updated.feedback?.message ?? 'Response sent to buyer.',
      });
      void loadEnquiries();
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not send reply. Please check your message and retry.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDecline = async (reason?: string) => {
    if (!declineTarget) return;
    if (!reason || reason.trim().length < 3) {
      setDeclineError('Please enter a short reason (at least 3 characters).');
      return;
    }
    setActionBusy(true);
    setDeclineError(null);
    try {
      const updated = await apiClient.declineIncomingEnquiry(
        session,
        declineTarget.id,
        { reason: reason.trim() }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      setDeclineTarget(null);
      setFeedback({
        type: 'success',
        text: updated.feedback?.message ?? 'Enquiry declined.',
      });
      void loadEnquiries();
    } catch (err) {
      setDeclineError(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not decline enquiry. Please retry.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const items = data?.items ?? [];
  const summary = data?.summary;

  return (
    <section
      data-testid="farmer-incoming-enquiries-panel"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            {t.incomingEnquiriesHeading}
          </h2>
          <p className="text-xs text-slate-600">
            {t.contactHiddenUntilConsentNote}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadEnquiries()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { key: 'ALL', label: t.filterAllListings, count: summary?.total ?? 0 },
            {
              key: 'SUBMITTED',
              label: t.enquiryStatusSubmitted,
              count: summary?.submittedCount ?? 0,
            },
            {
              key: 'VIEWED',
              label: t.enquiryStatusViewed,
              count: summary?.viewedCount ?? 0,
            },
            {
              key: 'RESPONDED',
              label: t.enquiryStatusResponded,
              count: summary?.respondedCount ?? 0,
            },
            {
              key: 'DECLINED',
              label: t.enquiryStatusDeclined,
              count: summary?.declinedCount ?? 0,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
              statusFilter === tab.key
                ? 'border-emerald-800 bg-emerald-800 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>{tab.label}</span>
            <span className="tabular-nums opacity-80">({tab.count})</span>
          </button>
        ))}
      </div>

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-12">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <Inbox className="mx-auto h-9 w-9 text-emerald-700/60" />
          <p className="text-sm font-semibold text-slate-800">
            {t.incomingEnquiriesEmpty}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((enq) => {
            const badge = getEnquiryStatusBadge(enq.enquiryStatus, t);
            const isOpen = expandedId === enq.id;
            const canAct =
              enq.enquiryStatus === 'SUBMITTED' ||
              enq.enquiryStatus === 'VIEWED' ||
              enq.enquiryStatus === 'RESPONDED';
            return (
              <article
                key={enq.id}
                data-testid={`farmer-enquiry-card-${enq.publicDisplayId}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                      {enq.publicDisplayId} · {enq.cropName} ·{' '}
                      {enq.listingPublicDisplayId}
                    </p>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900">
                      {enq.listingTitle}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      {enq.counterparty.buyerFullName}
                      {enq.counterparty.buyerBusinessName
                        ? ` (${enq.counterparty.buyerBusinessName})`
                        : ''}{' '}
                      · {getBuyerTypeLabel(enq.counterparty.buyerType, t)} ·{' '}
                      {enq.counterparty.buyerLocationLabel}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-slate-500">{t.requestedQuantityLabel}</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {enq.requestedQuantity.toLocaleString('en-IN')}{' '}
                      {getShortMarketplaceUnit(enq.unit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">{t.buyerExpectedPriceLabel}</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {enq.requestQuotationOnly || enq.expectedPriceInr === null
                        ? t.requestQuotationOnlyLabel
                        : `₹${enq.expectedPriceInr.toLocaleString('en-IN')} ${
                            enq.priceUnit ? getShortPriceUnit(enq.priceUnit) : ''
                          }`}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">
                      {t.preferredContactMethodLabel}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800">
                      {enq.counterparty.buyerContactShared &&
                      enq.counterparty.buyerPhoneE164 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 tabular-nums">
                          <Phone className="h-3.5 w-3.5" />
                          {enq.counterparty.buyerPhoneE164}
                        </span>
                      ) : (
                        t.contactPlatformInquiry
                      )}
                    </p>
                    {enq.counterparty.buyerContactShared &&
                      enq.counterparty.buyerEmail && (
                        <p className="text-[11px] text-slate-600">
                          {enq.counterparty.buyerEmail}
                        </p>
                      )}
                  </div>
                </div>

                <p className="text-sm text-slate-800">{enq.buyerMessage}</p>

                {/* Existing Responses Thread */}
                {enq.responses.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    {enq.responses.map((resp) => (
                      <div
                        key={resp.id}
                        className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-emerald-950">
                            {resp.responderDisplayName} ({resp.responseType})
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {resp.createdAt.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-800">{resp.message}</p>
                        {resp.quotedPriceInr !== null && (
                          <p className="mt-1 font-semibold text-emerald-900 tabular-nums">
                            ₹{resp.quotedPriceInr.toLocaleString('en-IN')}{' '}
                            {resp.quotedPriceUnit
                              ? getShortPriceUnit(resp.quotedPriceUnit)
                              : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {canAct && (
                    <>
                      <button
                        type="button"
                        data-testid={`farmer-enquiry-respond-toggle-${enq.publicDisplayId}`}
                        onClick={() => void handleExpandEnquiry(enq)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>{t.respondToEnquiryButton}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`farmer-enquiry-decline-btn-${enq.publicDisplayId}`}
                        onClick={() => {
                          setDeclineError(null);
                          setDeclineTarget(enq);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{t.declineEnquiryButton}</span>
                      </button>
                    </>
                  )}
                </div>

                {isOpen && canAct && (
                  <form
                    onSubmit={(e) => void handleRespondSubmit(e, enq)}
                    data-testid={`farmer-enquiry-reply-form-${enq.publicDisplayId}`}
                    className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-800">
                        {t.farmerReplyMessageLabel} *
                      </label>
                      <textarea
                        required
                        rows={3}
                        value={replyMessage}
                        onChange={(e) => setReplyMessage(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {t.quotedPriceOptionalLabel}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={replyPrice}
                          onChange={(e) => setReplyPrice(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-800">
                          {t.priceUnitLabel}
                        </label>
                        <select
                          value={replyPriceUnit}
                          onChange={(e) =>
                            setReplyPriceUnit(
                              e.target.value as MarketplacePriceUnit
                            )
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                        >
                          {ALL_PRICE_UNITS.map((pu) => (
                            <option key={pu} value={pu}>
                              {getMarketplacePriceUnitLabel(pu, t)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800">
                      <input
                        type="checkbox"
                        checked={shareFarmerPhone}
                        onChange={(e) => setShareFarmerPhone(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                      />
                      <span>{t.shareFarmerContactConsentLabel}</span>
                    </label>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(null)}
                        className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                      >
                        {t.cancelButton}
                      </button>
                      <button
                        type="submit"
                        disabled={actionBusy}
                        data-testid={`farmer-enquiry-send-reply-btn-${enq.publicDisplayId}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                      >
                        {actionBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>{t.respondToEnquiryButton}</span>
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}

      {declineTarget && (
        <ActionConfirmationModal
          testId="decline-enquiry-confirm-modal"
          title={t.declineEnquiryButton}
          entityLabel={`${declineTarget.publicDisplayId} · ${declineTarget.listingTitle}`}
          description={t.declineReasonLabel}
          confirmButtonLabel={t.declineEnquiryButton}
          cancelButtonLabel={t.cancelButton}
          tone="danger"
          showReasonInput
          reasonPlaceholder={t.declineReasonLabel}
          isSubmitting={actionBusy}
          errorMessage={declineError}
          onConfirm={handleConfirmDecline}
          onCancel={() => {
            if (!actionBusy) {
              setDeclineTarget(null);
              setDeclineError(null);
            }
          }}
        />
      )}
    </section>
  );
}

// ============================================================================
// MAIN BUYER MARKETPLACE WORKSPACE (Home, Search, Detail, Saved, Enquiries, Profile)
// ============================================================================
export interface BuyerMarketplaceWorkspaceProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly activeTab: BuyerNavTab;
  readonly onTabChange: (tab: BuyerNavTab) => void;
  readonly onSessionUpdated: (
    nextSession: ActiveFarmerSession,
    bannerTitle: string,
    bannerDetail: string
  ) => void;
}

export function BuyerMarketplaceWorkspace(
  props: BuyerMarketplaceWorkspaceProps
) {
  const {
    session,
    apiClient,
    t,
    locale,
    activeTab,
    onTabChange,
    onSessionUpdated,
  } = props;

  // Account & multi-profile state
  const [accountOverview, setAccountOverview] =
    useState<BuyerAccountOverviewResponseDto | null>(null);
  const activeProfileId = accountOverview?.activeProfile?.id ?? undefined;

  // Home state
  const [homeData, setHomeData] =
    useState<BuyerMarketplaceHomeResponseDto | null>(null);
  const [homeSearchDraft, setHomeSearchDraft] = useState<string>('');
  const [loadingHome, setLoadingHome] = useState<boolean>(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState<BuyerDiscoveryQueryDto>({
    sortBy: 'NEWEST',
    limit: 12,
    offset: 0,
  });
  const [searchResults, setSearchResults] = useState<{
    items: readonly BuyerDiscoveryListingCardDto[];
    totalCount: number;
    hasMore: boolean;
  }>({ items: [], totalCount: 0, hasMore: false });
  const [loadingSearch, setLoadingSearch] = useState<boolean>(false);
  const [showFiltersPanel, setShowFiltersPanel] = useState<boolean>(false);

  // Listing detail & media lightbox state
  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    null
  );
  const [listingDetail, setListingDetail] =
    useState<BuyerListingDetailResponseDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [detailMediaUrls, setDetailMediaUrls] = useState<
    Record<string, { contentUrl: string; streamUrl: string }>
  >({});
  const [lightboxState, setLightboxState] = useState<{
    items: readonly ActivityLightboxMediaItem[];
    index: number;
  } | null>(null);

  // Enquiry submission form state on Listing Detail
  const [enqQty, setEnqQty] = useState<string>('');
  const [enqUnit, setEnqUnit] = useState<MarketplaceQuantityUnit>('KG');
  const [enqRequestQuote, setEnqRequestQuote] = useState<boolean>(false);
  const [enqPrice, setEnqPrice] = useState<string>('');
  const [enqPriceUnit, setEnqPriceUnit] =
    useState<MarketplacePriceUnit>('PER_KG');
  const [enqMessage, setEnqMessage] = useState<string>('');
  const [enqContactMethod, setEnqContactMethod] =
    useState<EnquiryPreferredContactMethod>('PLATFORM_INQUIRY_ONLY');
  const [enqShareConsent, setEnqShareConsent] = useState<boolean>(false);
  const [enqClientKey, setEnqClientKey] = useState<string>(() =>
    generateClientEnquiryKey()
  );
  const [submittingEnquiry, setSubmittingEnquiry] = useState<boolean>(false);
  const [showCreateRfqModal, setShowCreateRfqModal] = useState<boolean>(false);

  // Saved listings state
  const [savedItems, setSavedItems] = useState<
    readonly BuyerSavedListingItemDto[]
  >([]);
  const [loadingSaved, setLoadingSaved] = useState<boolean>(false);
  const [removeSavedTarget, setRemoveSavedTarget] =
    useState<BuyerSavedListingItemDto | null>(null);

  // My enquiries state
  const [enquiriesData, setEnquiriesData] =
    useState<EnquiryListResponseDto | null>(null);
  const [loadingEnquiries, setLoadingEnquiries] = useState<boolean>(false);
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState<
    MarketplaceEnquiryStatus | 'ALL'
  >('ALL');
  const [cancelEnquiryTarget, setCancelEnquiryTarget] =
    useState<MarketplaceEnquiryDetailDto | null>(null);

  // GC-10/GC-11 Buyer Orders vs Payments & Refunds vs Deliveries & Shipments sub-view
  const [buyerOrdersSubView, setBuyerOrdersSubView] = useState<
    'COMMERCE' | 'FINANCE' | 'LOGISTICS'
  >('COMMERCE');

  // Profile management state
  const [profileFormMode, setProfileFormMode] = useState<
    null | 'CREATE' | 'EDIT'
  >(null);
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profFullName, setProfFullName] = useState<string>('');
  const [profEmail, setProfEmail] = useState<string>('');
  const [profBuyerType, setProfBuyerType] = useState<BuyerType>('WHOLESALER');
  const [profBusinessName, setProfBusinessName] = useState<string>('');
  const [profGstin, setProfGstin] = useState<string>('');
  const [profState, setProfState] = useState<string>('Maharashtra');
  const [profDistrict, setProfDistrict] = useState<string>('Nashik');
  const [profTaluka, setProfTaluka] = useState<string>('Niphad');
  const [profCategories, setProfCategories] = useState<
    readonly BuyerProduceCategory[]
  >([]);
  const [profRegionsText, setProfRegionsText] = useState<string>('');
  const [deactivateTarget, setDeactivateTarget] =
    useState<BuyerProfileResponseDto | null>(null);
  const [switchFarmerBusy, setSwitchFarmerBusy] = useState<boolean>(false);
  const [showCreateFarmerInput, setShowCreateFarmerInput] =
    useState<boolean>(false);
  const [newFarmerName, setNewFarmerName] = useState<string>(
    session.displayName || ''
  );

  // Shared banner feedback & modal busy/error
  const [workspaceNotice, setWorkspaceNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState<boolean>(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // ---- Data loaders ----
  const loadAccountOverview = useCallback(async () => {
    if (typeof apiClient.getBuyerAccountOverview !== 'function') return;
    try {
      const overview = await apiClient.getBuyerAccountOverview(session);
      setAccountOverview(overview);
    } catch {
      // Ignore transient error
    }
  }, [apiClient, session]);

  const loadHome = useCallback(async () => {
    if (typeof apiClient.getBuyerMarketplaceHome !== 'function') return;
    setLoadingHome(true);
    try {
      const data = await apiClient.getBuyerMarketplaceHome(
        session,
        activeProfileId
      );
      setHomeData(data);
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not load marketplace home.',
      });
    } finally {
      setLoadingHome(false);
    }
  }, [activeProfileId, apiClient, session]);

  const loadSearch = useCallback(
    async (overrideQuery?: BuyerDiscoveryQueryDto) => {
      if (typeof apiClient.searchBuyerDiscoveryListings !== 'function') return;
      const effectiveQuery = overrideQuery ?? searchQuery;
      setLoadingSearch(true);
      try {
        const res = await apiClient.searchBuyerDiscoveryListings(session, {
          ...effectiveQuery,
          buyerProfileId: activeProfileId,
        });
        setSearchResults({
          items: res.items,
          totalCount: res.totalCount,
          hasMore: res.hasMore,
        });
      } catch (err) {
        setWorkspaceNotice({
          type: 'error',
          text:
            err instanceof FarmerApiClientError
              ? err.farmerFriendlyMessage
              : 'Could not search produce listings.',
        });
      } finally {
        setLoadingSearch(false);
      }
    },
    [activeProfileId, apiClient, searchQuery, session]
  );

  const loadSaved = useCallback(async () => {
    if (typeof apiClient.listBuyerSavedListings !== 'function') return;
    setLoadingSaved(true);
    try {
      const list = await apiClient.listBuyerSavedListings(
        session,
        activeProfileId
      );
      setSavedItems(list);
    } catch {
      // Keep existing state
    } finally {
      setLoadingSaved(false);
    }
  }, [activeProfileId, apiClient, session]);

  const loadEnquiries = useCallback(async () => {
    if (typeof apiClient.listBuyerEnquiries !== 'function') return;
    setLoadingEnquiries(true);
    try {
      const res = await apiClient.listBuyerEnquiries(session, {
        buyerProfileId: activeProfileId,
        status: enquiryStatusFilter,
      });
      setEnquiriesData(res);
    } catch {
      // Keep existing state
    } finally {
      setLoadingEnquiries(false);
    }
  }, [activeProfileId, apiClient, enquiryStatusFilter, session]);

  const openListingDetail = useCallback(
    async (listingId: string) => {
      setSelectedListingId(listingId);
      setListingDetail(null);
      setDetailMediaUrls({});
      setWorkspaceNotice(null);
      setLoadingDetail(true);
      try {
        const detail = await apiClient.getBuyerListingDetail(
          session,
          listingId,
          activeProfileId
        );
        setListingDetail(detail);
        setEnqQty(
          String(
            detail.minimumOrderQuantity && detail.minimumOrderQuantity > 0
              ? detail.minimumOrderQuantity
              : Math.min(detail.availableQuantity, 100)
          )
        );
        setEnqUnit(detail.unit);
        setEnqPrice(String(detail.expectedPriceInr));
        setEnqPriceUnit(detail.priceUnit);
        setEnqRequestQuote(false);
        setEnqMessage('');
        setEnqShareConsent(false);
        setEnqContactMethod('PLATFORM_INQUIRY_ONLY');
        setEnqClientKey(generateClientEnquiryKey());

        // Mint short-lived playback URLs for all attached media
        const mediaEntries = await Promise.all(
          detail.media.map(async (m) => {
            try {
              const token = await apiClient.mintBuyerMediaPlaybackToken(
                session,
                detail.id,
                m.id
              );
              return [
                m.id,
                { contentUrl: token.contentUrl, streamUrl: token.streamUrl },
              ] as const;
            } catch {
              return null;
            }
          })
        );
        const urlMap: Record<string, { contentUrl: string; streamUrl: string }> =
          {};
        for (const entry of mediaEntries) {
          if (entry) {
            urlMap[entry[0]] = entry[1];
          }
        }
        setDetailMediaUrls(urlMap);
      } catch (err) {
        setWorkspaceNotice({
          type: 'error',
          text:
            err instanceof FarmerApiClientError
              ? err.farmerFriendlyMessage
              : 'Listing is no longer available.',
        });
        setSelectedListingId(null);
      } finally {
        setLoadingDetail(false);
      }
    },
    [activeProfileId, apiClient, session]
  );

  // Initial & tab-driven data sync
  useEffect(() => {
    void loadAccountOverview();
  }, [loadAccountOverview]);

  useEffect(() => {
    setSelectedListingId(null);
    if (activeTab === 'HOME') {
      void loadHome();
    } else if (activeTab === 'SEARCH') {
      void loadSearch();
    } else if (activeTab === 'SAVED') {
      void loadSaved();
    } else if (activeTab === 'ENQUIRIES') {
      void loadEnquiries();
    } else if (activeTab === 'PROFILE') {
      void loadAccountOverview();
    }
  }, [
    activeTab,
    loadAccountOverview,
    loadEnquiries,
    loadHome,
    loadSaved,
    loadSearch,
  ]);

  // ---- Save / Unsave Toggle ----
  const handleToggleSaveListing = async (
    listingId: string,
    currentlySaved: boolean
  ) => {
    setWorkspaceNotice(null);
    try {
      if (currentlySaved) {
        await apiClient.removeBuyerSavedListing(
          session,
          listingId,
          activeProfileId
        );
      } else {
        await apiClient.saveBuyerListing(session, {
          listingId,
          buyerProfileId: activeProfileId,
        });
      }
      const nextSaved = !currentlySaved;
      setListingDetail((prev) =>
        prev && prev.id === listingId ? { ...prev, isSaved: nextSaved } : prev
      );
      setSearchResults((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === listingId ? { ...item, isSaved: nextSaved } : item
        ),
      }));
      setHomeData((prev) =>
        prev
          ? {
              ...prev,
              recentlyPublished: prev.recentlyPublished.map((i) =>
                i.id === listingId ? { ...i, isSaved: nextSaved } : i
              ),
              nearBuyerLocation: prev.nearBuyerLocation.map((i) =>
                i.id === listingId ? { ...i, isSaved: nextSaved } : i
              ),
              verifiedListings: prev.verifiedListings.map((i) =>
                i.id === listingId ? { ...i, isSaved: nextSaved } : i
              ),
            }
          : prev
      );
      if (activeTab === 'SAVED') {
        void loadSaved();
      }
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not update saved listings.',
      });
    }
  };

  // ---- Submit Buyer Enquiry ----
  const handleSubmitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listingDetail || submittingEnquiry) return;
    const qtyNum = Number(enqQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setWorkspaceNotice({
        type: 'error',
        text: 'Please enter a valid requested quantity greater than zero.',
      });
      return;
    }
    setSubmittingEnquiry(true);
    setWorkspaceNotice(null);
    try {
      const priceNum =
        !enqRequestQuote && enqPrice.trim() ? Number(enqPrice.trim()) : null;
      const created = await apiClient.submitBuyerEnquiry(session, {
        listingId: listingDetail.id,
        buyerProfileId: activeProfileId,
        clientEnquiryId: enqClientKey,
        requestedQuantity: qtyNum,
        unit: enqUnit,
        expectedPriceInr:
          priceNum !== null && Number.isFinite(priceNum) && priceNum > 0
            ? priceNum
            : null,
        priceUnit:
          priceNum !== null && Number.isFinite(priceNum) && priceNum > 0
            ? enqPriceUnit
            : null,
        requestQuotationOnly: enqRequestQuote,
        buyerMessage: enqMessage.trim(),
        preferredContactMethod: enqContactMethod,
        shareBuyerContactConsent: enqShareConsent,
      });
      setEnqMessage('');
      setEnqClientKey(generateClientEnquiryKey());
      setWorkspaceNotice({
        type: 'success',
        text:
          created.feedback?.message ??
          `Enquiry ${created.publicDisplayId} sent to ${listingDetail.farmerDisplayName}.`,
      });
      void loadEnquiries();
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not submit enquiry. Please check quantity and message.',
      });
    } finally {
      setSubmittingEnquiry(false);
    }
  };

  // ---- Profile Form Helpers ----
  const openCreateProfileForm = () => {
    setEditingProfileId(null);
    setProfFullName(accountOverview?.activeProfile?.fullName ?? session.displayName);
    setProfEmail(accountOverview?.activeProfile?.email ?? '');
    setProfBuyerType('RETAILER');
    setProfBusinessName('');
    setProfGstin('');
    setProfState(accountOverview?.activeProfile?.stateName ?? 'Maharashtra');
    setProfDistrict(accountOverview?.activeProfile?.districtName ?? 'Nashik');
    setProfTaluka(accountOverview?.activeProfile?.talukaOrCity ?? 'Niphad');
    setProfCategories([]);
    setProfRegionsText('');
    setProfileFormMode('CREATE');
  };

  const openEditProfileForm = (prof: BuyerProfileResponseDto) => {
    setEditingProfileId(prof.id);
    setProfFullName(prof.fullName);
    setProfEmail(prof.email ?? '');
    setProfBuyerType(prof.buyerType);
    setProfBusinessName(prof.businessName ?? '');
    setProfGstin(prof.gstinOrRegNumber ?? '');
    setProfState(prof.stateName);
    setProfDistrict(prof.districtName);
    setProfTaluka(prof.talukaOrCity);
    setProfCategories(prof.preferredProduceCategories);
    setProfRegionsText(prof.preferredSourcingRegions.join(', '));
    setProfileFormMode('EDIT');
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmBusy(true);
    setWorkspaceNotice(null);
    const regions = profRegionsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (profileFormMode === 'CREATE') {
        const dto: CreateBuyerProfileRequestDto = {
          fullName: profFullName.trim(),
          email: profEmail.trim() || undefined,
          buyerType: profBuyerType,
          businessName: profBusinessName.trim() || undefined,
          gstinOrRegNumber: profGstin.trim() || undefined,
          stateName: profState.trim(),
          districtName: profDistrict.trim(),
          talukaOrCity: profTaluka.trim(),
          preferredLocale: locale,
          preferredProduceCategories: profCategories,
          preferredSourcingRegions: regions,
          makeDefault: true,
        };
        const created = await apiClient.createAdditionalBuyerProfile(
          session,
          dto
        );
        setWorkspaceNotice({
          type: 'success',
          text: created.feedback?.message ?? 'Buyer profile created.',
        });
      } else if (profileFormMode === 'EDIT' && editingProfileId) {
        const updated = await apiClient.updateBuyerProfile(
          session,
          editingProfileId,
          {
            fullName: profFullName.trim(),
            email: profEmail.trim() || null,
            buyerType: profBuyerType,
            businessName: profBusinessName.trim() || null,
            gstinOrRegNumber: profGstin.trim() || null,
            stateName: profState.trim(),
            districtName: profDistrict.trim(),
            talukaOrCity: profTaluka.trim(),
            preferredLocale: locale,
            preferredProduceCategories: profCategories,
            preferredSourcingRegions: regions,
          }
        );
        setWorkspaceNotice({
          type: 'success',
          text: updated.feedback?.message ?? 'Buyer profile updated.',
        });
      }
      setProfileFormMode(null);
      setEditingProfileId(null);
      await loadAccountOverview();
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not save buyer profile.',
      });
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleSwitchToFarmerMode = async (farmerNameOverride?: string) => {
    setSwitchFarmerBusy(true);
    setWorkspaceNotice(null);
    try {
      const targetFarmerTenantId =
        accountOverview?.farmerWorkspaces?.[0]?.tenantId;
      const nextSessionDto = await apiClient.switchToFarmerMode(session, {
        targetFarmerTenantId,
        farmerName: farmerNameOverride?.trim() || undefined,
        preferredLocale: locale,
      });
      const nextSession = mapAuthSessionDtoToActiveSession(nextSessionDto);
      onSessionUpdated(
        nextSession,
        t.switchToFarmerModeButton,
        `Switched to ${nextSession.workspaceName}.`
      );
    } catch (err) {
      setWorkspaceNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not switch to Farmer mode.',
      });
    } finally {
      setSwitchFarmerBusy(false);
    }
  };

  // ---- Reusable Listing Card Renderer ----
  const renderDiscoveryCard = (card: BuyerDiscoveryListingCardDto) => (
    <article
      key={card.id}
      data-testid={`buyer-listing-card-${card.publicDisplayId}`}
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-emerald-300"
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => void openListingDetail(card.id)}
          className="block w-full text-left"
        >
          <BuyerListingThumbnail
            listingId={card.id}
            mediaId={card.primaryMediaId}
            mimeType={card.primaryMediaMimeType}
            alt={card.displayTitle}
            session={session}
            apiClient={apiClient}
            className="h-40 w-full"
          />
        </button>
        <button
          type="button"
          data-testid={`buyer-save-toggle-${card.publicDisplayId}`}
          aria-label={card.isSaved ? t.savedListingButton : t.saveListingButton}
          onClick={() => void handleToggleSaveListing(card.id, card.isSaved)}
          className={`absolute right-2.5 top-2.5 inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold shadow-sm ${
            card.isSaved
              ? 'border-emerald-700 bg-emerald-800 text-white'
              : 'border-slate-200 bg-white/95 text-slate-800 hover:bg-white'
          }`}
        >
          {card.isSaved ? (
            <BookmarkCheck className="h-4 w-4" />
          ) : (
            <Bookmark className="h-4 w-4" />
          )}
          <span>{card.isSaved ? t.savedListingButton : t.saveListingButton}</span>
        </button>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-emerald-800">
              {getProduceCategoryLabel(card.produceCategory, t)} · {card.cropName}
            </span>
            {card.isVerifiedListing ? (
              <span
                data-testid={`verified-badge-${card.publicDisplayId}`}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t.verifiedListingBadge}
              </span>
            ) : (
              <span className="text-slate-500">{t.farmerDeclaredBadge}</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void openListingDetail(card.id)}
            className="text-left font-display text-base font-bold leading-snug text-slate-900 hover:text-emerald-900"
          >
            {card.displayTitle}
          </button>

          <div className="flex items-baseline justify-between gap-2 pt-1">
            <p className="text-lg font-bold text-slate-900 tabular-nums">
              ₹{card.expectedPriceInr.toLocaleString('en-IN')}{' '}
              <span className="text-xs font-semibold text-slate-600">
                {getShortPriceUnit(card.priceUnit)}
              </span>
            </p>
            <p className="text-sm font-bold text-emerald-900 tabular-nums">
              {card.availableQuantity.toLocaleString('en-IN')}{' '}
              {getShortMarketplaceUnit(card.unit)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            <span>
              {card.pricingMode === 'FIXED'
                ? t.pricingModeFixed
                : t.pricingModeNegotiable}
            </span>
            <span aria-hidden="true">·</span>
            <span>{getQualityGradeLabel(card.qualityGrade, t)}</span>
          </div>

          {card.organicClaimLabel &&
            card.organicClaimLabel !== 'CONVENTIONAL' && (
              <div
                data-testid={`buyer-card-organic-claim-${card.publicDisplayId}`}
                className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] ${
                  card.organicClaimLabel === 'PGS_CERTIFIED' ||
                  card.organicClaimLabel === 'NPOP_CERTIFIED'
                    ? 'font-semibold text-emerald-900'
                    : 'font-medium text-amber-900'
                }`}
              >
                <Leaf className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {card.organicClaimLabel === 'PGS_CERTIFIED'
                    ? 'PGS-India Certified'
                    : card.organicClaimLabel === 'NPOP_CERTIFIED'
                      ? 'NPOP Certified'
                      : card.organicClaimLabel === 'IN_CONVERSION'
                        ? 'In Conversion'
                        : 'Organic Practices Declared'}
                </span>
                {card.verifiedCertificateValidUntil && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-normal text-slate-600 tabular-nums">
                      Valid till {card.verifiedCertificateValidUntil}
                    </span>
                  </>
                )}
              </div>
            )}

          <p className="flex items-center gap-1 text-xs text-slate-600">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{card.pickupLocationLabel}</span>
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            {card.farmerDisplayName} · {card.farmDisplayAlias}
          </p>
        </div>

        <button
          type="button"
          data-testid={`buyer-open-listing-${card.publicDisplayId}`}
          onClick={() => void openListingDetail(card.id)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
        >
          <span>{t.viewDetails}</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </article>
  );

  // ---- Listing Detail Subview ----
  if (selectedListingId) {
    const detail = listingDetail;
    const lightboxItems: ActivityLightboxMediaItem[] = (detail?.media ?? []).map(
      (m) => {
        const urls = detailMediaUrls[m.id];
        return {
          id: m.id,
          fileName: m.fileName,
          mimeType: m.mimeType,
          mediaType: m.mediaKind,
          sizeBytes: m.sizeBytes,
          caption: m.caption,
          localPreviewUrl:
            m.mediaKind === 'VIDEO' ? urls?.streamUrl : urls?.contentUrl,
        };
      }
    );

    return (
      <div data-testid="buyer-listing-detail-screen" className="space-y-6 pb-8">
        <button
          type="button"
          data-testid="buyer-detail-back-btn"
          onClick={() => setSelectedListingId(null)}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.backToHome}</span>
        </button>

        {workspaceNotice && (
          <div
            role="status"
            data-testid="buyer-workspace-notice"
            className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
              workspaceNotice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {workspaceNotice.text}
          </div>
        )}

        {loadingDetail || !detail ? (
          <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-16">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-700" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Media + Produce Details + Traceability */}
            <div className="space-y-5 lg:col-span-7">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                      {detail.publicDisplayId} ·{' '}
                      {getProduceCategoryLabel(detail.produceCategory, t)} ·{' '}
                      {detail.cropName}
                      {detail.varietySeedName
                        ? ` (${detail.varietySeedName})`
                        : ''}
                    </p>
                    <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
                      {detail.displayTitle}
                    </h1>
                  </div>
                  <button
                    type="button"
                    data-testid="buyer-detail-save-btn"
                    onClick={() =>
                      void handleToggleSaveListing(detail.id, detail.isSaved)
                    }
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold ${
                      detail.isSaved
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {detail.isSaved ? (
                      <BookmarkCheck className="h-4 w-4" />
                    ) : (
                      <Bookmark className="h-4 w-4" />
                    )}
                    <span>
                      {detail.isSaved
                        ? t.savedListingButton
                        : t.saveListingButton}
                    </span>
                  </button>
                </div>

                {/* Price & Quantity Strip */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {t.expectedPriceLabel}
                    </p>
                    <p className="mt-0.5 text-2xl font-bold text-slate-900 tabular-nums">
                      ₹{detail.expectedPriceInr.toLocaleString('en-IN')}{' '}
                      <span className="text-xs font-semibold text-slate-600">
                        {getShortPriceUnit(detail.priceUnit)}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600">
                      {detail.pricingMode === 'FIXED'
                        ? t.pricingModeFixed
                        : t.pricingModeNegotiable}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">
                      {t.availableQuantityLabel}
                    </p>
                    <p className="mt-0.5 text-2xl font-bold text-emerald-900 tabular-nums">
                      {detail.availableQuantity.toLocaleString('en-IN')}{' '}
                      <span className="text-sm font-semibold">
                        {getShortMarketplaceUnit(detail.unit)}
                      </span>
                    </p>
                    {detail.minimumOrderQuantity !== null && (
                      <p className="text-xs text-slate-600 tabular-nums">
                        {t.minimumOrderQuantityLabel}:{' '}
                        {detail.minimumOrderQuantity}{' '}
                        {getShortMarketplaceUnit(
                          detail.minimumOrderUnit ?? detail.unit
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {/* GC-14: Verified Organic Certification & Declaration Strip */}
                {detail.organicClaimLabel &&
                  detail.organicClaimLabel !== 'CONVENTIONAL' && (
                    <div
                      data-testid="buyer-detail-organic-claim"
                      className={`rounded-2xl border p-4 text-xs ${
                        detail.organicClaimLabel === 'PGS_CERTIFIED' ||
                        detail.organicClaimLabel === 'NPOP_CERTIFIED'
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                          : 'border-amber-200 bg-amber-50/70 text-amber-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 font-bold">
                        <Leaf className="h-4 w-4 shrink-0" />
                        <span>
                          {detail.organicClaimLabel === 'PGS_CERTIFIED'
                            ? 'Verified PGS-India Organic Certified'
                            : detail.organicClaimLabel === 'NPOP_CERTIFIED'
                              ? 'Verified NPOP Organic Certified'
                              : detail.organicClaimLabel === 'IN_CONVERSION'
                                ? 'In Organic Conversion'
                                : 'Organic Practices Declared (Farmer-Declared, Not Externally Certified)'}
                        </span>
                      </div>
                      {(detail.verifiedCertificationAuthority ||
                        detail.verifiedCertificateNumber ||
                        detail.verifiedCertificateValidUntil) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700 tabular-nums">
                          {detail.verifiedCertificationAuthority && (
                            <span>
                              Authority: {detail.verifiedCertificationAuthority}
                            </span>
                          )}
                          {detail.verifiedCertificateNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                Certificate #{detail.verifiedCertificateNumber}
                              </span>
                            </>
                          )}
                          {detail.verifiedCertificateValidUntil && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                Valid until {detail.verifiedCertificateValidUntil}
                              </span>
                            </>
                          )}
                        </div>
                      )}
                      {detail.organicClaimNote && (
                        <p className="mt-1 text-[11px] text-slate-600">
                          {detail.organicClaimNote}
                        </p>
                      )}
                    </div>
                  )}

                {/* Authenticated Media Gallery (Photos + MP4 Video) */}
                {detail.media.length > 0 && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {detail.media.map((m, idx) => {
                        const urls = detailMediaUrls[m.id];
                        if (m.mediaKind === 'VIDEO') {
                          return (
                            <div
                              key={m.id}
                              className="overflow-hidden rounded-2xl border border-slate-200 bg-black"
                            >
                              {urls?.streamUrl ? (
                                <video
                                  data-testid={`buyer-detail-video-${m.id}`}
                                  src={urls.streamUrl}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  className="h-52 w-full object-contain bg-black"
                                />
                              ) : (
                                <div className="flex h-52 items-center justify-center text-white">
                                  <Loader2 className="h-6 w-6 animate-spin" />
                                </div>
                              )}
                              <div className="flex items-center justify-between bg-slate-900 px-3 py-2 text-[11px] text-slate-200">
                                <span className="truncate">{m.fileName}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxState({
                                      items: lightboxItems,
                                      index: idx,
                                    })
                                  }
                                  className="font-semibold text-emerald-300 hover:underline shrink-0 ml-2"
                                >
                                  Full Screen
                                </button>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <button
                            key={m.id}
                            type="button"
                            data-testid={`buyer-detail-photo-${m.id}`}
                            onClick={() =>
                              setLightboxState({
                                items: lightboxItems,
                                index: idx,
                              })
                            }
                            className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 text-left"
                          >
                            {urls?.contentUrl ? (
                              <img
                                src={urls.contentUrl}
                                alt={m.caption || m.fileName}
                                className="h-52 w-full object-cover transition group-hover:scale-[1.02]"
                              />
                            ) : (
                              <div className="flex h-52 items-center justify-center text-slate-400">
                                <Loader2 className="h-6 w-6 animate-spin" />
                              </div>
                            )}
                            {m.caption && (
                              <p className="bg-white/95 px-3 py-1.5 text-xs text-slate-700 truncate">
                                {m.caption}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {detail.description && (
                  <p className="text-sm leading-relaxed text-slate-700">
                    {detail.description}
                  </p>
                )}

                {/* Quality, Harvest & Pickup Metadata */}
                <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">{t.qualityGradeLabel}</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {getQualityGradeLabel(detail.qualityGrade, t)}
                    </dd>
                    <dd className="text-[11px] text-slate-500">
                      {detail.isVerifiedListing
                        ? t.verifiedListingBadge
                        : t.selfDeclaredQualityDisclaimer}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t.pickupLocationLabel}</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {detail.pickupLocationLabel}
                    </dd>
                    <dd className="text-[11px] text-slate-500">
                      {detail.pickupDistrictName}
                      {detail.pickupStateName
                        ? `, ${detail.pickupStateName}`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">{t.harvestDateLabel}</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {detail.harvestDate} ({detail.cropSeason})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">
                      {t.availableFromDateLabel}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {detail.availableFromDate}
                      {detail.availableUntilDate
                        ? ` — ${detail.availableUntilDate}`
                        : ''}
                    </dd>
                  </div>
                </dl>

                {/* Privacy-Safe Farmer & Traceability Summary */}
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                      <ShieldCheck className="h-4 w-4 text-emerald-800" />
                      <span>{t.traceabilitySummaryLabel}</span>
                    </p>
                    {detail.isVerifiedListing && (
                      <span className="rounded-md bg-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                        {t.verifiedListingBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-800">
                    {detail.farmerDisplayName} · {detail.farmDisplayAlias}
                  </p>
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    {detail.traceability.farmPublicDisplayId} →{' '}
                    {detail.traceability.plotPublicDisplayId} →{' '}
                    {detail.traceability.harvestPublicDisplayId} →{' '}
                    {detail.traceability.produceLotPublicDisplayId}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {t.contactHiddenUntilConsentNote}
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: GC-09 Request Quotation (RFQ) CTA + GC-08 Submit Enquiry Form */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-emerald-950">
                      {t.requestQuotationButton}
                    </h2>
                    <p className="mt-0.5 text-xs text-emerald-900">
                      {t.rfqNoReservationNote}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="open-create-rfq-btn"
                  onClick={() => setShowCreateRfqModal(true)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                >
                  <Package className="h-4 w-4" />
                  <span>{t.requestQuotationButton}</span>
                </button>
              </div>

              <form
                onSubmit={(e) => void handleSubmitEnquiry(e)}
                data-testid="buyer-submit-enquiry-form"
                className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {t.submitEnquiryButton}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {t.contactHiddenUntilConsentNote}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      {t.requestedQuantityLabel} *
                    </label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="any"
                      data-testid="enquiry-qty-input"
                      value={enqQty}
                      onChange={(e) => setEnqQty(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      {t.listingUnitLabel} *
                    </label>
                    <select
                      value={enqUnit}
                      onChange={(e) =>
                        setEnqUnit(e.target.value as MarketplaceQuantityUnit)
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                    >
                      {ALL_QUANTITY_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {getMarketplaceUnitLabel(u, t)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={enqRequestQuote}
                    onChange={(e) => setEnqRequestQuote(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>{t.requestQuotationOnlyLabel}</span>
                </label>

                {!enqRequestQuote && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-800">
                        {t.buyerExpectedPriceLabel}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        data-testid="enquiry-price-input"
                        value={enqPrice}
                        onChange={(e) => setEnqPrice(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-800">
                        {t.priceUnitLabel}
                      </label>
                      <select
                        value={enqPriceUnit}
                        onChange={(e) =>
                          setEnqPriceUnit(e.target.value as MarketplacePriceUnit)
                        }
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                      >
                        {ALL_PRICE_UNITS.map((pu) => (
                          <option key={pu} value={pu}>
                            {getMarketplacePriceUnitLabel(pu, t)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    {t.buyerMessageLabel} *
                  </label>
                  <textarea
                    required
                    minLength={3}
                    rows={3}
                    data-testid="enquiry-message-input"
                    value={enqMessage}
                    onChange={(e) => setEnqMessage(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    {t.preferredContactMethodLabel}
                  </label>
                  <select
                    value={enqContactMethod}
                    onChange={(e) =>
                      setEnqContactMethod(
                        e.target.value as EnquiryPreferredContactMethod
                      )
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="PLATFORM_INQUIRY_ONLY">
                      {t.contactPlatformInquiry}
                    </option>
                    <option value="PHONE_CALLBACK_REQUEST">
                      {t.contactPhoneCallback}
                    </option>
                    <option value="WHATSAPP_CALLBACK_REQUEST">
                      {t.contactWhatsAppCallback}
                    </option>
                    <option value="EMAIL_REPLY">
                      {t.buyerEmailOptionalLabel}
                    </option>
                  </select>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    data-testid="enquiry-consent-checkbox"
                    checked={enqShareConsent}
                    onChange={(e) => setEnqShareConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>{t.shareBuyerContactConsentLabel}</span>
                </label>

                <button
                  type="submit"
                  disabled={submittingEnquiry}
                  data-testid="enquiry-submit-btn"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {submittingEnquiry ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{t.submitEnquiryButton}</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {showCreateRfqModal && listingDetail && (
          <CreateRfqModal
            isOpen={showCreateRfqModal}
            listing={listingDetail}
            buyerProfileId={activeProfileId}
            session={session}
            apiClient={apiClient}
            locale={locale}
            t={t}
            onClose={() => setShowCreateRfqModal(false)}
            onCreated={(createdRfq) => {
              setShowCreateRfqModal(false);
              setSelectedListingId(null);
              setWorkspaceNotice({
                type: 'success',
                text: `RFQ ${createdRfq.rfqCode} submitted to farmer. Track quotations and orders below.`,
              });
              onTabChange('ORDERS');
            }}
          />
        )}

        {lightboxState && (
          <ActivityMediaLightbox
            items={lightboxState.items}
            initialIndex={lightboxState.index}
            onClose={() => setLightboxState(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div data-testid="buyer-marketplace-workspace" className="space-y-6 pb-8">
      {workspaceNotice && (
        <div
          role="status"
          data-testid="buyer-workspace-notice"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
            workspaceNotice.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>{workspaceNotice.text}</span>
          <button
            type="button"
            onClick={() => setWorkspaceNotice(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ==================================================================
          TAB 1: BUYER MARKETPLACE HOME
          ================================================================== */}
      {activeTab === 'HOME' && (
        <div data-testid="buyer-home-screen" className="space-y-6">
          <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 p-6 text-white sm:p-8">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {t.buyerHomeHeading}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-emerald-100">
              {t.buyerHomeSubtitle}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const nextQuery: BuyerDiscoveryQueryDto = {
                  ...searchQuery,
                  search: homeSearchDraft.trim() || undefined,
                  offset: 0,
                };
                setSearchQuery(nextQuery);
                onTabChange('SEARCH');
                void loadSearch(nextQuery);
              }}
              className="mt-5 flex flex-col gap-2.5 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  data-testid="buyer-home-search-input"
                  value={homeSearchDraft}
                  onChange={(e) => setHomeSearchDraft(e.target.value)}
                  placeholder={t.buyerSearchPlaceholder}
                  className="min-h-[46px] w-full rounded-xl bg-white pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                data-testid="buyer-home-search-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
              >
                <Search className="h-4 w-4" />
                <span>{t.buyerNavSearch}</span>
              </button>
            </form>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onTabChange('SAVED')}
                className="flex min-h-[44px] items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-left text-xs font-semibold hover:bg-white/15"
              >
                <span>{t.savedListingsHeading}</span>
                <span className="text-base font-bold tabular-nums">
                  {homeData?.savedListingsCount ?? 0}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onTabChange('ENQUIRIES')}
                className="flex min-h-[44px] items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-left text-xs font-semibold hover:bg-white/15"
              >
                <span>{t.myEnquiriesHeading}</span>
                <span className="text-base font-bold tabular-nums">
                  {homeData?.recentEnquiriesCount ?? 0}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onTabChange('SEARCH')}
                className="col-span-2 flex min-h-[44px] items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-left text-xs font-semibold hover:bg-white/15 sm:col-span-1"
              >
                <span>{t.filterPublished}</span>
                <span className="text-base font-bold tabular-nums">
                  {homeData?.totalPublishedListings ?? 0}
                </span>
              </button>
            </div>
          </div>

          {/* 8 Produce Category Cards */}
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {t.buyerCategoriesHeading}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ALL_PRODUCE_CATEGORIES.map((cat) => {
                const count =
                  homeData?.categories?.find((c) => c.category === cat)
                    ?.count ?? 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`buyer-category-card-${cat}`}
                    onClick={() => {
                      const nextQuery: BuyerDiscoveryQueryDto = {
                        sortBy: 'NEWEST',
                        category: cat,
                        limit: 12,
                        offset: 0,
                      };
                      setSearchQuery(nextQuery);
                      onTabChange('SEARCH');
                      void loadSearch(nextQuery);
                    }}
                    className="flex min-h-[60px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/40"
                  >
                    <span className="text-xs font-bold text-slate-900">
                      {getProduceCategoryLabel(cat, t)}
                    </span>
                    <span className="mt-1 text-xs font-semibold text-emerald-800 tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {loadingHome && !homeData ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-12">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            </div>
          ) : (homeData?.recentlyPublished?.length ?? 0) === 0 ? (
            <div
              data-testid="buyer-home-empty-state"
              className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2"
            >
              <Store className="mx-auto h-10 w-10 text-emerald-700/60" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                {t.buyerNoListingsTitle}
              </h2>
              <p className="mx-auto max-w-md text-sm text-slate-600">
                {t.buyerNoListingsHint}
              </p>
            </div>
          ) : (
            <>
              {/* Recently Published Produce */}
              <section className="space-y-3">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {t.buyerRecentlyPublishedHeading}
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {homeData!.recentlyPublished.map(renderDiscoveryCard)}
                </div>
              </section>

              {/* Near Buyer Sourcing Region */}
              {homeData!.nearBuyerLocation.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {t.buyerNearLocationHeading}
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {homeData!.nearBuyerLocation.map(renderDiscoveryCard)}
                  </div>
                </section>
              )}

              {/* Verified Listings (Shown ONLY when real verified listings exist) */}
              {homeData!.verifiedListings.length > 0 && (
                <section className="space-y-3">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {t.buyerVerifiedListingsHeading}
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {homeData!.verifiedListings.map(renderDiscoveryCard)}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================================================================
          TAB 2: BUYER SEARCH & FILTERS
          ================================================================== */}
      {activeTab === 'SEARCH' && (
        <div data-testid="buyer-search-screen" className="space-y-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  data-testid="buyer-search-input"
                  value={searchQuery.search ?? ''}
                  onChange={(e) =>
                    setSearchQuery((prev) => ({
                      ...prev,
                      search: e.target.value || undefined,
                      offset: 0,
                    }))
                  }
                  placeholder={t.buyerSearchPlaceholder}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <select
                data-testid="buyer-sort-select"
                value={searchQuery.sortBy ?? 'NEWEST'}
                onChange={(e) => {
                  const next: BuyerDiscoveryQueryDto = {
                    ...searchQuery,
                    sortBy: e.target.value as BuyerDiscoverySortBy,
                    offset: 0,
                  };
                  setSearchQuery(next);
                  void loadSearch(next);
                }}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="NEWEST">{t.sortNewestLabel}</option>
                <option value="PRICE_ASC">{t.sortPriceAscLabel}</option>
                <option value="PRICE_DESC">{t.sortPriceDescLabel}</option>
                <option value="QTY_DESC">{t.sortQtyDescLabel}</option>
                <option value="NEAREST">{t.sortNearestLabel}</option>
              </select>

              <button
                type="button"
                data-testid="buyer-toggle-filters-btn"
                onClick={() => setShowFiltersPanel((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Filters</span>
              </button>

              <button
                type="button"
                data-testid="buyer-apply-search-btn"
                onClick={() => void loadSearch()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <Search className="h-4 w-4" />
                <span>{t.buyerNavSearch}</span>
              </button>
            </div>

            {showFiltersPanel && (
              <div
                data-testid="buyer-filters-panel"
                className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.cropCategoryLabel}
                  </label>
                  <select
                    value={searchQuery.category ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        category:
                          (e.target.value as BuyerProduceCategory) || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">{t.filterAllListings}</option>
                    {ALL_PRODUCE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {getProduceCategoryLabel(c, t)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.cropNameLabel}
                  </label>
                  <input
                    type="text"
                    value={searchQuery.cropName ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        cropName: e.target.value || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.varietyOrSeedLabel}
                  </label>
                  <input
                    type="text"
                    value={searchQuery.variety ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        variety: e.target.value || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.qualityGradeLabel}
                  </label>
                  <select
                    value={searchQuery.qualityGrade ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        qualityGrade:
                          (e.target.value as ProduceQualityGrade) || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">{t.filterAllListings}</option>
                    <option value="GRADE_A">{t.gradeAOption}</option>
                    <option value="GRADE_B">{t.gradeBOption}</option>
                    <option value="GRADE_C">{t.gradeCOption}</option>
                    <option value="OTHER">{t.gradeOtherOption}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.buyerStateLabel}
                  </label>
                  <input
                    type="text"
                    value={searchQuery.state ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        state: e.target.value || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.buyerDistrictLabel}
                  </label>
                  <input
                    type="text"
                    value={searchQuery.district ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        district: e.target.value || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.expectedPriceLabel} (Min ₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={searchQuery.minPriceInr ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        minPriceInr: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.expectedPriceLabel} (Max ₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={searchQuery.maxPriceInr ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        maxPriceInr: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.availableQuantityLabel} (Min kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={searchQuery.minAvailableKg ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        minAvailableKg: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    {t.availableFromDateLabel}
                  </label>
                  <input
                    type="date"
                    value={searchQuery.availableOnDate ?? ''}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        availableOnDate: e.target.value || undefined,
                        offset: 0,
                      }))
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-xs tabular-nums"
                  />
                </div>

                <label className="flex min-h-[44px] items-center gap-2 self-end rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={Boolean(searchQuery.verifiedOnly)}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        verifiedOnly: e.target.checked || undefined,
                        offset: 0,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                  />
                  <span>{t.verifiedOnlyFilterLabel}</span>
                </label>

                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    data-testid="buyer-clear-filters-btn"
                    onClick={() => {
                      const reset: BuyerDiscoveryQueryDto = {
                        sortBy: 'NEWEST',
                        limit: 12,
                        offset: 0,
                      };
                      setSearchQuery(reset);
                      void loadSearch(reset);
                    }}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {t.clearFiltersButton}
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadSearch()}
                    className="min-h-[44px] flex-1 rounded-xl bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>

          {loadingSearch ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-12">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            </div>
          ) : searchResults.items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
              <Search className="mx-auto h-9 w-9 text-slate-400" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                {t.buyerNoListingsTitle}
              </h2>
              <p className="mx-auto max-w-md text-sm text-slate-600">
                {t.buyerNoListingsHint}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {searchResults.items.map(renderDiscoveryCard)}
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
                <span className="tabular-nums">
                  {searchResults.totalCount} {t.filterPublished}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={(searchQuery.offset ?? 0) <= 0}
                    onClick={() => {
                      const next = {
                        ...searchQuery,
                        offset: Math.max(
                          0,
                          (searchQuery.offset ?? 0) - (searchQuery.limit ?? 12)
                        ),
                      };
                      setSearchQuery(next);
                      void loadSearch(next);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={!searchResults.hasMore}
                    onClick={() => {
                      const next = {
                        ...searchQuery,
                        offset:
                          (searchQuery.offset ?? 0) + (searchQuery.limit ?? 12),
                      };
                      setSearchQuery(next);
                      void loadSearch(next);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-700 disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================================================================
          TAB 3: SAVED LISTINGS (FAVOURITES)
          ================================================================== */}
      {activeTab === 'SAVED' && (
        <div data-testid="buyer-saved-screen" className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-bold text-slate-900">
              {t.savedListingsHeading}
            </h1>
            <button
              type="button"
              onClick={() => void loadSaved()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              <RefreshCw
                className={`h-4 w-4 ${loadingSaved ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>

          {loadingSaved && savedItems.length === 0 ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-12">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            </div>
          ) : savedItems.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
              <Bookmark className="mx-auto h-9 w-9 text-emerald-700/60" />
              <p className="text-sm font-semibold text-slate-700">
                {t.savedListingsEmpty}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {savedItems.map((item) => {
                const unavailableMsg = getSavedAvailabilityLabel(
                  item.availabilityStatus,
                  t
                );
                return (
                  <article
                    key={item.savedId}
                    data-testid={`buyer-saved-card-${item.listingPublicDisplayId}`}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="space-y-2">
                      {unavailableMsg && (
                        <div
                          data-testid={`saved-unavailable-banner-${item.listingPublicDisplayId}`}
                          className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          <span>{unavailableMsg}</span>
                        </div>
                      )}
                      <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                        {item.listingPublicDisplayId} · {item.cropName}
                      </p>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        {item.displayTitle}
                      </h2>
                      {item.expectedPriceInr !== null && (
                        <p className="text-base font-bold text-slate-900 tabular-nums">
                          ₹{item.expectedPriceInr.toLocaleString('en-IN')}{' '}
                          {item.priceUnit ? getShortPriceUnit(item.priceUnit) : ''}
                          {item.availableQuantity !== null && item.unit
                            ? ` · ${item.availableQuantity.toLocaleString('en-IN')} ${getShortMarketplaceUnit(item.unit)}`
                            : ''}
                        </p>
                      )}
                      {item.pickupLocationLabel && (
                        <p className="flex items-center gap-1 text-xs text-slate-600">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          <span>{item.pickupLocationLabel}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
                      {item.isAvailable && (
                        <button
                          type="button"
                          onClick={() => void openListingDetail(item.listingId)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          {t.viewDetails}
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`buyer-remove-saved-${item.listingPublicDisplayId}`}
                        onClick={() => {
                          setConfirmError(null);
                          setRemoveSavedTarget(item);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.removeSavedButton}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================
          TAB 4: BUYER MY ENQUIRIES
          ================================================================== */}
      {activeTab === 'ENQUIRIES' && (
        <div data-testid="buyer-enquiries-screen" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-xl font-bold text-slate-900">
              {t.myEnquiriesHeading}
            </h1>
            <button
              type="button"
              onClick={() => void loadEnquiries()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              <RefreshCw
                className={`h-4 w-4 ${loadingEnquiries ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                {
                  key: 'ALL',
                  label: t.filterAllListings,
                  count: enquiriesData?.summary?.total ?? 0,
                },
                {
                  key: 'SUBMITTED',
                  label: t.enquiryStatusSubmitted,
                  count: enquiriesData?.summary?.submittedCount ?? 0,
                },
                {
                  key: 'VIEWED',
                  label: t.enquiryStatusViewed,
                  count: enquiriesData?.summary?.viewedCount ?? 0,
                },
                {
                  key: 'RESPONDED',
                  label: t.enquiryStatusResponded,
                  count: enquiriesData?.summary?.respondedCount ?? 0,
                },
                {
                  key: 'DECLINED',
                  label: t.enquiryStatusDeclined,
                  count: enquiriesData?.summary?.declinedCount ?? 0,
                },
                {
                  key: 'CANCELLED',
                  label: t.enquiryStatusCancelled,
                  count: enquiriesData?.summary?.cancelledCount ?? 0,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEnquiryStatusFilter(tab.key)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  enquiryStatusFilter === tab.key
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
                <span className="tabular-nums opacity-80">({tab.count})</span>
              </button>
            ))}
          </div>

          {loadingEnquiries && (enquiriesData?.items?.length ?? 0) === 0 ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-12">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            </div>
          ) : (enquiriesData?.items?.length ?? 0) === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
              <MessageSquare className="mx-auto h-9 w-9 text-emerald-700/60" />
              <p className="text-sm font-semibold text-slate-700">
                {t.myEnquiriesEmpty}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {enquiriesData!.items.map((enq) => {
                const badge = getEnquiryStatusBadge(enq.enquiryStatus, t);
                const canCancel =
                  enq.enquiryStatus === 'SUBMITTED' ||
                  enq.enquiryStatus === 'VIEWED' ||
                  enq.enquiryStatus === 'RESPONDED';
                return (
                  <article
                    key={enq.id}
                    data-testid={`buyer-enquiry-card-${enq.publicDisplayId}`}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                          {enq.publicDisplayId} · {enq.cropName} ·{' '}
                          {enq.listingPublicDisplayId}
                        </p>
                        <h2 className="mt-0.5 text-base font-bold text-slate-900">
                          {enq.listingTitle}
                        </h2>
                        <p className="text-xs text-slate-600">
                          {enq.counterparty.farmerDisplayName} ·{' '}
                          {enq.counterparty.farmDisplayAlias} ·{' '}
                          {enq.counterparty.pickupLocationLabel}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                      <div>
                        <p className="text-slate-500">
                          {t.requestedQuantityLabel}
                        </p>
                        <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                          {enq.requestedQuantity.toLocaleString('en-IN')}{' '}
                          {getShortMarketplaceUnit(enq.unit)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">
                          {t.buyerExpectedPriceLabel}
                        </p>
                        <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                          {enq.requestQuotationOnly ||
                          enq.expectedPriceInr === null
                            ? t.requestQuotationOnlyLabel
                            : `₹${enq.expectedPriceInr.toLocaleString('en-IN')} ${
                                enq.priceUnit
                                  ? getShortPriceUnit(enq.priceUnit)
                                  : ''
                              }`}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-slate-800">{enq.buyerMessage}</p>

                    {/* Consent-controlled Farmer Contact */}
                    {enq.counterparty.farmerContactShared &&
                    enq.counterparty.farmerPhoneE164 ? (
                      <div
                        data-testid={`farmer-shared-phone-${enq.publicDisplayId}`}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 tabular-nums"
                      >
                        <Phone className="h-4 w-4 text-emerald-800" />
                        <span>{enq.counterparty.farmerPhoneE164}</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        {t.contactHiddenUntilConsentNote}
                      </p>
                    )}

                    {/* Farmer Responses */}
                    {enq.responses.length > 0 && (
                      <div className="space-y-2 border-t border-slate-100 pt-3">
                        {enq.responses.map((resp) => (
                          <div
                            key={resp.id}
                            className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-emerald-950">
                                {resp.responderDisplayName}
                              </span>
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                {resp.createdAt.slice(0, 16).replace('T', ' ')}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-800">
                              {resp.message}
                            </p>
                            {resp.quotedPriceInr !== null && (
                              <p className="mt-1 font-bold text-emerald-900 tabular-nums">
                                ₹{resp.quotedPriceInr.toLocaleString('en-IN')}{' '}
                                {resp.quotedPriceUnit
                                  ? getShortPriceUnit(resp.quotedPriceUnit)
                                  : ''}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {canCancel && (
                      <div className="border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          data-testid={`buyer-cancel-enquiry-${enq.publicDisplayId}`}
                          onClick={() => {
                            setConfirmError(null);
                            setCancelEnquiryTarget(enq);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-800"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>{t.cancelEnquiryButton}</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================
          TAB 4B: GC-09 BUYER RFQs, QUOTATIONS, ORDERS & GC-10 PAYMENTS/REFUNDS
          ================================================================== */}
      {activeTab === 'ORDERS' && (
        <div data-testid="buyer-orders-screen" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-xl font-bold text-slate-900">
              {t.buyerNavOrders}
            </h1>
            <div
              role="tablist"
              aria-label="Buyer Orders and Payments"
              className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={buyerOrdersSubView === 'COMMERCE'}
                data-testid="buyer-orders-subtab-commerce"
                onClick={() => setBuyerOrdersSubView('COMMERCE')}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  buyerOrdersSubView === 'COMMERCE'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.buyerNavOrders}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={buyerOrdersSubView === 'FINANCE'}
                data-testid="buyer-orders-subtab-finance"
                onClick={() => setBuyerOrdersSubView('FINANCE')}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  buyerOrdersSubView === 'FINANCE'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.buyerPaymentsAndRefundsTab}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={buyerOrdersSubView === 'LOGISTICS'}
                data-testid="buyer-orders-subtab-logistics"
                onClick={() => setBuyerOrdersSubView('LOGISTICS')}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  buyerOrdersSubView === 'LOGISTICS'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.buyerDeliveriesTabLabel}
              </button>
            </div>
          </div>
          {buyerOrdersSubView === 'FINANCE' ? (
            <FinancialManagementHub
              role="BUYER"
              session={session}
              apiClient={apiClient}
              locale={locale}
              t={t}
              buyerProfileId={activeProfileId}
            />
          ) : buyerOrdersSubView === 'LOGISTICS' ? (
            <LogisticsFulfilmentHub
              role="BUYER"
              session={session}
              apiClient={apiClient}
              locale={locale}
              t={t}
            />
          ) : (
            <CommercialHubPanel
              role="BUYER"
              session={session}
              apiClient={apiClient}
              locale={locale}
              t={t}
              buyerProfileId={activeProfileId}
            />
          )}
        </div>
      )}

      {/* ==================================================================
          TAB 5: BUYER PROFILE, MULTI-PROFILE & ROLE SWITCHING
          ================================================================== */}
      {activeTab === 'PROFILE' && (
        <div data-testid="buyer-profile-screen" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-xl font-bold text-slate-900">
              {t.buyerNavProfile}
            </h1>
            <button
              type="button"
              data-testid="add-buyer-profile-btn"
              onClick={openCreateProfileForm}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              <Plus className="h-4 w-4" />
              <span>{t.addAnotherBuyerProfileButton.replace(/^\+\s*/, '')}</span>
            </button>
          </div>

          {/* Profile Create / Edit Form */}
          {profileFormMode && (
            <form
              onSubmit={(e) => void handleSaveProfileForm(e)}
              data-testid="buyer-profile-form"
              className="rounded-3xl border border-emerald-200 bg-white p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  {profileFormMode === 'CREATE'
                    ? t.createBuyerProfileButton
                    : t.editBuyerProfileButton}
                </h2>
                <button
                  type="button"
                  onClick={() => setProfileFormMode(null)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.buyerFullNameLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    value={profFullName}
                    onChange={(e) => setProfFullName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.buyerTypeLabel} *
                  </label>
                  <select
                    value={profBuyerType}
                    onChange={(e) =>
                      setProfBuyerType(e.target.value as BuyerType)
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {ALL_BUYER_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {getBuyerTypeLabel(bt, t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.buyerEmailOptionalLabel}
                  </label>
                  <input
                    type="email"
                    value={profEmail}
                    onChange={(e) => setProfEmail(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {profBuyerType !== 'INDIVIDUAL' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.buyerBusinessNameOptionalLabel}
                      </label>
                      <input
                        type="text"
                        value={profBusinessName}
                        onChange={(e) => setProfBusinessName(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.buyerGstinOptionalLabel}
                      </label>
                      <input
                        type="text"
                        value={profGstin}
                        onChange={(e) => setProfGstin(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.buyerStateLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    value={profState}
                    onChange={(e) => setProfState(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.buyerDistrictLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    value={profDistrict}
                    onChange={(e) => setProfDistrict(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.buyerTalukaCityLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    value={profTaluka}
                    onChange={(e) => setProfTaluka(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.buyerPreferredCategoriesLabel}
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ALL_PRODUCE_CATEGORIES.map((cat) => {
                    const selected = profCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() =>
                          setProfCategories((prev) =>
                            prev.includes(cat)
                              ? prev.filter((c) => c !== cat)
                              : [...prev, cat]
                          )
                        }
                        className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                          selected
                            ? 'border-emerald-800 bg-emerald-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {getProduceCategoryLabel(cat, t)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.buyerPreferredRegionsLabel}
                </label>
                <input
                  type="text"
                  value={profRegionsText}
                  onChange={(e) => setProfRegionsText(e.target.value)}
                  placeholder="Nashik, Pune, Satara"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setProfileFormMode(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  {t.cancelButton}
                </button>
                <button
                  type="submit"
                  disabled={confirmBusy}
                  data-testid="buyer-profile-save-btn"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {confirmBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {profileFormMode === 'CREATE'
                      ? t.createBuyerProfileButton
                      : t.editBuyerProfileButton}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Profiles List */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(accountOverview?.profiles ?? []).map((prof) => {
              const isActive = prof.profileStatus === 'ACTIVE';
              return (
                <article
                  key={prof.id}
                  data-testid={`buyer-profile-card-${prof.publicDisplayId}`}
                  className={`rounded-2xl border p-5 space-y-3 ${
                    prof.isDefault && isActive
                      ? 'border-emerald-700 bg-emerald-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                        {prof.publicDisplayId} ·{' '}
                        {getBuyerTypeLabel(prof.buyerType, t)}
                      </p>
                      <h2 className="mt-0.5 font-display text-base font-bold text-slate-900">
                        {prof.fullName}
                      </h2>
                      {prof.businessName && (
                        <p className="text-xs font-semibold text-slate-700">
                          {prof.businessName}
                          {prof.gstinOrRegNumber
                            ? ` · ${prof.gstinOrRegNumber}`
                            : ''}
                        </p>
                      )}
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                        !isActive
                          ? 'bg-slate-200 text-slate-700'
                          : prof.isDefault
                            ? 'bg-emerald-800 text-white'
                            : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {!isActive
                        ? prof.profileStatus
                        : prof.isDefault
                          ? t.currentWorkspaceBadge
                          : 'ACTIVE'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600">
                    {prof.talukaOrCity}, {prof.districtName}, {prof.stateName} ·{' '}
                    {prof.maskedPhone}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Verification: {prof.verificationStatus}
                  </p>

                  {isActive && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      {!prof.isDefault && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiClient.setDefaultBuyerProfile(
                              session,
                              prof.id
                            );
                            await loadAccountOverview();
                          }}
                          className="min-h-[44px] rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          {t.setDefaultProfileButton}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditProfileForm(prof)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{t.editBuyerProfileButton}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`deactivate-buyer-profile-${prof.publicDisplayId}`}
                        onClick={() => {
                          setConfirmError(null);
                          setDeactivateTarget(prof);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        <span>{t.deactivateBuyerProfileButton}</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Role Switching Card (Buyer -> Farmer Mode without duplicate identity) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Tractor className="h-5 w-5 text-emerald-800" />
              <h2 className="font-display text-base font-bold text-slate-900">
                {t.switchToFarmerModeButton}
              </h2>
            </div>
            {accountOverview?.hasFarmerWorkspace ? (
              <button
                type="button"
                disabled={switchFarmerBusy}
                data-testid="buyer-profile-switch-farmer-btn"
                onClick={() => void handleSwitchToFarmerMode()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                {switchFarmerBusy && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <span>{t.switchToFarmerModeButton}</span>
              </button>
            ) : showCreateFarmerInput ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={newFarmerName}
                  onChange={(e) => setNewFarmerName(e.target.value)}
                  placeholder={t.farmerNamePlaceholder}
                  className="min-h-[44px] flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={switchFarmerBusy || !newFarmerName.trim()}
                  onClick={() => void handleSwitchToFarmerMode(newFarmerName)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {switchFarmerBusy && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>{t.switchToFarmerModeButton}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowCreateFarmerInput(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <Tractor className="h-4 w-4" />
                <span>{t.switchToFarmerModeButton}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modals */}
      {removeSavedTarget && (
        <ActionConfirmationModal
          testId="remove-saved-confirm-modal"
          title={t.removeSavedButton}
          entityLabel={`${removeSavedTarget.listingPublicDisplayId} · ${removeSavedTarget.displayTitle}`}
          description={t.savedListingsHeading}
          confirmButtonLabel={t.removeSavedButton}
          cancelButtonLabel={t.cancelButton}
          tone="warning"
          isSubmitting={confirmBusy}
          errorMessage={confirmError}
          onConfirm={async () => {
            setConfirmBusy(true);
            setConfirmError(null);
            try {
              await apiClient.removeBuyerSavedListing(
                session,
                removeSavedTarget.listingId,
                activeProfileId
              );
              setRemoveSavedTarget(null);
              await loadSaved();
            } catch (err) {
              setConfirmError(
                err instanceof FarmerApiClientError
                  ? err.farmerFriendlyMessage
                  : 'Could not remove saved listing.'
              );
            } finally {
              setConfirmBusy(false);
            }
          }}
          onCancel={() => {
            if (!confirmBusy) setRemoveSavedTarget(null);
          }}
        />
      )}

      {cancelEnquiryTarget && (
        <ActionConfirmationModal
          testId="cancel-enquiry-confirm-modal"
          title={t.cancelEnquiryButton}
          entityLabel={`${cancelEnquiryTarget.publicDisplayId} · ${cancelEnquiryTarget.listingTitle}`}
          description={t.myEnquiriesHeading}
          confirmButtonLabel={t.cancelEnquiryButton}
          cancelButtonLabel={t.cancelButton}
          tone="danger"
          showReasonInput
          isSubmitting={confirmBusy}
          errorMessage={confirmError}
          onConfirm={async (reason) => {
            setConfirmBusy(true);
            setConfirmError(null);
            try {
              await apiClient.cancelBuyerEnquiry(
                session,
                cancelEnquiryTarget.id,
                { reason }
              );
              setCancelEnquiryTarget(null);
              await loadEnquiries();
            } catch (err) {
              setConfirmError(
                err instanceof FarmerApiClientError
                  ? err.farmerFriendlyMessage
                  : 'Could not cancel enquiry.'
              );
            } finally {
              setConfirmBusy(false);
            }
          }}
          onCancel={() => {
            if (!confirmBusy) setCancelEnquiryTarget(null);
          }}
        />
      )}

      {deactivateTarget && (
        <ActionConfirmationModal
          testId="deactivate-profile-confirm-modal"
          title={t.deactivateBuyerProfileButton}
          entityLabel={`${deactivateTarget.publicDisplayId} · ${deactivateTarget.fullName}`}
          description={t.buyerRegistrationSubtitle}
          confirmButtonLabel={t.deactivateBuyerProfileButton}
          cancelButtonLabel={t.cancelButton}
          tone="danger"
          showReasonInput
          isSubmitting={confirmBusy}
          errorMessage={confirmError}
          onConfirm={async (reason) => {
            setConfirmBusy(true);
            setConfirmError(null);
            try {
              await apiClient.deactivateBuyerProfile(
                session,
                deactivateTarget.id,
                { reason }
              );
              setDeactivateTarget(null);
              await loadAccountOverview();
            } catch (err) {
              setConfirmError(
                err instanceof FarmerApiClientError
                  ? err.farmerFriendlyMessage
                  : 'Could not deactivate profile.'
              );
            } finally {
              setConfirmBusy(false);
            }
          }}
          onCancel={() => {
            if (!confirmBusy) setDeactivateTarget(null);
          }}
        />
      )}
    </div>
  );
}
