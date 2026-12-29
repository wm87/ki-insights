import { EARTH_RADIUS } from "../domain/landmarks";
import type { Film, FilmFinish, Quality } from "../lib/film";
import type { Matrix, Vector } from "../lib/matrix";

/**
 * The contract between the space and everything in it.
 *
 * Places: metres as ordinary numbers of 64 bits, measured from O, the feet of Milli, somewhere on a
 * table in Berlin. x points east, y up and z south. Milli looks to the south. From a millimetre to
 * the stars there are 21 powers of ten, and the graphics card only knows seven digits. So every
 * layer works in a unit of its own, and only numbers divided by it go to the card.
 *
 * Light: a layer draws light and no finished colours. 1 is white paper in full light, a lamp may
 * have up to 8 or so, and what is above 1 begins to glow by itself. The film develops the picture,
 * so whoever uses `EXPOSE` from `studioShader.ts` sets its uniform `raw` to 1. The stage is always
 * filled and opaque: a program writes 1 as its fourth number, or with `BLEND` switched on the share
 * that covers what is behind it.
 */

/** What a camera makes of the space. Pure geometry, see `createSight`. */
export interface Sight {
  /** Size of the picture in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Pixels of the picture per CSS pixel. */
  readonly ratio: number;
  /** Where the camera is, in metres from O. */
  readonly eye: Vector;
  /** Metres between the camera and O. */
  readonly distance: number;
  /** Directions of length 1. For discs that always face the camera. */
  readonly right: Vector;
  readonly up: Vector;
  readonly forward: Vector;
  /** Something `size` wide at a depth of `depth` covers `size / depth * focal` CSS pixels. */
  readonly focal: number;
  /**
   * Three columns for a triangle that covers the whole picture: `rays * vec3(corner, 1.0)` is the
   * direction in which the camera looks at a corner of `gl_Position.xy`. Not of length 1, and exact
   * for every pixel if it is handed on to the fragment shader.
   */
  readonly rays: Float32Array;
  /**
   * From places of a layer to `gl_Position`. `near` and `far` count in the same unit, and `far`
   * should be at most 100,000 times `near`. `origin` is the zero of the layer in metres from O:
   * whoever draws something far away from O that the camera comes close to puts it there.
   */
  readonly getMatrix: (unit: number, near: number, far: number, origin?: Vector) => Matrix;
  /**
   * Where a place appears, in CSS pixels from the upper left corner, and how many metres in front
   * of the camera. May lie beside the picture. `null` if it is behind the camera.
   */
  readonly project: (place: Vector) => ProjectedPlace | null;
}

