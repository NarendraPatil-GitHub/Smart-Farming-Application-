import { HttpStatus, Injectable } from '@nestjs/common';
import { throwFarmerDomainError } from '../common/farmer-ux-feedback';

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

/**
 * Validates and normalizes an agricultural area input across Hectare, Acre, Square Metre, and Guntha:
 * - Rejects non-numeric strings, NaN, and Infinity (`ERR_INVALID_AREA_FORMAT`)
 * - Rejects zero or negative values (`ERR_NEGATIVE_OR_ZERO_AREA`)
 * - Rejects excessive decimal precision (>4 decimal places for Hectare/Acre/Guntha, >2 for Sq Metre) (`ERR_EXCESSIVE_AREA_DECIMAL_PRECISION`)
 * - Enforces configurable minimum and maximum hectare bounds (`ERR_AREA_OUTSIDE_PERMITTED_BOUNDS`)
 */
export function validateAndNormalizeDecimalAreaInput(params: {
  rawValue: unknown;
  unit?: SupportedAreaUnit;
  entityLabel: string;
  minHectares?: number;
  maxHectares?: number;
}): {
  readonly normalizedInputInUnit: number;
  readonly unit: SupportedAreaUnit;
  readonly hectares: number;
  readonly areaHectares: number;
} {
  const unit: SupportedAreaUnit = params.unit ?? 'HECTARE';
  if (!(unit in AREA_UNIT_TO_HECTARES_FACTOR)) {
    throwFarmerDomainError({
      status: HttpStatus.BAD_REQUEST,
      errorCode: 'ERR_UNSUPPORTED_AREA_UNIT',
      title: 'Unsupported Land Area Unit',
      farmerFriendlyDetail:
        'Please select a supported land measurement unit: Hectares, Acres, Square Metres, or Gunthas.',
    });
  }

  let numericValue: number;
  let rawStringRepresentation = '';

  if (typeof params.rawValue === 'number') {
    if (!Number.isFinite(params.rawValue)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_AREA_FORMAT',
        title: 'Invalid Land Area Number',
        farmerFriendlyDetail: `Please enter a valid positive number for the ${params.entityLabel} area.`,
      });
    }
    numericValue = params.rawValue;
    rawStringRepresentation = String(params.rawValue);
  } else if (typeof params.rawValue === 'string') {
    const trimmed = params.rawValue.trim();
    if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_AREA_FORMAT',
        title: 'Invalid Land Area Input',
        farmerFriendlyDetail: `Please enter a valid numeric area for your ${params.entityLabel} (for example, 1.50 or 2.25).`,
      });
    }
    numericValue = Number(trimmed);
    rawStringRepresentation = trimmed;
  } else {
    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_INVALID_AREA_FORMAT',
      title: 'Missing Land Area',
      farmerFriendlyDetail: `Please enter the ${params.entityLabel} area.`,
    });
  }

  if (!Number.isFinite(numericValue)) {
    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_INVALID_AREA_FORMAT',
      title: 'Invalid Land Area Number',
      farmerFriendlyDetail: `Please enter a valid finite number for the ${params.entityLabel} area.`,
    });
  }

  if (numericValue <= 0) {
    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_NEGATIVE_OR_ZERO_AREA',
      title: 'Area Must Be Greater Than Zero',
      farmerFriendlyDetail: `The ${params.entityLabel} area cannot be zero or negative. Please enter a positive land area.`,
    });
  }

  // Enforce agricultural decimal precision (max 4 decimal places for Hectare/Acre/Guntha, max 2 for Sq Metre)
  const maxDecimals = unit === 'SQ_METER' ? 2 : 4;
  if (rawStringRepresentation.includes('e') || rawStringRepresentation.includes('E')) {
    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_INVALID_AREA_FORMAT',
      title: 'Invalid Land Area Format',
      farmerFriendlyDetail: `Please enter the ${params.entityLabel} area as a standard decimal number.`,
    });
  }
  const decimalPart = rawStringRepresentation.split('.')[1] ?? '';
  if (decimalPart.length > maxDecimals) {
    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_EXCESSIVE_AREA_DECIMAL_PRECISION',
      title: 'Too Many Decimal Places',
      farmerFriendlyDetail: `Please enter the ${params.entityLabel} area with at most ${maxDecimals} decimal places.`,
    });
  }

  const hectares = convertAreaToHectares(numericValue, unit);
  const minHectares =
    params.minHectares ?? (params.entityLabel === 'plot' ? 0.0025 : 0.005);
  const maxHectares =
    params.maxHectares ?? (params.entityLabel === 'plot' ? 500 : 50000);

  if (hectares < minHectares || hectares > maxHectares) {
    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
      title: 'Land Area Outside Allowed Range',
      farmerFriendlyDetail: `Please enter a valid ${params.entityLabel} area between ${minHectares} hectares (${Math.round(minHectares * 10000)} sq metres) and ${maxHectares.toLocaleString('en-IN')} hectares.`,
    });
  }

  return {
    normalizedInputInUnit: Number(numericValue.toFixed(maxDecimals)),
    unit,
    hectares,
    areaHectares: hectares,
  };
}

export interface ValidatedSpatialResult<
  TGeo extends SupportedGeoJsonBoundary = SupportedGeoJsonBoundary,
> {
  readonly normalizedGeoJson: TGeo;
  readonly computedAreaHectares: number;
  readonly declaredAreaHectares: number;
  readonly areaDiscrepancyPct: number;
  readonly areaValidationStatus: AreaValidationStatus;
  readonly boundingBox: BoundingBox;
  readonly centerLatitude: number;
  readonly centerLongitude: number;
}

