import type { Vector } from "../../lib/matrix";
import type { Quality } from "../../lib/film";
import { loadMesh, updateMesh, type Field, type Mesh, type Program } from "../../lib/webgl";

/** Shapes, pictures and memory of the graphics card for `treeScene.ts`. Knows nothing about words. */

interface Shape {
  readonly spots: Float32Array;
  readonly indices: Uint16Array;
}

/** Rows of points around an axis, joined to a skin. `sides` + 1, because the last one closes it. */
function join(rows: readonly (readonly number[])[], sides: number): Shape {
  const spots = rows.flatMap((row) =>
    Array.from({ length: sides + 1 }, (_, side) => [row[0] ?? 0, side / sides, ...row.slice(1)]),
  );
  const indices: number[] = [];
  for (let row = 0; row < rows.length - 1; row += 1) {
    for (let side = 0; side < sides; side += 1) {
      const [a, b] = [row * (sides + 1) + side, (row + 1) * (sides + 1) + side];
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { spots: Float32Array.from(spots.flat()), indices: Uint16Array.from(indices) };
}

/** Along the tube, around it, and up to a quarter turn over its rounded end. */
export const createTube = (sections: number, sides: number): Shape =>
  join(
    [
      ...Array.from({ length: sections + 1 }, (_, index) => [index / sections, 0]),
      ...[0.35, 0.7, 1].map((over) => [1, over]),
    ],
    sides,
  );

/** Radius, around, height from -1 to 1, then the direction of the skin: outwards and upwards. */
export const createPlate = (sides: number): Shape =>
  join(
    [
      [0, -1, 0, -1],
      [0.96, -1, 0, -1],
      [1, -0.55, 1, -0.3],
      [1, 0.55, 1, 0.3],
      [0.96, 1, 0, 1],
      [0, 1, 0, 1],
    ],
    sides,
  );

/** Numbers of one straight or bent tube for `BRANCH_VERTEX`. */
export const BRANCH_FIELDS: readonly Field[] = [
  ["from", 4, 1],
  ["to", 4, 1],
  ["lean", 4, 1],
  ["trait", 4, 1],
  ["shift", 2, 1],
];
export const BRANCH_NUMBERS = 18;
export const TIP_FIELDS: readonly Field[] = [
  ["tip", 4, 1],
  ["isChosen", 1, 1],
];
export const ROOT_FIELDS: readonly Field[] = [
  ["word", 4, 1],
  ["strand", 4, 1],
  ["trait", 4, 1],
];
export const THREAD_FIELDS: readonly Field[] = [
  ["word", 4, 1],
  ["strand", 2, 1],
];
export const LETTER_FIELDS: readonly Field[] = [
  ["middle", 3, 1],
  ["across", 3, 1],
  ["upwards", 3, 1],
  ["area", 4, 1],
  ["ink", 4, 1],
];
export const PLATE_FIELDS: readonly Field[] = [
  ["disc", 4, 1],
  ["kind", 1, 1],
];

/** A straight tube. Its lower end has to come first. */
export function getStraight(
  from: Vector,
  to: Vector,
  radius: number,
  light: number,
  chosen = 0,
): readonly number[] {
  const rise = Math.max(1e-3, to[1] - from[1]);
  const [x, z] = [(to[0] - from[0]) / rise, (to[2] - from[2]) / rise];
  return [...from, radius, to[0], from[1] + rise, to[2], light, x, z, x, z, chosen, 1, 0, 0, 0, 0];
}

export interface ChangingMesh {
  /** Replaces all copies. The mesh to draw, `null` if there is nothing. */
  readonly set: (numbers: Float32Array) => Mesh | null;
  readonly remove: () => void;
}

/** A shape whose copies change with every picture. They move into a larger home when needed. */
export function createChangingMesh(
  gl: WebGL2RenderingContext,
  program: Program,
  shape: Shape | Float32Array,
  spots: readonly Field[],
  fields: readonly Field[],
): ChangingMesh {
  const size = fields.reduce((sum, [, count]) => sum + count, 0);
  let mesh: Mesh | null = null;
  let room = 0;
  return {
    set: (numbers) => {
      const copies = numbers.length / size;
      if (copies === 0) return null;
      if (!mesh || copies > room) {
        mesh?.remove();
        room = Math.ceil(Math.max(32, copies * 1.5));
        const isPlain = shape instanceof Float32Array;
        mesh = loadMesh(gl, program, isPlain ? shape : shape.spots, spots, {
          ...(isPlain ? {} : { indices: shape.indices }),
          blocks: [[new Float32Array(room * size), fields]],
        });
      }
      updateMesh(gl, mesh, numbers, 1);
      return { ...mesh, copies };
    },
    remove: () => mesh?.remove(),
  };
}

export interface Target {
  readonly texture: WebGLTexture;
  /** Clears it and lets everything draw into it. */
  readonly open: () => void;
  /** Brings the samples together and makes the blurred versions. */
  readonly close: () => void;
  readonly dispose: () => void;
}

const BLURRED_LEVELS = 7;

/** A picture besides the film, with blurred versions of itself. */
export function createTarget(
  gl: WebGL2RenderingContext,
  wantedWidth: number,
  wantedHeight: number,
  samples: number,
): Target {
  // At least as large as its last blurred version needs.
  const least = 2 ** (BLURRED_LEVELS - 1);
  const [width, height] = [wantedWidth, wantedHeight].map((side) =>
    Math.max(least, Math.round(side)),
  ) as [number, number];
  // Light above white, or bright branches would leave a grey picture in the ice.
  const canFloat =
    gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
  const kind = canFloat ? gl.RGBA16F : gl.RGBA8;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, BLURRED_LEVELS, kind, width, height);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  const [stage, picture] = [gl.createFramebuffer(), gl.createFramebuffer()];
  const [light, depth] = [gl.createRenderbuffer(), gl.createRenderbuffer()];
  gl.bindFramebuffer(gl.FRAMEBUFFER, picture);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
  const load = (count: number) => {
    for (const [buffer, format, place] of [
      [light, kind, gl.COLOR_ATTACHMENT0],
      [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
    ] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, count, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
    }
  };
  load(samples);
  // Some devices promise smooth edges for this kind of light and then cannot keep it.
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) load(0);
  return {
    texture,
    open: () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.viewport(0, 0, width, height);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.CULL_FACE);
    },
    close: () => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, picture);
      const area = [0, 0, width, height] as const;
      gl.blitFramebuffer(...area, ...area, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    dispose: () => {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(stage);
      gl.deleteFramebuffer(picture);
      gl.deleteRenderbuffer(light);
      gl.deleteRenderbuffer(depth);
    },
  };
}

