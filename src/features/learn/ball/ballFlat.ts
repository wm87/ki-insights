import {
  DIGIT_FORMS,
  getDistanceToLines,
  RETINA_PITCH,
  RETINA_SIZE,
} from "../../../domain/learning/digits";
import {
  ANSWER_COUNT,
  CELLS,
  CORE_RADIUS,
  getAnswerCell,
  getFaces,
  getMeaning,
  getWindowCell,
  isOpened,
  PANE_FILL,
  traceBall,
  WINDOW_COUNT,
  type GlassHit,
  type Opening,
} from "../../../domain/learning/glassBall";
import {
  NUMBER_COUNT,
  THIN_WIRE,
  WIRES_START,
  type DigitAnswer,
} from "../../../domain/learning/windowNet";
import type { Vector } from "../../../lib/matrix";
import type { Shot } from "../../../stage/scene";
import { LENS_ANGLE } from "../../../universe/camera";
import {
  COLUMN_HEIGHT,
  DIGIT_RADIUS,
  DIGIT_SHIFT,
  SPOTS,
  STRONG_WIRE,
  USUAL_STRENGTH,
} from "./ballScene";
import { TILE } from "./ballShaders";

/**
 * The glass is worked out for so many places across and then drawn in the size of the picture. A
 * draft follows a hand, and the fine picture comes as soon as it rests.
 */
const GLASS_SIZE = { draft: 300, fine: 760 } as const;
/** Parts of a column, each of which may be hidden by the ball. */
const COLUMN_PARTS = 24;
/** Pixels of the finished picture, in which wires and lamps are drawn sharply. */
const PICTURE_SIZE = 960;
const MAP = { width: 1024, height: 512 } as const;

type Light = [red: number, green: number, blue: number];
const WARM: Vector = [1, 0.58, 0.22];

/** Everything that decides how the ball looks. */
export interface FlatBall {
  /** The numbers of all moments one after the other, as in a `BallRecord`. */
  readonly layers: Float32Array;
  readonly moment: number;
  /** Numbers that the surface shows instead of those of the moment, after a learning step. */
  readonly surface?: Float32Array;
  readonly opening: Opening | null;
  readonly picture: Float32Array | null;
  readonly answer: DigitAnswer | null;
  readonly switchedOff: ReadonlySet<number>;
  readonly view: Shot;
  /** Columns on the ten answers, and the digit that would have been right. */
  readonly rates?: Float32Array;
  readonly right?: number;
  /** What a learning step changes in the patterns, and how much stronger it is drawn. */
  readonly change?: { readonly windows: Float32Array; readonly factor: number };
  /** Moments that are marked in the cut as rings. They may lie between two that are kept. */
  readonly rings?: readonly number[];
}

/** What is the same for every look into one picture. */
interface Studio {
  readonly eye: Vector;
  readonly faces: readonly Vector[];
  /** Radii of the rings in the cut. */
  readonly rings: readonly number[];
  /** Size of a place of the glass at a distance of 1. */
  readonly pixel: number;
}

/** The cell in every direction. Walks from cell to cell, because the next one is always close. */
function createCellMap({ width, height }: typeof MAP): Uint8Array {
  const map = new Uint8Array(width * height);
  let cell = 0;
  for (let row = 0; row < height; row += 1) {
    const down = ((row + 0.5) / height) * Math.PI;
    for (let column = 0; column < width; column += 1) {
      const angle = ((column + 0.5) / width) * 2 * Math.PI;
      const [x, z] = [Math.sin(down) * Math.sin(angle), Math.sin(down) * Math.cos(angle)];
      const y = Math.cos(down);
      for (let before = -1; before !== cell;) {
        before = cell;
        const here = CELLS[cell];
        if (!here) break;
        let most = here.direction[0] * x + here.direction[1] * y + here.direction[2] * z;
        for (const neighbour of here.neighbours) {
          const [a, b, c] = CELLS[neighbour]?.direction ?? here.direction;
          const share = a * x + b * y + c * z;
          if (share <= most) continue;
          most = share;
          cell = neighbour;
        }
      }
      map[row * width + column] = cell;
    }
  }
  return map;
}

/** What never changes and is only needed on devices that draw this way. */
interface Tables {
  readonly map: Uint8Array;
  /** Which number lies at a spot of the slanted grid of a window, or 65,535. */
  readonly places: Uint16Array;
}
let tables: Tables | null = null;

