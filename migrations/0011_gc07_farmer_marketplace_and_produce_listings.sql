-- ============================================================================
-- Migration: 0011_gc07_farmer_marketplace_and_produce_listings.sql
-- Work Unit: GC-07 (KrishiSetu Farmer Marketplace Foundation & Produce Listings)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Create `public.marketplace_produce_listings` linked directly to existing
--      `produce_lots`, `harvest_records`, `crop_cycles`, `plots`, `land_parcels`,
--      and `farms` with full traceability, Indian agricultural units, internal
--      normalized quantities, future order-reservation readiness (`reserved_base_milli`),
--      lifecycle & moderation governance, and soft-delete support.
--   2. Create `public.marketplace_listing_media` supporting both reference-based
--      reuse of existing lot/harvest photos (zero binary duplication) and direct
--      listing photo/MP4 video uploads up to the 20 MiB ceiling.
--   3. Enforce strict tenant Row-Level Security matching Cloud SQL & PGLite roles.
--   4. Extend `app_migrator_export_table_rows` and `app_migrator_reconcile_table_row`
--      so durable snapshots and backups include the new marketplace tables.
--   5. Create `public.app_marketplace_discovery_published_listings()` (`SECURITY DEFINER`)
--      for anonymized, PII-free buyer discovery of strictly `PUBLISHED` listings.
-- ============================================================================

