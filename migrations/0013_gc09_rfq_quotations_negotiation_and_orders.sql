-- ============================================================================
-- Migration: 0013_gc09_rfq_quotations_negotiation_and_orders.sql
-- Work Unit: GC-09 (KrishiSetu RFQ, Quotations, Negotiation & Order Management)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend `public.marketplace_produce_listings` with separate
--      `confirmed_base_milli` and `fulfilled_base_milli` counters so reserved,
--      confirmed, fulfilled and available quantities are tracked independently
--      with non-negative DB invariants (never deducting physical harvested qty).
--   2. Additively extend `public.in_app_notifications` CHECK constraint for
--      GC-09 RFQ, quotation, negotiation, order and cancellation notifications.
--   3. Create `public.marketplace_rfqs`, `public.marketplace_quotations`,
--      `public.marketplace_quotation_versions` (immutable),
--      `public.marketplace_negotiation_events` (immutable),
--      `public.marketplace_orders`, `public.marketplace_order_line_items`,
--      `public.produce_inventory_reservations`,
--      `public.marketplace_order_cancellation_requests`, and
--      `public.marketplace_order_history` (immutable) with strict RLS.
--   4. Create atomic concurrency-safe `SECURITY DEFINER` PostgreSQL routines
--      using deterministic `FOR UPDATE` row locking (`produce_lots` ->
--      `marketplace_produce_listings` -> `marketplace_quotations`/`orders`) to
--      prevent overselling, enforce one-order-per-quotation & idempotency, and
--      guarantee exact-once inventory release on cancellation.
--   5. Extend durable snapshot export & reconciliation whitelists for all GC-09 tables.
-- ============================================================================

-- 1. ADDITIVE INVENTORY ACCOUNTING COLUMNS ON MARKETPLACE PRODUCE LISTINGS
ALTER TABLE public.marketplace_produce_listings
  ADD COLUMN IF NOT EXISTS confirmed_base_milli BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fulfilled_base_milli BIGINT NOT NULL DEFAULT 0;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_produce_listings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%reserved_base_milli%'
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_produce_listings DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_produce_listings
  ADD CONSTRAINT chk_marketplace_listings_inventory_non_negative
  CHECK (
    reserved_base_milli >= 0
    AND confirmed_base_milli >= 0
    AND fulfilled_base_milli >= 0
    AND (reserved_base_milli + confirmed_base_milli + fulfilled_base_milli) <= normalized_base_milli
  );

-- 2. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-09 COMMERCIAL EVENTS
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
    'ORDER_DISPUTE_UPDATED'
  ));

