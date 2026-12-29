import { STUDIO } from "../../lib/studioShader";
import { INNER_RADIUS, LINE_DISTANCE, PHASE } from "./ringLayout";

/**
 * The branches, the roots, the words and the small lights of the tree.
 *
 * Measured for `build/S0-tree.md`: 300 branches with 14 sections, their mirror picture and the ice
 * took 0.4 ms for a picture of 1440 x 860 on a Radeon RX 7800 XT, far below the 8 ms that were
 * allowed. Slower cards get a smaller mirror and fewer looks into the ice, see `getDetail`
 * in `treeParts.ts`.
 */

/** What the machine made, what comes from people, and the way that was chosen. As linear light. */
export const COLOURS = `
const vec3 COOL = vec3(0.30, 0.72, 1.00);
const vec3 WARM = vec3(1.00, 0.55, 0.20);
const vec3 WHITE = vec3(0.86, 0.95, 1.00);
`;

/** The spiral of `ringLayout.ts`, for shapes that follow the text. */
const SPIRAL = `
const float INNER = ${INNER_RADIUS.toFixed(4)};
const float GROWTH = ${(LINE_DISTANCE / (2 * Math.PI)).toFixed(6)};
const float PHASE = ${PHASE.toFixed(4)};
`;

const VERTEX_HEAD = `#version 300 es
uniform mat4 view;
uniform vec3 eye;
/** Half a pixel of the picture at a distance of 1. */
uniform float pixel;
/** Where the tree stands on the ice. */
uniform vec3 place;
/** 1, or -1 for the picture in the ice. */
uniform float mirror;
`;

const FRAGMENT_HEAD = `#version 300 es
precision highp float;
uniform vec3 eye;
uniform float share;
/** Turns directions so that the lamps stand still beside the camera, wherever it goes. */
uniform mat3 lamps;
const float day = 0.0;
out vec4 color;
${COLOURS}`;

const ROUND = `
/** Nothing gets thinner than a pixel. What is too thin gets darker instead, so it never flickers. */
vec2 thicken(float radius, vec3 middle) {
  float least = pixel * distance(eye, middle);
  return vec2(max(radius, least), radius / max(radius, least));
}
`;

export const BRANCH_VERTEX = `${VERTEX_HEAD}${ROUND}
/** Along the branch, around it, and a quarter turn over its rounded end. */
in vec3 spot;
/** With the radius. */
in vec4 from;
/** With the probability. */
in vec4 to;
/** Sideways per height, at the beginning and at the end. */
in vec4 lean;
/**
 * 1 on the chosen way, how thick it begins, 0 for the trunk, a number of its own, and 1 if nothing
 * follows.
 */
in vec4 trait;
/** From its first place to the end of the branch it takes over from. */
in vec2 shift;
/** The tree is there up to this height. Below it gets as thick as it should be. */
uniform float front;
/** 1 for the stock of the roots: the foot of the trunk once more, downwards and to a point. */
uniform float stock;
out vec3 normal;
out vec3 at;
out vec3 fibre;
out vec2 skin;
out vec4 inner;
out float wide;
void main() {
  float rise = to.y - from.y;
  float reached = clamp((front - from.y) / rise, 0.0, 1.0);
  float way = spot.x * reached;
  float square = way * way;
  float cube = square * way;
  vec2 side = from.xz * (2.0 * cube - 3.0 * square + 1.0) + lean.xy * rise * (cube - 2.0 * square + way)
    + to.xz * (3.0 * square - 2.0 * cube) + lean.zw * rise * (cube - square);
  vec2 bend = from.xz * (6.0 * square - 6.0 * way) + lean.xy * rise * (3.0 * square - 4.0 * way + 1.0)
    + to.xz * (6.0 * way - 6.0 * square) + lean.zw * rise * (3.0 * square - 2.0 * way);
  float knot = 1.0 - smoothstep(0.0, 1.0, way * rise / 0.55);
  vec3 middle = vec3(side.x + shift.x * knot, from.y + rise * way, side.y + shift.y * knot);
  vec3 along = normalize(vec3(bend.x, rise, bend.y));
  vec3 across = normalize(cross(along, vec3(0.0, 0.0, 1.0)));
  vec3 beside = cross(along, across);

  float young = clamp((front - middle.y) / 3.2, 0.0, 1.0);
  float radius = from.w * young * (2.0 - young);
  // The likeliest branch takes over the thickness of the one before, the others grow out of this knot.
  radius *= mix(1.0, trait.y > 0.0 ? trait.y : 1.0, knot);
  // Nothing likely enough follows here, so the branch runs out like a twig.
  radius *= 1.0 - 0.86 * trait.w * smoothstep(0.45, 1.0, spot.x);
  // The trunk is frozen into the ice. Its foot spreads above and below, where the roots begin.
  float angle = spot.y * 6.2831853;
  float isTrunk = step(trait.y, 0.0);
  float bow = angle * 5.0 + 1.3 * sin(angle * 2.0 + 0.6);
  float toes = 0.5 + 0.5 * cos(bow);
  float foot = isTrunk * mix(exp(-way * 3.4), 1.0, stock);
  radius *= 1.0 + foot * (0.06 + 0.16 * toes);
  radius *= 1.0 - stock * smoothstep(0.0, 1.0, way) * 0.92;
  vec2 thick = thicken(radius, middle + place);

  float over = spot.z * 1.5707963;
  vec3 out_ = across * cos(angle) + beside * sin(angle);
  normal = out_ * cos(over) + along * sin(over);
  // Leans outwards where the toes spread, and up between them.
  normal = normalize(normal + along * foot * (0.35 + 0.8 * toes) + (beside * cos(angle) - across * sin(angle)) * foot * 1.5 * sin(bow));
  at = middle + out_ * thick.x * cos(over) + along * thick.x * sin(over) * 0.8 + place;
  at.y *= mirror * (1.0 + stock * 0.7);
  normal.y *= mirror;
  fibre = along * vec3(1.0, mirror, 1.0);
  skin = vec2(middle.y + trait.z * 7.0, spot.y);
  inner = vec4(to.w, trait.x, thick.y, exp(-max(0.0, front - middle.y) * 1.5));
  // How many pixels it is wide. Fibres need some, or they would only flicker.
  wide = thick.x / (pixel * distance(eye, middle + place));
  gl_Position = view * vec4(at, 1.0);
}`;

