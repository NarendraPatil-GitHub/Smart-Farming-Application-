# External Integration Architecture, 20-Point Contract Completeness Matrix, Payment Security & Registry/Certification Semantics

- **Document ID**: `DOC-INT-001`
- **Title**: Provider-Neutral Integration Architecture, 20-Point Completeness Specifications for All 14 Adapters (`INT-01`..`INT-14`), Payment Security (`INT-04`) & Land/Organic Semantics (`INT-05`/`INT-06`)
- **Version**: `1.1.0` *(Gate 2 Corrective Review Revision)*
- **Status**: `Proposed` *(Pending Project Owner & Independent Reviewer Approval at Gate 2)*
- **Owner Agent**: Agent 7 — External Integrations & Contract Engineer
- **Reviewer Agent**: Agent 5 (Core Backend) & Agent 9 (Security)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-17`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-INT-001 v1.0.0`
- **Related Requirements**: `REQ-P0-INT-001`, `REQ-P0-VOI-001`, `REQ-P0-VOI-002`
- **Related ADRs**: `ADR-0001`, `ADR-0007`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Corrective Review Integration Contracts Baseline)`

---

## 1. Corrective Workstream J — Universal 20-Dimension Adapter Contract Governance

Every external integration adapter (`INT-01` through `INT-14`) is governed by a mandatory **20-dimension operational contract** enforced by the `BaseIntegrationPort` wrapper before and after invoking any provider driver:

1. **Input Validation**: Strict runtime schema validation (Zod / JSON Schema) executing *before* network dispatch; malformed inputs throw `ERR_ADAPTER_INVALID_INPUT` (`isRetryable: false`) without invoking the provider.
2. **Output Validation**: Provider responses are validated against a strict output schema before returning to domain code; unexpected/malformed vendor JSON throws `ERR_ADAPTER_MALFORMED_PROVIDER_RESPONSE`.
3. **Authentication (Outbound/Inbound)**: Explicit credential mechanism (API Key, OAuth2 Client Credentials, AWS SigV4, Mutual TLS, or HMAC-SHA256 webhook signature).
4. **Authorization & Tenant Scoping**: Every adapter call requires a verified `tenantId` (`UUIDv7`), checks the tenant's `tenant_entitlements` feature flag/quota, and scopes outbound resource paths/tags to `tenantId`.
5. **Secrets Injection & Rotation**: Secrets are read exclusively from server-side environment/vault (`process.env`), validated at boot in production mode, and support dual-key overlap (`ACTIVE_KEY` + `SECONDARY_KEY`) during zero-downtime secret rotation.
6. **Timeout Policy**: Explicit connection timeout (`connectTimeoutMs`) and total read/execution deadline (`totalTimeoutMs`) enforced via `AbortSignal.timeout(totalTimeoutMs)`.
7. **Retry Policy**: Exponential backoff with full jitter: $t_{\text{delay}} = \text{random}\big(0, \min(t_{\text{max}}, t_{\text{base}} \times 2^{\text{attempt}})\big)$.
8. **Retryable Error Classification**: Network socket reset (`ECONNRESET`), DNS lookup timeout, HTTP `408 Request Timeout`, HTTP `429 Too Many Requests` (honoring `Retry-After` if $\le 5\text{s}$), and HTTP `502`/`503`/`504`.
9. **Non-Retryable Error Classification**: HTTP `400`, `401`, `403`, `404`, `409`, `422`, schema validation errors, and business rejections (e.g., invalid phone format, insufficient balance, invalid signature).
10. **Circuit Breaker Policy**: Per-adapter state machine (`CLOSED -> OPEN -> HALF_OPEN`). Opens when failure rate exceeds `failureThresholdPct` (default `50%`) over a rolling window of `minimumRequests` (default `10` requests in `30s`); remains `OPEN` (failing fast in $<1\text{ms}$ with `ERR_ADAPTER_CIRCUIT_OPEN`) for `openDurationMs` (`30,000ms`) before allowing 1 probe request in `HALF_OPEN`.
11. **Idempotency Mechanism**: Every state-mutating adapter request carries a mandatory `idempotencyKey` (`UUIDv7`) forwarded to the provider header or deduplicated in the adapter ledger table.
12. **Outbound Rate Limiting & Backpressure**: Per-tenant and global token-bucket limiters prevent a single noisy tenant from exhausting shared vendor API quotas.
13. **Cancellation (`AbortSignal`)**: Every adapter method accepts `options?: { signal?: AbortSignal; correlationId: string }`. When the caller or HTTP request aborts, in-flight socket streams and retries terminate immediately.
14. **Structured Logging**: Emits `ADAPTER_CALL_START` and `ADAPTER_CALL_END` JSON logs containing `adapterId`, `operation`, `tenantId`, `correlationId`, `providerMode`, `durationMs`, `attemptCount`, `circuitState`, and `normalizedErrorCode`.
15. **Mandatory PII Redaction in Adapter Logs**: Raw phone numbers, email addresses, Aadhaar/PAN/Bank digits, OTP codes, audio buffers, and auth tokens are stripped/masked by the adapter logger before emission.
16. **Error Normalization**: Vendor-specific error payloads are translated into a canonical `IntegrationAdapterError { adapterId, errorCode, httpStatusEquivalent, isRetryable, vendorStatusCode, correlationId }`.
17. **Contract Verification Tests**: Dedicated automated test suite (`QA-INT-001` through `QA-INT-014` + `QA-PAY-001`..`003` + `QA-SEM-001`..`002`).
18. **Deterministic Mock Specification**: Each adapter includes an in-repo deterministic mock driver with fixed seed responses AND deterministic fault-injection triggers (e.g., passing `X-Mock-Fault: TIMEOUT | RATE_LIMIT_429 | VENDOR_503 | MALFORMED_OUTPUT`) so QA tests can deterministically verify retries, timeouts, and circuit-breaker opening.
19. **Provider Mode**: Explicitly reports `'DETERMINISTIC_MOCK'` in Phase 0.
20. **Live Integration Status**: Explicitly **`NOT CONNECTED`** across all 14 adapters in Phase 0.

---

## 2. Complete 20-Dimension Specification Matrix Across All 14 Adapters (`INT-01`..`INT-14`)

| ID | Domain & Port Interface | Auth & Secret Env Keys | Connect / Total Timeout | Max Retries & Backoff | Retryable vs. Non-Retryable Errors | Circuit Breaker (`Fail% / MinReq / OpenMs`) | Idempotency & Outbound Rate Limit | PII Redaction in Logs | Contract Test ID & Status |
| :--- | :--- | :--- | :---: | :---: | :--- | :---: | :--- | :--- | :--- |
| **`INT-01`** | **SMS / OTP Gateway** (`ISmsGatewayAdapter`) | Header API Key + DLT Entity ID (`SMS_API_KEY`, `SMS_DLT_ENTITY_ID`, `SMS_DLT_TEMPLATE_ID`) | `1000ms` / `3000ms` | `2` (`200ms`, `600ms` jitter) | *Retry*: `502/503/504`, `ETIMEDOUT`<br>*No-Retry*: `400` Invalid E.164, `403` DLT Template Mismatch | `50% / 10 / 20000ms` | `idempotencyKey` (`UUIDv7`); 5 SMS/hr/phone, 100 SMS/s global | Redact `variables.otpCode` -> `'******'`; mask `recipientPhoneE164` -> `'+91******3210'` | `QA-INT-001` (`Mock / NOT CONNECTED`) |
| **`INT-02`** | **Transactional Email** (`IEmailGatewayAdapter`) | AWS SigV4 / Bearer Token (`EMAIL_API_SECRET`, `EMAIL_FROM_ADDRESS`) | `1500ms` / `5000ms` | `2` (`500ms`, `1500ms` jitter) | *Retry*: `429`, `5xx`, timeout<br>*No-Retry*: `400` Hard bounce / invalid address | `50% / 10 / 30000ms` | `idempotencyKey` (`UUIDv7`); 20 emails/min/tenant | Mask `toAddress` local-part (`'n***@domain.com'`); redact export tokens | `QA-INT-002` (`Mock / NOT CONNECTED`) |
| **`INT-03`** | **Push Notification** (`IPushNotificationAdapter`) | OAuth2 Service Account JWT (`FCM_PROJECT_ID`, `FCM_SERVICE_ACCOUNT_JSON`) | `1000ms` / `3000ms` | `3` (`250ms`, `750ms`, `2000ms`) | *Retry*: `503` FCM Unavailable, `429`<br>*No-Retry*: `404` `UNREGISTERED` token (auto-prune token) | `60% / 20 / 20000ms` | `notificationId` (`UUIDv7`); 50 pushes/min/tenant | Redact `deviceToken` (log SHA-256 prefix only) | `QA-INT-003` (`Mock / NOT CONNECTED`) |
| **`INT-04`** | **Payment Gateway** (`IPaymentGatewayAdapter`) | HTTP Basic / Key-Secret + Webhook HMAC-SHA256 (`PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`) | `2000ms` / `8000ms` | `2` **only with same `Idempotency-Key`** (`500ms`, `1500ms`) | *Retry*: Socket timeout/503 with same idempotency key<br>*No-Retry*: `400/422` Card/UPI declined, invalid signature | `40% / 5 / 30000ms` | Mandatory `idempotencyKey` + `payment_webhook_events` ledger; 10 orders/min/tenant | Redact VPA, card last-4, bank IFSC/account in logs | `QA-INT-004`, `QA-PAY-001`..`003` (`Mock / NOT CONNECTED`) |
| **`INT-05`** | **Land Record Lookup** (`ILandRecordRegistryAdapter`) | mTLS / Gov API Key (`LAND_REGISTRY_API_KEY`, `LAND_REGISTRY_CLIENT_CERT`) | `2000ms` / `10000ms` | `1` (`1000ms` jitter) | *Retry*: `502/503/504` State portal timeout<br>*No-Retry*: `404` Survey/Gat not found (triggers manual evidence mode) | `50% / 5 / 60000ms` | Read-only cached by `(state, district, taluka, village, gat)` for 24h; 5 lookups/min/tenant | Mask `recordedHolderNames` in telemetry logs | `QA-INT-005`, `QA-SEM-001` (`Mock / NOT CONNECTED`) |
| **`INT-06`** | **Organic Certification** (`IOrganicCertificationAdapter`) | API Key / Signed Token (`ORGANIC_CERT_API_KEY`, `ORGANIC_STANDARD_CATALOG_VER`) | `2000ms` / `12000ms` | `1` (`1000ms` jitter) | *Retry*: `503` Portal down<br>*No-Retry*: `422` Unknown standard version | `50% / 5 / 60000ms` | Read-only for advisory check; `dossierSubmissionId` (`UUIDv7`) for Phase 1C export | Mask farmer personal contact in dossier transmission logs | `QA-INT-006`, `QA-SEM-002` (`Mock / NOT CONNECTED`) |
| **`INT-07`** | **IoT Sensor Telemetry** (`ISensorTelemetryAdapter`) | Device X.509 Cert / HMAC Token (`IOT_BROKER_SECRET`, `IOT_INGEST_KEY`) | `500ms` / `2000ms` | `2` (`100ms`, `300ms`) | *Retry*: `503` Ingestion queue busy<br>*No-Retry*: `401` Revoked sensor certificate, `422` Out-of-range physics | `60% / 50 / 15000ms` | Deduplicated by `(sensorDeviceId, capturedAtIso)`; enforced by `max_sensors` entitlement | Strip exact farm owner PII from raw telemetry stream | `QA-INT-007` (`Mock / NOT CONNECTED`) |
| **`INT-08`** | **CCTV Stream Proxy** (`ICctvStreamAdapter`) | HMAC-SHA256 Signed Playback Token (`CCTV_SIGNING_SECRET`, `CCTV_RELAY_KEY`) | `1500ms` / `5000ms` | `1` (`500ms`) | *Retry*: `503` Media relay node busy<br>*No-Retry*: `403` `max_cctv_streams` exceeded, `404` Camera offline | `50% / 10 / 20000ms` | Ephemeral `sessionId` (`UUIDv7`, max TTL `300s`); enforced by `max_cctv_streams` | Never log signed playback token query parameters | `QA-INT-008` (`Mock / NOT CONNECTED`) |
| **`INT-09`** | **Map & Geocoding** (`IMapGeocodingAdapter`) | Server-Side Scoped API Key (`MAP_PROVIDER_API_KEY`) | `1000ms` / `4000ms` | `2` (`300ms`, `900ms`) | *Retry*: `429`, `503`<br>*No-Retry*: `400` Coordinates outside India bounding box | `50% / 15 / 30000ms` | Geohash-7 spatial cache (24h TTL); 30 req/min/tenant | Round logged coordinates to 3 decimal places (`~110m`) in system logs | `QA-INT-009` (`Mock / NOT CONNECTED`) |
| **`INT-10`** | **Hyperlocal Weather** (`IWeatherServiceAdapter`) | Server-Side API Key (`WEATHER_API_KEY`) | `1000ms` / `4000ms` | `2` (`300ms`, `900ms`) | *Retry*: `429`, `502/503/504`<br>*No-Retry*: `400` Invalid lat/lng | `50% / 15 / 30000ms` | Geohash-5 weather cache (30m TTL); 20 req/min/tenant | Round logged coordinates to 2 decimal places (`~1.1km`) in system logs | `QA-INT-010` (`Mock / NOT CONNECTED`) |
| **`INT-11`** | **Object Storage** (`IObjectStorageAdapter`) | AWS SigV4 / IAM Task Role (`OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_KMS_KEY_ID`) | `1000ms` / `5000ms` | `2` (`250ms`, `750ms`) | *Retry*: `500/503` SlowDown<br>*No-Retry*: `403` `storage_quota_gb` exceeded, SHA-256 mismatch | `50% / 20 / 15000ms` | Object key deterministically incorporates `tenantId` & `contentSha256`; max 15m presigned URL TTL | Never log presigned URL query signatures (`X-Amz-Signature`) | `QA-INT-011` (`Mock / NOT CONNECTED`) |
| **`INT-12`** | **Speech-to-Text (`STT`)** (`ISpeechToTextAdapter`) | Bearer / Service Account Key (`STT_API_KEY`) | `2000ms` / `15000ms` | `1` (`1000ms`) | *Retry*: `429`, `503`<br>*No-Retry*: `422` Audio corrupt / $>120\text{s}$ / unsupported codec | `50% / 10 / 30000ms` | Deduplicated by `(tenantId, audioSha256, locale)`; 15 req/min/tenant | Redact raw transcript from standard `stdout` logs (store only in RLS-protected `voice_drafts`) | `QA-INT-012` (`Mock / NOT CONNECTED`) |
| **`INT-13`** | **Text-to-Speech (`TTS`)** (`ITextToSpeechAdapter`) | Bearer / Service Account Key (`TTS_API_KEY`) | `1500ms` / `10000ms` | `1` (`800ms`) | *Retry*: `429`, `503`<br>*No-Retry*: `400` Empty text / unsupported locale | `50% / 10 / 30000ms` | Content-addressed cache by `SHA256(locale || text)`; 20 req/min/tenant | Redact farmer names from TTS synthesis telemetry logs | `QA-INT-013` (`Mock / NOT CONNECTED`) |
| **`INT-14`** | **Voice Entity Extraction** (`IVoiceExtractionAdapter`) | Server-Side LLM/NLU Secret (`VOICE_EXTRACTOR_SECRET` — **never client-side**) | `2000ms` / `12000ms` | `1` (`1000ms`) | *Retry*: `429`, `503`<br>*No-Retry*: `422` Prompt injection blocked (`SEC-VOI-001`), schema validation failure | `50% / 10 / 30000ms` | Deduplicated by `(tenantId, draftId)`; creates `VoiceDraft` only (`VOICE-001`) | Strip PII & sanitize control tokens prior to outbound prompt construction | `QA-INT-014`, `SEC-VOI-001` (`Mock / NOT CONNECTED`) |

---

## 3. Corrective Workstream K — Payment Contract (`INT-04`) Security Architecture (Deferred Execution / Phase 0 Contract)

Although live payment collection and B2B checkout are deferred to Phase 1C (`Live Integration Status: NOT CONNECTED`), the `INT-04` (`IPaymentGatewayAdapter`) contract and database ledger rules are hardened in Phase 0 across 12 mandatory payment security invariants:

1. **Raw-Body HMAC Signature Verification**:
   - Webhook endpoints must parse the **unmodified raw HTTP request `Buffer`** (prior to any JSON parser or whitespace mutation) and verify `HMAC_SHA256(PAYMENT_WEBHOOK_SECRET, rawBodyBuffer)` using constant-time `crypto.timingSafeEqual`. Any JSON-re-serialized signature check is prohibited (`QA-PAY-001`).
2. **Timestamp Tolerance & Replay Protection**:
   - Every webhook request must carry a provider timestamp header (`X-Webhook-Timestamp`) within **$\pm 300\text{ seconds}$ (5 minutes)** of server UTC clock. Payloads outside the 300s window are rejected with `ERR_PAYMENT_WEBHOOK_TIMESTAMP_EXPIRED`.
3. **Webhook Event Persistence & Idempotency (`payment_webhook_events`)**:
   - Every verified webhook event is inserted into `payment_webhook_events (provider_event_id VARCHAR(128) PRIMARY KEY, provider_order_id VARCHAR(128) NOT NULL, event_type VARCHAR(64) NOT NULL, event_timestamp TIMESTAMPTZ NOT NULL, raw_payload_sha256 CHAR(64) NOT NULL, processed_status VARCHAR(24) NOT NULL, received_at TIMESTAMPTZ NOT NULL)`.
4. **Duplicate Event Handling**:
   - If `provider_event_id` already exists in `payment_webhook_events` (`ON CONFLICT (provider_event_id) DO NOTHING`), the handler immediately returns HTTP `200 OK` (`{ deduplicated: true }`) without re-executing entitlement or ledger transitions (`QA-PAY-002`).
5. **Out-of-Order Event Handling (`Monotonic State Rank`)**:
   - Webhook events frequently arrive out of order (e.g., `payment.captured` arriving 200ms before `payment.authorized`).
   - Each payment order state has a strict numeric rank:
     $$\text{Rank}(\text{CREATED}) = 10 < \text{Rank}(\text{AUTHORIZED}) = 20 < \text{Rank}(\text{CAPTURED}) = 30 < \text{Rank}(\text{SETTLED}) = 40$$
     (with terminal failure/refund branches $\text{FAILED} = 25$ only allowed from $<30$, and $\text{REFUND\_PENDING} = 50 \to \text{REFUNDED} = 60$ only allowed from $\ge 30$).
   - If a delayed lower-rank event (`AUTHORIZED`, rank 20) arrives when the order is already at `CAPTURED` (rank 30), the event is recorded in `payment_webhook_events` as `'IGNORED_SUPERSEDED_STATE'` and never downgrades the order back to `AUTHORIZED` (`QA-PAY-003`).
6. **Server-Side Authoritative Payment Status (Zero Trust in Client Redirects)**:
   - Mobile/web success callbacks from a client checkout SDK are treated strictly as **untrusted UI hints**. Subscription entitlements or B2B escrow statuses transition **only** upon either a signature-verified server webhook OR a direct server-to-server `fetchOrderStatus(providerOrderId)` reconciliation call.
7. **Automated Payment Reconciliation**:
   - A background reconciliation specification queries orders stuck in `CREATED` or `AUTHORIZED` for $> 15\text{ minutes}$ via `IPaymentGatewayAdapter.fetchAuthoritativeOrderStatus(providerOrderId)` to heal dropped webhooks.
8. **Subscription & Entitlement State Transitions**:
   - Transitioning a SaaS subscription to `CAPTURED` updates `tenant_entitlements` atomically inside the same PostgreSQL transaction as the payment ledger update and appends a hash-chained `SUBSCRIPTION_ENTITLEMENT_UPDATED` event to `audit_events`.
9. **Refund Handling & Idempotency**:
   - Refund requests require a unique `refundIdempotencyKey` (`UUIDv7`), verify that `total_refunded_paise + requested_refund_paise <= captured_amount_paise`, and downgrade/revoke unpaid entitlement periods only after refund confirmation.
10. **Provider Outages & Failure Recovery**:
    - If the payment provider circuit breaker is `OPEN`, checkout creation fails fast with `ERR_ADAPTER_CIRCUIT_OPEN` (`503`), while existing active subscriptions remain in a **72-hour grace window** (`PAST_DUE_GRACE`) so farmers never lose field logging access during a payment gateway outage.

---

## 4. Corrective Workstream L — Land Record (`INT-05`) & Organic Certification (`INT-06`) Domain Semantics

### 4.1 `INT-05` Government Land Record Lookup vs. Legal Ownership Semantics
To prevent critical legal and domain misrepresentation, the platform enforces a strict **6-Level Epistemological Distinction** for land records (`REQ-P0-DOM-004`, `QA-SEM-001`):

| Semantic Level | Platform Status Code | Exact Meaning & Evidentiary Weight | What It Authorizes in Argon | What It Does NOT Mean |
| :--- | :--- | :--- | :--- | :--- |
| **1. Data Lookup** | `REGISTRY_DATA_FETCHED` | Raw metadata returned by an external state revenue portal (e.g., Mahabhulekh 7/12 Utara / AgriStack lookup) or entered manually. | Populates draft parcel area and survey/gat metadata for farmer review. | Does not confirm identity or ownership of the logged-in user. |
| **2. Data Matching** | `HEURISTIC_NAME_SURVEY_MATCH` | Phonetic/transliterated string similarity match between user's profile name (`en`/`hi`/`mr`) and a holder name listed on the survey lookup. | Assists onboarding review. | Heuristic name matches in rural villages (where many residents share surnames) are **never** proof of identity or sole title. |
| **3. Documentary Evidence** | `DOCUMENTARY_EVIDENCE_ATTACHED` | Farmer uploads a signed/stamped 7/12 extract, 8A khata, ferfar mutation entry, or registered lease deed stored in `evidence_attachments` with SHA-256 hash. | Satisfies platform documentary evidence requirement for `PROVISIONAL_PENDING_DOCS -> OPERATIONAL_COMPLETE_VERIFIED`. | Platform storage of a PDF/photo does not authenticate government issuance without review. |
| **4. Government-Source Record Verification** | `GOVT_SOURCE_RECORD_MATCHED` | Digital signature or official API response from state land registry confirms the survey number and recorded area exist in the state revenue database. | Confirms survey parcel existence and official declared area (`declared_area_hectares`). | **Does NOT constitute legally verified ownership or conclusive judicial title.** |
| **5. Platform Operational Completeness** | `OPERATIONAL_COMPLETE_VERIFIED` | Internal platform state indicating $\sum \text{ownership\_share\_pct} = 100.00\%$ and required supporting evidence is attached with no active dispute. | Enables full platform operational workflows (crop cycles, produce lots, dossier preparation). | Strictly an internal platform operational status. |
| **6. Legal Ownership / Authorized Legal Determination** | **`OUTSIDE_PLATFORM_AUTHORITY` (Prohibited Claim)** | Conclusive legal title to agricultural land in India, which can only be determined by competent Revenue Courts / Civil Courts and registered conveyances. | **N/A — Argon never asserts or issues legal title determinations.** | **Invariant**: No API field, database enum, or UI message may ever label a parcel as `"Legally Verified Ownership"` based on an `INT-05` lookup (`QA-SEM-001`). |

### 4.2 `INT-06` Organic Input Advisory Checks vs. Actual Organic Certification Semantics
Similarly, the platform enforces a strict **5-Level Distinction** for organic workflows (`QA-SEM-002`):

1. **Rule-Based Advisory Check (`ADVISORY_PERMITTED` | `ADVISORY_RESTRICTED` | `ADVISORY_PROHIBITED`)**:
   - When a farmer records an `ActivityRecord`, `INT-06` evaluates the input against a rule table and returns an **advisory compliance classification**. This check is explicitly labeled `advisoryOnly: true` and carries a disclaimer that field application context, buffer zones, and certification body review govern actual compliance.
2. **Versioned Standard Reference (`standard_version_id`)**:
   - Every advisory check must pin an explicit, immutable standard version identifier and effective date (e.g., `standardVersionId: 'NPOP_INDIA_EDITION_8_2024'`, `standardEffectiveDate: '2024-04-01'` or `'PGS_INDIA_GREEN_V2_2023'`). Unversioned `"ORGANIC"` checks are rejected (`ERR_ORGANIC_STANDARD_VERSION_REQUIRED`).
3. **Certification Dossier Preparation (`DOSSIER_COMPILED_FOR_SUBMISSION`)**:
   - The platform compiles the farmer's 3-year cultivation history, spatial plot boundaries, input evidence attachments, and SHA-256 audit chain into a structured inspection dossier for submission to an accredited certification body. Compiling a dossier does **not** grant organic status.
4. **Authorized Certification-Body Decision**:
   - Under India's National Programme for Organic Production (NPOP / APEDA TraceNet) and PGS-India, only an **Accredited Certification Body (CB)** or **PGS Regional Council** has legal authority to inspect a farm, test soil/residue samples, and issue an organic scope certificate.
5. **Actual Organic Status on `ProduceLot` (`CONVENTIONAL` | `IN_CONVERSION` | `CERTIFIED_ORGANIC`)**:
   - Setting `organic_status = 'CERTIFIED_ORGANIC'` on any `ProduceLot` is **blocked at the domain invariant layer** unless the farm holds an active, non-expired `ExternalOrganicCertificate` record containing `{ certificationBodyCode, accreditationNumber, scopeCertificateNumber, standardVersionId, validFrom, validTo, certificateEvidenceAttachmentId }` where `harvest_date BETWEEN validFrom AND validTo` (`ERR_MISSING_ACCREDITED_ORGANIC_CERTIFICATE`, `QA-SEM-002`).

---

## 5. Updated TypeScript Port Contracts for `INT-04`, `INT-05` & `INT-06`

```typescript
// INT-04: Hardened Payment Gateway Contract (Workstream K)
export interface PaymentWebhookVerifyRequest {
  rawBodyBuffer: Uint8Array; // Must be raw unparsed HTTP body bytes
  signatureHeader: string;
  timestampHeader: string;
  serverNowEpochSeconds: number;
}
export interface PaymentWebhookEventRecord {
  providerEventId: string;
  providerOrderId: string;
  eventType: 'ORDER_CREATED' | 'PAYMENT_AUTHORIZED' | 'PAYMENT_CAPTURED' | 'PAYMENT_FAILED' | 'REFUND_PROCESSED';
  stateRank: 10 | 20 | 25 | 30 | 40 | 50 | 60;
  eventTimestampIso: string;
  rawPayloadSha256: string;
}

