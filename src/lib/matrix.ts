/** Four columns of four numbers, as the graphics card expects them. */
export type Matrix = Float32Array;
export type Vector = readonly [x: number, y: number, z: number];

export const createMatrix = (...values: readonly number[]): Matrix => Float32Array.from(values);

/** Applies `b` first and then `a`. */
function multiplyTwo(a: Matrix, b: Matrix): Matrix {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let index = 0; index < 4; index += 1) {
        sum += (a[index * 4 + row] ?? 0) * (b[column * 4 + index] ?? 0);
      }
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

/** Reads like the way from the world to the part: the last one is applied first. */
export const combine = (first: Matrix, ...others: readonly Matrix[]): Matrix =>
  others.reduce(multiplyTwo, first);

export const move = (x: number, y: number, z: number): Matrix =>
  createMatrix(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1);

export const resize = (x: number, y = x, z = x): Matrix =>
  createMatrix(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);

export function turnX(angle: number): Matrix {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return createMatrix(1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1);
}

export function turnY(angle: number): Matrix {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return createMatrix(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1);
}

export function turnZ(angle: number): Matrix {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return createMatrix(c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
}

/** Where a point ends up. The fourth number says how far away it is in a perspective. */
export function applyMatrix(matrix: Matrix, [x, y, z]: Vector): readonly number[] {
  return [0, 1, 2, 3].map(
    (row) =>
      (matrix[row] ?? 0) * x +
      (matrix[4 + row] ?? 0) * y +
      (matrix[8 + row] ?? 0) * z +
      (matrix[12 + row] ?? 0),
  );
}

/**
 * What a camera makes of the space in front of it, looking along -z. `angle` lies between the lower
 * and the upper edge, in radians. The shifts move the middle of the view in the picture, in halves
 * of the picture, to the right and upwards. Like the shift of a lens they change nothing about the
 * perspective, so the same things stay hidden behind the same others.
 */
export function perspective(
  angle: number,
  aspect: number,
  near: number,
  far: number,
  shiftX = 0,
  shiftY = 0,
): Matrix {
  const height = 1 / Math.tan(angle / 2);
  return createMatrix(
    ...[height / aspect, 0, 0, 0],
    ...[0, height, 0, 0],
    ...[-shiftX, -shiftY, (far + near) / (near - far), -1],
    ...[0, 0, (2 * far * near) / (near - far), 0],
  );
}

/**
 * Turns the space so that a camera with these three directions looks along -z. They have to be of
 * length 1 and at right angles to each other. Moves nothing, see `move`.
 */
export const lookAlong = (right: Vector, up: Vector, forward: Vector): Matrix =>
  createMatrix(
    ...[right[0], up[0], -forward[0], 0],
    ...[right[1], up[1], -forward[1], 0],
    ...[right[2], up[2], -forward[2], 0],
    ...[0, 0, 0, 1],
  );
