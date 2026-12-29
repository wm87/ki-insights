import { vi } from "vitest";

interface ContextNotes {
  /** How often each function was called. */
  readonly calls: Map<string, number>;
  readonly texts: Set<string>;
}

/**
 * A stand-in for the drawing contexts that jsdom does not have. It accepts every call. Constants
 * are numbers, everything else is a function.
 */
export function stubContexts(width: number, height = width): ContextNotes {
  const notes: ContextNotes = { calls: new Map(), texts: new Set() };
  const answers: Record<string, (first: unknown) => unknown> = {
    measureText: (text) => ({ width: String(text).length * 7 }),
    getParameter: () => 1024,
    getAttribLocation: () => 0,
  };
  const createContext = (canvas: HTMLCanvasElement) =>
    new Proxy(
      {},
      {
        get: (_, name: string) => {
          if (name === "canvas") return canvas;
          if (name === name.toUpperCase()) return name.length;
          return (...parameters: unknown[]) => {
            notes.calls.set(name, (notes.calls.get(name) ?? 0) + 1);
            if (name === "fillText") notes.texts.add(String(parameters[0]));
            if (name.endsWith("Gradient")) return { addColorStop: () => undefined };
            return answers[name]?.(parameters[0]) ?? {};
          };
        },
        set: () => true,
      },
    );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return createContext(this) as unknown as null;
  });
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(height);
  return notes;
}
