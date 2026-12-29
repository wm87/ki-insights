import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGraphicsCard, type GraphicsCard } from "../test/graphicsCard";
import type { Scene, SceneStageState, SceneView, Shot, ShotLimits, StagePointer } from "./scene";
import { SceneStage } from "./sceneStage";

const FRAME = 1000 / 60;
const SHOT: Shot = { distance: 4, azimuth: 0.2, elevation: 0.3 };
const OTHER: Shot = { distance: 3, azimuth: 0.5, elevation: 0.35 };
const LIMITS: ShotLimits = { distance: [1.5, 8], elevation: [-1.2, 1.3] };

/** A clock that only moves when a test says so, and the pictures that it asks for. */
function createClock() {
  let now = 1_000;
  let number = 0;
  let waiting = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    number += 1;
    waiting.set(number, callback);
    return number;
  });
  vi.stubGlobal("cancelAnimationFrame", (request: number) => waiting.delete(request));
  const tick = (milliseconds = FRAME) => {
    now += milliseconds;
    const due = waiting;
    waiting = new Map();
    for (const callback of due.values()) callback(now);
  };
  return {
    tick,
    run: (seconds: number) => {
      for (let time = 0; time < seconds * 1000 - 1; time += FRAME) tick();
    },
    spend: (milliseconds: number) => {
      now += milliseconds;
    },
    /** How many pictures somebody has asked for. */
    count: () => waiting.size,
  };
}

interface TestScene extends Scene {
  readonly views: SceneView[];
  readonly last: SceneView;
  isBusy: boolean;
  isGone: boolean;
}

function createScene(onDraw?: (view: SceneView) => void): TestScene {
  const views: SceneView[] = [];
  return {
    views,
    get last() {
      const view = views.at(-1);
      if (!view) throw new Error("Nothing was drawn.");
      return view;
    },
    isBusy: false,
    isGone: false,
    draw: (view) => {
      views.push(view);
      onDraw?.(view);
    },
    isMoving() {
      return this.isBusy;
    },
    dispose() {
      this.isGone = true;
    },
  };
}

let clock: ReturnType<typeof createClock>;
let card: GraphicsCard;
const never = new AbortController().signal;

/** jsdom has no layout, so the size comes from here. */
function setSize(width: number, height: number): void {
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(height);
}

function openStage(onFailure: () => void = () => undefined) {
  const canvas = document.createElement("canvas");
  canvas.setPointerCapture = () => undefined;
  document.body.append(canvas);
  const stage = SceneStage.create(canvas, { onFailure });
  if (!stage) throw new Error("There is no stage.");
  return { canvas, stage };
}

function preferStillness(): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      Object.assign(new EventTarget(), {
        matches: query.includes("reduced-motion"),
        media: query,
      }) as MediaQueryList,
  );
}

beforeEach(() => {
  clock = createClock();
  card = createGraphicsCard();
  setSize(1440, 860);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => card.gl);
  return () => {
    document.body.replaceChildren();
  };
});

