import { MODELS, type Model } from "../domain/models";
import { RECORDS } from "../domain/records";
import { decadesToMetres } from "../domain/scale";
import { formatDistance } from "../lib/format";
import type { Vector } from "../lib/matrix";
import { drawMesh, loadMesh, startProgram, updateMesh, waitForPrograms } from "../lib/webgl";
import {
  isBehindEarth,
  type CreateLayer,
  type Sight,
  type WorldLabel,
  type WorldLayer,
  type WorldView,
} from "./layer";
import {
  HAZE_FRAGMENT,
  HAZE_VERTEX,
  HOLLOW,
  LAMP,
  LAY_FRAGMENT,
  LAY_VERTEX,
  LIGHTS_FRAGMENT,
  LIGHTS_VERTEX,
  OWN,
} from "./lightsShaders";
import {
  FACE_FOLD,
  FACE_VIEW,
  FARTHEST,
  foldDistance,
  getLightPlace,
  getMilliShare,
  getStarFace,
  OLDEST_INDEX,
  type StarFace,
} from "./starFace";

/** What has to be known to say which lights are seen where. Every `WorldView` fits. */
export type LightsView = Sight & Pick<WorldView, "year" | "fold" | "seconds" | "isCalm">;

export interface PointedLight {
  /** `null` is the light of the visitor. */
  readonly model: Model | null;
  /** The middle of the light in CSS pixels. */
  readonly x: number;
  readonly y: number;
}

/** One light for each model. Goes outermost, because it paints in front of all other layers. */
export interface LightsLayer extends WorldLayer {
  /**
   * How bright each of `MODELS` is, from 0 to 255, for views that filter them. The numbers are read
   * for every picture, so they may change in place. `null` stands for all of them in full light.
   */
  readonly setLevels: (levels: Uint8Array | null) => void;
  /**
   * Models without an estimate are hollow. Usually that only shows from close up, because at the
   * face every light is a point. With `true` they are rings from everywhere.
   */
  readonly setRings: (areAlwaysOpen: boolean) => void;
  /** The length of the training of the visitor in metres, or `null` before there is one. */
  readonly setOwnLength: (metres: number | null) => void;
  /** The light that somebody points at: the nearest one within `reach` CSS pixels. */
  readonly findLight: (
    view: LightsView,
    x: number,
    y: number,
    reach?: number,
  ) => PointedLight | null;
  /** Where the light of a model is, in metres from O. */
  readonly getPlace: (model: Model, fold: number) => Vector;
}

/** For `findLight`. A finger covers more than the tip of a mouse pointer. */
export const MOUSE_REACH = 18;
export const TOUCH_REACH = 28;

/** From the oldest to the newest model, as in the flat film. */
const AGE_STOPS = ["#ffb45e", "#ffdcae", "#dcecff", "#7fdcf6", "#3fb9e6"] as const;
const OWN_COLOR = "#ffb63e";

/** Radius of the core of an average lamp at the distance of O, as a share of `Sight.focal`. */
const CORE = 0.001_15;
const BRIGHTNESS = 7;
/** Smaller than this many pixels of the picture a lamp would flicker, so it gets darker instead. */
const SMALLEST_CORE = 0.75;
/** A lamp this many times nearer than O no longer gets brighter. It would blind the camera. */
const BLINDING = 3;
/** In CSS pixels. Below that nobody sees the hole. */
const SMALLEST_RING = 2.2;
/** Enlarged points would send too much light if they stayed as bright as before. */
const RING_LIGHT = 0.35;
/** Large and not dazzling. A brighter one would lose its colour and look yellow. */
const OWN_STRENGTH = 6;
const OWN_BRIGHTNESS = 3.2;
/** How much wider than its core the haze around a lamp glows. */
const HAZE_SPREAD = 26;
const FACE_DISTANCE = decadesToMetres(FACE_VIEW.decades);
/** How far a light may lie beside the picture and still shine into it, in CSS pixels. */
const MARGIN = 60;
/** The Earth is smaller than a pixel from here on and can hide nothing. */
const EARTH_MATTERS = 1e12;
/** Metres. Closer to the table Milli stands for the first light, and a second one would blind him. */
const TABLE_EDGE = [0.02, 0.15] as const;
/** Lights below this are too dark to be found by pointing. */
const FINDABLE = 0.05;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Rises smoothly from 0 at `from` to 1 at `to`, or falls when `to` is smaller. */
function ramp(value: number, from: number, to: number): number {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

/** From the screen to light, as bytes. */
function toLight(hex: string): readonly [number, number, number] {
  return [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return 255 * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  }) as [number, number, number];
}

