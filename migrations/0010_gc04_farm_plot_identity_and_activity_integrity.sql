-- ============================================================================
-- Migration: 0010_gc04_farm_plot_identity_and_activity_integrity.sql
-- Work Unit: GC-04 (Farm, Plot & Identity Data Integrity)
-- @requires_postgis: false
-- Description:
--   1. Safely normalizes existing Indian mobile numbers in user_identities,
--      user_accounts, and auth_sessions to canonical E.164 (+91XXXXXXXXXX)
--      when no conflicting canonical record exists.
--   2. Adds canonical E.164 format check constraints on public.user_identities
--      and public.user_accounts.
--   3. Adds check constraint on public.farms rejecting empty or numeric-only
--      display_alias values.
--   4. Replaces uq_plots_parcel_name_active with a normalized case-insensitive,
--      whitespace-collapsed partial unique expression index on public.plots:
--      (tenant_id, land_parcel_id, LOWER(REGEXP_REPLACE(BTRIM(display_alias), '\s+', ' ', 'g')))
--      WHERE plot_status <> 'ARCHIVED'.
--   5. Adds activity_scope ('PLOT_SPECIFIC' | 'FARM_WIDE') and makes
--      land_parcel_id, plot_id, and crop_cycle_id nullable on
--      public.farm_activities to support both plot-specific and farm-wide
--      farming activities.
--   6. Re-asserts ENABLE ROW LEVEL SECURITY and FORCE ROW LEVEL SECURITY on
--      all 17 tenant-isolated tables.
-- ============================================================================

-- 1. Safely normalize non-canonical Indian mobile numbers where no collision exists
UPDATE public.user_identities ui
SET phone_e164 = '+91' || REGEXP_REPLACE(
      REGEXP_REPLACE(ui.phone_e164, '[\s\-]+', '', 'g'),
      '^(?:\+91|91|0)?([6-9][0-9]{9})$',
      '\1'
    ),
    updated_at = clock_timestamp()
WHERE ui.phone_e164 !~ '^\+91[6-9][0-9]{9}$'
  AND REGEXP_REPLACE(ui.phone_e164, '[\s\-]+', '', 'g') ~ '^(?:\+91|91|0)?[6-9][0-9]{9}$'
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_identities existing
    WHERE existing.id <> ui.id
      AND existing.phone_e164 = '+91' || REGEXP_REPLACE(
        REGEXP_REPLACE(ui.phone_e164, '[\s\-]+', '', 'g'),
        '^(?:\+91|91|0)?([6-9][0-9]{9})$',
        '\1'
      )
  );

UPDATE public.user_accounts ua
SET phone_e164 = '+91' || REGEXP_REPLACE(
      REGEXP_REPLACE(ua.phone_e164, '[\s\-]+', '', 'g'),
      '^(?:\+91|91|0)?([6-9][0-9]{9})$',
      '\1'
    ),
    updated_at = clock_timestamp()
WHERE ua.phone_e164 IS NOT NULL
  AND ua.phone_e164 !~ '^\+91[6-9][0-9]{9}$'
  AND REGEXP_REPLACE(ua.phone_e164, '[\s\-]+', '', 'g') ~ '^(?:\+91|91|0)?[6-9][0-9]{9}$'
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_accounts existing
    WHERE existing.tenant_id = ua.tenant_id
      AND existing.id <> ua.id
      AND existing.phone_e164 = '+91' || REGEXP_REPLACE(
        REGEXP_REPLACE(ua.phone_e164, '[\s\-]+', '', 'g'),
        '^(?:\+91|91|0)?([6-9][0-9]{9})$',
        '\1'
      )
  );

UPDATE public.auth_sessions s
SET phone_e164 = '+91' || REGEXP_REPLACE(
      REGEXP_REPLACE(s.phone_e164, '[\s\-]+', '', 'g'),
      '^(?:\+91|91|0)?([6-9][0-9]{9})$',
      '\1'
    )
WHERE s.phone_e164 !~ '^\+91[6-9][0-9]{9}$'
  AND REGEXP_REPLACE(s.phone_e164, '[\s\-]+', '', 'g') ~ '^(?:\+91|91|0)?[6-9][0-9]{9}$';

-- 2. Enforce canonical Indian E.164 mobile identity constraint on user_identities & user_accounts
ALTER TABLE public.user_identities
  DROP CONSTRAINT IF EXISTS chk_user_identities_canonical_indian_e164;

ALTER TABLE public.user_identities
  ADD CONSTRAINT chk_user_identities_canonical_indian_e164
  CHECK (phone_e164 ~ '^\+91[6-9][0-9]{9}$');

ALTER TABLE public.user_accounts
  DROP CONSTRAINT IF EXISTS chk_user_accounts_canonical_indian_e164;

