import { geoArea, geoCentroid } from "d3-geo";
import type { MultiLineString, Position } from "geojson";
import { mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { getDistance, type LonLat } from "../../domain/network";
import { WORLD_SHAPES } from "../../domain/worldGeometry";
import { toPoint, type Points } from "./sphere";

export type WorldTopology = Topology<{ countries: GeometryCollection<{ name: string }> }>;

/** Numbers per corner of a ribbon: point, heading, side and way. */
export const RIBBON_STRIDE = 8;
/** Milliseconds of work until the browser gets a chance to draw. */
const BUDGET = 7;

export interface Ribbon {
  readonly corners: Float32Array;
  readonly count: number;
  readonly kilometres: number;
}

export function toPlace(points: Points, offset: number): LonLat {
  const [x, y, z] = [points[offset] ?? 0, points[offset + 1] ?? 0, points[offset + 2] ?? 0];
  return [
    (Math.atan2(y, x) * 180) / Math.PI,
    (Math.asin(Math.min(1, Math.max(-1, z))) * 180) / Math.PI,
  ];
}

/** Two corners for each point of a course, with the way so far in kilometres. */
export function createRibbon(curve: Points): Ribbon {
  const last = curve.length / 3 - 1;
  const corners = new Float32Array((last + 1) * 2 * RIBBON_STRIDE);
  let kilometres = 0;
  for (let index = 0; index <= last; index += 1) {
    const [before, here, after] = [
      Math.max(0, index - 1) * 3,
      index * 3,
      Math.min(last, index + 1) * 3,
    ];
    if (index > 0) kilometres += getDistance(toPlace(curve, before), toPlace(curve, here));
    const heading = [0, 1, 2].map(
      (axis) => (curve[after + axis] ?? 0) - (curve[before + axis] ?? 0),
    );
    const length = Math.hypot(...heading) || 1;
    for (const side of [-1, 1]) {
      corners.set(
        [
          ...curve.subarray(here, here + 3),
          ...heading.map((value) => value / length),
          side,
          kilometres,
        ],
        (index * 2 + (side + 1) / 2) * RIBBON_STRIDE,
      );
    }
  }
  return { corners, count: (last + 1) * 2, kilometres };
}

function toSegments({ coordinates }: MultiLineString): Points {
  const numbers: number[] = [];
  for (const line of coordinates) {
    for (let index = 1; index < line.length; index += 1) {
      const [from = [], to = []] = [line[index - 1], line[index]];
      numbers.push(...toPoint([from[0] ?? 0, from[1] ?? 0]), ...toPoint([to[0] ?? 0, to[1] ?? 0]));
    }
  }
  return Float32Array.from(numbers);
}

/** Pairs of points, for the coasts and for the borders between countries. */
export function createOutlines(world: WorldTopology): { coasts: Points; borders: Points } {
  const { countries } = world.objects;
  return {
    coasts: toSegments(mesh(world, countries, (a, b) => a === b)),
    borders: toSegments(mesh(world, countries, (a, b) => a !== b)),
  };
}

/** Continues beyond 180 degrees instead of jumping to the other edge of the map. */
export function unroll(ring: readonly Position[]): readonly LonLat[] {
  const places: LonLat[] = [];
  for (const [longitude = 0, latitude = 0] of ring) {
    const before = places.at(-1)?.[0] ?? longitude;
    places.push([longitude - Math.round((longitude - before) / 360) * 360, latitude]);
  }
  const [first, last] = [places[0], places.at(-1)];
  // Only Antarctica goes all the way round. It reaches down to the pole.
  if (first && last && Math.abs(last[0] - first[0]) > 180) {
    places.push([last[0], -90], [first[0], -90]);
  }
  return places;
}

/**
 * Paints the land onto a flat map. This is done in small portions, so that the globe keeps turning
 * meanwhile. Resolves to `null` when it is no longer needed.
 */
export async function paintLand(
  rings: Iterable<readonly Position[]>,
  width: number,
  signal: AbortSignal,
): Promise<HTMLCanvasElement | null> {
  const map = document.createElement("canvas");
  map.width = width;
  map.height = width / 2;
  const painter = map.getContext("2d");
  if (!painter) return null;
  painter.fillStyle = "#ffffff";
  let started = performance.now();
  for (const ring of rings) {
    const places = unroll(ring);
    for (const shift of [-360, 0, 360]) {
      if (!places.some(([longitude]) => Math.abs(longitude + shift) <= 180)) continue;
      painter.beginPath();
      for (const [longitude, latitude] of places) {
        painter.lineTo(((longitude + shift + 180) / 360) * width, ((90 - latitude) / 360) * width);
      }
      painter.fill();
    }
    if (performance.now() - started < BUDGET) continue;
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    if (signal.aborted) return null;
    started = performance.now();
  }
  return map;
}

export interface CountryLabel {
  readonly name: string;
  readonly place: LonLat;
  /** Its extent as an angle, to see whether the name fits. */
  readonly extent: number;
}

/** Names in the middle of the largest part of each country. */
export function createCountryLabels(): readonly CountryLabel[] {
  return WORLD_SHAPES.flatMap(({ name, geometry }) => {
    const parts =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.type === "MultiPolygon"
          ? geometry.coordinates
          : [];
    const [largest] = parts
      .map((coordinates) => ({ type: "Polygon" as const, coordinates }))
      .map((part) => ({ part, area: geoArea(part) }))
      .sort((a, b) => b.area - a.area);
    return largest
      ? [{ name, place: geoCentroid(largest.part), extent: Math.sqrt(largest.area) }]
      : [];
  }).sort((a, b) => b.extent - a.extent);
}
