import { DEVELOP } from "./studioShader";
import { startProgram, type Program } from "./webgl";

/**
 * One film for all solid scenes. They are exposed as light, which knows no upper limit, and
 * developed together: very bright places glow, the tones bend like on film, and a fine grain keeps
 * dark gradients free of steps. Between `begin` and `end` everything draws into the film.
 */
export interface Film {
  /** Takes the size of the canvas on the page in CSS pixels, and sets its number of pixels. */
  readonly resize: (width: number, height: number, pixelRatio: number) => FilmFormat;
  readonly getFormat: () => FilmFormat;
  /** Opens the shutter: from now on every draw call belongs to this picture. It starts black. */
  readonly begin: () => void;
  /** Develops the picture and puts it on the canvas, always without any transparency. */
  readonly end: (finish?: FilmFinish) => void;
  /** One step down for slow devices. Returns whether that was still possible. */
  readonly simplify: () => boolean;
  readonly dispose: () => void;
}

/** 3 is everything a scene has to offer, 0 the least that still looks right. */
export type Quality = 0 | 1 | 2 | 3;

export interface FilmFormat {
  /** In CSS pixels, like everything that has to do with the page. */
  readonly width: number;
  readonly height: number;
  /** Pixels of the picture per CSS pixel. */
  readonly ratio: number;
  readonly quality: Quality;
}

export interface FilmFinish {
  /** Brightens or darkens the whole picture. 1 by default. */
  readonly exposure?: number;
  /** How strongly bright places glow. 0 switches it off, `DEFAULT_BLOOM` is the default. */
  readonly bloom?: number;
  /** Blurs what is nearer or farther than the subject. Only for pictures of tiny things. */
  readonly focus?: Focus;
}

export interface Focus {
  /** Of the layer that was drawn last, exactly as given to its matrix. */
  readonly near: number;
  readonly far: number;
  /** Where the picture is sharp, in the same unit. */
  readonly distance: number;
  /** Radius of the blur of very distant things, as a share of the height of the picture. */
  readonly blur: number;
}

/** What a canvas for a film should be asked for. The film brings its own depth and smooth edges. */
export const FILM_CONTEXT: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  powerPreference: "high-performance",
};

export const DEFAULT_BLOOM = 0.2;

interface Rung {
  readonly hasFocus: boolean;
  /** The first picture of the glow has one pixel for so many of the film in each direction. */
  readonly glowStep: 2 | 4;
  readonly samples: number;
  /** Half the memory for light in coarser steps, which show on evenly lit steel. */
  readonly isCoarse: boolean;
  readonly ratio: number;
  readonly quality: Quality;
}

/** What a slow device gives up, the least visible first. */
const LADDER: readonly [Rung, ...Rung[]] = [
  { hasFocus: true, glowStep: 2, samples: 4, isCoarse: false, ratio: 2, quality: 3 },
  { hasFocus: false, glowStep: 2, samples: 4, isCoarse: false, ratio: 2, quality: 3 },
  { hasFocus: false, glowStep: 4, samples: 4, isCoarse: false, ratio: 2, quality: 2 },
  { hasFocus: false, glowStep: 4, samples: 2, isCoarse: true, ratio: 2, quality: 2 },
  { hasFocus: false, glowStep: 4, samples: 2, isCoarse: true, ratio: 1.5, quality: 1 },
  { hasFocus: false, glowStep: 4, samples: 2, isCoarse: true, ratio: 1, quality: 1 },
  { hasFocus: false, glowStep: 4, samples: 2, isCoarse: true, ratio: 0.75, quality: 0 },
];
/** A large screen would otherwise need half a gigabyte for smooth edges alone. */
const MOST_PIXELS = 4.2e6;
/** The glow gets wider with every level. The last one is about so many pixels high. */
const LAST_GLOW_HEIGHT = 28;
const MOST_GLOW_LEVELS = 6;
/** No blur gets larger, as a share of the height of the picture. */
const LARGEST_BLUR = 0.034;

