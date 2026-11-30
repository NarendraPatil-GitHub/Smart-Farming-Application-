# REST API Standards, Reconciled Authorization Matrix & OpenAPI 3.1 (v0.1) Foundation Contract

- **Document ID**: `DOC-API-001`
- **Title**: REST API Design Standards, Authentication/Authorization Headers, Reconciled Endpoint Capability Matrix, Deterministic Error Catalog & OpenAPI 3.1 v0.1 Specification
- **Version**: `1.1.0` *(Gate 2 Corrective Review Revision)*
- **Status**: `Proposed` *(Pending Project Owner & Independent Reviewer Approval at Gate 2)*
- **Owner Agent**: Agent 5 — Core Backend & API Engineer
- **Reviewer Agent**: Agent 8 (Independent QA) & Agent 9 (Security)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-18`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-API-001 v1.0.0`
- **Related Requirements**: `REQ-P0-TEN-003`, `REQ-P0-SEC-001`..`005`, `REQ-P0-VOI-001`, `REQ-P0-SYN-001`, `REQ-P0-EXT-001`
- **Related ADRs**: `ADR-0004`, `ADR-0005`, `ADR-0007`, `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/06-security/SECURITY_THREAT_MODEL_AUDIT_AND_PRIVACY.md` (Section 5 Canonical 15-Capability Authorization Matrix)

---

## 1. REST API Design & Versioning Standards

