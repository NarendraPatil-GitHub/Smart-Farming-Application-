import type {
  FarmerFriendlyFeedback,
  MultilingualMessage,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import type {
  InAppNotificationDto,
  InAppNotificationType,
} from './buyer-marketplace.dto';

export type NotificationCategory =
  | 'CROP_CYCLE_REMINDER'
  | 'FARMING_ACTIVITY_REMINDER'
  | 'IRRIGATION_REMINDER'
  | 'FERTILISER_NUTRIENT_REMINDER'
  | 'PEST_DISEASE_INSPECTION_REMINDER'
  | 'HARVEST_READINESS_REMINDER'
  | 'MARKETPLACE_ENQUIRY_QUOTATION'
  | 'ORDER_DISPATCH_DELIVERY'
  | 'PAYMENT_REFUND_STATUS'
  | 'FPO_GROUP_ANNOUNCEMENT'
  | 'ACCOUNT_SUBSCRIPTION'
  | 'WEATHER_CLIMATE_ALERT';

export const ALL_NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = [
  'CROP_CYCLE_REMINDER',
  'FARMING_ACTIVITY_REMINDER',
  'IRRIGATION_REMINDER',
  'FERTILISER_NUTRIENT_REMINDER',
  'PEST_DISEASE_INSPECTION_REMINDER',
  'HARVEST_READINESS_REMINDER',
  'MARKETPLACE_ENQUIRY_QUOTATION',
  'ORDER_DISPATCH_DELIVERY',
  'PAYMENT_REFUND_STATUS',
  'FPO_GROUP_ANNOUNCEMENT',
  'ACCOUNT_SUBSCRIPTION',
  'WEATHER_CLIMATE_ALERT',
];

/**
 * Essential transactional & safety categories that must ALWAYS be delivered in-app
 * regardless of subscription tier, expiry, or user opt-out settings.
 */
export const ESSENTIAL_TRANSACTIONAL_CATEGORIES: ReadonlySet<NotificationCategory> =
  new Set<NotificationCategory>([
    'ORDER_DISPATCH_DELIVERY',
    'PAYMENT_REFUND_STATUS',
    'ACCOUNT_SUBSCRIPTION',
  ]);

export type NotificationPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type NotificationChannel = 'IN_APP' | 'PWA_PUSH' | 'EMAIL' | 'SMS';

export type NotificationDeliveryStatus =
  | 'DELIVERED'
  | 'QUEUED'
  | 'SKIPPED_DISABLED'
  | 'SKIPPED_NO_CONSENT'
  | 'SKIPPED_QUIET_HOURS'
  | 'FAILED';

export type PwaPermissionState = 'DEFAULT' | 'GRANTED' | 'DENIED' | 'UNSUPPORTED';

export type ReminderRecurrenceType =
  | 'NONE'
  | 'DAILY'
  | 'WEEKLY'
  | 'BIWEEKLY'
  | 'MONTHLY'
  | 'CUSTOM_DAYS';

export type ReminderScheduleStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'DELETED';

export type ReminderOccurrenceStatus =
  | 'PENDING'
  | 'NOTIFIED'
  | 'SNOOZED'
  | 'COMPLETED'
  | 'DISMISSED'
  | 'OVERDUE';

export type NotificationRecipientRole =
  | 'BUYER'
  | 'FARMER'
  | 'MODERATOR'
  | 'FPO_MANAGER'
  | 'TRANSPORTER'
  | 'PLATFORM_ADMIN'
  | 'WORKER';

// ============================================================================
// 1. NOTIFICATION CENTRE DTOs
// ============================================================================
export interface ListNotificationsQueryDto {
  readonly category?: NotificationCategory;
  readonly priority?: NotificationPriority;
  readonly isRead?: boolean;
  readonly includeArchived?: boolean;
  readonly search?: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly adminScopeAllTenantUsers?: boolean;
}

export interface NotificationDeliveryAttemptDto {
  readonly id: string;
  readonly notificationId: string;
  readonly channel: NotificationChannel;
  readonly providerName: string;
  readonly deliveryStatus: NotificationDeliveryStatus;
  readonly errorCode: string | null;
  readonly errorSummary: string | null;
  readonly attemptedAt: string;
}

export interface EnhancedNotificationsListResponseDto {
  readonly items: readonly InAppNotificationDto[];
  readonly unreadCount: number;
  readonly totalCount: number;
  readonly overdueRemindersCount: number;
  readonly unreadByCategory: Readonly<Record<string, number>>;
  readonly serverTimeIso: string;
}

export interface EmitBusinessEventNotificationInput {
  readonly recipientTenantId: string;
  readonly recipientUserId: string;
  readonly recipientRole?: NotificationRecipientRole;
  readonly notificationType: InAppNotificationType;
  readonly category: NotificationCategory;
  readonly priority?: NotificationPriority;
  readonly entityType: string;
  readonly entityId: string;
  readonly sourceEventType: string;
  readonly titleKey: string;
  readonly bodyKey: string;
  readonly localizedTitle: MultilingualMessage;
  readonly localizedBody: MultilingualMessage;
  readonly previewText: string;
  readonly dedupKey: string;
  readonly farmId?: string | null;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly reminderScheduleId?: string | null;
  readonly reminderOccurrenceId?: string | null;
  readonly actionUrl?: string | null;
  readonly payload?: Record<string, unknown>;
}

// ============================================================================
// 2. NOTIFICATION PREFERENCES DTOs
// ============================================================================
export interface UserNotificationPreferencesDto {
  readonly id: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly timezone: string;
  readonly preferredLocale: SupportedFarmerLocale;
  readonly inAppEnabled: boolean;
  readonly pwaPushEnabled: boolean;
  readonly pwaPermissionState: PwaPermissionState;
  readonly emailEnabled: boolean;
  readonly smsEnabled: boolean;
  readonly emailExternalDeliveryAvailable: boolean;
  readonly smsExternalDeliveryAvailable: boolean;
  readonly quietHoursEnabled: boolean;
  readonly quietHoursStart: string | null;
  readonly quietHoursEnd: string | null;
  readonly categoryPreferences: Readonly<Record<NotificationCategory, boolean>>;
  readonly activeDeviceSubscriptionsCount: number;
  readonly updatedAt: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface UpdateNotificationPreferencesRequestDto {
  readonly timezone?: string;
  readonly preferredLocale?: SupportedFarmerLocale;
  readonly inAppEnabled?: boolean;
  readonly pwaPushEnabled?: boolean;
  readonly pwaPermissionState?: PwaPermissionState;
  readonly emailEnabled?: boolean;
  readonly smsEnabled?: boolean;
  readonly quietHoursEnabled?: boolean;
  readonly quietHoursStart?: string | null;
  readonly quietHoursEnd?: string | null;
  readonly categoryPreferences?: Partial<Record<NotificationCategory, boolean>>;
}

// ============================================================================
// 3. PWA DEVICE SUBSCRIPTION DTOs
// ============================================================================
export interface RegisterDeviceSubscriptionRequestDto {
  readonly endpointUrl: string;
  readonly p256dhKey: string;
  readonly authSecret: string;
  readonly userAgentSummary?: string;
  readonly deviceLabel?: string;
  readonly permissionState?: 'GRANTED' | 'DENIED' | 'REVOKED';
}

export interface DeviceSubscriptionDto {
  readonly id: string;
  readonly endpointHost: string;
  readonly endpointHashPrefix: string;
  readonly deviceLabel: string | null;
  readonly userAgentSummary: string | null;
  readonly permissionState: 'GRANTED' | 'DENIED' | 'REVOKED';
  readonly isActive: boolean;
  readonly lastSeenAt: string;
  readonly createdAt: string;
}

// ============================================================================
// 4. REMINDER SCHEDULES & OCCURRENCES DTOs
// ============================================================================
export interface CreateReminderScheduleRequestDto {
  readonly title: string;
  readonly notes?: string | null;
  readonly category: NotificationCategory;
  readonly priority?: NotificationPriority;
  readonly farmId?: string | null;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly scheduledAt: string;
  readonly timezone?: string;
  readonly recurrenceType?: ReminderRecurrenceType;
  readonly recurrenceInterval?: number;
  readonly recurrenceEndAt?: string | null;
  readonly clientMutationId?: string | null;
}

export interface UpdateReminderScheduleRequestDto {
  readonly title?: string;
  readonly notes?: string | null;
  readonly category?: NotificationCategory;
  readonly priority?: NotificationPriority;
  readonly farmId?: string | null;
  readonly plotId?: string | null;
  readonly cropCycleId?: string | null;
  readonly scheduledAt?: string;
  readonly timezone?: string;
  readonly recurrenceType?: ReminderRecurrenceType;
  readonly recurrenceInterval?: number;
  readonly recurrenceEndAt?: string | null;
  readonly status?: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
}

export interface SnoozeReminderRequestDto {
  readonly snoozeMinutes?: number;
  readonly snoozeUntilIso?: string;
}

export interface CompleteReminderRequestDto {
  readonly completionIdempotencyKey?: string;
}

export interface ReminderOccurrenceDto {
  readonly id: string;
  readonly reminderScheduleId: string;
  readonly occurrenceIndex: number;
  readonly dueAt: string;
  readonly snoozedUntil: string | null;
  readonly effectiveDueAt: string;
  readonly status: ReminderOccurrenceStatus;
  readonly isOverdue: boolean;
  readonly completedAt: string | null;
  readonly notificationId: string | null;
}

export interface ReminderScheduleDto {
  readonly id: string;
  readonly tenantId: string;
  readonly recipientUserId: string;
  readonly clientMutationId: string | null;
  readonly title: string;
  readonly notes: string | null;
  readonly category: NotificationCategory;
  readonly priority: NotificationPriority;
  readonly farmId: string | null;
  readonly farmName: string | null;
  readonly plotId: string | null;
  readonly plotName: string | null;
  readonly cropCycleId: string | null;
  readonly cropName: string | null;
  readonly scheduledAt: string;
  readonly timezone: string;
  readonly recurrenceType: ReminderRecurrenceType;
  readonly recurrenceInterval: number;
  readonly recurrenceEndAt: string | null;
  readonly nextDueAt: string | null;
  readonly status: ReminderScheduleStatus;
  readonly currentOccurrence: ReminderOccurrenceDto | null;
  readonly isOverdue: boolean;
  readonly syncSource: 'SERVER_CONFIRMED';
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly feedback?: FarmerFriendlyFeedback;
}

export interface RemindersListResponseDto {
  readonly items: readonly ReminderScheduleDto[];
  readonly totalCount: number;
  readonly activeCount: number;
  readonly overdueCount: number;
  readonly todayCount: number;
  readonly completedCount: number;
  readonly quotaSummary: {
    readonly planCode: string;
    readonly currentActiveReminders: number;
    readonly maxActiveReminders: number;
    readonly remaining: number;
    readonly atLimit: boolean;
  };
  readonly serverTimeIso: string;
}

export interface ReminderMutationResponseDto {
  readonly reminder: ReminderScheduleDto;
  readonly duplicateIgnored: boolean;
  readonly nextOccurrenceCreated: boolean;
  readonly feedback?: FarmerFriendlyFeedback;
}

// ============================================================================
// 5. FPO / GROUP ANNOUNCEMENT & OFFLINE SYNC DTOs
// ============================================================================
export interface BroadcastFpoAnnouncementRequestDto {
  readonly groupProfileId?: string;
  readonly titleEn: string;
  readonly titleHi?: string;
  readonly titleMr?: string;
  readonly bodyEn: string;
  readonly bodyHi?: string;
  readonly bodyMr?: string;
  readonly priority?: NotificationPriority;
  readonly idempotencyKey?: string;
}

export interface BroadcastFpoAnnouncementResponseDto {
  readonly deliveredCount: number;
  readonly deduplicatedCount: number;
  readonly recipientCount: number;
  readonly announcementReferenceId: string;
}

export type OfflineSyncOperationItem =
  | {
      readonly clientMutationId: string;
      readonly operationType: 'CREATE_REMINDER';
      readonly payload: CreateReminderScheduleRequestDto;
    }
  | {
      readonly clientMutationId: string;
      readonly operationType: 'COMPLETE_REMINDER';
      readonly reminderId: string;
    }
  | {
      readonly clientMutationId: string;
      readonly operationType: 'SNOOZE_REMINDER';
      readonly reminderId: string;
      readonly payload: SnoozeReminderRequestDto;
    }
  | {
      readonly clientMutationId: string;
      readonly operationType: 'MARK_NOTIFICATION_READ';
      readonly notificationId: string;
    };

export interface OfflineSyncRequestDto {
  readonly operations: readonly OfflineSyncOperationItem[];
}

export interface OfflineSyncOperationResultDto {
  readonly clientMutationId: string;
  readonly operationType: OfflineSyncOperationItem['operationType'];
  readonly status: 'SYNCED' | 'DUPLICATE_IGNORED' | 'FAILED';
  readonly serverEntityId?: string;
  readonly errorCode?: string;
  readonly message?: string;
}

export interface OfflineSyncResponseDto {
  readonly processedCount: number;
  readonly syncedCount: number;
  readonly duplicateIgnoredCount: number;
  readonly failedCount: number;
  readonly results: readonly OfflineSyncOperationResultDto[];
  readonly serverTimeIso: string;
}
