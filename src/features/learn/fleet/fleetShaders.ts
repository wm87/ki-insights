/** The fields lie in a texture with so many in a row, because every shader looks some of them up. */
export const ROW = 128;

/** Of the glass. The lights of the land and the water lie a little above it. */
const GLASS = 0.992;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const LOOK = `
uniform sampler2D places;
uniform mat4 matrix;
uniform vec3 eye;
uniform vec3 right;
uniform vec3 up;
/** Half a pixel at a distance of 1. */
uniform float pixel;
/** How much of the whole scene is there, and how much light it has. */
uniform float share;
uniform float light;
uniform float seconds;

vec3 look(float field) {
  int index = int(field + 0.5);
  return texelFetch(places, ivec2(index % ${ROW}, index / ${ROW}), 0).xyz;
}

/** The far side of the ball shimmers through its glass, but only a little. */
float getClearness(vec3 place) {
  vec3 way = place - eye;
  float far = length(way);
  float middle = -dot(eye, way / far);
  float deep = ${GLASS} * ${GLASS} - dot(eye, eye) + middle * middle;
  if (deep <= 0.0) return 1.0;
  float chord = sqrt(deep);
  float isBehind = smoothstep(-0.02, 0.05, far - middle);
  return mix(1.0, 0.075 * smoothstep(0.05, 0.6, chord), isBehind);
}

/** From the middle of one side around the corner to the middle of the other side. */
vec3 bend(vec3 before, vec3 corner, vec3 after, float at) {
  float back = 1.0 - at;
  return before * (0.5 * back * back) + corner * (0.5 + at * back) + after * (0.5 * at * at);
}
/** Where such a curve leads to. */
vec3 lead(vec3 before, vec3 corner, vec3 after, float at) {
  return (corner - before) * (1.0 - at) + (after - corner) * at;
}
`;

/** A ribbon that always shows its broad side and is never thinner than a pixel. */
const RIBBON = `
float getEnd(int corner) {
  return corner == 1 || corner == 2 || corner == 4 ? 1.0 : 0.0;
}
float getSide(int corner) {
  return corner == 0 || corner == 1 || corner == 3 ? -1.0 : 1.0;
}
/** Answers how much light is left, if the ribbon should be thinner than a pixel. */
float drawRibbon(vec3 place, vec3 way, float side, float radius) {
  float least = pixel * length(place - eye) * 1.5;
  float wide = max(radius, least);
  vec3 across = normalize(cross(way + vec3(1e-7, 2e-7, 0.0), place - eye));
  gl_Position = matrix * vec4(place + across * side * wide, 1.0);
  return radius / wide;
}
`;

/** Light runs along every stream towards the goal, as fast as the ships. */
const FLOW = `
float getFlow(float kilometres, float seconds) {
  float way = kilometres + seconds * 733.0;
  float quick = 0.5 + 0.5 * sin(way * 0.0101);
  float slow = 0.5 + 0.5 * sin(way * 0.00287);
  return quick * quick * quick * (0.35 + 0.65 * slow);
}
`;

/** So many straight pieces make one stretch of a stream. */
export const STRETCH_PARTS = 6;