const SCREEN_VERTEX = `#version 300 es
out vec2 spot;
void main() {
  // One triangle that covers the whole picture.
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  spot = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
in vec2 spot;
out vec4 color;
`;

const LOOK = `
/**
 * The light of one pixel. A single one that a layer got wrong, negative, endless or no number at all,
 * would otherwise spread with the glow over the whole picture. Of two values max keeps the first
 * unless the second is larger, so the order matters.
 */
vec3 look(ivec2 place) {
  return min(max(vec3(0.0), texelFetch(source, place, 0).rgb), 64.0);
}
`;

const SHORT = `
/** 1 if the film can hold no more light than white paper, and cuts off everything above. */
uniform float isShort;
`;

/**
 * Lets only bright light through. Looks at each of the 16 pixels by itself, because a lamp that is
 * smaller than a pixel would otherwise flicker while it moves.
 */
const GLOW_FRAGMENT = `${HEAD}${LOOK}${SHORT}
void main() {
  ivec2 last = textureSize(source, 0) - 1;
  ivec2 corner = ivec2(floor(spot * vec2(textureSize(source, 0)) - 1.5));
  vec3 sum = vec3(0.0);
  for (int index = 0; index < 16; index += 1) {
    ivec2 place = clamp(corner + ivec2(index % 4, index / 4), ivec2(0), last);
    vec3 light = look(place);
    float peak = max(light.r, max(light.g, light.b));
    // Lacquer in full light hardly glows, a lamp does. On a short film a lamp is what was cut off.
    float share = peak * peak / (peak * peak + 2.5);
    sum += light * (isShort > 0.5 ? 3.0 * pow(peak, 40.0) : share);
  }
  color = vec4(sum / 16.0, 1.0);
}`;

/** Half the size with 13 looks, so that nothing trembles on the way down. */
const SHRINK_FRAGMENT = `${HEAD}
void main() {
  vec2 pixel = 1.0 / vec2(textureSize(source, 0));
  vec3 sum = texture(source, spot).rgb * 0.125;
  for (int index = 0; index < 4; index += 1) {
    vec2 corner = vec2(index % 2, index / 2) * 2.0 - 1.0;
    vec2 side = index < 2 ? vec2(corner.x, 0.0) : vec2(0.0, corner.x);
    sum += texture(source, spot + corner * pixel).rgb * 0.125;
    sum += texture(source, spot + corner * 2.0 * pixel).rgb * 0.03125;
    sum += texture(source, spot + side * 2.0 * pixel).rgb * 0.0625;
  }
  color = vec4(sum, 1.0);
}`;

/** Soft enlarging and smoothing: nine looks, the middle one counts most. */
const SPREAD_FRAGMENT = `${HEAD}
void main() {
  vec2 pixel = 1.0 / vec2(textureSize(source, 0));
  vec4 sum = vec4(0.0);
  for (int index = 0; index < 9; index += 1) {
    vec2 shift = vec2(index % 3, index / 3) - 1.0;
    vec2 share = 2.0 - abs(shift);
    sum += texture(source, spot + shift * pixel) * share.x * share.y / 16.0;
  }
  color = sum;
}`;

/** Radius of the blur at a depth in pixels of the film: positive behind the subject. */
const LENS = `
uniform sampler2D depth;
/** Near, far and the subject in one unit, then the blur of very distant things in pixels. */
uniform vec4 focus;
uniform float largest;
float getBlur(ivec2 place) {
  float seen = texelFetch(depth, place, 0).r * 2.0 - 1.0;
  float away = 2.0 * focus.x * focus.y / (focus.y + focus.x - seen * (focus.y - focus.x));
  return clamp(focus.w * (1.0 - focus.z / away), -largest, largest);
}
`;