interface Detail {
  /** Into the depth of the ice. */
  readonly looks: number;
  /** Size of the mirror picture and of the picture in the ice, as shares of the film. */
  readonly mirror: number;
  readonly below: number;
  readonly samples: number;
}

/** What a device draws besides the tree itself, after the measurement in `build/S0-tree.md`. */
const DETAILS: Readonly<Record<Quality, Detail>> = {
  0: { looks: 2, mirror: 0, below: 0.5, samples: 0 },
  1: { looks: 4, mirror: 0.34, below: 0.5, samples: 0 },
  2: { looks: 8, mirror: 0.5, below: 0.6, samples: 2 },
  3: { looks: 16, mirror: 0.5, below: 0.8, samples: 4 },
};
export const getDetail = (quality: Quality): Detail => DETAILS[quality];

const PATTERN_SIDE = 1024;

/** Runs a program once and keeps what it paints as a pattern that repeats without a seam. */
export function paintPattern(gl: WebGL2RenderingContext, { program }: Program): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA8, PATTERN_SIDE, PATTERN_SIDE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // Ice is seen from far away and at a low angle, where ordinary filters would only leave grey.
  const sharpness = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharpness) gl.texParameteri(gl.TEXTURE_2D, sharpness.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  const [buffer, empty] = [gl.createFramebuffer(), gl.createVertexArray()];
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.viewport(0, 0, PATTERN_SIDE, PATTERN_SIDE);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.SCISSOR_TEST);
  gl.colorMask(true, true, true, true);
  gl.useProgram(program);
  gl.bindVertexArray(empty);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(buffer);
  gl.deleteVertexArray(empty);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}
