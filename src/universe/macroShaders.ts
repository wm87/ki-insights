import { ONE_EURO } from "../domain/landmarks";
import { LAMP_HEIGHT } from "../features/robot/robotActor";
import { STUDIO } from "../lib/studioShader";
import { TABLE_LEVEL } from "./layer";

/**
 * What stands on the table, in millimetres from O. Milli stands between the marks for 0 and for
 * 1 mm, so that he is as tall as the gap is wide. The coin has the measures of the real one. Its
 * place, the ruler and the table are invented.
 */
export const RULER = {
  left: -6.5,
  right: 155.5,
  /** The edge with the marks lies behind him, towards the coin. */
  back: -2.6,
  front: 16.4,
  /** The place of the mark for 0. */
  zero: -0.5,
  marks: 150,
  corner: 1.5,
} as const;

export const COIN = {
  x: -2.4,
  z: -9 - (ONE_EURO.diameter / 2) * 1e3,
  radius: (ONE_EURO.diameter / 2) * 1e3,
  height: ONE_EURO.thickness * 1e3,
} as const;

/** How long the marks are from the edge on, and how wide and deep they are cut, in millimetres. */
export const MARK = { short: 3.7, middle: 4.7, long: 5.8, width: 0.1, depth: 0.075 } as const;

/** Where somebody has touched the ruler: the middle and the size of a square around it. */
export const FINGER = { x: 9.6, z: 6.6, size: 20 } as const;

const real = (value: number) => value.toFixed(5);

const PLACES = `
/** The figure is ${real(LAMP_HEIGHT)} units tall up to its lamp, and that is one millimetre. */
const float MM = ${real(LAMP_HEIGHT)};
/** Left, back, right and front edge. Its upper side is the zero of the height. */
const vec4 RULER = vec4(${[RULER.left, RULER.back, RULER.right, RULER.front].map(real).join(", ")}) * MM;
const float CORNER = ${real(RULER.corner)} * MM;
const vec2 COIN = vec2(${real(COIN.x)}, ${real(COIN.z)}) * MM;
const float COIN_RADIUS = ${real(COIN.radius)} * MM;
const float TABLE_TOP = ${real(TABLE_LEVEL * 1e3)} * MM;
const float COIN_TOP = TABLE_TOP + ${real(COIN.height)} * MM;
`;

const CHANCE = `
/** Four numbers from 0 to 1 for four cells, the same on every graphics card. */
vec4 chances(ivec4 x, ivec4 y) {
  uvec4 mixed = (uvec4(x) * 1597334673u ^ uvec4(y) * 3812015801u) * 1597334673u;
  mixed ^= mixed >> 15u;
  return vec4((mixed * 2246822519u) >> 8u) / 16777215.0;
}
/** Soft hills between 0 and 1, one per unit. */
float hills(vec2 spot) {
  vec2 cell = floor(spot);
  vec2 rest = spot - cell;
  rest = rest * rest * (3.0 - 2.0 * rest);
  ivec2 corner = ivec2(cell);
  vec4 four = chances(corner.x + ivec4(0, 1, 0, 1), corner.y + ivec4(0, 0, 1, 1));
  vec2 pair = mix(four.xz, four.yw, rest.x);
  return mix(pair.x, pair.y, rest.y);
}
/** 1 at 0 and next to nothing from 2 on, to both sides. */
float peak(float way) {
  return exp(-way * way);
}
`;

/**
 * Only here the studio has a wide window behind the coin. It draws the bright line along every far
 * edge that a photographer of small things would want.
 */
const WINDOW = `
vec3 window(vec3 to, float rough) {
  if (to.z > -0.02) return vec3(0.0);
  vec2 behind = to.xy / -to.z;
  return panel(behind - vec2(-0.25, 0.72), vec2(1.25, 0.2), 0.1 + rough * 1.1) * vec3(0.72, 0.8, 0.9);
}
`;

/** Everything that shines on the table. Expects `day`, `room`, `glow` and the studio before it. */
const SKY = `${WINDOW}
vec3 sky(vec3 to, float rough) {
  return (studio(to, rough) + window(to, rough)) * room;
}
/** The studio is as small as what stands in it: a few centimetres further on it gets dark. */
float getNearness(vec3 spot) {
  float far = length(spot.xz - vec2(0.0, -4.0 * MM)) / (26.0 * MM);
  return 1.0 / (1.0 + far * far);
}
/** What comes from the lamp of the figure, once it is all that is left. */
vec3 lamplight(vec3 spot) {
  float far = length(spot.xz) / MM;
  return vec3(0.05, 0.30, 0.42) * glow / (1.0 + far * far / 5600.0);
}
/** The lamp that throws the shadows. */
vec3 sunshine(vec3 spot) {
  return vec3(1.55, 1.5, 1.44) * room * getNearness(spot);
}
`;

