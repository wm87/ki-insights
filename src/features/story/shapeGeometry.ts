export type Point = readonly [x: number, y: number];

const STEPS_PER_PART = 8;

/** Rounds the corners between the given points (Catmull-Rom). */
export function smoothOutline(points: readonly Point[]): readonly Point[] {
  const at = (index: number): Point =>
    points[Math.min(points.length - 1, Math.max(0, index))] ?? [0, 0];
  return points.slice(1).flatMap((_, part) => {
    const [a, b, c, d] = [at(part - 1), at(part), at(part + 1), at(part + 2)];
    return Array.from({ length: STEPS_PER_PART }, (__, step): Point => {
      const t = step / STEPS_PER_PART;
      const blend = (axis: 0 | 1) =>
        0.5 *
        (2 * b[axis] +
          (c[axis] - a[axis]) * t +
          (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t ** 2 +
          (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t ** 3);
      return [blend(0), blend(1)];
    });
  });
}

export function isInside(outline: readonly Point[], [x, y]: Point): boolean {
  let result = false;
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline[(index + 1) % outline.length] ?? [ax, ay];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) result = !result;
  });
  return result;
}

/** Repeatable noise between 0 and 1. The picture is the same for everybody. */
export function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43_758.5453;
  return value - Math.floor(value);
}

/** Points at equal distances along the outline. */
export function followOutline(outline: readonly Point[], count: number): readonly Point[] {
  const lengths = [0];
  outline.slice(1).forEach(([x, y], index) => {
    const [px, py] = outline[index] ?? [x, y];
    lengths.push((lengths[index] ?? 0) + Math.hypot(x - px, y - py));
  });
  const total = lengths.at(-1) ?? 0;
  return Array.from({ length: count }, (_, index): Point => {
    const target = (index / Math.max(1, count - 1)) * total;
    const part = Math.max(
      1,
      lengths.findIndex((length) => length >= target),
    );
    const [from, to] = [lengths[part - 1] ?? 0, lengths[part] ?? total];
    const [ax, ay] = outline[part - 1] ?? [0, 0];
    const [bx, by] = outline[part] ?? [ax, ay];
    const share = to > from ? (target - from) / (to - from) : 0;
    return [ax + (bx - ax) * share, ay + (by - ay) * share];
  });
}

/** A slightly shaken honeycomb pattern inside an outline that fits into the unit square. */
function fillWithSpacing(outline: readonly Point[], spacing: number): readonly Point[] {
  const points: Point[] = [];
  const rowHeight = spacing * Math.sin(Math.PI / 3);
  for (let row = 0; row * rowHeight < 1; row += 1) {
    for (let column = 0; column * spacing < 1; column += 1) {
      const seed = row * 97 + column;
      const point: Point = [
        (column + (row % 2) / 2 + (noise(seed) - 0.5) * 0.5) * spacing - 0.5,
        (row + (noise(seed + 0.5) - 0.5) * 0.5) * rowHeight - 0.5,
      ];
      if (isInside(outline, point)) points.push(point);
    }
  }
  return points;
}

function getArea(outline: readonly Point[]): number {
  const doubled = outline.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = outline[(index + 1) % outline.length] ?? [x, y];
    return sum + x * nextY - nextX * y;
  }, 0);
  return Math.abs(doubled) / 2;
}

/** Exactly `count` evenly spread points inside an outline around the origin. */
export function fillOutline(outline: readonly Point[], count: number): readonly Point[] {
  let points: readonly Point[] = [];
  // Starts with the spacing that fills the area, and tightens it until there is room for all.
  const area = getArea(outline);
  const start = Math.sqrt(area / (count * Math.sin(Math.PI / 3)));
  for (let spacing = start; points.length < count; spacing *= 0.99) {
    points = fillWithSpacing(outline, spacing);
  }
  const surplus = points.length - count;
  // Leaves out points evenly instead of cutting off one side.
  return points.filter(
    (_, index) =>
      Math.floor((index * surplus) / points.length) ===
      Math.floor(((index + 1) * surplus) / points.length),
  );
}

/** Pairs of neighbours, for the fine lines between the lights. */
export function connectNeighbours(
  points: readonly Point[],
  reach: number,
): readonly (readonly [Point, Point])[] {
  const pairs: (readonly [Point, Point])[] = [];
  points.forEach((point, index) => {
    const [x, y] = point;
    let nearest: Point | undefined;
    let shortest = reach;
    for (let other = 0; other < index; other += 1) {
      const candidate = points[other];
      if (!candidate) continue;
      const distance = Math.hypot(x - candidate[0], y - candidate[1]);
      if (distance < shortest) {
        shortest = distance;
        nearest = candidate;
      }
    }
    if (nearest) pairs.push([point, nearest]);
  });
  return pairs;
}
