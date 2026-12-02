-- ============================================================================
-- MIGRATION: 0006_gc01_auth_sessions_and_workspaces.sql
-- Work Unit: GC-01 (Farmer App Gap Closure: Auth, Persistence, Switching, Validation, Voice & PWA)
-- @requires_postgis: false
-- Purpose:
--   1. Create `public.auth_sessions` to persist authenticated farmer sessions,
--      token SHA-256 hashes, active workspace context (`active_tenant_id`, `active_user_id`),
--      session expiry (`expires_at`), and explicit logout revocation (`revoked_at`).
--   2. Create `public.app_lookup_authenticated_workspaces(p_phone_e164 VARCHAR)`
--      (`SECURITY DEFINER` with `SET search_path = public, pg_temp`) so an
--      authenticated farmer can discover and switch only among workspaces where
--      their verified phone number holds an ACTIVE `user_accounts` and
--      `tenant_memberships` record, while keeping `FORCE ROW LEVEL SECURITY`
--      strictly enforced on all tenant tables.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.auth_sessions (
  id UUID PRIMARY KEY,
  token_hash_sha256 CHAR(64) NOT NULL UNIQUE,
  phone_e164 VARCHAR(16) NOT NULL
    CHECK (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  active_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  active_user_id UUID NOT NULL,
  client_device_fingerprint VARCHAR(128) NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_verified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  revoked_at TIMESTAMPTZ NULL,
  revoked_reason VARCHAR(64) NULL,
  CONSTRAINT fk_auth_sessions_active_user
    FOREIGN KEY (active_tenant_id, active_user_id)
    REFERENCES public.user_accounts(tenant_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_phone_active
  ON public.auth_sessions (phone_e164, revoked_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_tenant_user
  ON public.auth_sessions (active_tenant_id, active_user_id);

-- Scoped cross-workspace membership lookup for a verified phone number
CREATE OR REPLACE FUNCTION public.app_lookup_authenticated_workspaces(
  p_phone_e164 VARCHAR
)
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
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    t.id AS tenant_id,
    t.tenant_code AS tenant_code,
    t.display_name AS workspace_name,
    t.primary_locale AS primary_locale,
    u.id AS user_id,
    u.public_display_id AS public_display_id,
    u.display_name AS display_name,
    u.phone_e164 AS phone_e164,
    tm.membership_role AS membership_role,
    tm.can_manage_farms AS can_manage_farms,
    tm.can_manage_parcels AS can_manage_parcels,
    tm.can_manage_plots AS can_manage_plots,
    tm.can_view_financials AS can_view_financials,
    (
      SELECT COUNT(*)
      FROM public.farms f
      WHERE f.tenant_id = t.id AND f.farm_status <> 'ARCHIVED'
    ) AS associated_farm_count,
    (
      SELECT f2.display_alias
      FROM public.farms f2
      WHERE f2.tenant_id = t.id AND f2.farm_status <> 'ARCHIVED'
      ORDER BY f2.created_at ASC
      LIMIT 1
    ) AS primary_farm_name
  FROM public.user_accounts u
  INNER JOIN public.tenants t
    ON t.id = u.tenant_id
  INNER JOIN public.tenant_memberships tm
    ON tm.tenant_id = u.tenant_id AND tm.user_id = u.id
  WHERE u.phone_e164 = p_phone_e164
    AND u.account_lifecycle_status = 'ACTIVE'
    AND t.status = 'ACTIVE'
    AND tm.status = 'ACTIVE'
  ORDER BY tm.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.app_lookup_authenticated_workspaces(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_lookup_authenticated_workspaces(VARCHAR) TO argon_app_user;

GRANT SELECT, INSERT, UPDATE ON public.auth_sessions TO argon_app_user;
