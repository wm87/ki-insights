import type { Place } from "../../../domain/learning/places";
import {
  drawMesh,
  loadMesh,
  startProgram,
  updateMesh,
  waitForPrograms,
  type Mesh,
  type Program,
} from "../../../lib/webgl";
import type { CreateScene, Scene, SceneView } from "../../../stage/scene";
import { PATH_LENGTH, PLACE_SIZE, THREAD_SIZE, TRAIL_LENGTH, type EarthFilm } from "./earthFlat";
import { AIR, LIGHTS, ROW, THREADS, TRAILS } from "./earthShaders";

export interface EarthScene extends Scene {
  /** What to show from now on. The scene lets its time pass, the owner fills it with real states. */
  readonly play: (film: EarthFilm, places: readonly Place[]) => void;
  /** The light that somebody means, or -1. It shines brighter than its neighbours. */
  readonly mark: (place: number) => void;
}

/** Everything on the graphics card that depends on the set of places. */
interface World {
  readonly film: EarthFilm;
  readonly count: number;
  readonly texture: WebGLTexture;
  readonly rows: number;
  /** The places of the film, filled up to whole rows. */
  readonly numbers: Float32Array;
  /** What the card has got, see `EarthFilm.revision`. */
  revision: number;
  readonly lights: Mesh;
  readonly remove: () => void;
}

/** Up to this width the cloud counts as a single spark, in radii of the Earth. */
const SPARK = 0.2;
/** For how many threads there is room. The largest set is the one of the opening. */
const MOST_THREADS = 700;

export const createEarthScene: CreateScene<EarthScene> = async (gl, signal) => {
  const programs = await waitForPrograms(
    [
      startProgram(gl, LIGHTS.vertex, LIGHTS.fragment),
      startProgram(gl, TRAILS.vertex, TRAILS.fragment),
      startProgram(gl, THREADS.vertex, THREADS.fragment),
      startProgram(gl, AIR.vertex, AIR.fragment),
    ],
    signal,
  );
  if (!programs) return null;
  const [lights, trails, threads, air] = programs;
  const empty = gl.createVertexArray();
  const threadMesh = loadMesh(gl, threads, new Float32Array(MOST_THREADS * THREAD_SIZE), [
    ["thread", THREAD_SIZE, 1],
  ]);
  let world: World | null = null;
  let marked = -1;

  const load = (film: EarthFilm, places: readonly Place[]): World => {
    const kinds = [
      ...places.map(({ isCoast, name }) => (name ? 2 : isCoast ? 1 : 0)),
      ...Array.from({ length: PATH_LENGTH }, () => 3),
    ];
    const rows = Math.ceil(film.places.length / PLACE_SIZE / ROW);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW, rows);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
    }
    const mesh = loadMesh(gl, lights, Float32Array.from(kinds), [["kind", 1, 1]]);
    return {
      film,
      count: places.length,
      texture,
      rows,
      numbers: new Float32Array(ROW * rows * PLACE_SIZE),
      revision: -1,
      lights: mesh,
      remove: () => {
        gl.deleteTexture(texture);
        mesh.remove();
      },
    };
  };

  const upload = (shown: World) => {
    const { film, numbers, rows, texture } = shown;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (shown.revision === film.revision) return;
    shown.revision = film.revision;
    numbers.set(film.places);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, rows, gl.RGBA, gl.FLOAT, numbers);
    if (film.threads.length > 0) updateMesh(gl, threadMesh, film.threads);
  };

  const draw = (view: SceneView, { film, count, lights: mesh }: World) => {
    const { distance, eye, focal, forward, ratio, right, share, up } = view;
    const matrix = view.getMatrix(1, Math.max(0.02, distance - 3), distance + 4);
    const [x = 0, y = 0, z = 0] = film.places;
    const length = Math.hypot(x, y, z) || 1;
    const start = ({ program, find }: Program) => {
      gl.useProgram(program);
      gl.uniform1i(find("places"), 0);
      gl.uniform1i(find("count"), count);
      gl.uniformMatrix4fv(find("matrix"), false, matrix);
      gl.uniform3f(find("eye"), ...eye);
      gl.uniform3f(find("right"), ...right);
      gl.uniform3f(find("up"), ...up);
      gl.uniform3f(find("forward"), ...forward);
      gl.uniform1f(find("pixel"), 0.5 / focal / ratio);
      gl.uniform1f(find("body"), film.body);
      gl.uniform1f(find("share"), share);
    };

    // Everything here is light. It adds up, covers nothing, and so needs no depth.
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    start(air);
    gl.uniformMatrix3fv(air.find("rays"), false, view.rays);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.blendFunc(gl.ONE, gl.ONE);
    const times = film.threads.length / THREAD_SIZE;
    if (times > 0) {
      start(threads);
      drawMesh(gl, threadMesh, gl.TRIANGLES, { corners: 6, times });
    }
    if (film.isMoving && !view.isCalm) {
      start(trails);
      gl.uniform1f(trails.find("strength"), film.isReturn ? 0.03 : 0.16);
      gl.bindVertexArray(empty);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6 * TRAIL_LENGTH, count);
    }
    start(lights);
    gl.uniform1f(lights.find("spread"), film.spread);
    gl.uniform1f(lights.find("dawn"), film.dawn);
    gl.uniform1f(lights.find("shutter"), view.isCalm ? 0 : 0.25);
    gl.uniform1i(lights.find("marked"), marked);
    // The last wave begins in Berlin and ends on the other side of the ball.
    gl.uniform4f(lights.find("wave"), x / length, y / length, z / length, film.wave * 4 - 0.4);
    drawMesh(gl, mesh, gl.TRIANGLES, { corners: 6 });
  };

  return {
    play: (film, places) => {
      if (world?.film === film) return;
      world?.remove();
      world = load(film, places);
    },
    mark: (place) => {
      marked = place;
    },
    draw: (view) => {
      if (!world || world.film.isEmpty) return;
      if (view.isCalm) world.film.settle();
      else if (view.step > 0) world.film.advance(view.step);
      upload(world);
      draw(view, world);
    },
    // As long as all lights are one spark, it dazzles.
    getFinish: () => ({
      exposure: 1.25,
      bloom: 0.24 + 0.5 * Math.max(0, 1 - (world?.film.spread ?? 1) / SPARK),
    }),
    isMoving: () => world?.film.isMoving ?? false,
    dispose: () => {
      world?.remove();
      threadMesh.remove();
      gl.deleteVertexArray(empty);
      for (const { program } of programs) gl.deleteProgram(program);
    },
  };
};
