# PostgreSQL, PostGIS & RLS Empirical Feasibility Assessment, Threat Model and Database Architecture

- **Document ID**: `DOC-DB-001`
- **Title**: Realistic PostgreSQL RLS Threat Model, Four-Level PostGIS Verification Strategy, Role Separation & Schema/RLS Catalog
- **Version**: `1.1.0` *(Gate 2 Corrective Review Revision)*
- **Status**: `Proposed` *(Pending Project Owner & Independent Reviewer Approval at Gate 2)*
- **Owner Agent**: Agent 3 — Cloud, Database & Multi-Tenant Architect
- **Reviewer Agent**: Agent 8 (Independent QA) & Agent 9 (Security)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-06`, `WU-P0-07`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-DB-001 v1.0.0`
- **Related Requirements**: `REQ-P0-DB-001`, `REQ-P0-DB-002`, `REQ-P0-DB-003`, `REQ-P0-DB-004`, `REQ-P0-DOM-002`, `REQ-P0-DOM-003`
- **Related ADRs**: `ADR-0002`, `ADR-0003`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Corrective Review Baseline)`

---

## 1. Corrective Workstream A — Realistic PostgreSQL RLS Threat Model & Trust Boundaries

### 1.1 Explicit Trust Boundary & Residual Risk Disclosure
A critical architectural truth must be stated without overclaiming:

> **What PostgreSQL RLS Protects Against vs. What It Does NOT Protect Against**:
> 1. **What RLS Protects Against**: Application programming bugs where a developer omits a `WHERE tenant_id = $1` predicate, forgets a tenant join condition, or writes an ORM query that inadvertently scans a table across tenants within a properly wrapped request transaction.
> 2. **What Standard GUC-Based RLS (`SET LOCAL app.current_tenant_id`) Does NOT Protect Against**:
>    - **Compromised Runtime Database Credentials / Arbitrary SQL Execution**: In PostgreSQL, custom Grand Unified Configuration (GUC) session variables (`app.*`) are user-settable by any database session. If an attacker compromises the `argon_app_user` database password, achieves Remote Code Execution (RCE) inside the API container, or exploits a stacked/function-calling SQL injection vulnerability (`SELECT set_config('app.current_tenant_id', '<victim_uuid>', true)`), **vanilla GUC-based RLS cannot stop that session from switching `app.current_tenant_id` to another tenant and reading/modifying that tenant's rows**.
>    - Therefore, **RLS is a defense-in-depth control against accidental cross-tenant query bugs, NOT a standalone barrier against arbitrary SQL execution under the shared runtime DB role**.

### 1.2 Systematic Analysis of All 14 RLS Threat Dimensions

| # | Threat / Architectural Dimension | Realistic Vulnerability Mechanism | Hardened Architectural Control & Residual Risk | Verification Test ID |
| :- | :--- | :--- | :--- | :--- |
| 1 | **Ability of DB Sessions to Modify Custom Settings (`app.*`)** | Any PostgreSQL session can execute `SET`, `SET LOCAL`, or `SELECT set_config('app.current_tenant_id', ...)` for arbitrary custom namespaces. | **Cryptographic Context Binding (Defense-in-Depth)**: In addition to `app.current_tenant_id`, the transaction binder sets `app.current_tenant_tx_nonce` and `app.current_tenant_mac = HMAC_SHA256(DB_CONTEXT_SECRET, tx_id || tenant_id)`. Even so, if the app container memory itself is compromised (RCE), the attacker holds `DB_CONTEXT_SECRET`. **Residual Risk**: Documented as accepted shared-pool risk in `SAAS_SHARED`; eliminated physically in `STANDALONE_DEDICATED` (separate DB instance per enterprise tenant). | `SEC-RLS-004` |
| 2 | **Compromised Application DB Credentials (`argon_app_user`)** | Attacker steals `DATABASE_URL` and connects directly to PostgreSQL. | Database resides in an isolated private VPC subnet with zero public IP exposure, security-group ingress restricted strictly to the API container task security group, short-lived IAM/rotated DB credentials, and `REVOKE TRUNCATE` / append-only audit triggers. **Residual Risk**: Direct DB credential compromise inside the private VPC allows setting `app.current_tenant_id` for any tenant in `SAAS_SHARED`. | `SEC-RLS-004` |
| 3 | **SQL Injection (SQLi) & `set_config()` Abuse** | Even if multi-statement queries are disabled, an injection inside a `SELECT` expression could invoke `set_config('app.current_tenant_id', '...', true)` mid-query. |1. **Strict Parameterized Queries Only** (100% bound parameters `$1, $2`; string concatenation banned by ESLint/AST gate).<br>2. **Immutable Intra-Transaction Latch**: Once bound at transaction start, a transaction-local trigger/function detects if `app.current_tenant_id` is mutated mid-transaction and aborts with `ERR_TENANT_CONTEXT_MUTATION_FORBIDDEN`. | `SEC-RLS-003`, `SEC-RLS-005` |
| 4 | **Tenant Context Binding from Validated Auth Claims** | Application reads `tenant_id` from an untrusted HTTP header (`X-Tenant-ID`), query param, or request body instead of the verified JWT / session table. | `TenantBinder` middleware extracts `tenant_id` **exclusively** from the cryptographically verified Access JWT (`sub`, `tid`) cross-checked against the user's active tenant membership. Any mismatch with route/body parameters aborts with HTTP `403`. | `SEC-RLS-001` |
| 5 | **Transaction-Scoped Tenant Context (`SET LOCAL`)** | In PostgreSQL, executing `SET LOCAL` **outside** an explicit `BEGIN ... COMMIT` transaction block issues a warning and either takes no effect or, if `SET SESSION` is mistakenly used, persists on the connection forever. | The database repository layer prohibits bare pool queries for tenant tables. All queries must execute through `withTenantTransaction(tenantId, userId, fn)`, which verifies `inTransaction === true` immediately after `BEGIN`, executes `SET LOCAL`, and guarantees `COMMIT`/`ROLLBACK`. | `SEC-RLS-006` |
| 6 | **Connection Pooling & Context Leakage** | A pooled connection used by Tenant A is returned to the pool with residual session state and handed to Tenant B. |1. `SET SESSION app.current_tenant_id` is banned by static analysis; only `SET LOCAL` (which PostgreSQL automatically clears at transaction end) is permitted.<br>2. Pool `release` hook explicitly runs `RESET app.current_tenant_id; RESET app.current_user_id;` before returning any connection to idle state. | `SEC-RLS-007` |
| 7 | **Transaction Rollback & Connection Reuse** | An unhandled exception aborts a query mid-transaction; the connection is returned to the pool in an aborted transaction state (`25P02`) or with stale variables. | `withTenantTransaction` wraps execution in `try / catch / finally`: on any error, it explicitly executes `ROLLBACK` (which natively reverts all `SET LOCAL` settings in PostgreSQL) and runs the pool reset hook before releasing the client. | `SEC-RLS-007` |
| 8 | **Context Changes Within a Transaction** | Code attempts to switch `app.current_tenant_id` from Tenant A to Tenant B mid-transaction. | Cross-tenant workflows within a single transaction are prohibited by architecture. `bind_tenant_context(uuid)` checks if a context was already bound for the current `txid_current()` and raises `SQLSTATE 42501` (`ERR_MID_TX_TENANT_SWITCH_PROHIBITED`) if called a second time with a different UUID. | `SEC-RLS-005` |
| 9 | **Malformed & Missing Tenant Context** | `app.current_tenant_id` is unset (`NULL`), empty string `''`, whitespace, or non-UUID text. | `app_current_tenant_id()` wraps `NULLIF(TRIM(current_setting('app.current_tenant_id', true)), '')::UUID` in an `EXCEPTION WHEN OTHERS THEN RETURN NULL` block. When `NULL`, `tenant_id = NULL` evaluates to SQL `UNKNOWN` (falsy), returning `0 rows` on `SELECT` and failing `WITH CHECK` on `INSERT`/`UPDATE`. | `QA-RLS-004`, `SEC-RLS-003` |
| 10 | **`SECURITY DEFINER` Function Hazards** | In PostgreSQL, a `SECURITY DEFINER` function runs with the privileges of the **function owner**. If owned by a superuser or table owner without `FORCE ROW LEVEL SECURITY`, it bypasses RLS completely! |1. **Default Ban**: Domain queries must use `SECURITY INVOKER` (the default).<br>2. **Strict Rules for Any Required `SECURITY DEFINER` Helper**: Must be owned by a dedicated role with `NOBYPASSRLS`, must declare `SET search_path = pg_catalog, public`, must re-assert `app_current_tenant_id() IS NOT NULL`, and every underlying table must have `FORCE ROW LEVEL SECURITY` enabled so even the table owner cannot bypass RLS. | `SEC-RLS-008` |
| 11 | **Privileged Database Functions & Triggers** | System triggers (such as `audit_events` hash chaining or `FOREIGN KEY` checks) execute during mutations. | Foreign keys (`ON DELETE RESTRICT`) include `tenant_id` in composite unique/foreign key constraints (`FOREIGN KEY (tenant_id, farm_id) REFERENCES farms(tenant_id, id)`) so a child row in Tenant A can **never** reference a parent row in Tenant B even at the internal FK constraint layer! | `SEC-RLS-009` |
| 12 | **Schema & Role Permissions** | Default PostgreSQL `public` schema grants `CREATE` to `PUBLIC` in older PG versions (changed in PG 15+, but must be explicit). | Migration `0001` executes `REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO argon_app_user;`. `argon_app_user` cannot execute `CREATE`, `ALTER`, `DROP`, `TRUNCATE`, or `GRANT`. | `QA-RLS-003` |
| 13 | **Runtime vs. Migration vs. Audit Verifier Role Separation** | Using one DB user for both migrations and runtime queries makes `FORCE ROW LEVEL SECURITY` the only guard and allows runtime DDL injection. | Three strictly separated roles:<br>- `argon_migrator` (DDL & schema owner, `NOBYPASSRLS`, used only by migration CLI)<br>- `argon_app_user` (DML runtime pool, `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`)<br>- `argon_audit_verifier` (Read-only role on `audit_events` & `audit_checkpoints` for independent integrity verification). | `QA-RLS-003` |
| 14 | **Adversarial Cross-Tenant Access Scenarios** | Attacker attempts: (a) IDOR (`GET /plots/<TenantB_Plot>`), (b) Body tenant forgery (`POST /plots {tenant_id: TenantB}`), (c) Cross-tenant parent FK (`POST /plots {tenant_id: TenantA, farm_id: TenantB_Farm}`), (d) Pool leakage after crash. | Covered by composite `(tenant_id, id)` foreign keys + `RESTRICTIVE` RLS `USING` and `WITH CHECK` policies + `SEC-RLS-001` through `SEC-RLS-009` adversarial test suite. | `SEC-RLS-001`..`009` |

### 1.3 Hardened Transaction Context Binding SQL & Composite Tenant Foreign Keys
To prevent both mid-transaction context switching and cross-tenant foreign-key references:

```sql
-- 1. Composite Unique Constraints on Parent Tables for Tenant-Bound Foreign Keys
-- Every child table references (tenant_id, parent_id) -> parent(tenant_id, id)
-- guaranteeing at the relational constraint level that a row in Tenant A can never point to a parent in Tenant B.
ALTER TABLE farms ADD CONSTRAINT uq_farms_tenant_id UNIQUE (tenant_id, id);
ALTER TABLE land_parcels ADD CONSTRAINT uq_land_parcels_tenant_id UNIQUE (tenant_id, id);
ALTER TABLE plots ADD CONSTRAINT uq_plots_tenant_id UNIQUE (tenant_id, id);
ALTER TABLE crop_cycles ADD CONSTRAINT uq_crop_cycles_tenant_id UNIQUE (tenant_id, id);

