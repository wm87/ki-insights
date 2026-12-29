import { EARTH_RADIUS } from "../domain/landmarks";
import { MODELS } from "../domain/models";
import { decadesToMetres, metresToDecades } from "../domain/scale";
import type { Vector } from "../lib/matrix";
import { noise, smoothOutline, type Point } from "../features/story/shapeGeometry";
import type { CameraState } from "./camera";
import { EARTH_MIDDLE } from "./layer";

/**
 * Where the 1,119 lights are. The data gives every model a distance and no direction, so we choose
 * the directions: from one single place in the unfolded space the lights show a human face. They
 * are chosen once and stay the same in every view and every second of the film.
 *
 * First the portrait: a head in relief, lit from the front, and one dot for each light. Then the
 * space: every dot is a line of sight, and each model takes a place on one of them where its true
 * distance fits.
 */

/** Reads a line such as "0,500 250,100" in thousandths of the way from crown to chin. */
const trace = (line: string): readonly Point[] =>
  line.split(" ").map((point): Point => {
    const [x = 0, y = 0] = point.split(",").map((value) => Number(value) / 1000);
    return [x, y];
  });

/** x points to the right, y down, and the face looks to the left. */
const PROFILE = trace(
  "500,0 380,10 270,40 180,90 115,150 75,212 54,280 46,340 44,385 49,418 63,448 73,476 68,502 51,535 31,574 10,612 -10,640 -19,657 -17,674 0,688 24,697 40,706 41,722 33,739 16,753 7,767 15,779 36,788 23,798 15,813 24,831 46,847 50,862 39,888 34,915 40,945 62,975 98,994 145,1002 210,1000 275,1000 320,1018 345,1060 355,1120 352,1200 340,1290 300,1420 900,1420 830,1300 775,1190 748,1080 748,960 780,840 835,720 880,600 900,480 893,360 855,235 785,125 690,48 595,10 500,0",
);

/** What is covered with hair, far beyond the head where the edge does not matter. */
const HAIR = trace(
  "95,165 150,195 215,235 262,300 285,365 330,405 385,440 408,500 414,560 440,560 455,480 500,440 560,450 590,510 590,600 585,690 610,770 650,850 690,930 760,1000 1100,950 1100,-100 50,-100",
);

/**
 * A soft stroke along a line, as with a brush or a thumb in clay. The first number says how strong
 * it is, the second how wide.
 */
interface Stroke {
  readonly amount: number;
  readonly width: number;
  /** The width at the other end, if it is not the same. */
  readonly endWidth?: number;
  /** The share of the line over which it begins and ends. */
  readonly fade?: number;
  readonly points: readonly Point[];
}

const stroke = (
  amount: number,
  width: number,
  points: readonly Point[],
  more: Pick<Stroke, "endWidth" | "fade"> = {},
): Stroke => ({ amount, width, points, ...more });

const EAR = trace(
  "474,555 462,510 485,470 525,466 556,500 554,560 525,618 498,658 474,655 468,625",
);
const INNER_EAR = trace("500,525 522,520 528,550 510,590");

/** What stands out of the head towards us or lies deeper, in the unit of the profile. */
const RELIEF: readonly Stroke[] = [
  // The bone above the eye, the socket, the ball and its two lids.
  stroke(0.028, 0.022, trace("65,412 120,392 180,400 225,430"), { fade: 0.15 }),
  stroke(-0.062, 0.03, trace("108,467 128,469")),
  stroke(-0.012, 0.03, trace("195,498 205,502")),
  // The forehead: two soft bumps, the hollow above the brow and the temple that falls away.
  stroke(0.016, 0.05, trace("125,262 150,300")),
  stroke(-0.014, 0.034, trace("88,372 150,352 215,372"), { fade: 0.2 }),
  stroke(-0.022, 0.06, trace("268,350 285,440")),
  stroke(0.052, 0.03, trace("132,494 140,494")),
  stroke(0.022, 0.01, trace("99,478 120,462 152,466 190,496")),
  stroke(0.013, 0.01, trace("110,516 137,526 176,511")),
  // The wing of the nose, the fold behind it and the nostril.
  stroke(0.042, 0.022, trace("46,663 55,665")),
  stroke(-0.03, 0.012, trace("75,632 90,660 80,690")),
  stroke(-0.03, 0.009, trace("20,691 40,697")),
  // From the nose to the mouth, the cheekbone and the hollow below it.
  stroke(-0.012, 0.018, trace("95,690 122,730 138,780"), { fade: 0.3 }),
  stroke(0.034, 0.042, trace("185,598 285,582")),
  stroke(-0.03, 0.074, trace("258,727 282,743")),
  // Both lips, the line between them, the corner of the mouth, and the chin with its fold.
  stroke(0.022, 0.014, trace("30,768 65,768 108,789"), { endWidth: 0.007 }),
  stroke(0.03, 0.016, trace("36,812 70,814 104,799"), { endWidth: 0.007 }),
  stroke(-0.04, 0.007, trace("30,789 70,789 117,795")),
  stroke(-0.016, 0.015, trace("124,795 124,799")),
  stroke(-0.022, 0.016, trace("55,853 95,850")),
  stroke(0.03, 0.041, trace("79,925 81,925")),
  // The line of the jaw, the shade below it, and the muscle that turns the head.
  stroke(0.05, 0.036, trace("120,985 220,960 340,900 415,820 440,720"), { fade: 0.15 }),
  stroke(-0.08, 0.042, trace("170,1045 300,1015 410,950 480,850 500,760"), { fade: 0.1 }),
  stroke(0.04, 0.03, trace("560,780 520,930 450,1100 380,1280"), { fade: 0.15 }),
  stroke(0.045, 0.012, EAR),
  stroke(0.02, 0.01, INNER_EAR),
  stroke(-0.05, 0.017, trace("492,558 498,582")),
];

