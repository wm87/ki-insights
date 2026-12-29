import { getSea, SHIPS as SHIP_COUNT } from "../../../domain/learning/fleet";
import { PLACES, toDirection } from "../../../domain/learning/places";
import { EARTH_KILOMETRES } from "../../../domain/learning/seaMap";
import type { Vector } from "../../../lib/matrix";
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
import {
  PLACE_SIZE,
  SHIP_SIZE,
  STRENGTH_SIZE,
  STRETCH_SIZE,
  WAY_SIZE,
  type Course,
  type FleetFilm,
} from "./fleetFlat";
import {
  BALL,
  BEACON,
  COURSE,
  LAND,
  ROW,
  SHIPS,
  STREAMS,
  STRETCH_PARTS,
  WAKE_PARTS,
} from "./fleetShaders";

export interface FleetScene extends Scene {
  /** What to show from now on. The scene lets its time pass, the owner fills it with real states. */
  readonly play: (film: FleetFilm) => void;
}

/** For how many pieces of one way there is room. The longest ways have about 150 fields. */
const MOST_PIECES = 1_200;
const PIECE_SIZE = 2 * WAY_SIZE;

const WHITE: Vector = [1, 0.95, 0.88];
const COOL: Vector = [0.42, 0.8, 1];
const WARM: Vector = [1, 0.6, 0.26];
/** Seconds of one breath of the goal. */
const BREATH = 3;

/** Every piece needs its beginning and its end. */
function listPieces({ points }: Course): Float32Array {
  const count = Math.min(MOST_PIECES, Math.max(0, points.length / WAY_SIZE - 1));
  const pieces = new Float32Array(count * PIECE_SIZE);
  for (let piece = 0; piece < count; piece += 1) {
    const at = piece * WAY_SIZE;
    pieces.set(points.subarray(at, at + PIECE_SIZE), piece * PIECE_SIZE);
  }
  return pieces;
}

