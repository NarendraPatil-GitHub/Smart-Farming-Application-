-- ============================================================================
-- MIGRATION: 0002_core_domain_persistence_and_rls.sql
-- Work Unit: WU-P0-31 (Core Domain & Persistence + Farmer-First Product Standard)
-- @requires_postgis: false
-- Purpose:
--   1. Create core domain tables for KrishiSetu Phase 0:
--      - `tenants` & `tenant_entitlements`
--      - `user_accounts` & `tenant_memberships`
--      - `farms` & `farm_management_assignments`
--      - `land_parcels` & `land_relationships`
--      - `plots`
--      - `domain_audit_events`
--   2. Enforce composite `(tenant_id, id)` unique keys and composite foreign keys
--      (`SEC-RLS-009`) so child records can never reference a parent across tenants.
--   3. Enable and FORCE Row-Level Security (`ENABLE ROW LEVEL SECURITY` +
--      `FORCE ROW LEVEL SECURITY`) on every tenant-scoped table using
--      `public.app_current_tenant_id()`.
--   4. Support dual-mode spatial persistence: validated RFC 7946 GeoJSON in
--      `boundary_geojson JSONB` + bounding-box columns for Level A/C PGLite WASM,
--      ready for Level B/D PostGIS geometry augmentation in migration 0003.
-- ============================================================================

