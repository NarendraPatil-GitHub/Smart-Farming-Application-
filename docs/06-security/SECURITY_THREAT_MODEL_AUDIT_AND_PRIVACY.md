# Security Architecture, Threat Model, Hash-Chained Audit & DPDP Privacy Compliance

- **Document ID**: `DOC-SEC-001`
- **Title**: Security Architecture, STRIDE Threat Model, AuthN/AuthZ Cooldowns, KYC Masking, Hash-Chained Audit & DPDP Act 2023 Compliance
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 4 — Identity, Security & Audit Architect
- **Reviewer Agent**: Agent 9 — Security & Privacy Review Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-09`, `WU-P0-10`, `WU-P0-11`, `WU-P0-14`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-SEC-001`..`005`, `REQ-P0-AUD-001`..`003`, `REQ-P0-PRV-001`..`002`
- **Related ADRs**: `ADR-0005`, `ADR-0006`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Security & Compliance Baseline; also covers /docs/15-compliance/)`

---

## 1. STRIDE Threat Model & Mitigation Matrix

| Threat ID | STRIDE Category | Attack Vector / Scenario | Severity | Architectural Mitigation | Verification Test ID |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `THR-01` | **Information Disclosure** (Cross-Tenant Leak) | Compromised or buggy API handler omits `WHERE tenant_id = ?` in Shared SaaS mode | **Critical** | PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY` on all tenant tables + non-superuser `argon_app_user` (`NOBYPASSRLS`) + fail-closed `app_current_tenant_id()` | `QA-RLS-001`..`004`, `SEC-RLS-001`..`003` |
| `THR-02` | **Spoofing** (OTP Brute-Force / PIN Bypass) | Attacker brute-forces 6-digit SMS OTP or attempts weak 4-digit PIN / device biometric fallback on shared rural phone | **High** | PIN and Biometric login hard-disabled (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`); 5 failed OTP attempts trigger mandatory **30-minute lockout** (`ERR_OTP_LOCKOUT_ACTIVE`) | `QA-AUTH-001`, `QA-AUTH-002` |
| `THR-03` | **Elevation of Privilege** (SIM Swap / Rapid Takeover) | Attacker hijacks account, changes registered phone number, and immediately transfers land ownership or alters payout bank account | **High** | Mandatory **15-minute cooldown** after `phone_changed_at` blocking all sensitive mutations (`ERR_PHONE_CHANGE_COOLDOWN_ACTIVE`) + dual-channel notification to old number | `QA-AUTH-003` |
| `THR-04` | **Spoofing** (Stolen Refresh Token Replay) | Attacker steals a mobile refresh token from network/storage and uses it after legitimate rotation | **High** | Single-use refresh token rotation tracked by `token_family_id`. Presenting a consumed refresh token immediately revokes the entire `token_family_id` (`ERR_REFRESH_TOKEN_REUSE_DETECTED`) | `QA-AUTH-004` |
| `THR-05` | **Elevation of Privilege** (Expired Farm Manager) | Former farm manager whose contract ended (`valid_to < today`) or was revoked attempts to create a crop cycle or harvest lot | **High** | Mandatory temporal check on `FarmManagementAssignment`: `status = 'ACTIVE' AND valid_from <= op_date AND (valid_to IS NULL OR valid_to >= op_date)` | `QA-CYCLE-001`, `QA-CYCLE-002`, `SEC-AUTHZ-001` |
| `THR-06` | **Tampering / Repudiation** (Audit Log Alteration) | Rogue insider or compromised service attempts to `UPDATE` or `DELETE` historical ownership or organic input logs | **Critical** | PostgreSQL `BEFORE UPDATE OR DELETE OR TRUNCATE` immutability trigger on `audit_events` + per-tenant SHA-256 hash chain + 1-hour sealed `audit_checkpoints` | `QA-AUD-001`..`003`, `SEC-AUD-001`..`002` |
| `THR-07` | **Tampering** (Voice Prompt Injection / Misheard Commit) | Adversarial speech transcript or background noise attempts to inject unauthorized commands or silently write wrong chemical doses | **High** | Prompt sanitization + mandatory `VoiceDraft` quarantine (`DRAFT_PENDING_CONFIRMATION`) + `<0.60` low-confidence block + ban on administrative voice targets | `QA-VOI-001`..`003`, `SEC-VOI-001` |
| `THR-08` | **Information Disclosure** (PII / Aadhaar / Bank Exposure) | API response, error log, or database dump exposes raw Aadhaar, PAN, or bank account numbers | **Critical** | Raw Aadhaar never stored (masked last-4 `XXXX-XXXX-1234` only); PAN & bank numbers encrypted with `AES-256-GCM` at rest and masked by default in all DTOs (`AB*****34F`, `********1234`) | `QA-PRV-001` |

---

## 2. Authentication, Token Rotation & Cooldown State Machines (`REQ-P0-SEC-001`..`004`)

### 2.1 Authentication Policy Rules
1. **Allowed Authentication Method (Phase 0)**: Mobile Phone (`E.164` `+91XXXXXXXXXX`) + 6-digit cryptographically random OTP (`CSPRNG`, TTL `300 seconds`).
2. **Explicitly Disabled Methods**:
   - `PIN_LOGIN`: Disabled (`pin_auth_enabled = false`). Any request with `grant_type = 'pin'` fails immediately with HTTP `403` (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`).
   - `BIOMETRIC_LOGIN`: Disabled (`biometric_auth_enabled = false`). Any request with `grant_type = 'biometric'` fails immediately with HTTP `403` (`ERR_AUTH_METHOD_DISABLED_IN_PHASE0`).
