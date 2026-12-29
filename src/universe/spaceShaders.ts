import { REACH } from "./reachShader";

/**
 * Everything beyond the Earth. The camera is always zero here, because far out only the way from
 * the camera to a thing is small enough for the digits of a graphics card.
 */

const CHANCE = `
float chance(vec3 cell) {
  uvec3 seed = uvec3(ivec3(floor(cell))) * 1664525u + 1013904223u;
  seed.x += seed.y * seed.z;
  seed.y += seed.z * seed.x;
  seed.z += seed.x * seed.y;
  seed ^= seed >> 16u;
  seed.x += seed.y * seed.z;
  return float(seed.x & 0xffffffu) / 16777215.0;
}
vec3 chances(vec3 cell) {
  return vec3(chance(cell), chance(cell + 113.0), chance(cell + 271.0));
}
/** Soft hills and valleys from 0 to 1. */
float noise(vec3 point) {
  vec3 cell = floor(point);
  vec3 part = point - cell;
  part = part * part * (3.0 - 2.0 * part);
  vec4 low = vec4(
    chance(cell), chance(cell + vec3(1, 0, 0)),
    chance(cell + vec3(0, 1, 0)), chance(cell + vec3(1, 1, 0))
  );
  vec4 high = vec4(
    chance(cell + vec3(0, 0, 1)), chance(cell + vec3(1, 0, 1)),
    chance(cell + vec3(0, 1, 1)), chance(cell + vec3(1, 1, 1))
  );
  vec4 level = mix(low, high, part.z);
  vec2 row = mix(level.xz, level.yw, part.x);
  return mix(row.x, row.y, part.y);
}
float clouds(vec3 point) {
  float sum = 0.0;
  float weight = 0.5;
  for (int index = 0; index < 5; index += 1) {
    sum += noise(point) * weight;
    point = point * 2.03 + 17.3;
    weight *= 0.5;
  }
  return sum;
}
`;

/** After so many powers of ten the same dust comes again. */
export const DUST_ROUND = 1.6;

/** The weak stars far behind everything, and the dust that shows how fast the camera moves. */
export const SPECK_VERTEX = `#version 300 es
precision highp float;
${REACH}
const float ROUND = ${DUST_ROUND.toFixed(1)};
uniform mat4 matrix;
uniform float ratio;
uniform float strength;
/** The camera from the middle of the Earth in its radii, and the square of it less 1. */
uniform vec4 earth;
/** For dust: the camera from O in units of its distance, and that distance in rounds of dust. */
uniform vec4 camera;
/** In units of the distance of the camera. */
uniform float reach;
uniform float isDust;
in vec3 heading;
/** How bright, how warm, and for dust how far out within a power of ten. */
in vec3 nature;
out vec3 light;
void main() {
  vec3 to = heading;
  float power = nature.x;
  float size = mix(1.5, 2.3, smoothstep(0.25, 1.0, power));
  if (isDust > 0.5) {
    // The same dust again and again, so that it never ends on the way.
    float ahead = fract(nature.z - camera.w) * ROUND - 1.4;
    float away = pow(10.0, ahead);
    to = heading * away - camera.xyz;
    float far = length(to);
    power *= smoothstep(-1.4, -1.0, ahead) * smoothstep(0.2, 0.0, ahead);
    power *= smoothstep(0.03, 0.12, far);
    // Where the light has arrived the dust shines, beyond it hardly does.
    float share = away / reach;
    power *= 0.16 + 0.84 * reachLight(share, 0.01) + 2.0 * reachFront(share, 0.02);
    size = clamp(0.35 / far, 1.3, 2.4);
  }
  float toward = dot(earth.xyz, normalize(to));
  bool isHidden = isDust < 0.5 && toward < 0.0 && toward * toward > earth.w;
  gl_Position = matrix * vec4(to, 1.0);
  gl_Position.z = 0.0;
  if (isHidden || power * strength < 0.002) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  gl_PointSize = size * ratio + 1.0;
  vec3 tint = mix(vec3(1.0, 0.78, 0.58), vec3(0.72, 0.84, 1.0), nature.y);
  light = tint * power * strength;
}`;

export const SPECK_FRAGMENT = `#version 300 es
precision highp float;
in vec3 light;
out vec4 color;
void main() {
  vec2 away = gl_PointCoord * 2.0 - 1.0;
  color = vec4(light * exp(-3.2 * dot(away, away)), 0.0);
}`;

