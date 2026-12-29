import type { Position } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import { EARTH_RADIUS } from "../domain/landmarks";
import { loadFineWorld } from "../domain/fineWorld";
import { WORLD_TOPOLOGY } from "../domain/worldGeometry";
import { startProgram, waitForPrograms, type Program } from "../lib/webgl";
import { BERLIN, dot, MOON_PLACE, normalize, scale, subtract, SUN_DIRECTION } from "./directions";
import { CLOUD_FRAGMENT, CLOUD_VERTEX, EARTH_FRAGMENT, EARTH_VERTEX } from "./earthShaders";
import {
  EARTH_MIDDLE,
  STREET_LEVEL,
  type CreateLayer,
  type Sight,
  type WorldLayer,
  type WorldView,
} from "./layer";

type WorldMap = Topology<{ countries: GeometryCollection<{ name: string }> }>;

/** Metres between the camera and O. Below that the houses hide everything that the map could show. */
const FIRST_LOOK = 1_500;
/** Milliseconds of work until the browser gets a chance to draw. */
const BUDGET = 6;
/** Pixels along one side of the canvas on which the maps are painted, piece by piece. */
const TILE = 1024;
const WORLD_HEIGHT = 2048;
const REGION_SIZE = 2048;
const CLOUD_SIZE = [2048, 1024] as const;
/** The map of the clouds is painted in so many stripes, with time for other pictures in between. */
const CLOUD_STRIPES = 8;
/** Degrees from Berlin to the edges of the finer map. */
const REGION = { longitude: 24, latitude: 13 } as const;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from: number, to: number, value: number) => {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
};

/**
 * The rectangle in `gl_Position.xy` that a ball covers, as left, bottom, right and top. The whole
 * picture if the camera is inside or close to it.
 */
export function getBounds(
  { eye, right, up, forward, rays }: Sight,
  middle: readonly [number, number, number],
  radius: number,
): readonly [number, number, number, number] | null {
  const way = subtract(middle, eye);
  const depth = dot(way, forward);
  if (depth <= -radius) return null;
  if (depth <= radius * 1.001) return [-1, -1, 1, 1];
  const [across, upwards] = [
    Math.hypot(rays[0] ?? 0, rays[1] ?? 0, rays[2] ?? 0),
    Math.hypot(rays[3] ?? 0, rays[4] ?? 0, rays[5] ?? 0),
  ];
  const straight = [rays[6] ?? 0, rays[7] ?? 0, rays[8] ?? 0] as const;
  const measure = (axis: typeof right, half: number) => {
    const beside = dot(way, axis);
    const square = depth * depth - radius * radius;
    const spread = radius * Math.sqrt(Math.max(0, beside * beside + square));
    const shift = dot(straight, axis);
    return [
      ((beside * depth - spread) / square - shift) / half,
      ((beside * depth + spread) / square - shift) / half,
    ] as const;
  };
  const [left, far] = measure(right, across);
  const [low, high] = measure(up, upwards);
  if (left > 1 || far < -1 || low > 1 || high < -1) return null;
  return [Math.max(-1, left), Math.max(-1, low), Math.min(1, far), Math.min(1, high)];
}

/** Continues beyond 180 degrees instead of jumping to the other edge of the map. */
function unroll(ring: readonly Position[]): readonly (readonly [number, number])[] {
  const places: [number, number][] = [];
  for (const [longitude = 0, latitude = 0] of ring) {
    const before = places.at(-1)?.[0] ?? longitude;
    places.push([longitude - Math.round((longitude - before) / 360) * 360, latitude]);
  }
  const [first, last] = [places[0], places.at(-1)];
  // Only Antarctica goes all the way round. It reaches down to the pole.
  if (first && last && Math.abs(last[0] - first[0]) > 180) {
    places.push([last[0], -90], [first[0], -90]);
  }
  return places;
}

/** The outlines of all countries, with the holes in them, for example Lesotho. */
function* listRings({ objects, arcs, transform }: WorldMap): Generator<readonly Position[]> {
  const { scale: step, translate } = transform ?? { scale: [1, 1], translate: [0, 0] };
  const decode = (index: number): Position[] => {
    let [x, y] = [0, 0];
    const line = (arcs[index < 0 ? ~index : index] ?? []).map(([dx = 0, dy = 0]) => {
      x += dx;
      y += dy;
      return [x * step[0] + translate[0], y * step[1] + translate[1]];
    });
    return index < 0 ? line.reverse() : line;
  };
  for (const geometry of objects.countries.geometries) {
    const parts =
      geometry.type === "Polygon"
        ? [geometry.arcs]
        : geometry.type === "MultiPolygon"
          ? geometry.arcs
          : [];
    // Holes are other countries or inland seas. The latter do not exist in this map.
    for (const [outline = []] of parts) yield outline.flatMap(decode);
  }
}

