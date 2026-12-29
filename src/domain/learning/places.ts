import type { Vector } from "../../lib/matrix";
import file from "../../data/places.json";

/** A place on land. Longitude and latitude in degrees. */
export interface Place {
  readonly longitude: number;
  readonly latitude: number;
  readonly isCoast: boolean;
  /** Only the cities have one. */
  readonly name?: string;
}

/**
 * The first two are the example in the text, so `EarthNet` really gives their distance away. All of
 * them can be chosen by name.
 */
const CITIES: readonly Place[] = (
  [
    ["Berlin", 13.4, 52.52],
    ["Rom", 12.5, 41.9],
    ["Kairo", 31.24, 30.04],
    ["Nairobi", 36.82, -1.29],
    ["Kapstadt", 18.42, -33.92],
    ["Reykjavik", -21.9, 64.1],
    ["New York", -74, 40.71],
    ["Lima", -77.04, -12.05],
    ["Rio de Janeiro", -43.2, -22.91],
    ["Anchorage", -149.9, 61.2],
    ["Delhi", 77.2, 28.61],
    ["Singapur", 103.82, 1.35],
    ["Tokio", 139.69, 35.69],
    ["Sydney", 151.2, -33.87],
  ] as const
).map(([name, longitude, latitude]) => ({ name, longitude, latitude, isCoast: false }));

/** The file holds hundredths of a degree, always a longitude and then a latitude. */
const readPlaces = (numbers: readonly number[], isCoast: boolean): readonly Place[] =>
  Array.from({ length: numbers.length / 2 }, (_, index) => ({
    longitude: (numbers[index * 2] ?? 0) / 100,
    latitude: (numbers[index * 2 + 1] ?? 0) / 100,
    isCoast,
  }));

const LAND_AND_COAST = [...readPlaces(file.land, false), ...readPlaces(file.coast, true)];

/** Real places from Natural Earth, evenly spread over the land and along the coasts. */
export const PLACES: readonly Place[] = [...CITIES, ...LAND_AND_COAST];
/** For slow devices: every second one of them, and all cities. */
export const HALF_OF_PLACES: readonly Place[] = [
  ...CITIES,
  ...LAND_AND_COAST.filter((_, index) => index % 2 === 0),
];

const RADIANS = Math.PI / 180;

/** On a ball of radius 1 with the north above. The middle of longitude 0 faces +z, the east is +x. */
export function toDirection(longitude: number, latitude: number): Vector {
  const [a, b] = [longitude * RADIANS, latitude * RADIANS];
  return [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)];
}
