import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudOff,
  History,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type { BuyerListingDetailResponseDto } from '../../backend/core-domain/dto/buyer-marketplace.dto';
import type {
  CommerceDashboardSummaryDto,
  MarketplaceOrderDetailDto,
  MarketplaceOrderStatus,
  MarketplaceQuotationDetailDto,
  MarketplaceRfqDetailDto,
  ProduceLotInventorySummaryDto,
  QuotationStatus,
  RfqStatus,
} from '../../backend/core-domain/dto/commercial-orders.dto';
import type { ProduceQualityGrade } from '../../backend/core-domain/dto/harvest-produce.dto';
import type {
  MarketplaceDeliveryOption,
  MarketplacePriceUnit,
  MarketplaceQuantityUnit,
} from '../../backend/core-domain/dto/marketplace.dto';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import { ActionConfirmationModal } from './ActionConfirmationModal';
import { FarmerVoiceInputButton } from './FarmerVoiceAndPwa';
import {
  getMarketplacePriceUnitLabel,
  getMarketplaceUnitLabel,
  getShortMarketplaceUnit,
  getShortPriceUnit,
} from './MarketplaceSection';

const ALL_DELIVERY_OPTIONS: readonly MarketplaceDeliveryOption[] = [
  'FARM_GATE_PICKUP',
  'LOCAL_DELIVERY_POSSIBLE',
  'MANDI_DROP_POSSIBLE',
  'BUYER_ARRANGED_TRANSPORT',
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

const ALL_QUALITY_GRADES: readonly ProduceQualityGrade[] = [
  'GRADE_A',
  'GRADE_B',
  'GRADE_C',
  'OTHER',
  'NOT_GRADED',
];

function baseMilliFactor(unit: MarketplaceQuantityUnit): number {
  switch (unit) {
    case 'GRAM':
    case 'MILLILITRE':
    case 'CRATE':
    case 'PIECE_UNIT':
    case 'OTHER':
      return 1_000;
    case 'KG':
    case 'LITRE':
      return 1_000_000;
    case 'QUINTAL':
      return 100_000_000;
    case 'METRIC_TONNE':
      return 1_000_000_000;
    default:
      return 1_000_000;
  }
}

function fromBaseMilli(baseMilli: number, unit: MarketplaceQuantityUnit): number {
  const factor = baseMilliFactor(unit);
  return Math.round((baseMilli / factor) * 1000) / 1000;
}

function generateClientId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

function defaultFutureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function formatInr(value: number): string {
  if (!Number.isFinite(value)) return '₹0.00';
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function getDeliveryOptionLabel(
  term: MarketplaceDeliveryOption,
  t: FarmerTranslations
): string {
  switch (term) {
    case 'FARM_GATE_PICKUP':
      return t.deliveryTermFarmPickup;
    case 'LOCAL_DELIVERY_POSSIBLE':
      return t.deliveryTermFarmerDelivery;
    case 'MANDI_DROP_POSSIBLE':
      return 'Mandi Drop';
    case 'BUYER_ARRANGED_TRANSPORT':
    default:
      return t.deliveryTermBuyerPickup;
  }
}

export function getRfqStatusMeta(
  status: RfqStatus,
  t: FarmerTranslations
): { label: string; badgeClass: string } {
  switch (status) {
    case 'DRAFT':
      return { label: t.rfqStatusDraft, badgeClass: 'bg-slate-100 text-slate-700' };
    case 'OPEN':
      return { label: t.rfqStatusOpen, badgeClass: 'bg-sky-100 text-sky-900' };
    case 'QUOTED':
      return { label: t.rfqStatusQuoted, badgeClass: 'bg-indigo-100 text-indigo-900' };
    case 'NEGOTIATING':
      return {
        label: t.rfqStatusUnderNegotiation,
        badgeClass: 'bg-amber-100 text-amber-900',
      };
    case 'ACCEPTED':
      return {
        label: t.rfqStatusAccepted,
        badgeClass: 'bg-emerald-100 text-emerald-900',
      };
    case 'CLOSED':
      return { label: t.rfqStatusRejected, badgeClass: 'bg-slate-200 text-slate-700' };
    case 'CANCELLED':
      return { label: t.rfqStatusCancelled, badgeClass: 'bg-slate-200 text-slate-700' };
    case 'EXPIRED':
    default:
      return { label: t.rfqStatusExpired, badgeClass: 'bg-orange-100 text-orange-900' };
  }
}

export function getQuotationStatusMeta(
  status: QuotationStatus,
  t: FarmerTranslations
): { label: string; badgeClass: string } {
  switch (status) {
    case 'DRAFT':
      return { label: t.qtnStatusDraft, badgeClass: 'bg-slate-100 text-slate-700' };
    case 'SENT':
      return { label: t.qtnStatusSent, badgeClass: 'bg-sky-100 text-sky-900' };
    case 'COUNTERED':
      return { label: t.qtnStatusCountered, badgeClass: 'bg-amber-100 text-amber-900' };
    case 'ACCEPTED':
      return {
        label: t.qtnStatusAccepted,
        badgeClass: 'bg-emerald-100 text-emerald-900',
      };
    case 'REJECTED':
      return { label: t.qtnStatusRejected, badgeClass: 'bg-rose-100 text-rose-900' };
    case 'WITHDRAWN':
      return { label: t.qtnStatusWithdrawn, badgeClass: 'bg-slate-200 text-slate-700' };
    case 'EXPIRED':
    default:
      return { label: t.qtnStatusExpired, badgeClass: 'bg-orange-100 text-orange-900' };
  }
}

export function getOrderStatusMeta(
  status: MarketplaceOrderStatus,
  t: FarmerTranslations
): { label: string; badgeClass: string } {
  switch (status) {
    case 'PENDING_FARMER_CONFIRMATION':
      return {
        label: t.orderStatusPendingConfirm,
        badgeClass: 'bg-amber-100 text-amber-950 border border-amber-300',
      };
    case 'CONFIRMED':
      return {
        label: t.orderStatusConfirmed,
        badgeClass: 'bg-emerald-100 text-emerald-950 border border-emerald-300',
      };
    case 'PROCESSING':
      return {
        label: t.orderStatusProcessing,
        badgeClass: 'bg-sky-100 text-sky-950 border border-sky-300',
      };
    case 'READY_FOR_PICKUP':
      return {
        label: t.orderStatusReadyForPickup,
        badgeClass: 'bg-indigo-100 text-indigo-950 border border-indigo-300',
      };
    case 'DISPATCHED':
      return {
        label: t.orderStatusDispatched,
        badgeClass: 'bg-violet-100 text-violet-950 border border-violet-300',
      };
    case 'DELIVERED':
      return {
        label: t.orderStatusDelivered,
        badgeClass: 'bg-teal-100 text-teal-950 border border-teal-300',
      };
    case 'COMPLETED':
      return {
        label: t.orderStatusCompleted,
        badgeClass: 'bg-emerald-800 text-white',
      };
    case 'CANCELLED':
      return {
        label: t.orderStatusCancelled,
        badgeClass: 'bg-slate-200 text-slate-800',
      };
    case 'REJECTED':
      return {
        label: t.orderStatusRejected,
        badgeClass: 'bg-rose-100 text-rose-900',
      };
    case 'DISPUTED':
      return {
        label: 'Disputed',
        badgeClass: 'bg-rose-700 text-white',
      };
    case 'EXPIRED':
    default:
      return {
        label: t.orderStatusExpired,
        badgeClass: 'bg-orange-100 text-orange-900',
      };
  }
}

function previewTotalInr(
  qty: number,
  unitPrice: number,
  priceBasis: MarketplacePriceUnit,
  delivery: number,
  otherCharges: number
): number {
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const safePrice = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;
  const safeDel = Number.isFinite(delivery) && delivery >= 0 ? delivery : 0;
  const safeOther =
    Number.isFinite(otherCharges) && otherCharges >= 0 ? otherCharges : 0;
  const subtotal = priceBasis === 'PER_LOT' ? safePrice : safeQty * safePrice;
  return Math.round((subtotal + safeDel + safeOther) * 100) / 100;
}

// ============================================================================
// 1. BUYER CREATE RFQ MODAL (Launched from Listing Detail)
// ============================================================================
export interface CreateRfqModalProps {
  readonly isOpen: boolean;
  readonly listing: BuyerListingDetailResponseDto;
  readonly buyerProfileId?: string;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly t: FarmerTranslations;
  readonly onClose: () => void;
  readonly onCreated: (rfq: MarketplaceRfqDetailDto) => void;
}

export function CreateRfqModal(props: CreateRfqModalProps) {
  const {
    isOpen,
    listing,
    buyerProfileId,
    session,
    apiClient,
    locale,
    t,
    onClose,
    onCreated,
  } = props;

  const [qty, setQty] = useState<string>(() =>
    String(
      listing.minimumOrderQuantity && listing.minimumOrderQuantity > 0
        ? listing.minimumOrderQuantity
        : Math.min(listing.availableQuantity, 50)
    )
  );
  const [unit, setUnit] = useState<MarketplaceQuantityUnit>(listing.unit);
  const [targetPrice, setTargetPrice] = useState<string>(
    String(listing.expectedPriceInr || '')
  );
  const [priceUnit, setPriceUnit] = useState<MarketplacePriceUnit>(
    listing.priceUnit
  );
  const [deliveryPreference, setDeliveryPreference] =
    useState<MarketplaceDeliveryOption>(listing.deliveryOption);
  const [preferredDate, setPreferredDate] = useState<string>(() =>
    defaultFutureDateIso(3)
  );
  const [validUntilDate, setValidUntilDate] = useState<string>(() =>
    defaultFutureDateIso(7)
  );
  const [deliveryLocation, setDeliveryLocation] = useState<string>('');
  const [buyerMessage, setBuyerMessage] = useState<string>(
    `Requesting quotation for ${listing.cropName} (${listing.qualityGrade.replace(/_/g, ' ')}).`
  );
  const [usedVoice, setUsedVoice] = useState<boolean>(false);
  const [voiceConfirmed, setVoiceConfirmed] = useState<boolean>(false);
  const [clientRfqId] = useState<string>(() => generateClientId('rfq'));
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent, saveAsDraft: boolean) => {
    e.preventDefault();
    setErrorMsg(null);
    const numQty = Number(qty);
    if (!Number.isFinite(numQty) || numQty <= 0) {
      setErrorMsg('Please enter a valid required quantity greater than zero.');
      return;
    }
    if (buyerMessage.trim().length < 3) {
      setErrorMsg('Please enter a brief commercial note (at least 3 characters).');
      return;
    }
    if (usedVoice && !voiceConfirmed) {
      setErrorMsg(
        'Please confirm that you have reviewed your voice-dictated notes before submitting.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiClient.createRfq(session, {
        listingId: listing.id,
        buyerProfileId,
        requiredQuantity: numQty,
        unit,
        targetPriceInr:
          targetPrice.trim() !== '' && Number.isFinite(Number(targetPrice))
            ? Number(targetPrice)
            : null,
        targetPriceUnit: priceUnit,
        preferredFulfilmentDate: preferredDate || null,
        deliveryPreference,
        deliveryLocationLabel: deliveryLocation.trim() || null,
        buyerMessage: buyerMessage.trim(),
        validUntilIso: validUntilDate
          ? `${validUntilDate}T23:59:59.000Z`
          : undefined,
        saveAsDraft,
        voiceAssistedEntry: usedVoice,
        voiceConfirmedByActor: usedVoice ? voiceConfirmed : false,
        clientRfqId,
      });
      onCreated(created);
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Could not submit RFQ. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.rfqModalTitle}
      data-testid="create-rfq-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="w-full max-w-xl rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-emerald-900 px-5 py-4 text-white">
          <div>
            <h2 className="font-display text-lg font-bold">{t.rfqModalTitle}</h2>
            <p className="mt-0.5 text-xs text-emerald-100">
              {listing.cropName}
              {listing.varietySeedName ? ` · ${listing.varietySeedName}` : ''} ·{' '}
              {listing.availableQuantity} {getShortMarketplaceUnit(listing.unit)}{' '}
              available
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-emerald-100 hover:bg-emerald-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e, false)}
          className="max-h-[80vh] overflow-y-auto p-5 space-y-4"
        >
          <p className="text-xs text-slate-600">{t.rfqModalSubtitle}</p>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqRequiredQtyLabel} *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                data-testid="rfq-qty-input"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.listingUnitLabel} *
              </label>
              <select
                value={unit}
                onChange={(e) =>
                  setUnit(e.target.value as MarketplaceQuantityUnit)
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqTargetPriceLabel}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                data-testid="rfq-target-price-input"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.priceUnitLabel}
              </label>
              <select
                value={priceUnit}
                onChange={(e) =>
                  setPriceUnit(e.target.value as MarketplacePriceUnit)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {ALL_PRICE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {getMarketplacePriceUnitLabel(u, t)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqDeliveryTermsLabel} *
              </label>
              <select
                value={deliveryPreference}
                onChange={(e) =>
                  setDeliveryPreference(
                    e.target.value as MarketplaceDeliveryOption
                  )
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {ALL_DELIVERY_OPTIONS.map((term) => (
                  <option key={term} value={term}>
                    {getDeliveryOptionLabel(term, t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqPreferredDateLabel}
              </label>
              <input
                type="date"
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqValidUntilLabel}
              </label>
              <input
                type="date"
                value={validUntilDate}
                onChange={(e) => setValidUntilDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                Delivery City / Market (Optional)
              </label>
              <input
                type="text"
                value={deliveryLocation}
                onChange={(e) => setDeliveryLocation(e.target.value)}
                placeholder="e.g. Vashi APMC, Navi Mumbai"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqNotesLabel} *
              </label>
              <FarmerVoiceInputButton
                t={t}
                locale={locale}
                fieldContext="RFQ_NOTES"
                session={session}
                apiClient={apiClient}
                currentValue={buyerMessage}
                testIdPrefix="rfq-notes-voice"
                onConfirmInsert={(text) => {
                  setBuyerMessage((prev) => (prev ? `${prev} ${text}` : text));
                  setUsedVoice(true);
                  setVoiceConfirmed(false);
                }}
              />
            </div>
            <textarea
              rows={3}
              required
              data-testid="rfq-notes-input"
              value={buyerMessage}
              onChange={(e) => setBuyerMessage(e.target.value)}
              placeholder="Packaging, sorting grade, moisture preference, pickup timing..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {usedVoice && (
            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <input
                type="checkbox"
                checked={voiceConfirmed}
                onChange={(e) => setVoiceConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-emerald-700"
              />
              <span>{t.voiceConfirmCheckboxLabel}</span>
            </label>
          )}

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{t.rfqNoReservationNote}</span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              data-testid="rfq-save-draft-btn"
              onClick={(e) => void handleSubmit(e, true)}
              className="min-h-[44px] rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              Save Draft
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="rfq-submit-btn"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{t.rfqSubmitButton}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 2. QUOTATION / COUNTEROFFER COMPOSER MODAL
// ============================================================================
interface QuotationComposerModalProps {
  readonly mode: 'CREATE_QUOTATION' | 'REVISE_QUOTATION' | 'COUNTEROFFER';
  readonly role: 'FARMER' | 'BUYER';
  readonly rfq?: MarketplaceRfqDetailDto;
  readonly quotation?: MarketplaceQuotationDetailDto;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly t: FarmerTranslations;
  readonly onClose: () => void;
  readonly onSuccess: (quotation: MarketplaceQuotationDetailDto) => void;
}

function QuotationComposerModal(props: QuotationComposerModalProps) {
  const {
    mode,
    role,
    rfq,
    quotation,
    session,
    apiClient,
    locale,
    t,
    onClose,
    onSuccess,
  } = props;

  const [offeredQty, setOfferedQty] = useState<string>(() =>
    String(quotation?.offeredQuantity ?? rfq?.requiredQuantity ?? 100)
  );
  const [unit, setUnit] = useState<MarketplaceQuantityUnit>(
    quotation?.unit ?? rfq?.unit ?? 'KG'
  );
  const [unitPrice, setUnitPrice] = useState<string>(() =>
    String(quotation?.unitPriceInr ?? rfq?.targetPriceInr ?? 25)
  );
  const [priceBasis, setPriceBasis] = useState<MarketplacePriceUnit>(
    quotation?.priceBasis ?? rfq?.targetPriceUnit ?? 'PER_KG'
  );
  const [deliveryCharges, setDeliveryCharges] = useState<string>(() =>
    String(quotation?.deliveryChargesInr ?? 0)
  );
  const [otherCharges, setOtherCharges] = useState<string>(() =>
    String(quotation?.taxOrOtherChargesInr ?? 0)
  );
  const [otherChargesLabel, setOtherChargesLabel] = useState<string>(
    quotation?.taxOrOtherChargesLabel ?? ''
  );
  const [qualityGrade, setQualityGrade] = useState<ProduceQualityGrade>(
    quotation?.qualityGrade ?? 'GRADE_A'
  );
  const [deliveryTerms, setDeliveryTerms] =
    useState<MarketplaceDeliveryOption>(
      quotation?.deliveryTerms ?? rfq?.deliveryPreference ?? 'FARM_GATE_PICKUP'
    );
  const [expectedDate, setExpectedDate] = useState<string>(
    quotation?.expectedFulfilmentDate ??
      rfq?.preferredFulfilmentDate ??
      defaultFutureDateIso(4)
  );
  const [validUntilDate, setValidUntilDate] = useState<string>(() =>
    quotation?.validUntil
      ? quotation.validUntil.slice(0, 10)
      : defaultFutureDateIso(7)
  );
  const [remarks, setRemarks] = useState<string>('');
  const [usedVoice, setUsedVoice] = useState<boolean>(false);
  const [voiceConfirmed, setVoiceConfirmed] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const computedTotal = useMemo(
    () =>
      previewTotalInr(
        Number(offeredQty),
        Number(unitPrice),
        priceBasis,
        Number(deliveryCharges),
        Number(otherCharges)
      ),
    [offeredQty, unitPrice, priceBasis, deliveryCharges, otherCharges]
  );

  const title =
    mode === 'CREATE_QUOTATION'
      ? t.sendQuotationButton
      : mode === 'REVISE_QUOTATION'
        ? t.reviseQuotationButton
        : t.counterofferButton;

  const handleSubmit = async (e: React.FormEvent, saveAsDraft = false) => {
    e.preventDefault();
    setErrorMsg(null);
    const numQty = Number(offeredQty);
    const numPrice = Number(unitPrice);
    const numDel = Number(deliveryCharges || 0);
    const numOther = Number(otherCharges || 0);

    if (!Number.isFinite(numQty) || numQty <= 0) {
      setErrorMsg('Quantity must be greater than zero.');
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setErrorMsg('Unit price must be greater than zero.');
      return;
    }
    if (usedVoice && !voiceConfirmed) {
      setErrorMsg(
        'Please review and confirm your voice-dictated commercial terms before submitting.'
      );
      return;
    }

    setSubmitting(true);
    try {
      let updated: MarketplaceQuotationDetailDto;
      if (mode === 'CREATE_QUOTATION' && rfq) {
        updated = await apiClient.createQuotation(session, {
          rfqId: rfq.id,
          offeredQuantity: numQty,
          unit,
          unitPriceInr: numPrice,
          priceBasis,
          deliveryChargesInr: numDel,
          taxOrOtherChargesInr: numOther,
          taxOrOtherChargesLabel: otherChargesLabel.trim() || null,
          qualityGrade,
          deliveryTerms,
          expectedFulfilmentDate: expectedDate || null,
          validUntilIso: `${validUntilDate}T23:59:59.000Z`,
          farmerRemarks: remarks.trim() || null,
          saveAsDraft,
          voiceAssistedEntry: usedVoice,
          voiceConfirmedByActor: usedVoice ? voiceConfirmed : false,
          clientQuotationId: generateClientId('qtn'),
        });
      } else if (mode === 'REVISE_QUOTATION' && quotation) {
        updated = await apiClient.reviseQuotation(session, quotation.id, {
          offeredQuantity: numQty,
          unit,
          unitPriceInr: numPrice,
          priceBasis,
          deliveryChargesInr: numDel,
          taxOrOtherChargesInr: numOther,
          taxOrOtherChargesLabel: otherChargesLabel.trim() || null,
          qualityGrade,
          deliveryTerms,
          expectedFulfilmentDate: expectedDate || null,
          validUntilIso: `${validUntilDate}T23:59:59.000Z`,
          remarks: remarks.trim() || 'Farmer revised quotation terms',
          voiceAssistedEntry: usedVoice,
          voiceConfirmedByActor: usedVoice ? voiceConfirmed : false,
        });
      } else if (mode === 'COUNTEROFFER' && quotation) {
        updated = await apiClient.submitCounteroffer(session, quotation.id, {
          offeredQuantity: numQty,
          unit,
          unitPriceInr: numPrice,
          priceBasis,
          deliveryChargesInr: numDel,
          taxOrOtherChargesInr: numOther,
          taxOrOtherChargesLabel: otherChargesLabel.trim() || null,
          qualityGrade,
          deliveryTerms,
          expectedFulfilmentDate: expectedDate || null,
          validUntilIso: `${validUntilDate}T23:59:59.000Z`,
          remarks:
            remarks.trim() ||
            (role === 'BUYER'
              ? 'Buyer submitted counteroffer'
              : 'Farmer submitted counteroffer'),
          voiceAssistedEntry: usedVoice,
          voiceConfirmedByActor: usedVoice ? voiceConfirmed : false,
        });
      } else {
        throw new Error('Missing RFQ or Quotation reference.');
      }
      onSuccess(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Could not submit commercial offer. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="quotation-composer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-emerald-900 px-5 py-4 text-white">
          <div>
            <h2 className="font-display text-lg font-bold">{title}</h2>
            <p className="mt-0.5 text-xs text-emerald-100">
              {quotation?.cropName ?? rfq?.cropNameSnapshot} ·{' '}
              {quotation?.quotationCode ?? rfq?.rfqCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-emerald-100 hover:bg-emerald-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e, false)}
          className="max-h-[80vh] overflow-y-auto p-5 space-y-4"
        >
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                Quantity *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                data-testid="qtn-qty-input"
                value={offeredQty}
                onChange={(e) => setOfferedQty(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                Unit *
              </label>
              <select
                value={unit}
                onChange={(e) =>
                  setUnit(e.target.value as MarketplaceQuantityUnit)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ALL_QUANTITY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {getMarketplaceUnitLabel(u, t)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.quotationUnitPriceLabel} *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                data-testid="qtn-price-input"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.priceUnitLabel} *
              </label>
              <select
                value={priceBasis}
                onChange={(e) =>
                  setPriceBasis(e.target.value as MarketplacePriceUnit)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ALL_PRICE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {getMarketplacePriceUnitLabel(u, t)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.quotationDeliveryChargesLabel}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={deliveryCharges}
                onChange={(e) => setDeliveryCharges(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.quotationExplicitChargesLabel}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={otherCharges}
                onChange={(e) => setOtherCharges(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.quotationExplicitChargesNoteLabel}
              </label>
              <input
                type="text"
                value={otherChargesLabel}
                onChange={(e) => setOtherChargesLabel(e.target.value)}
                placeholder="e.g. Crate packing"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                Quality Grade
              </label>
              <select
                value={qualityGrade}
                onChange={(e) =>
                  setQualityGrade(e.target.value as ProduceQualityGrade)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ALL_QUALITY_GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.rfqDeliveryTermsLabel}
              </label>
              <select
                value={deliveryTerms}
                onChange={(e) =>
                  setDeliveryTerms(e.target.value as MarketplaceDeliveryOption)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ALL_DELIVERY_OPTIONS.map((term) => (
                  <option key={term} value={term}>
                    {getDeliveryOptionLabel(term, t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800">
                {t.quotationValidityLabel} *
              </label>
              <input
                type="date"
                required
                value={validUntilDate}
                onChange={(e) => setValidUntilDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800">
              {t.rfqPreferredDateLabel}
            </label>
            <input
              type="date"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-800">
                {t.quotationRemarksLabel}
              </label>
              <FarmerVoiceInputButton
                t={t}
                locale={locale}
                fieldContext="QUOTATION_REMARKS"
                session={session}
                apiClient={apiClient}
                currentValue={remarks}
                testIdPrefix="qtn-remarks-voice"
                onConfirmInsert={(text) => {
                  setRemarks((prev) => (prev ? `${prev} ${text}` : text));
                  setUsedVoice(true);
                  setVoiceConfirmed(false);
                }}
              />
            </div>
            <textarea
              rows={3}
              data-testid="qtn-remarks-input"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Write clear commercial terms, sorting quality, weighing or pickup timings..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {usedVoice && (
            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <input
                type="checkbox"
                checked={voiceConfirmed}
                onChange={(e) => setVoiceConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-emerald-700"
              />
              <span>{t.voiceConfirmCheckboxLabel}</span>
            </label>
          )}

          {/* Total Value Summary Strip (No auto-GST calculated) */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-emerald-900">
                {t.quotationTotalValueLabel}
              </p>
              <p className="text-[11px] text-emerald-800">
                Subtotal + explicit delivery/other charges only (no automatic tax added)
              </p>
            </div>
            <p className="font-display text-2xl font-bold text-emerald-950 tabular-nums">
              {formatInr(computedTotal)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            {mode === 'CREATE_QUOTATION' && (
              <button
                type="button"
                disabled={submitting}
                onClick={(e) => void handleSubmit(e, true)}
                className="min-h-[44px] rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                Save Draft
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              data-testid="qtn-submit-btn"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{title}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 3. SHARED COMMERCIAL HUB PANEL (Supports both BUYER and FARMER roles)
// ============================================================================
export interface CommercialHubPanelProps {
  readonly role: 'BUYER' | 'FARMER';
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly t: FarmerTranslations;
  readonly buyerProfileId?: string;
  readonly isOnline?: boolean;
  readonly onBadgeCountChange?: (pendingCount: number) => void;
}

export function CommercialHubPanel(props: CommercialHubPanelProps) {
  const {
    role,
    session,
    apiClient,
    locale,
    t,
    buyerProfileId,
    isOnline = true,
    onBadgeCountChange,
  } = props;

  const [subTab, setSubTab] = useState<'RFQS' | 'QUOTATIONS' | 'ORDERS'>('ORDERS');
  const [dashboard, setDashboard] = useState<CommerceDashboardSummaryDto | null>(null);
  const [rfqs, setRfqs] = useState<readonly MarketplaceRfqDetailDto[]>([]);
  const [quotations, setQuotations] = useState<
    readonly MarketplaceQuotationDetailDto[]
  >([]);
  const [orders, setOrders] = useState<readonly MarketplaceOrderDetailDto[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    MarketplaceOrderStatus | 'ALL' | 'ACTIVE'
  >('ALL');
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [expandedQuotationId, setExpandedQuotationId] = useState<string | null>(null);
  const [expandedQuotationDetail, setExpandedQuotationDetail] =
    useState<MarketplaceQuotationDetailDto | null>(null);
  const [selectedOrder, setSelectedOrder] =
    useState<MarketplaceOrderDetailDto | null>(null);
  const [orderInventory, setOrderInventory] =
    useState<ProduceLotInventorySummaryDto | null>(null);

  const [composerState, setComposerState] = useState<{
    mode: 'CREATE_QUOTATION' | 'REVISE_QUOTATION' | 'COUNTEROFFER';
    rfq?: MarketplaceRfqDetailDto;
    quotation?: MarketplaceQuotationDetailDto;
  } | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    subtitle?: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    requireReason?: boolean;
    reasonPlaceholder?: string;
    run: (reason?: string) => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState<boolean>(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (typeof apiClient.getCommerceDashboardSummary !== 'function') return;
    setLoading(true);
    try {
      const [summaryRes, rfqRes, qtnRes, ordRes] = await Promise.all([
        apiClient.getCommerceDashboardSummary(session, role, buyerProfileId),
        apiClient.listRfqs(session, { role, buyerProfileId }),
        apiClient.listQuotations(session, { role, buyerProfileId }),
        apiClient.listOrders(session, {
          role,
          buyerProfileId,
          status: orderStatusFilter,
          search: orderSearch.trim() || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        }),
      ]);
      setDashboard(summaryRes);
      setRfqs(rfqRes.items);
      setQuotations(qtnRes.items);
      setOrders(ordRes.items);
      const badge =
        role === 'FARMER'
          ? (summaryRes.rfqSummary?.openCount ?? 0) +
            (summaryRes.orderSummary?.pendingConfirmationCount ?? 0)
          : (summaryRes.quotationSummary?.sentCount ?? 0) +
            (summaryRes.quotationSummary?.counteredCount ?? 0) +
            (summaryRes.orderSummary?.pendingConfirmationCount ?? 0);
      onBadgeCountChange?.(badge);
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not load RFQs, quotations, and orders.',
      });
    } finally {
      setLoading(false);
    }
  }, [
    apiClient,
    buyerProfileId,
    fromDate,
    onBadgeCountChange,
    orderSearch,
    orderStatusFilter,
    role,
    session,
    toDate,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const toggleQuotationHistory = async (quotationId: string) => {
    if (expandedQuotationId === quotationId) {
      setExpandedQuotationId(null);
      setExpandedQuotationDetail(null);
      return;
    }
    setExpandedQuotationId(quotationId);
    try {
      const full = await apiClient.getQuotationDetail(session, quotationId);
      setExpandedQuotationDetail(full);
    } catch {
      // Keep summary card visible
    }
  };

  const openOrderDetail = async (orderId: string) => {
    try {
      const detail = await apiClient.getOrderDetail(session, orderId);
      setSelectedOrder(detail);
      try {
        const inv = await apiClient.getListingInventorySummary(
          session,
          detail.traceability.listingId
        );
        setOrderInventory(inv);
      } catch {
        setOrderInventory(detail.inventorySummary ?? null);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not load order details.',
      });
    }
  };

  const executeConfirm = async (reason?: string) => {
    if (!pendingConfirm || confirmBusy) return;
    if (pendingConfirm.requireReason && (!reason || reason.trim().length < 3)) {
      setConfirmError('Please enter a brief reason (at least 3 characters).');
      return;
    }
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await pendingConfirm.run(reason);
      setPendingConfirm(null);
      await loadAll();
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

  const nextFulfillmentTargets = (
    order: MarketplaceOrderDetailDto
  ): readonly {
    target:
      | 'PROCESSING'
      | 'READY_FOR_PICKUP'
      | 'DISPATCHED'
      | 'DELIVERED'
      | 'COMPLETED';
    label: string;
  }[] => {
    if (role === 'FARMER') {
      switch (order.orderStatus) {
        case 'CONFIRMED':
          return [{ target: 'PROCESSING', label: t.orderStatusProcessing }];
        case 'PROCESSING':
          return [
            { target: 'READY_FOR_PICKUP', label: t.orderStatusReadyForPickup },
          ];
        case 'READY_FOR_PICKUP':
          return [{ target: 'DISPATCHED', label: t.orderStatusDispatched }];
        case 'DISPATCHED':
          return [{ target: 'DELIVERED', label: t.orderStatusDelivered }];
        case 'DELIVERED':
          return [{ target: 'COMPLETED', label: t.orderStatusCompleted }];
        default:
          return [];
      }
    }
    if (order.orderStatus === 'DISPATCHED') {
      return [{ target: 'DELIVERED', label: t.orderStatusDelivered }];
    }
    if (order.orderStatus === 'DELIVERED') {
      return [{ target: 'COMPLETED', label: t.orderStatusCompleted }];
    }
    return [];
  };

  const activeNegCount =
    (dashboard?.quotationSummary?.sentCount ?? 0) +
    (dashboard?.quotationSummary?.counteredCount ?? 0);

  return (
    <div
      data-testid={
        role === 'FARMER' ? 'farmer-commerce-hub' : 'buyer-commerce-hub'
      }
      className="space-y-5 pb-8"
    >
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950">
          <CloudOff className="h-4 w-4 shrink-0" />
          <span>{t.offlineCommerceNotice}</span>
        </div>
      )}

      {notice && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-rose-200 bg-rose-50 text-rose-950'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Commercial KPI Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setSubTab('RFQS')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300 transition"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {role === 'FARMER' ? t.commerceIncomingRfqsTab : t.commerceMyRfqsTab}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {dashboard?.rfqSummary?.openCount ?? 0}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('QUOTATIONS')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300 transition"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Active Negotiations
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-800 tabular-nums">
            {activeNegCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('ORDERS');
            setOrderStatusFilter('PENDING_FARMER_CONFIRMATION');
          }}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300 transition"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t.orderStatusPendingConfirm}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {dashboard?.orderSummary?.pendingConfirmationCount ?? 0}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('ORDERS');
            setOrderStatusFilter('ACTIVE');
          }}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300 transition"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Active Orders
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-800 tabular-nums">
            {dashboard?.orderSummary?.activeCount ?? 0}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('ORDERS');
            setOrderStatusFilter('COMPLETED');
          }}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300 transition col-span-2 md:col-span-1"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t.orderStatusCompleted}
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {dashboard?.orderSummary?.completedCount ?? 0}
          </p>
        </button>
      </div>

      {/* Section Sub-tabs + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          className="inline-flex flex-wrap rounded-2xl border border-slate-200 bg-white p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'RFQS'}
            data-testid={`commerce-subtab-rfqs-${role.toLowerCase()}`}
            onClick={() => setSubTab('RFQS')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'RFQS'
                ? 'bg-emerald-800 text-white'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            {role === 'FARMER' ? t.commerceIncomingRfqsTab : t.commerceMyRfqsTab} (
            {rfqs.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'QUOTATIONS'}
            data-testid={`commerce-subtab-quotations-${role.toLowerCase()}`}
            onClick={() => setSubTab('QUOTATIONS')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'QUOTATIONS'
                ? 'bg-emerald-800 text-white'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.commerceQuotationsTab} ({quotations.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'ORDERS'}
            data-testid={`commerce-subtab-orders-${role.toLowerCase()}`}
            onClick={() => setSubTab('ORDERS')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'ORDERS'
                ? 'bg-emerald-800 text-white'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.commerceOrdersTab} ({orders.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ====================================================================
          SUB-TAB 1: RFQs
          ==================================================================== */}
      {subTab === 'RFQS' && (
        <div className="space-y-3" data-testid="commerce-rfqs-list">
          {rfqs.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              {t.noRfqsEmpty}
            </div>
          ) : (
            rfqs.map((rfq) => {
              const st = getRfqStatusMeta(rfq.rfqStatus, t);
              const canFarmerQuote =
                role === 'FARMER' &&
                ['OPEN', 'QUOTED', 'NEGOTIATING'].includes(rfq.rfqStatus);
              const canBuyerSubmitDraft =
                role === 'BUYER' && rfq.rfqStatus === 'DRAFT';
              const canBuyerCancel =
                role === 'BUYER' &&
                ['OPEN', 'QUOTED', 'NEGOTIATING'].includes(rfq.rfqStatus);

              return (
                <article
                  key={rfq.id}
                  data-testid={`rfq-card-${rfq.rfqCode}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-700">
                          {rfq.rfqCode}
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                        {rfq.cropNameSnapshot}
                        {rfq.varietySeedNameSnapshot
                          ? ` · ${rfq.varietySeedNameSnapshot}`
                          : ''}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {role === 'FARMER'
                          ? `Buyer: ${rfq.buyerDisplayName}${rfq.buyerBusinessName ? ` (${rfq.buyerBusinessName})` : ''}`
                          : `Farm: ${rfq.farmDisplayAlias} · ${rfq.farmerDisplayName}`}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-display text-base font-bold text-emerald-900 tabular-nums">
                        {rfq.requiredQuantity} {getShortMarketplaceUnit(rfq.unit)}
                      </p>
                      {rfq.targetPriceInr !== null && (
                        <p className="text-xs text-slate-600 tabular-nums">
                          Target: {formatInr(rfq.targetPriceInr)}{' '}
                          {getShortPriceUnit(rfq.targetPriceUnit ?? 'PER_KG')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <div>
                      <span className="font-semibold">Terms:</span>{' '}
                      {getDeliveryOptionLabel(rfq.deliveryPreference, t)}
                    </div>
                    <div>
                      <span className="font-semibold">Preferred Date:</span>{' '}
                      {formatShortDate(rfq.preferredFulfilmentDate)}
                    </div>
                    <div>
                      <span className="font-semibold">Valid Until:</span>{' '}
                      {formatShortDate(rfq.validUntil)}
                    </div>
                  </div>

                  {rfq.buyerMessage && (
                    <p className="text-xs text-slate-700 whitespace-pre-wrap">
                      {rfq.buyerMessage}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    {canFarmerQuote && (
                      <button
                        type="button"
                        disabled={!isOnline}
                        data-testid={`rfq-send-quotation-btn-${rfq.rfqCode}`}
                        onClick={() =>
                          setComposerState({ mode: 'CREATE_QUOTATION', rfq })
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{t.sendQuotationButton}</span>
                      </button>
                    )}

                    {canBuyerSubmitDraft && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiClient.submitDraftRfq(session, rfq.id);
                              setNotice({
                                type: 'success',
                                text: `RFQ ${rfq.rfqCode} submitted to farmer.`,
                              });
                              await loadAll();
                            } catch (err) {
                              setNotice({
                                type: 'error',
                                text:
                                  err instanceof FarmerApiClientError
                                    ? err.farmerFriendlyMessage
                                    : 'Could not submit draft RFQ.',
                              });
                            }
                          }}
                          className="min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          {t.rfqSubmitButton}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: 'Delete Draft RFQ?',
                              subtitle: rfq.rfqCode,
                              message: `Remove draft RFQ ${rfq.rfqCode}? This draft has not been sent to the farmer yet.`,
                              confirmLabel: 'Delete Draft',
                              danger: true,
                              run: async () => {
                                await apiClient.deleteDraftRfq(session, rfq.id);
                                setNotice({
                                  type: 'success',
                                  text: `Draft RFQ ${rfq.rfqCode} deleted.`,
                                });
                              },
                            })
                          }
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Draft</span>
                        </button>
                      </>
                    )}

                    {canBuyerCancel && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            title: 'Cancel Open RFQ?',
                            subtitle: rfq.rfqCode,
                            message: `Cancel RFQ ${rfq.rfqCode}? Active quotations will be closed and the farmer will be notified.`,
                            confirmLabel: 'Cancel RFQ',
                            danger: true,
                            requireReason: true,
                            reasonPlaceholder: 'Reason for cancelling RFQ',
                            run: async (reason) => {
                              await apiClient.cancelRfq(session, rfq.id, {
                                reason: reason || 'Cancelled by buyer',
                              });
                              setNotice({
                                type: 'success',
                                text: `RFQ ${rfq.rfqCode} cancelled.`,
                              });
                            },
                          })
                        }
                        className="min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel RFQ
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 2: QUOTATIONS & NEGOTIATIONS
          ==================================================================== */}
      {subTab === 'QUOTATIONS' && (
        <div className="space-y-3" data-testid="commerce-quotations-list">
          {quotations.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              {t.noQuotationsEmpty}
            </div>
          ) : (
            quotations.map((qtn) => {
              const st = getQuotationStatusMeta(qtn.quotationStatus, t);
              const isExpanded = expandedQuotationId === qtn.id;
              const detail =
                isExpanded && expandedQuotationDetail?.id === qtn.id
                  ? expandedQuotationDetail
                  : qtn;
              const isOpen =
                ['SENT', 'COUNTERED'].includes(qtn.quotationStatus) &&
                !qtn.isExpired;
              const canBuyerAccept =
                role === 'BUYER' &&
                isOpen &&
                qtn.lastProposedByRole === 'FARMER';
              const canBuyerCounter = role === 'BUYER' && isOpen;
              const canFarmerReviseOrCounter = role === 'FARMER' && isOpen;
              const canFarmerSendDraft =
                role === 'FARMER' && qtn.quotationStatus === 'DRAFT';

              return (
                <article
                  key={qtn.id}
                  data-testid={`quotation-card-${qtn.quotationCode}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-700">
                          {qtn.quotationCode}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                          v{qtn.currentVersionNumber}
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Latest offer by {qtn.lastProposedByRole}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                        {qtn.cropName}
                        {qtn.varietySeedName ? ` · ${qtn.varietySeedName}` : ''}
                      </h3>
                      <p className="text-xs text-slate-600">
                        RFQ {qtn.rfqPublicDisplayId} ·{' '}
                        {role === 'FARMER'
                          ? `Buyer: ${qtn.buyerDisplayName}`
                          : `Farm: ${qtn.farmDisplayAlias} (${qtn.farmerDisplayName})`}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-display text-xl font-bold text-emerald-900 tabular-nums">
                        {formatInr(qtn.totalValueInr)}
                      </p>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {qtn.offeredQuantity} {getShortMarketplaceUnit(qtn.unit)} @{' '}
                        {formatInr(qtn.unitPriceInr)}{' '}
                        {getShortPriceUnit(qtn.priceBasis)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <div>
                      <span className="text-slate-500 block">Subtotal</span>
                      <span className="font-semibold tabular-nums">
                        {formatInr(qtn.subtotalInr)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Delivery</span>
                      <span className="font-semibold tabular-nums">
                        {formatInr(qtn.deliveryChargesInr)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        {qtn.taxOrOtherChargesLabel || 'Other Charges'}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatInr(qtn.taxOrOtherChargesInr)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Valid Until</span>
                      <span className="font-semibold">
                        {formatShortDate(qtn.validUntil)}
                      </span>
                    </div>
                  </div>

                  {qtn.farmerRemarks && (
                    <p className="text-xs text-slate-700">
                      <span className="font-semibold">Remarks:</span>{' '}
                      {qtn.farmerRemarks}
                    </p>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => void toggleQuotationHistory(qtn.id)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                    >
                      <History className="h-4 w-4" />
                      <span>
                        {t.quotationVersionHistoryTitle} (v{qtn.currentVersionNumber})
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {canFarmerSendDraft && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiClient.sendDraftQuotation(session, qtn.id);
                              setNotice({
                                type: 'success',
                                text: `Quotation ${qtn.quotationCode} sent to buyer.`,
                              });
                              await loadAll();
                            } catch (err) {
                              setNotice({
                                type: 'error',
                                text:
                                  err instanceof FarmerApiClientError
                                    ? err.farmerFriendlyMessage
                                    : 'Could not send draft quotation.',
                              });
                            }
                          }}
                          className="min-h-[44px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          {t.sendQuotationButton}
                        </button>
                      )}

                      {canFarmerReviseOrCounter && (
                        <>
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() =>
                              setComposerState({
                                mode:
                                  qtn.lastProposedByRole === 'BUYER'
                                    ? 'COUNTEROFFER'
                                    : 'REVISE_QUOTATION',
                                quotation: qtn,
                              })
                            }
                            className="min-h-[44px] rounded-xl border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                          >
                            {qtn.lastProposedByRole === 'BUYER'
                              ? t.counterofferButton
                              : t.reviseQuotationButton}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                title: 'Withdraw Quotation?',
                                subtitle: qtn.quotationCode,
                                message: `Withdraw quotation ${qtn.quotationCode}? Once withdrawn, the buyer can no longer accept it.`,
                                confirmLabel: t.withdrawQuotationButton,
                                danger: true,
                                requireReason: true,
                                reasonPlaceholder: 'Reason for withdrawing quotation',
                                run: async (reason) => {
                                  await apiClient.withdrawQuotation(
                                    session,
                                    qtn.id,
                                    { reason: reason || 'Withdrawn by farmer' }
                                  );
                                  setNotice({
                                    type: 'success',
                                    text: `Quotation ${qtn.quotationCode} withdrawn.`,
                                  });
                                },
                              })
                            }
                            className="min-h-[44px] rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            {t.withdrawQuotationButton}
                          </button>
                        </>
                      )}

                      {canBuyerCounter && (
                        <>
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() =>
                              setComposerState({
                                mode: 'COUNTEROFFER',
                                quotation: qtn,
                              })
                            }
                            className="min-h-[44px] rounded-xl border border-amber-500 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                          >
                            {t.counterofferButton}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                title: 'Reject Quotation?',
                                subtitle: qtn.quotationCode,
                                message: `Reject quotation ${qtn.quotationCode}? This closes negotiation for this quotation.`,
                                confirmLabel: t.rejectQuotationButton,
                                danger: true,
                                requireReason: true,
                                reasonPlaceholder: 'Reason for rejecting quotation',
                                run: async (reason) => {
                                  await apiClient.rejectQuotation(
                                    session,
                                    qtn.id,
                                    { reason: reason || 'Rejected by buyer' }
                                  );
                                  setNotice({
                                    type: 'success',
                                    text: `Quotation ${qtn.quotationCode} rejected.`,
                                  });
                                },
                              })
                            }
                            className="min-h-[44px] rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            {t.rejectQuotationButton}
                          </button>
                        </>
                      )}

                      {canBuyerAccept && (
                        <button
                          type="button"
                          disabled={!isOnline}
                          data-testid={`accept-quotation-btn-${qtn.quotationCode}`}
                          onClick={() =>
                            setPendingConfirm({
                              title: 'Accept Quotation & Reserve Produce Stock?',
                              subtitle: `${qtn.cropName} · ${qtn.offeredQuantity} ${getShortMarketplaceUnit(qtn.unit)} · ${formatInr(qtn.totalValueInr)}`,
                              message:
                                'Accepting this quotation creates an order awaiting farmer confirmation and atomically reserves the agreed quantity from the Produce Lot.',
                              confirmLabel: t.acceptQuotationButton,
                              run: async (reason) => {
                                const order =
                                  await apiClient.acceptQuotationAndCreateOrder(
                                    session,
                                    qtn.id,
                                    {
                                      clientAcceptanceId: generateClientId('acc'),
                                      buyerComment: reason || undefined,
                                    }
                                  );
                                setNotice({
                                  type: 'success',
                                  text: `Order ${order.orderReference} created and awaiting farmer confirmation.`,
                                });
                                setSubTab('ORDERS');
                                setSelectedOrder(order);
                                setOrderInventory(order.inventorySummary ?? null);
                              },
                            })
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>{t.acceptQuotationButton}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Immutable Version & Negotiation History */}
                  {isExpanded && (
                    <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <p className="text-xs font-bold text-slate-800">
                        Immutable Quotation Versions
                      </p>
                      <div className="space-y-2">
                        {(detail.versions ?? []).map((v) => (
                          <div
                            key={v.id}
                            className="rounded-xl border border-slate-200 bg-white p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-mono font-bold text-emerald-900">
                                v{v.versionNumber}
                              </span>{' '}
                              · Proposed by{' '}
                              <span className="font-semibold">
                                {v.proposedByRole} ({v.proposedByDisplayName})
                              </span>{' '}
                              ·{' '}
                              <span className="text-slate-500">
                                {formatDateTime(v.createdAt)}
                              </span>
                              {v.remarks && (
                                <p className="mt-0.5 text-slate-600">{v.remarks}</p>
                              )}
                            </div>
                            <div className="text-right tabular-nums">
                              <span className="font-bold text-slate-900">
                                {formatInr(v.totalValueInr)}
                              </span>
                              <span className="block text-[11px] text-slate-600">
                                {v.offeredQuantity} {getShortMarketplaceUnit(v.unit)} @{' '}
                                {formatInr(v.unitPriceInr)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {(detail.negotiationEvents ?? []).length > 0 && (
                        <>
                          <p className="text-xs font-bold text-slate-800 pt-1">
                            Negotiation Audit Trail
                          </p>
                          <div className="space-y-1.5">
                            {detail.negotiationEvents.map((ev) => (
                              <div
                                key={ev.id}
                                className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 border-l-2 border-emerald-600 pl-2.5 py-0.5"
                              >
                                <span>
                                  <strong className="text-slate-900">
                                    {ev.eventType.replace(/_/g, ' ')}
                                  </strong>{' '}
                                  by {ev.actorDisplayName} ({ev.actorRole})
                                  {ev.commentText ? ` — "${ev.commentText}"` : ''}
                                </span>
                                <span className="text-slate-500">
                                  {formatDateTime(ev.createdAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 3: ORDERS + ORDER DETAIL VIEW
          ==================================================================== */}
      {subTab === 'ORDERS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="md:col-span-5 relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder={t.orderSearchPlaceholder}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={orderStatusFilter}
                onChange={(e) =>
                  setOrderStatusFilter(
                    e.target.value as MarketplaceOrderStatus | 'ALL' | 'ACTIVE'
                  )
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="ALL">All Orders</option>
                <option value="PENDING_FARMER_CONFIRMATION">
                  {t.orderStatusPendingConfirm}
                </option>
                <option value="ACTIVE">Confirmed & Active</option>
                <option value="CONFIRMED">{t.orderStatusConfirmed}</option>
                <option value="PROCESSING">{t.orderStatusProcessing}</option>
                <option value="READY_FOR_PICKUP">
                  {t.orderStatusReadyForPickup}
                </option>
                <option value="DISPATCHED">{t.orderStatusDispatched}</option>
                <option value="DELIVERED">{t.orderStatusDelivered}</option>
                <option value="COMPLETED">{t.orderStatusCompleted}</option>
                <option value="CANCELLED">{t.orderStatusCancelled}</option>
                <option value="REJECTED">{t.orderStatusRejected}</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
              />
            </div>
          </div>

          {selectedOrder ? (
            <div
              data-testid="order-detail-view"
              className="rounded-3xl border border-slate-200 bg-white p-5 space-y-5 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(null);
                      setOrderInventory(null);
                    }}
                    className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 mb-1"
                  >
                    ← Back to Orders
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-lg font-bold text-slate-900">
                      {selectedOrder.orderReference}
                    </h2>
                    <span
                      className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${
                        getOrderStatusMeta(selectedOrder.orderStatus, t).badgeClass
                      }`}
                    >
                      {getOrderStatusMeta(selectedOrder.orderStatus, t).label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {selectedOrder.cropName}
                    {selectedOrder.varietySeedName
                      ? ` · ${selectedOrder.varietySeedName}`
                      : ''}{' '}
                    ({selectedOrder.qualityGrade.replace(/_/g, ' ')})
                  </p>
                  <p className="text-xs text-slate-600">
                    Buyer: {selectedOrder.buyerDisplayName}
                    {selectedOrder.buyerBusinessName
                      ? ` (${selectedOrder.buyerBusinessName})`
                      : ''}{' '}
                    · Farmer: {selectedOrder.farmerDisplayName} (
                    {selectedOrder.farmDisplayAlias})
                  </p>
                </div>

                <div className="text-right">
                  <p className="font-display text-2xl font-bold text-emerald-900 tabular-nums">
                    {formatInr(selectedOrder.totalOrderValueInr)}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {selectedOrder.quantity}{' '}
                    {getShortMarketplaceUnit(selectedOrder.unit)} @{' '}
                    {formatInr(selectedOrder.agreedUnitPriceInr)}{' '}
                    {getShortPriceUnit(selectedOrder.priceBasis)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Created {formatDateTime(selectedOrder.createdAt)}
                  </p>
                </div>
              </div>

              {/* Commercial Terms + Traceability Chain */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                  <p className="font-bold text-slate-900">Commercial Summary</p>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Subtotal</span>
                    <span className="font-semibold tabular-nums">
                      {formatInr(selectedOrder.subtotalInr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Delivery Charges</span>
                    <span className="font-semibold tabular-nums">
                      {formatInr(selectedOrder.deliveryChargesInr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      {selectedOrder.taxOrOtherChargesLabel || 'Other Explicit Charges'}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatInr(selectedOrder.taxOrOtherChargesInr)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-emerald-900">
                    <span>Total Order Value (INR)</span>
                    <span className="tabular-nums">
                      {formatInr(selectedOrder.totalOrderValueInr)}
                    </span>
                  </div>
                  <p className="text-slate-600 pt-1">
                    <strong>Terms:</strong>{' '}
                    {getDeliveryOptionLabel(selectedOrder.deliveryTerms, t)} ·{' '}
                    <strong>Expected:</strong>{' '}
                    {formatShortDate(selectedOrder.expectedFulfilmentDate)}
                  </p>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-950">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    <span>{t.orderTraceabilityHeading}</span>
                  </div>
                  <p className="font-mono text-[11px] text-emerald-900 leading-relaxed">
                    {selectedOrder.traceability.farmPublicDisplayId || 'FARM'} →{' '}
                    {selectedOrder.traceability.plotPublicDisplayId || 'PLOT'} →{' '}
                    {selectedOrder.traceability.harvestPublicDisplayId || 'HARVEST'} →{' '}
                    {selectedOrder.traceability.produceLotPublicDisplayId || 'LOT'} →{' '}
                    {selectedOrder.traceability.listingPublicDisplayId || 'LISTING'} →{' '}
                    {selectedOrder.orderReference}
                  </p>
                  {selectedOrder.reservation && (
                    <p className="text-[11px] text-emerald-900">
                      <strong>Inventory Reservation:</strong>{' '}
                      {selectedOrder.reservation.reservationStatus} (
                      {selectedOrder.reservation.reservedQuantity}{' '}
                      {getShortMarketplaceUnit(selectedOrder.reservation.unit)})
                    </p>
                  )}
                </div>
              </div>

              {/* Live Produce Lot Inventory Reconciliation */}
              {orderInventory && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                  <p className="text-xs font-bold text-slate-900">
                    {t.inventoryBreakdownHeading}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <span className="block text-[11px] text-slate-500">
                        {t.inventoryHarvestedTotal}
                      </span>
                      <span className="font-bold tabular-nums">
                        {fromBaseMilli(
                          orderInventory.listingCapacityBaseMilli,
                          orderInventory.unit
                        )}{' '}
                        {getShortMarketplaceUnit(orderInventory.unit)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2.5">
                      <span className="block text-[11px] text-amber-800">
                        {t.inventoryReserved}
                      </span>
                      <span className="font-bold text-amber-950 tabular-nums">
                        {fromBaseMilli(
                          orderInventory.reservedBaseMilli,
                          orderInventory.unit
                        )}{' '}
                        {getShortMarketplaceUnit(orderInventory.unit)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-sky-50 p-2.5">
                      <span className="block text-[11px] text-sky-800">
                        {t.inventoryConfirmed}
                      </span>
                      <span className="font-bold text-sky-950 tabular-nums">
                        {fromBaseMilli(
                          orderInventory.confirmedBaseMilli,
                          orderInventory.unit
                        )}{' '}
                        {getShortMarketplaceUnit(orderInventory.unit)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2.5">
                      <span className="block text-[11px] text-emerald-800">
                        {t.inventoryFulfilled}
                      </span>
                      <span className="font-bold text-emerald-950 tabular-nums">
                        {fromBaseMilli(
                          orderInventory.fulfilledBaseMilli,
                          orderInventory.unit
                        )}{' '}
                        {getShortMarketplaceUnit(orderInventory.unit)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-emerald-900 p-2.5 text-white">
                      <span className="block text-[11px] text-emerald-200">
                        {t.inventoryAvailableNow}
                      </span>
                      <span className="font-bold tabular-nums">
                        {fromBaseMilli(
                          orderInventory.availableUnreservedBaseMilli,
                          orderInventory.unit
                        )}{' '}
                        {getShortMarketplaceUnit(orderInventory.unit)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Pending Cancellation Requests */}
              {selectedOrder.cancellationRequests.filter(
                (cr) => cr.requestStatus === 'PENDING'
              ).length > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2">
                  <p className="text-xs font-bold text-amber-950">
                    Pending Cancellation Request
                  </p>
                  {selectedOrder.cancellationRequests
                    .filter((cr) => cr.requestStatus === 'PENDING')
                    .map((cr) => (
                      <div
                        key={cr.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950"
                      >
                        <div>
                          Requested by <strong>{cr.requestedByRole}</strong>:{' '}
                          {cr.requestReason}
                        </div>
                        {role === 'FARMER' && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: 'Approve Order Cancellation?',
                                  subtitle: selectedOrder.orderReference,
                                  message:
                                    'Approving will cancel the order and release reserved/confirmed produce inventory back to your listing.',
                                  confirmLabel: t.approveCancelRequestButton,
                                  danger: true,
                                  requireReason: true,
                                  run: async (notes) => {
                                    const updated =
                                      await apiClient.decideOrderCancellationRequest(
                                        session,
                                        selectedOrder.id,
                                        cr.id,
                                        {
                                          decision: 'APPROVE',
                                          decisionNotes:
                                            notes || 'Approved by farmer',
                                        }
                                      );
                                    setSelectedOrder(updated);
                                    setOrderInventory(
                                      updated.inventorySummary ?? null
                                    );
                                    setNotice({
                                      type: 'success',
                                      text: 'Cancellation approved and inventory released.',
                                    });
                                  },
                                })
                              }
                              className="min-h-[40px] rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                            >
                              {t.approveCancelRequestButton}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: 'Reject Cancellation Request?',
                                  subtitle: selectedOrder.orderReference,
                                  message:
                                    'Rejecting keeps the order active in its current fulfillment stage.',
                                  confirmLabel: t.rejectCancelRequestButton,
                                  requireReason: true,
                                  run: async (notes) => {
                                    const updated =
                                      await apiClient.decideOrderCancellationRequest(
                                        session,
                                        selectedOrder.id,
                                        cr.id,
                                        {
                                          decision: 'REJECT',
                                          decisionNotes:
                                            notes || 'Rejected by farmer',
                                        }
                                      );
                                    setSelectedOrder(updated);
                                    setNotice({
                                      type: 'success',
                                      text: 'Cancellation request rejected.',
                                    });
                                  },
                                })
                              }
                              className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                            >
                              {t.rejectCancelRequestButton}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}

              {/* Order Lifecycle Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                {role === 'FARMER' &&
                  selectedOrder.orderStatus === 'PENDING_FARMER_CONFIRMATION' && (
                    <>
                      <button
                        type="button"
                        disabled={!isOnline}
                        data-testid="confirm-order-btn"
                        onClick={() =>
                          setPendingConfirm({
                            title: 'Confirm Produce Order?',
                            subtitle: `${selectedOrder.orderReference} · ${selectedOrder.quantity} ${getShortMarketplaceUnit(selectedOrder.unit)}`,
                            message:
                              'Confirming moves the reserved stock into Confirmed commitment for this buyer.',
                            confirmLabel: t.confirmOrderButton,
                            run: async (notes) => {
                              const updated = await apiClient.confirmOrder(
                                session,
                                selectedOrder.id,
                                { notes }
                              );
                              setSelectedOrder(updated);
                              setOrderInventory(updated.inventorySummary ?? null);
                              setNotice({
                                type: 'success',
                                text: `Order ${updated.orderReference} confirmed.`,
                              });
                            },
                          })
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{t.confirmOrderButton}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!isOnline}
                        data-testid="reject-order-btn"
                        onClick={() =>
                          setPendingConfirm({
                            title: 'Reject Pending Order?',
                            subtitle: selectedOrder.orderReference,
                            message:
                              'Rejecting releases the reserved produce quantity immediately back to your available inventory.',
                            confirmLabel: t.rejectOrderButton,
                            danger: true,
                            requireReason: true,
                            reasonPlaceholder: 'Reason for rejecting order',
                            run: async (reason) => {
                              const updated = await apiClient.rejectOrder(
                                session,
                                selectedOrder.id,
                                { reason: reason || 'Rejected by farmer' }
                              );
                              setSelectedOrder(updated);
                              setOrderInventory(updated.inventorySummary ?? null);
                              setNotice({
                                type: 'success',
                                text: `Order ${updated.orderReference} rejected and inventory released.`,
                              });
                            },
                          })
                        }
                        className="min-h-[44px] rounded-xl border border-rose-300 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        {t.rejectOrderButton}
                      </button>
                    </>
                  )}

                {nextFulfillmentTargets(selectedOrder).map((step) => (
                  <button
                    key={step.target}
                    type="button"
                    disabled={!isOnline}
                    data-testid={`advance-order-${step.target}`}
                    onClick={() =>
                      setPendingConfirm({
                        title: `Move Order to ${step.label}?`,
                        subtitle: selectedOrder.orderReference,
                        message: `Update ${selectedOrder.orderReference} from ${selectedOrder.orderStatus} to ${step.target}.`,
                        confirmLabel: `Mark ${step.label}`,
                        run: async (notes) => {
                          const updated = await apiClient.advanceOrderStatus(
                            session,
                            selectedOrder.id,
                            { targetStatus: step.target, notes }
                          );
                          setSelectedOrder(updated);
                          setOrderInventory(updated.inventorySummary ?? null);
                          setNotice({
                            type: 'success',
                            text: `Order ${updated.orderReference} updated to ${step.label}.`,
                          });
                        },
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    <Truck className="h-4 w-4" />
                    <span>Mark {step.label}</span>
                  </button>
                ))}

                {[
                  'PENDING_FARMER_CONFIRMATION',
                  'CONFIRMED',
                  'PROCESSING',
                  'READY_FOR_PICKUP',
                ].includes(selectedOrder.orderStatus) && (
                  <button
                    type="button"
                    disabled={!isOnline}
                    data-testid="cancel-order-btn"
                    onClick={() =>
                      setPendingConfirm({
                        title:
                          role === 'BUYER'
                            ? 'Request Order Cancellation?'
                            : 'Cancel Order & Release Stock?',
                        subtitle: selectedOrder.orderReference,
                        message:
                          role === 'BUYER' &&
                          selectedOrder.orderStatus !== 'PENDING_FARMER_CONFIRMATION'
                            ? 'Confirmed orders require farmer approval before cancellation. Submit a cancellation request with your reason.'
                            : 'Cancelling this order will release its reserved/confirmed produce inventory once and notify the counterparty.',
                        confirmLabel:
                          role === 'BUYER'
                            ? t.requestOrderCancelButton
                            : t.cancelOrderButton,
                        danger: true,
                        requireReason: true,
                        reasonPlaceholder: 'Enter clear cancellation reason',
                        run: async (reason) => {
                          const updated =
                            await apiClient.requestOrExecuteOrderCancellation(
                              session,
                              selectedOrder.id,
                              { reason: reason || 'Cancellation requested' }
                            );
                          setSelectedOrder(updated);
                          setOrderInventory(updated.inventorySummary ?? null);
                          setNotice({
                            type: 'success',
                            text:
                              updated.orderStatus === 'CANCELLED'
                                ? `Order ${updated.orderReference} cancelled and inventory released.`
                                : `Cancellation request submitted for ${updated.orderReference}.`,
                          });
                        },
                      })
                    }
                    className="min-h-[44px] rounded-xl border border-rose-300 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    {role === 'BUYER'
                      ? t.requestOrderCancelButton
                      : t.cancelOrderButton}
                  </button>
                )}

                {['DISPATCHED', 'DELIVERED', 'COMPLETED'].includes(
                  selectedOrder.orderStatus
                ) && (
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() =>
                      setPendingConfirm({
                        title: 'Open Issue / Dispute?',
                        subtitle: selectedOrder.orderReference,
                        message:
                          'Dispatched or delivered orders cannot be silently cancelled. Record an audited issue or return dispute instead.',
                        confirmLabel: t.raiseDisputeButton,
                        danger: true,
                        requireReason: true,
                        reasonPlaceholder: 'Describe quantity/quality/delivery issue',
                        run: async (reason) => {
                          const updated = await apiClient.raiseOrResolveDispute(
                            session,
                            selectedOrder.id,
                            {
                              reason: reason || 'Delivery issue reported',
                              resolutionAction: 'MARK_DISPUTED',
                            }
                          );
                          setSelectedOrder(updated);
                          setNotice({
                            type: 'success',
                            text: 'Dispute recorded in order audit history.',
                          });
                        },
                      })
                    }
                    className="min-h-[44px] rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950"
                  >
                    {t.raiseDisputeButton}
                  </button>
                )}

                {['COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(
                  selectedOrder.orderStatus
                ) && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.archiveOrderForView(session, selectedOrder.id);
                      setSelectedOrder(null);
                      setNotice({
                        type: 'success',
                        text: `Order ${selectedOrder.orderReference} archived from active view (preserved in ledger).`,
                      });
                      await loadAll();
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>{t.archiveOrderButton}</span>
                  </button>
                )}
              </div>

              {/* Immutable Order Audit History */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <p className="text-xs font-bold text-slate-900">
                  {t.orderAuditTimelineHeading}
                </p>
                <div className="space-y-2">
                  {selectedOrder.history.map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs border-l-2 border-emerald-700 pl-3 py-0.5"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">
                          {h.fromStatus ? `${h.fromStatus} → ` : ''}
                          {h.toStatus}
                        </span>{' '}
                        <span className="text-slate-600">
                          by {h.actorDisplayName} ({h.actorRole})
                        </span>
                        {h.reasonText && (
                          <span className="block text-[11px] text-slate-600">
                            {h.reasonText}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {formatDateTime(h.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              {t.noOrdersEmpty}
            </div>
          ) : (
            <div className="space-y-3" data-testid="commerce-orders-list">
              {orders.map((ord) => {
                const st = getOrderStatusMeta(ord.orderStatus, t);
                return (
                  <article
                    key={ord.id}
                    data-testid={`order-card-${ord.orderReference}`}
                    onClick={() => void openOrderDetail(ord.id)}
                    className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition shadow-2xs flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-800">
                          {ord.orderReference}
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {ord.cropName}
                        {ord.varietySeedName ? ` · ${ord.varietySeedName}` : ''}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {role === 'FARMER'
                          ? `Buyer: ${ord.buyerDisplayName}`
                          : `Farm: ${ord.farmDisplayAlias} (${ord.farmerDisplayName})`}{' '}
                        · {formatShortDate(ord.createdAt)}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-display text-lg font-bold text-emerald-900 tabular-nums">
                        {formatInr(ord.totalOrderValueInr)}
                      </p>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {ord.quantity} {getShortMarketplaceUnit(ord.unit)}
                      </p>
                      <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                        <span>View Details</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quotation / Counteroffer Modal */}
      {composerState && (
        <QuotationComposerModal
          mode={composerState.mode}
          role={role}
          rfq={composerState.rfq}
          quotation={composerState.quotation}
          session={session}
          apiClient={apiClient}
          locale={locale}
          t={t}
          onClose={() => setComposerState(null)}
          onSuccess={(updated) => {
            setComposerState(null);
            setNotice({
              type: 'success',
              text: `Quotation ${updated.quotationCode} (v${updated.currentVersionNumber}) saved.`,
            });
            setSubTab('QUOTATIONS');
            void loadAll();
          }}
        />
      )}

      {/* Reusable Action Confirmation Modal */}
      {pendingConfirm && (
        <ActionConfirmationModal
          title={pendingConfirm.title}
          entityLabel={pendingConfirm.subtitle ?? pendingConfirm.title}
          description={pendingConfirm.message}
          confirmButtonLabel={pendingConfirm.confirmLabel}
          cancelButtonLabel="Cancel"
          tone={pendingConfirm.danger ? 'danger' : 'warning'}
          isSubmitting={confirmBusy}
          errorMessage={confirmError}
          showReasonInput={pendingConfirm.requireReason}
          reasonPlaceholder={pendingConfirm.reasonPlaceholder}
          onCancel={() => {
            if (!confirmBusy) {
              setPendingConfirm(null);
              setConfirmError(null);
            }
          }}
          onConfirm={(reason) => void executeConfirm(reason)}
        />
      )}
    </div>
  );
}
