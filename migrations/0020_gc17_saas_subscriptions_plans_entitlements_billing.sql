-- ============================================================================
-- Migration: 0020_gc17_saas_subscriptions_plans_entitlements_billing.sql
-- Work Unit: GC-17 (SaaS Subscription, Plans, Entitlements, Billing & Administration)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend public.in_app_notifications with GC-17 subscription
--      notification types and idempotent dedup_key support.
--   2. Create 11 additive, UUIDv7, RLS-protected GC-17 SaaS subscription tables:
--        - subscription_plans (configurable catalogue: FARMER_FREE, FARMER_PRO,
--          FPO_GROUP, BUYER_BUSINESS, ESTATE_ENTERPRISE)
--        - subscription_plan_versions (immutable once PUBLISHED; monthly/annual/free)
--        - tenant_subscriptions (tenant-level ownership; one active primary per tenant)
--        - subscription_invoices (paise integers, configurable tax/GST breakdown)
--        - subscription_payments (reuses GC-10/GC-12 sandbox/manual adapters; separate from marketplace GMV)
--        - subscription_payment_webhook_events (atomic replay/dedup webhook ledger)
--        - subscription_entitlements (tenant feature & quota grants/overrides)
--        - subscription_usage_counters (transactional non-negative usage tracking)
--        - subscription_events (immutable lifecycle & admin audit ledger)
--        - subscription_promotions (admin-configured discount promotions)
--        - subscription_trial_history (tenant-level 14-day trial abuse prevention & audited exceptions)
--   3. Enforce ENABLE + FORCE ROW LEVEL SECURITY on all tenant-owned tables,
--      immutability triggers on published plan versions & subscription events,
--      composite foreign keys, and least-privilege grants to argon_app_user.
--   4. Idempotently seed the 5 initial plan definitions:
--        - FARMER_FREE: PUBLISHED at ₹0 (0 paise), no payment method required.
--        - FARMER_PRO, FPO_GROUP, BUYER_BUSINESS, ESTATE_ENTERPRISE: DRAFT plans
--          with 14-day trial eligibility and administrator-controlled pricing
--          (no unapproved commercial prices published).
--   5. Create narrowly-scoped SECURITY DEFINER functions for Platform Admin
--      subscription management/analytics (never exposing tenant farm/crop/order data)
--      and signed webhook payment lookup.
--   6. Extend migrator snapshot export & reconciliation whitelists with all 11 GC-17 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND IN-APP NOTIFICATIONS FOR GC-17 SUBSCRIPTION EVENTS & IDEMPOTENCY
ALTER TABLE public.in_app_notifications
  ADD COLUMN IF NOT EXISTS dedup_key VARCHAR(160) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_in_app_notifications_dedup_key
  ON public.in_app_notifications (recipient_tenant_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.in_app_notifications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%notification_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.in_app_notifications DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_type
  CHECK (notification_type IN (
    'NEW_ENQUIRY_RECEIVED',
    'FARMER_RESPONSE_RECEIVED',
    'ENQUIRY_DECLINED',
    'ENQUIRY_CANCELLED',
    'BUYER_MODERATION_NOTICE',
    'RFQ_CREATED',
    'RFQ_CANCELLED',
    'QUOTATION_RECEIVED',
    'QUOTATION_REVISED',
    'QUOTATION_COUNTEROFFER_RECEIVED',
    'QUOTATION_ACCEPTED',
    'QUOTATION_REJECTED',
    'QUOTATION_EXPIRED',
    'QUOTATION_WITHDRAWN',
    'ORDER_AWAITING_CONFIRMATION',
    'ORDER_CONFIRMED',
    'ORDER_REJECTED',
    'ORDER_STATUS_CHANGED',
    'ORDER_CANCELLATION_REQUESTED',
    'ORDER_CANCELLATION_DECIDED',
    'ORDER_DISPUTE_UPDATED',
    'PAYMENT_INITIATED',
    'PAYMENT_PENDING',
    'PAYMENT_SUCCESSFUL',
    'PAYMENT_FAILED',
    'PAYMENT_RECEIVED',
    'REFUND_INITIATED',
    'REFUND_COMPLETED',
    'REFUND_FAILED',
    'SETTLEMENT_APPROVED',
    'SETTLEMENT_PROCESSED',
    'SETTLEMENT_FAILED',
    'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED',
    'BANK_VERIFICATION_COMPLETED',
    'PAYOUT_INITIATED',
    'PAYOUT_SUCCESSFUL',
    'PAYOUT_FAILED',
    'SETTLEMENT_DISCREPANCY',
    'SHIPMENT_CREATED',
    'TRANSPORTER_ASSIGNED',
    'PICKUP_SCHEDULED',
    'PICKUP_CONFIRMED',
    'SHIPMENT_DISPATCHED',
    'SHIPMENT_DELAYED',
    'SHIPMENT_ARRIVED',
    'DELIVERY_AWAITING_CONFIRMATION',
    'DELIVERY_CONFIRMED',
    'PARTIAL_DELIVERY_RECORDED',
    'DELIVERY_FAILED',
    'DELIVERY_DISPUTE_UPDATED',
    'CERTIFICATION_DOC_MISSING',
    'CERTIFICATION_APPLICATION_SUBMITTED',
    'CERTIFICATION_INSPECTION_SCHEDULED',
    'CERTIFICATION_CORRECTIVE_ACTION_DUE',
    'CERTIFICATION_DECISION_UPDATED',
    'CERTIFICATION_EXPIRY_REMINDER',
    'CERTIFICATION_RENEWAL_REMINDER',
    'FARMER_GROUP_MEMBERSHIP_UPDATED',
    'GOVERNMENT_SCHEME_DEADLINE_ALERT',
    'INPUT_SELLER_VERIFICATION_UPDATED',
    'INPUT_PRODUCT_REVIEW_UPDATED',
    'INPUT_ORDER_PLACED',
    'INPUT_ORDER_CONFIRMED',
    'INPUT_BULK_RFQ_RECEIVED',
    'INPUT_BULK_QUOTATION_RECEIVED',
    'INPUT_COMPLAINT_UPDATED',
    'AGRI_INPUT_SELLER_VERIFICATION_UPDATED',
    'AGRI_INPUT_PRODUCT_REVIEW_UPDATED',
    'AGRI_INPUT_ORDER_PLACED',
    'AGRI_INPUT_ORDER_STATUS_UPDATED',
    'AGRI_INPUT_BULK_RFQ_CREATED',
    'AGRI_INPUT_BULK_QUOTATION_UPDATED',
    'AGRI_INPUT_COMPLAINT_UPDATED',
    'FPO_REGISTRATION_UPDATED',
    'FPO_MEMBERSHIP_INVITED',
    'FPO_CONSENT_UPDATED',
    'FPO_PROCUREMENT_DISTRIBUTION_UPDATED',
    'FPO_COLLECTION_SCHEDULED',
    'FPO_PRODUCE_AGGREGATED',
    'FPO_COLLECTIVE_LISTING_PUBLISHED',
    'FPO_FINANCIAL_STATEMENT_PUBLISHED',
    'FPO_GOVERNANCE_APPROVAL_UPDATED',
    'SUBSCRIPTION_TRIAL_STARTED',
    'SUBSCRIPTION_TRIAL_EXPIRY_APPROACHING',
    'SUBSCRIPTION_TRIAL_EXPIRED',
    'SUBSCRIPTION_ACTIVATED',
    'SUBSCRIPTION_PAYMENT_PENDING',
    'SUBSCRIPTION_PAYMENT_SUCCESSFUL',
    'SUBSCRIPTION_PAYMENT_FAILED',
    'SUBSCRIPTION_RENEWAL_APPROACHING',
    'SUBSCRIPTION_RENEWAL_COMPLETED',
    'SUBSCRIPTION_CANCELLED',
    'SUBSCRIPTION_SUSPENDED',
    'SUBSCRIPTION_PLAN_CHANGED',
    'SUBSCRIPTION_USAGE_APPROACHING_LIMIT',
    'SUBSCRIPTION_USAGE_LIMIT_REACHED'
  ));

-- 2. SUBSCRIPTION PLANS (Global Platform Catalogue)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY,
  plan_code VARCHAR(48) NOT NULL UNIQUE,
  plan_name VARCHAR(160) NOT NULL,
  localized_names_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  customer_category VARCHAR(32) NOT NULL
    CHECK (customer_category IN (
      'INDIVIDUAL_FARMER',
      'FPO_FARMER_GROUP',
      'BUYER_BUSINESS',
      'ESTATE_ENTERPRISE',
      'PLATFORM_ADMIN'
    )),
  description TEXT NOT NULL,
  localized_descriptions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  display_order INTEGER NOT NULL DEFAULT 100 CHECK (display_order >= 0),
  trial_days INTEGER NOT NULL DEFAULT 0 CHECK (trial_days >= 0 AND trial_days <= 90),
  trial_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  is_free_plan BOOLEAN NOT NULL DEFAULT FALSE,
  grace_period_days INTEGER NOT NULL DEFAULT 7 CHECK (grace_period_days >= 0 AND grace_period_days <= 60),
  created_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_subscription_plans_status_order
  ON public.subscription_plans (status, display_order, plan_code);

-- 3. SUBSCRIPTION PLAN VERSIONS (Immutable once PUBLISHED)
CREATE TABLE IF NOT EXISTS public.subscription_plan_versions (
  id UUID PRIMARY KEY,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  effective_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  effective_until TIMESTAMPTZ NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'INR'
    CHECK (currency IN ('INR')),
  billing_frequency VARCHAR(16) NOT NULL
    CHECK (billing_frequency IN ('FREE', 'MONTHLY', 'ANNUAL')),
  amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (amount_paise >= 0),
  annual_discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 0.00
    CHECK (annual_discount_pct >= 0 AND annual_discount_pct <= 100),
  tax_configuration JSONB NOT NULL DEFAULT '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  feature_configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  usage_limit_configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  grace_restricted_features JSONB NOT NULL DEFAULT '[]'::jsonb,
  published_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (published_status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
  published_at TIMESTAMPTZ NULL,
  published_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_subscription_plan_versions_plan_freq_ver
    UNIQUE (plan_id, billing_frequency, version_number)
);

CREATE INDEX IF NOT EXISTS idx_subscription_plan_versions_lookup
  ON public.subscription_plan_versions (plan_id, billing_frequency, published_status, version_number DESC);

-- Enforce immutability of published plan versions at the database layer
CREATE OR REPLACE FUNCTION public.trg_fn_subscription_plan_version_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.published_status = 'PUBLISHED' THEN
    IF NEW.plan_id IS DISTINCT FROM OLD.plan_id
      OR NEW.version_number IS DISTINCT FROM OLD.version_number
      OR NEW.effective_from IS DISTINCT FROM OLD.effective_from
      OR NEW.currency IS DISTINCT FROM OLD.currency
      OR NEW.billing_frequency IS DISTINCT FROM OLD.billing_frequency
      OR NEW.amount_paise IS DISTINCT FROM OLD.amount_paise
      OR NEW.annual_discount_pct IS DISTINCT FROM OLD.annual_discount_pct
      OR NEW.tax_configuration IS DISTINCT FROM OLD.tax_configuration
      OR NEW.feature_configuration IS DISTINCT FROM OLD.feature_configuration
      OR NEW.usage_limit_configuration IS DISTINCT FROM OLD.usage_limit_configuration
      OR NEW.grace_restricted_features IS DISTINCT FROM OLD.grace_restricted_features
      OR (NEW.published_status NOT IN ('PUBLISHED', 'ARCHIVED'))
    THEN
      RAISE EXCEPTION 'ERR_PLAN_VERSION_IMMUTABLE: Published subscription plan version % cannot be mutated; create a new version instead.', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_subscription_plan_versions_immutable ON public.subscription_plan_versions;
CREATE TRIGGER trg_subscription_plan_versions_immutable
  BEFORE UPDATE ON public.subscription_plan_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_subscription_plan_version_immutable();

-- 4. SUBSCRIPTION PROMOTIONS (Admin-configured discount codes)
CREATE TABLE IF NOT EXISTS public.subscription_promotions (
  id UUID PRIMARY KEY,
  promotion_code VARCHAR(48) NOT NULL UNIQUE,
  description TEXT NULL,
  discount_type VARCHAR(24) NOT NULL
    CHECK (discount_type IN ('PERCENTAGE', 'FIXED_PAISE')),
  discount_value BIGINT NOT NULL CHECK (discount_value > 0),
  applicable_plan_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  start_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  end_at TIMESTAMPTZ NULL,
  usage_limit INTEGER NULL CHECK (usage_limit IS NULL OR usage_limit > 0),
  current_redemptions INTEGER NOT NULL DEFAULT 0 CHECK (current_redemptions >= 0),
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'PAUSED', 'EXPIRED', 'ARCHIVED')),
  created_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_subscription_promotions_pct_bound CHECK (
    discount_type <> 'PERCENTAGE' OR (discount_value >= 1 AND discount_value <= 100)
  )
);