export const STREAMS = {
  vertex: `${HEAD}${LOOK}${RIBBON}
/** It comes from the first field, bends around the second and leaves for the third. */
in vec3 fields;
/** Kilometres that are left at both ends. */
in vec2 left;
/** How much of the sea it carries at both ends, from 0 to 1. */
in vec2 strength;
/** 0 for the stream itself, 1 for the light around a great one. */
uniform float isHalo;
uniform float parts;
out float across;
out float kilometres;
flat out float power;
out vec3 glow;
void main() {
  power = max(strength.x, strength.y);
  if (power < 0.004 || power < isHalo * 0.45) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 before = look(fields.x);
  vec3 corner = look(fields.y);
  vec3 after = look(fields.z);
  int index = gl_VertexID % 6;
  float at = (float(gl_VertexID / 6) + getEnd(index)) / parts;
  // An arm keeps its light until it has nearly reached the main stream.
  float own = mix(strength.x, strength.y, smoothstep(0.3, 1.0, at));
  vec3 place = normalize(bend(before, corner, after, at)) * (1.001 + 0.004 * own);
  across = getSide(index);
  // Every stream has its own rhythm, but neighbours nearly the same one.
  kilometres = mix(left.x, left.y, at) + 900.0 * dot(sin(place * 4.7), vec3(1.0));
  float radius = 0.0008 + 0.0068 * own * own * own;
  radius = mix(radius, 0.012 + 0.030 * own * own, isHalo);
  float thin = drawRibbon(place, lead(before, corner, after, at), across, radius);
  float bright = 0.04 + 2.1 * pow(own, 2.5);
  bright = mix(bright, 0.085 * smoothstep(0.45, 1.0, own), isHalo);
  bright *= thin * min(1.0, own * 12.0) * getClearness(place) * share * light;
  glow = mix(vec3(1.00, 0.46, 0.13), vec3(1.00, 0.62, 0.28), own) * bright;
}`,
  fragment: `${HEAD}${FLOW}
uniform float isHalo;
uniform float seconds;
in float across;
in float kilometres;
flat in float power;
in vec3 glow;
out vec4 color;
void main() {
  float far = across * across;
  float soft = (1.0 - far) * (1.0 - far);
  float flow = getFlow(kilometres, seconds);
  float alive = mix(0.55 + 1.25 * flow, 1.0, isHalo);
  // The middle of a great stream is white hot where its light is densest.
  vec3 hot = vec3(1.0, 0.86, 0.66) * smoothstep(0.55, 0.05, far) * power * power * (0.25 + 1.1 * flow);
  color = vec4(glow * soft * (alive + hot * (1.0 - isHalo)), 0.0);
}`,
} as const;

/** The land consists of nothing but points: the shores bright, everything inland small and quiet. */
export const LAND = {
  vertex: `${HEAD}${LOOK}
in vec3 place;
in float isCoast;
out vec2 spot;
flat out vec3 glow;
flat out vec3 core;
void main() {
  int corner = gl_VertexID % 6;
  spot = vec2(corner == 1 || corner == 2 || corner == 4 ? 1.0 : -1.0,
    corner == 2 || corner == 4 || corner == 5 ? 1.0 : -1.0);
  float radius = mix(0.0050, 0.0074, isCoast);
  float least = pixel * length(place - eye) * 2.4;
  float shown = max(radius, least);
  float weight = radius * radius / (shown * shown);
  // Points that are seen from the side lie close together, and would add up to a bright edge.
  float facing = abs(dot(place, normalize(eye - place)));
  float dim = light * 0.6 + 0.4;
  float clear = getClearness(place) * share * weight * dim * smoothstep(0.0, 0.35, facing + 0.12);
  glow = vec3(0.20, 0.62, 1.00) * mix(0.16, 0.50, isCoast) * clear;
  core = vec3(0.52, 0.86, 1.00) * mix(0.30, 1.05, isCoast) * clear;
  gl_Position = matrix * vec4(place + (right * spot.x + up * spot.y) * shown, 1.0);
}`,
  fragment: `${HEAD}
in vec2 spot;
flat in vec3 glow;
flat in vec3 core;
out vec4 color;
void main() {
  float far = dot(spot, spot);
  if (far > 1.0) discard;
  color = vec4(glow * (1.0 - far) * (1.0 - far) + core * smoothstep(0.30, 0.03, far), 0.0);
}`,
} as const;

/** Pieces of the wake behind a ship. */
export const WAKE_PARTS = 12;