// INT-05: Hardened Land Record Registry Contract (Workstream L)
export interface LandRecordLookupResult {
  lookupId: string;
  registryAvailable: boolean;
  verifiedAreaHectares: number | null;
  recordedHolderNames: string[];
  registryVerificationLevel:
    | 'USER_DECLARED_ONLY'
    | 'HEURISTIC_NAME_SURVEY_MATCH'
    | 'GOVT_SOURCE_RECORD_MATCHED'; // Never 'LEGALLY_VERIFIED_OWNERSHIP'
  legalTitleDisclaimer: 'REVENUE_RECORD_MATCH_ONLY_NOT_LEGAL_TITLE_DETERMINATION';
  providerMode: 'DETERMINISTIC_MOCK';
  liveConnected: false;
}

// INT-06: Hardened Organic Certification Contract (Workstream L)
export interface OrganicInputCheckRequest {
  tenantId: string;
  standardVersionId: 'NPOP_INDIA_EDITION_8_2024' | 'PGS_INDIA_GREEN_V2_2023';
  inputProductName: string;
  activeIngredientCode?: string;
}
export interface OrganicInputCheckResult {
  standardVersionId: 'NPOP_INDIA_EDITION_8_2024' | 'PGS_INDIA_GREEN_V2_2023';
  standardEffectiveDate: string;
  advisoryStatus: 'ADVISORY_PERMITTED' | 'ADVISORY_RESTRICTED_REQUIRES_CB_APPROVAL' | 'ADVISORY_PROHIBITED_SYNTHETIC';
  advisoryOnly: true; // Never self-certifies farm or produce lot
  reasonCode: string;
  providerMode: 'DETERMINISTIC_MOCK';
  liveConnected: false;
}
```
