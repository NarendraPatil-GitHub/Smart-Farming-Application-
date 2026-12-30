import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import {
  type MultilingualMessage,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { generateUuidV7 } from '../common/uuidv7.util';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminApproveTrialExceptionRequestDto,
  AdminComplimentarySubscriptionRequestDto,
  AdminCreateOrUpdatePlanRequestDto,
  AdminCreatePromotionRequestDto,
  AdminPublishPlanRequestDto,
  AdminReactivateSubscriptionRequestDto,
  AdminSubscriptionReportDto,
  AdminSuspendSubscriptionRequestDto,
  CancelSubscriptionRequestDto,
  ChangeBillingFrequencyRequestDto,
  ChangeSubscriptionPlanRequestDto,
  ConfirmSandboxSubscriptionPaymentRequestDto,
  StartTrialRequestDto,
  SubscriptionBillingFrequency,
  SubscriptionCheckoutRequestDto,
  SubscriptionCustomerCategory,
  SubscriptionEventDto,
  SubscriptionInvoiceDto,
  SubscriptionInvoiceStatus,
  SubscriptionPaymentDto,
  SubscriptionPaymentStatus,
  SubscriptionPlanDto,
  SubscriptionPlanStatus,
  SubscriptionPlanVersionDto,
  SubscriptionPromotionDto,
  SubscriptionStatus,
  SubscriptionTaxConfigurationDto,
  TenantSubscriptionDto,
} from '../dto/subscription.dto';
import {
  getFinancialActivationGateStatus,
  getPaymentWebhookSecret,
  isPaymentLiveModeEnabled,
  PaymentProviderRegistry,
  sanitizeProviderMetadata,
  verifyHmacSha256Signature,
} from '../finance/payment-provider.adapter';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_CUSTOMER_CATEGORIES = new Set<SubscriptionCustomerCategory>([
  'INDIVIDUAL_FARMER',
  'FPO_FARMER_GROUP',
  'BUYER_BUSINESS',
  'ESTATE_ENTERPRISE',
  'PLATFORM_ADMIN',
]);

const VALID_BILLING_FREQUENCIES = new Set<SubscriptionBillingFrequency>([
  'FREE',
  'MONTHLY',
  'ANNUAL',
]);

const DEFAULT_TAX_CONFIG: SubscriptionTaxConfigurationDto = {
  taxEnabled: false,
  taxType: 'GST',
  taxRateBps: 0,
  taxInclusive: false,
  sacCode: null,
  gstinRequired: false,
};

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

function addBillingPeriod(
  start: Date,
  frequency: SubscriptionBillingFrequency
): Date | null {
  if (frequency === 'FREE') return null;
  const end = new Date(start.getTime());
  if (frequency === 'ANNUAL') {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1);
  }
  return end;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function normalizeMultilingual(
  raw: unknown,
  fallbackEn: string
): MultilingualMessage {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const en =
      typeof obj.en === 'string' && obj.en.trim() ? obj.en.trim() : fallbackEn;
    const hi =
      typeof obj.hi === 'string' && obj.hi.trim() ? obj.hi.trim() : en;
    const mr =
      typeof obj.mr === 'string' && obj.mr.trim() ? obj.mr.trim() : en;
    return { en, hi, mr };
  }
  return { en: fallbackEn, hi: fallbackEn, mr: fallbackEn };
}

function computeInvoiceTax(
  subtotalPaise: number,
  discountPaise: number,
  creditAdjustmentPaise: number,
  taxConfig: SubscriptionTaxConfigurationDto
): {
  readonly taxableAmountPaise: number;
  readonly taxPaise: number;
  readonly totalPaise: number;
  readonly taxBreakdown: Record<string, unknown>;
} {
  const netBeforeTax = Math.max(
    0,
    subtotalPaise - discountPaise - creditAdjustmentPaise
  );
  if (!taxConfig.taxEnabled || taxConfig.taxRateBps <= 0 || netBeforeTax === 0) {
    return {
      taxableAmountPaise: netBeforeTax,
      taxPaise: 0,
      totalPaise: netBeforeTax,
      taxBreakdown: {
        taxEnabled: Boolean(taxConfig.taxEnabled),
        taxType: taxConfig.taxType ?? 'NONE',
        taxRateBps: Math.max(0, Math.trunc(taxConfig.taxRateBps ?? 0)),
        taxInclusive: Boolean(taxConfig.taxInclusive),
        sacCode: taxConfig.sacCode ?? null,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
      },
    };
  }

  const rateBps = Math.max(0, Math.min(5000, Math.trunc(taxConfig.taxRateBps)));
  let taxableAmountPaise: number;
  let taxPaise: number;
  let totalPaise: number;

  if (taxConfig.taxInclusive) {
    totalPaise = netBeforeTax;
    taxableAmountPaise = Math.round((totalPaise * 10000) / (10000 + rateBps));
    taxPaise = Math.max(0, totalPaise - taxableAmountPaise);
  } else {
    taxableAmountPaise = netBeforeTax;
    taxPaise = Math.round((taxableAmountPaise * rateBps) / 10000);
    totalPaise = taxableAmountPaise + taxPaise;
  }

  const useIgst = typeof taxConfig.igstBps === 'number' && taxConfig.igstBps > 0;
  const cgstPaise = useIgst ? 0 : Math.floor(taxPaise / 2);
  const sgstPaise = useIgst ? 0 : taxPaise - cgstPaise;
  const igstPaise = useIgst ? taxPaise : 0;

  return {
    taxableAmountPaise,
    taxPaise,
    totalPaise,
    taxBreakdown: {
      taxEnabled: true,
      taxType: taxConfig.taxType ?? 'GST',
      taxRateBps: rateBps,
      taxInclusive: Boolean(taxConfig.taxInclusive),
      sacCode: taxConfig.sacCode ?? null,
      gstinRequired: Boolean(taxConfig.gstinRequired),
      cgstPaise,
      sgstPaise,
      igstPaise,
    },
  };
}

/**
 * GC-17 SaaS Subscription, Plan Catalogue, Trial, Billing, Webhook & Admin Service
 *
 * Strictly reuses GC-10/GC-12 payment adapters and webhook HMAC conventions,
 * keeps PAYMENT_LIVE_MODE_ENABLED=false and PAYOUT_LIVE_MODE_ENABLED=false intact,
 * keeps subscription ledgers completely separate from marketplace order/settlement ledgers,
 * and enforces tenant RLS + Platform Admin RBAC isolation.
 */