const SQUEEZE = `
/**
 * While places are blurred, a lamp must not outweigh all its neighbours, or its round spot would
 * get a ragged edge.
 */
vec3 squeeze(vec3 light) {
  return light / (1.0 + max(light.r, max(light.g, light.b)));
}
vec3 stretch(vec3 light) {
  return light / max(0.02, 1.0 - max(light.r, max(light.g, light.b)));
}
`;

const NOISE = `
/** Two chances from 0 to 1 for each pixel, the same in every picture. */
vec2 noise() {
  uvec2 seed = uvec2(gl_FragCoord.xy) * 1664525u + 1013904223u;
  for (int round = 0; round < 2; round += 1) {
    seed.x += seed.y * 1664525u;
    seed.y += seed.x * 1664525u;
    seed ^= seed >> 16u;
  }
  return vec2(seed) / 4294967295.0;
}
`;

/** Half the size, together with the blur of each place. The nearest of four pixels decides. */
const PREPARE_FRAGMENT = `${HEAD}${LOOK}${LENS}${SQUEEZE}
void main() {
  ivec2 last = textureSize(source, 0) - 1;
  ivec2 corner = ivec2(gl_FragCoord.xy) * 2;
  vec3 sum = vec3(0.0);
  float nearest = largest;
  for (int index = 0; index < 4; index += 1) {
    ivec2 place = min(corner + ivec2(index % 2, index / 2), last);
    sum += look(place);
    nearest = min(nearest, getBlur(place));
  }
  color = vec4(squeeze(sum / 4.0), nearest / 2.0);
}`;

/**
 * Collects the light of all places whose blur reaches this one. What lies in front spills over
 * everything, what lies behind never over something sharp, and what is sharp stays where it is. The
 * last number says how much is covered from the front.
 */
const GATHER_FRAGMENT = `${HEAD}
uniform float largest;
const int COUNT = 40;
void main() {
  ivec2 last = textureSize(source, 0) - 1;
  vec4 middle = texelFetch(source, ivec2(gl_FragCoord.xy), 0);
  float own = abs(middle.a);
  // Neighbours look in different directions, spread so that smoothing them afterwards is enough.
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float isFront = smoothstep(-0.5, -1.5, middle.a);
  // Without anything blurred around it a place keeps its own light, but only then.
  vec4 behind = vec4(middle.rgb, 1.0) * (own < 0.3 ? 1e-4 : 1.0 - isFront + 1e-4);
  vec4 before = vec4(middle.rgb, 1.0) * isFront;
  for (int index = 0; index < COUNT; index += 1) {
    float far = sqrt((float(index) + 0.5) / float(COUNT)) * largest * 0.5;
    float angle = float(index) * 2.3999632 + turn;
    vec2 place = gl_FragCoord.xy + vec2(cos(angle), sin(angle)) * far;
    // One place and no mixture, because half sharp and half blurred would count as a bit blurred.
    vec4 other = texelFetch(source, clamp(ivec2(place), ivec2(0), last), 0);
    float extent = abs(other.a);
    float front = smoothstep(-0.5, -1.5, other.a);
    before += vec4(other.rgb, 1.0) * front * smoothstep(far - 1.0, far + 1.0, extent);
    // Behind something in front everything counts, because it shines through where that is tiny.
    float share = max(smoothstep(0.15, 0.4, extent), isFront);
    float reach = own < 0.3 ? extent : min(extent, own * 2.0);
    share *= smoothstep(far - 1.0, far + 1.0, mix(reach, own, isFront));
    behind += vec4(other.rgb, 1.0) * share * (1.0 - front);
  }
  // Twice, so that nobody can look through the rim of a thing in front. What is behind it there was
  // never drawn, and a guess would leave a ring.
  float covered = min(1.0, before.a / float(COUNT + 1) * 2.0);
  // The finished picture shows a sharp place as it is, only covered by what lies in front of it. The
  // little that is left of the ground is for its blurred neighbours when the picture is enlarged.
  float ground = (1.0 - covered) * max(0.01, smoothstep(0.3, 1.2, own));
  vec3 light = behind.rgb / behind.a * ground + before.rgb / max(before.a, 1e-4) * covered;
  color = vec4(light / (ground + covered), covered);
}`;