export const BRANCH_FRAGMENT = `${FRAGMENT_HEAD}${STUDIO}
in vec3 normal;
in vec3 at;
in vec3 fibre;
in vec2 skin;
in vec4 inner;
in float wide;
uniform vec3 place;
/** How brightly the tips glow while they grow. */
uniform float fresh;
/** The warm light of the words on the ice, which reaches the foot of the trunk. */
uniform float embers;
uniform float mirror;
/** 0 for what the machine made, 1 for what comes from people. */
uniform float warmth;
/** 1 for things besides the tree, which are as bright as their number says. */
uniform float bare;
uniform float stock;
void main() {
  vec3 to = normalize(eye - at);
  vec3 way = normalize(fibre);
  vec3 facing = normalize(normal);
  // Wood is a bundle of fibres, and here every fibre carries light.
  float turn = skin.y * 6.2831853;
  float seen = smoothstep(6.0, 24.0, wide);
  float bundle = turn * 5.0 + skin.x * 0.8 + 1.5 * sin(skin.x * 0.7);
  float strand = turn * 13.0 - skin.x * 1.1 + 1.7 * sin(skin.x * 1.3 + 1.0);
  float hair = turn * 34.0 + skin.x * 2.0 + 2.0 * sin(skin.x * 2.1) + 1.5 * sin(turn * 3.0);
  float relief = sin(bundle) * 0.42 + sin(strand) * 0.26 + sin(hair) * 0.12 * smoothstep(24.0, 70.0, wide);
  vec3 n = normalize(facing + cross(way, facing) * relief * seen);
  // Light stays on the back of a fibre and leaves the grooves between them.
  float back = (0.5 + 0.5 * cos(bundle)) * (0.45 + 0.55 * pow(0.5 + 0.5 * cos(strand), 1.6))
    * mix(1.0, 0.72 + 0.28 * cos(hair), smoothstep(24.0, 70.0, wide));

  // What is only a few pixels wide shows its mean light, or every pixel would hit another side of it.
  float round_ = smoothstep(1.4, 5.0, wide);
  n = normalize(mix(normalize(to + vec3(0.0, 0.45, 0.0)), n, round_));
  // How much of the branch lies behind this point: nothing at its edge, all of it in the middle. It
  // is the same for a branch that points to the viewer.
  vec3 across = normalize(to - way * dot(to, way) + 1e-4);
  float deep = mix(0.72, max(0.0, dot(facing, across)), round_);
  float edge = 1.0 - deep;
  vec3 lamp = studio(lamps * reflect(-to, n), 0.34);
  float key = max(0.0, dot(lamps * n, vec3(-0.52, 0.58, 0.62)));
  float probability = inner.x;
  float chosen = inner.y;
  vec3 hue = mix(COOL, WARM, warmth);

  // Dark glass with a thread of light in it, brighter where more is likely.
  float thread = deep * deep * deep;
  thread *= thread;
  vec3 light = hue * hue * (0.018 + 0.10 * key) + hue * hue * 0.22 * deep * deep;
  light += mix(hue, WHITE, 0.45 * thread * (1.0 - warmth)) * (0.10 + 1.15 * pow(probability, 0.45)) * thread * mix(1.0, 0.45 + 0.9 * back, seen);
  light += lamp * (0.035 + 0.30 * pow(edge, 4.0));

  // The chosen way is white. Towards its edge the light has a longer way and turns blue.
  float strength = 0.30 + 0.70 * sqrt(probability);
  float glow = deep * deep * mix(1.0, 0.30 + 1.05 * back, seen);
  vec3 lit = mix(COOL * vec3(0.55, 0.85, 1.0), WHITE, smoothstep(0.10, 0.75, glow)) * (0.05 + 2.5 * glow);
  lit += lamp * (0.05 + 0.35 * pow(edge, 4.0)) + COOL * 0.07 * key;
  light = mix(light, lit * strength, chosen);

  float height = at.y * mirror;
  light += WARM * embers * exp(-abs(height) * 1.5) * (0.04 + 0.42 * max(0.0, -facing.y * mirror + 0.35)) * mix(1.0, 0.4 + 0.6 * back, seen);
  light += vec3(0.7, 0.92, 1.0) * inner.w * fresh * (0.6 + sqrt(probability));

  light *= mix(1.0, 0.06 + 1.5 * probability, bare);
  // In the ice the light gets lost, the red first.
  light *= mix(vec3(1.0), exp(-abs(at.y) * vec3(1.9, 1.5, 1.3)), stock);

  // The far side of the crown sinks into the night.
  float behind = distance(eye.xz, at.xz) - distance(eye.xz, place.xz);
  light *= mix(exp(-0.085 * max(0.0, behind + 1.5)) * (1.0 + 0.25 * clamp(-behind * 0.2, 0.0, 1.0)), 1.0, bare);
  color = vec4(light * inner.z * share, share);
}`;

