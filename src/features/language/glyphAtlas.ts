import type { Vector } from "../../lib/matrix";
import { startProgram, waitForPrograms } from "../../lib/webgl";
import { getAdvance, LETTERS, measureText } from "./ringLayout";

/**
 * All letters of the scene in one picture. It stores how far every point is from the edge of its
 * letter instead of the letter itself, so words stay sharp from every distance.
 */
export interface GlyphAtlas {
  readonly texture: WebGLTexture;
  /** Where a letter lies in the picture, or `null` if the scene cannot write it. */
  readonly find: (letter: string) => Glyph | null;
  readonly dispose: () => void;
}

export interface Glyph {
  /** Left, upper, right and lower edge as shares of the picture. */
  readonly area: readonly [left: number, top: number, right: number, bottom: number];
  /** Size of this area for a type size of 1. The letter stands in its middle. */
  readonly width: number;
  readonly height: number;
}

/** Pixels of the finished picture for a type size of 1. */
const TYPE = 64;
/** How far around a letter distances are known, in pixels of the finished picture. */
const MARGIN = 10;
/** The letters are painted larger, because an edge lies somewhere between two pixels. */
const DETAIL = 2;
const WIDTH = 1024;
/** From the lowest tail to the dots of a capital Ä, and where the line of the letters lies in it. */
const CELL_HEIGHT = Math.ceil(TYPE * 1.16) + MARGIN * 2;
const BASELINE = MARGIN + TYPE * 0.905;
/** From the upper edge of its cell to the middle of a full stop. */
const DOT_DEPTH = BASELINE - TYPE * 0.065;
const FONT = '"DM Sans Variable", "DM Sans", system-ui, sans-serif';

const VERTEX = `#version 300 es
out vec2 spot;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  spot = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

/** First across, then down: together that is the distance in every direction. */
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
uniform bool isSecond;
uniform float reach;
in vec2 spot;
out vec4 color;
void main() {
  ivec2 last = textureSize(source, 0) - 1;
  ivec2 place = ivec2(spot * vec2(textureSize(source, 0)));
  int range = int(reach);
  // To the nearest point of the letter, and to the nearest one beside it.
  vec2 nearest = vec2(1.0);
  for (int step = -range; step <= range; step += 1) {
    ivec2 other = clamp(place + (isSecond ? ivec2(0, step) : ivec2(step, 0)), ivec2(0), last);
    vec4 seen = texelFetch(source, other, 0);
    float away = abs(float(step)) / reach;
    vec2 found = isSecond ? sqrt(seen.rg * seen.rg + away * away)
      : (seen.r > 0.5 ? vec2(away, 1.0) : vec2(1.0, away));
    nearest = min(nearest, found);
  }
  color = isSecond ? vec4(0.5 + 0.5 * (nearest.g - nearest.r), 0.0, 0.0, 1.0) : vec4(nearest, 0.0, 1.0);
}`;

interface Cell {
  readonly letter: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

function arrangeCells(): { readonly cells: readonly Cell[]; readonly height: number } {
  let [x, y] = [0, 0];
  const cells = LETTERS.map((letter): Cell => {
    const width = Math.ceil(getAdvance(letter) * TYPE) + MARGIN * 2;
    if (x + width > WIDTH) [x, y] = [0, y + CELL_HEIGHT];
    const cell = { letter, x, y, width };
    x += width;
    return cell;
  });
  return { cells, height: y + CELL_HEIGHT };
}

function paintLetters(cells: readonly Cell[], height: number): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * DETAIL;
  canvas.height = height * DETAIL;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "white";
  context.textAlign = "center";
  context.font = `600 ${String(TYPE * DETAIL)}px ${FONT}`;
  for (const { letter, x, y, width } of cells) {
    context.fillText(letter, (x + width / 2) * DETAIL, (y + BASELINE) * DETAIL);
  }
  return canvas;
}

