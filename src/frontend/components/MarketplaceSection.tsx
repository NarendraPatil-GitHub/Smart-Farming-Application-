import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Archive,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  CloudOff,
  Edit3,
  Film,
  Image as ImageIcon,
  Leaf,
  Loader2,
  MapPin,
  Package,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type { ProduceQualityGrade } from '../../backend/core-domain/dto/harvest-produce.dto';
import type {
  CreateMarketplaceListingRequestDto,
  EligibleProduceLotForListingDto,
  MarketplaceContactPreference,
  MarketplaceDashboardResponseDto,
  MarketplaceDeliveryOption,
  MarketplaceLifecycleAction,
  MarketplaceListingMediaDto,
  MarketplaceListingResponseDto,
  MarketplaceListingStatus,
  MarketplacePriceUnit,
  MarketplacePricingMode,
  MarketplaceQuantityUnit,
  UpdateMarketplaceListingRequestDto,
} from '../../backend/core-domain/dto/marketplace.dto';
import type {
  CertificationApplicationDto,
  OrganicMarketplaceClaimLabel,
} from '../../backend/core-domain/dto/organic-certification.dto';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
  PendingOfflineMarketplaceDraft,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import {
  DEFAULT_ACTIVITY_PHOTO_MAX_BYTES,
  DEFAULT_ACTIVITY_VIDEO_MAX_BYTES,
  formatMediaBytes,
  validateActivityMediaFile,
} from '../../shared/validation/activity-media-validation';
import { ActionConfirmationModal } from './ActionConfirmationModal';
import {
  ActivityLightboxMediaItem,
  ActivityMediaLightbox,
  mapMarketplaceMediaToLightboxItem,
} from './ActivityMediaLightbox';
import { FarmerVoiceInputButton } from './FarmerVoiceAndPwa';

// ============================================================================
// HELPER LABELS (EN / HI / MR)
// ============================================================================
export function getMarketplaceUnitLabel(
  unit: MarketplaceQuantityUnit,
  t: FarmerTranslations
): string {
  switch (unit) {
    case 'KG':
      return t.unitKg;
    case 'GRAM':
      return t.unitGram;
    case 'QUINTAL':
      return t.unitQuintal;
    case 'METRIC_TONNE':
      return t.unitMetricTonne;
    case 'LITRE':
      return t.unitLitre;
    case 'MILLILITRE':
      return t.unitMillilitre;
    case 'PIECE_UNIT':
      return t.unitPiece;
    case 'CRATE':
      return t.unitCrate;
    case 'OTHER':
    default:
      return t.unitOther;
  }
}

export function getShortMarketplaceUnit(unit: MarketplaceQuantityUnit): string {
  switch (unit) {
    case 'KG':
      return 'kg';
    case 'GRAM':
      return 'g';
    case 'QUINTAL':
      return 'qtl';
    case 'METRIC_TONNE':
      return 'MT';
    case 'LITRE':
      return 'L';
    case 'MILLILITRE':
      return 'mL';
    case 'PIECE_UNIT':
      return 'pcs';
    case 'CRATE':
      return 'crates';
    case 'OTHER':
    default:
      return 'units';
  }
}

export function getMarketplacePriceUnitLabel(
  unit: MarketplacePriceUnit,
  t: FarmerTranslations
): string {
  switch (unit) {
    case 'PER_KG':
      return t.pricePerKg;
    case 'PER_QUINTAL':
      return t.pricePerQuintal;
    case 'PER_METRIC_TONNE':
      return t.pricePerMetricTonne;
    case 'PER_GRAM':
      return t.pricePerGram;
    case 'PER_LITRE':
      return t.pricePerLitre;
    case 'PER_CRATE':
      return t.pricePerCrate;
    case 'PER_PIECE_UNIT':
      return t.pricePerPiece;
    case 'PER_LOT':
      return t.pricePerLot;
    case 'OTHER':
    default:
      return t.priceOther;
  }
}

export function getShortPriceUnit(unit: MarketplacePriceUnit): string {
  switch (unit) {
    case 'PER_KG':
      return '/kg';
    case 'PER_QUINTAL':
      return '/qtl';
    case 'PER_METRIC_TONNE':
      return '/MT';
    case 'PER_GRAM':
      return '/g';
    case 'PER_LITRE':
      return '/L';
    case 'PER_CRATE':
      return '/crate';
    case 'PER_PIECE_UNIT':
      return '/pc';
    case 'PER_LOT':
      return '/lot';
    case 'OTHER':
    default:
      return '/unit';
  }
}

export function getListingStatusDisplay(
  status: MarketplaceListingStatus,
  t: FarmerTranslations
): {
  readonly label: string;
  readonly textClass: string;
  readonly icon: React.ReactNode;
} {
  switch (status) {
    case 'PUBLISHED':
      return {
        label: t.listingStatusPublished,
        textClass: 'text-emerald-800',
        icon: <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />,
      };
    case 'PENDING_REVIEW':
      return {
        label: t.listingStatusPendingReview,
        textClass: 'text-amber-900',
        icon: <Clock className="h-4 w-4 text-amber-700 shrink-0" />,
      };
    case 'PAUSED':
      return {
        label: t.listingStatusPaused,
        textClass: 'text-slate-700',
        icon: <PauseCircle className="h-4 w-4 text-slate-600 shrink-0" />,
      };
    case 'SOLD_OUT':
      return {
        label: t.listingStatusSoldOut,
        textClass: 'text-sky-900',
        icon: <ShoppingBag className="h-4 w-4 text-sky-700 shrink-0" />,
      };
    case 'WITHDRAWN':
      return {
        label: t.listingStatusWithdrawn,
        textClass: 'text-slate-600',
        icon: <XCircle className="h-4 w-4 text-slate-500 shrink-0" />,
      };
    case 'ARCHIVED':
      return {
        label: t.listingStatusArchived,
        textClass: 'text-slate-500',
        icon: <Archive className="h-4 w-4 text-slate-500 shrink-0" />,
      };
    case 'REJECTED':
      return {
        label: t.listingStatusRejected,
        textClass: 'text-rose-800',
        icon: <AlertCircle className="h-4 w-4 text-rose-700 shrink-0" />,
      };
    case 'DRAFT':
    default:
      return {
        label: t.listingStatusDraft,
        textClass: 'text-slate-700',
        icon: <Edit3 className="h-4 w-4 text-slate-600 shrink-0" />,
      };
  }
}

function getCompatibleUnitsForLot(
  lot: EligibleProduceLotForListingDto
): readonly MarketplaceQuantityUnit[] {
  if (lot.lotUnitDimension === 'WEIGHT_MASS') {
    return ['KG', 'QUINTAL', 'METRIC_TONNE', 'GRAM'];
  }
  if (lot.lotUnitDimension === 'VOLUME') {
    return ['LITRE', 'MILLILITRE'];
  }
  return [lot.lotUnit];
}

