-- ============================================================================
-- KRISHISETU (ARGON) — POSTGRESQL 16 + POSTGIS 3.4 INITIALIZATION (WU-P0-29)
-- Enforces REQ-P0-DB-001..003 & ADR-0002 / ADR-0003:
--   1. Enables native PostGIS 3.4 and pgcrypto extensions.
--   2. Creates schema migration role `argon_migrator`.
--   3. Creates least-privilege runtime role `argon_app_user` with strict
--      `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argon_migrator') THEN
    CREATE ROLE argon_migrator WITH
      LOGIN
      PASSWORD 'local_dev_migrator_only'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'argon_app_user') THEN
    CREATE ROLE argon_app_user WITH
      LOGIN
      PASSWORD 'local_dev_app_user_only'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE krishisetu_dev TO argon_migrator;
GRANT CONNECT ON DATABASE krishisetu_dev TO argon_app_user;
GRANT USAGE, CREATE ON SCHEMA public TO argon_migrator;
GRANT USAGE ON SCHEMA public TO argon_app_user;

-- Ensure tables created by argon_migrator grant base DML (subject to FORCE ROW LEVEL SECURITY) to argon_app_user
ALTER DEFAULT PRIVILEGES FOR ROLE argon_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO argon_app_user;

ALTER DEFAULT PRIVILEGES FOR ROLE argon_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO argon_app_user;