-- 2. Single-Assignment Transaction-Scoped Context Setter (Prevents Mid-Transaction Tenant Switching)
CREATE OR REPLACE FUNCTION app_bind_tenant_context(p_tenant_id UUID, p_user_id UUID) RETURNS VOID AS $$
DECLARE
    v_existing_tenant TEXT;
    v_existing_txid TEXT;
    v_current_txid TEXT;
BEGIN
    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'ERR_INVALID_TENANT_CONTEXT: tenant_id cannot be NULL' USING ERRCODE = '42501';
    END IF;

    v_current_txid := txid_current()::TEXT;
    v_existing_txid := NULLIF(current_setting('app.bound_txid', true), '');
    v_existing_tenant := NULLIF(current_setting('app.current_tenant_id', true), '');

    -- Prohibit changing tenant_id once bound inside the same transaction ID
    IF v_existing_txid = v_current_txid AND v_existing_tenant IS NOT NULL AND v_existing_tenant <> p_tenant_id::TEXT THEN
        RAISE EXCEPTION 'ERR_MID_TX_TENANT_SWITCH_PROHIBITED: Cannot switch tenant context within an active transaction'
            USING ERRCODE = '42501';
    END IF;

    PERFORM set_config('app.bound_txid', v_current_txid, true);
    PERFORM set_config('app.current_tenant_id', p_tenant_id::TEXT, true);
    PERFORM set_config('app.current_user_id', COALESCE(p_user_id::TEXT, ''), true);
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY INVOKER;
```

---

## 2. Corrective Workstream B — Four-Level PostgreSQL & PostGIS Verification Architecture

### 2.1 Explicit Separation of the Four Verification Levels
In accordance with Corrective Workstream B, the engineering foundation strictly distinguishes four distinct verification levels and prohibits conflating them:

| Verification Level | Name & Scope | Execution Engine Required | What It Proves | What It Does NOT Prove |
| :--- | :--- | :--- | :--- | :--- |
| **Level A** | **PostgreSQL SQL, Role & RLS Verification** | Genuine PostgreSQL 16 C-engine (runs natively in `@electric-sql/pglite@0.6.1` WASM or native PostgreSQL 15/16 server daemon) | Proves SQL DDL, composite `(tenant_id, id)` foreign keys, triggers, `argon_app_user` (`NOBYPASSRLS`), `ENABLE`/`FORCE ROW LEVEL SECURITY`, and `app_bind_tenant_context()` transaction isolation. | **Does NOT test or prove native PostGIS C-extensions (`libgeos`/`libproj`)**. |
| **Level B** | **Native PostgreSQL + PostGIS Integration Testing** | Genuine PostgreSQL 15/16 server daemon with compiled `postgis` 3.3/3.4 extension (`CREATE EXTENSION postgis;`) | Proves native PostGIS spatial types (`geometry(MultiPolygon,4326)`, `geography(MultiPolygon,4326)`), `ST_IsValid`, `ST_Area(geom::geography, true)`, `ST_CoveredBy`, `ST_Intersection`, and GiST spatial indexes. | Cannot run inside vanilla `@electric-sql/pglite` WASM because PGLite does not bundle `postgis`. |
| **Level C** | **Deterministic Spatial Algorithm Testing Outside PostGIS** | Pure TypeScript Geodesic (Karney WGS84 ellipsoid) & DE-9IM Planar/Spherical Topology Engine | Proves mathematical correctness of offline mobile/client geometry pre-validation, WGS84 spheroidal area discrepancy math, ring closure, hole subtraction, and sibling-plot intersection rules in environments lacking native PostGIS. | **Is NOT a substitute for Level B or Level D native PostGIS verification.** |
| **Level D** | **Production PostGIS Migration Validation** | Genuine PostgreSQL 15/16 + PostGIS 3.3/3.4 server executing the unmodified production `.sql` migration bundle (`0001`..`0005`) | Proves that all production DDL migrations, spatial GiST indexes, spatial check constraints, and rollback/verify scripts apply cleanly without syntax or extension errors on a real PostGIS server. | Cannot be certified on PGLite alone. |

> **Governance Rule**: **The spatial foundation is NOT declared production-ready until both Level B and Level D are executed and evidenced on a genuine PostgreSQL + PostGIS environment.** Testing on PGLite (Level A) + TypeScript Spatial Validator (Level C) provides local sandbox regression coverage for SQL/RLS and mathematical spatial logic, and must always be labeled `Level A + Level C Verified (Level B/D Pending Native PostGIS Execution)` whenever native PostGIS is unavailable in a sandboxed container.

### 2.2 Empirical Feasibility & Reproducible Execution Method for Levels A, B, C, and D

During Gate 0 and the Gate 2 Corrective Review, we inspected the container's package configuration:
- `/etc/apt/sources.list` and `/etc/apt/sources.list.d/debian.sources` exist for `Debian GNU/Linux 12 (bookworm)`.
- `/var/lib/apt/lists/` is initially unpopulated (`0 files`) until `apt-get update` is executed.
- No `postgres` or `postgis` binaries are pre-installed in the base container image.

Therefore, we define the following **Reproducible Multi-Environment Verification Protocol** for Gate 3/4 (to be executed only after Project Owner approval of Gate 2):

| Environment Option | Target Verification Levels | Exact Target Stack & Versions | Reproducible Setup & Test Commands | Preconditions & Limitations |
| :--- | :--- | :--- | :--- | :--- |
| **Environment 1: Local Container Native Debian 12 PostgreSQL + PostGIS** *(Attempted First in Gate 3/4 if authorized)* | **Levels A, B, C, and D (Complete)** | Debian 12 Bookworm `postgresql-15` (`15.x`) + `postgresql-15-postgis-3` (`PostGIS 3.3.x`, `GEOS 3.11`, `PROJ 9.1`) | 1. `apt-get update && apt-get install -y postgresql postgresql-postgis postgis`<br>2. `pg_ctlcluster 15 main start`<br>3. `su - postgres -c "psql -f sql/0001_roles_and_extensions.sql"`<br>4. `npm run test:db:postgis` (runs as `argon_app_user NOBYPASSRLS`) | Requires outbound access to `deb.debian.org` and gVisor SYSV/POSIX shared memory support for `pg_ctlcluster`. |
| **Environment 2: GitHub Actions / Docker CI Service Container** *(Standard External CI Verification)* | **Levels A, B, C, and D (Complete)** | Official `postgis/postgis:16-3.4-alpine` (`PostgreSQL 16.4`, `PostGIS 3.4.2`, `GEOS 3.12`, `PROJ 9.3`) | 1. Service container `postgis/postgis:16-3.4-alpine` on port `5432`<br>2. `npm run db:migrate:prod`<br>3. `npm run test:level-a-rls && npm run test:level-b-postgis && npm run test:level-d-migrations` | Runs automatically on every GitHub push/PR on the `main` branch where Docker service containers are natively supported. |
| **Environment 3: Owner-Authorized Managed PostgreSQL + PostGIS** *(Optional Staging Validation)* | **Levels A, B, C, and D (Complete)** | AWS RDS PostgreSQL `16.4` + PostGIS `3.4` (`ap-south-1`) or GCP Cloud SQL PostgreSQL `16` + PostGIS `3.4` (`asia-south1`) | 1. Inject `STAGING_DATABASE_ADMIN_URL` and `STAGING_DATABASE_APP_URL`<br>2. `npm run db:migrate:prod`<br>3. `npm run test:all-levels` | Requires explicit Project Owner authorization and credentials; **never provisioned without Owner approval**. |
| **Environment 4: Local In-Process WASM Sandbox (`@electric-sql/pglite@0.6.1` + Geodesic Engine)** *(Always Available In-Container)* | **Level A (Real PG16 SQL/RLS) + Level C (Deterministic Geodesic/Topology) ONLY** | `@electric-sql/pglite@0.6.1` (`PostgreSQL 16.3 WASM`), extensions: `pgcrypto`, `uuid-ossp`, `btree_gist` | `npm run test:level-a-rls && npm run test:level-c-spatial` | Zero network or daemon dependencies; **explicitly reports Level B & Level D as `SKIPPED_REQUIRES_NATIVE_POSTGIS_DAEMON`**. |

### 2.3 Required Test Evidence Metadata for Gate 4 Reports
Every Gate 4 database and spatial test run must emit a signed JSON/Markdown evidence header recording:
- `verificationLevelsExecuted`: subset of `['LEVEL_A_PG_SQL_RLS', 'LEVEL_B_NATIVE_POSTGIS', 'LEVEL_C_DETERMINISTIC_SPATIAL', 'LEVEL_D_PROD_POSTGIS_MIGRATIONS']`
- `postgresVersion`: output of `SELECT version();`
- `postgisFullVersion`: output of `SELECT PostGIS_Full_Version();` (or `'NOT_AVAILABLE_IN_PGLITE_WASM'` when running Environment 4)
- `installedExtensions`: output of `SELECT extname, extversion FROM pg_extension;`
- `runtimeRoleAttributes`: output of `SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname IN ('argon_migrator', 'argon_app_user', 'argon_audit_verifier');`
- `rlsTableEnforcement`: output of `SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r';`
- `gitCommitOrTreeSha256`: repository artifact hash manifest.