export interface ProjectedPlace {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

/** One picture of the space, as every layer gets to see it. */
export interface WorldView extends Sight {
  readonly gl: WebGL2RenderingContext;
  /** How far the largest training up to `year` reached, in metres. Up to there the world is lit. */
  readonly reach: number;
  /** With a fraction for the day. */
  readonly year: number;
  /** For motion that never ends, such as waving. Stands still while `isCalm`. */
  readonly seconds: number;
  /** Somebody wants no motion. Everything has to look finished in a single picture. */
  readonly isCalm: boolean;
  readonly quality: Quality;
  /**
   * 1 is the true space. Towards 0 it unfolds: a model at the distance r then appears at
   * R * (r / R) ** fold, where R is the farthest model. Directions stay. Layers that show true
   * places are only needed while it is 1.
   */
  readonly fold: number;
}

export interface WorldLabel {
  readonly text: string;
  readonly detail?: string;
  /** In metres from O. */
  readonly place: Vector;
  /** CSS pixels between the place and the text. */
  readonly gap: number;
  /** From 0 to 1. */
  readonly opacity: number;
  /** Lower numbers win where two labels need the same place. 0 is for the model of a chapter. */
  readonly priority: number;
}

/**
 * One kind of thing at one range of distances. Every method may be called many times for the same
 * moment and must then show the same: what is seen depends only on the view, never on the last one.
 */
export interface WorldLayer {
  /** Cheap and without drawing. Everything else is only called after a yes. */
  readonly isNeeded: (view: WorldView) => boolean;
  /**
   * For pictures of its own, such as shadows and screens. The only place where a layer may bind a
   * framebuffer or change the viewport. Finds the state of `reset` and need not tidy up either, but
   * has to bind and clear its own framebuffer first.
   */
  readonly prepare?: (view: WorldView) => void;
  /**
   * Draws everything that is not in front of a layer further inside. Finds the state of `reset`
   * and an empty depth. May change blending, depth and culling, and need not tidy up.
   */
  readonly draw: (view: WorldView) => void;
  /**
   * Draws what has got between the camera and the layers further inside, see `isInFront`. Finds the
   * state of `reset`, but without a depth test: farther things first.
   */
  readonly drawFront?: (view: WorldView) => void;
  readonly addLabels?: (view: WorldView, add: (label: WorldLabel) => void) => void;
  readonly dispose: () => void;
}

/**
 * How a layer comes into being. Answers when it can draw at once: programs are translated (see
 * `waitForPrograms`) and shapes are ready, worked out in slices short enough for a running film.
 * It may paint textures of its own on the way, but has to give back the framebuffer before it waits,
 * because the film goes on in between.
 * `null` if the graphics card refuses or if `signal` says that nobody waits any more.
 */
export type CreateLayer = (
  gl: WebGL2RenderingContext,
  signal: AbortSignal,
) => Promise<WorldLayer | null>;

/** Metres below O. The ruler under Milli is as thick as Milli is tall. The house is invented. */
export const TABLE_LEVEL = -0.001;
export const ROOF_LEVEL = TABLE_LEVEL - 0.75;
export const STREET_LEVEL = ROOF_LEVEL - 20;
export const EARTH_MIDDLE: Vector = [0, STREET_LEVEL - EARTH_RADIUS, 0];

/**
 * The table in metres: a round plate with O above its middle. `macroLayer` draws the plate from
 * the first picture until it is too small to be seen, `groundLayer` everything below it.
 */
export const TABLE = { radius: 0.6, thickness: 0.03 } as const;

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Whether a ball can cover something that is nearer to O than itself. That is so once the camera
 * has passed the plane that touches the ball on the side of O, because everything further inside
 * lies beyond this plane. Right for every ball that is farther out than all of the inner layers.
 */
export function isInFront({ eye }: Sight, place: Vector, radius = 0): boolean {
  const distance = Math.hypot(...place);
  return distance > radius && dot(eye, place) > (distance - radius) * distance;
}

/** For labels and for pointing. The picture itself is right without asking. */
export function isBehindEarth({ eye }: Sight, place: Vector): boolean {
  const way: Vector = [place[0] - eye[0], place[1] - eye[1], place[2] - eye[2]];
  const toMiddle: Vector = [
    EARTH_MIDDLE[0] - eye[0],
    EARTH_MIDDLE[1] - eye[1],
    EARTH_MIDDLE[2] - eye[2],
  ];
  const length = Math.hypot(...way);
  const nearest = dot(way, toMiddle) / length;
  if (nearest <= 0 || nearest >= length) return false;
  const miss = Math.hypot(
    ...toMiddle.map((value, axis) => value - ((way[axis] ?? 0) / length) * nearest),
  );
  return miss < EARTH_RADIUS;
}

/**
 * What every layer can rely on, no matter what the one before has left behind. Whatever draws
 * shadows or leaves would otherwise paint nothing, or only every second pixel, into the next picture.
 */
function reset(gl: WebGL2RenderingContext): void {
  gl.disable(gl.BLEND);
  gl.blendEquation(gl.FUNC_ADD);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LESS);
  gl.depthMask(true);
  gl.disable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.activeTexture(gl.TEXTURE0);
  gl.colorMask(true, true, true, true);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
}

/**
 * Takes one picture. The layers come in the order from outside to inside. Each one covers those
 * before it, so they need no common depth, which no graphics card could offer over 21 powers of
 * ten. Then the other way round for whatever has got in front. The depth of the innermost layer
 * remains for the focus of the film.
 */
export function drawWorld(
  film: Film,
  layers: readonly WorldLayer[],
  view: WorldView,
  finish?: FilmFinish,
): void {
  const { gl } = view;
  const needed = layers.filter((layer) => layer.isNeeded(view));
  for (const layer of needed) {
    if (!layer.prepare) continue;
    reset(gl);
    layer.prepare(view);
  }
  film.begin();
  for (const layer of needed) {
    reset(gl);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    layer.draw(view);
  }
  // Not `toReversed`, which some browsers with WebGL 2 do not know yet.
  for (const layer of [...needed].reverse()) {
    if (!layer.drawFront) continue;
    reset(gl);
    gl.disable(gl.DEPTH_TEST);
    layer.drawFront(view);
  }
  film.end(finish);
}
