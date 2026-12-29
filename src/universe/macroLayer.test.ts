import { beforeEach, describe, expect, it, vi } from "vitest";
import { ONE_EURO } from "../domain/landmarks";
import { LIGHT_YEAR, metresToDecades, PERCEPTRON_COMPUTE, toMetres } from "../domain/scale";
import { getJoints, getPlace, LAMP_HEIGHT, TIP } from "../features/robot/robotActor";
import { BODY_FRAGMENT } from "../features/robot/robotShaders";
import { STUDIO } from "../lib/studioShader";
import { createGraphicsCard } from "../test/graphicsCard";
import { createSight, getStoryCentre } from "./camera";
import type { WorldLabel } from "./layer";
import {
  createMacroLayer,
  engraveDigits,
  getGaze,
  getMacroFocus,
  getMilliScene,
  getPortrait,
  LAMP_PLACE,
  type MacroView,
  type MilliCue,
} from "./macroLayer";
import { COIN, DIGIT_CELL, DIGIT_COUNT, FIGURE_STUDIO, MARK, RULER } from "./macroShaders";

interface Setting {
  readonly azimuth?: number;
  readonly elevation?: number;
  readonly width?: number;
  readonly height?: number;
  readonly milli?: Partial<MilliCue>;
  readonly view?: Partial<MacroView>;
}

const look = (
  metres: number,
  { azimuth = 0, elevation = 0.3, width = 1440, height = 900, milli = {}, view }: Setting = {},
): MacroView => ({
  ...createSight(
    { decades: metresToDecades(metres), azimuth, elevation, fold: 1, target: [0, 0, 0] },
    { width, height, ratio: 1 },
  ),
  gl: createGraphicsCard().gl,
  reach: 1e-3,
  year: 1957.6,
  seconds: 0,
  isCalm: false,
  quality: 3,
  fold: 1,
  milli,
  ...view,
});

/** The middle of his lamp in millimetres from the point between his feet. */
const findLamp = (view: MacroView) => {
  const { pose, seconds } = getMilliScene(view);
  return getPlace(getJoints(pose, seconds), "head", [0, TIP, 0]).map(
    (value) => (value / LAMP_HEIGHT) * 1e3 * LAMP_PLACE[1],
  );
};

describe("the measures of the first picture", () => {
  it("make Milli as tall as the training of the Perceptron is long", () => {
    expect(LAMP_PLACE).toEqual([0, toMetres(PERCEPTRON_COMPUTE), 0]);
    const [x = 1, y = 0, z = 1] = findLamp(look(0.01, { elevation: 0.0315 }));
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeCloseTo(1, 2);
    expect(Math.abs(z)).toBeLessThan(0.02);
  });

  it("put him between the marks for 0 and 1, which are as far apart as he is tall", () => {
    expect(RULER.zero).toBe(-0.5);
    expect(RULER.zero + 1).toBe(0.5);
    // The marks begin behind him and end in front of his feet.
    expect(RULER.back).toBeLessThan(-0.2);
    expect(RULER.back + MARK.short).toBeGreaterThan(0.2);
    expect(RULER.left).toBeLessThan(RULER.zero);
    expect(RULER.right).toBeGreaterThan(RULER.zero + RULER.marks);
  });

  it("take the coin as it is, nine millimetres behind him and beside the ruler", () => {
    expect(COIN.radius * 2).toBeCloseTo(ONE_EURO.diameter * 1e3);
    expect(COIN.height).toBeCloseTo(ONE_EURO.thickness * 1e3);
    expect(COIN.z + COIN.radius).toBeCloseTo(-9);
    expect(COIN.z + COIN.radius).toBeLessThan(RULER.back);
  });
});

