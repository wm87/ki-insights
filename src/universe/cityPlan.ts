import { EARTH_RADIUS } from "../domain/landmarks";
import type { Vector } from "../lib/matrix";
import { createRandom } from "../lib/random";
import { ROOF_LEVEL, STREET_LEVEL } from "./layer";

/**
 * The invented city around the table: where its streets, houses, lamps and trees are. Only numbers,
 * nothing is drawn here.
 *
 * It grows like many European cities. A river bends through the land, a few long roads cross it, and
 * what lies between them is divided again and again, always across its longer side and never quite in
 * the middle, until a block of houses is left. Near the table a block is a hundred metres long, far
 * out it is a field, and around every village the blocks become small again.
 */

/** 0 is a lane, 3 a large road out of the city. */
type StreetKind = 0 | 1 | 2 | 3;

/** A straight street of the plan, without an end. */
interface Line {
  readonly u: number;
  readonly v: number;
  /** Direction of length 1. */
  readonly du: number;
  readonly dv: number;
  readonly kind: StreetKind | null;
  /** On one side of a quay there is only water. */
  readonly isQuay: boolean;
  /** The colour of its lamps, see `mixLampColor`. */
  readonly hue: number;
  readonly seed: number;
}

/** A place in the plan, before it is bent and laid under the table. */
interface PlanPoint {
  readonly u: number;
  readonly v: number;
}

/** From here to the next corner the cell borders on `line`, along its direction or against it. */
interface Corner extends PlanPoint {
  readonly line: Line;
  readonly side: 1 | -1;
}

/** A piece of land. Convex, and its corners go round so that the land is on the left. */
type Cell = readonly Corner[];

interface Block {
  readonly cell: Cell;
  readonly use: "built" | "park" | "land" | "water";
  /** How long a side of a block should be here. */
  readonly grain: number;
}

interface Point {
  readonly x: number;
  readonly z: number;
}

/** One side of a block, from `from` to `to`, seen from the middle of the street. */
interface Side {
  readonly line: Line;
  readonly half: number;
  /** Middle of the street. */
  readonly from: Point;
  readonly to: Point;
  /** Direction of length 1, and the one into the block. */
  readonly t: Point;
  readonly n: Point;
  readonly length: number;
  /** Where the lamps count from: they stand at the multiples of `LAMPS.period`. */
  readonly along: number;
  readonly pace: number;
  /** The part of the side where the houses may stand, in metres from `from`. */
  readonly begin: number;
  readonly end: number;
}

/** Metres from the middle of the street to the houses. */
const HALF_WIDTHS: Record<StreetKind, number> = { 0: 8, 1: 10.5, 2: 15, 3: 21 };

/** The lamps stand in two rows, one on each side of the street, and never face each other. */
export const LAMPS = {
  period: 44,
  height: 6.5,
  /** Metres between the lamps and the houses. */
  inset: 3.2,
} as const;

const RIVER = { width: 74, quay: 13 } as const;
const BLOCK_DEPTH = 12.5;
/** Up to here the houses are built one by one, up to the next one in rows. Beyond are only lights. */
const HOUSES_END = 620;
/** Up to here every light is drawn, on slow devices as well. */
const NEAR_LIGHTS_END = 1_500;
export const ROWS_END = 2_500;
/** Up to here there is something to see at all. */
export const LAND_END = 52_000;
/** The maps of the light in the streets: half the length of their sides in metres, and their dots. */
export const GLOW_MAPS = { near: 3_600, far: 57_600, dots: 256 } as const;

export const HOME = { width: 23, depth: 14, roof: ROOF_LEVEL } as const;
const HOME_HEIGHT = ROOF_LEVEL - STREET_LEVEL;

/** Sodium, warm white and cool white, as light. */
export const LAMP_COLORS: readonly [Vector, Vector, Vector] = [
  [1, 0.36, 0.055],
  [1, 0.61, 0.26],
  [0.78, 0.9, 1],
];

/** From sodium at 0 to cool white at 1. */
export function mixLampColor(hue: number): Vector {
  const [low, middle, high] = LAMP_COLORS;
  const [from, to] = hue < 0.5 ? [low, middle] : [middle, high];
  const share = hue < 0.5 ? hue * 2 : hue * 2 - 1;
  const mix = (axis: 0 | 1 | 2) => from[axis] + (to[axis] - from[axis]) * share;
  return [mix(0), mix(1), mix(2)];
}

/** How many numbers belong to one thing of each kind. The shaders name them in the same order. */
export const STRIDES = {
  ground: 9,
  house: 15,
  box: 13,
  tree: 9,
  light: 8,
  road: 6,
} as const;

/** What a corner of the ground belongs to. */
export const SURFACES = { street: 0, yard: 1, park: 2, water: 3, quay: 4 } as const;
export const BOXES = { chimney: 0, car: 1, steel: 2, wall: 3, lamp: 4 } as const;

export interface CityPlan {
  /** Triangles: x, z, along, across, half width, hue, surface and the direction of the street. */
  readonly ground: Float32Array;
  /** The first corners of the ground belong to the river. */
  readonly riverCorners: number;
  /** Corner and direction, width, depth, height and roof, lamps, seed and kind. */
  readonly houses: Float32Array;
  /** The same numbers for whole sides of a block, farther away. */
  readonly rows: Float32Array;
  /** Middle of the lower side, direction, size, lamps and kind. */
  readonly boxes: Float32Array;
  readonly trees: Float32Array;
  /** Place, way of a moving light, its pace, strength and size. */
  readonly lights: Float32Array;
  /** Three bytes of colour for each light. The fourth is 0 for what only shines back. */
  readonly lightColors: Uint8Array;
  /** The first ones stand near the table and must all be drawn. The rest is well mixed. */
  readonly nearLights: number;
  /** Pairs of x, z, brightness and hue, and the way of the cars if it is their trail. */
  readonly roads: Float32Array;
  /** Light of the lamps on the ground as roots of its strength, red, green, blue and nothing. */
  readonly nearGlow: Uint8Array;
  readonly farGlow: Uint8Array;
  /** Which way the long side of the house with the table points. */
  readonly homeWay: Point;
}

const cross = (line: Line, u: number, v: number) => line.du * (v - line.v) - line.dv * (u - line.u);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Chance from 0 to 1 that belongs to a place or a number for ever. */
const chance = (a: number, b = 0) => {
  const value = Math.sin(a * 12.9898 + b * 78.233) * 43_758.5453;
  return value - Math.floor(value);
};

/** Cuts a cell in two. The first part lies to the left of the line. */
function cut(cell: Cell, line: Line): readonly [Cell, Cell] {
  const left: Corner[] = [];
  const right: Corner[] = [];
  cell.forEach((corner, index) => {
    const next = cell[(index + 1) % cell.length] ?? corner;
    const here = cross(line, corner.u, corner.v);
    const there = cross(line, next.u, next.v);
    (here >= 0 ? left : right).push(corner);
    if (here >= 0 === there >= 0) return;
    const share = here / (here - there);
    const place = {
      u: corner.u + (next.u - corner.u) * share,
      v: corner.v + (next.v - corner.v) * share,
    };
    if (here >= 0) {
      left.push({ ...place, line, side: 1 });
      right.push({ ...corner, ...place });
    } else {
      right.push({ ...place, line, side: -1 });
      left.push({ ...corner, ...place });
    }
  });
  return [left.length > 2 ? left : [], right.length > 2 ? right : []];
}

