import { beforeEach, describe, expect, it, vi } from "vitest";
import { EARTH_RADIUS, MOON_DISTANCE, PLANETS, STARS, VOYAGER_DISTANCE } from "../domain/landmarks";
import { LATEST_RECORD } from "../domain/records";
import { ASTRONOMICAL_UNIT, LIGHT_YEAR, metresToDecades, toMetres } from "../domain/scale";
import { getRange } from "../domain/uncertainty";
import { formatDistance } from "../lib/format";
import type { Vector } from "../lib/matrix";
import { createGraphicsCard } from "../test/graphicsCard";
import { createSight, getStoryCentre } from "./camera";
import {
  CAMERA_HINTS,
  dot,
  MOON_PLACE,
  PLACED_PLANETS,
  PLACED_STARS,
  PLANE,
  subtract,
  suggestCamera,
  SUN_DIRECTION,
  SUN_PLACE,
  VOYAGER_PLACE,
} from "./directions";
import { createEarthLayer, getBounds, measureFromEarth } from "./earthLayer";
import {
  EARTH_MIDDLE,
  isBehindEarth,
  STREET_LEVEL,
  type WorldLabel,
  type WorldLayer,
  type WorldView,
} from "./layer";
import { createReachLayer, listDust } from "./reachLayer";
import { createSpaceLayer } from "./spaceLayer";
import * as atlas from "../domain/fineWorld";

const DESKTOP = { width: 1440, height: 900, ratio: 1 };
const PHONE = { width: 390, height: 844, ratio: 2 };
const LATEST_REACH = toMetres(LATEST_RECORD.model.compute ?? 0);
const nobody = new AbortController().signal;
/** The outer edge of the ring of Saturn in radii of the planet. */
const RING = 2.27;

const measure = (from: Vector, to: Vector) => Math.hypot(...subtract(from, to));

/** A picture from the path that the film is meant to take. */
function lookFrom(metres: number, screen = DESKTOP, more: Partial<WorldView> = {}): WorldView {
  const camera = {
    decades: metresToDecades(metres),
    ...suggestCamera(metres),
    fold: 1,
    target: [0, 0, 0],
  } as const;
  return {
    ...createSight(camera, screen, getStoryCentre(screen.width, screen.height)),
    gl: createGraphicsCard().gl,
    reach: 1,
    year: 2020,
    seconds: 0,
    isCalm: false,
    quality: 3,
    fold: 1,
    ...more,
  };
}

const findHint = (name: string) => {
  const hint = CAMERA_HINTS.find((entry) => entry.name === name);
  if (!hint) throw new Error(`Unknown hint: ${name}`);
  return hint;
};

const collectLabels = (layer: WorldLayer | null, view: WorldView): readonly WorldLabel[] => {
  const labels: WorldLabel[] = [];
  layer?.addLabels?.(view, (label) => labels.push(label));
  return labels;
};

describe("the distances in the space", () => {
  const expectDistance = (from: Vector, to: Vector, metres: number) => {
    expect(measure(from, to) / metres).toBeCloseTo(1, 9);
  };

  it("are those of the landmarks", () => {
    expectDistance(MOON_PLACE, EARTH_MIDDLE, MOON_DISTANCE);
    expectDistance(SUN_PLACE, EARTH_MIDDLE, ASTRONOMICAL_UNIT);
    expectDistance(VOYAGER_PLACE, [0, 0, 0], VOYAGER_DISTANCE);
    expect(PLACED_PLANETS.map(({ label }) => label)).toEqual(PLANETS.map(({ label }) => label));
    PLACED_PLANETS.forEach(({ place }, index) => {
      expectDistance(place, SUN_PLACE, PLANETS[index]?.metres ?? 0);
    });
    expect(PLACED_STARS.map(({ label }) => label)).toEqual(STARS.map(({ label }) => label));
    PLACED_STARS.forEach(({ place }, index) => {
      expectDistance(place, [0, 0, 0], STARS[index]?.metres ?? 0);
    });
  });

  it("put all planets and the Earth into one plane with the Sun", () => {
    for (const { place, metres } of PLACED_PLANETS) {
      expect(dot(subtract(place, SUN_PLACE), PLANE.normal) / metres).toBeCloseTo(0, 9);
    }
    expect(dot(SUN_DIRECTION, PLANE.normal)).toBeCloseTo(0, 9);
  });
});

