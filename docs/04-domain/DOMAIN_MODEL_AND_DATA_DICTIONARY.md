# Domain Model, Entity Data Dictionary, Reassessed Spatial Architecture & State Machines

- **Document ID**: `DOC-DOM-001`
- **Title**: Argon (`KrishiSetu`) Complete Domain Model, 15-Entity Data Dictionary, Reassessed WGS84 Geodesic Spatial Rules, Sibling-Plot Topology Rules & State Machines
- **Version**: `1.1.0` *(Gate 2 Corrective Review Revision)*
- **Status**: `Proposed` *(Pending Project Owner & Independent Reviewer Approval at Gate 2)*
- **Owner Agent**: Agent 2 — Requirements & Domain Architect
- **Reviewer Agent**: Agent 6 — Spatial, Voice & Offline Sync Architect
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-08`, `WU-P0-10`, `WU-P0-12`, `WU-P0-13`, `WU-P0-19`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `DOC-DOM-001 v1.0.0`
- **Related Requirements**: `REQ-P0-ID-001`..`003`, `REQ-P0-DOM-001`..`004`, `REQ-P0-TRC-001`..`003`, `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0002`, `ADR-0003`, `ADR-0004`, `ADR-0007`, `ADR-0008`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Corrective Review Baseline)`

---

## 1. Ubiquitous Language & Agricultural Domain Glossary

| Term | Domain Definition |
| :--- | :--- |
| **Tenant (`Tenant`)** | Top-level isolation boundary representing an individual farmer account (`SAAS_SHARED`) or a dedicated agricultural enterprise (`STANDALONE_DEDICATED`). |
| **Land Parcel (`LandParcel`)** | A legally surveyed parcel of agricultural land identified by State, District, Taluka/Tehsil, Village, and Survey / Gat / Khasra Number (e.g., Maharashtra 7/12 Utara record). Note: Platform records represent farmer-declared or revenue-portal-matched operational records, not a judicial determination of legal title. |
| **Land Relationship (`LandRelationship`)** | The declared or documentary tenure linking a user/party to a `LandParcel` (`OWNER`, `CO_OWNER`, `LEASEHOLDER`, `SHARE_CROPPER_BATAI`, `FAMILY_OPERATOR`) with an explicit `ownership_share_pct`. |
| **Farm (`Farm`)** | An operational management unit grouping one or more `LandParcel` records under unified farm governance. May consist of a single contiguous polygon or a `MultiPolygon` when separated by public roads, canals, or fragmented holdings. |
| **Farm Management Assignment (`FarmManagementAssignment`)** | A time-bounded delegation (`valid_from` to `valid_to`, plus optional `revoked_at` timestamp) granting a `FARM_MANAGER` or `WORKER` operational authority on a specific `Farm`. |
| **Plot (`Plot`)** | A physically demarcated, contiguous cultivable sub-division (`Polygon`, optionally with interior exclusion holes for wells/structures) inside a `Farm` with a closed WGS84 boundary and spheroidal geodesic area in hectares. |
| **Crop Cycle (`CropCycle`)** | A seasonal cultivation run (`KHARIF`, `RABI`, `ZAID`, `PERENNIAL`, `ANNUAL`) of a specific crop and variety on a `Plot` with an explicit `allocated_area_pct` ($\in (0, 100\%]$) to support intercropping on the same plot. |
| **Activity Record (`ActivityRecord`)** | A timestamped farming operation performed during a `CropCycle` backed by photo/video/audio evidence. |
| **Harvest Record (`HarvestRecord`)** | A recorded harvest event from a `CropCycle` capturing gross/net yield weight, moisture/grade, and harvest date. |
| **Produce Lot (`ProduceLot`)** | A traceable commercial batch of harvested produce aggregated from one or more `HarvestRecord` entries of the same crop variety within the same tenant. |
| **Voice Draft (`VoiceDraft`)** | An ephemeral, unconfirmed record created by the voice transcription and entity extraction pipeline that cannot affect domain tables until explicitly confirmed by an authorized user. |

---

## 2. Corrective Workstream C — Reassessed Spatial & Geodesic Architecture