const COIN_LIGHT = `
const vec3 GOLD = vec3(0.98, 0.69, 0.29);
const vec3 SILVER = vec3(0.74, 0.72, 0.68);

/** Worn metal: more of a mirror than of a paint. */
vec3 coinLight(vec3 spot, vec3 normal, vec3 toEye, vec3 metal, float rough) {
  vec3 back = reflect(-toEye, normal);
  vec3 light = sky(back, rough) * smoothstep(-0.7, 0.25, back.y) * mix(0.35, 1.0, getNearness(spot));
  // Gold under a blue lamp would turn green, as it never does for an eye that knows gold.
  light = mix(light, vec3(dot(light, vec3(0.3, 0.45, 0.25))), 0.75);
  vec3 halfway = normalize(sun + toEye);
  float sharp = 2.0 / (rough * rough * rough + 0.004);
  float gleam = pow(max(0.0, dot(normal, halfway)), sharp) * (sharp + 8.0) * 0.04;
  float towards = max(0.0, dot(normal, sun));
  // The rim gets the light that the steel in front of it sends back.
  float upright = 1.0 - abs(normal.y);
  light += sunshine(spot) * (towards * mix(0.26, 0.55, upright) + gleam * step(0.001, towards));
  light += vec3(0.16, 0.15, 0.14) * upright * max(0.0, normal.z) * room * getNearness(spot);
  // Coins are touched too often to sparkle.
  light /= 1.0 + 0.3 * max(light.r, max(light.g, light.b));
  light += lamplight(spot) * 0.4;
  // Close to the table less light gets there.
  return metal * light * 1.15 * mix(0.22, 1.0, smoothstep(TABLE_TOP, TABLE_TOP + MM * 1.3, spot.y));
}

/**
 * Three ribbed and three smooth parts, with 29 ribs each. Answers with how much the rim leans to the
 * side, how deep in a groove a place is, and whether there are ribs at all.
 */
vec3 getRibs(vec2 way, float height) {
  float sector = (atan(way.x, way.y) / 6.2831853 + 0.5 + 0.045) * 6.0;
  float inside = fract(sector);
  float isRibbed = step(0.5, fract(floor(sector) * 0.5)) *
    smoothstep(0.0, 0.012, inside) * smoothstep(1.0, 0.988, inside);
  float high = (height - TABLE_TOP) / (COIN_TOP - TABLE_TOP);
  isRibbed *= smoothstep(0.02, 0.08, high) * smoothstep(0.98, 0.92, high);
  float wave = inside * 29.0 * 6.2831853;
  return vec3(sin(wave) * 0.85, 0.5 - 0.5 * cos(wave), isRibbed);
}

/** How far it is to the rim of the coin, as if it had no upper and no lower end, or -1. */
float meetCoin(vec3 from, vec3 to) {
  vec2 way = from.xz - COIN;
  float a = dot(to.xz, to.xz);
  float b = dot(way, to.xz);
  float root = b * b - a * (dot(way, way) - COIN_RADIUS * COIN_RADIUS);
  if (root < 0.0 || a < 1e-6) return -1.0;
  return (-b - sqrt(root)) / a;
}

/** The same with both ends. */
float findCoin(vec3 from, vec3 to) {
  float far = meetCoin(from, to);
  float height = from.y + to.y * far;
  return far > 0.0 && height > TABLE_TOP && height < COIN_TOP ? far : -1.0;
}

/**
 * How much of a blurred look past the coin still meets it. The softness to the sides and in height
 * is in units. Without the second one, the few looks of the steel would draw lines of gold.
 */
float coverCoin(vec3 from, vec3 to, float height, vec2 soft) {
  vec2 way = from.xz - COIN;
  float miss = abs(way.x * to.z - way.y * to.x) / max(1e-4, length(to.xz));
  return smoothstep(COIN_RADIUS, COIN_RADIUS - soft.x, miss) *
    smoothstep(TABLE_TOP - soft.y, TABLE_TOP + soft.y, height) *
    smoothstep(COIN_TOP + soft.y, COIN_TOP - soft.y, height);
}

/** The rim of the coin as it looks in the mirror of something else. */
vec3 glimpseCoin(vec3 spot, vec3 from) {
  vec3 normal = vec3((spot.xz - COIN) / COIN_RADIUS, 0.0).xzy;
  vec3 ribs = getRibs(spot.xz - COIN, spot.y);
  normal = normalize(normal + vec3(normal.z, 0.0, -normal.x) * ribs.x * ribs.z * 0.6);
  return coinLight(spot, normal, -from, GOLD, 0.5) * mix(0.9, 0.55 + 0.4 * (1.0 - ribs.y), ribs.z);
}
`;

const SCENE_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
/** In units of the figure, like everything here. */
uniform vec3 eye;
/** Towards the lamp that throws the shadows. */
uniform vec3 sun;
/** 0: the film always plays at night. */
uniform float day;
/** How much of the light of the studio there is. Goes out while the camera leaves the table. */
uniform float room;
/** How brightly the lamp of the figure lights the table instead. */
uniform float glow;
`;

export const SOLID_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
in vec3 point;
in vec3 normal;
out vec3 place;
out vec3 facing;
void main() {
  place = point;
  facing = normal;
  gl_Position = view * vec4(point, 1.0);
}`;

/** How much of a cell of the picture of all digits belongs to one of them, in heights of a digit. */
export const DIGIT_CELL = 1.5;
/** 0 to 9, and the letter m. */
export const DIGIT_COUNT = 11;

const ENGRAVING = `
const float MARK_HALF = ${real(MARK.width / 2)} * MM;
const float MARK_DEPTH = ${real(MARK.depth)} * MM;
/** For every place the way from the nearest stroke and its length, in heights of a digit. */
uniform sampler2D strokes;
/** Height of the digits. Their lower edge is where the long marks end. */
const float DIGIT = 1.5 * MM;
const float STROKE = 0.075 * MM;
const float LONG_END = RULER.y + ${real(MARK.long)} * MM;

/** The front end of a mark. */
float getMarkEnd(int number) {
  float extent = number % 10 == 0 ? ${real(MARK.long)} : number % 5 == 0 ? ${real(MARK.middle)} : ${real(MARK.short)};
  return RULER.y + extent * MM;
}

vec3 getStroke(int digit, vec2 spot) {
  if (max(abs(spot.x), abs(spot.y)) > ${real(DIGIT_CELL * 0.49)}) return vec3(9.0);
  vec2 cell = spot / ${real(DIGIT_CELL)} + 0.5;
  return textureLod(strokes, vec2((float(digit) + cell.x) / ${real(DIGIT_COUNT)}, cell.y), 0.0).rgb;
}

/** The way from the nearest stroke of a number or letter and its length, in units of the figure. */
vec3 findStroke(vec2 spot) {
  // Millimetres to the right of 0, and the last number to the left of it.
  float along = spot.x / MM - ${real(RULER.zero)};
  int ten = clamp(int(floor(along / 10.0)), 0, ${RULER.marks / 10});
  vec2 local = vec2(spot.x - (float(ten) * 10.0 + ${real(RULER.zero)}) * MM, LONG_END - spot.y) / DIGIT;
  local -= vec2(0.52, 0.5);
  int count = ten >= 10 ? 3 : ten >= 1 ? 2 : 1;
  int column = clamp(int(floor(local.x / 0.74 + 0.5)), 0, count - 1);
  int value = column == count - 1 ? 0 : column == count - 2 ? ten % 10 : 1;
  float middle = float(column) * 0.74;
  if (ten == 0 && local.x > 0.4) {
    // Which unit it is stands beside the 0.
    value = 10;
    middle = local.x < 1.52 ? 1.02 : 2.02;
  }
  return getStroke(value, local - vec2(middle, 0.0)) * DIGIT;
}
`;

