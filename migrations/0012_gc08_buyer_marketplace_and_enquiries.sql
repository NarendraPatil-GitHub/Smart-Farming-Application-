-- ============================================================================
-- Migration: 0012_gc08_buyer_marketplace_and_enquiries.sql
-- Work Unit: GC-08 (KrishiSetu Buyer Registration, Marketplace Discovery & Enquiry Foundation)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend role CHECK constraints on `public.user_accounts` and
--      `public.tenant_memberships` to include `BUYER` (never added to
--      `farm_management_assignments`, preserving strict separation from farm ops).
--   2. Create `public.buyer_profiles`, `public.buyer_saved_listings`,
--      `public.marketplace_enquiries`, `public.marketplace_enquiry_responses`,
--      and `public.in_app_notifications` with strict Row-Level Security.
--   3. Create controlled `SECURITY DEFINER` discovery, listing detail, media
--      lookup, saved-status, enquiry resolution, counterparty consent lookup,
--      and cross-party in-app notification functions.
--   4. Extend `app_migrator_export_table_rows` and `app_migrator_reconcile_table_row`
--      so durable backups & restoration include all GC-08 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND ROLE CHECK CONSTRAINTS TO SUPPORT BUYER WORKSPACES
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
  CHECK (primary_role IN ('LAND_OWNER', 'FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER', 'BUYER'));

ALTER TABLE public.tenant_memberships
  ADD CONSTRAINT chk_tenant_memberships_role
  CHECK (membership_role IN ('LAND_OWNER', 'FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER', 'BUYER'));

