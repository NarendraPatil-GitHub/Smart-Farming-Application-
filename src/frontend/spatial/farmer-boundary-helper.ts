import type {
  GeoJsonMultiPolygon,
  GeoJsonPolygon,
} from '../../backend/core-domain/spatial/geospatial-validation.service';
import { INDIAN_LOCATION_PRESETS } from '../i18n/farmer-translations';

export type PlotSubdivisionPreset =
  | 'WEST_HALF'
  | 'EAST_HALF'
  | 'NORTH_QUARTER'
  | 'SOUTH_QUARTER'
  | 'FULL_PARCEL';

const WGS84_SEMI_MAJOR_METERS = 6378137.0;
const WGS84_SEMI_MINOR_METERS = 6356752.314245;
const WGS84_AUTHAILIC_RADIUS_METERS = Math.sqrt(
  (WGS84_SEMI_MAJOR_METERS * WGS84_SEMI_MAJOR_METERS +
    ((WGS84_SEMI_MINOR_METERS * WGS84_SEMI_MINOR_METERS) / 2) *
      Math.log(
        (1 +
          Math.sqrt(
            1 -
              (WGS84_SEMI_MINOR_METERS * WGS84_SEMI_MINOR_METERS) /
                (WGS84_SEMI_MAJOR_METERS * WGS84_SEMI_MAJOR_METERS)
          )) /
          (1 -
            Math.sqrt(
              1 -
                (WGS84_SEMI_MINOR_METERS * WGS84_SEMI_MINOR_METERS) /
                  (WGS84_SEMI_MAJOR_METERS * WGS84_SEMI_MAJOR_METERS)
            ))
      ) /
      Math.sqrt(
        1 -
          (WGS84_SEMI_MINOR_METERS * WGS84_SEMI_MINOR_METERS) /
            (WGS84_SEMI_MAJOR_METERS * WGS84_SEMI_MAJOR_METERS)
      )) /
    2
);

const DEG_TO_RAD = Math.PI / 180;

/**
 * Computes WGS84 spheroidal geodesic area in hectares using the exact same
 * Chamberlain-Duquette formula as the backend `GeospatialValidationService`.
 */
export function computePolygonGeodesicAreaHectares(
  ring: readonly (readonly [number, number])[]
): number {
  if (ring.length < 4) {
    return 0;
  }
  const n = ring.length - 1;
  let sum = 0;

  for (let i = 0; i < n; i += 1) {
    const p1 = ring[(i - 1 + n) % n];
    const p2 = ring[i];
    const p3 = ring[(i + 1) % n];

    const lon1 = p1[0] * DEG_TO_RAD;
    const lon3 = p3[0] * DEG_TO_RAD;
    const lat2 = p2[1] * DEG_TO_RAD;

    sum += (lon3 - lon1) * Math.sin(lat2);
  }

  const areaSqMeters =
    (Math.abs(sum) *
      WGS84_AUTHAILIC_RADIUS_METERS *
      WGS84_AUTHAILIC_RADIUS_METERS) /
    2.0;

  return Number((areaSqMeters / 10000.0).toFixed(4));
}

export function lookupDistrictCenter(
  stateCode: string,
  districtName: string
): { lat: number; lon: number } {
  const state = INDIAN_LOCATION_PRESETS.find((s) => s.stateCode === stateCode);
  const district = state?.districts.find(
    (d) => d.districtName.toLowerCase() === districtName.toLowerCase()
  );
  if (district) {
    return { lat: district.centerLat, lon: district.centerLon };
  }
  // Default Nashik Maharashtra agricultural heartland coordinates
  return { lat: 20.006, lon: 73.786 };
}

/**
 * Generates a closed rectangular EPSG:4326 WGS84 `GeoJsonPolygon` centered near
 * the village/district coordinates whose spheroidal geodesic area matches
 * `targetAreaHectares` within 0.05%.
 */