describe("the night over Berlin", () => {
  it("is dark: the Sun stands far below the horizon", () => {
    // 18 degrees are enough for the last trace of dusk to be gone.
    expect(Math.asin(-SUN_DIRECTION[1])).toBeGreaterThan((18 * Math.PI) / 180);
  });

  it("ends for a camera that arrives at the picture of the whole Earth", () => {
    const { metres } = findHint("Die Erde");
    expect(isBehindEarth(lookFrom(metres * 0.7), SUN_PLACE)).toBe(true);
    expect(isBehindEarth(lookFrom(metres), SUN_PLACE)).toBe(false);
  });
});

describe("the path through the space", () => {
  it("meets every hint exactly and never jumps", () => {
    for (const { metres, azimuth, elevation } of CAMERA_HINTS) {
      expect(suggestCamera(metres).azimuth).toBeCloseTo(azimuth, 9);
      expect(suggestCamera(metres).elevation).toBeCloseTo(elevation, 9);
    }
    let before = suggestCamera(1);
    for (let decades = 0; decades < 23; decades += 0.01) {
      const now = suggestCamera(10 ** decades);
      expect(Math.abs(now.azimuth - before.azimuth)).toBeLessThan(0.02);
      expect(Math.abs(now.elevation - before.elevation)).toBeLessThan(0.02);
      before = now;
    }
  });

  const subjects = [
    ["Der Mond", "Mond"],
    ["Die Sonne", "Sonne"],
    ["Jupiter", "Jupiter"],
    ["Saturn", "Saturn"],
    ["Neptun", "Neptun"],
    ["Voyager 1", "Voyager 1"],
    ["Der erste Stern", "Proxima Centauri"],
  ] as const;

  it.each(subjects)("shows its subject beside or above the text: %s", async (name, text) => {
    const layer = await createSpaceLayer(createGraphicsCard().gl, nobody);
    const { metres } = findHint(name);
    for (const screen of [DESKTOP, PHONE]) {
      const view = lookFrom(metres, screen);
      const label = collectLabels(layer, view).find((entry) => entry.text === text);
      expect(label?.opacity).toBeGreaterThan(0.9);
      const seen = label && view.project(label.place);
      expect(seen?.x).toBeGreaterThan(screen === DESKTOP ? screen.width / 3 : 0);
      expect(seen?.x).toBeLessThan(screen.width);
      expect(seen?.y).toBeGreaterThan(0);
      expect(seen?.y).toBeLessThan(screen === DESKTOP ? screen.height * 0.85 : screen.height / 2);
    }
  });

  it("never leads through a planet or through the ring of Saturn", async () => {
    const layer = await createSpaceLayer(createGraphicsCard().gl, nobody);
    const names = ["Mond", ...PLANETS.map(({ label }) => label)];
    const nearest: Record<string, number> = {};
    for (let decades = 10; decades < 17; decades += 0.004) {
      const view = lookFrom(10 ** (decades - 3));
      for (const { text, gap } of collectLabels(layer, view)) {
        if (!names.includes(text)) continue;
        // The name stands ten pixels beside the edge, so it tells how large the ball is drawn.
        const size = (gap - 10) / view.focal;
        nearest[text] = Math.max(nearest[text] ?? 0, size * (text === "Saturn" ? RING : 1));
      }
    }
    // Shares of the distance to the camera. At 1 it would be inside.
    for (const name of names) expect(nearest[name]).toBeLessThan(0.75);
  });
});

