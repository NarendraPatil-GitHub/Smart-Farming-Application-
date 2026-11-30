# Phase 0 Requirements Baseline, Business Rules Catalog & Acceptance Criteria

- **Document ID**: `DOC-REQ-001`
- **Title**: Phase 0 Functional Requirements, Non-Functional Requirements, Business Rules Invariants & Acceptance Criteria
- **Version**: `1.0.0`
- **Status**: `Approved`
- **Owner Agent**: Agent 2 — Requirements & Domain Architect
- **Reviewer Agent**: Agent 8 — Independent QA & Verification Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-02`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/MASTER_SPECIFICATION.md`, `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md`

---

## 1. Purpose & Requirement Classification

This document establishes the authoritative Gate 1 requirements baseline for Phase 0 (**Foundation**) of the Argon (`KrishiSetu`) Smart Farm Platform. Every requirement is derived directly from `/docs/MASTER_SPECIFICATION.md` and mapped to deterministic business rule invariants (`BR-*`) and pre-implementation independent QA test cases (`QA-*` / `SEC-*`).

---

## 2. Phase 0 Functional Requirements Baseline (`REQ-P0-*`)

### 2.1 Multi-Tenancy, Deployment Tiers & Entitlements (`REQ-P0-TEN-*`)
- **`REQ-P0-TEN-001` (Dual-Tier Deployment Mode)**: The platform must support two commercial tiers from a single codebase controlled by explicit configuration: `SAAS_SHARED` (multi-tenant shared PostgreSQL database + tenant-prefixed shared object storage bucket) and `STANDALONE_DEDICATED` (single-tenant dedicated PostgreSQL database + dedicated object storage bucket).
- **`REQ-P0-TEN-002` (Mandatory Tenant Scope)**: Every tenant-owned database table must include a non-null `tenant_id UUID NOT NULL` column referencing `tenants(id)`.
- **`REQ-P0-TEN-003` (Configurable Entitlement Ceilings)**: Every tenant must be bound to an active `TenantEntitlement` record enforcing maximum limits for `max_farms`, `max_plots`, `max_land_area_hectares`, `max_active_users`, `max_sensors`, `max_cctv_streams`, `storage_quota_gb`, and feature flags (`voice_input_enabled`, `marketplace_enabled`, `organic_cert_enabled`, `telemetry_enabled`, `cctv_enabled`). Attempts to exceed any quota must fail deterministically with HTTP `403` (`ERR_ENTITLEMENT_LIMIT_EXCEEDED`).