// India-wide sovereign & agricultural bounding box (DOC-DOM-001 Section 2.2)
const INDIA_MIN_LON = 68.0;
const INDIA_MAX_LON = 97.5;
const INDIA_MIN_LAT = 6.0;
const INDIA_MAX_LAT = 37.5;

// WGS84 Ellipsoid Constants
const WGS84_SEMI_MAJOR_A = 6378137.0;
const WGS84_SEMI_MINOR_B = 6356752.314245179;
const WGS84_ECCENTRICITY_SQ =
  1 -
  (WGS84_SEMI_MINOR_B * WGS84_SEMI_MINOR_B) /
    (WGS84_SEMI_MAJOR_A * WGS84_SEMI_MAJOR_A);
const WGS84_EQUAL_AREA_RADIUS_R2 = 6371007.180918475; // Authalic radius (meters)

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180.0;
}

/**
 * Converts geodetic latitude (phi) on the WGS84 oblate spheroid to authalic (equal-area sphere) latitude.
 */
function wgs84AuthalicLatitudeRadians(latDeg: number): number {
  const phi = toRadians(latDeg);
  const sinPhi = Math.sin(phi);
  const e2 = WGS84_ECCENTRICITY_SQ;
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  // Series expansion for authalic latitude beta(phi)
  return (
    phi -
    ((e2 / 3 + (31 * e4) / 180 + (59 * e6) / 560) * Math.sin(2 * phi)) +
    (((17 * e4) / 360 + (61 * e6) / 1260) * Math.sin(4 * phi)) -
    (((383 * e6) / 45360) * Math.sin(6 * phi)) +
    0 * sinPhi
  );
}

/**
 * Computes the WGS84 spheroidal geodesic area of a closed linear ring in square meters
 * using Chamberlain-Duquette / Karney authalic spherical excess integration.
 */
function computeRingSpheroidalAreaSqMeters(
  ring: ReadonlyArray<CoordinateTuple>
): number {
  if (ring.length < 4) {
    return 0;
  }

  let sum = 0;
  const n = ring.length - 1; // Last vertex equals first vertex
  for (let i = 0; i < n; i += 1) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    const p3 = ring[(i + 2) % n];

    const lon1 = toRadians(p1[0]);
    const lon3 = toRadians(p3[0]);
    const beta2 = wgs84AuthalicLatitudeRadians(p2[1]);

    sum += (lon3 - lon1) * Math.sin(beta2);
  }

  return (
    (Math.abs(sum) *
      WGS84_EQUAL_AREA_RADIUS_R2 *
      WGS84_EQUAL_AREA_RADIUS_R2) /
    2.0
  );
}

function orient2d(
  a: CoordinateTuple,
  b: CoordinateTuple,
  c: CoordinateTuple
): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsProperlyIntersect(
  p1: CoordinateTuple,
  p2: CoordinateTuple,
  q1: CoordinateTuple,
  q2: CoordinateTuple
): boolean {
  const o1 = orient2d(p1, p2, q1);
  const o2 = orient2d(p1, p2, q2);
  const o3 = orient2d(q1, q2, p1);
  const o4 = orient2d(q1, q2, p2);

  if (((o1 > 1e-12 && o2 < -1e-12) || (o1 < -1e-12 && o2 > 1e-12)) &&
      ((o3 > 1e-12 && o4 < -1e-12) || (o3 < -1e-12 && o4 > 1e-12))) {
    return true;
  }
  return false;
}

/**
 * Ray-casting point-in-ring test. Returns true if point is strictly inside or on the edge of the ring.
 */
export function isPointInsideOrOnRing(
  point: CoordinateTuple,
  ring: ReadonlyArray<CoordinateTuple>,
  toleranceDeg = 0.000005 // ~0.55m GPS jitter buffer at Indian latitudes
): boolean {
  const [px, py] = point;

  // Check if point lies within toleranceDeg of any edge segment
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    }
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    const dist = Math.hypot(px - projX, py - projY);
    if (dist <= toleranceDeg) {
      return true;
    }
  }

  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Strict interior point-in-ring check (excluding boundary edges).
 */
function isPointStrictlyInsideRing(
  point: CoordinateTuple,
  ring: ReadonlyArray<CoordinateTuple>
): boolean {
  const [px, py] = point;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    }
    const dist = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    if (dist <= 1e-7) {
      return false; // On boundary edge, not strictly inside interior
    }
  }

  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-15) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Checks whether point `p` lies strictly on the interior of segment `a -> b`
 * (excluding the endpoints `a` and `b`).
 */
function isPointOnOpenSegment(
  p: CoordinateTuple,
  a: CoordinateTuple,
  b: CoordinateTuple,
  eps = 1e-9
): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= eps * eps) return false;
  const cross = (p[0] - a[0]) * dy - (p[1] - a[1]) * dx;
  if (Math.abs(cross) / Math.sqrt(lenSq) > eps) return false;
  const dot = (p[0] - a[0]) * dx + (p[1] - a[1]) * dy;
  const t = dot / lenSq;
  return t > 1e-6 && t < 1 - 1e-6;
}