/** What is dark by itself, as a share of the light: brow, lashes, pupil and the gap of the lips. */
const DARK: readonly Stroke[] = [
  stroke(0.95, 0.016, trace("55,408 95,386 150,382 222,414"), { endWidth: 0.009 }),
  stroke(0.98, 0.0105, trace("92,481 118,468 154,472 202,506")),
  stroke(0.98, 0.0165, trace("115,488 116,499")),
  stroke(0.97, 0.0105, trace("30,789 70,789 126,797"), { endWidth: 0.008 }),
];

/** Thin edges that catch the light: the crease of the upper lid and the ear. */
const BRIGHT: readonly Stroke[] = [
  // The white of the eye behind the pupil, and the edge of the lower lid.
  stroke(0.55, 0.009, trace("143,494 166,499")),
  stroke(0.35, 0.007, trace("108,518 137,524 176,512")),
  // The lower lip.
  stroke(0.35, 0.011, trace("34,814 76,813")),
  stroke(0.5, 0.006, trace("101,466 122,450 156,454 192,480"), { fade: 0.2 }),
  stroke(0.42, 0.011, EAR),
  stroke(0.25, 0.009, INNER_EAR),
];

/** Strands of hair, combed back. Without them the head would belong to a doll. */
const STRANDS: readonly Stroke[] = (
  [
    trace("112,168 180,110 300,62 450,40 600,62"),
    trace("135,185 215,140 330,100 470,85 620,110 740,180"),
    trace("170,205 260,172 380,145 510,140 640,175 760,260 830,360"),
    trace("205,228 300,208 410,192 530,198 650,245 750,340 800,450"),
    trace("238,262 330,250 440,245 550,262 655,320 735,420 765,530"),
    trace("262,305 350,298 455,302 555,328 640,392 700,490 720,600"),
    trace("282,350 370,348 465,358 550,390 620,455 660,550 672,660"),
    trace("320,395 400,395 480,405 560,440 618,510 635,610 640,720"),
    trace("700,90 795,190 855,310 872,430 858,560 812,680 760,790"),
    trace("825,440 805,570 757,700 712,800 705,900"),
    trace("745,640 700,730 668,800 685,880"),
  ] as const satisfies readonly (readonly Point[])[]
).map((points, index) => stroke(0.75 + noise(index + 0.2) / 2, 0.011, points, { fade: 0.12 }));

/** Where more and finer dots are needed than the light alone would ask for. */
const DETAILS: readonly Stroke[] = [
  stroke(4, 0.048, trace("115,478 165,484")),
  stroke(1.6, 0.052, trace("20,665 40,665")),
  stroke(4.2, 0.045, trace("45,790 85,793")),
  stroke(2.5, 0.06, trace("510,510 510,610")),
];

/** The grid on which the portrait is worked out. */
const CELL = 1 / 150;
const LEFT = -0.1;
const TOP = -0.06;
const COLUMNS = 174;
const ROWS = 213;
const CELLS = COLUMNS * ROWS;

const getX = (cell: number) => LEFT + ((cell % COLUMNS) + 0.5) * CELL;
const getY = (cell: number) => TOP + (Math.floor(cell / COLUMNS) + 0.5) * CELL;
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** Rises smoothly from 0 at `from` to 1 at `to`. */
function ramp(value: number, from: number, to: number): number {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

/** Work that can be interrupted at every `yield`, at most about a millisecond apart. */
type Work<Result> = Generator<undefined, Result, undefined>;

/** 1 for every cell inside a closed line. */
function* fillArea(outline: readonly Point[]): Work<Float32Array> {
  const area = new Float32Array(CELLS);
  for (let row = 0; row < ROWS; row += 1) {
    if (row % 12 === 0) yield;
    const y = TOP + (row + 0.5) * CELL;
    const crossings: number[] = [];
    let [beforeX, beforeY] = outline.at(-1) ?? [0, 0];
    for (const [x, pointY] of outline) {
      if (beforeY > y !== pointY > y) {
        crossings.push(((x - beforeX) * (y - beforeY)) / (pointY - beforeY) + beforeX);
      }
      [beforeX, beforeY] = [x, pointY];
    }
    crossings.sort((a, b) => a - b);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const [from = 0, to = 0] = crossings.slice(index, index + 2);
      const first = Math.max(0, Math.ceil((from - LEFT) / CELL - 0.5));
      const end = Math.min(COLUMNS, Math.ceil((to - LEFT) / CELL - 0.5));
      area.fill(1, row * COLUMNS + first, row * COLUMNS + end);
    }
  }
  return area;
}