-- 5. TENANT SUBSCRIPTIONS (Tenant-Level Ownership, RLS Enabled & Forced)
CREATE TABLE IF NOT EXISTS public.tenant_subscriptions (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  plan_version_id UUID NOT NULL REFERENCES public.subscription_plan_versions(id) ON DELETE RESTRICT,
  subscription_status VARCHAR(24) NOT NULL
    CHECK (subscription_status IN (
      'TRIAL',
      'ACTIVE',
      'PAYMENT_PENDING',
      'GRACE_PERIOD',
      'EXPIRED',
      'SUSPENDED',
      'CANCELLED'
    )),
  billing_frequency VARCHAR(16) NOT NULL
    CHECK (billing_frequency IN ('FREE', 'MONTHLY', 'ANNUAL')),
  contracted_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (contracted_amount_paise >= 0),
  contracted_currency VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (contracted_currency IN ('INR')),
  is_complimentary BOOLEAN NOT NULL DEFAULT FALSE,
  complimentary_reason TEXT NULL,
  complimentary_approved_by_user_id UUID NULL,
  applied_promotion_id UUID NULL REFERENCES public.subscription_promotions(id) ON DELETE RESTRICT,
  trial_started_at TIMESTAMPTZ NULL,
  trial_ends_at TIMESTAMPTZ NULL,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  current_period_end TIMESTAMPTZ NULL,
  next_billing_at TIMESTAMPTZ NULL,
  grace_period_ends_at TIMESTAMPTZ NULL,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  cancelled_at TIMESTAMPTZ NULL,
  cancellation_effective_at TIMESTAMPTZ NULL,
  cancellation_reason TEXT NULL,
  suspended_at TIMESTAMPTZ NULL,
  suspension_reason TEXT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_tenant_subscriptions_tenant_id UNIQUE (tenant_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_subscriptions_one_primary_active
  ON public.tenant_subscriptions (tenant_id)
  WHERE is_primary = TRUE
    AND subscription_status IN ('TRIAL', 'ACTIVE', 'PAYMENT_PENDING', 'GRACE_PERIOD', 'SUSPENDED');

CREATE INDEX IF NOT EXISTS idx_tenant_subscriptions_tenant_status
  ON public.tenant_subscriptions (tenant_id, subscription_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_subscriptions_plan_status
  ON public.tenant_subscriptions (plan_id, subscription_status);

-- 6. SUBSCRIPTION INVOICES (Strictly separate from marketplace order ledgers)
CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL,
  plan_version_id UUID NOT NULL REFERENCES public.subscription_plan_versions(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(64) NOT NULL UNIQUE,
  invoice_status VARCHAR(24) NOT NULL
    CHECK (invoice_status IN (
      'DRAFT',
      'OPEN',
      'PAID',
      'VOID',
      'UNCOLLECTIBLE',
      'CREDITED',
      'REFUNDED'
    )),
  billing_frequency VARCHAR(16) NOT NULL
    CHECK (billing_frequency IN ('FREE', 'MONTHLY', 'ANNUAL')),
  subtotal_paise BIGINT NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise BIGINT NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  credit_adjustment_paise BIGINT NOT NULL DEFAULT 0 CHECK (credit_adjustment_paise >= 0),
  taxable_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (taxable_amount_paise >= 0),
  tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  tax_breakdown_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_paise BIGINT NOT NULL CHECK (total_paise >= 0),
  currency VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR')),
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end TIMESTAMPTZ NOT NULL,
  due_date TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ NULL,
  idempotency_key VARCHAR(128) NULL,
  is_sandbox_invoice BOOLEAN NOT NULL DEFAULT TRUE,
  promotion_code VARCHAR(48) NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_subscription_invoices_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_subscription_invoices_sub FOREIGN KEY (tenant_id, subscription_id)
    REFERENCES public.tenant_subscriptions(tenant_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_invoices_tenant_idem
  ON public.subscription_invoices (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_tenant_created
  ON public.subscription_invoices (tenant_id, created_at DESC);

-- 7. SUBSCRIPTION PAYMENTS (Reuses GC-10/GC-12 payment adapters; never stores card/bank credentials)
CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL,
  invoice_id UUID NOT NULL,
  payment_provider VARCHAR(48) NOT NULL,
  execution_mode VARCHAR(24) NOT NULL DEFAULT 'SANDBOX_MOCK'
    CHECK (execution_mode IN ('SANDBOX_MOCK', 'MANUAL_ADMIN', 'LIVE_GATEWAY')),
  payment_method VARCHAR(32) NOT NULL DEFAULT 'UPI',
  provider_order_id VARCHAR(128) NULL,
  provider_reference VARCHAR(128) NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  currency VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR')),
  payment_status VARCHAR(24) NOT NULL
    CHECK (payment_status IN (
      'INITIATED',
      'PENDING',
      'CONFIRMED',
      'FAILED',
      'CANCELLED',
      'REFUNDED'
    )),
  idempotency_key VARCHAR(128) NOT NULL,
  receipt_number VARCHAR(64) NULL UNIQUE,
  failure_code VARCHAR(64) NULL,
  failure_reason TEXT NULL,
  is_sandbox_payment BOOLEAN NOT NULL DEFAULT TRUE,
  sanitized_provider_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  payment_confirmed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_subscription_payments_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_subscription_payments_tenant_idem UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT fk_subscription_payments_sub FOREIGN KEY (tenant_id, subscription_id)
    REFERENCES public.tenant_subscriptions(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_subscription_payments_inv FOREIGN KEY (tenant_id, invoice_id)
    REFERENCES public.subscription_invoices(tenant_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_payments_provider_ref
  ON public.subscription_payments (payment_provider, provider_reference)
  WHERE provider_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subscription_payments_tenant_created
  ON public.subscription_payments (tenant_id, created_at DESC);

-- 8. SUBSCRIPTION PAYMENT WEBHOOK EVENTS (Atomic Deduplication & Audit)
CREATE TABLE IF NOT EXISTS public.subscription_payment_webhook_events (
  id UUID PRIMARY KEY,
  provider VARCHAR(48) NOT NULL,
  provider_event_id VARCHAR(160) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  subscription_payment_id UUID NULL,
  signature_verified BOOLEAN NOT NULL,
  payload_sha256 CHAR(64) NOT NULL,
  processing_status VARCHAR(32) NOT NULL
    CHECK (processing_status IN ('PROCESSED', 'DUPLICATE_IGNORED', 'REJECTED_SIGNATURE', 'FAILED')),
  sanitized_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_subscription_webhook_provider_event UNIQUE (provider, provider_event_id)
);

-- 9. SUBSCRIPTION ENTITLEMENTS (Tenant-Scoped Effective Grants & Overrides)
CREATE TABLE IF NOT EXISTS public.subscription_entitlements (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL,
  feature_code VARCHAR(64) NOT NULL,
  entitlement_value JSONB NOT NULL,
  source VARCHAR(32) NOT NULL
    CHECK (source IN ('PLAN_VERSION', 'ADMIN_OVERRIDE', 'COMPLIMENTARY', 'PROMOTION')),
  effective_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  effective_until TIMESTAMPTZ NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fk_subscription_entitlements_sub FOREIGN KEY (tenant_id, subscription_id)
    REFERENCES public.tenant_subscriptions(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_subscription_entitlements_lookup
  ON public.subscription_entitlements (tenant_id, feature_code, status);

-- 10. SUBSCRIPTION USAGE COUNTERS (Non-negative Transactional Counters)
CREATE TABLE IF NOT EXISTS public.subscription_usage_counters (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  feature_code VARCHAR(64) NOT NULL,
  usage_period VARCHAR(32) NOT NULL,
  current_usage BIGINT NOT NULL DEFAULT 0 CHECK (current_usage >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_subscription_usage_tenant_feature_period
    UNIQUE (tenant_id, feature_code, usage_period)
);

-- 11. SUBSCRIPTION EVENTS (Immutable Audit Trail, RLS Enabled & Forced)
CREATE TABLE IF NOT EXISTS public.subscription_events (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  previous_status VARCHAR(24) NULL,
  new_status VARCHAR(24) NULL,
  actor_user_id UUID NULL,
  actor_role VARCHAR(32) NOT NULL DEFAULT 'TENANT_USER',
  event_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fk_subscription_events_sub FOREIGN KEY (tenant_id, subscription_id)
    REFERENCES public.tenant_subscriptions(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_subscription_events_tenant_sub
  ON public.subscription_events (tenant_id, subscription_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.trg_fn_subscription_events_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ERR_SUBSCRIPTION_EVENT_IMMUTABLE: Subscription audit events are append-only and cannot be updated or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_subscription_events_immutable ON public.subscription_events;
CREATE TRIGGER trg_subscription_events_immutable
  BEFORE UPDATE OR DELETE ON public.subscription_events
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_subscription_events_immutable();

-- 12. SUBSCRIPTION TRIAL HISTORY (Tenant-level trial eligibility & audited exceptions)
CREATE TABLE IF NOT EXISTS public.subscription_trial_history (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  subscription_id UUID NULL,
  trial_started_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  trial_ends_at TIMESTAMPTZ NOT NULL,
  trial_status VARCHAR(24) NOT NULL
    CHECK (trial_status IN ('ACTIVE', 'CONVERTED', 'EXPIRED', 'CANCELLED', 'REVOKED')),
  is_admin_exception BOOLEAN NOT NULL DEFAULT FALSE,
  exception_reason TEXT NULL,
  exception_approved_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fk_subscription_trial_history_sub FOREIGN KEY (tenant_id, subscription_id)
    REFERENCES public.tenant_subscriptions(tenant_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_trial_history_one_standard_per_plan
  ON public.subscription_trial_history (tenant_id, plan_id)
  WHERE is_admin_exception = FALSE;

CREATE INDEX IF NOT EXISTS idx_subscription_trial_history_tenant_plan
  ON public.subscription_trial_history (tenant_id, plan_id, trial_started_at DESC);

-- 13. ENABLE AND FORCE ROW-LEVEL SECURITY ON ALL TENANT-OWNED GC-17 TABLES
ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_subscriptions_isolation ON public.tenant_subscriptions;
CREATE POLICY rls_tenant_subscriptions_isolation ON public.tenant_subscriptions
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_invoices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_subscription_invoices_isolation ON public.subscription_invoices;
CREATE POLICY rls_subscription_invoices_isolation ON public.subscription_invoices
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_subscription_payments_isolation ON public.subscription_payments;
CREATE POLICY rls_subscription_payments_isolation ON public.subscription_payments
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.subscription_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_entitlements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_subscription_entitlements_isolation ON public.subscription_entitlements;
CREATE POLICY rls_subscription_entitlements_isolation ON public.subscription_entitlements
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.subscription_usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_usage_counters FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_subscription_usage_counters_isolation ON public.subscription_usage_counters;
CREATE POLICY rls_subscription_usage_counters_isolation ON public.subscription_usage_counters
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_subscription_events_isolation ON public.subscription_events;
CREATE POLICY rls_subscription_events_isolation ON public.subscription_events
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.subscription_trial_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_trial_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_subscription_trial_history_isolation ON public.subscription_trial_history;
CREATE POLICY rls_subscription_trial_history_isolation ON public.subscription_trial_history
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- 14. LEAST-PRIVILEGE GRANTS TO argon_app_user
-- Note: Catalog tables (subscription_plans, subscription_plan_versions, subscription_promotions)
-- are read-only for regular tenant sessions; admin mutations execute via authorized service routines.
GRANT SELECT ON public.subscription_plans TO argon_app_user;
GRANT SELECT ON public.subscription_plan_versions TO argon_app_user;
GRANT SELECT ON public.subscription_promotions TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.tenant_subscriptions TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.subscription_invoices TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.subscription_payments TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.subscription_entitlements TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.subscription_usage_counters TO argon_app_user;
GRANT SELECT, INSERT ON public.subscription_events TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.subscription_trial_history TO argon_app_user;

-- 15. CONTROLLED SECURITY DEFINER ROUTINES (Strictly scoped to GC-17 subscription tables only;
--     NEVER grant platform admins unrestricted access to tenant farm/plot/crop/order data)

-- 15A. Idempotent Subscription Notification Dispatcher
CREATE OR REPLACE FUNCTION public.app_gc17_insert_idempotent_notification(
  p_id UUID,
  p_recipient_tenant_id UUID,
  p_recipient_user_id UUID,
  p_recipient_role VARCHAR,
  p_notification_type VARCHAR,
  p_entity_type VARCHAR,
  p_entity_id UUID,
  p_title_key VARCHAR,
  p_body_key VARCHAR,
  p_localized_title_json JSONB,
  p_localized_body_json JSONB,
  p_preview_text VARCHAR,
  p_dedup_key VARCHAR
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows INTEGER := 0;
BEGIN
  PERFORM set_config('app.current_tenant_id', p_recipient_tenant_id::TEXT, true);
  INSERT INTO public.in_app_notifications (
    id, recipient_tenant_id, recipient_user_id, recipient_role,
    notification_type, entity_type, entity_id,
    title_key, body_key, localized_title_json, localized_body_json,
    preview_text, channel_dispatch_status_json, dedup_key
  ) VALUES (
    p_id, p_recipient_tenant_id, p_recipient_user_id, p_recipient_role,
    p_notification_type, p_entity_type, p_entity_id,
    p_title_key, p_body_key,
    COALESCE(p_localized_title_json, '{}'::jsonb),
    COALESCE(p_localized_body_json, '{}'::jsonb),
    p_preview_text,
    '{"inApp":"DELIVERED"}'::jsonb,
    p_dedup_key
  )
  ON CONFLICT (recipient_tenant_id, dedup_key) WHERE dedup_key IS NOT NULL
  DO NOTHING;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_insert_idempotent_notification(
  UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, JSONB, JSONB, VARCHAR, VARCHAR
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_insert_idempotent_notification(
  UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, JSONB, JSONB, VARCHAR, VARCHAR
) TO argon_app_user;

-- 15B. Admin Plan Catalog Upsert / Publish / Archive Routine (only invoked after backend verifies Platform Admin RBAC)
CREATE OR REPLACE FUNCTION public.app_gc17_admin_upsert_plan(
  p_id UUID,
  p_plan_code VARCHAR,
  p_plan_name VARCHAR,
  p_localized_names_json JSONB,
  p_customer_category VARCHAR,
  p_description TEXT,
  p_localized_descriptions_json JSONB,
  p_status VARCHAR,
  p_display_order INTEGER,
  p_trial_days INTEGER,
  p_trial_eligible BOOLEAN,
  p_is_free_plan BOOLEAN,
  p_grace_period_days INTEGER,
  p_actor_user_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.subscription_plans (
    id, plan_code, plan_name, localized_names_json, customer_category,
    description, localized_descriptions_json, status, display_order,
    trial_days, trial_eligible, is_free_plan, grace_period_days,
    created_by_user_id, updated_at
  ) VALUES (
    p_id, p_plan_code, p_plan_name, COALESCE(p_localized_names_json, '{}'::jsonb),
    p_customer_category, p_description, COALESCE(p_localized_descriptions_json, '{}'::jsonb),
    p_status, p_display_order, p_trial_days, p_trial_eligible, p_is_free_plan,
    p_grace_period_days, p_actor_user_id, clock_timestamp()
  )
  ON CONFLICT (id) DO UPDATE SET
    plan_name = EXCLUDED.plan_name,
    localized_names_json = EXCLUDED.localized_names_json,
    customer_category = EXCLUDED.customer_category,
    description = EXCLUDED.description,
    localized_descriptions_json = EXCLUDED.localized_descriptions_json,
    status = EXCLUDED.status,
    display_order = EXCLUDED.display_order,
    trial_days = EXCLUDED.trial_days,
    trial_eligible = EXCLUDED.trial_eligible,
    is_free_plan = EXCLUDED.is_free_plan,
    grace_period_days = EXCLUDED.grace_period_days,
    updated_at = clock_timestamp();
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_upsert_plan(
  UUID, VARCHAR, VARCHAR, JSONB, VARCHAR, TEXT, JSONB, VARCHAR, INTEGER, INTEGER, BOOLEAN, BOOLEAN, INTEGER, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_upsert_plan(
  UUID, VARCHAR, VARCHAR, JSONB, VARCHAR, TEXT, JSONB, VARCHAR, INTEGER, INTEGER, BOOLEAN, BOOLEAN, INTEGER, UUID
) TO argon_app_user;

-- 15C. Admin Plan Version Create / Update Draft / Publish Routine
CREATE OR REPLACE FUNCTION public.app_gc17_admin_upsert_plan_version(
  p_id UUID,
  p_plan_id UUID,
  p_version_number INTEGER,
  p_effective_from TIMESTAMPTZ,
  p_effective_until TIMESTAMPTZ,
  p_currency VARCHAR,
  p_billing_frequency VARCHAR,
  p_amount_paise BIGINT,
  p_annual_discount_pct NUMERIC,
  p_tax_configuration JSONB,
  p_feature_configuration JSONB,
  p_usage_limit_configuration JSONB,
  p_grace_restricted_features JSONB,
  p_published_status VARCHAR,
  p_published_at TIMESTAMPTZ,
  p_published_by_user_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.subscription_plan_versions (
    id, plan_id, version_number, effective_from, effective_until,
    currency, billing_frequency, amount_paise, annual_discount_pct,
    tax_configuration, feature_configuration, usage_limit_configuration,
    grace_restricted_features, published_status, published_at, published_by_user_id
  ) VALUES (
    p_id, p_plan_id, p_version_number, COALESCE(p_effective_from, clock_timestamp()), p_effective_until,
    p_currency, p_billing_frequency, p_amount_paise, COALESCE(p_annual_discount_pct, 0),
    COALESCE(p_tax_configuration, '{}'::jsonb),
    COALESCE(p_feature_configuration, '{}'::jsonb),
    COALESCE(p_usage_limit_configuration, '{}'::jsonb),
    COALESCE(p_grace_restricted_features, '[]'::jsonb),
    p_published_status, p_published_at, p_published_by_user_id
  )
  ON CONFLICT (id) DO UPDATE SET
    effective_from = EXCLUDED.effective_from,
    effective_until = EXCLUDED.effective_until,
    amount_paise = EXCLUDED.amount_paise,
    annual_discount_pct = EXCLUDED.annual_discount_pct,
    tax_configuration = EXCLUDED.tax_configuration,
    feature_configuration = EXCLUDED.feature_configuration,
    usage_limit_configuration = EXCLUDED.usage_limit_configuration,
    grace_restricted_features = EXCLUDED.grace_restricted_features,
    published_status = EXCLUDED.published_status,
    published_at = EXCLUDED.published_at,
    published_by_user_id = EXCLUDED.published_by_user_id;
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_upsert_plan_version(
  UUID, UUID, INTEGER, TIMESTAMPTZ, TIMESTAMPTZ, VARCHAR, VARCHAR, BIGINT, NUMERIC, JSONB, JSONB, JSONB, JSONB, VARCHAR, TIMESTAMPTZ, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_upsert_plan_version(
  UUID, UUID, INTEGER, TIMESTAMPTZ, TIMESTAMPTZ, VARCHAR, VARCHAR, BIGINT, NUMERIC, JSONB, JSONB, JSONB, JSONB, VARCHAR, TIMESTAMPTZ, UUID
) TO argon_app_user;

-- 15D. Admin Promotion Upsert & Atomic Redemption Counter
CREATE OR REPLACE FUNCTION public.app_gc17_admin_upsert_promotion(
  p_id UUID,
  p_promotion_code VARCHAR,
  p_description TEXT,
  p_discount_type VARCHAR,
  p_discount_value BIGINT,
  p_applicable_plan_ids JSONB,
  p_start_at TIMESTAMPTZ,
  p_end_at TIMESTAMPTZ,
  p_usage_limit INTEGER,
  p_status VARCHAR,
  p_actor_user_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.subscription_promotions (
    id, promotion_code, description, discount_type, discount_value,
    applicable_plan_ids, start_at, end_at, usage_limit, status,
    created_by_user_id, updated_at
  ) VALUES (
    p_id, UPPER(TRIM(p_promotion_code)), p_description, p_discount_type, p_discount_value,
    COALESCE(p_applicable_plan_ids, '[]'::jsonb), COALESCE(p_start_at, clock_timestamp()),
    p_end_at, p_usage_limit, p_status, p_actor_user_id, clock_timestamp()
  )
  ON CONFLICT (id) DO UPDATE SET
    description = EXCLUDED.description,
    discount_type = EXCLUDED.discount_type,
    discount_value = EXCLUDED.discount_value,
    applicable_plan_ids = EXCLUDED.applicable_plan_ids,
    start_at = EXCLUDED.start_at,
    end_at = EXCLUDED.end_at,
    usage_limit = EXCLUDED.usage_limit,
    status = EXCLUDED.status,
    updated_at = clock_timestamp();
  RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_upsert_promotion(
  UUID, VARCHAR, TEXT, VARCHAR, BIGINT, JSONB, TIMESTAMPTZ, TIMESTAMPTZ, INTEGER, VARCHAR, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_upsert_promotion(
  UUID, VARCHAR, TEXT, VARCHAR, BIGINT, JSONB, TIMESTAMPTZ, TIMESTAMPTZ, INTEGER, VARCHAR, UUID
) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc17_increment_promotion_redemption(
  p_promotion_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated INTEGER := 0;
BEGIN
  UPDATE public.subscription_promotions
  SET current_redemptions = current_redemptions + 1,
      updated_at = clock_timestamp()
  WHERE id = p_promotion_id
    AND status = 'ACTIVE'
    AND (usage_limit IS NULL OR current_redemptions < usage_limit);
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_increment_promotion_redemption(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_increment_promotion_redemption(UUID) TO argon_app_user;

-- 15E. Admin Read-Only Subscription List & Lookup (Strictly subscription metadata; ZERO tenant farm/crop/order data)
CREATE OR REPLACE FUNCTION public.app_gc17_admin_resolve_subscription_tenant(
  p_subscription_id UUID
)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT tenant_id
  FROM public.tenant_subscriptions
  WHERE id = p_subscription_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_resolve_subscription_tenant(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_resolve_subscription_tenant(UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc17_admin_list_subscriptions(
  p_status VARCHAR DEFAULT NULL,
  p_plan_code VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  subscription_id UUID,
  tenant_id UUID,
  tenant_code VARCHAR,
  tenant_display_name VARCHAR,
  plan_id UUID,
  plan_code VARCHAR,
  plan_name VARCHAR,
  customer_category VARCHAR,
  plan_version_id UUID,
  version_number INTEGER,
  subscription_status VARCHAR,
  billing_frequency VARCHAR,
  contracted_amount_paise BIGINT,
  contracted_currency VARCHAR,
  is_complimentary BOOLEAN,
  trial_started_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  next_billing_at TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN,
  cancelled_at TIMESTAMPTZ,
  cancellation_effective_at TIMESTAMPTZ,
  suspended_at TIMESTAMPTZ,
  suspension_reason TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    ts.id AS subscription_id,
    ts.tenant_id,
    t.tenant_code,
    t.display_name AS tenant_display_name,
    ts.plan_id,
    sp.plan_code,
    sp.plan_name,
    sp.customer_category,
    ts.plan_version_id,
    spv.version_number,
    ts.subscription_status,
    ts.billing_frequency,
    ts.contracted_amount_paise,
    ts.contracted_currency,
    ts.is_complimentary,
    ts.trial_started_at,
    ts.trial_ends_at,
    ts.current_period_start,
    ts.current_period_end,
    ts.next_billing_at,
    ts.cancel_at_period_end,
    ts.cancelled_at,
    ts.cancellation_effective_at,
    ts.suspended_at,
    ts.suspension_reason,
    ts.created_at,
    ts.updated_at
  FROM public.tenant_subscriptions ts
  INNER JOIN public.tenants t ON t.id = ts.tenant_id
  INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
  INNER JOIN public.subscription_plan_versions spv ON spv.id = ts.plan_version_id
  WHERE (p_status IS NULL OR ts.subscription_status = p_status)
    AND (p_plan_code IS NULL OR sp.plan_code = p_plan_code)
  ORDER BY ts.updated_at DESC, ts.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_list_subscriptions(VARCHAR, VARCHAR, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_list_subscriptions(VARCHAR, VARCHAR, INTEGER, INTEGER) TO argon_app_user;

-- 15F. Admin Aggregate SaaS Subscription Analytics (Strictly distinguishes live collected revenue vs sandbox vs contracted value; never counts trials as paid revenue)
CREATE OR REPLACE FUNCTION public.app_gc17_admin_subscription_analytics()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'tenantsByPlan', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'planCode', sub.plan_code,
        'planName', sub.plan_name,
        'customerCategory', sub.customer_category,
        'totalTenants', sub.total_tenants,
        'activeTenants', sub.active_tenants,
        'trialTenants', sub.trial_tenants
      ) ORDER BY sub.display_order ASC)
      FROM (
        SELECT
          sp.plan_code,
          sp.plan_name,
          sp.customer_category,
          sp.display_order,
          COUNT(ts.id)::INT AS total_tenants,
          COUNT(ts.id) FILTER (WHERE ts.subscription_status = 'ACTIVE')::INT AS active_tenants,
          COUNT(ts.id) FILTER (WHERE ts.subscription_status = 'TRIAL')::INT AS trial_tenants
        FROM public.subscription_plans sp
        LEFT JOIN public.tenant_subscriptions ts
          ON ts.plan_id = sp.id AND ts.is_primary = TRUE
        GROUP BY sp.id, sp.plan_code, sp.plan_name, sp.customer_category, sp.display_order
      ) sub
    ), '[]'::jsonb),
    'freeSubscriptionsCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions ts
      INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
      WHERE ts.is_primary = TRUE
        AND ts.subscription_status = 'ACTIVE'
        AND (sp.is_free_plan = TRUE OR ts.contracted_amount_paise = 0)
    ),
    'paidActiveSubscriptionsCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions ts
      INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
      WHERE ts.is_primary = TRUE
        AND ts.subscription_status = 'ACTIVE'
        AND sp.is_free_plan = FALSE
        AND ts.is_complimentary = FALSE
        AND ts.contracted_amount_paise > 0
    ),
    'complimentarySubscriptionsCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions ts
      WHERE ts.is_primary = TRUE
        AND ts.subscription_status = 'ACTIVE'
        AND ts.is_complimentary = TRUE
    ),
    'activeTrialsCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions ts
      WHERE ts.is_primary = TRUE AND ts.subscription_status = 'TRIAL'
    ),
    'totalTrialsStartedCount', (
      SELECT COUNT(*)::INT FROM public.subscription_trial_history
    ),
    'trialsConvertedCount', (
      SELECT COUNT(*)::INT
      FROM public.subscription_trial_history
      WHERE trial_status = 'CONVERTED'
    ),
    'contractedMrrPaise', COALESCE((
      SELECT SUM(
        CASE
          WHEN ts.billing_frequency = 'MONTHLY' THEN ts.contracted_amount_paise
          WHEN ts.billing_frequency = 'ANNUAL' THEN ROUND(ts.contracted_amount_paise::NUMERIC / 12.0)::BIGINT
          ELSE 0
        END
      )::BIGINT
      FROM public.tenant_subscriptions ts
      INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
      WHERE ts.is_primary = TRUE
        AND ts.subscription_status = 'ACTIVE'
        AND sp.is_free_plan = FALSE
        AND ts.is_complimentary = FALSE
        AND ts.contracted_amount_paise > 0
    ), 0),
    'contractedArrPaise', COALESCE((
      SELECT SUM(
        CASE
          WHEN ts.billing_frequency = 'ANNUAL' THEN ts.contracted_amount_paise
          WHEN ts.billing_frequency = 'MONTHLY' THEN ts.contracted_amount_paise * 12
          ELSE 0
        END
      )::BIGINT
      FROM public.tenant_subscriptions ts
      INNER JOIN public.subscription_plans sp ON sp.id = ts.plan_id
      WHERE ts.is_primary = TRUE
        AND ts.subscription_status = 'ACTIVE'
        AND sp.is_free_plan = FALSE
        AND ts.is_complimentary = FALSE
        AND ts.contracted_amount_paise > 0
    ), 0),
    'actualCollectedLiveRevenuePaise', COALESCE((
      SELECT SUM(amount_paise)::BIGINT
      FROM public.subscription_payments
      WHERE payment_status = 'CONFIRMED'
        AND is_sandbox_payment = FALSE
        AND execution_mode = 'LIVE_GATEWAY'
    ), 0),
    'sandboxConfirmedPaymentsPaise', COALESCE((
      SELECT SUM(amount_paise)::BIGINT
      FROM public.subscription_payments
      WHERE payment_status = 'CONFIRMED'
        AND is_sandbox_payment = TRUE
    ), 0),
    'sandboxConfirmedPaymentsCount', (
      SELECT COUNT(*)::INT
      FROM public.subscription_payments
      WHERE payment_status = 'CONFIRMED'
        AND is_sandbox_payment = TRUE
    ),
    'monthlyBillingCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions
      WHERE is_primary = TRUE AND subscription_status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD') AND billing_frequency = 'MONTHLY'
    ),
    'annualBillingCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions
      WHERE is_primary = TRUE AND subscription_status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD') AND billing_frequency = 'ANNUAL'
    ),
    'cancellationsCount', (
      SELECT COUNT(*)::INT
      FROM public.tenant_subscriptions
      WHERE subscription_status = 'CANCELLED' OR cancel_at_period_end = TRUE
    ),
    'failedPaymentsCount', (
      SELECT COUNT(*)::INT
      FROM public.subscription_payments
      WHERE payment_status = 'FAILED'
    ),
    'renewalsCompletedCount', (
      SELECT COUNT(*)::INT
      FROM public.subscription_events
      WHERE event_type = 'RENEWAL_COMPLETED'
    ),
    'usageDistribution', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'featureCode', u.feature_code,
        'tenantsTracked', u.tenants_tracked,
        'totalUsage', u.total_usage
      ) ORDER BY u.feature_code ASC)
      FROM (
        SELECT
          feature_code,
          COUNT(DISTINCT tenant_id)::INT AS tenants_tracked,
          COALESCE(SUM(current_usage), 0)::BIGINT AS total_usage
        FROM public.subscription_usage_counters
        GROUP BY feature_code
      ) u
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_subscription_analytics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_subscription_analytics() TO argon_app_user;

-- 15G. Signed Subscription Webhook Atomic Event Recording & Payment Resolution
CREATE OR REPLACE FUNCTION public.app_gc17_webhook_record_and_lookup(
  p_event_id UUID,
  p_provider VARCHAR,
  p_provider_event_id VARCHAR,
  p_event_type VARCHAR,
  p_signature_verified BOOLEAN,
  p_payload_sha256 CHAR(64),
  p_sanitized_payload_json JSONB,
  p_provider_reference VARCHAR,
  p_provider_order_id VARCHAR,
  p_subscription_payment_id UUID DEFAULT NULL
)
RETURNS TABLE (
  is_duplicate BOOLEAN,
  tenant_id UUID,
  subscription_id UUID,
  invoice_id UUID,
  payment_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inserted INTEGER := 0;
  v_tenant_id UUID;
  v_sub_id UUID;
  v_inv_id UUID;
  v_pay_id UUID;
BEGIN
  -- Lookup matching payment by explicit id, provider_reference, or provider_order_id
  SELECT sp.tenant_id, sp.subscription_id, sp.invoice_id, sp.id
  INTO v_tenant_id, v_sub_id, v_inv_id, v_pay_id
  FROM public.subscription_payments sp
  WHERE (p_subscription_payment_id IS NOT NULL AND sp.id = p_subscription_payment_id)
     OR (p_provider_reference IS NOT NULL AND sp.provider_reference = p_provider_reference)
     OR (p_provider_order_id IS NOT NULL AND sp.provider_order_id = p_provider_order_id)
  ORDER BY sp.created_at DESC
  LIMIT 1;

  INSERT INTO public.subscription_payment_webhook_events (
    id, provider, provider_event_id, event_type,
    tenant_id, subscription_payment_id, signature_verified,
    payload_sha256, processing_status, sanitized_payload_json
  ) VALUES (
    p_event_id, p_provider, p_provider_event_id, p_event_type,
    v_tenant_id, v_pay_id, p_signature_verified,
    p_payload_sha256,
    CASE WHEN p_signature_verified THEN 'PROCESSED' ELSE 'REJECTED_SIGNATURE' END,
    COALESCE(p_sanitized_payload_json, '{}'::jsonb)
  )
  ON CONFLICT (provider, provider_event_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN QUERY SELECT TRUE, v_tenant_id, v_sub_id, v_inv_id, v_pay_id;
    RETURN;
  END IF;

  RETURN QUERY SELECT FALSE, v_tenant_id, v_sub_id, v_inv_id, v_pay_id;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_webhook_record_and_lookup(
  UUID, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, CHAR(64), JSONB, VARCHAR, VARCHAR, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_webhook_record_and_lookup(
  UUID, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, CHAR(64), JSONB, VARCHAR, VARCHAR, UUID
) TO argon_app_user;

-- 15H. Admin lookup of primary active user for a tenant (strictly returns user_id & primary_role for notification delivery)
CREATE OR REPLACE FUNCTION public.app_gc17_lookup_tenant_primary_user(
  p_tenant_id UUID
)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id
  FROM public.user_accounts u
  WHERE u.tenant_id = p_tenant_id
    AND u.account_lifecycle_status = 'ACTIVE'
  ORDER BY u.created_at ASC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc17_lookup_tenant_primary_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_lookup_tenant_primary_user(UUID) TO argon_app_user;

-- 15I. Admin view of failed payment events & webhook events (sanitized metadata only, zero credentials)
CREATE OR REPLACE FUNCTION public.app_gc17_admin_list_failed_payments(
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  payment_id UUID,
  tenant_id UUID,
  subscription_id UUID,
  invoice_id UUID,
  payment_provider VARCHAR,
  execution_mode VARCHAR,
  amount_paise BIGINT,
  currency VARCHAR,
  payment_status VARCHAR,
  failure_code VARCHAR,
  failure_reason TEXT,
  is_sandbox_payment BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    id AS payment_id,
    tenant_id,
    subscription_id,
    invoice_id,
    payment_provider,
    execution_mode,
    amount_paise,
    currency,
    payment_status,
    failure_code,
    failure_reason,
    is_sandbox_payment,
    created_at
  FROM public.subscription_payments
  WHERE payment_status = 'FAILED'
  ORDER BY created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
$$;

REVOKE ALL ON FUNCTION public.app_gc17_admin_list_failed_payments(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc17_admin_list_failed_payments(INTEGER) TO argon_app_user;

-- 16. IDEMPOTENT SEED OF INITIAL 5 SUBSCRIPTION PLANS
-- Policy:
--   * FARMER_FREE is PUBLISHED at 0 paise (INR), requires no payment method.
--   * Paid plans (FARMER_PRO, FPO_GROUP, BUYER_BUSINESS, ESTATE_ENTERPRISE) are seeded
--     as administrator-controlled DRAFT plans with 0 paise placeholder pricing and
--     14-day trial eligibility — no unapproved commercial prices are published.
--   * Only verified, implemented GC-01..GC-16 features are enabled.

INSERT INTO public.subscription_plans (
  id, plan_code, plan_name, localized_names_json, customer_category,
  description, localized_descriptions_json, status, display_order,
  trial_days, trial_eligible, is_free_plan, grace_period_days
) VALUES
(
  '01950000-0017-7000-8000-000000000001'::UUID,
  'FARMER_FREE',
  'Farmer Free',
  '{"en":"Farmer Free","hi":"किसान निःशुल्क (फ्री)","mr":"शेतकरी मोफत (फ्री)"}'::jsonb,
  'INDIVIDUAL_FARMER',
  'Essential digital farm management, parcel & plot records, crop cycles, harvests, and basic produce marketplace access at zero cost.',
  '{"en":"Essential digital farm management, parcel & plot records, crop cycles, harvests, and basic produce marketplace access at zero cost.","hi":"निःशुल्क डिजिटल खेत प्रबंधन, भूमि गट और प्लॉट रिकॉर्ड, फसल चक्र, कटाई और बुनियादी मंडी बिक्री।","mr":"मोफत डिजिटल शेत व्यवस्थापन, ७/१२ गट व प्लॉट नोंदी, पीक चक्र, काढणी आणि मूलभूत बाजार विक्री."}'::jsonb,
  'PUBLISHED',
  10,
  0,
  FALSE,
  TRUE,
  0
),
(
  '01950000-0017-7000-8000-000000000002'::UUID,
  'FARMER_PRO',
  'Farmer Pro',
  '{"en":"Farmer Pro","hi":"किसान प्रो","mr":"शेतकरी प्रो"}'::jsonb,
  'INDIVIDUAL_FARMER',
  'Expanded limits for progressive farmers managing multiple farms, parcels, plots, organic certification evidence, marketplace listings, and analytics.',
  '{"en":"Expanded limits for progressive farmers managing multiple farms, parcels, plots, organic certification evidence, marketplace listings, and analytics.","hi":"अनेक खेतों, प्लॉट, जैविक प्रमाणन साक्ष्य, अधिक मंडी लिस्टिंग और विश्लेषण के लिए उन्नत योजना।","mr":"अनेक शेते, प्लॉट, सेंद्रिय प्रमाणन पुरावे, अधिक बाजार लिस्टिंग आणि विश्लेषणासाठी प्रगत योजना."}'::jsonb,
  'DRAFT',
  20,
  14,
  TRUE,
  FALSE,
  7
),
(
  '01950000-0017-7000-8000-000000000003'::UUID,
  'FPO_GROUP',
  'FPO & Farmer Group',
  '{"en":"FPO & Farmer Group","hi":"एफपीओ और किसान समूह","mr":"एफपीओ आणि शेतकरी गट"}'::jsonb,
  'FPO_FARMER_GROUP',
  'Complete collective operations for FPOs, FPCs and cooperatives: member management, collection centres, aggregation, collective sales, bulk input procurement and member entitlements.',
  '{"en":"Complete collective operations for FPOs, FPCs and cooperatives: member management, collection centres, aggregation, collective sales, bulk input procurement and member entitlements.","hi":"एफपीओ और सहकारी समितियों के लिए सदस्य प्रबंधन, संग्रह केंद्र, सामूहिक बिक्री, थोक कृषि इनपुट खरीद और सदस्य भुगतान।","mr":"एफपीओ व सहकारी संस्थांसाठी सभासद व्यवस्थापन, संकलन केंद्रे, सामूहिक विक्री, घाऊक निविष्ठा खरेदी आणि सभासद हिशोब."}'::jsonb,
  'DRAFT',
  30,
  14,
  TRUE,
  FALSE,
  7
),
(
  '01950000-0017-7000-8000-000000000004'::UUID,
  'BUYER_BUSINESS',
  'Buyer Business',
  '{"en":"Buyer Business","hi":"खरीदार बिज़नेस","mr":"खरेदीदार बिझनेस"}'::jsonb,
  'BUYER_BUSINESS',
  'Multi-location agricultural procurement with supplier discovery, RFQs, quotation negotiation, orders, logistics tracking, and procurement analytics.',
  '{"en":"Multi-location agricultural procurement with supplier discovery, RFQs, quotation negotiation, orders, logistics tracking, and procurement analytics.","hi":"कई स्थानों के लिए आपूर्तिकर्ता खोज, आरएफक्यू, कोटेशन, ऑर्डर और खरीद विश्लेषण।","mr":"अनेक ठिकाणांसाठी पुरवठादार शोध, आरएफक्यू, कोटेशन, ऑर्डर आणि खरेदी विश्लेषण."}'::jsonb,
  'DRAFT',
  40,
  14,
  TRUE,
  FALSE,
  7
),
(
  '01950000-0017-7000-8000-000000000005'::UUID,
  'ESTATE_ENTERPRISE',
  'Estate & Enterprise',
  '{"en":"Estate & Enterprise","hi":"एस्टेट और एंटरप्राइज","mr":"इस्टेट आणि एंटरप्राइझ"}'::jsonb,
  'ESTATE_ENTERPRISE',
  'Multi-farm and multi-location enterprise operations with manager/worker RBAC, consolidated reporting, high quotas, and enterprise data exports.',
  '{"en":"Multi-farm and multi-location enterprise operations with manager/worker RBAC, consolidated reporting, high quotas, and enterprise data exports.","hi":"अनेक खेतों और स्थानों के लिए प्रबंधक व कर्मचारी भूमिकाएं, समेकित रिपोर्ट और एंटरप्राइज निर्यात।","mr":"अनेक शेते व ठिकाणांसाठी व्यवस्थापक व कामगार अधिकार, एकत्रित अहवाल आणि एंटरप्राइझ डेटा निर्यात."}'::jsonb,
  'DRAFT',
  50,
  14,
  TRUE,
  FALSE,
  14
)
ON CONFLICT (plan_code) DO NOTHING;

-- Seed initial plan versions (FARMER_FREE = PUBLISHED at 0 paise; Paid plans = DRAFT with 0 paise awaiting admin approval)
INSERT INTO public.subscription_plan_versions (
  id, plan_id, version_number, currency, billing_frequency, amount_paise,
  annual_discount_pct, tax_configuration, feature_configuration,
  usage_limit_configuration, grace_restricted_features, published_status, published_at
) VALUES
-- FARMER_FREE v1 (PUBLISHED, 0 paise)
(
  '01950000-0017-7100-8000-000000000001'::UUID,
  '01950000-0017-7000-8000-000000000001'::UUID,
  1, 'INR', 'FREE', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":false,"fpo_collective_operations":false,"buyer_multi_location_procurement":false,"enterprise_data_exports":false}'::jsonb,
  '{"max_farms":2,"max_parcels":5,"max_plots":10,"max_active_crop_cycles":10,"max_marketplace_listings":5,"max_fpo_members":0,"max_worker_accounts":3,"max_storage_mb":100,"max_monthly_report_exports":5,"max_business_profiles":1,"max_business_locations":1}'::jsonb,
  '[]'::jsonb,
  'PUBLISHED',
  clock_timestamp()
),
-- FARMER_PRO v1 MONTHLY (DRAFT - admin sets approved INR price before publishing)
(
  '01950000-0017-7100-8000-000000000002'::UUID,
  '01950000-0017-7000-8000-000000000002'::UUID,
  1, 'INR', 'MONTHLY', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":false,"buyer_multi_location_procurement":false,"enterprise_data_exports":false}'::jsonb,
  '{"max_farms":10,"max_parcels":40,"max_plots":100,"max_active_crop_cycles":100,"max_marketplace_listings":50,"max_fpo_members":0,"max_worker_accounts":15,"max_storage_mb":1024,"max_monthly_report_exports":50,"max_business_profiles":1,"max_business_locations":2}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- FARMER_PRO v1 ANNUAL (DRAFT)
(
  '01950000-0017-7100-8000-000000000003'::UUID,
  '01950000-0017-7000-8000-000000000002'::UUID,
  1, 'INR', 'ANNUAL', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":false,"buyer_multi_location_procurement":false,"enterprise_data_exports":false}'::jsonb,
  '{"max_farms":10,"max_parcels":40,"max_plots":100,"max_active_crop_cycles":100,"max_marketplace_listings":50,"max_fpo_members":0,"max_worker_accounts":15,"max_storage_mb":1024,"max_monthly_report_exports":50,"max_business_profiles":1,"max_business_locations":2}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- FPO_GROUP v1 MONTHLY (DRAFT)
(
  '01950000-0017-7100-8000-000000000004'::UUID,
  '01950000-0017-7000-8000-000000000003'::UUID,
  1, 'INR', 'MONTHLY', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":true,"buyer_multi_location_procurement":false,"enterprise_data_exports":true}'::jsonb,
  '{"max_farms":50,"max_parcels":200,"max_plots":500,"max_active_crop_cycles":500,"max_marketplace_listings":200,"max_fpo_members":500,"max_worker_accounts":50,"max_storage_mb":5120,"max_monthly_report_exports":200,"max_business_profiles":2,"max_business_locations":10}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- FPO_GROUP v1 ANNUAL (DRAFT)
(
  '01950000-0017-7100-8000-000000000005'::UUID,
  '01950000-0017-7000-8000-000000000003'::UUID,
  1, 'INR', 'ANNUAL', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":true,"buyer_multi_location_procurement":false,"enterprise_data_exports":true}'::jsonb,
  '{"max_farms":50,"max_parcels":200,"max_plots":500,"max_active_crop_cycles":500,"max_marketplace_listings":200,"max_fpo_members":500,"max_worker_accounts":50,"max_storage_mb":5120,"max_monthly_report_exports":200,"max_business_profiles":2,"max_business_locations":10}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- BUYER_BUSINESS v1 MONTHLY (DRAFT)
(
  '01950000-0017-7100-8000-000000000006'::UUID,
  '01950000-0017-7000-8000-000000000004'::UUID,
  1, 'INR', 'MONTHLY', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":false,"parcel_plot_management":false,"crop_cycle_management":false,"farm_activity_tracking":false,"harvest_records":false,"marketplace_discovery":true,"marketplace_selling":false,"organic_certification_tracking":false,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":false,"buyer_multi_location_procurement":true,"enterprise_data_exports":true}'::jsonb,
  '{"max_farms":0,"max_parcels":0,"max_plots":0,"max_active_crop_cycles":0,"max_marketplace_listings":0,"max_fpo_members":0,"max_worker_accounts":25,"max_storage_mb":2048,"max_monthly_report_exports":150,"max_business_profiles":5,"max_business_locations":20}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- BUYER_BUSINESS v1 ANNUAL (DRAFT)
(
  '01950000-0017-7100-8000-000000000007'::UUID,
  '01950000-0017-7000-8000-000000000004'::UUID,
  1, 'INR', 'ANNUAL', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":false,"parcel_plot_management":false,"crop_cycle_management":false,"farm_activity_tracking":false,"harvest_records":false,"marketplace_discovery":true,"marketplace_selling":false,"organic_certification_tracking":false,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":false,"buyer_multi_location_procurement":true,"enterprise_data_exports":true}'::jsonb,
  '{"max_farms":0,"max_parcels":0,"max_plots":0,"max_active_crop_cycles":0,"max_marketplace_listings":0,"max_fpo_members":0,"max_worker_accounts":25,"max_storage_mb":2048,"max_monthly_report_exports":150,"max_business_profiles":5,"max_business_locations":20}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- ESTATE_ENTERPRISE v1 MONTHLY (DRAFT)
(
  '01950000-0017-7100-8000-000000000008'::UUID,
  '01950000-0017-7000-8000-000000000005'::UUID,
  1, 'INR', 'MONTHLY', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":true,"buyer_multi_location_procurement":true,"enterprise_data_exports":true}'::jsonb,
  '{"max_farms":250,"max_parcels":1000,"max_plots":2500,"max_active_crop_cycles":2500,"max_marketplace_listings":1000,"max_fpo_members":2000,"max_worker_accounts":250,"max_storage_mb":20480,"max_monthly_report_exports":1000,"max_business_profiles":20,"max_business_locations":100}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
),
-- ESTATE_ENTERPRISE v1 ANNUAL (DRAFT)
(
  '01950000-0017-7100-8000-000000000009'::UUID,
  '01950000-0017-7000-8000-000000000005'::UUID,
  1, 'INR', 'ANNUAL', 0, 0.00,
  '{"taxEnabled":false,"taxType":"GST","taxRateBps":0,"taxInclusive":false,"sacCode":null,"gstinRequired":false}'::jsonb,
  '{"farm_management":true,"parcel_plot_management":true,"crop_cycle_management":true,"farm_activity_tracking":true,"harvest_records":true,"marketplace_discovery":true,"marketplace_selling":true,"organic_certification_tracking":true,"agri_inputs_buying":true,"basic_account_reports":true,"advanced_analytics":true,"fpo_collective_operations":true,"buyer_multi_location_procurement":true,"enterprise_data_exports":true}'::jsonb,
  '{"max_farms":250,"max_parcels":1000,"max_plots":2500,"max_active_crop_cycles":2500,"max_marketplace_listings":1000,"max_fpo_members":2000,"max_worker_accounts":250,"max_storage_mb":20480,"max_monthly_report_exports":1000,"max_business_profiles":20,"max_business_locations":100}'::jsonb,
  '["enterprise_data_exports"]'::jsonb,
  'DRAFT',
  NULL
)
ON CONFLICT (plan_id, billing_frequency, version_number) DO NOTHING;

-- 17. EXTEND MIGRATOR SNAPSHOT EXPORT & RECONCILIATION WHITELISTS WITH ALL 11 GC-17 TABLES
CREATE OR REPLACE FUNCTION public.app_migrator_export_table_rows(
  p_table_name VARCHAR
)
RETURNS TABLE (row_json JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_table_name NOT IN (
    'tenants', 'tenant_entitlements', 'user_identities', 'user_accounts',
    'tenant_memberships', 'auth_sessions', 'farms', 'farm_management_assignments',
    'land_parcels', 'land_relationships', 'plots', 'crop_cycles',
    'farm_activities', 'farm_activity_photos', 'harvest_records',
    'harvest_record_photos', 'produce_lots', 'produce_lot_photos',
    'marketplace_produce_listings', 'marketplace_listing_media',
    'buyer_profiles', 'buyer_saved_listings', 'marketplace_enquiries',
    'marketplace_enquiry_responses', 'in_app_notifications',
    'marketplace_rfqs', 'marketplace_quotations', 'marketplace_quotation_versions',
    'marketplace_negotiation_events', 'marketplace_orders', 'marketplace_order_line_items',
    'produce_inventory_reservations', 'marketplace_order_cancellation_requests',
    'marketplace_order_history',
    'marketplace_commission_policies', 'marketplace_farmer_payout_accounts',
    'marketplace_payment_transactions', 'marketplace_payment_events',
    'marketplace_payment_reconciliation', 'marketplace_commission_entries',
    'marketplace_farmer_payables', 'marketplace_settlement_batches',
    'marketplace_settlement_items', 'marketplace_settlement_events',
    'marketplace_refund_requests', 'marketplace_refund_transactions',
    'marketplace_payment_webhook_events', 'marketplace_provider_settlement_reports',
    'marketplace_reconciliation_exceptions', 'marketplace_payout_account_verification_events',
    'marketplace_payout_execution_attempts', 'marketplace_provider_fee_records',
    'transporter_profiles', 'transporter_vehicles', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
    'certification_organisations', 'farmer_group_profiles', 'farmer_group_memberships',
    'organic_certification_profiles', 'certification_applications',
    'certification_application_status_history', 'certification_farm_coverage',
    'certification_documents', 'organic_input_applications',
    'certification_organisation_enquiries', 'certification_inspections',
    'certification_corrective_actions', 'government_scheme_catalog',
    'farmer_scheme_applications',
    'agri_input_categories', 'agri_input_compliance_rules',
    'agri_input_seller_profiles', 'agri_input_seller_licences',
    'agri_input_documents', 'agri_input_products',
    'agri_input_cart_items', 'agri_input_bulk_rfqs',
    'agri_input_bulk_quotations', 'agri_input_product_complaints',
    'fpo_organisation_documents', 'fpo_membership_history',
    'fpo_member_asset_associations', 'fpo_collection_centres',
    'fpo_collection_schedules', 'fpo_produce_aggregations',
    'fpo_inventory_movements', 'fpo_collective_listing_allocations',
    'fpo_input_procurement_distributions', 'fpo_member_financial_allocations',
    'fpo_governance_approvals',
    'subscription_plans', 'subscription_plan_versions', 'subscription_promotions',
    'tenant_subscriptions', 'subscription_invoices', 'subscription_payments',
    'subscription_payment_webhook_events', 'subscription_entitlements',
    'subscription_usage_counters', 'subscription_events', 'subscription_trial_history',
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator export: %', p_table_name;
  END IF;

  RETURN QUERY EXECUTE format('SELECT to_jsonb(t) AS row_json FROM public.%I t', p_table_name);
END;
$$;

REVOKE ALL ON FUNCTION public.app_migrator_export_table_rows(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_migrator_export_table_rows(VARCHAR) TO argon_migrator;

CREATE OR REPLACE FUNCTION public.app_migrator_reconcile_table_row(
  p_table_name VARCHAR,
  p_row_json JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant_id TEXT;
  v_inserted INTEGER := 0;
BEGIN
  IF p_table_name NOT IN (
    'tenants', 'tenant_entitlements', 'user_identities', 'user_accounts',
    'tenant_memberships', 'auth_sessions', 'farms', 'farm_management_assignments',
    'land_parcels', 'land_relationships', 'plots', 'crop_cycles',
    'farm_activities', 'farm_activity_photos', 'harvest_records',
    'harvest_record_photos', 'produce_lots', 'produce_lot_photos',
    'marketplace_produce_listings', 'marketplace_listing_media',
    'buyer_profiles', 'buyer_saved_listings', 'marketplace_enquiries',
    'marketplace_enquiry_responses', 'in_app_notifications',
    'marketplace_rfqs', 'marketplace_quotations', 'marketplace_quotation_versions',
    'marketplace_negotiation_events', 'marketplace_orders', 'marketplace_order_line_items',
    'produce_inventory_reservations', 'marketplace_order_cancellation_requests',
    'marketplace_order_history',
    'marketplace_commission_policies', 'marketplace_farmer_payout_accounts',
    'marketplace_payment_transactions', 'marketplace_payment_events',
    'marketplace_payment_reconciliation', 'marketplace_commission_entries',
    'marketplace_farmer_payables', 'marketplace_settlement_batches',
    'marketplace_settlement_items', 'marketplace_settlement_events',
    'marketplace_refund_requests', 'marketplace_refund_transactions',
    'marketplace_payment_webhook_events', 'marketplace_provider_settlement_reports',
    'marketplace_reconciliation_exceptions', 'marketplace_payout_account_verification_events',
    'marketplace_payout_execution_attempts', 'marketplace_provider_fee_records',
    'transporter_profiles', 'transporter_vehicles', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
    'certification_organisations', 'farmer_group_profiles', 'farmer_group_memberships',
    'organic_certification_profiles', 'certification_applications',
    'certification_application_status_history', 'certification_farm_coverage',
    'certification_documents', 'organic_input_applications',
    'certification_organisation_enquiries', 'certification_inspections',
    'certification_corrective_actions', 'government_scheme_catalog',
    'farmer_scheme_applications',
    'agri_input_categories', 'agri_input_compliance_rules',
    'agri_input_seller_profiles', 'agri_input_seller_licences',
    'agri_input_documents', 'agri_input_products',
    'agri_input_cart_items', 'agri_input_bulk_rfqs',
    'agri_input_bulk_quotations', 'agri_input_product_complaints',
    'fpo_organisation_documents', 'fpo_membership_history',
    'fpo_member_asset_associations', 'fpo_collection_centres',
    'fpo_collection_schedules', 'fpo_produce_aggregations',
    'fpo_inventory_movements', 'fpo_collective_listing_allocations',
    'fpo_input_procurement_distributions', 'fpo_member_financial_allocations',
    'fpo_governance_approvals',
    'subscription_plans', 'subscription_plan_versions', 'subscription_promotions',
    'tenant_subscriptions', 'subscription_invoices', 'subscription_payments',
    'subscription_payment_webhook_events', 'subscription_entitlements',
    'subscription_usage_counters', 'subscription_events', 'subscription_trial_history',
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator reconciliation: %', p_table_name;
  END IF;

  IF p_table_name = 'tenants' THEN
    v_tenant_id := p_row_json->>'id';
  ELSIF p_table_name IN (
    'marketplace_enquiries', 'marketplace_enquiry_responses',
    'marketplace_rfqs', 'marketplace_quotations', 'marketplace_quotation_versions',
    'marketplace_negotiation_events', 'marketplace_orders', 'marketplace_order_line_items',
    'produce_inventory_reservations', 'marketplace_order_cancellation_requests',
    'marketplace_order_history', 'marketplace_payment_transactions',
    'marketplace_payment_events', 'marketplace_payment_reconciliation',
    'marketplace_commission_entries', 'marketplace_farmer_payables',
    'marketplace_refund_requests', 'marketplace_refund_transactions',
    'marketplace_payment_webhook_events', 'marketplace_reconciliation_exceptions',
    'marketplace_provider_fee_records', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'farmer_tenant_id', p_row_json->>'buyer_tenant_id', p_row_json->>'transporter_tenant_id');
  ELSIF p_table_name IN (
    'agri_input_bulk_rfqs', 'agri_input_bulk_quotations', 'agri_input_product_complaints'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'buyer_tenant_id', p_row_json->>'seller_tenant_id');
  ELSIF p_table_name IN (
    'marketplace_settlement_batches', 'marketplace_settlement_items',
    'marketplace_settlement_events', 'marketplace_payout_execution_attempts'
  ) THEN
    v_tenant_id := p_row_json->>'farmer_tenant_id';
  ELSIF p_table_name = 'in_app_notifications' THEN
    v_tenant_id := p_row_json->>'recipient_tenant_id';
  ELSIF p_table_name = 'marketplace_commission_policies' THEN
    v_tenant_id := COALESCE(p_row_json->>'scope_farmer_tenant_id', p_row_json->>'scope_buyer_tenant_id');
  ELSIF p_table_name IN (
    'farmer_group_profiles', 'fpo_organisation_documents', 'fpo_collection_centres', 'fpo_collection_schedules'
  ) THEN
    v_tenant_id := p_row_json->>'owner_tenant_id';
  ELSIF p_table_name IN (
    'farmer_group_memberships', 'fpo_membership_history', 'fpo_member_asset_associations',
    'fpo_produce_aggregations', 'fpo_inventory_movements', 'fpo_collective_listing_allocations',
    'fpo_input_procurement_distributions', 'fpo_member_financial_allocations'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'group_owner_tenant_id', p_row_json->>'member_tenant_id');
  ELSIF p_table_name = 'fpo_governance_approvals' THEN
    v_tenant_id := p_row_json->>'group_owner_tenant_id';
  ELSIF p_table_name IN (
    'marketplace_provider_settlement_reports',
    'certification_organisations',
    'government_scheme_catalog',
    'agri_input_categories',
    'agri_input_compliance_rules',
    'subscription_plans',
    'subscription_plan_versions',
    'subscription_promotions',
    'subscription_payment_webhook_events'
  ) THEN
    v_tenant_id := NULL;
  ELSE
    v_tenant_id := p_row_json->>'tenant_id';
  END IF;

  IF v_tenant_id IS NOT NULL AND v_tenant_id <> '' THEN
    PERFORM set_config('app.current_tenant_id', v_tenant_id, true);
  END IF;

  EXECUTE format(
    'INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1) ON CONFLICT DO NOTHING',
    p_table_name,
    p_table_name
  ) USING p_row_json;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.app_migrator_reconcile_table_row(VARCHAR, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_migrator_reconcile_table_row(VARCHAR, JSONB) TO argon_migrator;