/** `null` if the graphics card or the browser refuses, or if nobody waits any more. */
export async function createGlyphAtlas(
  gl: WebGL2RenderingContext,
  signal: AbortSignal,
): Promise<GlyphAtlas | null> {
  const started = startProgram(gl, VERTEX, FRAGMENT);
  try {
    // Without it the letters of the system are painted, which is no reason to give up.
    await document.fonts.load(`600 ${String(TYPE)}px ${FONT}`, LETTERS.join(""));
  } catch {
    console.warn("The letters of the tree are drawn with the font of the system.");
  }
  const programs = await waitForPrograms([started], signal);
  if (!programs) return null;
  const [program] = programs;

  const { cells, height } = arrangeCells();
  const canvas = paintLetters(cells, height);
  if (!canvas) {
    started.remove();
    return null;
  }
  const createTexture = (kind: number, across: number, down: number, levels: number) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, kind, across, down);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    return texture;
  };
  gl.activeTexture(gl.TEXTURE0);
  const painted = createTexture(gl.RGBA8, canvas.width, canvas.height, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  const across = createTexture(gl.RGBA8, canvas.width, canvas.height, 1);
  const levels = 5;
  const texture = createTexture(gl.RGBA8, WIDTH, height, levels);

  const buffer = gl.createFramebuffer();
  const empty = gl.createVertexArray();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.bindVertexArray(empty);
  gl.useProgram(program.program);
  gl.uniform1i(program.find("source"), 0);
  gl.uniform1f(program.find("reach"), MARGIN * DETAIL);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.SCISSOR_TEST);
  gl.colorMask(true, true, true, true);
  for (const [source, target, width, tall, isSecond] of [
    [painted, across, canvas.width, canvas.height, 0],
    [across, texture, WIDTH, height, 1],
  ] as const) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.viewport(0, 0, width, tall);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.uniform1i(program.find("isSecond"), isSecond);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindVertexArray(null);
  gl.deleteFramebuffer(buffer);
  gl.deleteVertexArray(empty);
  gl.deleteTexture(painted);
  gl.deleteTexture(across);
  started.remove();

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const sharpness = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharpness) gl.texParameteri(gl.TEXTURE_2D, sharpness.TEXTURE_MAX_ANISOTROPY_EXT, 8);

  const glyphs = new Map(
    cells.map(({ letter, x, y, width }): [string, Glyph] => [
      letter,
      {
        area: [x / WIDTH, y / height, (x + width) / WIDTH, (y + CELL_HEIGHT) / height],
        width: width / TYPE,
        height: CELL_HEIGHT / TYPE,
      },
    ]),
  );
  return {
    texture,
    find: (letter) => glyphs.get(letter) ?? null,
    dispose: () => {
      gl.deleteTexture(texture);
    },
  };
}

/** Light, and how much of what lies behind it is covered. */
export type Ink = readonly [red: number, green: number, blue: number, cover: number];

/** Collects the letters of one picture. */
export interface LetterWriter {
  readonly clear: () => void;
  /** `right` and `up` have length 1 and say how the letter lies in space. */
  readonly addLetter: (
    letter: string,
    middle: Vector,
    right: Vector,
    up: Vector,
    size: number,
    ink: Ink,
  ) => void;
  /** A line of text around its middle. */
  readonly addText: (
    text: string,
    middle: Vector,
    right: Vector,
    up: Vector,
    size: number,
    ink: Ink,
  ) => void;
  /** A straight stroke. `side` has length 1 and points across it. */
  readonly addStroke: (from: Vector, to: Vector, side: Vector, width: number, ink: Ink) => void;
  readonly getNumbers: () => Float32Array;
}

/** Numbers for one letter: middle, half a width, half a height, place in the atlas, ink. */
const LETTER_NUMBERS = 17;

const NOWHERE: Vector = [0, 0, 0];
const go = (from: Vector, direction: Vector, way: number): Vector => [
  from[0] + direction[0] * way,
  from[1] + direction[1] * way,
  from[2] + direction[2] * way,
];

export function createLetterWriter(atlas: Pick<GlyphAtlas, "find">): LetterWriter {
  let numbers = new Float32Array(LETTER_NUMBERS * 256);
  let count = 0;
  const add = (
    middle: Vector,
    across: Vector,
    upwards: Vector,
    area: readonly number[],
    ink: Ink,
  ) => {
    if ((count + 1) * LETTER_NUMBERS > numbers.length) {
      const larger = new Float32Array(numbers.length * 2);
      larger.set(numbers);
      numbers = larger;
    }
    numbers.set([...middle, ...across, ...upwards, ...area, ...ink], count * LETTER_NUMBERS);
    count += 1;
  };
  const addLetter: LetterWriter["addLetter"] = (letter, middle, right, up, size, ink) => {
    const glyph = atlas.find(letter);
    if (!glyph) return;
    const across = go(NOWHERE, right, (glyph.width * size) / 2);
    const upwards = go(NOWHERE, up, (glyph.height * size) / 2);
    add(middle, across, upwards, glyph.area, ink);
  };
  return {
    clear: () => {
      count = 0;
    },
    addLetter,
    addText: (text, middle, right, up, size, ink) => {
      let place = -measureText(text) / 2;
      for (const letter of text) {
        const width = getAdvance(letter);
        addLetter(letter, go(middle, right, (place + width / 2) * size), right, up, size, ink);
        place += width;
      }
    },
    addStroke: (from, to, side, width, ink) => {
      // The middle of the full stop is evenly filled, so it can be stretched to a line.
      const dot = atlas.find(".");
      if (!dot) return;
      const [left, top, right, bottom] = dot.area;
      const x = (left + right) / 2;
      const y = top + ((bottom - top) * DOT_DEPTH) / CELL_HEIGHT;
      const half: Vector = [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2, (to[2] - from[2]) / 2];
      add(go(from, half, 1), go(NOWHERE, side, width / 2), half, [x, y, x, y], ink);
    },
    getNumbers: () => numbers.subarray(0, count * LETTER_NUMBERS),
  };
}
