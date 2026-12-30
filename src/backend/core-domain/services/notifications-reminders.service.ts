import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import {
  type MultilingualMessage,
  type SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { generateUuidV7 } from '../common/uuidv7.util';
import type {
  InAppNotificationDto,
  InAppNotificationType,
} from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import {
  ALL_NOTIFICATION_CATEGORIES,
  ESSENTIAL_TRANSACTIONAL_CATEGORIES,
  type BroadcastFpoAnnouncementRequestDto,
  type BroadcastFpoAnnouncementResponseDto,
  type CompleteReminderRequestDto,
  type CreateReminderScheduleRequestDto,
  type DeviceSubscriptionDto,
  type EmitBusinessEventNotificationInput,
  type EnhancedNotificationsListResponseDto,
  type ListNotificationsQueryDto,
  type NotificationCategory,
  type NotificationDeliveryAttemptDto,
  type NotificationPriority,
  type NotificationRecipientRole,
  type OfflineSyncOperationResultDto,
  type OfflineSyncRequestDto,
  type OfflineSyncResponseDto,
  type PwaPermissionState,
  type RegisterDeviceSubscriptionRequestDto,
  type ReminderMutationResponseDto,
  type ReminderOccurrenceDto,
  type ReminderOccurrenceStatus,
  type ReminderRecurrenceType,
  type ReminderScheduleDto,
  type ReminderScheduleStatus,
  type RemindersListResponseDto,
  type SnoozeReminderRequestDto,
  type UpdateNotificationPreferencesRequestDto,
  type UpdateReminderScheduleRequestDto,
  type UserNotificationPreferencesDto,
} from '../dto/notifications-reminders.dto';
import {
  DisabledEmailNotificationProvider,
  DisabledSmsNotificationProvider,
  buildSafePwaPushPayload,
  type EmailNotificationProvider,
  type SmsNotificationProvider,
} from './notification-channel-providers';
import { SubscriptionEntitlementService } from './subscription-entitlement.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HHMM_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const VALID_PRIORITIES = new Set<NotificationPriority>([
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT',
]);
const VALID_CATEGORIES = new Set<NotificationCategory>(
  ALL_NOTIFICATION_CATEGORIES
);
const VALID_RECURRENCE_TYPES = new Set<ReminderRecurrenceType>([
  'NONE',
  'DAILY',
  'WEEKLY',
  'BIWEEKLY',
  'MONTHLY',
  'CUSTOM_DAYS',
]);
const VALID_PWA_STATES = new Set<PwaPermissionState>([
  'DEFAULT',
  'GRANTED',
  'DENIED',
  'UNSUPPORTED',
]);
const VALID_ADMIN_ROLES = new Set<string>([
  'PLATFORM_ADMIN',
  'SUPER_ADMIN',
  'TENANT_ADMIN',
]);

interface NotificationRow {
  readonly id: string;
  readonly recipient_tenant_id: string;
  readonly recipient_user_id: string;
  readonly recipient_role: NotificationRecipientRole;
  readonly notification_type: InAppNotificationType;
  readonly category: NotificationCategory | null;
  readonly priority: NotificationPriority | null;
  readonly source_event_type: string | null;
  readonly entity_type: string;
  readonly entity_id: string;
  readonly farm_id: string | null;
  readonly plot_id: string | null;
  readonly crop_cycle_id: string | null;
  readonly reminder_schedule_id: string | null;
  readonly reminder_occurrence_id: string | null;
  readonly action_url: string | null;
  readonly title_key: string;
  readonly body_key: string;
  readonly localized_title_json: MultilingualMessage | string;
  readonly localized_body_json: MultilingualMessage | string;
  readonly preview_text: string;
  readonly channel_dispatch_status_json: Record<string, unknown> | string;
  readonly is_read: boolean;
  readonly read_at: Date | string | null;
  readonly is_archived: boolean | null;
  readonly created_at: Date | string;
  readonly [key: string]: unknown;
}

interface PreferenceRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly user_id: string;
  readonly timezone: string;
  readonly preferred_locale: SupportedFarmerLocale;
  readonly in_app_enabled: boolean;
  readonly pwa_push_enabled: boolean;
  readonly pwa_permission_state: PwaPermissionState;
  readonly email_enabled: boolean;
  readonly sms_enabled: boolean;
  readonly quiet_hours_enabled: boolean;
  readonly quiet_hours_start: string | null;
  readonly quiet_hours_end: string | null;
  readonly category_preferences_json: Record<string, boolean> | string;
  readonly updated_at: Date | string;
  readonly [key: string]: unknown;
}

interface ReminderScheduleRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly recipient_user_id: string;
  readonly created_by_user_id: string;
  readonly client_mutation_id: string | null;
  readonly title: string;
  readonly notes: string | null;
  readonly category: NotificationCategory;
  readonly priority: NotificationPriority;
  readonly farm_id: string | null;
  readonly farm_name?: string | null;
  readonly plot_id: string | null;
  readonly plot_name?: string | null;
  readonly crop_cycle_id: string | null;
  readonly crop_name?: string | null;
  readonly scheduled_at: Date | string;
  readonly timezone: string;
  readonly recurrence_type: ReminderRecurrenceType;
  readonly recurrence_interval: number;
  readonly recurrence_end_at: Date | string | null;
  readonly next_due_at: Date | string | null;
  readonly status: ReminderScheduleStatus;
  readonly created_at: Date | string;
  readonly updated_at: Date | string;
  readonly [key: string]: unknown;
}

interface ReminderOccurrenceRow {
  readonly id: string;
  readonly tenant_id: string;
  readonly reminder_schedule_id: string;
  readonly recipient_user_id: string;
  readonly occurrence_index: number;
  readonly due_at: Date | string;
  readonly snoozed_until: Date | string | null;
  readonly status: ReminderOccurrenceStatus;
  readonly completed_at: Date | string | null;
  readonly notification_id: string | null;
  readonly [key: string]: unknown;
}

function buildDefaultCategoryPreferences(): Record<
  NotificationCategory,
  boolean
> {
  const result = {} as Record<NotificationCategory, boolean>;
  for (const cat of ALL_NOTIFICATION_CATEGORIES) {
    result[cat] = true;
  }
  return result;
}

