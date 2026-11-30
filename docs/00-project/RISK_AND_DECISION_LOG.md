# Project Risk Register, Assumptions, Constraints & Decision Log

- **Document ID**: `DOC-PRJ-003`
- **Title**: Phase 0 Risk Register, Assumptions & Constraints Register, and Project Owner Decision Log
- **Version**: `1.0.0`
- **Status**: `Under Review`
- **Owner Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Reviewer Agent**: Agent 9 — Security & Privacy Review Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-01`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-001`, `REQ-P0-DB-001`, `REQ-P0-SEC-001`, `REQ-P0-VOICE-001`
- **Related ADRs**: `ADR-0001` through `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md`

---

## 1. Phase 0 Risk Register

| Risk ID | Category | Description & Evidence | Likelihood | Impact | Mitigation Strategy | Owner | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RSK-001` | Database / Spatial Feasibility | `@electric-sql/pglite@0.6.1` compiles PostgreSQL 16 to WASM and supports native SQL `ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and non-superuser roles (`NOBYPASSRLS`), **but does not bundle the C/C++ `postgis` extension** (GEOS/PROJ/GDAL). Furthermore, the gVisor container does not pre-install native `postgres`/`postgis` binaries. | **High** (Confirmed in Gate 0 probe) | **High** | Do not claim PGLite runs native PostGIS. In ADR-0003, evaluate (1) installing native Debian 12 `postgresql` + `postgresql-postgis` via `apt-get` or connecting to provisioned Cloud SQL PostgreSQL+PostGIS, vs. (2) using real PostgreSQL engine (`pglite` or native PG) for 100% real SQL RLS/role enforcement paired with canonical PostGIS SQL migrations + deterministic TypeScript geodesic/UTM spatial engine for local sandbox tests. | Agent 3 / Agent 6 | **Open — Owner Decision Required at Gate 2** |
| `RSK-002` | Multi-Tenant Security | A single missing `tenant_id` predicate or superuser database connection in Shared SaaS mode could leak farm, KYC, or financial records across tenants. | Medium | Critical | Enforce database-level PostgreSQL `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on every tenant-scoped table, execute application queries strictly as a non-superuser role (`argon_app_user` with `NOBYPASSRLS`), bind `SET LOCAL app.current_tenant_id` inside every transaction, and run Agent 8/9 negative cross-tenant isolation tests. | Agent 3 / Agent 9 | Mitigated in Design |
| `RSK-003` | Voice Input Safety | Ambiguous rural speech, background noise, or Marathi/Hindi code-switching could cause an LLM/STT extractor to misinterpret crop inputs, dosages, or plot IDs and corrupt farm records if saved automatically. | High | High | Enforce `VOICE-001`..`VOICE-022`: Voice extraction outputs strictly to an ephemeral `VoiceDraft` with per-field confidence scores (`HIGH >= 0.85`, `MEDIUM 0.60-0.84`, `LOW < 0.60`), mandatory human confirmation before committing to authoritative tables, and automatic prompt-injection sanitization. | Agent 6 / Agent 9 | Mitigated in Design |
| `RSK-004` | Offline Sync Conflicts | Field workers and managers operating offline for days in low-connectivity rural areas may submit conflicting edits to the same plot, crop cycle, or activity record, or lose management authority while offline. | High | High | Enforce `SyncQueueItem` protocol with server-side authority verification at sync time (`valid_from <= occurred_at <= valid_to`), deterministic field-level merge vs. `CONFLICT_REQUIRES_REVIEW` quarantine, and idempotent client mutation UUIDs. | Agent 6 | Mitigated in Design |
| `RSK-005` | Audit Log Tampering | Malicious actors or compromised admin credentials could attempt to alter or delete historical land ownership, KYC, or organic compliance records. | Low | Critical | Enforce append-only `audit_events` table (PostgreSQL trigger and role permissions revoking `UPDATE`/`DELETE`/`TRUNCATE`), SHA-256 cryptographic hash chaining (`prev_hash` + canonical payload), and 1-hour immutable `audit_checkpoints` verification. | Agent 4 / Agent 9 | Mitigated in Design |
| `RSK-006` | Account Takeover & SIM Swap | Rural phone numbers are susceptible to SIM swap or unauthorized device sharing if PIN/biometric fallbacks or instant phone number changes are allowed. | Medium | High | Strictly disable PIN and biometric login in Phase 0; enforce OTP-only authentication, refresh token rotation with family revocation on reuse detection, 15-minute cooldown after phone number change, and 30-minute cooldown after 5 failed OTP attempts. | Agent 4 | Mitigated in Design |
| `RSK-007` | External Provider Lock-In | Hardcoding vendor SDKs (e.g., MSG91, Razorpay, AWS S3, Sarvam/Google STT) into core domain services would block Standalone enterprise deployments or vendor switching. | Medium | Medium | Enforce 14 provider-neutral port interfaces (`INT-01`..`INT-14`) in `/docs/07-integrations/INTEGRATION_CONTRACTS_14_INTERFACES.md`. Core domain code depends only on abstract interfaces; Phase 0 uses deterministic mock adapters. | Agent 7 | Mitigated in Design |
| `RSK-008` | Scope Creep into Premature UI | Returning to premature farmer-facing UI dashboards before backend, RLS, spatial, and security foundations are verified would violate governance and waste engineering effort. | Low | High | Enforce strict Gate 0–2 zero-code rule and Gate 3–5 backend/CLI-first verification policy. `/src/App.tsx` remains frozen until explicitly authorized. | Agent 1 | Mitigated in Governance |

---

## 2. Assumptions & Constraints Register

### 2.1 Technical & Operational Constraints
- **CON-01 (Execution Sandbox)**: Development and automated verification execute inside a Linux x86_64 Debian 12 gVisor container on Port 3000 without a local Docker daemon.
- **CON-02 (No Live Secrets in Phase 0)**: External SMS, Payment, Government Land Record (`Bhulekh`/`Mahabhulekh`), APEDA/NPOP Organic Certification, Weather, Map, and Speech APIs are not connected to live paid credentials in Phase 0.
- **CON-03 (Single Codebase, Dual Tier)**: Both Subscription (Shared Multi-Tenant SaaS) and Standalone (Dedicated Single-Tenant) deployments must run from the same build artifact without code forks.
- **CON-04 (Mandatory Multilingual Baseline)**: All API validation errors, domain enumerations, voice prompts, and i18n message catalogs must support English (`en`), Hindi (`hi`), and Marathi (`mr`) from Phase 0.

### 2.2 Working Assumptions
- **ASM-01 (Primary India Cloud Region)**: Cloud cost and latency models assume primary deployment in an Indian data center region (`ap-south-1` Mumbai / `centralindia` Pune / `asia-south1` Mumbai) to satisfy DPDP Act 2023 data residency expectations and sub-100ms mobile latency.
- **ASM-02 (Farmer Device Profile)**: Mobile client specifications assume entry-level Android devices (2–4 GB RAM, intermittent 2G/4G connectivity, GPS accuracy ±5–15m) typical of rural Maharashtra and pan-India agricultural regions.

---

## 3. Project Owner Decision Log (Gate 2 Approval Queue)

All architectural decisions below are strictly in **`Pending Owner Approval`** (`Proposed`) status at Gate 2. Implementation in Gate 3 will not proceed until the Project Owner reviews and approves or modifies these decisions:

| Decision ID | Linked ADR | Decision Topic | Recommended Proposal Summary | Current Status | Approval Authority |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `DEC-001` | `ADR-0001` | Primary Cloud Provider & India Topology | **AWS India (`ap-south-1` Mumbai primary, `ap-south-2` Hyderabad DR)** recommended for SaaS + automated Standalone tenant provisioning; GCP Mumbai (`asia-south1`) ranked strong second. | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-002` | `ADR-0002` | Dual-Tier Multi-Tenancy & Isolation Strategy | Single codebase supporting `DEPLOYMENT_MODE=SAAS_SHARED` (shared DB with mandatory `tenant_id` + PostgreSQL `FORCE ROW LEVEL SECURITY`) and `DEPLOYMENT_MODE=STANDALONE_DEDICATED` (dedicated DB instance + dedicated object storage bucket + RLS retained as defense-in-depth). | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-003` | `ADR-0003` | PostgreSQL, PostGIS & RLS Verification Environment | Production DDL targets **PostgreSQL 16 + PostGIS 3.4**. For Phase 0 automated verification in the AI Studio container: attempt native Debian 12 `postgresql` + `postgis` installation (or Owner-authorized Cloud SQL PostgreSQL); if sandbox kernel restrictions prevent native daemon startup, use `@electric-sql/pglite` (real PostgreSQL 16 WASM engine) for 100% real SQL `FORCE ROW LEVEL SECURITY` and non-superuser role testing paired with deterministic geodesic/UTM spatial verification, while explicitly documenting the PostGIS C-extension constraint. | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-004` | `ADR-0004` | Primary Key (`UUIDv7`) & Public Display ID Strategy | Internal primary keys use time-ordered **RFC 9562 `UUIDv7`**. Human-readable immutable public display IDs follow `TENANT-FARM-PLOT-NNNNNN` (with deterministic `UNK` fallback token when optional hierarchy segments are unbound at creation, e.g., `UNK-UNK-UNK-000042`) plus mutable `display_alias`. | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-005` | `ADR-0005` | Authentication, Disabled PIN/Biometric & Cooldown Policy | Phone OTP-only authentication in Phase 0; **PIN and Biometric login disabled by policy**; short-lived access JWT (15m) + rotating refresh token (30d) with token-family reuse detection; **15-minute cooldown** on sensitive mutations after phone change; **30-minute lockout** after 5 failed OTP verifications. | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-006` | `ADR-0006` | Append-Only Hash-Chained Audit & 1h Checkpoint Strategy | Immutable `audit_events` table with database-enforced `NO UPDATE/DELETE` triggers, SHA-256 hash chaining (`SHA256(prev_hash || canonical_event_json)`), and hourly (`1h`) sealed `audit_checkpoints` records with Merkle/cumulative chain verification. | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-007` | `ADR-0007` | Voice Draft Safety & Mandatory Confirmation Architecture | All voice inputs (`en`, `hi`, `mr`) produce an ephemeral `VoiceDraft` entity (`status = DRAFT_PENDING_CONFIRMATION`) with field-level confidence scores and source audio retention reference. Direct database mutation from voice/LLM extraction is prohibited at the architecture level. | **Pending Owner Approval** (`Proposed`) | Project Owner |
| `DEC-008` | `ADR-0008` | Offline Synchronization & Conflict Resolution Architecture | Mobile clients persist local state in encrypted Drift/SQLite with an ordered `SyncQueueItem` outbox. Server validates temporal management authority (`FarmManagementAssignment`) as of the event's `occurred_at` timestamp and quarantines true concurrent conflicts into `CONFLICT_REQUIRES_REVIEW` without silent data loss. | **Pending Owner Approval** (`Proposed`) | Project Owner |
