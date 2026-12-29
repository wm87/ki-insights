import {
  applyMatrix,
  combine,
  createMatrix,
  move,
  resize as grow,
  turnX,
  turnY,
  turnZ,
  type Matrix,
  type Vector,
} from "../../lib/matrix";
import { STUDIO } from "../../lib/studioShader";
import {
  loadMesh,
  startProgram,
  type Mesh,
  type Program,
  type StartedProgram,
} from "../../lib/webgl";
import type { Mood } from "./lessons";
import { drawFace, drawPrint, drawScreen, FACE_SIZE, SCREEN_SIZE, type Gaze } from "./robotFace";
import {
  createBellows,
  createPebble,
  createRing,
  createStick,
  createVase,
  join,
  layDown,
  shift,
  type Solid,
} from "./robotGeometry";
import type { Pose } from "./robotPoses";
import { BODY_FRAGMENT, BODY_VERTEX, SHADE_FRAGMENT, SHADE_VERTEX } from "./robotShaders";

/** What the robot does at one moment. */
export interface RobotScene {
  readonly pose: Pose;
  readonly mood: Mood;
  readonly seconds: number;
  readonly gaze: Gaze;
  readonly picture: readonly string[] | null;
  /** 0 at night, 1 in a bright room. */
  readonly day: number;
  readonly isStill: boolean;
}

/** One moment, ready to be seen from any side. */
export interface PosedRobot {
  readonly scene: RobotScene;
  readonly joints: Readonly<Record<Joint, Matrix>>;
  /** The middle of his lamp, in his units. */
  readonly tip: Vector;
  /** Middle and radius of his four big parts, which take light from what is near them. */
  readonly blockers: readonly number[];
}

export interface RobotShot {
  /** From his units to `gl_Position`. He stands on the zero and looks along z. */
  readonly view: Matrix;
  /** Where the camera is, in his units. */
  readonly eye: Vector;
  /** -1 for his picture in the floor. */
  readonly mirror?: 1 | -1;
  /** Light for a film instead of finished colours. */
  readonly raw?: boolean;
  /** How many times brighter his lamps are than without a film that lets them glow. */
  readonly lamps?: number;
}

/** The robot without a stage. Whoever has a canvas can let him act on it. */
export interface RobotActor {
  /**
   * Paints his screens and finds out what lies in his shadow. Leaves no framebuffer behind, but a
   * viewport of its own.
   */
  readonly pose: (scene: RobotScene) => PosedRobot;
  /** Draws him with the depth. The background is up to the caller. */
  readonly draw: (robot: PosedRobot, shot: RobotShot) => void;
  /**
   * Starts a program on which his shadow falls, and tells it about his light: `view`, `lamp`,
   * `shade`, `sun`, `day` and `blockers`. Occupies the first texture. `null` while he is not
   * there: then the lamp shines all the same, at night and with the shadow of the last time.
   */
  readonly light: (program: Program, robot: PosedRobot | null, view: Matrix) => void;
  readonly dispose: () => void;
}

const SHADE_SIZE = 1024;
const PRINT_SIZE = 1024;

const SHELL = 0;
const RUBBER = 1;
const METAL = 2;
const GLASS = 3;
const LIGHT = 4;
const CUBE = 5;

/** Towards the lamp that throws the shadows, not of length 1. */
const SUN: Vector = [-0.42, 0.76, 0.5];
export const COOL: Vector = [0.16, 0.72, 1];
export const WARM: Vector = [1, 0.36, 0.08];

/** The tools for his bodies. */
interface Shapes {
  readonly pebble: (extent: Vector, power: number, detail: number) => Solid;
  readonly vase: typeof createVase;
  readonly stick: typeof createStick;
  readonly bellows: typeof createBellows;
  readonly ring: typeof createRing;
  /** A pebble that is sunk into another one, so that nobody sees its back. */
  readonly inlay: (extent: Vector, power: number, detail: number) => Solid;
}

