# KrishiSetu (`Argon`) Smart Farm Platform — Project Owner Gate 2 Decision Pack

- **Document ID**: `DOC-GOV-028` (`/docs/28_PROJECT_OWNER_DECISION_PACK.md`)
- **Work Unit**: `WU-P0-27` / `WU-P0-28` / `WU-P0-29` — Project Owner Decision Pack (Gate 2 Approved Closeout)
- **Version**: `1.2.0` *(Gate 2 Formally Approved by Project Owner & Gate 3 `WU-P0-29` Authorized Revision — Supersedes `v1.1.0`)*
- **Status**: `Approved by Project Owner (2026-11-30 — Gate 2 Approved; Gate 3 & WU-P0-29 Authorized)`
- **Prepared By**: Agent 1 (Engineering Orchestrator), Agent 3 (Cloud & Database Architect) & Agent 10 (Release Governance Engineer)
- **Reviewed By**: Agent 8 (Independent QA) & Agent 9 (Security & Privacy Review Engineer)
- **Approval Authority**: Project Owner (`Approved 2026-11-30`)
- **Verified GitHub Baseline Commit**: `62dbe8825f82633f5587282f97e76f23d46d4900` (`2026-11-30T18:20:16Z`)
- **Companion Strategy Document**: `/docs/29_ZERO_COST_MVP_DEVELOPMENT_STRATEGY.md` (`DOC-GOV-029 v1.1.0`)
- **Governance Scope**: Official record of Project Owner Gate 2 approvals (`CP-GOV-001`, `OD-02`..`OD-09`, `OD-10A`, `OD-11`, `OD-12`) and deferrals (`OD-01`, `OD-10B`).

---

## Executive Summary

### 1. Purpose of This Decision Pack (`v1.1.0` Zero-Cost MVP Revision)
This Decision Pack consolidates and deduplicates all pending Gate 2 items (`DEC-001`..`009`, `ADR-0001`..`0008`, `CP-P0-001`..`004`, `RSK-001`..`013`) into **business-readable decisions** aligned with the Project Owner's **Zero-Upfront-Cost MVP Constraint** (`/docs/29_ZERO_COST_MVP_DEVELOPMENT_STRATEGY.md`).

In `v1.1.0`, every decision is strictly classified into **5 governance categories**:
1. **Category 1 — Decisions Required Before Foundation Engineering (`Gate 2 -> Gate 3 Entry`)**: `CP-GOV-001`, `OD-02`, `OD-03`, `OD-04`, `OD-05`, `OD-06`, `OD-07`, `OD-08`, `OD-09`, `OD-11`, `OD-12`.
2. **Category 2 — Engineering Decisions Delegated to Architecture & Engineering Agents**: Internal `UUIDv7` bit layout, RFC 8785 JCS canonicalization, RFC 9457 error JSON, webhook raw-buffer HMAC mechanics, and individual test case scripts.
3. **Category 3 — Decisions Deferred Until Pilot Deployment Readiness (`Pre-Pilot Cloud Gate`)**: **`OD-01`** (`DEC-001` / `ADR-0001` — Commercial cloud provider selection AWS vs. GCP India, paid Multi-AZ topology `$80.83/mo` vs. `$257.91/mo`, and live paid vendor credentials).
4. **Category 4 — Decisions Requiring Explicit Architectural Trade-Off Acknowledgment (At Gate 2)**: **`OD-10A`** (Authorizing the `SAAS_SHARED` shared-database RLS vs. `STANDALONE_DEDICATED` isolated-database design boundary so Gate 3 schema work can proceed, without waiving runtime security proof).
5. **Category 5 — Decisions Requiring Evidence from Runtime Testing (Deferred to Gate 4 / Gate 5)**: **`OD-10B`** (Final operational & security residual risk sign-off on `RSK-001`..`RSK-012`, strictly deferred until all 95 deterministic tests and 15/15 mutation tests pass in Gate 4). **No blanket risk acceptance is requested before runtime test evidence exists.**

### 2. What Is Already Approved vs. What Is Pending
- **Already Approved & Frozen (No Owner Action Needed)**:
  - **Master Specification (`SPEC-MASTER-1.0`) & Documentation Governance (`GOV-DOC-1.0`)**: Approved immutable baselines.
  - **Gate 0 Repository Reset (`DOC-PRJ-002`, `DOC-ARC-001`)**: Premature Turn-1 prototype removed and replaced with frozen `/src/App.tsx` placeholder (`146 B`, SHA-256 `d3368453...`).
  - **Gate 1 Functional Requirements Baseline (`DOC-REQ-001` Sec 2 & `DOC-REQ-002`)**: All 32 Phase 0 requirements (`REQ-P0-TEN-001` through `REQ-P0-EXT-002`) and 18 Business Rules (`BR-P0-01`..`BR-P0-18`) are retained as the approved Gate 1 baseline.
  - **Gate 1 Pre-Implementation QA Catalog (`DOC-TST-001 v1.1.0`)**: 82 deterministic test catalog rows (`95` individual test IDs) + `15` mandatory mutation tests (`110` total test IDs) are specified (`0` implemented, `0` executed).

### 3. Quick-Glance Gate 2 Blockers & Zero-Cost Recommended Defaults

| Priority Rank | Consolidated Decision ID | Category | Linked Artifacts | Evidence-Backed Recommended Default (`$0.00/mo` Upfront Spend) |
| :---: | :--- | :--- | :--- | :--- |
| **1 (Governance)** | **`CP-GOV-001` & `OD-01`** *(Cluster 1)* | **Cat 1 & Cat 3 (Defer Cloud)** | `DEC-001`, `ADR-0001`, `DOC-GOV-029` | **APPROVE `CP-GOV-001` & DEFER `OD-01` (AWS vs GCP & monthly hosting budget) until Pilot Readiness**. Run Gate 3 & Gate 4 at **`$0.00/mo`** via Docker Compose (`postgis/postgis:16-3.4-alpine` + `MinIO WORM`), in-process `PGLite`, and 14 mock adapters. |
| **2 (Blocker)** | **`OD-02` & `OD-10A`** *(Cluster 2 & 10)* | **Cat 1 & Cat 4** | `DEC-002`, `ADR-0002`, `RSK-002` | **Approve Dual-Tier (`SAAS_SHARED` + `STANDALONE_DEDICATED`)** with PostgreSQL `FORCE ROW LEVEL SECURITY` + single-bind transaction latch and acknowledge the design boundary (deferring runtime risk acceptance `OD-10B` to Gate 4). |
| **3 (Blocker)** | **`OD-03`** *(Cluster 3)* | **Cat 1 (Before Gate 3)** | `DEC-003`, `ADR-0003`, `CP-P0-001`, `RSK-001`, `RSK-003` | **Approve 4-Level PostGIS Verification** (run Level B/D at `$0.00` in local Docker & GitHub Actions `postgis/postgis:16-3.4-alpine`) + **Approve `CP-P0-001`** (WGS84 geodesic area, `<=5%` valid, `5–20%` ack, `>20%` `LAND_OWNER` override with evidence). |
| **4 (Blocker)** | **`OD-05`** *(Cluster 5)* | **Cat 1 (Before Gate 3)** | `DEC-005`, `DEC-009`, `ADR-0005`, `CP-P0-003`, `CP-P0-004`, `RSK-005` | **Approve OTP-Only Phase 0 Auth (via `$0.00` Local Deterministic Mock OTP Adapter) + Challenge-Bound Lockout (`CP-P0-003`) + Canonical 15-Capability RBAC Matrix (`CP-P0-004`)**. |
| **5 (Blocker)** | **`OD-07`** *(Cluster 7)* | **Cat 1 (Before Gate 3)** | `DEC-008`, `ADR-0008`, `CP-P0-002`, `RSK-006` | **Approve `CP-P0-002`** (`phone_e164 = NULL` only when `account_lifecycle_status = 'REDACTED_ERASED'`, per-user DEK crypto-shredding via `LocalVaultKmsAdapter`, and backup erasure tombstones). |

---

## Elimination of Duplicates, Obsolete Items & Routine Engineering Details

### A. Deduplication & ID Reconciliation Map
Earlier documents (`DOC-PRJ-003`/`DOC-ADR-001`/`DOC-REQ-001` vs. `DOC-GOV-WU-P0-24`) used overlapping IDs for several items. To prevent confusion, this Decision Pack consolidates them as follows:
1. **Reconciled & Eliminated Duplicate #1 ( Sync & Erasure vs. Spatial in `DEC-008` / `ADR-0008`)**:
   - `DOC-ADR-001` placed *WGS84 Spatial Rules* in `ADR-0003` and *Offline Sync + DPDP Erasure* in `ADR-0008`, whereas `DOC-GOV-WU-P0-24` listed *Cloud Provider* under `ADR-0008` and *Day-1 Language Pack* under `DEC-008`.
   - **Consolidation**: Addressed cleanly in **Cluster 1 (`OD-01`)**, **Cluster 3 (`OD-03`)**, **Cluster 4 (`OD-04`)**, **Cluster 7 (`OD-07`)**, and **Cluster 11 (`OD-12`)** with both legacy IDs cross-referenced.
