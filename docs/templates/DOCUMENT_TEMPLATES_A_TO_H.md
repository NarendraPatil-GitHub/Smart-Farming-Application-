# Mandatory Engineering Document Templates (Templates A through H)

- **Document ID**: `DOC-TPL-000`
- **Title**: Mandatory Engineering Document Templates (A–H)
- **Version**: `1.0.0`
- **Status**: `Approved`
- **Owner Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Reviewer Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-01`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-001`, `REQ-P0-GOV-002`
- **Related ADRs**: `None`
- **Source Files / Schemas / Tests**: `/docs/DOCUMENTATION_GOVERNANCE.md`

---

## 1. Universal Document Metadata Header

Every engineering document created or updated under Argon (`KrishiSetu`) Phase 0 and subsequent phases must begin with the following metadata header block:

```markdown
- **Document ID**: `DOC-<DOMAIN>-<NNN>`
- **Title**: <Full Document Title>
- **Version**: `<Major>.<Minor>.<Patch>`
- **Status**: `Draft` | `Under Review` | `Proposed` | `Approved` | `Verified` | `Superseded` | `Archived`
- **Owner Agent**: <Primary Responsible Agent>
- **Reviewer Agent**: <Independent Reviewing Agent>
- **Approval Authority**: Project Owner | Engineering Orchestrator (for non-owner-gated specs)
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-<NN>`
- **Created Date**: `YYYY-MM-DD`
- **Last Updated Date**: `YYYY-MM-DD`
- **Supersedes**: `<Previous Document ID or None>`
- **Related Requirements**: `<Comma-separated REQ-P0-* IDs>`
- **Related ADRs**: `<Comma-separated ADR-* IDs>`
- **Source Files / Schemas / Tests**: `<Linked repository file paths or Pre-Implementation>`
```

---

## 2. Template A — System Architecture Document Template

Required sections for all documents in `/docs/02-architecture/`:

1. **Document Metadata Header**
2. **Purpose & Scope** — Explicit Phase 0 scope boundaries and out-of-scope exclusions.
3. **Architectural Drivers & Constraints** — Master Specification rules, India deployment constraints, low-bandwidth/offline rural usage, and dual-tier deployment (Shared SaaS vs. Standalone Dedicated Tenant).
4. **System Context & Component Architecture** — Textual description paired with Mermaid system context and component/container diagrams.
5. **Runtime & Data Flows** — Request lifecycle, transaction boundaries, tenant context propagation (`app.current_tenant_id`), and offline sync queue interaction.
6. **Multi-Tenancy & Entitlement Enforcement** — Shared SaaS (`tenant_id` + PostgreSQL RLS) vs. Standalone Dedicated Database + Storage Bucket isolation.
7. **Failure Modes, Degraded Operation & Recovery** — Behaviour during network drop, external adapter timeout, or speech/extraction ambiguity.
8. **Security, Audit & Privacy Controls** — Authentication, authorization, PII masking, and hash-chained audit impact.
9. **Verification & Traceability** — Mapping to `REQ-P0-*`, `ADR-*`, and `QA-*` test cases.

---

## 3. Template B — Architecture Decision Record (ADR) Template

Required sections for all ADRs in `/docs/03-adr/`:

1. **ADR Header**:
   - **ADR ID**: `ADR-NNNN`
   - **Title**: Decision title
   - **Status**: `Proposed` | `Accepted` | `Superseded` | `Rejected` *(Note: All Owner-gated ADRs must remain `Proposed` until explicit Project Owner sign-off)*
   - **Owner Agent / Reviewer Agent / Approval Authority**
   - **Date**
   - **Related Requirements & Work Units**
2. **Context & Problem Statement** — Technical, business, and regulatory forces requiring a decision.
3. **Decision Drivers** — Measurable criteria (e.g., tenant isolation, PostGIS accuracy, cost in India, vendor neutrality, offline resilience).
4. **Options Considered** — Minimum 2–4 viable alternatives with objective pros, cons, and empirical feasibility data.
5. **Proposed Decision** — Selected architecture, rationale, and exact configuration parameters.
6. **Consequences & Trade-Offs** — Positive outcomes, accepted constraints, and technical risks.
7. **Verification Criteria** — How Independent QA (Agent 8) and Security (Agent 9) will verify compliance.

---

## 4. Template C — Domain Model Specification Template

Required sections for all documents in `/docs/04-domain/`:

1. **Document Metadata Header**
2. **Domain Overview & Bounded Context** — Core entities, aggregate roots, and boundaries.
3. **Ubiquitous Language & Glossary** — Exact terminology aligned with Indian agriculture (e.g., Kharif, Rabi, Zaid, Gat/Survey Number, Lease/Batai, Produce Lot).
4. **Entity-Relationship Diagram (Mermaid `erDiagram`)** — Cardinalities, primary keys (`UUIDv7`), and foreign keys.
5. **Entity & Attribute Data Dictionary** — Table name, column name, PostgreSQL type, nullability, default, constraints, PII classification, and business meaning.
6. **State Machines & Lifecycle Rules** — Permitted state transitions (Mermaid `stateDiagram-v2`), preconditions, and rejection rules.
7. **Domain Invariants & Validation Formulas** — Exact mathematical and temporal invariants (e.g., spatial containment, area tolerances, ownership share summation, active assignment dates).
8. **Audit, Soft-Delete & Retention Rules** — Archival vs. deletion policies, active reference checks, and historical immutability.

---

## 5. Template D — Database Table & RLS Specification Template

Required sections for all documents in `/docs/05-database/`:

1. **Document Metadata Header**
2. **Engine, Extension & Role Requirements** — PostgreSQL version, PostGIS requirements, privileged migration role vs. non-superuser runtime role (`NOBYPASSRLS`).
3. **Schema & Table Specifications** — DDL contract, primary keys (`UUIDv7`), foreign keys (`ON DELETE RESTRICT`), check constraints, and temporal validity columns.
4. **Spatial & GiST / B-Tree Indexing Strategy** — Exact index definitions, SRID (`EPSG:4326`), and UTM zone projection rules (`EPSG:32643`–`32646`).
5. **Row-Level Security (RLS) Policy Catalog** — Per-table `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and `USING` / `WITH CHECK` policy expressions bound to `current_setting('app.current_tenant_id', true)`.
6. **Transaction & Tenant Context Binding Protocol** — Mandatory connection pool acquisition, `SET LOCAL`, and reset lifecycle.
7. **Migration, Rollback & Backup Strategy** — Forward-only versioned migrations, verification queries, and point-in-time recovery (PITR) posture.