function getShape(cell: Cell) {
  let [u, v, doubled] = [0, 0, 0];
  const [first] = cell;
  if (!first) return { area: 0, u: 0, v: 0 };
  cell.forEach((corner, index) => {
    const next = cell[(index + 1) % cell.length] ?? corner;
    const part =
      (corner.u - first.u) * (next.v - first.v) - (next.u - first.u) * (corner.v - first.v);
    doubled += part;
    u += part * (corner.u + next.u + first.u);
    v += part * (corner.v + next.v + first.v);
  });
  return doubled > 1e-6
    ? { area: doubled / 2, u: u / doubled / 3, v: v / doubled / 3 }
    : { area: 0, u: first.u, v: first.v };
}

/** The narrowest box around a cell that is parallel to one of its sides. */
function getBox(cell: Cell) {
  let best = { size: Infinity, du: 1, dv: 0, length: 0, middle: 0 };
  cell.forEach((corner, index) => {
    const next = cell[(index + 1) % cell.length] ?? corner;
    const side = Math.hypot(next.u - corner.u, next.v - corner.v);
    if (side < 1e-3) return;
    const [du, dv] = [(next.u - corner.u) / side, (next.v - corner.v) / side];
    let [low, high, near, far] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { u, v } of cell) {
      const [a, b] = [u * du + v * dv, v * du - u * dv];
      [low, high] = [Math.min(low, a), Math.max(high, a)];
      [near, far] = [Math.min(near, b), Math.max(far, b)];
    }
    const [across, down] = [high - low, far - near];
    if (across * down >= best.size) return;
    best =
      across >= down
        ? { size: across * down, du, dv, length: across, middle: (low + high) / 2 }
        : { size: across * down, du: -dv, dv: du, length: down, middle: (near + far) / 2 };
  });
  return best;
}

interface Town extends PlanPoint {
  readonly radius: number;
}

interface Green extends PlanPoint {
  readonly width: number;
  readonly height: number;
}
/** Large dark places. The heart of the plan lies between the first park and the river. */
const GREENS: readonly Green[] = [
  { u: -1_080, v: -60, width: 800, height: 430 },
  { u: 3_500, v: 2_300, width: 1_000, height: 620 },
  { u: -7_400, v: 2_600, width: 1_900, height: 3_100 },
  { u: 1_900, v: -6_300, width: 1_500, height: 900 },
  { u: 8_600, v: -2_700, width: 1_400, height: 2_200 },
  { u: -3_900, v: -4_600, width: 620, height: 800 },
];
const isGreen = (u: number, v: number) =>
  GREENS.some(
    (green) => ((u - green.u) / green.width) ** 2 + ((v - green.v) / green.height) ** 2 < 1,
  );
const SMALLEST = 108;
const LARGEST = 2_800;

/** Fifty towns and villages around the city, most of them small. */
const createTowns = (random: () => number): readonly Town[] =>
  Array.from({ length: 54 }, (_, index) => {
    const angle = index * 2.399_963 + random() * 0.8;
    const distance = 8_500 + 41_000 * Math.sqrt((index + random()) / 54);
    return {
      u: Math.cos(angle) * distance,
      v: Math.sin(angle) * distance,
      radius: 300 + 1_500 * random() ** 3,
    };
  });

/** How long the side of a block should be, at the best place within `slack` metres of here. */
function getGrain(towns: readonly Town[], { u, v }: PlanPoint, slack = 0): number {
  // The city grows along the roads that lead out of it, and every quarter is a little different.
  const angle = Math.atan2(v, u);
  const fingers = 1 + 0.17 * Math.sin(angle * 5 + 0.7) + 0.12 * Math.sin(angle * 3 + 2);
  const outside = Math.max(0, (Math.hypot(u * 0.94, v) - slack) * fingers - 3_300);
  const quarter = Math.sin(u / 640 + 1) * Math.sin(v / 570 + 2.2);
  // Asked for more than a million times, so without `Math.hypot`, which is slow.
  let nearest = Infinity;
  for (const town of towns) {
    const distance = Math.sqrt((u - town.u) ** 2 + (v - town.v) ** 2) - slack;
    nearest = Math.min(nearest, distance / town.radius);
  }
  return Math.min(
    LARGEST,
    SMALLEST * (1 + 0.32 * quarter + (outside / 3_700) ** 1.75),
    165 * (1 + Math.max(0, nearest) ** 3),
  );
}

type CreateLine = (
  place: PlanPoint,
  angle: number,
  kind: StreetKind | null,
  isQuay?: boolean,
) => Line;

/** Numbers the lines and gives them their lamps. */
function createLines(random: () => number): CreateLine {
  let count = 0;
  /** Neighbouring streets have the same kind of lamps, as if somebody had bought them together. */
  const getHue = ({ u, v }: PlanPoint, kind: StreetKind): number => {
    const quarter =
      Math.sin(u / 830 + 1.7) + Math.sin(v / 710 + 4.1) + Math.sin((u - v) / 1_900 + 0.4);
    const base = clamp(0.24 + quarter * 0.13, 0.02, 0.6);
    const isNew = random() < 0.07 + kind * 0.15;
    // Only the large roads have really white lamps.
    const white = 0.62 + random() * (kind > 1 ? 0.33 : 0.12);
    return clamp(isNew ? white : base + (random() - 0.5) * 0.16, 0, 1);
  };
  return ({ u, v }, angle, kind, isQuay = false) => {
    count += 1;
    const hue = isQuay ? 0.3 : getHue({ u, v }, kind ?? 0);
    return { u, v, du: Math.cos(angle), dv: Math.sin(angle), kind, isQuay, hue, seed: count };
  };
}

/** A bend of the river. There is a bridge at every one of them, sometimes a large one. */
interface Bend extends PlanPoint {
  readonly angle: number;
  readonly isLarge: boolean;
}

/** From the western end of the land to the eastern one. */
function createRiver(random: () => number): readonly Bend[] {
  const getAngle = (way: number) =>
    0.1 +
    0.5 * Math.sin(way / 760 + 0.5) * Math.exp(-((way / 9_000) ** 2)) +
    0.3 * Math.sin(way / 5_200);
  const start: Bend = { u: 0, v: -430, angle: getAngle(0), isLarge: false };
  const flow = (sign: 1 | -1) => {
    const bends: Bend[] = [];
    let place: PlanPoint = start;
    let way = 0;
    for (let index = 1; way < LAND_END * 1.26; index += 1) {
      const step = Math.min(3_000, 390 + (way / 6_000) ** 2 * 320) * (0.86 + random() * 0.28);
      const angle = getAngle(sign * (way + step / 2));
      place = {
        u: place.u + sign * Math.cos(angle) * step,
        v: place.v + sign * Math.sin(angle) * step,
      };
      way += step;
      bends.push({ ...place, angle: getAngle(sign * way), isLarge: index % 5 === 2 });
    }
    return bends;
  };
  return [...flow(-1).reverse(), start, ...flow(1)];
}

