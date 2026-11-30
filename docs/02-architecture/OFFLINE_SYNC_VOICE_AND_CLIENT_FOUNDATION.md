# Offline Synchronization, Voice Draft Safety, Multilingual & Client Foundation Architecture

- **Document ID**: `DOC-ARC-004`
- **Title**: Offline Synchronization Protocol, Voice Draft Safety (`VOICE-001`..`022`), Multilingual (`en`/`hi`/`mr`) & Client Foundation Architecture
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 6 — Spatial, Voice & Offline Sync Architect
- **Reviewer Agent**: Agent 9 — Security & Privacy Review Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-15`, `WU-P0-16`, `WU-P0-19`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-VOI-001`, `REQ-P0-VOI-002`, `REQ-P0-SYN-001`, `REQ-P0-EXT-001`
- **Related ADRs**: `ADR-0007`, `ADR-0008`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Architecture Baseline; also satisfies /docs/09-mobile/ & /docs/10-web/ architectural contracts)`

---

## 1. Voice Draft Safety & Mandatory Confirmation Architecture (`REQ-P0-VOI-001`, `REQ-P0-VOI-002`)

### 1.1 Architectural Safety Boundary
In rural agricultural operations, speech-to-text (STT) and natural-language entity extraction are subject to ambient tractor/wind noise, regional dialect variation (Marathi/Hindi agro-terminology), and potential adversarial input. Therefore, **voice processing is strictly separated from authoritative domain persistence by an air-gapped Draft Quarantine Layer**:

```mermaid
stateDiagram-v2
    [*] --> AUDIO_CAPTURED: Farmer records voice (en / hi / mr)
    AUDIO_CAPTURED --> TRANSCRIBING: Upload / INT-12 STT Adapter
    TRANSCRIBING --> DRAFT_PENDING_CONFIRMATION: INT-14 Voice Extraction produces structured fields + per-field confidence
    DRAFT_PENDING_CONFIRMATION --> LOW_CONFIDENCE_BLOCKED: Any required field confidence < 0.60
    LOW_CONFIDENCE_BLOCKED --> DRAFT_PENDING_CONFIRMATION: Farmer manually edits or attests low-confidence fields
    DRAFT_PENDING_CONFIRMATION --> CONFIRMED_COMMITTED: Explicit POST /api/v1/voice/drafts/{id}/confirm by authorized user
    DRAFT_PENDING_CONFIRMATION --> DISCARDED_BY_USER: Farmer cancels draft
    DRAFT_PENDING_CONFIRMATION --> EXPIRED_TTL: Unconfirmed after 72 hours
    CONFIRMED_COMMITTED --> [*]
    DISCARDED_BY_USER --> [*]
    EXPIRED_TTL --> [*]
