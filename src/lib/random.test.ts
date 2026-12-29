import { describe, expect, it } from "vitest";
import { createRandom, drawNormal } from "./random";

describe("random numbers", () => {
  it("always come in the same row, because the city and the shipped machines depend on it", () => {
    const random = createRandom(29);
    const row = Array.from({ length: 5 }, random);
    expect(row).toEqual([
      0.21061202487908304, 0.1503024052362889, 0.3133416080381721, 0.24924481543712318,
      0.3871832760050893,
    ]);
  });

  it("differ from seed to seed and stay between 0 and 1", () => {
    const [first, second] = [createRandom(1), createRandom(2)];
    expect(first()).not.toBe(second());
    for (let count = 0; count < 10_000; count += 1) {
      const value = first();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("numbers of the bell curve", () => {
  it("take the distance first and then the angle from the row", () => {
    const [random, row] = [createRandom(29), createRandom(29)];
    const [distance, angle] = [row(), row()];
    expect(drawNormal(random)).toBe(
      Math.sqrt(-2 * Math.log(1 - distance)) * Math.cos(2 * Math.PI * angle),
    );
    expect(random()).toBe(row());
  });

  it("have a mean of 0 and a spread of 1", () => {
    const random = createRandom(7);
    const values = Array.from({ length: 100_000 }, () => drawNormal(random));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    expect(mean).toBeCloseTo(0, 1);
    expect(variance).toBeCloseTo(1, 1);
  });

  it("are finite even if the row contains 0", () => {
    expect(drawNormal(() => 0)).toBeCloseTo(0);
  });
});