describe("Milli", () => {
  it("keeps his lamp over his feet while he breathes and waves", () => {
    for (const wave of [0, 0.3, 1]) {
      for (const seconds of [0, 0.7, 1.9, 3.3]) {
        const lamp = findLamp(
          look(0.01, { elevation: 0.0315, milli: { wave }, view: { seconds } }),
        );
        expect(Math.abs(lamp[0] ?? 1)).toBeLessThan(0.01);
        expect(Math.abs((lamp[1] ?? 0) - 1)).toBeLessThan(0.01);
      }
    }
  });

  it("moves his lamp only a little when he looks up, to a camera or to the stars", () => {
    for (const setting of [{ elevation: 0.46 }, { elevation: 1.2 }, { milli: { lookUp: 1 } }]) {
      const [x = 1, y = 0, z = 1] = findLamp(look(0.014, setting));
      expect(Math.abs(x)).toBeLessThan(0.01);
      expect(y).toBeGreaterThan(0.93);
      expect(y).toBeLessThanOrEqual(1.005);
      expect(Math.abs(z)).toBeLessThan(0.25);
    }
  });

  it("raises his arm as far as the film says", () => {
    const findHand = (wave: number) => {
      const { pose, seconds } = getMilliScene(look(0.003, { milli: { wave } }));
      return getPlace(getJoints(pose, seconds), "rightLower", [0, -0.62, 0])[1];
    };
    expect(findHand(1)).toBeGreaterThan(findHand(0.5));
    expect(findHand(0.5)).toBeGreaterThan(findHand(0));
    expect(getMilliScene(look(0.003, { milli: { wave: 1 } })).mood).toBe("wave");
    expect(getMilliScene(look(0.003)).mood).toBe("idle");
  });

  it("looks at the camera, but does not twist his neck to somebody behind him", () => {
    const turn = (azimuth: number) => getMilliScene(look(0.003, { azimuth })).pose.headYaw;
    expect(turn(0.5)).toBeGreaterThan(0.3);
    expect(turn(-0.5)).toBeCloseTo(-turn(0.5));
    expect(turn(Math.PI * 0.95)).toBeCloseTo(0);
    const nod = (elevation: number) => getMilliScene(look(0.003, { elevation })).pose.headPitch;
    expect(nod(0.9)).toBeLessThan(nod(0.3));
  });

  it("looks up to the stars and to a pointer", () => {
    const calm = getMilliScene(look(0.003)).pose;
    const up = getMilliScene(look(0.003, { milli: { lookUp: 1 } })).pose;
    expect(up.headPitch).toBeLessThan(calm.headPitch - 0.3);
    const view = look(0.003);
    const face = view.project([0, 0.00073, 0]);
    if (!face) throw new Error("He is in front of the camera.");
    expect(getGaze(view, face.x, face.y)).toEqual({ x: 0, y: 0 });
    const gaze = getGaze(view, face.x + 200, face.y - 100);
    expect(gaze.x).toBeGreaterThan(0);
    expect(gaze.y).toBeLessThan(0);
    expect(getGaze(view, 1e5, 1e5)).toEqual({ x: 1, y: 1 });
    expect(getMilliScene({ ...view, milli: { gaze } }).pose.headYaw).toBeGreaterThan(calm.headYaw);
  });

  it("does the same in the same view, and stands still for people who want no motion", () => {
    const setting = { milli: { wave: 0.7 }, view: { seconds: 4.2 } };
    expect(getMilliScene(look(0.003, setting))).toEqual(getMilliScene(look(0.003, setting)));
    const calm = (seconds: number) =>
      getMilliScene(look(0.003, { view: { isCalm: true, seconds } }));
    expect(calm(1)).toEqual(calm(9));
    expect(calm(1).isStill).toBe(true);
  });
});

describe("the first place of the camera", () => {
  it.each([
    [1440, 900, 0.6],
    [1920, 1080, 0.6],
    [820, 1180, 0.4],
    [390, 844, 0.45],
    [320, 568, 0.45],
  ])("shows all of him, and large, on %i x %i", (width, height, share) => {
    const sight = createSight(
      getPortrait(width, height),
      { width, height, ratio: 1 },
      getStoryCentre(width, height),
    );
    const [foot, lamp, hand] = [
      sight.project([0, 0, 0]),
      sight.project([0, 0.001024, 0]),
      sight.project([0.0004, 0.0008, 0]),
    ];
    if (!foot || !lamp || !hand) throw new Error("He is in front of the camera.");
    expect((foot.y - lamp.y) / height).toBeGreaterThan(share);
    expect(lamp.y).toBeGreaterThan(0);
    expect(foot.y).toBeLessThan(height);
    expect(hand.x).toBeLessThan(width);
  });
});

