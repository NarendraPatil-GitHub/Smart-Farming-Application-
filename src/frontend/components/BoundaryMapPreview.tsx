import React from 'react';
import {
  GeoJsonMultiPolygon,
  GeoJsonPolygon,
} from '../../backend/core-domain/spatial/geospatial-validation.service';
import { hectaresToAcres } from '../spatial/farmer-boundary-helper';

export interface PlotOverlayItem {
  readonly id: string;
  readonly name: string;
  readonly areaHectares: number;
  readonly status: string;
  readonly boundary: GeoJsonPolygon;
}

export interface BoundaryMapPreviewProps {
  readonly parcelName: string;
  readonly parcelAreaHectares: number;
  readonly parcelBoundary: GeoJsonMultiPolygon | GeoJsonPolygon;
  readonly plots?: readonly PlotOverlayItem[];
  readonly highlightedPlotBoundary?: GeoJsonPolygon | null;
  readonly highlightedPlotLabel?: string;
  readonly unitHectaresLabel?: string;
  readonly unitAcresLabel?: string;
}

function extractOuterRing(
  boundary: GeoJsonMultiPolygon | GeoJsonPolygon
): readonly (readonly [number, number])[] {
  if (boundary.type === 'MultiPolygon') {
    return boundary.coordinates[0]?.[0] ?? [];
  }
  return boundary.coordinates[0] ?? [];
}

export const BoundaryMapPreview: React.FC<BoundaryMapPreviewProps> = ({
  parcelName,
  parcelAreaHectares,
  parcelBoundary,
  plots = [],
  highlightedPlotBoundary = null,
  highlightedPlotLabel = 'New Plot Preview',
  unitHectaresLabel = 'ha',
  unitAcresLabel = 'acres',
}) => {
  const parcelRing = extractOuterRing(parcelBoundary);
  if (parcelRing.length < 3) {
    return null;
  }

  let minLon = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLon = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  for (const pt of parcelRing) {
    if (pt[0] < minLon) minLon = pt[0];
    if (pt[1] < minLat) minLat = pt[1];
    if (pt[0] > maxLon) maxLon = pt[0];
    if (pt[1] > maxLat) maxLat = pt[1];
  }

  const lonSpan = Math.max(0.0001, maxLon - minLon);
  const latSpan = Math.max(0.0001, maxLat - minLat);

  const svgWidth = 360;
  const svgHeight = 220;
  const padX = 36;
  const padY = 28;
  const drawW = svgWidth - padX * 2;
  const drawH = svgHeight - padY * 2;

  const projectPoint = (lon: number, lat: number): [number, number] => {
    const x = padX + ((lon - minLon) / lonSpan) * drawW;
    const y = padY + (1 - (lat - minLat) / latSpan) * drawH;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  };

  const ringToSvgPoints = (
    ring: readonly (readonly [number, number])[]
  ): string => {
    return ring
      .map((pt) => {
        const [x, y] = projectPoint(pt[0], pt[1]);
        return `${x},${y}`;
      })
      .join(' ');
  };

  const ringCenter = (
    ring: readonly (readonly [number, number])[]
  ): [number, number] => {
    const pts = ring.slice(0, Math.max(1, ring.length - 1));
    let sumX = 0;
    let sumY = 0;
    for (const pt of pts) {
      const [x, y] = projectPoint(pt[0], pt[1]);
      sumX += x;
      sumY += y;
    }
    return [
      Number((sumX / pts.length).toFixed(1)),
      Number((sumY / pts.length).toFixed(1)),
    ];
  };

  const parcelPointsStr = ringToSvgPoints(parcelRing);

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">{parcelName}</p>
          <p className="text-xs text-slate-600 tabular-nums">
            {parcelAreaHectares.toFixed(2)} {unitHectaresLabel} ·{' '}
            {hectaresToAcres(parcelAreaHectares)} {unitAcresLabel}
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          GPS {minLat.toFixed(4)}°N, {minLon.toFixed(4)}°E
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-emerald-900/15 bg-[#eef5ec]">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-48 w-full"
          role="img"
          aria-label={`Field boundary map for ${parcelName}`}
        >
          {/* Subtle agricultural contour grid lines */}
          <line
            x1={padX}
            y1={svgHeight / 2}
            x2={svgWidth - padX}
            y2={svgHeight / 2}
            stroke="#cbd5e1"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line
            x1={svgWidth / 2}
            y1={padY}
            x2={svgWidth / 2}
            y2={svgHeight - padY}
            stroke="#cbd5e1"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {/* Parent Land Parcel Polygon */}
          <polygon
            points={parcelPointsStr}
            fill="#dcfce7"
            fillOpacity="0.7"
            stroke="#15803d"
            strokeWidth="2.5"
          />

          {/* Existing Sibling Cultivation Plots */}
          {plots.map((plot, idx) => {
            const pRing = extractOuterRing(plot.boundary);
            if (pRing.length < 3) return null;
            const pts = ringToSvgPoints(pRing);
            const [cx, cy] = ringCenter(pRing);
            const palette = [
              { fill: '#86efac', stroke: '#166534' },
              { fill: '#fde68a', stroke: '#92400e' },
              { fill: '#bae6fd', stroke: '#075985' },
              { fill: '#fecdd3', stroke: '#9f1239' },
            ][idx % 4];

            return (
              <g key={plot.id}>
                <polygon
                  points={pts}
                  fill={palette.fill}
                  fillOpacity="0.78"
                  stroke={palette.stroke}
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={cy - 4}
                  textAnchor="middle"
                  className="fill-slate-900 text-[10px] font-semibold"
                >
                  {plot.name.slice(0, 18)}
                </text>
                <text
                  x={cx}
                  y={cy + 9}
                  textAnchor="middle"
                  className="fill-slate-700 text-[9px]"
                >
                  {plot.areaHectares.toFixed(2)} {unitHectaresLabel}
                </text>
              </g>
            );
          })}

          {/* Highlighted New Plot Preview (during Plot creation) */}
          {highlightedPlotBoundary && (
            <g>
              {(() => {
                const hRing = extractOuterRing(highlightedPlotBoundary);
                if (hRing.length < 3) return null;
                const pts = ringToSvgPoints(hRing);
                const [cx, cy] = ringCenter(hRing);
                return (
                  <>
                    <polygon
                      points={pts}
                      fill="#34d399"
                      fillOpacity="0.65"
                      stroke="#065f46"
                      strokeWidth="2.5"
                      strokeDasharray="5 3"
                    />
                    <text
                      x={cx}
                      y={cy}
                      textAnchor="middle"
                      className="fill-emerald-950 text-[10px] font-bold"
                    >
                      {highlightedPlotLabel.slice(0, 20)}
                    </text>
                  </>
                );
              })()}
            </g>
          )}

          {/* Corner Boundary Markers (Bund Stones) */}
          {parcelRing.slice(0, 4).map((pt, index) => {
            const [x, y] = projectPoint(pt[0], pt[1]);
            return (
              <circle
                key={`${pt[0]}-${pt[1]}-${index}`}
                cx={x}
                cy={y}
                r="4"
                fill="#14532d"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
            );
          })}

          {/* Compass North Indicator */}
          <g transform={`translate(${svgWidth - 22}, 18)`}>
            <circle cx="0" cy="0" r="11" fill="#ffffff" stroke="#cbd5e1" />
            <text
              x="0"
              y="3.5"
              textAnchor="middle"
              className="fill-slate-800 text-[9px] font-bold"
            >
              N
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
};