/** Colour and kind of every light, the own one last. They never change. */
function paintLights({ isMeasured }: StarFace): Uint8Array {
  const stops = AGE_STOPS.map(toLight);
  const paint = new Uint8Array((MODELS.length + 1) * 4);
  MODELS.forEach((_, index) => {
    const position = (index / MODELS.length) * (stops.length - 1);
    const lower = Math.floor(position);
    const start = stops[lower] ?? [0, 0, 0];
    const end = stops[lower + 1] ?? start;
    start.forEach((value, channel) => {
      paint[index * 4 + channel] = value + ((end[channel] ?? value) - value) * (position - lower);
    });
    paint[index * 4 + 3] = isMeasured[index] ? LAMP : HOLLOW;
  });
  paint.set([...toLight(OWN_COLOR), OWN], MODELS.length * 4);
  return paint;
}

/** Years after its publication in which a light still flares. The film slows down over time. */
const getFlareYears = (year: number) => 0.25 + Math.max(0, 2026 - year) * 0.035;

/** Place, size and light of every light, four numbers each. See `spot` in the shader. */
type Spots = Float32Array;

/** What a view has asked for. */
interface Wishes {
  levels: Uint8Array | null;
  hasRings: boolean;
  ownLength: number | null;
}

function createMeasure(face: StarFace) {
  const { directions, spans, isMeasured, strengths, ownDirection } = face;
  const years = Float64Array.from(MODELS, ({ year }) => year);
  const count = MODELS.length;

  /**
   * Works in 64 bits. The graphics card would lose a light that is a million times farther away
   * from O than from the camera.
   */
  return (view: LightsView, spots: Spots, { levels, hasRings, ownLength }: Wishes): void => {
    const { eye, right, up, forward, focal, width, height, ratio, distance, year, fold } = view;
    const unfolded = clamp((1 - fold) / (1 - FACE_FOLD));
    const middle = view.project([
      eye[0] + forward[0] * distance,
      eye[1] + forward[1] * distance,
      eye[2] + forward[2] * distance,
    ]);
    const [middleX, middleY] = [middle?.x ?? 0, middle?.y ?? 0];
    // On the flight a lamp has no size of its own, because it would be nothing or everything. In
    // the unfolded space it has one, and it grows when somebody comes closer.
    const reference = distance ** (1 - unfolded) * FACE_DISTANCE ** unfolded;
    const relief = ramp(unfolded, 0.6, 0.95);
    const hollow = ramp(fold, 0.32, 0.18);
    const smallest = SMALLEST_CORE / ratio;
    const flicker = view.isCalm ? 0 : 0.14;
    const beyondTable = ramp(distance, ...TABLE_EDGE);
    const canHide = fold === 1 && distance < EARTH_MATTERS;

    for (let index = 0; index <= count; index += 1) {
      const isOwn = index === count;
      const start = index * 4;
      spots[start + 3] = 0;
      if (isOwn ? ownLength === null : (years[index] ?? 0) > year) continue;
      const share = isOwn || isMeasured[index] ? 1 : hollow;
      const level = isOwn || !levels ? 1 : (levels[index] ?? 0) / 255;
      if (share * level <= 0) continue;

      const away =
        isOwn && ownLength !== null
          ? foldDistance(ownLength, fold)
          : FARTHEST * Math.exp((spans[index] ?? 0) * fold);
      const x = (isOwn ? ownDirection[0] : (directions[index * 3] ?? 0)) * away;
      const y = (isOwn ? ownDirection[1] : (directions[index * 3 + 1] ?? 0)) * away;
      const z = (isOwn ? ownDirection[2] : (directions[index * 3 + 2] ?? 0)) * away;
      const [wayX, wayY, wayZ] = [x - eye[0], y - eye[1], z - eye[2]];
      const depth = wayX * forward[0] + wayY * forward[1] + wayZ * forward[2];
      if (depth <= 0) continue;
      const seenX =
        middleX + ((wayX * right[0] + wayY * right[1] + wayZ * right[2]) / depth) * focal;
      const seenY = middleY - ((wayX * up[0] + wayY * up[1] + wayZ * up[2]) / depth) * focal;

      const scale = reference / depth;
      const strength = isOwn ? OWN_STRENGTH : 1 + ((strengths[index] ?? 1) - 1) * relief;
      const age = year - (years[index] ?? year);
      const flare = isOwn ? 0 : Math.exp((-3 * age) / getFlareYears(year)) * (1 - relief);
      // A stronger lamp looks larger rather than brighter, like a star on a photograph.
      const core = CORE * focal * scale * strength ** 0.4 * (1 + flare);
      const isRing = hasRings && !isOwn && !isMeasured[index];
      const radius = Math.max(core, isRing ? SMALLEST_RING : smallest);
      const beside = MARGIN + radius * 4;
      if (seenX < -beside || seenX > width + beside) continue;
      if (seenY < -beside || seenY > height + beside) continue;
      // Far behind us on the flight everything old moves together into one point, and that one is the
      // light of the very first model.
      const presence =
        index === OLDEST_INDEX ? 1 : Math.max(ramp(away / distance, 0.004, 0.03), relief);
      const light =
        (isOwn ? OWN_BRIGHTNESS : BRIGHTNESS * strength ** 0.2) *
        (isRing ? RING_LIGHT : (core / radius) ** 2) *
        Math.min(1, (BLINDING / scale) ** 1.5) *
        (1 + flare * 4) *
        (1 + flicker * Math.sin(view.seconds * (0.7 + (index % 17) * 0.09) + index * 2.4)) *
        presence *
        beyondTable *
        ramp(depth / distance, 0.01, 0.06) *
        share *
        level;
      if (light < 1e-3 || (canHide && isBehindEarth(view, [x, y, z]))) continue;
      spots[start] = seenX;
      spots[start + 1] = seenY;
      spots[start + 2] = radius;
      spots[start + 3] = light;
    }
  };
}