1. **URI Versioning**: All Phase 0 and Phase 1 REST endpoints are prefixed with `/api/v1/`.
2. **Mandatory Request Headers**:
   - `Authorization: Bearer <access_jwt>` (Required on all authenticated endpoints; `tenant_id` and `user_id` are bound exclusively from verified JWT claims—any forged `X-Tenant-ID` header is rejected/ignored per Workstream A).
   - `Accept-Language: en | hi | mr` (Defaults to tenant's `primary_locale` or `en`).
   - `Idempotency-Key: <UUIDv7>` (Mandatory on all `POST` and `PATCH` state-mutating requests; cached in PostgreSQL for 24 hours per tenant).
   - `X-Correlation-ID: <UUIDv7>` (Echoed in response headers and written to structured logs and `audit_events`).
   - `X-Device-Install-ID: <UUID>` (Used on `/api/v1/auth/otp/*` for challenge-bound verification and device rate-limiting per Workstream F).
3. **Cursor-Based Pagination**: Collection endpoints use keyset pagination on `UUIDv7` (`?limit=25&after_id=<uuidv7>`).

---

## 2. Standard Response & Error Envelope Schema

### 2.1 Success Envelope (`200 OK`, `201 Created`, `202 Accepted`)
```json
{
  "success": true,
  "correlationId": "01937b5e-4c00-7000-8000-000000000001",
  "data": { ... },
  "meta": {
    "tenantId": "01937b5e-0001-7000-8000-000000000001",
    "deploymentTier": "SAAS_SHARED",
    "locale": "mr"
  }
}
```

### 2.2 Anti-Enumeration Constant Envelope for `POST /api/v1/auth/otp/request` (`202 Accepted`)
Regardless of whether `phoneE164` is already registered or belongs to a new user, the endpoint returns the exact same HTTP `202 Accepted` envelope (with `50ms` minimum jitter-padded response floor):
```json
{
  "success": true,
  "correlationId": "01937b5e-4c00-7000-8000-000000000009",
  "data": {
    "challengeId": "01937b5e-5100-7000-8000-000000000099",
    "expiresInSeconds": 300,
    "resendCooldownSeconds": 60
  }
}
```

---

## 3. Reconciled Phase 0 OpenAPI 3.1 (v0.1) Endpoint Catalog (Aligned 100% with Canonical Authorization Matrix)

| Method & Path | Domain Module | Summary & Key Invariants Enforced | Permitted Roles (Per Canonical Matrix `DOC-SEC-001` Sec 5) | Temporal Authority / Cooldown Rule |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/v1/health` | Observability | Liveness/readiness probe verifying `argon_app_user NOBYPASSRLS`, `relforcerowsecurity = true`, and adapter mock mode | Public / Internal | N/A |
| `POST /api/v1/auth/otp/request` | Identity & Auth | Request 6-digit CSPRNG OTP (`HMAC-SHA256` stored); enforces 60s resend cooldown, 5/hr phone limit, 15/15m IP limit, and 30m lockout check (`BR-P0-03`) | Public | Per-Phone & Per-IP Rate Limits |
| `POST /api/v1/auth/otp/verify` | Identity & Auth | Verify OTP bound to `challengeId` + `X-Device-Install-ID`; atomic single-use consumption; issues 15m Access JWT + 30d Refresh Token (`token_family_id`) | Public (Challenge-Bound) | 5 failures -> 30m Lockout (`SEC-AUTH-008`) |
| `POST /api/v1/auth/token/refresh` | Identity & Auth | Rotate single-use refresh token; revokes entire `token_family_id` on replay (`BR-P0-06`) | Refresh Token | N/A |
| `POST /api/v1/auth/pin` & `/biometric` | Identity & Auth | Always returns HTTP `403` `ERR_AUTH_METHOD_DISABLED_IN_PHASE0` (`BR-P0-05`) | Disabled | Always Denied |
| `PATCH /api/v1/users/me/phone` | Identity & Auth | Change registered phone number (requires OTP verification); activates **15-minute cooldown** (`BR-P0-04`) | Authenticated User (Own Account) | Starts 15m Cooldown |
| `PATCH /api/v1/users/me/kyc-banking` | Identity & Privacy | Update masked Aadhaar last-4, encrypted PAN, or encrypted Bank Account (own account only) | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` (Own Account Only) | Blocked during **15m Phone Cooldown** |
| `POST /api/v1/land-parcels` | Land & Spatial | Register `LandParcel` (`MultiPolygon`, WGS84 spheroidal geodesic area, `public_display_id` with `UNK` fallback) | **`LAND_OWNER` ONLY** | Blocked during **15m Phone Cooldown** |
| `POST /api/v1/land-parcels/{id}/relationships` | Land & Tenure | Add/update owner or lease share; rejects $>100.00\%$ sum (`BR-P0-11`); `INT-05` lookup recorded as `'GOVT_SOURCE_RECORD_MATCHED'` (never legal title) | **`LAND_OWNER` ONLY** | Blocked during **15m Phone Cooldown** |
| `POST /api/v1/farms` | Farm & Entitlements | Create `Farm` (`MultiPolygon`); checks `tenant_entitlements.max_farms` (`REQ-P0-TEN-003`) & polygon validity | **`LAND_OWNER` ONLY** | Blocked during **15m Phone Cooldown** |
| `POST /api/v1/farms/{id}/assignments` | Temporal Authority | Delegate or revoke `FARM_MANAGER`, `WORKER`, or `VIEWER` authority with `valid_from` / `valid_to` / `revoked_at` | **`LAND_OWNER` ONLY** | Blocked during **15m Phone Cooldown** |
| `POST /api/v1/plots` | Plot & Spatial | Create contiguous `Plot` (`Polygon`, optional holes); validates containment in `Farm` ($0.5\text{m}$ buffer), 2D interior intersection against sibling plots (`BR-P0-08`), and WGS84 spheroidal area discrepancy (`<=5%`, `5–20%` ack, `>20%` requires **`LAND_OWNER`** override + evidence doc) | `LAND_OWNER`, `FARM_MANAGER` *(Manager allowed up to `<=20%` discrepancy; `>20%` override requires `LAND_OWNER`)* | For `FARM_MANAGER`: active assignment on $t_{\text{effective}} = \text{current\_date}$ |
| `PATCH /api/v1/plots/{id}/alias` | Identity & Alias | Rename mutable `display_alias` (`en`/`hi`/`mr`); rejects modification of `public_display_id` (`BR-P0-02`) | `LAND_OWNER`, `FARM_MANAGER` | For `FARM_MANAGER`: active assignment on `current_date` |
| `POST /api/v1/crop-cycles` | Crop & Authority | Create `CropCycle`; checks active `FarmManagementAssignment` on **`start_date`** (`BR-P0-12`) and $\sum \text{allocated\_area\_pct} \le 100.00\%$ | `LAND_OWNER`, `FARM_MANAGER` | For `FARM_MANAGER`: active assignment covering `CropCycle.start_date` |
| `POST /api/v1/activities` | Cultivation | Record manual `ActivityRecord` with optional SHA-256 `EvidenceAttachment` and versioned `INT-06` advisory input check | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` | Active assignment covering `ActivityRecord.occurred_at::date` |
| `POST /api/v1/harvests` | Harvest & Lineage | Record `HarvestRecord` linked to `CropCycle` | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` | Active assignment covering `HarvestRecord.harvest_date` |
| `POST /api/v1/produce-lots` | Traceability | Aggregate same-variety `HarvestRecord` entries into an immutable `ProduceLot`; `'CERTIFIED_ORGANIC'` requires active `ExternalOrganicCertificate` | `LAND_OWNER`, `FARM_MANAGER` | Active assignment on `current_date` |
| `POST /api/v1/voice/drafts` | Voice Quarantine | Submit audio/transcript (`en`/`hi`/`mr`) via `INT-12`/`INT-14`; creates `VoiceDraft` (`DRAFT_PENDING_CONFIRMATION`) **only** (`BR-P0-14`) | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` | Active assignment at draft creation |
| `POST /api/v1/voice/drafts/{id}/confirm` | Voice Confirmation | Explicitly confirm reviewed `VoiceDraft`; blocks if any required field `< 0.60` is unresolved; re-verifies temporal authority on target `occurred_at`/`harvest_date` | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` | Active assignment covering target entity's effective date (`VOICE-014`) |
| `POST /api/v1/sync/push` | Offline Sync | Process batch of offline `SyncQueueItem` mutations with idempotency, temporal authority check (`revoked_at > occurred_at`), and `CONFLICT_REQUIRES_REVIEW` quarantine | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` | Verified as of `occurred_at` (`SEC-AUTHZ-004`) |
| `GET /api/v1/farms/{id}/lineage` | Read Operations | Read farm, plot, crop cycle, activity, harvest, and produce lot records (all restricted PII masked) | `LAND_OWNER`, `FARM_MANAGER`, `WORKER`, `VIEWER`, `PLATFORM_ADMIN` *(Support read — audited)* | Active membership / assignment |
| `GET /api/v1/audit/verify` | Audit Integrity | Verify tenant SHA-256 `audit_events` hash chain, 1-hour `audit_checkpoints`, and cross-check against `AuditWitnessAnchorPort` | `LAND_OWNER`, `PLATFORM_ADMIN` | Audited support/owner verification |
| `PATCH /api/v1/admin/tenants/{id}/entitlements` | Platform Governance | Update tenant plan ceilings (`max_farms`, `max_plots`, etc.) | **`PLATFORM_ADMIN` ONLY** | Emits mandatory `PLATFORM_ADMIN_SUPPORT_ACTION` audit event |
| `GET /api/v1/privacy/export` | DPDP Compliance | Export portable JSON package of user's personal & farm data | Authenticated User (Own Account) | N/A |
| `POST /api/v1/privacy/erasure-request` | DPDP Compliance | Verified right-to-erasure: sets `phone_e164 = NULL`, `account_lifecycle_status = 'REDACTED_ERASED'`, destroys user DEK, writes external erasure tombstone | Authenticated User (Own Account, fresh OTP required) | Blocked during **15m Phone Cooldown** |
