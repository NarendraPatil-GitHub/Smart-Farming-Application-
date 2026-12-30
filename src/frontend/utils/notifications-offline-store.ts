import type { InAppNotificationDto } from '../../backend/core-domain/dto/buyer-marketplace.dto';
import type {
  CreateReminderScheduleRequestDto,
  OfflineSyncOperationItem,
  OfflineSyncResponseDto,
  ReminderScheduleDto,
  SnoozeReminderRequestDto,
  UserNotificationPreferencesDto,
} from '../../backend/core-domain/dto/notifications-reminders.dto';

export type NotificationSyncOrigin = 'SERVER_CONFIRMED' | 'LOCAL_QUEUED';

export interface CachedNotificationsSnapshot {
  readonly tenantId: string;
  readonly userId: string;
  readonly updatedAtIso: string;
  readonly notifications: readonly InAppNotificationDto[];
  readonly reminders: readonly ReminderScheduleDto[];
  readonly preferences: UserNotificationPreferencesDto | null;
}

export interface QueuedOfflineReminderAction {
  readonly clientMutationId: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly operationType: OfflineSyncOperationItem['operationType'];
  readonly queuedAtIso: string;
  readonly reminderId?: string;
  readonly notificationId?: string;
  readonly createPayload?: CreateReminderScheduleRequestDto;
  readonly snoozePayload?: SnoozeReminderRequestDto;
  readonly optimisticSummary: string;
  readonly syncState: 'LOCAL_QUEUED' | 'SYNC_FAILED';
  readonly lastError?: string;
}

const CACHE_KEY_PREFIX = 'krishisetu_gc19_cache_v1_';
const QUEUE_KEY_PREFIX = 'krishisetu_gc19_queue_v1_';
const MAX_CACHED_NOTIFICATIONS = 150;
const MAX_CACHED_REMINDERS = 150;

