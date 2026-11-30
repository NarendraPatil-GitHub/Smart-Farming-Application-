# Security Architecture, Threat Model, Audit Anchoring, DPDP Privacy, Auth Abuse Protection & Canonical Authorization

- **Document ID**: `DOC-SEC-001`
- **Title**: Security Architecture, STRIDE Threat Model, Audit External Anchoring, DPDP Privacy Architecture, OTP Abuse Protection & Canonical 15-Capability Authorization Matrix
- **Version**: `1.1.0` *(Gate 2 Corrective Review Revision)*
- **Status**: `Proposed` *(Pending Project Owner & Independent Reviewer Approval at Gate 2)*
- **Owner Agent**: Agent 4 — Identity, Security & Audit Architect
- **Reviewer Agent**: Agent 9 — Security & Privacy Review Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-09`, `WU-P0-10`, `WU-P0-11`, `WU-P0-14`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-SEC-001 v1.0.0`
- **Related Requirements**: `REQ-P0-SEC-001`..`005`, `REQ-P0-AUD-001`..`003`, `REQ-P0-PRV-001`..`002`
- **Related ADRs**: `ADR-0005`, `ADR-0006`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Corrective Review Baseline; also covers /docs/15-compliance/)`

---

## 1. Expanded STRIDE Threat Model (Incorporating Workstreams A, D, E, F & G)

| Threat ID | STRIDE Category | Attack Vector / Scenario | Severity | Architectural Mitigation & Residual Risk Disclosure | Verification Test ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `THR-01` | **Information Disclosure** (Application Query Bug) | Developer omits `WHERE tenant_id = $1` in Shared SaaS mode | **Critical** | PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY` on all tenant tables + non-superuser `argon_app_user` (`NOBYPASSRLS`) + fail-closed `app_current_tenant_id()` + composite `(tenant_id, id)` FKs. | `QA-RLS-001`..`004`, `SEC-RLS-001`..`002` |
| `THR-01A` | **Elevation of Privilege** (Compromised Runtime DB Role / Arbitrary SQL) | Attacker gains arbitrary SQL execution as `argon_app_user` and executes `SET LOCAL app.current_tenant_id = '<victim_uuid>'` | **Critical** | 100% parameterized queries + intra-transaction latch `app_bind_tenant_context()` preventing mid-tx context switching + private VPC DB isolation. **Explicit Residual Risk**: RLS alone cannot stop a compromised `argon_app_user` credential with direct SQL access in `SAAS_SHARED`; physical isolation is provided in `STANDALONE_DEDICATED`. | `SEC-RLS-003`..`005` |
| `THR-01B` | **Information Disclosure** (Connection Pool Leakage / Unwrapped `SET LOCAL`) | `SET LOCAL` executed outside `BEGIN...COMMIT` or stale GUC left on pooled connection | **High** | Repository layer enforces active transaction check before `app_bind_tenant_context()` + `ROLLBACK` on error + pool `release` hook executing `RESET app.current_tenant_id;`. | `SEC-RLS-006`, `SEC-RLS-007` |
| `THR-01C` | **Elevation of Privilege** (`SECURITY DEFINER` Bypass) | A `SECURITY DEFINER` function owned by table owner executes without RLS or with mutable `search_path` | **High** | `SECURITY DEFINER` banned for domain queries; `FORCE ROW LEVEL SECURITY` applies even to table owner (`argon_migrator`); any helper function enforces `SET search_path = pg_catalog, public` and `NOBYPASSRLS`. | `SEC-RLS-008` |
| `THR-02` | **Spoofing & DoS** (OTP Brute-Force, Flood & Third-Party Lockout DoS) | Attacker brute-forces 6-digit OTP, floods SMS gateway (`INT-01`), or intentionally sends 5 bad OTPs for a victim farmer's phone number to trigger a 30m account lockout DoS | **High** | PIN/Biometric hard-disabled; CSPRNG OTP stored as `HMAC-SHA256`; per-phone + per-IP/subnet sliding-window rate limits; anti-enumeration constant-envelope responses; verification bound to `otp_challenge_id` + proposed device/subnet-scoped lockout & adaptive friction (`DEC-009`). | `QA-AUTH-001`..`002`, `SEC-AUTH-005`..`008` |
| `THR-03` | **Elevation of Privilege** (SIM Swap / Rapid Takeover) | Attacker hijacks account, changes registered phone number, and immediately transfers land ownership or alters payout bank account | **High** | Mandatory **15-minute cooldown** after `phone_changed_at` blocking all sensitive mutations (`ERR_PHONE_CHANGE_COOLDOWN_ACTIVE`) + alert to previous phone number. | `QA-AUTH-003`, `SEC-AUTH-003` |
| `THR-04` | **Spoofing** (Stolen Refresh Token Replay) | Attacker replays a consumed refresh token | **High** | Single-use refresh token rotation tracked by `token_family_id`; replay immediately revokes entire `token_family_id` (`ERR_REFRESH_TOKEN_REUSE_DETECTED`). | `QA-AUTH-004`, `SEC-AUTH-004` |
| `THR-05` | **Elevation of Privilege** (Expired Manager or Over-Privileged `PLATFORM_ADMIN`) | Former farm manager whose assignment ended attempts offline/online mutation, or `PLATFORM_ADMIN` attempts to edit farmer ownership shares or create harvests | **High** | Canonical 15-Capability Authorization Matrix (Section 5); temporal check against `op_effective_date` AND `revoked_at`; `PLATFORM_ADMIN` restricted strictly to platform support/governance (denied on farmer domain mutations). | `QA-CYCLE-001`..`002`, `SEC-AUTHZ-001`..`004` |
| `THR-06` | **Tampering / Repudiation** (Privileged DB Compromise Rewriting Audit Chain) | Privileged DB attacker disables triggers in PostgreSQL, edits historical `audit_events`, and recomputes all downstream `event_hash` and `checkpoint_hash` rows in the database | **Critical** | In-DB triggers protect against `argon_app_user`, while **External Checkpoint Anchoring** (Section 2) replicates every 1-hour `checkpoint_hash` to an independent write-once WORM anchor outside the primary database trust domain. | `QA-AUD-001`..`003`, `SEC-AUD-001`..`005` |
| `THR-07` | **Tampering** (Voice Prompt Injection / Misheard Commit) | Adversarial speech transcript or background noise attempts unauthorized mutation | **High** | `VoiceDraft` quarantine (`DRAFT_PENDING_CONFIRMATION`) + `<0.60` low-confidence block + ban on administrative voice targets (`VOICE-001`..`022`). | `QA-VOI-001`..`003`, `SEC-VOI-001` |
| `THR-08` | **Information Disclosure & Schema Corruption** (PII Leak or Invalid E.164 Anonymization) | API exposes unmasked KYC/bank numbers, or DPDP erasure writes invalid E.164 placeholder strings or leaves erasable PII in restored backups | **Critical** | Raw Aadhaar never stored; PAN/Bank encrypted (`AES-256-GCM`) with per-user DEK (crypto-shredded on erasure); erasure sets `phone_e164 = NULL` under lifecycle constraint; backup restoration runs tombstone redaction replay before opening traffic. | `QA-PRV-001`..`005`, `SEC-PRV-001` |