const SHADE = `
uniform sampler2DShadow shade;
uniform mat4 lamp;
/** Middle and radius of the big parts of the figure. */
uniform vec4 blockers[4];
/** 0 while the figure is too small to throw a shadow. */
uniform float figure;

/** How much of the lamp arrives at a place of the ruler. Softer where the shadow gets long. */
float getSun(vec3 spot) {
  vec3 seen = (lamp * vec4(spot, 1.0)).xyz * 0.5 + 0.5;
  float extent = 0.0011 + 0.0011 * length(spot.xz);
  // Beside the picture of the lamp there is nothing that could throw a shadow.
  if (figure <= 0.0 || min(seen.x, seen.y) < extent || max(seen.x, seen.y) > 1.0 - extent) return 1.0;
  float light = 0.0;
  for (int index = 0; index < 20; index += 1) {
    float angle = float(index) * 2.3999632;
    vec2 shift = vec2(cos(angle), sin(angle)) * sqrt((float(index) + 0.5) / 20.0) * extent;
    light += textureLod(shade, vec3(seen.xy + shift, seen.z - 0.0012), 0.0);
  }
  return mix(1.0, light / 20.0, figure);
}

/** How much light from all sides gets past the figure. */
float getOpenness(vec3 spot) {
  if (figure <= 0.0 || dot(spot.xz, spot.xz) > 400.0) return 1.0;
  float open = 1.0;
  for (int index = 0; index < 4; index += 1) {
    vec3 way = blockers[index].xyz - spot;
    float near = dot(way, way);
    float extent = blockers[index].w * blockers[index].w;
    open *= 1.0 - 0.8 * max(0.0, way.y / sqrt(near)) * min(1.0, extent / near);
  }
  return mix(1.0, open, figure);
}
`;

/**
 * Brushed steel with everything that is cut into it. The grooves run along the ruler, so that every
 * light in its mirror is drawn out towards the camera.
 */
