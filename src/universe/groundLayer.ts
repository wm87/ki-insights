import { BODY_OUTLINE } from "../features/story/figures";
import { fillOutline, followOutline, type Point } from "../features/story/shapeGeometry";
import { formatDistance } from "../lib/format";
import { combine, lookAlong, move, resize, type Matrix, type Vector } from "../lib/matrix";
import {
  drawMesh,
  loadMesh,
  startProgram,
  waitForPrograms,
  type Mesh,
  type Program,
} from "../lib/webgl";
import { BOXES, GLOW_MAPS, HOME, planCity, STRIDES, type CityPlan } from "./cityPlan";
import {
  BOX_FRAGMENT,
  BOX_VERTEX,
  CLOUD_FRAGMENT,
  CLOUD_VERTEX,
  GROUND_FRAGMENT,
  GROUND_VERTEX,
  HOUSE_FRAGMENT,
  HOUSE_SHADE_VERTEX,
  HOUSE_VERTEX,
  LAND_FRAGMENT,
  LAND_VERTEX,
  LIGHT_FRAGMENT,
  LIGHT_VERTEX,
  MOON_WAY,
  PERSON,
  PERSON_VERTEX,
  ROAD_FRAGMENT,
  ROAD_VERTEX,
  SHADE_EXTENT,
  SHADE_FRAGMENT,
  TREE_FRAGMENT,
  TREE_VERTEX,
} from "./groundShaders";
import {
  isInFront,
  ROOF_LEVEL,
  TABLE,
  TABLE_LEVEL,
  type CreateLayer,
  type WorldView,
} from "./layer";

const SHADE_SIZE = 2048;
/** Milliseconds of planning between two pictures. */
const SLICE = 5;

/** The corners of a house as shares of its width, depth, height and roof, then the side. */
function createHouse(): { readonly all: Float32Array; readonly open: Float32Array } {
  const profile = [
    [0, 0, 0],
    [0, 1, 0],
    [0, 1, 1],
    [1, 1, 0],
    [1, 0, 0],
  ] as const;
  const numbers: number[] = [];
  const add = (share: number, index: number, side: number) => {
    numbers.push(share, ...(profile[index] ?? profile[0]), side);
  };
  for (let side = 0; side < 4; side += 1) {
    for (const [share, step] of [
      [0, 0],
      [0, 1],
      [1, 1],
      [0, 0],
      [1, 1],
      [1, 0],
    ] as const) {
      add(share, side + step, side);
    }
  }
  const open = Float32Array.from(numbers);
  for (let step = 1; step < 4; step += 1) {
    for (const index of [0, step + 1, step]) add(0, index, 4);
    for (const index of [0, step, step + 1]) add(1, index, 5);
  }
  return { all: Float32Array.from(numbers), open };
}

/** A box above the origin without its lower side: places and directions. */
function createBox(): Float32Array {
  const numbers: number[] = [];
  for (const [axis, sign] of [
    [0, -1],
    [0, 1],
    [1, 1],
    [2, -1],
    [2, 1],
  ] as const) {
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    for (const [a, b] of corners) {
      const place: [number, number, number] = [0, 0.5, 0];
      place[axis] += sign * 0.5;
      // The other way round on the other side, so that every side is seen from outside.
      place[((axis + 1) % 3) as 0 | 1 | 2] += (sign > 0 ? a : b) * 0.5;
      place[((axis + 2) % 3) as 0 | 1 | 2] += (sign > 0 ? b : a) * 0.5;
      const normal: [number, number, number] = [0, 0, 0];
      normal[axis] = sign;
      numbers.push(...place, ...normal);
    }
  }
  return Float32Array.from(numbers);
}

/** Turns something along the house and away from its street into the directions of the space. */
const placeOnRoof = ({ homeWay: { x: tx, z: tz } }: CityPlan, [x, y, z]: Vector): Vector => [
  x * tx - z * tz,
  ROOF_LEVEL + y,
  x * tz + z * tx,
];
/** The lamp over the door. */
const ROOF_LAMP: Vector = [-6.36, 2.18, 3.4];

