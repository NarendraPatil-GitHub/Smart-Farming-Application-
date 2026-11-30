# Argon (`KrishiSetu`) Smart Farm Platform — Master Documentation Index

- **Document ID**: `DOC-IDX-000`
- **Title**: Central Master Documentation Index, Verified GitHub `main` (`a444f742`) & Local Workspace Reconciliation Registry (`WU-P0-25`)
- **Version**: `1.1.2` *(Independent GitHub Commit `a444f742` Verification & Gate 2 Decision Readiness Revision — `WU-P0-25`)*
- **Status**: `Under Review (At Mandatory Gate 2 Hold — Not Approved Yet)`
- **Owner Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Reviewer Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation (Gate 0, Gate 1 & Gate 2 Corrective Documentation `v1.1.0`/`v1.1.1` Synchronized on GitHub `main` Commit `a444f742`; `WU-P0-25` Independent Verification `v1.1.2` Completed in AI Studio Workspace; On Mandatory Hold Before Gate 3)
- **Work Unit**: `WU-P0-01` through `WU-P0-25`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-IDX-000 v1.1.1`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008` (`Status: Proposed`)
- **Source Files / Schemas / Tests**: All verified `/docs/**` files listed below

---

## 1. Current Project Execution & GitHub Synchronization State (`WU-P0-25`)

- **Active Phase**: Phase 0 — Foundation
- **Gate Status**:
  - **Gate 0 (Repository Audit & Prototype Freeze)**: **Completed & Verified (`v1.0.0` synchronized on GitHub `main` across commits `0d332d567e21`, `b2f1875a0abd`, and `a444f742b58f`)**
  - **Gate 1 (Requirements Baseline & Pre-Implementation QA Specs)**: **Baseline Retained (`DOC-REQ-001 v1.1.0`, `DOC-REQ-002 v1.1.1`, `DOC-TST-001 v1.1.0` synchronized on GitHub `main` commit `a444f742b58f`, with explicit proposed clarifications `CP-P0-001`..`004` pending Owner approval; `82` catalog rows / `95` individual deterministic test IDs + `15` mutation test IDs = `97` total rows / `110` total IDs specified; `0` implemented, `0` executed)**
  - **Gate 2 (Architecture Baseline, Corrective Workstreams A–M & Independent Decision Readiness)**: **All 20 Core Technical & Baseline Documents (`v1.0.0`/`v1.1.0`) and 4 `WU-P0-23` Reconciled Files (`v1.1.1`) Independently Verified on GitHub `main` Commit `a444f742b58fbc5557971b080d97fd464fa3b986`; `WU-P0-25` Governance Update (`v1.1.2` on 3 files) Completed in AI Studio Workspace — GATE 2 APPROVAL NOT GRANTED (ON MANDATORY HOLD)**
  - **Gate 3 (Implementation)**, **Gate 4 (Verification Execution)**, and **Gate 5 (Phase 0 Release Sign-Off)**: **Not Authorized / Not Started (Strictly Blocked)**
- **Independently Verified GitHub `main` Commit History & Audit Trail**:
  1. **Commit `34126eb1934fe40bcd718c8d8945111c78e731c4`** (`2026-11-30T14:58:46Z`): `"Initial commit"`.
  2. **Commit `0d332d567e219e05ec213b0139de0d3970372ead`** (`2026-11-30T14:59:08Z`): `"feat: initialize smart farm platform project"` — Captured the initial Gate 0–2 `v1.0.0` documentation baseline and frozen `/src/App.tsx` placeholder (`d3368453...`).
  3. **Commit `b2f1875a0abdd781a59caa62e7af5d0024576b09`** (`2026-11-30T16:36:42Z`, parent `0d332d567e21`): `"docs: perform phase 0 gate 2 corrective review"` — Synchronized all 13 `v1.1.0` corrective review documents from `WU-P0-21` / `WU-P0-22` to GitHub `main`.
  4. **Commit `a444f742b58fbc5557971b080d97fd464fa3b986`** (`2026-11-30T16:49:21Z`, parent `b2f1875a0abd`): `"docs: reconcile project documentation and sync status"` — Synchronized the 4 `WU-P0-23` `v1.1.1` reconciliation documents (`DOC-IDX-000`, `DOC-TRK-001`, `DOC-PRJ-003`, `DOC-REQ-002`) to GitHub `main`. Live GitHub API inspection in `WU-P0-24` and `WU-P0-25` confirmed `100%` SHA-256 parity across all 35 tracked files on GitHub `main` at commit `a444f742b58fbc5557971b080d97fd464fa3b986`.
  5. **Independent Verification & Governance Update (`WU-P0-25`)**: Reconciles the stale `b2f1875a` commit references inside `DOC-IDX-000`, `DOC-TRK-001`, and `DOC-PRJ-003` to `v1.1.2` (recording verified GitHub `main` HEAD commit `a444f742b58fbc5557971b080d97fd464fa3b986`), and catalogs the `WU-P0-24` readiness report (`DOC-GOV-WU-P0-24` & PDF) generated in the AI Studio workspace.

---

## 2. Complete Reconciled Documentation Inventory (AI Studio Workspace vs. GitHub `main` Commit `a444f742b58f`)

