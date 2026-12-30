/**
 * Browser-safe geospatial types and agricultural land area unit conversion helpers.
 * Shared cleanly between the React frontend and NestJS backend without pulling
 * server-only dependencies (`@nestjs/common`) into browser bundles.
 */

export type CoordinateTuple = readonly [number, number]; // [lon, lat]

export interface GeoJsonPolygon {
  readonly type: 'Polygon';
  readonly coordinates: ReadonlyArray<ReadonlyArray<CoordinateTuple>>;
}

export interface GeoJsonMultiPolygon {
  readonly type: 'MultiPolygon';
  readonly coordinates: ReadonlyArray<
    ReadonlyArray<ReadonlyArray<CoordinateTuple>>
  >;
}

export type SupportedGeoJsonBoundary = GeoJsonPolygon | GeoJsonMultiPolygon;

export interface BoundingBox {
  readonly minLon: number;
  readonly minLat: number;
  readonly maxLon: number;
  readonly maxLat: number;
}

export type AreaValidationStatus =
  | 'VALID'
  | 'WARNING_FLAGGED'
  | 'OVERRIDDEN_BY_OWNER';

export type SupportedAreaUnit = 'HECTARE' | 'ACRE' | 'SQ_METER' | 'GUNTHA';

export const AREA_UNIT_TO_HECTARES_FACTOR: Readonly<
  Record<SupportedAreaUnit, number>
> = {
  HECTARE: 1.0,
  ACRE: 0.40468564224,
  SQ_METER: 0.0001,
  GUNTHA: 0.010117141056, // 1/40th of an acre (1,089 sq ft = 101.17141056 sq m)
};

export function convertAreaToHectares(
  value: number,
  unit: SupportedAreaUnit = 'HECTARE'
): number {
  const factor = AREA_UNIT_TO_HECTARES_FACTOR[unit] ?? 1.0;
  return Number((value * factor).toFixed(4));
}

export function convertHectaresToUnit(
  hectares: number,
  unit: SupportedAreaUnit = 'HECTARE'
): number {
  const factor = AREA_UNIT_TO_HECTARES_FACTOR[unit] ?? 1.0;
  if (factor <= 0) return hectares;
  const precision = unit === 'SQ_METER' ? 2 : 4;
  return Number((hectares / factor).toFixed(precision));
}