function getTables(): Tables {
  if (tables) return tables;
  const places = new Uint16Array(TILE * TILE).fill(0xffff);
  SPOTS.forEach(([column, row], place) => {
    places[row * TILE + column] = place;
  });
  tables = { map: createCellMap(MAP), places };
  return tables;
}

/** How strong the strongest number of every window is at every moment, so that all can be compared. */
const scales = new WeakMap<Float32Array, Float32Array>();
function getScale(layers: Float32Array, layer: number, window: number): number {
  let known = scales.get(layers);
  if (!known) {
    known = new Float32Array((layers.length / NUMBER_COUNT) * WINDOW_COUNT);
    scales.set(layers, known);
  }
  const index = layer * WINDOW_COUNT + window;
  const before = known[index] ?? 0;
  if (before > 0) return before;
  let strongest = 0;
  for (let place = 0; place < RETINA_SIZE; place += 1) {
    const value = layers[layer * NUMBER_COUNT + place * WINDOW_COUNT + window] ?? 0;
    strongest = Math.max(strongest, Math.abs(value));
  }
  const scale = 1 / (0.9 * strongest + 0.1 * USUAL_STRENGTH);
  known[index] = scale;
  return scale;
}

/** The number of the honeycomb cell at a place of a pane, or -1 beside the raster. */
function findNumber(x: number, y: number, places: Uint16Array): number {
  const row = y / (PANE_FILL * RETINA_PITCH) / (Math.sqrt(3) / -2);
  const column = x / (PANE_FILL * RETINA_PITCH) - row / 2;
  const rest = -column - row;
  let [nearColumn, nearRow] = [Math.round(column), Math.round(row)];
  const nearRest = Math.round(rest);
  const [a, b] = [Math.abs(nearColumn - column), Math.abs(nearRow - row)];
  const c = Math.abs(nearRest - rest);
  if (a > b && a > c) nearColumn = -nearRow - nearRest;
  else if (b > c) nearRow = -nearColumn - nearRest;
  const middle = (TILE - 1) / 2;
  if (Math.abs(nearRow) > middle || Math.abs(nearColumn) > middle) return -1;
  const place = places[(nearRow + middle) * TILE + nearColumn + middle] ?? 0xffff;
  return place === 0xffff ? -1 : place;
}

const smooth = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/** Light of a number, as in the shader: young ones are violet, finished ones bright and cool. */
function paint(strength: number, age: number): Light {
  const light = Math.min(1.5, 1.7 * Math.max(0, strength)) ** 1.35;
  const old = smooth(0.08, 0.6, age);
  const gain = light * (0.62 + 0.38 * smooth(0, 0.6, age));
  const white = light ** 3 * 0.13;
  return [
    (0.24 - 0.08 * old) * gain + white,
    (0.25 + 0.41 * old) * gain + white * 1.15,
    (0.95 - 0.03 * old) * gain + white * 0.95,
  ];
}

/** The tones of the film as a table, because three roots for every pixel take too long. */
const TONES = Uint8ClampedArray.from({ length: 2048 }, (_, index) => {
  const light = (index / 512) * 0.92;
  const film = (light * (2.51 * light + 0.03)) / (light * (2.43 * light + 0.59) + 0.14);
  return 255 * Math.min(1, film) ** (1 / 2.2);
});
const develop = (light: number) => TONES[Math.min(2047, Math.round(light * 512))] ?? 255;

const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The glass of a cut face without any pattern: violet where the training began, green at the end. */
function getGlass(age: number): Light {
  const [young, old] = [smooth(0.02, 0.4, age), smooth(0.35, 0.95, age)];
  return [
    mix(mix(0.013, 0.0045, young), 0.003, old),
    mix(mix(0.0085, 0.0145, young), 0.0215, old),
    mix(mix(0.033, 0.036, young), 0.033, old),
  ];
}