/** Joins every two columns of a turned body to one, as many times as `rounds` says. */
function simplify(solid: Solid, rounds: number): Solid {
  if (rounds === 0) return solid;
  // Two triangles per cell: a, b, c and a, c, d. The left cell has a and d, the right one b and c.
  const cell = 36;
  const result = new Float32Array(solid.length / 2);
  for (let index = 0; index < result.length; index += cell) {
    const [left, right] = [index * 2, index * 2 + cell];
    result.set(solid.subarray(left, left + 6), index);
    result.set(solid.subarray(right + 6, right + 18), index + 6);
    result.set(solid.subarray(left, left + 6), index + 18);
    result.set(solid.subarray(right + 12, right + 18), index + 24);
    result.set(solid.subarray(left + 30, left + 36), index + 30);
  }
  return simplify(result, rounds - 1);
}

function createShapes(fineness: number): Shapes {
  const rounds = fineness >= 1 ? 0 : fineness >= 0.5 ? 1 : 2;
  const turned =
    <Parameters extends readonly unknown[]>(create: (...parameters: Parameters) => Solid) =>
    (...parameters: Parameters) =>
      simplify(create(...parameters), rounds);
  return {
    // An even number, because only then a corner lies in the middle of each side. A long and thin
    // pebble would otherwise lose its tips.
    pebble: (extent, power, detail) =>
      createPebble(extent, power, Math.max(4, 2 * Math.round((detail * fineness) / 2))),
    vase: turned(createVase),
    stick: turned(createStick),
    bellows: turned(createBellows),
    ring: turned(createRing),
    inlay: (extent, power, detail) => {
      if (fineness >= 1) return createPebble(extent, power, detail);
      // Finer than ever, because the edge where two of them meet would otherwise look torn.
      const solid = createPebble(extent, power, fineness < 0.5 ? 8 : 30);
      const triangle = 18;
      return join(
        ...Array.from({ length: solid.length / triangle }, (_, index) =>
          solid.subarray(index * triangle, (index + 1) * triangle),
        ).filter(([, , a = 0, , , , , , b = 0, , , , , , c = 0]) => Math.max(a, b, c) > 1e-6),
      );
    },
  };
}

/** What the joints are called. Every part hangs on one of them. */
export type Joint =
  | "body"
  | "head"
  | "leftUpper"
  | "leftLower"
  | "rightUpper"
  | "rightLower"
  | "leftFoot"
  | "rightFoot"
  | "brush"
  | "cube";

export interface Part {
  readonly joint: Joint;
  readonly material: number;
  readonly solid: Solid;
  readonly paint: Vector;
  readonly roughness?: number;
  readonly screen?: "face" | "belly";
  readonly power?: "antenna" | "ears" | "cube" | "one";
  readonly hasPrint?: boolean;
  readonly hasStripe?: boolean;
}

const WHITE: Vector = [0.83, 0.85, 0.87];
const BLACK: Vector = [0.022, 0.026, 0.034];
const STEEL: Vector = [0.72, 0.76, 0.8];

export const HEAD_MIDDLE = 0.72;
const SHOULDER: Vector = [0.9, 0.42, 0];
const UPPER_ARM = 0.58;
const LOWER_ARM = 0.62;
/** The middle of the lamp above the joint of the neck. */
export const TIP = HEAD_MIDDLE + 1.13;
/** From the soles to the joint of the hip, and from there to that of the neck. */
export const HIP = 1.46;
export const NECK = 0.96;
/** From the soles to the middle of the lamp while he stands upright. */
export const LAMP_HEIGHT = HIP + NECK + TIP;