### 2.2 Database Isolation & Row-Level Security (`REQ-P0-DB-*`)
- **`REQ-P0-DB-001` (Enforced PostgreSQL RLS)**: All tenant-scoped tables must execute `ALTER TABLE <name> ENABLE ROW LEVEL SECURITY;` and `ALTER TABLE <name> FORCE ROW LEVEL SECURITY;`.
- **`REQ-P0-DB-002` (Non-Superuser Runtime Role)**: Application database pools must authenticate exclusively as a least-privilege non-superuser role (`argon_app_user` with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`). Only the schema migration runner may use the privileged `argon_migrator` role.
- **`REQ-P0-DB-003` (Transactional Tenant Context Binding)**: Every tenant-scoped database transaction must execute `SET LOCAL app.current_tenant_id = '<tenant_uuid>';`. Queries executed without a valid `app.current_tenant_id` setting must return zero rows (`SELECT`) or fail policy evaluation (`INSERT`/`UPDATE`/`DELETE`).
- **`REQ-P0-DB-004` (Referential Integrity & Soft-Delete Protection)**: Primary foreign keys across core domain hierarchies must use `ON DELETE RESTRICT`. Soft deletion (`deleted_at` / `archived_at`) is blocked if active child records reference the entity (`ERR_ACTIVE_CHILD_REFERENCES`).

### 2.3 Identity, Identifiers & Aliasing (`REQ-P0-ID-*`)
- **`REQ-P0-ID-001` (UUIDv7 Internal Primary Keys)**: All entity primary keys must be RFC 9562 time-ordered 128-bit `UUIDv7` values generated with a 48-bit Unix millisecond timestamp, 4-bit version (`0111`), 12-bit monotonic counter/randomness, 2-bit variant (`10`), and 62-bit cryptographic randomness.
- **`REQ-P0-ID-002` (Immutable Public Display IDs with `UNK` Fallback)**: Every user-facing record must have an immutable `public_display_id` formatted as `<TENANT_CODE>-<FARM_CODE>-<PLOT_CODE>-<NNNNNN>` (e.g., `KRS-FRM01-PLT02-000142`). When an entity is not bound to a specific farm or plot at creation time, the missing hierarchy token must deterministically default to `UNK` (e.g., `KRS-UNK-UNK-000001` or `UNK-UNK-UNK-000001`). Once assigned, `public_display_id` cannot be modified (`ERR_IMMUTABLE_DISPLAY_ID`).
- **`REQ-P0-ID-003` (Mutable User Display Aliases)**: Entities must support a separate, mutable `display_alias` (`VARCHAR(120)`) that farmers can rename in English, Hindi, or Marathi (e.g., `"विहिरीजवळचा शेत / Well-side Plot"`) without altering `id` or `public_display_id`.

### 2.4 Authentication, Cooldowns, RBAC & Temporal Authority (`REQ-P0-SEC-*`)
- **`REQ-P0-SEC-001` (Phone OTP Authentication & Disabled PIN/Biometric)**: Phase 0 authentication uses mobile phone number + 6-digit SMS OTP. PIN login and biometric login endpoints/flags must be explicitly disabled (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`).
- **`REQ-P0-SEC-002` (OTP Failed Attempt Lockout — 30 Minutes)**: After 5 consecutive failed OTP verification attempts for a phone number, further OTP verification and generation for that principal must be locked for **30 minutes** (`1800 seconds`, `ERR_OTP_LOCKOUT_ACTIVE`).
- **`REQ-P0-SEC-003` (Phone Number Change Cooldown — 15 Minutes)**: After a user updates their registered phone number, all sensitive mutations (land ownership transfer, bank/KYC modification, management assignment changes, role elevation, account deletion) must be blocked for **15 minutes** (`900 seconds`, `ERR_PHONE_CHANGE_COOLDOWN_ACTIVE`).
- **`REQ-P0-SEC-004` (Refresh Token Rotation & Reuse Detection)**: Access tokens expire in 15 minutes; refresh tokens belong to a tracked `token_family_id` and rotate on every refresh. Presenting an already-consumed refresh token must immediately revoke the entire `token_family_id` and force re-authentication (`ERR_REFRESH_TOKEN_REUSE_DETECTED`).
- **`REQ-P0-SEC-005` (Role-Based Access Control & Temporal Management Assignment)**: Operational permissions on a farm (`CREATE_CROP_CYCLE`, `RECORD_ACTIVITY`, `RECORD_HARVEST`, `CREATE_PRODUCE_LOT`) require either an active `LAND_OWNER` relationship or an active `FarmManagementAssignment` (`status = 'ACTIVE'`) whose validity window (`valid_from <= reference_date AND (valid_to IS NULL OR valid_to >= reference_date)`) covers the operation date.

### 2.5 Append-Only Hash-Chained Audit & Hourly Checkpoints (`REQ-P0-AUD-*`)
- **`REQ-P0-AUD-001` (Append-Only Audit Table)**: Every security event, authentication event, and state mutation must write an immutable record to `audit_events`. Database triggers and role privileges must reject any `UPDATE`, `DELETE`, or `TRUNCATE` on `audit_events` (`ERR_AUDIT_IMMUTABLE`).
- **`REQ-P0-AUD-002` (Cryptographic Hash Chain)**: Each `audit_events` row must store `prev_hash` (the `event_hash` of the preceding event for that tenant, or `'GENESIS_00000000000000000000000000000000000000000000000000000000'` for sequence 1) and `event_hash = SHA256(prev_hash || canonical_json(payload))`.
- **`REQ-P0-AUD-003` (1-Hour Audit Checkpoints)**: An automated checkpoint mechanism must seal an immutable `audit_checkpoints` record every **1 hour** (`window_duration_minutes = 60`) containing `first_sequence_no`, `last_sequence_no`, `event_count`, `merkle_or_tip_hash`, and `previous_checkpoint_hash`.

