import { describe, expect, it } from "vitest";
import { createLookBackDisc, getRadius, LARGEST_DISC, LOOK_BACK_MARKS } from "./lookBackDisc";
import { TYPE_SIZE, UNIT_IN_CENTIMETRES } from "./ringLayout";

describe("how far a machine looks back", () => {
  it("is a small table for GPT-3 and a hall for a machine of 2026", () => {
    expect(getRadius(2_048)).toBeGreaterThan(60);
    expect(getRadius(2_048)).toBeLessThan(75);
    expect(getRadius(1_048_576)).toBeGreaterThan(1_400);
    expect(getRadius(1_048_576)).toBeLessThan(1_650);
  });

  it("grows with the root of the text, because a disc is an area", () => {
    expect(getRadius(4e6) / getRadius(1e6)).toBeCloseTo(2, 2);
    expect(getRadius(5)).toBeGreaterThan(getRadius(1));
  });

  it("is written with capital letters of one centimetre", () => {
    // 0.703 is the height of a capital letter of the font as a share of its size.
    expect(TYPE_SIZE * 0.703 * UNIT_IN_CENTIMETRES).toBeCloseTo(1, 6);
  });

  it("is drawn with the same numbers that the text says", () => {
    const byId = Object.fromEntries(LOOK_BACK_MARKS.map((mark) => [mark.id, mark]));
    expect(byId["gpt3"]?.label).toBe("2.048 Textstücke");
    expect(byId["kimi"]?.label).toBe("1.048.576 Textstücke");
    expect(byId["one"]?.label).toBe("1 Wort");
    for (const { pieces, radius } of LOOK_BACK_MARKS) {
      expect(radius * UNIT_IN_CENTIMETRES).toBeCloseTo(getRadius(pieces), 9);
    }
  });
});

describe("the disc", () => {
  it("grows by the same factor in the same time and closes faster than it opens", () => {
    const disc = createLookBackDisc();
    expect(disc.getReach()).toBe(0);
    disc.show(true);
    let steps = 1;
    let last = 0;
    while (disc.advance(1 / 60)) {
      expect(disc.getReach()).toBeGreaterThan(last);
      last = disc.getReach();
      steps += 1;
    }
    expect(disc.getReach()).toBeCloseTo(LARGEST_DISC, 6);
    disc.show(false);
    let back = 1;
    while (disc.advance(1 / 60)) back += 1;
    expect(disc.getReach()).toBe(0);
    expect(back).toBeLessThan(steps / 2);
  });
});
