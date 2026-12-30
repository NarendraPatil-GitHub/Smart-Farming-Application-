-- ============================================================================
-- Migration: 0019_gc16_fpo_farmer_group_management.sql
-- Work Unit: GC-16 (KrishiSetu FPO & Farmer Group Management Platform)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend in_app_notifications CHECK constraint with GC-16 FPO
--      membership, consent, procurement, aggregation, collective sales, financial
--      statement, settlement & governance events.
--   2. Additively extend GC-14 farmer_group_profiles & farmer_group_memberships
--      (reusing existing identity & group membership architecture — zero duplication).
--   3. Additively extend GC-07/GC-09 marketplace_produce_listings & marketplace_orders
--      for collective FPO listings & ownership separation (FPO_OWNED vs MEMBER_OWNED_AUTHORIZED_MARKETING).
--   4. Create 11 additive, UUIDv7, RLS-protected GC-16 operational tables:
--        - fpo_organisation_documents (private vault backed by storage_object_blobs)
--        - fpo_membership_history (immutable join/role/exit/rejoin audit log)
--        - fpo_member_asset_associations (explicit member consent & ownership separation)
--        - fpo_collection_centres (collection centres & warehouses)
--        - fpo_collection_schedules (scheduled collection events)
--        - fpo_produce_aggregations (weighment, grading, traceability & atomic inventory)
--        - fpo_inventory_movements (stock transfers, sales allocations & approved adjustments)
--        - fpo_collective_listing_allocations (anti-double-sell bridge to GC-07/GC-09 listings & orders)
--        - fpo_input_procurement_distributions (member-wise distribution & acknowledgement on GC-15 bulk orders)
--        - fpo_member_financial_allocations (transparent member entitlements linked to GC-10 payables/settlements)
--        - fpo_governance_approvals (configurable maker-checker approval ledger)
--   5. Create controlled SECURITY DEFINER routines for atomic aggregation, atomic
--      collective sale allocation, consent-gated cross-tenant asset reads, mobile
--      member invite lookup, admin verification, and live dashboard metrics.
--   6. Extend durable snapshot export & reconciliation whitelists with all 11 GC-16 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-16 EVENTS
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
    'FPO_GOVERNANCE_APPROVAL_UPDATED'
  ));

-- 2. ADDITIVELY EXTEND GC-14 farmer_group_profiles FOR FULL FPO/FPC/COOP/SHG/FIG/PGS/INFORMAL SUPPORT
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.farmer_group_profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%group_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.farmer_group_profiles DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.farmer_group_profiles
  ADD CONSTRAINT chk_farmer_group_profiles_group_type
  CHECK (group_type IN (
    'FPO',
    'FPC',
    'COOPERATIVE',
    'SHG',
    'FIG',
    'PGS_LOCAL_GROUP',
    'INFORMAL_COLLECTIVE',
    'ORGANIC_CLUSTER'
  ));

ALTER TABLE public.farmer_group_profiles
  ADD COLUMN IF NOT EXISTS registered_address TEXT NULL,
  ADD COLUMN IF NOT EXISTS operating_area VARCHAR(240) NULL,
  ADD COLUMN IF NOT EXISTS primary_contact_name VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS primary_contact_phone_e164 VARCHAR(32) NULL,
  ADD COLUMN IF NOT EXISTS primary_contact_email VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS registration_date DATE NULL,
  ADD COLUMN IF NOT EXISTS approximate_member_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS objectives TEXT NULL,
  ADD COLUMN IF NOT EXISTS agricultural_activities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS platform_verification_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS platform_verification_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS platform_verified_by_user_id UUID NULL,
  ADD COLUMN IF NOT EXISTS platform_verified_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS platform_verification_expires_at DATE NULL,
  ADD COLUMN IF NOT EXISTS is_legally_registered_entity BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bank_account_verification_status VARCHAR(32) NOT NULL DEFAULT 'NOT_CONFIGURED',
  ADD COLUMN IF NOT EXISTS linked_payout_account_id UUID NULL,
  ADD COLUMN IF NOT EXISTS maker_checker_required BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.farmer_group_profiles'::regclass
      AND conname = 'chk_farmer_group_platform_verification_status'
  ) THEN
    ALTER TABLE public.farmer_group_profiles
      ADD CONSTRAINT chk_farmer_group_platform_verification_status
      CHECK (platform_verification_status IN (
        'DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'SUSPENDED', 'EXPIRED'
      ));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.farmer_group_profiles'::regclass
      AND conname = 'chk_farmer_group_bank_verification_status'
  ) THEN
    ALTER TABLE public.farmer_group_profiles
      ADD CONSTRAINT chk_farmer_group_bank_verification_status
      CHECK (bank_account_verification_status IN (
        'NOT_CONFIGURED', 'VERIFICATION_PENDING', 'VERIFIED', 'FAILED'
      ));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_farmer_groups_platform_verif
  ON public.farmer_group_profiles (platform_verification_status, group_type, state_name);

-- 3. ADDITIVELY EXTEND GC-14 farmer_group_memberships FOR ALL 11 FPO ROLES & FULL LIFECYCLE
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.farmer_group_memberships'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) LIKE '%member_role%'
        OR pg_get_constraintdef(oid) LIKE '%membership_status%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.farmer_group_memberships DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.farmer_group_memberships
  ADD CONSTRAINT chk_farmer_group_memberships_role
  CHECK (member_role IN (
    'FPO_OWNER',
    'CHAIRPERSON',
    'FPO_ADMINISTRATOR',
    'BOARD_MEMBER',
    'CEO_MANAGER',
    'PROCUREMENT_MANAGER',
    'SALES_MANAGER',
    'ACCOUNTANT_FINANCE_MANAGER',
    'CERTIFICATION_COORDINATOR',
    'FIELD_COORDINATOR',
    'MEMBER_FARMER',
    'WORKER_FIELD_STAFF',
    'FARMER',
    'FARMER_GROUP_LEADER'
  ));

ALTER TABLE public.farmer_group_memberships
  ADD CONSTRAINT chk_farmer_group_memberships_status
  CHECK (membership_status IN (
    'INVITED',
    'REQUESTED',
    'APPROVED',
    'REJECTED',
    'SUSPENDED',
    'WITHDRAWN',
    'TERMINATED'
  ));

ALTER TABLE public.farmer_group_memberships
  ADD COLUMN IF NOT EXISTS invited_by_user_id UUID NULL,
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS exited_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS terminated_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS exit_or_termination_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS rejoin_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custom_permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 4. ADDITIVELY EXTEND GC-07 marketplace_produce_listings & GC-09 marketplace_orders FOR COLLECTIVE SALES
ALTER TABLE public.marketplace_produce_listings
  ADD COLUMN IF NOT EXISTS farmer_group_id UUID NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS collective_ownership_model VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS aggregation_batch_code VARCHAR(64) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.marketplace_produce_listings'::regclass
      AND conname = 'chk_marketplace_listings_collective_ownership'
  ) THEN
    ALTER TABLE public.marketplace_produce_listings
      ADD CONSTRAINT chk_marketplace_listings_collective_ownership
      CHECK (
        collective_ownership_model IS NULL
        OR collective_ownership_model IN ('FPO_OWNED', 'MEMBER_OWNED_AUTHORIZED_MARKETING')
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_fpo_group
  ON public.marketplace_produce_listings (farmer_group_id, listing_status, created_at DESC)
  WHERE farmer_group_id IS NOT NULL;

ALTER TABLE public.marketplace_orders
  ADD COLUMN IF NOT EXISTS collective_ownership_model VARCHAR(40) NULL,
  ADD COLUMN IF NOT EXISTS aggregation_batch_code VARCHAR(64) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.marketplace_orders'::regclass
      AND conname = 'chk_marketplace_orders_collective_ownership'
  ) THEN
    ALTER TABLE public.marketplace_orders
      ADD CONSTRAINT chk_marketplace_orders_collective_ownership
      CHECK (
        collective_ownership_model IS NULL
        OR collective_ownership_model IN ('FPO_OWNED', 'MEMBER_OWNED_AUTHORIZED_MARKETING')
      );
  END IF;
END
$$;

