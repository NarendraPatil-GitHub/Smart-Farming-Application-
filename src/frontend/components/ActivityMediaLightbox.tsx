import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Film,
  Loader2,
  Maximize2,
  RefreshCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ActionConfirmationModal } from './ActionConfirmationModal';
import {
  ActiveFarmerSession,
  ActivityPhotoResponseDto,
  FarmerApiClientError,
  KrishiSetuApiClient,
  MarketplaceListingMediaDto,
} from '../api/krishisetu-api.client';
import {
  formatMediaBytes,
  formatMediaDuration,
  getActivityMediaKind,
} from '../../shared/validation/activity-media-validation';

export interface ActivityLightboxMediaItem {
  readonly id: string;
  readonly activityId?: string;
  readonly photoId?: string;
  readonly listingId?: string;
  readonly listingMediaId?: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly mediaType?: 'IMAGE' | 'VIDEO';
  readonly sizeBytes?: number;
  readonly durationSeconds?: number | null;
  readonly caption?: string | null;
  readonly localPreviewUrl?: string;
}

export function mapActivityAttachmentToLightboxItem(
  photo: ActivityPhotoResponseDto
): ActivityLightboxMediaItem {
  return {
    id: photo.photoId,
    activityId: photo.activityId,
    photoId: photo.photoId,
    fileName: photo.originalFileName || photo.fileName,
    mimeType: photo.mimeType,
    mediaType: photo.mediaType ?? getActivityMediaKind(photo.mimeType),
    sizeBytes: photo.fileSizeBytes ?? photo.sizeBytes,
    durationSeconds: photo.durationSeconds ?? null,
    caption: photo.caption,
    localPreviewUrl: photo.previewDataUrl,
  };
}

export function mapMarketplaceMediaToLightboxItem(
  media: MarketplaceListingMediaDto
): ActivityLightboxMediaItem {
  return {
    id: media.id,
    listingId: media.listingId,
    listingMediaId: media.id,
    fileName: media.fileName,
    mimeType: media.mimeType,
    mediaType: media.mediaKind,
    sizeBytes: media.sizeBytes,
    durationSeconds: null,
    caption: media.caption,
  };
}

