-- ============================================================================
-- Migration: 0021_gc18_disputes_returns_cancellations_resolution.sql
-- Work Unit: GC-18 (KrishiSetu Disputes, Returns, Cancellations & Resolution)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend public.in_app_notifications CHECK constraint with all
--      13 GC-18 dispute, return, pickup, refund, and resolution notification types.
--   2. Additively extend public.marketplace_order_cancellation_requests with
--      full/partial cancellation metadata, live stage snapshots, refund links,
--      and idempotency key (preserving 100% GC-09 compatibility).
--   3. Create 8 RLS-protected GC-18 tables with UUIDv7 PKs, strict integer paise
--      financial bounds, immutable append-only event ledgers, and perishability
--      return policy enforcement:
--        - marketplace_disputes
--        - marketplace_dispute_messages
--        - marketplace_dispute_evidence
--        - marketplace_dispute_events (immutable)
--        - marketplace_return_requests
--        - marketplace_return_items
--        - marketplace_return_events (immutable)
--        - marketplace_dispute_resolutions
--   4. Enforce ENABLE + FORCE ROW LEVEL SECURITY, immutability triggers,
--      least-privilege grants to argon_app_user, and narrowly-scoped
--      SECURITY DEFINER routines for restricted Platform Admin dispute review
--      and Transporter return-pickup operations (never exposing farm data).
--   5. Extend migrator snapshot export & reconciliation whitelists with all
--      8 new GC-18 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-18 EVENTS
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
    'SUBSCRIPTION_USAGE_LIMIT_REACHED',
    'DISPUTE_SUBMITTED',
    'DISPUTE_FARMER_RESPONSE_REQUIRED',
    'DISPUTE_FARMER_RESPONSE_RECEIVED',
    'DISPUTE_BUYER_RESPONSE_REQUIRED',
    'DISPUTE_EVIDENCE_REQUESTED',
    'DISPUTE_ESCALATED',
    'DISPUTE_RESOLUTION_PROPOSED',
    'DISPUTE_RESOLUTION_DECIDED',
    'RETURN_REQUEST_DECIDED',
    'RETURN_PICKUP_SCHEDULED',
    'DISPUTE_REFUND_INITIATED',
    'DISPUTE_REFUND_COMPLETED_OR_FAILED',
    'DISPUTE_CLOSED'
  ));