/** An arm is built for the right side. The left one is its mirror image, which looks the same. */
function createArm(
  { pebble, vase, stick, bellows, ring }: Shapes,
  side: "left" | "right",
): readonly Part[] {
  const [upper, lower]: [Joint, Joint] =
    side === "left" ? ["leftUpper", "leftLower"] : ["rightUpper", "rightLower"];
  const thumb = side === "left" ? 1 : -1;
  const finger = (x: number, length: number) =>
    shift(stick(0.05, length, 0.043), x, -LOWER_ARM - 0.1, 0.01);
  return [
    {
      joint: upper,
      material: SHELL,
      solid: pebble([0.19, 0.19, 0.19], 2.2, 12),
      paint: WHITE,
    },
    {
      joint: upper,
      material: RUBBER,
      solid: join(
        shift(bellows(0.105, UPPER_ARM - 0.1, 7), 0, -0.1, 0),
        shift(pebble([0.125, 0.125, 0.125], 2, 10), 0, -UPPER_ARM, 0),
      ),
      paint: BLACK,
      roughness: 0.55,
    },
    {
      joint: lower,
      material: SHELL,
      solid: join(
        vase([
          [0.001, -0.46],
          [0.1, -0.46],
          [0.165, -0.455],
          [0.184, -0.435],
          [0.19, -0.4],
          [0.186, -0.32],
          [0.172, -0.22],
          [0.154, -0.13],
          [0.138, -0.07],
          [0.12, -0.045],
          [0.09, -0.04],
          [0.001, -0.04],
        ]),
        shift(pebble([0.15, 0.14, 0.105], 2.7, 12), 0, -LOWER_ARM, 0),
      ),
      paint: WHITE,
    },
    {
      joint: lower,
      material: METAL,
      solid: shift(ring(0.112, 0.03), 0, -0.475, 0),
      paint: STEEL,
      roughness: 0.22,
    },
    {
      joint: lower,
      material: RUBBER,
      solid: join(
        finger(-0.098, 0.115),
        finger(0, 0.145),
        finger(0.098, 0.115),
        shift(stick(0.048, 0.1, 0.042), thumb * 0.155, -LOWER_ARM - 0.005, 0.045),
      ),
      paint: BLACK,
      roughness: 0.5,
    },
  ];
}

function createLeg({ pebble, bellows }: Shapes, joint: "leftFoot" | "rightFoot"): readonly Part[] {
  return [
    {
      joint,
      material: SHELL,
      solid: shift(pebble([0.3, 0.2, 0.43], 2.7, 14), 0, 0.22, 0.08),
      paint: WHITE,
    },
    {
      joint,
      material: RUBBER,
      solid: join(
        shift(pebble([0.31, 0.085, 0.445], 3.4, 12), 0, 0.085, 0.08),
        shift(bellows(0.15, 0.55, 5), 0, 0.88, 0),
      ),
      paint: BLACK,
      roughness: 0.6,
    },
  ];
}

/**
 * All his parts, one after the other, so that somebody who is in the middle of a film can take a
 * break in between. `fineness` 1 is for the robot view, where he can be looked at from close by.
 */
