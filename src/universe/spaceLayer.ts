import {
  EARTH_RADIUS,
  MOON_DISTANCE,
  MOON_RADIUS,
  SUN_RADIUS,
  VOYAGER_DISTANCE,
} from "../domain/landmarks";
import { ASTRONOMICAL_UNIT } from "../domain/scale";
import { createPebble, createVase, join, shift, type Solid } from "../features/robot/robotGeometry";
import { formatDistance } from "../lib/format";
import type { Vector } from "../lib/matrix";
import { drawMesh, loadMesh, startProgram, waitForPrograms, type Mesh } from "../lib/webgl";
import {
  add,
  cross,
  dot,
  MOON_PLACE,
  normalize,
  PLACED_PLANETS,
  PLACED_STARS,
  PLANE,
  scale,
  subtract,
  SUN_DIRECTION,
  SUN_PLACE,
  VOYAGER_PLACE,
} from "./directions";
import { getBounds, measureFromEarth } from "./earthLayer";
import {
  EARTH_MIDDLE,
  isInFront,
  type CreateLayer,
  type Sight,
  type WorldLabel,
  type WorldLayer,
  type WorldView,
} from "./layer";
import {
  BODY_VERTEX,
  DUST_ROUND,
  GAS_FRAGMENT,
  LIGHT_FRAGMENT,
  LIGHT_VERTEX,
  ORBIT_FRAGMENT,
  ORBIT_VERTEX,
  PROBE_FRAGMENT,
  PROBE_VERTEX,
  ROCK_FRAGMENT,
  SPECK_FRAGMENT,
  SPECK_VERTEX,
} from "./spaceShaders";

const STAR_COUNT = 2_500;
const DUST_COUNT = 1_400;
const ORBIT_PARTS = 480;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** From 0 at `from` to 1 at `to`, counted in powers of ten, because the camera moves that way. */
const fade = (from: number, to: number, value: number) => {
  const share = clamp(Math.log(value / from) / Math.log(to / from));
  return share * share * (3 - 2 * share);
};

