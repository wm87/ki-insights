import { REACH } from "./reachShader";

/**
 * The Earth at night as one picture-filling rectangle. Lengths count in radii of the Earth. Two
 * places are zero: the middle of the ball for the air, and Berlin for everything on the ground,
 * because close to the ground only small numbers keep enough digits.
 */

/** `bounds` is the part of the picture that the ball with its air can touch. */
export const EARTH_VERTEX = `#version 300 es
uniform vec4 bounds;
uniform mat3 rays;
out vec3 gaze;
void main() {
  vec2 corner = mix(bounds.xy, bounds.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  gaze = rays * vec3(corner, 1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/**
 * Sine and angle with all the digits of a small number. What the graphics card offers is off by up
 * to a kilometre on this scale, and the grid of dots would tremble.
 */
const ANGLES = `
const float PI = 3.14159265;

float smallArc(float x) {
  bool isWide = x > 0.41421356;
  float y = isWide ? (x - 1.0) / (x + 1.0) : x;
  float z = y * y;
  y += (((8.05374449538e-2 * z - 1.38776856032e-1) * z + 1.99777106478e-1) * z
    - 3.33329491539e-1) * z * y;
  return isWide ? y + PI / 4.0 : y;
}

/** The angle of a direction, from -PI to PI. */
float arc(float y, float x) {
  float up = abs(y);
  float across = abs(x);
  float angle = up > across ? PI / 2.0 - smallArc(across / up) : smallArc(up / max(across, 1e-30));
  if (x < 0.0) angle = PI - angle;
  return y < 0.0 ? -angle : angle;
}

/** For angles from -PI to PI. */
float sine(float angle) {
  float x = abs(angle);
  bool isBack = x > PI / 2.0;
  if (isBack) x = PI - x;
  float z = x * x;
  x += x * z * (-1.66666667e-1 + z * (8.33333333e-3 + z * (-1.98412698e-4
    + z * (2.75573192e-6 - z * 2.50521084e-8))));
  return angle < 0.0 ? -x : x;
}
`;

/** Between a place that is measured from Berlin and its angles from Berlin on the globe. */
const PLACES = `
/** Sine and cosine of the latitude of Berlin, then its longitude and latitude as angles. */
uniform vec4 home;

/** East, up and south of Berlin become longitude and latitude, both counted from Berlin. */
vec2 toAngles(vec3 local) {
  float east = local.x;
  float north = -local.z;
  float along = (1.0 + local.y) * home.y - north * home.x;
  float around = sqrt(along * along + east * east);
  float height = north * home.y + (1.0 + local.y) * home.x;
  // The first way keeps the digits near Berlin, the second one works beyond the pole.
  float lift = along > 0.0
    ? north - home.x * east * east / (around + along)
    : height * home.y - around * home.x;
  float turned = around * home.y + height * home.x;
  return vec2(arc(east, along), arc(lift, turned));
}

vec3 toLocal(vec2 angles) {
  float half_ = sine(angles.x * 0.5);
  float across = 2.0 * half_ * half_;
  float latitude = home.w + angles.y;
  float around = sine(PI / 2.0 - abs(latitude));
  float bend = sine(angles.y * 0.5);
  float north = sine(angles.y) + around * home.x * across;
  float up = -2.0 * bend * bend - around * home.y * across;
  return vec3(around * sine(angles.x), up, -north);
}
`;

/** The map: the whole world, and the surroundings of Berlin once more with finer coasts. */
const LAND = `
uniform sampler2D world;
uniform sampler2D region;
/** Half the extent of the finer map in longitude and latitude. */
uniform vec2 extent;