export function* createParts(fineness = 1): Generator<Part, void> {
  const shapes = createShapes(fineness);
  const { pebble, inlay, vase, stick, bellows, ring } = shapes;
  yield {
    joint: "body",
    material: SHELL,
    solid: pebble([0.86, 0.82, 0.66], 2.8, 30),
    paint: WHITE,
    hasPrint: true,
  };
  yield {
    joint: "body",
    material: RUBBER,
    solid: join(
      shift(inlay([0.7, 0.485, 0.3], 4.2, 20), 0, 0.02, 0.44),
      shift(bellows(0.3, 0.34, 4), 0, 1.02, 0),
    ),
    paint: BLACK,
    roughness: 0.35,
  };
  yield {
    joint: "body",
    material: GLASS,
    solid: shift(inlay([0.655, 0.44, 0.31], 4.2, 24), 0, 0.02, 0.455),
    paint: [0.004, 0.006, 0.01],
    roughness: 0.02,
    screen: "belly",
    power: "one",
  };
  yield {
    joint: "body",
    material: METAL,
    solid: join(
      shift(ring(0.32, 0.035), 0, 0.77, 0),
      shift(layDown(ring(0.18, 0.03)), SHOULDER[0] - 0.09, SHOULDER[1], 0),
      shift(layDown(ring(0.18, 0.03)), 0.09 - SHOULDER[0], SHOULDER[1], 0),
    ),
    paint: STEEL,
    roughness: 0.2,
  };
  yield {
    joint: "body",
    material: RUBBER,
    solid: join(
      shift(pebble([0.46, 0.44, 0.2], 3.6, 16), 0, 0.1, -0.56),
      ...[-0.2, -0.06, 0.08].map((y) => shift(pebble([0.3, 0.032, 0.05], 3, 8), 0, y, -0.755)),
    ),
    paint: [0.05, 0.058, 0.072],
    roughness: 0.42,
  };
  yield {
    joint: "body",
    material: LIGHT,
    solid: shift(pebble([0.24, 0.028, 0.03], 3, 8), 0, 0.34, -0.755),
    paint: COOL,
    power: "ears",
  };
  yield {
    joint: "head",
    material: SHELL,
    solid: shift(pebble([1.1, 0.77, 0.86], 3, 32), 0, HEAD_MIDDLE, 0),
    paint: WHITE,
    hasStripe: true,
  };
  yield {
    joint: "head",
    material: RUBBER,
    solid: join(
      shift(inlay([0.955, 0.61, 0.42], 3.5, 26), 0, HEAD_MIDDLE - 0.02, 0.49),
      vase(
        [
          [0.13, 1.44],
          [0.13, 1.5],
          [0.115, 1.53],
          [0.07, 1.545],
          [0.001, 1.545],
        ],
        24,
      ),
    ),
    paint: BLACK,
    roughness: 0.3,
  };
  yield {
    joint: "head",
    material: GLASS,
    solid: shift(inlay([0.905, 0.56, 0.43], 3.5, 32), 0, HEAD_MIDDLE - 0.02, 0.505),
    paint: [0.004, 0.006, 0.011],
    roughness: 0.02,
    screen: "face",
    power: "one",
  };
  yield {
    joint: "head",
    material: METAL,
    solid: join(
      ...[-1, 1].map((side) =>
        shift(
          layDown(
            vase([
              [0.001, -0.1],
              [0.26, -0.1],
              [0.285, -0.08],
              [0.29, 0],
              [0.285, 0.08],
              [0.26, 0.1],
              [0.001, 0.1],
            ]),
          ),
          side * 1.1,
          HEAD_MIDDLE,
          0,
        ),
      ),
      vase(
        [
          [0.026, 1.54],
          [0.026, TIP - 0.06],
        ],
        16,
      ),
    ),
    paint: STEEL,
    roughness: 0.24,
  };
  yield {
    joint: "head",
    material: SHELL,
    solid: join(
      ...[-1, 1].map((side) =>
        shift(pebble([0.075, 0.155, 0.155], 2.4, 12), side * 1.19, HEAD_MIDDLE, 0),
      ),
    ),
    paint: WHITE,
  };
  yield {
    joint: "head",
    material: LIGHT,
    solid: join(
      ...[-1, 1].map((side) => shift(layDown(ring(0.205, 0.022)), side * 1.205, HEAD_MIDDLE, 0)),
    ),
    paint: COOL,
    power: "ears",
  };
  yield {
    joint: "head",
    material: LIGHT,
    solid: shift(pebble([0.1, 0.1, 0.1], 2, 12), 0, TIP, 0),
    paint: COOL,
    power: "antenna",
  };
  yield* createArm(shapes, "left");
  yield* createArm(shapes, "right");
  yield* createLeg(shapes, "leftFoot");
  yield* createLeg(shapes, "rightFoot");
  yield {
    joint: "brush",
    material: RUBBER,
    solid: stick(0.032, 0.62),
    paint: [0.42, 0.2, 0.07],
    roughness: 0.4,
  };
  yield {
    joint: "brush",
    material: METAL,
    solid: shift(stick(0.044, 0.1), 0, -0.6, 0),
    paint: STEEL,
    roughness: 0.2,
  };
  yield {
    joint: "brush",
    material: LIGHT,
    solid: vase([
      [0.001, -0.98],
      [0.018, -0.93],
      [0.05, -0.84],
      [0.056, -0.77],
      [0.04, -0.72],
    ]),
    paint: WARM,
    power: "one",
  };
  yield {
    joint: "cube",
    material: CUBE,
    solid: pebble([0.17, 0.17, 0.17], 9, 14),
    paint: COOL,
    power: "cube",
  };
}