/**
 * The Sun and the stars with a name: a bright middle, its glow, and the six rays that the edges of
 * a mirror telescope draw around every star.
 */
export const LIGHT_VERTEX = `#version 300 es
uniform vec2 place;
uniform vec2 extent;
out vec2 away;
void main() {
  away = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  gl_Position = vec4(place + away * extent, 0.0, 1.0);
}`;

export const LIGHT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 away;
/** In pixels: half the size of the picture of the light, its middle, its rays and its glow. */
uniform vec4 radii;
uniform vec3 tint;
/** How bright the middle, the glow and the rays are. */
uniform vec3 powers;
out vec4 color;

vec3 spike(vec2 point, float angle) {
  vec2 along = vec2(cos(angle), sin(angle));
  float beside = abs(point.x * along.y - point.y * along.x);
  float ahead = abs(dot(point, along));
  // Red light is bent further than blue light.
  vec3 far = ahead / (radii.z * vec3(1.0, 0.86, 0.74));
  vec3 fall = exp(-far * 3.4) / (1.0 + far * 7.0);
  float ripple = 0.72 + 0.28 * cos(ahead / radii.z * 58.0);
  float width = 0.75 + radii.z * 0.0035;
  return fall * mix(1.0, ripple, smoothstep(0.04, 0.2, far.g)) * exp(-beside * beside / (width * width));
}