/** The end of a branch where nothing likely enough follows: a small light. */
export const TIP_VERTEX = `${VERTEX_HEAD}
in vec2 spot;
/** With the probability. */
in vec4 tip;
/** 1 on the chosen way. */
in float isChosen;
uniform float front;
uniform vec3 right;
uniform vec3 up;
out vec2 corner;
out vec3 light;
void main() {
  vec3 middle = tip.xyz + place;
  float least = pixel * 2.0 * distance(eye, middle);
  float real = 0.045 + 0.10 * sqrt(tip.w);
  float size = max(real, least);
  float there = clamp((front - tip.y) / 1.2, 0.0, 1.0);
  float behind = distance(eye.xz, middle.xz) - distance(eye.xz, place.xz);
  float strength = (0.55 + 2.6 * sqrt(tip.w)) * there * min(1.0, 0.35 + 0.65 * real / size);
  light = mix(vec3(0.42, 0.80, 1.0), vec3(1.0), isChosen) * strength * exp(-0.085 * max(0.0, behind + 1.5));
  middle.y *= mirror;
  // In front of its own branch, or the branch would cover the middle of the light.
  middle += normalize(eye - middle) * 0.16;
  corner = spot;
  gl_Position = view * vec4(middle + (right * spot.x + up * spot.y) * size * 2.6, 1.0);
}`;

export const TIP_FRAGMENT = `#version 300 es
precision highp float;
uniform float share;
in vec2 corner;
in vec3 light;
out vec4 color;
void main() {
  float away = dot(corner, corner);
  float glow = exp(-away * 7.0) + 0.10 * exp(-away * 2.0) * (1.0 - away);
  color = vec4(light * max(0.0, glow) * share, 0.0);
}`;

/**
 * The note of the machine of 2014: one rope that follows the text back from word to word. Every word
 * adds its strand, and all of them share the same narrow way to the trunk.
 */
