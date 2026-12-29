import { describe, expect, it } from "vitest";
import type { LonLat } from "../../domain/network";
import { GlobeMotion, MAX_ZOOM } from "./globeMotion";
import { aim, locate } from "./sphere";

const FOCUS: LonLat = [-32, 24];
const read = (motion: GlobeMotion, x: number, y: number) =>
  locate(motion.focus, x / motion.zoom, y / motion.zoom) ?? [NaN, NaN];
const expectPlace = (actual: LonLat, expected: LonLat) => {
  expect(actual[0]).toBeCloseTo(expected[0], 4);
  expect(actual[1]).toBeCloseTo(expected[1], 4);
};
/** Moves in small steps, 10 ms each. Returns the time of the last one. */
function pull(motion: GlobeMotion, from: LonLat, to: LonLat, steps = 12): number {
  motion.grab({ x: from[0], y: from[1] }, 0);
  for (let step = 1; step <= steps; step += 1) {
    const share = step / steps;
    motion.drag(
      { x: from[0] + (to[0] - from[0]) * share, y: from[1] + (to[1] - from[1]) * share },
      step * 10,
    );
  }
  return steps * 10;
}

describe("places and points of the picture", () => {
  it("belong together in both directions", () => {
    expectPlace(locate(FOCUS, 0, 0) ?? [0, 0], FOCUS);
    for (const [x, y] of [
      [0.4, 0.3],
      [-0.6, 0.1],
      [0.2, -0.7],
    ] as const) {
      const place = locate(FOCUS, x, y);
      expect(place).not.toBeNull();
      expectPlace(aim(place ?? [0, 0], x, y) ?? [0, 0], FOCUS);
    }
  });

  it("have no answer beside the globe and next to the poles", () => {
    expect(locate(FOCUS, 0.9, 0.9)).toBeNull();
    expect(aim([0, 89], 0.5, 0)).toBeNull();
    expect(aim([0, 0], 0, 1)).toBeNull();
  });
});

describe("a hand on the globe", () => {
  it.each([1, 4])("keeps the place under the finger at zoom %i", (zoom) => {
    const motion = new GlobeMotion(FOCUS);
    motion.setZoom(zoom);
    const grabbed = read(motion, 0.1, 0.2);
    pull(motion, [0.1, 0.2], [-0.5, -0.35]);
    expectPlace(read(motion, -0.5, -0.35), grabbed);
  });

  it("turns all the way round and up to the poles, but not over them", () => {
    const motion = new GlobeMotion(FOCUS);
    for (let turn = 0; turn < 6; turn += 1) pull(motion, [0.8, 0], [-0.8, 0]);
    expect(motion.longitude - FOCUS[0]).toBeGreaterThan(360);
    for (let turn = 0; turn < 4; turn += 1) pull(motion, [0, 0.8], [0, -0.8]);
    expect(motion.latitude).toBeGreaterThan(80);
    expect(motion.latitude).toBeLessThanOrEqual(84);
  });

  it("also rolls it from beside the globe", () => {
    const motion = new GlobeMotion(FOCUS);
    pull(motion, [1.2, 0.4], [0.95, 0.4]);
    expect(motion.longitude).toBeGreaterThan(FOCUS[0] + 10);
  });

  it("lets it swing on after a push, but not after a rest", () => {
    const pushed = new GlobeMotion(FOCUS);
    pushed.release(pull(pushed, [0.3, 0], [-0.3, 0]) + 5);
    const start = pushed.longitude;
    pushed.step(0.1, false);
    expect(pushed.longitude).toBeGreaterThan(start + 5);
    expect(pushed.isMoving).toBe(true);
    for (let step = 0; step < 100; step += 1) pushed.step(0.05, false);
    expect(pushed.isMoving).toBe(false);

    const rested = new GlobeMotion(FOCUS);
    rested.release(pull(rested, [0.3, 0], [-0.3, 0]) + 400);
    expect(rested.isMoving).toBe(false);
  });
});

describe("zooming", () => {
  it("keeps the place under the pointer", () => {
    const motion = new GlobeMotion(FOCUS);
    const place = read(motion, 0.4, -0.3);
    expect(motion.zoomBy(3, { x: 0.4, y: -0.3 })).toBe(true);
    for (let step = 0; step < 90; step += 1) motion.step(1 / 60, true);
    expect(motion.zoom).toBe(3);
    expectPlace(read(motion, 0.4, -0.3), place);
  });

  it("has an end in both directions", () => {
    const motion = new GlobeMotion(FOCUS);
    expect(motion.zoomBy(0.5)).toBe(false);
    motion.zoomBy(100);
    motion.settle();
    expect(motion.zoom).toBe(MAX_ZOOM);
    expect(motion.zoomBy(2)).toBe(false);
  });
});

describe("left alone", () => {
  it("the globe turns, unless somebody looks closely", () => {
    const motion = new GlobeMotion(FOCUS);
    motion.step(1, false);
    expect(motion.longitude).toBe(FOCUS[0]);
    motion.step(1, true);
    expect(motion.longitude).toBeLessThan(FOCUS[0]);
    motion.setZoom(3);
    for (let step = 0; step < 100; step += 1) motion.step(0.05, true);
    const { longitude } = motion;
    motion.step(1, true);
    expect(motion.longitude).toBeCloseTo(longitude, 2);
  });

  it("it flies the short way, and at once where motion is unwanted", () => {
    const flying = new GlobeMotion([170, 0]);
    flying.flyTo([-170, 30], 2);
    flying.step(0.3, false);
    expect(flying.longitude).toBeGreaterThan(170);
    for (let step = 0; step < 60; step += 1) flying.step(0.05, false);
    expect(flying.focus).toEqual([190, 30]);
    expect(flying.zoom).toBe(2);

    const still = new GlobeMotion([170, 0]);
    still.flyTo([-170, 30], 2);
    still.settle();
    expect(still.focus).toEqual([190, 30]);
  });
});
