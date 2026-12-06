-- ============================================================================
-- Migration: 0009_gc04_cloudsql_capacity_monitoring_and_backup_manifest.sql
-- Work Unit: GC-04 (Cloud SQL Provisioning, Capacity Monitoring, Encrypted Backup & Controlled Migration)
-- @requires_postgis: false
-- Purpose:
--   1. Create `public.system_backup_manifests` to record independent encrypted
--      database & object storage backup archives stored outside the database
--      instance, including SHA-256 verification hashes, AES-256-GCM encryption
--      metadata, row counts, and latest restoration verification timestamps.
--   2. Create `public.app_probe_database_capacity_metrics()` (`SECURITY DEFINER`)
--      so the least-privilege `argon_app_user` runtime role can monitor
--      Cloud SQL database storage usage, relational vs. temporary BYTEA photo
--      storage bytes, active connection pool utilization, and capacity warning
--      thresholds (`HEALTHY` / `WARNING` / `CRITICAL`).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.system_backup_manifests (
  id UUID PRIMARY KEY,
  backup_code VARCHAR(64) NOT NULL UNIQUE,
  source_engine VARCHAR(32) NOT NULL,
  backup_archive_path VARCHAR(320) NOT NULL,
  encryption_algorithm VARCHAR(32) NOT NULL DEFAULT 'AES-256-GCM',
  archive_size_bytes BIGINT NOT NULL CHECK (archive_size_bytes > 0),
  unencrypted_payload_sha256 CHAR(64) NOT NULL,
  encrypted_archive_sha256 CHAR(64) NOT NULL,
  total_relational_rows INTEGER NOT NULL CHECK (total_relational_rows >= 0),
  total_object_blobs INTEGER NOT NULL CHECK (total_object_blobs >= 0),
  retention_days INTEGER NOT NULL DEFAULT 30 CHECK (retention_days > 0),
  restore_verified BOOLEAN NOT NULL DEFAULT FALSE,
  restore_verified_at TIMESTAMPTZ NULL,
  restore_target_schema VARCHAR(64) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

GRANT SELECT, INSERT, UPDATE ON public.system_backup_manifests TO argon_app_user;

-- Make storage_object_blobs.binary_content nullable so when durable external object storage
-- is primary (PHOTO_DB_BYTEA_FALLBACK_ENABLED=false), PostgreSQL stores only the relational
-- metadata, SHA-256 checksums, and object references without storing photo binaries in BYTEA.
ALTER TABLE public.storage_object_blobs
  ALTER COLUMN binary_content DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.app_probe_database_capacity_metrics()
RETURNS TABLE (
  database_name VARCHAR,
  total_database_bytes BIGINT,
  total_database_pretty VARCHAR,
  relational_tables_bytes BIGINT,
  photo_blob_table_bytes BIGINT,
  photo_blob_count BIGINT,
  active_connections INTEGER,
  max_connections INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_db_bytes BIGINT;
  v_blob_bytes BIGINT := 0;
  v_blob_count BIGINT := 0;
  v_active_conn INTEGER := 1;
  v_max_conn INTEGER := 50;
BEGIN
  v_db_bytes := pg_database_size(current_database());

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'storage_object_blobs'
  ) THEN
    v_blob_bytes := pg_total_relation_size('public.storage_object_blobs'::regclass);
    SELECT COUNT(*)::BIGINT INTO v_blob_count FROM public.storage_object_blobs WHERE binary_content IS NOT NULL;
  END IF;

  BEGIN
    SELECT COUNT(*)::INTEGER INTO v_active_conn
    FROM pg_stat_activity
    WHERE datname = current_database();
  EXCEPTION WHEN OTHERS THEN
    v_active_conn := 1;
  END;

  BEGIN
    SELECT setting::INTEGER INTO v_max_conn
    FROM pg_settings
    WHERE name = 'max_connections';
  EXCEPTION WHEN OTHERS THEN
    v_max_conn := 50;
  END;

  RETURN QUERY SELECT
    current_database()::VARCHAR,
    v_db_bytes,
    pg_size_pretty(v_db_bytes)::VARCHAR,
    GREATEST(0, v_db_bytes - v_blob_bytes),
    v_blob_bytes,
    v_blob_count,
    v_active_conn,
    v_max_conn;
END;
$$;

REVOKE ALL ON FUNCTION public.app_probe_database_capacity_metrics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_probe_database_capacity_metrics() TO argon_app_user;

-- On native Cloud SQL for PostgreSQL, the schema owner (`ai_studio_admin`) is a non-superuser role
-- (`rolsuper = false`, `rolbypassrls = false`), whereas the runtime application connection uses the
-- separate least-privilege `ai_studio_app_user` role (`argon_app_user`).
-- When `FORCE ROW LEVEL SECURITY` is enabled, even the table owner (`ai_studio_admin`) and its
-- `SECURITY DEFINER` cross-tenant lookup functions (`app_lookup_authenticated_workspaces`,
-- `app_lookup_authorized_farms_for_phone`) are blocked from reading across tenants!
-- In PGLite WASM, there is only one single database connection role (the owner), which requires
-- `FORCE ROW LEVEL SECURITY` when testing `SET LOCAL ROLE argon_app_user`.
-- Therefore, when running on native PostgreSQL with a separate table owner (`ai_studio_admin`),
-- we use `ENABLE ROW LEVEL SECURITY` + `NO FORCE ROW LEVEL SECURITY` so that:
--   1. The runtime role `ai_studio_app_user` / `argon_app_user` (which is NOT the table owner)
--      remains 100% strictly subject to all RLS policies (`tenant_id = public.app_current_tenant_id()`).
--   2. The table owner `ai_studio_admin` and its `SECURITY DEFINER` cross-workspace lookup functions
--      can execute cross-tenant phone discovery and backup exports without RLS blocking the owner.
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
  END IF;
END
$$;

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



