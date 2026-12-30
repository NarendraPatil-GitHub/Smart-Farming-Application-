-- =============================================================================
-- KrishiSetu GC-05.3 — Dedicated Read-Only Backup Role & Authoritative Export SQL
-- =============================================================================
-- OWNER APPROVAL REQUIRED — DO NOT EXECUTE AUTOMATICALLY IN PRODUCTION WITHOUT REVIEW.
--
-- Target database: cloud_sql_development_database (eng-xerocopy-tlczw:asia-south1:ai-studio-5ed25c43)
-- Execute as:      ai_studio_admin (owner of all 125 public tables; member of cloudsqlsuperuser)
--
-- SECURITY ARCHITECTURE & WHY THIS PATTERN IS USED:
-- 1. Cloud SQL PostgreSQL does NOT allow customer roles (including cloudsqlsuperuser /
--    ai_studio_admin) to grant BYPASSRLS (only Google-managed cloudsqladmin has rolbypassrls).
-- 2. Application runtime role `ai_studio_app_user` MUST NEVER receive BYPASSRLS,
--    table ownership, or EXECUTE privileges on any cross-tenant backup function.
-- 3. Instead, we create a dedicated, login-capable, read-only role `krishisetu_backup_reader`
--    (NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS) with zero write privileges,
--    paired with TWO `ai_studio_admin`-owned `SECURITY DEFINER` read-only functions:
--      - `public.app_backup_export_table_rows(p_table_name TEXT)`
--      - `public.app_backup_authoritative_table_counts(p_table_names TEXT[])`
-- 4. Because `ai_studio_admin` owns all 125 `public` tables:
--      - On the 13 non-RLS tables and 97 RLS tables (`relforcerowsecurity = false`,
--        including `tenants`, `farm_activities`, and `marketplace_provider_settlement_reports`
--        whose policy is `USING (false)`), table-owner `SECURITY DEFINER` executes an
--        authoritative full-table scan inside the caller's REPEATABLE READ READ ONLY snapshot.
--      - On the 15 `FORCE ROW LEVEL SECURITY` tables (`relforcerowsecurity = true`, GC-17
--        subscriptions + GC-18 disputes/returns), the function iterates `SELECT id FROM public.tenants`
--        inside PL/pgSQL, setting `set_config('app.current_tenant_id', v_tid::TEXT, true)` before
--        each dynamic `EXECUTE`, so STABLE `app_current_tenant_id()` evaluates freshly per tenant
--        within the SAME single MVCC transaction snapshot.
-- 5. Both functions enforce `SET search_path = pg_catalog, public`, strict identifier validation,
--    and explicit `REVOKE ALL ... FROM PUBLIC, ai_studio_app_user, argon_app_user`.
-- =============================================================================

BEGIN;

-- 1. Create dedicated read-only backup role (replace placeholder password before executing)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'krishisetu_backup_reader') THEN
    CREATE ROLE krishisetu_backup_reader
      LOGIN
      PASSWORD 'REPLACE_WITH_OWNER_GENERATED_32_CHAR_RANDOM_PASSWORD'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      NOBYPASSRLS;
  END IF;
END;
$$;

-- 2. Enforce strictly read-only session defaults and minimal metadata/blob SELECT privileges
ALTER ROLE krishisetu_backup_reader SET default_transaction_read_only = on;

GRANT CONNECT ON DATABASE cloud_sql_development_database TO krishisetu_backup_reader;
GRANT USAGE ON SCHEMA public TO krishisetu_backup_reader;
GRANT SELECT ON TABLE public.schema_migrations TO krishisetu_backup_reader;
GRANT SELECT ON TABLE public.storage_object_blobs TO krishisetu_backup_reader;

-- Explicitly ensure zero write permissions anywhere in public
REVOKE CREATE ON SCHEMA public FROM krishisetu_backup_reader;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM krishisetu_backup_reader;

-- 3. Authoritative cross-tenant read-only row exporter (owned by ai_studio_admin)
-- Signature matches DatabaseFoundationService.exportConsistentFullSnapshotForBackup():
--   public.app_backup_export_table_rows(character varying) -> TABLE(row_json JSONB)
CREATE OR REPLACE FUNCTION public.app_backup_export_table_rows(p_table_name VARCHAR)
RETURNS TABLE (row_json JSONB)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_relrowsecurity BOOLEAN;
  v_relforcerowsecurity BOOLEAN;
  v_tid UUID;
