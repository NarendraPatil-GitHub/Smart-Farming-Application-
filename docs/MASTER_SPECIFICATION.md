# Smart Farm Platform — Complete Master Specification (Owner Baseline)

**Project**: Smart Farm Platform  
**Type**: Commercial product | India launch | Multilingual (English, Hindi, Marathi) | Mobile + web | Cloud-hosted  
**Status**: Authoritative Owner Specification Baseline (Preserved Reference Document)

---

## 1. GOAL
A commercial platform that helps farmers and land holders record land, manage cultivation and farming activities with photo and video evidence, enter any record by voice or by typing, record harvests and produce lots, monitor farm sensors and CCTV, sell produce through a B2B marketplace, buy inputs (seeds, fertilizers, organic fertilizers), and prepare organic certification requests.

Two commercial tiers, one codebase:
- **Subscription**: individual farmers with small land holdings, on shared cloud.
- **Standalone**: large land owners, on a dedicated cloud tenant with its own database and storage bucket. Licensed per farm or per year, with higher or unlimited limits, full sensor and CCTV features, and custom onboarding.

Roadmap features planned after Phase 1 (Section 20): Farm Planning, Farm Financial Management, Water Management, and Crop Health. They are not in Phase 1 scope. Phase 0 reserves their extension points only.

---

## 2. DEVELOPMENT CONSTRAINTS
- The engineering team is AI agents. The product owner is the only human.
- The owner handles only what agents cannot: business and store accounts, legal, pricing and entity decisions, payment gateway onboarding, SMS provider registration, speech provider selection and contract, cloud provider selection and account setup, a final review of recorded demos, the manual device and voice checks in `MANUAL_CHECKS.md`, and the final approval of every live production release (Section 18, Agent 11).
- All automated testing is done by agents under Section 16A. QA is independent of the builders (Section 16A.11).
- No third-party APIs are available yet. Every external integration sits behind an adapter with three implementations: `mock` (default), `sandbox`, and `live`. Switching is a config change. Live integrations are built only after access is confirmed. A mock or sandbox is never presented as live, in UI, logs, or docs.
- Every agent leaves the repo runnable with one command and a self-check script. Work in small, reviewable increments.

---

## 3. CORE DOMAIN MODEL
Each concept is a separate entity. A person can hold several roles across several entities, and no single record stands for all of them.

### 3.1 Tenant, person, and farm: definitions
- **Person**: the actual individual. A global identity, holding one login and one set of personal attributes. A person exists once across the platform.
- **Tenant**: the data-isolation and billing boundary. Every farm belongs to exactly one tenant.
  - **Shared cloud**: each subscribing farm owner has a tenant, and the shared cluster isolates tenants logically (row-level security, tenant-scoped keys, tenant-scoped storage prefixes). Cross-tenant data access is prohibited.
  - **Standalone**: each large-owner customer is a dedicated tenant with its own database, bucket, and encryption keys.
- **Farm**: the operational farming entity inside one tenant. It groups the plots an operation manages. A farm is not the same as the land.
- **Membership**: the relationship between a person and a farm (or a tenant). A worker can work for farms in several tenants. The identity is global. Authorization data is written to the farm's tenant only, and each tenant sees only its own records for that person.
- **Relationship between tenant, farm, and person**:
  - A person can own a tenant (paying account holder), hold farm memberships in other tenants, and hold land relationships that are not tied to any farm.
  - Land Parcels belong to the tenant that registered them. A parcel that spans two tenants (for example, co-owners who each registered it) is recorded once in the tenant that holds the verified owner record, and the other tenant sees a reference only.

### 3.2 Entities and their meaning
- **Land Parcel**: the physical geographical property, identified by its survey or khasra number and boundary geometry (Section 6). It exists independently of anyone farming it.
- **Land Relationship**: a time-bound link between a Person and a Land Parcel. Relation types: `Owner`, `Co-owner`, `Lessee`, `Cultivator`, `Shared Cultivator`, `Authorized Operator`. Each record has `share_percent` (where relevant), `valid_from`, `valid_to`, `evidence_document`, verification status, and `approved_by`.
- **Plot**: a cultivable operational unit inside one Land Parcel. Has its own area and geometry. Plot geometry must fit within the parcel (Section 6).
- **Farm**: the operating unit (see 3.1).
- **Plot Assignment**: a time-bound record that places a Plot under a Farm (`plot_id`, `farm_id`, `valid_from`, `valid_to`). A plot can have only one active farm assignment at a time, unless an explicit shared-operation rule is configured.
- **Farm Membership**: roles: `Farm Owner` (operating control, finances, approvals), `Manager` (delegated by owner), `Worker` (assigned plots and tasks only), `Viewer` (read-only, for advisors or family). Each membership has `valid_from`, `valid_to`, invitation record, and consent record.
- **Season**: a cultivation cycle defined per state or agro-climatic region, for example `Kharif`, `Rabi`, `Zaid`, or a custom season. Holds start and end dates per year. Reference data managed by admin (Section 11).
- **Crop Cycle**: one crop cultivated in one plot during one season. Holds crop, variety, sowing date, expected harvest, status (`planned`, `active`, `harvested`, `failed`, `closed`), and the Farm operating it at the time (captured as a snapshot, not looked up later).
- **Activity**: a logged action within a Crop Cycle, performed by a Person, recorded against the Farm and Plot at that time. Each Activity records its input method (`typed` or `voice`) and, where voice was used, a reference to the transcript and audio (Section 10.14).
- **Harvest Event**: a harvest action within a Crop Cycle. One Crop Cycle can have several Harvest Events (for example, multiple pickings). Holds: date, quantity and unit, quality grade, storage location, performed-by person, operating farm at the time, evidence media, and input method. Harvest Events are the only source of produce quantity. Activities record work, Harvest Events record yield.
- **Produce Lot**: a quantity of produce built from one or more Harvest Events of the same crop, variety, and grade. Marketplace listings reference Produce Lots, never Crop Cycles directly. A lot holds its harvest event references, so the origin and operator history stay traceable.

