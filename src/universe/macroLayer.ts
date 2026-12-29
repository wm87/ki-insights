import { metresToDecades } from "../domain/scale";
import {
  createParts,
  createRobotActor,
  HEAD_MIDDLE,
  HIP,
  LAMP_HEIGHT,
  NECK,
  startRobotPrograms,
  TIP,
  type PosedRobot,
  type RobotScene,
} from "../features/robot/robotActor";
import type { Gaze } from "../features/robot/robotFace";
import { createPebble, createVase, type Solid } from "../features/robot/robotGeometry";
import { blendPoses, getPose, type Pose } from "../features/robot/robotPoses";
import type { Focus } from "../lib/film";
import type { Matrix, Vector } from "../lib/matrix";
import { drawMesh, loadMesh, startProgram, waitForPrograms, type Program } from "../lib/webgl";
import { getStoryCentre, LENS_ANGLE, type CameraState } from "./camera";
import { isBehindEarth, TABLE, TABLE_LEVEL, type CreateLayer, type WorldView } from "./layer";
import { getMilliShare } from "./starFace";
import {
  COIN,
  COIN_FRAGMENT,
  DIGIT_CELL,
  DIGIT_COUNT,
  DUST_FRAGMENT,
  DUST_VERTEX,
  FINGER,
  FIGURE_STUDIO,
  MEASURE_FRAGMENT,
  MEASURE_VERTEX,
  RULER,
  RULER_FRAGMENT,
  SOLID_VERTEX,
  SPARK_FRAGMENT,
  SPARK_VERTEX,
  TABLE_FRAGMENT,
} from "./macroShaders";

/**
 * The first and the last picture of the film: Milli on a steel ruler, a one-euro coin behind him,
 * and the plate of the table. Everything counts in units of his figure.
 *
 * His lamp is the light of the Mark I Perceptron: one millimetre above his feet, see `LAMP_PLACE`.
 * This layer shows it at every distance, first as a part of him and then as a point, so nobody else
 * has to draw this one light while the space is not unfolded.
 */

/**
 * Where his lamp is, in metres from O. It stays there while he waves, up to some thousandths of a
 * millimetre. Only when he looks up, to the stars or to a camera above him, it tips back with his
 * head by up to a quarter of a millimetre and sinks by less than a tenth.
 */
export const LAMP_PLACE: Vector = [0, 0.001, 0];
/** Metres. */
const UNIT = LAMP_PLACE[1] / LAMP_HEIGHT;
/** Units per millimetre. */
const MM = LAMP_HEIGHT;

/** What the film wants Milli to do. All numbers may move as slowly or as quickly as it likes. */
export interface MilliCue {
  /** 0: he stands there. 1: he waves. In between he raises or lowers his arm. */
  readonly wave: number;
  /** 0: he looks into the camera, wherever it is. 1: he looks up to the stars. */
  readonly lookUp: number;
  /** Beside the camera, from -1 to 1 to the right and down. For a pointer see `getGaze`. */
  readonly gaze: Gaze;
  /** How much of the measure of one millimetre beside him may be seen, from 0 to 1. */
  readonly measure: number;
}

/**
 * A view that also tells Milli what to do. As a part of the view it obeys the rule of all layers:
 * the same view gives the same picture. Whoever leaves it out sees him stand still and breathe.
 */
export interface MacroView extends WorldView {
  readonly milli?: Partial<MilliCue>;
}

const REST_CUE: MilliCue = { wave: 0, lookUp: 0, gaze: { x: 0, y: 0 }, measure: 1 };
/** A moment that shows what he does without any motion. As in the robot view. */
const STILL_SECONDS = 0.6;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Softly from 0 at `from` to 1 at `to`. */
const ramp = (from: number, to: number, value: number) => {
  const share = clamp((value - from) / (to - from), 0, 1);
  return share * share * (3 - 2 * share);
};

/** Bends his neck so that his lamp stands exactly over his feet and one millimetre above them. */
function straighten(pose: Pose): Pose {
  const slant = -Math.asin((NECK * Math.sin(pose.lean)) / TIP);
  const height = HIP + NECK * Math.cos(pose.lean) + TIP * Math.cos(slant);
  return { ...pose, headRoll: slant - pose.lean, hop: LAMP_HEIGHT - height };
}

