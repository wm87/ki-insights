/**
 * The programs that run on the graphics card. All of them share the camera: `turn` rotates a place
 * into the picture, `center` and `radius` say where the globe is, `unit` is one CSS pixel.
 */
const CAMERA = `#version 300 es
precision highp float;
uniform mat3 turn;
uniform vec2 size;
uniform vec2 center;
uniform float radius;
uniform float unit;
`;

export const SPHERE_VERTEX = `${CAMERA}
void main() {
  // One triangle that covers the whole picture.
  gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0);
}`;

/** Water, land as a grid of dots that gets finer on the way in, light from the top left, air. */
export const SPHERE_FRAGMENT = `${CAMERA}
uniform sampler2D land;
uniform float haze;
out vec4 color;
const float PI = 3.14159265;
/** Between two dots of the whole globe, as an angle. */
const float SPACING = PI / 120.0;
const vec3 AIR = vec3(0.35, 0.80, 0.97);

float isLand(vec2 place) {
  return texture(land, vec2(place.x / (2.0 * PI) + 0.5, 0.5 - place.y / PI)).r;
}

/**
 * Dots on rows of latitude. On the way in new ones grow between the old ones, which stay where they
 * are: every grid contains the coarser one before it.
 */
float dots(vec2 place, vec2 pixel) {
  float level = max(0.0, log2(radius / unit * SPACING / 6.4));
  float parts = exp2(floor(level) + 1.0);
  float row = floor(place.y / SPACING * parts + 0.5);
  float latitude = row / parts * SPACING;
  float count = max(1.0, floor(2.0 * PI * cos(latitude) / SPACING + 0.5)) * parts;
  float column = floor((place.x / (2.0 * PI) + 0.5) * count + 0.5);
  float longitude = (column / count - 0.5) * 2.0 * PI;
  bool isNew = mod(row, 2.0) > 0.5 || mod(column, 2.0) > 0.5;
  float growth = isNew ? smoothstep(0.25, 1.0, fract(level)) : 1.0;
  if (growth <= 0.0 || isLand(vec2(longitude, latitude)) < 0.5) return 0.0;
  vec3 seen = turn * vec3(
    cos(latitude) * cos(longitude), cos(latitude) * sin(longitude), sin(latitude)
  );
  float extent = unit * clamp(radius / unit * SPACING * 0.2, 0.5, 1.3) * growth;
  float far = length(pixel - seen.xy * radius);
  return growth * (1.0 - smoothstep(extent - 0.5 * unit, extent + 0.5 * unit, far));
}

void main() {
  vec2 pixel = gl_FragCoord.xy - center;
  float reach = length(pixel);
  float outside = reach - radius;
  vec2 direction = pixel / max(reach, 0.001);
  // The air is brighter on the side of the light.
  float side = 0.55 + 0.45 * dot(direction, normalize(vec2(-0.6, 0.8)));

  float glow = outside > 0.0 ? exp(-outside / (haze * 0.22)) * 0.5 + exp(-outside / haze) * 0.2 : 0.0;
  glow *= side * smoothstep(haze * 3.2, haze, outside);
  vec4 air = vec4(AIR * glow, glow);
  if (outside > unit) {
    color = air;
    return;
  }

  vec2 flat_ = pixel / radius;
  vec3 seen = vec3(flat_, sqrt(max(0.0, 1.0 - dot(flat_, flat_))));
  vec3 point = seen * turn;
  vec2 place = vec2(atan(point.y, point.x), asin(clamp(point.z, -1.0, 1.0)));

  float day = max(0.0, dot(seen, normalize(vec3(-0.5, 0.56, 0.66))));
  vec3 surface = mix(vec3(0.012, 0.034, 0.085), vec3(0.05, 0.17, 0.32), day * day);
  float ground = smoothstep(0.35, 0.65, isLand(place));
  surface += ground * vec3(0.035, 0.085, 0.12) * (0.35 + day);

  float speck = dots(place, pixel);
  surface = mix(surface, vec3(0.52, 0.84, 0.96), speck * (0.2 + 0.62 * day) * (0.35 + 0.65 * seen.z));

  float rim = pow(1.0 - seen.z, 3.2);
  surface += AIR * rim * 0.5 * side;
  color = mix(vec4(surface, 1.0), air, smoothstep(-0.6 * unit, 0.6 * unit, outside));
}`;

