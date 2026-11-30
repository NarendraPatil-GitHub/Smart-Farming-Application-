# Argon (`KrishiSetu`) Smart Farm Platform — Master Documentation Index

- **Document ID**: `DOC-IDX-000`
- **Title**: Central Master Documentation Index, Local Workspace vs. GitHub `main` Reconciliation Registry (`WU-P0-22`)
- **Version**: `1.1.0` *(Gate 2 Corrective Review & `WU-P0-22` GitHub Reconciliation Revision)*
- **Status**: `Under Review (At Mandatory Gate 2 Hold — Not Approved Yet)`
- **Owner Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Reviewer Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation (Gate 0, Gate 1 & Gate 2 Corrective Review Completed in AI Studio Workspace; Pending UI Export to GitHub `main`; On Mandatory Hold Before Gate 3)
- **Work Unit**: `WU-P0-01` through `WU-P0-22`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-IDX-000 v1.0.0`
- **Related Requirements**: `REQ-P0-TEN-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008` (`Status: Proposed`)
- **Source Files / Schemas / Tests**: All verified `/docs/**` files listed below

---

## 1. Current Project Execution & GitHub Synchronization State (`WU-P0-22`)

- **Active Phase**: Phase 0 — Foundation
- **Gate Status**:
  - **Gate 0 (Repository Audit & Prototype Freeze)**: **Completed & Verified (`v1.0.0` synced on GitHub `main` commit `0d332d567e21`)**
  - **Gate 1 (Requirements Baseline & Pre-Implementation QA Specs)**: **Reconciled to `v1.1.0` in AI Studio Workspace (`82` catalog rows / `95` test IDs + `15` mutants; `0` executed)**
  - **Gate 2 (Architecture Baseline & Independent Review Corrective Workstreams A–M)**: **Corrective Package (`v1.1.0`) Completed in AI Studio Workspace — Pending Project Owner UI Export to GitHub `main` — ON MANDATORY HOLD (NOT Approved Yet)**
  - **Gate 3 (Implementation)**, **Gate 4 (Verification Execution)**, and **Gate 5 (Phase 0 Release Sign-Off)**: **Not Started (Strictly Blocked)**
- **Root Cause of Workspace vs. GitHub Discrepancy (`RSK-013`)**:
  - The AI Studio runtime container (`/app/applet`) does not contain a local `.git` folder (`fatal: not a git repository`) and cannot push directly to GitHub.
  - External GitHub repository `https://github.com/NarendraPatil-GitHub/Smart-Farming-Application-` (`main` branch) is currently at commit **`0d332d567e219e05ec213b0139de0d3970372ead`** (`2026-11-30T14:59:08Z`), which captured the `v1.0.0` workspace state **prior** to `WU-P0-21` (`15:20Z–15:33Z`).
  - Once the Project Owner clicks **"Save to GitHub" / "Sync to GitHub"** in the Google AI Studio UI, all 11 updated `v1.1.0` files in Section 2 will be committed and pushed to `github.com/NarendraPatil-GitHub/Smart-Farming-Application-`.

---

## 2. Complete Reconciled Documentation Inventory (AI Studio Workspace vs. GitHub `main` Commit `0d332d567e21`)

| Document ID | File Path | Local AI Studio Version | GitHub `main` (`0d332d567e21`) Version | Sync Status (`WU-P0-22`) | Doc Status | Owner |
| :--- | :--- | :---: | :---: | :--- | :--- | :--- |
| `SPEC-MASTER-1.0` | `/docs/MASTER_SPECIFICATION.md` | `1.0.0` | `1.0.0` | **In Sync (`7fdb4a...`)** | `Approved (Immutable)` | Project Owner |
| `GOV-DOC-1.0` | `/docs/DOCUMENTATION_GOVERNANCE.md` | `1.0.0` | `1.0.0` | **In Sync (`9de6bc...`)** | `Approved (Immutable)` | Project Owner |
| `REP-ASSESS-1.0` | `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` | `1.0.0` | `1.0.0` | **In Sync (`db7ee8...`)** | `Approved (Baseline)` | Agent 1 / Agent 2 |
| `REP-ASSESS-PDF` | `/docs/pdf/KrishiSetu_Master_Specification_Analysis_and_Assessment.pdf` | `1.0.0` | `1.0.0` | **In Sync (`7a6715...`)** | `Approved (Baseline)` | Agent 10 |
| `DOC-TPL-000` | `/docs/templates/DOCUMENT_TEMPLATES_A_TO_H.md` | `1.0.0` | `1.0.0` | **In Sync (`1f0a19...`)** | `Approved` | Agent 10 |
| `DOC-PRJ-001` | `/docs/00-project/PROJECT_CHARTER_AND_GOVERNANCE.md` | `1.0.0` | `1.0.0` | **In Sync (`bd6409...`)** | `Approved` | Agent 1 |
| `DOC-PRJ-002` | `/docs/00-project/GATE_0_REPOSITORY_AUDIT_AND_ARCHIVE_PLAN.md` | `1.0.0` | `1.0.0` | **In Sync (`772663...`)** | `Verified` | Agent 1 / Agent 8 |
| `DOC-ARC-001` | `/docs/archive/TURN_1_PROTOTYPE_DISPOSITION.md` | `1.0.0` | `1.0.0` | **In Sync (`b59684...`)** | `Approved` | Agent 1 / Agent 10 |
| `DOC-ARC-002` | `/docs/02-architecture/SYSTEM_ARCHITECTURE_AND_TOPOGRAPHY.md` | `1.0.0` | `1.0.0` | **In Sync (`c8baec...`)** | `Proposed` | Agent 3 |
| `DOC-ARC-004` | `/docs/02-architecture/OFFLINE_SYNC_VOICE_AND_CLIENT_FOUNDATION.md` | `1.0.0` | `1.0.0` | **In Sync (`6ebcdc...`)** | `Proposed` | Agent 6 |
| `DOC-INF-001` | `/docs/11-infrastructure/INFRASTRUCTURE_CICD_AND_OPERATIONS_FOUNDATION.md` | `1.0.0` | `1.0.0` | **In Sync (`519ed7...`)** | `Proposed` | Agent 3 / Agent 5 |
| `DOC-PRJ-003` | `/docs/00-project/RISK_AND_DECISION_LOG.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Under Review` | Agent 1 / Agent 9 |
| `DOC-REQ-001` | `/docs/01-requirements/PHASE_0_REQUIREMENTS_AND_BUSINESS_RULES.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Approved Baseline (+ Proposed CPs)` | Agent 2 |
| `DOC-REQ-002` | `/docs/01-requirements/REQUIREMENTS_TRACEABILITY_AND_DEFERRED_REGISTER.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Approved Baseline` | Agent 2 / Agent 8 |
| `DOC-ARC-003` | `/docs/02-architecture/CLOUD_PROVIDER_COMPARISON_AND_COST_MODEL.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agent 3 |
| `DOC-ADR-001` | `/docs/03-adr/ADR_0001_TO_0008_PHASE0_DECISIONS.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agents 1–6 |
| `DOC-DOM-001` | `/docs/04-domain/DOMAIN_MODEL_AND_DATA_DICTIONARY.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agent 2 / Agent 6 |
| `DOC-DB-001` | `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agent 3 |
| `DOC-SEC-001` | `/docs/06-security/SECURITY_THREAT_MODEL_AUDIT_AND_PRIVACY.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agent 4 / Agent 9 |
| `DOC-INT-001` | `/docs/07-integrations/INTEGRATION_CONTRACTS_14_INTERFACES.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agent 7 |
| `DOC-API-001` | `/docs/08-api/API_STANDARDS_AND_OPENAPI_V0_1.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Proposed` | Agent 5 |
| `DOC-TST-001` | `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Approved` | Agent 8 / Agent 9 |
| `DOC-TRK-001` | `/docs/16-phase-tracking/PHASE_0_WORK_UNIT_AND_GATE_TRACKER.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Under Review` | Agent 1 |
| `DOC-IDX-000` | `/docs/README.md` | **`1.1.0`** | `1.0.0` | **Workspace Updated (`v1.1.0`) — Pending UI Export to GitHub** | `Under Review` | Agent 10 |