describe("the pictures", () => {
  it("come only while something moves", () => {
    const { stage } = openStage();
    const scene = createScene();
    stage.show(scene, SHOT, LIMITS);
    clock.run(0.2);
    expect(clock.count()).toBe(0);
    const { length } = scene.views;
    stage.wake();
    clock.run(0.2);
    expect(scene.views).toHaveLength(length + 1);

    scene.isBusy = true;
    stage.wake();
    clock.run(0.5);
    expect(scene.views.length).toBeGreaterThan(length + 25);
    expect(scene.last.step).toBeCloseTo(1 / 60, 3);
    scene.isBusy = false;
    clock.run(0.1);
    expect(clock.count()).toBe(0);
  });

  it("are asked for once, however many things have changed", () => {
    const { stage } = openStage();
    stage.show(createScene(), SHOT, LIMITS);
    for (let round = 0; round < 5; round += 1) stage.wake();
    expect(clock.count()).toBe(1);
  });

  it("follow a change that happens while one is drawn", () => {
    const { stage } = openStage();
    let isFirst = true;
    const scene = createScene(() => {
      if (isFirst) stage.wake();
      isFirst = false;
    });
    stage.show(scene, SHOT, LIMITS);
    clock.run(0.2);
    expect(scene.views).toHaveLength(2);
  });

  it("show the scene from its shot, with the target beside the text or above it", () => {
    const wide = openStage().stage;
    const scene = createScene();
    wide.show(scene, SHOT, LIMITS);
    clock.tick();
    expect(scene.last.distance).toBeCloseTo(4);
    expect(scene.last.share).toBe(1);
    expect(wide.project([0, 0, 0])).toMatchObject({ x: 0.66 * 1440, y: 430 });
    setSize(390, 800);
    const small = openStage().stage;
    small.show(createScene(), { ...SHOT, target: [0, 2, 0] }, LIMITS);
    const place = small.project([0, 2, 0]);
    expect(place?.x).toBeCloseTo(195);
    expect(place?.y).toBeCloseTo(0.27 * 800);
    expect(place?.depth).toBeCloseTo(4);
  });

  it("let the target glide to another place", () => {
    const { stage } = openStage();
    stage.show(createScene(), SHOT, LIMITS);
    clock.run(0.1);
    stage.setCentre([0.5, 0.5]);
    clock.tick();
    expect(stage.project([0, 0, 0])?.x).toBeGreaterThan(900);
    clock.run(5);
    expect(stage.project([0, 0, 0])?.x).toBeCloseTo(720, 0);
    expect(clock.count()).toBe(0);
  });
});

describe("another scene", () => {
  function change(kind: "dive" | "fade" | "cut") {
    const { stage } = openStage();
    const order: string[] = [];
    const before = createScene(() => order.push("before"));
    const after = createScene(() => order.push("after"));
    stage.show(before, SHOT, LIMITS);
    clock.run(0.2);
    order.length = 0;
    stage.show(after, OTHER, LIMITS, kind);
    return { stage, before, after, order };
  }

  it("comes at once with a cut", () => {
    const { before, after } = change("cut");
    const { length } = before.views;
    clock.tick();
    expect(before.views).toHaveLength(length);
    expect(after.last).toMatchObject({ share: 1 });
    expect(after.last.distance).toBeCloseTo(3);
  });

  it("grows in the middle of the old one while the camera dives into it", () => {
    const { before, after, order } = change("dive");
    clock.run(0.75);
    // Both in one picture, the old one first.
    expect(order.slice(-2)).toEqual(["before", "after"]);
    expect(before.last.share).toBeGreaterThan(0);
    expect(before.last.share).toBeLessThan(1);
    expect(after.last.share).toBeGreaterThan(0);
    // Both cameras come closer at the same rate, so it is one space.
    const [first] = after.views;
    const beside = before.views.at(-after.views.length);
    expect((first?.distance ?? 0) / after.last.distance).toBeCloseTo(
      (beside?.distance ?? 0) / before.last.distance,
      6,
    );
    expect(after.last.distance).toBeGreaterThan(3);
    clock.run(0.9);
    const { length } = before.views;
    clock.run(0.2);
    expect(before.views).toHaveLength(length);
    expect(before.last.distance).toBeLessThan(1.5);
    expect(after.last.share).toBe(1);
    expect(after.last.distance).toBeCloseTo(3);
    expect(before.isGone).toBe(false);
  });

  it("fades in within 0.6 seconds, and whoever turns back on the way sees no jump", () => {
    const { stage, before, after } = change("fade");
    clock.run(0.3);
    const [leaving, coming] = [before.last.share, after.last.share];
    expect(leaving + coming).toBeCloseTo(1, 1);
    stage.show(before, SHOT, LIMITS, "fade");
    clock.tick();
    expect(before.last.share).toBeGreaterThanOrEqual(leaving);
    expect(before.last.share).toBeLessThan(leaving + 0.1);
    clock.run(0.65);
    expect(before.last.share).toBe(1);
    const { length } = after.views;
    clock.run(0.2);
    expect(after.views).toHaveLength(length);
  });

  it("is not needed for another look at the same one: only the camera flies", () => {
    const { stage } = openStage();
    const scene = createScene();
    stage.show(scene, SHOT, LIMITS);
    clock.run(0.1);
    stage.show(scene, OTHER, { ...LIMITS, distance: [1.35, 6] }, "fade");
    clock.tick();
    expect(scene.last.share).toBe(1);
    expect(scene.last.distance).toBeGreaterThan(3.9);
    clock.run(3);
    expect(scene.last.distance).toBeCloseTo(3);
    stage.fly({ distance: 2 }, 0.5);
    clock.run(0.6);
    expect(scene.last.distance).toBeCloseTo(2);
    expect(stage.getSight().distance).toBeCloseTo(2);
  });

  it("blends exposure and glow like the light", () => {
    const { stage } = openStage();
    const [dark, bright] = [createScene(), createScene()];
    Object.assign(dark, { getFinish: () => ({ exposure: 1, bloom: 0.2 }) });
    Object.assign(bright, { getFinish: () => ({ exposure: 2, bloom: 0.4 }) });
    const getExposure = () =>
      card.list("uniform1f").findLast(([, place]) => place === "exposure")?.[2];
    stage.show(dark, SHOT, LIMITS);
    clock.run(0.1);
    expect(getExposure()).toBe(1);
    stage.show(bright, SHOT, LIMITS, "fade");
    clock.run(0.3);
    expect(getExposure()).toBeGreaterThan(1.2);
    expect(getExposure()).toBeLessThan(1.8);
    clock.run(1);
    expect(getExposure()).toBe(2);
  });
});

