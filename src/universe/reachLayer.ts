import { EARTH_RADIUS } from "../domain/landmarks";
import { LATEST_RECORD } from "../domain/records";
import { LIGHT_YEAR, toMetres } from "../domain/scale";
import { getRange } from "../domain/uncertainty";
import type { Quality } from "../lib/film";
import { formatDistance, formatNumber } from "../lib/format";
import { drawMesh, loadMesh, startProgram, waitForPrograms } from "../lib/webgl";
import { add, dot, scale } from "./directions";
import type { CreateLayer, WorldLabel, WorldLayer, WorldView } from "./layer";
import { REACH } from "./reachShader";

/**
 * How far the light of the largest training has come. In the city it switches on windows, on the map
 * lamps, and out here the only thing that it can hit is dust. So space is full of fine grains that
 * hang still. They flare up when the front arrives and go on glowing behind it, and the front itself
 * is a thin skin that shows the veins of the dust it is just running through. Photographs of the
 * light echoes around exploding stars look like that.
 *
 * The latest record is only an estimate. There no skin claims to know the place, and the grains get
 * fewer and weaker on both sides until nothing is left at the two ends of `getRange`.
 */

/** Grains of one ball of dust. */
const GRAIN_COUNT = 50_000;
/** How many of them lie within the reach, whatever its size. */
const LIT_COUNT = 4_200;
const SHARES: Readonly<Record<Quality, number>> = { 0: 0.35, 1: 0.55, 2: 0.8, 3: 1 };
/** Milliseconds of work until the browser gets a chance to draw. */
const BUDGET = 6;

const SKIN_VERTEX = `#version 300 es
uniform mat3 rays;
out vec3 gaze;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gaze = rays * vec3(corner, 1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/** Lengths count in units of the reach. */
const SKIN_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec3 gaze;
out vec4 color;
uniform vec3 eye;
/** The square of the distance of the camera less 1. */
uniform float eye2;
/** One pixel of the picture at a distance of 1. */
uniform float pixel;
uniform float strength;
/** From 0 for a front that is known well to 1 for an estimate, and the ends of its range. */
uniform float doubt;
uniform vec2 range;
/** The reach as a power of two: what is left after the whole ones, and how many those are. */
uniform vec2 growth;
uniform float octaves;
${REACH}

float chance(ivec3 cell) {
  uvec3 seed = uvec3(cell) * 1664525u + 1013904223u;
  seed.x += seed.y * seed.z;
  seed.y += seed.z * seed.x;
  seed.z += seed.x * seed.y;
  seed ^= seed >> 16u;
  seed.x += seed.y * seed.z;
  return float(seed.x & 0xffffffu) / 16777215.0;
}

float noise(vec3 point, int name) {
  vec3 whole = floor(point);
  vec3 part = point - whole;
  part = part * part * (3.0 - 2.0 * part);
  ivec3 cell = ivec3(whole) + name * 53;
  vec4 low = vec4(chance(cell), chance(cell + ivec3(1, 0, 0)),
    chance(cell + ivec3(0, 1, 0)), chance(cell + ivec3(1, 1, 0)));
  vec4 high = vec4(chance(cell + ivec3(0, 0, 1)), chance(cell + ivec3(1, 0, 1)),
    chance(cell + ivec3(0, 1, 1)), chance(cell + ivec3(1, 1, 1)));
  vec4 level = mix(low, high, part.z);
  vec2 row = mix(level.xz, level.yw, part.x);
  return mix(row.x, row.y, part.y);
}

/**
 * How much dust hangs at a place, as threads. The dust does not grow with the reach. So its threads
 * keep their size in metres, and while the shell runs outwards coarser ones take over from finer
 * ones without a step.
 */
float seeVeins(vec3 place) {
  float sum = 0.0;
  float whole = 0.0;
  vec3 bent = place;
  for (int index = 0; index < 6; index += 1) {
    if (float(index) >= octaves) break;
    float at = float(index) + growth.x;
    float weight = exp2(-0.62 * at) * min(1.0, at) * min(1.0, octaves - at);
    int name = index - int(growth.y);
    float level = noise(bent * 2.1 * exp2(at), name);
    float thread = 1.0 - abs(2.0 * level - 1.0);
    sum += thread * thread * weight;
    whole += weight;
    // A thread that is not there yet must not bend the others, or they would jump with every doubling.
    bent += (level - 0.5) * 0.35 * exp2(-at) * min(1.0, at);
  }
  return sum / whole;
}

void main() {
  vec3 to = normalize(gaze);
  float toward = dot(eye, to);
  float gap = toward * toward - eye2;
  float nearest = sqrt(max(0.0, 1.0 - gap));
  vec3 light = vec3(0.0);

  // The front of a well known training is sharp, that of an estimate dissolves in the space around.
  float soft = mix(0.0022, 0.05, doubt);
  // Thinner than a pixel it would flicker, so it gets weaker instead.
  float wide = max(soft, max(0.0, -toward) * pixel * 0.7);
  float under = gap / (1.0 + nearest) / wide;
  if (under > -6.0) {
    // On its outline a thin skin folds its veins into a line. A front without a place has no outline.
    float half_ = sqrt(0.5 * (gap + sqrt(gap * gap + 0.09 * doubt)));
    if (doubt <= 0.0) half_ = sqrt(max(0.0, gap));
    // Only what lies in front of the camera, and from inside there is only one side of the shell.
    float isNear = step(0.0, -toward - half_);
    float isFar = step(0.0, half_ - toward);
    // A look along the skin crosses more of it than one straight through.
    float along = 0.5 * (under + sqrt(under * under + 1.2));
    float edge = inversesqrt(along + 0.15) / (1.0 + exp(-3.2 * under - 0.64)) * sqrt(soft / wide);
    float front = seeVeins(eye + to * (-toward - half_));
    float back = seeVeins(eye + to * (-toward + half_));
    vec2 dust = pow(vec2(front, back), vec2(3.8)) * vec2(isNear, isFar);
    vec3 pale = mix(FRONT_COLOR, vec3(0.62, 0.92, 1.0), min(1.0, edge * 0.7) * (1.0 - doubt));
    light += pale * pow(edge, mix(1.3, 1.1, doubt)) * (0.05 * (isNear + isFar) + 2.0 * (dust.x + dust.y))
      * mix(1.0, 0.30, doubt);
  }
  // Flying through the shell.
  float through = 1.0 - smoothstep(0.0, 0.10, abs(sqrt(1.0 + eye2) - 1.0));
  light += FRONT_COLOR * through * through * 0.003;

  if (doubt > 0.0) {
    // Brightest at the estimate, and next to nothing left at the two ends of the range.
    float beside = toward < 0.0 ? nearest : sqrt(1.0 + eye2);
    float away = log(max(beside, 1e-3)) / log(range.y);
    float likely = exp(-9.0 * away * away);
    vec3 deep = mix(vec3(0.020, 0.13, 0.34), FRONT_COLOR, likely * likely);
    light += deep * likely * 0.012 * doubt;
  }
  color = vec4(light * strength, 0.0);
}`;