/** From 0 on the sea to 1 on land, softened over about one pixel. */
float seeLand(vec2 angles, float pixel) {
  vec2 whole = vec2((home.z + angles.x) / (2.0 * PI) + 0.5, 0.5 - (home.w + angles.y) / PI);
  float size = float(textureSize(world, 0).y);
  float far = textureLod(world, whole, max(0.0, log2(pixel * size / PI))).r;
  vec2 inside = abs(angles) / extent;
  float share = 1.0 - smoothstep(0.86, 0.98, max(inside.x, inside.y));
  if (share <= 0.0) return far;
  vec2 part = vec2(0.5 + angles.x / (2.0 * extent.x), 0.5 - angles.y / (2.0 * extent.y));
  size = float(textureSize(region, 0).y);
  float near = textureLod(region, part, max(0.0, log2(pixel * size / (2.0 * extent.y)))).r;
  return mix(far, near, share);
}
`;

/** Sunlight in the air, in eight steps along the way of the eye. */
const AIR = `
uniform vec3 sun;
/** How long the shutter is open for sunlight. On the night side longer than on the day side. */
uniform float dawn;
uniform float steps;

/** The radius of the Earth in units in which the air gets thinner, once for gas and for haze. */
const float GAS = 796.0;
const float HAZE = 4200.0;
/** What is lost straight up, for red, green and blue. */
const vec3 GAS_DEPTH = vec3(0.046, 0.108, 0.265);
const vec3 HAZE_DEPTH = vec3(0.007);
/** What the ozone takes from light that crosses it sideways. Without it dusk would be green. */
const vec3 OZONE = vec3(0.50, 1.25, 0.06);
const float TOP = 0.0135;

/**
 * How much air lies between a place and the Sun, compared with straight up from the ground.
 * An approximation by Christian Schüler of the integral by Chapman.
 */
float getAirMass(float scale, float height, float rise) {
  float high = height * scale;
  float root = sqrt(scale + high);
  if (rise >= 0.0) return root / (root * rise + 1.0) * exp(-high);
  float lowest = sqrt(max(0.0, 1.0 - rise * rise)) * (scale + high);
  return 2.0 * sqrt(lowest) * exp(min(12.0, scale - lowest))
    - root / (1.0 - root * rise) * exp(-high);
}

vec3 getSunlight(vec3 place, float height) {
  float rise = dot(place, sun) / (1.0 + height);
  float lowest = (1.0 + height) * sqrt(max(0.0, 1.0 - rise * rise)) - 1.0;
  // Through the ground nothing arrives. The approximation above fails right opposite the Sun, where
  // it would let one single pixel shine as if the Earth were not there.
  if (rise < 0.0 && lowest < -0.05) return vec3(0.0);
  float crossed = rise < 0.0 ? 1.0 : 0.08 / (0.08 + rise);
  vec3 depth = GAS_DEPTH * getAirMass(GAS, height, rise)
    + HAZE_DEPTH * getAirMass(HAZE, height, rise)
    + OZONE * crossed * smoothstep(0.0075, 0.0030, rise < 0.0 ? lowest : height);
  return exp(-min(depth, vec3(60.0)));
}

/**
 * What the air adds to the picture, and in \`through\` how much of the light behind it gets through.
 * The way is densest at \`pivot\`, so the steps lie closest there.
 */
vec3 seeAir(
  vec3 to, float gap, float closest, float pivot, float from, float until, out vec3 through
) {
  pivot = clamp(pivot, from, until);
  float start = -sqrt(max(0.0, pivot - from));
  float stop = sqrt(max(0.0, until - pivot));
  float stride = (stop - start) / steps;
  float toSun = dot(to, sun);
  float gasPhase = 0.0597 * (1.0 + toSun * toSun);
  float hazePhase = 0.0796 * 0.36 * pow(1.64 - 1.6 * toSun, -1.5) * (1.0 + toSun * toSun) * 1.12;
  vec3 depth = vec3(0.0);
  vec3 light = vec3(0.0);
  for (int index = 0; index < 8; index += 1) {
    if (float(index) >= steps) break;
    float at = start + (float(index) + 0.5) * stride;
    float way = pivot + at * abs(at);
    float length_ = 2.0 * abs(at) * stride;
    float beside = way - closest;
    float square = beside * beside - gap;
    float height = max(0.0, square / (1.0 + sqrt(max(0.0, 1.0 + square))));
    vec3 gas = GAS_DEPTH * GAS * exp(-height * GAS) * length_;
    vec3 haze = HAZE_DEPTH * HAZE * exp(-height * HAZE) * length_;
    vec3 seen = exp(-(depth + (gas + haze) * 0.5));
    light += seen * getSunlight(middle + to * way, height) * (gas * gasPhase + haze * hazePhase);
    depth += gas + haze;
  }
  through = exp(-depth);
  light *= dawn;
  // The place where the Sun is about to rise would otherwise burn a hole into the picture.
  return light / (1.0 + 0.05 * max(light.r, max(light.g, light.b)));
}

