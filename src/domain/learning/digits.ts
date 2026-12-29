import { createRandom, drawNormal } from "../../lib/random";

type Point = readonly [x: number, y: number];
type Line = readonly Point[];
type Form = readonly Line[];

/** Pictures of digits, one after the other, and which digit each one shows. */
export interface Digits {
  /** `count` times `RETINA_SIZE` numbers from 0, the dark ground, to 1, full light. */
  readonly pictures: Float32Array;
  readonly answers: Uint8Array;
  readonly count: number;
}

/** So many steps of the raster fit between the middle of the picture and its edge. */
const RASTER_RADIUS = 9.05;

/**
 * The places that a picture consists of: a raster like a honeycomb inside a disc of radius 1, y up.
 * The windows of the glass ball have the same raster, because each of their numbers belongs to one
 * of these places.
 */
export const RETINA: readonly Point[] = createRetina();
export const RETINA_SIZE = RETINA.length;
/** Distance between two neighbours on the retina. */
export const RETINA_PITCH = 1 / RASTER_RADIUS;

/** The same places in one row, for long calculations. */
const RETINA_ROW = Float64Array.from(RETINA.flat());

function createRetina(): readonly Point[] {
  const points: Point[] = [];
  const reach = Math.ceil(RASTER_RADIUS / (Math.sqrt(3) / 2));
  for (let row = -reach; row <= reach; row += 1) {
    for (let column = -reach; column <= reach; column += 1) {
      const x = column + (row % 2 === 0 ? 0 : 0.5);
      const y = (row * Math.sqrt(3)) / 2;
      if (x * x + y * y > RASTER_RADIUS ** 2) continue;
      points.push([x / RASTER_RADIUS, -y / RASTER_RADIUS]);
    }
  }
  return points;
}

/** A piece of an ellipse, angles in degrees and against the clock. */
function bend(
  [x, y]: Point,
  [across, upwards]: Point,
  [from, to]: Point,
  parts = 12,
): readonly Point[] {
  return Array.from({ length: parts + 1 }, (_, index): Point => {
    const angle = ((from + ((to - from) * index) / parts) * Math.PI) / 180;
    return [x + across * Math.cos(angle), y + upwards * Math.sin(angle)];
  });
}

/**
 * How people write the ten digits, most of them in two ways. Lines between -0.5 and 0.5 across and
 * -0.8 and 0.8 upwards. The first way of each digit is also the sign on its answer.
 */
