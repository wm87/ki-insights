import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPaceMeter } from "./pace";

let now = 0;

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

/** Feeds pictures until there is an answer. `cost` is what the device needs for one of them. */
function measure(step: number, cost: number) {
  const draw = vi.fn(() => {
    now += cost * 1000;
  });
  const meter = createPaceMeter(draw);
  for (let count = 1; count < 200; count += 1) {
    const pace = meter(step);
    if (pace) return { pace, count, probes: draw.mock.calls.length };
  }
  throw new Error("There was no answer.");
}

describe("the pace of a device", () => {
  it("is not questioned while pictures come regularly", () => {
    expect(measure(1 / 60, 0.5)).toEqual({ pace: "smooth", count: 45, probes: 0 });
  });

  it("is slow or useless if a picture really takes that long, and this shows soon", () => {
    expect(measure(1 / 25, 0.035).pace).toBe("slow");
    const { pace, count } = measure(1 / 3, 0.3);
    expect(pace).toBe("useless");
    expect(count).toBeLessThan(6);
  });

  it("is fine if only the page is hidden or the computer busy with something else", () => {
    // One picture a second, but each of them is ready at once.
    expect(measure(1, 0.004)).toMatchObject({ pace: "smooth", probes: 3 });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    expect(measure(1, 0.3)).toMatchObject({ pace: "smooth", probes: 0 });
  });
});