/**
 * Cuts the whole land along the river: large roads from north to south, two boulevards beside the
 * water, the smaller bridges between them, and the river itself.
 */
function cutRiver(
  createLine: CreateLine,
  random: () => number,
): { readonly land: readonly Cell[]; readonly water: readonly Cell[] } {
  const land: Cell[] = [];
  const water: Cell[] = [];
  const keep = (cell: Cell, list = land) => {
    if (cell.length > 0) list.push(cell);
  };
  const size = LAND_END * 1.05;
  const border = (u: number, v: number, angle: number): Corner => ({
    u,
    v,
    line: createLine({ u, v }, angle, null),
    side: 1,
  });
  let rest: Cell = [
    border(-size, -size, 0),
    border(size, -size, Math.PI / 2),
    border(size, size, Math.PI),
    border(-size, size, -Math.PI / 2),
  ];
  const bends = createRiver(random);
  const getBridge = (bend: Bend, kind: StreetKind) =>
    createLine(bend, bend.angle + Math.PI / 2 + (random() - 0.5) * 0.16, kind);

  /** Between two bends the river is straight. Its banks cut the cell in three. */
  const cutBanks = (cell: Cell, from: PlanPoint, to: PlanPoint) => {
    const angle = Math.atan2(to.v - from.v, to.u - from.u);
    const [s, c] = [(Math.sin(angle) * RIVER.width) / 2, (Math.cos(angle) * RIVER.width) / 2];
    const upper = createLine({ u: from.u + s, v: from.v - c }, angle, 1, true);
    const lower = createLine({ u: from.u - s, v: from.v + c }, angle, 1, true);
    const [below, north] = cut(cell, upper);
    const [south, between] = cut(below, lower);
    keep(north);
    keep(south);
    keep(between, water);
  };

  const large = bends.filter(({ isLarge }) => isLarge);
  for (let index = 0; index <= large.length; index += 1) {
    const [before, after] = [large[index - 1], large[index]];
    // To the left of a line that leads to the south lies the west.
    let slab = rest;
    if (after) [slab, rest] = cut(rest, getBridge(after, 3));
    if (slab.length === 0) continue;
    const first = before ? bends.indexOf(before) : 0;
    const last = after ? bends.indexOf(after) : bends.length - 1;
    const [start, stop] = [bends[first], bends[last]];
    if (!start || !stop) continue;
    // Without the boulevards the small bridges would lead to the horizon.
    const angle = Math.atan2(stop.v - start.v, stop.u - start.u);
    let middle = slab;
    for (const sign of [-1, 1] as const) {
      const away = (1_150 + random() * 500) * sign;
      const place = {
        u: (start.u + stop.u) / 2 - Math.sin(angle) * away,
        v: (start.v + stop.v) / 2 + Math.cos(angle) * away,
      };
      const [south, north] = cut(middle, createLine(place, angle + (random() - 0.5) * 0.2, 2));
      keep(sign < 0 ? north : south);
      middle = sign < 0 ? south : north;
    }
    for (let bend = first; bend < last; bend += 1) {
      const [from, to] = [bends[bend], bends[bend + 1]];
      if (!from || !to || middle.length === 0) continue;
      let part = middle;
      if (bend + 1 < last) [part, middle] = cut(middle, getBridge(to, random() < 0.4 ? 2 : 1));
      if (part.length > 0) cutBanks(part, from, to);
    }
  }
  return { land, water };
}

/** The larger the piece of land, the more important is the street that divides it. */
const getKind = (area: number): StreetKind =>
  area > 6e6 ? 3 : area > 1.3e6 ? 2 : area > 9e4 ? 1 : 0;

/** Divides the land. `yield` is a good moment for a pause. */
function* divide(random: () => number): Generator<undefined, readonly Block[]> {
  const towns = createTowns(random);
  const createLine = createLines(random);
  const { land, water } = cutRiver(createLine, random);
  yield;
  const blocks = water.map((cell): Block => ({ cell, use: "water", grain: SMALLEST }));
  const queue = [...land];
  for (let cell = queue.pop(), steps = 0; cell; cell = queue.pop(), steps += 1) {
    if (steps % 150 === 0) yield;
    const { area, u, v } = getShape(cell);
    if (area < 60) continue;
    const box = getBox(cell);
    const grain = getGrain(towns, { u, v });
    const wish = getGrain(towns, { u, v }, box.length / 2) * (0.82 + 0.5 * chance(u, v));
    const inGreen = isGreen(u, v);
    const largestGreen = Math.hypot(u, v) < 2_200 ? 330_000 : 1.4e6;
    if (
      (box.length < wish * 1.75 && area < wish * wish * 1.7) ||
      (inGreen && area < largestGreen)
    ) {
      const isPark = inGreen || (area > 5_000 && chance(u * 0.37, v * 0.91) < 0.05);
      blocks.push({ cell, use: isPark ? "park" : grain > 520 ? "land" : "built", grain });
      continue;
    }
    const kind = getKind(area);
    const share = (random() - 0.5) * 0.24 * box.length;
    const [side, up] = [box.du * u + box.dv * v, box.dv * u - box.du * v];
    // Mostly through the middle of the box, a little towards the heavier end.
    const middle = box.middle * 0.6 + side * 0.4 + share;
    // The farther out, the older the ways, and the less they care for right angles.
    const wobble = (random() - 0.5) * (grain > 300 ? 0.75 : kind > 1 ? 0.24 : 0.1);
    const line = createLine(
      { u: box.du * middle + box.dv * up, v: box.dv * middle - box.du * up },
      Math.atan2(box.dv, box.du) + Math.PI / 2 + wobble,
      kind,
    );
    for (const part of cut(cell, line)) if (part.length > 0) queue.push(part);
  }
  return blocks;
}

/** Nothing in a city is quite straight. Bends the plan so gently that right angles stay right. */
const bend = (u: number, v: number): Point => ({
  x: u + 130 * Math.sin(v / 1_500 + 0.8) + 1_300 * Math.sin(v / 10_500 + 0.5),
  z: v + 240 * Math.sin(u / 1_700 + 2.6) + 1_500 * Math.sin(u / 9_500 + 1.1),
});

interface Placing {
  /** Direction of the plan and what lies under the table. */
  readonly turn: Point;
  readonly middle: Point;
}

/** From the plan to metres around the table. */
function place({ u, v }: PlanPoint, { turn, middle }: Placing): Point {
  const { x, z } = bend(u, v);
  const [dx, dz] = [x - middle.x, z - middle.z];
  return { x: dx * turn.x - dz * turn.z, z: dx * turn.z + dz * turn.x };
}

