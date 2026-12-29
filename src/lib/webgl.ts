export interface Program {
  readonly program: WebGLProgram;
  /** The place of a uniform. Unknown names are ignored by the browser. */
  readonly find: (name: string) => WebGLUniformLocation | null;
}

/** A program that the graphics card is still translating. */
export interface StartedProgram {
  /** Whether `getProgram` answers without waiting. */
  readonly isReady: () => boolean;
  /** Waits if necessary. Returns `null` and reports the reason if the card does not accept it. */
  readonly getProgram: () => Program | null;
  readonly remove: () => void;
}

/** Milliseconds between two looks at a program that is not ready yet. */
const LOOK_AGAIN = 8;

/**
 * Hands a program to the graphics card and returns at once. Translating a large one takes longer
 * than a picture may take, so whoever has time should ask `isReady` first.
 */
export function startProgram(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
): StartedProgram {
  // Without the extension nobody can know, and then the first use has to wait.
  const progress = gl.getExtension("KHR_parallel_shader_compile");
  const program = gl.createProgram();
  const shaders = (
    [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const
  ).flatMap(([type, source]) => {
    const shader = gl.createShader(type);
    if (!shader) return [];
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return [shader];
  });
  gl.linkProgram(program);

  const removeShaders = () => {
    for (const shader of shaders) gl.deleteShader(shader);
  };
  const check = (): Program | null => {
    const isAccepted = Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
    // A lost context is no fault of the program, and there is nothing to read about it.
    if (!isAccepted && !gl.isContextLost()) {
      const reasons = [
        gl.getProgramInfoLog(program),
        ...shaders.map((shader) => gl.getShaderInfoLog(shader)),
      ];
      console.error("The picture cannot be drawn:", reasons.filter(Boolean).join("\n"));
    }
    removeShaders();
    if (!isAccepted) return null;
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      program,
      find: (name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        return places.get(name) ?? null;
      },
    };
  };

  let result: Program | null | undefined;
  return {
    isReady: () =>
      result !== undefined ||
      !progress ||
      Boolean(gl.getProgramParameter(program, progress.COMPLETION_STATUS_KHR)),
    getProgram: () => {
      if (result === undefined) result = check();
      return result;
    },
    remove: () => {
      // They are still there if nobody has asked for the result.
      if (result === undefined) removeShaders();
      gl.deleteProgram(program);
    },
  };
}

/** Returns `null` and reports the reason if the graphics card does not accept the program. */
export const createProgram = (
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
): Program | null => finishPrograms([startProgram(gl, vertex, fragment)])?.[0] ?? null;

/** A renderer owns its whole set of programs or none of it, even on a partial link failure. */
export function finishPrograms<const Started extends readonly StartedProgram[]>(
  started: Started,
): { readonly [Index in keyof Started]: Program } | null {
  const programs = started.map(({ getProgram }) => getProgram());
  if (programs.includes(null)) {
    for (const { remove } of started) remove();
    return null;
  }
  return programs as unknown as { readonly [Index in keyof Started]: Program };
}

/**
 * Answers as soon as all programs can be used, without holding up a single picture. The answer is
 * `null` if the card refuses one of them or if `signal` says that nobody needs them any more.
 */
export async function waitForPrograms<const Started extends readonly StartedProgram[]>(
  started: Started,
  signal?: AbortSignal,
): Promise<{ readonly [Index in keyof Started]: Program } | null> {
  while (!signal?.aborted && !started.every(({ isReady }) => isReady())) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN));
  }
  if (signal?.aborted) {
    for (const { remove } of started) remove();
    return null;
  }
  return finishPrograms(started);
}

