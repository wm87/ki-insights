import { afterEach, describe, expect, it, vi } from "vitest";
import { blend } from "./blend";

/** jsdom has no transitions. This one changes the page and is then skipped, like by a quick click. */
function stubTransitions() {
  const startViewTransition = vi.fn((change: () => void) => {
    change();
    return { ready: Promise.reject(new Error("skipped")) };
  });
  Object.assign(document, { startViewTransition });
  return startViewTransition;
}

const never = () => new Promise<never>(() => undefined);

describe("blending", () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("changes the page at once where the browser cannot blend", () => {
    const change = vi.fn();
    blend(change, never);
    expect(change).toHaveBeenCalledOnce();
  });

  it("changes the page at once for somebody who prefers stillness", () => {
    const startViewTransition = stubTransitions();
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    const change = vi.fn();
    blend(change, never);
    expect(change).toHaveBeenCalledOnce();
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  it("needs no preparation", () => {
    const startViewTransition = stubTransitions();
    const change = vi.fn();
    blend(change);
    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(change).toHaveBeenCalledOnce();
  });

  it("waits until the next picture is ready", async () => {
    vi.useFakeTimers();
    stubTransitions();
    const change = vi.fn();
    blend(change, () => new Promise((resolve) => setTimeout(resolve, 80)));
    await vi.advanceTimersByTimeAsync(70);
    expect(change).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(change).toHaveBeenCalledOnce();
  });

  it("does not wait for long, and not at all for what has failed", async () => {
    vi.useFakeTimers();
    stubTransitions();
    const slow = vi.fn();
    const broken = vi.fn();
    blend(slow, never);
    blend(broken, () => Promise.reject(new Error("404")));
    await vi.advanceTimersByTimeAsync(0);
    expect(broken).toHaveBeenCalledOnce();
    expect(slow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(slow).toHaveBeenCalledOnce();
  });
});
