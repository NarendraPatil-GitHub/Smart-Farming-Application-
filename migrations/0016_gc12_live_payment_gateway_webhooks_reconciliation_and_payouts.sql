-- ============================================================================
-- Migration: 0016_gc12_live_payment_gateway_webhooks_reconciliation_and_payouts.sql
-- Work Unit: GC-12 (KrishiSetu Live Payment Gateway, UPI Collection, Refunds &
--            Farmer Bank Settlements)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend GC-10 tables (marketplace_payment_transactions,
--      marketplace_payment_reconciliation, marketplace_refund_requests,
--      marketplace_farmer_payout_accounts, marketplace_settlement_batches,
--      marketplace_orders, in_app_notifications) to support Razorpay / RazorpayX
--      (and extensible Indian providers) UPI intent/QR, checkout, webhook
--      verification, automated reconciliation, key-versioned payout encryption,
--      penny-drop/VPA verification, and IMPS/NEFT/RTGS/UPI settlement execution
--      without creating duplicate financial ledgers.
--   2. Create 6 additive RLS-protected GC-12 operational & audit tables:
--        - marketplace_payment_webhook_events (atomic replay/dedup ledger)
--        - marketplace_provider_settlement_reports (reconciliation run ledger)
--        - marketplace_reconciliation_exceptions (manual review & escalation queue)
--        - marketplace_payout_account_verification_events (immutable verification audit)
--        - marketplace_payout_execution_attempts (immutable payout attempt & UTR ledger)
--        - marketplace_provider_fee_records (provider fee & GST/tax ledger in paise)
--   3. Create controlled SECURITY DEFINER routines for webhook routing/dedup
--      and verified finance-admin reconciliation/discrepancy governance.
--   4. Extend durable snapshot export & reconciliation whitelists for all 6 GC-12 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-12 EVENTS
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
    'DELIVERY_DISPUTE_UPDATED'
  ));

-- 2. ADDITIVELY EXTEND MARKETPLACE ORDERS FINANCIAL STATUS CHECK
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%financial_status%'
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
    'PAYMENT_EXPIRED',
    'PAYMENT_CANCELLED',
    'PAYMENT_RECONCILIATION',
    'RECONCILIATION_PENDING',
    'RECONCILED',
    'COMMISSION_CALCULATED',
    'FARMER_PAYABLE_CREATED',
    'SETTLEMENT_PENDING',
    'SETTLEMENT_PROCESSING',
    'SETTLEMENT_COMPLETED',
    'SETTLEMENT_FAILED',
    'SETTLEMENT_ON_HOLD',
    'PAYOUT_INITIATED',
    'PAYOUT_PENDING',
    'PAYOUT_SUCCESS',
    'PAYOUT_FAILED',
    'PAYOUT_REVERSED',
    'REFUND_PENDING',
    'PARTIALLY_REFUNDED',
    'REFUNDED',
    'DISPUTED'
  ));

-- 3. ADDITIVELY EXTEND MARKETPLACE_PAYMENT_TRANSACTIONS FOR LIVE GATEWAY & UPI COLLECTION
ALTER TABLE public.marketplace_payment_transactions
  ADD COLUMN IF NOT EXISTS provider_order_id VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS provider_fee_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_tax_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_settlement_paise BIGINT NULL,
  ADD COLUMN IF NOT EXISTS provider_settlement_ref VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS provider_settlement_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS checkout_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL,
  ALTER COLUMN reconciliation_status TYPE VARCHAR(36);

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_payment_transactions'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%payment_provider%'
        OR pg_get_constraintdef(oid) LIKE '%payment_method%'
        OR pg_get_constraintdef(oid) LIKE '%transaction_status%'
        OR pg_get_constraintdef(oid) LIKE '%reconciliation_status%'
        OR conname = 'chk_payment_tx_provider_fees_non_negative'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_payment_transactions DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_payment_transactions
  ADD CONSTRAINT chk_payment_tx_provider
  CHECK (payment_provider IN (
    'SANDBOX_MOCK',
    'MANUAL_OFFLINE',
    'UPI_ADAPTER',
    'GATEWAY_ADAPTER',
    'BANK_NEFT_IMPS',
    'RAZORPAY',
    'CASHFREE',
    'PAYU'
  ));

ALTER TABLE public.marketplace_payment_transactions
  ADD CONSTRAINT chk_payment_tx_method
  CHECK (payment_method IN (
    'UPI',
    'UPI_INTENT',
    'UPI_QR',
    'NET_BANKING',
    'CARD',
    'BANK_TRANSFER',
    'PAYMENT_GATEWAY',
    'MANUAL_RECORD',
    'CASH'
  ));

ALTER TABLE public.marketplace_payment_transactions
  ADD CONSTRAINT chk_payment_tx_status
  CHECK (transaction_status IN (
    'CREATED',
    'PAYMENT_PENDING',
    'PAYMENT_INITIATED',
    'PAYMENT_PROCESSING',
    'PAYMENT_SUCCESS',
    'RECONCILIATION_PENDING',
    'RECONCILED',
    'PAYMENT_FAILED',
    'PAYMENT_EXPIRED',
    'PAYMENT_CANCELLED',
    'PAYMENT_DISPUTED',
    'REFUND_PENDING',
    'PARTIALLY_REFUNDED',
    'REFUNDED',
    'DISPUTED'
  ));

ALTER TABLE public.marketplace_payment_transactions
  ADD CONSTRAINT chk_payment_tx_reconciliation_status
  CHECK (reconciliation_status IN (
    'UNRECONCILED',
    'MATCHED',
    'DISCREPANCY',
    'RECONCILED',
    'AMOUNT_MISMATCH',
    'MISSING_PROVIDER_TRANSACTION',
    'DUPLICATE_PROVIDER_TRANSACTION',
    'SETTLEMENT_PENDING',
    'SETTLEMENT_DISCREPANCY',
    'MANUAL_REVIEW_REQUIRED'
  ));