/** What the glass shows at a place, without the light on top of it. */
function shade(
  ball: FlatBall,
  { kind, place, normal }: GlassHit,
  look: Vector,
  { eye, faces, rings, pixel }: Studio,
): Light {
  const { map, places } = getTables();
  const { layers, moment, answer, switchedOff } = ball;
  const lastLayer = layers.length / NUMBER_COUNT - 1;
  const radius = Math.hypot(...place);
  const [x, y, z] = [place[0] / radius, place[1] / radius, place[2] / radius];
  const column = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * MAP.width);
  const row = Math.min(MAP.height - 1, Math.floor((Math.acos(y) / Math.PI) * MAP.height));
  const cell = map[row * MAP.width + column] ?? 0;
  const { right, up, radius: size } = CELLS[cell] ?? { right: normal, up: normal, radius: 1 };
  const across = (x * right[0] + y * right[1] + z * right[2]) / size;
  const upwards = (x * up[0] + y * up[1] + z * up[2]) / size;
  const middle = Math.hypot(across, upwards);
  const { kind: meaning, index } = getMeaning(cell) ?? { kind: "answer", index: -1 };
  const light: Light = [0.003, 0.005, 0.009];
  const add = (color: readonly number[], share = 1) => {
    light[0] += (color[0] ?? 0) * share;
    light[1] += (color[1] ?? 0) * share;
    light[2] += (color[2] ?? 0) * share;
  };

  const age = lastLayer > 0 ? Math.max(0, (radius - CORE_RADIUS) / (1 - CORE_RADIUS)) : 1;
  const layer = kind === "surface" ? moment : Math.round(age * lastLayer);
  if (meaning === "window" && middle < 1) {
    const number = findNumber(across, upwards, places);
    const value =
      number < 0
        ? 0
        : kind === "surface" && ball.surface
          ? (ball.surface[number * WINDOW_COUNT + index] ?? 0)
          : (layers[layer * NUMBER_COUNT + number * WINDOW_COUNT + index] ?? 0);
    const scale = getScale(layers, layer, index);
    const { change } = ball;
    const delta =
      change && kind === "surface" && number >= 0
        ? (change.windows[number * WINDOW_COUNT + index] ?? 0) * change.factor * scale
        : 0;
    const strength = value * scale + Math.min(0, delta);
    const color = paint(strength, lastLayer > 0 ? layer / lastLayer : 1);
    if (delta > 0) add(WARM, 0.3 * delta + 2.6 * delta * delta);
    const glow = kind === "surface" && answer && !change ? (answer.light[index] ?? 0) : 0;
    const share = glow / Math.max(1e-6, ...(glow > 0 && answer ? [getStrongest(answer)] : []));
    if (share > 0.08) {
      const grey = 0.02 + color[0] * 0.25 + color[1] * 0.45 + color[2] * 0.3;
      add(WARM, grey * (0.45 + 2.3 * share) + 0.034 * share * share);
    } else {
      const rest = kind === "hollow" ? 0.4 : answer && kind === "surface" ? 0.55 : 1;
      add(color, rest);
      add([0.0045, 0.014, 0.027], 1 - 0.85 * Math.min(1, Math.max(0, -strength) * 1.6));
    }
    if (kind === "surface" && switchedOff.has(index)) light.fill(0.0008);
  }
  if (meaning === "answer" && kind === "surface" && index >= 0 && middle < 1) {
    const share = answer?.shares[index] ?? 0;
    const way = getDistanceToLines(DIGIT_FORMS[index]?.[0] ?? [], across * 1.4, upwards * 1.4);
    const line = smooth(0.14, 0.07, way);
    add([0.16, 0.24, 0.3], line * (1 - share));
    add([1.6, 0.95, 0.42], line * share * 1.5);
    add(WARM, Math.exp(-way * 7) * share * 0.4);
  }
  if (kind === "surface") {
    const isRight = meaning === "answer" && index === ball.right;
    const isLit = meaning === "answer" && (answer?.shares[index] ?? 0) > 0.3;
    const ring = smooth(0.05, 0.015, Math.abs(middle - 0.97));
    add(isLit || isRight ? WARM : [0.04, 0.085, 0.115], ring * (isRight ? 1.1 : isLit ? 0.5 : 1));
    if (isRight) add(WARM, 0.3 * Math.exp(-Math.abs(middle - 1) * 14));
    // One soft lamp from above, bent by the dome of the pane, and a cool edge.
    const bend = middle < 1 ? 0.36 * size : 0;
    const dome: Vector = [
      x + (right[0] * across + up[0] * upwards) * bend,
      y + (right[1] * across + up[1] * upwards) * bend,
      z + (right[2] * across + up[2] * upwards) * bend,
    ];
    const facing = -(look[0] * dome[0] + look[1] * dome[1] + look[2] * dome[2]);
    const above = look[1] + 2 * facing * dome[1];
    // Without depth in the glass a bright lamp would look like a stain, so it stays faint.
    if (middle < 0.94) add([0.03, 0.034, 0.038], smooth(0.62, 0.96, above));
    add([0.05, 0.12, 0.19], (1 - Math.max(0, Math.min(1, facing))) ** 4);
  } else if (kind === "face") {
    const wide = pixel * Math.hypot(place[0] - eye[0], place[1] - eye[1], place[2] - eye[2]);
    const [red, green, blue] = getGlass(age);
    add([red, green, blue], 0.5);
    // A segment between two fine lines is one window through its whole life.
    const away = Math.abs(middle - 0.975) * size * radius;
    if (meaning === "window") add([0.045, 0.105, 0.14], smooth(2 * wide, 0.3 * wide, away));
    for (const ring of rings) {
      add([0.045, 0.085, 0.105], smooth(1.5 * wide, 0.3 * wide, Math.abs(ring - radius)));
    }
    // Where two faces meet it gets dark, and a fine edge catches the light.
    const corner = faces.reduce(
      (least, face) => (dot(face, normal) > 0.999 ? least : Math.min(least, dot(face, place))),
      9,
    );
    const shadow = 1 - 0.62 * Math.exp(-corner * 13);
    light.forEach((value, index) => {
      light[index] = value * shadow;
    });
    add([0.055, 0.1, 0.13], smooth(1.5 * wide, 0.3 * wide, corner));
    if (ball.picture) add(WARM, 0.1 * Math.exp(-(radius - CORE_RADIUS) * 17));
    const rim = Math.min(1 - radius, radius - CORE_RADIUS);
    add([0.3, 0.56, 0.7], smooth(2.2 * wide, 0.6 * wide, rim));
  }
  return light;
}