---

## 2. Corrective Workstream D — Reassessed Audit Integrity, Concurrency & External Anchoring

### 2.1 Honest Distinction of the Seven Audit Integrity Concepts
To prevent architectural overclaiming, we distinguish seven distinct layers of audit integrity:

1. **Database Immutability (Runtime Role Layer)**: Revoking `UPDATE`, `DELETE`, and `TRUNCATE` from `argon_app_user` and installing `BEFORE UPDATE OR DELETE OR TRUNCATE` triggers prevents the application runtime from altering historical rows in `audit_events` or `audit_checkpoints`.
2. **Hash-Chain Tamper Detection (In-Database Layer)**: Linking each event's `event_hash` to its predecessor's `prev_hash` allows verifying sequential continuity against a known tip hash. **Explicit Limitation**: *A hash chain stored solely inside the primary PostgreSQL database does NOT protect against a privileged attacker (compromised DBA / superuser / `argon_migrator` / OS root) who can bypass triggers, modify a historical row, and recompute every subsequent `event_hash` and `checkpoint_hash` in milliseconds.*
3. **Checkpointing (Hourly Aggregation Layer)**: Sealing a summary row in `audit_checkpoints` every 60 minutes bounds verification windows to 1-hour segments (`first_sequence_no` to `last_sequence_no`, `event_count`, `tip_event_hash`).
4. **External Checkpoint Anchoring (Independent Trust Domain Layer)**: Replicating the signed 1-hour `checkpoint_hash` immediately upon generation to an **external, append-only WORM trust domain** whose credentials cannot delete or overwrite previously anchored checkpoints even if the primary PostgreSQL server and application runtime are 100% compromised.
5. **Privileged Database Compromise Detection**: When an attacker rewrites the primary database and recomputes the in-DB hash chain, the recomputed `checkpoint_hash` for window $W_k$ diverges from the immutable external anchor recorded at window $W_k$ in the independent WORM store.
6. **Forensic Investigation**: By comparing the primary database's `audit_checkpoints` against the External WORM Anchor Registry, investigators binary-search to the exact 1-hour window $W_k$ and sequence number `sequence_no` where divergence began.
7. **Recovery**: Once the tampered window is isolated, `audit_events` for that window are restored from write-once WAL archives / immutable PITR snapshots verified against the external WORM checkpoint hash.

### 2.2 Detailed Technical Specification of the Audit Subsystem

