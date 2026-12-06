-- ============================================================================
-- Migration: 0008_gc03_identity_uniqueness_constraints_and_durable_blobs.sql
-- Work Unit: GC-03 (KrishiSetu Production Data Integrity, Identity & Validation)
-- @requires_postgis: false
-- Purpose:
--   1. Create global canonical mobile identity table (public.user_identities)
--      so one Indian mobile number (+91...) always maps to ONE canonical user_id
--      and public_display_id across all tenants and farms.
--   2. Update public.user_accounts constraints so the same canonical user_id and
--      public_display_id can participate in multiple tenant workspaces while
--      enforcing uniqueness of (tenant_id, phone_e164) and (tenant_id, id).
--   3. Create SECURITY DEFINER helpers for cross-tenant identity resolution and
--      cross-tenant authorized-farm lookup for multi-farm workers/servants.
--   4. Add database-level duplicate prevention constraints for worker assignments,
--      land parcel survey numbers, plot names, crop cycles, and photo SHA-256.
--   5. Create durable binary object storage table (public.storage_object_blobs)
--      so uploaded activity/harvest/lot photos are persisted inside PostgreSQL
--      as well as disk storage.
-- ============================================================================

-- 1. Global canonical mobile identity registry
CREATE TABLE IF NOT EXISTS public.user_identities (
  id UUID PRIMARY KEY,
  phone_e164 VARCHAR(16) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(160) NOT NULL,
  preferred_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (preferred_locale IN ('en', 'hi', 'mr')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_user_identities_phone_e164 CHECK (phone_e164 ~ '^\+91[6-9][0-9]{9}$')
);

GRANT SELECT, INSERT, UPDATE ON public.user_identities TO argon_app_user;

-- Backfill canonical identities from existing user_accounts (if any)
INSERT INTO public.user_identities (
  id,
  phone_e164,
  public_display_id,
  display_name,
  preferred_locale,
  created_at,
  updated_at
)
SELECT DISTINCT ON (phone_e164)
  id,
  phone_e164,
  public_display_id,
  display_name,
  preferred_locale,
  created_at,
  updated_at
FROM public.user_accounts
WHERE phone_e164 IS NOT NULL
  AND phone_e164 ~ '^\+91[6-9][0-9]{9}$'
ORDER BY phone_e164, created_at ASC
ON CONFLICT (phone_e164) DO NOTHING;

-- 2. Update public.user_accounts constraints to support cross-tenant canonical user_id
--    All foreign keys in the schema reference public.user_accounts(tenant_id, id)
--    via uq_user_accounts_tenant_id. Dropping the single-column user_accounts_pkey
--    and user_accounts_public_display_id_key allows the same canonical user_id
--    and public_display_id to exist across multiple farm-owner tenants.
ALTER TABLE public.user_accounts
  DROP CONSTRAINT IF EXISTS user_accounts_pkey;

ALTER TABLE public.user_accounts
  DROP CONSTRAINT IF EXISTS user_accounts_public_display_id_key;

ALTER TABLE public.user_accounts
  ADD CONSTRAINT user_accounts_pkey PRIMARY KEY (tenant_id, id);

ALTER TABLE public.user_accounts
  DROP CONSTRAINT IF EXISTS uq_user_accounts_tenant_public_display_id;

ALTER TABLE public.user_accounts
  ADD CONSTRAINT uq_user_accounts_tenant_public_display_id UNIQUE (tenant_id, public_display_id);

DROP INDEX IF EXISTS public.idx_user_accounts_phone_e164;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_accounts_tenant_phone
  ON public.user_accounts (tenant_id, phone_e164)
  WHERE phone_e164 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_accounts_phone_lookup
  ON public.user_accounts (phone_e164)
  WHERE phone_e164 IS NOT NULL;

-- 3. SECURITY DEFINER function: Resolve or create canonical user identity by phone_e164
CREATE OR REPLACE FUNCTION public.app_resolve_or_create_user_identity(
  p_phone_e164 VARCHAR,
  p_display_name VARCHAR DEFAULT NULL,
  p_preferred_locale VARCHAR DEFAULT 'en',
  p_allow_create BOOLEAN DEFAULT FALSE,
  p_id UUID DEFAULT NULL,
  p_public_display_id VARCHAR DEFAULT NULL
)
RETURNS TABLE (
  user_id UUID,
  identity_id UUID,
  phone_e164 VARCHAR,
  public_display_id VARCHAR,
  display_name VARCHAR,
  preferred_locale VARCHAR,
  was_created BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing RECORD;
BEGIN
  SELECT ui.id, ui.phone_e164, ui.public_display_id, ui.display_name, ui.preferred_locale
    INTO v_existing
  FROM public.user_identities ui
  WHERE ui.phone_e164 = p_phone_e164
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_existing.id,
      v_existing.id,
      v_existing.phone_e164::VARCHAR,
      v_existing.public_display_id::VARCHAR,
      v_existing.display_name::VARCHAR,
      v_existing.preferred_locale::VARCHAR,
      FALSE;
    RETURN;
  END IF;

  IF NOT p_allow_create THEN
    RETURN;
  END IF;

  INSERT INTO public.user_identities (
    id,
    phone_e164,
    public_display_id,
    display_name,
    preferred_locale
  )
  VALUES (
    p_id,
    p_phone_e164,
    p_public_display_id,
    COALESCE(NULLIF(BTRIM(p_display_name), ''), 'Farmer'),
    COALESCE(NULLIF(BTRIM(p_preferred_locale), ''), 'en')
  )
  ON CONFLICT ON CONSTRAINT user_identities_phone_e164_key DO UPDATE
    SET updated_at = clock_timestamp()
  RETURNING
    user_identities.id,
    user_identities.phone_e164::VARCHAR,
    user_identities.public_display_id::VARCHAR,
    user_identities.display_name::VARCHAR,
    user_identities.preferred_locale::VARCHAR,
    TRUE
  INTO v_existing;

  RETURN QUERY SELECT
    v_existing.id,
    v_existing.id,
    v_existing.phone_e164::VARCHAR,
    v_existing.public_display_id::VARCHAR,
    v_existing.display_name::VARCHAR,
    v_existing.preferred_locale::VARCHAR,
    TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.app_resolve_or_create_user_identity(VARCHAR, VARCHAR, VARCHAR, BOOLEAN, UUID, VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_resolve_or_create_user_identity(VARCHAR, VARCHAR, VARCHAR, BOOLEAN, UUID, VARCHAR) TO argon_app_user;

-- 4. SECURITY DEFINER function: Lookup all authorized farms across all workspaces for a mobile number
CREATE OR REPLACE FUNCTION public.app_lookup_authorized_farms_for_phone(p_phone_e164 VARCHAR)
RETURNS TABLE (
  farm_id UUID,
  tenant_id UUID,
  tenant_code VARCHAR,
  workspace_name VARCHAR,
  user_id UUID,
  user_display_name VARCHAR,
  public_display_id VARCHAR,
  membership_role VARCHAR,
  farm_code VARCHAR,
  farm_public_display_id VARCHAR,
  farm_name VARCHAR,
  owner_user_id UUID,
  owner_display_name VARCHAR,
  village_name VARCHAR,
  taluka_name VARCHAR,
  district_name VARCHAR,
  state_code VARCHAR,
  declared_area_hectares NUMERIC,
  computed_area_hectares NUMERIC,
  my_farm_role VARCHAR,
  can_access_operational_data BOOLEAN,
  can_manage_staff BOOLEAN,
  can_modify_parcels_and_plots BOOLEAN,
  can_record_activities BOOLEAN,
  can_view_financials BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    f.id AS farm_id,
    f.tenant_id AS tenant_id,
    t.tenant_code::VARCHAR AS tenant_code,
    t.display_name::VARCHAR AS workspace_name,
    ua.id AS user_id,
    ua.display_name::VARCHAR AS user_display_name,
    ua.public_display_id::VARCHAR AS public_display_id,
    tm.membership_role::VARCHAR AS membership_role,
    f.farm_code::VARCHAR AS farm_code,
    f.public_display_id::VARCHAR AS farm_public_display_id,
    f.display_alias::VARCHAR AS farm_name,
    COALESCE(f.primary_owner_user_id, f.primary_operator_user_id) AS owner_user_id,
    owner_u.display_name::VARCHAR AS owner_display_name,
    f.village_name::VARCHAR AS village_name,
    f.taluka_name::VARCHAR AS taluka_name,
    f.district_name::VARCHAR AS district_name,
    f.state_code::VARCHAR AS state_code,
    f.declared_area_hectares AS declared_area_hectares,
    f.computed_area_hectares AS computed_area_hectares,
    (CASE
      WHEN f.primary_owner_user_id = ua.id AND f.primary_operator_user_id = ua.id THEN 'LAND_OWNER'
      WHEN f.primary_operator_user_id = ua.id THEN 'FARM_OPERATOR'
      WHEN f.primary_owner_user_id = ua.id THEN 'LAND_OWNER'
      WHEN fma.assignment_role IS NOT NULL THEN fma.assignment_role
      ELSE tm.membership_role
    END)::VARCHAR AS my_farm_role,
    (CASE
      WHEN f.primary_operator_user_id = ua.id OR f.primary_owner_user_id = ua.id THEN TRUE
      WHEN fma.assignment_role IS NOT NULL THEN COALESCE(fma.can_access_operational_data, TRUE)
      ELSE COALESCE(lr.grants_operational_access, FALSE)
    END) AS can_access_operational_data,
    (CASE
      WHEN f.primary_operator_user_id = ua.id OR f.primary_owner_user_id = ua.id THEN TRUE
      ELSE FALSE
    END) AS can_manage_staff,
    (CASE
      WHEN f.primary_operator_user_id = ua.id OR f.primary_owner_user_id = ua.id THEN TRUE
      WHEN fma.assignment_role IS NOT NULL THEN COALESCE(fma.can_modify_parcels_and_plots, FALSE)
      ELSE FALSE
    END) AS can_modify_parcels_and_plots,
    (CASE
      WHEN f.primary_operator_user_id = ua.id OR f.primary_owner_user_id = ua.id THEN TRUE
      WHEN fma.assignment_role IS NOT NULL THEN COALESCE(fma.can_record_activities, FALSE)
      ELSE COALESCE(lr.grants_operational_access, FALSE)
    END) AS can_record_activities,
    (CASE
      WHEN f.primary_operator_user_id = ua.id OR f.primary_owner_user_id = ua.id THEN TRUE
      WHEN fma.assignment_role IS NOT NULL THEN COALESCE(fma.can_access_financial_data, FALSE)
      ELSE COALESCE(lr.grants_financial_access, FALSE)
    END) AS can_view_financials
  FROM public.user_accounts ua
  INNER JOIN public.tenant_memberships tm
    ON tm.tenant_id = ua.tenant_id
   AND tm.user_id = ua.id
   AND tm.status = 'ACTIVE'
  INNER JOIN public.tenants t
    ON t.id = ua.tenant_id
   AND t.status = 'ACTIVE'
  INNER JOIN public.farms f
    ON f.tenant_id = ua.tenant_id
   AND f.farm_status <> 'ARCHIVED'
  INNER JOIN public.user_accounts owner_u
    ON owner_u.tenant_id = f.tenant_id
   AND owner_u.id = COALESCE(f.primary_owner_user_id, f.primary_operator_user_id)
  LEFT JOIN LATERAL (
    SELECT
      a.assignment_role,
      a.can_access_operational_data,
      a.can_access_financial_data,
      a.can_modify_parcels_and_plots,
      a.can_record_activities
    FROM public.farm_management_assignments a
    WHERE a.tenant_id = f.tenant_id
      AND a.farm_id = f.id
      AND a.assigned_user_id = ua.id
      AND a.status = 'ACTIVE'
      AND a.revoked_at IS NULL
    ORDER BY a.valid_from DESC, a.created_at DESC
    LIMIT 1
  ) fma ON TRUE
  LEFT JOIN LATERAL (
    SELECT
      BOOL_OR(r.grants_operational_access) AS grants_operational_access,
      BOOL_OR(r.grants_financial_access) AS grants_financial_access,
      COUNT(*) AS rel_count
    FROM public.land_relationships r
    INNER JOIN public.land_parcels lp
      ON lp.tenant_id = r.tenant_id AND lp.id = r.land_parcel_id
    WHERE r.tenant_id = f.tenant_id
      AND lp.farm_id = f.id
      AND r.holder_user_id = ua.id
  ) lr ON TRUE
  WHERE ua.phone_e164 = p_phone_e164
    AND ua.account_lifecycle_status = 'ACTIVE'
    AND (
      f.primary_operator_user_id = ua.id
      OR f.primary_owner_user_id = ua.id
      OR fma.assignment_role IS NOT NULL
      OR COALESCE(lr.rel_count, 0) > 0
    )
  ORDER BY
    (CASE WHEN f.primary_operator_user_id = ua.id OR f.primary_owner_user_id = ua.id THEN 0 ELSE 1 END) ASC,
    f.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.app_lookup_authorized_farms_for_phone(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_lookup_authorized_farms_for_phone(VARCHAR) TO argon_app_user;

-- 5. Update app_lookup_authenticated_workspaces so workers whose all farm assignments in a tenant
--    were revoked do not remain authorized for that workspace unless they are primary owner/operator
--    or have zero farms in their own newly created workspace
CREATE OR REPLACE FUNCTION public.app_lookup_authenticated_workspaces(p_phone_e164 VARCHAR)
RETURNS TABLE (
  tenant_id UUID,
  tenant_code VARCHAR,
  workspace_name VARCHAR,
  primary_locale VARCHAR,
  user_id UUID,
  public_display_id VARCHAR,
  display_name VARCHAR,
  phone_e164 VARCHAR,
  membership_role VARCHAR,
  can_manage_farms BOOLEAN,
  can_manage_parcels BOOLEAN,
  can_manage_plots BOOLEAN,
  can_view_financials BOOLEAN,
  associated_farm_count BIGINT,
  primary_farm_name VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    t.id AS tenant_id,
    t.tenant_code,
    t.display_name AS workspace_name,
    t.primary_locale,
    ua.id AS user_id,
    ua.public_display_id,
    ua.display_name,
    ua.phone_e164,
    tm.membership_role,
    tm.can_manage_farms,
    tm.can_manage_parcels,
    tm.can_manage_plots,
    tm.can_view_financials,
    (
      SELECT COUNT(*)::BIGINT
      FROM public.farms f
      WHERE f.tenant_id = t.id
        AND f.farm_status <> 'ARCHIVED'
        AND (
          f.primary_operator_user_id = ua.id
          OR f.primary_owner_user_id = ua.id
          OR EXISTS (
            SELECT 1
            FROM public.farm_management_assignments fma
            WHERE fma.tenant_id = t.id
              AND fma.farm_id = f.id
              AND fma.assigned_user_id = ua.id
              AND fma.status = 'ACTIVE'
              AND fma.revoked_at IS NULL
          )
          OR EXISTS (
            SELECT 1
            FROM public.land_relationships lr
            INNER JOIN public.land_parcels lp
              ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
            WHERE lr.tenant_id = t.id
              AND lp.farm_id = f.id
              AND lr.holder_user_id = ua.id
          )
        )
    ) AS associated_farm_count,
    (
      SELECT f2.display_alias
      FROM public.farms f2
      WHERE f2.tenant_id = t.id
        AND f2.farm_status <> 'ARCHIVED'
        AND (
          f2.primary_operator_user_id = ua.id
          OR f2.primary_owner_user_id = ua.id
          OR EXISTS (
            SELECT 1
            FROM public.farm_management_assignments fma2
            WHERE fma2.tenant_id = t.id
              AND fma2.farm_id = f2.id
              AND fma2.assigned_user_id = ua.id
              AND fma2.status = 'ACTIVE'
              AND fma2.revoked_at IS NULL
          )
          OR EXISTS (
            SELECT 1
            FROM public.land_relationships lr2
            INNER JOIN public.land_parcels lp2
              ON lp2.tenant_id = lr2.tenant_id AND lp2.id = lr2.land_parcel_id
            WHERE lr2.tenant_id = t.id
              AND lp2.farm_id = f2.id
              AND lr2.holder_user_id = ua.id
          )
        )
      ORDER BY f2.created_at ASC
      LIMIT 1
    ) AS primary_farm_name
  FROM public.user_accounts ua
  INNER JOIN public.tenants t
    ON t.id = ua.tenant_id
  INNER JOIN public.tenant_memberships tm
    ON tm.tenant_id = ua.tenant_id AND tm.user_id = ua.id
  WHERE ua.phone_e164 = p_phone_e164
    AND ua.account_lifecycle_status = 'ACTIVE'
    AND t.status = 'ACTIVE'
    AND tm.status = 'ACTIVE'
  ORDER BY ua.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.app_lookup_authenticated_workspaces(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_lookup_authenticated_workspaces(VARCHAR) TO argon_app_user;

-- 6. Database-level duplicate prevention constraints & partial unique indexes

-- 6a. Deduplicate any pre-existing active farm_management_assignments for the same user+farm before creating index
UPDATE public.farm_management_assignments a
SET status = 'REVOKED',
    revoked_at = COALESCE(a.revoked_at, clock_timestamp()),
    updated_at = clock_timestamp()
WHERE a.status = 'ACTIVE'
  AND a.revoked_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.farm_management_assignments newer
    WHERE newer.tenant_id = a.tenant_id
      AND newer.farm_id = a.farm_id
      AND newer.assigned_user_id = a.assigned_user_id
      AND newer.status = 'ACTIVE'
      AND newer.revoked_at IS NULL
      AND (newer.created_at > a.created_at OR (newer.created_at = a.created_at AND newer.id > a.id))
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_farm_assignments_active_user
  ON public.farm_management_assignments (tenant_id, farm_id, assigned_user_id)
  WHERE status = 'ACTIVE' AND revoked_at IS NULL;

-- 6b. Unique active survey/gat number per farm and village
CREATE UNIQUE INDEX IF NOT EXISTS uq_land_parcels_farm_survey_active
  ON public.land_parcels (
    tenant_id,
    farm_id,
    UPPER(BTRIM(village_name)),
    UPPER(BTRIM(survey_gat_number))
  )
  WHERE lifecycle_status <> 'ARCHIVED';

-- 6c. Unique active plot name within the same parent parcel
CREATE UNIQUE INDEX IF NOT EXISTS uq_plots_parcel_name_active
  ON public.plots (
    tenant_id,
    land_parcel_id,
    UPPER(BTRIM(display_alias))
  )
  WHERE plot_status <> 'ARCHIVED';

-- 6d. Prevent duplicate active crop cycle on the same plot, and duplicate planned/active crop cycle submission
CREATE UNIQUE INDEX IF NOT EXISTS uq_crop_cycles_active_per_plot
  ON public.crop_cycles (tenant_id, plot_id)
  WHERE lifecycle_status = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS uq_crop_cycles_duplicate_submission
  ON public.crop_cycles (
    tenant_id,
    plot_id,
    UPPER(BTRIM(crop_name)),
    season,
    sowing_date
  )
  WHERE lifecycle_status IN ('PLANNED', 'ACTIVE');

-- 6e. Photo SHA-256 deduplication per harvest record and produce lot
CREATE UNIQUE INDEX IF NOT EXISTS uq_harvest_record_photos_harvest_sha256
  ON public.harvest_record_photos (tenant_id, harvest_id, sha256_checksum);

CREATE UNIQUE INDEX IF NOT EXISTS uq_produce_lot_photos_lot_sha256
  ON public.produce_lot_photos (tenant_id, produce_lot_id, sha256_checksum);

-- 7. Durable binary object storage table in PostgreSQL (persists actual image bytes across container resets)
CREATE TABLE IF NOT EXISTS public.storage_object_blobs (
  scoped_object_key VARCHAR(320) PRIMARY KEY,
  tenant_id UUID NOT NULL,
  bucket_name VARCHAR(128) NOT NULL,
  bucket_purpose VARCHAR(48) NOT NULL,
  object_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 20971520),
  sha256_checksum CHAR(64) NOT NULL,
  etag VARCHAR(64) NOT NULL,
  worm_compliance_locked BOOLEAN NOT NULL DEFAULT FALSE,
  worm_retain_until_epoch_ms BIGINT NULL,
  custom_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  binary_content BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_storage_object_blobs_tenant_key
  ON public.storage_object_blobs (tenant_id, object_key);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_object_blobs TO argon_app_user;