export const THREAD_VERTEX = `${VERTEX_HEAD}${ROUND}${SPIRAL}
in vec3 spot;
/** Its angle along the spiral, its influence, a number of its own, and its light. */
in vec4 word;
/** How far it has grown, and where the tree stands. */
in vec2 strand;
out vec3 axis;
out vec3 normal;
out vec3 at;
out vec4 inner;
out vec2 skin;
/** The part of the rope that winds from the last word into the trunk, and how far it turns there. */
const float ENTRY = 0.06;
const float WINDING = 2.6;
vec3 follow(float way) {
  float inside = clamp(way / ENTRY, 0.0, 1.0);
  float angle = word.x * clamp((way - ENTRY) / (1.0 - ENTRY), 0.0, 1.0) - WINDING * (1.0 - inside);
  float radius = INNER + GROWTH * max(0.0, angle);
  // Up to the letters only at the very end.
  float left = (1.0 - way) * word.x * INNER;
  float down = 0.55 * (1.0 - exp(-left * 1.6)) + 0.05;
  vec2 away = vec2(cos(PHASE + angle), sin(PHASE + angle)) * radius * inside * (2.0 - inside);
  float turn = word.z * 6.2831853 + angle * 1.7;
  float loose = 0.15 * (1.0 - exp(-left * 1.6)) * inside * sqrt(fract(word.z * 7.13));
  float dive = 0.75 * (1.0 - inside) * (1.0 - inside);
  return vec3(away * (1.0 + loose * cos(turn) / max(0.5, radius)), -down - dive + loose * sin(turn)).xzy;
}
void main() {
  float way = spot.x * strand.x;
  vec3 middle = follow(way) + vec3(strand.y, 0.0, 0.0);
  vec3 along = normalize(follow(min(1.0, way + 0.0015)) - follow(max(0.0, way - 0.0015)));
  vec3 across = normalize(cross(along, vec3(0.0, 1.0, 0.001)));
  vec3 upwards = cross(along, across);
  float young = clamp((strand.x - way) / 0.12 + step(0.999, strand.x), 0.0, 1.0);
  vec2 thick = thicken(0.27 * sqrt(word.y) * young, middle);
  float angle = spot.y * 6.2831853;
  normal = across * cos(angle) + upwards * sin(angle);
  axis = along;
  at = middle + normal * thick.x;
  inner = vec4(way, word.y, thick.y * word.w, 0.0);
  skin = vec2(way * word.x * 3.0, word.z);
  gl_Position = view * vec4(at, 1.0);
}`;

/**
 * A root is a rope. It has one strand for every letter of its word, twisted under the ice and spread
 * at the end, and as with the branches its whole cross-section is what was measured.
 */
