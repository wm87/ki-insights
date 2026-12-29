import { expect, it } from "vitest";
import { createScale, getYearTicks } from "./scales";

it("maps a range of values to a range of pixels", () => {
  const scale = createScale([0, 10], [100, 0]);
  expect([0, 5, 10].map(scale)).toEqual([100, 50, 0]);
});

it("marks round years, never more than fit", () => {
  expect(getYearTicks(1949, 2027.3, 9)).toEqual([1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]);
  expect(getYearTicks(2018.7, 2026.9, 5)).toEqual([2020, 2022, 2024, 2026]);
});