function signedPlanarRingArea(openVertices: ReadonlyArray<CoordinateTuple>): number {
  let sum = 0;
  const n = openVertices.length;
  for (let i = 0; i < n; i += 1) {
    const [x1, y1] = openVertices[i];
    const [x2, y2] = openVertices[(i + 1) % n];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2.0;
}

function isPointInOrOnTriangle2D(
  p: CoordinateTuple,
  a: CoordinateTuple,
  b: CoordinateTuple,
  c: CoordinateTuple
): boolean {
  const o1 = orient2d(a, b, p);
  const o2 = orient2d(b, c, p);
  const o3 = orient2d(c, a, p);
  const hasNeg = o1 < -1e-14 || o2 < -1e-14 || o3 < -1e-14;
  const hasPos = o1 > 1e-14 || o2 > 1e-14 || o3 > 1e-14;
  return !(hasNeg && hasPos);
}

/**
 * Ear-clipping triangulation of a simple closed ring into counter-clockwise triangles.
 */
function triangulateClosedRing(
  closedRing: ReadonlyArray<CoordinateTuple>
): ReadonlyArray<readonly [CoordinateTuple, CoordinateTuple, CoordinateTuple]> {
  const rawOpen = closedRing.slice(0, -1);
  if (rawOpen.length < 3) return [];

  // Ensure counter-clockwise vertex ordering
  const ccwVertices: CoordinateTuple[] =
    signedPlanarRingArea(rawOpen) >= 0 ? [...rawOpen] : [...rawOpen].reverse();

  const remaining = [...ccwVertices];
  const triangles: [CoordinateTuple, CoordinateTuple, CoordinateTuple][] = [];
  let guard = remaining.length * 4 + 16;

  while (remaining.length > 3 && guard > 0) {
    guard -= 1;
    let earFound = false;
    const m = remaining.length;

    for (let i = 0; i < m; i += 1) {
      const prev = remaining[(i - 1 + m) % m];
      const curr = remaining[i];
      const next = remaining[(i + 1) % m];

      if (orient2d(prev, curr, next) <= 1e-14) {
        continue; // Reflex or collinear vertex
      }

      let containsOtherVertex = false;
      for (let j = 0; j < m; j += 1) {
        if (j === (i - 1 + m) % m || j === i || j === (i + 1) % m) continue;
        const candidate = remaining[j];
        if (isPointInOrOnTriangle2D(candidate, prev, curr, next)) {
          containsOtherVertex = true;
          break;
        }
      }

      if (!containsOtherVertex) {
        triangles.push([prev, curr, next]);
        remaining.splice(i, 1);
        earFound = true;
        break;
      }
    }

    if (!earFound) {
      // Fallback fan triangulation if near-collinear vertices prevent strict ear test
      for (let i = 1; i < remaining.length - 1; i += 1) {
        triangles.push([remaining[0], remaining[i], remaining[i + 1]]);
      }
      return triangles;
    }
  }

  if (remaining.length === 3) {
    triangles.push([remaining[0], remaining[1], remaining[2]]);
  }

  return triangles;
}

/**
 * Sutherland-Hodgman clipping of a convex polygon against a counter-clockwise half-plane `edgeStart -> edgeEnd`.
 */
function clipPolygonByHalfPlane(
  polygon: ReadonlyArray<CoordinateTuple>,
  edgeStart: CoordinateTuple,
  edgeEnd: CoordinateTuple
): CoordinateTuple[] {
  if (polygon.length === 0) return [];
  const out: CoordinateTuple[] = [];
  const n = polygon.length;

  const isInside = (pt: CoordinateTuple): boolean =>
    orient2d(edgeStart, edgeEnd, pt) >= -1e-14;

  const intersectLineSegment = (
    p1: CoordinateTuple,
    p2: CoordinateTuple
  ): CoordinateTuple => {
    const a1 = edgeEnd[1] - edgeStart[1];
    const b1 = edgeStart[0] - edgeEnd[0];
    const c1 = a1 * edgeStart[0] + b1 * edgeStart[1];

    const a2 = p2[1] - p1[1];
    const b2 = p1[0] - p2[0];
    const c2 = a2 * p1[0] + b2 * p1[1];

    const det = a1 * b2 - a2 * b1;
    if (Math.abs(det) <= 1e-18) {
      return p1;
    }
    return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det];
  };

  for (let i = 0; i < n; i += 1) {
    const curr = polygon[i];
    const prev = polygon[(i - 1 + n) % n];
    const currIn = isInside(curr);
    const prevIn = isInside(prev);

    if (currIn) {
      if (!prevIn) {
        out.push(intersectLineSegment(prev, curr));
      }
      out.push(curr);
    } else if (prevIn) {
      out.push(intersectLineSegment(prev, curr));
    }
  }

  return out;
}

/**
 * Computes the exact 2D interior intersection area in square meters between two closed rings
 * by triangulating both rings and summing the WGS84 spheroidal area of clipped triangle pairs.
 * Shared 1D boundaries or shared vertices produce 0.0 sq meters of intersection area.
 */
export function computePolygonIntersectionAreaSqMeters(
  closedRingA: ReadonlyArray<CoordinateTuple>,
  closedRingB: ReadonlyArray<CoordinateTuple>
): number {
  const trisA = triangulateClosedRing(closedRingA);
  const trisB = triangulateClosedRing(closedRingB);
  let totalOverlapSqMeters = 0;

  for (const triA of trisA) {
    for (const triB of trisB) {
      let clipped: CoordinateTuple[] = [...triA];
      clipped = clipPolygonByHalfPlane(clipped, triB[0], triB[1]);
      clipped = clipPolygonByHalfPlane(clipped, triB[1], triB[2]);
      clipped = clipPolygonByHalfPlane(clipped, triB[2], triB[0]);

      if (clipped.length >= 3) {
        const closedClipped: CoordinateTuple[] = [...clipped, clipped[0]];
        totalOverlapSqMeters += computeRingSpheroidalAreaSqMeters(closedClipped);
      }
    }
  }

  return totalOverlapSqMeters;
}


