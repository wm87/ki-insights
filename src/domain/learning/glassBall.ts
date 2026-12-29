import type { Vector } from "../../lib/matrix";
import { RETINA, RETINA_PITCH } from "./digits";

/**
 * The shape of the glass ball: 162 cells like on a football. By a law of geometry exactly twelve of
 * them have five sides. Two of those are the poles, the other ten carry the digits 0 to 9, and the
 * 150 cells with six sides are the windows, the neurons of the network. Everything here follows from
 * the shape alone, so nobody has to store it.
 */
export const WINDOW_COUNT = 150;
export const ANSWER_COUNT = 10;
/** The cells come in this order: a pole, the answers 0 to 9, the other pole, the windows. */
const FIRST_ANSWER = 1;
const FIRST_WINDOW = 12;
export const CELL_COUNT = FIRST_WINDOW + WINDOW_COUNT;

/** So many cells lie on the way from one five-sided cell to the next, plus one. */
const DIVISIONS = 4;
const SMOOTHING_ROUNDS = 60;

/** The numbers of a window leave a narrow rim of its pane free. */
export const PANE_FILL = 0.96;

export interface Cell {
  /** Of length 1, from the middle of the ball. */
  readonly direction: Vector;
  /** Directions of length 1 along the surface: to the right and up, for somebody outside. */
  readonly right: Vector;
  readonly up: Vector;
  /** Radius of the round pane, measured on the plane that touches the ball at `direction`. */
  readonly radius: number;
  /** Five or six cells, the nearest first. */
  readonly neighbours: readonly number[];
}

export const getAnswerCell = (digit: number): number => FIRST_ANSWER + digit;
export const getWindowCell = (window: number): number => FIRST_WINDOW + window;