function getHalfWidth({ line }: Corner, use: Block["use"]): number {
  if (line.kind === null) return 0;
  if (line.isQuay) return use === "water" ? 0 : RIVER.quay;
  return HALF_WIDTHS[line.kind];
}

/** Turns a cell into metres around the table, and its borders into sides of streets. */
function getSides(cell: Cell, use: Block["use"], placing: Placing): readonly Side[] {
  const corners = cell.map((corner) => place(corner, placing));
  const sides = cell.map((corner, index) => {
    const from = corners[index] ?? { x: 0, z: 0 };
    const to = corners[(index + 1) % corners.length] ?? from;
    const next = cell[(index + 1) % cell.length] ?? corner;
    const { line, side } = corner;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const measure = ({ u, v }: PlanPoint) => (u - line.u) * line.du + (v - line.v) * line.dv;
    // Both sides of a street count along the same line. So they know each other's lamps.
    const shift = side === 1 ? 0 : LAMPS.period / 2;
    const t = { x: (to.x - from.x) / (length || 1), z: (to.z - from.z) / (length || 1) };
    return {
      line,
      half: getHalfWidth(corner, use),
      from,
      to,
      t,
      n: { x: -t.z, z: t.x },
      length,
      along: measure(corner) + shift,
      pace: (measure(next) - measure(corner)) / (length || 1),
    };
  });
  // Where the building line of a side meets those of all others.
  return sides.map((side): Side => {
    let [begin, end] = [0, side.length];
    for (const other of sides) {
      if (other === side) continue;
      // Depth behind the other building line, as a straight function of the way along this one.
      const start =
        (side.from.x + side.n.x * side.half - other.from.x) * other.n.x +
        (side.from.z + side.n.z * side.half - other.from.z) * other.n.z -
        other.half;
      const slope = side.t.x * other.n.x + side.t.z * other.n.z;
      if (Math.abs(slope) < 1e-6) {
        if (start < 0) end = -1;
      } else if (slope > 0) begin = Math.max(begin, -start / slope);
      else end = Math.min(end, -start / slope);
    }
    return { ...side, begin, end };
  });
}

/** Where something stands beside a street: `along` from the corner, `across` from its middle. */
const standAt = ({ from, t, n }: Side, along: number, across: number): Point => ({
  x: from.x + t.x * along + n.x * across,
  z: from.z + t.z * along + n.z * across,
});
/** The kind of the street before the point and the hue of its lamps behind it. */
const getTone = ({ line }: Side) => (line.kind ?? 0) + line.hue * 0.98;
const measureAlong = (side: Side, way: number) => side.along + way * side.pace;
/** What whoever stands beside a street has to know about its lamps. */
const getFrame = (side: Side, way: number) =>
  [measureAlong(side, way), side.pace, side.half, getTone(side)] as const;

/** Places the plan so that a house whose street lies to the north stands under the table. */
function findHome(blocks: readonly Block[]): Placing {
  let best = { score: Infinity, x: 0, z: 0, nx: 0, nz: 1 };
  const plain: Placing = { turn: { x: 1, z: 0 }, middle: { x: 0, z: 0 } };
  for (const block of blocks) {
    const { u, v } = getShape(block.cell);
    if (block.use !== "built" || Math.hypot(u, v) > 420) continue;
    for (const side of getSides(block.cell, block.use, plain)) {
      const room = side.end - side.begin;
      if (room < 70 || side.half > HALF_WIDTHS[1] || side.half < 1) continue;
      const { x, z } = standAt(side, (side.begin + side.end) / 2, side.half + HOME.depth / 2);
      const score = Math.hypot(x, z) / 200 + (1 - side.n.z) * 6;
      if (score < best.score) best = { score, x, z, nx: side.n.x, nz: side.n.z };
    }
  }
  // A little askew, because a street right across the picture would look like a stage.
  const wanted = 0.34;
  const angle = wanted - Math.atan2(-best.nx, best.nz);
  return {
    turn: { x: Math.cos(angle), z: Math.sin(angle) },
    middle: { x: best.x, z: best.z },
  };
}

interface Motorway {
  readonly points: readonly Point[];
  /** Metres between two cars near the city. */
  readonly gap: number;
}

/** One ring around the city and five roads to the horizon. They care little about the streets. */
function getMotorways(): readonly Motorway[] {
  const getRing = (angle: number): Point => {
    const away =
      5_400 *
      (1 +
        0.13 * Math.sin(angle * 2 + 1) +
        0.07 * Math.sin(angle * 3 + 0.4) +
        0.03 * Math.sin(angle * 7));
    return { x: Math.cos(angle) * away * 1.12, z: Math.sin(angle) * away };
  };
  const ring = Array.from({ length: 241 }, (_, index) => getRing((index / 240) * Math.PI * 2));
  const roads = [0.35, 1.5, 2.7, 3.9, 5.2].map((start, road): Motorway => {
    let { x, z } = getRing(start);
    const points: Point[] = [{ x, z }];
    for (let way = 0; Math.hypot(x, z) < LAND_END;) {
      const step = 160 + way / 90;
      way += step;
      const angle =
        start + 0.34 * Math.sin(way / 5_300 + road) + 0.12 * Math.sin(way / 1_700 + road);
      x += Math.cos(angle) * step;
      z += Math.sin(angle) * step;
      points.push({ x, z });
    }
    return { points, gap: 34 };
  });
  return [{ points: ring, gap: 20 }, ...roads];
}

/** The Earth is round, and that shows from some kilometres on. */
const getGroundLevel = (x: number, z: number) =>
  STREET_LEVEL - (x * x + z * z) / (2 * EARTH_RADIUS);

/** Nothing may stand in the way of a camera that rises from the table. */
const getHighest = (distance: number) => HOME_HEIGHT + 0.5 + 0.045 * Math.max(0, distance - 14);

/** What is special about a house, added up. A free end has windows and no neighbour. */
export const FLAGS = { street: 1, startsFree: 2, endsFree: 4, shops: 8, table: 16 } as const;
const STANDS_FREE = FLAGS.startsFree + FLAGS.endsFree;

/** Sums up the lamps in the dots of a map and blurs them, as the light of a street spreads. */
class GlowMap {
  private light = new Float32Array(GLOW_MAPS.dots ** 2 * 3);
  private readonly extent: number;

  constructor(extent: number) {
    this.extent = extent;
  }

  add({ x, z }: Point, strength: number, color: Vector): void {
    const { dots } = GLOW_MAPS;
    const across = ((x / this.extent + 1) / 2) * dots - 0.5;
    const down = ((z / this.extent + 1) / 2) * dots - 0.5;
    const [column, row] = [Math.floor(across), Math.floor(down)];
    if (column < 0 || row < 0 || column >= dots - 1 || row >= dots - 1) return;
    const [right, below] = [across - column, down - row];
    // Light for each square metre, so that both maps agree.
    const density = strength / ((this.extent * 2) / dots) ** 2;
    for (const [shiftX, shiftY, share] of [
      [0, 0, (1 - right) * (1 - below)],
      [1, 0, right * (1 - below)],
      [0, 1, (1 - right) * below],
      [1, 1, right * below],
    ] as const) {
      const place = ((row + shiftY) * dots + column + shiftX) * 3;
      for (const axis of [0, 1, 2] as const) {
        this.light[place + axis] = (this.light[place + axis] ?? 0) + density * share * color[axis];
      }
    }
  }

