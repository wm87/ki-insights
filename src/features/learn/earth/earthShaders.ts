import { TRAIL_LENGTH } from "./earthFlat";

/** The places lie in a texture with so many in a row, because every shader looks some of them up. */
export const ROW = 128;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const LOOK = `
uniform sampler2D places;
uniform int count;
uniform mat4 matrix;
uniform vec3 eye;
uniform vec3 right;
uniform vec3 up;
/** Half a pixel at a distance of 1. */
uniform float pixel;
/** Whether there is a ball, and how much of the whole scene is there. */
uniform float body;
uniform float share;

/** Where a place is and one more number, now or some moments ago. */
vec4 look(int place, int moment) {
  int index = place + moment * count;
  return texelFetch(places, ivec2(index % ${ROW}, index / ${ROW}), 0);
}

/**
 * How much light gets here. In a cloud the far side is only dimmer. A finished ball is hollow: its
 * far side shimmers through between the lights of the near one.
 */
float getClearness(vec3 place) {
  float far = length(place - eye) - length(eye);
  float cloud = clamp(0.62 - 0.62 * far, 0.16, 1.0);
  float facing = dot(normalize(place + 1e-6), normalize(eye));
  float ball = mix(0.075, 1.0, smoothstep(0.06, 0.64, facing));
  return mix(cloud, ball, body);
}
`;

/** A ring that runs over the ball: the direction where it began, and how far it has come. */
const WAVE = `
uniform vec4 wave;
float getWave(vec3 place) {
  float angle = acos(clamp(dot(normalize(place + 1e-6), wave.xyz), -1.0, 1.0));
  return exp(-pow((angle - wave.w) * 7.0, 2.0));
}
`;

/**
 * Every light is a small disc with a sharp edge and a halo that belongs to it. Both are worked out
 * for each pixel and never get smaller than a pixel, only weaker. So nothing flickers when it turns.
 */
