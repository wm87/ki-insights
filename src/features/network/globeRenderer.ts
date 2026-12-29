import type { Position } from "geojson";
import { LAND_LINES } from "../../domain/hubs";
import { CABLES, type LonLat } from "../../domain/network";
import { loadFineWorld } from "../../domain/fineWorld";
import { WORLD_TOPOLOGY } from "../../domain/worldGeometry";
import { finishPrograms, startProgram, finish, loadMesh, type Program } from "../../lib/webgl";
import { createOutlines, createRibbon, paintLand, type WorldTopology } from "./globeGeometry";
import {
  CABLE_FRAGMENT,
  CABLE_VERTEX,
  LINE_FRAGMENT,
  LINE_VERTEX,
  SPHERE_FRAGMENT,
  SPHERE_VERTEX,
} from "./globeShaders";
import { createCurve, SphereCamera, type Points } from "./sphere";

/** One picture of the globe. */
export interface GlobeScene {
  readonly focus: LonLat;
  readonly zoom: number;
  readonly seconds: number;
  /** How bright each cable shines, then each line on land, from 0 to 1, or a little more. */
  readonly strengths: readonly number[];
}

/** Where the globe is on its canvas, in CSS pixels. */
export interface GlobeBox {
  readonly width: number;
  readonly height: number;
  /** At zoom 1. */
  readonly radius: number;
}

export interface GlobeRenderer {
  readonly resize: () => GlobeBox;
  readonly draw: (scene: GlobeScene) => void;
  /** Coarser pixels for slow devices. Returns whether that was still possible. */
  readonly simplify: () => boolean;
  /** Finer coasts and borders for a closer look. Fetched only once and only on demand. */
  readonly refine: () => void;
  /** Waits until the last picture is really there. Only for measuring. */
  readonly finish: () => void;
  readonly dispose: () => void;
}

const MAX_PIXEL_RATIO = 2;
const COARSE_MAP = 2048;
const FINE_MAP = 4096;
const POINTER_REACH = 13;

export const CABLE_CURVES: readonly (readonly Points[])[] = CABLES.map(({ routes }) =>
  routes.map(createCurve),
);

const LAND_CURVES = LAND_LINES.map(({ route }) => createCurve(route));
/** On land the lines are finer, and their lights follow each other more closely. */
const LAND_STYLE = { breadth: 0.72, rhythm: 0.55 } as const;
const SEA_STYLE = { breadth: 1, rhythm: 1 } as const;

export function getGlobeBox(width: number, height: number): GlobeBox {
  return { width, height, radius: Math.min(width * 0.455, height * 0.435) };
}

/** Lanes and lights get wider on the way in, but slower than the map. */
export const getGirth = (zoom: number, radius: number) =>
  Math.min(1.25, Math.max(0.95, radius / 230)) * zoom ** 0.62;

/** Index of the cable at a point of the picture, or -1. */
export function findCable(
  camera: SphereCamera,
  radius: number,
  x: number,
  y: number,
  isShown: (index: number) => boolean = () => true,
): number {
  let nearest = -1;
  let shortest = POINTER_REACH;
  CABLE_CURVES.forEach((curves, index) => {
    if (!isShown(index)) return;
    for (const curve of curves) {
      for (let offset = 0; offset < curve.length; offset += 3) {
        camera.project(curve, offset);
        if (camera.depth < 0.05) continue;
        const distance = Math.hypot(camera.x * radius - x, camera.y * radius - y);
        if (distance < shortest) {
          shortest = distance;
          nearest = index;
        }
      }
    }
  });
  return nearest;
}