```

### 1.2 Mandatory Voice Governance Rules (`VOICE-001` through `VOICE-022`)

| Rule ID | Mandatory Architectural Constraint |
| :--- | :--- |
| `VOICE-001` | Voice extraction must **never** execute `INSERT`, `UPDATE`, or `DELETE` on `land_parcels`, `farms`, `plots`, `crop_cycles`, `activity_records`, `harvest_records`, or `produce_lots`. |
| `VOICE-002` | Every voice interaction creates a `voice_drafts` row with initial status `'DRAFT_PENDING_CONFIRMATION'`. |
| `VOICE-003` | Supported languages in Phase 0: English (`en-IN`), Hindi (`hi-IN`), and Marathi (`mr-IN`), including colloquial code-mixed agricultural units (e.g., *guntha*, *acre*, *hectare*, *quintal*, *kilo*, *liter*). |
| `VOICE-004` | The original raw audio reference (`audio_attachment_id`, SHA-256 hash, duration_ms) and raw STT transcript (`raw_transcript`) must be preserved immutably alongside the extracted JSON payload. |
| `VOICE-005` | Every extracted field (`target_entity_type`, `plot_id`, `activity_type`, `input_name`, `quantity`, `unit`, `occurred_at`) must carry an explicit numeric `confidence` in `[0.00, 1.00]`. |
| `VOICE-006` | Confidence classification bands: `HIGH` ($\ge 0.85$), `MEDIUM` ($0.60 \text{ to } 0.84$), `LOW` ($< 0.60$). |
| `VOICE-007` | Any required field with `confidence < 0.60` (`LOW`) sets `requires_manual_resolution = true` on that field and blocks draft confirmation (`ERR_VOICE_LOW_CONFIDENCE_UNRESOLVED`). |
| `VOICE-008` | Ambiguous entity references (e.g., farmer says *"दुसऱ्या शेतात / in the second plot"* when 2 plots match) must emit `disambiguation_candidates[]` with `confidence < 0.60` forcing explicit plot selection. |
| `VOICE-009` | **Prompt-Injection & Command Sanitization**: Transcripts are stripped of control tokens, SQL/JSON syntax payloads, and system-override directives before extraction (`SEC-VOI-001`). |
| `VOICE-010` | **Restricted High-Risk Mutations**: Voice drafts may only target operational record types (`ACTIVITY_RECORD`, `HARVEST_RECORD`, `CROP_CYCLE_OBSERVATION`). High-risk administrative mutations (Land Ownership share transfer, KYC/Bank edit, Role elevation, Account deletion) are **permanently banned from voice entry** (`ERR_VOICE_TARGET_PROHIBITED`). |
| `VOICE-011` | **Confirmation Attribution**: Committing a `VoiceDraft` requires an explicit `POST /api/v1/voice/drafts/{id}/confirm` request carrying `confirmed_by_user_id`, `confirmation_timestamp`, and the final user-reviewed field payload. |
| `VOICE-012` | **Lineage Link**: The resulting authoritative record (`ActivityRecord` or `HarvestRecord`) stores `source_voice_draft_id` (`UUIDv7`) and `entry_mode = 'VOICE_CONFIRMED'` (vs. `'MANUAL_TYPED'`). |
| `VOICE-013` | **Diff Auditing**: If the user modified extracted fields prior to confirmation, both `extracted_payload` and `user_confirmed_payload` are retained in `voice_drafts` and recorded in `audit_events`. |
| `VOICE-014` | **Temporal Authority Re-Check**: At the moment of draft confirmation, the user's `LAND_OWNER` or `FarmManagementAssignment` authority is re-verified against the target farm and `occurred_at` date. |
| `VOICE-015` | **Offline Voice Queueing**: When recorded offline on a mobile device, raw audio is stored locally in encrypted storage with a local draft placeholder and queued for STT/extraction upon connectivity restoration; it still requires user confirmation after extraction completes. |
| `VOICE-016` | **Unit Normalization**: Colloquial Indian units (*1 गोणी / bag*, *1 गुंठा / guntha*) cannot be silently guessed if ambiguous; standard SI/metric conversion (`kg`, `L`, `hectare`) must show both the spoken unit and converted value for farmer confirmation. |
| `VOICE-017` | **Idempotent Confirmation**: Confirming an already-committed `VoiceDraft` returns the existing created domain entity (`200 OK`) without creating a duplicate record. |
| `VOICE-018` | **Draft Expiration**: Unconfirmed voice drafts expire automatically after 72 hours (`status = 'EXPIRED_TTL'`). |
| `VOICE-019` | **TTS Readback Contract (`INT-13`)**: Before confirmation, the client can request a localized TTS readback summary in `en`, `hi`, or `mr` summarizing plot, action, quantity, and date. |
| `VOICE-020` | **Tenant Isolation on Drafts**: `voice_drafts` is a tenant-scoped table protected by PostgreSQL `FORCE ROW LEVEL SECURITY`. |
| `VOICE-021` | **Entitlement Check**: Creating a voice draft verifies `tenant_entitlements.voice_input_enabled = true`. |
| `VOICE-022` | **Provider Neutrality**: The extraction contract (`INT-14`) returns a canonical `VoiceExtractionResult` independent of whether `Gemini`, `Sarvam`, or a deterministic mock adapter performed the extraction. |

---

## 2. Offline Synchronization & Conflict Resolution Architecture (`REQ-P0-SYN-001`)

### 2.1 Mobile Local Persistence Contract (Flutter + Drift/SQLite Foundation)
Although the mobile Flutter UI is built in Phase 1, Phase 0 defines the authoritative client-server synchronization contract so backend endpoints and database version columns are 100% compatible from Day 1:
- **Local Encrypted Database**: Mobile clients maintain a local SQLite database (via `Drift` + `SQLCipher` encrypted with an OS Keystore/Keychain key) mirroring the user's authorized tenant subset (`farms`, `plots`, `crop_cycles`, `activity_records`, `harvest_records`, `voice_drafts`) plus a local `sync_outbox_queue` table.
- **Entity Optimistic Concurrency Control**: Every mutable server entity includes `version INTEGER NOT NULL DEFAULT 1` and `updated_at TIMESTAMPTZ NOT NULL`.

### 2.2 Outbox Envelope & Server Sync Protocol (`SyncQueueItem`)
Every offline mutation queued by a client contains:
- `client_mutation_id` (`UUIDv7` — unique per mutation attempt; serves as idempotency key)
- `tenant_id` (`UUIDv7`)
- `entity_type` (`'PLOT' | 'CROP_CYCLE' | 'ACTIVITY_RECORD' | 'HARVEST_RECORD' | 'VOICE_DRAFT_CONFIRMATION'`)
- `entity_id` (`UUIDv7`)
- `operation` (`'CREATE' | 'UPDATE' | 'ARCHIVE'`)
- `base_entity_version` (`INTEGER` — `0` for `CREATE`, or last synced server `version` for `UPDATE`)
- `occurred_at` (`TIMESTAMPTZ` — when the farmer performed the action in the field)
- `payload` (`JSONB`)

### 2.3 Deterministic Conflict Resolution Matrix
When the server receives a batch of `SyncQueueItem` mutations:
1. **Idempotency Deduplication**: If `client_mutation_id` already exists in `sync_processed_mutations` for that tenant, return the previously recorded outcome immediately (`status = 'APPLIED_IDEMPOTENT'`).
2. **Temporal Authority Verification**: Verify that the submitting user held active `LAND_OWNER` or `FarmManagementAssignment` authority at `occurred_at` AND holds authority at sync time (or within a grace window for offline field logs created while active). If authority was revoked prior to `occurred_at`, reject with `'REJECTED_AUTHORITY_EXPIRED'`.
3. **Version & Conflict Check**:
   - If `operation == 'CREATE'` or `base_entity_version == current_server_version`: Apply mutation, increment `version = current_server_version + 1`, append to `audit_events`, and return `'APPLIED'`.
   - If `base_entity_version < current_server_version`:
     - **Non-Overlapping Field Edit** (e.g., offline worker updated `notes` while manager updated `display_alias`): Apply deterministic field merge, increment version, and log merge in `audit_events`.
     - **Overlapping Field or State Conflict** (e.g., conflicting harvest weights, plot boundary polygons, or archiving an active cycle): **Never silently overwrite**. Persist a `sync_conflict_records` row with `status = 'CONFLICT_REQUIRES_REVIEW'`, retain both `server_snapshot` and `client_proposed_payload`, and notify the `LAND_OWNER` / `FARM_MANAGER` for explicit resolution.

---

## 3. Multilingual (`en`, `hi`, `mr`) Foundation (`REQ-P0-EXT-001`)

1. **Three Mandatory Locales**: `en` (English), `hi` (Hindi — Devanagari), and `mr` (Marathi — Devanagari).
2. **UTF-8 Everywhere**: All PostgreSQL character columns (`VARCHAR`, `TEXT`, `JSONB`), REST API payloads, and audit canonical JSON stringifiers enforce UTF-8 encoding with NFC Unicode normalization so Marathi and Hindi script hashes are 100% deterministic across platforms.
3. **Structured Localization Resolution**: API error responses return both a stable machine-readable `error_code` (e.g., `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT`) and a localized `message` resolved from the request's `Accept-Language` header (`en`, `hi`, or `mr`, defaulting to `en`) with interpolated parameter tokens (e.g., `{discrepancyPct}`).

---

## 4. Web & Minimal Admin Separation Architecture (`/docs/10-web/` Contract)

1. **Phase 0 UI Freeze**: In Phase 0, no farmer-facing web portal or interactive admin workbench is built. `/src/App.tsx` remains a minimal static placeholder (`<div className="min-h-screen bg-white" />`) or minimal read-only foundation status indicator as authorized by the Project Owner.
2. **Phase 1+ Separation of Concerns**: When web interfaces are introduced in Phase 1, the **Tenant/Platform Admin Console** (`admin.*` / `/admin/*`) is architecturally separated from the **Farmer/Manager Operations Portal** with distinct RBAC route guards, stricter CSP headers, and mandatory audit logging on every administrative view of masked PII/KYC records.