const ALIKE = `
uniform sampler2D extents;
/**
 * Whether two places are blurred alike, from 0 to 1. Only those may be mixed, or a sharp thing would
 * shine into the blurred ground behind it. Never quite 0, for a narrow gap between two sharp things.
 */
float getLikeness(float one, float other) {
  float gulf = abs(one - other) / max(1.0, max(abs(one), abs(other)));
  return 1.001 - smoothstep(0.3, 0.7, gulf);
}
`;

/** Takes the grain out of the blur. The share from the front may spill over everything. */
const SMOOTH_FRAGMENT = `${HEAD}${ALIKE}
void main() {
  ivec2 last = textureSize(source, 0) - 1;
  ivec2 middle = ivec2(gl_FragCoord.xy);
  float extent = texelFetch(extents, middle, 0).a;
  vec3 sum = vec3(0.0);
  float whole = 0.0;
  float front = 0.0;
  for (int index = 0; index < 9; index += 1) {
    ivec2 shift = ivec2(index % 3, index / 3) - 1;
    ivec2 place = clamp(middle + shift, ivec2(0), last);
    vec4 other = texelFetch(source, place, 0);
    vec2 part = 2.0 - abs(vec2(shift));
    float share = part.x * part.y / 16.0;
    float weight = share * getLikeness(extent, texelFetch(extents, place, 0).a);
    sum += other.rgb * weight;
    whole += weight;
    front += other.a * share;
  }
  color = vec4(sum / whole, front);
}`;

/** Brings the blurred picture back to the full size. `blur` is that of the place in question. */
const ENLARGE = `
uniform sampler2D soft;
vec4 enlarge(float blur) {
  ivec2 last = textureSize(soft, 0) - 1;
  // Counted in pixels, because half of an odd number of them is rounded up.
  vec2 middle = gl_FragCoord.xy * 0.5 - 0.5;
  vec2 rest = fract(middle);
  vec3 sum = vec3(0.0);
  float whole = 0.0;
  float front = 0.0;
  for (int index = 0; index < 4; index += 1) {
    ivec2 shift = ivec2(index % 2, index / 2);
    ivec2 place = clamp(ivec2(floor(middle)) + shift, ivec2(0), last);
    vec4 other = texelFetch(soft, place, 0);
    vec2 part = mix(1.0 - rest, rest, vec2(shift));
    float share = part.x * part.y;
    float weight = share * getLikeness(blur / 2.0, texelFetch(extents, place, 0).a);
    sum += other.rgb * weight;
    whole += weight;
    front += other.a * share;
  }
  return vec4(sum / whole, front);
}
/**
 * How much of a place is blurred, from 0 to 1. The depth knows no half covered pixels, but with their
 * neighbours the outline of a sharp thing in front of a blurred one gets a smooth edge again.
 */
float getShare(ivec2 place, float blur) {
  ivec2 last = textureSize(source, 0) - 1;
  float own = smoothstep(0.6, 2.4, abs(blur));
  float sum = own * 2.0;
  for (int index = 0; index < 4; index += 1) {
    ivec2 shift = index < 2 ? ivec2(index * 2 - 1, 0) : ivec2(0, index * 2 - 5);
    float other = getBlur(clamp(place + shift, ivec2(0), last));
    sum += other < -0.6 ? own : smoothstep(0.6, 2.4, abs(other));
  }
  return sum / 6.0;
}
`;

