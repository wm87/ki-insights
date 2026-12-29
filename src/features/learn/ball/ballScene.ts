import {
  DIGIT_FORMS,
  getDistanceToLines,
  RETINA,
  RETINA_PITCH,
  RETINA_SIZE,
} from "../../../domain/learning/digits";
import {
  ANSWER_COUNT,
  CELL_COUNT,
  CELLS,
  CORE_RADIUS,
  createOpening,
  findCell,
  findPlace,
  getAnswerCell,
  getMeaning,
  getWindowCell,
  traceBall,
  getFaces,
  WINDOW_COUNT,
  type Opening,
} from "../../../domain/learning/glassBall";
import type { StepResult } from "../../../domain/learning/oneStep";
import { THIN_WIRE, WIRES_START, type DigitAnswer } from "../../../domain/learning/windowNet";
import type { Vector } from "../../../lib/matrix";
import {
  drawMesh,
  loadMesh,
  startProgram,
  updateMesh,
  waitForPrograms,
  type Mesh,
  type Program,
  type StartedProgram,
} from "../../../lib/webgl";
import type { CreateScene, Scene, SceneView, Shot, ShotLimits } from "../../../stage/scene";
import { LENS_ANGLE, type Centre } from "../../../universe/camera";
import type { Sight } from "../../../universe/layer";
import {
  COLUMN_FRAGMENT,
  COLUMN_VERTEX,
  createBallFragment,
  DIGIT_FRAGMENT,
  DIGIT_VERTEX,
  MAP_FRAGMENT,
  MAP_HEIGHT,
  MAP_WIDTH,
  PICTURE_VERTEX,
  SIGN_REACH,
  SIGN_SIZE,
  TILE,
  TILES_ACROSS,
  WIRE_FRAGMENT,
  WIRE_VERTEX,
} from "./ballShaders";

export interface BallTarget {
  readonly kind: "window" | "answer";
  readonly index: number;
  /** Which of the 301 numbers of the window, `null` beside its round pane and for answers. */
  readonly cell: number | null;
  /** Which moment of the training is seen there. A cut shows older ones than the surface. */
  readonly moment: number;
}

export interface BallScene extends Scene {
  /** Hands over one moment of the training. `count` is how many there will be. */
  readonly setLayer: (moment: number, numbers: Float32Array, count: number) => void;
  /**
   * Which moment lies at the surface. With `seconds` the ball grows or shrinks to it, as fast as if a
   * whole training took so long. So it can follow a training that is still going on.
   */
  readonly setMoment: (moment: number, seconds?: number) => void;
  /** Takes a piece out of the upper half, or with `null` puts it back. */
  readonly setCut: (cut: Cut | null) => void;
  /**
   * What the ball sees. If `isStaged`, the light runs from the digit through the windows and along
   * the wires to the answer. Without it everything is there at once, for a hand that turns a digit.
   */
  readonly setDigit: (
    picture: Float32Array | null,
    answer: DigitAnswer | null,
    isStaged?: boolean,
  ) => void;
  readonly setSwitchedOff: (windows: ReadonlySet<number>) => void;
  readonly setChosen: (window: number | null) => void;
  /** A second network beside the first one, both closed and without a digit. */
  readonly setPair: (numbers: Float32Array | null, shown?: "both" | "left" | "right") => void;
  /**
   * Columns of light on the ten answers, from 0 to 1 for each digit. `right` is the digit that would
   * have been the right answer. It gets a warm ring.
   */
  readonly setColumns: (rates: Float32Array | null, right?: number | null) => void;
  /**
   * What one learning step changes. It plays by itself: the error runs back from the answers, the
   * windows show how they change, and the digit runs forward through what has come out. With
   * `progress` from 0 to 1 it stands still there instead.
   */
  readonly setCorrection: (correction: Correction | null, progress?: number) => void;
  /** The network as it is after a step, with its answer and its columns, at once. */
  readonly showStep: (step: StepResult, right: number) => void;
  /** Moments that are marked in the cut as rings, like the years in a tree. */
  readonly setRings: (moments: readonly number[]) => void;
  /** Where the ring of a moment meets the edge of the cut on the right, `null` while it is hidden. */
  readonly getEdge: (moment: number) => Vector | null;
  /** For words that hang on places of the picture. Called with every picture. */
  readonly setFollower: (follower: ((sight: Sight) => void) | null) => void;
  readonly find: (sight: Sight, x: number, y: number) => BallTarget | null;
}

/** The piece that is taken out: where it faces, and how far it reaches to both sides, in radians. */
export interface Cut {
  readonly azimuth: number;
  readonly left: number;
  readonly right: number;
}

/** One learning step of the network that is on the stage. */
export interface Correction {
  /** Starts from the numbers of the last moment, or from what an earlier step has made of them. */
  readonly step: StepResult;
  readonly right: number;
}

/** How much of a plate has to face the eye, so that its sign can be read. */
const PLAIN_VIEW = 0.4;
/** Wide to the right, where the large face shows the time as depth. */
const WIDE_CUT = { left: 0.38, right: 1.46 } as const;
/** Fits between two answers, so that all ten keep their columns. */
const NARROW_CUT = { left: 0.48, right: 0.48 } as const;
const DISTANCE = 4;
/** Pixels from which on the words stand beside the picture, and what stays free around a ball. */
const SMALL_WIDTH = 768;
const MARGIN = 14;
/** The middles of two balls side by side, to both sides. */
export const PAIR_SHIFT = 1.14;

export const BALL_LIMITS: ShotLimits = { distance: [1.35, 9], elevation: [-1.2, 1.45] };

/**
 * From here the opened ball shows its largest face, and to the left of it the answer to a digit. The
 * cut faces the same way.
 */