interface Shape {
  readonly path: Path2D;
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}

/** Gives the running film time for a picture whenever a slice of work is done. */
function createPause(signal: AbortSignal): () => Promise<void> {
  let started = performance.now();
  return async () => {
    if (performance.now() - started < BUDGET) return;
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    signal.throwIfAborted();
    started = performance.now();
  };
}

async function collectShapes(map: WorldMap, pause: () => Promise<void>): Promise<Shape[]> {
  const shapes: Shape[] = [];
  for (const ring of listRings(map)) {
    const places = unroll(ring);
    const path = new Path2D();
    let [west, east, south, north] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [longitude, latitude] of places) {
      path.lineTo(longitude, latitude);
      [west, east] = [Math.min(west, longitude), Math.max(east, longitude)];
      [south, north] = [Math.min(south, latitude), Math.max(north, latitude)];
    }
    path.closePath();
    shapes.push({ path, west, east, south, north });
    await pause();
  }
  return shapes;
}

interface Section {
  readonly width: number;
  readonly height: number;
  /** Degrees at the upper left corner, and degrees per pixel. */
  readonly west: number;
  readonly north: number;
  readonly step: readonly [number, number];
  readonly isRound: boolean;
}

/**
 * Paints a part of the world into a texture, white for land. Square by square, because a large
 * picture could not be handed to the graphics card without a stutter.
 */
async function paintMap(
  gl: WebGL2RenderingContext,
  shapes: readonly Shape[],
  { width, height, west, north, step, isRound }: Section,
  pause: () => Promise<void>,
): Promise<WebGLTexture | null> {
  const canvas = document.createElement("canvas");
  canvas.width = TILE;
  canvas.height = TILE;
  const painter = canvas.getContext("2d");
  if (!painter) return null;
  painter.fillStyle = "#ffffff";
  const texture = gl.createTexture();
  const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  try {
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.R8, width, height);
    for (let top = 0; top < height; top += TILE) {
      for (let left = 0; left < width; left += TILE) {
        painter.setTransform(1, 0, 0, 1, 0, 0);
        painter.clearRect(0, 0, TILE, TILE);
        const [from, high] = [west + left * step[0], north - top * step[1]];
        const [to, low] = [from + TILE * step[0], high - TILE * step[1]];
        for (const shape of shapes) {
          if (shape.south > high || shape.north < low) continue;
          for (const turn of [-360, 0, 360]) {
            if (shape.west + turn > to || shape.east + turn < from) continue;
            painter.setTransform(
              1 / step[0],
              0,
              0,
              -1 / step[1],
              (turn - from) / step[0],
              high / step[1],
            );
            painter.fill(shape.path);
          }
        }
        // Somebody else may have used the context while this was waiting.
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, left, top, gl.RED, gl.UNSIGNED_BYTE, canvas);
        await pause();
      }
    }
  } catch (error) {
    gl.deleteTexture(texture);
    throw error;
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, isRound ? gl.REPEAT : gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  return texture;
}

/** Paints the clouds on the graphics card. A processor would need seconds for it. */
async function paintClouds(
  gl: WebGL2RenderingContext,
  { program }: Program,
  signal: AbortSignal,
): Promise<WebGLTexture | null> {
  const [width, height] = CLOUD_SIZE;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, Math.log2(width) + 1, gl.RG8, width, height);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.REPEAT],
    [gl.TEXTURE_WRAP_T, gl.REPEAT],
  ] as const) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  const buffer = gl.createFramebuffer();
  const empty = gl.createVertexArray();
  const stripe = height / CLOUD_STRIPES;
  for (let index = 0; index < CLOUD_STRIPES && !signal.aborted; index += 1) {
    // Between two pictures of a film in the same context, which sets its own size every time.
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, index * stripe, width, stripe);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(program);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
  gl.deleteFramebuffer(buffer);
  gl.deleteVertexArray(empty);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

/** The finer coasts are fetched on demand. Without them, for example offline, the coarse ones do. */
async function loadWorld(): Promise<WorldMap> {
  try {
    return await loadFineWorld();
  } catch (error) {
    console.warn("The fine coasts are missing:", error);
    return WORLD_TOPOLOGY;
  }
}

/** The camera as the Earth sees it, in radii of the Earth. */
export function measureFromEarth(eye: Sight["eye"]) {
  const middle = scale(subtract(eye, EARTH_MIDDLE), 1 / EARTH_RADIUS);
  const near = scale(subtract(eye, [0, STREET_LEVEL, 0]), 1 / EARTH_RADIUS);
  // The same as the square of `middle` less 1, but without losing the height of a low camera.
  const height2 = 2 * near[1] + dot(near, near);
  return { middle, near, height2 };
}