/**
 * WU-P0-31 Level C Deterministic WGS84 Geodesic Spatial Validation Service
 * Enforces all spatial rules from DOC-DOM-001 Section 2.2 & 2.3 with plain-language farmer error messages:
 * - EPSG:4326 India bounding-box check (including swapped [lat, lon] detection)
 * - Closed polygon ring enforcement (first vertex === last vertex, >= 4 vertices)
 * - Self-intersection (bow-tie) detection
 * - WGS84 spheroidal geodesic area calculation (hectares) with interior hole subtraction
 * - Minimum & maximum parcel/plot size guards
 * - Declared vs. calculated area discrepancy bands (<=5% VALID, 5..20% requires acknowledgement, >20% rejected unless owner override)
 * - Plot-in-Parcel containment validation (with 0.5m GPS tolerance)
 * - Sibling-plot 2D interior overlap, duplicate geometry, and sub-plot nesting rejection (allowing shared 1D boundary bunds)
 */
@Injectable()
export class GeospatialValidationService {
  public validateAndNormalizeDecimalAreaInput(params: {
    rawValue: unknown;
    unit?: SupportedAreaUnit;
    entityLabel: string;
    minHectares?: number;
    maxHectares?: number;
  }) {
    return validateAndNormalizeDecimalAreaInput(params);
  }

  public computePolygonGeodesicAreaHectares(
    boundary: SupportedGeoJsonBoundary | GeoJsonPolygon | null | undefined
  ): number | null {
    if (!boundary || !Array.isArray(boundary.coordinates)) {
      return null;
    }
    if (boundary.type === 'Polygon') {
      if (
        !Array.isArray(boundary.coordinates[0]) ||
        boundary.coordinates[0].length < 4
      ) {
        return null;
      }
      const ring = boundary.coordinates[0];
      const sqM = computeRingSpheroidalAreaSqMeters(ring);
      if (!Number.isFinite(sqM) || sqM <= 0) {
        return null;
      }
      return Number((sqM / 10000.0).toFixed(4));
    }
    if (boundary.type === 'MultiPolygon') {
      let totalSqM = 0;
      for (const poly of boundary.coordinates) {
        if (Array.isArray(poly) && Array.isArray(poly[0]) && poly[0].length >= 4) {
          totalSqM += computeRingSpheroidalAreaSqMeters(poly[0]);
        }
      }
      if (!Number.isFinite(totalSqM) || totalSqM <= 0) {
        return null;
      }
      return Number((totalSqM / 10000.0).toFixed(4));
    }
    return null;
  }

