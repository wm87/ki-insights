import { describe, expect, it } from "vitest";
import { CONFIDENCE_LABELS, getModel, MODELS } from "./models";
import { LATEST_RECORD } from "./records";
import { LIGHT_YEAR, toMetres } from "./scale";
import { ERROR_FACTORS, getRange, type Confidence } from "./uncertainty";

/** All texts of the app as they stand in the code, without the tests. */
const SOURCES = Object.entries(
  import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);

describe("the range of an estimate", () => {
  it("follows from the class that Epoch AI gives it", () => {
    const range = (confidence: Confidence) => getRange({ compute: 600, confidence });
    expect(range("confident")).toEqual({ factor: 3, low: 200, high: 1_800 });
    expect(range("likely")).toEqual({ factor: 10, low: 60, high: 6_000 });
    expect(range("speculative")).toEqual({ factor: 31, low: 600 / 31, high: 18_600 });
  });

  it("is unknown without an estimate or without a class", () => {
    expect(getRange({ compute: null, confidence: "likely" })).toBeNull();
    expect(getRange({ compute: 600, confidence: "unknown" })).toBeNull();
  });

  it("exists for every model with an estimate", () => {
    for (const model of MODELS) {
      const range = getRange(model);
      if (model.compute === null) {
        expect(range, model.name).toBeNull();
      } else {
        expect(range?.low, model.name).toBeLessThan(model.compute);
        expect(range?.high, model.name).toBeGreaterThan(model.compute);
      }
    }
  });

  it("puts the largest training between 14 and 1,430 light-years", () => {
    const range = getRange(LATEST_RECORD.model);
    expect(toMetres(range?.low ?? 0) / LIGHT_YEAR).toBeCloseTo(14.3, 1);
    expect(toMetres(range?.high ?? 0) / LIGHT_YEAR).toBeCloseTo(1_430, -1);
  });

  it("makes even the first millimetre uncertain", () => {
    const range = getRange(getModel("Perceptron Mark I"));
    expect(toMetres(range?.low ?? 0)).toBeCloseTo(0.000_1, 9);
    expect(toMetres(range?.high ?? 0)).toBeCloseTo(0.01, 9);
  });
});

describe("the texts about uncertainty", () => {
  it("name the factor of their class", () => {
    for (const confidence of ["confident", "likely", "speculative"] as const) {
      expect(CONFIDENCE_LABELS[confidence].match(/\d+/g)).toEqual([
        String(ERROR_FACTORS[confidence]),
      ]);
    }
    expect(CONFIDENCE_LABELS.unknown).not.toMatch(/\d/);
  });

  it("are never written by hand", () => {
    expect(SOURCES.length).toBeGreaterThan(80);
    const written = SOURCES.filter(([, code]) =>
      /Faktor\s+\d/.test(code.replaceAll('{" "}', " ").replaceAll("\\u00A0", " ")),
    );
    expect(written.map(([file]) => file)).toEqual([]);
  });
});
