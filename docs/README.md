# Argon (`KrishiSetu`) Smart Farm Platform — Master Documentation Index

- **Document ID**: `DOC-IDX-000`
- **Title**: Central Master Documentation Index & Gate 0–2 Artifact Registry
- **Version**: `1.0.0`
- **Status**: `Under Review` *(At Mandatory Gate 2 Project Owner Stop)*
- **Owner Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Reviewer Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation (Gates 0, 1, and 2 Completed; Stopped Before Gate 3)
- **Work Unit**: `WU-P0-01` through `WU-P0-20`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-001` through `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0001` through `ADR-0008` (`Status: Proposed`)
- **Source Files / Schemas / Tests**: All verified `/docs/**` files listed below

---

## 1. Current Project Execution State (Mandatory Gate 2 Stop)

- **Active Phase**: Phase 0 — Foundation
- **Completed Gates**:
  - **Gate 0 (Repository Audit & Prototype Freeze)**: **Completed & Verified**
  - **Gate 1 (Requirements Baseline & Independent Pre-Implementation QA Specs)**: **Completed & Verified**
  - **Gate 2 (Architecture Baseline, PostgreSQL/PostGIS/RLS Feasibility, Cloud Evaluation & Cost Model, 14 Adapter Contracts, Proposed ADRs)**: **Completed — Awaiting Project Owner Sign-Off**
- **Blocked Gates (Not Started)**:
  - **Gate 3 (Implementation)**, **Gate 4 (Verification Execution)**, and **Gate 5 (Phase 0 Release Sign-Off)** are strictly **Not Started** and blocked pending Project Owner review of the Gate 2 Review Package.
- **Implementation & Live Integration Honesty Statement**:
  - **Application Code Written in Gates 0–2**: **Zero** (`/src/App.tsx` remains frozen as the 100-byte minimal placeholder).
  - **External Integrations (`INT-01`..`INT-14`)**: **Contract & Mock Specifications Only (`Live Integration Status: NOT CONNECTED`)**.
  - **Architecture Decision Records (`ADR-0001`..`ADR-0008`)**: All strictly in **`Status: Proposed`**.

---

## 2. Complete Verified Documentation Inventory (`/docs/**`)

Every file path in the table below has been verified to exist on disk with zero broken links or phantom references:

### 2.1 Immutable Specification & Assessment Baseline
| Document ID | File Path | Title / Purpose | Status | Owner |
| :--- | :--- | :--- | :--- | :--- |
| `SPEC-MASTER-1.0` | `/docs/MASTER_SPECIFICATION.md` | Authoritative Master Specification v1.0 (Sections 1–20) | `Approved (Immutable Baseline)` | Project Owner |
| `GOV-DOC-1.0` | `/docs/DOCUMENTATION_GOVERNANCE.md` | Engineering Documentation Governance Standard | `Approved (Immutable Baseline)` | Project Owner |
| `REP-ASSESS-1.0` | `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` | Turn 2 Master Specification Analysis & Assessment Report | `Approved (Baseline Reference)` | Agent 1 / Agent 2 |
| `REP-ASSESS-PDF` | `/docs/pdf/KrishiSetu_Master_Specification_Analysis_and_Assessment.pdf` | Official PDF Deliverable of Master Specification Analysis | `Approved (Baseline Reference)` | Agent 10 |
| `DOC-TPL-000` | `/docs/templates/DOCUMENT_TEMPLATES_A_TO_H.md` | Mandatory Engineering Document Templates (Templates A through H) | `Approved` | Agent 10 |

### 2.2 Gate 0 — Project Governance, Repository Audit, Risk Log & Prototype Archive
| Document ID | File Path | Title / Purpose | Status | Owner |
| :--- | :--- | :--- | :--- | :--- |
| `DOC-PRJ-001` | `/docs/00-project/PROJECT_CHARTER_AND_GOVERNANCE.md` | Project Charter, Phase 0 Scope Boundaries & 10-Agent Governance Model | `Approved` | Agent 1 |
| `DOC-PRJ-002` | `/docs/00-project/GATE_0_REPOSITORY_AUDIT_AND_ARCHIVE_PLAN.md` | Gate 0 Repository Audit, 16-File SHA-256 Checksum Inventory & Reuse Policy | `Verified` | Agent 1 / Agent 8 |
| `DOC-PRJ-003` | `/docs/00-project/RISK_AND_DECISION_LOG.md` | Risk Register (`RSK-001`..`008`), Assumptions/Constraints & Owner Decision Log (`DEC-001`..`008`) | `Under Review` | Agent 1 / Agent 9 |
| `DOC-ARC-001` | `/docs/archive/TURN_1_PROTOTYPE_DISPOSITION.md` | Turn 1 Premature Prototype Disposition, Removal Record & Non-Resurrection Policy | `Approved` | Agent 1 / Agent 10 |
| `DOC-TRK-001` | `/docs/16-phase-tracking/PHASE_0_WORK_UNIT_AND_GATE_TRACKER.md` | Phase 0 Gate Progression & Work Unit Tracker (`WU-P0-01`..`WU-P0-20`) | `Under Review` | Agent 1 |

### 2.3 Gate 1 — Requirements Baseline, Traceability Matrix & Independent Pre-Code QA Specifications
| Document ID | File Path | Title / Purpose | Status | Owner |
| :--- | :--- | :--- | :--- | :--- |
| `DOC-REQ-001` | `/docs/01-requirements/PHASE_0_REQUIREMENTS_AND_BUSINESS_RULES.md` | Phase 0 Functional Requirements (`REQ-P0-*`), Business Rule Invariants (`BR-P0-*`) & NFRs | `Approved` | Agent 2 |
| `DOC-REQ-002` | `/docs/01-requirements/REQUIREMENTS_TRACEABILITY_AND_DEFERRED_REGISTER.md` | Requirements Traceability Matrix (`Specified / Pre-Implementation`) & Deferred Phase 1–5 Register | `Approved` | Agent 2 / Agent 8 |
| `DOC-TST-001` | `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md` | Independent QA Strategy, Mutation Test Plan & Pre-Implementation Test Case Catalog (`QA-*`, `SEC-*`) | `Approved` | Agent 8 / Agent 9 |

### 2.4 Gate 2 — Architecture, Cloud Cost Model, Feasibility, Domain, DB/RLS, Security, 14 Integrations & Proposed ADRs
| Document ID | File Path | Title / Purpose | Status | Owner |
| :--- | :--- | :--- | :--- | :--- |
| `DOC-ARC-002` | `/docs/02-architecture/SYSTEM_ARCHITECTURE_AND_TOPOGRAPHY.md` | System Context, Modular Monolith Architecture, Dual-Tier Multi-Tenancy (`SAAS_SHARED` vs `STANDALONE_DEDICATED`) & Entitlements | `Proposed` | Agent 3 |
| `DOC-ARC-003` | `/docs/02-architecture/CLOUD_PROVIDER_COMPARISON_AND_COST_MODEL.md` | Cloud Evaluation Across 17 Criteria (AWS, GCP, Azure, Indian Clouds) & Cost Model (100 / 5,000 / 50,000 Users + Standalone + Dev/Prod/DR) | `Proposed` | Agent 3 |
| `DOC-ARC-004` | `/docs/02-architecture/OFFLINE_SYNC_VOICE_AND_CLIENT_FOUNDATION.md` | Voice Draft Quarantine (`VOICE-001`..`022`), Offline Sync Outbox/Conflict Protocol, i18n (`en`/`hi`/`mr`) & Client/Admin Separation (covers `/docs/09-mobile/` & `/docs/10-web/`) | `Proposed` | Agent 6 |
| `DOC-ADR-001` | `/docs/03-adr/ADR_0001_TO_0008_PHASE0_DECISIONS.md` | Architecture Decision Records `ADR-0001` through `ADR-0008` (Cloud, Multi-Tenancy, PG/PostGIS/RLS, UUIDv7/Display ID, Auth/Cooldowns, Audit Chain, Voice Safety, Offline Sync) | `Proposed` | Agents 1–6 |
| `DOC-DOM-001` | `/docs/04-domain/DOMAIN_MODEL_AND_DATA_DICTIONARY.md` | Ubiquitous Glossary, Mermaid ER Diagram, 15-Entity Data Dictionary, 4 Reserved Phase 2+ Extension Tables, Spatial & Ownership State Machines | `Proposed` | Agent 2 / Agent 6 |
| `DOC-DB-001` | `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md` | Evidence-Based PostgreSQL/PostGIS/PGLite Feasibility Report, Role Separation (`argon_app_user NOBYPASSRLS`) & Fail-Closed `FORCE ROW LEVEL SECURITY` Catalog | `Proposed` | Agent 3 |
| `DOC-SEC-001` | `/docs/06-security/SECURITY_THREAT_MODEL_AUDIT_AND_PRIVACY.md` | STRIDE Threat Model, Auth Cooldowns (15m/30m), Disabled PIN/Biometric, SHA-256 Hash-Chained Audit + 1h Checkpoints, KYC Masking & DPDP Act 2023 Compliance (covers `/docs/15-compliance/`) | `Proposed` | Agent 4 / Agent 9 |
| `DOC-INT-001` | `/docs/07-integrations/INTEGRATION_CONTRACTS_14_INTERFACES.md` | Provider-Neutral Integration Architecture & All 14 TypeScript Port Contracts (`INT-01` SMS through `INT-14` Voice Extraction — Mock Only in Phase 0) | `Proposed` | Agent 7 |
| `DOC-API-001` | `/docs/08-api/API_STANDARDS_AND_OPENAPI_V0_1.md` | REST API Standards, Headers, Deterministic Multilingual Error Model & OpenAPI 3.1 (v0.1) Contract Catalog | `Proposed` | Agent 5 |
| `DOC-INF-001` | `/docs/11-infrastructure/INFRASTRUCTURE_CICD_AND_OPERATIONS_FOUNDATION.md` | Terraform Dual-Tier IaC Modules, 6-Stage CI/CD Gate Pipeline, Structured Observability & DR Runbooks (covers `/docs/11-infrastructure/` & `/docs/14-operations/`) | `Proposed` | Agent 3 / Agent 5 |
