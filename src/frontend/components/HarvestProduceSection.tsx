import React, { useMemo, useState } from 'react';
import {
  Archive,
  Box,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Package,
  Plus,
  Scale,
  ShieldAlert,
  Warehouse,
  Wheat,
  X,
} from 'lucide-react';
import {
  FarmResponseDto,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import {
  ActivityPhotoAttachmentInputDto,
  CropCycleResponseDto,
} from '../../backend/core-domain/dto/crop-activity.dto';
import {
  AgriculturalUnitType,
  CreateHarvestRequestDto,
  CreateProduceLotRequestDto,
  HarvestEventType,
  HarvestingMethodType,
  HarvestRecordResponseDto,
  ProduceInventoryOverviewDto,
  ProduceLotLifecycleStatus,
  ProduceLotResponseDto,
  ProduceLotSeparationBasis,
  ProduceQualityGrade,
  ProduceStorageType,
  UpdateProduceLotRequestDto,
  UpdateProduceLotStorageRequestDto,
} from '../../backend/core-domain/dto/harvest-produce.dto';
import { PendingOfflineHarvestItem } from '../api/krishisetu-api.client';
import { FarmerTranslations } from '../i18n/farmer-translations';
import { FarmerVoiceInputButton } from './FarmerVoiceAndPwa';
import {
  validateKrishiSetuNumericField,
} from '../../shared/validation/krishisetu-numeric-validation';

const SAMPLE_HARVEST_PHOTO_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

export const ALL_AGRICULTURAL_UNITS: readonly AgriculturalUnitType[] = [
  'KG',
  'QUINTAL',
  'METRIC_TONNE',
  'GRAM',
  'CRATE',
  'PIECE_UNIT',
  'OTHER',
];

export function getUnitLabel(
  unit: AgriculturalUnitType,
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
    case 'PIECE_UNIT':
      return t.unitPiece;
    case 'CRATE':
      return t.unitCrate;
    case 'OTHER':
    default:
      return t.unitOther;
  }
}

export function getShortUnitText(unit: AgriculturalUnitType): string {
  switch (unit) {
    case 'KG':
      return 'kg';
    case 'GRAM':
      return 'g';
    case 'QUINTAL':
      return 'quintals';
    case 'METRIC_TONNE':
      return 'tonnes';
    case 'PIECE_UNIT':
      return 'pieces';
    case 'CRATE':
      return 'crates';
    case 'OTHER':
    default:
      return 'units';
  }
}