const DEVELOP_FRAGMENT = `${HEAD}${LOOK}${SHORT}${LENS}${SQUEEZE}${ALIKE}${ENLARGE}${NOISE}${DEVELOP}
uniform sampler2D glow;
uniform float exposure;
uniform float bloom;
uniform float hasFocus;
void main() {
  ivec2 place = ivec2(gl_FragCoord.xy);
  vec3 light = look(place);
  if (hasFocus > 0.5) {
    float blur = getBlur(place);
    vec4 blurred = enlarge(blur);
    float share = 1.0 - (1.0 - getShare(place, blur)) * (1.0 - blurred.a);
    light = mix(light, stretch(blurred.rgb), share);
  }
  if (isShort > 0.5) {
    // What was cut off at white gets a little of its strength back. Otherwise lamps would be grey.
    float peak = max(light.r, max(light.g, light.b));
    light *= 1.0 + 0.6 * pow(peak, 12.0);
  }
  if (bloom > 0.0) light += texture(glow, spot).rgb * bloom;
  vec3 seen = develop(light * exposure);
  // The sum of two chances hides the 256 steps of a screen completely, a single one would not.
  vec2 grain = noise();
  color = vec4(seen + (grain.x + grain.y - 1.0) / 255.0, 1.0);
}`;

interface Target {
  readonly texture: WebGLTexture;
  readonly buffer: WebGLFramebuffer;
  readonly width: number;
  readonly height: number;
}

/** What the light is stored in, from `isCoarse`. */
type Stock = (isCoarse: boolean) => number;

/**
 * Light above white needs one of two extensions, and nearly every device has them. Without them
 * the answer is `null`, and the film falls back to 8 bits with a curve that spares the dark tones.
 */
function chooseStock(gl: WebGL2RenderingContext): Stock | null {
  if (gl.getExtension("EXT_color_buffer_float")) {
    return (isCoarse) => (isCoarse ? gl.R11F_G11F_B10F : gl.RGBA16F);
  }
  if (gl.getExtension("EXT_color_buffer_half_float")) return () => gl.RGBA16F;
  return null;
}

