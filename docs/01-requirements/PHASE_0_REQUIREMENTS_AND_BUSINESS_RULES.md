# Phase 0 Requirements Baseline, Business Rules Catalog, Change Proposals & Acceptance Criteria

- **Document ID**: `DOC-REQ-001`
- **Title**: Phase 0 Functional Requirements, Non-Functional Requirements, Reconciled Business Rules Invariants & Explicit Change Proposals
- **Version**: `1.1.0` *(Gate 2 Corrective Review Revision)*
- **Status**: `Approved Baseline (With Explicit Proposed Clarifications CP-P0-001..004 Pending Owner Approval)`
- **Owner Agent**: Agent 2 — Requirements & Domain Architect
- **Reviewer Agent**: Agent 8 — Independent QA & Verification Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-02`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-REQ-001 v1.0.0`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/MASTER_SPECIFICATION.md`, `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md`

---

## 1. Governance Rule on Baseline Requirements Integrity

In compliance with Section 16 of the Gate 2 Corrective Review directive (*"Do not alter the Master Specification baseline. Do not silently change approved requirements. For requirement changes, create explicit change proposals"*):
1. All 32 approved Gate 1 baseline requirements (`REQ-P0-TEN-001` through `REQ-P0-EXT-002`) remain intact in Section 2 without silent alteration.
2. All technical refinements and clarifications identified during the Independent GitHub Gate 2 Review (Workstreams A–M) are formalized as explicit **Change Proposals (`CP-P0-001` through `CP-P0-004`)** in Section 4 (`Status: Proposed — Pending Project Owner Approval`) and reflected in the reconciled Business Rule Invariants (`BR-P0-01`..`BR-P0-18`) in Section 3.

---

## 2. Phase 0 Functional Requirements Baseline (`REQ-P0-*`)

### 2.1 Multi-Tenancy, Deployment Tiers & Entitlements (`REQ-P0-TEN-*`)
- **`REQ-P0-TEN-001` (Dual-Tier Deployment Mode)**: The platform must support two commercial tiers from a single codebase controlled by explicit configuration: `SAAS_SHARED` (multi-tenant shared PostgreSQL database + tenant-prefixed shared object storage bucket) and `STANDALONE_DEDICATED` (single-tenant dedicated PostgreSQL database + dedicated object storage bucket).
- **`REQ-P0-TEN-002` (Mandatory Tenant Scope)**: Every tenant-owned database table must include a non-null `tenant_id UUID NOT NULL` column referencing `tenants(id)` and enforce composite `(tenant_id, id)` foreign key integrity.
- **`REQ-P0-TEN-003` (Configurable Entitlement Ceilings)**: Every tenant must be bound to an active `TenantEntitlement` record enforcing maximum limits for `max_farms`, `max_plots`, `max_land_area_hectares`, `max_active_users`, `max_sensors`, `max_cctv_streams`, `storage_quota_gb`, and feature flags (`voice_input_enabled`, `marketplace_enabled`, `organic_cert_enabled`, `telemetry_enabled`, `cctv_enabled`). Attempts to exceed any quota must fail deterministically with HTTP `403` (`ERR_ENTITLEMENT_LIMIT_EXCEEDED`).

### 2.2 Database Isolation & Row-Level Security (`REQ-P0-DB-*`)
- **`REQ-P0-DB-001` (Enforced PostgreSQL RLS)**: All tenant-scoped tables must execute `ALTER TABLE <name> ENABLE ROW LEVEL SECURITY;` and `ALTER TABLE <name> FORCE ROW LEVEL SECURITY;` with a `RESTRICTIVE` tenant policy.
- **`REQ-P0-DB-002` (Non-Superuser Runtime Role)**: Application database pools must authenticate exclusively as a least-privilege non-superuser role (`argon_app_user` with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`). Only the schema migration runner may use `argon_migrator`.
- **`REQ-P0-DB-003` (Transactional Tenant Context Binding)**: Every tenant-scoped database transaction must bind `app.current_tenant_id` inside an explicit `BEGIN ... COMMIT` block via `app_bind_tenant_context()` (which prevents mid-transaction tenant switching) and reset settings on connection pool release. Queries executed without a valid `app.current_tenant_id` setting must return zero rows (`SELECT`) or fail policy evaluation (`INSERT`/`UPDATE`/`DELETE`).
- **`REQ-P0-DB-004` (Referential Integrity & Soft-Delete Protection)**: Primary foreign keys across core domain hierarchies must use composite `(tenant_id, parent_id)` `ON DELETE RESTRICT`. Soft deletion (`archived_at`) is blocked if active child records reference the entity (`ERR_ACTIVE_CHILD_REFERENCES`).

