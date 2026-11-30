# KrishiSetu PostgreSQL 16 + PostGIS 3.4 Migrations Directory (`PORT-02`)

**Work Unit**: `WU-P0-29` (Foundation Scaffolding) $\rightarrow$ `WU-P0-31` (Foundation Database Migrations)  
**Target Engine**: PostgreSQL 16.x + PostGIS 3.4 (`postgis`, `pgcrypto`)  
**Migration Standard**: Versioned, idempotent SQL migration files (`PORT-02`, zero cloud-proprietary extensions)

---

## 1. Role Separation Contract (`ADR-0002`, `CP-P0-001`)

All migrations executed from this directory must strictly observe two-role separation:

1. **`argon_migrator`** (`DB_MIGRATOR_URL`):
   - Schema owner and DDL execution role.
   - Executes table creation, PostGIS index creation, trigger definition, and `ENABLE ROW LEVEL SECURITY` / `FORCE ROW LEVEL SECURITY` statements.
   - Never used by the NestJS runtime application pool.
2. **`argon_app_user`** (`DB_APP_USER_URL`):
   - Strict least-privilege runtime application role (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`).
   - Subject to mandatory fail-closed Row-Level Security (`FORCE ROW LEVEL SECURITY`) on all tenant-scoped tables.

---

## 2. Verification Level Compatibility (`CP-GOV-001`)

| Level | Engine | Supported Migration Scope |
| :--- | :--- | :--- |
| **Level A** | In-process PostgreSQL 16 (`@electric-sql/pglite` WASM) | Pure relational DDL, `NOBYPASSRLS` role verification, fail-closed RLS policy enforcement, append-only hash-chain triggers, `NUMERIC(14,2)` precision constraints |
| **Level B** | Native `postgis/postgis:16-3.4-alpine` (Docker / GitHub Actions CI) | Full PostGIS 3.4 spatial DDL (`GEOGRAPHY(POLYGON, 4326)`), `ST_IsValid`, `ST_MakeValid`, `ST_Area` (`25.0 m²` floor), `ST_DWithin` (`50.0 m` anchor) |