/** What Milli does in a view. */
export function getMilliScene(view: MacroView): RobotScene {
  const { wave, lookUp, gaze } = { ...REST_CUE, ...view.milli };
  const seconds = view.isCalm ? STILL_SECONDS : view.seconds;
  const calm = getPose("idle", seconds);
  // His weight goes to the other side, away from the raised arm.
  const pose = straighten({
    ...blendPoses(calm, getPose("wave", seconds), ramp(0, 1, wave)),
    lean: 0.09 * ramp(0, 1, wave),
  });

  const [x, y, z] = view.eye;
  const yaw = Math.atan2(x, z);
  const pitch = Math.atan2(y - (HIP + NECK + HEAD_MIDDLE) * UNIT, Math.hypot(x, z));
  // Nobody can look at somebody behind his back.
  const attention = (1 - ramp(1.7, 2.7, Math.abs(yaw))) * (1 - lookUp);
  const headYaw = clamp(yaw * 0.8, -0.8, 0.8) * attention;
  const headPitch = -clamp(pitch * 0.75, -0.2, 0.5) * attention - 0.55 * lookUp;
  return {
    pose: {
      ...pose,
      headYaw: headYaw + gaze.x * 0.42,
      headPitch: pose.headPitch + headPitch + gaze.y * 0.22,
      // Breathing is too small to spoil the measure: some thousandths of a millimetre.
      hop: pose.hop + calm.hop,
    },
    mood: wave > 0.5 ? "wave" : "idle",
    seconds,
    gaze: {
      x: clamp(gaze.x + (yaw * attention - headYaw) * 1.4, -1, 1),
      y: clamp(gaze.y - (pitch * attention + headPitch) * 0.9 - lookUp * 0.5, -1, 1),
    },
    picture: null,
    day: 0,
    isStill: view.isCalm,
  };
}

/** Where he has to look to see a place of the picture, for example a pointer. In CSS pixels. */
export function getGaze(view: WorldView, x: number, y: number): Gaze {
  const face = view.project([0, 0.000_73, 0]);
  if (!face) return REST_CUE.gaze;
  const reach = Math.min(view.width, view.height) * 0.45;
  return { x: clamp((x - face.x) / reach, -1, 1), y: clamp((y - face.y) / reach, -1, 1) };
}

/**
 * Where to stand for the first picture: he fills it, and nothing tells how small he is. For the
 * centre that `getStoryCentre` gives.
 */
export function getPortrait(width: number, height: number): CameraState {
  const [centreX, centreY] = getStoryCentre(width, height);
  // Up to his raised hand he needs half as much room to the side as he is tall.
  const room = Math.min(centreX, 1 - centreX) * width;
  const tall = Math.min(height * (width >= 768 ? 0.7 : 0.46), room / 0.51);
  const focal = Math.min(width, height) / 2 / Math.tan(LENS_ANGLE / 2);
  // His middle lies a little below the centre, and lower still if his lamp would leave the picture.
  const middle = Math.max(centreY * height + 8, tall * 0.51 + 24);
  return {
    decades: metresToDecades((LAMP_PLACE[1] * focal) / tall),
    azimuth: 0.3,
    elevation: 0.12,
    fold: 1,
    target: [0, LAMP_PLACE[1] * (0.51 + (middle - centreY * height) / tall), 0],
  };
}

/** The nearest and the farthest thing that the matrix of a view has to hold, in units. */
function getLens({ distance }: WorldView): { readonly near: number; readonly far: number } {
  const away = distance / UNIT;
  const reach = (TABLE.radius * 1.1) / UNIT;
  return {
    near: Math.max(away * 0.12, Math.min(away - reach, away / 2)),
    far: Math.max(away + reach, away * 1.5),
  };
}

/** From here on everything is sharp, in metres of the camera from O. */
const FOCUS_END = 0.4;

/**
 * The focus for `drawWorld` while this layer is the innermost one: his face is sharp, the coin is
 * soft. `undefined` as soon as the camera is so far away that a photographer could not do it either.
 */
export function getMacroFocus(view: WorldView): Focus | undefined {
  const { distance } = view;
  if (distance >= FOCUS_END) return undefined;
  const { near, far } = getLens(view);
  // The same lens for every screen, no matter how much of its picture is above and below.
  const opening = (0.02 * view.focal) / view.height;
  // The front of his visor, but not beyond the middle of the figure when seen from behind.
  const face = view.project([0, 0.000_73, 0.000_17]);
  const middle = view.project([0, 0.000_73, 0]);
  const depth = Math.min(face?.depth ?? distance, middle?.depth ?? distance);
  const millimetres = distance * 1e3;
  return {
    near,
    far,
    distance: Math.max(near, depth / UNIT),
    blur: opening * (2 / Math.max(2, millimetres)) ** 0.3 * (1 - ramp(0.05, FOCUS_END, distance)),
  };
}

/** How far the edge of the ruler goes in and down where it is broken, in millimetres. */
const BEVEL = [
  [0.075, 0],
  [0.022, -0.02],
  [0, -0.075],
  [0, -0.94],
  [0.05, -1],
] as const;

