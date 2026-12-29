import { describe, expect, it, vi } from "vitest";
import { EARTH_RADIUS, MOON_DISTANCE } from "../domain/landmarks";
import { LIGHT_YEAR, metresToDecades } from "../domain/scale";
import type { Film } from "../lib/film";
import type { Vector } from "../lib/matrix";
import { createGraphicsCard } from "../test/graphicsCard";
import { createSight } from "./camera";
import {
  drawWorld,
  EARTH_MIDDLE,
  isBehindEarth,
  isInFront,
  STREET_LEVEL,
  type WorldLayer,
  type WorldView,
} from "./layer";

const SCREEN = { width: 800, height: 600, ratio: 1 };
const lookFrom = (metres: number, azimuth: number, elevation: number) =>
  createSight(
    { decades: metresToDecades(metres), azimuth, elevation, fold: 1, target: [0, 0, 0] },
    SCREEN,
  );
/** Along a direction as the camera has it: azimuth from the south to the east, then elevation. */
const place = (metres: number, azimuth: number, elevation: number): Vector => [
  metres * Math.cos(elevation) * Math.sin(azimuth),
  metres * Math.sin(elevation),
  metres * Math.cos(elevation) * Math.cos(azimuth),
];

describe("what stands in front of what", () => {
  const moon = place(MOON_DISTANCE, 1, 0.4);
  const radius = 1.7e6;

  it("is the Moon only for a camera that has passed it", () => {
    expect(isInFront(lookFrom(MOON_DISTANCE * 3, 1, 0.4), moon, radius)).toBe(true);
    expect(isInFront(lookFrom(MOON_DISTANCE * 0.9, 1, 0.4), moon, radius)).toBe(false);
    expect(isInFront(lookFrom(MOON_DISTANCE * 3, 1 + Math.PI, 0.4), moon, radius)).toBe(false);
  });

  it("is never something that O itself lies in", () => {
    expect(isInFront(lookFrom(1e8, 0, 1), [0, -6e6, 0], 6.4e6)).toBe(false);
  });
});

describe("the Earth", () => {
  it("hides what is on its other side", () => {
    const sight = lookFrom(5e7, 0.3, 1.2);
    expect(isBehindEarth(sight, place(LIGHT_YEAR, 0.3 + Math.PI, -1.2))).toBe(true);
    expect(isBehindEarth(sight, place(LIGHT_YEAR, 0.3, -0.2))).toBe(false);
    // In front of it, seen from above.
    expect(isBehindEarth(sight, [0, 1, 0])).toBe(false);
  });

  it("ends at the horizon, also for an eye close to the ground", () => {
    const sight = lookFrom(3, 0, 0.3);
    const height = sight.eye[1] - STREET_LEVEL;
    const horizon = Math.sqrt(2 * EARTH_RADIUS * height);
    expect(horizon).toBeGreaterThan(15_000);
    const sinkAt = (metres: number) => STREET_LEVEL - metres ** 2 / (2 * EARTH_RADIUS);
    const near = horizon * 0.8;
    const far = horizon * 1.5;
    expect(isBehindEarth(sight, [0, sinkAt(near) + 1, -near])).toBe(false);
    expect(isBehindEarth(sight, [0, sinkAt(far) + 1, -far])).toBe(true);
    expect(EARTH_MIDDLE[1] + EARTH_RADIUS).toBeCloseTo(STREET_LEVEL);
  });
});

describe("a picture of the space", () => {
  const setUp = () => {
    const card = createGraphicsCard();
    const notes: string[] = [];
    const film: Film = {
      resize: () => ({ ...SCREEN, quality: 3 }),
      getFormat: () => ({ ...SCREEN, quality: 3 }),
      begin: () => notes.push("begin"),
      end: (finish) => notes.push(`end ${finish?.exposure ?? 1}`),
      simplify: () => false,
      dispose: () => undefined,
    };
    const view: WorldView = {
      ...lookFrom(1, 0, 0.3),
      gl: card.gl,
      reach: 1,
      year: 1958,
      seconds: 0,
      isCalm: false,
      quality: 3,
      fold: 1,
    };
    const createLayer = (name: string, parts: Partial<WorldLayer> = {}): WorldLayer => ({
      isNeeded: () => true,
      prepare: () => notes.push(`prepare ${name}`),
      draw: () => {
        notes.push(name);
        // Leaves a mess behind on purpose.
        card.gl.enable(card.gl.BLEND);
        card.gl.disable(card.gl.DEPTH_TEST);
      },
      drawFront: () => notes.push(`front of ${name}`),
      dispose: () => undefined,
      ...parts,
    });
    return { ...card, notes, film, view, createLayer };
  };

  it("goes from outside to inside and back, after everybody has prepared", () => {
    const { film, view, notes, createLayer } = setUp();
    drawWorld(film, [createLayer("stars"), createLayer("Earth"), createLayer("Milli")], view, {
      exposure: 2,
    });
    expect(notes).toEqual([
      "prepare stars",
      "prepare Earth",
      "prepare Milli",
      "begin",
      "stars",
      "Earth",
      "Milli",
      "front of Milli",
      "front of Earth",
      "front of stars",
      "end 2",
    ]);
  });

  it("does not let the shadows of one layer switch off the colours of the next", () => {
    const { film, view, calls, createLayer } = setUp();
    let seen = 0;
    const starts: string[][] = [];
    const prepare: WorldLayer["prepare"] = ({ gl }) => {
      starts.push(calls.slice(seen).map((call) => call.join(" ")));
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.SCISSOR_TEST);
      seen = calls.length;
    };
    drawWorld(film, [createLayer("a", { prepare }), createLayer("b", { prepare })], view);
    expect(starts).toHaveLength(2);
    for (const start of starts) {
      expect(start).toContain("colorMask true true true true");
      expect(start).toContain("disable POLYGON_OFFSET_FILL");
      expect(start).toContain("disable SCISSOR_TEST");
    }
  });

  it("asks nothing of a layer that is not needed", () => {
    const { film, view, notes, createLayer } = setUp();
    const isNeeded = vi.fn(() => false);
    drawWorld(film, [createLayer("stars"), createLayer("city", { isNeeded })], view);
    expect(isNeeded).toHaveBeenCalledWith(view);
    expect(notes.some((note) => note.includes("city"))).toBe(false);
  });

  it("gives every layer the same clean start with an empty depth", () => {
    const { film, view, calls, notes, createLayer } = setUp();
    const starts: string[][] = [];
    let seen = 0;
    const watch = (name: string) =>
      createLayer(name, {
        draw: ({ gl }) => {
          starts.push(calls.slice(seen).map((call) => call.join(" ")));
          gl.enable(gl.BLEND);
          gl.depthMask(false);
          seen = calls.length;
        },
      });
    drawWorld(film, [watch("a"), watch("b")], view);
    expect(notes).toContain("begin");
    for (const start of starts) {
      expect(start).toContain("disable BLEND");
      expect(start).toContain("enable DEPTH_TEST");
      expect(start).toContain("depthMask true");
      // A clear only works while the depth may be written.
      expect(start.at(-1)).toBe("clear DEPTH_BUFFER_BIT");
    }
  });
});
