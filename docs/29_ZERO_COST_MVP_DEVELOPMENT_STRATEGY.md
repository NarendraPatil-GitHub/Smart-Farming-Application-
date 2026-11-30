# KrishiSetu (`Argon`) Smart Farm Platform — Zero-Cost MVP Development Strategy & Gate 2 Reassessment

- **Document ID**: `DOC-GOV-029` (`/docs/29_ZERO_COST_MVP_DEVELOPMENT_STRATEGY.md`)
- **Work Unit**: `WU-P0-28` / `WU-P0-29` — Zero-Cost MVP Development Strategy & Gate 2 Reassessment
- **Version**: `1.1.0` *(Gate 2 Approved & Gate 3 `WU-P0-29` Authorized Revision — Supersedes `v1.0.0`)*
- **Status**: `Approved by Project Owner (2026-11-30 — CP-GOV-001 Approved; Gate 3 & WU-P0-29 Authorized)`
- **Prepared By**: Agent 1 (Engineering Orchestrator), Agent 3 (Cloud & Database Architect) & Agent 10 (Release Governance Engineer)
- **Reviewed By**: Agent 8 (Independent QA) & Agent 9 (Security & Privacy Review Engineer)
- **Approval Authority**: Project Owner (`Approved 2026-11-30`)
- **Verified GitHub Baseline Commit**: `62dbe8825f82633f5587282f97e76f23d46d4900` (`2026-11-30T18:20:16Z`)
- **Governance Scope**: Approved zero-cost Phase 0 Gate 3 & Gate 4 development strategy (`$0.00/mo` cloud spend).

---

## Executive Recommendation

### 1. Core Finding: Zero-Upfront-Cost MVP Development Is 100% Compatible with KrishiSetu's Architecture
KrishiSetu's Phase 0 architecture was designed from Day 1 around **standard open-source technologies** (PostgreSQL 16, PostGIS 3.4, Node.js/TypeScript modular monolith, standard S3 REST APIs, and 14 provider-neutral hexagonal integration ports).

Consequently, **100% of Phase 0 Foundation Engineering (Gate 3) and Automated Verification (Gate 4)—and subsequent MVP feature development—can be built, tested, and proven at `$0.00 / month` upfront infrastructure expenditure** using:
1. **Docker Compose** running genuine **PostgreSQL 16 + native PostGIS 3.4 (`postgis/postgis:16-3.4-alpine`)** and **local S3-compatible object storage with WORM Object Lock (`MinIO`)** on developer workstations and in GitHub Actions CI.
2. **In-process PostgreSQL 16 WASM (`@electric-sql/pglite`) + TypeScript WGS84 Spheroidal Geodesic Engine** for instant local execution inside sandboxed environments (such as AI Studio container workspaces where no background Docker daemon is present).
3. **Deterministic Zero-Cost Mock Adapters** behind all 14 external integration contracts (`INT-01` through `INT-14`), eliminating paid SMS DLT gateways, paid Speech/LLM APIs, paid payment gateways, and paid cloud KMS/Storage bills during development.

### 2. Strategic Recommendation for Gate 2
1. **Defer Commercial Cloud Provider & Paid Topology Selection (`OD-01` / `DEC-001` / `ADR-0001`)**: Transition `OD-01` (AWS India vs. GCP India and `$80.83/mo` vs. `$257.91/mo` hosting spend) to **`DEFERRED UNTIL PILOT DEPLOYMENT READINESS`**, governed by strict cloud-portability guardrails during MVP development.
2. **Split Residual Risk Review (`OD-10`) into Design Acknowledgment (`OD-10A`) and Evidence-Based Runtime Acceptance (`OD-10B`)**: Eliminate any request for blanket risk acceptance at Gate 2. At Gate 2, the Project Owner only authorizes the *architectural design trade-off* (`OD-10A`), while final acceptance of security, RLS, PostGIS, and audit residual risks (`OD-10B`) is strictly deferred until **Gate 4 runtime test evidence (`95` deterministic tests + `15` mutation tests)** is produced.
3. **Approve the Remaining Cloud-Agnostic Architecture, Security, Spatial, DPDP & QA Decisions (`OD-02`..`OD-09`, `OD-10A`, `OD-11`, `OD-12`)**: Once approved by the Project Owner, Gate 2 can formally close and Gate 3 zero-cost foundation engineering can begin immediately with **`$0.00` cloud spend**.

---

## 1. Zero-Upfront-Cost MVP Development Architecture

### 1.1 Architectural Preservation Guarantee (No Downgrade or Database Substitution)
To protect long-term enterprise quality and prevent technical debt:
- **No Firebase / No Document DB Substitution**: We strictly preserve the approved **PostgreSQL 16 + PostGIS 3.4** relational and spatial database architecture. Document databases, SQLite, or Firebase are prohibited.
- **No Weakening of RLS, RBAC, Audit, or Spatial Rules**: Every table retains `tenant_id UUID NOT NULL`, composite `(tenant_id, id)` foreign keys, `ENABLE / FORCE ROW LEVEL SECURITY`, `argon_app_user` (`NOBYPASSRLS`) role separation, `app_bind_tenant_context()` single-bind transaction latch, RFC 8785 JCS SHA-256 hash chaining, and WGS84 spheroidal geodesic spatial invariants (`BR-P0-01`..`BR-P0-18`).