/** A spark with a short wake. Lost ships are pale, and whoever knows the way has warm light. */
export const SHIPS = {
  vertex: `${HEAD}${LOOK}${RIBBON}
/** The last five fields. The ship is on the last stretch, "at" says how far. */
in vec4 fields;
in float field;
in float at;
in float bright;
in float warmth;
out vec2 spot;
flat out float isWake;
out vec3 glow;
vec3 sail(float way, out vec3 course) {
  float stretch = clamp(floor(way), 0.0, 2.0);
  float rest = clamp(way - stretch, 0.0, 1.0);
  vec3 before = look(stretch < 0.5 ? fields.x : stretch < 1.5 ? fields.y : fields.z);
  vec3 corner = look(stretch < 0.5 ? fields.y : stretch < 1.5 ? fields.z : fields.w);
  vec3 after = look(stretch < 0.5 ? fields.z : stretch < 1.5 ? fields.w : field);
  course = lead(before, corner, after, rest);
  return normalize(bend(before, corner, after, rest)) * 1.0065;
}
void main() {
  int index = gl_VertexID % 6;
  float now = 2.0 + at;
  isWake = gl_VertexID < ${WAKE_PARTS * 6} ? 1.0 : 0.0;
  vec3 course;
  vec3 tint = mix(vec3(0.46, 0.60, 0.80), vec3(1.00, 0.66, 0.32), warmth);
  if (isWake > 0.5) {
    float back = (float(gl_VertexID / 6) + getEnd(index)) / ${WAKE_PARTS}.0;
    vec3 place = sail(now - back * 1.7, course);
    spot = vec2(back, getSide(index));
    float thin = drawRibbon(place, course, spot.y, 0.0026 * (1.0 - 0.6 * back));
    glow = tint * thin * (1.0 - back) * (1.0 - back) * mix(0.35, 0.9, warmth) * getClearness(place);
  } else {
    vec3 place = sail(now, course);
    spot = vec2(getEnd(index) * 2.0 - 1.0, getSide(index));
    float radius = mix(0.0062, 0.0082, warmth);
    float shown = max(radius, pixel * length(place - eye) * 2.6);
    glow = tint * mix(0.9, 1.7, warmth) * getClearness(place) * radius * radius / (shown * shown);
    gl_Position = matrix * vec4(place + (right * spot.x + up * spot.y) * shown, 1.0);
  }
  glow *= bright * share * mix(light, 1.0, 0.25);
}`,
  fragment: `${HEAD}
in vec2 spot;
flat in float isWake;
in vec3 glow;
out vec4 color;
void main() {
  float far = isWake > 0.5 ? spot.y * spot.y : dot(spot, spot);
  if (far > 1.0) discard;
  float soft = (1.0 - far) * (1.0 - far);
  float core = smoothstep(0.25, 0.02, far) * (1.0 - isWake);
  color = vec4(glow * soft + (glow + vec3(0.35)) * dot(glow, vec3(0.5)) * core * 1.6, 0.0);
}`,
} as const;

/** One way in white light: the chosen one, the canal, or the ship that people steer. */
export const COURSE = {
  vertex: `${HEAD}${LOOK}${RIBBON}
/** Where a piece begins and ends, each with the kilometres since the start. */
in vec4 from;
in vec4 to;
uniform float radius;
out float across;
out float kilometres;
flat out float thin;
flat out float clear;
void main() {
  int index = gl_VertexID % 6;
  float end = getEnd(index);
  vec3 place = normalize(mix(from.xyz, to.xyz, end)) * 1.008;
  across = getSide(index);
  kilometres = mix(from.w, to.w, end);
  thin = drawRibbon(place, to.xyz - from.xyz, across, radius);
  clear = getClearness(place) * share;
}`,
  fragment: `${HEAD}
uniform vec3 tint;
uniform float seconds;
/** Up to where the way is there, and how far its light reaches back from there. In kilometres. */
uniform vec2 window;
/** How strongly light runs along it. */
uniform float pulse;
in float across;
in float kilometres;
flat in float thin;
flat in float clear;
out vec4 color;
void main() {
  float back = window.x - kilometres;
  if (back < 0.0) discard;
  float far = across * across;
  float wave = 0.5 + 0.5 * sin((kilometres - seconds * 733.0) * 0.0075);
  float light = mix(1.0, 0.45 + 1.3 * wave * wave * wave, pulse) * exp(-back / window.y);
  color = vec4(tint * light * thin * clear * ((1.0 - far) * (1.0 - far) + 0.8 * smoothstep(0.35, 0.0, far)), 0.0);
}`,
} as const;