2. **Reconciled & Eliminated Duplicate #2 (`CP-P0-001`..`004` Numbering Split)**:
   - `DOC-REQ-001 v1.1.0` defines the authoritative Gate 2 Change Proposals (`CP-P0-001` Spatial Geodesic/Intersection, `CP-P0-002` DPDP Nullifying Erasure, `CP-P0-003` OTP Challenge-Bound Rate Limits, `CP-P0-004` Canonical RBAC & `LAND_OWNER` `>20%` Spatial Override).
   - `DOC-GOV-WU-P0-24` used `CP-P0-001`..`004` to summarize domain invariants (`Level D area override`, `Offline stock deduction block`, `HALF_EVEN financial rounding`, and `Provisional harvest lot IDs`).
   - **Consolidation**: All four authoritative `DOC-REQ-001` Change Proposals (`CP-P0-001`..`004`) AND the financial/offline domain rules from `DOC-GOV-WU-P0-24` are explicitly included and cross-referenced in Clusters 3, 4, 5, 7, and 8.
3. **Eliminated Obsolete Items (`RSK-013` Historical GitHub Sync Lag)**:
   - Earlier reports flagged `RSK-013` (unsynchronized `v1.1.0`, `v1.1.1`, `v1.1.2`, and `v1.1.3` documentation files). Live GitHub verification confirms all 40 repository files through `WU-P0-26` (`v1.1.3`) are committed on GitHub `main` (`80360419e1215fedbe760b338c61c3f4659c7604`). No Owner decision is required on past documentation sync states.

### B. Engineering Implementation Details Removed from Project Owner Workload
The following items are **purely internal software engineering mechanics** already governed by industry standards in the baseline specifications. **The Project Owner does NOT need to review or approve these details** (unless the Owner wishes to override them):
1. **Internal Primary Key Binary Format (`UUIDv7` RFC 9562 — part of `ADR-0004`)**: Time-ordered 128-bit UUIDs for internal database indexing efficiency. *(Only the human-visible Display ID format `<TENANT>-<FARM>-<PLOT>-<NNNNNN>` and `UNK` fallback is presented for Owner confirmation in Cluster 4).*
2. **JSON Canonicalization Algorithm (RFC 8785 JCS + UTF-8 NFC — part of `ADR-0006`)**: Internal cryptographic byte-ordering standard used before computing `SHA-256` audit hashes.
3. **Individual Pre-Implementation Test Case IDs (`82` rows / `95` test IDs + `15` mutants in `DOC-TST-001`)**: Independent QA (Agent 8 & Agent 9) owns the test catalog and SHA-256 test manifest lock (`RSK-011`). The Project Owner does not need to approve individual test cases.
4. **HTTP Status Code & Error Envelope Formatting (`RFC 9457 Problem Details` in `DOC-API-001`)**: Standard REST API engineering practice.
5. **Webhook Raw-Buffer HMAC Verification & 300-Second Replay Window (`BR-P0-17` in `DOC-INT-001`)**: Mandatory cryptographic security practice for payment gateways (`INT-04`).

---

## Sequential Project Owner Decision Clusters (Clusters 1 to 11)

---

### Cluster 1: Cloud Provider, Infrastructure & Deployment (AWS vs. GCP)

#### `OD-01` & `CP-GOV-001` (`DEC-001` / `ADR-0001` / `DOC-GOV-029`): Commercial Cloud Provider Deferral & Zero-Cost MVP Development Runtime
- **Current Status**: `Proposed for DEFERRED Status Until Pilot Deployment Readiness (Under CP-GOV-001)`
- **Decision Category**: **Category 1 (`CP-GOV-001` Zero-Cost Runtime Authorization)** & **Category 3 (`OD-01` Commercial Cloud Selection Deferred to Pre-Pilot Gate)**
- **Plain-Language Context**: Under the Project Owner's **Zero-Upfront-Cost MVP Constraint** (`WU-P0-28` / `/docs/29_ZERO_COST_MVP_DEVELOPMENT_STRATEGY.md`), MVP engineering must begin with **`$0.00/mo` cloud, database, SMS, or AI API expenditure**. Because KrishiSetu targets standard open-source **PostgreSQL 16 + PostGIS 3.4**, standard **S3 REST APIs (with WORM Object Lock)**, standard **NestJS / Node.js 22 OCI containers**, and **14 hexagonal integration ports**, 100% of Gate 3 implementation and Gate 4 verification can execute locally and in GitHub Actions CI at **`$0.00/mo`** using Docker Compose (`postgis/postgis:16-3.4-alpine` + `MinIO WORM`), in-process `@electric-sql/pglite`, and deterministic mock adapters.
  - Meanwhile, the comparative evaluation of **GCP India (`asia-south1`, `4.74/5.00`)** and **AWS India (`ap-south-1`, `4.72/5.00`)** and the 25-line-item India cost model (`Scenario 1A` at `$80.83/mo` incl. GST; `Scenario 1B` at `$257.91/mo` incl. GST) are preserved as the reference baseline for the future **Pre-Pilot Cloud Provisioning Gate**.
- **Exact Decision Required from Project Owner**:
  1. **Approve Governance Change Proposal `CP-GOV-001`**: Authorize the **Zero-Cost Development Stack** (Docker Compose `postgis/postgis:16-3.4-alpine` + `MinIO WORM` + `@electric-sql/pglite` + NestJS + 14 Deterministic Mock Adapters + GitHub Actions free tier) as the official runtime for Phase 0 Gate 3 & Gate 4 (`$0.00/mo` upfront spend), enforcing Cloud Portability Guardrails `PORT-01`..`PORT-06` and Mock Production Safeguards `SAFE-01`..`SAFE-04`.
  2. **Defer Commercial Cloud Selection (`OD-01` — GCP India vs. AWS India & Paid Topology Budget)**: Mark `OD-01` as **`DEFERRED UNTIL PILOT DEPLOYMENT READINESS`**, to be decided only after Gate 4 verification passes and the Project Owner is ready to onboard external field-trial farmers.
- **Recommended Option**: **APPROVE `CP-GOV-001` (Zero-Cost MVP Development Stack)** AND **DEFER `OD-01` (AWS vs. GCP India Selection & Paid Hosting Spend) Until Pilot Deployment Readiness**.
- **Viable Alternatives**:
  - *Alternative 1A (Select GCP India `asia-south1` or AWS India `ap-south-1` immediately at Gate 2)*: Permitted if the Project Owner wishes to name the future target provider now while still keeping cloud spend at `$0.00/mo` until pilot deployment.
- **Advantages & Disadvantages**:
  - **Pros**: **`$0.00/mo` upfront expenditure**; zero compromise on PostgreSQL 16, native PostGIS 3.4, RLS, WORM audit anchoring, or DPDP encryption; preserves full leverage to claim AWS Activate or Google for Startups cloud credits later at pilot launch.
  - **Cons**: Live cloud IAM/ALB/Cloud Run network plumbing is validated at the Pre-Pilot Cloud Provisioning Gate rather than during local Phase 0 foundation coding.
- **Estimated Implementation & Operational Cost**:
  - **Phase 0 (Gates 3, 4, 5) & Local MVP Development**: **`$0.00 / month` (`₹0 / month`)**.
  - **Future Pre-Pilot / Production Reference Estimates (`[Evidence Reported — Deferred to Pre-Pilot Gate]`)**: Scenario 1A Non-HA 100-Farmer Field Trial: `$80.83/mo` (`₹6,790/mo`) incl. 18% GST; Scenario 1B Production Multi-AZ HA (100–250 Farmers): `$257.91/mo` (`₹21,664/mo`) incl. 18% GST (`DOC-ARC-003 v1.1.0`).
- **Security, Compliance & Operational Implications**: `SAFE-01` hard-blocks any mock adapter (`MockSmsOtpAdapter`, `LocalVaultKmsAdapter`) from booting if `NODE_ENV === 'production'`.
- **Residual Risks**: GitHub Actions free tier for private repositories is capped at 2,000 minutes/month (mitigated by path filtering and concurrency cancellation); local Docker Compose is strictly for development/CI and never for live farmer PII hosting.
- **Dependencies**: Unblocks **`OD-03`** (Level B/D PostGIS verification via local Docker & GitHub Actions `postgis/postgis:16-3.4-alpine` at `$0.00/mo`) and **`OD-06`** (local MinIO WORM witness bucket).
- **Evidence & References**: `DOC-GOV-029 v1.0.0` (`/docs/29_ZERO_COST_MVP_DEVELOPMENT_STRATEGY.md`), `DOC-ARC-003 v1.1.0`, `DOC-ADR-001 v1.1.0` (`ADR-0001`), `DOC-PRJ-003 v1.1.3` (`DEC-001`).
- **Project Owner Response**:
  - `CP-GOV-001` (Zero-Cost Local/CI Stack for Gates 3 & 4): `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION`
  - `OD-01` (AWS vs. GCP Cloud Provider & Paid Topology): `[ ] DEFER UNTIL PILOT READINESS (Recommended)` / `[ ] APPROVE GCP INDIA NOW` / `[ ] APPROVE AWS INDIA NOW`

