# Phase 0 Architecture Decision Records (`ADR-0001` through `ADR-0008`)

- **Document ID**: `DOC-ADR-001`
- **Title**: Consolidated Phase 0 Architecture Decision Records (`ADR-0001` to `ADR-0008`)
- **Version**: `1.0.0`
- **Status**: `Proposed` *(All 8 ADRs are strictly in `Proposed` status awaiting Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 1, Agent 2, Agent 3, Agent 4, Agent 6
- **Reviewer Agent**: Agent 8 (Independent QA) & Agent 9 (Security)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-04` through `WU-P0-16`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/02-architecture/CLOUD_PROVIDER_COMPARISON_AND_COST_MODEL.md`, `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md`

---

> **Governance Notice**: In compliance with Gate 2 governance rules, every ADR in this document carries **`Status: Proposed`**. No ADR may be transitioned to `Accepted` or `Approved` without explicit Project Owner sign-off on the Gate 2 Review Package.

---

## `ADR-0001`: Primary Cloud Provider & India Deployment Topology

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-TEN-001`, `NFR-P0-PERF-001`, `NFR-P0-AVAIL-001`, `NFR-P0-RPO-001`
- **Context**: Argon launches commercially in India requiring DPDP Act 2023 data residency, sub-100ms rural mobile API latency, managed PostgreSQL 16 + PostGIS + RLS, tiered object storage for photo/video/voice evidence, and automated provisioning of dedicated Standalone Enterprise tenants.
- **Options Considered**:
  1. **AWS India** (`ap-south-1` Mumbai primary, `ap-south-2` Hyderabad DR).
  2. **Google Cloud Platform (GCP) India** (`asia-south1` Mumbai primary, `asia-south2` Delhi DR).
  3. **Microsoft Azure India** (`Central India` Pune primary, `South India` Chennai DR).
  4. **Indian Sovereign Clouds** (E2E / Yotta / CtrlS).
- **Proposed Decision**: Select **AWS India (`ap-south-1` Mumbai primary + `ap-south-2` Hyderabad DR)** as the primary commercial target topology (scoring `9.31/10` across the 17 criteria), while maintaining **100% container, SQL, and S3-API portability with GCP India (`asia-south1` Mumbai, scoring `9.30/10`)** and routing Indic speech (`en-IN`, `hi-IN`, `mr-IN`) through the provider-neutral `INT-12`/`INT-13`/`INT-14` adapter ports (allowing best-of-breed Google Speech V2 / Sarvam AI / Azure Speech without cloud lock-in).
- **Consequences**: Full India data residency, 5-minute RPO / 60-minute RTO via Multi-AZ PostgreSQL + cross-region WAL/snapshot replication, and one-command Terraform provisioning for Standalone enterprise tenants.

---

## `ADR-0002`: Dual-Tier Multi-Tenancy Strategy (Shared SaaS vs. Standalone Dedicated)

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-TEN-001`, `REQ-P0-TEN-002`, `REQ-P0-TEN-003`
- **Context**: The Master Specification mandates two commercial tiers—**Subscription** (shared cloud for small landholders) and **Standalone** (dedicated cloud tenant with its own database and storage bucket for large landowners)—from a **single codebase**.
- **Options Considered**:
  1. Separate codebases or Git branches for SaaS vs. Enterprise. *(Rejected: violates single-codebase mandate and doubles maintenance).*
  2. Schema-per-tenant inside one shared database. *(Rejected: does not satisfy Standalone dedicated database instance requirement and complicates connection pooling at 50,000 SaaS tenants).*
  3. **Unified Codebase with Config-Driven Topology (`SAAS_SHARED` vs. `STANDALONE_DEDICATED`) + Universal `tenant_id` & PostgreSQL `FORCE ROW LEVEL SECURITY`**.
- **Proposed Decision**: Adopt **Option 3**. Every tenant-scoped table includes `tenant_id UUID NOT NULL` and PostgreSQL `FORCE ROW LEVEL SECURITY`. In `SAAS_SHARED` mode, multiple tenants share a PostgreSQL cluster and an S3 bucket with strict `tenants/{tenant_id}/` IAM prefix isolation. In `STANDALONE_DEDICATED` mode, the exact same container artifact connects to a dedicated PostgreSQL database instance and a dedicated S3 bucket provisioned for that single enterprise tenant, while keeping `tenant_id` and PostgreSQL RLS active as defense-in-depth.
- **Consequences**: Zero code divergence between tiers; identical migration scripts and QA test suites validate both SaaS and Standalone deployments.

---

## `ADR-0003`: PostgreSQL 16, PostGIS & Row-Level Security (RLS) Execution and Testing Strategy

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-DB-001`, `REQ-P0-DB-002`, `REQ-P0-DB-003`, `REQ-P0-DOM-002`, `REQ-P0-DOM-003`
- **Context**: The Master Specification requires PostgreSQL with PostGIS spatial geometry validation (`EPSG:4326`, UTM geodesic area discrepancy checks) and database-level Row-Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY` verified under a non-superuser role). During Gate 0 empirical probing of the AI Studio gVisor container (`Linux 4.19.0-gvisor`, `Debian 12 bookworm`):
  - No local `postgres` or `postgis` binary is pre-installed.
  - `@electric-sql/pglite@0.6.1` compiles real **PostgreSQL 16** to WebAssembly and supports full SQL DDL, roles (`CREATE ROLE ... NOBYPASSRLS`, `SET ROLE`), `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and transactional `SET LOCAL app.current_tenant_id`, **but does NOT bundle the C/C++ `postgis` extension** (GEOS/PROJ/GDAL).
- **Options Considered**:
  1. **Option 3A (Native Debian 12 PostgreSQL + PostGIS or Provisioned Cloud SQL PostgreSQL + PostGIS)**: Run `apt-get update && apt-get install -y postgresql postgis` in Gate 3/4 (or connect to an Owner-provisioned Cloud SQL PostgreSQL instance with `CREATE EXTENSION postgis;`) to execute both native PostGIS spatial C-functions and non-superuser RLS inside a live PostgreSQL server daemon.
  2. **Option 3B (Real PostgreSQL 16 Engine via PGLite for SQL/RLS/Roles + Canonical PostGIS SQL Migrations + Deterministic Geodesic/UTM Spatial Engine)**: If gVisor kernel syscall/network restrictions prevent starting a background native `postgres` daemon via `apt-get` and the Owner chooses not to provision external Cloud SQL during Phase 0, execute all SQL schema migrations, foreign keys, triggers, non-superuser roles (`argon_app_user NOBYPASSRLS`), `FORCE ROW LEVEL SECURITY`, and `SET LOCAL app.current_tenant_id` isolation tests on **real PostgreSQL 16 (`@electric-sql/pglite`)**, maintain canonical PostGIS DDL (`geometry(Polygon, 4326)`) for production PostgreSQL deployments, and run a deterministic WGS84/UTM geodesic & topological polygon engine for spatial tests in the sandbox.
  3. **Option 3C (In-Memory JavaScript Array Filtering)**: Simulate RLS and database tables in JS arrays. *(Strictly Rejected: prohibited by governance rules).*
- **Proposed Decision**: Adopt a **Tiered Real-PostgreSQL Verification Strategy (Option 3A primary, Option 3B automatic sandbox fallback — never Option 3C)**:
  - All database schemas, roles (`argon_migrator` vs. `argon_app_user NOBYPASSRLS`), triggers, and `FORCE ROW LEVEL SECURITY` policies are written in standard PostgreSQL 16 SQL.
  - In Gate 3/4 (after Owner approval), we will first test native Debian 12 `postgresql` + `postgis` package installation (or Owner-authorized Cloud SQL if requested). If gVisor container constraints block native `apt` daemon startup, we will use `@electric-sql/pglite` so that **100% of RLS, non-superuser role, trigger, and transactional isolation tests execute inside a real PostgreSQL 16 SQL engine**, while pairing canonical PostGIS migration scripts with deterministic geodesic/UTM spatial validation and disclosing the exact runtime environment in the Gate 4 test report.
- **Consequences**: Guarantees real PostgreSQL SQL & RLS verification without fake JS array filtering, while honestly handling the PostGIS C-extension constraint in WASM/gVisor environments.

---

## `ADR-0004`: Primary Keys (`UUIDv7`), Public Display IDs (`UNK` Fallback) & Mutable Display Aliases

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-ID-001`, `REQ-P0-ID-002`, `REQ-P0-ID-003`
- **Context**: High-insert agricultural tables (activities, offline sync records, audit logs, telemetry) suffer B-Tree index fragmentation under random `UUIDv4` keys, while sequential integer IDs leak tenant volumes and fail during offline client ID generation. Additionally, farmers need human-readable immutable reference codes AND customizable local-language nicknames.
- **Proposed Decision**:
  1. **Internal Primary Key (`id`)**: RFC 9562 128-bit time-ordered **`UUIDv7`** (`48-bit unix_ts_ms` + `ver 7` + `12-bit monotonic seq` + `var 10` + `62-bit crypto random`). Can be generated offline or online with monotonic B-Tree locality.
  2. **Immutable Public Display ID (`public_display_id`)**: Formatted as `<TENANT_CODE>-<FARM_CODE>-<PLOT_CODE>-<NNNNNN>` (e.g., `KRS-FRM01-PLT02-000042`). Any missing hierarchy segment at creation defaults deterministically to **`UNK`** (e.g., `KRS-UNK-UNK-000042` or `UNK-UNK-UNK-000042`). Enforced immutable by database trigger (`ERR_IMMUTABLE_DISPLAY_ID`).
  3. **Mutable Display Alias (`display_alias`)**: UTF-8 `VARCHAR(120)` allowing farmers to rename any farm or plot in English, Hindi, or Marathi at any time without affecting `id` or `public_display_id`.