describe("scenes", () => {
  it("are created once per key and kept for the next visit", async () => {
    const { stage } = openStage();
    const create = vi.fn(() => Promise.resolve(createScene()));
    const [first, second] = await Promise.all([
      stage.load("earth", create, never),
      stage.load("earth", create, never),
    ]);
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(await stage.load("earth", create, never)).toBe(first);
    expect(create).toHaveBeenCalledOnce();
  });

  it("go on being made for the next visit when somebody has left", async () => {
    const { stage } = openStage();
    const visit = new AbortController();
    const scene = createScene();
    const loading = stage.load("earth", () => Promise.resolve(scene), visit.signal);
    visit.abort();
    expect(await loading).toBeNull();
    expect(scene.isGone).toBe(false);
    expect(await stage.load("earth", () => Promise.resolve(null), never)).toBe(scene);
  });

  it("that the graphics card refuses lead to the flat pictures", async () => {
    const onFailure = vi.fn();
    const { stage } = openStage(onFailure);
    expect(await stage.load("earth", () => Promise.resolve(null), never)).toBeNull();
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it("leave nothing behind, not even one that comes too late", async () => {
    const { stage, canvas } = openStage();
    const early = createScene();
    await stage.load("early", () => Promise.resolve(early), never);
    stage.show(early, SHOT, LIMITS);
    clock.run(0.1);
    const late = createScene();
    let finish: (scene: Scene) => void = () => undefined;
    const loading = stage.load(
      "late",
      () => new Promise<Scene | null>((resolve) => (finish = resolve)),
      never,
    );
    stage.dispose();
    finish(late);
    expect(await loading).toBeNull();
    expect([early.isGone, late.isGone]).toEqual([true, true]);
    expect(card.getLeftovers()).toEqual([]);
    expect(clock.count()).toBe(0);
    // Whoever has not noticed yet does no harm.
    const { length } = early.views;
    stage.show(early, SHOT, LIMITS);
    stage.wake();
    stage.fly({ distance: 2 });
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
    stage.dispose();
    clock.run(0.1);
    expect(early.views).toHaveLength(length);
  });

  it("end with a lost graphics card, and the browser may bring it back", () => {
    const onFailure = vi.fn();
    const { stage, canvas } = openStage(onFailure);
    const scene = createScene();
    scene.isBusy = true;
    stage.show(scene, SHOT, LIMITS);
    clock.run(0.1);
    const loss = new Event("webglcontextlost", { cancelable: true });
    canvas.dispatchEvent(loss);
    canvas.dispatchEvent(new Event("webglcontextlost"));
    expect(loss.defaultPrevented).toBe(true);
    expect(onFailure).toHaveBeenCalledOnce();
    expect(clock.count()).toBe(0);
  });
});

describe("a hand", () => {
  function hold(handler?: (pointer: StagePointer) => boolean) {
    const { stage, canvas } = openStage();
    const scene = createScene();
    const seen: StagePointer["kind"][] = [];
    if (handler) {
      stage.setPointerHandler((pointer) => {
        seen.push(pointer.kind);
        return handler(pointer);
      });
    }
    stage.show(scene, SHOT, LIMITS);
    clock.run(0.1);
    const point = (kind: string, x: number, y: number, more: PointerEventInit = {}) => {
      const init = { pointerId: 1, clientX: x, clientY: y, buttons: 1, bubbles: true, ...more };
      canvas.dispatchEvent(new PointerEvent(kind, init));
    };
    const getAzimuth = () => Math.atan2(scene.last.eye[0], scene.last.eye[2]);
    return { stage, canvas, scene, seen, point, getAzimuth };
  }

  it("turns the camera, lets it swing and never gets below its limits", () => {
    const { scene, point, getAzimuth } = hold();
    point("pointerdown", 900, 400);
    point("pointermove", 800, 400);
    clock.run(0.5);
    expect(getAzimuth()).toBeCloseTo(0.2 + 0.52, 2);
    for (let step = 0; step < 20; step += 1) {
      point("pointermove", 800, 400 - step * 60);
      clock.run(0.1);
    }
    expect(Math.asin(scene.last.eye[1] / scene.last.distance)).toBeCloseTo(-1.2, 2);
    point("pointerup", 800, 0);
    clock.run(4);
    expect(clock.count()).toBe(0);
  });

  it("comes closer with two fingers, with the wheel and with keys", () => {
    const { canvas, scene, point } = hold();
    point("pointerdown", 700, 400);
    point("pointerdown", 900, 400, { pointerId: 2 });
    point("pointermove", 1100, 400, { pointerId: 2 });
    clock.run(0.6);
    expect(scene.last.distance).toBeCloseTo(2, 1);
    point("pointerup", 700, 400);
    point("pointerup", 1100, 400, { pointerId: 2 });
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 200, cancelable: true }));
    clock.run(0.6);
    expect(scene.last.distance).toBeCloseTo(2 * 10 ** 0.22, 1);
    for (let press = 0; press < 20; press += 1) {
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
    }
    clock.run(1);
    expect(scene.last.distance).toBeCloseTo(1.5, 2);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "0" }));
    clock.run(3);
    expect(scene.last.distance).toBeCloseTo(4);
  });

  it("reaches the picture with the Tab key, and leaves the keys of the browser alone", async () => {
    const { canvas, scene, getAzimuth } = hold();
    vi.useRealTimers();
    await userEvent.setup().tab();
    expect(canvas).toHaveFocus();
    expect(canvas).toHaveAccessibleName(/Pfeiltasten drehen.*Plus und Minus/);
    const press = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", { key, cancelable: true, ...init });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press("ArrowRight")).toBe(true);
    clock.run(0.6);
    expect(getAzimuth()).toBeCloseTo(0.42, 2);
    expect(press("0", { ctrlKey: true })).toBe(false);
    expect(press("Tab")).toBe(false);
    clock.run(0.6);
    expect(scene.last.distance).toBeCloseTo(4);
  });

  it("can hold a thing in the scene, and then the camera stands still", () => {
    const { seen, point, getAzimuth } = hold(({ kind }) => kind === "press");
    const before = getAzimuth();
    point("pointermove", 850, 400, { buttons: 0 });
    point("pointerdown", 900, 400);
    point("pointermove", 700, 400);
    clock.run(0.3);
    point("pointerup", 700, 400);
    clock.run(1);
    expect(seen).toEqual(["hover", "press", "drag", "release"]);
    expect(getAzimuth()).toBeCloseTo(before);
    point("pointerleave", 0, 0, { buttons: 0 });
    expect(seen.at(-1)).toBe("leave");
  });

  it("taps if it has hardly moved, but not when the browser takes over to scroll", () => {
    const places: (readonly [string, number, number])[] = [];
    const { point } = hold(({ kind, x, y }) => {
      places.push([kind, x, y]);
      return false;
    });
    point("pointerdown", 900, 400, { pointerType: "touch" });
    point("pointermove", 903, 401, { pointerType: "touch" });
    point("pointerup", 903, 401, { pointerType: "touch" });
    expect(places.slice(-2)).toEqual([
      ["release", 903, 401],
      ["tap", 903, 401],
    ]);
    point("pointerdown", 900, 400, { pointerType: "touch" });
    point("pointercancel", 900, 400, { pointerType: "touch" });
    expect(places.at(-1)?.[0]).toBe("release");
  });

  it("that scrolls the page leaves the camera as it was", () => {
    const { scene, point, getAzimuth } = hold();
    point("pointerdown", 200, 400, { pointerType: "touch" });
    for (const y of [395, 385, 370]) point("pointermove", 203, y, { pointerType: "touch" });
    clock.run(0.1);
    expect(Math.asin(scene.last.eye[1] / scene.last.distance)).toBeLessThan(0.29);
    point("pointercancel", 203, 370, { pointerType: "touch" });
    clock.run(0.6);
    expect(Math.asin(scene.last.eye[1] / scene.last.distance)).toBeCloseTo(0.3, 6);
    expect(getAzimuth()).toBeCloseTo(0.2, 6);
    expect(clock.count()).toBe(0);
  });

  it("does not stop a flight by touching it, only by turning", () => {
    const { stage, scene, point } = hold();
    stage.fly({ distance: 2 }, 1);
    clock.run(0.3);
    point("pointerdown", 900, 400);
    point("pointercancel", 900, 400);
    clock.run(1);
    expect(scene.last.distance).toBeCloseTo(2);
    stage.fly({ distance: 4 }, 1);
    clock.run(0.4);
    point("pointerdown", 900, 400);
    point("pointermove", 850, 400);
    clock.run(1);
    expect(scene.last.distance).toBeLessThan(3.5);
  });

  it("stops the drift, which comes back softly after six seconds", () => {
    const { stage, point, getAzimuth } = hold();
    stage.setDrift(0.05);
    clock.run(3);
    const first = getAzimuth();
    clock.run(1);
    expect(getAzimuth() - first).toBeCloseTo(0.05, 2);
    point("pointerdown", 900, 400);
    point("pointerup", 900, 400);
    clock.run(1);
    const rest = getAzimuth();
    clock.run(4.5);
    expect(getAzimuth()).toBeCloseTo(rest, 2);
    clock.run(4);
    expect(getAzimuth() - rest).toBeGreaterThan(0.05);
    stage.setDrift(0);
    clock.run(6);
    expect(clock.count()).toBe(0);
  });
});