---

## 6. Template E — API Contract Specification Template

Required sections for all documents in `/docs/08-api/`:

1. **Document Metadata Header**
2. **Endpoint Summary** — HTTP method, versioned URI (`/api/v1/...`), summary, and Work Unit mapping.
3. **Authentication, Authorization & Tenant Scope** — Bearer JWT requirements, required roles (`LAND_OWNER`, `FARM_MANAGER`, `WORKER`, `VIEWER`, `PLATFORM_ADMIN`), and tenant context source.
4. **Request Contract** — Headers (`Idempotency-Key`, `Accept-Language`, `X-Correlation-ID`), path/query parameters, and JSON Schema body definition.
5. **Response Contract** — Success status codes (`200`, `201`, `202`), standard envelope schema, pagination metadata, and masked PII field rules.
6. **Deterministic Error Catalogue** — HTTP status (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`), machine-readable `error_code`, and localized message keys (`en`, `hi`, `mr`).
7. **Idempotency, Rate Limiting & Audit Side Effects** — Duplicate request behaviour, rate-limit bucket, and emitted hash-chained audit event type.

---

## 7. Template F — Integration Adapter Contract Template

Required sections for all 14 integration contracts in `/docs/07-integrations/`:

1. **Adapter Metadata** — Adapter ID (`INT-01`..`INT-14`), Domain Name, Phase 0 Implementation Mode (`Contract + Deterministic Mock Only`), and Live Integration Status (`NOT CONNECTED`).
2. **Provider-Neutral TypeScript / Port Interface** — Exact method signatures, request DTOs, response DTOs, and domain error enums.
3. **Candidate India / Global Providers** — Evaluated commercial providers (e.g., MSG91, Razorpay, AWS S3, Google/Azure/Sarvam STT) with zero vendor lock-in in core domain code.
4. **Configuration & Secret Variables** — Required `.env` keys, key rotation behavior, and fail-fast startup validation.
5. **Timeout, Retry, Circuit Breaker & Fallback Policy** — Exact timeout (ms), exponential backoff rules, dead-letter handling, and offline/manual fallback behavior.
6. **Deterministic Mock Adapter Specification** — Canned test vectors, latency simulation hooks, and error injection triggers for Phase 0 contract testing.
7. **Security, Webhook Signature & PII Rules** — HMAC/signature verification requirements and log redaction rules.

---

## 8. Template G — Test Specification & Evidence Report Template

Required sections for all documents in `/docs/12-testing/`:

1. **Document Metadata Header**
2. **Test Scope & Independence Attestation** — Authored by Agent 8 (Independent QA) and/or Agent 9 (Security) independently of implementation authors.
3. **Test Environment & Preconditions** — Database engine, role configuration (`NOBYPASSRLS`), seeded tenant fixtures (`Tenant A`, `Tenant B`), and clock/UUID determinism controls.
4. **Test Case Matrix**:
   - `Test ID` (`QA-<DOMAIN>-<NNN>` or `SEC-<DOMAIN>-<NNN>`)
   - `Requirement ID` (`REQ-P0-*`)
   - `Category` (`Unit` | `DB-RLS` | `Spatial` | `Auth/Security` | `Audit` | `Adapter-Contract` | `Voice-Safety` | `Mutation`)
   - `Input / Stimulus`
   - `Expected Deterministic Output / Side Effect`
   - `Execution Status` (`Pre-Implementation Specified` | `Passed` | `Failed` | `Blocked`)
5. **Negative & Boundary Cases** — Explicit cross-tenant violation attempts, invalid geometry, expired assignments, and prompt-injection payloads.
6. **Execution Evidence & Checksums** *(Populated only after real test execution in Gate 4/5)* — Command output, timestamp, exit code, and log artifact path.

---

## 9. Template H — Phase / Gate Release Report Template

Required sections for all gate and release reports in `/docs/13-release/` and `/docs/16-phase-tracking/`:

1. **Document Metadata Header**
2. **Gate / Phase Identification & Scope** — Gate number, authorized Work Units, and governance constraints.
3. **Deliverables & Artifact Inventory** — Exact file paths, document statuses, and SHA-256 checksums.
4. **Requirements & Traceability Summary** — Count of requirements specified, implemented, verified, and deferred.
5. **Quality & Security Verification Evidence** — Summary of independent QA and security checks (or pre-implementation readiness for Gates 0–2).
6. **Open Risks, Known Limitations & Environment Constraints** — Honest disclosure of sandbox constraints, unapproved ADRs, and mock-only external integrations.
7. **Project Owner Decision Checklist & Sign-Off Block** — Explicit decisions required from the Project Owner before advancing to the next gate.