### 2.1 Why Universal UTM Zone Projection Was Replaced as the Primary Area Calculator
In `v1.0.0`, area calculation referenced projecting polygons into India UTM zones (`EPSG:32643` to `EPSG:32646`). Reassessment identified two technical flaws with relying on planar UTM projections for India-wide agricultural area validation:
1. **UTM Zone Boundary Crossing & Meridian Seams**: The $78^\circ\text{E}$ meridian (separating UTM Zone 43N `EPSG:32643` and Zone 44N `EPSG:32644`) passes directly through major agricultural regions of Maharashtra (Amravati/Wardha/Yavatmal), Telangana, Karnataka, and Madhya Pradesh; $84^\circ\text{E}$ (Zone 44N/45N) bisects Odisha and Andhra Pradesh; $90^\circ\text{E}$ (Zone 45N/46N) bisects Assam and Meghalaya. A large farm, FPO cluster, or parcel straddling a $6^\circ$ UTM zone boundary cannot be projected into a single UTM zone without cross-zone distortion.
2. **Scale Factor Distortion**: Transverse Mercator has a central meridian scale factor of $0.9996$ (an inherent $-0.08\%$ area error at the central meridian and up to $+0.2\%$ near zone edges).

### 2.2 Authoritative India-Wide Geodesic Area & Geometry Specification (All 19 Dimensions)

