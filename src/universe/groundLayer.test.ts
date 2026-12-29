import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { metresToDecades } from "../domain/scale";
import { createGraphicsCard, type GraphicsCard } from "../test/graphicsCard";
import { createSight } from "./camera";
import { createGroundLayer } from "./groundLayer";
import type { WorldLabel, WorldLayer, WorldView } from "./layer";

const SCREEN = { width: 1440, height: 900, ratio: 1 };

function look(
  { gl }: GraphicsCard,
  metres: number,
  { elevation = 0.4, ...more }: Partial<WorldView> & { readonly elevation?: number } = {},
): WorldView {
  const decades = metresToDecades(metres);
  return {
    ...createSight({ decades, azimuth: 0, elevation, fold: 1, target: [0, 0, 0] }, SCREEN),
    gl,
    reach: 2_150,
    year: 1990,
    seconds: 1,
    isCalm: false,
    quality: 3,
    fold: 1,
    ...more,
  };
}

const card = createGraphicsCard();
let layer: WorldLayer;
beforeAll(async () => {
  const created = await createGroundLayer(card.gl, new AbortController().signal);
  if (!created) throw new Error("The layer should have been created.");
  layer = created;
}, 120_000);

afterEach(() => {
  vi.restoreAllMocks();
});

/** What is drawn for a view: the kind and the number of corners of every call. */
function draw(view: WorldView): readonly { readonly mode: unknown; readonly corners: number }[] {
  const before = card.calls.length;
  layer.draw(view);
  return card.calls.slice(before).flatMap(([name, mode, , count, times]) => {
    if (name === "drawArrays") return [{ mode, corners: Number(count) }];
    if (name === "drawArraysInstanced") return [{ mode, corners: Number(count) * Number(times) }];
    return [];
  });
}

describe("the ground below the table", () => {
  it("is there from the table up to the height where the real map takes over", () => {
    for (const metres of [1, 3, 400, 27_000, 55_000]) {
      expect(layer.isNeeded(look(card, metres))).toBe(true);
    }
    expect(layer.isNeeded(look(card, 61_000))).toBe(false);
    expect(layer.isNeeded(look(card, 400, { fold: 0.5 }))).toBe(false);
  });

  it("is left out while the plate of the table fills the picture", () => {
    expect(layer.isNeeded(look(card, 0.01, { elevation: 0.6 }))).toBe(false);
    // Flat over the table the roofs are seen behind it.
    expect(layer.isNeeded(look(card, 0.1, { elevation: 0.05 }))).toBe(true);
  });

  it("needs no more than ten draw calls and 130,000 triangles at any distance", () => {
    for (const metres of [1, 3, 40, 400, 2_000, 4_000, 7_000, 9_000, 12_000, 27_000, 50_000]) {
      const calls = draw(look(card, metres, { elevation: 0.15 }));
      expect(calls.length).toBeLessThanOrEqual(10);
      const corners = calls
        .filter(({ mode }) => mode === "TRIANGLES")
        .reduce((sum, call) => sum + call.corners, 0);
      expect(corners / 3).toBeLessThan(130_000);
    }
  });

  it("draws fewer lights and no clouds on the slowest devices, but the same houses", () => {
    const count = (quality: 0 | 3) => {
      const calls = draw(look(card, 27_000, { quality }));
      const points = calls.filter(({ mode }) => mode === "POINTS");
      return { calls: calls.length, points: points[0]?.corners ?? 0 };
    };
    expect(count(0).points).toBeLessThan(count(3).points * 0.6);
    expect(count(0).calls).toBe(count(3).calls - 1);
    const houses = (quality: 0 | 3) =>
      draw(look(card, 400, { quality })).filter(({ mode }) => mode === "TRIANGLES");
    expect(houses(0)).toEqual(houses(3));
  });

  it("paints the person after the table if the camera looks over the shoulder", () => {
    const isFront = (azimuth: number) => {
      const sight = createSight(
        { decades: metresToDecades(5), azimuth, elevation: 0.3, fold: 1, target: [0, 0, 0] },
        SCREEN,
      );
      const before = card.calls.length;
      layer.drawFront?.({ ...look(card, 5), ...sight });
      return card.calls.slice(before).some(([name]) => name === "drawArraysInstanced");
    };
    expect(isFront(0)).toBe(false);
    expect(isFront(2)).toBe(true);
  });

  it("takes the picture of the shadows only once", () => {
    layer.prepare?.(look(card, 3));
    const { length } = card.calls;
    layer.prepare?.(look(card, 30));
    expect(card.calls.length).toBe(length);
  });

  it("says how tall the person beside the table is, as long as one can see it", () => {
    const read = (metres: number) => {
      const labels: WorldLabel[] = [];
      layer.addLabels?.(look(card, metres), (label) => labels.push(label));
      return labels.map(({ text, detail }) => `${text}, ${detail ?? ""}`);
    };
    expect(read(5)).toEqual(["Ein Mensch, 1,7\u00a0m"]);
    expect(read(0.5)).toEqual([]);
    expect(read(400)).toEqual([]);
  });
});

describe("a layer that is no longer needed", () => {
  it("leaves nothing behind", () => {
    layer.dispose();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("is given up while it is still being planned", async () => {
    const other = createGraphicsCard();
    const stop = new AbortController();
    const waiting = createGroundLayer(other.gl, stop.signal);
    stop.abort();
    expect(await waiting).toBeNull();
    expect(other.getLeftovers()).toEqual([]);
  });

  it("does not come into being if the graphics card refuses a program", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const other = createGraphicsCard({
      getProgramParameter: (_: unknown, name: unknown) => name !== "LINK_STATUS",
    });
    expect(await createGroundLayer(other.gl, new AbortController().signal)).toBeNull();
    expect(other.getLeftovers()).toEqual([]);
  }, 120_000);
});
