import { STUDIO } from "../../../lib/studioShader";
import { RETINA_PITCH } from "../../../domain/learning/digits";
import { CELLS, CORE_RADIUS, getAnswerCell, PANE_FILL } from "../../../domain/learning/glassBall";

/*
 * Measured on 25 December 2026 on a Radeon RX 7800 XT, median of about 115 pictures of the whole
 * scene at quality 3 while the camera turns: 0.4 ms with the opened ball at 1440 x 860, 0.5 ms from
 * near, 1.0 and 1.7 ms at 2880 x 1720. The loose test before had needed 0.12 ms with 8 looks into the
 * depth. Slower cards were not measured. For them the film goes down its ladder.
 */

const CORE = CORE_RADIUS.toFixed(2);
const CORE_SQUARE = (CORE_RADIUS ** 2).toFixed(4);
/** Each window has its own tile in the picture of one moment, with an edge of one place. */
export const TILE = 23;
const MIDDLE = (TILE / 2).toFixed(1);
export const TILES_ACROSS = 15;
/** The cells, looked up by direction: around the axis and down from the upper pole. */
export const MAP_WIDTH = 2048;
export const MAP_HEIGHT = 1024;
/** Places of the signs of the digits on each side. */
export const SIGN_SIZE = 64;
/** How far a sign reaches to each side, in the unit of the lines in digits.ts. */
export const SIGN_REACH = 1.25;