#### A. Deterministic Canonicalization (RFC 8785 JCS) & Hash Calculation
- **Canonicalization**: Before hashing, the event envelope is normalized to **UTF-8 Unicode Normalization Form C (NFC)** and serialized according to **RFC 8785 JSON Canonicalization Scheme (JCS)** (object keys sorted lexicographically by UTF-16 code units, zero insignificant whitespace, deterministic IEEE-754 number formatting, timestamps formatted in UTC ISO-8601 millisecond precision `YYYY-MM-DDTHH:mm:ss.sssZ`).
- **Hash Formula**:
  $$\text{event\_hash} = \text{LOWER}\Big(\text{HEX}\big(\text{SHA256}(\text{UTF8}(\text{prev\_hash} \mathbin{\Vert} \text{':' } \mathbin{\Vert} \text{JCS}(E_n)))\big)\Big)$$
  where $E_n$ contains `{ tenantId, sequenceNo, actorUserId, actionType, entityType, entityId, occurredAtIso, correlationId, payload }`, and for `sequenceNo = 1`, `prev_hash = 'GENESIS_00000000000000000000000000000000000000000000000000000000'`.

#### B. Concurrency Control & Per-Tenant Sequence Allocation (Preventing Forked Chains)
- **The Concurrency Problem**: If two concurrent transactions for the same `tenant_id` execute `SELECT MAX(sequence_no), event_hash FROM audit_events WHERE tenant_id = $1` under standard `READ COMMITTED` isolation without locking, both transactions will read the same `sequence_no = N` and `prev_hash = H_N`, causing either a unique-constraint crash or a forked hash chain!
- **Authoritative Solution (`audit_tenant_heads` Row-Level Serialization Table)**:
  ```sql
  CREATE TABLE audit_tenant_heads (
      tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE RESTRICT,
      last_sequence_no BIGINT NOT NULL DEFAULT 0,
      last_event_hash CHAR(64) NOT NULL DEFAULT 'GENESIS_00000000000000000000000000000000000000000000000000000000',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE audit_tenant_heads ENABLE ROW LEVEL SECURITY;
  ALTER TABLE audit_tenant_heads FORCE ROW LEVEL SECURITY;
  ```
  Inside the domain write transaction (at the final step immediately prior to `COMMIT` to minimize lock hold time to $< 1\text{ ms}$):
  1. Execute `SELECT last_sequence_no, last_event_hash FROM audit_tenant_heads WHERE tenant_id = app_current_tenant_id() FOR UPDATE;`.
  2. Compute `next_seq = last_sequence_no + 1` and `new_hash = SHA256(last_event_hash || ':' || JCS(E))`.
  3. `INSERT INTO audit_events (..., sequence_no, prev_hash, event_hash) VALUES (..., next_seq, last_event_hash, new_hash);`
  4. `UPDATE audit_tenant_heads SET last_sequence_no = next_seq, last_event_hash = new_hash, updated_at = NOW() WHERE tenant_id = app_current_tenant_id();`
  - Because the `FOR UPDATE` lock is scoped to a single `tenant_id` row, Tenant A never blocks Tenant B, and concurrent requests within the same tenant serialize deterministically with zero gaps and zero forks (`SEC-AUD-003`).

#### C. Transactional Consistency
- Domain state mutations and their corresponding `audit_events` insertion execute inside the **exact same PostgreSQL ACID transaction**. If `audit_events` insertion fails, the domain mutation rolls back automatically; if the domain mutation rolls back, no phantom audit event is persisted.

#### D. Hourly Checkpoint Generation & Checkpoint Failure Recovery
- Every hour on the hour, the Checkpoint Sealer queries tenants with new `audit_events` where `sequence_no > last_checkpointed_sequence_no` and `occurred_at < window_end`.
- **Idempotent Failure Recovery**: If the Checkpoint Sealer crashes or is delayed by 3 hours, on restart it iterates chronologically over each unsealed 1-hour `[window_start, window_end)` interval from the last sealed `audit_checkpoints.window_end` up to the current completed hour. A `UNIQUE (tenant_id, window_start, window_end)` constraint on `audit_checkpoints` prevents duplicate checkpoint rows on retry.

#### E. External Checkpoint Anchoring & Access Separation (Design Baseline — No Infrastructure Provisioned in Phase 0)
- **External Anchor Target**: Every sealed `audit_checkpoints` row is immediately exported as a signed JSON receipt (`checkpoint_hash`, `tenant_id`, `checkpoint_seq`, `window_start`, `window_end`, `first_sequence_no`, `last_sequence_no`, `tip_event_hash`) to an **Independent Audit Witness Store**:
  - **Production Architecture**: A separate cloud account's WORM Object Storage Bucket (AWS S3 Object Lock in `COMPLIANCE` mode with minimum 7-year retention, or GCP Bucket Lock) using a restricted write-only IAM role that grants **only `s3:PutObject` (with `If-None-Match: *` to forbid overwrite)** and **zero `s3:DeleteObject`, `s3:PutBucketObjectLockConfiguration`, or DB admin permissions**.
  - **Phase 0 Local Verification Mode**: Written to a separated append-only witness manifest outside the PostgreSQL database (`AuditWitnessAnchorPort`) so `SEC-AUD-004` can simulate a privileged DBA rewriting PostgreSQL tables and verify that the cross-check against the external witness anchor detects the database rewrite (`ERR_EXTERNAL_ANCHOR_MISMATCH`).