### 2.6 Land, Farm, Plot, Spatial Validation & Ownership State Machine (`REQ-P0-DOM-*`)
- **`REQ-P0-DOM-001` (Land Parcel, Farm & Plot Hierarchy)**: Support `LandParcel` (official survey/gat record), `Farm` (operational grouping of parcels), and `Plot` (cultivable sub-division inside a farm).
- **`REQ-P0-DOM-002` (Spatial Geometry & Boundary Validation)**: Polygons must be stored in `EPSG:4326` (WGS84), must form closed rings (`>= 4` vertices where first equals last), must be free of self-intersections (`ST_IsValid`), and child `Plot` polygons must lie spatially within their parent `Farm`/`LandParcel` boundary (`ST_Contains` / `ST_CoveredBy`) without overlapping sibling plots (`NOT ST_Overlaps`).
- **`REQ-P0-DOM-003` (Declared vs. Computed Geodesic Area Discrepancy Rules)**: Geodesic area must be calculated using India UTM zone projections (`EPSG:32643`–`32646`) or WGS84 ellipsoid formulas. Let `discrepancy_pct = |computed_area - declared_area| / declared_area * 100`:
  - `<= 5.0%`: `VALID` (accepted without warning).
  - `> 5.0%` and `<= 20.0%`: `WARNING_FLAGGED` (accepted only with explicit `area_discrepancy_acknowledged = true` and logged warning).
  - `> 20.0%`: `BLOCKED_REQUIRES_OVERRIDE` (rejected with `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT` unless an authorized `LAND_OWNER` or `PLATFORM_ADMIN` supplies a signed `override_reason` and `evidence_document_id`).
- **`REQ-P0-DOM-004` (Land Relationship & Ownership Completeness State Machine)**: Every `LandParcel` tracks one or more `LandRelationship` records (`OWNER`, `CO_OWNER`, `LEASEHOLDER`, `SHARE_CROPPER_BATAI`, `FAMILY_OPERATOR`). Let `total_share_pct = SUM(ownership_share_pct)` across active owners:
  - `total_share_pct == 100.00%` (within `±0.01%`) and all KYC/evidence verified -> `COMPLETE_VERIFIED`.
  - `total_share_pct == 100.00%` with pending document verification -> `PROVISIONAL_PENDING_DOCS`.
  - `0% < total_share_pct < 100.00%` -> `INCOMPLETE_PARTIAL_SHARES`.
  - `total_share_pct > 100.00%` -> **Rejected** (`ERR_OWNERSHIP_SHARE_EXCEEDS_100PCT`), or if competing claims exist -> `DISPUTED_FROZEN` (blocks commercial B2B listing and organic certification submission).

### 2.7 Crop Cycle, Activity, Harvest & Produce Lot Traceability (`REQ-P0-TRC-*`)
- **`REQ-P0-TRC-001` (Crop Cycle Creation & Plot Exclusivity)**: Creating a `CropCycle` on a `Plot` requires an active `LAND_OWNER` or active `FarmManagementAssignment` on the cycle's `start_date`. Overlapping active non-intercrop cycles on the same plot whose allocated area sum exceeds 100% of plot area are rejected (`ERR_PLOT_AREA_OVERALLOCATED`).
- **`REQ-P0-TRC-002` (Cultivation Activity & Evidence Attachment)**: Every `ActivityRecord` (sowing, irrigation, fertilizer/pesticide application, weeding, inspection) must link to a valid `CropCycle`, record `occurred_at`, input quantities/units, and optional photo/video/audio `EvidenceAttachment` records with SHA-256 content hashes.
- **`REQ-P0-TRC-003` (Harvest & Produce Lot Lineage)**: Every `HarvestRecord` must belong to an active or harvesting `CropCycle`. Every `ProduceLot` must link to one or more `HarvestRecord` entries from the same tenant and crop variety, preserving unbroken backward traceability (`ProduceLot -> HarvestRecord -> CropCycle -> Plot -> Farm -> LandParcel`).

### 2.8 PII Masking & DPDP Privacy Compliance (`REQ-P0-PRV-*`)
- **`REQ-P0-PRV-001` (KYC, Aadhaar, PAN & Bank Account Masking)**: Raw Aadhaar numbers must **never** be stored in plaintext; only the last 4 digits (`XXXX-XXXX-1234`) and an irreversible salted hash or vault token may be stored. PAN (`ABCDE1234F` -> `AB*****34F`) and Bank Account numbers (`********6789`) must be encrypted at rest (`AES-256-GCM`) and masked by default in all API responses and logs.
- **`REQ-P0-PRV-002` (DPDP Consent, Export & Redaction)**: User registration requires an explicit `ConsentRecord` with versioned purpose notice in `en`/`hi`/`mr`. Account erasure requests must execute PII redaction while preserving anonymized statutory audit hash integrity and historical produce lot lineage.