describe("the Earth from close by", () => {
  it("keeps every digit of the height of a low camera", () => {
    for (const height of [2, 5_000, 4e7]) {
      const share = height / EARTH_RADIUS;
      const { height2, near } = measureFromEarth([0, STREET_LEVEL + height, 0]);
      expect(height2 / (share * (2 + share))).toBeCloseTo(1, 7);
      expect(near[1] / share).toBeCloseTo(1, 7);
    }
  });

  it("knows which part of the picture a ball can touch", () => {
    const view = lookFrom(4e8);
    const [left, low, right, high] = getBounds(view, EARTH_MIDDLE, EARTH_RADIUS) ?? [0, 0, 0, 0];
    const { right: aside, up } = view;
    for (let angle = 0; angle < 6.2; angle += 0.4) {
      const [a, b] = [Math.cos(angle) * EARTH_RADIUS, Math.sin(angle) * EARTH_RADIUS];
      const place = EARTH_MIDDLE.map(
        (value, axis) => value + (aside[axis] ?? 0) * a + (up[axis] ?? 0) * b,
      ) as unknown as Vector;
      const seen = view.project(place);
      const [x, y] = [((seen?.x ?? 0) / 1440) * 2 - 1, 1 - ((seen?.y ?? 0) / 900) * 2];
      expect(x).toBeGreaterThan(left - 1e-4);
      expect(x).toBeLessThan(right + 1e-4);
      expect(y).toBeGreaterThan(low - 1e-4);
      expect(y).toBeLessThan(high + 1e-4);
    }
    expect(getBounds(lookFrom(1e4), EARTH_MIDDLE, EARTH_RADIUS)).toEqual([-1, -1, 1, 1]);
    const behind = view.eye.map((value) => value * 2) as unknown as Vector;
    expect(getBounds(view, behind, EARTH_RADIUS)).toBeNull();
  });
});

describe("the uncertainty of the latest record", () => {
  it("is named beside the picture with both ends of its range", async () => {
    const layer = await createReachLayer(createGraphicsCard().gl, nobody);
    const { metres } = findHint("Der ganze Weg");
    const range = getRange(LATEST_RECORD.model);
    const [label] = collectLabels(layer, lookFrom(metres, DESKTOP, { reach: LATEST_REACH }));
    expect(label?.text).toBe(`Geschätzt: ${formatDistance(LATEST_REACH)}`);
    for (const steps of [range?.low, range?.high]) {
      const years = Math.round(toMetres(steps ?? 0) / LIGHT_YEAR);
      expect(label?.detail).toContain(years.toLocaleString("de-DE"));
    }
    // It lies on the shell itself.
    expect(measure(label?.place ?? [0, 0, 0], [0, 0, 0]) / LATEST_REACH).toBeCloseTo(1, 6);
  });

  it("is not claimed for earlier records", async () => {
    const layer = await createReachLayer(createGraphicsCard().gl, nobody);
    expect(collectLabels(layer, lookFrom(1e13, DESKTOP, { reach: 2.7e12 }))).toEqual([]);
  });
});

