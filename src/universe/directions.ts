import {
  MOON_DISTANCE,
  PLANETS,
  STARS,
  VOYAGER_DISTANCE,
  type Planet,
  type Star,
} from "../domain/landmarks";
import { ASTRONOMICAL_UNIT, metresToDecades } from "../domain/scale";
import type { Vector } from "../lib/matrix";
import { EARTH_MIDDLE } from "./layer";

/**
 * Where everything beyond the Earth stands, and from where it looks best.
 *
 * All distances are the real ones from `landmarks.ts`. The directions are chosen, except that the
 * planets share one plane, as they do in reality, and that the Sun stands where it is in Berlin
 * shortly after midnight in the middle of September: far below the northern horizon.
 */

export const add = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtract = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vector, by: number): Vector => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const normalize = (a: Vector): Vector => scale(a, 1 / Math.hypot(...a));

/** The direction in which a camera with these two angles stands, as in `CameraState`. */
export const toDirection = (azimuth: number, elevation: number): Vector => [
  Math.cos(elevation) * Math.sin(azimuth),
  Math.sin(elevation),
  Math.cos(elevation) * Math.cos(azimuth),
];

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Berlin in degrees. The space stands on it, so the map of the Earth has to know where it is. */
export const BERLIN = { longitude: 13.4, latitude: 52.52 } as const;

/** Seen from the Earth. In the north, a little towards the sunrise, and deep below the horizon. */
export const SUN_DIRECTION = toDirection(Math.PI - toRadians(7), toRadians(-35));
export const SUN_PLACE = add(EARTH_MIDDLE, scale(SUN_DIRECTION, ASTRONOMICAL_UNIT));

/** What the film should do with the camera when it passes something. */
export interface CameraHint {
  readonly name: string;
  /** Between the camera and O. */
  readonly metres: number;
  readonly azimuth: number;
  readonly elevation: number;
}

const hint = (name: string, metres: number, azimuth: number, elevation: number): CameraHint => ({
  name,
  metres,
  azimuth: toRadians(azimuth),
  elevation: toRadians(elevation),
});

/**
 * One path through the space, from near to far. At each of these places the composition is right:
 * the text side stays free, the light comes from where it should. In between `suggestCamera` leads
 * smoothly from one to the next. A few degrees more or less do no harm.
 */
export const CAMERA_HINTS: readonly [CameraHint, ...(readonly CameraHint[])] = [
  hint("Deutschland bei Nacht", 4e5, 8, 30),
  hint("Der Rand der Erde", 9e6, 3, 37),
  hint("Die Erde", 3.3e7, 0, 36),
  hint("Der Mond", 4.7e8, 58, 34),
  hint("Die Sonne", 4e11, 60, 36),
  hint("Jupiter", 1.3e12, 60, 36),
  hint("Saturn", 2.2e12, 60, 36),
  hint("Neptun", 6e12, 60, 36),
  hint("Voyager 1", 3.1e13, 52, 50),
  hint("Der erste Stern", 5.1e16, 32, 34),
  hint("Der ganze Weg", 5.8e18, 22, 28),
];

/** Smooth in both angles and in their speed, for every distance. Beyond the ends nothing turns. */
export function suggestCamera(metres: number): Pick<CameraHint, "azimuth" | "elevation"> {
  const at = metresToDecades(metres);
  const stops = CAMERA_HINTS.map((stop) => ({ ...stop, at: metresToDecades(stop.metres) }));
  const next = stops.findIndex((stop) => stop.at > at);
  const [from, to] = [stops[next - 1], stops[next]];
  if (!from || !to) {
    const { azimuth, elevation } = (next === 0 ? stops[0] : stops.at(-1)) ?? CAMERA_HINTS[0];
    return { azimuth, elevation };
  }
  const share = (at - from.at) / (to.at - from.at);
  const smooth = share * share * (3 - 2 * share);
  return {
    azimuth: from.azimuth + (to.azimuth - from.azimuth) * smooth,
    elevation: from.elevation + (to.elevation - from.elevation) * smooth,
  };
}

/** How far beside the middle of the picture something appears, as slopes to the right and upwards. */
type Offset = readonly [across: number, upwards: number];