function* listRings({ objects, arcs, transform }: WorldTopology): Generator<readonly Position[]> {
  // Decoded here and not by `topojson-client`, to be able to pause between two countries.
  const { scale, translate } = transform ?? { scale: [1, 1], translate: [0, 0] };
  const decode = (index: number): Position[] => {
    let [x, y] = [0, 0];
    const line = (arcs[index < 0 ? ~index : index] ?? []).map(([dx = 0, dy = 0]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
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
    for (const [outline = []] of parts) yield outline.flatMap(decode);
  }
}

/** Returns `null` where the browser offers no WebGL. The list beside the globe remains. */
export function createGlobeRenderer(canvas: HTMLCanvasElement): GlobeRenderer | null {
  const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "low-power" });
  if (!gl) return null;
  const programs = finishPrograms([
    startProgram(gl, SPHERE_VERTEX, SPHERE_FRAGMENT),
    startProgram(gl, LINE_VERTEX, LINE_FRAGMENT),
    startProgram(gl, CABLE_VERTEX, CABLE_FRAGMENT),
  ]);
  if (!programs) return null;
  const [sphere, line, cable] = programs;

  const camera = new SphereCamera();
  const stopper = new AbortController();
  const isOver = () => stopper.signal.aborted;
  let box = getGlobeBox(0, 0);
  let ratio = 1;
  let ratioLimit = MAX_PIXEL_RATIO;
  let isRefined = false;

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(4));
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.REPEAT],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }

  const empty = gl.createVertexArray();
  const loadOutlines = (world: WorldTopology) => {
    const { coasts, borders } = createOutlines(world);
    return {
      coasts: loadMesh(gl, line, coasts, [["point", 3]]),
      borders: loadMesh(gl, line, borders, [["point", 3]]),
    };
  };
  let outlines = loadOutlines(WORLD_TOPOLOGY);
  const courses = [
    ...CABLE_CURVES.flatMap((curves, index) =>
      curves.map((curve, part) => ({ curve, index, part, style: SEA_STYLE })),
    ),
    ...LAND_CURVES.map((curve, line) => ({
      curve,
      index: CABLES.length + line,
      part: 0,
      style: LAND_STYLE,
    })),
  ];
  const ribbons = courses.map(({ curve, index, part, style }) => {
    const { corners, count, kilometres } = createRibbon(curve);
    const { array, remove } = loadMesh(gl, cable, corners, [
      ["point", 3],
      ["heading", 3],
      ["side", 1],
      ["way", 1],
    ]);
    return { index, seed: index * 1.37 + part * 0.61, style, array, count, kilometres, remove };
  });

  let latest: GlobeScene | null = null;

  const layLand = async (world: WorldTopology, width: number) => {
    const limit = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || width;
    const map = await paintLand(listRings(world), Math.min(width, limit), stopper.signal);
    if (!map || isOver()) return;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, map);
    if (latest) draw(latest);
  };

  const setCamera = (program: Program, zoom: number) => {
    gl.useProgram(program.program);
    gl.uniformMatrix3fv(program.find("turn"), true, camera.axes);
    gl.uniform2f(program.find("size"), canvas.width, canvas.height);
    gl.uniform2f(program.find("center"), canvas.width / 2, canvas.height / 2);
    gl.uniform1f(program.find("radius"), box.radius * zoom * ratio);
    gl.uniform1f(program.find("unit"), ratio);
  };

  const drawLines = (
    { array, count }: { readonly array: WebGLVertexArrayObject; readonly count: number },
    alpha: number,
  ) => {
    if (alpha <= 0.01) return;
    gl.uniform4f(line.find("ink"), 0.5, 0.84, 0.98, alpha);
    gl.bindVertexArray(array);
    gl.drawArrays(gl.LINES, 0, count);
  };

  function draw(scene: GlobeScene) {
    latest = scene;
    if (!gl || box.width === 0) return;
    const { focus, zoom, seconds, strengths } = scene;
    camera.lookAt(focus);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    setCamera(sphere, zoom);
    gl.uniform1f(sphere.find("haze"), box.radius * 0.13 * ratio);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // The brighter one wins. Where many cables run side by side the colours stay pure.
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    const closeness = Math.min(1, Math.log2(zoom) / 2);
    setCamera(line, zoom);
    drawLines(outlines.borders, 0.42 * closeness);
    drawLines(outlines.coasts, 0.34 + 0.4 * closeness);

    setCamera(cable, zoom);
    gl.uniform1f(cable.find("seconds"), seconds);
    const girth = getGirth(zoom, box.radius) * ratio;
    for (const { index, seed, style, array, count, kilometres } of ribbons) {
      const strength = strengths[index] ?? 0;
      const broad =
        girth * style.breadth * (0.8 + 0.2 * strength + 1.4 * Math.max(0, strength - 1));
      gl.uniform1f(cable.find("rhythm"), style.rhythm);
      gl.uniform1f(cable.find("seed"), seed);
      gl.uniform1f(cable.find("distance_"), kilometres);
      gl.uniform1f(cable.find("strength"), strength);
      gl.uniform1f(cable.find("girth"), broad);
      gl.uniform1f(cable.find("breadth"), broad * 8);
      gl.bindVertexArray(array);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, count);
    }
    gl.bindVertexArray(null);
  }

  const sharpen = async () => {
    const world = await loadFineWorld();
    if (isOver()) return;
    await layLand(world, FINE_MAP);
    if (isOver()) return;
    const { coasts, borders } = outlines;
    outlines = loadOutlines(world);
    coasts.remove();
    borders.remove();
    if (latest) draw(latest);
  };

  const resize = () => {
    box = getGlobeBox(canvas.clientWidth, canvas.clientHeight);
    ratio = Math.min(window.devicePixelRatio, ratioLimit);
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    return box;
  };

  void layLand(WORLD_TOPOLOGY, COARSE_MAP);

  return {
    resize,
    draw,
    simplify: () => {
      if (ratio <= 1) return false;
      ratioLimit = Math.max(1, ratio - 0.5);
      resize();
      return true;
    },
    refine: () => {
      if (isRefined) return;
      isRefined = true;
      // Without it, for example offline, the coarse coasts remain.
      sharpen().catch((error: unknown) => {
        console.warn("The fine coasts are missing:", error);
      });
    },
    finish: () => {
      finish(gl);
    },
    dispose: () => {
      stopper.abort();
      for (const { remove } of [...ribbons, outlines.coasts, outlines.borders]) remove();
      gl.deleteTexture(texture);
      gl.deleteVertexArray(empty);
      for (const { program } of [sphere, line, cable]) gl.deleteProgram(program);
    },
  };
}
