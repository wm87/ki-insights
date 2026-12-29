import type { Vector } from "../../lib/matrix";
import { createRandom, drawNormal } from "../../lib/random";
import { toDirection, type Place } from "./places";

/** Kilometres. */
const EARTH_RADIUS = 6_371;
/** One degree of a flat map, as long everywhere as it is at the equator. */
const DEGREE = (Math.PI * EARTH_RADIUS) / 180;
/** From corner to corner a flat map measures about so many degrees. Then its longest distance is 1. */
const FLAT_LENGTH = 402;
/** Degrees of the flat map that are as long as one radius of the ball. */
const FLAT_UNIT = FLAT_LENGTH / Math.PI;

/** Neurons between the gap of two points and the distance that the machine makes of it. */
const NEURONS = 8;
/** Two numbers before and one behind each neuron, and a straight line past all of them. */
const CURVE_SIZE = 3 * NEURONS + 2;
/** Everything begins in one small knot. Begun spread out, not one of ten runs found the ball. */
const KNOT_SIZE = 0.05;
/** How far off a place begins if its true place was roughly given away, in radii of the Earth. */
const NEAR = 0.35;
/** Keeps roots and divisors away from zero. */
const TINY = 1e-9;

const MOMENTUM = 0.9;
const MEMORY = 0.99;
/** The curve learns more slowly than the places, or it would run away from them. */
const CURVE_RATE = 0.3;

export type DistanceKind = "globe" | "flat";

/** How long and how quickly a machine learns. */
export interface Schedule {
  readonly steps: number;
  readonly rate: number;
}

export const FROM_KNOT: Schedule = { steps: 1_000, rate: 0.05 };
export const FROM_NEAR: Schedule = { steps: 1_500, rate: 0.02 };
/**
 * After somebody has moved a place. With an even rate of 0.01 one start of the half set still had
 * Berlin 900 km away at the end. From the opposite point nothing says in which direction to leave.
 */
export const FROM_ELSEWHERE: Schedule = { steps: 400, rate: 0.02 };

/** Large steps at first, then ever smaller ones, down to a hundredth. */
export function getRate(step: number, { steps, rate }: Schedule): number {
  const start = steps * 0.4;
  if (step < start) return rate;
  return rate * (0.51 + 0.5 * Math.cos((Math.PI * (step - start)) / (steps - start)));
}

/** With a typical error above this one, in kilometres, a run has got stuck. */
export const LARGEST_GOOD_ERROR = 400;

/**
 * How the points lie compared with the true Earth. Only for turning the picture and for measuring:
 * nothing of it ever goes back into the learning.
 */
export interface EarthFit {
  /** Kilometres between the place found and the true one, for the middle one of all places. */
  readonly median: number;
  readonly worst: number;
  /** For distances a mirrored Earth is as good as ours. */
  readonly isMirrored: boolean;
  /**
   * Turns the points so that the north is above, row by row. Never mirrors: a mirrored Earth stays
   * one, with Africa in front and its west on the right.
   */
  readonly rotation: readonly number[];
  readonly centre: Vector;
  readonly radius: number;
  /** Kilometres for every place. */
  readonly errors: Float32Array;
}

export interface EarthNetOptions {
  readonly places: readonly Place[];
  /** Known distances per place. */
  readonly perPlace: 40 | 10;
  /** Distances that are compared in one step. */
  readonly batch: number;
  readonly seed: number;
  readonly kind: DistanceKind;
  /** Whether every place begins roughly where it belongs. */
  readonly beginsNear?: boolean;
}

/** What Adam remembers of every number. */
interface Memory {
  readonly mean: Float32Array;
  readonly square: Float32Array;
}

const createMemory = (size: number): Memory => ({
  mean: new Float32Array(size),
  square: new Float32Array(size),
});

/** Where the places truly are, three numbers each: on a ball of radius 1 or on a sheet at z = 0. */
function listTruth(places: readonly Place[], kind: DistanceKind): Float64Array {
  const truth = new Float64Array(3 * places.length);
  places.forEach(({ longitude, latitude }, place) => {
    truth.set(
      kind === "flat"
        ? [longitude / FLAT_UNIT, latitude / FLAT_UNIT, 0]
        : toDirection(longitude, latitude),
      3 * place,
    );
  });
  return truth;
}