### 1.2 Component-by-Component Zero-Cost Development Stack

| Architectural Layer | Production Cloud Target (Deferred to Pilot) | Zero-Cost MVP Development & CI Equivalent (`$0.00/mo`) | Parity & Portability Guarantee |
| :--- | :--- | :--- | :--- |
| **Container Orchestration** | AWS ECS Fargate / GCP Cloud Run | **Docker Compose** (`docker-compose.dev.yml` & `docker-compose.ci.yml`) | Identical multi-stage OCI `Dockerfile` images run locally, in CI, and later in cloud PaaS. |
| **Primary Relational & Spatial Database** | AWS RDS / GCP Cloud SQL for PostgreSQL 16 + PostGIS 3.4 | **Official `postgis/postgis:16-3.4-alpine` Container** (Levels A, B, D) + **`@electric-sql/pglite@0.6.1`** (Level A in-process WASM fallback) | 100% identical PostgreSQL 16 SQL dialect, `NOBYPASSRLS` roles, `FORCE ROW LEVEL SECURITY`, triggers, and native PostGIS 3.4 `GEOGRAPHY(Polygon, 4326)` functions. |
| **Backend Application Framework** | Modular Monolith Container | **NestJS (Node.js 22 LTS + TypeScript 5.x Strict Mode)** Modular Monolith | Clean hexagonal domain modules (`IdentityTenancy`, `LandFarmPlotGIS`, `CropActivityLot`, `AuditSync`, `VoicePrivacy`, `IntegrationPorts`) with Swagger/OpenAPI 3.1 auto-generation. |
| **Frontend / Client Architecture** | Flutter Mobile + Responsive Web PWA | **Responsive Web / Flutter Client Architecture** *(Deferred in Phase 0 Gate 3; Headless Offline Outbox Client SDK & Sync Harness in Phase 0)* | In Phase 0 Gate 3, farmer UI remains frozen per governance; offline sync is proven via deterministic TypeScript client outbox state-machine harnesses. |
| **Object Storage & Presigned URLs (`INT-09`)** | AWS S3 / GCP Cloud Storage | **Containerized MinIO (`quay.io/minio/minio`)** exposing standard S3 V4 REST API | Uses official `@aws-sdk/client-s3` configured with `endpoint: http://localhost:9000` and `forcePathStyle: true`. Switching to AWS S3 or GCS S3-interoperability requires changing 3 environment variables. |
| **External WORM Audit Witness (`INT-11`)** | Cross-Account AWS S3 Object Lock / GCP Bucket Lock | **Dedicated MinIO WORM Bucket (`krishisetu-audit-worm`)** configured with `mc retention set --default COMPLIANCE 2555d` and separate write-only credentials | Primary app/DB credentials have zero delete or overwrite permission on the WORM witness bucket, faithfully testing `ERR_EXTERNAL_ANCHOR_MISMATCH`. |
| **Envelope Encryption & Crypto-Shredding (`KMS`)** | AWS KMS / GCP Cloud KMS | **`LocalVaultKmsAdapter`** implementing `KeyManagementPort` (AES-256-GCM Master KEK in memory/env wrapping per-user DEKs in `user_pii_vault`) | Identical envelope encryption and per-user DEK destruction (`crypto-shredding`) workflow at `$0.00` KMS cost. |
| **Authentication & SMS OTP (`INT-01`)** | Commercial DLT SMS Gateway (`₹0.18/SMS`) | **`LocalDeterministicOtpAdapter`** + `otp_challenges` (`HMAC-SHA256`) + Local Outbox Inspection Sink (strictly gated by `NODE_ENV !== 'production'`) | Exercises real CSPRNG generation, `HMAC-SHA256` hashing, `otp_challenge_id` binding, 60s resend cooldown, 5-attempt 30m lockout, and 15m phone-change cooldown at `$0.00` SMS cost. |
| **Voice STT (`INT-12`), TTS (`INT-13`) & NLU (`INT-14`)** | Cloud Speech V2 / Sarvam AI / Gemini Flash | **`DeterministicVoiceFixtureAdapter`** replaying tagged English (`en-IN`), Hindi (`hi-IN`), and Marathi (`mr-IN`) audio/transcript fixtures (including `<0.60` low-confidence and prompt-injection payloads) | Exercises all 22 voice safety rules (`VOICE-001`..`022`), quarantine state machine, and `<0.60` confidence blocks without paid AI API calls. |
| **Payments (`INT-04`), Weather (`INT-03`), Registry (`INT-05`), Organic (`INT-06`), IoT (`INT-07`), CCTV (`INT-08`), GIS (`INT-10`)** | Razorpay, IMD, Mahabhulekh, APEDA, MQTT, MediaMTX | **Deterministic Contract-Verified Mock Adapters** (`MockPaymentWebhookSimulator`, `MockGovtRegistryAdapter`, `MockOrganicCertAdapter`, etc.) | Tests raw-buffer HMAC-SHA256 webhook verification, $\pm 300\text{s}$ replay protection, out-of-order state rank rejection, `'GOVT_SOURCE_RECORD_MATCHED'` non-title disclaimers, and `'CERTIFIED_ORGANIC'` certificate enforcement at `$0.00`. |
| **Version Control & CI Pipeline** | GitHub + Cloud Deploy Runners | **GitHub Repository + GitHub Actions Free Tier** (running `postgis/postgis:16-3.4-alpine` service container on push/PR) | Executes all 4 Verification Levels (Levels A, B, C, D), 95 deterministic tests, and 15 mutation tests in CI at `$0.00`. |

