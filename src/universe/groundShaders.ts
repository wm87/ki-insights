import { EARTH_RADIUS } from "../domain/landmarks";
import { BOXES, FLAGS, GLOW_MAPS, GLOW_PEAK, LAMP_COLORS, LAMPS, ROWS_END } from "./cityPlan";
import { MOON_PLACE, normalize } from "./directions";
import { ROOF_LEVEL, STREET_LEVEL, TABLE, TABLE_LEVEL } from "./layer";
import { REACH } from "./reachShader";

/**
 * The night above the invented city, in GLSL. Everything is light and no finished colour, see
 * `layer.ts`. Places are metres from O, and heights beside a street are metres above it.
 */

const real = (value: number) => (Number.isInteger(value) ? `${value}.0` : String(value));
const vector = (values: readonly number[]) => `vec3(${values.map(real).join(", ")})`;

/** Where the person stands who looks at the table, and how tall this person is, in metres. */
export const PERSON = { x: 0.845, z: -0.38, height: 1.7 } as const;
/** The Moon that the space layer draws is the one that shines here. */
export const MOON_WAY = normalize(MOON_PLACE);
/** Metres around the table for which the shadows of the Moon are worked out. */
export const SHADE_EXTENT = 460;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp sampler2DShadow;
const float STREET = ${real(STREET_LEVEL)};
const float ROOF = ${real(ROOF_LEVEL)};
const float EARTH = ${real(EARTH_RADIUS)};
const float PERIOD = ${real(LAMPS.period)};
const float LAMP_HEIGHT = ${real(LAMPS.height)};
const float LAMP_INSET = ${real(LAMPS.inset)};
uniform vec3 eye;
uniform float reach;
/** From 0 to 1: how much of the city is still there, seen from far away. */
uniform float fade;
/** Eyes and films get used to the dark. The more of the picture is lit, the weaker the Moon. */
uniform float moonlight;
/** And from far away, where lamps are small, the film is exposed longer. */
uniform float citylight;
/**
 * How much of a house is drawn as a solid thing at a place, from 0 to 1. Without this the city would
 * end like a sheet of paper where the last row of houses stands.
 */