@Injectable()
export class SubscriptionBillingService {
  private readonly paymentProviderRegistry = new PaymentProviderRegistry();

  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService
  ) {}

  private toInt(value: unknown, fallback = 0): number {
    if (value === null || value === undefined) return fallback;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  }

  private toNum(value: unknown, fallback = 0): number {
    if (value === null || value === undefined) return fallback;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  private toIso(value: unknown): string {
    if (!value) return new Date().toISOString();
    return value instanceof Date
      ? value.toISOString()
      : new Date(String(value)).toISOString();
  }

  private toIsoOrNull(value: unknown): string | null {
    if (!value) return null;
    return this.toIso(value);
  }

  private assertUuid(raw: string | undefined | null, label: string): string {
    const trimmed = (raw ?? '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_UUID',
        title: 'Invalid Identifier',
        farmerFriendlyDetail: `A valid ${label} identifier is required.`,
      });
    }
    return trimmed;
  }

  private assertNonNegativePaise(raw: unknown, field: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_MONETARY_AMOUNT',
        title: 'Invalid Monetary Amount',
        farmerFriendlyDetail: `${field} must be a non-negative integer amount in paise.`,
      });
    }
    return raw;
  }

  private getConfiguredPlatformAdminPhones(): ReadonlySet<string> {
    const combined = [
      process.env.SUBSCRIPTION_ADMIN_PHONES ?? '',
      process.env.PLATFORM_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_FINANCE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_ADMIN_PHONES ?? '',
      process.env.FPO_ADMIN_PHONES ?? '',
    ]
      .filter((s) => s.trim().length > 0)
      .join(',');
    if (!combined) return new Set();
    return new Set(
      combined
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
    );
  }

  private async verifyTenantActorInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    requireSubscriptionManagementRight = false
  ): Promise<{
    readonly userId: string;
    readonly displayName: string;
    readonly phoneE164: string;
    readonly primaryRole: string;
    readonly membershipRole: string;
    readonly isPlatformAdmin: boolean;
  }> {
    const res = await tx.query<{
      id: string;
      display_name: string;
      phone_e164: string;
      primary_role: string;
      account_lifecycle_status: string;
      membership_role: string | null;
      membership_status: string | null;
      can_view_financials: boolean | null;
    }>(
      `SELECT
         u.id,
         u.display_name,
         u.phone_e164,
         u.primary_role,
         u.account_lifecycle_status,
         tm.membership_role,
         tm.status AS membership_status,
         tm.can_view_financials
       FROM public.user_accounts u
       LEFT JOIN public.tenant_memberships tm
         ON tm.tenant_id = u.tenant_id AND tm.user_id = u.id
       WHERE u.tenant_id = $1::UUID AND u.id = $2::UUID
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );

    const row = res.rows[0];
    if (!row || row.account_lifecycle_status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_AUTH_REQUIRED',
        title: 'Sign-In Required',
        farmerFriendlyDetail: 'Please sign in to manage your subscription.',
      });
    }
    if (row.membership_status && row.membership_status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_MEMBERSHIP_INACTIVE',
        title: 'Workspace Access Inactive',
        farmerFriendlyDetail:
          'Your membership in this workspace is not active.',
      });
    }

    const membershipRole = row.membership_role ?? row.primary_role;
    const isPlatformAdmin =
      row.primary_role === 'PLATFORM_ADMIN' ||
      this.getConfiguredPlatformAdminPhones().has(row.phone_e164);

    if (
      requireSubscriptionManagementRight &&
      !isPlatformAdmin &&
      (membershipRole === 'WORKER' || membershipRole === 'VIEWER')
    ) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_SUBSCRIPTION_MANAGEMENT_FORBIDDEN',
        title: 'Workspace Owner Permission Required',
        farmerFriendlyDetail:
          'Worker and viewer accounts cannot change workspace subscription plans or billing settings. Please contact your farm/workspace owner.',
      });
    }

    return {
      userId: row.id,
      displayName: row.display_name,
      phoneE164: row.phone_e164,
      primaryRole: row.primary_role,
      membershipRole,
      isPlatformAdmin,
    };
  }

  private async requirePlatformAdmin(
    actor: RequestActorContext
  ): Promise<{ readonly userId: string; readonly displayName: string }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyTenantActorInTx(tx, actor, false);
      if (!info.isPlatformAdmin) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_PLATFORM_ADMIN_REQUIRED',
          title: 'Platform Administrator Access Required',
          farmerFriendlyDetail:
            'Only authorised KrishiSetu platform administrators can manage subscription plans and platform billing.',
        });
      }
      return { userId: info.userId, displayName: info.displayName };
    });
  }

  private buildNotificationTemplates(
    type: InAppNotificationType,
    vars: {
      planName?: string;
      daysRemaining?: number;
      amountInr?: string;
      effectiveDate?: string;
      reason?: string;
    }
  ): { title: MultilingualMessage; body: MultilingualMessage } {
    const plan = vars.planName ?? 'KrishiSetu Plan';
    const days = vars.daysRemaining ?? 14;
    const amt = vars.amountInr ?? '₹0.00';
    const dateStr = vars.effectiveDate ?? '';
    switch (type) {
      case 'SUBSCRIPTION_TRIAL_STARTED':
        return {
          title: {
            en: `${days}-day free trial started for ${plan}`,
            hi: `${plan} का ${days}-दिन का निःशुल्क परीक्षण शुरू हुआ`,
            mr: `${plan} ची ${days} दिवसांची मोफत चाचणी सुरू झाली`,
          },
          body: {
            en: `Your ${days}-day free trial for ${plan} is active until ${dateStr}. No automatic payment will be charged when the trial ends.`,
            hi: `${plan} का आपका ${days}-दिन का परीक्षण ${dateStr} तक सक्रिय है। परीक्षण समाप्त होने पर कोई स्वचालित शुल्क नहीं कटेगा।`,
            mr: `${plan} ची तुमची ${days} दिवसांची चाचणी ${dateStr} पर्यंत सक्रिय आहे. चाचणी संपल्यावर कोणतेही आपोआप शुल्क कापले जाणार नाही.`,
          },
        };
      case 'SUBSCRIPTION_TRIAL_EXPIRY_APPROACHING':
        return {
          title: {
            en: `Free trial ends in ${days} day(s)`,
            hi: `निःशुल्क परीक्षण ${days} दिन में समाप्त होगा`,
            mr: `मोफत चाचणी ${days} दिवसांत संपेल`,
          },
          body: {
            en: `Your ${plan} free trial ends on ${dateStr}. Choose a plan before expiry to keep paid features; your data will remain safe.`,
            hi: `आपका ${plan} परीक्षण ${dateStr} को समाप्त होगा। सुविधाएँ जारी रखने के लिए प्लान चुनें; आपका डेटा सुरक्षित रहेगा।`,
            mr: `तुमची ${plan} चाचणी ${dateStr} रोजी संपेल. सुविधा सुरू ठेवण्यासाठी प्लॅन निवडा; तुमचा डेटा सुरक्षित राहील.`,
          },
        };
      case 'SUBSCRIPTION_TRIAL_EXPIRED':
        return {
          title: {
            en: `Free trial ended for ${plan}`,
            hi: `${plan} का निःशुल्क परीक्षण समाप्त हुआ`,
            mr: `${plan} ची मोफत चाचणी संपली`,
          },
          body: {
            en: `Your trial has ended with no automatic charge. Your farm and business records remain preserved. Select Free or a paid plan anytime.`,
            hi: `आपका परीक्षण बिना किसी स्वचालित शुल्क के समाप्त हुआ। आपके सभी रिकॉर्ड सुरक्षित हैं। आप कभी भी फ्री या पेड प्लान चुन सकते हैं।`,
            mr: `कोणत्याही आपोआप शुल्काशिवाय तुमची चाचणी संपली आहे. तुमच्या सर्व नोंदी सुरक्षित आहेत. तुम्ही कधीही फ्री किंवा पेड प्लॅन निवडू शकता.`,
          },
        };
      case 'SUBSCRIPTION_ACTIVATED':
        return {
          title: {
            en: `${plan} subscription activated`,
            hi: `${plan} सदस्यता सक्रिय हो गई`,
            mr: `${plan} सदस्यता सक्रिय झाली`,
          },
          body: {
            en: `Your workspace is now active on ${plan}.`,
            hi: `आपका कार्यक्षेत्र अब ${plan} पर सक्रिय है।`,
            mr: `तुमचे कार्यक्षेत्र आता ${plan} वर सक्रिय आहे.`,
          },
        };
      case 'SUBSCRIPTION_PAYMENT_PENDING':
        return {
          title: {
            en: `Subscription payment pending (${amt})`,
            hi: `सदस्यता भुगतान लंबित (${amt})`,
            mr: `सदस्यता पेमेंट प्रलंबित (${amt})`,
          },
          body: {
            en: `Payment of ${amt} for ${plan} is awaiting provider confirmation.`,
            hi: `${plan} के लिए ${amt} का भुगतान प्रदाता पुष्टि की प्रतीक्षा में है।`,
            mr: `${plan} साठी ${amt} चे पेमेंट पुष्टीकरणाच्या प्रतीक्षेत आहे.`,
          },
        };
      case 'SUBSCRIPTION_PAYMENT_SUCCESSFUL':
        return {
          title: {
            en: `Subscription payment confirmed (${amt})`,
            hi: `सदस्यता भुगतान सफल (${amt})`,
            mr: `सदस्यता पेमेंट यशस्वी (${amt})`,
          },
          body: {
            en: `Your payment of ${amt} for ${plan} has been confirmed.`,
            hi: `${plan} के लिए ${amt} का आपका भुगतान सत्यापित हो गया है।`,
            mr: `${plan} साठी तुमचे ${amt} चे पेमेंट निश्चित झाले आहे.`,
          },
        };
      case 'SUBSCRIPTION_PAYMENT_FAILED':
        return {
          title: {
            en: `Subscription payment failed (${amt})`,
            hi: `सदस्यता भुगतान असफल (${amt})`,
            mr: `सदस्यता पेमेंट अयशस्वी (${amt})`,
          },
          body: {
            en: `Payment of ${amt} for ${plan} could not be confirmed. Your data remains safe; retry payment to avoid interruption.`,
            hi: `${plan} के लिए ${amt} का भुगतान सफल नहीं हो सका। आपका डेटा सुरक्षित है; कृपया पुनः प्रयास करें।`,
            mr: `${plan} साठी ${amt} चे पेमेंट पूर्ण होऊ शकले नाही. तुमचा डेटा सुरक्षित आहे; कृपया पुन्हा प्रयत्न करा.`,
          },
        };
      case 'SUBSCRIPTION_RENEWAL_APPROACHING':
        return {
          title: {
            en: `Subscription renewal approaching`,
            hi: `सदस्यता नवीनीकरण निकट है`,
            mr: `सदस्यता नूतनीकरण जवळ आले आहे`,
          },
          body: {
            en: `Your ${plan} subscription renews on ${dateStr}.`,
            hi: `आपकी ${plan} सदस्यता ${dateStr} को नवीनीकृत होगी।`,
            mr: `तुमची ${plan} सदस्यता ${dateStr} रोजी नूतनीकरण होईल.`,
          },
        };
      case 'SUBSCRIPTION_RENEWAL_COMPLETED':
        return {
          title: {
            en: `Subscription renewed (${plan})`,
            hi: `सदस्यता नवीनीकृत हुई (${plan})`,
            mr: `सदस्यता नूतनीकरण पूर्ण (${plan})`,
          },
          body: {
            en: `Your ${plan} subscription has been renewed through ${dateStr}.`,
            hi: `आपकी ${plan} सदस्यता ${dateStr} तक नवीनीकृत हो गई है।`,
            mr: `तुमची ${plan} सदस्यता ${dateStr} पर्यंत नूतनीकरण झाली आहे.`,
          },
        };
      case 'SUBSCRIPTION_CANCELLED':
        return {
          title: {
            en: `Subscription cancellation scheduled`,
            hi: `सदस्यता रद्दीकरण दर्ज किया गया`,
            mr: `सदस्यता रद्द करण्याची नोंद झाली`,
          },
          body: {
            en: `Your ${plan} subscription cancellation takes effect on ${dateStr}. All your farm and business records remain preserved.`,
            hi: `आपकी ${plan} सदस्यता ${dateStr} से रद्द होगी। आपके सभी रिकॉर्ड सुरक्षित रहेंगे।`,
            mr: `तुमची ${plan} सदस्यता ${dateStr} पासून रद्द होईल. तुमच्या सर्व नोंदी सुरक्षित राहतील.`,
          },
        };
      case 'SUBSCRIPTION_SUSPENDED':
        return {
          title: {
            en: `Subscription suspended`,
            hi: `सदस्यता निलंबित`,
            mr: `सदस्यता निलंबित`,
          },
          body: {
            en: `Your ${plan} subscription has been suspended (${vars.reason ?? 'administrative action'}). Existing data is preserved.`,
            hi: `आपकी ${plan} सदस्यता निलंबित कर दी गई है (${vars.reason ?? 'प्रशासनिक कार्रवाई'})। मौजूदा डेटा सुरक्षित है।`,
            mr: `तुमची ${plan} सदस्यता निलंबित करण्यात आली आहे (${vars.reason ?? 'प्रशासकीय कारवाई'}). जुना डेटा सुरक्षित आहे.`,
          },
        };
      case 'SUBSCRIPTION_PLAN_CHANGED':
      default:
        return {
          title: {
            en: `Subscription plan updated to ${plan}`,
            hi: `सदस्यता प्लान ${plan} में अपडेट हुआ`,
            mr: `सदस्यता प्लॅन ${plan} वर अद्ययावत झाला`,
          },
          body: {
            en: `Your workspace plan has been updated to ${plan}. All existing records are preserved.`,
            hi: `आपका कार्यक्षेत्र प्लान ${plan} में अपडेट हो गया है। सभी मौजूदा रिकॉर्ड सुरक्षित हैं।`,
            mr: `तुमचा कार्यक्षेत्र प्लॅन ${plan} वर अद्ययावत झाला आहे. सर्व जुन्या नोंदी सुरक्षित आहेत.`,
          },
        };
    }
  }

  private async emitSubscriptionNotificationInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly userId: string;
      readonly subscriptionId: string;
      readonly type: InAppNotificationType;
      readonly dedupKey: string;
      readonly vars: {
        planName?: string;
        daysRemaining?: number;
        amountInr?: string;
        effectiveDate?: string;
        reason?: string;
      };
    }
  ): Promise<boolean> {
    const { title, body } = this.buildNotificationTemplates(
      params.type,
      params.vars
    );
    try {
      const res = await tx.query<{ inserted: boolean }>(
        `SELECT public.app_gc17_insert_idempotent_notification(
           $1::UUID, $2::UUID, $3::UUID, 'FARMER', $4, 'SUBSCRIPTION', $5::UUID,
           $6, $7, $8::JSONB, $9::JSONB, $10, $11
         ) AS inserted`,
        [
          generateUuidV7(),
          params.tenantId,
          params.userId,
          params.type,
          params.subscriptionId,
          `gc17.${params.type.toLowerCase()}.title`,
          `gc17.${params.type.toLowerCase()}.body`,
          JSON.stringify(title),
          JSON.stringify(body),
          body.en.slice(0, 250),
          params.dedupKey,
        ]
      );
      return Boolean(res.rows[0]?.inserted);
    } catch {
      return false;
    }
  }

  private async recordSubscriptionEventInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly subscriptionId: string;
      readonly eventType: string;
      readonly previousStatus: string | null;
      readonly newStatus: string | null;
      readonly actorUserId: string | null;
      readonly actorRole: string;
      readonly metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    await tx.query(
      `INSERT INTO public.subscription_events (
         id, tenant_id, subscription_id, event_type,
         previous_status, new_status, actor_user_id, actor_role, event_metadata
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4, $5, $6, $7::UUID, $8, $9::JSONB
       )`,
      [
        generateUuidV7(),
        params.tenantId,
        params.subscriptionId,
        params.eventType,
        params.previousStatus,
        params.newStatus,
        params.actorUserId,
        params.actorRole,
        JSON.stringify(sanitizeProviderMetadata(params.metadata ?? {})),
      ]
    );
  }

  private async syncSubscriptionEntitlementsInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly subscriptionId: string;
      readonly planCode: string;
      readonly features: Record<string, boolean>;
      readonly limits: Record<string, number>;
      readonly source: 'PLAN_VERSION' | 'COMPLIMENTARY';
      readonly effectiveUntil: string | null;
    }
  ): Promise<void> {
    // Revoke previous PLAN_VERSION / COMPLIMENTARY rows for this subscription while keeping ADMIN_OVERRIDE rows intact
    await tx.query(
      `UPDATE public.subscription_entitlements
       SET status = 'REVOKED'
       WHERE tenant_id = $1::UUID
         AND subscription_id = $2::UUID
         AND source IN ('PLAN_VERSION', 'COMPLIMENTARY')
         AND status = 'ACTIVE'`,
      [params.tenantId, params.subscriptionId]
    );

    for (const [featureCode, enabled] of Object.entries(params.features)) {
      await tx.query(
        `INSERT INTO public.subscription_entitlements (
           id, tenant_id, subscription_id, feature_code,
           entitlement_value, source, effective_from, effective_until, status
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4,
           $5::JSONB, $6, clock_timestamp(), $7::TIMESTAMPTZ, 'ACTIVE'
         )`,
        [
          generateUuidV7(),
          params.tenantId,
          params.subscriptionId,
          featureCode,
          JSON.stringify({ enabled: Boolean(enabled) }),
          params.source,
          params.effectiveUntil,
        ]
      );
    }

    for (const [limitCode, limitVal] of Object.entries(params.limits)) {
      await tx.query(
        `INSERT INTO public.subscription_entitlements (
           id, tenant_id, subscription_id, feature_code,
           entitlement_value, source, effective_from, effective_until, status
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4,
           $5::JSONB, $6, clock_timestamp(), $7::TIMESTAMPTZ, 'ACTIVE'
         )`,
        [
          generateUuidV7(),
          params.tenantId,
          params.subscriptionId,
          limitCode,
          JSON.stringify({ limit: Math.max(0, Math.trunc(limitVal)) }),
          params.source,
          params.effectiveUntil,
        ]
      );
    }

    // Keep legacy public.tenant_entitlements summary synchronized for existing callers (only non-zero positive bounds)
    const maxFarms = Math.max(1, this.toInt(params.limits.max_farms, 2));
    const maxPlots = Math.max(1, this.toInt(params.limits.max_plots, 10));
    const maxActiveUsers = Math.max(
      1,
      this.toInt(params.limits.max_worker_accounts, 3) + 1
    );
    await tx.query(
      `UPDATE public.tenant_entitlements
       SET plan_code = $2,
           max_farms = $3,
           max_plots = $4,
           max_active_users = $5,
           organic_cert_enabled = $6,
           standalone_estate_enabled = $7,
           updated_at = clock_timestamp()
       WHERE tenant_id = $1::UUID`,
      [
        params.tenantId,
        params.planCode.slice(0, 32),
        maxFarms,
        maxPlots,
        maxActiveUsers,
        Boolean(params.features.organic_certification_tracking),
        params.planCode === 'ESTATE_ENTERPRISE',
      ]
    );
  }

  private mapPlanVersionRow(row: Record<string, unknown>): SubscriptionPlanVersionDto {
    const rawTax = (row.tax_configuration ?? {}) as Record<string, unknown>;
    return {
      id: String(row.id),
      planId: String(row.plan_id),
      versionNumber: this.toInt(row.version_number, 1),
      effectiveFrom: this.toIso(row.effective_from),
      effectiveUntil: this.toIsoOrNull(row.effective_until),
      currency: 'INR',
      billingFrequency: String(row.billing_frequency) as SubscriptionBillingFrequency,
      amountPaise: this.toInt(row.amount_paise, 0),
      annualDiscountPct: this.toNum(row.annual_discount_pct, 0),
      taxConfiguration: {
        taxEnabled: Boolean(rawTax.taxEnabled),
        taxType: rawTax.taxType === 'NONE' ? 'NONE' : 'GST',
        taxRateBps: this.toInt(rawTax.taxRateBps, 0),
        taxInclusive: Boolean(rawTax.taxInclusive),
        sacCode: typeof rawTax.sacCode === 'string' ? rawTax.sacCode : null,
        gstinRequired: Boolean(rawTax.gstinRequired),
        cgstBps:
          typeof rawTax.cgstBps === 'number' ? rawTax.cgstBps : undefined,
        sgstBps:
          typeof rawTax.sgstBps === 'number' ? rawTax.sgstBps : undefined,
        igstBps:
          typeof rawTax.igstBps === 'number' ? rawTax.igstBps : undefined,
      },
      featureConfiguration:
        (row.feature_configuration as Record<string, boolean>) ?? {},
      usageLimitConfiguration:
        (row.usage_limit_configuration as Record<string, number>) ?? {},
      graceRestrictedFeatures: Array.isArray(row.grace_restricted_features)
        ? (row.grace_restricted_features as string[])
        : [],
      publishedStatus: String(row.published_status) as SubscriptionPlanStatus,
      publishedAt: this.toIsoOrNull(row.published_at),
      createdAt: this.toIso(row.created_at),
    };
  }

  private async loadPlansInTx(
    tx: TenantTransactionClient,
    options: { includeDraftAndArchived: boolean; category?: string }
  ): Promise<readonly SubscriptionPlanDto[]> {
    const plansRes = await tx.query<Record<string, unknown>>(
      options.includeDraftAndArchived
        ? `SELECT * FROM public.subscription_plans
           WHERE ($1::VARCHAR IS NULL OR customer_category = $1)
           ORDER BY display_order ASC, plan_code ASC`
        : `SELECT * FROM public.subscription_plans
           WHERE status = 'PUBLISHED'
             AND ($1::VARCHAR IS NULL OR customer_category = $1)
           ORDER BY display_order ASC, plan_code ASC`,
      [options.category?.trim() || null]
    );

    if (plansRes.rows.length === 0) return [];
    const planIds = plansRes.rows.map((p) => String(p.id));

    const versionsRes = await tx.query<Record<string, unknown>>(
      options.includeDraftAndArchived
        ? `SELECT * FROM public.subscription_plan_versions
           WHERE plan_id = ANY($1::UUID[])
           ORDER BY billing_frequency ASC, version_number DESC`
        : `SELECT * FROM public.subscription_plan_versions
           WHERE plan_id = ANY($1::UUID[])
             AND published_status = 'PUBLISHED'
           ORDER BY billing_frequency ASC, version_number DESC`,
      [planIds]
    );

    const byPlan = new Map<string, SubscriptionPlanVersionDto[]>();
    for (const vRow of versionsRes.rows) {
      const pid = String(vRow.plan_id);
      const list = byPlan.get(pid) ?? [];
      list.push(this.mapPlanVersionRow(vRow));
      byPlan.set(pid, list);
    }

    return plansRes.rows.map((p) => ({
      id: String(p.id),
      planCode: String(p.plan_code),
      planName: String(p.plan_name),
      localizedNames: normalizeMultilingual(
        p.localized_names_json,
        String(p.plan_name)
      ),
      customerCategory: String(p.customer_category) as SubscriptionCustomerCategory,
      description: String(p.description),
      localizedDescriptions: normalizeMultilingual(
        p.localized_descriptions_json,
        String(p.description)
      ),
      status: String(p.status) as SubscriptionPlanStatus,
      displayOrder: this.toInt(p.display_order, 100),
      trialDays: this.toInt(p.trial_days, 0),
      trialEligible: Boolean(p.trial_eligible),
      isFreePlan: Boolean(p.is_free_plan),
      gracePeriodDays: this.toInt(p.grace_period_days, 7),
      versions: byPlan.get(String(p.id)) ?? [],
      createdAt: this.toIso(p.created_at),
      updatedAt: this.toIso(p.updated_at),
    }));
  }

  private mapTenantSubscriptionRow(row: Record<string, unknown>): TenantSubscriptionDto {
    const trialEndsAt = this.toIsoOrNull(row.trial_ends_at);
    let trialDaysRemaining: number | null = null;
    if (String(row.subscription_status) === 'TRIAL' && trialEndsAt) {
      const diffMs = new Date(trialEndsAt).getTime() - Date.now();
      trialDaysRemaining = Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
    }
    const rawTax = (row.tax_configuration ?? {}) as Record<string, unknown>;
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      planId: String(row.plan_id),
      planCode: String(row.plan_code),
      planName: String(row.plan_name),
      localizedPlanNames: normalizeMultilingual(
        row.localized_names_json,
        String(row.plan_name)
      ),
      customerCategory: String(row.customer_category) as SubscriptionCustomerCategory,
      planVersionId: String(row.plan_version_id),
      versionNumber: this.toInt(row.version_number, 1),
      subscriptionStatus: String(row.subscription_status) as SubscriptionStatus,
      billingFrequency: String(row.billing_frequency) as SubscriptionBillingFrequency,
      contractedAmountPaise: this.toInt(row.contracted_amount_paise, 0),
      contractedCurrency: 'INR',
      isFreePlan: Boolean(row.is_free_plan),
      isComplimentary: Boolean(row.is_complimentary),
      complimentaryReason:
        typeof row.complimentary_reason === 'string'
          ? row.complimentary_reason
          : null,
      trialStartedAt: this.toIsoOrNull(row.trial_started_at),
      trialEndsAt,
      trialDaysRemaining,
      currentPeriodStart: this.toIso(row.current_period_start),
      currentPeriodEnd: this.toIsoOrNull(row.current_period_end),
      nextBillingAt: this.toIsoOrNull(row.next_billing_at),
      gracePeriodEndsAt: this.toIsoOrNull(row.grace_period_ends_at),
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      cancelledAt: this.toIsoOrNull(row.cancelled_at),
      cancellationEffectiveAt: this.toIsoOrNull(row.cancellation_effective_at),
      cancellationReason:
        typeof row.cancellation_reason === 'string'
          ? row.cancellation_reason
          : null,
      suspendedAt: this.toIsoOrNull(row.suspended_at),
      suspensionReason:
        typeof row.suspension_reason === 'string' ? row.suspension_reason : null,
      featureConfiguration:
        (row.feature_configuration as Record<string, boolean>) ?? {},
      usageLimitConfiguration:
        (row.usage_limit_configuration as Record<string, number>) ?? {},
      taxConfiguration: {
        taxEnabled: Boolean(rawTax.taxEnabled),
        taxType: rawTax.taxType === 'NONE' ? 'NONE' : 'GST',
        taxRateBps: this.toInt(rawTax.taxRateBps, 0),
        taxInclusive: Boolean(rawTax.taxInclusive),
        sacCode: typeof rawTax.sacCode === 'string' ? rawTax.sacCode : null,
        gstinRequired: Boolean(rawTax.gstinRequired),
      },
      sandboxModeEnforced: !isPaymentLiveModeEnabled(process.env),
      createdAt: this.toIso(row.created_at),
      updatedAt: this.toIso(row.updated_at),
    };
  }

  private mapInvoiceRow(row: Record<string, unknown>): SubscriptionInvoiceDto {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      subscriptionId: String(row.subscription_id),
      planVersionId: String(row.plan_version_id),
      invoiceNumber: String(row.invoice_number),
      invoiceStatus: String(row.invoice_status) as SubscriptionInvoiceStatus,
      billingFrequency: String(row.billing_frequency) as SubscriptionBillingFrequency,
      subtotalPaise: this.toInt(row.subtotal_paise, 0),
      discountPaise: this.toInt(row.discount_paise, 0),
      creditAdjustmentPaise: this.toInt(row.credit_adjustment_paise, 0),
      taxableAmountPaise: this.toInt(row.taxable_amount_paise, 0),
      taxPaise: this.toInt(row.tax_paise, 0),
      taxBreakdown: (row.tax_breakdown_json as Record<string, unknown>) ?? {},
      totalPaise: this.toInt(row.total_paise, 0),
      currency: 'INR',
      billingPeriodStart: this.toIso(row.billing_period_start),
      billingPeriodEnd: this.toIso(row.billing_period_end),
      dueDate: this.toIso(row.due_date),
      paidAt: this.toIsoOrNull(row.paid_at),
      isSandboxInvoice: Boolean(row.is_sandbox_invoice),
      promotionCode:
        typeof row.promotion_code === 'string' ? row.promotion_code : null,
      notes: typeof row.notes === 'string' ? row.notes : null,
      createdAt: this.toIso(row.created_at),
    };
  }

  private mapPaymentRow(row: Record<string, unknown>): SubscriptionPaymentDto {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      subscriptionId: String(row.subscription_id),
      invoiceId: String(row.invoice_id),
      paymentProvider: String(row.payment_provider),
      executionMode: String(row.execution_mode) as
        | 'SANDBOX_MOCK'
        | 'MANUAL_ADMIN'
        | 'LIVE_GATEWAY',
      paymentMethod: String(row.payment_method),
      providerOrderId:
        typeof row.provider_order_id === 'string' ? row.provider_order_id : null,
      providerReference:
        typeof row.provider_reference === 'string'
          ? row.provider_reference
          : null,
      amountPaise: this.toInt(row.amount_paise, 0),
      currency: 'INR',
      paymentStatus: String(row.payment_status) as SubscriptionPaymentStatus,
      idempotencyKey: String(row.idempotency_key),
      receiptNumber:
        typeof row.receipt_number === 'string' ? row.receipt_number : null,
      failureCode:
        typeof row.failure_code === 'string' ? row.failure_code : null,
      failureReason:
        typeof row.failure_reason === 'string' ? row.failure_reason : null,
      isSandboxPayment: Boolean(row.is_sandbox_payment),
      paymentConfirmedAt: this.toIsoOrNull(row.payment_confirmed_at),
      createdAt: this.toIso(row.created_at),
    };
  }

  private mapEventRow(row: Record<string, unknown>): SubscriptionEventDto {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      subscriptionId: String(row.subscription_id),
      eventType: String(row.event_type),
      previousStatus:
        typeof row.previous_status === 'string' ? row.previous_status : null,
      newStatus: typeof row.new_status === 'string' ? row.new_status : null,
      actorUserId:
        typeof row.actor_user_id === 'string' ? row.actor_user_id : null,
      actorRole: String(row.actor_role),
      eventMetadata: (row.event_metadata as Record<string, unknown>) ?? {},
      createdAt: this.toIso(row.created_at),
    };
  }

  private async fetchPrimarySubscriptionInTx(
    tx: TenantTransactionClient,
    tenantId: string
  ): Promise<TenantSubscriptionDto | null> {
    const res = await tx.query<Record<string, unknown>>(
      `SELECT
         ts.*,
         sp.plan_code,
         sp.plan_name,
         sp.localized_names_json,
         sp.customer_category,
         sp.is_free_plan,
         spv.version_number,
         spv.feature_configuration,
         spv.usage_limit_configuration,
         spv.tax_configuration
       FROM public.tenant_subscriptions ts
       INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
       INNER JOIN public.subscription_plan_versions spv ON spv.id = ts.plan_version_id
       WHERE ts.tenant_id = $1::UUID
         AND ts.is_primary = TRUE
       ORDER BY
         CASE WHEN ts.subscription_status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD', 'PAYMENT_PENDING', 'SUSPENDED') THEN 0 ELSE 1 END,
         ts.updated_at DESC
       LIMIT 1`,
      [tenantId]
    );
    if (!res.rows[0]) return null;
    return this.mapTenantSubscriptionRow(res.rows[0]);
  }

  private async retirePreviousPrimarySubscriptionsInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    keepSubscriptionId?: string
  ): Promise<void> {
    await tx.query(
      `UPDATE public.tenant_subscriptions
       SET is_primary = FALSE,
           subscription_status = CASE
             WHEN subscription_status IN ('TRIAL', 'ACTIVE', 'PAYMENT_PENDING', 'GRACE_PERIOD') THEN 'CANCELLED'
             ELSE subscription_status
           END,
           cancelled_at = COALESCE(cancelled_at, clock_timestamp()),
           cancellation_effective_at = COALESCE(cancellation_effective_at, clock_timestamp()),
           updated_at = clock_timestamp()
       WHERE tenant_id = $1::UUID
         AND is_primary = TRUE
         AND ($2::UUID IS NULL OR id <> $2::UUID)`,
      [tenantId, keepSubscriptionId ?? null]
    );
  }

  private async resolveLatestPublishedVersionInTx(
    tx: TenantTransactionClient,
    planCode: string,
    billingFrequency: SubscriptionBillingFrequency
  ): Promise<{
    readonly plan: Record<string, unknown>;
    readonly version: SubscriptionPlanVersionDto;
  }> {
    const planRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_plans
       WHERE plan_code = $1
       LIMIT 1`,
      [planCode.trim().toUpperCase()]
    );
    const plan = planRes.rows[0];
    if (!plan) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SUBSCRIPTION_PLAN_NOT_FOUND',
        title: 'Subscription Plan Not Found',
        farmerFriendlyDetail: `Subscription plan "${planCode}" was not found.`,
      });
    }
    if (String(plan.status) !== 'PUBLISHED') {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_SUBSCRIPTION_PLAN_NOT_PUBLISHED',
        title: 'Plan Not Available Yet',
        farmerFriendlyDetail: `Plan "${String(plan.plan_name)}" is currently in ${String(plan.status)} status and cannot be subscribed to until published by a platform administrator.`,
      });
    }

    const freq = Boolean(plan.is_free_plan) ? 'FREE' : billingFrequency;
    const verRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_plan_versions
       WHERE plan_id = $1::UUID
         AND billing_frequency = $2
         AND published_status = 'PUBLISHED'
       ORDER BY version_number DESC
       LIMIT 1`,
      [plan.id, freq]
    );
    if (!verRes.rows[0]) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_PLAN_VERSION_NOT_PUBLISHED',
        title: 'Billing Frequency Unavailable',
        farmerFriendlyDetail: `No published ${freq} version exists yet for plan "${String(plan.plan_name)}".`,
      });
    }

    return { plan, version: this.mapPlanVersionRow(verRes.rows[0]) };
  }

  // ============================================================================
  // 1. CUSTOMER ENDPOINTS — PLANS, CURRENT SUBSCRIPTION, FREE REGISTRATION
  // ============================================================================

  public async listPublishedPlans(
    actor: RequestActorContext | null,
    category?: string
  ): Promise<{
    readonly plans: readonly SubscriptionPlanDto[];
    readonly sandboxModeEnforced: boolean;
    readonly currency: 'INR';
  }> {
    if (actor) {
      return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
        await this.verifyTenantActorInTx(tx, actor, false);
        const plans = await this.loadPlansInTx(tx, {
          includeDraftAndArchived: false,
          category,
        });
        return {
          plans,
          sandboxModeEnforced: !isPaymentLiveModeEnabled(process.env),
          currency: 'INR',
        };
      });
    }

    const plans = await this.loadPlansInTx(
      this.db as unknown as TenantTransactionClient,
      {
        includeDraftAndArchived: false,
        category,
      }
    );
    return {
      plans,
      sandboxModeEnforced: !isPaymentLiveModeEnabled(process.env),
      currency: 'INR',
    };
  }

  public async getCurrentSubscription(
    actor: RequestActorContext
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly autoProvisionedFreePlan: boolean;
    readonly trialHistory: readonly {
      readonly planId: string;
      readonly planCode: string;
      readonly trialStartedAt: string;
      readonly trialEndsAt: string;
      readonly trialStatus: string;
      readonly isAdminException: boolean;
    }[];
  }> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyTenantActorInTx(tx, actor, false);
      let sub = await this.fetchPrimarySubscriptionInTx(tx, actor.tenantId);
      let autoProvisioned = false;

      if (!sub) {
        // Enroll tenant on FARMER_FREE automatically on first visit with zero payment method required
        sub = await this.enrollFreePlanInTx(tx, actor, 'INITIAL_FREE_ENROLLMENT');
        autoProvisioned = true;
      }

      const histRes = await tx.query<{
        plan_id: string;
        plan_code: string;
        trial_started_at: Date | string;
        trial_ends_at: Date | string;
        trial_status: string;
        is_admin_exception: boolean;
      }>(
        `SELECT
           th.plan_id,
           sp.plan_code,
           th.trial_started_at,
           th.trial_ends_at,
           th.trial_status,
           th.is_admin_exception
         FROM public.subscription_trial_history th
         INNER JOIN public.subscription_plans sp ON sp.id = th.plan_id
         WHERE th.tenant_id = $1::UUID
         ORDER BY th.trial_started_at DESC`,
        [actor.tenantId]
      );

      return {
        subscription: sub,
        autoProvisionedFreePlan: autoProvisioned,
        trialHistory: histRes.rows.map((r) => ({
          planId: r.plan_id,
          planCode: r.plan_code,
          trialStartedAt: this.toIso(r.trial_started_at),
          trialEndsAt: this.toIso(r.trial_ends_at),
          trialStatus: r.trial_status,
          isAdminException: Boolean(r.is_admin_exception),
        })),
      };
    });
  }

  private async enrollFreePlanInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    eventType: string
  ): Promise<TenantSubscriptionDto> {
    const { plan, version } = await this.resolveLatestPublishedVersionInTx(
      tx,
      'FARMER_FREE',
      'FREE'
    );
    await this.retirePreviousPrimarySubscriptionsInTx(tx, actor.tenantId);

    const subId = generateUuidV7();
    await tx.query(
      `INSERT INTO public.tenant_subscriptions (
         id, tenant_id, plan_id, plan_version_id,
         subscription_status, billing_frequency,
         contracted_amount_paise, contracted_currency,
         current_period_start, is_primary
       ) VALUES (
         $1::UUID, $2::UUID, $3::UUID, $4::UUID,
         'ACTIVE', 'FREE', 0, 'INR', clock_timestamp(), TRUE
       )`,
      [subId, actor.tenantId, plan.id, version.id]
    );

    await this.syncSubscriptionEntitlementsInTx(tx, {
      tenantId: actor.tenantId,
      subscriptionId: subId,
      planCode: String(plan.plan_code),
      features: { ...version.featureConfiguration },
      limits: { ...version.usageLimitConfiguration },
      source: 'PLAN_VERSION',
      effectiveUntil: null,
    });

    await this.recordSubscriptionEventInTx(tx, {
      tenantId: actor.tenantId,
      subscriptionId: subId,
      eventType,
      previousStatus: null,
      newStatus: 'ACTIVE',
      actorUserId: actor.userId,
      actorRole: 'TENANT_USER',
      metadata: {
        planCode: String(plan.plan_code),
        planVersionId: version.id,
        paymentMethodRequired: false,
      },
    });

    const created = await this.fetchPrimarySubscriptionInTx(tx, actor.tenantId);
    if (!created) {
      throw new Error('Failed to load newly created free subscription.');
    }
    return created;
  }

  // ============================================================================
  // 2. 14-DAY FREE TRIAL (EXPLICIT CONSENT, NO PAYMENT METHOD, NO AUTO-DEBIT)
  // ============================================================================

  public async startFreeTrial(
    actor: RequestActorContext,
    dto: StartTrialRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly trialDurationDays: number;
    readonly autoDebitEnabled: false;
  }> {
    if (!dto?.explicitTrialConsentAccepted) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_TRIAL_EXPLICIT_CONSENT_REQUIRED',
        title: 'Trial Confirmation Required',
        farmerFriendlyDetail:
          'Please confirm that you want to start the free trial. No payment method is required and no automatic charge will occur when the trial ends.',
      });
    }

    const billingFrequency: 'MONTHLY' | 'ANNUAL' =
      dto.billingFrequency === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, true);
      const { plan, version } = await this.resolveLatestPublishedVersionInTx(
        tx,
        dto.planCode,
        billingFrequency
      );

      if (Boolean(plan.is_free_plan) || !Boolean(plan.trial_eligible)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLAN_NOT_TRIAL_ELIGIBLE',
          title: 'Trial Not Available for This Plan',
          farmerFriendlyDetail: `Plan "${String(plan.plan_name)}" does not require or offer a free trial.`,
        });
      }

      const trialDays = Math.max(1, this.toInt(plan.trial_days, 14));

      // Check existing trial history (blocks duplicate trial abuse unless admin granted an unused exception)
      const histRes = await tx.query<{
        id: string;
        trial_status: string;
        is_admin_exception: boolean;
        subscription_id: string | null;
      }>(
        `SELECT id, trial_status, is_admin_exception, subscription_id
         FROM public.subscription_trial_history
         WHERE tenant_id = $1::UUID AND plan_id = $2::UUID
         ORDER BY created_at DESC`,
        [actor.tenantId, plan.id]
      );

      const unusedException = histRes.rows.find(
        (r) => r.is_admin_exception && !r.subscription_id
      );
      const hasPriorStandardTrial = histRes.rows.some(
        (r) => !r.is_admin_exception
      );

      if (hasPriorStandardTrial && !unusedException) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_TRIAL_ALREADY_USED',
          title: 'Free Trial Already Used',
          farmerFriendlyDetail: `This workspace has already used its free trial for ${String(plan.plan_name)}. Choose a plan to subscribe, or contact platform support for assistance.`,
        });
      }

      const previousSub = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      await this.retirePreviousPrimarySubscriptionsInTx(tx, actor.tenantId);

      const now = new Date();
      const trialEndsAt = addDays(now, trialDays);
      const subId = generateUuidV7();

      await tx.query(
        `INSERT INTO public.tenant_subscriptions (
           id, tenant_id, plan_id, plan_version_id,
           subscription_status, billing_frequency,
           contracted_amount_paise, contracted_currency,
           trial_started_at, trial_ends_at,
           current_period_start, current_period_end,
           next_billing_at, is_primary
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           'TRIAL', $5, $6, 'INR',
           $7::TIMESTAMPTZ, $8::TIMESTAMPTZ,
           $7::TIMESTAMPTZ, $8::TIMESTAMPTZ,
           NULL, TRUE
         )`,
        [
          subId,
          actor.tenantId,
          plan.id,
          version.id,
          billingFrequency,
          version.amountPaise,
          now.toISOString(),
          trialEndsAt.toISOString(),
        ]
      );

      if (unusedException) {
        await tx.query(
          `UPDATE public.subscription_trial_history
           SET subscription_id = $2::UUID,
               trial_started_at = $3::TIMESTAMPTZ,
               trial_ends_at = $4::TIMESTAMPTZ,
               trial_status = 'ACTIVE',
               updated_at = clock_timestamp()
           WHERE id = $1::UUID`,
          [
            unusedException.id,
            subId,
            now.toISOString(),
            trialEndsAt.toISOString(),
          ]
        );
      } else {
        await tx.query(
          `INSERT INTO public.subscription_trial_history (
             id, tenant_id, plan_id, subscription_id,
             trial_started_at, trial_ends_at, trial_status, is_admin_exception
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID,
             $5::TIMESTAMPTZ, $6::TIMESTAMPTZ, 'ACTIVE', FALSE
           )`,
          [
            generateUuidV7(),
            actor.tenantId,
            plan.id,
            subId,
            now.toISOString(),
            trialEndsAt.toISOString(),
          ]
        );
      }

      await this.syncSubscriptionEntitlementsInTx(tx, {
        tenantId: actor.tenantId,
        subscriptionId: subId,
        planCode: String(plan.plan_code),
        features: { ...version.featureConfiguration },
        limits: { ...version.usageLimitConfiguration },
        source: 'PLAN_VERSION',
        effectiveUntil: trialEndsAt.toISOString(),
      });

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: actor.tenantId,
        subscriptionId: subId,
        eventType: 'TRIAL_STARTED',
        previousStatus: previousSub?.subscriptionStatus ?? null,
        newStatus: 'TRIAL',
        actorUserId: actorInfo.userId,
        actorRole: actorInfo.membershipRole,
        metadata: {
          planCode: String(plan.plan_code),
          planVersionId: version.id,
          trialDays,
          trialEndsAtIso: trialEndsAt.toISOString(),
          autoDebitEnabled: false,
          usedAdminException: Boolean(unusedException),
        },
      });

      await this.emitSubscriptionNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actorInfo.userId,
        subscriptionId: subId,
        type: 'SUBSCRIPTION_TRIAL_STARTED',
        dedupKey: `gc17:trial_started:${subId}`,
        vars: {
          planName: String(plan.plan_name),
          daysRemaining: trialDays,
          effectiveDate: trialEndsAt.toISOString().slice(0, 10),
        },
      });

      const sub = await this.fetchPrimarySubscriptionInTx(tx, actor.tenantId);
      if (!sub) throw new Error('Failed to load started trial subscription.');
      return {
        subscription: sub,
        trialDurationDays: trialDays,
        autoDebitEnabled: false,
      };
    });
  }

  /**
   * Processes expired trial(s) for a tenant cleanly WITHOUT creating any automatic
   * paid subscription, invoice, or payment debit. Preserves all tenant data.
   */
  public async processTrialExpiryForTenant(
    actor: RequestActorContext,
    referenceNowIso?: string
  ): Promise<{
    readonly expired: boolean;
    readonly subscription: TenantSubscriptionDto | null;
    readonly automaticDebitAttempted: false;
  }> {
    const now = referenceNowIso ? new Date(referenceNowIso) : new Date();
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, false);
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      if (
        !current ||
        current.subscriptionStatus !== 'TRIAL' ||
        !current.trialEndsAt ||
        new Date(current.trialEndsAt).getTime() > now.getTime()
      ) {
        return {
          expired: false,
          subscription: current,
          automaticDebitAttempted: false,
        };
      }

      await tx.query(
        `UPDATE public.tenant_subscriptions
         SET subscription_status = 'EXPIRED',
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, current.id]
      );

      await tx.query(
        `UPDATE public.subscription_trial_history
         SET trial_status = 'EXPIRED',
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND subscription_id = $2::UUID AND trial_status = 'ACTIVE'`,
        [actor.tenantId, current.id]
      );

      await tx.query(
        `UPDATE public.subscription_entitlements
         SET status = 'EXPIRED'
         WHERE tenant_id = $1::UUID AND subscription_id = $2::UUID AND status = 'ACTIVE'`,
        [actor.tenantId, current.id]
      );

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: actor.tenantId,
        subscriptionId: current.id,
        eventType: 'TRIAL_EXPIRED',
        previousStatus: 'TRIAL',
        newStatus: 'EXPIRED',
        actorUserId: actorInfo.userId,
        actorRole: 'SCHEDULER_OR_SYSTEM',
        metadata: {
          trialEndsAt: current.trialEndsAt,
          evaluatedAtIso: now.toISOString(),
          automaticDebitAttempted: false,
          dataDeleted: false,
        },
      });

      await this.emitSubscriptionNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actorInfo.userId,
        subscriptionId: current.id,
        type: 'SUBSCRIPTION_TRIAL_EXPIRED',
        dedupKey: `gc17:trial_expired:${current.id}`,
        vars: {
          planName: current.planName,
          effectiveDate: current.trialEndsAt.slice(0, 10),
        },
      });

      const updated = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      return {
        expired: true,
        subscription: updated,
        automaticDebitAttempted: false,
      };
    });
  }

  /**
   * External-scheduler-triggered idempotent reminder dispatcher (7d, 3d, 1d before trial expiry
   * or upcoming renewal). Never uses an in-process setInterval timer.
   */
  public async dispatchLifecycleRemindersForTenant(
    actor: RequestActorContext,
    referenceNowIso?: string
  ): Promise<{
    readonly notificationsDispatched: number;
    readonly milestoneDaysTriggered: readonly number[];
  }> {
    const now = referenceNowIso ? new Date(referenceNowIso) : new Date();
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, false);
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      if (!current) {
        return { notificationsDispatched: 0, milestoneDaysTriggered: [] };
      }

      let dispatched = 0;
      const triggered: number[] = [];

      if (current.subscriptionStatus === 'TRIAL' && current.trialEndsAt) {
        const diffDays = Math.ceil(
          (new Date(current.trialEndsAt).getTime() - now.getTime()) /
            (24 * 60 * 60 * 1000)
        );
        for (const milestone of [7, 3, 1]) {
          if (diffDays <= milestone && diffDays > 0) {
            const inserted = await this.emitSubscriptionNotificationInTx(tx, {
              tenantId: actor.tenantId,
              userId: actorInfo.userId,
              subscriptionId: current.id,
              type: 'SUBSCRIPTION_TRIAL_EXPIRY_APPROACHING',
              dedupKey: `gc17:trial_reminder:${current.id}:${milestone}d`,
              vars: {
                planName: current.planName,
                daysRemaining: diffDays,
                effectiveDate: current.trialEndsAt.slice(0, 10),
              },
            });
            if (inserted) {
              dispatched += 1;
              triggered.push(milestone);
            }
          }
        }
      } else if (
        current.subscriptionStatus === 'ACTIVE' &&
        current.nextBillingAt &&
        !current.cancelAtPeriodEnd
      ) {
        const diffDays = Math.ceil(
          (new Date(current.nextBillingAt).getTime() - now.getTime()) /
            (24 * 60 * 60 * 1000)
        );
        if (diffDays <= 7 && diffDays > 0) {
          const inserted = await this.emitSubscriptionNotificationInTx(tx, {
            tenantId: actor.tenantId,
            userId: actorInfo.userId,
            subscriptionId: current.id,
            type: 'SUBSCRIPTION_RENEWAL_APPROACHING',
            dedupKey: `gc17:renewal_reminder:${current.id}:${current.nextBillingAt.slice(0, 10)}`,
            vars: {
              planName: current.planName,
              daysRemaining: diffDays,
              effectiveDate: current.nextBillingAt.slice(0, 10),
            },
          });
          if (inserted) {
            dispatched += 1;
            triggered.push(diffDays);
          }
        }
      }

      return {
        notificationsDispatched: dispatched,
        milestoneDaysTriggered: triggered,
      };
    });
  }

  // ============================================================================
  // 3. CHECKOUT, INVOICES, SANDBOX PAYMENT CONFIRMATION & SIGNED WEBHOOKS
  // ============================================================================

  private async evaluatePromotionInTx(
    tx: TenantTransactionClient,
    promotionCode: string | undefined,
    planId: string,
    subtotalPaise: number,
    now: Date
  ): Promise<{
    readonly promotionId: string | null;
    readonly normalizedCode: string | null;
    readonly discountPaise: number;
  }> {
    const code = promotionCode?.trim().toUpperCase();
    if (!code) {
      return { promotionId: null, normalizedCode: null, discountPaise: 0 };
    }
    const promoRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_promotions
       WHERE promotion_code = $1
       LIMIT 1`,
      [code]
    );
    const promo = promoRes.rows[0];
    if (!promo || String(promo.status) !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PROMOTION_INVALID',
        title: 'Invalid Promotion Code',
        farmerFriendlyDetail: `Promotion code "${code}" is not valid or active.`,
      });
    }
    const startAt = new Date(String(promo.start_at));
    const endAt = promo.end_at ? new Date(String(promo.end_at)) : null;
    if (now < startAt || (endAt && now > endAt)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PROMOTION_EXPIRED',
        title: 'Promotion Expired',
        farmerFriendlyDetail: `Promotion code "${code}" is outside its valid dates.`,
      });
    }
    const applicable = Array.isArray(promo.applicable_plan_ids)
      ? (promo.applicable_plan_ids as string[])
      : [];
    if (applicable.length > 0 && !applicable.includes(planId)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PROMOTION_NOT_APPLICABLE',
        title: 'Promotion Not Applicable',
        farmerFriendlyDetail: `Promotion code "${code}" does not apply to the selected plan.`,
      });
    }

    const redeemedRes = await tx.query<{ ok: boolean }>(
      `SELECT public.app_gc17_increment_promotion_redemption($1::UUID) AS ok`,
      [promo.id]
    );
    if (!redeemedRes.rows[0]?.ok) {
      throwFarmerDomainError({
        status: HttpStatus.CONFLICT,
        errorCode: 'ERR_PROMOTION_LIMIT_REACHED',
        title: 'Promotion Limit Reached',
        farmerFriendlyDetail: `Promotion code "${code}" has reached its redemption limit.`,
      });
    }

    const discountValue = this.toInt(promo.discount_value, 0);
    const discountPaise =
      String(promo.discount_type) === 'PERCENTAGE'
        ? Math.min(
            subtotalPaise,
            Math.round((subtotalPaise * discountValue) / 100)
          )
        : Math.min(subtotalPaise, discountValue);

    return {
      promotionId: String(promo.id),
      normalizedCode: code,
      discountPaise,
    };
  }

  public async checkoutSubscription(
    actor: RequestActorContext,
    dto: SubscriptionCheckoutRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoice: SubscriptionInvoiceDto | null;
    readonly payment: SubscriptionPaymentDto | null;
    readonly checkoutPayload: Record<string, unknown> | null;
    readonly sandboxModeEnforced: boolean;
    readonly idempotentReplay: boolean;
  }> {
    const billingFrequency = dto.billingFrequency;
    if (!VALID_BILLING_FREQUENCIES.has(billingFrequency)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_BILLING_FREQUENCY',
        title: 'Invalid Billing Frequency',
        farmerFriendlyDetail: 'Billing frequency must be FREE, MONTHLY, or ANNUAL.',
      });
    }

    const gateStatus = getFinancialActivationGateStatus(process.env);
    if (
      gateStatus.paymentLiveModeEnabled &&
      (!gateStatus.paymentCredentialsConfigured ||
        !gateStatus.paymentWebhookSecretConfigured)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'ERR_LIVE_PAYMENT_CREDENTIALS_MISSING',
        title: 'Live Payment Gateway Not Ready',
        farmerFriendlyDetail:
          'Live payment mode cannot proceed without verified gateway credentials and webhook secret.',
      });
    }

    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `sub-chk-${actor.tenantId}-${dto.planCode}-${billingFrequency}-${generateUuidV7()}`;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, true);

      // Idempotent replay check on payment idempotencyKey
      const existingPayRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_payments
         WHERE tenant_id = $1::UUID AND idempotency_key = $2
         LIMIT 1`,
        [actor.tenantId, idempotencyKey]
      );
      if (existingPayRes.rows[0]) {
        const pay = this.mapPaymentRow(existingPayRes.rows[0]);
        const invRes = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.subscription_invoices
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, pay.invoiceId]
        );
        const sub = await this.fetchPrimarySubscriptionInTx(tx, actor.tenantId);
        return {
          subscription: sub!,
          invoice: invRes.rows[0] ? this.mapInvoiceRow(invRes.rows[0]) : null,
          payment: pay,
          checkoutPayload:
            (existingPayRes.rows[0].sanitized_provider_metadata as Record<
              string,
              unknown
            >) ?? null,
          sandboxModeEnforced: gateStatus.sandboxModeEnforced,
          idempotentReplay: true,
        };
      }

      const { plan, version } = await this.resolveLatestPublishedVersionInTx(
        tx,
        dto.planCode,
        billingFrequency
      );

      // Free plan activation requires zero payment method or invoice
      if (Boolean(plan.is_free_plan)) {
        const freeSub = await this.enrollFreePlanInTx(
          tx,
          actor,
          'FREE_PLAN_ACTIVATED'
        );
        return {
          subscription: freeSub,
          invoice: null,
          payment: null,
          checkoutPayload: null,
          sandboxModeEnforced: gateStatus.sandboxModeEnforced,
          idempotentReplay: false,
        };
      }

      if (version.amountPaise <= 0) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLAN_PRICING_NOT_CONFIGURED',
          title: 'Plan Pricing Pending Administrator Approval',
          farmerFriendlyDetail: `Pricing for ${String(plan.plan_name)} (${billingFrequency}) has not been configured by the platform administrator yet.`,
        });
      }

      const now = new Date();
      const periodEnd = addBillingPeriod(now, billingFrequency) ?? addDays(now, 30);
      const promo = await this.evaluatePromotionInTx(
        tx,
        dto.promotionCode,
        String(plan.id),
        version.amountPaise,
        now
      );

      const taxCalc = computeInvoiceTax(
        version.amountPaise,
        promo.discountPaise,
        0,
        version.taxConfiguration
      );

      const previousSub = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );

      // Create new subscription in PAYMENT_PENDING (never ACTIVE until payment is provider-confirmed!)
      await this.retirePreviousPrimarySubscriptionsInTx(tx, actor.tenantId);
      const subId = generateUuidV7();
      await tx.query(
        `INSERT INTO public.tenant_subscriptions (
           id, tenant_id, plan_id, plan_version_id,
           subscription_status, billing_frequency,
           contracted_amount_paise, contracted_currency,
           applied_promotion_id,
           current_period_start, current_period_end,
           next_billing_at, is_primary
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           'PAYMENT_PENDING', $5,
           $6, 'INR',
           $7::UUID,
           $8::TIMESTAMPTZ, $9::TIMESTAMPTZ,
           $9::TIMESTAMPTZ, TRUE
         )`,
        [
          subId,
          actor.tenantId,
          plan.id,
          version.id,
          billingFrequency,
          version.amountPaise,
          promo.promotionId,
          now.toISOString(),
          periodEnd.toISOString(),
        ]
      );

      const invoiceId = generateUuidV7();
      const invoiceNumber = `KRS-SUB-INV-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-${invoiceId.replace(/-/g, '').slice(-8).toUpperCase()}`;

      await tx.query(
        `INSERT INTO public.subscription_invoices (
           id, tenant_id, subscription_id, plan_version_id,
           invoice_number, invoice_status, billing_frequency,
           subtotal_paise, discount_paise, credit_adjustment_paise,
           taxable_amount_paise, tax_paise, tax_breakdown_json, total_paise,
           currency, billing_period_start, billing_period_end, due_date,
           idempotency_key, is_sandbox_invoice, promotion_code
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, 'OPEN', $6,
           $7, $8, 0,
           $9, $10, $11::JSONB, $12,
           'INR', $13::TIMESTAMPTZ, $14::TIMESTAMPTZ, $15::TIMESTAMPTZ,
           $16, $17, $18
         )`,
        [
          invoiceId,
          actor.tenantId,
          subId,
          version.id,
          invoiceNumber,
          billingFrequency,
          version.amountPaise,
          promo.discountPaise,
          taxCalc.taxableAmountPaise,
          taxCalc.taxPaise,
          JSON.stringify(taxCalc.taxBreakdown),
          taxCalc.totalPaise,
          now.toISOString(),
          periodEnd.toISOString(),
          addDays(now, 3).toISOString(),
          idempotencyKey,
          gateStatus.sandboxModeEnforced,
          promo.normalizedCode,
        ]
      );

      // Reuse existing GC-10/GC-12 SandboxMockPaymentProviderAdapter
      const paymentId = generateUuidV7();
      const paymentRef = `SUB-PAY-${paymentId.replace(/-/g, '').slice(-10).toUpperCase()}`;
      const adapter = this.paymentProviderRegistry.resolve('SANDBOX_MOCK');
      const intent = adapter.createPaymentIntent({
        paymentId,
        paymentReference: paymentRef,
        orderId: subId,
        orderReference: invoiceNumber,
        amountPaise: taxCalc.totalPaise,
        currencyCode: 'INR',
        paymentMethod:
          dto.paymentMethod === 'NETBANKING'
            ? 'NET_BANKING'
            : dto.paymentMethod === 'CARD' ||
                dto.paymentMethod === 'BANK_TRANSFER'
              ? dto.paymentMethod
              : 'UPI',
        customerDisplayName: actorInfo.displayName,
        expiresAtIso: addDays(now, 1).toISOString(),
      });

      const sanitizedMeta = sanitizeProviderMetadata({
        providerIntentId: intent.providerIntentId,
        providerOrderId: intent.providerOrderId,
        sandboxNotice: intent.sandboxNotice,
        checkoutFlow: intent.checkoutPayload.checkoutFlow,
        expiresAt: intent.checkoutPayload.expiresAt,
      });

      await tx.query(
        `INSERT INTO public.subscription_payments (
           id, tenant_id, subscription_id, invoice_id,
           payment_provider, execution_mode, payment_method,
           provider_order_id, provider_reference,
           amount_paise, currency, payment_status,
           idempotency_key, is_sandbox_payment, sanitized_provider_metadata
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, 'SANDBOX_MOCK', $6,
           $7, $8,
           $9, 'INR', 'PENDING',
           $10, $11, $12::JSONB
         )`,
        [
          paymentId,
          actor.tenantId,
          subId,
          invoiceId,
          intent.providerName,
          dto.paymentMethod ?? 'UPI',
          intent.providerOrderId,
          paymentRef,
          taxCalc.totalPaise,
          idempotencyKey,
          gateStatus.sandboxModeEnforced,
          JSON.stringify(sanitizedMeta),
        ]
      );

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: actor.tenantId,
        subscriptionId: subId,
        eventType: 'CHECKOUT_PAYMENT_INITIATED',
        previousStatus: previousSub?.subscriptionStatus ?? null,
        newStatus: 'PAYMENT_PENDING',
        actorUserId: actorInfo.userId,
        actorRole: actorInfo.membershipRole,
        metadata: {
          planCode: String(plan.plan_code),
          planVersionId: version.id,
          invoiceId,
          invoiceNumber,
          paymentId,
          totalPaise: taxCalc.totalPaise,
          isSandbox: gateStatus.sandboxModeEnforced,
        },
      });

      await this.emitSubscriptionNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actorInfo.userId,
        subscriptionId: subId,
        type: 'SUBSCRIPTION_PAYMENT_PENDING',
        dedupKey: `gc17:pay_pending:${paymentId}`,
        vars: {
          planName: String(plan.plan_name),
          amountInr: formatInr(taxCalc.totalPaise),
        },
      });

      const sub = await this.fetchPrimarySubscriptionInTx(tx, actor.tenantId);
      const invRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_invoices WHERE id = $1::UUID`,
        [invoiceId]
      );
      const payRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_payments WHERE id = $1::UUID`,
        [paymentId]
      );

      return {
        subscription: sub!,
        invoice: this.mapInvoiceRow(invRes.rows[0]),
        payment: this.mapPaymentRow(payRes.rows[0]),
        checkoutPayload: sanitizedMeta,
        sandboxModeEnforced: gateStatus.sandboxModeEnforced,
        idempotentReplay: false,
      };
    });
  }

  /**
   * Confirms or fails a SANDBOX subscription payment (blocked if live payment mode were enabled).
   * In production live mode, only signed webhooks confirm payments.
   */
  public async confirmOrFailSandboxPayment(
    actor: RequestActorContext,
    dto: ConfirmSandboxSubscriptionPaymentRequestDto
  ): Promise<{
    readonly payment: SubscriptionPaymentDto;
    readonly invoice: SubscriptionInvoiceDto;
    readonly subscription: TenantSubscriptionDto;
  }> {
    if (isPaymentLiveModeEnabled(process.env)) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_SANDBOX_CONFIRM_DISABLED_IN_LIVE_MODE',
        title: 'Sandbox Confirmation Disabled',
        farmerFriendlyDetail:
          'Direct sandbox confirmation is disabled when live payments are enabled; use signed provider webhooks.',
      });
    }

    const paymentId = this.assertUuid(dto.paymentId, 'payment');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, true);
      return this.applyPaymentOutcomeInTx(tx, {
        tenantId: actor.tenantId,
        paymentId,
        outcome: dto.simulateFailure ? 'FAILED' : 'CONFIRMED',
        providerReference: dto.providerReference?.trim() || null,
        failureCode: dto.simulateFailure ? 'SANDBOX_PAYMENT_DECLINED' : null,
        failureReason: dto.simulateFailure
          ? dto.failureReason?.trim() || 'Sandbox payment declined'
          : null,
        actorUserId: actorInfo.userId,
        actorRole: actorInfo.membershipRole,
        verificationSource: 'SANDBOX_ADAPTER_CONFIRMATION',
      });
    });
  }

  /**
   * Signed Subscription Payment Webhook Handler (GC-12 HMAC-SHA256 + atomic event dedup)
   */
  public async processSubscriptionPaymentWebhook(params: {
    readonly provider: string;
    readonly rawBody: Buffer;
    readonly parsedBody: Record<string, unknown>;
    readonly signatureHeader: string | undefined;
    readonly providerEventIdHeader: string | undefined;
  }): Promise<{
    readonly accepted: boolean;
    readonly duplicateIgnored: boolean;
    readonly eventId: string;
    readonly paymentStatus: string | null;
    readonly subscriptionStatus: string | null;
  }> {
    const provider = (params.provider || 'SANDBOX_MOCK').trim().toUpperCase();
    const secret = getPaymentWebhookSecret(process.env);
    const sigCheck = verifyHmacSha256Signature(
      params.rawBody,
      params.signatureHeader,
      secret
    );

    const payloadSha256 = createHash('sha256')
      .update(params.rawBody)
      .digest('hex');
    const providerEventId =
      params.providerEventIdHeader?.trim() ||
      (typeof params.parsedBody.eventId === 'string'
        ? params.parsedBody.eventId.trim()
        : '') ||
      `evt-${payloadSha256.slice(0, 24)}`;
    const eventType =
      typeof params.parsedBody.event === 'string'
        ? params.parsedBody.event.trim()
        : 'payment.captured';
    const providerReference =
      typeof params.parsedBody.providerReference === 'string'
        ? params.parsedBody.providerReference.trim()
        : null;
    const providerOrderId =
      typeof params.parsedBody.providerOrderId === 'string'
        ? params.parsedBody.providerOrderId.trim()
        : null;
    const explicitPaymentId =
      typeof params.parsedBody.paymentId === 'string' &&
      UUID_REGEX.test(params.parsedBody.paymentId.trim())
        ? params.parsedBody.paymentId.trim()
        : null;

    if (!sigCheck.verified) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_WEBHOOK_SIGNATURE_INVALID',
        title: 'Webhook Signature Verification Failed',
        farmerFriendlyDetail:
          sigCheck.reason ?? 'Invalid subscription payment webhook signature.',
      });
    }

    const sanitizedPayload = sanitizeProviderMetadata(params.parsedBody);
    const eventUuid = generateUuidV7();

    // Atomic event dedup + payment lookup via controlled SECURITY DEFINER function
    const lookupRes = await this.db.query<{
      is_duplicate: boolean;
      tenant_id: string | null;
      subscription_id: string | null;
      invoice_id: string | null;
      payment_id: string | null;
    }>(
      `SELECT is_duplicate, tenant_id, subscription_id, invoice_id, payment_id
       FROM public.app_gc17_webhook_record_and_lookup(
         $1::UUID, $2, $3, $4, TRUE, $5, $6::JSONB, $7, $8, $9::UUID
       )`,
      [
        eventUuid,
        provider,
        providerEventId,
        eventType,
        payloadSha256,
        JSON.stringify(sanitizedPayload),
        providerReference,
        providerOrderId,
        explicitPaymentId,
      ]
    );

    const row = lookupRes.rows[0];
    if (!row) {
      throw new Error('Failed to record webhook event.');
    }
    if (row.is_duplicate) {
      return {
        accepted: true,
        duplicateIgnored: true,
        eventId: providerEventId,
        paymentStatus: null,
        subscriptionStatus: null,
      };
    }

    if (!row.tenant_id || !row.payment_id) {
      return {
        accepted: true,
        duplicateIgnored: false,
        eventId: providerEventId,
        paymentStatus: 'UNMATCHED',
        subscriptionStatus: null,
      };
    }

    const isFailureEvent =
      eventType.toLowerCase().includes('fail') ||
      eventType.toLowerCase().includes('declin');

    const outcome = await this.db.withTenantTransaction(
      row.tenant_id,
      async (tx) => {
        const userRes = await tx.query<{ user_id: string | null }>(
          `SELECT public.app_gc17_lookup_tenant_primary_user($1::UUID) AS user_id`,
          [row.tenant_id]
        );
        return this.applyPaymentOutcomeInTx(tx, {
          tenantId: row.tenant_id!,
          paymentId: row.payment_id!,
          outcome: isFailureEvent ? 'FAILED' : 'CONFIRMED',
          providerReference,
          failureCode: isFailureEvent ? 'PROVIDER_WEBHOOK_PAYMENT_FAILED' : null,
          failureReason: isFailureEvent
            ? typeof params.parsedBody.failureReason === 'string'
              ? params.parsedBody.failureReason
              : 'Provider reported payment failure'
            : null,
          actorUserId: userRes.rows[0]?.user_id ?? null,
          actorRole: 'PAYMENT_WEBHOOK',
          verificationSource: `SIGNED_WEBHOOK:${provider}:${providerEventId}`,
        });
      }
    );

    return {
      accepted: true,
      duplicateIgnored: false,
      eventId: providerEventId,
      paymentStatus: outcome.payment.paymentStatus,
      subscriptionStatus: outcome.subscription.subscriptionStatus,
    };
  }

  private async applyPaymentOutcomeInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly paymentId: string;
      readonly outcome: 'CONFIRMED' | 'FAILED';
      readonly providerReference: string | null;
      readonly failureCode: string | null;
      readonly failureReason: string | null;
      readonly actorUserId: string | null;
      readonly actorRole: string;
      readonly verificationSource: string;
    }
  ): Promise<{
    readonly payment: SubscriptionPaymentDto;
    readonly invoice: SubscriptionInvoiceDto;
    readonly subscription: TenantSubscriptionDto;
  }> {
    const payRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_payments
       WHERE tenant_id = $1::UUID AND id = $2::UUID
       FOR UPDATE`,
      [params.tenantId, params.paymentId]
    );
    const payRow = payRes.rows[0];
    if (!payRow) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SUBSCRIPTION_PAYMENT_NOT_FOUND',
        title: 'Subscription Payment Not Found',
        farmerFriendlyDetail: 'The specified subscription payment was not found.',
      });
    }

    const invRes = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_invoices
       WHERE tenant_id = $1::UUID AND id = $2::UUID
       FOR UPDATE`,
      [params.tenantId, payRow.invoice_id]
    );
    const invRow = invRes.rows[0];

    const subRes = await tx.query<Record<string, unknown>>(
      `SELECT ts.*, sp.plan_code, sp.plan_name, sp.grace_period_days,
              spv.feature_configuration, spv.usage_limit_configuration
       FROM public.tenant_subscriptions ts
       INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
       INNER JOIN public.subscription_plan_versions spv ON spv.id = ts.plan_version_id
       WHERE ts.tenant_id = $1::UUID AND ts.id = $2::UUID
       FOR UPDATE OF ts`,
      [params.tenantId, payRow.subscription_id]
    );
    const subRow = subRes.rows[0];

    // Idempotent guard if payment already finalized as CONFIRMED
    if (String(payRow.payment_status) === 'CONFIRMED') {
      const existingSub = await this.fetchPrimarySubscriptionInTx(
        tx,
        params.tenantId
      );
      return {
        payment: this.mapPaymentRow(payRow),
        invoice: this.mapInvoiceRow(invRow),
        subscription: existingSub!,
      };
    }

    const prevSubStatus = String(subRow.subscription_status);
    const now = new Date();

    if (params.outcome === 'CONFIRMED') {
      const receiptNumber = `KRS-SUB-RCPT-${now.getUTCFullYear()}-${params.paymentId.replace(/-/g, '').slice(-8).toUpperCase()}`;
      const periodStart = new Date(String(invRow.billing_period_start));
      const periodEnd = new Date(String(invRow.billing_period_end));

      await tx.query(
        `UPDATE public.subscription_payments
         SET payment_status = 'CONFIRMED',
             provider_reference = COALESCE($3, provider_reference),
             receipt_number = COALESCE(receipt_number, $4),
             payment_confirmed_at = $5::TIMESTAMPTZ,
             failure_code = NULL,
             failure_reason = NULL,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [
          params.tenantId,
          params.paymentId,
          params.providerReference,
          receiptNumber,
          now.toISOString(),
        ]
      );

      await tx.query(
        `UPDATE public.subscription_invoices
         SET invoice_status = 'PAID',
             paid_at = $3::TIMESTAMPTZ,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [params.tenantId, payRow.invoice_id, now.toISOString()]
      );

      await tx.query(
        `UPDATE public.tenant_subscriptions
         SET subscription_status = 'ACTIVE',
             current_period_start = $3::TIMESTAMPTZ,
             current_period_end = $4::TIMESTAMPTZ,
             next_billing_at = $4::TIMESTAMPTZ,
             grace_period_ends_at = NULL,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [
          params.tenantId,
          payRow.subscription_id,
          periodStart.toISOString(),
          periodEnd.toISOString(),
        ]
      );

      // Mark any active trial for this plan as CONVERTED
      await tx.query(
        `UPDATE public.subscription_trial_history
         SET trial_status = 'CONVERTED',
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID
           AND plan_id = $2::UUID
           AND trial_status = 'ACTIVE'`,
        [params.tenantId, subRow.plan_id]
      );

      await this.syncSubscriptionEntitlementsInTx(tx, {
        tenantId: params.tenantId,
        subscriptionId: String(payRow.subscription_id),
        planCode: String(subRow.plan_code),
        features:
          (subRow.feature_configuration as Record<string, boolean>) ?? {},
        limits:
          (subRow.usage_limit_configuration as Record<string, number>) ?? {},
        source: 'PLAN_VERSION',
        effectiveUntil: periodEnd.toISOString(),
      });

      const isRenewal = prevSubStatus === 'ACTIVE' || prevSubStatus === 'GRACE_PERIOD';
      await this.recordSubscriptionEventInTx(tx, {
        tenantId: params.tenantId,
        subscriptionId: String(payRow.subscription_id),
        eventType: isRenewal ? 'RENEWAL_COMPLETED' : 'PAYMENT_CONFIRMED_AND_ACTIVATED',
        previousStatus: prevSubStatus,
        newStatus: 'ACTIVE',
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        metadata: {
          paymentId: params.paymentId,
          invoiceId: String(payRow.invoice_id),
          receiptNumber,
          amountPaise: this.toInt(payRow.amount_paise, 0),
          verificationSource: params.verificationSource,
        },
      });

      if (params.actorUserId) {
        await this.emitSubscriptionNotificationInTx(tx, {
          tenantId: params.tenantId,
          userId: params.actorUserId,
          subscriptionId: String(payRow.subscription_id),
          type: 'SUBSCRIPTION_PAYMENT_SUCCESSFUL',
          dedupKey: `gc17:pay_ok:${params.paymentId}`,
          vars: {
            planName: String(subRow.plan_name),
            amountInr: formatInr(this.toInt(payRow.amount_paise, 0)),
          },
        });
        await this.emitSubscriptionNotificationInTx(tx, {
          tenantId: params.tenantId,
          userId: params.actorUserId,
          subscriptionId: String(payRow.subscription_id),
          type: isRenewal
            ? 'SUBSCRIPTION_RENEWAL_COMPLETED'
            : 'SUBSCRIPTION_ACTIVATED',
          dedupKey: `gc17:sub_active:${params.paymentId}`,
          vars: {
            planName: String(subRow.plan_name),
            effectiveDate: periodEnd.toISOString().slice(0, 10),
          },
        });
      }
    } else {
      const graceDays = Math.max(1, this.toInt(subRow.grace_period_days, 7));
      const newSubStatus: SubscriptionStatus =
        prevSubStatus === 'ACTIVE' ? 'GRACE_PERIOD' : 'PAYMENT_PENDING';
      const graceEndsAt =
        newSubStatus === 'GRACE_PERIOD'
          ? addDays(now, graceDays).toISOString()
          : null;

      await tx.query(
        `UPDATE public.subscription_payments
         SET payment_status = 'FAILED',
             failure_code = $3,
             failure_reason = $4,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [
          params.tenantId,
          params.paymentId,
          params.failureCode ?? 'PAYMENT_FAILED',
          params.failureReason ?? 'Payment failed',
        ]
      );

      await tx.query(
        `UPDATE public.tenant_subscriptions
         SET subscription_status = $3,
             grace_period_ends_at = COALESCE($4::TIMESTAMPTZ, grace_period_ends_at),
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [params.tenantId, payRow.subscription_id, newSubStatus, graceEndsAt]
      );

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: params.tenantId,
        subscriptionId: String(payRow.subscription_id),
        eventType: 'PAYMENT_FAILED',
        previousStatus: prevSubStatus,
        newStatus: newSubStatus,
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        metadata: {
          paymentId: params.paymentId,
          invoiceId: String(payRow.invoice_id),
          failureCode: params.failureCode,
          failureReason: params.failureReason,
          gracePeriodEndsAt: graceEndsAt,
          verificationSource: params.verificationSource,
        },
      });

      if (params.actorUserId) {
        await this.emitSubscriptionNotificationInTx(tx, {
          tenantId: params.tenantId,
          userId: params.actorUserId,
          subscriptionId: String(payRow.subscription_id),
          type: 'SUBSCRIPTION_PAYMENT_FAILED',
          dedupKey: `gc17:pay_fail:${params.paymentId}`,
          vars: {
            planName: String(subRow.plan_name),
            amountInr: formatInr(this.toInt(payRow.amount_paise, 0)),
          },
        });
      }
    }

    const updatedPay = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_payments WHERE id = $1::UUID`,
      [params.paymentId]
    );
    const updatedInv = await tx.query<Record<string, unknown>>(
      `SELECT * FROM public.subscription_invoices WHERE id = $1::UUID`,
      [payRow.invoice_id]
    );
    const updatedSub = await this.fetchPrimarySubscriptionInTx(
      tx,
      params.tenantId
    );
    return {
      payment: this.mapPaymentRow(updatedPay.rows[0]),
      invoice: this.mapInvoiceRow(updatedInv.rows[0]),
      subscription: updatedSub!,
    };
  }

  /**
   * Generates a renewal invoice using the subscription's CONTRACTED plan_version_id
   * so existing subscribers retain their contracted price even when newer versions are published.
   */
  public async generateContractedRenewalInvoice(
    actor: RequestActorContext,
    idempotencyKey?: string
  ): Promise<{
    readonly invoice: SubscriptionInvoiceDto;
    readonly payment: SubscriptionPaymentDto;
    readonly contractedPlanVersionId: string;
    readonly contractedAmountPaise: number;
  }> {
    const gateStatus = getFinancialActivationGateStatus(process.env);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, true);
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      if (!current || current.isFreePlan || current.billingFrequency === 'FREE') {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_RENEWAL_NOT_APPLICABLE',
          title: 'Renewal Not Applicable',
          farmerFriendlyDetail:
            'Only active or grace-period paid subscriptions can generate a renewal invoice.',
        });
      }

      const verRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_plan_versions WHERE id = $1::UUID`,
        [current.planVersionId]
      );
      const contractedVersion = this.mapPlanVersionRow(verRes.rows[0]);
      const idemKey =
        idempotencyKey?.trim() ||
        `renewal-${current.id}-${current.currentPeriodEnd?.slice(0, 10) ?? Date.now()}`;

      const existingInv = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_invoices
         WHERE tenant_id = $1::UUID AND idempotency_key = $2
         LIMIT 1`,
        [actor.tenantId, idemKey]
      );
      if (existingInv.rows[0]) {
        const payRes = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.subscription_payments
           WHERE tenant_id = $1::UUID AND invoice_id = $2::UUID
           LIMIT 1`,
          [actor.tenantId, existingInv.rows[0].id]
        );
        return {
          invoice: this.mapInvoiceRow(existingInv.rows[0]),
          payment: this.mapPaymentRow(payRes.rows[0]),
          contractedPlanVersionId: contractedVersion.id,
          contractedAmountPaise: contractedVersion.amountPaise,
        };
      }

      const periodStart = current.currentPeriodEnd
        ? new Date(current.currentPeriodEnd)
        : new Date();
      const periodEnd =
        addBillingPeriod(periodStart, current.billingFrequency) ??
        addDays(periodStart, 30);

      const taxCalc = computeInvoiceTax(
        contractedVersion.amountPaise,
        0,
        0,
        contractedVersion.taxConfiguration
      );
      const invoiceId = generateUuidV7();
      const invoiceNumber = `KRS-SUB-RNW-${periodStart.getUTCFullYear()}${String(periodStart.getUTCMonth() + 1).padStart(2, '0')}-${invoiceId.replace(/-/g, '').slice(-8).toUpperCase()}`;

      await tx.query(
        `INSERT INTO public.subscription_invoices (
           id, tenant_id, subscription_id, plan_version_id,
           invoice_number, invoice_status, billing_frequency,
           subtotal_paise, discount_paise, credit_adjustment_paise,
           taxable_amount_paise, tax_paise, tax_breakdown_json, total_paise,
           currency, billing_period_start, billing_period_end, due_date,
           idempotency_key, is_sandbox_invoice, notes
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, 'OPEN', $6,
           $7, 0, 0,
           $8, $9, $10::JSONB, $11,
           'INR', $12::TIMESTAMPTZ, $13::TIMESTAMPTZ, $14::TIMESTAMPTZ,
           $15, $16, 'Contracted-version subscription renewal invoice'
         )`,
        [
          invoiceId,
          actor.tenantId,
          current.id,
          contractedVersion.id,
          invoiceNumber,
          current.billingFrequency,
          contractedVersion.amountPaise,
          taxCalc.taxableAmountPaise,
          taxCalc.taxPaise,
          JSON.stringify(taxCalc.taxBreakdown),
          taxCalc.totalPaise,
          periodStart.toISOString(),
          periodEnd.toISOString(),
          addDays(periodStart, 7).toISOString(),
          idemKey,
          gateStatus.sandboxModeEnforced,
        ]
      );

      const paymentId = generateUuidV7();
      const paymentRef = `SUB-RNW-${paymentId.replace(/-/g, '').slice(-10).toUpperCase()}`;
      const adapter = this.paymentProviderRegistry.resolve('SANDBOX_MOCK');
      const intent = adapter.createPaymentIntent({
        paymentId,
        paymentReference: paymentRef,
        orderId: current.id,
        orderReference: invoiceNumber,
        amountPaise: taxCalc.totalPaise,
        currencyCode: 'INR',
        paymentMethod: 'UPI',
        customerDisplayName: actorInfo.displayName,
      });

      await tx.query(
        `INSERT INTO public.subscription_payments (
           id, tenant_id, subscription_id, invoice_id,
           payment_provider, execution_mode, payment_method,
           provider_order_id, provider_reference,
           amount_paise, currency, payment_status,
           idempotency_key, is_sandbox_payment, sanitized_provider_metadata
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           $5, 'SANDBOX_MOCK', 'UPI',
           $6, $7,
           $8, 'INR', 'PENDING',
           $9, $10, $11::JSONB
         )`,
        [
          paymentId,
          actor.tenantId,
          current.id,
          invoiceId,
          intent.providerName,
          intent.providerOrderId,
          paymentRef,
          taxCalc.totalPaise,
          idemKey,
          gateStatus.sandboxModeEnforced,
          JSON.stringify(
            sanitizeProviderMetadata({
              providerOrderId: intent.providerOrderId,
              sandboxNotice: intent.sandboxNotice,
            })
          ),
        ]
      );

      const invRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_invoices WHERE id = $1::UUID`,
        [invoiceId]
      );
      const payRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_payments WHERE id = $1::UUID`,
        [paymentId]
      );

      return {
        invoice: this.mapInvoiceRow(invRes.rows[0]),
        payment: this.mapPaymentRow(payRes.rows[0]),
        contractedPlanVersionId: contractedVersion.id,
        contractedAmountPaise: contractedVersion.amountPaise,
      };
    });
  }

  // ============================================================================
  // 4. CHANGE PLAN (UPGRADE / DOWNGRADE), SWITCH FREQUENCY & CANCELLATION
  // ============================================================================

  public async changePlan(
    actor: RequestActorContext,
    dto: ChangeSubscriptionPlanRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoice: SubscriptionInvoiceDto | null;
    readonly payment: SubscriptionPaymentDto | null;
    readonly existingDataPreserved: true;
  }> {
    const res = await this.checkoutSubscription(actor, {
      planCode: dto.targetPlanCode,
      billingFrequency: dto.billingFrequency,
      promotionCode: dto.promotionCode,
      idempotencyKey: dto.idempotencyKey,
    });

    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.emitSubscriptionNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        subscriptionId: res.subscription.id,
        type: 'SUBSCRIPTION_PLAN_CHANGED',
        dedupKey: `gc17:plan_changed:${res.subscription.id}:${res.subscription.planCode}`,
        vars: { planName: res.subscription.planName },
      });
    });

    return {
      subscription: res.subscription,
      invoice: res.invoice,
      payment: res.payment,
      existingDataPreserved: true,
    };
  }

  public async changeBillingFrequency(
    actor: RequestActorContext,
    dto: ChangeBillingFrequencyRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoice: SubscriptionInvoiceDto | null;
    readonly payment: SubscriptionPaymentDto | null;
  }> {
    if (dto.billingFrequency !== 'MONTHLY' && dto.billingFrequency !== 'ANNUAL') {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_BILLING_FREQUENCY',
        title: 'Invalid Billing Frequency',
        farmerFriendlyDetail:
          'Billing frequency must be either MONTHLY or ANNUAL.',
      });
    }

    const current = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        await this.verifyTenantActorInTx(tx, actor, true);
        return this.fetchPrimarySubscriptionInTx(tx, actor.tenantId);
      }
    );

    if (!current || current.isFreePlan) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_FREE_PLAN_FREQUENCY_SWITCH_NA',
        title: 'Paid Plan Required',
        farmerFriendlyDetail:
          'Billing frequency switching applies to paid plans. Choose a paid plan first.',
      });
    }

    return this.checkoutSubscription(actor, {
      planCode: current.planCode,
      billingFrequency: dto.billingFrequency,
      idempotencyKey: dto.idempotencyKey,
    });
  }

  public async cancelSubscription(
    actor: RequestActorContext,
    dto: CancelSubscriptionRequestDto
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly effectiveDateIso: string;
    readonly immediate: boolean;
    readonly existingDataPreserved: true;
  }> {
    const immediate = Boolean(dto?.immediate);
    const reason = dto?.reason?.trim().slice(0, 400) || 'Customer requested cancellation';

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const actorInfo = await this.verifyTenantActorInTx(tx, actor, true);
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      if (!current) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_NO_ACTIVE_SUBSCRIPTION',
          title: 'No Subscription Found',
          farmerFriendlyDetail: 'No active subscription found to cancel.',
        });
      }

      const now = new Date();
      const effectiveAt =
        immediate || !current.currentPeriodEnd
          ? now
          : new Date(current.currentPeriodEnd);

      if (immediate) {
        await tx.query(
          `UPDATE public.tenant_subscriptions
           SET subscription_status = 'CANCELLED',
               cancel_at_period_end = FALSE,
               cancelled_at = $3::TIMESTAMPTZ,
               cancellation_effective_at = $3::TIMESTAMPTZ,
               cancellation_reason = $4,
               next_billing_at = NULL,
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [actor.tenantId, current.id, now.toISOString(), reason]
        );
        await tx.query(
          `UPDATE public.subscription_entitlements
           SET status = 'REVOKED'
           WHERE tenant_id = $1::UUID AND subscription_id = $2::UUID AND status = 'ACTIVE'`,
          [actor.tenantId, current.id]
        );
      } else {
        await tx.query(
          `UPDATE public.tenant_subscriptions
           SET cancel_at_period_end = TRUE,
               cancelled_at = $3::TIMESTAMPTZ,
               cancellation_effective_at = $4::TIMESTAMPTZ,
               cancellation_reason = $5,
               next_billing_at = NULL,
               updated_at = clock_timestamp()
           WHERE tenant_id = $1::UUID AND id = $2::UUID`,
          [
            actor.tenantId,
            current.id,
            now.toISOString(),
            effectiveAt.toISOString(),
            reason,
          ]
        );
      }

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: actor.tenantId,
        subscriptionId: current.id,
        eventType: immediate
          ? 'SUBSCRIPTION_CANCELLED_IMMEDIATELY'
          : 'SUBSCRIPTION_CANCELLATION_SCHEDULED',
        previousStatus: current.subscriptionStatus,
        newStatus: immediate ? 'CANCELLED' : current.subscriptionStatus,
        actorUserId: actorInfo.userId,
        actorRole: actorInfo.membershipRole,
        metadata: {
          immediate,
          effectiveAtIso: effectiveAt.toISOString(),
          reason,
          dataDeleted: false,
        },
      });

      await this.emitSubscriptionNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actorInfo.userId,
        subscriptionId: current.id,
        type: 'SUBSCRIPTION_CANCELLED',
        dedupKey: `gc17:cancelled:${current.id}:${immediate ? 'now' : 'end'}`,
        vars: {
          planName: current.planName,
          effectiveDate: effectiveAt.toISOString().slice(0, 10),
        },
      });

      const updated = await this.fetchPrimarySubscriptionInTx(
        tx,
        actor.tenantId
      );
      return {
        subscription: updated!,
        effectiveDateIso: effectiveAt.toISOString(),
        immediate,
        existingDataPreserved: true,
      };
    });
  }

  public async listTenantInvoices(
    actor: RequestActorContext
  ): Promise<readonly SubscriptionInvoiceDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyTenantActorInTx(tx, actor, false);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_invoices
         WHERE tenant_id = $1::UUID
         ORDER BY created_at DESC
         LIMIT 100`,
        [actor.tenantId]
      );
      return res.rows.map((r) => this.mapInvoiceRow(r));
    });
  }

  public async listTenantPayments(
    actor: RequestActorContext
  ): Promise<readonly SubscriptionPaymentDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyTenantActorInTx(tx, actor, false);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_payments
         WHERE tenant_id = $1::UUID
         ORDER BY created_at DESC
         LIMIT 100`,
        [actor.tenantId]
      );
      return res.rows.map((r) => this.mapPaymentRow(r));
    });
  }

  public async listTenantSubscriptionEvents(
    actor: RequestActorContext
  ): Promise<readonly SubscriptionEventDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyTenantActorInTx(tx, actor, false);
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_events
         WHERE tenant_id = $1::UUID
         ORDER BY created_at DESC
         LIMIT 100`,
        [actor.tenantId]
      );
      return res.rows.map((r) => this.mapEventRow(r));
    });
  }

  // ============================================================================
  // 5. PLATFORM ADMINISTRATOR CONSOLE — PLANS, VERSIONS, PROMOTIONS, OVERRIDES
  // ============================================================================

  public async adminListPlans(
    actor: RequestActorContext
  ): Promise<readonly SubscriptionPlanDto[]> {
    await this.requirePlatformAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.loadPlansInTx(tx, { includeDraftAndArchived: true })
    );
  }

  public async adminCreatePlan(
    actor: RequestActorContext,
    dto: AdminCreateOrUpdatePlanRequestDto
  ): Promise<SubscriptionPlanDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const planCode = dto.planCode?.trim().toUpperCase();
    if (!planCode || !/^[A-Z0-9_]{3,48}$/.test(planCode)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PLAN_CODE',
        title: 'Invalid Plan Code',
        farmerFriendlyDetail:
          'Plan code must be 3–48 uppercase letters, numbers, or underscores.',
      });
    }
    if (!VALID_CUSTOMER_CATEGORIES.has(dto.customerCategory)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CUSTOMER_CATEGORY',
        title: 'Invalid Customer Category',
        farmerFriendlyDetail: 'Select a valid customer category for this plan.',
      });
    }
    const planName = dto.planName?.trim();
    const description = dto.description?.trim();
    if (!planName || !description) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PLAN_FIELDS_REQUIRED',
        title: 'Plan Name and Description Required',
        farmerFriendlyDetail: 'Provide both a plan name and description.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const planId = generateUuidV7();
      const localizedNames = normalizeMultilingual(dto.localizedNames, planName);
      const localizedDescs = normalizeMultilingual(
        dto.localizedDescriptions,
        description
      );

      await tx.query(
        `SELECT public.app_gc17_admin_upsert_plan(
           $1::UUID, $2, $3, $4::JSONB, $5, $6, $7::JSONB,
           'DRAFT', $8, $9, $10, $11, $12, $13::UUID
         )`,
        [
          planId,
          planCode,
          planName,
          JSON.stringify(localizedNames),
          dto.customerCategory,
          description,
          JSON.stringify(localizedDescs),
          Math.max(0, this.toInt(dto.displayOrder, 100)),
          Math.max(0, Math.min(90, this.toInt(dto.trialDays, 14))),
          Boolean(dto.trialEligible ?? !dto.isFreePlan),
          Boolean(dto.isFreePlan),
          Math.max(0, Math.min(60, this.toInt(dto.gracePeriodDays, 7))),
          admin.userId,
        ]
      );

      for (const ver of dto.versions ?? []) {
        if (!VALID_BILLING_FREQUENCIES.has(ver.billingFrequency)) continue;
        const amountPaise = this.assertNonNegativePaise(
          ver.amountPaise,
          'amountPaise'
        );
        await tx.query(
          `SELECT public.app_gc17_admin_upsert_plan_version(
             $1::UUID, $2::UUID, 1, clock_timestamp(), NULL, 'INR',
             $3, $4, $5, $6::JSONB, $7::JSONB, $8::JSONB, $9::JSONB,
             'DRAFT', NULL, NULL
           )`,
          [
            generateUuidV7(),
            planId,
            ver.billingFrequency,
            amountPaise,
            this.toNum(ver.annualDiscountPct, 0),
            JSON.stringify({ ...DEFAULT_TAX_CONFIG, ...(ver.taxConfiguration ?? {}) }),
            JSON.stringify(ver.featureConfiguration ?? {}),
            JSON.stringify(ver.usageLimitConfiguration ?? {}),
            JSON.stringify(ver.graceRestrictedFeatures ?? []),
          ]
        );
      }

      const plans = await this.loadPlansInTx(tx, {
        includeDraftAndArchived: true,
      });
      return plans.find((p) => p.id === planId)!;
    });
  }

  /**
   * Edits plan metadata and creates/updates DRAFT plan versions.
   * Published plan versions are NEVER mutated — pricing or config updates always create a new version_number!
   */
  public async adminUpdatePlan(
    actor: RequestActorContext,
    planIdRaw: string,
    dto: Partial<AdminCreateOrUpdatePlanRequestDto> & {
      readonly status?: SubscriptionPlanStatus;
    }
  ): Promise<SubscriptionPlanDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const planId = this.assertUuid(planIdRaw, 'subscription plan');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_plans WHERE id = $1::UUID LIMIT 1`,
        [planId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SUBSCRIPTION_PLAN_NOT_FOUND',
          title: 'Plan Not Found',
          farmerFriendlyDetail: 'The requested subscription plan was not found.',
        });
      }

      const nextName = dto.planName?.trim() || String(existing.plan_name);
      const nextDesc = dto.description?.trim() || String(existing.description);
      const nextStatus: SubscriptionPlanStatus =
        dto.status === 'ARCHIVED' ||
        dto.status === 'DRAFT' ||
        dto.status === 'PUBLISHED'
          ? dto.status
          : (String(existing.status) as SubscriptionPlanStatus);

      await tx.query(
        `SELECT public.app_gc17_admin_upsert_plan(
           $1::UUID, $2, $3, $4::JSONB, $5, $6, $7::JSONB,
           $8, $9, $10, $11, $12, $13, $14::UUID
         )`,
        [
          planId,
          String(existing.plan_code),
          nextName,
          JSON.stringify(
            dto.localizedNames
              ? normalizeMultilingual(dto.localizedNames, nextName)
              : existing.localized_names_json
          ),
          dto.customerCategory ?? String(existing.customer_category),
          nextDesc,
          JSON.stringify(
            dto.localizedDescriptions
              ? normalizeMultilingual(dto.localizedDescriptions, nextDesc)
              : existing.localized_descriptions_json
          ),
          nextStatus,
          dto.displayOrder !== undefined
            ? Math.max(0, this.toInt(dto.displayOrder, 100))
            : this.toInt(existing.display_order, 100),
          dto.trialDays !== undefined
            ? Math.max(0, Math.min(90, this.toInt(dto.trialDays, 14)))
            : this.toInt(existing.trial_days, 0),
          dto.trialEligible !== undefined
            ? Boolean(dto.trialEligible)
            : Boolean(existing.trial_eligible),
          dto.isFreePlan !== undefined
            ? Boolean(dto.isFreePlan)
            : Boolean(existing.is_free_plan),
          dto.gracePeriodDays !== undefined
            ? Math.max(0, Math.min(60, this.toInt(dto.gracePeriodDays, 7)))
            : this.toInt(existing.grace_period_days, 7),
          admin.userId,
        ]
      );

      for (const ver of dto.versions ?? []) {
        if (!VALID_BILLING_FREQUENCIES.has(ver.billingFrequency)) continue;
        const amountPaise = this.assertNonNegativePaise(
          ver.amountPaise,
          'amountPaise'
        );

        // Find latest version for (plan_id, billing_frequency)
        const latestRes = await tx.query<Record<string, unknown>>(
          `SELECT * FROM public.subscription_plan_versions
           WHERE plan_id = $1::UUID AND billing_frequency = $2
           ORDER BY version_number DESC
           LIMIT 1`,
          [planId, ver.billingFrequency]
        );
        const latest = latestRes.rows[0];

        if (latest && String(latest.published_status) === 'DRAFT') {
          // Update existing DRAFT version in place
          await tx.query(
            `SELECT public.app_gc17_admin_upsert_plan_version(
               $1::UUID, $2::UUID, $3, clock_timestamp(), NULL, 'INR',
               $4, $5, $6, $7::JSONB, $8::JSONB, $9::JSONB, $10::JSONB,
               'DRAFT', NULL, NULL
             )`,
            [
              String(latest.id),
              planId,
              this.toInt(latest.version_number, 1),
              ver.billingFrequency,
              amountPaise,
              ver.annualDiscountPct !== undefined
                ? this.toNum(ver.annualDiscountPct, 0)
                : this.toNum(latest.annual_discount_pct, 0),
              JSON.stringify({
                ...(latest.tax_configuration as Record<string, unknown>),
                ...(ver.taxConfiguration ?? {}),
              }),
              JSON.stringify(
                ver.featureConfiguration ??
                  (latest.feature_configuration as Record<string, boolean>) ??
                  {}
              ),
              JSON.stringify(
                ver.usageLimitConfiguration ??
                  (latest.usage_limit_configuration as Record<string, number>) ??
                  {}
              ),
              JSON.stringify(
                ver.graceRestrictedFeatures ??
                  (latest.grace_restricted_features as string[]) ??
                  []
              ),
            ]
          );
        } else {
          // Published version is IMMUTABLE -> create a new version_number DRAFT!
          const nextVersionNum = latest
            ? this.toInt(latest.version_number, 1) + 1
            : 1;
          await tx.query(
            `SELECT public.app_gc17_admin_upsert_plan_version(
               $1::UUID, $2::UUID, $3, clock_timestamp(), NULL, 'INR',
               $4, $5, $6, $7::JSONB, $8::JSONB, $9::JSONB, $10::JSONB,
               'DRAFT', NULL, NULL
             )`,
            [
              generateUuidV7(),
              planId,
              nextVersionNum,
              ver.billingFrequency,
              amountPaise,
              ver.annualDiscountPct !== undefined
                ? this.toNum(ver.annualDiscountPct, 0)
                : latest
                  ? this.toNum(latest.annual_discount_pct, 0)
                  : 0,
              JSON.stringify({
                ...DEFAULT_TAX_CONFIG,
                ...((latest?.tax_configuration as Record<string, unknown>) ?? {}),
                ...(ver.taxConfiguration ?? {}),
              }),
              JSON.stringify(
                ver.featureConfiguration ??
                  (latest?.feature_configuration as Record<string, boolean>) ??
                  {}
              ),
              JSON.stringify(
                ver.usageLimitConfiguration ??
                  (latest?.usage_limit_configuration as Record<string, number>) ??
                  {}
              ),
              JSON.stringify(
                ver.graceRestrictedFeatures ??
                  (latest?.grace_restricted_features as string[]) ??
                  []
              ),
            ]
          );
        }
      }

      const plans = await this.loadPlansInTx(tx, {
        includeDraftAndArchived: true,
      });
      return plans.find((p) => p.id === planId)!;
    });
  }

  public async adminPublishPlan(
    actor: RequestActorContext,
    planIdRaw: string,
    dto?: AdminPublishPlanRequestDto
  ): Promise<SubscriptionPlanDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const planId = this.assertUuid(planIdRaw, 'subscription plan');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const planRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_plans WHERE id = $1::UUID LIMIT 1`,
        [planId]
      );
      const plan = planRes.rows[0];
      if (!plan) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SUBSCRIPTION_PLAN_NOT_FOUND',
          title: 'Plan Not Found',
          farmerFriendlyDetail: 'The requested subscription plan was not found.',
        });
      }

      const draftVers = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_plan_versions
         WHERE plan_id = $1::UUID AND published_status = 'DRAFT'
         ORDER BY version_number ASC`,
        [planId]
      );

      const filterFreqs =
        dto?.billingFrequencies && dto.billingFrequencies.length > 0
          ? new Set(dto.billingFrequencies)
          : null;
      const effectiveFrom = dto?.effectiveFromIso
        ? new Date(dto.effectiveFromIso).toISOString()
        : new Date().toISOString();

      for (const v of draftVers.rows) {
        const freq = String(v.billing_frequency) as SubscriptionBillingFrequency;
        if (filterFreqs && !filterFreqs.has(freq)) continue;
        if (!Boolean(plan.is_free_plan) && this.toInt(v.amount_paise, 0) <= 0) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_PAID_PLAN_PRICE_REQUIRED_BEFORE_PUBLISH',
            title: 'Approved Price Required Before Publishing',
            farmerFriendlyDetail: `Configure an approved non-zero INR price (in paise) for ${String(plan.plan_code)} (${freq}) before publishing.`,
          });
        }

        await tx.query(
          `SELECT public.app_gc17_admin_upsert_plan_version(
             $1::UUID, $2::UUID, $3, $4::TIMESTAMPTZ, NULL, 'INR',
             $5, $6, $7, $8::JSONB, $9::JSONB, $10::JSONB, $11::JSONB,
             'PUBLISHED', clock_timestamp(), $12::UUID
           )`,
          [
            String(v.id),
            planId,
            this.toInt(v.version_number, 1),
            effectiveFrom,
            freq,
            this.toInt(v.amount_paise, 0),
            this.toNum(v.annual_discount_pct, 0),
            JSON.stringify(v.tax_configuration ?? DEFAULT_TAX_CONFIG),
            JSON.stringify(v.feature_configuration ?? {}),
            JSON.stringify(v.usage_limit_configuration ?? {}),
            JSON.stringify(v.grace_restricted_features ?? []),
            admin.userId,
          ]
        );
      }

      await tx.query(
        `SELECT public.app_gc17_admin_upsert_plan(
           $1::UUID, $2, $3, $4::JSONB, $5, $6, $7::JSONB,
           'PUBLISHED', $8, $9, $10, $11, $12, $13::UUID
         )`,
        [
          planId,
          String(plan.plan_code),
          String(plan.plan_name),
          JSON.stringify(plan.localized_names_json ?? {}),
          String(plan.customer_category),
          String(plan.description),
          JSON.stringify(plan.localized_descriptions_json ?? {}),
          this.toInt(plan.display_order, 100),
          this.toInt(plan.trial_days, 0),
          Boolean(plan.trial_eligible),
          Boolean(plan.is_free_plan),
          this.toInt(plan.grace_period_days, 7),
          admin.userId,
        ]
      );

      const plans = await this.loadPlansInTx(tx, {
        includeDraftAndArchived: true,
      });
      return plans.find((p) => p.id === planId)!;
    });
  }

  public async adminListSubscriptions(
    actor: RequestActorContext,
    filters?: {
      readonly status?: string;
      readonly planCode?: string;
      readonly limit?: number;
      readonly offset?: number;
    }
  ): Promise<readonly Record<string, unknown>[]> {
    await this.requirePlatformAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.app_gc17_admin_list_subscriptions($1, $2, $3, $4)`,
        [
          filters?.status?.trim() || null,
          filters?.planCode?.trim().toUpperCase() || null,
          filters?.limit ?? 50,
          filters?.offset ?? 0,
        ]
      );
      return res.rows.map((r) => ({
        subscriptionId: String(r.subscription_id),
        tenantId: String(r.tenant_id),
        tenantCode: String(r.tenant_code),
        tenantDisplayName: String(r.tenant_display_name),
        planId: String(r.plan_id),
        planCode: String(r.plan_code),
        planName: String(r.plan_name),
        customerCategory: String(r.customer_category),
        planVersionId: String(r.plan_version_id),
        versionNumber: this.toInt(r.version_number, 1),
        subscriptionStatus: String(r.subscription_status),
        billingFrequency: String(r.billing_frequency),
        contractedAmountPaise: this.toInt(r.contracted_amount_paise, 0),
        contractedCurrency: String(r.contracted_currency),
        isComplimentary: Boolean(r.is_complimentary),
        trialStartedAt: this.toIsoOrNull(r.trial_started_at),
        trialEndsAt: this.toIsoOrNull(r.trial_ends_at),
        currentPeriodStart: this.toIso(r.current_period_start),
        currentPeriodEnd: this.toIsoOrNull(r.current_period_end),
        nextBillingAt: this.toIsoOrNull(r.next_billing_at),
        cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
        cancelledAt: this.toIsoOrNull(r.cancelled_at),
        cancellationEffectiveAt: this.toIsoOrNull(r.cancellation_effective_at),
        suspendedAt: this.toIsoOrNull(r.suspended_at),
        suspensionReason:
          typeof r.suspension_reason === 'string' ? r.suspension_reason : null,
        createdAt: this.toIso(r.created_at),
        updatedAt: this.toIso(r.updated_at),
      }));
    });
  }

  public async adminGetSubscriptionDetail(
    actor: RequestActorContext,
    subscriptionIdRaw: string
  ): Promise<{
    readonly subscription: TenantSubscriptionDto;
    readonly invoices: readonly SubscriptionInvoiceDto[];
    readonly payments: readonly SubscriptionPaymentDto[];
    readonly events: readonly SubscriptionEventDto[];
    readonly usageCounters: readonly {
      readonly featureCode: string;
      readonly usagePeriod: string;
      readonly currentUsage: number;
    }[];
  }> {
    await this.requirePlatformAdmin(actor);
    const subId = this.assertUuid(subscriptionIdRaw, 'subscription');

    const targetTenantId = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const r = await tx.query<{ tenant_id: string | null }>(
          `SELECT public.app_gc17_admin_resolve_subscription_tenant($1::UUID) AS tenant_id`,
          [subId]
        );
        return r.rows[0]?.tenant_id ?? null;
      }
    );

    if (!targetTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SUBSCRIPTION_NOT_FOUND',
        title: 'Subscription Not Found',
        farmerFriendlyDetail: 'The specified subscription was not found.',
      });
    }

    // Scoped strictly to subscription billing tables — NEVER reads farms/plots/crops/orders
    return this.db.withTenantTransaction(targetTenantId, async (tx) => {
      const subRes = await tx.query<Record<string, unknown>>(
        `SELECT ts.*, sp.plan_code, sp.plan_name, sp.localized_names_json,
                sp.customer_category, sp.is_free_plan,
                spv.version_number, spv.feature_configuration,
                spv.usage_limit_configuration, spv.tax_configuration
         FROM public.tenant_subscriptions ts
         INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
         INNER JOIN public.subscription_plan_versions spv ON spv.id = ts.plan_version_id
         WHERE ts.tenant_id = $1::UUID AND ts.id = $2::UUID`,
        [targetTenantId, subId]
      );
      const invRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_invoices
         WHERE tenant_id = $1::UUID AND subscription_id = $2::UUID
         ORDER BY created_at DESC`,
        [targetTenantId, subId]
      );
      const payRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_payments
         WHERE tenant_id = $1::UUID AND subscription_id = $2::UUID
         ORDER BY created_at DESC`,
        [targetTenantId, subId]
      );
      const evtRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_events
         WHERE tenant_id = $1::UUID AND subscription_id = $2::UUID
         ORDER BY created_at DESC`,
        [targetTenantId, subId]
      );
      const usageRes = await tx.query<{
        feature_code: string;
        usage_period: string;
        current_usage: string;
      }>(
        `SELECT feature_code, usage_period, current_usage::TEXT AS current_usage
         FROM public.subscription_usage_counters
         WHERE tenant_id = $1::UUID
         ORDER BY feature_code ASC`,
        [targetTenantId]
      );

      return {
        subscription: this.mapTenantSubscriptionRow(subRes.rows[0]),
        invoices: invRes.rows.map((r) => this.mapInvoiceRow(r)),
        payments: payRes.rows.map((r) => this.mapPaymentRow(r)),
        events: evtRes.rows.map((r) => this.mapEventRow(r)),
        usageCounters: usageRes.rows.map((u) => ({
          featureCode: u.feature_code,
          usagePeriod: u.usage_period,
          currentUsage: this.toInt(u.current_usage, 0),
        })),
      };
    });
  }

  public async adminGrantComplimentarySubscription(
    actor: RequestActorContext,
    subscriptionIdRaw: string,
    dto: AdminComplimentarySubscriptionRequestDto
  ): Promise<TenantSubscriptionDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const subId = this.assertUuid(subscriptionIdRaw, 'subscription');
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 5) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_AUDIT_REASON_REQUIRED',
        title: 'Audit Reason Required',
        farmerFriendlyDetail:
          'Provide a clear audit reason (minimum 5 characters) for approving a complimentary subscription.',
      });
    }

    const targetTenantId = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const r = await tx.query<{ tenant_id: string | null }>(
          `SELECT public.app_gc17_admin_resolve_subscription_tenant($1::UUID) AS tenant_id`,
          [subId]
        );
        return r.rows[0]?.tenant_id ?? null;
      }
    );

    if (!targetTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SUBSCRIPTION_NOT_FOUND',
        title: 'Subscription Not Found',
        farmerFriendlyDetail: 'The specified subscription was not found.',
      });
    }

    return this.db.withTenantTransaction(targetTenantId, async (tx) => {
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        targetTenantId
      );
      const targetPlanCode = dto.planCode?.trim().toUpperCase() || current?.planCode || 'FARMER_PRO';
      const billingFreq: SubscriptionBillingFrequency =
        dto.billingFrequency ?? (current?.billingFrequency === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY');

      const planRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_plans WHERE plan_code = $1 LIMIT 1`,
        [targetPlanCode]
      );
      const plan = planRes.rows[0];
      if (!plan) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SUBSCRIPTION_PLAN_NOT_FOUND',
          title: 'Plan Not Found',
          farmerFriendlyDetail: `Plan "${targetPlanCode}" not found.`,
        });
      }

      const verRes = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_plan_versions
         WHERE plan_id = $1::UUID AND billing_frequency = $2
         ORDER BY CASE WHEN published_status = 'PUBLISHED' THEN 0 ELSE 1 END, version_number DESC
         LIMIT 1`,
        [plan.id, Boolean(plan.is_free_plan) ? 'FREE' : billingFreq]
      );
      const version = this.mapPlanVersionRow(verRes.rows[0]);

      const durationDays = Math.max(1, Math.min(730, this.toInt(dto.durationDays, 90)));
      const now = new Date();
      const periodEnd = addDays(now, durationDays);

      await this.retirePreviousPrimarySubscriptionsInTx(tx, targetTenantId);
      const newSubId = generateUuidV7();
      await tx.query(
        `INSERT INTO public.tenant_subscriptions (
           id, tenant_id, plan_id, plan_version_id,
           subscription_status, billing_frequency,
           contracted_amount_paise, contracted_currency,
           is_complimentary, complimentary_reason, complimentary_approved_by_user_id,
           current_period_start, current_period_end,
           next_billing_at, is_primary
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID,
           'ACTIVE', $5,
           0, 'INR',
           TRUE, $6, $7::UUID,
           $8::TIMESTAMPTZ, $9::TIMESTAMPTZ,
           NULL, TRUE
         )`,
        [
          newSubId,
          targetTenantId,
          plan.id,
          version.id,
          Boolean(plan.is_free_plan) ? 'FREE' : billingFreq,
          reason,
          admin.userId,
          now.toISOString(),
          periodEnd.toISOString(),
        ]
      );

      await this.syncSubscriptionEntitlementsInTx(tx, {
        tenantId: targetTenantId,
        subscriptionId: newSubId,
        planCode: String(plan.plan_code),
        features: { ...version.featureConfiguration },
        limits: { ...version.usageLimitConfiguration },
        source: 'COMPLIMENTARY',
        effectiveUntil: periodEnd.toISOString(),
      });

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: targetTenantId,
        subscriptionId: newSubId,
        eventType: 'COMPLIMENTARY_SUBSCRIPTION_APPROVED',
        previousStatus: current?.subscriptionStatus ?? null,
        newStatus: 'ACTIVE',
        actorUserId: admin.userId,
        actorRole: 'PLATFORM_ADMIN',
        metadata: {
          planCode: String(plan.plan_code),
          durationDays,
          reason,
          approvedBy: admin.displayName,
        },
      });

      const primaryUserRes = await tx.query<{ user_id: string | null }>(
        `SELECT public.app_gc17_lookup_tenant_primary_user($1::UUID) AS user_id`,
        [targetTenantId]
      );
      if (primaryUserRes.rows[0]?.user_id) {
        await this.emitSubscriptionNotificationInTx(tx, {
          tenantId: targetTenantId,
          userId: primaryUserRes.rows[0].user_id,
          subscriptionId: newSubId,
          type: 'SUBSCRIPTION_ACTIVATED',
          dedupKey: `gc17:complimentary:${newSubId}`,
          vars: { planName: String(plan.plan_name) },
        });
      }

      return (await this.fetchPrimarySubscriptionInTx(tx, targetTenantId))!;
    });
  }

  public async adminSuspendSubscription(
    actor: RequestActorContext,
    subscriptionIdRaw: string,
    dto: AdminSuspendSubscriptionRequestDto
  ): Promise<TenantSubscriptionDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const subId = this.assertUuid(subscriptionIdRaw, 'subscription');
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 5) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_AUDIT_REASON_REQUIRED',
        title: 'Suspension Reason Required',
        farmerFriendlyDetail:
          'Provide a clear reason (minimum 5 characters) before suspending a subscription.',
      });
    }

    const targetTenantId = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const r = await tx.query<{ tenant_id: string | null }>(
          `SELECT public.app_gc17_admin_resolve_subscription_tenant($1::UUID) AS tenant_id`,
          [subId]
        );
        return r.rows[0]?.tenant_id ?? null;
      }
    );
    if (!targetTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SUBSCRIPTION_NOT_FOUND',
        title: 'Subscription Not Found',
        farmerFriendlyDetail: 'The specified subscription was not found.',
      });
    }

    return this.db.withTenantTransaction(targetTenantId, async (tx) => {
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        targetTenantId
      );
      await tx.query(
        `UPDATE public.tenant_subscriptions
         SET subscription_status = 'SUSPENDED',
             suspended_at = clock_timestamp(),
             suspension_reason = $3,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [targetTenantId, subId, reason]
      );

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: targetTenantId,
        subscriptionId: subId,
        eventType: 'SUBSCRIPTION_SUSPENDED',
        previousStatus: current?.subscriptionStatus ?? null,
        newStatus: 'SUSPENDED',
        actorUserId: admin.userId,
        actorRole: 'PLATFORM_ADMIN',
        metadata: { reason, adminName: admin.displayName, dataDeleted: false },
      });

      const primaryUserRes = await tx.query<{ user_id: string | null }>(
        `SELECT public.app_gc17_lookup_tenant_primary_user($1::UUID) AS user_id`,
        [targetTenantId]
      );
      if (primaryUserRes.rows[0]?.user_id) {
        await this.emitSubscriptionNotificationInTx(tx, {
          tenantId: targetTenantId,
          userId: primaryUserRes.rows[0].user_id,
          subscriptionId: subId,
          type: 'SUBSCRIPTION_SUSPENDED',
          dedupKey: `gc17:suspended:${subId}:${Date.now()}`,
          vars: { planName: current?.planName ?? 'KrishiSetu', reason },
        });
      }

      return (await this.fetchPrimarySubscriptionInTx(tx, targetTenantId))!;
    });
  }

  public async adminReactivateSubscription(
    actor: RequestActorContext,
    subscriptionIdRaw: string,
    dto: AdminReactivateSubscriptionRequestDto
  ): Promise<TenantSubscriptionDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const subId = this.assertUuid(subscriptionIdRaw, 'subscription');
    const reason = dto.reason?.trim() || 'Administrative reactivation';

    const targetTenantId = await this.db.withTenantTransaction(
      actor.tenantId,
      async (tx) => {
        const r = await tx.query<{ tenant_id: string | null }>(
          `SELECT public.app_gc17_admin_resolve_subscription_tenant($1::UUID) AS tenant_id`,
          [subId]
        );
        return r.rows[0]?.tenant_id ?? null;
      }
    );
    if (!targetTenantId) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_SUBSCRIPTION_NOT_FOUND',
        title: 'Subscription Not Found',
        farmerFriendlyDetail: 'The specified subscription was not found.',
      });
    }

    return this.db.withTenantTransaction(targetTenantId, async (tx) => {
      const current = await this.fetchPrimarySubscriptionInTx(
        tx,
        targetTenantId
      );
      await tx.query(
        `UPDATE public.tenant_subscriptions
         SET subscription_status = 'ACTIVE',
             suspended_at = NULL,
             suspension_reason = NULL,
             updated_at = clock_timestamp()
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [targetTenantId, subId]
      );

      await this.recordSubscriptionEventInTx(tx, {
        tenantId: targetTenantId,
        subscriptionId: subId,
        eventType: 'SUBSCRIPTION_REACTIVATED',
        previousStatus: current?.subscriptionStatus ?? null,
        newStatus: 'ACTIVE',
        actorUserId: admin.userId,
        actorRole: 'PLATFORM_ADMIN',
        metadata: { reason, adminName: admin.displayName },
      });

      return (await this.fetchPrimarySubscriptionInTx(tx, targetTenantId))!;
    });
  }

  public async adminApproveTrialException(
    actor: RequestActorContext,
    dto: AdminApproveTrialExceptionRequestDto
  ): Promise<{ readonly exceptionId: string; readonly tenantId: string; readonly planCode: string }> {
    const admin = await this.requirePlatformAdmin(actor);
    const targetTenantId = this.assertUuid(dto.tenantId, 'tenant');
    const reason = dto.reason?.trim();
    if (!reason || reason.length < 5) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_AUDIT_REASON_REQUIRED',
        title: 'Audit Reason Required',
        farmerFriendlyDetail:
          'Provide a clear audit reason (minimum 5 characters) to approve a trial exception.',
      });
    }

    return this.db.withTenantTransaction(targetTenantId, async (tx) => {
      const planRes = await tx.query<{ id: string; plan_code: string; trial_days: number }>(
        `SELECT id, plan_code, trial_days FROM public.subscription_plans WHERE plan_code = $1 LIMIT 1`,
        [dto.planCode.trim().toUpperCase()]
      );
      const plan = planRes.rows[0];
      if (!plan) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SUBSCRIPTION_PLAN_NOT_FOUND',
          title: 'Plan Not Found',
          farmerFriendlyDetail: `Plan "${dto.planCode}" not found.`,
        });
      }

      const exceptionId = generateUuidV7();
      const days = Math.max(1, Math.min(90, this.toInt(dto.trialDays, plan.trial_days || 14)));
      const now = new Date();
      await tx.query(
        `INSERT INTO public.subscription_trial_history (
           id, tenant_id, plan_id, subscription_id,
           trial_started_at, trial_ends_at, trial_status,
           is_admin_exception, exception_reason, exception_approved_by_user_id
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, NULL,
           $4::TIMESTAMPTZ, $5::TIMESTAMPTZ, 'ACTIVE',
           TRUE, $6, $7::UUID
         )`,
        [
          exceptionId,
          targetTenantId,
          plan.id,
          now.toISOString(),
          addDays(now, days).toISOString(),
          reason,
          admin.userId,
        ]
      );

      return { exceptionId, tenantId: targetTenantId, planCode: plan.plan_code };
    });
  }

  public async adminCreatePromotion(
    actor: RequestActorContext,
    dto: AdminCreatePromotionRequestDto
  ): Promise<SubscriptionPromotionDto> {
    const admin = await this.requirePlatformAdmin(actor);
    const code = dto.promotionCode?.trim().toUpperCase();
    if (!code || !/^[A-Z0-9_-]{3,48}$/.test(code)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PROMOTION_CODE',
        title: 'Invalid Promotion Code',
        farmerFriendlyDetail:
          'Promotion code must be 3–48 uppercase letters, numbers, hyphens, or underscores.',
      });
    }
    const discountValue = this.assertNonNegativePaise(
      dto.discountValue,
      'discountValue'
    );
    if (
      discountValue <= 0 ||
      (dto.discountType === 'PERCENTAGE' && discountValue > 100)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DISCOUNT_VALUE',
        title: 'Invalid Discount Value',
        farmerFriendlyDetail:
          'Percentage discounts must be 1–100; fixed discounts must be positive paise.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const id = generateUuidV7();
      await tx.query(
        `SELECT public.app_gc17_admin_upsert_promotion(
           $1::UUID, $2, $3, $4, $5, $6::JSONB,
           $7::TIMESTAMPTZ, $8::TIMESTAMPTZ, $9, 'ACTIVE', $10::UUID
         )`,
        [
          id,
          code,
          dto.description?.trim() ?? null,
          dto.discountType,
          discountValue,
          JSON.stringify(dto.applicablePlanIds ?? []),
          dto.startAtIso ? new Date(dto.startAtIso).toISOString() : new Date().toISOString(),
          dto.endAtIso ? new Date(dto.endAtIso).toISOString() : null,
          dto.usageLimit ?? null,
          admin.userId,
        ]
      );
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_promotions WHERE id = $1::UUID`,
        [id]
      );
      const r = res.rows[0];
      return {
        id: String(r.id),
        promotionCode: String(r.promotion_code),
        description: typeof r.description === 'string' ? r.description : null,
        discountType: String(r.discount_type) as 'PERCENTAGE' | 'FIXED_PAISE',
        discountValue: this.toInt(r.discount_value, 0),
        applicablePlanIds: Array.isArray(r.applicable_plan_ids)
          ? (r.applicable_plan_ids as string[])
          : [],
        startAt: this.toIso(r.start_at),
        endAt: this.toIsoOrNull(r.end_at),
        usageLimit: r.usage_limit === null ? null : this.toInt(r.usage_limit),
        currentRedemptions: this.toInt(r.current_redemptions, 0),
        status: String(r.status) as 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'ARCHIVED',
        createdAt: this.toIso(r.created_at),
      };
    });
  }

  public async adminListPromotions(
    actor: RequestActorContext
  ): Promise<readonly SubscriptionPromotionDto[]> {
    await this.requirePlatformAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.subscription_promotions ORDER BY created_at DESC LIMIT 100`
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        promotionCode: String(r.promotion_code),
        description: typeof r.description === 'string' ? r.description : null,
        discountType: String(r.discount_type) as 'PERCENTAGE' | 'FIXED_PAISE',
        discountValue: this.toInt(r.discount_value, 0),
        applicablePlanIds: Array.isArray(r.applicable_plan_ids)
          ? (r.applicable_plan_ids as string[])
          : [],
        startAt: this.toIso(r.start_at),
        endAt: this.toIsoOrNull(r.end_at),
        usageLimit: r.usage_limit === null ? null : this.toInt(r.usage_limit),
        currentRedemptions: this.toInt(r.current_redemptions, 0),
        status: String(r.status) as 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'ARCHIVED',
        createdAt: this.toIso(r.created_at),
      }));
    });
  }

  public async adminListFailedPayments(
    actor: RequestActorContext
  ): Promise<readonly Record<string, unknown>[]> {
    await this.requirePlatformAdmin(actor);
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<Record<string, unknown>>(
        `SELECT * FROM public.app_gc17_admin_list_failed_payments(100)`
      );
      return res.rows.map((r) => ({
        paymentId: String(r.payment_id),
        tenantId: String(r.tenant_id),
        subscriptionId: String(r.subscription_id),
        invoiceId: String(r.invoice_id),
        paymentProvider: String(r.payment_provider),
        executionMode: String(r.execution_mode),
        amountPaise: this.toInt(r.amount_paise, 0),
        currency: String(r.currency),
        paymentStatus: String(r.payment_status),
        failureCode: typeof r.failure_code === 'string' ? r.failure_code : null,
        failureReason:
          typeof r.failure_reason === 'string' ? r.failure_reason : null,
        isSandboxPayment: Boolean(r.is_sandbox_payment),
        createdAt: this.toIso(r.created_at),
      }));
    });
  }

  public async adminGetSubscriptionReports(
    actor: RequestActorContext
  ): Promise<AdminSubscriptionReportDto> {
    await this.requirePlatformAdmin(actor);
    const gate = getFinancialActivationGateStatus(process.env);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<{ analytics: Record<string, unknown> }>(
        `SELECT public.app_gc17_admin_subscription_analytics() AS analytics`
      );
      const a = res.rows[0]?.analytics ?? {};
      const totalTrials = this.toInt(a.totalTrialsStartedCount, 0);
      const convertedTrials = this.toInt(a.trialsConvertedCount, 0);
      const paidActive = this.toInt(a.paidActiveSubscriptionsCount, 0);
      const contractedMrr = this.toInt(a.contractedMrrPaise, 0);
      const cancellations = this.toInt(a.cancellationsCount, 0);
      const renewals = this.toInt(a.renewalsCompletedCount, 0);

      const conversionPct =
        totalTrials > 0
          ? Math.round((convertedTrials / totalTrials) * 10000) / 100
          : 0;
      const renewalDenom = renewals + cancellations;
      const renewalRatePct =
        renewalDenom > 0
          ? Math.round((renewals / renewalDenom) * 10000) / 100
          : 0;
      const arpuPaise =
        paidActive > 0 ? Math.round(contractedMrr / paidActive) : 0;

      return {
        generatedAtIso: new Date().toISOString(),
        currency: 'INR',
        livePaymentModeEnabled: gate.paymentLiveModeEnabled,
        payoutLiveModeEnabled: gate.payoutLiveModeEnabled,
        revenueDisclaimer: gate.paymentLiveModeEnabled
          ? 'Live payment mode active; actualCollectedLiveRevenuePaise reflects confirmed live gateway payments only.'
          : 'Live payments are DISABLED (sandbox mode). actualCollectedLiveRevenuePaise is strictly ₹0.00; sandbox payments and trial subscriptions are NEVER reported as collected live revenue.',
        tenantsByPlan: Array.isArray(a.tenantsByPlan)
          ? (a.tenantsByPlan as AdminSubscriptionReportDto['tenantsByPlan'])
          : [],
        freeSubscriptionsCount: this.toInt(a.freeSubscriptionsCount, 0),
        paidActiveSubscriptionsCount: paidActive,
        complimentarySubscriptionsCount: this.toInt(
          a.complimentarySubscriptionsCount,
          0
        ),
        activeTrialsCount: this.toInt(a.activeTrialsCount, 0),
        totalTrialsStartedCount: totalTrials,
        trialsConvertedCount: convertedTrials,
        trialToPaidConversionRatePct: conversionPct,
        contractedMrrPaise: contractedMrr,
        contractedArrPaise: this.toInt(a.contractedArrPaise, 0),
        actualCollectedLiveRevenuePaise: this.toInt(
          a.actualCollectedLiveRevenuePaise,
          0
        ),
        sandboxConfirmedPaymentsPaise: this.toInt(
          a.sandboxConfirmedPaymentsPaise,
          0
        ),
        sandboxConfirmedPaymentsCount: this.toInt(
          a.sandboxConfirmedPaymentsCount,
          0
        ),
        monthlyBillingCount: this.toInt(a.monthlyBillingCount, 0),
        annualBillingCount: this.toInt(a.annualBillingCount, 0),
        cancellationsCount: cancellations,
        failedPaymentsCount: this.toInt(a.failedPaymentsCount, 0),
        renewalsCompletedCount: renewals,
        renewalRatePct,
        averageRevenuePerPayingTenantPaise: arpuPaise,
        usageDistribution: Array.isArray(a.usageDistribution)
          ? (a.usageDistribution as AdminSubscriptionReportDto['usageDistribution'])
          : [],
      };
    });
  }
}