-- 3. BUYER REQUESTS FOR QUOTATION (RFQs)
CREATE TABLE IF NOT EXISTS public.marketplace_rfqs (
  id UUID PRIMARY KEY,
  rfq_code VARCHAR(32) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_rfq_id VARCHAR(96) NOT NULL,
  listing_id UUID NOT NULL,
  listing_public_display_id VARCHAR(64) NOT NULL,
  enquiry_id UUID NULL REFERENCES public.marketplace_enquiries(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_id UUID NOT NULL,
  harvest_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  listing_title_snapshot VARCHAR(180) NOT NULL,
  crop_name_snapshot VARCHAR(120) NOT NULL,
  variety_seed_name_snapshot VARCHAR(120) NULL,
  required_quantity NUMERIC(14, 3) NOT NULL CHECK (required_quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  target_price_inr NUMERIC(12, 2) NULL
    CHECK (target_price_inr IS NULL OR (target_price_inr > 0 AND target_price_inr <= 100000000)),
  target_price_unit VARCHAR(32) NULL
    CHECK (target_price_unit IS NULL OR target_price_unit IN (
      'PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER'
    )),
  preferred_fulfilment_date DATE NULL,
  delivery_preference VARCHAR(32) NOT NULL DEFAULT 'FARM_GATE_PICKUP'
    CHECK (delivery_preference IN (
      'FARM_GATE_PICKUP', 'LOCAL_DELIVERY_POSSIBLE', 'MANDI_DROP_POSSIBLE', 'BUYER_ARRANGED_TRANSPORT'
    )),
  delivery_location_label VARCHAR(240) NULL,
  quality_requirements TEXT NULL,
  additional_specifications TEXT NULL,
  buyer_message TEXT NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  voice_assisted_entry BOOLEAN NOT NULL DEFAULT FALSE,
  voice_confirmed_by_actor BOOLEAN NOT NULL DEFAULT FALSE,
  rfq_status VARCHAR(24) NOT NULL DEFAULT 'OPEN'
    CHECK (rfq_status IN ('DRAFT', 'OPEN', 'QUOTED', 'NEGOTIATING', 'ACCEPTED', 'CLOSED', 'CANCELLED', 'EXPIRED')),
  cancelled_at TIMESTAMPTZ NULL,
  cancel_reason TEXT NULL,
  archived_by_buyer BOOLEAN NOT NULL DEFAULT FALSE,
  archived_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_rfqs_buyer_client UNIQUE (buyer_tenant_id, buyer_profile_id, client_rfq_id),
  CONSTRAINT fk_marketplace_rfqs_listing FOREIGN KEY (farmer_tenant_id, listing_id)
    REFERENCES public.marketplace_produce_listings(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_rfqs_lot FOREIGN KEY (farmer_tenant_id, produce_lot_id)
    REFERENCES public.produce_lots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_rfqs_buyer_profile FOREIGN KEY (buyer_tenant_id, buyer_profile_id)
    REFERENCES public.buyer_profiles(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_marketplace_rfqs_buyer_status_created
  ON public.marketplace_rfqs (buyer_tenant_id, buyer_profile_id, rfq_status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_rfqs_farmer_status_created
  ON public.marketplace_rfqs (farmer_tenant_id, rfq_status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_rfqs_listing
  ON public.marketplace_rfqs (listing_id, rfq_status, created_at DESC)
  WHERE deleted_at IS NULL;

-- 4. FARMER QUOTATIONS & NEGOTIATION HEAD
CREATE TABLE IF NOT EXISTS public.marketplace_quotations (
  id UUID PRIMARY KEY,
  quotation_code VARCHAR(32) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_quotation_id VARCHAR(96) NOT NULL,
  rfq_id UUID NOT NULL REFERENCES public.marketplace_rfqs(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_farm_id UUID NOT NULL,
  farmer_user_id UUID NOT NULL,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  current_version_number INTEGER NOT NULL DEFAULT 1 CHECK (current_version_number >= 1),
  current_version_id UUID NULL,
  offered_quantity NUMERIC(14, 3) NOT NULL CHECK (offered_quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  unit_price_inr NUMERIC(12, 2) NOT NULL CHECK (unit_price_inr > 0 AND unit_price_inr <= 100000000),
  price_basis VARCHAR(32) NOT NULL
    CHECK (price_basis IN (
      'PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER'
    )),
  subtotal_inr NUMERIC(14, 2) NOT NULL CHECK (subtotal_inr > 0),
  delivery_charges_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (delivery_charges_inr >= 0),
  tax_or_other_charges_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_or_other_charges_inr >= 0),
  tax_or_other_charges_label VARCHAR(160) NULL,
  total_value_inr NUMERIC(14, 2) NOT NULL CHECK (total_value_inr > 0),
  quality_grade VARCHAR(24) NOT NULL DEFAULT 'NOT_GRADED'
    CHECK (quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED')),
  quality_notes TEXT NULL,
  delivery_terms VARCHAR(32) NOT NULL DEFAULT 'FARM_GATE_PICKUP'
    CHECK (delivery_terms IN (
      'FARM_GATE_PICKUP', 'LOCAL_DELIVERY_POSSIBLE', 'MANDI_DROP_POSSIBLE', 'BUYER_ARRANGED_TRANSPORT'
    )),
  delivery_location_label VARCHAR(240) NULL,
  expected_fulfilment_date DATE NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  farmer_remarks TEXT NULL,
  quotation_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (quotation_status IN ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'COUNTERED', 'EXPIRED', 'WITHDRAWN')),
  last_proposed_by_role VARCHAR(16) NOT NULL DEFAULT 'FARMER'
    CHECK (last_proposed_by_role IN ('FARMER', 'BUYER')),
  sent_at TIMESTAMPTZ NULL,
  accepted_at TIMESTAMPTZ NULL,
  accepted_by_user_id UUID NULL,
  rejected_at TIMESTAMPTZ NULL,
  withdrawn_at TIMESTAMPTZ NULL,
  expired_at TIMESTAMPTZ NULL,
  status_reason TEXT NULL,
  archived_by_buyer BOOLEAN NOT NULL DEFAULT FALSE,
  archived_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_quotations_farmer_client UNIQUE (farmer_tenant_id, rfq_id, client_quotation_id)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_quotations_rfq
  ON public.marketplace_quotations (rfq_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketplace_quotations_farmer_status
  ON public.marketplace_quotations (farmer_tenant_id, quotation_status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketplace_quotations_buyer_status
  ON public.marketplace_quotations (buyer_tenant_id, buyer_profile_id, quotation_status, updated_at DESC);

-- 5. IMMUTABLE QUOTATION VERSIONS (Every revision & counteroffer appends a new row)
CREATE TABLE IF NOT EXISTS public.marketplace_quotation_versions (
  id UUID PRIMARY KEY,
  quotation_id UUID NOT NULL REFERENCES public.marketplace_quotations(id) ON DELETE RESTRICT,
  rfq_id UUID NOT NULL REFERENCES public.marketplace_rfqs(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  proposed_by_role VARCHAR(16) NOT NULL CHECK (proposed_by_role IN ('FARMER', 'BUYER')),
  proposed_by_user_id UUID NOT NULL,
  proposed_by_display_name VARCHAR(160) NOT NULL,
  offered_quantity NUMERIC(14, 3) NOT NULL CHECK (offered_quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  unit_price_inr NUMERIC(12, 2) NOT NULL CHECK (unit_price_inr > 0 AND unit_price_inr <= 100000000),
  price_basis VARCHAR(32) NOT NULL
    CHECK (price_basis IN (
      'PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER'
    )),
  subtotal_inr NUMERIC(14, 2) NOT NULL CHECK (subtotal_inr > 0),
  delivery_charges_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (delivery_charges_inr >= 0),
  tax_or_other_charges_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_or_other_charges_inr >= 0),
  tax_or_other_charges_label VARCHAR(160) NULL,
  total_value_inr NUMERIC(14, 2) NOT NULL CHECK (total_value_inr > 0),
  quality_grade VARCHAR(24) NOT NULL DEFAULT 'NOT_GRADED'
    CHECK (quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED')),
  quality_notes TEXT NULL,
  delivery_terms VARCHAR(32) NOT NULL
    CHECK (delivery_terms IN (
      'FARM_GATE_PICKUP', 'LOCAL_DELIVERY_POSSIBLE', 'MANDI_DROP_POSSIBLE', 'BUYER_ARRANGED_TRANSPORT'
    )),
  delivery_location_label VARCHAR(240) NULL,
  expected_fulfilment_date DATE NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  remarks TEXT NULL,
  voice_assisted_entry BOOLEAN NOT NULL DEFAULT FALSE,
  voice_confirmed_by_actor BOOLEAN NOT NULL DEFAULT FALSE,
  previous_terms_json JSONB NULL,
  proposed_terms_json JSONB NOT NULL,
  version_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (version_status IN ('DRAFT', 'ACTIVE', 'SUPERSEDED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_marketplace_quotation_versions_num UNIQUE (quotation_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_quotation_versions_qtn
  ON public.marketplace_quotation_versions (quotation_id, version_number ASC);

-- 6. IMMUTABLE NEGOTIATION EVENTS LOG
CREATE TABLE IF NOT EXISTS public.marketplace_negotiation_events (
  id UUID PRIMARY KEY,
  rfq_id UUID NOT NULL REFERENCES public.marketplace_rfqs(id) ON DELETE RESTRICT,
  quotation_id UUID NULL REFERENCES public.marketplace_quotations(id) ON DELETE RESTRICT,
  quotation_version_id UUID NULL REFERENCES public.marketplace_quotation_versions(id) ON DELETE RESTRICT,
  version_number INTEGER NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('BUYER', 'FARMER', 'ADMIN', 'SYSTEM')),
  actor_user_id UUID NOT NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  event_type VARCHAR(32) NOT NULL CHECK (event_type IN (
    'RFQ_CREATED',
    'RFQ_CANCELLED',
    'QUOTATION_DRAFTED',
    'QUOTATION_SENT',
    'QUOTATION_REVISED',
    'BUYER_COUNTEROFFER',
    'FARMER_COUNTEROFFER',
    'QUOTATION_ACCEPTED',
    'QUOTATION_REJECTED',
    'QUOTATION_WITHDRAWN',
    'QUOTATION_EXPIRED'
  )),
  response_status VARCHAR(24) NOT NULL,
  previous_terms_json JSONB NULL,
  proposed_terms_json JSONB NULL,
  comment_text TEXT NULL,
  voice_assisted_entry BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_marketplace_negotiation_events_rfq
  ON public.marketplace_negotiation_events (rfq_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_marketplace_negotiation_events_qtn
  ON public.marketplace_negotiation_events (quotation_id, created_at ASC);

-- 7. COMMERCIAL PRODUCE ORDERS (1-to-1 UNIQUE per accepted quotation, immutable financial snapshot)
CREATE TABLE IF NOT EXISTS public.marketplace_orders (
  id UUID PRIMARY KEY,
  order_reference VARCHAR(32) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_acceptance_id VARCHAR(96) NOT NULL,
  quotation_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_quotations(id) ON DELETE RESTRICT,
  quotation_version_id UUID NOT NULL REFERENCES public.marketplace_quotation_versions(id) ON DELETE RESTRICT,
  rfq_id UUID NOT NULL REFERENCES public.marketplace_rfqs(id) ON DELETE RESTRICT,
  enquiry_id UUID NULL REFERENCES public.marketplace_enquiries(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL,
  listing_public_display_id VARCHAR(64) NOT NULL,
  produce_lot_id UUID NOT NULL,
  produce_lot_public_display_id VARCHAR(64) NOT NULL,
  harvest_id UUID NOT NULL,
  harvest_public_display_id VARCHAR(64) NOT NULL,
  crop_cycle_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  plot_public_display_id VARCHAR(64) NOT NULL,
  land_parcel_id UUID NOT NULL,
  farm_id UUID NOT NULL,
  farm_public_display_id VARCHAR(64) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL,
  farmer_display_name VARCHAR(160) NOT NULL,
  farm_display_alias VARCHAR(160) NOT NULL,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  buyer_public_display_id VARCHAR(64) NOT NULL,
  buyer_display_name VARCHAR(160) NOT NULL,
  buyer_business_name VARCHAR(180) NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_seed_name VARCHAR(120) NULL,
  quality_grade VARCHAR(24) NOT NULL
    CHECK (quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED')),
  quality_notes TEXT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  agreed_unit_price_inr NUMERIC(12, 2) NOT NULL CHECK (agreed_unit_price_inr > 0),
  price_basis VARCHAR(32) NOT NULL
    CHECK (price_basis IN (
      'PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER'
    )),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  subtotal_inr NUMERIC(14, 2) NOT NULL CHECK (subtotal_inr > 0),
  delivery_charges_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (delivery_charges_inr >= 0),
  tax_or_other_charges_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_or_other_charges_inr >= 0),
  tax_or_other_charges_label VARCHAR(160) NULL,
  total_order_value_inr NUMERIC(14, 2) NOT NULL CHECK (total_order_value_inr > 0),
  delivery_terms VARCHAR(32) NOT NULL
    CHECK (delivery_terms IN (
      'FARM_GATE_PICKUP', 'LOCAL_DELIVERY_POSSIBLE', 'MANDI_DROP_POSSIBLE', 'BUYER_ARRANGED_TRANSPORT'
    )),
  pickup_location_label VARCHAR(200) NOT NULL,
  delivery_location_label VARCHAR(240) NULL,
  expected_fulfilment_date DATE NULL,
  commercial_remarks TEXT NULL,
  commercial_snapshot_json JSONB NOT NULL,
  order_status VARCHAR(32) NOT NULL DEFAULT 'PENDING_FARMER_CONFIRMATION'
    CHECK (order_status IN (
      'DRAFT',
      'PENDING_FARMER_CONFIRMATION',
      'CONFIRMED',
      'PROCESSING',
      'READY_FOR_PICKUP',
      'DISPATCHED',
      'DELIVERED',
      'COMPLETED',
      'REJECTED',
      'CANCELLED',
      'EXPIRED',
      'DISPUTED'
    )),
  buyer_accepted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  farmer_confirmed_at TIMESTAMPTZ NULL,
  processing_started_at TIMESTAMPTZ NULL,
  ready_for_pickup_at TIMESTAMPTZ NULL,
  dispatched_at TIMESTAMPTZ NULL,
  delivered_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  cancelled_at TIMESTAMPTZ NULL,
  rejected_at TIMESTAMPTZ NULL,
  expired_at TIMESTAMPTZ NULL,
  disputed_at TIMESTAMPTZ NULL,
  status_reason TEXT NULL,
  archived_by_buyer BOOLEAN NOT NULL DEFAULT FALSE,
  archived_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_orders_buyer_client_acceptance
    UNIQUE (buyer_tenant_id, buyer_profile_id, client_acceptance_id)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_buyer_status_created
  ON public.marketplace_orders (buyer_tenant_id, buyer_profile_id, order_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_farmer_status_created
  ON public.marketplace_orders (farmer_tenant_id, order_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_lot_status
  ON public.marketplace_orders (produce_lot_id, order_status);

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_reference
  ON public.marketplace_orders (order_reference);

-- 8. ORDER LINE ITEMS (Immutable commercial line snapshot per order)
CREATE TABLE IF NOT EXISTS public.marketplace_order_line_items (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  line_number INTEGER NOT NULL DEFAULT 1 CHECK (line_number >= 1),
  listing_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_seed_name VARCHAR(120) NULL,
  quality_grade VARCHAR(24) NOT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(32) NOT NULL,
  unit_dimension VARCHAR(24) NOT NULL,
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  unit_price_inr NUMERIC(12, 2) NOT NULL CHECK (unit_price_inr > 0),
  price_basis VARCHAR(32) NOT NULL,
  line_subtotal_inr NUMERIC(14, 2) NOT NULL CHECK (line_subtotal_inr > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_marketplace_order_line_number UNIQUE (order_id, line_number)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_order_line_items_order
  ON public.marketplace_order_line_items (order_id, line_number ASC);

-- 9. PRODUCE INVENTORY RESERVATIONS (Atomic Concurrency Ledger — 1 per Order)
CREATE TABLE IF NOT EXISTS public.produce_inventory_reservations (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  quotation_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_quotations(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  reserved_quantity NUMERIC(14, 3) NOT NULL CHECK (reserved_quantity > 0),
  unit VARCHAR(32) NOT NULL,
  unit_dimension VARCHAR(24) NOT NULL,
  reserved_base_milli BIGINT NOT NULL CHECK (reserved_base_milli > 0),
  confirmed_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (confirmed_base_milli >= 0),
  fulfilled_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (fulfilled_base_milli >= 0),
  released_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (released_base_milli >= 0),
  reservation_status VARCHAR(24) NOT NULL DEFAULT 'RESERVED'
    CHECK (reservation_status IN ('RESERVED', 'CONFIRMED', 'FULFILLED', 'RELEASED')),
  release_idempotency_key VARCHAR(96) NULL UNIQUE,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  confirmed_at TIMESTAMPTZ NULL,
  fulfilled_at TIMESTAMPTZ NULL,
  released_at TIMESTAMPTZ NULL,
  release_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_produce_inventory_reservations_lot_status
  ON public.produce_inventory_reservations (produce_lot_id, reservation_status);

CREATE INDEX IF NOT EXISTS idx_produce_inventory_reservations_listing_status
  ON public.produce_inventory_reservations (listing_id, reservation_status);

-- 10. ORDER CANCELLATION REQUESTS
CREATE TABLE IF NOT EXISTS public.marketplace_order_cancellation_requests (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  requested_by_role VARCHAR(16) NOT NULL CHECK (requested_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  requested_by_user_id UUID NOT NULL,
  requested_by_display_name VARCHAR(160) NOT NULL,
  request_reason TEXT NOT NULL,
  request_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
    CHECK (request_status IN ('PENDING', 'APPROVED', 'REJECTED', 'ESCALATED_DISPUTE')),
  decided_by_role VARCHAR(16) NULL CHECK (decided_by_role IS NULL OR decided_by_role IN ('BUYER', 'FARMER', 'ADMIN')),
  decided_by_user_id UUID NULL,
  decision_notes TEXT NULL,
  decided_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_marketplace_order_cancellations_order
  ON public.marketplace_order_cancellation_requests (order_id, created_at DESC);

-- 11. IMMUTABLE ORDER AUDIT / HISTORY RECORDS
CREATE TABLE IF NOT EXISTS public.marketplace_order_history (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('BUYER', 'FARMER', 'ADMIN', 'SYSTEM')),
  actor_user_id UUID NOT NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  reason_text TEXT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_marketplace_order_history_order
  ON public.marketplace_order_history (order_id, created_at ASC);

-- 12. ENABLE ROW-LEVEL SECURITY ON ALL GC-09 TABLES
ALTER TABLE public.marketplace_rfqs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_rfqs_isolation ON public.marketplace_rfqs;
CREATE POLICY rls_marketplace_rfqs_isolation ON public.marketplace_rfqs
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_quotations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_quotations_isolation ON public.marketplace_quotations;
CREATE POLICY rls_marketplace_quotations_isolation ON public.marketplace_quotations
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_quotation_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_quotation_versions_isolation ON public.marketplace_quotation_versions;
CREATE POLICY rls_marketplace_quotation_versions_isolation ON public.marketplace_quotation_versions
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_negotiation_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_negotiation_events_isolation ON public.marketplace_negotiation_events;
CREATE POLICY rls_marketplace_negotiation_events_isolation ON public.marketplace_negotiation_events
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_orders_isolation ON public.marketplace_orders;
CREATE POLICY rls_marketplace_orders_isolation ON public.marketplace_orders
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_order_line_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_order_line_items_isolation ON public.marketplace_order_line_items;
CREATE POLICY rls_marketplace_order_line_items_isolation ON public.marketplace_order_line_items
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.produce_inventory_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_produce_inventory_reservations_isolation ON public.produce_inventory_reservations;
CREATE POLICY rls_produce_inventory_reservations_isolation ON public.produce_inventory_reservations
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_order_cancellation_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_order_cancellations_isolation ON public.marketplace_order_cancellation_requests;
CREATE POLICY rls_marketplace_order_cancellations_isolation ON public.marketplace_order_cancellation_requests
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_order_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_order_history_isolation ON public.marketplace_order_history;
CREATE POLICY rls_marketplace_order_history_isolation ON public.marketplace_order_history
  USING (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id())
  WITH CHECK (buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_studio_admin') THEN
    ALTER TABLE public.marketplace_rfqs NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_quotations NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_quotation_versions NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_negotiation_events NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_orders NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_order_line_items NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.produce_inventory_reservations NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_order_cancellation_requests NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_order_history NO FORCE ROW LEVEL SECURITY;
  ELSE
    ALTER TABLE public.marketplace_rfqs FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_quotations FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_quotation_versions FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_negotiation_events FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_orders FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_order_line_items FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.produce_inventory_reservations FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_order_cancellation_requests FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_order_history FORCE ROW LEVEL SECURITY;
  END IF;
END
$$;

-- 13. LEAST-PRIVILEGE DML GRANTS FOR RUNTIME APP ROLE
-- Note: Immutable tables (negotiation_events, order_line_items, order_history) receive SELECT & INSERT only (no UPDATE/DELETE).
GRANT SELECT, INSERT, UPDATE ON
  public.marketplace_rfqs,
  public.marketplace_quotations,
  public.marketplace_quotation_versions,
  public.marketplace_orders,
  public.produce_inventory_reservations,
  public.marketplace_order_cancellation_requests
TO argon_app_user;

GRANT SELECT, INSERT ON
  public.marketplace_negotiation_events,
  public.marketplace_order_line_items,
  public.marketplace_order_history
TO argon_app_user;

-- 14. RESOLVE PUBLISHED LISTING + LIVE UNRESERVED INVENTORY FOR RFQ CREATION
CREATE OR REPLACE FUNCTION public.app_gc09_resolve_listing_for_rfq(
  p_listing_id UUID
)
RETURNS TABLE (
  listing_id UUID,
  farmer_tenant_id UUID,
  farm_id UUID,
  land_parcel_id UUID,
  plot_id UUID,
  crop_cycle_id UUID,
  harvest_id UUID,
  produce_lot_id UUID,
  primary_farmer_user_id UUID,
  farmer_display_name VARCHAR,
  farm_display_alias VARCHAR,
  farm_public_display_id VARCHAR,
  plot_public_display_id VARCHAR,
  harvest_public_display_id VARCHAR,
  produce_lot_public_display_id VARCHAR,
  listing_public_display_id VARCHAR,
  display_title VARCHAR,
  crop_name VARCHAR,
  variety_seed_name VARCHAR,
  quality_grade VARCHAR,
  unit VARCHAR,
  unit_dimension VARCHAR,
  normalized_base_milli BIGINT,
  reserved_base_milli BIGINT,
  confirmed_base_milli BIGINT,
  fulfilled_base_milli BIGINT,
  lot_normalized_base_milli BIGINT,
  lot_active_committed_milli BIGINT,
  available_unreserved_milli BIGINT,
  minimum_order_normalized_base_milli BIGINT,
  expected_price_inr NUMERIC,
  price_unit VARCHAR,
  pickup_location_label VARCHAR,
  delivery_option VARCHAR,
  listing_status VARCHAR,
  deleted_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH lot_commit AS (
    SELECT
      r.produce_lot_id,
      COALESCE(SUM(
        CASE
          WHEN r.reservation_status = 'RESERVED' THEN r.reserved_base_milli
          WHEN r.reservation_status = 'CONFIRMED' THEN r.confirmed_base_milli
          WHEN r.reservation_status = 'FULFILLED' THEN r.fulfilled_base_milli
          ELSE 0
        END
      ), 0)::BIGINT AS active_committed_milli
    FROM public.produce_inventory_reservations r
    WHERE r.reservation_status IN ('RESERVED', 'CONFIRMED', 'FULFILLED')
    GROUP BY r.produce_lot_id
  )
  SELECT
    l.id AS listing_id,
    l.tenant_id AS farmer_tenant_id,
    l.farm_id,
    l.land_parcel_id,
    l.plot_id,
    l.crop_cycle_id,
    l.harvest_id,
    l.produce_lot_id,
    COALESCE(f.primary_owner_user_id, f.primary_operator_user_id) AS primary_farmer_user_id,
    owner_u.display_name::VARCHAR AS farmer_display_name,
    f.display_alias::VARCHAR AS farm_display_alias,
    f.public_display_id::VARCHAR AS farm_public_display_id,
    p.public_display_id::VARCHAR AS plot_public_display_id,
    h.public_display_id::VARCHAR AS harvest_public_display_id,
    pl.public_display_id::VARCHAR AS produce_lot_public_display_id,
    l.public_display_id::VARCHAR AS listing_public_display_id,
    l.display_title::VARCHAR,
    l.crop_name::VARCHAR,
    l.variety_seed_name::VARCHAR,
    l.quality_grade::VARCHAR,
    l.unit::VARCHAR,
    l.unit_dimension::VARCHAR,
    l.normalized_base_milli,
    l.reserved_base_milli,
    l.confirmed_base_milli,
    l.fulfilled_base_milli,
    pl.normalized_base_milli AS lot_normalized_base_milli,
    COALESCE(lc.active_committed_milli, 0)::BIGINT AS lot_active_committed_milli,
    GREATEST(
      0::BIGINT,
      LEAST(
        l.normalized_base_milli - l.reserved_base_milli - l.confirmed_base_milli - l.fulfilled_base_milli,
        pl.normalized_base_milli - COALESCE(lc.active_committed_milli, 0)
      )
    )::BIGINT AS available_unreserved_milli,
    l.minimum_order_normalized_base_milli,
    l.expected_price_inr,
    l.price_unit::VARCHAR,
    l.pickup_location_label::VARCHAR,
    l.delivery_option::VARCHAR,
    l.listing_status::VARCHAR,
    l.deleted_at
  FROM public.marketplace_produce_listings l
  INNER JOIN public.farms f ON f.tenant_id = l.tenant_id AND f.id = l.farm_id
  INNER JOIN public.plots p ON p.tenant_id = l.tenant_id AND p.id = l.plot_id
  INNER JOIN public.harvest_records h ON h.tenant_id = l.tenant_id AND h.id = l.harvest_id
  INNER JOIN public.produce_lots pl ON pl.tenant_id = l.tenant_id AND pl.id = l.produce_lot_id
  INNER JOIN public.user_accounts owner_u
    ON owner_u.tenant_id = f.tenant_id
   AND owner_u.id = COALESCE(f.primary_owner_user_id, f.primary_operator_user_id)
  LEFT JOIN lot_commit lc ON lc.produce_lot_id = l.produce_lot_id
  WHERE l.id = p_listing_id;
$$;

REVOKE ALL ON FUNCTION public.app_gc09_resolve_listing_for_rfq(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc09_resolve_listing_for_rfq(UUID) TO argon_app_user;

-- 15. ATOMIC, CONCURRENCY-SAFE QUOTATION ACCEPTANCE + ORDER CREATION + INVENTORY RESERVATION
-- Deterministic lock ordering: produce_lots -> marketplace_produce_listings -> marketplace_quotations -> marketplace_rfqs
CREATE OR REPLACE FUNCTION public.app_gc09_accept_quotation_and_create_order(
  p_quotation_id UUID,
  p_buyer_tenant_id UUID,
  p_buyer_user_id UUID,
  p_buyer_display_name VARCHAR,
  p_client_acceptance_id VARCHAR,
  p_order_id UUID,
  p_order_reference VARCHAR,
  p_order_public_display_id VARCHAR,
  p_line_item_id UUID,
  p_reservation_id UUID,
  p_negotiation_event_id UUID,
  p_order_history_id UUID,
  p_buyer_comment TEXT DEFAULT NULL
)
RETURNS TABLE (
  order_id UUID,
  order_reference VARCHAR,
  idempotent_replay BOOLEAN,
  available_unreserved_after_milli BIGINT,
  reserved_after_milli BIGINT,
  confirmed_after_milli BIGINT,
  fulfilled_after_milli BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_qtn RECORD;
  v_rfq RECORD;
  v_lot RECORD;
  v_listing RECORD;
  v_existing_order RECORD;
  v_buyer_profile RECORD;
  v_farm RECORD;
  v_plot_pid VARCHAR;
  v_harvest_pid VARCHAR;
  v_farmer_name VARCHAR;
  v_lot_committed_milli BIGINT;
  v_listing_committed_milli BIGINT;
  v_available_unreserved_milli BIGINT;
  v_next_reserved_milli BIGINT;
  v_next_available_milli BIGINT;
  v_snapshot JSONB;
BEGIN
  -- 1. Check idempotency by quotation_id or client_acceptance_id first (outside heavy writes)
  SELECT o.id, o.order_reference, o.listing_id, o.produce_lot_id, o.buyer_tenant_id, o.farmer_tenant_id
  INTO v_existing_order
  FROM public.marketplace_orders o
  WHERE o.quotation_id = p_quotation_id
     OR (o.buyer_tenant_id = p_buyer_tenant_id AND o.client_acceptance_id = p_client_acceptance_id)
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_order.buyer_tenant_id <> p_buyer_tenant_id THEN
      RAISE EXCEPTION 'ERR_FORBIDDEN_QUOTATION_ACCESS: Unauthorized quotation acceptance replay.';
    END IF;
    PERFORM set_config('app.current_tenant_id', v_existing_order.farmer_tenant_id::TEXT, true);
    SELECT l.normalized_base_milli, l.reserved_base_milli, l.confirmed_base_milli, l.fulfilled_base_milli
    INTO v_listing
    FROM public.marketplace_produce_listings l
    WHERE l.id = v_existing_order.listing_id;
    PERFORM set_config('app.current_tenant_id', p_buyer_tenant_id::TEXT, true);

    RETURN QUERY SELECT
      v_existing_order.id,
      v_existing_order.order_reference::VARCHAR,
      TRUE,
      GREATEST(0::BIGINT, v_listing.normalized_base_milli - v_listing.reserved_base_milli - v_listing.confirmed_base_milli - v_listing.fulfilled_base_milli),
      v_listing.reserved_base_milli,
      v_listing.confirmed_base_milli,
      v_listing.fulfilled_base_milli;
    RETURN;
  END IF;

  -- 2. Locate quotation coordinates so we can lock in strict global order: produce_lots -> listing -> quotation -> rfq
  SELECT q.produce_lot_id, q.listing_id, q.rfq_id, q.farmer_tenant_id, q.buyer_tenant_id
  INTO v_qtn
  FROM public.marketplace_quotations q
  WHERE q.id = p_quotation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ERR_QUOTATION_NOT_FOUND: Quotation does not exist.';
  END IF;

  IF v_qtn.buyer_tenant_id <> p_buyer_tenant_id THEN
    RAISE EXCEPTION 'ERR_FORBIDDEN_QUOTATION_ACCESS: Only the authorized buyer can accept this quotation.';
  END IF;

  -- 3. ACQUIRE ROW LOCKS IN DETERMINISTIC ORDER (Prevents deadlocks & concurrent overselling!)
  PERFORM set_config('app.current_tenant_id', v_qtn.farmer_tenant_id::TEXT, true);

  SELECT pl.*
  INTO v_lot
  FROM public.produce_lots pl
  WHERE pl.tenant_id = v_qtn.farmer_tenant_id AND pl.id = v_qtn.produce_lot_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ERR_PRODUCE_LOT_NOT_FOUND: Linked Produce Lot could not be locked.';
  END IF;

  SELECT l.*
  INTO v_listing
  FROM public.marketplace_produce_listings l
  WHERE l.tenant_id = v_qtn.farmer_tenant_id AND l.id = v_qtn.listing_id
  FOR UPDATE;

  IF NOT FOUND OR v_listing.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'ERR_LISTING_UNAVAILABLE: Linked marketplace listing is unavailable.';
  END IF;

  SELECT q.*
  INTO v_qtn
  FROM public.marketplace_quotations q
  WHERE q.id = p_quotation_id
  FOR UPDATE;

  SELECT r.*
  INTO v_rfq
  FROM public.marketplace_rfqs r
  WHERE r.id = v_qtn.rfq_id
  FOR UPDATE;

  -- 4. Re-check idempotency after acquiring locks (handles simultaneous duplicate acceptances!)
  SELECT o.id, o.order_reference
  INTO v_existing_order
  FROM public.marketplace_orders o
  WHERE o.quotation_id = p_quotation_id
     OR (o.buyer_tenant_id = p_buyer_tenant_id AND o.client_acceptance_id = p_client_acceptance_id)
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_existing_order.id,
      v_existing_order.order_reference::VARCHAR,
      TRUE,
      GREATEST(0::BIGINT, v_listing.normalized_base_milli - v_listing.reserved_base_milli - v_listing.confirmed_base_milli - v_listing.fulfilled_base_milli),
      v_listing.reserved_base_milli,
      v_listing.confirmed_base_milli,
      v_listing.fulfilled_base_milli;
    RETURN;
  END IF;

  -- 5. Validate quotation state, expiry, and turn ownership
  IF v_qtn.quotation_status = 'EXPIRED' OR v_qtn.valid_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'ERR_QUOTATION_EXPIRED: This quotation has expired and cannot be accepted.';
  END IF;

  IF v_qtn.quotation_status = 'WITHDRAWN' THEN
    RAISE EXCEPTION 'ERR_QUOTATION_WITHDRAWN: This quotation was withdrawn by the farmer and cannot be accepted.';
  END IF;

  IF v_qtn.quotation_status = 'REJECTED' THEN
    RAISE EXCEPTION 'ERR_QUOTATION_REJECTED: This quotation was already rejected.';
  END IF;

  IF v_qtn.quotation_status = 'DRAFT' THEN
    RAISE EXCEPTION 'ERR_QUOTATION_NOT_SENT: Draft quotations cannot be accepted by a buyer.';
  END IF;

  IF v_qtn.quotation_status NOT IN ('SENT', 'COUNTERED') THEN
    RAISE EXCEPTION 'ERR_QUOTATION_INVALID_STATE: Quotation status % cannot be accepted.', v_qtn.quotation_status;
  END IF;

  IF v_qtn.last_proposed_by_role <> 'FARMER' THEN
    RAISE EXCEPTION 'ERR_AWAITING_FARMER_RESPONSE: You submitted the latest counteroffer; wait for the farmer to respond before accepting.';
  END IF;

  IF v_listing.listing_status NOT IN ('PUBLISHED', 'SOLD_OUT') THEN
    RAISE EXCEPTION 'ERR_LISTING_NOT_PUBLISHED: Listing status % cannot accept orders.', v_listing.listing_status;
  END IF;

  IF v_lot.lot_status IN ('CLOSED') THEN
    RAISE EXCEPTION 'ERR_LOT_CLOSED: Linked Produce Lot is closed.';
  END IF;

  -- 6. Recalculate live unreserved available quantity across BOTH Produce Lot and Listing
  SELECT COALESCE(SUM(
    CASE
      WHEN res.reservation_status = 'RESERVED' THEN res.reserved_base_milli
      WHEN res.reservation_status = 'CONFIRMED' THEN res.confirmed_base_milli
      WHEN res.reservation_status = 'FULFILLED' THEN res.fulfilled_base_milli
      ELSE 0
    END
  ), 0)::BIGINT
  INTO v_lot_committed_milli
  FROM public.produce_inventory_reservations res
  WHERE res.produce_lot_id = v_lot.id
    AND res.reservation_status IN ('RESERVED', 'CONFIRMED', 'FULFILLED');

  v_listing_committed_milli :=
    v_listing.reserved_base_milli + v_listing.confirmed_base_milli + v_listing.fulfilled_base_milli;

  v_available_unreserved_milli := GREATEST(
    0::BIGINT,
    LEAST(
      v_lot.normalized_base_milli - v_lot_committed_milli,
      v_listing.normalized_base_milli - v_listing_committed_milli
    )
  );

  IF v_qtn.normalized_base_milli > v_available_unreserved_milli THEN
    RAISE EXCEPTION 'ERR_INSUFFICIENT_AVAILABLE_INVENTORY: Requested quantity (% base milli) exceeds current unreserved available quantity (% base milli).',
      v_qtn.normalized_base_milli, v_available_unreserved_milli;
  END IF;

  -- 7. Gather public traceability & counterparty snapshot metadata
  PERFORM set_config('app.current_tenant_id', v_qtn.buyer_tenant_id::TEXT, true);
  SELECT bp.public_display_id, bp.full_name, bp.business_name
  INTO v_buyer_profile
  FROM public.buyer_profiles bp
  WHERE bp.tenant_id = v_qtn.buyer_tenant_id AND bp.id = v_qtn.buyer_profile_id;

  PERFORM set_config('app.current_tenant_id', v_qtn.farmer_tenant_id::TEXT, true);
  SELECT f.display_alias, f.public_display_id
  INTO v_farm
  FROM public.farms f
  WHERE f.tenant_id = v_qtn.farmer_tenant_id AND f.id = v_rfq.farm_id;

  SELECT p.public_display_id INTO v_plot_pid
  FROM public.plots p
  WHERE p.tenant_id = v_qtn.farmer_tenant_id AND p.id = v_rfq.plot_id;

  SELECT h.public_display_id INTO v_harvest_pid
  FROM public.harvest_records h
  WHERE h.tenant_id = v_qtn.farmer_tenant_id AND h.id = v_rfq.harvest_id;

  SELECT u.display_name INTO v_farmer_name
  FROM public.user_accounts u
  WHERE u.tenant_id = v_qtn.farmer_tenant_id AND u.id = v_qtn.farmer_user_id;

  v_snapshot := jsonb_build_object(
    'quotationCode', v_qtn.quotation_code,
    'quotationPublicDisplayId', v_qtn.public_display_id,
    'quotationVersionNumber', v_qtn.current_version_number,
    'rfqCode', v_rfq.rfq_code,
    'rfqPublicDisplayId', v_rfq.public_display_id,
    'cropName', v_listing.crop_name,
    'varietySeedName', v_listing.variety_seed_name,
    'qualityGrade', v_qtn.quality_grade,
    'qualityNotes', v_qtn.quality_notes,
    'quantity', v_qtn.offered_quantity,
    'unit', v_qtn.unit,
    'unitDimension', v_qtn.unit_dimension,
    'normalizedBaseMilli', v_qtn.normalized_base_milli,
    'agreedUnitPriceInr', v_qtn.unit_price_inr,
    'priceBasis', v_qtn.price_basis,
    'subtotalInr', v_qtn.subtotal_inr,
    'deliveryChargesInr', v_qtn.delivery_charges_inr,
    'taxOrOtherChargesInr', v_qtn.tax_or_other_charges_inr,
    'taxOrOtherChargesLabel', v_qtn.tax_or_other_charges_label,
    'totalOrderValueInr', v_qtn.total_value_inr,
    'currencyCode', 'INR',
    'deliveryTerms', v_qtn.delivery_terms,
    'pickupLocationLabel', v_listing.pickup_location_label,
    'deliveryLocationLabel', v_qtn.delivery_location_label,
    'expectedFulfilmentDate', v_qtn.expected_fulfilment_date,
    'farmerRemarks', v_qtn.farmer_remarks
  );

  -- 8. Bind farmer tenant context for RLS writes to farmer listing + cross-tenant records
  PERFORM set_config('app.current_tenant_id', v_qtn.farmer_tenant_id::TEXT, true);

  -- 8a. Update quotation, active version & RFQ statuses
  UPDATE public.marketplace_quotations
  SET quotation_status = 'ACCEPTED',
      accepted_at = clock_timestamp(),
      accepted_by_user_id = p_buyer_user_id,
      status_reason = COALESCE(p_buyer_comment, 'Accepted by buyer'),
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = p_quotation_id;

  UPDATE public.marketplace_quotation_versions
  SET version_status = 'ACCEPTED'
  WHERE id = v_qtn.current_version_id;

  UPDATE public.marketplace_rfqs
  SET rfq_status = 'ACCEPTED',
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = v_qtn.rfq_id;

  -- 8b. Insert immutable negotiation event
  INSERT INTO public.marketplace_negotiation_events (
    id, rfq_id, quotation_id, quotation_version_id, version_number,
    farmer_tenant_id, buyer_tenant_id, actor_role, actor_user_id, actor_display_name,
    event_type, response_status, previous_terms_json, proposed_terms_json, comment_text
  ) VALUES (
    p_negotiation_event_id, v_qtn.rfq_id, v_qtn.id, v_qtn.current_version_id, v_qtn.current_version_number,
    v_qtn.farmer_tenant_id, v_qtn.buyer_tenant_id, 'BUYER', p_buyer_user_id, p_buyer_display_name,
    'QUOTATION_ACCEPTED', 'ACCEPTED', NULL, v_snapshot, COALESCE(p_buyer_comment, 'Quotation accepted by buyer')
  );

  -- 8c. Create Order (PENDING_FARMER_CONFIRMATION)
  INSERT INTO public.marketplace_orders (
    id, order_reference, public_display_id, client_acceptance_id,
    quotation_id, quotation_version_id, rfq_id, enquiry_id,
    listing_id, listing_public_display_id, produce_lot_id, produce_lot_public_display_id,
    harvest_id, harvest_public_display_id, crop_cycle_id, plot_id, plot_public_display_id,
    land_parcel_id, farm_id, farm_public_display_id,
    farmer_tenant_id, farmer_user_id, farmer_display_name, farm_display_alias,
    buyer_tenant_id, buyer_profile_id, buyer_user_id, buyer_public_display_id,
    buyer_display_name, buyer_business_name,
    crop_name, variety_seed_name, quality_grade, quality_notes,
    quantity, unit, unit_dimension, normalized_base_milli,
    agreed_unit_price_inr, price_basis, currency_code,
    subtotal_inr, delivery_charges_inr, tax_or_other_charges_inr, tax_or_other_charges_label, total_order_value_inr,
    delivery_terms, pickup_location_label, delivery_location_label, expected_fulfilment_date,
    commercial_remarks, commercial_snapshot_json, order_status
  ) VALUES (
    p_order_id, p_order_reference, p_order_public_display_id, p_client_acceptance_id,
    v_qtn.id, v_qtn.current_version_id, v_rfq.id, v_rfq.enquiry_id,
    v_listing.id, v_listing.public_display_id, v_lot.id, v_lot.public_display_id,
    v_rfq.harvest_id, COALESCE(v_harvest_pid, ''), v_rfq.crop_cycle_id, v_rfq.plot_id, COALESCE(v_plot_pid, ''),
    v_rfq.land_parcel_id, v_rfq.farm_id, COALESCE(v_farm.public_display_id, ''),
    v_qtn.farmer_tenant_id, v_qtn.farmer_user_id, COALESCE(v_farmer_name, 'Farmer'), COALESCE(v_farm.display_alias, 'Farm'),
    v_qtn.buyer_tenant_id, v_qtn.buyer_profile_id, v_qtn.buyer_user_id, COALESCE(v_buyer_profile.public_display_id, ''),
    COALESCE(v_buyer_profile.full_name, p_buyer_display_name), v_buyer_profile.business_name,
    v_listing.crop_name, v_listing.variety_seed_name, v_qtn.quality_grade, v_qtn.quality_notes,
    v_qtn.offered_quantity, v_qtn.unit, v_qtn.unit_dimension, v_qtn.normalized_base_milli,
    v_qtn.unit_price_inr, v_qtn.price_basis, 'INR',
    v_qtn.subtotal_inr, v_qtn.delivery_charges_inr, v_qtn.tax_or_other_charges_inr, v_qtn.tax_or_other_charges_label, v_qtn.total_value_inr,
    v_qtn.delivery_terms, v_listing.pickup_location_label, v_qtn.delivery_location_label, v_qtn.expected_fulfilment_date,
    COALESCE(p_buyer_comment, v_qtn.farmer_remarks), v_snapshot, 'PENDING_FARMER_CONFIRMATION'
  );

  -- 8d. Create Order Line Item
  INSERT INTO public.marketplace_order_line_items (
    id, order_id, farmer_tenant_id, buyer_tenant_id, line_number,
    listing_id, produce_lot_id, crop_name, variety_seed_name, quality_grade,
    quantity, unit, unit_dimension, normalized_base_milli,
    unit_price_inr, price_basis, line_subtotal_inr
  ) VALUES (
    p_line_item_id, p_order_id, v_qtn.farmer_tenant_id, v_qtn.buyer_tenant_id, 1,
    v_listing.id, v_lot.id, v_listing.crop_name, v_listing.variety_seed_name, v_qtn.quality_grade,
    v_qtn.offered_quantity, v_qtn.unit, v_qtn.unit_dimension, v_qtn.normalized_base_milli,
    v_qtn.unit_price_inr, v_qtn.price_basis, v_qtn.subtotal_inr
  );

  -- 8e. Create Inventory Reservation (RESERVED — physical harvested lot quantity is NOT deducted)
  INSERT INTO public.produce_inventory_reservations (
    id, order_id, quotation_id, listing_id, produce_lot_id,
    farmer_tenant_id, buyer_tenant_id,
    reserved_quantity, unit, unit_dimension, reserved_base_milli,
    confirmed_base_milli, fulfilled_base_milli, released_base_milli, reservation_status
  ) VALUES (
    p_reservation_id, p_order_id, v_qtn.id, v_listing.id, v_lot.id,
    v_qtn.farmer_tenant_id, v_qtn.buyer_tenant_id,
    v_qtn.offered_quantity, v_qtn.unit, v_qtn.unit_dimension, v_qtn.normalized_base_milli,
    0, 0, 0, 'RESERVED'
  );

  -- 8f. Increment listing reserved_base_milli atomically
  v_next_reserved_milli := v_listing.reserved_base_milli + v_qtn.normalized_base_milli;
  v_next_available_milli := GREATEST(
    0::BIGINT,
    v_listing.normalized_base_milli - v_next_reserved_milli - v_listing.confirmed_base_milli - v_listing.fulfilled_base_milli
  );

  UPDATE public.marketplace_produce_listings
  SET reserved_base_milli = v_next_reserved_milli,
      listing_status = CASE WHEN v_next_available_milli = 0 THEN 'SOLD_OUT' ELSE listing_status END,
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE tenant_id = v_qtn.farmer_tenant_id AND id = v_listing.id;

  -- 8g. Link optional GC-08 enquiry to order for full traceability
  IF v_rfq.enquiry_id IS NOT NULL THEN
    UPDATE public.marketplace_enquiries
    SET future_order_id = p_order_id,
        enquiry_status = CASE WHEN enquiry_status IN ('SUBMITTED', 'VIEWED', 'RESPONDED') THEN 'ACCEPTED' ELSE enquiry_status END,
        updated_at = clock_timestamp(),
        version = version + 1
    WHERE id = v_rfq.enquiry_id;
  END IF;

  -- 8h. Insert immutable Order History record
  INSERT INTO public.marketplace_order_history (
    id, order_id, farmer_tenant_id, buyer_tenant_id,
    from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
    reason_text, metadata_json
  ) VALUES (
    p_order_history_id, p_order_id, v_qtn.farmer_tenant_id, v_qtn.buyer_tenant_id,
    'DRAFT', 'PENDING_FARMER_CONFIRMATION', 'ORDER_CREATED_INVENTORY_RESERVED',
    'BUYER', p_buyer_user_id, p_buyer_display_name,
    COALESCE(p_buyer_comment, 'Buyer accepted quotation and reserved inventory'),
    jsonb_build_object(
      'reservationId', p_reservation_id,
      'reservedBaseMilli', v_qtn.normalized_base_milli,
      'availableAfterBaseMilli', v_next_available_milli
    )
  );

  -- Restore buyer tenant context
  PERFORM set_config('app.current_tenant_id', p_buyer_tenant_id::TEXT, true);

  RETURN QUERY SELECT
    p_order_id,
    p_order_reference::VARCHAR,
    FALSE,
    v_next_available_milli,
    v_next_reserved_milli,
    v_listing.confirmed_base_milli,
    v_listing.fulfilled_base_milli;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc09_accept_quotation_and_create_order(
  UUID, UUID, UUID, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, UUID, UUID, UUID, UUID, TEXT
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc09_accept_quotation_and_create_order(
  UUID, UUID, UUID, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, UUID, UUID, UUID, UUID, TEXT
) TO argon_app_user;

-- 16. ATOMIC FARMER ORDER CONFIRMATION (RESERVED -> CONFIRMED)
CREATE OR REPLACE FUNCTION public.app_gc09_confirm_order_inventory(
  p_order_id UUID,
  p_farmer_tenant_id UUID,
  p_farmer_user_id UUID,
  p_farmer_display_name VARCHAR,
  p_order_history_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  order_id UUID,
  order_status VARCHAR,
  reserved_after_milli BIGINT,
  confirmed_after_milli BIGINT,
  fulfilled_after_milli BIGINT,
  available_after_milli BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_res RECORD;
  v_listing RECORD;
  v_next_reserved BIGINT;
  v_next_confirmed BIGINT;
  v_next_available BIGINT;
BEGIN
  SELECT o.produce_lot_id, o.listing_id, o.farmer_tenant_id
  INTO v_order
  FROM public.marketplace_orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order does not exist.';
  END IF;

  IF v_order.farmer_tenant_id <> p_farmer_tenant_id THEN
    RAISE EXCEPTION 'ERR_FORBIDDEN_ORDER_ACCESS: Only the owning farmer can confirm this order.';
  END IF;

  PERFORM 1 FROM public.produce_lots pl WHERE pl.tenant_id = p_farmer_tenant_id AND pl.id = v_order.produce_lot_id FOR UPDATE;
  SELECT l.* INTO v_listing FROM public.marketplace_produce_listings l WHERE l.tenant_id = p_farmer_tenant_id AND l.id = v_order.listing_id FOR UPDATE;
  SELECT o.* INTO v_order FROM public.marketplace_orders o WHERE o.id = p_order_id FOR UPDATE;
  SELECT r.* INTO v_res FROM public.produce_inventory_reservations r WHERE r.order_id = p_order_id FOR UPDATE;

  IF v_order.order_status <> 'PENDING_FARMER_CONFIRMATION' THEN
    RAISE EXCEPTION 'ERR_INVALID_ORDER_TRANSITION: Order in status % cannot be confirmed.', v_order.order_status;
  END IF;

  IF v_res.reservation_status <> 'RESERVED' THEN
    RAISE EXCEPTION 'ERR_INVALID_RESERVATION_STATE: Reservation in status % cannot be confirmed.', v_res.reservation_status;
  END IF;

  PERFORM set_config('app.current_tenant_id', p_farmer_tenant_id::TEXT, true);

  v_next_reserved := GREATEST(0::BIGINT, v_listing.reserved_base_milli - v_res.reserved_base_milli);
  v_next_confirmed := v_listing.confirmed_base_milli + v_res.reserved_base_milli;
  v_next_available := GREATEST(0::BIGINT, v_listing.normalized_base_milli - v_next_reserved - v_next_confirmed - v_listing.fulfilled_base_milli);

  UPDATE public.produce_inventory_reservations
  SET reservation_status = 'CONFIRMED',
      confirmed_base_milli = reserved_base_milli,
      confirmed_at = clock_timestamp(),
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = v_res.id;

  UPDATE public.marketplace_produce_listings
  SET reserved_base_milli = v_next_reserved,
      confirmed_base_milli = v_next_confirmed,
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE tenant_id = p_farmer_tenant_id AND id = v_listing.id;

  UPDATE public.marketplace_orders
  SET order_status = 'CONFIRMED',
      farmer_confirmed_at = clock_timestamp(),
      status_reason = COALESCE(p_notes, 'Order confirmed by farmer'),
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = p_order_id;

  INSERT INTO public.marketplace_order_history (
    id, order_id, farmer_tenant_id, buyer_tenant_id,
    from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
    reason_text, metadata_json
  ) VALUES (
    p_order_history_id, p_order_id, v_order.farmer_tenant_id, v_order.buyer_tenant_id,
    'PENDING_FARMER_CONFIRMATION', 'CONFIRMED', 'ORDER_CONFIRMED_BY_FARMER',
    'FARMER', p_farmer_user_id, p_farmer_display_name,
    COALESCE(p_notes, 'Farmer confirmed order and committed reserved quantity'),
    jsonb_build_object(
      'reservationId', v_res.id,
      'confirmedBaseMilli', v_res.reserved_base_milli
    )
  );

  RETURN QUERY SELECT
    p_order_id,
    'CONFIRMED'::VARCHAR,
    v_next_reserved,
    v_next_confirmed,
    v_listing.fulfilled_base_milli,
    v_next_available;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc09_confirm_order_inventory(UUID, UUID, UUID, VARCHAR, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc09_confirm_order_inventory(UUID, UUID, UUID, VARCHAR, UUID, TEXT) TO argon_app_user;

-- 17. ATOMIC FULFILMENT RECONCILIATION (CONFIRMED -> FULFILLED on DELIVERED / COMPLETED)
CREATE OR REPLACE FUNCTION public.app_gc09_fulfill_order_inventory(
  p_order_id UUID,
  p_farmer_tenant_id UUID
)
RETURNS TABLE (
  reserved_after_milli BIGINT,
  confirmed_after_milli BIGINT,
  fulfilled_after_milli BIGINT,
  available_after_milli BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prev_tenant TEXT;
  v_order RECORD;
  v_res RECORD;
  v_listing RECORD;
  v_next_confirmed BIGINT;
  v_next_fulfilled BIGINT;
  v_next_available BIGINT;
BEGIN
  v_prev_tenant := current_setting('app.current_tenant_id', true);

  SELECT o.produce_lot_id, o.listing_id, o.farmer_tenant_id
  INTO v_order
  FROM public.marketplace_orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND OR v_order.farmer_tenant_id <> p_farmer_tenant_id THEN
    RAISE EXCEPTION 'ERR_FORBIDDEN_ORDER_ACCESS: Unauthorized order fulfilment update.';
  END IF;

  PERFORM set_config('app.current_tenant_id', p_farmer_tenant_id::TEXT, true);

  PERFORM 1 FROM public.produce_lots pl WHERE pl.tenant_id = p_farmer_tenant_id AND pl.id = v_order.produce_lot_id FOR UPDATE;
  SELECT l.* INTO v_listing FROM public.marketplace_produce_listings l WHERE l.tenant_id = p_farmer_tenant_id AND l.id = v_order.listing_id FOR UPDATE;
  SELECT r.* INTO v_res FROM public.produce_inventory_reservations r WHERE r.order_id = p_order_id FOR UPDATE;

  IF v_res.reservation_status = 'FULFILLED' THEN
    IF v_prev_tenant IS NOT NULL AND v_prev_tenant <> '' THEN
      PERFORM set_config('app.current_tenant_id', v_prev_tenant, true);
    END IF;
    RETURN QUERY SELECT
      v_listing.reserved_base_milli,
      v_listing.confirmed_base_milli,
      v_listing.fulfilled_base_milli,
      GREATEST(0::BIGINT, v_listing.normalized_base_milli - v_listing.reserved_base_milli - v_listing.confirmed_base_milli - v_listing.fulfilled_base_milli);
    RETURN;
  END IF;

  IF v_res.reservation_status <> 'CONFIRMED' THEN
    IF v_prev_tenant IS NOT NULL AND v_prev_tenant <> '' THEN
      PERFORM set_config('app.current_tenant_id', v_prev_tenant, true);
    END IF;
    RAISE EXCEPTION 'ERR_INVALID_RESERVATION_STATE: Reservation in status % cannot be marked fulfilled.', v_res.reservation_status;
  END IF;

  v_next_confirmed := GREATEST(0::BIGINT, v_listing.confirmed_base_milli - v_res.confirmed_base_milli);
  v_next_fulfilled := v_listing.fulfilled_base_milli + v_res.confirmed_base_milli;
  v_next_available := GREATEST(0::BIGINT, v_listing.normalized_base_milli - v_listing.reserved_base_milli - v_next_confirmed - v_next_fulfilled);

  UPDATE public.produce_inventory_reservations
  SET reservation_status = 'FULFILLED',
      fulfilled_base_milli = confirmed_base_milli,
      fulfilled_at = clock_timestamp(),
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = v_res.id;

  UPDATE public.marketplace_produce_listings
  SET confirmed_base_milli = v_next_confirmed,
      fulfilled_base_milli = v_next_fulfilled,
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE tenant_id = p_farmer_tenant_id AND id = v_listing.id;

  IF v_prev_tenant IS NOT NULL AND v_prev_tenant <> '' THEN
    PERFORM set_config('app.current_tenant_id', v_prev_tenant, true);
  END IF;

  RETURN QUERY SELECT
    v_listing.reserved_base_milli,
    v_next_confirmed,
    v_next_fulfilled,
    v_next_available;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc09_fulfill_order_inventory(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc09_fulfill_order_inventory(UUID, UUID) TO argon_app_user;

-- 18. ATOMIC EXACT-ONCE INVENTORY RELEASE ON REJECTION / CANCELLATION / EXPIRY
CREATE OR REPLACE FUNCTION public.app_gc09_release_order_inventory(
  p_order_id UUID,
  p_target_status VARCHAR,
  p_actor_tenant_id UUID,
  p_actor_role VARCHAR,
  p_actor_user_id UUID,
  p_actor_display_name VARCHAR,
  p_reason TEXT,
  p_release_idempotency_key VARCHAR,
  p_order_history_id UUID,
  p_allow_admin_override BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  order_id UUID,
  order_status VARCHAR,
  released_base_milli BIGINT,
  already_released BOOLEAN,
  reserved_after_milli BIGINT,
  confirmed_after_milli BIGINT,
  fulfilled_after_milli BIGINT,
  available_after_milli BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_res RECORD;
  v_listing RECORD;
  v_next_reserved BIGINT;
  v_next_confirmed BIGINT;
  v_next_available BIGINT;
  v_release_amount BIGINT := 0;
BEGIN
  IF p_target_status NOT IN ('CANCELLED', 'REJECTED', 'EXPIRED') THEN
    RAISE EXCEPTION 'ERR_INVALID_RELEASE_TARGET_STATUS: Target status % is invalid for inventory release.', p_target_status;
  END IF;

  SELECT o.produce_lot_id, o.listing_id, o.farmer_tenant_id, o.buyer_tenant_id
  INTO v_order
  FROM public.marketplace_orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ERR_ORDER_NOT_FOUND: Order does not exist.';
  END IF;

  IF NOT p_allow_admin_override
     AND v_order.farmer_tenant_id <> p_actor_tenant_id
     AND v_order.buyer_tenant_id <> p_actor_tenant_id THEN
    RAISE EXCEPTION 'ERR_FORBIDDEN_ORDER_ACCESS: Unauthorized order cancellation attempt.';
  END IF;

  PERFORM set_config('app.current_tenant_id', v_order.farmer_tenant_id::TEXT, true);

  PERFORM 1 FROM public.produce_lots pl WHERE pl.tenant_id = v_order.farmer_tenant_id AND pl.id = v_order.produce_lot_id FOR UPDATE;
  SELECT l.* INTO v_listing FROM public.marketplace_produce_listings l WHERE l.tenant_id = v_order.farmer_tenant_id AND l.id = v_order.listing_id FOR UPDATE;
  SELECT o.* INTO v_order FROM public.marketplace_orders o WHERE o.id = p_order_id FOR UPDATE;
  SELECT r.* INTO v_res FROM public.produce_inventory_reservations r WHERE r.order_id = p_order_id FOR UPDATE;

  -- Idempotency: if already released, return exact state without double-releasing!
  IF v_res.reservation_status = 'RELEASED' THEN
    PERFORM set_config('app.current_tenant_id', p_actor_tenant_id::TEXT, true);
    RETURN QUERY SELECT
      v_order.id,
      v_order.order_status::VARCHAR,
      v_res.released_base_milli,
      TRUE,
      v_listing.reserved_base_milli,
      v_listing.confirmed_base_milli,
      v_listing.fulfilled_base_milli,
      GREATEST(0::BIGINT, v_listing.normalized_base_milli - v_listing.reserved_base_milli - v_listing.confirmed_base_milli - v_listing.fulfilled_base_milli);
    RETURN;
  END IF;

  -- Post-dispatch/delivery orders MUST follow dispute/return workflow (no silent inventory reversal)
  IF v_order.order_status IN ('DISPATCHED', 'DELIVERED', 'COMPLETED') THEN
    RAISE EXCEPTION 'ERR_POST_DISPATCH_REQUIRES_DISPUTE: Orders that are already dispatched or delivered cannot be silently cancelled; use the dispute workflow.';
  END IF;

  IF p_target_status = 'REJECTED' AND v_order.order_status <> 'PENDING_FARMER_CONFIRMATION' THEN
    RAISE EXCEPTION 'ERR_INVALID_ORDER_TRANSITION: Only orders awaiting farmer confirmation can be rejected.';
  END IF;

  PERFORM set_config('app.current_tenant_id', v_order.farmer_tenant_id::TEXT, true);

  v_next_reserved := v_listing.reserved_base_milli;
  v_next_confirmed := v_listing.confirmed_base_milli;

  IF v_res.reservation_status = 'RESERVED' THEN
    v_release_amount := v_res.reserved_base_milli;
    v_next_reserved := GREATEST(0::BIGINT, v_listing.reserved_base_milli - v_release_amount);
  ELSIF v_res.reservation_status = 'CONFIRMED' THEN
    v_release_amount := v_res.confirmed_base_milli;
    v_next_confirmed := GREATEST(0::BIGINT, v_listing.confirmed_base_milli - v_release_amount);
  ELSE
    RAISE EXCEPTION 'ERR_INVALID_RESERVATION_STATE: Reservation in status % cannot be released.', v_res.reservation_status;
  END IF;

  v_next_available := GREATEST(
    0::BIGINT,
    v_listing.normalized_base_milli - v_next_reserved - v_next_confirmed - v_listing.fulfilled_base_milli
  );

  UPDATE public.produce_inventory_reservations
  SET reservation_status = 'RELEASED',
      released_base_milli = v_release_amount,
      released_at = clock_timestamp(),
      release_reason = p_reason,
      release_idempotency_key = p_release_idempotency_key,
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = v_res.id;

  UPDATE public.marketplace_produce_listings
  SET reserved_base_milli = v_next_reserved,
      confirmed_base_milli = v_next_confirmed,
      listing_status = CASE
        WHEN listing_status = 'SOLD_OUT' AND v_next_available > 0 THEN 'PUBLISHED'
        ELSE listing_status
      END,
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE tenant_id = v_order.farmer_tenant_id AND id = v_listing.id;

  UPDATE public.marketplace_orders
  SET order_status = p_target_status,
      cancelled_at = CASE WHEN p_target_status = 'CANCELLED' THEN clock_timestamp() ELSE cancelled_at END,
      rejected_at = CASE WHEN p_target_status = 'REJECTED' THEN clock_timestamp() ELSE rejected_at END,
      expired_at = CASE WHEN p_target_status = 'EXPIRED' THEN clock_timestamp() ELSE expired_at END,
      status_reason = p_reason,
      updated_at = clock_timestamp(),
      version = version + 1
  WHERE id = p_order_id;

  INSERT INTO public.marketplace_order_history (
    id, order_id, farmer_tenant_id, buyer_tenant_id,
    from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
    reason_text, metadata_json
  ) VALUES (
    p_order_history_id, p_order_id, v_order.farmer_tenant_id, v_order.buyer_tenant_id,
    v_order.order_status, p_target_status,
    CASE
      WHEN p_target_status = 'REJECTED' THEN 'ORDER_REJECTED_INVENTORY_RELEASED'
      WHEN p_target_status = 'EXPIRED' THEN 'ORDER_EXPIRED_INVENTORY_RELEASED'
      ELSE 'ORDER_CANCELLED_INVENTORY_RELEASED'
    END,
    p_actor_role, p_actor_user_id, p_actor_display_name,
    p_reason,
    jsonb_build_object(
      'reservationId', v_res.id,
      'releasedBaseMilli', v_release_amount,
      'availableAfterBaseMilli', v_next_available,
      'releaseIdempotencyKey', p_release_idempotency_key
    )
  );

  PERFORM set_config('app.current_tenant_id', p_actor_tenant_id::TEXT, true);

  RETURN QUERY SELECT
    p_order_id,
    p_target_status::VARCHAR,
    v_release_amount,
    FALSE,
    v_next_reserved,
    v_next_confirmed,
    v_listing.fulfilled_base_milli,
    v_next_available;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc09_release_order_inventory(
  UUID, VARCHAR, UUID, VARCHAR, UUID, VARCHAR, TEXT, VARCHAR, UUID, BOOLEAN
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc09_release_order_inventory(
  UUID, VARCHAR, UUID, VARCHAR, UUID, VARCHAR, TEXT, VARCHAR, UUID, BOOLEAN
) TO argon_app_user;

-- 18B. ZERO-PII BUYER PUBLIC SUMMARY FOR PARTICIPATING FARMER/BUYER RFQ & QUOTATION VIEWS
CREATE OR REPLACE FUNCTION public.app_gc09_buyer_public_summary(
  p_buyer_profile_id UUID,
  p_rfq_id UUID,
  p_requesting_tenant_id UUID
)
RETURNS TABLE (
  full_name VARCHAR,
  business_name VARCHAR,
  public_display_id VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prev_tenant TEXT;
  v_buyer_tenant_id UUID;
BEGIN
  v_prev_tenant := current_setting('app.current_tenant_id', true);

  SELECT r.buyer_tenant_id
  INTO v_buyer_tenant_id
  FROM public.marketplace_rfqs r
  WHERE r.id = p_rfq_id
    AND r.buyer_profile_id = p_buyer_profile_id
    AND (r.buyer_tenant_id = p_requesting_tenant_id OR r.farmer_tenant_id = p_requesting_tenant_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  PERFORM set_config('app.current_tenant_id', v_buyer_tenant_id::TEXT, true);

  RETURN QUERY
  SELECT
    bp.full_name::VARCHAR,
    bp.business_name::VARCHAR,
    bp.public_display_id::VARCHAR
  FROM public.buyer_profiles bp
  WHERE bp.tenant_id = v_buyer_tenant_id
    AND bp.id = p_buyer_profile_id
  LIMIT 1;

  IF v_prev_tenant IS NOT NULL AND v_prev_tenant <> '' THEN
    PERFORM set_config('app.current_tenant_id', v_prev_tenant, true);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc09_buyer_public_summary(UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc09_buyer_public_summary(UUID, UUID, UUID) TO argon_app_user;

-- 19. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS FOR GC-09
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
    'marketplace_order_history'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'farmer_tenant_id', p_row_json->>'buyer_tenant_id');
  ELSIF p_table_name = 'in_app_notifications' THEN
    v_tenant_id := p_row_json->>'recipient_tenant_id';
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
