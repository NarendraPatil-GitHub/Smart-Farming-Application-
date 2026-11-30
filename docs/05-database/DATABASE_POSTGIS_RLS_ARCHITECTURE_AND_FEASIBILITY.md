# PostgreSQL, PostGIS & RLS Empirical Feasibility Assessment and Database Architecture

- **Document ID**: `DOC-DB-001`
- **Title**: Evidence-Based PostgreSQL, PostGIS & Row-Level Security (RLS) Feasibility Report, Role Separation & Schema/RLS Catalog
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 3 — Cloud, Database & Multi-Tenant Architect
- **Reviewer Agent**: Agent 8 (Independent QA) & Agent 9 (Security)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-06`, `WU-P0-07`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-DB-001`, `REQ-P0-DB-002`, `REQ-P0-DB-003`, `REQ-P0-DB-004`, `REQ-P0-DOM-002`, `REQ-P0-DOM-003`
- **Related ADRs**: `ADR-0002`, `ADR-0003`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Database & Feasibility Baseline)`

---

## 1. Evidence-Based PostgreSQL, PostGIS & RLS Feasibility Assessment (Owner Condition #3)

In accordance with Section 3 of the Project Owner's Conditional Authorization (*"Before selecting PGLite or any alternative, perform an evidence-based feasibility assessment. Validate actual PostgreSQL execution, required PostGIS extension support, spatial functions, database-level RLS, non-superuser role behaviour, FORCE ROW LEVEL SECURITY, tenant-context binding and the required isolation tests. Do not assume PGLite supports all required PostGIS capabilities"*), we executed direct runtime probes inside the active environment.

### 1.1 Empirical Findings from Container & Package Inspection

| Probe Dimension | Empirical Inspection Result | Technical Implication |
| :--- | :--- | :--- |
| **OS & Kernel Runtime** | `Linux 4.19.0-gvisor #1 SMP x86_64` running `Debian GNU/Linux 12 (bookworm)` as `uid=0(root)` | Google gVisor sandboxed container; `/usr/bin/apt-get` and `/usr/bin/dpkg` are present; no Docker daemon (`docker` absent) |
| **Pre-Installed Native DB Binaries** | `which postgres psql pg_ctl initdb` -> `NONE` | No native PostgreSQL server cluster is pre-installed in the base container image |
| **`@electric-sql/pglite@0.6.1` Registry & Export Probe** | `npm view @electric-sql/pglite version exports` -> `v0.6.1` (PostgreSQL 16 compiled to WebAssembly) | Ships core PostgreSQL 16 SQL engine, PL/pgSQL, transactions, roles, `ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, `./contrib/*` (e.g., `pgcrypto`, `uuid-ossp`, `btree_gist`, `cube`, `earthdistance`), and `./vector` (`pgvector`) |
| **Does `@electric-sql/pglite` Bundle `postgis`?** | **NO** — `postgis` is **not** present in `@electric-sql/pglite@0.6.1` exports | Because PostGIS relies on large native C/C++ shared libraries (`libgeos`, `libproj`, `libgdal`), vanilla `@electric-sql/pglite` **cannot execute `CREATE EXTENSION postgis;` or native C-backed `ST_GeomFromGeoJSON`, `ST_IsValid`, `ST_Area`, `ST_Transform`, `ST_Contains`, `ST_Overlaps`** |
| **Does `@electric-sql/pglite` Support Real PostgreSQL RLS & Non-Superuser Roles?** | **YES (100% Native PG16 Engine)** | PGLite executes the actual PostgreSQL 16 C backend compiled to WASM: `CREATE ROLE argon_app_user NOSUPERUSER NOBYPASSRLS`, `SET ROLE argon_app_user`, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, `ALTER TABLE ... FORCE ROW LEVEL SECURITY`, `CREATE POLICY ... USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)`, and `SET LOCAL app.current_tenant_id` execute natively in PostgreSQL SQL |

### 1.2 Evaluated Options for Real PostgreSQL + PostGIS + RLS Verification in Gate 3 / Gate 4

| Option | Architecture & Execution Mechanism | Real PG16 SQL & `FORCE RLS` + Non-Superuser Role? | Native `CREATE EXTENSION postgis` C-Functions? | Sandbox / Operational Constraints |
| :--- | :--- | :---: | :---: | :--- |
| **Option A: Native Debian 12 PostgreSQL 15/16 + PostGIS 3.3 via `apt-get` in Container** | Install `postgresql` and `postgresql-postgis` from Debian Bookworm repositories (`apt-get update && apt-get install -y postgresql postgis`) and start a local cluster on socket/port `5432` | **YES (100% Native)** | **YES (100% Native PostGIS 3.3 GEOS/PROJ)** | Requires `apt-get` outbound mirror access and gVisor shared-memory/IPC permission during Gate 3 setup |
| **Option B: Provisioned Google Cloud SQL for PostgreSQL (`cloudsql-setup` Skill) or External Managed PG+PostGIS** | Provision a managed Google Cloud SQL PostgreSQL instance (supports `CREATE EXTENSION IF NOT EXISTS postgis;`, `SQL_ADMIN_USER` for DDL, `SQL_USER` non-superuser for RLS) | **YES (100% Native Managed Cloud SQL)** | **YES (100% Native PostGIS)** | AI Studio's `cloudsql-setup` tool automatically provisions Firebase Auth + Drizzle ORM together and requires explicit Project Owner interactive confirmation |
| **Option C: Real PostgreSQL 16 WASM (`@electric-sql/pglite`) for SQL/RLS/Roles + Canonical PostGIS Migrations + Deterministic Geodesic/UTM Spatial Engine** | Run all SQL tables, constraints, triggers, `CREATE ROLE argon_app_user NOBYPASSRLS`, `FORCE ROW LEVEL SECURITY`, and `SET LOCAL app.current_tenant_id` tests inside real PostgreSQL 16 (`pglite`), while keeping production PostGIS DDL migrations (`geometry(Polygon, 4326)`) and executing a deterministic WGS84/UTM (`EPSG:32643`–`32646`) spatial validator for polygon closure, self-intersection, containment, overlap, and geodesic area | **YES (100% Real PG16 Engine for SQL, Roles & `FORCE RLS`)** | **Simulated via Deterministic Geodesic/UTM Engine in WASM Sandbox (Native PostGIS DDL preserved for PG server)** | Zero external network or gVisor daemon dependencies; 100% self-contained in-repo CLI verification |

### 1.3 Proposed Strategy (`ADR-0003` — Awaiting Project Owner Decision)
1. **Production Target**: Standard **PostgreSQL 16 + PostGIS 3.4** (`CREATE EXTENSION IF NOT EXISTS postgis;`).
2. **Phase 0 Verification Hierarchy**:
   - If the Project Owner authorizes **Option A** (attempting native Debian `postgresql` + `postgis` installation in Gate 3) or **Option B** (managed Cloud SQL / external PostgreSQL connection), both native PostGIS C-functions and `FORCE ROW LEVEL SECURITY` will run against the live PostgreSQL server daemon.
   - If the gVisor container blocks native `apt` daemon startup and the Owner prefers not to invoke Cloud SQL provisioning during Phase 0, **Option C** guarantees that **every SQL table, trigger, `NOBYPASSRLS` role, `FORCE ROW LEVEL SECURITY` policy, and cross-tenant isolation test runs on a real PostgreSQL 16 SQL engine (`@electric-sql/pglite`)**—never JavaScript array filtering—while openly reporting that spatial predicates in the local WASM sandbox run via the deterministic geodesic/UTM engine.

---

## 2. Database Role Separation (`REQ-P0-DB-002`)

To guarantee that Row-Level Security is never accidentally bypassed in production or during QA testing, database access is split across two strictly separated PostgreSQL roles:

```sql
-- 1. Privileged Migration & Schema Owner Role (Used ONLY by CLI migration runner)
CREATE ROLE argon_migrator WITH LOGIN NOSUPERUSER CREATEDB CREATEROLE;

-- 2. Least-Privilege Runtime Application Role (Used by API pool & RLS QA tests)
CREATE ROLE argon_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- Grant CRUD on domain tables to argon_app_user, except audit_events is INSERT/SELECT only
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO argon_app_user;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_events, audit_checkpoints FROM argon_app_user;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM argon_app_user;
```

Because every table is owned by `argon_migrator` AND specifies `ALTER TABLE <table_name> FORCE ROW LEVEL SECURITY;`, even the table owner is subject to RLS unless explicitly exempted, and `argon_app_user` (`NOBYPASSRLS`) can **never** bypass RLS under any circumstances.

---

## 3. Fail-Closed Row-Level Security (RLS) Policy Catalog (`REQ-P0-DB-001`, `REQ-P0-DB-003`)

### 3.1 Helper Function for Safe Tenant Context Extraction
```sql
CREATE OR REPLACE FUNCTION app_current_tenant_id() RETURNS UUID AS $$
DECLARE
    raw_val TEXT;
BEGIN
    raw_val := NULLIF(TRIM(current_setting('app.current_tenant_id', true)), '');
    IF raw_val IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN raw_val::UUID;
EXCEPTION WHEN OTHERS THEN
    -- Fail closed (NULL) if setting is malformed or not a valid UUID
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER;
```

### 3.2 Universal RLS Policy Pattern Applied to All Tenant-Scoped Tables
The following exact DDL pattern is applied to all tenant-scoped tables (`tenant_entitlements`, `user_accounts`, `auth_session_families`, `land_parcels`, `land_relationships`, `farms`, `farm_management_assignments`, `plots`, `crop_cycles`, `activity_records`, `evidence_attachments`, `harvest_records`, `produce_lots`, `produce_lot_harvest_links`, `voice_drafts`, `sync_queue_records`, `sync_conflict_records`, `audit_events`, `audit_checkpoints`, and the 4 `ext_*` tables):

```sql
ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <table_name> FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON <table_name>;

CREATE POLICY tenant_isolation_policy ON <table_name>
    AS RESTRICTIVE
    FOR ALL
    TO argon_app_user
    USING (tenant_id = app_current_tenant_id())
    WITH CHECK (tenant_id = app_current_tenant_id());
```

### 3.3 Fail-Closed Verification Behavior
1. **Unset Context (`app.current_tenant_id` not set)**: `app_current_tenant_id()` returns `NULL`. In SQL three-valued logic, `tenant_id = NULL` evaluates to `UNKNOWN` (falsy). Therefore:
   - `SELECT * FROM farms` returns **`0 rows`**.
   - `INSERT`, `UPDATE`, and `DELETE` fail immediately.
2. **Cross-Tenant Read/Update/Delete**: When `SET LOCAL app.current_tenant_id = '<Tenant_A>'`, rows with `tenant_id = '<Tenant_B>'` are invisible to `SELECT`, `UPDATE`, and `DELETE` (`0 rows` affected).
3. **Cross-Tenant Insert**: When `SET LOCAL app.current_tenant_id = '<Tenant_A>'`, an `INSERT` containing `tenant_id = '<Tenant_B>'` violates the `WITH CHECK` clause and aborts the transaction with PostgreSQL error `42501` (`new row violates row-level security policy`).

---

## 4. Spatial Geometry & Geodesic Area Architecture (`REQ-P0-DOM-002`, `REQ-P0-DOM-003`)

### 4.1 Coordinate Reference Systems (CRS)
- **Storage CRS**: `EPSG:4326` (WGS 84 longitude/latitude degrees), stored both as validated GeoJSON (`boundary_geojson JSONB`) and PostGIS geometry (`geom geometry(Polygon, 4326)`).
- **Area Computation Projection (India UTM Zones)**:
  - Western India / Maharashtra / Gujarat ($72^\circ\text{E}$ to $78^\circ\text{E}$): **`EPSG:32643` (WGS 84 / UTM zone 43N)**
  - Central India ($78^\circ\text{E}$ to $84^\circ\text{E}$): **`EPSG:32644` (WGS 84 / UTM zone 44N)**
  - Eastern India ($84^\circ\text{E}$ to $90^\circ\text{E}$): **`EPSG:32645` (WGS 84 / UTM zone 45N)**
  - North-East India ($90^\circ\text{E}$ to $96^\circ\text{E}$): **`EPSG:32646` (WGS 84 / UTM zone 46N)**
  - Or direct WGS84 spheroidal geodesic area (`ST_Area(geom::geography) / 10000.0` in hectares).

### 4.2 Spatial Validation SQL & Topological Rules
1. **Ring Closure & Minimum Vertices**: Exterior ring must contain $\ge 4$ coordinate pairs where $P_0 = P_{n-1}$.
2. **Topological Validity**: `ST_IsValid(geom) = TRUE` (no self-intersecting bow-tie edges or spikes).
3. **Plot-in-Farm Containment**: `ST_CoveredBy(plot.geom, farm.geom) = TRUE` (with a `0.5m` GPS jitter buffer tolerance configurable per tenant).
4. **Sibling Plot Non-Overlap**: For any existing active plot $p_2$ in the same `farm_id` ($p_2.\text{id} \ne \text{plot.id}$): `ST_Overlaps(plot.geom, p_2.geom) = FALSE` and interior intersection area $< 1.0\text{ m}^2$.

---

## 5. Indexing, Migration & Backup Strategy

1. **Primary & Composite B-Tree Indexes**:
   - Every table is indexed on `(tenant_id, id)` and `(tenant_id, public_display_id)`.
   - `farm_management_assignments`: `CREATE INDEX idx_fma_lookup ON farm_management_assignments (tenant_id, farm_id, assigned_user_id, status, valid_from, valid_to);`
   - `audit_events`: `CREATE UNIQUE INDEX idx_audit_tenant_seq ON audit_events (tenant_id, sequence_no);`
2. **Spatial GiST Indexes (PostGIS)**:
   - `CREATE INDEX idx_farms_geom ON farms USING GIST (geom);`
   - `CREATE INDEX idx_plots_geom ON plots USING GIST (geom);`
3. **Forward-Only Versioned Migrations**: Stored as numbered SQL files (`0001_init_extensions_and_roles.sql`, `0002_core_domain_tables.sql`, `0003_rls_policies.sql`, `0004_audit_immutability_triggers.sql`, `0005_phase2_extension_hooks.sql`) tracked in `schema_migrations (version, checksum_sha256, applied_at)`.