  /** One pass over the rows and one over the columns, each with weights 1, 2 and 1. */
  soften(): void {
    const { dots } = GLOW_MAPS;
    for (const step of [3, dots * 3]) {
      const source = this.light;
      const target = new Float32Array(source.length);
      for (let index = 0; index < source.length; index += 1) {
        const before = source[index - step] ?? 0;
        const after = source[index + step] ?? 0;
        target[index] = ((source[index] ?? 0) * 2 + before + after) / 4;
      }
      this.light = target;
    }
  }

  develop(): Uint8Array {
    const bytes = new Uint8Array(GLOW_MAPS.dots ** 2 * 4);
    for (let index = 0; index < GLOW_MAPS.dots ** 2; index += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const light = this.light[index * 3 + axis] ?? 0;
        bytes[index * 4 + axis] = Math.min(255, Math.round(Math.sqrt(light / GLOW_PEAK) * 255));
      }
    }
    return bytes;
  }
}

/** Collects numbers without knowing how many there will be, and without a copy for each of them. */
class Pile {
  private numbers = new Float32Array(4_096);
  length = 0;

  push(...more: readonly number[]): void {
    if (this.length + more.length > this.numbers.length) {
      const larger = new Float32Array(this.numbers.length * 2);
      larger.set(this.numbers);
      this.numbers = larger;
    }
    for (const value of more) {
      this.numbers[this.length] = value;
      this.length += 1;
    }
  }

  /** The numbers from one place to another, without a copy. */
  get(from = 0, to = this.length): Float32Array {
    return this.numbers.subarray(from, to);
  }
}

/** The strongest light for each square metre that fits into a map. An ordinary lamp counts as 1. */
export const GLOW_PEAK = 0.012;

const LIGHT_NUMBERS = STRIDES.light + 4;
/** A step of about 0.62 of the count, so that neighbours are far apart afterwards. */
function findStep(count: number): number {
  const isShared = (a: number, b: number): boolean => (b === 0 ? a > 1 : isShared(b, a % b));
  let step = Math.max(1, Math.round(count * 0.618));
  while (count > 1 && isShared(count, step)) step += 1;
  return step;
}

/** Where a building stands beside its street, and what it looks like. */
interface Building {
  readonly way: number;
  readonly across: number;
  readonly width: number;
  readonly depth: number;
  /** Up to the roof, and the roof itself. */
  readonly height: number;
  readonly ridge: number;
  /** Where the roof is highest, from 0 at the street to 1 at the back. */
  readonly ridgeAt: number;
  readonly flags: number;
}

/** The city while it is being planned. Knows how each kind of thing is written down. */
class Draft {
  readonly random: () => number;
  readonly river = new Pile();
  readonly ground = new Pile();
  readonly houses = new Pile();
  readonly rows = new Pile();
  readonly boxes = new Pile();
  readonly trees = new Pile();
  /** Place, way and size as in `STRIDES`, and four numbers of colour behind them. */
  readonly nearLights = new Pile();
  readonly farLights = new Pile();
  readonly roads = new Pile();
  readonly nearGlow = new GlowMap(GLOW_MAPS.near);
  readonly farGlow = new GlowMap(GLOW_MAPS.far);
  homeWay: Point = { x: 1, z: 0 };

  constructor(random: () => number) {
    this.random = random;
  }

  addGround(points: readonly Point[], side: Side, surface: number, pile = this.ground): void {
    const { from, t, n, half } = side;
    for (const { x, z } of points) {
      const [dx, dz] = [x - from.x, z - from.z];
      const along = measureAlong(side, dx * t.x + dz * t.z);
      pile.push(x, z, along, dx * n.x + dz * n.z, half, getTone(side), surface, t.x, t.z);
    }
  }

  addBuilding(side: Side, building: Building, pile = this.houses): void {
    const { way, across, width, depth, height, ridge, ridgeAt, flags } = building;
    const { x, z } = standAt(side, way, across);
    pile.push(x, z, side.t.x, side.t.z, width, depth, height, ridge);
    pile.push(ridgeAt, ...getFrame(side, way), this.random(), flags);
  }

  /** `size` is the width along the street, the height and the depth. */
  addBox(side: Side, way: number, across: number, size: Vector, kind: number): void {
    const { x, z } = standAt(side, way, across);
    this.boxes.push(x, STREET_LEVEL, z, side.t.x, side.t.z, ...size);
    this.boxes.push(...getFrame(side, way), kind + this.random() * 0.99);
  }

  addTree(side: Side, way: number, across: number, size: number): void {
    const { x, z } = standAt(side, way, across);
    const distance = Math.hypot(x, z);
    // None on the roof with the table.
    if (distance < 16) return;
    const radius = size * (0.8 + this.random() * 0.5);
    const wanted = radius * (1.5 + this.random() * 0.5) + 1.6;
    const height = Math.min(wanted, getHighest(distance) - radius - 1);
    this.trees.push(x, height, z, radius, this.random());
    this.trees.push(measureAlong(side, way), across, side.half, getTone(side));
  }

  /** A lamp, or with `way` a light that moves along it and needs `1 / pace` seconds for it. */
  addLight(
    { x, z }: Point,
    height: number,
    strength: number,
    color: Vector,
    { way = { x: 0, z: 0 }, pace = 0, size = 0.42, isLamp = true } = {},
  ): void {
    const distance = Math.hypot(x, z);
    if (distance > LAND_END) return;
    const pile = distance < NEAR_LIGHTS_END ? this.nearLights : this.farLights;
    pile.push(x, getGroundLevel(x, z) + height, z, way.x, way.z, pace, strength, size);
    pile.push(...color, isLamp ? 1 : 0);
  }

  /** The light of a lamp on the grass and the leaves around it, where no street shows it. */
  addPool(place: Point, strength: number, color: Vector): void {
    this.addLight(place, 1, strength * 0.0075, color, { size: 10, isLamp: false });
  }

  /** `hue` is -1 for the trail of cars that drive from here to there. */
  addRoad(from: Point, to: Point, shine: number, hue: number): void {
    for (const { x, z } of [from, to]) {
      this.roads.push(x, z, shine, hue, to.x - from.x, to.z - from.z);
    }
  }

  /** Drives from here to there for ever, `speed` metres in a second. */
  addCar(from: Point, to: Point, speed: number): void {
    const way = { x: to.x - from.x, z: to.z - from.z };
    const share = Math.max(1, (Math.hypot(from.x, from.z) / 1_300) ** 0.7);
    const pace = (speed * (0.9 + 0.2 * this.random())) / Math.max(1, Math.hypot(way.x, way.z));
    const strength = (0.5 + this.random() * 0.5) * share;
    this.addLight(from, 0.8, strength, [1, 1, 1], { way, pace, size: 0.3 });
  }
}