export function buildCalibratedParcelPolygon(params: {
  centerLat: number;
  centerLon: number;
  targetAreaHectares: number;
  parcelIndexOffset?: number;
}): {
  polygon: GeoJsonPolygon;
  computedAreaHectares: number;
  corners: readonly [number, number][];
} {
  const safeAreaHa = Math.max(
    0.01,
    Math.min(5000, Number(params.targetAreaHectares) || 1.0)
  );
  const offsetIndex = params.parcelIndexOffset ?? 0;
  const baseLat = params.centerLat + (offsetIndex % 5) * 0.0035;
  const baseLon = params.centerLon + Math.floor(offsetIndex / 5) * 0.0035;

  const targetSqMeters = safeAreaHa * 10000;
  const sideMeters = Math.sqrt(targetSqMeters);
  const latRad = baseLat * DEG_TO_RAD;

  const metersPerDegLat = 111132.92;
  const metersPerDegLon = 111412.84 * Math.cos(latRad);

  let halfDeltaLat = sideMeters / 2 / metersPerDegLat;
  let halfDeltaLon = sideMeters / 2 / metersPerDegLon;

  const makeRing = (
    dLat: number,
    dLon: number
  ): [number, number][] => [
    [Number((baseLon - dLon).toFixed(7)), Number((baseLat - dLat).toFixed(7))],
    [Number((baseLon + dLon).toFixed(7)), Number((baseLat - dLat).toFixed(7))],
    [Number((baseLon + dLon).toFixed(7)), Number((baseLat + dLat).toFixed(7))],
    [Number((baseLon - dLon).toFixed(7)), Number((baseLat + dLat).toFixed(7))],
    [Number((baseLon - dLon).toFixed(7)), Number((baseLat - dLat).toFixed(7))],
  ];

  // Refine scale once so computed geodesic area matches declared area tightly
  let ring = makeRing(halfDeltaLat, halfDeltaLon);
  const initialComputed = computePolygonGeodesicAreaHectares(ring);
  if (initialComputed > 0) {
    const scale = Math.sqrt(safeAreaHa / initialComputed);
    halfDeltaLat *= scale;
    halfDeltaLon *= scale;
    ring = makeRing(halfDeltaLat, halfDeltaLon);
  }

  const finalComputed = computePolygonGeodesicAreaHectares(ring);

  return {
    polygon: {
      type: 'Polygon',
      coordinates: [ring],
    },
    computedAreaHectares: finalComputed,
    corners: ring.slice(0, 4),
  };
}

/**
 * Extracts the outer bounding box of a parent LandParcel `GeoJsonMultiPolygon` or `GeoJsonPolygon`
 * and subdivides it cleanly into non-overlapping cultivation plot sections that share only 1D bunds.
 */
export function buildSubdividedPlotPolygon(params: {
  parentBoundary: GeoJsonMultiPolygon | GeoJsonPolygon;
  preset: PlotSubdivisionPreset;
}): {
  polygon: GeoJsonPolygon;
  computedAreaHectares: number;
} {
  const outerRing =
    params.parentBoundary.type === 'MultiPolygon'
      ? params.parentBoundary.coordinates[0][0]
      : params.parentBoundary.coordinates[0];

  let minLon = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLon = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  for (const pt of outerRing) {
    if (pt[0] < minLon) minLon = pt[0];
    if (pt[1] < minLat) minLat = pt[1];
    if (pt[0] > maxLon) maxLon = pt[0];
    if (pt[1] > maxLat) maxLat = pt[1];
  }

  const midLon = Number(((minLon + maxLon) / 2).toFixed(7));
  const midLat = Number(((minLat + maxLat) / 2).toFixed(7));

  let pMinLon = minLon;
  let pMaxLon = maxLon;
  let pMinLat = minLat;
  let pMaxLat = maxLat;

  switch (params.preset) {
    case 'WEST_HALF':
      pMaxLon = midLon;
      break;
    case 'EAST_HALF':
      pMinLon = midLon;
      break;
    case 'NORTH_QUARTER':
      pMinLat = midLat;
      pMaxLon = midLon;
      break;
    case 'SOUTH_QUARTER':
      pMaxLat = midLat;
      pMinLon = midLon;
      break;
    case 'FULL_PARCEL':
    default:
      break;
  }

  const ring: [number, number][] = [
    [pMinLon, pMinLat],
    [pMaxLon, pMinLat],
    [pMaxLon, pMaxLat],
    [pMinLon, pMaxLat],
    [pMinLon, pMinLat],
  ];

  const computedAreaHectares = computePolygonGeodesicAreaHectares(ring);

  return {
    polygon: {
      type: 'Polygon',
      coordinates: [ring],
    },
    computedAreaHectares,
  };
}

export function hectaresToAcres(hectares: number): string {
  if (!Number.isFinite(hectares) || hectares <= 0) {
    return '0.00';
  }
  return (hectares * 2.47105).toFixed(2);
}