3. **30-Minute OTP Failed Attempt Lockout**:
   - Each failed OTP verification increments `user_accounts.failed_otp_attempts`.
   - When `failed_otp_attempts >= 5`, `otp_locked_until` is set to `NOW() + INTERVAL '30 minutes'` (`1800 seconds`) and an `AUTH_OTP_LOCKOUT_TRIGGERED` audit event is emitted.
   - Any OTP request or verification while `NOW() < otp_locked_until` is rejected with HTTP `429` (`ERR_OTP_LOCKOUT_ACTIVE`) and `retry_after_seconds`.
   - A successful login after lockout expiry resets `failed_otp_attempts = 0` and `otp_locked_until = NULL`.
4. **15-Minute Phone Number Change Cooldown**:
   - Updating `phone_e164` sets `phone_changed_at = NOW()`.
   - For the next **15 minutes (`900 seconds`)**, the Cooldown Guard blocks all high-sensitivity mutations (`UPDATE_LAND_RELATIONSHIP`, `APPROVE_SPATIAL_OVERRIDE`, `UPDATE_KYC_BANKING`, `GRANT_MANAGEMENT_ASSIGNMENT`, `DELETE_ACCOUNT`) with HTTP `403` (`ERR_PHONE_CHANGE_COOLDOWN_ACTIVE`).

---

## 3. Role-Based Access Control (RBAC) & Temporal Authority Matrix (`REQ-P0-SEC-005`)

| Operation / Capability | `LAND_OWNER` | `FARM_MANAGER` *(Requires Active Temporal Assignment)* | `WORKER` *(Requires Active Temporal Assignment)* | `VIEWER` | `PLATFORM_ADMIN` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Register / Modify `LandParcel` & `LandRelationship` Shares | **ALLOW** | DENY | DENY | DENY | ALLOW (Support Audit) |
| Approve `>20%` Spatial Area Discrepancy Override | **ALLOW** | DENY | DENY | DENY | **ALLOW** |
| Grant / Revoke `FarmManagementAssignment` | **ALLOW** | DENY | DENY | DENY | ALLOW |
| Update KYC / Bank Payout Details | **ALLOW** *(Subject to 15m Phone Cooldown)* | DENY | DENY | DENY | DENY |
| Create / Update `Plot` & `CropCycle` | **ALLOW** | **ALLOW** *(If assignment covers `start_date`)* | DENY | DENY | DENY |
| Record `ActivityRecord`, `HarvestRecord` & `EvidenceAttachment` | **ALLOW** | **ALLOW** *(If assignment covers `occurred_at`)* | **ALLOW** *(If assignment covers `occurred_at`)* | DENY | DENY |
| Create & Confirm `VoiceDraft` | **ALLOW** | **ALLOW** *(Within temporal window)* | **ALLOW** *(Within temporal window)* | DENY | DENY |
| Create `ProduceLot` from `HarvestRecord` | **ALLOW** | **ALLOW** *(Within temporal window)* | DENY | DENY | DENY |
| Read Farm, Plot, Crop Cycle & Lineage Records | **ALLOW** | **ALLOW** | **ALLOW** (Assigned Farm) | **ALLOW** | ALLOW (Masked PII) |

---

## 4. Append-Only SHA-256 Hash-Chained Audit & 1-Hour Checkpoint Design (`REQ-P0-AUD-001`..`003`)

