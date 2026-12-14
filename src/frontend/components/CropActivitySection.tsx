import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Droplets,
  Filter,
  Leaf,
  Maximize2,
  Play,
  Plus,
  Scissors,
  Search,
  ShieldAlert,
  Shovel,
  Sprout,
  Trash2,
  Users,
  Video,
  Wheat,
  X,
} from 'lucide-react';
import { ActionConfirmationModal } from './ActionConfirmationModal';
import {
  FarmResponseDto,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import {
  ActivityMediaUploadPolicyResponseDto,
  ActivityPhotoAttachmentInputDto,
  ActivityPhotoResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCategoryType,
  CropCycleResponseDto,
  CropSeasonType,
  FarmActivityResponseDto,
  FarmActivityType,
  IrrigationMethodType,
} from '../../backend/core-domain/dto/crop-activity.dto';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
  PendingOfflineActivityItem,
} from '../api/krishisetu-api.client';
import { FarmerTranslations } from '../i18n/farmer-translations';
import { FarmerVoiceInputButton } from './FarmerVoiceAndPwa';
import {
  ActivityLightboxMediaItem,
  ActivityMediaLightbox,
  mapActivityAttachmentToLightboxItem,
} from './ActivityMediaLightbox';
import {
  ACTIVITY_MEDIA_FILE_ACCEPT,
  DEFAULT_ACTIVITY_PHOTO_MAX_BYTES,
  DEFAULT_ACTIVITY_VIDEO_MAX_BYTES,
  formatMediaBytes,
  formatMediaDuration,
  getActivityMediaKind,
  validateActivityMediaFile,
} from '../../shared/validation/activity-media-validation';
import {
  validateKrishiSetuNumericField,
} from '../../shared/validation/krishisetu-numeric-validation';

// Small 1x1 valid PNG base64 for quick field photo attachment when camera file picker isn't used
const SAMPLE_FIELD_PHOTO_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function createStableClientUploadId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `media-${Date.now()}-${randomPart}`;
}