/** The true distance between two places, where 1 is the longest that there is. */
function measureTruth(truth: Float64Array, from: number, to: number, kind: DistanceKind): number {
  const [a, b] = [readPoint(truth, from), readPoint(truth, to)];
  return kind === "flat"
    ? Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.PI
    : Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / Math.PI;
}

/**
 * Three free numbers for each place and a very small network with 26 numbers, which turns the gap
 * between two points into a distance. It is only told how far apart some pairs of places are.
 */
export class EarthNet {
  /** Three numbers per place, in a space that nobody has explained to it. */
  readonly positions: Float64Array;
  /** Two places per known distance. The first pair is Berlin and Rome, the example in the text. */
  readonly pairs: Uint16Array;
  /** What it was told, 1 is the longest distance. */
  readonly distances: Float32Array;

  /** Known distances that are compared in one step. */
  readonly batch: number;

  private readonly kind: DistanceKind;
  private readonly truth: Float64Array;
  /** Weights, thresholds and strengths of the neurons, then height and slope of the straight line. */
  private readonly curve = new Float64Array(CURVE_SIZE);
  private readonly pull: Float64Array;
  private readonly curvePull = new Float64Array(CURVE_SIZE);
  private readonly memory: Memory;
  private readonly curveMemory = createMemory(CURVE_SIZE);
  private readonly answers = new Float64Array(NEURONS);
  private readonly slopes = new Float64Array(NEURONS);
  private meanShare = 1;
  private squareShare = 1;
  private next = 0;

  constructor({ places, perPlace, batch, seed, kind, beginsNear = false }: EarthNetOptions) {
    const random = createRandom(seed);
    const count = places.length;
    this.kind = kind;
    this.truth = listTruth(places, kind);
    this.positions = Float64Array.from({ length: 3 * count }, () => drawNormal(random) * KNOT_SIZE);
    for (let neuron = 0; neuron < NEURONS; neuron += 1) {
      this.curve[neuron] = 0.5 + random();
      this.curve[NEURONS + neuron] = -1.5 + 2 * random();
      this.curve[2 * NEURONS + neuron] = (Math.abs(drawNormal(random)) / NEURONS) * 1.2;
    }
    // Without the straight line four of ten runs fail: the neurons go flat for places that are far
    // away, and then nothing brings them back.
    this.curve[CURVE_SIZE - 1] = 0.2;
    this.pull = new Float64Array(3 * count);
    this.memory = createMemory(3 * count);

    const known = (perPlace * count) / 2;
    this.batch = Math.min(batch, known);
    this.pairs = new Uint16Array(2 * known);
    this.distances = new Float32Array(known);
    for (let pair = 0; pair < known; pair += 1) {
      const from = pair % count;
      const rolled = Math.floor(random() * count);
      const to = pair === 0 ? 1 : rolled === from ? (rolled + 1) % count : rolled;
      this.pairs[2 * pair] = from;
      this.pairs[2 * pair + 1] = to;
      this.distances[pair] = measureTruth(this.truth, from, to, kind);
    }
    if (beginsNear) {
      this.positions.forEach((_, index) => {
        this.positions[index] = (this.truth[index] ?? 0) + (random() * 2 - 1) * NEAR;
      });
    }
  }

  /** How many numbers it can move. */
  get size(): number {
    return this.positions.length + CURVE_SIZE;
  }