describe("without motion", () => {
  it("there is one finished picture for every change and nothing in between", () => {
    const { stage } = openStage();
    stage.setMotion({ isStill: false, isCalm: true });
    const [scene, other] = [createScene(), createScene()];
    scene.isBusy = true;
    stage.show(scene, SHOT, LIMITS);
    stage.setDrift(0.05);
    clock.run(1);
    expect(scene.views).toHaveLength(1);
    expect(scene.last).toMatchObject({ isCalm: true, step: 0 });
    expect(clock.count()).toBe(0);
    stage.fly({ distance: 2 });
    clock.run(1);
    expect(scene.views).toHaveLength(2);
    expect(scene.last.distance).toBeCloseTo(2);
    stage.show(other, OTHER, LIMITS, "dive");
    clock.run(1);
    expect(other.views).toHaveLength(1);
    expect(other.last.share).toBe(1);
    expect(scene.views).toHaveLength(2);
  });

  it("a stopped picture keeps its moment, follows a hand and goes on later", () => {
    const { stage, canvas } = openStage();
    const scene = createScene();
    scene.isBusy = true;
    stage.show(scene, SHOT, LIMITS);
    clock.run(0.5);
    const { seconds } = scene.last;
    stage.setMotion({ isStill: true, isCalm: false });
    clock.run(1);
    expect(scene.last).toMatchObject({ seconds, step: 0, isCalm: false });
    expect(clock.count()).toBe(0);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    clock.run(1);
    expect(scene.last).toMatchObject({ seconds, step: 0, isCalm: false });
    expect(Math.atan2(scene.last.eye[0], scene.last.eye[2])).toBeCloseTo(0.42, 2);
    expect(clock.count()).toBe(0);
    stage.setMotion({ isStill: false, isCalm: false });
    clock.run(0.5);
    expect(scene.last.seconds).toBeGreaterThan(seconds + 0.4);
  });

  it("a stopped picture shows the result at once when somebody asks for something else", () => {
    const { stage } = openStage();
    const scene = createScene();
    stage.show(scene, SHOT, LIMITS);
    stage.setMotion({ isStill: true, isCalm: false });
    clock.run(0.1);
    // A report from the background is no wish.
    stage.wake();
    clock.tick();
    expect(scene.last.isCalm).toBe(false);
    document.body.click();
    stage.wake();
    clock.tick();
    expect(scene.last.isCalm).toBe(true);
    stage.setMotion({ isStill: false, isCalm: false });
    clock.tick();
    expect(scene.last.isCalm).toBe(false);
  });

  it("another scene is finished at once while the picture is stopped", () => {
    const { stage } = openStage();
    const scene = createScene();
    stage.show(createScene(), SHOT, LIMITS);
    stage.setMotion({ isStill: true, isCalm: false });
    stage.show(scene, OTHER, LIMITS, "fade");
    clock.run(0.3);
    expect(scene.views).toHaveLength(1);
    expect(scene.last).toMatchObject({ share: 1, isCalm: true });
  });

  it("a dive that somebody stops is over at once", () => {
    const { stage } = openStage();
    const [before, after] = [createScene(), createScene()];
    stage.show(before, SHOT, LIMITS);
    stage.show(after, OTHER, LIMITS, "dive");
    clock.run(0.7);
    stage.setMotion({ isStill: true, isCalm: false });
    const { length } = before.views;
    clock.run(0.2);
    expect(before.views).toHaveLength(length);
    expect(after.last.share).toBe(1);
    expect(after.last.distance).toBeCloseTo(3);
  });
});

