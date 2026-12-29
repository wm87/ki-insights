import { STUDIO } from "../../lib/studioShader";
import { INNER_RADIUS, LINE_DISTANCE, PHASE } from "./ringLayout";
import { COLOURS } from "./treeShaders";

/**
 * Black ice, the clear kind that forms on a still lake in hard frost. It is black because nothing in
 * it throws light back, and it has depth because of what does: cracks that hang down like curtains,
 * and gas that froze in flat bubbles one below the other. All of it is painted once into a small
 * picture that repeats, and then seen through several layers of depth.
 */

/** Side of the picture of the cracks, in units of the tree. */
const CRACKS_EXTENT = 19;

export const SCREEN_VERTEX = `#version 300 es
uniform mat3 rays;
out vec3 way;
out vec2 spot;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  spot = corner * 0.5 + 0.5;
  way = rays * vec3(corner, 1.0);
  gl_Position = vec4(corner, 0.99999, 1.0);
}`;

/** Red and green: two families of cracks. Blue: bubbles. The last one: soft clouds. */
export const CRACKS_FRAGMENT = `#version 300 es
precision highp float;
in vec2 spot;
out vec4 color;
float chance(vec2 cell, float period, float seed) {
  vec2 same = mod(cell, period);
  return fract(sin(dot(same, vec2(127.1, 311.7)) + seed * 74.7) * 43758.5453);
}
float cloud(vec2 at, float period, float seed) {
  vec2 cell = floor(at);
  vec2 rest = fract(at);
  rest = rest * rest * (3.0 - 2.0 * rest);
  return mix(mix(chance(cell, period, seed), chance(cell + vec2(1.0, 0.0), period, seed), rest.x),
    mix(chance(cell + vec2(0.0, 1.0), period, seed), chance(cell + 1.0, period, seed), rest.x), rest.y);
}
float clouds(vec2 at, float period, float seed) {
  float sum = 0.0;
  float part = 0.5;
  for (int octave = 0; octave < 5; octave += 1) {
    sum += cloud(at, period, seed + float(octave)) * part;
    at *= 2.0;
    period *= 2.0;
    part *= 0.5;
  }
  return sum;
}
/** A long line across the whole picture. Whole numbers as its direction let it meet itself again. */
float crack(vec2 at, vec2 direction, float seed, float width) {
  vec2 bent = at + (vec2(clouds(at * 3.0, 3.0, seed), clouds(at * 3.0, 3.0, seed + 9.0)) - 0.5) * 0.34
    + (vec2(clouds(at * 14.0, 14.0, seed), clouds(at * 14.0, 14.0, seed + 5.0)) - 0.5) * 0.035;
  float away = abs(fract(dot(bent, direction) + seed * 0.37) - 0.5) / length(direction);
  float there = smoothstep(0.40, 0.72, clouds(at * 4.0 + seed, 4.0, seed + 3.0));
  // Wide where the ice broke first, a hair where the break ended.
  return (1.0 - smoothstep(0.0, width * (0.5 + 0.8 * there), away)) * there;
}
void main() {
  float first = max(crack(spot, vec2(1.0, 0.0), 1.0, 0.0030), crack(spot, vec2(1.0, 2.0), 2.3, 0.0022));
  first = max(first, crack(spot, vec2(-2.0, 1.0), 3.1, 0.0020));
  float second = max(crack(spot, vec2(0.0, 1.0), 4.7, 0.0026), crack(spot, vec2(3.0, -2.0), 5.9, 0.0018));
  second = max(second, crack(spot, vec2(2.0, 3.0), 6.4, 0.0016));
  float bubbles = 0.0;
  for (int size = 0; size < 2; size += 1) {
    float period = size == 0 ? 23.0 : 47.0;
    vec2 at = spot * period;
    vec2 cell = floor(at);
    for (int index = 0; index < 9; index += 1) {
      vec2 next = cell + vec2(index % 3, index / 3) - 1.0;
      float crowd = smoothstep(0.50, 0.66, clouds(next / period * 5.0, 5.0, 21.0));
      if (chance(next, period, 11.0) > crowd * 0.40) continue;
      vec2 middle = next + 0.25 + 0.5 * vec2(chance(next, period, 12.0), chance(next, period, 13.0));
      float radius = 0.14 + 0.30 * pow(chance(next, period, 14.0), 2.0);
      bubbles = max(bubbles, 1.0 - distance(at, middle) / radius);
    }
  }
  color = vec4(first, second, bubbles, clouds(spot * 6.0, 6.0, 31.0));
}`;