describe("the focus", () => {
  /** How much a place is blurred, as a share of the height. */
  const blurAt = (view: MacroView, z: number) => {
    const focus = getMacroFocus(view);
    const depth = view.project([0, 0.00073, z])?.depth;
    if (!focus || !depth) throw new Error("Nothing to focus on.");
    const away = (depth / LAMP_PLACE[1]) * LAMP_HEIGHT;
    expect(away).toBeGreaterThan(focus.near);
    expect(away).toBeLessThan(focus.far);
    return Math.abs(focus.blur * (1 - focus.distance / away));
  };

  it("lies on his face and leaves the coin soft", () => {
    const view = look(0.0022, { azimuth: 0.3, elevation: 0.12 });
    expect(blurAt(view, 0.0002) * view.height).toBeLessThan(0.6);
    expect(blurAt(view, -0.009) * view.height).toBeGreaterThan(12);
  });

  it("gets deeper with the distance and ends without a jump", () => {
    const blurs = [0.002, 0.01, 0.05, 0.2, 0.39].map((metres) => getMacroFocus(look(metres))?.blur);
    for (const [index, blur = 0] of blurs.slice(1).entries()) {
      expect(blur).toBeLessThan(blurs[index] ?? 0);
    }
    expect(getMacroFocus(look(0.3999))?.blur).toBeLessThan(1e-6);
    expect(getMacroFocus(look(0.41))).toBeUndefined();
  });
});

describe("the digits", () => {
  const fields = [...engraveDigits()];
  const side = Math.sqrt((fields[0]?.length ?? 0) / 4);
  const read = (digit: number, x: number, y: number) => {
    const [column, row] = [x, y].map((value) => Math.floor((value / DIGIT_CELL + 0.5) * side));
    return fields[digit]?.[((row ?? 0) * side + (column ?? 0)) * 4 + 2] ?? Number.NaN;
  };
  /** Half the width of a stroke. */
  const stroke = 0.05;

  it("are cut where a stroke runs and nowhere else", () => {
    expect(read(0, 0, 0)).toBeGreaterThan(0.2);
    expect(read(0, 0.28, 0)).toBeLessThan(stroke);
    expect(read(1, 0.08, 0)).toBeLessThan(stroke);
    expect(read(4, 0, -0.22)).toBeLessThan(stroke);
    expect(read(8, 0, 0.04)).toBeLessThan(stroke);
    // A 9 is a 6 on its head.
    for (const [x, y] of [
      [0, 0],
      [0.2, 0.3],
      [-0.1, 0.45],
    ] as const) {
      expect(read(9, x, y)).toBeCloseTo(read(6, -x - 1e-6, -y - 1e-6), 1);
    }
  });

  it("do not touch the edge of their cell, where the next one begins", () => {
    for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
      for (let step = 0; step < side; step += 1) {
        const along = ((step + 0.5) / side - 0.5) * DIGIT_CELL;
        for (const [x, y] of [
          [along, -0.74],
          [along, 0.74],
          [-0.74, along],
          [0.74, along],
        ] as const) {
          expect(read(digit, x, y)).toBeGreaterThan(stroke * 2);
        }
      }
    }
  });
});

