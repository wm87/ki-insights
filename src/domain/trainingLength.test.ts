import { describe, expect, it } from "vitest";
import { formatDistance, formatLargeNumber } from "../lib/format";
import { getModel } from "./models";
import { PERCEPTRON_COMPUTE, toMetres } from "./scale";
import { describeComparison, describeLength } from "./trainingLength";

const NBSP = "\u00A0";

describe("the length of a training", () => {
  it("is told in steps and on the scale of the app", () => {
    // What the Earth needs: 1,000 rounds with 8,000 pairs.
    expect(describeLength(1.27e9)).toBe(
      `Das Training hatte 1,3${NBSP}Milliarden Rechenschritte. Auf unserem Maßstab sind das 1,8${NBSP}m.`,
    );
  });

  it("begins with the Perceptron at one millimetre", () => {
    expect(describeLength(PERCEPTRON_COMPUTE)).toContain(`sind das 1${NBSP}mm.`);
    expect(describeLength(PERCEPTRON_COMPUTE * 1e6)).toContain(`sind das 1${NBSP}km.`);
  });

  it("agrees with the scale that all other views use", () => {
    for (const operations of [3.4e6, 8.7e8, 5.2e10, 1.6e13]) {
      const metres = Number(toMetres(operations).toPrecision(2));
      expect(describeLength(operations)).toContain(`sind das ${formatDistance(metres)}.`);
    }
  });

  it("stands beside GPT-3, computed from the data and not typed in", () => {
    const steps = getModel("GPT-3 175B (davinci)").compute ?? 0;
    const text = describeComparison(1.27e9);
    expect(text).toContain(formatLargeNumber(Number(steps.toPrecision(2))));
    expect(text).toContain(formatLargeNumber(Number((steps / 1.27e9).toPrecision(2))));
    expect(text).toContain(formatDistance(Number(toMetres(steps).toPrecision(2))));
    expect(describeComparison(2.54e9)).not.toBe(text);
  });

  it("uses no dashes as punctuation", () => {
    expect(describeLength(1.27e9) + describeComparison(1.27e9)).not.toMatch(/[–—]| - /);
  });
});
