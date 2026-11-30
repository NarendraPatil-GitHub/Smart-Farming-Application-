# KrishiSetu (`Argon`) Smart Farm Platform — Project Owner Gate 2 Decision Pack

- **Document ID**: `DOC-GOV-028` (`/docs/28_PROJECT_OWNER_DECISION_PACK.md`)
- **Work Unit**: `WU-P0-27` — Project Owner Decision Pack Preparation (Gate 2)
- **Version**: `1.0.0`
- **Status**: `Prepared for Project Owner Decision (Gate 2 Remains ON HOLD; Gate 3 NOT AUTHORIZED)`
- **Prepared By**: Agent 1 (Engineering Orchestrator) & Agent 10 (Release Governance Engineer)
- **Reviewed By**: Agent 8 (Independent QA) & Agent 9 (Security & Privacy Review Engineer)
- **Approval Authority**: Project Owner
- **Verified GitHub Baseline Commit**: `80360419e1215fedbe760b338c61c3f4659c7604` (`2026-11-30T18:09:17Z`, parent `4b0957909b6ee4b76ea82d10fabe3333fe124e9f`)
- **Governance Scope**: Decision preparation only. Zero application code, database migrations, farmer UI, or test execution claims.

---

## Executive Summary

### 1. Purpose of This Decision Pack
During Phase 0 (`Gates 0–2`), the engineering team and independent reviewer produced 26 governance, requirements, architecture, security, database, integration, and QA specification documents (`v1.0.0` through `v1.1.3`). Across those documents, **9 Owner Decisions (`DEC-001`..`DEC-009`)**, **8 Architecture Decision Records (`ADR-0001`..`ADR-0008`)**, **4 Requirement Change Proposals (`CP-P0-001`..`CP-P0-004`)**, and **13 Risks (`RSK-001`..`RSK-013`)** were logged—along with secondary decision items in `DOC-GOV-WU-P0-24` (covering financial precision, provisional offline IDs, integration stub scope, and Day-1 languages).

This document **consolidates and deduplicates** all pending Gate 2 items into **12 clear, business-readable Project Owner Decisions** organized across **11 logical clusters**, separates **Already-Approved Baselines** from **Pending Gate 2 Decisions**, and removes **Routine Engineering Implementation Details** from the Project Owner's workload.

### 2. What Is Already Approved vs. What Is Pending
- **Already Approved & Frozen (No Owner Action Needed)**:
  - **Master Specification (`SPEC-MASTER-1.0`) & Documentation Governance (`GOV-DOC-1.0`)**: Approved immutable baselines.
  - **Gate 0 Repository Reset (`DOC-PRJ-002`, `DOC-ARC-001`)**: Premature Turn-1 prototype removed and replaced with frozen `/src/App.tsx` placeholder (`146 B`, SHA-256 `d3368453...`).
  - **Gate 1 Functional Requirements Baseline (`DOC-REQ-001` Sec 2 & `DOC-REQ-002`)**: All 32 Phase 0 requirements (`REQ-P0-TEN-001` through `REQ-P0-EXT-002`) and 18 Business Rules (`BR-P0-01`..`BR-P0-18`) are retained as the approved Gate 1 baseline.
  - **Gate 1 Pre-Implementation QA Catalog (`DOC-TST-001 v1.1.0`)**: 82 deterministic test catalog rows (`95` individual test IDs) + `15` mandatory mutation tests (`110` total test IDs) are specified (`0` implemented, `0` executed).
- **Pending Project Owner Decision at Gate 2 (`12 Consolidated Decisions`)**:
  - **5 Hard Gate 2 Blockers (Priority Tier 1)**: Decisions where a choice between distinct business/cost/infrastructure paths is required before Gate 3 scaffolding and database migrations can begin.
  - **5 Core Architectural & Compliance Confirmations (Priority Tier 2)**: Proposed technical architectures and requirement clarifications (`CP-P0-001`..`004`) that have a single evidence-backed recommended default.
  - **2 Governance & Residual Risk Acceptances (Priority Tier 3)**: Formal acceptance of disclosed residual security/operational risks and Phase 0 Gate 3 scope boundaries.