/** How the picture is exposed. Like a photographer who opens the shutter longer on the night side. */
function expose(middle: Sight["eye"], sun: Sight["eye"]) {
  const phase = dot(normalize(middle), sun);
  const night = smooth(0.1, -0.85, phase);
  return { dawn: 2.2 * (1 + 24 * night), moonlight: 0.04 + 0.96 * night };
}

/** Seen from Berlin. From everywhere else on the Earth it is nearly the same. */
const MOON_DIRECTION = normalize(MOON_PLACE);

export const createEarthLayer: CreateLayer = async (gl, signal) => {
  const started = [
    startProgram(gl, EARTH_VERTEX, EARTH_FRAGMENT),
    startProgram(gl, CLOUD_VERTEX, CLOUD_FRAGMENT),
  ] as const;
  const textures: (WebGLTexture | null)[] = [];
  const giveUp = () => {
    for (const { remove } of started) remove();
    for (const texture of textures) gl.deleteTexture(texture);
    return null;
  };
  const degrees = 180 / WORLD_HEIGHT;
  try {
    const world = await loadWorld();
    signal.throwIfAborted();
    const pause = createPause(signal);
    const shapes = await collectShapes(world, pause);
    textures.push(
      await paintMap(
        gl,
        shapes,
        {
          width: WORLD_HEIGHT * 2,
          height: WORLD_HEIGHT,
          west: -180,
          north: 90,
          step: [degrees, degrees],
          isRound: true,
        },
        pause,
      ),
    );
    // Keep ownership of the first texture if loading the regional map fails.
    textures.push(
      await paintMap(
        gl,
        shapes,
        {
          width: REGION_SIZE,
          height: REGION_SIZE,
          west: BERLIN.longitude - REGION.longitude,
          north: BERLIN.latitude + REGION.latitude,
          step: [(REGION.longitude * 2) / REGION_SIZE, (REGION.latitude * 2) / REGION_SIZE],
          isRound: false,
        },
        pause,
      ),
    );
  } catch (error) {
    if (!signal.aborted) console.error("The map of the Earth cannot be drawn:", error);
    return giveUp();
  }
  const programs = await waitForPrograms(started, signal);
  if (!programs) return giveUp();
  const [{ program: earth, find }, painter] = programs;
  textures.push(await paintClouds(gl, painter, signal));
  gl.deleteProgram(painter.program);
  if (signal.aborted) {
    gl.deleteProgram(earth);
    for (const texture of textures) gl.deleteTexture(texture);
    return null;
  }
  const empty = gl.createVertexArray();
  const latitude = toRadians(BERLIN.latitude);
  const longitude = toRadians(BERLIN.longitude);

  const draw = (view: WorldView) => {
    const bounds = getBounds(view, EARTH_MIDDLE, EARTH_RADIUS * 1.03);
    if (!bounds) return;
    const { middle, near, height2 } = measureFromEarth(view.eye);
    gl.useProgram(earth);
    gl.uniform4f(find("bounds"), ...bounds);
    gl.uniformMatrix3fv(find("rays"), false, view.rays);
    gl.uniformMatrix3fv(find("axes"), false, [...view.right, ...view.up, ...view.forward]);
    gl.uniform3f(find("middle"), ...middle);
    gl.uniform3f(find("near"), ...near);
    gl.uniform1f(find("height2"), height2);
    gl.uniform1f(find("focal"), view.focal * view.ratio);
    gl.uniform1f(find("ratio"), view.ratio);
    gl.uniform3f(find("sun"), ...SUN_DIRECTION);
    const { dawn, moonlight } = expose(middle, SUN_DIRECTION);
    gl.uniform1f(find("dawn"), dawn);
    gl.uniform3f(find("moon"), ...MOON_DIRECTION);
    gl.uniform1f(find("moonlight"), moonlight);
    gl.uniform1f(find("steps"), view.quality === 0 ? 5 : 8);
    gl.uniform1f(find("reach"), view.reach / EARTH_RADIUS);
    gl.uniform1f(find("lamps"), smooth(8e3, 4.5e4, view.distance));
    gl.uniform1f(find("shine"), 0.035);
    gl.uniform4f(find("home"), Math.sin(latitude), Math.cos(latitude), longitude, latitude);
    gl.uniform2f(find("extent"), toRadians(REGION.longitude), toRadians(REGION.latitude));
    textures.forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.uniform1i(find("world"), 0);
    gl.uniform1i(find("region"), 1);
    gl.uniform1i(find("clouds"), 2);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };

  const layer: WorldLayer = {
    isNeeded: ({ distance, focal, fold }) =>
      fold > 0.999 && distance > FIRST_LOOK && (EARTH_RADIUS / distance) * focal > 0.4,
    draw,
    dispose: () => {
      gl.deleteProgram(earth);
      gl.deleteVertexArray(empty);
      for (const texture of textures) gl.deleteTexture(texture);
    },
  };
  return layer;
};