---

## 3. Corrective Workstream E — Reassessed Privacy & DPDP Act 2023 Architecture

### 3.1 Important Legal Boundary Disclaimer
> **Non-Equivalence of Technical Controls and Legal Compliance**: The technical controls defined in this specification (consent logging, encryption, masking, data export, and PII erasure/redaction) provide the **engineering capabilities** required to support compliance with the Digital Personal Data Protection (DPDP) Act, 2023 (India). **Technical design alone does not establish legal compliance.** Full compliance requires the Project Owner's legal counsel to ratify privacy notices in English, Hindi, and Marathi, establish organizational Data Fiduciary governance, execute Data Processing Agreements (DPAs) with all third-party sub-processors (`INT-01`..`INT-14`), and fulfill statutory breach notification and grievance redressal obligations.

### 3.2 Complete Data Inventory, Classification, Purpose & Lawful Basis Matrix

| Data Category | Specific Fields & Tables | Classification Tier | Processing Purpose | DPDP Act 2023 Lawful Basis | Retention Period & Statutory Exceptions |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Account Identity & Contact** | `phone_e164`, `display_name` (`user_accounts`) | `PII_SENSITIVE` | Authentication (OTP), security alerts, farm ownership/assignment attribution | **Section 6 Explicit Consent** (collected at registration in `en`/`hi`/`mr`) | Active account duration; redacted to `NULL` / `'REDACTED_DATA_PRINCIPAL'` within 72 hours of verified erasure request. |
| **KYC & Financial Payout Identifiers** | `aadhaar_last4_masked`, `pan_encrypted`, `bank_account_encrypted` (`user_accounts`) | `PII_RESTRICTED_KYC_FINANCIAL` | Optional identity verification & B2B marketplace seller settlement (Phase 1C) | **Section 6 Explicit Granular Consent** + Statutory Tax/Financial record rules | Raw Aadhaar **never** collected/stored (last-4 mask only). Encrypted PAN/Bank purged & DEK crypto-shredded upon erasure unless an active unresolved B2B tax/settlement hold applies (Income Tax Act / GST 8-year statutory invoice retention exception). |
| **Land Survey & Tenure Records** | `survey_gat_number`, `boundary_geojson`, `holder_display_name`, `ownership_share_pct` (`land_parcels`, `land_relationships`) | `INTERNAL_OPERATIONAL` / `PII_SENSITIVE` (when linked to natural person) | Recording farm geometry, tenure completeness, and traceability origin | **Section 6 Consent**; for co-owner names declared by primary farmer, marked `PROVISIONAL_UNCONSENTED_THIRD_PARTY` until verified or redacted on objection | Retained while farm is active; on user erasure, personal holder name is redacted while parcel geometry and anonymized produce lot origin are retained for downstream food-safety/organic traceability. |
| **Voice Audio & Transcripts** | `audio_attachment_id`, `raw_transcript` (`voice_drafts`, `evidence_attachments`) | `PII_SENSITIVE` (Biometric voiceprint risk) | Speech-to-text draft creation & audit evidence of confirmed farm activities | **Section 6 Explicit Consent** (opt-in microphone & voice draft notice) | Unconfirmed drafts purged after **30 days** (expired at 72h). Confirmed voice audio retained with activity evidence or purged upon DPDP erasure request. |
| **Field Evidence Photos & Videos** | `storage_object_key`, `gps_lat`, `gps_lng` (`evidence_attachments`) | `INTERNAL_OPERATIONAL` | Proof of cultivation activities & organic input compliance | **Section 6 Consent** / Contractual performance | **5 years** (NPOP 3-year conversion + 2-year certification audit window); user attribution pseudonymized upon account erasure. |
| **Security & Mutation Audit Logs** | `actor_user_id` (`UUIDv7`), `action_type`, `payload_json` (`audit_events`) | `INTERNAL_OPERATIONAL` (Pseudonymized by design — **zero raw PII in `payload_json`**) | Security forensics, non-repudiation, and organic/traceability integrity | **Section 7 / Section 17(2) Legitimate Security & Statutory Audit Exception** | **7 years** immutable retention. Because `audit_events` stores only `actor_user_id` (`UUIDv7`) and masked/hash references (never raw phone, name, PAN, or bank numbers), erasing `user_accounts` PII leaves zero personal data in `audit_events` without breaking the SHA-256 hash chain! |

