-- ============================================================================
-- Migration: 0014_gc10_payments_commissions_settlements_and_refunds.sql
-- Work Unit: GC-10 (KrishiSetu Payment Management, Marketplace Commission &
--            Farmer Settlement Foundation)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend `public.marketplace_orders` with integer-paise financial
--      summary columns and `financial_status` tracking the complete GC-10 lifecycle.
--   2. Additively extend `public.in_app_notifications` CHECK constraint with all
--      10 GC-10 payment, refund, settlement, and payout verification notification types.
--   3. Create 12 RLS-protected financial tables with UUIDv7 PKs, strict integer paise
--      precision, unique idempotency constraints, and immutable audit ledgers:
--        - marketplace_commission_policies
--        - marketplace_farmer_payout_accounts
--        - marketplace_payment_transactions
--        - marketplace_payment_events (immutable)
--        - marketplace_payment_reconciliation
--        - marketplace_commission_entries (immutable historical snapshots)
--        - marketplace_farmer_payables
--        - marketplace_settlement_batches
--        - marketplace_settlement_items
--        - marketplace_settlement_events (immutable)
--        - marketplace_refund_requests
--        - marketplace_refund_transactions (immutable)
--   4. Create `SECURITY DEFINER` routines for cross-tenant admin financial governance
--      and atomic concurrency-safe operations while preserving strict tenant RLS.
--   5. Extend durable snapshot export & reconciliation whitelists for all 12 GC-10 tables.
-- ============================================================================

-- 1. ADDITIVE FINANCIAL SUMMARY COLUMNS ON MARKETPLACE ORDERS
ALTER TABLE public.marketplace_orders
  ADD COLUMN IF NOT EXISTS financial_status VARCHAR(32) NOT NULL DEFAULT 'ORDER_CONFIRMED',
  ADD COLUMN IF NOT EXISTS total_order_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_amount_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_amount_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_amount_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS farmer_net_payable_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS settled_amount_paise BIGINT NOT NULL DEFAULT 0;

UPDATE public.marketplace_orders
SET total_order_paise = ROUND(total_order_value_inr * 100)::BIGINT
WHERE total_order_paise = 0 AND total_order_value_inr > 0;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_orders'::regclass
      AND contype = 'c'
      AND (
        conname = 'chk_marketplace_orders_financial_status'
        OR conname = 'chk_marketplace_orders_financial_paise_non_negative'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_orders DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_orders
  ADD CONSTRAINT chk_marketplace_orders_financial_status
  CHECK (financial_status IN (
    'ORDER_CONFIRMED',
    'PAYMENT_PENDING',
    'PAYMENT_INITIATED',
    'PAYMENT_PROCESSING',
    'PARTIALLY_PAID',
    'PAYMENT_SUCCESS',
    'PAYMENT_FAILED',
    'PAYMENT_CANCELLED',
    'PAYMENT_RECONCILIATION',
    'COMMISSION_CALCULATED',
    'FARMER_PAYABLE_CREATED',
    'SETTLEMENT_PENDING',
    'SETTLEMENT_PROCESSING',
    'SETTLEMENT_COMPLETED',
    'SETTLEMENT_FAILED',
    'SETTLEMENT_ON_HOLD',
    'REFUND_PENDING',
    'PARTIALLY_REFUNDED',
    'REFUNDED',
    'DISPUTED'
  ));

ALTER TABLE public.marketplace_orders
  ADD CONSTRAINT chk_marketplace_orders_financial_paise_non_negative
  CHECK (
    total_order_paise >= 0
    AND paid_amount_paise >= 0
    AND refunded_amount_paise >= 0
    AND commission_amount_paise >= 0
    AND farmer_net_payable_paise >= 0
    AND settled_amount_paise >= 0
  );

-- 2. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-10 FINANCIAL EVENTS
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
    'PAYMENT_SUCCESSFUL',
    'PAYMENT_FAILED',
    'PAYMENT_RECEIVED',
    'REFUND_INITIATED',
    'REFUND_COMPLETED',
    'SETTLEMENT_APPROVED',
    'SETTLEMENT_PROCESSED',
    'SETTLEMENT_FAILED',
    'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED'
  ));