export const RULER_FRAGMENT = `${SCENE_HEAD}${PLACES}
uniform mat4 view;
/** What the figure looks like in the ruler, seen from this camera. Fades with the height. */
uniform sampler2D mirrored;
/** How much of it is there, from 0 to 1. */
uniform float clarity;
/** The film of grease that a finger has left, seen from above. */
uniform sampler2D finger;
/** 1 divided by the size of the picture in pixels. */
uniform vec2 pixels;
/** Fewer looks for slow devices. */
uniform int looks;
in vec3 place;
in vec3 facing;
out vec4 color;
${CHANCE}${STUDIO}${SKY}${COIN_LIGHT}${ENGRAVING}${SHADE}
const vec3 STEEL = vec3(0.63, 0.635, 0.65);

/** Slope across the grooves, how much of it is too fine for this picture, and how bright they are. */
vec3 getGrooves(vec2 spot, vec2 footprint) {
  float slope = 0.0;
  float hidden = 0.0;
  float bright = 0.0;
  float across = 0.31;
  float strength = 0.015;
  for (int index = 0; index < 9; index += 1) {
    float pace = across * footprint.y;
    float seen = 1.0 - smoothstep(0.28, 0.85, pace);
    vec2 stretched = vec2(spot.x * across * 0.012 + float(index) * 31.7, spot.y * across);
    // What tells steel from a blur are the finest lines that the picture can hold. Wide bands stay
    // in the background.
    float wave = (hills(stretched) - 0.5) * 2.0 * seen * mix(0.3, 1.0, smoothstep(0.004, 0.09, pace));
    slope += wave * strength;
    bright += wave * 0.17;
    hidden += strength * strength * (1.0 - seen * seen) * 0.31;
    across *= 2.3;
    strength *= 1.27;
  }
  return vec3(slope, hidden, bright);
}

/** One fine scratch in every cell of a turned grid: how it tilts the surface. */
vec2 getScratch(vec2 spot, float extent, float turn, float pixel) {
  float s = sin(turn);
  float c = cos(turn);
  vec2 turned = vec2(c * spot.x + s * spot.y, c * spot.y - s * spot.x) / extent;
  ivec2 cell = ivec2(floor(turned));
  vec2 rest = fract(turned);
  int key = int(turn * 100.0);
  vec4 ends = chances(cell.x + key + ivec4(0, 11, 23, 37), cell.y + ivec4(5, 17, 31, 43));
  vec4 kind = chances(cell.x - key + ivec4(3, 13, 29, 41), cell.y + ivec4(7, 19, 37, 47));
  vec2 from = ends.xy * 0.84 + 0.08;
  vec2 whole = ends.zw * 0.84 + 0.08 - from;
  rest += 0.05 * sin(rest.yx * 5.0 + kind.x * 6.0);
  float share = clamp(dot(rest - from, whole) / dot(whole, whole), 0.0, 1.0);
  vec2 way = (rest - from - whole * share) * extent;
  float wide = mix(0.009, 0.03, kind.y * kind.z);
  float seen = max(wide, pixel);
  float far = length(way) / seen;
  float fade = smoothstep(0.0, 0.2, share) * smoothstep(1.0, 0.6, share) * step(kind.w, 0.62);
  vec2 tilt = way / seen * exp(-far * far * 1.6) * (wide / seen) * fade * 0.75;
  return vec2(c * tilt.x - s * tilt.y, s * tilt.x + c * tilt.y);
}

/** Four grids over each other, from short and frequent to long and rare. */
const vec4 SCRATCHES = vec4(3.1, 5.3, 13.0, 29.0);
const vec4 TURNS = vec4(1.9, 0.4, 2.7, 0.9);

/** What the figure looks like at the places that a groove lets the eye see. */
vec4 glimpseFigure(vec3 spot, vec3 toEye, float tilt, float spread) {
  vec2 ahead = -normalize(toEye.xz + vec2(0.0, 1e-5));
  float way = dot(-spot.xz, ahead);
  if (clarity <= 0.0 || way < -0.3) return vec4(0.0);
  vec4 sum = vec4(0.0);
  for (int index = 0; index < looks; index += 1) {
    // Evenly spread chances of a bell.
    float share = (float(index) + 0.5) / float(looks) * 2.0 - 1.0;
    float bell = share * (1.25 + 0.9 * share * share);
    vec3 normal = normalize(vec3(0.0, 1.0, tilt + spread * bell));
    vec3 back = reflect(-toEye, normal);
    float pace = dot(back.xz, ahead);
    if (pace < 0.05) continue;
    vec3 hit = spot + back * max(0.0, way) / pace;
    float height = max(0.0, hit.y);
    if (height > 5.0) continue;
    vec4 seen = view * vec4(hit.x, -height, hit.z, 1.0);
    vec2 at = seen.xy / seen.w * 0.5 + 0.5;
    if (min(at.x, at.y) < 0.0 || max(at.x, at.y) > 1.0) continue;
    // As blurred as the gap to the next look is wide, and a little to the sides.
    float gap = (1.75 * spread / float(looks) + 0.02) * max(0.1, way) / max(0.2, seen.w) / pixels.y;
    vec4 found = textureLod(mirrored, at, clamp(log2(max(1.0, gap)), 0.0, 5.0));
    float expected = 0.3 * exp(-height * 1.5);
    float cover = clamp(found.a / expected * 1.4, 0.0, 1.0) * smoothstep(5.0, 2.2, height);
    sum += vec4(found.rgb / max(found.a, 1e-5) * cover, cover);
  }
  return sum / float(looks) * clarity;
}

void main() {
  vec3 toEye = normalize(eye - place);
  vec3 normal = normalize(facing);
  vec2 spot = place.xz;
  vec2 along = vec2(dFdx(place.x), dFdy(place.x));
  vec2 across = vec2(dFdx(place.z), dFdy(place.z));
  vec2 footprint = vec2(length(along), length(across));
  float pixel = max(footprint.x, footprint.y);
  // The broken edge is a bright line, until it gets thinner than a pixel and would only flicker.
  if (normal.y > 0.02) normal = normalize(mix(normal, vec3(0.0, 1.0, 0.0), smoothstep(0.02, 0.07, pixel / MM)));
  float isTop = smoothstep(0.985, 0.999, normal.y);
  float sunlit = isTop > 0.0 ? getSun(place) : 1.0;

  vec3 grooves = getGrooves(spot, footprint);
  vec2 tilt = vec2(0.0, grooves.x);
  vec2 touched = spot / MM - vec2(${real(FINGER.x)}, ${real(FINGER.z)});
  float grease = texture(finger, touched / ${real(FINGER.size)} + 0.5).r * isTop;
  float ink = 0.0;
  float glint = 0.0;
  vec3 pit = vec3(0.0);
  if (isTop > 0.0) {
    for (int index = 0; index < 4; index += 1) {
      tilt += getScratch(spot + float(index) * 37.0, SCRATCHES[index], TURNS[index], pixel);
    }

    // The nearest mark: a trench with four walls.
    int number = clamp(int(round(spot.x / MM - ${real(RULER.zero)})), 0, ${RULER.marks});
    float middle = (float(number) + ${real(RULER.zero)}) * MM;
    vec2 fromMark = vec2(spot.x - middle, spot.y - getMarkEnd(number));
    vec2 beyond = vec2(abs(fromMark.x) - MARK_HALF, fromMark.y);
    float toMark = length(max(beyond, 0.0)) + min(max(beyond.x, beyond.y), 0.0);
    vec2 outwards = beyond.y > 0.0 && beyond.x > 0.0
      ? normalize(max(beyond, 1e-5)) * vec2(sign(fromMark.x), 1.0)
      : beyond.x > beyond.y ? vec2(sign(fromMark.x), 0.0) : vec2(0.0, 1.0);
    // How much of the pixel lies over the trench, also if the pixel is wider than the trench.
    float half_ = footprint.x * 0.5 + 1e-5;
    float covered = max(0.0, min(fromMark.x + half_, MARK_HALF) - max(fromMark.x - half_, -MARK_HALF)) / (2.0 * half_);
    covered = mix(covered, 0.1, smoothstep(0.5, 1.2, footprint.x / MM));
    ink = covered * clamp(0.5 - fromMark.y / max(footprint.y, 1e-5), 0.0, 1.0);

    vec3 stroke = findStroke(spot);
    float toStroke = stroke.z - STROKE;
    float inkOfDigit = clamp(0.5 - toStroke / max(pixel, 1e-5), 0.0, 1.0);
    bool isDigit = toStroke < toMark;
    float edge = isDigit ? toStroke : toMark;
    float width = isDigit ? pixel : beyond.x > beyond.y ? footprint.x : footprint.y;
    if (isDigit) outwards = stroke.xy / max(length(stroke.xy), 1e-5);
    ink = max(ink, inkOfDigit);

    // The tool has pushed up a burr on both sides of its way.
    float fine = 1.0 - smoothstep(0.02, 0.09, width);
    // Harder in some places than in others, but only slowly along the way of the tool.
    float uneven = 0.75 + 0.5 * hills(vec2(dot(spot, outwards.yx * vec2(-1.0, 1.0)) * 0.8, float(number)));
    float inner = peak((edge - 0.022) / 0.026);
    float outer = peak((edge - 0.095) / 0.034);
    tilt += outwards * (outer * 0.42 - inner * 0.95) * fine * uneven;
    glint = (1.0 - fine) * peak(max(edge, 0.0) / max(width, 0.05)) * (1.0 - ink) * (1.0 - smoothstep(0.1, 0.3, width));

    if (ink > 0.0) {
      // Looks into the trench: to the floor or to the first wall that is in the way.
      vec3 into = -toEye;
      vec3 end = vec3(0.0, -MARK_DEPTH, 0.0);
      vec3 inside = vec3(0.0, 1.0, 0.0);
      float way = MARK_DEPTH / max(1e-3, -into.y);
      if (!isDigit) {
        float toWall = (into.x > 0.0 ? MARK_HALF - fromMark.x : -MARK_HALF - fromMark.x) / (abs(into.x) < 1e-4 ? 1e-4 : into.x);
        if (toWall < way) { way = max(0.0, toWall); inside = vec3(-sign(into.x), 0.0, 0.0); }
        float toEnd = into.z > 0.0 ? -fromMark.y / into.z : 1e5;
        if (toEnd < way) { way = max(0.0, toEnd); inside = vec3(0.0, 0.0, -1.0); }
      } else if (-toStroke < 0.09) {
        inside = normalize(vec3(-outwards.x, 0.35, -outwards.y));
        way *= 0.5;
      }
      end = vec3(fromMark.x, 0.0, fromMark.y) + into * way;
      // The lamp reaches the lower parts only where the opposite edge lets it pass.
      vec3 rise = end + sun * (-end.y / sun.y);
      float lit = isDigit
        ? smoothstep(-0.05, 0.05, -toStroke - 0.12)
        : smoothstep(0.03, -0.03, abs(rise.x) - MARK_HALF) * smoothstep(0.03, -0.03, rise.z);
      float grain = 0.8 + 0.4 * hills(vec2(end.x * 9.0 + end.y * 12.0, end.z * 3.0));
      grain = mix(grain, 1.0, smoothstep(0.02, 0.07, pixel));
      vec3 paint = vec3(0.030, 0.031, 0.034) * grain;
      float up = 1.0 + end.y / MARK_DEPTH * 0.75;
      pit = paint * (sunshine(place) * max(0.0, dot(inside, sun)) * lit * sunlit + vec3(0.35, 0.4, 0.5) * room * up);
      // Each wall catches the lamp that stands opposite.
      pit += mix(vec3(0.030, 0.018, 0.009), vec3(0.007, 0.022, 0.030), inside.x * 0.5 + 0.5) * (1.0 - inside.y) * up * up * room;
    }
  }

  vec3 bumpy = normalize(normal + vec3(tilt.x, 0.0, tilt.y) * mix(0.35, 1.0, isTop));
  float spread = sqrt(0.008 + grooves.y + grease * 0.02);
  float near = getNearness(place);
  float open = isTop > 0.0 ? getOpenness(place) : smoothstep(TABLE_TOP - MM * 0.3, 0.0, place.y);

  // The mirror of the steel, drawn out across the grooves.
  vec3 mirror = vec3(0.0);
  vec4 gold = vec4(0.0);
  for (int index = 0; index < 5; index += 1) {
    float bell = float(index - 2) * 0.62;
    float share = index == 2 ? 0.28 : index == 1 || index == 3 ? 0.22 : 0.14;
    vec3 back = reflect(-toEye, normalize(bumpy + vec3(0.0, 0.0, spread * bell)));
    back.y = isTop > 0.0 ? abs(back.y) : back.y;
    float far = back.z < 0.0 ? meetCoin(place, back) : -1.0;
    vec3 hit = place + back * far;
    float cover = far > 0.0 ? coverCoin(place, back, hit.y, far * vec2(0.12, 0.7 * spread)) : 0.0;
    hit.y = clamp(hit.y, TABLE_TOP, COIN_TOP);
    gold += vec4(hit, 1.0) * share * cover;
    mirror += sky(back, 0.2 + spread * 0.5) * share * (1.0 - cover);
  }
  // A lamp in steel is never quite as bright as the lamp.
  mirror /= 1.0 + 0.45 * max(mirror.r, max(mirror.g, mirror.b));
  mirror = mix(mirror, vec3(dot(mirror, vec3(0.3, 0.45, 0.25))), 0.4);
  if (gold.a > 0.0) {
    vec3 hit = gold.xyz / gold.a;
    vec3 rim = vec3((hit.xz - COIN) / COIN_RADIUS, 0.0).xzy;
    mirror += coinLight(hit, rim, normalize(place - hit), GOLD, 0.5) * 0.8 * gold.a;
  }
  if (isTop > 0.0) {
    vec4 milli = glimpseFigure(place, toEye, bumpy.z / bumpy.y, spread * 0.8);
    mirror = mix(mirror, milli.a > 0.0 ? milli.rgb / milli.a : vec3(0.0), milli.a) * mix(1.0, open, 0.45);
  } else mirror *= open;

  // The lamp itself, as a streak.
  vec3 halfway = normalize(sun + toEye);
  float up = max(0.05, dot(halfway, normal));
  vec2 lean = halfway.xz / up - bumpy.xz / max(0.2, bumpy.y);
  float broad = spread * 1.9 + 0.12;
  float streak = exp(-lean.x * lean.x / 0.05 - lean.y * lean.y / (2.0 * broad * broad)) / broad;
  // A small lamp behind the coin, which brushed steel turns into a column of light.
  vec3 toLamp = normalize(vec3(9.0, 15.0, -30.0) * MM - place);
  halfway = normalize(toLamp + toEye);
  up = max(0.05, dot(halfway, normal));
  lean = halfway.xz / up - bumpy.xz / max(0.2, bumpy.y);
  float column = exp(-lean.x * lean.x / 0.022 - lean.y * lean.y / (2.0 * broad * broad)) / broad;
  // A satin finish scatters some of it, and only there a shadow can be seen.
  vec3 around = mix(vec3(0.05, 0.06, 0.08), vec3(0.20, 0.24, 0.29), bumpy.y * 0.5 + 0.5) * room * near;
  vec3 sunlight = sunshine(place) * sunlit;
  float towards = max(0.0, dot(bumpy, sun));
  vec3 satin = around * open + sunlight * towards * 0.55;
  mirror *= mix(0.3, 1.0, near);
  vec3 light = STEEL * (mirror * mix(0.72, 0.62, grease) + satin * mix(0.17, 0.2, grease) + sunlight * streak * 0.3);
  light *= 1.0 + grooves.z * isTop;
  light += STEEL * vec3(1.1, 1.08, 1.05) * column * room * near * mix(0.11, 0.085, grease) * mix(0.4, 1.0, open) * isTop;
  light += STEEL * lamplight(place) * 0.32;
  light += STEEL * glint * (around + sunlight * 0.4) * 0.35;
  light = mix(light, pit, ink);
  color = vec4(light, 1.0);
}`;