const GRAIN_VERTEX = `#version 300 es
precision highp float;
uniform mat4 matrix;
/** Turns each ball of dust differently, because all of them share the same numbers. */
uniform mat3 turn;
/** Radius of this ball in units of the reach, and how many of its grains are drawn. */
uniform vec2 ball;
/** Pixels of the picture that something covers at a distance of its own size, and per CSS pixel. */
uniform vec2 lens;
uniform float strength;
uniform float doubt;
uniform float highest;
in vec3 place;
in float power;
out vec3 light;
${REACH}
void main() {
  gl_Position = matrix * vec4(turn * place, 1.0);
  float depth = gl_Position.w * ball.x;
  gl_Position.z = 0.0;
  float share = length(place) * ball.x;

  float lit = reachLight(share, 0.004);
  float flare = lit * exp(-max(0.0, 1.0 - share) / 0.045);
  float known = 0.007 + lit * 0.085 + flare * 0.95;
  // An estimate has no front, only places that are more or less likely.
  float away = log(max(share, 1e-3)) / log(highest);
  float likely = exp(-6.5 * away * away) / max(1.0, share);
  float bright = mix(known, likely * 0.75, doubt) * power;

  // What is smaller than a pixel gets weaker instead, and nothing hangs in front of the lens.
  float size = 0.0034 * lens.x / max(1e-6, depth) * (0.6 + 0.4 * power);
  float seen = clamp(size, 1.15 * lens.y, 3.4 * lens.y);
  bright *= min(1.0, size * size / (seen * seen)) * smoothstep(0.02, 0.16, depth);
  // The last ones come and go softly while the reach grows.
  bright *= smoothstep(ball.y, ball.y * 0.85, float(gl_VertexID));

  vec3 tint = mix(FRONT_COLOR, vec3(0.72, 0.93, 1.0), mix(0.35 + 0.4 * flare, likely * 0.55, doubt));
  light = tint * bright * strength;
  gl_PointSize = seen * 1.7;
  if (max(light.g, light.b) < 0.002) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}`;

const GRAIN_FRAGMENT = `#version 300 es
precision highp float;
in vec3 light;
out vec4 color;
void main() {
  vec2 away = gl_PointCoord * 2.0 - 1.0;
  color = vec4(light * exp(-3.0 * dot(away, away)), 0.0);
}`;