describe("a slow device", () => {
  /** What a picture costs, from its quality and the pixels per CSS pixel. */
  function openSlow(getCost: (view: SceneView) => number, onFailure = vi.fn()) {
    vi.stubGlobal("devicePixelRatio", 2);
    const { stage } = openStage(onFailure);
    const scene = createScene((view) => {
      clock.spend(getCost(view));
    });
    scene.isBusy = true;
    stage.show(scene, SHOT, LIMITS);
    return { scene, onFailure };
  }

  /** Draws until so many seconds have passed. A picture that costs more also comes later. */
  function watch(scene: TestScene, seconds: number, getCost: (view: SceneView) => number) {
    let [passed, pictures] = [0, 0];
    while (passed < seconds) {
      clock.tick();
      passed += (FRAME + getCost(scene.last)) / 1000;
      pictures += 1;
    }
    return pictures;
  }

  it("gets a picture that it can draw within one and a half seconds, and nothing freezes", () => {
    const getCost = ({ ratio }: SceneView) => 12 * ratio * ratio;
    const { scene } = openSlow(getCost);
    const pictures = watch(scene, 1.5, getCost);
    expect(getCost(scene.last)).toBeLessThan(14.5);
    // Not one picture was drawn only to measure it.
    expect(scene.views).toHaveLength(pictures);
    const { ratio } = scene.last;
    watch(scene, 2, getCost);
    expect(scene.last.ratio).toBe(ratio);
  });

  it("keeps its picture if something else holds up the page", () => {
    const { scene } = openSlow(() => 3);
    for (let picture = 0; picture < 200; picture += 1) clock.tick(45);
    expect(scene.last.quality).toBe(3);
    // Waiting for the graphics card costs a little, so it is done less and less often.
    expect(card.list("readPixels").length).toBeLessThan(20);
  });

  it("keeps its picture if a single moment was too dear", () => {
    let [picture, cost] = [0, 0];
    const { scene } = openSlow(() => cost);
    for (; picture < 200; picture += 1) {
      cost = picture > 40 && picture < 52 ? 20 : 3;
      clock.tick();
    }
    expect(scene.last.quality).toBe(3);
  });

  it("is told to use the flat pictures only if there is no hope", () => {
    const { onFailure } = openSlow(() => 90);
    for (let picture = 0; picture < 80; picture += 1) clock.tick();
    expect(onFailure).toHaveBeenCalledOnce();
    expect(clock.count()).toBe(0);
  });

  it("starts lower on a phone", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        Object.assign(new EventTarget(), {
          matches: query.includes("coarse"),
          media: query,
        }) as MediaQueryList,
    );
    const { scene } = openSlow(() => 1);
    clock.tick();
    expect(scene.last.quality).toBe(1);
  });
});

