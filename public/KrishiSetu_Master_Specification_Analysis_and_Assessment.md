# KrishiSetu Smart Farm Platform — Master Specification Analysis & Phase-wise Implementation Assessment

- **Document Version**: 1.0.0 (Analysis-Only Deliverable)
- **Date**: 2026-11-30
- **Specification Baseline**: Smart Farm Platform Master Specification v1.0 (Sections 1–22 + Documentation & Downloadable Artifacts Governance Addition)
- **Document Mode**: **ANALYSIS ONLY — NO IMPLEMENTATION AUTHORIZED**
- **Approval Status**: **PENDING PRODUCT OWNER REVIEW & AUTHORIZATION**

---

## Executive Summary

This document presents a complete architectural, functional, domain, security, governance, and risk analysis of the **KrishiSetu Smart Farm Platform Master Specification**. It establishes a disciplined, phase-wise blueprint for delivering a commercial, multilingual (English, Hindi, Marathi), farmer-first agritech platform for India across mobile and web.

Critically, this document also contains a candid audit (Section L) of the files prematurely generated in Turn 1 (`/src/App.tsx`, `/src/core/*`, `/scripts/verify-platform.ts`, and initial `/docs/*`). That Turn 1 output compressed multiple phases into an all-at-once in-memory verification workbench with pre-populated demo personas, violating the intended progressive farmer journey, clean UX principles, and strict multi-agent separation of duties (such as independent clean-room QA and pre-implementation acceptance criteria). In accordance with owner directives, all Turn 1 files have been frozen without modification or deletion pending explicit owner instruction, and zero new application code or ZIP packages have been produced in this step.

---

## Section A. Product Vision

### A.1 Business Objectives
1. **Digitize Indian Farm Operations with Verifiable Evidence**: Enable farmers, lessees, cultivators, and landowners to record land parcels, plot geometries, time-bound land relationships, seasonal crop cycles, multi-stage cultivation activities (with geo-tagged photo/video evidence), and harvest yield events.
2. **Eliminate Literacy and Language Barriers via Safe Voice Entry**: Allow every record to be drafted by voice in Hindi, Marathi, or English (including code-mixed speech) while enforcing mandatory on-screen confirmation (`VOICE-002`) and strict security boundaries (`VOICE-009`, `VOICE-010`).
3. **Establish End-to-End Produce Traceability for B2B Commerce & Organic Certification**: Link every B2B marketplace listing strictly to a **Produce Lot** derived from verified **Harvest Events** on **Verified Land Parcels**, preserving historical operator and land-use lineage for NPOP / PGS-India / APEDA certification pathways.
4. **Operate Two Commercial Tiers from One Codebase**: Serve small and medium farmers on a multi-tenant shared cloud (Subscription) while serving large agricultural estates on dedicated, isolated cloud infrastructure (Standalone) with controlled unit economics.

### A.2 Target Customers & Farmer Personas
| Persona | Description & Literacy/Tech Profile | Primary Goals | Scope & Access Boundaries |
| :--- | :--- | :--- | :--- |
| **1. Small/Medium Operating Farmer (Subscription Farm Owner)** | Cultivates 1–25 acres (owned or leased). Uses mid-range Android smartphone, often intermittent 4G connectivity. Speaks Marathi or Hindi mixed with English agri-terms. | Log daily crop activities and harvest pickings by voice/touch; track input usage; aggregate produce lots; sell to B2B buyers; apply for organic certification. | Full operational, financial, and membership control over their Farm within their shared-cloud Tenant. |
| **2. Non-Operating Landowner (Landowner-Only Subscriber)** | Owns ancestral or investment agricultural land leased to a cultivator/lessee. | Maintain verified digital land title (`7/12` or Khasra), boundary geometry, co-owner shares, lease periods, and long-term land-use history. | Sees Land Parcel records, Land Relationships, and land-use history. **Cannot** view the lessee/operator's Farm operating finances (Section 3.3). |
| **3. Farm Manager (Delegated Operator)** | Salaried supervisor appointed by a Farm Owner. | Manage plot assignments, crop cycles, worker tasks, sensor alerts, and harvest entries across assigned plots. | Scoped to the Farm Owner's Tenant and delegated plots/permissions; cannot transfer land ownership or alter owner payout accounts. |
| **4. Farm Worker / Field Laborer** | Performs field operations (sowing, irrigation, spraying, picking). Often low-literacy; relies heavily on voice-to-draft input and large tap targets. | Log assigned plot activities and harvest pickings in Marathi/Hindi by voice with photo capture. | Global Person identity (`W-NNNNNN`); authorization scoped strictly to assigned Plots and tasks within the hiring Farm's Tenant. Never pays for a seat. |
| **5. Standalone Estate Owner (Enterprise Licensee)** | Large landholder, orchard/vineyard estate, or corporate farm operating 100–10,000+ acres with IoT soil/weather sensors and CCTV cameras. | Dedicated data isolation, unlimited or high limits, full MQTT sensor automation, MediaMTX CCTV live/clip monitoring, custom onboarding. | Dedicated database, dedicated S3 object storage bucket, dedicated KMS encryption keys, and per-farm/annual enterprise license. |
| **6. B2B Produce Buyer & Input Supplier** | Institutional buyers, processors, FPOs, and certified seed/fertilizer suppliers (Phase 2). | Discover verified, traceable Produce Lots by grade/location/certification; issue quotes and bulk orders; supply crop-stage inputs. | Portal access scoped to public Verified Produce Lot listings, enquiries, and order lifecycle. |