- **Consequences**: Zero B-Tree fragmentation, conflict-free offline entity creation, permanent traceability codes for produce lots/certificates, and farmer-friendly vernacular naming.

---

## `ADR-0005`: Authentication, Disabled PIN/Biometric Policy, Cooldowns & Scoped Temporal RBAC

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-SEC-001`, `REQ-P0-SEC-002`, `REQ-P0-SEC-003`, `REQ-P0-SEC-004`, `REQ-P0-SEC-005`
- **Context**: Rural shared devices and SIM-swap risks require hardened authentication, strict cooldown windows, token replay protection, and time-bounded farm management delegation.
- **Proposed Decision**:
  1. **OTP-Only Auth in Phase 0**: Mobile number + 6-digit OTP (`TTL = 5 minutes`). **PIN login and Biometric login are explicitly disabled by policy in Phase 0** (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`).
  2. **30-Minute OTP Lockout**: 5 consecutive failed OTP attempts trigger a mandatory **30-minute (`1800s`) lockout** (`ERR_OTP_LOCKOUT_ACTIVE`).
  3. **15-Minute Phone-Change Cooldown**: Changing a user's registered mobile number triggers a mandatory **15-minute (`900s`) cooldown** blocking sensitive mutations (`ERR_PHONE_CHANGE_COOLDOWN_ACTIVE`).
  4. **JWT Rotation & Token Family Reuse Detection**: 15-minute access JWT + 30-day single-use rotating refresh token tracked by `token_family_id`. Replaying a consumed refresh token immediately revokes the entire `token_family_id` (`ERR_REFRESH_TOKEN_REUSE_DETECTED`).
  5. **Scoped Temporal Authority**: Non-owner operational actions on a farm require an `ACTIVE` `FarmManagementAssignment` satisfying `valid_from <= reference_date AND (valid_to IS NULL OR valid_to >= reference_date)`.