### 3. Quick-Glance Blocking Decisions & Recommended Defaults

| Priority Rank | Consolidated Decision ID | Linked Artifacts | Why It Blocks Gate 3 | Evidence-Backed Recommended Default |
| :---: | :--- | :--- | :--- | :--- |
| **1 (Blocker)** | **`OD-01`** *(Cluster 1)* | `DEC-001`, `ADR-0001`, `DOC-ARC-003` | Cannot write cloud IaC/Terraform or provision managed PostgreSQL/Storage without choosing primary cloud & initial topology. | **Option 1A (GCP India `asia-south1` Mumbai)** *or* **Option 1B (AWS India `ap-south-1` Mumbai)** — Start with **Scenario 1A (`$80.83/mo` incl. GST)** for 100-farmer field trial, upgrading to **Scenario 1B (`$257.91/mo` incl. GST)** for commercial launch. |
| **2 (Blocker)** | **`OD-02`** *(Cluster 2)* | `DEC-002`, `ADR-0002`, `RSK-002` | Defines every table's primary/foreign key schema (`tenant_id`) and whether shared-DB residual risk is acceptable for smallholders. | **Approve Dual-Tier (`SAAS_SHARED` + `STANDALONE_DEDICATED`)** with PostgreSQL `FORCE ROW LEVEL SECURITY` + single-bind transaction latch and accept disclosed shared-role residual risk. |
| **3 (Blocker)** | **`OD-03`** *(Cluster 3)* | `DEC-003`, `ADR-0003`, `CP-P0-001`, `RSK-001`, `RSK-003` | Local AI Studio workspace lacks native C/C++ PostGIS (`RSK-001`); must authorize where Level B/D PostGIS tests run and approve `>20%` land-owner override rules. | **Approve 4-Level PostGIS Verification** (run Level B/D in GitHub Actions `postgis/postgis:16-3.4` + cloud staging DB) + **Approve `CP-P0-001`** (WGS84 geodesic area, `<=5%` valid, `5–20%` ack, `>20%` `LAND_OWNER` override with evidence). |
| **4 (Blocker)** | **`OD-05`** *(Cluster 5)* | `DEC-005`, `DEC-009`, `ADR-0005`, `CP-P0-003`, `CP-P0-004`, `RSK-005` | Defines authentication tables, OTP lockout rules, and who can override spatial discrepancies or mutate farm data (`LAND_OWNER` vs `FARM_MANAGER` vs `PLATFORM_ADMIN`). | **Approve OTP-Only Phase 0 Auth + Challenge-Bound Lockout (`CP-P0-003`) + Canonical 15-Capability RBAC Matrix (`CP-P0-004`)**. |
| **5 (Blocker)** | **`OD-07`** *(Cluster 7)* | `DEC-008`, `ADR-0008`, `CP-P0-002`, `RSK-006` | Directly alters `user_accounts.phone_e164` DDL column nullability constraint and encryption key hierarchy before migration #1 is written. | **Approve `CP-P0-002`** (`phone_e164 = NULL` only when `account_lifecycle_status = 'REDACTED_ERASED'`, per-user DEK crypto-shredding, and backup erasure tombstones). |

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