### 1.3 Handling Two Execution Environments: AI Studio Sandbox vs. Docker Workstation / GitHub Actions CI
Because development occurs across both the **AI Studio Build container (`/app/applet`)** (which runs inside a gVisor sandbox without a background Docker daemon) and **GitHub / Developer Docker environments**:
- **Inside AI Studio Workspace (`/app/applet`)**:
  - **Level A (PostgreSQL 16 SQL, Roles, Triggers, Composite FKs & `FORCE ROW LEVEL SECURITY`)** runs directly in-process via `@electric-sql/pglite@0.6.1` (`0` external daemon needed).
  - **Level C (WGS84 Spheroidal Geodesic Area, DE-9IM 2D Interior Intersection, Sliver Auto-Clipping)** runs directly in-process via the deterministic TypeScript geodesic & topology engine.
  - All NestJS domain modules, RBAC/temporal authority guards, OTP `HMAC-SHA256` challenge-bound lockouts, serialized audit hash chains, in-memory WORM witness port, DPDP crypto-shredding, offline sync outbox conflict quarantine, and 14 mock adapters run 100% locally in Node.js.
- **In Local Docker Compose & GitHub Actions CI (`docker-compose.ci.yml` / `.github/workflows/ci-verify.yml`)**:
  - **Level B (Native PostGIS 3.4 Spatial Queries)** and **Level D (Production PostGIS DDL Migrations)** execute against the real `postgis/postgis:16-3.4-alpine` container alongside **MinIO** S3/WORM storage.
  - This dual capability guarantees that **no test is ever faked** and **Levels B and D are verified against genuine compiled PostGIS 3.4** without spending a single rupee on cloud hosting.

---

## 2. Cloud Provider Decision Reassessment (`OD-01` / `DEC-001` / `ADR-0001`)

### 2.1 Why `OD-01` Can Be Safely Deferred Until Pilot Deployment Readiness
In `WU-P0-27`, `OD-01` asked the Project Owner to choose between **GCP India (`asia-south1`)** and **AWS India (`ap-south-1`)** and approve an initial monthly hosting budget (`$80.83/mo` Scenario 1A or `$257.91/mo` Scenario 1B).

Under the Project Owner's **Zero-Upfront-Cost MVP Constraint**:
1. **Does deferring AWS vs. GCP invalidate any Phase 0 domain, database, RLS, spatial, security, DPDP, or audit requirement?**
   - **No.** Neither AWS nor GCP proprietary database engines (e.g., DynamoDB, Spanner, Firestore) are used. Both clouds run standard **PostgreSQL 16 + PostGIS 3.4**. Both support **S3-compatible Object Storage with WORM Object Lock**. Both run **standard Linux OCI containers**.
2. **Proposed Reclassification of `OD-01`**:
   - Change `OD-01` (`DEC-001` / `ADR-0001`) status from *"Gate 2 Blocker"* to **`DEFERRED UNTIL PILOT DEPLOYMENT READINESS (Pre-Pilot Cloud Provisioning Gate)`**.
   - Approve **Zero-Cost Docker Compose + PostgreSQL 16 / PostGIS 3.4 + MinIO + 14 Deterministic Mock Adapters** as the official **Phase 0 & MVP Development Runtime Baseline**.

### 2.2 Mandatory Cloud Portability Guardrails During Zero-Cost MVP Development
To ensure that deferring `OD-01` does not accidentally lock the codebase into local-only assumptions or a single cloud vendor, Gate 3 code must obey 6 non-negotiable portability rules:
1. **`PORT-01` (Zero Cloud-Vendor SDKs in Domain or Application Core)**: Core modules (`src/domain/**`, `src/modules/**`) may never import `@aws-sdk/*` or `@google-cloud/*`. All external infrastructure interactions must pass through the 14 TypeScript hexagonal port interfaces (`src/ports/**`).
2. **`PORT-02` (Standard PostgreSQL 16 + PostGIS 3.4 DDL Only)**: Database migrations (`migrations/*.sql`) must use pure standard PostgreSQL 16 and PostGIS 3.4 syntax—no AWS RDS-specific extensions (e.g., `aws_s3`, `aws_commons`) or GCP Cloud SQL-specific flags.
3. **`PORT-03` (S3 V4 API Compatibility for Object Storage & WORM Anchoring)**: Media storage (`INT-09`) and external WORM audit witness anchoring (`INT-11`) must code against standard S3 V4 REST semantics (`PutObject`, `GetObject`, `ObjectLockMode: 'COMPLIANCE'`), which work identically on local **MinIO**, **AWS S3**, and **GCP Cloud Storage (via S3 Interoperability)**.
4. **`PORT-04` (Pluggable KMS Envelope Encryption Port)**: Per-user DPDP PII encryption (`AES-256-GCM`) must call `KeyManagementPort.wrapDataKey()` / `unwrapDataKey()`, backed by `LocalVaultKmsAdapter` in zero-cost dev/CI and swappable via configuration to `AwsKmsAdapter` or `GcpCloudKmsAdapter` at pilot deployment.
5. **`PORT-05` (12-Factor Environment Configuration)**: All connection strings, storage endpoints, and adapter selections (`ADAPTER_MODE=local_mock | cloud_live`) must be injected via validated environment variables (`.env.example`), with startup fail-fast validation preventing `local_mock` adapters from running when `NODE_ENV=production`.
6. **`PORT-06` (Standard OCI Container Packaging)**: The backend and migration runner must build as standard multi-stage Docker images compatible with Docker Compose, AWS ECS Fargate, GCP Cloud Run, and Kubernetes.

