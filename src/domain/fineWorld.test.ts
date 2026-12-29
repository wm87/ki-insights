import { afterEach, expect, it, vi } from "vitest";
import { loadFineWorld } from "./fineWorld";

afterEach(() => vi.unstubAllEnvs());

it("retries missing or damaged map data and shares a single successful download across globes", async () => {
  vi.stubEnv("DEV", false);
  const data = { type: "Topology", objects: { countries: { geometries: [] } }, arcs: [] };
  const compressed = new Blob([JSON.stringify(data)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const fetchAtlas = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null))
    .mockResolvedValueOnce(new Response("truncated"))
    .mockResolvedValueOnce(new Response(compressed));
  vi.stubGlobal("fetch", fetchAtlas);
  await expect(loadFineWorld()).rejects.toThrow("503");
  await expect(loadFineWorld()).rejects.toThrow("200");
  await expect(loadFineWorld()).rejects.toThrow();
  const first = loadFineWorld();
  expect(loadFineWorld()).toBe(first);
  await expect(first).resolves.toEqual(data);
  expect(loadFineWorld()).toBe(first);
  expect(fetchAtlas).toHaveBeenCalledTimes(4);
});
