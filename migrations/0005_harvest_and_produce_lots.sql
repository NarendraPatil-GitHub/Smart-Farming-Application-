-- ============================================================================
-- WU-P0-34: HARVEST & PRODUCE LOT MANAGEMENT PERSISTENCE & RLS
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16)
-- ============================================================================

-- 1. HARVEST RECORDS (Multiple harvest events per crop cycle with quantity reconciliation)
CREATE TABLE IF NOT EXISTS public.harvest_records (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_id UUID NOT NULL,
  harvest_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_harvest_id VARCHAR(96) NOT NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_seed_name VARCHAR(120) NULL,
  harvest_date DATE NOT NULL,
  harvest_type VARCHAR(32) NOT NULL DEFAULT 'MAIN_HARVEST'
    CHECK (harvest_type IN ('MAIN_HARVEST', 'PARTIAL_HARVEST', 'SUBSEQUENT_HARVEST')),
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  allocated_base_milli BIGINT NOT NULL DEFAULT 0
    CHECK (allocated_base_milli >= 0 AND allocated_base_milli <= normalized_base_milli),
  estimated_quality_grade VARCHAR(24) NOT NULL DEFAULT 'NOT_GRADED'
    CHECK (estimated_quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED')),
  quality_declaration_type VARCHAR(32) NOT NULL DEFAULT 'FARMER_SELF_DECLARED'
    CHECK (quality_declaration_type IN ('FARMER_SELF_DECLARED', 'VERIFIED_CERTIFIED')),
  harvesting_method VARCHAR(48) NULL
    CHECK (harvesting_method IS NULL OR harvesting_method IN ('MANUAL_HAND', 'MECHANIZED_HARVESTER', 'COMBINED', 'OTHER')),
  labour_count INTEGER NULL CHECK (labour_count IS NULL OR labour_count >= 0),
  harvest_cost_inr NUMERIC(12, 2) NULL CHECK (harvest_cost_inr IS NULL OR harvest_cost_inr >= 0),
  harvest_notes TEXT NOT NULL,
  additional_notes TEXT NULL,
  linked_farm_activity_id UUID NULL,
  sync_status VARCHAR(24) NOT NULL DEFAULT 'SYNCHRONIZED'
    CHECK (sync_status IN ('SYNCHRONIZED', 'PENDING_SYNC')),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_harvest_records_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_harvest_records_tenant_code UNIQUE (tenant_id, harvest_code),
  CONSTRAINT uq_harvest_records_client_idempotency UNIQUE (tenant_id, client_harvest_id),
  CONSTRAINT fk_harvest_records_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_harvest_records_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_harvest_records_plot FOREIGN KEY (tenant_id, plot_id)
    REFERENCES public.plots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_harvest_records_crop_cycle FOREIGN KEY (tenant_id, crop_cycle_id)
    REFERENCES public.crop_cycles(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_harvest_records_creator FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 2. HARVEST RECORD PHOTOS (Tenant-scoped Object Storage Metadata)
CREATE TABLE IF NOT EXISTS public.harvest_record_photos (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  harvest_id UUID NOT NULL,
  storage_object_key VARCHAR(255) NOT NULL,
  scoped_object_key VARCHAR(320) NOT NULL,
  file_name VARCHAR(160) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256_checksum CHAR(64) NOT NULL,
  caption VARCHAR(255) NULL,
  uploaded_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_harvest_record_photos_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_harvest_record_photos_harvest FOREIGN KEY (tenant_id, harvest_id)
    REFERENCES public.harvest_records(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_harvest_record_photos_uploader FOREIGN KEY (tenant_id, uploaded_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 3. PRODUCE LOTS (Subdivided or full harvest produce lots with quality, storage, and lifecycle)
CREATE TABLE IF NOT EXISTS public.produce_lots (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL,
  land_parcel_id UUID NOT NULL,
  plot_id UUID NOT NULL,
  crop_cycle_id UUID NOT NULL,
  harvest_id UUID NOT NULL,
  lot_code VARCHAR(32) NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_lot_id VARCHAR(96) NOT NULL,
  crop_name VARCHAR(120) NOT NULL,
  variety_seed_name VARCHAR(120) NULL,
  harvest_date DATE NOT NULL,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(32) NOT NULL
    CHECK (unit IN ('KG', 'GRAM', 'QUINTAL', 'METRIC_TONNE', 'PIECE_UNIT', 'CRATE', 'OTHER')),
  unit_dimension VARCHAR(24) NOT NULL
    CHECK (unit_dimension IN ('WEIGHT_MASS', 'COUNT_CONTAINER')),
  normalized_base_milli BIGINT NOT NULL CHECK (normalized_base_milli > 0),
  separation_basis VARCHAR(32) NOT NULL DEFAULT 'QUALITY'
    CHECK (separation_basis IN ('QUALITY', 'SIZE', 'STORAGE', 'PACKAGING', 'INTENDED_DESTINATION', 'GENERAL')),
  quality_grade VARCHAR(24) NOT NULL DEFAULT 'NOT_GRADED'
    CHECK (quality_grade IN ('GRADE_A', 'GRADE_B', 'GRADE_C', 'OTHER', 'NOT_GRADED')),
  quality_declaration_type VARCHAR(32) NOT NULL DEFAULT 'FARMER_SELF_DECLARED'
    CHECK (quality_declaration_type IN ('FARMER_SELF_DECLARED', 'VERIFIED_CERTIFIED')),
  quality_notes TEXT NULL,
  visual_quality_observations VARCHAR(255) NULL,
  crop_specific_quality_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  lot_status VARCHAR(24) NOT NULL DEFAULT 'HARVESTED'
    CHECK (lot_status IN ('HARVESTED', 'STORED', 'RESERVED', 'SOLD', 'DISPATCHED', 'CLOSED')),
  storage_type VARCHAR(32) NULL
    CHECK (storage_type IS NULL OR storage_type IN ('FARM_STORAGE', 'WAREHOUSE', 'COLD_STORAGE', 'OTHER')),
  storage_location_name VARCHAR(160) NULL,
  storage_date DATE NULL,
  packaging_type VARCHAR(64) NULL,
  bag_or_crate_count INTEGER NULL CHECK (bag_or_crate_count IS NULL OR bag_or_crate_count >= 0),
  storage_notes TEXT NULL,
  intended_destination VARCHAR(160) NULL,
  farmer_notes TEXT NULL,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_produce_lots_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_produce_lots_tenant_code UNIQUE (tenant_id, lot_code),
  CONSTRAINT uq_produce_lots_client_idempotency UNIQUE (tenant_id, client_lot_id),
  CONSTRAINT fk_produce_lots_farm FOREIGN KEY (tenant_id, farm_id)
    REFERENCES public.farms(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_produce_lots_parcel FOREIGN KEY (tenant_id, land_parcel_id)
    REFERENCES public.land_parcels(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_produce_lots_plot FOREIGN KEY (tenant_id, plot_id)
    REFERENCES public.plots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_produce_lots_crop_cycle FOREIGN KEY (tenant_id, crop_cycle_id)
    REFERENCES public.crop_cycles(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_produce_lots_harvest FOREIGN KEY (tenant_id, harvest_id)
    REFERENCES public.harvest_records(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_produce_lots_creator FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- 4. PRODUCE LOT PHOTOS (Tenant-scoped Object Storage Metadata)
CREATE TABLE IF NOT EXISTS public.produce_lot_photos (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  produce_lot_id UUID NOT NULL,
  storage_object_key VARCHAR(255) NOT NULL,
  scoped_object_key VARCHAR(320) NOT NULL,
  file_name VARCHAR(160) NOT NULL,
  mime_type VARCHAR(64) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256_checksum CHAR(64) NOT NULL,
  caption VARCHAR(255) NULL,
  uploaded_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_produce_lot_photos_tenant_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_produce_lot_photos_lot FOREIGN KEY (tenant_id, produce_lot_id)
    REFERENCES public.produce_lots(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_produce_lot_photos_uploader FOREIGN KEY (tenant_id, uploaded_by_user_id)
    REFERENCES public.user_accounts(tenant_id, id) ON DELETE RESTRICT
);

-- ============================================================================
-- INDEXES FOR HARVEST & PRODUCE LOT QUERIES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_harvest_records_tenant_cycle_date
  ON public.harvest_records(tenant_id, crop_cycle_id, harvest_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_harvest_records_tenant_plot_date
  ON public.harvest_records(tenant_id, plot_id, harvest_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_harvest_records_tenant_farm_date
  ON public.harvest_records(tenant_id, farm_id, harvest_date DESC);
CREATE INDEX IF NOT EXISTS idx_harvest_record_photos_tenant_harvest
  ON public.harvest_record_photos(tenant_id, harvest_id);

CREATE INDEX IF NOT EXISTS idx_produce_lots_tenant_harvest
  ON public.produce_lots(tenant_id, harvest_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_produce_lots_tenant_plot_status
  ON public.produce_lots(tenant_id, plot_id, lot_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_produce_lots_tenant_cycle_status
  ON public.produce_lots(tenant_id, crop_cycle_id, lot_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_produce_lot_photos_tenant_lot
  ON public.produce_lot_photos(tenant_id, produce_lot_id);

-- ============================================================================
-- ENABLE & FORCE ROW-LEVEL SECURITY (ADR-0002 / SEC-RLS-001..009)
-- ============================================================================
ALTER TABLE public.harvest_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.harvest_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_harvest_records_isolation ON public.harvest_records;
CREATE POLICY rls_harvest_records_isolation ON public.harvest_records
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.harvest_record_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.harvest_record_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_harvest_record_photos_isolation ON public.harvest_record_photos;
CREATE POLICY rls_harvest_record_photos_isolation ON public.harvest_record_photos
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.produce_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_lots FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_produce_lots_isolation ON public.produce_lots;
CREATE POLICY rls_produce_lots_isolation ON public.produce_lots
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.produce_lot_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produce_lot_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_produce_lot_photos_isolation ON public.produce_lot_photos;
CREATE POLICY rls_produce_lot_photos_isolation ON public.produce_lot_photos
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- ============================================================================
-- GRANT LEAST-PRIVILEGE DML PERMISSIONS TO argon_app_user
-- ============================================================================
GRANT SELECT, INSERT, UPDATE ON
  public.harvest_records,
  public.harvest_record_photos,
  public.produce_lots,
  public.produce_lot_photos
TO argon_app_user;