| Document ID | File Path | Local AI Studio Version | GitHub `main` (`a444f742`) Version | Synchronization & Verification Status (`WU-P0-25`) | Doc Status | Owner |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| `SPEC-MASTER-1.0` | `/docs/MASTER_SPECIFICATION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `7fdb4a...`)** | `Approved (Immutable)` | Project Owner |
| `GOV-DOC-1.0` | `/docs/DOCUMENTATION_GOVERNANCE.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `9de6bc...`)** | `Approved (Immutable)` | Project Owner |
| `REP-ASSESS-1.0` | `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `db7ee8...`)** | `Approved (Baseline)` | Agent 1 / Agent 2 |
| `REP-ASSESS-PDF` | `/docs/pdf/KrishiSetu_Master_Specification_Analysis_and_Assessment.pdf` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `7a6715...`)** | `Approved (Baseline)` | Agent 10 |
| `DOC-TPL-000` | `/docs/templates/DOCUMENT_TEMPLATES_A_TO_H.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `1f0a19...`)** | `Approved` | Agent 10 |
| `DOC-PRJ-001` | `/docs/00-project/PROJECT_CHARTER_AND_GOVERNANCE.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `bd6409...`)** | `Approved` | Agent 1 |
| `DOC-PRJ-002` | `/docs/00-project/GATE_0_REPOSITORY_AUDIT_AND_ARCHIVE_PLAN.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `772663...`)** | `Verified` | Agent 1 / Agent 8 |
| `DOC-ARC-001` | `/docs/archive/TURN_1_PROTOTYPE_DISPOSITION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `b59684...`)** | `Approved` | Agent 1 / Agent 10 |
| `DOC-ARC-002` | `/docs/02-architecture/SYSTEM_ARCHITECTURE_AND_TOPOGRAPHY.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `c8baec...`)** | `Proposed` | Agent 3 |
| `DOC-ARC-004` | `/docs/02-architecture/OFFLINE_SYNC_VOICE_AND_CLIENT_FOUNDATION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `6ebcdc...`)** | `Proposed` | Agent 6 |
| `DOC-INF-001` | `/docs/11-infrastructure/INFRASTRUCTURE_CICD_AND_OPERATIONS_FOUNDATION.md` | `1.0.0` | `1.0.0` | **In Sync on GitHub `main` (`a444f742` / `519ed7...`)** | `Proposed` | Agent 3 / Agent 5 |
| `DOC-REQ-001` | `/docs/01-requirements/PHASE_0_REQUIREMENTS_AND_BUSINESS_RULES.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `370465...`)** | `Approved Baseline (+ Proposed CPs)` | Agent 2 |
| `DOC-ARC-003` | `/docs/02-architecture/CLOUD_PROVIDER_COMPARISON_AND_COST_MODEL.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `ac678d...`)** | `Proposed` | Agent 3 |
| `DOC-ADR-001` | `/docs/03-adr/ADR_0001_TO_0008_PHASE0_DECISIONS.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `a82b6f...`)** | `Proposed` | Agents 1–6 |
| `DOC-DOM-001` | `/docs/04-domain/DOMAIN_MODEL_AND_DATA_DICTIONARY.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `47dd45...`)** | `Proposed` | Agent 2 / Agent 6 |
| `DOC-DB-001` | `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `25ffd6...`)** | `Proposed` | Agent 3 |
| `DOC-SEC-001` | `/docs/06-security/SECURITY_THREAT_MODEL_AUDIT_AND_PRIVACY.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `36dcc6...`)** | `Proposed` | Agent 4 / Agent 9 |
| `DOC-INT-001` | `/docs/07-integrations/INTEGRATION_CONTRACTS_14_INTERFACES.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `234bbe...`)** | `Proposed` | Agent 7 |
| `DOC-API-001` | `/docs/08-api/API_STANDARDS_AND_OPENAPI_V0_1.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `3fd514...`)** | `Proposed` | Agent 5 |
| `DOC-TST-001` | `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md` | `1.1.0` | `1.1.0` | **In Sync on GitHub `main` (`a444f742` / `055260...`)** | `Approved (Pre-Implementation Spec)` | Agent 8 / Agent 9 |
| `DOC-REQ-002` | `/docs/01-requirements/REQUIREMENTS_TRACEABILITY_AND_DEFERRED_REGISTER.md` | `1.1.1` | `1.1.1` | **In Sync on GitHub `main` (`a444f742` / `ff9dd2...`)** | `Approved Baseline` | Agent 2 / Agent 8 |
| `DOC-GOV-WU-P0-24` | `/docs/00-project/WU_P0_24_GITHUB_SYNC_VERIFICATION_AND_GATE_2_READINESS_REPORT.md` | `1.0.0` | `Not Exported Yet` | **Created in AI Studio Workspace (`875aa0...`) — Awaits Next UI Export to GitHub `main`** | `Under Review` | Agent 1 / Agent 10 |
| `DOC-PDF-WU-P0-24` | `/docs/pdf/KrishiSetu_WU_P0_24_GitHub_Sync_Verification_and_Gate_2_Readiness_Report.pdf` | `1.0.0` | `Not Exported Yet` | **Created in AI Studio Workspace (`c5683c...`) — Awaits Next UI Export to GitHub `main`** | `Under Review` | Agent 10 |
| `DOC-PRJ-003` | `/docs/00-project/RISK_AND_DECISION_LOG.md` | **`1.1.2`** | `1.1.1` | **`v1.1.1` Synced in `a444f742` (`39859b...`); `v1.1.2` Updated in Workspace (`WU-P0-25`)** | `Under Review` | Agent 1 / Agent 9 |
| `DOC-TRK-001` | `/docs/16-phase-tracking/PHASE_0_WORK_UNIT_AND_GATE_TRACKER.md` | **`1.1.2`** | `1.1.1` | **`v1.1.1` Synced in `a444f742` (`a26a13...`); `v1.1.2` Updated in Workspace (`WU-P0-25`)** | `Under Review` | Agent 1 |
| `DOC-IDX-000` | `/docs/README.md` | **`1.1.2`** | `1.1.1` | **`v1.1.1` Synced in `a444f742` (`feeb69...`); `v1.1.2` Updated in Workspace (`WU-P0-25`)** | `Under Review` | Agent 10 |