describe("the dust that the light runs through", () => {
  /** How many grains lie within the reach. They are spread evenly over each ball. */
  const countLit = (reach: number) =>
    listDust(reach, 0).reduce((sum, { radius, count }) => sum + count * (reach / radius) ** 3, 0);

  it("is equally dense in every picture, from the Moon to the stars", () => {
    const counts = Array.from({ length: 200 }, (_, step) => countLit(1e8 * 1.12 ** step));
    expect(Math.max(...counts) / Math.min(...counts)).toBeLessThan(1.4);
  });

  it("surrounds the whole reach and comes and goes without a jump", () => {
    let before = new Map<number, number>();
    for (let reach = 1e12; reach < 9e12; reach *= 1.004) {
      const balls = listDust(reach, 0);
      for (const { radius } of balls) expect(radius).toBeGreaterThan(reach);
      const now = new Map(balls.map(({ octave, count }) => [octave, count]));
      if (before.size > 0) {
        for (const octave of new Set([...before.keys(), ...now.keys()])) {
          const change = (now.get(octave) ?? 0) - (before.get(octave) ?? 0);
          expect(Math.abs(change)).toBeLessThan(1_500);
        }
      }
      before = now;
    }
  });

  it("reaches as far as the estimate of the latest record may be wrong", () => {
    const getFarthest = (doubt: number) =>
      Math.max(...listDust(LATEST_REACH, doubt).map(({ radius }) => radius)) / LATEST_REACH;
    expect(getFarthest(0)).toBeLessThan(5);
    expect(getFarthest(1)).toBeGreaterThan(8);
  });

  it("is thinner on slow devices", async () => {
    const count = async (quality: 0 | 3) => {
      const card = createGraphicsCard();
      const layer = await createReachLayer(card.gl, nobody);
      layer?.draw(lookFrom(1e13, DESKTOP, { gl: card.gl, reach: 2.7e12, quality }));
      const calls = card.list("drawArraysInstanced");
      return calls.reduce((sum, [, , , corners]) => sum + Number(corners), 0);
    };
    const [few, many] = [await count(0), await count(3)];
    expect(few).toBeGreaterThan(0);
    expect(few).toBeLessThan(many * 0.5);
  });
});

describe("the Moon", () => {
  it("is gone before it is only a dark dot on the light of Milli", async () => {
    const card = createGraphicsCard();
    const layer = await createSpaceLayer(card.gl, nobody);
    const isDrawn = (metres: number) => {
      const before = card.calls.length;
      const view = lookFrom(metres, DESKTOP, { gl: card.gl });
      layer?.draw(view);
      layer?.drawFront?.(view);
      return card.calls
        .slice(before)
        .some(([name, place, red]) => name === "uniform3f" && place === "tint" && red === 0.62);
    };
    expect(isDrawn(findHint("Der Mond").metres)).toBe(true);
    expect(isDrawn(findHint("Die Sonne").metres)).toBe(false);
    expect(isDrawn(findHint("Neptun").metres)).toBe(false);
  });
});

