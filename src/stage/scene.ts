import type { FilmFinish, Quality } from "../lib/film";
import type { Vector } from "../lib/matrix";
import type { Centre } from "../universe/camera";
import type { ProjectedPlace, Sight } from "../universe/layer";

/**
 * The contract between the stage and the scenes on it. A view has one canvas, one camera and one
 * `SceneStage`, and its exhibits put their scenes on it one after the other.
 *
 * Units: 1 is the radius of the Earth or of the glass ball, or one unit of the tree. For the camera
 * of the universe this is one metre, so whoever computes with powers of ten writes
 * `metresToDecades(distance)`, and a scene calls `sight.getMatrix(1, near, far)`. Azimuth 0 looks
 * from +z, a quarter turn from +x, and y is up. Angles are in radians, times in seconds, places in
 * the picture in CSS pixels from its upper left corner.
 *
 * Light: a scene draws light and no finished colours, as described in `universe/layer.ts`. What the
 * machine made is cool, linear (0.30, 0.72, 1.00), what comes from people is warm, linear
 * (1.00, 0.55, 0.20).
 *
 * Who calls what when:
 * 1. The view gives its canvas to `useSceneStage` and hands the stage to the exhibit.
 * 2. The exhibit asks for its scene with `load`, in an effect and with the signal of this effect. The
 *    stage keeps it under its key, so the second visit gets the same scene at once.
 * 3. The exhibit tells the scene what to show with the methods of this scene, then calls `show`.
 *    After every later change of the scene it calls `wake`, because a stage where nothing moves draws
 *    nothing.
 * 4. For every picture the stage calls `prepare` of all visible scenes, then `draw`, then `getFinish`
 *    of the scene that stays.
 * 5. When it leaves, the exhibit takes its pointer handler back with `setPointerHandler(null)`. It
 *    never disposes a scene. The stage does that when the view closes or the graphics card is lost.
 */

/** The night behind every scene, as linear light. The stage fills the picture with it. */
export const NIGHT: Vector = [0.0022, 0.004, 0.0075];

/** One picture, as a scene gets to see it. */
export interface SceneView extends Sight {
  readonly gl: WebGL2RenderingContext;
  /** For motion that never ends. Stands still while somebody has stopped the picture. */
  readonly seconds: number;
  /**
   * Since the last picture, at most 0.1. It is 0 if the same moment is drawn once more, for example in
   * a new size, and while the picture is stopped.
   */
  readonly step: number;
  /** Somebody wants no motion. Everything has to look finished in a single picture. */
  readonly isCalm: boolean;
  /** 3 is everything a scene has to offer, 0 the least that still looks right. */
  readonly quality: Quality;
  /**
   * 0 to 1, how much of the scene is there during a change of scenes, otherwise 1. Two scenes are
   * then in one picture, the leaving one first. So a scene multiplies its light by `share`, and what
   * covers something behind it also multiplies its cover, with `BLEND` switched on. Size and camera
   * of a dive are the business of the stage, they are already in this view.
   */
  readonly share: number;
}

export interface Scene {
  /**
   * For pictures of its own, such as the mirror in the ice. The only place where a scene may bind a
   * framebuffer or change the viewport, and it has to bind and clear its own framebuffer first.
   */
  readonly prepare?: (view: SceneView) => void;
  /**
   * Draws into the open film, over the night and an empty depth. Finds the same state as a layer of
   * the universe: blending off but ready for light that already contains its cover (`ONE`,
   * `ONE_MINUS_SRC_ALPHA`), depth test `LESS`, no culling. Need not tidy up.
   */
  readonly draw: (view: SceneView) => void;
  /** Exposure and glow of this scene. During a change the stage blends between the two. */
  readonly getFinish?: (view: SceneView) => FilmFinish;
  /**
   * Whether the next picture would be another one although the camera rests. Asked after every
   * picture. A scene that answers false must be woken with `wake` after a change.
   */
  readonly isMoving: () => boolean;
  readonly dispose: () => void;
}

/**
 * How a scene comes into being. Answers when it can draw at once, with programs translated (see
 * `waitForPrograms`). It gives back the framebuffer before it waits, because the film goes on in
 * between. `null` if the graphics card refuses, or if `signal` says that nobody waits any more.
 */
