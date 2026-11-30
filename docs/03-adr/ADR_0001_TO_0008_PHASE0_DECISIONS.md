# Phase 0 Architecture Decision Records (`ADR-0001` through `ADR-0008`) — Corrective Review Revision

- **Document ID**: `DOC-ADR-001`
- **Title**: Consolidated Phase 0 Architecture Decision Records (`ADR-0001` Deferred to Pilot; `ADR-0002` to `ADR-0008` Approved at Gate 2)
- **Version**: `1.2.0` *(Project Owner Gate 2 Approval & Zero-Cost MVP Closeout Revision — `WU-P0-29`)*
- **Status**: `Approved (ADR-0002..0008 Approved by Project Owner; ADR-0001 Deferred Until Pilot Deployment Readiness Under Approved CP-GOV-001)`
- **Owner Agent**: Agent 1, Agent 2, Agent 3, Agent 4, Agent 6
- **Reviewer Agent**: Agent 8 (Independent QA) & Agent 9 (Security)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-04` through `WU-P0-29`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-ADR-001 v1.1.0`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/02-architecture/CLOUD_PROVIDER_COMPARISON_AND_COST_MODEL.md`, `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md`, `/docs/06-security/SECURITY_THREAT_MODEL_AUDIT_AND_PRIVACY.md`, `/docs/29_ZERO_COST_MVP_DEVELOPMENT_STRATEGY.md`

---

> **Governance Notice (`WU-P0-29` Gate 2 Sign-Off)**: On `2026-11-30`, the Project Owner formally approved Category 1 (`CP-GOV-001`, `OD-02`..`OD-09`, `OD-11`, `OD-12`) and Category 4 (`OD-10A`), transitioning **`ADR-0002` through `ADR-0008` to `Approved`** and **`ADR-0001` (`OD-01`) to `Deferred Until Pilot Deployment Readiness`** under the `$0.00/mo` Zero-Cost MVP Development Strategy (`DOC-GOV-029`).

---

## `ADR-0001`: Primary Cloud Provider, Sensitivity Analysis & Portability Objective

- **Status**: `Deferred Until Pilot Deployment Readiness (Under Approved CP-GOV-001 / OD-01)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-TEN-001`, `NFR-P0-PERF-001`, `NFR-P0-AVAIL-001`, `NFR-P0-RPO-001`
- **Context**: Argon launches commercially in India requiring DPDP Act 2023 data residency, sub-100ms rural mobile API latency, managed PostgreSQL 16 + PostGIS + RLS, WORM object storage for external audit checkpoint anchoring, and automated provisioning of dedicated Standalone Enterprise tenants.
- **Reassessed Evaluation (0–5 Discrete Rubric & Sensitivity Analysis in `DOC-ARC-003 v1.1.0`)**:
  - Both **AWS India (`ap-south-1` Mumbai + `ap-south-2` Hyderabad DR)** and **GCP India (`asia-south1` Mumbai + `asia-south2` Delhi DR)** pass all 4 mandatory knock-out gates and tie within `< 0.5%` in the Balanced Baseline (`4.72/5.00` vs. `4.74/5.00`).
  - Under the **Enterprise Standalone + IoT/CCTV Sensitivity Profile**, **AWS India wins (`4.79/5` vs `4.46/5`)** due to managed AWS IoT Core (`ap-south-1`) and Kinesis Video Streams.
  - Under the **Serverless SaaS + Native Marathi Voice Sensitivity Profile**, **GCP India wins (`4.82/5` vs `4.31/5`)** due to Cloud Run scale-to-zero and native Marathi (`mr-IN`) STT/TTS support in Cloud Speech V2 (`Chirp 2`).
- **Proposed Decision**: Recommend **AWS India (`ap-south-1` + `ap-south-2`)** OR **GCP India (`asia-south1` + `asia-south2`)** as co-equal Tier-1 deployment targets for Project Owner selection, while treating **cross-cloud portability as an explicit engineering design objective** (targeting standard OCI containers, standard PostgreSQL 16 + PostGIS DDL, S3-compatible object storage, and the 14 hexagonal integration ports, subject to empirical migration verification tests rather than assuming "zero-effort switching").

---

## `ADR-0002`: Dual-Tier Multi-Tenancy Strategy (`SAAS_SHARED` vs. `STANDALONE_DEDICATED`) & RLS Trust Boundary

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-02 & OD-10A)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-TEN-001`, `REQ-P0-TEN-002`, `REQ-P0-TEN-003`
- **Context**: The platform serves Subscription smallholders on shared infrastructure and Standalone Enterprise customers on dedicated database/storage tenants from a single codebase.
- **Approved Decision**:
  1. Single codebase controlled by `DEPLOYMENT_MODE = 'SAAS_SHARED' | 'STANDALONE_DEDICATED'`.
  2. Universal `tenant_id UUID NOT NULL`, composite `(tenant_id, id)` foreign keys, and `RESTRICTIVE` PostgreSQL `FORCE ROW LEVEL SECURITY` on all 23 tenant-scoped tables.
  3. **Explicit Trust Boundary & Design Acknowledgment (`OD-10A` / `OD-10B`)**: Documented honestly (`DOC-DB-001` Section 1) that in `SAAS_SHARED`, PostgreSQL RLS with `app_bind_tenant_context()` protects against application query bugs and mid-transaction context switching (`SEC-RLS-005`), **but does not protect against a compromised `argon_app_user` runtime role that achieves arbitrary SQL execution**. Physical database and storage bucket isolation is provided in `STANDALONE_DEDICATED`. Final operational residual risk acceptance (`OD-10B`) is deferred to Gate 4/5 runtime verification evidence.