/**
 * Air that shines by itself, some 95 kilometres up: a thin shell, brightest where the eye looks
 * along it. \`low\` is the lowest point of the look above the ground.
 */
float getGlow(float low, float height, float width, float pixel) {
  float thick = sqrt(width * width + pixel * pixel * 0.5);
  float under = (height - low) / thick;
  float along = 0.5 * (under + sqrt(under * under + 1.0));
  // Further down the denser air swallows it, so that a dark gap is left above the ground.
  float gapped = smoothstep(-0.25, 1.0, low / height);
  return inversesqrt(along + 0.3) * smoothstep(-1.7, 0.4, under) * width / thick
    * inversesqrt(thick) * 0.062 * gapped * gapped;
}
`;

/**
 * Paints the clouds of the whole Earth once, as a map with the same edges as `world`. The second
 * number is plain noise for everything that needs a grain, such as fields and woods. They are made
 * up, only their order is that of the real ones: a belt along the equator, clear skies over the
 * deserts on both sides, and storms that turn to the left in the north and to the right in the south.
 */
export const CLOUD_VERTEX = `#version 300 es
out vec2 spot;
void main() {
  spot = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  gl_Position = vec4(spot * 2.0 - 1.0, 0.0, 1.0);
}`;

export const CLOUD_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 spot;
out vec4 color;
const float PI = 3.14159265;
/** Longitude and latitude in degrees, the size as an angle, and how far it has turned. */
const vec4 STORMS[7] = vec4[7](
  vec4(-24.0, 56.0, 0.20, 5.2), vec4(-46.0, 38.0, 0.15, 3.6), vec4(47.0, 61.0, 0.17, 3.8),
  vec4(66.0, 15.0, 0.09, 6.5), vec4(-12.0, -44.0, 0.20, -5.0), vec4(58.0, -47.0, 0.22, -4.4),
  vec4(62.0, -17.0, 0.08, -6.2)
);

float chance(ivec3 cell) {
  uvec3 seed = uvec3(cell) * 1664525u + 1013904223u;
  seed.x += seed.y * seed.z;
  seed.y += seed.z * seed.x;
  seed.z += seed.x * seed.y;
  seed ^= seed >> 16u;
  seed.x += seed.y * seed.z;
  return float(seed.x & 0xffffffu) / 16777215.0;
}

float noise(vec3 point) {
  vec3 whole = floor(point);
  vec3 part = point - whole;
  part = part * part * part * (part * (part * 6.0 - 15.0) + 10.0);
  ivec3 cell = ivec3(whole);
  vec4 low = vec4(chance(cell), chance(cell + ivec3(1, 0, 0)),
    chance(cell + ivec3(0, 1, 0)), chance(cell + ivec3(1, 1, 0)));
  vec4 high = vec4(chance(cell + ivec3(0, 0, 1)), chance(cell + ivec3(1, 0, 1)),
    chance(cell + ivec3(0, 1, 1)), chance(cell + ivec3(1, 1, 1)));
  vec4 level = mix(low, high, part.z);
  vec2 row = mix(level.xz, level.yw, part.x);
  return mix(row.x, row.y, part.y);
}

float hills(vec3 point, int count) {
  float sum = 0.0;
  float weight = 0.5;
  for (int index = 0; index < 7; index += 1) {
    if (index >= count) break;
    sum += noise(point) * weight;
    // Turned from step to step, so that no straight lines of the grid add up.
    point = mat3(0.00, 1.60, 1.20, -1.60, 0.72, -0.96, -1.20, -0.96, 1.28) * point + 7.3;
    weight *= 0.52;
  }
  return sum;
}

/** Hills on a flat map whose edges fit together, so that it can be laid side by side like tiles. */
float tiles(vec2 point) {
  float sum = 0.0;
  float weight = 0.5;
  int period = 48;
  for (int index = 0; index < 6; index += 1) {
    vec2 at = point * float(period);
    ivec2 cell = ivec2(floor(at));
    vec2 part = fract(at);
    part = part * part * (3.0 - 2.0 * part);
    ivec2 next = (cell + 1) % period;
    sum += weight * mix(
      mix(chance(ivec3(cell, index)), chance(ivec3(next.x, cell.y, index)), part.x),
      mix(chance(ivec3(cell.x, next.y, index)), chance(ivec3(next, index)), part.x),
      part.y
    );
    period *= 2;
    weight *= 0.55;
  }
  return sum / 1.08;
}

vec3 toPlace(float longitude, float latitude) {
  return vec3(cos(latitude) * sin(longitude), sin(latitude), cos(latitude) * cos(longitude));
}

void main() {
  float latitude = (0.5 - spot.y) * PI;
  vec3 place = toPlace((spot.x - 0.5) * 2.0 * PI, latitude);
  vec3 wound = place;
  float storm = 0.0;
  for (int index = 0; index < 7; index += 1) {
    vec4 one = STORMS[index];
    vec3 middle = toPlace(radians(one.x), radians(one.y));
    float far = length(place - middle) / one.z;
    float angle = one.w * exp(-far * 1.7) * smoothstep(3.0, 1.2, far);
    wound = wound * cos(angle) + cross(middle, wound) * sin(angle)
      + middle * dot(middle, wound) * (1.0 - cos(angle));
    storm += exp(-far * far * 1.4) * smoothstep(0.02, 0.16, far);
  }
  vec3 wide = wound * vec3(1.0, 1.7, 1.0);
  vec3 bend = vec3(hills(wide * 2.3 + 3.0, 4), hills(wide * 2.3 + 19.0, 4), hills(wide * 2.3 + 41.0, 4)) - 0.48;
  float large = hills(wide * 2.0 + bend * 1.7, 5);
  float fine = hills(wide * 8.0 + bend * 6.0, 7);
  float height = abs(latitude) * 180.0 / PI;
  float climate = 0.10 * exp(-pow((latitude * 180.0 / PI - 5.0) / 7.0, 2.0))
    - 0.13 * exp(-pow((height - 24.0) / 9.0, 2.0)) + 0.07 * exp(-pow((height - 57.0) / 13.0, 2.0));
  // Small heaps that no storm has wound up, or everything would look like smeared paint.
  float heaps = hills(mix(wound, place, 0.5) * 30.0 + bend * 5.0, 6);
  float cover = large * 0.70 + fine * 0.34 + heaps * 0.18 + climate + storm * 0.12;
  float dense = smoothstep(0.55, 0.86, cover);
  // The sky over Berlin is clear, otherwise nobody would see the first lights.
  float home = length(place - toPlace(radians(13.4), radians(52.5)));
  dense *= smoothstep(0.05, 0.30, home + (fine - 0.48) * 0.25);
  dense *= 0.45 + 0.75 * smoothstep(0.30, 0.62, heaps);
  color = vec4(min(1.0, dense), tiles(spot), 0.0, 1.0);
}`;

