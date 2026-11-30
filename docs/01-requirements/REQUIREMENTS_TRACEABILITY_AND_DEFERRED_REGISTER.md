# Requirements Traceability Matrix (82 Catalog Rows / 95 Deterministic Test IDs + 15 Mutants) & Deferred Phase 1–5 Requirements Register

- **Document ID**: `DOC-REQ-002`
- **Title**: Phase 0 Master Requirements Traceability Matrix (Mapped to Expanded Test Catalog: 82 Catalog Rows / 95 Deterministic Test IDs + 15 Mutation Test IDs) & Deferred Phase 1–5 Requirements Register
- **Version**: `1.1.1` *(Post-Sync QA Count Consistency & GitHub Reconciliation Revision — `WU-P0-23`)*
- **Status**: `Approved Baseline`
- **Owner Agent**: Agent 2 — Requirements & Domain Architect
- **Reviewer Agent**: Agent 8 — Independent QA & Verification Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-02`, `WU-P0-21`, `WU-P0-23`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-REQ-002 v1.1.0`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/01-requirements/PHASE_0_REQUIREMENTS_AND_BUSINESS_RULES.md`, `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md`

---

## 1. Governance Note on Traceability Status & Reconciled Test Count Accuracy

In strict compliance with Gate 2 Hold instructions:
- **Zero implementation code has been written** and **zero post-implementation verification tests have been executed**.
- Every Phase 0 requirement in Section 2 carries **Implementation Status: `Not Started (Gate 3 Blocked)`** and **Verification Status: `Specified (Pre-Implementation)`**.
- **Reconciled QA Test Count Method (`DOC-TST-001 v1.1.0`)**: The Pre-Implementation Test Catalog contains **82 deterministic catalog table rows** (81 single-test rows + 1 grouped row covering the 14 integration adapter contract tests `QA-INT-001`..`014`) = **95 individual deterministic test IDs**, plus **15 mutation test specifications (`MUT-P0-001`..`015`)** = **97 total catalog rows / 110 total test and mutant IDs** (`0` implemented, `0` executed, `0` passed, `0` independently verified at runtime).

---

## 2. Phase 0 Master Requirements Traceability Matrix (Mapped to All 82 Catalog Rows / 95 Deterministic Test IDs & 15 Mutants)

| Requirement ID | Master Spec Section | Summary | Business Rule(s) | Change Proposal | Linked ADR(s) | Work Unit | Pre-Code QA & Security Test ID(s) | Implementation Status (Gate 2 Hold) | Verification Status (Gate 2 Hold) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-P0-TEN-001` | Sec 1, 3 | Dual commercial tiers (`SAAS_SHARED` vs. `STANDALONE_DEDICATED`) from one codebase | `BR-P0-01` | — | `ADR-0001`, `ADR-0002` | `WU-P0-05` | `QA-TEN-001`, `QA-TEN-002` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-TEN-002` | Sec 3 | Mandatory `tenant_id` & composite `(tenant_id, id)` FKs on all tenant tables | `BR-P0-01` | — | `ADR-0002`, `ADR-0003` | `WU-P0-06` | `QA-RLS-001`, `SEC-RLS-001`, `SEC-RLS-009` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-TEN-003` | Sec 1, 3 | Configurable entitlement quotas & feature flags per tenant | `BR-P0-01` | — | `ADR-0002` | `WU-P0-05` | `QA-TEN-003` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DB-001` | Sec 3, 16 | PostgreSQL `ENABLE` & `FORCE ROW LEVEL SECURITY` (`RESTRICTIVE`) on all tenant tables | `BR-P0-01` | — | `ADR-0003` | `WU-P0-07` | `QA-RLS-001`, `QA-RLS-002`, `SEC-RLS-001`, `MUT-P0-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DB-002` | Sec 3, 16 | Least-privilege non-superuser DB role (`NOBYPASSRLS`) & `SECURITY DEFINER` controls | `BR-P0-01` | — | `ADR-0003` | `WU-P0-07` | `QA-RLS-003`, `SEC-RLS-002`, `SEC-RLS-008` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DB-003` | Sec 3, 16 | Fail-closed transactional `app_bind_tenant_context()`, single-bind latch & pool reset | `BR-P0-01` | — | `ADR-0003` | `WU-P0-07` | `QA-RLS-004`, `SEC-RLS-003`..`007`, `MUT-P0-002` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DB-004` | Sec 4, 15 | Composite `(tenant_id, parent_id)` `ON DELETE RESTRICT` & block archival when active children exist | `BR-P0-15` | — | `ADR-0003` | `WU-P0-06` | `QA-DOM-008`, `SEC-RLS-009` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-ID-001` | Sec 4 | RFC 9562 time-ordered `UUIDv7` internal primary keys | — | — | `ADR-0004` | `WU-P0-08` | `QA-ID-001`, `QA-ID-002` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-ID-002` | Sec 4 | Immutable `public_display_id` with `UNK` fallback token (`UNK-UNK-UNK-NNNNNN`) | `BR-P0-02` | — | `ADR-0004` | `WU-P0-08` | `QA-ID-003`, `QA-ID-004` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-ID-003` | Sec 4 | Mutable multilingual `display_alias` independent of immutable IDs | `BR-P0-02` | — | `ADR-0004` | `WU-P0-08` | `QA-ID-005` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-SEC-001` | Sec 5, 16 | Phone OTP login (HMAC storage, anti-enumeration); PIN & Biometric disabled | `BR-P0-05` | `CP-P0-003` | `ADR-0005` | `WU-P0-09` | `QA-AUTH-001`, `SEC-AUTH-006`, `SEC-AUTH-007` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-SEC-002` | Sec 5, 16 | 30m lockout after 5 failed OTPs + per-phone/IP rate limits & challenge binding | `BR-P0-03` | `CP-P0-003` | `ADR-0005` | `WU-P0-09` | `QA-AUTH-002`, `SEC-AUTH-005`, `SEC-AUTH-008`, `MUT-P0-005` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-SEC-003` | Sec 5, 16 | 15-minute sensitive action cooldown after phone number change | `BR-P0-04` | — | `ADR-0005` | `WU-P0-09` | `QA-AUTH-003`, `MUT-P0-006` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-SEC-004` | Sec 5, 16 | Refresh token rotation & entire token-family revocation on reuse | `BR-P0-06` | — | `ADR-0005` | `WU-P0-09` | `QA-AUTH-004`, `MUT-P0-007` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-SEC-005` | Sec 5, 6 | Canonical 15-Capability RBAC, `PLATFORM_ADMIN` boundary & temporal `FarmManagementAssignment` | `BR-P0-12` | `CP-P0-004` | `ADR-0005` | `WU-P0-10` | `QA-CYCLE-001`..`002`, `SEC-AUTHZ-001`..`004`, `MUT-P0-003`..`004`, `MUT-P0-014` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-AUD-001` | Sec 16, 17 | Append-only `audit_events` table prohibiting `UPDATE`/`DELETE`/`TRUNCATE` | `BR-P0-13` | — | `ADR-0006` | `WU-P0-11` | `QA-AUD-001`, `SEC-AUD-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-AUD-002` | Sec 16, 17 | Serialized per-tenant SHA-256 hash chain (`audit_tenant_heads FOR UPDATE`, RFC 8785 JCS) | `BR-P0-13` | — | `ADR-0006` | `WU-P0-11` | `SEC-AUD-002`, `SEC-AUD-003`, `SEC-AUD-005`, `MUT-P0-011` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-AUD-003` | Sec 16, 17 | 1-hour (`60m`) immutable `audit_checkpoints` & external WORM witness anchoring | `BR-P0-13` | — | `ADR-0006` | `WU-P0-11` | `QA-AUD-003`, `SEC-AUD-004`, `MUT-P0-012` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DOM-001` | Sec 6, 7 | `LandParcel` (`MultiPolygon`), `Farm` (`MultiPolygon`), and `Plot` (`Polygon`) hierarchy | — | — | `ADR-0003` | `WU-P0-12` | `QA-DOM-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DOM-002` | Sec 7 | Polygon validity, holes, containment ($0.5\text{m}$ buffer) & 2D interior intersection sibling rules | `BR-P0-07`, `BR-P0-08` | `CP-P0-001` | `ADR-0003` | `WU-P0-12` | `QA-GEO-001`..`003`, `QA-GEO-008`..`012`, `MUT-P0-009` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DOM-003` | Sec 7 | WGS84 spheroidal geodesic area (`ST_Area(geom::geography,true)`) & `<=5%` / `5-20%` / `>20%` rules | `BR-P0-09`, `BR-P0-10` | `CP-P0-001`, `CP-P0-004` | `ADR-0003` | `WU-P0-12` | `QA-GEO-004`..`007`, `MUT-P0-008` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-DOM-004` | Sec 6 | Land relationship shares (`<=100%`) & non-title government registry lookup semantics | `BR-P0-11`, `BR-P0-18` | — | `ADR-0003` | `WU-P0-12` | `QA-DOM-002`..`004`, `QA-SEM-001`, `MUT-P0-010` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-TRC-001` | Sec 8 | `CropCycle` creation authority & intercrop plot area allocation check (`<=100%`) | `BR-P0-12` | — | `ADR-0003` | `WU-P0-13` | `QA-CYCLE-001`, `QA-DOM-005` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-TRC-002` | Sec 8, 9 | `ActivityRecord` & SHA-256 `EvidenceAttachment` integrity | — | — | `ADR-0003` | `WU-P0-13` | `QA-DOM-006` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-TRC-003` | Sec 10 | `HarvestRecord` & `ProduceLot` lineage + accredited organic certificate verification | `BR-P0-18` | — | `ADR-0003` | `WU-P0-13` | `QA-DOM-007`, `QA-SEM-002` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-PRV-001` | Sec 5, 16 | KYC/Aadhaar/PAN/Bank per-user DEK encryption at rest & mandatory default masking | — | — | `ADR-0005` | `WU-P0-14` | `QA-PRV-001`, `SEC-PRV-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-PRV-002` | Sec 16, 17 | DPDP consent, export, `phone_e164 = NULL` erasure + DEK crypto-shredding & backup tombstones | `BR-P0-16` | `CP-P0-002` | `ADR-0005`, `ADR-0006` | `WU-P0-14` | `QA-PRV-002`..`005` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-VOI-001` | Sec 9 | Voice extraction creates `VoiceDraft` only; direct DB commit prohibited | `BR-P0-14` | — | `ADR-0007` | `WU-P0-15` | `QA-VOI-001`, `QA-VOI-003`, `SEC-VOI-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-VOI-002` | Sec 9 | Per-field confidence scoring (`<0.60` low-confidence blocks confirmation) | `BR-P0-14` | — | `ADR-0007` | `WU-P0-15` | `QA-VOI-002`, `MUT-P0-013` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-SYN-001` | Sec 14 | Offline sync queue idempotency, temporal authority check (`revoked_at`) & conflict quarantine | `BR-P0-12` | — | `ADR-0008` | `WU-P0-16` | `QA-SYN-001`, `QA-SYN-002`, `SEC-AUTHZ-004` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-INT-001` | Sec 11–13, 18 | 14 provider-neutral integration adapter contracts (20 dimensions) + payment & organic semantics | `BR-P0-17`, `BR-P0-18` | — | `ADR-0001` | `WU-P0-17` | `QA-INT-001`..`014`, `QA-PAY-001`..`003`, `QA-SEM-001`..`002`, `MUT-P0-015` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-EXT-001` | Sec 1, 14 | Multilingual catalog (`en`, `hi`, `mr`) for errors, labels & voice prompts | — | — | `ADR-0007` | `WU-P0-19` | `QA-I18N-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |
| `REQ-P0-EXT-002` | Sec 20 | Reserved database extension points for 4 Phase 2+ roadmap domains | — | — | `ADR-0003` | `WU-P0-19` | `QA-EXT-001` | `Not Started (Gate 3 Blocked)` | `Specified (Pre-Implementation)` |

---

## 3. Deferred Phase 1–5 Requirements Register (Out of Phase 0 Implementation Scope)

| Deferred ID | Master Spec Section | Feature / Capability | Target Phase | Phase 0 Foundation Provision |
| :--- | :--- | :--- | :--- | :--- |
| `DEF-P1-UI-001` | Sec 6–10, 14 | Farmer Mobile App (Flutter) & Web Operations Portal UI screens | **Phase 1A / 1B** | Offline sync contract, OpenAPI v0.1 spec, i18n catalog (`en`/`hi`/`mr`) |
| `DEF-P1-VOI-001` | Sec 9 | Live streaming ASR/TTS integration with cloud speech provider (Sarvam/Google/Azure) | **Phase 1B** | `INT-12` (STT), `INT-13` (TTS), `INT-14` (Voice Extraction) contracts & `VoiceDraft` safety state machine |
| `DEF-P1-MKT-001` | Sec 12 | B2B Produce Marketplace listings, buyer bidding, escrow/checkout & input purchasing | **Phase 1C** | `ProduceLot` lineage entity & `INT-04` Payment Gateway hardened security contract (`QA-PAY-001`..`003`) |
| `DEF-P1-ORG-001` | Sec 13 | Organic Certification (NPOP/PGS-India) dossier compiler, 3-year transition audit & PDF export | **Phase 1C** | `ActivityRecord` versioned advisory input trail, hash-chained audit log & `INT-06` Organic Certification semantics contract (`QA-SEM-002`) |
| `DEF-P1-IOT-001` | Sec 11 | Live MQTT/HTTP IoT sensor telemetry ingestion pipeline, threshold alerting & time-series charts | **Phase 1D** | `INT-07` Sensor Telemetry adapter contract, separate add-on cost model (`$0.32/sensor/mo`) & tenant entitlement quota (`max_sensors`) |
| `DEF-P1-CCTV-001` | Sec 11 | RTSP/HLS CCTV camera stream proxy, snapshot capture & motion event archival | **Phase 1D** | `INT-08` CCTV adapter contract, separate add-on cost model (`$6.00/camera/mo` edge mode) & tenant entitlement quota (`max_cctv_streams`) |
| `DEF-P2-PLN-001` | Sec 20.1 | **Farm Planning** (seasonal crop rotation recommendation, yield forecasting, input budgeting) | **Phase 2** | Reserved extension table contract `ext_farm_plans` referencing `farms(tenant_id, id)` |
| `DEF-P2-FIN-001` | Sec 20.2 | **Farm Financial Management** (P&L per plot/crop cycle, labor wages, ledger, GST invoicing) | **Phase 2** | Reserved extension table contract `ext_financial_ledger_entries` referencing `farms(tenant_id, id)` and `crop_cycles(tenant_id, id)` |
| `DEF-P3-WAT-001` | Sec 20.3 | **Water Management** (irrigation scheduling, soil moisture evapotranspiration budget, valve automation) | **Phase 3** | Reserved extension table contract `ext_water_schedules` referencing `plots(tenant_id, id)` and `crop_cycles(tenant_id, id)` |
| `DEF-P3-CRP-001` | Sec 20.4 | **Crop Health** (pest/disease image diagnosis workflow, agronomy advisory prescriptions) | **Phase 3** | Reserved extension table contract `ext_crop_health_assessments` referencing `crop_cycles(tenant_id, id)` and `evidence_attachments(tenant_id, id)` |
