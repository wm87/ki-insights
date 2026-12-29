import { describe, expect, it } from "vitest";
import { LIGHT_DAY, LIGHT_YEAR } from "../domain/scale";
import {
  formatDistance,
  formatDuration,
  formatLargeNumber,
  keepTogether,
  matchesSearch,
} from "./format";

const plain = (text: string) => text.replaceAll("\u00A0", " ");

describe("formatDistance", () => {
  it.each([
    [0.001, "1 mm"],
    [0.0235, "2,35 cm"],
    [1, "1 m"],
    [2_153, "2,15 km"],
    [9_122_000, "9.120 km"],
    [676e6, "676.000 km"],
    [2.73e12, "2,73 Mrd. km"],
    [LIGHT_DAY, "1 Lichttag"],
    [17.4 * LIGHT_DAY, "17,4 Lichttage"],
    [LIGHT_YEAR, "1 Lichtjahr"],
    [142.98 * LIGHT_YEAR, "143 Lichtjahre"],
  ])("writes %d metres as %s", (metres, expected) => {
    expect(plain(formatDistance(metres))).toBe(expected);
  });
});

describe("formatLargeNumber", () => {
  it.each([
    [694_895, "695.000"],
    [1e6, "1 Million"],
    [999_600_000, "1 Milliarde"],
    [1.9e21, "1,9 Trilliarden"],
    [9.4e26, "940 Quadrillionen"],
  ])("writes %d as %s", (value, expected) => {
    expect(plain(formatLargeNumber(value))).toBe(expected);
  });
});

describe("formatDuration", () => {
  it("chooses seconds, minutes or hours", () => {
    expect(plain(formatDuration(0.0538))).toBe("3,2 Sekunden");
    expect(plain(formatDuration(60.4))).toBe("60 Minuten");
    expect(plain(formatDuration(1045))).toBe("17 Stunden");
  });
});

it("never separates a percent sign from its number", () => {
  expect(keepTogether("hält 14,7 %, ohne Stimmrecht")).toBe("hält 14,7\u00A0%, ohne Stimmrecht");
});

it("finds text whatever its case", () => {
  expect(matchesSearch("GPT-6 Astra OpenAI", " astra ")).toBe(true);
  expect(matchesSearch("GPT-6 Astra OpenAI", "gemini")).toBe(false);
});