export const DIGIT_FORMS: readonly (readonly Form[])[] = [
  [[bend([0, 0], [0.46, 0.74], [90, 450], 22)], [bend([0, 0], [0.38, 0.74], [70, 430], 22)]],
  [
    [
      [
        [0.05, 0.74],
        [0.05, -0.74],
      ],
    ],
    [
      [
        [-0.28, 0.42],
        [0.08, 0.74],
        [0.08, -0.74],
      ],
    ],
    [
      [
        [-0.28, 0.42],
        [0.05, 0.74],
        [0.05, -0.74],
      ],
      [
        [-0.25, -0.74],
        [0.33, -0.74],
      ],
    ],
  ],
  [
    [[...bend([0, 0.34], [0.42, 0.4], [160, -25]), [-0.44, -0.74], [0.46, -0.74]]],
    [
      [
        ...bend([-0.02, 0.36], [0.4, 0.38], [150, -40]),
        [-0.1, -0.45],
        [-0.42, -0.7],
        [-0.1, -0.62],
        [0.44, -0.74],
      ],
    ],
  ],
  [
    [
      [
        ...bend([-0.02, 0.37], [0.38, 0.37], [150, -80]),
        ...bend([-0.02, -0.36], [0.44, 0.38], [80, -150], 14),
      ],
    ],
    [
      [
        [-0.4, 0.74],
        [0.38, 0.74],
        [-0.04, 0.14],
        ...bend([-0.02, -0.32], [0.42, 0.42], [75, -150], 13),
      ],
    ],
  ],
  [
    [
      [
        [0.14, 0.74],
        [-0.46, -0.22],
        [0.48, -0.22],
      ],
      [
        [0.2, 0.3],
        [0.2, -0.74],
      ],
    ],
    [
      [
        [-0.34, 0.7],
        [-0.38, -0.02],
        [0.36, -0.02],
      ],
      [
        [0.36, 0.7],
        [0.36, -0.74],
      ],
    ],
  ],
  [
    [
      [
        [0.38, 0.74],
        [-0.3, 0.74],
        [-0.36, 0.1],
        ...bend([-0.02, -0.26], [0.42, 0.44], [120, -140], 14),
      ],
    ],
  ],
  [
    [
      [
        [0.28, 0.72],
        ...bend([0.02, -0.02], [0.44, 0.72], [115, 200], 7),
        ...bend([0, -0.32], [0.42, 0.4], [190, -170], 18),
      ],
    ],
    [[[0.1, 0.76], [-0.28, 0.2], ...bend([-0.02, -0.34], [0.38, 0.38], [170, -190], 18)]],
  ],
  [
    [
      [
        [-0.42, 0.72],
        [0.42, 0.72],
        [-0.1, -0.74],
      ],
    ],
    [
      [
        [-0.42, 0.72],
        [0.42, 0.72],
        [-0.06, -0.74],
      ],
      [
        [-0.2, 0.02],
        [0.32, 0.02],
      ],
    ],
  ],
  [
    [
      [
        ...bend([0, 0.38], [0.34, 0.36], [-90, 270], 16),
        ...bend([0, -0.37], [0.42, 0.38], [90, -270], 18),
      ],
    ],
  ],
  [
    [[...bend([0, 0.32], [0.4, 0.4], [0, 360], 18), [0.4, 0.3], [0.34, -0.3], [0.1, -0.74]]],
    [[...bend([-0.02, 0.34], [0.36, 0.36], [10, 370], 18), [0.36, 0.3], [0.36, -0.74]]],
  ],
];

/**
 * No two people write alike, so every line is turned, stretched, slanted, shifted and softly bent by
 * chance. `freedom` 1 is the training, less is a tidier hand.
 */
function writeByHand(form: Form, random: () => number, freedom: number): Form {
  const next = () => drawNormal(random) * freedom;
  // The order of these lines decides which chance goes where, and with it the whole training.
  const turn = next() * 0.13;
  const across = 0.62 * (1 + next() * 0.13);
  const upwards = 0.8 * (1 + next() * 0.08);
  const slant = next() * 0.16 + 0.06;
  const shift: Point = [next() * 0.055, next() * 0.045];
  const [waveX, waveY] = [next() * 0.055, next() * 0.055];
  const [paceX, startX] = [1.5 + random() * 2, random() * 6.3];
  const [paceY, startY] = [1.5 + random() * 2, random() * 6.3];
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return form.map((line) =>
    line.map(([x, y]): Point => {
      const bentX = x + waveX * Math.sin(paceX * y * 2 + startX);
      const bentY = y + waveY * Math.sin(paceY * x * 2 + startY);
      const wide = bentX * across + bentY * slant * upwards;
      const high = bentY * upwards;
      return [cos * wide - sin * high + shift[0], sin * wide + cos * high + shift[1]];
    }),
  );
}

/** How far a point is from the nearest line of a form. */
export function getDistanceToLines(form: Form, x: number, y: number): number {
  let nearest = Infinity;
  for (const line of form) {
    let before: Point | undefined;
    for (const point of line) {
      if (before) {
        const [wayX, wayY] = [point[0] - before[0], point[1] - before[1]];
        const length = wayX * wayX + wayY * wayY || 1e-9;
        const share = ((x - before[0]) * wayX + (y - before[1]) * wayY) / length;
        const along = Math.min(1, Math.max(0, share));
        const missX = x - before[0] - along * wayX;
        const missY = y - before[1] - along * wayY;
        nearest = Math.min(nearest, missX * missX + missY * missY);
      }
      before = point;
    }
  }
  return Math.sqrt(nearest);
}