### 3.3 Corrected Phone-Number Erasure & Anonymization vs. Pseudonymization Architecture

#### A. Why Invalid E.164 Strings Are Prohibited
In `v1.0.0`, an example showed replacing `phone_e164` with `'+910000000000_' || left(id,6)`. The independent review rightly rejected this because:
1. It violates the `^\+91[6-9][0-9]{9}$` E.164 check constraint (and length `VARCHAR(16)`).
2. Retaining a deterministic prefix of the ID inside a contact column is **pseudonymization**, not true erasure of the contact identifier.

#### B. Authoritative Erasure & Crypto-Shredding Protocol (`REQ-P0-PRV-002`)
1. **Strict Separation of Anonymization vs. Pseudonymization**:
   - **During Active Account Lifecycle**: `audit_events` and operational tables (`activity_records`, `harvest_records`) are **pseudonymized**—they reference only `user_id` (`UUIDv7`) and never duplicate `phone_e164`, `display_name`, `pan`, or `bank_account`.
   - **Upon Verified DPDP Erasure Request**:
     1. **Re-Authentication & Cooldown Check**: The requesting user must authenticate via a fresh OTP challenge and must not be within the 15-minute phone-change cooldown window (`BR-P0-04`).
     2. **Nullification of Identifiable Columns**: Inside a transaction, `user_accounts` is updated to:
        - `account_lifecycle_status = 'REDACTED_ERASED'`
        - `phone_e164 = NULL` (satisfied by the lifecycle check constraint `CHECK ((account_lifecycle_status = 'REDACTED_ERASED' AND phone_e164 IS NULL) OR (account_lifecycle_status <> 'REDACTED_ERASED' AND phone_e164 ~ '^\+91[6-9][0-9]{9}$'))`)
        - `display_name = 'REDACTED_DATA_PRINCIPAL'`
        - `aadhaar_last4_masked = NULL`
        - `pan_encrypted = NULL`
        - `bank_account_encrypted = NULL`
        - `erased_at = NOW()`
     3. **Crypto-Shredding of Envelope Key**: The per-user Data Encryption Key (`pii_encryption_key_id`) in the key vault is permanently destroyed, rendering any historical ciphertext copy of `pan_encrypted` or `bank_account_encrypted` in old database backups mathematically undecryptable.
     4. **Session & Token Revocation**: All `auth_session_families` and `otp_challenges` for the user are immediately revoked and purged.
     5. **Result**: Once `user_accounts` PII columns and the user's DEK are destroyed, the internal `UUIDv7` (`user_id`) referenced in historical `activity_records`, `produce_lots`, and `audit_events` no longer links to any natural person's name, phone number, or KYC identifier—achieving irreversible **anonymization** of the historical graph node while preserving 100% SQL referential integrity and SHA-256 audit chain continuity (`QA-PRV-003`).

#### C. Backup Retention & Post-Restore Tombstone Replay
- Encrypted database PITR backups (`WAL` + snapshots) are retained on a **35-day rolling window** and cannot be surgically edited in cold storage.
- To prevent "resurrection of erased PII" if a disaster-recovery PITR restore ever rolls the database back to a timestamp prior to an erasure event:
  - Every executed erasure writes an entry containing only `(tenant_id, user_id, erased_at, erasure_receipt_hash)` to the **External WORM Witness Store** (alongside the audit checkpoints).
  - Runbook step `DR-RESTORE-04` automatically replays all external erasure tombstones against `user_accounts` **before** opening the restored database to application traffic (`QA-PRV-004`).

#### D. Third-Party Sub-Processor Deletion Obligations
- Executing an erasure request enqueues an asynchronous `SubProcessorErasureJob` across external adapter ports that store user data (`INT-01` SMS logs, `INT-03` Push device tokens, `INT-11` Object Storage KYC/Voice objects) and records the sub-processor deletion acknowledgment IDs (`QA-PRV-005`).

---

## 4. Corrective Workstream F — Expanded OTP & Authentication Abuse-Protection Model

To protect rural users and platform availability against OTP flooding, SMS toll fraud, enumeration, and third-party lockout Denial-of-Service (DoS), Phase 0 enforces a 21-point authentication security architecture:

| # | Control Dimension | Authoritative Technical Specification | Verification Test ID |
| :- | :--- | :--- | :--- |
| 1 | **OTP Request Rate Limiting (Per-Phone)** | - Minimum **60-second resend cooldown** between consecutive OTP requests for the same `phone_e164` (`ERR_OTP_RESEND_COOLDOWN`, HTTP `429`).<br>- Maximum **5 OTP requests per 1 hour** and **10 OTP requests per 24 hours** per phone number. | `SEC-AUTH-005` |
| 2 | **Per-IP & `/24` Subnet Rate Limiting** | Sliding-window counter enforces max **15 OTP generation requests per 15 minutes per source IP** and max **40 per `/24` IPv4 subnet (or `/64` IPv6 prefix)** to absorb rural carrier-grade NAT (CGNAT) while blocking single-host floods. | `SEC-AUTH-005` |
| 3 | **Device-Based Controls** | Clients pass `X-Device-Install-ID` (`UUIDv4/v7` bound to local keystore). Max **5 distinct phone numbers** may request an OTP from a single `X-Device-Install-ID` within 24 hours (accommodating shared family phones while blocking emulator farms). | `SEC-AUTH-005` |
| 4 | **Distributed Rate-Limiting State** | Rate-limit counters are persisted in shared atomic storage (PostgreSQL `auth_rate_limits` with `INSERT ... ON CONFLICT DO UPDATE` in Phase 0; Redis cluster in Phase 1 scale) so limits apply uniformly across all container replicas. | `SEC-AUTH-005` |
| 5 | **Cryptographic OTP Generation** | 6-digit numeric code (`100000`–`999999`) generated exclusively via OS CSPRNG (`crypto.randomInt(100000, 1000000)`). `Math.random()` is banned by linter rule. | `QA-AUTH-002` |
| 6 | **Hashed OTP Storage (Zero Plaintext)** | Plaintext OTP codes are **never** stored in the database or written to logs. `otp_challenges` stores only `otp_code_hmac = HMAC_SHA256(OTP_PEPPER_SECRET, challenge_id || phone_e164 || otp_code)`. Verification compares HMACs using constant-time `crypto.timingSafeEqual`. | `SEC-AUTH-007` |
| 7 | **OTP Expiration (TTL)** | Strictly **300 seconds (5 minutes)** from `created_at`. Expired challenges return `ERR_OTP_EXPIRED` (HTTP `401`). | `QA-AUTH-002` |
| 8 | **Prior OTP Invalidation on Resend** | Issuing a new OTP for a phone number immediately sets `invalidated_at = NOW()` on all previous unconsumed `otp_challenges` for that phone number. Only the latest active `otp_challenge_id` can be verified. | `SEC-AUTH-007` |
| 9 | **Concurrent OTP Request & Atomic Consumption** | Verification executes an atomic single-statement update: `UPDATE otp_challenges SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > NOW() RETURNING *;`. Concurrent replay of the same valid OTP within the same millisecond results in exactly 1 winner and 1 rejection (`ERR_OTP_ALREADY_CONSUMED`). | `SEC-AUTH-007` |
| 10 | **Successful Verification Behavior** | Resets `failed_otp_attempts = 0` and `otp_locked_until = NULL`, consumes the `otp_challenge_id`, creates a new `auth_session_families` record (`token_family_id`), and emits `AUTH_OTP_LOGIN_SUCCESS` to `audit_events`. | `QA-AUTH-002` |
| 11 | **Lockout Policy & Third-Party Lockout DoS Mitigation** | **Baseline Policy Retained (`REQ-P0-SEC-002`)**: 5 consecutive failed OTP verification attempts trigger a **30-minute (`1800s`) lockout** (`ERR_OTP_LOCKOUT_ACTIVE`).<br>**Mitigating Third-Party Lockout DoS**:<br>1. *Challenge-Bound Verification*: `POST /api/v1/auth/otp/verify` requires the opaque `otp_challenge_id` (UUIDv7) returned to the device that initiated `/otp/request` AND matches the requesting `X-Device-Install-ID` / IP subnet. An external attacker who does not possess the active `otp_challenge_id` cannot increment `failed_otp_attempts` against the victim's phone number!<br>2. *Proposed Enhancement (`DEC-009` — Pending Owner Review)*: Scope failed-attempt counters to `(phone_e164, device_install_id)` for unauthenticated callers while keeping a hard cap of 10 global failures per phone number so an attacker on a different IP/device cannot trivially DoS the legitimate farmer's device. | `QA-AUTH-002`, `SEC-AUTH-008` |
| 12 | **Phone Enumeration Prevention & Response Consistency** | `POST /api/v1/auth/otp/request` always returns HTTP `202 Accepted` with identical JSON schema `{ challengeId, expiresInSeconds: 300, resendCooldownSeconds: 60 }` and constant minimum response floor (`50ms` jitter-padded) regardless of whether `phone_e164` belongs to an existing account or a new user. | `SEC-AUTH-006` |
| 13 | **SMS Provider (`INT-01`) Failures & Circuit Breaker** | If `INT-01` returns a transient gateway timeout/5xx, the adapter retries up to 2 times with exponential backoff (`200ms`, `600ms`) and fails over to secondary SMS route if configured. If delivery fails permanently, the challenge is voided and the user's rate-limit quota for that failed dispatch is refunded so the farmer is not penalized for provider downtime. | `QA-INT-001` |
| 14 | **Adaptive Anti-Abuse & Risk-Based Friction** | When an IP subnet or ASN exceeds 50% of its rate-limit bucket or triggers $\ge 3$ failed OTP attempts across different phones, responses require a signed Proof-of-Work / Turnstile CAPTCHA token (`X-Anti-Abuse-Token`) before dispatching SMS via `INT-01`. | `SEC-AUTH-008` |
| 15 | **Audit & Security Alerting** | Every OTP lockout (`AUTH_OTP_LOCKOUT_TRIGGERED`), phone number change (`USER_PHONE_CHANGED_COOLDOWN_STARTED`), and refresh token reuse event (`AUTH_TOKEN_REUSE_FAMILY_REVOKED`) writes a tamper-evident record to `audit_events` and increments security anomaly metrics. | `QA-AUD-001` |