-- 5. TABLE 1: FPO ORGANISATION & QUALITY DOCUMENTS (PRIVATE VAULT, NO PUBLIC URLs)
CREATE TABLE IF NOT EXISTS public.fpo_organisation_documents (
  id UUID PRIMARY KEY,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  entity_type VARCHAR(36) NOT NULL
    CHECK (entity_type IN (
      'FPO_REGISTRATION',
      'COLLECTION_CENTRE',
      'PRODUCE_AGGREGATION',
      'QUALITY_INSPECTION',
      'FINANCIAL_AGREEMENT',
      'GOVERNANCE_RESOLUTION'
    )),
  entity_id UUID NOT NULL,
  document_type VARCHAR(48) NOT NULL
    CHECK (document_type IN (
      'REGISTRATION_CERTIFICATE',
      'BYLAWS_MOA_AOA',
      'BOARD_RESOLUTION',
      'BANK_PROOF',
      'WEIGHMENT_SLIP',
      'QUALITY_TEST_REPORT',
      'PRODUCE_PHOTO',
      'ALLOCATION_AGREEMENT',
      'SUPPORTING_DOCUMENT'
    )),
  document_title VARCHAR(200) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(96) NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256_checksum VARCHAR(64) NOT NULL,
  storage_object_key VARCHAR(255) NOT NULL,
  uploaded_by_user_id UUID NOT NULL,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'UPLOADED'
    CHECK (verification_status IN ('UPLOADED', 'VERIFIED', 'REJECTED')),
  verification_notes TEXT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_fpo_org_docs_group_entity
  ON public.fpo_organisation_documents (farmer_group_id, entity_type, entity_id, created_at DESC);

-- 6. TABLE 2: FPO MEMBERSHIP HISTORY (IMMUTABLE LIFECYCLE AUDIT FOR REJOIN & ROLE CHANGES)
CREATE TABLE IF NOT EXISTS public.fpo_membership_history (
  id UUID PRIMARY KEY,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  membership_id UUID NOT NULL REFERENCES public.farmer_group_memberships(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_user_id UUID NOT NULL,
  event_type VARCHAR(36) NOT NULL
    CHECK (event_type IN (
      'INVITED',
      'JOIN_REQUESTED',
      'APPROVED',
      'MEMBER_ACCEPTED',
      'REJECTED',
      'ROLE_UPDATED',
      'SUSPENDED',
      'VOLUNTARY_EXIT',
      'TERMINATED',
      'REJOINED'
    )),
  previous_status VARCHAR(24) NULL,
  new_status VARCHAR(24) NOT NULL,
  previous_role VARCHAR(32) NULL,
  new_role VARCHAR(32) NOT NULL,
  actor_user_id UUID NOT NULL,
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_fpo_membership_history_group_member
  ON public.fpo_membership_history (farmer_group_id, member_tenant_id, created_at DESC);

-- 7. TABLE 3: MEMBER FARM, PARCEL, PLOT, CROP, HARVEST, LOT & CERTIFICATION ASSOCIATIONS (CONSENT-GATED)
CREATE TABLE IF NOT EXISTS public.fpo_member_asset_associations (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_user_id UUID NOT NULL,
  asset_type VARCHAR(36) NOT NULL
    CHECK (asset_type IN (
      'FARM',
      'LAND_PARCEL',
      'PLOT',
      'CROP_CYCLE',
      'HARVEST_RECORD',
      'PRODUCE_LOT',
      'ORGANIC_CERTIFICATION_PROFILE'
    )),
  asset_id UUID NOT NULL,
  farm_id UUID NULL,
  land_parcel_id UUID NULL,
  plot_id UUID NULL,
  crop_cycle_id UUID NULL,
  asset_label VARCHAR(200) NOT NULL,
  -- Explicit separation of ownership vs operational/custody/aggregation/marketing/financial rights
  legal_owner_party VARCHAR(32) NOT NULL DEFAULT 'MEMBER_FARMER'
    CHECK (legal_owner_party IN ('MEMBER_FARMER', 'JOINT_WRITTEN_AGREEMENT')),
  operational_management_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  custody_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  aggregation_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_selling_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  financial_entitlement_model VARCHAR(40) NOT NULL DEFAULT 'MEMBER_RETAINS_ENTITLEMENT'
    CHECK (financial_entitlement_model IN (
      'MEMBER_RETAINS_ENTITLEMENT',
      'PROPORTIONAL_POOL_ALLOCATION',
      'PRE_AGREED_MEMBER_PRICE'
    )),
  consent_scope_notes TEXT NULL,
  member_explicit_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_granted_at TIMESTAMPTZ NULL,
  consent_valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  consent_valid_until DATE NULL,
  association_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (association_status IN ('ACTIVE', 'SUSPENDED', 'WITHDRAWN', 'EXPIRED')),
  status_reason TEXT NULL,
  withdrawn_by_user_id UUID NULL,
  withdrawn_at TIMESTAMPTZ NULL,
  suspended_by_user_id UUID NULL,
  suspended_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_fpo_asset_assoc_group_member
  ON public.fpo_member_asset_associations (farmer_group_id, member_tenant_id, asset_type, association_status);
CREATE INDEX IF NOT EXISTS idx_fpo_asset_assoc_asset
  ON public.fpo_member_asset_associations (farmer_group_id, asset_type, asset_id, association_status);

-- 8. TABLE 4: FPO COLLECTION CENTRES & WAREHOUSES
CREATE TABLE IF NOT EXISTS public.fpo_collection_centres (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  centre_code VARCHAR(40) NOT NULL,
  centre_name VARCHAR(180) NOT NULL,
  facility_type VARCHAR(32) NOT NULL DEFAULT 'COLLECTION_CENTRE'
    CHECK (facility_type IN ('COLLECTION_CENTRE', 'WAREHOUSE', 'COLD_STORAGE', 'PACK_HOUSE')),
  state_name VARCHAR(100) NOT NULL,
  district_name VARCHAR(100) NOT NULL,
  block_taluka_name VARCHAR(100) NULL,
  village_name VARCHAR(120) NULL,
  address_text TEXT NOT NULL,
  storage_capacity_kg NUMERIC(14,3) NULL CHECK (storage_capacity_kg IS NULL OR storage_capacity_kg >= 0),
  storage_conditions_note TEXT NULL,
  in_charge_user_id UUID NULL,
  in_charge_name VARCHAR(160) NULL,
  contact_phone_e164 VARCHAR(32) NULL,
  centre_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (centre_status IN ('ACTIVE', 'INACTIVE', 'MAINTENANCE')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_fpo_centre_group_code UNIQUE (farmer_group_id, centre_code)
);

CREATE INDEX IF NOT EXISTS idx_fpo_centres_group
  ON public.fpo_collection_centres (farmer_group_id, centre_status);

-- 9. TABLE 5: FPO COLLECTION SCHEDULES
CREATE TABLE IF NOT EXISTS public.fpo_collection_schedules (
  id UUID PRIMARY KEY,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  collection_centre_id UUID NOT NULL REFERENCES public.fpo_collection_centres(id) ON DELETE RESTRICT,
  crop_name VARCHAR(120) NOT NULL,
  variety_name VARCHAR(120) NULL,
  season_label VARCHAR(48) NULL,
  scheduled_date DATE NOT NULL,
  time_window_label VARCHAR(80) NULL,
  expected_quantity_kg NUMERIC(14,3) NULL CHECK (expected_quantity_kg IS NULL OR expected_quantity_kg >= 0),
  schedule_status VARCHAR(24) NOT NULL DEFAULT 'SCHEDULED'
    CHECK (schedule_status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  instructions TEXT NULL,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_fpo_schedules_group_date
  ON public.fpo_collection_schedules (farmer_group_id, scheduled_date DESC);

-- 10. TABLE 6: FPO PRODUCE AGGREGATIONS (WEIGHMENT, GRADING, OWNERSHIP SEPARATION & TRACEABILITY)
CREATE TABLE IF NOT EXISTS public.fpo_produce_aggregations (
  id UUID PRIMARY KEY,
  receipt_number VARCHAR(48) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_aggregation_id VARCHAR(96) NOT NULL,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_user_id UUID NOT NULL,
  member_display_name VARCHAR(160) NOT NULL,
  collection_centre_id UUID NOT NULL REFERENCES public.fpo_collection_centres(id) ON DELETE RESTRICT,
  collection_schedule_id UUID NULL REFERENCES public.fpo_collection_schedules(id) ON DELETE RESTRICT,
  -- Full upstream traceability to GC-01..GC-06 records
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_id UUID NOT NULL,
  harvest_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  aggregation_batch_code VARCHAR(64) NOT NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_name VARCHAR(120) NULL,
  season_label VARCHAR(48) NULL,
  -- Strict ownership vs custody model (never merged)
  ownership_model VARCHAR(40) NOT NULL DEFAULT 'MEMBER_OWNED_FPO_CUSTODY'
    CHECK (ownership_model IN ('MEMBER_OWNED_FPO_CUSTODY', 'FPO_OWNED')),
  marketing_authority_verified BOOLEAN NOT NULL DEFAULT FALSE,
  asset_association_id UUID NULL REFERENCES public.fpo_member_asset_associations(id) ON DELETE RESTRICT,
  -- Weighment & quantity reconciliation (milli-units prevent floating-point drift)
  unit VARCHAR(32) NOT NULL DEFAULT 'KG',
  unit_dimension VARCHAR(24) NOT NULL DEFAULT 'WEIGHT_MASS',
  gross_delivered_quantity NUMERIC(14,3) NOT NULL CHECK (gross_delivered_quantity > 0),
  accepted_quantity NUMERIC(14,3) NOT NULL CHECK (accepted_quantity >= 0),
  rejected_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (rejected_quantity >= 0),
  downgraded_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (downgraded_quantity >= 0),
  accepted_base_milli BIGINT NOT NULL CHECK (accepted_base_milli >= 0),
  allocated_for_sale_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (allocated_for_sale_base_milli >= 0),
  sold_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (sold_base_milli >= 0),
  adjusted_base_milli BIGINT NOT NULL DEFAULT 0,
  available_inventory_base_milli BIGINT NOT NULL CHECK (available_inventory_base_milli >= 0),
  -- Quality inspection & grading
  quality_grade VARCHAR(24) NOT NULL DEFAULT 'GRADE_A'
    CHECK (quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'FAQ', 'ORGANIC_CERTIFIED', 'DOWNGRADED', 'REJECTED')),
  moisture_pct NUMERIC(5,2) NULL CHECK (moisture_pct IS NULL OR (moisture_pct >= 0 AND moisture_pct <= 100)),
  quality_parameters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  rejection_or_downgrade_reason TEXT NULL,
  storage_location_label VARCHAR(160) NULL,
  storage_conditions_note TEXT NULL,
  weighment_slip_reference VARCHAR(120) NULL,
  evidence_document_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Organic claim scope check (strictly verified per farm/parcel/crop — never assumed from group)
  verified_organic_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  verified_certificate_number VARCHAR(120) NULL,
  aggregation_status VARCHAR(24) NOT NULL DEFAULT 'ACCEPTED'
    CHECK (aggregation_status IN ('ACCEPTED', 'PARTIALLY_ALLOCATED', 'FULLY_SOLD', 'REJECTED', 'RETURNED_TO_MEMBER')),
  weighment_recorded_by_user_id UUID NOT NULL,
  weighment_recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_fpo_agg_client_idem UNIQUE (farmer_group_id, client_aggregation_id)
);

CREATE INDEX IF NOT EXISTS idx_fpo_agg_group_crop_status
  ON public.fpo_produce_aggregations (farmer_group_id, crop_name, quality_grade, aggregation_status);
CREATE INDEX IF NOT EXISTS idx_fpo_agg_lot
  ON public.fpo_produce_aggregations (produce_lot_id, aggregation_status);
CREATE INDEX IF NOT EXISTS idx_fpo_agg_member
  ON public.fpo_produce_aggregations (member_tenant_id, farmer_group_id, created_at DESC);

-- 11. TABLE 7: FPO INVENTORY MOVEMENTS & APPROVED ADJUSTMENTS
CREATE TABLE IF NOT EXISTS public.fpo_inventory_movements (
  id UUID PRIMARY KEY,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  aggregation_id UUID NOT NULL REFERENCES public.fpo_produce_aggregations(id) ON DELETE RESTRICT,
  movement_type VARCHAR(32) NOT NULL
    CHECK (movement_type IN (
      'COLLECTION_RECEIPT',
      'CENTRE_TRANSFER',
      'LISTING_ALLOCATION',
      'SALE_DISPATCH',
      'DAMAGE_SHRINKAGE_ADJUSTMENT',
      'QUALITY_DOWNGRADE_ADJUSTMENT',
      'RETURN_TO_MEMBER',
      'ALLOCATION_RELEASE'
    )),
  from_centre_id UUID NULL REFERENCES public.fpo_collection_centres(id) ON DELETE RESTRICT,
  to_centre_id UUID NULL REFERENCES public.fpo_collection_centres(id) ON DELETE RESTRICT,
  quantity_delta_base_milli BIGINT NOT NULL,
  ownership_model VARCHAR(40) NOT NULL,
  reason TEXT NOT NULL,
  approval_id UUID NULL,
  requested_by_user_id UUID NOT NULL,
  approved_by_user_id UUID NULL,
  approved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_fpo_inv_movements_agg
  ON public.fpo_inventory_movements (aggregation_id, created_at DESC);

-- 12. TABLE 8: COLLECTIVE LISTING & ORDER SOURCE ALLOCATIONS (ANTI-DOUBLE-SELL LEDGER)
CREATE TABLE IF NOT EXISTS public.fpo_collective_listing_allocations (
  id UUID PRIMARY KEY,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL REFERENCES public.marketplace_produce_listings(id) ON DELETE RESTRICT,
  aggregation_id UUID NOT NULL REFERENCES public.fpo_produce_aggregations(id) ON DELETE RESTRICT,
  produce_lot_id UUID NOT NULL,
  ownership_model VARCHAR(40) NOT NULL
    CHECK (ownership_model IN ('MEMBER_OWNED_FPO_CUSTODY', 'FPO_OWNED')),
  allocated_base_milli BIGINT NOT NULL CHECK (allocated_base_milli > 0),
  sold_base_milli BIGINT NOT NULL DEFAULT 0 CHECK (sold_base_milli >= 0),
  quality_grade VARCHAR(24) NOT NULL,
  agreed_member_unit_price_paise BIGINT NULL CHECK (agreed_member_unit_price_paise IS NULL OR agreed_member_unit_price_paise >= 0),
  allocation_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (allocation_status IN ('ACTIVE', 'FULFILLED', 'RELEASED')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_fpo_collective_alloc_listing
  ON public.fpo_collective_listing_allocations (listing_id, allocation_status);
CREATE INDEX IF NOT EXISTS idx_fpo_collective_alloc_member
  ON public.fpo_collective_listing_allocations (member_tenant_id, farmer_group_id);

-- 13. TABLE 9: COLLECTIVE INPUT PROCUREMENT MEMBER-WISE DISTRIBUTION (EXTENDS GC-15)
CREATE TABLE IF NOT EXISTS public.fpo_input_procurement_distributions (
  id UUID PRIMARY KEY,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_user_id UUID NOT NULL,
  member_display_name VARCHAR(160) NOT NULL,
  bulk_rfq_id UUID NOT NULL REFERENCES public.agri_input_bulk_rfqs(id) ON DELETE RESTRICT,
  order_id UUID NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.agri_input_products(id) ON DELETE RESTRICT,
  supplier_name VARCHAR(180) NULL,
  product_batch_number VARCHAR(100) NULL,
  requested_packs INTEGER NOT NULL CHECK (requested_packs > 0),
  approved_packs INTEGER NOT NULL DEFAULT 0 CHECK (approved_packs >= 0),
  procured_packs INTEGER NOT NULL DEFAULT 0 CHECK (procured_packs >= 0),
  distributed_packs INTEGER NOT NULL DEFAULT 0 CHECK (distributed_packs >= 0),
  outstanding_packs INTEGER NOT NULL DEFAULT 0 CHECK (outstanding_packs >= 0),
  member_consent_recorded BOOLEAN NOT NULL DEFAULT FALSE,
  member_consent_at TIMESTAMPTZ NULL,
  member_acknowledged_receipt BOOLEAN NOT NULL DEFAULT FALSE,
  member_acknowledged_at TIMESTAMPTZ NULL,
  member_acknowledgement_notes TEXT NULL,
  distribution_status VARCHAR(24) NOT NULL DEFAULT 'REQUESTED'
    CHECK (distribution_status IN ('REQUESTED', 'APPROVED', 'PROCURED', 'PARTIALLY_DISTRIBUTED', 'DISTRIBUTED', 'ACKNOWLEDGED', 'CANCELLED')),
  recorded_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_fpo_input_dist_rfq_member UNIQUE (bulk_rfq_id, member_tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_fpo_input_dist_group_rfq
  ON public.fpo_input_procurement_distributions (farmer_group_id, bulk_rfq_id);

-- 14. TABLE 10: MEMBER-WISE FINANCIAL ALLOCATIONS & ENTITLEMENTS (LINKS TO GC-10 PAYABLES & SETTLEMENTS)
CREATE TABLE IF NOT EXISTS public.fpo_member_financial_allocations (
  id UUID PRIMARY KEY,
  statement_reference VARCHAR(48) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_user_id UUID NOT NULL,
  member_display_name VARCHAR(160) NOT NULL,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_reference VARCHAR(40) NOT NULL,
  aggregation_id UUID NOT NULL REFERENCES public.fpo_produce_aggregations(id) ON DELETE RESTRICT,
  allocation_method VARCHAR(36) NOT NULL
    CHECK (allocation_method IN (
      'QUANTITY_BASED',
      'GRADE_QUALITY_BASED',
      'PRE_AGREED_MEMBER_PRICE',
      'CUSTOM_DOCUMENTED_AGREEMENT'
    )),
  contributed_quantity_base_milli BIGINT NOT NULL CHECK (contributed_quantity_base_milli > 0),
  quality_grade VARCHAR(24) NOT NULL,
  agreed_unit_price_paise BIGINT NOT NULL CHECK (agreed_unit_price_paise >= 0),
  gross_sale_share_paise BIGINT NOT NULL CHECK (gross_sale_share_paise >= 0),
  packaging_handling_deduction_paise BIGINT NOT NULL DEFAULT 0 CHECK (packaging_handling_deduction_paise >= 0),
  transport_deduction_paise BIGINT NOT NULL DEFAULT 0 CHECK (transport_deduction_paise >= 0),
  fpo_commission_deduction_paise BIGINT NOT NULL DEFAULT 0 CHECK (fpo_commission_deduction_paise >= 0),
  other_authorized_deductions_paise BIGINT NOT NULL DEFAULT 0 CHECK (other_authorized_deductions_paise >= 0),
  deductions_breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_deductions_paise BIGINT NOT NULL DEFAULT 0 CHECK (total_deductions_paise >= 0),
  net_payable_to_member_paise BIGINT NOT NULL CHECK (net_payable_to_member_paise >= 0),
  allocation_agreement_notes TEXT NULL,
  -- Maker-checker approval & GC-10 payable/settlement linkages (no duplicate settlement ledger)
  approval_status VARCHAR(24) NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (approval_status IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ADJUSTED')),
  created_by_user_id UUID NOT NULL,
  approved_by_user_id UUID NULL,
  approved_at TIMESTAMPTZ NULL,
  approval_notes TEXT NULL,
  linked_gc10_payable_id UUID NULL REFERENCES public.marketplace_farmer_payables(id) ON DELETE RESTRICT,
  linked_gc10_settlement_batch_id UUID NULL REFERENCES public.marketplace_settlement_batches(id) ON DELETE RESTRICT,
  member_settlement_status VARCHAR(24) NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (member_settlement_status IN ('PENDING_APPROVAL', 'APPROVED_AWAITING_PAYOUT', 'IN_SETTLEMENT', 'SETTLED', 'ON_HOLD', 'DISPUTED')),
  settlement_reference VARCHAR(120) NULL,
  adjustment_parent_id UUID NULL REFERENCES public.fpo_member_financial_allocations(id) ON DELETE RESTRICT,
  is_immutable_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_fpo_fin_alloc_group_order
  ON public.fpo_member_financial_allocations (farmer_group_id, order_id, approval_status);
CREATE INDEX IF NOT EXISTS idx_fpo_fin_alloc_member
  ON public.fpo_member_financial_allocations (member_tenant_id, farmer_group_id, created_at DESC);

-- 15. TABLE 11: FPO GOVERNANCE & MAKER-CHECKER APPROVALS
CREATE TABLE IF NOT EXISTS public.fpo_governance_approvals (
  id UUID PRIMARY KEY,
  approval_reference VARCHAR(48) NOT NULL UNIQUE,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  workflow_type VARCHAR(40) NOT NULL
    CHECK (workflow_type IN (
      'MEMBERSHIP',
      'FARM_ASSOCIATION',
      'COLLECTIVE_PROCUREMENT',
      'BULK_RFQ',
      'PRODUCE_AGGREGATION',
      'PRODUCT_LISTING',
      'BUYER_QUOTATION',
      'SALES_ORDER',
      'INVENTORY_ADJUSTMENT',
      'MEMBER_FINANCIAL_ALLOCATION',
      'FINANCIAL_DEDUCTION',
      'SETTLEMENT_APPROVAL'
    )),
  entity_type VARCHAR(48) NOT NULL,
  entity_id UUID NOT NULL,
  requires_maker_checker BOOLEAN NOT NULL DEFAULT TRUE,
  approval_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
    CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  requested_by_user_id UUID NOT NULL,
  requested_by_role VARCHAR(32) NOT NULL,
  request_summary TEXT NOT NULL,
  request_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  decided_by_user_id UUID NULL,
  decided_by_role VARCHAR(32) NULL,
  decision_reason TEXT NULL,
  decided_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_fpo_gov_maker_checker CHECK (
    NOT requires_maker_checker
    OR decided_by_user_id IS NULL
    OR decided_by_user_id <> requested_by_user_id
  )
);

CREATE INDEX IF NOT EXISTS idx_fpo_gov_approvals_group_status
  ON public.fpo_governance_approvals (farmer_group_id, approval_status, workflow_type, created_at DESC);

-- 16. ENABLE & FORCE ROW LEVEL SECURITY ON ALL 11 NEW GC-16 TABLES
ALTER TABLE public.fpo_organisation_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_organisation_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_org_docs_isolation ON public.fpo_organisation_documents;
CREATE POLICY rls_fpo_org_docs_isolation
  ON public.fpo_organisation_documents
  FOR ALL
  USING (owner_tenant_id = public.app_current_tenant_id())
  WITH CHECK (owner_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.fpo_membership_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_membership_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_membership_history_isolation ON public.fpo_membership_history;
CREATE POLICY rls_fpo_membership_history_isolation
  ON public.fpo_membership_history
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_member_asset_associations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_member_asset_associations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_asset_assoc_isolation ON public.fpo_member_asset_associations;
CREATE POLICY rls_fpo_asset_assoc_isolation
  ON public.fpo_member_asset_associations
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_collection_centres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_collection_centres FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_centres_isolation ON public.fpo_collection_centres;
CREATE POLICY rls_fpo_centres_isolation
  ON public.fpo_collection_centres
  FOR ALL
  USING (
    owner_tenant_id = public.app_current_tenant_id()
    OR EXISTS (
      SELECT 1 FROM public.farmer_group_memberships m
      WHERE m.farmer_group_id = fpo_collection_centres.farmer_group_id
        AND m.member_tenant_id = public.app_current_tenant_id()
        AND m.membership_status = 'APPROVED'
    )
  )
  WITH CHECK (owner_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.fpo_collection_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_collection_schedules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_schedules_isolation ON public.fpo_collection_schedules;
CREATE POLICY rls_fpo_schedules_isolation
  ON public.fpo_collection_schedules
  FOR ALL
  USING (
    owner_tenant_id = public.app_current_tenant_id()
    OR EXISTS (
      SELECT 1 FROM public.farmer_group_memberships m
      WHERE m.farmer_group_id = fpo_collection_schedules.farmer_group_id
        AND m.member_tenant_id = public.app_current_tenant_id()
        AND m.membership_status = 'APPROVED'
    )
  )
  WITH CHECK (owner_tenant_id = public.app_current_tenant_id());

ALTER TABLE public.fpo_produce_aggregations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_produce_aggregations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_aggregations_isolation ON public.fpo_produce_aggregations;
CREATE POLICY rls_fpo_aggregations_isolation
  ON public.fpo_produce_aggregations
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_inventory_movements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_inv_movements_isolation ON public.fpo_inventory_movements;
CREATE POLICY rls_fpo_inv_movements_isolation
  ON public.fpo_inventory_movements
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_collective_listing_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_collective_listing_allocations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_collective_alloc_isolation ON public.fpo_collective_listing_allocations;
CREATE POLICY rls_fpo_collective_alloc_isolation
  ON public.fpo_collective_listing_allocations
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_input_procurement_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_input_procurement_distributions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_input_dist_isolation ON public.fpo_input_procurement_distributions;
CREATE POLICY rls_fpo_input_dist_isolation
  ON public.fpo_input_procurement_distributions
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_member_financial_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_member_financial_allocations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_fin_alloc_isolation ON public.fpo_member_financial_allocations;
CREATE POLICY rls_fpo_fin_alloc_isolation
  ON public.fpo_member_financial_allocations
  FOR ALL
  USING (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    group_owner_tenant_id = public.app_current_tenant_id()
    OR member_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.fpo_governance_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fpo_governance_approvals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_fpo_gov_approvals_isolation ON public.fpo_governance_approvals;
CREATE POLICY rls_fpo_gov_approvals_isolation
  ON public.fpo_governance_approvals
  FOR ALL
  USING (group_owner_tenant_id = public.app_current_tenant_id())
  WITH CHECK (group_owner_tenant_id = public.app_current_tenant_id());

-- Grants for argon_app_user
GRANT SELECT, INSERT, UPDATE ON
  public.fpo_organisation_documents,
  public.fpo_membership_history,
  public.fpo_member_asset_associations,
  public.fpo_collection_centres,
  public.fpo_collection_schedules,
  public.fpo_produce_aggregations,
  public.fpo_inventory_movements,
  public.fpo_collective_listing_allocations,
  public.fpo_input_procurement_distributions,
  public.fpo_member_financial_allocations,
  public.fpo_governance_approvals
TO argon_app_user;

-- 17. CONTROLLED SECURITY DEFINER ROUTINES FOR GC-16 CROSS-TENANT, ATOMIC & ADMIN OPERATIONS

-- 17A. Mobile-number-based user lookup for FPO member invitation (returns minimal identity only)
CREATE OR REPLACE FUNCTION public.app_gc16_lookup_user_by_phone(
  p_phone_e164 VARCHAR
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'user_id', u.id,
    'tenant_id', u.tenant_id,
    'display_name', u.display_name,
    'phone_e164', u.phone_e164
  )
  FROM public.user_accounts u
  WHERE u.phone_e164 = p_phone_e164
    AND u.account_lifecycle_status = 'ACTIVE'
  ORDER BY u.created_at ASC
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_lookup_user_by_phone(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_lookup_user_by_phone(VARCHAR) TO argon_app_user;

-- 17B. Platform Admin Verification of FPO / Farmer Group Registration
CREATE OR REPLACE FUNCTION public.app_gc16_admin_review_fpo_registration(
  p_group_id UUID,
  p_new_status VARCHAR,
  p_external_status VARCHAR,
  p_is_legally_registered BOOLEAN,
  p_notes TEXT,
  p_expires_at DATE,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.farmer_group_profiles;
BEGIN
  SELECT * INTO v_row FROM public.farmer_group_profiles WHERE id = p_group_id FOR UPDATE;
  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Informal collectives & PGS local groups must NEVER be marked as legally registered FPO/FPC
  IF v_row.group_type IN ('INFORMAL_COLLECTIVE', 'PGS_LOCAL_GROUP') AND COALESCE(p_is_legally_registered, FALSE) = TRUE THEN
    RAISE EXCEPTION 'ERR_INFORMAL_GROUP_CANNOT_BE_LEGALLY_REGISTERED';
  END IF;

  UPDATE public.farmer_group_profiles
  SET platform_verification_status = p_new_status,
      platform_verification_notes = COALESCE(p_notes, platform_verification_notes),
      platform_verified_by_user_id = CASE WHEN p_new_status = 'VERIFIED' THEN p_admin_user_id ELSE platform_verified_by_user_id END,
      platform_verified_at = CASE WHEN p_new_status = 'VERIFIED' THEN clock_timestamp() ELSE platform_verified_at END,
      platform_verification_expires_at = COALESCE(p_expires_at, platform_verification_expires_at),
      external_registration_status = COALESCE(p_external_status, external_registration_status),
      is_legally_registered_entity = CASE
        WHEN v_row.group_type IN ('INFORMAL_COLLECTIVE', 'PGS_LOCAL_GROUP') THEN FALSE
        ELSE COALESCE(p_is_legally_registered, is_legally_registered_entity)
      END,
      group_status = CASE
        WHEN p_new_status = 'VERIFIED' THEN 'ACTIVE'
        WHEN p_new_status = 'SUSPENDED' THEN 'SUSPENDED'
        ELSE group_status
      END,
      updated_at = clock_timestamp()
  WHERE id = p_group_id
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_admin_review_fpo_registration(UUID, VARCHAR, VARCHAR, BOOLEAN, TEXT, DATE, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_admin_review_fpo_registration(UUID, VARCHAR, VARCHAR, BOOLEAN, TEXT, DATE, UUID) TO argon_app_user;

-- 17C. List all FPO registrations for System Admin review
CREATE OR REPLACE FUNCTION public.app_gc16_admin_list_fpos(
  p_status VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  FROM (
    SELECT to_jsonb(g) AS row_data
    FROM public.farmer_group_profiles g
    WHERE (p_status IS NULL OR p_status = 'ALL' OR g.platform_verification_status = p_status)
    ORDER BY g.updated_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 300)
  ) sub;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_admin_list_fpos(VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_admin_list_fpos(VARCHAR, INTEGER) TO argon_app_user;

-- 17D. Atomic Concurrency-Safe Produce Aggregation (locks produce_lot FOR UPDATE, checks consent & prevents duplicate/over-aggregation)
CREATE OR REPLACE FUNCTION public.app_gc16_aggregate_produce_atomic(
  p_aggregation_id UUID,
  p_receipt_number VARCHAR,
  p_public_display_id VARCHAR,
  p_client_aggregation_id VARCHAR,
  p_farmer_group_id UUID,
  p_group_owner_tenant_id UUID,
  p_member_tenant_id UUID,
  p_member_user_id UUID,
  p_member_display_name VARCHAR,
  p_collection_centre_id UUID,
  p_collection_schedule_id UUID,
  p_produce_lot_id UUID,
  p_aggregation_batch_code VARCHAR,
  p_season_label VARCHAR,
  p_ownership_model VARCHAR,
  p_gross_qty NUMERIC,
  p_accepted_qty NUMERIC,
  p_rejected_qty NUMERIC,
  p_downgraded_qty NUMERIC,
  p_accepted_base_milli BIGINT,
  p_quality_grade VARCHAR,
  p_moisture_pct NUMERIC,
  p_quality_params_json JSONB,
  p_rejection_reason TEXT,
  p_storage_location_label VARCHAR,
  p_storage_conditions_note TEXT,
  p_weighment_slip_ref VARCHAR,
  p_evidence_doc_ids_json JSONB,
  p_recorded_by_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.fpo_produce_aggregations;
  v_lot public.produce_lots;
  v_assoc public.fpo_member_asset_associations;
  v_already_aggregated_milli BIGINT := 0;
  v_already_listed_individually_milli BIGINT := 0;
  v_lot_milli_kg BIGINT := 0;
  v_available_milli BIGINT := 0;
  v_verified_cert_num VARCHAR := NULL;
  v_verified_organic BOOLEAN := FALSE;
  v_inserted public.fpo_produce_aggregations;
BEGIN
  -- 1. Idempotency check
  SELECT * INTO v_existing
  FROM public.fpo_produce_aggregations
  WHERE farmer_group_id = p_farmer_group_id
    AND client_aggregation_id = p_client_aggregation_id
  LIMIT 1;
  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'idempotentReplay', true, 'aggregation', to_jsonb(v_existing));
  END IF;

  -- 2. Lock source produce lot row FOR UPDATE to serialize concurrent aggregation attempts
  SELECT * INTO v_lot
  FROM public.produce_lots
  WHERE id = p_produce_lot_id
    AND tenant_id = p_member_tenant_id
  FOR UPDATE;

  IF v_lot.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_PRODUCE_LOT_NOT_FOUND');
  END IF;

  -- 3. Verify active member consent & aggregation authority covering this lot, harvest, crop cycle, plot, or farm
  SELECT * INTO v_assoc
  FROM public.fpo_member_asset_associations a
  WHERE a.farmer_group_id = p_farmer_group_id
    AND a.member_tenant_id = p_member_tenant_id
    AND a.association_status = 'ACTIVE'
    AND a.member_explicit_consent_granted = TRUE
    AND a.aggregation_authorized = TRUE
    AND (a.consent_valid_until IS NULL OR a.consent_valid_until >= CURRENT_DATE)
    AND (
      (a.asset_type = 'PRODUCE_LOT' AND a.asset_id = v_lot.id)
      OR (a.asset_type = 'HARVEST_RECORD' AND a.asset_id = v_lot.harvest_id)
      OR (a.asset_type = 'CROP_CYCLE' AND a.asset_id = v_lot.crop_cycle_id)
      OR (a.asset_type = 'PLOT' AND a.asset_id = v_lot.plot_id)
      OR (a.asset_type = 'LAND_PARCEL' AND a.asset_id = v_lot.land_parcel_id)
      OR (a.asset_type = 'FARM' AND a.asset_id = v_lot.farm_id)
    )
  ORDER BY CASE a.asset_type
    WHEN 'PRODUCE_LOT' THEN 1
    WHEN 'HARVEST_RECORD' THEN 2
    WHEN 'CROP_CYCLE' THEN 3
    WHEN 'PLOT' THEN 4
    WHEN 'LAND_PARCEL' THEN 5
    ELSE 6
  END ASC
  LIMIT 1;

  IF v_assoc.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_AGGREGATION_CONSENT_REQUIRED');
  END IF;

  -- 4. Reconcile already aggregated quantity + any active individual marketplace listing quantity on this lot
  -- Note: GC-05 produce_lots & GC-07 listings store WEIGHT_MASS normalized_base_milli in milligrams (1 KG = 1,000,000),
  -- whereas GC-16 fpo_produce_aggregations stores accepted_base_milli in grams / milli-kg (1 KG = 1,000).
  v_lot_milli_kg := CASE
    WHEN v_lot.unit_dimension = 'WEIGHT_MASS' THEN (v_lot.normalized_base_milli / 1000)
    ELSE v_lot.normalized_base_milli
  END;

  SELECT COALESCE(SUM(accepted_base_milli), 0)::BIGINT INTO v_already_aggregated_milli
  FROM public.fpo_produce_aggregations
  WHERE produce_lot_id = v_lot.id
    AND aggregation_status NOT IN ('REJECTED', 'RETURNED_TO_MEMBER');

  SELECT COALESCE(SUM(
    CASE WHEN unit_dimension = 'WEIGHT_MASS' THEN (normalized_base_milli / 1000) ELSE normalized_base_milli END
  ), 0)::BIGINT INTO v_already_listed_individually_milli
  FROM public.marketplace_produce_listings
  WHERE produce_lot_id = v_lot.id
    AND farmer_group_id IS NULL
    AND deleted_at IS NULL
    AND listing_status IN ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'PAUSED', 'SOLD_OUT');

  v_available_milli := GREATEST(0, v_lot_milli_kg - v_already_aggregated_milli - v_already_listed_individually_milli);

  IF p_accepted_base_milli > v_available_milli THEN
    RETURN jsonb_build_object(
      'ok', false,
      'errorCode', 'ERR_DUPLICATE_OR_EXCESS_AGGREGATION',
      'lotTotalBaseMilli', v_lot_milli_kg,
      'alreadyAggregatedBaseMilli', v_already_aggregated_milli,
      'alreadyListedBaseMilli', v_already_listed_individually_milli,
      'availableBaseMilli', v_available_milli,
      'requestedBaseMilli', p_accepted_base_milli
    );
  END IF;

  -- 5. Verify farm/plot/crop organic certification scope strictly (never assume group application = certified!)
  SELECT ca.certificate_number INTO v_verified_cert_num
  FROM public.certification_applications ca
  INNER JOIN public.certification_farm_coverage fc
    ON fc.certification_application_id = ca.id
  WHERE ca.tenant_id = p_member_tenant_id
    AND ca.application_status = 'CERTIFIED'
    AND ca.certificate_number IS NOT NULL
    AND (ca.certificate_valid_until IS NULL OR ca.certificate_valid_until >= CURRENT_DATE)
    AND fc.farm_id = v_lot.farm_id
    AND (fc.plot_id IS NULL OR fc.plot_id = v_lot.plot_id)
  ORDER BY ca.certificate_valid_until DESC NULLS LAST
  LIMIT 1;

  IF v_verified_cert_num IS NOT NULL THEN
    v_verified_organic := TRUE;
  END IF;

  INSERT INTO public.fpo_produce_aggregations (
    id, receipt_number, public_display_id, client_aggregation_id,
    farmer_group_id, group_owner_tenant_id, member_tenant_id, member_user_id, member_display_name,
    collection_centre_id, collection_schedule_id,
    farm_id, land_parcel_id, plot_id, crop_cycle_id, harvest_id, produce_lot_id,
    aggregation_batch_code, crop_name, variety_name, season_label,
    ownership_model, marketing_authority_verified, asset_association_id,
    unit, unit_dimension,
    gross_delivered_quantity, accepted_quantity, rejected_quantity, downgraded_quantity,
    accepted_base_milli, allocated_for_sale_base_milli, sold_base_milli, adjusted_base_milli, available_inventory_base_milli,
    quality_grade, moisture_pct, quality_parameters_json, rejection_or_downgrade_reason,
    storage_location_label, storage_conditions_note, weighment_slip_reference, evidence_document_ids_json,
    verified_organic_eligible, verified_certificate_number,
    aggregation_status, weighment_recorded_by_user_id
  ) VALUES (
    p_aggregation_id, p_receipt_number, p_public_display_id, p_client_aggregation_id,
    p_farmer_group_id, p_group_owner_tenant_id, p_member_tenant_id, p_member_user_id, p_member_display_name,
    p_collection_centre_id, p_collection_schedule_id,
    v_lot.farm_id, v_lot.land_parcel_id, v_lot.plot_id, v_lot.crop_cycle_id, v_lot.harvest_id, v_lot.id,
    p_aggregation_batch_code, v_lot.crop_name, v_lot.variety_seed_name, p_season_label,
    p_ownership_model, v_assoc.marketing_selling_authorized, v_assoc.id,
    v_lot.unit, v_lot.unit_dimension,
    p_gross_qty, p_accepted_qty, p_rejected_qty, p_downgraded_qty,
    p_accepted_base_milli, 0, 0, 0, p_accepted_base_milli,
    p_quality_grade, p_moisture_pct, COALESCE(p_quality_params_json, '{}'::jsonb), p_rejection_reason,
    p_storage_location_label, p_storage_conditions_note, p_weighment_slip_ref, COALESCE(p_evidence_doc_ids_json, '[]'::jsonb),
    v_verified_organic, v_verified_cert_num,
    CASE WHEN p_accepted_base_milli = 0 THEN 'REJECTED' ELSE 'ACCEPTED' END,
    p_recorded_by_user_id
  )
  RETURNING * INTO v_inserted;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotentReplay', false,
    'aggregation', to_jsonb(v_inserted),
    'remainingLotBaseMilli', (v_available_milli - p_accepted_base_milli)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_aggregate_produce_atomic(
  UUID, VARCHAR, VARCHAR, VARCHAR, UUID, UUID, UUID, UUID, VARCHAR, UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR,
  NUMERIC, NUMERIC, NUMERIC, NUMERIC, BIGINT, VARCHAR, NUMERIC, JSONB, TEXT, VARCHAR, TEXT, VARCHAR, JSONB, UUID
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_aggregate_produce_atomic(
  UUID, VARCHAR, VARCHAR, VARCHAR, UUID, UUID, UUID, UUID, VARCHAR, UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR,
  NUMERIC, NUMERIC, NUMERIC, NUMERIC, BIGINT, VARCHAR, NUMERIC, JSONB, TEXT, VARCHAR, TEXT, VARCHAR, JSONB, UUID
) TO argon_app_user;

-- 17E. Atomic Concurrency-Safe Allocation of Aggregated Produce to Collective Listing (prevents double selling!)
CREATE OR REPLACE FUNCTION public.app_gc16_reserve_aggregation_for_listing(
  p_farmer_group_id UUID,
  p_aggregation_id UUID,
  p_requested_base_milli BIGINT,
  p_expected_ownership_model VARCHAR
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_agg public.fpo_produce_aggregations;
  v_assoc_ok BOOLEAN := FALSE;
BEGIN
  IF p_requested_base_milli IS NULL OR p_requested_base_milli <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_INVALID_QUANTITY');
  END IF;

  SELECT * INTO v_agg
  FROM public.fpo_produce_aggregations
  WHERE id = p_aggregation_id
    AND farmer_group_id = p_farmer_group_id
  FOR UPDATE;

  IF v_agg.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_AGGREGATION_NOT_FOUND');
  END IF;

  -- Never merge ownership models inside one collective listing
  IF p_expected_ownership_model = 'FPO_OWNED' AND v_agg.ownership_model <> 'FPO_OWNED' THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_OWNERSHIP_MODEL_MISMATCH');
  END IF;
  IF p_expected_ownership_model = 'MEMBER_OWNED_AUTHORIZED_MARKETING' AND v_agg.ownership_model <> 'MEMBER_OWNED_FPO_CUSTODY' THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_OWNERSHIP_MODEL_MISMATCH');
  END IF;

  -- For member-owned produce, verify live, non-withdrawn marketing/selling consent
  IF v_agg.ownership_model = 'MEMBER_OWNED_FPO_CUSTODY' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.fpo_member_asset_associations a
      WHERE a.farmer_group_id = p_farmer_group_id
        AND a.member_tenant_id = v_agg.member_tenant_id
        AND a.association_status = 'ACTIVE'
        AND a.member_explicit_consent_granted = TRUE
        AND a.marketing_selling_authorized = TRUE
        AND (a.consent_valid_until IS NULL OR a.consent_valid_until >= CURRENT_DATE)
        AND (
          (a.asset_type = 'PRODUCE_LOT' AND a.asset_id = v_agg.produce_lot_id)
          OR (a.asset_type = 'HARVEST_RECORD' AND a.asset_id = v_agg.harvest_id)
          OR (a.asset_type = 'CROP_CYCLE' AND a.asset_id = v_agg.crop_cycle_id)
          OR (a.asset_type = 'PLOT' AND a.asset_id = v_agg.plot_id)
          OR (a.asset_type = 'LAND_PARCEL' AND a.asset_id = v_agg.land_parcel_id)
          OR (a.asset_type = 'FARM' AND a.asset_id = v_agg.farm_id)
        )
    ) INTO v_assoc_ok;

    IF NOT v_assoc_ok THEN
      RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_MARKETING_AUTHORITY_NOT_CONSENTED');
    END IF;
  END IF;

  IF v_agg.available_inventory_base_milli < p_requested_base_milli THEN
    RETURN jsonb_build_object(
      'ok', false,
      'errorCode', 'ERR_INSUFFICIENT_AGGREGATED_STOCK',
      'availableBaseMilli', v_agg.available_inventory_base_milli,
      'requestedBaseMilli', p_requested_base_milli
    );
  END IF;

  UPDATE public.fpo_produce_aggregations
  SET allocated_for_sale_base_milli = allocated_for_sale_base_milli + p_requested_base_milli,
      available_inventory_base_milli = available_inventory_base_milli - p_requested_base_milli,
      aggregation_status = CASE
        WHEN (available_inventory_base_milli - p_requested_base_milli) = 0 THEN 'PARTIALLY_ALLOCATED'
        ELSE 'PARTIALLY_ALLOCATED'
      END,
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_aggregation_id
    AND available_inventory_base_milli >= p_requested_base_milli
  RETURNING * INTO v_agg;

  RETURN jsonb_build_object('ok', true, 'aggregation', to_jsonb(v_agg));
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_reserve_aggregation_for_listing(UUID, UUID, BIGINT, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_reserve_aggregation_for_listing(UUID, UUID, BIGINT, VARCHAR) TO argon_app_user;

-- 17E2. Publish Collective Listing into GC-07 marketplace_produce_listings (preserves all GC-07 composite FKs & GC-08/09/10/11 compatibility)
CREATE OR REPLACE FUNCTION public.app_gc16_publish_collective_listing(
  p_listing_id UUID,
  p_farmer_group_id UUID,
  p_primary_aggregation_id UUID,
  p_listing_code VARCHAR,
  p_public_display_id VARCHAR,
  p_client_listing_id VARCHAR,
  p_collective_ownership_model VARCHAR,
  p_aggregation_batch_code VARCHAR,
  p_quality_grade VARCHAR,
  p_display_title VARCHAR,
  p_description TEXT,
  p_available_qty NUMERIC,
  p_normalized_base_milli BIGINT,
  p_min_order_qty NUMERIC,
  p_min_order_base_milli BIGINT,
  p_expected_price_inr NUMERIC,
  p_price_unit VARCHAR,
  p_normalized_price_per_kg NUMERIC,
  p_pricing_mode VARCHAR,
  p_available_from DATE,
  p_available_until DATE,
  p_pickup_state VARCHAR,
  p_pickup_district VARCHAR,
  p_pickup_taluka VARCHAR,
  p_pickup_village VARCHAR,
  p_pickup_location_label VARCHAR,
  p_delivery_option VARCHAR,
  p_organic_claim_label VARCHAR,
  p_verified_cert_number VARCHAR
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_agg public.fpo_produce_aggregations;
  v_lot public.produce_lots;
  v_inserted public.marketplace_produce_listings;
BEGIN
  SELECT * INTO v_agg
  FROM public.fpo_produce_aggregations
  WHERE id = p_primary_aggregation_id
    AND farmer_group_id = p_farmer_group_id;

  IF v_agg.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_AGGREGATION_NOT_FOUND');
  END IF;

  SELECT * INTO v_lot
  FROM public.produce_lots
  WHERE id = v_agg.produce_lot_id
    AND tenant_id = v_agg.member_tenant_id;

  IF v_lot.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_PRODUCE_LOT_NOT_FOUND');
  END IF;

  INSERT INTO public.marketplace_produce_listings (
    id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id, harvest_id, produce_lot_id,
    listing_code, public_display_id, client_listing_id,
    crop_name, variety_seed_name, harvest_date,
    quality_grade, quality_declaration_type,
    display_title, description, listing_locale,
    available_quantity, unit, unit_dimension, normalized_base_milli, reserved_base_milli,
    minimum_order_quantity, minimum_order_unit, minimum_order_normalized_base_milli,
    expected_price_inr, price_unit, normalized_price_per_kg_inr, pricing_mode,
    available_from_date, available_until_date,
    pickup_state_name, pickup_district_name, pickup_taluka_name, pickup_village_name, pickup_location_label,
    delivery_option, contact_preference,
    listing_status, published_at,
    organic_claim_label, verified_certificate_number,
    farmer_group_id, collective_ownership_model, aggregation_batch_code,
    created_by_user_id
  ) VALUES (
    p_listing_id, v_agg.member_tenant_id, v_agg.farm_id, v_agg.land_parcel_id, v_agg.plot_id,
    v_agg.crop_cycle_id, v_agg.harvest_id, v_agg.produce_lot_id,
    p_listing_code, p_public_display_id, p_client_listing_id,
    v_agg.crop_name, v_agg.variety_name, v_lot.harvest_date,
    p_quality_grade,
    CASE WHEN p_organic_claim_label IN ('PGS_CERTIFIED', 'NPOP_CERTIFIED') THEN 'VERIFIED_CERTIFIED' ELSE 'FARMER_SELF_DECLARED' END,
    p_display_title, p_description, 'en',
    p_available_qty, 'KG', 'WEIGHT_MASS', (p_normalized_base_milli * 1000), 0,
    p_min_order_qty,
    CASE WHEN p_min_order_qty IS NOT NULL THEN 'KG' ELSE NULL END,
    CASE WHEN p_min_order_base_milli IS NOT NULL THEN (p_min_order_base_milli * 1000) ELSE NULL END,
    p_expected_price_inr, p_price_unit, p_normalized_price_per_kg, p_pricing_mode,
    p_available_from, p_available_until,
    p_pickup_state, p_pickup_district, p_pickup_taluka, p_pickup_village, p_pickup_location_label,
    p_delivery_option, 'PLATFORM_INQUIRY_ONLY',
    'PUBLISHED', clock_timestamp(),
    p_organic_claim_label, p_verified_cert_number,
    p_farmer_group_id, p_collective_ownership_model, p_aggregation_batch_code,
    v_agg.member_user_id
  )
  RETURNING * INTO v_inserted;

  RETURN jsonb_build_object('ok', true, 'listing', to_jsonb(v_inserted));
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_publish_collective_listing(
  UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, TEXT,
  NUMERIC, BIGINT, NUMERIC, BIGINT, NUMERIC, VARCHAR, NUMERIC, VARCHAR, DATE, DATE,
  VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_publish_collective_listing(
  UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, TEXT,
  NUMERIC, BIGINT, NUMERIC, BIGINT, NUMERIC, VARCHAR, NUMERIC, VARCHAR, DATE, DATE,
  VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR
) TO argon_app_user;

-- 17E3. Read FPO Collective Listings & Linked GC-09/GC-10/GC-11 Buyer Orders
CREATE OR REPLACE FUNCTION public.app_gc16_get_group_collective_listings_and_orders(
  p_farmer_group_id UUID
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'listings', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'listing', to_jsonb(l),
        'allocations', COALESCE((
          SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at ASC)
          FROM public.fpo_collective_listing_allocations a
          WHERE a.listing_id = l.id
        ), '[]'::jsonb)
      ) ORDER BY l.created_at DESC)
      FROM public.marketplace_produce_listings l
      WHERE l.farmer_group_id = p_farmer_group_id
        AND l.deleted_at IS NULL
    ), '[]'::jsonb),
    'orders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id,
        'orderReference', o.order_reference,
        'publicDisplayId', o.public_display_id,
        'listingId', o.listing_id,
        'buyerDisplayName', o.buyer_display_name,
        'cropName', o.crop_name,
        'orderedQuantity', o.quantity,
        'unit', o.unit,
        'totalAmountInr', o.total_order_value_inr,
        'orderStatus', o.order_status,
        'paymentStatus', COALESCE((
          SELECT pt.transaction_status FROM public.marketplace_payment_transactions pt
          WHERE pt.order_id = o.id
          ORDER BY pt.created_at DESC LIMIT 1
        ), 'PAYMENT_PENDING'),
        'settlementStatus', COALESCE((
          SELECT p.payable_status FROM public.marketplace_farmer_payables p
          WHERE p.order_id = o.id
          ORDER BY p.created_at DESC LIMIT 1
        ), 'NOT_CREATED'),
        'collectiveOwnershipModel', COALESCE(o.collective_ownership_model, l.collective_ownership_model),
        'linkedPayableId', (
          SELECT p.id FROM public.marketplace_farmer_payables p
          WHERE p.order_id = o.id
          ORDER BY p.created_at DESC LIMIT 1
        ),
        'shipmentStatus', (
          SELECT s.shipment_status FROM public.marketplace_shipments s
          WHERE s.order_id = o.id
          ORDER BY s.created_at DESC LIMIT 1
        ),
        'createdAt', o.created_at
      ) ORDER BY o.created_at DESC)
      FROM public.marketplace_orders o
      LEFT JOIN public.marketplace_produce_listings l ON l.id = o.listing_id
      WHERE o.marketplace_domain = 'PRODUCE'
        AND (o.farmer_group_id = p_farmer_group_id OR l.farmer_group_id = p_farmer_group_id)
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.app_gc16_get_group_collective_listings_and_orders(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_get_group_collective_listings_and_orders(UUID) TO argon_app_user;

-- 17E4. Verify Order & Optional Linked GC-10 Payable/Settlement for Member Financial Allocation
CREATE OR REPLACE FUNCTION public.app_gc16_verify_order_and_payable_for_allocation(
  p_farmer_group_id UUID,
  p_order_id UUID
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'orderId', o.id,
    'orderReference', o.order_reference,
    'orderStatus', o.order_status,
    'totalAmountInr', o.total_order_value_inr,
    'linkedPayableId', (
      SELECT p.id FROM public.marketplace_farmer_payables p
      WHERE p.order_id = o.id
      ORDER BY p.created_at DESC LIMIT 1
    ),
    'linkedSettlementBatchId', (
      SELECT si.settlement_batch_id FROM public.marketplace_settlement_items si
      INNER JOIN public.marketplace_farmer_payables p ON p.id = si.farmer_payable_id
      WHERE p.order_id = o.id
      ORDER BY si.created_at DESC LIMIT 1
    )
  )
  FROM public.marketplace_orders o
  LEFT JOIN public.marketplace_produce_listings l ON l.id = o.listing_id
  WHERE o.id = p_order_id
    AND (o.farmer_group_id = p_farmer_group_id OR l.farmer_group_id = p_farmer_group_id)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_verify_order_and_payable_for_allocation(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_verify_order_and_payable_for_allocation(UUID, UUID) TO argon_app_user;

-- 17E5. Verify GC-15 Collective Bulk RFQ Belongs to This FPO (across authorized FPO manager tenants)
CREATE OR REPLACE FUNCTION public.app_gc16_verify_bulk_rfq_for_group(
  p_farmer_group_id UUID,
  p_bulk_rfq_id UUID
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', r.id,
    'productId', r.product_id,
    'farmerGroupId', r.farmer_group_id,
    'buyerTenantId', r.buyer_tenant_id
  )
  FROM public.agri_input_bulk_rfqs r
  WHERE r.id = p_bulk_rfq_id
    AND r.farmer_group_id = p_farmer_group_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc16_verify_bulk_rfq_for_group(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_verify_bulk_rfq_for_group(UUID, UUID) TO argon_app_user;

-- 17F. Consent-Gated Live FPO Operations Dashboard Metrics (100% real database records, zero fabricated metrics)
CREATE OR REPLACE FUNCTION public.app_gc16_get_dashboard_metrics(
  p_farmer_group_id UUID,
  p_village VARCHAR DEFAULT NULL,
  p_block VARCHAR DEFAULT NULL,
  p_district VARCHAR DEFAULT NULL,
  p_crop VARCHAR DEFAULT NULL,
  p_season VARCHAR DEFAULT NULL,
  p_member_tenant_id UUID DEFAULT NULL,
  p_farm_id UUID DEFAULT NULL,
  p_status VARCHAR DEFAULT NULL
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH group_members AS (
    SELECT m.*
    FROM public.farmer_group_memberships m
    WHERE m.farmer_group_id = p_farmer_group_id
      AND (p_member_tenant_id IS NULL OR m.member_tenant_id = p_member_tenant_id)
  ),
  active_farm_assocs AS (
    SELECT DISTINCT a.member_tenant_id, COALESCE(a.farm_id, a.asset_id) AS farm_id
    FROM public.fpo_member_asset_associations a
    WHERE a.farmer_group_id = p_farmer_group_id
      AND a.association_status = 'ACTIVE'
      AND a.member_explicit_consent_granted = TRUE
      AND (a.consent_valid_until IS NULL OR a.consent_valid_until >= CURRENT_DATE)
      AND (a.asset_type = 'FARM' OR a.farm_id IS NOT NULL)
      AND (p_member_tenant_id IS NULL OR a.member_tenant_id = p_member_tenant_id)
      AND (p_farm_id IS NULL OR COALESCE(a.farm_id, a.asset_id) = p_farm_id)
  ),
  filtered_farms AS (
    SELECT f.*
    FROM public.farms f
    INNER JOIN active_farm_assocs afa ON afa.farm_id = f.id AND afa.member_tenant_id = f.tenant_id
    WHERE f.archived_at IS NULL
      AND (p_district IS NULL OR p_district = '' OR f.district_name ILIKE '%' || p_district || '%')
      AND (p_block IS NULL OR p_block = '' OR f.taluka_name ILIKE '%' || p_block || '%')
      AND (p_village IS NULL OR p_village = '' OR f.village_name ILIKE '%' || p_village || '%')
  ),
  filtered_plots AS (
    SELECT pl.*
    FROM public.plots pl
    INNER JOIN filtered_farms ff ON ff.id = pl.farm_id AND ff.tenant_id = pl.tenant_id
    WHERE pl.archived_at IS NULL
  ),
  filtered_cycles AS (
    SELECT cc.*
    FROM public.crop_cycles cc
    INNER JOIN filtered_farms ff ON ff.id = cc.farm_id AND ff.tenant_id = cc.tenant_id
    WHERE (p_crop IS NULL OR p_crop = '' OR cc.crop_name ILIKE '%' || p_crop || '%')
      AND (p_season IS NULL OR p_season = '' OR cc.season ILIKE '%' || p_season || '%')
      AND (p_status IS NULL OR p_status = '' OR cc.lifecycle_status = p_status)
  ),
  filtered_harvests AS (
    SELECT h.*
    FROM public.harvest_records h
    INNER JOIN filtered_farms ff ON ff.id = h.farm_id AND ff.tenant_id = h.tenant_id
    WHERE (p_crop IS NULL OR p_crop = '' OR h.crop_name ILIKE '%' || p_crop || '%')
  ),
  filtered_aggs AS (
    SELECT ag.*
    FROM public.fpo_produce_aggregations ag
    WHERE ag.farmer_group_id = p_farmer_group_id
      AND (p_member_tenant_id IS NULL OR ag.member_tenant_id = p_member_tenant_id)
      AND (p_farm_id IS NULL OR ag.farm_id = p_farm_id)
      AND (p_crop IS NULL OR p_crop = '' OR ag.crop_name ILIKE '%' || p_crop || '%')
      AND (p_season IS NULL OR p_season = '' OR COALESCE(ag.season_label, '') ILIKE '%' || p_season || '%')
      AND (p_status IS NULL OR p_status = '' OR ag.aggregation_status = p_status)
  )
  SELECT jsonb_build_object(
    'totalMembers', (SELECT COUNT(*)::INT FROM group_members),
    'activeMembers', (SELECT COUNT(*)::INT FROM group_members WHERE membership_status = 'APPROVED'),
    'pendingMemberships', (SELECT COUNT(*)::INT FROM group_members WHERE membership_status IN ('INVITED', 'REQUESTED')),
    'associatedFarmsCount', (SELECT COUNT(*)::INT FROM filtered_farms),
    'associatedPlotsCount', (SELECT COUNT(*)::INT FROM filtered_plots),
    'totalAssociatedAreaHectares', COALESCE((SELECT ROUND(SUM(declared_area_hectares)::NUMERIC, 3) FROM filtered_plots), 0),
    'activeCropCyclesCount', (SELECT COUNT(*)::INT FROM filtered_cycles WHERE lifecycle_status IN ('PLANNED', 'ACTIVE')),
    'cropWiseArea', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'cropName', sub.crop_name,
        'season', sub.season,
        'cyclesCount', sub.cnt,
        'areaHectares', sub.area_ha
      ))
      FROM (
        SELECT cc.crop_name, cc.season, COUNT(*)::INT AS cnt,
               COALESCE(ROUND(SUM(pl.declared_area_hectares)::NUMERIC, 3), 0) AS area_ha
        FROM filtered_cycles cc
        LEFT JOIN public.plots pl ON pl.id = cc.plot_id
        GROUP BY cc.crop_name, cc.season
        ORDER BY area_ha DESC
      ) sub
    ), '[]'::jsonb),
    'actualHarvestedBaseMilli', COALESCE((
      SELECT SUM(CASE WHEN unit_dimension = 'WEIGHT_MASS' THEN (normalized_base_milli / 1000) ELSE normalized_base_milli END)::BIGINT
      FROM filtered_harvests
    ), 0),
    'aggregatedAcceptedBaseMilli', COALESCE((SELECT SUM(accepted_base_milli)::BIGINT FROM filtered_aggs WHERE aggregation_status <> 'REJECTED'), 0),
    'availableInventoryBaseMilli', COALESCE((SELECT SUM(available_inventory_base_milli)::BIGINT FROM filtered_aggs WHERE aggregation_status <> 'REJECTED'), 0),
    'allocatedOrSoldBaseMilli', COALESCE((SELECT SUM(allocated_for_sale_base_milli + sold_base_milli)::BIGINT FROM filtered_aggs), 0),
    'procurementRfqsCount', (SELECT COUNT(*)::INT FROM public.agri_input_bulk_rfqs r WHERE r.farmer_group_id = p_farmer_group_id),
    'pendingBulkQuotationsCount', (
      SELECT COUNT(*)::INT FROM public.agri_input_bulk_quotations q
      INNER JOIN public.agri_input_bulk_rfqs r ON r.id = q.bulk_rfq_id
      WHERE r.farmer_group_id = p_farmer_group_id
        AND q.quotation_status IN ('SUBMITTED', 'COUNTERED')
    ),
    'collectiveListingsCount', (
      SELECT COUNT(*)::INT FROM public.marketplace_produce_listings l
      WHERE l.farmer_group_id = p_farmer_group_id AND l.deleted_at IS NULL
    ),
    'openBuyerOrdersCount', (
      SELECT COUNT(*)::INT FROM public.marketplace_orders o
      LEFT JOIN public.marketplace_produce_listings l ON l.id = o.listing_id
      WHERE (o.farmer_group_id = p_farmer_group_id OR l.farmer_group_id = p_farmer_group_id)
        AND o.marketplace_domain = 'PRODUCE'
        AND o.order_status NOT IN ('COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED')
    ),
    'dispatchedShipmentsCount', (
      SELECT COUNT(*)::INT FROM public.marketplace_shipments s
      INNER JOIN public.marketplace_orders o ON o.id = s.order_id
      LEFT JOIN public.marketplace_produce_listings l ON l.id = o.listing_id
      WHERE (o.farmer_group_id = p_farmer_group_id OR l.farmer_group_id = p_farmer_group_id)
    ),
    'totalGrossMemberAllocationsPaise', COALESCE((
      SELECT SUM(gross_sale_share_paise)::BIGINT FROM public.fpo_member_financial_allocations fa
      WHERE fa.farmer_group_id = p_farmer_group_id AND fa.approval_status <> 'REJECTED'
    ), 0),
    'totalNetMemberPayablePaise', COALESCE((
      SELECT SUM(net_payable_to_member_paise)::BIGINT FROM public.fpo_member_financial_allocations fa
      WHERE fa.farmer_group_id = p_farmer_group_id AND fa.approval_status <> 'REJECTED'
    ), 0),
    'outstandingMemberPayablePaise', COALESCE((
      SELECT SUM(net_payable_to_member_paise)::BIGINT FROM public.fpo_member_financial_allocations fa
      WHERE fa.farmer_group_id = p_farmer_group_id
        AND fa.approval_status = 'APPROVED'
        AND fa.member_settlement_status NOT IN ('SETTLED')
    ), 0),
    'certificationSummary', jsonb_build_object(
      'groupApplicationsCount', (SELECT COUNT(*)::INT FROM public.certification_applications ca WHERE ca.farmer_group_id = p_farmer_group_id),
      'certifiedMemberFarmsCount', (
        SELECT COUNT(DISTINCT fc.farm_id)::INT
        FROM public.certification_applications ca
        INNER JOIN public.certification_farm_coverage fc ON fc.certification_application_id = ca.id
        INNER JOIN filtered_farms ff ON ff.id = fc.farm_id
        WHERE ca.application_status = 'CERTIFIED'
          AND (ca.certificate_valid_until IS NULL OR ca.certificate_valid_until >= CURRENT_DATE)
      ),
      'inConversionMemberFarmsCount', (
        SELECT COUNT(DISTINCT ocp.farm_id)::INT
        FROM public.organic_certification_profiles ocp
        INNER JOIN filtered_farms ff ON ff.id = ocp.farm_id
        WHERE ocp.selected_pathway IN ('PGS_INDIA', 'NPOP')
      )
    ),
    'pendingGovernanceApprovalsCount', (
      SELECT COUNT(*)::INT FROM public.fpo_governance_approvals ga
      WHERE ga.farmer_group_id = p_farmer_group_id AND ga.approval_status = 'PENDING'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.app_gc16_get_dashboard_metrics(UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, UUID, UUID, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_get_dashboard_metrics(UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, UUID, UUID, VARCHAR) TO argon_app_user;

-- 17G. Consent-Gated Member Organic Certification Overview for FPO Coordination (per-farm scope, never assumes whole group certified)
CREATE OR REPLACE FUNCTION public.app_gc16_get_group_certification_coordination(
  p_farmer_group_id UUID
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'disclaimer', 'An FPO is not a certification authority. Group certification applications never certify individual farms unless explicitly covered by a valid, authority-issued certificate.',
    'groupApplications', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ca.id,
        'applicationReference', ca.application_reference,
        'scheme', ca.certification_scheme,
        'applicationStatus', ca.application_status,
        'certificateNumber', ca.certificate_number,
        'certificateValidUntil', ca.certificate_valid_until,
        'updatedAt', ca.updated_at
      ) ORDER BY ca.updated_at DESC)
      FROM public.certification_applications ca
      WHERE ca.farmer_group_id = p_farmer_group_id
    ), '[]'::jsonb),
    'memberFarmCoverage', COALESCE((
      SELECT jsonb_agg(row_data)
      FROM (
        SELECT jsonb_build_object(
          'memberTenantId', a.member_tenant_id,
          'farmId', f.id,
          'farmName', f.display_alias,
          'village', f.village_name,
          'district', f.district_name,
          'selectedPathway', COALESCE(ocp.selected_pathway, 'UNDECIDED'),
          'conversionStartDate', ocp.conversion_start_date,
          'organicInputsLoggedCount', (
            SELECT COUNT(*)::INT FROM public.organic_input_applications oia WHERE oia.farm_id = f.id
          ),
          'isExplicitlyCertified', EXISTS (
            SELECT 1 FROM public.certification_applications ca2
            INNER JOIN public.certification_farm_coverage fc2 ON fc2.certification_application_id = ca2.id
            WHERE fc2.farm_id = f.id
              AND ca2.application_status = 'CERTIFIED'
              AND ca2.certificate_number IS NOT NULL
              AND (ca2.certificate_valid_until IS NULL OR ca2.certificate_valid_until >= CURRENT_DATE)
          ),
          'certificateNumber', (
            SELECT ca3.certificate_number
            FROM public.certification_applications ca3
            INNER JOIN public.certification_farm_coverage fc3 ON fc3.certification_application_id = ca3.id
            WHERE fc3.farm_id = f.id
              AND ca3.application_status = 'CERTIFIED'
            ORDER BY ca3.certificate_valid_until DESC NULLS LAST
            LIMIT 1
          ),
          'certificateValidUntil', (
            SELECT ca4.certificate_valid_until
            FROM public.certification_applications ca4
            INNER JOIN public.certification_farm_coverage fc4 ON fc4.certification_application_id = ca4.id
            WHERE fc4.farm_id = f.id
              AND ca4.application_status = 'CERTIFIED'
            ORDER BY ca4.certificate_valid_until DESC NULLS LAST
            LIMIT 1
          )
        ) AS row_data
        FROM public.fpo_member_asset_associations a
        INNER JOIN public.farms f ON f.id = COALESCE(a.farm_id, a.asset_id) AND f.tenant_id = a.member_tenant_id
        LEFT JOIN public.organic_certification_profiles ocp ON ocp.farm_id = f.id
        WHERE a.farmer_group_id = p_farmer_group_id
          AND a.association_status = 'ACTIVE'
          AND a.member_explicit_consent_granted = TRUE
          AND (a.asset_type IN ('FARM', 'ORGANIC_CERTIFICATION_PROFILE'))
      ) sub
    ), '[]'::jsonb),
    'inspections', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ci.id,
        'inspectionType', ci.inspection_type,
        'scheduledDate', ci.scheduled_date,
        'inspectorName', ci.inspector_name,
        'inspectionStatus', ci.inspection_status,
        'nonConformitiesCount', ci.non_conformities_count
      ) ORDER BY ci.scheduled_date DESC)
      FROM public.certification_inspections ci
      WHERE ci.farmer_group_id = p_farmer_group_id
    ), '[]'::jsonb),
    'openCorrectiveActionsCount', (
      SELECT COUNT(*)::INT
      FROM public.certification_corrective_actions cca
      INNER JOIN public.certification_applications ca5 ON ca5.id = cca.certification_application_id
      WHERE ca5.farmer_group_id = p_farmer_group_id
        AND cca.action_status IN ('OPEN', 'EVIDENCE_SUBMITTED', 'OVERDUE')
    )
  );
$$;

REVOKE ALL ON FUNCTION public.app_gc16_get_group_certification_coordination(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc16_get_group_certification_coordination(UUID) TO argon_app_user;

-- 18. EXTEND MIGRATOR SNAPSHOT EXPORT & RECONCILIATION WHITELISTS WITH ALL 11 GC-16 TABLES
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
    'agri_input_compliance_rules'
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