/** Street, pavement and what lies between the houses. */
function layGround(draft: Draft, use: Block["use"], sides: readonly Side[]): void {
  const inner: Point[] = [];
  for (const side of sides) {
    const { line, half, from, to, begin, end } = side;
    if (end <= begin) continue;
    const [a, b] = [standAt(side, begin, half), standAt(side, end, half)];
    inner.push(a, b);
    if (line.kind === null || half < 1) continue;
    const surface = line.isQuay ? SURFACES.quay : SURFACES.street;
    draft.addGround([from, to, b, from, b, a], side, surface);
  }
  const [first] = inner;
  const [side] = sides;
  if (!first || !side || use === "water") return;
  const surface = use === "park" ? SURFACES.park : SURFACES.yard;
  for (let corner = 1; corner < inner.length - 1; corner += 1) {
    const [a, b] = [inner[corner], inner[corner + 1]];
    if (!a || !b || Math.hypot(a.x - b.x, a.z - b.z) < 0.01) continue;
    draft.addGround([first, a, b], side, surface);
  }
}

/** Metres to the nearest lamp on this side of the street. */
function measureToLamp(side: Side, way: number): number {
  const { period } = LAMPS;
  const rest = (((measureAlong(side, way) + period / 2) % period) + period) % period;
  return Math.abs(rest - period / 2);
}

/** Trees along the street and parked cars, both only as far as they can be told apart. */
function furnishStreet(draft: Draft, side: Side, distance: number): void {
  const { random } = draft;
  const { half, line, begin, end } = side;
  if (line.kind === null || half < 1) return;
  if (distance < 700 && chance(line.seed, 3) < 0.8) {
    const gap = 13 + chance(line.seed) * 7;
    for (let way = begin + gap * random(); way < end - 2; way += gap * (0.8 + random() * 0.5)) {
      if (measureToLamp(side, way) > 4) draft.addTree(side, way, half - 4.1, 2.9);
    }
  }
  if (line.kind === 3 && side.pace > 0 && distance < 1_100) {
    // One row between the two directions of a large road.
    for (let way = begin + 9; way < end - 6; way += 11 + 6 * random()) {
      draft.addTree(side, way, random(), 3.2);
    }
  }
  if (distance < 230 && line.kind < 3) {
    for (let way = begin + 7; way < end - 8; way += 5.7 + random() * 0.6) {
      if (random() < 0.2) continue;
      const size: Vector = [4.1 + random() * 0.7, 1.4 + random() * 0.3, 1.78];
      draft.addBox(side, way, half - 5.9, size, BOXES.car);
    }
  }
}

function plantPark(draft: Draft, sides: readonly Side[], distance: number): void {
  if (distance > 1_900) return;
  const { random } = draft;
  for (const side of sides) {
    const { half, begin, end, length } = side;
    if (side.line.kind === null || half < 1) continue;
    const room = Math.min(140, length / 2);
    const count = (room * (end - begin)) / (distance < 900 ? 260 : 620);
    for (let index = 0; index < count; index += 1) {
      const way = begin + random() * (end - begin);
      draft.addTree(side, way, half + 3 + random() ** 1.4 * room, 4.6);
    }
  }
}

/** Two ways lead through a park, and most of their lamps are lit. */
function lightPark(draft: Draft, sides: readonly Side[], distance: number): void {
  if (distance > 2_200) return;
  const { random } = draft;
  const color = mixLampColor(0.42);
  const leave = (side: Side) => standAt(side, side.length * (0.3 + 0.4 * random()), side.half);
  for (const [from, to] of [
    [sides[0], sides[2]],
    [sides[1], sides[3] ?? sides[0]],
  ] as const) {
    if (!from || !to || from === to) continue;
    const [a, b] = [leave(from), leave(to)];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const length = Math.hypot(dx, dz);
    const swing = (random() - 0.5) * 0.5;
    for (let way = 18; way < length - 10; way += 38) {
      if (random() < 0.2) continue;
      const share = way / length;
      const aside = swing * Math.sin(share * Math.PI);
      const place = { x: a.x + dx * share - dz * aside, z: a.z + dz * share + dx * aside };
      draft.addLight(place, 4.2, 0.22, color);
      draft.addPool(place, 0.8, color);
    }
  }
}

/** Lamps and traffic. The farther away, the fewer there are, and each stands for several. */
function lightStreet(draft: Draft, side: Side, grain: number, distance: number): void {
  const { random } = draft;
  const { line, half, begin, end, length } = side;
  if (line.kind === null || half < 1 || end - begin < 4) return;
  const isLarge = line.kind === 3;
  // The blocks at the rim of the city are lit here and there, and the land around them never.
  if (chance(line.seed, grain) < (560 - grain) / 280) {
    const color = mixLampColor(line.hue);
    const share = Math.max(1, (distance / 1_500) ** 0.62);
    const street = (0.65 + chance(line.seed, 5) * 0.6) * ([0.6, 0.9, 1.6, 2.1][line.kind] ?? 1);
    const [a, b] = [measureAlong(side, begin), measureAlong(side, end)];
    const last = Math.floor(Math.max(a, b) / LAMPS.period);
    for (let lamp = Math.ceil(Math.min(a, b) / LAMPS.period); lamp <= last; lamp += 1) {
      if (chance(line.seed, lamp) > 1 / share) continue;
      const way = (lamp * LAMPS.period - side.along) / side.pace;
      const place = standAt(side, way, line.isQuay ? 1.6 : half - LAMPS.inset);
      const strength = street * (0.45 + 1.4 * chance(lamp, line.seed) ** 2.2);
      draft.addLight(place, LAMPS.height, strength * share ** 0.8, color);
      draft.nearGlow.add(place, strength * share, color);
      draft.farGlow.add(place, strength * share, color);
    }
    // Once for both sides.
    if (side.pace > 0) {
      const shine = ([0.9, 1.1, 1.5, 2][line.kind] ?? 1) * (0.6 + 0.8 * chance(line.seed, 13));
      draft.addRoad(side.from, side.to, shine, line.hue);
    }
  }
  if (line.kind < 2 || grain > 420) return;
  // Right-hand traffic: whoever drives has the block on the right, and that is the way of `t`.
  const drive = (lane: number) => [standAt(side, 0, lane), standAt(side, length, lane)] as const;
  const shine = (isLarge ? 1.7 : 0.8) * (0.6 + 0.8 * chance(line.seed, 15));
  draft.addRoad(...drive(half * 0.36), shine, -1);
  const gap = (isLarge ? 30 : 52) * Math.max(1, (distance / 1_300) ** 0.8);
  const count = Math.floor(length / gap + random());
  for (let index = 0; index < count; index += 1) {
    const lane = half * (isLarge && random() < 0.5 ? 0.22 : 0.42);
    draft.addCar(...drive(lane), isLarge ? 16 : 12.5);
  }
}

