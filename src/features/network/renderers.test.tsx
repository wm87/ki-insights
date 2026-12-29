import { describe, expect, it, vi } from "vitest";
import { DESTINATIONS } from "../../domain/network";
import { getPicture, SCREEN_COLUMNS, SCREEN_ROWS } from "../robot/screen";
import { createHighwayRenderer } from "./highwayRenderer";
import { createRide } from "./ride";

/** Notes texts and counts what is drawn. */
function stubCanvas(width: number, height: number) {
  const texts: string[] = [];
  const calls = new Map<string, number>();
  const context = new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name.startsWith("create")) return () => ({ addColorStop: () => undefined });
        return (...parameters: unknown[]) => {
          calls.set(name, (calls.get(name) ?? 0) + 1);
          if (name === "fillText") texts.push(String(parameters[0]).replaceAll("\u00A0", " "));
        };
      },
      set: () => true,
    },
  );
  vi.stubGlobal("Path2D", vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as null);
  const canvas = document.createElement("canvas");
  Object.defineProperties(canvas, {
    clientWidth: { value: width },
    clientHeight: { value: height },
  });
  return { canvas, texts, calls };
}

function demand<Renderer>(renderer: Renderer | null): Renderer {
  if (!renderer) throw new Error("The renderer needs a context.");
  return renderer;
}

describe("the highway", () => {
  const ride = createRide(DESTINATIONS[0]);

  const drive = (width: number, height: number) => {
    const { canvas, texts, calls } = stubCanvas(width, height);
    const renderer = demand(createHighwayRenderer(canvas));
    renderer.resize();
    return {
      calls,
      readSigns: (from: number, to: number) => {
        texts.length = 0;
        for (let seconds = from; seconds < to; seconds += 0.4) {
          renderer.draw(ride, ride.getFrame(seconds), seconds, 0.3);
        }
        return new Set(texts);
      },
    };
  };

  it("announces every stage on a sign, and the way home as well", () => {
    const { readSigns } = drive(1100, 600);
    const there = readSigns(0, 21);
    for (const text of [
      "Knoten Frankfurt",
      "DE-CIX",
      "Seekabel Dunant",
      "Ashburn",
      "Rechenzentrum",
    ]) {
      expect(there, text).toContain(text);
    }
    expect([...there].some((text) => /^noch [\d.]+ km$/.test(text))).toBe(true);
    const back = readSigns(23, ride.duration);
    expect(back).toContain("Berlin");
  });

  it("draws every kind of landscape on phones", () => {
    const { calls, readSigns } = drive(360, 420);
    readSigns(0, ride.duration);
    expect(calls.get("roundRect")).toBeGreaterThan(20);
    // Whales, hoops and rotors.
    expect(calls.get("bezierCurveTo")).toBeGreaterThan(10);
    expect(calls.get("arc")).toBeGreaterThan(100);
  });

  it("waits for a size and does without a canvas", () => {
    const { calls, readSigns } = drive(0, 0);
    calls.clear();
    readSigns(0, 1);
    expect(calls.size).toBe(0);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(createHighwayRenderer(document.createElement("canvas"))).toBeNull();
  });
});

it("lets the robot turn noise into a picture", () => {
  const finished = getPicture(1);
  expect(finished).toHaveLength(SCREEN_COLUMNS * SCREEN_ROWS);
  expect(new Set(getPicture(0)).size).toBeGreaterThan(new Set(finished).size);
  expect(getPicture(1)).toEqual(finished);
});