---

### Cluster 2: Tenant Architecture, Isolation & Row-Level Security (RLS)

#### `OD-02` (`DEC-002` / `ADR-0002` / `RSK-002`): Dual-Tier Multi-Tenancy (`SAAS_SHARED` vs. `STANDALONE_DEDICATED`), PostgreSQL RLS & Shared-Database Trust Boundary
- **Current Status**: `Proposed — Pending Owner Approval` (**Hard Gate 2 Blocker**)
- **Plain-Language Context**: KrishiSetu serves two distinct customer segments from a single software codebase:
  1. **Subscription SaaS (`SAAS_SHARED`)**: Smallholder farmers and FPOs share a single multi-tenant PostgreSQL database and object storage bucket to keep monthly per-farmer costs low (`₹11–₹73/farmer/month`). Tenant isolation is enforced by PostgreSQL **Row-Level Security (`FORCE ROW LEVEL SECURITY`)**, composite `(tenant_id, id)` database keys, and a transaction lock (`app_bind_tenant_context()`) that prevents one transaction from switching to another tenant mid-request.
  2. **Standalone Enterprise (`STANDALONE_DEDICATED`)**: Large estates and agribusinesses (`₹41,632–₹1,85,067/mo` infra tier) receive their own physically separate PostgreSQL database, dedicated storage bucket, and dedicated KMS encryption keys.
- **Exact Decision Required from Project Owner**:
  1. Approve the **Dual-Tier Multi-Tenancy Architecture (`SAAS_SHARED` + `STANDALONE_DEDICATED`)** operating from a single codebase (`ADR-0002`).
  2. Acknowledge and accept the **Explicit RLS Trust Boundary (`RSK-002`)**: In `SAAS_SHARED`, PostgreSQL RLS protects against application query bugs (a missing `WHERE tenant_id = ...` clause cannot leak cross-tenant data), **but if an attacker compromises the backend application server and achieves arbitrary SQL execution as the shared runtime database user (`argon_app_user`), RLS alone cannot stop them from calling `set_config()` in a new transaction**. Complete physical isolation against database-role compromise is provided only in the `STANDALONE_DEDICATED` tier.
- **Recommended Option**: **APPROVE** the Dual-Tier architecture (`SAAS_SHARED` + `STANDALONE_DEDICATED`) with the 10-layer RLS defense-in-depth controls (`SEC-RLS-001`..`010`) and explicit trust-boundary disclosure.
- **Viable Alternatives**:
  - *Alternative 2A (Separate PostgreSQL Schema or Separate Database per Smallholder Farmer in SaaS)*: Eliminates shared-role SQL context switching, but running 5,000–50,000 separate database schemas/instances breaks connection pooling (`PgBouncer`), slows migrations by $100\times$, and increases SaaS database cost by $15\times–40\times$ (destroying smallholder unit economics).
- **Advantages & Disadvantages**:
  - **Pros**: Delivers `$0.14–$0.21/farmer/month` SaaS economics at scale while allowing high-value enterprise customers to purchase physical database isolation (`STANDALONE_DEDICATED`) with zero code fork.
  - **Cons**: Requires strict parameterized SQL enforcement, composite foreign keys, and pool reset hooks in `SAAS_SHARED`.