| # | Spatial Dimension | Authoritative Technical Rule & Formula | Error Code on Violation |
| :- | :--- | :--- | :--- |
| 1 | **WGS84 Geometry Storage** | All spatial boundaries are stored in **`EPSG:4326`** (WGS 84 geodetic longitude/latitude degrees) both as validated RFC 7946 GeoJSON (`boundary_geojson JSONB`) and PostGIS geometry (`geom geometry(MultiPolygon, 4326)` for `LandParcel`/`Farm`; `geom geometry(Polygon, 4326)` for `Plot`). | `ERR_INVALID_CRS_OR_GEOJSON` |
| 2 | **Authoritative Geodesic / Spheroidal Area Calculation** | Area is computed directly on the **WGS 84 oblate spheroid** ($a = 6378137.0\text{ m}$, $f = 1 / 298.257223563$) using Karney's (2013) geodesic polygon area algorithm:<br>- **In PostGIS (Levels B/D)**: `ROUND((ST_Area(geom::geography, true) / 10000.0)::NUMERIC, 4)` (in hectares, `use_spheroid = true`).<br>- **In Deterministic TypeScript Engine (Level C / Offline Client)**: Karney WGS84 ellipsoidal excess integration matching `ST_Area(geom::geography, true)` to within $\le 0.01\%$ ($1\text{ m}^2$ per hectare). | — |
| 3 | **Appropriate Role of UTM Projections (`EPSG:32643`–`32646`)** | UTM projections are **never** used as the authoritative area calculator. Local UTM or `geography` metric casting (`ST_Buffer(geom::geography, meters)::geometry`) is used solely for short-distance metric buffer tolerances ($0.50\text{ m}$ GPS jitter buffer). | — |
| 4 | **Geometries Crossing UTM Zone Boundaries** | Because `ST_Area(geom::geography, true)` integrates ellipsoidal geodesic triangles directly in `(lon, lat)` on the WGS84 spheroid, farms or parcels crossing $78^\circ\text{E}$, $84^\circ\text{E}$, or $90^\circ\text{E}$ have **zero seam discontinuity** and identical accuracy across all of India. | — |
| 5 | **India-Wide Geographic Coverage Bounding Box** | Every vertex $(\text{lon}, \text{lat})$ must fall within the Indian Territory & Island bounding envelope: $\text{lon} \in [68.0000000^\circ\text{E}, 97.5000000^\circ\text{E}]$ and $\text{lat} \in [6.0000000^\circ\text{N}, 37.5000000^\circ\text{N}]$. Swapped `[lat, lon]` coordinates are automatically detected and rejected. | `ERR_COORDINATES_OUTSIDE_INDIA_BOUNDS` |
| 6 | **Polygon vs. MultiPolygon Handling** | - **`LandParcel` & `Farm`**: Stored as `MultiPolygon` (a single-part `Polygon` is normalized to a 1-element `MultiPolygon` via `ST_Multi`) so farms bisected by a village road, canal, or railway track are represented accurately.<br>- **`Plot`**: Must be a single contiguous `Polygon` (`GeometryType = 'POLYGON'`). Disjoint cultivation areas must be registered as separate `Plot` entities. | `ERR_PLOT_MUST_BE_CONTIGUOUS_POLYGON` |
| 7 | **Polygon Holes (Interior Exclusion Rings)** | Supported on `LandParcel`, `Farm`, and `Plot` to exclude uncultivable interior features (wells, farm ponds, rock outcrops, cattlesheds).<br>- Every interior ring must be closed, valid, strictly inside the exterior ring (`ST_Within(hole, exterior)`), and disjoint from other interior rings.<br>- **Net Cultivable Area**: $A_{\text{net}} = A_{\text{exterior}} - \sum_{k=1}^{m} A_{\text{hole}, k}$ (handled natively by `ST_Area(geom::geography, true)`). | `ERR_INVALID_POLYGON_HOLE_TOPOLOGY` |
| 8 | **Ring Closure** | Every exterior and interior linear ring must have $\ge 4$ coordinate tuples (at least 3 distinct non-collinear vertices) where the first and last vertex are bit-identical ($P_0.\text{lon} = P_{n-1}.\text{lon} \land P_0.\text{lat} = P_{n-1}.\text{lat}$). | `ERR_POLYGON_RING_NOT_CLOSED` |
| 9 | **Coordinate Precision & Deduplication** | Coordinates are normalized to **7 decimal places** ($\approx 1.1\text{ cm}$ ground resolution at Indian latitudes). Inputs with NaN, Infinity, or fewer than 5 decimal places of distinct geometry extent are rejected. Consecutive vertices closer than $10^{-7}$ degrees ($\approx 1.1\text{ cm}$) are collapsed prior to topology validation. | `ERR_INSUFFICIENT_COORDINATE_PRECISION` |
| 10 | **Self-Intersection & Degenerate Spikes** | `ST_IsValid(geom)` must evaluate to `TRUE`. Bow-tie self-intersections, figure-eight loops, cut-lines/spikes (interior angle $< 0.5^\circ$ folding back on itself), and zero-area slivers are rejected with the exact location from `ST_IsValidDetail(geom)`. | `ERR_INVALID_POLYGON_GEOMETRY` |
| 11 | **Geometry Normalization & Winding Order** | All persisted geometries are normalized to RFC 7946 right-hand rule orientation (**exterior rings counter-clockwise CCW, interior holes clockwise CW**) via `ST_ForcePolygonCCW(geom)` before computing canonical hashes or persisting. | — |
| 12 | **Plot-in-Farm Containment & GPS Tolerance** | Rural smartphone GPS receivers exhibit $\pm 3\text{ m}$ to $10\text{ m}$ jitter, and walked plot edges often trace along the parent farm's perimeter bund.<br>- Let $F_{\text{buf}} = \text{ST\_Buffer}(\text{farm.geom::geography}, 0.50)\text{::geometry}$ ($0.50\text{ m}$ outward perimeter tolerance) and $A_{\text{outside}} = \text{ST\_Area}(\text{ST\_Difference}(\text{plot.geom}, F_{\text{buf}})\text{::geography}, \text{true})$.<br>- A child `Plot` is accepted as contained within its parent `Farm` iff $A_{\text{outside}} \le \min(5.0\text{ m}^2, 0.005 \times A_{\text{plot}})$. If $A_{\text{outside}}$ exceeds this threshold, it is rejected. | `ERR_PLOT_EXTENDS_OUTSIDE_FARM` |
| 13 | **Minimum & Maximum Parcel / Plot Sizes** | - **Minimum `Plot` Area**: `0.0025 ha` (`25.0 m²`, $\approx 0.25$ guntha) — prevents accidental stationary GPS point clusters.<br>- **Maximum Single `Plot` Area**: `500.0000 ha` (`5,000,000 m²`).<br>- **Minimum `LandParcel` / `Farm` Area**: `0.0050 ha` (`50.0 m²`).<br>- **Maximum `Farm` Area**: `50,000.0000 ha` (further bounded by `tenant_entitlements.max_land_area_hectares`). | `ERR_AREA_OUTSIDE_PERMITTED_BOUNDS` |
| 14 | **Area Discrepancy Formula** | Given farmer-declared area $A_{\text{decl}} > 0$ and spheroidal geodesic area $A_{\text{calc}}$:<br>$$\text{discrepancy\_pct} = \text{ROUND}\left(\frac{|A_{\text{calc}} - A_{\text{decl}}|}{A_{\text{decl}}} \times 100.0, \; 2\right)$$ | — |
| 15 | **Discrepancy Band 1 ($\le 5.00\%$)** | `area_validation_status = 'VALID'`. Accepted immediately without warning or override. | — |
| 16 | **Discrepancy Band 2 ($5.00\% < \text{pct} \le 20.00\%$)** | Requires explicit boolean flag `area_discrepancy_acknowledged = true` in the request payload. If `false` or omitted, rejected with `ERR_AREA_DISCREPANCY_ACK_REQUIRED`. When acknowledged, persisted with `area_validation_status = 'WARNING_FLAGGED'` and audited. | `ERR_AREA_DISCREPANCY_ACK_REQUIRED` |
| 17 | **Discrepancy Band 3 ($> 20.00\%$)** | Rejected by default with `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT`. Can only be persisted as `'OVERRIDDEN_BY_OWNER'` when an authenticated `LAND_OWNER` (not under the 15-minute phone-change cooldown) submits a non-empty `override_reason` ($\ge 15$ chars) and a valid `override_evidence_attachment_id` (e.g., scanned 7/12 survey sketch / measurement receipt). | `ERR_AREA_DISCREPANCY_EXCEEDS_20PCT` |