  private validateAndNormalizeRing(
    rawRing: ReadonlyArray<CoordinateTuple>,
    entityLabel: string
  ): CoordinateTuple[] {
    if (!Array.isArray(rawRing) || rawRing.length < 4) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_POLYGON_RING_NOT_CLOSED',
        title: 'Boundary Needs At Least 3 Corners',
        farmerFriendlyDetail: `Please mark at least 3 distinct corners on the map to complete your ${entityLabel} boundary.`,
      });
    }

    const normalized: CoordinateTuple[] = [];
    for (const tuple of rawRing) {
      if (
        !Array.isArray(tuple) ||
        tuple.length < 2 ||
        typeof tuple[0] !== 'number' ||
        typeof tuple[1] !== 'number' ||
        !Number.isFinite(tuple[0]) ||
        !Number.isFinite(tuple[1])
      ) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_CRS_OR_GEOJSON',
          title: 'Invalid Map Coordinates',
          farmerFriendlyDetail: `One or more map corners for this ${entityLabel} are missing valid GPS coordinates.`,
        });
      }

      const lon = Number(tuple[0].toFixed(7));
      const lat = Number(tuple[1].toFixed(7));

      if (
        lon < INDIA_MIN_LON ||
        lon > INDIA_MAX_LON ||
        lat < INDIA_MIN_LAT ||
        lat > INDIA_MAX_LAT
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_COORDINATES_OUTSIDE_INDIA_BOUNDS',
          title: 'Location Outside Supported Region',
          farmerFriendlyDetail: `The marked map location (${lat}, ${lon}) is outside India. Please check your GPS pin or map boundary.`,
        });
      }

      normalized.push([lon, lat]);
    }

    const first = normalized[0];
    const last = normalized[normalized.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_POLYGON_RING_NOT_CLOSED',
        title: 'Boundary Loop Is Not Closed',
        farmerFriendlyDetail: `Your ${entityLabel} boundary is open. Please connect the last corner back to the starting corner to close the shape.`,
      });
    }

    // Check duplicate internal vertices and zero-length edges
    const segCount = normalized.length - 1;
    for (let i = 0; i < segCount; i += 1) {
      for (let j = i + 1; j < segCount; j += 1) {
        if (
          Math.abs(normalized[i][0] - normalized[j][0]) < 1e-8 &&
          Math.abs(normalized[i][1] - normalized[j][1]) < 1e-8
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_POLYGON_GEOMETRY',
            title: 'Repeated or pinched boundary corner',
            farmerFriendlyDetail: `Your ${entityLabel} boundary has a repeated corner or pinched loop. Please adjust the corners so each corner is distinct.`,
          });
        }
      }
    }

    // Check non-adjacent edge self-intersection (bow-tie / figure-8) and vertex touching non-adjacent edge
    for (let i = 0; i < segCount; i += 1) {
      for (let j = i + 2; j < segCount; j += 1) {
        if (i === 0 && j === segCount - 1) {
          continue; // First and last segments share the closing vertex
        }
        if (
          segmentsProperlyIntersect(
            normalized[i],
            normalized[i + 1],
            normalized[j],
            normalized[j + 1]
          ) ||
          isPointOnOpenSegment(normalized[i], normalized[j], normalized[j + 1]) ||
          isPointOnOpenSegment(normalized[i + 1], normalized[j], normalized[j + 1]) ||
          isPointOnOpenSegment(normalized[j], normalized[i], normalized[i + 1]) ||
          isPointOnOpenSegment(normalized[j + 1], normalized[i], normalized[i + 1])
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_POLYGON_GEOMETRY',
            title: 'Boundary Lines Cross Each Other',
            farmerFriendlyDetail: `The boundary lines of your ${entityLabel} cross over each other. Please adjust the corners so the boundary forms a clean loop without crossing lines.`,
          });
        }
      }
    }

    return normalized;
  }

  private evaluateAreaDiscrepancy(params: {
    declaredAreaHectares: number;
    computedAreaHectares: number;
    areaDiscrepancyAcknowledged?: boolean;
    ownerOverrideReason?: string;
    entityLabel: string;
  }): {
    areaDiscrepancyPct: number;
    areaValidationStatus: AreaValidationStatus;
  } {
    const {
      declaredAreaHectares,
      computedAreaHectares,
      areaDiscrepancyAcknowledged,
      ownerOverrideReason,
      entityLabel,
    } = params;

    const discrepancyPct = Number(
      (
        (Math.abs(computedAreaHectares - declaredAreaHectares) /
          declaredAreaHectares) *
        100.0
      ).toFixed(2)
    );

    if (discrepancyPct <= 5.0) {
      return {
        areaDiscrepancyPct: discrepancyPct,
        areaValidationStatus: 'VALID',
      };
    }

    if (discrepancyPct <= 20.0) {
      if (!areaDiscrepancyAcknowledged) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_AREA_DISCREPANCY_ACK_REQUIRED',
          title: 'Please Confirm Area Difference',
          farmerFriendlyDetail: `The map boundary area (${computedAreaHectares.toFixed(2)} ha) differs from your entered area (${declaredAreaHectares.toFixed(2)} ha) by ${discrepancyPct}%. Please confirm this difference or adjust the map corners.`,
        });
      }
      return {
        areaDiscrepancyPct: discrepancyPct,
        areaValidationStatus: 'WARNING_FLAGGED',
      };
    }

    // Discrepancy > 20%
    if (ownerOverrideReason && ownerOverrideReason.trim().length >= 15) {
      return {
        areaDiscrepancyPct: discrepancyPct,
        areaValidationStatus: 'OVERRIDDEN_BY_OWNER',
      };
    }

    throwFarmerDomainError({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      errorCode: 'ERR_AREA_DISCREPANCY_EXCEEDS_20PCT',
      title: 'Map Area Does Not Match Entered Area',
      farmerFriendlyDetail: `The drawn ${entityLabel} boundary (${computedAreaHectares.toFixed(2)} ha) differs from your entered area (${declaredAreaHectares.toFixed(2)} ha) by ${discrepancyPct}% (more than the 20% limit). Please redraw the boundary or provide an explanation for the difference.`,
    });
  }

  /**
   * Validates a `LandParcel` or `Farm` boundary (normalizing `Polygon` or `MultiPolygon` into canonical `MultiPolygon`).
   */
  public validateParcelOrFarmBoundary(params: {
    boundary: SupportedGeoJsonBoundary;
    declaredAreaHectares: number;
    areaDiscrepancyAcknowledged?: boolean;
    ownerOverrideReason?: string;
    entityLabel?: 'land parcel' | 'farm';
  }): ValidatedSpatialResult<GeoJsonMultiPolygon> {
    const label = params.entityLabel ?? 'land parcel';

    if (
      !Number.isFinite(params.declaredAreaHectares) ||
      params.declaredAreaHectares < 0.005 ||
      params.declaredAreaHectares > 50000
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
        title: 'Entered Area Outside Allowed Range',
        farmerFriendlyDetail: `Please enter a valid ${label} area between 0.005 hectares (50 sq meters) and 50,000 hectares.`,
      });
    }

    if (!params.boundary || typeof params.boundary !== 'object') {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CRS_OR_GEOJSON',
        title: 'Missing Map Boundary',
        farmerFriendlyDetail: `Please mark the map boundary for your ${label}.`,
      });
    }

    let rawPolygons: ReadonlyArray<
      ReadonlyArray<ReadonlyArray<CoordinateTuple>>
    >;
    if (params.boundary.type === 'Polygon') {
      rawPolygons = [params.boundary.coordinates];
    } else if (params.boundary.type === 'MultiPolygon') {
      rawPolygons = params.boundary.coordinates;
    } else {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CRS_OR_GEOJSON',
        title: 'Unsupported Boundary Shape',
        farmerFriendlyDetail: `Your ${label} boundary must be a Polygon or MultiPolygon shape.`,
      });
    }

    if (!Array.isArray(rawPolygons) || rawPolygons.length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CRS_OR_GEOJSON',
        title: 'Empty Map Boundary',
        farmerFriendlyDetail: `Please add corners to define your ${label} boundary.`,
      });
    }

    let totalNetAreaSqMeters = 0;
    let minLon = Number.POSITIVE_INFINITY;
    let minLat = Number.POSITIVE_INFINITY;
    let maxLon = Number.NEGATIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;

    const normalizedPolygons: CoordinateTuple[][][] = [];

    for (const polyRings of rawPolygons) {
      if (!Array.isArray(polyRings) || polyRings.length === 0) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_CRS_OR_GEOJSON',
          title: 'Invalid Boundary Ring',
          farmerFriendlyDetail: `Your ${label} boundary is missing its outer ring.`,
        });
      }

      const exteriorRing = this.validateAndNormalizeRing(polyRings[0], label);
      const exteriorAreaSqM = computeRingSpheroidalAreaSqMeters(exteriorRing);

      for (const [lon, lat] of exteriorRing) {
        minLon = Math.min(minLon, lon);
        minLat = Math.min(minLat, lat);
        maxLon = Math.max(maxLon, lon);
        maxLat = Math.max(maxLat, lat);
      }

      let holesAreaSqM = 0;
      const normalizedRings: CoordinateTuple[][] = [exteriorRing];

      for (let h = 1; h < polyRings.length; h += 1) {
        const holeRing = this.validateAndNormalizeRing(
          polyRings[h],
          `${label} exclusion hole`
        );
        // Verify every hole vertex lies inside exterior ring
        for (const vertex of holeRing) {
          if (!isPointInsideOrOnRing(vertex, exteriorRing, 0)) {
            throwFarmerDomainError({
              status: HttpStatus.UNPROCESSABLE_ENTITY,
              errorCode: 'ERR_INVALID_POLYGON_HOLE_TOPOLOGY',
              title: 'Excluded Area Outside Boundary',
              farmerFriendlyDetail: `An excluded area (such as a well or shed) extends outside the main ${label} boundary.`,
            });
          }
        }
        holesAreaSqM += computeRingSpheroidalAreaSqMeters(holeRing);
        normalizedRings.push(holeRing);
      }

      const netPolySqM = exteriorAreaSqM - holesAreaSqM;
      if (netPolySqM <= 0) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_POLYGON_HOLE_TOPOLOGY',
          title: 'Invalid Excluded Area Size',
          farmerFriendlyDetail: `Excluded areas inside your ${label} cannot be larger than the outer boundary.`,
        });
      }

      totalNetAreaSqMeters += netPolySqM;
      normalizedPolygons.push(normalizedRings);
    }

    const computedAreaHectares = Number(
      (totalNetAreaSqMeters / 10000.0).toFixed(4)
    );

    if (computedAreaHectares < 0.005 || computedAreaHectares > 50000) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
        title: 'Map Boundary Size Outside Allowed Range',
        farmerFriendlyDetail: `The drawn ${label} boundary measures ${computedAreaHectares.toFixed(4)} hectares. It must be at least 0.005 hectares (50 sq meters).`,
      });
    }

    const { areaDiscrepancyPct, areaValidationStatus } =
      this.evaluateAreaDiscrepancy({
        declaredAreaHectares: params.declaredAreaHectares,
        computedAreaHectares,
        areaDiscrepancyAcknowledged: params.areaDiscrepancyAcknowledged,
        ownerOverrideReason: params.ownerOverrideReason,
        entityLabel: label,
      });

    return {
      normalizedGeoJson: {
        type: 'MultiPolygon',
        coordinates: normalizedPolygons,
      },
      computedAreaHectares,
      declaredAreaHectares: Number(params.declaredAreaHectares.toFixed(4)),
      areaDiscrepancyPct,
      areaValidationStatus,
      boundingBox: {
        minLon,
        minLat,
        maxLon,
        maxLat,
      },
      centerLatitude: Number(((minLat + maxLat) / 2).toFixed(7)),
      centerLongitude: Number(((minLon + maxLon) / 2).toFixed(7)),
    };
  }

  /**
   * Validates a `Plot` boundary (must be a single contiguous `Polygon`, contained within its parent `LandParcel`,
   * and must not overlap, duplicate, or nest inside active sibling plots).
   */
  public validatePlotBoundary(params: {
    boundary: SupportedGeoJsonBoundary;
    declaredAreaHectares: number;
    areaDiscrepancyAcknowledged?: boolean;
    ownerOverrideReason?: string;
    parentParcelBoundary: GeoJsonMultiPolygon;
    existingSiblingPlotBoundaries: ReadonlyArray<{
      readonly plotId: string;
      readonly plotDisplayAlias: string;
      readonly boundary: GeoJsonPolygon;
    }>;
  }): ValidatedSpatialResult<GeoJsonPolygon> {
    if (
      !Number.isFinite(params.declaredAreaHectares) ||
      params.declaredAreaHectares < 0.0025 ||
      params.declaredAreaHectares > 500
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
        title: 'Plot Area Outside Allowed Range',
        farmerFriendlyDetail:
          'Please enter a cultivation plot area between 0.0025 hectares (25 sq meters) and 500 hectares.',
      });
    }

    if (!params.boundary || params.boundary.type !== 'Polygon') {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_PLOT_MUST_BE_CONTIGUOUS_POLYGON',
        title: 'Plot Must Be One Single Piece of Land',
        farmerFriendlyDetail:
          'Each cultivation plot must be a single continuous boundary. If you have two separate fields, please save them as two separate plots.',
      });
    }

    const rings = params.boundary.coordinates;
    if (!Array.isArray(rings) || rings.length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CRS_OR_GEOJSON',
        title: 'Missing Plot Boundary',
        farmerFriendlyDetail: 'Please mark the corners of your cultivation plot.',
      });
    }

    const exteriorRing = this.validateAndNormalizeRing(rings[0], 'plot');
    const exteriorAreaSqM = computeRingSpheroidalAreaSqMeters(exteriorRing);

    let minLon = Number.POSITIVE_INFINITY;
    let minLat = Number.POSITIVE_INFINITY;
    let maxLon = Number.NEGATIVE_INFINITY;
    let maxLat = Number.NEGATIVE_INFINITY;

    for (const [lon, lat] of exteriorRing) {
      minLon = Math.min(minLon, lon);
      minLat = Math.min(minLat, lat);
      maxLon = Math.max(maxLon, lon);
      maxLat = Math.max(maxLat, lat);
    }

    let holesAreaSqM = 0;
    const normalizedRings: CoordinateTuple[][] = [exteriorRing];

    for (let h = 1; h < rings.length; h += 1) {
      const holeRing = this.validateAndNormalizeRing(
        rings[h],
        'plot exclusion hole'
      );
      for (const vertex of holeRing) {
        if (!isPointInsideOrOnRing(vertex, exteriorRing, 0)) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_POLYGON_HOLE_TOPOLOGY',
            title: 'Excluded Area Outside Plot',
            farmerFriendlyDetail:
              'An excluded area (such as a well) extends outside the plot boundary.',
          });
        }
      }
      holesAreaSqM += computeRingSpheroidalAreaSqMeters(holeRing);
      normalizedRings.push(holeRing);
    }

    const netAreaSqMeters = exteriorAreaSqM - holesAreaSqM;
    const computedAreaHectares = Number((netAreaSqMeters / 10000.0).toFixed(4));

    if (computedAreaHectares < 0.0025 || computedAreaHectares > 500) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_AREA_OUTSIDE_PERMITTED_BOUNDS',
        title: 'Drawn Plot Size Outside Allowed Range',
        farmerFriendlyDetail: `Your drawn plot measures ${computedAreaHectares.toFixed(4)} hectares. A plot must be at least 0.0025 hectares (25 sq meters).`,
      });
    }

    // 1. Verify Plot-in-Parcel Containment (vertices, edge sample points, and area containment)
    const parentExteriorRings = params.parentParcelBoundary.coordinates.map(
      (poly) => poly[0]
    );

    const checkPointInParentParcel = (pt: CoordinateTuple): boolean =>
      parentExteriorRings.some((parentRing) =>
        isPointInsideOrOnRing(pt, parentRing)
      );

    for (let i = 0; i < exteriorRing.length - 1; i += 1) {
      const v1 = exteriorRing[i];
      const v2 = exteriorRing[i + 1];
      const q1: CoordinateTuple = [v1[0] * 0.75 + v2[0] * 0.25, v1[1] * 0.75 + v2[1] * 0.25];
      const mid: CoordinateTuple = [(v1[0] + v2[0]) / 2, (v1[1] + v2[1]) / 2];
      const q3: CoordinateTuple = [v1[0] * 0.25 + v2[0] * 0.75, v1[1] * 0.25 + v2[1] * 0.75];

      if (
        !checkPointInParentParcel(v1) ||
        !checkPointInParentParcel(q1) ||
        !checkPointInParentParcel(mid) ||
        !checkPointInParentParcel(q3)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_EXTENDS_OUTSIDE_FARM',
          title: 'Plot Extends Outside Your Land Parcel',
          farmerFriendlyDetail:
            'One or more corners or boundary edges of this plot fall outside the selected land parcel boundary. Please keep the plot boundary completely inside your land parcel.',
        });
      }
    }

    // Also verify the plot area covered by the parent parcel is >= 99% of plot area
    let coveredByParentAreaSqM = 0;
    for (const parentRing of parentExteriorRings) {
      coveredByParentAreaSqM += computePolygonIntersectionAreaSqMeters(
        exteriorRing,
        parentRing
      );
    }
    if (coveredByParentAreaSqM < exteriorAreaSqM * 0.985) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_PLOT_EXTENDS_OUTSIDE_FARM',
        title: 'Plot Extends Outside Your Land Parcel',
        farmerFriendlyDetail:
          'Part of this plot boundary extends outside the selected land parcel. Please keep the plot boundary inside your land parcel.',
      });
    }

    // 2. Verify Sibling-Plot 2D Interior Intersection Rules (DOC-DOM-001 Section 2.3 & GC-04 Req 2)
    //    - Reject duplicate boundaries (`ERR_PLOT_DUPLICATE_GEOMETRY`)
    //    - Reject nested plots (`ERR_PLOT_CONTAINED_IN_SIBLING`)
    //    - Reject any 2D interior overlap (`ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE`)
    //    - Permit 1D shared boundaries (`ST_Touches` / shared edge without 2D interior overlap)
    for (const sibling of params.existingSiblingPlotBoundaries) {
      const sibRing = sibling.boundary.coordinates[0];
      if (!sibRing || sibRing.length < 4) {
        continue;
      }

      const sibAreaSqM = computeRingSpheroidalAreaSqMeters(sibRing);
      const overlapAreaSqM = computePolygonIntersectionAreaSqMeters(
        exteriorRing,
        sibRing
      );

      // Check duplicate geometry (same vertices or >= 98.5% mutual area overlap)
      const sameVertexCount = sibRing.length === exteriorRing.length;
      let exactVertexMatch = false;
      if (sameVertexCount) {
        exactVertexMatch = exteriorRing.every(
          (v, idx) =>
            Math.abs(v[0] - sibRing[idx][0]) < 1e-6 &&
            Math.abs(v[1] - sibRing[idx][1]) < 1e-6
        );
      }

      if (
        exactVertexMatch ||
        (exteriorAreaSqM > 0 &&
          sibAreaSqM > 0 &&
          overlapAreaSqM >= exteriorAreaSqM * 0.985 &&
          overlapAreaSqM >= sibAreaSqM * 0.985)
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_DUPLICATE_GEOMETRY',
          title: 'Duplicate Plot Boundary',
          farmerFriendlyDetail: `This plot has the exact same map boundary as existing plot "${sibling.plotDisplayAlias}". If you are growing two crops together on the same plot, add both crops to "${sibling.plotDisplayAlias}" instead of drawing a duplicate plot.`,
        });
      }

      // Check if new plot is completely inside sibling or sibling is completely inside new plot
      const newVerticesStrictlyInSib = exteriorRing
        .slice(0, -1)
        .filter((v) => isPointStrictlyInsideRing(v, sibRing)).length;
      const sibVerticesStrictlyInNew = sibRing
        .slice(0, -1)
        .filter((v) => isPointStrictlyInsideRing(v, exteriorRing)).length;

      const allNewVerticesInOrOnSib = exteriorRing
        .slice(0, -1)
        .every((v) => isPointInsideOrOnRing(v, sibRing, 1e-7));
      const allSibVerticesInOrOnNew = sibRing
        .slice(0, -1)
        .every((v) => isPointInsideOrOnRing(v, exteriorRing, 1e-7));

      const isContainedByArea =
        exteriorAreaSqM > 0 &&
        sibAreaSqM > 0 &&
        (overlapAreaSqM >= exteriorAreaSqM * 0.985 ||
          overlapAreaSqM >= sibAreaSqM * 0.985);

      if (
        newVerticesStrictlyInSib === exteriorRing.length - 1 ||
        sibVerticesStrictlyInNew === sibRing.length - 1 ||
        (isContainedByArea && (allNewVerticesInOrOnSib || allSibVerticesInOrOnNew))
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_CONTAINED_IN_SIBLING',
          title: 'Plot Is Inside Another Existing Plot',
          farmerFriendlyDetail: `This plot boundary is completely inside existing plot "${sibling.plotDisplayAlias}". Plots cannot be nested inside each other.`,
        });
      }

      // Check partial 2D interior overlap:
      // 1) Any two edges properly cross
      let edgesProperlyCross = false;
      for (let i = 0; i < exteriorRing.length - 1; i += 1) {
        for (let j = 0; j < sibRing.length - 1; j += 1) {
          if (
            segmentsProperlyIntersect(
              exteriorRing[i],
              exteriorRing[i + 1],
              sibRing[j],
              sibRing[j + 1]
            )
          ) {
            edgesProperlyCross = true;
            break;
          }
        }
        if (edgesProperlyCross) break;
      }

      // 2) Any edge midpoint / quarter-point of one ring lies strictly inside the interior of the other ring
      //    (Note: shared 1D boundaries lie ON the boundary edge, so isPointStrictlyInsideRing returns false!)
      let edgeInteriorCrossesSibling = false;
      for (let i = 0; i < exteriorRing.length - 1; i += 1) {
        const a = exteriorRing[i];
        const b = exteriorRing[i + 1];
        const mid: CoordinateTuple = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (isPointStrictlyInsideRing(mid, sibRing)) {
          edgeInteriorCrossesSibling = true;
          break;
        }
      }
      if (!edgeInteriorCrossesSibling) {
        for (let j = 0; j < sibRing.length - 1; j += 1) {
          const a = sibRing[j];
          const b = sibRing[j + 1];
          const mid: CoordinateTuple = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          if (isPointStrictlyInsideRing(mid, exteriorRing)) {
            edgeInteriorCrossesSibling = true;
            break;
          }
        }
      }

      // 3) Centroid check or 2D clipped intersection area > 0.05 sq meters (500 sq cm)
      const newCentroid: CoordinateTuple = [
        (minLon + maxLon) / 2,
        (minLat + maxLat) / 2,
      ];
      const centroidInsideSibling = isPointStrictlyInsideRing(
        newCentroid,
        sibRing
      );

      if (
        overlapAreaSqM > 0.05 ||
        edgesProperlyCross ||
        edgeInteriorCrossesSibling ||
        newVerticesStrictlyInSib > 0 ||
        sibVerticesStrictlyInNew > 0 ||
        centroidInsideSibling
      ) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE',
          title: 'Plot Overlaps With Another Plot',
          farmerFriendlyDetail: `This plot overlaps with existing plot "${sibling.plotDisplayAlias}". Adjacent plots can share a common bund line, but their interiors cannot overlap.`,
        });
      }
    }

    const { areaDiscrepancyPct, areaValidationStatus } =
      this.evaluateAreaDiscrepancy({
        declaredAreaHectares: params.declaredAreaHectares,
        computedAreaHectares,
        areaDiscrepancyAcknowledged: params.areaDiscrepancyAcknowledged,
        ownerOverrideReason: params.ownerOverrideReason,
        entityLabel: 'plot',
      });

    return {
      normalizedGeoJson: {
        type: 'Polygon',
        coordinates: normalizedRings,
      },
      computedAreaHectares,
      declaredAreaHectares: Number(params.declaredAreaHectares.toFixed(4)),
      areaDiscrepancyPct,
      areaValidationStatus,
      boundingBox: {
        minLon,
        minLat,
        maxLon,
        maxLat,
      },
      centerLatitude: Number(((minLat + maxLat) / 2).toFixed(7)),
      centerLongitude: Number(((minLon + maxLon) / 2).toFixed(7)),
    };
  }
}