/** Two metals, a rim with interrupted ribs and a plain 1, which is not the official picture. */
export const COIN_FRAGMENT = `${SCENE_HEAD}${PLACES}
/** Heights of what is stamped on it, seen from above. */
uniform sampler2D stamp;
in vec3 place;
in vec3 facing;
out vec4 color;
${CHANCE}${STUDIO}${SKY}${COIN_LIGHT}
const float CORE = 0.72;

float getHeight(vec2 at, float level) {
  return textureLod(stamp, at, level).r;
}

void main() {
  vec3 toEye = normalize(eye - place);
  vec3 normal = normalize(facing);
  vec2 way = place.xz - COIN;
  float far = length(way) / COIN_RADIUS;
  vec3 metal = GOLD;
  float rough = 0.42;
  float open = 1.0;
  if (normal.y < 0.6) {
    vec3 ribs = getRibs(way, place.y);
    vec3 side = normalize(vec3(way.y, 0.0, -way.x));
    normal = normalize(normal + side * ribs.x * ribs.z);
    open = mix(1.0, 1.0 - 0.62 * smoothstep(0.2, 0.95, ribs.y), ribs.z);
    // Handling has polished what stands out and left dirt in between.
    rough = mix(0.36, 0.5, ribs.y * ribs.z);
    metal *= 0.84 + 0.32 * hills(vec2(atan(way.x, way.y) * 140.0, place.y * 0.5));
  } else {
    float turn = -0.21;
    vec2 turned = vec2(cos(turn) * way.x - sin(turn) * way.y, sin(turn) * way.x + cos(turn) * way.y);
    vec2 at = turned / COIN_RADIUS * 0.5 + 0.5;
    vec2 slope = vec2(0.0);
    // Never finer than a pixel, or the letters would crumble.
    float finest = log2(max(1.0, max(length(dFdx(at)), length(dFdy(at))) * 1024.0));
    for (int index = 0; index < 3; index += 1) {
      float level = max(float(index) * 0.9 + 0.6, finest);
      float step_ = exp2(level) / 1024.0;
      slope += vec2(
        getHeight(at + vec2(step_, 0.0), level) - getHeight(at - vec2(step_, 0.0), level),
        getHeight(at + vec2(0.0, step_), level) - getHeight(at - vec2(0.0, step_), level)
      ) * (0.55 - 0.1 * float(index));
    }
    slope = vec2(cos(turn) * slope.x + sin(turn) * slope.y, cos(turn) * slope.y - sin(turn) * slope.x);
    float groove = far - CORE;
    slope += way / max(length(way), 1e-3) * (peak((groove - 0.006) / 0.005) - peak((groove + 0.006) / 0.005)) * 0.5;
    metal = mix(SILVER, GOLD, smoothstep(-0.003, 0.003, groove));
    float raised = getHeight(at, max(1.0, finest));
    vec2 wear = way * 0.5;
    slope += (vec2(hills(wear * 1.9), hills(wear * 1.9 + 50.0)) - 0.5) * 0.05;
    normal = normalize(normal - vec3(slope.x, 0.0, slope.y) * 1.25);
    rough = mix(0.4, 0.27, raised);
    // Dirt gathers beside everything that stands out.
    float around = getHeight(at, 4.0);
    open = mix(1.0, 0.62, clamp((around - raised) * 1.6, 0.0, 1.0));
    metal *= (0.9 + 0.2 * hills(way * 0.21 + 3.0)) * mix(0.84, 1.16, raised);
  }
  color = vec4(coinLight(place, normal, toEye, metal, rough) * open, 1.0);
}`;

