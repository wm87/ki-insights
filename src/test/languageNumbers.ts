import type { NetId } from "../domain/language/nets";

/** The shipped files as part of the tests, because these have no server to ask. */
const FILES = import.meta.glob<string>("../data/language/*.bin", {
  query: "?url&inline",
  import: "default",
});

/** The numbers of a machine, exactly as a visitor's device receives them. */
export async function fetchNumbers(id: NetId): Promise<ArrayBuffer> {
  const name = id === "thinkingRewarded" ? "thinking-rewarded" : id;
  const file = await FILES[`../data/language/${name}.bin`]?.();
  if (file === undefined) throw new Error(`No numbers for ${id}`);
  const text = atob(file.slice(file.indexOf(",") + 1));
  return Uint8Array.from(text, (sign) => sign.charCodeAt(0)).buffer;
}
