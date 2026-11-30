# Project Charter, Scope Boundaries & Multi-Agent Governance Model

- **Document ID**: `DOC-PRJ-001`
- **Title**: Argon (`KrishiSetu`) Project Charter, Phase 0 Scope Boundaries & Multi-Agent Governance Model
- **Version**: `1.0.0`
- **Status**: `Approved`
- **Owner Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Reviewer Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-01`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-001`, `REQ-P0-GOV-002`, `REQ-P0-ARCH-001`
- **Related ADRs**: `ADR-0001`, `ADR-0002`, `ADR-0003`, `ADR-0004`, `ADR-0005`, `ADR-0006`, `ADR-0007`, `ADR-0008`
- **Source Files / Schemas / Tests**: `/docs/MASTER_SPECIFICATION.md`, `/docs/DOCUMENTATION_GOVERNANCE.md`, `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md`

---

## 1. Executive Summary & Mission

Argon (`KrishiSetu` — Smart Farm Platform) is a commercial, multilingual (English, Hindi, Marathi), mobile-first and web-enabled agricultural operations, traceability, telemetry, B2B marketplace, and organic certification preparation platform built for Indian agriculture.

The platform serves **two commercial deployment tiers from a single unified codebase**:
1. **Subscription Tier (Shared Multi-Tenant Cloud SaaS)**: Designed for individual farmers and small-to-medium landholders operating on shared cloud infrastructure with strict database-level tenant isolation (`tenant_id` + PostgreSQL Row-Level Security with `FORCE ROW LEVEL SECURITY`) and tenant-prefixed object storage.
2. **Standalone Enterprise Tier (Dedicated Single-Tenant Cloud Deployment)**: Designed for large landowners, plantations, FPOs, and agricultural enterprises provisioned on a dedicated cloud tenant with an isolated PostgreSQL database instance and a dedicated object storage bucket, governed by per-farm or annual licensing and configurable entitlement ceilings.

Phase 0 (**Foundation**) establishes the verified specification baseline, architecture, database schema and RLS isolation rules, identity and RBAC security foundation, append-only hash-chained audit subsystem, 14 provider-neutral integration adapter contracts, voice draft safety contract, offline sync protocol, and independent QA/security verification harness.

---

## 2. Authoritative Specification Baseline

The immutable requirements baseline consists of:
1. **Master Specification v1.0** (`/docs/MASTER_SPECIFICATION.md`, SHA-256: `7fdb4a6ddefe782dfcfa0e7b8e3ef24a54c770f852b76e4c11a965183e43ce64`)
2. **Documentation Governance Standard** (`/docs/DOCUMENTATION_GOVERNANCE.md`, SHA-256: `9de6bc8c321f8e4444a017469a1e4bcfea271550ba0cb0b16c34768adb73fd71`)
3. **Master Specification Analysis & Assessment Report** (`/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md`, SHA-256: `db7ee8a8f519fe657389ea9f02108c080c0eac2dbae8e7f8c7864d827f61e764`)

---

## 3. Phase 0 Scope & Strict Phase Boundaries

### 3.1 In-Scope for Phase 0 (Foundation)
- **Gate 0**: Repository audit, environment inspection, Turn 1 prototype freeze/archival record, algorithm reuse policy, risk register, and work unit tracking.
- **Gate 1**: Phase 0 functional & non-functional requirements baseline, business rule catalog, requirements traceability matrix, deferred Phase 1–5 register, and Agent 8 pre-implementation QA test specifications.
- **Gate 2**: Cloud provider evaluation & India cost modeling (100 / 5,000 / 50,000 SaaS users + Standalone + Dev/Prod/DR), PostgreSQL/PostGIS/RLS empirical feasibility assessment, system & multi-tenant architecture, domain model & data dictionary (15 core entities + 4 Phase 2+ extension schemas), security/threat/audit/DPDP architecture, 14 provider-neutral integration contracts, OpenAPI v0.1 contract, offline sync & voice draft safety architecture, and ADRs `0001`–`0008` in `Proposed` status.
- **Gate 3** *(Authorized only after Owner sign-off on Gate 2)*: Modular backend foundation, PostgreSQL schema migrations, RLS policy installation, UUIDv7/Display ID generator, auth/RBAC/cooldown engine, hash-chained audit service, domain invariants, and 14 contract interfaces with deterministic mocks.
- **Gate 4** *(Authorized only after Gate 3)*: Independent QA test execution, real PostgreSQL RLS non-superuser isolation tests, spatial validation tests, negative security tests, and mutation testing.
- **Gate 5** *(Authorized only after Gate 4)*: Documentation completeness audit, release report, and Phase 0 sign-off package.