describe("the layers beyond the city", () => {
  beforeEach(() => {
    const painter = {
      setTransform: () => undefined,
      clearRect: () => undefined,
      fill: () => undefined,
      fillStyle: "",
    };
    vi.stubGlobal("document", {
      createElement: () => ({ width: 0, height: 0, getContext: () => painter }),
    });
    vi.stubGlobal(
      "Path2D",
      class {
        lineTo() {
          return undefined;
        }
        closePath() {
          return undefined;
        }
      },
    );
  });

  it("draws the probe in one pass and hides it when distances fold", async () => {
    const card = createGraphicsCard();
    const layer = await createSpaceLayer(card.gl, nobody);
    if (!layer) throw new Error("Missing solar system");
    const view = lookFrom(VOYAGER_DISTANCE, DESKTOP, { gl: card.gl, reach: VOYAGER_DISTANCE });
    expect(layer.isNeeded(view)).toBe(true);
    expect(layer.isNeeded(lookFrom(0.5))).toBe(false);
    const folded = { ...view, fold: 0.5 };
    layer.draw(folded);
    layer.drawFront?.(folded);
    expect(collectLabels(layer, folded)).toEqual([]);
    const probe = () => card.list("uniformMatrix3fv").filter((call) => call[1] === "pose");
    expect(probe()).toHaveLength(0);
    layer.draw(view);
    layer.drawFront?.(view);
    expect(probe()).toHaveLength(1);
    layer.dispose();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("falls back to the coarse map when offline", async () => {
    vi.spyOn(atlas, "loadFineWorld").mockRejectedValueOnce(new Error("offline"));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const card = createGraphicsCard();
    const layer = await createEarthLayer(card.gl, nobody);
    expect(layer).not.toBeNull();
    expect(warning).toHaveBeenCalledOnce();
    layer?.dispose();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("releases the world texture if the regional texture fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let allocated = 0;
    const card = createGraphicsCard({
      texStorage2D: () => {
        if (++allocated === 2) throw new Error("Regional texture unavailable");
      },
    });
    expect(await createEarthLayer(card.gl, nobody)).toBeNull();
    expect(error).toHaveBeenCalledOnce();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("releases cloud textures when leaving the scene mid-paint", async () => {
    const stop = new AbortController();
    const card = createGraphicsCard({
      scissor: () => {
        stop.abort();
      },
    });
    expect(await createEarthLayer(card.gl, stop.signal)).toBeNull();
    expect(card.getLeftovers()).toEqual([]);
  });

  const creators = [
    ["Earth", createEarthLayer, 3.3e7, 9e6],
    ["reach", createReachLayer, 1e13, 2.7e12],
  ] as const;

  it.each(creators)("need a single pass and few steps: %s", async (_, create, metres, reach) => {
    const card = createGraphicsCard();
    const layer = await create(card.gl, nobody);
    const view = lookFrom(metres, DESKTOP, { gl: card.gl, reach });
    expect(layer?.isNeeded(view)).toBe(true);
    // The clouds of the Earth are painted once, when the layer comes into being.
    const before = card.list("drawArrays").length;
    layer?.draw(view);
    expect(card.list("drawArrays")).toHaveLength(before + 1);
    const programs = card.list("shaderSource").map(([, , source]) => String(source));
    const steps = programs.flatMap((source) =>
      [...source.matchAll(/for \(int \w+ = 0; \w+ < (\d+);/g)].map(([, count]) => Number(count)),
    );
    expect(Math.max(0, ...steps)).toBeLessThanOrEqual(8);
  });

  const all = [
    ["Earth", createEarthLayer],
    ["reach", createReachLayer],
    ["space", createSpaceLayer],
  ] as const;

  it.each(all)("leave nothing behind on the graphics card: %s", async (_, create) => {
    const card = createGraphicsCard();
    const layer = await create(card.gl, nobody);
    expect(card.getLeftovers()).not.toHaveLength(0);
    layer?.dispose();
    expect(card.getLeftovers()).toHaveLength(0);
  });

  it.each(all)("give up tidily if the graphics card refuses: %s", async (_, create) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const card = createGraphicsCard({
      getProgramParameter: (_program: unknown, name: string) => name !== "LINK_STATUS",
    });
    expect(await create(card.gl, nobody)).toBeNull();
    expect(card.getLeftovers()).toHaveLength(0);
  });

  it.each(all)("give up tidily if nobody waits any more: %s", async (_, create) => {
    const card = createGraphicsCard();
    expect(await create(card.gl, AbortSignal.abort())).toBeNull();
    expect(card.getLeftovers()).toHaveLength(0);
  });

  it("rest while they would not be seen", async () => {
    const { gl } = createGraphicsCard();
    const [earth, reach] = await Promise.all([
      createEarthLayer(gl, nobody),
      createReachLayer(gl, nobody),
    ]);
    expect(earth?.isNeeded(lookFrom(100))).toBe(false);
    expect(earth?.isNeeded(lookFrom(1e13))).toBe(false);
    expect(earth?.isNeeded(lookFrom(1e7, DESKTOP, { fold: 0.5 }))).toBe(false);
    // On the ground the map itself shows how far the light has come.
    expect(reach?.isNeeded(lookFrom(1e6, DESKTOP, { reach: 1e5 }))).toBe(false);
    expect(reach?.isNeeded(lookFrom(1e13, DESKTOP, { reach: 1e12, fold: 0.5 }))).toBe(false);
  });
});