/** Where every joint is in a pose. */
export function getJoints(pose: Pose, seconds: number): Readonly<Record<Joint, Matrix>> {
  const root = combine(move(pose.sway, 0, 0), turnY(pose.yaw));
  const body = combine(root, move(0, HIP + pose.hop, 0), turnZ(pose.lean), turnX(pose.pitch));
  const head = combine(
    body,
    move(0, NECK, 0),
    turnY(pose.headYaw),
    turnZ(pose.headRoll),
    turnX(pose.headPitch),
  );
  const arm = (
    side: number,
    lift: number,
    swing: number,
    bend: number,
    fold: number,
    twist: number,
  ) => {
    const upper = combine(
      body,
      move(side * SHOULDER[0], SHOULDER[1], SHOULDER[2]),
      turnX(-swing),
      turnZ(side * lift),
    );
    const lower = combine(
      upper,
      move(0, -UPPER_ARM, 0),
      turnY(-side * twist),
      turnZ(-side * fold),
      turnX(-bend),
    );
    return [upper, lower] as const;
  };
  const [leftUpper, leftLower] = arm(
    -1,
    pose.leftLift,
    pose.leftSwing,
    pose.leftBend,
    pose.leftFold,
    pose.leftTwist,
  );
  const [rightUpper, rightLower] = arm(
    1,
    pose.rightLift,
    pose.rightSwing,
    pose.rightBend,
    pose.rightFold,
    pose.rightTwist,
  );
  const [x = 0, y = 0, z = 0] = applyMatrix(leftLower, [0, -LOWER_ARM, 0]);
  return {
    body,
    head,
    leftUpper,
    leftLower,
    rightUpper,
    rightLower,
    leftFoot: combine(root, move(-0.37, pose.leftFoot, 0), turnY(-0.14)),
    rightFoot: combine(root, move(0.37, pose.rightFoot, 0), turnY(0.14)),
    brush: combine(rightLower, move(0, -LOWER_ARM + 0.12, 0.11), grow(Math.max(0.001, pose.brush))),
    cube: combine(
      move(x, y + 0.46 + 0.04 * Math.sin(seconds * 2.1), z),
      turnY(seconds * 1.1),
      turnX(0.6 + seconds * 0.7),
      grow(Math.max(0.001, pose.cube)),
    ),
  };
}

function createLamp(): Matrix {
  const length = Math.hypot(...SUN);
  const [x, y, z] = SUN.map((value) => value / length) as [number, number, number];
  const flat = Math.hypot(x, z);
  const [right, up] = [
    [z / flat, 0, -x / flat],
    [(-x * y) / flat, flat, (-z * y) / flat],
  ];
  const size = 1 / 3.4;
  const rows = [right, up, [-x, -y, -z]].map((axis) => axis.map((value) => value * size));
  const at = (row: number, column: number) => rows[row]?.[column] ?? 0;
  return combine(
    createMatrix(
      ...[at(0, 0), at(1, 0), at(2, 0) * 0.6, 0],
      ...[at(0, 1), at(1, 1), at(2, 1) * 0.6, 0],
      ...[at(0, 2), at(1, 2), at(2, 2) * 0.6, 0],
      ...[0, 0, 0, 1],
    ),
    move(0, -2.1, 0),
  );
}