### 2.3 Identity, Identifiers & Aliasing (`REQ-P0-ID-*`)
- **`REQ-P0-ID-001` (UUIDv7 Internal Primary Keys)**: All entity primary keys must be RFC 9562 time-ordered 128-bit `UUIDv7` values generated with a 48-bit Unix millisecond timestamp, 4-bit version (`0111`), 12-bit monotonic counter, 2-bit variant (`10`), and 62-bit cryptographic randomness.
- **`REQ-P0-ID-002` (Immutable Public Display IDs with `UNK` Fallback)**: Every user-facing record must have an immutable `public_display_id` formatted as `<TENANT_CODE>-<FARM_CODE>-<PLOT_CODE>-<NNNNNN>`. When an entity is not bound to a specific farm or plot at creation time, the missing hierarchy token must deterministically default to `UNK` (e.g., `KRS-UNK-UNK-000001` or `UNK-UNK-UNK-000001`). Once assigned, `public_display_id` cannot be modified (`ERR_IMMUTABLE_DISPLAY_ID`).
- **`REQ-P0-ID-003` (Mutable User Display Aliases)**: Entities must support a separate, mutable `display_alias` (`VARCHAR(120)`) that farmers can rename in English, Hindi, or Marathi without altering `id` or `public_display_id`.