### 3.3 Example of how the entities connect
- Ramesh owns Parcel A (Owner, 100%). Suresh leases Parcel A for two seasons (Lessee). Suresh runs Farm F-102938 operating Plot A1 inside Parcel A through a Plot Assignment. Suresh's worker Anita is a Farm Membership with the Worker role, limited to Plot A1. In the Kharif season, Plot A1 has a Crop Cycle for cotton. Anita records the sowing activity by voice in Marathi. At harvest, two Harvest Events record 800 kg and 450 kg. Suresh builds a Produce Lot from them for a marketplace listing. Ramesh keeps the land relationship and can see the land record, but he does not see Suresh's operating finances.
- When the lease ends, the Land Relationship for Suresh ends and the Plot Assignment ends on the same date. Historical Crop Cycles, Activities, Harvest Events, and Produce Lots keep Suresh as the operator.

### 3.4 Rules
- Land ownership, lease, cultivation, and farm operation are independent. Changing one does not automatically change another.
- A Land Relationship is required before a Plot Assignment can be created.
- Ownership share rules apply only once ownership is complete and verified (Section 7.1).
- A Crop Cycle can be created only for a Plot that has an active Plot Assignment in that season.
- Activities, Harvest Events, and Crop Cycles keep the actor, farm, and relationship as they were at the time. They are never reassigned.
- Organic certification and marketplace listings reference Crop Cycles and Produce Lots, so they carry the land and operator history for that cycle.

---

## 4. IDENTIFIERS, DISPLAY IDs, AND ALIASES
- **4.1 Internal identifiers (primary keys)**: Immutable UUIDs (`UUIDv7` preferred): Tenant, Person, Land Parcel, Land Relationship, Plot, Plot Assignment, Farm, Farm Membership, Season, Crop Cycle, Activity, Harvest Event, Produce Lot, Voice Entry, Legal Entity, Buyer, Supplier. Foreign keys reference UUIDs only. Display IDs are never used as keys or joins. Internal IDs are never shown to users.
- **4.2 Public display identifiers**:
  - Public Land ID: `STATE-DISTRICT-VILLAGE-SEQUENCE`, e.g. `MH-PUN-KHD-000123`. Unknown location uses `UNK`, e.g. `UNK-UNK-UNK-000124`.
  - Public Plot ID: Public Land ID + plot code, e.g. `MH-PUN-KHD-000123-P02`.
  - Public Farm ID: `F-` + sequence, e.g. `F-102938`.
  - Public Worker ID: `W-` + sequence, e.g. `W-004567`.
  - Public Produce Lot ID: `L-` + sequence, e.g. `L-553201`.
  - Personal fields (name, mobile, email) are attributes, never part of any ID, URL, or log line.
- **4.3 Corrections and aliases**: Issued public IDs are never reassigned or silently changed. Corrections issue a new public ID and create an alias record (`old_public_id -> new_public_id`, reason, evidence, `approved_by`, effective date). Both resolve to the record; old ID shown as `"formerly"`. Aliases are never deleted and every creation is audited.

---

## 5. GEOGRAPHY (configurable, versioned reference data)
- State, District, and Locality are separate versioned reference tables with UUID, official code (LGD / Census), names in each launch language, `valid_from`, `valid_to`, and `supersedes_id`.
- A new code-list version never changes existing parcel records or issued public IDs.
- Pending localities stored with free-text name for later admin mapping. Season definitions versioned per state.

---

