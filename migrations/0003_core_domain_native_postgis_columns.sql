-- ============================================================================
-- MIGRATION: 0003_core_domain_native_postgis_columns.sql
-- Work Unit: WU-P0-31 (Level B / Level D Native PostGIS Spatial Augmentation)
-- @requires_postgis: true
-- Purpose:
--   1. When running on Native PostgreSQL 16 + PostGIS 3.4 (`postgres_native`),
--      enable the `postgis` extension and add native `geom` columns
--      (`geometry(MultiPolygon, 4326)` on `farms` and `land_parcels`;
--      `geometry(Polygon, 4326)` on `plots`).
--   2. Create GiST spatial indexes on `farms`, `land_parcels`, and `plots`.
--   3. Automatically skipped in Level A PGLite WASM (`pglite_wasm`) by
--      `MigrationRunnerService` (`SKIPPED_REQUIRES_NATIVE_POSTGIS`).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE public.farms
  ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326) NULL;

ALTER TABLE public.land_parcels
  ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326) NULL;

ALTER TABLE public.plots
  ADD COLUMN IF NOT EXISTS geom geometry(Polygon, 4326) NULL;

CREATE INDEX IF NOT EXISTS idx_farms_geom_gist
  ON public.farms USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_land_parcels_geom_gist
  ON public.land_parcels USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_plots_geom_gist
  ON public.plots USING GIST (geom);