-- 2. ADDITIVELY EXTEND EXISTING GC-09 ORDER CANCELLATION REQUESTS
ALTER TABLE public.marketplace_order_cancellation_requests
  ADD COLUMN IF NOT EXISTS cancellation_scope VARCHAR(16) NOT NULL DEFAULT 'FULL',
  ADD COLUMN IF NOT EXISTS cancelled_quantity NUMERIC(14, 3) NULL,
  ADD COLUMN IF NOT EXISTS order_stage_at_request VARCHAR(32) NULL,
  ADD COLUMN IF NOT EXISTS shipment_stage_at_request VARCHAR(36) NULL,
  ADD COLUMN IF NOT EXISTS refund_amount_paise BIGINT NULL,
  ADD COLUMN IF NOT EXISTS linked_refund_request_id UUID NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120) NULL;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_order_cancellation_requests'::regclass
      AND contype = 'c'
      AND conname IN (
        'chk_order_cancel_scope',
        'chk_order_cancel_qty_positive',
        'chk_order_cancel_refund_non_negative'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_order_cancellation_requests DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_order_cancellation_requests
  ADD CONSTRAINT chk_order_cancel_scope
    CHECK (cancellation_scope IN ('FULL', 'PARTIAL')),
  ADD CONSTRAINT chk_order_cancel_qty_positive
    CHECK (cancelled_quantity IS NULL OR cancelled_quantity > 0),
  ADD CONSTRAINT chk_order_cancel_refund_non_negative
    CHECK (refund_amount_paise IS NULL OR refund_amount_paise >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_cancel_req_idem
  ON public.marketplace_order_cancellation_requests (order_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 3. MARKETPLACE DISPUTES (CORE CASE ENTITY)
CREATE TABLE IF NOT EXISTS public.marketplace_disputes (
  id UUID PRIMARY KEY,
  dispute_code VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  idempotency_key VARCHAR(120) NOT NULL,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  order_item_id UUID NULL REFERENCES public.marketplace_order_line_items(id) ON DELETE RESTRICT,
  produce_lot_id UUID NULL,
  listing_id UUID NULL,
  shipment_id UUID NULL REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_user_id UUID NOT NULL,
  buyer_display_name VARCHAR(160) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL,
  farmer_display_name VARCHAR(160) NOT NULL,
  crop_name_snapshot VARCHAR(120) NOT NULL,
  dispute_category VARCHAR(48) NOT NULL
    CHECK (dispute_category IN (
      'QUALITY_MISMATCH',
      'DAMAGED_OR_SPOILED_PRODUCE',
      'QUANTITY_SHORTAGE',
      'WRONG_ITEM_OR_VARIETY',
      'LATE_OR_NON_DELIVERY',
      'PACKAGING_DAMAGE',
      'PAYMENT_OR_BILLING_ISSUE',
      'CANCELLATION_DISPUTE',
      'UNAUTHORIZED_OR_FRAUDULENT_ACTIVITY',
      'OTHER'
    )),
  severity VARCHAR(16) NOT NULL DEFAULT 'MEDIUM'
    CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  dispute_status VARCHAR(32) NOT NULL DEFAULT 'OPEN'
    CHECK (dispute_status IN (
      'OPEN',
      'AWAITING_FARMER_RESPONSE',
      'AWAITING_BUYER_RESPONSE',
      'UNDER_REVIEW',
      'RESOLUTION_PROPOSED',
      'RESOLVED',
      'REJECTED',
      'ESCALATED',
      'CLOSED'
    )),
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  affected_quantity NUMERIC(14, 3) NULL CHECK (affected_quantity IS NULL OR affected_quantity > 0),
  affected_unit VARCHAR(32) NULL,
  requested_resolution_type VARCHAR(32) NOT NULL DEFAULT 'PARTIAL_REFUND'
    CHECK (requested_resolution_type IN (
      'FULL_REFUND',
      'PARTIAL_REFUND',
      'RETURN_AND_REFUND',
      'REPLACEMENT',
      'ORDER_CANCELLATION',
      'PRICE_ADJUSTMENT',
      'OTHER'
    )),
  requested_refund_paise BIGINT NOT NULL DEFAULT 0 CHECK (requested_refund_paise >= 0),
  approved_refund_paise BIGINT NULL CHECK (approved_refund_paise IS NULL OR approved_refund_paise >= 0),
  linked_refund_request_id UUID NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  farmer_response_due_at TIMESTAMPTZ NOT NULL,
  buyer_response_due_at TIMESTAMPTZ NULL,
  resolution_sla_due_at TIMESTAMPTZ NOT NULL,
  escalated_at TIMESTAMPTZ NULL,
  escalation_reason TEXT NULL,
  resolved_at TIMESTAMPTZ NULL,
  closed_at TIMESTAMPTZ NULL,
  resolution_summary TEXT NULL,
  decided_by_role VARCHAR(16) NULL CHECK (decided_by_role IS NULL OR decided_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  decided_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_disputes_buyer_order_idem UNIQUE (buyer_tenant_id, order_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_disputes_order
  ON public.marketplace_disputes (order_id, dispute_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_disputes_buyer
  ON public.marketplace_disputes (buyer_tenant_id, dispute_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_disputes_farmer
  ON public.marketplace_disputes (farmer_tenant_id, dispute_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_disputes_status_sla
  ON public.marketplace_disputes (dispute_status, severity, resolution_sla_due_at ASC);

-- 4. MARKETPLACE DISPUTE MESSAGES (BUYER / FARMER / ADMIN COMMUNICATION THREAD)
CREATE TABLE IF NOT EXISTS public.marketplace_dispute_messages (
  id UUID PRIMARY KEY,
  dispute_id UUID NOT NULL REFERENCES public.marketplace_disputes(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  sender_role VARCHAR(16) NOT NULL CHECK (sender_role IN ('BUYER', 'FARMER', 'ADMIN', 'SYSTEM')),
  sender_user_id UUID NOT NULL,
  sender_display_name VARCHAR(160) NOT NULL,
  response_action VARCHAR(32) NOT NULL
    CHECK (response_action IN (
      'OPENED',
      'FARMER_ACCEPT',
      'FARMER_CONTEST',
      'FARMER_PROPOSE_RESOLUTION',
      'BUYER_REPLY',
      'BUYER_ACCEPT_PROPOSAL',
      'BUYER_REJECT_PROPOSAL',
      'ADMIN_REQUEST_INFO',
      'ADMIN_NOTE',
      'ADMIN_DECISION',
      'ESCALATED',
      'CLOSED'
    )),
  message_text TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute_created
  ON public.marketplace_dispute_messages (dispute_id, created_at ASC);

-- 5. MARKETPLACE DISPUTE EVIDENCE (PRIVATE AUTHENTICATED BLOBS)
CREATE TABLE IF NOT EXISTS public.marketplace_dispute_evidence (
  id UUID PRIMARY KEY,
  dispute_id UUID NOT NULL REFERENCES public.marketplace_disputes(id) ON DELETE RESTRICT,
  return_request_id UUID NULL,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  storage_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  scoped_object_key VARCHAR(360) NOT NULL,
  original_file_name VARCHAR(200) NOT NULL,
  mime_type VARCHAR(80) NOT NULL
    CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf')),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  sha256_checksum VARCHAR(64) NOT NULL,
  evidence_purpose VARCHAR(32) NOT NULL DEFAULT 'DISPUTE_CLAIM'
    CHECK (evidence_purpose IN (
      'DISPUTE_CLAIM',
      'FARMER_RESPONSE',
      'RETURN_REQUEST',
      'RETURN_REJECTION',
      'RETURN_POD',
      'RETURN_INSPECTION',
      'ADMIN_REVIEW'
    )),
  caption TEXT NULL,
  uploaded_by_role VARCHAR(16) NOT NULL CHECK (uploaded_by_role IN ('BUYER', 'FARMER', 'TRANSPORTER', 'ADMIN')),
  uploaded_by_user_id UUID NOT NULL,
  uploaded_by_display_name VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_dispute_evidence_dispute
  ON public.marketplace_dispute_evidence (dispute_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_dispute_evidence_return
  ON public.marketplace_dispute_evidence (return_request_id, created_at ASC)
  WHERE return_request_id IS NOT NULL;

-- 6. MARKETPLACE DISPUTE EVENTS (IMMUTABLE AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS public.marketplace_dispute_events (
  id UUID PRIMARY KEY,
  dispute_id UUID NOT NULL REFERENCES public.marketplace_disputes(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('BUYER', 'FARMER', 'TRANSPORTER', 'ADMIN', 'SYSTEM')),
  actor_user_id UUID NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  reason_text TEXT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_dispute_events_dispute_created
  ON public.marketplace_dispute_events (dispute_id, created_at ASC);

-- 7. MARKETPLACE RETURN REQUESTS (WITH PERISHABILITY POLICY & GC-11 RETURN LOGISTICS)
CREATE TABLE IF NOT EXISTS public.marketplace_return_requests (
  id UUID PRIMARY KEY,
  return_code VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  idempotency_key VARCHAR(120) NOT NULL,
  dispute_id UUID NULL REFERENCES public.marketplace_disputes(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  outbound_shipment_id UUID NULL REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_user_id UUID NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_profile_id UUID NULL REFERENCES public.transporter_profiles(id) ON DELETE RESTRICT,
  vehicle_id UUID NULL REFERENCES public.transporter_vehicles(id) ON DELETE RESTRICT,
  return_scope VARCHAR(24) NOT NULL DEFAULT 'FULL'
    CHECK (return_scope IN ('FULL', 'PARTIAL', 'PRE_DELIVERY')),
  crop_name_snapshot VARCHAR(120) NOT NULL,
  returned_quantity NUMERIC(14, 3) NOT NULL CHECK (returned_quantity > 0),
  unit VARCHAR(32) NOT NULL,
  is_perishable_produce BOOLEAN NOT NULL DEFAULT TRUE,
  perishability_tier VARCHAR(24) NOT NULL DEFAULT 'PERISHABLE_FRESH'
    CHECK (perishability_tier IN ('PERISHABLE_FRESH', 'SEMI_PERISHABLE', 'NON_PERISHABLE_DRY')),
  auto_approval_blocked BOOLEAN NOT NULL DEFAULT TRUE,
  perishability_policy_note TEXT NOT NULL,
  return_status VARCHAR(32) NOT NULL DEFAULT 'REQUESTED'
    CHECK (return_status IN (
      'REQUESTED',
      'APPROVED',
      'REJECTED',
      'PICKUP_SCHEDULED',
      'PICKED_UP',
      'IN_TRANSIT',
      'RETURN_DELIVERED',
      'INSPECTED_ACCEPTED',
      'INSPECTED_DISPUTED',
      'COMPLETED',
      'CANCELLED'
    )),
  requested_by_role VARCHAR(16) NOT NULL CHECK (requested_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  requested_by_user_id UUID NOT NULL,
  reason_text TEXT NOT NULL,
  decision_reason TEXT NULL,
  decided_by_role VARCHAR(16) NULL CHECK (decided_by_role IS NULL OR decided_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  decided_by_user_id UUID NULL,
  decided_at TIMESTAMPTZ NULL,
  pickup_address_label VARCHAR(240) NOT NULL,
  return_destination_label VARCHAR(240) NOT NULL,
  scheduled_pickup_at TIMESTAMPTZ NULL,
  picked_up_at TIMESTAMPTZ NULL,
  return_delivered_at TIMESTAMPTZ NULL,
  return_pod_reference VARCHAR(120) NULL,
  return_pod_evidence_id UUID NULL REFERENCES public.marketplace_dispute_evidence(id) ON DELETE RESTRICT,
  last_transit_location VARCHAR(240) NULL,
  last_transit_remarks TEXT NULL,
  inspection_status VARCHAR(28) NOT NULL DEFAULT 'PENDING'
    CHECK (inspection_status IN ('PENDING', 'PASSED_RESTOCK', 'PASSED_DISPOSE', 'PARTIAL_DAMAGE', 'REJECTED_AT_INSPECTION')),
  disposition_action VARCHAR(32) NULL
    CHECK (disposition_action IS NULL OR disposition_action IN (
      'RESTOCK_LOT',
      'COMPOST_OR_DISPOSE',
      'SECONDARY_PROCESSING',
      'SALVAGE_LOCAL',
      'RETURN_TO_BUYER',
      'PENDING_ADMIN'
    )),
  inspection_notes TEXT NULL,
  inspected_by_user_id UUID NULL,
  inspected_at TIMESTAMPTZ NULL,
  requested_refund_paise BIGINT NOT NULL DEFAULT 0 CHECK (requested_refund_paise >= 0),
  linked_refund_request_id UUID NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_return_req_idem UNIQUE (buyer_tenant_id, order_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_return_requests_order
  ON public.marketplace_return_requests (order_id, return_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_return_requests_dispute
  ON public.marketplace_return_requests (dispute_id)
  WHERE dispute_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_return_requests_buyer
  ON public.marketplace_return_requests (buyer_tenant_id, return_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_return_requests_farmer
  ON public.marketplace_return_requests (farmer_tenant_id, return_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_return_requests_transporter
  ON public.marketplace_return_requests (transporter_tenant_id, return_status, created_at DESC)
  WHERE transporter_tenant_id IS NOT NULL;

-- 8. MARKETPLACE RETURN ITEMS (LINE-ITEM GRANULARITY FOR PARTIAL/FULL RETURNS)
CREATE TABLE IF NOT EXISTS public.marketplace_return_items (
  id UUID PRIMARY KEY,
  return_request_id UUID NOT NULL REFERENCES public.marketplace_return_requests(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_item_id UUID NULL REFERENCES public.marketplace_order_line_items(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  crop_name VARCHAR(120) NOT NULL,
  original_quantity NUMERIC(14, 3) NOT NULL CHECK (original_quantity > 0),
  returned_quantity NUMERIC(14, 3) NOT NULL CHECK (returned_quantity > 0 AND returned_quantity <= original_quantity),
  unit VARCHAR(32) NOT NULL,
  line_refund_paise BIGINT NOT NULL DEFAULT 0 CHECK (line_refund_paise >= 0),
  is_perishable BOOLEAN NOT NULL DEFAULT TRUE,
  condition_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_return_items_request
  ON public.marketplace_return_items (return_request_id);

-- 9. MARKETPLACE RETURN EVENTS (IMMUTABLE RETURN LIFECYCLE & LOGISTICS TIMELINE)
CREATE TABLE IF NOT EXISTS public.marketplace_return_events (
  id UUID PRIMARY KEY,
  return_request_id UUID NOT NULL REFERENCES public.marketplace_return_requests(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('BUYER', 'FARMER', 'TRANSPORTER', 'ADMIN', 'SYSTEM')),
  actor_user_id UUID NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  location_label VARCHAR(240) NULL,
  reason_text TEXT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_return_events_request_created
  ON public.marketplace_return_events (return_request_id, created_at ASC);

-- 10. MARKETPLACE DISPUTE RESOLUTIONS (PROPOSALS & ADMIN DECISIONS LINKED TO GC-10 REFUNDS)
CREATE TABLE IF NOT EXISTS public.marketplace_dispute_resolutions (
  id UUID PRIMARY KEY,
  dispute_id UUID NOT NULL REFERENCES public.marketplace_disputes(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(120) NOT NULL,
  proposed_by_role VARCHAR(16) NOT NULL CHECK (proposed_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  proposed_by_user_id UUID NOT NULL,
  proposed_by_display_name VARCHAR(160) NOT NULL,
  resolution_type VARCHAR(32) NOT NULL
    CHECK (resolution_type IN (
      'FULL_REFUND',
      'PARTIAL_REFUND',
      'RETURN_AND_REFUND',
      'REPLACEMENT',
      'ORDER_CANCELLATION',
      'PRICE_ADJUSTMENT',
      'NO_REFUND_REJECTED',
      'OTHER'
    )),
  proposed_refund_paise BIGINT NOT NULL DEFAULT 0 CHECK (proposed_refund_paise >= 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  requires_return BOOLEAN NOT NULL DEFAULT FALSE,
  resolution_terms TEXT NOT NULL,
  proposal_status VARCHAR(24) NOT NULL DEFAULT 'PROPOSED'
    CHECK (proposal_status IN (
      'PROPOSED',
      'ACCEPTED_BY_BUYER',
      'ACCEPTED_BY_FARMER',
      'REJECTED',
      'ADMIN_DECIDED',
      'SUPERSEDED',
      'EXECUTED'
    )),
  decided_by_role VARCHAR(16) NULL CHECK (decided_by_role IS NULL OR decided_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  decided_by_user_id UUID NULL,
  decision_notes TEXT NULL,
  linked_refund_request_id UUID NULL REFERENCES public.marketplace_refund_requests(id) ON DELETE RESTRICT,
  decided_at TIMESTAMPTZ NULL,
  executed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_dispute_resolutions_idem UNIQUE (dispute_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_dispute_resolutions_dispute
  ON public.marketplace_dispute_resolutions (dispute_id, created_at DESC);

-- 11. IMMUTABILITY TRIGGERS FOR DISPUTE EVENTS & RETURN EVENTS
CREATE OR REPLACE FUNCTION public.app_gc18_block_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'GC-18 dispute and return audit event ledgers are strictly immutable (attempted % on %).', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS trg_marketplace_dispute_events_immutable ON public.marketplace_dispute_events;
CREATE TRIGGER trg_marketplace_dispute_events_immutable
  BEFORE UPDATE OR DELETE ON public.marketplace_dispute_events
  FOR EACH ROW EXECUTE FUNCTION public.app_gc18_block_event_mutation();

DROP TRIGGER IF EXISTS trg_marketplace_return_events_immutable ON public.marketplace_return_events;
CREATE TRIGGER trg_marketplace_return_events_immutable
  BEFORE UPDATE OR DELETE ON public.marketplace_return_events
  FOR EACH ROW EXECUTE FUNCTION public.app_gc18_block_event_mutation();

-- 12. ENABLE + FORCE ROW-LEVEL SECURITY ON ALL 8 GC-18 TABLES
ALTER TABLE public.marketplace_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_disputes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_disputes_isolation ON public.marketplace_disputes;
CREATE POLICY rls_marketplace_disputes_isolation ON public.marketplace_disputes
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.marketplace_dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_dispute_messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_dispute_messages_isolation ON public.marketplace_dispute_messages;
CREATE POLICY rls_marketplace_dispute_messages_isolation ON public.marketplace_dispute_messages
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.marketplace_dispute_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_dispute_evidence FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_dispute_evidence_isolation ON public.marketplace_dispute_evidence;
CREATE POLICY rls_marketplace_dispute_evidence_isolation ON public.marketplace_dispute_evidence
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
    OR (transporter_tenant_id IS NOT NULL AND transporter_tenant_id = public.app_current_tenant_id())
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
    OR (transporter_tenant_id IS NOT NULL AND transporter_tenant_id = public.app_current_tenant_id())
  );

ALTER TABLE public.marketplace_dispute_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_dispute_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_dispute_events_isolation ON public.marketplace_dispute_events;
CREATE POLICY rls_marketplace_dispute_events_isolation ON public.marketplace_dispute_events
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.marketplace_return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_return_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_return_requests_isolation ON public.marketplace_return_requests;
CREATE POLICY rls_marketplace_return_requests_isolation ON public.marketplace_return_requests
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
    OR (transporter_tenant_id IS NOT NULL AND transporter_tenant_id = public.app_current_tenant_id())
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
    OR (transporter_tenant_id IS NOT NULL AND transporter_tenant_id = public.app_current_tenant_id())
  );

ALTER TABLE public.marketplace_return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_return_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_return_items_isolation ON public.marketplace_return_items;
CREATE POLICY rls_marketplace_return_items_isolation ON public.marketplace_return_items
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.marketplace_return_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_return_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_return_events_isolation ON public.marketplace_return_events;
CREATE POLICY rls_marketplace_return_events_isolation ON public.marketplace_return_events
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
    OR (transporter_tenant_id IS NOT NULL AND transporter_tenant_id = public.app_current_tenant_id())
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
    OR (transporter_tenant_id IS NOT NULL AND transporter_tenant_id = public.app_current_tenant_id())
  );

ALTER TABLE public.marketplace_dispute_resolutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_dispute_resolutions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_dispute_resolutions_isolation ON public.marketplace_dispute_resolutions;
CREATE POLICY rls_marketplace_dispute_resolutions_isolation ON public.marketplace_dispute_resolutions
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

-- 13. LEAST-PRIVILEGE GRANTS TO argon_app_user
GRANT SELECT, INSERT, UPDATE ON
  public.marketplace_disputes,
  public.marketplace_dispute_messages,
  public.marketplace_dispute_evidence,
  public.marketplace_return_requests,
  public.marketplace_return_items,
  public.marketplace_dispute_resolutions
TO argon_app_user;

GRANT SELECT, INSERT ON
  public.marketplace_dispute_events,
  public.marketplace_return_events
TO argon_app_user;

-- 14. NARROWLY-SCOPED SECURITY DEFINER ROUTINES FOR RESTRICTED PLATFORM ADMIN & TRANSPORTER RETURN LOGISTICS
-- Strictly limited to dispute/return governance; NEVER exposes tenant farm, parcel, plot, crop, or harvest records.

CREATE OR REPLACE FUNCTION public.app_gc18_admin_resolve_dispute_tenants(
  p_dispute_id UUID
)
RETURNS TABLE (
  dispute_id UUID,
  order_id UUID,
  buyer_tenant_id UUID,
  farmer_tenant_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT d.id, d.order_id, d.buyer_tenant_id, d.farmer_tenant_id
  FROM public.marketplace_disputes d
  WHERE d.id = p_dispute_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc18_admin_resolve_dispute_tenants(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc18_admin_resolve_dispute_tenants(UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc18_admin_resolve_return_tenants(
  p_return_id UUID
)
RETURNS TABLE (
  return_id UUID,
  dispute_id UUID,
  order_id UUID,
  buyer_tenant_id UUID,
  farmer_tenant_id UUID,
  transporter_tenant_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT r.id, r.dispute_id, r.order_id, r.buyer_tenant_id, r.farmer_tenant_id, r.transporter_tenant_id
  FROM public.marketplace_return_requests r
  WHERE r.id = p_return_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc18_admin_resolve_return_tenants(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc18_admin_resolve_return_tenants(UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc18_admin_list_disputes(
  p_status VARCHAR DEFAULT NULL,
  p_category VARCHAR DEFAULT NULL,
  p_severity VARCHAR DEFAULT NULL,
  p_min_age_hours INTEGER DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  dispute_code VARCHAR,
  public_display_id VARCHAR,
  order_id UUID,
  order_reference VARCHAR,
  buyer_tenant_id UUID,
  buyer_display_name VARCHAR,
  farmer_tenant_id UUID,
  farmer_display_name VARCHAR,
  crop_name_snapshot VARCHAR,
  dispute_category VARCHAR,
  severity VARCHAR,
  dispute_status VARCHAR,
  title VARCHAR,
  requested_resolution_type VARCHAR,
  requested_refund_paise BIGINT,
  approved_refund_paise BIGINT,
  linked_refund_request_id UUID,
  farmer_response_due_at TIMESTAMPTZ,
  resolution_sla_due_at TIMESTAMPTZ,
  escalated_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    d.id,
    d.dispute_code,
    d.public_display_id,
    d.order_id,
    d.order_reference,
    d.buyer_tenant_id,
    d.buyer_display_name,
    d.farmer_tenant_id,
    d.farmer_display_name,
    d.crop_name_snapshot,
    d.dispute_category,
    d.severity,
    d.dispute_status,
    d.title,
    d.requested_resolution_type,
    d.requested_refund_paise,
    d.approved_refund_paise,
    d.linked_refund_request_id,
    d.farmer_response_due_at,
    d.resolution_sla_due_at,
    d.escalated_at,
    d.resolved_at,
    d.closed_at,
    d.created_at,
    d.updated_at
  FROM public.marketplace_disputes d
  WHERE (p_status IS NULL OR d.dispute_status = p_status)
    AND (p_category IS NULL OR d.dispute_category = p_category)
    AND (p_severity IS NULL OR d.severity = p_severity)
    AND (
      p_min_age_hours IS NULL
      OR d.created_at <= clock_timestamp() - make_interval(hours => GREATEST(0, p_min_age_hours))
    )
  ORDER BY
    CASE d.severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END ASC,
    d.resolution_sla_due_at ASC,
    d.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.app_gc18_admin_list_disputes(VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc18_admin_list_disputes(VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER, INTEGER) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc18_admin_sla_summary()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'totalDisputes', (SELECT COUNT(*)::INT FROM public.marketplace_disputes),
    'openDisputes', (
      SELECT COUNT(*)::INT FROM public.marketplace_disputes
      WHERE dispute_status IN ('OPEN', 'AWAITING_FARMER_RESPONSE', 'AWAITING_BUYER_RESPONSE', 'UNDER_REVIEW', 'RESOLUTION_PROPOSED', 'ESCALATED')
    ),
    'escalatedDisputes', (
      SELECT COUNT(*)::INT FROM public.marketplace_disputes WHERE dispute_status = 'ESCALATED'
    ),
    'resolvedDisputes', (
      SELECT COUNT(*)::INT FROM public.marketplace_disputes WHERE dispute_status IN ('RESOLVED', 'CLOSED')
    ),
    'rejectedDisputes', (
      SELECT COUNT(*)::INT FROM public.marketplace_disputes WHERE dispute_status = 'REJECTED'
    ),
    'slaBreachedCount', (
      SELECT COUNT(*)::INT FROM public.marketplace_disputes
      WHERE dispute_status IN ('OPEN', 'AWAITING_FARMER_RESPONSE', 'AWAITING_BUYER_RESPONSE', 'UNDER_REVIEW', 'RESOLUTION_PROPOSED', 'ESCALATED')
        AND resolution_sla_due_at < clock_timestamp()
    ),
    'farmerResponseOverdueCount', (
      SELECT COUNT(*)::INT FROM public.marketplace_disputes
      WHERE dispute_status IN ('OPEN', 'AWAITING_FARMER_RESPONSE')
        AND farmer_response_due_at < clock_timestamp()
    ),
    'pendingReturnsCount', (
      SELECT COUNT(*)::INT FROM public.marketplace_return_requests
      WHERE return_status IN ('REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'IN_TRANSIT', 'RETURN_DELIVERED')
    ),
    'byCategory', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('category', c.dispute_category, 'count', c.cnt))
      FROM (
        SELECT dispute_category, COUNT(*)::INT AS cnt
        FROM public.marketplace_disputes
        GROUP BY dispute_category
        ORDER BY cnt DESC
      ) c
    ), '[]'::jsonb),
    'bySeverity', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('severity', s.severity, 'count', s.cnt))
      FROM (
        SELECT severity, COUNT(*)::INT AS cnt
        FROM public.marketplace_disputes
        GROUP BY severity
      ) s
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.app_gc18_admin_sla_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc18_admin_sla_summary() TO argon_app_user;

-- Transporter minimal-data return pickup query (strictly return logistics fields only)
CREATE OR REPLACE FUNCTION public.app_gc18_transporter_list_return_pickups(
  p_transporter_tenant_id UUID
)
RETURNS TABLE (
  return_id UUID,
  return_code VARCHAR,
  public_display_id VARCHAR,
  order_reference VARCHAR,
  crop_name_snapshot VARCHAR,
  returned_quantity NUMERIC,
  unit VARCHAR,
  return_status VARCHAR,
  pickup_address_label VARCHAR,
  return_destination_label VARCHAR,
  scheduled_pickup_at TIMESTAMPTZ,
  picked_up_at TIMESTAMPTZ,
  return_delivered_at TIMESTAMPTZ,
  return_pod_reference VARCHAR,
  last_transit_location VARCHAR,
  last_transit_remarks TEXT,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    r.id AS return_id,
    r.return_code,
    r.public_display_id,
    r.order_reference,
    r.crop_name_snapshot,
    r.returned_quantity,
    r.unit,
    r.return_status,
    r.pickup_address_label,
    r.return_destination_label,
    r.scheduled_pickup_at,
    r.picked_up_at,
    r.return_delivered_at,
    r.return_pod_reference,
    r.last_transit_location,
    r.last_transit_remarks,
    r.updated_at
  FROM public.marketplace_return_requests r
  WHERE r.transporter_tenant_id = p_transporter_tenant_id
  ORDER BY r.updated_at DESC, r.created_at DESC
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.app_gc18_transporter_list_return_pickups(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc18_transporter_list_return_pickups(UUID) TO argon_app_user;

-- 15. EXTEND MIGRATOR SNAPSHOT EXPORT & RECONCILIATION WHITELISTS WITH ALL 8 GC-18 TABLES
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
    'marketplace_disputes', 'marketplace_dispute_messages', 'marketplace_dispute_evidence',
    'marketplace_dispute_events', 'marketplace_return_requests', 'marketplace_return_items',
    'marketplace_return_events', 'marketplace_dispute_resolutions',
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
    'marketplace_disputes', 'marketplace_dispute_messages', 'marketplace_dispute_evidence',
    'marketplace_dispute_events', 'marketplace_return_requests', 'marketplace_return_items',
    'marketplace_return_events', 'marketplace_dispute_resolutions',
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
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
    'marketplace_disputes', 'marketplace_dispute_messages', 'marketplace_dispute_evidence',
    'marketplace_dispute_events', 'marketplace_return_requests', 'marketplace_return_items',
    'marketplace_return_events', 'marketplace_dispute_resolutions'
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