/** Where a camera at a distance stands that follows the hints. It looks at O. */
function placeCamera(metres: number) {
  const { azimuth, elevation } = suggestCamera(metres);
  const away = toDirection(azimuth, elevation);
  const right: Vector = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  return { eye: scale(away, metres), away, right, up: cross(away, right) };
}

/**
 * The place that a camera at `metres` sees at this offset, and that is exactly `radius` away from
 * `middle`. So the picture chooses the direction, and the distance stays true.
 */
function compose(
  metres: number,
  [across, upwards]: Offset,
  middle: Vector,
  radius: number,
): Vector {
  const { eye, away, right, up } = placeCamera(metres);
  const look = normalize(add(add(scale(right, across), scale(up, upwards)), scale(away, -1)));
  const way = subtract(eye, middle);
  const toward = dot(way, look);
  const gap = toward ** 2 - dot(way, way) + radius ** 2;
  if (!(gap > 0)) throw new Error("Nothing at this distance can be seen there.");
  const place = add(way, scale(look, -toward - Math.sqrt(gap)));
  return add(middle, scale(normalize(place), radius));
}

export const MOON_PLACE = compose(4.7e8, [-0.16, -0.15], EARTH_MIDDLE, MOON_DISTANCE);
export const VOYAGER_PLACE = compose(3.1e13, [0.05, -0.13], [0, 0, 0], VOYAGER_DISTANCE);

/** The angle at which the camera flies over the plane of the planets. */
const CLIMB = toRadians(5.2);

/**
 * The plane of the planets. It contains the Earth and the Sun, and of all such planes this is the
 * one over which the camera flies as flat as `CLIMB` says. `ahead` leads from the Sun to where the
 * camera leaves the picture of the planets, `aside` to its right.
 */
export const PLANE = (() => {
  const { away, up } = placeCamera(2e12);
  const one = normalize(cross(SUN_DIRECTION, away));
  const two = cross(SUN_DIRECTION, one);
  const [a, b] = [dot(one, away), dot(two, away)];
  const middle = Math.atan2(b, a);
  const spread = Math.acos(Math.sin(CLIMB) / Math.hypot(a, b));
  const [normal = up] = [middle - spread, middle + spread]
    .map((angle) => add(scale(one, Math.cos(angle)), scale(two, Math.sin(angle))))
    .sort((left, right) => dot(right, up) - dot(left, up));
  const ahead = normalize(subtract(away, scale(normal, dot(away, normal))));
  return { normal, ahead, aside: cross(normal, ahead) };
})();

/** Where on its way around the Sun each planet is, in degrees to the right of the camera. */
const LONGITUDES: Readonly<Record<string, number>> = {
  Merkur: 140,
  Venus: -75,
  Mars: 48,
  Jupiter: -24,
  Saturn: 3.4,
  Uranus: 13,
  Neptun: -2.4,
};

export interface PlacedPlanet extends Planet {
  readonly longitude: number;
  readonly place: Vector;
}

export const PLACED_PLANETS: readonly PlacedPlanet[] = PLANETS.map((planet) => {
  const longitude = toRadians(LONGITUDES[planet.label] ?? 0);
  const { ahead, aside } = PLANE;
  const way = add(scale(ahead, Math.cos(longitude)), scale(aside, Math.sin(longitude)));
  return { ...planet, longitude, place: add(SUN_PLACE, scale(way, planet.metres)) };
});

export interface PlacedStar extends Star {
  readonly place: Vector;
}

/**
 * The camera passes every star at the side that it already had in the flat film. Every third one
 * comes close, the others keep away, so that in the end they stand all over the picture.
 */
export const PLACED_STARS: readonly PlacedStar[] = STARS.map((star, index) => {
  const angle = toRadians(star.angle);
  const isClose = index % 3 === 0;
  const wide = isClose ? 0.19 : 0.29 + 0.025 * (index % 4);
  const offset = [Math.cos(angle) * wide, -Math.sin(angle) * wide] as const;
  const metres = star.metres * (isClose ? 1.2 : 2.6);
  return { ...star, place: compose(metres, offset, [0, 0, 0], star.metres) };
});
