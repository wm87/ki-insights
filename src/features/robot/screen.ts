import { noise } from "../story/shapeGeometry";

export const SCREEN_COLUMNS = 16;
export const SCREEN_ROWS = 10;

type Color = readonly [red: number, green: number, blue: number];

const SKY_TOP: Color = [36, 60, 120];
const SKY_LOW: Color = [255, 158, 94];
const SUN: Color = [255, 226, 150];
const SEA: Color = [22, 78, 110];
const GLITTER: Color = [255, 190, 120];

const blend = (from: Color, to: Color, share: number) =>
  from.map((channel, index) => channel + ((to[index] ?? channel) - channel) * share);

/** A sunset over the sea, the picture that the robot paints. */
function paintSunset(column: number, row: number): readonly number[] {
  const horizon = 6;
  if (row >= horizon) {
    const isGlitter =
      Math.abs(column - 7.5) < 0.6 + (row - horizon) * 0.7 && (row + column) % 2 === 0;
    return isGlitter ? GLITTER : SEA;
  }
  if (Math.hypot(column - 7.5, (row - 4.6) * 1.1) < 2.3) return SUN;
  return blend(SKY_TOP, SKY_LOW, row / (horizon - 1));
}

/**
 * The colours of the screen while a picture emerges from noise, as in image models: `progress` runs
 * from 0, nothing but noise, to 1, the finished picture.
 */
export function getPicture(progress: number): readonly string[] {
  return Array.from({ length: SCREEN_COLUMNS * SCREEN_ROWS }, (_, index) => {
    const target = paintSunset(index % SCREEN_COLUMNS, Math.floor(index / SCREEN_COLUMNS));
    const mixed = target.map((channel, part) => {
      const grain = noise(index * 3 + part + Math.floor(progress * 14) * 0.37) * 255;
      return Math.round(channel * progress + grain * (1 - progress));
    });
    return `rgb(${mixed.join(" ")})`;
  });
}

/** Brightness values of a simple face, for the lesson about seeing. */
export const FACE_PIXELS: readonly (readonly number[])[] = [
  [12, 14, 88, 92, 90, 86, 15, 11],
  [13, 90, 95, 97, 96, 94, 91, 12],
  [87, 95, 18, 96, 97, 17, 93, 86],
  [91, 96, 20, 98, 97, 19, 95, 90],
  [90, 97, 96, 97, 98, 96, 94, 89],
  [88, 21, 95, 96, 97, 95, 22, 87],
  [14, 89, 20, 23, 21, 24, 88, 13],
  [11, 13, 86, 91, 90, 87, 14, 12],
];