#### `OD-01` (`DEC-001` / `ADR-0001`): Primary Cloud Provider Selection & Initial Deployment Topology
- **Current Status**: `Proposed — Pending Owner Approval` (**Hard Gate 2 Blocker**)
- **Plain-Language Context**: KrishiSetu requires all farmer data to reside physically in India (DPDP Act 2023 compliance), with managed PostgreSQL 16 + PostGIS (spatial mapping), immutable WORM object storage (for tamper-evident audit checkpoints), and a secondary Indian disaster recovery (DR) region. Under our reproducible 17-criterion rubric (`0–5` integer scale, `DOC-ARC-003 v1.1.0`), **GCP India (`4.74 / 5.00`)** and **AWS India (`4.72 / 5.00`)** are in a statistical tie (`< 0.5%` difference), while Azure India (`4.34 / 5.00`) and domestic Indian sovereign clouds (`2.68 / 5.00`) trail due to secondary region PaaS gaps or manual PostGIS/DBA overhead.
- **Exact Decision Required from Project Owner**:
  1. Select the **Primary Cloud Provider** for India production deployment: **Option 1A (GCP India: `asia-south1` Mumbai + `asia-south2` Delhi)** OR **Option 1B (AWS India: `ap-south-1` Mumbai + `ap-south-2` Hyderabad)**.
  2. Select the **Initial Launch Topology Budget**: **Scenario 1A (Non-HA 100-Farmer Field Trial at `$80.83/mo` / `₹6,790/mo` incl. 18% GST)** OR **Scenario 1B (Production Multi-AZ High-Availability Day-1 Launch for 100–250 Farmers at `$257.91/mo` / `₹21,664/mo` incl. 18% GST)**.
  3. Confirm that **cross-cloud portability is treated as an engineering design objective** (standard Docker/OCI containers, standard PostgreSQL 16 + PostGIS SQL, S3-compatible storage APIs, and 14 provider-neutral integration adapters requiring an estimated `3–5 days` of DevOps migration effort to switch clouds—not "zero-effort instant switching").
- **Recommended Option**:
  - **Primary Recommendation**: **Option 1A — GCP India (`asia-south1` Mumbai + `asia-south2` Delhi)** if your Day-1 priority is **lower idle SaaS compute cost** (Cloud Run scale-to-zero), **native Marathi (`mr-IN`), Hindi (`hi-IN`), and English (`en-IN`) speech-to-text/text-to-speech (`Chirp 2`)** without needing an external voice vendor on Day 1, and seamless integration with the current AI Studio / Google Cloud workflow.
  - **Co-Equal Alternative**: **Option 1B — AWS India (`ap-south-1` Mumbai + `ap-south-2` Hyderabad)** if your priority is **Phase 1D managed IoT sensor ingestion (`AWS IoT Core`)** and enterprise agribusiness familiarity (requires plugging in `Sarvam AI`, `Google`, or `Azure` behind adapter `INT-12`/`INT-13` for neural Marathi voice readback).
  - **Recommended Initial Topology**: Start with **Scenario 1A (`$80.83/mo` incl. GST)** during Gate 3/4 and initial 100-farmer field validation, then flip the Terraform `multi_az = true` flag to **Scenario 1B (`$257.91/mo` incl. GST)** prior to commercial SLA onboarding.
- **Viable Alternatives**:
  - *Alternative 1C (Azure India — Pune + Chennai)*: Viable (`4.34/5.00`), strong speech support, but Chennai secondary region has fewer availability-zone capabilities than AWS Hyderabad or GCP Delhi.
  - *Alternative 1D (Indian Sovereign Cloud — Yotta / CtrlS / E2E)*: Lowest raw bandwidth egress fees (`~₹1.5–₹3/GB`), but scored `2.68/5.00` because it lacks managed Multi-AZ PostGIS + automated 5-minute WAL Point-in-Time-Recovery (PITR) and WORM Object Lock automation, increasing DBA operational risk.
- **Advantages & Disadvantages**:
  - *GCP India (`4.74/5`)*: **Pros**: Best serverless container elasticity (Cloud Run), native Marathi/Hindi/English STT+TTS (`5/5`), simpler per-project tenant isolation. **Cons**: Retired managed Cloud IoT Core in 2023 (requires running containerized `EMQX`/`HiveMQ` in Phase 1D when hardware sensors are added).
  - *AWS India (`4.72/5`)*: **Pros**: Native managed `AWS IoT Core` (`5/5`) and `Kinesis Video Streams` (`4/5`) in Mumbai for Phase 1D, gold-standard enterprise VPC tooling. **Cons**: AWS Polly lacks a native neural Marathi (`mr-IN`) TTS voice (`3/5`, requires third-party adapter for Marathi readback); higher fixed VPC/NAT/ALB baseline cost at very small scale.