export const LIGHTS = {
  vertex: `${HEAD}${LOOK}${WAVE}
/** 0 on land, 1 on a coast, 2 for a city, 3 for a place where Berlin has been. */
in float kind;
/** How wide the cloud is. In a small knot each light has to be weaker, or all would be white. */
uniform float spread;
/** For how long the shutter is open, as a share of the time between two moments. */
uniform float shutter;
uniform int marked;
/** How brightly all of them shine while the film begins. */
uniform float dawn;
/** In pixels from the light, and how far it has moved while the shutter was open. */
out vec2 spot;
flat out vec2 way;
/** Radius of the disc and of the halo in pixels. */
flat out vec2 size;
flat out vec3 core;
flat out vec3 halo;
vec2 see(vec3 place) {
  vec3 to = place - eye;
  return vec2(dot(to, right), dot(to, up)) / (length(to) * 2.0 * pixel);
}
void main() {
  bool isPath = kind > 2.5;
  int own = isPath ? gl_InstanceID + ${TRAIL_LENGTH} * count : gl_InstanceID;
  vec4 now = look(own, 0);
  vec4 before = isPath ? now : look(own, 1);
  float isCoast = step(0.5, kind) * step(kind, 1.5);
  float isCity = step(1.5, kind) * step(kind, 2.5);
  float isMarked = gl_InstanceID == marked ? 1.0 : 0.0;
  float flash = isPath ? 0.0 : now.w;
  // A light that has found its place shines, one that is still wrong only glimmers.
  float found = isPath ? 1.0 : before.w;
  float wide = smoothstep(0.02, 0.60, spread);
  float ring = getWave(now.xyz) * (0.35 + 0.65 * isCoast);

  float unit = 1.0 / (2.0 * pixel * length(now.xyz - eye));
  float radius = 0.0033 + 0.0015 * isCoast + 0.0032 * isCity + 0.0014 * float(isPath);
  radius *= mix(0.80, 1.0, found) * (1.0 + 0.45 * flash + 0.25 * ring + 1.3 * isMarked);
  float disc = radius * unit;
  float weight = min(1.0, disc * disc);
  disc = max(1.0, disc);
  float reach = disc * (3.0 + 2.0 * isCoast + 3.0 * isCity + 2.0 * flash + 3.0 * isMarked) + 2.0;

  float light = 0.55 + 0.85 * isCoast + 2.2 * isCity;
  light *= mix(0.60, 1.0, found) * mix(0.12, 1.0, wide);
  light = (light + 2.2 * ring + 3.0 * isMarked) * dawn;
  // In the first spark a few of them shine for all. A phone adds up in coarse steps, and thousands of
  // weak lights in one place would turn green there.
  light *= mix(1.0, gl_InstanceID % 16 == 0 ? 16.0 : 0.0, 1.0 - smoothstep(0.02, 0.07, spread));
  if (isPath) light = 1.1 * now.w;
  // The way of Berlin leads right through the ball, and nothing may hide it.
  float clear = max(isPath || flash > 0.0 ? 0.55 : 0.0, getClearness(now.xyz)) * share * weight;
  // The far side is a deeper blue, as if there were a little air in between.
  vec3 tint = mix(vec3(0.10, 0.48, 1.00), vec3(0.24, 0.76, 1.00), clamp(clear * 1.6, 0.0, 1.0));
  vec3 bright = mix(tint, vec3(0.62, 0.93, 1.00), clamp(0.7 * isCoast + isCity + ring + isMarked, 0.0, 1.0) * smoothstep(0.05, 0.45, clear));
  // What has just been let go by a thread is warm for a moment, and so is Berlin on its way.
  float warm = isPath ? 1.0 : clamp(flash * 1.5, 0.0, 1.0);
  core = mix(bright, vec3(1.00, 0.66, 0.34), warm) * (light + 1.6 * flash) * clear * 1.5;
  halo = mix(vec3(0.08, 0.58, 0.92), vec3(1.00, 0.46, 0.14), warm) * (light + 1.6 * flash) * clear;
  halo *= 0.30 + 0.16 * isCoast + 0.10 * isCity;

  way = isPath ? vec2(0.0) : (see(before.xyz) - see(now.xyz)) * shutter;
  size = vec2(disc, reach);
  // The longer its way, the thinner the light is spread over it.
  float spreadOut = disc / (disc + 0.5 * length(way));
  core *= spreadOut;
  halo *= spreadOut;
  int corner = gl_VertexID % 6;
  vec2 side = vec2(corner == 1 || corner == 2 || corner == 4 ? 1.0 : -1.0,
    corner == 2 || corner == 4 || corner == 5 ? 1.0 : -1.0);
  spot = side * (reach + 1.0) + max(vec2(0.0), way * side) * side;
  vec3 place = now.xyz + (right * spot.x + up * spot.y) / unit;
  gl_Position = light + flash > 0.0 ? matrix * vec4(place, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
  fragment: `${HEAD}
in vec2 spot;
flat in vec2 way;
flat in vec2 size;
flat in vec3 core;
flat in vec3 halo;
out vec4 color;
void main() {
  float along = clamp(dot(spot, way) / max(1e-4, dot(way, way)), 0.0, 1.0);
  float far = length(spot - way * along);
  float disc = 1.0 - smoothstep(size.x - 0.75, size.x + 0.75, far);
  float rest = max(0.0, 1.0 - far / size.y);
  float glow = rest * rest / (1.0 + 0.35 * far * far / (size.x * size.x));
  // Where it is now it is brightest.
  color = vec4((core * disc + halo * glow) * (1.0 - 0.75 * along * smoothstep(0.0, 1.0, length(way))), 0.0);
}`,
} as const;

/** The lamps stand beside the camera and not beside the Earth, which turns in their light. */
const LAMPS = `
vec3 getKey() {
  return normalize(right * -0.66 + up * 0.60 - forward * 0.36);
}
`;

/** What people have given: a distance that does not fit yet. It pulls at both of its places. */
export const THREADS = {
  vertex: `${HEAD}${LOOK}
/** Two places, the light and how far the thread has let go. */
in vec4 thread;
out vec2 along;
flat out vec3 glow;
void main() {
  vec3 from = look(int(thread.x), 0).xyz;
  vec3 to = look(int(thread.y), 0).xyz;
  int corner = gl_VertexID % 6;
  float end = corner == 1 || corner == 2 || corner == 4 ? 1.0 : 0.0;
  float side = corner == 0 || corner == 1 || corner == 3 ? -1.0 : 1.0;
  from = mix(from, to, thread.w * thread.w);
  vec3 place = mix(from, to, end);
  float least = pixel * length(place - eye) * 1.5;
  float wide = max(0.0011, least);
  vec3 across = normalize(cross(to - from + vec3(1e-6, 2e-6, 0.0), place - eye));
  gl_Position = matrix * vec4(place + across * side * wide, 1.0);
  along = vec2(end, side);
  glow = vec3(1.00, 0.42, 0.11) * 0.30 * thread.z * share * (0.0011 / wide);
}`,
  fragment: `${HEAD}
in vec2 along;
flat in vec3 glow;
out vec4 color;
void main() {
  // It is tied to its places, so there it shines. In the middle of a cloud all of them cross.
  float knot = abs(along.x * 2.0 - 1.0);
  color = vec4(glow * (1.0 - along.y * along.y) * (0.16 + 0.84 * knot * knot * knot), 0.0);
}`,
} as const;

/** The way that every light has just come. `strength` is less where only one of them matters. */
export const TRAILS = {
  vertex: `${HEAD}${LOOK}
uniform float strength;
out vec2 along;
flat out vec3 glow;
flat out vec2 fade;
void main() {
  int part = gl_VertexID / 6;
  int corner = gl_VertexID % 6;
  vec3 from = look(gl_InstanceID, part + 1).xyz;
  vec3 to = look(gl_InstanceID, part).xyz;
  float end = corner == 1 || corner == 2 || corner == 4 ? 1.0 : 0.0;
  float side = corner == 0 || corner == 1 || corner == 3 ? -1.0 : 1.0;
  vec3 place = mix(from, to, end);
  float least = pixel * length(place - eye) * 1.5;
  float wide = max(0.0012, least);
  vec3 across = normalize(cross(to - from + vec3(1e-6, 2e-6, 0.0), place - eye));
  gl_Position = matrix * vec4(place + across * side * wide, 1.0);
  along = vec2(end, side);
  fade = 1.0 - (vec2(1.0, 0.0) + float(part)) / ${TRAIL_LENGTH}.0;
  glow = vec3(0.14, 0.60, 0.95) * strength * getClearness(to) * share * (0.0012 / wide);
}`,
  fragment: `${HEAD}
in vec2 along;
flat in vec3 glow;
flat in vec2 fade;
out vec4 color;
void main() {
  color = vec4(glow * mix(fade.x, fade.y, along.x) * (1.0 - along.y * along.y), 0.0);
}`,
} as const;

/** A breath of air around the finished ball, and a night behind it that is really black. */
export const AIR = {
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
uniform float body;
uniform float share;
${LAMPS}
in vec3 gaze;
out vec4 color;
void main() {
  vec3 to = normalize(gaze);
  float middle = -dot(eye, to);
  float miss = sqrt(max(0.0, dot(eye, eye) - middle * middle));
  vec3 nearest = normalize(eye + to * middle);
  float high = miss - 1.0;
  float air = high > 0.0 ? exp(-high * 15.0) : exp(high * 26.0);
  float sun = 0.35 + 0.65 * smoothstep(-0.7, 0.9, dot(nearest, getKey()));
  color = vec4(vec3(0.002, 0.010, 0.019) * air * sun * body, 0.7) * share;
}`,
} as const;