- **Consequences**: Eliminates weak device-PIN bypasses, mitigates SIM-swap rapid takeover, and prevents expired farm managers from mutating crop or harvest records.

---

## `ADR-0006`: Append-Only SHA-256 Hash-Chained Audit Log & 1-Hour Checkpoint Sealing

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-AUD-001`, `REQ-P0-AUD-002`, `REQ-P0-AUD-003`
- **Context**: Land ownership records, organic certification evidence, and KYC/banking actions require tamper-evident non-repudiation.
- **Proposed Decision**:
  1. Store all security and domain mutation events in an append-only `audit_events` table protected by a PostgreSQL `BEFORE UPDATE OR DELETE OR TRUNCATE` trigger raising `ERR_AUDIT_IMMUTABLE`.
  2. Compute `event_hash = SHA256(prev_hash || canonical_json(event_payload))` ordered by per-tenant monotonic `sequence_no`.
  3. Run a deterministic checkpoint sealer every **1 hour (`60 minutes`)** writing an immutable `audit_checkpoints` row chaining `previous_checkpoint_hash`, `first_sequence_no`, `last_sequence_no`, `event_count`, and `tip_hash`.
- **Consequences**: Any unauthorized database row modification or deletion breaks the cryptographic SHA-256 chain and is pinpointed to the exact 1-hour checkpoint window and sequence number.

---

## `ADR-0007`: Voice Draft Quarantine & Field-Level Confidence Gating Architecture

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-VOI-001`, `REQ-P0-VOI-002`, `REQ-P0-EXT-001`
- **Context**: Master Specification Section 9 allows farmers to enter any operational record by voice (`en`, `hi`, `mr`), while mandating strict safety against misheard quantities, wrong plots, or hallucinated actions.
- **Proposed Decision**: Enforce the 22 voice safety invariants (`VOICE-001`..`VOICE-022` in `DOC-ARC-004`). Voice pipelines write strictly to `voice_drafts` (`status = 'DRAFT_PENDING_CONFIRMATION'`) with per-field confidence scores (`HIGH >= 0.85`, `MEDIUM 0.60–0.84`, `LOW < 0.60`). Any required field with `< 0.60` blocks confirmation until manually resolved by the farmer, and committing a record requires an explicit human confirmation transaction (`POST /api/v1/voice/drafts/{id}/confirm`).
- **Consequences**: Zero risk of silent database corruption from noisy rural audio or STT/LLM misinterpretation.

---

## `ADR-0008`: Offline-First Outbox Synchronization & Non-Destructive Conflict Quarantine

- **Status**: `Proposed`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-SYN-001`
- **Context**: Indian farms frequently have intermittent or zero cellular coverage in the field. Multiple actors (owner, manager, worker) may record activities offline and sync hours or days later.
- **Proposed Decision**: Mobile clients queue mutations as immutable `SyncQueueItem` envelopes identified by client-generated `UUIDv7` (`client_mutation_id`), `base_entity_version`, and `occurred_at`. The server enforces idempotent deduplication, validates the actor's `FarmManagementAssignment` authority as of `occurred_at`, applies non-conflicting updates, and quarantines true concurrent version conflicts into `sync_conflict_records` (`CONFLICT_REQUIRES_REVIEW`) rather than silently dropping data via blind last-write-wins.
- **Consequences**: 100% offline reliability with zero silent data loss when multiple farm personnel sync concurrent edits.
