-- ============================================================================
-- Migration: 0007_gc02_farm_staffing_and_photo_idempotency.sql
-- Work Unit: GC-02 (Farmer Access, Farm Staffing & UX Reliability)
-- Purpose:
--   1. Expand role constraints on user_accounts, tenant_memberships, and
--      farm_management_assignments to include FAMILY_MEMBER alongside
--      LAND_OWNER, FARM_OPERATOR, FARM_MANAGER, WORKER, and VIEWER.
--   2. Add staffing metadata columns (can_record_activities, assigned_by_user_id,
--      relationship_label, updated_at) to public.farm_management_assignments.
--   3. Enforce idempotent photo storage deduplication on
--      public.farm_activity_photos (tenant_id, farm_activity_id, sha256_checksum).
--   4. Update public.app_lookup_authenticated_workspaces(p_phone_e164) so
--      associated_farm_count and primary_farm_name reflect only the farms that
--      the authenticated user is authorized to access (owner, operator, active
--      farm assignment, or land relationship).
-- ============================================================================

-- 1. Safely update role CHECK constraints to include 'FAMILY_MEMBER'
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

  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.farm_management_assignments'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%assignment_role%'
  LOOP
    EXECUTE format('ALTER TABLE public.farm_management_assignments DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.user_accounts
  ADD CONSTRAINT chk_user_accounts_primary_role
  CHECK (primary_role IN ('LAND_OWNER', 'FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER'));

ALTER TABLE public.tenant_memberships
  ADD CONSTRAINT chk_tenant_memberships_role
  CHECK (membership_role IN ('LAND_OWNER', 'FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER'));

ALTER TABLE public.farm_management_assignments
  ADD CONSTRAINT chk_farm_management_assignments_role
  CHECK (assignment_role IN ('FARM_OPERATOR', 'FAMILY_MEMBER', 'FARM_MANAGER', 'WORKER', 'VIEWER'));

-- 2. Add staffing capability & audit columns to farm_management_assignments
ALTER TABLE public.farm_management_assignments
  ADD COLUMN IF NOT EXISTS can_record_activities BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS assigned_by_user_id UUID NULL,
  ADD COLUMN IF NOT EXISTS relationship_label VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();

CREATE INDEX IF NOT EXISTS idx_farm_mgmt_tenant_user_active
  ON public.farm_management_assignments (tenant_id, assigned_user_id, status);

-- 3. Deduplicate any existing duplicate activity photos before adding unique index
DELETE FROM public.farm_activity_photos a
USING public.farm_activity_photos b
WHERE a.tenant_id = b.tenant_id
  AND a.farm_activity_id = b.farm_activity_id
  AND a.sha256_checksum = b.sha256_checksum
  AND a.created_at > b.created_at
  AND a.id <> b.id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_farm_activity_photos_activity_sha256
  ON public.farm_activity_photos (tenant_id, farm_activity_id, sha256_checksum);

-- 4. Update workspace discovery function to count only farms the user is authorized to access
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

GRANT EXECUTE ON FUNCTION public.app_lookup_authenticated_workspaces(VARCHAR) TO argon_app_user;
GRANT SELECT, INSERT, UPDATE ON public.farm_management_assignments TO argon_app_user;