let strongestOf: { readonly answer: DigitAnswer; readonly strongest: number } | null = null;
function getStrongest(answer: DigitAnswer): number {
  if (strongestOf?.answer !== answer)
    strongestOf = { answer, strongest: Math.max(...answer.light) };
  return strongestOf.strongest;
}

interface Camera {
  readonly eye: Vector;
  readonly right: Vector;
  readonly up: Vector;
  readonly forward: Vector;
}

function createCamera({ azimuth, elevation, distance }: Shot): Camera {
  const [sinA, cosA] = [Math.sin(azimuth), Math.cos(azimuth)];
  const [sinE, cosE] = [Math.sin(elevation), Math.cos(elevation)];
  const forward: Vector = [-cosE * sinA, -sinE, -cosE * cosA];
  return {
    eye: [-forward[0] * distance, -forward[1] * distance, -forward[2] * distance],
    right: [cosA, 0, -sinA],
    up: [-sinE * sinA, cosE, -sinE * cosA],
    forward,
  };
}

function paintGlass(
  ball: FlatBall,
  { eye, right, up, forward }: Camera,
  radius: number,
  places: number,
): ImageData {
  const image = new ImageData(places, places);
  const half = Math.tan(LENS_ANGLE / 2);
  const last = Math.max(1, ball.layers.length / NUMBER_COUNT - 1);
  const studio: Studio = {
    eye,
    faces: ball.opening ? getFaces(ball.opening) : [],
    rings: (ball.rings ?? []).map((ring) => CORE_RADIUS + ((1 - CORE_RADIUS) * ring) / last),
    pixel: (2 * half) / places,
  };
  for (let row = 0; row < places; row += 1) {
    const down = (1 - ((row + 0.5) / places) * 2) * half;
    for (let column = 0; column < places; column += 1) {
      const across = (((column + 0.5) / places) * 2 - 1) * half;
      const length = Math.hypot(1, across, down);
      const look: Vector = [
        (forward[0] + right[0] * across + up[0] * down) / length,
        (forward[1] + right[1] * across + up[1] * down) / length,
        (forward[2] + right[2] * across + up[2] * down) / length,
      ];
      const hit = traceBall(eye, look, radius, ball.opening);
      if (!hit) continue;
      const [red, green, blue] = shade(ball, hit, look, studio);
      const place = (row * places + column) * 4;
      image.data[place] = develop(red);
      image.data[place + 1] = develop(green);
      image.data[place + 2] = develop(blue);
      image.data[place + 3] = 255;
    }
  }
  return image;
}