/** What stands on the roof: the legs of the table, a low wall around, the way down and a chimney. */
function createRoof(plan: CityPlan): Float32Array {
  const numbers: number[] = [];
  const add = (place: Vector, size: Vector, kind: number) => {
    numbers.push(...placeOnRoof(plan, place), plan.homeWay.x, plan.homeWay.z, ...size);
    numbers.push(0, 1, 0, 0, kind);
  };
  const under = TABLE_LEVEL - TABLE.thickness - ROOF_LEVEL;
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const away = TABLE.radius * 0.62;
    add([x * away, 0, z * away], [0.032, under, 0.032], BOXES.steel);
    add([x * away, 0, z * away], [0.06, 0.012, 0.06], BOXES.steel);
  }
  for (const side of [-1, 1] as const) {
    const away = TABLE.radius * 0.62;
    add([0, under - 0.045, side * away], [away * 2, 0.04, 0.02], BOXES.steel);
    add([side * away, under - 0.045, 0], [0.02, 0.04, away * 2], BOXES.steel);
  }
  const [width, depth] = [HOME.width, HOME.depth];
  for (const side of [-1, 1] as const) {
    add([0, 0, side * (depth / 2 - 0.15)], [width, 0.62, 0.3], BOXES.wall);
    add([0, 0.62, side * (depth / 2 - 0.15)], [width, 0.05, 0.4], BOXES.steel);
    add([side * (width / 2 - 0.15), 0, 0], [0.3, 0.62, depth - 0.6], BOXES.wall);
    add([side * (width / 2 - 0.15), 0.62, 0], [0.4, 0.05, depth - 0.6], BOXES.steel);
  }
  add([-8.2, 0, 3.4], [3.4, 2.45, 2.7], BOXES.wall);
  add([-8.2, 2.45, 3.4], [3.7, 0.12, 3], BOXES.steel);
  add([-6.44, 0, 3.4], [0.06, 2.02, 0.95], BOXES.steel);
  add([-6.4, 2.12, 3.4], [0.14, 0.12, 0.3], BOXES.lamp);
  add([8.6, 0, 2.6], [0.75, 1.9, 1.9], BOXES.chimney);
  add([5.4, 0, -4.6], [0.16, 0.8, 0.16], BOXES.steel);
  return Float32Array.from(numbers);
}

/** How deep a body is, half of it, where it is so many units high above the ground. */
function getDepth(high: number, half: number): number {
  if (high > 0.87) return Math.min(half * 1.25, 0.056);
  return Math.min(half * 1.1, 0.062);
}

/**
 * The person of `createBody`, whom the 2D film shows as well. Whether something lies inside is only
 * asked for every fourth corner of the outline, or a running film would stumble here.
 */
const createLights = (): readonly Point[] => [
  ...followOutline(BODY_OUTLINE, 210),
  ...fillOutline(
    BODY_OUTLINE.filter((_, index) => index % 4 === 0),
    230,
  ),
];

/**
 * The person made of lights from the 2D film, given a body: every light goes to the front and to the
 * back of its limb. Then the person bends over the table, hands on its edge, eyes on the middle.
 */