### 2.3 Future Trigger & Criteria for Selecting a Cloud Provider (`Pre-Pilot Cloud Gate`)
The Project Owner will only need to reactivate `OD-01` when **all three triggers** are met:
1. Phase 0 Gate 3 (Foundation Implementation) and Gate 4 (110-Test Verification) have passed 100% in the zero-cost environment.
2. Core MVP workflows are verified end-to-end and the Project Owner is ready to onboard external field-trial farmers requiring public internet access (`https://...`) and real DLT SMS delivery.
3. At that time, the selection between **GCP India (`asia-south1`)** and **AWS India (`ap-south-1`)** will be made based on:
   - Active startup credits available (e.g., Google for Startups Cloud Program vs. AWS Activate credits, which can keep even the live 100-farmer field trial at `$0` out-of-pocket cash spend).
   - Whether live Marathi voice (`GCP Chirp 2`) or hardware MQTT sensors (`AWS IoT Core`) are in the first pilot cohort.

---

## 3. Gate 2 Reassessment & Proposed Governance Adjustment (`CP-GOV-001`)

### 3.1 Review of Existing Gate 2 Exit Criteria
In `/docs/00-project/PROJECT_CHARTER_AND_GOVERNANCE.md` (`DOC-PRJ-001`) and `DOC-TRK-001`, Gate 2 (*Architecture Baseline, Cloud Evaluation & Database Strategy*) requires:
1. Reconciled System & Modular Monolith Architecture (`DOC-ARC-002` — **Completed**).
2. Reproducible Cloud Provider Comparison & 25-Line-Item Cost Model (`DOC-ARC-003 v1.1.0` — **Completed**).
3. Database, PostGIS 4-Level Verification Strategy & RLS Threat Model (`DOC-DB-001 v1.1.0` — **Completed**).
4. Security Threat Model, OTP Abuse Controls, 15-Capability RBAC, Serialized Audit + External WORM Anchor & DPDP Privacy (`DOC-SEC-001 v1.1.0` — **Completed**).
5. Domain Model & Data Dictionary (`DOC-DOM-001 v1.1.0` — **Completed**).
6. 14 Provider-Neutral External Integration Contracts (`DOC-INT-001 v1.1.0` — **Completed**).
7. REST API Standards & OpenAPI 3.1 v0.1 Specification (`DOC-API-001 v1.1.0` — **Completed**).
8. Offline Sync, Voice Quarantine (`VOICE-001`..`022`) & Infrastructure Baseline (`DOC-ARC-004`, `DOC-INF-001` — **Completed**).
9. Project Owner decision on `ADR-0001`..`0008`, `DEC-001`..`009`, and `CP-P0-001`..`004` (**Pending Owner Action**).

### 3.2 Precise Governance Modification Proposal (`CP-GOV-001`)
We do **not** bypass, weaken, or silently alter Gate 2 criteria. Instead, we submit explicit Governance Change Proposal **`CP-GOV-001`** for Project Owner approval:

| Field | Specification of `CP-GOV-001` |
| :--- | :--- |
| **Proposal ID** | **`CP-GOV-001`**: Decouple Commercial Cloud Provider Selection (`OD-01`) from Gate 2 Exit and Establish Zero-Cost Local/CI Runtime for Gates 3 & 4 |
| **Target Gate Criteria** | Gate 2 Exit Criterion on `ADR-0001` / `DEC-001` (`OD-01`) and Gate 4 Execution Environment (`DOC-PRJ-001`, `DOC-TRK-001`) |
| **Proposed Change** | 1. **At Gate 2**: Accept the Cloud Provider Evaluation & Cost Model (`DOC-ARC-003 v1.1.0`) as a **completed comparative reference baseline**, mark commercial cloud selection (`AWS India` vs. `GCP India`) and paid hosting topology (`Scenario 1A/1B`) as **`DEFERRED TO PRE-PILOT DEPLOYMENT GATE`**, and approve the **Zero-Cost Docker Compose (`PostgreSQL 16 + PostGIS 3.4 + MinIO WORM`) + In-Process (`PGLite` + Karney Geodesic) + 14 Deterministic Mocks** stack as the authorized environment for Gate 3 & Gate 4.<br>2. **At Gate 4**: Execute all 4 Verification Levels (Levels A, B, C, D), all 82 deterministic test rows (`95` test IDs), and all `15` mutation tests against the zero-cost Docker Compose (`postgis/postgis:16-3.4-alpine` + `MinIO`) and GitHub Actions CI stack.<br>3. **Pre-Pilot Cloud Provisioning Gate (Post-Gate 5 / Pre-Field Trial)**: Require Project Owner approval of `OD-01` before any paid cloud account, live Terraform apply, or live third-party vendor credential is provisioned. |
| **Justification** | Aligns engineering execution with the Project Owner's zero-upfront-cost constraint while preserving 100% of architectural, relational, spatial, RLS, audit, and QA rigor. |
| **Risks & Mitigations** | • *Risk*: Cloud-specific network/IAM nuances (e.g., AWS ALB health checks or Cloud Run cold starts) are not tested until the Pre-Pilot Cloud Gate.<br>• *Mitigation*: Enforce Portability Guardrails `PORT-01`..`PORT-06` and standard Docker healthcheck endpoints (`/api/v1/health/live`, `/api/v1/health/ready`) during Gate 3. |
| **Required Approval** | Explicit Project Owner approval of **`CP-GOV-001`** (included in Revised Decision Pack `/docs/28_PROJECT_OWNER_DECISION_PACK.md v1.1.0`). |