/** Whether the ball stands between the eye and a place outside of it. */
function isBehindBall(eye: Vector, place: Vector): boolean {
  const way: Vector = [place[0] - eye[0], place[1] - eye[1], place[2] - eye[2]];
  const length = Math.hypot(...way);
  const along = -dot(eye, way) / length;
  return along < length && dot(eye, eye) - along * along < 1;
}

/** Draws a crown of columns: one for each digit, as high as the share that the net recognises. */
function drawColumns(
  context: CanvasRenderingContext2D,
  rates: ArrayLike<number>,
  right: number | null,
  eye: Vector,
  project: (place: Vector) => { readonly x: number; readonly y: number },
): void {
  const line = (from: Vector, axis: Vector, height: number, width: number, style: string) => {
    const at = (tall: number): Vector => [
      from[0] + axis[0] * tall,
      from[1] + axis[1] * tall,
      from[2] + axis[2] * tall,
    ];
    context.strokeStyle = style;
    context.lineWidth = width;
    context.beginPath();
    let isDrawing = false;
    for (let part = 0; part <= COLUMN_PARTS; part += 1) {
      const place = at((height * part) / COLUMN_PARTS);
      const spot = project(place);
      if (isBehindBall(eye, place)) isDrawing = false;
      else if (isDrawing) context.lineTo(spot.x, spot.y);
      else {
        context.moveTo(spot.x, spot.y);
        isDrawing = true;
      }
    }
    context.stroke();
  };
  context.lineCap = "round";
  CELLS.slice(1, 1 + ANSWER_COUNT).forEach(({ direction, radius: plate }, digit) => {
    // Like in the film: on that side of the plate that is farther from the eye.
    const way: Vector = [eye[0] - direction[0], eye[1] - direction[1], eye[2] - direction[2]];
    const far = Math.hypot(...way);
    const facing = dot(direction, way) / far;
    const outwards = direction.map((value, axis) => value * facing - (way[axis] ?? 0) / far);
    const wide = Math.max(0.3, Math.hypot(...outwards)) / (plate * 1.1 * Math.sign(facing || 1));
    const [x, y, z] = direction.map((value, axis) => value + (outwards[axis] ?? 0) / wide);
    const [a = 0, b = 0, c = 0] = [x, y, z];
    const length = Math.hypot(a, b, c) / 1.004;
    const foot: Vector = [a / length, b / length, c / length];
    const height = COLUMN_HEIGHT * (rates[digit] ?? 0);
    const tone = digit === right ? "255 180 94" : "96 208 240";
    line(foot, direction, COLUMN_HEIGHT, 1.5, "rgb(96 160 190 / 45%)");
    if (height <= 0) return;
    line(foot, direction, height, 13, `rgb(${tone} / 22%)`);
    line(foot, direction, height, 5, `rgb(${tone} / 95%)`);
  });
}