function createPerson(): Float32Array {
  const numbers: number[] = [];
  /** The limb around a point: middle and half the width. */
  const findLimb = ([x, y]: Point): readonly [middle: number, half: number] => {
    const crossings = BODY_OUTLINE.flatMap(([ax, ay], index) => {
      const [bx, by] = BODY_OUTLINE[(index + 1) % BODY_OUTLINE.length] ?? [ax, ay];
      return ay > y === by > y ? [] : [ax + ((y - ay) / (by - ay)) * (bx - ax)];
    });
    crossings.sort((a, b) => a - b);
    let best: readonly [number, number] = [x, 0.004];
    let nearest = Infinity;
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const [from, to] = [crossings[index] ?? 0, crossings[index + 1] ?? 0];
      const miss = Math.max(from - x, x - to, 0);
      if (miss < nearest) [best, nearest] = [[(from + to) / 2, (to - from) / 2], miss];
    }
    return best;
  };
  /** Turns forwards around an axis that runs from left to right. */
  const bow = (
    [y, z]: readonly [number, number],
    [py, pz]: readonly [number, number],
    by: number,
  ) => {
    const [s, c] = [Math.sin(by), Math.cos(by)];
    return [py + (y - py) * c - (z - pz) * s, pz + (y - py) * s + (z - pz) * c] as const;
  };
  const smooth = (value: number, from: number, to: number) => {
    const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return share * share * (3 - 2 * share);
  };
  const add = (x: number, high: number, z: number, limb: number, normal: Vector, seed: number) => {
    let [y, front]: readonly [number, number] = [high, z];
    let [ny, nz]: readonly [number, number] = [normal[1], normal[2]];
    const turn = (pivot: readonly [number, number], by: number) => {
      [y, front] = bow([y, front], pivot, by);
      [ny, nz] = bow([ny, nz], [0, 0], by);
    };
    const isArm = high < 0.738 ? Math.abs(limb) > 0.12 : Math.abs(x) > 0.1 && high < 0.8;
    // Arms hang from the shoulders and reach for the edge of the table.
    if (isArm) turn([0.8, 0], -0.62 * smooth(high, 0.8, 0.7));
    turn([0.86, 0.004], 0.5 * smooth(high, 0.85, 0.9));
    turn([0.5, 0], 0.42 * (isArm ? 1 : smooth(high, 0.47, 0.62)));
    const size = PERSON.height;
    // Towards the middle of the table.
    const length = Math.hypot(PERSON.x, PERSON.z);
    const [fx, fz] = [-PERSON.x / length, -PERSON.z / length];
    numbers.push(
      PERSON.x + (x * -fz + front * fx) * size,
      ROOF_LEVEL + y * size,
      PERSON.z + (x * fx + front * fz) * size,
      normal[0] * -fz + nz * fx,
      ny,
      normal[0] * fx + nz * fz,
      seed,
    );
  };
  createLights().forEach((point, index) => {
    const [x, y] = point;
    const high = 0.5 - y;
    const [middle, half] = findLimb(point);
    const depth = getDepth(high, half);
    const across = Math.min(0.96, Math.max(-0.96, (x - middle) / Math.max(half, 0.004)));
    const away = Math.sqrt(1 - across * across);
    const seed = (index * 0.618_034) % 1;
    // The feet point forwards.
    const foot = high < 0.045 ? 0.045 : 0;
    for (const sign of [-1, 1] as const) {
      const front = sign * away * depth + (sign > 0 ? foot : 0);
      add(x, high, front, middle, [across, 0, sign * away], seed);
    }
    // And the outline once more as it is seen from the side.
    if (Math.abs(x - middle) < half - 0.002) return;
    for (const sign of [-1, 1] as const) {
      const front = sign * depth + (sign > 0 ? foot : 0);
      add(middle, high, front, middle, [0, 0, sign], -((seed + 0.37) % 1) - 0.01);
    }
  });
  return Float32Array.from(numbers);
}

/** Goes on as soon as whatever is waiting has had its turn. A timer would wait much longer. */
const takeBreath = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/** Lets other things happen in between. `null` if nobody waits any more. */
async function finishPlan(
  signal: AbortSignal,
): Promise<{ readonly plan: CityPlan; readonly body: Float32Array } | null> {
  await takeBreath();
  const body = createPerson();
  await takeBreath();
  const steps = planCity();
  let start = performance.now();
  while (!signal.aborted) {
    const step = steps.next();
    if (step.done) return { plan: step.value, body };
    if (performance.now() - start < SLICE) continue;
    await takeBreath();
    start = performance.now();
  }
  return null;
}