---

### 2.3 Reassessed Sibling-Plot Intersection & Overlap Rules (Why `ST_Overlaps` Alone Is Insufficient)

In the OGC DE-9IM spatial standard implemented by PostGIS, `ST_Overlaps(A, B)` evaluates to `TRUE` **only** when two geometries of the same dimension intersect AND each has interior points not shared by the other (`T*T***T**`). Consequently, **`ST_Overlaps(A, B)` returns `FALSE`** when:
- Polygon $A$ is **identical** to Polygon $B$ (`ST_Equals(A, B) = TRUE`),
- Polygon $A$ is **completely inside** Polygon $B$ (`ST_Within(A, B) = TRUE` or `ST_CoveredBy(A, B) = TRUE`), or
- Polygon $A$ **completely contains** Polygon $B$ (`ST_Contains(A, B) = TRUE` or `ST_Covers(A, B) = TRUE`).

Relying solely on `NOT ST_Overlaps` would therefore fail to block duplicate plots or fully nested plots!

Instead, Argon enforces a **2D Interior Intersection Area Predicate** across every active sibling plot $P_{\text{sib}}$ in the same `farm_id` ($P_{\text{sib}}.\text{id} \ne P_{\text{new}}.\text{id} \land P_{\text{sib}}.\text{archived\_at IS NULL}$):

Let the 2D polygonal intersection and its geodesic area in square meters be:
$$G_{\text{int}} = \text{ST\_CollectionExtract}\big(\text{ST\_Intersection}(P_{\text{new}}.\text{geom}, P_{\text{sib}}.\text{geom}), \; 3\big)$$
$$A_{\text{int\_m2}} = \begin{cases} 0.0 & \text{if } \text{ST\_IsEmpty}(G_{\text{int}}) \\ \text{ST\_Area}(G_{\text{int}}\text{::geography}, \text{true}) & \text{otherwise} \end{cases}$$
$$A_{\text{min\_m2}} = \min\big(\text{ST\_Area}(P_{\text{new}}.\text{geom::geography}, \text{true}), \; \text{ST\_Area}(P_{\text{sib}}.\text{geom::geography}, \text{true})\big)$$
$$T_{\text{sliver\_m2}} = \min\big(10.0\text{ m}^2, \; 0.01 \times A_{\text{min\_m2}}\big)$$

