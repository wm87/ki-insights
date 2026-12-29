import { beforeEach, describe, expect, it, vi } from "vitest";
import { MODELS } from "../../domain/models";
import { EARTHLY_LANDMARKS, VOYAGER_DISTANCE } from "../../domain/landmarks";
import { metresToDecades } from "../../domain/scale";
import { getPathAt } from "../../domain/records";
import { toYear } from "../../domain/time";
import { createJourneyRenderer, type JourneyRenderer } from "./journeyRenderer";

class Path2DStub {
  addPath = vi.fn();
  moveTo = vi.fn();
  lineTo = vi.fn();
}

/** Notes every text and counts everything else that is drawn. */
function createContext() {
  const texts: string[] = [];
  const calls = new Map<string, number>();
  const gradient = { addColorStop: () => undefined };
  const context = new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name === "measureText") return (text: string) => ({ width: text.length * 7 });
        if (name.startsWith("create")) return () => gradient;
        return (...parameters: unknown[]) => {
          calls.set(name, (calls.get(name) ?? 0) + 1);
          if (name === "fillText") texts.push(String(parameters[0]).replaceAll("\u00A0", " "));
        };
      },
      set: () => true,
    },
  );
  return { context, texts, calls };
}

describe("the picture of the journey", () => {
  let drawing: ReturnType<typeof createContext>;
  let renderer: JourneyRenderer;

  const open = (width: number, height: number) => {
    drawing = createContext();
    vi.stubGlobal("Path2D", Path2DStub);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      drawing.context as unknown as null,
    );
    const canvas = document.createElement("canvas");
    Object.defineProperties(canvas, {
      clientWidth: { value: width },
      clientHeight: { value: height },
    });
    const created = createJourneyRenderer(canvas);
    if (!created) throw new Error("The renderer needs a context.");
    renderer = created;
    renderer.resize();
  };
  const drawAt = (date: string, gathering = 0) => {
    drawing.texts.length = 0;
    const year = toYear(date);
    renderer.draw({ year, stop: 0, decades: getPathAt(year), gathering }, 1);
    return drawing.texts.join(" | ");
  };

  beforeEach(() => {
    open(1200, 860);
  });

  it.each([
    ["1957-01-01", ["1 mm", "Perceptron Mark I"]],
    ["1960-03-30", ["Mensch", "1,7 m"]],
    ["2000-11-28", ["Erde", "Neural LM"]],
    ["2007-06-22", ["Mond", "384.000 km"]],
    ["2016-01-27", ["AlphaGo Lee", "Saturn", "Uranus"]],
    ["2020-05-28", ["GPT-3"]],
    ["2026-09-03", ["GPT-6 Astra", "Wega", "25 Lichtjahre"]],
  ])("names what lies there in %s", (date, expected) => {
    const texts = drawAt(date);
    for (const text of expected) expect(texts).toContain(text);
  });

  it.each([...EARTHLY_LANDMARKS, { label: "Raumsonde Voyager 1", metres: VOYAGER_DISTANCE }])(
    "shows $label at its true scale",
    ({ label, metres }) => {
      renderer.draw({ year: 1957, stop: 0, decades: metresToDecades(metres), gathering: 0 }, 1);
      expect(drawing.texts.join(" ")).toContain(label);
    },
  );

  it("finds the model behind a light and nothing beside it", () => {
    drawAt("2026-12-17", 1);
    const found = new Set<number>();
    for (let x = 500; x < 1150; x += 12) {
      for (let y = 20; y < 740; y += 12) found.add(renderer.findModel(x, y));
    }
    found.delete(-1);
    expect(found.size).toBeGreaterThan(MODELS.length * 0.8);
    expect(renderer.findModel(20, 20)).toBe(-1);
  });

  it("draws one light for each model in the face, on phones as well", () => {
    open(390, 844);
    drawAt("2026-12-17", 1);
    expect(drawing.calls.get("drawImage")).toBe(MODELS.length);
  });

  it("waits for a size", () => {
    open(0, 0);
    expect(drawAt("1957-01-01")).toBe("");
  });

  it("does without a canvas", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(createJourneyRenderer(document.createElement("canvas"))).toBeNull();
  });
});
