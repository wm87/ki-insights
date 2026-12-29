import { beforeAll, describe, expect, it } from "vitest";
import { MODELS, type Model } from "../domain/models";
import { RECORDS } from "../domain/records";
import { metresToDecades } from "../domain/scale";
import { createGraphicsCard } from "../test/graphicsCard";
import { createSight, getStoryCentre, type CameraState } from "./camera";
import { isBehindEarth, type WorldLabel, type WorldView } from "./layer";
import { createLightsLayer, TOUCH_REACH, type LightsLayer } from "./lightsLayer";
import { FACE_VIEW, OLDEST_INDEX } from "./starFace";

const COUNT = MODELS.length;
const DESK = [1440, 900] as const;
const PHONE = [390, 844] as const;

/** A layer without a graphics card, and what it would have drawn last. */
async function setUp() {
  let drawn = new Float32Array();
  const card = createGraphicsCard({
    bufferSubData: (_target: unknown, _offset: unknown, numbers: Float32Array) => {
      drawn = numbers.slice();
    },
  });
  const layer = await createLightsLayer(card.gl, new AbortController().signal);
  if (!layer) throw new Error("The layer did not come into being.");
  const draw = (view: WorldView) => {
    layer.prepare?.(view);
    layer.drawFront?.(view);
    return Array.from({ length: COUNT + 1 }, (_, index) => {
      const [x = 0, y = 0, radius = 0, light = 0] = drawn.subarray(index * 4);
      return { x, y, radius, light };
    });
  };
  return { card, layer, draw };
}

let layer: LightsLayer;
let draw: Awaited<ReturnType<typeof setUp>>["draw"];
beforeAll(async () => {
  ({ layer, draw } = await setUp());
}, 60_000);

function look(
  state: Partial<CameraState> = {},
  more: Partial<WorldView> = {},
  [width, height]: readonly [number, number] = DESK,
): WorldView {
  const camera = { ...FACE_VIEW, ...state };
  return {
    ...createSight(camera, { width, height, ratio: 1 }, getStoryCentre(width, height)),
    gl: {} as WebGL2RenderingContext,
    reach: 1e18,
    year: 2027,
    seconds: 0,
    isCalm: true,
    quality: 3,
    fold: camera.fold,
    ...more,
  };
}
const flyTo = (metres: number, year: number, azimuth = 0.2, elevation = 0.5) =>
  look({ decades: metresToDecades(metres), azimuth, elevation, fold: 1 }, { year });

function getRecord(name: string) {
  const record = RECORDS.find(({ model }) => model.name === name);
  if (!record) throw new Error(`No record: ${name}`);
  return record;
}
/** As far as `times` the distance of a model, in the direction in which its light hangs. */
function flyBeyond(model: Model, times: number, year: number): WorldView {
  const [x, y, z] = layer.getPlace(model, 1);
  const metres = Math.hypot(x, y, z);
  return flyTo(metres * times, year, Math.atan2(x, z), Math.asin(y / metres));
}

describe("the lights in the picture", () => {
  it("stand exactly where the camera sees their places, over 21 powers of ten", () => {
    let count = 0;
    let largest = 0;
    for (const fold of [1, 0.5, 0.1, 0.05]) {
      for (let decades = 2.5; decades < 22; decades += 0.7) {
        const view = look({ decades, azimuth: decades * 1.7, elevation: 0.7, fold });
        draw(view).forEach(({ x, y, light }, index) => {
          const model = MODELS[index];
          if (!model || light === 0) return;
          const place = view.project(layer.getPlace(model, fold));
          largest = Math.max(largest, Math.hypot(x - (place?.x ?? NaN), y - (place?.y ?? NaN)));
          count += 1;
        });
      }
    }
    expect(count).toBeGreaterThan(5_000);
    expect(largest).toBeLessThan(1e-3);
  });

  it("only exist from the day on which their model was published", () => {
    const { year } = MODELS[600] ?? { year: NaN };
    draw(look({}, { year })).forEach(({ light }, index) => {
      if ((MODELS[index]?.year ?? Infinity) > year) expect(light).toBe(0);
    });
    expect(draw(look({}, { year }))[600]?.light).toBeGreaterThan(0);
    expect(
      draw(look())
        .slice(0, COUNT)
        .filter(({ light }) => light > 0),
    ).toHaveLength(COUNT);
  });

  it("flare up when they are new and calm down while time goes on", () => {
    const { model } = getRecord("SB-LM");
    const getLight = (years: number) =>
      draw(flyBeyond(model, 3, model.year + years))[model.id]?.light ?? 0;
    expect(getLight(0)).toBeGreaterThan(getLight(0.4) * 1.5);
    expect(getLight(0.4)).toBeGreaterThan(getLight(3));
    expect(getLight(3)).toBeGreaterThan(0);
  });

  it("show models without an estimate only in the unfolded space", () => {
    const hollow = MODELS.filter(({ decades }) => decades === null);
    const flight = draw(flyTo(4e18, 2027));
    const face = draw(look());
    for (const { id } of hollow) {
      expect(flight[id]?.light).toBe(0);
      expect(face[id]?.light).toBeGreaterThan(0);
    }
  });

  it("are hidden by the Earth", () => {
    // From high above the opposite side of the Earth.
    const view = look({ decades: 11, elevation: -1.2, fold: 1 });
    let hidden = 0;
    draw(view).forEach(({ light }, index) => {
      const model = MODELS[index];
      if (!model || model.decades === null) return;
      if (!isBehindEarth(view, layer.getPlace(model, 1))) return;
      hidden += 1;
      expect(light).toBe(0);
    });
    expect(hidden).toBeGreaterThan(20);
  });

  it("leave the table to Milli", () => {
    expect(layer.isNeeded(flyTo(0.004, 1958))).toBe(false);
    expect(layer.isNeeded(flyTo(3, 1960))).toBe(true);
  });

  it("let the lamp of Milli stand for the first one until the space unfolds", () => {
    const { model } = getRecord("Perceptron Mark I");
    expect(model.id).toBe(OLDEST_INDEX);
    const far = flyTo(1e9, 2027);
    expect(draw(far)[OLDEST_INDEX]?.light).toBe(0);
    // It is there all the same, so somebody who points at it learns its name.
    const place = far.project(layer.getPlace(model, 1));
    expect(layer.findLight(far, place?.x ?? NaN, place?.y ?? NaN)?.model).toBe(model);
    const getLight = (fold: number) => draw(look({ fold }))[OLDEST_INDEX]?.light ?? 0;
    expect(getLight(0.95)).toBeGreaterThan(0);
    expect(getLight(0.86)).toBeGreaterThan(getLight(0.95));
    // No gap on the way: nothing else marks the middle there.
    for (const fold of [0.8, 0.6, 0.4, 0.2, 0.05]) expect(getLight(fold)).toBeGreaterThan(1);
  });

  it("follow the levels of a filter", () => {
    const levels = new Uint8Array(COUNT).fill(255);
    const before = draw(look());
    levels[5] = 0;
    levels[6] = 51;
    layer.setLevels(levels);
    const after = draw(look());
    layer.setLevels(null);
    expect(after[5]?.light).toBe(0);
    expect(after[6]?.light).toBeCloseTo((before[6]?.light ?? 0) / 5, 3);
    expect(after[7]?.light).toBe(before[7]?.light);
  });

  it("open to rings that can be seen, if somebody asks for them", () => {
    const view = look({}, {}, PHONE);
    const points = draw(view);
    layer.setRings(true);
    const rings = draw(view);
    layer.setRings(false);
    MODELS.forEach(({ decades }, index) => {
      if (rings[index]?.light === 0) return;
      if (decades === null) expect(rings[index]?.radius).toBeGreaterThan(2);
      else expect(rings[index]).toEqual(points[index]);
    });
  });
});