| Geometric Relationship Scenario | Mathematical Condition | Business Decision & Outcome | Error / Warning Code |
| :--- | :--- | :--- | :--- |
| **1. Disjoint Plots** | `NOT ST_Intersects(P_new, P_sib)` ($A_{\text{int\_m2}} = 0$) | **ALLOWED (`VALID`)** | — |
| **2. Intentional Shared Boundary / Bund Touching** | `ST_Touches(P_new, P_sib) = TRUE` (intersection is purely 0D points or 1D shared bund lines; 2D polygonal intersection $A_{\text{int\_m2}} = 0$) | **ALLOWED (`VALID`)** — Adjacent farm plots naturally share boundary bunds | — |
| **3. Equal / Near-Equal Duplicate Geometries** | `ST_Equals(P_new, P_sib)` OR $\frac{A_{\text{int\_m2}}}{A_{\text{min\_m2}}} \ge 0.95 \land \frac{\max(A_{\text{new}}, A_{\text{sib}})}{A_{\text{min\_m2}}} \le 1.05$ | **REJECTED (HTTP `422`)** — Prevents duplicate plot registration | `ERR_PLOT_DUPLICATE_GEOMETRY` |
| **4. Full or Near-Full Containment (Sub-Plot Nesting)** | `ST_Within(P_new, P_sib)` OR `ST_Contains(P_new, P_sib)` OR `ST_CoveredBy(P_new, P_sib)` OR `ST_Covers(P_new, P_sib)` OR $\frac{A_{\text{int\_m2}}}{A_{\text{min\_m2}}} \ge 0.50$ | **REJECTED (HTTP `422`)** — Plots cannot nest inside another active sibling plot | `ERR_PLOT_CONTAINED_IN_SIBLING` |
| **5. Partial Interior Overlap Exceeding GPS Tolerance** | $T_{\text{sliver\_m2}} < A_{\text{int\_m2}} < 0.50 \times A_{\text{min\_m2}}$ (i.e. intersection $> 10.0\text{ m}^2$ or $> 1.0\%$ of the smaller plot's area) | **REJECTED (HTTP `422`)** — Material spatial collision between sibling plots | `ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE` |
| **6. Minor GPS-Derived Boundary Sliver** | $0.0 < A_{\text{int\_m2}} \le T_{\text{sliver\_m2}}$ ($\le 10.0\text{ m}^2$ and $\le 1.0\%$ of smaller plot area) | **ALLOWED WITH AUTOMATIC BOUNDARY SNAP OR WARNING** — When `auto_clip_gps_sliver = true` (default), $P_{\text{new}}$ is clipped via `ST_Difference(P_new.geom, P_sib.geom)` so persisted sibling interiors have $A_{\text{int\_m2}} = 0.0\text{ m}^2$ and share an exact 1D boundary (`WARNING_GPS_SLIVER_AUTO_CLIPPED`). | `WARNING_GPS_SLIVER_AUTO_CLIPPED` |
| **7. Intercropping on the Same Physical Plot** | Two crops grown simultaneously on the same land (e.g., Sugarcane + Onion or Tur + Soybean) | **Modeled via Multiple Concurrent `CropCycle` Rows on ONE `Plot`** — Never create overlapping `Plot` polygons for intercropping. Concurrent active `CropCycle` records reference the same `plot_id` with $\sum \text{allocated\_area\_pct} \le 100.00\%$. | `ERR_PLOT_AREA_OVERALLOCATED` (if $\sum > 100\%$) |

---

## 3. Core Entity-Relationship Diagram (15 Phase 0 Entities + 4 Reserved Phase 2+ Hooks)

```mermaid
erDiagram
    TENANT ||--|| TENANT_ENTITLEMENT : "governed by"
    TENANT ||--o{ USER_ACCOUNT : "contains"
    TENANT ||--o{ LAND_PARCEL : "tracks"
    TENANT ||--o{ FARM : "operates"
    TENANT ||--o{ AUDIT_EVENT : "logs"
    TENANT ||--o{ AUDIT_CHECKPOINT : "seals"

    USER_ACCOUNT ||--o{ AUTH_SESSION_FAMILY : "authenticates via"
    USER_ACCOUNT ||--o{ LAND_RELATIONSHIP : "holds tenure in"
    USER_ACCOUNT ||--o{ FARM_MANAGEMENT_ASSIGNMENT : "assigned to"

    LAND_PARCEL ||--o{ LAND_RELATIONSHIP : "has tenure shares"
    FARM ||--o{ LAND_PARCEL : "groups"
    FARM ||--o{ FARM_MANAGEMENT_ASSIGNMENT : "delegates authority"
    FARM ||--o{ PLOT : "subdivided into"

    PLOT ||--o{ CROP_CYCLE : "cultivates"
    CROP_CYCLE ||--o{ ACTIVITY_RECORD : "records operations"
    CROP_CYCLE ||--o{ HARVEST_RECORD : "yields"
    ACTIVITY_RECORD ||--o{ EVIDENCE_ATTACHMENT : "substantiated by"
    HARVEST_RECORD }o--o{ PRODUCE_LOT : "aggregated into"

    USER_ACCOUNT ||--o{ VOICE_DRAFT : "speaks"
    VOICE_DRAFT ||--o| ACTIVITY_RECORD : "confirms into"
    USER_ACCOUNT ||--o{ SYNC_QUEUE_RECORD : "syncs offline"
```

---

## 4. Complete Data Dictionary (All 15 Core Phase 0 Entities — Reconciled v1.1.0)

Every tenant-scoped entity includes standard audit and optimistic concurrency columns (`created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `version INTEGER NOT NULL DEFAULT 1`, `archived_at TIMESTAMPTZ NULL`) and a composite unique key `UNIQUE (tenant_id, id)` so all child foreign keys bind `(tenant_id, parent_id) REFERENCES parent(tenant_id, id) ON DELETE RESTRICT`.

### 4.1 `tenants` & `tenant_entitlements` (Entities 1 & 2)
- **`tenants`**: `id` (`UUIDv7 PK`), `tenant_code` (`VARCHAR(12) UNIQUE`), `deployment_tier` (`'SAAS_SHARED' | 'STANDALONE_DEDICATED'`), `display_name` (`VARCHAR(160)`), `primary_locale` (`'en' | 'hi' | 'mr'`), `status` (`'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'`).
- **`tenant_entitlements`**: `id` (`UUIDv7 PK`), `tenant_id` (`UUID UNIQUE FK -> tenants(id)`), `plan_code`, `max_farms`, `max_plots`, `max_land_area_hectares` (`NUMERIC(12,4)`), `max_active_users`, `max_sensors`, `max_cctv_streams`, `storage_quota_gb`, `voice_input_enabled`, `organic_cert_enabled`.

### 4.2 `user_accounts` (Entity 3 — Reconciled with Workstream E Privacy & Erasure Constraint)
| Column | Type | Nullable | Constraints / Defaults | PII Class & Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`), `UNIQUE (tenant_id, id)` | Internal user ID (anonymous UUIDv7 node after erasure) |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Owning tenant (RLS protected) |
| `public_display_id` | `VARCHAR(64)` | `NOT NULL` | `UNIQUE` (`<TENANT>-UNK-UNK-<NNNNNN>`) | Immutable public user ID |
| `account_lifecycle_status` | `VARCHAR(24)` | `NOT NULL` | `DEFAULT 'ACTIVE' CHECK IN ('ACTIVE','SUSPENDED','REDACTED_ERASED')` | Governs active vs. DPDP-erased state |
| `phone_e164` | `VARCHAR(16)` | **`NULL`** | `CHECK ((account_lifecycle_status = 'REDACTED_ERASED' AND phone_e164 IS NULL) OR (account_lifecycle_status <> 'REDACTED_ERASED' AND phone_e164 ~ '^\+91[6-9][0-9]{9}$'))` | **PII-Sensitive**: E.164 mobile number; set to **`NULL`** on DPDP erasure (never set to invalid dummy E.164 strings!) |
| `display_name` | `VARCHAR(160)` | `NOT NULL` | Set to `'REDACTED_DATA_PRINCIPAL'` on DPDP erasure | **PII-Sensitive**: User full name |
| `phone_changed_at` | `TIMESTAMPTZ` | `NULL` | Used for **15-minute cooldown** (`BR-P0-04`) | Timestamp of last mobile number update |
| `failed_otp_attempts` | `INTEGER` | `NOT NULL` | `DEFAULT 0` | Consecutive failed OTP count |
| `otp_locked_until` | `TIMESTAMPTZ` | `NULL` | Used for **30-minute lockout** (`BR-P0-03`) | Lockout expiry after 5 failed OTPs |
| `pin_auth_enabled` | `BOOLEAN` | `NOT NULL` | `DEFAULT FALSE CHECK (pin_auth_enabled = FALSE)` | **Hard Disabled in Phase 0** |
| `biometric_auth_enabled` | `BOOLEAN` | `NOT NULL` | `DEFAULT FALSE CHECK (biometric_auth_enabled = FALSE)` | **Hard Disabled in Phase 0** |
| `primary_role` | `VARCHAR(32)` | `NOT NULL` | `CHECK IN ('LAND_OWNER','FARM_MANAGER','WORKER','VIEWER','PLATFORM_ADMIN')` | Primary RBAC role |
| `aadhaar_last4_masked` | `VARCHAR(16)` | `NULL` | `CHECK (aadhaar_last4_masked IS NULL OR aadhaar_last4_masked ~ '^XXXX-XXXX-[0-9]{4}$')` | **PII-Restricted**: Masked last-4 only; `NULL` on erasure |
| `pan_encrypted` | `BYTEA` | `NULL` | `AES-256-GCM` ciphertext with per-user DEK; `NULL` on erasure | **PII-Restricted**: Masked in DTOs as `AB*****34F` |
| `bank_account_encrypted` | `BYTEA` | `NULL` | `AES-256-GCM` ciphertext with per-user DEK; `NULL` on erasure | **PII-Restricted**: Masked in DTOs as `********1234` |
| `pii_encryption_key_id` | `UUID` | `NULL` | Destroyed on DPDP erasure (`crypto-shredding`) | Key reference for envelope encryption |
| `dpdp_consent_version` | `VARCHAR(24)` | `NOT NULL` | e.g., `'DPDP-2026-V1'` | Accepted privacy notice version |
| `dpdp_consented_at` | `TIMESTAMPTZ` | `NOT NULL` | Timestamp of explicit consent | Consent timestamp |
| `erased_at` | `TIMESTAMPTZ` | `NULL` | Populated upon DPDP right-to-erasure execution | Erasure execution timestamp |

### 4.3 `auth_session_families` & `otp_challenges` (Entity 4 & Auth Challenge Sub-Table)
- **`auth_session_families`**: `id` (`UUIDv7 PK`), `tenant_id`, `user_id`, `token_family_id` (`UUID`), `token_hash_sha256` (`CHAR(64) UNIQUE`), `is_consumed` (`BOOLEAN`), `family_revoked_at` (`TIMESTAMPTZ NULL`), `expires_at` (`TIMESTAMPTZ`).
- **`otp_challenges`** (Workstream F addition): `id` (`UUIDv7 PK` — returned as `otp_challenge_id`), `phone_hash_hmac` (`CHAR(64)`), `otp_code_hmac` (`CHAR(64)` — plaintext OTP never stored!), `request_ip_subnet` (`VARCHAR(64)`), `device_install_id` (`VARCHAR(64)`), `attempt_count` (`INTEGER DEFAULT 0`), `expires_at` (`TIMESTAMPTZ` — 5m TTL), `consumed_at` (`TIMESTAMPTZ NULL`), `invalidated_at` (`TIMESTAMPTZ NULL` — set when a newer OTP is requested).

### 4.4 `land_parcels` & `land_relationships` (Entities 5 & 6 — Reconciled with Workstream L Semantics)
- **`land_parcels`**: `id` (`UUIDv7 PK`), `tenant_id`, `farm_id` (`UUID NULL`), `public_display_id`, `display_alias`, `state_code`, `district_name`, `taluka_name`, `village_name`, `survey_gat_number`, `declared_area_hectares`, `computed_area_hectares` (WGS84 spheroidal geodesic hectares), `boundary_geojson` (`JSONB` MultiPolygon), `geom` (`geometry(MultiPolygon, 4326)`), `registry_verification_level` (`'USER_DECLARED_ONLY' | 'DOCUMENTARY_EVIDENCE_ATTACHED' | 'HEURISTIC_NAME_SURVEY_MATCH' | 'GOVT_SOURCE_RECORD_MATCHED'` — **never** labeled `'LEGALLY_VERIFIED_OWNERSHIP'`), `tenure_completeness_status` (`'INCOMPLETE_PARTIAL_SHARES' | 'PROVISIONAL_PENDING_DOCS' | 'OPERATIONAL_COMPLETE_VERIFIED' | 'DISPUTED_FROZEN'`).
- **`land_relationships`**: `id` (`UUIDv7 PK`), `tenant_id`, `land_parcel_id`, `holder_user_id` (`UUID NULL`), `holder_display_name`, `relationship_type` (`'OWNER' | 'CO_OWNER' | 'LEASEHOLDER' | 'SHARE_CROPPER_BATAI' | 'FAMILY_OPERATOR'`), `ownership_share_pct` (`NUMERIC(5,2)`), `verification_status` (`'PENDING_DOCS' | 'EVIDENCE_REVIEWED' | 'DISPUTED'`), `evidence_attachment_id` (`UUID NULL`), `valid_from` (`DATE`), `valid_to` (`DATE NULL`).

### 4.5 `farms`, `farm_management_assignments` & `plots` (Entities 7, 8 & 9)
- **`farms`**: `id` (`UUIDv7 PK`), `tenant_id`, `farm_code`, `public_display_id`, `display_alias`, `boundary_geojson` (`JSONB` MultiPolygon), `geom` (`geometry(MultiPolygon, 4326)`), `declared_area_hectares`, `computed_area_hectares` (WGS84 spheroidal geodesic hectares), `status` (`'ACTIVE' | 'ARCHIVED'`).
- **`farm_management_assignments`**: `id` (`UUIDv7 PK`), `tenant_id`, `farm_id`, `assigned_user_id`, `assignment_role` (`'FARM_MANAGER' | 'WORKER' | 'VIEWER'`), `valid_from` (`DATE NOT NULL`), `valid_to` (`DATE NULL`), `revoked_at` (`TIMESTAMPTZ NULL`), `status` (`'ACTIVE' | 'REVOKED' | 'EXPIRED'`).
- **`plots`**: `id` (`UUIDv7 PK`), `tenant_id`, `farm_id`, `land_parcel_id` (`UUID NULL`), `plot_code`, `public_display_id`, `display_alias`, `soil_type`, `irrigation_source`, `boundary_geojson` (`JSONB` single contiguous Polygon, optional interior holes), `geom` (`geometry(Polygon, 4326)`), `declared_area_hectares` (`CHECK >= 0.0025 AND <= 500.0000`), `computed_area_hectares` (net WGS84 spheroidal geodesic area after subtracting interior holes), `area_discrepancy_pct` (`NUMERIC(6,2)`), `area_discrepancy_acknowledged` (`BOOLEAN DEFAULT FALSE`), `area_validation_status` (`'VALID' | 'WARNING_FLAGGED' | 'OVERRIDDEN_BY_OWNER'`), `override_approved_by_user_id` (`UUID NULL`), `override_reason` (`TEXT NULL`), `override_evidence_attachment_id` (`UUID NULL`).

### 4.6 `crop_cycles`, `activity_records`, `evidence_attachments`, `harvest_records`, `produce_lots` & `voice_drafts` (Entities 10–15)
- Unchanged structural lineage from `v1.0.0`, with composite foreign keys `(tenant_id, parent_id)` enforced on every relationship and `activity_records` storing `input_compliance_advisory_status` (`'ADVISORY_PERMITTED' | 'ADVISORY_RESTRICTED' | 'ADVISORY_PROHIBITED' | 'NOT_EVALUATED'`) and `evaluated_standard_version_id` (e.g., `'NPOP_INDIA_ED8_2024'`, per Workstream L).