export function inferNotificationCategory(
  notificationType: string,
  explicitCategory?: string | null
): NotificationCategory {
  if (
    explicitCategory &&
    explicitCategory !== 'ACCOUNT_SUBSCRIPTION' &&
    VALID_CATEGORIES.has(explicitCategory as NotificationCategory)
  ) {
    return explicitCategory as NotificationCategory;
  }
  if (notificationType.startsWith('WEATHER_')) {
    return 'WEATHER_CLIMATE_ALERT';
  }
  switch (notificationType) {
    case 'CROP_CYCLE_CREATED':
    case 'CROP_CYCLE_STATUS_CHANGED':
      return 'CROP_CYCLE_REMINDER';
    case 'FARM_ACTIVITY_RECORDED':
    case 'REMINDER_DUE':
    case 'REMINDER_OVERDUE':
    case 'REMINDER_SNOOZED':
      return 'FARMING_ACTIVITY_REMINDER';
    case 'IRRIGATION_ACTIVITY_RECORDED':
    case 'IRRIGATION_REMINDER_DUE':
      return 'IRRIGATION_REMINDER';
    case 'FERTILISER_ACTIVITY_RECORDED':
    case 'FERTILISER_REMINDER_DUE':
      return 'FERTILISER_NUTRIENT_REMINDER';
    case 'PEST_INSPECTION_ACTIVITY_RECORDED':
    case 'PEST_INSPECTION_REMINDER_DUE':
      return 'PEST_DISEASE_INSPECTION_REMINDER';
    case 'HARVEST_RECORDED':
    case 'HARVEST_READINESS_REMINDER_DUE':
      return 'HARVEST_READINESS_REMINDER';
    case 'FPO_GROUP_ANNOUNCEMENT_POSTED':
    case 'FARMER_GROUP_MEMBERSHIP_UPDATED':
      return 'FPO_GROUP_ANNOUNCEMENT';
    default:
      break;
  }
  if (
    notificationType.includes('ENQUIRY') ||
    notificationType.includes('RFQ') ||
    notificationType.includes('QUOTATION')
  ) {
    return 'MARKETPLACE_ENQUIRY_QUOTATION';
  }
  if (
    notificationType.includes('PAYMENT') ||
    notificationType.includes('REFUND') ||
    notificationType.includes('SETTLEMENT') ||
    notificationType.includes('PAYOUT') ||
    notificationType.includes('BANK_VERIFICATION')
  ) {
    return 'PAYMENT_REFUND_STATUS';
  }
  if (
    notificationType.includes('ORDER') ||
    notificationType.includes('SHIPMENT') ||
    notificationType.includes('PICKUP') ||
    notificationType.includes('DELIVERY') ||
    notificationType.includes('TRANSPORTER') ||
    notificationType.includes('DISPUTE') ||
    notificationType.includes('RETURN_')
  ) {
    return 'ORDER_DISPATCH_DELIVERY';
  }
  if (notificationType.startsWith('FPO_')) {
    return 'FPO_GROUP_ANNOUNCEMENT';
  }
  return 'ACCOUNT_SUBSCRIPTION';
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '::1' ||
    lower === '[::1]'
  ) {
    return true;
  }
  if (/^127\./.test(lower) || /^10\./.test(lower) || /^0\./.test(lower)) {
    return true;
  }
  if (/^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const m172 = /^172\.(\d{1,3})\./.exec(lower);
  if (m172) {
    const second = Number.parseInt(m172[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

@Injectable()
export class NotificationsRemindersService {
  private readonly emailProvider: EmailNotificationProvider =
    new DisabledEmailNotificationProvider();
  private readonly smsProvider: SmsNotificationProvider =
    new DisabledSmsNotificationProvider();

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(SubscriptionEntitlementService)
    private readonly entitlementService: SubscriptionEntitlementService
  ) {}

  private assertUuid(value: string, label: string): string {
    const trimmed = String(value ?? '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `Please provide a valid ${label} identifier.`,
      });
    }
    return trimmed;
  }

  private assertValidTimezone(tz?: string): string {
    const clean = (tz ?? DEFAULT_TIMEZONE).trim() || DEFAULT_TIMEZONE;
    if (clean.length > 64) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_TIMEZONE',
        title: 'Invalid Time Zone',
        farmerFriendlyDetail: 'Please choose a valid time zone such as Asia/Kolkata.',
      });
    }
    try {
      new Intl.DateTimeFormat('en-IN', { timeZone: clean }).format(new Date());
      return clean;
    } catch {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_TIMEZONE',
        title: 'Invalid Time Zone',
        farmerFriendlyDetail: `The time zone "${clean}" is not supported. Defaulting to Asia/Kolkata is recommended.`,
      });
    }
  }

  private assertIsoDate(value: string, label: string): Date {
    const parsed = new Date(String(value ?? '').trim());
    if (Number.isNaN(parsed.getTime())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_TIME',
        title: `Invalid ${label}`,
        farmerFriendlyDetail: `Please select a valid date and time for ${label}.`,
      });
    }
    return parsed;
  }

  private toIso(value: Date | string | null | undefined): string | null {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
  }

  private parseJsonObject<T extends object>(
    raw: T | string | null | undefined,
    fallback: T
  ): T {
    if (!raw) return fallback;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    }
    return raw;
  }

  private async verifyActorIsAdminInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<boolean> {
    const res = await tx.query<{
      primary_role: string | null;
      membership_role: string | null;
    }>(
      `SELECT u.primary_role, tm.membership_role
       FROM public.user_accounts u
       LEFT JOIN public.tenant_memberships tm
         ON tm.tenant_id = u.tenant_id AND tm.user_id = u.id AND tm.status = 'ACTIVE'
       WHERE u.tenant_id = $1::UUID
         AND u.id = $2::UUID
         AND u.account_lifecycle_status = 'ACTIVE'
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (!row) return false;
    return (
      (row.primary_role !== null && VALID_ADMIN_ROLES.has(row.primary_role)) ||
      (row.membership_role !== null &&
        VALID_ADMIN_ROLES.has(row.membership_role))
    );
  }

  private async ensurePreferencesInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    userId: string,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<PreferenceRow> {
    const existing = await tx.query<PreferenceRow>(
      `SELECT * FROM public.user_notification_preferences
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID
       LIMIT 1`,
      [tenantId, userId]
    );
    if (existing.rows[0]) {
      return existing.rows[0];
    }

    const defaultCats = buildDefaultCategoryPreferences();
    const inserted = await tx.query<PreferenceRow>(
      `INSERT INTO public.user_notification_preferences (
         id, tenant_id, user_id, timezone, preferred_locale,
         in_app_enabled, pwa_push_enabled, pwa_permission_state,
         email_enabled, sms_enabled, quiet_hours_enabled,
         category_preferences_json
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4, $5,
         TRUE, FALSE, 'DEFAULT',
         FALSE, FALSE, FALSE,
         $6::JSONB
       )
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET
         updated_at = public.user_notification_preferences.updated_at
       RETURNING *`,
      [
        generateUuidV7(),
        tenantId,
        userId,
        DEFAULT_TIMEZONE,
        locale,
        JSON.stringify(defaultCats),
      ]
    );
    return inserted.rows[0];
  }

  private mapNotificationRow(
    row: NotificationRow,
    locale: SupportedFarmerLocale
  ): InAppNotificationDto {
    const locTitle = this.parseJsonObject<MultilingualMessage>(
      row.localized_title_json,
      { en: row.preview_text, hi: row.preview_text, mr: row.preview_text }
    );
    const locBody = this.parseJsonObject<MultilingualMessage>(
      row.localized_body_json,
      { en: row.preview_text, hi: row.preview_text, mr: row.preview_text }
    );
    const dispatchStatus = this.parseJsonObject<Record<string, unknown>>(
      row.channel_dispatch_status_json,
      {}
    );
    const category = inferNotificationCategory(
      row.notification_type,
      row.category
    );
    const priority: NotificationPriority =
      row.priority && VALID_PRIORITIES.has(row.priority)
        ? row.priority
        : 'NORMAL';

    return {
      id: row.id,
      recipientRole: row.recipient_role,
      notificationType: row.notification_type,
      category,
      priority,
      sourceEventType: row.source_event_type ?? null,
      entityType: row.entity_type,
      entityId: row.entity_id,
      farmId: row.farm_id ?? null,
      plotId: row.plot_id ?? null,
      cropCycleId: row.crop_cycle_id ?? null,
      reminderScheduleId: row.reminder_schedule_id ?? null,
      reminderOccurrenceId: row.reminder_occurrence_id ?? null,
      actionUrl: row.action_url ?? null,
      titleKey: row.title_key,
      bodyKey: row.body_key,
      localizedTitle: locTitle,
      localizedBody: locBody,
      title: locTitle[locale] ?? locTitle.en ?? row.preview_text,
      body: locBody[locale] ?? locBody.en ?? row.preview_text,
      previewText: row.preview_text,
      channelDispatchStatus: dispatchStatus,
      isRead: Boolean(row.is_read),
      readAt: this.toIso(row.read_at),
      isArchived: Boolean(row.is_archived),
      syncSource: 'SERVER_CONFIRMED',
      createdAt: this.toIso(row.created_at) ?? new Date().toISOString(),
    };
  }

  private computeNextOccurrenceDate(
    currentDue: Date,
    recurrenceType: ReminderRecurrenceType,
    interval: number
  ): Date | null {
    const safeInterval = Math.max(1, Math.min(365, Math.trunc(interval || 1)));
    const next = new Date(currentDue.getTime());
    switch (recurrenceType) {
      case 'NONE':
        return null;
      case 'DAILY':
        next.setUTCDate(next.getUTCDate() + safeInterval);
        return next;
      case 'WEEKLY':
        next.setUTCDate(next.getUTCDate() + 7 * safeInterval);
        return next;
      case 'BIWEEKLY':
        next.setUTCDate(next.getUTCDate() + 14 * safeInterval);
        return next;
      case 'MONTHLY':
        next.setUTCMonth(next.getUTCMonth() + safeInterval);
        return next;
      case 'CUSTOM_DAYS':
        next.setUTCDate(next.getUTCDate() + safeInterval);
        return next;
      default:
        return null;
    }
  }

  private isInQuietHours(prefs: PreferenceRow, now: Date): boolean {
    if (
      !prefs.quiet_hours_enabled ||
      !prefs.quiet_hours_start ||
      !prefs.quiet_hours_end
    ) {
      return false;
    }
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: prefs.timezone || DEFAULT_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const hh = Number.parseInt(
        parts.find((p) => p.type === 'hour')?.value ?? '0',
        10
      );
      const mm = Number.parseInt(
        parts.find((p) => p.type === 'minute')?.value ?? '0',
        10
      );
      const currentMinutes = hh * 60 + mm;
      const [sh, sm] = prefs.quiet_hours_start.split(':').map(Number);
      const [eh, em] = prefs.quiet_hours_end.split(':').map(Number);
      const startMin = sh * 60 + sm;
      const endMin = eh * 60 + em;
      if (startMin <= endMin) {
        return currentMinutes >= startMin && currentMinutes < endMin;
      }
      // Overnight quiet hours (e.g. 22:00 to 06:00)
      return currentMinutes >= startMin || currentMinutes < endMin;
    } catch {
      return false;
    }
  }

  // ==========================================================================
  // 1. CENTRAL IDEMPOTENT BUSINESS-EVENT NOTIFICATION EMITTER
  // ==========================================================================
  /**
   * Emits a deduplicated, tenant-isolated, recipient-scoped notification inside
   * an existing tenant transaction.
   *
   * Essential transactional notifications are ALWAYS delivered in-app and never
   * blocked by subscription tier or opt-out preferences.
   */
  public async emitBusinessEventNotificationInTx(
    tx: TenantTransactionClient,
    input: EmitBusinessEventNotificationInput
  ): Promise<{ readonly created: boolean; readonly notificationId: string | null }> {
    const cleanDedupKey = input.dedupKey.trim().slice(0, 160);
    if (!cleanDedupKey) {
      throw new Error('GC-19 notifications require a non-empty dedupKey.');
    }

    const prefs = await this.ensurePreferencesInTx(
      tx,
      input.recipientTenantId,
      input.recipientUserId,
      'en'
    );
    const categoryPrefs = {
      ...buildDefaultCategoryPreferences(),
      ...this.parseJsonObject<Record<string, boolean>>(
        prefs.category_preferences_json,
        {}
      ),
    };
    const isEssential = ESSENTIAL_TRANSACTIONAL_CATEGORIES.has(input.category);

    if (
      !isEssential &&
      (!prefs.in_app_enabled || categoryPrefs[input.category] === false)
    ) {
      return { created: false, notificationId: null };
    }

    const notificationId = generateUuidV7();
    const priority: NotificationPriority = input.priority ?? 'NORMAL';
    const recipientRole: NotificationRecipientRole =
      input.recipientRole ?? 'FARMER';
    const safePayload = input.payload ?? {};

    // Prepare sanitized push payload metadata (never stores secrets/PII in push preview)
    const activeDevicesRes = await tx.query<{ id: string }>(
      `SELECT id
       FROM public.notification_device_subscriptions
       WHERE tenant_id = $1::UUID
         AND user_id = $2::UUID
         AND is_active = TRUE
         AND permission_state = 'GRANTED'`,
      [input.recipientTenantId, input.recipientUserId]
    );
    const quietNow = !isEssential && this.isInQuietHours(prefs, new Date());
    const pwaPushEligible =
      prefs.pwa_push_enabled &&
      prefs.pwa_permission_state === 'GRANTED' &&
      activeDevicesRes.rows.length > 0 &&
      !quietNow;

    const sanitizedPush = buildSafePwaPushPayload({
      notificationId,
      category: input.category,
      priority,
      title:
        input.localizedTitle[prefs.preferred_locale] ??
        input.localizedTitle.en,
      body:
        input.localizedBody[prefs.preferred_locale] ?? input.localizedBody.en,
      actionUrl: input.actionUrl,
    });

    const channelDispatchStatus: Record<string, unknown> = {
      inApp: 'DELIVERED',
      pwaPush: pwaPushEligible
        ? 'QUEUED_FOR_ACTIVE_DEVICE'
        : quietNow
          ? 'SKIPPED_QUIET_HOURS'
          : 'SKIPPED_NO_CONSENT',
      email: 'DISABLED_BY_DEFAULT',
      sms: 'DISABLED_BY_DEFAULT',
      safePushPreview: {
        title: sanitizedPush.title,
        body: sanitizedPush.body,
        tag: sanitizedPush.tag,
        url: sanitizedPush.url,
      },
    };

    const insertRes = await tx.query<{ id: string }>(
      `INSERT INTO public.in_app_notifications (
         id, recipient_tenant_id, recipient_user_id, recipient_role,
         notification_type, category, priority, source_event_type,
         entity_type, entity_id,
         farm_id, plot_id, crop_cycle_id,
         reminder_schedule_id, reminder_occurrence_id,
         action_url, payload_json,
         title_key, body_key, localized_title_json, localized_body_json,
         preview_text, channel_dispatch_status_json, dedup_key
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4,
         $5, $6, $7, $8,
         $9, $10::UUID,
         $11::UUID, $12::UUID, $13::UUID,
         $14::UUID, $15::UUID,
         $16, $17::JSONB,
         $18, $19, $20::JSONB, $21::JSONB,
         $22, $23::JSONB, $24
       )
       ON CONFLICT (recipient_tenant_id, dedup_key)
       WHERE dedup_key IS NOT NULL
       DO NOTHING
       RETURNING id`,
      [
        notificationId,
        input.recipientTenantId,
        input.recipientUserId,
        recipientRole,
        input.notificationType,
        input.category,
        priority,
        input.sourceEventType.slice(0, 64),
        input.entityType.slice(0, 48),
        input.entityId,
        input.farmId ?? null,
        input.plotId ?? null,
        input.cropCycleId ?? null,
        input.reminderScheduleId ?? null,
        input.reminderOccurrenceId ?? null,
        input.actionUrl?.slice(0, 255) ?? null,
        JSON.stringify(safePayload),
        input.titleKey.slice(0, 96),
        input.bodyKey.slice(0, 96),
        JSON.stringify(input.localizedTitle),
        JSON.stringify(input.localizedBody),
        input.previewText.slice(0, 255),
        JSON.stringify(channelDispatchStatus),
        cleanDedupKey,
      ]
    );

    const createdId = insertRes.rows[0]?.id;
    if (!createdId) {
      const existingRes = await tx.query<{ id: string }>(
        `SELECT id
         FROM public.in_app_notifications
         WHERE recipient_tenant_id = $1::UUID
           AND dedup_key = $2
         LIMIT 1`,
        [input.recipientTenantId, cleanDedupKey]
      );
      return {
        created: false,
        notificationId: existingRes.rows[0]?.id ?? null,
      };
    }

    // Record auditable in-app delivery attempt
    await tx.query(
      `INSERT INTO public.notification_delivery_attempts (
         id, tenant_id, notification_id, recipient_user_id,
         channel, provider_name, delivery_status, idempotency_key
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID,
         'IN_APP', 'IN_APP_POSTGRES', 'DELIVERED', $5
       ) ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
      [
        generateUuidV7(),
        input.recipientTenantId,
        createdId,
        input.recipientUserId,
        `inapp:${cleanDedupKey}`.slice(0, 160),
      ]
    );

    // Record PWA push delivery attempt status (never sends unconsented push)
    const pushStatus = pwaPushEligible
      ? 'QUEUED'
      : quietNow
        ? 'SKIPPED_QUIET_HOURS'
        : 'SKIPPED_NO_CONSENT';
    await tx.query(
      `INSERT INTO public.notification_delivery_attempts (
         id, tenant_id, notification_id, recipient_user_id,
         channel, provider_name, delivery_status, idempotency_key,
         device_subscription_id
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID,
         'PWA_PUSH', 'PWA_WEB_PUSH_BROWSER', $5, $6, $7::UUID
       ) ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
      [
        generateUuidV7(),
        input.recipientTenantId,
        createdId,
        input.recipientUserId,
        pushStatus,
        `pwa:${cleanDedupKey}`.slice(0, 160),
        activeDevicesRes.rows[0]?.id ?? null,
      ]
    );

    // Record Email / SMS disabled-by-default stubs only when user toggled them on
    if (prefs.email_enabled) {
      const emailRes = await this.emailProvider.sendEmail(
        {
          tenantId: input.recipientTenantId,
          recipientUserId: input.recipientUserId,
          notificationId: createdId,
          category: input.category,
          priority,
          subject: sanitizedPush.title,
          safeBody: sanitizedPush.body,
          locale: prefs.preferred_locale,
          idempotencyKey: `email:${cleanDedupKey}`.slice(0, 160),
        },
        prefs.email_enabled
      );
      await tx.query(
        `INSERT INTO public.notification_delivery_attempts (
           id, tenant_id, notification_id, recipient_user_id,
           channel, provider_name, delivery_status, idempotency_key,
           error_code, error_summary
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           'EMAIL', $5, $6, $7, $8, $9
         ) ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
        [
          generateUuidV7(),
          input.recipientTenantId,
          createdId,
          input.recipientUserId,
          emailRes.providerName,
          emailRes.status,
          `email:${cleanDedupKey}`.slice(0, 160),
          emailRes.errorCode,
          emailRes.errorSummary,
        ]
      );
    }

    if (prefs.sms_enabled) {
      const smsRes = await this.smsProvider.sendSms(
        {
          tenantId: input.recipientTenantId,
          recipientUserId: input.recipientUserId,
          notificationId: createdId,
          category: input.category,
          priority,
          subject: sanitizedPush.title,
          safeBody: sanitizedPush.body,
          locale: prefs.preferred_locale,
          idempotencyKey: `sms:${cleanDedupKey}`.slice(0, 160),
        },
        prefs.sms_enabled
      );
      await tx.query(
        `INSERT INTO public.notification_delivery_attempts (
           id, tenant_id, notification_id, recipient_user_id,
           channel, provider_name, delivery_status, idempotency_key,
           error_code, error_summary
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           'SMS', $5, $6, $7, $8, $9
         ) ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
        [
          generateUuidV7(),
          input.recipientTenantId,
          createdId,
          input.recipientUserId,
          smsRes.providerName,
          smsRes.status,
          `sms:${cleanDedupKey}`.slice(0, 160),
          smsRes.errorCode,
          smsRes.errorSummary,
        ]
      );
    }

    return { created: true, notificationId: createdId };
  }

  public async emitBusinessEventNotification(
    input: EmitBusinessEventNotificationInput
  ): Promise<{ readonly created: boolean; readonly notificationId: string | null }> {
    return this.db.withTenantTransaction(input.recipientTenantId, async (tx) =>
      this.emitBusinessEventNotificationInTx(tx, input)
    );
  }

  // ==========================================================================
  // 2. NOTIFICATION CENTRE QUERIES & ACTIONS
  // ==========================================================================
  private async materializeDueRemindersForUserInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    now: Date = new Date()
  ): Promise<number> {
    const dueRes = await tx.query<{
      occ_id: string;
      schedule_id: string;
      due_at: Date | string;
      snoozed_until: Date | string | null;
      status: ReminderOccurrenceStatus;
      title: string;
      notes: string | null;
      category: NotificationCategory;
      priority: NotificationPriority;
      farm_id: string | null;
      plot_id: string | null;
      crop_cycle_id: string | null;
    }>(
      `SELECT
         ro.id AS occ_id,
         ro.reminder_schedule_id AS schedule_id,
         ro.due_at,
         ro.snoozed_until,
         ro.status,
         rs.title,
         rs.notes,
         rs.category,
         rs.priority,
         rs.farm_id,
         rs.plot_id,
         rs.crop_cycle_id
       FROM public.reminder_occurrences ro
       INNER JOIN public.reminder_schedules rs ON rs.id = ro.reminder_schedule_id
       WHERE ro.tenant_id = $1::UUID
         AND ro.recipient_user_id = $2::UUID
         AND rs.status = 'ACTIVE'
         AND rs.deleted_at IS NULL
         AND ro.status IN ('PENDING', 'SNOOZED', 'NOTIFIED')
         AND COALESCE(ro.snoozed_until, ro.due_at) <= $3::TIMESTAMPTZ
       ORDER BY COALESCE(ro.snoozed_until, ro.due_at) ASC
       LIMIT 50`,
      [actor.tenantId, actor.userId, now.toISOString()]
    );

    let generated = 0;
    for (const row of dueRes.rows) {
      const effectiveDue = new Date(row.snoozed_until ?? row.due_at);
      const isOverdue = now.getTime() - effectiveDue.getTime() > 15 * 60 * 1000;
      const targetStatus: ReminderOccurrenceStatus = isOverdue
        ? 'OVERDUE'
        : 'NOTIFIED';

      const notifType: InAppNotificationType = isOverdue
        ? 'REMINDER_OVERDUE'
        : row.category === 'IRRIGATION_REMINDER'
          ? 'IRRIGATION_REMINDER_DUE'
          : row.category === 'FERTILISER_NUTRIENT_REMINDER'
            ? 'FERTILISER_REMINDER_DUE'
            : row.category === 'PEST_DISEASE_INSPECTION_REMINDER'
              ? 'PEST_INSPECTION_REMINDER_DUE'
              : row.category === 'HARVEST_READINESS_REMINDER'
                ? 'HARVEST_READINESS_REMINDER_DUE'
                : 'REMINDER_DUE';

      const bodyDetail = row.notes?.trim()
        ? row.notes.trim().slice(0, 180)
        : row.title;

      const emitted = await this.emitBusinessEventNotificationInTx(tx, {
        recipientTenantId: actor.tenantId,
        recipientUserId: actor.userId,
        recipientRole: 'FARMER',
        notificationType: notifType,
        category: row.category,
        priority: isOverdue && row.priority === 'NORMAL' ? 'HIGH' : row.priority,
        entityType: 'REMINDER_OCCURRENCE',
        entityId: row.occ_id,
        sourceEventType: isOverdue ? 'REMINDER_OVERDUE' : 'REMINDER_DUE',
        titleKey: isOverdue ? 'gc19.reminder.overdue.title' : 'gc19.reminder.due.title',
        bodyKey: isOverdue ? 'gc19.reminder.overdue.body' : 'gc19.reminder.due.body',
        localizedTitle: isOverdue
          ? {
              en: `Overdue reminder: ${row.title}`,
              hi: `बकाया रिमाइंडर: ${row.title}`,
              mr: `थकीत स्मरणपत्र: ${row.title}`,
            }
          : {
              en: `Reminder due: ${row.title}`,
              hi: `रिमाइंडर समय: ${row.title}`,
              mr: `स्मरणपत्र वेळ: ${row.title}`,
            },
        localizedBody: isOverdue
          ? {
              en: `Scheduled reminder "${bodyDetail}" is overdue. Mark it complete or snooze it.`,
              hi: `निर्धारित रिमाइंडर "${bodyDetail}" का समय बीत चुका है। इसे पूर्ण चिह्नित करें या स्नूज़ करें।`,
              mr: `नियोजित स्मरणपत्र "${bodyDetail}" थकीत आहे. ते पूर्ण म्हणून चिन्हांकित करा किंवा पुढे ढकला.`,
            }
          : {
              en: `Scheduled reminder: ${bodyDetail}`,
              hi: `निर्धारित रिमाइंडर: ${bodyDetail}`,
              mr: `नियोजित स्मरणपत्र: ${bodyDetail}`,
            },
        previewText: `${isOverdue ? 'Overdue: ' : 'Due: '}${row.title}`,
        dedupKey: `gc19:rem_occ:${row.occ_id}:${targetStatus}`,
        farmId: row.farm_id,
        plotId: row.plot_id,
        cropCycleId: row.crop_cycle_id,
        reminderScheduleId: row.schedule_id,
        reminderOccurrenceId: row.occ_id,
        actionUrl: '/#notifications',
      });

      await tx.query(
        `UPDATE public.reminder_occurrences
         SET status = $1,
             notification_id = COALESCE(notification_id, $2::UUID),
             updated_at = clock_timestamp()
         WHERE tenant_id = $3::UUID
           AND id = $4::UUID`,
        [targetStatus, emitted.notificationId, actor.tenantId, row.occ_id]
      );
      if (emitted.created) {
        generated += 1;
      }
    }
    return generated;
  }

  public async listNotifications(
    actor: RequestActorContext,
    query: ListNotificationsQueryDto = {}
  ): Promise<EnhancedNotificationsListResponseDto> {
    const cleanLimit = Math.min(100, Math.max(1, Number(query.limit) || 40));
    const cleanOffset = Math.max(0, Number(query.offset) || 0);
    const now = new Date();

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      // Auto-materialize any due/overdue reminders configured by this user
      await this.materializeDueRemindersForUserInTx(tx, actor, now);

      let filterByRecipientUser = true;
      if (query.adminScopeAllTenantUsers) {
        const isAdmin = await this.verifyActorIsAdminInTx(tx, actor);
        if (!isAdmin) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_NOTIFICATION_ADMIN_SCOPE_FORBIDDEN',
            title: 'Access Denied',
            farmerFriendlyDetail:
              'You can only view your own notifications unless you hold an authorised administrative role.',
          });
        }
        filterByRecipientUser = false;
      }

      const whereClauses: string[] = ['recipient_tenant_id = $1::UUID'];
      const params: unknown[] = [actor.tenantId];
      let idx = 2;

      if (filterByRecipientUser) {
        whereClauses.push(`recipient_user_id = $${idx}::UUID`);
        params.push(actor.userId);
        idx += 1;
      }

      if (!query.includeArchived) {
        whereClauses.push('COALESCE(is_archived, FALSE) = FALSE');
      }

      if (query.category && VALID_CATEGORIES.has(query.category)) {
        whereClauses.push(`category = $${idx}`);
        params.push(query.category);
        idx += 1;
      }

      if (query.priority && VALID_PRIORITIES.has(query.priority)) {
        whereClauses.push(`priority = $${idx}`);
        params.push(query.priority);
        idx += 1;
      }

      if (typeof query.isRead === 'boolean') {
        whereClauses.push(`is_read = $${idx}`);
        params.push(query.isRead);
        idx += 1;
      }

      const cleanSearch = query.search?.trim();
      if (cleanSearch) {
        whereClauses.push(
          `(preview_text ILIKE $${idx} OR localized_title_json::TEXT ILIKE $${idx} OR localized_body_json::TEXT ILIKE $${idx})`
        );
        params.push(`%${cleanSearch.slice(0, 100)}%`);
        idx += 1;
      }

      const whereSql = whereClauses.join(' AND ');

      const listRes = await tx.query<NotificationRow>(
        `SELECT *
         FROM public.in_app_notifications
         WHERE ${whereSql}
         ORDER BY created_at DESC
         LIMIT $${idx}::INTEGER OFFSET $${idx + 1}::INTEGER`,
        [...params, cleanLimit, cleanOffset]
      );

      const totalRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.in_app_notifications
         WHERE ${whereSql}`,
        params
      );

      // Unread counts scoped strictly to the recipient user (or tenant if adminScope)
      const unreadScopeSql = filterByRecipientUser
        ? 'recipient_tenant_id = $1::UUID AND recipient_user_id = $2::UUID AND is_read = FALSE AND COALESCE(is_archived, FALSE) = FALSE'
        : 'recipient_tenant_id = $1::UUID AND is_read = FALSE AND COALESCE(is_archived, FALSE) = FALSE';
      const unreadScopeParams = filterByRecipientUser
        ? [actor.tenantId, actor.userId]
        : [actor.tenantId];

      const unreadByCatRes = await tx.query<{
        category: string | null;
        cnt: string;
      }>(
        `SELECT category, COUNT(*)::TEXT AS cnt
         FROM public.in_app_notifications
         WHERE ${unreadScopeSql}
         GROUP BY category`,
        unreadScopeParams
      );

      const unreadByCategory: Record<string, number> = {};
      let unreadCount = 0;
      for (const row of unreadByCatRes.rows) {
        const count = Number.parseInt(row.cnt, 10) || 0;
        const cat = row.category ?? 'ACCOUNT_SUBSCRIPTION';
        unreadByCategory[cat] = count;
        unreadCount += count;
      }

      const overdueRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.reminder_occurrences ro
         INNER JOIN public.reminder_schedules rs ON rs.id = ro.reminder_schedule_id
         WHERE ro.tenant_id = $1::UUID
           AND ro.recipient_user_id = $2::UUID
           AND rs.status = 'ACTIVE'
           AND rs.deleted_at IS NULL
           AND ro.status IN ('PENDING', 'NOTIFIED', 'SNOOZED', 'OVERDUE')
           AND COALESCE(ro.snoozed_until, ro.due_at) < $3::TIMESTAMPTZ`,
        [actor.tenantId, actor.userId, now.toISOString()]
      );

      return {
        items: listRes.rows.map((r) =>
          this.mapNotificationRow(r, actor.locale)
        ),
        unreadCount,
        totalCount: Number.parseInt(totalRes.rows[0]?.cnt ?? '0', 10),
        overdueRemindersCount: Number.parseInt(
          overdueRes.rows[0]?.cnt ?? '0',
          10
        ),
        unreadByCategory,
        serverTimeIso: now.toISOString(),
      };
    });
  }

  public async getNotificationById(
    actor: RequestActorContext,
    notificationId: string
  ): Promise<
    InAppNotificationDto & {
      readonly deliveryAttempts: readonly NotificationDeliveryAttemptDto[];
    }
  > {
    const cleanId = this.assertUuid(notificationId, 'notification');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<NotificationRow>(
        `SELECT * FROM public.in_app_notifications
         WHERE recipient_tenant_id = $1::UUID AND id = $2::UUID
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_NOTIFICATION_NOT_FOUND',
          title: 'Notification Not Found',
          farmerFriendlyDetail: 'The requested notification could not be found.',
        });
      }
      if (row.recipient_user_id !== actor.userId) {
        const isAdmin = await this.verifyActorIsAdminInTx(tx, actor);
        if (!isAdmin) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_NOTIFICATION_RECIPIENT_MISMATCH',
            title: 'Access Denied',
            farmerFriendlyDetail:
              'You can only access your own notifications.',
          });
        }
      }

      const attemptsRes = await tx.query<{
        id: string;
        notification_id: string;
        channel: NotificationDeliveryAttemptDto['channel'];
        provider_name: string;
        delivery_status: NotificationDeliveryAttemptDto['deliveryStatus'];
        error_code: string | null;
        error_summary: string | null;
        attempted_at: Date | string;
      }>(
        `SELECT id, notification_id, channel, provider_name, delivery_status,
                error_code, error_summary, attempted_at
         FROM public.notification_delivery_attempts
         WHERE tenant_id = $1::UUID AND notification_id = $2::UUID
         ORDER BY attempted_at DESC`,
        [actor.tenantId, cleanId]
      );

      return {
        ...this.mapNotificationRow(row, actor.locale),
        deliveryAttempts: attemptsRes.rows.map((a) => ({
          id: a.id,
          notificationId: a.notification_id,
          channel: a.channel,
          providerName: a.provider_name,
          deliveryStatus: a.delivery_status,
          errorCode: a.error_code,
          errorSummary: a.error_summary,
          attemptedAt: this.toIso(a.attempted_at) ?? new Date().toISOString(),
        })),
      };
    });
  }

  public async markNotificationRead(
    actor: RequestActorContext,
    notificationId: string
  ): Promise<{ readonly read: true; readonly notificationId: string }> {
    const cleanId = this.assertUuid(notificationId, 'notification');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const checkRes = await tx.query<{ recipient_user_id: string }>(
        `SELECT recipient_user_id FROM public.in_app_notifications
         WHERE recipient_tenant_id = $1::UUID AND id = $2::UUID
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const found = checkRes.rows[0];
      if (!found) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_NOTIFICATION_NOT_FOUND',
          title: 'Notification Not Found',
          farmerFriendlyDetail: 'The requested notification could not be found.',
        });
      }
      if (found.recipient_user_id !== actor.userId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_NOTIFICATION_RECIPIENT_MISMATCH',
          title: 'Access Denied',
          farmerFriendlyDetail:
            'You can only mark your own notifications as read.',
        });
      }

      await tx.query(
        `UPDATE public.in_app_notifications
         SET is_read = TRUE, read_at = COALESCE(read_at, clock_timestamp())
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
           AND id = $3::UUID`,
        [actor.tenantId, actor.userId, cleanId]
      );
      return { read: true, notificationId: cleanId };
    });
  }

  public async markAllNotificationsRead(
    actor: RequestActorContext,
    category?: NotificationCategory
  ): Promise<{ readonly markedCount: number }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      if (category && VALID_CATEGORIES.has(category)) {
        const res = await tx.query<{ id: string }>(
          `UPDATE public.in_app_notifications
           SET is_read = TRUE, read_at = clock_timestamp()
           WHERE recipient_tenant_id = $1::UUID
             AND recipient_user_id = $2::UUID
             AND category = $3
             AND is_read = FALSE
           RETURNING id`,
          [actor.tenantId, actor.userId, category]
        );
        return { markedCount: res.rows.length };
      }
      const res = await tx.query<{ id: string }>(
        `UPDATE public.in_app_notifications
         SET is_read = TRUE, read_at = clock_timestamp()
         WHERE recipient_tenant_id = $1::UUID
           AND recipient_user_id = $2::UUID
           AND is_read = FALSE
         RETURNING id`,
        [actor.tenantId, actor.userId]
      );
      return { markedCount: res.rows.length };
    });
  }

  // ==========================================================================
  // 3. USER NOTIFICATION PREFERENCES & PWA DEVICE SUBSCRIPTIONS
  // ==========================================================================
  public async getPreferences(
    actor: RequestActorContext
  ): Promise<UserNotificationPreferencesDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const prefs = await this.ensurePreferencesInTx(
        tx,
        actor.tenantId,
        actor.userId,
        actor.locale
      );
      const devRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.notification_device_subscriptions
         WHERE tenant_id = $1::UUID
           AND user_id = $2::UUID
           AND is_active = TRUE
           AND permission_state = 'GRANTED'`,
        [actor.tenantId, actor.userId]
      );
      return this.mapPreferencesRow(
        prefs,
        Number.parseInt(devRes.rows[0]?.cnt ?? '0', 10)
      );
    });
  }

  public async updatePreferences(
    actor: RequestActorContext,
    dto: UpdateNotificationPreferencesRequestDto
  ): Promise<UserNotificationPreferencesDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const curr = await this.ensurePreferencesInTx(
        tx,
        actor.tenantId,
        actor.userId,
        actor.locale
      );

      const nextTimezone =
        dto.timezone !== undefined
          ? this.assertValidTimezone(dto.timezone)
          : curr.timezone;

      const nextLocale: SupportedFarmerLocale =
        dto.preferredLocale === 'en' ||
        dto.preferredLocale === 'hi' ||
        dto.preferredLocale === 'mr'
          ? dto.preferredLocale
          : curr.preferred_locale;

      const nextPwaState: PwaPermissionState =
        dto.pwaPermissionState && VALID_PWA_STATES.has(dto.pwaPermissionState)
          ? dto.pwaPermissionState
          : curr.pwa_permission_state;

      // Push cannot be enabled when permission is denied or unsupported
      const requestedPush =
        dto.pwaPushEnabled !== undefined
          ? Boolean(dto.pwaPushEnabled)
          : curr.pwa_push_enabled;
      const nextPwaPushEnabled =
        nextPwaState === 'DENIED' || nextPwaState === 'UNSUPPORTED'
          ? false
          : requestedPush;

      const nextQuietEnabled =
        dto.quietHoursEnabled !== undefined
          ? Boolean(dto.quietHoursEnabled)
          : curr.quiet_hours_enabled;

      const nextQuietStart =
        dto.quietHoursStart !== undefined
          ? dto.quietHoursStart
          : curr.quiet_hours_start;
      const nextQuietEnd =
        dto.quietHoursEnd !== undefined
          ? dto.quietHoursEnd
          : curr.quiet_hours_end;

      if (nextQuietEnabled) {
        if (
          !nextQuietStart ||
          !HHMM_REGEX.test(nextQuietStart) ||
          !nextQuietEnd ||
          !HHMM_REGEX.test(nextQuietEnd)
        ) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_QUIET_HOURS',
            title: 'Invalid Quiet Hours',
            farmerFriendlyDetail:
              'Please enter valid start and end times in HH:MM format (for example 22:00 to 06:00).',
          });
        }
      }

      const currCats = {
        ...buildDefaultCategoryPreferences(),
        ...this.parseJsonObject<Record<string, boolean>>(
          curr.category_preferences_json,
          {}
        ),
      };
      if (dto.categoryPreferences && typeof dto.categoryPreferences === 'object') {
        for (const cat of ALL_NOTIFICATION_CATEGORIES) {
          if (typeof dto.categoryPreferences[cat] === 'boolean') {
            // Essential transactional categories always remain enabled in-app
            currCats[cat] = ESSENTIAL_TRANSACTIONAL_CATEGORIES.has(cat)
              ? true
              : Boolean(dto.categoryPreferences[cat]);
          }
        }
      }

      const updated = await tx.query<PreferenceRow>(
        `UPDATE public.user_notification_preferences
         SET timezone = $1,
             preferred_locale = $2,
             in_app_enabled = $3,
             pwa_push_enabled = $4,
             pwa_permission_state = $5,
             email_enabled = $6,
             sms_enabled = $7,
             quiet_hours_enabled = $8,
             quiet_hours_start = $9,
             quiet_hours_end = $10,
             category_preferences_json = $11::JSONB,
             updated_at = clock_timestamp()
         WHERE tenant_id = $12::UUID AND user_id = $13::UUID
         RETURNING *`,
        [
          nextTimezone,
          nextLocale,
          dto.inAppEnabled !== undefined
            ? Boolean(dto.inAppEnabled)
            : curr.in_app_enabled,
          nextPwaPushEnabled,
          nextPwaState,
          dto.emailEnabled !== undefined
            ? Boolean(dto.emailEnabled)
            : curr.email_enabled,
          dto.smsEnabled !== undefined ? Boolean(dto.smsEnabled) : curr.sms_enabled,
          nextQuietEnabled,
          nextQuietEnabled ? nextQuietStart : null,
          nextQuietEnabled ? nextQuietEnd : null,
          JSON.stringify(currCats),
          actor.tenantId,
          actor.userId,
        ]
      );

      // If browser push permission became denied or revoked, deactivate existing device subscriptions
      if (nextPwaState === 'DENIED' || nextPwaState === 'UNSUPPORTED') {
        await tx.query(
          `UPDATE public.notification_device_subscriptions
           SET is_active = FALSE,
               permission_state = 'DENIED',
               revoked_at = COALESCE(revoked_at, clock_timestamp()),
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND user_id = $2::UUID AND is_active = TRUE`,
          [actor.tenantId, actor.userId]
        );
      }

      const devRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt
         FROM public.notification_device_subscriptions
         WHERE tenant_id = $1::UUID
           AND user_id = $2::UUID
           AND is_active = TRUE
           AND permission_state = 'GRANTED'`,
        [actor.tenantId, actor.userId]
      );

      return this.mapPreferencesRow(
        updated.rows[0],
        Number.parseInt(devRes.rows[0]?.cnt ?? '0', 10)
      );
    });
  }

  private mapPreferencesRow(
    row: PreferenceRow,
    activeDeviceSubscriptionsCount: number
  ): UserNotificationPreferencesDto {
    const mergedCats = {
      ...buildDefaultCategoryPreferences(),
      ...this.parseJsonObject<Record<string, boolean>>(
        row.category_preferences_json,
        {}
      ),
    };
    for (const essential of ESSENTIAL_TRANSACTIONAL_CATEGORIES) {
      mergedCats[essential] = true;
    }
    return {
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      timezone: row.timezone || DEFAULT_TIMEZONE,
      preferredLocale: row.preferred_locale,
      inAppEnabled: Boolean(row.in_app_enabled),
      pwaPushEnabled: Boolean(row.pwa_push_enabled),
      pwaPermissionState: row.pwa_permission_state,
      emailEnabled: Boolean(row.email_enabled),
      smsEnabled: Boolean(row.sms_enabled),
      emailExternalDeliveryAvailable:
        this.emailProvider.isConfiguredAndEnabled(),
      smsExternalDeliveryAvailable: this.smsProvider.isConfiguredAndEnabled(),
      quietHoursEnabled: Boolean(row.quiet_hours_enabled),
      quietHoursStart: row.quiet_hours_start,
      quietHoursEnd: row.quiet_hours_end,
      categoryPreferences: mergedCats,
      activeDeviceSubscriptionsCount,
      updatedAt: this.toIso(row.updated_at) ?? new Date().toISOString(),
    };
  }

  public async registerDeviceSubscription(
    actor: RequestActorContext,
    dto: RegisterDeviceSubscriptionRequestDto
  ): Promise<DeviceSubscriptionDto> {
    const rawEndpoint = String(dto.endpointUrl ?? '').trim();
    const p256dhKey = String(dto.p256dhKey ?? '').trim();
    const authSecret = String(dto.authSecret ?? '').trim();

    if (!rawEndpoint || rawEndpoint.length > 2048 || !p256dhKey || !authSecret) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PUSH_SUBSCRIPTION',
        title: 'Invalid Push Subscription',
        farmerFriendlyDetail:
          'Browser push subscription requires a valid HTTPS endpoint and encryption keys.',
      });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawEndpoint);
    } catch {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PUSH_ENDPOINT',
        title: 'Invalid Push Endpoint',
        farmerFriendlyDetail: 'Push notification endpoint must be a valid HTTPS URL.',
      });
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      isPrivateOrLocalHostname(parsedUrl.hostname)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_UNSAFE_PUSH_ENDPOINT',
        title: 'Unsafe Push Endpoint',
        farmerFriendlyDetail:
          'Push notification endpoint must use a public HTTPS push service URL.',
      });
    }

    const endpointHash = createHash('sha256')
      .update(rawEndpoint, 'utf8')
      .digest('hex');

    const permState =
      dto.permissionState === 'DENIED' || dto.permissionState === 'REVOKED'
        ? dto.permissionState
        : 'GRANTED';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.ensurePreferencesInTx(
        tx,
        actor.tenantId,
        actor.userId,
        actor.locale
      );

      const res = await tx.query<{
        id: string;
        endpoint_url: string;
        endpoint_hash: string;
        device_label: string | null;
        user_agent_summary: string | null;
        permission_state: 'GRANTED' | 'DENIED' | 'REVOKED';
        is_active: boolean;
        last_seen_at: Date | string;
        created_at: Date | string;
      }>(
        `INSERT INTO public.notification_device_subscriptions (
           id, tenant_id, user_id, endpoint_url, endpoint_hash,
           p256dh_key, auth_secret, user_agent_summary, device_label,
           permission_state, is_active, last_seen_at
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4, $5,
           $6, $7, $8, $9,
           $10, $11, clock_timestamp()
         )
         ON CONFLICT (tenant_id, user_id, endpoint_hash) DO UPDATE SET
           p256dh_key = EXCLUDED.p256dh_key,
           auth_secret = EXCLUDED.auth_secret,
           user_agent_summary = EXCLUDED.user_agent_summary,
           device_label = EXCLUDED.device_label,
           permission_state = EXCLUDED.permission_state,
           is_active = EXCLUDED.is_active,
           revoked_at = CASE WHEN EXCLUDED.is_active THEN NULL ELSE clock_timestamp() END,
           last_seen_at = clock_timestamp(),
           updated_at = clock_timestamp()
         RETURNING id, endpoint_url, endpoint_hash, device_label, user_agent_summary,
                   permission_state, is_active, last_seen_at, created_at`,
        [
          generateUuidV7(),
          actor.tenantId,
          actor.userId,
          rawEndpoint,
          endpointHash,
          p256dhKey.slice(0, 512),
          authSecret.slice(0, 512),
          dto.userAgentSummary?.trim().slice(0, 160) || null,
          dto.deviceLabel?.trim().slice(0, 80) || null,
          permState,
          permState === 'GRANTED',
        ]
      );

      if (permState === 'GRANTED') {
        await tx.query(
          `UPDATE public.user_notification_preferences
           SET pwa_push_enabled = TRUE,
               pwa_permission_state = 'GRANTED',
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
          [actor.tenantId, actor.userId]
        );
      }

      const row = res.rows[0];
      return {
        id: row.id,
        endpointHost: parsedUrl.hostname,
        endpointHashPrefix: row.endpoint_hash.slice(0, 12),
        deviceLabel: row.device_label,
        userAgentSummary: row.user_agent_summary,
        permissionState: row.permission_state,
        isActive: Boolean(row.is_active),
        lastSeenAt: this.toIso(row.last_seen_at) ?? new Date().toISOString(),
        createdAt: this.toIso(row.created_at) ?? new Date().toISOString(),
      };
    });
  }

  public async listDeviceSubscriptions(
    actor: RequestActorContext
  ): Promise<{ readonly items: readonly DeviceSubscriptionDto[] }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{
        id: string;
        endpoint_url: string;
        endpoint_hash: string;
        device_label: string | null;
        user_agent_summary: string | null;
        permission_state: 'GRANTED' | 'DENIED' | 'REVOKED';
        is_active: boolean;
        last_seen_at: Date | string;
        created_at: Date | string;
      }>(
        `SELECT id, endpoint_url, endpoint_hash, device_label, user_agent_summary,
                permission_state, is_active, last_seen_at, created_at
         FROM public.notification_device_subscriptions
         WHERE tenant_id = $1::UUID AND user_id = $2::UUID
         ORDER BY updated_at DESC`,
        [actor.tenantId, actor.userId]
      );

      return {
        items: res.rows.map((r) => {
          let host = 'unknown';
          try {
            host = new URL(r.endpoint_url).hostname;
          } catch {
            host = 'unknown';
          }
          return {
            id: r.id,
            endpointHost: host,
            endpointHashPrefix: r.endpoint_hash.slice(0, 12),
            deviceLabel: r.device_label,
            userAgentSummary: r.user_agent_summary,
            permissionState: r.permission_state,
            isActive: Boolean(r.is_active),
            lastSeenAt: this.toIso(r.last_seen_at) ?? new Date().toISOString(),
            createdAt: this.toIso(r.created_at) ?? new Date().toISOString(),
          };
        }),
      };
    });
  }

  public async revokeDeviceSubscription(
    actor: RequestActorContext,
    subscriptionId: string
  ): Promise<{ readonly revoked: true; readonly subscriptionId: string }> {
    const cleanId = this.assertUuid(subscriptionId, 'device subscription');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{ id: string }>(
        `UPDATE public.notification_device_subscriptions
         SET is_active = FALSE,
             permission_state = 'REVOKED',
             revoked_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID
           AND user_id = $2::UUID
           AND id = $3::UUID
         RETURNING id`,
        [actor.tenantId, actor.userId, cleanId]
      );
      if (!res.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_DEVICE_SUBSCRIPTION_NOT_FOUND',
          title: 'Device Subscription Not Found',
          farmerFriendlyDetail:
            'The requested device notification subscription was not found.',
        });
      }
      return { revoked: true, subscriptionId: cleanId };
    });
  }

  // ==========================================================================
  // 4. REMINDER SCHEDULES & OCCURRENCES (WITH OWNERSHIP + GC-17 QUOTA)
  // ==========================================================================
  private async validateFarmPlotCropLinksInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    input: {
      readonly farmId?: string | null;
      readonly plotId?: string | null;
      readonly cropCycleId?: string | null;
    }
  ): Promise<{
    readonly farmId: string | null;
    readonly plotId: string | null;
    readonly cropCycleId: string | null;
  }> {
    let farmId = input.farmId ? this.assertUuid(input.farmId, 'farm') : null;
    let plotId = input.plotId ? this.assertUuid(input.plotId, 'plot') : null;
    const cropCycleId = input.cropCycleId
      ? this.assertUuid(input.cropCycleId, 'crop cycle')
      : null;

    if (cropCycleId) {
      const ccRes = await tx.query<{
        farm_id: string;
        plot_id: string;
      }>(
        `SELECT farm_id, plot_id
         FROM public.crop_cycles
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         LIMIT 1`,
        [tenantId, cropCycleId]
      );
      const cc = ccRes.rows[0];
      if (!cc) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_CROP_CYCLE_NOT_FOUND',
          title: 'Crop Cycle Not Found',
          farmerFriendlyDetail:
            'The selected crop cycle does not belong to your workspace.',
        });
      }
      if (plotId && plotId !== cc.plot_id) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_REMINDER_HIERARCHY_MISMATCH',
          title: 'Plot and Crop Cycle Mismatch',
          farmerFriendlyDetail:
            'The selected crop cycle does not belong to the chosen plot.',
        });
      }
      if (farmId && farmId !== cc.farm_id) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_REMINDER_HIERARCHY_MISMATCH',
          title: 'Farm and Crop Cycle Mismatch',
          farmerFriendlyDetail:
            'The selected crop cycle does not belong to the chosen farm.',
        });
      }
      farmId = cc.farm_id;
      plotId = cc.plot_id;
    }

    if (plotId) {
      const plotRes = await tx.query<{ farm_id: string }>(
        `SELECT farm_id
         FROM public.plots
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         LIMIT 1`,
        [tenantId, plotId]
      );
      const plot = plotRes.rows[0];
      if (!plot) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_PLOT_NOT_FOUND',
          title: 'Plot Not Found',
          farmerFriendlyDetail:
            'The selected plot does not belong to your workspace.',
        });
      }
      if (farmId && farmId !== plot.farm_id) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_REMINDER_HIERARCHY_MISMATCH',
          title: 'Farm and Plot Mismatch',
          farmerFriendlyDetail:
            'The selected plot does not belong to the chosen farm.',
        });
      }
      farmId = plot.farm_id;
    }

    if (farmId) {
      const farmRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.farms
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         LIMIT 1`,
        [tenantId, farmId]
      );
      if (!farmRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_FARM_NOT_FOUND',
          title: 'Farm Not Found',
          farmerFriendlyDetail:
            'The selected farm does not belong to your workspace.',
        });
      }
    }

    return { farmId, plotId, cropCycleId };
  }

  private async hydrateReminderScheduleInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    scheduleId: string,
    now: Date = new Date()
  ): Promise<ReminderScheduleDto | null> {
    const res = await tx.query<ReminderScheduleRow>(
      `SELECT
         rs.*,
         f.display_alias AS farm_name,
         p.display_alias AS plot_name,
         cc.crop_name
       FROM public.reminder_schedules rs
       LEFT JOIN public.farms f ON f.id = rs.farm_id AND f.tenant_id = rs.tenant_id
       LEFT JOIN public.plots p ON p.id = rs.plot_id AND p.tenant_id = rs.tenant_id
       LEFT JOIN public.crop_cycles cc ON cc.id = rs.crop_cycle_id AND cc.tenant_id = rs.tenant_id
       WHERE rs.tenant_id = $1::UUID AND rs.id = $2::UUID
       LIMIT 1`,
      [tenantId, scheduleId]
    );
    const row = res.rows[0];
    if (!row) return null;

    const occRes = await tx.query<ReminderOccurrenceRow>(
      `SELECT *
       FROM public.reminder_occurrences
       WHERE tenant_id = $1::UUID AND reminder_schedule_id = $2::UUID
       ORDER BY
         CASE WHEN status IN ('OVERDUE', 'PENDING', 'NOTIFIED', 'SNOOZED') THEN 0 ELSE 1 END,
         occurrence_index DESC
       LIMIT 1`,
      [tenantId, scheduleId]
    );
    const occRow = occRes.rows[0];
    return this.mapReminderRow(row, occRow ?? null, now);
  }

  private mapReminderRow(
    row: ReminderScheduleRow,
    occRow: ReminderOccurrenceRow | null,
    now: Date
  ): ReminderScheduleDto {
    let currentOccurrence: ReminderOccurrenceDto | null = null;
    let isOverdue = false;

    if (occRow) {
      const dueIso = this.toIso(occRow.due_at) ?? new Date().toISOString();
      const snoozedIso = this.toIso(occRow.snoozed_until);
      const effectiveIso = snoozedIso ?? dueIso;
      const occOpen =
        occRow.status !== 'COMPLETED' && occRow.status !== 'DISMISSED';
      const occOverdue =
        occOpen &&
        row.status === 'ACTIVE' &&
        new Date(effectiveIso).getTime() < now.getTime();
      isOverdue = occOverdue;

      currentOccurrence = {
        id: occRow.id,
        reminderScheduleId: occRow.reminder_schedule_id,
        occurrenceIndex: Number(occRow.occurrence_index),
        dueAt: dueIso,
        snoozedUntil: snoozedIso,
        effectiveDueAt: effectiveIso,
        status: occOverdue ? 'OVERDUE' : occRow.status,
        isOverdue: occOverdue,
        completedAt: this.toIso(occRow.completed_at),
        notificationId: occRow.notification_id,
      };
    }

    return {
      id: row.id,
      tenantId: row.tenant_id,
      recipientUserId: row.recipient_user_id,
      clientMutationId: row.client_mutation_id,
      title: row.title,
      notes: row.notes,
      category: row.category,
      priority: row.priority,
      farmId: row.farm_id,
      farmName: row.farm_name ?? null,
      plotId: row.plot_id,
      plotName: row.plot_name ?? null,
      cropCycleId: row.crop_cycle_id,
      cropName: row.crop_name ?? null,
      scheduledAt: this.toIso(row.scheduled_at) ?? new Date().toISOString(),
      timezone: row.timezone || DEFAULT_TIMEZONE,
      recurrenceType: row.recurrence_type,
      recurrenceInterval: Number(row.recurrence_interval || 1),
      recurrenceEndAt: this.toIso(row.recurrence_end_at),
      nextDueAt: this.toIso(row.next_due_at),
      status: row.status,
      currentOccurrence,
      isOverdue,
      syncSource: 'SERVER_CONFIRMED',
      createdAt: this.toIso(row.created_at) ?? new Date().toISOString(),
      updatedAt: this.toIso(row.updated_at) ?? new Date().toISOString(),
    };
  }

  public async createReminder(
    actor: RequestActorContext,
    dto: CreateReminderScheduleRequestDto
  ): Promise<ReminderMutationResponseDto> {
    const title = String(dto.title ?? '').trim();
    if (!title || title.length > 160) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_REMINDER_TITLE',
        title: 'Reminder Title Required',
        farmerFriendlyDetail:
          'Please enter a clear reminder title between 1 and 160 characters.',
      });
    }
    if (!dto.category || !VALID_CATEGORIES.has(dto.category)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_REMINDER_CATEGORY',
        title: 'Invalid Reminder Category',
        farmerFriendlyDetail: 'Please select a valid reminder category.',
      });
    }
    const priority: NotificationPriority =
      dto.priority && VALID_PRIORITIES.has(dto.priority)
        ? dto.priority
        : 'NORMAL';
    const scheduledAt = this.assertIsoDate(dto.scheduledAt, 'scheduled time');
    const recurrenceType: ReminderRecurrenceType =
      dto.recurrenceType && VALID_RECURRENCE_TYPES.has(dto.recurrenceType)
        ? dto.recurrenceType
        : 'NONE';
    const recurrenceInterval = Math.max(
      1,
      Math.min(365, Math.trunc(Number(dto.recurrenceInterval) || 1))
    );
    const recurrenceEndAt = dto.recurrenceEndAt
      ? this.assertIsoDate(dto.recurrenceEndAt, 'recurrence end date')
      : null;
    if (recurrenceEndAt && recurrenceEndAt.getTime() < scheduledAt.getTime()) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_RECURRENCE_END',
        title: 'Invalid Recurrence End Date',
        farmerFriendlyDetail:
          'Recurrence end date must be after the first scheduled reminder date.',
      });
    }
    const clientMutationId = dto.clientMutationId?.trim().slice(0, 120) || null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      // 1. Offline / retry idempotency check BEFORE quota check
      if (clientMutationId) {
        const dupRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.reminder_schedules
           WHERE tenant_id = $1::UUID
             AND recipient_user_id = $2::UUID
             AND client_mutation_id = $3
           LIMIT 1`,
          [actor.tenantId, actor.userId, clientMutationId]
        );
        if (dupRes.rows[0]) {
          const existing = await this.hydrateReminderScheduleInTx(
            tx,
            actor.tenantId,
            dupRes.rows[0].id
          );
          if (existing) {
            return {
              reminder: existing,
              duplicateIgnored: true,
              nextOccurrenceCreated: false,
            };
          }
        }
      }

      // 2. Enforce GC-17 subscription quota (preserves FARMER_FREE up to 10 active reminders)
      const quotaDecision =
        await this.entitlementService.evaluateAndReserveUsageQuotaInTx(
          tx,
          actor,
          'max_active_reminders',
          1
        );
      if (!quotaDecision.allowed) {
        throwFarmerDomainError({
          status:
            quotaDecision.decision === 'TENANT_NOT_AUTHORIZED'
              ? HttpStatus.FORBIDDEN
              : HttpStatus.PAYMENT_REQUIRED,
          errorCode: `ERR_SUBSCRIPTION_${quotaDecision.decision}`,
          title: 'Active Reminder Limit Reached',
          farmerFriendlyDetail:
            quotaDecision.localizedReason[actor.locale] ?? quotaDecision.reason,
        });
      }

      const prefs = await this.ensurePreferencesInTx(
        tx,
        actor.tenantId,
        actor.userId,
        actor.locale
      );
      const timezone = this.assertValidTimezone(dto.timezone ?? prefs.timezone);

      // 3. Validate farm / plot / crop-cycle ownership & relational hierarchy
      const links = await this.validateFarmPlotCropLinksInTx(tx, actor.tenantId, {
        farmId: dto.farmId,
        plotId: dto.plotId,
        cropCycleId: dto.cropCycleId,
      });

      const scheduleId = generateUuidV7();
      const occId = generateUuidV7();

      await tx.query(
        `INSERT INTO public.reminder_schedules (
           id, tenant_id, recipient_user_id, created_by_user_id,
           client_mutation_id, title, notes, category, priority,
           farm_id, plot_id, crop_cycle_id,
           scheduled_at, timezone, recurrence_type, recurrence_interval,
           recurrence_end_at, next_due_at, status
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, $6, $7, $8, $9,
           $10::UUID, $11::UUID, $12::UUID,
           $13::TIMESTAMPTZ, $14, $15, $16::INTEGER,
           $17::TIMESTAMPTZ, $13::TIMESTAMPTZ, 'ACTIVE'
         )`,
        [
          scheduleId,
          actor.tenantId,
          actor.userId,
          actor.userId,
          clientMutationId,
          title,
          dto.notes?.trim().slice(0, 1000) || null,
          dto.category,
          priority,
          links.farmId,
          links.plotId,
          links.cropCycleId,
          scheduledAt.toISOString(),
          timezone,
          recurrenceType,
          recurrenceInterval,
          recurrenceEndAt ? recurrenceEndAt.toISOString() : null,
        ]
      );

      await tx.query(
        `INSERT INTO public.reminder_occurrences (
           id, tenant_id, reminder_schedule_id, recipient_user_id,
           occurrence_index, due_at, status
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           1, $5::TIMESTAMPTZ, 'PENDING'
         )`,
        [occId, actor.tenantId, scheduleId, actor.userId, scheduledAt.toISOString()]
      );

      // Materialize immediately if already due/overdue
      await this.materializeDueRemindersForUserInTx(tx, actor);

      const created = await this.hydrateReminderScheduleInTx(
        tx,
        actor.tenantId,
        scheduleId
      );
      return {
        reminder: created!,
        duplicateIgnored: false,
        nextOccurrenceCreated: true,
      };
    });
  }

  public async listReminders(
    actor: RequestActorContext,
    filter: {
      readonly status?: string;
      readonly category?: NotificationCategory;
      readonly farmId?: string;
      readonly overdueOnly?: boolean;
      readonly dateFrom?: string;
      readonly dateTo?: string;
    } = {}
  ): Promise<RemindersListResponseDto> {
    const now = new Date();
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.materializeDueRemindersForUserInTx(tx, actor, now);

      const whereClauses: string[] = [
        'rs.tenant_id = $1::UUID',
        'rs.recipient_user_id = $2::UUID',
        'rs.deleted_at IS NULL',
        "rs.status <> 'DELETED'",
      ];
      const params: unknown[] = [actor.tenantId, actor.userId];
      let idx = 3;

      if (
        filter.status &&
        ['ACTIVE', 'PAUSED', 'COMPLETED'].includes(filter.status)
      ) {
        whereClauses.push(`rs.status = $${idx}`);
        params.push(filter.status);
        idx += 1;
      }

      if (filter.category && VALID_CATEGORIES.has(filter.category)) {
        whereClauses.push(`rs.category = $${idx}`);
        params.push(filter.category);
        idx += 1;
      }

      if (filter.farmId && UUID_REGEX.test(filter.farmId)) {
        whereClauses.push(`rs.farm_id = $${idx}::UUID`);
        params.push(filter.farmId);
        idx += 1;
      }

      const schedRes = await tx.query<ReminderScheduleRow>(
        `SELECT
           rs.*,
           f.display_alias AS farm_name,
           p.display_alias AS plot_name,
           cc.crop_name
         FROM public.reminder_schedules rs
         LEFT JOIN public.farms f ON f.id = rs.farm_id AND f.tenant_id = rs.tenant_id
         LEFT JOIN public.plots p ON p.id = rs.plot_id AND p.tenant_id = rs.tenant_id
         LEFT JOIN public.crop_cycles cc ON cc.id = rs.crop_cycle_id AND cc.tenant_id = rs.tenant_id
         WHERE ${whereClauses.join(' AND ')}
         ORDER BY COALESCE(rs.next_due_at, rs.scheduled_at) ASC`,
        params
      );

      const scheduleIds = schedRes.rows.map((r) => r.id);
      const occBySchedule = new Map<string, ReminderOccurrenceRow>();
      if (scheduleIds.length > 0) {
        const occRes = await tx.query<ReminderOccurrenceRow>(
          `SELECT *
           FROM public.reminder_occurrences
           WHERE tenant_id = $1::UUID
             AND reminder_schedule_id = ANY($2::UUID[])
           ORDER BY
             CASE WHEN status IN ('OVERDUE', 'PENDING', 'NOTIFIED', 'SNOOZED') THEN 0 ELSE 1 END,
             occurrence_index DESC`,
          [actor.tenantId, scheduleIds]
        );
        for (const o of occRes.rows) {
          if (!occBySchedule.has(o.reminder_schedule_id)) {
            occBySchedule.set(o.reminder_schedule_id, o);
          }
        }
      }

      let mapped = schedRes.rows.map((r) =>
        this.mapReminderRow(r, occBySchedule.get(r.id) ?? null, now)
      );

      if (filter.overdueOnly) {
        mapped = mapped.filter((r) => r.isOverdue);
      }

      if (filter.dateFrom) {
        const fromMs = new Date(filter.dateFrom).getTime();
        if (!Number.isNaN(fromMs)) {
          mapped = mapped.filter((r) => {
            const target =
              r.currentOccurrence?.effectiveDueAt ?? r.nextDueAt ?? r.scheduledAt;
            return new Date(target).getTime() >= fromMs;
          });
        }
      }
      if (filter.dateTo) {
        const toMs = new Date(filter.dateTo).getTime();
        if (!Number.isNaN(toMs)) {
          mapped = mapped.filter((r) => {
            const target =
              r.currentOccurrence?.effectiveDueAt ?? r.nextDueAt ?? r.scheduledAt;
            return new Date(target).getTime() <= toMs;
          });
        }
      }

      const todayKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: DEFAULT_TIMEZONE,
      }).format(now);

      let activeCount = 0;
      let overdueCount = 0;
      let todayCount = 0;
      let completedCount = 0;

      for (const item of mapped) {
        if (item.status === 'ACTIVE') activeCount += 1;
        if (item.status === 'COMPLETED') completedCount += 1;
        if (item.isOverdue) overdueCount += 1;
        const target =
          item.currentOccurrence?.effectiveDueAt ??
          item.nextDueAt ??
          item.scheduledAt;
        const itemDateKey = new Intl.DateTimeFormat('en-CA', {
          timeZone: item.timezone || DEFAULT_TIMEZONE,
        }).format(new Date(target));
        if (item.status === 'ACTIVE' && itemDateKey === todayKey) {
          todayCount += 1;
        }
      }

      const quotaSummary =
        await this.entitlementService.getReminderQuotaSummaryInTx(
          tx,
          actor.tenantId,
          now
        );

      return {
        items: mapped,
        totalCount: mapped.length,
        activeCount,
        overdueCount,
        todayCount,
        completedCount,
        quotaSummary,
        serverTimeIso: now.toISOString(),
      };
    });
  }

  public async updateReminder(
    actor: RequestActorContext,
    reminderId: string,
    dto: UpdateReminderScheduleRequestDto
  ): Promise<ReminderScheduleDto> {
    const cleanId = this.assertUuid(reminderId, 'reminder');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<ReminderScheduleRow>(
        `SELECT * FROM public.reminder_schedules
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_NOT_FOUND',
          title: 'Reminder Not Found',
          farmerFriendlyDetail: 'The requested reminder could not be found.',
        });
      }
      if (curr.recipient_user_id !== actor.userId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_REMINDER_ACCESS_DENIED',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You can only edit your own reminders.',
        });
      }

      const nextTitle =
        dto.title !== undefined ? dto.title.trim().slice(0, 160) : curr.title;
      if (!nextTitle) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_REMINDER_TITLE',
          title: 'Reminder Title Required',
          farmerFriendlyDetail: 'Reminder title cannot be empty.',
        });
      }
      const nextCategory =
        dto.category && VALID_CATEGORIES.has(dto.category)
          ? dto.category
          : curr.category;
      const nextPriority =
        dto.priority && VALID_PRIORITIES.has(dto.priority)
          ? dto.priority
          : curr.priority;
      const nextScheduledAt = dto.scheduledAt
        ? this.assertIsoDate(dto.scheduledAt, 'scheduled time')
        : new Date(curr.scheduled_at);
      const nextTimezone = dto.timezone
        ? this.assertValidTimezone(dto.timezone)
        : curr.timezone;
      const nextRecurrenceType =
        dto.recurrenceType && VALID_RECURRENCE_TYPES.has(dto.recurrenceType)
          ? dto.recurrenceType
          : curr.recurrence_type;
      const nextRecurrenceInterval =
        dto.recurrenceInterval !== undefined
          ? Math.max(1, Math.min(365, Math.trunc(Number(dto.recurrenceInterval) || 1)))
          : curr.recurrence_interval;
      const nextRecurrenceEndAt =
        dto.recurrenceEndAt !== undefined
          ? dto.recurrenceEndAt
            ? this.assertIsoDate(dto.recurrenceEndAt, 'recurrence end date')
            : null
          : curr.recurrence_end_at
            ? new Date(curr.recurrence_end_at)
            : null;
      const nextStatus: ReminderScheduleStatus =
        dto.status && ['ACTIVE', 'PAUSED', 'COMPLETED'].includes(dto.status)
          ? dto.status
          : curr.status;

      const links = await this.validateFarmPlotCropLinksInTx(tx, actor.tenantId, {
        farmId: dto.farmId !== undefined ? dto.farmId : curr.farm_id,
        plotId: dto.plotId !== undefined ? dto.plotId : curr.plot_id,
        cropCycleId:
          dto.cropCycleId !== undefined ? dto.cropCycleId : curr.crop_cycle_id,
      });

      await tx.query(
        `UPDATE public.reminder_schedules
         SET title = $1,
             notes = $2,
             category = $3,
             priority = $4,
             farm_id = $5::UUID,
             plot_id = $6::UUID,
             crop_cycle_id = $7::UUID,
             scheduled_at = $8::TIMESTAMPTZ,
             next_due_at = $8::TIMESTAMPTZ,
             timezone = $9,
             recurrence_type = $10,
             recurrence_interval = $11::INTEGER,
             recurrence_end_at = $12::TIMESTAMPTZ,
             status = $13,
             updated_at = clock_timestamp()
         WHERE tenant_id = $14::UUID AND id = $15::UUID`,
        [
          nextTitle,
          dto.notes !== undefined
            ? dto.notes?.trim().slice(0, 1000) || null
            : curr.notes,
          nextCategory,
          nextPriority,
          links.farmId,
          links.plotId,
          links.cropCycleId,
          nextScheduledAt.toISOString(),
          nextTimezone,
          nextRecurrenceType,
          nextRecurrenceInterval,
          nextRecurrenceEndAt ? nextRecurrenceEndAt.toISOString() : null,
          nextStatus,
          actor.tenantId,
          cleanId,
        ]
      );

      // Update latest open occurrence due time if rescheduled
      if (dto.scheduledAt) {
        await tx.query(
          `UPDATE public.reminder_occurrences
           SET due_at = $1::TIMESTAMPTZ,
               snoozed_until = NULL,
               status = 'PENDING',
               updated_at = clock_timestamp()
           WHERE tenant_id = $2::UUID
             AND reminder_schedule_id = $3::UUID
             AND status IN ('PENDING', 'NOTIFIED', 'SNOOZED', 'OVERDUE')`,
          [nextScheduledAt.toISOString(), actor.tenantId, cleanId]
        );
      }

      const updated = await this.hydrateReminderScheduleInTx(
        tx,
        actor.tenantId,
        cleanId
      );
      return updated!;
    });
  }

  public async deleteReminder(
    actor: RequestActorContext,
    reminderId: string
  ): Promise<{ readonly deleted: true; readonly reminderId: string }> {
    const cleanId = this.assertUuid(reminderId, 'reminder');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<{ recipient_user_id: string }>(
        `SELECT recipient_user_id FROM public.reminder_schedules
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_NOT_FOUND',
          title: 'Reminder Not Found',
          farmerFriendlyDetail: 'The requested reminder could not be found.',
        });
      }
      if (curr.recipient_user_id !== actor.userId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_REMINDER_ACCESS_DENIED',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You can only delete your own reminders.',
        });
      }

      await tx.query(
        `UPDATE public.reminder_schedules
         SET status = 'DELETED',
             deleted_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      await tx.query(
        `UPDATE public.reminder_occurrences
         SET status = 'DISMISSED', updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID
           AND reminder_schedule_id = $2::UUID
           AND status IN ('PENDING', 'NOTIFIED', 'SNOOZED', 'OVERDUE')`,
        [actor.tenantId, cleanId]
      );
      return { deleted: true, reminderId: cleanId };
    });
  }

  public async snoozeReminder(
    actor: RequestActorContext,
    reminderId: string,
    dto: SnoozeReminderRequestDto
  ): Promise<ReminderScheduleDto> {
    const cleanId = this.assertUuid(reminderId, 'reminder');
    const now = new Date();
    let snoozeUntil: Date;

    if (dto.snoozeUntilIso) {
      snoozeUntil = this.assertIsoDate(dto.snoozeUntilIso, 'snooze time');
    } else {
      const minutes = Math.max(
        5,
        Math.min(60 * 24 * 30, Math.trunc(Number(dto.snoozeMinutes) || 60))
      );
      snoozeUntil = new Date(now.getTime() + minutes * 60 * 1000);
    }

    if (snoozeUntil.getTime() <= now.getTime()) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_SNOOZE_TIME',
        title: 'Snooze Time Must Be In Future',
        farmerFriendlyDetail:
          'Please pick a future snooze time to postpone this reminder.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const currRes = await tx.query<ReminderScheduleRow>(
        `SELECT * FROM public.reminder_schedules
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_NOT_FOUND',
          title: 'Reminder Not Found',
          farmerFriendlyDetail: 'The requested reminder could not be found.',
        });
      }
      if (curr.recipient_user_id !== actor.userId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_REMINDER_ACCESS_DENIED',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You can only snooze your own reminders.',
        });
      }

      const occRes = await tx.query<{ id: string }>(
        `SELECT id FROM public.reminder_occurrences
         WHERE tenant_id = $1::UUID
           AND reminder_schedule_id = $2::UUID
           AND status IN ('PENDING', 'NOTIFIED', 'SNOOZED', 'OVERDUE')
         ORDER BY occurrence_index DESC
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      if (!occRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_REMINDER_NO_OPEN_OCCURRENCE',
          title: 'Reminder Already Completed',
          farmerFriendlyDetail: 'This reminder has no active occurrence to snooze.',
        });
      }

      await tx.query(
        `UPDATE public.reminder_occurrences
         SET status = 'SNOOZED',
             snoozed_until = $1::TIMESTAMPTZ,
             updated_at = clock_timestamp()
         WHERE tenant_id = $2::UUID AND id = $3::UUID`,
        [snoozeUntil.toISOString(), actor.tenantId, occRes.rows[0].id]
      );
      await tx.query(
        `UPDATE public.reminder_schedules
         SET next_due_at = $1::TIMESTAMPTZ,
             updated_at = clock_timestamp()
         WHERE tenant_id = $2::UUID AND id = $3::UUID`,
        [snoozeUntil.toISOString(), actor.tenantId, cleanId]
      );

      const updated = await this.hydrateReminderScheduleInTx(
        tx,
        actor.tenantId,
        cleanId,
        now
      );
      return updated!;
    });
  }

  public async completeReminder(
    actor: RequestActorContext,
    reminderId: string,
    dto: CompleteReminderRequestDto = {}
  ): Promise<ReminderMutationResponseDto> {
    const cleanId = this.assertUuid(reminderId, 'reminder');
    const completionKey =
      dto.completionIdempotencyKey?.trim().slice(0, 120) || null;
    const now = new Date();

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      // Idempotency guard: prevent duplicate completion actions (e.g. offline replay)
      if (completionKey) {
        const dupOcc = await tx.query<{ reminder_schedule_id: string }>(
          `SELECT reminder_schedule_id
           FROM public.reminder_occurrences
           WHERE tenant_id = $1::UUID
             AND recipient_user_id = $2::UUID
             AND completion_idempotency_key = $3
           LIMIT 1`,
          [actor.tenantId, actor.userId, completionKey]
        );
        if (dupOcc.rows[0]) {
          const existing = await this.hydrateReminderScheduleInTx(
            tx,
            actor.tenantId,
            dupOcc.rows[0].reminder_schedule_id,
            now
          );
          if (existing) {
            return {
              reminder: existing,
              duplicateIgnored: true,
              nextOccurrenceCreated: false,
            };
          }
        }
      }

      const currRes = await tx.query<ReminderScheduleRow>(
        `SELECT * FROM public.reminder_schedules
         WHERE tenant_id = $1::UUID AND id = $2::UUID AND deleted_at IS NULL
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const curr = currRes.rows[0];
      if (!curr) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_REMINDER_NOT_FOUND',
          title: 'Reminder Not Found',
          farmerFriendlyDetail: 'The requested reminder could not be found.',
        });
      }
      if (curr.recipient_user_id !== actor.userId) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_REMINDER_ACCESS_DENIED',
          title: 'Access Denied',
          farmerFriendlyDetail: 'You can only complete your own reminders.',
        });
      }

      const occRes = await tx.query<ReminderOccurrenceRow>(
        `SELECT * FROM public.reminder_occurrences
         WHERE tenant_id = $1::UUID
           AND reminder_schedule_id = $2::UUID
           AND status IN ('PENDING', 'NOTIFIED', 'SNOOZED', 'OVERDUE')
         ORDER BY occurrence_index DESC
         LIMIT 1`,
        [actor.tenantId, cleanId]
      );
      const openOcc = occRes.rows[0];
      if (!openOcc) {
        const alreadyDone = await this.hydrateReminderScheduleInTx(
          tx,
          actor.tenantId,
          cleanId,
          now
        );
        return {
          reminder: alreadyDone!,
          duplicateIgnored: true,
          nextOccurrenceCreated: false,
        };
      }

      await tx.query(
        `UPDATE public.reminder_occurrences
         SET status = 'COMPLETED',
             completed_at = clock_timestamp(),
             completed_by_user_id = $1::UUID,
             completion_idempotency_key = COALESCE($2, completion_idempotency_key),
             updated_at = clock_timestamp()
         WHERE tenant_id = $3::UUID AND id = $4::UUID`,
        [actor.userId, completionKey, actor.tenantId, openOcc.id]
      );

      // Mark linked reminder notification as read if present
      if (openOcc.notification_id) {
        await tx.query(
          `UPDATE public.in_app_notifications
           SET is_read = TRUE, read_at = COALESCE(read_at, clock_timestamp())
           WHERE recipient_tenant_id = $1::UUID
             AND recipient_user_id = $2::UUID
             AND id = $3::UUID`,
          [actor.tenantId, actor.userId, openOcc.notification_id]
        );
      }

      // Compute next occurrence if recurring and within recurrence_end_at
      const nextDue = this.computeNextOccurrenceDate(
        new Date(openOcc.due_at),
        curr.recurrence_type,
        curr.recurrence_interval
      );
      const endAt = curr.recurrence_end_at ? new Date(curr.recurrence_end_at) : null;
      const shouldSpawnNext =
        nextDue !== null && (!endAt || nextDue.getTime() <= endAt.getTime());

      if (shouldSpawnNext && nextDue) {
        await tx.query(
          `INSERT INTO public.reminder_occurrences (
             id, tenant_id, reminder_schedule_id, recipient_user_id,
             occurrence_index, due_at, status
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID,
             $5::INTEGER, $6::TIMESTAMPTZ, 'PENDING'
           ) ON CONFLICT (reminder_schedule_id, occurrence_index) DO NOTHING`,
          [
            generateUuidV7(),
            actor.tenantId,
            cleanId,
            actor.userId,
            Number(openOcc.occurrence_index) + 1,
            nextDue.toISOString(),
          ]
        );
        await tx.query(
          `UPDATE public.reminder_schedules
           SET next_due_at = $1::TIMESTAMPTZ,
               updated_at = clock_timestamp()
           WHERE tenant_id = $2::UUID AND id = $3::UUID`,
          [nextDue.toISOString(), actor.tenantId, cleanId]
        );
      } else {
        await tx.query(
          `UPDATE public.reminder_schedules
           SET status = 'COMPLETED',
               next_due_at = NULL,
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, cleanId]
        );
      }

      const updated = await this.hydrateReminderScheduleInTx(
        tx,
        actor.tenantId,
        cleanId,
        now
      );
      return {
        reminder: updated!,
        duplicateIgnored: false,
        nextOccurrenceCreated: shouldSpawnNext,
      };
    });
  }

  // ==========================================================================
  // 5. FPO / GROUP ANNOUNCEMENT DISPATCH
  // ==========================================================================
  public async broadcastFpoAnnouncement(
    actor: RequestActorContext,
    dto: BroadcastFpoAnnouncementRequestDto
  ): Promise<BroadcastFpoAnnouncementResponseDto> {
    const titleEn = String(dto.titleEn ?? '').trim().slice(0, 140);
    const bodyEn = String(dto.bodyEn ?? '').trim().slice(0, 600);
    if (!titleEn || !bodyEn) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_ANNOUNCEMENT',
        title: 'Announcement Title and Message Required',
        farmerFriendlyDetail:
          'Please provide both a clear title and message for the group announcement.',
      });
    }

    const announcementId = generateUuidV7();
    const baseDedup =
      dto.idempotencyKey?.trim().slice(0, 80) || announcementId;
    const priority: NotificationPriority =
      dto.priority && VALID_PRIORITIES.has(dto.priority)
        ? dto.priority
        : 'HIGH';

    const localizedTitle: MultilingualMessage = {
      en: titleEn,
      hi: dto.titleHi?.trim().slice(0, 140) || titleEn,
      mr: dto.titleMr?.trim().slice(0, 140) || titleEn,
    };
    const localizedBody: MultilingualMessage = {
      en: bodyEn,
      hi: dto.bodyHi?.trim().slice(0, 600) || bodyEn,
      mr: dto.bodyMr?.trim().slice(0, 600) || bodyEn,
    };

    // Determine authorised recipients: active members of the actor's FPO group (if groupProfileId provided)
    // or active users inside the actor's own tenant workspace.
    const recipients: { tenantId: string; userId: string }[] = [];

    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      if (dto.groupProfileId) {
        const cleanGroupId = this.assertUuid(dto.groupProfileId, 'FPO group');
        const ownerRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.farmer_group_profiles
           WHERE id = $1::UUID AND owner_tenant_id = $2::UUID
           LIMIT 1`,
          [cleanGroupId, actor.tenantId]
        );
        if (!ownerRes.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_FPO_ANNOUNCEMENT_FORBIDDEN',
            title: 'Not Authorised for FPO Announcements',
            farmerFriendlyDetail:
              'Only authorised FPO administrators can broadcast announcements for this farmer group.',
          });
        }
        const membersRes = await tx.query<{
          member_tenant_id: string;
          member_user_id: string | null;
        }>(
          `SELECT member_tenant_id, member_user_id
           FROM public.farmer_group_memberships
           WHERE group_profile_id = $1::UUID
             AND group_owner_tenant_id = $2::UUID
             AND membership_status = 'ACTIVE'`,
          [cleanGroupId, actor.tenantId]
        );
        for (const m of membersRes.rows) {
          if (m.member_user_id) {
            recipients.push({
              tenantId: m.member_tenant_id,
              userId: m.member_user_id,
            });
          }
        }
      } else {
        // Tenant workspace broadcast (requires owner/manager/admin role)
        const roleRes = await tx.query<{
          primary_role: string | null;
          membership_role: string | null;
        }>(
          `SELECT u.primary_role, tm.membership_role
           FROM public.user_accounts u
           LEFT JOIN public.tenant_memberships tm
             ON tm.tenant_id = u.tenant_id AND tm.user_id = u.id AND tm.status = 'ACTIVE'
           WHERE u.tenant_id = $1::UUID AND u.id = $2::UUID
           LIMIT 1`,
          [actor.tenantId, actor.userId]
        );
        const roleRow = roleRes.rows[0];
        const allowedRoles = new Set([
          'FARM_OWNER',
          'FARM_OPERATOR',
          'FPO_MANAGER',
          'TENANT_ADMIN',
          'PLATFORM_ADMIN',
          'SUPER_ADMIN',
        ]);
        if (
          !roleRow ||
          (!allowedRoles.has(roleRow.primary_role ?? '') &&
            !allowedRoles.has(roleRow.membership_role ?? ''))
        ) {
          throwFarmerDomainError({
            status: HttpStatus.FORBIDDEN,
            errorCode: 'ERR_FPO_ANNOUNCEMENT_FORBIDDEN',
            title: 'Announcement Permission Required',
            farmerFriendlyDetail:
              'Only farm owners, FPO managers, or workspace administrators can send group announcements.',
          });
        }
        const usersRes = await tx.query<{ id: string }>(
          `SELECT id FROM public.user_accounts
           WHERE tenant_id = $1::UUID AND account_lifecycle_status = 'ACTIVE'`,
          [actor.tenantId]
        );
        for (const u of usersRes.rows) {
          recipients.push({ tenantId: actor.tenantId, userId: u.id });
        }
      }
    });

    // Always include sender confirmation copy if list is empty so workspace owner sees sent notice
    if (recipients.length === 0) {
      recipients.push({ tenantId: actor.tenantId, userId: actor.userId });
    }

    let deliveredCount = 0;
    let deduplicatedCount = 0;
    const seenKeys = new Set<string>();

    for (const recipient of recipients) {
      const pairKey = `${recipient.tenantId}:${recipient.userId}`;
      if (seenKeys.has(pairKey)) continue;
      seenKeys.add(pairKey);

      const emitted = await this.emitBusinessEventNotification({
        recipientTenantId: recipient.tenantId,
        recipientUserId: recipient.userId,
        recipientRole: 'FARMER',
        notificationType: 'FPO_GROUP_ANNOUNCEMENT_POSTED',
        category: 'FPO_GROUP_ANNOUNCEMENT',
        priority,
        entityType: 'FPO_ANNOUNCEMENT',
        entityId: announcementId,
        sourceEventType: 'FPO_GROUP_ANNOUNCEMENT_POSTED',
        titleKey: 'gc19.fpo.announcement.title',
        bodyKey: 'gc19.fpo.announcement.body',
        localizedTitle,
        localizedBody,
        previewText: `${titleEn} — ${bodyEn}`.slice(0, 250),
        dedupKey: `gc19:fpo_ann:${baseDedup}:${recipient.userId}`,
        actionUrl: '/#notifications',
      });
      if (emitted.created) {
        deliveredCount += 1;
      } else {
        deduplicatedCount += 1;
      }
    }

    return {
      deliveredCount,
      deduplicatedCount,
      recipientCount: seenKeys.size,
      announcementReferenceId: announcementId,
    };
  }

  // ==========================================================================
  // 6. OFFLINE QUEUE SYNCHRONIZATION (IDEMPOTENT BATCH PROCESSOR)
  // ==========================================================================
  public async syncOfflineOperations(
    actor: RequestActorContext,
    dto: OfflineSyncRequestDto
  ): Promise<OfflineSyncResponseDto> {
    const ops = Array.isArray(dto.operations) ? dto.operations.slice(0, 50) : [];
    const results: OfflineSyncOperationResultDto[] = [];
    let syncedCount = 0;
    let duplicateIgnoredCount = 0;
    let failedCount = 0;

    for (const op of ops) {
      const clientMutationId = String(op.clientMutationId ?? '').trim();
      if (!clientMutationId) {
        failedCount += 1;
        results.push({
          clientMutationId: '',
          operationType: op.operationType,
          status: 'FAILED',
          errorCode: 'ERR_MISSING_CLIENT_MUTATION_ID',
          message: 'Every offline operation requires a clientMutationId.',
        });
        continue;
      }

      try {
        if (op.operationType === 'CREATE_REMINDER') {
          const created = await this.createReminder(actor, {
            ...op.payload,
            clientMutationId,
          });
          if (created.duplicateIgnored) {
            duplicateIgnoredCount += 1;
            results.push({
              clientMutationId,
              operationType: op.operationType,
              status: 'DUPLICATE_IGNORED',
              serverEntityId: created.reminder.id,
            });
          } else {
            syncedCount += 1;
            results.push({
              clientMutationId,
              operationType: op.operationType,
              status: 'SYNCED',
              serverEntityId: created.reminder.id,
            });
          }
        } else if (op.operationType === 'COMPLETE_REMINDER') {
          const completed = await this.completeReminder(actor, op.reminderId, {
            completionIdempotencyKey: clientMutationId,
          });
          if (completed.duplicateIgnored) {
            duplicateIgnoredCount += 1;
            results.push({
              clientMutationId,
              operationType: op.operationType,
              status: 'DUPLICATE_IGNORED',
              serverEntityId: completed.reminder.id,
            });
          } else {
            syncedCount += 1;
            results.push({
              clientMutationId,
              operationType: op.operationType,
              status: 'SYNCED',
              serverEntityId: completed.reminder.id,
            });
          }
        } else if (op.operationType === 'SNOOZE_REMINDER') {
          const snoozed = await this.snoozeReminder(
            actor,
            op.reminderId,
            op.payload
          );
          syncedCount += 1;
          results.push({
            clientMutationId,
            operationType: op.operationType,
            status: 'SYNCED',
            serverEntityId: snoozed.id,
          });
        } else if (op.operationType === 'MARK_NOTIFICATION_READ') {
          const readRes = await this.markNotificationRead(
            actor,
            op.notificationId
          );
          syncedCount += 1;
          results.push({
            clientMutationId,
            operationType: op.operationType,
            status: 'SYNCED',
            serverEntityId: readRes.notificationId,
          });
        }
      } catch (err) {
        failedCount += 1;
        results.push({
          clientMutationId,
          operationType: op.operationType,
          status: 'FAILED',
          errorCode:
            err && typeof err === 'object' && 'response' in err
              ? String(
                  (err as { response?: { errorCode?: string } }).response
                    ?.errorCode ?? 'ERR_OFFLINE_SYNC_FAILED'
                )
              : 'ERR_OFFLINE_SYNC_FAILED',
          message: err instanceof Error ? err.message : 'Offline sync failed.',
        });
      }
    }

    return {
      processedCount: ops.length,
      syncedCount,
      duplicateIgnoredCount,
      failedCount,
      results,
      serverTimeIso: new Date().toISOString(),
    };
  }
}
