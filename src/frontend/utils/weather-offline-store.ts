import type { WeatherDashboardResponseDto } from '../../backend/core-domain/dto/weather-climate.dto';

// ============================================================================
// GC-20: Tenant + User + Location Scoped PWA Offline Weather Cache
// ============================================================================
// Stores the last verified weather dashboard snapshot in browser localStorage
// so farmers with weak or interrupted rural mobile connectivity can still view
// the last saved forecast with a clear offline & timestamp banner.
// NEVER fabricates weather values when no cached snapshot exists.
// ============================================================================

const STORAGE_PREFIX = 'krishisetu_gc20_weather_cache_v1';
const MAX_OFFLINE_CACHE_AGE_MS = 72 * 60 * 60 * 1000; // 72 hours max offline retention

export interface OfflineWeatherCacheRecord {
  readonly tenantId: string;
  readonly userId: string;
  readonly scopeKey: string;
  readonly savedAtIso: string;
  readonly dashboard: WeatherDashboardResponseDto;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildWeatherScopeKey(params: {
  readonly farmId?: string | null;
  readonly plotId?: string | null;
  readonly useManualLocation?: boolean;
}): string {
  if (params.useManualLocation) return 'manual';
  if (params.plotId) return `plot:${params.plotId}`;
  if (params.farmId) return `farm:${params.farmId}`;
  return 'default';
}

function buildStorageKey(
  tenantId: string,
  userId: string,
  scopeKey: string
): string {
  return `${STORAGE_PREFIX}:${tenantId}:${userId}:${scopeKey}`;
}

export function saveOfflineWeatherSnapshot(params: {
  readonly tenantId: string;
  readonly userId: string;
  readonly scopeKey: string;
  readonly dashboard: WeatherDashboardResponseDto;
}): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const record: OfflineWeatherCacheRecord = {
      tenantId: params.tenantId,
      userId: params.userId,
      scopeKey: params.scopeKey,
      savedAtIso: new Date().toISOString(),
      dashboard: params.dashboard,
    };
    storage.setItem(
      buildStorageKey(params.tenantId, params.userId, params.scopeKey),
      JSON.stringify(record)
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadOfflineWeatherSnapshot(params: {
  readonly tenantId: string;
  readonly userId: string;
  readonly scopeKey: string;
}): OfflineWeatherCacheRecord | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(
      buildStorageKey(params.tenantId, params.userId, params.scopeKey)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineWeatherCacheRecord;
    if (
      !parsed ||
      parsed.tenantId !== params.tenantId ||
      parsed.userId !== params.userId ||
      !parsed.dashboard
    ) {
      return null;
    }
    const savedMs = Date.parse(parsed.savedAtIso);
    if (!Number.isFinite(savedMs) || Date.now() - savedMs > MAX_OFFLINE_CACHE_AGE_MS) {
      storage.removeItem(
        buildStorageKey(params.tenantId, params.userId, params.scopeKey)
      );
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearOfflineWeatherSnapshotsForTenant(
  tenantId: string,
  userId: string
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const prefix = `${STORAGE_PREFIX}:${tenantId}:${userId}:`;
    const keysToDelete: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(prefix)) {
        keysToDelete.push(key);
      }
    }
    for (const k of keysToDelete) {
      storage.removeItem(k);
    }
  } catch {
    // Non-fatal
  }
}
