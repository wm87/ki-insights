import { expect, it } from "vitest";
import { MODELS } from "../../domain/models";
import { EPOCHS } from "../../domain/epochs";
import { getYearFacts } from "./yearFacts";

it("compares a year with today", () => {
  const facts = getYearFacts(1990);
  expect(facts.record.model.name).toBe("Zip CNN");
  expect(facts.growth / 6.28e14).toBeCloseTo(1, 2);
  expect(getYearFacts(2026)).toMatchObject({ growth: 1, modelCount: MODELS.length });
});

it("refuses years before the scale begins", () => {
  expect(() => getYearFacts(1950)).toThrow("1950");
});

it("has epochs without gaps, and every event lies in its epoch", () => {
  for (const [index, { from, to, events }] of EPOCHS.entries()) {
    expect(from).toBe(EPOCHS[index - 1]?.to ?? 1950);
    for (const { year, source } of events) {
      expect(year).toBeGreaterThanOrEqual(from);
      expect(year).toBeLessThanOrEqual(to);
      expect(source.url).toMatch(/^https:\/\//);
    }
  }
});
