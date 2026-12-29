import atlasUrl from "world-atlas/countries-50m.json?url";
import type atlas from "world-atlas/countries-50m.json";

type Atlas = typeof atlas;

async function download(): Promise<Atlas> {
  if (import.meta.env.DEV) return (await import("world-atlas/countries-50m.json")).default;
  const response = await fetch(atlasUrl);
  if (!response.ok || !response.body) throw new Error(`Atlas HTTP ${response.status}`);
  const data = response.body.pipeThrough(new DecompressionStream("gzip"));
  return (await new Response(data).json()) as Atlas;
}

let pending: Promise<Atlas> | undefined;

/** Both globes share the same download and geometry. A later visit can retry after going offline. */
export function loadFineWorld(): Promise<Atlas> {
  pending ??= download().catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
