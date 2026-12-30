import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import type {
  MultilingualMessage,
  SupportedFarmerLocale,
} from '../common/farmer-ux-feedback';
import { generateUuidV7 } from '../common/uuidv7.util';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  EntitlementDecisionCode,
  EntitlementEvaluationResultDto,
  SubscriptionStatus,
  SubscriptionUsageItemDto,
  SubscriptionUsageMetricCode,
  TenantSubscriptionUsageResponseDto,
} from '../dto/subscription.dto';

const ALL_USAGE_METRICS: readonly SubscriptionUsageMetricCode[] = [
  'max_farms',
  'max_parcels',
  'max_plots',
  'max_active_crop_cycles',
  'max_marketplace_listings',
  'max_fpo_members',
  'max_worker_accounts',
  'max_storage_mb',
  'max_monthly_report_exports',
  'max_business_profiles',
  'max_business_locations',
];

const METRIC_LABELS: Readonly<
  Record<SubscriptionUsageMetricCode, MultilingualMessage>
> = {
  max_farms: { en: 'farms', hi: 'खेत', mr: 'शेते' },
  max_parcels: { en: 'land parcels', hi: 'भूमि गट', mr: 'जमिनीचे गट' },
  max_plots: { en: 'plots', hi: 'प्लॉट', mr: 'प्लॉट' },
  max_active_crop_cycles: {
    en: 'active crop cycles',
    hi: 'सक्रिय फसल चक्र',
    mr: 'सक्रिय पीक चक्रे',
  },
  max_marketplace_listings: {
    en: 'marketplace listings',
    hi: 'मंडी लिस्टिंग',
    mr: 'बाजार लिस्टिंग',
  },
  max_fpo_members: {
    en: 'FPO members',
    hi: 'एफपीओ सदस्य',
    mr: 'एफपीओ सभासद',
  },
  max_worker_accounts: {
    en: 'worker accounts',
    hi: 'कर्मचारी खाते',
    mr: 'कामगार खाती',
  },
  max_storage_mb: { en: 'storage (MB)', hi: 'स्टोरेज (MB)', mr: 'स्टोरेज (MB)' },
  max_monthly_report_exports: {
    en: 'monthly report exports',
    hi: 'मासिक रिपोर्ट निर्यात',
    mr: 'मासिक अहवाल निर्यात',
  },
  max_business_profiles: {
    en: 'business profiles',
    hi: 'व्यापार प्रोफ़ाइल',
    mr: 'व्यवसाय प्रोफाइल',
  },
  max_business_locations: {
    en: 'business locations',
    hi: 'व्यापार स्थान',
    mr: 'व्यवसाय ठिकाणे',
  },
  max_active_reminders: {
    en: 'active reminders',
    hi: 'सक्रिय रिमाइंडर',
    mr: 'सक्रिय स्मरणपत्रे',
  },
};

const DEFAULT_ACTIVE_REMINDER_LIMITS_BY_PLAN: Readonly<Record<string, number>> = {
  FARMER_FREE: 10,
  FARMER_PRO: 100,
  FPO_GROUP: 250,
  BUYER_BUSINESS: 150,
  ESTATE_ENTERPRISE: 500,
};