---

## 5. Corrective Workstream G — Canonical 15-Capability Authorization Model

To eliminate any ambiguity across Requirements, Business Rules, Security, API, Domain, and QA documents, the table below is the **single authoritative Capability & Temporal Authority Matrix** for Phase 0.

### 5.1 Role Boundary Definitions
1. **`LAND_OWNER`**: Primary tenant/parcel owner holding full legal/operational authority over the tenant's land parcels, ownership shares, management delegations, KYC/banking details, and >20% spatial overrides.
2. **`FARM_MANAGER`**: Delegated operational manager bound to a specific `farm_id` via a `FarmManagementAssignment`. Can manage plots, crop cycles, activities, harvests, produce lots, and voice drafts on that farm **only during their active temporal assignment window**. Cannot modify land ownership shares, delegate other managers, or edit owner KYC/banking.
3. **`WORKER`**: Delegated field worker bound to a specific `farm_id` via a `FarmManagementAssignment`. Can record cultivation activities, harvests, evidence attachments, and voice drafts on that farm **only during their active temporal assignment window**. Cannot create/modify plots, crop cycles, or produce lots.
4. **`VIEWER`**: Read-only stakeholder (e.g., family member, advisor, auditor) bound to a specific `farm_id` or tenant. Can read operational farm, plot, crop cycle, and lineage records with **all restricted PII/KYC/banking fields masked**. Zero write permissions.
5. **`PLATFORM_ADMIN` (Platform Support & Governance Role — NOT a Farm Domain Owner)**:
   - `PLATFORM_ADMIN` is strictly an **administrative support, entitlement governance, and audit verification role**.
   - `PLATFORM_ADMIN` **CANNOT** create or modify farmer `LandParcel` records, `LandRelationship` ownership shares, `FarmManagementAssignment` delegations, `Plot` boundaries, `CropCycle` records, `ActivityRecord` entries, `HarvestRecord` entries, `ProduceLot` batches, `VoiceDraft` entries, or user KYC/banking details, and **CANNOT** view unmasked PAN/Bank/Aadhaar data.
   - For `>20%` spatial area discrepancy overrides (`REQ-P0-DOM-003`), **`LAND_OWNER` is the primary authorizing authority** (requiring signed reason + documentary evidence attachment). `PLATFORM_ADMIN` may only co-verify or audit an owner-submitted override ticket when support review is requested, never unilaterally overriding farm geometry without the `LAND_OWNER`.

### 5.2 Canonical 15-Capability Authorization Matrix