### 2.9 Voice Draft Safety (`REQ-P0-VOI-*`) & Offline Sync (`REQ-P0-SYN-*`)
- **`REQ-P0-VOI-001` (No Direct DB Write from Voice)**: Voice transcription and entity extraction must only create a `VoiceDraft` (`status = 'DRAFT_PENDING_CONFIRMATION'`). It is a critical invariant violation for any voice pipeline to insert or update `ActivityRecord`, `HarvestRecord`, `CropCycle`, or `ProduceLot` without an explicit user confirmation request containing the reviewed draft payload (`ERR_VOICE_DIRECT_COMMIT_PROHIBITED`).
- **`REQ-P0-VOI-002` (Field-Level Confidence Scoring & Low-Confidence Blocking)**: Every extracted field in a `VoiceDraft` must include a confidence score in `[0.00, 1.00]`. Fields with confidence `< 0.60` (`LOW`) must be flagged `requires_manual_entry = true`, and a draft cannot be confirmed until all required low-confidence fields are explicitly edited or attested by the user.
- **`REQ-P0-SYN-001` (Idempotent Offline Outbox & Conflict Quarantine)**: Offline mutations must carry a client-generated `client_mutation_id` (`UUIDv7`), `base_entity_version`, and `occurred_at`. Re-submitting an already processed `client_mutation_id` must return the cached success result idempotently. If `base_entity_version < current_server_version` on overlapping fields, the server must create a `SyncConflictRecord` (`CONFLICT_REQUIRES_REVIEW`) without overwriting server state.

### 2.10 External Integrations (`REQ-P0-INT-*`) & Multilingual / Schema Extensions (`REQ-P0-EXT-*`)
- **`REQ-P0-INT-001` (14 Provider-Neutral Adapter Contracts)**: All 14 external integrations (`INT-01` SMS through `INT-14` Voice Extraction) must be defined as vendor-agnostic interfaces with deterministic Phase 0 mock implementations, strict timeouts, and circuit-breaker policies.
- **`REQ-P0-EXT-001` (Multilingual Baseline `en`, `hi`, `mr`)**: All domain validation error codes, consent notices, and voice field labels must resolve deterministically in English (`en`), Hindi (`hi`), and Marathi (`mr`).
- **`REQ-P0-EXT-002` (Phase 2+ Roadmap Schema Extension Points)**: Database schemas must reserve non-breaking extension points (foreign key hooks and extension schema namespaces) for Section 20 roadmap domains: **Farm Planning**, **Farm Financial Management**, **Water Management**, and **Crop Health**.

---

## 3. Master Business Rule Invariants Catalog (`BR-P0-*`)