/** What a cell stands for, `null` for the two poles. */
export function getMeaning(
  cell: number,
): { readonly kind: "window" | "answer"; readonly index: number } | null {
  if (cell >= FIRST_WINDOW) return { kind: "window", index: cell - FIRST_WINDOW };
  const digit = cell - FIRST_ANSWER;
  return digit >= 0 && digit < ANSWER_COUNT ? { kind: "answer", index: digit } : null;
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function normalize([x, y, z]: Vector): Vector {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}
/** `parts` of three points on the ball, brought back to its surface. */
const blend = (points: readonly Vector[], parts: readonly number[]): Vector => {
  const sum = (axis: 0 | 1 | 2) =>
    points.reduce((total, point, index) => total + point[axis] * (parts[index] ?? 0), 0);
  return normalize([sum(0), sum(1), sum(2)]);
};

/** The twelve corners of a solid with twenty equal triangles, one of them on top. */
function createCorners(): readonly Vector[] {
  const height = Math.atan(0.5);
  const createRing = (side: 1 | -1, shift: number) =>
    Array.from({ length: 5 }, (_, index): Vector => {
      const angle = ((index + shift) * 2 * Math.PI) / 5;
      return [
        Math.cos(height) * Math.sin(angle),
        side * Math.sin(height),
        Math.cos(height) * Math.cos(angle),
      ];
    });
  return [[0, 1, 0], ...createRing(1, 0), ...createRing(-1, 0.5), [0, -1, 0]];
}

/** Every triangle is divided into smaller ones, and every corner of those becomes a cell. */
function createDirections(): Vector[] {
  const corners = createCorners();
  const directions: Vector[] = [...corners];
  const add = (direction: Vector) => {
    if (directions.every((other) => dot(direction, other) <= 1 - 1e-7)) directions.push(direction);
  };
  const areNeighbours = (a: Vector, b: Vector) => Math.abs(dot(a, b) - Math.sqrt(0.2)) < 0.01;
  corners.forEach((a, first) => {
    corners.slice(first + 1).forEach((b, offset) => {
      if (!areNeighbours(a, b)) return;
      for (const c of corners.slice(first + offset + 2)) {
        if (!areNeighbours(b, c) || !areNeighbours(a, c)) continue;
        for (let i = 0; i <= DIVISIONS; i += 1) {
          for (let j = 0; j <= DIVISIONS - i; j += 1) {
            add(blend([a, b, c], [i, j, DIVISIONS - i - j]));
          }
        }
      }
    });
  });
  return directions;
}

function createCells(): readonly Cell[] {
  const directions = createDirections();
  const neighbours = directions.map((direction, cell) =>
    directions
      .map((other, index) => [dot(direction, other), index] as const)
      .filter(([, index]) => index !== cell)
      .sort(([near], [far]) => far - near)
      .slice(0, cell < FIRST_WINDOW ? 5 : 6)
      .map(([, index]) => index),
  );
  // Every window moves towards the middle of its neighbours, until all have about the same room.
  for (let round = 0; round < SMOOTHING_ROUNDS; round += 1) {
    for (let cell = FIRST_WINDOW; cell < directions.length; cell += 1) {
      const own = directions[cell];
      if (!own) continue;
      const others = (neighbours[cell] ?? []).map((index) => directions[index] ?? own);
      const sum = (axis: 0 | 1 | 2) => others.reduce((total, other) => total + other[axis], 0) / 6;
      directions[cell] = normalize([
        own[0] * 0.6 + sum(0) * 0.4,
        own[1] * 0.6 + sum(1) * 0.4,
        own[2] * 0.6 + sum(2) * 0.4,
      ]);
    }
  }
  return directions.map((direction, cell) => {
    const right = normalize(
      cross(Math.abs(direction[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0], direction),
    );
    const near = neighbours[cell] ?? [];
    const angles = near.map((index) =>
      Math.acos(Math.min(1, dot(direction, directions[index] ?? direction))),
    );
    return {
      direction,
      right,
      up: cross(direction, right),
      radius: 0.93 * Math.sin(Math.min(...angles) / 2),
      neighbours: near,
    };
  });
}

export const CELLS: readonly Cell[] = createCells();

/** For every window its neighbours that are windows too. */
export const WINDOW_NEIGHBOURS: readonly (readonly number[])[] = CELLS.slice(FIRST_WINDOW).map(
  ({ neighbours }) =>
    neighbours.filter((cell) => cell >= FIRST_WINDOW).map((cell) => cell - FIRST_WINDOW),
);

const getAngle = (a: number, b: number) => {
  const [from, to] = [CELLS[a]?.direction, CELLS[b]?.direction];
  return from && to ? Math.acos(Math.min(1, Math.max(-1, dot(from, to)))) : 0;
};

/** The digit whose answer is nearest to a window. */
export const NEAREST_ANSWER: Uint8Array = Uint8Array.from({ length: WINDOW_COUNT }, (_, window) => {
  const ways = Array.from({ length: ANSWER_COUNT }, (_answer, digit) =>
    getAngle(getAnswerCell(digit), getWindowCell(window)),
  );
  return ways.indexOf(Math.min(...ways));
});

/**
 * What a wire costs, answer by answer with 150 windows each: the squared angle that it spans, minus
 * that of the shortest wire of the same window. So a window can always reach its nearest answer for
 * nothing.
 */
export const WIRE_PRICES: Float32Array = Float32Array.from(
  { length: ANSWER_COUNT * WINDOW_COUNT },
  (_, wire) => {
    const [digit, window] = [Math.floor(wire / WINDOW_COUNT), wire % WINDOW_COUNT];
    const cell = getWindowCell(window);
    const nearest = getAngle(getAnswerCell(NEAREST_ANSWER[window] ?? 0), cell);
    return getAngle(getAnswerCell(digit), cell) ** 2 - nearest ** 2;
  },
);

/** The cell in a direction. It need not be of length 1. */
export function findCell(direction: Vector): number {
  let best = 0;
  let most = -Infinity;
  CELLS.forEach((cell, index) => {
    const share = dot(cell.direction, direction);
    if (share <= most) return;
    most = share;
    best = index;
  });
  return best;
}

/** The hollow in the middle, where the first moment of the training lies. The finished ball has 1. */
export const CORE_RADIUS = 0.4;

/** The piece that is taken out of the upper half of the ball, bounded by three planes. */
export interface Opening {
  /** Two level directions of length 1 at right angles: towards the visitor, and to his right. */
  readonly forward: Vector;
  readonly right: Vector;
  /** Tangents of the angles that are open on the left and on the right of `forward`. */
  readonly sides: readonly [left: number, right: number];
}

export const createOpening = (azimuth: number, sides: Opening["sides"]): Opening => ({
  forward: [Math.sin(azimuth), 0, Math.cos(azimuth)],
  right: [Math.cos(azimuth), 0, -Math.sin(azimuth)],
  sides,
});

/**
 * The three faces of the cut: the floor, the left and the right one. All go through the middle, so
 * their normals say everything. They point into the opening.
 */
export function getFaces({ forward, right, sides }: Opening): readonly [Vector, Vector, Vector] {
  const lean = (side: number, sign: 1 | -1): Vector =>
    normalize([forward[0] * side + right[0] * sign, 0, forward[2] * side + right[2] * sign]);
  return [[0, 1, 0], lean(sides[0], 1), lean(sides[1], -1)];
}

/** Whether a place belongs to the piece that was taken out. */
export function isOpened(place: Vector, { forward, right, sides: [left, far] }: Opening): boolean {
  const ahead = dot(place, forward);
  const aside = dot(place, right);
  return far > 0 && place[1] > 0 && aside > -left * ahead && aside < far * ahead;
}

export interface GlassHit {
  /** Where a look first meets glass: outside, on a face of the cut, or in the hollow. */
  readonly kind: "surface" | "face" | "hollow";
  readonly place: Vector;
  readonly normal: Vector;
}

/**
 * Follows a look from the eye into the ball. The shader of the ball does the same with the same
 * numbers, this is for pointing and for devices that draw without a graphics card.
 */
export function traceBall(
  eye: Vector,
  look: Vector,
  radius: number,
  opening: Opening | null,
): GlassHit | null {
  const at = (way: number): Vector => [
    eye[0] + look[0] * way,
    eye[1] + look[1] * way,
    eye[2] + look[2] * way,
  ];
  const middle = -dot(eye, look);
  const miss = dot(eye, eye) - middle * middle;
  const inside = radius * radius - miss;
  if (inside <= 0) return null;
  const depth = Math.sqrt(inside);
  const surface = at(middle - depth);
  if (!opening || !isOpened(surface, opening)) {
    return { kind: "surface", place: surface, normal: normalize(surface) };
  }
  let first = Infinity;
  let normal: Vector = [0, 1, 0];
  for (const side of getFaces(opening)) {
    const towards = dot(look, side);
    const leaving = -dot(eye, side) / towards;
    if (towards >= 0 || leaving >= first) continue;
    first = leaving;
    normal = side;
  }
  const hollow = CORE_RADIUS ** 2 - miss;
  const beyond = hollow > 0 ? middle + Math.sqrt(hollow) : 0;
  const face = at(first);
  if (first < beyond && dot(face, face) < CORE_RADIUS ** 2) {
    const wall = at(beyond);
    if (isOpened(wall, opening)) return null;
    const [x, y, z] = normalize(wall);
    return { kind: "hollow", place: wall, normal: [-x, -y, -z] };
  }
  return first > middle + depth ? null : { kind: "face", place: face, normal };
}

/** Which of the 301 numbers of a window lies at a place, `null` beside its round pane. */
export function findPlace(cell: number, place: Vector): number | null {
  const pane = CELLS[cell];
  if (!pane) return null;
  const length = Math.hypot(...place);
  const x = dot(place, pane.right) / length / pane.radius / PANE_FILL;
  const y = dot(place, pane.up) / length / pane.radius / PANE_FILL;
  let nearest: number | null = null;
  let least = RETINA_PITCH ** 2;
  RETINA.forEach((spot, index) => {
    const miss = (spot[0] - x) ** 2 + (spot[1] - y) ** 2;
    if (miss >= least) return;
    least = miss;
    nearest = index;
  });
  return nearest;
}