- **Estimated Implementation & Operational Cost (`[Evidence Reported — Engineering Estimates at ₹84/USD incl. 18% GST]`)**:
  - **Dev / QA / CI Environment (Scenario 4)**: **`$45.26 / month` (`₹3,802 / month`)** incl. 18% GST.
  - **100-Farmer Non-HA Field Trial (Scenario 1A)**: **`$80.83 / month` (`₹6,790 / month`)** incl. 18% GST (`₹57.54/farmer/month` pre-tax).
  - **100–250 Farmer Production Multi-AZ HA Launch (Scenario 1B)**: **`$257.91 / month` (`₹21,664 / month`)** incl. 18% GST (`₹73.44/farmer/month` pre-tax at 250 farmers).
  - **5,000 Active Farmers Production HA (Scenario 2)**: **`$1,237.94 / month` (`₹1,03,987 / month`)** incl. 18% GST (`₹17.62/farmer/month` pre-tax).
  - **50,000 Active Farmers Production HA (Scenario 3)**: **`$8,161.26 / month` (`₹6,85,546 / month`)** incl. 18% GST (`₹11.62/farmer/month` pre-tax).
  - **Standalone Dedicated 1,000-Hectare Estate (Scenario 5)**: **`$495.62 / month` (`₹41,632 / month`)** incl. 18% GST (includes 50 IoT sensors + 8 CCTV edge-HLS streams; `$417.74/mo` without IoT/CCTV).
- **Security, Compliance & Operational Implications**: Satisfies DPDP Act 2023 India data residency, MeitY empanelment, ISO 27001/SOC 2 Type II, hardware KMS encryption, and $\text{RPO} \le 5\text{ minutes}$ / $\text{RTO} \le 60\text{ minutes}$ disaster recovery.
- **Residual Risks**: Cloud list prices and telecom DLT SMS rates (`₹0.18/SMS`) can fluctuate; media storage grows from `55.36 MB/farmer` in Year 1 to `166.08 MB/farmer` in Year 3 (mitigated by automatic 90-day transition to `$0.005/GB-mo` Instant Archive storage).
- **Dependencies**: Unblocks **`OD-03`** (managed PostGIS environment), **`OD-06`** (WORM bucket configuration), and all Gate 3 infrastructure scaffolding.
- **Evidence & References**: `DOC-ARC-003 v1.1.0` (Sections 1.1–2.5), `DOC-ADR-001 v1.1.0` (`ADR-0001`), `DOC-PRJ-003 v1.1.3` (`DEC-001`).
- **Project Owner Response**:
  - Cloud Provider: `[ ] APPROVE GCP INDIA (Recommended)` / `[ ] APPROVE AWS INDIA` / `[ ] REQUEST REVISION`
  - Initial Launch Topology: `[ ] APPROVE SCENARIO 1A ($81/mo Trial -> $258/mo Prod HA)` / `[ ] APPROVE SCENARIO 1B ($258/mo Prod HA Day-1)`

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

### Cluster 10: Architecture, Operational & Security Residual Risks

#### `OD-10` (`RSK-001`..`RSK-013`): Formal Review & Acceptance of Disclosed Phase 0 Residual Risks
- **Current Status**: `Pending Owner Review & Acceptance`
- **Plain-Language Context**: No software architecture eliminates 100% of risk. Good governance requires transparently disclosing the residual risks that remain after engineering mitigations are applied, so the Project Owner can formally accept them or request higher-cost mitigations.
- **Summary of Key Residual Risks Requiring Owner Acknowledgment (`DOC-PRJ-003 v1.1.3`)**:
  1. **`RSK-001` (PostGIS Level B/D Environment Gap — Open)**: Local AI Studio workspace only runs Level A (`PGLite` SQL/RLS) and Level C (TypeScript geodesic math). **Mitigation**: Level B and Level D native PostGIS verification must execute on a real PostgreSQL 16 + PostGIS 3.4 container/instance in Gate 4 before spatial production sign-off.
  2. **`RSK-002` (`SAAS_SHARED` Database Role Trust Boundary — Residual Risk Disclosed)**: Shared-database tenants rely on PostgreSQL RLS + single-bind transaction latch; arbitrary SQL execution via a compromised runtime DB role could bypass RLS across shared tenants. **Mitigation**: 100% parameterized queries, composite FKs, private VPC, and offering `STANDALONE_DEDICATED` physical DB isolation for enterprise estates.
  3. **`RSK-004` (60-Minute Unanchored Audit Window — Residual Risk Disclosed)**: Hourly WORM audit checkpoints protect all sealed hours against even a rogue DBA superuser, leaving at most the current unsealed `<60m` window in primary PostgreSQL. **Mitigation**: Continuous WAL archival ($\text{RPO} \le 5\text{m}$) + hourly external WORM witness export.
  4. **`RSK-005` / `RSK-006` / `RSK-007` / `RSK-008` / `RSK-009` / `RSK-010` / `RSK-011` / `RSK-012`**: Mitigated via challenge-bound OTP limits, DPDP nullifying erasure + backup tombstones, non-title/organic certificate enforcement, voice draft quarantine, temporal revocation checks, raw-body webhook HMAC verification, and SHA-256 QA test manifest lock.