export const LINE_VERTEX = `${CAMERA}
in vec3 point;
out float depth;
void main() {
  vec3 seen = turn * point;
  depth = seen.z;
  gl_Position = vec4((center + seen.xy * radius) / size * 2.0 - 1.0, 0.0, 1.0);
}`;

export const LINE_FRAGMENT = `${CAMERA}
uniform vec4 ink;
in float depth;
out vec4 color;
void main() {
  if (depth < 0.0) discard;
  color = vec4(ink.rgb * ink.a * smoothstep(0.0, 0.35, depth), 0.0);
}`;

/** A cable is a ribbon along its course, wide enough for the glow. */
export const CABLE_VERTEX = `${CAMERA}
uniform float breadth;
in vec3 point;
in vec3 heading;
in float side;
in float way;
out float across;
out float along;
out float depth;
/** How much of the course is seen from the side instead of from the front. */
out float stretch;
void main() {
  vec3 seen = turn * point;
  vec2 ahead = (turn * heading).xy;
  stretch = length(ahead);
  depth = seen.z;
  across = side * breadth;
  along = way;
  vec2 left = vec2(-ahead.y, ahead.x) / max(stretch, 0.001);
  gl_Position = vec4((center + seen.xy * radius * 1.002 + left * across) / size * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * Lights on two lanes, like on a road: questions there on the right, answers back on the left.
 * Every light is a bright head with a tail. It belongs to a cell of the course, and the cells move,
 * so that it glides instead of jumping from point to point.
 */
export const CABLE_FRAGMENT = `${CAMERA}
uniform float seconds;
uniform float seed;
uniform float distance_;
uniform float strength;
uniform float girth;
/** Shorter distances between the lights for short ways. */
uniform float rhythm;
in float across;
in float along;
in float depth;
in float stretch;
out vec4 color;

const vec3 QUESTION = vec3(1.0, 0.62, 0.22);
const vec3 ANSWER = vec3(0.30, 0.80, 1.0);
const vec3 GLASS = vec3(0.16, 0.50, 0.72);

float chance(float value) {
  return fract(sin(value * 127.1 + 311.7) * 43758.5453);
}

/** Tail and head of the light that is nearest on one lane. */
vec2 lane(float way, float beside, float period, float pace, float start) {
  period *= rhythm;
  float run = (way - seconds * pace) / period + start * 7.31;
  float cell = floor(run);
  if (chance(cell * 1.7 + start * 3.1) > 0.8) return vec2(0.0);
  float ahead = run - cell - 0.9;
  // Short ones are texts, long ones are films.
  float reach = mix(0.22, 0.88, chance(cell * 2.3 + start));
  float before = ahead * period * radius / 6371.0 * stretch;
  float tail = pow(clamp(1.0 + ahead / reach, 0.0, 1.0), 1.7);
  float width = girth * mix(0.35, 0.95, tail);
  // Round at the front, like the light itself.
  tail *= exp(-(beside * beside + max(0.0, before) * max(0.0, before)) / (width * width));
  float head = exp(-(before * before + beside * beside) / (girth * girth * 1.5));
  head += 0.22 * exp(-(before * before + beside * beside) / (girth * girth * 9.0));
  return vec2(tail, head) * mix(0.6, 1.0, chance(cell + 9.1));
}

void main() {
  float visible = smoothstep(0.0, 0.2, depth);
  if (visible <= 0.0) discard;
  // Fades in at both ends, so that a branch does not begin with an edge.
  visible *= smoothstep(0.0, girth * 3.0, min(along, distance_ - along) * radius / 6371.0);
  float gap = girth * 1.25;
  vec2 there = lane(along, across + gap, 3300.0, 900.0, seed) +
    lane(along, across + gap, 2100.0, 620.0, seed + 5.3);
  vec2 back = lane(distance_ - along, across - gap, 3000.0, 820.0, seed + 2.7) +
    lane(distance_ - along, across - gap, 2300.0, 560.0, seed + 8.9);
  float line = exp(-across * across / (girth * girth * 0.5)) * 0.46;
  float shine = exp(-across * across / (girth * girth * 16.0)) * 0.2;
  vec3 light = GLASS * (line + shine) * mix(0.35, 1.0, strength);
  float traffic = smoothstep(0.25, 1.0, strength);
  light += traffic * (QUESTION * there.x + ANSWER * back.x);
  light += traffic * (
    mix(QUESTION, vec3(1.0, 0.95, 0.86), 0.6) * there.y + mix(ANSWER, vec3(0.92, 0.99, 1.0), 0.6) * back.y
  );
  color = vec4(light * visible, 0.0);
}`;