export const ICE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
const float day = 0.0;
${COLOURS}${STUDIO}
uniform vec3 eye;
uniform float share;
uniform mat3 lamps;
/** Everything above the ice, seen from below, and everything in the ice. */
uniform sampler2D mirrored;
uniform sampler2D below;
uniform sampler2D cracks;
/** How many looks into the depth. */
uniform int looks;
/** 0 if there is no picture for the mirror. */
uniform float hasMirror;
/** The light of the trunk and of the words on the ice around it. */
uniform vec2 pool;
/** The disc of the text: where the real words end, and how far their rings go on. 0 without it. */
uniform vec2 disc;
/** Radii that are marked with a line. */
uniform vec4 marks;
/** How many times farther away the camera is than for a tree. */
uniform float zoom;
in vec3 way;
in vec2 spot;
out vec4 color;
const vec3 NIGHT = vec3(0.0022, 0.0040, 0.0075);
const float INNER = ${INNER_RADIUS.toFixed(4)};
const float LINE = ${LINE_DISTANCE.toFixed(4)};
const float PHASE = ${PHASE.toFixed(4)};

/** A far glow low over the ice, as if the coast lay behind it. It stays behind the tree. */
vec3 getSky(vec3 to) {
  vec3 seen = lamps * to;
  float height = max(0.0, seen.y);
  float side = seen.x / max(0.2, -seen.z);
  float wide = exp(-side * side * 5.0);
  vec3 sky = NIGHT * (0.55 + 0.5 * exp(-height * 3.0));
  sky += vec3(0.0035, 0.0090, 0.0150) * exp(-height * 7.0) * (0.25 + 0.75 * wide);
  sky += vec3(0.0060, 0.0150, 0.0240) * exp(-height * 40.0) * wide;
  return sky;
}

float chance(vec2 cell) {
  return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
}

/** Lines of text that nobody can read: only how much room they take, beyond the real sentence. */
float getLines(vec2 at, float far) {
  float angle = atan(at.y, at.x);
  float line = (far - INNER) / LINE - (angle - PHASE) / 6.2831853;
  float row = floor(line);
  float blur = fwidth(far) / LINE;
  // Letters are as wide everywhere, so they count along the middle of their own line.
  float along = angle * (INNER + LINE * (row + 0.5 + (angle - PHASE) / 6.2831853)) / (LINE * 0.30);
  // Two words of different length in every piece of the line.
  float piece = along / 14.0 + row * 0.37;
  float first = 0.18 + 0.40 * chance(vec2(floor(piece), row));
  float gap = step(0.055, abs(fract(piece) - first)) * step(0.06, fract(piece));
  // Every letter is a handful of strokes, which is all that is left of it from here.
  vec2 stroke = vec2(floor(along * 3.0), floor(fract(line) * 9.0));
  float tall = step(0.62, chance(vec2(floor(along), row + 7.0)));
  float high = smoothstep(0.30, 0.34, fract(line)) * smoothstep(0.66 + 0.1 * tall, 0.62 + 0.1 * tall, fract(line));
  float ink = high * gap * step(0.42, chance(stroke + row * 13.0));
  float grey = smoothstep(0.24, 0.40, fract(line)) * smoothstep(0.76, 0.60, fract(line)) * gap * 0.55;
  float fine = mix(ink, grey, smoothstep(0.02, 0.09, blur));
  return mix(fine, 0.15, smoothstep(0.16, 0.5, blur));
}

