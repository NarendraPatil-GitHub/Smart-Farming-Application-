-- ============================================================================
-- MIGRATION: 0001_foundation_roles_and_rls_latch.sql
-- Work Unit: WU-P0-29 (Phase 0 Gate 3 Foundation Initialization)
-- @requires_postgis: false
-- Purpose:
--   1. Ensure least-privilege roles `argon_migrator` and `argon_app_user`
--      (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`) exist across both
--      Level A (PGLite WASM) and Level B/D (Native PostgreSQL 16 + PostGIS 3.4).
--   2. Install `app_current_tenant_id()` and the single-bind transaction latch
--      `app_bind_tenant_context(p_tenant_id UUID)` (SEC-RLS-005 / ADR-0002),
--      which prevents mid-transaction tenant context switching.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argon_migrator') THEN
    CREATE ROLE argon_migrator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argon_app_user') THEN
    CREATE ROLE argon_app_user NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO argon_migrator;
GRANT USAGE ON SCHEMA public TO argon_app_user;

-- Safe helper returning the currently bound tenant UUID or NULL if unbound (fail-closed)
CREATE OR REPLACE FUNCTION public.app_current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::UUID;
$$;

-- SEC-RLS-005 Single-Bind Transaction Latch:
-- Binds `app.current_tenant_id` for the current transaction (`is_local = true`).
-- Once latched in a transaction, any attempt to bind a different tenant UUID
-- raises SQLSTATE 42501 (`ERR_TENANT_CONTEXT_REBIND_FORBIDDEN`).
CREATE OR REPLACE FUNCTION public.app_bind_tenant_context(p_tenant_id UUID)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_latched TEXT;
  v_existing_tenant TEXT;
BEGIN
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'ERR_TENANT_CONTEXT_REQUIRED: Tenant UUID cannot be NULL when binding transaction context.'
      USING ERRCODE = '22023';
  END IF;

  v_latched := COALESCE(current_setting('app.tenant_context_latched', true), '');
  v_existing_tenant := COALESCE(current_setting('app.current_tenant_id', true), '');

  IF v_latched = 'true' AND v_existing_tenant <> '' AND v_existing_tenant <> p_tenant_id::TEXT THEN
    RAISE EXCEPTION 'ERR_TENANT_CONTEXT_REBIND_FORBIDDEN: Transaction is already latched to tenant % and cannot switch to tenant %.',
      v_existing_tenant, p_tenant_id::TEXT
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('app.current_tenant_id', p_tenant_id::TEXT, true);
  PERFORM set_config('app.tenant_context_latched', 'true', true);

  RETURN p_tenant_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.app_current_tenant_id() TO argon_app_user;
GRANT EXECUTE ON FUNCTION public.app_bind_tenant_context(UUID) TO argon_app_user;