export function getOpenShot(digit: number): Shot {
  const [x, y, z] = CELLS[getAnswerCell(digit)]?.direction ?? [0, 0, 1];
  const isLow = y < 0;
  return {
    distance: DISTANCE,
    azimuth: Math.atan2(x, z) + (isLow ? 0.42 : 0.78),
    elevation: isLow ? 0.3 : 0.42,
  };
}

/**
 * Between two of the upper answers, where both the digit in the middle and the answers in question
 * are seen best.
 */
export function getErrorView(
  said: number,
  right: number,
): { readonly shot: Shot; readonly cut: Cut } {
  const part = (Math.PI * 2) / 5;
  const [one, other] = [said, right].map((digit) => {
    const [x, , z] = CELLS[getAnswerCell(digit)]?.direction ?? [0, 0, 1];
    return Math.atan2(x, z);
  });
  const getMiss = (azimuth: number) =>
    -Math.min(Math.cos(azimuth - (one ?? 0)), Math.cos(azimuth - (other ?? 0)));
  const azimuth = Array.from({ length: 5 }, (_, index) => (index + 0.5) * part).reduce(
    (best, next) => (getMiss(next) < getMiss(best) - 1e-6 ? next : best),
  );
  return {
    shot: { distance: 4.7, azimuth, elevation: 0.42 },
    cut: { azimuth, ...NARROW_CUT },
  };
}

/** Whether both the wrong and the right answer can be seen from there. For half of all pairs not. */
export function canShowBoth(said: number, right: number): boolean {
  const { azimuth, elevation } = getErrorView(said, right).shot;
  return [said, right].every((digit) => {
    const [x, y, z] = CELLS[getAnswerCell(digit)]?.direction ?? [0, 0, 1];
    const level = x * Math.sin(azimuth) + z * Math.cos(azimuth);
    return level * Math.cos(elevation) + y * Math.sin(elevation) > PLAIN_VIEW;
  });
}

/** Over a window, near enough to see each of its numbers. */
export function getWindowShot(window: number): Shot {
  const [x, y, z] = CELLS[getWindowCell(window)]?.direction ?? [0, 0, 1];
  return { distance: 1.62, azimuth: Math.atan2(x, z), elevation: Math.asin(y) };
}

/** An answer in front, with the windows that speak for it around it. */
export function getAnswerShot(digit: number): Shot {
  const [x, y, z] = CELLS[getAnswerCell(digit)]?.direction ?? [0, 0, 1];
  return {
    distance: DISTANCE,
    azimuth: Math.atan2(x, z) + 0.12,
    elevation: Math.asin(y) * 0.7 + 0.1,
  };
}

/** One of two balls that are compared. */
export const PAIR_SHOT: Shot = { distance: DISTANCE, azimuth: 0.5, elevation: 0.3 };

/** How much room a view needs around its middle, in radii of the ball: a crown of columns more. */
export const REACH = { window: 0.3, ball: 1.04, crown: 1.36, pair: PAIR_SHIFT + 1.12 } as const;

type Size = Pick<Sight, "width" | "height">;
/** Where the stage puts things if nobody says otherwise. */
export const getUsualCentre = ({ width }: Size): Centre =>
  width < SMALL_WIDTH ? [0.5, 0.27] : [0.66, 0.5];

/**
 * Finds room for a view beside the words, which end at `wordsEnd`. If it does not fit where the stage
 * usually puts things, it goes to the middle of the free part, and as far away as it has to.
 */
export function placeBall(
  shot: Shot,
  size: Size,
  wordsEnd: number,
  reach: number,
): { readonly shot: Shot; readonly centre: Centre } {
  const { width, height } = size;
  const centre = getUsualCentre(size);
  const focal = Math.min(width, height) / 2 / Math.tan(LENS_ANGLE / 2);
  const radius = (reach * focal) / shot.distance;
  const middle = centre[0] * width;
  // On a small window the words stand below.
  if (width < SMALL_WIDTH) return { shot, centre };
  if (middle - radius > wordsEnd + MARGIN && middle + radius < width - MARGIN) {
    return { shot, centre };
  }
  const half = Math.max(1, (width - wordsEnd) / 2 - MARGIN);
  return {
    shot: { ...shot, distance: Math.max(shot.distance, (reach * focal) / half) },
    centre: [(wordsEnd + width) / 2 / width, centre[1]],
  };
}

/** The cut that faces the visitor who looks at the answer to this digit. */
export const getWideCut = (digit: number): Cut => ({
  azimuth: getOpenShot(digit).azimuth,
  ...WIDE_CUT,
});

export const getOpening = ({ azimuth, left, right }: Cut): Opening =>
  createOpening(azimuth, [Math.tan(left), Math.tan(right)]);
const CUT_SECONDS = 1.2;
/** Until the light has reached the answer. */
const SIGNAL_SECONDS = 1.5;
const EASE_SECONDS = 0.35;
/** A whole correction, and what happens in it when, as shares. */
const CORRECTION_SECONDS = 2.6;
const TURN = 0.75;
/** Until the new answer is there, the light runs faster than usual. */
const HASTE = SIGNAL_SECONDS / (CORRECTION_SECONDS * (1 - TURN));
/** Height of a full column, and how much of it a small picture has room for. */
export const COLUMN_HEIGHT = 0.34;
const SMALL_COLUMNS = 0.6;
const COLUMN_SECONDS = 0.25;
const COLUMN_FIELDS = 6;
/** How strong the strongest number of a usual window is at the end of the training. */
export const USUAL_STRENGTH = 0.3;
/** A wire of this strength shines fully. */
export const STRONG_WIRE = 0.6;
/** Below that an answer is only one of several guesses, and its wires stay faint. */
const LEAST_SHARE = 0.3;
const WIRE_PARTS = 24;
const WIRE_FIELDS = 10;
export const DIGIT_RADIUS = 0.29;
/** The digit floats a little beside the middle, where the opening shows more of the hollow. */
export const DIGIT_SHIFT = [0.125, 0.055] as const;
/** Looks into the depth of the glass, by the quality of the film. */
const LOOKS = [2, 4, 8, 12] as const;