function getDefaultPriceUnitForQuantityUnit(
  unit: MarketplaceQuantityUnit
): MarketplacePriceUnit {
  switch (unit) {
    case 'QUINTAL':
      return 'PER_QUINTAL';
    case 'METRIC_TONNE':
      return 'PER_METRIC_TONNE';
    case 'GRAM':
      return 'PER_GRAM';
    case 'LITRE':
    case 'MILLILITRE':
      return 'PER_LITRE';
    case 'CRATE':
      return 'PER_CRATE';
    case 'PIECE_UNIT':
      return 'PER_PIECE_UNIT';
    case 'KG':
      return 'PER_KG';
    default:
      return 'PER_LOT';
  }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

// ============================================================================
// AUTHENTICATED LISTING MEDIA THUMBNAIL (ZERO BROKEN IMAGES)
// ============================================================================
interface MarketplaceMediaThumbProps {
  readonly media: MarketplaceListingMediaDto;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly onClick: () => void;
}

function MarketplaceMediaThumb(props: MarketplaceMediaThumbProps) {
  const { media, session, apiClient, onClick } = props;
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (media.mediaKind === 'VIDEO') return;
    const controller = new AbortController();
    let revokedUrl: string | null = null;
    apiClient
      .fetchAuthenticatedMarketplaceMediaBlobUrl(
        session,
        media.listingId,
        media.id,
        controller.signal
      )
      .then((url) => {
        revokedUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      });
    return () => {
      controller.abort();
      if (revokedUrl) {
        try {
          URL.revokeObjectURL(revokedUrl);
        } catch {
          // Ignore revoke errors
        }
      }
    };
  }, [apiClient, media.id, media.listingId, media.mediaKind, session]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View ${media.fileName}`}
      className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-left transition hover:border-emerald-600 focus-visible:outline-2 focus-visible:outline-emerald-700"
    >
      {media.mediaKind === 'VIDEO' ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-slate-900 text-white">
          <Play className="h-5 w-5 fill-white" />
          <span className="mt-1 text-[10px] font-semibold">MP4</span>
        </div>
      ) : blobUrl && !failed ? (
        <img
          src={blobUrl}
          alt={media.caption || media.fileName}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-slate-400">
          {failed ? (
            <ImageIcon className="h-5 w-5" />
          ) : (
            <Loader2 className="h-4 w-4 animate-spin" />
          )}
        </div>
      )}
    </button>
  );
}

// ============================================================================
// 1. FARMER MARKETPLACE DASHBOARD SCREEN
// ============================================================================
export type MarketplaceStatusFilterTab =
  | 'ALL'
  | 'PUBLISHED'
  | 'PENDING_REVIEW'
  | 'DRAFT'
  | 'PAUSED'
  | 'SOLD_OUT'
  | 'WITHDRAWN_OR_ARCHIVED'
  | 'REJECTED';

export interface MarketplaceDashboardScreenProps {
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly dashboard: MarketplaceDashboardResponseDto | null;
  readonly eligibleLots: readonly EligibleProduceLotForListingDto[];
  readonly offlineDrafts: readonly PendingOfflineMarketplaceDraft[];
  readonly isOnline: boolean;
  readonly isLoading: boolean;
  readonly onBackToHome: () => void;
  readonly onRefresh: () => void;
  readonly onOpenCreateListing: (produceLotId?: string) => void;
  readonly onOpenEditListing: (listing: MarketplaceListingResponseDto) => void;
  readonly onTransitionListing: (
    listing: MarketplaceListingResponseDto,
    action: MarketplaceLifecycleAction,
    reason?: string
  ) => Promise<void>;
  readonly onModerateListing: (
    listing: MarketplaceListingResponseDto,
    decision: 'APPROVE' | 'REJECT',
    notes?: string
  ) => Promise<void>;
  readonly onDeleteListing: (
    listing: MarketplaceListingResponseDto,
    reason?: string
  ) => Promise<void>;
  readonly onDeleteListingMedia: (
    listingId: string,
    mediaId: string,
    reason?: string
  ) => Promise<void>;
  readonly onSyncOfflineDraft: (draft: PendingOfflineMarketplaceDraft) => Promise<void>;
  readonly onDiscardOfflineDraft: (clientListingId: string) => void;
  readonly incomingEnquiriesContent?: React.ReactNode;
  readonly incomingEnquiriesBadgeCount?: number;
  readonly commercialOrdersContent?: React.ReactNode;
  readonly commercialOrdersBadgeCount?: number;
  readonly financeContent?: React.ReactNode;
  readonly logisticsContent?: React.ReactNode;
  readonly initialSubTab?:
    | 'LISTINGS'
    | 'INCOMING_ENQUIRIES'
    | 'COMMERCE'
    | 'FINANCE'
    | 'LOGISTICS';
}

export function MarketplaceDashboardScreen(
  props: MarketplaceDashboardScreenProps
) {
  const {
    t,
    session,
    apiClient,
    dashboard,
    eligibleLots: rawEligibleLots,
    offlineDrafts: rawOfflineDrafts,
    isOnline,
    isLoading,
    onBackToHome,
    onRefresh,
    onOpenCreateListing,
    onOpenEditListing,
    onTransitionListing,
    onModerateListing,
    onDeleteListing,
    onDeleteListingMedia,
    onSyncOfflineDraft,
    onDiscardOfflineDraft,
    incomingEnquiriesContent,
    incomingEnquiriesBadgeCount = 0,
    commercialOrdersContent,
    commercialOrdersBadgeCount = 0,
    financeContent,
    logisticsContent,
    initialSubTab = 'LISTINGS',
  } = props;

  const eligibleLots: readonly EligibleProduceLotForListingDto[] = Array.isArray(
    rawEligibleLots
  )
    ? rawEligibleLots
    : [];
  const offlineDrafts: readonly PendingOfflineMarketplaceDraft[] = Array.isArray(
    rawOfflineDrafts
  )
    ? rawOfflineDrafts
    : [];

  const [marketplaceSubTab, setMarketplaceSubTab] = useState<
    'LISTINGS' | 'INCOMING_ENQUIRIES' | 'COMMERCE' | 'FINANCE' | 'LOGISTICS'
  >(initialSubTab);
  const [statusFilter, setStatusFilter] =
    useState<MarketplaceStatusFilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxState, setLightboxState] = useState<{
    readonly listing: MarketplaceListingResponseDto;
    readonly items: readonly ActivityLightboxMediaItem[];
    readonly index: number;
  } | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<{
    readonly title: string;
    readonly entityLabel: string;
    readonly description: string;
    readonly confirmButtonLabel: string;
    readonly tone: 'danger' | 'warning';
    readonly requireReason?: boolean;
    readonly run: (reason?: string) => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const summary = dashboard?.summary;
  const listings: readonly MarketplaceListingResponseDto[] = Array.isArray(
    dashboard?.items
  )
    ? dashboard.items
    : [];

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((item) => {
      if (statusFilter === 'WITHDRAWN_OR_ARCHIVED') {
        if (
          item.listingStatus !== 'WITHDRAWN' &&
          item.listingStatus !== 'ARCHIVED'
        ) {
          return false;
        }
      } else if (statusFilter !== 'ALL' && item.listingStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.displayTitle.toLowerCase().includes(q) ||
        item.cropName.toLowerCase().includes(q) ||
        (item.varietySeedName ?? '').toLowerCase().includes(q) ||
        item.listingCode.toLowerCase().includes(q) ||
        item.produceLotCode.toLowerCase().includes(q) ||
        item.pickupLocationLabel.toLowerCase().includes(q)
      );
    });
  }, [listings, searchQuery, statusFilter]);

  const filterTabs: readonly {
    readonly key: MarketplaceStatusFilterTab;
    readonly label: string;
    readonly count: number;
  }[] = [
    { key: 'ALL', label: t.filterAllListings, count: summary?.totalListings ?? 0 },
    {
      key: 'PUBLISHED',
      label: t.filterPublished,
      count: summary?.publishedCount ?? 0,
    },
    {
      key: 'PENDING_REVIEW',
      label: t.filterPendingReview,
      count: summary?.pendingReviewCount ?? 0,
    },
    { key: 'DRAFT', label: t.filterDrafts, count: summary?.draftCount ?? 0 },
    { key: 'PAUSED', label: t.filterPaused, count: summary?.pausedCount ?? 0 },
    { key: 'SOLD_OUT', label: t.filterSoldOut, count: summary?.soldOutCount ?? 0 },
    {
      key: 'WITHDRAWN_OR_ARCHIVED',
      label: t.filterWithdrawnArchived,
      count: summary?.withdrawnOrArchivedCount ?? 0,
    },
    {
      key: 'REJECTED',
      label: t.filterRejected,
      count: summary?.rejectedCount ?? 0,
    },
  ];

  const executeConfirm = async (reason?: string) => {
    if (!pendingConfirm || confirmBusy) return;
    if (pendingConfirm.requireReason && (!reason || reason.trim().length < 3)) {
      setConfirmError('Please enter a short reason (at least 3 characters).');
      return;
    }
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await pendingConfirm.run(reason);
      setPendingConfirm(null);
    } catch (err) {
      setConfirmError(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Action could not be completed. Please retry.'
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div
      data-testid="marketplace-dashboard-screen"
      className="space-y-6 pb-8"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.backToHome}</span>
          </button>
          <div className="flex items-center gap-2.5">
            <Store className="h-6 w-6 text-emerald-800 shrink-0" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {t.marketplaceHeading}
            </h1>
          </div>
          <p className="max-w-2xl text-sm text-slate-600">
            {t.marketplaceSubheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            data-testid="marketplace-create-listing-btn"
            onClick={() => onOpenCreateListing()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{t.createListingButton.replace(/^\+\s*/, '')}</span>
          </button>
        </div>
      </div>

      {/* GC-08, GC-09 & GC-10: Sub-tab Switcher (My Listings | Incoming Enquiries | RFQs & Orders | Earnings & Settlements) */}
      {(incomingEnquiriesContent ||
        commercialOrdersContent ||
        financeContent ||
        logisticsContent) && (
        <div
          role="tablist"
          aria-label="Marketplace Sections"
          className="inline-flex flex-wrap rounded-2xl border border-slate-200 bg-white p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={marketplaceSubTab === 'LISTINGS'}
            data-testid="farmer-marketplace-tab-listings"
            onClick={() => setMarketplaceSubTab('LISTINGS')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition ${
              marketplaceSubTab === 'LISTINGS'
                ? 'bg-emerald-800 text-white'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.myListingsTab} ({summary?.totalListings ?? 0})
          </button>
          {incomingEnquiriesContent && (
            <button
              type="button"
              role="tab"
              aria-selected={marketplaceSubTab === 'INCOMING_ENQUIRIES'}
              data-testid="farmer-marketplace-tab-enquiries"
              onClick={() => setMarketplaceSubTab('INCOMING_ENQUIRIES')}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                marketplaceSubTab === 'INCOMING_ENQUIRIES'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{t.incomingEnquiriesTab}</span>
              {incomingEnquiriesBadgeCount > 0 && (
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
                    marketplaceSubTab === 'INCOMING_ENQUIRIES'
                      ? 'bg-white text-emerald-900'
                      : 'bg-emerald-700 text-white'
                  }`}
                >
                  {incomingEnquiriesBadgeCount}
                </span>
              )}
            </button>
          )}
          {commercialOrdersContent && (
            <button
              type="button"
              role="tab"
              aria-selected={marketplaceSubTab === 'COMMERCE'}
              data-testid="farmer-marketplace-tab-commerce"
              onClick={() => setMarketplaceSubTab('COMMERCE')}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                marketplaceSubTab === 'COMMERCE'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{t.farmerCommerceTab}</span>
              {commercialOrdersBadgeCount > 0 && (
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
                    marketplaceSubTab === 'COMMERCE'
                      ? 'bg-white text-emerald-900'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {commercialOrdersBadgeCount}
                </span>
              )}
            </button>
          )}
          {financeContent && (
            <button
              type="button"
              role="tab"
              aria-selected={marketplaceSubTab === 'FINANCE'}
              data-testid="farmer-marketplace-tab-finance"
              onClick={() => setMarketplaceSubTab('FINANCE')}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                marketplaceSubTab === 'FINANCE'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{t.financeTabLabel}</span>
            </button>
          )}
          {logisticsContent && (
            <button
              type="button"
              role="tab"
              aria-selected={marketplaceSubTab === 'LOGISTICS'}
              data-testid="farmer-marketplace-tab-logistics"
              onClick={() => setMarketplaceSubTab('LOGISTICS')}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                marketplaceSubTab === 'LOGISTICS'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{t.logisticsTabLabel}</span>
            </button>
          )}
        </div>
      )}

      {marketplaceSubTab === 'INCOMING_ENQUIRIES' && incomingEnquiriesContent ? (
        incomingEnquiriesContent
      ) : marketplaceSubTab === 'COMMERCE' && commercialOrdersContent ? (
        commercialOrdersContent
      ) : marketplaceSubTab === 'FINANCE' && financeContent ? (
        financeContent
      ) : marketplaceSubTab === 'LOGISTICS' && logisticsContent ? (
        logisticsContent
      ) : (
        <>
          {/* Moderation Governance Note */}
          {summary?.moderationRequired && (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
              <ShieldCheck className="h-4 w-4 text-emerald-800 shrink-0 mt-0.5" />
              <p>{t.moderationQueueBanner}</p>
            </div>
          )}

      {/* Offline Saved Drafts Recovery Strip */}
      {offlineDrafts.length > 0 && (
        <section
          data-testid="marketplace-offline-drafts-panel"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <CloudOff className="h-4 w-4 text-amber-800 shrink-0" />
            <span>
              {t.offlineDraftsHeading} ({offlineDrafts.length})
            </span>
          </div>
          <div className="space-y-2">
            {offlineDrafts.map((draft) => (
              <div
                key={draft.clientListingId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {draft.payload.displayTitle || draft.cropLabel}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {draft.lotCode} · {draft.payload.availableQuantity}{' '}
                    {getShortMarketplaceUnit(draft.payload.unit)} · ₹
                    {draft.payload.expectedPriceInr}{' '}
                    {getShortPriceUnit(draft.payload.priceUnit)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => void onSyncOfflineDraft(draft)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t.syncOfflineDraftButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDiscardOfflineDraft(draft.clientListingId)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <span>{t.discardOfflineDraftButton}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.myListingsCountLabel}
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.totalListings ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.activePublishedCountLabel}
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
            {summary?.publishedCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.pendingReviewCountLabel}
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-800 tabular-nums">
            {summary?.pendingReviewCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.draftsCountLabel}
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-800 tabular-nums">
            {summary?.draftCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.soldOutCountLabel}
          </p>
          <p className="mt-1 text-2xl font-bold text-sky-900 tabular-nums">
            {summary?.soldOutCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {t.totalListedQtyLabel}
          </p>
          <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
            {summary && summary.totalActiveListedKgEquivalent > 0
              ? `${summary.totalActiveListedKgEquivalent.toLocaleString('en-IN')} kg`
              : summary && summary.totalActiveListedLitreEquivalent > 0
                ? `${summary.totalActiveListedLitreEquivalent.toLocaleString('en-IN')} L`
                : summary && summary.totalActiveListedCountUnits > 0
                  ? `${summary.totalActiveListedCountUnits.toLocaleString('en-IN')} units`
                  : '0 kg'}
          </p>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search crop, variety, lot code, or village..."
            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span className="tabular-nums opacity-80">({tab.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Listings Grid or Empty State */}
      {filteredListings.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <Store className="mx-auto h-10 w-10 text-emerald-700/70" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            {eligibleLots.length === 0 && listings.length === 0
              ? t.noEligibleLotsTitle
              : t.emptyListingsTitle}
          </h2>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            {eligibleLots.length === 0 && listings.length === 0
              ? t.noEligibleLotsDescription
              : t.emptyListingsDescription}
          </p>
          {eligibleLots.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onOpenCreateListing()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
              >
                <Plus className="h-4 w-4" />
                <span>{t.createListingButton.replace(/^\+\s*/, '')}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredListings.map((listing) => {
            const statusInfo = getListingStatusDisplay(listing.listingStatus, t);
            const canEdit =
              listing.listingStatus === 'DRAFT' ||
              listing.listingStatus === 'REJECTED' ||
              listing.listingStatus === 'PAUSED';
            const canSubmit =
              listing.listingStatus === 'DRAFT' ||
              listing.listingStatus === 'REJECTED';
            const canDeleteDraft =
              listing.listingStatus === 'DRAFT' ||
              listing.listingStatus === 'REJECTED';

            return (
              <article
                key={listing.id}
                data-testid={`marketplace-listing-card-${listing.listingCode}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="space-y-3">
                  {/* Top Row: Title + Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-800 tabular-nums">
                        {listing.listingCode} · {listing.cropName}
                        {listing.varietySeedName
                          ? ` (${listing.varietySeedName})`
                          : ''}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900 leading-snug">
                        {listing.displayTitle}
                      </h3>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${statusInfo.textClass}`}
                    >
                      {statusInfo.icon}
                      <span>{statusInfo.label}</span>
                    </div>
                  </div>

                  {/* Price & Quantity Strip */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        {t.expectedPriceLabel}
                      </p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        ₹{listing.expectedPriceInr.toLocaleString('en-IN')}{' '}
                        <span className="text-xs font-semibold text-slate-600">
                          {getShortPriceUnit(listing.priceUnit)}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {listing.pricingMode === 'FIXED'
                          ? t.pricingModeFixed
                          : t.pricingModeNegotiable}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        {t.availableQuantityLabel}
                      </p>
                      <p className="mt-0.5 text-lg font-bold text-emerald-900 tabular-nums">
                        {listing.availableQuantity.toLocaleString('en-IN')}{' '}
                        <span className="text-xs font-semibold">
                          {getShortMarketplaceUnit(listing.unit)}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {t.remainingInLotLabel}:{' '}
                        {listing.lotRemainingAvailableInLotUnit}{' '}
                        {getShortMarketplaceUnit(listing.lotUnit)}
                      </p>
                    </div>
                  </div>

                  {/* Unboxed Traceability Metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Package className="h-3.5 w-3.5 text-emerald-700" />
                      {listing.produceLotCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{listing.farmDisplayAlias}</span>
                    <span aria-hidden="true">·</span>
                    <span>{listing.plotDisplayAlias}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {listing.harvestDate}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {listing.pickupLocationLabel}
                    </span>
                  </div>

                  {/* GC-14: Verified Organic Claim Metadata */}
                  {listing.organicClaimLabel &&
                    listing.organicClaimLabel !== 'CONVENTIONAL' && (
                      <div
                        data-testid={`farmer-listing-organic-claim-${listing.listingCode}`}
                        className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${
                          listing.organicClaimLabel === 'PGS_CERTIFIED' ||
                          listing.organicClaimLabel === 'NPOP_CERTIFIED'
                            ? 'text-emerald-900 font-semibold'
                            : 'text-amber-900 font-medium'
                        }`}
                      >
                        <Leaf className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {listing.organicClaimLabel === 'PGS_CERTIFIED'
                            ? 'PGS-India Certified (Verified)'
                            : listing.organicClaimLabel === 'NPOP_CERTIFIED'
                              ? 'NPOP Certified (Verified)'
                              : listing.organicClaimLabel === 'IN_CONVERSION'
                                ? 'In Conversion (External Application)'
                                : 'Organic Practices Declared (Farmer-Declared)'}
                        </span>
                        {listing.verifiedCertificationAuthority && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-normal text-slate-700">
                              {listing.verifiedCertificationAuthority}
                            </span>
                          </>
                        )}
                        {listing.verifiedCertificateNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-normal text-slate-700 tabular-nums">
                              Cert #{listing.verifiedCertificateNumber}
                            </span>
                          </>
                        )}
                        {listing.verifiedCertificateValidUntil && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-normal text-slate-600 tabular-nums">
                              Valid until {listing.verifiedCertificateValidUntil}
                            </span>
                          </>
                        )}
                      </div>
                    )}

                  {listing.description && (
                    <p className="text-xs text-slate-700 line-clamp-2">
                      {listing.description}
                    </p>
                  )}

                  {/* Moderation Rejection Feedback */}
                  {listing.listingStatus === 'REJECTED' &&
                    listing.moderationNotes && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                        <p className="font-semibold">
                          {t.rejectionReasonLabel}:
                        </p>
                        <p className="mt-0.5">{listing.moderationNotes}</p>
                      </div>
                    )}

                  {/* Media Thumbnails */}
                  {(listing.media ?? []).length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto pt-1">
                      {(listing.media ?? []).map((m, idx) => (
                        <MarketplaceMediaThumb
                          key={m.id}
                          media={m}
                          session={session}
                          apiClient={apiClient}
                          onClick={() =>
                            setLightboxState({
                              listing,
                              items: (listing.media ?? []).map(
                                mapMarketplaceMediaToLightboxItem
                              ),
                              index: idx,
                            })
                          }
                        />
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Updated {listing.updatedAt.slice(0, 10)} · Available from{' '}
                    {listing.availableFromDate}
                    {listing.availableUntilDate
                      ? ` to ${listing.availableUntilDate}`
                      : ''}
                  </p>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onOpenEditListing(listing)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t.editListingButton}</span>
                    </button>
                  )}

                  {canSubmit && (
                    <button
                      type="button"
                      onClick={() =>
                        void onTransitionListing(listing, 'SUBMIT_FOR_REVIEW')
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {summary?.moderationRequired
                          ? t.submitForReviewButton
                          : t.publishDirectlyButton}
                      </span>
                    </button>
                  )}

                  {listing.listingStatus === 'PENDING_REVIEW' &&
                    summary?.actorCanModerate && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void onModerateListing(
                              listing,
                              'APPROVE',
                              'Verified traceability and pricing.'
                            )
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{t.approveListingButton}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: t.rejectListingButton,
                              entityLabel: `${listing.listingCode} · ${listing.displayTitle}`,
                              description:
                                'Provide clear guidance so the farmer can edit and resubmit this listing.',
                              confirmButtonLabel: t.rejectListingButton,
                              tone: 'danger',
                              requireReason: true,
                              run: (reason) =>
                                onModerateListing(listing, 'REJECT', reason),
                            })
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>{t.rejectListingButton}</span>
                        </button>
                      </>
                    )}

                  {listing.listingStatus === 'PUBLISHED' && (
                    <button
                      type="button"
                      onClick={() => void onTransitionListing(listing, 'PAUSE')}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>{t.pauseListingButton}</span>
                    </button>
                  )}

                  {listing.listingStatus === 'PAUSED' && (
                    <button
                      type="button"
                      onClick={() =>
                        void onTransitionListing(listing, 'RESUME')
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>{t.resumeListingButton}</span>
                    </button>
                  )}

                  {(listing.listingStatus === 'PUBLISHED' ||
                    listing.listingStatus === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: `${t.markSoldOutButton}?`,
                          entityLabel: `${listing.listingCode} · ${listing.displayTitle}`,
                          description:
                            'This listing will be marked Sold Out and removed from active buyer discovery. Your harvest and produce lot records remain intact.',
                          confirmButtonLabel: t.markSoldOutButton,
                          tone: 'warning',
                          run: (reason) =>
                            onTransitionListing(
                              listing,
                              'MARK_SOLD_OUT',
                              reason
                            ),
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>{t.markSoldOutButton}</span>
                    </button>
                  )}

                  {(listing.listingStatus === 'PUBLISHED' ||
                    listing.listingStatus === 'PAUSED' ||
                    listing.listingStatus === 'PENDING_REVIEW') && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: `${t.withdrawListingButton}?`,
                          entityLabel: `${listing.listingCode} · ${listing.displayTitle}`,
                          description:
                            'Withdrawing removes this listing from buyer discovery and releases its quantity back to the Produce Lot. Your Produce Lot and Harvest records will not be deleted.',
                          confirmButtonLabel: t.withdrawListingButton,
                          tone: 'warning',
                          run: (reason) =>
                            onTransitionListing(listing, 'WITHDRAW', reason),
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>{t.withdrawListingButton}</span>
                    </button>
                  )}

                  {(listing.listingStatus === 'WITHDRAWN' ||
                    listing.listingStatus === 'SOLD_OUT') && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: `${t.archiveListingButton}?`,
                          entityLabel: `${listing.listingCode} · ${listing.displayTitle}`,
                          description:
                            'Archiving keeps this listing in your historical records while keeping your active marketplace clean.',
                          confirmButtonLabel: t.archiveListingButton,
                          tone: 'warning',
                          run: (reason) =>
                            onTransitionListing(listing, 'ARCHIVE', reason),
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{t.archiveListingButton}</span>
                    </button>
                  )}

                  {canDeleteDraft && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: `${t.deleteDraftButton}?`,
                          entityLabel: `${listing.listingCode} · ${listing.displayTitle}`,
                          description:
                            'This draft listing will be removed. Reused produce lot photos, your Produce Lot, and Harvest records remain safely untouched.',
                          confirmButtonLabel: t.deleteDraftButton,
                          tone: 'danger',
                          run: (reason) => onDeleteListing(listing, reason),
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t.deleteDraftButton}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Full-Screen Photo & Video Lightbox (Reuses GC-06 Lightbox) */}
      {lightboxState && (
        <ActivityMediaLightbox
          items={lightboxState.items}
          initialIndex={lightboxState.index}
          session={session}
          apiClient={apiClient}
          onDeleteMedia={
            lightboxState.listing.listingStatus === 'DRAFT' ||
            lightboxState.listing.listingStatus === 'REJECTED' ||
            lightboxState.listing.listingStatus === 'PAUSED'
              ? async (item, reason) => {
                  if (!item.listingId || !item.listingMediaId) return;
                  await onDeleteListingMedia(
                    item.listingId,
                    item.listingMediaId,
                    reason
                  );
                  setLightboxState((prev) => {
                    if (!prev) return null;
                    const remaining = prev.items.filter(
                      (i) => i.id !== item.id
                    );
                    if (remaining.length === 0) return null;
                    return {
                      ...prev,
                      items: remaining,
                      index: Math.min(prev.index, remaining.length - 1),
                    };
                  });
                }
              : undefined
          }
          onClose={() => setLightboxState(null)}
        />
      )}

      {/* Action Confirmation Modal */}
      {pendingConfirm && (
        <ActionConfirmationModal
          testId="marketplace-action-confirm-modal"
          title={pendingConfirm.title}
          entityLabel={pendingConfirm.entityLabel}
          description={pendingConfirm.description}
          confirmButtonLabel={pendingConfirm.confirmButtonLabel}
          tone={pendingConfirm.tone}
          showReasonInput
          isSubmitting={confirmBusy}
          errorMessage={confirmError}
          onConfirm={(reason) => void executeConfirm(reason)}
          onCancel={() => {
            if (!confirmBusy) {
              setPendingConfirm(null);
              setConfirmError(null);
            }
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// 2. CREATE / EDIT PRODUCE LISTING MODAL (MOBILE-FIRST + VOICE + MEDIA)
// ============================================================================
interface QueuedMediaUploadItem {
  readonly id: string;
  readonly file: File;
  readonly previewUrl: string;
  readonly mediaKind: 'IMAGE' | 'VIDEO';
  readonly progressPct: number;
  readonly status: 'QUEUED' | 'UPLOADING' | 'UPLOADED' | 'FAILED';
  readonly errorMessage: string | null;
}

export interface CreateOrEditMarketplaceListingModalProps {
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly eligibleLots: readonly EligibleProduceLotForListingDto[];
  readonly initialProduceLotId?: string | null;
  readonly editingListing?: MarketplaceListingResponseDto | null;
  readonly moderationRequired: boolean;
  readonly isOnline: boolean;
  readonly isSubmitting: boolean;
  readonly onSubmitCreate: (
    dto: CreateMarketplaceListingRequestDto,
    queuedFiles: readonly File[]
  ) => Promise<void>;
  readonly onSubmitUpdate: (
    listingId: string,
    dto: UpdateMarketplaceListingRequestDto,
    queuedFiles: readonly File[]
  ) => Promise<void>;
  readonly onSaveOfflineDraft: (draft: PendingOfflineMarketplaceDraft) => void;
  readonly onDeleteExistingMedia?: (
    listingId: string,
    mediaId: string,
    reason?: string
  ) => Promise<void>;
  readonly onCancel: () => void;
}

export function CreateOrEditMarketplaceListingModal(
  props: CreateOrEditMarketplaceListingModalProps
) {
  const {
    t,
    locale,
    session,
    apiClient,
    eligibleLots: rawEligibleLots,
    initialProduceLotId,
    editingListing,
    moderationRequired,
    isOnline,
    isSubmitting,
    onSubmitCreate,
    onSubmitUpdate,
    onSaveOfflineDraft,
    onDeleteExistingMedia,
    onCancel,
  } = props;

  const eligibleLots = useMemo<readonly EligibleProduceLotForListingDto[]>(
    () => (Array.isArray(rawEligibleLots) ? rawEligibleLots : []),
    [rawEligibleLots]
  );

  const isEditMode = Boolean(editingListing);

  const initialLot = useMemo(() => {
    if (editingListing) {
      return (
        eligibleLots.find((l) => l.produceLotId === editingListing.produceLotId) ??
        null
      );
    }
    if (initialProduceLotId) {
      const match = eligibleLots.find(
        (l) => l.produceLotId === initialProduceLotId
      );
      if (match) return match;
    }
    return (
      eligibleLots.find((l) => l.remainingAvailableInLotUnit > 0) ??
      eligibleLots[0] ??
      null
    );
  }, [editingListing, eligibleLots, initialProduceLotId]);

  const [selectedLotId, setSelectedLotId] = useState<string>(
    editingListing?.produceLotId ?? initialLot?.produceLotId ?? ''
  );

  const selectedLot = useMemo(
    () => eligibleLots.find((l) => l.produceLotId === selectedLotId) ?? initialLot,
    [eligibleLots, initialLot, selectedLotId]
  );

  const [displayTitle, setDisplayTitle] = useState<string>(() => {
    if (editingListing) return editingListing.displayTitle;
    if (initialLot) {
      const varietyPart = initialLot.varietySeedName
        ? ` (${initialLot.varietySeedName})`
        : '';
      return `${initialLot.cropName}${varietyPart} — ${initialLot.qualityGrade.replace(/_/g, ' ')}`;
    }
    return '';
  });
  const [description, setDescription] = useState<string>(
    editingListing?.description ?? initialLot?.qualityNotes ?? ''
  );
  const [availableQuantity, setAvailableQuantity] = useState<string>(() => {
    if (editingListing) return String(editingListing.availableQuantity);
    if (initialLot) return String(initialLot.remainingAvailableInLotUnit || initialLot.lotQuantity);
    return '';
  });
  const [unit, setUnit] = useState<MarketplaceQuantityUnit>(
    editingListing?.unit ?? initialLot?.lotUnit ?? 'KG'
  );
  const [minOrderQty, setMinOrderQty] = useState<string>(
    editingListing?.minimumOrderQuantity !== null &&
      editingListing?.minimumOrderQuantity !== undefined
      ? String(editingListing.minimumOrderQuantity)
      : ''
  );
  const [expectedPriceInr, setExpectedPriceInr] = useState<string>(
    editingListing ? String(editingListing.expectedPriceInr) : ''
  );
  const [priceUnit, setPriceUnit] = useState<MarketplacePriceUnit>(
    editingListing?.priceUnit ??
      getDefaultPriceUnitForQuantityUnit(initialLot?.lotUnit ?? 'KG')
  );
  const [pricingMode, setPricingMode] = useState<MarketplacePricingMode>(
    editingListing?.pricingMode ?? 'NEGOTIABLE'
  );
  const [qualityGrade, setQualityGrade] = useState<ProduceQualityGrade>(
    editingListing?.qualityGrade ?? initialLot?.qualityGrade ?? 'GRADE_A'
  );
  const [qualityNotes, setQualityNotes] = useState<string>(
    editingListing?.qualityNotes ?? initialLot?.qualityNotes ?? ''
  );
  const [availableFromDate, setAvailableFromDate] = useState<string>(
    editingListing?.availableFromDate ?? todayIsoDate()
  );
  const [availableUntilDate, setAvailableUntilDate] = useState<string>(
    editingListing?.availableUntilDate ?? ''
  );
  const [pickupLocationLabel, setPickupLocationLabel] = useState<string>(
    editingListing?.pickupLocationLabel ??
      initialLot?.defaultPickupLocationLabel ??
      ''
  );
  const [deliveryOption, setDeliveryOption] =
    useState<MarketplaceDeliveryOption>(
      editingListing?.deliveryOption ?? 'FARM_GATE_PICKUP'
    );
  const [contactPreference, setContactPreference] =
    useState<MarketplaceContactPreference>(
      editingListing?.contactPreference ?? 'PLATFORM_INQUIRY_ONLY'
    );

  // GC-14: Organic Claim & Verified Certificate Linkage
  const [organicClaimLabel, setOrganicClaimLabel] =
    useState<OrganicMarketplaceClaimLabel>(
      editingListing?.organicClaimLabel ?? 'CONVENTIONAL'
    );
  const [certificationApplicationId, setCertificationApplicationId] =
    useState<string>(editingListing?.certificationApplicationId ?? '');
  const [certApplications, setCertApplications] = useState<
    readonly CertificationApplicationDto[]
  >([]);

  useEffect(() => {
    let active = true;
    if (!isOnline) return;
    apiClient
      .getOrganicCertificationDashboard(session)
      .then((res) => {
        if (active && Array.isArray(res.applications)) {
          setCertApplications(res.applications);
        }
      })
      .catch(() => {
        // Non-blocking: farmer can still create conventional/declared listing offline or before applying.
      });
    return () => {
      active = false;
    };
  }, [apiClient, isOnline, session]);

  // Voice & Numeric Confirmation Safeguards
  const [voiceAssistedEntry, setVoiceAssistedEntry] = useState<boolean>(
    editingListing?.voiceAssistedEntry ?? false
  );
  const [voiceConfirmedByFarmer, setVoiceConfirmedByFarmer] = useState<boolean>(
    editingListing?.voiceConfirmedByFarmer ?? false
  );
  const [numericConfirmationChecked, setNumericConfirmationChecked] =
    useState<boolean>(editingListing?.numericConfirmationChecked ?? false);

  // Reused existing lot/harvest media references
  const [selectedReuseMediaIds, setSelectedReuseMediaIds] = useState<string[]>(
    () =>
      initialLot
        ? (initialLot.availableMediaReferences ?? [])
            .filter((r) => r.sourceType === 'LOT_REFERENCE')
            .map((r) => r.sourceMediaId)
        : []
  );

  // Additional local media files to upload
  const [queuedMedia, setQueuedMedia] = useState<QueuedMediaUploadItem[]>([]);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLotSelectionChange = (lotId: string) => {
    setSelectedLotId(lotId);
    const nextLot = eligibleLots.find((l) => l.produceLotId === lotId);
    if (!nextLot) return;
    const varietyPart = nextLot.varietySeedName
      ? ` (${nextLot.varietySeedName})`
      : '';
    setDisplayTitle(
      `${nextLot.cropName}${varietyPart} — ${nextLot.qualityGrade.replace(/_/g, ' ')}`
    );
    setAvailableQuantity(
      String(nextLot.remainingAvailableInLotUnit || nextLot.lotQuantity)
    );
    setUnit(nextLot.lotUnit);
    setPriceUnit(getDefaultPriceUnitForQuantityUnit(nextLot.lotUnit));
    setQualityGrade(nextLot.qualityGrade);
    setQualityNotes(nextLot.qualityNotes ?? '');
    setPickupLocationLabel(nextLot.defaultPickupLocationLabel);
    setSelectedReuseMediaIds(
      (nextLot.availableMediaReferences ?? [])
        .filter((r) => r.sourceType === 'LOT_REFERENCE')
        .map((r) => r.sourceMediaId)
    );
    setNumericConfirmationChecked(false);
    setFormError(null);
  };

  const handleSelectMediaFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setMediaError(null);
    const added: QueuedMediaUploadItem[] = [];
    for (const file of Array.from(files)) {
      const check = validateActivityMediaFile({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        maxPhotoBytes: DEFAULT_ACTIVITY_PHOTO_MAX_BYTES,
        maxVideoBytes: DEFAULT_ACTIVITY_VIDEO_MAX_BYTES,
      });
      if (!check.valid) {
        setMediaError(
          check.farmerFriendlyDetail ??
            'Unsupported file format or size exceeds limit (max 10 MB photo, 20 MB MP4 video).'
        );
        continue;
      }
      added.push({
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl:
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : '',
        mediaKind: check.mediaKind,
        progressPct: 0,
        status: 'QUEUED',
        errorMessage: null,
      });
    }
    if (added.length > 0) {
      setQueuedMedia((prev) => [...prev, ...added]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const buildPayload = (
    submitForReview: boolean
  ): CreateMarketplaceListingRequestDto | null => {
    setFormError(null);
    if (!isEditMode && !selectedLot) {
      setFormError('Please select an eligible Produce Lot first.');
      return null;
    }
    const cleanTitle = displayTitle.trim();
    if (cleanTitle.length < 3) {
      setFormError('Please enter a produce title (at least 3 characters).');
      return null;
    }
    const qtyNum = Number.parseFloat(availableQuantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setFormError('Please enter a valid quantity greater than 0.');
      return null;
    }
    const priceNum = Number.parseFloat(expectedPriceInr);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setFormError('Please enter a valid expected price in ₹ greater than 0.');
      return null;
    }
    const minOrderNum =
      minOrderQty.trim().length > 0 ? Number.parseFloat(minOrderQty) : null;
    if (
      minOrderNum !== null &&
      (!Number.isFinite(minOrderNum) || minOrderNum <= 0)
    ) {
      setFormError('Minimum order quantity must be a valid positive number.');
      return null;
    }
    if (pickupLocationLabel.trim().length < 2) {
      setFormError('Please enter the village or farm-gate pickup location.');
      return null;
    }
    if (availableUntilDate && availableUntilDate < availableFromDate) {
      setFormError(
        'Availability end date cannot be earlier than the start date.'
      );
      return null;
    }
    if (submitForReview) {
      if (voiceAssistedEntry && !voiceConfirmedByFarmer) {
        setFormError(t.voiceConfirmationWarning);
        return null;
      }
      if (!numericConfirmationChecked) {
        setFormError(
          'Please tick the confirmation box verifying quantity and expected ₹ price before submitting.'
        );
        return null;
      }
    }

    return {
      produceLotId: editingListing?.produceLotId ?? selectedLot!.produceLotId,
      displayTitle: cleanTitle,
      description: description.trim() || undefined,
      listingLocale: locale,
      availableQuantity: qtyNum,
      unit,
      minimumOrderQuantity: minOrderNum,
      minimumOrderUnit: minOrderNum !== null ? unit : null,
      expectedPriceInr: priceNum,
      priceUnit,
      pricingMode,
      qualityGrade,
      qualityNotes: qualityNotes.trim() || undefined,
      availableFromDate,
      availableUntilDate: availableUntilDate.trim() || null,
      pickupStateName:
        editingListing?.pickupStateName ??
        selectedLot?.defaultPickupState ??
        undefined,
      pickupDistrictName:
        editingListing?.pickupDistrictName ??
        selectedLot?.defaultPickupDistrict ??
        undefined,
      pickupTalukaName:
        editingListing?.pickupTalukaName ??
        selectedLot?.defaultPickupTaluka ??
        undefined,
      pickupVillageName:
        editingListing?.pickupVillageName ??
        selectedLot?.defaultPickupVillage ??
        undefined,
      pickupLocationLabel: pickupLocationLabel.trim(),
      deliveryOption,
      contactPreference,
      organicClaimLabel,
      certificationApplicationId:
        organicClaimLabel === 'PGS_CERTIFIED' ||
        organicClaimLabel === 'NPOP_CERTIFIED' ||
        (organicClaimLabel === 'IN_CONVERSION' &&
          certificationApplicationId.trim().length > 0)
          ? certificationApplicationId.trim() || null
          : null,
      voiceAssistedEntry,
      voiceConfirmedByFarmer,
      numericConfirmationChecked,
      submitForReview,
      reuseLotPhotoIds: isEditMode ? undefined : selectedReuseMediaIds,
    };
  };

  const handleSubmit = async (submitForReview: boolean) => {
    const payload = buildPayload(submitForReview);
    if (!payload) return;
    const files = queuedMedia.map((q) => q.file);
    try {
      if (isEditMode && editingListing) {
        await onSubmitUpdate(
          editingListing.id,
          {
            displayTitle: payload.displayTitle,
            description: payload.description ?? null,
            listingLocale: payload.listingLocale,
            availableQuantity: payload.availableQuantity,
            unit: payload.unit,
            minimumOrderQuantity: payload.minimumOrderQuantity ?? null,
            minimumOrderUnit: payload.minimumOrderUnit ?? null,
            expectedPriceInr: payload.expectedPriceInr,
            priceUnit: payload.priceUnit,
            pricingMode: payload.pricingMode,
            qualityGrade: payload.qualityGrade,
            qualityNotes: payload.qualityNotes ?? null,
            availableFromDate: payload.availableFromDate,
            availableUntilDate: payload.availableUntilDate ?? null,
            pickupLocationLabel: payload.pickupLocationLabel,
            deliveryOption: payload.deliveryOption,
            contactPreference: payload.contactPreference,
            organicClaimLabel: payload.organicClaimLabel,
            certificationApplicationId:
              payload.certificationApplicationId ?? null,
            voiceAssistedEntry: payload.voiceAssistedEntry,
            voiceConfirmedByFarmer: payload.voiceConfirmedByFarmer,
            numericConfirmationChecked: payload.numericConfirmationChecked,
          },
          files
        );
      } else {
        await onSubmitCreate(payload, files);
      }
    } catch (err) {
      setFormError(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Could not save produce listing. Please verify the inputs.'
      );
    }
  };

  const handleSaveOffline = () => {
    const payload = buildPayload(false);
    if (!payload || !selectedLot) return;
    const clientListingId = `offline-lst-${Date.now()}`;
    onSaveOfflineDraft({
      clientListingId,
      tenantId: session.tenantId,
      savedAtIso: new Date().toISOString(),
      cropLabel: selectedLot.cropName,
      lotCode: selectedLot.lotCode,
      payload: {
        ...payload,
        clientListingId,
        syncStatus: 'PENDING_SYNC',
      },
    });
    onCancel();
  };

  const compatibleUnits: readonly MarketplaceQuantityUnit[] = selectedLot
    ? getCompatibleUnitsForLot(selectedLot)
    : editingListing?.unitDimension === 'VOLUME'
      ? ['LITRE', 'MILLILITRE']
      : editingListing?.unitDimension === 'COUNT_CONTAINER'
        ? [editingListing.unit]
        : ['KG', 'QUINTAL', 'METRIC_TONNE', 'GRAM'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="marketplace-listing-modal"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {isEditMode
                ? t.editListingModalTitle
                : t.createListingModalTitle}
            </h2>
            {selectedLot && (
              <p className="text-xs text-slate-600 tabular-nums">
                {selectedLot.lotCode} · {selectedLot.cropName} ·{' '}
                {t.remainingInLotLabel}:{' '}
                {selectedLot.remainingAvailableInLotUnit}{' '}
                {getShortMarketplaceUnit(selectedLot.lotUnit)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {!isEditMode && eligibleLots.length === 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center space-y-2">
              <Package className="mx-auto h-8 w-8 text-amber-800" />
              <p className="font-semibold text-amber-950">
                {t.noEligibleLotsTitle}
              </p>
              <p className="text-xs text-amber-900">
                {t.noEligibleLotsDescription}
              </p>
            </div>
          ) : (
            <>
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900"
                >
                  <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Step 1: Produce Lot Selection (Create mode) */}
              {!isEditMode && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
                    {t.selectProduceLotStepLabel} *
                  </label>
                  <select
                    value={selectedLotId}
                    onChange={(e) => handleLotSelectionChange(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    {eligibleLots.map((lot) => (
                      <option key={lot.produceLotId} value={lot.produceLotId}>
                        {lot.lotCode} — {lot.cropName}
                        {lot.varietySeedName ? ` (${lot.varietySeedName})` : ''}{' '}
                        · {lot.remainingAvailableInLotUnit}/
                        {lot.lotQuantity}{' '}
                        {getShortMarketplaceUnit(lot.lotUnit)} available ·{' '}
                        {lot.farmDisplayAlias}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Verified Traceability Summary Card (Auto-Prefilled) */}
              {selectedLot && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1.5 text-xs text-emerald-950">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>{t.traceabilitySummaryLabel}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                    <span className="font-semibold">
                      {selectedLot.cropName}
                      {selectedLot.varietySeedName
                        ? ` (${selectedLot.varietySeedName})`
                        : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selectedLot.farmDisplayAlias} /{' '}
                      {selectedLot.plotDisplayAlias}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Harvest {selectedLot.harvestDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Lot {selectedLot.lotCode} ({selectedLot.lotQuantity}{' '}
                      {getShortMarketplaceUnit(selectedLot.lotUnit)})
                    </span>
                  </div>
                  <p className="font-semibold text-emerald-900 tabular-nums">
                    {t.remainingInLotLabel}:{' '}
                    {selectedLot.remainingAvailableInLotUnit}{' '}
                    {getShortMarketplaceUnit(selectedLot.lotUnit)}
                  </p>
                </div>
              )}

              {/* Display Title + Voice Input */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    {t.listingTitleLabel} *
                  </label>
                  <FarmerVoiceInputButton
                    t={t}
                    locale={locale}
                    session={session}
                    apiClient={apiClient}
                    fieldContext="MARKETPLACE_TITLE"
                    currentValue={displayTitle}
                    onConfirmInsert={(text: string) => {
                      setDisplayTitle(text);
                      setVoiceAssistedEntry(true);
                      setVoiceConfirmedByFarmer(false);
                    }}
                  />
                </div>
                <input
                  type="text"
                  value={displayTitle}
                  onChange={(e) => setDisplayTitle(e.target.value)}
                  placeholder={t.listingTitlePlaceholder}
                  maxLength={180}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {/* Description + Voice Input */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    {t.listingDescriptionLabel}
                  </label>
                  <FarmerVoiceInputButton
                    t={t}
                    locale={locale}
                    session={session}
                    apiClient={apiClient}
                    fieldContext="MARKETPLACE_DESCRIPTION"
                    currentValue={description}
                    onConfirmInsert={(text: string) => {
                      setDescription((prev) =>
                        prev.trim() ? `${prev.trim()} ${text}` : text
                      );
                      setVoiceAssistedEntry(true);
                      setVoiceConfirmedByFarmer(false);
                    }}
                  />
                </div>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t.listingDescriptionPlaceholder}
                  maxLength={2000}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {/* Quantity & Indian Agricultural Units */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.availableQuantityLabel} *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.001"
                    value={availableQuantity}
                    onChange={(e) => {
                      setAvailableQuantity(e.target.value);
                      setNumericConfirmationChecked(false);
                    }}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.listingUnitLabel} *
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as MarketplaceQuantityUnit;
                      setUnit(nextUnit);
                      setNumericConfirmationChecked(false);
                    }}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    {compatibleUnits.map((u) => (
                      <option key={u} value={u}>
                        {getMarketplaceUnitLabel(u, t)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Expected Price & Pricing Mode */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.expectedPriceLabel} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={expectedPriceInr}
                    onChange={(e) => {
                      setExpectedPriceInr(e.target.value);
                      setNumericConfirmationChecked(false);
                    }}
                    placeholder="e.g. 2400"
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.priceUnitLabel} *
                  </label>
                  <select
                    value={priceUnit}
                    onChange={(e) => {
                      setPriceUnit(e.target.value as MarketplacePriceUnit);
                      setNumericConfirmationChecked(false);
                    }}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    {(
                      [
                        'PER_KG',
                        'PER_QUINTAL',
                        'PER_METRIC_TONNE',
                        'PER_GRAM',
                        'PER_LITRE',
                        'PER_CRATE',
                        'PER_PIECE_UNIT',
                        'PER_LOT',
                        'OTHER',
                      ] as const
                    ).map((pu) => (
                      <option key={pu} value={pu}>
                        {getMarketplacePriceUnitLabel(pu, t)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.pricingModeLabel}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['NEGOTIABLE', 'FIXED'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPricingMode(mode)}
                        className={`min-h-[48px] rounded-xl border px-2 text-xs font-semibold ${
                          pricingMode === mode
                            ? 'border-emerald-800 bg-emerald-800 text-white'
                            : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        {mode === 'FIXED'
                          ? t.pricingModeFixed
                          : t.pricingModeNegotiable}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Minimum Order & Quality Grade */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.minimumOrderQuantityLabel}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.001"
                    value={minOrderQty}
                    onChange={(e) => setMinOrderQty(e.target.value)}
                    placeholder={`In ${getShortMarketplaceUnit(unit)}`}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.qualityGradeLabel}
                  </label>
                  <select
                    value={qualityGrade}
                    onChange={(e) =>
                      setQualityGrade(e.target.value as ProduceQualityGrade)
                    }
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="GRADE_A">{t.gradeAOption}</option>
                    <option value="GRADE_B">{t.gradeBOption}</option>
                    <option value="GRADE_C">{t.gradeCOption}</option>
                    <option value="OTHER">{t.gradeOtherOption}</option>
                    <option value="NOT_GRADED">{t.gradeNotGradedOption}</option>
                  </select>
                </div>
              </div>

              {/* Availability Dates */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.availableFromDateLabel} *
                  </label>
                  <input
                    type="date"
                    value={availableFromDate}
                    onChange={(e) => setAvailableFromDate(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.availableUntilDateLabel}
                  </label>
                  <input
                    type="date"
                    value={availableUntilDate}
                    onChange={(e) => setAvailableUntilDate(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              {/* Pickup Location, Delivery & Contact Preferences */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t.pickupLocationLabel} *
                  </label>
                  <input
                    type="text"
                    value={pickupLocationLabel}
                    onChange={(e) => setPickupLocationLabel(e.target.value)}
                    placeholder={t.pickupLocationPlaceholder}
                    className="min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {t.deliveryOptionLabel}
                    </label>
                    <select
                      value={deliveryOption}
                      onChange={(e) =>
                        setDeliveryOption(
                          e.target.value as MarketplaceDeliveryOption
                        )
                      }
                      className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                    >
                      <option value="FARM_GATE_PICKUP">
                        {t.deliveryFarmGate}
                      </option>
                      <option value="LOCAL_DELIVERY_POSSIBLE">
                        {t.deliveryLocalPossible}
                      </option>
                      <option value="MANDI_DROP_POSSIBLE">
                        {t.deliveryMandiDrop}
                      </option>
                      <option value="BUYER_ARRANGED_TRANSPORT">
                        {t.deliveryBuyerTransport}
                      </option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {t.contactPreferenceLabel}
                    </label>
                    <select
                      value={contactPreference}
                      onChange={(e) =>
                        setContactPreference(
                          e.target.value as MarketplaceContactPreference
                        )
                      }
                      className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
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
                    </select>
                  </div>
                </div>
              </div>

              {/* Reused Lot / Harvest Media References */}
              {!isEditMode &&
                selectedLot &&
                (selectedLot.availableMediaReferences ?? []).length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-bold text-slate-700">
                      {t.reusedLotPhotosLabel}
                    </p>
                    <div className="space-y-2">
                      {(selectedLot.availableMediaReferences ?? []).map((ref) => {
                        const checked = selectedReuseMediaIds.includes(
                          ref.sourceMediaId
                        );
                        return (
                          <label
                            key={ref.sourceMediaId}
                            className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedReuseMediaIds((prev) =>
                                  e.target.checked
                                    ? [...prev, ref.sourceMediaId]
                                    : prev.filter(
                                        (id) => id !== ref.sourceMediaId
                                      )
                                )
                              }
                              className="h-4 w-4 accent-emerald-800"
                            />
                            <Camera className="h-4 w-4 text-emerald-700 shrink-0" />
                            <span className="truncate font-medium text-slate-800">
                              {ref.fileName}
                            </span>
                            <span className="ml-auto text-[11px] text-slate-500 tabular-nums">
                              {formatMediaBytes(ref.sizeBytes)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* Existing Attached Media in Edit Mode */}
              {isEditMode &&
                editingListing &&
                (editingListing.media ?? []).length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-bold text-slate-700">
                      Attached Produce Media ({(editingListing.media ?? []).length})
                    </p>
                    <div className="space-y-2">
                      {editingListing.media.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {m.mediaKind === 'VIDEO' ? (
                              <Film className="h-4 w-4 text-slate-700 shrink-0" />
                            ) : (
                              <Camera className="h-4 w-4 text-emerald-700 shrink-0" />
                            )}
                            <span className="truncate font-medium text-slate-800">
                              {m.fileName}
                            </span>
                          </div>
                          {onDeleteExistingMedia && (
                            <button
                              type="button"
                              onClick={() =>
                                void onDeleteExistingMedia(
                                  editingListing.id,
                                  m.id,
                                  'Removed while editing listing'
                                )
                              }
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* GC-14: Organic Claim & Verified Certificate Link */}
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                <div className="flex items-center gap-2">
                  <Leaf className="h-4 w-4 text-emerald-800 shrink-0" />
                  <p className="text-xs font-bold text-slate-900">
                    Organic Status & Verified Certificate Link
                  </p>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Verified PGS-India or NPOP certified labels require an active,
                  admin-verified external certificate matching this farm and
                  crop. Without a verified certificate, choose Organic Practices
                  Declared or Conventional.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="block text-xs font-semibold text-slate-700">
                      Organic Claim Label
                    </span>
                    <select
                      data-testid="listing-organic-claim-select"
                      value={organicClaimLabel}
                      onChange={(e) => {
                        const next = e.target
                          .value as OrganicMarketplaceClaimLabel;
                        setOrganicClaimLabel(next);
                        if (
                          next === 'CONVENTIONAL' ||
                          next === 'ORGANIC_PRACTICES_DECLARED'
                        ) {
                          setCertificationApplicationId('');
                        }
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="CONVENTIONAL">Conventional</option>
                      <option value="ORGANIC_PRACTICES_DECLARED">
                        Organic Practices Declared (Unverified)
                      </option>
                      <option value="IN_CONVERSION">In Conversion</option>
                      <option value="PGS_CERTIFIED">
                        PGS-India Certified (Verified Certificate Required)
                      </option>
                      <option value="NPOP_CERTIFIED">
                        NPOP Certified (Verified Certificate Required)
                      </option>
                    </select>
                  </label>
                  {(organicClaimLabel === 'PGS_CERTIFIED' ||
                    organicClaimLabel === 'NPOP_CERTIFIED' ||
                    organicClaimLabel === 'IN_CONVERSION') && (
                    <label className="space-y-1">
                      <span className="block text-xs font-semibold text-slate-700">
                        Linked Certification Record
                      </span>
                      <select
                        data-testid="listing-certification-app-select"
                        value={certificationApplicationId}
                        onChange={(e) =>
                          setCertificationApplicationId(e.target.value)
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      >
                        <option value="">
                          {certApplications.length === 0
                            ? 'No certification applications found'
                            : 'Select verified certificate / application'}
                        </option>
                        {certApplications.map((app) => (
                          <option key={app.id} value={app.id}>
                            {app.applicationReference} · {app.certificationScheme} ·{' '}
                            {app.applicationStatus}
                            {app.certificateNumber
                              ? ` · #${app.certificateNumber}`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>

              {/* Upload Additional Photos / MP4 Video */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <label className="block text-xs font-bold text-slate-700">
                  {t.uploadProduceMediaLabel}
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,video/mp4"
                  onChange={(e) => handleSelectMediaFiles(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-dashed border-emerald-600 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                >
                  <Upload className="h-4 w-4" />
                  <span>Choose Photo (JPG/PNG/WebP) or MP4 Video</span>
                </button>
                {mediaError && (
                  <p className="text-xs font-medium text-rose-700">
                    {mediaError}
                  </p>
                )}
                {queuedMedia.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {queuedMedia.map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {q.mediaKind === 'VIDEO' ? (
                            <Film className="h-4 w-4 text-slate-700 shrink-0" />
                          ) : (
                            <Camera className="h-4 w-4 text-emerald-700 shrink-0" />
                          )}
                          <span className="truncate font-medium text-slate-800">
                            {q.file.name}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                            {formatMediaBytes(q.file.size)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setQueuedMedia((prev) =>
                              prev.filter((item) => item.id !== q.id)
                            )
                          }
                          aria-label={`Remove ${q.file.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Mandatory Voice & Numeric Confirmation Safeguards */}
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                {voiceAssistedEntry && (
                  <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <p className="text-xs font-semibold text-amber-950">
                      {t.voiceConfirmationWarning}
                    </p>
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-xs font-semibold text-slate-900">
                      <input
                        type="checkbox"
                        checked={voiceConfirmedByFarmer}
                        onChange={(e) =>
                          setVoiceConfirmedByFarmer(e.target.checked)
                        }
                        className="h-5 w-5 accent-emerald-800 shrink-0"
                      />
                      <span>{t.voiceConfirmedCheckText}</span>
                    </label>
                  </div>
                )}

                <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-xs font-semibold text-slate-900">
                  <input
                    type="checkbox"
                    data-testid="marketplace-numeric-confirm-checkbox"
                    checked={numericConfirmationChecked}
                    onChange={(e) =>
                      setNumericConfirmationChecked(e.target.checked)
                    }
                    className="mt-0.5 h-5 w-5 accent-emerald-800 shrink-0"
                  />
                  <span>
                    {t.numericConfirmationText}{' '}
                    {availableQuantity && expectedPriceInr ? (
                      <span className="font-bold text-emerald-900 tabular-nums">
                        ({availableQuantity} {getShortMarketplaceUnit(unit)} · ₹
                        {expectedPriceInr} {getShortPriceUnit(priceUnit)})
                      </span>
                    ) : null}
                  </span>
                </label>
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {t.cancelButton}
          </button>

          {!isEditMode && selectedLot && !isOnline && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSaveOffline}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-200"
            >
              <CloudOff className="h-4 w-4" />
              <span>{t.saveOfflineDraftButton}</span>
            </button>
          )}

          {(isEditMode || selectedLot) && (
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleSubmit(false)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
              >
                <span>
                  {isSubmitting
                    ? t.savingLabel
                    : isEditMode
                      ? 'Save Changes'
                      : t.saveAsDraftButton}
                </span>
              </button>

              {!isEditMode && (
                <button
                  type="button"
                  disabled={isSubmitting || !isOnline}
                  onClick={() => void handleSubmit(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {moderationRequired
                      ? t.submitForReviewButton
                      : t.publishDirectlyButton}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