/** Adds strokes to a field. Each one only touches its surroundings. */
function* press(field: Float32Array, strokes: readonly Stroke[]): Work<void> {
  for (const { amount, width, endWidth = width, fade = 0, points } of strokes) {
    const last = points.at(-1) ?? [0, 0];
    const line = points.length > 2 ? [...smoothOutline(points), last] : points;
    const lengths = [0];
    line.slice(1).forEach(([x, y], index) => {
      const [px, py] = line[index] ?? [x, y];
      lengths.push((lengths[index] ?? 0) + Math.hypot(x - px, y - py));
    });
    const total = lengths.at(-1) ?? 1;
    const reach = Math.max(width, endWidth) * 2.6;
    const xs = line.map(([x]) => x);
    const ys = line.map(([, y]) => y);
    const firstColumn = Math.max(0, Math.floor((Math.min(...xs) - reach - LEFT) / CELL));
    const lastColumn = Math.min(COLUMNS, Math.ceil((Math.max(...xs) + reach - LEFT) / CELL));
    const firstRow = Math.max(0, Math.floor((Math.min(...ys) - reach - TOP) / CELL));
    const lastRow = Math.min(ROWS, Math.ceil((Math.max(...ys) + reach - TOP) / CELL));
    for (let row = firstRow; row < lastRow; row += 1) {
      const y = TOP + (row + 0.5) * CELL;
      for (let column = firstColumn; column < lastColumn; column += 1) {
        const x = LEFT + (column + 0.5) * CELL;
        let nearest = Infinity;
        let share = 0;
        for (let part = 1; part < line.length; part += 1) {
          const [ax, ay] = line[part - 1] ?? last;
          const [bx, by] = line[part] ?? last;
          const [wayX, wayY] = [bx - ax, by - ay];
          const length = wayX * wayX + wayY * wayY;
          const along = clamp(((x - ax) * wayX + (y - ay) * wayY) / length);
          const distance = (x - ax - wayX * along) ** 2 + (y - ay - wayY * along) ** 2;
          if (distance >= nearest) continue;
          nearest = distance;
          share = ((lengths[part - 1] ?? 0) + Math.sqrt(length) * along) / total;
        }
        const wide = width + (endWidth - width) * share;
        const ends = fade > 0 ? Math.min(1, share / fade, (1 - share) / fade) : 1;
        const cell = row * COLUMNS + column;
        field[cell] = (field[cell] ?? 0) + amount * ends * Math.exp(-nearest / (wide * wide));
      }
      if (row % 8 === 0) yield;
    }
  }
}

/** Mixes every cell with its eight neighbours. */
function soften(field: Float32Array): Float32Array {
  const result = new Float32Array(CELLS);
  for (let row = 1; row < ROWS - 1; row += 1) {
    for (let column = 1; column < COLUMNS - 1; column += 1) {
      const cell = row * COLUMNS + column;
      const at = (other: number) => field[cell + other] ?? 0;
      result[cell] =
        (at(0) * 4 +
          (at(-1) + at(1) + at(-COLUMNS) + at(COLUMNS)) * 2 +
          at(-COLUMNS - 1) +
          at(-COLUMNS + 1) +
          at(COLUMNS - 1) +
          at(COLUMNS + 1)) /
        16;
    }
  }
  return result;
}

/** How far each cell inside the head is from its outline. The lower end of the neck is open. */
function* measureDepth(head: Float32Array, outline: readonly Point[]): Work<Float32Array> {
  const depth = new Float32Array(CELLS);
  const edge = Float64Array.from(outline.filter(([, y]) => y < 1.4).flat());
  for (let cell = 0; cell < CELLS; cell += 1) {
    if (cell % (COLUMNS * 4) === 0) yield;
    if (!head[cell]) continue;
    const [x, y] = [getX(cell), getY(cell)];
    let nearest = Infinity;
    for (let index = 0; index < edge.length; index += 2) {
      const distance = ((edge[index] ?? 0) - x) ** 2 + ((edge[index + 1] ?? 0) - y) ** 2;
      if (distance < nearest) nearest = distance;
    }
    depth[cell] = Math.sqrt(nearest);
  }
  return depth;
}

/** The lamp stands in front of the face, a little above it and on our side. */
const LAMP: Vector = [-0.796, -0.429, 0.429];
/** So far from its outline the head is round, further inside it is almost flat. */
const ROUNDING = 0.36;

/** Hair never shines along its whole length. Between 0 and 1, in patches longer than wide. */
function wisps(x: number, y: number): number {
  const [across, down] = [x * 13 + y * 4, y * 30];
  const [column, row] = [Math.floor(across), Math.floor(down)];
  const at = (right: number, low: number) => noise(column + right + (row + low) * 57.3);
  const [shareX, shareY] = [ramp(across - column, 0, 1), ramp(down - row, 0, 1)];
  const upper = at(0, 0) + (at(1, 0) - at(0, 0)) * shareX;
  const lower = at(0, 1) + (at(1, 1) - at(0, 1)) * shareX;
  return upper + (lower - upper) * shareY;
}