-- 1. MARKETPLACE PRODUCE LISTINGS
CREATE TABLE IF NOT EXISTS public.marketplace_produce_listings (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_id UUID NOT NULL,
  harvest_id UUID NOT NULL,
  produce_lot_id UUID NOT NULL,
  listing_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_listing_id VARCHAR(96) NOT NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_seed_name VARCHAR(120) NULL,
  harvest_date DATE NOT NULL,
  quality_grade VARCHAR(24) NOT NULL DEFAULT 'NOT_GRADED'
    CHECK (quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED')),
  quality_declaration_type VARCHAR(32) NOT NULL DEFAULT 'FARMER_SELF_DECLARED'
    CHECK (quality_declaration_type IN ('FARMER_SELF_DECLARED', 'VERIFIED_CERTIFIED')),
  quality_notes TEXT NULL,
  display_title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  listing_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (listing_locale IN ('en', 'hi', 'mr')),
  available_quantity NUMERIC(14, 3) NOT NULL CHECK (available_quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'VOLUME', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  reserved_base_milli BIGINT NOT NULL DEFAULT 0
    CHECK (reserved_base_milli >= 0 AND reserved_base_milli <= normalized_base_milli),
  minimum_order_quantity NUMERIC(14, 3) NULL
    CHECK (minimum_order_quantity IS NULL OR minimum_order_quantity > 0),
  minimum_order_unit VARCHAR(32) NULL
    CHECK (minimum_order_unit IS NULL OR minimum_order_unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  minimum_order_normalized_base_milli BIGINT NULL
    CHECK (
      minimum_order_normalized_base_milli IS NULL
      OR (minimum_order_normalized_base_milli > 0 AND minimum_order_normalized_base_milli <= normalized_base_milli)
    ),
  expected_price_inr NUMERIC(12, 2) NOT NULL CHECK (expected_price_inr > 0 AND expected_price_inr <= 100000000),
  price_unit VARCHAR(32) NOT NULL
    CHECK (price_unit IN ('PER_KG', 'PER_QUINTAL', 'PER_METRIC_TONNE', 'PER_GRAM', 'PER_LITRE', 'PER_CRATE', 'PER_PIECE_UNIT', 'PER_LOT', 'OTHER')),
  normalized_price_per_kg_inr NUMERIC(14, 4) NULL
    CHECK (normalized_price_per_kg_inr IS NULL OR normalized_price_per_kg_inr > 0),
  pricing_mode VARCHAR(24) NOT NULL DEFAULT 'NEGOTIABLE'
    CHECK (pricing_mode IN ('FIXED', 'NEGOTIABLE')),
  available_from_date DATE NOT NULL,
  available_until_date DATE NULL
    CHECK (available_until_date IS NULL OR available_until_date >= available_from_date),
  pickup_state_name VARCHAR(120) NULL,
  pickup_district_name VARCHAR(120) NULL,
  pickup_taluka_name VARCHAR(120) NULL,
  pickup_village_name VARCHAR(120) NULL,
  pickup_location_label VARCHAR(200) NOT NULL,
  delivery_option VARCHAR(32) NOT NULL DEFAULT 'FARM_GATE_PICKUP'
    CHECK (delivery_option IN ('FARM_GATE_PICKUP', 'LOCAL_DELIVERY_POSSIBLE', 'MANDI_DROP_POSSIBLE', 'BUYER_ARRANGED_TRANSPORT')),
  contact_preference VARCHAR(32) NOT NULL DEFAULT 'PLATFORM_INQUIRY_ONLY'
    CHECK (contact_preference IN ('PLATFORM_INQUIRY_ONLY', 'PHONE_CALLBACK_REQUEST', 'WHATSAPP_CALLBACK_REQUEST')),
  voice_assisted_entry BOOLEAN NOT NULL DEFAULT FALSE,
  voice_confirmed_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  numeric_confirmation_checked BOOLEAN NOT NULL DEFAULT FALSE,
  listing_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (listing_status IN ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'PAUSED', 'SOLD_OUT', 'WITHDRAWN', 'ARCHIVED', 'REJECTED')),
  submitted_for_review_at TIMESTAMPTZ NULL,
  published_at TIMESTAMPTZ NULL,
  moderated_by_user_id UUID NULL,
  moderated_at TIMESTAMPTZ NULL,
  moderation_decision VARCHAR(24) NULL
    CHECK (moderation_decision IS NULL OR moderation_decision IN ('APPROVED', 'REJECTED')),
  moderation_notes TEXT NULL,
  status_reason TEXT NULL,
  sync_status VARCHAR(24) NOT NULL DEFAULT 'SYNCHRONIZED'
    CHECK (sync_status IN ('SYNCHRONIZED', 'PENDING_SYNC')),
  created_by_user_id UUID NOT NULL,
  deleted_at TIMESTAMPTZ NULL,
  deleted_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_marketplace_listings_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_marketplace_listings_tenant_code UNIQUE (tenant_id, listing_code),
  CONSTRAINT uq_marketplace_listings_client_idempotency UNIQUE (tenant_id, client_listing_id),
  CONSTRAINT fk_marketplace_listings_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listings_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listings_plot FOREIGN KEY (tenant_id, plot_id)
    REFERENCES public.plots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listings_crop_cycle FOREIGN KEY (tenant_id, crop_cycle_id)
    REFERENCES public.crop_cycles(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listings_harvest FOREIGN KEY (tenant_id, harvest_id)
    REFERENCES public.harvest_records(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listings_lot FOREIGN KEY (tenant_id, produce_lot_id)
    REFERENCES public.produce_lots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listings_creator FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 2. MARKETPLACE LISTING MEDIA (Reused Lot/Harvest References + Direct Listing Photos/MP4 Videos)
CREATE TABLE IF NOT EXISTS public.marketplace_listing_media (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL,
  source_type VARCHAR(24) NOT NULL DEFAULT 'LISTING_UPLOAD'
    CHECK (source_type IN ('LOT_REFERENCE', 'HARVEST_REFERENCE', 'LISTING_UPLOAD')),
  source_media_id UUID NULL,
  storage_object_key VARCHAR(255) NOT NULL,
  scoped_object_key VARCHAR(320) NOT NULL,
  file_name VARCHAR(160) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 20971520),
  sha256_checksum CHAR(64) NOT NULL,
  caption VARCHAR(255) NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by_user_id UUID NOT NULL,
  deleted_at TIMESTAMPTZ NULL,
  deleted_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_marketplace_listing_media_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_marketplace_listing_media_listing FOREIGN KEY (tenant_id, listing_id)
    REFERENCES public.marketplace_produce_listings(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_marketplace_listing_media_uploader FOREIGN KEY (tenant_id, uploaded_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 3. INDEXES FOR RECONCILIATION, DASHBOARD & BUYER DISCOVERY READINESS
CREATE INDEX IF NOT EXISTS idx_marketplace_listings_tenant_status_updated
  ON public.marketplace_produce_listings (tenant_id, listing_status, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_tenant_lot_active
  ON public.marketplace_produce_listings (tenant_id, produce_lot_id, listing_status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_tenant_farm
  ON public.marketplace_produce_listings (tenant_id, farm_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_published_discovery
  ON public.marketplace_produce_listings (listing_status, crop_name, quality_grade, pickup_district_name, published_at DESC)
  WHERE deleted_at IS NULL AND listing_status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_marketplace_listing_media_tenant_listing
  ON public.marketplace_listing_media (tenant_id, listing_id, display_order ASC, created_at ASC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_listing_media_scoped_key
  ON public.marketplace_listing_media (tenant_id, scoped_object_key)
  WHERE deleted_at IS NULL;

-- 4. ENABLE ROW-LEVEL SECURITY (Matches Cloud SQL ai_studio_admin & PGLite WASM conventions)
ALTER TABLE public.marketplace_produce_listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_produce_listings_isolation ON public.marketplace_produce_listings;
CREATE POLICY rls_marketplace_produce_listings_isolation ON public.marketplace_produce_listings
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.marketplace_listing_media ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_marketplace_listing_media_isolation ON public.marketplace_listing_media;
CREATE POLICY rls_marketplace_listing_media_isolation ON public.marketplace_listing_media
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_studio_admin') THEN
    ALTER TABLE public.marketplace_produce_listings NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_listing_media NO FORCE ROW LEVEL SECURITY;
  ELSE
    ALTER TABLE public.marketplace_produce_listings FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.marketplace_listing_media FORCE ROW LEVEL SECURITY;
  END IF;
END
$$;

-- 5. LEAST-PRIVILEGE DML GRANTS FOR RUNTIME APP ROLE
GRANT SELECT, INSERT, UPDATE ON
  public.marketplace_produce_listings,
  public.marketplace_listing_media
TO argon_app_user;

-- 6. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS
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
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator reconciliation: %', p_table_name;
  END IF;

  IF p_table_name = 'tenants' THEN
    v_tenant_id := p_row_json->>'id';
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

-- 7. BUYER DISCOVERY READINESS FUNCTION (PUBLISHED-ONLY, ZERO PRIVATE PII)
CREATE OR REPLACE FUNCTION public.app_marketplace_discovery_published_listings(
  p_search VARCHAR DEFAULT NULL,
  p_crop_name VARCHAR DEFAULT NULL,
  p_quality_grade VARCHAR DEFAULT NULL,
  p_location VARCHAR DEFAULT NULL,
  p_unit VARCHAR DEFAULT NULL,
  p_min_price_inr NUMERIC DEFAULT NULL,
  p_max_price_inr NUMERIC DEFAULT NULL,
  p_available_on_date DATE DEFAULT NULL,
  p_limit INTEGER DEFAULT 25,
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
  harvest_date DATE,
  quality_grade VARCHAR,
  quality_declaration_type VARCHAR,
  quality_notes TEXT,
  available_quantity NUMERIC,
  unit VARCHAR,
  unit_dimension VARCHAR,
  normalized_base_milli BIGINT,
  reserved_base_milli BIGINT,
  minimum_order_quantity NUMERIC,
  minimum_order_unit VARCHAR,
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
  farm_public_display_id VARCHAR,
  plot_public_display_id VARCHAR,
  harvest_public_display_id VARCHAR,
  produce_lot_public_display_id VARCHAR,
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
    l.harvest_date,
    l.quality_grade,
    l.quality_declaration_type,
    l.quality_notes,
    l.available_quantity,
    l.unit,
    l.unit_dimension,
    l.normalized_base_milli,
    l.reserved_base_milli,
    l.minimum_order_quantity,
    l.minimum_order_unit,
    l.expected_price_inr,
    l.price_unit,
    l.normalized_price_per_kg_inr,
    l.pricing_mode,
    l.available_from_date,
    l.available_until_date,
    l.pickup_state_name,
    l.pickup_district_name,
    l.pickup_taluka_name,
    l.pickup_village_name,
    l.pickup_location_label,
    l.delivery_option,
    l.contact_preference,
    l.published_at,
    l.updated_at,
    f.public_display_id AS farm_public_display_id,
    p.public_display_id AS plot_public_display_id,
    h.public_display_id AS harvest_public_display_id,
    pl.public_display_id AS produce_lot_public_display_id,
    (
      SELECT COUNT(*)
      FROM public.marketplace_listing_media mlm
      WHERE mlm.tenant_id = l.tenant_id
        AND mlm.listing_id = l.id
        AND mlm.deleted_at IS NULL
    ) AS media_count
  FROM public.marketplace_produce_listings l
  INNER JOIN public.farms f
    ON f.tenant_id = l.tenant_id AND f.id = l.farm_id
  INNER JOIN public.plots p
    ON p.tenant_id = l.tenant_id AND p.id = l.plot_id
  INNER JOIN public.harvest_records h
    ON h.tenant_id = l.tenant_id AND h.id = l.harvest_id
  INNER JOIN public.produce_lots pl
    ON pl.tenant_id = l.tenant_id AND pl.id = l.produce_lot_id
  WHERE l.listing_status = 'PUBLISHED'
    AND l.deleted_at IS NULL
    AND (
      p_search IS NULL
      OR BTRIM(p_search) = ''
      OR l.display_title ILIKE '%' || BTRIM(p_search) || '%'
      OR l.crop_name ILIKE '%' || BTRIM(p_search) || '%'
      OR COALESCE(l.variety_seed_name, '') ILIKE '%' || BTRIM(p_search) || '%'
      OR COALESCE(l.description, '') ILIKE '%' || BTRIM(p_search) || '%'
      OR l.pickup_location_label ILIKE '%' || BTRIM(p_search) || '%'
    )
    AND (
      p_crop_name IS NULL
      OR BTRIM(p_crop_name) = ''
      OR l.crop_name ILIKE '%' || BTRIM(p_crop_name) || '%'
    )
    AND (
      p_quality_grade IS NULL
      OR BTRIM(p_quality_grade) = ''
      OR l.quality_grade = BTRIM(p_quality_grade)
    )
    AND (
      p_location IS NULL
      OR BTRIM(p_location) = ''
      OR l.pickup_location_label ILIKE '%' || BTRIM(p_location) || '%'
      OR COALESCE(l.pickup_district_name, '') ILIKE '%' || BTRIM(p_location) || '%'
      OR COALESCE(l.pickup_state_name, '') ILIKE '%' || BTRIM(p_location) || '%'
      OR COALESCE(l.pickup_village_name, '') ILIKE '%' || BTRIM(p_location) || '%'
    )
    AND (
      p_unit IS NULL
      OR BTRIM(p_unit) = ''
      OR l.unit = BTRIM(p_unit)
    )
    AND (
      p_min_price_inr IS NULL
      OR l.expected_price_inr >= p_min_price_inr
    )
    AND (
      p_max_price_inr IS NULL
      OR l.expected_price_inr <= p_max_price_inr
    )
    AND (
      p_available_on_date IS NULL
      OR (
        l.available_from_date <= p_available_on_date
        AND (l.available_until_date IS NULL OR l.available_until_date >= p_available_on_date)
      )
    )
  ORDER BY l.published_at DESC NULLS LAST, l.updated_at DESC
  LIMIT GREATEST(1, LEAST(100, COALESCE(p_limit, 25)))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.app_marketplace_discovery_published_listings(
  VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, NUMERIC, NUMERIC, DATE, INTEGER, INTEGER
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_marketplace_discovery_published_listings(
  VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, NUMERIC, NUMERIC, DATE, INTEGER, INTEGER
) TO argon_app_user;