/** Draws the ball with the processor alone: the same glass, but without looking into its depth. */
function drawBall(canvas: HTMLCanvasElement, ball: FlatBall, places: number): void {
  const context = canvas.getContext("2d");
  const glass = document.createElement("canvas");
  glass.width = places;
  glass.height = places;
  const glassContext = glass.getContext("2d");
  if (!context || !glassContext) return;
  const { layers, moment, opening, answer, picture, view } = ball;
  const lastLayer = Math.max(1, layers.length / NUMBER_COUNT - 1);
  const isAlone = layers.length === NUMBER_COUNT;
  const radius = isAlone ? 1 : CORE_RADIUS + ((1 - CORE_RADIUS) * moment) / lastLayer;
  const camera = createCamera(view);
  glassContext.putImageData(paintGlass(ball, camera, radius, places), 0, 0);

  canvas.width = PICTURE_SIZE;
  canvas.height = PICTURE_SIZE;
  context.clearRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
  context.imageSmoothingQuality = "high";
  context.drawImage(glass, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
  context.globalCompositeOperation = "lighter";

  const { eye, right, up, forward } = camera;
  const scale = PICTURE_SIZE / 2 / Math.tan(LENS_ANGLE / 2);
  const project = (place: Vector) => {
    const way = [place[0] - eye[0], place[1] - eye[1], place[2] - eye[2]] as const;
    const along = (axis: Vector) => way[0] * axis[0] + way[1] * axis[1] + way[2] * axis[2];
    const depth = along(forward);
    return {
      x: PICTURE_SIZE / 2 + (along(right) / depth) * scale,
      y: PICTURE_SIZE / 2 - (along(up) / depth) * scale,
    };
  };

  if (answer) {
    const strongest = getStrongest(answer) || 1;
    context.lineCap = "round";
    context.lineWidth = 3;
    for (let wire = 0; wire < ANSWER_COUNT * WINDOW_COUNT; wire += 1) {
      const [digit, window] = [Math.floor(wire / WINDOW_COUNT), wire % WINDOW_COUNT];
      const weight = layers[moment * NUMBER_COUNT + WIRES_START + wire] ?? 0;
      const from = CELLS[getWindowCell(window)];
      const to = CELLS[getAnswerCell(digit)];
      const light = ((answer.light[window] ?? 0) / strongest) * Math.min(1, weight / STRONG_WIRE);
      if (weight < THIN_WIRE || light < 0.2 || !from || !to) continue;
      const isSaid = (answer.shares[digit] ?? 0) > 0.3;
      context.strokeStyle = `rgb(255 190 110 / ${Math.round(light ** 2 * (isSaid ? 95 : 30))}%)`;
      context.beginPath();
      let isDrawing = false;
      for (let part = 2; part <= 14; part += 1) {
        const share = part / 16;
        const place = ([0, 1, 2] as const).map(
          (axis) => from.direction[axis] * (1 - share) + to.direction[axis] * share,
        );
        const [x = 0, y = 0, z = 0] = place;
        const length = Math.hypot(x, y, z) / (radius + 0.01);
        const lifted: Vector = [x / length, y / length, z / length];
        const isSeen =
          lifted[0] * (eye[0] - lifted[0]) +
            lifted[1] * (eye[1] - lifted[1]) +
            lifted[2] * (eye[2] - lifted[2]) >
          0;
        const spot = project(lifted);
        if (!isSeen || (opening && isOpened(lifted, opening))) isDrawing = false;
        else if (isDrawing) context.lineTo(spot.x, spot.y);
        else {
          context.moveTo(spot.x, spot.y);
          isDrawing = true;
        }
      }
      context.stroke();
    }
  }

  if (ball.rates) drawColumns(context, ball.rates, ball.right ?? null, eye, project);

  if (picture && opening) {
    const isWide = opening.sides[1] > opening.sides[0];
    const [shiftX, shiftY] = [isWide ? DIGIT_SHIFT[0] : 0, DIGIT_SHIFT[1]];
    const lamp = (DIGIT_RADIUS * PANE_FILL * RETINA_PITCH * scale) / view.distance;
    const middle = (TILE - 1) / 2;
    context.shadowColor = "rgb(255 160 60 / 80%)";
    context.shadowBlur = 14;
    SPOTS.forEach(([column, row], place) => {
      const light = picture[place] ?? 0;
      if (light < 0.05) return;
      const [x, y] = [column - middle + (row - middle) / 2, ((row - middle) * Math.sqrt(3)) / -2];
      const reach = DIGIT_RADIUS * PANE_FILL * RETINA_PITCH;
      const [a, b] = [shiftX + x * reach, shiftY + y * reach];
      const spot = project([
        right[0] * a + up[0] * b,
        right[1] * a + up[1] * b,
        right[2] * a + up[2] * b,
      ]);
      context.fillStyle = `rgb(255 226 178 / ${Math.round(light * 100)}%)`;
      context.beginPath();
      context.arc(spot.x, spot.y, lamp * 0.46, 0, 2 * Math.PI);
      context.fill();
    });
    context.shadowBlur = 0;
  }
  context.globalCompositeOperation = "source-over";
}

/** Milliseconds without a change after which a picture is worth more time. */
const REST = 160;

/** Draws a draft with the next picture of the page, and the fine one if nothing else is wanted. */
export function drawFlatBall(canvas: HTMLCanvasElement | null, ball: FlatBall): () => void {
  // Hidden while a stage is there or still on its way.
  if (!canvas || canvas.clientWidth === 0) return () => undefined;
  const request = requestAnimationFrame(() => {
    drawBall(canvas, ball, GLASS_SIZE.draft);
  });
  const timer = window.setTimeout(() => {
    drawBall(canvas, ball, GLASS_SIZE.fine);
  }, REST);
  return () => {
    cancelAnimationFrame(request);
    window.clearTimeout(timer);
  };
}