interface Portrait {
  /** How much light comes from each cell. */
  readonly light: Float32Array;
  /** How closely the dots should stand. */
  readonly density: Float32Array;
  /** Where the features are too fine for dots of different sizes. */
  readonly details: Float32Array;
}

function* paintPortrait(): Work<Portrait> {
  const outline = smoothOutline(PROFILE);
  yield;
  const head = yield* fillArea(outline);
  const hair = soften(yield* fillArea(HAIR));
  yield;
  const depth = yield* measureDepth(head, outline);
  const heights = new Float32Array(CELLS);
  for (let cell = 0; cell < CELLS; cell += 1) {
    if (cell % (COLUMNS * 16) === 0) yield;
    const share = Math.min(1, (depth[cell] ?? 0) / ROUNDING);
    heights[cell] = ROUNDING * Math.sqrt(1 - (1 - share) ** 2);
  }
  yield* press(heights, RELIEF);
  const relief = soften(heights);
  const [dark, bright, strands, details] = [0, 1, 2, 3].map(() => new Float32Array(CELLS)) as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  yield* press(dark, DARK);
  yield* press(bright, BRIGHT);
  yield* press(strands, STRANDS);
  yield* press(details, DETAILS);

  const light = new Float32Array(CELLS);
  const density = new Float32Array(CELLS);
  for (let cell = COLUMNS; cell < CELLS - COLUMNS; cell += 1) {
    if (cell % (COLUMNS * 16) === 0) yield;
    if (!head[cell]) continue;
    const [x, y] = [getX(cell), getY(cell)];
    const slopeX = ((relief[cell + 1] ?? 0) - (relief[cell - 1] ?? 0)) / (2 * CELL);
    const slopeY = ((relief[cell + COLUMNS] ?? 0) - (relief[cell - COLUMNS] ?? 0)) / (2 * CELL);
    const length = Math.hypot(slopeX, slopeY, 1);
    const facing = Math.max(0, (-slopeX * LAMP[0] - slopeY * LAMP[1] + LAMP[2]) / length);
    // A second, weaker lamp behind the head draws the edge of the neck and of the hair.
    const back = Math.max(0, (-slopeX * 0.95 + slopeY * 0.1) / length) ** 3;
    const nearness = 1 - ramp(x, 0, 0.6);
    const skin =
      ((0.04 + facing ** 2.3 * 1.02) * (0.15 + nearness) + 0.45 * back) *
        Math.max(0.02, 1 - (dark[cell] ?? 0)) +
      (bright[cell] ?? 0) * (0.575 + nearness / 2);
    const combed =
      (0.1 + facing ** 1.5 * (1.05 - 0.75 * ramp(x, 0.1, 0.85)) + 0.7 * back) *
        (0.1 + (strands[cell] ?? 0) * (0.45 + 0.95 * wisps(x, y))) +
      (bright[cell] ?? 0) * 0.3;
    const share = hair[cell] ?? 0;
    // The neck fades into the night instead of being cut off.
    const seen = (skin + (combed - skin) * share) * (1 - ramp(y, 1, 1.36));
    const edge = Math.exp(-(((depth[cell] ?? 0) / 0.016) ** 2)) * (x < 0.3 ? 1.4 : 0.42);
    light[cell] = seen;
    density[cell] = (0.008 + seen) ** 0.8 * (1 + (details[cell] ?? 0) + edge);
  }
  return { light, density, details };
}

interface Dots {
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** The light of the area around each dot. 1 is the average. */
  readonly light: Float64Array;
  /**
   * How far a dot pushes the others away. As in the sky there are many small ones and few large
   * ones. Equal ones would look like the lamps of a sign.
   */
  readonly sizes: Float64Array;
}

const ROUNDS = 45;
/** Even in the darkest shade a light can still be seen and found. */
const DARKEST = 0.05;

/**
 * Spreads dots so that each one stands in the middle of the area that belongs to it, small areas
 * where many are wanted. In the end every dot shines as brightly as its whole area.
 */