-- 1. TENANTS
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY,
  tenant_code VARCHAR(24) NOT NULL UNIQUE,
  deployment_tier VARCHAR(32) NOT NULL DEFAULT 'SAAS_SHARED'
    CHECK (deployment_tier IN ('SAAS_SHARED', 'STANDALONE_DEDICATED')),
  display_name VARCHAR(160) NOT NULL,
  primary_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (primary_locale IN ('en', 'hi', 'mr')),
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 2. TENANT ENTITLEMENTS
CREATE TABLE IF NOT EXISTS public.tenant_entitlements (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE RESTRICT,
  plan_code VARCHAR(32) NOT NULL DEFAULT 'FREE_FARMER_STARTER',
  max_farms INTEGER NOT NULL DEFAULT 10 CHECK (max_farms > 0),
  max_plots INTEGER NOT NULL DEFAULT 100 CHECK (max_plots > 0),
  max_land_area_hectares NUMERIC(12, 4) NOT NULL DEFAULT 500.0000 CHECK (max_land_area_hectares > 0),
  max_active_users INTEGER NOT NULL DEFAULT 25 CHECK (max_active_users > 0),
  voice_input_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  organic_cert_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  standalone_estate_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 3. USER ACCOUNTS
CREATE TABLE IF NOT EXISTS public.user_accounts (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  account_lifecycle_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (account_lifecycle_status IN ('ACTIVE', 'SUSPENDED', 'REDACTED_ERASED')),
  phone_e164 VARCHAR(16) NULL,
  display_name VARCHAR(160) NOT NULL,
  preferred_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (preferred_locale IN ('en', 'hi', 'mr')),
  primary_role VARCHAR(32) NOT NULL
    CHECK (primary_role IN ('LAND_OWNER', 'FARM_OPERATOR', 'FARM_MANAGER', 'WORKER', 'VIEWER', 'PLATFORM_ADMIN')),
  pin_auth_enabled BOOLEAN NOT NULL DEFAULT FALSE CHECK (pin_auth_enabled = FALSE),
  biometric_auth_enabled BOOLEAN NOT NULL DEFAULT FALSE CHECK (biometric_auth_enabled = FALSE),
  dpdp_consent_version VARCHAR(24) NOT NULL DEFAULT 'DPDP-2026-V1',
  dpdp_consented_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ NULL,
  CONSTRAINT uq_user_accounts_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT chk_user_phone_dpdp_erasure CHECK (
    (account_lifecycle_status = 'REDACTED_ERASED' AND phone_e164 IS NULL)
    OR (account_lifecycle_status <> 'REDACTED_ERASED' AND phone_e164 ~ '^\+91[6-9][0-9]{9}$')
  )
);

-- 4. TENANT MEMBERSHIPS (Explicit Role & Permission Relationships within a Tenant)
CREATE TABLE IF NOT EXISTS public.tenant_memberships (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  membership_role VARCHAR(32) NOT NULL
    CHECK (membership_role IN ('LAND_OWNER', 'FARM_OPERATOR', 'FARM_MANAGER', 'WORKER', 'VIEWER')),
  can_manage_farms BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage_parcels BOOLEAN NOT NULL DEFAULT FALSE,
  can_manage_plots BOOLEAN NOT NULL DEFAULT FALSE,
  can_View_financials BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'REVOKED', 'SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_tenant_memberships_tenant_user UNIQUE (tenant_id, user_id),
  CONSTRAINT fk_tenant_memberships_user FOREIGN KEY (tenant_id, user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 5. FARMS (Operational Management Units; ownership vs. operational control separated)
CREATE TABLE IF NOT EXISTS public.farms (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  display_alias VARCHAR(160) NOT NULL,
  primary_owner_user_id UUID NULL,
  primary_operator_user_id UUID NOT NULL,
  state_code VARCHAR(8) NOT NULL,
  district_name VARCHAR(120) NOT NULL,
  taluka_name VARCHAR(120) NOT NULL,
  village_name VARCHAR(120) NOT NULL,
  center_latitude NUMERIC(10, 7) NULL,
  center_longitude NUMERIC(10, 7) NULL,
  boundary_geojson JSONB NULL,
  declared_area_hectares NUMERIC(12, 4) NOT NULL CHECK (declared_area_hectares >= 0.0050 AND declared_area_hectares <= 50000.0000),
  computed_area_hectares NUMERIC(12, 4) NULL,
  farm_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (farm_status IN ('SETUP_IN_PROGRESS', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ NULL,
  CONSTRAINT uq_farms_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_farms_tenant_code UNIQUE (tenant_id, farm_code),
  CONSTRAINT fk_farms_owner_user FOREIGN KEY (tenant_id, primary_owner_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farms_operator_user FOREIGN KEY (tenant_id, primary_operator_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 6. FARM MANAGEMENT ASSIGNMENTS (Separates Land Ownership from Operational/Financial Access)
CREATE TABLE IF NOT EXISTS public.farm_management_assignments (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  assigned_user_id UUID NOT NULL,
  assignment_role VARCHAR(32) NOT NULL
    CHECK (assignment_role IN ('FARM_OPERATOR', 'FARM_MANAGER', 'WORKER', 'VIEWER')),
  can_access_operational_data BOOLEAN NOT NULL DEFAULT TRUE,
  can_access_financial_data BOOLEAN NOT NULL DEFAULT FALSE,
  can_modify_parcels_and_plots BOOLEAN NOT NULL DEFAULT FALSE,
  valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to DATE NULL,
  revoked_at TIMESTAMPTZ NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'REVOKED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_farm_assignments_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_farm_assignments_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farm_assignments_user FOREIGN KEY (tenant_id, assigned_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 7. LAND PARCELS (Lifecycle: DRAFT -> PROVISIONAL -> VERIFIED -> DISPUTED -> ARCHIVED)
CREATE TABLE IF NOT EXISTS public.land_parcels (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  parcel_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  display_alias VARCHAR(160) NOT NULL,
  state_code VARCHAR(8) NOT NULL,
  district_name VARCHAR(120) NOT NULL,
  taluka_name VARCHAR(120) NOT NULL,
  village_name VARCHAR(120) NOT NULL,
  survey_gat_number VARCHAR(64) NOT NULL,
  lifecycle_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (lifecycle_status IN ('DRAFT', 'PROVISIONAL', 'VERIFIED', 'DISPUTED', 'ARCHIVED')),
  registry_verification_level VARCHAR(48) NOT NULL DEFAULT 'USER_DECLARED_ONLY'
    CHECK (registry_verification_level IN (
      'USER_DECLARED_ONLY',
      'DOCUMENTARY_EVIDENCE_ATTACHED',
      'HEURISTIC_NAME_SURVEY_MATCH',
      'GOVT_SOURCE_RECORD_MATCHED'
    )),
  operational_control_user_id UUID NOT NULL,
  declared_area_hectares NUMERIC(12, 4) NOT NULL CHECK (declared_area_hectares >= 0.0050 AND declared_area_hectares <= 50000.0000),
  computed_area_hectares NUMERIC(12, 4) NOT NULL CHECK (computed_area_hectares >= 0.0050 AND computed_area_hectares <= 50000.0000),
  area_discrepancy_pct NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  area_discrepancy_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  area_validation_status VARCHAR(32) NOT NULL DEFAULT 'VALID'
    CHECK (area_validation_status IN ('VALID', 'WARNING_FLAGGED', 'OVERRIDDEN_BY_OWNER')),
  boundary_geojson JSONB NOT NULL,
  bbox_min_lon NUMERIC(10, 7) NOT NULL,
  bbox_min_lat NUMERIC(10, 7) NOT NULL,
  bbox_max_lon NUMERIC(10, 7) NOT NULL,
  bbox_max_lat NUMERIC(10, 7) NOT NULL,
  marketplace_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  certification_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  standalone_estate_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  dispute_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ NULL,
  CONSTRAINT uq_land_parcels_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_land_parcels_tenant_code UNIQUE (tenant_id, parcel_code),
  CONSTRAINT fk_land_parcels_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_land_parcels_operator FOREIGN KEY (tenant_id, operational_control_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_parcel_eligibility_requires_verified CHECK (
    (lifecycle_status = 'VERIFIED')
    OR (marketplace_eligible = FALSE AND certification_eligible = FALSE AND standalone_estate_eligible = FALSE)
  )
);

-- 8. LAND RELATIONSHIPS (Landowner Tenure vs. Operational Access Separation)
CREATE TABLE IF NOT EXISTS public.land_relationships (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  land_parcel_id UUID NOT NULL,
  holder_user_id UUID NULL,
  holder_display_name VARCHAR(160) NOT NULL,
  relationship_type VARCHAR(32) NOT NULL
    CHECK (relationship_type IN ('OWNER', 'CO_OWNER', 'LEASEHOLDER', 'SHARE_CROPPER_BATAI', 'FAMILY_OPERATOR')),
  ownership_share_pct NUMERIC(5, 2) NOT NULL CHECK (ownership_share_pct >= 0.00 AND ownership_share_pct <= 100.00),
  grants_operational_access BOOLEAN NOT NULL DEFAULT FALSE,
  grants_financial_access BOOLEAN NOT NULL DEFAULT FALSE,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING_DOCS'
    CHECK (verification_status IN ('PENDING_DOCS', 'EVIDENCE_REVIEWED', 'DISPUTED')),
  valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_to DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_land_relationships_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_land_relationships_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_land_relationships_user FOREIGN KEY (tenant_id, holder_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 9. PLOTS (Contiguous Cultivable Subdivisions inside a Farm and Land Parcel)
CREATE TABLE IF NOT EXISTS public.plots (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  display_alias VARCHAR(160) NOT NULL,
  plot_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (plot_status IN ('DRAFT', 'ACTIVE', 'FALLOW', 'ARCHIVED')),
  soil_type VARCHAR(64) NOT NULL DEFAULT 'BLACK_COTTON_REGUR',
  irrigation_source VARCHAR(64) NOT NULL DEFAULT 'DRIP_IRRIGATION',
  slope_category VARCHAR(32) NOT NULL DEFAULT 'FLAT_0_TO_2_PCT',
  declared_area_hectares NUMERIC(12, 4) NOT NULL CHECK (declared_area_hectares >= 0.0025 AND declared_area_hectares <= 500.0000),
  computed_area_hectares NUMERIC(12, 4) NOT NULL CHECK (computed_area_hectares >= 0.0025 AND computed_area_hectares <= 500.0000),
  area_discrepancy_pct NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  area_discrepancy_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  area_validation_status VARCHAR(32) NOT NULL DEFAULT 'VALID'
    CHECK (area_validation_status IN ('VALID', 'WARNING_FLAGGED', 'OVERRIDDEN_BY_OWNER')),
  boundary_geojson JSONB NOT NULL,
  bbox_min_lon NUMERIC(10, 7) NOT NULL,
  bbox_min_lat NUMERIC(10, 7) NOT NULL,
  bbox_max_lon NUMERIC(10, 7) NOT NULL,
  bbox_max_lat NUMERIC(10, 7) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TIMESTAMPTZ NULL,
  CONSTRAINT uq_plots_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_plots_tenant_code UNIQUE (tenant_id, plot_code),
  CONSTRAINT fk_plots_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_plots_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT
);

-- 10. DOMAIN AUDIT EVENTS (Tamper-Evident Operational Audit Trail)
CREATE TABLE IF NOT EXISTS public.domain_audit_events (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  actor_user_id UUID NOT NULL,
  entity_type VARCHAR(48) NOT NULL,
  entity_id UUID NOT NULL,
  action_type VARCHAR(64) NOT NULL,
  summary_text VARCHAR(255) NOT NULL,
  payload_json JSONB NOT NULL,
  event_sha256 CHAR(64) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- ============================================================================
-- INDEXES FOR TENANT-SCOPED LOOKUPS
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_user_accounts_tenant ON public.user_accounts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant_user ON public.tenant_memberships(tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_farms_tenant_status ON public.farms(tenant_id, farm_status);
CREATE INDEX IF NOT EXISTS idx_farm_assignments_tenant_farm ON public.farm_management_assignments(tenant_id, farm_id, assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_land_parcels_tenant_farm ON public.land_parcels(tenant_id, farm_id, lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_land_relationships_tenant_parcel ON public.land_relationships(tenant_id, land_parcel_id);
CREATE INDEX IF NOT EXISTS idx_plots_tenant_farm_parcel ON public.plots(tenant_id, farm_id, land_parcel_id);
CREATE INDEX IF NOT EXISTS idx_domain_audit_events_tenant_entity ON public.domain_audit_events(tenant_id, entity_type, entity_id);

-- ============================================================================
-- ENABLE & FORCE ROW-LEVEL SECURITY (ADR-0002 / SEC-RLS-001..009)
-- ============================================================================
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenants_isolation ON public.tenants;
CREATE POLICY rls_tenants_isolation ON public.tenants
  USING (id = public.app_current_tenant_id())
  WITH CHECK (id = public.app_current_tenant_id());

ALTER TABLE public.tenant_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_entitlements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_entitlements_isolation ON public.tenant_entitlements;
CREATE POLICY rls_tenant_entitlements_isolation ON public.tenant_entitlements
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.user_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_accounts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_user_accounts_isolation ON public.user_accounts;
CREATE POLICY rls_user_accounts_isolation ON public.user_accounts
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_tenant_memberships_isolation ON public.tenant_memberships;
CREATE POLICY rls_tenant_memberships_isolation ON public.tenant_memberships
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.farms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farms FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_farms_isolation ON public.farms;
CREATE POLICY rls_farms_isolation ON public.farms
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.farm_management_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_management_assignments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_farm_assignments_isolation ON public.farm_management_assignments;
CREATE POLICY rls_farm_assignments_isolation ON public.farm_management_assignments
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.land_parcels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.land_parcels FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_land_parcels_isolation ON public.land_parcels;
CREATE POLICY rls_land_parcels_isolation ON public.land_parcels
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.land_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.land_relationships FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_land_relationships_isolation ON public.land_relationships;
CREATE POLICY rls_land_relationships_isolation ON public.land_relationships
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.plots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plots FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_plots_isolation ON public.plots;
CREATE POLICY rls_plots_isolation ON public.plots
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.domain_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.domain_audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_domain_audit_events_isolation ON public.domain_audit_events;
CREATE POLICY rls_domain_audit_events_isolation ON public.domain_audit_events
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- ============================================================================
-- GRANT LEAST-PRIVILEGE DML PERMISSIONS TO argon_app_user
-- ============================================================================
GRANT SELECT, INSERT, UPDATE ON
  public.tenants,
  public.tenant_entitlements,
  public.user_accounts,
  public.tenant_memberships,
  public.farms,
  public.farm_management_assignments,
  public.land_parcels,
  public.land_relationships,
  public.plots
TO argon_app_user;

-- Append-only audit events: SELECT and INSERT only (no UPDATE or DELETE)
GRANT SELECT, INSERT ON public.domain_audit_events TO argon_app_user;