- **Estimated Implementation & Operational Cost**: Zero additional software licensing cost; included in baseline Gate 3 database schema design.
- **Security, Compliance & Operational Implications**: Enforces `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS` on the application database role (`REQ-P0-DB-002`), bans `SECURITY DEFINER` domain functions (`SEC-RLS-008`), and enforces Tenant Entitlement ceilings (`max_farms`, `max_plots`, `max_land_area_hectares`, `storage_quota_gb` in `REQ-P0-TEN-003`).
- **Residual Risks**: **`RSK-002` (Medium Likelihood / Critical Impact — Mitigated)**: Arbitrary SQL injection or credential theft of `argon_app_user` in `SAAS_SHARED` could iterate across tenants. Mitigated by 100% parameterized queries, single-bind transaction latch (`SEC-RLS-005`), private VPC subnet isolation, and 15 mandatory QA/mutation tests (`MUT-P0-001`..`003`).
- **Dependencies**: Foundational to all 23 database tables in Gate 3.
- **Evidence & References**: `DOC-DB-001 v1.1.0` (Section 1), `DOC-ADR-001 v1.1.0` (`ADR-0002`), `DOC-REQ-001 v1.1.0` (`REQ-P0-TEN-001`..`003`, `REQ-P0-DB-001`..`004`), `DOC-PRJ-003 v1.1.3` (`DEC-002`, `RSK-002`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 3: Spatial/GIS Rules, Parcel Verification & Overrides

#### `OD-03` (`DEC-003` / `ADR-0003` / `CP-P0-001` / `RSK-001` / `RSK-003`): Four-Level PostGIS Verification Strategy, WGS84 Spheroidal Area Rules & `>20%` Land-Owner Override Policy
- **Current Status**: `Proposed — Pending Owner Approval` (**Hard Gate 2 Blocker**)
- **Plain-Language Context**:
  1. **Why Spatial Area Calculation Changed (`CP-P0-001` / `RSK-003`)**: India spans multiple UTM map zones ($78^\circ\text{E}$, $84^\circ\text{E}$, $90^\circ\text{E}$). Using flat UTM map projections causes calculation seams near zone borders, and using only `NOT ST_Overlaps` in PostGIS fails to catch two identical plots drawn on top of each other (`ST_Equals`) or one plot drawn completely inside another (`ST_Within`). `CP-P0-001` fixes both issues by calculating all land areas directly on the curved earth (**WGS84 Oblate Spheroid**: `ST_Area(geom::geography, true)`) and blocking any two sibling plots whose 2D interior overlap exceeds $\min(10\text{ m}^2, 1\%\text{ of smaller plot area})$, while auto-clipping minor GPS walk slivers $\le 10\text{ m}^2$.
  2. **Area Discrepancy Thresholds (`REQ-P0-DOM-003` & `CP-P0-004`)**: When a farmer declares a plot area (e.g., from a 7/12 extract) and walks/draws the GPS boundary, the system compares the GPS area against the declared area:
     - **$\le 5.00\%$ difference**: Accepted automatically (`VALID`).
     - **$> 5.00\%$ to $\le 20.00\%$ difference**: Accepted with a warning after the user ticks an explicit acknowledgment (`WARNING_FLAGGED`).
     - **$> 20.00\%$ difference**: Blocked by default (`BLOCKED_REQUIRES_OVERRIDE`). Can **only** be overridden if an authorized **`LAND_OWNER`** provides a written reason + photo/document evidence attachment (`BR-P0-10`), generating a permanent high-risk audit record. *(Note: Invalid or self-intersecting bow-tie polygons are hard-rejected at all times with zero override permitted).*
  3. **PostGIS Verification Environment Constraint (`RSK-001`)**: The local AI Studio sandbox runs `@electric-sql/pglite` (genuine PostgreSQL 16 WASM that verifies SQL and Row-Level Security — **Level A**), **but does not include the C/C++ `postgis` spatial extension**. Therefore, we cannot truthfully claim PostGIS is verified until native PostgreSQL + PostGIS tests (**Levels B & D**) execute on a real PostgreSQL+PostGIS server (in GitHub Actions CI `postgis/postgis:16-3.4` or cloud staging) alongside our TypeScript geodesic engine (**Level C**).
- **Exact Decision Required from Project Owner**:
  1. Approve **`CP-P0-001`** (WGS84 spheroidal geodesic area calculation + 2D interior intersection sibling-plot rules + $10\text{ m}^2$ GPS sliver tolerance).
  2. Approve the **3-tier area discrepancy policy** ($\le 5\%$ valid, $5–20\%$ warning + acknowledgment, $>20\%$ blocked unless overridden by `LAND_OWNER` with reason + evidence attachment; hard block on invalid geometry).
  3. Approve the **4-Level PostgreSQL/PostGIS Verification Strategy (`DEC-003` / `ADR-0003`)**, authorizing execution of Level B & Level D native PostGIS tests via GitHub Actions (`postgis/postgis:16-3.4` container) and/or the selected cloud staging instance in Gate 4 before declaring spatial features production-ready.
- **Recommended Option**: **APPROVE** `CP-P0-001`, the 3-tier area discrepancy policy, and the 4-Level PostGIS Verification Strategy.
- **Viable Alternatives**:
  - *Alternative 3A (Hard-block all `>20%` discrepancies with no `LAND_OWNER` override)*: Simpler, but blocks legitimate farmers whose paper revenue records (7/12 or Khasra) include uncultivable rocky/bund margins excluded from the walked GPS crop plot.
  - *Alternative 3B (Allow `FARM_MANAGER` to override `>20%` discrepancies)*: Faster for delegated estates, but creates fraud risk where a hired manager inflates/deflates parcel boundaries without the landowner's knowledge.
- **Advantages & Disadvantages**:
  - **Pros**: Eliminates map distortion across all Indian states, prevents duplicate/nested plot fraud, respects real-world Indian land record discrepancies via auditable `LAND_OWNER` override, and maintains 100% honesty about what is tested locally (Levels A & C) vs. on native PostGIS (Levels B & D).
  - **Cons**: Requires running a native `postgis/postgis:16-3.4` container in CI or cloud staging during Gate 4 to complete Level B/D sign-off.
- **Estimated Implementation & Operational Cost**: GitHub Actions Linux container minutes for `postgis/postgis:16-3.4` are free within standard GitHub repository tiers (or covered under Scenario 4 Dev/QA DB at `$16/mo`).
- **Security, Compliance & Operational Implications**: Also enforces **`BR-P0-18` (Land Title Non-Misrepresentation)**: matching a survey number via a state land registry adapter (`INT-05`) marks the record strictly as `'GOVT_SOURCE_RECORD_MATCHED'` with a mandatory legal disclaimer that revenue record matching does not constitute conclusive legal title (`RSK-007`).
- **Residual Risks**: **`RSK-001` (High — Open Pending Gate 4 Execution)**: Until Level B and Level D tests actually run against a compiled PostGIS 3.4 binary in Gate 4, PostGIS DDL/queries remain pre-implementation specifications (`[Not Verified]`).
- **Dependencies**: Coupled with **`OD-01`** (cloud staging DB) and **`OD-05`** (`LAND_OWNER` capability matrix `CP-P0-004`).
- **Evidence & References**: `DOC-DB-001 v1.1.0` (Sections 2 & 3), `DOC-REQ-001 v1.1.0` (`REQ-P0-DOM-001`..`004`, `BR-P0-07`..`10`, `CP-P0-001`), `DOC-ADR-001 v1.1.0` (`ADR-0003`), `DOC-PRJ-003 v1.1.3` (`DEC-003`, `DEC-008`, `RSK-001`, `RSK-003`, `RSK-007`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 4: Offline Synchronization, Conflict Resolution & Provisional IDs

#### `OD-04` (`ADR-0004` / `ADR-0008` / `DEC-004` / `RSK-009`): Offline Outbox Synchronization, Temporal Authority Check, Conflict Quarantine & Public Display IDs (`UNK` Fallback)
- **Current Status**: `Proposed — Pending Owner Approval`
- **Plain-Language Context**: Rural Indian farms frequently operate with intermittent or zero mobile connectivity. Farmers and managers must be able to record field activities and harvest drafts offline on their phones and sync when connectivity returns, without corrupting farm records or allowing a fired/revoked manager to backdate changes.
- **Exact Decision Required from Project Owner**:
  1. **Offline Conflict Quarantine & Revoked-Manager Protection (`ADR-0008` / `RSK-009`)**: Confirm that when an offline device syncs:
     - Non-overlapping field edits merge automatically.
     - Overlapping edits to the same record version are never silently overwritten ("last-write-wins" is banned for critical records); instead, the conflicting submission is quarantined as `CONFLICT_REQUIRES_REVIEW` for human resolution.
     - Server verifies that a `FARM_MANAGER` or `WORKER` held active authority at the time the offline event occurred (`occurred_at`) AND that their assignment was not revoked before `occurred_at`.
     - Authoritative inventory stock deductions and official sequential lot numbers execute strictly on the server upon sync (offline devices display a `PROVISIONAL-LOCAL` badge with a client UUID until synced).
  2. **Immutable Human-Readable Display IDs with `UNK` Fallback (`ADR-0004` / `DEC-004`)**: Confirm the permanent human-readable ID format `<TENANT_CODE>-<FARM_CODE>-<PLOT_CODE>-<NNNNNN>` (e.g., `KRS-FRM1-PLT2-000105`), using `UNK` whenever a record is created before being assigned to a specific farm or plot (e.g., `KRS-UNK-UNK-000042`), while allowing farmers to freely edit a separate multilingual nickname (`display_alias` in English, Hindi, or Marathi).
- **Recommended Option**: **APPROVE** the Offline Outbox Sync & Conflict Quarantine protocol (`ADR-0008`) and the Immutable Display ID + Mutable Alias standard (`ADR-0004`).
- **Viable Alternatives**:
  - *Alternative 4A (Silent "Last-Write-Wins" on Offline Sync)*: Zero conflict review screens needed, but silently destroys field data when two supervisors edit the same plot offline.
  - *Alternative 4B (Re-number Display IDs when a plot moves to a new farm)*: Keeps hierarchy codes matching current parents, but breaks printed QR codes, physical sack labels, and historical audit references.
- **Advantages & Disadvantages**:
  - **Pros**: Zero data loss during rural offline usage; printed QR codes/receipts never break (`public_display_id` is immutable), while farmers still get friendly local names (`display_alias`, e.g., *"विहिरीजवळचा प्लॉट"* / *"Well-side Plot"*).
  - **Cons**: Requires a simple "Resolve Sync Conflict" review queue for `LAND_OWNER`/`FARM_MANAGER` when two devices edit the same record offline.
- **Estimated Implementation & Operational Cost**: Standard PostgreSQL tables (`sync_queue_items`, `sync_conflict_records`); zero extra third-party software cost.
- **Security, Compliance & Operational Implications**: Prevents replay attacks via idempotent `client_mutation_id` (`UUIDv7`) and blocks post-termination backdating by revoked farm managers (`SEC-AUTHZ-004`).
- **Residual Risks**: **`RSK-009` (Mitigated)**: Long offline durations (e.g., 14 days offline) can accumulate multiple quarantined conflicts requiring owner review upon reconnection.
- **Dependencies**: Coordinates with **`OD-05`** (temporal RBAC rules).
- **Evidence & References**: `DOC-ARC-004 v1.0.0`, `DOC-DOM-001 v1.1.0`, `DOC-ADR-001 v1.1.0` (`ADR-0004`, `ADR-0008`), `DOC-REQ-001 v1.1.0` (`REQ-P0-ID-001`..`003`, `REQ-P0-SYN-001`, `BR-P0-02`), `DOC-PRJ-003 v1.1.3` (`DEC-004`, `DEC-008`, `RSK-009`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 5: Identity, OTP, Authentication, RBAC & Account Security

#### `OD-05` (`DEC-005` / `DEC-009` / `ADR-0005` / `CP-P0-003` / `CP-P0-004` / `RSK-005`): OTP-Only Phase 0 Auth, Challenge-Bound 30-Minute Lockout Protection & Canonical 15-Capability RBAC Matrix
- **Current Status**: `Proposed — Pending Owner Approval` (**Hard Gate 2 Blocker**)
- **Plain-Language Context**:
  1. **OTP Security & Third-Party Lockout DoS Prevention (`CP-P0-003` / `RSK-005`)**: Phase 0 uses mobile phone + 6-digit SMS OTP authentication (PIN and Biometric login are hard-disabled in Phase 0 per Master Specification). After 5 failed OTP attempts, the session is locked for **30 minutes**, and after changing a registered phone number, sensitive mutations are blocked for **15 minutes**. However, if the 30-minute lockout were tied only to the phone number string, any malicious person who knows a farmer's phone number could type 5 wrong OTPs from a random computer and lock the real farmer out of their account. **`CP-P0-003`** prevents this by binding OTP verification to the specific device/session challenge (`otp_challenge_id` + IP/subnet rate limits: 60s resend cooldown, max 5 OTPs/hour per phone, max 15 requests/15m per IP) and storing OTPs strictly as `HMAC-SHA256` hashes.
  2. **Who Can Do What — Canonical 15-Capability Matrix (`CP-P0-004`)**: Clearly separates three critical roles:
     - **`LAND_OWNER`**: Exclusive authority over land ownership shares, appointing/revoking farm managers, KYC/bank details, and initiating/approving `>20%` spatial area discrepancy overrides.
     - **`FARM_MANAGER` / `WORKER`**: Can manage day-to-day crop cycles, activities, and harvests **only** during the active dates (`valid_from` to `valid_to`) of a written `FarmManagementAssignment` granted by the `LAND_OWNER`.
     - **`PLATFORM_ADMIN`**: Restricted strictly to technical support, tenant provisioning, and system governance. **`PLATFORM_ADMIN` is hard-blocked (`403 Forbidden`) from editing farmer land boundaries, ownership shares, crop records, or harvest lots.**
- **Exact Decision Required from Project Owner**:
  1. Approve **`CP-P0-003` (`DEC-009`)**: Challenge-bound OTP verification (`otp_challenge_id`), `HMAC-SHA256` OTP storage, 30-minute failed-attempt lockout, 15-minute phone-change cooldown, refresh-token reuse revocation, and SMS rate limits (60s resend, 5/hr/phone).
  2. Approve **`CP-P0-004` (`DEC-005`)**: The Canonical 15-Capability Authorization Matrix (granting `>20%` spatial overrides and ownership/delegation authority exclusively to `LAND_OWNER`, enforcing temporal assignment dates on `FARM_MANAGER`/`WORKER`, and prohibiting `PLATFORM_ADMIN` from mutating farmer domain data).
- **Recommended Option**: **APPROVE** `CP-P0-003`, `CP-P0-004`, and `ADR-0005`.
- **Viable Alternatives**:
  - *Alternative 5A (Allow `PLATFORM_ADMIN` to edit farm boundaries/records on behalf of farmers)*: Useful for hands-on concierge data entry, but violates non-repudiation and creates severe insider-tampering and regulatory liability. (Instead, support staff can assist farmers while the `LAND_OWNER` authenticates and confirms actions under their own account).
- **Advantages & Disadvantages**:
  - **Pros**: Protects SMS budgets (`₹0.18/SMS`) against bot floods, stops rivals from locking out a farmer's account, and guarantees that platform engineers/admins cannot falsify farm ownership or organic harvest records.
  - **Cons**: Requires `LAND_OWNER` sign-off whenever a plot's GPS area differs from paper records by `>20%`.
- **Estimated Implementation & Operational Cost**: SMS OTP cost is estimated at **`$0.0075` (`₹0.63`) per active farmer per month** ($\sim 3.5$ SMS/month at `₹0.18/SMS`).
- **Security, Compliance & Operational Implications**: Enforces anti-enumeration responses (`202 Accepted` with identical timing so attackers cannot probe which phone numbers are registered) and token-family revocation if a refresh token is stolen and replayed (`REQ-P0-SEC-004`).
- **Residual Risks**: **`RSK-005` (Mitigated)**: Telecom SMS delivery delays in rural areas; mitigated by 5-minute OTP validity window and 60-second resend timer.
- **Dependencies**: Directly governs Gate 3 Auth & RBAC middleware (`WU-P0-09`, `WU-P0-10`) and **`OD-03`** (`>20%` spatial override role check).
- **Evidence & References**: `DOC-SEC-001 v1.1.0` (Sections 1, 4, 5), `DOC-ADR-001 v1.1.0` (`ADR-0005`), `DOC-REQ-001 v1.1.0` (`REQ-P0-SEC-001`..`005`, `BR-P0-03`..`06`, `BR-P0-12`, `CP-P0-003`, `CP-P0-004`), `DOC-PRJ-003 v1.1.3` (`DEC-005`, `DEC-009`, `RSK-005`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 6: Audit Integrity, Append-Only Events, WORM & Threat Model

#### `OD-06` (`DEC-006` / `ADR-0006` / `RSK-004`): Serialized Hash-Chained Audit Trail, 1-Hour Checkpoints & External WORM Witness Anchoring
- **Current Status**: `Proposed — Pending Owner Approval`
- **Plain-Language Context**: Every security event and farm record change in KrishiSetu is recorded in an append-only `audit_events` table where each row is cryptographically linked (`SHA-256` hash chain) to the previous row. However, the independent security review pointed out a critical truth (`RSK-004`): **if an attacker or rogue database administrator gains superuser access to the primary PostgreSQL database, they could modify a past audit row and recalculate all subsequent hashes inside the database**. To make tampering mathematically detectable even against a compromised database administrator, the system seals an hourly `checkpoint_hash` and immediately writes it to an **Independent External WORM (Write-Once-Read-Many) Object Lock Bucket** (`AuditWitnessAnchorPort`) where the database and application servers have **zero permission to overwrite or delete** once written.
- **Exact Decision Required from Project Owner**:
  1. Approve the **Serialized Per-Tenant Hash-Chained Audit Architecture (`ADR-0006`)** with hourly (`60-minute`) checkpoints.
  2. Approve **External WORM Witness Anchoring (`AuditWitnessAnchorPort`)** (retaining immutable audit checkpoints and archived partitions for **7 years** to satisfy statutory tax and organic certification traceability).
- **Recommended Option**: **APPROVE** `ADR-0006` (`DEC-006`).
- **Viable Alternatives**:
  - *Alternative 6A (In-Database Hash Chain Only, No External WORM Anchor)*: Saves `$0.50–$6.50/month` in WORM bucket fees, but provides zero cryptographic proof if a privileged DBA rewrites the database chain (`RSK-004`).
- **Advantages & Disadvantages**:
  - **Pros**: Gives enterprise estates, organic certifiers, and financial auditors tamper-evident proof of data integrity at negligible cost (`$0.50/mo` at launch, `$6.50/mo` at 50,000 farmers).
  - **Cons**: Serializing per-tenant audit writes (`audit_tenant_heads FOR UPDATE`) limits a single tenant to $\sim 200–500$ concurrent write transactions per second (more than $100\times$ higher than any single farm or FPO's real-world write rate, with zero contention across different tenants).
- **Estimated Implementation & Operational Cost**: **`$0.20–$0.50 / month` (`₹17–₹42 / month`)** at launch, scaling to **`$6.50 / month` (`₹546 / month`)** at 50,000 active farmers (`DOC-ARC-003` Line 20).
- **Security, Compliance & Operational Implications**: Database triggers block `UPDATE`/`DELETE`/`TRUNCATE` on `audit_events` (`ERR_AUDIT_IMMUTABLE`); any mismatch between the database chain and the external WORM witness triggers a P1 security alert (`ERR_EXTERNAL_ANCHOR_MISMATCH`).
- **Residual Risks**: **`RSK-004` (Mitigated)**: Events written within the current unsealed 60-minute window before the hourly WORM export could theoretically be rolled back by a DBA superuser attack; window can be shortened to 15 minutes for high-security Standalone tenants.
- **Dependencies**: Uses the object storage WORM lock capability selected in **`OD-01`**.
- **Evidence & References**: `DOC-SEC-001 v1.1.0` (Section 2), `DOC-ADR-001 v1.1.0` (`ADR-0006`), `DOC-REQ-001 v1.1.0` (`REQ-P0-AUD-001`..`003`, `BR-P0-13`), `DOC-PRJ-003 v1.1.3` (`DEC-006`, `RSK-004`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 7: DPDP, Data Retention, Erasure & Crypto-Shredding

#### `OD-07` (`ADR-0008` / `CP-P0-002` / `DEC-008` / `RSK-006`): DPDP Act 2023 Privacy Architecture, Nullifying Phone Erasure (`phone_e164 = NULL`), Per-User Crypto-Shredding & Backup Tombstones
- **Current Status**: `Proposed — Pending Owner Approval` (**Hard Gate 2 Blocker**)
- **Plain-Language Context**: Under India's Digital Personal Data Protection (DPDP) Act 2023, a farmer has the right to request erasure of their personal data, while the platform must legally preserve anonymized produce-lot traceability and tamper-proof audit hash chains.
  - In the original `v1.0.0` draft, erasing a user replaced their phone number with a dummy string (`+910000000000_abcdef`), which violated E.164 phone validation rules (`RSK-006`).
  - **`CP-P0-002`** fixes this cleanly: when an account is erased (`account_lifecycle_status = 'REDACTED_ERASED'`), `phone_e164` is set to **`NULL`** (permitted by a database `CHECK` constraint **only** when status is `REDACTED_ERASED`), the user's personal Data Encryption Key (DEK) is permanently destroyed (**crypto-shredding** so encrypted PII in historical logs/backups becomes undecipherable ciphertext), and an external **erasure tombstone** (`user_id` + `erased_at` only, zero PII) is recorded so that if a database backup is ever restored after a disaster, erased users are automatically re-erased before traffic resumes (`DR-RESTORE-04`).
- **Exact Decision Required from Project Owner**:
  1. Approve **`CP-P0-002`**: Schema constraint allowing `phone_e164 = NULL` strictly when `account_lifecycle_status = 'REDACTED_ERASED'`.
  2. Approve the **DPDP Privacy & Crypto-Shredding Architecture**: Never storing raw Aadhaar numbers (last-4 mask `XXXX-XXXX-1234` only), encrypting PAN and Bank Account numbers with per-user DEKs (`AES-256-GCM`), destroying the per-user DEK on erasure, and replaying erasure tombstones on disaster-recovery backup restores.
- **Recommended Option**: **APPROVE** `CP-P0-002` and the DPDP Privacy Architecture.
- **Viable Alternatives**:
  - *Alternative 7A (Hard `DELETE` the user row from PostgreSQL on erasure)*: Violates foreign-key integrity on historical `HarvestRecord` / `ProduceLot` lineage and breaks the `audit_events` actor reference integrity.
- **Advantages & Disadvantages**:
  - **Pros**: 100% compliant with DPDP Act 2023 erasure rights while keeping produce-lot food-safety traceability, tax records, and cryptographic audit chains intact; prevents "zombie PII resurrection" during backup restores.
  - **Cons**: Requires managing per-user DEKs wrapped by the KMS Customer Master Key (`$3.15–$18.50/mo` included in `DOC-ARC-003` Line 12).
- **Estimated Implementation & Operational Cost**: Included in KMS line item (`$1.05–$3.15/mo` at launch).
- **Security, Compliance & Operational Implications**: Satisfies DPDP Act 2023 consent (`en`/`hi`/`mr`), right to data export, right to erasure, and UIDAI Aadhaar masking regulations (`REQ-P0-PRV-001`, `REQ-P0-PRV-002`).
- **Residual Risks**: **`RSK-006` (Mitigated)**: Erasure is permanent and irreversible once the per-user DEK is destroyed; users must complete explicit confirmation before erasure executes.
- **Dependencies**: Blocks Gate 3 `user_accounts` and `user_pii_vault` table DDL migration #1.
- **Evidence & References**: `DOC-SEC-001 v1.1.0` (Section 3), `DOC-REQ-001 v1.1.0` (`REQ-P0-PRV-001`, `REQ-P0-PRV-002`, `BR-P0-16`, `CP-P0-002`), `DOC-ADR-001 v1.1.0` (`ADR-0008`), `DOC-PRJ-003 v1.1.3` (`DEC-008`, `RSK-006`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 8: Finance, Precision, Tax Snapshots & Domain Business Rules

#### `OD-08` (`DOC-DOM-001` / `DOC-INT-001` / `DOC-GOV-WU-P0-24`): Financial Decimal Precision (`HALF_EVEN`), Immutable Tax Snapshots & Accredited Organic Certification Boundary
- **Current Status**: `Proposed — Pending Owner Approval`
- **Plain-Language Context**:
  1. **Financial Precision & Tax Snapshots**: Floating-point math causes paise rounding errors across multi-line invoices, and changing a GST/tax rate in master settings must never retroactively alter historical subscription or marketplace invoices. The architecture specifies `NUMERIC(18,4)` for internal unit calculations, `NUMERIC(18,2)` with banker's rounding (`HALF_EVEN`) for final currency amounts, and storing an **immutable JSONB tax snapshot** on every transaction at the moment of billing.
  2. **Organic Certification Truthfulness (`BR-P0-18` / `RSK-007`)**: In India, a produce lot cannot legally be marketed as `'CERTIFIED_ORGANIC'` merely because a farmer followed internal organic advisory rules (`INT-06`). To prevent regulatory liability with APEDA/NPOP/FSSAI, the system restricts self-assessed compliance to `'ORGANIC_ADVISORY_ELIGIBLE'` or `'IN_CONVERSION'` and requires an active **`ExternalOrganicCertificate`** issued by an accredited certification body before a `ProduceLot` can be marked `'CERTIFIED_ORGANIC'`.
- **Exact Decision Required from Project Owner**:
  1. Confirm the **Financial Precision & Immutable Tax Snapshot Rule** (`NUMERIC(18,4)` internal / `NUMERIC(18,2)` `HALF_EVEN` display rounding + immutable JSONB tax snapshot per invoice/order).
  2. Confirm the **Organic Certification Legal Boundary (`BR-P0-18`)** (requiring an accredited certification body certificate record before allowing the `'CERTIFIED_ORGANIC'` label on any `ProduceLot`).
- **Recommended Option**: **APPROVE** both financial and organic certification business rules.
- **Viable Alternatives**: None recommended—floating-point currency storage and unverified `'CERTIFIED_ORGANIC'` claims create direct financial and legal exposure.
- **Advantages & Disadvantages**:
  - **Pros**: Eliminates cumulative rounding drift, protects historical tax audits, and insulates the platform from FSSAI/NPOP false-labeling penalties.
  - **Cons**: Farmers without a formal third-party organic certificate will see their lots labeled `'ORGANIC_PRACTICE_SELF_DECLARED'` or `'IN_CONVERSION'` rather than `'CERTIFIED_ORGANIC'`.
- **Estimated Implementation & Operational Cost**: Zero additional infrastructure cost.
- **Security, Compliance & Operational Implications**: Protects statutory GST compliance and NPOP/PGS-India regulatory compliance (`QA-SEM-002`).
- **Residual Risks**: **`RSK-007` (Mitigated)**: Uploading a forged PDF certificate is mitigated by recording the Certification Body accreditation ID, validity dates, and pinned `standardVersionId` in the audit trail.
- **Dependencies**: Applies to `INT-04` (Payment Gateway contract), `INT-06` (Organic Certification contract), and `ProduceLot` domain schema.
- **Evidence & References**: `DOC-DOM-001 v1.1.0`, `DOC-INT-001 v1.1.0` (`INT-04`, `INT-06`), `DOC-REQ-001 v1.1.0` (`REQ-P0-TRC-003`, `BR-P0-17`, `BR-P0-18`), `DOC-GOV-WU-P0-24 v1.0.0`.
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 9: Voice, AI, Untrusted Input & Consent Controls

#### `OD-09` (`DEC-007` / `ADR-0007` / `RSK-008`): Voice Draft Quarantine (`VOICE-001`..`022`), `<0.60` Confidence Block & Ban on Administrative Voice Mutations
- **Current Status**: `Proposed — Pending Owner Approval`
- **Plain-Language Context**: Farmers can speak in English (`en-IN`), Hindi (`hi-IN`), or Marathi (`mr-IN`) to log field activities or harvest drafts hands-free. However, rural background noise (tractors, wind), regional dialects, or adversarial speech ("prompt injection") could cause an AI speech model to misinterpret quantities, dates, or plot names.
  - Under **`ADR-0007` (`VOICE-001`..`VOICE-022`)**, voice input **never** writes directly to live farm tables. Every voice entry creates a quarantined **`VoiceDraft` (`DRAFT_PENDING_CONFIRMATION`)** with per-field confidence scores (`HIGH >= 0.85`, `MEDIUM 0.60–0.84`, `LOW < 0.60`).
  - If any required field has **confidence `< 0.60`**, the "Confirm" button is **blocked** until the farmer manually edits or re-records that field (`BR-P0-14`).
  - Furthermore, **high-risk administrative actions** (changing land boundaries, altering ownership shares, changing phone numbers/bank accounts, approving `>20%` spatial overrides, or deleting accounts) are **permanently banned from voice entry**.
- **Exact Decision Required from Project Owner**:
  1. Approve the **Voice Draft Quarantine & Confidence Gating Architecture (`ADR-0007` / `DEC-007`)** (`VOICE-001`..`VOICE-022`, `<0.60` low-confidence block, mandatory human confirmation, TTS readback support, and permanent ban on administrative voice commands).
- **Recommended Option**: **APPROVE** `ADR-0007` (`DEC-007`).
- **Viable Alternatives**:
  - *Alternative 9A (Auto-save high-confidence `>= 0.90` voice entries without human confirmation)*: Saves one tap on the mobile screen, but a single misheard herbicide dosage or harvest weight corrupts the immutable audit log and inventory ledger (`RSK-008`).
- **Advantages & Disadvantages**:
  - **Pros**: Gives Marathi/Hindi/English farmers effortless hands-free draft creation while guaranteeing 100% human-verified accuracy in the permanent farm database.
  - **Cons**: Requires one explicit human confirmation tap (with optional TTS voice readback in the farmer's language) before a voice draft becomes an official record.
- **Estimated Implementation & Operational Cost**: Voice STT (`INT-12`) + TTS readback (`INT-13`) + NLU draft extraction (`INT-14`) costs an estimated **`$0.0616` (`₹5.17`) per active voice-using farmer per month** (based on 12 voice entries/month $\times$ 20 seconds each; `DOC-ARC-003` Lines 18–19). In Phase 0 Gate 3, voice adapters run as deterministic mocks (`$0.00/mo`).
- **Security, Compliance & Operational Implications**: Strips prompt-injection tokens from speech transcripts before NLU extraction and enforces tenant entitlement flag `voice_input_enabled` (`REQ-P0-TEN-003`).
- **Residual Risks**: **`RSK-008` (Mitigated)**: User habituation ("blindly tapping confirm"); mitigated by highlighting medium-confidence (`0.60–0.84`) fields in amber and hard-blocking low-confidence (`<0.60`) fields until manually corrected.
- **Dependencies**: Uses `INT-12`, `INT-13`, `INT-14` integration contracts (`OD-11`).
- **Evidence & References**: `DOC-ARC-004 v1.0.0`, `DOC-ADR-001 v1.1.0` (`ADR-0007`), `DOC-REQ-001 v1.1.0` (`REQ-P0-VOI-001`..`002`, `BR-P0-14`), `DOC-PRJ-003 v1.1.3` (`DEC-007`, `RSK-008`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 10: Architecture, Operational & Security Residual Risks (`OD-10A` vs. `OD-10B` Reassessment)

#### `OD-10A` & `OD-10B` (`RSK-001`..`RSK-013`): Separation of Gate 2 Design-Boundary Acknowledgment (`OD-10A`) from Evidence-Based Runtime Residual Risk Acceptance (`OD-10B`)
- **Current Status**:
  - **`OD-10A` (Category 4 — Gate 2 Design Trade-Off Acknowledgment)**: `Pending Owner Authorization at Gate 2`
  - **`OD-10B` (Category 5 — Runtime-Evidence-Dependent Risk Sign-Off)**: `Proposed for DEFERRED Status Until Gate 4 / Gate 5 Test Evidence Exists`
- **Plain-Language Context (No Blanket Pre-Test Risk Acceptance)**:
  In `v1.0.0`, `OD-10` asked the Project Owner to accept disclosed residual risks at Gate 2 *"subject to Gate 4 verification"*. Under `WU-P0-28` reassessment, **no blanket risk acceptance is requested or permitted before runtime verification evidence exists**. Instead, `OD-10` is strictly divided into:
  1. **`OD-10A` (Gate 2 Pre-Implementation Design Authorization — Category 4)**: The Project Owner acknowledges the *architectural design boundaries* so Gate 3 code and schemas can be built:
     - In `SAAS_SHARED`, tenant isolation is enforced via PostgreSQL `FORCE ROW LEVEL SECURITY` + single-bind transaction latch `app_bind_tenant_context()` + composite FKs (`RSK-002`), whereas physical database isolation against runtime DB-role compromise is provided in `STANDALONE_DEDICATED`.
     - Audit tampering by a privileged DBA (`RSK-004`) is mitigated by exporting hourly (`60m`) `checkpoint_hash` records to an independent WORM witness bucket (`AuditWitnessAnchorPort`).
     - PostGIS Level B & Level D spatial tests (`RSK-001`) will execute against genuine `postgis/postgis:16-3.4-alpine` in Docker Compose and GitHub Actions CI.
  2. **`OD-10B` (Gate 4 / Gate 5 Evidence-Based Residual Risk Sign-Off — Category 5)**: **Deferred to Gate 4 / Gate 5**. The Project Owner does **not** accept operational or security residual risks (`RSK-001`..`RSK-012`) today. Risk acceptance will be evaluated only at Gate 4/5 after all **82 deterministic test catalog rows (`95` test IDs)** and **15 mutation tests (`15/15` killed mutants)** have been executed and independently verified.
- **Exact Decision Required from Project Owner**:
  1. **`OD-10A`**: Authorize proceeding with the proposed mitigation designs at Gate 2 (without waiving runtime proof).
  2. **`OD-10B`**: Defer final residual-risk acceptance (`RSK-001`..`RSK-012`) to Gate 4 / Gate 5 until full runtime test execution evidence is delivered.
- **Recommended Option**: **APPROVE `OD-10A` (Design Authorization Only)** AND **DEFER `OD-10B` (Final Residual Risk Acceptance) to Gate 4 / Gate 5**.
- **Evidence & References**: `DOC-GOV-029 v1.0.0` (Section 4.1), `DOC-PRJ-003 v1.1.3` (`RSK-001`..`RSK-013`), `DOC-SEC-001 v1.1.0`, `DOC-DB-001 v1.1.0`, `DOC-TST-001 v1.1.0`.
- **Project Owner Response**:
  - `OD-10A` (Authorize Mitigation Designs for Gate 3 Build): `[ ] APPROVE (Recommended)` / `[ ] REQUEST REVISION`
  - `OD-10B` (Final Residual Risk Acceptance): `[ ] DEFER UNTIL GATE 4 RUNTIME TEST EVIDENCE EXISTS (Recommended)`

---

### Cluster 11: Phase 0 Scope, Gate 2 Exit Criteria & Gate 3 Prerequisites

#### `OD-11` (`DOC-INT-001` / `REQ-P0-INT-001`): Gate 3 External Integration Scope (14 Provider-Neutral Contracts with Zero-Cost Deterministic Mocks vs. Live Third-Party Credentials)
- **Current Status**: `Proposed — Pending Owner Approval` (**Category 1 — Required Before Foundation Engineering**)
- **Plain-Language Context**: KrishiSetu defines 14 provider-neutral integration interfaces (`INT-01`..`INT-14`). Under the Zero-Cost MVP Strategy (`DOC-GOV-029`), all 14 ports are implemented in Phase 0 as strict TypeScript hexagonal interfaces backed by **zero-cost deterministic mock adapters (`$0.00/mo`)** with boot-time production guards (`SAFE-01`..`SAFE-04` preventing mock adapters from booting if `NODE_ENV === 'production'`).
- **Exact Decision Required from Project Owner**:
  - Confirm that in **Phase 0 (Gates 3 & 4)**, all 14 integration contracts (`INT-01`..`INT-14`) will run via **zero-cost deterministic contract-verified mocks (`Live Integration Status: NOT CONNECTED`)**, deferring paid third-party vendor credentials to Pilot Deployment Readiness.
- **Recommended Option**: **APPROVE** deterministic mock adapters behind the 14 hexagonal ports for Phase 0 (`Gates 3–4`).
- **Evidence & References**: `DOC-INT-001 v1.1.0` (`INT-01`..`INT-14`), `DOC-REQ-001 v1.1.0` (`REQ-P0-INT-001`), `DOC-GOV-029 v1.0.0` (Section 7).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

#### `OD-12` (`DOC-REQ-001` / `DOC-REQ-002` / `DOC-TST-001` / `DOC-GOV-029`): Phase 0 Day-1 Language Scope (`en-IN`, `hi-IN`, `mr-IN`), Zero-Cost Gate 3 Foundation Work Plan (`WU-P0-29`..`40`) & Independent QA Lock
- **Current Status**: `Proposed — Pending Owner Approval` (**Category 1 — Required Before Foundation Engineering**)
- **Plain-Language Context**: Locks the exact boundaries of Phase 0 Gate 3 & Gate 4 zero-cost execution:
  1. **Day-1 Language Pack (`REQ-P0-EXT-001`)**: Support **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Marathi (`mr-IN`)** in Phase 0 i18n catalogs, consent records, and voice draft schemas; defer additional regional languages to Phase 1+ (`DEF-008`).
  2. **Zero-Cost Gate 3 Foundation Work Plan (`WU-P0-29`..`WU-P0-40` in `DOC-GOV-029` Sec 5)**: Limit Gate 3 strictly to the NestJS modular monolith backend, PostgreSQL 16 + PostGIS 3.4 schema migrations, RLS policies, domain invariants (`BR-P0-01`..`18`), 14 integration ports + zero-cost deterministic mocks, OpenAPI 3.1 v0.1 contract endpoints, local Docker Compose (`postgis/postgis:16-3.4-alpine` + `MinIO WORM`) + in-process (`PGLite` + Karney Geodesic) test harness, and the 4 reserved Section 20 extension-point schema hooks. No farmer-facing UI workbenches or Phase 1–6 modules in Phase 0.
  3. **Independent QA Lock (`DOC-TST-001`)**: Gate 4 must execute all **82 deterministic test catalog rows (`95` test IDs)** and **15 mutation tests (`110` total test IDs)** under exclusive Agent 8/9 ownership.
- **Exact Decision Required from Project Owner**:
  - Approve the **Phase 0 Day-1 Language Pack (`en-IN`, `hi-IN`, `mr-IN`)**, the **Zero-Cost Gate 3 Foundation Work Plan (`WU-P0-29`..`40`)**, and the **110-Test Independent QA Manifest Lock**.
- **Recommended Option**: **APPROVE** `OD-12`.
- **Evidence & References**: `DOC-GOV-029 v1.0.0` (Section 5), `DOC-REQ-001 v1.1.0`, `DOC-REQ-002 v1.1.1`, `DOC-TST-001 v1.1.0`.
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

## Five-Category Decision Separation & Recommended Decision Sequence

### 1. Explicit Separation Across the 5 Governance Categories (`WU-P0-28`)
1. **Category 1 — Decisions Required Before Foundation Engineering (`Gate 2 Exit -> Gate 3 Entry`)**:
   - **`CP-GOV-001`** (Zero-Cost Local/CI Runtime Authorization for Gates 3 & 4)
   - **`OD-02`** (Dual-Tier Multi-Tenancy & PostgreSQL `FORCE ROW LEVEL SECURITY`)
   - **`OD-03`** (4-Level PostGIS Verification in Docker/CI, WGS84 Geodesic Area `CP-P0-001` & `>20%` `LAND_OWNER` Override)
   - **`OD-04`** (Offline Outbox Conflict Quarantine, Revoked-Manager Block & Immutable Display IDs with `UNK` Fallback)
   - **`OD-05`** (OTP-Only Auth via Local Mock OTP, Challenge-Bound 30m Lockout `CP-P0-003`, 15m Phone Cooldown & Canonical 15-Capability RBAC `CP-P0-004`)
   - **`OD-06`** (Serialized Per-Tenant SHA-256 Audit Chain, 1-Hour Checkpoints & External/MinIO WORM Witness Port)
   - **`OD-07`** (DPDP Nullifying Phone Erasure `phone_e164 = NULL` `CP-P0-002`, Per-User DEK Crypto-Shredding & Backup Tombstones)
   - **`OD-08`** (`HALF_EVEN` Financial Decimal Precision, Immutable JSONB Tax Snapshots & Accredited Organic Certificate Rule)
   - **`OD-09`** (Voice Draft Quarantine `VOICE-001`..`022`, `<0.60` Confidence Block & Ban on Admin Voice Commands)
   - **`OD-11`** (14 Provider-Neutral Hexagonal Ports with Zero-Cost Deterministic Mocks & `SAFE-01`..`04` Production Guards)
   - **`OD-12`** (`en`/`hi`/`mr` Day-1 Languages, Zero-Cost Gate 3 Work Plan `WU-P0-29`..`40` & 110-Test Independent QA Lock)
2. **Category 2 — Engineering Decisions Delegated to Architecture & Engineering Agents (No Owner Action Required)**:
   - Internal `UUIDv7` 128-bit binary structure, RFC 8785 JCS JSON canonicalization, RFC 9457 Problem Details JSON format, composite index naming conventions, raw-buffer webhook HMAC mechanics, and individual test case scripts.
3. **Category 3 — Decisions Deferred Until Pilot Deployment Readiness (`Pre-Pilot Cloud Gate`)**:
   - **`OD-01`** (`DEC-001` / `ADR-0001`: Commercial Cloud Provider selection between GCP India `asia-south1` and AWS India `ap-south-1`, paid monthly hosting topology Scenario 1A `$80.83/mo` vs. Scenario 1B `$257.91/mo`, and live paid vendor contracts for DLT SMS, Speech, and Payments).
4. **Category 4 — Decisions Requiring Explicit Architectural Design Trade-Off Acknowledgment (At Gate 2)**:
   - **`OD-10A`** (Acknowledging the architectural design boundary between `SAAS_SHARED` shared-role RLS and `STANDALONE_DEDICATED` isolated databases, and the 1-hour WORM checkpoint window design, so Gate 3 schemas can be built without waiving runtime security proof).
5. **Category 5 — Decisions Requiring Evidence from Runtime Testing (Deferred to Gate 4 / Gate 5)**:
   - **`OD-10B`** (Final operational & security residual-risk acceptance across `RSK-001`..`RSK-012`, strictly deferred until all 95 deterministic tests and 15/15 mutation tests pass across Levels A, B, C, and D in Gate 4).

---

## Master Consolidated Gate 2 Decision Register (`v1.2.0` Approved Sign-Off Record)

On `2026-11-30`, the Project Owner formally issued the Gate 2 directive:
> **"APPROVE CATEGORY 1 (CP-GOV-001, OD-02, OD-03, OD-04, OD-05, OD-06, OD-07, OD-08, OD-09, OD-11, OD-12) AND CATEGORY 4 (OD-10A). DEFER OD-01 TO PILOT DEPLOYMENT READINESS AND OD-10B TO GATE 4/5 RUNTIME EVIDENCE. AUTHORIZE GATE 3 AND WU-P0-29."**

| Consolidated ID | Governance Category | Legacy IDs Consolidated | Decision Title | Recommended Action at Gate 2 (`$0.00/mo` Upfront Spend) | Recorded Project Owner Decision (`2026-11-30`) |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **`CP-GOV-001`** | **Cat 1: Required Before Gate 3** | `DOC-GOV-029`, `DOC-PRJ-001` | Authorize Zero-Cost Local/CI Stack (`Docker PostGIS 16-3.4 + MinIO WORM + PGLite + 14 Mocks`) for Gates 3 & 4 | **APPROVE** (`$0.00/mo` MVP development runtime) | **`APPROVED (2026-11-30)`** |
| **`OD-01`** | **Cat 3: Deferred to Pilot** | `DEC-001`, `ADR-0001` | Commercial Cloud Provider (GCP vs AWS India) & Paid Monthly Topology (`$81/mo` vs `$258/mo`) | **DEFER UNTIL PILOT DEPLOYMENT READINESS** (Enforce Portability Guardrails `PORT-01`..`06`) | **`DEFERRED UNTIL PILOT DEPLOYMENT READINESS (2026-11-30)`** |
| **`OD-02`** | **Cat 1: Required Before Gate 3** | `DEC-002`, `ADR-0002` | Dual-Tier Multi-Tenancy (`SAAS_SHARED` + `STANDALONE_DEDICATED`) & 10-Layer PostgreSQL RLS | **APPROVE** Dual-Tier Schema & `FORCE ROW LEVEL SECURITY` + Single-Bind Latch | **`APPROVED (2026-11-30)`** |
| **`OD-03`** | **Cat 1: Required Before Gate 3** | `DEC-003`, `ADR-0003`, `CP-P0-001`, `RSK-001`, `RSK-003` | 4-Level PostGIS Verification (Docker/CI), WGS84 Spheroidal Area (`CP-P0-001`) & `>20%` `LAND_OWNER` Override | **APPROVE** 4-Level PostGIS Strategy + `CP-P0-001` + `>20%` `LAND_OWNER` Override | **`APPROVED (2026-11-30)`** |
| **`OD-04`** | **Cat 1: Required Before Gate 3** | `DEC-004`, `ADR-0004`, `ADR-0008`, `RSK-009` | Offline Outbox Sync, Temporal Revocation Check, Conflict Quarantine & Immutable Display IDs (`UNK`) | **APPROVE** Conflict Quarantine + Revoked-Manager Block + `UNK` Display IDs + Mutable Alias | **`APPROVED (2026-11-30)`** |
| **`OD-05`** | **Cat 1: Required Before Gate 3** | `DEC-005`, `DEC-009`, `ADR-0005`, `CP-P0-003`, `CP-P0-004`, `RSK-005` | OTP-Only Auth (`$0` Mock Adapter), Challenge-Bound 30m Lockout (`CP-P0-003`) & Canonical 15-Capability RBAC (`CP-P0-004`) | **APPROVE** `CP-P0-003` + `CP-P0-004` (`LAND_OWNER` Domain Authority; `PLATFORM_ADMIN` Blocked) | **`APPROVED (2026-11-30)`** |
| **`OD-06`** | **Cat 1: Required Before Gate 3** | `DEC-006`, `ADR-0006`, `RSK-004` | Serialized Per-Tenant SHA-256 Audit Chain, 1-Hour Checkpoints & External/MinIO WORM Witness Port | **APPROVE** Serialized Audit Chain + 1-Hour Checkpoints + WORM Witness Anchor Port | **`APPROVED (2026-11-30)`** |
| **`OD-07`** | **Cat 1: Required Before Gate 3** | `DEC-008`, `ADR-0008`, `CP-P0-002`, `RSK-006` | DPDP Nullifying Erasure (`phone_e164 = NULL` `CP-P0-002`), Per-User DEK Crypto-Shredding & Backup Tombstones | **APPROVE** `CP-P0-002` + `LocalVaultKmsAdapter` DEK Crypto-Shredding + Restore Tombstones | **`APPROVED (2026-11-30)`** |
| **`OD-08`** | **Cat 1: Required Before Gate 3** | `BR-P0-17`, `BR-P0-18`, `RSK-007`, `RSK-010` | `HALF_EVEN` Decimal Precision, Immutable Tax Snapshots & Accredited Organic Certificate Boundary | **APPROVE** `NUMERIC(18,4)`/`(18,2)` `HALF_EVEN` + JSONB Tax Snapshot + Accredited CB Rule | **`APPROVED (2026-11-30)`** |
| **`OD-09`** | **Cat 1: Required Before Gate 3** | `DEC-007`, `ADR-0007`, `RSK-008` | Voice Draft Quarantine (`VOICE-001`..`022`), `<0.60` Confidence Block & Ban on Admin Voice Commands | **APPROVE** `VoiceDraft` Quarantine + `<0.60` Block + Human Confirmation + Admin Voice Ban | **`APPROVED (2026-11-30)`** |
| **`OD-10A`** | **Cat 4: Design Trade-Off Ack** | `RSK-002`, `RSK-004` | Pre-Implementation Design Boundary Acknowledgment (`SAAS_SHARED` RLS vs `STANDALONE_DEDICATED` DB & 1h WORM Window) | **APPROVE DESIGN BOUNDARY FOR GATE 3 BUILD** (Does not waive Gate 4 runtime proof) | **`APPROVED — DESIGN BOUNDARY AUTHORIZED (2026-11-30)`** |
| **`OD-10B`** | **Cat 5: Requires Runtime Proof** | `RSK-001`..`RSK-012` | Final Operational & Security Residual Risk Acceptance (Contingent on 95 Tests + 15 Mutants in Gate 4) | **DEFER TO GATE 4 / GATE 5** (No blanket risk acceptance before runtime test evidence exists) | **`DEFERRED TO GATE 4/5 RUNTIME EVIDENCE (2026-11-30)`** |
| **`OD-11`** | **Cat 1: Required Before Gate 3** | `REQ-P0-INT-001`, `DOC-INT-001` | Phase 0 Gate 3 Integration Scope (14 Provider-Neutral Ports with `$0` Deterministic Mocks & `SAFE-01`..`04` Guards) | **APPROVE** Deterministic Mocks Behind All 14 Ports in Phase 0 (`Live Status: NOT CONNECTED`) | **`APPROVED (2026-11-30)`** |
| **`OD-12`** | **Cat 1: Required Before Gate 3** | `REQ-P0-EXT-001`..`002`, `DOC-TST-001` | Day-1 Languages (`en`, `hi`, `mr`), Zero-Cost Gate 3 Foundation Work Plan (`WU-P0-29`..`40`) & 110-Test QA Lock | **APPROVE** `en`/`hi`/`mr` Day-1 Pack + Foundation-Only Gate 3 Work Plan + 110-Test QA Lock | **`APPROVED (2026-11-30)`** |

---

## Gate 2 Approval & Gate 3 Authorization Record
- **Gate 2 Status**: **APPROVED BY PROJECT OWNER (`2026-11-30`)**.
- **Gate 3 Status**: **AUTHORIZED BY PROJECT OWNER (`WU-P0-29` Authorized & Executed)**.