/** One soft light that always faces the camera: the goal, the led ship, a place where two ways meet. */
export const BEACON = {
  vertex: `${HEAD}${LOOK}
uniform vec3 place;
uniform float radius;
out vec2 spot;
flat out float clear;
void main() {
  spot = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1.0 : -1.0,
    gl_VertexID == 2 || gl_VertexID == 4 || gl_VertexID == 5 ? 1.0 : -1.0);
  clear = getClearness(place) * share;
  gl_Position = matrix * vec4(place + (right * spot.x + up * spot.y) * radius, 1.0);
}`,
  fragment: `${HEAD}
uniform vec3 tint;
/** The share of the bright middle. */
uniform float core;
in vec2 spot;
flat in float clear;
out vec4 color;
void main() {
  float far = length(spot);
  if (far > 1.0) discard;
  float soft = pow(1.0 - far, 3.0) * 0.35;
  color = vec4(tint * clear * (soft + smoothstep(core, core * 0.4, far)), 0.0);
}`,
} as const;

/** The ball of dark glass and the air around it, for every pixel of the picture. */
export const BALL = {
  vertex: `${HEAD}
uniform mat3 rays;
out vec3 gaze;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gaze = rays * vec3(corner, 1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`,
  fragment: `${HEAD}
uniform vec3 eye;
uniform vec3 right;
uniform vec3 up;
uniform vec3 forward;
uniform float share;
uniform float light;
in vec3 gaze;
out vec4 color;
void main() {
  vec3 to = normalize(gaze);
  float middle = -dot(eye, to);
  float miss = sqrt(max(0.0, dot(eye, eye) - middle * middle));
  // The lamps stand beside the camera and not beside the ball, which turns in their light.
  vec3 key = normalize(right * -0.62 + up * 0.62 - forward * 0.48);
  vec3 nearest = normalize(eye + to * middle);
  float side = 0.12 + 0.88 * smoothstep(-0.6, 0.95, dot(nearest, key));
  float high = max(0.0, miss - ${GLASS});
  vec3 seen = (vec3(0.050, 0.150, 0.250) * exp(-high * 85.0) + vec3(0.006, 0.020, 0.040) * exp(-high * 9.0)) * side;
  float cover = 0.0;
  float deep = ${GLASS} * ${GLASS} - miss * miss;
  if (deep > 0.0 && middle > 0.0) {
    vec3 normal = (eye + to * (middle - sqrt(deep))) / ${GLASS};
    float facing = max(0.0, -dot(normal, to));
    float fresnel = pow(1.0 - facing, 3.6);
    float lit = max(0.0, dot(normal, key));
    vec3 glass = vec3(0.0030, 0.0090, 0.0200) + vec3(0.0050, 0.0200, 0.0460) * lit * lit;
    // What the lamp sends through the glass gathers on the other side.
    float gathered = pow(max(0.0, dot(normal, normalize(-key - forward * 1.1))), 5.0);
    glass += vec3(0.0040, 0.0210, 0.0440) * gathered;
    glass += vec3(0.0550, 0.1650, 0.2800) * fresnel * side;
    // A tall window in the studio, mirrored in the glass.
    vec3 mirrored = reflect(to, normal);
    vec2 pane = vec2(dot(mirrored, right) + 0.60, dot(mirrored, up) - 0.62);
    float shine = smoothstep(0.30, 0.06, abs(pane.x)) * smoothstep(0.34, 0.10, abs(pane.y));
    glass += vec3(0.0080, 0.0170, 0.0260) * shine * step(0.0, -dot(mirrored, forward));
    float edge = smoothstep(0.0, 0.012, deep);
    seen = mix(seen, glass, edge);
    cover = edge;
  }
  color = vec4(seen * mix(1.0, light, 0.35), cover) * share;
}`,
} as const;
