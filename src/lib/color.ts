export type ColorStops = readonly [string, string, ...string[]];

function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 0xff, value & 0xff];
}

/** Blends evenly spaced stops the way a CSS `linear-gradient` does, so legends match the marks. */
export function interpolateStops(stops: ColorStops, position: number): string {
  const scaled = Math.min(1, Math.max(0, position)) * (stops.length - 1);
  const lower = Math.min(stops.length - 2, Math.floor(scaled));
  const start = channels(stops[lower] ?? stops[0]);
  const end = channels(stops[lower + 1] ?? stops[1]);
  const mixed = start.map((channel, index) =>
    Math.round(channel + ((end[index] ?? channel) - channel) * (scaled - lower)),
  );
  return `rgb(${mixed.join(" ")})`;
}

export function toGradient(stops: ColorStops): string {
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}