const SHEET_WIDTH = TILE * TILES_ACROSS;
const SHEET_HEIGHT = (TILE * WINDOW_COUNT) / TILES_ACROSS;

/** Where each place of the retina lies in a tile, as column and row of the slanted grid. */
export const SPOTS = RETINA.map(([x, y]) => {
  const row = Math.round(-y / RETINA_PITCH / (Math.sqrt(3) / 2));
  const column = Math.round(x / RETINA_PITCH - row / 2);
  return [column + (TILE - 1) / 2, row + (TILE - 1) / 2] as const;
});

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));

/**
 * The patterns of all windows side by side. Each is as bright as its strongest number allows. With
 * `change` it paints this instead, as bright as the numbers to which it belongs.
 */
function paintSheet(numbers: Float32Array, change = numbers, factor = 1): Int8Array {
  const sheet = new Int8Array(SHEET_WIDTH * SHEET_HEIGHT);
  for (let window = 0; window < WINDOW_COUNT; window += 1) {
    let strongest = 0;
    for (let place = 0; place < RETINA_SIZE; place += 1) {
      strongest = Math.max(strongest, Math.abs(numbers[place * WINDOW_COUNT + window] ?? 0));
    }
    // The shader multiplies by 1.2 again, so that nothing is cut off.
    const scale = ((127 / 1.2) * factor) / (0.9 * strongest + 0.1 * USUAL_STRENGTH);
    const left = (window % TILES_ACROSS) * TILE;
    const top = Math.floor(window / TILES_ACROSS) * TILE;
    SPOTS.forEach(([column, row], place) => {
      const value = (change[place * WINDOW_COUNT + window] ?? 0) * scale;
      sheet[(top + row) * SHEET_WIDTH + left + column] = Math.max(-127, Math.min(127, value));
    });
  }
  return sheet;
}

/** How near every place is to the line of a digit. 0.5 is the edge of the line. */
function createSigns(): Uint8Array {
  const signs = new Uint8Array(SIGN_SIZE * SIGN_SIZE * ANSWER_COUNT);
  DIGIT_FORMS.forEach(([form = []], digit) => {
    for (let place = 0; place < SIGN_SIZE * SIGN_SIZE; place += 1) {
      const [column, row] = [place % SIGN_SIZE, Math.floor(place / SIGN_SIZE)];
      const x = (((column + 0.5) / SIGN_SIZE) * 2 - 1) * SIGN_REACH;
      const y = (1 - ((row + 0.5) / SIGN_SIZE) * 2) * SIGN_REACH;
      const near = 0.5 + (0.1 - getDistanceToLines(form, x, y)) / 0.8;
      signs[(row * ANSWER_COUNT + digit) * SIGN_SIZE + column] = clamp(near) * 255;
    }
  });
  return signs;
}

/** The numbers on the graphics card that belong to one of the two balls. */
interface Glass {
  readonly life: WebGLTexture;
  readonly states: WebGLTexture;
  readonly wires: Mesh;
  wireCount: number;
}

/** Something that glides to where it is wanted. */
interface Glide {
  from: number;
  to: number;
  value: number;
  time: number;
  seconds: number;
}
const createGlide = (value: number): Glide => ({
  from: value,
  to: value,
  value,
  time: 1,
  seconds: 1,
});
function send(glide: Glide, to: number, seconds: number): void {
  if (glide.to === to) return;
  Object.assign(glide, { from: glide.value, to, time: 0, seconds });
}
function pass(glide: Glide, seconds: number): void {
  if (glide.time === 1) return;
  glide.time = Math.min(1, glide.time + seconds / Math.max(1e-3, glide.seconds));
  glide.value = glide.from + (glide.to - glide.from) * ease(glide.time);
}
/** Goes a part of the way to a goal, and arrives. Returns what is still missing. */
function follow(row: Float32Array, place: number, goal: number, part: number): number {
  const miss = goal - (row[place] ?? 0);
  const isThere = Math.abs(miss) * (1 - part) < 0.004;
  row[place] = isThere ? goal : (row[place] ?? 0) + miss * part;
  return isThere ? 0 : Math.abs(miss);
}
const getPart = (seconds: number, whole: number) => 1 - Math.exp((-3 * seconds) / whole);

/** The programs of the graphics card. */
interface Programs {
  /** Fills the table of cells once. */
  readonly map: Program;
  readonly ball: Program;
  /** The same ball with a cut. It takes the card twice as long, so it may still be on its way. */
  readonly openBall: StartedProgram;
  readonly wire: Program;
  readonly digit: Program;
  readonly column: Program;
}

class Ball implements BallScene {
  private readonly gl: WebGL2RenderingContext;
  private readonly programs: Programs;
  /** The program for an opened ball, as soon as the card has translated it. */
  private openBall: Program | null = null;
  private readonly empty: WebGLVertexArrayObject;
  private readonly map: WebGLTexture;
  private readonly cells: WebGLTexture;
  private readonly signs: WebGLTexture;
  private readonly picture: WebGLTexture;
  private readonly change: WebGLTexture;
  private readonly columns: Mesh;
  private readonly main: Glass;
  private readonly other: Glass;

  private readonly kept: (Float32Array | undefined)[] = [];
  private count = 0;
  private reached = 0;
  private readonly moment = { value: 0, goal: 0, pace: 0, speed: 0 };
  private readonly open = createGlide(0);
  private readonly azimuth = createGlide(0);
  private readonly left = createGlide(WIDE_CUT.left);
  private readonly right = createGlide(WIDE_CUT.right);
  private wiresOf = -1;
  private rings: readonly [number, number, number, number] = [-9, -9, -9, -9];

