import { geoInterpolate } from "d3-geo";
import { getLength, type LonLat } from "../../domain/network";

/** Points on the unit sphere, three numbers each. */
export type Points = Float32Array;

const KILOMETRES_PER_SAMPLE = 40;
/** Neighbours on each side that take part when a corner is rounded. */
const SMOOTHING = 7;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

export function toPoint([longitude, latitude]: LonLat): readonly [number, number, number] {
  const [lambda, phi] = [toRadians(longitude), toRadians(latitude)];
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

/** A line over the globe through all places, without corners. */
export function createCurve(route: readonly LonLat[]): Points {
  const places = route.slice(1).flatMap((to, index) => {
    const from = route[index] ?? to;
    const count = Math.max(2, Math.ceil(getLength([from, to]) / KILOMETRES_PER_SAMPLE));
    const move = geoInterpolate([...from], [...to]);
    return Array.from({ length: count }, (_, step): LonLat => {
      const [longitude, latitude] = move(step / count);
      return [longitude, latitude];
    });
  });
  const points = [...places, route.at(-1) ?? [0, 0]].map(toPoint);
  const curve = new Float32Array(points.length * 3);
  points.forEach((_, index) => {
    // Fewer neighbours towards the ends, so that these stay where they are.
    const reach = Math.min(SMOOTHING, index, points.length - 1 - index);
    const sum = [0, 0, 0];
    for (let other = index - reach; other <= index + reach; other += 1) {
      const point = points[other] ?? [0, 0, 0];
      const weight = reach + 1 - Math.abs(other - index);
      for (const axis of [0, 1, 2] as const) sum[axis] = (sum[axis] ?? 0) + point[axis] * weight;
    }
    const length = Math.hypot(...sum) || 1;
    curve.set(
      sum.map((value) => value / length),
      index * 3,
    );
  });
  return curve;
}

/**
 * The place at a point of the picture, or `null` beside the globe. The point is measured from the
 * middle of the globe in units of its radius, to the right and upwards.
 */
export function locate([longitude, latitude]: LonLat, x: number, y: number): LonLat | null {
  const depth = Math.sqrt(1 - x * x - y * y);
  if (!(depth > 0)) return null;
  const phi = toRadians(latitude);
  const north = y * Math.sin(phi) * -1 + depth * Math.cos(phi);
  return [
    longitude + toDegrees(Math.atan2(x, north)),
    toDegrees(Math.asin(Math.min(1, Math.max(-1, y * Math.cos(phi) + depth * Math.sin(phi))))),
  ];
}

/**
 * Where to look, so that a place appears at this point of the picture. North stays at the top, so
 * there is not always an answer: places near the poles never get far to the side.
 */
export function aim([longitude, latitude]: LonLat, x: number, y: number): LonLat | null {
  const phi = toRadians(latitude);
  const side = x / Math.cos(phi);
  if (!(Math.abs(side) < 0.97)) return null;
  const turn = Math.asin(side);
  const [up, front] = [Math.sin(phi), Math.cos(phi) * Math.cos(turn)];
  const reach = y / Math.hypot(up, front);
  if (!(Math.abs(reach) < 0.99)) return null;
  return [
    longitude - toDegrees(turn),
    // Of the two solutions the one that puts the place on the near side.
    toDegrees(Math.acos(reach) - Math.atan2(front, up)),
  ];
}

/** Looks at the globe from far away. The result is in fields, because it is needed so often. */
export class SphereCamera {
  x = 0;
  y = 0;
  /** Towards the viewer, negative on the far side. */
  depth = 0;
  /** To the right, upwards and towards the viewer, three numbers each. */
  readonly axes = new Float32Array(9);

  lookAt([longitude, latitude]: LonLat): void {
    const [lambda, phi] = [toRadians(longitude), toRadians(latitude)];
    const [sinLambda, cosLambda] = [Math.sin(lambda), Math.cos(lambda)];
    const [sinPhi, cosPhi] = [Math.sin(phi), Math.cos(phi)];
    this.axes.set([
      ...[-sinLambda, cosLambda, 0],
      ...[-sinPhi * cosLambda, -sinPhi * sinLambda, cosPhi],
      ...[cosPhi * cosLambda, cosPhi * sinLambda, sinPhi],
    ]);
  }

  project(points: Points, offset: number): void {
    const { axes } = this;
    const [px, py, pz] = [points[offset] ?? 0, points[offset + 1] ?? 0, points[offset + 2] ?? 0];
    this.x = (axes[0] ?? 0) * px + (axes[1] ?? 0) * py;
    this.y = (axes[3] ?? 0) * px + (axes[4] ?? 0) * py + (axes[5] ?? 0) * pz;
    this.depth = (axes[6] ?? 0) * px + (axes[7] ?? 0) * py + (axes[8] ?? 0) * pz;
  }
}