export const createFleetScene: CreateScene<FleetScene> = async (gl, signal) => {
  const programs = await waitForPrograms(
    [
      startProgram(gl, BALL.vertex, BALL.fragment),
      startProgram(gl, LAND.vertex, LAND.fragment),
      startProgram(gl, STREAMS.vertex, STREAMS.fragment),
      startProgram(gl, SHIPS.vertex, SHIPS.fragment),
      startProgram(gl, COURSE.vertex, COURSE.fragment),
      startProgram(gl, BEACON.vertex, BEACON.fragment),
    ],
    signal,
  );
  if (!programs) return null;
  const [ball, land, streams, ships, course, beacon] = programs;
  const { canal, goal, size } = getSea();
  const rows = Math.ceil(size / ROW);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW, rows);
  for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
    gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
  }
  /** The places of the film, filled up to whole rows. */
  const numbers = new Float32Array(ROW * rows * PLACE_SIZE);
  const empty = gl.createVertexArray();
  const wayFields = [
    ["from", WAY_SIZE, 1],
    ["to", WAY_SIZE, 1],
  ] as const;
  const createWay = () =>
    loadMesh(gl, course, new Float32Array(MOST_PIECES * PIECE_SIZE), wayFields);
  const meshes = {
    land: loadMesh(
      gl,
      land,
      Float32Array.from(
        PLACES.flatMap(({ isCoast, latitude, longitude }) => [
          ...toDirection(longitude, latitude),
          isCoast ? 1 : 0,
        ]),
      ),
      [
        ["place", 3, 1],
        ["isCoast", 1, 1],
      ],
    ),
    streams: loadMesh(
      gl,
      streams,
      new Float32Array(2 * size * STRETCH_SIZE),
      [
        ["fields", 3, 1],
        ["left", 2, 1],
      ],
      { blocks: [[new Float32Array(2 * size * STRENGTH_SIZE), [["strength", 2, 1]]]] },
    ),
    ships: loadMesh(gl, ships, new Float32Array(SHIP_COUNT * SHIP_SIZE), [
      ["fields", 4, 1],
      ["field", 1, 1],
      ["at", 1, 1],
      ["bright", 1, 1],
      ["warmth", 1, 1],
    ]),
    chosen: createWay(),
    led: createWay(),
    canal: createWay(),
  };
  let film: FleetFilm | null = null;
  /** What the card has got, see `FleetFilm.revisions`. */
  let sent = { places: -1, stretches: -1, strengths: -1, chosen: -1, led: -1 };
  const pieces = { chosen: 0, led: 0, canal: 0 };

  const readField = ({ places }: FleetFilm, field: number): Vector => {
    const at = field * PLACE_SIZE;
    return [places[at] ?? 0, places[at + 1] ?? 0, places[at + 2] ?? 0];
  };
  const sendCourse = (name: keyof typeof pieces, way: Course | null | undefined) => {
    const list = way ? listPieces(way) : new Float32Array();
    pieces[name] = list.length / PIECE_SIZE;
    if (list.length > 0) updateMesh(gl, meshes[name], list);
  };
  const plotCanal = (shown: FleetFilm): Course => {
    let kilometres = 0;
    const points = canal.flatMap((field, index) => {
      const [place, before] = [
        readField(shown, field),
        readField(shown, canal[index - 1] ?? field),
      ];
      const way = Math.hypot(place[0] - before[0], place[1] - before[1], place[2] - before[2]);
      kilometres += way * EARTH_KILOMETRES;
      return [...place, kilometres];
    });
    return { points: Float32Array.from(points), kilometres };
  };

  const send = (shown: FleetFilm) => {
    const { revisions } = shown;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (sent.places !== revisions.places) {
      numbers.set(shown.places);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, rows, gl.RGBA, gl.FLOAT, numbers);
    }
    if (sent.stretches !== revisions.stretches) {
      updateMesh(gl, meshes.streams, shown.stretches.subarray(0, shown.count * STRETCH_SIZE));
    }
    if (sent.strengths !== revisions.strengths) {
      updateMesh(gl, meshes.streams, shown.strengths.subarray(0, shown.count * STRENGTH_SIZE), 1);
    }
    if (sent.chosen !== revisions.chosen) sendCourse("chosen", shown.chosen);
    if (sent.led !== revisions.led) sendCourse("led", shown.led?.course);
    updateMesh(gl, meshes.ships, shown.ships);
    sent = { ...revisions };
  };

  const draw = (view: SceneView, shown: FleetFilm) => {
    const { distance, eye, focal, forward, quality, ratio, right, seconds, share, up } = view;
    const matrix = view.getMatrix(1, Math.max(0.02, distance - 1.2), distance + 1.4);
    const start = ({ program, find }: Program) => {
      gl.useProgram(program);
      gl.uniform1i(find("places"), 0);
      gl.uniformMatrix4fv(find("matrix"), false, matrix);
      gl.uniform3f(find("eye"), ...eye);
      gl.uniform3f(find("right"), ...right);
      gl.uniform3f(find("up"), ...up);
      gl.uniform3f(find("forward"), ...forward);
      gl.uniform1f(find("pixel"), 0.5 / focal / ratio);
      gl.uniform1f(find("share"), share);
      gl.uniform1f(find("light"), shown.light);
      gl.uniform1f(find("seconds"), seconds);
    };
    const shine = (place: Vector, radius: number, core: number, tint: Vector, light: number) => {
      const lifted = place.map((value) => value * 1.012) as unknown as Vector;
      gl.uniform3f(beacon.find("place"), ...lifted);
      gl.uniform1f(beacon.find("radius"), radius);
      gl.uniform1f(beacon.find("core"), core);
      gl.uniform3f(beacon.find("tint"), tint[0] * light, tint[1] * light, tint[2] * light);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };
    const drawCourse = (
      mesh: Mesh,
      times: number,
      tint: Vector,
      [radius, end, reach, pulse]: readonly [number, number, number, number],
    ) => {
      if (times === 0) return;
      gl.uniform3f(course.find("tint"), ...tint);
      gl.uniform1f(course.find("radius"), radius);
      gl.uniform2f(course.find("window"), end, reach);
      gl.uniform1f(course.find("pulse"), pulse);
      drawMesh(gl, mesh, gl.TRIANGLES, { corners: 6, times });
    };

    // Everything is light on one ball of glass, and its far side is only dimmer. So no depth.
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    start(ball);
    gl.uniformMatrix3fv(ball.find("rays"), false, view.rays);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.blendFunc(gl.ONE, gl.ONE);

    start(streams);
    const parts = quality > 1 ? STRETCH_PARTS : STRETCH_PARTS / 2;
    const { count: times } = shown;
    gl.uniform1f(streams.find("parts"), parts);
    gl.uniform1f(streams.find("isHalo"), 0);
    drawMesh(gl, meshes.streams, gl.TRIANGLES, { corners: 6 * parts, times });
    if (quality > 0) {
      const few = STRETCH_PARTS / 2;
      gl.uniform1f(streams.find("parts"), few);
      gl.uniform1f(streams.find("isHalo"), 1);
      drawMesh(gl, meshes.streams, gl.TRIANGLES, { corners: 6 * few, times });
    }

    start(land);
    drawMesh(gl, meshes.land, gl.TRIANGLES, { corners: 6 });
    start(ships);
    // Small devices show every second ship. All of them are calculated.
    drawMesh(gl, meshes.ships, gl.TRIANGLES, {
      corners: 6 * (WAKE_PARTS + 1),
      times: quality > 1 ? SHIP_COUNT : SHIP_COUNT / 2,
    });

    const { chosen, gate, led, meeting } = shown;
    if (chosen || led || gate > 0) start(course);
    if (gate > 0) {
      if (pieces.canal === 0) sendCourse("canal", plotCanal(shown));
      const light = gate * 1.5;
      const tint: Vector = [COOL[0] * light, COOL[1] * light, COOL[2] * light];
      drawCourse(meshes.canal, pieces.canal, tint, [0.0042, 1_000 * gate, 1e6, 0]);
    }
    if (chosen) {
      drawCourse(meshes.chosen, pieces.chosen, [2.2, 2.05, 1.85], [0.0052, 1e6, 1e9, 1]);
    }
    if (led) {
      const light = 3.2 * led.light;
      const tint: Vector = [WHITE[0] * light, WHITE[1] * light, WHITE[2] * light];
      const end = led.head * led.course.kilometres;
      drawCourse(meshes.led, pieces.led, tint, [0.006, end, 1_500, 0]);
    }

    start(beacon);
    gl.bindVertexArray(empty);
    const breath = 0.5 + 0.5 * Math.sin((seconds * 2 * Math.PI) / BREATH);
    const home = readField(shown, goal);
    shine(home, 0.045 + 0.006 * breath, 0.24, WHITE, 2.4 + 0.5 * breath);
    if (shown.flash > 0.01) {
      shine(home, 0.1 + 0.22 * (1 - shown.flash), 0.08, WARM, 4 * shown.flash);
    }
    if (led && led.light > 0) {
      const { points } = led.course;
      const at = Math.round(led.head * (points.length / WAY_SIZE - 1)) * WAY_SIZE;
      const place: Vector = [points[at] ?? 0, points[at + 1] ?? 0, points[at + 2] ?? 0];
      shine(place, 0.05, 0.22, WHITE, 4.5 * led.light);
    }
    if (meeting && meeting.light > 0.01) {
      shine(meeting.place, 0.08 + 0.3 * (1 - meeting.light), 0.05, WARM, 3.4 * meeting.light);
    }
    gl.bindVertexArray(null);
  };

  return {
    play: (next) => {
      if (film === next) return;
      film = next;
      sent = { places: -1, stretches: -1, strengths: -1, chosen: -1, led: -1 };
    },
    draw: (view) => {
      if (!film) return;
      if (view.isCalm) film.settle();
      else if (view.step > 0) film.advance(view.step);
      send(film);
      draw(view, film);
    },
    getFinish: () => ({ exposure: 1.2, bloom: 0.32 }),
    // The ships never rest, but nobody has to see them sail.
    isMoving: () => film !== null,
    dispose: () => {
      for (const { remove } of Object.values(meshes)) remove();
      gl.deleteTexture(texture);
      gl.deleteVertexArray(empty);
      for (const { program } of programs) gl.deleteProgram(program);
    },
  };
};
