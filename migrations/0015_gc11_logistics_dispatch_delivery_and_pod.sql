-- ============================================================================
-- Migration: 0015_gc11_logistics_dispatch_delivery_and_pod.sql
-- Work Unit: GC-11 (KrishiSetu Logistics, Dispatch, Delivery & Proof of Fulfilment)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend role CHECK constraints on `public.user_accounts` and
--      `public.tenant_memberships` to support `TRANSPORTER` (strictly isolated
--      from farm operational permissions and buyer permissions by default).
--   2. Additively extend `public.in_app_notifications` CHECK constraint with all
--      12 GC-11 logistics, dispatch, delivery, and dispute notification types.
--   3. Create 11 RLS-protected GC-11 logistics & fulfilment tables with UUIDv7 PKs,
--      normalized integer milli-unit quantity reconciliation, integer paise transport
--      charges, unique idempotency keys, and immutable audit/status ledgers:
--        - transporter_profiles
--        - transporter_vehicles
--        - marketplace_shipments
--        - marketplace_shipment_assignments
--        - marketplace_shipment_status_history (immutable)
--        - marketplace_pickup_confirmations
--        - marketplace_delivery_confirmations
--        - marketplace_shipment_proof_media
--        - marketplace_order_quantity_reconciliations
--        - marketplace_delivery_exceptions
--        - marketplace_transport_charges
--   4. Create controlled `SECURITY DEFINER` routines for verified transporter
--      discovery (with masked contact details) and logistics admin governance.
--   5. Extend durable snapshot export & reconciliation whitelists for all 11 GC-11 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND ROLE CHECK CONSTRAINTS TO INCLUDE TRANSPORTER
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.user_accounts'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%primary_role%'
  LOOP
    EXECUTE format('ALTER TABLE public.user_accounts DROP CONSTRAINT %I', r.conname);
  END LOOP;

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.tenant_memberships'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%membership_role%'
  LOOP
    EXECUTE format('ALTER TABLE public.tenant_memberships DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.user_accounts
  ADD CONSTRAINT chk_user_accounts_primary_role
  CHECK (primary_role IN (
    'LAND_OWNER', 'FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER', 'BUYER', 'TRANSPORTER'
  ));

ALTER TABLE public.tenant_memberships
  ADD CONSTRAINT chk_tenant_memberships_role
  CHECK (membership_role IN (
    'LAND_OWNER', 'FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER', 'BUYER', 'TRANSPORTER'
  ));

-- 2. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-11 LOGISTICS EVENTS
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
    'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED',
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

-- 3. TRANSPORTER PROFILES
CREATE TABLE IF NOT EXISTS public.transporter_profiles (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  transporter_name VARCHAR(180) NOT NULL,
  entity_type VARCHAR(24) NOT NULL
    CHECK (entity_type IN ('INDIVIDUAL', 'COMPANY')),
  mobile_e164 VARCHAR(24) NOT NULL,
  email VARCHAR(180) NULL,
  operating_regions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  vehicle_categories_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  service_available BOOLEAN NOT NULL DEFAULT TRUE,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  verification_notes TEXT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  preferred_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (preferred_locale IN ('en', 'hi', 'mr')),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_transporter_profiles_tenant UNIQUE (tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_transporter_profiles_verification
  ON public.transporter_profiles (verification_status, service_available, is_archived, created_at DESC);

-- 4. TRANSPORTER VEHICLES
CREATE TABLE IF NOT EXISTS public.transporter_vehicles (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_profile_id UUID NOT NULL REFERENCES public.transporter_profiles(id) ON DELETE RESTRICT,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  vehicle_type VARCHAR(32) NOT NULL
    CHECK (vehicle_type IN (
      'MINI_TRUCK', 'PICKUP_VAN', 'TEMPO', 'TRACTOR_TROLLEY',
      'TRUCK_6_WHEELER', 'TRUCK_10_WHEELER', 'REFRIGERATED_VAN', 'OTHER'
    )),
  registration_number VARCHAR(32) NOT NULL,
  capacity_value NUMERIC(12, 3) NOT NULL CHECK (capacity_value > 0),
  capacity_unit VARCHAR(24) NOT NULL CHECK (capacity_unit IN ('KG', 'METRIC_TONNE')),
  capacity_kg NUMERIC(14, 3) NOT NULL CHECK (capacity_kg > 0),
  driver_name VARCHAR(160) NOT NULL,
  driver_mobile_e164 VARCHAR(24) NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_transporter_vehicle_reg UNIQUE (tenant_id, registration_number)
);

CREATE INDEX IF NOT EXISTS idx_transporter_vehicles_profile
  ON public.transporter_vehicles (transporter_profile_id, is_available, is_archived, created_at DESC);

-- 5. MARKETPLACE SHIPMENTS (CORE FULFILMENT RECORD)
CREATE TABLE IF NOT EXISTS public.marketplace_shipments (
  id UUID PRIMARY KEY,
  shipment_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_shipment_id VARCHAR(96) NOT NULL,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL,
  farmer_display_name VARCHAR(160) NOT NULL,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  buyer_display_name VARCHAR(160) NOT NULL,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_profile_id UUID NULL REFERENCES public.transporter_profiles(id) ON DELETE RESTRICT,
  vehicle_id UUID NULL REFERENCES public.transporter_vehicles(id) ON DELETE RESTRICT,
  logistics_mode VARCHAR(32) NOT NULL
    CHECK (logistics_mode IN (
      'BUYER_PICKUP',
      'FARMER_ARRANGED',
      'BUYER_ARRANGED',
      'THIRD_PARTY_TRANSPORTER'
    )),
  pickup_location_label VARCHAR(240) NOT NULL,
  delivery_location_label VARCHAR(240) NOT NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_seed_name VARCHAR(120) NULL,
  planned_quantity NUMERIC(14, 3) NOT NULL CHECK (planned_quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  planned_normalized_base_milli BIGINT NOT NULL CHECK (planned_normalized_base_milli > 0),
  dispatched_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (dispatched_quantity >= 0),
  dispatched_normalized_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (dispatched_normalized_base_milli >= 0),
  delivered_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
  delivered_normalized_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (delivered_normalized_base_milli >= 0),
  accepted_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (accepted_quantity >= 0),
  accepted_normalized_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (accepted_normalized_base_milli >= 0),
  rejected_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  rejected_normalized_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (rejected_normalized_base_milli >= 0),
  returned_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
  returned_normalized_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (returned_normalized_base_milli >= 0),
  scheduled_pickup_at TIMESTAMPTZ NULL,
  actual_pickup_at TIMESTAMPTZ NULL,
  expected_delivery_at TIMESTAMPTZ NULL,
  actual_delivery_at TIMESTAMPTZ NULL,
  estimated_arrival_at TIMESTAMPTZ NULL,
  agreed_transport_charges_paise BIGINT NOT NULL DEFAULT 0 CHECK (agreed_transport_charges_paise >= 0),
  transport_payment_responsibility VARCHAR(32) NOT NULL DEFAULT 'BUYER_PICKUP_NONE'
    CHECK (transport_payment_responsibility IN ('FARMER_PAID', 'BUYER_PAID', 'SHARED', 'BUYER_PICKUP_NONE')),
  special_handling_instructions TEXT NULL,
  shipment_status VARCHAR(36) NOT NULL DEFAULT 'PLANNED'
    CHECK (shipment_status IN (
      'PLANNED',
      'TRANSPORTER_ASSIGNED',
      'PICKUP_SCHEDULED',
      'READY_FOR_PICKUP',
      'PICKED_UP',
      'IN_TRANSIT',
      'ARRIVED_AT_DESTINATION',
      'DELIVERY_PENDING_CONFIRMATION',
      'DELIVERED',
      'COMPLETED',
      'CANCELLED',
      'DELIVERY_FAILED',
      'RETURN_INITIATED',
      'RETURNED',
      'DISPUTED'
    )),
  last_status_remarks TEXT NULL,
  last_location_label VARCHAR(240) NULL,
  last_location_lat NUMERIC(10, 6) NULL,
  last_location_lng NUMERIC(10, 6) NULL,
  location_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  pickup_otp_hash VARCHAR(64) NULL,
  pickup_otp_expires_at TIMESTAMPTZ NULL,
  delivery_otp_hash VARCHAR(64) NULL,
  delivery_otp_expires_at TIMESTAMPTZ NULL,
  archived_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  archived_by_buyer BOOLEAN NOT NULL DEFAULT FALSE,
  archived_by_transporter BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_role VARCHAR(16) NOT NULL CHECK (created_by_role IN ('FARMER', 'BUYER', 'ADMIN')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_shipment_order_client UNIQUE (order_id, client_shipment_id),
  CONSTRAINT chk_shipment_qty_bounds CHECK (
    dispatched_normalized_base_milli <= planned_normalized_base_milli
    AND delivered_normalized_base_milli <= planned_normalized_base_milli
    AND (accepted_normalized_base_milli + rejected_normalized_base_milli) <= delivered_normalized_base_milli
  )
);

CREATE INDEX IF NOT EXISTS idx_shipments_order_status
  ON public.marketplace_shipments (order_id, shipment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_farmer_status
  ON public.marketplace_shipments (farmer_tenant_id, shipment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_buyer_status
  ON public.marketplace_shipments (buyer_tenant_id, shipment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_transporter_status
  ON public.marketplace_shipments (transporter_tenant_id, shipment_status, created_at DESC);

-- 6. MARKETPLACE SHIPMENT ASSIGNMENTS (TRANSPORTER & VEHICLE ASSIGNMENT HISTORY)
CREATE TABLE IF NOT EXISTS public.marketplace_shipment_assignments (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_profile_id UUID NOT NULL REFERENCES public.transporter_profiles(id) ON DELETE RESTRICT,
  vehicle_id UUID NULL REFERENCES public.transporter_vehicles(id) ON DELETE RESTRICT,
  assignment_status VARCHAR(24) NOT NULL DEFAULT 'ASSIGNED'
    CHECK (assignment_status IN ('ASSIGNED', 'ACCEPTED', 'DECLINED', 'REPLACED', 'CANCELLED')),
  assigned_by_role VARCHAR(16) NOT NULL CHECK (assigned_by_role IN ('FARMER', 'BUYER', 'ADMIN')),
  assigned_by_user_id UUID NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  accepted_at TIMESTAMPTZ NULL,
  declined_at TIMESTAMPTZ NULL,
  cancelled_at TIMESTAMPTZ NULL,
  reason_text TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_shipment_active_assignment
  ON public.marketplace_shipment_assignments (shipment_id)
  WHERE assignment_status IN ('ASSIGNED', 'ACCEPTED');

CREATE INDEX IF NOT EXISTS idx_shipment_assignments_shipment
  ON public.marketplace_shipment_assignments (shipment_id, assigned_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipment_assignments_transporter
  ON public.marketplace_shipment_assignments (transporter_tenant_id, assignment_status, assigned_at DESC);

-- 7. MARKETPLACE SHIPMENT STATUS HISTORY (IMMUTABLE APPEND-ONLY LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_shipment_status_history (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(36) NULL,
  to_status VARCHAR(36) NOT NULL,
  event_type VARCHAR(48) NOT NULL,
  idempotency_key VARCHAR(120) NULL,
  actor_role VARCHAR(16) NOT NULL CHECK (actor_role IN ('FARMER', 'BUYER', 'TRANSPORTER', 'ADMIN', 'SYSTEM')),
  actor_user_id UUID NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  reason_text TEXT NULL,
  remarks TEXT NULL,
  location_label VARCHAR(240) NULL,
  location_lat NUMERIC(10, 6) NULL,
  location_lng NUMERIC(10, 6) NULL,
  location_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  offline_captured_at TIMESTAMPTZ NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_shipment_status_idempotency UNIQUE (shipment_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_shipment_status_history_shipment
  ON public.marketplace_shipment_status_history (shipment_id, created_at ASC);

-- 8. MARKETPLACE PICKUP CONFIRMATIONS
CREATE TABLE IF NOT EXISTS public.marketplace_pickup_confirmations (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_ready_at TIMESTAMPTZ NULL,
  farmer_ready_by_user_id UUID NULL,
  transporter_accepted_at TIMESTAMPTZ NULL,
  driver_acknowledged_at TIMESTAMPTZ NULL,
  driver_acknowledgement_name VARCHAR(160) NULL,
  farmer_handover_confirmed_at TIMESTAMPTZ NULL,
  farmer_handover_by_user_id UUID NULL,
  pickup_otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  actual_pickup_at TIMESTAMPTZ NULL,
  confirmed_pickup_quantity NUMERIC(14, 3) NULL CHECK (confirmed_pickup_quantity IS NULL OR confirmed_pickup_quantity > 0),
  confirmed_pickup_base_milli BIGINT NULL CHECK (confirmed_pickup_base_milli IS NULL OR confirmed_pickup_base_milli > 0),
  discrepancy_recorded BOOLEAN NOT NULL DEFAULT FALSE,
  discrepancy_notes TEXT NULL,
  pickup_remarks TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 9. MARKETPLACE DELIVERY CONFIRMATIONS (BUYER ACCEPTANCE & POD RECORD)
CREATE TABLE IF NOT EXISTS public.marketplace_delivery_confirmations (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  delivery_submitted_at TIMESTAMPTZ NULL,
  delivery_submitted_by_role VARCHAR(16) NULL CHECK (delivery_submitted_by_role IS NULL OR delivery_submitted_by_role IN ('FARMER', 'BUYER', 'TRANSPORTER', 'ADMIN')),
  delivery_submitted_by_user_id UUID NULL,
  buyer_confirmed_at TIMESTAMPTZ NULL,
  buyer_confirmed_by_user_id UUID NULL,
  recipient_name VARCHAR(160) NULL,
  delivery_otp_verified BOOLEAN NOT NULL DEFAULT FALSE,
  actual_delivery_at TIMESTAMPTZ NULL,
  delivered_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
  delivered_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (delivered_base_milli >= 0),
  accepted_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (accepted_quantity >= 0),
  accepted_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (accepted_base_milli >= 0),
  rejected_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  rejected_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (rejected_base_milli >= 0),
  quality_inspection_outcome VARCHAR(32) NOT NULL DEFAULT 'PENDING'
    CHECK (quality_inspection_outcome IN (
      'PENDING', 'ACCEPTED_GOOD', 'ACCEPTED_WITH_REMARKS', 'PARTIALLY_REJECTED', 'REJECTED'
    )),
  quantity_discrepancy_recorded BOOLEAN NOT NULL DEFAULT FALSE,
  damage_or_rejection_reason TEXT NULL,
  buyer_remarks TEXT NULL,
  delivery_idempotency_key VARCHAR(120) NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_delivery_conf_qty CHECK (
    (accepted_base_milli + rejected_base_milli) <= delivered_base_milli
  )
);

-- 10. MARKETPLACE SHIPMENT PROOF MEDIA (DURABLE FILE_OBJECT_STORAGE + storage_object_blobs)
CREATE TABLE IF NOT EXISTS public.marketplace_shipment_proof_media (
  id UUID PRIMARY KEY,
  shipment_id UUID NOT NULL REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  proof_stage VARCHAR(32) NOT NULL
    CHECK (proof_stage IN (
      'PICKUP_LOADING', 'TRANSIT_CHECKPOINT', 'DELIVERY_PROOF', 'POD_DOCUMENT', 'DAMAGE_EVIDENCE', 'RETURN_PROOF'
    )),
  storage_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  storage_object_key VARCHAR(512) NOT NULL,
  scoped_object_key VARCHAR(512) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  sha256_checksum VARCHAR(64) NOT NULL,
  caption VARCHAR(255) NULL,
  uploaded_by_role VARCHAR(16) NOT NULL CHECK (uploaded_by_role IN ('FARMER', 'BUYER', 'TRANSPORTER', 'ADMIN')),
  uploaded_by_user_id UUID NOT NULL,
  uploaded_by_display_name VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_shipment_proof_media_dedup UNIQUE (shipment_id, proof_stage, sha256_checksum)
);

CREATE INDEX IF NOT EXISTS idx_shipment_proof_media_shipment
  ON public.marketplace_shipment_proof_media (shipment_id, proof_stage, created_at ASC);

-- 11. MARKETPLACE ORDER QUANTITY RECONCILIATIONS (1-TO-1 EXACT TRANSACTIONAL LEDGER)
CREATE TABLE IF NOT EXISTS public.marketplace_order_quantity_reconciliations (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  unit VARCHAR(32) NOT NULL,
  unit_dimension VARCHAR(24) NOT NULL,
  original_confirmed_quantity NUMERIC(14, 3) NOT NULL CHECK (original_confirmed_quantity > 0),
  original_confirmed_base_milli BIGINT NOT NULL CHECK (original_confirmed_base_milli > 0),
  reserved_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  reserved_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (reserved_base_milli >= 0),
  planned_shipment_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (planned_shipment_quantity >= 0),
  planned_shipment_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (planned_shipment_base_milli >= 0),
  dispatched_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (dispatched_quantity >= 0),
  dispatched_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (dispatched_base_milli >= 0),
  delivered_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
  delivered_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (delivered_base_milli >= 0),
  accepted_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (accepted_quantity >= 0),
  accepted_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (accepted_base_milli >= 0),
  rejected_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  rejected_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (rejected_base_milli >= 0),
  returned_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
  returned_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (returned_base_milli >= 0),
  outstanding_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (outstanding_quantity >= 0),
  outstanding_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (outstanding_base_milli >= 0),
  fulfilment_status VARCHAR(32) NOT NULL DEFAULT 'UNPLANNED'
    CHECK (fulfilment_status IN (
      'UNPLANNED', 'PLANNED', 'IN_PROGRESS', 'PARTIALLY_DELIVERED', 'FULFILLED', 'DISPUTED', 'RETURNED'
    )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT chk_order_qty_reconcil_bounds CHECK (
    planned_shipment_base_milli <= original_confirmed_base_milli
    AND dispatched_base_milli <= original_confirmed_base_milli
    AND delivered_base_milli <= original_confirmed_base_milli
    AND (accepted_base_milli + rejected_base_milli) <= delivered_base_milli
    AND (delivered_base_milli + outstanding_base_milli) <= original_confirmed_base_milli
  )
);

CREATE INDEX IF NOT EXISTS idx_order_qty_reconcil_farmer
  ON public.marketplace_order_quantity_reconciliations (farmer_tenant_id, fulfilment_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_qty_reconcil_buyer
  ON public.marketplace_order_quantity_reconciliations (buyer_tenant_id, fulfilment_status, updated_at DESC);

-- 12. MARKETPLACE DELIVERY EXCEPTIONS & DISPUTES
CREATE TABLE IF NOT EXISTS public.marketplace_delivery_exceptions (
  id UUID PRIMARY KEY,
  exception_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  shipment_id UUID NOT NULL REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  exception_type VARCHAR(40) NOT NULL
    CHECK (exception_type IN (
      'BUYER_UNAVAILABLE',
      'PARTIAL_DELIVERY',
      'DAMAGED_PRODUCE',
      'QUANTITY_MISMATCH',
      'QUALITY_REJECTION',
      'TRANSPORTER_UNABLE_TO_DELIVER',
      'PICKUP_DISCREPANCY',
      'OTHER'
    )),
  exception_status VARCHAR(36) NOT NULL DEFAULT 'OPEN'
    CHECK (exception_status IN (
      'OPEN',
      'UNDER_REVIEW',
      'RESOLVED_BUYER_FAVOR',
      'RESOLVED_FARMER_FAVOR',
      'RESOLVED_PARTIAL_ADJUSTMENT',
      'RESOLVED_RETURN_INITIATED',
      'RESOLVED_REDELIVERY_SCHEDULED',
      'CLOSED'
    )),
  affected_quantity NUMERIC(14, 3) NULL CHECK (affected_quantity IS NULL OR affected_quantity >= 0),
  affected_base_milli BIGINT NULL CHECK (affected_base_milli IS NULL OR affected_base_milli >= 0),
  raised_by_role VARCHAR(16) NOT NULL CHECK (raised_by_role IN ('FARMER', 'BUYER', 'TRANSPORTER', 'ADMIN')),
  raised_by_user_id UUID NOT NULL,
  raised_by_display_name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  resolution_notes TEXT NULL,
  resolved_by_user_id UUID NULL,
  resolved_by_display_name VARCHAR(160) NULL,
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_delivery_exceptions_shipment
  ON public.marketplace_delivery_exceptions (shipment_id, exception_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_delivery_exceptions_order
  ON public.marketplace_delivery_exceptions (order_id, exception_status, created_at DESC);

-- 13. MARKETPLACE TRANSPORT CHARGES (SEPARATE FROM MARKETPLACE COMMISSION, INTEGER PAISE)
CREATE TABLE IF NOT EXISTS public.marketplace_transport_charges (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  shipment_id UUID NOT NULL UNIQUE REFERENCES public.marketplace_shipments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  transporter_tenant_id UUID NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  quoted_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (quoted_amount_paise >= 0),
  agreed_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (agreed_amount_paise >= 0),
  adjustment_amount_paise BIGINT NOT NULL DEFAULT 0,
  final_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (final_amount_paise >= 0),
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  payer_role VARCHAR(24) NOT NULL
    CHECK (payer_role IN ('FARMER', 'BUYER', 'SHARED', 'NONE')),
  payee_type VARCHAR(24) NOT NULL
    CHECK (payee_type IN ('TRANSPORTER', 'FARMER', 'BUYER_SELF', 'NONE')),
  charge_status VARCHAR(24) NOT NULL DEFAULT 'QUOTED'
    CHECK (charge_status IN ('QUOTED', 'AGREED', 'ADJUSTED', 'PAYABLE_RECORDED', 'CANCELLED')),
  adjustment_reason TEXT NULL,
  authorized_by_user_id UUID NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_transport_charges_order
  ON public.marketplace_transport_charges (order_id, charge_status);
CREATE INDEX IF NOT EXISTS idx_transport_charges_transporter
  ON public.marketplace_transport_charges (transporter_tenant_id, charge_status);

-- 14. STRICT MULTI-TENANT ROW-LEVEL SECURITY ON ALL 11 GC-11 TABLES
ALTER TABLE public.transporter_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_shipment_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_shipment_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_pickup_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_delivery_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_shipment_proof_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_order_quantity_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_delivery_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_transport_charges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_transporter_profiles_isolation ON public.transporter_profiles;
CREATE POLICY rls_transporter_profiles_isolation
  ON public.transporter_profiles
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_transporter_vehicles_isolation ON public.transporter_vehicles;
CREATE POLICY rls_transporter_vehicles_isolation
  ON public.transporter_vehicles
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_shipments_participant_isolation ON public.marketplace_shipments;
CREATE POLICY rls_shipments_participant_isolation
  ON public.marketplace_shipments
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_shipment_assignments_isolation ON public.marketplace_shipment_assignments;
CREATE POLICY rls_shipment_assignments_isolation
  ON public.marketplace_shipment_assignments
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_shipment_status_history_isolation ON public.marketplace_shipment_status_history;
CREATE POLICY rls_shipment_status_history_isolation
  ON public.marketplace_shipment_status_history
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_pickup_confirmations_isolation ON public.marketplace_pickup_confirmations;
CREATE POLICY rls_pickup_confirmations_isolation
  ON public.marketplace_pickup_confirmations
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_delivery_confirmations_isolation ON public.marketplace_delivery_confirmations;
CREATE POLICY rls_delivery_confirmations_isolation
  ON public.marketplace_delivery_confirmations
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_shipment_proof_media_isolation ON public.marketplace_shipment_proof_media;
CREATE POLICY rls_shipment_proof_media_isolation
  ON public.marketplace_shipment_proof_media
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_order_qty_reconcil_isolation ON public.marketplace_order_quantity_reconciliations;
CREATE POLICY rls_order_qty_reconcil_isolation
  ON public.marketplace_order_quantity_reconciliations
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_delivery_exceptions_isolation ON public.marketplace_delivery_exceptions;
CREATE POLICY rls_delivery_exceptions_isolation
  ON public.marketplace_delivery_exceptions
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

DROP POLICY IF EXISTS rls_transport_charges_isolation ON public.marketplace_transport_charges;
CREATE POLICY rls_transport_charges_isolation
  ON public.marketplace_transport_charges
  FOR ALL
  USING (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    farmer_tenant_id = public.app_current_tenant_id()
    OR buyer_tenant_id = public.app_current_tenant_id()
    OR transporter_tenant_id = public.app_current_tenant_id()
  );

GRANT SELECT, INSERT, UPDATE ON
  public.transporter_profiles,
  public.transporter_vehicles,
  public.marketplace_shipments,
  public.marketplace_shipment_assignments,
  public.marketplace_shipment_status_history,
  public.marketplace_pickup_confirmations,
  public.marketplace_delivery_confirmations,
  public.marketplace_shipment_proof_media,
  public.marketplace_order_quantity_reconciliations,
  public.marketplace_delivery_exceptions,
  public.marketplace_transport_charges
TO argon_app_user;

-- 15. CONTROLLED SECURITY DEFINER ROUTINES FOR TRANSPORTER DISCOVERY & ADMIN GOVERNANCE
-- Verified available transporter directory (returns masked phone, never exposes raw driver numbers)
CREATE OR REPLACE FUNCTION public.app_gc11_list_verified_transporters(
  p_region VARCHAR DEFAULT NULL,
  p_vehicle_type VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows JSONB := '[]'::jsonb;
  v_lim INTEGER := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
BEGIN
  SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      tp.id,
      tp.tenant_id,
      tp.public_display_id,
      tp.transporter_name,
      tp.entity_type,
      CASE
        WHEN length(tp.mobile_e164) >= 4 THEN repeat('X', greatest(length(tp.mobile_e164) - 4, 4)) || right(tp.mobile_e164, 4)
        ELSE 'XXXX'
      END AS masked_mobile,
      tp.operating_regions_json,
      tp.vehicle_categories_json,
      tp.service_available,
      tp.verification_status,
      tp.preferred_locale,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', v.id,
          'publicDisplayId', v.public_display_id,
          'vehicleType', v.vehicle_type,
          'registrationNumber', v.registration_number,
          'capacityValue', v.capacity_value,
          'capacityUnit', v.capacity_unit,
          'capacityKg', v.capacity_kg,
          'driverName', v.driver_name,
          'maskedDriverMobile', CASE
            WHEN length(v.driver_mobile_e164) >= 4 THEN repeat('X', greatest(length(v.driver_mobile_e164) - 4, 4)) || right(v.driver_mobile_e164, 4)
            ELSE 'XXXX'
          END,
          'isAvailable', v.is_available
        ))
        FROM public.transporter_vehicles v
        WHERE v.transporter_profile_id = tp.id
          AND v.is_archived = FALSE
          AND v.is_available = TRUE
          AND (p_vehicle_type IS NULL OR p_vehicle_type = '' OR v.vehicle_type = p_vehicle_type)
      ), '[]'::jsonb) AS available_vehicles
    FROM public.transporter_profiles tp
    WHERE tp.verification_status = 'VERIFIED'
      AND tp.service_available = TRUE
      AND tp.is_archived = FALSE
      AND (
        p_region IS NULL OR p_region = ''
        OR tp.operating_regions_json::text ILIKE '%' || p_region || '%'
      )
    ORDER BY tp.created_at DESC
    LIMIT v_lim
  ) t;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc11_list_verified_transporters(VARCHAR, VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc11_list_verified_transporters(VARCHAR, VARCHAR, INTEGER) TO argon_app_user;

-- Lookup a transporter profile & optional vehicle for shipment assignment validation
CREATE OR REPLACE FUNCTION public.app_gc11_lookup_transporter_for_assignment(
  p_transporter_profile_id UUID,
  p_vehicle_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_transporter JSONB;
  v_vehicle JSONB;
BEGIN
  SELECT to_jsonb(tp) INTO v_transporter
  FROM public.transporter_profiles tp
  WHERE tp.id = p_transporter_profile_id
  LIMIT 1;

  IF v_transporter IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_vehicle_id IS NOT NULL THEN
    SELECT to_jsonb(v) INTO v_vehicle
    FROM public.transporter_vehicles v
    WHERE v.id = p_vehicle_id
      AND v.transporter_profile_id = p_transporter_profile_id
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'transporter', v_transporter,
    'vehicle', v_vehicle
  );
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc11_lookup_transporter_for_assignment(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc11_lookup_transporter_for_assignment(UUID, UUID) TO argon_app_user;

-- Resolve participant tenants for verified Logistics Admins / authorized lookups
CREATE OR REPLACE FUNCTION public.app_gc11_resolve_entity_tenants(
  p_entity_kind VARCHAR,
  p_entity_id UUID
)
RETURNS TABLE (
  farmer_tenant_id UUID,
  buyer_tenant_id UUID,
  transporter_tenant_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_entity_kind = 'TRANSPORTER' THEN
    RETURN QUERY SELECT NULL::UUID, NULL::UUID, tp.tenant_id FROM public.transporter_profiles tp WHERE tp.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'SHIPMENT' THEN
    RETURN QUERY SELECT s.farmer_tenant_id, s.buyer_tenant_id, s.transporter_tenant_id FROM public.marketplace_shipments s WHERE s.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'EXCEPTION' THEN
    RETURN QUERY SELECT e.farmer_tenant_id, e.buyer_tenant_id, e.transporter_tenant_id FROM public.marketplace_delivery_exceptions e WHERE e.id = p_entity_id LIMIT 1;
  ELSIF p_entity_kind = 'ORDER' THEN
    RETURN QUERY SELECT o.farmer_tenant_id, o.buyer_tenant_id, NULL::UUID FROM public.marketplace_orders o WHERE o.id = p_entity_id LIMIT 1;
  ELSE
    RAISE EXCEPTION 'ERR_INVALID_LOGISTICS_ENTITY_KIND: %', p_entity_kind;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc11_resolve_entity_tenants(VARCHAR, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc11_resolve_entity_tenants(VARCHAR, UUID) TO argon_app_user;

-- Admin cross-tenant logistics dashboard snapshot (caller MUST be verified logistics/platform admin)
CREATE OR REPLACE FUNCTION public.app_gc11_admin_logistics_snapshot()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'activeShipmentsCount', (SELECT COUNT(*) FROM public.marketplace_shipments WHERE shipment_status IN ('PLANNED','TRANSPORTER_ASSIGNED','PICKUP_SCHEDULED','READY_FOR_PICKUP','PICKED_UP','IN_TRANSIT','ARRIVED_AT_DESTINATION','DELIVERY_PENDING_CONFIRMATION')),
    'unassignedShipmentsCount', (SELECT COUNT(*) FROM public.marketplace_shipments WHERE transporter_profile_id IS NULL AND logistics_mode <> 'BUYER_PICKUP' AND shipment_status IN ('PLANNED','PICKUP_SCHEDULED','READY_FOR_PICKUP')),
    'delayedShipmentsCount', (SELECT COUNT(*) FROM public.marketplace_shipments WHERE expected_delivery_at IS NOT NULL AND expected_delivery_at < clock_timestamp() AND shipment_status NOT IN ('DELIVERED','COMPLETED','CANCELLED','RETURNED')),
    'failedDeliveriesCount', (SELECT COUNT(*) FROM public.marketplace_shipments WHERE shipment_status = 'DELIVERY_FAILED'),
    'disputedShipmentsCount', (SELECT COUNT(*) FROM public.marketplace_shipments WHERE shipment_status = 'DISPUTED'),
    'completedShipmentsCount', (SELECT COUNT(*) FROM public.marketplace_shipments WHERE shipment_status IN ('DELIVERED','COMPLETED')),
    'pendingTransporterVerificationsCount', (SELECT COUNT(*) FROM public.transporter_profiles WHERE verification_status = 'PENDING_VERIFICATION' AND is_archived = FALSE),
    'verifiedTransportersCount', (SELECT COUNT(*) FROM public.transporter_profiles WHERE verification_status = 'VERIFIED' AND is_archived = FALSE),
    'openExceptionsCount', (SELECT COUNT(*) FROM public.marketplace_delivery_exceptions WHERE exception_status IN ('OPEN','UNDER_REVIEW')),
    'totalAgreedTransportChargesPaise', COALESCE((SELECT SUM(final_amount_paise) FROM public.marketplace_transport_charges WHERE charge_status <> 'CANCELLED'), 0)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc11_admin_logistics_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc11_admin_logistics_snapshot() TO argon_app_user;

-- Admin cross-tenant list helper for verified logistics admins
CREATE OR REPLACE FUNCTION public.app_gc11_admin_list_json(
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
  IF p_entity = 'SHIPMENTS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_shipments
      WHERE (p_status IS NULL OR p_status = 'ALL' OR shipment_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'TRANSPORTERS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.transporter_profiles
      WHERE (p_status IS NULL OR p_status = 'ALL' OR verification_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSIF p_entity = 'EXCEPTIONS' THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT * FROM public.marketplace_delivery_exceptions
      WHERE (p_status IS NULL OR p_status = 'ALL' OR exception_status = p_status)
      ORDER BY created_at DESC LIMIT v_lim
    ) t;
  ELSE
    RAISE EXCEPTION 'ERR_INVALID_GC11_ADMIN_ENTITY: %', p_entity;
  END IF;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc11_admin_list_json(VARCHAR, VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc11_admin_list_json(VARCHAR, VARCHAR, INTEGER) TO argon_app_user;

-- 16. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS FOR ALL 11 GC-11 TABLES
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