describe("pointing at the face", () => {
  it.each([
    ["a large screen", DESK],
    ["a phone", PHONE],
  ])("finds the name of nearly every light on %s", (_, screen) => {
    const view = look({}, {}, screen);
    const lights = draw(view).slice(0, COUNT);
    const found = lights.filter(({ x, y }, index) => {
      const hit = layer.findLight(view, x, y);
      return hit?.model === MODELS[index];
    });
    expect(found.length / COUNT).toBeGreaterThan(0.95);
  });

  it("takes the nearest light within reach, and nothing in the empty night", () => {
    const view = look();
    const [target] = draw(view).slice(300);
    const { x = 0, y = 0 } = target ?? {};
    const hit = layer.findLight(view, x + 1, y - 1);
    expect(Math.hypot((hit?.x ?? 0) - x - 1, (hit?.y ?? 0) - y + 1)).toBeLessThan(1.5);
    const isFar = (left: number, top: number) =>
      draw(view).every((light) => Math.hypot(light.x - left, light.y - top) > TOUCH_REACH);
    let empty: readonly [number, number] | null = null;
    for (let left = 10; left < 700 && !empty; left += 10) if (isFar(left, 450)) empty = [left, 450];
    expect(empty).not.toBeNull();
    expect(layer.findLight(view, ...(empty ?? [0, 0]), TOUCH_REACH)).toBeNull();
  });
});

describe("the light of the visitor", () => {
  it("hangs close to the middle of the head at the length of the training", () => {
    const labels: WorldLabel[] = [];
    const view = look();
    expect(draw(view)[COUNT]?.light).toBe(0);
    layer.setOwnLength(3.1);
    const own = draw(view)[COUNT];
    layer.addLabels?.(view, (label) => labels.push(label));
    const hit = layer.findLight(view, own?.x ?? 0, own?.y ?? 0);
    layer.setOwnLength(null);

    expect(own?.light).toBeGreaterThan(0);
    const middle = view.project([0, 0, 0]);
    const away = Math.hypot((own?.x ?? 0) - (middle?.x ?? 0), (own?.y ?? 0) - (middle?.y ?? 0));
    expect(away).toBeLessThan(75);
    expect(hit).toMatchObject({ model: null });
    expect(labels).toHaveLength(1);
    expect(labels[0]).toMatchObject({ text: "Das bist du", detail: "3,1\u00A0m" });
    expect(Math.hypot(...(labels[0]?.place ?? [0, 0, 0]))).toBeLessThan(1.35e18 * 0.14);
  });
});

describe("the names on the flight", () => {
  it("belong to records around the camera that have already happened", () => {
    const labels: WorldLabel[] = [];
    const { model, year } = getRecord("SB-LM");
    layer.addLabels?.(flyBeyond(model, 2, year + 0.1), (label) => labels.push(label));
    const names = labels.map(({ text }) => text);
    expect(names).toContain("SB-LM");
    expect(names).not.toContain("Perceptron Mark I");
    expect(names.length).toBeLessThan(RECORDS.filter((record) => record.year <= year).length);
    for (const { opacity } of labels) expect(opacity).toBeGreaterThan(0);
  });
});

describe("the memory of the graphics card", () => {
  it("is given back completely, also when nobody waits any more", async () => {
    const first = await setUp();
    first.draw(look());
    first.draw(look({}, {}, PHONE));
    first.layer.dispose();
    expect(first.card.getLeftovers()).toEqual([]);

    const card = createGraphicsCard();
    expect(await createLightsLayer(card.gl, AbortSignal.abort())).toBeNull();
    expect(card.getLeftovers()).toEqual([]);
  });
});
