import { afterEach, expect, it, vi } from "vitest";
import { getCompany } from "./companies";
import report from "../data/language/report.json";
import type { CompanyId } from "./companyIds";
import { RETINA_SIZE } from "./learning/digits";
import { findStrongestWire, findWindowsOf, NUMBER_COUNT, readDigit } from "./learning/windowNet";
import { decadesToCompute, toDecades, PERCEPTRON_COMPUTE } from "./scale";

afterEach(() => {
  vi.doUnmock("./models");
  vi.doUnmock("./records");
  vi.doUnmock("./uncertainty");
  vi.doUnmock("./countries");
  vi.doUnmock("./network");
  vi.doUnmock("../data/language/report.json");
  vi.resetModules();
});

it("preserves the reference size and the compute scale in both directions", () => {
  expect(decadesToCompute(0)).toBe(PERCEPTRON_COMPUTE);
  for (const compute of [1, 1e15, 3.8e27])
    expect(decadesToCompute(toDecades(compute)) / compute).toBeCloseTo(1, 12);
});

it("treats missing pixel and weight data as zero without creating active wires", () => {
  const truncated = Float32Array.of(1);
  const weights = new Float32Array(NUMBER_COUNT);
  const picture = new Float32Array(RETINA_SIZE);
  weights[0] = picture[0] = 1;
  expect(readDigit(truncated, truncated)).toEqual(readDigit(weights, picture));
  expect(findStrongestWire(truncated, 0)).toBeNull();
  expect(findWindowsOf(truncated, 0).size).toBe(0);
});

it("rejects unknown company ids from external links", () => {
  expect(() => getCompany("unknown" as CompanyId)).toThrow("Unknown company: unknown");
});

it("rejects a dataset without a single training record", async () => {
  vi.doMock("./models", () => ({ MODELS: [] }));
  await expect(import("./records")).rejects.toThrow("The data contains no record");
});

it("does not use a model with missing power for the comparison with the brain", async () => {
  vi.doMock("./records", () => ({ LATEST_RECORD: { model: { name: "No power", power: null } } }));
  await expect(import("./energy")).rejects.toThrow("No power has no estimate of its power");
});

it("refuses to narrate a missing computation as zero distance", async () => {
  vi.doMock(import("./models"), async (load) => {
    const source = await load();
    return { ...source, getModel: (name: string) => ({ ...source.getModel(name), compute: null }) };
  });
  await expect(import("../features/story/chapters")).rejects.toThrow(
    /has no estimate of its computing steps/,
  );
});

it("requires a confidence interval in the worked example", async () => {
  vi.doMock(import("./uncertainty"), async (load) => ({ ...(await load()), getRange: () => null }));
  await expect(import("../features/sources/SourcesView")).rejects.toThrow(
    /has no estimate with a known accuracy/,
  );
});

it("flags a missing country when splitting the fine geography", async () => {
  vi.doMock(import("./countries"), async (load) => ({
    ...(await load()),
    findCountry: () => undefined,
  }));
  await expect(import("./worldGeometry")).rejects.toThrow("Unknown country: GF");
});

it("rejects an incomplete list of cable landings", async () => {
  vi.doMock("./network", () => ({ CABLES: [], LANDINGS: [] }));
  await expect(import("./hubs")).rejects.toThrow(/There is no way from/);
});

it("leaves uncertain containers out of the word choices after an updated training", async () => {
  vi.doMock("../data/language/report.json", () => {
    return { default: { ...report, exchanges: { Fass: 1, Kiste: 0 } } };
  });
  const { CLAIMS } = await import("./language/claims");
  expect(CLAIMS.notOffered).toEqual(["Kiste"]);
});