## 6. GEOMETRY AND BOUNDARY VALIDATION
- **6.1 Coordinate and storage standard**: Stored in WGS 84 (`EPSG:4326`). Areas and distances computed in a projected coordinate system suitable for India. Stored area is always computed from geometry.
- **6.2 Geometry rules**: Valid closed polygon ring (no self-intersection, no duplicate consecutive vertices). Coordinates inside India and state bounds. Plot geometry contained within parcel geometry (default tolerance: `0.5%` of plot area or `2 sq m`, whichever is larger). Active plots in same season must not overlap. Declared vs computed area agreement within configurable tolerance (default `5%`).
- **6.3 Field capture and GPS quality**: Horizontal accuracy recorded per vertex; points worse than threshold (default `10 m`) flagged. Walked-boundary stores raw track and simplified polygon.
- **6.4 Overlap and duplicate detection**: Cross-tenant parcel overlaps trigger dispute flag and admin review. Duplicate survey numbers in same state/district flagged.
- **6.5 Evidence and audit**: Every geometry change is versioned and audited.

---

## 7. OWNERSHIP, VERIFICATION, AND TRANSFERS
- **7.1 Ownership completeness and share validation**: `Complete and Verified` (all shares recorded, evidenced, verified, totaling 100%) vs `Incomplete` (missing, unevidenced, unverified, or not totaling 100%). Share validation (`total = 100%`) enforced ONLY when `Complete and Verified`. Incomplete ownership stores shares, flags gap, blocks `Verified` parcel status, does not block `Provisional` registration or plot setup.
- **7.2 Land parcel verification**: `Draft -> Provisional -> Verified -> Disputed -> Archived`. Provisional blocks marketplace listings, certification requests, and standalone license activation via the entitlements engine.
- **7.3 Farm status**: `Active`, `Suspended`, `Archived` (and `Provisional` if any active plot is on a Provisional parcel).
- **7.4 Land relationship transfer (ownership)**: Changes Land Relationships, not the Farm. Cultivator/lessee unaffected unless lease ends. Subscriptions move only with paying person's explicit consent.
- **7.5 Farm operation transfer (operator change)**: Farm Membership change does not affect land ownership.

---

## 8. AUTHENTICATION
- Primary login via mobile number + 6-digit SMS OTP (5-min expiry, single use, localized DLT template, rate-limited, generic error messages). Optional verified email login.
- Persistent device login with short-lived access token and rotating refresh token in hardware keystore. Reuse of old refresh token revokes session chain.
- Optional 4–6 digit device PIN / biometric unlock (gated by Agent 7 security review, off by default, 5 wrong PINs force fresh OTP, never authorizes sensitive actions).
- Account recovery fallback chain (Email OTP -> Co-owner/member confirmation if enabled -> Admin KYC recovery with 48-hour waiting period).
- SIM-change and new-device detection with 24-hour cooling-off period on sensitive actions.
- Device management and session revocation.

---

## 9. COMMERCIAL MODEL
- **Subscription (small farmers)**: Shared cloud, monthly/yearly plans, limits on farms/parcels/plots/area/workers/storage/video/voice minutes/sensors/cameras. Landowner-only plan available.
- **Standalone (large land owners)**: Dedicated cloud tenant (isolated DB, S3 bucket, KMS keys), licensed per farm or per year.
- **Entitlements engine**: Central service enforcing plan limits, verification state, relationship rules, and voice quotas.

---

## 10. FUNCTIONAL REQUIREMENTS (10.1 – 10.14)
- **10.1** Authentication, Messaging & RBAC
- **10.2** Person Registration (KYC)
- **10.3** Land Parcel Registration
- **10.4** Land Relationships
- **10.5** Farms and Farm Membership
- **10.6** Plots and Plot Assignments
- **10.7** Seasons and Crop Cycles
- **10.8** Multi-Stage Activity Workflow (9 stages, photo/video EXIF, voice or typed)
- **10.9** Harvest Events and Produce Lots
- **10.10** Produce and B2B Marketplace
- **10.11** Organic Certification Connector (NPOP / PGS-India / APEDA)
- **10.12** Input Marketplace (Seeds, Fertilizers, Organic Fertilizers)
- **10.13** Sensor Integration (MQTT, HTTP webhook, TimescaleDB downsampling, simulator)
- **10.14** Voice Input for All Entries (`VOICE-001` through `VOICE-022`: Speak control, on-screen editable draft, mandatory confirmation, source marking, TTS readback, Hindi/Marathi/English + code-mixed speech, spoken number/unit/date normalization, fuzzy master data matching, restricted actions block, prompt injection defense, consent & retention, offline queue, quota metering, QA fixtures, and owner manual native-speaker check).

---

## 11–22. ADMIN, PRICING/LEGAL ENTITY, MULTILINGUAL, NO-API ADAPTERS, AUDIT INTEGRITY, TECH STACK, COST MODEL, MULTI-AGENT PLAN (18 & 16A), TESTING, PHASES 0–5, RULES & OPEN ITEMS
*(Full requirements for Sections 11 through 22 and Phase 0–5 exit gates are analyzed in detail in `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` and preserved as the governing specification baseline.)*
