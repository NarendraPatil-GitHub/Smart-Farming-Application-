# Argon (`KrishiSetu`) Smart Farm Platform — Master Documentation Index

- **Document ID**: `DOC-IDX-000`
- **Title**: Central Master Documentation Index, Post-Sync GitHub `main` (`b2f1875a`) & Local Workspace Reconciliation Registry (`WU-P0-23`)
- **Version**: `1.1.1` *(Post-Sync GitHub Reconciliation & Documentation Integrity Revision — `WU-P0-23`)*
- **Status**: `Under Review (At Mandatory Gate 2 Hold — Not Approved Yet)`
- **Owner Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Reviewer Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation (Gate 0, Gate 1 & Gate 2 Corrective Documentation Synchronized to GitHub `main` Commit `b2f1875a`; Post-Sync Reconciliation `WU-P0-23` Completed in AI Studio Workspace; On Mandatory Hold Before Gate 3)
- **Work Unit**: `WU-P0-01` through `WU-P0-23`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-IDX-000 v1.1.0`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008` (`Status: Proposed`)
- **Source Files / Schemas / Tests**: All verified `/docs/**` files listed below

---

## 1. Current Project Execution & GitHub Synchronization State (`WU-P0-23`)

- **Active Phase**: Phase 0 — Foundation
- **Gate Status**:
  - **Gate 0 (Repository Audit & Prototype Freeze)**: **Completed & Verified (`v1.0.0` synchronized on GitHub `main` across commits `0d332d567e21` and `b2f1875a0abd`)**
  - **Gate 1 (Requirements Baseline & Pre-Implementation QA Specs)**: **Baseline Retained (`v1.1.0` synchronized on GitHub `main` commit `b2f1875a0abd`, with explicit proposed clarifications `CP-P0-001`..`004` pending Owner approval; `82` catalog rows / `95` individual deterministic test IDs + `15` mutation test IDs = `97` total rows / `110` total IDs specified; `0` implemented, `0` executed)**
  - **Gate 2 (Architecture Baseline, Corrective Workstreams A–M & Post-Sync Reconciliation)**: **Corrective Documentation (`v1.1.0`) Synchronized to GitHub `main` Commit `b2f1875a0abd`; Post-Sync Integrity Reconciliation (`WU-P0-23`, `v1.1.1` on 4 governance/index files) Completed in AI Studio Workspace — GATE 2 APPROVAL NOT GRANTED (ON MANDATORY HOLD)**
  - **Gate 3 (Implementation)**, **Gate 4 (Verification Execution)**, and **Gate 5 (Phase 0 Release Sign-Off)**: **Not Authorized / Not Started (Strictly Blocked)**
- **Verified GitHub `main` Commit History & Synchronization Audit Trail**:
  1. **Commit `34126eb1934fe40bcd718c8d8945111c78e731c4`** (`2026-11-30T14:58:46Z`): `"Initial commit"`.
  2. **Commit `0d332d567e219e05ec213b0139de0d3970372ead`** (`2026-11-30T14:59:08Z`): `"feat: initialize smart farm platform project"` — Captured the initial Gate 0–2 `v1.0.0` documentation baseline and frozen `/src/App.tsx` placeholder (`d3368453...`).
  3. **Historical Discrepancy Event (`WU-P0-22` / `RSK-013`)**: Following `WU-P0-21` (`15:17Z–15:33Z`), the 13 updated `v1.1.0` corrective review documents resided in the AI Studio container workspace (`/app/applet/docs/**`) prior to UI export, causing an independent inspection of GitHub `main` to observe commit `0d332d567e21` (`v1.0.0`).
  4. **Verified Synchronization Commit `b2f1875a0abdd781a59caa62e7af5d0024576b09`** (`2026-11-30T16:36:42Z`, parent `0d332d567e219e05ec213b0139de0d3970372ead`): `"docs: perform phase 0 gate 2 corrective review"` — The Project Owner exported the AI Studio workspace to GitHub `main`, synchronizing all 13 `v1.1.0` corrective review documents (`100%` SHA-256 match across all 35 repository blobs verified at the start of `WU-P0-23`).
  5. **Post-Sync Documentation Reconciliation (`WU-P0-23`)**: Because commit `b2f1875a0abdd781a59caa62e7af5d0024576b09` exported the exact `WU-P0-22` snapshot, 3 governance files (`DOC-IDX-000`, `DOC-TRK-001`, `DOC-PRJ-003`) still contained pre-export text claiming `v1.1.0` was pending export to `0d332d567e21`, and `DOC-REQ-002` still referenced `"78 Pre-Code Tests"` in its heading. `WU-P0-23` updates those **4 files** to `v1.1.1` in the AI Studio workspace while leaving the remaining **9 technical `v1.1.0` documents** and **11 `v1.0.0` baseline documents** untouched and byte-identical to commit `b2f1875a0abdd781a59caa62e7af5d0024576b09`.

---

## 2. Complete Reconciled Documentation Inventory (AI Studio Workspace vs. GitHub `main` Commit `b2f1875a0abd`)