-- 2. BUYER PROFILES (Separate from Farmer Identity & Farm Operational Permissions)
CREATE TABLE IF NOT EXISTS public.buyer_profiles (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  identity_id UUID NOT NULL REFERENCES public.user_identities(id) ON DELETE RESTRICT,
  profile_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  phone_e164 VARCHAR(16) NOT NULL
    CHECK (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  email VARCHAR(160) NULL,
  buyer_type VARCHAR(32) NOT NULL DEFAULT 'INDIVIDUAL'
    CHECK (buyer_type IN (
      'INDIVIDUAL', 'RETAILER', 'WHOLESALER', 'FOOD_PROCESSOR',
      'EXPORTER', 'RESTAURANT_HOTEL', 'INSTITUTIONAL_BUYER', 'OTHER'
    )),
  business_name VARCHAR(180) NULL,
  gstin_or_reg_number VARCHAR(64) NULL,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('UNVERIFIED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED')),
  verification_notes TEXT NULL,
  verified_at TIMESTAMPTZ NULL,
  state_code VARCHAR(8) NULL,
  state_name VARCHAR(120) NOT NULL,
  district_name VARCHAR(120) NOT NULL,
  taluka_or_city VARCHAR(120) NOT NULL,
  preferred_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (preferred_locale IN ('en', 'hi', 'mr')),
  preferred_produce_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_sourcing_regions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  profile_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (profile_status IN ('ACTIVE', 'DEACTIVATED', 'SUSPENDED')),
  deactivated_at TIMESTAMPTZ NULL,
  deactivation_reason TEXT NULL,
  moderation_flag VARCHAR(32) NULL,
  moderated_by_user_id UUID NULL,
  moderated_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_buyer_profiles_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_buyer_profiles_tenant_code UNIQUE (tenant_id, profile_code),
  CONSTRAINT fk_buyer_profiles_user FOREIGN KEY (tenant_id, user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_buyer_profiles_tenant_status
  ON public.buyer_profiles (tenant_id, profile_status, is_default DESC, created_at ASC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_buyer_profiles_identity
  ON public.buyer_profiles (identity_id, profile_status)
  WHERE deleted_at IS NULL;

-- 3. BUYER SAVED LISTINGS (FAVOURITES)
CREATE TABLE IF NOT EXISTS public.buyer_saved_listings (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  listing_id UUID NOT NULL,
  listing_public_display_id VARCHAR(64) NOT NULL,
  saved_snapshot_title VARCHAR(180) NOT NULL,
  saved_snapshot_crop VARCHAR(120) NOT NULL,
  notes VARCHAR(255) NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_buyer_saved_listings_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_buyer_saved_listings_profile FOREIGN KEY (tenant_id, buyer_profile_id)
    REFERENCES public.buyer_profiles(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_buyer_saved_listings_user FOREIGN KEY (tenant_id, buyer_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_buyer_saved_listings_active
  ON public.buyer_saved_listings (tenant_id, buyer_profile_id, listing_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_buyer_saved_listings_profile_created
  ON public.buyer_saved_listings (tenant_id, buyer_profile_id, created_at DESC)
  WHERE deleted_at IS NULL;

-- 4. MARKETPLACE ENQUIRIES (Cross-Tenant Buyer <-> Farmer Enquiry Foundation)
CREATE TABLE IF NOT EXISTS public.marketplace_enquiries (
  id UUID PRIMARY KEY,
  enquiry_code VARCHAR(32) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_enquiry_id VARCHAR(96) NOT NULL,
  listing_id UUID NOT NULL,
  listing_public_display_id VARCHAR(64) NOT NULL,
  listing_title_snapshot VARCHAR(180) NOT NULL,
  crop_name_snapshot VARCHAR(120) NOT NULL,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farmer_farm_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_profile_id UUID NOT NULL,
  buyer_user_id UUID NOT NULL,
  requested_quantity NUMERIC(14, 3) NOT NULL CHECK (requested_quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  expected_price_inr NUMERIC(12, 2) NULL
    CHECK (expected_price_inr IS NULL OR (expected_price_inr > 0 AND expected_price_inr <= 100000000)),
  price_unit VARCHAR(32) NULL
    CHECK (price_unit IS NULL OR price_unit IN ('PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER')),
  request_quotation_only BOOLEAN NOT NULL DEFAULT FALSE,
  buyer_message TEXT NOT NULL,
  preferred_contact_method VARCHAR(32) NOT NULL DEFAULT 'PLATFORM_INQUIRY_ONLY'
    CHECK (preferred_contact_method IN ('PLATFORM_INQUIRY_ONLY', 'PHONE_CALLBACK_REQUEST', 'WHATSAPP_CALLBACK_REQUEST', 'EMAIL_REPLY')),
  buyer_contact_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  farmer_contact_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  enquiry_status VARCHAR(24) NOT NULL DEFAULT 'SUBMITTED'
    CHECK (enquiry_status IN ('SUBMITTED', 'VIEWED', 'RESPONDED', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
  viewed_at TIMESTAMPTZ NULL,
  responded_at TIMESTAMPTZ NULL,
  declined_at TIMESTAMPTZ NULL,
  cancelled_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NULL,
  future_order_id UUID NULL,
  status_reason TEXT NULL,
  moderation_flag VARCHAR(32) NULL,
  moderated_by_user_id UUID NULL,
  moderated_at TIMESTAMPTZ NULL,
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_enquiries_buyer_client UNIQUE (buyer_tenant_id, buyer_profile_id, client_enquiry_id)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_enquiries_buyer_created
  ON public.marketplace_enquiries (buyer_tenant_id, buyer_profile_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_enquiries_farmer_created
  ON public.marketplace_enquiries (farmer_tenant_id, enquiry_status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_enquiries_listing
  ON public.marketplace_enquiries (listing_id, enquiry_status, created_at DESC)
  WHERE deleted_at IS NULL;

-- 5. MARKETPLACE ENQUIRY RESPONSES (Conversation / Audit Trail)
CREATE TABLE IF NOT EXISTS public.marketplace_enquiry_responses (
  id UUID PRIMARY KEY,
  enquiry_id UUID NOT NULL REFERENCES public.marketplace_enquiries(id) ON DELETE RESTRICT,
  farmer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  responder_role VARCHAR(24) NOT NULL
    CHECK (responder_role IN ('FARMER', 'BUYER', 'MODERATOR')),
  responder_user_id UUID NOT NULL,
  responder_display_name VARCHAR(160) NOT NULL,
  response_type VARCHAR(32) NOT NULL
    CHECK (response_type IN ('FARMER_RESPONSE', 'DECLINE_NOTE', 'CANCELLATION_NOTE', 'FOLLOW_UP', 'MODERATION_NOTE')),
  quoted_price_inr NUMERIC(12, 2) NULL
    CHECK (quoted_price_inr IS NULL OR (quoted_price_inr > 0 AND quoted_price_inr <= 100000000)),
  quoted_price_unit VARCHAR(32) NULL
    CHECK (quoted_price_unit IS NULL OR quoted_price_unit IN ('PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER')),
  available_quantity_note VARCHAR(160) NULL,
  message TEXT NOT NULL,
  share_contact_consent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_marketplace_enquiry_responses_enquiry
  ON public.marketplace_enquiry_responses (enquiry_id, created_at ASC);

-- 6. IN-APP NOTIFICATIONS (PII-Free Buyer & Farmer Notification Center)
CREATE TABLE IF NOT EXISTS public.in_app_notifications (
  id UUID PRIMARY KEY,
  recipient_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  recipient_user_id UUID NOT NULL,
  recipient_role VARCHAR(24) NOT NULL
    CHECK (recipient_role IN ('BUYER', 'FARMER', 'MODERATOR')),
  notification_type VARCHAR(48) NOT NULL
    CHECK (notification_type IN (
      'NEW_ENQUIRY_RECEIVED', 'FARMER_RESPONSE_RECEIVED',
      'ENQUIRY_DECLINED', 'ENQUIRY_CANCELLED', 'BUYER_MODERATION_NOTICE'
    )),
  entity_type VARCHAR(48) NOT NULL,
  entity_id UUID NOT NULL,
  title_key VARCHAR(96) NOT NULL,
  body_key VARCHAR(96) NOT NULL,
  localized_title_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  localized_body_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  preview_text VARCHAR(255) NOT NULL,
  channel_dispatch_status_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_recipient
  ON public.in_app_notifications (recipient_tenant_id, recipient_user_id, is_read, created_at DESC);

-- 7. ENABLE ROW-LEVEL SECURITY ON ALL GC-08 TABLES
ALTER TABLE public.buyer_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_buyer_profiles_isolation ON public.buyer_profiles;
CREATE POLICY rls_buyer_profiles_isolation ON public.buyer_profiles
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.buyer_saved_listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_buyer_saved_listings_isolation ON public.buyer_saved_listings;
CREATE POLICY rls_buyer_saved_listings_isolation ON public.buyer_saved_listings
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_enquiries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_enquiries_isolation ON public.marketplace_enquiries;
CREATE POLICY rls_marketplace_enquiries_isolation ON public.marketplace_enquiries
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.marketplace_enquiry_responses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_enquiry_responses_isolation ON public.marketplace_enquiry_responses;
CREATE POLICY rls_marketplace_enquiry_responses_isolation ON public.marketplace_enquiry_responses
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR farmer_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_in_app_notifications_isolation ON public.in_app_notifications;
CREATE POLICY rls_in_app_notifications_isolation ON public.in_app_notifications
  USING (recipient_tenant_id = public.app_current_tenant_id())
  WITH CHECK (recipient_tenant_id = public.app_current_tenant_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_studio_admin') THEN
    ALTER TABLE public.buyer_profiles NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.buyer_saved_listings NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_enquiries NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_enquiry_responses NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.in_app_notifications NO FORCE ROW LEVEL SECURITY;
  ELSE
    ALTER TABLE public.buyer_profiles FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.buyer_saved_listings FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_enquiries FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_enquiry_responses FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.in_app_notifications FORCE ROW LEVEL SECURITY;
  END IF;
END
$$;

-- 8. LEAST-PRIVILEGE DML GRANTS FOR RUNTIME APP ROLE
GRANT SELECT, INSERT, UPDATE ON
  public.buyer_profiles,
  public.buyer_saved_listings,
  public.marketplace_enquiries,
  public.marketplace_enquiry_responses,
  public.in_app_notifications
TO argon_app_user;

-- 9. ADDITIONAL PERFORMANCE INDEXES FOR GC-08 DISCOVERY FILTERS
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_published_price
  ON public.marketplace_produce_listings (expected_price_inr, published_at DESC)
  WHERE deleted_at IS NULL AND listing_status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_published_location
  ON public.marketplace_produce_listings (pickup_state_name, pickup_district_name, pickup_taluka_name)
  WHERE deleted_at IS NULL AND listing_status = 'PUBLISHED';

-- 10. EXTENDED BUYER DISCOVERY SEARCH FUNCTION (GC-08: STRICTLY PUBLISHED, ZERO PRIVATE PII)
CREATE OR REPLACE FUNCTION public.app_marketplace_discovery_published_listings_v2(
  p_search VARCHAR DEFAULT NULL,
  p_crop_name VARCHAR DEFAULT NULL,
  p_variety VARCHAR DEFAULT NULL,
  p_category VARCHAR DEFAULT NULL,
  p_quality_grade VARCHAR DEFAULT NULL,
  p_state VARCHAR DEFAULT NULL,
  p_district VARCHAR DEFAULT NULL,
  p_taluka VARCHAR DEFAULT NULL,
  p_location VARCHAR DEFAULT NULL,
  p_unit VARCHAR DEFAULT NULL,
  p_min_available_milli BIGINT DEFAULT NULL,
  p_max_min_order_milli BIGINT DEFAULT NULL,
  p_min_price_inr NUMERIC DEFAULT NULL,
  p_max_price_inr NUMERIC DEFAULT NULL,
  p_price_unit VARCHAR DEFAULT NULL,
  p_available_on_date DATE DEFAULT NULL,
  p_published_since TIMESTAMPTZ DEFAULT NULL,
  p_verified_only BOOLEAN DEFAULT FALSE,
  p_buyer_state VARCHAR DEFAULT NULL,
  p_buyer_district VARCHAR DEFAULT NULL,
  p_sort_by VARCHAR DEFAULT 'NEWEST',
  p_limit INTEGER DEFAULT 24,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  public_display_id VARCHAR,
  listing_code VARCHAR,
  display_title VARCHAR,
  description TEXT,
  listing_locale VARCHAR,
  crop_name VARCHAR,
  variety_seed_name VARCHAR,
  produce_category VARCHAR,
  harvest_date DATE,
  quality_grade VARCHAR,
  quality_declaration_type VARCHAR,
  quality_notes TEXT,
  is_verified_listing BOOLEAN,
  verification_basis VARCHAR,
  available_quantity NUMERIC,
  unit VARCHAR,
  unit_dimension VARCHAR,
  normalized_base_milli BIGINT,
  reserved_base_milli BIGINT,
  minimum_order_quantity NUMERIC,
  minimum_order_unit VARCHAR,
  minimum_order_normalized_base_milli BIGINT,
  expected_price_inr NUMERIC,
  price_unit VARCHAR,
  normalized_price_per_kg_inr NUMERIC,
  pricing_mode VARCHAR,
  available_from_date DATE,
  available_until_date DATE,
  pickup_state_name VARCHAR,
  pickup_district_name VARCHAR,
  pickup_taluka_name VARCHAR,
  pickup_village_name VARCHAR,
  pickup_location_label VARCHAR,
  delivery_option VARCHAR,
  contact_preference VARCHAR,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  farmer_display_name VARCHAR,
  farm_display_alias VARCHAR,
  farm_public_display_id VARCHAR,
  plot_public_display_id VARCHAR,
  harvest_public_display_id VARCHAR,
  produce_lot_public_display_id VARCHAR,
  primary_media_id UUID,
  primary_media_mime_type VARCHAR,
  media_count BIGINT,
  total_count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH base AS (
    SELECT
      l.id,
      l.public_display_id,
      l.listing_code,
      l.display_title,
      l.description,
      l.listing_locale,
      l.crop_name,
      l.variety_seed_name,
      (CASE
        WHEN l.quality_declaration_type = 'VERIFIED_CERTIFIED'
          OR l.display_title ILIKE '%organic%'
          OR COALESCE(l.quality_notes, '') ILIKE '%organic%'
          OR COALESCE(cc.crop_category, '') = 'ORGANIC_CERTIFIED'
          THEN 'ORGANIC_PRODUCE'
        WHEN COALESCE(cc.crop_category, '') IN ('FRUITS_ORCHARD', 'FRUITS')
          OR l.crop_name ILIKE ANY (ARRAY['%mango%','%grape%','%pomegranate%','%banana%','%orange%','%apple%','%guava%','%papaya%','%watermelon%','%strawberry%'])
          THEN 'FRUITS'
        WHEN COALESCE(cc.crop_category, '') IN ('CEREALS_GRAINS', 'GRAINS_CEREALS', 'GRAINS')
          OR l.crop_name ILIKE ANY (ARRAY['%wheat%','%rice%','%paddy%','%jowar%','%bajra%','%maize%','%corn%','%millet%','%ragi%'])
          THEN 'GRAINS_CEREALS'
        WHEN COALESCE(cc.crop_category, '') IN ('PULSES_LEGUMES', 'PULSES')
          OR l.crop_name ILIKE ANY (ARRAY['%tur%','%toor%','%moong%','%urad%','%chana%','%gram%','%lentil%','%dal%','%arhar%'])
          THEN 'PULSES'
        WHEN COALESCE(cc.crop_category, '') IN ('SPICES_CONDIMENTS', 'SPICES')
          OR l.crop_name ILIKE ANY (ARRAY['%turmeric%','%chilli%','%chili%','%ginger%','%garlic%','%coriander%','%cumin%','%jeera%','%pepper%','%cardamom%'])
          THEN 'SPICES'
        WHEN COALESCE(cc.crop_category, '') IN ('OILSEEDS', 'OIL_SEEDS')
          OR l.crop_name ILIKE ANY (ARRAY['%soybean%','%soya%','%groundnut%','%peanut%','%mustard%','%sunflower%','%sesame%','%safflower%'])
          THEN 'OILSEEDS'
        WHEN COALESCE(cc.crop_category, '') IN ('VEGETABLES_HORTICULTURE', 'VEGETABLES')
          OR l.crop_name ILIKE ANY (ARRAY['%onion%','%tomato%','%potato%','%brinjal%','%okra%','%cabbage%','%cauliflower%','%spinach%','%carrot%','%capsicum%','%beans%','%cucumber%'])
          THEN 'VEGETABLES'
        ELSE 'OTHER_AGRICULTURAL_PRODUCE'
      END)::VARCHAR AS produce_category,
      l.harvest_date,
      l.quality_grade,
      l.quality_declaration_type,
      l.quality_notes,
      (
        l.quality_declaration_type = 'VERIFIED_CERTIFIED'
        OR lp.registry_verification_level IN ('DOCUMENTARY_EVIDENCE_ATTACHED', 'GOVT_SOURCE_RECORD_MATCHED')
      ) AS is_verified_listing,
      (CASE
        WHEN l.quality_declaration_type = 'VERIFIED_CERTIFIED' THEN 'CERTIFIED_QUALITY'
        WHEN lp.registry_verification_level = 'GOVT_SOURCE_RECORD_MATCHED' THEN 'GOVT_LAND_RECORD_VERIFIED'
        WHEN lp.registry_verification_level = 'DOCUMENTARY_EVIDENCE_ATTACHED' THEN 'LAND_DOCUMENT_VERIFIED'
        ELSE 'FARMER_DECLARED'
      END)::VARCHAR AS verification_basis,
      l.available_quantity,
      l.unit,
      l.unit_dimension,
      l.normalized_base_milli,
      l.reserved_base_milli,
      l.minimum_order_quantity,
      l.minimum_order_unit,
      l.minimum_order_normalized_base_milli,
      l.expected_price_inr,
      l.price_unit,
      l.normalized_price_per_kg_inr,
      l.pricing_mode,
      l.available_from_date,
      l.available_until_date,
      COALESCE(l.pickup_state_name, f.state_code)::VARCHAR AS pickup_state_name,
      COALESCE(l.pickup_district_name, f.district_name)::VARCHAR AS pickup_district_name,
      COALESCE(l.pickup_taluka_name, f.taluka_name)::VARCHAR AS pickup_taluka_name,
      COALESCE(l.pickup_village_name, f.village_name)::VARCHAR AS pickup_village_name,
      l.pickup_location_label,
      l.delivery_option,
      l.contact_preference,
      l.published_at,
      l.updated_at,
      owner_u.display_name::VARCHAR AS farmer_display_name,
      f.display_alias::VARCHAR AS farm_display_alias,
      f.public_display_id::VARCHAR AS farm_public_display_id,
      p.public_display_id::VARCHAR AS plot_public_display_id,
      h.public_display_id::VARCHAR AS harvest_public_display_id,
      pl.public_display_id::VARCHAR AS produce_lot_public_display_id,
      (
        SELECT mlm.id
        FROM public.marketplace_listing_media mlm
        WHERE mlm.tenant_id = l.tenant_id
          AND mlm.listing_id = l.id
          AND mlm.deleted_at IS NULL
        ORDER BY mlm.is_primary DESC, mlm.display_order ASC, mlm.created_at ASC
        LIMIT 1
      ) AS primary_media_id,
      (
        SELECT mlm.mime_type::VARCHAR
        FROM public.marketplace_listing_media mlm
        WHERE mlm.tenant_id = l.tenant_id
          AND mlm.listing_id = l.id
          AND mlm.deleted_at IS NULL
        ORDER BY mlm.is_primary DESC, mlm.display_order ASC, mlm.created_at ASC
        LIMIT 1
      ) AS primary_media_mime_type,
      (
        SELECT COUNT(*)
        FROM public.marketplace_listing_media mlm
        WHERE mlm.tenant_id = l.tenant_id
          AND mlm.listing_id = l.id
          AND mlm.deleted_at IS NULL
      ) AS media_count
    FROM public.marketplace_produce_listings l
    INNER JOIN public.farms f
      ON f.tenant_id = l.tenant_id AND f.id = l.farm_id AND f.farm_status <> 'ARCHIVED'
    INNER JOIN public.land_parcels lp
      ON lp.tenant_id = l.tenant_id AND lp.id = l.land_parcel_id
    INNER JOIN public.plots p
      ON p.tenant_id = l.tenant_id AND p.id = l.plot_id
    INNER JOIN public.crop_cycles cc
      ON cc.tenant_id = l.tenant_id AND cc.id = l.crop_cycle_id
    INNER JOIN public.harvest_records h
      ON h.tenant_id = l.tenant_id AND h.id = l.harvest_id
    INNER JOIN public.produce_lots pl
      ON pl.tenant_id = l.tenant_id AND pl.id = l.produce_lot_id
    INNER JOIN public.user_accounts owner_u
      ON owner_u.tenant_id = f.tenant_id
     AND owner_u.id = COALESCE(f.primary_owner_user_id, f.primary_operator_user_id)
    WHERE l.listing_status = 'PUBLISHED'
      AND l.deleted_at IS NULL
  ),
  filtered AS (
    SELECT *
    FROM base b
    WHERE (
        p_search IS NULL OR BTRIM(p_search) = ''
        OR b.display_title ILIKE '%' || BTRIM(p_search) || '%'
        OR b.crop_name ILIKE '%' || BTRIM(p_search) || '%'
        OR COALESCE(b.variety_seed_name, '') ILIKE '%' || BTRIM(p_search) || '%'
        OR COALESCE(b.description, '') ILIKE '%' || BTRIM(p_search) || '%'
        OR b.pickup_location_label ILIKE '%' || BTRIM(p_search) || '%'
        OR COALESCE(b.pickup_district_name, '') ILIKE '%' || BTRIM(p_search) || '%'
        OR COALESCE(b.pickup_state_name, '') ILIKE '%' || BTRIM(p_search) || '%'
      )
      AND (p_crop_name IS NULL OR BTRIM(p_crop_name) = '' OR b.crop_name ILIKE '%' || BTRIM(p_crop_name) || '%')
      AND (p_variety IS NULL OR BTRIM(p_variety) = '' OR COALESCE(b.variety_seed_name, '') ILIKE '%' || BTRIM(p_variety) || '%')
      AND (p_category IS NULL OR BTRIM(p_category) = '' OR b.produce_category = BTRIM(p_category))
      AND (p_quality_grade IS NULL OR BTRIM(p_quality_grade) = '' OR b.quality_grade = BTRIM(p_quality_grade))
      AND (p_state IS NULL OR BTRIM(p_state) = '' OR COALESCE(b.pickup_state_name, '') ILIKE '%' || BTRIM(p_state) || '%')
      AND (p_district IS NULL OR BTRIM(p_district) = '' OR COALESCE(b.pickup_district_name, '') ILIKE '%' || BTRIM(p_district) || '%')
      AND (p_taluka IS NULL OR BTRIM(p_taluka) = '' OR COALESCE(b.pickup_taluka_name, '') ILIKE '%' || BTRIM(p_taluka) || '%')
      AND (
        p_location IS NULL OR BTRIM(p_location) = ''
        OR b.pickup_location_label ILIKE '%' || BTRIM(p_location) || '%'
        OR COALESCE(b.pickup_district_name, '') ILIKE '%' || BTRIM(p_location) || '%'
        OR COALESCE(b.pickup_taluka_name, '') ILIKE '%' || BTRIM(p_location) || '%'
        OR COALESCE(b.pickup_state_name, '') ILIKE '%' || BTRIM(p_location) || '%'
        OR COALESCE(b.pickup_village_name, '') ILIKE '%' || BTRIM(p_location) || '%'
      )
      AND (p_unit IS NULL OR BTRIM(p_unit) = '' OR b.unit = BTRIM(p_unit))
      AND (p_min_available_milli IS NULL OR b.normalized_base_milli >= p_min_available_milli)
      AND (
        p_max_min_order_milli IS NULL
        OR b.minimum_order_normalized_base_milli IS NULL
        OR b.minimum_order_normalized_base_milli <= p_max_min_order_milli
      )
      AND (p_min_price_inr IS NULL OR b.expected_price_inr >= p_min_price_inr)
      AND (p_max_price_inr IS NULL OR b.expected_price_inr <= p_max_price_inr)
      AND (p_price_unit IS NULL OR BTRIM(p_price_unit) = '' OR b.price_unit = BTRIM(p_price_unit))
      AND (
        p_available_on_date IS NULL
        OR (
          b.available_from_date <= p_available_on_date
          AND (b.available_until_date IS NULL OR b.available_until_date >= p_available_on_date)
        )
      )
      AND (p_published_since IS NULL OR COALESCE(b.published_at, b.updated_at) >= p_published_since)
      AND (NOT COALESCE(p_verified_only, FALSE) OR b.is_verified_listing = TRUE)
  )
  SELECT
    f.id,
    f.public_display_id,
    f.listing_code,
    f.display_title,
    f.description,
    f.listing_locale,
    f.crop_name,
    f.variety_seed_name,
    f.produce_category,
    f.harvest_date,
    f.quality_grade,
    f.quality_declaration_type,
    f.quality_notes,
    f.is_verified_listing,
    f.verification_basis,
    f.available_quantity,
    f.unit,
    f.unit_dimension,
    f.normalized_base_milli,
    f.reserved_base_milli,
    f.minimum_order_quantity,
    f.minimum_order_unit,
    f.minimum_order_normalized_base_milli,
    f.expected_price_inr,
    f.price_unit,
    f.normalized_price_per_kg_inr,
    f.pricing_mode,
    f.available_from_date,
    f.available_until_date,
    f.pickup_state_name,
    f.pickup_district_name,
    f.pickup_taluka_name,
    f.pickup_village_name,
    f.pickup_location_label,
    f.delivery_option,
    f.contact_preference,
    f.published_at,
    f.updated_at,
    f.farmer_display_name,
    f.farm_display_alias,
    f.farm_public_display_id,
    f.plot_public_display_id,
    f.harvest_public_display_id,
    f.produce_lot_public_display_id,
    f.primary_media_id,
    f.primary_media_mime_type,
    f.media_count,
    COUNT(*) OVER() AS total_count
  FROM filtered f
  ORDER BY
    CASE WHEN p_sort_by = 'NEAREST' THEN
      CASE
        WHEN p_buyer_district IS NOT NULL AND BTRIM(p_buyer_district) <> '' AND LOWER(COALESCE(f.pickup_district_name, '')) = LOWER(BTRIM(p_buyer_district)) THEN 0
        WHEN p_buyer_state IS NOT NULL AND BTRIM(p_buyer_state) <> '' AND LOWER(COALESCE(f.pickup_state_name, '')) = LOWER(BTRIM(p_buyer_state)) THEN 1
        ELSE 2
      END
    ELSE 0 END ASC,
    CASE WHEN p_sort_by = 'PRICE_ASC' THEN COALESCE(f.normalized_price_per_kg_inr, f.expected_price_inr) END ASC NULLS LAST,
    CASE WHEN p_sort_by = 'PRICE_DESC' THEN COALESCE(f.normalized_price_per_kg_inr, f.expected_price_inr) END DESC NULLS LAST,
    CASE WHEN p_sort_by = 'QTY_DESC' THEN f.normalized_base_milli END DESC NULLS LAST,
    f.published_at DESC NULLS LAST,
    f.updated_at DESC,
    f.id DESC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 24)))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.app_marketplace_discovery_published_listings_v2(
  VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR,
  BIGINT, BIGINT, NUMERIC, NUMERIC, VARCHAR, DATE, TIMESTAMPTZ, BOOLEAN, VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_marketplace_discovery_published_listings_v2(
  VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR,
  BIGINT, BIGINT, NUMERIC, NUMERIC, VARCHAR, DATE, TIMESTAMPTZ, BOOLEAN, VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER
) TO argon_app_user;

-- 11. BUYER LISTING DETAIL (STRICTLY PUBLISHED-ONLY, ZERO PRIVATE PII)
CREATE OR REPLACE FUNCTION public.app_marketplace_discovery_listing_detail(
  p_listing_id UUID
)
RETURNS TABLE (
  id UUID,
  public_display_id VARCHAR,
  listing_code VARCHAR,
  display_title VARCHAR,
  description TEXT,
  listing_locale VARCHAR,
  crop_name VARCHAR,
  variety_seed_name VARCHAR,
  produce_category VARCHAR,
  harvest_date DATE,
  quality_grade VARCHAR,
  quality_declaration_type VARCHAR,
  quality_notes TEXT,
  is_verified_listing BOOLEAN,
  verification_basis VARCHAR,
  available_quantity NUMERIC,
  unit VARCHAR,
  unit_dimension VARCHAR,
  normalized_base_milli BIGINT,
  reserved_base_milli BIGINT,
  minimum_order_quantity NUMERIC,
  minimum_order_unit VARCHAR,
  minimum_order_normalized_base_milli BIGINT,
  expected_price_inr NUMERIC,
  price_unit VARCHAR,
  normalized_price_per_kg_inr NUMERIC,
  pricing_mode VARCHAR,
  available_from_date DATE,
  available_until_date DATE,
  pickup_state_name VARCHAR,
  pickup_district_name VARCHAR,
  pickup_taluka_name VARCHAR,
  pickup_village_name VARCHAR,
  pickup_location_label VARCHAR,
  delivery_option VARCHAR,
  contact_preference VARCHAR,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  farmer_display_name VARCHAR,
  farm_display_alias VARCHAR,
  farm_public_display_id VARCHAR,
  plot_public_display_id VARCHAR,
  harvest_public_display_id VARCHAR,
  produce_lot_public_display_id VARCHAR,
  crop_season VARCHAR,
  lot_storage_type VARCHAR,
  media_count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    l.id,
    l.public_display_id,
    l.listing_code,
    l.display_title,
    l.description,
    l.listing_locale,
    l.crop_name,
    l.variety_seed_name,
    (CASE
      WHEN l.quality_declaration_type = 'VERIFIED_CERTIFIED'
        OR l.display_title ILIKE '%organic%'
        OR COALESCE(l.quality_notes, '') ILIKE '%organic%'
        OR COALESCE(cc.crop_category, '') = 'ORGANIC_CERTIFIED'
        THEN 'ORGANIC_PRODUCE'
      WHEN COALESCE(cc.crop_category, '') IN ('FRUITS_ORCHARD', 'FRUITS')
        OR l.crop_name ILIKE ANY (ARRAY['%mango%','%grape%','%pomegranate%','%banana%','%orange%','%apple%','%guava%','%papaya%','%watermelon%','%strawberry%'])
        THEN 'FRUITS'
      WHEN COALESCE(cc.crop_category, '') IN ('CEREALS_GRAINS', 'GRAINS_CEREALS', 'GRAINS')
        OR l.crop_name ILIKE ANY (ARRAY['%wheat%','%rice%','%paddy%','%jowar%','%bajra%','%maize%','%corn%','%millet%','%ragi%'])
        THEN 'GRAINS_CEREALS'
      WHEN COALESCE(cc.crop_category, '') IN ('PULSES_LEGUMES', 'PULSES')
        OR l.crop_name ILIKE ANY (ARRAY['%tur%','%toor%','%moong%','%urad%','%chana%','%gram%','%lentil%','%dal%','%arhar%'])
        THEN 'PULSES'
      WHEN COALESCE(cc.crop_category, '') IN ('SPICES_CONDIMENTS', 'SPICES')
        OR l.crop_name ILIKE ANY (ARRAY['%turmeric%','%chilli%','%chili%','%ginger%','%garlic%','%coriander%','%cumin%','%jeera%','%pepper%','%cardamom%'])
        THEN 'SPICES'
      WHEN COALESCE(cc.crop_category, '') IN ('OILSEEDS', 'OIL_SEEDS')
        OR l.crop_name ILIKE ANY (ARRAY['%soybean%','%soya%','%groundnut%','%peanut%','%mustard%','%sunflower%','%sesame%','%safflower%'])
        THEN 'OILSEEDS'
      WHEN COALESCE(cc.crop_category, '') IN ('VEGETABLES_HORTICULTURE', 'VEGETABLES')
        OR l.crop_name ILIKE ANY (ARRAY['%onion%','%tomato%','%potato%','%brinjal%','%okra%','%cabbage%','%cauliflower%','%spinach%','%carrot%','%capsicum%','%beans%','%cucumber%'])
        THEN 'VEGETABLES'
      ELSE 'OTHER_AGRICULTURAL_PRODUCE'
    END)::VARCHAR AS produce_category,
    l.harvest_date,
    l.quality_grade,
    l.quality_declaration_type,
    l.quality_notes,
    (
      l.quality_declaration_type = 'VERIFIED_CERTIFIED'
      OR lp.registry_verification_level IN ('DOCUMENTARY_EVIDENCE_ATTACHED', 'GOVT_SOURCE_RECORD_MATCHED')
    ) AS is_verified_listing,
    (CASE
      WHEN l.quality_declaration_type = 'VERIFIED_CERTIFIED' THEN 'CERTIFIED_QUALITY'
      WHEN lp.registry_verification_level = 'GOVT_SOURCE_RECORD_MATCHED' THEN 'GOVT_LAND_RECORD_VERIFIED'
      WHEN lp.registry_verification_level = 'DOCUMENTARY_EVIDENCE_ATTACHED' THEN 'LAND_DOCUMENT_VERIFIED'
      ELSE 'FARMER_DECLARED'
    END)::VARCHAR AS verification_basis,
    l.available_quantity,
    l.unit,
    l.unit_dimension,
    l.normalized_base_milli,
    l.reserved_base_milli,
    l.minimum_order_quantity,
    l.minimum_order_unit,
    l.minimum_order_normalized_base_milli,
    l.expected_price_inr,
    l.price_unit,
    l.normalized_price_per_kg_inr,
    l.pricing_mode,
    l.available_from_date,
    l.available_until_date,
    COALESCE(l.pickup_state_name, f.state_code)::VARCHAR AS pickup_state_name,
    COALESCE(l.pickup_district_name, f.district_name)::VARCHAR AS pickup_district_name,
    COALESCE(l.pickup_taluka_name, f.taluka_name)::VARCHAR AS pickup_taluka_name,
    COALESCE(l.pickup_village_name, f.village_name)::VARCHAR AS pickup_village_name,
    l.pickup_location_label,
    l.delivery_option,
    l.contact_preference,
    l.published_at,
    l.updated_at,
    owner_u.display_name::VARCHAR AS farmer_display_name,
    f.display_alias::VARCHAR AS farm_display_alias,
    f.public_display_id::VARCHAR AS farm_public_display_id,
    p.public_display_id::VARCHAR AS plot_public_display_id,
    h.public_display_id::VARCHAR AS harvest_public_display_id,
    pl.public_display_id::VARCHAR AS produce_lot_public_display_id,
    cc.season::VARCHAR AS crop_season,
    pl.storage_type::VARCHAR AS lot_storage_type,
    (
      SELECT COUNT(*)
      FROM public.marketplace_listing_media mlm
      WHERE mlm.tenant_id = l.tenant_id
        AND mlm.listing_id = l.id
        AND mlm.deleted_at IS NULL
    ) AS media_count
  FROM public.marketplace_produce_listings l
  INNER JOIN public.farms f
    ON f.tenant_id = l.tenant_id AND f.id = l.farm_id AND f.farm_status <> 'ARCHIVED'
  INNER JOIN public.land_parcels lp
    ON lp.tenant_id = l.tenant_id AND lp.id = l.land_parcel_id
  INNER JOIN public.plots p
    ON p.tenant_id = l.tenant_id AND p.id = l.plot_id
  INNER JOIN public.crop_cycles cc
    ON cc.tenant_id = l.tenant_id AND cc.id = l.crop_cycle_id
  INNER JOIN public.harvest_records h
    ON h.tenant_id = l.tenant_id AND h.id = l.harvest_id
  INNER JOIN public.produce_lots pl
    ON pl.tenant_id = l.tenant_id AND pl.id = l.produce_lot_id
  INNER JOIN public.user_accounts owner_u
    ON owner_u.tenant_id = f.tenant_id
   AND owner_u.id = COALESCE(f.primary_owner_user_id, f.primary_operator_user_id)
  WHERE l.id = p_listing_id
    AND l.listing_status = 'PUBLISHED'
    AND l.deleted_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.app_marketplace_discovery_listing_detail(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_marketplace_discovery_listing_detail(UUID) TO argon_app_user;

-- 12. BUYER LISTING MEDIA METADATA (STRICTLY PUBLISHED-ONLY, ZERO INTERNAL KEYS)
CREATE OR REPLACE FUNCTION public.app_marketplace_discovery_listing_media(
  p_listing_id UUID
)
RETURNS TABLE (
  id UUID,
  listing_id UUID,
  file_name VARCHAR,
  mime_type VARCHAR,
  size_bytes INTEGER,
  caption VARCHAR,
  display_order INTEGER,
  is_primary BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    m.id,
    m.listing_id,
    m.file_name,
    m.mime_type,
    m.size_bytes,
    m.caption,
    m.display_order,
    m.is_primary,
    m.created_at
  FROM public.marketplace_listing_media m
  INNER JOIN public.marketplace_produce_listings l
    ON l.tenant_id = m.tenant_id AND l.id = m.listing_id
  WHERE m.listing_id = p_listing_id
    AND m.deleted_at IS NULL
    AND l.listing_status = 'PUBLISHED'
    AND l.deleted_at IS NULL
  ORDER BY m.is_primary DESC, m.display_order ASC, m.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.app_marketplace_discovery_listing_media(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_marketplace_discovery_listing_media(UUID) TO argon_app_user;

-- 13. SERVER-SIDE BUYER MEDIA BINARY LOOKUP (STRICTLY PUBLISHED-ONLY)
CREATE OR REPLACE FUNCTION public.app_marketplace_discovery_media_binary_lookup(
  p_listing_id UUID,
  p_media_id UUID
)
RETURNS TABLE (
  farmer_tenant_id UUID,
  storage_object_key VARCHAR,
  scoped_object_key VARCHAR,
  sha256_checksum CHAR(64),
  mime_type VARCHAR,
  file_name VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    m.tenant_id AS farmer_tenant_id,
    m.storage_object_key,
    m.scoped_object_key,
    m.sha256_checksum,
    m.mime_type,
    m.file_name
  FROM public.marketplace_listing_media m
  INNER JOIN public.marketplace_produce_listings l
    ON l.tenant_id = m.tenant_id AND l.id = m.listing_id
  WHERE m.listing_id = p_listing_id
    AND m.id = p_media_id
    AND m.deleted_at IS NULL
    AND l.listing_status = 'PUBLISHED'
    AND l.deleted_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.app_marketplace_discovery_media_binary_lookup(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_marketplace_discovery_media_binary_lookup(UUID, UUID) TO argon_app_user;

-- 14. SAVED LISTINGS AVAILABILITY STATUS LOOKUP (GRACEFULLY HANDLES WITHDRAWN/SOLD_OUT)
CREATE OR REPLACE FUNCTION public.app_buyer_saved_listing_statuses(
  p_listing_ids UUID[]
)
RETURNS TABLE (
  listing_id UUID,
  public_display_id VARCHAR,
  listing_status VARCHAR,
  deleted_at TIMESTAMPTZ,
  display_title VARCHAR,
  crop_name VARCHAR,
  quality_grade VARCHAR,
  expected_price_inr NUMERIC,
  price_unit VARCHAR,
  pricing_mode VARCHAR,
  available_quantity NUMERIC,
  unit VARCHAR,
  pickup_location_label VARCHAR,
  pickup_district_name VARCHAR,
  pickup_state_name VARCHAR,
  primary_media_id UUID,
  primary_media_mime_type VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    l.id AS listing_id,
    l.public_display_id,
    l.listing_status,
    l.deleted_at,
    l.display_title,
    l.crop_name,
    l.quality_grade,
    l.expected_price_inr,
    l.price_unit,
    l.pricing_mode,
    l.available_quantity,
    l.unit,
    l.pickup_location_label,
    l.pickup_district_name,
    l.pickup_state_name,
    (
      SELECT mlm.id
      FROM public.marketplace_listing_media mlm
      WHERE mlm.tenant_id = l.tenant_id
        AND mlm.listing_id = l.id
        AND mlm.deleted_at IS NULL
      ORDER BY mlm.is_primary DESC, mlm.display_order ASC, mlm.created_at ASC
      LIMIT 1
    ) AS primary_media_id,
    (
      SELECT mlm.mime_type::VARCHAR
      FROM public.marketplace_listing_media mlm
      WHERE mlm.tenant_id = l.tenant_id
        AND mlm.listing_id = l.id
        AND mlm.deleted_at IS NULL
      ORDER BY mlm.is_primary DESC, mlm.display_order ASC, mlm.created_at ASC
      LIMIT 1
    ) AS primary_media_mime_type
  FROM public.marketplace_produce_listings l
  WHERE l.id = ANY(p_listing_ids);
$$;

REVOKE ALL ON FUNCTION public.app_buyer_saved_listing_statuses(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_buyer_saved_listing_statuses(UUID[]) TO argon_app_user;

-- 15. RESOLVE PUBLISHED LISTING FOR ENQUIRY SUBMISSION (SERVER-ONLY)
CREATE OR REPLACE FUNCTION public.app_marketplace_resolve_listing_for_enquiry(
  p_listing_id UUID
)
RETURNS TABLE (
  listing_id UUID,
  farmer_tenant_id UUID,
  farmer_farm_id UUID,
  produce_lot_id UUID,
  primary_farmer_user_id UUID,
  farmer_display_name VARCHAR,
  listing_public_display_id VARCHAR,
  display_title VARCHAR,
  crop_name VARCHAR,
  unit VARCHAR,
  unit_dimension VARCHAR,
  normalized_base_milli BIGINT,
  minimum_order_normalized_base_milli BIGINT,
  expected_price_inr NUMERIC,
  price_unit VARCHAR,
  contact_preference VARCHAR,
  listing_status VARCHAR,
  deleted_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    l.id AS listing_id,
    l.tenant_id AS farmer_tenant_id,
    l.farm_id AS farmer_farm_id,
    l.produce_lot_id,
    COALESCE(f.primary_owner_user_id, f.primary_operator_user_id) AS primary_farmer_user_id,
    owner_u.display_name::VARCHAR AS farmer_display_name,
    l.public_display_id AS listing_public_display_id,
    l.display_title,
    l.crop_name,
    l.unit,
    l.unit_dimension,
    l.normalized_base_milli,
    l.minimum_order_normalized_base_milli,
    l.expected_price_inr,
    l.price_unit,
    l.contact_preference,
    l.listing_status,
    l.deleted_at
  FROM public.marketplace_produce_listings l
  INNER JOIN public.farms f
    ON f.tenant_id = l.tenant_id AND f.id = l.farm_id
  INNER JOIN public.user_accounts owner_u
    ON owner_u.tenant_id = f.tenant_id
   AND owner_u.id = COALESCE(f.primary_owner_user_id, f.primary_operator_user_id)
  WHERE l.id = p_listing_id;
$$;

REVOKE ALL ON FUNCTION public.app_marketplace_resolve_listing_for_enquiry(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_marketplace_resolve_listing_for_enquiry(UUID) TO argon_app_user;

-- 16. CONSENT-CONTROLLED ENQUIRY COUNTERPARTY SUMMARY
CREATE OR REPLACE FUNCTION public.app_enquiry_get_counterparty_summary(
  p_enquiry_id UUID,
  p_requesting_tenant_id UUID
)
RETURNS TABLE (
  buyer_public_display_id VARCHAR,
  buyer_full_name VARCHAR,
  buyer_type VARCHAR,
  buyer_business_name VARCHAR,
  buyer_verification_status VARCHAR,
  buyer_state_name VARCHAR,
  buyer_district_name VARCHAR,
  buyer_taluka_or_city VARCHAR,
  buyer_phone_e164 VARCHAR,
  buyer_email VARCHAR,
  farmer_display_name VARCHAR,
  farm_display_alias VARCHAR,
  farm_public_display_id VARCHAR,
  pickup_location_label VARCHAR,
  farmer_phone_e164 VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    bp.public_display_id::VARCHAR AS buyer_public_display_id,
    bp.full_name::VARCHAR AS buyer_full_name,
    bp.buyer_type::VARCHAR AS buyer_type,
    bp.business_name::VARCHAR AS buyer_business_name,
    bp.verification_status::VARCHAR AS buyer_verification_status,
    bp.state_name::VARCHAR AS buyer_state_name,
    bp.district_name::VARCHAR AS buyer_district_name,
    bp.taluka_or_city::VARCHAR AS buyer_taluka_or_city,
    CASE
      WHEN e.buyer_contact_consent_granted = TRUE OR e.buyer_tenant_id = p_requesting_tenant_id
      THEN bp.phone_e164::VARCHAR
      ELSE NULL::VARCHAR
    END AS buyer_phone_e164,
    CASE
      WHEN e.buyer_contact_consent_granted = TRUE OR e.buyer_tenant_id = p_requesting_tenant_id
      THEN bp.email::VARCHAR
      ELSE NULL::VARCHAR
    END AS buyer_email,
    owner_u.display_name::VARCHAR AS farmer_display_name,
    f.display_alias::VARCHAR AS farm_display_alias,
    f.public_display_id::VARCHAR AS farm_public_display_id,
    l.pickup_location_label::VARCHAR AS pickup_location_label,
    CASE
      WHEN e.farmer_contact_consent_granted = TRUE OR e.farmer_tenant_id = p_requesting_tenant_id
      THEN owner_u.phone_e164::VARCHAR
      ELSE NULL::VARCHAR
    END AS farmer_phone_e164
  FROM public.marketplace_enquiries e
  INNER JOIN public.buyer_profiles bp
    ON bp.tenant_id = e.buyer_tenant_id AND bp.id = e.buyer_profile_id
  INNER JOIN public.marketplace_produce_listings l
    ON l.tenant_id = e.farmer_tenant_id AND l.id = e.listing_id
  INNER JOIN public.farms f
    ON f.tenant_id = e.farmer_tenant_id AND f.id = e.farmer_farm_id
  INNER JOIN public.user_accounts owner_u
    ON owner_u.tenant_id = f.tenant_id
   AND owner_u.id = COALESCE(f.primary_owner_user_id, f.primary_operator_user_id)
  WHERE e.id = p_enquiry_id
    AND (e.buyer_tenant_id = p_requesting_tenant_id OR e.farmer_tenant_id = p_requesting_tenant_id);
$$;

REVOKE ALL ON FUNCTION public.app_enquiry_get_counterparty_summary(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_enquiry_get_counterparty_summary(UUID, UUID) TO argon_app_user;

-- 17. CONTROLLED CROSS-PARTY IN-APP NOTIFICATION DISPATCHER
CREATE OR REPLACE FUNCTION public.app_insert_in_app_notification(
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
  p_channel_dispatch_status_json JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM set_config('app.current_tenant_id', p_recipient_tenant_id::TEXT, true);
  INSERT INTO public.in_app_notifications (
    id, recipient_tenant_id, recipient_user_id, recipient_role,
    notification_type, entity_type, entity_id,
    title_key, body_key, localized_title_json, localized_body_json,
    preview_text, channel_dispatch_status_json
  ) VALUES (
    p_id, p_recipient_tenant_id, p_recipient_user_id, p_recipient_role,
    p_notification_type, p_entity_type, p_entity_id,
    p_title_key, p_body_key, COALESCE(p_localized_title_json, '{}'::jsonb),
    COALESCE(p_localized_body_json, '{}'::jsonb), p_preview_text,
    COALESCE(p_channel_dispatch_status_json, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.app_insert_in_app_notification(
  UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, JSONB, JSONB, VARCHAR, JSONB
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_insert_in_app_notification(
  UUID, UUID, UUID, VARCHAR, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, JSONB, JSONB, VARCHAR, JSONB
) TO argon_app_user;

-- 18. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS FOR GC-08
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
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator reconciliation: %', p_table_name;
  END IF;

  IF p_table_name = 'tenants' THEN
    v_tenant_id := p_row_json->>'id';
  ELSIF p_table_name IN ('marketplace_enquiries', 'marketplace_enquiry_responses') THEN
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