/**
 * Puts a form into light. `thickness` is half that of the pen, and its edge is as soft as three
 * quarters of a step of the raster. Thousands of pictures are made this way, so it first writes the
 * lines down as plain numbers: where each piece begins, its way, and one over its squared length.
 */
function expose(form: Form, thickness: number, target: Float32Array, start = 0): void {
  const pieces = form.flatMap((line) =>
    line.slice(1).flatMap(([x, y], index) => {
      const [fromX, fromY] = line[index] ?? [x, y];
      const [wayX, wayY] = [x - fromX, y - fromY];
      return [fromX, fromY, wayX, wayY, 1 / (wayX * wayX + wayY * wayY || 1e-9)];
    }),
  );
  for (let place = 0; place < RETINA_SIZE; place += 1) {
    const x = RETINA_ROW[place * 2] ?? 0;
    const y = RETINA_ROW[place * 2 + 1] ?? 0;
    let nearest = Infinity;
    for (let piece = 0; piece < pieces.length; piece += 5) {
      const [wayX, wayY] = [pieces[piece + 2] ?? 0, pieces[piece + 3] ?? 0];
      const [awayX, awayY] = [x - (pieces[piece] ?? 0), y - (pieces[piece + 1] ?? 0)];
      let along = (awayX * wayX + awayY * wayY) * (pieces[piece + 4] ?? 0);
      along = along < 0 ? 0 : along > 1 ? 1 : along;
      const missX = awayX - along * wayX;
      const missY = awayY - along * wayY;
      const miss = missX * missX + missY * missY;
      if (miss < nearest) nearest = miss;
    }
    const light = (thickness - Math.sqrt(nearest)) / (RETINA_PITCH * 0.75) + 0.5;
    target[start + place] = light < 0 ? 0 : light > 1 ? 1 : light;
  }
}

export interface DigitWriter {
  /** Complete only when `write` has answered false. */
  readonly digits: Digits;
  /** Writes a few more. False if all of them are there. */
  readonly write: (count: number) => boolean;
}

/** For many pictures in pieces. Always the same ones for the same seed, all ten digits in turn. */
export function createDigitWriter(count: number, seed: number): DigitWriter {
  const random = createRandom(seed);
  const pictures = new Float32Array(count * RETINA_SIZE);
  const answers = Uint8Array.from({ length: count }, (_, index) => index % 10);
  let index = 0;
  return {
    digits: { pictures, answers, count },
    write: (more) => {
      for (const end = Math.min(count, index + more); index < end; index += 1) {
        const forms = DIGIT_FORMS[index % 10] ?? [];
        const form = writeByHand(forms[Math.floor(random() * forms.length)] ?? [], random, 1);
        expose(form, 0.075 + random() * 0.055, pictures, index * RETINA_SIZE);
      }
      return index < count;
    },
  };
}

export function createDigits(count: number, seed: number): Digits {
  const { digits, write } = createDigitWriter(count, seed);
  write(count);
  return digits;
}

/** One tidy digit. `angle` turns it against the clock, in radians. */
export function drawDigit(digit: number, seed: number, angle = 0): Float32Array {
  const random = createRandom(seed);
  const forms = DIGIT_FORMS[digit] ?? [];
  const form = writeByHand(forms[Math.floor(random() * forms.length)] ?? [], random, 0.5);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const turned = form.map((line) =>
    line.map(([x, y]): Point => [cos * x - sin * y, sin * x + cos * y]),
  );
  const picture = new Float32Array(RETINA_SIZE);
  expose(turned, 0.1, picture);
  return picture;
}
