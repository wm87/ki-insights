/** Space around the plot in pixels. The left side depends on the labels. */
export const MARGIN = { top: 16, right: 16, bottom: 28 } as const;

export type Scale = (value: number) => number;

export function createScale(
  [from, to]: readonly [number, number],
  [start, end]: readonly [number, number],
): Scale {
  return (value) => start + ((value - from) / (to - from)) * (end - start);
}

/** Whole years for an axis, as many as fit. The steps are always round. */
export function getYearTicks(from: number, to: number, maximum: number): readonly number[] {
  const step = [1, 2, 5, 10, 20, 50].find((size) => (to - from) / size <= maximum) ?? 100;
  const first = Math.ceil(from / step) * step;
  return Array.from(
    { length: Math.floor((to - first) / step) + 1 },
    (_, index) => first + index * step,
  );
}