### 2.4 Authentication, Cooldowns, RBAC & Temporal Authority (`REQ-P0-SEC-*`)
- **`REQ-P0-SEC-001` (Phone OTP Authentication & Disabled PIN/Biometric)**: Phase 0 authentication uses mobile phone number + 6-digit CSPRNG SMS OTP stored strictly as `HMAC-SHA256` with anti-enumeration constant-envelope responses. PIN login and biometric login are explicitly disabled (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`).
- **`REQ-P0-SEC-002` (OTP Failed Attempt Lockout — 30 Minutes & Abuse Rate Limits)**: After 5 consecutive failed OTP verification attempts for a challenge-bound session, further OTP verification/generation is locked for **30 minutes** (`1800 seconds`, `ERR_OTP_LOCKOUT_ACTIVE`), alongside per-phone (60s resend, 5/hr, 10/24h) and per-IP/subnet rate limits (see `CP-P0-003`).
- **`REQ-P0-SEC-003` (Phone Number Change Cooldown — 15 Minutes)**: After a user updates their registered phone number, all sensitive mutations (land parcel/relationship edits, `>20%` spatial override approval, KYC/bank modification, management assignment changes, account erasure) must be blocked for **15 minutes** (`900 seconds`, `ERR_PHONE_CHANGE_COOLDOWN_ACTIVE`).
- **`REQ-P0-SEC-004` (Refresh Token Rotation & Reuse Detection)**: Access tokens expire in 15 minutes; refresh tokens belong to a tracked `token_family_id` and rotate on every refresh. Presenting an already-consumed refresh token must immediately revoke the entire `token_family_id` (`ERR_REFRESH_TOKEN_REUSE_DETECTED`).
- **`REQ-P0-SEC-005` (Canonical RBAC & Temporal Management Assignment)**: Operational permissions follow the Canonical 15-Capability Authorization Matrix (`DOC-SEC-001` Section 5). Delegated farm operations (`FARM_MANAGER`, `WORKER`) require an active `FarmManagementAssignment` whose validity window (`valid_from <= effective_date AND (valid_to IS NULL OR valid_to >= effective_date)`) covers the operation's effective date and was not revoked prior to the operation timestamp. `PLATFORM_ADMIN` is restricted to support/governance and cannot mutate farmer domain records.

### 2.5 Append-Only Hash-Chained Audit, Concurrency & Hourly External Anchoring (`REQ-P0-AUD-*`)
- **`REQ-P0-AUD-001` (Append-Only Audit Table)**: Every security event and domain state mutation must write an immutable record to `audit_events` inside the same transaction. Database triggers and role privileges must reject any `UPDATE`, `DELETE`, or `TRUNCATE` (`ERR_AUDIT_IMMUTABLE`).
- **`REQ-P0-AUD-002` (Serialized Per-Tenant SHA-256 Hash Chain)**: Per-tenant `sequence_no` allocation is serialized via `audit_tenant_heads FOR UPDATE`, storing `prev_hash` and `event_hash = SHA256(prev_hash || ':' || RFC8785_JCS(payload))`.
- **`REQ-P0-AUD-003` (1-Hour Audit Checkpoints & External WORM Anchoring)**: An automated checkpoint mechanism seals an immutable `audit_checkpoints` record every **1 hour** (`window_duration_minutes = 60`) and exports the signed `checkpoint_hash` to an independent external witness anchor (`AuditWitnessAnchorPort`) outside the primary database trust domain.

### 2.6 Land, Farm, Plot, Spatial Validation & Ownership State Machine (`REQ-P0-DOM-*`)
- **`REQ-P0-DOM-001` (Land Parcel, Farm & Plot Hierarchy)**: Support `LandParcel` (`MultiPolygon`), `Farm` (`MultiPolygon`), and `Plot` (contiguous `Polygon`, optionally with interior exclusion holes).
- **`REQ-P0-DOM-002` (Spatial Geometry, Containment & Sibling-Plot Disjoint Interior Rules)**: Polygons are stored in `EPSG:4326` (WGS84), must lie within India geographic bounds, form closed valid rings (`ST_IsValid`), lie within their parent `Farm` boundary (within $0.50\text{ m}$ buffer / $\le 5.0\text{ m}^2$ tolerance), and satisfy the 2D Interior Intersection Area rule against all active sibling plots (blocking `ST_Equals` duplicates, `ST_Within`/`ST_Contains` nested plots, and partial interior overlaps $> \min(10.0\text{ m}^2, 1\%$ of smaller plot area) while allowing shared `ST_Touches` boundaries and auto-clipping minor GPS slivers $\le 10.0\text{ m}^2$; see `CP-P0-001`).
- **`REQ-P0-DOM-003` (Authoritative WGS84 Spheroidal Geodesic Area Discrepancy Rules)**: Net cultivable area (exterior ring minus interior holes) is computed on the **WGS 84 oblate spheroid** (`ST_Area(geom::geography, true) / 10000.0` hectares). Let `discrepancy_pct = ROUND(|computed_area - declared_area| / declared_area * 100, 2)`:
  - `<= 5.00%`: `VALID` (accepted without warning).
  - `> 5.00%` and `<= 20.00%`: `WARNING_FLAGGED` (requires explicit `area_discrepancy_acknowledged = true`).
  - `> 20.00%`: `BLOCKED_REQUIRES_OVERRIDE` (rejected with `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT` unless an authorized `LAND_OWNER` supplies a signed `override_reason` and `override_evidence_attachment_id`).
- **`REQ-P0-DOM-004` (Land Relationship, Tenure Completeness & Non-Title Semantics)**: Every `LandParcel` tracks `LandRelationship` shares ($\sum \le 100.00\%$). Government registry matches (`INT-05`) are recorded strictly as `'GOVT_SOURCE_RECORD_MATCHED'` (revenue record match only) and never represented as conclusive legal title (`QA-SEM-001`).

### 2.7 Crop Cycle, Activity, Harvest & Produce Lot Traceability (`REQ-P0-TRC-*`)
- **`REQ-P0-TRC-001` (Crop Cycle Creation & Intercrop Area Allocation)**: Creating a `CropCycle` on a `Plot` requires active `LAND_OWNER` or active `FarmManagementAssignment` authority on `start_date`. Concurrent active cycles on the same plot (intercropping) must satisfy $\sum \text{allocated\_area\_pct} \le 100.00\%$ (`ERR_PLOT_AREA_OVERALLOCATED`).
- **`REQ-P0-TRC-002` (Cultivation Activity & Evidence Attachment)**: Every `ActivityRecord` links to a valid `CropCycle` and optional SHA-256 `EvidenceAttachment` records.
- **`REQ-P0-TRC-003` (Harvest & Produce Lot Lineage)**: Every `ProduceLot` links to same-variety `HarvestRecord` entries from the same tenant. Setting `organic_status = 'CERTIFIED_ORGANIC'` requires an active `ExternalOrganicCertificate` issued by an accredited certification body (`QA-SEM-002`).

### 2.8 PII Masking & DPDP Privacy Compliance (`REQ-P0-PRV-*`)
- **`REQ-P0-PRV-001` (KYC, Aadhaar, PAN & Bank Account Masking)**: Raw Aadhaar numbers are never stored (last-4 mask `XXXX-XXXX-1234` only). PAN (`AB*****34F`) and Bank Account numbers (`********6789`) are encrypted at rest (`AES-256-GCM`) with per-user DEKs and masked in all API responses and logs.
- **`REQ-P0-PRV-002` (DPDP Consent, Export, Nullifying Erasure & Backup Tombstones)**: User registration records versioned consent in `en`/`hi`/`mr`. Verified account erasure sets `phone_e164 = NULL` (never invalid dummy E.164 strings; see `CP-P0-002`), crypto-shreds the user's DEK, writes an external erasure tombstone for post-restore replay, and propagates sub-processor deletion while preserving SHA-256 audit chain integrity and anonymized produce lot lineage.

### 2.9 Voice Draft Safety (`REQ-P0-VOI-*`), Offline Sync (`REQ-P0-SYN-*`), Integrations (`REQ-P0-INT-*`) & Extensions (`REQ-P0-EXT-*`)
- **`REQ-P0-VOI-001` & `REQ-P0-VOI-002`**: Enforces `VOICE-001`..`VOICE-022` (`VoiceDraft` quarantine, `<0.60` low-confidence block, mandatory human confirmation).
- **`REQ-P0-SYN-001`**: Idempotent `SyncQueueItem` processing, temporal authority verification at `occurred_at`, and `CONFLICT_REQUIRES_REVIEW` quarantine.
- **`REQ-P0-INT-001`**: All 14 provider-neutral integration contracts (`INT-01`..`INT-14`) satisfy the 20-dimension completeness matrix (`DOC-INT-001`) with deterministic Phase 0 mocks (`Live Integration Status: NOT CONNECTED`).
- **`REQ-P0-EXT-001` & `REQ-P0-EXT-002`**: Multilingual catalog (`en`, `hi`, `mr`) and reserved RLS-protected schema hooks for the 4 Section 20 roadmap domains.

---

## 3. Reconciled Master Business Rule Invariants Catalog (`BR-P0-01` through `BR-P0-18`)

| Rule ID | Domain | Formal Invariant Expression | Violation Error Code | HTTP Status |
| :--- | :--- | :--- | :--- | :--- |
| `BR-P0-01` | Tenant Isolation & Single-Bind Latch | $\forall r \in \text{Result}: r.\text{tenant\_id} = \text{app\_current\_tenant\_id}() \land \text{NoMidTxSwitch}$ | `ERR_TENANT_CONTEXT_MISSING` / `ERR_MID_TX_TENANT_SWITCH_PROHIBITED` | `403` / `404` |
| `BR-P0-02` | Public Display ID | $\text{Update}(e.\text{public\_display\_id}) \implies \text{Reject}$ | `ERR_IMMUTABLE_DISPLAY_ID` | `422` |
| `BR-P0-03` | OTP Lockout & Rate Limits | $\text{failed\_otp\_count} \ge 5 \implies \text{locked\_until} = t_{\text{last}} + 30\text{ min}$; $60\text{s}$ resend cooldown; $5/\text{hr}$ phone cap | `ERR_OTP_LOCKOUT_ACTIVE` / `ERR_OTP_RATE_LIMIT_EXCEEDED` | `429` |
| `BR-P0-04` | Phone Change Cooldown | $t_{\text{now}} - t_{\text{phone\_changed}} < 15\text{ min} \implies \text{BlockSensitiveMutation}$ | `ERR_PHONE_CHANGE_COOLDOWN_ACTIVE` | `403` |
| `BR-P0-05` | Disabled Auth Modes | $\text{auth\_method} \in \{\text{'PIN'}, \text{'BIOMETRIC'}\} \implies \text{Reject}$ | `ERR_AUTH_METHOD_DISABLED_IN_PHASE0` | `403` |
| `BR-P0-06` | Token Reuse Detection | $\text{refresh\_token.is\_consumed} = \text{true} \implies \text{RevokeFamily}(\text{token\_family\_id})$ | `ERR_REFRESH_TOKEN_REUSE_DETECTED` | `401` |
| `BR-P0-07` | Polygon Validity & Bounds | $\text{InIndiaBounds}(g) \land \text{RingClosed}(g) \land \text{Vertices}(g) \ge 4 \land \text{ST\_IsValid}(g) \land A_{\text{net}} \in [0.0025, 500]\text{ ha}$ | `ERR_INVALID_POLYGON_GEOMETRY` / `ERR_AREA_OUTSIDE_PERMITTED_BOUNDS` | `422` |
| `BR-P0-08` | Spatial Containment & Sibling Disjoint Interior | $A_{\text{outside\_farm\_0.5m}} \le \min(5\text{m}^2, 0.5\% A_{\text{plot}}) \land \forall P_{\text{sib}}: \neg\text{ST\_Equals} \land \neg\text{Contained} \land A_{\text{int\_2D}} \le \min(10\text{m}^2, 1\% A_{\text{min}})$ | `ERR_PLOT_EXTENDS_OUTSIDE_FARM` / `ERR_PLOT_DUPLICATE_GEOMETRY` / `ERR_PLOT_CONTAINED_IN_SIBLING` / `ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE` | `422` |
| `BR-P0-09` | Area Discrepancy 5–20% | $5.00\% < \frac{|A_{\text{spheroid}} - A_{\text{decl}}|}{A_{\text{decl}}} \le 20.00\% \land \neg\text{acknowledged} \implies \text{Reject}$ | `ERR_AREA_DISCREPANCY_ACK_REQUIRED` | `422` |
| `BR-P0-10` | Area Discrepancy >20% | $\frac{|A_{\text{spheroid}} - A_{\text{decl}}|}{A_{\text{decl}}} > 20.00\% \land \neg(\text{role}=\text{'LAND\_OWNER'} \land \text{has\_reason\_and\_evidence}) \implies \text{Reject}$ | `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT` | `422` |
| `BR-P0-11` | Ownership Share Sum | $\sum_{i \in \text{ActiveOwners}} \text{share\_pct}_i > 100.00\% \implies \text{Reject}$ | `ERR_OWNERSHIP_SHARE_EXCEEDS_100PCT` | `422` |
| `BR-P0-12` | Temporal Management Authority & Admin Separation | $\text{Role}=\text{'PLATFORM\_ADMIN'} \implies \text{DenyDomainMutation}$; $\text{Role} \in \{\text{'FARM\_MANAGER'},\text{'WORKER'}\} \implies \text{HasTemporalAuthority}(\text{user},\text{farm},d_{\text{eff}},t_{\text{op}})$ | `ERR_NO_ACTIVE_MANAGEMENT_AUTHORITY` / `ERR_PLATFORM_ADMIN_DOMAIN_MUTATION_FORBIDDEN` | `403` |
| `BR-P0-13` | Serialized Audit Hash Chain & External Anchor | $H_n = \text{SHA256}(H_{n-1} \mathbin{\Vert} \text{':' } \mathbin{\Vert} \text{JCS}(E_n))$ under `audit_tenant_heads FOR UPDATE` + 1h `checkpoint_hash` matches `AuditWitnessAnchorPort` | `ERR_AUDIT_CHAIN_INTEGRITY_FAILURE` / `ERR_EXTERNAL_ANCHOR_MISMATCH` | `500` |
| `BR-P0-14` | Voice Draft Confirmation | $\text{CommitVoiceDraft}(d) \implies d.\text{user\_confirmed} = \text{true} \land \forall f \in d.\text{low\_conf}: f.\text{resolved} = \text{true}$ | `ERR_VOICE_DRAFT_UNCONFIRMED` / `ERR_VOICE_LOW_CONFIDENCE_UNRESOLVED` | `422` |
| `BR-P0-15` | Active Child Deletion Block | $\text{CountActiveChildren}(e) > 0 \implies \text{RejectArchiveOrDelete}(e)$ | `ERR_ACTIVE_CHILD_REFERENCES` | `409` |
| `BR-P0-16` | DPDP Erasure Schema Integrity | $\text{EraseUser}(u) \implies u.\text{account\_lifecycle\_status}=\text{'REDACTED\_ERASED'} \land u.\text{phone\_e164 IS NULL} \land \text{DestroyDEK}(u)$ | `ERR_INVALID_ERASURE_STATE` | `422` |
| `BR-P0-17` | Payment Webhook Monotonic Rank | $\text{VerifyRawBodyHMAC}(w) \land |\Delta t| \le 300\text{s} \land \text{Rank}(w.\text{state}) > \text{Rank}(\text{order.state})$ | `ERR_PAYMENT_INVALID_WEBHOOK_SIGNATURE` / `'IGNORED_SUPERSEDED_STATE'` | `400` / `200` |
| `BR-P0-18` | Land & Organic Non-Misrepresentation | $\text{INT05Match} \implies \text{'GOVT\_SOURCE\_RECORD\_MATCHED'}$ (never legal title); $\text{Lot}=\text{'CERTIFIED\_ORGANIC'} \implies \exists \text{AccreditedCBCertificate}$ | `ERR_MISSING_ACCREDITED_ORGANIC_CERTIFICATE` | `422` |

---

## 4. Explicit Gate 2 Requirement Clarification & Change Proposals (`CP-P0-001` through `CP-P0-004`)

In accordance with Section 16 of the Corrective Review directive, the following technical refinements are logged as explicit **Change Proposals (`Status: Proposed — Pending Project Owner Approval`)**:

| Change Proposal ID | Target Requirement(s) | Summary of Proposed Clarification / Enhancement | Technical Justification | Status |
| :--- | :--- | :--- | :--- | :--- |
| **`CP-P0-001`** | `REQ-P0-DOM-002`, `REQ-P0-DOM-003` |1. Use **WGS84 Spheroidal Geodesic Area (`ST_Area(geom::geography, true)`)** as the universal India-wide area calculation method instead of per-parcel UTM zone projections.<br>2. Replace sole reliance on `NOT ST_Overlaps` with the **2D Interior Intersection Area Predicate** (blocking `ST_Equals`, `ST_Within`/`ST_Contains`, and partial overlaps $> \min(10\text{ m}^2, 1\%)$ while allowing shared `ST_Touches` bunds and auto-clipping GPS slivers $\le 10\text{ m}^2$). | Eliminates UTM zone boundary seams ($78^\circ\text{E}$, $84^\circ\text{E}$, $90^\circ\text{E}$) and closes the OGC DE-9IM loophole where `ST_Overlaps` returns `FALSE` for identical or fully nested plots. | **`Proposed` (Pending Owner Approval)** |
| **`CP-P0-002`** | `REQ-P0-PRV-002` | Make `user_accounts.phone_e164` nullable **only** when `account_lifecycle_status = 'REDACTED_ERASED'` (setting `phone_e164 = NULL` and crypto-shredding the user DEK on DPDP erasure instead of writing dummy strings like `'+910000000000_abcdef'`). | Preserves strict E.164 regex validation on active accounts while achieving genuine non-identifiable erasure and preserving foreign-key and audit-chain integrity. | **`Proposed` (Pending Owner Approval)** |
| **`CP-P0-003`** | `REQ-P0-SEC-001`, `REQ-P0-SEC-002` | Retain the 30-minute OTP lockout after 5 failed attempts, and add: (a) HMAC-only OTP storage, (b) 60s resend cooldown + 5/hr per-phone + 15/15m per-IP rate limits, (c) challenge-bound OTP verification (`otp_challenge_id` + device/subnet binding) so an unauthenticated remote attacker cannot trigger a third-party lockout DoS against a farmer's phone number. | Protects SMS cost budgets and prevents unauthenticated third-party account lockout DoS attacks while keeping the Master Specification's 30-minute lockout invariant intact. | **`Proposed` (Pending Owner Approval)** |
| **`CP-P0-004`** | `REQ-P0-SEC-005`, `REQ-P0-DOM-003` | Clarify in the Canonical Authorization Matrix that **`LAND_OWNER` is the primary authority to initiate and approve a `>20%` spatial area discrepancy override** (with reason + evidence attachment), while `PLATFORM_ADMIN` is restricted strictly to platform support/governance and cannot unilaterally mutate farm geometry, ownership shares, or crop/harvest records. | Eliminates ambiguity between support administration and farm domain ownership. | **`Proposed` (Pending Owner Approval)** |