export function getQualityGradeLabel(
  grade: ProduceQualityGrade,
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

export function getStorageTypeLabel(
  storageType: ProduceStorageType | null,
  t: FarmerTranslations
): string {
  if (!storageType) return t.storageNoneYet;
  switch (storageType) {
    case 'FARM_STORAGE':
      return t.storageFarmStorage;
    case 'WAREHOUSE':
      return t.storageWarehouse;
    case 'COLD_STORAGE':
      return t.storageColdStorage;
    case 'OTHER':
    default:
      return t.storageOther;
  }
}

export function getLotStatusLabel(
  status: ProduceLotLifecycleStatus,
  t: FarmerTranslations
): string {
  switch (status) {
    case 'STORED':
      return t.lotStatusStored;
    case 'CLOSED':
      return t.lotStatusClosed;
    case 'HARVESTED':
    default:
      return t.lotStatusHarvested;
  }
}

// ============================================================================
// 1. HOME SCREEN: HARVEST & PRODUCE LOTS OVERVIEW SECTION
// ============================================================================
export interface HomeHarvestProduceSectionProps {
  readonly t: FarmerTranslations;
  readonly farms: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly harvests: readonly HarvestRecordResponseDto[];
  readonly produceLots: readonly ProduceLotResponseDto[];
  readonly inventoryOverview: ProduceInventoryOverviewDto | null;
  readonly pendingOfflineHarvests: readonly PendingOfflineHarvestItem[];
  readonly onOpenRecordHarvest: (plotId?: string, cropCycleId?: string) => void;
  readonly onOpenCreateProduceLot: (harvestId?: string) => void;
  readonly onOpenUpdateStorage: (lot: ProduceLotResponseDto) => void;
  readonly onOpenManageProduceScreen: () => void;
  readonly onSyncOfflineHarvests?: () => void;
}

export function HomeHarvestProduceSection(
  props: HomeHarvestProduceSectionProps
) {
  const {
    t,
    plots,
    cropCycles,
    harvests,
    produceLots,
    inventoryOverview,
    pendingOfflineHarvests,
    onOpenRecordHarvest,
    onOpenCreateProduceLot,
    onOpenUpdateStorage,
    onOpenManageProduceScreen,
    onSyncOfflineHarvests,
  } = props;

  const harvestableCrops = useMemo(
    () => cropCycles.filter((c) => c.lifecycleStatus !== 'CANCELLED'),
    [cropCycles]
  );

  const recentHarvests = useMemo(() => harvests.slice(0, 3), [harvests]);
  const recentLots = useMemo(() => produceLots.slice(0, 4), [produceLots]);

  const totalHarvestedKg = inventoryOverview?.totalHarvestedWeightKg ?? 0;
  const allocatedKg = inventoryOverview?.totalAllocatedToLotsWeightKg ?? 0;
  const availableForLotsKg =
    inventoryOverview?.totalAvailableForLotsWeightKg ?? 0;
  const storedKg = inventoryOverview?.totalStoredWeightKg ?? 0;
  const remainingKg =
    inventoryOverview?.totalRemainingActiveLotWeightKg ?? 0;

  return (
    <section
      data-testid="home-harvest-produce-section"
      className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {t.harvestSectionHeading}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {t.harvestSectionSubheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingOfflineHarvests.length > 0 && onSyncOfflineHarvests && (
            <button
              type="button"
              onClick={onSyncOfflineHarvests}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
            >
              <Clock className="h-4 w-4 text-amber-800" />
              <span>
                {t.syncPendingHarvestsButton} ({pendingOfflineHarvests.length})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenManageProduceScreen}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Package className="h-4 w-4 text-emerald-800" />
            <span>{t.manageProduceButton}</span>
          </button>

          <button
            type="button"
            disabled={harvestableCrops.length === 0}
            onClick={() =>
              onOpenRecordHarvest(
                harvestableCrops[0]?.plotId,
                harvestableCrops[0]?.cropCycleId
              )
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <span>{t.recordHarvestButton}</span>
          </button>
        </div>
      </div>

      {/* Simple Inventory Summary Strip */}
      <div
        data-testid="harvest-inventory-summary-strip"
        className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 sm:grid-cols-3 lg:grid-cols-6 tabular-nums"
      >
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.totalHarvestRecordsLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900">
            {harvests.length}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.totalHarvestedProduceLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-950">
            {totalHarvestedKg} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.assignedToLotsLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900">
            {allocatedKg} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.availableForLotsLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-amber-900">
            {availableForLotsKg} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.inStorageProduceLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-sky-900">
            {storedKg} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.remainingProduceLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-900">
            {remainingKg} kg
          </p>
        </div>
      </div>

      {/* Recent Harvests & Produce Lots */}
      {harvests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
          <Wheat className="mx-auto h-7 w-7 text-emerald-800" />
          <h3 className="mt-2 font-display text-base font-bold text-slate-900">
            {t.emptyHarvestsTitle}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
            {t.emptyHarvestsDescription}
          </p>
          {harvestableCrops.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenRecordHarvest(
                  harvestableCrops[0]?.plotId,
                  harvestableCrops[0]?.cropCycleId
                )
              }
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <span>{t.recordHarvestButton}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Recent Harvest Records */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700">
                {t.totalHarvestRecordsLabel} ({harvests.length})
              </h3>
              <button
                type="button"
                onClick={onOpenManageProduceScreen}
                className="text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0"
              >
                {t.viewHarvestHistoryButton}
              </button>
            </div>
            {recentHarvests.map((hrv) => {
              const plot = plots.find((p) => p.plotId === hrv.plotId);
              return (
                <div
                  key={hrv.harvestId}
                  data-testid={`harvest-card-${hrv.harvestId}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-emerald-900">
                        {plot?.plotName ?? 'Plot'} · {hrv.publicDisplayId}
                      </p>
                      <h4 className="mt-0.5 font-display text-base font-bold text-slate-900">
                        {hrv.cropName}
                        {hrv.varietyOrSeedName
                          ? ` (${hrv.varietyOrSeedName})`
                          : ''}
                      </h4>
                    </div>
                    <span className="font-display text-base font-bold text-slate-900 tabular-nums">
                      {hrv.quantity} {getShortUnitText(hrv.unit)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                    <span>{hrv.harvestDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{hrv.farmerFriendlyHarvestTypeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.availableForLotsLabel}:{' '}
                      <strong className="text-slate-900">
                        {hrv.reconciliation.availableForLotQuantity}{' '}
                        {getShortUnitText(hrv.unit)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-xs text-slate-500">
                      {hrv.reconciliation.lotCount} Produce Lots
                    </span>
                    <button
                      type="button"
                      disabled={hrv.reconciliation.availableForLotQuantity <= 0}
                      onClick={() => onOpenCreateProduceLot(hrv.harvestId)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      <span>{t.createProduceLotButton}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Recent Produce Lots */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700">
                {t.manageProduceButton} ({produceLots.length})
              </h3>
              <button
                type="button"
                onClick={onOpenManageProduceScreen}
                className="text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0"
              >
                {t.viewDetails}
              </button>
            </div>
            {recentLots.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center">
                <Package className="mx-auto h-6 w-6 text-slate-500" />
                <p className="mt-1.5 text-xs font-semibold text-slate-800">
                  {t.emptyProduceLotsTitle}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {t.emptyProduceLotsDescription}
                </p>
              </div>
            ) : (
              recentLots.map((lot) => (
                <div
                  key={lot.lotId}
                  data-testid={`produce-lot-card-${lot.lotId}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 tabular-nums">
                        {lot.publicDisplayId} · {lot.harvestDate}
                      </p>
                      <h4 className="mt-0.5 font-display text-base font-bold text-slate-900">
                        {lot.cropName} — {lot.quantity}{' '}
                        {getShortUnitText(lot.unit)}
                      </h4>
                    </div>
                    <span className="text-xs font-semibold text-emerald-900">
                      {getLotStatusLabel(lot.lotStatus, t)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span>{getQualityGradeLabel(lot.qualityGrade, t)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getStorageTypeLabel(lot.storageType, t)}</span>
                    {lot.storageLocationName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{lot.storageLocationName}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <span className="text-[11px] text-slate-500">
                      {t.selfDeclaredQualityDisclaimer}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenUpdateStorage(lot)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Warehouse className="h-3.5 w-3.5 text-slate-600" />
                      <span>{t.updateStorageButton}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 2. PLOT DETAILS: COMPACT HARVEST & PRODUCE LOT STRIP INSIDE PLOT CARD
// ============================================================================
export interface PlotHarvestSummaryStripProps {
  readonly t: FarmerTranslations;
  readonly plot: PlotResponseDto;
  readonly plotCropCycles: readonly CropCycleResponseDto[];
  readonly plotHarvests: readonly HarvestRecordResponseDto[];
  readonly plotProduceLots: readonly ProduceLotResponseDto[];
  readonly onRecordHarvestForPlot: (
    plotId: string,
    cropCycleId: string
  ) => void;
  readonly onCreateProduceLotForHarvest: (harvestId: string) => void;
  readonly onOpenManageProduceForPlot: (plotId: string) => void;
}

export function PlotHarvestSummaryStrip(props: PlotHarvestSummaryStripProps) {
  const {
    t,
    plot,
    plotCropCycles,
    plotHarvests,
    plotProduceLots,
    onRecordHarvestForPlot,
    onCreateProduceLotForHarvest,
    onOpenManageProduceForPlot,
  } = props;

  const activeOrLatestCrop = useMemo(
    () =>
      plotCropCycles.find((c) => c.lifecycleStatus === 'ACTIVE') ??
      plotCropCycles.find((c) => c.lifecycleStatus === 'COMPLETED') ??
      null,
    [plotCropCycles]
  );

  if (!activeOrLatestCrop && plotHarvests.length === 0) {
    return null;
  }

  const harvestWithAvailableProduce = plotHarvests.find(
    (h) => h.reconciliation.availableForLotQuantity > 0
  );

  return (
    <div
      data-testid={`plot-harvest-strip-${plot.plotId}`}
      className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-800">
          <Wheat className="h-4 w-4 text-amber-800 shrink-0" />
          <span className="font-semibold">
            {t.harvestSectionHeading}: {plotHarvests.length}{' '}
            {t.totalHarvestRecordsLabel} · {plotProduceLots.length} Lots
          </span>
        </div>

        {plotHarvests.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenManageProduceForPlot(plot.plotId)}
            className="text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0"
          >
            {t.viewHarvestHistoryButton}
          </button>
        )}
      </div>

      {plotHarvests.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
          <span>
            {plotHarvests[0].cropName}: {plotHarvests[0].quantity}{' '}
            {getShortUnitText(plotHarvests[0].unit)} ({plotHarvests[0].harvestDate})
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t.availableForLotsLabel}:{' '}
            <strong className="text-slate-900">
              {plotHarvests[0].reconciliation.availableForLotQuantity}{' '}
              {getShortUnitText(plotHarvests[0].unit)}
            </strong>
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {activeOrLatestCrop && (
          <button
            type="button"
            onClick={() =>
              onRecordHarvestForPlot(plot.plotId, activeOrLatestCrop.cropCycleId)
            }
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 whitespace-nowrap shrink-0"
          >
            <span>{t.recordHarvestButton}</span>
          </button>
        )}

        {harvestWithAvailableProduce && (
          <button
            type="button"
            onClick={() =>
              onCreateProduceLotForHarvest(harvestWithAvailableProduce.harvestId)
            }
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-50 whitespace-nowrap shrink-0"
          >
            <span>{t.createProduceLotButton}</span>
          </button>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. DEDICATED PRODUCE LOTS & HARVEST INVENTORY SCREEN
// ============================================================================
export interface ProduceLotsManagementScreenProps {
  readonly t: FarmerTranslations;
  readonly farms: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly harvests: readonly HarvestRecordResponseDto[];
  readonly produceLots: readonly ProduceLotResponseDto[];
  readonly inventoryOverview: ProduceInventoryOverviewDto | null;
  readonly onBackToHome: () => void;
  readonly onOpenRecordHarvest: (plotId?: string, cropCycleId?: string) => void;
  readonly onOpenEditHarvest: (harvest: HarvestRecordResponseDto) => void;
  readonly onOpenCreateProduceLot: (harvestId?: string) => void;
  readonly onOpenEditProduceLot: (lot: ProduceLotResponseDto) => void;
  readonly onOpenUpdateStorage: (lot: ProduceLotResponseDto) => void;
  readonly onCloseProduceLot?: (lot: ProduceLotResponseDto) => void;
  readonly onListProduceLotForSale?: (lot: ProduceLotResponseDto) => void;
}

export function ProduceLotsManagementScreen(
  props: ProduceLotsManagementScreenProps
) {
  const {
    t,
    farms,
    plots,
    cropCycles,
    harvests,
    produceLots,
    inventoryOverview,
    onBackToHome,
    onOpenRecordHarvest,
    onOpenEditHarvest,
    onOpenCreateProduceLot,
    onOpenEditProduceLot,
    onOpenUpdateStorage,
    onCloseProduceLot,
    onListProduceLotForSale,
  } = props;

  const [statusFilter, setStatusFilter] = useState<
    'ALL' | ProduceLotLifecycleStatus
  >('ALL');
  const [selectedPlotFilter, setSelectedPlotFilter] = useState<string>('ALL');

  const filteredHarvests = useMemo(() => {
    if (selectedPlotFilter === 'ALL') return harvests;
    return harvests.filter((h) => h.plotId === selectedPlotFilter);
  }, [harvests, selectedPlotFilter]);

  const filteredLots = useMemo(() => {
    return produceLots.filter((lot) => {
      if (selectedPlotFilter !== 'ALL' && lot.plotId !== selectedPlotFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && lot.lotStatus !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [produceLots, selectedPlotFilter, statusFilter]);

  const harvestableCrops = useMemo(
    () => cropCycles.filter((c) => c.lifecycleStatus !== 'CANCELLED'),
    [cropCycles]
  );

  return (
    <div
      data-testid="produce-lots-management-screen"
      className="space-y-6 pb-12"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0"
          >
            <span>← {t.backToHome}</span>
          </button>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
            {t.produceLotsScreenHeading}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t.produceLotsScreenSubheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {harvests.some(
            (h) => h.reconciliation.availableForLotQuantity > 0
          ) && (
            <button
              type="button"
              onClick={() => onOpenCreateProduceLot()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 whitespace-nowrap shrink-0"
            >
              <span>{t.createProduceLotButton}</span>
            </button>
          )}

          <button
            type="button"
            disabled={harvestableCrops.length === 0}
            onClick={() =>
              onOpenRecordHarvest(
                harvestableCrops[0]?.plotId,
                harvestableCrops[0]?.cropCycleId
              )
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <span>{t.recordHarvestButton}</span>
          </button>
        </div>
      </div>

      {/* Inventory Summary Cards */}
      <div className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-5 tabular-nums">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.totalHarvestedProduceLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900">
            {inventoryOverview?.totalHarvestedWeightKg ?? 0} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.assignedToLotsLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900">
            {inventoryOverview?.totalAllocatedToLotsWeightKg ?? 0} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.availableForLotsLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-amber-900">
            {inventoryOverview?.totalAvailableForLotsWeightKg ?? 0} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.inStorageProduceLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-sky-900">
            {inventoryOverview?.totalStoredWeightKg ?? 0} kg
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.remainingProduceLabel}
          </p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-900">
            {inventoryOverview?.totalRemainingActiveLotWeightKg ?? 0} kg
          </p>
        </div>
      </div>

      {/* Interactive Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
          {(
            [
              { key: 'ALL', label: 'All Lots' },
              { key: 'HARVESTED', label: t.lotStatusHarvested },
              { key: 'STORED', label: t.lotStatusStored },
              { key: 'CLOSED', label: t.lotStatusClosed },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="filter-produce-by-plot"
            className="text-xs font-semibold text-slate-700"
          >
            {t.selectPlotLabel}:
          </label>
          <select
            id="filter-produce-by-plot"
            value={selectedPlotFilter}
            onChange={(e) => setSelectedPlotFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
          >
            <option value="ALL">All Plots ({plots.length})</option>
            {plots.map((p) => (
              <option key={p.plotId} value={p.plotId}>
                {p.plotName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Produce Lots Grid */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-slate-900">
          {t.manageProduceButton} ({filteredLots.length})
        </h2>

        {filteredLots.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center">
            <Package className="mx-auto h-8 w-8 text-slate-400" />
            <h3 className="mt-2 font-display text-base font-bold text-slate-900">
              {t.emptyProduceLotsTitle}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
              {t.emptyProduceLotsDescription}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredLots.map((lot) => {
              const plot = plots.find((p) => p.plotId === lot.plotId);
              const farm = farms.find((f) => f.farmId === lot.farmId);
              const parentHarvest = harvests.find(
                (h) => h.harvestId === lot.harvestId
              );

              return (
                <div
                  key={lot.lotId}
                  data-testid={`screen-produce-lot-${lot.lotId}`}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-emerald-900 tabular-nums">
                          {lot.publicDisplayId} · {plot?.plotName ?? 'Plot'}
                          {farm ? ` · ${farm.farmName}` : ''}
                        </p>
                        <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                          {lot.cropName}
                          {lot.varietyOrSeedName
                            ? ` (${lot.varietyOrSeedName})`
                            : ''}
                        </h3>
                      </div>
                      <div className="text-right tabular-nums">
                        <p className="font-display text-lg font-bold text-slate-900">
                          {lot.quantity} {getShortUnitText(lot.unit)}
                        </p>
                        <p className="text-xs font-semibold text-emerald-900">
                          {getLotStatusLabel(lot.lotStatus, t)}
                        </p>
                      </div>
                    </div>

                    {/* Unboxed Metadata */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                      <span>
                        {t.harvestDateLabel}: {lot.harvestDate}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{getQualityGradeLabel(lot.qualityGrade, t)}</span>
                      {parentHarvest && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Harvest: {parentHarvest.publicDisplayId}</span>
                        </>
                      )}
                    </div>

                    <p className="text-[11px] font-medium text-amber-900">
                      {t.selfDeclaredQualityDisclaimer}
                    </p>

                    {/* Storage Summary Box */}
                    <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                      <div className="flex items-center gap-2 font-semibold text-slate-900">
                        <Warehouse className="h-4 w-4 text-sky-800 shrink-0" />
                        <span>{getStorageTypeLabel(lot.storageType, t)}</span>
                      </div>
                      {(lot.storageLocationName ||
                        lot.packagingType ||
                        lot.bagOrCrateCount !== null) && (
                        <div className="flex flex-wrap items-center gap-2 text-slate-600 tabular-nums">
                          {lot.storageLocationName && (
                            <span>{lot.storageLocationName}</span>
                          )}
                          {lot.packagingType && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{lot.packagingType}</span>
                            </>
                          )}
                          {lot.bagOrCrateCount !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {lot.bagOrCrateCount} {t.bagOrCrateCountLabel}
                              </span>
                            </>
                          )}
                        </div>
                      )}
                      {lot.qualityNotes && (
                        <p className="text-slate-600">{lot.qualityNotes}</p>
                      )}
                    </div>

                    {lot.photos.length > 0 && (
                      <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-900">
                        <Camera className="h-3.5 w-3.5" />
                        <span>
                          {t.photoAttachedBadge} ({lot.photos.length})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => onOpenUpdateStorage(lot)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                    >
                      <Warehouse className="h-3.5 w-3.5" />
                      <span>{t.updateStorageButton}</span>
                    </button>

                    {onListProduceLotForSale &&
                      (lot.lotStatus === 'HARVESTED' ||
                        lot.lotStatus === 'STORED') && (
                        <button
                          type="button"
                          onClick={() => onListProduceLotForSale(lot)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                        >
                          <Package className="h-3.5 w-3.5" />
                          <span>{t.listForSaleButton}</span>
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => onOpenEditProduceLot(lot)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t.editDetails}</span>
                    </button>

                    {onCloseProduceLot && lot.lotStatus !== 'CLOSED' && (
                      <button
                        type="button"
                        data-testid={`close-produce-lot-btn-${lot.lotId}`}
                        onClick={() => onCloseProduceLot(lot)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
                      >
                        <span>Close Lot</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Harvest Records List with Quantity Reconciliation */}
      <section className="space-y-4 pt-4">
        <h2 className="font-display text-lg font-bold text-slate-900">
          {t.viewHarvestHistoryButton} ({filteredHarvests.length})
        </h2>

        {filteredHarvests.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-600">
            {t.emptyHarvestsTitle}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredHarvests.map((hrv) => {
              const plot = plots.find((p) => p.plotId === hrv.plotId);
              return (
                <div
                  key={hrv.harvestId}
                  data-testid={`screen-harvest-record-${hrv.harvestId}`}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-emerald-900 tabular-nums">
                        {hrv.publicDisplayId} · {plot?.plotName ?? 'Plot'}
                      </p>
                      <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
                        {hrv.cropName}
                        {hrv.varietyOrSeedName
                          ? ` (${hrv.varietyOrSeedName})`
                          : ''}
                      </h3>
                    </div>
                    <span className="font-display text-base font-bold text-slate-900 tabular-nums">
                      {hrv.quantity} {getShortUnitText(hrv.unit)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                    <span>{hrv.harvestDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{hrv.farmerFriendlyHarvestTypeLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {getQualityGradeLabel(hrv.estimatedQualityGrade, t)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">{hrv.harvestNotes}</p>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs tabular-nums">
                    <div>
                      <p className="text-slate-500">
                        {t.totalHarvestedProduceLabel}
                      </p>
                      <p className="font-bold text-slate-900">
                        {hrv.reconciliation.totalHarvestedQuantity}{' '}
                        {getShortUnitText(hrv.unit)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">{t.assignedToLotsLabel}</p>
                      <p className="font-bold text-slate-900">
                        {hrv.reconciliation.allocatedToLotsQuantity}{' '}
                        {getShortUnitText(hrv.unit)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">
                        {t.availableForLotsLabel}
                      </p>
                      <p className="font-bold text-emerald-900">
                        {hrv.reconciliation.availableForLotQuantity}{' '}
                        {getShortUnitText(hrv.unit)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenEditHarvest(hrv)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t.editDetails}</span>
                    </button>

                    <button
                      type="button"
                      disabled={hrv.reconciliation.availableForLotQuantity <= 0}
                      onClick={() => onOpenCreateProduceLot(hrv.harvestId)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <span>{t.createProduceLotButton}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// 4. GUIDED RECORD HARVEST MODAL (6-STEP FARMER WORKFLOW)
// ============================================================================
export interface RecordHarvestModalProps {
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly initialPlotId?: string | null;
  readonly initialCropCycleId?: string | null;
  readonly editingHarvest?: HarvestRecordResponseDto | null;
  readonly onSubmit: (
    dto: CreateHarvestRequestDto
  ) => Promise<HarvestRecordResponseDto | null>;
  readonly onOfferCreateProduceLot: (harvestId: string) => void;
  readonly onCancel: () => void;
}

export function RecordHarvestModal(props: RecordHarvestModalProps) {
  const {
    t,
    isSubmitting,
    plots,
    cropCycles,
    initialPlotId,
    initialCropCycleId,
    editingHarvest,
    onSubmit,
    onOfferCreateProduceLot,
    onCancel,
  } = props;

  const harvestableCycles = useMemo(
    () => cropCycles.filter((c) => c.lifecycleStatus !== 'CANCELLED'),
    [cropCycles]
  );

  const defaultCycle = useMemo(() => {
    if (editingHarvest) {
      return (
        harvestableCycles.find(
          (c) => c.cropCycleId === editingHarvest.cropCycleId
        ) ?? harvestableCycles[0]
      );
    }
    if (initialCropCycleId) {
      const found = harvestableCycles.find(
        (c) => c.cropCycleId === initialCropCycleId
      );
      if (found) return found;
    }
    if (initialPlotId) {
      const byPlot = harvestableCycles.find((c) => c.plotId === initialPlotId);
      if (byPlot) return byPlot;
    }
    return harvestableCycles[0];
  }, [
    editingHarvest,
    harvestableCycles,
    initialCropCycleId,
    initialPlotId,
  ]);

  const [selectedCropCycleId, setSelectedCropCycleId] = useState<string>(
    defaultCycle?.cropCycleId ?? ''
  );
  const [harvestDate, setHarvestDate] = useState<string>(
    editingHarvest?.harvestDate ?? new Date().toISOString().slice(0, 10)
  );
  const [harvestType, setHarvestType] = useState<HarvestEventType>(
    editingHarvest?.harvestType ?? 'MAIN_HARVEST'
  );
  const [quantityInput, setQuantityInput] = useState<string>(
    editingHarvest ? String(editingHarvest.quantity) : '120'
  );
  const [unit, setUnit] = useState<AgriculturalUnitType>(
    editingHarvest?.unit ?? 'QUINTAL'
  );
  const [harvestNotes, setHarvestNotes] = useState<string>(
    editingHarvest?.harvestNotes ?? ''
  );

  // Progressive disclosure optional fields
  const [showOptionalDetails, setShowOptionalDetails] =
    useState<boolean>(false);
  const [estimatedQualityGrade, setEstimatedQualityGrade] =
    useState<ProduceQualityGrade>(
      editingHarvest?.estimatedQualityGrade ?? 'GRADE_A'
    );
  const [harvestingMethod, setHarvestingMethod] =
    useState<HarvestingMethodType>(
      editingHarvest?.harvestingMethod ?? 'MANUAL_HAND'
    );
  const [labourCountInput, setLabourCountInput] = useState<string>(
    editingHarvest?.labourCount !== null &&
      editingHarvest?.labourCount !== undefined
      ? String(editingHarvest.labourCount)
      : ''
  );
  const [harvestCostInput, setHarvestCostInput] = useState<string>(
    editingHarvest?.harvestCostInr !== null &&
      editingHarvest?.harvestCostInr !== undefined
      ? String(editingHarvest.harvestCostInr)
      : ''
  );
  const [attachSamplePhoto, setAttachSamplePhoto] = useState<boolean>(false);

  const [validationError, setValidationError] = useState<string | null>(null);

  // Step 6: Post-save prompt to create produce lot immediately
  const [savedHarvestForNextStep, setSavedHarvestForNextStep] =
    useState<HarvestRecordResponseDto | null>(null);

  const selectedCycle = useMemo(
    () =>
      harvestableCycles.find((c) => c.cropCycleId === selectedCropCycleId) ??
      defaultCycle,
    [harvestableCycles, selectedCropCycleId, defaultCycle]
  );

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCycle) return;
    setValidationError(null);

    const qtyCheck = validateKrishiSetuNumericField(
      'HARVEST_QUANTITY',
      quantityInput
    );
    if (!qtyCheck.isValid || qtyCheck.value === null) {
      setValidationError(
        qtyCheck.errorMessage ?? 'Please enter a valid positive harvest quantity.'
      );
      return;
    }

    let labourCount: number | null = null;
    if (labourCountInput.trim() !== '') {
      const labCheck = validateKrishiSetuNumericField(
        'LABOUR_WORKER_COUNT',
        labourCountInput
      );
      if (!labCheck.isValid || labCheck.value === null) {
        setValidationError(
          labCheck.errorMessage ??
            'Please enter a valid whole number of farm workers between 1 and 1000.'
        );
        return;
      }
      labourCount = labCheck.value;
    }

    let harvestCostInr: number | null = null;
    if (harvestCostInput.trim() !== '') {
      const costCheck = validateKrishiSetuNumericField(
        'COST_INR',
        harvestCostInput
      );
      if (!costCheck.isValid || costCheck.value === null) {
        setValidationError(
          costCheck.errorMessage ??
            'Please enter a valid harvest cost in INR (₹0 to ₹1,00,00,000).'
        );
        return;
      }
      harvestCostInr = costCheck.value;
    }

    const photos: ActivityPhotoAttachmentInputDto[] = attachSamplePhoto
      ? [
          {
            fileName: `harvest_${selectedCycle.cropName.toLowerCase().replace(/[^a-z0-9]/g, '_')}.png`,
            mimeType: 'image/png',
            base64Content: SAMPLE_HARVEST_PHOTO_PNG_BASE64,
            caption: `${selectedCycle.cropName} harvest photo`,
          },
        ]
      : [];

    const result = await onSubmit({
      farmId: selectedCycle.farmId,
      plotId: selectedCycle.plotId,
      cropCycleId: selectedCycle.cropCycleId,
      cropName: selectedCycle.cropName,
      varietyOrSeedName: selectedCycle.varietyOrSeedName,
      harvestDate,
      harvestType,
      quantity: qtyCheck.value,
      unit,
      estimatedQualityGrade,
      harvestingMethod,
      labourCount,
      harvestCostInr,
      harvestNotes:
        harvestNotes.trim() || `${selectedCycle.cropName} harvest recorded`,
      photos,
    });

    if (result && !editingHarvest) {
      setSavedHarvestForNextStep(result);
    }
  };

  return (
    <div
      data-testid="record-harvest-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            {editingHarvest
              ? t.editHarvestModalTitle
              : t.recordHarvestModalTitle}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.cancelButton}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {savedHarvestForNextStep ? (
          /* Step 6: Immediate offer to Create Produce Lot */
          <div
            data-testid="harvest-saved-next-step-offer"
            className="mt-6 space-y-5 text-center"
          >
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" />
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                {t.harvestSavedNextStepTitle}
              </h3>
              <p className="mt-1 text-sm font-semibold text-emerald-900 tabular-nums">
                {savedHarvestForNextStep.cropName} —{' '}
                {savedHarvestForNextStep.quantity}{' '}
                {getShortUnitText(savedHarvestForNextStep.unit)} (
                {savedHarvestForNextStep.publicDisplayId})
              </p>
              <p className="mx-auto mt-2 max-w-md text-xs text-slate-600">
                {t.harvestSavedNextStepDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {t.doneForNowButton}
              </button>
              <button
                type="button"
                onClick={() =>
                  onOfferCreateProduceLot(savedHarvestForNextStep.harvestId)
                }
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
              >
                {t.createProduceLotNowButton}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
            {validationError && (
              <div
                role="alert"
                data-testid="harvest-form-validation-error"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
              >
                {validationError}
              </div>
            )}

            {/* Step 1: Select Plot & Crop Cycle */}
            <div>
              <label
                htmlFor="harvest-crop-cycle-select"
                className="block text-xs font-semibold text-slate-800"
              >
                1. {t.selectCropCycleLabel} *
              </label>
              <select
                id="harvest-crop-cycle-select"
                required
                disabled={Boolean(editingHarvest)}
                value={selectedCropCycleId}
                onChange={(e) => setSelectedCropCycleId(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {harvestableCycles.map((c) => {
                  const plot = plots.find((p) => p.plotId === c.plotId);
                  return (
                    <option key={c.cropCycleId} value={c.cropCycleId}>
                      {c.cropName}
                      {c.varietyOrSeedName ? ` (${c.varietyOrSeedName})` : ''} —{' '}
                      {plot?.plotName ?? 'Plot'}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Step 2: Harvest Date & Harvest Type */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="harvest-date-input"
                  className="block text-xs font-semibold text-slate-800"
                >
                  2. {t.harvestDateLabel} *
                </label>
                <input
                  id="harvest-date-input"
                  type="date"
                  required
                  value={harvestDate}
                  onChange={(e) => setHarvestDate(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="harvest-type-select"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.harvestTypeLabel}
                </label>
                <select
                  id="harvest-type-select"
                  value={harvestType}
                  onChange={(e) =>
                    setHarvestType(e.target.value as HarvestEventType)
                  }
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                >
                  <option value="MAIN_HARVEST">{t.harvestTypeMain}</option>
                  <option value="PARTIAL_HARVEST">{t.harvestTypePartial}</option>
                  <option value="SUBSEQUENT_HARVEST">
                    {t.harvestTypeSubsequent}
                  </option>
                </select>
              </div>
            </div>

            {/* Step 3: Harvested Quantity & Unit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="harvest-quantity-input"
                  className="block text-xs font-semibold text-slate-800"
                >
                  3. {t.harvestQuantityLabel} *
                </label>
                <input
                  id="harvest-quantity-input"
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="1000000"
                  required
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="harvest-unit-select"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.unitLabel} *
                </label>
                <select
                  id="harvest-unit-select"
                  value={unit}
                  onChange={(e) =>
                    setUnit(e.target.value as AgriculturalUnitType)
                  }
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                >
                  {ALL_AGRICULTURAL_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {getUnitLabel(u, t)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Step 4: Harvest Notes & Optional Quality / Labour Details */}
            <div>
              <label
                htmlFor="harvest-notes-input"
                className="block text-xs font-semibold text-slate-800"
              >
                4. {t.harvestNotesLabel} *
              </label>
              <input
                id="harvest-notes-input"
                type="text"
                required
                placeholder={t.harvestNotesPlaceholder}
                value={harvestNotes}
                onChange={(e) => setHarvestNotes(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
              <FarmerVoiceInputButton
                t={t}
                locale="mr"
                fieldContext="HARVEST_NOTES"
                currentValue={harvestNotes}
                onConfirmInsert={(text) => setHarvestNotes(text)}
                testIdPrefix="voice-harvest-notes"
              />
            </div>

            {/* Progressive Disclosure Toggle for Optional Quality, Labour, Cost & Photo */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <button
                type="button"
                onClick={() => setShowOptionalDetails((prev) => !prev)}
                className="flex w-full min-h-[40px] items-center justify-between text-left text-xs font-semibold text-slate-800"
              >
                <span>
                  {t.qualityGradeLabel}, {t.labourCountLabel} &amp;{' '}
                  {t.attachPhotoLabel} ({t.optionalTag})
                </span>
                {showOptionalDetails ? (
                  <ChevronUp className="h-4 w-4 text-slate-600" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-600" />
                )}
              </button>

              {showOptionalDetails && (
                <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="harvest-quality-grade-select"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t.qualityGradeLabel}
                      </label>
                      <select
                        id="harvest-quality-grade-select"
                        value={estimatedQualityGrade}
                        onChange={(e) =>
                          setEstimatedQualityGrade(
                            e.target.value as ProduceQualityGrade
                          )
                        }
                        className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      >
                        <option value="GRADE_A">{t.gradeAOption}</option>
                        <option value="GRADE_B">{t.gradeBOption}</option>
                        <option value="GRADE_C">{t.gradeCOption}</option>
                        <option value="OTHER">{t.gradeOtherOption}</option>
                        <option value="NOT_GRADED">
                          {t.gradeNotGradedOption}
                        </option>
                      </select>
                      <p className="mt-1 text-[11px] text-amber-900">
                        {t.selfDeclaredQualityDisclaimer}
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="harvest-method-select"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t.harvestMethodLabel}
                      </label>
                      <select
                        id="harvest-method-select"
                        value={harvestingMethod}
                        onChange={(e) =>
                          setHarvestingMethod(
                            e.target.value as HarvestingMethodType
                          )
                        }
                        className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      >
                        <option value="MANUAL_HAND">
                          {t.harvestMethodManual}
                        </option>
                        <option value="MECHANIZED_HARVESTER">
                          {t.harvestMethodMechanized}
                        </option>
                        <option value="COMBINED">
                          {t.harvestMethodCombined}
                        </option>
                        <option value="OTHER">{t.harvestMethodOther}</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="harvest-labour-input"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t.labourCountLabel}
                      </label>
                      <input
                        id="harvest-labour-input"
                        type="number"
                        min="1"
                        max="1000"
                        step="1"
                        value={labourCountInput}
                        onChange={(e) => setLabourCountInput(e.target.value)}
                        className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="harvest-cost-input"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {t.costInrLabel}
                      </label>
                      <input
                        id="harvest-cost-input"
                        type="number"
                        min="0"
                        max="10000000"
                        step="0.01"
                        value={harvestCostInput}
                        onChange={(e) => setHarvestCostInput(e.target.value)}
                        className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums"
                      />
                    </div>
                  </div>

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={attachSamplePhoto}
                      onChange={(e) => setAttachSamplePhoto(e.target.checked)}
                      className="h-4 w-4 rounded text-emerald-800"
                    />
                    <Camera className="h-4 w-4 text-emerald-800" />
                    <span>{t.attachPhotoLabel}</span>
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {t.cancelButton}
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedCycle}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSubmitting ? t.savingLabel : t.saveHarvestButton}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 5. CREATE OR EDIT PRODUCE LOT MODAL (QUANTITY RECONCILIATION, QUALITY & STORAGE)
// ============================================================================
export interface CreateOrEditProduceLotModalProps {
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly harvests: readonly HarvestRecordResponseDto[];
  readonly initialHarvestId?: string | null;
  readonly editingLot?: ProduceLotResponseDto | null;
  readonly onSubmitCreate: (
    dto: CreateProduceLotRequestDto
  ) => Promise<void>;
  readonly onSubmitUpdate: (
    lotId: string,
    dto: UpdateProduceLotRequestDto
  ) => Promise<void>;
  readonly onCancel: () => void;
}

export function CreateOrEditProduceLotModal(
  props: CreateOrEditProduceLotModalProps
) {
  const {
    t,
    isSubmitting,
    harvests,
    initialHarvestId,
    editingLot,
    onSubmitCreate,
    onSubmitUpdate,
    onCancel,
  } = props;

  const defaultHarvest = useMemo(() => {
    if (editingLot) {
      return (
        harvests.find((h) => h.harvestId === editingLot.harvestId) ??
        harvests[0]
      );
    }
    if (initialHarvestId) {
      const found = harvests.find((h) => h.harvestId === initialHarvestId);
      if (found) return found;
    }
    return (
      harvests.find((h) => h.reconciliation.availableForLotQuantity > 0) ??
      harvests[0]
    );
  }, [editingLot, harvests, initialHarvestId]);

  const [selectedHarvestId, setSelectedHarvestId] = useState<string>(
    defaultHarvest?.harvestId ?? ''
  );

  const selectedHarvest = useMemo(
    () =>
      harvests.find((h) => h.harvestId === selectedHarvestId) ?? defaultHarvest,
    [harvests, selectedHarvestId, defaultHarvest]
  );

  const [quantityInput, setQuantityInput] = useState<string>(() => {
    if (editingLot) return String(editingLot.quantity);
    if (defaultHarvest) {
      return String(defaultHarvest.reconciliation.availableForLotQuantity);
    }
    return '50';
  });

  const [unit, setUnit] = useState<AgriculturalUnitType>(
    editingLot?.unit ?? defaultHarvest?.unit ?? 'QUINTAL'
  );
  const [separationBasis, setSeparationBasis] =
    useState<ProduceLotSeparationBasis>(
      editingLot?.separationBasis ?? 'QUALITY'
    );
  const [qualityGrade, setQualityGrade] = useState<ProduceQualityGrade>(
    editingLot?.qualityGrade ??
      defaultHarvest?.estimatedQualityGrade ??
      'GRADE_A'
  );
  const [qualityNotes, setQualityNotes] = useState<string>(
    editingLot?.qualityNotes ?? ''
  );
  const [visualObservations, setVisualObservations] = useState<string>(
    editingLot?.visualQualityObservations ?? ''
  );
  const [storageType, setStorageType] = useState<ProduceStorageType | ''>(
    editingLot?.storageType ?? ''
  );
  const [storageLocationName, setStorageLocationName] = useState<string>(
    editingLot?.storageLocationName ?? ''
  );
  const [packagingType, setPackagingType] = useState<string>(
    editingLot?.packagingType ?? ''
  );
  const [bagCountInput, setBagCountInput] = useState<string>(
    editingLot?.bagOrCrateCount !== null &&
      editingLot?.bagOrCrateCount !== undefined
      ? String(editingLot.bagOrCrateCount)
      : ''
  );
  const [lotStatus, setLotStatus] = useState<
    'HARVESTED' | 'STORED' | 'CLOSED'
  >(
    editingLot?.lotStatus === 'STORED' || editingLot?.lotStatus === 'CLOSED'
      ? editingLot.lotStatus
      : 'HARVESTED'
  );
  const [attachPhoto, setAttachPhoto] = useState<boolean>(false);

  const [lotValidationError, setLotValidationError] = useState<string | null>(
    null
  );

  const handleHarvestChange = (newHarvestId: string) => {
    setSelectedHarvestId(newHarvestId);
    const hrv = harvests.find((h) => h.harvestId === newHarvestId);
    if (hrv && !editingLot) {
      setUnit(hrv.unit);
      setQuantityInput(String(hrv.reconciliation.availableForLotQuantity));
      setQualityGrade(hrv.estimatedQualityGrade);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHarvest) return;
    setLotValidationError(null);

    const qtyCheck = validateKrishiSetuNumericField(
      'PRODUCE_LOT_QUANTITY',
      quantityInput
    );
    if (!qtyCheck.isValid || qtyCheck.value === null) {
      setLotValidationError(
        qtyCheck.errorMessage ??
          'Please enter a valid positive produce lot quantity.'
      );
      return;
    }

    let bagOrCrateCount: number | null = null;
    if (bagCountInput.trim() !== '') {
      const bagCheck = validateKrishiSetuNumericField(
        'BAG_CRATE_PACKAGE_COUNT',
        bagCountInput
      );
      if (!bagCheck.isValid || bagCheck.value === null) {
        setLotValidationError(
          bagCheck.errorMessage ??
            'Please enter a valid whole number of bags, crates, or packages between 1 and 100,000.'
        );
        return;
      }
      bagOrCrateCount = bagCheck.value;
    }

    const photos: ActivityPhotoAttachmentInputDto[] = attachPhoto
      ? [
          {
            fileName: `produce_lot_${selectedHarvest.cropName.toLowerCase().replace(/[^a-z0-9]/g, '_')}.png`,
            mimeType: 'image/png',
            base64Content: SAMPLE_HARVEST_PHOTO_PNG_BASE64,
            caption: `${selectedHarvest.cropName} produce lot photo`,
          },
        ]
      : [];

    if (editingLot) {
      await onSubmitUpdate(editingLot.lotId, {
        quantity: qtyCheck.value,
        unit,
        separationBasis,
        qualityGrade,
        qualityNotes: qualityNotes.trim() || null,
        visualQualityObservations: visualObservations.trim() || null,
        lotStatus,
        photos: photos.length > 0 ? photos : undefined,
      });
    } else {
      await onSubmitCreate({
        harvestId: selectedHarvest.harvestId,
        quantity: qtyCheck.value,
        unit,
        separationBasis,
        qualityGrade,
        qualityNotes: qualityNotes.trim() || null,
        visualQualityObservations: visualObservations.trim() || null,
        storageType: storageType ? (storageType as ProduceStorageType) : null,
        storageLocationName: storageLocationName.trim() || null,
        packagingType: packagingType.trim() || null,
        bagOrCrateCount,
        photos: photos.length > 0 ? photos : undefined,
      });
    }
  };

  return (
    <div
      data-testid="create-produce-lot-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            {editingLot
              ? t.editProduceLotModalTitle
              : t.createProduceLotModalTitle}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.cancelButton}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {lotValidationError && (
            <div
              role="alert"
              data-testid="lot-form-validation-error"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
            >
              {lotValidationError}
            </div>
          )}

          <div>
            <label
              htmlFor="lot-harvest-select"
              className="block text-xs font-semibold text-slate-800"
            >
              {t.selectHarvestRecordLabel} *
            </label>
            <select
              id="lot-harvest-select"
              required
              disabled={Boolean(editingLot)}
              value={selectedHarvestId}
              onChange={(e) => handleHarvestChange(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            >
              {harvests.map((h) => (
                <option key={h.harvestId} value={h.harvestId}>
                  {h.cropName} ({h.harvestDate}) —{' '}
                  {h.reconciliation.availableForLotQuantity}{' '}
                  {getShortUnitText(h.unit)} available ({h.publicDisplayId})
                </option>
              ))}
            </select>
            {selectedHarvest && (
              <p className="mt-1.5 text-xs font-medium text-emerald-900 tabular-nums">
                {t.availableFromHarvestHelper}:{' '}
                <strong>
                  {selectedHarvest.reconciliation.availableForLotQuantity}{' '}
                  {getShortUnitText(selectedHarvest.unit)}
                </strong>{' '}
                (out of {selectedHarvest.reconciliation.totalHarvestedQuantity}{' '}
                {getShortUnitText(selectedHarvest.unit)})
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="lot-quantity-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.lotQuantityLabel} *
              </label>
              <input
                id="lot-quantity-input"
                type="number"
                step="0.001"
                min="0.001"
                max="1000000"
                required
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="lot-unit-select"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.unitLabel} *
              </label>
              <select
                id="lot-unit-select"
                value={unit}
                onChange={(e) =>
                  setUnit(e.target.value as AgriculturalUnitType)
                }
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                {ALL_AGRICULTURAL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {getUnitLabel(u, t)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="lot-separation-basis-select"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.lotSeparationBasisLabel}
              </label>
              <select
                id="lot-separation-basis-select"
                value={separationBasis}
                onChange={(e) =>
                  setSeparationBasis(
                    e.target.value as ProduceLotSeparationBasis
                  )
                }
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                <option value="QUALITY">{t.basisQuality}</option>
                <option value="SIZE">{t.basisSize}</option>
                <option value="STORAGE">{t.basisStorage}</option>
                <option value="PACKAGING">{t.basisPackaging}</option>
                <option value="INTENDED_DESTINATION">
                  {t.basisDestination}
                </option>
                <option value="GENERAL">{t.basisGeneral}</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="lot-quality-grade-select"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.qualityGradeLabel}
              </label>
              <select
                id="lot-quality-grade-select"
                value={qualityGrade}
                onChange={(e) =>
                  setQualityGrade(e.target.value as ProduceQualityGrade)
                }
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                <option value="GRADE_A">{t.gradeAOption}</option>
                <option value="GRADE_B">{t.gradeBOption}</option>
                <option value="GRADE_C">{t.gradeCOption}</option>
                <option value="OTHER">{t.gradeOtherOption}</option>
                <option value="NOT_GRADED">{t.gradeNotGradedOption}</option>
              </select>
            </div>
          </div>

          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
            {t.selfDeclaredQualityDisclaimer}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="lot-quality-notes-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.qualityNotesLabel} ({t.optionalTag})
              </label>
              <input
                id="lot-quality-notes-input"
                type="text"
                value={qualityNotes}
                onChange={(e) => setQualityNotes(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
              />
              <FarmerVoiceInputButton
                t={t}
                locale="mr"
                fieldContext="LOT_NOTES"
                currentValue={qualityNotes}
                onConfirmInsert={(text) => setQualityNotes(text)}
                testIdPrefix="voice-lot-notes"
              />
            </div>

            <div>
              <label
                htmlFor="lot-visual-obs-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.visualQualityLabel} ({t.optionalTag})
              </label>
              <input
                id="lot-visual-obs-input"
                type="text"
                value={visualObservations}
                onChange={(e) => setVisualObservations(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          {!editingLot ? (
            /* Optional Immediate Storage Section on Creation */
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div>
                <label
                  htmlFor="lot-storage-type-select"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.storageTypeLabel} ({t.optionalTag})
                </label>
                <select
                  id="lot-storage-type-select"
                  value={storageType}
                  onChange={(e) =>
                    setStorageType(e.target.value as ProduceStorageType | '')
                  }
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900"
                >
                  <option value="">{t.storageNoneYet}</option>
                  <option value="FARM_STORAGE">{t.storageFarmStorage}</option>
                  <option value="WAREHOUSE">{t.storageWarehouse}</option>
                  <option value="COLD_STORAGE">{t.storageColdStorage}</option>
                  <option value="OTHER">{t.storageOther}</option>
                </select>
              </div>

              {storageType && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="lot-storage-location-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t.storageLocationNameLabel}
                    </label>
                    <input
                      id="lot-storage-location-input"
                      type="text"
                      placeholder={t.storageLocationPlaceholder}
                      value={storageLocationName}
                      onChange={(e) => setStorageLocationName(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lot-packaging-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t.packagingTypeLabel}
                    </label>
                    <input
                      id="lot-packaging-input"
                      type="text"
                      placeholder={t.packagingTypePlaceholder}
                      value={packagingType}
                      onChange={(e) => setPackagingType(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lot-bag-count-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t.bagOrCrateCountLabel}
                    </label>
                    <input
                      id="lot-bag-count-input"
                      type="number"
                      min="1"
                      max="100000"
                      step="1"
                      value={bagCountInput}
                      onChange={(e) => setBagCountInput(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label
                htmlFor="lot-status-select"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.lotStatusLabel}
              </label>
              <select
                id="lot-status-select"
                value={lotStatus}
                onChange={(e) =>
                  setLotStatus(
                    e.target.value as 'HARVESTED' | 'STORED' | 'CLOSED'
                  )
                }
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                <option value="HARVESTED">{t.lotStatusHarvested}</option>
                <option value="STORED">{t.lotStatusStored}</option>
                <option value="CLOSED">{t.lotStatusClosed}</option>
              </select>
            </div>
          )}

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={attachPhoto}
              onChange={(e) => setAttachPhoto(e.target.checked)}
              className="h-4 w-4 rounded text-emerald-800"
            />
            <Camera className="h-4 w-4 text-emerald-800" />
            <span>{t.attachPhotoLabel}</span>
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedHarvest}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? t.savingLabel : t.saveProduceLotButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 6. UPDATE PRODUCE LOT STORAGE MODAL
// ============================================================================
export interface UpdateProduceLotStorageModalProps {
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly lot: ProduceLotResponseDto;
  readonly onSubmit: (
    lotId: string,
    dto: UpdateProduceLotStorageRequestDto
  ) => Promise<void>;
  readonly onCancel: () => void;
}

export function UpdateProduceLotStorageModal(
  props: UpdateProduceLotStorageModalProps
) {
  const { t, isSubmitting, lot, onSubmit, onCancel } = props;

  const [storageType, setStorageType] = useState<ProduceStorageType>(
    lot.storageType ?? 'FARM_STORAGE'
  );
  const [storageLocationName, setStorageLocationName] = useState<string>(
    lot.storageLocationName ?? ''
  );
  const [storageDate, setStorageDate] = useState<string>(
    lot.storageDate ?? lot.harvestDate
  );
  const [packagingType, setPackagingType] = useState<string>(
    lot.packagingType ?? ''
  );
  const [bagCountInput, setBagCountInput] = useState<string>(
    lot.bagOrCrateCount !== null ? String(lot.bagOrCrateCount) : ''
  );
  const [storageNotes, setStorageNotes] = useState<string>(
    lot.storageNotes ?? ''
  );
  const [lotStatus, setLotStatus] = useState<'HARVESTED' | 'STORED' | 'CLOSED'>(
    lot.lotStatus === 'CLOSED' ? 'CLOSED' : 'STORED'
  );

  const [storageValidationError, setStorageValidationError] = useState<
    string | null
  >(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStorageValidationError(null);
    let bagOrCrateCount: number | null = null;
    if (bagCountInput.trim() !== '') {
      const bagCheck = validateKrishiSetuNumericField(
        'BAG_CRATE_PACKAGE_COUNT',
        bagCountInput
      );
      if (!bagCheck.isValid || bagCheck.value === null) {
        setStorageValidationError(
          bagCheck.errorMessage ??
            'Please enter a valid whole number of bags, crates, or packages between 1 and 100,000.'
        );
        return;
      }
      bagOrCrateCount = bagCheck.value;
    }

    await onSubmit(lot.lotId, {
      storageType,
      storageLocationName: storageLocationName.trim() || null,
      storageDate: storageDate || null,
      packagingType: packagingType.trim() || null,
      bagOrCrateCount,
      storageNotes: storageNotes.trim() || null,
      lotStatus,
    });
  };

  return (
    <div
      data-testid="update-produce-lot-storage-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {t.updateStorageModalTitle}
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-emerald-900 tabular-nums">
              {lot.cropName} — {lot.quantity} {getShortUnitText(lot.unit)} (
              {lot.publicDisplayId})
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.cancelButton}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {storageValidationError && (
            <div
              role="alert"
              data-testid="storage-form-validation-error"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
            >
              {storageValidationError}
            </div>
          )}

          <div>
            <label
              htmlFor="storage-type-select"
              className="block text-xs font-semibold text-slate-800"
            >
              {t.storageTypeLabel} *
            </label>
            <select
              id="storage-type-select"
              value={storageType}
              onChange={(e) =>
                setStorageType(e.target.value as ProduceStorageType)
              }
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
            >
              <option value="FARM_STORAGE">{t.storageFarmStorage}</option>
              <option value="WAREHOUSE">{t.storageWarehouse}</option>
              <option value="COLD_STORAGE">{t.storageColdStorage}</option>
              <option value="OTHER">{t.storageOther}</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="storage-location-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.storageLocationNameLabel}
              </label>
              <input
                id="storage-location-input"
                type="text"
                placeholder={t.storageLocationPlaceholder}
                value={storageLocationName}
                onChange={(e) => setStorageLocationName(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="storage-date-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.storageDateLabel}
              </label>
              <input
                id="storage-date-input"
                type="date"
                value={storageDate}
                onChange={(e) => setStorageDate(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="storage-packaging-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.packagingTypeLabel}
              </label>
              <input
                id="storage-packaging-input"
                type="text"
                placeholder={t.packagingTypePlaceholder}
                value={packagingType}
                onChange={(e) => setPackagingType(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="storage-bag-count-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.bagOrCrateCountLabel}
              </label>
              <input
                id="storage-bag-count-input"
                type="number"
                min="1"
                max="100000"
                step="1"
                value={bagCountInput}
                onChange={(e) => setBagCountInput(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="storage-notes-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.storageNotesLabel}
              </label>
              <input
                id="storage-notes-input"
                type="text"
                value={storageNotes}
                onChange={(e) => setStorageNotes(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="storage-lot-status-select"
                className="block text-xs font-semibold text-slate-800"
              >
                {t.lotStatusLabel}
              </label>
              <select
                id="storage-lot-status-select"
                value={lotStatus}
                onChange={(e) =>
                  setLotStatus(
                    e.target.value as 'HARVESTED' | 'STORED' | 'CLOSED'
                  )
                }
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
              >
                <option value="STORED">{t.lotStatusStored}</option>
                <option value="HARVESTED">{t.lotStatusHarvested}</option>
                <option value="CLOSED">{t.lotStatusClosed}</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? t.savingLabel : t.saveStorageButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
