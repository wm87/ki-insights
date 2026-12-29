import { EXPOSE, STUDIO } from "../../lib/studioShader";

/** Draws the distance from the lamp, to know later what lies in the shadow. */
export const SHADE_VERTEX = `#version 300 es
precision highp float;
uniform mat4 lamp;
uniform mat4 model;
in vec3 point;
void main() {
  gl_Position = lamp * model * vec4(point, 1.0);
}`;

export const SHADE_FRAGMENT = `#version 300 es
precision highp float;
void main() {}`;

const COMMON = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow shade;
uniform mat4 lamp;
/** From the figure towards the lamp. */
uniform vec3 sun;
/** 0 at night, 1 in a bright studio. */
uniform float day;

/** How much of the lamp arrives at a place, with a soft edge. */
float getSun(vec3 place, vec3 normal) {
  vec4 spot = lamp * vec4(place + normal * 0.035, 1.0);
  vec3 seen = spot.xyz * 0.5 + 0.5;
  if (seen.z > 1.0) return 1.0;
  float light = 0.0;
  for (int index = 0; index < 12; index += 1) {
    float angle = float(index) * 2.4;
    vec2 shift = vec2(cos(angle), sin(angle)) * sqrt(float(index) + 0.5) * 0.0021;
    light += texture(shade, vec3(seen.xy + shift, seen.z - 0.0016));
  }
  return light / 12.0;
}
`;

export const BODY_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
uniform mat4 model;
/** -1 for the picture in the floor. */
uniform float mirror;
in vec3 point;
in vec3 normal;
out vec3 place;
out vec3 facing;
out vec3 local;
void main() {
  vec4 world = model * vec4(point, 1.0);
  place = world.xyz;
  facing = mat3(model) * normal;
  local = point;
  gl_Position = view * vec4(world.x, world.y * mirror, world.z, 1.0);
}`;

/**
 * Lacquered shell, rubber, metal, glass with a screen behind it, and light. The studio around the
 * robot is only described, not drawn: large lamps that show up in every reflection.
 */