---

## 4. Reassessed Decision Taxonomy & Reassessment of `OD-10` (Residual Risks)

### 4.1 Reassessment of `OD-10`: Why Blanket Residual-Risk Acceptance Before Runtime Testing Is Eliminated
In `WU-P0-27`, `OD-10` asked the Project Owner to *"Approve & Accept Disclosed Residual Risks (`RSK-001`..`RSK-013`) Subject to Gate 4 Verification"*.
Upon reassessment under strict evidence-based governance:
- **A Project Owner must never be asked to grant blanket acceptance of security, data-isolation, or spatial integrity risks before the code is written and before automated runtime tests prove the mitigations actually work.**
- Therefore, `OD-10` is split into two distinct stages:
  1. **`OD-10A` (Gate 2 Design-Boundary Acknowledgment — Pre-Implementation)**: The Project Owner authorizes building the *proposed mitigation designs* (e.g., building the 10-layer PostgreSQL RLS + single-bind transaction latch for `SAAS_SHARED`, building the 1-hour external WORM audit witness export, and running Level B/D PostGIS in Docker/CI)—**explicitly without accepting operational or security residual risk until Gate 4 test evidence is delivered**.
  2. **`OD-10B` (Gate 4 / Gate 5 Evidence-Based Residual Risk Sign-Off — Post-Verification)**: Deferred to Gate 4/5. Only after all 95 deterministic tests and 15/15 mutation tests pass—with empirical proof of non-superuser RLS isolation, PostGIS 3.4 spatial rejection, WORM tamper detection, and DPDP crypto-shredding—will the Project Owner review the empirical evidence package and decide on residual risk acceptance.

### 4.2 Five-Category Classification of All Gate 2 Decisions

| Category | Decision IDs | Governance Handling at Gate 2 |
| :--- | :--- | :--- |
| **Category 1: Mandatory Architecture, Security & Scope Decisions Required Before Gate 3 Foundation Engineering** | **`OD-02`**, **`OD-03`**, **`OD-04`**, **`OD-05`**, **`OD-06`**, **`OD-07`**, **`OD-08`**, **`OD-09`**, **`OD-11`**, **`OD-12`**, **`CP-GOV-001`** | **Requires Project Owner Approval Now** to close Gate 2 and authorize Gate 3 zero-cost implementation. All 11 items have clear, zero-cost recommended defaults. |
| **Category 2: Engineering Implementation Decisions Delegated to Architecture & Engineering Agents** | `UUIDv7` binary layout (`ADR-0004`), RFC 8785 JCS byte canonicalization (`ADR-0006`), RFC 9457 error JSON format (`DOC-API-001`), raw-buffer webhook HMAC mechanics (`BR-P0-17`), NestJS module structure, and individual test case scripts (`DOC-TST-001`) | **Delegated to Engineering & Independent QA Agents** within approved specifications. No Project Owner micro-approvals required. |
| **Category 3: Commercial Cloud & Paid Vendor Decisions Deferred Until Pilot Readiness** | **`OD-01`** (`DEC-001` / `ADR-0001`: AWS India vs. GCP India, Scenario 1A `$80.83/mo` vs. Scenario 1B `$257.91/mo` hosting spend, live DLT SMS/Voice/Payment vendor contracts) | **Proposed for `DEFERRED` Status at Gate 2** under `CP-GOV-001`. |
| **Category 4: Design Trade-Off Acknowledgment Required at Gate 2 (Without Waiving Runtime Proof)** | **`OD-10A`** (`SAAS_SHARED` shared-database RLS vs. `STANDALONE_DEDICATED` isolated-database design boundary, and 1-hour WORM checkpoint window design) | **Requires Project Owner Design Authorization at Gate 2** so schema and audit tables can be built. |
| **Category 5: Runtime-Evidence-Dependent Decisions & Final Risk Acceptance (Deferred to Gate 4 / Gate 5)** | **`OD-10B`** (Empirical verification of `RSK-001` PostGIS Level B/D, `RSK-002` RLS isolation, `RSK-004` WORM witness tamper detection, `RSK-005`..`011` security/mutation kill score `15/15`) | **Deferred to Gate 4 / Gate 5**; cannot be approved until runtime test execution evidence exists. |

---

## 5. Proposed Zero-Cost MVP Foundation Engineering Work Plan (Gate 3 & Gate 4)

