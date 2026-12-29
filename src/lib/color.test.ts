import { expect, it } from "vitest";
import { interpolateStops, toGradient } from "./color";

it("blends between the stops and stays inside them", () => {
  const stops = ["#000000", "#646464", "#ffffff"] as const;
  expect(interpolateStops(stops, 0.25)).toBe("rgb(50 50 50)");
  expect(interpolateStops(stops, -1)).toBe("rgb(0 0 0)");
  expect(interpolateStops(stops, 2)).toBe("rgb(255 255 255)");
  expect(toGradient(stops)).toBe("linear-gradient(90deg, #000000, #646464, #ffffff)");
});