/** Returns `null` and reports the reason if the graphics card does not accept the programs. */
export function createFilm(gl: WebGL2RenderingContext): Film | null {
  // All at once, because then the graphics card translates them side by side.
  const started = {
    glow: startProgram(gl, SCREEN_VERTEX, GLOW_FRAGMENT),
    shrink: startProgram(gl, SCREEN_VERTEX, SHRINK_FRAGMENT),
    spread: startProgram(gl, SCREEN_VERTEX, SPREAD_FRAGMENT),
    prepare: startProgram(gl, SCREEN_VERTEX, PREPARE_FRAGMENT),
    gather: startProgram(gl, SCREEN_VERTEX, GATHER_FRAGMENT),
    smooth: startProgram(gl, SCREEN_VERTEX, SMOOTH_FRAGMENT),
    develop: startProgram(gl, SCREEN_VERTEX, DEVELOP_FRAGMENT),
  };
  const glow = started.glow.getProgram();
  const shrink = started.shrink.getProgram();
  const spread = started.spread.getProgram();
  const prepare = started.prepare.getProgram();
  const gather = started.gather.getProgram();
  const smooth = started.smooth.getProgram();
  const develop = started.develop.getProgram();
  if (!glow || !shrink || !spread || !prepare || !gather || !smooth || !develop) {
    for (const { remove } of Object.values(started)) remove();
    return null;
  }

  const stock = chooseStock(gl);
  const isShort = stock === null;
  const getLight = ({ isCoarse }: Rung) => stock?.(isCoarse) ?? gl.SRGB8_ALPHA8;
  const getSamples = (step: Rung) => {
    const counts = gl.getInternalformatParameter(
      gl.RENDERBUFFER,
      getLight(step),
      gl.SAMPLES,
    ) as Int32Array | null;
    return Math.min(step.samples, counts?.[0] ?? 0);
  };
  const empty = gl.createVertexArray();
  const stage = gl.createFramebuffer();
  const [stageLight, stageDepth] = [gl.createRenderbuffer(), gl.createRenderbuffer()];

  let rung = LADDER[0];
  let page = { width: 0, height: 0, pixelRatio: 1 };
  let format: FilmFormat = { width: 0, height: 0, ratio: 1, quality: rung.quality };
  let [width, height] = [0, 0];
  let scene: Target | null = null;
  let sceneDepth: WebGLTexture | null = null;
  let glowLevels: readonly Target[] = [];
  /** Three of half the size, only while something is out of focus. The first one knows by how much. */
  let blurs: readonly [Target, Target, Target] | null = null;
  let hadFocus = false;

  const createTexture = (kind: number, across: number, down: number, filter: number) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, kind, across, down);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    return texture;
  };
  const createTarget = (kind: number, across: number, down: number): Target => {
    const texture = createTexture(kind, across, down, gl.LINEAR);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer, width: across, height: down };
  };
  const removeTargets = (targets: readonly (Target | null)[]) => {
    for (const target of targets) {
      if (!target) continue;
      gl.deleteTexture(target.texture);
      gl.deleteFramebuffer(target.buffer);
    }
  };
  const removeFocus = () => {
    removeTargets(blurs ?? []);
    gl.deleteTexture(sceneDepth);
    blurs = null;
    sceneDepth = null;
  };

  const setSamples = (light: number, samples: number) => {
    for (const [buffer, kind, place] of [
      [stageLight, light, gl.COLOR_ATTACHMENT0],
      [stageDepth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
    ] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
    }
  };

  /** Everything depends on the number of pixels, so it is made anew whenever that changes. */
  const load = () => {
    removeTargets([scene, ...glowLevels]);
    removeFocus();
    const light = getLight(rung);
    scene = createTarget(light, width, height);
    const levels: Target[] = [];
    let [across, down] = [width / rung.glowStep, height / rung.glowStep];
    while (
      levels.length === 0 ||
      (levels.length < MOST_GLOW_LEVELS && down > LAST_GLOW_HEIGHT * 0.7)
    ) {
      levels.push(createTarget(light, Math.ceil(across), Math.ceil(down)));
      [across, down] = [across / 2, down / 2];
    }
    glowLevels = levels;
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    const samples = getSamples(rung);
    setSamples(light, samples);
    // Some devices promise smooth edges for this kind of light and then cannot keep it.
    const isComplete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (samples > 0 && !isComplete) setSamples(light, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const loadFocus = () => {
    if (blurs) return;
    const size = [Math.ceil(width / 2), Math.ceil(height / 2)] as const;
    // One number more than the light has: how far a place is out of focus.
    const create = () => createTarget(gl.RGBA16F, ...size);
    blurs = [create(), create(), create()];
    sceneDepth = createTexture(gl.DEPTH_COMPONENT24, width, height, gl.NEAREST);
  };

  const getRatio = ({ ratio }: Rung) =>
    Math.min(
      page.pixelRatio,
      ratio,
      Math.sqrt(MOST_PIXELS / Math.max(1, page.width * page.height)),
    );

  const apply = () => {
    const ratio = getRatio(rung);
    format = { width: page.width, height: page.height, ratio, quality: rung.quality };
    width = Math.max(1, Math.round(page.width * ratio));
    height = Math.max(1, Math.round(page.height * ratio));
    gl.canvas.width = width;
    gl.canvas.height = height;
    load();
  };

  const bind = (program: Program, name: string, unit: number, texture: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(program.find(name), unit);
  };
  /** Runs a program over a whole picture. `set` may give it more than its source. */
  const cover = (program: Program, source: Target, target: Target | null, set?: () => void) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
    gl.viewport(0, 0, target?.width ?? width, target?.height ?? height);
    gl.useProgram(program.program);
    bind(program, "source", 0, source.texture);
    set?.();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /** Brings the many samples of each pixel together, and the depth as well if it is needed. */
  const resolve = (picture: Target, needsDepth: boolean) => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, picture.buffer);
    gl.framebufferTexture2D(
      gl.DRAW_FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D,
      needsDepth ? sceneDepth : null,
      0,
    );
    const parts = gl.COLOR_BUFFER_BIT | (needsDepth ? gl.DEPTH_BUFFER_BIT : 0);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, parts, gl.NEAREST);
    // A phone need not carry the samples from its fast memory into the slow one.
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  };

  const spreadGlow = (picture: Target) => {
    const [first] = glowLevels;
    if (!first) return;
    cover(glow, picture, first, () => {
      gl.uniform1f(glow.find("isShort"), isShort ? 1 : 0);
    });
    glowLevels.slice(1).forEach((level, index) => {
      cover(shrink, glowLevels[index] ?? first, level);
    });
    // Back up again, and every level adds its own narrower glow.
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let index = glowLevels.length - 1; index > 0; index -= 1) {
      cover(spread, glowLevels[index] ?? first, glowLevels[index - 1] ?? first);
    }
    gl.disable(gl.BLEND);
  };

  return {
    resize: (across, down, pixelRatio) => {
      page = { width: across, height: down, pixelRatio };
      apply();
      return format;
    },
    getFormat: () => format,
    begin: () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.viewport(0, 0, width, height);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    end: ({ exposure = 1, bloom = DEFAULT_BLOOM, focus } = {}) => {
      if (!scene) return;
      const picture = scene;
      hadFocus = focus !== undefined;
      const sharpness = rung.hasFocus && !isShort ? focus : undefined;
      if (sharpness) loadFocus();
      else removeFocus();
      resolve(picture, sharpness !== undefined);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(empty);

      // Every sampler needs a texture, even one that the program does not look at this time.
      const setLens = (program: Program) => {
        const { near = 1, far = 1, distance = 1, blur = 0 } = sharpness ?? {};
        bind(program, "depth", 1, sceneDepth ?? picture.texture);
        gl.uniform4f(program.find("focus"), near, far, distance, blur * height);
      };
      const setLargest = (program: Program) => {
        gl.uniform1f(program.find("largest"), LARGEST_BLUR * height);
      };
      if (blurs) {
        const [extents, gathered, smoothed] = blurs;
        cover(prepare, picture, extents, () => {
          setLens(prepare);
          setLargest(prepare);
        });
        cover(gather, extents, gathered, () => {
          setLargest(gather);
        });
        cover(smooth, gathered, smoothed, () => {
          bind(smooth, "extents", 1, extents.texture);
        });
      }
      if (bloom > 0) spreadGlow(picture);
      cover(develop, picture, null, () => {
        setLens(develop);
        setLargest(develop);
        bind(develop, "glow", 2, glowLevels[0]?.texture ?? picture.texture);
        bind(develop, "soft", 3, blurs?.[2].texture ?? picture.texture);
        bind(develop, "extents", 4, blurs?.[0].texture ?? picture.texture);
        gl.uniform1f(develop.find("hasFocus"), blurs ? 1 : 0);
        gl.uniform1f(develop.find("isShort"), isShort ? 1 : 0);
        gl.uniform1f(develop.find("exposure"), exposure);
        gl.uniform1f(develop.find("bloom"), bloom / Math.max(1, glowLevels.length));
      });
      gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(null);
    },
    simplify: () => {
      const look = (step: Rung) =>
        [
          step.hasFocus && hadFocus && !isShort,
          step.glowStep,
          getSamples(step),
          getLight(step),
          getRatio(step),
          step.quality,
        ].join();
      const next = LADDER.slice(LADDER.indexOf(rung) + 1).find((step) => look(step) !== look(rung));
      if (!next) return false;
      rung = next;
      apply();
      return true;
    },
    dispose: () => {
      removeTargets([scene, ...glowLevels]);
      removeFocus();
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageLight);
      gl.deleteRenderbuffer(stageDepth);
      gl.deleteVertexArray(empty);
      for (const { remove } of Object.values(started)) remove();
    },
  };
}
