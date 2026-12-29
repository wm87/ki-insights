import { geoContains } from "d3-geo";
import { feature } from "topojson-client";
import { describe, expect, it } from "vitest";
import worldAtlas from "world-atlas/countries-110m.json";
import finerAtlas from "world-atlas/countries-50m.json";
import { COUNTRIES, findCountry } from "./countries";
import { parseCsv, toCsv } from "./csv";
import { HORIZONS } from "./horizons";
import { describeDistance, ONE_EURO } from "./landmarks";
import { MILESTONES } from "./milestones";
import { countModelsByCountry, getModel, MODELS } from "./models";
import { findRecords, getPathAt, getReachAt, getRecordAt, LATEST_RECORD, RECORDS } from "./records";
import { decadesToMetres, LIGHT_YEAR, PERCEPTRON_COMPUTE, toDecades, toMetres } from "./scale";
import { toIsoDate, toYear } from "./time";
import { findUsage, USAGE } from "./usage";
import { WORLD_SHAPES } from "./worldGeometry";

describe("the scale", () => {
  it("makes the Perceptron one millimetre long", () => {
    expect(toMetres(PERCEPTRON_COMPUTE)).toBeCloseTo(0.001, 12);
    expect(toMetres(getModel("Perceptron Mark I").compute ?? 0)).toBeCloseTo(0.001, 8);
  });

  it("grows in proportion to the computing steps", () => {
    expect(toMetres(2 * PERCEPTRON_COMPUTE)).toBeCloseTo(0.002, 12);
    expect(decadesToMetres(toDecades(9.4e26))).toBeCloseTo(toMetres(9.4e26), -8);
  });

  it("puts the latest record 143 light-years away", () => {
    expect(LATEST_RECORD.model.name).toBe("GPT-6 Astra");
    expect(decadesToMetres(LATEST_RECORD.decades) / LIGHT_YEAR).toBeCloseTo(143, 0);
  });

  it.each([
    ["Theseus", "kleiner als ein Sandkorn"],
    ["Perceptron Mark I", "so klein wie ein Sandkorn"],
    ["Print Recognition Logic", "kürzer als eine Hand"],
    ["Pandemonium (morse)", "ungefähr ein großer Schritt"],
    ["LISSOM", "weiter, als der Kölner Dom hoch ist"],
    ["Zip CNN", "ein Spaziergang"],
    ["Neural LM", "weiter als bis zum Mittelpunkt der Erde"],
    ["GPT-6 Astra", "weiter als bis zum Stern Achernar"],
  ])("compares %s only with what has its length", (name, text) => {
    expect(describeDistance(toMetres(getModel(name).compute ?? 0))).toBe(text);
  });

  it("compares every distance with something", () => {
    for (const { decades } of MODELS) {
      if (decades !== null) expect(describeDistance(decadesToMetres(decades))).not.toBe("");
    }
  });
});

describe("dates", () => {
  it("survive the way to a number and back", () => {
    for (const { date } of MODELS) expect(toIsoDate(toYear(date))).toBe(date);
    expect(toYear("2024-07-02")).toBeCloseTo(2024.5, 3);
  });
});