function getCurrentMonthPeriod(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getUsagePeriodForMetric(
  metric: SubscriptionUsageMetricCode,
  now: Date = new Date()
): string {
  return metric === 'max_monthly_report_exports'
    ? getCurrentMonthPeriod(now)
    : 'ALL_TIME';
}

function recommendPlanForFeatureOrMetric(code: string): string {
  if (code === 'fpo_collective_operations' || code === 'max_fpo_members') {
    return 'FPO_GROUP';
  }
  if (
    code === 'buyer_multi_location_procurement' ||
    code === 'max_business_profiles' ||
    code === 'max_business_locations'
  ) {
    return 'BUYER_BUSINESS';
  }
  if (code === 'enterprise_data_exports') {
    return 'ESTATE_ENTERPRISE';
  }
  return 'FARMER_PRO';
}

interface ResolvedTenantSubscriptionContext {
  readonly hasGc17Subscription: boolean;
  readonly subscriptionId: string | null;
  readonly planCode: string;
  readonly subscriptionStatus: SubscriptionStatus | 'LEGACY_DEFAULT';
  readonly features: Record<string, boolean>;
  readonly limits: Record<string, number>;
  readonly graceRestrictedFeatures: ReadonlySet<string>;
  readonly effectiveExpired: boolean;
}

/**
 * GC-17 Central Backend Subscription Entitlement & Transactional Quota Engine
 *
 * Security invariants:
 * - Always runs inside the authenticated tenant's PostgreSQL RLS context.
 * - Verifies active tenant membership & user status; NEVER overrides tenant RLS,
 *   RBAC, ownership, FPO consent, certification, or financial safety controls.
 * - Uses PostgreSQL transaction-scoped advisory locks (`pg_advisory_xact_lock`)
 *   to prevent concurrent requests from exceeding usage quotas.
 * - Preserves existing records on downgrade; blocks only NEW records exceeding limits.
 * - Preserves backward compatibility for pre-existing GC-01..GC-16 tenants that have
 *   not yet enrolled in an explicit GC-17 subscription plan.
 */
@Injectable()
export class SubscriptionEntitlementService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService
  ) {}

  private toInt(value: unknown, fallback = 0): number {
    if (value === null || value === undefined) return fallback;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
  }

  private async verifyTenantMembershipInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<{
    readonly authorized: boolean;
    readonly membershipRole: string | null;
    readonly primaryRole: string | null;
  }> {
    const res = await tx.query<{
      primary_role: string;
      account_lifecycle_status: string;
      membership_role: string | null;
      membership_status: string | null;
      tenant_status: string;
    }>(
      `SELECT
         u.primary_role,
         u.account_lifecycle_status,
         tm.membership_role,
         tm.status AS membership_status,
         t.status AS tenant_status
       FROM public.user_accounts u
       INNER JOIN public.tenants t ON t.id = u.tenant_id
       LEFT JOIN public.tenant_memberships tm
         ON tm.tenant_id = u.tenant_id AND tm.user_id = u.id
       WHERE u.tenant_id = $1::UUID AND u.id = $2::UUID
       LIMIT 1`,
      [actor.tenantId, actor.userId]
    );
    const row = res.rows[0];
    if (
      !row ||
      row.account_lifecycle_status !== 'ACTIVE' ||
      row.tenant_status !== 'ACTIVE'
    ) {
      return { authorized: false, membershipRole: null, primaryRole: null };
    }
    if (row.membership_status && row.membership_status !== 'ACTIVE') {
      return {
        authorized: false,
        membershipRole: row.membership_role,
        primaryRole: row.primary_role,
      };
    }
    return {
      authorized: true,
      membershipRole: row.membership_role ?? row.primary_role,
      primaryRole: row.primary_role,
    };
  }

  private async resolveSubscriptionContextInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    now: Date = new Date()
  ): Promise<ResolvedTenantSubscriptionContext> {
    const subRes = await tx.query<{
      id: string;
      plan_code: string;
      subscription_status: SubscriptionStatus;
      trial_ends_at: Date | string | null;
      current_period_end: Date | string | null;
      grace_period_ends_at: Date | string | null;
      cancel_at_period_end: boolean;
      cancellation_effective_at: Date | string | null;
      feature_configuration: Record<string, boolean> | null;
      usage_limit_configuration: Record<string, number> | null;
      grace_restricted_features: string[] | null;
    }>(
      `SELECT
         ts.id,
         sp.plan_code,
         ts.subscription_status,
         ts.trial_ends_at,
         ts.current_period_end,
         ts.grace_period_ends_at,
         ts.cancel_at_period_end,
         ts.cancellation_effective_at,
         spv.feature_configuration,
         spv.usage_limit_configuration,
         spv.grace_restricted_features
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

    const sub = subRes.rows[0];
    if (!sub) {
      // Backward compatibility for pre-existing GC-01..GC-16 tenants not yet enrolled in GC-17
      const legacyRes = await tx.query<{
        plan_code: string;
        max_farms: number;
        max_plots: number;
        max_active_users: number;
      }>(
        `SELECT plan_code, max_farms, max_plots, max_active_users
         FROM public.tenant_entitlements
         WHERE tenant_id = $1::UUID
         LIMIT 1`,
        [tenantId]
      );
      const leg = legacyRes.rows[0];
      return {
        hasGc17Subscription: false,
        subscriptionId: null,
        planCode: leg?.plan_code ?? 'FREE_FARMER_STARTER',
        subscriptionStatus: 'LEGACY_DEFAULT',
        features: {
          farm_management: true,
          parcel_plot_management: true,
          crop_cycle_management: true,
          farm_activity_tracking: true,
          harvest_records: true,
          marketplace_discovery: true,
          marketplace_selling: true,
          organic_certification_tracking: true,
          agri_inputs_buying: true,
          basic_account_reports: true,
          advanced_analytics: false,
          fpo_collective_operations: true,
          buyer_multi_location_procurement: true,
          enterprise_data_exports: false,
        },
        limits: {
          max_farms: leg?.max_farms ?? 10,
          max_parcels: 100,
          max_plots: leg?.max_plots ?? 100,
          max_active_crop_cycles: 200,
          max_marketplace_listings: 100,
          max_fpo_members: 500,
          max_worker_accounts: leg?.max_active_users ?? 25,
          max_storage_mb: 1024,
          max_monthly_report_exports: 100,
          max_business_profiles: 5,
          max_business_locations: 10,
          max_active_reminders: 100,
        },
        graceRestrictedFeatures: new Set(),
        effectiveExpired: false,
      };
    }

    const features: Record<string, boolean> = {
      ...(sub.feature_configuration ?? {}),
    };
    const limits: Record<string, number> = {
      ...(sub.usage_limit_configuration ?? {}),
    };

    // Merge active subscription_entitlements overrides / grants
    const entRes = await tx.query<{
      feature_code: string;
      entitlement_value: Record<string, unknown>;
    }>(
      `SELECT feature_code, entitlement_value
       FROM public.subscription_entitlements
       WHERE tenant_id = $1::UUID
         AND subscription_id = $2::UUID
         AND status = 'ACTIVE'
         AND effective_from <= $3::TIMESTAMPTZ
         AND (effective_until IS NULL OR effective_until >= $3::TIMESTAMPTZ)
       ORDER BY created_at ASC`,
      [tenantId, sub.id, now.toISOString()]
    );
    for (const row of entRes.rows) {
      const val = row.entitlement_value;
      if (val && typeof val === 'object') {
        if (typeof val.enabled === 'boolean') {
          features[row.feature_code] = val.enabled;
        }
        if (typeof val.limit === 'number' && Number.isFinite(val.limit)) {
          limits[row.feature_code] = Math.max(0, Math.trunc(val.limit));
        }
      }
    }

    // Ensure GC-19 max_active_reminders always has an authoritative plan-based default
    // when not explicitly overridden in the plan version or subscription_entitlements.
    if (limits.max_active_reminders === undefined) {
      limits.max_active_reminders =
        DEFAULT_ACTIVE_REMINDER_LIMITS_BY_PLAN[sub.plan_code] ?? 25;
    }

    let effectiveStatus: SubscriptionStatus = sub.subscription_status;
    let effectiveExpired = false;

    if (
      effectiveStatus === 'TRIAL' &&
      sub.trial_ends_at &&
      new Date(sub.trial_ends_at).getTime() < now.getTime()
    ) {
      effectiveStatus = 'EXPIRED';
      effectiveExpired = true;
    } else if (
      effectiveStatus === 'GRACE_PERIOD' &&
      sub.grace_period_ends_at &&
      new Date(sub.grace_period_ends_at).getTime() < now.getTime()
    ) {
      effectiveStatus = 'EXPIRED';
      effectiveExpired = true;
    } else if (
      effectiveStatus === 'ACTIVE' &&
      sub.cancel_at_period_end &&
      sub.cancellation_effective_at &&
      new Date(sub.cancellation_effective_at).getTime() < now.getTime()
    ) {
      effectiveStatus = 'CANCELLED';
      effectiveExpired = true;
    } else if (
      effectiveStatus === 'EXPIRED' ||
      effectiveStatus === 'CANCELLED' ||
      effectiveStatus === 'SUSPENDED'
    ) {
      effectiveExpired = true;
    }

    return {
      hasGc17Subscription: true,
      subscriptionId: sub.id,
      planCode: sub.plan_code,
      subscriptionStatus: effectiveStatus,
      features,
      limits,
      graceRestrictedFeatures: new Set(sub.grace_restricted_features ?? []),
      effectiveExpired,
    };
  }

  public async measureAuthoritativeUsageInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    metric: SubscriptionUsageMetricCode,
    now: Date = new Date()
  ): Promise<number> {
    switch (metric) {
      case 'max_farms': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.farms
           WHERE tenant_id = $1::UUID AND farm_status <> 'ARCHIVED'`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_parcels': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.land_parcels
           WHERE tenant_id = $1::UUID AND lifecycle_status <> 'ARCHIVED'`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_plots': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.plots
           WHERE tenant_id = $1::UUID AND plot_status <> 'ARCHIVED'`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_active_crop_cycles': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.crop_cycles
           WHERE tenant_id = $1::UUID
             AND lifecycle_status NOT IN ('COMPLETED', 'HARVESTED', 'CANCELLED', 'FAILED', 'ARCHIVED')`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_marketplace_listings': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.marketplace_produce_listings
           WHERE tenant_id = $1::UUID
             AND deleted_at IS NULL
             AND listing_status NOT IN ('WITHDRAWN', 'ARCHIVED', 'REJECTED', 'SOLD_OUT')`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_fpo_members': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.farmer_group_memberships
           WHERE group_owner_tenant_id = $1::UUID
             AND membership_status IN ('APPROVED', 'INVITED', 'REQUESTED')`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_worker_accounts': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.tenant_memberships
           WHERE tenant_id = $1::UUID
             AND status = 'ACTIVE'
             AND membership_role IN ('WORKER', 'FARM_MANAGER', 'VIEWER')`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_storage_mb': {
        const r = await tx.query<{ mb: string }>(
          `SELECT COALESCE(CEIL(SUM(size_bytes)::NUMERIC / 1048576.0), 0)::TEXT AS mb
           FROM public.storage_object_blobs
           WHERE tenant_id = $1::UUID`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.mb);
      }
      case 'max_business_profiles': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.buyer_profiles
           WHERE tenant_id = $1::UUID
             AND deleted_at IS NULL
             AND profile_status <> 'DEACTIVATED'`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
      case 'max_business_locations': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.fpo_collection_centres
           WHERE owner_tenant_id = $1::UUID AND centre_status <> 'INACTIVE'`,
          [tenantId]
        );
        const bpRes = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.buyer_profiles
           WHERE tenant_id = $1::UUID
             AND deleted_at IS NULL
             AND profile_status <> 'DEACTIVATED'`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt) + this.toInt(bpRes.rows[0]?.cnt);
      }
      case 'max_monthly_report_exports': {
        const period = getCurrentMonthPeriod(now);
        const r = await tx.query<{ current_usage: string }>(
          `SELECT current_usage::TEXT AS current_usage
           FROM public.subscription_usage_counters
           WHERE tenant_id = $1::UUID
             AND feature_code = $2
             AND usage_period = $3
           LIMIT 1`,
          [tenantId, metric, period]
        );
        return this.toInt(r.rows[0]?.current_usage);
      }
      case 'max_active_reminders': {
        const r = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt
           FROM public.reminder_schedules
           WHERE tenant_id = $1::UUID
             AND status IN ('ACTIVE', 'PAUSED')
             AND deleted_at IS NULL`,
          [tenantId]
        );
        return this.toInt(r.rows[0]?.cnt);
      }
    }
  }

  public async getReminderQuotaSummaryInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    now: Date = new Date()
  ): Promise<{
    readonly planCode: string;
    readonly currentActiveReminders: number;
    readonly maxActiveReminders: number;
    readonly remaining: number;
    readonly atLimit: boolean;
  }> {
    const ctx = await this.resolveSubscriptionContextInTx(tx, tenantId, now);
    const currentActiveReminders = await this.measureAuthoritativeUsageInTx(
      tx,
      tenantId,
      'max_active_reminders',
      now
    );
    const maxActiveReminders =
      ctx.limits.max_active_reminders ??
      DEFAULT_ACTIVE_REMINDER_LIMITS_BY_PLAN[ctx.planCode] ??
      10;
    const remaining = Math.max(0, maxActiveReminders - currentActiveReminders);
    return {
      planCode: ctx.planCode,
      currentActiveReminders,
      maxActiveReminders,
      remaining,
      atLimit: currentActiveReminders >= maxActiveReminders,
    };
  }

  /**
   * GC-20 Weather & Climate entitlement summary.
   * Core current weather, 7-day forecast, rainfall intelligence, alerts, and basic
   * agricultural observations are ALWAYS enabled on FARMER_FREE and all paid plans
   * with zero mandatory subscription upgrade.
   */
  public async getWeatherEntitlementSummaryInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    now: Date = new Date()
  ): Promise<{
    readonly weatherAccessEnabled: boolean;
    readonly planCode: string;
    readonly requiresPaidUpgradeForBasicWeather: false;
    readonly historicalWindowDaysLimit: number;
  }> {
    const ctx = await this.resolveSubscriptionContextInTx(tx, tenantId, now);
    const isPaidOrEnterprise =
      ctx.planCode !== 'FARMER_FREE' &&
      ctx.planCode !== 'FREE_FARMER_STARTER' &&
      !ctx.effectiveExpired;
    return {
      weatherAccessEnabled: true,
      planCode: ctx.planCode,
      requiresPaidUpgradeForBasicWeather: false,
      historicalWindowDaysLimit: isPaidOrEnterprise ? 30 : 14,
    };
  }

  private async upsertUsageCounterInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    metric: SubscriptionUsageMetricCode,
    period: string,
    value: number
  ): Promise<void> {
    const safeVal = Math.max(0, Math.trunc(value));
    await tx.query(
      `INSERT INTO public.subscription_usage_counters (
         id, tenant_id, feature_code, usage_period, current_usage, updated_at
       ) VALUES (
         $1::UUID, $2::UUID, $3, $4, $5, clock_timestamp()
       )
       ON CONFLICT (tenant_id, feature_code, usage_period) DO UPDATE SET
         current_usage = EXCLUDED.current_usage,
         updated_at = clock_timestamp()`,
      [generateUuidV7(), tenantId, metric, period, safeVal]
    );
  }

  private async emitUsageNotificationInTx(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly userId: string;
      readonly subscriptionId: string | null;
      readonly metric: SubscriptionUsageMetricCode;
      readonly currentUsage: number;
      readonly limit: number;
      readonly reached: boolean;
      readonly period: string;
    }
  ): Promise<void> {
    if (!params.subscriptionId || params.limit <= 0) return;
    const labels = METRIC_LABELS[params.metric];
    const type = params.reached
      ? 'SUBSCRIPTION_USAGE_LIMIT_REACHED'
      : 'SUBSCRIPTION_USAGE_APPROACHING_LIMIT';
    const dedupKey = `gc17:${type}:${params.subscriptionId}:${params.metric}:${params.period}:${params.limit}`;
    const title: MultilingualMessage = params.reached
      ? {
          en: `Plan limit reached for ${labels.en}`,
          hi: `${labels.hi} के लिए प्लान सीमा पूरी हो गई`,
          mr: `${labels.mr} साठी प्लॅन मर्यादा पूर्ण झाली`,
        }
      : {
          en: `Approaching plan limit for ${labels.en}`,
          hi: `${labels.hi} की प्लान सीमा के करीब`,
          mr: `${labels.mr} च्या प्लॅन मर्यादेच्या जवळ`,
        };
    const body: MultilingualMessage = params.reached
      ? {
          en: `You are using ${params.currentUsage} of ${params.limit} ${labels.en} included in your current plan. Existing records remain safe; upgrade your plan to add more.`,
          hi: `आपने अपने प्लान की ${params.limit} ${labels.hi} सीमा में से ${params.currentUsage} का उपयोग कर लिया है। मौजूदा रिकॉर्ड सुरक्षित हैं; अधिक जोड़ने के लिए प्लान अपग्रेड करें।`,
          mr: `तुम्ही तुमच्या प्लॅनमधील ${params.limit} ${labels.mr} मर्यादेपैकी ${params.currentUsage} वापरले आहेत. जुन्या नोंदी सुरक्षित आहेत; अधिक जोडण्यासाठी प्लॅन अपग्रेड करा.`,
        }
      : {
          en: `You have used ${params.currentUsage} of ${params.limit} ${labels.en} on your current plan.`,
          hi: `आपने अपने प्लान में ${params.limit} में से ${params.currentUsage} ${labels.hi} उपयोग किए हैं।`,
          mr: `तुम्ही तुमच्या प्लॅनमधील ${params.limit} पैकी ${params.currentUsage} ${labels.mr} वापरले आहेत.`,
        };
    try {
      await tx.query(
        `SELECT public.app_gc17_insert_idempotent_notification(
           $1::UUID, $2::UUID, $3::UUID, 'FARMER', $4, 'SUBSCRIPTION', $5::UUID,
           $6, $7, $8::JSONB, $9::JSONB, $10, $11
         )`,
        [
          generateUuidV7(),
          params.tenantId,
          params.userId,
          type,
          params.subscriptionId,
          `gc17.${type.toLowerCase()}.title`,
          `gc17.${type.toLowerCase()}.body`,
          JSON.stringify(title),
          JSON.stringify(body),
          body.en.slice(0, 250),
          dedupKey,
        ]
      );
    } catch {
      // Non-fatal notification failure must never corrupt transactional domain work
    }
  }

  public async evaluateFeatureEntitlementInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    featureCode: string,
    now: Date = new Date()
  ): Promise<EntitlementEvaluationResultDto> {
    const membership = await this.verifyTenantMembershipInTx(tx, actor);
    if (!membership.authorized) {
      return {
        decision: 'TENANT_NOT_AUTHORIZED',
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: null,
        planCode: 'UNKNOWN',
        subscriptionStatus: 'LEGACY_DEFAULT',
        featureCode,
        reason: 'Your account is not authorised for this workspace.',
        localizedReason: {
          en: 'Your account is not authorised for this workspace.',
          hi: 'आपका खाता इस कार्यक्षेत्र के लिए अधिकृत नहीं है।',
          mr: 'तुमचे खाते या कार्यक्षेत्रासाठी अधिकृत नाही.',
        },
      };
    }

    const ctx = await this.resolveSubscriptionContextInTx(
      tx,
      actor.tenantId,
      now
    );

    if (ctx.effectiveExpired) {
      const decision: EntitlementDecisionCode =
        ctx.subscriptionStatus === 'SUSPENDED'
          ? 'TENANT_NOT_AUTHORIZED'
          : 'SUBSCRIPTION_EXPIRED';
      return {
        decision,
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: ctx.subscriptionId,
        planCode: ctx.planCode,
        subscriptionStatus: ctx.subscriptionStatus,
        featureCode,
        recommendedPlanCode: recommendPlanForFeatureOrMetric(featureCode),
        reason:
          ctx.subscriptionStatus === 'SUSPENDED'
            ? 'This workspace subscription is currently suspended. Existing data is preserved.'
            : 'Your subscription or trial period has expired. Existing records remain available; please renew or choose a plan.',
        localizedReason:
          ctx.subscriptionStatus === 'SUSPENDED'
            ? {
                en: 'This workspace subscription is currently suspended. Existing data is preserved.',
                hi: 'इस कार्यक्षेत्र की सदस्यता वर्तमान में निलंबित है। मौजूदा डेटा सुरक्षित है।',
                mr: 'या कार्यक्षेत्राची सदस्यता सध्या निलंबित आहे. जुना डेटा सुरक्षित आहे.',
              }
            : {
                en: 'Your subscription or trial period has expired. Existing records remain available; please renew or choose a plan.',
                hi: 'आपकी सदस्यता या परीक्षण अवधि समाप्त हो गई है। मौजूदा रिकॉर्ड सुरक्षित हैं; कृपया नवीनीकरण करें या नया प्लान चुनें।',
                mr: 'तुमची सदस्यता किंवा चाचणी कालावधी संपला आहे. जुन्या नोंदी सुरक्षित आहेत; कृपया नूतनीकरण करा किंवा नवीन प्लॅन निवडा.',
              },
      };
    }

    if (
      ctx.subscriptionStatus === 'GRACE_PERIOD' &&
      ctx.graceRestrictedFeatures.has(featureCode)
    ) {
      return {
        decision: 'SUBSCRIPTION_REQUIRED',
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: ctx.subscriptionId,
        planCode: ctx.planCode,
        subscriptionStatus: ctx.subscriptionStatus,
        featureCode,
        recommendedPlanCode: ctx.planCode,
        reason:
          'This feature is temporarily paused during the billing grace period. Complete payment to restore full access.',
        localizedReason: {
          en: 'This feature is temporarily paused during the billing grace period. Complete payment to restore full access.',
          hi: 'ग्रेस अवधि के दौरान यह सुविधा अस्थायी रूप से रोकी गई है। पूर्ण एक्सेस के लिए भुगतान पूरा करें।',
          mr: 'ग्रेस कालावधी दरम्यान ही सुविधा तात्पुरती थांबवली आहे. पूर्ण प्रवेशासाठी पेमेंट पूर्ण करा.',
        },
      };
    }

    const enabled = ctx.features[featureCode];
    if (enabled === false) {
      const recommended = recommendPlanForFeatureOrMetric(featureCode);
      return {
        decision: 'FEATURE_NOT_INCLUDED',
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: ctx.subscriptionId,
        planCode: ctx.planCode,
        subscriptionStatus: ctx.subscriptionStatus,
        featureCode,
        recommendedPlanCode: recommended,
        reason: `This feature is not included in your current plan (${ctx.planCode}). Upgrade to ${recommended} to unlock it.`,
        localizedReason: {
          en: `This feature is not included in your current plan (${ctx.planCode}). Upgrade to ${recommended} to unlock it.`,
          hi: `यह सुविधा आपके वर्तमान प्लान (${ctx.planCode}) में शामिल नहीं है। इसे अनलॉक करने के लिए ${recommended} में अपग्रेड करें।`,
          mr: `ही सुविधा तुमच्या सध्याच्या प्लॅन (${ctx.planCode}) मध्ये समाविष्ट नाही. ती सुरू करण्यासाठी ${recommended} वर अपग्रेड करा.`,
        },
      };
    }

    return {
      decision: 'ALLOWED',
      allowed: true,
      tenantId: actor.tenantId,
      subscriptionId: ctx.subscriptionId,
      planCode: ctx.planCode,
      subscriptionStatus: ctx.subscriptionStatus,
      featureCode,
      reason: 'Feature permitted by active subscription entitlement.',
      localizedReason: {
        en: 'Feature permitted by active subscription entitlement.',
        hi: 'सक्रिय सदस्यता के अंतर्गत यह सुविधा उपलब्ध है।',
        mr: 'सक्रिय सदस्यतेनुसार ही सुविधा उपलब्ध आहे.',
      },
    };
  }

  /**
   * Transactionally acquires a tenant+metric advisory lock, checks subscription
   * status and configured quota, updates usage counters, and returns a structured
   * decision. Prevents concurrent requests from exceeding tenant quotas.
   */
  public async evaluateAndReserveUsageQuotaInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    metric: SubscriptionUsageMetricCode,
    increment = 1,
    now: Date = new Date()
  ): Promise<EntitlementEvaluationResultDto> {
    const safeIncrement = Math.max(1, Math.trunc(increment));

    const membership = await this.verifyTenantMembershipInTx(tx, actor);
    if (!membership.authorized) {
      return {
        decision: 'TENANT_NOT_AUTHORIZED',
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: null,
        planCode: 'UNKNOWN',
        subscriptionStatus: 'LEGACY_DEFAULT',
        featureCode: metric,
        reason: 'Your account is not authorised for this workspace.',
        localizedReason: {
          en: 'Your account is not authorised for this workspace.',
          hi: 'आपका खाता इस कार्यक्षेत्र के लिए अधिकृत नहीं है।',
          mr: 'तुमचे खाते या कार्यक्षेत्रासाठी अधिकृत नाही.',
        },
      };
    }

    // Serialize concurrent quota mutations per (tenant, metric) within this transaction
    await tx.query(
      `SELECT pg_advisory_xact_lock(hashtext($1))`,
      [`gc17_quota:${actor.tenantId}:${metric}`]
    );

    const ctx = await this.resolveSubscriptionContextInTx(
      tx,
      actor.tenantId,
      now
    );

    if (ctx.effectiveExpired) {
      const decision: EntitlementDecisionCode =
        ctx.subscriptionStatus === 'SUSPENDED'
          ? 'TENANT_NOT_AUTHORIZED'
          : 'SUBSCRIPTION_EXPIRED';
      return {
        decision,
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: ctx.subscriptionId,
        planCode: ctx.planCode,
        subscriptionStatus: ctx.subscriptionStatus,
        featureCode: metric,
        recommendedPlanCode: recommendPlanForFeatureOrMetric(metric),
        reason:
          'Your subscription has expired or is suspended. Existing records are preserved for viewing, but new additions require an active plan.',
        localizedReason: {
          en: 'Your subscription has expired or is suspended. Existing records are preserved for viewing, but new additions require an active plan.',
          hi: 'आपकी सदस्यता समाप्त या निलंबित है। पुराने रिकॉर्ड देखने के लिए सुरक्षित हैं, लेकिन नए रिकॉर्ड जोड़ने के लिए सक्रिय प्लान आवश्यक है।',
          mr: 'तुमची सदस्यता संपली आहे किंवा निलंबित आहे. जुन्या नोंदी पाहण्यासाठी सुरक्षित आहेत, परंतु नवीन नोंदींसाठी सक्रिय प्लॅन आवश्यक आहे.',
        },
      };
    }

    const period = getUsagePeriodForMetric(metric, now);
    const currentUsage = await this.measureAuthoritativeUsageInTx(
      tx,
      actor.tenantId,
      metric,
      now
    );
    const limit = ctx.limits[metric];

    // If no explicit limit is configured for this metric, allow and track counter
    if (limit === undefined || limit === null) {
      await this.upsertUsageCounterInTx(
        tx,
        actor.tenantId,
        metric,
        period,
        currentUsage + safeIncrement
      );
      return {
        decision: 'ALLOWED',
        allowed: true,
        tenantId: actor.tenantId,
        subscriptionId: ctx.subscriptionId,
        planCode: ctx.planCode,
        subscriptionStatus: ctx.subscriptionStatus,
        featureCode: metric,
        currentUsage,
        reason: 'Usage allowed.',
        localizedReason: {
          en: 'Usage allowed.',
          hi: 'उपयोग की अनुमति है।',
          mr: 'वापराला परवानगी आहे.',
        },
      };
    }

    const projected = currentUsage + safeIncrement;
    const labels = METRIC_LABELS[metric];
    const recommended = recommendPlanForFeatureOrMetric(metric);

    if (projected > limit) {
      await this.upsertUsageCounterInTx(
        tx,
        actor.tenantId,
        metric,
        period,
        currentUsage
      );
      await this.emitUsageNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        subscriptionId: ctx.subscriptionId,
        metric,
        currentUsage,
        limit,
        reached: true,
        period,
      });

      return {
        decision: 'USAGE_LIMIT_REACHED',
        allowed: false,
        tenantId: actor.tenantId,
        subscriptionId: ctx.subscriptionId,
        planCode: ctx.planCode,
        subscriptionStatus: ctx.subscriptionStatus,
        featureCode: metric,
        currentUsage,
        limit,
        recommendedPlanCode: recommended,
        reason: `Your ${ctx.planCode} plan allows up to ${limit} ${labels.en} (currently ${currentUsage}). Your existing records remain safe; upgrade to ${recommended} to add more.`,
        localizedReason: {
          en: `Your ${ctx.planCode} plan allows up to ${limit} ${labels.en} (currently ${currentUsage}). Your existing records remain safe; upgrade to ${recommended} to add more.`,
          hi: `आपके ${ctx.planCode} प्लान में अधिकतम ${limit} ${labels.hi} की अनुमति है (वर्तमान में ${currentUsage})। आपके मौजूदा रिकॉर्ड सुरक्षित हैं; अधिक जोड़ने के लिए ${recommended} में अपग्रेड करें।`,
          mr: `तुमच्या ${ctx.planCode} प्लॅनमध्ये जास्तीत जास्त ${limit} ${labels.mr} ची परवानगी आहे (सध्या ${currentUsage}). तुमच्या जुन्या नोंदी सुरक्षित आहेत; अधिक जोडण्यासाठी ${recommended} वर अपग्रेड करा.`,
        },
      };
    }

    await this.upsertUsageCounterInTx(
      tx,
      actor.tenantId,
      metric,
      period,
      projected
    );

    if (limit > 0 && projected / limit >= 0.8) {
      await this.emitUsageNotificationInTx(tx, {
        tenantId: actor.tenantId,
        userId: actor.userId,
        subscriptionId: ctx.subscriptionId,
        metric,
        currentUsage: projected,
        limit,
        reached: projected >= limit,
        period,
      });
    }

    return {
      decision: 'ALLOWED',
      allowed: true,
      tenantId: actor.tenantId,
      subscriptionId: ctx.subscriptionId,
      planCode: ctx.planCode,
      subscriptionStatus: ctx.subscriptionStatus,
      featureCode: metric,
      currentUsage: projected,
      limit,
      reason: 'Within subscription usage quota.',
      localizedReason: {
        en: 'Within subscription usage quota.',
        hi: 'सदस्यता उपयोग सीमा के भीतर।',
        mr: 'सदस्यता वापर मर्यादेत आहे.',
      },
    };
  }

  public throwEntitlementProblem(
    result: EntitlementEvaluationResultDto,
    locale: SupportedFarmerLocale = 'en'
  ): never {
    const status =
      result.decision === 'TENANT_NOT_AUTHORIZED'
        ? HttpStatus.FORBIDDEN
        : result.decision === 'USAGE_LIMIT_REACHED'
          ? HttpStatus.PAYMENT_REQUIRED
          : HttpStatus.FORBIDDEN;
    throw new HttpException(
      {
        type: `https://krishisetu.app/errors/subscription/${result.decision.toLowerCase()}`,
        title:
          result.decision === 'USAGE_LIMIT_REACHED'
            ? 'Subscription Plan Limit Reached'
            : result.decision === 'SUBSCRIPTION_EXPIRED'
              ? 'Subscription Expired'
              : 'Subscription Upgrade Required',
        detail: result.localizedReason[locale] ?? result.reason,
        errorCode: `ERR_SUBSCRIPTION_${result.decision}`,
        entitlementDecision: result.decision,
        featureCode: result.featureCode,
        planCode: result.planCode,
        currentUsage: result.currentUsage,
        limit: result.limit,
        recommendedPlanCode: result.recommendedPlanCode ?? null,
        localized: result.localizedReason,
      },
      status
    );
  }

  public async assertFeatureEntitlementInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    featureCode: string
  ): Promise<EntitlementEvaluationResultDto> {
    const res = await this.evaluateFeatureEntitlementInTx(
      tx,
      actor,
      featureCode
    );
    if (!res.allowed) {
      this.throwEntitlementProblem(res, actor.locale);
    }
    return res;
  }

  public async assertUsageQuotaInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    metric: SubscriptionUsageMetricCode,
    increment = 1
  ): Promise<EntitlementEvaluationResultDto> {
    const res = await this.evaluateAndReserveUsageQuotaInTx(
      tx,
      actor,
      metric,
      increment
    );
    if (!res.allowed) {
      this.throwEntitlementProblem(res, actor.locale);
    }
    return res;
  }

  public async evaluateFeatureEntitlement(
    actor: RequestActorContext,
    featureCode: string
  ): Promise<EntitlementEvaluationResultDto> {
    return this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.evaluateFeatureEntitlementInTx(tx, actor, featureCode)
    );
  }

  public async recordMonthlyReportExport(
    actor: RequestActorContext
  ): Promise<EntitlementEvaluationResultDto> {
    return this.db.withTenantTransaction(actor.tenantId, (tx) =>
      this.assertUsageQuotaInTx(tx, actor, 'max_monthly_report_exports', 1)
    );
  }

  public async getTenantUsageSummary(
    actor: RequestActorContext
  ): Promise<TenantSubscriptionUsageResponseDto> {
    const now = new Date();
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const membership = await this.verifyTenantMembershipInTx(tx, actor);
      if (!membership.authorized) {
        this.throwEntitlementProblem(
          {
            decision: 'TENANT_NOT_AUTHORIZED',
            allowed: false,
            tenantId: actor.tenantId,
            subscriptionId: null,
            planCode: 'UNKNOWN',
            subscriptionStatus: 'LEGACY_DEFAULT',
            featureCode: 'usage_summary',
            reason: 'Your account is not authorised for this workspace.',
            localizedReason: {
              en: 'Your account is not authorised for this workspace.',
              hi: 'आपका खाता इस कार्यक्षेत्र के लिए अधिकृत नहीं है।',
              mr: 'तुमचे खाते या कार्यक्षेत्रासाठी अधिकृत नाही.',
            },
          },
          actor.locale
        );
      }

      const ctx = await this.resolveSubscriptionContextInTx(
        tx,
        actor.tenantId,
        now
      );
      const items: SubscriptionUsageItemDto[] = [];

      for (const metric of ALL_USAGE_METRICS) {
        const period = getUsagePeriodForMetric(metric, now);
        const currentUsage = await this.measureAuthoritativeUsageInTx(
          tx,
          actor.tenantId,
          metric,
          now
        );
        const limit = ctx.limits[metric] ?? 0;
        const remaining = Math.max(0, limit - currentUsage);
        const utilizationPct =
          limit > 0
            ? Math.min(999, Math.round((currentUsage / limit) * 1000) / 10)
            : currentUsage > 0
              ? 100
              : 0;
        items.push({
          metricCode: metric,
          usagePeriod: period,
          currentUsage,
          limit,
          remaining,
          utilizationPct,
          overLimitPreservedExisting: currentUsage > limit,
          approachingLimit: limit > 0 && currentUsage / limit >= 0.8,
        });
      }

      return {
        tenantId: actor.tenantId,
        planCode: ctx.planCode,
        subscriptionStatus:
          ctx.subscriptionStatus === 'LEGACY_DEFAULT'
            ? 'ACTIVE'
            : ctx.subscriptionStatus,
        items,
        evaluatedAtIso: now.toISOString(),
      };
    });
  }
}
