import { beforeEach, expect, it, vi } from "vitest";
import { reloadIfOutdated } from "./reloadIfOutdated";

const failure = new TypeError("Failed to fetch dynamically imported module");
const loadMissingChunk = reloadIfOutdated(() => Promise.reject(failure));

it("keeps the original error without a version and avoids a network request", async () => {
  document.head.innerHTML = "";
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(loadMissingChunk()).rejects.toBe(failure);
  expect(fetch).not.toHaveBeenCalled();
});

it("reloads once and keeps the view pending if a deployment has replaced its script", async () => {
  const reload = vi.fn();
  vi.stubGlobal("window", {
    history: window.history,
    location: { pathname: "/ki-insights/", reload },
  });
  vi.stubGlobal("fetch", () =>
    Promise.resolve(new Response('<script type="module" src="./new.js"></script>')),
  );
  const settled = vi.fn();
  void loadMissingChunk().then(settled, settled);
  await vi.waitFor(() => {
    expect(reload).toHaveBeenCalledOnce();
  });
  expect(settled).not.toHaveBeenCalled();
});

beforeEach(() => {
  document.head.innerHTML = '<script type="module" src="./assets/index-new.js"></script>';
});

it("hands over what was loaded without asking for the version", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(reloadIfOutdated(() => Promise.resolve("view"))()).resolves.toBe("view");
  expect(fetch).not.toHaveBeenCalled();
});

it("reports the failure if the page is up to date, because a reload would not help", async () => {
  const page = '<script type="module" src="./assets/index-new.js"></script>';
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(page)));
  await expect(loadMissingChunk()).rejects.toBe(failure);
});

it.each([
  ["offline", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["during an outage", () => Promise.resolve(new Response("", { status: 503 }))],
])("keeps the page %s, where a reload would lose it", async (_, fetch) => {
  vi.stubGlobal("fetch", fetch);
  await expect(loadMissingChunk()).rejects.toBe(failure);
});