  /** What the machine takes for the distance between two places. */
  estimate(from: number, to: number): number {
    const { positions, curve } = this;
    const [a, b] = [readPoint(positions, from), readPoint(positions, to)];
    const gap = Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + TINY);
    let answer = (curve[CURVE_SIZE - 2] ?? 0) + (curve[CURVE_SIZE - 1] ?? 0) * gap;
    for (let neuron = 0; neuron < NEURONS; neuron += 1) {
      const input = (curve[neuron] ?? 0) * gap + (curve[NEURONS + neuron] ?? 0);
      answer += ((curve[2 * NEURONS + neuron] ?? 0) * input) / Math.sqrt(1 + input * input);
    }
    return answer;
  }

  /**
   * Compares the next known distances with its own answers and moves every number a little against the
   * error. Returns the mean of the squared errors.
   */
  step(rate: number): number {
    const { positions, pairs, distances, curve, pull, curvePull, answers, slopes, batch } = this;
    const known = distances.length;
    const share = 2 / batch;
    let loss = 0;
    pull.fill(0);
    curvePull.fill(0);
    for (let index = 0; index < batch; index += 1) {
      const pair = (this.next + index) % known;
      const from = 3 * (pairs[2 * pair] ?? 0);
      const to = 3 * (pairs[2 * pair + 1] ?? 0);
      const x = (positions[from] ?? 0) - (positions[to] ?? 0);
      const y = (positions[from + 1] ?? 0) - (positions[to + 1] ?? 0);
      const z = (positions[from + 2] ?? 0) - (positions[to + 2] ?? 0);
      const gap = Math.sqrt(x * x + y * y + z * z + TINY);

      const slope = curve[CURVE_SIZE - 1] ?? 0;
      let answer = (curve[CURVE_SIZE - 2] ?? 0) + slope * gap;
      for (let neuron = 0; neuron < NEURONS; neuron += 1) {
        const input = (curve[neuron] ?? 0) * gap + (curve[NEURONS + neuron] ?? 0);
        const flatness = 1 / Math.sqrt(1 + input * input);
        const output = input * flatness;
        slopes[neuron] = flatness;
        answers[neuron] = output;
        answer += (curve[2 * NEURONS + neuron] ?? 0) * output;
      }

      const error = answer - (distances[pair] ?? 0);
      loss += error * error;
      const force = error * share;
      curvePull[CURVE_SIZE - 2] = (curvePull[CURVE_SIZE - 2] ?? 0) + force;
      curvePull[CURVE_SIZE - 1] = (curvePull[CURVE_SIZE - 1] ?? 0) + force * gap;
      let gapForce = force * slope;
      for (let neuron = 0; neuron < NEURONS; neuron += 1) {
        const strength = 2 * NEURONS + neuron;
        const flatness = slopes[neuron] ?? 0;
        curvePull[strength] = (curvePull[strength] ?? 0) + force * (answers[neuron] ?? 0);
        const inner = force * (curve[strength] ?? 0) * flatness * flatness * flatness;
        curvePull[neuron] = (curvePull[neuron] ?? 0) + inner * gap;
        curvePull[NEURONS + neuron] = (curvePull[NEURONS + neuron] ?? 0) + inner;
        gapForce += inner * (curve[neuron] ?? 0);
      }

      const perLength = gapForce / gap;
      const forceX = perLength * x;
      const forceY = perLength * y;
      const forceZ = perLength * z;
      pull[from] = (pull[from] ?? 0) + forceX;
      pull[from + 1] = (pull[from + 1] ?? 0) + forceY;
      pull[from + 2] = (pull[from + 2] ?? 0) + forceZ;
      pull[to] = (pull[to] ?? 0) - forceX;
      pull[to + 1] = (pull[to + 1] ?? 0) - forceY;
      pull[to + 2] = (pull[to + 2] ?? 0) - forceZ;
    }
    this.next = (this.next + batch) % known;
    this.meanShare *= MOMENTUM;
    this.squareShare *= MEMORY;
    const reach = rate / (1 - this.meanShare);
    const correction = 1 / (1 - this.squareShare);
    move(positions, pull, this.memory, reach, correction);
    move(curve, curvePull, this.curveMemory, reach * CURVE_RATE, correction);
    return loss / batch;
  }

  /**
   * Plus, minus, times, divided and root. Per pair 30 and 20 per neuron, 13 for every number that
   * moves, and 9 for the whole step. A test counts them one by one.
   */
  countOperationsPerStep(): number {
    return this.batch * (30 + 20 * NEURONS) + 13 * this.size + 9;
  }

  /** Somebody puts a place elsewhere. It forgets where it was heading. */
  moveTo(place: number, position: Vector): void {
    this.positions.set(position, 3 * place);
    this.memory.mean.fill(0, 3 * place, 3 * place + 3);
    this.memory.square.fill(0, 3 * place, 3 * place + 3);
  }

  measure(): EarthFit {
    return this.kind === "flat"
      ? fitSheet(this.positions, this.truth)
      : fitBall(this.positions, this.truth);
  }
}