async function probeVideoDurationSeconds(file: File): Promise<number | null> {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }
  return new Promise<number | null>((resolveDuration) => {
    let settled = false;
    let objectUrl: string | null = null;
    const videoEl = document.createElement('video');
    videoEl.preload = 'metadata';
    videoEl.muted = true;

    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke errors
        }
      }
      resolveDuration(val);
    };

    const timer = setTimeout(() => finish(null), 2500);
    videoEl.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = videoEl.duration;
      finish(
        typeof dur === 'number' && Number.isFinite(dur) && dur >= 0
          ? Math.round(dur * 100) / 100
          : null
      );
    };
    videoEl.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };

    try {
      objectUrl = URL.createObjectURL(file);
      videoEl.src = objectUrl;
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

export interface ActivityBinaryMediaUploadOptions {
  readonly caption?: string;
  readonly durationSeconds?: number | null;
  readonly clientUploadId?: string;
  readonly onProgress?: (
    percent: number,
    loadedBytes: number,
    totalBytes: number
  ) => void;
  readonly signal?: AbortSignal;
}

export const ALL_FARM_ACTIVITY_TYPES: readonly FarmActivityType[] = [
  'SOWING_PLANTING',
  'IRRIGATION',
  'FERTILIZER_APPLICATION',
  'ORGANIC_MANURE_APPLICATION',
  'PEST_CONTROL',
  'DISEASE_MANAGEMENT',
  'WEED_CONTROL',
  'SOIL_PREPARATION',
  'PRUNING',
  'LABOUR_ACTIVITY',
  'CROP_INSPECTION',
  'HARVEST',
  'OTHER',
];

export function getActivityTypeTranslation(
  type: FarmActivityType,
  t: FarmerTranslations
): string {
  switch (type) {
    case 'SOWING_PLANTING':
      return t.actSowingPlanting;
    case 'IRRIGATION':
      return t.actIrrigation;
    case 'FERTILIZER_APPLICATION':
      return t.actFertilizer;
    case 'ORGANIC_MANURE_APPLICATION':
      return t.actOrganicManure;
    case 'PEST_CONTROL':
      return t.actPestControl;
    case 'DISEASE_MANAGEMENT':
      return t.actDiseaseManagement;
    case 'WEED_CONTROL':
      return t.actWeedControl;
    case 'SOIL_PREPARATION':
      return t.actSoilPreparation;
    case 'PRUNING':
      return t.actPruning;
    case 'LABOUR_ACTIVITY':
      return t.actLabourActivity;
    case 'CROP_INSPECTION':
      return t.actCropInspection;
    case 'HARVEST':
      return t.actHarvest;
    case 'OTHER':
    default:
      return t.actOther;
  }
}

export function getSeasonTranslation(
  season: CropSeasonType,
  t: FarmerTranslations
): string {
  switch (season) {
    case 'KHARIF':
      return t.seasonKharif;
    case 'RABI':
      return t.seasonRabi;
    case 'ZAID':
      return t.seasonZaid;
    case 'ANNUAL':
      return t.seasonAnnual;
    case 'PERENNIAL':
      return t.seasonPerennial;
    case 'OTHER':
    default:
      return t.seasonOther;
  }
}

export function renderActivityTypeIcon(type: FarmActivityType) {
  switch (type) {
    case 'IRRIGATION':
      return <Droplets className="h-4 w-4 text-sky-700 shrink-0" />;
    case 'FERTILIZER_APPLICATION':
    case 'ORGANIC_MANURE_APPLICATION':
      return <Leaf className="h-4 w-4 text-emerald-700 shrink-0" />;
    case 'PEST_CONTROL':
    case 'DISEASE_MANAGEMENT':
      return <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />;
    case 'LABOUR_ACTIVITY':
      return <Users className="h-4 w-4 text-indigo-700 shrink-0" />;
    case 'PRUNING':
    case 'WEED_CONTROL':
      return <Scissors className="h-4 w-4 text-teal-700 shrink-0" />;
    case 'SOIL_PREPARATION':
      return <Shovel className="h-4 w-4 text-stone-700 shrink-0" />;
    case 'HARVEST':
      return <Wheat className="h-4 w-4 text-amber-800 shrink-0" />;
    case 'CROP_INSPECTION':
      return <Search className="h-4 w-4 text-slate-700 shrink-0" />;
    case 'SOWING_PLANTING':
    default:
      return <Sprout className="h-4 w-4 text-emerald-800 shrink-0" />;
  }
}

// ============================================================================
// 1. HOME SCREEN: MY CROPS & RECENT ACTIVITIES SECTION
// ============================================================================
export interface HomeMyCropsSectionProps {
  readonly t: FarmerTranslations;
  readonly farms: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly activities: readonly FarmActivityResponseDto[];
  readonly pendingOfflineActivities: readonly PendingOfflineActivityItem[];
  readonly session?: ActiveFarmerSession | null;
  readonly apiClient?: KrishiSetuApiClient;
  readonly onOpenStartCrop: (plotId?: string) => void;
  readonly onOpenRecordActivity: (
    plotId: string,
    cropCycleId: string
  ) => void;
  readonly onOpenTimeline: (cropCycleId?: string, plotId?: string) => void;
  readonly onCompleteCropCycle: (cropCycleId: string) => void;
  readonly onCancelCropCycle?: (crop: CropCycleResponseDto) => void;
  readonly onDeleteActivityMedia?: (
    activityId: string,
    mediaId: string,
    reason?: string
  ) => Promise<void>;
  readonly onSyncOfflineActivities?: () => void;
}

export function HomeMyCropsSection(props: HomeMyCropsSectionProps) {
  const {
    t,
    farms,
    plots,
    cropCycles,
    activities,
    pendingOfflineActivities,
    session,
    apiClient,
    onOpenStartCrop,
    onOpenRecordActivity,
    onOpenTimeline,
    onCompleteCropCycle,
    onCancelCropCycle,
    onDeleteActivityMedia,
    onSyncOfflineActivities,
  } = props;

  const [homeLightboxState, setHomeLightboxState] = useState<{
    readonly items: readonly ActivityLightboxMediaItem[];
    readonly initialIndex: number;
  } | null>(null);

  const activeCrops = useMemo(
    () =>
      cropCycles.filter(
        (c) => c.lifecycleStatus === 'ACTIVE' || c.lifecycleStatus === 'PLANNED'
      ),
    [cropCycles]
  );

  const nearingHarvestCount = useMemo(
    () => cropCycles.filter((c) => c.isNearingHarvest).length,
    [cropCycles]
  );

  const recentActivities = useMemo(
    () => activities.slice(0, 4),
    [activities]
  );

  return (
    <section
      data-testid="home-my-crops-section"
      className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            {t.myCropsHeading}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{t.myCropsSubheading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingOfflineActivities.length > 0 && onSyncOfflineActivities && (
            <button
              type="button"
              onClick={onSyncOfflineActivities}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 whitespace-nowrap shrink-0"
            >
              <Clock className="h-4 w-4 text-amber-800" />
              <span>
                {t.syncPendingButton} ({pendingOfflineActivities.length})
              </span>
            </button>
          )}

          {cropCycles.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenTimeline()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ClipboardList className="h-4 w-4 text-emerald-800" />
              <span>{t.viewActivityHistoryButton}</span>
            </button>
          )}

          <button
            type="button"
            disabled={plots.length === 0}
            onClick={() => onOpenStartCrop(plots[0]?.plotId)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <span>{t.startCropButton}</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-3 gap-4 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 tabular-nums">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.activeCropsCountLabel}
          </p>
          <p
            data-testid="home-active-crops-count"
            className="mt-1 font-display text-2xl font-bold text-emerald-950"
          >
            {activeCrops.length}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.nearingHarvestCountLabel}
          </p>
          <p
            data-testid="home-nearing-harvest-count"
            className="mt-1 font-display text-2xl font-bold text-amber-900"
          >
            {nearingHarvestCount}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500">
            {t.recentActivitiesCountLabel}
          </p>
          <p
            data-testid="home-activities-count"
            className="mt-1 font-display text-2xl font-bold text-slate-900"
          >
            {activities.length}
          </p>
        </div>
      </div>

      {/* Active Crop Cycles Grid */}
      {activeCrops.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
          <Sprout className="mx-auto h-9 w-9 text-emerald-800" />
          <h3 className="mt-2 font-display text-base font-bold text-slate-900">
            {t.emptyCropsTitle}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
            {t.emptyCropsDescription}
          </p>
          {plots.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenStartCrop(plots[0]?.plotId)}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <span>{t.startCropButton}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {activeCrops.map((crop) => {
            const plot = plots.find((pl) => pl.plotId === crop.plotId);
            const farm = farms.find((f) => f.farmId === crop.farmId);
            const latestAct = activities.find(
              (a) => a.cropCycleId === crop.cropCycleId
            );

            return (
              <div
                key={crop.cropCycleId}
                data-testid={`crop-card-${crop.cropCycleId}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-emerald-900">
                        {plot?.plotName ?? 'Plot'}
                        {farm ? ` · ${farm.farmName}` : ''}
                      </p>
                      <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                        {crop.cropName}
                        {crop.varietyOrSeedName
                          ? ` (${crop.varietyOrSeedName})`
                          : ''}
                      </h3>
                    </div>
                    <span className="text-xs font-semibold text-emerald-900">
                      {crop.farmerFriendlyStatusLabel}
                    </span>
                  </div>

                  {/* Clean typographic metadata row */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                    <span>{getSeasonTranslation(crop.season, t)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.sowingDateLabel}: {crop.sowingDate}
                    </span>
                    {crop.expectedHarvestDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t.expectedHarvestDateLabel}:{' '}
                          {crop.expectedHarvestDate}
                        </span>
                      </>
                    )}
                  </div>

                  {latestAct && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      {renderActivityTypeIcon(latestAct.activityType)}
                      <span className="font-semibold text-slate-900">
                        {getActivityTypeTranslation(latestAct.activityType, t)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {latestAct.activityDate}
                      </span>
                      {latestAct.quantity !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {latestAct.quantity} {latestAct.unit ?? ''}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRecordActivity(crop.plotId, crop.cropCycleId)
                    }
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
                  >
                    <span>{t.recordActivityButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenTimeline(crop.cropCycleId, crop.plotId)
                    }
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <span>{t.viewActivityHistoryButton}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompleteCropCycle(crop.cropCycleId)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-800" />
                    <span>{t.completeCropButton}</span>
                  </button>
                  {onCancelCropCycle && (
                    <button
                      type="button"
                      data-testid={`cancel-crop-btn-${crop.cropCycleId}`}
                      onClick={() => onCancelCropCycle(crop)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel Crop</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Activities Preview Strip */}
      {recentActivities.length > 0 && (
        <div className="border-t border-slate-100 pt-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t.timelineHeading}
            </h3>
            <button
              type="button"
              onClick={() => onOpenTimeline()}
              className="text-xs font-semibold text-emerald-900 hover:underline"
            >
              {t.viewActivityHistoryButton} ({activities.length})
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {recentActivities.map((act) => {
              const crop = cropCycles.find(
                (c) => c.cropCycleId === act.cropCycleId
              );
              const plot = plots.find((p) => p.plotId === act.plotId);
              return (
                <div
                  key={act.activityId}
                  data-testid={`recent-activity-card-${act.activityId}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5">
                      {renderActivityTypeIcon(act.activityType)}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-semibold text-slate-900">
                          {getActivityTypeTranslation(act.activityType, t)}
                          {crop ? ` · ${crop.cropName}` : ''}
                        </p>
                        {plot && (
                          <span
                            data-testid={`recent-activity-plot-badge-${act.activityId}`}
                            className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-950"
                          >
                            {plot.plotName}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-slate-600">
                        {act.productOrMaterialName
                          ? `${act.productOrMaterialName}`
                          : ''}
                        {act.quantity !== null
                          ? `${act.productOrMaterialName ? ' · ' : ''}${act.quantity} ${act.unit ?? ''}`
                          : ''}
                        {act.durationHours !== null
                          ? ` · ${act.durationHours} hrs`
                          : ''}
                        {act.labourCount !== null
                          ? ` · ${act.labourCount} workers`
                          : ''}
                      </p>
                      {act.photos && act.photos.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {act.photos.map((photo, mediaIdx) => {
                            const isVideo =
                              photo.mediaType === 'VIDEO' ||
                              getActivityMediaKind(photo.mimeType) === 'VIDEO';
                            const imgSrc =
                              photo.previewDataUrl ||
                              photo.contentUrl ||
                              photo.presignedDownloadUrl;
                            const durationLabel = formatMediaDuration(
                              photo.durationSeconds
                            );
                            const openAttachment = () =>
                              setHomeLightboxState({
                                items: act.photos.map(
                                  mapActivityAttachmentToLightboxItem
                                ),
                                initialIndex: mediaIdx,
                              });
                            return (
                              <button
                                key={photo.photoId}
                                type="button"
                                data-testid={`recent-activity-photo-${photo.photoId}`}
                                onClick={openAttachment}
                                aria-label={
                                  isVideo
                                    ? `Play video ${photo.originalFileName || photo.fileName}`
                                    : `Expand photo ${photo.originalFileName || photo.fileName}`
                                }
                                className="group flex items-center gap-2 rounded-lg border border-emerald-200 bg-white p-1.5 text-left transition-colors hover:border-emerald-500 hover:bg-emerald-50/60"
                              >
                                {isVideo ? (
                                  <span
                                    data-testid={`activity-video-thumb-${photo.photoId}`}
                                    className="flex h-10 w-10 items-center justify-center rounded-md border border-emerald-300 bg-emerald-900 text-white"
                                  >
                                    <Play className="h-4 w-4 fill-current" />
                                  </span>
                                ) : (
                                  imgSrc && (
                                    <img
                                      data-testid={`activity-photo-img-${photo.photoId}`}
                                      src={imgSrc}
                                      alt={photo.caption || photo.fileName}
                                      className="h-10 w-10 rounded-md border border-slate-200 object-cover transition-transform group-hover:scale-105"
                                    />
                                  )
                                )}
                                <div className="min-w-0">
                                  <span className="block max-w-[140px] truncate text-[11px] font-medium text-emerald-900">
                                    {photo.originalFileName || photo.fileName}
                                  </span>
                                  <span className="block text-[10px] text-slate-500">
                                    {isVideo
                                      ? `Video${durationLabel ? ` · ${durationLabel}` : ''}`
                                      : 'Tap to expand'}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="font-medium text-slate-500 tabular-nums shrink-0">
                    {act.activityDate}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {homeLightboxState && (
        <ActivityMediaLightbox
          items={homeLightboxState.items}
          initialIndex={homeLightboxState.initialIndex}
          session={session}
          apiClient={apiClient}
          onDeleteMedia={
            onDeleteActivityMedia
              ? async (item, reason) => {
                  if (!item.activityId || !item.photoId) return;
                  await onDeleteActivityMedia(
                    item.activityId,
                    item.photoId,
                    reason
                  );
                  setHomeLightboxState((prev) => {
                    if (!prev) return null;
                    const remaining = prev.items.filter(
                      (m) => m.id !== item.id
                    );
                    if (remaining.length === 0) return null;
                    return {
                      items: remaining,
                      initialIndex: Math.min(
                        prev.initialIndex,
                        remaining.length - 1
                      ),
                    };
                  });
                }
              : undefined
          }
          onClose={() => setHomeLightboxState(null)}
        />
      )}
    </section>
  );
}

// ============================================================================
// 2. PLOT CARD EMBEDDED SECTION: CROP & ACTIVITIES FOR A SPECIFIC PLOT
// ============================================================================
export interface PlotCropAndActivitiesCardProps {
  readonly t: FarmerTranslations;
  readonly plot: PlotResponseDto;
  readonly plotCropCycles: readonly CropCycleResponseDto[];
  readonly plotActivities: readonly FarmActivityResponseDto[];
  readonly onStartCropForPlot: (plotId: string) => void;
  readonly onRecordActivityForPlot: (
    plotId: string,
    cropCycleId: string
  ) => void;
  readonly onViewTimelineForPlot: (
    plotId: string,
    cropCycleId?: string
  ) => void;
  readonly onCompleteCropCycle: (cropCycleId: string) => void;
  readonly onCancelCropCycle?: (crop: CropCycleResponseDto) => void;
}

export function PlotCropAndActivitiesCard(
  props: PlotCropAndActivitiesCardProps
) {
  const {
    t,
    plot,
    plotCropCycles,
    plotActivities,
    onStartCropForPlot,
    onRecordActivityForPlot,
    onViewTimelineForPlot,
    onCompleteCropCycle,
    onCancelCropCycle,
  } = props;

  const currentCrop = useMemo(
    () =>
      plotCropCycles.find((c) => c.lifecycleStatus === 'ACTIVE') ??
      plotCropCycles.find((c) => c.lifecycleStatus === 'PLANNED') ??
      null,
    [plotCropCycles]
  );

  const latestActivity = plotActivities[0] ?? null;

  return (
    <div
      data-testid={`plot-crop-section-${plot.plotId}`}
      className="mt-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5"
    >
      {currentCrop ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-emerald-900">
                {currentCrop.farmerFriendlyStatusLabel} ·{' '}
                {getSeasonTranslation(currentCrop.season, t)}
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900">
                {currentCrop.cropName}
                {currentCrop.varietyOrSeedName
                  ? ` (${currentCrop.varietyOrSeedName})`
                  : ''}
              </p>
            </div>
            <span className="text-xs text-slate-600 tabular-nums">
              {t.sowingDateLabel}: {currentCrop.sowingDate}
              {currentCrop.expectedHarvestDate
                ? ` → ${currentCrop.expectedHarvestDate}`
                : ''}
            </span>
          </div>

          {latestActivity && (
            <p className="flex items-center gap-1.5 text-xs text-slate-600">
              {renderActivityTypeIcon(latestActivity.activityType)}
              <span className="font-medium text-slate-800">
                {getActivityTypeTranslation(latestActivity.activityType, t)}
              </span>
              <span>· {latestActivity.activityDate}</span>
              {latestActivity.descriptionNotes && (
                <span className="truncate">
                  · {latestActivity.descriptionNotes}
                </span>
              )}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onRecordActivityForPlot(plot.plotId, currentCrop.cropCycleId)
              }
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <span>{t.recordActivityButton}</span>
            </button>
            <button
              type="button"
              onClick={() => onViewTimelineForPlot(plot.plotId)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <span>
                {t.viewActivityHistoryButton} ({plotActivities.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => onCompleteCropCycle(currentCrop.cropCycleId)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-800" />
              <span>{t.completeCropButton}</span>
            </button>
            {onCancelCropCycle && (
              <button
                type="button"
                data-testid={`plot-cancel-crop-btn-${currentCrop.cropCycleId}`}
                onClick={() => onCancelCropCycle(currentCrop)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel Crop</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-700">
              {t.emptyCropsTitle}
            </p>
            {plotCropCycles.length > 0 && (
              <p className="text-[11px] text-slate-500">
                {plotCropCycles.length} past crop cycle(s) recorded
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onStartCropForPlot(plot.plotId)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <span>{t.startCropButton}</span>
            </button>
            {plotActivities.length > 0 && (
              <button
                type="button"
                onClick={() => onViewTimelineForPlot(plot.plotId)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <span>
                  {t.viewActivityHistoryButton} ({plotActivities.length})
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. GUIDED START CROP WORKFLOW MODAL
// ============================================================================
export interface StartCropModalProps {
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly farms: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly initialPlotId?: string | null;
  readonly onSubmit: (dto: CreateCropCycleRequestDto) => Promise<void>;
  readonly onCancel: () => void;
}

export function StartCropModal(props: StartCropModalProps) {
  const {
    t,
    isSubmitting,
    farms,
    plots,
    initialPlotId,
    onSubmit,
    onCancel,
  } = props;

  const initialPlot =
    plots.find((pl) => pl.plotId === initialPlotId) ?? plots[0] ?? null;

  const [selectedFarmId, setSelectedFarmId] = useState<string>(
    initialPlot?.farmId ?? farms[0]?.farmId ?? ''
  );
  const [selectedPlotId, setSelectedPlotId] = useState<string>(
    initialPlot?.plotId ?? ''
  );
  const [cropName, setCropName] = useState<string>('');
  const [cropCategory, setCropCategory] = useState<CropCategoryType>(
    'VEGETABLES_HORTICULTURE'
  );
  const [varietyOrSeedName, setVarietyOrSeedName] = useState<string>('');
  const [season, setSeason] = useState<CropSeasonType>('KHARIF');
  const [sowingDate, setSowingDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [expectedHarvestDate, setExpectedHarvestDate] = useState<string>('');
  const [initialStatus, setInitialStatus] = useState<'ACTIVE' | 'PLANNED'>(
    'ACTIVE'
  );
  const [notes, setNotes] = useState<string>('');

  const plotsForSelectedFarm = useMemo(
    () =>
      selectedFarmId
        ? plots.filter((pl) => pl.farmId === selectedFarmId)
        : plots,
    [plots, selectedFarmId]
  );

  const handleFarmSelect = (newFarmId: string) => {
    setSelectedFarmId(newFarmId);
    const firstPlot = plots.find((pl) => pl.farmId === newFarmId);
    setSelectedPlotId(firstPlot?.plotId ?? '');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      farmId: selectedFarmId,
      plotId: selectedPlotId,
      cropName: cropName.trim(),
      cropCategory,
      varietyOrSeedName: varietyOrSeedName.trim() || undefined,
      season,
      sowingDate,
      expectedHarvestDate: expectedHarvestDate.trim() || undefined,
      initialStatus,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="start-crop-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2
            id="start-crop-modal-title"
            className="font-display text-xl font-bold text-slate-900"
          >
            {t.startCropModalTitle}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] min-w-[44px] rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="crop-farm-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.selectFarmLabel} *
              </label>
              <select
                id="crop-farm-select"
                value={selectedFarmId}
                onChange={(e) => handleFarmSelect(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {farms.map((f) => (
                  <option key={f.farmId} value={f.farmId}>
                    {f.farmName} ({f.location.villageName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="crop-plot-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.selectPlotLabel} *
              </label>
              <select
                id="crop-plot-select"
                required
                value={selectedPlotId}
                onChange={(e) => setSelectedPlotId(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {plotsForSelectedFarm.map((pl) => (
                  <option key={pl.plotId} value={pl.plotId}>
                    {pl.plotName} ({pl.computedAreaHectares.toFixed(2)} ha)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="crop-name-input"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.cropNameLabel} *
            </label>
            <input
              id="crop-name-input"
              type="text"
              required
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              placeholder={t.cropNamePlaceholder}
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
            <FarmerVoiceInputButton
              t={t}
              locale="mr"
              fieldContext="CROP_NAME"
              currentValue={cropName}
              onConfirmInsert={(text) => setCropName(text)}
              testIdPrefix="voice-crop-name"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="crop-category-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.cropCategoryLabel}
              </label>
              <select
                id="crop-category-select"
                value={cropCategory}
                onChange={(e) =>
                  setCropCategory(e.target.value as CropCategoryType)
                }
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="VEGETABLES_HORTICULTURE">
                  {t.categoryVegetables}
                </option>
                <option value="FRUITS_ORCHARD">
                  {t.categoryFruitsOrchard}
                </option>
                <option value="CEREALS_MILLETS">
                  {t.categoryCerealsMillets}
                </option>
                <option value="PULSES_OILSEEDS">
                  {t.categoryPulsesOilseeds}
                </option>
                <option value="CASH_CROPS_SPICES">
                  {t.categoryCashCropsSpices}
                </option>
                <option value="FODDER_OTHER">{t.categoryFodderOther}</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="crop-variety-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.varietyOrSeedLabel} ({t.optionalTag})
              </label>
              <input
                id="crop-variety-input"
                type="text"
                value={varietyOrSeedName}
                onChange={(e) => setVarietyOrSeedName(e.target.value)}
                placeholder={t.varietyOrSeedPlaceholder}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="crop-season-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.seasonLabel} *
              </label>
              <select
                id="crop-season-select"
                value={season}
                onChange={(e) => setSeason(e.target.value as CropSeasonType)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="KHARIF">{t.seasonKharif}</option>
                <option value="RABI">{t.seasonRabi}</option>
                <option value="ZAID">{t.seasonZaid}</option>
                <option value="ANNUAL">{t.seasonAnnual}</option>
                <option value="PERENNIAL">{t.seasonPerennial}</option>
                <option value="OTHER">{t.seasonOther}</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="crop-stage-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.cropStatusInitialLabel}
              </label>
              <select
                id="crop-stage-select"
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as 'ACTIVE' | 'PLANNED')
                }
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="ACTIVE">{t.cropStatusActiveOption}</option>
                <option value="PLANNED">{t.cropStatusPlannedOption}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="crop-sowing-date"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.sowingDateLabel} *
              </label>
              <input
                id="crop-sowing-date"
                type="date"
                required
                value={sowingDate}
                onChange={(e) => setSowingDate(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="crop-expected-harvest"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.expectedHarvestDateLabel} ({t.optionalTag})
              </label>
              <input
                id="crop-expected-harvest"
                type="date"
                value={expectedHarvestDate}
                onChange={(e) => setExpectedHarvestDate(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="crop-notes-input"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.cropNotesLabel} ({t.optionalTag})
            </label>
            <input
              id="crop-notes-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
            <FarmerVoiceInputButton
              t={t}
              locale="mr"
              fieldContext="ACTIVITY_NOTES"
              currentValue={notes}
              onConfirmInsert={(text) => setNotes(text)}
              testIdPrefix="voice-crop-notes"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[46px] rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedPlotId}
              className="min-h-[46px] rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {isSubmitting ? t.savingLabel : t.saveCropCycleButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 4. GUIDED DYNAMIC RECORD ACTIVITY MODAL
// ============================================================================
export interface RecordActivityModalProps {
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly farms?: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly initialPlotId?: string | null;
  readonly initialCropCycleId?: string | null;
  readonly session?: ActiveFarmerSession | null;
  readonly apiClient?: KrishiSetuApiClient;
  readonly mediaUploadPolicy?: ActivityMediaUploadPolicyResponseDto;
  readonly onSubmit: (
    dto: CreateFarmActivityRequestDto,
    options?: { readonly keepOpenForMediaUpload?: boolean }
  ) => Promise<FarmActivityResponseDto | void>;
  readonly onUploadMediaFileToActivity?: (
    activityId: string,
    file: File,
    options: ActivityBinaryMediaUploadOptions
  ) => Promise<ActivityPhotoResponseDto | void>;
  readonly onMediaUploadsCompleted?: () => void;
  readonly onCancel: () => void;
}

export function RecordActivityModal(props: RecordActivityModalProps) {
  const {
    t,
    isSubmitting,
    farms = [],
    plots,
    cropCycles,
    initialPlotId,
    initialCropCycleId,
    session,
    apiClient,
    mediaUploadPolicy,
    onSubmit,
    onUploadMediaFileToActivity,
    onMediaUploadsCompleted,
    onCancel,
  } = props;

  const eligibleCycles = useMemo(
    () => cropCycles.filter((c) => c.lifecycleStatus !== 'CANCELLED'),
    [cropCycles]
  );

  const initialCycleMatch =
    eligibleCycles.find((c) => c.cropCycleId === initialCropCycleId) ??
    eligibleCycles.find((c) => c.plotId === initialPlotId) ??
    eligibleCycles[0] ??
    null;

  const initialResolvedPlotId =
    (initialPlotId && plots.some((pl) => pl.plotId === initialPlotId)
      ? initialPlotId
      : initialCycleMatch?.plotId) ??
    plots[0]?.plotId ??
    '';

  const [selectedPlotId, setSelectedPlotId] = useState<string>(
    initialResolvedPlotId
  );

  const cyclesForSelectedPlot = useMemo(
    () =>
      selectedPlotId
        ? eligibleCycles.filter((c) => c.plotId === selectedPlotId)
        : eligibleCycles,
    [eligibleCycles, selectedPlotId]
  );

  const defaultCycleForSelectedPlot =
    cyclesForSelectedPlot.find((c) => c.cropCycleId === initialCropCycleId) ??
    cyclesForSelectedPlot.find((c) => c.lifecycleStatus === 'ACTIVE') ??
    cyclesForSelectedPlot[0] ??
    null;

  const [selectedCropCycleId, setSelectedCropCycleId] = useState<string>(
    defaultCycleForSelectedPlot?.cropCycleId ?? ''
  );

  const isFarmWideTarget = selectedPlotId.startsWith('FARM_WIDE:');
  const selectedFarmWideId = isFarmWideTarget
    ? selectedPlotId.replace('FARM_WIDE:', '')
    : null;

  useEffect(() => {
    const cycleMatch =
      eligibleCycles.find((c) => c.cropCycleId === initialCropCycleId) ??
      eligibleCycles.find((c) => c.plotId === initialPlotId) ??
      eligibleCycles[0] ??
      null;
    const nextPlotId =
      (initialPlotId && plots.some((pl) => pl.plotId === initialPlotId)
        ? initialPlotId
        : cycleMatch?.plotId) ??
      plots[0]?.plotId ??
      (farms[0] ? `FARM_WIDE:${farms[0].farmId}` : '');
    setSelectedPlotId(nextPlotId);

    const plotCycles = eligibleCycles.filter((c) => c.plotId === nextPlotId);
    const nextCycle =
      plotCycles.find((c) => c.cropCycleId === initialCropCycleId) ??
      plotCycles.find((c) => c.lifecycleStatus === 'ACTIVE') ??
      plotCycles[0] ??
      null;
    setSelectedCropCycleId(nextCycle?.cropCycleId ?? '');
  }, [initialPlotId, initialCropCycleId, plots, eligibleCycles, farms]);

  const handlePlotSelectChange = (nextPlotId: string) => {
    setSelectedPlotId(nextPlotId);
    if (nextPlotId.startsWith('FARM_WIDE:')) {
      setSelectedCropCycleId('');
      return;
    }
    const matchingCycles = eligibleCycles.filter(
      (c) => c.plotId === nextPlotId
    );
    const preferred =
      matchingCycles.find((c) => c.lifecycleStatus === 'ACTIVE') ??
      matchingCycles[0] ??
      null;
    setSelectedCropCycleId(preferred?.cropCycleId ?? '');
  };

  const [activityType, setActivityType] =
    useState<FarmActivityType>('IRRIGATION');
  const [activityDate, setActivityDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  // Dynamic Type-Specific Fields
  const [irrigationMethod, setIrrigationMethod] =
    useState<IrrigationMethodType>('DRIP');
  const [durationHoursInput, setDurationHoursInput] = useState<string>('');
  const [productOrMaterialName, setProductOrMaterialName] =
    useState<string>('');
  const [materialSubtype, setMaterialSubtype] = useState<string>('');
  const [pestOrDiseaseName, setPestOrDiseaseName] = useState<string>('');
  const [quantityInput, setQuantityInput] = useState<string>('');
  const [unitInput, setUnitInput] = useState<string>('kg');
  const [applicationMethod, setApplicationMethod] = useState<string>('');
  const [labourCountInput, setLabourCountInput] = useState<string>('');
  const [costInrInput, setCostInrInput] = useState<string>('');
  const [descriptionNotes, setDescriptionNotes] = useState<string>('');
  const [attachedPhotos, setAttachedPhotos] = useState<
    readonly ActivityPhotoAttachmentInputDto[]
  >([]);
  const [pendingVideo, setPendingVideo] = useState<{
    readonly file: File;
    readonly previewUrl: string;
    readonly durationSeconds: number | null;
    readonly clientUploadId: string;
    readonly status: 'ready' | 'uploading' | 'completed' | 'error' | 'cancelled';
    readonly progressPct: number;
    readonly errorMessage?: string;
  } | null>(null);
  const [createdActivityIdForMedia, setCreatedActivityIdForMedia] = useState<
    string | null
  >(null);
  const [formLightboxState, setFormLightboxState] = useState<{
    readonly items: readonly ActivityLightboxMediaItem[];
    readonly initialIndex: number;
  } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const videoUploadAbortRef = useRef<AbortController | null>(null);
  const stableClientActivityIdRef = useRef<string>(
    `act-web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const maxPhotoBytes =
    mediaUploadPolicy?.maxPhotoBytes ?? DEFAULT_ACTIVITY_PHOTO_MAX_BYTES;
  const maxVideoBytes =
    mediaUploadPolicy?.maxVideoBytes ?? DEFAULT_ACTIVITY_VIDEO_MAX_BYTES;

  useEffect(() => {
    return () => {
      videoUploadAbortRef.current?.abort();
      if (pendingVideo?.previewUrl) {
        try {
          URL.revokeObjectURL(pendingVideo.previewUrl);
        } catch {
          // Ignore revoke errors
        }
      }
    };
  }, [pendingVideo?.previewUrl]);

  const selectedCycle = useMemo(() => {
    if (isFarmWideTarget) return null;
    if (selectedCropCycleId === '__PLOT_ONLY__') return null;
    return (
      cyclesForSelectedPlot.find(
        (c) => c.cropCycleId === selectedCropCycleId
      ) ??
      defaultCycleForSelectedPlot ??
      null
    );
  }, [
    isFarmWideTarget,
    cyclesForSelectedPlot,
    selectedCropCycleId,
    defaultCycleForSelectedPlot,
  ]);

  const selectedPlot = useMemo(() => {
    if (isFarmWideTarget) return null;
    return (
      plots.find(
        (pl) => pl.plotId === (selectedPlotId || selectedCycle?.plotId)
      ) ?? null
    );
  }, [isFarmWideTarget, plots, selectedPlotId, selectedCycle]);

  const handlePhotoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateActivityMediaFile({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      maxPhotoBytes,
      maxVideoBytes,
    });
    if (!validation.valid) {
      setValidationError(validation.farmerFriendlyDetail);
      return;
    }

    setValidationError(null);

    if (validation.mediaKind === 'VIDEO') {
      if (pendingVideo?.previewUrl) {
        try {
          URL.revokeObjectURL(pendingVideo.previewUrl);
        } catch {
          // Ignore
        }
      }
      const previewUrl =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : '';
      const durationSeconds = await probeVideoDurationSeconds(file);
      setPendingVideo({
        file,
        previewUrl,
        durationSeconds,
        clientUploadId: createStableClientUploadId(),
        status: 'ready',
        progressPct: 0,
      });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setValidationError('Photo could not be read from device. Please retry.');
    };
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setValidationError('Photo could not be read from device. Please retry.');
        return;
      }
      setAttachedPhotos((prev) => [
        ...prev,
        {
          fileName: file.name,
          mimeType: validation.normalizedMimeType,
          base64Content: result,
          caption: `${getActivityTypeTranslation(activityType, t)} photo`,
          clientUploadId: createStableClientUploadId(),
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const runPendingVideoUpload = async (
    targetActivityId: string,
    videoState: NonNullable<typeof pendingVideo>
  ): Promise<boolean> => {
    if (!onUploadMediaFileToActivity) {
      setValidationError(
        'Video upload service is not ready. Please reload and try again.'
      );
      return false;
    }
    videoUploadAbortRef.current?.abort();
    const controller = new AbortController();
    videoUploadAbortRef.current = controller;

    setPendingVideo((prev) =>
      prev
        ? {
            ...prev,
            status: 'uploading',
            progressPct: Math.max(prev.progressPct, 5),
            errorMessage: undefined,
          }
        : prev
    );

    try {
      await onUploadMediaFileToActivity(targetActivityId, videoState.file, {
        caption: `${getActivityTypeTranslation(activityType, t)} video`,
        durationSeconds: videoState.durationSeconds,
        clientUploadId: videoState.clientUploadId,
        signal: controller.signal,
        onProgress: (percent) => {
          setPendingVideo((prev) =>
            prev ? { ...prev, progressPct: percent } : prev
          );
        },
      });
      setPendingVideo((prev) =>
        prev ? { ...prev, status: 'completed', progressPct: 100 } : prev
      );
      onMediaUploadsCompleted?.();
      return true;
    } catch (err) {
      const isCancelled =
        err instanceof FarmerApiClientError &&
        err.errorCode === 'ERR_UPLOAD_CANCELLED';
      const detail =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Video upload failed. Tap Retry Upload to try again without duplicates.';
      setPendingVideo((prev) =>
        prev
          ? {
              ...prev,
              status: isCancelled ? 'cancelled' : 'error',
              errorMessage: detail,
            }
          : prev
      );
      return false;
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFarmWideTarget && !selectedPlot) {
      setValidationError(
        'Please select a valid cultivation plot or farm-wide scope.'
      );
      return;
    }
    const targetPlotId = isFarmWideTarget
      ? null
      : selectedPlotId || selectedCycle?.plotId || null;
    if (
      !isFarmWideTarget &&
      selectedCycle &&
      targetPlotId !== selectedCycle.plotId
    ) {
      setValidationError(
        'The selected crop cycle does not belong to the selected cultivation plot.'
      );
      return;
    }
    setValidationError(null);

    let durationHours: number | undefined;
    if (durationHoursInput.trim() !== '') {
      const durVal = validateKrishiSetuNumericField(
        'IRRIGATION_DURATION_HOURS',
        durationHoursInput
      );
      if (!durVal.isValid || durVal.value === null) {
        setValidationError(
          durVal.errorMessage ??
            'Please enter a valid duration in hours between 0.1 and 720 (for example: 0.5, 1.25, 2.5, or 4 hours).'
        );
        return;
      }
      durationHours = durVal.value;
    }

    let quantity: number | undefined;
    if (quantityInput.trim() !== '') {
      const qtyFieldKey =
        activityType === 'IRRIGATION'
          ? 'WATER_QUANTITY'
          : activityType === 'FERTILIZER_APPLICATION' ||
              activityType === 'ORGANIC_MANURE_APPLICATION'
            ? 'FERTILIZER_QUANTITY'
            : activityType === 'PEST_CONTROL' ||
                activityType === 'DISEASE_MANAGEMENT' ||
                activityType === 'WEED_CONTROL'
              ? 'PESTICIDE_QUANTITY'
              : 'SEED_PLANTING_QUANTITY';
      const qtyVal = validateKrishiSetuNumericField(qtyFieldKey, quantityInput);
      if (!qtyVal.isValid || qtyVal.value === null) {
        setValidationError(
          qtyVal.errorMessage ?? 'Please enter a valid positive quantity.'
        );
        return;
      }
      quantity = qtyVal.value;
    }

    let labourCount: number | undefined;
    if (labourCountInput.trim() !== '') {
      const labVal = validateKrishiSetuNumericField(
        'LABOUR_WORKER_COUNT',
        labourCountInput
      );
      if (!labVal.isValid || labVal.value === null) {
        setValidationError(
          labVal.errorMessage ??
            'Please enter a valid whole number of farm workers between 1 and 1000.'
        );
        return;
      }
      labourCount = labVal.value;
    }

    let costInr: number | undefined;
    if (costInrInput.trim() !== '') {
      const costVal = validateKrishiSetuNumericField('COST_INR', costInrInput);
      if (!costVal.isValid || costVal.value === null) {
        setValidationError(
          costVal.errorMessage ??
            'Please enter a valid cost amount in INR (₹0 to ₹1,00,00,000).'
        );
        return;
      }
      costInr = costVal.value;
    }

    const hasPendingVideo = Boolean(
      pendingVideo && pendingVideo.status !== 'completed'
    );

    if (createdActivityIdForMedia && pendingVideo && pendingVideo.status !== 'completed') {
      await runPendingVideoUpload(createdActivityIdForMedia, pendingVideo);
      return;
    }

    const createdActivity = await onSubmit(
      {
        clientActivityId: stableClientActivityIdRef.current,
        farmId: isFarmWideTarget
          ? (selectedFarmWideId ?? farms[0]?.farmId)
          : selectedPlot?.farmId,
        plotId: targetPlotId,
        cropCycleId: isFarmWideTarget
          ? null
          : (selectedCycle?.cropCycleId ?? null),
        activityScope: isFarmWideTarget ? 'FARM_WIDE' : 'PLOT_SPECIFIC',
        activityType,
        activityDate,
        irrigationMethod:
          activityType === 'IRRIGATION' ? irrigationMethod : undefined,
        durationHours,
        productOrMaterialName: productOrMaterialName.trim() || undefined,
        materialSubtype: materialSubtype.trim() || undefined,
        pestOrDiseaseName: pestOrDiseaseName.trim() || undefined,
        quantity,
        unit: quantity !== undefined ? unitInput.trim() || undefined : undefined,
        applicationMethod: applicationMethod.trim() || undefined,
        labourCount,
        costInr,
        descriptionNotes: descriptionNotes.trim() || undefined,
        photos: attachedPhotos.length > 0 ? attachedPhotos : undefined,
      },
      { keepOpenForMediaUpload: hasPendingVideo }
    );

    if (hasPendingVideo && createdActivity && pendingVideo) {
      setCreatedActivityIdForMedia(createdActivity.activityId);
      await runPendingVideoUpload(createdActivity.activityId, pendingVideo);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-activity-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2
              id="record-activity-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {t.recordActivityModalTitle}
            </h2>
            {selectedPlot && (
              <p
                data-testid="record-activity-selected-plot-banner"
                className="mt-1 text-xs font-semibold text-emerald-900"
              >
                Plot: {selectedPlot.plotName} (
                {selectedPlot.computedAreaHectares.toFixed(2)} ha)
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] min-w-[44px] rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-5">
          {validationError && (
            <div
              role="alert"
              data-testid="activity-form-validation-error"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900"
            >
              {validationError}
            </div>
          )}

          {/* Select Cultivation Plot, Crop Cycle & Activity Date */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="activity-plot-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.selectPlotLabel} *
              </label>
              <select
                id="activity-plot-select"
                data-testid="activity-plot-select"
                required
                value={selectedPlotId}
                onChange={(e) => handlePlotSelectChange(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {plots.map((pl) => {
                  const parentFarm = farms.find((f) => f.farmId === pl.farmId);
                  return (
                    <option key={pl.plotId} value={pl.plotId}>
                      {pl.plotName} ({pl.computedAreaHectares.toFixed(2)} ha
                      {parentFarm ? ` · ${parentFarm.farmName}` : ''})
                    </option>
                  );
                })}
                {farms.map((f) => (
                  <option
                    key={`FARM_WIDE:${f.farmId}`}
                    value={`FARM_WIDE:${f.farmId}`}
                  >
                    Farm-Wide Activity — {f.farmName} (All Plots)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="activity-crop-cycle-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.selectCropCycleLabel}
              </label>
              <select
                id="activity-crop-cycle-select"
                data-testid="activity-crop-cycle-select"
                disabled={isFarmWideTarget}
                value={
                  isFarmWideTarget
                    ? ''
                    : selectedCropCycleId === '__PLOT_ONLY__'
                      ? '__PLOT_ONLY__'
                      : (selectedCycle?.cropCycleId ?? '')
                }
                onChange={(e) => {
                  const nextCycleId = e.target.value;
                  setSelectedCropCycleId(nextCycleId);
                  if (nextCycleId && nextCycleId !== '__PLOT_ONLY__') {
                    const cyc = eligibleCycles.find(
                      (c) => c.cropCycleId === nextCycleId
                    );
                    if (cyc && cyc.plotId !== selectedPlotId) {
                      setSelectedPlotId(cyc.plotId);
                    }
                  }
                }}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
              >
                {isFarmWideTarget ? (
                  <option value="">
                    Farm-Wide Activity (Whole Farm Scope)
                  </option>
                ) : cyclesForSelectedPlot.length > 0 ? (
                  <>
                    {cyclesForSelectedPlot.map((c) => {
                      const pl = plots.find((item) => item.plotId === c.plotId);
                      return (
                        <option key={c.cropCycleId} value={c.cropCycleId}>
                          {c.cropName} — {pl?.plotName ?? 'Plot'} ({c.sowingDate})
                        </option>
                      );
                    })}
                    <option value="__PLOT_ONLY__">
                      General Plot Activity (No Specific Crop)
                    </option>
                  </>
                ) : (
                  <option value="__PLOT_ONLY__">
                    General Plot Activity (No Active Crop)
                  </option>
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="activity-date-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.activityDateLabel} *
              </label>
              <input
                id="activity-date-input"
                type="date"
                required
                value={activityDate}
                onChange={(e) => setActivityDate(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums"
              />
            </div>
          </div>

          {/* 13 Farming Activity Selector Grid */}
          <div>
            <label
              htmlFor="activity-type-select"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.activityTypeLabel} *
            </label>
            <select
              id="activity-type-select"
              value={activityType}
              onChange={(e) =>
                setActivityType(e.target.value as FarmActivityType)
              }
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
            >
              {ALL_FARM_ACTIVITY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {getActivityTypeTranslation(type, t)}
                </option>
              ))}
            </select>
          </div>

          {/* DYNAMIC FIELDS: 1. IRRIGATION */}
          {activityType === 'IRRIGATION' && (
            <div
              data-testid="dynamic-fields-IRRIGATION"
              className="grid grid-cols-1 gap-4 rounded-2xl border border-sky-100 bg-sky-50/50 p-4 sm:grid-cols-3"
            >
              <div>
                <label
                  htmlFor="act-irrigation-method"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.irrigationMethodLabel} *
                </label>
                <select
                  id="act-irrigation-method"
                  value={irrigationMethod}
                  onChange={(e) =>
                    setIrrigationMethod(e.target.value as IrrigationMethodType)
                  }
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="DRIP">{t.irrMethodDrip}</option>
                  <option value="SPRINKLER">{t.irrMethodSprinkler}</option>
                  <option value="FLOOD">{t.irrMethodFlood}</option>
                  <option value="RAINFED">{t.irrMethodRainfed}</option>
                  <option value="OTHER">{t.irrMethodOther}</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="act-duration-hours"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.durationHoursLabel}
                </label>
                <input
                  id="act-duration-hours"
                  data-testid="act-duration-hours-input"
                  type="number"
                  step="0.01"
                  min="0.1"
                  max="720"
                  value={durationHoursInput}
                  onChange={(e) => {
                    setDurationHoursInput(e.target.value);
                    setValidationError(null);
                  }}
                  placeholder="e.g. 0.5, 1.25, 2.5, 4"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="act-water-qty"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.waterQuantityLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-water-qty"
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="100000000"
                  value={quantityInput}
                  onChange={(e) => {
                    setQuantityInput(e.target.value);
                    setUnitInput('litres');
                  }}
                  placeholder="Litres"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                />
              </div>
            </div>
          )}

          {/* DYNAMIC FIELDS: 2. FERTILIZER & ORGANIC MANURE */}
          {(activityType === 'FERTILIZER_APPLICATION' ||
            activityType === 'ORGANIC_MANURE_APPLICATION') && (
            <div
              data-testid={`dynamic-fields-${activityType}`}
              className="grid grid-cols-1 gap-4 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 sm:grid-cols-2"
            >
              <div>
                <label
                  htmlFor="act-product-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.productOrMaterialNameLabel} *
                </label>
                <input
                  id="act-product-name"
                  type="text"
                  required
                  value={productOrMaterialName}
                  onChange={(e) => setProductOrMaterialName(e.target.value)}
                  placeholder={t.productOrMaterialPlaceholder}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="act-material-subtype"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.materialSubtypeLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-material-subtype"
                  type="text"
                  value={materialSubtype}
                  onChange={(e) => setMaterialSubtype(e.target.value)}
                  placeholder="e.g. Water Soluble / Compost"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="act-fert-qty"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.quantityLabel}
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="act-fert-qty"
                    type="number"
                    step="0.001"
                    min="0.001"
                    max="500000"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    placeholder="25"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                  />
                  <input
                    aria-label={t.unitLabel}
                    type="text"
                    value={unitInput}
                    onChange={(e) => setUnitInput(e.target.value)}
                    placeholder="kg"
                    className="w-24 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="act-app-method"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.applicationMethodLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-app-method"
                  type="text"
                  value={applicationMethod}
                  onChange={(e) => setApplicationMethod(e.target.value)}
                  placeholder="Drip Fertigation / Soil Basal"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
          )}

          {/* DYNAMIC FIELDS: 3. PEST CONTROL & DISEASE MANAGEMENT */}
          {(activityType === 'PEST_CONTROL' ||
            activityType === 'DISEASE_MANAGEMENT') && (
            <div
              data-testid={`dynamic-fields-${activityType}`}
              className="grid grid-cols-1 gap-4 rounded-2xl border border-amber-100 bg-amber-50/50 p-4 sm:grid-cols-2"
            >
              <div>
                <label
                  htmlFor="act-pest-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.pestOrDiseaseNameLabel} *
                </label>
                <input
                  id="act-pest-name"
                  type="text"
                  required
                  value={pestOrDiseaseName}
                  onChange={(e) => setPestOrDiseaseName(e.target.value)}
                  placeholder={t.pestOrDiseasePlaceholder}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="act-pest-product"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.productOrMaterialNameLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-pest-product"
                  type="text"
                  value={productOrMaterialName}
                  onChange={(e) => setProductOrMaterialName(e.target.value)}
                  placeholder="e.g. Neem Oil 10000 ppm / Trichoderma"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="act-pest-qty"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.quantityLabel} ({t.optionalTag})
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="act-pest-qty"
                    type="number"
                    step="0.001"
                    min="0.001"
                    max="100000"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    placeholder="1.5"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                  />
                  <input
                    aria-label={t.unitLabel}
                    type="text"
                    value={unitInput}
                    onChange={(e) => setUnitInput(e.target.value)}
                    placeholder="litres"
                    className="w-24 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="act-pest-method"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.applicationMethodLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-pest-method"
                  type="text"
                  value={applicationMethod}
                  onChange={(e) => setApplicationMethod(e.target.value)}
                  placeholder="Foliar Spray / Sticky Traps"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
          )}

          {/* DYNAMIC FIELDS: 4. LABOUR ACTIVITY */}
          {activityType === 'LABOUR_ACTIVITY' && (
            <div
              data-testid="dynamic-fields-LABOUR_ACTIVITY"
              className="grid grid-cols-1 gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 sm:grid-cols-3"
            >
              <div>
                <label
                  htmlFor="act-labour-count"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.labourCountLabel} *
                </label>
                <input
                  id="act-labour-count"
                  type="number"
                  step="1"
                  min="1"
                  max="1000"
                  required
                  value={labourCountInput}
                  onChange={(e) => setLabourCountInput(e.target.value)}
                  placeholder="e.g. 6"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="act-labour-hours"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.durationHoursLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-labour-hours"
                  type="number"
                  step="0.01"
                  min="0.1"
                  max="720"
                  value={durationHoursInput}
                  onChange={(e) => {
                    setDurationHoursInput(e.target.value);
                    setValidationError(null);
                  }}
                  placeholder="8"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="act-labour-cost"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.costInrLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-labour-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  max="10000000"
                  value={costInrInput}
                  onChange={(e) => setCostInrInput(e.target.value)}
                  placeholder="2400"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                />
              </div>
            </div>
          )}

          {/* DYNAMIC FIELDS: 5. HARVEST / SOWING / OTHER GENERAL QUANTITY */}
          {(activityType === 'HARVEST' ||
            activityType === 'SOWING_PLANTING') && (
            <div
              data-testid={`dynamic-fields-${activityType}`}
              className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
            >
              <div>
                <label
                  htmlFor="act-harvest-qty"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.quantityLabel} ({t.optionalTag})
                </label>
                <input
                  id="act-harvest-qty"
                  type="number"
                  step="0.001"
                  min="0.001"
                  max="500000"
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  placeholder={
                    activityType === 'HARVEST' ? 'e.g. 45' : 'e.g. 12'
                  }
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="act-harvest-unit"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.unitLabel}
                </label>
                <input
                  id="act-harvest-unit"
                  type="text"
                  value={unitInput}
                  onChange={(e) => setUnitInput(e.target.value)}
                  placeholder={
                    activityType === 'HARVEST' ? 'quintals' : 'kg'
                  }
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
          )}

          {/* Common Field Observation / Notes */}
          <div>
            <label
              htmlFor="act-notes-input"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.activityNotesLabel} ({t.optionalTag})
            </label>
            <input
              id="act-notes-input"
              type="text"
              value={descriptionNotes}
              onChange={(e) => setDescriptionNotes(e.target.value)}
              placeholder="e.g. Morning watering completed across all rows"
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
            <FarmerVoiceInputButton
              t={t}
              locale="mr"
              fieldContext="ACTIVITY_NOTES"
              currentValue={descriptionNotes}
              onConfirmInsert={(text) => setDescriptionNotes(text)}
              testIdPrefix="voice-activity-notes"
            />
          </div>

          {/* Optional Field Photo & MP4 Video Evidence via FILE_OBJECT_STORAGE */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {t.attachPhotoLabel} / Video ({t.optionalTag})
                </p>
                <p className="text-xs text-slate-600">
                  {t.attachPhotoHelp} · Photos (JPG, PNG, WebP up to{' '}
                  {formatMediaBytes(maxPhotoBytes)}) or MP4 videos (up to{' '}
                  {formatMediaBytes(maxVideoBytes)}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="act-photo-file"
                  className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Camera className="h-4 w-4 text-emerald-800" />
                  <span>Choose Photo / MP4 Video</span>
                  <input
                    id="act-photo-file"
                    data-testid="activity-media-file-input"
                    type="file"
                    accept={ACTIVITY_MEDIA_FILE_ACCEPT}
                    disabled={pendingVideo?.status === 'uploading'}
                    onChange={(e) => void handlePhotoFileChange(e)}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  data-testid="attach-sample-field-photo-btn"
                  onClick={() =>
                    setAttachedPhotos((prev) => [
                      ...prev,
                      {
                        fileName: `field_activity_snapshot${prev.length > 0 ? `_${prev.length + 1}` : ''}.png`,
                        mimeType: 'image/png',
                        base64Content: SAMPLE_FIELD_PHOTO_PNG_BASE64,
                        caption: `${getActivityTypeTranslation(activityType, t)} snapshot`,
                        clientUploadId: createStableClientUploadId(),
                      },
                    ])
                  }
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Quick Field Snapshot</span>
                </button>
              </div>
            </div>

            {attachedPhotos.length > 0 && (
              <div className="mt-3 space-y-2">
                {attachedPhotos.map((photo, idx) => {
                  const previewUrl = photo.base64Content.startsWith('data:')
                    ? photo.base64Content
                    : `data:${photo.mimeType};base64,${photo.base64Content}`;
                  const openFormMediaLightbox = () => {
                    const lightboxItems: ActivityLightboxMediaItem[] = [
                      ...attachedPhotos.map((p, pIdx) => ({
                        id: `pending-photo-${pIdx}`,
                        fileName: p.fileName,
                        mimeType: p.mimeType,
                        mediaType: 'IMAGE' as const,
                        caption: p.caption,
                        localPreviewUrl: p.base64Content.startsWith('data:')
                          ? p.base64Content
                          : `data:${p.mimeType};base64,${p.base64Content}`,
                      })),
                      ...(pendingVideo
                        ? [
                            {
                              id: 'pending-video-0',
                              fileName: pendingVideo.file.name,
                              mimeType: 'video/mp4',
                              mediaType: 'VIDEO' as const,
                              sizeBytes: pendingVideo.file.size,
                              durationSeconds: pendingVideo.durationSeconds,
                              localPreviewUrl: pendingVideo.previewUrl,
                            },
                          ]
                        : []),
                    ];
                    setFormLightboxState({
                      items: lightboxItems,
                      initialIndex: idx,
                    });
                  };
                  return (
                    <div
                      key={`${photo.fileName}-${idx}`}
                      data-testid={
                        idx === 0
                          ? 'attached-photo-preview'
                          : `attached-photo-preview-${idx}`
                      }
                      className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-xs text-emerald-950"
                    >
                      <button
                        type="button"
                        data-testid={
                          idx === 0
                            ? 'attached-photo-expand-btn'
                            : `attached-photo-expand-btn-${idx}`
                        }
                        onClick={openFormMediaLightbox}
                        className="group flex items-center gap-3 text-left"
                      >
                        <img
                          data-testid={
                            idx === 0
                              ? 'attached-photo-thumbnail'
                              : `attached-photo-thumbnail-${idx}`
                          }
                          src={previewUrl}
                          alt={photo.caption || photo.fileName}
                          className="h-12 w-12 rounded-lg border border-emerald-200 object-cover transition-transform group-hover:scale-105"
                        />
                        <div>
                          <p className="font-semibold">{photo.fileName}</p>
                          <p className="text-[11px] text-slate-500">
                            {photo.mimeType} · Tap thumbnail to preview full size
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedPhotos((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-xs font-semibold text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {pendingVideo && (
              <div
                data-testid="attached-video-preview"
                className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-white px-3.5 py-3 text-xs text-emerald-950"
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    data-testid="attached-video-play-btn"
                    onClick={() =>
                      setFormLightboxState({
                        items: [
                          {
                            id: 'pending-video-0',
                            fileName: pendingVideo.file.name,
                            mimeType: 'video/mp4',
                            mediaType: 'VIDEO',
                            sizeBytes: pendingVideo.file.size,
                            durationSeconds: pendingVideo.durationSeconds,
                            localPreviewUrl: pendingVideo.previewUrl,
                          },
                        ],
                        initialIndex: 0,
                      })
                    }
                    className="flex items-center gap-3 text-left"
                  >
                    <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-900 text-white">
                      <Play className="h-5 w-5 fill-current" />
                    </span>
                    <div>
                      <p className="font-semibold">{pendingVideo.file.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        MP4 Video · {formatMediaBytes(pendingVideo.file.size)}
                        {formatMediaDuration(pendingVideo.durationSeconds)
                          ? ` · ${formatMediaDuration(pendingVideo.durationSeconds)}`
                          : ''}
                        {' · '}
                        {pendingVideo.status === 'uploading'
                          ? `Uploading ${pendingVideo.progressPct}%`
                          : pendingVideo.status === 'completed'
                            ? 'Uploaded & verified'
                            : 'Tap to preview'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2">
                    {pendingVideo.status === 'uploading' ? (
                      <button
                        type="button"
                        data-testid="activity-form-video-cancel-btn"
                        onClick={() => videoUploadAbortRef.current?.abort()}
                        className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
                      >
                        Cancel Upload
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingVideo.previewUrl) {
                            try {
                              URL.revokeObjectURL(pendingVideo.previewUrl);
                            } catch {
                              // Ignore
                            }
                          }
                          setPendingVideo(null);
                        }}
                        className="text-xs font-semibold text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {pendingVideo.status === 'uploading' && (
                  <div
                    data-testid="activity-form-video-progress"
                    className="space-y-1"
                  >
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-700 transition-all"
                        style={{ width: `${pendingVideo.progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {(pendingVideo.status === 'error' ||
                  pendingVideo.status === 'cancelled') && (
                  <div
                    role="alert"
                    data-testid="activity-form-video-error"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-900"
                  >
                    <span>
                      {pendingVideo.errorMessage ??
                        'Video upload was interrupted. Tap Retry to resume safely.'}
                    </span>
                    {createdActivityIdForMedia && (
                      <button
                        type="button"
                        data-testid="activity-form-video-retry-btn"
                        onClick={() =>
                          void runPendingVideoUpload(
                            createdActivityIdForMedia,
                            pendingVideo
                          )
                        }
                        className="rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-900"
                      >
                        Retry Video Upload
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => {
                videoUploadAbortRef.current?.abort();
                onCancel();
              }}
              className="min-h-[46px] rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={
                isSubmitting ||
                pendingVideo?.status === 'uploading' ||
                (!isFarmWideTarget && !selectedPlot)
              }
              className="min-h-[46px] rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {pendingVideo?.status === 'uploading'
                ? `Uploading Video (${pendingVideo.progressPct}%)...`
                : isSubmitting
                  ? t.savingLabel
                  : t.saveActivityButton}
            </button>
          </div>
        </form>
      </div>

      {formLightboxState && (
        <ActivityMediaLightbox
          items={formLightboxState.items}
          initialIndex={formLightboxState.initialIndex}
          session={session}
          apiClient={apiClient}
          onClose={() => setFormLightboxState(null)}
        />
      )}
    </div>
  );
}

// ============================================================================
// 5. CROP ACTIVITY TIMELINE & FILTER MODAL
// ============================================================================
export interface CropActivityTimelineModalProps {
  readonly t: FarmerTranslations;
  readonly farms?: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly activities: readonly FarmActivityResponseDto[];
  readonly initialFarmId?: string | null;
  readonly initialCropCycleId?: string | null;
  readonly initialPlotId?: string | null;
  readonly session?: ActiveFarmerSession | null;
  readonly apiClient?: KrishiSetuApiClient;
  readonly mediaUploadPolicy?: ActivityMediaUploadPolicyResponseDto;
  readonly onRecordNewActivity: (
    plotId: string,
    cropCycleId: string
  ) => void;
  readonly onUploadPhotoToActivity?: (
    activityId: string,
    photoInput: ActivityPhotoAttachmentInputDto
  ) => Promise<void>;
  readonly onUploadMediaFileToActivity?: (
    activityId: string,
    file: File,
    options: ActivityBinaryMediaUploadOptions
  ) => Promise<ActivityPhotoResponseDto | void>;
  readonly onDeleteActivityMedia?: (
    activityId: string,
    mediaId: string,
    reason?: string
  ) => Promise<void>;
  readonly onArchiveActivity?: (
    activityId: string,
    reason?: string
  ) => Promise<void>;
  readonly onClose: () => void;
}

export function CropActivityTimelineModal(
  props: CropActivityTimelineModalProps
) {
  const {
    t,
    farms = [],
    plots,
    cropCycles,
    activities,
    initialFarmId,
    initialCropCycleId,
    initialPlotId,
    session,
    apiClient,
    mediaUploadPolicy,
    onRecordNewActivity,
    onUploadPhotoToActivity,
    onUploadMediaFileToActivity,
    onDeleteActivityMedia,
    onArchiveActivity,
    onClose,
  } = props;

  const resolveInitialFarmId = () => {
    if (initialPlotId) {
      const targetPlot = plots.find((pl) => pl.plotId === initialPlotId);
      if (targetPlot) {
        return targetPlot.farmId;
      }
    }
    return initialFarmId ?? '';
  };

  const [filterFarmId, setFilterFarmId] = useState<string>(
    resolveInitialFarmId
  );
  const [filterCropCycleId, setFilterCropCycleId] = useState<string>(
    initialCropCycleId ?? ''
  );
  const [filterPlotId, setFilterPlotId] = useState<string>(
    initialPlotId ?? ''
  );
  const [filterActivityType, setFilterActivityType] = useState<string>('');
  const [filterFromDate, setFilterFromDate] = useState<string>('');
  const [filterToDate, setFilterToDate] = useState<string>('');
  const [lightboxState, setLightboxState] = useState<{
    readonly items: readonly ActivityLightboxMediaItem[];
    readonly initialIndex: number;
  } | null>(null);
  const [pendingDeleteMedia, setPendingDeleteMedia] = useState<{
    readonly activityId: string;
    readonly photo: ActivityPhotoResponseDto;
  } | null>(null);
  const [pendingArchiveActivity, setPendingArchiveActivity] =
    useState<FarmActivityResponseDto | null>(null);
  const [deleteActionBusy, setDeleteActionBusy] = useState<boolean>(false);
  const [deleteActionError, setDeleteActionError] = useState<string | null>(
    null
  );
  const [photoUploadStateByActivity, setPhotoUploadStateByActivity] = useState<
    Record<
      string,
      {
        readonly status: 'idle' | 'uploading' | 'error' | 'cancelled' | 'success';
        readonly progressPct?: number;
        readonly fileName?: string;
        readonly mediaKind?: 'IMAGE' | 'VIDEO';
        readonly message?: string;
        readonly failedPhotoInput?: ActivityPhotoAttachmentInputDto;
        readonly failedFile?: {
          readonly file: File;
          readonly caption: string;
          readonly durationSeconds: number | null;
          readonly clientUploadId: string;
        };
      }
    >
  >({});
  const uploadAbortControllersRef = useRef<Record<string, AbortController>>({});

  const maxPhotoBytes =
    mediaUploadPolicy?.maxPhotoBytes ?? DEFAULT_ACTIVITY_PHOTO_MAX_BYTES;
  const maxVideoBytes =
    mediaUploadPolicy?.maxVideoBytes ?? DEFAULT_ACTIVITY_VIDEO_MAX_BYTES;

  useEffect(() => {
    return () => {
      for (const ctrl of Object.values(uploadAbortControllersRef.current)) {
        ctrl.abort();
      }
    };
  }, []);

  // Sync filters whenever initialFarmId, initialPlotId, or initialCropCycleId props change (prevents stale state on plot switching)
  useEffect(() => {
    const plotMatch = initialPlotId
      ? plots.find((pl) => pl.plotId === initialPlotId)
      : null;
    setFilterPlotId(initialPlotId ?? '');
    setFilterFarmId(plotMatch?.farmId ?? initialFarmId ?? '');
    setFilterCropCycleId(initialCropCycleId ?? '');
    setFilterActivityType('');
    setFilterFromDate('');
    setFilterToDate('');
  }, [initialFarmId, initialPlotId, initialCropCycleId, plots]);

  const plotsForFilter = useMemo(
    () =>
      filterFarmId
        ? plots.filter((pl) => pl.farmId === filterFarmId)
        : plots,
    [plots, filterFarmId]
  );

  const cropCyclesForFilter = useMemo(
    () =>
      cropCycles.filter((c) => {
        if (filterFarmId && c.farmId !== filterFarmId) return false;
        if (
          filterPlotId &&
          filterPlotId !== '__FARM_WIDE_ONLY__' &&
          c.plotId !== filterPlotId
        ) {
          return false;
        }
        return true;
      }),
    [cropCycles, filterFarmId, filterPlotId]
  );

  const filteredActivities = useMemo(() => {
    const filtered = activities.filter((act) => {
      if (filterPlotId === '__FARM_WIDE_ONLY__') {
        if (filterFarmId && act.farmId !== filterFarmId) {
          return false;
        }
        if (act.activityScope !== 'FARM_WIDE' && Boolean(act.plotId)) {
          return false;
        }
      } else if (filterPlotId) {
        if (act.plotId !== filterPlotId) {
          return false;
        }
      } else if (filterFarmId) {
        if (act.farmId !== filterFarmId) {
          return false;
        }
      }

      if (filterCropCycleId && act.cropCycleId !== filterCropCycleId) {
        return false;
      }
      if (filterActivityType && act.activityType !== filterActivityType) {
        return false;
      }
      if (filterFromDate && act.activityDate < filterFromDate) {
        return false;
      }
      if (filterToDate && act.activityDate > filterToDate) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (a.activityDate !== b.activityDate) {
        return b.activityDate.localeCompare(a.activityDate);
      }
      if (a.activityAtIso !== b.activityAtIso) {
        return b.activityAtIso.localeCompare(a.activityAtIso);
      }
      if (a.createdAtIso !== b.createdAtIso) {
        return b.createdAtIso.localeCompare(a.createdAtIso);
      }
      return b.activityId.localeCompare(a.activityId);
    });
  }, [
    activities,
    filterFarmId,
    filterPlotId,
    filterCropCycleId,
    filterActivityType,
    filterFromDate,
    filterToDate,
  ]);

  const activeCycleForAdd = useMemo(
    () =>
      cropCycles.find((c) => c.cropCycleId === filterCropCycleId) ??
      (filterPlotId && filterPlotId !== '__FARM_WIDE_ONLY__'
        ? cropCycles.find((c) => c.plotId === filterPlotId)
        : null) ??
      cropCycles[0] ??
      null,
    [cropCycles, filterCropCycleId, filterPlotId]
  );

  const handleTimelinePhotoUpload = async (
    activityId: string,
    photoInput: ActivityPhotoAttachmentInputDto
  ) => {
    if (!onUploadPhotoToActivity) return;
    setPhotoUploadStateByActivity((prev) => ({
      ...prev,
      [activityId]: {
        status: 'uploading',
        fileName: photoInput.fileName,
        mediaKind: getActivityMediaKind(photoInput.mimeType),
        progressPct: 35,
      },
    }));
    try {
      await onUploadPhotoToActivity(activityId, photoInput);
      setPhotoUploadStateByActivity((prev) => ({
        ...prev,
        [activityId]: {
          status: 'success',
          progressPct: 100,
          message: 'Media uploaded successfully.',
        },
      }));
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Upload failed. Please retry.';
      setPhotoUploadStateByActivity((prev) => ({
        ...prev,
        [activityId]: {
          status: 'error',
          message: msg,
          failedPhotoInput: photoInput,
        },
      }));
    }
  };

  const handleTimelineBinaryMediaUpload = async (
    activityId: string,
    file: File,
    caption: string,
    durationSeconds: number | null,
    clientUploadId: string
  ) => {
    const mediaKind = getActivityMediaKind(file.type || (file.name.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'image/jpeg'));
    if (!onUploadMediaFileToActivity) {
      if (mediaKind === 'IMAGE' && onUploadPhotoToActivity) {
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          if (!res) return;
          const validation = validateActivityMediaFile({
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            maxPhotoBytes,
            maxVideoBytes,
          });
          if (!validation.valid) return;
          void handleTimelinePhotoUpload(activityId, {
            fileName: file.name,
            mimeType: validation.normalizedMimeType,
            base64Content: res,
            caption,
            clientUploadId,
          });
        };
        reader.readAsDataURL(file);
      }
      return;
    }

    uploadAbortControllersRef.current[activityId]?.abort();
    const controller = new AbortController();
    uploadAbortControllersRef.current[activityId] = controller;

    setPhotoUploadStateByActivity((prev) => ({
      ...prev,
      [activityId]: {
        status: 'uploading',
        fileName: file.name,
        mediaKind,
        progressPct: 5,
      },
    }));

    try {
      await onUploadMediaFileToActivity(activityId, file, {
        caption,
        durationSeconds,
        clientUploadId,
        signal: controller.signal,
        onProgress: (percent) => {
          setPhotoUploadStateByActivity((prev) => {
            const existing = prev[activityId];
            if (!existing || existing.status !== 'uploading') return prev;
            return {
              ...prev,
              [activityId]: {
                ...existing,
                progressPct: percent,
              },
            };
          });
        },
      });
      delete uploadAbortControllersRef.current[activityId];
      setPhotoUploadStateByActivity((prev) => ({
        ...prev,
        [activityId]: {
          status: 'success',
          fileName: file.name,
          mediaKind,
          progressPct: 100,
          message:
            mediaKind === 'VIDEO'
              ? 'Video uploaded and verified successfully.'
              : 'Photo uploaded and verified successfully.',
        },
      }));
    } catch (err) {
      delete uploadAbortControllersRef.current[activityId];
      const isCancelled =
        err instanceof FarmerApiClientError &&
        err.errorCode === 'ERR_UPLOAD_CANCELLED';
      const detail =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Media upload was interrupted. Tap Retry Upload to continue without duplicates.';
      setPhotoUploadStateByActivity((prev) => ({
        ...prev,
        [activityId]: {
          status: isCancelled ? 'cancelled' : 'error',
          fileName: file.name,
          mediaKind,
          message: detail,
          failedFile: {
            file,
            caption,
            durationSeconds,
            clientUploadId,
          },
        },
      }));
    }
  };

  const handleTimelineFileSelect = async (
    act: FarmActivityResponseDto,
    file: File
  ) => {
    const validation = validateActivityMediaFile({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      maxPhotoBytes,
      maxVideoBytes,
    });
    if (!validation.valid) {
      setPhotoUploadStateByActivity((prev) => ({
        ...prev,
        [act.activityId]: {
          status: 'error',
          fileName: file.name,
          message: validation.farmerFriendlyDetail,
        },
      }));
      return;
    }

    const durationSeconds =
      validation.mediaKind === 'VIDEO'
        ? await probeVideoDurationSeconds(file)
        : null;
    const caption = `${getActivityTypeTranslation(act.activityType, t)} ${validation.mediaKind === 'VIDEO' ? 'video' : 'photo'}`;
    const clientUploadId = createStableClientUploadId();
    await handleTimelineBinaryMediaUpload(
      act.activityId,
      file,
      caption,
      durationSeconds,
      clientUploadId
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-timeline-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2
              id="activity-timeline-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {t.timelineHeading} ({filteredActivities.length})
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {activeCycleForAdd && (
              <button
                type="button"
                onClick={() =>
                  onRecordNewActivity(
                    filterPlotId && filterPlotId !== '__FARM_WIDE_ONLY__'
                      ? filterPlotId
                      : activeCycleForAdd.plotId,
                    activeCycleForAdd.cropCycleId
                  )
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <span>{t.recordActivityButton}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Filter Bar: Farm + Plot + Crop Cycle + Activity Type + Date Range */}
        <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {farms.length >= 1 && (
              <div>
                <label
                  htmlFor="timeline-filter-farm"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Farm
                </label>
                <select
                  id="timeline-filter-farm"
                  data-testid="timeline-filter-farm"
                  value={filterFarmId}
                  onChange={(e) => {
                    setFilterFarmId(e.target.value);
                    setFilterPlotId('');
                    setFilterCropCycleId('');
                  }}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">All Authorized Farms</option>
                  {farms.map((f) => (
                    <option key={f.farmId} value={f.farmId}>
                      {f.farmName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="timeline-filter-plot"
                className="block text-xs font-semibold text-slate-700"
              >
                {t.selectPlotLabel}
              </label>
              <select
                id="timeline-filter-plot"
                data-testid="timeline-filter-plot"
                value={filterPlotId}
                onChange={(e) => {
                  const nextPlotId = e.target.value;
                  setFilterPlotId(nextPlotId);
                  setFilterCropCycleId('');
                  if (nextPlotId && nextPlotId !== '__FARM_WIDE_ONLY__') {
                    const matchedPlot = plots.find(
                      (pl) => pl.plotId === nextPlotId
                    );
                    if (matchedPlot && filterFarmId !== matchedPlot.farmId) {
                      setFilterFarmId(matchedPlot.farmId);
                    }
                  }
                }}
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="">All Plots & Farm-Wide</option>
                <option value="__FARM_WIDE_ONLY__">
                  Farm-Wide Activities Only
                </option>
                {plotsForFilter.map((pl) => (
                  <option key={pl.plotId} value={pl.plotId}>
                    {pl.plotName} ({pl.computedAreaHectares.toFixed(2)} ha)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="timeline-filter-crop"
                className="block text-xs font-semibold text-slate-700"
              >
                {t.selectCropCycleLabel}
              </label>
              <select
                id="timeline-filter-crop"
                data-testid="timeline-filter-crop"
                value={filterCropCycleId}
                onChange={(e) => setFilterCropCycleId(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="">All Crop Cycles</option>
                {cropCyclesForFilter.map((c) => {
                  const pl = plots.find((p) => p.plotId === c.plotId);
                  return (
                    <option key={c.cropCycleId} value={c.cropCycleId}>
                      {c.cropName}
                      {pl ? ` — ${pl.plotName}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label
                htmlFor="timeline-filter-type"
                className="block text-xs font-semibold text-slate-700"
              >
                <Filter className="mr-1 inline h-3.5 w-3.5" />
                {t.filterByActivityTypeLabel}
              </label>
              <select
                id="timeline-filter-type"
                data-testid="timeline-filter-type"
                value={filterActivityType}
                onChange={(e) => setFilterActivityType(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="">{t.filterAllActivitiesOption}</option>
                {ALL_FARM_ACTIVITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {getActivityTypeTranslation(type, t)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="timeline-filter-from"
                className="block text-xs font-semibold text-slate-700"
              >
                {t.filterFromDateLabel}
              </label>
              <input
                id="timeline-filter-from"
                type="date"
                value={filterFromDate}
                onChange={(e) => setFilterFromDate(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="timeline-filter-to"
                className="block text-xs font-semibold text-slate-700"
              >
                {t.filterToDateLabel}
              </label>
              <input
                id="timeline-filter-to"
                type="date"
                value={filterToDate}
                onChange={(e) => setFilterToDate(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 tabular-nums"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setFilterFarmId('');
                  setFilterCropCycleId('');
                  setFilterPlotId('');
                  setFilterActivityType('');
                  setFilterFromDate('');
                  setFilterToDate('');
                }}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {t.clearFiltersButton}
              </button>
            </div>
          </div>
        </div>

        {/* Chronological Timeline Entries */}
        <div className="mt-5 space-y-3">
          {filteredActivities.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
              <Calendar className="mx-auto h-9 w-9 text-slate-400" />
              <p className="mt-2 font-display text-base font-bold text-slate-900">
                {t.emptyActivitiesTitle}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {t.emptyActivitiesDescription}
              </p>
            </div>
          ) : (
            filteredActivities.map((act) => {
              const crop = cropCycles.find(
                (c) => c.cropCycleId === act.cropCycleId
              );
              const plot = plots.find((pl) => pl.plotId === act.plotId);
              const farm = farms.find((f) => f.farmId === act.farmId);
              const uploadState = photoUploadStateByActivity[act.activityId];
              const isFarmWideActivity =
                act.activityScope === 'FARM_WIDE' || !act.plotId;

              return (
                <div
                  key={act.activityId}
                  data-testid={`timeline-activity-${act.activityId}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 rounded-xl bg-slate-100 p-2">
                        {renderActivityTypeIcon(act.activityType)}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-slate-900">
                            {getActivityTypeTranslation(act.activityType, t)}
                          </h3>
                          {plot ? (
                            <span
                              data-testid={`activity-plot-badge-${act.activityId}`}
                              className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-950"
                            >
                              {plot.plotName}
                            </span>
                          ) : isFarmWideActivity ? (
                            <span
                              data-testid={`activity-scope-badge-${act.activityId}`}
                              className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950"
                            >
                              Farm-Wide Activity
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs font-medium text-emerald-900">
                          {crop
                            ? crop.cropName
                            : isFarmWideActivity
                              ? 'Whole Farm'
                              : 'Plot Work'}
                          {plot ? ` · ${plot.plotName}` : ''}
                          {farm ? ` · ${farm.farmName}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 text-right text-xs text-slate-600 tabular-nums">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {act.activityDate}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {new Date(act.activityAtIso).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                      {onArchiveActivity && (
                        <button
                          type="button"
                          data-testid={`timeline-archive-activity-btn-${act.activityId}`}
                          onClick={() => {
                            setDeleteActionError(null);
                            setPendingArchiveActivity(act);
                          }}
                          aria-label={`Delete activity ${getActivityTypeTranslation(act.activityType, t)} on ${act.activityDate}`}
                          title="Delete Activity"
                          className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Clean typographic metadata details */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-700 tabular-nums">
                    {act.irrigationMethod && (
                      <span>
                        {t.irrigationMethodLabel}: {act.irrigationMethod}
                      </span>
                    )}
                    {act.productOrMaterialName && (
                      <span>
                        {act.productOrMaterialName}
                        {act.materialSubtype ? ` (${act.materialSubtype})` : ''}
                      </span>
                    )}
                    {act.pestOrDiseaseName && (
                      <span>
                        {t.pestOrDiseaseNameLabel}: {act.pestOrDiseaseName}
                      </span>
                    )}
                    {act.quantity !== null && (
                      <span className="font-semibold text-slate-900">
                        {act.quantity} {act.unit ?? ''}
                      </span>
                    )}
                    {act.durationHours !== null && (
                      <span>{act.durationHours} hrs</span>
                    )}
                    {act.labourCount !== null && (
                      <span>{act.labourCount} workers</span>
                    )}
                    {act.costInr !== null && <span>₹{act.costInr}</span>}
                    {act.photos.length > 0 && (
                      <span
                        data-testid={`timeline-photo-badge-${act.activityId}`}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-900"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>
                          {t.photoAttachedBadge} ({act.photos.length})
                        </span>
                      </span>
                    )}

                    {(onUploadMediaFileToActivity || onUploadPhotoToActivity) && (
                      <label
                        htmlFor={`timeline-add-photo-${act.activityId}`}
                        className="ml-auto inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-950"
                      >
                        <Camera className="h-3.5 w-3.5 text-emerald-800" />
                        <span>
                          {uploadState?.status === 'uploading'
                            ? `Uploading ${uploadState.progressPct ?? 0}%...`
                            : 'Add Photo / Video'}
                        </span>
                        <input
                          id={`timeline-add-photo-${act.activityId}`}
                          data-testid={`timeline-media-input-${act.activityId}`}
                          type="file"
                          accept={ACTIVITY_MEDIA_FILE_ACCEPT}
                          disabled={uploadState?.status === 'uploading'}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            void handleTimelineFileSelect(act, file);
                          }}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  {uploadState?.status === 'uploading' && (
                    <div
                      data-testid={`timeline-media-progress-${act.activityId}`}
                      className="mt-2 space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">
                          Uploading {uploadState.fileName ?? 'media'} (
                          {uploadState.progressPct ?? 0}%)
                        </span>
                        <button
                          type="button"
                          data-testid={`timeline-media-cancel-${act.activityId}`}
                          onClick={() =>
                            uploadAbortControllersRef.current[
                              act.activityId
                            ]?.abort()
                          }
                          className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-50"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                        <div
                          className="h-full rounded-full bg-emerald-700 transition-all"
                          style={{ width: `${uploadState.progressPct ?? 0}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {(uploadState?.status === 'error' ||
                    uploadState?.status === 'cancelled') && (
                    <div
                      role="alert"
                      data-testid={`timeline-photo-error-${act.activityId}`}
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                    >
                      <span>
                        {uploadState.message ??
                          'Media upload failed. Please retry.'}
                      </span>
                      {uploadState.failedFile ? (
                        <button
                          type="button"
                          data-testid={`timeline-media-retry-${act.activityId}`}
                          onClick={() =>
                            void handleTimelineBinaryMediaUpload(
                              act.activityId,
                              uploadState.failedFile!.file,
                              uploadState.failedFile!.caption,
                              uploadState.failedFile!.durationSeconds,
                              uploadState.failedFile!.clientUploadId
                            )
                          }
                          className="rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-900"
                        >
                          Retry Upload
                        </button>
                      ) : uploadState.failedPhotoInput ? (
                        <button
                          type="button"
                          data-testid={`timeline-media-retry-${act.activityId}`}
                          onClick={() =>
                            void handleTimelinePhotoUpload(
                              act.activityId,
                              uploadState.failedPhotoInput!
                            )
                          }
                          className="rounded-lg bg-red-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-900"
                        >
                          Retry Upload
                        </button>
                      ) : null}
                    </div>
                  )}

                  {act.descriptionNotes && (
                    <p className="mt-2 text-xs text-slate-600">
                      {act.descriptionNotes}
                    </p>
                  )}

                  {act.photos.length > 0 && (
                    <div
                      data-testid={`timeline-photo-gallery-${act.activityId}`}
                      className="mt-3 flex flex-wrap gap-3 border-t border-slate-100 pt-3"
                    >
                      {act.photos.map((photo, mediaIdx) => {
                        const isVideo =
                          photo.mediaType === 'VIDEO' ||
                          getActivityMediaKind(photo.mimeType) === 'VIDEO';
                        const imgSrc =
                          photo.previewDataUrl ||
                          photo.contentUrl ||
                          photo.presignedDownloadUrl;
                        const durationLabel = formatMediaDuration(
                          photo.durationSeconds
                        );
                        const openMediaLightbox = () =>
                          setLightboxState({
                            items: act.photos.map(
                              mapActivityAttachmentToLightboxItem
                            ),
                            initialIndex: mediaIdx,
                          });

                        if (isVideo) {
                          return (
                            <div
                              key={photo.photoId}
                              className="flex items-stretch gap-1 rounded-xl border border-emerald-300 bg-emerald-950/5 p-1.5 transition-colors hover:border-emerald-600 hover:bg-emerald-50"
                            >
                              <button
                                type="button"
                                data-testid={`timeline-video-card-${photo.photoId}`}
                                onClick={openMediaLightbox}
                                aria-label={`Play video ${photo.originalFileName || photo.fileName}`}
                                className="group flex items-center gap-2.5 p-0.5 text-left"
                              >
                                <div
                                  data-testid={`activity-video-play-btn-${photo.photoId}`}
                                  className="relative flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs"
                                >
                                  <Play className="h-6 w-6 fill-current transition-transform group-hover:scale-110" />
                                  <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[9px] font-semibold tabular-nums text-white">
                                    {durationLabel ?? 'MP4'}
                                  </span>
                                </div>
                                <div className="text-xs">
                                  <p className="flex items-center gap-1 font-semibold text-slate-900">
                                    <Video className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
                                    <span className="max-w-[165px] truncate">
                                      {photo.originalFileName || photo.fileName}
                                    </span>
                                  </p>
                                  {photo.caption && (
                                    <p className="text-[11px] text-slate-600">
                                      {photo.caption}
                                    </p>
                                  )}
                                  <p className="text-[10px] text-emerald-800 tabular-nums">
                                    MP4 Video · {formatMediaBytes(photo.fileSizeBytes)}
                                    {durationLabel ? ` · ${durationLabel}` : ''} ·
                                    Tap to play
                                  </p>
                                </div>
                              </button>
                              {onDeleteActivityMedia && (
                                <button
                                  type="button"
                                  data-testid={`timeline-delete-media-btn-${photo.photoId}`}
                                  onClick={() => {
                                    setDeleteActionError(null);
                                    setPendingDeleteMedia({
                                      activityId: act.activityId,
                                      photo,
                                    });
                                  }}
                                  aria-label={`Delete video ${photo.originalFileName || photo.fileName}`}
                                  title="Delete video"
                                  className="self-start inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div
                            key={photo.photoId}
                            className="flex items-stretch gap-1 rounded-xl border border-emerald-200 bg-emerald-50/40 p-1.5 transition-colors hover:border-emerald-500 hover:bg-emerald-50"
                          >
                            <button
                              type="button"
                              data-testid={`timeline-photo-card-${photo.photoId}`}
                              onClick={openMediaLightbox}
                              aria-label={`Expand full-size photo ${photo.originalFileName || photo.fileName}`}
                              className="group flex items-center gap-2.5 p-0.5 text-left"
                            >
                              {imgSrc && (
                                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200">
                                  <img
                                    data-testid={`activity-photo-img-${photo.photoId}`}
                                    src={imgSrc}
                                    alt={photo.caption || photo.fileName}
                                    className="h-14 w-14 object-cover transition-transform group-hover:scale-105"
                                  />
                                  <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-950/70 p-0.5 text-white">
                                    <Maximize2 className="h-2.5 w-2.5" />
                                  </span>
                                </div>
                              )}
                              <div className="text-xs">
                                <p className="font-semibold text-slate-900">
                                  {photo.originalFileName || photo.fileName}
                                </p>
                                {photo.caption && (
                                  <p className="text-[11px] text-slate-600">
                                    {photo.caption}
                                  </p>
                                )}
                                <p className="text-[10px] text-emerald-800 tabular-nums">
                                  {formatMediaBytes(photo.fileSizeBytes)} ·
                                  Verified · Tap to expand
                                </p>
                              </div>
                            </button>
                            {onDeleteActivityMedia && (
                              <button
                                type="button"
                                data-testid={`timeline-delete-media-btn-${photo.photoId}`}
                                onClick={() => {
                                  setDeleteActionError(null);
                                  setPendingDeleteMedia({
                                    activityId: act.activityId,
                                    photo,
                                  });
                                }}
                                aria-label={`Delete photo ${photo.originalFileName || photo.fileName}`}
                                title="Delete photo"
                                className="self-start inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {lightboxState && (
        <ActivityMediaLightbox
          items={lightboxState.items}
          initialIndex={lightboxState.initialIndex}
          session={session}
          apiClient={apiClient}
          onDeleteMedia={
            onDeleteActivityMedia
              ? async (item, reason) => {
                  if (!item.activityId || !item.photoId) return;
                  await onDeleteActivityMedia(
                    item.activityId,
                    item.photoId,
                    reason
                  );
                  setLightboxState((prev) => {
                    if (!prev) return null;
                    const remaining = prev.items.filter(
                      (m) => m.id !== item.id
                    );
                    if (remaining.length === 0) return null;
                    return {
                      items: remaining,
                      initialIndex: Math.min(
                        prev.initialIndex,
                        remaining.length - 1
                      ),
                    };
                  });
                }
              : undefined
          }
          onClose={() => setLightboxState(null)}
        />
      )}

      {pendingDeleteMedia && onDeleteActivityMedia && (
        <ActionConfirmationModal
          testId="timeline-delete-media-confirm-modal"
          title={
            pendingDeleteMedia.photo.mediaType === 'VIDEO' ||
            getActivityMediaKind(pendingDeleteMedia.photo.mimeType) === 'VIDEO'
              ? 'Delete Activity Video?'
              : 'Delete Activity Photo?'
          }
          entityLabel={`${pendingDeleteMedia.photo.originalFileName || pendingDeleteMedia.photo.fileName} (${formatMediaBytes(pendingDeleteMedia.photo.fileSizeBytes)})`}
          description="This attachment will be removed from the farming activity immediately and will no longer be accessible. Its stored media file will be deleted if not shared by another record."
          confirmButtonLabel={
            pendingDeleteMedia.photo.mediaType === 'VIDEO' ||
            getActivityMediaKind(pendingDeleteMedia.photo.mimeType) === 'VIDEO'
              ? 'Delete Video'
              : 'Delete Photo'
          }
          showReasonInput
          isSubmitting={deleteActionBusy}
          errorMessage={deleteActionError}
          onConfirm={async (reason) => {
            if (deleteActionBusy) return;
            setDeleteActionBusy(true);
            setDeleteActionError(null);
            try {
              await onDeleteActivityMedia(
                pendingDeleteMedia.activityId,
                pendingDeleteMedia.photo.photoId,
                reason
              );
              setPendingDeleteMedia(null);
            } catch (err) {
              setDeleteActionError(
                err instanceof FarmerApiClientError
                  ? err.farmerFriendlyMessage
                  : err instanceof Error
                    ? err.message
                    : 'Could not delete this attachment. Please retry.'
              );
            } finally {
              setDeleteActionBusy(false);
            }
          }}
          onCancel={() => {
            if (!deleteActionBusy) {
              setPendingDeleteMedia(null);
              setDeleteActionError(null);
            }
          }}
        />
      )}

      {pendingArchiveActivity && onArchiveActivity && (
        <ActionConfirmationModal
          testId="timeline-archive-activity-confirm-modal"
          title="Delete Farming Activity?"
          entityLabel={`${getActivityTypeTranslation(pendingArchiveActivity.activityType, t)} · ${pendingArchiveActivity.activityDate}`}
          description="This erroneous activity will be archived out of your active timeline and its unshared attachments will be removed. Activities linked to a harvest or a completed crop cycle cannot be removed. An audit record is kept."
          confirmButtonLabel="Delete Activity"
          showReasonInput
          reasonPlaceholder="Optional reason (e.g., duplicate entry, wrong plot selected)"
          isSubmitting={deleteActionBusy}
          errorMessage={deleteActionError}
          onConfirm={async (reason) => {
            if (deleteActionBusy) return;
            setDeleteActionBusy(true);
            setDeleteActionError(null);
            try {
              await onArchiveActivity(
                pendingArchiveActivity.activityId,
                reason
              );
              setPendingArchiveActivity(null);
            } catch (err) {
              setDeleteActionError(
                err instanceof FarmerApiClientError
                  ? err.farmerFriendlyMessage
                  : err instanceof Error
                    ? err.message
                    : 'Could not remove this activity. Please retry.'
              );
            } finally {
              setDeleteActionBusy(false);
            }
          }}
          onCancel={() => {
            if (!deleteActionBusy) {
              setPendingArchiveActivity(null);
              setDeleteActionError(null);
            }
          }}
        />
      )}
    </div>
  );
}