/** A plate with round corners and a broken edge. Its upper side is the zero of the height. */
function createRuler(): Solid {
  const { left, right, back, front, corner } = RULER;
  const steps = 10;
  const outline = [
    [right - corner, front - corner, 0],
    [left + corner, front - corner, 1],
    [left + corner, back + corner, 2],
    [right - corner, back + corner, 3],
  ].flatMap(([x = 0, z = 0, quarter = 0]) =>
    Array.from({ length: steps + 1 }, (_, step) => {
      const angle = (quarter + step / steps) * (Math.PI / 2);
      return { x, z, across: Math.cos(angle), along: Math.sin(angle) };
    }),
  );
  const slopes = [
    [0, 1],
    [0.7, 0.72],
    [1, 0],
    [1, 0],
    [0.8, -0.6],
  ] as const;
  const at = (index: number, row: number) => {
    const { x, z, across, along } = outline[index % outline.length] ?? {
      x: 0,
      z: 0,
      across: 1,
      along: 0,
    };
    const [inset, height] = BEVEL[row] ?? [0, 0];
    const [flat, up] = slopes[row] ?? [0, 1];
    const radius = corner - inset;
    return [
      (x + across * radius) * MM,
      height * MM,
      (z + along * radius) * MM,
      across * flat,
      up,
      along * flat,
    ];
  };
  const numbers: number[] = [];
  const middle = [((left + right) / 2) * MM, 0, ((back + front) / 2) * MM, 0, 1, 0];
  outline.forEach((_, index) => {
    numbers.push(...middle, ...at(index + 1, 0), ...at(index, 0));
    for (let row = 0; row < BEVEL.length - 1; row += 1) {
      const [a, b] = [at(index, row), at(index + 1, row)];
      const [c, d] = [at(index + 1, row + 1), at(index, row + 1)];
      numbers.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  });
  return Float32Array.from(numbers);
}

/** Stands on the table, at its place. Ribs and picture are up to the light. */
function createCoin(): Solid {
  const [radius, height] = [COIN.radius, COIN.height];
  const outline = [
    [radius - 0.12, 0],
    [radius - 0.03, 0.03],
    [radius, 0.12],
    [radius, height - 0.14],
    [radius - 0.035, height - 0.04],
    [radius - 0.13, height],
    [radius - 0.72, height],
    [radius - 0.84, height - 0.03],
    [radius - 0.95, height - 0.12],
    [radius - 1.1, height - 0.14],
    [0.001, height - 0.14],
  ] as const;
  const solid = createVase(
    outline.map(([across, up]) => [across * MM, (up - 1) * MM] as const),
    192,
  );
  return solid.map((value, index) =>
    index % 6 === 0 ? value + COIN.x * MM : index % 6 === 2 ? value + COIN.z * MM : value,
  );
}

function createTable(): Solid {
  const radius = TABLE.radius * 1e3;
  const low = -TABLE.thickness * 1e3;
  const outline = [
    [radius - 7, low],
    [radius - 2, low + 1.2],
    [radius, low + 5],
    [radius, -5],
    [radius - 0.9, -2.6],
    [radius - 2.6, -0.9],
    [radius - 5, 0],
    [0.001, 0],
  ] as const;
  return createVase(
    outline.map(([across, up]) => [across * MM, up * MM + TABLE_LEVEL / UNIT] as const),
    192,
  );
}

/** Always the same row of chances from 0 to 1. */
function createDice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const FINGER_SIZE = 192;

/** Soft hills between 0 and 1, one per unit, always the same ones. */
function createHills(seed: number): (x: number, y: number) => number {
  const size = 64;
  const roll = createDice(seed);
  const grid = Float32Array.from({ length: size * size }, roll);
  const at = (column: number, row: number) =>
    grid[(row & (size - 1)) * size + (column & (size - 1))] ?? 0;
  return (x, y) => {
    const left = Math.floor(x);
    const low = Math.floor(y);
    const across = ramp(0, 1, x - left);
    const near = at(left, low) * (1 - across) + at(left + 1, low) * across;
    const far = at(left, low + 1) * (1 - across) + at(left + 1, low + 1) * across;
    return near + (far - near) * ramp(0, 1, y - low);
  };
}

/**
 * A fingerprint row by row, from 0 to 1. Its lines are half a millimetre apart like real ones, and so
 * half as far as Milli is tall: another thing that only somebody who looks twice will recognise.
 */
function* createFingerprint(): Generator<Uint8Array, void> {
  const getHill = createHills(1958);
  const at = (pixel: number) => ((pixel + 0.5) / FINGER_SIZE - 0.5) * FINGER.size;
  for (let row = 0; row < FINGER_SIZE; row += 1) {
    const line = new Uint8Array(FINGER_SIZE);
    for (let column = 0; column < FINGER_SIZE; column += 1) {
      const x = 0.86 * at(column) + 0.51 * at(row);
      const y = 0.86 * at(row) - 0.51 * at(column);
      const fray = getHill(x * 0.55 + 7, y * 0.55 + 7) - 0.5;
      const edge = Math.hypot(x, y * 0.72) + fray * 2.6;
      if (edge > 6.6) continue;
      const drift = getHill(x * 0.2 + 9, y * 0.2 + 9) - 0.5;
      const bentX = x + drift * 2.2;
      const bentY = y + fray * 0.9;
      // A whorl above, and lines that run flat across the finger below it.
      const ring =
        Math.hypot(bentX - 0.2, bentY * 0.62 + 0.6) + 0.076 * Math.atan2(bentY + 1, bentX);
      const flat = Math.abs(bentY) * 1.02 + 0.06 * bentX * bentX;
      const way = ring + (flat - ring) * ramp(1.4, 3.6, bentY);
      const ridge = Math.cos((way * 2 * Math.PI) / 0.48) / 2 + 0.5;
      const grease = ramp(0.25, 0.8, ridge + (getHill(x * 4.5, y * 4.5) - 0.5) * 0.7);
      line[column] = 255 * grease * (1 - ramp(4.4, 6.6, edge)) * clamp(0.6 + 0.8 * drift, 0, 1);
    }
    yield line;
  }
}

const GRAINS = 120;

/** Middle, size, turn and ground of every grain. Dust measures some hundredths of a millimetre at most. */
function scatterGrains(): Float32Array {
  const roll = createDice(1957);
  const numbers: number[] = [];
  while (numbers.length < GRAINS * 8) {
    const [away, angle] = [1.7 + 46 * roll() ** 1.6, roll() * 2 * Math.PI];
    const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away];
    const size = 0.018 + 0.07 * roll() ** 3 + away * 0.0011;
    const flat = 0.5 + 0.4 * roll();
    const stretch = 0.7 + 0.9 * roll();
    const turn = roll();
    if (z < (RULER.back + 0.2) * MM || x < (RULER.left + 0.2) * MM) continue;
    numbers.push(x, size * flat * 0.8, z, size * stretch, size * flat, size, turn, 0);
  }
  return Float32Array.from(numbers);
}