describe("the stage in a view", () => {
  let state: SceneStageState | null = null;
  async function openView() {
    vi.resetModules();
    const { useSceneStage } = await import("./useSceneStage");
    function View() {
      const canvasRef = useRef<HTMLCanvasElement>(null);
      const current = useSceneStage(canvasRef);
      state = current;
      return (
        <>
          {current.kind !== "flat" && <canvas aria-hidden data-testid="canvas" ref={canvasRef} />}
          <button
            onClick={() => {
              current.setStill(!current.isStill);
            }}
          >
            {current.isStill ? "Go on" : "Stop"}
          </button>
        </>
      );
    }
    const view = render(<View />);
    await act(async () => {
      await Promise.resolve();
    });
    return { ...view, View };
  }

  it("is there after the first moment and goes with the view", async () => {
    const { unmount } = await openView();
    expect(state).toMatchObject({ kind: "film", isCalm: false, isStill: false });
    expect(screen.getByTestId("canvas")).not.toHaveAttribute("aria-hidden");
    unmount();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("hears at once that nobody wants motion, and that somebody has stopped it", async () => {
    preferStillness();
    await openView();
    expect(state?.isCalm).toBe(true);
    const scene = createScene();
    scene.isBusy = true;
    state?.stage?.show(scene, SHOT, LIMITS);
    clock.run(0.5);
    expect(scene.views).toHaveLength(1);
    act(() => {
      screen.getByRole("button", { name: "Stop" }).click();
    });
    expect(state?.isStill).toBe(true);
  });

  it("is flat without a graphics card, and still is on the next visit", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { View, unmount } = await openView();
    expect(state).toMatchObject({ kind: "flat", stage: null });
    expect(screen.queryByTestId("canvas")).toBeNull();
    unmount();
    render(<View />);
    expect(state).toMatchObject({ kind: "flat" });
  });

  it("begins again when the browser brings a lost graphics card back", async () => {
    let isLost = false;
    card = createGraphicsCard({ isContextLost: () => isLost });
    await openView();
    const first = state?.stage;
    const canvas = screen.getByTestId("canvas");
    isLost = true;
    act(() => {
      canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    expect(state).toMatchObject({ kind: "loading", stage: null });
    isLost = false;
    act(() => {
      canvas.dispatchEvent(new Event("webglcontextrestored"));
    });
    expect(state?.kind).toBe("film");
    expect(state?.stage).not.toBe(first);
  });

  it("gives up if the graphics card does not come back", async () => {
    card = createGraphicsCard({ isContextLost: () => true, getProgramParameter: () => true });
    await openView();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    act(() => {
      screen
        .getByTestId("canvas")
        .dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    expect(state?.kind).toBe("loading");
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    vi.useRealTimers();
    expect(state).toMatchObject({ kind: "flat", stage: null });
  });
});
