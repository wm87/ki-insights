import { metresToDecades } from "../domain/scale";
import { createFilm, DEFAULT_BLOOM, FILM_CONTEXT, type Film, type FilmFinish } from "../lib/film";
import type { Vector } from "../lib/matrix";
import { createProgram, finish as waitForCard } from "../lib/webgl";
import {
  CameraMotion,
  createSight,
  type CameraLimits,
  type CameraState,
  type Centre,
} from "../universe/camera";
import { drawWorld, type ProjectedPlace, type Sight, type WorldLayer } from "../universe/layer";
import {
  NIGHT,
  type CreateScene,
  type PointerHandler,
  type Scene,
  type SceneChange,
  type SceneStage as Stage,
  type SceneView,
  type Shot,
  type ShotLimits,
  type StagePointer,
} from "./scene";

export interface SceneStageEvents {
  /**
   * The picture has ended for good: the graphics card is lost or refuses a scene, or the device is
   * far too slow. Called at most once, and afterwards the stage only waits to be disposed.
   */
  readonly onFailure: () => void;
}

/** A stage of this app counts in its own unit, and nothing on it unfolds or grows old. */
const NO_HISTORY = { reach: 0, year: 0, fold: 1 } as const;
const LONGEST_STEP = 0.1;

/** Radians per pixel of a hand, and what a wheel, two fingers on a touchpad or a key do. */
const TURN = 0.0052;
const WHEEL_ZOOM = 0.0011;
const PINCH_ZOOM = 0.006;
const LONGEST_WHEEL_STEP = 260;
const KEY_TURN = 0.22;
const KEY_ZOOM = 0.08;
/** Pixels up to which a touch is a tap. */
const TAP_REACH = 6;
/** Seconds until the camera is back after a finger that only wanted to scroll. */
const GIVING_BACK = 0.4;

/** Seconds that the drift rests after a hand, and how quickly it comes back, per second. */
const DRIFT_REST = 6;
const DRIFT_EASE = 1.6;
const STILL_DRIFT = 1e-4;
/** How quickly the target finds a new place in the picture, per second. */
const CENTRING = 2.4;
const STILL_CENTRE = 2e-4;

const FADE_SECONDS = 0.6;
/** The new scene comes a little closer while it appears. */
const FADE_APPROACH = { distance: 1.12, seconds: 1.2 } as const;
/**
 * Both scenes of a dive share one flight: the new one stands in the middle of the old one from the
 * beginning, and the camera comes nearer to both at the same rate. So nothing has to be stretched,
 * and a hand may take over at any moment.
 */
const DIVE = {
  seconds: 1.4,
  /** Of the distance before the dive, and of the nearest that a hand may come. */
  depth: 0.25,
  beyondLimit: 0.7,
  turn: 0.55,
  leaving: [0.35, 1],
  coming: [0.45, 1.4],
} as const;

/** Seconds per picture. Slower than this, and somebody has to find out whose fault it is. */
const SLOW_STEP = 0.0205;
/** What a picture may cost, so that 60 of them fit into a second beside the rest of the page. */
const DEAR_COST = 0.0145;
/** Fewer than 16 pictures a second are no motion at all. */
const USELESS_COST = 0.06;
const MEASURED_PICTURES = 3;
/** The first pictures of a scene do not count, because the card still prepares itself for them. */
const WARMING_UP = 4;
/** So many pictures or so many seconds make one look at the pace. */
const LOOK = { fewest: 4, pictures: 20, seconds: 0.35 } as const;
/** Whoever is not to blame is asked less and less often. */
const LONGEST_PATIENCE = 32;

const PHONE = "(pointer: coarse) and ((width < 48rem) or (height < 30rem))";
const KEYS_TEXT =
  "Bild zum Drehen. Mit den Pfeiltasten drehen, mit Plus und Minus näher und weiter, mit Null zurück zum Anfang.";