/** Dark lacquer over wood. Shows the ruler and the coin a second time, upside down. */
export const TABLE_FRAGMENT = `${SCENE_HEAD}${PLACES}
in vec3 place;
in vec3 facing;
out vec4 color;
${CHANCE}${STUDIO}${SKY}${COIN_LIGHT}
float toRuler(vec2 spot) {
  vec2 middle = (RULER.xy + RULER.zw) * 0.5;
  vec2 beyond = abs(spot - middle) - (RULER.zw - RULER.xy) * 0.5 + CORNER;
  return length(max(beyond, 0.0)) + min(max(beyond.x, beyond.y), 0.0) - CORNER;
}
float toCoin(vec2 spot) {
  return length(spot - COIN) - COIN_RADIUS;
}

/** What stands between a place and the lamp. The higher the edge, the softer its shadow. */
float getShadow(vec2 spot) {
  vec2 lean = sun.xz / sun.y;
  float dark = 0.0;
  for (int index = 0; index < 8; index += 1) {
    float share = (float(index) + 0.5) / 8.0;
    float low = share * -TABLE_TOP;
    float high = share * (COIN_TOP - TABLE_TOP);
    float soft = 0.2 + 0.14 * low;
    dark = max(dark, smoothstep(soft, -soft, toRuler(spot + lean * low)));
    soft = 0.2 + 0.14 * high;
    dark = max(dark, smoothstep(soft, -soft, toCoin(spot + lean * high)));
  }
  return 1.0 - dark;
}

/** The side of the ruler as it looks in the lacquer, or nothing. */
vec4 glimpseRuler(vec3 from, vec3 to) {
  vec3 low = (vec3(RULER.x, TABLE_TOP, RULER.y) - from) / to;
  vec3 high = (vec3(RULER.z, 0.0, RULER.w) - from) / to;
  vec3 first = min(low, high);
  vec3 last = max(low, high);
  float start = max(first.x, max(first.y, first.z));
  if (start <= 0.0 || start > min(last.x, min(last.y, last.z))) return vec4(0.0);
  vec3 normal = start == first.x ? vec3(-sign(to.x), 0.0, 0.0) : vec3(0.0, 0.0, -sign(to.z));
  float height = (from.y + to.y * start - TABLE_TOP) / MM;
  vec3 light = sky(reflect(to, normal), 0.5) * 0.4 + sunshine(from) * max(0.0, dot(normal, sun)) * 0.35;
  return vec4(vec3(0.63, 0.64, 0.65) * light * smoothstep(-0.2, 0.9, height), 1.0);
}

void main() {
  vec3 toEye = normalize(eye - place);
  vec3 normal = normalize(facing);
  float isTop = smoothstep(0.9, 0.99, normal.y);
  vec2 spot = place.xz;
  float pixel = max(length(dFdx(spot)), length(dFdy(spot)));

  // Black ash: only its open pores can be seen under the lacquer.
  vec2 board = spot / MM;
  float wander = hills(board * vec2(0.021, 0.05)) * 5.0;
  vec2 fibre = vec2(board.x * 0.31, (board.y + wander) * 6.2);
  float row = floor(fibre.y);
  fibre.x += chances(ivec4(row), ivec4(3)).x * 19.0;
  float ring = smoothstep(0.35, 0.75, hills(vec2(3.7, (board.y + wander) * 0.36)));
  float isPore = step(chances(ivec4(floor(fibre.x)), ivec4(row)).x, 0.08 + 0.4 * ring);
  vec2 inPore = fract(fibre);
  float groove = isPore * smoothstep(0.0, 0.18, inPore.x) * smoothstep(1.0, 0.7, inPore.x);
  float side = (inPore.y - 0.5) * 2.0;
  groove *= smoothstep(1.0, 0.45, abs(side)) * (1.0 - smoothstep(0.05, 0.16, pixel / MM));
  vec3 wood = mix(vec3(0.0085, 0.008, 0.008), vec3(0.016, 0.012, 0.0095), ring) * (1.0 - 0.45 * groove);

  float open = 1.0;
  float lit = 1.0;
  if (isTop > 0.0) {
    lit = getShadow(spot);
    open = (1.0 - 0.8 * exp(-max(0.0, toRuler(spot)) / (MM * 0.55))) *
      (1.0 - 0.8 * exp(-max(0.0, toCoin(spot)) / (MM * 0.9)));
  }
  float close = getNearness(place);
  vec3 around = vec3(0.17, 0.21, 0.26) * room * close;
  vec3 light = wood * (around * open + sunshine(place) * lit * max(0.0, dot(normal, sun)));

  // Lacquer is flat, but never quite.
  vec2 swell = vec2(hills(spot * 0.021), hills(spot * 0.021 + 71.0)) - 0.5;
  vec3 smooth_ = normalize(normal + vec3(swell.x * 0.006, 0.0, swell.y * 0.006 + side * groove * 0.1) * isTop);
  vec3 back = reflect(-toEye, smooth_);
  float slope = max(0.0, dot(toEye, smooth_));
  float gloss = 0.04 + 0.96 * pow(1.0 - slope, 5.0);
  vec3 mirror = sky(back, 0.12) * mix(0.3, 0.62, close);
  if (isTop > 0.0 && back.y > 0.0) {
    float far = findCoin(place, back);
    if (far > 0.0) mirror = glimpseCoin(place + back * far, back);
    vec4 side = glimpseRuler(place, back);
    mirror = mix(mirror, side.rgb, side.a);
  }
  light += mirror * gloss * mix(1.0, open, 0.5) * (1.0 - 0.3 * groove);
  vec3 halfway = normalize(sun + toEye);
  light += sunshine(place) * lit * pow(max(0.0, dot(smooth_, halfway)), 900.0) * 6.0 * gloss;

  light += lamplight(place) * (0.06 + wood * 9.0) * isTop;
  light += vec3(0.024, 0.040, 0.056) * (1.0 - isTop) * smoothstep(-0.2, 0.7, normal.y) * (0.35 + room);
  color = vec4(light, 1.0);
}`;