| Document ID | File Path | Local AI Studio Version | GitHub `main` (`b2f1875a`) Version | Synchronization & Reconciliation Status (`WU-P0-23`) | Doc Status | Owner |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| `SPEC-MASTER-1.0` | `/docs/MASTER_SPECIFICATION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `7fdb4a...`)** | `Approved (Immutable)` | Project Owner |
| `GOV-DOC-1.0` | `/docs/DOCUMENTATION_GOVERNANCE.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `9de6bc...`)** | `Approved (Immutable)` | Project Owner |
| `REP-ASSESS-1.0` | `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `db7ee8...`)** | `Approved (Baseline)` | Agent 1 / Agent 2 |
| `REP-ASSESS-PDF` | `/docs/pdf/KrishiSetu_Master_Specification_Analysis_and_Assessment.pdf` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `7a6715...`)** | `Approved (Baseline)` | Agent 10 |
| `DOC-TPL-000` | `/docs/templates/DOCUMENT_TEMPLATES_A_TO_H.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `1f0a19...`)** | `Approved` | Agent 10 |
| `DOC-PRJ-001` | `/docs/00-project/PROJECT_CHARTER_AND_GOVERNANCE.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `bd6409...`)** | `Approved` | Agent 1 |
| `DOC-PRJ-002` | `/docs/00-project/GATE_0_REPOSITORY_AUDIT_AND_ARCHIVE_PLAN.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `772663...`)** | `Verified` | Agent 1 / Agent 8 |
| `DOC-ARC-001` | `/docs/archive/TURN_1_PROTOTYPE_DISPOSITION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `b59684...`)** | `Approved` | Agent 1 / Agent 10 |
| `DOC-ARC-002` | `/docs/02-architecture/SYSTEM_ARCHITECTURE_AND_TOPOGRAPHY.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `c8baec...`)** | `Proposed` | Agent 3 |
| `DOC-ARC-004` | `/docs/02-architecture/OFFLINE_SYNC_VOICE_AND_CLIENT_FOUNDATION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `6ebcdc...`)** | `Proposed` | Agent 6 |
| `DOC-INF-001` | `/docs/11-infrastructure/INFRASTRUCTURE_CICD_AND_OPERATIONS_FOUNDATION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`b2f1875a` / `519ed7...`)** | `Proposed` | Agent 3 / Agent 5 |
| `DOC-REQ-001` | `/docs/01-requirements/PHASE_0_REQUIREMENTS_AND_BUSINESS_RULES.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `370465...`)** | `Approved Baseline (+ Proposed CPs)` | Agent 2 |
| `DOC-ARC-003` | `/docs/02-architecture/CLOUD_PROVIDER_COMPARISON_AND_COST_MODEL.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `ac678d...`)** | `Proposed` | Agent 3 |
| `DOC-ADR-001` | `/docs/03-adr/ADR_0001_TO_0008_PHASE0_DECISIONS.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `a82b6f...`)** | `Proposed` | Agents 1–6 |
| `DOC-DOM-001` | `/docs/04-domain/DOMAIN_MODEL_AND_DATA_DICTIONARY.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `47dd45...`)** | `Proposed` | Agent 2 / Agent 6 |
| `DOC-DB-001` | `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `25ffd6...`)** | `Proposed` | Agent 3 |
| `DOC-SEC-001` | `/docs/06-security/SECURITY_THREAT_MODEL_AUDIT_AND_PRIVACY.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `36dcc6...`)** | `Proposed` | Agent 4 / Agent 9 |
| `DOC-INT-001` | `/docs/07-integrations/INTEGRATION_CONTRACTS_14_INTERFACES.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `234bbe...`)** | `Proposed` | Agent 7 |
| `DOC-API-001` | `/docs/08-api/API_STANDARDS_AND_OPENAPI_V0_1.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `3fd514...`)** | `Proposed` | Agent 5 |
| `DOC-TST-001` | `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`b2f1875a` / `055260...`)** | `Approved (Pre-Implementation Spec)` | Agent 8 / Agent 9 |
| `DOC-REQ-002` | `/docs/01-requirements/REQUIREMENTS_TRACEABILITY_AND_DEFERRED_REGISTER.md` | **`1.1.1`** | `1.1.0` | **`v1.1.0` Synced in `b2f1875a`; `v1.1.1` Post-Sync QA Count Heading Reconciled in Workspace (`WU-P0-23`)** | `Approved Baseline` | Agent 2 / Agent 8 |
| `DOC-PRJ-003` | `/docs/00-project/RISK_AND_DECISION_LOG.md` | **`1.1.1`** | `1.1.0` | **`v1.1.0` Synced in `b2f1875a`; `v1.1.1` Post-Sync `RSK-013` Disposition Updated in Workspace (`WU-P0-23`)** | `Under Review` | Agent 1 / Agent 9 |
| `DOC-TRK-001` | `/docs/16-phase-tracking/PHASE_0_WORK_UNIT_AND_GATE_TRACKER.md` | **`1.1.1`** | `1.1.0` | **`v1.1.0` Synced in `b2f1875a`; `v1.1.1` Post-Sync Tracker Reconciled in Workspace (`WU-P0-23`)** | `Under Review` | Agent 1 |
| `DOC-IDX-000` | `/docs/README.md` | **`1.1.1`** | `1.1.0` | **`v1.1.0` Synced in `b2f1875a`; `v1.1.1` Post-Sync Index Reconciled in Workspace (`WU-P0-23`)** | `Under Review` | Agent 10 |
