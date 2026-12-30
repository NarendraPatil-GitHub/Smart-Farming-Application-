import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { FoundationConfigService } from '../../foundation/config/foundation-config.service';
import {
  type SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  BroadcastFpoAnnouncementRequestDto,
  CompleteReminderRequestDto,
  CreateReminderScheduleRequestDto,
  NotificationCategory,
  NotificationPriority,
  OfflineSyncRequestDto,
  RegisterDeviceSubscriptionRequestDto,
  SnoozeReminderRequestDto,
  UpdateNotificationPreferencesRequestDto,
  UpdateReminderScheduleRequestDto,
} from '../dto/notifications-reminders.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { NotificationsRemindersService } from '../services/notifications-reminders.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveLocale(localeHeader?: string): SupportedFarmerLocale {
  return localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
}

/**
 * GC-19 Farmer Notifications, Alerts & Smart Reminders Controller
 *
 * Serves the unified `/api/v1/notifications*` and `/api/v1/reminders*` routes
 * with full backward compatibility for GC-08..GC-18 clients.
 */
@Controller('api/v1')
export class NotificationsRemindersController {
  constructor(
    @Inject(NotificationsRemindersService)
    private readonly notificationsService: NotificationsRemindersService,
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService,
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  private isTestMode(): boolean {
    return (
      this.configService.config.nodeEnv === 'test' ||
      process.env.NODE_ENV === 'test'
    );
  }

  private async extractActorContext(
    tenantIdHeader?: string,
    userIdHeader?: string,
    localeHeader?: string,
    authorizationHeader?: string
  ): Promise<RequestActorContext> {
    if (authorizationHeader && authorizationHeader.trim().length > 0) {
      return this.domainService.verifySessionBearerToken(
        authorizationHeader,
        localeHeader
      );
    }

    if (
      this.isTestMode() &&
      tenantIdHeader &&
      userIdHeader &&
      UUID_REGEX.test(tenantIdHeader.trim()) &&
      UUID_REGEX.test(userIdHeader.trim())
    ) {
      return {
        tenantId: tenantIdHeader.trim(),
        userId: userIdHeader.trim(),
        locale: resolveLocale(localeHeader),
      };
    }

    throwFarmerDomainError({
      status: HttpStatus.UNAUTHORIZED,
      errorCode: 'ERR_AUTH_REQUIRED',
      title: 'Sign-In Required',
      farmerFriendlyDetail:
        'Please sign in to access your notifications and reminders.',
    });
  }

  // ==========================================================================
  // 1. NOTIFICATION CENTRE ENDPOINTS
  // ==========================================================================
  @Get('notifications')
  public async listNotifications(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('category') category?: NotificationCategory,
    @Query('priority') priority?: NotificationPriority,
    @Query('isRead') isRead?: string,
    @Query('includeArchived') includeArchived?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('adminScopeAllTenantUsers') adminScopeAllTenantUsers?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.listNotifications(actor, {
      category,
      priority,
      isRead:
        isRead === 'true' ? true : isRead === 'false' ? false : undefined,
      includeArchived: includeArchived === 'true',
      search,
      limit: limit ? Number.parseInt(limit, 10) : 40,
      offset: offset ? Number.parseInt(offset, 10) : 0,
      adminScopeAllTenantUsers: adminScopeAllTenantUsers === 'true',
    });
  }

  @Get('notifications/preferences')
  public async getPreferences(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.getPreferences(actor);
  }

  @Patch('notifications/preferences')
  public async updatePreferences(
    @Body() dto: UpdateNotificationPreferencesRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.updatePreferences(actor, dto ?? {});
  }

  @Get('notifications/device-subscriptions')
  public async listDeviceSubscriptions(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.listDeviceSubscriptions(actor);
  }

  @Post('notifications/device-subscriptions')
  @HttpCode(HttpStatus.CREATED)
  public async registerDeviceSubscription(
    @Body() dto: RegisterDeviceSubscriptionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.registerDeviceSubscription(
      actor,
      dto ?? ({} as RegisterDeviceSubscriptionRequestDto)
    );
  }

  @Delete('notifications/device-subscriptions/:subscriptionId')
  public async revokeDeviceSubscription(
    @Param('subscriptionId') subscriptionId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.revokeDeviceSubscription(
      actor,
      subscriptionId
    );
  }

  @Post('notifications/announcements')
  @HttpCode(HttpStatus.CREATED)
  public async broadcastFpoAnnouncement(
    @Body() dto: BroadcastFpoAnnouncementRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.broadcastFpoAnnouncement(
      actor,
      dto ?? ({} as BroadcastFpoAnnouncementRequestDto)
    );
  }

  @Post('notifications/read-all')
  @HttpCode(HttpStatus.OK)
  public async markAllNotificationsRead(
    @Body() body?: { readonly category?: NotificationCategory },
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.markAllNotificationsRead(
      actor,
      body?.category
    );
  }

  @Get('notifications/:notificationId')
  public async getNotificationById(
    @Param('notificationId') notificationId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.getNotificationById(actor, notificationId);
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(HttpStatus.OK)
  public async markNotificationRead(
    @Param('notificationId') notificationId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.markNotificationRead(
      actor,
      notificationId
    );
  }

  // ==========================================================================
  // 2. SMART REMINDERS & OFFLINE SYNC ENDPOINTS
  // ==========================================================================
  @Get('reminders')
  public async listReminders(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string,
    @Query('status') status?: string,
    @Query('category') category?: NotificationCategory,
    @Query('farmId') farmId?: string,
    @Query('overdueOnly') overdueOnly?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.listReminders(actor, {
      status,
      category,
      farmId,
      overdueOnly: overdueOnly === 'true',
      dateFrom,
      dateTo,
    });
  }

  @Post('reminders')
  @HttpCode(HttpStatus.CREATED)
  public async createReminder(
    @Body() dto: CreateReminderScheduleRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.createReminder(
      actor,
      dto ?? ({} as CreateReminderScheduleRequestDto)
    );
  }

  @Post('reminders/offline-sync')
  @HttpCode(HttpStatus.OK)
  public async syncOfflineOperations(
    @Body() dto: OfflineSyncRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.syncOfflineOperations(
      actor,
      dto ?? { operations: [] }
    );
  }

  @Patch('reminders/:reminderId')
  public async updateReminder(
    @Param('reminderId') reminderId: string,
    @Body() dto: UpdateReminderScheduleRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.updateReminder(
      actor,
      reminderId,
      dto ?? {}
    );
  }

  @Delete('reminders/:reminderId')
  public async deleteReminder(
    @Param('reminderId') reminderId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.deleteReminder(actor, reminderId);
  }

  @Post('reminders/:reminderId/snooze')
  @HttpCode(HttpStatus.OK)
  public async snoozeReminder(
    @Param('reminderId') reminderId: string,
    @Body() dto: SnoozeReminderRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.snoozeReminder(
      actor,
      reminderId,
      dto ?? {}
    );
  }

  @Post('reminders/:reminderId/complete')
  @HttpCode(HttpStatus.OK)
  public async completeReminder(
    @Param('reminderId') reminderId: string,
    @Body() dto: CompleteReminderRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ) {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.notificationsService.completeReminder(
      actor,
      reminderId,
      dto ?? {}
    );
  }
}