describe("the layer", { timeout: 60_000 }, () => {
  beforeEach(() => {
    const gradient = { addColorStop: () => undefined };
    const painter: object = new Proxy(
      {},
      {
        get: (_, name: string) =>
          name === "canvas" ? {} : name.endsWith("Gradient") ? () => gradient : () => undefined,
        set: () => true,
      },
    );
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => painter }),
      fonts: { ready: Promise.resolve() },
    });
  });

  const create = async () => {
    const card = createGraphicsCard();
    const layer = await createMacroLayer(card.gl, new AbortController().signal);
    if (!layer) throw new Error("The card accepts everything.");
    const paint = (metres: number, setting: Setting = {}) => {
      const view = look(metres, setting);
      const before = card.calls.length;
      layer.prepare?.({ ...view, gl: card.gl });
      layer.draw({ ...view, gl: card.gl });
      return card.calls.slice(before);
    };
    return { ...card, layer, paint };
  };

  it("draws the ruler bracket only when requested and looks straight when off screen", async () => {
    const { paint, layer } = await create();
    const ticks = (measure: number) =>
      paint(0.01, { milli: { measure } }).filter(
        ([method, name]) => method === "uniform3f" && name === "from",
      );
    expect(ticks(1)).toHaveLength(3);
    expect(ticks(0)).toHaveLength(0);
    expect(getGaze(look(0.01, { view: { project: () => null } }), 1, 1)).toEqual({ x: 0, y: 0 });
    layer.dispose();
  });
  // His body takes a moment, and the same view always gives the same picture.
  let shared: ReturnType<typeof create> | undefined;
  const setUp = () => (shared ??= create());
  const countTriangles = (calls: readonly (readonly unknown[])[]) =>
    calls.reduce(
      (sum, [name, mode, , corners, copies = 1]) =>
        mode === "TRIANGLES" && String(name).startsWith("drawArrays")
          ? sum + (Number(corners) / 3) * Number(copies)
          : sum,
      0,
    );

  it("gives Milli the steel and the coin to reflect instead of the empty studio", async () => {
    expect(BODY_FRAGMENT).toContain(STUDIO);
    const { list } = await setUp();
    const sources = list("shaderSource").map(([, , source]) => String(source));
    expect(sources).toContain(BODY_FRAGMENT.replace(STUDIO, () => FIGURE_STUDIO));
  });

  it("needs at most 120,000 triangles for a picture, shadow and mirror included", async () => {
    const { paint } = await setUp();
    const triangles = countTriangles(paint(0.0022));
    expect(triangles).toBeGreaterThan(50_000);
    expect(triangles).toBeLessThanOrEqual(120_000);
  });

  it("draws less and less on the way out, and in the end a single point", async () => {
    const { paint } = await setUp();
    const counts = [0.0022, 0.1, 1, 100, 1e6].map((metres) => countTriangles(paint(metres)));
    for (const [index, count] of counts.slice(1).entries()) {
      expect(count).toBeLessThan(counts[index] ?? 0);
    }
    const last = paint(LIGHT_YEAR).filter(([name]) => name.startsWith("draw"));
    expect(last).toEqual([["drawArrays", "POINTS", 0, 1]]);
  });

  it("is there until his light is hidden or belongs to somebody else", async () => {
    const { layer } = await setUp();
    expect(layer.isNeeded(look(0.002))).toBe(true);
    expect(layer.isNeeded(look(1e9))).toBe(true);
    expect(layer.isNeeded(look(1e9, { elevation: -1.2 }))).toBe(false);
    expect(layer.isNeeded(look(1e9, { view: { fold: 0.5 } }))).toBe(false);
  });

  it("writes the measure only beside a line of that length", async () => {
    const { layer } = await setUp();
    const list = (metres: number, setting?: Setting) => {
      const labels: WorldLabel[] = [];
      layer.addLabels?.(look(metres, setting), (label) => labels.push(label));
      return labels;
    };
    expect(list(0.0022)).toEqual([]);
    expect(list(0.012)).toMatchObject([{ text: "1 mm", opacity: 1 }]);
    expect(list(0.012, { milli: { measure: 0 } })).toEqual([]);
    expect(list(0.1)).toEqual([]);
  });

  it("leaves nothing behind", async () => {
    const { layer, paint, getLeftovers } = await create();
    paint(0.0022);
    paint(0.0022, { width: 390, height: 844 });
    layer.dispose();
    expect(getLeftovers()).toEqual([]);
  });

  it("gives up quietly if nobody waits for it any more", async () => {
    const card = createGraphicsCard();
    const stopper = new AbortController();
    const waiting = createMacroLayer(card.gl, stopper.signal);
    stopper.abort();
    expect(await waiting).toBeNull();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("gives up if there is no canvas for his screens", async () => {
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => null }),
      fonts: { ready: Promise.resolve() },
    });
    const card = createGraphicsCard();
    expect(await createMacroLayer(card.gl, new AbortController().signal)).toBeNull();
    expect(card.getLeftovers()).toEqual([]);
  });
});