/** Grains and fibres that have settled everywhere, or their shadows. */
export const DUST_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
uniform vec3 sun;
/** 1 presses everything flat along the light: the shadow. */
uniform float flat_;
/** Where the film is sharp, and how wide it blurs a point very far behind, both in units there. */
uniform vec2 lens;
in vec3 point;
in vec3 normal;
in vec3 middle;
in vec4 extent;
/** The height of what it lies on. */
in float ground;
out vec3 place;
out vec3 facing;
out float kind;
/** Grains that are blurred to many times their size only leave noise in the film. */
out float sharpness;
void main() {
  float s = sin(extent.w * 6.2831853);
  float c = cos(extent.w * 6.2831853);
  mat3 turn = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  place = middle + turn * (point * extent.xyz);
  facing = turn * (normal / extent.xyz);
  kind = fract(extent.w * 7.31);
  if (flat_ > 0.5) {
    vec2 lean = sun.xz / sun.y * max(0.0, place.y - ground);
    place = vec3(place.x - lean.x, ground + 0.004, place.z - lean.y);
  }
  gl_Position = view * vec4(place, 1.0);
  float blur = abs(gl_Position.w - lens.x) / lens.x * lens.y;
  // The fibres are drawn at their true size, so they count as they are thin.
  float size = min(extent.z, 0.12);
  sharpness = 1.0 / (1.0 + pow(blur / (size * 1.6), 3.0));
}`;

export const DUST_FRAGMENT = `${SCENE_HEAD}${PLACES}
uniform float flat_;
/** 0 for what lies too far away to be seen as a grain. */
uniform float opacity;
in vec3 place;
in vec3 facing;
in float kind;
in float sharpness;
out vec4 color;
${STUDIO}${SKY}
void main() {
  float share = opacity * sharpness;
  if (share < 0.02) discard;
  if (flat_ > 0.5) {
    color = vec4(0.0, 0.0, 0.0, 0.62 * share);
    return;
  }
  vec3 toEye = normalize(eye - place);
  vec3 normal = normalize(facing);
  vec3 paint = mix(vec3(0.44, 0.42, 0.39), vec3(0.62, 0.62, 0.64), kind);
  if (kind < 0.12) paint = vec3(0.55, 0.36, 0.16);
  float towards = dot(normal, sun);
  // Lint lets light through.
  vec3 light = paint * (vec3(1.5) * room * max(0.0, towards * 0.7 + 0.3) + vec3(0.2, 0.26, 0.33) * room * (normal.y * 0.35 + 0.65));
  float edge = pow(1.0 - max(0.0, dot(normal, toEye)), 3.0);
  light += sky(reflect(-toEye, normal), 0.7) * (0.03 + 0.35 * edge);
  color = vec4(light, 1.0) * share;
}`;

/** A line that is equally wide everywhere, such as those that show a measure in a drawing. */
export const MEASURE_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
uniform vec3 from;
uniform vec3 to;
/** Two divided by the size of the picture in pixels, and the width of the line in pixels. */
uniform vec2 pixels;
uniform float width;
out float side;
void main() {
  vec4 start = view * vec4(from, 1.0);
  vec4 end = view * vec4(to, 1.0);
  vec2 way = normalize((end.xy / end.w - start.xy / start.w) / pixels);
  side = float(gl_VertexID % 2) * 2.0 - 1.0;
  gl_Position = gl_VertexID < 2 ? start : end;
  gl_Position.xy += vec2(-way.y, way.x) * side * (width * 0.5 + 0.5) * pixels * gl_Position.w;
}`;

