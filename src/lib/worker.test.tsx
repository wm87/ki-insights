import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const started: unknown[][] = [];

beforeEach(() => {
  started.length = 0;
  vi.resetModules();
  vi.stubGlobal(
    "Worker",
    vi.fn(function (...parameters: unknown[]) {
      started.push(parameters);
    }),
  );
});

afterEach(() => {
  Reflect.deleteProperty(window, "trustedTypes");
});

describe("starting a worker", () => {
  it("hands over the address as a module", async () => {
    const { startWorker } = await import("./worker");
    expect(startWorker("/assets/trainer.js", "training")).not.toBeNull();
    expect(started).toEqual([["/assets/trainer.js", { type: "module", name: "training" }]]);
  });

  it("lets a policy approve the address where the browser demands it", async () => {
    const createPolicy = vi.fn(
      (_: string, rules: { createScriptURL: (address: string) => string }) => ({
        createScriptURL: (address: string) => ({ trusted: rules.createScriptURL(address) }),
      }),
    );
    Object.defineProperty(window, "trustedTypes", { value: { createPolicy }, configurable: true });
    const { startWorker } = await import("./worker");
    startWorker("/assets/trainer.js", "first");
    startWorker("/assets/trainer.js", "second");
    expect(createPolicy).toHaveBeenCalledTimes(1);
    expect(started[0]?.[0]).toEqual({ trusted: "/assets/trainer.js" });
  });

  it("never starts code from another host", async () => {
    const { startWorker } = await import("./worker");
    expect(startWorker("https://example.com/trainer.js", "training")).toBeNull();
    expect(started).toEqual([]);
  });

  it("says so if the browser has no workers", async () => {
    vi.stubGlobal("Worker", undefined);
    const { startWorker } = await import("./worker");
    expect(startWorker("/assets/trainer.js", "training")).toBeNull();
  });
});