ALTER TABLE public.marketplace_payment_transactions
  ADD CONSTRAINT chk_payment_tx_provider_fees_non_negative
  CHECK (provider_fee_paise >= 0 AND provider_tax_paise >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_tx_provider_order_id
  ON public.marketplace_payment_transactions (provider_order_id)
  WHERE provider_order_id IS NOT NULL;

-- 4. ADDITIVELY EXTEND MARKETPLACE_PAYMENT_RECONCILIATION
ALTER TABLE public.marketplace_payment_reconciliation
  ADD COLUMN IF NOT EXISTS provider_fee_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_tax_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_settlement_paise BIGINT NULL,
  ADD COLUMN IF NOT EXISTS provider_settlement_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS reconciliation_run_id UUID NULL,
  ADD COLUMN IF NOT EXISTS reviewed_by_user_id UUID NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS review_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS escalation_status VARCHAR(24) NOT NULL DEFAULT 'NONE',
  ALTER COLUMN reconciliation_status TYPE VARCHAR(36);

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_payment_reconciliation'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%reconciliation_status%'
        OR pg_get_constraintdef(oid) LIKE '%escalation_status%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_payment_reconciliation DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_payment_reconciliation
  ADD CONSTRAINT chk_payment_reconciliation_status
  CHECK (reconciliation_status IN (
    'MATCHED',
    'DISCREPANCY',
    'RECONCILED',
    'AMOUNT_MISMATCH',
    'MISSING_PROVIDER_TRANSACTION',
    'DUPLICATE_PROVIDER_TRANSACTION',
    'SETTLEMENT_PENDING',
    'SETTLEMENT_DISCREPANCY',
    'MANUAL_REVIEW_REQUIRED'
  ));

ALTER TABLE public.marketplace_payment_reconciliation
  ADD CONSTRAINT chk_payment_reconciliation_escalation
  CHECK (escalation_status IN ('NONE', 'OPEN', 'ESCALATED', 'RESOLVED'));

-- 5. ADDITIVELY EXTEND MARKETPLACE_REFUND_REQUESTS
ALTER TABLE public.marketplace_refund_requests
  ADD COLUMN IF NOT EXISTS provider_refund_id VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ NULL;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_refund_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%refund_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_refund_requests DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_refund_requests
  ADD CONSTRAINT chk_refund_requests_status
  CHECK (refund_status IN (
    'REFUND_REQUESTED',
    'REFUND_APPROVED',
    'REFUND_INITIATED',
    'REFUND_PENDING',
    'REFUND_SUCCESS',
    'REFUND_FAILED',
    'REFUND_REJECTED',
    'REFUND_REQUIRES_REVIEW',
    'APPROVED',
    'PROCESSING',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
    'REJECTED',
    'FAILED'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS uq_refund_requests_provider_refund_id
  ON public.marketplace_refund_requests (provider_refund_id)
  WHERE provider_refund_id IS NOT NULL;

-- 6. ADDITIVELY EXTEND MARKETPLACE_FARMER_PAYOUT_ACCOUNTS
ALTER TABLE public.marketplace_farmer_payout_accounts
  ADD COLUMN IF NOT EXISTS consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS consent_granted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS encryption_key_id VARCHAR(64) NOT NULL DEFAULT 'v1-primary',
  ADD COLUMN IF NOT EXISTS provider_contact_id VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS provider_fund_account_id VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS provider_validation_id VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS verified_beneficiary_name VARCHAR(180) NULL,
  ADD COLUMN IF NOT EXISTS verification_failure_reason TEXT NULL,
  ALTER COLUMN verification_status TYPE VARCHAR(36);

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_farmer_payout_accounts'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%verification_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_farmer_payout_accounts DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_farmer_payout_accounts
  ADD CONSTRAINT chk_farmer_payout_accounts_verification_status
  CHECK (verification_status IN (
    'UNVERIFIED',
    'VERIFICATION_PENDING',
    'PENDING_VERIFICATION',
    'VERIFICATION_IN_PROGRESS',
    'VERIFIED',
    'REJECTED',
    'FAILED',
    'SUSPENDED'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS uq_payout_accounts_provider_validation_id
  ON public.marketplace_farmer_payout_accounts (provider_validation_id)
  WHERE provider_validation_id IS NOT NULL;

-- 7. ADDITIVELY EXTEND MARKETPLACE_SETTLEMENT_BATCHES
ALTER TABLE public.marketplace_settlement_batches
  ADD COLUMN IF NOT EXISTS payout_rail VARCHAR(24) NULL,
  ADD COLUMN IF NOT EXISTS provider_payout_id VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS bank_utr_reference VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS bank_charges_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ NULL;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_settlement_batches'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%settlement_status%'
        OR pg_get_constraintdef(oid) LIKE '%payout_provider%'
        OR pg_get_constraintdef(oid) LIKE '%payout_rail%'
        OR conname = 'chk_settlement_batches_bank_charges_non_negative'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_settlement_batches DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_settlement_batches
  ADD CONSTRAINT chk_settlement_batches_status
  CHECK (settlement_status IN (
    'SETTLEMENT_PENDING',
    'APPROVED',
    'SETTLEMENT_PROCESSING',
    'SETTLEMENT_COMPLETED',
    'SETTLEMENT_FAILED',
    'SETTLEMENT_ON_HOLD',
    'CANCELLED',
    'PAYOUT_INITIATED',
    'PAYOUT_PENDING',
    'PAYOUT_SUCCESS',
    'RECONCILED',
    'PAYOUT_FAILED',
    'PAYOUT_REVERSED',
    'PAYOUT_REQUIRES_REVIEW'
  ));

ALTER TABLE public.marketplace_settlement_batches
  ADD CONSTRAINT chk_settlement_batches_payout_provider
  CHECK (payout_provider IN (
    'SANDBOX_MOCK',
    'MANUAL_BANK_TRANSFER',
    'MANUAL_OFFLINE',
    'UPI_PAYOUT_ADAPTER',
    'IMPS_NEFT_ADAPTER',
    'RAZORPAYX',
    'CASHFREE_PAYOUTS'
  ));

ALTER TABLE public.marketplace_settlement_batches
  ADD CONSTRAINT chk_settlement_batches_payout_rail
  CHECK (payout_rail IS NULL OR payout_rail IN ('IMPS', 'NEFT', 'RTGS', 'UPI', 'MANUAL'));

ALTER TABLE public.marketplace_settlement_batches
  ADD CONSTRAINT chk_settlement_batches_bank_charges_non_negative
  CHECK (bank_charges_paise >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_settlement_batches_provider_payout_id
  ON public.marketplace_settlement_batches (provider_payout_id)
  WHERE provider_payout_id IS NOT NULL;

-- 8. TABLE 1: MARKETPLACE PAYMENT & PAYOUT WEBHOOK EVENTS (ATOMIC REPLAY / DEDUP LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_payment_webhook_events (
  id UUID PRIMARY KEY,
  provider_name VARCHAR(32) NOT NULL,
  webhook_channel VARCHAR(16) NOT NULL CHECK (webhook_channel IN ('PAYMENT', 'PAYOUT')),
  provider_event_id VARCHAR(160) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  signature_header_present BOOLEAN NOT NULL DEFAULT FALSE,
  raw_payload_sha256 VARCHAR(64) NOT NULL,
  provider_event_timestamp TIMESTAMPTZ NULL,
  processing_status VARCHAR(32) NOT NULL DEFAULT 'RECEIVED'
    CHECK (processing_status IN (
      'RECEIVED',
      'PROCESSED',
      'DUPLICATE_IGNORED',
      'REJECTED_SIGNATURE',
      'REJECTED_REPLAY',
      'REJECTED_VALIDATION',
      'FAILED'
    )),
  http_status_code INTEGER NOT NULL DEFAULT 200,
  error_code VARCHAR(80) NULL,
  error_detail TEXT NULL,
  farmer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  payment_transaction_id UUID NULL REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  refund_request_id UUID NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  settlement_batch_id UUID NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  payout_account_id UUID NULL REFERENCES public.marketplace_farmer_payout_accounts(id) ON DELETE RESTRICT,
  sanitized_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  processed_at TIMESTAMPTZ NULL,
  CONSTRAINT uq_webhook_provider_event_id UNIQUE (provider_name, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_channel_status
  ON public.marketplace_payment_webhook_events (webhook_channel, processing_status, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_payment_tx
  ON public.marketplace_payment_webhook_events (payment_transaction_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_settlement
  ON public.marketplace_payment_webhook_events (settlement_batch_id, received_at DESC);

-- 9. TABLE 2: MARKETPLACE PROVIDER SETTLEMENT REPORTS (RECONCILIATION RUN LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_provider_settlement_reports (
  id UUID PRIMARY KEY,
  report_reference VARCHAR(48) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  provider_name VARCHAR(32) NOT NULL,
  run_mode VARCHAR(24) NOT NULL CHECK (run_mode IN ('SCHEDULED', 'MANUAL', 'REPORT_IMPORT')),
  window_start_at TIMESTAMPTZ NULL,
  window_end_at TIMESTAMPTZ NULL,
  provider_settlement_ref VARCHAR(120) NULL,
  total_checked_count INTEGER NOT NULL DEFAULT 0 CHECK (total_checked_count >= 0),
  matched_count INTEGER NOT NULL DEFAULT 0 CHECK (matched_count >= 0),
  reconciled_count INTEGER NOT NULL DEFAULT 0 CHECK (reconciled_count >= 0),
  discrepancy_count INTEGER NOT NULL DEFAULT 0 CHECK (discrepancy_count >= 0),
  missing_provider_count INTEGER NOT NULL DEFAULT 0 CHECK (missing_provider_count >= 0),
  duplicate_provider_count INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_provider_count >= 0),
  expected_gross_paise BIGINT NOT NULL DEFAULT 0 CHECK (expected_gross_paise >= 0),
  provider_captured_paise BIGINT NOT NULL DEFAULT 0 CHECK (provider_captured_paise >= 0),
  total_provider_fees_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_provider_fees_paise >= 0),
  total_provider_tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_provider_tax_paise >= 0),
  total_net_settlement_paise BIGINT NOT NULL DEFAULT 0,
  run_status VARCHAR(36) NOT NULL DEFAULT 'COMPLETED'
    CHECK (run_status IN ('RUNNING', 'COMPLETED', 'COMPLETED_WITH_EXCEPTIONS', 'FAILED')),
  source_digest_sha256 VARCHAR(64) NULL,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  triggered_by_user_id UUID NULL,
  triggered_by_display_name VARCHAR(160) NOT NULL DEFAULT 'System',
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  completed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_provider_settlement_reports_created
  ON public.marketplace_provider_settlement_reports (provider_name, run_status, created_at DESC);

-- 10. TABLE 3: MARKETPLACE RECONCILIATION EXCEPTIONS (MANUAL REVIEW & ESCALATION QUEUE)
CREATE TABLE IF NOT EXISTS public.marketplace_reconciliation_exceptions (
  id UUID PRIMARY KEY,
  exception_reference VARCHAR(48) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  reconciliation_run_id UUID NULL REFERENCES public.marketplace_provider_settlement_reports(id) ON DELETE RESTRICT,
  payment_transaction_id UUID NULL REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  settlement_batch_id UUID NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  order_id UUID NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  provider_name VARCHAR(32) NOT NULL,
  provider_reference VARCHAR(120) NULL,
  exception_type VARCHAR(40) NOT NULL
    CHECK (exception_type IN (
      'AMOUNT_MISMATCH',
      'CURRENCY_MISMATCH',
      'MISSING_PROVIDER_TRANSACTION',
      'DUPLICATE_PROVIDER_TRANSACTION',
      'SETTLEMENT_PENDING',
      'SETTLEMENT_DISCREPANCY',
      'SUSPICIOUS_CALLBACK',
      'PAYOUT_DISCREPANCY',
      'MANUAL_REVIEW_REQUIRED'
    )),
  severity VARCHAR(16) NOT NULL DEFAULT 'HIGH' CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  expected_amount_paise BIGINT NOT NULL DEFAULT 0,
  provider_amount_paise BIGINT NOT NULL DEFAULT 0,
  variance_paise BIGINT NOT NULL DEFAULT 0,
  provider_fee_paise BIGINT NOT NULL DEFAULT 0,
  provider_tax_paise BIGINT NOT NULL DEFAULT 0,
  review_status VARCHAR(24) NOT NULL DEFAULT 'OPEN'
    CHECK (review_status IN ('OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED')),
  details_text TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewed_by_user_id UUID NULL,
  reviewed_by_display_name VARCHAR(160) NULL,
  review_notes TEXT NULL,
  reviewed_at TIMESTAMPTZ NULL,
  escalated_at TIMESTAMPTZ NULL,
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_exceptions_status
  ON public.marketplace_reconciliation_exceptions (review_status, exception_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reconciliation_exceptions_payment
  ON public.marketplace_reconciliation_exceptions (payment_transaction_id, created_at DESC);

-- 11. TABLE 4: MARKETPLACE PAYOUT ACCOUNT VERIFICATION EVENTS (IMMUTABLE AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS public.marketplace_payout_account_verification_events (
  id UUID PRIMARY KEY,
  payout_account_id UUID NOT NULL REFERENCES public.marketplace_farmer_payout_accounts(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  provider_name VARCHAR(32) NOT NULL,
  verification_method VARCHAR(32) NOT NULL
    CHECK (verification_method IN ('PENNY_DROP', 'UPI_VPA_VALIDATION', 'IFSC_FORMAT_CHECK', 'ADMIN_MANUAL_REVIEW')),
  provider_validation_id VARCHAR(120) NULL,
  consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_granted_at TIMESTAMPTZ NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  beneficiary_name_returned VARCHAR(180) NULL,
  name_match_score INTEGER NULL CHECK (name_match_score IS NULL OR (name_match_score >= 0 AND name_match_score <= 100)),
  failure_reason TEXT NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('FARMER', 'ADMIN', 'PROVIDER', 'SYSTEM')),
  actor_user_id UUID NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  sanitized_provider_response_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_payout_acct_verif_events_account
  ON public.marketplace_payout_account_verification_events (payout_account_id, created_at ASC);

-- 12. TABLE 5: MARKETPLACE PAYOUT EXECUTION ATTEMPTS (IMMUTABLE ATTEMPT & UTR LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_payout_execution_attempts (
  id UUID PRIMARY KEY,
  settlement_batch_id UUID NOT NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  payout_account_id UUID NOT NULL REFERENCES public.marketplace_farmer_payout_accounts(id) ON DELETE RESTRICT,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  payout_provider VARCHAR(32) NOT NULL,
  payout_rail VARCHAR(24) NOT NULL CHECK (payout_rail IN ('IMPS', 'NEFT', 'RTGS', 'UPI', 'MANUAL')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  bank_charges_paise BIGINT NOT NULL DEFAULT 0 CHECK (bank_charges_paise >= 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  provider_payout_id VARCHAR(120) NULL UNIQUE,
  bank_utr_reference VARCHAR(120) NULL,
  attempt_status VARCHAR(32) NOT NULL DEFAULT 'PAYOUT_INITIATED'
    CHECK (attempt_status IN (
      'PAYOUT_INITIATED',
      'PAYOUT_PENDING',
      'PAYOUT_SUCCESS',
      'PAYOUT_FAILED',
      'PAYOUT_REVERSED',
      'PAYOUT_REQUIRES_REVIEW'
    )),
  failure_reason TEXT NULL,
  initiated_by_user_id UUID NOT NULL,
  initiated_by_display_name VARCHAR(160) NOT NULL,
  sanitized_provider_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  initiated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  confirmed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_payout_attempt_batch_num UNIQUE (settlement_batch_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_payout_attempts_batch_created
  ON public.marketplace_payout_execution_attempts (settlement_batch_id, created_at DESC);

-- 13. TABLE 6: MARKETPLACE PROVIDER FEE RECORDS (EXACT INTEGER PAISE FEE & TAX LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_provider_fee_records (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  fee_category VARCHAR(24) NOT NULL CHECK (fee_category IN ('PAYMENT_GATEWAY', 'REFUND', 'PAYOUT_BANK_CHARGE')),
  provider_name VARCHAR(32) NOT NULL,
  payment_transaction_id UUID NULL REFERENCES public.marketplace_payment_transactions(id) ON DELETE RESTRICT,
  refund_request_id UUID NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  settlement_batch_id UUID NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  gross_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (gross_amount_paise >= 0),
  provider_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (provider_fee_paise >= 0),
  provider_tax_paise BIGINT NOT NULL DEFAULT 0 CHECK (provider_tax_paise >= 0),
  net_amount_paise BIGINT NOT NULL DEFAULT 0,
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  provider_reference VARCHAR(120) NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_provider_fee_records_category_date
  ON public.marketplace_provider_fee_records (fee_category, provider_name, recorded_at DESC);

-- 14. STRICT MULTI-TENANT RLS ON ALL 6 ADDITIVE GC-12 TABLES (NO FORCE ROW LEVEL SECURITY)
ALTER TABLE public.marketplace_payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_provider_settlement_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_reconciliation_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payout_account_verification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payout_execution_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_provider_fee_records ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.marketplace_payment_webhook_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_provider_settlement_reports NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_reconciliation_exceptions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payout_account_verification_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_payout_execution_attempts NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_provider_fee_records NO FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_webhook_events_isolation ON public.marketplace_payment_webhook_events;
CREATE POLICY rls_webhook_events_isolation
  ON public.marketplace_payment_webhook_events
  FOR SELECT
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

-- Settlement reports are platform-wide admin reconciliation ledgers; regular tenant reads are blocked by default
DROP POLICY IF EXISTS rls_provider_settlement_reports_admin_only ON public.marketplace_provider_settlement_reports;
CREATE POLICY rls_provider_settlement_reports_admin_only
  ON public.marketplace_provider_settlement_reports
  FOR SELECT
  USING (FALSE);

DROP POLICY IF EXISTS rls_reconciliation_exceptions_isolation ON public.marketplace_reconciliation_exceptions;
CREATE POLICY rls_reconciliation_exceptions_isolation
  ON public.marketplace_reconciliation_exceptions
  FOR SELECT
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_payout_acct_verif_events_isolation ON public.marketplace_payout_account_verification_events;
CREATE POLICY rls_payout_acct_verif_events_isolation
  ON public.marketplace_payout_account_verification_events
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_payout_execution_attempts_isolation ON public.marketplace_payout_execution_attempts;
CREATE POLICY rls_payout_execution_attempts_isolation
  ON public.marketplace_payout_execution_attempts
  FOR ALL
  USING (farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (farmer_tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_provider_fee_records_isolation ON public.marketplace_provider_fee_records;
CREATE POLICY rls_provider_fee_records_isolation
  ON public.marketplace_provider_fee_records
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

-- Note: NO DELETE grants on financial tables to enforce immutability
GRANT SELECT, INSERT, UPDATE ON
  public.marketplace_payment_webhook_events,
  public.marketplace_provider_settlement_reports,
  public.marketplace_reconciliation_exceptions,
  public.marketplace_payout_account_verification_events,
  public.marketplace_payout_execution_attempts,
  public.marketplace_provider_fee_records
TO argon_app_user;

-- 15. CONTROLLED SECURITY DEFINER ROUTINES FOR SIGNED WEBHOOK ROUTING & ADMIN GOVERNANCE
CREATE OR REPLACE FUNCTION public.app_gc12_record_webhook_event(
  p_id UUID,
  p_provider_name VARCHAR,
  p_webhook_channel VARCHAR,
  p_provider_event_id VARCHAR,
  p_event_type VARCHAR,
  p_signature_verified BOOLEAN,
  p_signature_header_present BOOLEAN,
  p_raw_payload_sha256 VARCHAR,
  p_provider_event_timestamp TIMESTAMPTZ,
  p_processing_status VARCHAR,
  p_http_status_code INTEGER,
  p_error_code VARCHAR,
  p_error_detail TEXT,
  p_sanitized_payload_json JSONB
)
RETURNS TABLE (
  inserted BOOLEAN,
  event_id UUID,
  existing_status VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing_id UUID;
  v_existing_status VARCHAR;
BEGIN
  INSERT INTO public.marketplace_payment_webhook_events (
    id, provider_name, webhook_channel, provider_event_id, event_type,
    signature_verified, signature_header_present, raw_payload_sha256,
    provider_event_timestamp, processing_status, http_status_code,
    error_code, error_detail, sanitized_payload_json
  ) VALUES (
    p_id, p_provider_name, p_webhook_channel, p_provider_event_id, p_event_type,
    p_signature_verified, p_signature_header_present, p_raw_payload_sha256,
    p_provider_event_timestamp, p_processing_status, p_http_status_code,
    p_error_code, p_error_detail, COALESCE(p_sanitized_payload_json, '{}'::jsonb)
  )
  ON CONFLICT (provider_name, provider_event_id) DO NOTHING
  RETURNING public.marketplace_payment_webhook_events.id INTO v_existing_id;

  IF v_existing_id IS NOT NULL THEN
    RETURN QUERY SELECT TRUE, v_existing_id, p_processing_status;
    RETURN;
  END IF;

  SELECT w.id, w.processing_status
  INTO v_existing_id, v_existing_status
  FROM public.marketplace_payment_webhook_events w
  WHERE w.provider_name = p_provider_name
    AND w.provider_event_id = p_provider_event_id
  LIMIT 1;

  RETURN QUERY SELECT FALSE, v_existing_id, v_existing_status;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_record_webhook_event(
  UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, BOOLEAN, VARCHAR, TIMESTAMPTZ, VARCHAR, INTEGER, VARCHAR, TEXT, JSONB
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_record_webhook_event(
  UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BOOLEAN, BOOLEAN, VARCHAR, TIMESTAMPTZ, VARCHAR, INTEGER, VARCHAR, TEXT, JSONB
) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_update_webhook_event_result(
  p_id UUID,
  p_processing_status VARCHAR,
  p_http_status_code INTEGER,
  p_error_code VARCHAR,
  p_error_detail TEXT,
  p_farmer_tenant_id UUID,
  p_buyer_tenant_id UUID,
  p_payment_transaction_id UUID,
  p_refund_request_id UUID,
  p_settlement_batch_id UUID,
  p_payout_account_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.marketplace_payment_webhook_events
  SET processing_status = p_processing_status,
      http_status_code = p_http_status_code,
      error_code = p_error_code,
      error_detail = p_error_detail,
      farmer_tenant_id = COALESCE(p_farmer_tenant_id, farmer_tenant_id),
      buyer_tenant_id = COALESCE(p_buyer_tenant_id, buyer_tenant_id),
      payment_transaction_id = COALESCE(p_payment_transaction_id, payment_transaction_id),
      refund_request_id = COALESCE(p_refund_request_id, refund_request_id),
      settlement_batch_id = COALESCE(p_settlement_batch_id, settlement_batch_id),
      payout_account_id = COALESCE(p_payout_account_id, payout_account_id),
      processed_at = clock_timestamp()
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_update_webhook_event_result(
  UUID, VARCHAR, INTEGER, VARCHAR, TEXT, UUID, UUID, UUID, UUID, UUID, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_update_webhook_event_result(
  UUID, VARCHAR, INTEGER, VARCHAR, TEXT, UUID, UUID, UUID, UUID, UUID, UUID
) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_lookup_payment_for_webhook(
  p_provider_order_id VARCHAR DEFAULT NULL,
  p_provider_intent_id VARCHAR DEFAULT NULL,
  p_gateway_reference VARCHAR DEFAULT NULL,
  p_payment_reference VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  payment_id UUID,
  order_id UUID,
  buyer_tenant_id UUID,
  farmer_tenant_id UUID,
  gross_amount_paise BIGINT,
  currency_code VARCHAR,
  transaction_status VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p.id,
    p.order_id,
    p.buyer_tenant_id,
    p.farmer_tenant_id,
    p.gross_amount_paise,
    p.currency_code,
    p.transaction_status
  FROM public.marketplace_payment_transactions p
  WHERE (p_provider_order_id IS NOT NULL AND p.provider_order_id = p_provider_order_id)
     OR (p_provider_intent_id IS NOT NULL AND p.provider_intent_id = p_provider_intent_id)
     OR (p_gateway_reference IS NOT NULL AND p.gateway_reference = p_gateway_reference)
     OR (p_payment_reference IS NOT NULL AND p.payment_reference = p_payment_reference)
  ORDER BY p.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_lookup_payment_for_webhook(VARCHAR, VARCHAR, VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_lookup_payment_for_webhook(VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_lookup_refund_for_webhook(
  p_provider_refund_id VARCHAR DEFAULT NULL,
  p_refund_reference VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  refund_id UUID,
  payment_transaction_id UUID,
  order_id UUID,
  buyer_tenant_id UUID,
  farmer_tenant_id UUID,
  refund_status VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    r.id,
    r.payment_transaction_id,
    r.order_id,
    r.buyer_tenant_id,
    r.farmer_tenant_id,
    r.refund_status
  FROM public.marketplace_refund_requests r
  WHERE (p_provider_refund_id IS NOT NULL AND r.provider_refund_id = p_provider_refund_id)
     OR (p_refund_reference IS NOT NULL AND r.refund_reference = p_refund_reference)
  ORDER BY r.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_lookup_refund_for_webhook(VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_lookup_refund_for_webhook(VARCHAR, VARCHAR) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_lookup_payout_for_webhook(
  p_provider_payout_id VARCHAR DEFAULT NULL,
  p_payout_reference VARCHAR DEFAULT NULL,
  p_batch_reference VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  settlement_batch_id UUID,
  farmer_tenant_id UUID,
  settlement_status VARCHAR,
  total_net_payout_paise BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    s.id,
    s.farmer_tenant_id,
    s.settlement_status,
    s.total_net_payout_paise
  FROM public.marketplace_settlement_batches s
  WHERE (p_provider_payout_id IS NOT NULL AND s.provider_payout_id = p_provider_payout_id)
     OR (p_payout_reference IS NOT NULL AND s.payout_reference = p_payout_reference)
     OR (p_batch_reference IS NOT NULL AND s.batch_reference = p_batch_reference)
  ORDER BY s.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_lookup_payout_for_webhook(VARCHAR, VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_lookup_payout_for_webhook(VARCHAR, VARCHAR, VARCHAR) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_lookup_payout_account_for_webhook(
  p_provider_validation_id VARCHAR DEFAULT NULL,
  p_provider_fund_account_id VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  payout_account_id UUID,
  tenant_id UUID,
  verification_status VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    pa.id,
    pa.tenant_id,
    pa.verification_status
  FROM public.marketplace_farmer_payout_accounts pa
  WHERE (p_provider_validation_id IS NOT NULL AND pa.provider_validation_id = p_provider_validation_id)
     OR (p_provider_fund_account_id IS NOT NULL AND pa.provider_fund_account_id = p_provider_fund_account_id)
  ORDER BY pa.created_at DESC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_lookup_payout_account_for_webhook(VARCHAR, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_lookup_payout_account_for_webhook(VARCHAR, VARCHAR) TO argon_app_user;

-- Admin cross-tenant reconciliation report insert/update & exception management (caller MUST be verified finance admin)
CREATE OR REPLACE FUNCTION public.app_gc12_admin_save_settlement_report(
  p_row_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.marketplace_provider_settlement_reports;
BEGIN
  INSERT INTO public.marketplace_provider_settlement_reports
  SELECT * FROM jsonb_populate_record(NULL::public.marketplace_provider_settlement_reports, p_row_json)
  ON CONFLICT (id) DO UPDATE SET
    total_checked_count = EXCLUDED.total_checked_count,
    matched_count = EXCLUDED.matched_count,
    reconciled_count = EXCLUDED.reconciled_count,
    discrepancy_count = EXCLUDED.discrepancy_count,
    missing_provider_count = EXCLUDED.missing_provider_count,
    duplicate_provider_count = EXCLUDED.duplicate_provider_count,
    expected_gross_paise = EXCLUDED.expected_gross_paise,
    provider_captured_paise = EXCLUDED.provider_captured_paise,
    total_provider_fees_paise = EXCLUDED.total_provider_fees_paise,
    total_provider_tax_paise = EXCLUDED.total_provider_tax_paise,
    total_net_settlement_paise = EXCLUDED.total_net_settlement_paise,
    run_status = EXCLUDED.run_status,
    summary_json = EXCLUDED.summary_json,
    completed_at = EXCLUDED.completed_at
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_admin_save_settlement_report(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_admin_save_settlement_report(JSONB) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_admin_insert_reconciliation_exception(
  p_row_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.marketplace_reconciliation_exceptions;
BEGIN
  INSERT INTO public.marketplace_reconciliation_exceptions
  SELECT * FROM jsonb_populate_record(NULL::public.marketplace_reconciliation_exceptions, p_row_json)
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_admin_insert_reconciliation_exception(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_admin_insert_reconciliation_exception(JSONB) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc12_admin_update_reconciliation_exception(
  p_exception_id UUID,
  p_review_status VARCHAR,
  p_reviewed_by_user_id UUID,
  p_reviewed_by_display_name VARCHAR,
  p_review_notes TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.marketplace_reconciliation_exceptions;
BEGIN
  UPDATE public.marketplace_reconciliation_exceptions
  SET review_status = p_review_status,
      reviewed_by_user_id = p_reviewed_by_user_id,
      reviewed_by_display_name = p_reviewed_by_display_name,
      review_notes = p_review_notes,
      reviewed_at = clock_timestamp(),
      escalated_at = CASE WHEN p_review_status = 'ESCALATED' THEN clock_timestamp() ELSE escalated_at END,
      resolved_at = CASE WHEN p_review_status = 'RESOLVED' THEN clock_timestamp() ELSE resolved_at END,
      updated_at = clock_timestamp()
  WHERE id = p_exception_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_admin_update_reconciliation_exception(UUID, VARCHAR, UUID, VARCHAR, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_admin_update_reconciliation_exception(UUID, VARCHAR, UUID, VARCHAR, TEXT) TO argon_app_user;

-- Admin cross-tenant GC-12 operational & financial metrics snapshot (caller MUST be verified finance admin)
CREATE OR REPLACE FUNCTION public.app_gc12_admin_gc12_snapshot()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'totalProviderFeesPaise', COALESCE((SELECT SUM(provider_fee_paise) FROM public.marketplace_provider_fee_records), 0),
    'totalProviderTaxPaise', COALESCE((SELECT SUM(provider_tax_paise) FROM public.marketplace_provider_fee_records), 0),
    'totalBankPayoutChargesPaise', COALESCE((SELECT SUM(bank_charges_paise) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('SETTLEMENT_COMPLETED', 'PAYOUT_SUCCESS', 'RECONCILED')), 0),
    'openReconciliationExceptionsCount', (SELECT COUNT(*) FROM public.marketplace_reconciliation_exceptions WHERE review_status IN ('OPEN', 'UNDER_REVIEW', 'ESCALATED')),
    'escalatedExceptionsCount', (SELECT COUNT(*) FROM public.marketplace_reconciliation_exceptions WHERE review_status = 'ESCALATED'),
    'suspiciousOrDuplicateAlertsCount', (SELECT COUNT(*) FROM public.marketplace_reconciliation_exceptions WHERE exception_type IN ('DUPLICATE_PROVIDER_TRANSACTION', 'SUSPICIOUS_CALLBACK') AND review_status <> 'RESOLVED'),
    'rejectedWebhookEventsCount', (SELECT COUNT(*) FROM public.marketplace_payment_webhook_events WHERE processing_status IN ('REJECTED_SIGNATURE', 'REJECTED_REPLAY', 'REJECTED_VALIDATION')),
    'processedWebhookEventsCount', (SELECT COUNT(*) FROM public.marketplace_payment_webhook_events WHERE processing_status = 'PROCESSED'),
    'failedRefundsCount', (SELECT COUNT(*) FROM public.marketplace_refund_requests WHERE refund_status IN ('FAILED', 'REFUND_FAILED', 'REFUND_REQUIRES_REVIEW')),
    'activePayoutsInFlightCount', (SELECT COUNT(*) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('PAYOUT_INITIATED', 'PAYOUT_PENDING', 'SETTLEMENT_PROCESSING')),
    'failedOrReversedPayoutsCount', (SELECT COUNT(*) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('SETTLEMENT_FAILED', 'PAYOUT_FAILED', 'PAYOUT_REVERSED', 'PAYOUT_REQUIRES_REVIEW')),
    'reconciledPaymentsCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE reconciliation_status = 'RECONCILED')
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_admin_gc12_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_admin_gc12_snapshot() TO argon_app_user;

-- Admin cross-tenant GC-12 list helper (caller MUST be verified finance admin)
CREATE OR REPLACE FUNCTION public.app_gc12_admin_list_json(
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
  IF p_entity = 'WEBHOOK_EVENTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_payment_webhook_events
      WHERE (p_status IS NULL OR p_status = 'ALL' OR processing_status = p_status)
      ORDER BY received_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'SETTLEMENT_REPORTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_provider_settlement_reports
      WHERE (p_status IS NULL OR p_status = 'ALL' OR run_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'RECONCILIATION_EXCEPTIONS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_reconciliation_exceptions
      WHERE (p_status IS NULL OR p_status = 'ALL' OR review_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'PAYOUT_ATTEMPTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_payout_execution_attempts
      WHERE (p_status IS NULL OR p_status = 'ALL' OR attempt_status = p_status)
      ORDER BY initiated_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'PROVIDER_FEES' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_provider_fee_records
      WHERE (p_status IS NULL OR p_status = 'ALL' OR fee_category = p_status)
      ORDER BY recorded_at DESC LIMIT v_lim
    ) t;
  ELSE
    RAISE EXCEPTION 'ERR_INVALID_GC12_ADMIN_ENTITY: %', p_entity;
  END IF;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc12_admin_list_json(VARCHAR, VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc12_admin_list_json(VARCHAR, VARCHAR, INTEGER) TO argon_app_user;

-- Also update GC-10 admin snapshot so new GC-12 terminal/in-flight statuses are counted accurately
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
    'successfulPaymentsCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_SUCCESS', 'RECONCILIATION_PENDING', 'RECONCILED', 'PARTIALLY_REFUNDED', 'REFUNDED')),
    'failedPaymentsCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_FAILED', 'PAYMENT_EXPIRED')),
    'totalConfirmedPaymentsPaise', COALESCE((SELECT SUM(gross_amount_paise) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_SUCCESS', 'RECONCILIATION_PENDING', 'RECONCILED', 'PARTIALLY_REFUNDED', 'REFUNDED')), 0),
    'pendingReconciliationCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE transaction_status IN ('PAYMENT_SUCCESS', 'RECONCILIATION_PENDING', 'PARTIALLY_REFUNDED') AND reconciliation_status NOT IN ('RECONCILED')),
    'reconciliationDiscrepancyCount', (SELECT COUNT(*) FROM public.marketplace_payment_transactions WHERE reconciliation_status IN ('DISCREPANCY', 'AMOUNT_MISMATCH', 'MISSING_PROVIDER_TRANSACTION', 'DUPLICATE_PROVIDER_TRANSACTION', 'SETTLEMENT_DISCREPANCY', 'MANUAL_REVIEW_REQUIRED')),
    'totalCommissionRevenuePaise', COALESCE((SELECT SUM(CASE WHEN is_reversal THEN -commission_amount_paise ELSE commission_amount_paise END) FROM public.marketplace_commission_entries), 0),
    'totalFarmerOutstandingPayablesPaise', COALESCE((SELECT SUM(remaining_payable_paise) FROM public.marketplace_farmer_payables WHERE payable_status NOT IN ('CANCELLED_REFUNDED', 'SETTLEMENT_COMPLETED')), 0),
    'eligiblePayablesCount', (SELECT COUNT(*) FROM public.marketplace_farmer_payables WHERE payable_status IN ('ELIGIBLE', 'PARTIALLY_SETTLED') AND remaining_payable_paise > 0 AND is_on_hold = FALSE),
    'onHoldPayablesCount', (SELECT COUNT(*) FROM public.marketplace_farmer_payables WHERE is_on_hold = TRUE OR payable_status = 'SETTLEMENT_ON_HOLD'),
    'totalSettledToFarmersPaise', COALESCE((SELECT SUM(total_net_payout_paise) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('SETTLEMENT_COMPLETED', 'PAYOUT_SUCCESS', 'RECONCILED')), 0),
    'pendingSettlementBatchesCount', (SELECT COUNT(*) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('SETTLEMENT_PENDING', 'APPROVED', 'SETTLEMENT_PROCESSING', 'PAYOUT_INITIATED', 'PAYOUT_PENDING')),
    'failedSettlementBatchesCount', (SELECT COUNT(*) FROM public.marketplace_settlement_batches WHERE settlement_status IN ('SETTLEMENT_FAILED', 'PAYOUT_FAILED', 'PAYOUT_REVERSED', 'PAYOUT_REQUIRES_REVIEW')),
    'pendingRefundsCount', (SELECT COUNT(*) FROM public.marketplace_refund_requests WHERE refund_status IN ('REFUND_REQUESTED', 'REFUND_APPROVED', 'REFUND_INITIATED', 'REFUND_PENDING', 'APPROVED', 'PROCESSING')),
    'totalRefundedPaise', COALESCE((SELECT SUM(amount_paise) FROM public.marketplace_refund_transactions WHERE transaction_status = 'COMPLETED'), 0),
    'pendingPayoutAccountsCount', (SELECT COUNT(*) FROM public.marketplace_farmer_payout_accounts WHERE verification_status IN ('UNVERIFIED', 'VERIFICATION_PENDING', 'PENDING_VERIFICATION', 'VERIFICATION_IN_PROGRESS') AND account_status = 'ACTIVE')
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

-- 16. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS FOR ALL 6 GC-12 TABLES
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
    'marketplace_payment_webhook_events', 'marketplace_provider_settlement_reports',
    'marketplace_reconciliation_exceptions', 'marketplace_payout_account_verification_events',
    'marketplace_payout_execution_attempts', 'marketplace_provider_fee_records',
    'transporter_profiles', 'transporter_vehicles', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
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
    'marketplace_payment_webhook_events', 'marketplace_provider_settlement_reports',
    'marketplace_reconciliation_exceptions', 'marketplace_payout_account_verification_events',
    'marketplace_payout_execution_attempts', 'marketplace_provider_fee_records',
    'transporter_profiles', 'transporter_vehicles', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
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
    'marketplace_refund_transactions',
    'marketplace_payment_webhook_events',
    'marketplace_reconciliation_exceptions',
    'marketplace_provider_fee_records',
    'marketplace_shipments',
    'marketplace_shipment_assignments',
    'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations',
    'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media',
    'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions',
    'marketplace_transport_charges'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'farmer_tenant_id', p_row_json->>'buyer_tenant_id', p_row_json->>'transporter_tenant_id');
  ELSIF p_table_name IN (
    'marketplace_settlement_batches',
    'marketplace_settlement_items',
    'marketplace_settlement_events',
    'marketplace_payout_execution_attempts'
  ) THEN
    v_tenant_id := p_row_json->>'farmer_tenant_id';
  ELSIF p_table_name = 'in_app_notifications' THEN
    v_tenant_id := p_row_json->>'recipient_tenant_id';
  ELSIF p_table_name = 'marketplace_commission_policies' THEN
    v_tenant_id := COALESCE(p_row_json->>'scope_farmer_tenant_id', p_row_json->>'scope_buyer_tenant_id');
  ELSIF p_table_name = 'marketplace_provider_settlement_reports' THEN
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