export const ROOT_VERTEX = `${VERTEX_HEAD}${ROUND}
in vec3 spot;
/** The middle of the word, with its measured influence. */
in vec4 word;
/** From there to the letter, then which strand this is and how many there are. */
in vec4 strand;
/** How far it has grown, a number of its own, the light wave on it, and its light. */
in vec4 trait;
/** Above the ice instead, for the looks of a net: how high. */
uniform float arch;
out vec3 axis;
out vec3 normal;
out vec3 at;
out vec4 inner;
out vec2 skin;
void main() {
  float way = spot.x * trait.x;
  float length_ = max(0.4, length(word.xz));
  vec3 to = vec3(word.x, 0.0, word.z);
  vec3 straight = to / length_;
  vec3 beside = vec3(-straight.z, 0.0, straight.x);
  float own = trait.y;
  float down = 1.25 + length_ * (0.42 + 0.20 * sin(own * 5.0)) + word.w * 1.4;
  float swing = (0.10 + 0.13 * length_) * sin(own * 9.0);
  // Every strand looks for its own way through the ice before it finds its letter.
  float stray = fract(sin(strand.z * 12.9898 + own * 78.233) * 43758.5453) - 0.5;
  down *= 1.0 + 0.55 * stray * step(1.5, strand.w);
  swing += stray * 0.55 * step(1.5, strand.w);
  vec3 one = straight * 0.16 - vec3(0.0, 0.05, 0.0);
  vec3 two = straight * (0.28 + 0.10 * length_) - vec3(0.0, down * 0.95, 0.0) + beside * swing;
  vec3 three = to * 0.78 - vec3(0.0, down * 1.12, 0.0) - beside * swing * 1.4;
  vec3 four = to - vec3(0.0, 0.05, 0.0);
  if (arch > 0.0) {
    one = straight * 0.42 + vec3(0.0, 0.35 + arch * 0.3, 0.0);
    two = straight * (0.5 + 0.1 * length_) + vec3(0.0, arch, 0.0) + beside * swing * 0.5;
    three = to * 0.86 + vec3(0.0, arch * 0.8, 0.0);
    four = to + vec3(0.0, 0.03, 0.0);
  }
  float rest = 1.0 - way;
  vec3 middle = one * rest * rest * rest + two * 3.0 * rest * rest * way + three * 3.0 * rest * way * way
    + four * way * way * way;
  vec3 along = normalize((two - one) * rest * rest + (three - two) * 2.0 * rest * way + (four - three) * way * way);
  float loose = sin(way * 3.1415927) * (arch > 0.0 ? 0.0 : 1.0);
  middle += beside * loose * (0.17 * sin(way * 6.0 + own * 20.0) + 0.045 * sin(way * 14.0 + own * 31.0));
  middle.y += loose * 0.13 * sin(way * 7.0 + own * 13.0);

  vec3 across = beside;
  vec3 upwards = cross(along, across);
  float count = strand.w;
  float whole = 0.46 * sqrt(word.w);
  float open_ = smoothstep(0.62, 1.0, way);
  float turn = (strand.z / count + own) * 6.2831853 + way * 5.0;
  float beside_ = count > 1.0 ? whole * 0.62 * (1.0 + 0.9 * way * rest * 4.0 * (0.5 + 0.5 * sin(own * 40.0 + strand.z))) : 0.0;
  middle += (across * cos(turn) + upwards * sin(turn)) * beside_ * (1.0 - open_);
  middle += vec3(strand.x, 0.0, strand.y) * open_;

  float young = clamp((trait.x - way) / 0.35 + step(0.999, trait.x), 0.0, 1.0);
  float radius = whole / sqrt(count) * (1.25 - 0.7 * way) * young * (arch > 0.0 ? 0.5 : 1.0);
  vec2 thick = thicken(radius, middle + place);
  float angle = spot.y * 6.2831853;
  normal = across * cos(angle) + upwards * sin(angle);
  axis = along;
  at = middle + normal * thick.x + place;
  // The wave stays bright while the roots wait at half light for their new measurement.
  inner = vec4(way, word.w, thick.y * trait.w, exp(-pow((way - trait.z) * 7.0, 2.0)) / max(0.2, trait.w));
  skin = vec2(way * length_, own + strand.z);
  gl_Position = view * vec4(at, 1.0);
}`;

export const ROOT_FRAGMENT = `${FRAGMENT_HEAD}${STUDIO}
in vec3 normal;
in vec3 at;
in vec4 inner;
in vec2 skin;
uniform float arch;
in vec3 axis;
void main() {
  vec3 to = normalize(eye - at);
  vec3 n = normalize(normal);
  float facing = max(0.0, dot(n, normalize(to - axis * dot(to, axis) + 1e-4)));
  vec3 lamp = studio(lamps * reflect(-to, n), 0.5);
  float way = inner.x;
  // The word is warm, the machine is cool, and the light turns from one into the other on the way.
  float turned = smoothstep(0.04, 0.42, way);
  vec3 skin_ = mix(COOL * 0.8, vec3(1.0, 0.36, 0.06), turned);
  vec3 core_ = mix(WHITE, vec3(1.0, 0.56, 0.19), turned);
  float strength = mix(0.30, 1.0, sqrt(min(1.0, inner.y * 1.6))) * min(1.0, inner.y * 60.0);
  float vein = 0.72 + 0.28 * sin(skin.x * 7.0 + skin.y * 17.0 + 2.0 * sin(skin.x * 3.0));
  // The same dark glass with a thread of light in it as the branches.
  float core = facing * facing * facing;
  vec3 light = (skin_ * (0.02 + 0.55 * facing * facing) + core_ * 1.9 * core * core * vein) * strength;
  light += lamp * 0.05 * skin_;
  light += mix(skin_, vec3(1.0, 0.86, 0.66), 0.6) * inner.w * 2.6;
  // Ice swallows light, the red first.
  if (arch <= 0.0) light *= exp(max(at.y, -8.0) * vec3(0.20, 0.18, 0.15));
  else light *= 0.55;
  color = vec4(light * inner.z * share, share);
}`;

