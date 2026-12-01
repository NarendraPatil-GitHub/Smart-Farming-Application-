-- ============================================================================
-- WU-P0-33: CROP CYCLE & FARM ACTIVITY MANAGEMENT PERSISTENCE & RLS
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16)
-- ============================================================================

-- 1. CROP CYCLES (Plot-associated seasonal or perennial cultivation cycles)
CREATE TABLE IF NOT EXISTS public.crop_cycles (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  crop_name VARCHAR(120) NOT NULL,
  crop_category VARCHAR(48) NOT NULL DEFAULT 'VEGETABLES_HORTICULTURE'
    CHECK (crop_category IN (
      'CEREALS_MILLETS',
      'PULSES_OILSEEDS',
      'FRUITS_ORCHARD',
      'VEGETABLES_HORTICULTURE',
      'CASH_CROPS_SPICES',
      'FODDER_OTHER'
    )),
  variety_seed_name VARCHAR(120) NULL,
  season VARCHAR(32) NOT NULL
    CHECK (season IN ('KHARIF', 'RABI', 'ZAID', 'ANNUAL', 'PERENNIAL', 'OTHER')),
  lifecycle_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (lifecycle_status IN ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  sowing_date DATE NOT NULL,
  expected_harvest_date DATE NULL,
  actual_harvest_date DATE NULL,
  notes TEXT NULL,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_crop_cycles_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_crop_cycles_tenant_code UNIQUE (tenant_id, crop_cycle_code),
  CONSTRAINT fk_crop_cycles_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_crop_cycles_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_crop_cycles_plot FOREIGN KEY (tenant_id, plot_id)
    REFERENCES public.plots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_crop_cycles_creator FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_crop_cycle_expected_harvest_after_sowing CHECK (
    expected_harvest_date IS NULL OR expected_harvest_date >= sowing_date
  ),
  CONSTRAINT chk_crop_cycle_actual_harvest_after_sowing CHECK (
    actual_harvest_date IS NULL OR actual_harvest_date >= sowing_date
  )
);

-- 2. FARM ACTIVITIES (13 Farming Activity Categories with Idempotent Offline Sync Support)
CREATE TABLE IF NOT EXISTS public.farm_activities (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_id UUID NOT NULL,
  client_activity_id VARCHAR(96) NOT NULL,
  activity_type VARCHAR(48) NOT NULL
    CHECK (activity_type IN (
      'SOWING_PLANTING',
      'IRRIGATION',
      'FERTILIZER_APPLICATION',
      'ORGANIC_MANURE_APPLICATION',
      'PEST_CONTROL',
      'DISEASE_MANAGEMENT',
      'WEED_CONTROL',
      'SOIL_PREPARATION',
      'PRUNING',
      'LABOUR_ACTIVITY',
      'CROP_INSPECTION',
      'HARVEST',
      'OTHER'
    )),
  activity_at TIMESTAMPTZ NOT NULL,
  activity_date DATE NOT NULL,
  description_notes TEXT NULL,
  quantity NUMERIC(12, 3) NULL CHECK (quantity IS NULL OR quantity >= 0),
  unit VARCHAR(32) NULL,
  product_material_name VARCHAR(160) NULL,
  application_dosage VARCHAR(120) NULL,
  application_method VARCHAR(64) NULL,
  irrigation_method VARCHAR(48) NULL
    CHECK (irrigation_method IS NULL OR irrigation_method IN ('DRIP', 'SPRINKLER', 'FLOOD', 'RAINFED', 'OTHER')),
  pest_or_disease_name VARCHAR(160) NULL,
  material_subtype VARCHAR(64) NULL,
  labour_count INTEGER NULL CHECK (labour_count IS NULL OR labour_count >= 0),
  duration_hours NUMERIC(8, 2) NULL CHECK (duration_hours IS NULL OR duration_hours >= 0),
  cost_inr NUMERIC(12, 2) NULL CHECK (cost_inr IS NULL OR cost_inr >= 0),
  sync_status VARCHAR(24) NOT NULL DEFAULT 'SYNCHRONIZED'
    CHECK (sync_status IN ('SYNCHRONIZED', 'PENDING_SYNC')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_farm_activities_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_farm_activities_client_idempotency UNIQUE (tenant_id, client_activity_id),
  CONSTRAINT fk_farm_activities_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farm_activities_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farm_activities_plot FOREIGN KEY (tenant_id, plot_id)
    REFERENCES public.plots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farm_activities_crop_cycle FOREIGN KEY (tenant_id, crop_cycle_id)
    REFERENCES public.crop_cycles(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farm_activities_creator FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 3. FARM ACTIVITY PHOTOS (Tenant-scoped Object Storage Metadata separated from Binary Content)
CREATE TABLE IF NOT EXISTS public.farm_activity_photos (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_activity_id UUID NOT NULL,
  storage_object_key VARCHAR(255) NOT NULL,
  scoped_object_key VARCHAR(320) NOT NULL,
  file_name VARCHAR(160) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256_checksum CHAR(64) NOT NULL,
  caption VARCHAR(255) NULL,
  uploaded_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_farm_activity_photos_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_farm_activity_photos_activity FOREIGN KEY (tenant_id, farm_activity_id)
    REFERENCES public.farm_activities(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_farm_activity_photos_uploader FOREIGN KEY (tenant_id, uploaded_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- ============================================================================
-- INDEXES FOR TIMELINE & PLOT/CROP QUERIES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_crop_cycles_tenant_plot_status
  ON public.crop_cycles(tenant_id, plot_id, lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_crop_cycles_tenant_farm_status
  ON public.crop_cycles(tenant_id, farm_id, lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_farm_activities_tenant_cycle_date
  ON public.farm_activities(tenant_id, crop_cycle_id, activity_date DESC, activity_at DESC);
CREATE INDEX IF NOT EXISTS idx_farm_activities_tenant_plot_date
  ON public.farm_activities(tenant_id, plot_id, activity_date DESC, activity_at DESC);
CREATE INDEX IF NOT EXISTS idx_farm_activities_tenant_type_date
  ON public.farm_activities(tenant_id, activity_type, activity_date DESC);
CREATE INDEX IF NOT EXISTS idx_farm_activity_photos_tenant_activity
  ON public.farm_activity_photos(tenant_id, farm_activity_id);

-- ============================================================================
-- ENABLE & FORCE ROW-LEVEL SECURITY (ADR-0002 / SEC-RLS-001..009)
-- ============================================================================
ALTER TABLE public.crop_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crop_cycles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_crop_cycles_isolation ON public.crop_cycles;
CREATE POLICY rls_crop_cycles_isolation ON public.crop_cycles
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.farm_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_activities FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_farm_activities_isolation ON public.farm_activities;
CREATE POLICY rls_farm_activities_isolation ON public.farm_activities
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.farm_activity_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_activity_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_farm_activity_photos_isolation ON public.farm_activity_photos;
CREATE POLICY rls_farm_activity_photos_isolation ON public.farm_activity_photos
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- ============================================================================
-- GRANT LEAST-PRIVILEGE DML PERMISSIONS TO argon_app_user
-- ============================================================================
GRANT SELECT, INSERT, UPDATE ON
  public.crop_cycles,
  public.farm_activities,
  public.farm_activity_photos
TO argon_app_user;