/** Soft hills and valleys from 0 to 1, the same in every browser. */
function createNoise(): (x: number, y: number, z: number) => number {
  const chance = (x: number, y: number, z: number) => {
    let seed = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263) + Math.imul(z, 1_274_126_177);
    seed = Math.imul(seed ^ (seed >>> 13), 1_103_515_245);
    return ((seed ^ (seed >>> 16)) >>> 0) / 2 ** 32;
  };
  const mix = (from: number, to: number, share: number) => from + (to - from) * share;
  return (x, y, z) => {
    const [a, b, c] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [smooth(x - a), smooth(y - b), smooth(z - c)];
    const line = (j: number, k: number) => mix(chance(a, j, k), chance(a + 1, j, k), u);
    return mix(mix(line(b, c), line(b + 1, c), v), mix(line(b, c + 1), line(b + 1, c + 1), v), w);
  };
}

/** Grains in a ball of radius 1, dense along threads. Any first part of them is a fair sample. */
async function scatterGrains(signal: AbortSignal): Promise<Float32Array> {
  let state = 143;
  const dice = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const noise = createNoise();
  const thread = (value: number) => (1 - Math.abs(2 * value - 1)) ** 4;
  const numbers = new Float32Array(GRAIN_COUNT * 4);
  let count = 0;
  let started = performance.now();
  for (let index = 0; count < GRAIN_COUNT; index += 1) {
    if (index % 256 === 0 && performance.now() - started > BUDGET) {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      if (signal.aborted) return numbers;
      started = performance.now();
    }
    const [x, y, z] = [dice() * 2 - 1, dice() * 2 - 1, dice() * 2 - 1];
    if (x * x + y * y + z * z > 1) continue;
    const bend = noise(x * 2.7 + 9, y * 2.7, z * 2.7) - 0.5;
    const dense =
      thread(noise(x * 5 + bend * 2, y * 5 + bend * 2, z * 5)) * 0.7 +
      thread(noise(x * 11 + 31, y * 11 + bend * 3, z * 11)) * 0.45;
    if (dice() > 0.1 + dense) continue;
    // Many weak ones and few bright ones, as with everything that shines at night.
    numbers.set([x, y, z, Math.min(3, 0.3 * (1 - dice()) ** -0.55)], count * 4);
    count += 1;
  }
  return numbers;
}

const smooth = (value: number) => {
  const share = Math.min(1, Math.max(0, value));
  return share * share * (3 - 2 * share);
};
const fade = (from: number, to: number, value: number) =>
  smooth(Math.log(value / from) / Math.log(to / from));

const LATEST_REACH = toMetres(LATEST_RECORD.model.compute ?? 0);
const LATEST_RANGE = getRange(LATEST_RECORD.model);

/** How much of the uncertainty is shown: everything once the light has reached the latest record. */
const getDoubt = (reach: number) =>
  LATEST_RANGE ? fade(LATEST_REACH * 0.6, LATEST_REACH, reach) : 0;

/** While the light is still on the Earth, the map shows how far it has come. */
const getStrength = ({ reach, fold }: WorldView) =>
  fade(1.8 * EARTH_RADIUS, 6 * EARTH_RADIUS, reach) * smooth(fold * 20 - 19);

export interface DustBall {
  /** In metres. */
  readonly radius: number;
  /** How many grains of it are drawn. */
  readonly count: number;
  /** Its name, so that it looks the same whenever it is needed. */
  readonly octave: number;
}

/**
 * The balls of dust that a reach runs through. Each one is twice as large as the one before. While
 * the reach grows, the next one takes over, and the number of grains within the reach stays the same.
 * An estimate also needs the space far around it.
 */
export function listDust(reach: number, doubt: number, share = 1): readonly DustBall[] {
  const size = Math.log2(reach * 1.05);
  const first = Math.ceil(size);
  const balls: DustBall[] = [];
  for (let octave = first; octave < first + 5; octave += 1) {
    const larger = octave - size;
    // Rises over the first power of two and falls over the second one.
    const weight = larger < 1 ? smooth(larger) : 1 - smooth(larger - 1);
    const around = 0.3 * smooth(larger) * (1 - smooth((larger - 2.6) / 1.4)) * GRAIN_COUNT;
    const known = weight * LIT_COUNT * 8 ** larger;
    const count = Math.round(
      share * Math.min(GRAIN_COUNT, known * (1 - doubt) + Math.max(around, known * 0.4) * doubt),
    );
    if (count > 0) balls.push({ radius: 2 ** octave, count, octave });
  }
  return balls;
}