BEGIN
  IF p_table_name IS NULL OR p_table_name !~ '^[a-z_][a-z0-9_]*$' THEN
    RAISE EXCEPTION 'ERR_BACKUP_INVALID_TABLE_NAME: Invalid table identifier "%"', p_table_name;
  END IF;

  -- Block export of backup metadata tables via this helper
  IF p_table_name IN (
    'system_backup_manifests',
    'external_backup_archives',
    'scheduled_backup_executions',
    'backup_failure_alerts'
  ) THEN
    RAISE EXCEPTION 'ERR_BACKUP_FORBIDDEN_TABLE: Table "%" is excluded from domain export', p_table_name;
  END IF;

  SELECT c.relrowsecurity, c.relforcerowsecurity
    INTO v_relrowsecurity, v_relforcerowsecurity
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = p_table_name
    AND c.relkind = 'r';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ERR_BACKUP_TABLE_NOT_FOUND: Table public.% does not exist', p_table_name;
  END IF;

  -- Direct owner scan for non-RLS tables and non-forced RLS tables (includes tenants,
  -- farm_activities including historical orphan rows, and marketplace_provider_settlement_reports)
  IF NOT v_relrowsecurity OR NOT v_relforcerowsecurity THEN
    RETURN QUERY EXECUTE format('SELECT to_jsonb(t) AS row_json FROM public.%I t', p_table_name);
    RETURN;
  END IF;

  -- FORCE ROW LEVEL SECURITY tables: iterate every tenant inside caller's REPEATABLE READ snapshot
  FOR v_tid IN SELECT id FROM public.tenants ORDER BY id ASC LOOP
    PERFORM pg_catalog.set_config('app.current_tenant_id', v_tid::TEXT, true);
    RETURN QUERY EXECUTE format('SELECT to_jsonb(t) AS row_json FROM public.%I t', p_table_name);
  END LOOP;
  PERFORM pg_catalog.set_config('app.current_tenant_id', '', true);
END;
$$;

-- 4. Authoritative cross-tenant row counter for fail-closed reconciliation (owned by ai_studio_admin)
-- Signature matches DatabaseFoundationService.exportConsistentFullSnapshotForBackup():
--   public.app_backup_authoritative_table_counts() -> TABLE(table_name TEXT, authoritative_count BIGINT)
CREATE OR REPLACE FUNCTION public.app_backup_authoritative_table_counts()
RETURNS TABLE (
  table_name TEXT,
  authoritative_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rec RECORD;
  v_cnt BIGINT;
  v_sub BIGINT;
  v_tid UUID;
BEGIN
  FOR v_rec IN
    SELECT
      c.relname::TEXT AS tbl_name,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname NOT IN (
        'schema_migrations',
        'storage_object_blobs',
        'system_backup_manifests',
        'external_backup_archives',
        'scheduled_backup_executions',
        'backup_failure_alerts',
        'spatial_ref_sys'
      )
    ORDER BY c.relname ASC
  LOOP
    IF NOT v_rec.rls_enabled OR NOT v_rec.rls_forced THEN
      EXECUTE format('SELECT COUNT(*)::BIGINT FROM public.%I', v_rec.tbl_name) INTO v_cnt;
    ELSE
      v_cnt := 0;
      FOR v_tid IN SELECT id FROM public.tenants ORDER BY id ASC LOOP
        PERFORM pg_catalog.set_config('app.current_tenant_id', v_tid::TEXT, true);
        EXECUTE format('SELECT COUNT(*)::BIGINT FROM public.%I', v_rec.tbl_name) INTO v_sub;
        v_cnt := v_cnt + COALESCE(v_sub, 0);
      END LOOP;
      PERFORM pg_catalog.set_config('app.current_tenant_id', '', true);
    END IF;

    table_name := v_rec.tbl_name;
    authoritative_count := v_cnt;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- 5. Lock down EXECUTE privileges strictly to krishisetu_backup_reader (NEVER ai_studio_app_user)
REVOKE ALL ON FUNCTION public.app_backup_export_table_rows(VARCHAR)
  FROM PUBLIC, ai_studio_app_user, argon_app_user;
REVOKE ALL ON FUNCTION public.app_backup_authoritative_table_counts()
  FROM PUBLIC, ai_studio_app_user, argon_app_user;

GRANT EXECUTE ON FUNCTION public.app_backup_export_table_rows(VARCHAR)
  TO krishisetu_backup_reader;
GRANT EXECUTE ON FUNCTION public.app_backup_authoritative_table_counts()
  TO krishisetu_backup_reader;

COMMIT;

-- =============================================================================
-- POST-PROVISIONING VERIFICATION QUERIES (read-only)
-- =============================================================================
-- 1. Confirm role privileges:
--    SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
--    FROM pg_roles
--    WHERE rolname IN ('ai_studio_app_user', 'ai_studio_admin', 'krishisetu_backup_reader');
--
-- 2. Confirm ai_studio_app_user CANNOT call the backup functions:
--    SELECT has_function_privilege('ai_studio_app_user', 'public.app_backup_export_table_rows(character varying)', 'EXECUTE') AS app_can_export,
--           has_function_privilege('krishisetu_backup_reader', 'public.app_backup_export_table_rows(character varying)', 'EXECUTE') AS reader_can_export,
--           has_function_privilege('ai_studio_app_user', 'public.app_backup_authoritative_table_counts()', 'EXECUTE') AS app_can_count,
--           has_function_privilege('krishisetu_backup_reader', 'public.app_backup_authoritative_table_counts()', 'EXECUTE') AS reader_can_count;
--    -- Expected: app_can_export = false, reader_can_export = true, app_can_count = false, reader_can_count = true
-- =============================================================================