Once the Project Owner approves Gate 2 exit under this Zero-Cost Strategy, Gate 3 and Gate 4 will execute sequentially across **12 controlled Work Units (`WU-P0-29` through `WU-P0-40`)**:

### 5.1 Proposed Work Unit Breakdown, Dependencies & Exit Evidence

| Work Unit | Title & Scope | Dependencies | Zero-Cost Tooling Used | Mandatory Exit Criteria & Test Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **`WU-P0-29`** | **Repository Structure, NestJS Modular Monolith Skeleton & Docker Compose Dev/CI Stack** | Gate 2 Owner Sign-Off | Node.js 22, TypeScript 5, NestJS, `docker-compose.dev.yml` (`postgis/postgis:16-3.4-alpine`, `minio/minio`), `.env.example`, GitHub Actions workflow | Clean build (`tsc --noEmit`), startup env validation (`PORT-05`), Docker Compose healthcheck definitions, and frozen `/src/App.tsx` governance status preserved. |
| **`WU-P0-30`** | **Independent QA Test Harness, SHA-256 Test Manifest Lock & Dual-Engine DB Runner (Agent 8 & Agent 9 Exclusive)** | `WU-P0-29` | Vitest / Jest, `@electric-sql/pglite` (Level A in-process), `pg` driver for Docker PostGIS 3.4 (Levels B & D), SHA-256 manifest verifier | `/tests/qa/**`, `/tests/security/**`, and `/tests/mutation/**` locked under Agent 8/9 SHA-256 manifest (`QA-GOV-001`..`002`); automated dual-engine test runner operational. |
| **`WU-P0-31`** | **PostgreSQL 16 + PostGIS 3.4 Schema Migrations, Role Separation (`argon_app_user` / `argon_migrator`) & Composite Tenant FKs** | `WU-P0-30`, `OD-02`, `OD-07` | Standard SQL migrations (`migrations/0001_foundation_schema.sql`), `NOBYPASSRLS` role setup | All 23 foundation tables + 4 Section 20 extension hook tables created; composite `(tenant_id, id)` FKs enforced (`DB-FK-001`..`005`); `phone_e164` conditional nullability (`CP-P0-002`) verified. |
| **`WU-P0-32`** | **Multi-Tenant Row-Level Security (`FORCE ROW LEVEL SECURITY`), Single-Bind Transaction Latch & Entitlement Engine** | `WU-P0-31`, `OD-02` | PostgreSQL `RESTRICTIVE` RLS policies, `app_bind_tenant_context()` PL/pgSQL latch, NestJS `TenancyTransactionInterceptor` | Passes **`QA-TEN-001`..`005`**, **`QA-RLS-001`..`006`**, and kills mutants **`MUT-P0-001`..`003`** (proving zero cross-tenant leakage and mid-transaction switch blocking). |
| **`WU-P0-33`** | **UUIDv7 Generator, Immutable Public Display IDs (`UNK` Fallback) & Multilingual Alias Engine** | `WU-P0-31`, `OD-04` | RFC 9562 `UUIDv7` generator with 12-bit monotonic counter, DB immutability trigger (`ERR_IMMUTABLE_DISPLAY_ID`) | Passes **`QA-ID-001`..`005`** and kills mutant **`MUT-P0-004`** (10,000-ID monotonic uniqueness, `UNK` hierarchy fallback, UTF-8 `en`/`hi`/`mr` alias mutation without ID change). |
| **`WU-P0-34`** | **Authentication (`HMAC-SHA256` Mock OTP), Challenge-Bound 30m Lockout, 15m Phone Cooldown, Token Family Rotation & Canonical 15-Capability RBAC** | `WU-P0-32`, `OD-05` | `LocalDeterministicOtpAdapter`, `otp_challenges` table, JWT/Refresh family tracker, `CanonicalRbacGuard` + Temporal `FarmManagementAssignment` evaluator | Passes **`QA-AUTH-001`..`010`**, **`QA-RBAC-001`..`008`**, and kills mutants **`MUT-P0-005`..`007`** (proving challenge-bound DoS resistance, 30m/15m cooldowns, token-reuse family revocation, and `PLATFORM_ADMIN` domain block). |
| **`WU-P0-35`** | **Serialized Hash-Chained Audit Log (`audit_tenant_heads FOR UPDATE`), 1-Hour Checkpoints & Local WORM Witness Anchor** | `WU-P0-32`, `OD-06` | RFC 8785 JCS canonicalizer, `audit_events` immutability triggers, `AuditWitnessAnchorPort` + MinIO WORM / in-memory immutable witness adapter | Passes **`QA-AUD-001`..`007`** and kills mutants **`MUT-P0-008`..`009`** (50-parallel-writer sequence serialization and detection of simulated DBA table rewrite via `ERR_EXTERNAL_ANCHOR_MISMATCH`). |
| **`WU-P0-36`** | **WGS84 Spheroidal Geodesic Spatial Engine (Levels B & C), 2D Interior Intersection Sibling Rules, Area Discrepancy (`<=5%`, `5–20%`, `>20%` Override) & Land Tenure Semantics** | `WU-P0-32`, `WU-P0-34`, `OD-03` | PostGIS `ST_Area(geom::geography, true)` (Level B) + Karney WGS84 Spheroidal Geodesic & DE-9IM engine (Level C) | Passes **`QA-GEO-001`..`012`**, **`QA-OWN-001`..`004`**, **`QA-SEM-001`**, and kills mutants **`MUT-P0-010`..`012`** (cross-UTM-seam accuracy, duplicate/nested/overlap rejection, $10\text{ m}^2$ sliver auto-clip, `LAND_OWNER`-only `>20%` override). |
| **`WU-P0-37`** | **Crop Cycle Intercrop Allocation, Activity Record, Harvest Record, Produce Lot Lineage, Financial Precision (`HALF_EVEN`) & Accredited Organic Certificate Rules** | `WU-P0-36`, `OD-08` | Domain services for `CropCycle`, `ActivityRecord`, `HarvestRecord`, `ProduceLot`, `NUMERIC(18,4)`/`(18,2)` `HALF_EVEN` math | Passes **`QA-CRP-001`..`004`**, **`QA-LOT-001`..`004`**, **`QA-SEM-002`**, and kills mutant **`MUT-P0-013`** ($\sum \text{intercrop} \le 100\%$, same-variety lot lineage, `'CERTIFIED_ORGANIC'` blocked without accredited CB certificate). |
| **`WU-P0-38`** | **DPDP Privacy Vault (`AES-256-GCM` Per-User DEK), Nullifying Erasure (`phone_e164 = NULL`), Backup Tombstone Replay, Voice Quarantine (`VOICE-001`..`022`) & Offline Outbox Sync** | `WU-P0-34`, `WU-P0-35`, `OD-04`, `OD-07`, `OD-09` | `LocalVaultKmsAdapter`, `user_pii_vault`, `erasure_tombstones`, `VoiceDraftService`, `OfflineSyncEngine` | Passes **`QA-PRV-001`..`005`**, **`QA-VOI-001`..`006`**, **`QA-SYN-001`..`005`**, and kills mutants **`MUT-P0-014`..`015`** (PII masking, nullifying erasure + DEK destruction + tombstone replay, `<0.60` voice confidence block, revoked-manager offline sync rejection). |
| **`WU-P0-39`** | **14 Provider-Neutral Integration Ports + Deterministic Zero-Cost Mock Adapters, OpenAPI 3.1 v0.1 REST Controllers & Multilingual (`en`, `hi`, `mr`) i18n Catalog** | `WU-P0-34`..`WU-P0-38`, `OD-11`, `OD-12` | NestJS REST controllers (`/api/v1/**`), 14 mock adapters (`INT-01`..`INT-14`), `en`/`hi`/`mr` translation catalogs | Passes **`QA-INT-001`..`006`**, **`QA-PAY-001`..`003`**, **`QA-API-001`..`005`**, **`QA-I18N-001`..`003`** (raw-body webhook HMAC verification, monotonic state rank, anti-enumeration envelopes, 100% i18n key parity). |
| **`WU-P0-40`** | **Gate 4 Independent Full Verification Suite Execution (95 Deterministic Tests + 15 Mutation Tests across Levels A, B, C, D) & Gate 5 Phase 0 Release Sign-Off Package** | `WU-P0-29`..`WU-P0-39` | Full test suite execution + GitHub Actions CI run (`postgis/postgis:16-3.4-alpine` + `MinIO`) | **Gate 4 & Gate 5 Exit Deliverable**: Empirical test execution report (`95/95` deterministic tests passing, `15/15` mutants killed, `100%` critical-invariant coverage) + **`OD-10B`** Evidence-Based Residual Risk Review Package. |