| # | Capability / Domain Operation | `LAND_OWNER` | `FARM_MANAGER` *(Scoped to Assigned `farm_id`)* | `WORKER` *(Scoped to Assigned `farm_id`)* | `VIEWER` *(Scoped to Assigned `farm_id`)* | `PLATFORM_ADMIN` *(Support & Governance Only)* | Temporal Authority Reference Timestamp ($t_{\text{effective}}$) & Cooldown Rule |
| :- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| 1 | **Register / Update `LandParcel` Metadata & Geometry** | **ALLOW** | DENY | DENY | DENY | DENY | Blocked during **15m Phone-Change Cooldown** (`BR-P0-04`) |
| 2 | **Create / Modify `LandRelationship` & Ownership Shares (`<=100%`)** | **ALLOW** | DENY | DENY | DENY | DENY | Blocked during **15m Phone-Change Cooldown** (`BR-P0-04`) |
| 3 | **Authorize `>20%` Spatial Area Discrepancy Override (+ Evidence Doc)** | **ALLOW** *(Requires `override_reason` + `evidence_attachment_id`)* | DENY | DENY | DENY | **CO-VERIFY ONLY** *(Cannot initiate without `LAND_OWNER`)* | Blocked during **15m Phone-Change Cooldown** (`BR-P0-04`) |
| 4 | **Grant / Revoke `FarmManagementAssignment`** | **ALLOW** | DENY | DENY | DENY | DENY | Blocked during **15m Phone-Change Cooldown** (`BR-P0-04`) |
| 5 | **Update User KYC (`Aadhaar Last-4`, `PAN`) & Bank Account Details** | **ALLOW** *(Own account)* | **ALLOW** *(Own account only)* | **ALLOW** *(Own account only)* | DENY | DENY | Blocked during **15m Phone-Change Cooldown** (`BR-P0-04`) |
| 6 | **Create / Archive `Farm` & Update Farm Alias** | **ALLOW** | DENY *(Create/Archive)* / **ALLOW** *(Update Alias if active)* | DENY | DENY | DENY | For Manager alias edit: assignment active at $t_{\text{effective}} = \text{current\_date}$ |
| 7 | **Create / Update `Plot` Geometry & Mutable `display_alias`** | **ALLOW** | **ALLOW** *(Within `<=20%` area discrepancy; `>20%` requires `LAND_OWNER`)* | DENY | DENY | DENY | Assignment active at $t_{\text{effective}} = \text{current\_date}$ (online) or `occurred_at::date` (offline sync) |
| 8 | **Create / Transition `CropCycle` (`<=100%` Plot Area Allocation)** | **ALLOW** | **ALLOW** | DENY | DENY | DENY | Assignment active on **$t_{\text{effective}} = \text{CropCycle.start\_date}$** AND not revoked prior to operation (`BR-P0-12`) |
| 9 | **Record `ActivityRecord` & Upload `EvidenceAttachment`** | **ALLOW** | **ALLOW** | **ALLOW** | DENY | DENY | Assignment active on **$t_{\text{effective}} = \text{ActivityRecord.occurred\_at::date}$** AND `(revoked_at IS NULL OR revoked_at > occurred_at)` |
| 10 | **Record `HarvestRecord`** | **ALLOW** | **ALLOW** | **ALLOW** | DENY | DENY | Assignment active on **$t_{\text{effective}} = \text{HarvestRecord.harvest\_date}$** AND `(revoked_at IS NULL OR revoked_at > created_at)` |
| 11 | **Create / Update `ProduceLot` from `HarvestRecord` Entries** | **ALLOW** | **ALLOW** | DENY | DENY | DENY | Assignment active on **$t_{\text{effective}} = \text{current\_date}$** |
| 12 | **Create `VoiceDraft` (`en`/`hi`/`mr`)** | **ALLOW** | **ALLOW** | **ALLOW** | DENY | DENY | Assignment active at draft creation timestamp |
| 13 | **Confirm `VoiceDraft` -> Commit `ActivityRecord` or `HarvestRecord`** | **ALLOW** | **ALLOW** | **ALLOW** | DENY | DENY | Re-verified at confirmation time against target entity's **$t_{\text{effective}}$ (`occurred_at` / `harvest_date`)** (`VOICE-014`) |
| 14 | **Read Farm, Plot, Crop Cycle, Activity, Harvest & Produce Lot Lineage** | **ALLOW** *(All tenant farms)* | **ALLOW** *(Assigned farms)* | **ALLOW** *(Assigned farms)* | **ALLOW** *(Assigned farms)* | **ALLOW** *(Support read — audited)* | Read access requires current active membership/assignment |
| 15 | **View Masked PII (`XXXX-XXXX-1234`, `AB*****34F`, `********1234`) & Manage Tenant Entitlements / Verify Audit Checkpoints** | **ALLOW** *(Own tenant masked PII & audit verification; cannot edit own plan ceilings)* | DENY *(Cannot view owner KYC/bank)* | DENY | DENY | **ALLOW** *(Manage `TenantEntitlement`, verify audit chain, view masked support metadata — zero unmasked PII access)* | Every `PLATFORM_ADMIN` action emits a mandatory `PLATFORM_ADMIN_SUPPORT_ACTION` audit event |

### 5.3 Formal Temporal Authority Predicate (`BR-P0-12` — Reconciled for Online & Offline Sync)
For any operation on `farm_id` by an actor with role `FARM_MANAGER` or `WORKER`, let $d_{\text{eff}}$ be the operation's effective date (`start_date`, `occurred_at::date`, or `harvest_date`) and $t_{\text{op}}$ be the timestamp the actor performed the operation (`NOW()` for online requests; client `occurred_at` for offline sync queue items, subject to $\text{occurred\_at} \le \text{NOW()}$):

$$\text{HasTemporalAuthority}(\text{user}, \text{farm}, d_{\text{eff}}, t_{\text{op}}) \iff \exists a \in \text{FarmManagementAssignments}:$$
$$a.\text{tenant\_id} = \text{tenant} \land a.\text{farm\_id} = \text{farm} \land a.\text{assigned\_user\_id} = \text{user}$$
$$\land \; a.\text{valid\_from} \le d_{\text{eff}} \land (a.\text{valid\_to IS NULL} \lor a.\text{valid\_to} \ge d_{\text{eff}})$$
$$\land \; \Big((a.\text{status} = \text{'ACTIVE'} \land a.\text{revoked\_at IS NULL}) \lor (\text{is\_offline\_sync} = \text{true} \land a.\text{revoked\_at} > t_{\text{op}})\Big)$$