/** One step of Adam (Kingma, Ba 2014): every number moves about as far, however large its error. */
function move(
  numbers: Float64Array,
  pull: Float64Array,
  { mean, square }: Memory,
  reach: number,
  correction: number,
): void {
  const [newMeanShare, newSquareShare] = [1 - MOMENTUM, 1 - MEMORY];
  for (let index = 0; index < numbers.length; index += 1) {
    const force = pull[index] ?? 0;
    const newMean = MOMENTUM * (mean[index] ?? 0) + newMeanShare * force;
    const newSquare = MEMORY * (square[index] ?? 0) + newSquareShare * force * force;
    mean[index] = newMean;
    square[index] = newSquare;
    numbers[index] =
      (numbers[index] ?? 0) - (reach * newMean) / (Math.sqrt(newSquare * correction) + 1e-8);
  }
}

/** Three rows of three numbers. */
type Turn = readonly [Vector, Vector, Vector];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const apply = ([x, y, z]: Turn, point: Vector): Vector => [
  dot(x, point),
  dot(y, point),
  dot(z, point),
];
const getVolume = ([x, y, z]: Turn) => dot(x, cross(y, z));

const readPoint = (points: Float64Array, place: number): Vector => [
  points[3 * place] ?? 0,
  points[3 * place + 1] ?? 0,
  points[3 * place + 2] ?? 0,
];

/** The turn, mirrored or not, that comes nearest to nine numbers (polar decomposition). */
function findTurn(start: Turn): Turn {
  let turn = start;
  for (let round = 0; round < 60; round += 1) {
    const [x, y, z] = turn;
    const volume = getVolume(turn) || 1e-30;
    // Half of itself and half of the transposed inverse, whose rows are these products.
    const mix = (row: Vector, other: Vector): Vector => [
      (row[0] + other[0] / volume) / 2,
      (row[1] + other[1] / volume) / 2,
      (row[2] + other[2] / volume) / 2,
    ];
    turn = [mix(x, cross(y, z)), mix(y, cross(z, x)), mix(z, cross(x, y))];
  }
  return turn;
}

/** Sum over all places of the true point times the one found, for `findTurn`. */
function correlate(positions: Float64Array, centre: Vector, truth: Float64Array): Turn {
  const sums = new Float64Array(9);
  for (let index = 0; index < positions.length; index += 1) {
    const column = index % 3;
    const found = (positions[index] ?? 0) - (centre[column] ?? 0);
    for (let row = 0; row < 3; row += 1) {
      const place = 3 * row + column;
      sums[place] = (sums[place] ?? 0) + found * (truth[index - column + row] ?? 0);
    }
  }
  const scale = 3 / positions.length;
  const mean = sums.map((sum) => sum * scale);
  return [readPoint(mean, 0), readPoint(mean, 1), readPoint(mean, 2)];
}

/** Kilometres between each place and its true one. */
const measureErrors = (count: number, measure: (place: number) => number) => {
  const errors = Float32Array.from({ length: count }, (_, place) => measure(place));
  const sorted = Float32Array.from(errors).sort();
  return { errors, median: sorted[count >> 1] ?? 0, worst: sorted[count - 1] ?? 0 };
};

/** Solves four equations with four unknowns, after Gauss. The fifth column is the right side. */
function solve(rows: Float64Array[]): readonly number[] {
  for (let column = 0; column < rows.length; column += 1) {
    const getSize = (row: Float64Array | undefined) => Math.abs(row?.[column] ?? 0);
    let best = column;
    for (let row = column + 1; row < rows.length; row += 1) {
      if (getSize(rows[row]) > getSize(rows[best])) best = row;
    }
    const pivot = rows[best];
    const other = rows[column];
    if (!pivot || !other) return [];
    [rows[column], rows[best]] = [pivot, other];
    for (const row of rows) {
      if (row === pivot) continue;
      const share = (row[column] ?? 0) / ((pivot[column] ?? 0) || TINY);
      pivot.forEach((value, index) => {
        row[index] = (row[index] ?? 0) - share * value;
      });
    }
  }
  return rows.map((row, index) => (row[rows.length] ?? 0) / ((row[index] ?? 0) || TINY));
}