---

## `ADR-0003`: Four-Level PostgreSQL & PostGIS Verification Architecture and WGS84 Spheroidal Geodesic Spatial Engine

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-03 & CP-P0-001)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-DB-001`..`004`, `REQ-P0-DOM-001`..`003`
- **Context**:
  1. `@electric-sql/pglite@0.6.1` runs genuine PostgreSQL 16 WASM (supporting SQL DDL, `NOBYPASSRLS` roles, `FORCE ROW LEVEL SECURITY`, and triggers), **but does not bundle the C/C++ `postgis` extension**.
  2. Naive per-parcel UTM zone projections fail when geometries cross or approach India's $78^\circ\text{E}$, $84^\circ\text{E}$, or $90^\circ\text{E}$ UTM zone meridians, and relying solely on `NOT ST_Overlaps` fails to reject duplicate (`ST_Equals`) or nested (`ST_Within`/`ST_Contains`) sibling plots.
- **Approved Decision**:
  1. **Four Explicit Verification Levels (`DOC-DB-001` Section 2)**:
     - **Level A**: PostgreSQL SQL, Role & RLS testing on a genuine PostgreSQL engine (`@electric-sql/pglite` or native PG server).
     - **Level B**: Native PostgreSQL + PostGIS integration testing (executed on zero-cost Docker/CI `postgis/postgis:16-3.4-alpine`).
     - **Level C**: Deterministic TypeScript WGS84 spheroidal geodesic & DE-9IM topology algorithm testing outside PostGIS.
     - **Level D**: Production PostGIS DDL migration validation on a genuine PostgreSQL + PostGIS server (`postgis/postgis:16-3.4-alpine`).
     - *Rule*: Level A + Level C is never claimed as equivalent to Level B or Level D; spatial foundation production readiness requires Level B and Level D execution.
  2. **Authoritative WGS84 Spheroidal Geodesic Area (`CP-P0-001`)**: Compute all parcel, farm, and plot areas (including interior hole subtraction) on the **WGS 84 oblate spheroid** (`ST_Area(geom::geography, true) / 10000.0` ha in PostGIS; Karney WGS84 ellipsoid integration in Level C), eliminating all UTM zone boundary seams across India.
  3. **2D Interior Intersection Sibling-Plot Rule (`CP-P0-001`)**: Prohibit duplicate (`ST_Equals`), nested (`ST_Within`/`ST_Contains`), and partially overlapping sibling plots where 2D interior intersection area exceeds $\min(10.0\text{ m}^2, 1.0\% \text{ of smaller plot area})$, while allowing shared 1D boundary bunds (`ST_Touches`) and auto-clipping minor GPS slivers $\le 10.0\text{ m}^2$.

---

## `ADR-0004`: Primary Keys (`UUIDv7`), Public Display IDs (`UNK` Fallback) & Mutable Display Aliases

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-04)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-ID-001`, `REQ-P0-ID-002`, `REQ-P0-ID-003`
- **Approved Decision**:
  1. Internal primary keys (`id`) use RFC 9562 time-ordered 128-bit **`UUIDv7`** with 12-bit sub-millisecond monotonic counter.
  2. Immutable `public_display_id` follows `<TENANT_CODE>-<FARM_CODE>-<PLOT_CODE>-<NNNNNN>` with deterministic **`UNK`** fallback for unbound hierarchy segments (e.g., `KRS-UNK-UNK-000042` or `UNK-UNK-UNK-000042`), enforced immutable by DB trigger (`ERR_IMMUTABLE_DISPLAY_ID`).
  3. Mutable UTF-8 `display_alias` (`en`/`hi`/`mr`) independent of `id` and `public_display_id`.

---