/** From places in metres to the picture that the Moon would take, from -1 to 1. */
function getShadeMatrix(): Matrix {
  const [x, y, z] = MOON_WAY;
  const flat = Math.hypot(x, z);
  const right: Vector = [z / flat, 0, -x / flat];
  const up: Vector = [(-x * y) / flat, flat, (-z * y) / flat];
  return combine(
    resize(1 / SHADE_EXTENT, 1 / SHADE_EXTENT, -1 / (SHADE_EXTENT * 1.4)),
    lookAlong(right, up, [-x, -y, -z]),
  );
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** How far a distance has come from one to another, counted in powers of ten. */
const getShare = (distance: number, from: number, to: number) => {
  const share = clamp(Math.log(distance / from) / Math.log(to / from), 0, 1);
  return share * share * (3 - 2 * share);
};

/** Metres below the first cloud. From there on they lie between the eye and the city. */
const CLOUDS_BEGIN = 2_500;
/** Whether one of the corners of the picture shows something above the horizon. */
const seesSky = ({ rays }: WorldView) => {
  const [across = 0, upwards = 0, ahead = 0] = [rays[1], rays[4], rays[7]];
  return ahead + Math.abs(across) + Math.abs(upwards) > 0;
};

/** From here to there the invented city gives way to the real map. */
const LEAVING = [22_000, 60_000] as const;
/** From here to there streets become lines and houses disappear. */
const THINNING = [5_200, 9_500] as const;
/** Where nothing shines the eye opens wide. 1 is a city in full light. */
const getMoonlight = ({ distance, reach }: WorldView) =>
  1 + 1.3 * (1 - getShare(Math.max(reach, 1e-3) / distance, 0.12, 1.5));
/** From here on the person is smaller than a pixel. */
const PERSON_END = 2_500;
/** The heart of the person, for the question whether the table is in front or behind. */
const PERSON_PLACE: Vector = [PERSON.x, ROOF_LEVEL + PERSON.height * 0.7, PERSON.z];
/** Share of the far lights by quality. */
const LIGHT_SHARES = [0.5, 0.65, 0.85, 1] as const;

/** Very close to Milli the plate of the table fills the whole picture, and nothing else is seen. */
function seesOnlyTable({ eye, rays }: WorldView): boolean {
  if (eye[1] < TABLE_LEVEL) return false;
  return [-1, 1].every((x) =>
    [-1, 1].every((y) => {
      const [wayX = 0, wayY = 0, wayZ = 0] = [0, 1, 2].map(
        (axis) => (rays[axis] ?? 0) * x + (rays[3 + axis] ?? 0) * y + (rays[6 + axis] ?? 0),
      );
      const time = (TABLE_LEVEL - eye[1]) / wayY;
      return (
        time > 0 && Math.hypot(eye[0] + wayX * time, eye[2] + wayZ * time) < TABLE.radius * 0.98
      );
    }),
  );
}

/**
 * Everything on the ground below the table: legs, roof, the person, the city and the land. Its unit
 * is the metre.
 */
export const createGroundLayer: CreateLayer = async (gl, signal) => {
  const waiting = waitForPrograms(
    [
      startProgram(gl, LAND_VERTEX, LAND_FRAGMENT),
      startProgram(gl, GROUND_VERTEX, GROUND_FRAGMENT),
      startProgram(gl, HOUSE_VERTEX, HOUSE_FRAGMENT),
      startProgram(gl, HOUSE_SHADE_VERTEX, SHADE_FRAGMENT),
      startProgram(gl, BOX_VERTEX, BOX_FRAGMENT),
      startProgram(gl, TREE_VERTEX, TREE_FRAGMENT),
      startProgram(gl, LIGHT_VERTEX, LIGHT_FRAGMENT),
      startProgram(gl, PERSON_VERTEX, LIGHT_FRAGMENT),
      startProgram(gl, ROAD_VERTEX, ROAD_FRAGMENT),
      startProgram(gl, CLOUD_VERTEX, CLOUD_FRAGMENT),
    ],
    signal,
  );
  const finished = await finishPlan(signal);
  const programs = await waiting;
  if (!programs || !finished) {
    for (const { program } of programs ?? []) gl.deleteProgram(program);
    return null;
  }
  const { plan, body } = finished;
  const [land, ground, house, houseShade, box, tree, light, person, road, cloud] = programs;

  const shape = createHouse();
  const houseFields = [
    ["place", 4, 1],
    ["size", 4, 1],
    ["street", 4, 1],
    ["more", 3, 1],
  ] as const;
  const cornerFields = [
    ["corner", 4],
    ["face", 1],
  ] as const;
  const loadHouses = (program: Program, corners: Float32Array, houses: Float32Array) =>
    loadMesh(gl, program, corners, cornerFields, { blocks: [[houses, houseFields]] });
  const boxes = new Float32Array([...createRoof(plan), ...plan.boxes]);
  const meshes = {
    ground: loadMesh(gl, ground, plan.ground, [
      ["place", 2],
      ["street", 4],
      ["surface", 1],
      ["along", 2],
    ]),
    houses: loadHouses(house, shape.all, plan.houses),
    rows: loadHouses(house, shape.open, plan.rows),
    houseShades: loadHouses(houseShade, shape.all, plan.houses),
    boxes: loadMesh(
      gl,
      box,
      createBox(),
      [
        ["point", 3],
        ["side", 3],
      ],
      {
        blocks: [
          [
            boxes,
            [
              ["place", 3, 1],
              ["along", 2, 1],
              ["size", 3, 1],
              ["street", 4, 1],
              ["kind", 1, 1],
            ],
          ],
        ],
      },
    ),
    trees: loadMesh(
      gl,
      tree,
      Float32Array.of(-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1),
      [["corner", 2]],
      {
        blocks: [
          [
            plan.trees,
            [
              ["place", 4, 1],
              ["street", 3, 1],
              ["more", 2, 1],
            ],
          ],
        ],
      },
    ),
    lights: loadMesh(
      gl,
      light,
      plan.lights,
      [
        ["place", 3],
        ["way", 2],
        ["more", 3],
      ],
      { blocks: [[plan.lightColors, [["paint", 4]]]] },
    ),
    person: loadMesh(gl, person, body, [
      ["place", 3],
      ["normal", 3],
      ["strength", 1],
    ]),
    roads: loadMesh(gl, road, plan.roads, [
      ["road", 4],
      ["way", 2],
    ]),
  } satisfies Record<string, Mesh>;
  const roofLamp = placeOnRoof(plan, ROOF_LAMP);
  const lightCount = plan.lights.length / STRIDES.light;
  const empty = gl.createVertexArray();

  const createTexture = (filter: number) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    return texture;
  };
  const loadGlow = (bytes: Uint8Array) => {
    const texture = createTexture(gl.LINEAR);
    const { dots } = GLOW_MAPS;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, dots, dots, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return texture;
  };
  const nearGlow = loadGlow(plan.nearGlow);
  const farGlow = loadGlow(plan.farGlow);
  const shade = createTexture(gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, SHADE_SIZE, SHADE_SIZE);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const shadeBuffer = gl.createFramebuffer();
  const shadeMatrix = getShadeMatrix();
  const shadeLookup = combine(move(0.5, 0.5, 0.5), resize(0.5), shadeMatrix);
  let hasShade = false;

  const getFade = ({ distance }: WorldView) => 1 - getShare(distance, ...LEAVING);

  /** What nearly every program here wants to know. */
  const start = (program: Program, view: WorldView, fade: number) => {
    gl.useProgram(program.program);
    gl.uniform3f(program.find("eye"), ...view.eye);
    gl.uniform1f(program.find("reach"), view.reach);
    gl.uniform1f(program.find("fade"), fade);
    gl.uniform1f(program.find("moonlight"), getMoonlight(view));
    gl.uniform1f(program.find("citylight"), 1.1 + 0.8 * getShare(view.distance, 200, 4_000));
    gl.uniform3f(program.find("roofLamp"), ...roofLamp);
    gl.uniform1i(program.find("nearGlow"), 0);
    gl.uniform1i(program.find("farGlow"), 1);
    gl.uniform1i(program.find("shade"), 2);
    gl.uniform1f(program.find("hasShade"), hasShade ? 1 : 0);
    gl.uniformMatrix4fv(program.find("shadeMatrix"), false, shadeLookup);
    const near = Math.max(0.1, view.distance * 0.004);
    gl.uniformMatrix4fv(program.find("matrix"), false, view.getMatrix(1, near, near * 60_000));
    gl.uniform1f(program.find("focal"), view.focal * view.ratio);
  };

  const drawPerson = (view: WorldView) => {
    if (view.distance > PERSON_END) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    start(person, view, 1);
    gl.uniform1f(person.find("smallest"), 0.9 * view.ratio);
    drawMesh(gl, meshes.person, gl.POINTS);
  };

  return {
    isNeeded: (view) => view.fold > 0.999 && getFade(view) > 0 && !seesOnlyTable(view),
    prepare: () => {
      // The Moon and the houses never move, so one picture is enough for ever.
      if (hasShade) return;
      hasShade = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadeBuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade, 0);
      gl.viewport(0, 0, SHADE_SIZE, SHADE_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 2);
      gl.useProgram(houseShade.program);
      gl.uniformMatrix4fv(houseShade.find("matrix"), false, shadeMatrix);
      drawMesh(gl, meshes.houseShades);
    },
    draw: (view) => {
      const fade = getFade(view);
      const lines = getShare(view.distance, ...THINNING);
      const solid = fade * (1 - lines);
      const gain = Math.max(1, view.distance / 260) ** 1.07;
      const share = LIGHT_SHARES[view.quality];
      const drawClouds = () => {
        if (view.quality === 0) return;
        gl.disable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        start(cloud, view, fade);
        gl.uniformMatrix3fv(cloud.find("rays"), false, view.rays);
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const isAboveClouds = view.eye[1] > CLOUDS_BEGIN;
      for (const [unit, texture] of [nearGlow, farGlow, shade].entries()) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      }

      gl.enable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      start(land, view, fade);
      gl.uniformMatrix3fv(land.find("rays"), false, view.rays);
      gl.uniform1f(land.find("streets"), lines);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!isAboveClouds && seesSky(view)) drawClouds();
      // The river stays when the streets have become lines.
      start(ground, view, solid);
      gl.uniform1f(ground.find("river"), fade);
      drawMesh(gl, meshes.ground, gl.TRIANGLES, solid > 0 ? {} : { corners: plan.riverCorners });
      if (view.distance > 60) {
        start(road, view, fade);
        gl.uniform1f(road.find("streets"), lines);
        gl.uniform1f(road.find("gain"), Math.min(2.2, gain ** 0.25));
        drawMesh(gl, meshes.roads, gl.LINES);
      }

      gl.enable(gl.DEPTH_TEST);
      if (solid > 0) {
        gl.enable(gl.CULL_FACE);
        start(house, view, solid);
        drawMesh(gl, meshes.houses);
        drawMesh(gl, meshes.rows);
        start(box, view, solid);
        drawMesh(gl, meshes.boxes);
        gl.disable(gl.CULL_FACE);
        start(tree, view, solid);
        gl.uniform3f(tree.find("right"), ...view.right);
        gl.uniform3f(tree.find("up"), ...view.up);
        gl.disable(gl.BLEND);
        gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        drawMesh(gl, meshes.trees);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.enable(gl.BLEND);
      }

      gl.depthMask(false);
      gl.blendFunc(gl.ONE, gl.ONE);
      start(light, view, fade);
      gl.uniform1f(light.find("seconds"), view.seconds);
      gl.uniform1f(light.find("smallest"), 1.1 * view.ratio);
      gl.uniform1f(light.find("gain"), gain / Math.sqrt(share));
      const corners = Math.round(plan.nearLights + (lightCount - plan.nearLights) * share);
      // Houses hide the lamps behind them, even while they are fading. So more and more of the light
      // passes them, or all these lamps would appear in the moment when the last trace of a house goes.
      for (const [part, isHidden] of [
        [1 - lines, true],
        [lines, false],
      ] as const) {
        if (part <= 0) continue;
        if (!isHidden) gl.disable(gl.DEPTH_TEST);
        gl.uniform1f(light.find("part"), part);
        drawMesh(gl, meshes.lights, gl.POINTS, { corners });
      }
      if (!isInFront(view, PERSON_PLACE)) drawPerson(view);
      if (isAboveClouds) drawClouds();
    },
    // The plate of the table belongs to a layer that is painted after this one.
    drawFront: (view) => {
      if (isInFront(view, PERSON_PLACE)) drawPerson(view);
    },
    addLabels: ({ distance }, add) => {
      const opacity = getShare(distance, 1.8, 2.6) * (1 - getShare(distance, 14, 24));
      if (opacity <= 0) return;
      add({
        text: "Ein Mensch",
        detail: formatDistance(PERSON.height),
        place: [PERSON.x, ROOF_LEVEL + PERSON.height * 0.9, PERSON.z],
        gap: 12,
        opacity,
        priority: 2,
      });
    },
    dispose: () => {
      for (const mesh of Object.values(meshes)) mesh.remove();
      for (const { program } of programs) gl.deleteProgram(program);
      for (const texture of [nearGlow, farGlow, shade]) gl.deleteTexture(texture);
      gl.deleteFramebuffer(shadeBuffer);
      gl.deleteVertexArray(empty);
    },
  };
};