- **Exact Decision Required from Project Owner**:
  - Confirm acceptance of the **mitigation strategies and disclosed residual risks in `RSK-001` through `RSK-013`** for Phase 0 Foundation.
- **Recommended Option**: **APPROVE** the Risk Register mitigations and accept the disclosed residual risks subject to Gate 4 runtime verification.
- **Viable Alternatives**: Require 5-minute (instead of 60-minute) external WORM audit checkpoints (increases WORM PUT request costs marginally by `~$1/mo`).
- **Evidence & References**: `DOC-PRJ-003 v1.1.3` (Section 1, `RSK-001`..`RSK-013`), `DOC-SEC-001 v1.1.0`, `DOC-DB-001 v1.1.0`.
- **Project Owner Response**: `[ ] APPROVE & ACCEPT DISCLOSED RESIDUAL RISKS (Recommended)` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

### Cluster 11: Phase 0 Scope, Gate 2 Exit Criteria & Gate 3 Prerequisites

#### `OD-11` (`DOC-INT-001` / `REQ-P0-INT-001`): Gate 3 External Integration Scope (14 Provider-Neutral Contracts with Deterministic Mocks vs. Live Third-Party Credentials)
- **Current Status**: `Proposed — Pending Owner Approval`
- **Plain-Language Context**: KrishiSetu defines 14 provider-neutral integration interfaces (`INT-01` SMS/OTP, `INT-02` Push/WhatsApp, `INT-03` Weather, `INT-04` Payments, `INT-05` Govt Land Registry, `INT-06` Organic Rules/Certification, `INT-07` IoT Telemetry, `INT-08` CCTV Relay, `INT-09` Object Storage, `INT-10` GIS/Satellite Tiles, `INT-11` Audit WORM Witness, `INT-12` STT, `INT-13` TTS, `INT-14` Voice NLU Extraction). Connecting live commercial third-party accounts during Phase 0 Gate 3 would require paid vendor contracts, TRAI DLT registration, and live API secrets in CI, and could cause flaky external network failures during automated Gate 4 testing.
- **Exact Decision Required from Project Owner**:
  - Confirm that in **Phase 0 (Gates 3 & 4)**, all 14 integration contracts (`INT-01`..`INT-14`) will be implemented as **strict TypeScript hexagonal ports backed by deterministic in-memory/contract-verified mocks (`Live Integration Status: NOT CONNECTED`)**, deferring live third-party vendor credential wiring to Phase 1+.
- **Recommended Option**: **APPROVE** deterministic mock adapters behind the 14 hexagonal ports for Phase 0 (`Gates 3–4`).
- **Viable Alternatives**: Connect live SMS/Voice/Storage sandbox credentials in Gate 3 (not recommended—violates environment secret isolation and introduces external network flakiness into deterministic Gate 4 CI).
- **Advantages & Disadvantages**:
  - **Pros**: Zero third-party vendor spend during Gate 3/4 build and 100% deterministic, repeatable automated testing of rate limits, webhook replay attacks, and failure fallbacks.
  - **Cons**: Live SMS delivery and live voice transcription will only be exercised when Phase 1 live provider adapters are plugged in.
