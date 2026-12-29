import { describe, expect, it } from "vitest";
import type { Vector } from "../../lib/matrix";
import { RETINA_SIZE } from "./digits";
import {
  ANSWER_COUNT,
  CELL_COUNT,
  CELLS,
  CORE_RADIUS,
  createOpening,
  findCell,
  findPlace,
  getAnswerCell,
  getMeaning,
  getWindowCell,
  isOpened,
  NEAREST_ANSWER,
  traceBall,
  WINDOW_COUNT,
  WINDOW_NEIGHBOURS,
  WIRE_PRICES,
} from "./glassBall";

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const towards = ([x, y, z]: Vector, from: Vector): Vector => {
  const way = [x - from[0], y - from[1], z - from[2]] as const;
  const length = Math.hypot(...way);
  return [way[0] / length, way[1] / length, way[2] / length];
};

describe("the cells of the ball", () => {
  it("are 162, twelve of them with five sides", () => {
    expect(CELLS).toHaveLength(CELL_COUNT);
    expect(CELL_COUNT).toBe(162);
    expect(CELLS.filter(({ neighbours }) => neighbours.length === 5)).toHaveLength(12);
  });

  it("know each other", () => {
    CELLS.forEach(({ neighbours }, cell) => {
      for (const other of neighbours) expect(CELLS[other]?.neighbours).toContain(cell);
    });
    for (const [window, others] of WINDOW_NEIGHBOURS.entries()) {
      for (const other of others) expect(WINDOW_NEIGHBOURS[other]).toContain(window);
    }
  });

  it("have about the same size, and their panes never touch", () => {
    const radii = CELLS.map(({ radius }) => radius);
    expect(Math.max(...radii) / Math.min(...radii)).toBeLessThan(1.35);
    CELLS.forEach(({ direction, radius, neighbours }) => {
      for (const other of neighbours) {
        const { direction: next, radius: room } = CELLS[other] ?? { direction, radius: 0 };
        expect(Math.acos(dot(direction, next))).toBeGreaterThan(
          Math.asin(radius) + Math.asin(room),
        );
      }
    });
  });

  it("stand for ten answers and 150 windows, and the two poles for nothing", () => {
    expect(getMeaning(0)).toBeNull();
    expect(getMeaning(11)).toBeNull();
    expect(getMeaning(getAnswerCell(9))).toEqual({ kind: "answer", index: 9 });
    expect(getMeaning(getWindowCell(149))).toEqual({ kind: "window", index: 149 });
  });

  it("are found by their direction", () => {
    CELLS.forEach(({ direction: [x, y, z] }, cell) => {
      expect(findCell([x * 3, y * 3, z * 3])).toBe(cell);
    });
  });
});

describe("the price of a wire", () => {
  it("is nothing for the nearest answer and grows with the way", () => {
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      const prices = Array.from(
        { length: ANSWER_COUNT },
        (_, digit) => WIRE_PRICES[digit * WINDOW_COUNT + window] ?? NaN,
      );
      expect(prices[NEAREST_ANSWER[window] ?? -1]).toBe(0);
      expect(Math.min(...prices)).toBe(0);
      expect(Math.max(...prices)).toBeGreaterThan(3);
    }
  });
});

describe("a look into the ball", () => {
  const eye: Vector = [0, 1.6, 3.6];
  const opening = createOpening(0, [0.4, 2]);

  it("meets the surface of a closed ball, and nothing beside it", () => {
    const hit = traceBall(eye, towards([0, 0, 0], eye), 1, null);
    expect(hit?.kind).toBe("surface");
    expect(Math.hypot(...(hit?.place ?? [0, 0, 0]))).toBeCloseTo(1, 9);
    expect(traceBall(eye, towards([1.3, 0, 0], eye), 1, null)).toBeNull();
  });

  it("goes through the opening to the wall of the hollow", () => {
    const hit = traceBall(eye, towards([0, 0, 0], eye), 1, opening);
    expect(hit?.kind).toBe("hollow");
    expect(Math.hypot(...(hit?.place ?? [0, 0, 0]))).toBeCloseTo(CORE_RADIUS, 9);
  });

  it("meets the three faces of the cut, each from its open side", () => {
    const faces: readonly (readonly [Vector, Vector])[] = [
      [
        [0.1, 0, 0.7],
        [0, 1, 0],
      ],
      [
        [-0.15, 0.6, 0.375],
        [1, 0, 0.4],
      ],
      [
        [0.6, 0.4, 0.3],
        [-1, 0, 2],
      ],
    ];
    for (const [place, side] of faces) {
      const hit = traceBall(eye, towards(place, eye), 1, opening);
      expect(hit?.kind).toBe("face");
      hit?.place.forEach((value, axis) => {
        expect(value).toBeCloseTo(place[axis] ?? NaN, 6);
      });
      const length = Math.hypot(...side);
      expect(dot(hit?.normal ?? [0, 0, 0], side) / length).toBeCloseTo(1, 9);
    }
  });

  it("never meets anything that was taken out", () => {
    for (let index = 0; index < 900; index += 1) {
      const place: Vector = [
        ((index % 30) / 15 - 1) * 1.1,
        (Math.floor(index / 30) / 15 - 1) * 1.1,
        0,
      ];
      const hit = traceBall(eye, towards(place, eye), 1, opening);
      if (!hit) continue;
      const [x, y, z] = hit.place;
      const [a, b, c] = hit.normal;
      // A little behind the surface there is glass.
      expect(isOpened([x - a * 1e-6, y - b * 1e-6, z - c * 1e-6], opening)).toBe(false);
    }
  });
});

describe("the numbers of a window", () => {
  it("can all be reached by pointing", () => {
    const cell = getWindowCell(70);
    const pane = CELLS[cell];
    if (!pane) throw new Error("There is no such window");
    const { direction, right, up, radius } = pane;
    const found = new Set<number>();
    for (let index = 0; index < 100 * 100; index += 1) {
      const [x, y] = [
        ((index % 100) / 50 - 1) * radius,
        (Math.floor(index / 100) / 50 - 1) * radius,
      ];
      const place = findPlace(cell, [
        direction[0] + right[0] * x + up[0] * y,
        direction[1] + right[1] * x + up[1] * y,
        direction[2] + right[2] * x + up[2] * y,
      ]);
      if (place !== null) found.add(place);
    }
    expect(found.size).toBe(RETINA_SIZE);
  });
});