### 4.1 `audit_events` Schema & Hash Calculation
Every state-changing transaction appends an event inside the same PostgreSQL transaction:
- `id`: `UUIDv7`
- `tenant_id`: `UUID` (RLS protected)
- `sequence_no`: `BIGINT NOT NULL` (strictly sequential `1, 2, 3, ...` per tenant via row-locked counter)
- `actor_user_id`: `UUID NULL`
- `action_type`: `VARCHAR(64) NOT NULL` (e.g., `'FARM_CREATED'`, `'VOICE_DRAFT_CONFIRMED'`, `'AUTH_TOKEN_FAMILY_REVOKED'`)
- `entity_type`: `VARCHAR(48) NOT NULL`
- `entity_id`: `UUID NOT NULL`
- `occurred_at`: `TIMESTAMPTZ NOT NULL`
- `payload_json`: `JSONB NOT NULL` (PII-masked before persistence)
- `prev_hash`: `CHAR(64) NOT NULL` (`'GENESIS_00000000000000000000000000000000000000000000000000000000'` for `sequence_no = 1`, else `event_hash` of `sequence_no - 1`)
- `event_hash`: `CHAR(64) NOT NULL` computed deterministically as:
  $$\text{event\_hash} = \text{SHA256}\Big(\text{prev\_hash} \mathbin{\Vert} \text{CanonicalJSON}\big(\{\text{tenant\_id}, \text{sequence\_no}, \text{actor\_user\_id}, \text{action\_type}, \text{entity\_type}, \text{entity\_id}, \text{occurred\_at\_iso}, \text{payload\_json}\}\big)\Big)$$

### 4.2 Database-Enforced Immutability Trigger
```sql
CREATE OR REPLACE FUNCTION prevent_audit_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'ERR_AUDIT_IMMUTABLE: Audit records are append-only and cannot be modified or deleted'
        USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_events_immutable
    BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_events
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_mutation();

CREATE TRIGGER trg_audit_checkpoints_immutable
    BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_checkpoints
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_mutation();
```

### 4.3 1-Hour (`60-Minute`) Immutable Audit Checkpoints (`audit_checkpoints`)
At the top of every hour (`window_start` to `window_end = window_start + INTERVAL '1 hour'`), the Checkpoint Sealer seals all `audit_events` for each active tenant in that 60-minute window into `audit_checkpoints`:
- `id`: `UUIDv7`
- `tenant_id`: `UUID`
- `checkpoint_seq`: `BIGINT NOT NULL`
- `window_start`: `TIMESTAMPTZ NOT NULL`
- `window_end`: `TIMESTAMPTZ NOT NULL` (`window_start + 60 minutes`)
- `first_sequence_no`: `BIGINT NOT NULL`
- `last_sequence_no`: `BIGINT NOT NULL`
- `event_count`: `INTEGER NOT NULL`
- `tip_event_hash`: `CHAR(64) NOT NULL`
- `previous_checkpoint_hash`: `CHAR(64) NOT NULL`
- `checkpoint_hash`: `CHAR(64) NOT NULL` (`SHA256(previous_checkpoint_hash || window_start || window_end || first_sequence_no || last_sequence_no || event_count || tip_event_hash)`)

---

## 5. PII/KYC Encryption, Masking & DPDP Act 2023 Compliance (`REQ-P0-PRV-001`..`002`)

1. **Mandatory Masking Rules**:
   - **Aadhaar Number**: Raw 12-digit Aadhaar is stripped at the ingestion boundary and **never written to disk or database**. Only `'XXXX-XXXX-' + last4` is stored in `aadhaar_last4_masked`.
   - **PAN Number**: Encrypted at rest using `AES-256-GCM` with authenticated associated data (`tenant_id || user_id`). All API responses format PAN as `AB*****34F` (first 2 + `*****` + last 3 characters).
   - **Bank Account Number**: Encrypted at rest using `AES-256-GCM`. All API responses format bank account numbers as `********1234` (masked prefix + last 4 digits).
2. **DPDP Act 2023 Rights Support**:
   - **Notice & Consent**: Explicit multilingual consent (`en`, `hi`, `mr`) recorded in `dpdp_consent_version` and `dpdp_consented_at`.
   - **Right to Data Portability / Export**: `GET /api/v1/privacy/export` generates a complete JSON bundle of the user's profile, land relationships, farms, plots, crop cycles, activities, and voice drafts.
   - **Right to Erasure / Redaction**: `POST /api/v1/privacy/erasure-request` anonymizes personal identifiers (`phone_e164 -> '+910000000000_' || left(id,6)`, `display_name -> 'REDACTED_USER'`, nulls encrypted PAN/Bank ciphertexts) while preserving `audit_events` hash-chain integrity (since `audit_events` never stored raw PII) and preserving historical `ProduceLot` agricultural traceability.