/** The colour of a page as light, which is what the film expects. */
function toLight(hex: string): Vector {
  const value = Number.parseInt(hex.slice(1), 16);
  const convert = (channel: number) => {
    const share = (channel & 0xff) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return [convert(value >> 16), convert(value >> 8), convert(value)];
}

/** The same sequence of chances in every browser and at every visit. */
function createDice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

function toHeading(dice: () => number): Vector {
  const height = dice() * 2 - 1;
  const angle = dice() * 2 * Math.PI;
  const around = Math.sqrt(1 - height * height);
  return [Math.cos(angle) * around, height, Math.sin(angle) * around];
}

/** Weak stars, more of them along a broad band, as every clear night shows it. */
function scatterStars(): Float32Array {
  const dice = createDice(1957);
  const band = normalize([0.55, 0.62, -0.56]);
  const numbers: number[] = [];
  while (numbers.length < STAR_COUNT * 6) {
    const heading = toHeading(dice);
    const away = dot(heading, band);
    if (dice() > 0.3 + 0.7 * Math.exp(-away * away * 14)) continue;
    // Many weak ones and few bright ones, as in the real sky.
    const power = Math.min(1, 0.035 * (1 - dice()) ** -0.75);
    numbers.push(...heading, power, dice(), 0);
  }
  return Float32Array.from(numbers);
}

function scatterDust(): Float32Array {
  const dice = createDice(1998);
  const numbers: number[] = [];
  for (let index = 0; index < DUST_COUNT; index += 1) {
    numbers.push(...toHeading(dice), 0.35 + 0.65 * dice(), 0.4 + 0.6 * dice(), dice());
  }
  return Float32Array.from(numbers);
}

/** How large a ball is drawn, from its distance to the camera. In truth nobody would see it. */
type Growth = (gap: number) => number;

/**
 * Large while the camera passes it, and then smaller faster than by the distance alone. Otherwise a
 * planet would still look as large as an orbit when the whole system is in the picture.
 */
const enlarge =
  (size: number, real = 0): Growth =>
  (gap) =>
    real + (size - real) / (1 + (gap / (size * 34)) ** 2);

interface Ball {
  readonly name: string;
  readonly detail: string;
  readonly place: Vector;
  readonly getRadius: Growth;
  readonly tint: Vector;
  /** The axis around which it turns, of length 1. */
  readonly axis: Vector;
  /** How much shorter the axis is than the equator is wide. */
  readonly flatness: number;
  readonly hasRing: boolean;
  /** The size of the whole thing compared with the ball. */
  readonly extent: number;
  readonly isRock: boolean;
  readonly belt: Vector;
  readonly zone: Vector;
  /** How strong its belts are, how stormy it is, and whether it has the great spot. */
  readonly weather: Vector;
  /** Metres between the camera and O from which on it is drawn. */
  readonly from: number;
  /** Metres to what it moves around: the Earth or the Sun. */
  readonly orbit: number;
}

const lean = (angle: number, toward: number): Vector => {
  const { normal, ahead, aside } = PLANE;
  const side = add(scale(ahead, Math.cos(toward)), scale(aside, Math.sin(toward)));
  return add(scale(normal, Math.cos(angle)), scale(side, Math.sin(angle)));
};

const WHITE: Vector = [1, 1, 1];

const PLAIN = {
  axis: PLANE.normal,
  tint: WHITE,
  flatness: 0,
  hasRing: false,
  extent: 1,
  isRock: false,
  belt: WHITE,
  zone: WHITE,
  weather: [0.25, 0.1, 0],
  from: 2e10,
} as const;

/** What is known about the looks of each planet, and how large it may get in the picture. */
const LOOKS: Readonly<Record<string, Partial<Ball> & { readonly share: number }>> = {
  Merkur: { share: 0.02, isRock: true, tint: [0.5, 0.46, 0.42] },
  Venus: { share: 0.022, belt: [0.8, 0.66, 0.42], zone: [0.95, 0.86, 0.66] },
  Mars: { share: 0.018, isRock: true, tint: [0.72, 0.3, 0.15] },
  Jupiter: {
    share: 0.066,
    axis: lean(0.054, 1),
    flatness: 0.065,
    belt: [0.44, 0.255, 0.145],
    zone: [0.88, 0.77, 0.62],
    weather: [1, 1, 1],
  },
  Saturn: {
    share: 0.05,
    axis: lean(0.466, 1.05),
    flatness: 0.098,
    hasRing: true,
    extent: 2.3,
    belt: [0.62, 0.48, 0.3],
    zone: [0.9, 0.78, 0.56],
    weather: [0.55, 0.22, 0],
  },
  Uranus: {
    share: 0.036,
    axis: lean(1.7, 0.4),
    flatness: 0.023,
    belt: [0.3, 0.62, 0.68],
    zone: [0.5, 0.8, 0.84],
    weather: [0.12, 0.05, 0],
  },
  Neptun: {
    share: 0.045,
    axis: lean(0.494, 2.2),
    flatness: 0.017,
    belt: [0.02, 0.09, 0.4],
    zone: [0.07, 0.29, 0.86],
    weather: [0.5, 0.45, 0],
  },
};

const BALLS: readonly Ball[] = [
  {
    ...PLAIN,
    name: "Mond",
    detail: `${formatDistance(MOON_DISTANCE)}, vergrößert`,
    place: MOON_PLACE,
    getRadius: enlarge(MOON_RADIUS * 6.5, MOON_RADIUS),
    tint: [0.62, 0.6, 0.57],
    isRock: true,
    from: 0,
    orbit: MOON_DISTANCE,
  },
  ...PLACED_PLANETS.map(({ label, metres, place }): Ball => {
    const { share = 0.02, ...looks } = LOOKS[label] ?? {};
    return {
      ...PLAIN,
      name: label,
      detail: `${formatDistance(metres)} zur Sonne, vergrößert`,
      place,
      getRadius: enlarge(metres * share),
      orbit: metres,
      ...looks,
    };
  }),
];

const turnSolid = (solid: Solid, right: Vector, up: Vector): Solid => {
  const back = cross(right, up);
  const result = new Float32Array(solid.length);
  for (let index = 0; index < solid.length; index += 3) {
    const [x, y, z] = [solid[index] ?? 0, solid[index + 1] ?? 0, solid[index + 2] ?? 0];
    result.set(add(add(scale(right, x), scale(up, y)), scale(back, z)), index);
  }
  return result;
};

/** A straight bar between two places. So thin that eight sides are enough. */
const createBar = (from: Vector, to: Vector, radius: number): Solid => {
  const way = subtract(to, from);
  const up = normalize(way);
  const side = normalize(cross(up, Math.abs(up[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const outline = [
    [radius, 0],
    [radius, Math.hypot(...way)],
  ] as const;
  return shift(turnSolid(createVase(outline, 8), side, up), ...from);
};

/** A drum with closed ends, from the axis to the axis. */
const createDrum = (radius: number, low: number, high: number, columns: number): Solid =>
  createVase(
    [
      [0, low],
      [radius * 0.98, low],
      [radius, low],
      [radius, high],
      [radius * 0.98, high],
      [0, high],
    ],
    columns,
  );

/**
 * Voyager 1 in radii of its dish, which looks along y. The proportions follow the real probe: the
 * dish is 3.7 metres wide, the longest arm 13 metres long. The numbers after the solids say what
 * they are made of, see `PROBE_FRAGMENT`.
 */
function createProbe(): Float32Array {
  const dish = createVase(
    Array.from({ length: 19 }, (_, step): readonly [number, number] => {
      const far = 1 - step / 18;
      return [far, far * far * 0.27];
    }),
    56,
  );
  const legs = [0, 1, 2].map((index) => {
    const angle = (index / 3) * 2 * Math.PI + 0.4;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    return createBar([x * 0.62, 0.1, z * 0.62], [x * 0.12, 0.93, z * 0.12], 0.014);
  });
  const lying = (solid: Solid) => turnSolid(solid, [0, 1, 0], [-1, 0, 0]);
  const generators = [1.5, 1.86, 2.22].map((x) =>
    shift(lying(createDrum(0.11, -0.16, 0.16, 12)), x, -0.42, 0),
  );
  const record = turnSolid(createDrum(0.13, 0, 0.02, 28), [0, 1, 0], [-0.72, 0, -0.69]);
  const parts: readonly (readonly [stuff: number, solids: readonly Solid[]])[] = [
    [0, [dish, shift(createDrum(0.17, 0, 0.05, 24), 0, 0.92, 0)]],
    [
      1,
      [
        createDrum(0.485, -0.42, -0.12, 10),
        shift(createPebble([0.13, 0.2, 0.13], 6, 6), -1.42, -0.36, 0),
        shift(createPebble([0.1, 0.12, 0.16], 6, 6), -1.12, -0.24, 0.02),
      ],
    ],
    [
      2,
      [
        ...legs,
        ...generators,
        createBar([0.42, -0.27, 0], [2.42, -0.42, 0], 0.03),
        createBar([-0.42, -0.27, 0], [-1.42, -0.33, 0], 0.035),
        // The long arm for the magnetometer, and two whips for radio waves.
        createBar([0, -0.3, 0.44], [1.9, -1.1, 6.6], 0.022),
        createBar([0.1, -0.35, -0.42], [3.1, -2.2, -3.6], 0.01),
        createBar([-0.1, -0.35, -0.42], [-3.6, -1.6, -3.4], 0.01),
      ],
    ],
    [3, [shift(record, -0.345, -0.27, -0.335)]],
  ];
  const numbers: number[] = [];
  for (const [stuff, solids] of parts) {
    const solid = join(...solids);
    for (let index = 0; index < solid.length; index += 6) {
      numbers.push(...solid.subarray(index, index + 6), stuff);
    }
  }
  return Float32Array.from(numbers);
}

/** How far its longest arm reaches, in radii of the dish. */
const PROBE_EXTENT = 7.2;

const PROBE_SIZE = VOYAGER_DISTANCE * 0.0125;
/** Half the width of its dish as a share of the distance to the camera. */
const getProbeSize = (gap: number) => PROBE_SIZE / (1 + (gap / (PROBE_SIZE * 40)) ** 2) / gap;

/** How much of the Sun is left when something round stands before it, from 0 to 1. */
function getFreeShare(eye: Vector, ball: Vector, radius: number): number {
  const [toSun, toBall] = [subtract(SUN_PLACE, eye), subtract(ball, eye)];
  const [far, gap] = [Math.hypot(...toSun), Math.hypot(...toBall)];
  if (gap <= radius || gap > far) return 1;
  const [a, b] = [normalize(toSun), normalize(toBall)];
  // Not by the cosine alone, which knows no difference between small angles.
  const angle = Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
  const half = SUN_RADIUS / far;
  return clamp((angle - Math.asin(radius / gap)) / (2 * half) + 0.5);
}

interface Glare {
  readonly place: Vector;
  readonly tint: Vector;
  /** In CSS pixels: half the size of the whole, the middle, the length of the rays, the glow. */
  readonly radii: readonly [half: number, middle: number, rays: number, glow: number];
  /** How bright the middle, the glow and the rays are. */
  readonly powers: Vector;
}

const SUN_TINT: Vector = [1, 0.86, 0.66];
/** Rays belong to the picture and not to the space. On a small one they have to be shorter. */
const getGlareSize = ({ focal }: Sight) => clamp(focal / 1_100, 0.5, 1);

function getSunGlare(sight: Sight): Glare {
  const { eye, focal } = sight;
  const gap = Math.hypot(...subtract(SUN_PLACE, eye));
  // As large as it really is, as long as this is more than a point.
  const middle = Math.max(1.5, (SUN_RADIUS / gap) * focal);
  const near = 1 / (1 + (gap / (14 * ASTRONOMICAL_UNIT)) ** 0.8);
  const rays = (26 + 260 * near) * getGlareSize(sight);
  return {
    place: SUN_PLACE,
    tint: SUN_TINT,
    radii: [rays * 1.25, middle, rays, 3 + 7 * near],
    powers: [46, 0.35 + 1.1 * near, 0.3 + 0.25 * near],
  };
}

const STAR_TINTS = PLACED_STARS.map(({ color }) => toLight(color));

/** A star that is passed closely grows rays, one far away is a point with a short cross. */
function getStarGlare(view: WorldView, index: number): Glare | null {
  const { eye, reach } = view;
  const star = PLACED_STARS[index];
  if (!star) return null;
  const gap = Math.hypot(...subtract(star.place, eye));
  const near = ((star.metres * 0.32) / gap) ** 1.4;
  const share = near / (1 + near);
  const lit = 0.4 + 0.6 * fade(star.metres * 0.98, star.metres * 1.04, reach);
  const rays = 22 + 320 * share * getGlareSize(view);
  return {
    place: star.place,
    tint: STAR_TINTS[index] ?? WHITE,
    radii: [rays * 1.2, 1.35 + 4 * share, rays, 2.5 + 5.5 * share],
    powers: scale([3.4 + 30 * share, 0.12 + 1.5 * share, 0.35 + 1.7 * share], lit),
  };
}

/** How much of the solar system can still be seen as more than one point. */
const getSystemShare = (distance: number) =>
  fade(1.6e10, 9e10, distance) * fade(4e14, 6e13, distance);

/** How strongly something shows its name: once it has been passed, until it is only a point. */
const getNameShare = (metres: number, distance: number, end = 7) =>
  fade(metres * 0.65, metres * 0.95, distance) * fade(metres * end, metres * end * 0.35, distance);

function addLabels(view: WorldView, push: (label: WorldLabel) => void): void {
  if (view.fold < 0.999) return;
  const { eye, distance, focal } = view;
  for (const { name, detail, place, getRadius } of BALLS) {
    const gap = Math.hypot(...subtract(place, eye));
    const opacity = getNameShare(Math.hypot(...place), distance);
    if (opacity <= 0) continue;
    const size = (getRadius(gap) / gap) * focal;
    push({ text: name, detail, place, gap: size + 10, opacity, priority: 3 });
  }
  const others = [
    {
      text: "Sonne",
      detail: formatDistance(ASTRONOMICAL_UNIT),
      place: SUN_PLACE,
      opacity: getNameShare(ASTRONOMICAL_UNIT, distance, 80),
      priority: 2,
    },
    {
      text: "Voyager 1",
      detail: `${formatDistance(VOYAGER_DISTANCE)}, vergrößert`,
      place: VOYAGER_PLACE,
      gap: 14 + 2.5 * getProbeSize(Math.hypot(...subtract(VOYAGER_PLACE, eye))) * focal,
      opacity: getNameShare(VOYAGER_DISTANCE, distance, 90),
      priority: 1,
    },
    ...PLACED_STARS.map(({ label, metres, place }, index) => ({
      text: label,
      detail: formatDistance(metres),
      place,
      opacity: getNameShare(metres, distance, index === 0 ? 1e3 : 40),
      priority: index === 0 ? 2 : 4,
    })),
  ];
  for (const label of others) if (label.opacity > 0) push({ gap: 14, ...label });
}

export const createSpaceLayer: CreateLayer = async (gl, signal) => {
  const programs = await waitForPrograms(
    [
      startProgram(gl, SPECK_VERTEX, SPECK_FRAGMENT),
      startProgram(gl, LIGHT_VERTEX, LIGHT_FRAGMENT),
      startProgram(gl, ORBIT_VERTEX, ORBIT_FRAGMENT),
      startProgram(gl, BODY_VERTEX, ROCK_FRAGMENT),
      startProgram(gl, BODY_VERTEX, GAS_FRAGMENT),
      startProgram(gl, PROBE_VERTEX, PROBE_FRAGMENT),
    ],
    signal,
  );
  if (!programs) return null;
  const [speck, light, orbit, rock, gas, probe] = programs;
  const speckFields = [
    ["heading", 3],
    ["nature", 3],
  ] as const;
  // One thing at a time, so that a running film gets its pictures in between.
  const meshes: Mesh[] = [];
  for (const load of [
    () => loadMesh(gl, speck, scatterStars(), speckFields),
    () => loadMesh(gl, speck, scatterDust(), speckFields),
    () =>
      loadMesh(gl, probe, createProbe(), [
        ["point", 3],
        ["normal", 3],
        ["stuff", 1],
      ]),
  ]) {
    meshes.push(load());
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  }
  const [stars, dust, voyager] = meshes;
  if (signal.aborted || !stars || !dust || !voyager) {
    for (const mesh of meshes) mesh.remove();
    for (const { program } of programs) gl.deleteProgram(program);
    return null;
  }
  const empty = gl.createVertexArray();

  const drawSpecks = (view: WorldView) => {
    const { eye, distance, quality } = view;
    const { middle, height2 } = measureFromEarth(eye);
    gl.useProgram(speck.program);
    gl.uniformMatrix4fv(speck.find("matrix"), false, view.getMatrix(1, 0.01, 100, eye));
    gl.uniform1f(speck.find("ratio"), view.ratio);
    gl.uniform4f(speck.find("earth"), ...middle, height2);
    gl.uniform1f(speck.find("isDust"), 0);
    // When the lights unfold to a face, the sky behind them has to be quiet.
    gl.uniform1f(speck.find("strength"), (0.35 + 0.65 * view.fold) * 0.9);
    drawMesh(gl, stars, gl.POINTS, { corners: quality === 0 ? STAR_COUNT / 2 : STAR_COUNT });
    const floating = fade(6e7, 6e8, distance) * clamp(view.fold * 4 - 3);
    if (floating <= 0) return;
    gl.uniform1f(speck.find("isDust"), 1);
    gl.uniform1f(speck.find("strength"), 0.1 * floating);
    gl.uniform1f(speck.find("reach"), view.reach / distance);
    gl.uniform4f(
      speck.find("camera"),
      ...scale(eye, 1 / distance),
      (Math.log10(distance) / DUST_ROUND) % 1,
    );
    drawMesh(gl, dust, gl.POINTS, { corners: quality === 0 ? DUST_COUNT / 2 : DUST_COUNT });
  };

  const drawGlare = (view: WorldView, { place, tint, radii, powers }: Glare, share = 1) => {
    const seen = view.project(place);
    if (!seen) return;
    const { width, height, ratio } = view;
    const [half] = radii;
    if (seen.x < -half || seen.x > width + half || seen.y < -half || seen.y > height + half) return;
    gl.useProgram(light.program);
    gl.uniform2f(light.find("place"), (seen.x / width) * 2 - 1, 1 - (seen.y / height) * 2);
    gl.uniform2f(light.find("extent"), (half * 2) / width, (half * 2) / height);
    const [, middle, rays, glow] = radii;
    gl.uniform4f(light.find("radii"), half * ratio, middle * ratio, rays * ratio, glow * ratio);
    gl.uniform3f(light.find("tint"), ...tint);
    gl.uniform3f(light.find("powers"), ...scale(powers, share));
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const drawOrbits = (view: WorldView, share: number) => {
    const { eye, distance } = view;
    const toUnits = (place: Vector) => scale(place, 1 / distance);
    gl.useProgram(orbit.program);
    gl.uniformMatrix4fv(orbit.find("matrix"), false, view.getMatrix(distance, 0.001, 100, eye));
    gl.uniform2f(orbit.find("pixel"), 2 / view.width, 2 / view.height);
    gl.uniform3f(orbit.find("sun"), ...toUnits(subtract(SUN_PLACE, eye)));
    gl.uniform3f(orbit.find("home"), ...toUnits(SUN_PLACE));
    gl.uniform3f(orbit.find("ahead"), ...PLANE.ahead);
    gl.uniform3f(orbit.find("aside"), ...PLANE.aside);
    gl.uniform1f(orbit.find("reach"), view.reach / distance);
    gl.uniform1f(orbit.find("parts"), ORBIT_PARTS);
    gl.bindVertexArray(empty);
    const toEarth = scale(SUN_DIRECTION, -1);
    const ways = [
      ...PLACED_PLANETS.map(({ metres, longitude, place }, index) => ({
        metres,
        longitude,
        hidden: (BALLS[index + 1]?.getRadius(Math.hypot(...subtract(place, eye))) ?? 0) / metres,
      })),
      {
        metres: ASTRONOMICAL_UNIT,
        longitude: Math.atan2(dot(toEarth, PLANE.aside), dot(toEarth, PLANE.ahead)),
        hidden: EARTH_RADIUS / ASTRONOMICAL_UNIT,
      },
    ];
    for (const { metres, longitude, hidden } of ways) {
      const strength = share * clamp(((metres / distance) * view.focal) / 14 - 0.3);
      if (strength <= 0) continue;
      gl.uniform4f(orbit.find("orbit"), metres / distance, longitude, hidden, strength);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (ORBIT_PARTS + 1) * 2);
    }
  };

  const drawBall = (view: WorldView, ball: Ball) => {
    const { eye, focal, ratio } = view;
    const way = subtract(eye, ball.place);
    const gap = Math.hypot(...way);
    // From far away it stands so close to its middle that it would only be a dark dot on its light.
    const presence =
      (ball.from === 0 ? 1 : fade(ball.from, ball.from * 5, view.distance)) *
      fade(3, 12, (ball.orbit / view.distance) * focal);
    if (presence <= 0) return;
    // Never smaller than a point that a screen can show.
    const radius = Math.max(ball.getRadius(gap), ((0.8 / focal) * gap) / ratio);
    if (gap <= radius * 1.02) return;
    const bounds = getBounds(view, ball.place, radius * ball.extent * 1.02 + (2 * gap) / focal);
    if (!bounds) return;
    const up = ball.axis;
    const right = normalize(cross(up, Math.abs(up[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
    const back = cross(right, up);
    const see = (vector: Vector): Vector => [
      dot(vector, right),
      dot(vector, up),
      dot(vector, back),
    ];
    const stretch = 1 / (1 - ball.flatness);
    const [x, y, z] = scale(see(way), 1 / radius);
    const from: Vector = [x, y * stretch, z];
    const { program, find } = ball.isRock ? rock : gas;
    gl.useProgram(program);
    gl.uniform4f(find("bounds"), ...bounds);
    gl.uniformMatrix3fv(find("rays"), false, view.rays);
    // Column by column, so that the three directions stand in the rows.
    gl.uniformMatrix3fv(find("turn"), false, [
      ...[right[0], up[0], back[0]],
      ...[right[1], up[1], back[1]],
      ...[right[2], up[2], back[2]],
    ]);
    gl.uniform3f(find("eye"), ...from);
    gl.uniform1f(find("eye2"), dot(from, from) - 1);
    gl.uniform3f(find("sun"), ...see(normalize(subtract(SUN_PLACE, ball.place))));
    gl.uniform1f(find("stretch"), stretch);
    gl.uniform1f(find("pixel"), 1 / (focal * ratio));
    gl.uniform1f(find("power"), 1.15);
    gl.uniform3f(find("tint"), ...ball.tint);
    gl.uniform1f(find("presence"), presence);
    if (!ball.isRock) {
      gl.uniform3f(find("belt"), ...ball.belt);
      gl.uniform3f(find("zone"), ...ball.zone);
      gl.uniform3f(find("weather"), ...ball.weather);
      gl.uniform1f(find("hasRing"), ball.hasRing ? 1 : 0);
    }
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const drawProbe = (view: WorldView) => {
    const { eye, right } = view;
    if (view.distance < VOYAGER_DISTANCE * 0.3) return;
    const way = subtract(VOYAGER_PLACE, eye);
    const gap = Math.hypot(...way);
    const size = getProbeSize(gap) * gap;
    if ((size / gap) * view.focal < 0.4) return;
    // Its dish looks home.
    const home = normalize(scale(VOYAGER_PLACE, -1));
    const side = normalize(subtract(right, scale(home, dot(right, home))));
    const lamp = add(add(scale(right, 0.75), scale(view.up, 0.45)), scale(view.forward, -0.42));
    const [near, far] = [gap / size - PROBE_EXTENT, gap / size + PROBE_EXTENT];
    gl.enable(gl.DEPTH_TEST);
    // So far out nothing further inside needs its depth any more.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.useProgram(probe.program);
    gl.uniformMatrix4fv(
      probe.find("matrix"),
      false,
      view.getMatrix(size, Math.max(0.02, near), far, eye),
    );
    gl.uniformMatrix3fv(probe.find("pose"), false, [...side, ...home, ...cross(side, home)]);
    gl.uniform3f(probe.find("place"), ...scale(way, 1 / size));
    gl.uniform3f(probe.find("sun"), ...home);
    gl.uniform3f(probe.find("side"), ...normalize(lamp));
    const lit = fade(VOYAGER_DISTANCE * 0.98, VOYAGER_DISTANCE * 1.05, view.reach);
    gl.uniform1f(probe.find("lit"), lit);
    drawMesh(gl, voyager);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
  };

  /** Balls and the probe, either those in front of the inner layers or the others. Far ones first. */
  const drawBodies = (view: WorldView, isFront: boolean) => {
    const things = [
      ...BALLS.map((ball) => ({ place: ball.place, ball })),
      { place: VOYAGER_PLACE, ball: null },
    ].map(({ place, ball }) => {
      const gap = Math.hypot(...subtract(place, view.eye));
      const radius = ball ? ball.getRadius(gap) * ball.extent : PROBE_SIZE;
      return { place, ball, gap, radius };
    });
    things.sort((a, b) => b.gap - a.gap);
    for (const { place, ball, radius } of things) {
      if (isInFront(view, place, radius) !== isFront) continue;
      if (ball) drawBall(view, ball);
      else drawProbe(view);
    }
  };

  const drawStars = (view: WorldView, isFront: boolean) => {
    PLACED_STARS.forEach(({ place }, index) => {
      if (isInFront(view, place) !== isFront) return;
      const glare = getStarGlare(view, index);
      if (glare) drawGlare(view, glare);
    });
  };

  const layer: WorldLayer = {
    isNeeded: ({ distance }) => distance > 1,
    draw: (view) => {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      drawSpecks(view);
      if (view.fold < 0.999) return;
      const share = getSystemShare(view.distance);
      if (share > 0) drawOrbits(view, share);
      // Only its middle, because the Earth can cover that. The glare arises in the camera.
      const sun = getSunGlare(view);
      drawGlare(view, { ...sun, powers: [sun.powers[0], 0, 0] });
      drawStars(view, false);
      drawBodies(view, false);
    },
    drawFront: (view) => {
      if (view.fold < 0.999) return;
      const { eye } = view;
      gl.enable(gl.BLEND);
      const free = BALLS.map(({ place, getRadius }) =>
        getFreeShare(eye, place, getRadius(Math.hypot(...subtract(place, eye)))),
      );
      const share = Math.min(getFreeShare(eye, EARTH_MIDDLE, EARTH_RADIUS), ...free);
      const sun = getSunGlare(view);
      if (share > 0) drawGlare(view, { ...sun, powers: [0, sun.powers[1], sun.powers[2]] }, share);
      drawBodies(view, true);
      drawStars(view, true);
    },
    addLabels,
    dispose: () => {
      for (const { program } of programs) gl.deleteProgram(program);
      for (const mesh of meshes) mesh.remove();
      gl.deleteVertexArray(empty);
    },
  };
  return layer;
};