/** Lint: a thin hose along a way that keeps changing its mind. */
function createFibre([x, , z]: Vector, length: number, angle: number, seed: number): Solid {
  const roll = createDice(seed);
  const [steps, sides, radius] = [44, 6, 0.032];
  const bends = [roll(), roll(), roll()].map((value) => value * 2 - 1);
  let [turn, atX, atZ] = [angle, x, z];
  const rings = Array.from({ length: steps + 1 }, (_, step) => {
    const share = step / steps;
    turn +=
      ((bends[0] ?? 0) * 3.2 * Math.sin(share * 5) + (bends[1] ?? 0) * 5 * Math.cos(share * 11)) /
      steps;
    atX += (Math.cos(turn) * length) / steps;
    atZ += (Math.sin(turn) * length) / steps;
    const up = radius * 0.8 + 0.3 * Math.sin(share * Math.PI) * Math.sin(share * 7 + seed) ** 2;
    return Array.from({ length: sides + 1 }, (__, side) => {
      const round = (side / sides) * 2 * Math.PI;
      const [across, high] = [Math.cos(round), Math.sin(round)];
      const normal = [-Math.sin(turn) * across, high, Math.cos(turn) * across] as const;
      return [
        atX + normal[0] * radius,
        up + normal[1] * radius,
        atZ + normal[2] * radius,
        ...normal,
      ];
    });
  });
  const numbers: number[] = [];
  for (let step = 0; step < steps; step += 1) {
    for (let side = 0; side < sides; side += 1) {
      const [a, b] = [rings[step]?.[side], rings[step]?.[side + 1]];
      const [c, d] = [rings[step + 1]?.[side + 1], rings[step + 1]?.[side]];
      if (a && b && c && d) numbers.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return Float32Array.from(numbers);
}

/** A straight stroke of the engraver from one point to another. */
type Line = readonly [fromX: number, fromY: number, toX: number, toY: number];
/** A part of a circle around a middle, from an angle on and against the clock. */
type Bow = readonly [x: number, y: number, radius: number, from: number, turn: number];

/**
 * 0 to 9 and the letter m, one unit high around the zero, in the manner of the norm for technical
 * drawings. A tool with a round tip has drawn them, so there is nothing but lines and bows.
 */
const STROKES: readonly (readonly (Line | Bow)[])[] = [
  [
    [0, 0.22, 0.28, 0, Math.PI],
    [0, -0.22, 0.28, Math.PI, Math.PI],
    [-0.28, -0.22, -0.28, 0.22],
    [0.28, -0.22, 0.28, 0.22],
  ],
  [
    [0.08, 0.5, 0.08, -0.5],
    [0.08, 0.5, -0.16, 0.27],
  ],
  [
    [0, 0.225, 0.275, -0.55, 3.5],
    [0.234, 0.081, -0.28, -0.5],
    [-0.28, -0.5, 0.28, -0.5],
  ],
  [
    [0, 0.25, 0.25, -1.45, 4],
    [0, -0.225, 0.275, -2.75, 4.25],
  ],
  [
    [0.08, 0.5, -0.3, -0.22],
    [-0.3, -0.22, 0.3, -0.22],
    [0.13, 0.06, 0.13, -0.5],
  ],
  [
    [-0.01, -0.21, 0.29, -2.6, 4.75],
    [0.23, 0.5, -0.18, 0.5],
    [-0.18, 0.5, -0.17, 0.03],
  ],
  [
    [0, -0.215, 0.285, 0, 2 * Math.PI],
    [-0.262, -0.1, 0.12, 0.5],
  ],
  [
    [-0.28, 0.5, 0.28, 0.5],
    [0.28, 0.5, -0.07, -0.5],
  ],
  [
    [0, 0.265, 0.235, 0, 2 * Math.PI],
    [0, -0.225, 0.275, 0, 2 * Math.PI],
  ],
  [
    [0, 0.215, 0.285, 0, 2 * Math.PI],
    [0.262, 0.1, -0.12, -0.5],
  ],
  [
    [-0.4, -0.5, -0.4, 0.12],
    [0, -0.5, 0, -0.08],
    [0.4, -0.5, 0.4, -0.08],
    [-0.2, -0.08, 0.2, 0, Math.PI],
    [0.2, -0.08, 0.2, 0, Math.PI],
  ],
];

type Point = readonly [x: number, y: number];

/** The way to a point from the nearest point of a stroke. */
function leaveStroke(stroke: Line | Bow, [x, y]: Point): Point {
  if (stroke.length === 4) {
    const [fromX, fromY, toX, toY] = stroke;
    const [alongX, alongY] = [toX - fromX, toY - fromY];
    const share = ((x - fromX) * alongX + (y - fromY) * alongY) / (alongX ** 2 + alongY ** 2);
    const near = clamp(share, 0, 1);
    return [x - fromX - alongX * near, y - fromY - alongY * near];
  }
  const [middleX, middleY, radius, from, turn] = stroke;
  const [wayX, wayY] = [x - middleX, y - middleY];
  const angle = Math.atan2(wayY, wayX) - from;
  const full = 2 * Math.PI;
  if (angle - Math.floor(angle / full) * full <= turn) {
    const rest = 1 - radius / Math.max(1e-6, Math.hypot(wayX, wayY));
    return [wayX * rest, wayY * rest];
  }
  const ends = [from, from + turn].map((end): Point => [
    wayX - radius * Math.cos(end),
    wayY - radius * Math.sin(end),
  ]);
  return pickShortest(ends);
}

const pickShortest = (ways: readonly Point[]): Point =>
  ways.reduce((best, way) => (Math.hypot(...way) < Math.hypot(...best) ? way : best), [9, 9]);

/** Pixels of the picture of a digit in both directions. */
const DIGIT_SIZE = 64;

/**
 * For every place around a digit the way from the nearest stroke, its length and a number that
 * nobody needs. Between two pixels all of them change evenly, so that the edges are sharp no matter
 * how close the camera comes.
 */
export function* engraveDigits(): Generator<Float32Array, void> {
  const at = (pixel: number) => ((pixel + 0.5) / DIGIT_SIZE - 0.5) * DIGIT_CELL;
  for (const strokes of STROKES) {
    const numbers = new Float32Array(DIGIT_SIZE ** 2 * 4);
    for (let index = 0; index < DIGIT_SIZE ** 2; index += 1) {
      const place: Point = [at(index % DIGIT_SIZE), at(Math.floor(index / DIGIT_SIZE))];
      const [x, y] = pickShortest(strokes.map((stroke) => leaveStroke(stroke, place)));
      numbers.set([x, y, Math.hypot(x, y)], index * 4);
    }
    yield numbers;
  }
}

const STAMP_SIZE = 1024;

/**
 * What stands out on the coin, bright for high. A plain 1 and the name of the currency in the
 * letters of the app. It is meant to be recognised, not to be mistaken for the official picture.
 */
function drawStamp(painter: CanvasRenderingContext2D): void {
  const middle = STAMP_SIZE / 2;
  painter.fillStyle = "#000000";
  painter.fillRect(0, 0, STAMP_SIZE, STAMP_SIZE);
  painter.fillStyle = "#ffffff";
  painter.textAlign = "center";
  painter.textBaseline = "middle";
  painter.font = '800 540px "Manrope Variable", system-ui, sans-serif';
  painter.fillText("1", middle - 172, middle + 16);
  painter.font = '800 148px "Manrope Variable", system-ui, sans-serif';
  painter.fillText("EURO", middle + 104, middle + 30);
  for (let index = 0; index < 48; index += 1) {
    const angle = (index / 48) * 2 * Math.PI;
    painter.beginPath();
    painter.arc(
      middle + Math.cos(angle) * middle * 0.83,
      middle + Math.sin(angle) * middle * 0.83,
      index % 4 === 0 ? 15 : 7,
      0,
      2 * Math.PI,
    );
    painter.fill();
  }
}

/** Milliseconds of work after which a running film gets its turn. */
const SLICE = 6;

/** Works through a list that is made on the way, with breaks. */
async function collect<Thing>(things: Iterable<Thing>, signal: AbortSignal): Promise<Thing[]> {
  const result: Thing[] = [];
  let start = performance.now();
  for (const thing of things) {
    result.push(thing);
    if (performance.now() - start < SLICE) continue;
    await new Promise((resolve) => setTimeout(resolve));
    if (signal.aborted) break;
    start = performance.now();
  }
  return result;
}

/** Everything that is not Milli, one after the other. */
function* createSolids(): Generator<Solid, void> {
  yield createRuler();
  yield createCoin();
  yield createTable();
  yield createPebble([1, 1, 1], 2.6, 2);
  yield createFibre([2.6, 0, 3.4], 6.5, 0.5, 7);
  yield createFibre([-7.4, 0, -1.2], 8.5, -0.5, 21);
  yield createFibre([14, 0, 9], 10, 2.4, 33);
}

/** The picture of Milli in the ruler, half as sharp as the film and with room for soft edges. */
interface Mirror {
  readonly texture: WebGLTexture;
  /** Makes it as large as needed and starts to draw into it. */
  readonly begin: (width: number, height: number) => void;
  readonly end: () => void;
  readonly dispose: () => void;
}

function createMirror(gl: WebGL2RenderingContext, hasLight: boolean): Mirror {
  let texture = gl.createTexture();
  const buffer = gl.createFramebuffer();
  const depth = gl.createRenderbuffer();
  let size = "";
  return {
    get texture() {
      return texture;
    },
    begin: (width, height) => {
      const wanted = `${width} ${height}`;
      if (wanted !== size) {
        size = wanted;
        gl.deleteTexture(texture);
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        const levels = Math.min(6, Math.floor(Math.log2(Math.max(width, height))) + 1);
        gl.texStorage2D(gl.TEXTURE_2D, levels, hasLight ? gl.RGBA16F : gl.RGBA8, width, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    end: () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    dispose: () => {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(buffer);
      gl.deleteRenderbuffer(depth);
    },
  };
}

/** Metres between the camera and O from where on something is too small to be seen. */
const LIMITS = { mirror: 0.07, dust: 0.12, figure: 0.5, ruler: 120, coin: 30 } as const;

const isTableSeen = ({ distance, focal }: WorldView) =>
  ((TABLE.radius * 2) / distance) * focal > 1.5;

/** How brightly his lamp shines as a point, before it can be seen as a part of him and after. */
function getSpark(view: WorldView): number {
  if (isBehindEarth(view, LAMP_PLACE)) return 0;
  // In an unfolded space the light of the Perceptron leaves this place, and `lightsLayer` shows it.
  return ramp(0.012, 0.09, view.distance) * getMilliShare(view.fold);
}

/** The line beside him that is as long as he is tall: where, and how much of it is seen. */
function getMeasure(view: MacroView) {
  const { distance, right } = view;
  const { measure } = { ...REST_CUE, ...view.milli };
  const across = 0.62 * MM;
  return {
    foot: [right[0] * across, 0, right[2] * across] as Vector,
    /** The line grows out of the ruler like a plant, so that everybody looks from his feet up. */
    height: ramp(0.0035, 0.0075, distance),
    opacity: measure * ramp(0.0035, 0.0042, distance) * (1 - ramp(0.028, 0.05, distance)),
  };
}

export const createMacroLayer: CreateLayer = async (gl, signal) => {
  const started = [
    ...startRobotPrograms(gl, FIGURE_STUDIO),
    startProgram(gl, SOLID_VERTEX, RULER_FRAGMENT),
    startProgram(gl, SOLID_VERTEX, COIN_FRAGMENT),
    startProgram(gl, SOLID_VERTEX, TABLE_FRAGMENT),
    startProgram(gl, DUST_VERTEX, DUST_FRAGMENT),
    startProgram(gl, MEASURE_VERTEX, MEASURE_FRAGMENT),
    startProgram(gl, SPARK_VERTEX, SPARK_FRAGMENT),
  ] as const;
  // While the graphics card translates, there is time for the shapes.
  const parts = await collect(createParts(0.6), signal);
  const outline = await collect(createParts(0.35), signal);
  const solids = await collect(createSolids(), signal);
  const digits = await collect(engraveDigits(), signal);
  const fingerprint = await collect(createFingerprint(), signal);
  const programs = await waitForPrograms(started, signal);
  if (!programs) return null;
  const [shading, body, ruler, coin, table, dust, measure, spark] = programs;
  const page = document.createElement("canvas");
  page.width = STAMP_SIZE;
  page.height = STAMP_SIZE;
  const painter = page.getContext("2d");
  const actor = painter && createRobotActor(gl, [shading, body], parts, outline);
  if (!actor) {
    for (const { remove } of started) remove();
    return null;
  }

  const fields = [
    ["point", 3],
    ["normal", 3],
  ] as const;
  const [rulerSolid, coinSolid, tableSolid, grain, ...fibres] = solids;
  const load = (program: Program, solid: Solid = new Float32Array()) =>
    loadMesh(gl, program, solid, fields);
  const [rulerMesh, coinMesh, tableMesh] = [
    load(ruler, rulerSolid),
    load(coin, coinSolid),
    load(table, tableSolid),
  ];
  const loadDust = (solid: Solid = new Float32Array(), copies: Float32Array) =>
    loadMesh(gl, dust, solid, fields, {
      blocks: [
        [
          copies,
          [
            ["middle", 3, 1],
            ["extent", 4, 1],
            ["ground", 1, 1],
          ],
        ],
      ],
    });
  const lint = [
    loadDust(grain, scatterGrains()),
    ...fibres.map((solid) => loadDust(solid, Float32Array.of(0, 0, 0, 1, 1, 1, 0, 0))),
  ];
  const empty = gl.createVertexArray();
  // Without one of them the film cuts off everything above white, and a lamp would lose its colour.
  const hasLight = ["EXT_color_buffer_float", "EXT_color_buffer_half_float"].some(
    (name) => gl.getExtension(name) !== null,
  );
  const lamps = hasLight ? 2 : 1;
  const mirror = createMirror(gl, hasLight);
  const stamp = gl.createTexture();
  const paintStamp = () => {
    drawStamp(painter);
    gl.bindTexture(gl.TEXTURE_2D, stamp);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, page);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  paintStamp();
  // Written before the font has arrived, the letters would keep the wrong shape.
  let isOver = false;
  void document.fonts.ready.then(() => {
    if (!isOver) paintStamp();
  });

  const strokes = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, strokes);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, DIGIT_COUNT * DIGIT_SIZE, DIGIT_SIZE);
  digits.forEach((numbers, index) => {
    const place = [index * DIGIT_SIZE, 0, DIGIT_SIZE, DIGIT_SIZE] as const;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, ...place, gl.RGBA, gl.FLOAT, numbers);
  });
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const finger = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, finger);
  gl.texStorage2D(gl.TEXTURE_2D, 6, gl.R8, FINGER_SIZE, FINGER_SIZE);
  fingerprint.forEach((line, row) => {
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, FINGER_SIZE, 1, gl.RED, gl.UNSIGNED_BYTE, line);
  });
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);

  /** As he stands in the view that was prepared last. `null` while he is too small. */
  let milli: PosedRobot | null = null;
  /** How much of his picture in the ruler there is, from 0 to 1. */
  let clarity = 0;

  const getShot = (view: WorldView): { readonly matrix: Matrix; readonly eye: Vector } => {
    const { near, far } = getLens(view);
    const [x, y, z] = view.eye;
    return { matrix: view.getMatrix(UNIT, near, far), eye: [x / UNIT, y / UNIT, z / UNIT] };
  };
  const bind = (program: Program, name: string, unit: number, texture: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(program.find(name), unit);
  };

  return {
    isNeeded: (view) => isTableSeen(view) || getSpark(view) > 0,

    prepare: (view: MacroView) => {
      milli = null;
      clarity = view.quality === 0 ? 0 : 1 - ramp(0.045, LIMITS.mirror, view.distance);
      if (view.distance > LIMITS.figure) return;
      milli = actor.pose(getMilliScene(view));
      if (clarity === 0) return;
      const { matrix, eye } = getShot(view);
      const share = view.quality === 3 ? 0.5 : 0.35;
      mirror.begin(
        Math.max(1, Math.round(view.width * view.ratio * share)),
        Math.max(1, Math.round(view.height * view.ratio * share)),
      );
      actor.draw(milli, { view: matrix, eye, mirror: -1, raw: true, lamps });
      mirror.end();
    },

    draw: (view: MacroView) => {
      const { distance, ratio } = view;
      const { matrix, eye } = getShot(view);
      const [across, down] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
      const start = (program: Program) => {
        actor.light(program, milli, matrix);
        gl.uniform3f(program.find("eye"), ...eye);
        gl.uniform1f(program.find("room"), 1 - 0.92 * ramp(0.25, 1.8, distance));
        gl.uniform1f(program.find("glow"), ramp(0.3, 2, distance));
        gl.uniform2f(program.find("pixels"), 1 / across, 1 / down);
      };

      // From front to back, because the graphics card then leaves out what cannot be seen.
      if (milli) actor.draw(milli, { view: matrix, eye, raw: true, lamps });
      if (distance < LIMITS.ruler) {
        start(ruler);
        gl.uniform1f(ruler.find("figure"), milli ? 1 - ramp(0.1, 0.3, distance) : 0);
        gl.uniform1f(ruler.find("clarity"), clarity);
        gl.uniform1i(ruler.find("looks"), view.quality === 3 ? 14 : 8);
        bind(ruler, "mirrored", 1, mirror.texture);
        bind(ruler, "strokes", 2, strokes);
        bind(ruler, "finger", 3, finger);
        drawMesh(gl, rulerMesh);
      }
      const dustShare = 1 - ramp(0.05, LIMITS.dust, distance);
      if (dustShare > 0) {
        start(dust);
        gl.enable(gl.BLEND);
        gl.uniform1f(dust.find("opacity"), dustShare);
        const { distance: subject, blur } = getMacroFocus(view) ?? { distance: 1, blur: 0 };
        const hasFocus = view.quality === 3 && hasLight;
        gl.uniform2f(
          dust.find("lens"),
          subject,
          hasFocus ? (blur * view.height * subject) / view.focal : 0,
        );
        for (const flat of [0, 1]) {
          gl.uniform1f(dust.find("flat_"), flat);
          for (const mesh of lint) drawMesh(gl, mesh);
        }
        gl.disable(gl.BLEND);
      }
      if (distance < LIMITS.coin) {
        start(coin);
        bind(coin, "stamp", 1, stamp);
        drawMesh(gl, coinMesh);
      }
      if (isTableSeen(view)) {
        start(table);
        drawMesh(gl, tableMesh);
      }

      gl.enable(gl.BLEND);
      gl.bindVertexArray(empty);
      const { foot, height, opacity } = getMeasure(view);
      if (opacity > 0) {
        start(measure);
        // Leaves a depth behind, or the focus of the film would take it for a part of the ground.
        gl.uniform2f(measure.find("pixels"), 2 / across, 2 / down);
        gl.uniform1f(measure.find("width"), 1.5 * ratio);
        gl.uniform1f(measure.find("opacity"), opacity);
        const [x, , z] = foot;
        const tick = 0.13;
        const top = height * MM;
        for (const [reach, from, to] of [
          [tick, 0, 0],
          [tick, top, top],
          [0, 0, top],
        ] as const) {
          gl.uniform3f(measure.find("from"), x * (1 - reach), from, z * (1 - reach));
          gl.uniform3f(measure.find("to"), x * (1 + reach), to, z * (1 + reach));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
      const power = getSpark(view);
      if (power > 0) {
        start(spark);
        gl.depthMask(false);
        gl.uniform3f(spark.find("spot"), 0, LAMP_HEIGHT, 0);
        gl.uniform1f(spark.find("extent"), 11 * ratio);
        gl.uniform1f(spark.find("power"), 2.5 * lamps * power);
        gl.drawArrays(gl.POINTS, 0, 1);
      }
      gl.bindVertexArray(null);
    },

    addLabels: (view: MacroView, add) => {
      const { foot, opacity } = getMeasure(view);
      // Only when the line is as long as it says.
      const seen = opacity * ramp(0.007, 0.0085, view.distance);
      if (seen <= 0) return;
      add({
        text: "1 mm",
        place: [foot[0] * UNIT, LAMP_PLACE[1] / 2, foot[2] * UNIT],
        gap: 9,
        opacity: seen,
        priority: 0,
      });
    },

    dispose: () => {
      isOver = true;
      actor.dispose();
      mirror.dispose();
      gl.deleteTexture(stamp);
      gl.deleteTexture(strokes);
      gl.deleteTexture(finger);
      gl.deleteVertexArray(empty);
      for (const mesh of [rulerMesh, coinMesh, tableMesh, ...lint]) mesh.remove();
      for (const { remove } of started) remove();
    },
  };
};