/** Starts the two programs of the actor. Another `studio` than usual shows up in his reflections. */
export const startRobotPrograms = (
  gl: WebGL2RenderingContext,
  studio = STUDIO,
): readonly [shading: StartedProgram, body: StartedProgram] => [
  startProgram(gl, SHADE_VERTEX, SHADE_FRAGMENT),
  startProgram(
    gl,
    BODY_VERTEX,
    BODY_FRAGMENT.replace(STUDIO, () => studio),
  ),
];

const isHidden = (joint: Joint, { brush, cube }: Pose) =>
  (joint === "brush" && brush < 0.02) || (joint === "cube" && cube < 0.02);

/** Where a point of a joint is, in units of the figure. */
export function getPlace(joints: PosedRobot["joints"], joint: Joint, point: Vector): Vector {
  const [x = 0, y = 0, z = 0] = applyMatrix(joints[joint], point);
  return [x, y, z];
}

function createPainter(width: number, height: number): CanvasRenderingContext2D | null {
  const page = document.createElement("canvas");
  page.width = width;
  page.height = height;
  return page.getContext("2d");
}

/**
 * Brings the robot to life on a graphics card. `outline` takes the place of his parts where only
 * his shape counts, in the shadow and in the floor. `null` without a canvas for his screens.
 */