export interface ActivityMediaLightboxProps {
  readonly items: readonly ActivityLightboxMediaItem[];
  readonly initialIndex: number;
  readonly session?: ActiveFarmerSession | null;
  readonly apiClient?: KrishiSetuApiClient;
  readonly onDeleteMedia?: (
    item: ActivityLightboxMediaItem,
    reason?: string
  ) => Promise<void>;
  readonly onClose: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_WINDOW_MS = 300;

function getTouchDistance(
  t1: { clientX: number; clientY: number },
  t2: { clientX: number; clientY: number }
): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

/**
 * GC-06: Full-screen authenticated Photo Viewer & Video Lightbox
 * - Supports high-resolution authenticated photo loading via Bearer token (Blob URL),
 *   aspect-ratio preservation (object-contain), pinch-to-zoom, double-tap zoom, pan,
 *   fit-to-screen reset, multi-photo Prev/Next + swipe navigation, and close/back navigation.
 * - Supports authenticated MP4 video streaming via short-lived HMAC-signed HTTP Range URLs
 *   with native `<video controls playsInline>` playback on Android/mobile and web.
 */
export function ActivityMediaLightbox(props: ActivityMediaLightboxProps) {
  const { items, initialIndex, session, apiClient, onDeleteMedia, onClose } =
    props;

  const safeInitialIndex = Math.max(
    0,
    Math.min(initialIndex, Math.max(0, items.length - 1))
  );
  const initialItem = items[safeInitialIndex] ?? null;
  const initialIsVideo =
    initialItem !== null &&
    (initialItem.mediaType === 'VIDEO' ||
      getActivityMediaKind(initialItem.mimeType) === 'VIDEO');
  const [currentIndex, setCurrentIndex] = useState<number>(safeInitialIndex);
  const [scale, setScale] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isLoading, setIsLoading] = useState<boolean>(
    Boolean(initialItem && (initialIsVideo || !initialItem.localPreviewUrl))
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resolvedMediaUrl, setResolvedMediaUrl] = useState<string | null>(
    !initialIsVideo && initialItem?.localPreviewUrl
      ? initialItem.localPreviewUrl
      : null
  );
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [deleteInFlight, setDeleteInFlight] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const objectUrlToRevokeRef = useRef<string | null>(null);
  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );
  const lastTapRef = useRef<number>(0);
  const pushedHistoryRef = useRef<boolean>(false);
  const closedByPopstateRef = useRef<boolean>(false);

  const clampedIndex = Math.max(
    0,
    Math.min(currentIndex, Math.max(0, items.length - 1))
  );
  const activeItem = items[clampedIndex] ?? null;
  const isVideo =
    activeItem !== null &&
    (activeItem.mediaType === 'VIDEO' ||
      getActivityMediaKind(activeItem.mimeType) === 'VIDEO');

  useEffect(() => {
    if (items.length === 0) {
      onClose();
    } else if (currentIndex >= items.length) {
      setCurrentIndex(items.length - 1);
    }
  }, [currentIndex, items.length, onClose]);

  const handleConfirmDeleteCurrent = async (reason?: string) => {
    if (!activeItem || !onDeleteMedia || deleteInFlight) return;
    setDeleteInFlight(true);
    setDeleteError(null);
    try {
      await onDeleteMedia(activeItem, reason);
      setConfirmDeleteOpen(false);
    } catch (err) {
      const msg =
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Could not delete this attachment. Please retry.';
      setDeleteError(msg);
    } finally {
      setDeleteInFlight(false);
    }
  };

  const resetZoom = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleClose = useCallback(() => {
    if (
      pushedHistoryRef.current &&
      !closedByPopstateRef.current &&
      typeof window !== 'undefined' &&
      window.history.state?.krishisetuMediaLightbox
    ) {
      pushedHistoryRef.current = false;
      window.history.back();
      return;
    }
    onClose();
  }, [onClose]);

  const goToPrevious = useCallback(() => {
    if (items.length <= 1) return;
    resetZoom();
    setCurrentIndex((prev) => (prev - 1 + items.length) % items.length);
  }, [items.length, resetZoom]);

  const goToNext = useCallback(() => {
    if (items.length <= 1) return;
    resetZoom();
    setCurrentIndex((prev) => (prev + 1) % items.length);
  }, [items.length, resetZoom]);

  // Sync Android/browser Back button with lightbox dismissal
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.history.pushState({ krishisetuMediaLightbox: true }, '');
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }

    const onPopState = () => {
      if (pushedHistoryRef.current) {
        closedByPopstateRef.current = true;
        pushedHistoryRef.current = false;
        onClose();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [onClose]);

  // Keyboard navigation: Escape, ArrowLeft, ArrowRight, +, -, 0
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPrevious();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToNext();
      } else if (!isVideo && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        setScale((prev) => Math.min(MAX_ZOOM, Math.round((prev + 0.5) * 100) / 100));
      } else if (!isVideo && e.key === '-') {
        e.preventDefault();
        setScale((prev) => {
          const next = Math.max(MIN_ZOOM, Math.round((prev - 0.5) * 100) / 100);
          if (next <= 1) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (!isVideo && e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, goToPrevious, goToNext, isVideo, resetZoom]);

  // Load authenticated high-resolution photo or signed streaming video URL
  useEffect(() => {
    if (!activeItem) return;

    const controller = new AbortController();
    let cancelled = false;

    const cleanupPreviousBlobUrl = () => {
      if (objectUrlToRevokeRef.current) {
        try {
          URL.revokeObjectURL(objectUrlToRevokeRef.current);
        } catch {
          // Ignore revoke failure
        }
        objectUrlToRevokeRef.current = null;
      }
    };

    cleanupPreviousBlobUrl();
    setErrorMessage(null);
    resetZoom();

    const canFetchActivityMedia = Boolean(
      activeItem.activityId && activeItem.photoId && session && apiClient
    );
    const canFetchListingMedia = Boolean(
      activeItem.listingId && activeItem.listingMediaId && session && apiClient
    );
    const canFetchFromServer = canFetchActivityMedia || canFetchListingMedia;

    if (!canFetchFromServer) {
      if (activeItem.localPreviewUrl) {
        setResolvedMediaUrl(activeItem.localPreviewUrl);
        setIsLoading(false);
      } else {
        setResolvedMediaUrl(null);
        setIsLoading(false);
        setErrorMessage(
          'Unable to load media preview. Please sign in and retry.'
        );
      }
      return () => {
        controller.abort();
      };
    }

    setIsLoading(true);
    setResolvedMediaUrl(null);

    const loadMedia = async () => {
      try {
        if (isVideo) {
          const tokenRes = canFetchListingMedia
            ? await apiClient!.createMarketplaceMediaPlaybackToken(
                session!,
                activeItem.listingId!,
                activeItem.listingMediaId!
              )
            : await apiClient!.createActivityMediaPlaybackToken(
                session!,
                activeItem.activityId!,
                activeItem.photoId!
              );
          if (cancelled) return;
          setResolvedMediaUrl(tokenRes.streamUrl);
          setIsLoading(false);
        } else {
          const blobUrl = canFetchListingMedia
            ? await apiClient!.fetchAuthenticatedMarketplaceMediaBlobUrl(
                session!,
                activeItem.listingId!,
                activeItem.listingMediaId!,
                controller.signal
              )
            : await apiClient!.fetchAuthenticatedActivityPhotoBlobUrl(
                session!,
                activeItem.activityId!,
                activeItem.photoId!,
                controller.signal
              );
          if (cancelled) {
            try {
              URL.revokeObjectURL(blobUrl);
            } catch {
              // Ignore
            }
            return;
          }
          objectUrlToRevokeRef.current = blobUrl;
          setResolvedMediaUrl(blobUrl);
          setIsLoading(false);
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        const message =
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : err instanceof Error
              ? err.message
              : 'Could not load the full-size media file. Please check your connection and retry.';
        setErrorMessage(message);
        setResolvedMediaUrl(null);
        setIsLoading(false);
      }
    };

    void loadMedia();

    return () => {
      cancelled = true;
      controller.abort();
      cleanupPreviousBlobUrl();
    };
  }, [activeItem, apiClient, isVideo, reloadNonce, resetZoom, session]);

  const handleZoomIn = () => {
    setScale((prev) => Math.min(MAX_ZOOM, Math.round((prev + 0.5) * 100) / 100));
  };

  const handleZoomOut = () => {
    setScale((prev) => {
      const next = Math.max(MIN_ZOOM, Math.round((prev - 0.5) * 100) / 100);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const toggleDoubleTapZoom = () => {
    if (isVideo) return;
    if (scale > 1.05) {
      resetZoom();
    } else {
      setScale(DOUBLE_TAP_ZOOM);
      setPan({ x: 0, y: 0 });
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isVideo) return;
    if (e.touches.length === 2) {
      pinchStartDistanceRef.current = getTouchDistance(
        e.touches[0],
        e.touches[1]
      );
      pinchStartScaleRef.current = scale;
      dragStartRef.current = null;
      swipeStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < DOUBLE_TAP_WINDOW_MS) {
        lastTapRef.current = 0;
        toggleDoubleTapZoom();
        return;
      }
      lastTapRef.current = now;

      const touch = e.touches[0];
      if (scale > 1) {
        dragStartRef.current = {
          clientX: touch.clientX,
          clientY: touch.clientY,
          originX: pan.x,
          originY: pan.y,
        };
      } else {
        swipeStartRef.current = {
          x: touch.clientX,
          y: touch.clientY,
          time: now,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isVideo) return;
    if (e.touches.length === 2 && pinchStartDistanceRef.current !== null) {
      const currentDist = getTouchDistance(e.touches[0], e.touches[1]);
      const ratio = currentDist / Math.max(1, pinchStartDistanceRef.current);
      const nextScale = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round(pinchStartScaleRef.current * ratio * 100) / 100)
      );
      setScale(nextScale);
      if (nextScale <= 1) {
        setPan({ x: 0, y: 0 });
      }
      return;
    }

    if (e.touches.length === 1 && dragStartRef.current && scale > 1) {
      const touch = e.touches[0];
      setPan({
        x: dragStartRef.current.originX + (touch.clientX - dragStartRef.current.clientX),
        y: dragStartRef.current.originY + (touch.clientY - dragStartRef.current.clientY),
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartDistanceRef.current = null;
    }
    if (e.touches.length === 0) {
      dragStartRef.current = null;
      if (swipeStartRef.current && scale <= 1 && items.length > 1) {
        const changed = e.changedTouches[0];
        if (changed) {
          const dx = changed.clientX - swipeStartRef.current.x;
          const dy = changed.clientY - swipeStartRef.current.y;
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx > 0) {
              goToPrevious();
            } else {
              goToNext();
            }
          }
        }
      }
      swipeStartRef.current = null;
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isVideo || scale <= 1) return;
    e.preventDefault();
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || scale <= 1) return;
    setPan({
      x: dragStartRef.current.originX + (e.clientX - dragStartRef.current.clientX),
      y: dragStartRef.current.originY + (e.clientY - dragStartRef.current.clientY),
    });
  };

  const handleMouseUp = () => {
    dragStartRef.current = null;
  };

  if (!activeItem) {
    return null;
  }

  const formattedDuration = formatMediaDuration(activeItem.durationSeconds);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Full-size media viewer: ${activeItem.fileName}`}
      data-testid="activity-media-lightbox"
      className="fixed inset-0 z-[70] flex flex-col bg-slate-950/95 text-white select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      {/* Top Bar: Back/Close, Filename, Counter & Zoom Controls */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-slate-950/90 px-3 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            data-testid="lightbox-back-btn"
            onClick={handleClose}
            aria-label="Back"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/10 px-2.5 text-white hover:bg-white/20"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p
              data-testid="lightbox-filename"
              className="truncate text-sm font-semibold text-white"
            >
              {activeItem.fileName}
            </p>
            <p className="truncate text-[11px] text-slate-300 tabular-nums">
              {items.length > 1 ? `${currentIndex + 1} / ${items.length} · ` : ''}
              {isVideo ? 'MP4 Video' : activeItem.mimeType}
              {formattedDuration ? ` · ${formattedDuration}` : ''}
              {activeItem.sizeBytes ? ` · ${formatMediaBytes(activeItem.sizeBytes)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isVideo && (
            <>
              <button
                type="button"
                data-testid="lightbox-zoom-out"
                onClick={handleZoomOut}
                disabled={scale <= MIN_ZOOM}
                aria-label="Zoom out"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span
                data-testid="lightbox-zoom-level"
                className="min-w-[46px] text-center text-xs font-semibold tabular-nums text-slate-200"
              >
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                data-testid="lightbox-zoom-in"
                onClick={handleZoomIn}
                disabled={scale >= MAX_ZOOM}
                aria-label="Zoom in"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                data-testid="lightbox-zoom-reset"
                onClick={resetZoom}
                aria-label="Fit to screen"
                title="Fit to screen"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Fit</span>
              </button>
            </>
          )}
          {onDeleteMedia && activeItem.activityId && activeItem.photoId && (
            <button
              type="button"
              data-testid="lightbox-delete-btn"
              onClick={() => {
                setDeleteError(null);
                setConfirmDeleteOpen(true);
              }}
              aria-label={`Delete ${activeItem.fileName}`}
              title={`Delete ${activeItem.fileName}`}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-red-600/80 px-2.5 text-xs font-semibold text-white hover:bg-red-600"
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}
          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={handleClose}
            aria-label="Close viewer"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-white/15 text-white hover:bg-red-600/80"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Media Stage */}
      <div
        data-testid="lightbox-stage"
        className="relative flex flex-1 items-center justify-center overflow-hidden p-3 sm:p-6 touch-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={toggleDoubleTapZoom}
        onClick={(e) => {
          if (e.target === e.currentTarget && scale <= 1) {
            handleClose();
          }
        }}
      >
        {items.length > 1 && (
          <button
            type="button"
            data-testid="lightbox-prev-btn"
            onClick={(e) => {
              e.stopPropagation();
              goToPrevious();
            }}
            aria-label="Previous attachment"
            className="absolute left-3 z-10 inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg ring-1 ring-white/20 hover:bg-slate-800"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {isLoading && (
          <div
            data-testid="lightbox-loading"
            className="flex flex-col items-center gap-3 rounded-2xl bg-slate-900/80 px-6 py-5 text-sm text-slate-200"
          >
            <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
            <span>
              {isVideo
                ? 'Preparing secure video stream...'
                : 'Loading full-resolution photo...'}
            </span>
          </div>
        )}

        {!isLoading && errorMessage && (
          <div
            role="alert"
            data-testid="lightbox-error"
            className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-red-400/40 bg-red-950/70 px-6 py-5 text-center"
          >
            <AlertCircle className="h-7 w-7 text-red-300" />
            <p className="text-sm font-semibold text-white">
              Could not load attachment
            </p>
            <p className="text-xs text-red-100">{errorMessage}</p>
            <button
              type="button"
              data-testid="lightbox-retry-btn"
              onClick={(e) => {
                e.stopPropagation();
                setReloadNonce((n) => n + 1);
              }}
              className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {!isLoading && !errorMessage && resolvedMediaUrl && (
          isVideo ? (
            <video
              key={resolvedMediaUrl}
              data-testid="lightbox-video-player"
              src={resolvedMediaUrl}
              controls
              playsInline
              preload="metadata"
              onError={() =>
                setErrorMessage(
                  'Video playback failed or the secure stream link expired. Tap Retry to reload.'
                )
              }
              className="max-h-full max-w-full rounded-xl bg-black object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <img
              data-testid="lightbox-full-image"
              src={resolvedMediaUrl}
              alt={activeItem.caption || activeItem.fileName}
              draggable={false}
              onError={() =>
                setErrorMessage(
                  'The full-size photo could not be displayed. Tap Retry to try again.'
                )
              }
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
              }}
              className="max-h-full max-w-full object-contain transition-transform duration-100 ease-out will-change-transform"
              onClick={(e) => e.stopPropagation()}
            />
          )
        )}

        {items.length > 1 && (
          <button
            type="button"
            data-testid="lightbox-next-btn"
            onClick={(e) => {
              e.stopPropagation();
              goToNext();
            }}
            aria-label="Next attachment"
            className="absolute right-3 z-10 inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-slate-900/80 text-white shadow-lg ring-1 ring-white/20 hover:bg-slate-800"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Bottom Caption & Multi-Attachment Selector Strip */}
      <div className="border-t border-white/10 bg-slate-950/90 px-4 py-3 text-center">
        {activeItem.caption && (
          <p className="text-xs font-medium text-slate-200">
            {activeItem.caption}
          </p>
        )}
        {!isVideo && (
          <p className="mt-1 text-[11px] text-slate-400">
            Pinch or double-tap to zoom · Original aspect ratio preserved
          </p>
        )}
        {items.length > 1 && (
          <div className="mt-2.5 flex items-center justify-center gap-2 overflow-x-auto pb-1">
            {items.map((item, idx) => {
              const itemIsVideo =
                item.mediaType === 'VIDEO' ||
                getActivityMediaKind(item.mimeType) === 'VIDEO';
              const isSelected = idx === currentIndex;
              return (
                <button
                  key={`${item.id}-${idx}`}
                  type="button"
                  data-testid={`lightbox-strip-item-${idx}`}
                  onClick={() => {
                    resetZoom();
                    setCurrentIndex(idx);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    isSelected
                      ? 'border-emerald-400 bg-emerald-500/20 text-white'
                      : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {itemIsVideo && <Film className="h-3.5 w-3.5 text-emerald-300" />}
                  <span className="max-w-[120px] truncate">{item.fileName}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {confirmDeleteOpen && activeItem && (
        <ActionConfirmationModal
          testId="lightbox-delete-confirm-modal"
          title={isVideo ? 'Delete Activity Video?' : 'Delete Activity Photo?'}
          entityLabel={`${activeItem.fileName}${activeItem.sizeBytes ? ` (${formatMediaBytes(activeItem.sizeBytes)})` : ''}`}
          description="This attachment will be removed from the activity immediately and can no longer be viewed or streamed. Its stored file copy will also be deleted if not shared by another record."
          confirmButtonLabel={isVideo ? 'Delete Video' : 'Delete Photo'}
          showReasonInput
          isSubmitting={deleteInFlight}
          errorMessage={deleteError}
          onConfirm={handleConfirmDeleteCurrent}
          onCancel={() => {
            if (!deleteInFlight) {
              setConfirmDeleteOpen(false);
              setDeleteError(null);
            }
          }}
        />
      )}
    </div>
  );
}