/** Lamps in rows of latitude around Berlin. On the way in new ones grow between the old ones. */
const CLOUDS = `
uniform sampler2D clouds;
/** The direction of the Moon, and how bright its light is for this picture. */
uniform vec3 moon;
uniform float moonlight;

/** The map of the clouds, or several smaller ones side by side for what is seen close by. */
vec2 seeClouds(vec2 angles, float pixel, float times) {
  vec2 whole = vec2((home.z + angles.x) / (2.0 * PI) + 0.5, 0.5 - (home.w + angles.y) / PI);
  float size = float(textureSize(clouds, 0).y);
  return textureLod(clouds, whole * times, max(0.0, log2(pixel * times * size / PI))).rg;
}
`;

const DOTS = `
/** Between two rows of the coarsest grid, as an angle. The same as on the globe of cables. */
const float SPACING = PI / 120.0;
uniform vec3 near;
uniform mat3 axes;
/** Pixels of the picture that a length covers at a distance of the same length. */
uniform float focal;
uniform float ratio;

/** Four chances from 0 to 1 for each lamp, the same in every picture. */
vec4 getChances(ivec3 name) {
  uvec3 seed = uvec3(name) * 1664525u + 1013904223u;
  for (int round = 0; round < 2; round += 1) {
    seed.x += seed.y * seed.z;
    seed.y += seed.z * seed.x;
    seed.z += seed.x * seed.y;
    seed ^= seed >> 16u;
  }
  return vec4(uvec4(seed, seed.x ^ (seed.z >> 7u)) & 0xffffffu) / 16777215.0;
}

/**
 * The light of the nearest lamp of one grid at this pixel. \`grid\` says how many times the coarsest
 * grid has been halved. With \`progress\` only the lamps count that are new in this grid.
 */
vec3 seeLamp(vec2 angles, vec3 here, float grid, float progress, vec2 side) {
  float parts = exp2(grid);
  float row = floor(angles.y / SPACING * parts) + side.y;
  float latitude = row / parts * SPACING;
  float around = sine(PI / 2.0 - abs(home.w + latitude));
  if (around < 0.01) return vec3(0.0);
  float count = max(1.0, floor(2.0 * PI * around / SPACING + 0.5)) * parts;
  float column = floor(angles.x / (2.0 * PI) * count) + side.x;
  bool isNew = mod(row, 2.0) > 0.5 || mod(column, 2.0) > 0.5;
  if (progress >= 0.0 && !isNew) return vec3(0.0);
  // A lamp keeps its chances when finer rows grow between, so it is named by its coarsest grid.
  vec2 name = vec2(column, row);
  for (int index = 0; index < 8; index += 1) {
    if (mod(name.x, 2.0) > 0.5 || mod(name.y, 2.0) > 0.5) break;
    name *= 0.5;
    grid -= 1.0;
  }
  if (name == vec2(0.0)) grid = 0.0;
  vec4 chance = getChances(ivec3(name, grid + 40.0));
  // In this order the ground stays equally bright while the picture grows and the lamps multiply.
  float start = 0.44 * log2(1.0 + 3.0 * chance.w);
  float growth = progress < 0.0 ? 1.0 : smoothstep(start, start + 0.12, progress);
  if (growth <= 0.0) return vec3(0.0);
  vec2 place = vec2(column / count * 2.0 * PI, latitude);
  if (seeLand(place, 1e-6) < 0.5) return vec3(0.0);
  float power = 0.10 + 2.6 * pow(chance.x, 5.0);
  float size = mix(0.62, 0.95, chance.x * chance.x) * ratio;
  // Its light ends where nobody looks for it any more. A hard border would glitter while it moves.
  vec2 off = abs(vec2(angles.x / (2.0 * PI) * count - column, angles.y / SPACING * parts - row));
  vec2 inside = 1.0 - smoothstep(0.72, 0.99, off);
  vec3 way = (toLocal(place) - near) * axes;
  // Nobody builds a country on squared paper. In pixels, so that it is the same for every grid.
  vec2 aside = (vec2(chance.z, fract(chance.w * 57.0)) * 2.0 - 1.0) * 1.5 * ratio;
  vec2 far = ((way.xy / way.z - here.xy / here.z) * focal + aside) / size;
  vec3 tint = mix(vec3(1.0, 0.50, 0.18), vec3(1.0, 0.76, 0.48), chance.y);
  return tint * power * growth * inside.x * inside.y * exp(-dot(far, far));
}

/** All lamps at this pixel: those that were there before, and those that are just growing. */
vec3 seeLamps(vec2 angles, vec3 toPlace, float scale, float slant) {
  float level = log2(scale * SPACING / ratio / 3.7 * pow(slant, 0.75));
  vec3 here = toPlace * axes;
  vec3 light = vec3(0.0);
  for (int index = 0; index < 4; index += 1) {
    vec2 side = vec2(index & 1, index >> 1);
    light += seeLamp(angles, here, floor(level), -1.0, side);
    light += seeLamp(angles, here, floor(level) + 1.0, fract(level), side);
  }
  return light;
}
`;