void main() {
  vec3 to = normalize(way);
  if (to.y > -0.0015) {
    color = vec4(getSky(to) * share, share);
    return;
  }
  vec2 at = eye.xz + to.xz * (eye.y / -to.y);
  float far = length(at);
  float span = distance(eye, vec3(at.x, 0.0, at.y));
  vec2 map = at / ${CRACKS_EXTENT.toFixed(1)};
  vec2 stepX = dFdx(map);
  vec2 stepY = dFdy(map);

  // The surface: nearly perfect, with long soft waves and a little frost.
  vec4 surface = textureGrad(cracks, map, stepX, stepY);
  // From far away nobody may see that the pattern repeats.
  surface.a = mix(0.5, surface.a, 1.0 / (zoom * zoom));
  float wide = textureGrad(cracks, map * 0.31 + 0.2, stepX * 0.31, stepY * 0.31).a;
  float slope = textureGrad(cracks, map * 1.7 + 0.013, stepX * 1.7, stepY * 1.7).a - textureGrad(cracks, map * 1.7, stepX * 1.7, stepY * 1.7).a;
  slope /= zoom * zoom;
  float snow = smoothstep(0.50, 0.72, wide * 0.7 + surface.a * 0.36) * smoothstep(7.0, 17.0, far);

  float cosine = -to.y;
  float bounce = 0.035 + 0.92 * pow(1.0 - cosine, 4.4);
  vec2 bend = vec2(slope * 0.03, slope * 0.07);
  vec3 above = getSky(reflect(to, vec3(slope * 0.3, 1.0, 0.0)));
  vec3 twin = hasMirror * (textureLod(mirrored, spot + bend, 0.6).rgb * 0.62 + textureLod(mirrored, spot + bend * 1.6, 2.6).rgb * 0.38);
  vec3 light = (above + twin * 1.5) * bounce * (1.0 - 0.75 * snow);
  // A lamp over the ice, only as a sheen.
  light += studio(lamps * reflect(to, normalize(vec3(slope * 2.0, 1.0, slope * 1.4))), 0.55) * bounce * 0.045;

  // Into the ice.
  vec3 into = refract(to, vec3(0.0, 1.0, 0.0), 1.0 / 1.31);
  vec2 drift = into.xz / -into.y;
  vec3 near = textureLod(below, spot, 3.4).rgb * 0.6 + textureLod(below, spot, 5.2).rgb * 0.9;
  // The tree is the only lamp far and wide, so the cracks around it glow and the far ones sink.
  float reach = 1.0 / (1.0 + far * far * 0.045);
  vec3 lit = vec3(0.0050, 0.0100, 0.0150) + near * 0.95
    + mix(COOL, WHITE, 0.35) * pool.x * reach * 0.30 + WARM * pool.y * reach * 0.06;
  float veil = 0.0;
  float gas = 0.0;
  float deepest = 2.6;
  vec2 thin = normalize(vec2(-drift.y, drift.x)) * max(length(stepY), length(stepX)) * 0.7;
  for (int look = 0; look < looks; look += 1) {
    float part = (float(look) + 0.5) / float(looks);
    float depth = deepest * part * part;
    float weight = 2.0 * part + 0.15;
    vec2 here = at + drift * depth;
    // Every look gathers its whole piece of the way at once, so that a curtain is smooth and not a
    // row of lines.
    float piece = deepest * 2.0 * part / float(looks) * 1.3;
    vec2 leanOne = vec2(0.42, 0.16);
    vec2 leanTwo = vec2(-0.22, 0.38);
    vec4 one = textureGrad(cracks, (here + depth * leanOne) / ${CRACKS_EXTENT.toFixed(1)}, (drift + leanOne) * piece / ${CRACKS_EXTENT.toFixed(1)}, thin);
    vec4 two = textureGrad(cracks, (here + depth * leanTwo) / ${CRACKS_EXTENT.toFixed(1)}, (drift + leanTwo) * piece / ${CRACKS_EXTENT.toFixed(1)}, thin);
    float fade = exp(-depth * 1.05);
    veil += (one.r + two.g) * fade * weight;
    float layer = floor(depth / 0.26);
    vec4 flat_ = textureGrad(cracks, (at + drift * (layer * 0.26 + 0.05)) / ${CRACKS_EXTENT.toFixed(1)}, stepX, stepY);
    float edge = 0.12 + 0.5 * fract(sin(layer * 12.9) * 43.7);
    gas += smoothstep(edge, edge + 0.10, flat_.b) * (0.55 + 0.45 * (1.0 - smoothstep(edge, edge + 0.35, flat_.b))) * fade * weight;
  }
  veil *= 5.2 / float(looks);
  // Many cracks one behind the other are no lamp.
  veil = 1.3 * (1.0 - exp(-veil / 1.3));
  gas *= 1.7 / float(looks) * exp(-span * 0.045);
  float calm = exp(-span * 0.012) / zoom;
  light += lit * (veil + gas) * calm;
  light += lit * (0.012 + 0.05 * surface.a);
  // The line where a crack breaks through the surface catches the most light.
  light += (lit * 1.3 + vec3(0.004, 0.007, 0.010)) * max(surface.r, surface.g) * calm;

  vec4 sunk = textureLod(below, spot + bend * 0.35, 0.0);
  light = light * (1.0 - 0.35 * min(1.0, sunk.a)) + sunk.rgb * (1.0 - bounce) + near * 0.085;
  light = mix(light, (vec3(0.0040, 0.0064, 0.0090) + lit * 0.12) * (0.4 + surface.a) + near * 0.08, snow * 0.7);

  // The ice ends in the glow of the horizon, not at a line.
  light = mix(getSky(vec3(to.x, 0.0, to.z)), light, exp(-max(0.0, span / zoom - 24.0) * 0.010));

  if (disc.y > disc.x) {
    float pixel_ = fwidth(far);
    float inside = smoothstep(disc.y + pixel_, disc.y - pixel_, far) * smoothstep(disc.x, disc.x + LINE, far);
    float front = exp(-max(0.0, disc.y - far) / (disc.y * 0.06));
    // So many fine lines side by side shine like the grooves of a record.
    vec2 beside = vec2(-at.y, at.x) / max(far, 1e-3);
    vec3 halfway = normalize(normalize(vec3(-lamps[2][0] * 0.9, 0.8, -lamps[2][2] * 0.9) + vec3(0.35, 0.0, 0.0)) - to);
    float across = dot(vec3(beside.x, 0.0, beside.y), halfway);
    float sheen = pow(max(0.0, 1.0 - across * across), 46.0) * smoothstep(0.02, 0.2, fwidth(far) / LINE);
    light += WARM * inside * getLines(at, far) * (mix(0.30, 0.13, smoothstep(0.1, 0.6, pixel_ / LINE)) + 0.5 * front + 2.1 * sheen) * (1.0 - bounce);
    vec4 near_ = abs(vec4(far) - marks) / (pixel_ * 1.3);
    vec4 there = step(marks, vec4(disc.y * 1.001)) * max(vec4(0.0), 1.0 - near_);
    light += vec3(1.0, 0.86, 0.66) * max(max(there.x, there.y), max(there.z, there.w)) * 0.9;
  }
  color = vec4(light * share, share);
}`;
