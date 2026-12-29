import { describe, expect, it } from "vitest";
import {
  getRingPlace,
  getRingRadius,
  INNER_RADIUS,
  isMark,
  layoutLetters,
  layoutRings,
  LINE_DISTANCE,
  measureText,
  TYPE_SIZE,
} from "./ringLayout";

const TEXT = "Am Morgen scheint die Sonne . Ida legt die Münze in das blaue Fass . Sie liegt";
const WORDS = TEXT.split(" ");

/** Along the ice, from the middle of one letter to that of the next. */
const getDistance = (one: number, other: number) => {
  const [a, b] = [getRingPlace(one), getRingPlace(other)];
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
};

describe("the text on the ice", () => {
  const { words, end, radius } = layoutRings(WORDS);

  it("begins outside and ends close to the trunk", () => {
    const radii = words.map(({ angle }) => getRingRadius(angle));
    radii.slice(1).forEach((value, index) => {
      expect(value).toBeLessThan(radii[index] ?? 0);
    });
    expect(radii.at(-1)).toBeGreaterThan(INNER_RADIUS);
    expect(radius).toBeGreaterThan(radii[0] ?? 0);
    expect(end).toBeGreaterThan(words[0]?.angle ?? Infinity);
  });

  it("keeps its last word where it is when the text gets longer or shorter", () => {
    const last = layoutRings(WORDS.slice(5)).words.at(-1);
    expect(last?.angle).toBeCloseTo(words.at(-1)?.angle ?? NaN, 9);
  });

  it("never lets two words touch, neither beside nor above each other", () => {
    const letters = words.flatMap(({ word, angle }, index) =>
      layoutLetters(word, angle).map((letter) => ({ ...letter, index })),
    );
    letters.forEach((one, place) => {
      for (const other of letters.slice(place + 1)) {
        if (one.index === other.index || isMark(one.letter) || isMark(other.letter)) continue;
        const least = ((measureText(one.letter) + measureText(other.letter)) / 2) * TYPE_SIZE;
        expect(getDistance(one.angle, other.angle)).toBeGreaterThan(Math.min(least, TYPE_SIZE));
      }
    });
  });

  it("puts a full stop close to its word, as in every book", () => {
    const gaps = [4, 5].map((index) =>
      getDistance(words[index]?.angle ?? NaN, words[index + 1]?.angle ?? NaN),
    );
    const widths = [4, 5].map(
      (index) =>
        ((measureText(WORDS[index] ?? "") + measureText(WORDS[index + 1] ?? "")) / 2) * TYPE_SIZE,
    );
    expect((gaps[0] ?? 0) - (widths[0] ?? 0)).toBeLessThan(0.1 * TYPE_SIZE);
    expect((gaps[1] ?? 0) - (widths[1] ?? 0)).toBeGreaterThan(0.12 * TYPE_SIZE);
  });

  it("moves inwards by one line for every turn", () => {
    expect(getRingRadius(20 + 2 * Math.PI) - getRingRadius(20)).toBeCloseTo(LINE_DISTANCE, 9);
  });
});

describe("the width of a text", () => {
  it("is that of all letters together", () => {
    expect(measureText("Fass")).toBeCloseTo(
      ["F", "a", "s", "s"].reduce((sum, letter) => sum + measureText(letter), 0),
      9,
    );
    expect(measureText("im")).toBeLessThan(measureText("Münze") / 2);
  });

  it("knows signs from words", () => {
    expect([".", ",", "¶", "▢", ""].map(isMark)).toEqual([true, true, true, true, true]);
    expect(["im", "Öl", "a"].map(isMark)).toEqual([false, false, false]);
  });
});