export type CreateScene<S extends Scene> = (
  gl: WebGL2RenderingContext,
  signal: AbortSignal,
) => Promise<S | null>;

/** Where the camera stands. */
export interface Shot {
  /** From the target, in units of the scene. */
  readonly distance: number;
  readonly azimuth: number;
  /** Above the horizon. */
  readonly elevation: number;
  /** What the camera looks at, `[0, 0, 0]` if it is left out. */
  readonly target?: Vector;
}

/** How far a hand can move the camera. Flights go wherever they want. */
export interface ShotLimits {
  readonly distance: readonly [low: number, high: number];
  readonly elevation: readonly [low: number, high: number];
}

/**
 * `cut` is there at once. `fade` takes 0.6 s through `share` alone. `dive` takes 1.4 s: the camera
 * flies into the old scene, and the new one grows in its middle.
 */
export type SceneChange = "cut" | "dive" | "fade";

/**
 * What a pointer does on the picture. Mouse and pen send `hover` while no button is pressed and
 * `leave` when they go. Everything that touches sends `press`, then `drag` while it moves and
 * `release` at the end. If it has hardly moved, `tap` comes right after `release`, so a finger can
 * choose what a mouse points at.
 */
export interface StagePointer {
  readonly kind: "hover" | "press" | "drag" | "release" | "tap" | "leave";
  /** In CSS pixels from the upper left corner of the picture, like the places of `project`. */
  readonly x: number;
  readonly y: number;
}

/**
 * Only the answer to `press` counts. True keeps the hand: the camera does not turn until `release`,
 * because the hand holds something, for example Berlin.
 */
export type PointerHandler = (pointer: StagePointer, sight: Sight) => boolean;

/**
 * The stage as the exhibits see it. The class in `sceneStage.ts` is this and nothing more. Exhibits
 * import the type from here, so that they do not depend on the file with the camera and the film.
 */
export interface SceneStage {
  /** Creates the scene once per key. `null` if it cannot be drawn or `signal` was aborted. */
  readonly load: <S extends Scene>(
    key: string,
    create: CreateScene<S>,
    signal: AbortSignal,
  ) => Promise<S | null>;
  /**
   * Puts a scene on the stage and sends the camera to its shot. If the scene is already there, only
   * the camera flies. `cut` if `change` is left out, and always while nobody wants motion.
   */
  readonly show: (scene: Scene, shot: Shot, limits: ShotLimits, change?: SceneChange) => void;
  /** What is left out stays as it is. Without `seconds` the way decides how long it takes. */
  readonly fly: (shot: Partial<Shot>, seconds?: number) => void;
  /** Radians per second, 0 for none. Rests for 6 s after a hand, and always while it is stopped. */
  readonly setDrift: (radiansPerSecond: number) => void;
  /**
   * Where the target appears, as shares of the picture. By default [0.66, 0.5] from 768 px on,
   * beside the text, and otherwise [0.5, 0.27], above it.
   */
  readonly setCentre: (centre: Centre) => void;
  /** `isStill`: somebody has stopped the picture. `isCalm`: somebody wants no motion at all. */
  readonly setMotion: (motion: { readonly isStill: boolean; readonly isCalm: boolean }) => void;
  readonly setPointerHandler: (handler: PointerHandler | null) => void;
  /** Where a place of the scene appears now, `null` behind the camera. */
  readonly project: (place: Vector) => ProjectedPlace | null;
  readonly getSight: () => Sight;
  /** Something has changed, so at least one more picture is needed. */
  readonly wake: () => void;
  readonly dispose: () => void;
}

/** What `useSceneStage` gives to a view. */
export interface SceneStageState {
  /**
   * `loading` until it is known whether the device can draw. `flat` if there is no graphics card or it
   * is far too slow: then `stage` is `null`, and every exhibit shows its flat picture instead.
   */
  readonly kind: "loading" | "film" | "flat";
  readonly stage: SceneStage | null;
  /** The device asks for less motion. */
  readonly isCalm: boolean;
  /** Somebody has pressed "Bewegung anhalten". */
  readonly isStill: boolean;
  readonly setStill: (isStill: boolean) => void;
}
