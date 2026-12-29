import type { Source } from "./milestones";
import { ASTRONOMICAL_UNIT, KILOMETRE, LIGHT_YEAR, metresToDecades } from "./scale";

/**
 * Real distances, so that everybody can picture the journey. Planets: NASA Planetary Fact Sheet.
 * Voyager 1: NASA, one light-day on 18 November 2026. Stars: parallaxes of the Hipparcos mission,
 * the Hyades and Proxima Centauri from Gaia.
 */
export interface Landmark {
  readonly label: string;
  readonly metres: number;
  /** Where it lies on the way outwards, in degrees clockwise from the right. */
  readonly angle: number;
}

const BLUE_WHALE = 30;
const COLOGNE_CATHEDRAL = 157;
const EIFFEL_TOWER = 330;
const SPACE_STATION = 400 * KILOMETRE;

/** From the desk to space. */
export const EARTHLY_LANDMARKS: readonly Landmark[] = [
  { label: "Blauwal", metres: BLUE_WHALE, angle: 22 },
  { label: "Kölner Dom", metres: COLOGNE_CATHEDRAL, angle: -32 },
  { label: "Eiffelturm", metres: EIFFEL_TOWER, angle: 14 },
  { label: "Zugspitze", metres: 2_962, angle: 28 },
  { label: "Marathon", metres: 42_195, angle: -24 },
  { label: "Raumstation ISS", metres: SPACE_STATION, angle: 34 },
];

/** The coin beside the first millimetre, in metres. */
export const ONE_EURO = {
  diameter: 0.023_25,
  thickness: 0.002_33,
  source: {
    label: "Europäische Zentralbank",
    url: "https://www.ecb.europa.eu/euro/coins/common/html/index.en.html",
  },
} as const satisfies { diameter: number; thickness: number; source: Source };

export const EARTH_RADIUS = 6_371 * KILOMETRE;
export const MOON_DISTANCE = 384_400 * KILOMETRE;
export const MOON_RADIUS = 1_737 * KILOMETRE;
export const SUN_RADIUS = 695_700 * KILOMETRE;
export const VOYAGER_DISTANCE = 25_902_068_356 * 1e3;

export interface Planet extends Landmark {
  readonly color: string;
}

/** Distances from the Sun. The Earth is the centre of the picture and not listed. */
export const PLANETS: readonly Planet[] = [
  { label: "Merkur", metres: 57.9e9, angle: 200, color: "#b9b2a8" },
  { label: "Venus", metres: 108.2e9, angle: 300, color: "#f0d9a4" },
  { label: "Mars", metres: 228e9, angle: 95, color: "#e98a62" },
  { label: "Jupiter", metres: 778.5e9, angle: -38, color: "#e8c39a" },
  { label: "Saturn", metres: 1_432e9, angle: 32, color: "#ecd9a0" },
  { label: "Uranus", metres: 2_867e9, angle: -12, color: "#a5e3ea" },
  { label: "Neptun", metres: 4_515e9, angle: 48, color: "#7f9cf5" },
];

export interface Star extends Landmark {
  readonly color: string;
}

const star = (label: string, lightYears: number, angle: number, color: string): Star => ({
  label,
  metres: lightYears * LIGHT_YEAR,
  angle,
  color,
});

const WHITE = "#dfe9ff";
const YELLOW = "#ffe7b0";
const ORANGE = "#ffc48a";
const RED = "#ff9d7a";

export const STARS: readonly Star[] = [
  star("Proxima Centauri", 4.25, 14, RED),
  star("Sirius", 8.6, -34, WHITE),
  star("Prokyon", 11.5, 150, YELLOW),
  star("Altair", 16.7, 40, WHITE),
  star("Wega", 25, -12, WHITE),
  star("Fomalhaut", 25.1, 128, WHITE),
  star("Pollux", 33.8, 215, ORANGE),
  star("Arktur", 36.7, 58, ORANGE),
  star("Kapella", 42.9, -58, YELLOW),
  star("Castor", 50.9, 175, WHITE),
  star("Aldebaran", 65.3, 22, ORANGE),
  star("Regulus", 79.3, -26, WHITE),
  star("Alioth", 82.6, 240, WHITE),
  star("Achernar", 139, 6, WHITE),
  star("Hyaden", 153, 44, YELLOW),
];

/**
 * What the distance of a model compares to, from near to far. A text stands for every length up to
 * the next one, so it has to be true for all of them and not only for the first. Sand has grains
 * from 0.063 to 2 millimetres.
 */
const COMPARISONS: readonly (readonly [metres: number, text: string])[] = [
  [0, "kleiner als ein Sandkorn"],
  [0.000_063, "so klein wie ein Sandkorn"],
  [0.002, "kürzer als eine Hand"],
  [0.2, "länger als eine Hand"],
  [0.6, "ungefähr ein großer Schritt"],
  [1.5, "weiter als ein großer Schritt"],
  [BLUE_WHALE, "länger als ein Blauwal"],
  [COLOGNE_CATHEDRAL, "weiter, als der Kölner Dom hoch ist"],
  [EIFFEL_TOWER, "weiter, als der Eiffelturm hoch ist"],
  [500, "ein Spaziergang"],
  [5 * KILOMETRE, "einmal quer durch eine Stadt"],
  [20 * KILOMETRE, "ein Ausflug mit dem Rad"],
  [100 * KILOMETRE, "so weit wie von Stadt zu Stadt"],
  [SPACE_STATION, "weiter als bis zur Raumstation ISS"],
  [EARTH_RADIUS, "weiter als bis zum Mittelpunkt der Erde"],
  [Math.PI * EARTH_RADIUS, "weiter als einmal um den halben Globus"],
  [MOON_DISTANCE, "weiter als bis zum Mond"],
  [ASTRONOMICAL_UNIT, "weiter als bis zur Sonne"],
  [778.5e9, "weiter als von der Sonne zum Jupiter"],
  [1_432e9, "weiter als von der Sonne zum Saturn"],
  [4_515e9, "weiter als von der Sonne zum Neptun"],
  [VOYAGER_DISTANCE, "weiter, als je eine Raumsonde geflogen ist"],
  [4.25 * LIGHT_YEAR, "weiter als bis zum nächsten Stern"],
  [25 * LIGHT_YEAR, "weiter als bis zum Stern Wega"],
  [139 * LIGHT_YEAR, "weiter als bis zum Stern Achernar"],
];

export function describeDistance(metres: number): string {
  return COMPARISONS.findLast(([from]) => metres >= from)?.[1] ?? "";
}

/** Marks for axes that show the scale of the journey. */
export const AXIS_LANDMARKS = [
  { label: "1 mm", decades: 0 },
  { label: "1 m", decades: 3 },
  { label: "1 km", decades: 6 },
  { label: "Mond", decades: metresToDecades(MOON_DISTANCE) },
  { label: "Sonne", decades: metresToDecades(ASTRONOMICAL_UNIT) },
  { label: "Nächster Stern", decades: metresToDecades(4.25 * LIGHT_YEAR) },
] as const;