ALTER TABLE public.user_accounts
  ADD CONSTRAINT chk_user_accounts_canonical_indian_e164
  CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+91[6-9][0-9]{9}$');

-- 3. Enforce non-empty and non-numeric-only farm display_alias on public.farms
UPDATE public.farms
SET display_alias = 'Farm ' || BTRIM(display_alias)
WHERE BTRIM(display_alias) ~ '^[0-9[:space:][:punct:]]+$';

ALTER TABLE public.farms
  DROP CONSTRAINT IF EXISTS chk_farms_display_alias_not_numeric_only;

ALTER TABLE public.farms
  ADD CONSTRAINT chk_farms_display_alias_not_numeric_only
  CHECK (
    BTRIM(display_alias) <> ''
    AND BTRIM(display_alias) !~ '^[0-9[:space:][:punct:]]+$'
  );

-- 4. Normalized case-insensitive, whitespace-collapsed partial unique index on plots
DROP INDEX IF EXISTS public.uq_plots_parcel_name_active;

CREATE UNIQUE INDEX uq_plots_parcel_name_active
  ON public.plots (
    tenant_id,
    land_parcel_id,
    LOWER(REGEXP_REPLACE(BTRIM(display_alias), '\s+', ' ', 'g'))
  )
  WHERE plot_status <> 'ARCHIVED';

-- 5. Support both PLOT_SPECIFIC and FARM_WIDE activities in public.farm_activities
ALTER TABLE public.farm_activities
  ALTER COLUMN land_parcel_id DROP NOT NULL;

ALTER TABLE public.farm_activities
  ALTER COLUMN plot_id DROP NOT NULL;

ALTER TABLE public.farm_activities
  ALTER COLUMN crop_cycle_id DROP NOT NULL;

ALTER TABLE public.farm_activities
  ADD COLUMN IF NOT EXISTS activity_scope VARCHAR(24) NOT NULL DEFAULT 'PLOT_SPECIFIC';

UPDATE public.farm_activities
SET activity_scope = CASE
  WHEN plot_id IS NULL THEN 'FARM_WIDE'
  ELSE 'PLOT_SPECIFIC'
END
WHERE activity_scope IS NULL
   OR (plot_id IS NULL AND activity_scope <> 'FARM_WIDE');

ALTER TABLE public.farm_activities
  DROP CONSTRAINT IF EXISTS chk_farm_activities_scope_valid;

ALTER TABLE public.farm_activities
  ADD CONSTRAINT chk_farm_activities_scope_valid
  CHECK (
    activity_scope IN ('PLOT_SPECIFIC', 'FARM_WIDE')
    AND (
      (activity_scope = 'FARM_WIDE' AND plot_id IS NULL AND crop_cycle_id IS NULL)
      OR (activity_scope = 'PLOT_SPECIFIC' AND plot_id IS NOT NULL)
    )
  );

CREATE INDEX IF NOT EXISTS idx_farm_activities_tenant_farm_scope_date
  ON public.farm_activities (tenant_id, farm_id, activity_scope, activity_date DESC);

CREATE INDEX IF NOT EXISTS idx_farm_activities_tenant_plot_date_full
  ON public.farm_activities (tenant_id, plot_id, activity_date DESC, activity_at DESC);

-- 6. Re-assert ENABLE ROW LEVEL SECURITY on all 17 tenant-isolated tables
--    (with NO FORCE ROW LEVEL SECURITY on Cloud SQL where ai_studio_admin is a non-superuser table owner,
--     and FORCE ROW LEVEL SECURITY on single-role PGLite WASM)
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_management_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.land_parcels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.land_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crop_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_activity_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.harvest_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.harvest_record_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_lot_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.domain_audit_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ai_studio_admin') THEN
    ALTER TABLE public.tenants NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.tenant_entitlements NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.user_accounts NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.tenant_memberships NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farms NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farm_management_assignments NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.land_parcels NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.land_relationships NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.plots NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.crop_cycles NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farm_activities NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farm_activity_photos NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.harvest_records NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.harvest_record_photos NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.produce_lots NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.produce_lot_photos NO FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.domain_audit_events NO FORCE ROW LEVEL SECURITY;
  ELSE
    ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.tenant_entitlements FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.user_accounts FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farms FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farm_management_assignments FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.land_parcels FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.land_relationships FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.plots FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.crop_cycles FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farm_activities FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.farm_activity_photos FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.harvest_records FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.harvest_record_photos FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.produce_lots FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.produce_lot_photos FORCE ROW LEVEL SECURITY;
    ALTER TABLE public.domain_audit_events FORCE ROW LEVEL SECURITY;
  END IF;
END
$$;