/** A small picture of the haze. It has no edges, so one pixel for so many CSS pixels is enough. */
const HAZE_STEP = 6;

interface HazePicture {
  /** From now on everything is drawn into it. It starts black. */
  readonly open: (width: number, height: number) => void;
  readonly getTexture: () => WebGLTexture | null;
  readonly dispose: () => void;
}

function createHazePicture(gl: WebGL2RenderingContext): HazePicture {
  // Eight bits show steps in a glow this weak, but less so if they are spread like on a screen.
  const hasFineLight =
    gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
  const kind = hasFineLight ? gl.RGBA16F : gl.SRGB8_ALPHA8;
  const buffer = gl.createFramebuffer();
  let texture: WebGLTexture | null = null;
  let [across, down] = [0, 0];
  return {
    open: (width, height) => {
      const size = [width, height].map((length) => Math.max(1, Math.ceil(length / HAZE_STEP)));
      const [nextAcross = 1, nextDown = 1] = size;
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      if (nextAcross !== across || nextDown !== down) {
        [across, down] = [nextAcross, nextDown];
        gl.deleteTexture(texture);
        texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, 1, kind, across, down);
        for (const [name, value] of [
          [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
          [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
          [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
          [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        ] as const) {
          gl.texParameteri(gl.TEXTURE_2D, name, value);
        }
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      }
      gl.viewport(0, 0, across, down);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    getTexture: () => texture,
    dispose: () => {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(buffer);
    },
  };
}

const shortenName = (name: string) => name.replace(/ \(.*\)$/, "").replace(" 175B", "");

export const createLightsLayer = (async (gl, signal) => {
  const started = [
    startProgram(gl, LIGHTS_VERTEX, LIGHTS_FRAGMENT),
    startProgram(gl, HAZE_VERTEX, HAZE_FRAGMENT),
    startProgram(gl, LAY_VERTEX, LAY_FRAGMENT),
  ] as const;
  const face = await getStarFace();
  const programs = await waitForPrograms(started, signal);
  if (!programs) return null;
  const [lamps, haze, lay] = programs;
  const measure = createMeasure(face);
  const count = MODELS.length;
  const spots: Spots = new Float32Array((count + 1) * 4);
  /** A second one, so that pointing between two pictures does not disturb what is drawn. */
  const pointed: Spots = new Float32Array((count + 1) * 4);
  const paint = paintLights(face);
  const load = (program: typeof lamps) =>
    loadMesh(gl, program, spots, [["spot", 4, 1]], { blocks: [[paint, [["paint", 4, 1]]]] });
  const [lampMesh, hazeMesh] = [load(lamps), load(haze)];
  const hazePicture = createHazePicture(gl);
  const empty = gl.createVertexArray();
  const add = () => {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
  };
  const wishes: Wishes = { levels: null, hasRings: false, ownLength: null };

  const layer: LightsLayer = {
    isNeeded: ({ distance }) => distance > TABLE_EDGE[0],
    // Everything comes in front of the other layers, see `drawFront`.
    draw: () => undefined,
    prepare: (view) => {
      measure(view, spots, wishes);
      // Until the space unfolds, the lamp of Milli is this light. It can still be found by pointing.
      const first = OLDEST_INDEX * 4 + 3;
      spots[first] = (spots[first] ?? 0) * (1 - getMilliShare(view.fold));
      hazePicture.open(view.width, view.height);
      updateMesh(gl, hazeMesh, spots);
      gl.useProgram(haze.program);
      gl.uniform2f(haze.find("extent"), view.width, view.height);
      gl.uniform1f(haze.find("spread"), HAZE_SPREAD);
      gl.uniform1f(haze.find("least"), HAZE_STEP * 1.5);
      add();
      drawMesh(gl, hazeMesh, gl.TRIANGLE_STRIP, { corners: 4 });
    },
    drawFront: (view) => {
      add();
      gl.useProgram(lay.program);
      gl.bindTexture(gl.TEXTURE_2D, hazePicture.getTexture());
      gl.uniform1i(lay.find("haze"), 0);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      updateMesh(gl, lampMesh, spots);
      gl.useProgram(lamps.program);
      gl.uniform2f(lamps.find("extent"), view.width, view.height);
      gl.uniform1f(
        lamps.find("opening"),
        wishes.hasRings ? 1 : ramp(view.distance, FACE_DISTANCE * 0.85, FACE_DISTANCE * 0.6),
      );
      drawMesh(gl, lampMesh, gl.TRIANGLE_STRIP, { corners: 4 });
    },
    addLabels: (view, addLabel) => {
      const { year, fold, distance } = view;
      const { ownLength } = wishes;
      if (ownLength !== null) {
        const away = foldDistance(ownLength, fold);
        const [x, y, z] = face.ownDirection;
        addLabel({
          text: "Das bist du",
          detail: formatDistance(ownLength),
          place: [x * away, y * away, z * away],
          gap: 16,
          opacity: ramp(away / distance, 0.01, 0.03),
          priority: 1,
        });
      }
      const opacity = ramp(fold, 0.9, 1);
      if (opacity <= 0) return;
      for (const { model, year: published, decades } of RECORDS) {
        if (published > year) break;
        const share = decadesToMetres(decades) / distance;
        const label: WorldLabel = {
          text: shortenName(model.name),
          place: getLightPlace(face, model.id, fold),
          gap: 12,
          opacity: opacity * ramp(share, 0.05, 0.12) * ramp(share, 2, 1.2),
          priority: 3,
        };
        if (label.opacity > 0 && !isBehindEarth(view, label.place)) addLabel(label);
      }
    },
    setLevels: (levels) => {
      wishes.levels = levels;
    },
    setRings: (areAlwaysOpen) => {
      wishes.hasRings = areAlwaysOpen;
    },
    setOwnLength: (metres) => {
      wishes.ownLength = metres;
    },
    findLight: (view, x, y, reach = MOUSE_REACH) => {
      measure(view, pointed, wishes);
      let nearest = reach;
      let found = -1;
      for (let index = 0; index <= count; index += 1) {
        if ((pointed[index * 4 + 3] ?? 0) < FINDABLE) continue;
        const gap = Math.hypot((pointed[index * 4] ?? 0) - x, (pointed[index * 4 + 1] ?? 0) - y);
        if (gap > nearest) continue;
        nearest = gap;
        found = index;
      }
      if (found < 0) return null;
      return {
        model: MODELS[found] ?? null,
        x: pointed[found * 4] ?? 0,
        y: pointed[found * 4 + 1] ?? 0,
      };
    },
    getPlace: ({ id }, fold) => getLightPlace(face, id, fold),
    dispose: () => {
      for (const { remove } of [lampMesh, hazeMesh, ...started]) remove();
      hazePicture.dispose();
      gl.deleteVertexArray(empty);
    },
  };
  return layer;
}) satisfies CreateLayer;