/** A layer of the tower: a plate of glass that is lit from its edge. */
export const PLATE_VERTEX = `${VERTEX_HEAD}
/** Radius, around and height, then the direction of the skin. */
in vec3 spot;
in vec2 skin;
/** Height, radius, thickness and light. */
in vec4 disc;
/** 0 for the plate of the lists, 1 for a note, 2 for a look. */
in float kind;
out vec3 at;
out vec3 normal;
out vec3 flat_;
out vec2 glow;
void main() {
  float angle = spot.y * 6.2831853;
  vec2 round_ = vec2(cos(angle), sin(angle));
  at = vec3(round_.x * spot.x * disc.y, disc.x + spot.z * disc.z * 0.5, round_.y * spot.x * disc.y);
  normal = normalize(vec3(round_.x * skin.x, skin.y, round_.y * skin.x));
  flat_ = vec3(round_ * spot.x, skin.x);
  glow = vec2(disc.w, kind);
  at.y *= mirror;
  normal.y *= mirror;
  gl_Position = view * vec4(at, 1.0);
}`;

export const PLATE_FRAGMENT = `${FRAGMENT_HEAD}${STUDIO}
in vec3 at;
in vec3 normal;
in vec3 flat_;
in vec2 glow;
void main() {
  vec3 to = normalize(eye - at);
  vec3 n = normalize(normal);
  float edge = 1.0 - abs(dot(n, to));
  vec3 lamp = studio(lamps * reflect(-to, n), 0.25);
  float away = length(flat_.xy);
  float angle = atan(flat_.y, flat_.x);
  float isNote = 1.0 - step(0.5, abs(glow.y - 1.0));
  float isLook = step(1.5, glow.y);
  vec3 hue = isLook > 0.5 ? WARM : mix(COOL, WHITE, isNote > 0.5 ? 0.0 : 0.7);
  float isRim = smoothstep(0.3, 0.8, flat_.z);
  // A note is wound up like a groove, a list is a row of numbers.
  float turn = fract(away * 3.0 - angle / 6.2831853);
  float line = isNote * smoothstep(0.10, 0.0, abs(turn - 0.5)) * smoothstep(0.08, 0.2, away) * smoothstep(1.0, 0.9, away);
  float list = (1.0 - isNote) * (1.0 - isLook) * step(0.35, fract(angle * 11.4591559)) * (0.35 + 0.65 * fract(sin(floor(angle * 11.4591559) * 12.9898) * 43758.5453));
  // The rim of a glass plate gathers its light. It is brightest where the plate is seen along its edge.
  float side = pow(1.0 - abs(dot(normalize(vec3(n.x, 0.0, n.z) + 1e-4), vec3(to.x, 0.0, to.z))), 1.5);
  vec3 light = lamp * (0.05 + 0.6 * pow(edge, 4.0));
  light += hue * glow.x * isRim * (0.10 + 0.5 * side + isLook * (0.55 + 0.6 * side) + 0.9 * list);
  light += hue * glow.x * (1.0 - isRim) * (0.010 + 0.16 * isLook * smoothstep(0.35, 1.0, away) + 0.34 * line);
  float cover = mix(0.34, 0.80, isRim) * (0.35 + 0.65 * min(1.0, glow.x * 2.0));
  color = vec4(light, cover) * share;
}`;

/** Letters, flat on the ice or upright in the air. */
export const LETTER_VERTEX = `#version 300 es
uniform mat4 view;
uniform float mirror;
in vec2 spot;
in vec3 middle;
in vec3 across;
in vec3 upwards;
in vec4 area;
in vec4 ink;
out vec2 corner;
out vec4 light;
void main() {
  vec3 at = middle + across * spot.x + upwards * spot.y;
  at.y *= mirror;
  corner = mix(area.xy, area.zw, vec2(spot.x, -spot.y) * 0.5 + 0.5);
  light = ink;
  gl_Position = view * vec4(at, 1.0);
}`;

export const LETTER_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D letters;
uniform float share;
/** Darkens what lies behind a letter, so that it stays readable in front of branches. */
uniform float shade;
in vec2 corner;
/** With how much it is there. */
in vec4 light;
out vec4 color;
void main() {
  float away = texture(letters, corner).r;
  float soft = clamp(length(vec2(dFdx(away), dFdy(away))) * 0.75, 0.012, 0.30);
  float body = smoothstep(0.5 - soft, 0.5 + soft, away);
  float around = smoothstep(0.02, 0.50, away) * shade;
  float cover = max(body, around) * light.a * share;
  color = vec4(light.rgb * body * light.a * share, cover);
}`;