float getHouses(vec2 place) {
  return 1.0 - smoothstep(${real(ROWS_END * 0.62)}, ${real(ROWS_END * 0.98)}, length(place));
}
`;

const CHANCE = `
/** Chances from 0 to 1 that belong to a place for ever. */
float chance(vec2 place) {
  vec3 mixed = fract(vec3(place.xyx) * 0.1031);
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.x + mixed.y) * mixed.z);
}
/** Soft hills from 0 to 1 without any repetition that could be seen. */
float hills(vec2 place) {
  vec2 cell = floor(place);
  vec2 rest = place - cell;
  rest = rest * rest * (3.0 - 2.0 * rest);
  return mix(
    mix(chance(cell), chance(cell + vec2(1.0, 0.0)), rest.x),
    mix(chance(cell + vec2(0.0, 1.0)), chance(cell + vec2(1.0, 1.0)), rest.x),
    rest.y
  );
}
/** The same with finer hills on top, as long as they are larger than a pixel. */
float land(vec2 place, float pixel) {
  float sum = 0.0;
  float part = 0.5;
  for (int octave = 0; octave < 4; octave += 1) {
    sum += part * mix(0.5, hills(place), 1.0 - smoothstep(0.3, 0.9, pixel));
    place = mat2(1.6, 1.2, -1.2, 1.6) * place + 7.3;
    pixel *= 2.0;
    part *= 0.5;
  }
  return sum / 0.9375;
}
`;

/**
 * Haze lies over the city and gets thinner with height. It swallows light, and where the city is lit
 * it shines by itself. So the lit part of the city is a dome of light, seen from outside.
 */
const AIR = `
const float HAZE_HEIGHT = 520.0;
/** Share of light that is lost in a metre of air above the street. */
const float HAZE = 1.0 / 11000.0;
const vec3 NIGHT_AIR = vec3(0.0030, 0.0046, 0.0082);
const vec3 CITY_AIR = vec3(0.150, 0.096, 0.056);
/** How much haze lies on a ray between two distances from the eye. */
float getHaze(vec3 way, float from, float to) {
  if (to <= from) return 0.0;
  float climb = way.y / HAZE_HEIGHT;
  float start = (eye.y - STREET) / HAZE_HEIGHT + climb * from;
  float rise = clamp(climb * (to - from), -40.0, 40.0);
  float mean = abs(rise) < 1e-3 ? 1.0 - rise * 0.5 : (1.0 - exp(-rise)) / rise;
  return HAZE * (to - from) * exp(-clamp(start, -4.0, 40.0)) * mean;
}
float getHazeInside(vec3 way, float far, float radius) {
  float middle = -dot(eye, way);
  float rest = radius * radius - dot(eye, eye) + middle * middle;
  if (rest <= 0.0) return 0.0;
  float flank = sqrt(rest);
  return getHaze(way, max(0.0, middle - flank), min(far, middle + flank));
}
/** The light of the air on the way (rgb) and the share of the light behind it that arrives. */
vec4 getAir(vec3 way, float far) {
  float rest = exp(-getHaze(way, 0.0, far));
  float lit = getHazeInside(way, far, min(reach, 3300.0)) * 0.55
    + getHazeInside(way, far, min(reach, 9500.0)) * 0.45;
  // A little haze does not show, a lot of it glows: light has been scattered more than once there.
  return vec4(NIGHT_AIR * moonlight * (1.0 - rest) + CITY_AIR * pow(1.0 - exp(-lit), 1.6), rest);
}
`;

const NIGHT = `
const vec3 MOON_WAY = ${vector(MOON_WAY)};
const vec3 MOONLIGHT = vec3(0.120, 0.162, 0.235);
const vec3 SKYLIGHT = vec3(0.0080, 0.0125, 0.0210);
/** What the Moon and the sky send to a surface that sees so much of both. */
vec3 getNight(float moon, float sky) {
  return (MOONLIGHT * moon + SKYLIGHT * sky) * moonlight;
}
const vec3 WARM = vec3(1.0, 0.50, 0.17);
uniform sampler2D nearGlow;
uniform sampler2D farGlow;
/** Lamps for each square metre around a place on the ground, in their own colours. */
vec3 getGlow(vec2 place) {
  vec2 near = place / ${real(GLOW_MAPS.near * 2)};
  vec2 far = place / ${real(GLOW_MAPS.far * 2)};
  vec3 light = texture(farGlow, far + 0.5).rgb;
  light *= light;
  vec3 close = texture(nearGlow, near + 0.5).rgb;
  float isNear = 1.0 - smoothstep(0.42, 0.49, max(abs(near.x), abs(near.y)));
  return mix(light, close * close, isNear) * ${real(GLOW_PEAK)};
}
`;

/**
 * The lamps of a street, worked out where they are needed. `spot` counts along the street, from its
 * middle to the side and upwards. Both rows are always there, so nothing jumps in the middle.
 */
const STREET_LIGHT = `
/** The tone is the kind of the street plus the hue of its lamps. Large streets are brighter. */
vec3 mixLampColor(float tone) {
  float hue = fract(tone);
  float strength = tone < 1.0 ? 0.55 : tone < 2.0 ? 0.85 : tone < 3.0 ? 1.55 : 2.1;
  return strength * (hue < 0.5
    ? mix(${vector(LAMP_COLORS[0])}, ${vector(LAMP_COLORS[1])}, hue * 2.0)
    : mix(${vector(LAMP_COLORS[1])}, ${vector(LAMP_COLORS[2])}, hue * 2.0 - 1.0));
}
const float LAMP_POWER = 200.0;
/** \`blur\` is the size of a pixel in metres. It keeps small bright spots from flickering. */
float getLamps(vec3 spot, vec3 face, float flank, float blur) {
  float sum = 0.0;
  float row = flank - LAMP_INSET;
  float own = floor(spot.x / PERIOD + 0.5);
  float other = floor(spot.x / PERIOD) + 0.5;
  for (int index = 0; index < 6; index += 1) {
    bool isOwn = index < 3;
    float number = (isOwn ? own + float(index - 1) : other + float(index - 4));
    vec3 way = vec3(number * PERIOD, isOwn ? row : -row, LAMP_HEIGHT) - spot;
    float square = dot(way, way) + blur * blur;
    float distance = sqrt(square);
    // Lamps have a hat. Little of their light goes up to the upper floors.
    float below = mix(0.05, 1.0, smoothstep(-0.25, 0.75, way.z / distance));
    sum += max(0.0, dot(way, face)) / (distance * square) * below;
  }
  return sum * LAMP_POWER;
}
`;

const SHADE = `
uniform sampler2DShadow shade;
uniform mat4 shadeMatrix;
uniform float hasShade;
/** Whether the Moon can be seen from here. \`usual\` is the answer where nobody has worked it out. */
float getMoon(vec3 where, vec3 normal, float usual) {
  vec3 place = (shadeMatrix * vec4(where + normal * 0.5, 1.0)).xyz;
  vec2 rim = abs(place.xy - 0.5);
  float known = hasShade * (1.0 - smoothstep(0.42, 0.49, max(rim.x, rim.y)));
  if (known <= 0.0) return usual;
  float light = 0.0;
  for (int index = 0; index < 4; index += 1) {
    vec2 shift = vec2(index % 2, index / 2) - 0.5;
    light += texture(shade, vec3(place.xy + shift * 1.4 / 2048.0, place.z - 0.0006));
  }
  return mix(usual, light * 0.25, known);
}
`;

/** The person beside the table always shines a little, long before any machine does. */
const ROOF_LIGHT = `
const vec3 PERSON = vec3(${real(PERSON.x)}, ${real(ROOF_LEVEL)}, ${real(PERSON.z)});
/** The lamp over the door of the way down. */
uniform vec3 roofLamp;
float getBulb(vec3 where, vec3 normal, vec3 bulb) {
  vec3 way = bulb - where;
  float square = dot(way, way) + 0.12;
  float share = max(0.0, dot(way, normal)) / (square * sqrt(square));
  // The plate of the table throws a round shadow.
  float cross = (${real(TABLE_LEVEL - TABLE.thickness)} - where.y) / way.y;
  if (cross > 0.0 && cross < 1.0) {
    float rim = length((where + way * cross).xz) - ${real(TABLE.radius)};
    share *= smoothstep(-0.05, 0.07, rim);
  }
  return share;
}
vec3 getRoofLight(vec3 where, vec3 normal, float lit) {
  if (dot(where, where) > 900.0 || where.y < ROOF - 1.0) return vec3(0.0);
  float person = getBulb(where, normal, PERSON + vec3(0.0, 1.05, 0.0))
    + getBulb(where, normal, PERSON + vec3(0.0, 0.45, 0.0));
  // The hut behind the lamp keeps its light on one side.
  float ahead = dot(normalize(where.xz - roofLamp.xz + 1e-4), normalize(-roofLamp.xz));
  float door = getBulb(where, normal, roofLamp) * smoothstep(-0.1, 0.25, ahead);
  return WARM * person * 0.17 + vec3(1.0, 0.58, 0.24) * door * 15.0 * lit;
}
`;

const FRONT = `
/** The front itself, as light on whatever it runs over. */
vec3 getFront(float share, float pixel) {
  return FRONT_COLOR * reachFront(share, pixel);
}
`;

const COVER_VERTEX = `${HEAD}
uniform mat3 rays;
out vec3 way;
void main() {
  // One triangle that covers the whole picture.
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  way = rays * vec3(corner, 1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/** The land to the horizon and the air above it. */
export const LAND_VERTEX = COVER_VERTEX;
export const LAND_FRAGMENT = `${HEAD}${CHANCE}${REACH}${AIR}${NIGHT}${FRONT}
uniform float streets;
in vec3 way;
out vec4 color;
void main() {
  vec3 to = normalize(way);
  float angle = length(fwidth(to));
  // The ground is a very flat bowl turned over, as \`getGroundLevel\` in cityPlan.ts has it.
  float a = dot(to.xz, to.xz) / (2.0 * EARTH);
  float b = to.y + dot(eye.xz, to.xz) / EARTH;
  float c = eye.y - STREET + dot(eye.xz, eye.xz) / (2.0 * EARTH);
  float root = b * b - 4.0 * a * c;
  bool isGround = b < 0.0 && root > 0.0;
  float far = isGround ? 2.0 * c / (sqrt(root) - b) : 4e5;
  vec4 air = getAir(to, far);
  if (!isGround) {
    color = vec4(air.rgb, 1.0 - air.a) * fade;
    return;
  }
  vec2 place = eye.xz + to.xz * far;
  float distance = length(place);
  float pixel = far * angle / max(0.02, -to.y);
  float share = distance / reach;
  float edge = pixel / reach;
  // Woods are darker than fields.
  float wood = smoothstep(0.42, 0.62, land(place / 2600.0, pixel / 2600.0));
  float field = land(place / 340.0, pixel / 340.0);
  vec3 ground = mix(vec3(0.075, 0.085, 0.07), vec3(0.022, 0.029, 0.024), wood) * (0.55 + 0.9 * field);
  // Where many lamps stand there are roofs, also while the lamps are dark.
  vec3 glow = getGlow(place);
  // The coarse map knows quarters, the fine one would also tell every yard.
  vec3 wide = texture(farGlow, place / ${real(GLOW_MAPS.far * 2)} + 0.5).rgb;
  float roofs = smoothstep(0.02, 0.30, wide.r + wide.g + wide.b);
  float blocks = mix(0.5, hills(place / 75.0), 1.0 - smoothstep(0.05, 0.22, pixel / 75.0));
  // Quarters differ in the colour of their roofs and in how much green lies between them. What is too
  // small for the picture hands over to what is larger, so that the city is never one plain tone.
  vec2 turned = vec2(place.x * 0.82 + place.y * 0.57, place.y * 0.82 - place.x * 0.57);
  float quarters = hills(turned / 230.0) * (1.0 - smoothstep(0.06, 0.3, pixel / 230.0) * 0.8);
  quarters = quarters * 0.55 + 0.75 * land(turned / 1500.0, pixel / 1500.0);
  ground = mix(ground, vec3(0.066, 0.068, 0.074) * (0.40 + 1.2 * blocks) * (0.20 + 1.6 * quarters), roofs);
  vec3 light = ground * getNight(MOON_WAY.y, 1.0);
  float lit = reachLight(share, edge) * citylight;
  light += glow * mix(14.0, 34.0, streets) * mix(1.0, 0.35 + 1.3 * blocks, roofs) * lit;
  light += getFront(share, edge) * 0.10;
  float cover = 1.0 - smoothstep(36000.0, 50000.0, distance);
  color = vec4(light * air.a * cover + air.rgb, 1.0 - air.a * (1.0 - cover)) * fade;
}`;

/** Streets, yards, parks and the river, as long as they are larger than a few pixels. */
export const GROUND_VERTEX = `${HEAD}
uniform mat4 matrix;
in vec2 place;
in vec4 street;
in float surface;
in vec2 along;
out vec3 where;
out vec2 spot;
flat out vec4 frame;
flat out vec2 direction;
void main() {
  where = vec3(place.x, STREET - dot(place, place) / (2.0 * EARTH), place.y);
  spot = street.xy;
  frame = vec4(street.zw, surface, 0.0);
  direction = along;
  gl_Position = matrix * vec4(where, 1.0);
}`;
export const GROUND_FRAGMENT = `${HEAD}${CHANCE}${REACH}${AIR}${NIGHT}${STREET_LIGHT}${SHADE}${FRONT}
in vec3 where;
in vec2 spot;
flat in vec4 frame;
flat in vec2 direction;
uniform float river;
out vec4 color;

/** Where a flat mirror on the ground leads the eye: along the street, across it and upwards. */
vec3 getMirrored(vec3 to) {
  return vec3(dot(to.xz, direction), dot(to.xz, vec2(-direction.y, direction.x)), -to.y);
}

/** What the ripples of the river make of the lamps on both banks: long trembling streaks. */
vec3 getRiver(vec3 to, float far, float lit) {
  float width = frame.x;
  // What the eye sees in the water comes from here: along the river, across it and from above.
  vec3 back = getMirrored(to);
  // Waves lie across the way of the eye, so they are thin for it.
  vec2 seen = vec2(dot(where.xz, vec2(-to.z, to.x)) / 3.2, dot(where.xz, to.xz) / 1.0);
  float shimmer = land(seen, far * 0.0016) - 0.5;
  float swell = land(where.xz / 17.0 + 9.0, far * 0.0002) - 0.5;
  float slope = 0.075;
  vec3 light = getNight(0.02, 0.7) * (0.5 + 0.9 * pow(1.0 - clamp(back.z, 0.0, 1.0), 4.0));
  light += CITY_AIR * 0.05 * lit;
  float mirror = 0.03 + 0.97 * pow(1.0 - clamp(back.z, 0.0, 1.0), 5.0);
  light += getGlow(where.xz) * lit * 12.0;
  // From far away the single lamps are gone and only the dark band remains.
  float near = 1.0 - smoothstep(3000.0, 6000.0, far);
  if (near <= 0.0) return light;
  lit *= near;
  for (int bank = 0; bank < 2; bank += 1) {
    float across = bank == 0 ? -spot.y : width - spot.y;
    float time = across / (abs(back.y) < 1e-4 ? 1e-4 : back.y);
    if (time <= 0.0 || time > 3000.0) continue;
    float hit = spot.x + back.x * time + swell * 2.6 + shimmer * 1.1;
    float height = back.z * time;
    // The farther the bank, the longer the streak.
    float tall = 1.6 + time * slope;
    float wide = 0.7 + time * 0.012;
    float number = floor(hit / PERIOD + 0.5);
    float beside = (hit - number * PERIOD) / wide;
    float above = (height - LAMP_HEIGHT - 2.0) / tall;
    float strength = 0.6 + 0.8 * chance(vec2(number, float(bank) * 7.0 + 3.0));
    light += mixLampColor(frame.y) * strength * lit * 3.4 / (tall * wide)
      * exp(-beside * beside - above * above) * (0.15 + 2.6 * pow(shimmer + 0.5, 2.0));
    // The houses behind them, with their windows run into each other.
    float house = smoothstep(1.0, 9.0, height) * smoothstep(34.0, 14.0, height);
    float window = hills(vec2(hit / 3.1, height / 15.0 + 40.0 * float(bank)));
    float bright = (0.012 + 0.13 * pow(window, 5.0)) * (1.0 + shimmer);
    light += vec3(1.0, 0.56, 0.24) * house * lit * bright;
  }
  return light * mix(0.45, 1.0, mirror);
}

void main() {
  vec3 to = where - eye;
  float far = length(to);
  to /= far;
  float share = length(where) / reach;
  float edge = fwidth(share);
  float lit = reachLight(share, edge) * citylight;
  vec3 up = vec3(0.0, 1.0, 0.0);
  float flank = frame.x;
  float surface = frame.z;
  vec2 pixels = fwidth(spot);
  float pixel = max(pixels.x, pixels.y);
  float grain = land(where.xz / 1.7, far * 0.0008);
  float patches = land(where.xz / 11.0 + 31.0, far * 0.0001);
  vec3 glow = getGlow(where.xz) * lit;
  vec3 paint;
  vec3 light = vec3(0.0);
  float gloss = 0.0;
  if (surface > 2.5 && surface < 3.5) {
    light = getRiver(to, far, lit);
    light += getFront(share, edge) * 0.12;
  } else {
    if (surface < 0.5 || surface > 3.5) {
      // Kerb, pavement and the lines between the lanes.
      bool isQuay = surface > 3.5;
      float kerb = isQuay ? flank - 3.4 : flank - 4.6;
      float line = pixels.y;
      float pavement = smoothstep(kerb - line, kerb + line, spot.y);
      if (isQuay) pavement = max(pavement, 1.0 - smoothstep(4.0 - line, 4.0 + line, spot.y));
      vec3 asphalt = vec3(0.060, 0.061, 0.064) * (0.72 + 0.35 * grain + 0.35 * patches);
      vec3 slabs = vec3(0.112, 0.108, 0.102) * (0.75 + 0.25 * grain + 0.2 * patches);
      paint = mix(asphalt, slabs, pavement);
      float stone = 1.0 - smoothstep(0.10, 0.10 + line, abs(spot.y - kerb));
      paint = mix(paint, vec3(0.22), stone * 0.5 * min(1.0, 0.2 / line));
      float dash = smoothstep(0.42, 0.46, abs(fract(spot.x / 9.0) - 0.5));
      float lane = isQuay ? 6.8 : flank > 18.0 ? 9.8 : flank > 12.0 ? 5.2 : 0.0;
      float mark = (1.0 - smoothstep(0.08, 0.08 + line, abs(spot.y - lane))) * (1.0 - dash);
      if (flank > 9.0) paint = mix(paint, vec3(0.45), mark * 0.6 * min(1.0, 0.16 / line));
      // Trees or tracks between the two directions of a large road.
      if (flank > 18.0) {
        float strip = 1.0 - smoothstep(2.6 - line, 2.6 + line, spot.y);
        paint = mix(paint, vec3(0.022, 0.032, 0.018) * (0.6 + grain), strip);
      }
      gloss = (1.0 - pavement) * (0.5 + patches);
      float lamps = getLamps(vec3(spot, 0.0), vec3(0.0, 0.0, 1.0), flank, pixel);
      vec3 lampColor = mixLampColor(frame.y);
      light += paint * lamps * lampColor * lit;
      // Asphalt that many wheels have polished mirrors the lamps far away.
      vec3 back = getMirrored(to);
      float row = flank - LAMP_INSET;
      for (int index = 0; index < 4; index += 1) {
        float number = index < 2 ? floor(spot.x / PERIOD) + float(index)
          : floor(spot.x / PERIOD + 0.5) - 0.5 + float(index - 2);
        vec3 lamp = vec3(number * PERIOD, index < 2 ? row : -row, LAMP_HEIGHT) - vec3(spot, 0.0);
        float away = length(lamp);
        vec3 middle = normalize(lamp / away + vec3(-back.xy, back.z));
        light += lampColor * lit * gloss * pow(max(0.0, middle.z), 70.0) * 9.0 / (away * away + 20.0);
      }
    } else {
      bool isPark = surface > 1.5;
      paint = isPark ? vec3(0.030, 0.042, 0.022) : vec3(0.060, 0.058, 0.052);
      float green = smoothstep(0.45, 0.62, patches);
      if (!isPark) paint = mix(paint, vec3(0.026, 0.036, 0.020), green);
      paint *= 0.6 + 0.8 * grain;
    }
    float moon = getMoon(where, up, surface > 1.5 && surface < 2.5 ? 0.5 : 0.22);
    light += paint * getNight(MOON_WAY.y * moon, surface < 0.5 ? 0.45 : 0.6);
    // Windows and lamps around light the yards a little.
    light += paint * glow * 95.0;
    light += getFront(share, edge) * (0.10 + dot(paint, vec3(2.0)));
  }
  vec4 air = getAir(to, far);
  color = vec4(light * air.a + air.rgb, 1.0) * (surface > 2.5 && surface < 3.5 ? river : fade * getHouses(where.xz));
}`;

/** What the vertex programs of a house and of its shadow have in common. */
const HOUSE_CORNER = `
in vec4 corner;
in float face;
in vec4 place;
in vec4 size;
in vec4 street;
in vec3 more;
/** Along the street, away from it and up, in metres from the lower left corner of the front. */
vec3 getSpot() {
  float depth = corner.w > 0.5 ? street.x : corner.y;
  return vec3(corner.x * size.x, depth * size.y, corner.z * size.z + corner.w * size.w);
}
vec3 getWhere(vec3 spot) {
  vec2 into = vec2(-place.w, place.z);
  vec2 ground = place.xy + place.zw * spot.x + into * spot.y;
  return vec3(ground.x, STREET + spot.z, ground.y);
}
`;

export const HOUSE_VERTEX = `${HEAD}
uniform mat4 matrix;
${HOUSE_CORNER}
out vec3 where;
out vec3 spot;
flat out vec3 normal;
flat out vec4 extent;
flat out vec4 frame;
flat out vec4 kind;
flat out vec2 direction;
void main() {
  spot = getSpot();
  where = getWhere(spot);
  vec3 local;
  if (face < 0.5) local = vec3(0.0, -1.0, 0.0);
  else if (face < 1.5) local = normalize(vec3(0.0, -size.w, street.x * size.y));
  else if (face < 2.5) local = normalize(vec3(0.0, size.w, (1.0 - street.x) * size.y));
  else if (face < 3.5) local = vec3(0.0, 1.0, 0.0);
  else local = vec3(face < 4.5 ? -1.0 : 1.0, 0.0, 0.0);
  vec2 into = vec2(-place.w, place.z);
  normal = vec3(place.z * local.x + into.x * local.y, local.z, place.w * local.x + into.y * local.y);
  extent = size;
  frame = vec4(street.yzw, more.x);
  kind = vec4(face, more.y, more.z, street.x);
  direction = place.zw;
  gl_Position = matrix * vec4(where, 1.0);
}`;

export const HOUSE_FRAGMENT = `${HEAD}${CHANCE}${REACH}${AIR}${NIGHT}${STREET_LIGHT}${SHADE}${ROOF_LIGHT}${FRONT}
in vec3 where;
in vec3 spot;
flat in vec3 normal;
flat in vec4 extent;
flat in vec4 frame;
flat in vec4 kind;
flat in vec2 direction;
out vec4 color;

/** The light of a lamp in a room: mostly warm, sometimes white, rarely the blue of a screen. */
vec3 getRoomColor(float luck) {
  if (luck > 0.97) return vec3(0.36, 0.56, 1.0);
  if (luck > 0.86) return vec3(1.0, 0.82, 0.58);
  return mix(vec3(1.0, 0.38, 0.09), vec3(1.0, 0.60, 0.26), luck / 0.86);
}

/** Windows for each metre along the wall and upwards. Every house has its own. */
vec2 getGrid(vec2 wall, float seed) {
  float columns = floor(wall.x / (2.9 + chance(vec2(seed, 1.7))));
  float floors = floor(wall.y / 3.5 + 0.35);
  return max(vec2(1.0), vec2(columns, floors)) / wall;
}
/** Half the size of a window in metres. */
vec2 getPane(float seed) {
  return vec2(0.58 + 0.12 * chance(vec2(seed, 4.4)), 0.98);
}

/**
 * The windows of a wall, \`point\` in metres from its lower left corner. Light in rgb, and how much of
 * the place is glass in a. Where windows are too small to be seen, their mean remains.
 */
vec4 getWindows(vec2 point, vec2 wall, vec2 pixel, float seed, vec3 rightwards, float share) {
  vec2 grid = getGrid(wall, seed);
  vec2 cell = point * grid;
  vec2 number = floor(cell);
  vec2 inside = (cell - number - vec2(0.5, 0.53)) / grid;
  vec2 pane = getPane(seed);
  vec2 cover = clamp((pane - abs(inside)) / max(pixel, 0.01) + 0.5, 0.0, 1.0);
  float glass = cover.x * cover.y;
  float isTiny = smoothstep(0.35, 0.95, max(pixel.x * grid.x, pixel.y * grid.y));
  float often = 0.10 + 0.30 * chance(vec2(seed, 9.1));
  float area = 4.0 * pane.x * pane.y * grid.x * grid.y;
  vec3 mean = vec3(1.0, 0.55, 0.22) * often * area * 0.62 * reachLight(share, 0.004) * citylight;
  float luck = chance(number + seed * 517.0);
  float isLit = step(luck, often);
  // Every window waits for the front by itself.
  vec3 middle = where + rightwards * -inside.x + vec3(0.0, -inside.y, 0.0);
  float arrival = length(middle) / reach * (1.0 + 0.008 * chance(number + 3.3));
  isLit *= reachLight(arrival, 0.0025) * citylight;
  float taste = chance(number * 1.7 + seed * 91.0);
  vec3 room = getRoomColor(taste);
  float bright = 0.22 + 1.5 * pow(chance(number * 2.3 + seed * 37.0), 3.0);
  // Close up: the lamp hangs from the ceiling, curtains hang at the sides, wood divides the glass.
  float detail = 1.0 - smoothstep(0.05, 0.22, pixel.x);
  float ceiling = 0.72 + 0.5 * smoothstep(-0.9, 0.9, inside.y);
  float drape = 0.25 + 0.4 * chance(number + seed * 11.0);
  float curtain = 0.45 * smoothstep(pane.x * drape, pane.x, abs(inside.x));
  curtain = 1.0 - curtain * step(0.4, chance(number * 3.1));
  vec2 bar = smoothstep(vec2(0.03), 0.05 + pixel, abs(inside - vec2(0.0, 0.38)));
  float bars = bar.x * bar.y;
  room *= bright * mix(1.0, ceiling * curtain * (0.12 + 0.88 * bars), detail);
  vec3 light = room * isLit * glass;
  return vec4(mix(light, mean, isTiny), mix(glass, area, isTiny));
}

/** The stone around the windows of getWindows, which catches more light than the plaster. */
float getFrames(vec2 point, vec2 wall, vec2 pixel, float seed) {
  vec2 grid = getGrid(wall, seed);
  vec2 inside = (fract(point * grid) - vec2(0.5, 0.53)) / grid;
  vec2 pane = getPane(seed);
  vec2 past = abs(inside) - pane;
  float frame = 1.0 - smoothstep(0.10, 0.16 + pixel.x, max(past.x, past.y));
  float sill = 1.0 - smoothstep(0.06, 0.10 + pixel.y, abs(inside.y + pane.y + 0.12));
  return max(frame, sill * step(past.x, 0.24) * 1.6) * (1.0 - smoothstep(0.10, 0.35, max(pixel.x, pixel.y)));
}

bool has(int flag) {
  return (int(kind.z + 0.5) & flag) == flag;
}

void main() {
  vec3 to = where - eye;
  float far = length(to);
  to /= far;
  float share = length(where) / reach;
  float edge = fwidth(share);
  float lit = reachLight(share, edge) * citylight;
  int face = int(kind.x + 0.5);
  float seed = kind.y;
  float width = extent.x;
  float along = spot.x;
  // A row is many houses, each with a colour of its own.
  if (width > 40.0) {
    float count = floor(width / 21.0);
    float number = floor(along / width * count);
    seed = fract(seed + number * 0.377);
    along -= number * width / count;
    width /= count;
  }
  float pixel = far * 0.0008;
  vec3 pixels = fwidth(spot);
  vec3 glow = getGlow(where.xz) * lit;
  float ground = clamp(spot.z / extent.z, 0.0, 1.0);
  vec3 light = vec3(0.0);
  vec3 paint;
  float taste = chance(vec2(seed * 71.0, 2.0));
  float moonFace = max(0.0, dot(normal, MOON_WAY));
  if (face == 1 || face == 2) {
    // Roofs: tiles, slate, tar. From above there is nothing else of a house.
    vec3 tiles = mix(vec3(0.120, 0.062, 0.042), vec3(0.070, 0.074, 0.082), step(0.45, taste));
    if (extent.w < 1.0) tiles = vec3(0.085, 0.086, 0.088);
    float worn = land(vec2(along, spot.y * 2.0) / 2.6 + seed * 50.0, pixel / 2.6);
    paint = tiles * (0.55 + 0.9 * worn) * (0.8 + 0.4 * chance(vec2(seed, 6.0)));
    float seam = smoothstep(0.0, 0.25 + pixel, min(along, width - along));
    paint *= 0.55 + 0.45 * seam;
    float moon = getMoon(where, normal, 0.92);
    if (has(${FLAGS.table})) {
      // The roof with the table: large slabs of concrete, and the round shadow of the plate.
      vec2 slab = vec2(along, spot.y) / 0.5;
      vec2 rim = abs(fract(slab) - 0.5) * 0.5;
      vec2 line = pixels.xy;
      vec2 joint = smoothstep(0.241 - line, 0.247 + line * 0.5, rim) * min(vec2(1.0), 0.012 / line);
      paint = vec3(0.205, 0.202, 0.196) * (0.62 + 0.38 * chance(floor(slab) + 0.5));
      float stains = land(where.xz / 0.16, pixel / 0.16) * land(where.zx / 1.9 + 5.0, pixel / 1.9);
      paint *= 0.55 + 1.2 * stains;
      paint *= 0.72 + 0.56 * land(where.xz / 0.021 + 3.0, pixel / 0.021);
      paint *= 1.0 - 0.75 * max(joint.x, joint.y);
      vec2 cross = where.xz + MOON_WAY.xz / MOON_WAY.y * (${real(TABLE_LEVEL)} - where.y);
      moon *= smoothstep(-0.03, 0.03, length(cross) - ${real(TABLE.radius)});
    }
    light = paint * getNight(moonFace * moon, 1.1);
    light += paint * glow * 60.0;
    // Rooms under the roof have windows in it.
    if (face == 1 && extent.w > 2.0 && chance(vec2(seed, 8.0)) < 0.6) {
      float slope = length(vec2(kind.w * extent.y, extent.w));
      vec2 point = vec2(along, slope * (spot.z - extent.z) / extent.w);
      vec4 windows = getWindows(
        point, vec2(width, slope), vec2(pixels.x, pixels.z * slope / extent.w), seed + 0.31,
        vec3(direction.x, 0.0, direction.y), share
      );
      light = mix(light, getNight(0.0, 0.4), windows.a * 0.8) + windows.rgb * 0.8;
    }
  } else {
    bool isFront = face == 0 && has(${FLAGS.street});
    bool isBack = face == 3 || (face == 0 && !isFront);
    bool isFree = (face == 4 && has(${FLAGS.startsFree})) || (face == 5 && has(${FLAGS.endsFree}));
    vec3 rightwards = vec3(direction.x, 0.0, direction.y);
    vec2 point = vec2(along, spot.z);
    vec2 wall = vec2(width, extent.z);
    vec2 fine = pixels.xz;
    float own = seed + float(face) * 0.13;
    if (face > 3) {
      fine = pixels.yz;
      point = vec2(spot.y, spot.z);
      wall.x = extent.y;
      rightwards = vec3(-direction.y, 0.0, direction.x);
    }
    vec3 plaster = mix(vec3(0.36, 0.31, 0.24), vec3(0.30, 0.30, 0.29), step(0.5, taste));
    plaster = mix(plaster, vec3(0.42, 0.40, 0.36), step(0.82, taste));
    paint = plaster * (0.55 + 0.6 * chance(vec2(seed * 13.0, 5.0)));
    if (!isFront && !isFree) paint *= 0.6;
    paint *= 0.82 + 0.3 * land(point / 2.3 + seed * 40.0, pixel / 2.3);
    // Ledges between the floors catch the light of the street.
    float level = extent.z / max(1.0, floor(extent.z / 3.5 + 0.35));
    float ledge = abs(point.y - level * 1.02);
    paint *= 1.0 + 0.5 * (1.0 - smoothstep(0.12, 0.2 + pixel, ledge)) * min(1.0, 0.3 / pixel);
    if (isFront && point.y < level) paint *= 0.72;
    if (isFront || isBack || isFree) {
      paint *= 1.0 + 0.45 * getFrames(point, wall, fine, own);
      // Under the roof runs a ledge that throws a shadow.
      float under = extent.z - point.y;
      float shadow = smoothstep(0.32 - pixel, 0.32 + pixel, under) * (1.0 - smoothstep(0.4, 1.1, under));
      paint *= 1.0 - 0.38 * shadow;
    }
    float moon = getMoon(where, normal, 0.35 * smoothstep(0.2, 1.0, ground));
    light = paint * getNight(moonFace * moon, mix(0.12, 0.6, ground));
    light += paint * glow * mix(30.0, 14.0, ground);
    bool hasGlass = isFront || isBack || isFree;
    vec4 windows = hasGlass && spot.z < extent.z
      ? getWindows(point, wall, fine, own, rightwards, share)
      : vec4(0.0);
    vec3 lampColor = mixLampColor(frame.w);
    float lamps = 0.0;
    if (isFront) {
      vec3 place = vec3(frame.x + spot.x * frame.y, frame.z, spot.z);
      lamps = getLamps(place, vec3(0.0, -1.0, 0.0), frame.z, pixel);
    } else if (isFree && has(${FLAGS.street})) {
      // Around the corner is another street, and its lamps stand somewhere.
      lamps = 0.75 * exp(-spot.z / 5.5);
    }
    light += paint * lampColor * lamps * lit;
    light = mix(light, getNight(0.0, 0.4) + glow * 6.0, windows.a * 0.75) + windows.rgb;
    if (isFront && has(${FLAGS.shops}) && point.y < level) {
      // Shops: one wide window beside the other.
      float shops = max(1.0, floor(wall.x / 6.5));
      float number = floor(point.x / wall.x * shops);
      float inside = abs(fract(point.x / wall.x * shops) - 0.5) * wall.x / shops;
      float wide = wall.x / shops * 0.5 - 0.45;
      float pane = clamp((wide - inside) / max(pixel, 0.01) + 0.5, 0.0, 1.0)
        * smoothstep(0.35, 0.5, point.y) * (1.0 - smoothstep(level - 0.7, level - 0.55, point.y));
      float luck = chance(vec2(number, seed * 83.0));
      vec3 sign = luck > 0.93 ? vec3(0.25, 0.55, 1.0) : luck > 0.86 ? vec3(1.0, 0.22, 0.12)
        : mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.93, 0.82), chance(vec2(luck, 3.0)));
      float bright = (luck < 0.3 ? 0.03 : 0.35 + 1.1 * luck) * (0.7 + 0.5 * point.y / level);
      light = mix(light, sign * bright * lit, pane);
    }
  }
  light += paint * getRoofLight(where, normal, lit);
  light += getFront(share, edge) * (0.02 + dot(paint, vec3(0.37)));
  vec4 air = getAir(to, far);
  color = vec4(light * air.a + air.rgb, 1.0) * fade * getHouses(where.xz);
}`;

/** Only the depth counts, seen from the Moon. */
export const HOUSE_SHADE_VERTEX = `${HEAD}
uniform mat4 matrix;
${HOUSE_CORNER}
void main() {
  gl_Position = matrix * vec4(getWhere(getSpot()), 1.0);
  // Whatever does not take part must not lose one of its inputs.
  gl_Position.w += (face + more.x) * 0.0;
}`;
export const SHADE_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}`;

/** Parked cars, chimneys and everything that stands on the roof with the table. */
export const BOX_VERTEX = `${HEAD}
uniform mat4 matrix;
in vec3 point;
in vec3 side;
in vec3 place;
in vec2 along;
in vec3 size;
in vec4 street;
in float kind;
out vec3 where;
out vec3 inside;
flat out vec3 normal;
flat out vec3 local;
flat out vec3 extent;
flat out vec4 frame;
flat out float sort;
void main() {
  inside = point;
  vec3 spot = point * size;
  vec2 into = vec2(-along.y, along.x);
  vec2 ground = place.xz + along * spot.x + into * spot.z;
  where = vec3(ground.x, place.y + spot.y, ground.y);
  local = side;
  normal = vec3(along.x * side.x + into.x * side.z, side.y, along.y * side.x + into.y * side.z);
  extent = size;
  frame = street;
  sort = kind;
  gl_Position = matrix * vec4(where, 1.0);
}`;
export const BOX_FRAGMENT = `${HEAD}${CHANCE}${REACH}${AIR}${NIGHT}${STREET_LIGHT}${SHADE}${ROOF_LIGHT}${FRONT}
in vec3 where;
in vec3 inside;
flat in vec3 normal;
flat in vec3 local;
flat in vec3 extent;
flat in vec4 frame;
flat in float sort;
out vec4 color;
void main() {
  vec3 to = where - eye;
  float far = length(to);
  to /= far;
  float share = length(where) / reach;
  float edge = fwidth(share);
  float lit = reachLight(share, edge) * citylight;
  float material = floor(sort);
  float luck = fract(sort);
  float height = where.y - STREET;
  float pixel = far * 0.0008;
  vec3 paint;
  vec3 light = vec3(0.0);
  float grain = land((where.xz + where.yy * 1.3) / 0.7, pixel / 0.7);
  if (material < ${real(BOXES.car)} - 0.5) {
    paint = mix(vec3(0.16, 0.075, 0.05), vec3(0.15, 0.145, 0.14), step(0.6, luck));
    paint *= 0.6 + 0.7 * grain;
  } else {
    // A car is a coloured block with dark glass around its upper half.
    paint = luck < 0.35 ? vec3(0.02) : luck < 0.6 ? vec3(0.28) : luck < 0.8 ? vec3(0.10, 0.11, 0.13)
      : luck < 0.9 ? vec3(0.09, 0.016, 0.014) : vec3(0.03, 0.045, 0.09);
    if (local.y < 0.5 && inside.y > 0.52) paint = vec3(0.012);
    if (local.y > 0.5 && abs(inside.x) > 0.3) paint = mix(paint, vec3(0.012), step(abs(inside.x), 0.4));
  }
  if (material > ${real(BOXES.steel)} - 0.5) paint = vec3(0.16, 0.165, 0.17) * (0.8 + 0.3 * grain);
  if (material > ${real(BOXES.wall)} - 0.5) paint = vec3(0.24, 0.225, 0.20) * (0.6 + 0.5 * grain);
  float moon = max(0.0, dot(normal, MOON_WAY)) * getMoon(where, normal, 0.6);
  light = paint * getNight(moon, 0.35 + 0.65 * max(0.0, normal.y));
  if (material == ${real(BOXES.car)}) {
    // Cars stand beside the kerb, 5.9 metres in front of the houses.
    float along = frame.x + inside.x * extent.x * frame.y;
    vec3 spot = vec3(along, frame.z - 5.9 + inside.z * extent.z, height);
    float lamps = getLamps(spot, vec3(local.x, local.z, local.y), frame.z, pixel);
    light += paint * mixLampColor(frame.w) * lamps * lit;
  }
  light += paint * getGlow(where.xz) * lit * 60.0;
  if (material > ${real(BOXES.lamp)} - 0.5) light += vec3(1.0, 0.72, 0.42) * 6.0 * lit;
  light += paint * getRoofLight(where, normal, lit);
  light += getFront(share, edge) * (0.02 + dot(paint, vec3(0.37)));
  vec4 air = getAir(to, far);
  color = vec4(light * air.a + air.rgb, 1.0) * fade;
}`;

/** Trees are balls of leaves that always face the eye. */
export const TREE_VERTEX = `${HEAD}
uniform mat4 matrix;
uniform vec3 right;
uniform vec3 up;
in vec2 corner;
in vec4 place;
in vec3 street;
in vec2 more;
out vec2 inside;
flat out vec4 ball;
flat out vec3 spot;
flat out vec2 kind;
void main() {
  inside = corner;
  ball = vec4(place.x, STREET + place.y, place.z, place.w);
  spot = vec3(street.y, street.z, place.y);
  kind = more;
  gl_Position = matrix * vec4(ball.xyz + (right * corner.x + up * corner.y) * place.w, 1.0);
}`;
export const TREE_FRAGMENT = `${HEAD}${CHANCE}${REACH}${AIR}${NIGHT}${STREET_LIGHT}${FRONT}
uniform vec3 right;
uniform vec3 up;
in vec2 inside;
flat in vec4 ball;
flat in vec3 spot;
flat in vec2 kind;
out vec4 color;
void main() {
  float seed = ball.x * 0.37 + ball.z * 0.61;
  float leaves = land(inside * 2.6 + seed, 0.0);
  float square = dot(inside, inside);
  float edge = 2.0 * length(fwidth(inside));
  float rim = 0.10 + 1.45 * leaves * leaves * leaves + 0.5 * leaves;
  float cover = clamp((rim - square) / max(edge, 1e-4) + 0.5, 0.0, 1.0);
  // Alpha says how many samples of a pixel are covered. So leaves have soft edges, and trees that
  // leave the picture get thinner and hide less and less.
  cover *= fade * getHouses(ball.xz);
  if (cover < 0.05) discard;
  vec3 toEye = normalize(cross(right, up));
  vec3 normal = normalize(right * inside.x + up * inside.y + toEye * sqrt(max(0.0, 1.0 - square)));
  vec3 where = ball.xyz + normal * ball.w * 0.8;
  vec3 to = where - eye;
  float far = length(to);
  to /= far;
  float share = length(where) / reach;
  float lit = reachLight(share, 0.004) * citylight;
  float clumps = land(inside * 5.5 + seed + 40.0, 0.0);
  vec3 paint = vec3(0.048, 0.066, 0.030) * (0.25 + 1.5 * clumps * clumps);
  vec3 light = paint * getNight(max(0.0, dot(normal, MOON_WAY)) * 0.9, 0.7 + 0.5 * normal.y);
  // The nearest lamp stands under the leaves or beside them and shines through.
  float along = (fract(spot.x / PERIOD + 0.5) - 0.5) * PERIOD;
  float across = spot.y - (kind.x - LAMP_INSET);
  float below = where.y - STREET - LAMP_HEIGHT;
  float away = along * along + across * across + below * below + 5.0;
  light += paint * mixLampColor(kind.y) * lit * LAMP_POWER * (0.55 - 0.35 * normal.y) / away;
  light += paint * getGlow(where.xz) * lit * 90.0;
  light += getFront(share, 0.002) * 0.1;
  vec4 air = getAir(to, far);
  color = vec4(light * air.a + air.rgb, cover);
}`;

/** The person beside the table: warm lights on a body, brightest where it turns away. */
export const PERSON_VERTEX = `${HEAD}
uniform mat4 matrix;
uniform float focal;
uniform float smallest;
in vec3 place;
in vec3 normal;
in float strength;
out vec3 light;
flat out float size;
void main() {
  vec3 to = place - eye;
  float far = length(to);
  float facing = dot(normal, -to / far);
  // Negative ones only draw the outline, and nobody sees them from the front.
  float rim = (strength < 0.0 ? 0.0 : 0.30) + 0.70 * pow(1.0 - abs(facing), 1.6);
  float own = abs(strength);
  if (facing < 0.0) rim *= 0.28;
  float natural = 0.0085 * (0.75 + 0.5 * own) * focal / far;
  size = max(smallest, natural);
  light = ${vector([1, 0.5, 0.17])} * rim * (0.6 + 0.8 * own) * 5.0;
  light *= pow(natural / size, 1.25) * fade;
  gl_Position = matrix * vec4(place, 1.0);
  gl_PointSize = size * 5.0;
}`;

/** Lamps, windows of far houses and the lights of cars. */
export const LIGHT_VERTEX = `${HEAD}${REACH}${AIR}
uniform mat4 matrix;
uniform float seconds;
/** Pixels of the picture that a metre covers in a metre distance. */
uniform float focal;
/** Smallest size of a light in pixels. */
uniform float smallest;
/** How much longer the photographer exposes from far away. */
uniform float gain;
/** Share of the light that this pass brings. */
uniform float part;
in vec3 place;
in vec2 way;
in vec3 more;
in vec4 paint;
out vec3 light;
flat out float size;
void main() {
  float pace = more.x;
  vec3 where = place;
  vec3 tint = paint.rgb;
  bool isMoving = pace > 0.0;
  if (isMoving) {
    float start = fract(dot(place.xz, vec2(0.731, 0.317)));
    where.xz += way * fract(start + seconds * pace);
  }
  vec3 to = where - eye;
  float far = length(to);
  to /= far;
  float lit = reachLight(length(where) / reach, clamp(8.0 / reach, 0.001, 0.05));
  float strength = more.y * lit;
  if (isMoving) {
    // White from the front, red from behind.
    float ahead = -dot(normalize(way), normalize(to.xz + 1e-6));
    float front = smoothstep(-0.12, 0.12, ahead);
    tint = mix(vec3(1.0, 0.05, 0.02), vec3(1.0, 0.90, 0.72), front);
    strength *= mix(0.45, 1.25, front) * (0.5 + 0.5 * abs(ahead));
  }
  // Where no houses are drawn, they still stand in the way of a low eye.
  float beyond = smoothstep(${real(ROWS_END * 0.9)}, ${real(ROWS_END * 1.1)}, length(where.xz));
  float steep = max(0.004, -to.y);
  strength *= mix(1.0, exp(-0.16 / steep), beyond);
  float natural = more.z * focal / far;
  // What only shines back needs no longer exposure from far away.
  float power = 26.0 * strength * mix(1.0, gain, paint.a) * natural * natural;
  // A bright light is a larger spot on the film than a weak one.
  size = max(smallest * (1.0 + 0.22 * log(1.0 + power)), natural * 1.6);
  float peak = power / (size * size);
  vec4 air = getAir(to, far);
  // Brighter than this is only a larger white spot.
  light = tint * 9.0 * (1.0 - exp(-peak / 9.0)) * air.a * fade * part;
  gl_Position = matrix * vec4(where, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);
  gl_PointSize = size * 5.0;
  if (max(light.r, max(light.g, light.b)) < 0.0015) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const LIGHT_FRAGMENT = `${HEAD}
in vec3 light;
flat in float size;
out vec4 color;
void main() {
  // The spot itself, and around it what the lens and the haze make of it.
  vec2 inside = (gl_PointCoord * 2.0 - 1.0) * 2.5;
  float square = dot(inside, inside);
  color = vec4(light * (exp(-square * 5.0) + 0.030 * max(0.0, exp(-square * 0.62) - 0.0207)), 0.0);
}`;

/** Streets that are thinner than a pixel. */
export const ROAD_VERTEX = `${HEAD}${REACH}${AIR}${STREET_LIGHT}
uniform mat4 matrix;
uniform float focal;
uniform float gain;
/** 1 if the streets near the table are drawn as lines as well. */
uniform float streets;
in vec4 road;
in vec2 way;
out vec3 light;
/** How much a street without lamps hides of the roofs on both sides. */
out float dark;
out vec3 place;
void main() {
  float distance = length(road.xy);
  vec3 where = vec3(road.x, STREET - distance * distance / (2.0 * EARTH), road.y);
  vec3 to = where - eye;
  float far = length(to);
  to /= far;
  place = where;
  float shown = max(streets, 1.0 - getHouses(road.xy));
  float steep = max(0.004, -to.y);
  // A line is one pixel wide, a street sixteen metres.
  float wide = min(1.0, 16.0 * focal / far);
  vec3 tint = mixLampColor(road.w);
  if (road.w < 0.0) {
    // The trails that cars leave while the film is exposed: white towards the eye, red away from it.
    float ahead = -dot(normalize(way), normalize(to.xz + 1e-6));
    tint = mix(vec3(0.9, 0.06, 0.02), vec3(1.0, 0.76, 0.44), smoothstep(-0.2, 0.2, ahead));
    tint *= 0.3 + 0.7 * abs(ahead);
    shown = smoothstep(500.0, 2200.0, far) * mix(1.0, 0.45, smoothstep(6000.0, 25000.0, far));
  }
  // Lamps that stand closer together than a pixel are painted as points in greater number.
  if (road.w >= 0.0) tint *= mix(1.0, 0.45, smoothstep(9000.0, 24000.0, far));
  float seen = shown * wide * exp(-0.16 / steep) * getAir(to, far).a * fade;
  light = tint * road.z * 0.17 * gain * seen;
  dark = road.w < 0.0 ? 0.0 : 0.82 * min(1.0, 0.5 + 0.5 * road.z) * seen;
  // Between fields a black stroke would look like a crack.
  dark *= 1.0 - smoothstep(5000.0, 8500.0, distance);
  gl_Position = matrix * vec4(where, 1.0);
  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);
}`;
export const ROAD_FRAGMENT = `${HEAD}${REACH}
in vec3 light;
in float dark;
in vec3 place;
out vec4 color;
void main() {
  // Here and not at the corners, because a road may be kilometres long and lit only in part.
  float share = length(place) / reach;
  float lit = reachLight(share, fwidth(share));
  // Under the Moon alone the roofs are pale and the streets between them are black.
  color = vec4(light * lit, dark * (1.0 - lit));
}`;

/** Two thin layers of clouds. The city shines on them from below, the Moon from above. */
export const CLOUD_VERTEX = COVER_VERTEX;
export const CLOUD_FRAGMENT = `${HEAD}${CHANCE}${REACH}${AIR}${NIGHT}
in vec3 way;
out vec4 color;
vec4 getCloud(vec3 to, float level, float size, float most) {
  float rise = level - (eye.y - STREET);
  float far = rise / (abs(to.y) < 1e-4 ? 1e-4 : to.y);
  if (far <= 0.0 || far > 120000.0) return vec4(0.0);
  vec2 place = eye.xz + to.xz * far;
  float pixel = far * 0.0008 / max(0.05, abs(to.y));
  vec2 seen = place / size;
  seen += 1.4 * vec2(hills(seen * 0.7 + 3.0), hills(seen * 0.7 + 17.0));
  float body = land(seen, pixel / size);
  float toward = land(seen + MOON_WAY.xz * 0.16, pixel / size);
  float cover = smoothstep(0.50, 0.80, body) * most;
  // Whoever flies through one sees nothing of its thin skin, and the horizon belongs to the haze.
  cover *= smoothstep(0.0, 1400.0, abs(rise)) * (1.0 - smoothstep(30000.0, 110000.0, far));
  // The middle of the picture stays clear.
  if (rise < 0.0) {
    vec2 middle = eye.xz * level / max(1.0, eye.y);
    cover *= smoothstep(2500.0, 12000.0, length(place - middle));
  }
  if (cover <= 0.0) return vec4(0.0);
  vec3 glow = vec3(0.0);
  for (int index = 0; index < 4; index += 1) {
    vec2 beside = place + (vec2(index % 2, index / 2) - 0.5) * 5200.0;
    glow += getGlow(beside) * reachLight(length(beside) / reach, 0.35);
  }
  vec3 light = glow * (rise > 0.0 ? 26.0 : 9.0);
  light += getNight((rise > 0.0 ? 0.05 : 0.20) * clamp(0.6 + (body - toward) * 3.5, 0.15, 1.6), 0.35);
  vec4 air = getAir(to, far);
  return vec4(light * air.a + air.rgb, 1.0) * cover;
}
void main() {
  vec3 to = normalize(way);
  vec4 low = getCloud(to, 4600.0, 3400.0, 0.50);
  vec4 high = getCloud(to, 7800.0, 7600.0, 0.34);
  bool isAbove = to.y < 0.0;
  vec4 first = isAbove ? high : low;
  vec4 second = isAbove ? low : high;
  color = (first + second * (1.0 - first.a)) * fade;
}`;
