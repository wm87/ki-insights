import { fillOutline, followOutline, smoothOutline, type Point } from "./shapeGeometry";

/** A head in profile, looking to the left. One unit is its height, the origin its middle. */
const PROFILE: readonly Point[] = [
  [0.405, 1.0],
  [0.4, 0.94],
  [0.385, 0.885],
  [0.33, 0.862],
  [0.262, 0.855],
  [0.205, 0.835],
  [0.18, 0.795],
  [0.183, 0.755],
  [0.193, 0.728],
  [0.168, 0.708],
  [0.166, 0.686],
  [0.186, 0.668],
  [0.157, 0.65],
  [0.158, 0.625],
  [0.176, 0.6],
  [0.145, 0.588],
  [0.098, 0.572],
  [0.092, 0.548],
  [0.118, 0.5],
  [0.148, 0.445],
  [0.163, 0.405],
  [0.15, 0.368],
  [0.146, 0.31],
  [0.163, 0.235],
  [0.207, 0.155],
  [0.28, 0.085],
  [0.38, 0.035],
  [0.5, 0.018],
  [0.62, 0.032],
  [0.73, 0.08],
  [0.818, 0.16],
  [0.868, 0.26],
  [0.88, 0.365],
  [0.862, 0.465],
  [0.82, 0.555],
  [0.775, 0.64],
  [0.752, 0.73],
  [0.752, 0.82],
  [0.772, 0.905],
  [0.812, 1.0],
];
const PROFILE_MIDDLE: Point = [0.49, 0.5];
/** Where the oldest models gather: roughly the middle of the brain. */
const CORE: Point = [0.05, -0.2];

/** The right half of a standing person, from the top of the head down and back up between the legs. */
const HALF_BODY: readonly Point[] = [
  [0, 0],
  [0.036, 0.007],
  [0.058, 0.038],
  [0.058, 0.075],
  [0.044, 0.112],
  [0.029, 0.132],
  [0.034, 0.157],
  [0.078, 0.171],
  [0.119, 0.186],
  [0.141, 0.217],
  [0.158, 0.285],
  [0.179, 0.365],
  [0.199, 0.44],
  [0.21, 0.487],
  [0.203, 0.513],
  [0.185, 0.504],
  [0.171, 0.452],
  [0.147, 0.37],
  [0.121, 0.29],
  [0.108, 0.262],
  [0.1, 0.32],
  [0.091, 0.386],
  [0.098, 0.45],
  [0.108, 0.52],
  [0.104, 0.61],
  [0.09, 0.71],
  [0.088, 0.78],
  [0.072, 0.88],
  [0.064, 0.945],
  [0.08, 0.982],
  [0.074, 0.996],
  [0.031, 0.994],
  [0.024, 0.95],
  [0.027, 0.86],
  [0.02, 0.73],
  [0.012, 0.61],
  [0, 0.512],
];

const move = (points: readonly Point[], [dx, dy]: Point) =>
  points.map(([x, y]): Point => [x - dx, y - dy]);

export const FACE_OUTLINE = move(smoothOutline(PROFILE), PROFILE_MIDDLE);

const rightHalf = move(smoothOutline(HALF_BODY), [0, 0.5]);
export const BODY_OUTLINE: readonly Point[] = [
  ...rightHalf,
  ...rightHalf.toReversed().map(([x, y]): Point => [-x, y]),
];

const OUTLINE_SHARE = 0.3;

/**
 * One place in the face for each of `count` lights. The first ones lie in the middle of the brain,
 * later ones further out, and the last ones form the outline.
 */
export function createFace(count: number): readonly Point[] {
  const outlineCount = Math.round(count * OUTLINE_SHARE);
  const fromCore = ([x, y]: Point) => Math.hypot(x - CORE[0], y - CORE[1]);
  return [
    ...fillOutline(FACE_OUTLINE, count - outlineCount).toSorted(
      (a, b) => fromCore(a) - fromCore(b),
    ),
    ...followOutline(FACE_OUTLINE, outlineCount),
  ];
}

const BODY_OUTLINE_COUNT = 210;
const BODY_INSIDE_COUNT = 230;

/** A person made of lights, like the face at the end of the journey. */
export function createBody(): readonly Point[] {
  return [
    ...followOutline(BODY_OUTLINE, BODY_OUTLINE_COUNT),
    ...fillOutline(BODY_OUTLINE, BODY_INSIDE_COUNT),
  ];
}