/** What shines between the houses: a yard, a sign, a stair, now and then a sports ground. */
function lightBlock(draft: Draft, middle: Point, grain: number, distance: number): void {
  const { random } = draft;
  // Where no houses are drawn some of their windows still are.
  const count = distance < ROWS_END ? 1 : distance < 6_000 ? 6 : 2;
  for (let turn = 0; turn < count; turn += 1) {
    const isGround = random() < 0.012;
    const place = {
      x: middle.x + (random() - 0.5) * grain * 0.7,
      z: middle.z + (random() - 0.5) * grain * 0.7,
    };
    const strength = isGround ? 9 : 0.12 + 0.5 * random() ** 3;
    const color = mixLampColor(isGround ? 0.95 : 0.15 + 0.8 * random());
    if (distance < 60) continue;
    draft.addLight(place, isGround ? 18 : 4, strength * Math.max(1, distance / 2_500), color);
    if (distance < NEAR_LIGHTS_END) draft.addPool(place, strength, color);
    if (isGround) draft.farGlow.add(place, strength, color);
  }
}

/** Where O lies, seen from a side: metres along it, and behind the front of its houses. */
const measureHome = ({ from, t, n, half }: Side) => ({
  way: -(from.x * t.x + from.z * t.z),
  depth: -(from.x * n.x + from.z * n.z) - half,
});
function hasHome(side: Side): boolean {
  const { way, depth } = measureHome(side);
  return Math.abs(depth - HOME.depth / 2) < 0.5 && way > side.begin && way < side.end;
}

/** Metres between the houses on a side of a block and those on the opposite side. */
const measureYard = (side: Side, area: number, depth: number) =>
  area / Math.max(1, side.length) - side.half * 2 - depth * 2;

/** House by house along one side of a block, from corner to corner. */
function buildSide(draft: Draft, side: Side, next: Side, area: number, seed: number): void {
  const { random } = draft;
  const { half, line, begin, t } = side;
  if (line.kind === null || half < 1) return;
  const isHomeSide = hasHome(side);
  const depth = isHomeSide ? HOME.depth : BLOCK_DEPTH;
  const eaves = 17 + chance(seed, 1) * 4.5;
  const yard = measureYard(side, area, depth);
  const hasShops = (line.kind > 1 || chance(line.seed, 9) < 0.16) && !line.isQuay;
  // A house at the corner belongs to one side only. Where the corner is sharp it is shorter.
  const cosine = t.x * next.t.x + t.z * next.t.z;
  const sine = t.x * next.t.z - t.z * next.t.x;
  const end = side.end - Math.max(0, (depth * -cosine) / Math.max(0.3, sine));

  const addFront = (way: number, width: number, height: number, ridge: number, flags = 0) => {
    const more = (way + width > end - 0.6 ? FLAGS.endsFree : 0) + FLAGS.street + flags;
    const shops = hasShops && random() < 0.8 ? FLAGS.shops : 0;
    const ridgeAt = random() < 0.62 ? 0.24 : 0.5;
    const place = { way, across: half, width, depth };
    draft.addBuilding(side, { ...place, height, ridge, ridgeAt, flags: more + shops });
  };
  const addYard = (way: number, width: number, height: number, ridge: number) => {
    const { x, z } = standAt(side, way + width / 2, half + depth / 2);
    for (const share of Math.hypot(x, z) < 260 ? [0.02, 0.98] : []) {
      if (random() < 0.35) continue;
      const across = half + depth * (0.4 + random() * 0.4);
      const top = height + ridge + 0.25 + random() * 0.5;
      draft.addBox(
        side,
        way + width * share,
        across,
        [0.7, top, 1.2 + random() * 1.4],
        BOXES.chimney,
      );
    }
    // Behind many houses stands another one, lower and without a street.
    const isInside = way > begin + 38 && way + width < side.end - 38;
    if (isInside && yard > 32 && random() < 0.62) {
      const rear = { way, across: half + depth + 13, width, depth: 9.5 };
      const roof = { height: height * 0.86, ridge: ridge * 0.7, ridgeAt: 0.5 };
      draft.addBuilding(side, { ...rear, ...roof, flags: STANDS_FREE });
    }
    if (random() < 0.5) {
      draft.addTree(side, way + width / 2, half + depth + 6 + 3 * random(), 2.6);
    }
    if (area < 7_500 || random() > 0.55) return;
    // A wing into the courtyard, always at the wall to the neighbour.
    const reach = Math.min(7 + random() * 8, yard - 3);
    if (reach < 5) return;
    const at = way + (random() < 0.5 ? 0.02 : width - 6.02);
    const wing = { way: at, across: half + depth, width: 6, depth: reach };
    const roof = { height: height * 0.93, ridge: 0.9, ridgeAt: 0.5 };
    draft.addBuilding(side, { ...wing, ...roof, flags: STANDS_FREE });
  };

  if (end - begin - depth < 9) return;
  if (isHomeSide) draft.homeWay = t;
  const homeStart = measureHome(side).way - HOME.width / 2;
  for (let way = begin + depth; end - way > 0.5;) {
    if (isHomeSide && Math.abs(homeStart - way) < 0.01) {
      addFront(way, HOME.width, HOME_HEIGHT, 0, FLAGS.table);
      way += HOME.width;
      continue;
    }
    const room = (isHomeSide && way < homeStart ? homeStart : end) - way;
    const wanted = 16 + random() * 9;
    const width = room < wanted + 10 ? room : wanted;
    const { x, z } = standAt(side, way + width / 2, half + depth / 2);
    const highest = getHighest(Math.max(0, Math.hypot(x, z) - width / 2));
    const ridge = random() < 0.16 ? 0.4 : 3 + random() * 1.3;
    const height = Math.min(eaves + (random() - 0.5) * 2.4, highest - ridge);
    addFront(way, width, height, ridge);
    addYard(way, width, height, ridge);
    way += width;
  }
}

const findLongest = (sides: readonly [Side, ...Side[]]) =>
  sides.reduce((best, other) => (other.length > best.length ? other : best));

/** Long slabs in the green, taller than everything around them, the highest with a red light. */
function buildSlabs(draft: Draft, side: Side, area: number, seed: number): void {
  const { random } = draft;
  const room = side.end - side.begin;
  const width = Math.min(62, room * 0.6);
  if (width < 24) return;
  const height = (10 + Math.floor(chance(seed, 6) * 9)) * 2.8;
  const last = side.half + measureYard(side, area, 0) - 26;
  for (let across = side.half + 14; across < last; across += 52) {
    const way = side.begin + (room - width) * random();
    const roof = { height, ridge: 0.3, ridgeAt: 0.5 };
    draft.addBuilding(side, { way, across, width, depth: 12, ...roof, flags: STANDS_FREE });
    if (height < 40) continue;
    draft.addLight(standAt(side, way + 3, across + 6), height + 2, 0.5, [1, 0.03, 0.01]);
  }
}

