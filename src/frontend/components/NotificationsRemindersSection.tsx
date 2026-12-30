import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Edit3,
  Loader2,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type { InAppNotificationDto } from '../../backend/core-domain/dto/buyer-marketplace.dto';
import type {
  FarmResponseDto,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import type { CropCycleResponseDto } from '../../backend/core-domain/dto/crop-activity.dto';
import {
  ALL_NOTIFICATION_CATEGORIES,
  ESSENTIAL_TRANSACTIONAL_CATEGORIES,
  type CreateReminderScheduleRequestDto,
  type DeviceSubscriptionDto,
  type EnhancedNotificationsListResponseDto,
  type NotificationCategory,
  type NotificationPriority,
  type PwaPermissionState,
  type ReminderRecurrenceType,
  type ReminderScheduleDto,
  type RemindersListResponseDto,
  type UserNotificationPreferencesDto,
} from '../../backend/core-domain/dto/notifications-reminders.dto';
import type {
  ActiveFarmerSession,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import {
  buildSyncPayloadFromQueue,
  createDeterministicClientMutationId,
  enqueueOfflineReminderAction,
  loadCachedNotificationsSnapshot,
  loadQueuedOfflineReminderActions,
  reconcileQueueAfterServerSync,
  removeQueuedOfflineReminderAction,
  saveCachedNotificationsSnapshot,
  type QueuedOfflineReminderAction,
} from '../utils/notifications-offline-store';
import {
  detectPwaPushSupport,
  requestPwaNotificationPermission,
} from '../utils/pwa-push-notifications';

export type NotificationsSubTab = 'NOTIFICATIONS' | 'REMINDERS' | 'PREFERENCES';
type ReminderFilterMode = 'ALL' | 'ACTIVE' | 'TODAY' | 'OVERDUE' | 'COMPLETED';

const SUPPORTED_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
] as const;

const REMINDER_CATEGORIES: readonly NotificationCategory[] = [
  'IRRIGATION_REMINDER',
  'FERTILISER_NUTRIENT_REMINDER',
  'PEST_DISEASE_INSPECTION_REMINDER',
  'HARVEST_READINESS_REMINDER',
  'CROP_CYCLE_REMINDER',
  'FARMING_ACTIVITY_REMINDER',
  'MARKETPLACE_ENQUIRY_QUOTATION',
  'ORDER_DISPATCH_DELIVERY',
  'PAYMENT_REFUND_STATUS',
  'FPO_GROUP_ANNOUNCEMENT',
  'ACCOUNT_SUBSCRIPTION',
];

const RECURRENCE_OPTIONS: readonly ReminderRecurrenceType[] = [
  'NONE',
  'DAILY',
  'WEEKLY',
  'BIWEEKLY',
  'MONTHLY',
  'CUSTOM_DAYS',
];

const PRIORITY_OPTIONS: readonly NotificationPriority[] = [
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT',
];

function getCategoryLabel(
  category: NotificationCategory | undefined,
  t: FarmerTranslations
): string {
  switch (category) {
    case 'CROP_CYCLE_REMINDER':
      return t.gc19CatCropCycle;
    case 'FARMING_ACTIVITY_REMINDER':
      return t.gc19CatFarmingActivity;
    case 'IRRIGATION_REMINDER':
      return t.gc19CatIrrigation;
    case 'FERTILISER_NUTRIENT_REMINDER':
      return t.gc19CatFertiliser;
    case 'PEST_DISEASE_INSPECTION_REMINDER':
      return t.gc19CatPestDisease;
    case 'HARVEST_READINESS_REMINDER':
      return t.gc19CatHarvestReadiness;
    case 'MARKETPLACE_ENQUIRY_QUOTATION':
      return t.gc19CatMarketplace;
    case 'ORDER_DISPATCH_DELIVERY':
      return t.gc19CatOrderDelivery;
    case 'PAYMENT_REFUND_STATUS':
      return t.gc19CatPaymentRefund;
    case 'FPO_GROUP_ANNOUNCEMENT':
      return t.gc19CatFpoGroup;
    case 'WEATHER_CLIMATE_ALERT':
      return t.gc19CatWeatherClimate;
    case 'ACCOUNT_SUBSCRIPTION':
    default:
      return t.gc19CatAccountSubscription;
  }
}

function getPriorityLabel(
  priority: NotificationPriority | undefined,
  t: FarmerTranslations
): string {
  switch (priority) {
    case 'URGENT':
      return t.gc19PriorityUrgent;
    case 'HIGH':
      return t.gc19PriorityHigh;
    case 'LOW':
      return t.gc19PriorityLow;
    case 'NORMAL':
    default:
      return t.gc19PriorityNormal;
  }
}

function getPriorityTextClass(priority: NotificationPriority | undefined): string {
  switch (priority) {
    case 'URGENT':
      return 'text-rose-700 font-semibold';
    case 'HIGH':
      return 'text-amber-800 font-semibold';
    case 'LOW':
      return 'text-slate-500';
    case 'NORMAL':
    default:
      return 'text-emerald-800 font-medium';
  }
}

function getRecurrenceLabel(
  recurrence: ReminderRecurrenceType,
  interval: number,
  t: FarmerTranslations
): string {
  switch (recurrence) {
    case 'DAILY':
      return t.gc19RecurrenceDaily;
    case 'WEEKLY':
      return t.gc19RecurrenceWeekly;
    case 'BIWEEKLY':
      return t.gc19RecurrenceBiweekly;
    case 'MONTHLY':
      return t.gc19RecurrenceMonthly;
    case 'CUSTOM_DAYS':
      return `${t.gc19RecurrenceCustomDays} (${interval})`;
    case 'NONE':
    default:
      return t.gc19RecurrenceNone;
  }
}

function formatDateTimeForUser(
  isoString: string | null | undefined,
  timezone: string,
  locale: SupportedFarmerLocale
): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const intlLocale =
    locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(intlLocale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone || 'Asia/Kolkata',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function toDateKeyInTimezone(
  isoString: string | null | undefined,
  timezone: string
): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timezone || 'Asia/Kolkata',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface NotificationsRemindersSectionProps {
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly isOnline: boolean;
  readonly farms: readonly FarmResponseDto[];
  readonly plots: readonly PlotResponseDto[];
  readonly cropCycles: readonly CropCycleResponseDto[];
  readonly initialSubTab?: NotificationsSubTab;
  readonly onBackToHome?: () => void;
}

export function NotificationsRemindersSection(
  props: NotificationsRemindersSectionProps
) {
  const {
    session,
    apiClient,
    t,
    locale,
    isOnline,
    farms,
    plots,
    cropCycles,
    initialSubTab = 'NOTIFICATIONS',
  } = props;

  const [activeTab, setActiveTab] = useState<NotificationsSubTab>(initialSubTab);

  // Notification centre state
  const [notifData, setNotifData] =
    useState<EnhancedNotificationsListResponseDto | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<
    NotificationCategory | 'ALL'
  >('ALL');
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loadingNotifs, setLoadingNotifs] = useState<boolean>(false);
  const [notifError, setNotifError] = useState<string | null>(null);

  // Reminder state
  const [remindersData, setRemindersData] =
    useState<RemindersListResponseDto | null>(null);
  const [reminderFilter, setReminderFilter] =
    useState<ReminderFilterMode>('ALL');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<
    string | null
  >(null);
  const [loadingReminders, setLoadingReminders] = useState<boolean>(false);
  const [reminderError, setReminderError] = useState<string | null>(null);

  // Create/Edit reminder modal state
  const [reminderModalOpen, setReminderModalOpen] = useState<boolean>(false);
  const [editingReminder, setEditingReminder] =
    useState<ReminderScheduleDto | null>(null);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formCategory, setFormCategory] = useState<NotificationCategory>(
    'IRRIGATION_REMINDER'
  );
  const [formPriority, setFormPriority] =
    useState<NotificationPriority>('NORMAL');
  const [formScheduledAt, setFormScheduledAt] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 2 * 60 * 60 * 1000))
  );
  const [formTimezone, setFormTimezone] = useState<string>('Asia/Kolkata');
  const [formRecurrence, setFormRecurrence] =
    useState<ReminderRecurrenceType>('NONE');
  const [formRecurrenceInterval, setFormRecurrenceInterval] =
    useState<number>(1);
  const [formFarmId, setFormFarmId] = useState<string>('');
  const [formPlotId, setFormPlotId] = useState<string>('');
  const [formCropCycleId, setFormCropCycleId] = useState<string>('');
  const [savingReminder, setSavingReminder] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Preferences & PWA device state
  const [preferences, setPreferences] =
    useState<UserNotificationPreferencesDto | null>(null);
  const [devices, setDevices] = useState<readonly DeviceSubscriptionDto[]>([]);
  const [savingPrefs, setSavingPrefs] = useState<boolean>(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);
  const [pwaSupport, setPwaSupport] = useState(() => detectPwaPushSupport());

  // FPO / Group announcement composer state
  const [showAnnouncementForm, setShowAnnouncementForm] =
    useState<boolean>(false);
  const [announcementTitle, setAnnouncementTitle] = useState<string>('');
  const [announcementBody, setAnnouncementBody] = useState<string>('');
  const [sendingAnnouncement, setSendingAnnouncement] =
    useState<boolean>(false);

  // Offline queue & banner feedback
  const [offlineQueue, setOfflineQueue] = useState<
    readonly QueuedOfflineReminderAction[]
  >(() => loadQueuedOfflineReminderActions(session.tenantId, session.userId));
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const userTimezone = preferences?.timezone || 'Asia/Kolkata';

  // Hydrate cached data immediately for instant offline-safe rendering
  useEffect(() => {
    const cached = loadCachedNotificationsSnapshot(
      session.tenantId,
      session.userId
    );
    if (cached) {
      setNotifData((prev) =>
        prev ?? {
          items: cached.notifications,
          unreadCount: cached.notifications.filter((n) => !n.isRead).length,
          totalCount: cached.notifications.length,
          overdueRemindersCount: cached.reminders.filter((r) => r.isOverdue)
            .length,
          unreadByCategory: {},
          serverTimeIso: cached.updatedAtIso,
        }
      );
      setRemindersData((prev) =>
        prev ?? {
          items: cached.reminders,
          totalCount: cached.reminders.length,
          activeCount: cached.reminders.filter((r) => r.status === 'ACTIVE')
            .length,
          overdueCount: cached.reminders.filter((r) => r.isOverdue).length,
          todayCount: 0,
          completedCount: cached.reminders.filter(
            (r) => r.status === 'COMPLETED'
          ).length,
          quotaSummary: {
            planCode: 'FARMER_FREE',
            currentActiveReminders: cached.reminders.filter(
              (r) => r.status === 'ACTIVE'
            ).length,
            maxActiveReminders: 10,
            remaining: Math.max(
              0,
              10 - cached.reminders.filter((r) => r.status === 'ACTIVE').length
            ),
            atLimit: false,
          },
          serverTimeIso: cached.updatedAtIso,
        }
      );
      if (cached.preferences) {
        setPreferences((prev) => prev ?? cached.preferences);
        setFormTimezone(cached.preferences.timezone || 'Asia/Kolkata');
      }
    }
    setOfflineQueue(
      loadQueuedOfflineReminderActions(session.tenantId, session.userId)
    );
  }, [session.tenantId, session.userId]);

  const fetchNotifications = useCallback(async () => {
    if (!isOnline) return;
    setLoadingNotifs(true);
    setNotifError(null);
    try {
      const res = await apiClient.listNotifications(session, {
        category: selectedCategory === 'ALL' ? undefined : selectedCategory,
        isRead: unreadOnly ? false : undefined,
        search: searchQuery.trim() || undefined,
        limit: 60,
      });
      setNotifData(res);
      if (selectedCategory === 'ALL' && !unreadOnly && !searchQuery.trim()) {
        saveCachedNotificationsSnapshot(session.tenantId, session.userId, {
          notifications: res.items,
        });
      }
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Unable to load notifications.'
      );
    } finally {
      setLoadingNotifs(false);
    }
  }, [
    apiClient,
    isOnline,
    searchQuery,
    selectedCategory,
    session,
    unreadOnly,
  ]);

  const fetchReminders = useCallback(async () => {
    if (!isOnline) return;
    setLoadingReminders(true);
    setReminderError(null);
    try {
      const res = await apiClient.listReminders(session);
      setRemindersData(res);
      saveCachedNotificationsSnapshot(session.tenantId, session.userId, {
        reminders: res.items,
      });
    } catch (err) {
      setReminderError(
        err instanceof Error ? err.message : 'Unable to load reminders.'
      );
    } finally {
      setLoadingReminders(false);
    }
  }, [apiClient, isOnline, session]);

  const fetchPreferencesAndDevices = useCallback(async () => {
    if (!isOnline) return;
    try {
      const [prefRes, devRes] = await Promise.all([
        apiClient.getNotificationPreferences(session),
        apiClient.listNotificationDeviceSubscriptions(session),
      ]);
      setPreferences(prefRes);
      setFormTimezone(prefRes.timezone || 'Asia/Kolkata');
      setDevices(devRes);
      saveCachedNotificationsSnapshot(session.tenantId, session.userId, {
        preferences: prefRes,
      });
    } catch {
      // Keep cached preferences if available
    }
  }, [apiClient, isOnline, session]);

  useEffect(() => {
    void fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    void fetchReminders();
    void fetchPreferencesAndDevices();
  }, [fetchReminders, fetchPreferencesAndDevices]);

  const handleSyncOfflineQueue = useCallback(async () => {
    const currentQueue = loadQueuedOfflineReminderActions(
      session.tenantId,
      session.userId
    );
    if (!isOnline || currentQueue.length === 0) return;
    setSyncingOffline(true);
    try {
      const operations = buildSyncPayloadFromQueue(currentQueue);
      if (operations.length === 0) return;
      const syncRes = await apiClient.syncOfflineReminderOperations(session, {
        operations,
      });
      const reconciled = reconcileQueueAfterServerSync(
        session.tenantId,
        session.userId,
        syncRes
      );
      setOfflineQueue(reconciled.remainingQueue);
      if (reconciled.appliedMutationIds.length > 0) {
        setActionFeedback(
          `${t.gc19SyncStatusServerConfirmed}: ${reconciled.appliedMutationIds.length}`
        );
        await Promise.all([fetchReminders(), fetchNotifications()]);
      }
    } catch (err) {
      setActionFeedback(
        err instanceof Error ? err.message : 'Offline sync will retry shortly.'
      );
    } finally {
      setSyncingOffline(false);
    }
  }, [
    apiClient,
    fetchNotifications,
    fetchReminders,
    isOnline,
    session,
    t.gc19SyncStatusServerConfirmed,
  ]);

  // Automatically sync pending offline actions once connectivity returns
  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && !syncingOffline) {
      void handleSyncOfflineQueue();
    }
  }, [isOnline, offlineQueue.length, syncingOffline, handleSyncOfflineQueue]);

  // Notification read actions (offline-resilient)
  const handleMarkNotificationRead = async (notification: InAppNotificationDto) => {
    if (notification.isRead) return;
    // Optimistically update UI state
    setNotifData((prev) =>
      prev
        ? {
            ...prev,
            unreadCount: Math.max(0, prev.unreadCount - 1),
            items: prev.items.map((item) =>
              item.id === notification.id ? { ...item, isRead: true } : item
            ),
          }
        : prev
    );

    if (!isOnline) {
      const queued = enqueueOfflineReminderAction({
        clientMutationId: createDeterministicClientMutationId(
          'read',
          notification.id
        ),
        tenantId: session.tenantId,
        userId: session.userId,
        operationType: 'MARK_NOTIFICATION_READ',
        queuedAtIso: new Date().toISOString(),
        notificationId: notification.id,
        optimisticSummary:
          notification.localizedTitle?.[locale] ?? notification.title,
      });
      setOfflineQueue(queued);
      setActionFeedback(t.gc19SyncStatusLocalQueued);
      return;
    }

    try {
      await apiClient.markNotificationRead(session, notification.id);
    } catch {
      const queued = enqueueOfflineReminderAction({
        clientMutationId: createDeterministicClientMutationId(
          'read',
          notification.id
        ),
        tenantId: session.tenantId,
        userId: session.userId,
        operationType: 'MARK_NOTIFICATION_READ',
        queuedAtIso: new Date().toISOString(),
        notificationId: notification.id,
        optimisticSummary:
          notification.localizedTitle?.[locale] ?? notification.title,
      });
      setOfflineQueue(queued);
    }
  };

  const handleMarkAllRead = async () => {
    if (!isOnline) return;
    try {
      await apiClient.markAllNotificationsRead(
        session,
        selectedCategory === 'ALL' ? undefined : selectedCategory
      );
      await fetchNotifications();
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Unable to mark notifications read.'
      );
    }
  };

  // Reminder modal helpers
  const openCreateReminderModal = () => {
    setEditingReminder(null);
    setFormTitle('');
    setFormNotes('');
    setFormCategory('IRRIGATION_REMINDER');
    setFormPriority('NORMAL');
    setFormScheduledAt(
      toLocalDateTimeInputValue(new Date(Date.now() + 2 * 60 * 60 * 1000))
    );
    setFormTimezone(userTimezone);
    setFormRecurrence('NONE');
    setFormRecurrenceInterval(1);
    setFormFarmId(farms[0]?.farmId ?? '');
    setFormPlotId('');
    setFormCropCycleId('');
    setFormError(null);
    setReminderModalOpen(true);
  };

  const openEditReminderModal = (reminder: ReminderScheduleDto) => {
    setEditingReminder(reminder);
    setFormTitle(reminder.title);
    setFormNotes(reminder.notes ?? '');
    setFormCategory(reminder.category);
    setFormPriority(reminder.priority);
    const parsedDate = new Date(reminder.nextDueAt ?? reminder.scheduledAt);
    setFormScheduledAt(
      Number.isNaN(parsedDate.getTime())
        ? toLocalDateTimeInputValue(new Date())
        : toLocalDateTimeInputValue(parsedDate)
    );
    setFormTimezone(reminder.timezone || userTimezone);
    setFormRecurrence(reminder.recurrenceType);
    setFormRecurrenceInterval(reminder.recurrenceInterval || 1);
    setFormFarmId(reminder.farmId ?? '');
    setFormPlotId(reminder.plotId ?? '');
    setFormCropCycleId(reminder.cropCycleId ?? '');
    setFormError(null);
    setReminderModalOpen(true);
  };

  const filteredPlotsForForm = useMemo(() => {
    if (!formFarmId) return plots;
    return plots.filter((p) => p.farmId === formFarmId);
  }, [plots, formFarmId]);

  const filteredCropsForForm = useMemo(() => {
    return cropCycles.filter((c) => {
      if (formPlotId && c.plotId !== formPlotId) return false;
      if (formFarmId && c.farmId !== formFarmId) return false;
      return true;
    });
  }, [cropCycles, formFarmId, formPlotId]);

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = formTitle.trim();
    if (cleanTitle.length < 2) {
      setFormError('Please enter a short reminder title.');
      return;
    }
    const scheduledDate = new Date(formScheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      setFormError('Please select a valid date and time.');
      return;
    }

    setSavingReminder(true);
    setFormError(null);

    const payload: CreateReminderScheduleRequestDto = {
      title: cleanTitle,
      notes: formNotes.trim() || null,
      category: formCategory,
      priority: formPriority,
      scheduledAt: scheduledDate.toISOString(),
      timezone: formTimezone || 'Asia/Kolkata',
      recurrenceType: formRecurrence,
      recurrenceInterval:
        formRecurrence === 'CUSTOM_DAYS'
          ? Math.max(1, Math.min(365, formRecurrenceInterval))
          : 1,
      farmId: formFarmId || null,
      plotId: formPlotId || null,
      cropCycleId: formCropCycleId || null,
    };

    try {
      if (editingReminder) {
        await apiClient.updateReminder(session, editingReminder.id, payload);
        setReminderModalOpen(false);
        setActionFeedback(t.gc19SyncStatusServerConfirmed);
        await fetchReminders();
      } else if (!isOnline) {
        const mutationId = createDeterministicClientMutationId('create_rem');
        const nextQueue = enqueueOfflineReminderAction({
          clientMutationId: mutationId,
          tenantId: session.tenantId,
          userId: session.userId,
          operationType: 'CREATE_REMINDER',
          queuedAtIso: new Date().toISOString(),
          createPayload: { ...payload, clientMutationId: mutationId },
          optimisticSummary: cleanTitle,
        });
        setOfflineQueue(nextQueue);
        setReminderModalOpen(false);
        setActionFeedback(t.gc19SyncStatusLocalQueued);
      } else {
        const mutationId = createDeterministicClientMutationId('create_rem');
        await apiClient.createReminder(session, {
          ...payload,
          clientMutationId: mutationId,
        });
        setReminderModalOpen(false);
        setActionFeedback(t.gc19SyncStatusServerConfirmed);
        await Promise.all([fetchReminders(), fetchNotifications()]);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not save reminder.'
      );
    } finally {
      setSavingReminder(false);
    }
  };

  const handleSnoozeReminder = async (
    reminder: ReminderScheduleDto,
    snoozeMinutes: number
  ) => {
    if (!isOnline) {
      const nextQueue = enqueueOfflineReminderAction({
        clientMutationId: createDeterministicClientMutationId('snooze'),
        tenantId: session.tenantId,
        userId: session.userId,
        operationType: 'SNOOZE_REMINDER',
        queuedAtIso: new Date().toISOString(),
        reminderId: reminder.id,
        snoozePayload: { snoozeMinutes },
        optimisticSummary: reminder.title,
      });
      setOfflineQueue(nextQueue);
      setActionFeedback(t.gc19SyncStatusLocalQueued);
      return;
    }
    try {
      await apiClient.snoozeReminder(session, reminder.id, { snoozeMinutes });
      setActionFeedback(t.gc19SyncStatusServerConfirmed);
      await fetchReminders();
    } catch (err) {
      setReminderError(
        err instanceof Error ? err.message : 'Unable to snooze reminder.'
      );
    }
  };

  const handleCompleteReminder = async (reminder: ReminderScheduleDto) => {
    const completionKey = createDeterministicClientMutationId(
      'complete',
      `${reminder.id}_${reminder.currentOccurrence?.id ?? 'cur'}`
    );
    if (!isOnline) {
      const nextQueue = enqueueOfflineReminderAction({
        clientMutationId: completionKey,
        tenantId: session.tenantId,
        userId: session.userId,
        operationType: 'COMPLETE_REMINDER',
        queuedAtIso: new Date().toISOString(),
        reminderId: reminder.id,
        optimisticSummary: reminder.title,
      });
      setOfflineQueue(nextQueue);
      setActionFeedback(t.gc19SyncStatusLocalQueued);
      return;
    }
    try {
      await apiClient.completeReminder(session, reminder.id, {
        completionIdempotencyKey: completionKey,
      });
      setActionFeedback(t.gc19SyncStatusServerConfirmed);
      await Promise.all([fetchReminders(), fetchNotifications()]);
    } catch (err) {
      setReminderError(
        err instanceof Error ? err.message : 'Unable to complete reminder.'
      );
    }
  };

  const handleDeleteReminder = async (reminder: ReminderScheduleDto) => {
    if (!isOnline) return;
    try {
      await apiClient.deleteReminder(session, reminder.id);
      await fetchReminders();
    } catch (err) {
      setReminderError(
        err instanceof Error ? err.message : 'Unable to delete reminder.'
      );
    }
  };

  const handleEnablePwaPush = async () => {
    setPrefsNotice(null);
    const result = await requestPwaNotificationPermission();
    setPwaSupport(detectPwaPushSupport());

    const nextPermission: PwaPermissionState = result.permissionState;
    const pwaEnabled = nextPermission === 'GRANTED';

    if (isOnline) {
      try {
        if (pwaEnabled && result.subscription?.endpointUrl) {
          await apiClient.registerNotificationDeviceSubscription(session, {
            endpointUrl: result.subscription.endpointUrl,
            p256dhKey: result.subscription.p256dhKey ?? 'browser-notification-key',
            authSecret: result.subscription.authSecret ?? 'browser-auth-token',
            deviceLabel: result.subscription.deviceLabel,
            permissionState: 'GRANTED',
          });
        }
        const updated = await apiClient.updateNotificationPreferences(session, {
          pwaPushEnabled: pwaEnabled,
          pwaPermissionState: nextPermission,
        });
        setPreferences(updated);
        const refreshedDevices =
          await apiClient.listNotificationDeviceSubscriptions(session);
        setDevices(refreshedDevices);
      } catch (err) {
        setPrefsNotice(
          err instanceof Error
            ? err.message
            : 'Saved browser preference locally.'
        );
      }
    }

    if (nextPermission === 'DENIED') {
      setPrefsNotice(t.gc19PwaStatusDenied);
    } else if (nextPermission === 'UNSUPPORTED') {
      setPrefsNotice(t.gc19PwaStatusUnsupported);
    } else if (nextPermission === 'GRANTED') {
      setPrefsNotice(t.gc19PwaStatusGranted);
    }
  };

  const handleSavePreferences = async () => {
    if (!preferences || !isOnline) return;
    setSavingPrefs(true);
    setPrefsNotice(null);
    try {
      const updated = await apiClient.updateNotificationPreferences(session, {
        timezone: preferences.timezone,
        preferredLocale: locale,
        inAppEnabled: preferences.inAppEnabled,
        pwaPushEnabled: preferences.pwaPushEnabled,
        pwaPermissionState: pwaSupport.permissionState,
        quietHoursEnabled: preferences.quietHoursEnabled,
        quietHoursStart: preferences.quietHoursEnabled
          ? (preferences.quietHoursStart || '22:00')
          : null,
        quietHoursEnd: preferences.quietHoursEnabled
          ? (preferences.quietHoursEnd || '06:00')
          : null,
        categoryPreferences: preferences.categoryPreferences,
      });
      setPreferences(updated);
      setPrefsNotice(t.gc19SyncStatusServerConfirmed);
      saveCachedNotificationsSnapshot(session.tenantId, session.userId, {
        preferences: updated,
      });
    } catch (err) {
      setPrefsNotice(
        err instanceof Error ? err.message : 'Unable to save settings.'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleRevokeDevice = async (subscriptionId: string) => {
    if (!isOnline) return;
    try {
      await apiClient.revokeNotificationDeviceSubscription(
        session,
        subscriptionId
      );
      setDevices((prev) => prev.filter((d) => d.id !== subscriptionId));
    } catch {
      // Non-fatal
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !announcementTitle.trim() || !announcementBody.trim()) {
      return;
    }
    setSendingAnnouncement(true);
    try {
      await apiClient.broadcastFpoAnnouncement(session, {
        titleEn: announcementTitle.trim(),
        bodyEn: announcementBody.trim(),
        priority: 'HIGH',
        idempotencyKey: createDeterministicClientMutationId('fpo_ann'),
      });
      setAnnouncementTitle('');
      setAnnouncementBody('');
      setShowAnnouncementForm(false);
      setActionFeedback(t.gc19SyncStatusServerConfirmed);
      await fetchNotifications();
    } catch (err) {
      setNotifError(
        err instanceof Error ? err.message : 'Unable to post announcement.'
      );
    } finally {
      setSendingAnnouncement(false);
    }
  };

  // Calendar 7-day strip centered around today
  const calendarDays = useMemo(() => {
    const days: { dateKey: string; label: string; dayNum: string }[] = [];
    const base = new Date();
    const intlLocale =
      locale === 'hi' ? 'hi-IN' : locale === 'mr' ? 'mr-IN' : 'en-IN';
    for (let offset = -1; offset <= 6; offset += 1) {
      const d = new Date(base.getTime() + offset * 24 * 60 * 60 * 1000);
      const dateKey = toDateKeyInTimezone(d.toISOString(), userTimezone);
      const weekday = new Intl.DateTimeFormat(intlLocale, {
        weekday: 'short',
        timeZone: userTimezone,
      }).format(d);
      const dayNum = new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        timeZone: userTimezone,
      }).format(d);
      days.push({ dateKey, label: weekday, dayNum });
    }
    return days;
  }, [locale, userTimezone]);

  const todayDateKey = useMemo(
    () => toDateKeyInTimezone(new Date().toISOString(), userTimezone),
    [userTimezone]
  );

  // Locally queued reminder completions / reads for visual clarity
  const queuedReadNotifIds = useMemo(
    () =>
      new Set(
        offlineQueue
          .filter((q) => q.operationType === 'MARK_NOTIFICATION_READ')
          .map((q) => q.notificationId)
          .filter(Boolean)
      ),
    [offlineQueue]
  );

  const queuedCompleteReminderIds = useMemo(
    () =>
      new Set(
        offlineQueue
          .filter((q) => q.operationType === 'COMPLETE_REMINDER')
          .map((q) => q.reminderId)
          .filter(Boolean)
      ),
    [offlineQueue]
  );

  const queuedCreateReminders = useMemo(
    () =>
      offlineQueue.filter(
        (q) => q.operationType === 'CREATE_REMINDER' && q.createPayload
      ),
    [offlineQueue]
  );

  const visibleReminders = useMemo(() => {
    const items = remindersData?.items ?? [];
    return items.filter((r) => {
      if (reminderFilter === 'OVERDUE' && !r.isOverdue) return false;
      if (reminderFilter === 'ACTIVE' && r.status !== 'ACTIVE') return false;
      if (reminderFilter === 'COMPLETED' && r.status !== 'COMPLETED')
        return false;
      if (reminderFilter === 'TODAY') {
        const dueKey = toDateKeyInTimezone(
          r.nextDueAt ?? r.scheduledAt,
          r.timezone || userTimezone
        );
        if (dueKey !== todayDateKey) return false;
      }
      if (selectedCalendarDate) {
        const dueKey = toDateKeyInTimezone(
          r.nextDueAt ?? r.scheduledAt,
          r.timezone || userTimezone
        );
        if (dueKey !== selectedCalendarDate) return false;
      }
      return true;
    });
  }, [
    reminderFilter,
    remindersData?.items,
    selectedCalendarDate,
    todayDateKey,
    userTimezone,
  ]);

  const visibleNotifications = useMemo(() => {
    const items = notifData?.items ?? [];
    if (isOnline) return items;
    const q = searchQuery.trim().toLowerCase();
    return items.filter((n) => {
      if (selectedCategory !== 'ALL' && n.category !== selectedCategory) {
        return false;
      }
      if (unreadOnly && (n.isRead || queuedReadNotifIds.has(n.id))) {
        return false;
      }
      if (q) {
        const title = (n.localizedTitle?.[locale] ?? n.title).toLowerCase();
        const body = (n.localizedBody?.[locale] ?? n.body).toLowerCase();
        return title.includes(q) || body.includes(q);
      }
      return true;
    });
  }, [
    isOnline,
    locale,
    notifData?.items,
    queuedReadNotifIds,
    searchQuery,
    selectedCategory,
    unreadOnly,
  ]);

  const unreadCount = notifData?.unreadCount ?? 0;
  const overdueCount =
    remindersData?.overdueCount ?? notifData?.overdueRemindersCount ?? 0;
  const quotaSummary = remindersData?.quotaSummary;

  return (
    <section
      data-testid="gc19-notifications-reminders-section"
      className="space-y-5 pb-20 md:pb-8"
    >
      {/* Header & Summary Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {t.gc19Title}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{t.gc19Subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="gc19-add-reminder-btn"
              onClick={openCreateReminderModal}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900"
            >
              <Plus className="h-4 w-4" />
              <span>{t.gc19AddReminderButton}</span>
            </button>
          </div>
        </div>

        {/* Key Numeric Summary */}
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-left">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {t.gc19UnreadCountLabel}
            </p>
            <p
              data-testid="gc19-unread-total"
              className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums"
            >
              {unreadCount}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">
              {t.gc19FilterOverdue}
            </p>
            <p
              data-testid="gc19-overdue-total"
              className={`mt-0.5 text-lg font-bold tabular-nums ${
                overdueCount > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {overdueCount}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">
              {t.gc19QuotaUsageLabel}
            </p>
            <p
              data-testid="gc19-quota-summary"
              className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums"
            >
              {quotaSummary
                ? `${quotaSummary.currentActiveReminders}/${quotaSummary.maxActiveReminders}`
                : '—'}
            </p>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div
          role="tablist"
          aria-label={t.gc19Title}
          className="mt-4 flex gap-2 border-t border-slate-100 pt-4 overflow-x-auto"
        >
          {(
            [
              {
                id: 'NOTIFICATIONS',
                label: t.gc19TabNotifications,
                icon: Bell,
                count: unreadCount > 0 ? unreadCount : undefined,
              },
              {
                id: 'REMINDERS',
                label: t.gc19TabReminders,
                icon: Calendar,
                count: overdueCount > 0 ? overdueCount : undefined,
              },
              {
                id: 'PREFERENCES',
                label: t.gc19TabPreferences,
                icon: Settings,
                count: undefined,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`gc19-tab-${tab.id.toLowerCase()}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? 'bg-emerald-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="ml-1 text-xs font-bold tabular-nums opacity-90">
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Offline / Pending Queue Banner */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div
          data-testid="gc19-offline-sync-banner"
          className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
            <div>
              <p className="font-semibold">
                {!isOnline
                  ? t.gc19OfflineBannerText
                  : `${t.gc19PendingQueueBannerText} (${offlineQueue.length})`}
              </p>
            </div>
          </div>
          {isOnline && offlineQueue.length > 0 && (
            <button
              type="button"
              data-testid="gc19-sync-now-btn"
              disabled={syncingOffline}
              onClick={() => void handleSyncOfflineQueue()}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-950 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingOffline ? 'animate-spin' : ''}`}
              />
              <span>
                {syncingOffline ? t.gc19SyncingLabel : t.gc19SyncNowButton}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Overdue Alert Banner */}
      {overdueCount > 0 && activeTab === 'NOTIFICATIONS' && (
        <div
          data-testid="gc19-overdue-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-rose-700" />
            <span>
              {t.gc19OverdueAlertBanner} ({overdueCount})
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab('REMINDERS');
              setReminderFilter('OVERDUE');
            }}
            className="min-h-[36px] rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
          >
            {t.gc19FilterOverdue}
          </button>
        </div>
      )}

      {/* Action Feedback Line */}
      {actionFeedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            {actionFeedback}
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setActionFeedback(null)}
            className="text-emerald-800 hover:text-emerald-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ====================================================================
          TAB 1: IN-APP NOTIFICATION CENTRE
          ==================================================================== */}
      {activeTab === 'NOTIFICATIONS' && (
        <div className="space-y-4">
          {/* Search + Read Filter + Actions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  data-testid="gc19-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.gc19SearchPlaceholder}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="gc19-filter-all-btn"
                  onClick={() => setUnreadOnly(false)}
                  className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold ${
                    !unreadOnly
                      ? 'bg-emerald-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {t.gc19FilterAll}
                </button>
                <button
                  type="button"
                  data-testid="gc19-filter-unread-btn"
                  onClick={() => setUnreadOnly(true)}
                  className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold ${
                    unreadOnly
                      ? 'bg-emerald-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {t.gc19FilterUnread} ({unreadCount})
                </button>
                {unreadCount > 0 && isOnline && (
                  <button
                    type="button"
                    data-testid="gc19-mark-all-read-btn"
                    onClick={() => void handleMarkAllRead()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-3.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                  >
                    <CheckCheck className="h-4 w-4" />
                    <span>{t.gc19MarkAllRead}</span>
                  </button>
                )}
              </div>
            </div>

            {/* 11 Category Filter Buttons */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                data-testid="gc19-cat-filter-ALL"
                onClick={() => setSelectedCategory('ALL')}
                className={`min-h-[38px] shrink-0 rounded-lg px-3 text-xs font-semibold transition ${
                  selectedCategory === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.gc19FilterAll}
              </button>
              {ALL_NOTIFICATION_CATEGORIES.map((cat) => {
                const catUnread = notifData?.unreadByCategory?.[cat] ?? 0;
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`gc19-cat-filter-${cat}`}
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[38px] shrink-0 rounded-lg px-3 text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-800 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {getCategoryLabel(cat, t)}
                    {catUnread > 0 ? ` (${catUnread})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notification Error / Loading / Empty / List */}
          {notifError && (
            <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <span>{notifError}</span>
              <button
                type="button"
                onClick={() => void fetchNotifications()}
                className="min-h-[38px] rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white"
              >
                {t.gc19RetryLoadLabel}
              </button>
            </div>
          )}

          {loadingNotifs && visibleNotifications.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span>{t.gc19LoadingLabel}</span>
            </div>
          ) : visibleNotifications.length === 0 ? (
            <div
              data-testid="gc19-empty-notifications"
              className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600"
            >
              <Bell className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p>{t.gc19EmptyNotifications}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleNotifications.map((notif) => {
                const title = notif.localizedTitle?.[locale] ?? notif.title;
                const body = notif.localizedBody?.[locale] ?? notif.body;
                const isLocallyQueuedRead = queuedReadNotifIds.has(notif.id);
                const effectivelyRead = notif.isRead || isLocallyQueuedRead;

                return (
                  <article
                    key={notif.id}
                    data-testid={`gc19-notification-card-${notif.id}`}
                    className={`rounded-2xl border p-4 transition ${
                      effectivelyRead
                        ? 'border-slate-200 bg-white'
                        : 'border-emerald-300 bg-emerald-50/50'
                    }`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-semibold text-slate-700">
                            {getCategoryLabel(
                              notif.category as NotificationCategory | undefined,
                              t
                            )}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className={getPriorityTextClass(notif.priority)}>
                            {getPriorityLabel(notif.priority, t)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            {isLocallyQueuedRead ? (
                              <>
                                <CloudOff className="h-3.5 w-3.5 text-amber-700" />
                                <span className="text-amber-800 font-medium">
                                  {t.gc19SyncStatusLocalQueued}
                                </span>
                              </>
                            ) : (
                              <>
                                <Cloud className="h-3.5 w-3.5 text-emerald-700" />
                                <span>{t.gc19SyncStatusServerConfirmed}</span>
                              </>
                            )}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {title}
                        </h3>
                        <p className="text-sm leading-relaxed text-slate-700">
                          {body}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatDateTimeForUser(
                            notif.createdAt,
                            userTimezone,
                            locale
                          )}
                        </p>
                      </div>

                      {!effectivelyRead && (
                        <button
                          type="button"
                          data-testid={`gc19-mark-read-btn-${notif.id}`}
                          onClick={() => void handleMarkNotificationRead(notif)}
                          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>{t.gc19MarkRead}</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* FPO / Workspace Group Announcement Composer */}
          {isOnline && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <button
                type="button"
                data-testid="gc19-toggle-announcement-form-btn"
                onClick={() => setShowAnnouncementForm((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-semibold text-slate-900"
              >
                <span className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-emerald-800" />
                  {t.gc19FpoAnnouncementTitle}
                </span>
                <span className="text-xs text-emerald-800">
                  {showAnnouncementForm ? '−' : '+'}
                </span>
              </button>
              {showAnnouncementForm && (
                <form
                  onSubmit={(e) => void handleSendAnnouncement(e)}
                  className="mt-3 space-y-3 border-t border-slate-100 pt-3"
                >
                  <input
                    type="text"
                    required
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                    placeholder={t.gc19FpoAnnouncementHeadingPlaceholder}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <textarea
                    required
                    rows={3}
                    value={announcementBody}
                    onChange={(e) => setAnnouncementBody(e.target.value)}
                    placeholder={t.gc19FpoAnnouncementBodyPlaceholder}
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingAnnouncement}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                  >
                    {sendingAnnouncement && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    <span>{t.gc19SendAnnouncementButton}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 2: SMART REMINDERS & CALENDAR VIEW
          ==================================================================== */}
      {activeTab === 'REMINDERS' && (
        <div className="space-y-4">
          {/* Quota Meter (GC-17 Integration) */}
          {quotaSummary && (
            <div
              data-testid="gc19-reminder-quota-card"
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  {t.gc19QuotaUsageLabel} ({quotaSummary.planCode})
                </span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {quotaSummary.currentActiveReminders} /{' '}
                  {quotaSummary.maxActiveReminders}
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${
                    quotaSummary.atLimit ? 'bg-rose-600' : 'bg-emerald-700'
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (quotaSummary.currentActiveReminders /
                          Math.max(1, quotaSummary.maxActiveReminders)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
              {quotaSummary.atLimit && (
                <p className="mt-2 text-xs font-medium text-rose-700">
                  {t.gc19QuotaLimitReachedNotice}
                </p>
              )}
            </div>
          )}

          {/* Calendar Strip + Status Filter */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {t.gc19CalendarStripTitle} ({userTimezone})
              </h2>
              {selectedCalendarDate && (
                <button
                  type="button"
                  onClick={() => setSelectedCalendarDate(null)}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  {t.gc19AllDatesButton}
                </button>
              )}
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCalendarDate(null)}
                className={`min-h-[54px] shrink-0 rounded-xl px-3 text-xs font-semibold ${
                  selectedCalendarDate === null
                    ? 'bg-emerald-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.gc19AllDatesButton}
              </button>
              {calendarDays.map((day) => {
                const selected = selectedCalendarDate === day.dateKey;
                const isToday = day.dateKey === todayDateKey;
                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() =>
                      setSelectedCalendarDate(selected ? null : day.dateKey)
                    }
                    className={`flex min-h-[54px] min-w-[54px] shrink-0 flex-col items-center justify-center rounded-xl px-2.5 text-xs font-semibold ${
                      selected
                        ? 'bg-emerald-800 text-white'
                        : isToday
                          ? 'border border-emerald-400 bg-emerald-50 text-emerald-950'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span className="text-[11px] opacity-80">{day.label}</span>
                    <span className="text-sm font-bold tabular-nums">
                      {day.dayNum}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              {(
                [
                  { id: 'ALL', label: t.gc19FilterAll },
                  { id: 'ACTIVE', label: t.gc19FilterUpcoming },
                  { id: 'TODAY', label: t.gc19FilterToday },
                  { id: 'OVERDUE', label: t.gc19FilterOverdue },
                  { id: 'COMPLETED', label: t.gc19FilterCompleted },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`gc19-reminder-filter-${f.id.toLowerCase()}`}
                  onClick={() => setReminderFilter(f.id)}
                  className={`min-h-[40px] rounded-xl px-3.5 text-xs font-semibold ${
                    reminderFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {reminderError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              {reminderError}
            </div>
          )}

          {/* Locally Queued Offline Reminders (Clearly Distinguished from Server-Confirmed) */}
          {queuedCreateReminders.length > 0 && (
            <div className="space-y-2">
              {queuedCreateReminders.map((q) => (
                <article
                  key={q.clientMutationId}
                  data-testid={`gc19-local-queued-reminder-${q.clientMutationId}`}
                  className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                        <CloudOff className="h-3.5 w-3.5" />
                        <span>{t.gc19SyncStatusLocalQueued}</span>
                      </p>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">
                        {q.createPayload?.title ?? q.optimisticSummary}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-700 tabular-nums">
                        {formatDateTimeForUser(
                          q.createPayload?.scheduledAt,
                          q.createPayload?.timezone || userTimezone,
                          locale
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = removeQueuedOfflineReminderAction(
                          session.tenantId,
                          session.userId,
                          q.clientMutationId
                        );
                        setOfflineQueue(updated);
                      }}
                      className="min-h-[38px] rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-semibold text-amber-950"
                    >
                      {t.gc19DeleteButton}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Server-Confirmed Reminders List */}
          {loadingReminders && visibleReminders.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
              <span>{t.gc19LoadingLabel}</span>
            </div>
          ) : visibleReminders.length === 0 &&
            queuedCreateReminders.length === 0 ? (
            <div
              data-testid="gc19-empty-reminders"
              className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600"
            >
              <Calendar className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p>{t.gc19EmptyReminders}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleReminders.map((reminder) => {
                const pendingOfflineComplete = queuedCompleteReminderIds.has(
                  reminder.id
                );
                const contextParts = [
                  reminder.farmName,
                  reminder.plotName,
                  reminder.cropName,
                ].filter(Boolean);

                return (
                  <article
                    key={reminder.id}
                    data-testid={`gc19-reminder-card-${reminder.id}`}
                    className={`rounded-2xl border p-4 ${
                      reminder.isOverdue && !pendingOfflineComplete
                        ? 'border-rose-300 bg-rose-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-col gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-semibold text-slate-700">
                            {getCategoryLabel(reminder.category, t)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className={getPriorityTextClass(reminder.priority)}>
                            {getPriorityLabel(reminder.priority, t)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            {pendingOfflineComplete ? (
                              <>
                                <CloudOff className="h-3.5 w-3.5 text-amber-700" />
                                <span className="font-medium text-amber-800">
                                  {t.gc19SyncStatusLocalQueued}
                                </span>
                              </>
                            ) : (
                              <>
                                <Cloud className="h-3.5 w-3.5 text-emerald-700" />
                                <span>{t.gc19SyncStatusServerConfirmed}</span>
                              </>
                            )}
                          </span>
                          {reminder.isOverdue && !pendingOfflineComplete && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="font-bold text-rose-700">
                                {t.gc19FilterOverdue}
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="mt-1 text-base font-bold text-slate-900">
                          {reminder.title}
                        </h3>
                        {reminder.notes && (
                          <p className="mt-1 text-sm text-slate-600">
                            {reminder.notes}
                          </p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {formatDateTimeForUser(
                              reminder.nextDueAt ?? reminder.scheduledAt,
                              reminder.timezone || userTimezone,
                              locale
                            )}
                          </span>
                          <span>
                            {getRecurrenceLabel(
                              reminder.recurrenceType,
                              reminder.recurrenceInterval,
                              t
                            )}
                          </span>
                          {contextParts.length > 0 && (
                            <span className="font-medium text-emerald-900">
                              {contextParts.join(' / ')}
                            </span>
                          )}
                        </div>
                      </div>

                      {reminder.status !== 'COMPLETED' &&
                        !pendingOfflineComplete && (
                          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                            <button
                              type="button"
                              data-testid={`gc19-complete-btn-${reminder.id}`}
                              onClick={() => void handleCompleteReminder(reminder)}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{t.gc19MarkCompleteButton}</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`gc19-snooze-1h-btn-${reminder.id}`}
                              onClick={() => void handleSnoozeReminder(reminder, 60)}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span>{t.gc19Snooze1HourButton}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleSnoozeReminder(reminder, 24 * 60)
                              }
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <span>{t.gc19SnoozeTomorrowButton}</span>
                            </button>
                            {isOnline && (
                              <>
                                <button
                                  type="button"
                                  data-testid={`gc19-edit-btn-${reminder.id}`}
                                  onClick={() => openEditReminderModal(reminder)}
                                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>{t.gc19EditButton}</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid={`gc19-delete-btn-${reminder.id}`}
                                  onClick={() => void handleDeleteReminder(reminder)}
                                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>{t.gc19DeleteButton}</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 3: NOTIFICATION PREFERENCES & PWA PUSH MANAGEMENT
          ==================================================================== */}
      {activeTab === 'PREFERENCES' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
            <h2 className="font-display text-base font-bold text-slate-900">
              {t.gc19PreferencesTitle}
            </h2>

            {prefsNotice && (
              <div
                data-testid="gc19-prefs-notice"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
              >
                {prefsNotice}
              </div>
            )}

            {/* Timezone */}
            <div>
              <label
                htmlFor="gc19-pref-timezone"
                className="block text-xs font-semibold text-slate-700"
              >
                {t.gc19ReminderTimezoneLabel}
              </label>
              <select
                id="gc19-pref-timezone"
                value={preferences?.timezone ?? 'Asia/Kolkata'}
                onChange={(e) =>
                  setPreferences((prev) =>
                    prev ? { ...prev, timezone: e.target.value } : prev
                  )
                }
                className="mt-1.5 min-h-[44px] w-full max-w-xs rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                {SUPPORTED_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            {/* In-App Channel */}
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <span className="text-sm font-semibold text-slate-900">
                {t.gc19InAppChannelLabel}
              </span>
              <input
                type="checkbox"
                checked={preferences?.inAppEnabled ?? true}
                onChange={(e) =>
                  setPreferences((prev) =>
                    prev ? { ...prev, inAppEnabled: e.target.checked } : prev
                  )
                }
                className="h-5 w-5 accent-emerald-800"
              />
            </label>

            {/* Browser PWA Push (Optional with graceful fallback) */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {t.gc19PwaPushChannelLabel}
                  </p>
                  <p
                    data-testid="gc19-pwa-permission-status"
                    className="mt-0.5 text-xs text-slate-600"
                  >
                    {pwaSupport.permissionState === 'GRANTED'
                      ? t.gc19PwaStatusGranted
                      : pwaSupport.permissionState === 'DENIED'
                        ? t.gc19PwaStatusDenied
                        : pwaSupport.permissionState === 'UNSUPPORTED'
                          ? t.gc19PwaStatusUnsupported
                          : t.gc19PwaStatusDefault}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="gc19-enable-pwa-btn"
                  onClick={() => void handleEnablePwaPush()}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                >
                  {pwaSupport.permissionState === 'DENIED' ? (
                    <BellOff className="h-4 w-4" />
                  ) : (
                    <Smartphone className="h-4 w-4" />
                  )}
                  <span>{t.gc19PwaEnableButton}</span>
                </button>
              </div>
              <p className="text-xs text-slate-500">{t.gc19PwaFallbackHint}</p>
            </div>

            {/* Email & SMS Disabled-by-Default Notice */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                {t.gc19EmailSmsDisabledTitle}
              </p>
              <p className="mt-1">{t.gc19EmailSmsDisabledNotice}</p>
            </div>

            {/* Quiet Hours */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
                <span className="text-sm font-semibold text-slate-900">
                  {t.gc19QuietHoursLabel}
                </span>
                <input
                  type="checkbox"
                  checked={preferences?.quietHoursEnabled ?? false}
                  onChange={(e) =>
                    setPreferences((prev) =>
                      prev
                        ? {
                            ...prev,
                            quietHoursEnabled: e.target.checked,
                            quietHoursStart: prev.quietHoursStart || '22:00',
                            quietHoursEnd: prev.quietHoursEnd || '06:00',
                          }
                        : prev
                    )
                  }
                  className="h-5 w-5 accent-emerald-800"
                />
              </label>
              {preferences?.quietHoursEnabled && (
                <div className="grid grid-cols-2 gap-3 max-w-sm">
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      {t.gc19QuietHoursStartLabel}
                    </label>
                    <input
                      type="time"
                      value={preferences.quietHoursStart ?? '22:00'}
                      onChange={(e) =>
                        setPreferences((prev) =>
                          prev
                            ? { ...prev, quietHoursStart: e.target.value }
                            : prev
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600">
                      {t.gc19QuietHoursEndLabel}
                    </label>
                    <input
                      type="time"
                      value={preferences.quietHoursEnd ?? '06:00'}
                      onChange={(e) =>
                        setPreferences((prev) =>
                          prev
                            ? { ...prev, quietHoursEnd: e.target.value }
                            : prev
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Category Preferences */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <h3 className="text-sm font-bold text-slate-900">
                {t.gc19CategoryPreferencesTitle}
              </h3>
              <div className="divide-y divide-slate-100">
                {ALL_NOTIFICATION_CATEGORIES.map((cat) => {
                  const isEssential =
                    ESSENTIAL_TRANSACTIONAL_CATEGORIES.has(cat);
                  const checked = isEssential
                    ? true
                    : (preferences?.categoryPreferences?.[cat] ?? true);
                  return (
                    <label
                      key={cat}
                      className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-2"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {getCategoryLabel(cat, t)}
                        </p>
                        {isEssential && (
                          <p className="inline-flex items-center gap-1 text-xs text-emerald-800">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>{t.gc19EssentialAlwaysOnLabel}</span>
                          </p>
                        )}
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isEssential}
                        onChange={(e) =>
                          setPreferences((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  categoryPreferences: {
                                    ...prev.categoryPreferences,
                                    [cat]: e.target.checked,
                                  },
                                }
                              : prev
                          )
                        }
                        className="h-5 w-5 accent-emerald-800 disabled:opacity-60"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              data-testid="gc19-save-prefs-btn"
              disabled={savingPrefs || !isOnline}
              onClick={() => void handleSavePreferences()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {savingPrefs && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t.gc19SavePreferencesButton}</span>
            </button>
          </div>

          {/* Registered Browser Push Devices */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">
              {t.gc19RegisteredDevicesTitle}
            </h3>
            {devices.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                {t.gc19NoDevicesRegistered}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {devices.map((dev) => (
                  <li
                    key={dev.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {dev.deviceLabel || dev.endpointHost}
                      </p>
                      <p className="text-slate-500">{dev.endpointHost}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeDevice(dev.id)}
                      className="min-h-[38px] rounded-lg border border-rose-200 px-3 font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      {t.gc19RevokeDeviceButton}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          CREATE / EDIT REMINDER MODAL
          ==================================================================== */}
      {reminderModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="gc19-reminder-modal"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingReminder
                  ? t.gc19EditReminderTitle
                  : t.gc19CreateReminderTitle}
              </h2>
              <button
                type="button"
                aria-label={t.gc19CancelButton}
                onClick={() => setReminderModalOpen(false)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveReminder(e)}
              className="mt-4 space-y-4"
            >
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.gc19ReminderTitleLabel} *
                </label>
                <input
                  type="text"
                  required
                  data-testid="gc19-form-title"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t.gc19ReminderTitlePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderCategoryLabel}
                  </label>
                  <select
                    data-testid="gc19-form-category"
                    value={formCategory}
                    onChange={(e) =>
                      setFormCategory(e.target.value as NotificationCategory)
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    {REMINDER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {getCategoryLabel(cat, t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderPriorityLabel}
                  </label>
                  <select
                    data-testid="gc19-form-priority"
                    value={formPriority}
                    onChange={(e) =>
                      setFormPriority(e.target.value as NotificationPriority)
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {getPriorityLabel(p, t)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderDateTimeLabel} *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    data-testid="gc19-form-datetime"
                    value={formScheduledAt}
                    onChange={(e) => setFormScheduledAt(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderTimezoneLabel}
                  </label>
                  <select
                    value={formTimezone}
                    onChange={(e) => setFormTimezone(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    {SUPPORTED_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderRecurrenceLabel}
                  </label>
                  <select
                    data-testid="gc19-form-recurrence"
                    value={formRecurrence}
                    onChange={(e) =>
                      setFormRecurrence(
                        e.target.value as ReminderRecurrenceType
                      )
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                  >
                    {RECURRENCE_OPTIONS.map((rec) => (
                      <option key={rec} value={rec}>
                        {getRecurrenceLabel(rec, formRecurrenceInterval, t)}
                      </option>
                    ))}
                  </select>
                </div>
                {formRecurrence === 'CUSTOM_DAYS' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t.gc19ReminderCustomDaysLabel}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={formRecurrenceInterval}
                      onChange={(e) =>
                        setFormRecurrenceInterval(
                          Math.max(1, Number.parseInt(e.target.value || '1', 10))
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                )}
              </div>

              {/* Farm -> Plot -> Crop Cycle Linkage */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderFarmLabel}
                  </label>
                  <select
                    value={formFarmId}
                    onChange={(e) => {
                      setFormFarmId(e.target.value);
                      setFormPlotId('');
                      setFormCropCycleId('');
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                  >
                    <option value="">{t.gc19ReminderOptionalNone}</option>
                    {farms.map((f) => (
                      <option key={f.farmId} value={f.farmId}>
                        {f.farmName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderPlotLabel}
                  </label>
                  <select
                    value={formPlotId}
                    onChange={(e) => {
                      setFormPlotId(e.target.value);
                      setFormCropCycleId('');
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                  >
                    <option value="">{t.gc19ReminderOptionalNone}</option>
                    {filteredPlotsForForm.map((p) => (
                      <option key={p.plotId} value={p.plotId}>
                        {p.plotName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.gc19ReminderCropCycleLabel}
                  </label>
                  <select
                    value={formCropCycleId}
                    onChange={(e) => setFormCropCycleId(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                  >
                    <option value="">{t.gc19ReminderOptionalNone}</option>
                    {filteredCropsForForm.map((c) => (
                      <option key={c.cropCycleId} value={c.cropCycleId}>
                        {c.cropName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.gc19ReminderNotesLabel}
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={t.gc19ReminderNotesPlaceholder}
                  className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setReminderModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.gc19CancelButton}
                </button>
                <button
                  type="submit"
                  data-testid="gc19-form-save-btn"
                  disabled={savingReminder}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-800 px-5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {savingReminder && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  <span>{t.gc19SaveReminderButton}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