function getSafeStorage(storageOverride?: Storage | null): Storage | null {
  if (storageOverride !== undefined) {
    return storageOverride;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function buildScopeKey(prefix: string, tenantId: string, userId: string): string {
  return `${prefix}${tenantId}_${userId}`;
}

export function createDeterministicClientMutationId(
  prefix: string,
  uniqueSeed?: string
): string {
  const cleanPrefix =
    prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'gc19';
  if (uniqueSeed && uniqueSeed.trim()) {
    const cleanSeed = uniqueSeed
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    return `${cleanPrefix}_${cleanSeed}`;
  }
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`.slice(0, 96);
}

export function loadCachedNotificationsSnapshot(
  tenantId: string,
  userId: string,
  storageOverride?: Storage | null
): CachedNotificationsSnapshot | null {
  const storage = getSafeStorage(storageOverride);
  if (!storage || !tenantId || !userId) return null;
  try {
    const raw = storage.getItem(buildScopeKey(CACHE_KEY_PREFIX, tenantId, userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedNotificationsSnapshot;
    if (
      !parsed ||
      parsed.tenantId !== tenantId ||
      parsed.userId !== userId ||
      !Array.isArray(parsed.notifications) ||
      !Array.isArray(parsed.reminders)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedNotificationsSnapshot(
  tenantId: string,
  userId: string,
  data: {
    readonly notifications?: readonly InAppNotificationDto[];
    readonly reminders?: readonly ReminderScheduleDto[];
    readonly preferences?: UserNotificationPreferencesDto | null;
  },
  storageOverride?: Storage | null
): CachedNotificationsSnapshot {
  const existing = loadCachedNotificationsSnapshot(
    tenantId,
    userId,
    storageOverride
  );
  const snapshot: CachedNotificationsSnapshot = {
    tenantId,
    userId,
    updatedAtIso: new Date().toISOString(),
    notifications: (
      data.notifications ??
      existing?.notifications ??
      []
    ).slice(0, MAX_CACHED_NOTIFICATIONS),
    reminders: (data.reminders ?? existing?.reminders ?? []).slice(
      0,
      MAX_CACHED_REMINDERS
    ),
    preferences:
      data.preferences !== undefined
        ? data.preferences
        : (existing?.preferences ?? null),
  };

  const storage = getSafeStorage(storageOverride);
  if (storage && tenantId && userId) {
    try {
      storage.setItem(
        buildScopeKey(CACHE_KEY_PREFIX, tenantId, userId),
        JSON.stringify(snapshot)
      );
    } catch {
      // Ignore quota exceeded errors gracefully
    }
  }
  return snapshot;
}

export function loadQueuedOfflineReminderActions(
  tenantId: string,
  userId: string,
  storageOverride?: Storage | null
): readonly QueuedOfflineReminderAction[] {
  const storage = getSafeStorage(storageOverride);
  if (!storage || !tenantId || !userId) return [];
  try {
    const raw = storage.getItem(buildScopeKey(QUEUE_KEY_PREFIX, tenantId, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueuedOfflineReminderAction[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        item.tenantId === tenantId &&
        item.userId === userId &&
        typeof item.clientMutationId === 'string'
    );
  } catch {
    return [];
  }
}

function writeQueuedOfflineReminderActions(
  tenantId: string,
  userId: string,
  items: readonly QueuedOfflineReminderAction[],
  storageOverride?: Storage | null
): readonly QueuedOfflineReminderAction[] {
  const storage = getSafeStorage(storageOverride);
  if (storage && tenantId && userId) {
    try {
      storage.setItem(
        buildScopeKey(QUEUE_KEY_PREFIX, tenantId, userId),
        JSON.stringify(items)
      );
    } catch {
      // Ignore storage failures gracefully
    }
  }
  return items;
}

export function enqueueOfflineReminderAction(
  action: Omit<QueuedOfflineReminderAction, 'syncState'>,
  storageOverride?: Storage | null
): readonly QueuedOfflineReminderAction[] {
  const existing = loadQueuedOfflineReminderActions(
    action.tenantId,
    action.userId,
    storageOverride
  );

  // Deduplicate by clientMutationId AND prevent duplicate offline completion or read actions
  const deduplicated = existing.filter((item) => {
    if (item.clientMutationId === action.clientMutationId) {
      return false;
    }
    if (
      action.operationType === 'COMPLETE_REMINDER' &&
      item.operationType === 'COMPLETE_REMINDER' &&
      action.reminderId &&
      item.reminderId === action.reminderId
    ) {
      return false;
    }
    if (
      action.operationType === 'MARK_NOTIFICATION_READ' &&
      item.operationType === 'MARK_NOTIFICATION_READ' &&
      action.notificationId &&
      item.notificationId === action.notificationId
    ) {
      return false;
    }
    return true;
  });

  const next: QueuedOfflineReminderAction[] = [
    ...deduplicated,
    { ...action, syncState: 'LOCAL_QUEUED' },
  ];

  return writeQueuedOfflineReminderActions(
    action.tenantId,
    action.userId,
    next,
    storageOverride
  );
}

export function removeQueuedOfflineReminderAction(
  tenantId: string,
  userId: string,
  clientMutationId: string,
  storageOverride?: Storage | null
): readonly QueuedOfflineReminderAction[] {
  const existing = loadQueuedOfflineReminderActions(
    tenantId,
    userId,
    storageOverride
  );
  const next = existing.filter(
    (item) => item.clientMutationId !== clientMutationId
  );
  return writeQueuedOfflineReminderActions(
    tenantId,
    userId,
    next,
    storageOverride
  );
}

export function buildSyncPayloadFromQueue(
  queue: readonly QueuedOfflineReminderAction[]
): readonly OfflineSyncOperationItem[] {
  const ops: OfflineSyncOperationItem[] = [];
  for (const item of queue) {
    if (item.operationType === 'CREATE_REMINDER' && item.createPayload) {
      ops.push({
        clientMutationId: item.clientMutationId,
        operationType: 'CREATE_REMINDER',
        payload: {
          ...item.createPayload,
          clientMutationId: item.clientMutationId,
        },
      });
    } else if (item.operationType === 'COMPLETE_REMINDER' && item.reminderId) {
      ops.push({
        clientMutationId: item.clientMutationId,
        operationType: 'COMPLETE_REMINDER',
        reminderId: item.reminderId,
      });
    } else if (item.operationType === 'SNOOZE_REMINDER' && item.reminderId) {
      ops.push({
        clientMutationId: item.clientMutationId,
        operationType: 'SNOOZE_REMINDER',
        reminderId: item.reminderId,
        payload: item.snoozePayload ?? { snoozeMinutes: 60 },
      });
    } else if (
      item.operationType === 'MARK_NOTIFICATION_READ' &&
      item.notificationId
    ) {
      ops.push({
        clientMutationId: item.clientMutationId,
        operationType: 'MARK_NOTIFICATION_READ',
        notificationId: item.notificationId,
      });
    }
  }
  return ops;
}

export function reconcileQueueAfterServerSync(
  tenantId: string,
  userId: string,
  syncResponse: OfflineSyncResponseDto,
  storageOverride?: Storage | null
): {
  readonly remainingQueue: readonly QueuedOfflineReminderAction[];
  readonly appliedMutationIds: readonly string[];
  readonly failedMutationIds: readonly string[];
} {
  const existing = loadQueuedOfflineReminderActions(
    tenantId,
    userId,
    storageOverride
  );
  const resultById = new Map(
    syncResponse.results.map((r) => [r.clientMutationId, r])
  );
  const appliedMutationIds: string[] = [];
  const failedMutationIds: string[] = [];
  const remaining: QueuedOfflineReminderAction[] = [];

  for (const item of existing) {
    const serverOutcome = resultById.get(item.clientMutationId);
    if (!serverOutcome) {
      remaining.push(item);
      continue;
    }
    if (
      serverOutcome.status === 'SYNCED' ||
      serverOutcome.status === 'DUPLICATE_IGNORED'
    ) {
      appliedMutationIds.push(item.clientMutationId);
      continue;
    }
    failedMutationIds.push(item.clientMutationId);
    remaining.push({
      ...item,
      syncState: 'SYNC_FAILED',
      lastError: serverOutcome.message ?? 'Could not synchronize action.',
    });
  }

  const savedRemaining = writeQueuedOfflineReminderActions(
    tenantId,
    userId,
    remaining,
    storageOverride
  );
  return {
    remainingQueue: savedRemaining,
    appliedMutationIds,
    failedMutationIds,
  };
}
