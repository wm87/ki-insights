/** Triangles without shared corners. Six numbers per corner: point and normal. */
export type Solid = Float32Array;

type Corner = readonly [x: number, y: number, z: number, nx: number, ny: number, nz: number];

/** Joins corners on a grid to triangles, two for each cell. */
function weave(columns: number, rows: number, getCorner: (u: number, v: number) => Corner): Solid {
  const numbers: number[] = [];
  const corners = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: columns + 1 }, (__, column) => getCorner(column / columns, row / rows)),
  );
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [a, b, c, d] = [
        corners[row]?.[column],
        corners[row]?.[column + 1],
        corners[row + 1]?.[column + 1],
        corners[row + 1]?.[column],
      ];
      if (a && b && c && d) numbers.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return Float32Array.from(numbers);
}

export function join(...solids: readonly Solid[]): Solid {
  const result = new Float32Array(solids.reduce((sum, { length }) => sum + length, 0));
  let offset = 0;
  for (const solid of solids) {
    result.set(solid, offset);
    offset += solid.length;
  }
  return result;
}

export function shift(solid: Solid, x: number, y: number, z: number): Solid {
  return solid.map((value, index) => value + ([x, y, z][index % 6] ?? 0));
}

const FACES = [
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 1, 0],
  ],
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
] as const;

/**
 * A body between a ball (`power` 2) and a box (large `power`). It has no edge where the curvature
 * jumps, so that reflections flow over it like over a real, moulded shell.
 */
export function createPebble(
  [a, b, c]: readonly [width: number, height: number, depth: number],
  power = 3.2,
  detail = 22,
): Solid {
  return join(
    ...FACES.map(([front, right, up]) =>
      weave(detail, detail, (u, v) => {
        // Evenly spread angles instead of evenly spread points.
        const [s, t] = [Math.tan((u - 0.5) * (Math.PI / 2)), Math.tan((v - 0.5) * (Math.PI / 2))];
        const [dx = 0, dy = 0, dz = 0] = [0, 1, 2].map(
          (axis) => (front[axis] ?? 0) + (right[axis] ?? 0) * s + (up[axis] ?? 0) * t,
        );
        const size =
          (Math.abs(dx / a) ** power + Math.abs(dy / b) ** power + Math.abs(dz / c) ** power) **
          (-1 / power);
        const [x, y, z] = [dx * size, dy * size, dz * size];
        const slope = (value: number, extent: number) =>
          (Math.sign(value) * Math.abs(value / extent) ** (power - 1)) / extent;
        const normal = [slope(x, a), slope(y, b), slope(z, c)] as const;
        const length = Math.hypot(...normal) || 1;
        return [x, y, z, normal[0] / length, normal[1] / length, normal[2] / length];
      }),
    ),
  );
}

/** Turns an outline of radius and height around the vertical axis, like a potter. */
export function createVase(
  outline: readonly (readonly [radius: number, height: number])[],
  columns = 28,
): Solid {
  const last = outline.length - 1;
  const at = (index: number) => outline[Math.min(last, Math.max(0, index))] ?? [0, 0];
  return weave(columns, last, (u, v) => {
    const row = Math.round(v * last);
    const [radius, height] = at(row);
    const [[beforeRadius, beforeHeight], [afterRadius, afterHeight]] = [at(row - 1), at(row + 1)];
    const angle = -u * 2 * Math.PI;
    const [outwards, upwards] = [afterHeight - beforeHeight, beforeRadius - afterRadius];
    const length = Math.hypot(outwards, upwards) || 1;
    return [
      Math.cos(angle) * radius,
      height,
      Math.sin(angle) * radius,
      (Math.cos(angle) * outwards) / length,
      upwards / length,
      (Math.sin(angle) * outwards) / length,
    ];
  });
}

/** A rounded stick from the origin downwards. */
export const createStick = (radius: number, length: number, end = radius): Solid =>
  createVase([
    ...Array.from({ length: 9 }, (_, step): readonly [number, number] => {
      const angle = (step / 8 - 1) * (Math.PI / 2);
      return [Math.cos(angle) * end, -length + Math.sin(angle) * end];
    }),
    ...Array.from({ length: 9 }, (_, step): readonly [number, number] => {
      const angle = (step / 8) * (Math.PI / 2);
      return [Math.cos(angle) * radius, Math.sin(angle) * radius];
    }),
  ]);

/** A hose of rubber rings, as robots have them over their joints. */
export const createBellows = (radius: number, length: number, rings: number): Solid =>
  createVase(
    Array.from({ length: rings * 8 + 1 }, (_, step): readonly [number, number] => {
      const share = step / (rings * 8);
      return [
        radius * (0.9 + 0.1 * Math.cos(share * rings * 2 * Math.PI)),
        -length + share * length,
      ];
    }),
  );

/** A ring around the vertical axis. */
export const createRing = (radius: number, thickness: number): Solid =>
  createVase(
    Array.from({ length: 17 }, (_, step): readonly [number, number] => {
      const angle = (step / 16) * 2 * Math.PI;
      return [radius + Math.cos(angle) * thickness, Math.sin(angle) * thickness];
    }),
    40,
  );

/** Lays a body that was made upright on its side, so that its axis points to the right. */
export function layDown(solid: Solid): Solid {
  const result = new Float32Array(solid.length);
  for (let index = 0; index < solid.length; index += 3) {
    result[index] = solid[index + 1] ?? 0;
    result[index + 1] = -(solid[index] ?? 0);
    result[index + 2] = solid[index + 2] ?? 0;
  }
  return result;
}