export function createRobotActor(
  gl: WebGL2RenderingContext,
  [shading, body]: readonly [shading: Program, body: Program],
  parts: Iterable<Part>,
  outline?: Iterable<Part>,
): RobotActor | null {
  const face = createPainter(FACE_SIZE.width, FACE_SIZE.height);
  const belly = createPainter(SCREEN_SIZE.width, SCREEN_SIZE.height);
  const print = createPainter(PRINT_SIZE, PRINT_SIZE);
  if (!face || !belly || !print) return null;

  // Both programs read the same places in memory.
  const load = (program: Program, list: Iterable<Part>) =>
    Array.from(list, (part) => ({
      ...part,
      mesh: loadMesh(gl, program, part.solid, [
        ["point", 3],
        ["normal", 3],
      ]),
    }));
  const seen = [...parts];
  const shape = outline ? [...outline] : seen;
  const figure = load(body, seen);
  const reflection = outline ? load(body, shape) : figure;
  const caster = load(shading, shape);

  const lamp = createLamp();
  const length = Math.hypot(...SUN);

  const createTexture = (source: TexImageSource | null) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    return texture;
  };
  const faceTexture = createTexture(face.canvas);
  const bellyTexture = createTexture(belly.canvas);
  const printTexture = createTexture(null);
  const paintPrint = () => {
    drawPrint(print, PRINT_SIZE);
    gl.bindTexture(gl.TEXTURE_2D, printTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, print.canvas);
  };
  paintPrint();
  // Written before the font has arrived, the letters would keep the wrong shape.
  let isOver = false;
  void document.fonts.ready.then(() => {
    if (!isOver) paintPrint();
  });

  const shadeTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadeTexture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE_SIZE, SHADE_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const shadeBuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadeBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadeTexture, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const draw = ({ array, count }: Mesh) => {
    gl.bindVertexArray(array);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  };

  const light: RobotActor["light"] = (program, robot, view) => {
    gl.useProgram(program.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadeTexture);
    gl.uniformMatrix4fv(program.find("view"), false, view);
    gl.uniformMatrix4fv(program.find("lamp"), false, lamp);
    gl.uniform1i(program.find("shade"), 0);
    gl.uniform3f(program.find("sun"), SUN[0] / length, SUN[1] / length, SUN[2] / length);
    gl.uniform1f(program.find("day"), robot?.scene.day ?? 0);
    if (robot) gl.uniform4fv(program.find("blockers"), robot.blockers);
  };

  return {
    light,
    pose: (scene) => {
      const { pose, mood, seconds, gaze, picture, isStill } = scene;
      const joints = getJoints(pose, seconds);
      drawFace(face, mood, seconds, gaze, isStill);
      drawScreen(belly, mood, seconds, picture);
      for (const [texture, { canvas }] of [
        [faceTexture, face],
        [bellyTexture, belly],
      ] as const) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      }

      // What does the lamp see? Everything else lies in the shadow.
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadeBuffer);
      gl.viewport(0, 0, SHADE_SIZE, SHADE_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shading.program);
      gl.uniformMatrix4fv(shading.find("lamp"), false, lamp);
      for (const { joint, mesh } of caster) {
        if (isHidden(joint, pose)) continue;
        gl.uniformMatrix4fv(shading.find("model"), false, joints[joint]);
        draw(mesh);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      return {
        scene,
        joints,
        tip: getPlace(joints, "head", [0, TIP, 0]),
        blockers: [
          [...getPlace(joints, "head", [0, HEAD_MIDDLE, 0]), 0.92],
          [...getPlace(joints, "body", [0, 0, 0]), 0.78],
          [...getPlace(joints, "leftFoot", [0, 0.15, 0.08]), 0.32],
          [...getPlace(joints, "rightFoot", [0, 0.15, 0.08]), 0.32],
        ].flat(),
      };
    },
    draw: (robot, { view, eye, mirror = 1, raw = false, lamps = 1 }) => {
      const { joints, tip } = robot;
      const { pose, mood } = robot.scene;
      light(body, robot, view);
      gl.uniform1f(body.find("raw"), raw ? 1 : 0);
      gl.uniform1f(body.find("mirror"), mirror);
      gl.uniform3f(body.find("eye"), eye[0], eye[1] * mirror, eye[2]);
      gl.uniform1i(body.find("screen"), 1);
      gl.uniform1i(body.find("print"), 2);
      gl.uniform1f(body.find("heart"), pose.heart);
      gl.uniform4f(body.find("beacon"), ...tip, pose.antenna);
      gl.uniform3f(body.find("beaconColor"), 0.12, 0.5, 0.7);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, printTexture);
      gl.activeTexture(gl.TEXTURE1);
      for (const part of mirror === 1 ? figure : reflection) {
        const { joint, material, paint, roughness = 0.16, screen, power } = part;
        if (isHidden(joint, pose)) continue;
        gl.uniformMatrix4fv(body.find("model"), false, joints[joint]);
        gl.uniform1i(body.find("material"), material);
        gl.uniform3f(body.find("paint"), ...paint);
        gl.uniform1f(body.find("roughness"), roughness);
        gl.uniform1i(body.find("own"), joint === "head" ? 0 : joint === "body" ? 1 : -1);
        gl.uniform1f(body.find("hasPrint"), part.hasPrint ? 1 : 0);
        gl.uniform1f(body.find("stripe"), part.hasStripe ? 1 : 0);
        const strength =
          power === "antenna"
            ? pose.antenna * 2.4 * lamps
            : power === "ears"
              ? pose.ears * 2.2 * lamps
              : screen === "belly"
                ? pose.screen
                : mood === "sleep" && screen
                  ? 0.45
                  : 1;
        gl.uniform1f(body.find("power"), strength);
        if (screen) {
          const isFace = screen === "face";
          gl.bindTexture(gl.TEXTURE_2D, isFace ? faceTexture : bellyTexture);
          const [across, up, lift] = isFace ? [0.86, 0.54, HEAD_MIDDLE - 0.02] : [0.62, 0.41, 0.02];
          gl.uniform4f(body.find("screenArea"), across, up, 0.55, lift);
          gl.uniform2f(body.find("screenDots"), isFace ? 104 : 78, isFace ? 65 : 52);
        }
        draw(part.mesh);
      }
      gl.activeTexture(gl.TEXTURE0);
    },
    dispose: () => {
      isOver = true;
      for (const { mesh } of new Set([...figure, ...reflection, ...caster])) mesh.remove();
      for (const texture of [faceTexture, bellyTexture, printTexture, shadeTexture]) {
        gl.deleteTexture(texture);
      }
      gl.deleteFramebuffer(shadeBuffer);
      for (const { program } of [shading, body]) gl.deleteProgram(program);
    },
  };
}