function* spreadDots({ light, density, details }: Portrait, count: number): Work<Dots> {
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const sizes = new Float64Array(count);
  let whole = 0;
  for (const value of density) whole += value;
  yield;
  const share = whole / count;
  let passed = 0;
  let dot = 0;
  for (let step = 0; step < CELLS; step += 1) {
    if (step % (COLUMNS * 32) === 0) yield;
    // To and fro like a plough, so that the dots start close to where they belong.
    const row = Math.floor(step / COLUMNS);
    const cell = row % 2 === 0 ? step : (row * 2 + 1) * COLUMNS - 1 - step;
    passed += density[cell] ?? 0;
    for (; dot < count && passed >= (dot + noise(dot) * 0.98) * share; dot += 1) {
      x[dot] = getX(cell) + (noise(dot + 0.3) - 0.5) * CELL;
      y[dot] = getY(cell) + (noise(dot + 0.6) - 0.5) * CELL;
      sizes[dot] = 0.7 + 1.1 * noise(dot + 0.77) ** 3 * (1 - ramp(details[cell] ?? 0, 0.2, 1.4));
    }
  }
  yield;

  const owners = new Int32Array(CELLS);
  const distances = new Float64Array(CELLS);
  const cells = new Float64Array(count).fill(20);
  const [weights, sumsX, sumsY] = [0, 1, 2].map(() => new Float64Array(count)) as [
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  function* findOwners(): Work<void> {
    owners.fill(-1);
    distances.fill(Infinity);
    for (let index = 0; index < count; index += 1) {
      if (index % 400 === 399) yield;
      const [dotX, dotY] = [x[index] ?? 0, y[index] ?? 0];
      const push = 1 / (sizes[index] ?? 1) ** 2;
      // Twice as far as its own area reached the last time. Whatever is missed grows into it.
      const reach = (2 + 1.3 * Math.sqrt(cells[index] ?? 0)) * CELL;
      const firstColumn = Math.max(0, Math.floor((dotX - reach - LEFT) / CELL));
      const lastColumn = Math.min(COLUMNS - 1, Math.floor((dotX + reach - LEFT) / CELL));
      const firstRow = Math.max(0, Math.floor((dotY - reach - TOP) / CELL));
      const lastRow = Math.min(ROWS - 1, Math.floor((dotY + reach - TOP) / CELL));
      for (let row = firstRow; row <= lastRow; row += 1) {
        const down = (TOP + (row + 0.5) * CELL - dotY) ** 2;
        for (let column = firstColumn; column <= lastColumn; column += 1) {
          const cell = row * COLUMNS + column;
          const distance = (down + (LEFT + (column + 0.5) * CELL - dotX) ** 2) * push;
          if (distance >= (distances[cell] ?? 0) || !density[cell]) continue;
          distances[cell] = distance;
          owners[cell] = index;
        }
      }
    }
  }
  for (let round = 0; round < ROUNDS; round += 1) {
    yield* findOwners();
    yield;
    for (const sums of [cells, weights, sumsX, sumsY]) sums.fill(0);
    for (let cell = 0; cell < CELLS; cell += 1) {
      const owner = owners[cell] ?? -1;
      if (owner < 0) continue;
      const weight = density[cell] ?? 0;
      cells[owner] = (cells[owner] ?? 0) + 1;
      weights[owner] = (weights[owner] ?? 0) + weight;
      sumsX[owner] = (sumsX[owner] ?? 0) + weight * getX(cell);
      sumsY[owner] = (sumsY[owner] ?? 0) + weight * getY(cell);
    }
    for (let index = 0; index < count; index += 1) {
      const weight = weights[index] ?? 0;
      if (weight <= 0) continue;
      x[index] = (sumsX[index] ?? 0) / weight;
      y[index] = (sumsY[index] ?? 0) / weight;
    }
    yield;
  }
  yield* findOwners();
  const seen = new Float64Array(count);
  let sum = 0;
  owners.forEach((owner, cell) => {
    if (owner < 0) return;
    seen[owner] = (seen[owner] ?? 0) + (light[cell] ?? 0);
    sum += light[cell] ?? 0;
  });
  return { x, y, light: seen.map((value) => Math.max(DARKEST, (value / sum) * count)), sizes };
}

/** How strongly the space is squeezed at the end of the film, see `WorldView.fold`. */
export const FACE_FOLD = 0.05;

/** The distance of the farthest model in metres. It is the only one that no fold changes. */
export const FARTHEST = decadesToMetres(
  MODELS.reduce((most, { decades }) => Math.max(most, decades ?? -Infinity), -Infinity),
);

/** From the camera to O where the face appears, as a multiple of `FARTHEST`. */
const VIEW_DISTANCE = 3.2;

/** The one place from which the lights show a face. */
export const FACE_VIEW: CameraState = {
  decades: metresToDecades(FARTHEST * VIEW_DISTANCE),
  azimuth: 0.5,
  // High above the table. From a lower place the ground would be in the way of the nearest models.
  elevation: Math.PI / 3,
  fold: FACE_FOLD,
  target: [0, 0, 0],
};

const [SIN_A, COS_A] = [Math.sin(FACE_VIEW.azimuth), Math.cos(FACE_VIEW.azimuth)];
const [SIN_E, COS_E] = [Math.sin(FACE_VIEW.elevation), Math.cos(FACE_VIEW.elevation)];

/** From the picture of that camera to the space: right, up and towards the camera. */
const toSpace = (x: number, y: number, z: number): Vector => [
  x * COS_A - y * SIN_E * SIN_A + z * COS_E * SIN_A,
  y * COS_E + z * SIN_E,
  -x * SIN_A - y * SIN_E * COS_A + z * COS_E * COS_A,
];

/** Crown to chin as a multiple of `FARTHEST`. */
const HEAD_SIZE = 1.1;
/** O in the portrait: behind the temple. The oldest models can only be close to it. */
const HEAD_MIDDLE: Point = [0.33, 0.55];

export interface StarFace {
  /** Three numbers of length 1 for each of `MODELS`, from O. */
  readonly directions: Float64Array;
  /**
   * Natural logarithm of the distance as a multiple of `FARTHEST`. Models without an estimate have
   * an invented one, which only makes sense while the space is unfolded.
   */
  readonly spans: Float64Array;
  /** Which ones have a true distance. */
  readonly isMeasured: readonly boolean[];
  /** How strong each lamp is, so that it shows its part of the face. 1 is the average. */
  readonly strengths: Float32Array;
  /** Where the light of a training of about three metres is seen between the others. */
  readonly ownDirection: Vector;
}

/** How far away something appears that is really `metres` away. */
export const foldDistance = (metres: number, fold: number): number =>
  FARTHEST * (metres / FARTHEST) ** fold;

/** Where the light of a model is, in metres from O. `index` counts as in `MODELS`. */
export function getLightPlace(
  { directions, spans }: StarFace,
  index: number,
  fold: number,
): Vector {
  const distance = FARTHEST * Math.exp((spans[index] ?? 0) * fold);
  return [0, 1, 2].map((axis) => (directions[index * 3 + axis] ?? 0) * distance) as [
    number,
    number,
    number,
  ];
}

/** Lights so close to the table stay well above it, or walls and trees would be in the way. */
const NEIGHBOURHOOD = 20_000;
const LOWEST = 0.15;

/** Whether something in this direction of length 1 is above the ground. */
export function isAboveGround([x, y, z]: Vector, metres: number): boolean {
  if (metres < NEIGHBOURHOOD) return y >= LOWEST;
  if (metres > EARTH_RADIUS * 3) return true;
  const height = Math.hypot(x * metres, y * metres - EARTH_MIDDLE[1], z * metres) - EARTH_RADIUS;
  return height > EARTH_RADIUS * 0.002;
}

/**
 * The two places on a line of sight that are `radius` away from O, first the one closer to the
 * camera. The line goes through the picture at `x` and `y`. All in multiples of `FARTHEST`.
 */
function crossSphere(x: number, y: number, radius: number): readonly Vector[] {
  const far = VIEW_DISTANCE * VIEW_DISTANCE;
  const length = x * x + y * y + far;
  const root = far * far - length * (far - radius * radius);
  if (root < 0) return [];
  return [-1, 1].map((side): Vector => {
    const share = (far + side * Math.sqrt(root)) / length;
    return [x * share, y * share, VIEW_DISTANCE * (1 - share)];
  });
}

/** The model that stands for the first millimetre. Its light is the lamp on Milli's head. */
const OLDEST_NAME = "Perceptron Mark I";
export const OLDEST_INDEX = MODELS.findIndex(({ name }) => name === OLDEST_NAME);

/**
 * Who shows the light of the Perceptron: 1 while it is the lamp of Milli in the true space, 0 as
 * soon as it hangs between all the others. Both layers ask here, so that it is one light throughout.
 */
export const getMilliShare = (fold: number): number => ramp(fold, 0.86, 0.98);
/** How much a model prefers the colour that belongs to a place, and how much a certain depth. */
const COLOUR_WISH = 1;
const DEPTH_WISH = 0.9;
/**
 * How far models without a distance lie in front of the middle at least and at most, and behind it.
 * None of them hangs close to the middle, because whatever is there hardly moves when the camera
 * turns, and the outline of the head would stay.
 */
const NEAREST_FRONT = 0.5;
const NEAREST_BACK = 0.7;
const FREE_FRONT = 2;
const FREE_BACK = 4.2;
/** So many of them take no part in the face and hang around it, weak and wide apart. */
const STRAY_COUNT = Math.round(MODELS.length * 0.06);
const STRAY_LIGHT = 0.12;

/** Large dots rather hang in front, small ones behind. Then size and distance tell the same. */
function chooseDepth(index: number, size: number): number {
  const chance = clamp((size - 0.75) * 0.55 + noise(index + 0.11) * 0.95 - 0.07) * 2 - 1;
  return chance > 0
    ? NEAREST_FRONT + (FREE_FRONT - NEAREST_FRONT) * chance
    : -NEAREST_BACK - (FREE_BACK - NEAREST_BACK) * (-chance) ** 1.3;
}

/** A place beside the head, but not beyond the edge of a large screen. */
function hangStray(stray: number): Point {
  for (let attempt = 0; ; attempt += 1) {
    const x = -1.7 + 2.65 * noise(stray + attempt * 0.013 + 0.35);
    const y = -1.15 + 1.95 * noise(stray + attempt * 0.017 + 0.05);
    if (Math.hypot((x - 0.09) / 0.66, (y + 0.1) / 0.88) > 1) return [x, y];
  }
}

/** The dots of the portrait and the strays around it, seen from `FACE_VIEW`. */
function hang({ x, y, light, sizes }: Dots): Dots {
  const count = MODELS.length;
  const across = new Float64Array(count);
  const upwards = new Float64Array(count);
  const seen = new Float64Array(count);
  const allSizes = new Float64Array(count).fill(1);
  allSizes.set(sizes);
  for (let dot = 0; dot < count; dot += 1) {
    const stray = dot - x.length;
    if (stray < 0) {
      // The last row of the neck would be a cut, so its lights hang at different heights.
      const loose = Math.max(0, (y[dot] ?? 0) - 1.12) * 0.7;
      across[dot] = ((x[dot] ?? 0) - HEAD_MIDDLE[0]) * HEAD_SIZE;
      upwards[dot] =
        (HEAD_MIDDLE[1] - (y[dot] ?? 0) + (noise(dot + 0.45) - 0.5) * loose) * HEAD_SIZE;
      seen[dot] = light[dot] ?? 0;
    } else {
      const [strayX, strayY] = hangStray(stray);
      across[dot] = strayX;
      upwards[dot] = strayY;
      seen[dot] = STRAY_LIGHT * (0.4 + noise(stray + 0.65) * 1.2);
    }
  }
  return { x: across, y: upwards, light: seen, sizes: allSizes };
}

function* placeLights(dots: Dots): Work<StarFace> {
  const count = MODELS.length;
  const faceCount = count - STRAY_COUNT;
  const directions = new Float64Array(count * 3);
  const spans = new Float64Array(count);
  const strengths = new Float32Array(count);
  const { x: across, y: upwards, light, sizes } = hang(dots);
  yield;
  /** How far away from O a line of sight passes. */
  const passes = across.map((value, dot) => {
    const side = Math.hypot(value, upwards[dot] ?? 0);
    return (side * VIEW_DISTANCE) / Math.hypot(side, VIEW_DISTANCE);
  });
  // The face is warm and the back of the head cool, as the models are from the oldest to the newest.
  // Around O it stays warm as well, because the oldest ones with a distance can be nowhere else.
  // Among the others the very oldest go to the front, and only the next ones there.
  const sortByColour = (warmMiddle: number) => {
    const places = across.map(
      (value, dot) =>
        value +
        (dot < faceCount ? noise(dot + 0.9) * 0.12 : (noise(dot + 0.5) - 0.5) * 3) -
        warmMiddle * Math.exp(-(((passes[dot] ?? 0) / 0.24) ** 2)),
    );
    return [...across.keys()].sort((a, b) => (places[a] ?? 0) - (places[b] ?? 0));
  };
  yield;
  const shades = new Float64Array(count);
  sortByColour(0.24).forEach((dot, rank) => {
    shades[dot] = rank / count;
  });
  yield;
  const isFree = new Uint8Array(count).fill(1);

  const put = (index: number, dot: number, place: Vector) => {
    const radius = Math.hypot(...place);
    toSpace(...place).forEach((value, axis) => {
      directions[index * 3 + axis] = value / radius;
    });
    const { decades } = MODELS[index] ?? {};
    spans[index] =
      typeof decades === "number"
        ? Math.log(decadesToMetres(decades) / FARTHEST)
        : Math.log(radius) / FACE_FOLD;
    // A lamp twice as far away has to be four times as strong to look the same.
    strengths[index] = (light[dot] ?? 0) * ((VIEW_DISTANCE - place[2]) / VIEW_DISTANCE) ** 2;
    isFree[dot] = 0;
  };

  const measured = MODELS.flatMap(({ id, name, decades }) =>
    decades === null ? [] : [{ id, name, metres: decadesToMetres(decades) }],
  ).sort((a, b) => a.metres - b.metres);
  /** Straight above the table, in the place of the free dot that is closest to it in the picture. */
  const putAbove = (id: number, radius: number) => {
    const place: Vector = [0, radius * COS_E, radius * SIN_E];
    const scale = VIEW_DISTANCE / (VIEW_DISTANCE - place[2]);
    const gaps = across.map((value, dot) =>
      isFree[dot] ? Math.hypot(value, (upwards[dot] ?? 0) - place[1] * scale) : Infinity,
    );
    put(id, gaps.indexOf(Math.min(...gaps)), place);
  };
  const oldest = measured.find(({ id }) => id === OLDEST_INDEX);
  if (oldest) putAbove(oldest.id, foldDistance(oldest.metres, FACE_FOLD) / FARTHEST);
  // The nearest first: whatever they leave is within reach of all that follow.
  for (const [turn, { id, metres }] of measured.entries()) {
    if (id === oldest?.id) continue;
    if (turn % 12 === 0) yield;
    const radius = foldDistance(metres, FACE_FOLD) / FARTHEST;
    // Rather far in front of the middle or behind it than beside it. The outline of the head is left
    // to those without a distance, which can be anywhere, and so it is the first thing to fall apart.
    const wanted = radius * Math.sqrt(1 - (0.45 + 0.55 * noise(id + 0.3)) ** 2);
    let best = Infinity;
    let choice: { readonly dot: number; readonly place: Vector } | null = null;
    for (let dot = 0; dot < faceCount; dot += 1) {
      const pass = passes[dot] ?? 0;
      if (!isFree[dot] || pass >= radius) continue;
      const cost =
        Math.abs((shades[dot] ?? 0) - id / count) * COLOUR_WISH +
        Math.abs(pass - wanted) * DEPTH_WISH;
      if (cost >= best) continue;
      const places = crossSphere(across[dot] ?? 0, upwards[dot] ?? 0, radius).filter((place) => {
        const [spaceX, spaceY, spaceZ] = toSpace(...place);
        return isAboveGround([spaceX / radius, spaceY / radius, spaceZ / radius], metres);
      });
      const place = places[Math.floor(noise(id + 0.7) * places.length)];
      if (!place) continue;
      best = cost;
      choice = { dot, place };
    }
    // With other data there might be no line of sight left. The distance is right all the same.
    if (choice) put(id, choice.dot, choice.place);
    else putAbove(id, radius);
  }
  yield;
  // Everybody else fills the gaps, from the oldest at the face to the newest at the neck.
  const gaps = sortByColour(0.14).filter((dot) => isFree[dot]);
  MODELS.filter(({ decades }) => decades === null).forEach(({ id }, turn) => {
    const dot = gaps[turn] ?? 0;
    const depth = chooseDepth(id, sizes[dot] ?? 1);
    const share = 1 - depth / VIEW_DISTANCE;
    put(id, dot, [(across[dot] ?? 0) * share, (upwards[dot] ?? 0) * share, depth]);
  });
  yield;
  return {
    directions,
    spans,
    isMeasured: MODELS.map(({ decades }) => decades !== null),
    strengths,
    ownDirection: yield* findOwnDirection(across, upwards),
  };
}

/** A length between the shortest and the longest of a small training on a device. */
const OWN_LENGTH = 3;
const CANDIDATES = 240;

/** The direction in which the light of a visitor has the most room between the others. */
function* findOwnDirection(across: Float64Array, upwards: Float64Array): Work<Vector> {
  const radius = foldDistance(OWN_LENGTH, FACE_FOLD) / FARTHEST;
  let widest = 0;
  let result: Vector = [0, 1, 0];
  for (let candidate = 0; candidate < CANDIDATES; candidate += 1) {
    if (candidate % 40 === 0) yield;
    const side = radius * 0.9 * Math.sqrt((candidate + 0.5) / CANDIDATES);
    const angle = candidate * 2.399_963;
    const [x, y] = [Math.cos(angle) * side, Math.sin(angle) * side];
    const [place] = crossSphere(x, y, radius);
    if (!place) continue;
    const [spaceX, spaceY, spaceZ] = toSpace(...place);
    const direction: Vector = [spaceX / radius, spaceY / radius, spaceZ / radius];
    if (direction[1] < LOWEST * 2) continue;
    let room = Infinity;
    for (let dot = 0; dot < across.length; dot += 1) {
      const gap = ((across[dot] ?? 0) - x) ** 2 + ((upwards[dot] ?? 0) - y) ** 2;
      if (gap < room) room = gap;
    }
    if (room <= widest) continue;
    widest = room;
    result = direction;
  }
  return result;
}

/** The whole way from the relief to the directions, in small steps. */
export function* shapeStarFace(): Work<StarFace> {
  const portrait = yield* paintPortrait();
  const dots = yield* spreadDots(portrait, MODELS.length - STRAY_COUNT);
  return yield* placeLights(dots);
}

/** Milliseconds of work between two pictures of the page. */
const SLICE = 3;

const waitForIdle = () =>
  new Promise<void>((resolve) => {
    // Not in every browser, and not in tests.
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(
        () => {
          resolve();
        },
        { timeout: 60 },
      );
    } else setTimeout(resolve, 0);
  });