export const MEASURE_FRAGMENT = `#version 300 es
precision highp float;
uniform float opacity;
uniform float width;
in float side;
out vec4 color;
void main() {
  float reach = width * 0.5 + 0.5;
  color = vec4(vec3(0.92, 0.96, 1.0), 1.0) * opacity * smoothstep(reach, reach - 1.0, abs(side) * reach);
}`;

/** The lamp of the figure from so far away that it is smaller than a pixel. */
export const SPARK_VERTEX = `#version 300 es
precision highp float;
uniform mat4 view;
uniform vec3 spot;
/** Diameter in pixels of the picture. */
uniform float extent;
void main() {
  gl_Position = view * vec4(spot, 1.0);
  gl_PointSize = extent;
}`;

export const SPARK_FRAGMENT = `#version 300 es
precision highp float;
uniform float power;
out vec4 color;
void main() {
  float far = length(gl_PointCoord - 0.5) * 2.0;
  float light = smoothstep(0.42, 0.12, far) + 0.05 * pow(max(0.0, 1.0 - far), 2.0);
  // White in the middle, like a lamp that is brighter than the film can show.
  vec3 paint = mix(vec3(0.16, 0.72, 1.0), vec3(0.75, 0.95, 1.0), smoothstep(0.3, 0.0, far));
  color = vec4(paint * light * power, 0.0);
}`;

/**
 * What shows up in the shell and the visor of the figure: the lamps, the window, and in place of
 * the empty studio floor the steel with its marks and the golden rim behind him. When he looks up,
 * the large lamp above him would lie over his whole face like fog. His visor shows only its front
 * edge, and behind it the stars that he is looking at.
 */
export const FIGURE_STUDIO = `
const float room = 1.0;
/** Between the looks for a glass and for lacquer lies nothing. */
const float GLASS_ROUGHNESS = 0.05;
float getChance(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}
/** One star at most in each cell of the sky, and always a round point, however the glass bends. */
vec3 stars(vec3 to) {
  vec2 dome = to.xz / max(0.2, 1.0 + to.y) * 13.0;
  vec2 across = dFdx(dome);
  vec2 down = dFdy(dome);
  float area = across.x * down.y - across.y * down.x;
  vec2 cell = floor(dome);
  vec2 way = dome - cell - 0.2 - 0.6 * vec2(getChance(cell), getChance(cell + 71.0));
  vec2 pixels = vec2(way.x * down.y - way.y * down.x, way.y * across.x - way.x * across.y);
  pixels /= abs(area) < 1e-7 ? 1e-7 : area;
  // Towards the rim of the glass the whole sky would gather in a line of noise.
  float room = smoothstep(0.16, 0.07, max(length(across), length(down)));
  float strength = getChance(cell + 137.0);
  float light = 34.0 * strength * strength * strength * exp(-dot(pixels, pixels) * 0.9) * room;
  return light * mix(vec3(1.0, 0.8, 0.6), vec3(0.65, 0.85, 1.0), getChance(cell + 29.0));
}
${PLACES}
${STUDIO.replace("vec3 studio(", () => "vec3 lamps(")}${WINDOW}
vec3 studio(vec3 to, float rough) {
  vec3 light = lamps(to, rough) + window(to, rough);
  if (rough < GLASS_ROUGHNESS) {
    float above = smoothstep(0.45, 0.68, to.y);
    light *= mix(1.0, mix(0.06, 1.0, smoothstep(0.98, 1.24, to.z / max(0.1, to.y))), above);
    light += stars(to) * above;
  }
  // The coin: a band of gold low in the back.
  if (to.z < -0.05) {
    float height = place.y + to.y / -to.z * 9.0 * MM;
    float soft = 0.4 + rough * 14.0;
    float gold = smoothstep(COIN_TOP + soft, COIN_TOP - soft, height) * smoothstep(-0.05, -0.3, to.z);
    light = mix(light, vec3(0.62, 0.40, 0.15), gold * 0.85);
  }
  if (to.y < 0.0) {
    float far = max(0.02, place.y) / max(0.03, -to.y);
    vec2 hit = place.xz + to.xz * far;
    float soft = 0.02 + rough * far * 0.6;
    float gap = abs(fract(hit.x / MM) - 0.5) * MM;
    float mark = smoothstep(0.2135 + soft, 0.2135 - soft, gap) * min(1.0, 0.43 / soft);
    vec3 steel = vec3(0.21, 0.235, 0.27) * (1.0 - 0.85 * mark) * (0.35 + 0.65 * smoothstep(0.2, 2.2, length(hit)));
    light = mix(light, steel, smoothstep(0.0, -0.06 - rough * 0.4, to.y));
  }
  return light;
}
`;