---

## 6. Strict Zero-Cost Controls & Free-Tier Safeguards

### 6.1 Hard Cost Controls Enforced During MVP Development
1. **Zero Paid Cloud or Database Subscriptions**: All database and object storage workloads run inside local Docker containers (`postgis/postgis:16-3.4-alpine`, `minio/minio`) or in-process (`@electric-sql/pglite`).
2. **Zero Paid SMS, Payment, Speech, or LLM API Calls**: `ADAPTER_MODE=local_mock` is enforced by default. No API keys or credit cards for Twilio/MSG91, Razorpay, OpenAI, Google Cloud Speech, or AWS Polly are required or accepted during Phase 0 / MVP build.
3. **Fail-Safe Guard Against Accidental Paid Calls**: The codebase includes zero live vendor URLs in default configurations; outbound HTTP calls in tests are restricted strictly to `localhost` / container service networks.

### 6.2 Realistic Free-Tier Limits & Non-Production Warning
In compliance with engineering honesty:
- **Free Tiers Are Not Unlimited or Production-Safe**:
  - **GitHub Actions Free Tier**: Public repositories receive unlimited free standard Linux runner minutes; private Free-plan repositories receive **2,000 minutes/month**. To prevent exhausting private-repo allowances, `.github/workflows/ci-verify.yml` will use `concurrency: cancel-in-progress: true`, dependency caching, and path filters so full Docker PostGIS + Mutation runs trigger only on code/migration changes (~3–4 minutes per run).
  - **Local Docker Compose Is for Development & Verification Only**: Running Docker Compose on a laptop or CI runner has zero Multi-AZ failover, zero DDoS protection, and zero SLA. Before onboarding real farmers with real personal data, the Project Owner must complete the **Pre-Pilot Cloud Provisioning Gate (`OD-01`)**.