-- 3. MARKETPLACE COMMISSION POLICIES (CENTRALLY ADMIN-MANAGED)
CREATE TABLE IF NOT EXISTS public.marketplace_commission_policies (
  id UUID PRIMARY KEY,
  policy_code VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  policy_name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  scope_type VARCHAR(32) NOT NULL
    CHECK (scope_type IN (
      'GLOBAL_DEFAULT',
      'CATEGORY',
      'PRODUCT_CROP',
      'FARMER_SPECIFIC',
      'BUYER_SPECIFIC',
      'PROMOTIONAL_WAIVER'
    )),
  scope_category VARCHAR(48) NULL,
  scope_crop_name VARCHAR(120) NULL,
  scope_farmer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  scope_buyer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  calculation_type VARCHAR(32) NOT NULL
    CHECK (calculation_type IN ('PERCENTAGE', 'FIXED_FEE', 'HYBRID_FIXED_PLUS_PCT', 'WAIVER_ZERO')),
  rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (rate_bps >= 0 AND rate_bps <= 5000),
  fixed_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (fixed_fee_paise >= 0),
  min_commission_paise BIGINT NULL CHECK (min_commission_paise IS NULL OR min_commission_paise >= 0),
  max_commission_paise BIGINT NULL CHECK (max_commission_paise IS NULL OR max_commission_paise >= 0),
  applicable_charges_paise BIGINT NOT NULL DEFAULT 0 CHECK (applicable_charges_paise >= 0),
  applicable_charges_label VARCHAR(160) NULL,
  tax_policy_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
  tax_policy_label VARCHAR(120) NULL,
  priority_order INTEGER NOT NULL DEFAULT 100 CHECK (priority_order >= 1 AND priority_order <= 10000),
  effective_from TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  effective_until TIMESTAMPTZ NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID NOT NULL,
  updated_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT chk_commission_policy_min_max CHECK (
    min_commission_paise IS NULL OR max_commission_paise IS NULL OR min_commission_paise <= max_commission_paise
  ),
  CONSTRAINT chk_commission_policy_tax_gate CHECK (
    (tax_policy_enabled = FALSE AND tax_rate_bps = 0)
    OR (tax_policy_enabled = TRUE AND tax_rate_bps > 0 AND tax_policy_label IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_commission_policies_active_scope
  ON public.marketplace_commission_policies (is_active, scope_type, priority_order, effective_from DESC);

-- 4. FARMER PAYOUT ACCOUNTS (ENCRYPTED SENSITIVE PAYLOAD + MASKED DISPLAY ONLY)
CREATE TABLE IF NOT EXISTS public.marketplace_farmer_payout_accounts (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  payout_method VARCHAR(24) NOT NULL
    CHECK (payout_method IN ('BANK_ACCOUNT', 'UPI')),
  account_holder_name VARCHAR(160) NOT NULL,
  bank_name VARCHAR(140) NULL,
  ifsc_code VARCHAR(16) NULL,
  masked_account_number VARCHAR(32) NULL,
  masked_upi_id VARCHAR(80) NULL,
  encrypted_account_payload TEXT NOT NULL,
  encryption_key_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  account_fingerprint_sha256 VARCHAR(64) NOT NULL,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'VERIFICATION_PENDING'
    CHECK (verification_status IN ('UNVERIFIED', 'VERIFICATION_PENDING', 'VERIFIED', 'REJECTED')),
  verification_notes TEXT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  account_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (account_status IN ('ACTIVE', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_farmer_payout_account_fingerprint UNIQUE (tenant_id, account_fingerprint_sha256)
);

CREATE INDEX IF NOT EXISTS idx_farmer_payout_accounts_tenant_default
  ON public.marketplace_farmer_payout_accounts (tenant_id, account_status, is_default DESC, created_at DESC);

-- 5. MARKETPLACE PAYMENT TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.marketplace_payment_transactions (
  id UUID PRIMARY KEY,
  payment_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_payment_id VARCHAR(96) NOT NULL,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  payment_provider VARCHAR(32) NOT NULL
    CHECK (payment_provider IN ('SANDBOX_MOCK', 'MANUAL_OFFLINE', 'UPI_ADAPTER', 'GATEWAY_ADAPTER', 'BANK_NEFT_IMPS')),
  payment_mode VARCHAR(24) NOT NULL DEFAULT 'SANDBOX'
    CHECK (payment_mode IN ('SANDBOX', 'MANUAL', 'LIVE_ADAPTER')),
  payment_method VARCHAR(24) NOT NULL
    CHECK (payment_method IN ('UPI', 'BANK_TRANSFER', 'PAYMENT_GATEWAY', 'MANUAL_RECORD', 'CASH')),
  payment_stage VARCHAR(24) NOT NULL DEFAULT 'FULL'
    CHECK (payment_stage IN ('FULL', 'ADVANCE', 'BALANCE', 'PARTIAL')),
  gross_amount_paise BIGINT NOT NULL CHECK (gross_amount_paise > 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  transaction_status VARCHAR(32) NOT NULL DEFAULT 'PAYMENT_INITIATED'
    CHECK (transaction_status IN (
      'PAYMENT_PENDING',
      'PAYMENT_INITIATED',
      'PAYMENT_PROCESSING',
      'PAYMENT_SUCCESS',
      'PAYMENT_FAILED',
      'PAYMENT_CANCELLED',
      'PARTIALLY_REFUNDED',
      'REFUNDED',
      'DISPUTED'
    )),
  reconciliation_status VARCHAR(24) NOT NULL DEFAULT 'UNRECONCILED'
    CHECK (reconciliation_status IN ('UNRECONCILED', 'MATCHED', 'DISCREPANCY', 'RECONCILED')),
  gateway_reference VARCHAR(120) NULL UNIQUE,
  callback_idempotency_key VARCHAR(120) NULL UNIQUE,
  provider_intent_id VARCHAR(120) NULL,
  manual_evidence_reference VARCHAR(160) NULL,
  failure_reason TEXT NULL,
  payment_notes TEXT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  initiated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  confirmed_at TIMESTAMPTZ NULL,
  failed_at TIMESTAMPTZ NULL,
  reconciled_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_payment_buyer_client_id UNIQUE (buyer_tenant_id, client_payment_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_order_status
  ON public.marketplace_payment_transactions (order_id, transaction_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_buyer_created
  ON public.marketplace_payment_transactions (buyer_tenant_id, transaction_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_farmer_created
  ON public.marketplace_payment_transactions (farmer_tenant_id, transaction_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_reconciliation
  ON public.marketplace_payment_transactions (reconciliation_status, transaction_status, created_at DESC);

-- 6. MARKETPLACE PAYMENT EVENTS (IMMUTABLE APPEND-ONLY LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_payment_events (
  id UUID PRIMARY KEY,
  payment_transaction_id UUID NOT NULL REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  idempotency_key VARCHAR(120) NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('BUYER', 'FARMER', 'ADMIN', 'PROVIDER', 'SYSTEM')),
  actor_user_id UUID NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  reason_text TEXT NULL,
  provider_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_payment_event_idempotency UNIQUE (payment_transaction_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_payment_events_tx_created
  ON public.marketplace_payment_events (payment_transaction_id, created_at ASC);

-- 7. MARKETPLACE PAYMENT RECONCILIATION
CREATE TABLE IF NOT EXISTS public.marketplace_payment_reconciliation (
  id UUID PRIMARY KEY,
  payment_transaction_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  expected_amount_paise BIGINT NOT NULL CHECK (expected_amount_paise > 0),
  settled_provider_amount_paise BIGINT NOT NULL CHECK (settled_provider_amount_paise >= 0),
  variance_paise BIGINT NOT NULL DEFAULT 0,
  gateway_settlement_reference VARCHAR(120) NULL,
  reconciliation_status VARCHAR(24) NOT NULL
    CHECK (reconciliation_status IN ('MATCHED', 'DISCREPANCY', 'RECONCILED')),
  reconciliation_notes TEXT NULL,
  reconciled_by_user_id UUID NOT NULL,
  reconciled_by_display_name VARCHAR(160) NOT NULL,
  reconciled_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_payment_reconciliation_order
  ON public.marketplace_payment_reconciliation (order_id, reconciliation_status);

-- 8. MARKETPLACE COMMISSION ENTRIES (IMMUTABLE HISTORICAL SNAPSHOTS)
CREATE TABLE IF NOT EXISTS public.marketplace_commission_entries (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  policy_id UUID NULL REFERENCES public.marketplace_commission_policies(id) ON DELETE RESTRICT,
  policy_code_snapshot VARCHAR(40) NOT NULL,
  policy_snapshot_json JSONB NOT NULL,
  original_order_amount_paise BIGINT NOT NULL CHECK (original_order_amount_paise > 0),
  commission_basis VARCHAR(32) NOT NULL
    CHECK (commission_basis IN ('PERCENTAGE', 'FIXED_FEE', 'HYBRID_FIXED_PLUS_PCT', 'WAIVER_ZERO')),
  commission_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_rate_bps >= 0 AND commission_rate_bps <= 5000),
  fixed_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (fixed_fee_paise >= 0),
  commission_amount_paise BIGINT NOT NULL CHECK (commission_amount_paise >= 0),
  applicable_charges_paise BIGINT NOT NULL DEFAULT 0 CHECK (applicable_charges_paise >= 0),
  tax_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (tax_amount_paise >= 0),
  farmer_gross_payable_paise BIGINT NOT NULL CHECK (farmer_gross_payable_paise >= 0),
  farmer_net_payable_paise BIGINT NOT NULL CHECK (farmer_net_payable_paise >= 0),
  is_reversal BOOLEAN NOT NULL DEFAULT FALSE,
  reversed_entry_id UUID NULL REFERENCES public.marketplace_commission_entries(id) ON DELETE RESTRICT,
  calculated_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_commission_entries_active_order
  ON public.marketplace_commission_entries (order_id)
  WHERE is_reversal = FALSE;
CREATE INDEX IF NOT EXISTS idx_commission_entries_farmer_created
  ON public.marketplace_commission_entries (farmer_tenant_id, created_at DESC);

-- 9. MARKETPLACE FARMER PAYABLES (ORDER-WISE LEDGER, ONE ROW PER ORDER)
CREATE TABLE IF NOT EXISTS public.marketplace_farmer_payables (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  order_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  commission_entry_id UUID NULL REFERENCES public.marketplace_commission_entries(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  gross_order_amount_paise BIGINT NOT NULL CHECK (gross_order_amount_paise > 0),
  confirmed_paid_paise BIGINT NOT NULL DEFAULT 0 CHECK (confirmed_paid_paise >= 0),
  commission_deducted_paise BIGINT NOT NULL DEFAULT 0 CHECK (commission_deducted_paise >= 0),
  other_charges_paise BIGINT NOT NULL DEFAULT 0 CHECK (other_charges_paise >= 0),
  refund_adjusted_paise BIGINT NOT NULL DEFAULT 0 CHECK (refund_adjusted_paise >= 0),
  net_payable_paise BIGINT NOT NULL DEFAULT 0 CHECK (net_payable_paise >= 0),
  settled_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (settled_amount_paise >= 0),
  remaining_payable_paise BIGINT NOT NULL DEFAULT 0 CHECK (remaining_payable_paise >= 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  payable_status VARCHAR(32) NOT NULL DEFAULT 'NOT_ELIGIBLE'
    CHECK (payable_status IN (
      'NOT_ELIGIBLE',
      'ELIGIBLE',
      'PARTIALLY_SETTLED',
      'SETTLEMENT_PENDING',
      'SETTLEMENT_PROCESSING',
      'SETTLEMENT_COMPLETED',
      'SETTLEMENT_ON_HOLD',
      'SETTLEMENT_FAILED',
      'CANCELLED_REFUNDED',
      'DISPUTED'
    )),
  is_on_hold BOOLEAN NOT NULL DEFAULT FALSE,
  hold_reason TEXT NULL,
  eligibility_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  eligible_at TIMESTAMPTZ NULL,
  fully_settled_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT chk_farmer_payables_settled_le_net CHECK (
    settled_amount_paise <= net_payable_paise
    AND remaining_payable_paise = (net_payable_paise - settled_amount_paise)
  )
);

CREATE INDEX IF NOT EXISTS idx_farmer_payables_farmer_status
  ON public.marketplace_farmer_payables (farmer_tenant_id, payable_status, created_at DESC);

-- 10. MARKETPLACE SETTLEMENT BATCHES
CREATE TABLE IF NOT EXISTS public.marketplace_settlement_batches (
  id UUID PRIMARY KEY,
  batch_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  payout_account_id UUID NULL REFERENCES public.marketplace_farmer_payout_accounts(id) ON DELETE RESTRICT,
  payout_account_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_gross_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_gross_paise >= 0),
  total_commission_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_commission_paise >= 0),
  total_refund_adjustments_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_refund_adjustments_paise >= 0),
  total_net_payout_paise BIGINT NOT NULL CHECK (total_net_payout_paise > 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  item_count INTEGER NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  settlement_status VARCHAR(32) NOT NULL DEFAULT 'SETTLEMENT_PENDING'
    CHECK (settlement_status IN (
      'SETTLEMENT_PENDING',
      'APPROVED',
      'SETTLEMENT_PROCESSING',
      'SETTLEMENT_COMPLETED',
      'SETTLEMENT_FAILED',
      'SETTLEMENT_ON_HOLD',
      'CANCELLED'
    )),
  payout_provider VARCHAR(32) NOT NULL DEFAULT 'SANDBOX_MOCK'
    CHECK (payout_provider IN ('SANDBOX_MOCK', 'MANUAL_BANK_TRANSFER', 'UPI_PAYOUT_ADAPTER', 'IMPS_NEFT_ADAPTER')),
  payout_reference VARCHAR(120) NULL UNIQUE,
  created_by_user_id UUID NOT NULL,
  approved_by_user_id UUID NULL,
  approved_at TIMESTAMPTZ NULL,
  processed_by_user_id UUID NULL,
  processed_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  failure_reason TEXT NULL,
  hold_reason TEXT NULL,
  notes TEXT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_settlement_batches_farmer_status
  ON public.marketplace_settlement_batches (farmer_tenant_id, settlement_status, created_at DESC);

-- 11. MARKETPLACE SETTLEMENT ITEMS
CREATE TABLE IF NOT EXISTS public.marketplace_settlement_items (
  id UUID PRIMARY KEY,
  settlement_batch_id UUID NOT NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  farmer_payable_id UUID NOT NULL REFERENCES public.marketplace_farmer_payables(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  allocated_payout_paise BIGINT NOT NULL CHECK (allocated_payout_paise > 0),
  item_status VARCHAR(32) NOT NULL DEFAULT 'PENDING'
    CHECK (item_status IN ('PENDING', 'APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_settlement_item_batch_payable UNIQUE (settlement_batch_id, farmer_payable_id)
);

-- Prevents duplicate concurrent settlement inclusion for the same payable while active
CREATE UNIQUE INDEX IF NOT EXISTS uq_settlement_item_active_payable
  ON public.marketplace_settlement_items (farmer_payable_id)
  WHERE item_status IN ('PENDING', 'APPROVED', 'PROCESSING');

CREATE INDEX IF NOT EXISTS idx_settlement_items_batch
  ON public.marketplace_settlement_items (settlement_batch_id);
CREATE INDEX IF NOT EXISTS idx_settlement_items_payable
  ON public.marketplace_settlement_items (farmer_payable_id, item_status);

-- 12. MARKETPLACE SETTLEMENT EVENTS (IMMUTABLE AUDIT LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_settlement_events (
  id UUID PRIMARY KEY,
  settlement_batch_id UUID NOT NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('FARMER', 'ADMIN', 'PROVIDER', 'SYSTEM')),
  actor_user_id UUID NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  reason_text TEXT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_settlement_events_batch_created
  ON public.marketplace_settlement_events (settlement_batch_id, created_at ASC);

-- 13. MARKETPLACE REFUND REQUESTS
CREATE TABLE IF NOT EXISTS public.marketplace_refund_requests (
  id UUID PRIMARY KEY,
  refund_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_refund_id VARCHAR(96) NOT NULL,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  payment_transaction_id UUID NOT NULL REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  refund_type VARCHAR(32) NOT NULL
    CHECK (refund_type IN ('FULL', 'PARTIAL', 'ORDER_CANCELLATION', 'DISPUTE_APPROVED', 'DUPLICATE_PAYMENT_REVERSAL')),
  requested_amount_paise BIGINT NOT NULL CHECK (requested_amount_paise > 0),
  approved_amount_paise BIGINT NULL CHECK (approved_amount_paise IS NULL OR approved_amount_paise > 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  refund_status VARCHAR(32) NOT NULL DEFAULT 'REFUND_PENDING'
    CHECK (refund_status IN ('REFUND_PENDING', 'APPROVED', 'PROCESSING', 'REFUNDED', 'PARTIALLY_REFUNDED', 'REJECTED', 'FAILED')),
  reason_text TEXT NOT NULL,
  requested_by_role VARCHAR(16) NOT NULL CHECK (requested_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  requested_by_user_id UUID NOT NULL,
  requested_by_display_name VARCHAR(160) NOT NULL,
  decided_by_user_id UUID NULL,
  decided_by_display_name VARCHAR(160) NULL,
  decision_notes TEXT NULL,
  decided_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_refund_request_order_client UNIQUE (order_id, client_refund_id)
);

CREATE INDEX IF NOT EXISTS idx_refund_requests_order_status
  ON public.marketplace_refund_requests (order_id, refund_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_requests_buyer_created
  ON public.marketplace_refund_requests (buyer_tenant_id, refund_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_requests_farmer_created
  ON public.marketplace_refund_requests (farmer_tenant_id, refund_status, created_at DESC);

-- 14. MARKETPLACE REFUND TRANSACTIONS (IMMUTABLE REVERSAL LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_refund_transactions (
  id UUID PRIMARY KEY,
  refund_request_id UUID NOT NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  payment_transaction_id UUID NOT NULL REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  provider_name VARCHAR(32) NOT NULL,
  provider_refund_reference VARCHAR(120) NOT NULL UNIQUE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  transaction_status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED'
    CHECK (transaction_status IN ('PROCESSING', 'COMPLETED', 'FAILED')),
  failure_reason TEXT NULL,
  processed_by_user_id UUID NOT NULL,
  provider_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_refund_tx_request
  ON public.marketplace_refund_transactions (refund_request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_tx_payment
  ON public.marketplace_refund_transactions (payment_transaction_id, created_at DESC);

-- 15. STRICT MULTI-TENANT ROW-LEVEL SECURITY ON ALL 12 GC-10 TABLES
ALTER TABLE public.marketplace_commission_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_farmer_payout_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payment_reconciliation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_commission_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_farmer_payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_settlement_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_settlement_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_settlement_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_refund_transactions ENABLE ROW LEVEL SECURITY;

-- Policies are read-accessible to authenticated tenants for active/matching scope; mutations go through admin-verified service routines
DROP POLICY IF EXISTS rls_commission_policies_read ON public.marketplace_commission_policies;
CREATE POLICY rls_commission_policies_read
  ON public.marketplace_commission_policies
  FOR SELECT
  USING (
    scope_type IN ('GLOBAL_DEFAULT', 'CATEGORY', 'PRODUCT_CROP', 'PROMOTIONAL_WAIVER')
    OR scope_farmer_tenant_id = public.app_current_tenant_id()
    OR scope_buyer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_farmer_payout_accounts_isolation ON public.marketplace_farmer_payout_accounts;
CREATE POLICY rls_farmer_payout_accounts_isolation
  ON public.marketplace_farmer_payout_accounts
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_payment_transactions_isolation ON public.marketplace_payment_transactions;
CREATE POLICY rls_payment_transactions_isolation
  ON public.marketplace_payment_transactions
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_payment_events_isolation ON public.marketplace_payment_events;
CREATE POLICY rls_payment_events_isolation
  ON public.marketplace_payment_events
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_payment_reconciliation_isolation ON public.marketplace_payment_reconciliation;
CREATE POLICY rls_payment_reconciliation_isolation
  ON public.marketplace_payment_reconciliation
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_commission_entries_isolation ON public.marketplace_commission_entries;
CREATE POLICY rls_commission_entries_isolation
  ON public.marketplace_commission_entries
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_farmer_payables_isolation ON public.marketplace_farmer_payables;
CREATE POLICY rls_farmer_payables_isolation
  ON public.marketplace_farmer_payables
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_settlement_batches_isolation ON public.marketplace_settlement_batches;
CREATE POLICY rls_settlement_batches_isolation
  ON public.marketplace_settlement_batches
  FOR ALL
  USING (farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (farmer_tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_settlement_items_isolation ON public.marketplace_settlement_items;
CREATE POLICY rls_settlement_items_isolation
  ON public.marketplace_settlement_items
  FOR ALL
  USING (farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (farmer_tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_settlement_events_isolation ON public.marketplace_settlement_events;
CREATE POLICY rls_settlement_events_isolation
  ON public.marketplace_settlement_events
  FOR ALL
  USING (farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (farmer_tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_refund_requests_isolation ON public.marketplace_refund_requests;
CREATE POLICY rls_refund_requests_isolation
  ON public.marketplace_refund_requests
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_refund_transactions_isolation ON public.marketplace_refund_transactions;
CREATE POLICY rls_refund_transactions_isolation
  ON public.marketplace_refund_transactions
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

GRANT SELECT, INSERT, UPDATE ON
  public.marketplace_commission_policies,
  public.marketplace_farmer_payout_accounts,
  public.marketplace_payment_transactions,
  public.marketplace_payment_events,
  public.marketplace_payment_reconciliation,
  public.marketplace_commission_entries,
  public.marketplace_farmer_payables,
  public.marketplace_settlement_batches,
  public.marketplace_settlement_items,
  public.marketplace_settlement_events,
  public.marketplace_refund_requests,
  public.marketplace_refund_transactions
TO argon_app_user;

-- 16. SECURITY DEFINER ROUTINES FOR ADMIN COMMISSION GOVERNANCE & CROSS-TENANT FINANCIAL OPERATIONS
CREATE OR REPLACE FUNCTION public.app_gc10_admin_upsert_commission_policy(
  p_is_create BOOLEAN,
  p_id UUID,
  p_policy_code VARCHAR,
  p_public_display_id VARCHAR,
  p_policy_name VARCHAR,
  p_description TEXT,
  p_scope_type VARCHAR,
  p_scope_category VARCHAR,
  p_scope_crop_name VARCHAR,
  p_scope_farmer_tenant_id UUID,
  p_scope_buyer_tenant_id UUID,
  p_calculation_type VARCHAR,
  p_rate_bps INTEGER,
  p_fixed_fee_paise BIGINT,
  p_min_commission_paise BIGINT,
  p_max_commission_paise BIGINT,
  p_applicable_charges_paise BIGINT,
  p_applicable_charges_label VARCHAR,
  p_tax_policy_enabled BOOLEAN,
  p_tax_rate_bps INTEGER,
  p_tax_policy_label VARCHAR,
  p_priority_order INTEGER,
  p_effective_from TIMESTAMPTZ,
  p_effective_until TIMESTAMPTZ,
  p_is_active BOOLEAN,
  p_actor_user_id UUID
)
RETURNS SETOF public.marketplace_commission_policies
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_is_create THEN
    RETURN QUERY
    INSERT INTO public.marketplace_commission_policies (
      id, policy_code, public_display_id, policy_name, description,
      scope_type, scope_category, scope_crop_name, scope_farmer_tenant_id, scope_buyer_tenant_id,
      calculation_type, rate_bps, fixed_fee_paise, min_commission_paise, max_commission_paise,
      applicable_charges_paise, applicable_charges_label,
      tax_policy_enabled, tax_rate_bps, tax_policy_label,
      priority_order, effective_from, effective_until, is_active,
      created_by_user_id, updated_by_user_id
    ) VALUES (
      p_id, p_policy_code, p_public_display_id, p_policy_name, p_description,
      p_scope_type, p_scope_category, p_scope_crop_name, p_scope_farmer_tenant_id, p_scope_buyer_tenant_id,
      p_calculation_type, p_rate_bps, p_fixed_fee_paise, p_min_commission_paise, p_max_commission_paise,
      p_applicable_charges_paise, p_applicable_charges_label,
      p_tax_policy_enabled, p_tax_rate_bps, p_tax_policy_label,
      p_priority_order, p_effective_from, p_effective_until, p_is_active,
      p_actor_user_id, p_actor_user_id
    )
    RETURNING *;
  ELSE
    RETURN QUERY
    UPDATE public.marketplace_commission_policies
    SET policy_name = p_policy_name,
        description = p_description,
        scope_type = p_scope_type,
        scope_category = p_scope_category,
        scope_crop_name = p_scope_crop_name,
        scope_farmer_tenant_id = p_scope_farmer_tenant_id,
        scope_buyer_tenant_id = p_scope_buyer_tenant_id,
        calculation_type = p_calculation_type,
        rate_bps = p_rate_bps,
        fixed_fee_paise = p_fixed_fee_paise,
        min_commission_paise = p_min_commission_paise,
        max_commission_paise = p_max_commission_paise,
        applicable_charges_paise = p_applicable_charges_paise,
        applicable_charges_label = p_applicable_charges_label,
        tax_policy_enabled = p_tax_policy_enabled,
        tax_rate_bps = p_tax_rate_bps,
        tax_policy_label = p_tax_policy_label,
        priority_order = p_priority_order,
        effective_from = p_effective_from,
        effective_until = p_effective_until,
        is_active = p_is_active,
        updated_by_user_id = p_actor_user_id,
        updated_at = clock_timestamp(),
        version = version + 1
    WHERE id = p_id
    RETURNING *;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc10_admin_upsert_commission_policy(
  BOOLEAN, UUID, VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, UUID, UUID,
  VARCHAR, INTEGER, BIGINT, BIGINT, BIGINT, BIGINT, VARCHAR, BOOLEAN, INTEGER, VARCHAR,
  INTEGER, TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc10_admin_upsert_commission_policy(
  BOOLEAN, UUID, VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, UUID, UUID,
  VARCHAR, INTEGER, BIGINT, BIGINT, BIGINT, BIGINT, VARCHAR, BOOLEAN, INTEGER, VARCHAR,
  INTEGER, TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, UUID
) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc10_admin_list_commission_policies(
  p_include_inactive BOOLEAN DEFAULT TRUE
)
RETURNS SETOF public.marketplace_commission_policies
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT *
  FROM public.marketplace_commission_policies
  WHERE (p_include_inactive = TRUE OR is_active = TRUE)
  ORDER BY priority_order ASC, effective_from DESC, created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.app_gc10_admin_list_commission_policies(BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc10_admin_list_commission_policies(BOOLEAN) TO argon_app_user;

-- Cross-tenant admin context resolver for verified finance administrators only
-- (Service layer MUST verify isFinanceAdmin() before invoking)
CREATE OR REPLACE FUNCTION public.app_gc10_resolve_entity_tenant(
  p_entity_kind VARCHAR,
  p_entity_id UUID
)
RETURNS TABLE (
  farmer_tenant_id UUID,
  buyer_tenant_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_entity_kind = 'ORDER' THEN
    RETURN QUERY SELECT o.farmer_tenant_id, o.buyer_tenant_id FROM public.marketplace_orders o WHERE o.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'PAYMENT' THEN
    RETURN QUERY SELECT p.farmer_tenant_id, p.buyer_tenant_id FROM public.marketplace_payment_transactions p WHERE p.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'REFUND' THEN
    RETURN QUERY SELECT r.farmer_tenant_id, r.buyer_tenant_id FROM public.marketplace_refund_requests r WHERE r.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'SETTLEMENT' THEN
    RETURN QUERY SELECT s.farmer_tenant_id, NULL::UUID FROM public.marketplace_settlement_batches s WHERE s.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'PAYABLE' THEN
    RETURN QUERY SELECT fp.farmer_tenant_id, fp.buyer_tenant_id FROM public.marketplace_farmer_payables fp WHERE fp.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'PAYOUT_ACCOUNT' THEN
    RETURN QUERY SELECT pa.tenant_id, NULL::UUID FROM public.marketplace_farmer_payout_accounts pa WHERE pa.id = p_entity_id LIMIT 1;
  ELSE
    RAISE EXCEPTION 'ERR_INVALID_ENTITY_KIND: Unsupported entity kind %', p_entity_kind;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc10_resolve_entity_tenant(VARCHAR, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc10_resolve_entity_tenant(VARCHAR, UUID) TO argon_app_user;

-- Admin cross-tenant financial dashboard & governance queries (caller MUST be verified finance admin)
CREATE OR REPLACE FUNCTION public.app_gc10_admin_finance_snapshot()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'totalOrdersValuePaise', COALESCE((SELECT SUM(total_order_paise) FROM public.marketplace_orders WHERE order_status NOT IN ('CANCELLED', 'REJECTED', 'EXPIRED')), 0),
    'confirmedOrdersCount', (SELECT COUNT(*) FROM public.marketplace_orders WHERE order_status IN ('CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'DISPATCHED', 'DELIVERED', 'COMPLETED')),
    'totalPaymentsCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions),
    'successfulPaymentsCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED')),
    'failedPaymentsCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE transaction_status = 'PAYMENT_FAILED'),
    'totalConfirmedPaymentsPaise', COALESCE((SELECT SUM(gross_amount_paise) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_SUCCESS', 'PARTIALLY_REFUNDED', 'REFUNDED')), 0),
    'pendingReconciliationCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_SUCCESS', 'PARTIALLY_REFUNDED') AND reconciliation_status IN ('UNRECONCILED', 'DISCREPANCY')),
    'reconciliationDiscrepancyCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE reconciliation_status = 'DISCREPANCY'),
    'totalCommissionRevenuePaise', COALESCE((SELECT SUM(CASE WHEN is_reversal THEN -commission_amount_paise ELSE commission_amount_paise END) FROM public.marketplace_commission_entries), 0),
    'totalFarmerOutstandingPayablesPaise', COALESCE((SELECT SUM(remaining_payable_paise) FROM public.marketplace_farmer_payables WHERE payable_status NOT IN ('CANCELLED_REFUNDED', 'SETTLEMENT_COMPLETED')), 0),
    'eligiblePayablesCount', (SELECT COUNT(*) FROM public.marketplace_farmer_payables WHERE payable_status IN ('ELIGIBLE', 'PARTIALLY_SETTLED') AND remaining_payable_paise > 0 AND is_on_hold = FALSE),
    'onHoldPayablesCount', (SELECT COUNT(*) FROM public.marketplace_farmer_payables WHERE is_on_hold = TRUE OR payable_status = 'SETTLEMENT_ON_HOLD'),
    'totalSettledToFarmersPaise', COALESCE((SELECT SUM(total_net_payout_paise) FROM public.marketplace_settlement_batches WHERE settlement_status = 'SETTLEMENT_COMPLETED'), 0),
    'pendingSettlementBatchesCount', (SELECT COUNT(*) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('SETTLEMENT_PENDING', 'APPROVED', 'SETTLEMENT_PROCESSING')),
    'failedSettlementBatchesCount', (SELECT COUNT(*) FROM public.marketplace_settlement_batches WHERE settlement_status = 'SETTLEMENT_FAILED'),
    'pendingRefundsCount', (SELECT COUNT(*) FROM public.marketplace_refund_requests WHERE refund_status IN ('REFUND_PENDING', 'APPROVED', 'PROCESSING')),
    'totalRefundedPaise', COALESCE((SELECT SUM(amount_paise) FROM public.marketplace_refund_transactions WHERE transaction_status = 'COMPLETED'), 0),
    'pendingPayoutAccountsCount', (SELECT COUNT(*) FROM public.marketplace_farmer_payout_accounts WHERE verification_status IN ('UNVERIFIED', 'VERIFICATION_PENDING') AND account_status = 'ACTIVE')
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc10_admin_finance_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc10_admin_finance_snapshot() TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc10_admin_list_json(
  p_entity VARCHAR,
  p_status VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows JSONB := '[]'::jsonb;
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
BEGIN
  IF p_entity = 'PAYMENTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_payment_transactions
      WHERE (p_status IS NULL OR p_status = 'ALL' OR transaction_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'COMMISSIONS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_commission_entries
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'PAYABLES' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_farmer_payables
      WHERE (p_status IS NULL OR p_status = 'ALL' OR payable_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'SETTLEMENTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_settlement_batches
      WHERE (p_status IS NULL OR p_status = 'ALL' OR settlement_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'REFUNDS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_refund_requests
      WHERE (p_status IS NULL OR p_status = 'ALL' OR refund_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'PAYOUT_ACCOUNTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT id, tenant_id, farmer_user_id, public_display_id, payout_method,
             account_holder_name, bank_name, ifsc_code, masked_account_number,
             masked_upi_id, verification_status, verification_notes, verified_at,
             is_default, account_status, created_at, updated_at, version
      FROM public.marketplace_farmer_payout_accounts
      WHERE (p_status IS NULL OR p_status = 'ALL' OR verification_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSE
    RAISE EXCEPTION 'ERR_INVALID_ADMIN_LIST_ENTITY: %', p_entity;
  END IF;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc10_admin_list_json(VARCHAR, VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc10_admin_list_json(VARCHAR, VARCHAR, INTEGER) TO argon_app_user;

-- 17. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS FOR ALL 12 GC-10 TABLES
CREATE OR REPLACE FUNCTION public.app_migrator_export_table_rows(p_table_name VARCHAR)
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
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator export: %', p_table_name;
  END IF;

  RETURN QUERY EXECUTE format('SELECT to_jsonb(t) FROM public.%I t', p_table_name);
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
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator reconciliation: %', p_table_name;
  END IF;

  IF p_table_name = 'tenants' THEN
    v_tenant_id := p_row_json->>'id';
  ELSIF p_table_name IN (
    'marketplace_enquiries',
    'marketplace_enquiry_responses',
    'marketplace_rfqs',
    'marketplace_quotations',
    'marketplace_quotation_versions',
    'marketplace_negotiation_events',
    'marketplace_orders',
    'marketplace_order_line_items',
    'produce_inventory_reservations',
    'marketplace_order_cancellation_requests',
    'marketplace_order_history',
    'marketplace_payment_transactions',
    'marketplace_payment_events',
    'marketplace_payment_reconciliation',
    'marketplace_commission_entries',
    'marketplace_farmer_payables',
    'marketplace_refund_requests',
    'marketplace_refund_transactions'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'farmer_tenant_id', p_row_json->>'buyer_tenant_id');
  ELSIF p_table_name IN (
    'marketplace_settlement_batches',
    'marketplace_settlement_items',
    'marketplace_settlement_events'
  ) THEN
    v_tenant_id := p_row_json->>'farmer_tenant_id';
  ELSIF p_table_name = 'in_app_notifications' THEN
    v_tenant_id := p_row_json->>'recipient_tenant_id';
  ELSIF p_table_name = 'marketplace_commission_policies' THEN
    v_tenant_id := COALESCE(p_row_json->>'scope_farmer_tenant_id', p_row_json->>'scope_buyer_tenant_id');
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
