import 'reflect-metadata';
import { createHmac } from 'node:crypto';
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
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  SubscriptionManagementSection,
  SubscriptionRestrictionBanner,
} from '../../src/frontend/components/SubscriptionManagementSection';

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
    'x-krishisetu-tenant-id': session.tenantId,
    'x-krishisetu-user-id': session.userId,
    'x-locale': loc,
    'x-farmer-locale': loc,
    'x-krishisetu-locale': loc,
  };
}

describe('GC-17 — SaaS Subscription, Plans, Entitlements, Billing & Subscription Administration', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let dbService: DatabaseFoundationService;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001799';
  const WEBHOOK_SECRET = 'gc17-test-payment-webhook-secret-32chars!';
  let prevSubAdminEnv: string | undefined;
  let prevWebhookSecretEnv: string | undefined;
  let prevLivePayEnv: string | undefined;
  let prevLivePayoutEnv: string | undefined;

  let adminSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let legacyFarmerSession: ActiveFarmerSession;
  let workerSession: ActiveFarmerSession;

  let farmerProPlanId: string;
  let fpoGroupPlanId: string;
  let buyerBizPlanId: string;
  let estatePlanId: string;
  let farmerASubscriptionId: string;
  let farmerAFirstFarmId: string;

  async function bootstrapUser(
    phoneE164: string,
    farmerName: string,
    preferredLocale: 'en' | 'hi' | 'mr' = 'en'
  ): Promise<ActiveFarmerSession> {
    const challenge = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale,
    });
    const verified = await apiClient.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164,
      otpCode: challenge.devTestOtpCode!,
      farmerName,
      primaryRole: 'FARM_OPERATOR',
      preferredLocale,
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  async function createFarmFor(
    session: ActiveFarmerSession,
    farmName: string,
    localeOverride?: 'en' | 'hi' | 'mr'
  ) {
    return request(baseUrl)
      .post('/api/v1/farms')
      .set(authHeaders(session, localeOverride))
      .send({
        farmName,
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        declaredAreaHectares: 4.5,
      });
  }

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc17-persist-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc17-pglite-'));

    prevSubAdminEnv = process.env.SUBSCRIPTION_ADMIN_PHONES;
    prevWebhookSecretEnv = process.env.PAYMENT_WEBHOOK_SECRET;
    prevLivePayEnv = process.env.PAYMENT_LIVE_MODE_ENABLED;
    prevLivePayoutEnv = process.env.PAYOUT_LIVE_MODE_ENABLED;

    process.env.SUBSCRIPTION_ADMIN_PHONES = ADMIN_PHONE;
    process.env.PAYMENT_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.PAYMENT_LIVE_MODE_ENABLED = 'false';
    process.env.PAYOUT_LIVE_MODE_ENABLED = 'false';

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
      PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
      SUBSCRIPTION_ADMIN_PHONES: ADMIN_PHONE,
    });
    await app.init();
    const server = await app.listen(0, '127.0.0.1');
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);
    dbService = app.get(DatabaseFoundationService);

    adminSession = await bootstrapUser(ADMIN_PHONE, 'Platform Subscription Admin');
    farmerASession = await bootstrapUser('+919820001701', 'Ramesh Deshmukh', 'en');
    farmerBSession = await bootstrapUser('+919820001702', 'Sunita Patil', 'mr');
    legacyFarmerSession = await bootstrapUser('+919820001703', 'Legacy GC16 Farmer', 'hi');
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (prevSubAdminEnv === undefined) delete process.env.SUBSCRIPTION_ADMIN_PHONES;
    else process.env.SUBSCRIPTION_ADMIN_PHONES = prevSubAdminEnv;
    if (prevWebhookSecretEnv === undefined) delete process.env.PAYMENT_WEBHOOK_SECRET;
    else process.env.PAYMENT_WEBHOOK_SECRET = prevWebhookSecretEnv;
    if (prevLivePayEnv === undefined) delete process.env.PAYMENT_LIVE_MODE_ENABLED;
    else process.env.PAYMENT_LIVE_MODE_ENABLED = prevLivePayEnv;
    if (prevLivePayoutEnv === undefined) delete process.env.PAYOUT_LIVE_MODE_ENABLED;
    else process.env.PAYOUT_LIVE_MODE_ENABLED = prevLivePayoutEnv;

    rmSync(tempPersistDir, { recursive: true, force: true });
    rmSync(pgliteDataDir, { recursive: true, force: true });
  });

  it('1–2. Publishes only FARMER_FREE by default (draft paid plans hidden) & assigns Free plan without payment method', async () => {
    // Public catalogue exposes ONLY published FARMER_FREE; DRAFT paid plans stay hidden
    const pubPlans = await request(baseUrl).get('/api/v1/subscriptions/plans');
    expect(pubPlans.status).toBe(200);
    expect(pubPlans.body.sandboxModeEnforced).toBe(true);
    expect(pubPlans.body.currency).toBe('INR');
    const codes = (pubPlans.body.plans as Array<{ planCode: string }>).map(
      (p) => p.planCode
    );
    expect(codes).toEqual(['FARMER_FREE']);

    // New farmer gets FARMER_FREE automatically without payment method
    const curRes = await request(baseUrl)
      .get('/api/v1/subscriptions/current')
      .set(authHeaders(farmerASession));
    expect(curRes.status).toBe(200);
    expect(curRes.body.autoProvisionedFreePlan).toBe(true);
    expect(curRes.body.subscription.planCode).toBe('FARMER_FREE');
    expect(curRes.body.subscription.subscriptionStatus).toBe('ACTIVE');
    expect(curRes.body.subscription.contractedAmountPaise).toBe(0);
    expect(curRes.body.subscription.isFreePlan).toBe(true);
    farmerASubscriptionId = curRes.body.subscription.id;

    // Verify no invoices or payments were created for Free enrollment
    const invRes = await request(baseUrl)
      .get('/api/v1/subscriptions/invoices')
      .set(authHeaders(farmerASession));
    expect(invRes.status).toBe(200);
    expect(invRes.body.invoices).toHaveLength(0);
  });

  it('3–4. Enforces Free plan quotas transactionally (EN/HI/MR errors) and prevents concurrent over-quota race conditions', async () => {
    // FARMER_FREE allows max_farms = 2. Fire 4 concurrent farm creations -> exactly 2 succeed, 2 blocked!
    const concurrentResults = await Promise.all([
      createFarmFor(farmerASession, 'Sahyadri Grape Farm 1', 'en'),
      createFarmFor(farmerASession, 'Sahyadri Grape Farm 2', 'hi'),
      createFarmFor(farmerASession, 'Sahyadri Grape Farm 3', 'mr'),
      createFarmFor(farmerASession, 'Sahyadri Grape Farm 4', 'en'),
    ]);

    const succeeded = concurrentResults.filter((r) => r.status === 201);
    const blocked = concurrentResults.filter((r) => r.status === 402 || r.status === 403);
    expect(succeeded).toHaveLength(2);
    expect(blocked).toHaveLength(2);
    farmerAFirstFarmId = succeeded[0].body.farmId;

    for (const b of blocked) {
      expect(b.body.errorCode).toBe('ERR_SUBSCRIPTION_USAGE_LIMIT_REACHED');
      expect(b.body.detail).toBeTruthy();
    }

    // Verify Hindi & Marathi localized error messages directly
    const hiBlocked = await createFarmFor(farmerASession, 'Hindi Quota Farm', 'hi');
    expect(hiBlocked.status).toBe(402);
    expect(hiBlocked.body.errorCode).toBe('ERR_SUBSCRIPTION_USAGE_LIMIT_REACHED');
    expect(hiBlocked.body.detail).toContain('खेत');

    const mrBlocked = await createFarmFor(farmerASession, 'Marathi Quota Farm', 'mr');
    expect(mrBlocked.status).toBe(402);
    expect(mrBlocked.body.errorCode).toBe('ERR_SUBSCRIPTION_USAGE_LIMIT_REACHED');
    expect(mrBlocked.body.detail).toContain('शेते');

    // Verify usage summary accurately reflects 2 / 2 farms
    const usageRes = await request(baseUrl)
      .get('/api/v1/subscriptions/usage')
      .set(authHeaders(farmerASession));
    expect(usageRes.status).toBe(200);
    const farmMetric = (usageRes.body.items as Array<{ metricCode: string; currentUsage: number; limit: number }>).find(
      (i) => i.metricCode === 'max_farms'
    );
    expect(farmMetric?.currentUsage).toBe(2);
    expect(farmMetric?.limit).toBe(2);

    // Feature gating check: advanced_analytics is disabled on FARMER_FREE
    const featRes = await request(baseUrl)
      .get('/api/v1/subscriptions/entitlements/check?featureCode=advanced_analytics')
      .set(authHeaders(farmerASession));
    expect(featRes.status).toBe(200);
    expect(featRes.body.allowed).toBe(false);
    expect(featRes.body.decision).toBe('FEATURE_NOT_INCLUDED');
  });

  it('5. Enforces backward compatibility for pre-existing non-GC-17 tenants (no silent downgrade)', async () => {
    // legacyFarmerSession has NOT enrolled in GC-17 -> retains legacy tenant_entitlements (max_farms = 10)
    const f1 = await createFarmFor(legacyFarmerSession, 'Legacy Farm One');
    const f2 = await createFarmFor(legacyFarmerSession, 'Legacy Farm Two');
    expect(f1.status).toBe(201);
    expect(f2.status).toBe(201);
  });

  it('6–8. Enforces Admin RBAC, configures approved INR prices + GST, blocks 0-paise publish, and protects immutable plan versions & events', async () => {
    // Non-admin receives 403 on all admin subscription endpoints
    const nonAdminPlans = await request(baseUrl)
      .get('/api/v1/admin/subscription-plans')
      .set(authHeaders(farmerASession));
    expect(nonAdminPlans.status).toBe(403);

    const nonAdminReports = await request(baseUrl)
      .get('/api/v1/admin/subscription-reports')
      .set(authHeaders(farmerASession));
    expect(nonAdminReports.status).toBe(403);

    // Platform Admin views all 5 seeded plans (1 PUBLISHED + 4 DRAFT)
    const adminPlansRes = await request(baseUrl)
      .get('/api/v1/admin/subscription-plans')
      .set(authHeaders(adminSession));
    expect(adminPlansRes.status).toBe(200);
    const plans = adminPlansRes.body.plans as Array<{
      id: string;
      planCode: string;
      status: string;
      versions: Array<{ id: string; billingFrequency: string; amountPaise: number }>;
    }>;
    expect(plans.length).toBeGreaterThanOrEqual(5);

    const farmerPro = plans.find((p) => p.planCode === 'FARMER_PRO')!;
    const fpoGroup = plans.find((p) => p.planCode === 'FPO_GROUP')!;
    const buyerBiz = plans.find((p) => p.planCode === 'BUYER_BUSINESS')!;
    const estateEnt = plans.find((p) => p.planCode === 'ESTATE_ENTERPRISE')!;
    expect(farmerPro.status).toBe('DRAFT');
    farmerProPlanId = farmerPro.id;
    fpoGroupPlanId = fpoGroup.id;
    buyerBizPlanId = buyerBiz.id;
    estatePlanId = estateEnt.id;

    // Attempting to publish paid plan with 0 paise placeholder MUST be rejected
    const zeroPublish = await request(baseUrl)
      .post(`/api/v1/admin/subscription-plans/${farmerProPlanId}/publish`)
      .set(authHeaders(adminSession))
      .send({});
    expect(zeroPublish.status).toBe(422);
    expect(zeroPublish.body.errorCode).toBe('ERR_PAID_PLAN_PRICE_REQUIRED_BEFORE_PUBLISH');

    // Admin sets test INR prices + 18% GST (1800 bps) on FARMER_PRO and publishes v1
    const updatePro = await request(baseUrl)
      .patch(`/api/v1/admin/subscription-plans/${farmerProPlanId}`)
      .set(authHeaders(adminSession))
      .send({
        versions: [
          {
            billingFrequency: 'MONTHLY',
            amountPaise: 50000, // ₹500.00 test price
            taxConfiguration: {
              taxEnabled: true,
              taxType: 'GST',
              taxRateBps: 1800,
              taxInclusive: false,
              sacCode: '998314',
              gstinRequired: false,
            },
          },
          {
            billingFrequency: 'ANNUAL',
            amountPaise: 480000, // ₹4,800.00 test price (20% annual savings)
            annualDiscountPct: 20,
            taxConfiguration: {
              taxEnabled: true,
              taxType: 'GST',
              taxRateBps: 1800,
              taxInclusive: false,
              sacCode: '998314',
              gstinRequired: false,
            },
          },
        ],
      });
    expect(updatePro.status).toBe(200);

    const publishPro = await request(baseUrl)
      .post(`/api/v1/admin/subscription-plans/${farmerProPlanId}/publish`)
      .set(authHeaders(adminSession))
      .send({});
    expect(publishPro.status).toBe(200);
    expect(publishPro.body.status).toBe('PUBLISHED');

    // Also configure & publish FPO_GROUP, BUYER_BUSINESS, ESTATE_ENTERPRISE for category isolation & upgrade tests
    for (const [planId, mPaise, aPaise] of [
      [fpoGroupPlanId, 150000, 1440000],
      [buyerBizPlanId, 200000, 1920000],
      [estatePlanId, 300000, 2880000],
    ] as const) {
      await request(baseUrl)
        .patch(`/api/v1/admin/subscription-plans/${planId}`)
        .set(authHeaders(adminSession))
        .send({
          versions: [
            { billingFrequency: 'MONTHLY', amountPaise: mPaise },
            { billingFrequency: 'ANNUAL', amountPaise: aPaise, annualDiscountPct: 20 },
          ],
        });
      const pub = await request(baseUrl)
        .post(`/api/v1/admin/subscription-plans/${planId}/publish`)
        .set(authHeaders(adminSession))
        .send({});
      expect(pub.status).toBe(200);
    }

    // DB immutability trigger check: direct UPDATE on a PUBLISHED plan version MUST fail at PostgreSQL layer!
    const publishedVersionId = (publishPro.body.versions as Array<{ id: string; publishedStatus: string }>).find(
      (v) => v.publishedStatus === 'PUBLISHED'
    )!.id;

    let immutableErrorCaught = false;
    try {
      await dbService.query(
        `UPDATE public.subscription_plan_versions SET amount_paise = 99999 WHERE id = $1::UUID`,
        [publishedVersionId]
      );
    } catch (err) {
      immutableErrorCaught = true;
      expect(String(err)).toMatch(/immutable/i);
    }
    expect(immutableErrorCaught).toBe(true);

    // DB immutability trigger check on subscription_events (append-only audit trail)
    let eventImmutableCaught = false;
    try {
      await dbService.withTenantTransaction(farmerASession.tenantId, async (tx) => {
        await tx.query(
          `UPDATE public.subscription_events SET event_type = 'TAMPERED' WHERE tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
      });
    } catch (err) {
      eventImmutableCaught = true;
      expect(String(err)).toMatch(/immutable|permission denied/i);
    }
    expect(eventImmutableCaught).toBe(true);
  });

  it('9–13. 14-day free trial: explicit consent, duplicate prevention, admin exception, idempotent reminders, and expiry without auto-debit', async () => {
    // Missing explicit consent -> 400
    const noConsent = await request(baseUrl)
      .post('/api/v1/subscriptions/trial')
      .set(authHeaders(farmerASession))
      .send({
        planCode: 'FARMER_PRO',
        billingFrequency: 'MONTHLY',
        explicitTrialConsentAccepted: false,
      });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.errorCode).toBe('ERR_TRIAL_EXPLICIT_CONSENT_REQUIRED');

    // Start 14-day free trial with explicit consent
    const startTrial = await request(baseUrl)
      .post('/api/v1/subscriptions/trial')
      .set(authHeaders(farmerASession))
      .send({
        planCode: 'FARMER_PRO',
        billingFrequency: 'MONTHLY',
        explicitTrialConsentAccepted: true,
      });
    expect(startTrial.status).toBe(201);
    expect(startTrial.body.trialDurationDays).toBe(14);
    expect(startTrial.body.autoDebitEnabled).toBe(false);
    expect(startTrial.body.subscription.subscriptionStatus).toBe('TRIAL');
    expect(startTrial.body.subscription.planCode).toBe('FARMER_PRO');

    // During FARMER_PRO trial, Farmer A can now create a 2nd farm (quota expanded to 5) & access advanced analytics
    const secondFarm = await createFarmFor(farmerASession, 'Trial Second Vineyard');
    expect(secondFarm.status).toBe(201);
    const featDuringTrial = await request(baseUrl)
      .get('/api/v1/subscriptions/entitlements/check?featureCode=advanced_analytics_reports')
      .set(authHeaders(farmerASession));
    expect(featDuringTrial.body.allowed).toBe(true);

    // Duplicate trial for same plan -> blocked (409)
    const dupTrial = await request(baseUrl)
      .post('/api/v1/subscriptions/trial')
      .set(authHeaders(farmerASession))
      .send({
        planCode: 'FARMER_PRO',
        billingFrequency: 'MONTHLY',
        explicitTrialConsentAccepted: true,
      });
    expect(dupTrial.status).toBe(409);
    expect(dupTrial.body.errorCode).toBe('ERR_TRIAL_ALREADY_USED');

    // External-scheduler reminder dispatch 2 days before trial end -> idempotent!
    const trialEndMs = new Date(startTrial.body.subscription.trialEndsAt).getTime();
    const twoDaysBeforeIso = new Date(trialEndMs - 2 * 24 * 60 * 60 * 1000).toISOString();

    const rem1 = await request(baseUrl)
      .post('/api/v1/subscriptions/reminders/dispatch')
      .set(authHeaders(farmerASession))
      .send({ referenceNowIso: twoDaysBeforeIso });
    expect(rem1.status).toBe(200);
    expect(rem1.body.notificationsDispatched).toBeGreaterThanOrEqual(1);

    const rem2 = await request(baseUrl)
      .post('/api/v1/subscriptions/reminders/dispatch')
      .set(authHeaders(farmerASession))
      .send({ referenceNowIso: twoDaysBeforeIso });
    expect(rem2.status).toBe(200);
    expect(rem2.body.notificationsDispatched).toBe(0); // deduplicated!

    // Trial expiry after 14 days -> EXPIRED with ZERO automatic debit/invoice and ALL farm data preserved
    const afterExpiryIso = new Date(trialEndMs + 60 * 60 * 1000).toISOString();
    const expRes = await request(baseUrl)
      .post('/api/v1/subscriptions/trial/process-expiry')
      .set(authHeaders(farmerASession))
      .send({ referenceNowIso: afterExpiryIso });
    expect(expRes.status).toBe(200);
    expect(expRes.body.expired).toBe(true);
    expect(expRes.body.automaticDebitAttempted).toBe(false);
    expect(expRes.body.subscription.subscriptionStatus).toBe('EXPIRED');

    // Zero invoices created on trial expiry
    const invAfterExpiry = await request(baseUrl)
      .get('/api/v1/subscriptions/invoices')
      .set(authHeaders(farmerASession));
    expect(invAfterExpiry.body.invoices).toHaveLength(0);

    // Existing 2 farms are still readable (never deleted)
    const farmsList = await request(baseUrl)
      .get('/api/v1/farms')
      .set(authHeaders(farmerASession));
    expect(farmsList.status).toBe(200);
    expect((farmsList.body.items ?? farmsList.body).length).toBeGreaterThanOrEqual(2);

    // Admin approves a trial exception for Farmer A -> second trial now permitted
    const excRes = await request(baseUrl)
      .post('/api/v1/admin/subscription-trial-exceptions')
      .set(authHeaders(adminSession))
      .send({
        tenantId: farmerASession.tenantId,
        planCode: 'FARMER_PRO',
        trialDays: 7,
        reason: 'Onboarding assistance approved for Kharif season evaluation',
      });
    expect(excRes.status).toBe(201);

    const retryTrial = await request(baseUrl)
      .post('/api/v1/subscriptions/trial')
      .set(authHeaders(farmerASession))
      .send({
        planCode: 'FARMER_PRO',
        billingFrequency: 'MONTHLY',
        explicitTrialConsentAccepted: true,
      });
    expect(retryTrial.status).toBe(201);
    expect(retryTrial.body.subscription.subscriptionStatus).toBe('TRIAL');
  });

  it('14–17. Sandbox checkout with promotion + 18% GST, idempotency replay, HMAC webhook verification + replay dedup, and contracted v1 renewal price protection', async () => {
    // Admin creates 20% promotion code
    const promoRes = await request(baseUrl)
      .post('/api/v1/admin/subscription-promotions')
      .set(authHeaders(adminSession))
      .send({
        promotionCode: 'KHARIF20',
        description: '20% Kharif seasonal discount',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        usageLimit: 50,
      });
    expect(promoRes.status).toBe(201);

    // Checkout FARMER_PRO Monthly (₹500 = 50000 paise -> 20% promo = -10000 -> taxable 40000 -> 18% GST = 7200 -> total 47200 paise)
    const checkoutPayload = {
      planCode: 'FARMER_PRO',
      billingFrequency: 'MONTHLY',
      promotionCode: 'KHARIF20',
      idempotencyKey: 'gc17-checkout-farmerA-pro-1',
    };
    const ck1 = await request(baseUrl)
      .post('/api/v1/subscriptions/checkout')
      .set(authHeaders(farmerASession))
      .send(checkoutPayload);
    expect(ck1.status).toBe(201);
    expect(ck1.body.sandboxModeEnforced).toBe(true);
    expect(ck1.body.idempotentReplay).toBe(false);
    expect(ck1.body.invoice.subtotalPaise).toBe(50000);
    expect(ck1.body.invoice.discountPaise).toBe(10000);
    expect(ck1.body.invoice.taxableAmountPaise).toBe(40000);
    expect(ck1.body.invoice.taxPaise).toBe(7200);
    expect(ck1.body.invoice.totalPaise).toBe(47200);
    expect(ck1.body.payment.paymentStatus).toBe('PENDING');
    expect(ck1.body.payment.isSandboxPayment).toBe(true);

    // Idempotent replay with same key returns identical invoice/payment without duplicate
    const ck2 = await request(baseUrl)
      .post('/api/v1/subscriptions/checkout')
      .set(authHeaders(farmerASession))
      .send(checkoutPayload);
    expect(ck2.status).toBe(201);
    expect(ck2.body.idempotentReplay).toBe(true);
    expect(ck2.body.invoice.id).toBe(ck1.body.invoice.id);
    expect(ck2.body.payment.id).toBe(ck1.body.payment.id);

    // Signed webhook: tampered/invalid signature MUST be rejected (401)
    const webhookBody = JSON.stringify({
      eventId: 'evt-sub-gc17-001',
      event: 'payment.captured',
      paymentId: ck1.body.payment.id,
      providerOrderId: ck1.body.payment.providerOrderId,
      providerReference: 'pay_sandbox_gc17_001',
    });
    const badSigRes = await request(baseUrl)
      .post('/api/v1/webhooks/subscriptions/sandbox_mock')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', 'deadbeefinvalid')
      .send(webhookBody);
    expect(badSigRes.status).toBe(401);

    // Valid HMAC-SHA256 webhook confirms payment, marks invoice PAID, activates FARMER_PRO
    const validSig = createHmac('sha256', WEBHOOK_SECRET)
      .update(webhookBody, 'utf8')
      .digest('hex');
    const goodWebhook = await request(baseUrl)
      .post('/api/v1/webhooks/subscriptions/sandbox_mock')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', validSig)
      .set('x-webhook-event-id', 'evt-sub-gc17-001')
      .send(webhookBody);
    expect(goodWebhook.status).toBe(200);
    expect(goodWebhook.body.accepted).toBe(true);
    expect(goodWebhook.body.duplicateIgnored).toBe(false);
    expect(goodWebhook.body.paymentStatus).toBe('CONFIRMED');
    expect(goodWebhook.body.subscriptionStatus).toBe('ACTIVE');

    // Duplicate webhook replay -> ignored idempotently!
    const dupWebhook = await request(baseUrl)
      .post('/api/v1/webhooks/subscriptions/sandbox_mock')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', validSig)
      .set('x-webhook-event-id', 'evt-sub-gc17-001')
      .send(webhookBody);
    expect(dupWebhook.status).toBe(200);
    expect(dupWebhook.body.duplicateIgnored).toBe(true);

    // Now Admin updates FARMER_PRO Monthly price from ₹500 to ₹900 and publishes v2!
    const v2Edit = await request(baseUrl)
      .patch(`/api/v1/admin/subscription-plans/${farmerProPlanId}`)
      .set(authHeaders(adminSession))
      .send({
        versions: [{ billingFrequency: 'MONTHLY', amountPaise: 90000 }],
      });
    expect(v2Edit.status).toBe(200);
    const v2Pub = await request(baseUrl)
      .post(`/api/v1/admin/subscription-plans/${farmerProPlanId}/publish`)
      .set(authHeaders(adminSession))
      .send({ billingFrequencies: ['MONTHLY'] });
    expect(v2Pub.status).toBe(200);

    // Existing v1 subscriber generates renewal invoice -> MUST stay at contracted ₹500 (50000 paise), NOT ₹900!
    const renewRes = await request(baseUrl)
      .post('/api/v1/subscriptions/renew')
      .set(authHeaders(farmerASession))
      .send({ idempotencyKey: 'gc17-renew-farmerA-1' });
    expect(renewRes.status).toBe(201);
    expect(renewRes.body.contractedAmountPaise).toBe(50000);
    expect(renewRes.body.invoice.subtotalPaise).toBe(50000);
  });

  it('18–22. Billing frequency switch, sandbox payment failure -> grace period, downgrade preserving existing data, and period-end + immediate cancellation', async () => {
    // Simulate payment failure on the renewal payment -> subscription moves to GRACE_PERIOD
    const paysBefore = await request(baseUrl)
      .get('/api/v1/subscriptions/payments')
      .set(authHeaders(farmerASession));
    const pendingRenewalPay = (paysBefore.body.payments as Array<{ id: string; paymentStatus: string }>).find(
      (p) => p.paymentStatus === 'PENDING'
    )!;
    const failRes = await request(baseUrl)
      .post('/api/v1/subscriptions/payments/sandbox-confirm')
      .set(authHeaders(farmerASession))
      .send({
        paymentId: pendingRenewalPay.id,
        simulateFailure: true,
        failureReason: 'Simulated insufficient UPI balance',
      });
    expect(failRes.status).toBe(200);
    expect(failRes.body.payment.paymentStatus).toBe('FAILED');
    expect(failRes.body.subscription.subscriptionStatus).toBe('GRACE_PERIOD');

    // Switch billing frequency to ANNUAL and confirm sandbox payment -> ACTIVE Annual
    const switchFreq = await request(baseUrl)
      .post('/api/v1/subscriptions/change-billing-frequency')
      .set(authHeaders(farmerASession))
      .send({
        billingFrequency: 'ANNUAL',
        idempotencyKey: 'gc17-annual-switch-1',
      });
    expect(switchFreq.status).toBe(200);
    expect(switchFreq.body.payment.paymentStatus).toBe('PENDING');

    const confirmAnnual = await request(baseUrl)
      .post('/api/v1/subscriptions/payments/sandbox-confirm')
      .set(authHeaders(farmerASession))
      .send({ paymentId: switchFreq.body.payment.id });
    expect(confirmAnnual.status).toBe(200);
    expect(confirmAnnual.body.subscription.subscriptionStatus).toBe('ACTIVE');
    expect(confirmAnnual.body.subscription.billingFrequency).toBe('ANNUAL');
    farmerASubscriptionId = confirmAnnual.body.subscription.id;

    // Schedule cancellation at period end -> remains ACTIVE until currentPeriodEnd with cancelAtPeriodEnd=true
    const cancelEnd = await request(baseUrl)
      .post('/api/v1/subscriptions/cancel')
      .set(authHeaders(farmerASession))
      .send({ immediate: false, reason: 'Off-season pause' });
    expect(cancelEnd.status).toBe(200);
    expect(cancelEnd.body.immediate).toBe(false);
    expect(cancelEnd.body.existingDataPreserved).toBe(true);
    expect(cancelEnd.body.subscription.cancelAtPeriodEnd).toBe(true);

    // Downgrade to FARMER_FREE -> existing 2 farms preserved, overLimitPreservedExisting=true, 3rd farm blocked!
    const downRes = await request(baseUrl)
      .post('/api/v1/subscriptions/change-plan')
      .set(authHeaders(farmerASession))
      .send({ targetPlanCode: 'FARMER_FREE', billingFrequency: 'FREE' });
    expect(downRes.status).toBe(200);
    expect(downRes.body.existingDataPreserved).toBe(true);
    expect(downRes.body.subscription.planCode).toBe('FARMER_FREE');
    farmerASubscriptionId = downRes.body.subscription.id;

    const usageAfterDown = await request(baseUrl)
      .get('/api/v1/subscriptions/usage')
      .set(authHeaders(farmerASession));
    expect(usageAfterDown.status).toBe(200);
    const farmUsage = (usageAfterDown.body.items as Array<{
      metricCode: string;
      currentUsage: number;
      limit: number;
      overLimitPreservedExisting: boolean;
    }>).find((i) => i.metricCode === 'max_farms')!;
    expect(farmUsage.currentUsage).toBe(3);
    expect(farmUsage.limit).toBe(2);
    expect(farmUsage.overLimitPreservedExisting).toBe(true);

    const fourthFarmBlocked = await createFarmFor(farmerASession, 'Fourth Farm After Downgrade');
    expect(fourthFarmBlocked.status).toBe(402);
    expect(fourthFarmBlocked.body.errorCode).toBe('ERR_SUBSCRIPTION_USAGE_LIMIT_REACHED');

    // Immediate cancellation preserves all existing farm data
    const cancelNow = await request(baseUrl)
      .post('/api/v1/subscriptions/cancel')
      .set(authHeaders(farmerASession))
      .send({ immediate: true, reason: 'Testing immediate cancel' });
    expect(cancelNow.status).toBe(200);
    expect(cancelNow.body.subscription.subscriptionStatus).toBe('CANCELLED');
    const farmsStillThere = await request(baseUrl)
      .get('/api/v1/farms')
      .set(authHeaders(farmerASession));
    expect((farmsStillThere.body.items ?? farmsStillThere.body).length).toBeGreaterThanOrEqual(2);
  });

  it('23–28. Admin complimentary approval, suspend/reactivate, worker RBAC denial, cross-tenant RLS isolation, admin data privacy boundary, and analytics revenue separation', async () => {
    // Admin complimentary approval requires mandatory audit reason
    const compNoReason = await request(baseUrl)
      .post(`/api/v1/admin/subscriptions/${farmerASubscriptionId}/complimentary`)
      .set(authHeaders(adminSession))
      .send({ planCode: 'ESTATE_ENTERPRISE', durationDays: 60, reason: 'ok' });
    expect(compNoReason.status).toBe(400);

    const compOk = await request(baseUrl)
      .post(`/api/v1/admin/subscriptions/${farmerASubscriptionId}/complimentary`)
      .set(authHeaders(adminSession))
      .send({
        planCode: 'ESTATE_ENTERPRISE',
        durationDays: 60,
        reason: 'Pilot cooperative scholarship approved by KrishiSetu operations',
      });
    expect(compOk.status).toBe(200);
    expect(compOk.body.isComplimentary).toBe(true);
    expect(compOk.body.planCode).toBe('ESTATE_ENTERPRISE');
    expect(compOk.body.contractedAmountPaise).toBe(0);
    farmerASubscriptionId = compOk.body.id;

    // Admin suspends Farmer A's subscription -> new farm creation blocked (SUBSCRIPTION_SUSPENDED), existing data preserved
    const suspRes = await request(baseUrl)
      .post(`/api/v1/admin/subscriptions/${farmerASubscriptionId}/suspend`)
      .set(authHeaders(adminSession))
      .send({ reason: 'Compliance billing verification hold' });
    expect(suspRes.status).toBe(200);
    expect(suspRes.body.subscriptionStatus).toBe('SUSPENDED');

    const blockedWhileSuspended = await createFarmFor(farmerASession, 'Blocked Suspended Farm');
    expect(blockedWhileSuspended.status).toBe(403);
    expect(blockedWhileSuspended.body.errorCode).toBe('ERR_SUBSCRIPTION_TENANT_NOT_AUTHORIZED');

    // Admin reactivates Farmer A -> can now add farm staff & create farm again
    const reactRes = await request(baseUrl)
      .post(`/api/v1/admin/subscriptions/${farmerASubscriptionId}/reactivate`)
      .set(authHeaders(adminSession))
      .send({ reason: 'Verification completed cleanly' });
    expect(reactRes.status).toBe(200);
    expect(reactRes.body.subscriptionStatus).toBe('ACTIVE');

    // Add a WORKER to Farmer A's farm and verify worker CANNOT manage tenant subscription (403)
    const addStaff = await request(baseUrl)
      .post(`/api/v1/farms/${farmerAFirstFarmId}/staff`)
      .set(authHeaders(farmerASession))
      .send({
        displayName: 'Raju Farm Worker',
        phoneE164: '+919820001711',
        assignmentRole: 'WORKER',
      });
    expect([200, 201]).toContain(addStaff.status);

    // Log in as the worker into Farmer A's tenant
    const workerChallenge = await apiClient.requestLoginOtp({
      phoneE164: '+919820001711',
      preferredLocale: 'en',
    });
    const verifyWorker = await apiClient.verifyLoginOtp({
      challengeId: workerChallenge.challengeId,
      phoneE164: '+919820001711',
      otpCode: workerChallenge.devTestOtpCode!,
      farmerName: 'Raju Farm Worker',
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
    });
    const workerAuth = mapAuthSessionDtoToActiveSession(verifyWorker);
    const workerWorkspaces = await apiClient.listAuthorizedWorkspaces(workerAuth);
    const farmerAWorkspace = workerWorkspaces.workspaces.find(
      (w) => w.tenantId === farmerASession.tenantId
    );
    if (farmerAWorkspace && workerAuth.tenantId !== farmerASession.tenantId) {
      const switched = await apiClient.switchWorkspace(workerAuth, farmerASession.tenantId);
      workerSession = mapAuthSessionDtoToActiveSession(switched);
    } else {
      workerSession = {
        ...workerAuth,
        tenantId: farmerASession.tenantId,
        userId: addStaff.body.userId ?? workerAuth.userId,
      };
    }

    const workerCancelAttempt = await request(baseUrl)
      .post('/api/v1/subscriptions/cancel')
      .set(authHeaders(workerSession))
      .send({ immediate: true });
    expect(workerCancelAttempt.status).toBe(403);
    expect(workerCancelAttempt.body.errorCode).toBe('ERR_SUBSCRIPTION_MANAGEMENT_FORBIDDEN');

    // Cross-tenant RLS isolation: Farmer B enrolls on FARMER_FREE and sees ZERO of Farmer A's invoices/payments
    const curB = await request(baseUrl)
      .get('/api/v1/subscriptions/current')
      .set(authHeaders(farmerBSession));
    expect(curB.status).toBe(200);
    expect(curB.body.subscription.planCode).toBe('FARMER_FREE');

    const invB = await request(baseUrl)
      .get('/api/v1/subscriptions/invoices')
      .set(authHeaders(farmerBSession));
    expect(invB.status).toBe(200);
    expect(invB.body.invoices).toHaveLength(0); // Cannot see Farmer A's invoices!

    // Admin detail endpoint returns ONLY subscription/billing data — ZERO farm/crop/order fields
    const adminDetail = await request(baseUrl)
      .get(`/api/v1/admin/subscriptions/${farmerASubscriptionId}`)
      .set(authHeaders(adminSession));
    expect(adminDetail.status).toBe(200);
    expect(Object.keys(adminDetail.body).sort()).toEqual([
      'events',
      'invoices',
      'payments',
      'subscription',
      'usageCounters',
    ]);
    expect(adminDetail.body.farms).toBeUndefined();
    expect(adminDetail.body.orders).toBeUndefined();

    // Admin failed payments list shows the simulated failure
    const failedList = await request(baseUrl)
      .get('/api/v1/admin/subscription-failed-payments')
      .set(authHeaders(adminSession));
    expect(failedList.status).toBe(200);
    expect(failedList.body.failedPayments.length).toBeGreaterThanOrEqual(1);

    // Admin analytics report strictly separates live revenue (₹0) from sandbox confirmed payments!
    const reportRes = await request(baseUrl)
      .get('/api/v1/admin/subscription-reports')
      .set(authHeaders(adminSession));
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.livePaymentModeEnabled).toBe(false);
    expect(reportRes.body.payoutLiveModeEnabled).toBe(false);
    expect(reportRes.body.actualCollectedLiveRevenuePaise).toBe(0);
    expect(reportRes.body.sandboxConfirmedPaymentsPaise).toBeGreaterThan(0);
    expect(reportRes.body.complimentarySubscriptionsCount).toBeGreaterThanOrEqual(1);
    expect(reportRes.body.freeSubscriptionsCount).toBeGreaterThanOrEqual(1);
    expect(reportRes.body.failedPaymentsCount).toBeGreaterThanOrEqual(1);

    // Verify GC-10 marketplace_payment_transactions table was NEVER polluted by SaaS subscription payments
    const gc10Rows = await dbService.withTenantTransaction(
      farmerASession.tenantId,
      async (tx) => {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt
           FROM public.marketplace_payment_transactions
           WHERE buyer_tenant_id = $1::UUID OR farmer_tenant_id = $1::UUID`,
          [farmerASession.tenantId]
        );
        return Number(r.rows[0]?.cnt ?? 0);
      }
    );
    expect(gc10Rows).toBe(0);
  });

  it('29–30. Renders multilingual (EN / HI / MR) SubscriptionManagementSection & SubscriptionRestrictionBanner cleanly via SSR', () => {
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const mainHtml = renderToStaticMarkup(
        React.createElement(SubscriptionManagementSection, {
          session: farmerASession,
          apiClient,
          locale: loc,
          onBackToHome: () => undefined,
        })
      );
      expect(mainHtml).toContain('subscription-management-section');

      const bannerHtml = renderToStaticMarkup(
        React.createElement(SubscriptionRestrictionBanner, {
          locale: loc,
          reason: 'Quota reached for farms',
          recommendedPlanCode: 'FARMER_PRO',
          onViewPlans: () => undefined,
        })
      );
      expect(bannerHtml).toContain('subscription-restriction-banner');
      expect(bannerHtml).toContain('FARMER_PRO');
    }
  });
});