- **Evidence & References**: `DOC-INT-001 v1.1.0` (`INT-01`..`INT-14`), `DOC-REQ-001 v1.1.0` (`REQ-P0-INT-001`).
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

#### `OD-12` (`DOC-REQ-001` / `DOC-REQ-002` / `DOC-TST-001` / `DOC-TRK-001`): Phase 0 Day-1 Language Scope (`en-IN`, `hi-IN`, `mr-IN`), Gate 3 Modular Monolith Scope & Gate 2 Exit Prerequisites
- **Current Status**: `Proposed — Pending Owner Approval`
- **Plain-Language Context**: To ensure Phase 0 delivers a rock-solid engineering foundation without repeating the premature UI/feature sprawl of Turn 1, this decision locks the exact boundaries of Phase 0 Gate 3 implementation:
  1. **Day-1 Language Pack (`REQ-P0-EXT-001`)**: Support **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Marathi (`mr-IN`)** in Phase 0 i18n catalogs, consent records, and voice draft schemas; formally defer Tamil, Telugu, Kannada, Gujarati, and Punjabi to Phase 1+ (`DEF-008`).
  2. **Phase 0 Gate 3 Modular Monolith Scope**: Limit Gate 3 implementation strictly to the **Phase 0 Foundation backend, database schema/migrations, RLS policies, domain invariants (`BR-P0-01`..`18`), 14 integration port interfaces + deterministic mocks, OpenAPI v0.1 contract endpoints, and the 4 reserved Section 20 extension-point schema hooks**. No unapproved farmer-facing UI workbenches or Phase 1–6 operational modules (full inventory ledger, marketplace trading, IoT hardware brokers, CCTV media servers) may be built in Phase 0.
  3. **Independent QA Lock (`DOC-TST-001`)**: Gate 4 verification must execute all **82 deterministic test catalog rows (`95` test IDs)** and **15 mutation tests (`110` total test IDs)** under exclusive Agent 8/9 ownership (builders cannot edit `/tests/qa/**`, `/tests/security/**`, or `/tests/mutation/**`).
- **Exact Decision Required from Project Owner**:
  - Approve the **Phase 0 Day-1 Language Pack (`en-IN`, `hi-IN`, `mr-IN`)**, the **Phase 0 Gate 3 Foundation Scope Boundary**, and the **Gate 2 Exit / Gate 3 Entry Prerequisites**.
- **Recommended Option**: **APPROVE** `OD-12`.
- **Viable Alternatives**: Add additional regional languages (e.g., Kannada or Gujarati) in Phase 0 (increases translation catalog verification surface by 33% per language with no architectural benefit in Phase 0).
- **Evidence & References**: `DOC-REQ-001 v1.1.0` (`REQ-P0-EXT-001`..`002`), `DOC-REQ-002 v1.1.1` (`DEF-001`..`DEF-012`), `DOC-TST-001 v1.1.0`, `DOC-TRK-001 v1.1.3`.
- **Project Owner Response**: `[ ] APPROVE (Recommended)` / `[ ] REJECT` / `[ ] REQUEST REVISION` / `[ ] DEFER`

---

## Recommended Decision Sequence for the Project Owner

To minimize cognitive load and resolve dependencies in logical order, we recommend reviewing the 12 decisions in **3 short steps**:

1. **Step 1 — Resolve the 5 Hard Gate 2 Blockers (`~5 minutes`)**:
   - **`OD-01`**: Pick **GCP India** *(or AWS India)* and **Scenario 1A (`$81/mo` trial)** *(or Scenario 1B `$258/mo` HA)*.
   - **`OD-02`**: Approve **Dual-Tier Multi-Tenancy (`SAAS_SHARED` + `STANDALONE_DEDICATED`)** and accept the shared-DB RLS trust boundary.
   - **`OD-03`**: Approve **4-Level PostGIS Verification**, **WGS84 Spheroidal Area (`CP-P0-001`)**, and **`>20%` `LAND_OWNER` Override**.
   - **`OD-05`**: Approve **OTP-Only Auth + Challenge-Bound Lockout (`CP-P0-003`)** + **Canonical 15-Capability RBAC (`CP-P0-004`)**.
   - **`OD-07`**: Approve **DPDP Nullifying Phone Erasure (`phone_e164 = NULL`, `CP-P0-002`)** + **Crypto-Shredding & Backup Tombstones**.
