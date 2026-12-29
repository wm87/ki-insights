import { describe, expect, it } from "vitest";
import {
  applyMatrix,
  combine,
  lookAlong,
  move,
  perspective,
  type Matrix,
  type Vector,
} from "./matrix";

const QUARTER = Math.PI / 2;
/** Where a point appears: across and up from -1 to 1, and its depth from -1 to 1. */
function see(matrix: Matrix, point: Vector): Vector {
  const [x = 0, y = 0, z = 0, w = 1] = applyMatrix(matrix, point);
  return [x / w, y / w, z / w];
}
const expectClose = (actual: readonly number[], expected: readonly number[]) => {
  expected.forEach((value, index) => {
    expect(actual[index]).toBeCloseTo(value, 5);
  });
};

describe("a perspective", () => {
  it("puts the edges of the angle on the edges of the picture", () => {
    const lens = perspective(QUARTER, 2, 1, 10);
    expectClose(see(lens, [0, 5, -5]), [0, 1]);
    expectClose(see(lens, [10, 0, -5]), [1, 0]);
    expectClose(see(lens, [0, 0, -1]), [0, 0, -1]);
    expectClose(see(lens, [0, 0, -10]), [0, 0, 1]);
  });

  it("moves the middle with a shift and changes nothing else", () => {
    const plain = perspective(QUARTER, 1.6, 1, 10);
    const shifted = perspective(QUARTER, 1.6, 1, 10, 0.37, 0.19);
    for (const point of [
      [0, 0, -2],
      [1, -2, -3],
      [-3, 1, -9],
    ] as const) {
      const [x, y, depth] = see(plain, point);
      expectClose(see(shifted, point), [x + 0.37, y + 0.19, depth]);
    }
  });
});

describe("looking along a direction", () => {
  it("turns it to the front", () => {
    // From the south to the north, a little downwards.
    const view = lookAlong([1, 0, 0], [0, 0.8, -0.6], [0, -0.6, -0.8]);
    expectClose(applyMatrix(view, [0, -0.6, -0.8]), [0, 0, -1, 1]);
    expectClose(applyMatrix(view, [1, 0, 0]), [1, 0, 0, 1]);
    const both = combine(view, move(0, 0, -5));
    expectClose(applyMatrix(both, [0, 0, 5]), [0, 0, 0, 1]);
  });
});