## `ADR-0005`: Authentication Abuse Protection, Disabled PIN/Biometric, Cooldowns & Canonical 15-Capability Authorization

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-05, CP-P0-003 & CP-P0-004)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-SEC-001`..`005`
- **Approved Decision**:
  1. **OTP-Only Auth & Abuse Controls (`CP-P0-003`)**: 6-digit CSPRNG OTP stored strictly as `HMAC-SHA256` (`otp_challenges`), 5m TTL, immediate invalidation of prior OTPs on resend, single-use atomic consumption, constant-envelope anti-enumeration responses (`202 Accepted`), per-phone rate limits (60s resend cooldown, 5/hr, 10/24h), and per-IP/subnet sliding-window rate limits (15/15m per IP, 40/15m per `/24` subnet).
  2. **Disabled PIN & Biometric**: Hard-disabled in Phase 0 (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`).
  3. **30-Minute Lockout & Challenge-Bound DoS Protection**: 5 consecutive failed OTP attempts trigger a 30-minute lockout (`REQ-P0-SEC-002`). Verification requires the opaque `otp_challenge_id` bound to the requesting device/subnet (`SEC-AUTH-008`) so an unauthenticated remote attacker cannot trigger a lockout DoS against a victim farmer's phone number.
  4. **15-Minute Phone-Change Cooldown**: Blocks sensitive mutations for 15 minutes (`900s`) after `phone_changed_at`.
  5. **Token Family Reuse Revocation**: Single-use refresh token rotation revokes the entire `token_family_id` on replay.
  6. **Canonical 15-Capability Authorization Matrix (`CP-P0-004`)**: `LAND_OWNER` holds exclusive domain authority over ownership shares, management delegations, KYC/banking, and initiating/approving `>20%` spatial overrides; `FARM_MANAGER` and `WORKER` are evaluated against the formal temporal authority predicate (`valid_from <= effective_date <= valid_to` and not revoked prior to `op_timestamp`); `PLATFORM_ADMIN` is restricted strictly to platform support/governance and denied on farmer domain mutations.

---

## `ADR-0006`: Serialized Hash-Chained Audit Log, 1-Hour Checkpoints & External WORM Witness Anchoring

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-06 & OD-10A)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-AUD-001`..`003`
- **Approved Decision**:
  1. Append-only `audit_events` protected by PostgreSQL triggers (`ERR_AUDIT_IMMUTABLE`) and revoked `UPDATE`/`DELETE`/`TRUNCATE` privileges on `argon_app_user`.
  2. Per-tenant sequence allocation serialized via `SELECT ... FROM audit_tenant_heads WHERE tenant_id = $1 FOR UPDATE` inside the write transaction, computing `event_hash = SHA256(prev_hash || ':' || RFC8785_JCS(UTF8_NFC(payload)))`.
  3. Hourly (`60m`) `audit_checkpoints` sealer with idempotent downtime catch-up.
  4. **External Checkpoint Anchoring (`DOC-SEC-001` Section 2)**: Every 1-hour `checkpoint_hash` is exported immediately to an independent write-once witness anchor (`AuditWitnessAnchorPort` / local MinIO WORM bucket in zero-cost dev/CI and cross-account WORM Object Lock bucket in production) so that even a privileged database attacker who rewrites PostgreSQL tables and recomputes the in-DB chain is detected via `ERR_EXTERNAL_ANCHOR_MISMATCH`.

---

## `ADR-0007`: Voice Draft Quarantine (`VOICE-001`..`022`) & Confidence Gating

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-09)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-VOI-001`, `REQ-P0-VOI-002`, `REQ-P0-EXT-001`
- **Approved Decision**: Enforce all 22 voice safety rules (`VOICE-001`..`VOICE-022`). Voice pipelines (`en`, `hi`, `mr`) write exclusively to `voice_drafts` (`DRAFT_PENDING_CONFIRMATION`) with per-field confidence scores (`HIGH >= 0.85`, `MEDIUM 0.60–0.84`, `LOW < 0.60`), block confirmation whenever any required field has `< 0.60` unresolved confidence, sanitize prompt-injection payloads, and permanently ban administrative mutations from voice entry.

---

## `ADR-0008`: Offline-First Outbox Synchronization, Temporal Revocation Check & Conflict Quarantine

- **Status**: `Approved (Project Owner Gate 2 Sign-Off — OD-04 & OD-07 / CP-P0-002)`
- **Approval Authority**: Project Owner
- **Related Requirements**: `REQ-P0-SYN-001`, `REQ-P0-PRV-002`
- **Approved Decision**:
  1. Mobile clients submit idempotent `SyncQueueItem` mutations (`client_mutation_id` `UUIDv7`, `base_entity_version`, `occurred_at`).
  2. Server deduplicates idempotently, verifies that the actor's `FarmManagementAssignment` covered `occurred_at::date` AND was not revoked prior to `occurred_at` (`revoked_at IS NULL OR revoked_at > occurred_at`), merges non-overlapping field edits, and quarantines true concurrent version conflicts into `sync_conflict_records` (`CONFLICT_REQUIRES_REVIEW`).
  3. **DPDP Nullifying Erasure & Crypto-Shredding (`CP-P0-002`)**: Verified DPDP erasure sets `account_lifecycle_status = 'REDACTED_ERASED'` and `phone_e164 = NULL` (never invalid E.164 dummy strings), destroys the per-user PII Data Encryption Key (`crypto-shredding`), and records an external erasure tombstone for post-restore backup replay.