---

## 7. Security & Architectural Safeguards for Local Mock Adapters

Developing with local mock adapters (such as `LocalDeterministicOtpAdapter` or `LocalVaultKmsAdapter`) introduces a classic security risk if mock shortcuts accidentally leak into production. We enforce 4 hard code safeguards:
1. **`SAFE-01` (Compile-Time & Boot-Time Production Guard)**: If `NODE_ENV === 'production'` or `DEPLOYMENT_ENV === 'production' | 'staging'` and any mock adapter (`MockSmsOtpAdapter`, `LocalVaultKmsAdapter`, `MockPaymentAdapter`) is registered in the NestJS dependency injection container, the application **refuses to boot (`FATAL_MOCK_ADAPTER_IN_PRODUCTION`)**.
2. **`SAFE-02` (No Bypass of Cryptographic Code Paths)**: Even in `local_mock` mode, OTPs are generated as 6-digit codes, hashed via `HMAC-SHA256`, and verified against `otp_challenges` in PostgreSQL; payment webhooks still compute and verify real `HMAC-SHA256` signatures over raw `Buffer` payloads; and PII is still encrypted using real `AES-256-GCM` with per-user DEKs. Only the *external network transport* (sending the SMS over telecom rails or storing the master KEK in cloud HSM) is mocked.
3. **`SAFE-03` (No Hardcoded Secrets in Git)**: Local dev secrets (`.env.development`) are generated dynamically or use clearly labeled non-production test keys blocked by startup entropy/fingerprint checks if `NODE_ENV === 'production'`.
4. **`SAFE-04` (Immutable QA Test Manifest)**: Independent QA tests (`DOC-TST-001`) verify that `SAFE-01` through `SAFE-03` reject insecure configurations (`QA-SEC-BOOT-001`).

---

## 8. Summary of Outstanding Project Owner Decisions to Exit Gate 2

With `/docs/28_PROJECT_OWNER_DECISION_PACK.md` updated to `v1.1.0` to incorporate this Zero-Cost MVP Strategy:

| Decision Group | Decision IDs | Required Action from Project Owner Now (At Gate 2) |
| :--- | :--- | :--- |
| **1. Governance & Cloud Deferral** | **`CP-GOV-001`** & **`OD-01`** | **APPROVE `CP-GOV-001`** and mark **`OD-01` (`DEC-001` / `ADR-0001` Cloud Provider & Paid Topology)** as **`DEFERRED UNTIL PILOT DEPLOYMENT READINESS`**, authorizing the Zero-Cost Docker (`PostgreSQL 16 + PostGIS 3.4 + MinIO WORM`) + In-Process (`PGLite` + Karney Geodesic) + 14 Mock Adapters stack for Gate 3 & Gate 4. |
| **2. Mandatory Cloud-Agnostic Architecture, Security, Spatial & DPDP Decisions** | **`OD-02`**, **`OD-03`**, **`OD-04`**, **`OD-05`**, **`OD-06`**, **`OD-07`**, **`OD-08`**, **`OD-09`**, **`OD-11`**, **`OD-12`** | **APPROVE** the recommended defaults for Multi-Tenancy/RLS (`OD-02`), 4-Level PostGIS & WGS84 Spatial Rules (`OD-03` / `CP-P0-001`), Offline Sync & `UNK` Display IDs (`OD-04`), Challenge-Bound OTP & 15-Capability RBAC (`OD-05` / `CP-P0-003` / `CP-P0-004`), Serialized Audit & WORM Port (`OD-06`), DPDP Nullifying Erasure & Crypto-Shredding (`OD-07` / `CP-P0-002`), Financial Precision & Organic Certificate Boundary (`OD-08`), Voice Quarantine `<0.60` Block (`OD-09`), 14 Deterministic Mock Adapters (`OD-11`), and `en`/`hi`/`mr` Day-1 Foundation Scope (`OD-12`). |
| **3. Design Trade-Off Acknowledgment (Pre-Test)** | **`OD-10A`** | **ACKNOWLEDGE** the architectural design boundary (`SAAS_SHARED` shared-role RLS vs. `STANDALONE_DEDICATED` isolated DB) so Gate 3 schema work can proceed, **without** granting blanket residual-risk acceptance. |
| **4. Runtime Evidence & Final Risk Acceptance** | **`OD-10B`** | **DEFER TO GATE 4 / GATE 5** until all 95 deterministic tests and 15 mutation tests are executed and verified. |

---

## 9. Gate 2 Approval & Gate 3 Execution Record (`WU-P0-29`)

- **Authorized First Gate 3 Work Unit**: **`WU-P0-29` — Gate 3 Zero-Cost Foundation Initialization: Repository Structure, NestJS Modular Monolith Skeleton, Docker Compose (`PostgreSQL 16 + PostGIS 3.4 + MinIO WORM`) & Independent QA Harness Setup**.
- **Approval Status (`2026-11-30`)**: **APPROVED BY PROJECT OWNER** (`CP-GOV-001`, `OD-02`..`OD-09`, `OD-10A`, `OD-11`, `OD-12` Approved; `OD-01` Deferred to Pilot Deployment Readiness; `OD-10B` Deferred to Gate 4/5 Runtime Evidence; Gate 3 & `WU-P0-29` Authorized).