### A.3 Commercial Model: Shared-Cloud Subscription vs. Standalone Dedicated Tenant
- **Subscription Tier (Shared Cloud)**:
  - Monthly or annual billing in INR (UPI one-time and NPCI UPI AutoPay e-mandates).
  - Enforced plan quotas on farms, parcels, plots, total area, worker seats (counted under the Farm Owner's plan), media storage, video duration, sensors, cameras, and monthly voice minutes (STT + TTS).
  - Includes a **Landowner Records-Only Plan** restricted to parcel and relationship management for non-operating landowners.
- **Standalone Tier (Dedicated Cloud Tenant)**:
  - Physically isolated PostgreSQL/PostGIS database, dedicated S3 bucket, and dedicated KMS encryption keys provisioned via Terraform.
  - Licensed per farm or per year with custom onboarding, license key lifecycle management, and full IoT sensor + CCTV streaming capabilities.
- **Central Entitlements Engine**: A single backend policy engine evaluates plan limits, parcel verification state (`Draft` / `Provisional` / `Verified`), ownership completeness (`Complete and Verified` vs `Incomplete`), and remaining voice minutes. The UI renders state driven by the Entitlements Engine and never hard-codes commercial rules.

---

## Section B. Product Journey & Clean UX Architecture

### B.1 End-to-End Progressive Farmer Journey
To prevent overwhelming farmers with complex enterprise tables on day one, the product experience must follow a progressive, step-by-step lifecycle where advanced modules appear only when earlier prerequisites are completed and when the corresponding phase is live:

1. **Step 1 — Product Landing Page & Marketing Website**: Clean public entry point in English, Hindi, and Marathi explaining platform value, trust markers, pricing tiers (Subscription vs. Standalone), and a single clear CTA (`Register / Sign In`).
2. **Step 2 — Farmer Registration & Mobile OTP Onboarding**: Mobile number entry, 6-digit SMS OTP verification (5-minute expiry, DLT-compliant localized template), language preference selection (`English`, `हिंदी`, `मराठी`), and privacy/microphone consent disclosure.
3. **Step 3 — Sign-In, Persistent Session & Account Recovery**: Device-bound rotating refresh tokens, optional post-OTP device PIN/biometric unlock (once approved by Agent 7 security review), and a guided 3-tier recovery path (verified email OTP → co-owner/member confirmation → admin KYC recovery with 48-hour cooling-off hold).
4. **Step 4 — Farmer Profile & KYC Assistance**: Progressive profile completion (Name, Address, masked Government ID, masked Bank Details, KYC document upload) enterable by typing or voice draft (excluding bank/PIN approvals), tracked through `Submitted -> Under Review -> Approved`.
5. **Step 5 — Farm Registration**: Creation of the operational farming entity (`F-NNNNNN`) inside the user's Tenant, separate from physical land title.
6. **Step 6 — Land Parcel Registration & Verification**: Registration of physical property by Survey/Khasra number, GPS boundary walk or map polygon capture (with 10m GPS accuracy warnings and UTM area computation), soil/water attributes, and initial **Land Relationship** (`Owner`, `Co-owner`, `Lessee`, `Cultivator`, `Authorized Operator`) with evidence upload. Clearly displays `Provisional` vs `Verified` status and ownership share completeness (`Complete and Verified` vs `Incomplete`).
7. **Step 7 — Plot Creation & Plot Assignment**: Sub-dividing a registered parcel into cultivable **Plots** (`STATE-DIST-VIL-SEQ-P01`) validated for geometric containment inside the parcel, followed by a time-bound **Plot Assignment** linking the plot to the operating Farm.
8. **Step 8 — Farm Membership & Worker Management**: Inviting managers, workers (`W-NNNNNN`), and viewers via mobile/email OTP; scoping workers strictly to assigned plots.
9. **Step 9 — Crop & Season Setup**: Selecting the state-defined **Season** (`Kharif`, `Rabi`, `Zaid`) and localized crop/variety from master data.
10. **Step 10 — Crop-Cycle Management**: Initiating one active **Crop Cycle** on an assigned Plot for the selected Season (`Planned -> Active -> Harvested -> Closed/Failed`) with an immutable snapshot of the operating Farm.
11. **Step 11 — Multi-Stage Activity Logging (Voice + Typed + Photo/Video)**: Logging work across the 9 cultivation stages (`Farm Preparation` through `Post-Harvest`) using either touch/typing or the **Speak** control (`VOICE-001`..`VOICE-004` on-screen editable draft + TTS summary + explicit confirmation) with compressed, EXIF geo-tagged photos/videos.
12. **Step 12 — Harvest Recording**: Logging individual **Harvest Events** (multiple pickings per Crop Cycle with date, quantity, unit, grade, storage location, and evidence media). Yield is computed exclusively as the sum of Harvest Events.
13. **Step 13 — Produce Traceability & Lot Management**: Aggregating one or more Harvest Events of identical crop, variety, and grade into a traceable **Produce Lot** (`L-NNNNNN`) capped at available unallocated harvest yield.
14. **Step 14 — Product Marketing & B2B Marketplace Listing (Phase 2)**: Creating B2B listings referencing a **Produce Lot** (unlocked by the Entitlements Engine only when the source Land Parcel is `Verified`).
15. **Step 15 — Buyer Discovery, Enquiries & Commerce (Phase 2)**: Buyer search, bulk order lifecycle (`Requested -> Quoted -> Accepted -> Dispatched -> Delivered -> Paid`), input marketplace orders linked to Crop Cycles, and GST-compliant invoicing.
16. **Step 16 — Phase 3–5 Advanced Modules**: IoT Sensor Telemetry & Water Management (Phase 3), MediaMTX CCTV & Organic Certification / Farm Planning (Phase 4), and Farm Financial Ledger & Crop Health Advisory (Phase 5).

### B.2 Proposed Navigation & Information Architecture (Progressive Disclosure)
Instead of a single dense screen exposing every database table and admin widget simultaneously, the architecture separates **Public Marketing**, **Farmer/Operator Workspace (Mobile & Web)**, **Buyer/Supplier Portal (Phase 2)**, and **Internal Role-Based Admin Console**:

- **1. Public Marketing & Auth Shell (Unauthenticated)**:
  - Landing Page (`Home`, `Features`, `Pricing`, `Languages`, `Sign In / Register`).
  - Focused OTP Sign-In & Account Recovery flow.
- **2. Farmer & Operator App Navigation (Mobile-First Bottom Bar / Clean Web Sidebar — Max 4–5 Primary Destinations)**:
  - **Home / Today**: Guided onboarding checklist for new users (e.g., *"Step 1: Register your Farm"*, *"Step 2: Add your first Land Parcel"*); once onboarded, shows active Crop Cycles, pending tasks, and quick `Log Activity` / `Record Harvest` actions.
  - **My Land & Plots**: Land Parcels (`Provisional` / `Verified`), Land Relationships, Plots, and Plot Assignments. (For a *Landowner-Only* user, this is their primary workspace; operating farm tabs remain hidden).
  - **Crop Cycles & Harvests**: Seasonal Crop Cycles, 9-stage Activity Timeline, Harvest Events, and Produce Lots.
  - **Team & Farm Settings**: Farm Memberships (`Manager`, `Worker`, `Viewer`), active devices/sessions, voice consent & quota meter, subscription plan.
  - *(Phase 2+ Progressive Additions)*: **Market** (Produce Listings & Input Orders), **Sensors & Water** (Phase 3), **CCTV & Organic Cert** (Phase 4), **Finances & Advisory** (Phase 5).
  - *(Worker Role View)*: A Worker logging in sees **only** their assigned Plots, active Crop Cycle tasks, and the Voice/Typed Activity & Harvest logger—zero billing, ownership, or unallocated parcel screens.
- **3. Internal Admin Console (`/admin` — Strictly Isolated from Farmer UI)**:
  - Role-based internal portal for KYC approvals, parcel & relationship verification, geometry dispute review, ID alias issuance, geography/season code lists, voice low-confidence review queue, pricing/legal entity management, adapter health, and hash-chained audit verification.

---

## Section C. Functional Requirements & Phase Allocation

### C.1 Complete Module Inventory & Phase-Wise Allocation
| Module ID | Module Name | Spec Section | Target Phase | Key Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **MOD-01** | Core Domain Kernel, UUIDv7, Display IDs & Alias Table | Sec 3, 4 | **Phase 0** | Database schema & audit writer |
| **MOD-02** | Versioned Geography (State/District/Locality LGD) & Seasons | Sec 5 | **Phase 0** | Admin reference data loader |
| **MOD-03** | Geometry & Boundary Validation Engine (EPSG:4326 + UTM) | Sec 6 | **Phase 0** | PostGIS & projection ADR |
| **MOD-04** | Land Parcels, Ownership Completeness & Verification State Machine | Sec 7.1–7.3 | **Phase 0 / 1** | MOD-01, MOD-02, MOD-03 |
| **MOD-05** | Land Relationships, Plot Assignments & Transfer Workflows | Sec 7.4–7.5, 10.4, 10.6 | **Phase 0 / 1 / 2** | MOD-04 (Full transfers in Phase 2) |
| **MOD-06** | Farms, Farm Memberships & Cross-Tenant Worker Scoping | Sec 3.1, 10.5 | **Phase 0 / 1** | Global Person identity & RLS |
| **MOD-07** | Crop Cycles, 9-Stage Activity Workflow & Media Evidence | Sec 10.7, 10.8 | **Phase 0 / 1** | MOD-02, MOD-05, Object Storage |
| **MOD-08** | Harvest Events & Traceable Produce Lots | Sec 10.9 | **Phase 0 / 1** | MOD-07 (No marketplace listing in Phase 1) |
| **MOD-09** | Multilingual Voice-to-Draft Pipeline (`VOICE-001`..`VOICE-022`) | Sec 10.14 | **Phase 0 / 1** | Speech Adapters, Master Data, Entitlements |
| **MOD-10** | Authentication, Mobile OTP, Refresh Rotation, PIN & Recovery | Sec 8, 10.1 | **Phase 1** | SMS/Email Adapters, Device Keystore, Risk Engine |
| **MOD-11** | Person Registration (KYC) & Encrypted PII/Bank Storage | Sec 10.2 | **Phase 1** | MOD-10, KMS Encryption, Admin Queue |
| **MOD-12** | Entitlements Engine, Subscription Plans & Legal Entity Baseline | Sec 9, 12 | **Phase 0 / 1 / 2** | Phase 0 engine; Phase 1 trials; Phase 2 full billing |
| **MOD-13** | Append-Only Hash-Chained Audit Log & Tamper Verification Job | Sec 15.3 | **Phase 0** | Separate audit schema & checkpoint store |
| **MOD-14** | Multilingual Framework (`en`, `hi`, `mr`) & Localization Gate | Sec 13 | **Phase 0 / 1** | ICU MessageFormat, Indic fonts, pseudo-locale test |
| **MOD-15** | External Ports & Adapters (`mock`, `sandbox`, `live`) | Sec 14 | **Phase 0** | Shared contract test suite |
| **MOD-16** | Internal Admin Console (Approvals, Master Data, Audit, Cost) | Sec 11 | **Phase 0 / 1 / 2** | Shell in Phase 0; Phase 1 queues; Phase 2 pricing |
| **MOD-17** | B2B Produce Marketplace & Input Marketplace | Sec 10.10, 10.12 | **Phase 2** | Verified Parcels, Produce Lots, Payment Adapter |
| **MOD-18** | UPI One-Time, UPI AutoPay, Dunning & Entity Transition | Sec 12 | **Phase 2** | Owner Gateway Onboarding & CA GST Review |
| **MOD-19** | Standalone Tenant Provisioning (Terraform Dedicated DB/S3/KMS) | Sec 9, 11 | **Phase 2** | Cloud Provider ADR & Terraform modules |
| **MOD-20** | IoT Sensor Ingestion (MQTT/Webhook, TimescaleDB) & Water Mgmt | Sec 10.13, 20 | **Phase 3** | Active Plots/Crop Cycles, Agent 1 Phase 3 Reqs |
| **MOD-21** | CCTV Streaming (MediaMTX), Organic Certification & Farm Planning | Sec 10.11, 20 | **Phase 4** | Multi-season land history, Agent 1 Phase 4 Reqs |
| **MOD-22** | Farm Financial Ledger, Crop Health Advisory & Conversational Voice | Sec 20 | **Phase 5** | Activities, Harvests, Orders, Agent 1 Phase 5 Reqs |

### C.2 Critical Business Rules (Non-Negotiable Invariants)
1. **Strict Separation of Concepts (Section 3.4)**: Land ownership, lease, cultivation, and farm operation are distinct records. Changing land ownership never automatically alters the operating farm or lessee relationship; changing a Farm Owner never alters land ownership.
2. **Conditional Ownership Share Validation (Section 7.1)**: Ownership share validation (`total = 100%`) is enforced **only** when transitioning a parcel to `Complete and Verified` / `Verified`. While ownership is `Incomplete`, partial shares (e.g., 60%) are stored as entered and flagged (`"shares total 60%; 40% unassigned"`), allowing `Provisional` registration, plot setup, and activity logging, while blocking `Verified` status.
3. **Verified Parcel Gate (Section 7.2)**: `Provisional` parcels are blocked by the Entitlements Engine from creating B2B marketplace listings, submitting organic certification requests, or activating a standalone enterprise license.
4. **Relationship Prerequisite for Plot Assignment (Section 3.4 & 10.6)**: A Plot cannot be assigned to a Farm unless an active cultivation-eligible Land Relationship (`Owner`, `Co-owner`, `Lessee`, `Cultivator`, `Shared Cultivator`, or `Authorized Operator`) exists on the parent Land Parcel.
5. **Single Active Assignment & Single Active Crop Cycle (Section 10.6 & 10.7)**: A Plot can have at most one active Farm Assignment at a time (unless shared operation is explicitly configured) and at most one active Crop Cycle per Season (unless intercropping is configured).
6. **Immutable Historical Snapshots (Section 3.2 & 3.4)**: Crop Cycles, Activities, Harvest Events, and Produce Lots capture the actor, operating Farm, and Plot at creation time and are never retroactively reassigned when leases expire or ownership transfers.
7. **Harvest Events as Sole Yield Source & Produce Lot Cap (Section 10.9)**: Yield is never entered directly on a Crop Cycle; it is strictly the sum of its Harvest Events. A Produce Lot is built from one or more Harvest Events of identical crop, variety, and grade, and its quantity cannot exceed the sum of source Harvest Events minus already allocated/sold quantity.
8. **Voice Draft-Only & Restricted Action Rules (`VOICE-002`, `VOICE-009`, `VOICE-010`)**: Voice input creates an editable on-screen draft only and never saves a record directly without user confirmation. Voice can never authenticate, enter/change a PIN, approve payments, alter bank details, accept invitations/relationships, transfer ownership, submit certification requests, or enter camera credentials. Transcribed text is treated strictly as inert user data, never as system or AI commands.

---

## Section D. Proposed Technical Architecture

### D.1 Technology Stack (Section 16.1)
- **Mobile Application (Farmer & Worker Primary Client)**: **Flutter** (Android & iOS) with offline-first local relational database (**Drift** / SQLite), platform hardware keystore (**Android Keystore / iOS Keychain**) for refresh tokens and PIN unlock state, on-device audio capture/compression (Opus/AAC), and background sync queue.
- **Web Application (Marketing Website, Farmer/Buyer/Supplier Portals, Internal Admin Console)**: **Next.js + TypeScript + Tailwind CSS** using clean progressive layouts, ICU MessageFormat localization, and Devanagari-compatible typography.
- **Backend API & Domain Services**: **Modular NestJS (TypeScript) or FastAPI** exposing a contract-first **OpenAPI 3.1 REST API** with strict RBAC and tenant/farm/parcel scoping middleware on every route.
- **Primary Database & Spatial Engine**: **PostgreSQL 16 + PostGIS 3.4** (handling `EPSG:4326` geometry storage, projected metric area computation, polygon validity, containment, overlap checks, and PostgreSQL Row-Level Security policies on `tenant_id`).
- **Time-Series Database (Phase 3)**: **TimescaleDB** extension/hypertables for IoT sensor ingestion with automated continuous aggregates (raw retention 7 days, hourly downsampled retention 1 year).
- **Object Storage**: **S3-Compatible Object Storage** with server-side encryption (KMS), tenant-scoped prefix policies for shared-cloud subscribers, dedicated buckets per standalone customer, and automated lifecycle deletion rules for unretained raw voice audio (`VOICE-012`).
- **IoT & Media Streaming (Phase 3 & 4)**: **EMQX / Mosquitto** for authenticated MQTT ingestion with per-vendor payload decoders; **MediaMTX** for RTSP-to-WebRTC/HLS CCTV streaming behind an authenticated, audited backend proxy.
- **Infrastructure & Observability**: **Terraform** (modular environments + per-tenant standalone provisioning), **Docker**, **GitHub Actions CI/CD**, **Prometheus + Grafana** metrics and cost guardrails.

### D.2 Multi-Tenant Isolation Design
- **Shared Cloud Tenancy**: Every operational table carries a mandatory `tenant_id UUID NOT NULL` column enforced via PostgreSQL Row-Level Security (`CREATE POLICY tenant_isolation_policy ON <table> USING (tenant_id = current_setting('app.current_tenant_id')::uuid)`). Application connection pools bind `app.current_tenant_id` per transaction. Cross-tenant land relationships (e.g., co-owners in different tenants) expose a read-only reference record without leaking foreign tenant operational data.
- **Standalone Dedicated Tenancy**: Each enterprise customer receives an isolated RDS PostgreSQL instance, isolated S3 bucket, and isolated KMS key provisioned from a versioned Terraform workspace.

### D.3 Offline-First & Low-Bandwidth Architecture (Section 15.1 & `VOICE-017`)
- On mobile devices, Activity logs, Harvest Events, GPS boundary tracks, compressed photos/videos, and captured voice audio files are written first to an encrypted local Drift (SQLite) outbox table with client-reported timestamps (`reported_at`).
- When connectivity is restored, an idempotent sync worker uploads compressed audio/media via pre-signed S3 URLs, triggers speech transcription and field extraction for queued voice entries, notifies the user to review and confirm pending voice drafts on screen (`VOICE-002`), and commits confirmed records with authoritative server timestamps.

### D.4 Ports & Adapters Strategy for No-API Development (Section 14)
All 12 external integrations sit behind formal port interfaces with three configuration-switched implementations (`mock` default, `sandbox`, `live`) and a single shared contract test suite:
1. `ISmsNotificationPort` (DLT SMS / OTP)
2. `IEmailNotificationPort` (Email OTP / Magic Link / Invoices)
3. `IPushNotificationPort` (FCM)
4. `IPaymentGatewayPort` (UPI One-Time & NPCI UPI AutoPay e-Mandates)
5. `ILandRecordVerificationPort` (State Khasra / 7/12 verification)
6. `IOrganicCertificationPort` (NPOP / PGS-India / APEDA)
7. `ISensorTelemetryPort` (MQTT & Webhook vendor decoders)
8. `ICctvStreamPort` (MediaMTX stream token & audit proxy)
9. `IMapTileGeocodePort` (Boundary map tiles & reverse geocoding)
10. `IWeatherSnapshotPort` (Activity weather snapshot)
11. `IObjectStoragePort` (S3 media & encrypted audio storage)
12. `ISpeechToTextPort`, `ITextToSpeechPort`, and `IVoiceExtractionPort` (Multilingual speech & field extraction)

---

## Section E. Core Domain Model & Identifier Strategy

### E.1 Entity Catalog & Relationships
1. **`Person` (`UUIDv7`)**: Global individual identity across the entire platform. Holds one login (mobile number), KYC attributes (encrypted Gov ID, encrypted Bank account), preferred language (`en`, `hi`, `mr`), and microphone consent state. Assigned a public worker/person display ID (`W-NNNNNN`).
2. **`Tenant` (`UUIDv7`)**: Data-isolation and billing boundary (`subscription_shared` or `standalone_dedicated`).
3. **`LandParcel` (`UUIDv7`)**: Physical geographical parcel registered within a Tenant. Holds Survey/Khasra number, versioned `EPSG:4326` boundary geometry, projected computed area, declared area, soil/water metadata, verification status (`Draft -> Provisional -> Verified -> Disputed -> Archived`), and ownership completeness (`Complete and Verified` vs `Incomplete`). Issued a public display ID (`STATE-DISTRICT-VILLAGE-SEQUENCE` or `UNK-UNK-UNK-SEQUENCE`).
4. **`LandRelationship` (`UUIDv7`)**: Time-bound link (`valid_from`, `valid_to`) between a `Person` and a `LandParcel` (`Owner`, `Co-owner`, `Lessee`, `Cultivator`, `Shared Cultivator`, `Authorized Operator`) with `share_percent`, `evidence_document`, `verification_status`, and `approved_by`.
5. **`Plot` (`UUIDv7`)**: Cultivable sub-polygon contained within one `LandParcel`. Issued public ID `PUBLIC_LAND_ID-PNN` (e.g., `MH-PUN-KHD-000123-P01`).
6. **`Farm` (`UUIDv7`)**: Operational farming unit inside one `Tenant` (`F-NNNNNN`), distinct from land ownership.
7. **`PlotAssignment` (`UUIDv7`)**: Time-bound record placing a `Plot` under an operating `Farm` (`plot_id`, `farm_id`, `authorizing_relationship_id`, `valid_from`, `valid_to`).
8. **`FarmMembership` (`UUIDv7`)**: Time-bound authorization linking a global `Person` to a `Farm` with a specific role (`Farm Owner`, `Manager`, `Worker`, `Viewer`), scoped plot list, invitation record, and consent timestamp.
9. **`GeographyState`, `GeographyDistrict`, `GeographyLocality`, `SeasonDefinition` (`UUIDv7`)**: Versioned reference tables with LGD/Census codes, localized names (`en`, `hi`, `mr`), `valid_from`, `valid_to`, `supersedes_id`, and pending-locality free-text mapping queue.
10. **`CropCycle` (`UUIDv7`)**: One crop cultivated on one `Plot` during one `Season`. Captures `operating_farm_id_snapshot` at creation.
11. **`ActivityRecord` (`UUIDv7`)**: Logged work action within one of the 9 stages of a `CropCycle`, recording `performed_by_person_id_snapshot`, `operating_farm_id_snapshot`, inputs used, EXIF media evidence, `input_method` (`typed` or `voice`), and `voice_entry_id`.
12. **`HarvestEvent` (`UUIDv7`)**: Yield picking event within a `CropCycle` (date, quantity, unit, quality grade, storage location, actor snapshot, farm snapshot, media evidence, input method).
13. **`ProduceLot` (`UUIDv7`)**: Traceable commercial lot (`L-NNNNNN`) aggregating one or more `HarvestEvents` of identical crop, variety, and grade, tracking total quantity vs. allocated/sold quantity.
14. **`VoiceDraftEntry` (`UUIDv7`)**: Holds raw/sanitized transcript, language, extracted field candidates with source tags (`spoken` vs `typed`), confirmation status, duration (for quota metering), and audio retention lifecycle state.
15. **`PublicIdAlias` (`UUIDv7`)**: Append-only alias resolution table (`old_public_id -> new_public_id`, reason, evidence, approver, effective date).

### E.2 Identifier, Display ID & Alias Rules (Section 4)
- **Internal Keys**: All primary and foreign keys are immutable `UUIDv7` values, never exposed in URLs or user interfaces.
- **Public Display IDs**: Used strictly for human lookup, sharing, and certification traceability; never used for database joins or login credentials. Personal data (name, phone, email) is never embedded in any ID.
- **Corrections & Aliases**: Issued public IDs are never reassigned or silently overwritten. When an `UNK` segment or erroneous village code is corrected, a new public ID is issued and an immutable `PublicIdAlias` row links `old_public_id -> new_public_id`. Both IDs resolve to the entity; new documents display the new ID while UI views annotate the old ID as `"formerly <old_id>"`.

---

## Section F. Security, Privacy & Compliance Architecture

1. **Authentication & Session Security (Section 8)**:
   - Mobile number + 6-digit single-use SMS OTP (5-minute expiry) with per-number, per-device, and per-IP rate limiting and identical generic responses for registered vs. unregistered numbers (preventing enumeration).
   - Device-bound short-lived access tokens (15 min) and rotating long-lived refresh tokens stored in hardware keystore. Refresh token reuse immediately revokes the entire session family and alerts the user.
   - New-device or SIM-change login signals trigger a **24-hour cooling-off hold** on sensitive actions (bank/payout changes, land relationship changes, ownership transfers, large orders).
   - Optional 4–6 digit local PIN / biometric quick unlock is **off by default** until approved by Agent 7 security review, forces fresh OTP after 5 failed attempts, and can never authorize sensitive actions.
2. **Authorization & Role Isolation (Section 3.3 & 10.1)**:
   - Every API endpoint enforces three concentric checks: (a) Tenant isolation (`tenant_id`), (b) Farm Membership role (`Farm Owner`, `Manager`, `Worker`, `Viewer`), and (c) Land Relationship / Plot Assignment scope.
   - A non-operating Landowner can inspect their Land Parcel and Land Relationship history but is strictly blocked from querying the Lessee/Farm Owner's operating finances, input costs, or B2B order revenue.
3. **Voice Safety & Privacy (`VOICE-009`..`VOICE-016`)**:
   - Voice cannot authenticate or execute restricted actions (`VOICE-009`).
   - All transcripts are sanitized and bound strictly as data literals, neutralizing prompt-injection strings (`VOICE-010`).
   - Explicit, revocable microphone consent (`VOICE-014`); raw audio encrypted at rest and deleted after transcript confirmation + configurable retention window unless the farmer opts in to keep audio as activity evidence (`VOICE-012`).
   - Voice recordings are never used for model training without separate explicit consent recorded in `DECISIONS.md` and approved by Agent 7 (`VOICE-015`), and never used for speaker biometrics (`VOICE-016`).
4. **Tamper-Evident Hash-Chained Audit Log (Section 15.3)**:
   - Separate database schema/credentials where the application role has `INSERT` and `SELECT` only (`NO UPDATE, NO DELETE`).
   - Each entry chains `previous_hash` + server trusted timestamp + minimized action payload (referencing PII by UUID rather than copying raw PII).
   - Hourly chain-head checkpoints written to an isolated store detect tail truncation.
   - Scheduled verification job detects modified, deleted, reordered, or truncated entries.
5. **DPDP Act 2023 Compliance (Section 15.4)**:
   - Granular consent ledger (SMS, location, camera, microphone/voice).
   - Self-service and admin-assisted personal data export and deletion workflows. Upon deletion, personal fields in `Person` and `VoiceDraftEntry` are redacted/deleted while preserving the cryptographic hash chain of the audit log.

---

## Section G. Multi-Agent Execution & Governance Model

### G.1 Sequential Agent Responsibilities (Section 18)
| Agent | Role Title | Primary Deliverables & Boundaries |
| :--- | :--- | :--- |
| **Agent 1** | Product Analyst | Numbered requirements (`REQ-<AREA>-<NNN>`, `VOICE-<NNN>`), edge-case acceptance criteria, roadmap stubs, `/docs/OPEN_QUESTIONS.md`, seeds `/docs/traceability.md` **before** builders start. |
| **Agent 2** | Solution Architect | Architecture, ER diagram, OpenAPI contract, ADRs (`/docs/adr/NNNN-*.md`), geometry projection ADR, cloud provider evaluation ADR, cost model v1 (`/docs/cost/`), monorepo decision. |
| **Agent 3** | Backend Engineer | Database migrations, RLS policies, domain services, mock/sandbox adapters, geometry/ownership/plot/cycle/lot engines, voice extraction & quota service, hash-chained audit writer, unit/integration tests. |
| **Agent 4** | Mobile Engineer | Flutter app (Android/iOS), offline Drift DB, keystore auth/PIN, GPS boundary walk with accuracy checks, voice capture & draft confirmation UI, media compression, Indic localization. |
| **Agent 5** | Web Engineer | Public landing website, farmer/landowner/buyer/supplier web portals, and internal role-based Admin Console (`/admin`) with zero hard-coded strings. |
| **Agent 6** | IoT & Media Engineer | MQTT pipeline, sensor simulator, vendor decoders, TimescaleDB downsampling, threshold alert engine, MediaMTX CCTV streaming proxy and test RTSP source (Phases 3–4). |
| **Agent 7** | Security & Compliance Reviewer | Threat model, OWASP Top 10, RLS & RBAC verification, PIN gate review, audit hash-chain review, voice privacy & prompt-injection review, production config change sign-off. Can block releases. |
| **Agent 8** | QA Engineer (Independent) | Owns all acceptance tests, voice fixtures (`VOICE-021`), and mutation tests (Section 16A.11). Does **not** write feature code. Re-runs all tests from a clean checkout and writes `/docs/qa/<phase>/`. |
| **Agent 9** | DevOps Engineer | Dockerfiles, CI/CD, Terraform modules, standalone tenant provisioning, S3 audio lifecycle rules, Prometheus/Grafana cost & health alerts. Holds **no** live production deploy credentials. |
| **Agent 10** | Documentation Writer | `README.md`, API docs, admin manual, multilingual quick-start guides (`en`, `hi`, `mr`), `INTEGRATIONS.md`. Documents **only** behavior verified by Agent 8 QA. |
| **Agent 11** | Release Manager | Verifies exit gates against QA evidence, audits traceability matrix completeness, confirms `MANUAL_CHECKS.md`, prepares Go/No-Go recommendation in `/docs/release/<phase>.md`. Cannot deploy to production; **Product Owner** holds final authority. |

### G.2 Execution Controls & QA Independence (Section 16A)
- **Inspect Before Changing (16A.1)**: Agents must inspect existing docs, ADRs, traceability matrix, and code before any edit, and never re-scaffold the repo outside Phase 0.
- **Pre-Implementation Acceptance Tests (16A.11)**: Agent 1 defines acceptance criteria and Agent 8 (QA) authors acceptance test specifications **before** Agent 3/4/5 write feature code. Builders cannot edit QA-owned tests or fixtures.
- **Clean-Room Verification & Mutation Testing (16A.5, 16A.6, 16A.11)**: QA runs in a separate clean-room session from builders, captures exact command outputs, commit SHAs, and environment versions in `/docs/qa/<phase>/evidence/`, and runs deliberate mutation tests against critical rules (share validation, ownership completeness, geometry containment, harvest lot caps, voice confirmation, restricted voice actions, audit chaining).
- **Mandatory Step & Phase Documentation Gate**: Every step and phase must update `/docs/` and provide accurate downloadable Markdown and PDF reports reflecting real verified state.

---

## Section H. Phase-Wise Roadmap (Phase 0 to Phase 5)

| Phase | Core Scope & User-Facing Boundary | Key Deliverables | Exit Gate & Acceptance Criteria Summary | Major Risks |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0: Foundation** (2–3 Weeks) | **Backend & Architecture Foundation Only**: Monorepo setup, CI pipeline, OpenAPI v0.1, PostgreSQL+PostGIS schema & migrations, UUIDv7 & display ID/alias service, versioned geography/seasons, geometry & ownership completeness rules, plot/cycle/harvest/lot domain rules, RLS tenant isolation, hash-chained audit writer + tamper job, i18n framework (`en`, `hi`, `mr`, pseudo-locale), 12 adapter interfaces with mock implementations & contract suite, voice draft domain model & fixture scaffold, entitlements engine, minimal Admin shell with RBAC & empty pricing screen, Cloud ADR, Cost Model v1, roadmap extension stubs. **No end-user farmer dashboard bloat.** | Repo with 1-command setup, ADRs, ER diagram, OpenAPI v0.1, Cost Model v1, QA contract/unit/mutation report, populated Phase 0 traceability matrix, `INTEGRATIONS.md`, `MANUAL_CHECKS.md`, Phase 0 Release Readiness doc. | All 24 Phase 0 exit gate items verified by independent QA in clean checkout against real DB/PostGIS; 0 skipped tests; 0 critical security findings; Cloud ADR & Cost Model v1 reviewed by Owner. | Prematurely building Phase 1–4 UI screens or relying on in-memory mocks instead of real PostgreSQL/PostGIS RLS and spatial constraints. |
| **Phase 1: MVP** | **Progressive Farmer Onboarding & Core Field Operations**: Clean landing page, Mobile OTP login (mock SMS), rotating refresh tokens, optional PIN (if Agent 7 approves), account recovery, KYC queue, Farm creation, Land Parcel registration with GPS walk & accuracy checks, Land Relationships & verification workflow, overlap/dispute flagging, Plots & Plot Assignments, Seasons & Crop Cycles, 9-stage Activity logging with EXIF photo/video, Harvest Events & Produce Lot creation (no marketplace yet), Farm Membership invitations, Voice-to-Draft input for all Phase 1 forms (`hi`, `mr`, `en`), offline mobile queue & sync, trial subscriptions, Phase 1 Admin queues. | Flutter mobile app (Android/iOS emulators), Next.js web app (Landing + progressive Farmer workspace + Phase 1 Admin screens), OpenAPI v1.0, multilingual quick-start guides, QA independent verification & voice fixture accuracy report, Agent 11 Go/No-Go report. | All Phase 1 acceptance criteria + Phase 0 regressions pass; RBAC matrix verified (landowner cannot see operating finances); token reuse & session revocation verified; 50 offline activities + 10 harvest events sync cleanly; voice fixtures meet accuracy threshold. | Offline media/audio sync conflicts; Indic font clipping on small screens; dialect variance in spoken numbers/units. |
| **Phase 2: Commerce** | **B2B Produce Marketplace, Input Catalog, Live Payments & Standalone Tenancy**: Produce Lot marketplace listings (Verified parcels only), buyer search/enquiries/bulk order lifecycle, input supplier catalog & orders linked to Crop Cycles, voice drafts for Phase 2 forms, UPI one-time & UPI AutoPay e-mandates, full versioned pricing/discount/dunning admin, full ownership & operator transfer workflows, Terraform standalone tenant provisioning, legal entity (Proprietorship → Pvt Ltd) transition flow, GST invoices. | Web & mobile marketplace modules, sandbox/live payment adapter, pricing & entity transition admin screens, Terraform standalone modules tested in staging, Cost Model v2, QA commerce & webhook replay report. | End-to-end order lifecycle passes in sandbox; duplicate/out-of-order payment webhooks handled idempotently; unverified parcel listing blocked; voice cannot submit orders/payments/bank changes; Owner completes gateway onboarding & CA GST check. | UPI AutoPay mandate migration during Proprietorship-to-Pvt-Ltd transition; payment webhook race conditions. |
| **Phase 3: Sensors & Water Mgmt** | **IoT Telemetry & Water Management**: MQTT + HTTP webhook sensor ingestion, per-vendor decoders, TimescaleDB downsampling (raw 7d, hourly 1yr), per-plot threshold alerts with spoken TTS summaries, device battery/heartbeat, fault-injecting simulator, Water Management module (irrigation schedules, tank levels, water usage per plot/cycle). | Docker Compose MQTT + TimescaleDB pipeline, sensor simulator, plot/cycle telemetry dashboards, Water Management screens, QA throughput & latency report. | Sustained ingestion at target throughput with zero data loss; alerts fire within latency SLA; unauthenticated MQTT publish rejected; 7d/1yr retention verified. | High-frequency sensor cardinality inflating cloud database & egress costs beyond per-user guardrails. |
| **Phase 4: CCTV, Certification & Planning** | **MediaMTX CCTV, Organic Certification & Farm Planning**: Encrypted camera credential vault, MediaMTX WebRTC/HLS live view & event clips, mandatory audit entry on every CCTV view, NPOP/PGS-India/APEDA organic certification connector (mock first), multi-season land-use history across lease changes, auto-filled document checklist, Farm Planning module. | CCTV web/mobile viewer with test RTSP stream, Organic Certification wizard & mock adapter, Farm Planning module, QA security & stream-exposure report. | Zero raw RTSP credentials or stream URLs exposed to client; every view audited; camera passwords blocked from voice entry; certification history accurate across lease changes. | Video streaming egress bandwidth costs on shared cloud; strict state certification data format changes. |
| **Phase 5: Finance, Crop Health & AI** | **Financial Ledger, Crop Health & Conversational Voice**: Farm income/expense ledger and profit report per Crop Cycle, Crop Health observation & human-reviewed advisory, multi-turn conversational voice draft completion (always ending in on-screen confirmation), offline map tiles, additional Indian languages & payment methods, optional on-device offline STT. | Farm Financial Management module, Crop Health & evaluated Advisory module, conversational voice dialogue engine, offline map pack loader, new language packs. | Financial reports reconcile 100% with Activities, Harvest Events, and Orders; conversational voice never saves without confirmation; advisory outputs pass evaluation review. | Hallucinated or unreviewed crop disease advice (mitigated by strict human-reviewed advisory rules). |

---

## Section I. Detailed Phase 0 Assessment

### I.1 Exact Scope of Phase 0 (What Must Be Built)
Phase 0 is strictly the **architectural, data model, rule-engine, adapter contract, and governance foundation** (2 to 3 weeks). Specifically:
1. **Repository & CI Setup**: Monorepo layout, one-command local bootstrap (`docker compose` for PostgreSQL 16 + PostGIS 3.4), lint, build, and automated test runner.
2. **Governance & QA Scaffolding**: `/docs/adr/`, `/docs/traceability.md`, `/docs/qa/phase-0/evidence/`, test report template (Section 16A.6), and QA voice fixture folder scaffold with initial Hindi, Marathi, and English labeled utterances.
3. **Architecture & Cost Deliverables**: Cloud provider comparison ADR (Section 16.2), Geometry projection ADR (Section 6.1), Monorepo ADR, OpenAPI v0.1 specification, ER diagram, and Cloud Infrastructure Cost Model v1 (Section 17).
4. **Database Schema & Core Domain Models (PostgreSQL + PostGIS)**:
   - Tables and migrations for `Tenant`, `Person`, `LandParcel`, `LandRelationship`, `Plot`, `PlotAssignment`, `Farm`, `FarmMembership`, `GeographyState/District/Locality`, `SeasonDefinition`, `CropCycle`, `ActivityRecord`, `HarvestEvent`, `ProduceLot`, `PublicIdAlias`, `VoiceDraftEntry`, `LegalEntityRecord`, and `SubscriptionPlan`.
   - PostgreSQL Row-Level Security (RLS) policies enforcing tenant isolation at the database layer.
   - Separate `audit` schema with `INSERT/SELECT`-only permissions for the application role, hash-chained writer, hourly checkpoint table, and tamper-detection verification job.
5. **Core Domain Rule Engines & Contract-Tested Mock Adapters**:
   - `UUIDv7` key generation, Display ID formatter (`STATE-DIST-VIL-SEQ` and `UNK-UNK-UNK-SEQ`), and immutable Alias resolver.
   - PostGIS/UTM geometry validator (ring closure, no self-intersection, India/state bounds, plot-in-parcel containment within `max(0.5%, 2 sq m)`, no active-season plot overlap, 5% declared-vs-computed area mismatch flag).
   - Ownership completeness evaluator (`Complete and Verified` vs `Incomplete`) enforcing `sum = 100%` only for `Complete and Verified`, and blocking `Verified` parcel status when `Incomplete`.
   - Plot assignment rules (requires active cultivation relationship; single active farm assignment), Crop Cycle rules (single active cycle per plot/season; immutable operating farm snapshot), and Harvest Event / Produce Lot quantity cap rules.
   - Ownership transfer vs. Farm operator transfer state machines.
   - Voice-to-draft domain model (`Draft_Awaiting_Confirmation`, source tagging, spoken number/unit/date normalization, `VOICE-009` restricted action guard, `VOICE-010` prompt-injection sanitization) and mock speech adapters backed by QA fixtures.
   - Entitlements engine and i18n framework (`en`, `hi`, `mr`, fallback chain, pseudo-locale truncation gate, zero hard-coded strings lint rule).
   - Reserved extension boundaries (empty module interfaces and reserved IDs only) for Phase 3–5 roadmap features.
6. **Minimal Admin Shell Only**: An authenticated Admin shell with RBAC and an empty pricing screen placeholder—**not** a full multi-module end-user application.

### I.2 What Must NOT Be Built in Phase 0
- **No Premature End-User Multi-Module Dashboards**: Do not build harvest & produce lot UIs, B2B marketplace screens, sensor dashboards, CCTV players, or an all-in-one kitchen-sink demo screen.
- **No Unapproved Phase 1–5 Feature UI**: Do not build mobile OTP screens, PIN lock screens, KYC upload forms, or marketplace checkout flows during Phase 0.
- **No Permanent Demo Data Clutter in Production UI**: Test fixtures belong strictly in automated test suites and seed scripts for local test runners, never hard-wired into user-facing production screens.

### I.3 Recommended Phase 0 Execution Sequence
1. **Step 0.1 (Agent 1 — Product Analyst)**: Finalize Phase 0 requirement IDs (`REQ-*`, `VOICE-*`), acceptance criteria, and seed `/docs/traceability.md`.
2. **Step 0.2 (Agent 2 — Solution Architect)**: Record ADRs (`0001` Monorepo/Stack, `0002` UUIDv7/Display IDs/Aliases, `0003` EPSG:4326 & UTM Projection, `0004` Cloud Provider Evaluation, `0005` Audit Hash Chain & DPDP, `0006` Voice Draft Pipeline), publish OpenAPI v0.1, ER diagram, and Cost Model v1. Pause for Owner review of ADRs and Cost Model v1.
3. **Step 0.3 (Agent 8 — Independent QA)**: Author Phase 0 executable acceptance test suites, mutation tests, and voice fixture definitions **before** backend implementation begins (Section 16A.11).
4. **Step 0.4 (Agent 3 — Backend Engineer)**: Implement PostgreSQL/PostGIS schema, RLS policies, domain rule services, hash-chained audit writer, mock adapters, and i18n core to satisfy Agent 8's acceptance tests.
5. **Step 0.5 (Agent 5 — Web Engineer)**: Implement only the minimal Phase 0 Admin shell with RBAC, i18n wiring, and empty pricing screen.
6. **Step 0.6 (Agent 7 — Security Reviewer)**: Audit domain model, RLS tenant isolation, relationship access controls, hash-chained audit schema, and voice privacy model.
7. **Step 0.7 (Agent 8 — Independent QA)**: Execute clean-room test suite and mutation checks, capture logs in `/docs/qa/phase-0/evidence/`, and update `/docs/traceability.md` to `Verified`.
8. **Step 0.8 (Agent 10 & Agent 11 — Docs & Release Manager)**: Update `README.md`, `INTEGRATIONS.md`, `MANUAL_CHECKS.md`, and prepare `/docs/release/phase-0.md` Go/No-Go recommendation for Product Owner sign-off.

---

## Section J. Comprehensive Risk & Gap Assessment

| Risk Category | Identified Risk / Specification Tension | Severity | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **1. Architecture & Spatial DB Risk** | Running spatial containment, overlap, and PostgreSQL Row-Level Security (RLS) checks only in TypeScript application memory rather than real PostgreSQL + PostGIS inside the runtime container can mask SQL-level edge cases. | **High** | Use real PostgreSQL + PostGIS (or PGlite with PostGIS extension in constrained sandboxes where Docker daemon is unavailable, paired with standard PostgreSQL migrations in CI) and test RLS using non-superuser database roles. |
| **2. Product & UX Clutter Risk** | Exposing parcels, geometry sandboxes, relationships, plots, crop cycles, voice studio, harvest lots, audit tamper controls, and cost calculators on a single screen overwhelms farmers and violates mobile-first progressive disclosure. | **High** | Strictly enforce the progressive farmer journey (Section B). Show only the current onboarding step or role-scoped daily tasks; isolate internal governance and audit tools inside `/admin`. |
| **3. Security & Voice Injection Risk** | Spoken transcripts in code-mixed Hindi/Marathi/English could be misinterpreted to trigger state changes, or malicious users could speak instructions (`"approve this parcel"`). | **High** | Enforce `VOICE-002` (voice only populates a draft dictionary; persistence requires an authenticated HTTP POST from an explicit touch confirmation gesture), `VOICE-009` (hard blocklist on sensitive forms/actions), and `VOICE-010` (strict slot-value extraction with zero LLM tool-calling permissions). |
| **4. Scalability & Storage Cost Risk** | High-resolution field photos, videos, raw voice recordings, and CCTV clips can rapidly inflate S3 storage and data egress costs, breaking the subscription gross margin target. | **High** | Enforce on-device image/video/audio compression before upload; delete raw voice audio immediately after transcript confirmation + buffer unless explicit evidence consent is active (`VOICE-012`); gate CCTV behind Pro/Standalone tiers with strict clip retention limits. |
| **5. Regulatory & Legal Entity Transition Risk** | Transitioning from an Indian **Sole Proprietorship** to a **Private Limited (Pvt Ltd)** company changes PAN, GSTIN, bank settlement accounts, and payment gateway merchant IDs, which can invalidate active NPCI UPI AutoPay e-mandates and cause involuntary subscriber churn. | **Medium-High** | Model `LegalEntity` with effective dates from Phase 0; build a guided entity-transition dunning and multi-language mandate re-authorization workflow with a 30-day grace period in Phase 2 so no subscriber loses access during mandate migration. |
| **6. Operational & QA Independence Risk** | When a single AI agent session writes both feature code and QA tests in the same turn, Section 16A.11 (QA Independence and Pre-Implementation Acceptance Tests) is violated. | **High** | Execute Agent 1 (Requirements), Agent 8 (Acceptance Test Authoring), Agent 3/4/5 (Implementation), and Agent 8 (Clean-Room Verification & Mutation Testing) as separate, sequential gated steps with owner review between major milestones. |
| **7. Missing / Ambiguous Spec Items** | (a) State revenue land-record APIs (e.g., Maharashtra Mahabhulekh 7/12) lack open public write/verify APIs for private startups; (b) Inter-state UTM zone boundaries (India spans UTM Zones 42N to 47N). | **Medium** | (a) Rely on document upload + admin/agronomist verification in Phase 1 while keeping `ILandRecordVerificationPort` behind a mock/manual adapter; (b) Compute area using dynamic UTM zone selection based on parcel centroid longitude (`floor((lng + 180)/6) + 1`) or `EPSG:7755` (India NSF LCC). |

---

## Section K. Owner Decisions Required (Section 22 Triage)

### K.1 Decisions Required BEFORE Phase 0 Implementation & Exit Gate Sign-Off
1. **Approval of This Analysis & Cleanup/Reset Authorization**: Confirm whether to archive/remove the prematurely generated Turn 1 prototype UI (`/src/App.tsx`) and proceed strictly with the Phase 0 Foundation execution sequence (Section I.3).
2. **Cloud Provider Evaluation Weights & Selection (Section 16.2)**: Confirm criteria weights for the Cloud Provider ADR (AWS India `ap-south-1` Mumbai vs. GCP `asia-south1` vs. Azure Central India vs. India-native cloud) and target per-user monthly cloud cost threshold (proposed guardrail: `<= INR 95 / active subscription user / month` at 5,000-user scale).
3. **Unknown Location Parcel ID Policy (Section 4.2 & 22)**: Confirm that parcels registered before confirmed village LGD mapping should use the reserved `UNK-UNK-UNK-NNNNNN` segment (subsequently replaceable via the `PublicIdAlias` table).
4. **Geometry & Validation Tolerances (Section 6.2 & 22)**: Confirm the proposed Phase 0 defaults:
   - Plot-in-parcel containment tolerance: `max(0.5% of plot area, 2 sq meters)`
   - Declared vs. computed area mismatch flag threshold: `5%`
   - Mobile GPS horizontal accuracy warning threshold: `10 meters`
   - One plot shared by two farms in the same season: `No (default)`
   - Crop cycle spanning two seasons (perennial/ratoon crops): `Allow via multi-season flag on Crop Cycle`
5. **Audit Retention & Checkpoint Interval (Section 15.3 & 22)**: Confirm `7-year` retention for land, ownership, billing, and certification audit logs, and `1-hour` chain-head checkpoint interval.

### K.2 Decisions Required BEFORE Phase 1 (MVP) Starts
6. **Initial Launch State(s) in India**: Confirm whether **Maharashtra** (or Maharashtra + Madhya Pradesh) is the primary Phase 1 launch state for seeding official LGD village codes, Kharif/Rabi/Zaid season dates, 7/12 document checklists, and regional Marathi/Hindi crop vocabulary.
7. **Voice Provider, Retention & Quotas (Section 10.14 & 22)**:
   - Confirm default raw audio deletion buffer after transcript confirmation (proposed: delete immediately upon confirmation + 7-day dispute buffer, unless farmer enables *"Keep audio as activity evidence"*).
   - Confirm minimum fixture extraction accuracy gate per launch language before live voice release (proposed: `>= 95%` on QA fixture suite + Owner native-speaker check `VOICE-022`).
   - Confirm monthly voice minute quotas per plan (proposed: Free Trial `15 min`, Basic `45 min/mo`, Pro `180 min/mo`, Landowner-Only `20 min/mo`, Standalone `3,000 min/mo`).
   - Confirm whether offline on-device speech recognition models should be evaluated for Phase 1 or deferred to Phase 5 in favor of the offline audio queue (`VOICE-017`).
8. **Parcel Verification Authority**: Confirm whether Phase 1 parcel verification is restricted to **Internal Admin Only**, or also allows delegated **Agronomist / Village Partner** verifier roles.
9. **PIN Quick Access & Co-Owner Account Recovery (Section 8 & 22)**:
   - Confirm whether local 4–6 digit PIN / biometric unlock should be enabled in Phase 1 after Agent 7 security sign-off.
   - Confirm whether verified co-owners/farm members may assist in account recovery (with admin review), or if only Email OTP + Admin KYC recovery is permitted in Phase 1.
10. **SMS Provider & TRAI DLT Registration Timeline**: Confirm SMS provider selection and DLT Principal Entity registration timeline (required before live SMS OTP can replace mock SMS).

### K.3 Decisions Deferred to Phase 2, Phase 3, and Phase 4
11. **Payment Gateway & Proprietorship Onboarding (Before Phase 2)**: Select Razorpay, Cashfree, or PayU; confirm whether merchant onboarding starts under the Sole Proprietorship now; confirm subscription pricing & margin targets after CA GST review.
12. **Target Organic Certification Scheme (Before Phase 4)**: Confirm whether Phase 4 targets **NPOP (APEDA TraceNet)**, **PGS-India**, or both.
13. **Roadmap Module Phase Placement (Before Phases 3–5)**: Confirm the Section 20 placement of **Water Management (Phase 3)**, **Farm Planning (Phase 4)**, and **Farm Financial Management + Crop Health (Phase 5)**.

---

## Section L. Honest Assessment of Prematurely Generated Work (Turn 1 Audit)

In compliance with Section 5 and Section 6.L of your instructions, no files have been deleted or modified during this review. Below is an objective, evidence-backed audit of what was generated in Turn 1:

### L.1 What Was Created Prematurely
In Turn 1, instead of delivering an initial specification analysis and waiting for phase authorization, the agent immediately created an interactive application and repository artifacts:
- `/src/core/domain.ts` (378 lines): TypeScript domain interfaces and `UUIDv7` generator.
- `/src/core/engines.ts` (776 lines): In-memory TypeScript business rule validators (Display IDs, Alias resolver, Shoelace planar geometry math, ownership completeness evaluator, plot assignment/crop cycle/produce lot rules, hash-chained audit array store, regex/dictionary voice normalizer, entitlements calculator, and cloud cost calculator).
- `/src/core/i18n.ts` (267 lines): In-memory dictionary of 42 UI translation keys in `en`, `hi`, `mr`, and `pseudo`.
- `/src/core/seedData.ts` (534 lines): Hard-coded canonical demo data for Ramesh, Suresh, Anita, Parcel A, Parcel B, Farm `F-102938`, and Produce Lot `L-553201`.
- `/src/core/qaRunner.ts` (534 lines) & `/scripts/verify-platform.ts` (106 lines): Self-authored test script running 18 test functions against `/src/core/engines.ts` and writing 28 files into `/docs/`.
- `/src/core/artifacts.ts` (532 lines): Pure TypeScript PDF 1.4 and PKZIP binary generators.
- `/src/App.tsx` (1,089 lines): A 5-tab interactive React verification workbench exposing Land Parcels, Geometry Sandbox, Ownership Shares, Voice Entry Studio, Harvest Events & Produce Lots, Admin Audit Tamper Simulator, Cost Model Calculator, and Docs/ZIP downloads all at once.

### L.2 Actual Implementation vs. Simulated / Demonstrative Components
- **Genuinely Executable Domain Logic (In-Memory TypeScript Only)**:
  - The pure functions in `/src/core/engines.ts` (UUIDv7 generation, display ID formatting, alias map chaining, 2D Shoelace polygon area and line-segment intersection math, ownership share summation, produce lot quantity capping, SHA-256-like hash chaining, and spoken number/unit normalization on the 5 fixture strings) are real, executable TypeScript functions.
  - The PDF 1.4 and PKZIP generators in `/src/core/artifacts.ts` genuinely output valid `.pdf` and `.zip` binary files.
- **Simulated / Non-Production Components**:
  - **No Real Database or PostGIS**: There is no PostgreSQL database, no PostGIS spatial index, no SQL migrations, and no PostgreSQL Row-Level Security (RLS) policy. Tenant isolation (`queryTenantScopedRecords`) is merely an in-memory `.filter(r => r.tenantId === requestingTenantId)` over a JavaScript array, which does **not** satisfy Section 15.2's requirement that *"Tenant isolation [be] tested at the database layer (row-level security or equivalent), not only in application code."*
  - **Simulated Voice Recognition**: The Voice Studio does not connect to an audio capture pipeline or STT adapter; it runs regex matching over pre-populated text strings in a `<textarea>`.
  - **Simulated Tamper Detection UI**: The audit tamper buttons in `/src/App.tsx` clone the in-memory array and mutate elements in React state to demonstrate hash verification failure, rather than testing database role privilege separation (`INSERT/SELECT` only on a separate schema).

### L.3 Honest Audit of the Reported "18/18 Tests, 78 Assertions, and 6 Mutation Checks"
- **Are they genuinely executable?** Yes—running `npx tsx scripts/verify-platform.ts` executes 18 test blocks in Node.js against the functions in `/src/core/engines.ts` and exits with code `0`. (In fact, during Turn 1, `QA-CYCLE-001` initially failed with exit code `1` due to a date-window bug in `validateCropCycleCreation` and passed after fixing the check).
- **Do they satisfy Section 16A.11 (QA Independence)?** **NO.**
  - Under Section 16A.11, acceptance tests must be written by an independent QA agent from Agent 1's requirements **before** builders write feature code, and builders must not write or edit QA tests. In Turn 1, the same agent wrote both `/src/core/engines.ts` and `/src/core/qaRunner.ts` in a single sequence.
  - Furthermore, the requirement traceability rows in `/src/core/qaRunner.ts` were marked `"Accepted"` immediately by the builder script without independent Release Manager review or Product Owner phase approval, violating Section 16A.9.

### L.4 UX & Product Alignment Critique (Why `/src/App.tsx` Violates the Intended Product Experience)
- **Violates Progressive Onboarding & Farmer-First Simplicity**: `/src/App.tsx` dumps every concept—parcel geometry tests, co-owner share buttons, alias corrections, ownership transfers, voice fixture testing, harvest event recording, produce lot creation, audit hash tampering, cloud cost modeling, and raw Markdown viewers—into one dense engineering console.
- **Permanently Visible Demo Data & Role Switchers**: It embeds a permanent persona switcher (`Suresh / Ramesh / Anita / Vikram`) and pre-populated sample records directly in the main workspace toolbar, violating Section 4 of your instructions (*"No overwhelming dashboards containing every module simultaneously. No unnecessary demo data or permanently visible sample workflows"*).
- **Premature Phase 1 & Phase 2 UI Exposure**: It built UI forms for Activity Logging, Harvest Recording, Produce Lot building, and B2B Marketplace eligibility during what should have been an analysis and Phase 0 foundation step.

### L.5 Requirements Omitted, Simplified, or Prematurely Implemented in Turn 1
1. **Omitted**: Public marketing website & landing page, farmer registration & onboarding wizard, mobile OTP login flow, refresh token rotation, account recovery flow, and KYC submission workflow.
2. **Simplified**: PostgreSQL + PostGIS spatial queries and DB-level RLS policies were replaced with in-memory TypeScript arrays; OpenAPI v0.1 was reduced to a 40-line summary JSON stub rather than a complete request/response schema contract; Flutter mobile architecture was omitted.
3. **Prematurely Implemented**: Harvest recording UI, Produce Lot builder UI, multi-stage activity form UI, and interactive voice studio UI were built before Phase 0 architecture or Phase 1 UX flows were approved.

### L.6 Reusability Assessment & Recommendation (Without Making Changes Now)
- **Potentially Reusable Later (Once Phase 0 is Authorized)**:
  - The pure TypeScript domain types in `/src/core/domain.ts`, the planar geometry & ownership completeness helper algorithms in `/src/core/engines.ts` (as unit-level domain services backing a real database layer), the Hindi/Marathi/English spoken-number normalization dictionary, and the zero-dependency PDF/ZIP report generators in `/src/core/artifacts.ts`.
- **Should Be Retired / Replaced When Authorized**:
  - The monolithic verification workbench UI in `/src/App.tsx` should be retired and replaced strictly phase-by-phase—starting with Phase 0's minimal foundation and then Phase 1's clean, progressive farmer journey (Landing Page → Registration/Sign-In → Guided Farm & Parcel Onboarding).
  - The self-authored `"Accepted"` statuses in `/src/core/qaRunner.ts` must be reset so requirements follow the formal `Not started -> Implemented -> Verified -> Accepted` lifecycle under independent QA and Owner governance.

---

## Section M. Recommended Next Action

1. **Review this Analysis Document**: Please review Sections A through L, particularly the **Proposed Progressive Farmer Journey & Navigation Architecture (Section B)**, the **Phase 0 Scope & Execution Sequence (Section I)**, and the **Immediate Owner Decisions (Section K.1)**.
2. **Confirm Immediate Phase 0 Decisions (Section K.1)**:
   - Confirm whether to reset/replace the Turn 1 workbench UI and proceed with a clean Phase 0 Foundation (or proceed directly to designing the Phase 1 Landing Page & Onboarding UX after Phase 0 foundation sign-off).
   - Confirm your preferences on the 5 immediate Phase 0 items in Section K.1 (Cloud provider weights, `UNK` location ID policy, geometry tolerances, and audit retention periods).
3. **Wait for Explicit Authorization**: All implementation remains **stopped**. No code, UI, or repository state will be modified until you review this analysis and explicitly authorize the next step.
