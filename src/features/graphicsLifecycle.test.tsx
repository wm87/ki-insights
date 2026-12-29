import { fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { stubContexts } from "../test/contexts";
import { createGraphicsCard } from "../test/graphicsCard";
import { createRobotRenderer } from "./robot/robotRenderer";
import { createGlobeRenderer } from "./network/globeRenderer";
import { createProgram } from "../lib/webgl";

it.each([
  ["robot", createRobotRenderer],
  ["globe", createGlobeRenderer],
] as const)("releases all programs after a partial link failure on the %s", (_, create) => {
  let linked = 0;
  const card = createGraphicsCard({ getProgramParameter: () => ++linked !== 2 });
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "getContext").mockReturnValue(card.gl);
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(create(canvas)).toBeNull();
  expect(error).toHaveBeenCalledOnce();
  expect(card.getLeftovers()).toEqual([]);
});

it("cleans up after missing canvas painters or a lost context", () => {
  const canvas = document.createElement("canvas");
  const card = createGraphicsCard();
  vi.spyOn(canvas, "getContext").mockReturnValue(card.gl);
  expect(createRobotRenderer(canvas)).toBeNull();
  expect(card.getLeftovers()).toEqual([]);
  const lost = createGraphicsCard({
    getProgramParameter: () => false,
    isContextLost: () => true,
    createShader: () => null,
  });
  expect(createProgram(lost.gl, "", "")).toBeNull();
  expect(lost.getLeftovers()).toEqual([]);
});
import { GlobeStage } from "./network/globeStage";
import { RobotStage } from "./robot/robotStage";

function device() {
  const { calls } = stubContexts(400);
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 400));
  let visible: (entries: { isIntersecting: boolean }[]) => void;
  let resize: () => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(fn: typeof visible) {
        visible = fn;
      }
      observe() {
        visible([{ isIntersecting: true }]);
      }
      disconnect = disconnect;
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: () => void) {
        resize = fn;
      }
      observe() {
        resize();
      }
      disconnect = disconnect;
    },
  );
  vi.stubGlobal("devicePixelRatio", 2);
  let tick = 0;
  vi.spyOn(performance, "now").mockImplementation(() => {
    tick += 80;
    return tick;
  });
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    frames.set(++id, fn);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (key: number) => frames.delete(key));
  const advance = (times: number) => {
    for (let i = 0; i < times; i += 1) {
      const todo = [...frames.values()];
      frames.clear();
      tick += 380;
      for (const fn of todo) fn(tick);
    }
  };
  return {
    canvas,
    advance,
    frames,
    calls,
    disconnect,
    resize: () => {
      resize();
    },
    visibility: (value?: boolean) => {
      visible(value === undefined ? [] : [{ isIntersecting: value }]);
    },
  };
}

it("pauses an offscreen robot and falls back only after exhausting pixel reductions", () => {
  const deviceState = device();
  const { canvas, advance, frames, calls, disconnect, resize, visibility } = deviceState;
  const slow = vi.fn();
  const robot = RobotStage.create(canvas, slow);
  if (!robot) throw new Error("Missing robot");
  const state = { mood: "idle", picture: null, isStill: true, isDark: false } as const;
  robot.update(state);
  const count = calls.get("drawArrays") ?? 0;
  fireEvent.pointerMove(window, { clientX: 300, clientY: 20 });
  expect(calls.get("drawArrays")).toBeGreaterThan(count);
  robot.update({ ...state, isStill: false });
  fireEvent.pointerMove(window, { clientX: 100, clientY: 20 });
  visibility(false);
  advance(2);
  expect(frames.size).toBe(0);
  visibility();
  resize();
  const width = canvas.width;
  advance(4);
  expect(canvas.width).toBeLessThan(width);
  expect(slow).not.toHaveBeenCalled();
  advance(20);
  expect(slow).toHaveBeenCalled();
  robot.dispose();
  robot.release();
  expect(disconnect).toHaveBeenCalledTimes(2);
  expect(frames.size).toBe(0);
});

it("resizes the globe after long frames and stops watching a disposed canvas", () => {
  const { canvas, advance, visibility, resize, disconnect, frames } = device();
  const events = { onTouch: vi.fn(), onHover: vi.fn(), onChoose: vi.fn(), onZoom: vi.fn() };
  const globe = GlobeStage.create(canvas, document.createElement("canvas"), events);
  if (!globe) throw new Error("Missing globe");
  globe.update({ owner: null, chosen: null, isStill: false, prefersStillness: false });
  visibility(false);
  advance(2);
  expect(frames.size).toBe(0);
  visibility();
  resize();
  const width = canvas.width;
  advance(24);
  expect(canvas.width).toBeLessThan(width);
  globe.dispose();
  globe.zoomBy(1.05);
  expect(frames.size).toBe(0);
  expect(disconnect).toHaveBeenCalledTimes(2);
});
