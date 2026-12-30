import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  DisabledEmailNotificationProvider,
  DisabledSmsNotificationProvider,
  buildSafePwaPushPayload,
} from '../../src/backend/core-domain/services/notification-channel-providers';
import { NotificationsRemindersService } from '../../src/backend/core-domain/services/notifications-reminders.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { NotificationsRemindersSection } from '../../src/frontend/components/NotificationsRemindersSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  buildSyncPayloadFromQueue,
  enqueueOfflineReminderAction,
  loadCachedNotificationsSnapshot,
  loadQueuedOfflineReminderActions,
  reconcileQueueAfterServerSync,
  saveCachedNotificationsSnapshot,
} from '../../src/frontend/utils/notifications-offline-store';
import {
  detectPwaPushSupport,
  requestPwaNotificationPermission,
} from '../../src/frontend/utils/pwa-push-notifications';

function authHeaders(
  session: {
    sessionToken?: string;
    tenantId: string;
    userId: string;
    locale?: string;
  },
  localeOverride?: 'en' | 'hi' | 'mr'
): Record<string, string> {
  const loc = localeOverride ?? session.locale ?? 'en';
  return {
    Authorization: `Bearer ${session.sessionToken ?? ''}`,
    'x-tenant-id': session.tenantId,
    'x-user-id': session.userId,
    'x-locale': loc,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('GC-19 Farmer Notifications, Alerts & Smart Reminders', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let dbService: DatabaseFoundationService;
  let notificationsService: NotificationsRemindersService;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  let farmerASession: ActiveFarmerSession;
  let workerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let buyerSession: ActiveFarmerSession;
  let buyerProfileId: string;

  let farmerAFarmId: string;
  let farmerAParcelId: string;
  let farmerAPlotId: string;
  let farmerACropCycleId: string;
  let farmerBFarmId: string;
  let tomatoListingId: string;

  async function signInFarmer(
    phoneE164: string,
    farmerName: string,
    locale: 'en' | 'hi' | 'mr' = 'en'
  ): Promise<ActiveFarmerSession> {
    const ch = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale: locale,
    });
    const verified = await apiClient.verifyLoginOtp({
      challengeId: ch.challengeId,
      phoneE164,
      otpCode: ch.devTestOtpCode!,
      farmerName,
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: locale,
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  let prevModerationEnv: string | undefined;

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc19-persist-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc19-pglite-'));
    prevModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';

    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: pgliteDataDir,
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      MARKETPLACE_MODERATION_REQUIRED: 'false',
      PAYMENT_LIVE_MODE_ENABLED: 'false',
      PAYOUT_LIVE_MODE_ENABLED: 'false',
    });
    await app.init();
    const server = await app.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);
    dbService = app.get(DatabaseFoundationService);
    notificationsService = app.get(NotificationsRemindersService);

    // 1. Sign in Farmer A (Tenant A), Worker A (same Tenant A), Farmer B (Tenant B), and Buyer
    farmerASession = await signInFarmer('+919820001901', 'Prakash Jadhav');
    farmerBSession = await signInFarmer('+919820001902', 'Ganesh Shinde');

    // Create Farm A -> Parcel A -> Plot A
    const farmA = await apiClient.createFarm(farmerASession, {
      farmName: 'Jadhav Drip Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.5,
    });
    farmerAFarmId = farmA.farmId;

    // Add Worker A to Tenant A on Farm A
    await apiClient.addFarmStaff(farmerASession, farmerAFarmId, {
      phoneE164: '+919820001903',
      displayName: 'Kiran Worker',
      assignmentRole: 'WORKER',
    });
    const workerRaw = await signInFarmer(
      '+919820001903',
      'Kiran Worker',
      'mr'
    );
    workerASession = {
      ...workerRaw,
      tenantId: farmerASession.tenantId,
    };

    const parcelA = await apiClient.createParcel(farmerASession, {
      farmId: farmerAFarmId,
      parcelName: 'Gat 42 East',
      surveyOrGatNumber: '42/1',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Pimpalgaon',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.228, 20.143],
            [74.229, 20.143],
            [74.229, 20.144],
            [74.228, 20.144],
            [74.228, 20.143],
          ],
        ],
      },
    });
    farmerAParcelId = parcelA.parcelId;

    const plotA = await apiClient.createPlot(farmerASession, {
      farmId: farmerAFarmId,
      parcelId: farmerAParcelId,
      plotName: 'Tomato Plot North',
      declaredAreaHectares: 0.28,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.2281, 20.1431],
            [74.2284, 20.1431],
            [74.2284, 20.1439],
            [74.2281, 20.1439],
            [74.2281, 20.1431],
          ],
        ],
      },
    });
    farmerAPlotId = plotA.plotId;

    // Create Farm B for Tenant B
    const farmB = await apiClient.createFarm(farmerBSession, {
      farmName: 'Shinde Valley Farm',
      stateCode: 'MH',
      districtName: 'Pune',
      talukaName: 'Junnar',
      villageName: 'Narayangaon',
      declaredAreaHectares: 3.0,
    });
    farmerBFarmId = farmB.farmId;

    // Register Buyer
    const buyerOtp = await apiClient.requestBuyerOtp({
      phoneE164: '+919820001911',
      preferredLocale: 'en',
    });
    const buyerReg = await apiClient.registerOrSignInBuyerWithOtp({
      challengeId: buyerOtp.challengeId,
      phoneE164: '+919820001911',
      otpCode: buyerOtp.demoOtpCode!,
      fullName: 'Nikhil Traders',
      buyerType: 'WHOLESALER',
      businessName: 'Nikhil Fresh Produce',
      stateName: 'Maharashtra',
      districtName: 'Mumbai',
      talukaOrCity: 'Vashi',
      preferredLocale: 'en',
    });
    buyerSession = mapAuthSessionDtoToActiveSession(buyerReg.session);
    buyerProfileId = buyerReg.buyerProfile.id;
  }, 120000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (prevModerationEnv === undefined) {
      delete process.env.MARKETPLACE_MODERATION_REQUIRED;
    } else {
      process.env.MARKETPLACE_MODERATION_REQUIRED = prevModerationEnv;
    }
    rmSync(tempPersistDir, { recursive: true, force: true });
    rmSync(pgliteDataDir, { recursive: true, force: true });
  });

  it('1. Automatic business-event notifications fire for crop cycles, activities, harvest, marketplace enquiry, order & sandbox payment with accurate GC-19 categories', async () => {
    // A. Crop cycle creation -> CROP_CYCLE_REMINDER
    const cycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropName: 'Tomato',
      varietyOrSeedName: 'Abhinav F1',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-10-01',
      expectedHarvestDate: '2026-12-20',
      initialStatus: 'PLANNED',
    });
    farmerACropCycleId = cycle.cropCycleId;

    // Crop cycle lifecycle transition -> CROP_CYCLE_STATUS_CHANGED
    await apiClient.updateCropCycle(farmerASession, farmerACropCycleId, {
      targetStatus: 'ACTIVE',
    });

    // B. Farm activities -> IRRIGATION_REMINDER, FERTILISER_NUTRIENT_REMINDER, PEST_DISEASE_INSPECTION_REMINDER
    await apiClient.recordActivity(farmerASession, {
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropCycleId: farmerACropCycleId,
      activityType: 'IRRIGATION',
      activityDate: '2026-11-01',
      descriptionNotes: 'Morning drip cycle - 2 hours drip valve 1',
    });
    await apiClient.recordActivity(farmerASession, {
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropCycleId: farmerACropCycleId,
      activityType: 'FERTILIZER_APPLICATION',
      activityDate: '2026-11-05',
      productOrMaterialName: 'NPK 19:19:19',
      descriptionNotes: 'NPK 19:19:19 fertigation',
    });
    await apiClient.recordActivity(farmerASession, {
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropCycleId: farmerACropCycleId,
      activityType: 'PEST_CONTROL',
      activityDate: '2026-11-10',
      descriptionNotes: 'Neem oil leaf inspection',
    });

    // C. Harvest creation -> HARVEST_READINESS_REMINDER
    const harvest = await apiClient.createHarvest(farmerASession, {
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropCycleId: farmerACropCycleId,
      harvestDate: '2026-12-18',
      quantity: 800,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Fresh Nashik vine tomatoes',
    });
    const lot = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvest.harvestId,
      quantity: 800,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageType: 'COLD_STORAGE',
      storageLocationName: 'Farm Packhouse',
    });
    const listing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lot.lotId,
      displayTitle: 'Fresh Abhinav Tomatoes Grade A',
      availableQuantity: 500,
      unit: 'KG',
      minimumOrderQuantity: 100,
      expectedPriceInr: 28,
      priceUnit: 'PER_KG',
      pricingMode: 'FIXED',
      pickupLocationLabel: 'Niphad, Nashik',
      deliveryOption: 'LOCAL_DELIVERY_POSSIBLE',
      availableFromDate: '2026-12-18',
      availableUntilDate: '2027-04-12',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    tomatoListingId = listing.id;

    // D. Marketplace Enquiry -> MARKETPLACE_ENQUIRY_QUOTATION (via legacy GC-08 insert + trigger!)
    await apiClient.submitBuyerEnquiry(buyerSession, {
      buyerProfileId,
      listingId: tomatoListingId,
      requestedQuantity: 200,
      unit: 'KG',
      expectedPriceInr: 26,
      priceUnit: 'PER_KG',
      buyerMessage: 'Need 200kg Grade A tomatoes tomorrow morning.',
    });

    // E. RFQ -> Quotation -> Order -> Confirmation -> Sandbox Payment
    const rfq = await apiClient.createRfq(buyerSession, {
      buyerProfileId,
      listingId: tomatoListingId,
      requiredQuantity: 150,
      unit: 'KG',
      targetPriceInr: 28,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'LOCAL_DELIVERY_POSSIBLE',
      deliveryLocationLabel: 'Vashi APMC',
      buyerMessage: 'GC-19 order notification test',
    });
    const qtn = await apiClient.createQuotation(farmerASession, {
      rfqId: rfq.id,
      offeredQuantity: 150,
      unit: 'KG',
      unitPriceInr: 28,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
      validUntilIso: new Date(Date.now() + 3 * 86400_000).toISOString(),
    });
    const order = await apiClient.acceptQuotationAndCreateOrder(
      buyerSession,
      qtn.id,
      {}
    );
    await apiClient.confirmOrder(farmerASession, order.id, {
      notes: 'Ready for dispatch',
    });
    const payment = await apiClient.initiatePayment(buyerSession, {
      orderId: order.id,
      clientPaymentId: `gc19-pay-${Date.now()}`,
      paymentMethod: 'UPI',
      paymentStage: 'FULL',
    });
    await apiClient.confirmPayment(buyerSession, payment.id, {
      gatewayReference: `SBX-GC19-${Date.now()}`,
      callbackIdempotencyKey: `gc19-cb-${Date.now()}`,
      settledAmountPaise: payment.grossAmountPaise,
    });

    // Fetch Farmer A notifications and verify categories & search/filter
    const allNotifs = await apiClient.listNotifications(farmerASession, {
      limit: 60,
    });
    const categoriesSeen = new Set(allNotifs.items.map((n) => n.category));
    expect(categoriesSeen.has('CROP_CYCLE_REMINDER')).toBe(true);
    expect(categoriesSeen.has('IRRIGATION_REMINDER')).toBe(true);
    expect(categoriesSeen.has('FERTILISER_NUTRIENT_REMINDER')).toBe(true);
    expect(categoriesSeen.has('PEST_DISEASE_INSPECTION_REMINDER')).toBe(true);
    expect(categoriesSeen.has('HARVEST_READINESS_REMINDER')).toBe(true);
    expect(categoriesSeen.has('MARKETPLACE_ENQUIRY_QUOTATION')).toBe(true);
    expect(categoriesSeen.has('ORDER_DISPATCH_DELIVERY')).toBe(true);
    expect(categoriesSeen.has('PAYMENT_REFUND_STATUS')).toBe(true);
    expect(allNotifs.unreadCount).toBeGreaterThanOrEqual(8);

    // Category filter + search query verification
    const irrigationOnly = await apiClient.listNotifications(farmerASession, {
      category: 'IRRIGATION_REMINDER',
    });
    expect(irrigationOnly.items.length).toBeGreaterThanOrEqual(1);
    expect(
      irrigationOnly.items.every((n) => n.category === 'IRRIGATION_REMINDER')
    ).toBe(true);

    const searchRes = await apiClient.listNotifications(farmerASession, {
      search: 'Tomato',
    });
    expect(searchRes.items.length).toBeGreaterThanOrEqual(1);

    // Mark single read and verify unread count decrements
    const firstUnread = allNotifs.items.find((n) => !n.isRead)!;
    const readResp = await apiClient.markNotificationRead(
      farmerASession,
      firstUnread.id
    );
    expect(readResp.read).toBe(true);
    const fetchedSingle = await apiClient.getNotificationById(
      farmerASession,
      firstUnread.id
    );
    expect(fetchedSingle.isRead).toBe(true);
  });

  it('2. Duplicate event prevention: repeated business events and FPO announcements with same dedup/idempotency key never create duplicates', async () => {
    const dedupKey = `gc19-dedup-test-${Date.now()}`;
    const first = await dbService.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        notificationsService.emitBusinessEventNotificationInTx(tx, {
          recipientTenantId: farmerASession.tenantId,
          recipientUserId: farmerASession.userId,
          recipientRole: 'FARMER',
          notificationType: 'CROP_CYCLE_STATUS_CHANGED',
          category: 'CROP_CYCLE_REMINDER',
          priority: 'HIGH',
          entityType: 'CROP_CYCLE',
          entityId: farmerACropCycleId,
          sourceEventType: 'TEST_RETRY',
          titleKey: 'gc19.test.title',
          bodyKey: 'gc19.test.body',
          localizedTitle: {
            en: 'Crop Stage Alert',
            hi: 'फसल चरण सूचना',
            mr: 'पीक अवस्था सूचना',
          },
          localizedBody: {
            en: 'Tomato stage updated to flowering.',
            hi: 'टमाटर की अवस्था फूल आने पर अपडेट हुई।',
            mr: 'टोमॅटो अवस्था फुलोऱ्यावर अद्यतनित झाली.',
          },
          previewText: 'Tomato stage updated to flowering.',
          dedupKey,
        })
    );
    const second = await dbService.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) =>
        notificationsService.emitBusinessEventNotificationInTx(tx, {
          recipientTenantId: farmerASession.tenantId,
          recipientUserId: farmerASession.userId,
          recipientRole: 'FARMER',
          notificationType: 'CROP_CYCLE_STATUS_CHANGED',
          category: 'CROP_CYCLE_REMINDER',
          priority: 'HIGH',
          entityType: 'CROP_CYCLE',
          entityId: farmerACropCycleId,
          sourceEventType: 'TEST_RETRY',
          titleKey: 'gc19.test.title',
          bodyKey: 'gc19.test.body',
          localizedTitle: {
            en: 'Crop Stage Alert',
            hi: 'फसल चरण सूचना',
            mr: 'पीक अवस्था सूचना',
          },
          localizedBody: {
            en: 'Tomato stage updated to flowering.',
            hi: 'टमाटर की अवस्था फूल आने पर अपडेट हुई।',
            mr: 'टोमॅटो अवस्था फुलोऱ्यावर अद्यतनित झाली.',
          },
          previewText: 'Tomato stage updated to flowering.',
          dedupKey,
        })
    );
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.notificationId).toBe(first.notificationId);

    // FPO / workspace group announcement idempotency
    const annKey = `fpo-ann-idemp-${Date.now()}`;
    const ann1 = await apiClient.broadcastFpoAnnouncement(farmerASession, {
      titleEn: 'Collection Centre Opens at 7 AM',
      bodyEn: 'Bring sorted Grade A tomato crates before 10 AM.',
      priority: 'HIGH',
      idempotencyKey: annKey,
    });
    const ann2 = await apiClient.broadcastFpoAnnouncement(farmerASession, {
      titleEn: 'Collection Centre Opens at 7 AM',
      bodyEn: 'Bring sorted Grade A tomato crates before 10 AM.',
      priority: 'HIGH',
      idempotencyKey: annKey,
    });
    expect(ann1.deliveredCount).toBeGreaterThanOrEqual(1);
    expect(ann2.deliveredCount).toBe(0);
    expect(ann2.deduplicatedCount).toBeGreaterThanOrEqual(1);
  });

  it('3. Recipient authorisation, tenant isolation, and PostgreSQL FORCE RLS enforcement on all GC-19 tables', async () => {
    const farmerANotifs = await apiClient.listNotifications(farmerASession, {
      limit: 5,
    });
    const targetNotifId = farmerANotifs.items[0].id;

    // A. Same-tenant Worker A cannot view or mark read Farmer A's notification
    const workerGet = await request(app.getHttpServer())
      .get(`/api/v1/notifications/${targetNotifId}`)
      .set(authHeaders(workerASession));
    expect([403, 404]).toContain(workerGet.status);

    const workerRead = await request(app.getHttpServer())
      .post(`/api/v1/notifications/${targetNotifId}/read`)
      .set(authHeaders(workerASession));
    expect([403, 404]).toContain(workerRead.status);

    // Worker A (non-admin) requesting adminScopeAllTenantUsers is rejected
    const workerAdminAttempt = await request(app.getHttpServer())
      .get('/api/v1/notifications?adminScopeAllTenantUsers=true')
      .set(authHeaders(workerASession));
    expect(workerAdminAttempt.status).toBe(403);

    // B. Cross-tenant Farmer B cannot read Farmer A's notification or link a reminder to Farmer A's farm
    const crossTenantGet = await request(app.getHttpServer())
      .get(`/api/v1/notifications/${targetNotifId}`)
      .set(authHeaders(farmerBSession));
    expect([403, 404]).toContain(crossTenantGet.status);

    const crossFarmReminder = await request(app.getHttpServer())
      .post('/api/v1/reminders')
      .set(authHeaders(farmerBSession))
      .send({
        title: 'Cross-tenant farm intrusion attempt',
        category: 'IRRIGATION_REMINDER',
        scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
        farmId: farmerAFarmId,
      });
    expect([400, 403, 404]).toContain(crossFarmReminder.status);

    // C. Direct PostgreSQL FORCE RLS verification under argon_app_user on all 5 new GC-19 tables
    // First ensure Farmer A has a row in preferences, device_subscriptions, reminder_schedules, reminder_occurrences
    await apiClient.updateNotificationPreferences(farmerASession, {
      timezone: 'Asia/Kolkata',
    });
    await apiClient.registerNotificationDeviceSubscription(farmerASession, {
      endpointUrl: 'https://fcm.googleapis.com/fcm/send/gc19-rls-test-token',
      p256dhKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      authSecret: 'tBHItJI5svbpez7KI4CCXg',
      deviceLabel: 'Farmer A Phone',
      permissionState: 'GRANTED',
    });
    const createdForRls = await apiClient.createReminder(farmerASession, {
      title: 'RLS Isolation Check Reminder',
      category: 'IRRIGATION_REMINDER',
      scheduledAt: new Date(Date.now() + 7200_000).toISOString(),
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropCycleId: farmerACropCycleId,
    });
    expect(createdForRls.reminder.id).toBeTruthy();

    const gc19Tables = [
      'user_notification_preferences',
      'notification_device_subscriptions',
      'reminder_schedules',
      'reminder_occurrences',
      'notification_delivery_attempts',
    ];

    // Verify pg_class has relrowsecurity=true AND relforcerowsecurity=true for all 5 tables
    const rlsFlags = await dbService.queryAsMigrator<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class
       WHERE relname = ANY($1::text[])`,
      [gc19Tables]
    );
    expect(rlsFlags.rows.length).toBe(5);
    for (const row of rlsFlags.rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }

    // Verify Tenant B session under argon_app_user sees ZERO rows belonging to Tenant A
    await dbService.withTenantTransaction(farmerBSession.tenantId, async (tx) => {
      for (const tbl of gc19Tables) {
        const res = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM public.${tbl} WHERE tenant_id = $1`,
          [farmerASession.tenantId]
        );
        expect(Number(res.rows[0]?.cnt ?? '0')).toBe(0);
      }
    });

    // Clean up test reminder
    await apiClient.deleteReminder(farmerASession, createdForRls.reminder.id);
  });

  it('4. Reminder CRUD, hierarchy validation, recurrence, overdue detection, snooze, and idempotent completion', async () => {
    // Reject mismatched farm/plot hierarchy (Farmer B's farm with Farmer A's plot)
    const badLink = await request(app.getHttpServer())
      .post('/api/v1/reminders')
      .set(authHeaders(farmerASession))
      .send({
        title: 'Bad hierarchy test',
        category: 'FERTILISER_NUTRIENT_REMINDER',
        scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
        farmId: farmerBFarmId,
        plotId: farmerAPlotId,
      });
    expect([400, 403, 404]).toContain(badLink.status);

    // Create a recurring WEEKLY overdue reminder (scheduled 2 hours in the past)
    const pastIso = new Date(Date.now() - 2 * 3600_000).toISOString();
    const created = await apiClient.createReminder(farmerASession, {
      title: 'Weekly Drip Valve Flush',
      notes: 'Open end caps for 5 minutes',
      category: 'IRRIGATION_REMINDER',
      priority: 'HIGH',
      scheduledAt: pastIso,
      timezone: 'Asia/Kolkata',
      recurrenceType: 'WEEKLY',
      farmId: farmerAFarmId,
      plotId: farmerAPlotId,
      cropCycleId: farmerACropCycleId,
    });
    expect(created.reminder.isOverdue).toBe(true);
    expect(created.reminder.timezone).toBe('Asia/Kolkata');
    expect(created.reminder.recurrenceType).toBe('WEEKLY');

    // Listing notifications triggers due/overdue reminder notification materialization
    const notifAfterDue = await apiClient.listNotifications(farmerASession, {
      category: 'IRRIGATION_REMINDER',
    });
    expect(notifAfterDue.overdueRemindersCount).toBeGreaterThanOrEqual(1);
    expect(
      notifAfterDue.items.some(
        (n) => n.reminderScheduleId === created.reminder.id
      )
    ).toBe(true);

    // Edit reminder title & priority
    const edited = await apiClient.updateReminder(
      farmerASession,
      created.reminder.id,
      {
        title: 'Weekly Drip Line & Filter Flush',
        priority: 'URGENT',
      }
    );
    expect(edited.title).toBe('Weekly Drip Line & Filter Flush');
    expect(edited.priority).toBe('URGENT');

    // Snooze reminder by 120 minutes -> no longer overdue
    const snoozed = await apiClient.snoozeReminder(
      farmerASession,
      created.reminder.id,
      { snoozeMinutes: 120 }
    );
    expect(snoozed.isOverdue).toBe(false);
    expect(snoozed.currentOccurrence?.status).toBe('SNOOZED');

    // Complete recurring reminder with idempotency key -> schedules next weekly occurrence (+7d)
    const compKey = `complete-weekly-${Date.now()}`;
    const completed1 = await apiClient.completeReminder(
      farmerASession,
      created.reminder.id,
      { completionIdempotencyKey: compKey }
    );
    expect(completed1.duplicateIgnored).toBe(false);
    expect(completed1.nextOccurrenceCreated).toBe(true);
    expect(completed1.reminder.status).toBe('ACTIVE');

    // Replay same completionIdempotencyKey -> ignored safely, no double-advancement
    const completed2 = await apiClient.completeReminder(
      farmerASession,
      created.reminder.id,
      { completionIdempotencyKey: compKey }
    );
    expect(completed2.duplicateIgnored).toBe(true);
    expect(completed2.nextOccurrenceCreated).toBe(false);

    // Delete reminder
    const deleted = await apiClient.deleteReminder(
      farmerASession,
      created.reminder.id
    );
    expect(deleted.deleted).toBe(true);
  });

  it('5. Offline store & reconnect synchronization: queues actions locally, prevents duplicates, and syncs idempotently', async () => {
    const memStorage = createMemoryStorage();

    // Cache snapshot per tenant+user
    const currentNotifs = await apiClient.listNotifications(farmerASession, {
      limit: 5,
    });
    saveCachedNotificationsSnapshot(
      farmerASession.tenantId,
      farmerASession.userId,
      { notifications: currentNotifs.items, reminders: [] },
      memStorage
    );

    // Cross-tenant/user cache isolation
    expect(
      loadCachedNotificationsSnapshot(
        farmerBSession.tenantId,
        farmerBSession.userId,
        memStorage
      )
    ).toBeNull();
    expect(
      loadCachedNotificationsSnapshot(
        farmerASession.tenantId,
        farmerASession.userId,
        memStorage
      )?.notifications.length
    ).toBe(currentNotifs.items.length);

    // Create a server reminder first so we can test offline completion & deduplication
    const serverRem = await apiClient.createReminder(farmerASession, {
      title: 'Offline Completion Target Reminder',
      category: 'PEST_DISEASE_INSPECTION_REMINDER',
      scheduledAt: new Date(Date.now() + 4 * 3600_000).toISOString(),
    });

    const createMutId = `offline_create_${Date.now()}`;
    const completeMutId1 = `offline_complete_${Date.now()}_a`;
    const completeMutId2 = `offline_complete_${Date.now()}_b`;

    enqueueOfflineReminderAction(
      {
        clientMutationId: createMutId,
        tenantId: farmerASession.tenantId,
        userId: farmerASession.userId,
        operationType: 'CREATE_REMINDER',
        queuedAtIso: new Date().toISOString(),
        createPayload: {
          title: 'Queued Offline Fertiliser Reminder',
          category: 'FERTILISER_NUTRIENT_REMINDER',
          priority: 'HIGH',
          scheduledAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
          timezone: 'Asia/Kolkata',
          recurrenceType: 'NONE',
          clientMutationId: createMutId,
        },
        optimisticSummary: 'Queued Offline Fertiliser Reminder',
      },
      memStorage
    );

    // Enqueue completion twice for same reminder -> local queue deduplicates immediately
    enqueueOfflineReminderAction(
      {
        clientMutationId: completeMutId1,
        tenantId: farmerASession.tenantId,
        userId: farmerASession.userId,
        operationType: 'COMPLETE_REMINDER',
        queuedAtIso: new Date().toISOString(),
        reminderId: serverRem.reminder.id,
        optimisticSummary: serverRem.reminder.title,
      },
      memStorage
    );
    enqueueOfflineReminderAction(
      {
        clientMutationId: completeMutId2,
        tenantId: farmerASession.tenantId,
        userId: farmerASession.userId,
        operationType: 'COMPLETE_REMINDER',
        queuedAtIso: new Date().toISOString(),
        reminderId: serverRem.reminder.id,
        optimisticSummary: serverRem.reminder.title,
      },
      memStorage
    );

    const queued = loadQueuedOfflineReminderActions(
      farmerASession.tenantId,
      farmerASession.userId,
      memStorage
    );
    expect(queued.length).toBe(2); // 1 CREATE + 1 deduplicated COMPLETE
    expect(queued.every((q) => q.syncState === 'LOCAL_QUEUED')).toBe(true);

    // Reconnect and sync batch to server
    const syncPayload = buildSyncPayloadFromQueue(queued);
    const syncRes1 = await apiClient.syncOfflineReminderOperations(
      farmerASession,
      { operations: syncPayload }
    );
    expect(syncRes1.syncedCount).toBe(2);
    expect(syncRes1.failedCount).toBe(0);

    // Replaying exact same offline batch produces DUPLICATE_IGNORED (zero duplicate reminders)
    const syncRes2 = await apiClient.syncOfflineReminderOperations(
      farmerASession,
      { operations: syncPayload }
    );
    expect(syncRes2.duplicateIgnoredCount).toBe(2);
    expect(syncRes2.syncedCount).toBe(0);

    // Reconcile local queue clears all synced mutations
    const reconciled = reconcileQueueAfterServerSync(
      farmerASession.tenantId,
      farmerASession.userId,
      syncRes1,
      memStorage
    );
    expect(reconciled.remainingQueue.length).toBe(0);
    expect(reconciled.appliedMutationIds.length).toBe(2);

    // Clean up synced offline reminder
    const createdServerId = syncRes1.results.find(
      (r) => r.clientMutationId === createMutId
    )?.serverEntityId;
    if (createdServerId) {
      await apiClient.deleteReminder(farmerASession, createdServerId);
    }
  });

  it('6. PWA permission denial fallback, SSRF protection on push endpoints, push payload sanitization, and disabled Email/SMS defaults', async () => {
    // A. Browser push unsupported/denied fallback in Node/non-push runtime
    const support = detectPwaPushSupport();
    expect(support.permissionState).toBe('UNSUPPORTED');
    const permRes = await requestPwaNotificationPermission();
    expect(permRes.permissionState).toBe('UNSUPPORTED');
    expect(permRes.subscription).toBeNull();

    // Update preferences with DENIED permission -> succeeds gracefully, in-app stays enabled
    const updatedPrefs = await apiClient.updateNotificationPreferences(
      farmerASession,
      {
        pwaPushEnabled: false,
        pwaPermissionState: 'DENIED',
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '06:00',
        categoryPreferences: {
          // Attempting to disable essential transactional categories must keep them active
          ORDER_DISPATCH_DELIVERY: false,
          PAYMENT_REFUND_STATUS: false,
          ACCOUNT_SUBSCRIPTION: false,
          IRRIGATION_REMINDER: true,
        },
      }
    );
    expect(updatedPrefs.pwaPermissionState).toBe('DENIED');
    expect(updatedPrefs.emailEnabled).toBe(false);
    expect(updatedPrefs.smsEnabled).toBe(false);
    expect(updatedPrefs.emailExternalDeliveryAvailable).toBe(false);
    expect(updatedPrefs.smsExternalDeliveryAvailable).toBe(false);
    expect(updatedPrefs.categoryPreferences.ORDER_DISPATCH_DELIVERY).toBe(true);
    expect(updatedPrefs.categoryPreferences.PAYMENT_REFUND_STATUS).toBe(true);
    expect(updatedPrefs.categoryPreferences.ACCOUNT_SUBSCRIPTION).toBe(true);

    // B. Anti-SSRF protection rejects insecure HTTP and internal IP endpoints
    const httpEndpoint = await request(app.getHttpServer())
      .post('/api/v1/notifications/device-subscriptions')
      .set(authHeaders(farmerASession))
      .send({
        endpointUrl: 'http://169.254.169.254/latest/meta-data/',
        p256dhKey: 'testkey1234567890',
        authSecret: 'testauth1234567890',
      });
    expect(httpEndpoint.status).toBe(400);

    const localhostEndpoint = await request(app.getHttpServer())
      .post('/api/v1/notifications/device-subscriptions')
      .set(authHeaders(farmerASession))
      .send({
        endpointUrl: 'https://localhost:8080/internal-push',
        p256dhKey: 'testkey1234567890',
        authSecret: 'testauth1234567890',
      });
    expect(localhostEndpoint.status).toBe(400);

    // C. Push payload sanitizer redacts UPI, OTP, bank account numbers, phone numbers & secrets
    const safePush = buildSafePwaPushPayload({
      notificationId: '01950000-0000-7000-8000-000000000001',
      category: 'PAYMENT_REFUND_STATUS',
      priority: 'HIGH',
      title: 'Payment update for farmer@okaxis OTP 482910',
      body: 'Account 123456789012 phone +919820001901 PAN ABCDE1234F credited',
      actionUrl: 'https://evil.example.com/phish',
    });
    expect(safePush.title).not.toContain('farmer@okaxis');
    expect(safePush.title).not.toContain('482910');
    expect(safePush.body).not.toContain('123456789012');
    expect(safePush.body).not.toContain('9820001901');
    expect(safePush.body).not.toContain('ABCDE1234F');
    expect(safePush.url).toBe('/#notifications');

    // D. Email & SMS provider abstractions remain disabled by default
    const emailProvider = new DisabledEmailNotificationProvider();
    const smsProvider = new DisabledSmsNotificationProvider();
    expect(emailProvider.isConfiguredAndEnabled()).toBe(false);
    expect(smsProvider.isConfiguredAndEnabled()).toBe(false);
    const sampleExtMsg = {
      tenantId: farmerASession.tenantId,
      recipientUserId: farmerASession.userId,
      notificationId: 'n1',
      category: 'IRRIGATION_REMINDER' as const,
      priority: 'NORMAL' as const,
      subject: 'Test',
      safeBody: 'Test',
      locale: 'en' as const,
      idempotencyKey: 'ext-disabled-test',
    };
    const emailRes = await emailProvider.sendEmail(sampleExtMsg, true);
    const smsRes = await smsProvider.sendSms(sampleExtMsg, true);
    expect(emailRes.status).toBe('SKIPPED_DISABLED');
    expect(smsRes.status).toBe('SKIPPED_DISABLED');
    const emailNoConsent = await emailProvider.sendEmail(sampleExtMsg, false);
    expect(emailNoConsent.status).toBe('SKIPPED_NO_CONSENT');
  });

  it('7. GC-17 subscription entitlement enforcement: FARMER_FREE max_active_reminders=10 enforced without blocking essential transactional notifications', async () => {
    // Enroll Farmer B onto GC-17 FARMER_FREE plan via getCurrentSubscription (matching GC-17.1 flow)
    const currentSub = await apiClient.getCurrentSubscription(farmerBSession);
    expect(currentSub.subscription.planCode).toBe('FARMER_FREE');
    const initialList = await apiClient.listReminders(farmerBSession);
    expect(initialList.quotaSummary.planCode).toBe('FARMER_FREE');
    expect(initialList.quotaSummary.maxActiveReminders).toBe(10);

    const createdIds: string[] = [];
    for (let i = 1; i <= 10; i += 1) {
      const res = await apiClient.createReminder(farmerBSession, {
        title: `Free Plan Reminder #${i}`,
        category: 'IRRIGATION_REMINDER',
        scheduledAt: new Date(Date.now() + (i + 1) * 3600_000).toISOString(),
      });
      createdIds.push(res.reminder.id);
    }

    // 11th active reminder must be rejected by GC-17 SubscriptionEntitlementService (HTTP 402)
    const eleventh = await request(app.getHttpServer())
      .post('/api/v1/reminders')
      .set(authHeaders(farmerBSession))
      .send({
        title: '11th Reminder Should Be Blocked',
        category: 'IRRIGATION_REMINDER',
        scheduledAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      });
    expect(eleventh.status).toBe(402);
    expect(eleventh.body.errorCode).toBe('ERR_SUBSCRIPTION_USAGE_LIMIT_REACHED');

    // Essential transactional notification MUST STILL SUCCEED even while Farmer B is at 100% reminder quota
    const essentialOrderAlert = await dbService.withTenantTransaction(
      farmerBSession.tenantId,
      async (tx) =>
        notificationsService.emitBusinessEventNotificationInTx(tx, {
          recipientTenantId: farmerBSession.tenantId,
          recipientUserId: farmerBSession.userId,
          recipientRole: 'FARMER',
          notificationType: 'ORDER_CONFIRMED',
          category: 'ORDER_DISPATCH_DELIVERY',
          priority: 'URGENT',
          entityType: 'ORDER',
          entityId: farmerBFarmId,
          sourceEventType: 'ESSENTIAL_QUOTA_BYPASS_TEST',
          titleKey: 'gc19.essential.order',
          bodyKey: 'gc19.essential.order.body',
          localizedTitle: {
            en: 'Essential Order Confirmation',
            hi: 'आवश्यक ऑर्डर पुष्टि',
            mr: 'अत्यावश्यक ऑर्डर पुष्टी',
          },
          localizedBody: {
            en: 'Your order is confirmed and never blocked by reminder limits.',
            hi: 'आपका ऑर्डर पक्का हो गया है।',
            mr: 'तुमची ऑर्डर निश्चित झाली आहे.',
          },
          previewText: 'Your order is confirmed.',
          dedupKey: `essential-order-bypass-${Date.now()}`,
        })
    );
    expect(essentialOrderAlert.created).toBe(true);

    // Deleting 1 reminder frees quota so a new reminder can be created
    await apiClient.deleteReminder(farmerBSession, createdIds[0]);
    const replacement = await apiClient.createReminder(farmerBSession, {
      title: 'Replacement Reminder After Freeing Slot',
      category: 'HARVEST_READINESS_REMINDER',
      scheduledAt: new Date(Date.now() + 30 * 3600_000).toISOString(),
    });
    expect(replacement.reminder.id).toBeTruthy();

    // Verify markAllNotificationsRead clears Farmer B unread count
    const markAll = await apiClient.markAllNotificationsRead(farmerBSession);
    expect(markAll.markedCount).toBeGreaterThanOrEqual(1);
    const afterMarkAll = await apiClient.listNotifications(farmerBSession);
    expect(afterMarkAll.unreadCount).toBe(0);
  });

  it('8. Multilingual frontend rendering (English, Hindi, Marathi) of NotificationsRemindersSection with mobile-first controls and offline indicators', () => {
    const locales = ['en', 'hi', 'mr'] as const;
    for (const loc of locales) {
      const t = FARMER_TRANSLATIONS[loc];
      const html = renderToStaticMarkup(
        React.createElement(NotificationsRemindersSection, {
          session: { ...farmerASession, locale: loc },
          apiClient,
          t,
          locale: loc,
          isOnline: false,
          farms: [],
          plots: [],
          cropCycles: [],
          initialSubTab: 'NOTIFICATIONS',
        })
      );

      const decodedHtml = html.replace(/&amp;/g, '&');
      expect(decodedHtml).toContain(t.gc19Title);
      expect(decodedHtml).toContain(t.gc19TabNotifications);
      expect(decodedHtml).toContain(t.gc19TabReminders);
      expect(decodedHtml).toContain(t.gc19TabPreferences);
      expect(decodedHtml).toContain(t.gc19OfflineBannerText);
      expect(decodedHtml).toContain(t.gc19CatIrrigation);
      expect(decodedHtml).toContain(t.gc19CatOrderDelivery);
      expect(decodedHtml).toContain(t.gc19CatPaymentRefund);
    }

    // Also render Preferences tab in Hindi to verify PWA fallback & Email/SMS disabled notice
    const hiHtml = renderToStaticMarkup(
      React.createElement(NotificationsRemindersSection, {
        session: { ...farmerASession, locale: 'hi' },
        apiClient,
        t: FARMER_TRANSLATIONS.hi,
        locale: 'hi',
        isOnline: true,
        farms: [],
        plots: [],
        cropCycles: [],
        initialSubTab: 'PREFERENCES',
      })
    ).replace(/&amp;/g, '&');
    expect(hiHtml).toContain(FARMER_TRANSLATIONS.hi.gc19PreferencesTitle);
    expect(hiHtml).toContain(FARMER_TRANSLATIONS.hi.gc19EmailSmsDisabledTitle);
    expect(hiHtml).toContain(FARMER_TRANSLATIONS.hi.gc19PwaFallbackHint);
  });
});
