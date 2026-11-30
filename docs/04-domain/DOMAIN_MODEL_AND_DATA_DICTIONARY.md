# Domain Model, Entity Data Dictionary, Spatial Rules & State Machines

- **Document ID**: `DOC-DOM-001`
- **Title**: Argon (`KrishiSetu`) Complete Domain Model, 15-Entity Data Dictionary, Spatial Validation Rules, State Machines & Retention Policy
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 2 — Requirements & Domain Architect
- **Reviewer Agent**: Agent 6 — Spatial, Voice & Offline Sync Architect
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-08`, `WU-P0-10`, `WU-P0-12`, `WU-P0-13`, `WU-P0-19`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-ID-001`..`003`, `REQ-P0-DOM-001`..`004`, `REQ-P0-TRC-001`..`003`, `REQ-P0-EXT-002`
- **Related ADRs**: `ADR-0002`, `ADR-0003`, `ADR-0004`, `ADR-0007`, `ADR-0008`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Domain Baseline)`

---

## 1. Ubiquitous Language & Agricultural Domain Glossary

| Term | Domain Definition |
| :--- | :--- |
| **Tenant (`Tenant`)** | Top-level isolation boundary representing an individual farmer account (`SAAS_SHARED`) or a dedicated agricultural enterprise (`STANDALONE_DEDICATED`). |
| **Land Parcel (`LandParcel`)** | A legally surveyed parcel of agricultural land identified by State, District, Taluka/Tehsil, Village, and Survey / Gat / Khasra Number (e.g., Maharashtra 7/12 Utara record). |
| **Land Relationship (`LandRelationship`)** | The legal or operational tenure linking a user/party to a `LandParcel` (`OWNER`, `CO_OWNER`, `LEASEHOLDER`, `SHARE_CROPPER_BATAI`, `FAMILY_OPERATOR`) with an explicit `ownership_share_pct`. |
| **Farm (`Farm`)** | An operational management unit grouping one or more contiguous or associated `LandParcel` records under unified farm governance. |
| **Farm Management Assignment (`FarmManagementAssignment`)** | A time-bounded delegation (`valid_from` to `valid_to`) granting a `FARM_MANAGER` or `WORKER` operational authority on a specific `Farm`. |
| **Plot (`Plot`)** | A physically demarcated, cultivable sub-division inside a `Farm` with a closed WGS84 polygon boundary and geodesic area in hectares. |
| **Crop Cycle (`CropCycle`)** | A seasonal cultivation run (e.g., `KHARIF`, `RABI`, `ZAID`, `PERENNIAL`, `ORCHARD`) of a specific crop and variety on a `Plot`. |
| **Activity Record (`ActivityRecord`)** | A timestamped farming operation performed during a `CropCycle` (land prep, sowing, irrigation, organic/chemical input application, weeding, scouting) backed by photo/video/audio evidence. |
| **Harvest Record (`HarvestRecord`)** | A recorded harvest event from a `CropCycle` capturing gross/net yield weight, moisture/grade, and harvest date. |
| **Produce Lot (`ProduceLot`)** | A traceable commercial batch of harvested produce aggregated from one or more `HarvestRecord` entries of the same crop variety, carrying an immutable lot code for B2B sale or organic audit. |
| **Voice Draft (`VoiceDraft`)** | An ephemeral, unconfirmed record created by the voice transcription and entity extraction pipeline that cannot affect domain tables until explicitly confirmed by the user. |

---

## 2. Core Entity-Relationship Diagram (15 Phase 0 Entities + 4 Reserved Phase 2+ Hooks)

```mermaid
erDiagram
    TENANT ||--|| TENANT_ENTITLEMENT : "governed by"
    TENANT ||--o{ USER_ACCOUNT : "contains"
    TENANT ||--o{ LAND_PARCEL : "owns"
    TENANT ||--o{ FARM : "operates"
    TENANT ||--o{ AUDIT_EVENT : "logs"
    TENANT ||--o{ AUDIT_CHECKPOINT : "seals"

    USER_ACCOUNT ||--o{ AUTH_SESSION_FAMILY : "authenticates via"
    USER_ACCOUNT ||--o{ LAND_RELATIONSHIP : "holds tenure in"
    USER_ACCOUNT ||--o{ FARM_MANAGEMENT_ASSIGNMENT : "assigned to"

    LAND_PARCEL ||--o{ LAND_RELATIONSHIP : "has ownership shares"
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

## 3. Complete Data Dictionary (All 15 Core Phase 0 Entities)

Every tenant-scoped entity below includes standard audit metadata (`created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `version INTEGER NOT NULL DEFAULT 1`, `archived_at TIMESTAMPTZ NULL`).

### 3.1 `tenants` (Entity 1)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Immutable internal tenant identifier |
| `tenant_code` | `VARCHAR(12)` | `NOT NULL` | `UNIQUE`, `^[A-Z0-9]{3,12}$` | Short prefix used in `public_display_id` (e.g., `KRS`) |
| `deployment_tier` | `VARCHAR(24)` | `NOT NULL` | `CHECK IN ('SAAS_SHARED', 'STANDALONE_DEDICATED')` | Commercial tier classification |
| `display_name` | `VARCHAR(160)` | `NOT NULL` | UTF-8 | Legal or farmer account display name |
| `primary_locale` | `VARCHAR(5)` | `NOT NULL` | `DEFAULT 'mr'`, `CHECK IN ('en', 'hi', 'mr')` | Default tenant language |
| `status` | `VARCHAR(24)` | `NOT NULL` | `DEFAULT 'ACTIVE'` (`ACTIVE`, `SUSPENDED`, `ARCHIVED`) | Tenant lifecycle state |

### 3.2 `tenant_entitlements` (Entity 2)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Entitlement record ID |
| `tenant_id` | `UUID` | `NOT NULL` | `UNIQUE FK -> tenants(id) ON DELETE RESTRICT` | Target tenant (RLS protected) |
| `plan_code` | `VARCHAR(32)` | `NOT NULL` | `'SAAS_STARTER' | 'SAAS_PRO' | 'STANDALONE_ENTERPRISE'` | Commercial plan identifier |
| `max_farms` | `INTEGER` | `NOT NULL` | `DEFAULT 2` (`-1` = unlimited) | Max active farms |
| `max_plots` | `INTEGER` | `NOT NULL` | `DEFAULT 10` (`-1` = unlimited) | Max active plots |
| `max_land_area_hectares` | `NUMERIC(12,4)` | `NOT NULL` | `DEFAULT 10.0000` | Max total registered land area |
| `max_active_users` | `INTEGER` | `NOT NULL` | `DEFAULT 3` | Max active users in tenant |
| `max_sensors` | `INTEGER` | `NOT NULL` | `DEFAULT 0` | Max IoT sensor devices |
| `max_cctv_streams` | `INTEGER` | `NOT NULL` | `DEFAULT 0` | Max CCTV streams |
| `storage_quota_gb` | `INTEGER` | `NOT NULL` | `DEFAULT 5` | Max evidence object storage in GB |
| `voice_input_enabled` | `BOOLEAN` | `NOT NULL` | `DEFAULT TRUE` | Feature gate for voice drafts |
| `organic_cert_enabled` | `BOOLEAN` | `NOT NULL` | `DEFAULT FALSE` | Feature gate for organic dossier |

### 3.3 `user_accounts` (Entity 3 — Includes Masked KYC & Cooldown Timestamps)
| Column | Type | Nullable | Constraints / Defaults | PII Class & Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Internal user ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Owning tenant (RLS protected) |
| `public_display_id` | `VARCHAR(64)` | `NOT NULL` | `UNIQUE` (`<TENANT>-UNK-UNK-<NNNNNN>`) | Immutable public user ID |
| `phone_e164` | `VARCHAR(16)` | `NOT NULL` | `^\+91[6-9][0-9]{9}$` | **PII-Sensitive**: E.164 Indian mobile number |
| `phone_changed_at` | `TIMESTAMPTZ` | `NULL` | Used for **15-minute cooldown** (`BR-P0-04`) | Timestamp of last mobile number update |
| `failed_otp_attempts` | `INTEGER` | `NOT NULL` | `DEFAULT 0` | Consecutive failed OTP count |
| `otp_locked_until` | `TIMESTAMPTZ` | `NULL` | Used for **30-minute lockout** (`BR-P0-03`) | Lockout expiry after 5 failed OTPs |
| `pin_auth_enabled` | `BOOLEAN` | `NOT NULL` | `DEFAULT FALSE CHECK (pin_auth_enabled = FALSE)` | **Hard Disabled in Phase 0** |
| `biometric_auth_enabled` | `BOOLEAN` | `NOT NULL` | `DEFAULT FALSE CHECK (biometric_auth_enabled = FALSE)` | **Hard Disabled in Phase 0** |
| `primary_role` | `VARCHAR(32)` | `NOT NULL` | `CHECK IN ('LAND_OWNER','FARM_MANAGER','WORKER','VIEWER','PLATFORM_ADMIN')` | Primary RBAC role |
| `aadhaar_last4_masked` | `VARCHAR(16)` | `NULL` | Format `XXXX-XXXX-1234` (raw Aadhaar prohibited) | **PII-Restricted**: Masked last-4 only |
| `pan_encrypted` | `BYTEA` | `NULL` | `AES-256-GCM` ciphertext; API returns `AB*****34F` | **PII-Restricted**: Encrypted PAN |
| `bank_account_encrypted` | `BYTEA` | `NULL` | `AES-256-GCM` ciphertext; API returns `********1234` | **PII-Restricted**: Encrypted bank account |
| `dpdp_consent_version` | `VARCHAR(24)` | `NOT NULL` | e.g., `'DPDP-2026-V1'` | Accepted privacy notice version |
| `dpdp_consented_at` | `TIMESTAMPTZ` | `NOT NULL` | Timestamp of explicit consent | Mandatory under DPDP Act 2023 |

### 3.4 `auth_session_families` (Entity 4 — Refresh Token Rotation & Reuse Detection)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Refresh token record ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `user_id` | `UUID` | `NOT NULL` | `FK -> user_accounts(id) ON DELETE RESTRICT` | Authenticated user |
| `token_family_id` | `UUID` | `NOT NULL` | Indexed family identifier | Groups rotated refresh tokens |
| `token_hash_sha256` | `CHAR(64)` | `NOT NULL` | `UNIQUE` | SHA-256 hash of refresh token |
| `is_consumed` | `BOOLEAN` | `NOT NULL` | `DEFAULT FALSE` | Marked `TRUE` on rotation; replay triggers family revocation |
| `family_revoked_at` | `TIMESTAMPTZ` | `NULL` | Set immediately if token reuse is detected | Revocation timestamp |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW() + INTERVAL '30 days'` | Token expiration |

### 3.5 `land_parcels` (Entity 5)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Internal parcel ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `farm_id` | `UUID` | `NULL` | `FK -> farms(id) ON DELETE RESTRICT` | Associated farm (optional at initial parcel registration) |
| `public_display_id` | `VARCHAR(64)` | `NOT NULL` | `UNIQUE` (`<TENANT>-<FARM|UNK>-UNK-<NNNNNN>`) | Immutable public display ID |
| `display_alias` | `VARCHAR(120)` | `NOT NULL` | UTF-8 (`en`/`hi`/`mr`) | Mutable farmer-friendly parcel name |
| `state_code` | `VARCHAR(10)` | `NOT NULL` | e.g., `'MH'` (Maharashtra) | Indian state code |
| `district_name` | `VARCHAR(80)` | `NOT NULL` | UTF-8 | District name |
| `taluka_name` | `VARCHAR(80)` | `NOT NULL` | UTF-8 | Taluka / Tehsil name |
| `village_name` | `VARCHAR(80)` | `NOT NULL` | UTF-8 | Revenue village name |
| `survey_gat_number` | `VARCHAR(64)` | `NOT NULL` | e.g., `'Gat No. 142/2A'` | Official Survey / Gat / Khasra identifier |
| `declared_area_hectares` | `NUMERIC(12,4)` | `NOT NULL` | `CHECK (declared_area_hectares > 0)` | Area stated on 7/12 or revenue record |
| `computed_area_hectares` | `NUMERIC(12,4)` | `NULL` | Computed geodesic polygon area | Geodesic/UTM area |
| `boundary_geojson` | `JSONB` | `NULL` | WGS84 GeoJSON Polygon + PostGIS `geom geometry(Polygon,4326)` | Spatial boundary |
| `ownership_completeness_status` | `VARCHAR(36)` | `NOT NULL` | `'INCOMPLETE_PARTIAL_SHARES' | 'PROVISIONAL_PENDING_DOCS' | 'COMPLETE_VERIFIED' | 'DISPUTED_FROZEN'` | Computed by ownership state machine |

### 3.6 `land_relationships` (Entity 6)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Relationship record ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `land_parcel_id` | `UUID` | `NOT NULL` | `FK -> land_parcels(id) ON DELETE RESTRICT` | Target land parcel |
| `holder_user_id` | `UUID` | `NULL` | `FK -> user_accounts(id) ON DELETE RESTRICT` | Linked user account (if registered) |
| `holder_display_name` | `VARCHAR(160)` | `NOT NULL` | UTF-8 | Co-owner or lessor legal name |
| `relationship_type` | `VARCHAR(32)` | `NOT NULL` | `CHECK IN ('OWNER','CO_OWNER','LEASEHOLDER','SHARE_CROPPER_BATAI','FAMILY_OPERATOR')` | Legal/tenure classification |
| `ownership_share_pct` | `NUMERIC(5,2)` | `NOT NULL` | `CHECK (ownership_share_pct >= 0 AND ownership_share_pct <= 100.00)` | Percentage share (`SUM <= 100.00%`) |
| `verification_status` | `VARCHAR(24)` | `NOT NULL` | `'PENDING_DOCS' | 'VERIFIED' | 'DISPUTED'` | Document verification status |
| `valid_from` | `DATE` | `NOT NULL` | Tenure start date | Required for leases/batai |
| `valid_to` | `DATE` | `NULL` | `CHECK (valid_to IS NULL OR valid_to >= valid_from)` | Tenure end date |

### 3.7 `farms` (Entity 7)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Internal farm ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `farm_code` | `VARCHAR(12)` | `NOT NULL` | e.g., `'FRM01'` | Short code for display IDs |
| `public_display_id` | `VARCHAR(64)` | `NOT NULL` | `UNIQUE` (`<TENANT>-<FARM_CODE>-UNK-<NNNNNN>`) | Immutable public display ID |
| `display_alias` | `VARCHAR(120)` | `NOT NULL` | UTF-8 (`en`/`hi`/`mr`) | Mutable farmer-friendly farm name |
| `boundary_geojson` | `JSONB` | `NOT NULL` | WGS84 Polygon + PostGIS `geom geometry(Polygon,4326)` | Outer farm boundary polygon |
| `declared_area_hectares` | `NUMERIC(12,4)` | `NOT NULL` | `CHECK (declared_area_hectares > 0)` | Declared farm area in hectares |
| `computed_area_hectares` | `NUMERIC(12,4)` | `NOT NULL` | Geodesic area of `boundary_geojson` | Computed area in hectares |
| `status` | `VARCHAR(24)` | `NOT NULL` | `DEFAULT 'ACTIVE'` (`ACTIVE`, `ARCHIVED`) | Farm lifecycle state |

### 3.8 `farm_management_assignments` (Entity 8 — Temporal Authority)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Assignment ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `farm_id` | `UUID` | `NOT NULL` | `FK -> farms(id) ON DELETE RESTRICT` | Scoped farm |
| `assigned_user_id` | `UUID` | `NOT NULL` | `FK -> user_accounts(id) ON DELETE RESTRICT` | Delegated manager or worker |
| `assignment_role` | `VARCHAR(24)` | `NOT NULL` | `CHECK IN ('FARM_MANAGER', 'WORKER', 'VIEWER')` | Scoped role on this farm |
| `valid_from` | `DATE` | `NOT NULL` | Effective start date (inclusive) | Authority start date |
| `valid_to` | `DATE` | `NULL` | `CHECK (valid_to IS NULL OR valid_to >= valid_from)` | Effective end date (inclusive; `NULL` = indefinite) |
| `status` | `VARCHAR(24)` | `NOT NULL` | `CHECK IN ('ACTIVE', 'REVOKED', 'EXPIRED')` | Assignment lifecycle status |

### 3.9 `plots` (Entity 9)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Internal plot ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `farm_id` | `UUID` | `NOT NULL` | `FK -> farms(id) ON DELETE RESTRICT` | Parent farm |
| `land_parcel_id` | `UUID` | `NULL` | `FK -> land_parcels(id) ON DELETE RESTRICT` | Underlying survey parcel |
| `plot_code` | `VARCHAR(12)` | `NOT NULL` | e.g., `'PLT01'` | Short code for display IDs |
| `public_display_id` | `VARCHAR(64)` | `NOT NULL` | `UNIQUE` (`<TENANT>-<FARM>-<PLOT>-<NNNNNN>`) | Immutable public display ID |
| `display_alias` | `VARCHAR(120)` | `NOT NULL` | UTF-8 (`en`/`hi`/`mr`) | Mutable farmer nickname |
| `soil_type` | `VARCHAR(40)` | `NULL` | e.g., `'BLACK_COTTON'`, `'RED_LOAM'`, `'ALLUVIAL'` | Soil classification |
| `irrigation_source` | `VARCHAR(40)` | `NULL` | `'RAIN_FED'`, `'DRIP'`, `'WELL'`, `'CANAL'` | Primary water source |
| `boundary_geojson` | `JSONB` | `NOT NULL` | WGS84 Polygon + PostGIS `geom geometry(Polygon,4326)` | Must lie within `farm.boundary` & not overlap sibling plots |
| `declared_area_hectares` | `NUMERIC(12,4)` | `NOT NULL` | `CHECK (declared_area_hectares > 0)` | Farmer-declared plot area |
| `computed_area_hectares` | `NUMERIC(12,4)` | `NOT NULL` | Geodesic area | Computed area |
| `area_discrepancy_pct` | `NUMERIC(6,2)` | `NOT NULL` | `|computed - declared| / declared * 100` | Percentage discrepancy |
| `area_validation_status` | `VARCHAR(32)` | `NOT NULL` | `'VALID' | 'WARNING_FLAGGED' | 'OVERRIDDEN_BY_OWNER'` | Spatial validation result |

### 3.10 `crop_cycles` (Entity 10)
| Column | Type | Nullable | Constraints / Defaults | Description |
| :--- | :--- | :---: | :--- | :--- |
| `id` | `UUID` | `NOT NULL` | `PRIMARY KEY` (`UUIDv7`) | Internal crop cycle ID |
| `tenant_id` | `UUID` | `NOT NULL` | `FK -> tenants(id) ON DELETE RESTRICT` | Tenant scope (RLS protected) |
| `farm_id` | `UUID` | `NOT NULL` | `FK -> farms(id) ON DELETE RESTRICT` | Parent farm |
| `plot_id` | `UUID` | `NOT NULL` | `FK -> plots(id) ON DELETE RESTRICT` | Target plot |
| `public_display_id` | `VARCHAR(64)` | `NOT NULL` | `UNIQUE` (`<TENANT>-<FARM>-<PLOT>-<NNNNNN>`) | Immutable public display ID |
| `season` | `VARCHAR(24)` | `NOT NULL` | `CHECK IN ('KHARIF','RABI','ZAID','PERENNIAL','ANNUAL')` | Indian agricultural season |
| `crop_name` | `VARCHAR(80)` | `NOT NULL` | e.g., `'Soybean'`, `'Turmeric'`, `'Pomegranate'` | Primary crop species |
| `variety_name` | `VARCHAR(80)` | `NOT NULL` | e.g., `'JS-335'`, `'Phule भगवा'` | Seed/cultivar variety |
| `allocated_area_pct` | `NUMERIC(5,2)` | `NOT NULL` | `DEFAULT 100.00 CHECK (allocated_area_pct > 0 AND allocated_area_pct <= 100.00)` | Share of plot area (supports intercropping while blocking $>100\%$ sum) |
| `start_date` | `DATE` | `NOT NULL` | Sowing / cycle start date | Checked against manager `FarmManagementAssignment` |
| `expected_harvest_date` | `DATE` | `NULL` | `CHECK (expected_harvest_date IS NULL OR expected_harvest_date >= start_date)` | Target harvest date |
| `status` | `VARCHAR(24)` | `NOT NULL` | `'PLANNED' | 'ACTIVE' | 'HARVESTING' | 'COMPLETED' | 'TERMINATED'` | Crop cycle state machine |

### 3.11 `activity_records` & `evidence_attachments` (Entities 11 & 12)
- **`activity_records`**: `id` (`UUIDv7`), `tenant_id`, `crop_cycle_id` (`FK -> crop_cycles`), `plot_id` (`FK -> plots`), `public_display_id`, `activity_type` (`'LAND_PREP'`, `'SOWING'`, `'IRRIGATION'`, `'FERTILIZER_ORGANIC'`, `'FERTILIZER_CHEMICAL'`, `'PEST_CONTROL'`, `'WEEDING'`, `'INSPECTION'`), `input_product_name`, `quantity` (`NUMERIC(12,3)`), `unit` (`'KG'`, `'LITER'`, `'GRAM'`, `'HOURS'`), `is_organic_compliant` (`BOOLEAN`), `occurred_at` (`TIMESTAMPTZ`), `recorded_by_user_id` (`FK -> user_accounts`), `entry_mode` (`'MANUAL_TYPED' | 'VOICE_CONFIRMED'`), `source_voice_draft_id` (`UUID NULL FK -> voice_drafts`).
- **`evidence_attachments`**: `id` (`UUIDv7`), `tenant_id`, `activity_record_id` (`UUID NULL FK`), `harvest_record_id` (`UUID NULL FK`), `media_type` (`'PHOTO' | 'VIDEO' | 'AUDIO' | 'DOCUMENT'`), `storage_object_key` (`VARCHAR(512)`), `content_sha256` (`CHAR(64) NOT NULL`), `file_size_bytes` (`BIGINT`), `captured_at` (`TIMESTAMPTZ`), `gps_lat` (`NUMERIC(9,6)`), `gps_lng` (`NUMERIC(9,6)`).

### 3.12 `harvest_records` & `produce_lots` (Entities 13 & 14)
- **`harvest_records`**: `id` (`UUIDv7`), `tenant_id`, `crop_cycle_id` (`FK -> crop_cycles ON DELETE RESTRICT`), `plot_id` (`FK -> plots`), `public_display_id`, `harvest_date` (`DATE NOT NULL`), `gross_weight_kg` (`NUMERIC(12,3) CHECK (> 0)`), `net_weight_kg` (`NUMERIC(12,3) CHECK (> 0 AND <= gross_weight_kg)`), `quality_grade` (`'A' | 'B' | 'C' | 'UNGRADED'`), `moisture_pct` (`NUMERIC(5,2) NULL`), `recorded_by_user_id` (`FK -> user_accounts`), `source_voice_draft_id` (`UUID NULL`).
- **`produce_lots`** (plus join table `produce_lot_harvest_links`): `id` (`UUIDv7`), `tenant_id`, `farm_id` (`FK -> farms`), `public_display_id` (immutable traceable lot number printed on crates/sacks), `crop_name`, `variety_name`, `total_net_weight_kg` (`NUMERIC(12,3)`), `available_weight_kg` (`NUMERIC(12,3)`), `organic_status` (`'CONVENTIONAL' | 'IN_CONVERSION' | 'CERTIFIED_ORGANIC'`), `traceability_hash_sha256` (`CHAR(64)` sealing upstream harvest & activity IDs), `status` (`'CREATED' | 'QUALITY_VERIFIED' | 'LISTED_B2B' | 'SOLD' | 'RECALLED'`).

### 3.13 `voice_drafts`, `sync_queue_records`, `audit_events` & `audit_checkpoints` (Entity 15 + Foundation Infrastructure Tables)
- **`voice_drafts`**: `id` (`UUIDv7`), `tenant_id`, `created_by_user_id`, `locale` (`'en' | 'hi' | 'mr'`), `audio_attachment_id`, `raw_transcript` (`TEXT`), `target_entity_type` (`'ACTIVITY_RECORD' | 'HARVEST_RECORD'`), `extracted_payload` (`JSONB` with per-field `{value, confidence, requiresManualResolution}`), `overall_confidence` (`NUMERIC(4,3)`), `has_unresolved_low_confidence` (`BOOLEAN`), `user_confirmed_payload` (`JSONB NULL`), `status` (`'DRAFT_PENDING_CONFIRMATION' | 'LOW_CONFIDENCE_BLOCKED' | 'CONFIRMED_COMMITTED' | 'DISCARDED_BY_USER' | 'EXPIRED_TTL'`), `confirmed_at` (`TIMESTAMPTZ NULL`), `committed_entity_id` (`UUID NULL`), `expires_at` (`TIMESTAMPTZ NOT NULL`).

---

## 4. Reserved Phase 2+ Roadmap Extension Schemas (`REQ-P0-EXT-002`)

In compliance with Master Specification Section 20, Phase 0 reserves four tenant-scoped, RLS-protected extension tables with foreign key hooks into the core Phase 0 entities (with zero premature Phase 2+ business logic):
1. **`ext_farm_plans`** (Section 20.1 — Farm Planning): `id` (`UUIDv7`), `tenant_id`, `farm_id` (`FK -> farms`), `target_season`, `plan_year`, `extension_payload` (`JSONB`).
2. **`ext_financial_ledger_entries`** (Section 20.2 — Farm Financial Management): `id` (`UUIDv7`), `tenant_id`, `farm_id` (`FK -> farms`), `crop_cycle_id` (`UUID NULL FK -> crop_cycles`), `entry_category`, `extension_payload` (`JSONB`).
3. **`ext_water_schedules`** (Section 20.3 — Water Management): `id` (`UUIDv7`), `tenant_id`, `plot_id` (`FK -> plots`), `crop_cycle_id` (`UUID NULL FK -> crop_cycles`), `extension_payload` (`JSONB`).
4. **`ext_crop_health_assessments`** (Section 20.4 — Crop Health): `id` (`UUIDv7`), `tenant_id`, `crop_cycle_id` (`FK -> crop_cycles`), `evidence_attachment_id` (`UUID NULL FK -> evidence_attachments`), `extension_payload` (`JSONB`).

---

## 5. Data Lifecycle, Archival & Retention Rules

1. **No Hard Delete on Operational or Financial Lineage**: `land_parcels`, `farms`, `plots`, `crop_cycles`, `activity_records`, `harvest_records`, `produce_lots`, and `audit_events` cannot be hard-deleted (`ON DELETE RESTRICT`).
2. **Active Child Protection (`BR-P0-15`)**: A `Farm` cannot be archived while any child `Plot` is active; a `Plot` cannot be archived while any child `CropCycle` is in `'PLANNED'`, `'ACTIVE'`, or `'HARVESTING'` status (`ERR_ACTIVE_CHILD_REFERENCES`).
3. **Statutory Retention Windows**:
   - Organic certification and produce lot traceability records (`activity_records`, `harvest_records`, `produce_lots`, `evidence_attachments`): Minimum **5 years** online/instant-retrieval retention (satisfying NPOP 3-year conversion + 2-year post-harvest audit window).
   - Cryptographic audit logs (`audit_events`, `audit_checkpoints`): Minimum **7 years** immutable retention.
   - Unconfirmed `voice_drafts`: Expired after **72 hours** (`EXPIRED_TTL`) and purged after **30 days** if unconfirmed; confirmed voice drafts and their source audio are retained alongside the committed `ActivityRecord`.
