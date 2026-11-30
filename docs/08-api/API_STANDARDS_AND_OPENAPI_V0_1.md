# REST API Standards, Error Model & OpenAPI 3.1 (v0.1) Foundation Contract

- **Document ID**: `DOC-API-001`
- **Title**: REST API Design Standards, Authentication/Authorization Headers, Deterministic Error Catalog, Idempotency & OpenAPI 3.1 v0.1 Specification
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 5 — Core Backend & API Engineer
- **Reviewer Agent**: Agent 8 — Independent QA & Verification Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-18`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-TEN-003`, `REQ-P0-SEC-001`..`005`, `REQ-P0-VOI-001`, `REQ-P0-SYN-001`, `REQ-P0-EXT-001`
- **Related ADRs**: `ADR-0004`, `ADR-0005`, `ADR-0007`, `ADR-0008`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 API Contract Baseline)`

---

## 1. REST API Design & Versioning Standards

1. **URI Versioning**: All Phase 0 and Phase 1 REST endpoints are prefixed with `/api/v1/`. Breaking contract changes require `/api/v2/`.
2. **Mandatory Request Headers**:
   - `Authorization: Bearer <access_jwt>` (Required on all endpoints except `/api/v1/health` and `/api/v1/auth/otp/*`).
   - `Accept-Language: en | hi | mr` (Defaults to tenant's `primary_locale` or `en`).
   - `Idempotency-Key: <UUIDv7>` (Mandatory on all `POST` and `PATCH` state-mutating requests; cached in PostgreSQL for 24 hours per tenant).
   - `X-Correlation-ID: <UUIDv7>` (Echoed in response headers and written to structured logs and `audit_events`).
3. **Cursor-Based Pagination**: All collection endpoints (`GET /api/v1/farms`, `/plots`, `/crop-cycles`, `/activities`, `/audit-events`) use keyset pagination on `UUIDv7` (`?limit=25&after_id=<uuidv7>`) rather than large `OFFSET` scans.

---

## 2. Standard Response & Error Envelope Schema

### 2.1 Success Envelope (`200 OK`, `201 Created`)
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

### 2.2 Deterministic Error Envelope (`4xx` / `5xx`)
```json
{
  "success": false,
  "correlationId": "01937b5e-4c00-7000-8000-000000000002",
  "error": {
    "code": "ERR_AREA_DISCREPANCY_EXCEEDS_20PCT",
    "httpStatus": 422,
    "locale": "mr",
    "message": "घोषित क्षेत्रफळ आणि नकाशाचे मोजलेले क्षेत्रफळ यामध्ये २०% पेक्षा जास्त फरक (२८.०%) आहे. मालकाची विशेष परवानगी आवश्यक आहे.",
    "details": {
      "declaredAreaHectares": 1.00,
      "computedAreaHectares": 1.28,
      "discrepancyPct": 28.0
    }
  }
}
```

---

## 3. Phase 0 OpenAPI 3.1 (v0.1) Endpoint Catalog

| Method & Path | Domain Module | Summary & Key Invariants Enforced | Auth / Role Required |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/health` | Observability | Liveness/readiness probe returning deployment tier, DB role (`NOBYPASSRLS`), and adapter mock status | Public / Internal |
| `POST /api/v1/auth/otp/request` | Identity & Auth | Request 6-digit SMS OTP via `INT-01`; enforces 30m lockout check (`BR-P0-03`) | Public |
| `POST /api/v1/auth/otp/verify` | Identity & Auth | Verify OTP; increments failed count or issues 15m Access JWT + 30d Refresh Token (`token_family_id`) | Public |
| `POST /api/v1/auth/token/refresh` | Identity & Auth | Rotate single-use refresh token; revokes entire `token_family_id` if replay detected (`BR-P0-06`) | Refresh Token |
| `POST /api/v1/auth/pin` & `/biometric` | Identity & Auth | Always returns HTTP `403` `ERR_AUTH_METHOD_DISABLED_IN_PHASE0` (`BR-P0-05`) | Disabled |
| `PATCH /api/v1/users/me/phone` | Identity & Auth | Change registered phone number; activates 15-minute sensitive action cooldown (`BR-P0-04`) | Authenticated User |
| `POST /api/v1/land-parcels` | Land & Spatial | Register `LandParcel` with `UUIDv7` & `public_display_id` (`UNK` fallback) | `LAND_OWNER` |
| `POST /api/v1/land-parcels/{id}/relationships` | Land & Ownership | Add/update owner or lease share; rejects $>100\%$ sum (`BR-P0-11`); blocked during 15m phone cooldown | `LAND_OWNER` |
| `POST /api/v1/farms` | Farm & Entitlements | Create `Farm`; checks `tenant_entitlements.max_farms` (`REQ-P0-TEN-003`) & polygon validity | `LAND_OWNER` |
| `POST /api/v1/farms/{id}/assignments` | Temporal Authority | Delegate `FARM_MANAGER` or `WORKER` authority with `valid_from` / `valid_to` | `LAND_OWNER` |
| `POST /api/v1/plots` | Plot & Spatial | Create `Plot`; validates containment in `Farm`, non-overlap with sibling plots, and `<=5%` / `5–20%` / `>20%` area discrepancy (`BR-P0-07`..`10`) | `LAND_OWNER`, `FARM_MANAGER` |
| `PATCH /api/v1/plots/{id}/alias` | Identity & Alias | Rename mutable `display_alias` (`en`/`hi`/`mr`); rejects any attempt to modify `public_display_id` (`BR-P0-02`) | `LAND_OWNER`, `FARM_MANAGER` |
| `POST /api/v1/crop-cycles` | Crop & Authority | Create `CropCycle`; checks active `FarmManagementAssignment` on `start_date` (`BR-P0-12`) and `<=100%` plot area allocation | `LAND_OWNER`, `FARM_MANAGER` |
| `POST /api/v1/activities` | Cultivation | Record manual `ActivityRecord` with optional `EvidenceAttachment` SHA-256 metadata | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` |
| `POST /api/v1/harvests` | Harvest & Lineage | Record `HarvestRecord` linked to `CropCycle` | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` |
| `POST /api/v1/produce-lots` | Traceability | Aggregate same-variety `HarvestRecord` entries into an immutable `ProduceLot` | `LAND_OWNER`, `FARM_MANAGER` |
| `POST /api/v1/voice/drafts` | Voice Quarantine | Submit audio/transcript (`en`/`hi`/`mr`) via `INT-12`/`INT-14`; creates `VoiceDraft` (`DRAFT_PENDING_CONFIRMATION`) **only** (`BR-P0-14`) | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` |
| `POST /api/v1/voice/drafts/{id}/confirm` | Voice Confirmation | Explicitly confirm reviewed `VoiceDraft`; blocks if any required field `< 0.60` is unresolved; commits `ActivityRecord`/`HarvestRecord` | `LAND_OWNER`, `FARM_MANAGER`, `WORKER` |
| `POST /api/v1/sync/push` | Offline Sync | Process batch of offline `SyncQueueItem` mutations with idempotency & `CONFLICT_REQUIRES_REVIEW` quarantine | Authenticated User |
| `GET /api/v1/audit/verify` | Audit Integrity | Verify tenant SHA-256 `audit_events` hash chain and 1-hour `audit_checkpoints` continuity | `LAND_OWNER`, `PLATFORM_ADMIN` |
| `GET /api/v1/privacy/export` | DPDP Compliance | Export portable JSON package of user's personal & farm data | Authenticated User |
| `POST /api/v1/privacy/erasure-request` | DPDP Compliance | Redact PII while preserving anonymized audit chain and produce lot lineage | Authenticated User |