2. **Step 2 — Confirm the 5 Core Architecture & Domain Defaults (`~3 minutes`)**:
   - **`OD-04`** (Offline Conflict Quarantine & Display IDs with `UNK` fallback), **`OD-06`** (Hourly Audit Checkpoints + External WORM Anchor), **`OD-08`** (`HALF_EVEN` Financial Precision + Accredited Organic Certificate rule), **`OD-09`** (Voice Draft Quarantine `<0.60` block), and **`OD-11`** (14 Integration Mocks in Phase 0).
3. **Step 3 — Confirm Residual Risk & Phase 0 Scope Boundaries (`~2 minutes`)**:
   - **`OD-10`** (Accept disclosed residual risks `RSK-001`..`013`) and **`OD-12`** (`en`/`hi`/`mr` Day-1 languages + strict Phase 0 Foundation Gate 3 scope).

---

## Master Consolidated Gate 2 Decision Register (Sign-Off Sheet)

The Project Owner may reply with **"APPROVE ALL RECOMMENDED DEFAULTS (`OD-01` through `OD-12`) WITH [GCP INDIA / AWS INDIA] AND [SCENARIO 1A / SCENARIO 1B]"**, or mark individual responses using the table below:

| Consolidated ID | Cluster | Legacy IDs Consolidated | Decision Title | Recommended Default Option | Blocking Gate 2? | Owner Decision (`APPROVE` / `REJECT` / `REQUEST REVISION` / `DEFER`) |
| :---: | :--- | :--- | :--- | :--- | :---: | :--- |
| **`OD-01`** | 1. Cloud & Cost | `DEC-001`, `ADR-0001` | Primary Cloud Provider (GCP vs AWS India) & Launch Topology (`$81/mo` Trial vs `$258/mo` Prod HA) | **GCP India (`asia-south1`)** *(or AWS `ap-south-1`)* + **Scenario 1A (`$80.83/mo`) $\rightarrow$ Scenario 1B (`$257.91/mo`)** | **YES (Blocker)** | `PENDING OWNER DECISION` |
| **`OD-02`** | 2. Tenancy & RLS | `DEC-002`, `ADR-0002`, `RSK-002` | Dual-Tier Multi-Tenancy (`SAAS_SHARED` + `STANDALONE_DEDICATED`) & RLS Trust Boundary | **Approve Dual-Tier + 10-Layer RLS Controls + Disclosed `SAAS_SHARED` Residual Risk** | **YES (Blocker)** | `PENDING OWNER DECISION` |
| **`OD-03`** | 3. Spatial & PostGIS | `DEC-003`, `ADR-0003`, `CP-P0-001`, `RSK-001`, `RSK-003` | 4-Level PostGIS Verification, WGS84 Spheroidal Area, 2D Intersection & `>20%` `LAND_OWNER` Override | **Approve 4-Level PostGIS Strategy (Level B/D in CI/Cloud) + Approve `CP-P0-001` + `>20%` `LAND_OWNER` Override** | **YES (Blocker)** | `PENDING OWNER DECISION` |
| **`OD-04`** | 4. Offline & IDs | `DEC-004`, `ADR-0004`, `ADR-0008`, `RSK-009` | Offline Outbox Sync, Temporal Revocation Check, Conflict Quarantine & Immutable Display IDs (`UNK`) | **Approve Conflict Quarantine + Revoked-Manager Block + `<TENANT>-<FARM>-<PLOT>-<NNNNNN>` (`UNK`) + Mutable Alias** | No (Has Default) | `PENDING OWNER DECISION` |
| **`OD-05`** | 5. Auth & RBAC | `DEC-005`, `DEC-009`, `ADR-0005`, `CP-P0-003`, `CP-P0-004`, `RSK-005` | OTP-Only Auth, Challenge-Bound 30m Lockout, 15m Phone Cooldown & Canonical 15-Capability RBAC | **Approve `CP-P0-003` (Challenge-Bound OTP Limits) + `CP-P0-004` (`LAND_OWNER` Domain Authority; `PLATFORM_ADMIN` Blocked)** | **YES (Blocker)** | `PENDING OWNER DECISION` |
| **`OD-06`** | 6. Audit & WORM | `DEC-006`, `ADR-0006`, `RSK-004` | Serialized Per-Tenant SHA-256 Audit Chain, 1-Hour Checkpoints & External WORM Witness Anchor | **Approve Serialized Audit Chain + 1-Hour Checkpoints + External WORM Witness Anchor (`$0.50/mo` at launch)** | No (Has Default) | `PENDING OWNER DECISION` |
| **`OD-07`** | 7. DPDP & Erasure | `DEC-008`, `ADR-0008`, `CP-P0-002`, `RSK-006` | DPDP Nullifying Erasure (`phone_e164 = NULL`), Per-User DEK Crypto-Shredding & Backup Tombstones | **Approve `CP-P0-002` (`phone_e164 = NULL` when `REDACTED_ERASED`) + DEK Crypto-Shredding + Restore Tombstones** | **YES (Blocker)** | `PENDING OWNER DECISION` |
| **`OD-08`** | 8. Finance & Domain | `BR-P0-17`, `BR-P0-18`, `RSK-007`, `RSK-010` | `HALF_EVEN` Decimal Precision, Immutable Tax Snapshots & Accredited Organic Certificate Boundary | **Approve `NUMERIC(18,4)` / `NUMERIC(18,2)` `HALF_EVEN` + JSONB Tax Snapshot + Accredited CB Rule for `'CERTIFIED_ORGANIC'`** | No (Has Default) | `PENDING OWNER DECISION` |
| **`OD-09`** | 9. Voice & AI | `DEC-007`, `ADR-0007`, `RSK-008` | Voice Draft Quarantine (`VOICE-001`..`022`), `<0.60` Confidence Block & Ban on Admin Voice Commands | **Approve `VoiceDraft` Quarantine + `<0.60` Block + Mandatory Human Confirmation + Ban on Admin Voice Targets** | No (Has Default) | `PENDING OWNER DECISION` |
| **`OD-10`** | 10. Residual Risks | `RSK-001`..`RSK-013` | Formal Review & Acceptance of Disclosed Phase 0 Architecture, Security & Operational Residual Risks | **Approve Mitigation Controls & Accept Disclosed Residual Risks (`RSK-001`..`RSK-013`) Subject to Gate 4 Verification** | No (Governance) | `PENDING OWNER DECISION` |
| **`OD-11`** | 11A. Integrations | `REQ-P0-INT-001`, `DOC-INT-001` | Phase 0 Gate 3 Integration Scope (14 Provider-Neutral Ports with Deterministic Mocks vs Live Vendors) | **Approve Deterministic Mocks Behind All 14 Hexagonal Ports in Phase 0 (`Live Status: NOT CONNECTED`)** | No (Has Default) | `PENDING OWNER DECISION` |
| **`OD-12`** | 11B. Phase 0 Scope | `REQ-P0-EXT-001`..`002`, `DOC-TST-001` | Day-1 Languages (`en`, `hi`, `mr`), Strict Phase 0 Foundation Gate 3 Scope & Independent QA Manifest Lock | **Approve `en-IN`/`hi-IN`/`mr-IN` Day-1 Pack + Foundation-Only Gate 3 Scope (No Farmer UI) + 110-Test QA Gate 4 Lock** | No (Governance) | `PENDING OWNER DECISION` |

---

## Explicit Governance Hold Notice
- **Gate 2 Status**: **ON HOLD — NOT APPROVED YET**.
- **Gate 3 Status**: **NOT AUTHORIZED / NOT STARTED**.
- No ADR, DEC, or CP has been approved on behalf of the Project Owner. Execution is paused awaiting Project Owner decisions on **`OD-01` through `OD-12`**.