export const EARTH_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec3 gaze;
out vec4 color;
/** The camera, measured from the middle of the Earth. \`height2\` is its square less 1. */
uniform vec3 middle;
uniform float height2;
/** In radii of the Earth. */
uniform float reach;
/** Rises while the lamps of the city sink into the dark. */
uniform float lamps;
/** How bright the air is that shines by itself. It would outshine a small globe. */
uniform float shine;
${ANGLES}${PLACES}${LAND}${CLOUDS}${AIR}${DOTS}${REACH}

const vec3 LAMP = vec3(1.0, 0.60, 0.27);

void main() {
  vec3 to = normalize(gaze);
  vec3 forward = vec3(axes[2]);
  float toward = dot(middle, to);
  // Larger than 0 if the look meets the ground. No digits get lost, even just above it.
  float gap = toward * toward - height2;
  float low = -gap / (1.0 + sqrt(max(0.0, 1.0 - gap)));
  bool isUp = toward > 0.0;
  if (isUp) low = height2 / (1.0 + sqrt(1.0 + height2));
  float closest = -toward;
  float pixel = max(0.0, closest) / focal;
  float cover = isUp ? 0.0 : clamp(0.5 - low / max(pixel, 1e-9), 0.0, 1.0);

  float shell = gap + 2.0 * TOP + TOP * TOP;
  if (cover <= 0.0 && (low > 0.03 || (closest <= 0.0 && shell <= 0.0))) {
    color = vec4(0.0);
    return;
  }
  float half_ = sqrt(max(0.0, shell));
  float ground = height2 / (closest + sqrt(max(0.0, gap)));
  bool isGround = cover > 0.0;
  float from = max(0.0, closest - half_);
  float until = isGround ? max(from, ground) : closest + half_;
  vec3 through = vec3(1.0);
  vec3 air = vec3(0.0);
  if (until > from) air = seeAir(to, gap, closest, isGround ? until : closest, from, until, through);
  vec3 light = vec3(0.0);

  if (isGround) {
    vec3 toPlace = to * ground;
    vec3 local = near + toPlace;
    vec3 up = normalize(middle + toPlace);
    // Never above 1, or the roots and powers below would be no numbers right under the camera.
    float slant = clamp(-dot(up, to), 0.02, 1.0);
    float scale = focal / max(1e-9, dot(toPlace, forward));
    vec2 angles = toAngles(local);
    float footprint = 1.0 / scale / pow(max(slant, 0.08), 0.5);
    float land = seeLand(angles, footprint);
    vec2 slope = vec2(dFdx(land), dFdy(land));
    float inland = clamp((land - 0.5) / max(0.02, length(slope)) + 0.5, 0.0, 1.0);
    float coast = (1.0 - smoothstep(0.3 * ratio, 1.1 * ratio, abs(land - 0.5) / max(1e-4, length(slope))))
      * step(0.004, length(slope));

    float share = length(local) / reach;
    float change = 1.0 / scale / slant / reach;
    float lit = reachLight(share, change);
    float front = reachFront(share, change);

    // Without any light the night still has a trace of blue. The sea is a little darker.
    vec3 surface = mix(vec3(0.0006, 0.0013, 0.0036), vec3(0.0014, 0.0026, 0.0060), inland);
    surface += vec3(0.004, 0.007, 0.013) * coast * mix(0.5, 1.0, lit);

    // The same Moon as over the roofs of the city. Its light finds the clouds and a path on the sea.
    float high = dot(up, moon);
    vec2 seen = seeClouds(angles, footprint, 1.0);
    float grain = seeClouds(angles, footprint, 7.0).g;
    float close = seeClouds(angles, footprint, 43.0).g;
    float dense = seen.r * clamp(0.35 + 1.35 * grain, 0.0, 1.0);
    vec2 toMoon = vec2(dot(moon, vec3(1.0, 0.0, 0.0)), -dot(moon, vec3(0.0, 0.0, 1.0)));
    float shade = seeClouds(angles + normalize(toMoon) * max(0.010, footprint * 1.5), footprint, 1.0).r;
    vec3 pale = vec3(0.60, 0.92, 1.45) * moonlight * smoothstep(-0.12, 0.55, high) * smoothstep(0.0, 0.16, slant);
    // Fields, woods and hills, made up like the clouds. From far away only a hint of them is left.
    float country = 1.0 + (1.1 * (grain - 0.5) + 2.0 * (close - 0.5)) * smoothstep(0.003, 0.0003, footprint);
    country = clamp(country, 0.2, 2.0) * (0.8 + 0.4 * seen.g);
    surface += pale * mix(vec3(0.0016, 0.0022, 0.0030), vec3(0.0165) * country, inland) * (1.0 - 0.7 * shade);
    vec3 half_ = normalize(moon - to);
    float path = pow(max(0.0, dot(half_, up)), 90.0) * (0.04 + 0.96 * pow(1.0 - slant, 4.0));
    surface += pale * path * 1.6 * (1.0 - inland) * (1.0 - 0.7 * shade);
    vec3 cloud = pale * 0.150 * (0.30 + 1.05 * clamp(0.5 + (seen.r - shade) * 1.6, 0.0, 1.0));

    // Where the lamps are too close together to be told apart only their glow is left.
    vec3 dots = seeLamps(angles, toPlace, scale, slant) * smoothstep(0.03, 0.2, slant);
    vec3 glow = LAMP * inland * (0.010 + 0.022 * smoothstep(0.35, 0.05, slant));
    // As with every light, it is strongest where it starts and weaker the further it has come.
    float strength = 0.62 + 2.3 * exp(-4.6 * share);
    glow *= 1.0 + 7.0 * exp(-7.0 * share);
    vec3 city = (dots * strength + glow) * lit * lamps;
    city += FRONT_COLOR * front * (0.03 + 0.10 * inland + 0.5 * dots.r) * lamps;
    // A cloud hides the ground, but the lamps below it still make it shine.
    float cloudy = dense * 0.86;
    surface = mix(surface, cloud, cloudy) + city * (1.0 - 0.72 * dense);

    float rise = dot(up, sun);
    vec3 day = getSunlight(up, 0.0) * max(0.0, rise) * dawn * 0.3183;
    surface += day * mix(mix(vec3(0.016, 0.030, 0.055), vec3(0.085, 0.095, 0.075), inland), vec3(0.62), dense * 0.9);
    light = surface * through * cover;
  }

  float glow = getGlow(low, 0.0149, 0.0008, pixel);
  vec3 self = vec3(0.34, 0.66, 0.40) * glow
    + vec3(0.62, 0.16, 0.10) * getGlow(low, 0.0125, 0.0045, pixel) * 0.2;
  light = light + air + self * shine * (isGround ? 0.10 : 1.0);
  color = vec4(light, max(cover, 1.0 - dot(through, vec3(0.3333))));
}`;