/** One of 24 ways to put a cube on a table, so that no ball looks like the next one. */
function getTurn(octave: number): readonly number[] {
  const step = ((octave % 24) + 24) % 24;
  const [a, b] = [step % 2 === 0 ? 1 : -1, step % 4 < 2 ? 1 : -1];
  const columns = [
    [a, 0, 0],
    [0, b, 0],
    [0, 0, a * b],
  ];
  return [0, 1, 2].flatMap((index) => columns[(index + step) % 3] ?? []);
}

function addLabels(view: WorldView, push: (label: WorldLabel) => void): void {
  const { eye, distance, reach, right, up } = view;
  const opacity = getDoubt(reach) * getStrength(view) * fade(reach * 1.2, reach * 2, distance);
  if (!LATEST_RANGE || opacity <= 0) return;
  // Below on the outline of the shell, where the look just touches it.
  const share = reach / distance;
  const angle = -1.9;
  const side = add(scale(right, Math.cos(angle)), scale(up, Math.sin(angle)));
  const toEye = scale(eye, 1 / distance);
  const place = add(
    scale(toEye, reach * share),
    scale(side, (reach * Math.sqrt(1 - share * share)) / Math.sqrt(1 - dot(side, toEye) ** 2)),
  );
  const [low, high] = [LATEST_RANGE.low, LATEST_RANGE.high].map((steps) =>
    formatNumber(toMetres(steps) / LIGHT_YEAR),
  );
  push({
    text: `Geschätzt: ${formatDistance(LATEST_REACH)}`,
    detail: `wahrscheinlich ${low ?? ""} bis ${high ?? ""}`,
    place,
    gap: 12,
    opacity,
    priority: 1,
  });
}

export const createReachLayer: CreateLayer = async (gl, signal) => {
  const programs = await waitForPrograms(
    [startProgram(gl, SKIN_VERTEX, SKIN_FRAGMENT), startProgram(gl, GRAIN_VERTEX, GRAIN_FRAGMENT)],
    signal,
  );
  if (!programs) return null;
  const [skin, grain] = programs;
  const numbers = await scatterGrains(signal);
  if (signal.aborted) {
    for (const { program } of programs) gl.deleteProgram(program);
    return null;
  }
  const dust = loadMesh(gl, grain, numbers, [
    ["place", 3],
    ["power", 1],
  ]);
  const empty = gl.createVertexArray();
  const [low, high] = [LATEST_RANGE?.low ?? 0, LATEST_RANGE?.high ?? 0].map(
    (steps) => toMetres(steps) / LATEST_REACH || 1,
  );

  const drawSkin = (view: WorldView) => {
    const { reach, quality } = view;
    const { program, find } = skin;
    const eye = scale(view.eye, 1 / reach);
    const size = Math.log2(reach);
    gl.useProgram(program);
    gl.uniformMatrix3fv(find("rays"), false, view.rays);
    gl.uniform3f(find("eye"), ...eye);
    gl.uniform1f(find("eye2"), dot(eye, eye) - 1);
    gl.uniform1f(find("pixel"), 1 / (view.focal * view.ratio));
    gl.uniform1f(find("strength"), getStrength(view));
    gl.uniform1f(find("doubt"), getDoubt(reach));
    gl.uniform2f(find("range"), low ?? 1, high ?? 1);
    gl.uniform2f(find("growth"), size - Math.floor(size), Math.floor(size));
    gl.uniform1f(find("octaves"), quality === 0 ? 4 : 6);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const drawGrains = (view: WorldView) => {
    const { reach, focal, ratio } = view;
    const { program, find } = grain;
    const doubt = getDoubt(reach);
    gl.useProgram(program);
    gl.uniform2f(find("lens"), focal * ratio, ratio);
    gl.uniform1f(find("strength"), getStrength(view));
    gl.uniform1f(find("doubt"), doubt);
    gl.uniform1f(find("highest"), high ?? 1);
    for (const { radius, count, octave } of listDust(reach, doubt, SHARES[view.quality])) {
      gl.uniformMatrix4fv(find("matrix"), false, view.getMatrix(radius, 0.001, 100));
      gl.uniformMatrix3fv(find("turn"), false, getTurn(octave));
      gl.uniform2f(find("ball"), radius / reach, count);
      drawMesh(gl, dust, gl.POINTS, { corners: count });
    }
  };

  const layer: WorldLayer = {
    isNeeded: (view) => getStrength(view) > 0,
    draw: (view) => {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      drawSkin(view);
      drawGrains(view);
      gl.bindVertexArray(null);
    },
    addLabels,
    dispose: () => {
      for (const { program } of programs) gl.deleteProgram(program);
      dust.remove();
      gl.deleteVertexArray(empty);
    },
  };
  return layer;
};