  private hasPicture = false;
  private answer: DigitAnswer | null = null;
  private signal = SIGNAL_SECONDS;
  private pace = 1;
  private correction: Correction | null = null;
  /** How far the correction has come, and whether it stands still there. */
  private progress = 0;
  private isHeld = false;
  /** How much each window has contributed to the error, from 0 to 1. */
  private readonly blame = new Float32Array(WINDOW_COUNT);
  private asked: number | null = null;
  private rates: Float32Array | null = null;
  private readonly heights = new Float32Array(ANSWER_COUNT);
  private areColumnsSettled = true;
  private switchedOff: ReadonlySet<number> = new Set();
  private chosen: number | null = null;
  private pair: Float32Array | null = null;
  private shown: "both" | "left" | "right" = "both";
  private follower: ((sight: Sight) => void) | null = null;
  /** Four numbers for each cell: what the shader shows, and what it leads to. */
  private readonly state = new Float32Array(CELL_COUNT * 4);
  private readonly before = new Float32Array(CELL_COUNT);
  private isStateSettled = false;
  private isGone = false;

  constructor(gl: WebGL2RenderingContext, programs: Programs) {
    this.gl = gl;
    this.programs = programs;
    this.empty = gl.createVertexArray();
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.cells = this.createTexture(gl.TEXTURE_2D, gl.NEAREST);
    const shapes = CELLS.flatMap(({ direction, right, up, radius }) => [
      ...[...right, 1 / radius],
      ...[...up, 0],
      ...[...direction, 0],
    ]);
    gl.texImage2D(
      ...([gl.TEXTURE_2D, 0, gl.RGBA32F, 3, CELL_COUNT, 0] as const),
      ...([gl.RGBA, gl.FLOAT, Float32Array.from(shapes)] as const),
    );
    this.map = this.createMap();
    this.signs = this.createTexture(gl.TEXTURE_2D, gl.LINEAR);
    gl.texImage2D(
      ...([gl.TEXTURE_2D, 0, gl.R8, SIGN_SIZE * ANSWER_COUNT, SIGN_SIZE, 0] as const),
      ...([gl.RED, gl.UNSIGNED_BYTE, createSigns()] as const),
    );
    this.picture = this.createTexture(gl.TEXTURE_2D, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, TILE, TILE);
    this.change = this.createTexture(gl.TEXTURE_2D, gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8_SNORM, SHEET_WIDTH, SHEET_HEIGHT);
    this.columns = this.createColumns();
    this.main = this.createGlass();
    this.other = this.createGlass();
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8_SNORM, SHEET_WIDTH, SHEET_HEIGHT, 1);
  }

  readonly setLayer = (moment: number, numbers: Float32Array, count: number): void => {
    if (this.count === 0) {
      this.count = count;
      this.useLife(this.main);
      const { gl } = this;
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8_SNORM, SHEET_WIDTH, SHEET_HEIGHT, count);
    }
    this.kept[moment] = numbers;
    this.reached = Math.max(this.reached, moment);
    this.loadSheet(this.main, moment, numbers);
    if (moment === this.wiresOf) this.wiresOf = -1;
  };

  readonly setMoment = (moment: number, seconds = 0): void => {
    if (seconds > 0) {
      Object.assign(this.moment, { goal: moment, pace: (this.count - 1) / seconds });
    } else {
      Object.assign(this.moment, { value: moment, goal: moment, speed: 0 });
    }
  };

  readonly setCut = (cut: Cut | null): void => {
    if (cut) {
      const { azimuth, left, right } = cut;
      // A closed ball can be opened anywhere, an open one moves its cut there the short way round.
      if (this.open.value === 0) {
        Object.assign(this.azimuth, createGlide(azimuth));
        Object.assign(this.left, createGlide(left));
        Object.assign(this.right, createGlide(right));
      } else {
        const turn = Math.PI * 2;
        const { value } = this.azimuth;
        const way = ((((azimuth - value) % turn) + turn * 1.5) % turn) - turn / 2;
        if (Math.abs(way) > 1e-6) send(this.azimuth, value + way, CUT_SECONDS);
        send(this.left, left, CUT_SECONDS);
        send(this.right, right, CUT_SECONDS);
      }
    }
    send(this.open, cut ? 1 : 0, CUT_SECONDS);
  };

  readonly setDigit = (
    picture: Float32Array | null,
    answer: DigitAnswer | null,
    isStaged = false,
  ): void => {
    CELLS.forEach((_, cell) => {
      this.before[cell] = isStaged ? (this.state[cell * 4] ?? 0) : 0;
    });
    this.answer = answer;
    this.hasPicture = picture !== null;
    this.signal = isStaged ? 0 : SIGNAL_SECONDS;
    this.pace = 1;
    this.isStateSettled = false;
    this.wiresOf = -1;
    if (!picture) return;
    const { gl } = this;
    const bytes = new Uint8Array(TILE * TILE);
    SPOTS.forEach(([column, row], place) => {
      bytes[row * TILE + column] = (picture[place] ?? 0) * 255;
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TILE, TILE, gl.RED, gl.UNSIGNED_BYTE, bytes);
  };

  readonly setSwitchedOff = (windows: ReadonlySet<number>): void => {
    this.switchedOff = windows;
    this.isStateSettled = false;
    this.wiresOf = -1;
  };

  readonly setChosen = (window: number | null): void => {
    this.chosen = window;
    this.isStateSettled = false;
  };

  readonly setPair = (
    numbers: Float32Array | null,
    shown: "both" | "left" | "right" = "both",
  ): void => {
    this.shown = shown;
    if (numbers === this.pair) return;
    this.pair = numbers;
    if (!numbers) return;
    this.loadSheet(this.other, 0, numbers);
    this.loadWires(this.other, numbers, null, new Set());
  };

  readonly setColumns = (rates: Float32Array | null, right: number | null = null): void => {
    this.rates = rates;
    this.asked = right;
    this.areColumnsSettled = false;
    this.isStateSettled = false;
  };

  readonly setCorrection = (correction: Correction | null, progress?: number): void => {
    const isNew = correction !== this.correction;
    this.correction = correction;
    this.isHeld = progress !== undefined;
    this.progress = progress ?? 0;
    this.isStateSettled = false;
    this.wiresOf = -1;
    if (!correction || !isNew) return;
    const { gl } = this;
    const { before, wires, windows, numbers, factor } = correction.step;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.change);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const sheet = paintSheet(numbers, windows, factor);
    gl.texSubImage2D(
      ...([gl.TEXTURE_2D, 0, 0, 0, SHEET_WIDTH, SHEET_HEIGHT] as const),
      ...([gl.RED, gl.BYTE, sheet] as const),
    );
    // The error of a window is what its wires bring back to it.
    this.blame.fill(0);
    for (let wire = 0; wire < wires.length; wire += 1) {
      const [digit, window] = [Math.floor(wire / WINDOW_COUNT), wire % WINDOW_COUNT];
      if ((before.light[window] ?? 0) === 0) continue;
      const miss = (before.shares[digit] ?? 0) - (digit === correction.right ? 1 : 0);
      // The wire as it was before the step.
      const weight = (numbers[WIRES_START + wire] ?? 0) - (wires[wire] ?? 0);
      this.blame[window] = (this.blame[window] ?? 0) + miss * weight;
    }
    const most = this.blame.reduce((high, value) => Math.max(high, Math.abs(value)), 1e-9);
    this.blame.forEach((value, window) => {
      this.blame[window] = Math.min(1, (2.2 * Math.abs(value)) / most);
    });
  };

  readonly setRings = (moments: readonly number[]): void => {
    const [a = -9, b = -9, c = -9, d = -9] = moments.map((moment) => this.toRadius(moment));
    this.rings = [a, b, c, d];
  };

  readonly getEdge = (moment: number): Vector | null => {
    if (this.open.value < 0.9 || this.pair || moment > this.moment.value + 0.5) return null;
    const { forward, right, sides } = this.opening;
    const radius = this.toRadius(moment) / Math.hypot(1, sides[1]);
    const at = (axis: 0 | 2) => (forward[axis] + right[axis] * sides[1]) * radius;
    return [at(0), 0, at(2)];
  };

  readonly setFollower = (follower: ((sight: Sight) => void) | null): void => {
    this.follower = follower;
  };

  readonly find = (sight: Sight, x: number, y: number): BallTarget | null => {
    if (this.pair) return null;
    const { eye, rays, width, height } = sight;
    const [across, down] = [(x / width) * 2 - 1, 1 - (y / height) * 2];
    const way = [0, 1, 2].map(
      (axis) => (rays[axis] ?? 0) * across + (rays[3 + axis] ?? 0) * down + (rays[6 + axis] ?? 0),
    );
    const length = Math.hypot(...way);
    const look: Vector = [(way[0] ?? 0) / length, (way[1] ?? 0) / length, (way[2] ?? 0) / length];
    const hit = traceBall(eye, look, this.radius, this.open.to === 1 ? this.opening : null);
    if (!hit || hit.kind === "hollow") return null;
    const cell = findCell(hit.place);
    const meaning = getMeaning(cell);
    if (!meaning) return null;
    const share = (Math.hypot(...hit.place) - CORE_RADIUS) / (1 - CORE_RADIUS);
    return {
      ...meaning,
      cell: meaning.kind === "window" ? findPlace(cell, hit.place) : null,
      moment: Math.min(this.reached, Math.round(clamp(share) * Math.max(0, this.count - 1))),
    };
  };

  readonly draw = (view: SceneView): void => {
    if (this.count === 0) return;
    this.live(view.isCalm ? 10 : view.step);
    this.follower?.(view);
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    if (!this.pair) {
      this.drawBall(view, this.main, [0, 0, 0]);
      return;
    }
    const { right } = view;
    const shift = this.shown === "both" ? PAIR_SHIFT : 0;
    if (this.shown !== "right") {
      this.drawBall(view, this.other, [-right[0] * shift, -right[1] * shift, -right[2] * shift]);
    }
    if (this.shown !== "left") {
      this.drawBall(view, this.main, [right[0] * shift, right[1] * shift, right[2] * shift]);
    }
  };

  readonly getFinish = () => ({ exposure: 1, bloom: 0.22 });

  readonly isMoving = (): boolean =>
    this.moment.value !== this.moment.goal ||
    [this.open, this.azimuth, this.left, this.right].some(({ time }) => time < 1) ||
    !this.isStateSettled ||
    !this.areColumnsSettled ||
    (this.correction !== null && !this.isHeld) ||
    (this.hasPicture && this.signal < SIGNAL_SECONDS);

  readonly dispose = (): void => {
    this.isGone = true;
    const { gl, main, other } = this;
    const shared = [this.map, this.cells, this.signs, this.picture, this.change];
    for (const texture of [...shared, main.life, main.states, other.life, other.states]) {
      gl.deleteTexture(texture);
    }
    main.wires.remove();
    other.wires.remove();
    this.columns.remove();
    gl.deleteVertexArray(this.empty);
    const { map, ball, openBall, wire, digit, column } = this.programs;
    for (const { program } of [map, ball, wire, digit, column]) gl.deleteProgram(program);
    openBall.remove();
  };

  /** How far the ball has grown. */
  private get radius(): number {
    return this.toRadius(this.moment.value);
  }

  private toRadius(moment: number): number {
    return CORE_RADIUS + ((1 - CORE_RADIUS) * moment) / Math.max(1, this.count - 1);
  }

  private get opening(): Opening {
    const { azimuth, left, right, open } = this;
    return createOpening(azimuth.value, [
      Math.tan(left.value * open.value),
      Math.tan(right.value * open.value),
    ]);
  }

  /** Lets time pass for everything that glides. */
  private live(seconds: number): void {
    this.grow(seconds);
    for (const glide of [this.azimuth, this.left, this.right]) pass(glide, seconds);
    // A card that refuses the opened ball keeps the closed one.
    const { openBall, ball } = this.programs;
    if (!this.openBall && openBall.isReady()) this.openBall = openBall.getProgram() ?? ball;
    if (this.openBall) pass(this.open, seconds);
    this.correct(seconds);
    this.signal = Math.min(SIGNAL_SECONDS, this.signal + seconds * this.pace);
    if (!this.isStateSettled) this.settleStates(seconds);
    if (!this.areColumnsSettled) this.settleColumns(seconds);
    const now = Math.round(this.moment.value);
    const numbers = this.kept[Math.min(now, this.reached)];
    if (now === this.wiresOf || !numbers) return;
    this.wiresOf = now;
    this.loadWires(this.main, numbers, this.answer, this.switchedOff);
  }

  /** Lets the correction go on. At its turn the network becomes the one that has learned. */
  private correct(seconds: number): void {
    const { correction } = this;
    if (!correction || this.isHeld) return;
    this.isStateSettled = false;
    this.progress = Math.min(1, this.progress + seconds / CORRECTION_SECONDS);
    if (this.progress < TURN) return;
    const { step, right } = correction;
    this.correction = null;
    this.showStep(step, right);
    // The windows are dark by now. The old answer shines on until the new one takes its place.
    CELLS.forEach((_, cell) => {
      this.before[cell] = getMeaning(cell)?.kind === "answer" ? (this.state[cell * 4] ?? 0) : 0;
    });
    this.signal = Math.min(SIGNAL_SECONDS, (this.progress - TURN) * CORRECTION_SECONDS * HASTE);
    this.pace = HASTE;
  }

  /** The network as it is after a step, with its answer and its columns. */
  readonly showStep = ({ numbers, after, ratesAfter }: StepResult, right: number): void => {
    this.setLayer(this.reached, numbers, this.count);
    this.answer = after;
    this.signal = SIGNAL_SECONDS;
    this.wiresOf = -1;
    this.setColumns(ratesAfter, right);
  };

  private settleColumns(seconds: number): void {
    const part = getPart(seconds, COLUMN_SECONDS);
    let rest = 0;
    this.heights.forEach((_, digit) => {
      rest += follow(this.heights, digit, this.rates?.[digit] ?? 0, part);
    });
    this.areColumnsSettled = rest === 0;
    const row = CELLS.slice(1, 1 + ANSWER_COUNT).flatMap(({ direction }, digit) => {
      const isAsked = digit === this.asked ? 1 : 0;
      const height = this.heights[digit] ?? 0;
      return [...direction, 1, isAsked, 1, ...direction, height, isAsked, 0];
    });
    updateMesh(this.gl, this.columns, Float32Array.from(row), 1);
  }

  /** Follows the training, never faster than it was asked to, and comes to rest softly. */
  private grow(seconds: number): void {
    const { moment } = this;
    const gap = moment.goal - moment.value;
    if (gap === 0) return;
    const wanted = Math.sign(gap) * Math.min(moment.pace, Math.abs(gap) * 4);
    moment.speed += (wanted - moment.speed) * (1 - Math.exp(-9 * seconds));
    const way = moment.speed * seconds;
    const isThere = Math.abs(gap) < 0.02 || way / gap >= 1;
    moment.value = isThere ? moment.goal : moment.value + way;
    if (isThere) moment.speed = 0;
  }

  private settleStates(seconds: number): void {
    const { state, before, answer, gl, correction, progress } = this;
    const part = getPart(seconds, EASE_SECONDS);
    let rest = SIGNAL_SECONDS - this.signal;
    const strongest = answer ? Math.max(...answer.light) || 1 : 1;
    const [windows, answers] = [ease(this.signal / 0.5), ease((this.signal - 1) / 0.35)];
    // While the windows change, their own light would only hide how.
    const calm = correction ? 1 - ease(progress / 0.3) : 1;
    const isBack = correction !== null && progress < TURN;
    CELLS.forEach((_, cell) => {
      const { kind, index } = getMeaning(cell) ?? { kind: "answer", index: -1 };
      const values = kind === "window" ? answer?.light : answer?.shares;
      const goal = (values?.[index] ?? 0) / (kind === "window" ? strongest : 1);
      const share = kind === "window" ? windows * calm : answers;
      const light = kind === "window" ? 1 - windows : 1 - answers;
      state[cell * 4] = goal * share + (before[cell] ?? 0) * light;
      if (kind === "answer") {
        rest += follow(state, cell * 4 + 3, index >= 0 && index === this.asked ? 1 : 0, part);
        return;
      }
      rest += follow(state, cell * 4 + 1, this.switchedOff.has(index) ? 1 : 0, part);
      rest += follow(state, cell * 4 + 2, index === this.chosen ? 1 : 0, part);
      // The rings light up when the error has reached the windows.
      const blame = isBack && progress > 0.24 ? (this.blame[index] ?? 0) : 0;
      rest += follow(state, cell * 4 + 3, blame, this.isHeld ? 1 : part);
    });
    this.isStateSettled = rest === 0;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.main.states);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CELL_COUNT, 1, gl.RGBA, gl.FLOAT, state);
  }

  private drawBall(view: SceneView, glass: Glass, middle: Vector): void {
    const { gl, count, signal } = this;
    const { wire, digit, column } = this.programs;
    const { right, up, forward, share, quality } = view;
    const isMain = glass === this.main;
    const isCut = isMain && !this.pair && this.open.value > 0;
    const ball = isCut ? (this.openBall ?? this.programs.ball) : this.programs.ball;
    const eye: Vector = [view.eye[0] - middle[0], view.eye[1] - middle[1], view.eye[2] - middle[2]];
    const distance = Math.hypot(...eye);
    const [near, far] = [Math.max(0.02, distance - 1.3), distance + 2];
    const matrix = view.getMatrix(1, near, far, middle);
    const pixel = 1 / (view.focal * view.ratio);
    const radius = isMain ? this.radius : 1;
    const lamp = isMain && this.hasPicture && !this.pair ? ease(signal / 0.3) : 0;

    gl.useProgram(ball.program);
    this.bind(ball, "life", 0, gl.TEXTURE_2D_ARRAY, glass.life);
    this.bind(ball, "map", 1, gl.TEXTURE_2D, this.map);
    this.bind(ball, "cells", 2, gl.TEXTURE_2D, this.cells);
    this.bind(ball, "states", 3, gl.TEXTURE_2D, glass.states);
    this.bind(ball, "signs", 4, gl.TEXTURE_2D, this.signs);
    this.bind(ball, "change", 5, gl.TEXTURE_2D, this.change);
    const { progress } = this;
    const isCorrecting = isMain && this.correction !== null;
    const shown = ease((progress - 0.35) / 0.15) * (1 - ease((progress - 0.68) / 0.07));
    gl.uniform1f(ball.find("changed"), isCorrecting ? shown : 0);
    gl.uniform3f(ball.find("eye"), ...eye);
    gl.uniform3f(ball.find("forward"), ...forward);
    gl.uniformMatrix3fv(ball.find("rays"), false, view.rays);
    gl.uniformMatrix3fv(ball.find("toCamera"), false, [
      ...[right[0], up[0], -forward[0]],
      ...[right[1], up[1], -forward[1]],
      ...[right[2], up[2], -forward[2]],
    ]);
    gl.uniform2f(ball.find("depthRange"), near, far);
    gl.uniform1f(ball.find("pixel"), pixel);
    gl.uniform1f(ball.find("share"), share);
    gl.uniform1f(ball.find("reach"), radius);
    gl.uniform1f(ball.find("lastLayer"), Math.max(1, count - 1));
    // The second ball has no past, so all of its glass shows the end.
    gl.uniform1f(ball.find("lastMoment"), isMain ? this.reached : 0);
    gl.uniform1i(ball.find("looks"), LOOKS[quality]);
    gl.uniform1i(ball.find("isFine"), quality > 1 ? 1 : 0);
    gl.uniform1f(ball.find("lamp"), lamp);
    gl.uniform1f(ball.find("hasAnswer"), isMain && this.answer ? ease(signal / 0.5) : 0);
    gl.uniform4f(ball.find("rings"), ...this.rings);
    gl.uniform4f(ball.find("lampPlace"), ...this.findLamp(view), DIGIT_RADIUS);
    this.sendCut(ball, isCut);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Light on top of the glass, which hides whatever is behind it.
    gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(wire.program);
    gl.uniformMatrix4fv(wire.find("matrix"), false, matrix);
    gl.uniform3f(wire.find("eye"), ...eye);
    gl.uniform1f(wire.find("reach"), radius);
    gl.uniform1f(wire.find("pixel"), pixel);
    gl.uniform1f(wire.find("share"), share);
    gl.uniform1f(wire.find("front"), 1.12 * ease((signal - 0.4) / 0.7));
    gl.uniform1f(
      wire.find("back"),
      isCorrecting ? progress / 0.3 + 3 * ease((progress - 0.3) / 0.2) : -1,
    );
    this.sendCut(wire, isCut);
    drawMesh(gl, glass.wires, gl.TRIANGLE_STRIP, { times: glass.wireCount });

    if (isMain && !this.pair && this.heights.some((height) => height > 0)) {
      gl.useProgram(column.program);
      gl.uniformMatrix4fv(column.find("matrix"), false, matrix);
      gl.uniform3f(column.find("eye"), ...eye);
      gl.uniform1f(column.find("reach"), radius);
      const isSmall = view.width < SMALL_WIDTH;
      gl.uniform1f(column.find("tall"), COLUMN_HEIGHT * (isSmall ? SMALL_COLUMNS : 1));
      gl.uniform1f(column.find("pixel"), pixel);
      gl.uniform1f(column.find("share"), share);
      drawMesh(gl, this.columns, gl.TRIANGLE_STRIP, { times: 2 * ANSWER_COUNT });
    }

    if (lamp > 0 && this.open.value > 0) {
      gl.useProgram(digit.program);
      this.bind(digit, "picture", 0, gl.TEXTURE_2D, this.picture);
      gl.uniformMatrix4fv(digit.find("matrix"), false, matrix);
      gl.uniform3f(digit.find("right"), ...right);
      gl.uniform3f(digit.find("up"), ...up);
      gl.uniform3f(digit.find("middle"), ...this.findLamp(view));
      gl.uniform1f(digit.find("size"), DIGIT_RADIUS);
      gl.uniform1f(digit.find("footprint"), (pixel * distance) / DIGIT_RADIUS);
      gl.uniform1f(digit.find("share"), share * lamp);
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Where the digit floats, always turned to the visitor. */
  private findLamp({ right, up }: SceneView): Vector {
    // A narrow opening is even on both sides, a wide one shows more of the right.
    const x = DIGIT_SHIFT[0] * Math.min(1, Math.max(0, this.right.value - this.left.value));
    const y = DIGIT_SHIFT[1];
    const at = (axis: 0 | 1 | 2) => right[axis] * x + up[axis] * y;
    return [at(0), at(1), at(2)];
  }

  private sendCut(program: Program, isCut: boolean): void {
    const faces = isCut ? getFaces(this.opening).flat() : new Float32Array(9);
    this.gl.uniform3fv(program.find("faces"), faces);
  }

  private loadWires(
    glass: Glass,
    numbers: Float32Array,
    answer: DigitAnswer | null,
    switchedOff: ReadonlySet<number>,
  ): void {
    const row: number[] = [];
    const strongest = answer ? Math.max(...answer.light) || 1 : 1;
    const { correction } = this;
    for (let digit = 0; digit < ANSWER_COUNT; digit += 1) {
      const to = CELLS[getAnswerCell(digit)];
      const isSaid = (answer?.shares[digit] ?? 0) > LEAST_SHARE;
      for (let window = 0; window < WINDOW_COUNT; window += 1) {
        const wire = numbers[WIRES_START + digit * WINDOW_COUNT + window] ?? 0;
        const from = CELLS[getWindowCell(window)];
        if (wire < THIN_WIRE || switchedOff.has(window) || !from || !to) continue;
        const strength = Math.min(1, wire / STRONG_WIRE);
        const light = ((answer?.light[window] ?? 0) / strongest) * strength;
        const isMissed = digit === correction?.right || digit === correction?.step.before.digit;
        // Back runs the error, as strong as the wire, and only to windows that had given light.
        const error = isMissed && light > 0 ? Math.min(1, 0.25 + strength) : 0;
        row.push(...from.direction, from.radius, ...to.direction, to.radius);
        row.push(strength, correction ? error : light * light * (isSaid ? 1 : 0.35));
      }
    }
    glass.wireCount = row.length / WIRE_FIELDS;
    if (glass.wireCount > 0) updateMesh(this.gl, glass.wires, Float32Array.from(row), 1);
  }

  private loadSheet(glass: Glass, layer: number, numbers: Float32Array): void {
    // The page may take the stage away before an exhibit has tidied up behind itself.
    if (this.isGone) return;
    const { gl } = this;
    this.useLife(glass);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(
      ...([gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SHEET_WIDTH, SHEET_HEIGHT, 1] as const),
      ...([gl.RED, gl.BYTE, paintSheet(numbers)] as const),
    );
  }

  private useLife({ life }: Glass): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, life);
  }

  private createGlass(): Glass {
    const { gl } = this;
    const corners = Array.from({ length: WIRE_PARTS + 1 }, (_, part) => [
      ...[part / WIRE_PARTS, -1],
      ...[part / WIRE_PARTS, 1],
    ]).flat();
    const wires = loadMesh(gl, this.programs.wire, Float32Array.from(corners), [["corner", 2]], {
      blocks: [
        [
          new Float32Array(ANSWER_COUNT * WINDOW_COUNT * WIRE_FIELDS),
          [
            ["from", 4, 1],
            ["to", 4, 1],
            ["state", 2, 1],
          ],
        ],
      ],
    });
    const states = this.createTexture(gl.TEXTURE_2D, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, CELL_COUNT, 1);
    // Bound last, so that the caller can say how many layers it has.
    const life = this.createTexture(gl.TEXTURE_2D_ARRAY, gl.LINEAR);
    return { life, states, wires, wireCount: 0 };
  }

  private createColumns(): Mesh {
    const corners = Float32Array.of(0, -1, 0, 1, 1, -1, 1, 1);
    return loadMesh(this.gl, this.programs.column, corners, [["corner", 2]], {
      blocks: [
        [
          new Float32Array(2 * ANSWER_COUNT * COLUMN_FIELDS),
          [
            ["foot", 4, 1],
            ["state", 2, 1],
          ],
        ],
      ],
    });
  }

  /** The cell in every direction, painted by the card itself, which is much quicker at it. */
  private createMap(): WebGLTexture {
    const { gl } = this;
    const { map } = this.programs;
    const texture = this.createTexture(gl.TEXTURE_2D, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, MAP_WIDTH, MAP_HEIGHT);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(
      ...([gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0] as const),
    );
    gl.viewport(0, 0, MAP_WIDTH, MAP_HEIGHT);
    gl.disable(gl.BLEND);
    gl.useProgram(map.program);
    this.bind(map, "directions", 0, gl.TEXTURE_2D, this.cells);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    return texture;
  }

  private createTexture(target: number, filter: number): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(target, texture);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(target, name, value);
    }
    return texture;
  }

  private bind(
    program: Program,
    name: string,
    unit: number,
    target: number,
    texture: WebGLTexture,
  ): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, texture);
    gl.uniform1i(program.find(name), unit);
  }
}

export const createBallScene: CreateScene<BallScene> = async (gl, signal) => {
  const started = [
    startProgram(gl, PICTURE_VERTEX, MAP_FRAGMENT),
    startProgram(gl, PICTURE_VERTEX, createBallFragment(false)),
    startProgram(gl, WIRE_VERTEX, WIRE_FRAGMENT),
    startProgram(gl, DIGIT_VERTEX, DIGIT_FRAGMENT),
    startProgram(gl, COLUMN_VERTEX, COLUMN_FRAGMENT),
  ] as const;
  const openBall = startProgram(gl, PICTURE_VERTEX, createBallFragment(true));
  const programs = await waitForPrograms(started, signal);
  if (!programs) {
    openBall.remove();
    return null;
  }
  const [map, ball, wire, digit, column] = programs;
  return new Ball(gl, { map, ball, openBall, wire, digit, column });
};