/** Waits until the graphics card has finished everything so far. Only for measuring. */
export function finish(gl: WebGL2RenderingContext): void {
  // Reading a pixel waits reliably, `gl.finish` does not in every browser.
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

/** Bytes arrive in the shader as shares from 0 to 1. */
export type Numbers = Float32Array | Uint8Array;

/**
 * How an input of the shader is called and how many numbers belong to it. With a divisor of 1 it
 * changes from copy to copy instead of from corner to corner.
 */
export type Field = readonly [name: string, size: number, divisor?: number];

export interface MeshExtras {
  /** Which corners form the triangles, so that shared corners are stored only once. */
  readonly indices?: Uint16Array | Uint32Array;
  /** More blocks of numbers, for example the places of the copies. */
  readonly blocks?: readonly (readonly [numbers: Numbers, fields: readonly Field[]])[];
}

export interface Mesh {
  readonly array: WebGLVertexArrayObject;
  /** Corners to draw, or indices if there are any. 0 if the shader makes up the corners itself. */
  readonly count: number;
  /** How many copies there are numbers for. 1 if no field has a divisor. */
  readonly copies: number;
  /** The kind of the indices, or `null` without any. */
  readonly indexType: number | null;
  /** One for each block of numbers, the first argument of `loadMesh` first. */
  readonly buffers: readonly WebGLBuffer[];
  readonly remove: () => void;
}

/** Puts numbers into the memory of the graphics card and explains their order. */
export function loadMesh(
  gl: WebGL2RenderingContext,
  { program }: Program,
  numbers: Numbers,
  fields: readonly Field[],
  { indices, blocks = [] }: MeshExtras = {},
): Mesh {
  const array = gl.createVertexArray();
  gl.bindVertexArray(array);
  const buffers: WebGLBuffer[] = [];
  const corners: number[] = [];
  const copies: number[] = [];
  for (const [block, order] of [[numbers, fields] as const, ...blocks]) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, block, gl.STATIC_DRAW);
    buffers.push(buffer);
    const isBytes = block instanceof Uint8Array;
    const type = isBytes ? gl.UNSIGNED_BYTE : gl.FLOAT;
    const bytes = block.BYTES_PER_ELEMENT;
    const stride = order.reduce((sum, [, size]) => sum + size, 0);
    let offset = 0;
    for (const [name, size, divisor = 0] of order) {
      const place = gl.getAttribLocation(program, name);
      if (place >= 0) {
        gl.enableVertexAttribArray(place);
        gl.vertexAttribPointer(place, size, type, isBytes, stride * bytes, offset * bytes);
        if (divisor > 0) gl.vertexAttribDivisor(place, divisor);
      }
      offset += size;
      if (divisor > 0) copies.push((block.length / stride) * divisor);
      else corners.push(block.length / stride);
    }
  }
  const indexBuffer = indices ? gl.createBuffer() : null;
  if (indices) {
    // The array remembers this one by itself.
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  const indexType = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  return {
    array,
    count: indices?.length ?? corners[0] ?? 0,
    copies: copies.length > 0 ? Math.min(...copies) : 1,
    indexType: indices ? indexType : null,
    buffers,
    remove: () => {
      gl.deleteVertexArray(array);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
      gl.deleteBuffer(indexBuffer);
    },
  };
}

/** Replaces a block by new numbers of the same kind, as many as before or fewer. */
export function updateMesh(
  gl: WebGL2RenderingContext,
  { buffers }: Mesh,
  numbers: Numbers,
  block = 0,
): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[block] ?? null);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, numbers);
}

/** Draws everything, or fewer corners or copies. The program and its uniforms must be set. */
export function drawMesh(
  gl: WebGL2RenderingContext,
  { array, count, copies, indexType }: Mesh,
  mode: number = gl.TRIANGLES,
  { corners = count, times = copies }: { readonly corners?: number; readonly times?: number } = {},
): void {
  gl.bindVertexArray(array);
  if (indexType === null) gl.drawArraysInstanced(mode, 0, corners, times);
  else gl.drawElementsInstanced(mode, corners, indexType, 0, times);
  gl.bindVertexArray(null);
}