void main() {
  vec2 point = away * radii.x;
  float far = length(point);
  float middle = 1.0 - smoothstep(radii.y - 0.8, radii.y + 0.8, far);
  middle += 0.5 * exp(-far * far / (radii.y * radii.y * 2.2 + 1.0));
  float glow = 1.0 / (1.0 + pow(far / radii.w, 2.3));
  float edge = 1.0 - smoothstep(0.15, 1.0, far / radii.x);
  vec3 rays = spike(point, 1.5708) + spike(point, 0.5236) + spike(point, 2.6180);
  vec3 light = mix(tint, vec3(1.0), 0.72) * middle * powers.x;
  light += tint * glow * powers.y * edge * edge;
  light += mix(tint, vec3(1.0), 0.3) * rays * powers.z * edge;
  color = vec4(light, 0.0);
}`;

/** The ways of the planets around the Sun, in units of the largest one that is drawn. */
export const ORBIT_VERTEX = `#version 300 es
precision highp float;
uniform mat4 matrix;
uniform vec2 pixel;
/** The Sun, seen from the camera, then two directions in the plane of the planets. */
uniform vec3 sun;
uniform vec3 ahead;
uniform vec3 aside;
/** From O to the Sun. */
uniform vec3 home;
/** Radius of the orbit, angle of its planet, how much of it the planet hides, and its strength. */
uniform vec4 orbit;
uniform float parts;
out float beside;
out float behind;
out float hidden;
out float far;
out float power;
vec3 walk(float angle) {
  return (ahead * cos(angle) + aside * sin(angle)) * orbit.x;
}
void main() {
  float step_ = floor(float(gl_VertexID) / 2.0);
  // The first corner is at the planet, and the line runs backwards along the way that it came.
  behind = step_ / parts;
  float angle = orbit.y + behind * 6.2831853;
  vec3 place = walk(angle);
  vec4 here = matrix * vec4(sun + place, 1.0);
  vec4 there = matrix * vec4(sun + walk(angle + 0.004), 1.0);
  vec2 heading = (there.xy * here.w - here.xy * there.w) / pixel;
  heading = normalize(heading + vec2(1e-20, 0.0)) * sign(here.w * there.w);
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  beside = side * 2.0;
  gl_Position = here;
  gl_Position.xy += vec2(-heading.y, heading.x) * side * 2.0 * pixel * abs(here.w);
  gl_Position.z = here.w > 0.0 ? 0.0 : -2.0;
  far = length(home + place);
  hidden = min(behind, 1.0 - behind) * 6.2831853 / max(1e-6, orbit.z);
  power = orbit.w;
}`;

export const ORBIT_FRAGMENT = `#version 300 es
precision highp float;
uniform float reach;
in float beside;
in float behind;
in float hidden;
in float far;
in float power;
out vec4 color;
${REACH}
void main() {
  float share = far / reach;
  float lit = reachLight(share, fwidth(share));
  float front = reachFront(share, fwidth(share));
  float line = exp(-beside * beside * 1.9);
  // Brightest where the planet has just been.
  float trail = mix(0.10, 0.62, pow(1.0 - behind, 5.0)) * smoothstep(1.0, 1.7, hidden);
  // It begins softly. A hard end of a line glitters while the camera moves.
  trail *= smoothstep(0.0, 0.012, min(behind, 1.0 - behind));
  vec3 light = vec3(0.30, 0.40, 0.56) * trail * mix(0.35, 1.0, lit);
  light += FRONT_COLOR * front * 0.9;
  color = vec4(light * line * power, 0.0);
}`;

export const BODY_VERTEX = `#version 300 es
uniform vec4 bounds;
uniform mat3 rays;
out vec3 gaze;
void main() {
  vec2 corner = mix(bounds.xy, bounds.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gaze = rays * vec3(corner, 1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/**
 * What all balls have in common. Lengths count in radii of the ball, and its axis points upwards.
 * Gas balls are a little flat, so the whole space around them is stretched until they are round.
 */
const BALL = `#version 300 es
precision highp float;
precision highp int;
in vec3 gaze;
out vec4 color;
/** From the space to the ball, without the stretching. */
uniform mat3 turn;
/** The camera and the Sun, as the ball sees them. The camera is already stretched. */
uniform vec3 eye;
uniform float eye2;
uniform vec3 sun;
/** How much higher the space gets by the stretching. */
uniform float stretch;
/** One pixel of the picture at a distance of 1. */
uniform float pixel;
uniform float power;
uniform vec3 tint;
/** From 0 to 1 while it comes into the picture or leaves it. */
uniform float presence;

struct Hit {
  /** How far along the look, or below 0. */
  float way;
  /** How much of the pixel the ball covers. */
  float cover;
  vec3 place;
  vec3 normal;
  /** Cosine between the normal and the way back to the eye. */
  float slant;
};

Hit look(vec3 to) {
  vec3 ray = to * vec3(1.0, stretch, 1.0);
  float size = dot(ray, ray);
  float toward = dot(eye, ray) / size;
  float gap = toward * toward - eye2 / size;
  float missed = (sqrt(max(0.0, 1.0 - gap * size)) - 1.0);
  Hit hit;
  float width = -toward * pixel;
  hit.cover = toward < 0.0 ? clamp(0.5 - missed / max(1e-9, width), 0.0, 1.0) : 0.0;
  hit.way = eye2 / size / (-toward + sqrt(max(0.0, gap)));
  hit.place = normalize(eye + ray * hit.way);
  hit.normal = normalize(hit.place * vec3(1.0, stretch, 1.0));
  hit.slant = max(0.0, -dot(hit.normal, to));
  return hit;
}
`;

/** Rock with craters. They are made up, only their look is that of the real Moon. */
export const ROCK_FRAGMENT = `${BALL}${CHANCE}

/**
 * The slope of a field of craters: in every cell one bowl with a raised rim, or none. Looks at the
 * eight nearest cells, which is enough as long as no crater is wider than half a cell.
 */
vec3 craters(vec3 point, float share, float footprint) {
  vec3 corner = floor(point - 0.5);
  vec3 slope = vec3(0.0);
  for (int index = 0; index < 8; index += 1) {
    vec3 cell = corner + vec3(index & 1, (index >> 1) & 1, index >> 2);
    vec3 dice = chances(cell);
    float lot = chance(cell + 57.0);
    if (lot > share) continue;
    float extent = mix(0.12, 0.44, pow(lot / share, 2.5));
    vec3 away = point - (cell + 0.5 + (dice - 0.5) * 0.5);
    float far = length(away);
    float at = far / extent;
    // Down into the bowl, over the rim, and slowly out into the plain.
    float crest = clamp(0.5 + (at - 1.0) * extent / max(0.05 * extent, footprint * 1.6), 0.0, 1.0);
    float outside = -1.1 * exp(min(0.0, 5.0 - at * 5.0)) * (1.0 - smoothstep(1.2, 1.7, at));
    float rise = mix(1.5 * smoothstep(0.15, 0.85, at), outside, crest);
    slope += away / max(far, 1e-4) * rise;
  }
  return slope;
}

void main() {
  vec3 to = normalize(gaze);
  Hit hit = look(turn * to);
  if (hit.cover <= 0.0) discard;
  vec3 point = hit.place;
  float footprint = hit.way * pixel / max(0.15, hit.slant);

  vec3 slope = vec3(0.0);
  float size = 2.9;
  float weight = 0.24;
  for (int index = 0; index < 6; index += 1) {
    float visible = smoothstep(0.32, 0.08, footprint * size);
    if (visible > 0.0) slope += craters(point * size + float(index) * 9.7, 0.62, footprint * size) * weight * visible;
    size *= 1.95;
    weight *= 1.02;
  }
  // Rolling ground between the craters, coarse and fine.
  vec3 rolling = vec3(clouds(point * 9.0), clouds(point * 9.0 + 40.0), clouds(point * 9.0 + 80.0)) - 0.48;
  slope += rolling * 0.85 * smoothstep(0.12, 0.03, footprint);
  vec3 normal = normalize(hit.normal - (slope - dot(slope, hit.normal) * hit.normal) * 0.62);

  float plain = smoothstep(0.44, 0.58, clouds(point * 1.35 + 3.0));
  float shade = mix(1.0, 0.46, plain) * (0.80 + 0.40 * clouds(point * 7.0));
  // Fresh craters have thrown bright dust around.
  float rays = smoothstep(0.62, 0.9, clouds(point * vec3(3.1, 2.6, 3.4) + 30.0));
  shade += rays * 0.35;

  float rise = dot(normal, sun);
  float round_ = dot(hit.normal, sun);
  // Dust throws light back in a way that leaves the edge as bright as the middle.
  float light = max(0.0, rise) / (max(0.0, rise) + max(0.10, hit.slant) + 0.25) * 1.35;
  light *= smoothstep(-0.05, 0.09, round_);
  vec3 seen = tint * shade * (light * power + vec3(0.0035, 0.0055, 0.0085) * (0.4 + hit.slant));
  color = vec4(seen * hit.cover, hit.cover) * presence;
}`;

/** Balls of gas: Jupiter with its belts, Saturn with its ring, and the calm ones further out. */
export const GAS_FRAGMENT = `${BALL}${CHANCE}
/** Three colours from the belts to the zones. */
uniform vec3 belt;
uniform vec3 zone;
/** How strong the belts are, how stormy, and whether there is the great spot. */
uniform vec3 weather;
uniform float hasRing;

/** How much of the light a ring takes at a distance from the middle, straight from above. */
float getRing(float far, float blur) {
  float soft = 0.004 + blur;
  float grain = noise(vec3(far * 62.0, 3.5, 1.5)) * 0.6 + noise(vec3(far * 171.0, 9.5, 4.5)) * 0.4;
  grain = mix(grain, 0.5, smoothstep(0.004, 0.03, blur));
  // From inside to outside: C, B, the gap of Cassini, A with the narrow gap of Encke.
  float c = smoothstep(1.235 - soft, 1.245 + soft, far) * (0.05 + 0.16 * grain * smoothstep(1.24, 1.52, far));
  float b = smoothstep(1.520 - soft, 1.535 + soft, far) * (0.75 + 1.5 * grain);
  float gap = smoothstep(1.945 - soft, 1.952 + soft, far);
  float a = smoothstep(2.022 - soft, 2.030 + soft, far) * (0.42 + 0.30 * grain);
  a *= 1.0 - 0.9 * smoothstep(0.010 + soft, 0.003, abs(far - 2.214)) * smoothstep(0.02, 0.004, blur);
  float depth = mix(c + b, 0.06 + 0.08 * grain, gap) + a;
  return depth * (1.0 - smoothstep(2.264 - soft, 2.270 + soft, far));
}

vec4 seeRing(vec3 to, float ahead) {
  vec3 flat_ = eye / vec3(1.0, stretch, 1.0);
  float way = -flat_.y / to.y;
  if (way <= 0.0 || (ahead >= 0.0 && way > ahead)) return vec4(0.0);
  vec3 place = flat_ + to * way;
  float far = length(place.xz);
  if (far < 1.2 || far > 2.32) return vec4(0.0);
  float slant = max(0.02, abs(to.y));
  // Along the look the ring is squeezed, across it is not.
  float across = abs(dot(normalize(place.xz), normalize(to.xz)));
  float blur = way * pixel * mix(1.0, 1.0 / slant, across) * 0.5;
  float depth = getRing(far, blur);
  float high = max(0.02, abs(sun.y));
  float cover = 1.0 - exp(-depth / slant);
  float bright;
  if (sun.y * flat_.y > 0.0) {
    bright = high / (high + slant) * (1.0 - exp(-depth * (1.0 / slant + 1.0 / high))) * 2.1;
  } else {
    // The Sun is behind the ring. Where it is thin it glows, where it is thick it stays dark.
    float one = exp(-depth / high);
    float two = exp(-depth / slant);
    bright = high * abs(one - two) / max(0.004, abs(high - slant)) * 2.6;
  }
  // Small grains throw most of the light forwards, so the ring is brightest beside the Sun.
  bright *= 0.45 + 0.055 * pow(1.0225 - dot(to, sun), -0.9);
  // The shadow of the planet.
  float back = dot(place, sun);
  vec3 off = (place - sun * back) * vec3(1.0, stretch, 1.0);
  float shadow = back < 0.0 ? smoothstep(0.985 - blur, 1.02 + blur, length(off)) : 1.0;
  vec3 ice = mix(vec3(0.92, 0.80, 0.62), vec3(1.0, 0.93, 0.80), smoothstep(1.5, 1.8, far));
  vec3 light = ice * bright * shadow * power * 0.42;
  // The night side of the planet and the ring light each other a little.
  light += ice * cover * power * 0.0035;
  return vec4(light, cover);
}

void main() {
  vec3 to = turn * normalize(gaze);
  Hit hit = look(to);
  vec4 ball = vec4(0.0);
  if (hit.cover > 0.0) {
    vec3 point = hit.place;
    float latitude = point.y;
    float footprint = hit.way * pixel / max(0.1, hit.slant);
    float sharp = smoothstep(0.09, 0.012, footprint);
    // Winds blow in opposite directions side by side, and tear the clouds between them.
    float turned = atan(point.z, point.x);
    vec3 around = vec3(cos(turned), sin(turned), 0.0);
    float wind = sin(latitude * 23.0) * 0.6;
    vec3 stream = vec3(around.xy * 3.2 + wind, latitude * 15.0);
    float eddies = clouds(stream * vec3(1.0, 1.0, 1.0) + 5.0) - 0.48;
    float torn = clouds(vec3(around.xy * 8.0 + eddies * 2.4, latitude * 34.0)) - 0.48;
    float at = latitude + (eddies * 0.055 + torn * 0.022) * weather.y * sharp;
    float bands = 0.5 + 0.5 * sin(at * 17.0 + 0.9) * (0.75 + 0.25 * sin(at * 7.0));
    bands = mix(bands, noise(vec3(at * 26.0, 0.5, 0.5)), 0.42);
    bands = mix(bands, noise(vec3(at * 70.0, 7.5, 0.5)), 0.20 * sharp);
    float polar = smoothstep(0.62, 0.95, abs(latitude));
    vec3 paint = mix(belt, zone, smoothstep(0.25, 0.72, mix(0.6, bands, weather.x)));
    paint *= 1.0 + torn * 0.55 * weather.y * sharp;
    paint = mix(paint, (belt + zone) * 0.36, polar * 0.6);
    if (weather.z > 0.5) {
      // The great red spot of Jupiter, 22 degrees south.
      vec2 off = vec2(mod(turned - 1.15 + 3.14159, 6.28318) - 3.14159, latitude + 0.375) / vec2(0.17, 0.085);
      float eye_ = length(off + (eddies - 0.02) * 0.4);
      paint = mix(paint, zone * 1.05, smoothstep(1.6, 1.1, eye_) * 0.7);
      paint = mix(paint, vec3(0.62, 0.23, 0.12), smoothstep(1.05, 0.7, eye_) * 0.85);
    }
    float rise = dot(hit.normal, sun);
    // Thick air bends the light a little around the edge between day and night.
    float light = smoothstep(-0.10, 0.22, rise) * pow(max(0.0, rise) + 0.02, 0.72);
    light *= mix(0.55, 1.0, pow(hit.slant, 0.6));
    if (hasRing > 0.5 && sun.y * point.y < 0.0) {
      vec3 flat_ = point / vec3(1.0, stretch, 1.0);
      vec3 crossing = flat_ - sun * (flat_.y / sun.y);
      light *= exp(-getRing(length(crossing.xz), 0.01) / max(0.1, abs(sun.y)));
    }
    // Seen against the Sun, the haze high above the clouds draws a bright line along the edge.
    float against = pow(max(0.0, dot(to, sun)), 3.0);
    float rim = pow(1.0 - hit.slant, 7.0) * smoothstep(-0.42, 0.05, rise) * against;
    vec3 seen = paint * tint * light * power * 1.15;
    seen += mix(zone, vec3(1.0), 0.22) * rim * power * 2.4;
    seen += paint * tint * power * mix(0.0090, 0.0110, hasRing) * (0.15 + 0.85 * hit.slant);
    ball = vec4(seen, 1.0);
  }
  if (hasRing > 0.5) {
    if (hit.cover > 0.0) {
      vec4 before = seeRing(to, hit.way);
      ball = before + ball * (1.0 - before.a);
    }
    ball = mix(seeRing(to, -1.0), ball, hit.cover);
  } else {
    ball *= hit.cover;
  }
  color = ball * presence;
}`;

/** Voyager 1 from solid parts: white paint, foil and dark metal. */
export const PROBE_VERTEX = `#version 300 es
uniform mat4 matrix;
uniform mat3 pose;
uniform vec3 place;
in vec3 point;
in vec3 normal;
in float stuff;
out vec3 facing;
out vec3 toEye;
out vec3 where;
flat out float kind;
void main() {
  facing = pose * normal;
  vec3 seen = place + pose * point;
  toEye = -seen;
  where = point;
  kind = stuff;
  gl_Position = matrix * vec4(seen, 1.0);
}`;

export const PROBE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 facing;
in vec3 toEye;
in vec3 where;
flat in float kind;
out vec4 color;
uniform vec3 sun;
uniform vec3 side;
uniform float lit;
${REACH}${CHANCE}
void main() {
  vec3 eye = normalize(toEye);
  vec3 normal = normalize(facing);
  if (dot(normal, eye) < 0.0) normal = -normal;
  vec3 paint = vec3(0.80, 0.80, 0.78);
  float gloss = 18.0;
  float shine = 0.10;
  if (kind > 0.5 && kind < 1.5) {
    // Foil, full of creases.
    vec3 crease = vec3(clouds(where * 9.0), clouds(where * 9.0 + 31.0), clouds(where * 9.0 + 67.0)) - 0.48;
    normal = normalize(normal + crease * 1.1);
    paint = vec3(0.075, 0.066, 0.058);
    shine = 0.55;
    gloss = 14.0;
  } else if (kind > 1.5 && kind < 2.5) {
    paint = vec3(0.13, 0.14, 0.15);
    shine = 0.35;
  } else if (kind > 2.5) {
    paint = vec3(0.95, 0.62, 0.22);
    shine = 1.4;
    gloss = 40.0;
  }
  if (kind < 0.5) {
    // Ribs, a ring and a few dark marks on the back of the dish.
    float far = length(where.xz);
    float turned = atan(where.z, where.x);
    float rib = smoothstep(0.012, 0.004, abs(sin(turned * 6.0)) * far / 6.0) * smoothstep(0.5, 0.52, far);
    float hoop = smoothstep(0.012, 0.004, abs(far - 0.74)) + smoothstep(0.02, 0.008, abs(far - 0.985));
    paint *= 1.0 - 0.45 * max(rib, hoop) - 0.10 * noise(where * vec3(7.0, 1.0, 7.0));
  }
  float key = max(0.0, dot(normal, side));
  float back = max(0.0, dot(normal, sun));
  vec3 half_ = normalize(side + eye);
  vec3 light = paint * (key * vec3(1.0, 0.95, 0.88) * 1.25 + 0.012);
  light += paint * back * vec3(1.0, 0.96, 0.9) * 0.7;
  light += mix(vec3(1.0), paint, 0.5) * shine * pow(max(0.0, dot(normal, half_)), gloss);
  float rim = pow(1.0 - max(0.0, dot(normal, eye)), 3.0);
  light += FRONT_COLOR * (rim * 0.10 + back * 0.5 * paint) * lit;
  color = vec4(light, 1.0);
}`;