| Rule ID | Domain | Formal Invariant Expression | Violation Error Code | HTTP Status |
| :--- | :--- | :--- | :--- | :--- |
| `BR-P0-01` | Tenant Isolation | $\forall r \in \text{QueryResult}: r.\text{tenant\_id} = \text{current\_setting}(\text{'app.current\_tenant\_id'})$ | `ERR_TENANT_CONTEXT_MISSING` / `0 rows` | `403` / `404` |
| `BR-P0-02` | Public Display ID | $\text{Update}(e.\text{public\_display\_id}) \implies \text{Reject}$ | `ERR_IMMUTABLE_DISPLAY_ID` | `422` |
| `BR-P0-03` | OTP Lockout | $\text{failed\_otp\_count} \ge 5 \implies \text{locked\_until} = t_{\text{last}} + 30\text{ min}$ | `ERR_OTP_LOCKOUT_ACTIVE` | `429` |
| `BR-P0-04` | Phone Change Cooldown | $t_{\text{now}} - t_{\text{phone\_changed}} < 15\text{ min} \implies \text{BlockSensitiveMutation}$ | `ERR_PHONE_CHANGE_COOLDOWN_ACTIVE` | `403` |
| `BR-P0-05` | Disabled Auth Modes | $\text{auth\_method} \in \{\text{'PIN'}, \text{'BIOMETRIC'}\} \implies \text{Reject}$ | `ERR_AUTH_METHOD_DISABLED_IN_PHASE0` | `403` |
| `BR-P0-06` | Token Reuse Detection | $\text{refresh\_token.is\_consumed} = \text{true} \implies \text{RevokeFamily}(\text{token\_family\_id})$ | `ERR_REFRESH_TOKEN_REUSE_DETECTED` | `401` |
| `BR-P0-07` | Polygon Validity | $\text{RingClosed}(g) \land \text{Vertices}(g) \ge 4 \land \neg\text{SelfIntersects}(g)$ | `ERR_INVALID_POLYGON_GEOMETRY` | `422` |
| `BR-P0-08` | Spatial Containment | $\text{ST\_CoveredBy}(\text{plot.geom}, \text{farm.geom}) \land \neg\exists p_2: \text{ST\_Overlaps}(\text{plot.geom}, p_2.\text{geom})$ | `ERR_PLOT_OUTSIDE_FARM_OR_OVERLAPPING` | `422` |
| `BR-P0-09` | Area Discrepancy 5–20% | $5\% < \frac{|A_{\text{calc}} - A_{\text{decl}}|}{A_{\text{decl}}} \le 20\% \land \neg\text{acknowledged} \implies \text{Reject}$ | `ERR_AREA_DISCREPANCY_ACK_REQUIRED` | `422` |
| `BR-P0-10` | Area Discrepancy >20% | $\frac{|A_{\text{calc}} - A_{\text{decl}}|}{A_{\text{decl}}} > 20\% \land \neg\text{has\_owner\_override} \implies \text{Reject}$ | `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT` | `422` |
| `BR-P0-11` | Ownership Share Sum | $\sum_{i \in \text{ActiveOwners}} \text{share\_pct}_i > 100.01\% \implies \text{Reject}$ | `ERR_OWNERSHIP_SHARE_EXCEEDS_100PCT` | `422` |
| `BR-P0-12` | Temporal Management Authority | $\exists a \in \text{Assignments}: a.\text{status}=\text{'ACTIVE'} \land a.\text{valid\_from} \le d_{\text{op}} \land (a.\text{valid\_to IS NULL} \lor a.\text{valid\_to} \ge d_{\text{op}})$ | `ERR_NO_ACTIVE_MANAGEMENT_AUTHORITY` | `403` |
| `BR-P0-13` | Audit Hash Continuity | $H_n = \text{SHA256}(H_{n-1} \mathbin{\Vert} \text{CanonicalJSON}(E_n))$ | `ERR_AUDIT_CHAIN_INTEGRITY_FAILURE` | `500` |
| `BR-P0-14` | Voice Draft Confirmation | $\text{CommitVoiceDraft}(d) \implies d.\text{user\_confirmed} = \text{true} \land \forall f \in d.\text{low\_conf}: f.\text{resolved} = \text{true}$ | `ERR_VOICE_DRAFT_UNCONFIRMED` | `422` |
| `BR-P0-15` | Active Child Deletion Block | $\text{CountActiveChildren}(e) > 0 \implies \text{RejectArchiveOrDelete}(e)$ | `ERR_ACTIVE_CHILD_REFERENCES` | `409` |

---

## 4. Non-Functional Requirements (`NFR-P0-*`)

1. **`NFR-P0-PERF-001` (API Latency)**: Core transactional endpoints (excluding external speech/media uploads) must achieve $p_{95} \le 150\text{ ms}$ and $p_{99} \le 350\text{ ms}$ under nominal load within the primary India cloud region.
2. **`NFR-P0-AVAIL-001` (Offline Resilience & Availability)**: Target cloud API availability is $99.9\%$ monthly uptime; mobile clients must support $100\%$ offline read/write continuity for cached farm, plot, crop cycle, and activity records for up to 14 days without connectivity.
3. **`NFR-P0-RPO-001` (Recovery Point & Recovery Time Objectives)**:
   - Shared SaaS Production Database: $\text{RPO} \le 5\text{ minutes}$ (continuous WAL archiving / PITR), $\text{RTO} \le 60\text{ minutes}$.
   - Append-Only Audit Events & Object Evidence: $\text{RPO} = 0$ (synchronous transactional commit for DB audit; multi-AZ durability for object storage).
4. **`NFR-P0-SEC-001` (Cryptographic Standards)**: TLS 1.3 in transit, `AES-256-GCM` for field-level sensitive PII/KYC encryption, `SHA-256` for audit hash chains and media integrity, and `HMAC-SHA256` / `RS256` (`EdDSA`) for JWT and webhook verification.
