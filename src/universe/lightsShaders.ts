/**
 * Lamps so far away that they are points. What one sees of them is what a lens makes of a point: a
 * bright core that falls off quickly and never quite ends. All of them share this one shape, and a
 * stronger lamp only looks larger because more of its foot rises above the darkness.
 */

/** Marks for the last number of `paint`, as bytes. */
export const LAMP = 0;
/** A model without an estimate. Opens to a ring as soon as it is large enough. */
export const HOLLOW = 128;
/** The light of the visitor, with the fine rays that a lens draws around a single bright star. */
export const OWN = 255;

const HEAD = `#version 300 es
/** Size of the picture in CSS pixels. */
uniform vec2 extent;
/** Place in CSS pixels, radius of the core in CSS pixels, light in the middle. */
in vec4 spot;
/** Colour as light, then the kind. */
in vec4 paint;
out vec2 across;
vec2 getCorner() {
  return vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
}
vec4 toPicture(vec2 shift) {
  vec2 place = (spot.xy + shift) / extent * 2.0 - 1.0;
  return spot.w > 0.0 ? vec4(place.x, -place.y, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const LIGHTS_VERTEX = `${HEAD}
flat out vec4 core;
flat out vec2 kind;
/** From 0 to 1. Whether models without an estimate may open to rings. */
uniform float opening;
const float FAINTEST = 0.002;
void main() {
  float isOwn = step(0.9, paint.a);
  float isHollow = step(0.4, paint.a) - isOwn;
  // Up to where the light can still be told from the night, in radii.
  float reach = sqrt(max(0.0, pow(spot.w / FAINTEST, 0.4) - 1.0));
  reach = clamp(max(reach, 14.0 * isOwn), 2.5, 16.0);
  across = getCorner() * reach;
  core = vec4(paint.rgb, spot.w);
  // The hole needs some pixels, below that the ring is a point like all others.
  kind = vec2(isHollow * opening * smoothstep(1.2, 2.2, spot.z), isOwn);
  gl_Position = toPicture(across * spot.z);
}`;

export const LIGHTS_FRAGMENT = `#version 300 es
precision highp float;
in vec2 across;
flat in vec4 core;
flat in vec2 kind;
out vec4 color;
void main() {
  float square = dot(across, across);
  float foot = 1.0 + square;
  float light = 1.0 / (foot * foot * sqrt(foot));
  float ring = (sqrt(square) - 1.15) / 0.42;
  float rim = 1.0 + ring * ring;
  light = mix(light, 0.62 / (rim * rim * sqrt(rim)), kind.x);
  if (kind.y > 0.5) {
    vec2 far = abs(across);
    vec2 thin = exp(-far.yx * far.yx * 9.0) * exp(-far * 0.42);
    light += 0.16 * (thin.x + thin.y);
  }
  color = vec4(core.rgb * core.a * light, 0.0);
}`;

/** How much of the light the dust sends on. */
const HAZE_SHARE = 0.2;
/** So many times more light than there is goes into the small picture, for devices with 8 bits. */
const HAZE_GAIN = 8;

/** What fine dust between the lamps sends on: a wide and very weak glow around each of them. */
export const HAZE_VERTEX = `${HEAD}
/** How much wider than its core a lamp glows, and the least that the small picture can show. */
uniform float spread;
uniform float least;
flat out vec3 glow;
void main() {
  across = getCorner() * 2.4;
  float size = max(least, spread * spot.z);
  // The same light on a larger area is weaker.
  glow = ${HAZE_SHARE} * paint.rgb * spot.w * spot.z * spot.z / (size * size);
  gl_Position = toPicture(across * size);
}`;

export const HAZE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 across;
flat in vec3 glow;
out vec4 color;
/** What would be left where the square ends. It would show as a rim. */
const float EDGE = 0.0032;
void main() {
  color = vec4(glow * ${HAZE_GAIN.toFixed(1)} * max(0.0, exp(-dot(across, across)) - EDGE), 0.0);
}`;

/** Lays the haze under the lamps. */
export const LAY_VERTEX = `#version 300 es
out vec2 place;
void main() {
  // One triangle that covers the whole picture.
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  place = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

export const LAY_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D haze;
in vec2 place;
out vec4 color;
void main() {
  // Four looks between the pixels hide that there are only few of them.
  vec2 pixel = 0.5 / vec2(textureSize(haze, 0));
  vec3 sum = texture(haze, place + vec2(pixel.x, pixel.y)).rgb
    + texture(haze, place + vec2(-pixel.x, pixel.y)).rgb
    + texture(haze, place + vec2(pixel.x, -pixel.y)).rgb
    + texture(haze, place - pixel).rgb;
  color = vec4(sum / 4.0 / ${HAZE_GAIN.toFixed(1)}, 0.0);
}`;