export const BODY_FRAGMENT = `${COMMON}
uniform int material;
uniform vec3 paint;
uniform float roughness;
uniform float power;
uniform vec3 eye;
uniform float mirror;
uniform sampler2D screen;
uniform vec4 screenArea;
uniform vec2 screenDots;
uniform sampler2D print;
uniform float hasPrint;
uniform float heart;
uniform float stripe;
/** Big parts that take light from their neighbours: middle and radius. */
uniform vec4 blockers[4];
uniform int own;
uniform vec4 beacon;
uniform vec3 beaconColor;
in vec3 place;
in vec3 facing;
in vec3 local;
out vec4 color;

const int SHELL = 0;
const int METAL = 2;
const int GLASS = 3;
const int LIGHT = 4;
const int CUBE = 5;
${STUDIO}${EXPOSE}
float getOpenness(vec3 normal) {
  float open = 1.0;
  for (int index = 0; index < 4; index += 1) {
    if (index == own) continue;
    vec3 way = blockers[index].xyz - place;
    float near = dot(way, way);
    float extent = blockers[index].w * blockers[index].w;
    open *= 1.0 - 0.82 * max(0.0, dot(normal, way) / sqrt(near)) * min(1.0, extent / near);
  }
  // The floor.
  return open * mix(0.55, 1.0, smoothstep(-0.9, 0.7, normal.y + place.y * 0.5));
}

void main() {
  vec3 normal = normalize(facing);
  vec3 toEye = normalize(eye - place);
  vec3 tint = paint;
  float rough = roughness;
  vec3 glow = vec3(0.0);

  if (material == LIGHT) glow = paint * power * (0.55 + 0.45 * max(0.0, dot(normal, toEye)));
  if (material == CUBE) {
    vec3 far = abs(local) / 0.17;
    float edge = max(min(far.x, far.y), max(min(far.y, far.z), min(far.z, far.x)));
    glow = paint * (0.12 + 2.4 * smoothstep(0.8, 0.97, edge)) * power;
  }
  if (material == SHELL) {
    // Fine gaps where the halves of the shell meet.
    float gap = abs(local.z + 0.06);
    float seam = smoothstep(0.004, 0.013, gap);
    if (stripe > 0.0) {
      float line = abs(local.x);
      // Over the top and all the way down at the back.
      float isOver = local.z > 0.0 ? step(0.2, local.y - 0.72) : 1.0;
      float isBand = smoothstep(0.112, 0.106, line) * isOver;
      tint = mix(tint, vec3(0.66, 0.085, 0.006), isBand);
      seam *= mix(1.0, smoothstep(0.004, 0.011, abs(line - 0.112)), isOver);
    }
    tint *= mix(0.16, 1.0, seam);
    if (hasPrint > 0.0 && local.z > 0.0) {
      vec4 mark = texture(print, vec2(local.x, -local.y) / 1.8 + 0.5);
      tint = mix(tint, vec3(0.03, 0.05, 0.08), mark.g * 0.85);
      tint = mix(tint, vec3(0.62, 0.035, 0.008), mark.r);
      glow += vec3(1.0, 0.12, 0.02) * mark.r * heart * 0.75 + vec3(1.0, 0.25, 0.06) * mark.b * heart * 0.3;
    }
  }
  if (material == GLASS && local.z > screenArea.z) {
    // The screen lies a little behind the glass and shifts when the head turns.
    vec3 slant = toEye - normal * dot(toEye, normal);
    vec2 spot = (local.xy - vec2(0.0, screenArea.w) - slant.xy * 0.05) / screenArea.xy * 0.5 + 0.5;
    if (min(spot.x, spot.y) > 0.0 && max(spot.x, spot.y) < 1.0) {
      vec3 picture = texture(screen, vec2(spot.x, 1.0 - spot.y)).rgb;
      vec2 cell = fract(spot * screenDots) - 0.5;
      float dot_ = smoothstep(0.52, 0.3, length(cell));
      glow = picture * picture * mix(0.55, 1.35, dot_) * power * 1.9;
    }
  }

  float open = getOpenness(normal);
  float towards = max(0.0, dot(normal, sun));
  float direct = towards * getSun(place, normal);
  vec3 half_ = normalize(sun + toEye);
  float slope = max(0.02, dot(normal, toEye));
  float edge = pow(1.0 - slope, 5.0);

  // Soft light from all sides.
  float up = normal.y * 0.5 + 0.5;
  vec3 around = mix(vec3(0.035, 0.05, 0.075), vec3(0.17, 0.24, 0.31), up);
  around += vec3(0.05, 0.19, 0.25) * max(0.0, -normal.x) + vec3(0.21, 0.11, 0.05) * max(0.0, normal.x);
  around = mix(around, mix(vec3(0.40, 0.42, 0.45), vec3(0.78, 0.82, 0.86), up), day);
  vec3 toBeacon = beacon.xyz - place;
  float nearness = 1.0 / (0.25 + dot(toBeacon, toBeacon) * 3.2);
  around += beaconColor * beacon.w * nearness * max(0.0, dot(normal, normalize(toBeacon)));
  vec3 sunshine = mix(vec3(1.5, 1.5, 1.52), vec3(1.05, 1.03, 1.0), day);

  float isMetal = material == METAL ? 1.0 : 0.0;
  vec3 light = tint * (1.0 - isMetal) * (around * open + sunshine * direct);

  // Reflections: lacquer over the paint, glass, or the metal itself.
  vec3 back = reflect(-toEye, normal);
  float gloss = mix(0.04 + 0.96 * edge * (1.0 - rough * 0.8), 1.0, isMetal);
  vec3 mirrored = studio(back, rough) * mix(1.0, open, 0.75);
  float sharp = mix(420.0, 14.0, sqrt(rough));
  mirrored += sunshine * pow(max(0.0, dot(normal, half_)), sharp) * (sharp + 8.0) * 0.02 *
    step(0.001, direct);
  light += mirrored * mix(vec3(gloss), tint, isMetal);

  light += glow;
  vec3 seen = expose(light);
  if (mirror < 0.0) {
    float fade = mix(0.30, 0.2, day) * exp(-place.y * 1.5);
    color = vec4(seen * fade, fade);
  } else color = vec4(seen, 1.0);
}`;

export const FLOOR_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
out vec3 place;
void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;
  place = vec3(corner.x * 3.4, 0.0, corner.y * 2.6);
  gl_Position = view * vec4(place, 1.0);
}`;

/** Only the shadow. The floor itself is the page. */
export const FLOOR_FRAGMENT = `${COMMON}
uniform vec4 blockers[4];
in vec3 place;
out vec4 color;
void main() {
  float dark = (1.0 - getSun(place, vec3(0.0, 0.3, 0.0))) * mix(0.42, 0.2, day);
  for (int index = 1; index < 4; index += 1) {
    vec3 way = blockers[index].xyz - place;
    float near = dot(way, way);
    float extent = blockers[index].w * blockers[index].w;
    dark += max(0.0, way.y / sqrt(near)) * min(1.0, extent / near) * mix(0.5, 0.3, day);
  }
  dark *= smoothstep(2.6, 0.7, length(place * vec3(0.82, 1.0, 1.0)));
  color = vec4(vec3(0.05, 0.08, 0.14) * day * dark, min(0.85, dark));
}`;

export const HALO_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
uniform vec4 spot;
uniform float mirror;
uniform float extent;
void main() {
  gl_Position = view * vec4(spot.x, spot.y * mirror, spot.z, 1.0);
  gl_PointSize = extent / gl_Position.w;
}`;

/** The glow around a light, as a camera sees it. */
export const HALO_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 paint;
uniform float power;
out vec4 color;
void main() {
  float far = length(gl_PointCoord - 0.5) * 2.0;
  float light = pow(max(0.0, 1.0 - far), 2.6) * power;
  color = vec4(paint * light, 0.0);
}`;
