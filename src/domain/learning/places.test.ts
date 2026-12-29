import { describe, expect, it } from "vitest";
import text from "../../data/places.json?raw";
import { HALF_OF_PLACES, PLACES, toDirection } from "./places";

describe("the places", () => {
  it("come in a file that a slow line can carry", () => {
    expect(text.length).toBeLessThanOrEqual(45_000);
    // Only numbers and a source, nothing that somebody has written by hand in between.
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(file).sort()).toEqual(["coast", "land", "source"]);
  });

  it("are enough for a globe, and half of them for slow devices", () => {
    expect(PLACES.length).toBeGreaterThan(3_000);
    expect(HALF_OF_PLACES.length).toBeCloseTo(PLACES.length / 2, -2);
    for (const { longitude, latitude } of PLACES) {
      expect(Math.abs(longitude)).toBeLessThanOrEqual(180);
      // Without the Antarctic, which would only be a white rim.
      expect(latitude).toBeGreaterThan(-60);
      expect(latitude).toBeLessThan(85);
    }
  });

  it("begin with the example of the text, in both sets", () => {
    for (const places of [PLACES, HALF_OF_PLACES]) {
      expect(places[0]?.name).toBe("Berlin");
      expect(places[1]?.name).toBe("Rom");
    }
  });

  it("have the north above and the east on the right", () => {
    expect(toDirection(0, 90)[1]).toBeCloseTo(1);
    expect(toDirection(0, 0)[2]).toBeCloseTo(1);
    expect(toDirection(90, 0)[0]).toBeCloseTo(1);
  });
});