/** The ball that comes nearest to all points. Their mean would not do, land is not everywhere. */
function findBall(positions: Float64Array): Pick<EarthFit, "centre" | "radius"> {
  const rows = [0, 1, 2, 3].map(() => new Float64Array(5));
  for (let place = 0; place < positions.length / 3; place += 1) {
    const point = readPoint(positions, place);
    const parts = [2 * point[0], 2 * point[1], 2 * point[2], 1, dot(point, point)];
    for (let row = 0; row < 4; row += 1) {
      const sums = rows[row];
      if (!sums) continue;
      for (let column = 0; column < 5; column += 1) {
        sums[column] = (sums[column] ?? 0) + (parts[row] ?? 0) * (parts[column] ?? 0);
      }
    }
  }
  const [x = 0, y = 0, z = 0, rest = 0] = solve(rows);
  const centre: Vector = [x, y, z];
  return { centre, radius: Math.sqrt(Math.max(TINY, rest + dot(centre, centre))) };
}

/** Longitude 15. Where a mirrored Earth is held against the mirror, so that Africa stays in front. */
const FRONT = Math.PI / 12;
const ACROSS: Vector = [Math.cos(FRONT), 0, -Math.sin(FRONT)];

/** Like holding a mirrored Earth against a mirror: what remains is a mere turn. */
function mirror(turn: Turn): Turn {
  const [x, y, z] = turn;
  const seen: Vector = [0, 1, 2].map(
    (column) =>
      ACROSS[0] * (x[column] ?? 0) + ACROSS[1] * (y[column] ?? 0) + ACROSS[2] * (z[column] ?? 0),
  ) as unknown as Vector;
  const flip = (row: Vector, share: number): Vector => [
    row[0] - 2 * share * seen[0],
    row[1] - 2 * share * seen[1],
    row[2] - 2 * share * seen[2],
  ];
  return [flip(x, ACROSS[0]), flip(y, ACROSS[1]), flip(z, ACROSS[2])];
}

function fitBall(positions: Float64Array, truth: Float64Array): EarthFit {
  const { centre, radius } = findBall(positions);
  const turn = findTurn(correlate(positions, centre, truth));
  const isMirrored = getVolume(turn) < 0;
  const errors = measureErrors(positions.length / 3, (place) => {
    const found = apply(turn, minus(readPoint(positions, place), centre));
    const cosine = dot(found, readPoint(truth, place)) / (Math.hypot(...found) || TINY);
    return Math.acos(Math.min(1, Math.max(-1, cosine))) * EARTH_RADIUS;
  });
  const rotation = (isMirrored ? mirror(turn) : turn).flat();
  return { ...errors, isMirrored, rotation, centre, radius };
}

function findMean(points: Float64Array): Vector {
  const sum = [0, 0, 0];
  points.forEach((value, index) => {
    sum[index % 3] = (sum[index % 3] ?? 0) + (3 * value) / points.length;
  });
  const [x = 0, y = 0, z = 0] = sum;
  return [x, y, z];
}

/** The same for a flat map. A sheet can be turned over, so it is never mirrored. */
function fitSheet(positions: Float64Array, truth: Float64Array): EarthFit {
  const [centre, middle] = [findMean(positions), findMean(truth)];
  const around = truth.map((value, index) => value - (middle[index % 3] ?? 0));
  const [east, north] = correlate(positions, centre, around);
  const turn = findTurn([east, north, cross(east, north)]);
  let [found, wanted] = [0, 0];
  for (let place = 0; place < positions.length / 3; place += 1) {
    const goal = readPoint(around, place);
    const point = minus(readPoint(positions, place), centre);
    found += dot(point, point);
    wanted += dot(goal, goal);
  }
  // Both as wide as each other. Measured by how well they fit, a knot would count as tiny, and its
  // errors would be larger than the whole map.
  const radius = Math.max(TINY, Math.sqrt(found / wanted));
  const errors = measureErrors(positions.length / 3, (place) => {
    const [x, y, z] = apply(turn, minus(readPoint(positions, place), centre));
    const [goalX, goalY] = readPoint(around, place);
    return Math.hypot(x / radius - goalX, y / radius - goalY, z / radius) * FLAT_UNIT * DEGREE;
  });
  // From the middle of all land to the middle of the map, which belongs in the middle of the picture.
  const [x, y] = turn;
  const back = (axis: 0 | 1 | 2) =>
    centre[axis] - radius * (x[axis] * middle[0] + y[axis] * middle[1]);
  return {
    ...errors,
    isMirrored: false,
    rotation: turn.flat(),
    centre: [back(0), back(1), back(2)],
    radius,
  };
}