/** One long building for each side of a block, and one or two across the yard. */
function buildRows(draft: Draft, sides: readonly Side[], area: number, seed: number): void {
  const { random } = draft;
  const eaves = 16 + chance(seed, 1) * 6;
  for (const side of sides) {
    const width = side.end - side.begin;
    if (side.line.kind === null || side.half < 1 || width < 14) continue;
    const height = eaves + (random() - 0.5) * 3;
    const flags = FLAGS.street + (side.line.kind > 1 && random() < 0.7 ? FLAGS.shops : 0);
    const roof = { ridge: 3.4, ridgeAt: random() < 0.6 ? 0.24 : 0.5 };
    const place = { way: side.begin, across: side.half, width, depth: BLOCK_DEPTH };
    draft.addBuilding(side, { ...place, height, ...roof, flags }, draft.rows);
  }
  const [first, ...others] = sides;
  if (!first) return;
  const side = findLongest([first, ...others]);
  const yard = measureYard(side, area, BLOCK_DEPTH);
  const count = Math.min(2, Math.floor(yard / 24));
  const room = side.end - side.begin - BLOCK_DEPTH * 2 - 6;
  for (let turn = 1; turn <= count; turn += 1) {
    const width = room * (0.5 + 0.5 * random());
    if (width < 18) return;
    const way = side.begin + BLOCK_DEPTH + 3 + (room - width) * random();
    const across = side.half + BLOCK_DEPTH + (yard * turn) / (count + 1) - 5;
    const roof = { height: eaves * 0.85, ridge: 2.6, ridgeAt: 0.5 };
    draft.addBuilding(side, { way, across, width, depth: 10, ...roof, flags: 0 }, draft.rows);
  }
}

function build(draft: Draft, sides: readonly Side[], area: number, seed: number, distance: number) {
  const [first, ...others] = sides;
  if (!first) return;
  if (distance < HOUSES_END) {
    sides.forEach((side, index) => {
      buildSide(draft, side, sides[index + 1] ?? first, area, seed);
    });
  } else if (distance > 950 && chance(seed, 4) < 0.07) {
    buildSlabs(draft, findLongest([first, ...others]), area, seed);
  } else buildRows(draft, sides, area, seed);
}

function addMotorway(draft: Draft, { points, gap }: Motorway): void {
  const { random } = draft;
  for (const [index, to] of points.entries()) {
    const from = points[index - 1];
    if (!from) continue;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    // To the right of whoever drives from here to there.
    const n = { x: -(to.z - from.z) / length, z: (to.x - from.x) / length };
    const shift = ({ x, z }: Point, by: number) => ({ x: x + n.x * by, z: z + n.z * by });
    draft.addRoad(from, to, 0.5, 0.55);
    draft.addRoad(from, to, 1.5, -1);
    draft.addRoad(shift(to, -9), shift(from, -9), 1.5, -1);
    const distance = Math.hypot(from.x, from.z);
    const count = length / (gap * Math.max(1, (distance / 1_300) ** 0.8));
    for (let car = random(); car < count; car += 0.5) {
      const lane = random() < 0.5 ? 7 : 11;
      if (random() < 0.5) draft.addCar(shift(from, lane), shift(to, lane), 29);
      else draft.addCar(shift(to, -lane), shift(from, -lane), 29);
    }
  }
}

/** The river as one band, painted before the bridges. Its street counts from one bank to the other. */
function addWater(draft: Draft, sides: readonly Side[]): void {
  const quay = sides.find(({ line }) => line.isQuay);
  const [first, ...corners] = sides.map(({ from }) => from);
  if (!quay || !first) return;
  corners.slice(1).forEach((corner, index) => {
    const before = corners[index] ?? first;
    const side = { ...quay, half: RIVER.width };
    draft.addGround([first, before, corner], side, SURFACES.water, draft.river);
  });
}

/** Brings the lights into the form that the graphics card wants, the near ones first. */
function* packLights({
  nearLights,
  farLights,
}: Draft): Generator<undefined, Pick<CityPlan, "lights" | "lightColors" | "nearLights">> {
  const nearCount = nearLights.length / LIGHT_NUMBERS;
  const farCount = farLights.length / LIGHT_NUMBERS;
  const lights = new Float32Array((nearCount + farCount) * STRIDES.light);
  const lightColors = new Uint8Array((nearCount + farCount) * 4);
  const take = (pile: Pile, from: number, to: number) => {
    const start = from * LIGHT_NUMBERS;
    lights.set(pile.get(start, start + STRIDES.light), to * STRIDES.light);
    const color = pile.get(start + STRIDES.light, start + LIGHT_NUMBERS);
    color.forEach((value, index) => {
      lightColors[to * 4 + index] = Math.round(value * 255);
    });
  };
  for (let index = 0; index < nearCount; index += 1) take(nearLights, index, index);
  // Far ones are well mixed, so that a slow device can leave some out everywhere. A step that has no
  // divisor in common with their number meets each of them once.
  const step = findStep(farCount);
  for (let index = 0, from = 0; index < farCount; index += 1) {
    if (index % 6_000 === 0) yield;
    take(farLights, from, nearCount + index);
    from = (from + step) % farCount;
  }
  return { lights, lightColors, nearLights: nearCount };
}

/**
 * Plans the whole city. Always the same one. Works in steps, so that a running film does not stop:
 * whoever calls it may do something else after every `yield`.
 */
export function* planCity(): Generator<undefined, CityPlan> {
  const random = createRandom(29);
  const blocks = yield* divide(random);
  const placing = findHome(blocks);
  const draft = new Draft(random);
  for (const [index, { cell, use, grain }] of blocks.entries()) {
    if (index % 30 === 0) yield;
    const sides = getSides(cell, use, placing);
    if (use === "water") addWater(draft, sides);
    const { area, u, v } = getShape(cell);
    const middle = place({ u, v }, placing);
    const distance = Math.hypot(middle.x, middle.z);
    const isBuilt = use === "built" && area > 2_200;
    for (const side of sides) lightStreet(draft, side, grain, distance);
    if (isBuilt) lightBlock(draft, middle, grain, distance);
    if (use === "park") lightPark(draft, sides, distance);
    if (distance > ROWS_END) continue;
    layGround(draft, use, sides);
    for (const side of sides) furnishStreet(draft, side, distance);
    if (use === "park") plantPark(draft, sides, distance);
    if (isBuilt) build(draft, sides, area, index, distance);
  }
  for (const motorway of getMotorways()) {
    yield;
    addMotorway(draft, motorway);
  }
  const { river, ground, nearGlow, farGlow } = draft;
  for (const map of [nearGlow, farGlow]) {
    for (let turn = 0; turn < 2; turn += 1) {
      yield;
      map.soften();
    }
  }
  const lights = yield* packLights(draft);
  yield;
  const surfaces = new Float32Array(river.length + ground.length);
  surfaces.set(river.get());
  surfaces.set(ground.get(), river.length);
  return {
    ground: surfaces,
    riverCorners: river.length / STRIDES.ground,
    houses: draft.houses.get(),
    rows: draft.rows.get(),
    boxes: draft.boxes.get(),
    trees: draft.trees.get(),
    ...lights,
    roads: draft.roads.get(),
    nearGlow: nearGlow.develop(),
    farGlow: farGlow.develop(),
    homeWay: draft.homeWay,
  };
}