/** The cells are 162, so a card with a little patience finds the nearest one for every direction. */
export const MAP_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D directions;
out uvec4 color;
void main() {
  vec2 at = gl_FragCoord.xy / vec2(${MAP_WIDTH}.0, ${MAP_HEIGHT}.0) * vec2(6.2831853, 3.14159265);
  vec3 direction = vec3(sin(at.y) * sin(at.x), cos(at.y), sin(at.y) * cos(at.x));
  int nearest = 0;
  float most = -2.0;
  for (int cell = 0; cell < ${CELLS.length}; cell += 1) {
    float share = dot(direction, texelFetch(directions, ivec2(2, cell), 0).xyz);
    if (share <= most) continue;
    most = share;
    nearest = cell;
  }
  color = uvec4(nearest);
}`;

export const PICTURE_VERTEX = `#version 300 es
out vec2 corner;
void main() {
  // One triangle that covers the whole picture.
  corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const CUT = `
/**
 * The piece that was taken out lies in front of three faces that all go through the middle. These are
 * their normals, of length 1 and pointing into the opening, or nothing while the ball is closed.
 */
uniform vec3 faces[3];
bool isOpen(vec3 place) {
  return dot(place, faces[0]) > 0.0 && dot(place, faces[1]) > 0.0 && dot(place, faces[2]) > 0.0;
}
`;

const GRID = `
/** From a place in a pane to the slanted grid in which its numbers are stored. */
vec2 toGrid(vec2 place) {
  vec2 steps = place / ${(PANE_FILL * RETINA_PITCH).toFixed(6)};
  float row = -steps.y / 0.8660254;
  return vec2(steps.x - row * 0.5, row);
}

/** The cell of the honeycomb around a place. Leaves in the last number how far its edge is. */
vec3 findComb(vec2 grid) {
  vec3 cube = vec3(grid.x, grid.y, -grid.x - grid.y);
  vec3 near = floor(cube + 0.5);
  vec3 miss = abs(near - cube);
  if (miss.x > miss.y && miss.x > miss.z) near.x = -near.y - near.z;
  else if (miss.y > miss.z) near.y = -near.x - near.z;
  vec2 rest = grid - near.xy;
  vec2 way = vec2(rest.x + rest.y * 0.5, rest.y * 0.8660254);
  vec3 sides = abs(vec3(way.x, dot(way, vec2(0.5, 0.8660254)), dot(way, vec2(0.5, -0.8660254))));
  return vec3(near.xy, 0.5 - max(sides.x, max(sides.y, sides.z)));
}

/**
 * The middle of the comb around a place, so that all of a comb shows one number. Only within a pixel
 * of its edge it slides over to the next one, which keeps the edges smooth. The pixel is measured in
 * steps of the grid. If it is as large as a comb, all of them melt into each other.
 */
vec2 settle(vec2 grid, float wide) {
  vec3 comb = findComb(grid);
  vec2 rest = grid - comb.xy;
  vec2 way = vec2(rest.x + rest.y * 0.5, rest.y * 0.8660254);
  vec3 along = vec3(way.x, dot(way, vec2(0.5, 0.8660254)), dot(way, vec2(0.5, -0.8660254)));
  vec3 far = abs(along);
  vec2 next = far.x > max(far.y, far.z)
    ? vec2(sign(along.x), 0.0)
    : far.y > far.z ? vec2(0.0, sign(along.y)) : vec2(1.0, -1.0) * sign(along.z);
  vec2 settled = comb.xy + next * 0.5 * clamp(1.0 - 2.0 * comb.z / max(1e-4, wide), 0.0, 1.0);
  return mix(settled, grid, smoothstep(0.45, 0.9, wide));
}
`;

/**
 * The ball without its past needs only half of all this. The card translates it in half the time, so
 * a closed ball can be seen while the one that can be opened is still on its way.
 */
export const createBallFragment = (canOpen: boolean): string => `#version 300 es
${canOpen ? "#define OPENING" : ""}
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
precision highp usampler2D;
in vec2 corner;
out vec4 color;

uniform vec3 eye;
uniform vec3 forward;
uniform mat3 rays;
uniform mat3 toCamera;
/** Near and far of the matrix with which the wires are drawn. */
uniform vec2 depthRange;
/** Size of a pixel of the film at a distance of 1. */
uniform float pixel;
uniform float share;
/** How far the ball has grown. The training has lastLayer + 1 moments, lastMoment is the last known. */
uniform float reach;
uniform float lastLayer;
uniform float lastMoment;
/** How many looks go into the depth of the glass, and whether edges get four instead of one. */
uniform int looks;
uniform bool isFine;
/** How strongly the digit shines in the hollow, and whether the windows answer to it. */
uniform float lamp;
uniform float hasAnswer;
/** Radii of a few steps of the training, as rings in the cut. */
uniform vec4 rings;

/** The patterns, one layer for each kept moment and one tile for each window. */
uniform sampler2DArray life;
/** The cell in a direction. */
uniform usampler2D map;
/** For every cell: right and 1 / radius, then up, then its direction. */
uniform sampler2D cells;
/**
 * For every cell: how brightly it glows, how much of it is switched off, whether it is chosen, and
 * how much of an error belongs to it. For an answer the last one says that it would have been right.
 */
uniform sampler2D states;
/** What one learning step changes, in the same tiles as the patterns, and how much of it is shown. */
uniform sampler2D change;
uniform float changed;
/** How far every place is from the line of a digit, for all ten side by side. */
uniform sampler2D signs;
/** Place and radius of the digit in the hollow, which the polished faces reflect. */
uniform vec4 lampPlace;

const float day = 0.0;
const float PI = 3.14159265;
const vec3 COOL = vec3(0.16, 0.66, 0.92);
const vec3 WARM = vec3(1.0, 0.58, 0.22);
const vec2 SHIFTS[4] = vec2[4](vec2(-0.125, -0.375), vec2(0.375, -0.125), vec2(-0.375, 0.125), vec2(0.125, 0.375));
${CUT}
${STUDIO}

struct Pane {
  int cell;
  /** In radii of the pane, right and up. */
  vec2 place;
  float middle;
  vec3 aside;
  /** Radius of the pane, seen from the middle of the ball. */
  float size;
};

Pane findPane(vec3 direction) {
  vec2 at = vec2(fract(atan(direction.x, direction.z) / (2.0 * PI)), acos(clamp(direction.y, -1.0, 1.0)) / PI);
  ivec2 size = ivec2(${MAP_WIDTH}, ${MAP_HEIGHT});
  int cell = int(texelFetch(map, min(ivec2(at * vec2(size)), size - 1), 0).r);
  vec4 right = texelFetch(cells, ivec2(0, cell), 0);
  vec3 up = texelFetch(cells, ivec2(1, cell), 0).xyz;
  vec2 place = vec2(dot(direction, right.xyz), dot(direction, up)) * right.w;
  return Pane(cell, place, length(place), right.xyz * place.x + up * place.y, 1.0 / right.w);
}
${GRID}
/** Where a number lies in the picture of all patterns. */
vec2 toSheet(int window, vec2 grid) {
  vec2 tile = vec2(window % ${TILES_ACROSS}, window / ${TILES_ACROSS}) * ${TILE}.0;
  return (tile + clamp(grid + ${MIDDLE}, 0.5, ${TILE}.0 - 0.5)) / vec2(textureSize(life, 0).xy);
}

/** The strength of a number, from -1.2 to 1.2, at a moment between two that are kept. */
float readNumber(int window, vec2 grid, float moment) {
  vec2 place = toSheet(window, grid);
  float before = clamp(floor(moment), 0.0, lastMoment);
  float after = min(before + 1.0, lastMoment);
  float one = textureLod(life, vec3(place, before), 0.0).r;
  float other = textureLod(life, vec3(place, after), 0.0).r;
  return mix(one, other, clamp(moment - before, 0.0, 1.0)) * 1.2;
}

float toMoment(float radius) {
  return clamp((radius - ${CORE}) / ${(1 - CORE_RADIUS).toFixed(2)}, 0.0, 1.0) * lastLayer;
}

struct Hit {
  /** 0 nothing, 1 the outside, 2 a face of the cut, 3 the wall of the hollow. */
  int kind;
  float way;
  vec3 place;
  vec3 normal;
};
const Hit NOTHING = Hit(0, 0.0, vec3(0.0), vec3(0.0));

/** Where a look first meets glass. */
Hit trace(vec3 look) {
  float middle = -dot(eye, look);
  float miss = dot(eye, eye) - middle * middle;
  float inside = reach * reach - miss;
  if (inside <= 0.0) return NOTHING;
  float depth = sqrt(inside);
  vec3 place = eye + look * (middle - depth);
#ifndef OPENING
  return Hit(1, middle - depth, place, place / reach);
#else
  if (!isOpen(place)) return Hit(1, middle - depth, place, place / reach);
  // Three planes through the middle bound the opening, so every thread is cut lengthwise.
  float hollow = ${CORE_SQUARE} - miss;
  float beyond = hollow > 0.0 ? middle + sqrt(hollow) : 0.0;
  // How far it is to each of the three faces, or endless if it is seen from behind.
  vec3 towards = vec3(dot(look, faces[0]), dot(look, faces[1]), dot(look, faces[2]));
  vec3 heights = vec3(dot(eye, faces[0]), dot(eye, faces[1]), dot(eye, faces[2]));
  vec3 ways = mix(vec3(1e9), -heights / min(towards, vec3(-1e-6)), lessThan(towards, vec3(0.0)));
  float first = min(ways.x, min(ways.y, ways.z));
  vec3 normal = first == ways.x ? faces[0] : first == ways.y ? faces[1] : faces[2];
  place = eye + look * first;
  bool isInHollow = dot(place, place) < ${CORE_SQUARE} && first < beyond;
  if (isInHollow) {
    place = eye + look * beyond;
    // Whoever looks across the opening leaves the hollow without having met anything.
    if (isOpen(place)) return NOTHING;
    return Hit(3, beyond, place, -place / ${CORE});
  }
  if (first > middle + depth) return NOTHING;
  return Hit(2, first, place, normal);
#endif
}

/** Light of a number. Young ones are violet and faint, finished ones bright and cool. */
vec3 paint(float strength, float age) {
  float light = pow(min(1.5, 1.7 * max(0.0, strength)), 1.35);
  vec3 tone = mix(vec3(0.24, 0.25, 0.95), COOL, smoothstep(0.08, 0.60, age));
  return tone * light * mix(0.62, 1.0, smoothstep(0.0, 0.6, age)) + vec3(0.34, 0.40, 0.32) * light * light * light * 0.4;
}

/** How far one can look into the glass, less than two threads wide, and how dense a thread is. */
const float DEPTH = 0.020;
const float DENSITY = 165.0;

/**
 * Looks into the glass. Every number is a thread that runs from the hollow to the surface, and shines
 * as strongly as it was at that moment of the training.
 */
vec3 lookInto(vec3 start, vec3 way, float across, float chosen) {
  float stride = DEPTH / float(looks);
  vec3 light = vec3(0.0);
  float open = 1.0;
  // A ball that has only begun to grow is as thin as its first moment, and shows that one.
  float ground = min(${CORE}, reach - DEPTH);
  for (int index = 0; index < looks; index += 1) {
    vec3 place = start + way * (float(index) + 0.3) * stride;
    float radius = length(place);
    if (radius < ground || radius > reach || isOpen(place)) break;
    Pane pane = findPane(place / radius);
    float inside = pane.cell < 12 ? 0.0 : smoothstep(1.0, 0.94, pane.middle);
    float moment = toMoment(radius);
    float strength = 0.0;
    float growth = 0.0;
    float gap = 1.0;
    if (inside > 0.0) {
      vec2 grid = toGrid(pane.place);
      float edge = findComb(grid).z;
      // As soon as the threads are too thin to be seen one by one they melt into each other.
      float wide = across / (radius * pane.size * ${(PANE_FILL * RETINA_PITCH).toFixed(6)});
      grid = settle(grid, wide);
      strength = readNumber(pane.cell - 12, grid, moment);
      if (changed > 0.0) {
        float delta = textureLod(change, toSheet(pane.cell - 12, grid), 0.0).r * 1.2 * changed;
        growth = max(0.0, delta);
        strength += min(0.0, delta);
      }
      gap = mix(1.0, smoothstep(0.0, 0.05 + wide, edge), 0.75 * smoothstep(0.30, 0.10, wide));
      if (strength > 0.0) strength *= gap;
      growth *= gap;
    }
    float shine = max(0.0, strength) * inside;
    float cover = 1.0 - exp(-(0.02 + shine) * DENSITY * stride);
    vec3 glass = mix(vec3(0.0022, 0.0040, 0.0085), vec3(0.0045, 0.0140, 0.0270), inside) / float(looks);
    // In a chosen window the numbers around nothing are lighter, so that dark ones stand out from them.
    glass *= (1.0 + 1.6 * chosen) * mix(1.0, gap, 0.7) * (1.0 - 0.92 * min(1.0, max(0.0, -strength) * inside * 1.8));
    light += open * (cover * 1.7 * paint(shine, moment / lastLayer) + glass);
    // What grows is warm, because a human has said what would have been right.
    float grown = 1.0 - exp(-growth * DENSITY * 1.6 * stride);
    light += open * grown * WARM * (0.35 + 2.6 * growth);
    open *= (1.0 - cover) * (1.0 - grown);
  }
  return light;
}

#ifdef OPENING
/**
 * A face of the cut, polished so thin that it shows every thread and every kept moment. A segment
 * between two fine lines is one window: its noise in the beginning lies inside, its pattern outside.
 * The widths are those of a pixel across the threads and along them.
 */
vec3 cutThrough(vec3 place, vec3 normal, float across, float along) {
  float radius = length(place);
  vec3 direction = place / radius;
  Pane pane = findPane(direction);
  float moment = toMoment(radius);
  float age = moment / lastLayer;
  // Every kept moment is a layer of its own, like the years of a tree.
  float layer = along / ${(1 - CORE_RADIUS).toFixed(2)} * lastLayer;
  float soft = clamp(layer * 0.75, 0.04, 0.5);
  float rest = fract(moment);
  float now = floor(moment) + smoothstep(0.5 - soft, 0.5 + soft, rest);
  float grain = smoothstep(0.42, 0.16, layer);
  float seam = grain * smoothstep(0.5 * soft + 0.10, 0.0, abs(rest - 0.5));

  vec3 glass = mix(vec3(0.0130, 0.0085, 0.0330), vec3(0.0045, 0.0145, 0.0360), smoothstep(0.02, 0.40, age));
  glass = mix(glass, vec3(0.0030, 0.0215, 0.0330), smoothstep(0.35, 0.95, age));
  bool isWindow = pane.cell > 11;
  // How quickly the way to the middle of the pane grows from one pixel to the next.
  vec3 sideways = cross(normal, direction);
  float slope = abs(dot(pane.aside, sideways)) / max(1e-4, pane.middle) / (pane.size * radius);
  float blur = max(1e-4, slope * across);
  float inside = isWindow ? smoothstep(0.975 + blur, 0.975 - blur, pane.middle) : 0.0;
  vec3 light = glass * (isWindow ? 0.55 : 0.42);
  if (inside > 0.0) {
    float wide = across / (radius * pane.size * ${(PANE_FILL * RETINA_PITCH).toFixed(6)});
    float strength = readNumber(pane.cell - 12, settle(toGrid(pane.place), wide), now);
    vec3 lit = glass * (1.0 - 0.8 * min(1.0, max(0.0, -strength) * 1.5)) + paint(strength, age) * mix(1.5, 1.05, smoothstep(0.1, 0.5, age));
    light = mix(light, lit, inside);
  }
  light *= 1.0 - 0.22 * seam;
  // The edge of a window, cut along its whole life. It goes on as the ring on the outside.
  float edge = isWindow ? smoothstep(2.0 * blur, 0.4 * blur, abs(pane.middle - 0.975)) : 0.0;
  light += vec3(0.045, 0.105, 0.140) * edge * mix(0.35, 1.0, smoothstep(0.05, 0.7, age));
  return light;
}

/** The digit in the hollow, as a soft light in the polish of the faces. */
float findLamp(vec3 place, vec3 way) {
  vec3 from = toCamera * (place - lampPlace.xyz);
  vec3 to = toCamera * way;
  float reached = -from.z / to.z;
  vec2 at = (from.xy + to.xy * reached) / lampPlace.w;
  return reached > 0.0 ? exp(-1.6 * dot(at, at)) : 0.0;
}

/** The three faces: what they show, and what they mirror like stone that was polished for long. */
vec3 shadeFace(Hit hit, vec3 look) {
  float footprint = hit.way * pixel;
  float radius = length(hit.place);
  vec3 direction = hit.place / radius;
  vec3 sideways = cross(hit.normal, direction);
  float across = footprint / sqrt(max(0.02, 1.0 - pow(dot(sideways, look), 2.0)));
  float along = footprint / sqrt(max(0.02, 1.0 - pow(dot(direction, look), 2.0)));
  // What the polish mirrors: another face, or the studio.
  vec3 back = reflect(look, hit.normal);
  vec3 towards = vec3(dot(back, faces[0]), dot(back, faces[1]), dot(back, faces[2]));
  vec3 heights = vec3(dot(hit.place, faces[0]), dot(hit.place, faces[1]), dot(hit.place, faces[2]));
  vec3 ways = mix(vec3(9.0), heights / max(-towards, vec3(1e-3)), lessThan(towards, vec3(-1e-3)));
  // Its own face lies at no distance at all.
  ways = mix(vec3(9.0), ways, greaterThan(ways, vec3(1e-3)));
  float ends = min(ways.x, min(ways.y, ways.z));
  vec3 mirroredFace = ends == ways.x ? faces[0] : ends == ways.y ? faces[1] : faces[2];
  vec3 other = hit.place + back * ends;
  float where = length(other);
  bool isMirroring = ends < 9.0 && where < reach;

  // First the face itself, then what it mirrors. Then the same threads once more, deeper below the
  // polish and out of focus.
  vec3 light = vec3(0.0);
  vec3 seen = vec3(0.0);
  vec3 inwards = refract(look, hit.normal, 1.0 / 1.5);
  int depths = max(1, looks / 3);
  for (int index = 0; index < depths + 2; index += 1) {
    if (index == 1 && !isMirroring) continue;
    float deep = float(index - 1);
    vec3 place = index == 1 ? other : index == 0 ? hit.place : hit.place + inwards * deep * 0.10 / float(depths);
    vec2 wide = index == 0 ? vec2(across, along) : index == 1 ? vec2(across, along) * 2.0 : max(vec2(across, along), vec2(0.022, 0.020));
    vec3 found = cutThrough(place, index == 1 ? mirroredFace : hit.normal, wide.x, wide.y);
    if (index == 1) seen = found * smoothstep(${(CORE_RADIUS * 0.7).toFixed(2)}, ${(CORE_RADIUS * 1.25).toFixed(2)}, where) * smoothstep(reach, reach * 0.9, where);
    else light += found * (index == 0 ? 0.88 : 0.26 / float(depths));
  }

  // A few steps of the training as rings, and the warm light that creeps from the hollow.
  vec4 near = smoothstep(vec4(1.6), vec4(0.4), abs(rings - radius) / max(0.0011, along));
  light += vec3(0.045, 0.085, 0.105) * dot(near, vec4(1.0));
  light += WARM * lamp * 0.085 * exp(-(radius - ${CORE}) * 17.0);

  // Where two faces meet it gets dark, and in the very corner a fine edge catches the light.
  vec3 away = vec3(dot(hit.place, faces[0]), dot(hit.place, faces[1]), dot(hit.place, faces[2]));
  away += step(vec3(0.999), vec3(dot(hit.normal, faces[0]), dot(hit.normal, faces[1]), dot(hit.normal, faces[2]))) * 9.0;
  float corner = min(away.x, min(away.y, away.z));
  light *= 1.0 - 0.62 * exp(-corner * 13.0);

  seen += WARM * lamp * 0.9 * findLamp(hit.place, back);
  float facing = max(0.0, -dot(look, hit.normal));
  // The night of the studio, which is nearly even, so a tone is enough.
  if (!isMirroring) seen += vec3(0.020, 0.040, 0.064);
  light += seen * (0.05 + 0.95 * pow(1.0 - facing, 3.6));

  light += vec3(0.16, 0.30, 0.38) * smoothstep(1.5, 0.3, corner / max(0.0011, footprint)) * 0.35;
  // Ground edges catch the light: along the surface and around the hollow.
  float rim = min(reach - radius, radius - ${CORE}) / max(0.0014, along);
  light += vec3(0.30, 0.56, 0.70) * smoothstep(2.2, 0.6, rim);
  return light;
}

#endif

/** A plate with the sign of a digit. The two poles carry none. */
vec3 shadeAnswer(Pane pane, float glow, float blur) {
  vec3 light = vec3(0.0030, 0.0050, 0.0090);
  if (pane.cell > 0 && pane.cell < 11) {
    vec2 at = clamp(pane.place * vec2(0.56, -0.56) + 0.5, 0.01, 0.99);
    float near = textureLod(signs, vec2((float(pane.cell - 1) + at.x) / 10.0, at.y), 0.0).r;
    float line = smoothstep(0.5 - blur * 0.8, 0.5 + blur * 0.8, near);
    vec3 lit = mix(vec3(1.0, 0.50, 0.15) * 1.6, vec3(1.0, 0.74, 0.42) * 3.0, smoothstep(0.5, 0.62, near));
    light += mix(vec3(0.16, 0.24, 0.30), lit, glow) * line;
    light += WARM * pow(near * 2.0, 3.0) * (1.0 - line) * glow * 0.30;
  }
  return light;
}

#ifdef OPENING
/** The wall behind the digit: every window as it was before the first step. */
vec3 shadeHollow(Pane pane, vec3 direction) {
  float inside = pane.cell < 12 ? 0.0 : smoothstep(1.0, 0.92, pane.middle);
  vec3 comb = findComb(toGrid(pane.place));
  float strength = inside > 0.0 ? readNumber(pane.cell - 12, comb.xy, 0.0) : 0.0;
  vec3 light = vec3(0.0022, 0.0036, 0.0075) + paint(strength * 0.9, 0.0) * inside * 0.45 * smoothstep(0.0, 0.12, comb.z);
  // The digit is a flat lamp, so the wall is brightest right behind it.
  float facing = abs(dot(direction, forward));
  return light + WARM * lamp * (0.006 + 0.050 * pow(facing, 5.0)) * mix(0.35, 1.0, inside);
}
#endif

vec3 shade(Hit hit, vec3 look) {
#ifdef OPENING
  if (hit.kind == 2) return shadeFace(hit, look);
#endif
  float footprint = hit.way * pixel;
  float radius = length(hit.place);
  vec3 direction = hit.place / radius;
  Pane pane = findPane(direction);
#ifdef OPENING
  if (hit.kind == 3) return shadeHollow(pane, direction);
#endif
  // Half a pixel, measured in radii of a pane. Towards the rim of the ball it covers more and more of
  // the glass in the direction of the look, and without this the rings there would break into dots.
  float tilt = max(0.02, abs(dot(look, hit.normal)));
  float along = dot(pane.aside, look) / (max(1e-4, length(pane.aside)) * sqrt(max(1e-4, 1.0 - tilt * tilt)));
  float blur = footprint * 4.0 * sqrt(1.0 + min(1.0, along * along) * (1.0 / (tilt * tilt) - 1.0));
  bool isWindow = pane.cell > 11;
  float inside = smoothstep(1.0 + blur, 1.0 - blur, pane.middle);
  vec4 state = texelFetch(states, ivec2(pane.cell, 0), 0);

  vec3 light = vec3(0.0022, 0.0036, 0.0060);
  float bend = 0.5 * smoothstep(1.07, 1.0, pane.middle);
  if (isWindow && inside > 0.0) {
    // Windows are domed like lenses.
    vec3 dome = normalize(direction + pane.aside * 0.36);
    vec3 pattern = lookInto(hit.place, refract(look, dome, 1.0 / 1.5), footprint * sqrt(1.0 / tilt), state.z);
    // What the window finds of its pattern in the digit is what glows.
    float glow = state.x;
    float grey = dot(pattern, vec3(0.25, 0.45, 0.30));
    vec3 warm = WARM * (grey * (0.45 + 2.3 * glow) + 0.034 * glow * glow);
    // Either cool or warm, because half of both would be grey.
    pattern = mix(pattern * (1.0 - 0.5 * hasAnswer * (1.0 - state.z)), warm, smoothstep(0.03, 0.16, glow));
    light = mix(light, pattern * (1.0 - state.y * 0.97), inside);
    bend = mix(bend, 0.36, inside);
  } else if (!isWindow) {
    light = mix(light, shadeAnswer(pane, state.x, blur), inside);
    bend = mix(bend, -0.10, inside);
  }
  // A fine ring of metal holds every pane.
  float wide = clamp(footprint * 9.0, 0.006, 0.022);
  float ring = smoothstep(wide + blur, max(0.0, wide - blur), abs(pane.middle - 0.975)) * min(1.0, wide / blur);
  vec3 metal = mix(vec3(0.040, 0.085, 0.115), WARM * (0.08 + 0.5 * state.x), smoothstep(0.03, 0.16, state.x));
  metal = mix(metal * (1.0 - 0.8 * state.y), WARM * 1.1, state.w);
  light += mix(metal, vec3(0.75, 0.85, 0.90), state.z) * ring;
  // The right answer gets a halo, so that it is found before anybody has read a word.
  if (!isWindow) light += WARM * state.w * 0.30 * exp(-abs(pane.middle - 1.0) * 14.0);
  vec3 normal = normalize(direction + pane.aside * bend);
  float glass = isWindow ? inside : 0.0;
  // Whoever looks at a single window wants its numbers, not the lamps in it.
  float gloss = mix(0.24, 0.50, glass) * (1.0 - 0.8 * state.z);

  // The lamps of the studio stand still beside the camera while the ball turns.
  float facing = max(0.0, -dot(look, normal));
  float mirrored = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  return light + studio(toCamera * reflect(look, normal), mix(0.26, 0.17, glass)) * mirrored * gloss;
}

/** As the graphics card counts it, so that wires can pass behind the ball. */
float toDepth(float away) {
  return clamp(depthRange.y / (depthRange.y - depthRange.x) * (1.0 - depthRange.x / away), 0.0, 1.0);
}

void main() {
  vec3 look = normalize(rays * vec3(corner, 1.0));
  vec3 across = dFdx(look);
  vec3 upwards = dFdy(look);
  // Where something ends within a pixel, four looks instead of one make a smooth edge.
  Hit middle = NOTHING;
  bool isEdge = false;
  for (int index = 0; index < (isFine ? 5 : 1) && !isEdge; index += 1) {
    vec2 shift = index == 0 ? vec2(0.0) : SHIFTS[index - 1];
    Hit hit = trace(normalize(look + across * shift.x + upwards * shift.y));
    if (index == 0) middle = hit;
    else isEdge = hit.kind != middle.kind || (hit.kind == 2 && dot(hit.normal, middle.normal) < 0.9);
  }
  int count = isEdge ? 4 : 1;
  vec3 light = vec3(0.0);
  float cover = 0.0;
  for (int index = 0; index < count; index += 1) {
    vec2 shift = isEdge ? SHIFTS[index] : vec2(0.0);
    vec3 view = normalize(look + across * shift.x + upwards * shift.y);
    Hit hit = trace(view);
    if (hit.kind == 0) continue;
    light += shade(hit, view);
    cover += 1.0;
  }
  light /= float(count);
  cover /= float(count);
  color = vec4(light * share, cover * share);
  gl_FragDepth = middle.kind > 0 ? toDepth(middle.way * dot(look, forward)) : 1.0;
}`;

/** Golden threads over the glass, from the rim of a window to the rim of an answer. */
export const WIRE_VERTEX = `#version 300 es
precision highp float;
in vec2 corner;
in vec4 from;
in vec4 to;
in vec2 state;
uniform mat4 matrix;
uniform vec3 eye;
uniform float reach;
uniform float pixel;
out vec3 place;
out float side;
out float along;
out float thin;
out vec2 strength;
const float WIDTH = 0.0052;
void main() {
  float angle = acos(clamp(dot(from.xyz, to.xyz), -1.0, 1.0));
  float start = asin(from.w) * 0.97;
  float end = angle - asin(to.w) * 0.97;
  float at = mix(start, end, corner.x);
  vec3 direction = (from.xyz * sin(angle - at) + to.xyz * sin(at)) / sin(angle);
  vec3 ahead = normalize(cross(cross(from.xyz, to.xyz), direction));
  // Long wires rise higher, so they pass over the short ones.
  float lift = 0.005 + 0.05 * angle * corner.x * (1.0 - corner.x);
  place = direction * (reach + lift);
  vec3 aside = normalize(cross(ahead, eye - place));
  float least = pixel * length(eye - place) * 1.3;
  float wide = max(WIDTH, least);
  thin = WIDTH / wide;
  side = corner.y;
  along = corner.x;
  // Threads on the far side of the ball would only stand out as loops around its edge.
  float facing = dot(direction, normalize(eye - place));
  strength = state * smoothstep(0.02, 0.22, facing);
  // Near a window its numbers matter, and a wire of others across it would only be in the way.
  strength *= mix(0.15, 1.0, smoothstep(0.6, 1.5, length(eye - place)));
  gl_Position = matrix * vec4(place + aside * corner.y * wide, 1.0);
}`;

export const WIRE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 place;
in float side;
in float along;
in float thin;
in vec2 strength;
out vec4 color;
uniform float share;
/** How far the light has come, from 0 at the window to 1 at the answer. */
uniform float front;
/** The same for the correction, which runs the other way. Below 0 there is none. */
uniform float back;
${CUT}
void main() {
  if (isOpen(place)) discard;
  float profile = exp(-side * side * 4.0) * thin * smoothstep(0.0, 0.03, along) * smoothstep(1.0, 0.97, along);
  float lit = smoothstep(front + 0.02, front - 0.10, along);
  if (back >= 0.0) {
    float behind = back - (1.0 - along);
    lit = 1.6 * smoothstep(-0.02, 0.04, behind) * exp(-max(0.0, behind) * 3.2);
  }
  vec3 light = vec3(0.05, 0.14, 0.18) * strength.x * 0.5 + vec3(1.0, 0.62, 0.26) * strength.y * lit * 2.2;
  color = vec4(light * profile * share, 0.0);
}`;

/** The digit itself: 301 small lamps that face the visitor. */
export const DIGIT_VERTEX = `#version 300 es
precision highp float;
uniform mat4 matrix;
uniform vec3 right;
uniform vec3 up;
uniform vec3 middle;
uniform float size;
out vec2 place;
void main() {
  place = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  gl_Position = matrix * vec4(middle + (right * place.x + up * place.y) * size, 1.0);
}`;

export const DIGIT_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 place;
out vec4 color;
uniform sampler2D picture;
uniform float share;
uniform float footprint;
${GRID}
void main() {
  if (length(place) > 1.0) discard;
  vec3 comb = findComb(toGrid(place));
  float light = texelFetch(picture, ivec2(comb.xy + ${MIDDLE}), 0).r;
  float blur = footprint / ${(PANE_FILL * RETINA_PITCH).toFixed(6)};
  float lamp = smoothstep(0.05 - blur * 0.5, 0.05 + blur, comb.z);
  float heart = smoothstep(0.0, 0.45, comb.z);
  vec3 warm = mix(vec3(1.0, 0.52, 0.17), vec3(1.0, 0.80, 0.52), heart * light);
  color = vec4(warm * (light * light * (1.4 + 1.9 * heart) + 0.006) * lamp * share, 0.0);
}`;

/** All ten plates with a digit are equally large. */
const PLATE = (CELLS[getAnswerCell(0)]?.radius ?? 0).toFixed(5);

/** Ten slender tubes of light at the answers, as high as the share that the network gets right. */
export const COLUMN_VERTEX = `#version 300 es
precision highp float;
/** Along the tube from 0 to 1, and to its two sides. */
in vec2 corner;
/** Direction of the answer, and the height of the tube from 0 to 1. */
in vec4 foot;
/** Whether this would have been the right answer, and whether it is only the measure behind a tube. */
in vec2 state;
uniform mat4 matrix;
uniform vec3 eye;
uniform float reach;
uniform float tall;
uniform float pixel;
out vec2 place;
out float height;
out float thick;
out vec2 kind;
const float GLOW = 0.050;
void main() {
  vec3 up = foot.xyz;
  // It stands on that side of the plate that is farther from the eye, so it never hides the digit.
  vec3 look = normalize(eye - up * reach);
  float facing = dot(up, look);
  vec3 outwards = up * facing - look;
  outwards /= max(0.3, length(outwards));
  outwards *= smoothstep(-0.15, 0.15, facing) * 2.0 - 1.0;
  vec3 stand = normalize(up + outwards * ${PLATE} * 1.10) * reach;
  height = tall * foot.w;
  float along = mix(-GLOW, height + GLOW, corner.x);
  vec3 middle = stand + up * along;
  vec3 aside = normalize(cross(up, eye - middle));
  thick = max(state.y > 0.5 ? 0.0028 : 0.0085, pixel * length(eye - middle) * 0.9);
  place = vec2(corner.y * GLOW, along);
  kind = state;
  gl_Position = matrix * vec4(middle + aside * place.x, 1.0);
}`;

export const COLUMN_FRAGMENT = `#version 300 es
precision highp float;
in vec2 place;
in float height;
in float thick;
in vec2 kind;
out vec4 color;
uniform float share;
void main() {
  // How far it is to the line in the middle of the tube, which has round ends.
  float away = length(vec2(place.x, place.y - clamp(place.y, 0.0, height)));
  float core = smoothstep(thick, thick * 0.55, away);
  if (kind.y > 0.5) {
    // The measure: a thread as high as a full tube, with a mark at its end.
    float mark = smoothstep(0.0075, 0.0050, length(vec2(place.x, place.y - height)));
    color = vec4(vec3(0.10, 0.24, 0.30) * max(core * 0.45, mark) * share, 0.0);
    return;
  }
  float upwards = clamp(place.y / max(0.02, height), 0.0, 1.0);
  vec3 tone = mix(vec3(0.16, 0.66, 0.92), vec3(1.0, 0.58, 0.22), kind.x);
  float glow = exp(-away * 85.0) * smoothstep(0.050, 0.030, away);
  vec3 heart = mix(tone, vec3(0.90, 0.97, 1.0), 0.35 + 0.35 * upwards);
  float isThere = smoothstep(0.0, 0.03, height);
  color = vec4((heart * core * mix(0.9, 1.9, upwards) + tone * glow * 0.42) * isThere * share, 0.0);
}`;