async function shapeInSlices(): Promise<StarFace> {
  const work = shapeStarFace();
  for (;;) {
    await waitForIdle();
    const start = performance.now();
    while (performance.now() - start < SLICE) {
      const step = work.next();
      if (step.done) return step.value;
    }
  }
}

let starFace: Promise<StarFace> | null = null;

/** The directions of all lights. Worked out once, between the pictures of a running film. */
export const getStarFace = (): Promise<StarFace> => (starFace ??= shapeInSlices());

/** So far beside the right place nobody recognises anything. */
const LOST = (18 * Math.PI) / 180;

/** The short way round, between minus and plus half a turn. */
const wrap = (angle: number) => angle - Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;

/** How far the camera has to turn until the face appears, in radians. */
export const getFaceOffset = ({
  azimuth,
  elevation,
}: CameraState): Pick<CameraState, "azimuth" | "elevation"> => ({
  azimuth: wrap(FACE_VIEW.azimuth - azimuth),
  elevation: FACE_VIEW.elevation - elevation,
});

/**
 * How close a camera is to `FACE_VIEW`: 1 is exactly there, 0 is where nothing can be recognised.
 * Everything counts by how far it moves the lights in the picture against each other.
 */
export function getFaceNearness(state: CameraState): number {
  const turn = getFaceOffset(state);
  const cosine =
    Math.sin(state.elevation) * SIN_E + Math.cos(state.elevation) * COS_E * Math.cos(turn.azimuth);
  const angle = Math.acos(clamp(cosine, -1, 1));
  const zoom = Math.abs(state.decades - FACE_VIEW.decades) * Math.LN10 * 0.2;
  const fold = Math.abs(state.fold - FACE_FOLD) * 7;
  const shift = Math.hypot(...state.target) / FARTHEST / VIEW_DISTANCE;
  return clamp(1 - Math.hypot(angle, zoom, fold, shift) / LOST);
}