### 3.2 Explicitly Out-of-Scope for Phase 0 (Prohibited)
The following items are strictly prohibited during Phase 0:
1. **No Farmer-Facing Product UI**: Do not build or resurrect farmer dashboards, cultivation journals, harvest/lot screens, marketplace catalogs, CCTV walls, or multi-tab demo workbenches.
2. **No Premature Phase 1–5 Business Modules**: B2B marketplace matching, payment checkout, organic certification dossier export, live MQTT sensor pipelines, RTSP CCTV media transcoding, and Phase 2+ roadmap features (Farm Planning, Financial Management, Water Management, Crop Health) are excluded from Phase 0 implementation (Phase 2+ schemas are reserved as extension points only).
3. **No Live Third-Party Credentials or Unapproved Cloud Provisioning**: External integrations exist solely as provider-neutral TypeScript interfaces and deterministic mock adapters in Phase 0.
4. **No Fake Verification Dashboards**: Verification evidence must come from real automated test runners and reproducible CLI reports, never hardcoded "100% Passed" React screens.

---

## 4. Ten-Agent Governance Model & Separation of Duties

To prevent self-certification and architectural drift, Phase 0 operates under a 10-role engineering governance model with strict separation between implementation roles (Agents 2–7) and verification roles (Agents 8–9):

| Agent ID | Role Title | Primary Responsibilities | Prohibited Actions |
| :--- | :--- | :--- | :--- |
| **Agent 1** | Engineering Orchestrator & Release Controller | Gate sequencing, work unit assignment, scope enforcement, owner decision packaging | Cannot bypass Gate stops or mark `Proposed` ADRs as `Approved` without Project Owner sign-off |
| **Agent 2** | Requirements & Domain Architect | Requirements baseline (`REQ-P0-*`), domain model, business rule invariants, state machines, traceability matrix | Cannot mark requirements `Verified` without Agent 8/9 test evidence |
| **Agent 3** | Cloud, Database & Multi-Tenant Architect | Cloud evaluation & cost modeling, PostgreSQL/PostGIS schema, RLS policies, privileged vs. non-superuser DB roles | Cannot substitute JS filtering for SQL `ROW LEVEL SECURITY` |
| **Agent 4** | Identity, Security & Audit Architect | AuthN/AuthZ, JWT rotation & reuse detection, PIN/biometric disablement, PII masking, hash-chained audit & 1h checkpoints, DPDP | Cannot weaken cooldowns or expose unmasked KYC/bank numbers |
| **Agent 5** | Core Backend & API Engineer | Modular backend services, OpenAPI 3.1 contracts, idempotency, structured error catalog, health endpoints | Cannot write production code before Gate 2 Owner approval |
| **Agent 6** | Spatial, Voice & Offline Sync Architect | PostGIS/geodesic validation rules, offline sync delta/conflict protocol, voice draft safety rules (`VOICE-001`..`022`), i18n (`en`/`hi`/`mr`) | Cannot allow voice extraction to write directly to authoritative DB tables |
| **Agent 7** | External Integrations & Contract Engineer | 14 provider-neutral integration adapter contracts (`INT-01`..`INT-14`), retry/circuit-breaker specs, deterministic mock adapters | Cannot claim mock adapters are live provider integrations |
| **Agent 8** | Independent QA & Verification Engineer | Pre-implementation test specifications, unit/integration/RLS/spatial/mutation test execution, defect reporting | **Independent Role**: Must author test specs in Gate 1 before code exists; cannot rubber-stamp unexecuted tests |
| **Agent 9** | Security & Privacy Review Engineer | Threat modeling, negative cross-tenant isolation tests, JWT replay/privilege escalation tests, PII leak & audit tamper checks | **Independent Role**: Must verify security controls adversarially |
| **Agent 10** | Technical Documentation & Release Governance Engineer | Master `/docs/README.md` index, Templates A–H compliance, SHA-256 artifact tracking, zero-contradiction release audits | Cannot index non-existent files or leave broken cross-references |

---

## 5. Mandatory Gate Stop & Change Control Procedure

### 5.1 Gate Progression Protocol
```mermaid
flowchart LR
    G0[Gate 0: Repo Audit & Freeze] --> G1[Gate 1: Requirements & Pre-Code QA Specs]
    G1 --> G2[Gate 2: Architecture, Cloud, DB Feasibility & Proposed ADRs]
    G2 --> STOP((MANDATORY OWNER STOP))
    STOP -->|Explicit Owner Approval| G3[Gate 3: Phase 0 Core Implementation]
    G3 --> G4[Gate 4: Independent QA, RLS, Spatial & Security Verification]
    G4 --> G5[Gate 5: Documentation Audit & Phase 0 Release Sign-Off]
```

### 5.2 Change Control Rules
1. **Specification Immutability**: Any change to a Master Specification invariant (e.g., 5% spatial discrepancy threshold, 15-minute phone change cooldown, 1-hour audit checkpoint window, voice draft mandatory confirmation) requires a formal Change Request logged in `/docs/00-project/RISK_AND_DECISION_LOG.md` and explicit Project Owner approval.
2. **ADR Lifecycle**: All Architecture Decision Records (`ADR-0001` through `ADR-0008`) are created in `Status: Proposed` during Gate 2. Only the Project Owner can transition an ADR to `Accepted`.
3. **Traceability Invariant**: No requirement in `/docs/01-requirements/REQUIREMENTS_TRACEABILITY_AND_DEFERRED_REGISTER.md` may transition to `Implemented` until Gate 3 code exists, or to `Verified` until Gate 4 independent QA and Security test evidence is recorded.