const NIGHT_VERTEX = `#version 300 es
uniform vec2 size;
uniform vec2 centre;
out vec2 way;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vec2 place = vec2(corner.x + 1.0, 1.0 - corner.y) * 0.5;
  way = (place - centre) * size;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;
/** The faint light around the middle is the one that the stylesheet paints before the film begins. */
const NIGHT_FRAGMENT = `#version 300 es
precision highp float;
uniform float reach;
in vec2 way;
out vec4 color;
void main() {
  float share = max(0.0, 1.0 - length(way) / reach);
  vec3 night = vec3(${NIGHT.map((value) => value.toFixed(5)).join(", ")});
  vec3 light = share * (vec3(0.0042, 0.0125, 0.0235) + share * vec3(0.0012, 0.0029, 0.0041));
  color = vec4(night + light, 1.0);
}`;

const ease = (share: number) => share * share * (3 - 2 * share);
const clamp = (value: number) => Math.min(1, Math.max(0, value));

const toCamera = ({ distance, azimuth, elevation, target }: Shot): CameraState => ({
  decades: metresToDecades(distance),
  azimuth,
  elevation,
  fold: 1,
  target: target ?? [0, 0, 0],
});

const toGoal = ({ distance, azimuth, elevation, target }: Partial<Shot>): Partial<CameraState> => ({
  ...(distance !== undefined && { decades: metresToDecades(distance) }),
  ...(azimuth !== undefined && { azimuth }),
  ...(elevation !== undefined && { elevation }),
  ...(target && { target }),
});

const toLimits = ({ distance: [low, high], elevation }: ShotLimits): CameraLimits => ({
  decades: [metresToDecades(low), metresToDecades(high)],
  elevation,
});

const getDefaultCentre = (width: number): Centre => (width >= 768 ? [0.66, 0.5] : [0.5, 0.27]);

/** The same movement within other limits. Its speed is what one more moment makes of it. */
function limitMotion(motion: CameraMotion, limits: ShotLimits): CameraMotion {
  const moment = 1 / 60;
  const next = new CameraMotion(motion.state, toLimits(limits));
  motion.step(moment);
  next.follow(motion.state, moment);
  return next;
}

/** How a share changes: after `start` seconds it leaves `from`, after `end` seconds it is `to`. */
interface Fade {
  readonly from: number;
  readonly to: number;
  readonly start: number;
  readonly end: number;
  seconds: number;
}

const createFade = (from: number, to: number, start: number, end: number): Fade => ({
  from,
  to,
  start,
  end,
  seconds: 0,
});

/** A scene while it is on the stage, with a camera of its own. */
interface Act {
  readonly scene: Scene;
  motion: CameraMotion;
  limits: ShotLimits;
  /** Where the last shot led to. The key for the beginning goes back there. */
  home: Shot;
  share: number;
  fade: Fade | null;
}

interface Spot {
  readonly x: number;
  readonly y: number;
}

interface Night {
  readonly draw: (
    size: { readonly width: number; readonly height: number },
    centre: Centre,
  ) => void;
  readonly dispose: () => void;
}

/** The background of every picture. `null` if the graphics card refuses it. */
function createNight(gl: WebGL2RenderingContext): Night | null {
  const program = createProgram(gl, NIGHT_VERTEX, NIGHT_FRAGMENT);
  if (!program) return null;
  const array = gl.createVertexArray();
  return {
    draw: ({ width, height }, [x, y]) => {
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(program.program);
      gl.uniform2f(program.find("size"), width, height);
      gl.uniform2f(program.find("centre"), x, y);
      gl.uniform1f(program.find("reach"), width >= 768 ? 672 : 320);
      gl.bindVertexArray(array);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
    dispose: () => {
      gl.deleteVertexArray(array);
      gl.deleteProgram(program.program);
    },
  };
}

interface PaceKeeper {
  /**
   * To be told after every picture how many seconds ago the last one was. `measure` waits for the
   * graphics card and answers how long this picture has taken. False if there is no hope.
   */
  readonly look: (seconds: number, measure: () => number) => boolean;
  /** Forgets what it has seen so far, because it says nothing about what comes now. */
  readonly restart: () => void;
}

/**
 * Finds the best picture that a device can draw smoothly. Rare pictures alone say little, because
 * the computer may be busy with something else. So when they get rare, the next few are measured. If
 * the picture is to blame it goes down the ladder of the film, a few pictures per step and without a
 * stop, so that all is over within moments and nothing ever freezes.
 */
function createPaceKeeper(film: Film): PaceKeeper {
  let count = 0;
  let sum = 0;
  let costs: number[] | null = null;
  let patience = 1;
  let wasDear = false;
  let wasUseless = false;

  const restart = () => {
    count = -WARMING_UP;
    sum = 0;
    costs = null;
  };
  /** Decides about the pictures that were measured. */
  const judge = (cost: number): boolean => {
    costs = null;
    if (cost <= DEAR_COST) {
      patience = Math.min(LONGEST_PATIENCE, patience * 2);
      wasDear = false;
      return true;
    }
    // A little too dear may be bad luck, so that has to happen twice in a row.
    const isFar = cost > DEAR_COST * 2;
    if (!isFar && !wasDear) {
      wasDear = true;
      return true;
    }
    if (film.simplify()) {
      // Whoever is on the way down measures at once whether that was enough.
      wasDear = true;
      costs = [];
      return true;
    }
    const isHopeless = cost > USELESS_COST && wasUseless;
    wasUseless = cost > USELESS_COST;
    patience = wasUseless ? 1 : LONGEST_PATIENCE;
    return !isHopeless;
  };

  restart();
  return {
    restart,
    look: (seconds, measure) => {
      if (costs) {
        costs.push(measure());
        // The quickest one, because the others may have waited for something else.
        return costs.length < MEASURED_PICTURES || judge(Math.min(...costs));
      }
      count += 1;
      if (count > 0) sum += seconds;
      const { fewest, pictures } = LOOK;
      if (count < fewest || (count < pictures * patience && sum < LOOK.seconds * patience)) {
        return true;
      }
      const isSlow = sum / count > SLOW_STEP && !document.hidden;
      count = 0;
      sum = 0;
      if (isSlow) costs = [];
      return true;
    },
  };
}

/**
 * One canvas, one film and one camera for all scenes of a view, see `scene.ts` for the contract.
 *
 * - Nothing is drawn while nothing changes. Whoever changes a scene has to call `wake`.
 * - The clipping planes of a scene should follow `sight.distance`: at the beginning of a dive the
 *   camera is up to eight times farther away from the new scene than its shot says.
 * - The target, the drift and the pointer handler belong to the stage and not to a scene. They stay as
 *   they are until somebody sets them again.
 * - While somebody has stopped the picture, `step` is 0. If they then ask for something else, for
 *   example with a slider, or for another scene, it is drawn with `isCalm`, so the answer is there at
 *   once. When the picture goes on, `isCalm` is again what the device says.
 */
export class SceneStage implements Stage {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly film: Film;
  private readonly night: Night;
  private readonly events: SceneStageEvents;
  private readonly pace: PaceKeeper;
  private readonly stopper = new AbortController();
  private readonly resizing: ResizeObserver;
  /** Under their keys. Each is created only once, even if two visitors ask at the same time. */
  private readonly loading = new Map<string, Promise<Scene | null>>();
  private readonly scenes = new Set<Scene>();

  /** The last one is the scene that stays, those before it are leaving. */
  private acts: readonly Act[] = [];
  private isStill = false;
  private isCalm = false;
  /** Since the picture was stopped: whether somebody has asked for something, and has got it. */
  private hasAsked = false;
  private isAnswered = false;
  private hasFailed = false;

  private size = { width: 0, height: 0, pixelRatio: 1 };
  private centre: Centre = [0.5, 0.5];
  private wantedCentre: Centre | null = null;
  private seconds = 0;
  private request = 0;
  private previous = 0;
  private isAwake = false;

  /** The flight of a shot. A hand that takes hold ends it. */
  private isFlying = false;
  /** Whether the camera moves because of a hand, a wheel or a key. */
  private isLed = false;
  private drift = 0;
  private driftSpeed = 0;
  private driftRest = 0;

  private handler: PointerHandler | null = null;
  private readonly pointers = new Map<number, Spot>();
  /** The hand holds something in the scene and not the camera. */
  private isHolding = false;
  /** Where the hand came down. `null` as soon as it has moved too far for a tap. */
  private tapSpot: Spot | null = null;
  /** Where the camera was before a single finger came. `null` for everything else. */
  private pressed: CameraState | null = null;

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    film: Film,
    night: Night,
    events: SceneStageEvents,
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.film = film;
    this.night = night;
    this.events = events;
    this.pace = createPaceKeeper(film);
    this.resizing = new ResizeObserver(this.resize);
    this.resizing.observe(canvas);
    // The view around it grows with its text, and then the page can suddenly be scrolled.
    if (canvas.parentElement) this.resizing.observe(canvas.parentElement);
    this.listen();
    this.resize();
    if (window.matchMedia(PHONE).matches) {
      while (film.getFormat().quality > 1 && film.simplify());
    }
  }

  /** `null` where the browser cannot draw this kind of picture. */
  static create(canvas: HTMLCanvasElement, events: SceneStageEvents): SceneStage | null {
    const gl = canvas.getContext("webgl2", FILM_CONTEXT);
    if (!gl) return null;
    const film = createFilm(gl);
    const night = film && createNight(gl);
    if (night) return new SceneStage(canvas, gl, film, night, events);
    film?.dispose();
    return null;
  }

  async load<S extends Scene>(
    key: string,
    create: CreateScene<S>,
    signal: AbortSignal,
  ): Promise<S | null> {
    // Goes on even if nobody waits any more. Whoever comes back finds it ready.
    const loading = this.loading.get(key) ?? this.keep(create(this.gl, this.stopper.signal));
    this.loading.set(key, loading);
    const scene = await loading;
    // The same key always stands for the same kind of scene.
    return signal.aborted || this.isClosed ? null : (scene as S | null);
  }

  show(scene: Scene, shot: Shot, limits: ShotLimits, change: SceneChange = "cut"): void {
    if (this.isClosed) return;
    const last = this.acts.at(-1);
    if (last?.scene === scene) {
      last.motion = limitMotion(last.motion, limits);
      last.limits = limits;
      this.fly({ target: [0, 0, 0], ...shot });
      return;
    }
    const before = this.acts.find((act) => act.scene === scene);
    const isCut = !last || change === "cut" || this.isStill || this.isCalm;
    const motion =
      !isCut && before
        ? limitMotion(before.motion, limits)
        : new CameraMotion(toCamera(shot), toLimits(limits));
    const act: Act = { scene, motion, limits, home: shot, share: 1, fade: null };
    // A film that cannot begin would leave the new scene at its first moment, often an empty one.
    this.isAnswered = this.isStill;
    this.isFlying = !isCut;
    this.isLed = false;
    this.driftSpeed = 0;
    if (isCut) {
      this.acts = [act];
      this.centre = this.centreGoal;
    } else {
      this.acts = [...this.acts.filter((other) => other !== before), act];
      act.share = before?.share ?? 0;
      if (change === "dive" && !before) this.dive(last, act);
      else this.blend(act);
    }
    this.pace.restart();
    this.ask();
  }

  fly(shot: Partial<Shot>, seconds?: number): void {
    const act = this.acts.at(-1);
    if (!act || this.isClosed) return;
    act.home = { ...act.home, ...shot };
    act.motion.flyTo(toGoal(shot), seconds);
    this.isFlying = true;
    this.isLed = false;
    this.driftSpeed = 0;
    if (this.isStill || this.isCalm) this.arrive(act);
    this.ask();
  }

  setDrift(radiansPerSecond: number): void {
    this.drift = radiansPerSecond;
    this.ask();
  }

  setCentre(centre: Centre): void {
    this.wantedCentre = centre;
    if (this.isStill || this.isCalm || this.acts.length === 0) this.centre = centre;
    this.ask();
  }

  setMotion({ isStill, isCalm }: { readonly isStill: boolean; readonly isCalm: boolean }): void {
    this.isStill = isStill;
    this.isCalm = isCalm;
    this.hasAsked = false;
    this.isAnswered = false;
    const act = this.acts.at(-1);
    if (act && (isStill || isCalm)) {
      // Two scenes in one picture are nothing to stop at, and a flight can wait until it goes on.
      if (this.acts.length > 1 || isCalm) this.arrive(act);
      this.acts = [act];
      act.share = 1;
      act.fade = null;
      this.centre = this.centreGoal;
    }
    this.pace.restart();
    this.ask();
  }

  setPointerHandler(handler: PointerHandler | null): void {
    this.handler = handler;
    this.isHolding = false;
  }

  project(place: Vector): ProjectedPlace | null {
    return this.getSight().project(place);
  }

  getSight(): Sight {
    const act = this.acts.at(-1);
    const camera = act?.motion.state ?? toCamera({ distance: 4, azimuth: 0, elevation: 0 });
    return createSight(camera, this.film.getFormat(), this.centre);
  }

  wake(): void {
    if (this.isStill && this.hasAsked) this.isAnswered = true;
    this.ask();
  }

  dispose(): void {
    if (this.isClosed) return;
    this.stopper.abort();
    this.resizing.disconnect();
    cancelAnimationFrame(this.request);
    this.acts = [];
    this.handler = null;
    for (const scene of this.scenes) scene.dispose();
    this.scenes.clear();
    this.night.dispose();
    this.film.dispose();
  }

  private get isClosed(): boolean {
    return this.stopper.signal.aborted;
  }

  private get centreGoal(): Centre {
    return this.wantedCentre ?? getDefaultCentre(this.size.width);
  }

  private async keep(creation: Promise<Scene | null>): Promise<Scene | null> {
    const scene = await creation;
    if (this.isClosed) {
      scene?.dispose();
      return null;
    }
    if (scene) this.scenes.add(scene);
    else this.fail();
    return scene;
  }

  private fail(): void {
    if (this.hasFailed || this.isClosed) return;
    this.hasFailed = true;
    cancelAnimationFrame(this.request);
    this.events.onFailure();
  }

  /** The camera of the old scene flies into it, that of the new one comes along. */
  private dive(from: Act, to: Act): void {
    const { state } = from.motion;
    const depth = Math.min(
      state.decades + Math.log10(DIVE.depth),
      metresToDecades(from.limits.distance[0] * DIVE.beyondLimit),
    );
    const goal = toCamera(to.home);
    to.motion.jumpTo({
      ...goal,
      decades: goal.decades + state.decades - depth,
      azimuth: goal.azimuth - DIVE.turn,
      elevation: state.elevation,
    });
    to.motion.flyTo(goal, DIVE.seconds);
    from.motion.flyTo(
      { decades: depth, azimuth: state.azimuth + DIVE.turn, elevation: goal.elevation },
      DIVE.seconds,
    );
    to.fade = createFade(to.share, 1, ...DIVE.coming);
    for (const act of this.acts) {
      if (act !== to) act.fade = createFade(act.share, 0, ...DIVE.leaving);
    }
  }

  private blend(to: Act): void {
    const goal = toCamera(to.home);
    // Whoever comes back before it has left goes on from where it is.
    if (to.share === 0) {
      const away = to.home.distance * FADE_APPROACH.distance;
      to.motion.jumpTo({ ...goal, decades: metresToDecades(away) });
    }
    to.motion.flyTo(goal, FADE_APPROACH.seconds);
    to.fade = createFade(to.share, 1, 0, FADE_SECONDS);
    for (const act of this.acts) {
      if (act === to) continue;
      act.motion.release();
      act.fade = createFade(act.share, 0, 0, FADE_SECONDS);
    }
  }

  /** At once where everything is heading. */
  private arrive({ motion }: Act): void {
    motion.settle();
    this.isFlying = false;
    this.isLed = false;
  }

  private readonly resize = (): void => {
    if (this.isClosed) return;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const { devicePixelRatio: pixelRatio } = window;
    const page = document.documentElement;
    // The page may only be scrolled with a finger where there is something to scroll.
    const canScroll = page.scrollHeight > page.clientHeight + 1;
    this.canvas.style.touchAction = canScroll ? "pan-y" : "none";
    const { size } = this;
    const isSame = size.width === width && size.height === height && size.pixelRatio === pixelRatio;
    if (isSame || width === 0 || height === 0) return;
    this.size = { width, height, pixelRatio };
    this.film.resize(width, height, pixelRatio);
    this.centre = this.centreGoal;
    this.pace.restart();
    // A new size empties the canvas, so it cannot wait for the next picture.
    this.paint(0);
    this.ask();
  };

  private paint(step: number): void {
    const { gl, film, seconds, size } = this;
    if (size.width === 0 || this.isClosed) return;
    const format = film.getFormat();
    const pictures = this.acts.flatMap(({ scene, motion, share }) => {
      if (share <= 0) return [];
      const view: SceneView = {
        ...createSight(motion.state, format, this.centre),
        gl,
        seconds,
        step,
        isCalm: this.isCalm || this.isAnswered,
        quality: format.quality,
        share: ease(share),
      };
      return [{ scene, view }];
    });
    // Before the first scene there is only the night, so that nobody sees an empty canvas.
    const space = pictures.at(-1)?.view ?? {
      ...this.getSight(),
      gl,
      seconds,
      isCalm: true,
      quality: format.quality,
    };
    const night: WorldLayer = {
      isNeeded: () => true,
      draw: () => {
        this.night.draw(size, this.centre);
      },
      dispose: () => undefined,
    };
    const layers = pictures.map(({ scene, view }): WorldLayer => ({
      isNeeded: () => true,
      prepare: () => {
        scene.prepare?.(view);
      },
      draw: () => {
        scene.draw(view);
      },
      dispose: () => undefined,
    }));
    drawWorld(film, [night, ...layers], { ...space, ...NO_HISTORY }, blendFinish(pictures));
  }

  /** Makes sure that there will be another picture, and more of them while something moves. */
  private ask(): void {
    this.isAwake = true;
    if (this.request !== 0 || this.isClosed || this.hasFailed) return;
    this.previous = performance.now();
    this.request = requestAnimationFrame(this.advance);
  }

  private readonly advance = (now: number): void => {
    const waited = Math.max(0, now - this.previous) / 1000;
    const elapsed = Math.min(LONGEST_STEP, waited);
    this.previous = now;
    // Until the end the request counts as open. Whatever happens in between may ask for a picture,
    // and two requests for the same one would become four and then eight.
    this.isAwake = false;
    // Another screen has other pixels, and nothing else tells about it.
    if (window.devicePixelRatio !== this.size.pixelRatio) this.resize();
    const isLive = !this.isStill && !this.isCalm;
    if (isLive) this.live(elapsed);
    const act = this.acts.at(-1);
    if (act && this.isCalm) this.arrive(act);
    // A stopped picture still follows a hand.
    else if (act && (isLive || this.isLed)) act.motion.step(elapsed);
    const start = performance.now();
    this.paint(isLive ? elapsed : 0);
    const measure = () => {
      waitForCard(this.gl);
      return (performance.now() - start) / 1000;
    };
    if (act && !act.motion.isMoving) {
      this.isFlying = false;
      this.isLed = false;
    }

    // Two scenes at once cost more than one, but only for a moment.
    if (this.acts.length > 1) this.pace.restart();
    else if (!this.pace.look(waited, measure)) {
      this.request = 0;
      this.fail();
      return;
    }
    this.request = this.isBusy(isLive) ? requestAnimationFrame(this.advance) : 0;
  };

  private isBusy(isLive: boolean): boolean {
    return !this.isClosed && (this.isAwake || this.isLed || (isLive && this.isMoving));
  }

  /** Everything that happens by itself. */
  private live(elapsed: number): void {
    this.seconds += elapsed;
    const act = this.acts.at(-1);
    for (const other of this.acts) {
      const { fade } = other;
      if (other !== act) other.motion.step(elapsed);
      if (!fade) continue;
      fade.seconds += elapsed;
      const time = clamp((fade.seconds - fade.start) / (fade.end - fade.start));
      other.share = fade.from + (fade.to - fade.from) * time;
      if (time === 1) other.fade = null;
    }
    this.acts = this.acts.filter((other) => other === act || other.fade !== null);

    const [x, y] = this.centre;
    const [goalX, goalY] = this.centreGoal;
    const share = 1 - Math.exp(-elapsed * CENTRING);
    this.centre = [x + (goalX - x) * share, y + (goalY - y) * share];

    this.driftRest = this.pointers.size > 0 ? DRIFT_REST : Math.max(0, this.driftRest - elapsed);
    const speed = this.driftRest > 0 || this.isFlying ? 0 : this.drift;
    this.driftSpeed += (speed - this.driftSpeed) * (1 - Math.exp(-elapsed * DRIFT_EASE));
    const isDrifting = Math.abs(this.driftSpeed) > STILL_DRIFT;
    if (act && isDrifting && !this.isFlying) act.motion.turn(this.driftSpeed * elapsed, 0);
  }

  private get isMoving(): boolean {
    const [x, y] = this.centre;
    const [goalX, goalY] = this.centreGoal;
    return (
      this.drift !== 0 ||
      Math.abs(this.driftSpeed) > STILL_DRIFT ||
      Math.hypot(goalX - x, goalY - y) > STILL_CENTRE ||
      this.acts.some(
        ({ scene, motion, fade }) => fade !== null || motion.isMoving || scene.isMoving(),
      )
    );
  }

  /** From now on a hand holds the camera. */
  private take(): CameraMotion | null {
    const act = this.acts.at(-1);
    if (!act) return null;
    this.isFlying = false;
    this.isLed = true;
    this.driftSpeed = 0;
    this.driftRest = DRIFT_REST;
    this.ask();
    return act.motion;
  }

  /** The finger only wanted to scroll the page, and has turned the camera a little on the way. */
  private giveBack(state: CameraState): void {
    this.take()?.flyTo(state, GIVING_BACK);
    this.isFlying = true;
    this.isLed = false;
    this.driftRest = 0;
  }

  private listen(): void {
    const { canvas } = this;
    const { signal } = this.stopper;
    // Whoever uses the keyboard gets to the picture like to every other control.
    canvas.tabIndex = 0;
    canvas.removeAttribute("aria-hidden");
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", KEYS_TEXT);
    canvas.addEventListener("pointerdown", this.handleDown, { signal });
    canvas.addEventListener("pointermove", this.handleMove, { signal });
    canvas.addEventListener("pointerup", this.handleUp, { signal });
    canvas.addEventListener("pointercancel", this.handleUp, { signal });
    canvas.addEventListener("pointerleave", this.handleLeave, { signal });
    canvas.addEventListener("wheel", this.handleWheel, { signal, passive: false });
    canvas.addEventListener("keydown", this.handleKey, { signal });
    canvas.addEventListener(
      "webglcontextlost",
      (event) => {
        // Only then will the browser try to bring it back.
        event.preventDefault();
        this.fail();
      },
      { signal },
    );
    const noteWish = () => {
      if (this.isStill) this.hasAsked = true;
    };
    for (const kind of ["click", "input", "keydown"]) {
      document.addEventListener(kind, noteWish, { signal, capture: true });
    }
  }

  private locate({ clientX, clientY }: MouseEvent): Spot {
    const box = this.canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  }

  private tell(kind: StagePointer["kind"], spot: Spot): boolean {
    return this.handler?.({ kind, ...spot }, this.getSight()) ?? false;
  }

  private readonly handleDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.isHolding || this.acts.length === 0) return;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = "grabbing";
    const spot = this.locate(event);
    const isFirst = this.pointers.size === 0;
    this.pointers.set(event.pointerId, spot);
    this.tapSpot = isFirst ? spot : null;
    this.pressed = isFirst && !this.isFlying ? (this.acts.at(-1)?.motion.state ?? null) : null;
    if (isFirst) this.isHolding = this.tell("press", spot);
    // Touching a flight does not end it, because a finger may only want to scroll the page.
    if (!this.isFlying) this.take()?.grab();
    this.ask();
  };

  private readonly handleMove = (event: PointerEvent): void => {
    const now = this.locate(event);
    const before = this.pointers.get(event.pointerId);
    if (!before) {
      if (event.buttons === 0 && event.pointerType !== "touch") this.tell("hover", now);
      return;
    }
    const { tapSpot } = this;
    if (tapSpot && Math.hypot(now.x - tapSpot.x, now.y - tapSpot.y) > TAP_REACH) {
      this.tapSpot = null;
    }
    const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
    this.pointers.set(event.pointerId, now);
    if (!other) this.tell("drag", now);
    if (this.isHolding || (this.isFlying && this.tapSpot)) return;
    const motion = this.take();
    const count = this.pointers.size;
    motion?.turn((-(now.x - before.x) * TURN) / count, ((now.y - before.y) * TURN) / count);
    if (!other) return;
    const [was, is] = [before, now].map(({ x, y }) => Math.hypot(x - other.x, y - other.y));
    if (was && is) motion?.zoomBy(Math.log10(was / is));
  };

  private readonly handleUp = (event: PointerEvent): void => {
    if (!this.pointers.delete(event.pointerId) || this.pointers.size > 0) return;
    const spot = this.locate(event);
    this.canvas.style.cursor = "";
    this.isHolding = false;
    if (event.type === "pointercancel" && this.pressed) this.giveBack(this.pressed);
    else if (!this.isFlying) this.take()?.release();
    this.tell("release", spot);
    if (this.tapSpot && event.type === "pointerup") this.tell("tap", spot);
    this.tapSpot = null;
    this.ask();
  };

  private readonly handleLeave = (event: PointerEvent): void => {
    if (this.pointers.size === 0 && event.pointerType !== "touch") {
      this.tell("leave", this.locate(event));
    }
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    const isPinch = event.ctrlKey;
    const page = document.documentElement;
    // Where the page itself can scroll the wheel stays with the page.
    if (!isPinch && page.scrollHeight > page.clientHeight + 1) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1);
    const way = Math.min(LONGEST_WHEEL_STEP, Math.max(-LONGEST_WHEEL_STEP, pixels));
    this.take()?.zoomBy(way * (isPinch ? PINCH_ZOOM : WHEEL_ZOOM));
  };

  private readonly handleKey = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const turns: Record<string, readonly [azimuth: number, elevation: number]> = {
      ArrowLeft: [-KEY_TURN, 0],
      ArrowRight: [KEY_TURN, 0],
      ArrowUp: [0, KEY_TURN / 2],
      ArrowDown: [0, -KEY_TURN / 2],
    };
    // On many keyboards the plus needs a second key, and the sign below it is the equals sign.
    const zooms: Record<string, number> = { "+": -KEY_ZOOM, "=": -KEY_ZOOM, "-": KEY_ZOOM };
    const turn = turns[event.key];
    const zoom = zooms[event.key];
    const home = this.acts.at(-1)?.home;
    if (turn) this.take()?.turn(...turn);
    else if (zoom !== undefined) this.take()?.zoomBy(zoom);
    else if (event.key === "0" && home) this.fly({ target: [0, 0, 0], ...home });
    else return;
    event.preventDefault();
  };
}

/** The film is developed once for both scenes, so what they wish for blends like their light. */
function blendFinish(
  pictures: readonly { readonly scene: Scene; readonly view: SceneView }[],
): FilmFinish {
  const wishes = pictures.map(({ scene, view }) => ({
    share: Math.max(1e-3, view.share),
    finish: scene.getFinish?.(view) ?? {},
  }));
  const [only] = wishes;
  if (!only) return {};
  if (wishes.length === 1) return only.finish;
  const whole = wishes.reduce((sum, { share }) => sum + share, 0);
  const mix = (read: (finish: FilmFinish) => number) =>
    wishes.reduce((sum, { share, finish }) => sum + (read(finish) * share) / whole, 0);
  return {
    exposure: mix(({ exposure }) => exposure ?? 1),
    bloom: mix(({ bloom }) => bloom ?? DEFAULT_BLOOM),
  };
}