describe("the models", () => {
  it("are complete and in order", () => {
    expect(MODELS).toHaveLength(1119);
    expect(MODELS.filter(({ compute }) => compute !== null)).toHaveLength(550);
    expect(MODELS.map(({ date }) => date)).toEqual(MODELS.map(({ date }) => date).sort());
  });

  it("only link to safe addresses and known countries", () => {
    for (const { link, countries } of MODELS) {
      if (link !== null) expect(link).toMatch(/^https:\/\//);
      for (const code of countries) expect(findCountry(code), code).toBeDefined();
    }
  });

  it("complain about names that the data no longer contains", () => {
    expect(() => getModel("HAL 9000")).toThrow("HAL 9000");
  });
});

describe("the records", () => {
  it("rise every time", () => {
    for (const [index, record] of RECORDS.entries()) {
      const next = RECORDS[index + 1];
      if (!next) continue;
      expect(next.decades).toBeGreaterThan(record.decades);
      expect(next.year).toBeGreaterThan(record.year);
    }
  });

  it("start with the Perceptron and skip models without an estimate", () => {
    expect(RECORDS[0]?.model.name).toBe("Perceptron Mark I");
    expect(findRecords(MODELS.filter(({ compute }) => compute === null))).toEqual([]);
    expect(getRecordAt(1950)).toBeNull();
  });

  it("are met exactly by the camera and the circle", () => {
    for (const { year, decades } of RECORDS) {
      expect(getPathAt(year)).toBeCloseTo(decades, 9);
      expect(getReachAt(year)).toBeCloseTo(decades, 9);
    }
  });

  it("are never exceeded by the circle on the way", () => {
    for (let year = 1957; year < 2027; year += 0.05) {
      const record = getRecordAt(year);
      expect(getReachAt(year)).toBeLessThanOrEqual(getPathAt(year) + 1e-9);
      if (record) expect(getReachAt(year)).toBeGreaterThanOrEqual(record.decades - 1e-9);
    }
  });
});

describe("the usage", () => {
  // The Q2 report and its companion CSV differ by 0.1 percentage points here.
  it.each([
    ["DZ", 13.3],
    ["GM", 11.5],
    ["UA", 9.5],
    ["KH", 5.8],
  ] as const)("uses the published Q1 table for %s", (code, previous) => {
    expect(findUsage(code)?.previousShare).toBe(previous);
  });

  it("covers 147 countries with the values of the report", () => {
    expect(USAGE).toHaveLength(147);
    // Each of these is confirmed by the text of the report or by an independent source.
    expect(findUsage("AE")).toMatchObject({ share: 73.3, previousShare: 70.1, rank: 1 });
    expect(findUsage("KR")).toMatchObject({ share: 40.6, previousShare: 37.1, rank: 12 });
    expect(findUsage("US")).toMatchObject({ share: 33, previousShare: 31.3, rank: 21 });
    expect(findUsage("DE")).toMatchObject({ share: 32.3, previousShare: 31.1 });
    expect(findUsage("KE")).toMatchObject({ share: 8.9 });
  });

  it("ranks from high to low and knows every country", () => {
    expect(USAGE.map(({ share }) => share)).toEqual(
      USAGE.map(({ share }) => share).sort((a, b) => b - a),
    );
    for (const { code } of USAGE) expect(findCountry(code), code).toBeDefined();
    expect(new Set(USAGE.map(({ code }) => code)).size).toBe(USAGE.length);
  });
});

describe("the countries", () => {
  it("match the shapes of the map", () => {
    const ids = new Set(worldAtlas.objects.countries.geometries.map(({ id }) => String(id)));
    for (const { mapId, label } of COUNTRIES)
      if (mapId !== null) expect(ids, label).toContain(mapId);
  });

  const findShapes = (code: string) => WORLD_SHAPES.filter(({ country }) => country?.code === code);

  it("have exactly one shape each if the data contain a number for them", () => {
    const codes = new Set([
      ...USAGE.map(({ code }) => code),
      ...countModelsByCountry(MODELS).keys(),
    ]);
    for (const code of codes) expect(findShapes(code), code).toHaveLength(1);
    expect(new Set(WORLD_SHAPES.map(({ key }) => key)).size).toBe(WORLD_SHAPES.length);
  });

  it("keep French Guiana apart from France, which the map draws as one", () => {
    const [france] = findShapes("FR");
    const [guiana] = findShapes("GF");
    if (!france || !guiana) throw new Error("A shape is missing.");
    const paris: [number, number] = [2.35, 48.86];
    const corsica: [number, number] = [9.1, 42.2];
    const saul: [number, number] = [-53.2, 3.6];
    for (const place of [paris, corsica]) {
      expect(geoContains(france.geometry, place)).toBe(true);
      expect(geoContains(guiana.geometry, place)).toBe(false);
    }
    expect(geoContains(france.geometry, saul)).toBe(false);
    expect(geoContains(guiana.geometry, saul)).toBe(true);
    expect(guiana.name).toBe("Französisch-Guayana");
    expect(findUsage("GF")?.share).toBe(11.3);
  });

  it("stand as points inside their real borders where the map leaves them out", () => {
    const finer = feature(finerAtlas, finerAtlas.objects.countries).features;
    for (const [code, id] of [
      ["SG", "702"],
      ["HK", "344"],
    ] as const) {
      const geometry = findShapes(code)[0]?.geometry;
      const borders = finer.find((shape) => shape.id === id);
      if (geometry?.type !== "Point" || !borders) throw new Error(`${code} is missing.`);
      const [longitude = 0, latitude = 0] = geometry.coordinates;
      expect(geoContains(borders, [longitude, latitude]), code).toBe(true);
    }
  });
});

describe("the coin beside the first millimetre", () => {
  it("has the size that the European Central Bank gives", () => {
    expect(ONE_EURO.diameter * 1e3).toBeCloseTo(23.25, 9);
    expect(ONE_EURO.thickness * 1e3).toBeCloseTo(2.33, 9);
    expect(ONE_EURO.source.url).toMatch(/^https:\/\/www\.ecb\.europa\.eu\//);
  });
});

describe("the task lengths and events", () => {
  it("keep every estimate inside its interval", () => {
    for (const { half, most, name } of HORIZONS) {
      for (const { minutes, low, high } of [half, most]) {
        expect(minutes, name).toBeGreaterThan(low);
        expect(minutes, name).toBeLessThan(high);
      }
      expect(most.minutes, name).toBeLessThan(half.minutes);
    }
  });

  it("name a source for every event", () => {
    for (const { source, date } of MILESTONES) {
      expect(source.url).toMatch(/^https:\/\//);
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("CSV", () => {
  it("reads quotes, commas and line breaks", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\r\n\r\n')).toEqual([{ a: 'x, "y"\nz', b: "2" }]);
    expect(parseCsv("a,b\n1")).toEqual([{ a: "1", b: "" }]);
  });

  it("writes what it can read and disarms formulas", () => {
    const text = toCsv(
      ["name", "value"],
      [
        ['A, "B"', 1.5],
        ["=1+1", null],
      ],
    );
    expect(parseCsv(text)).toEqual([
      { name: 'A, "B"', value: "1.5" },
      { name: "'=1+1", value: "" },
    ]);
  });
});
