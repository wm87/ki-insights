import { beforeAll, describe, expect, it } from "vitest";
import { MODELS } from "../domain/models";
import { decadesToMetres } from "../domain/scale";
import type { Vector } from "../lib/matrix";
import { createSight, getStoryCentre } from "./camera";
import {
  FACE_FOLD,
  FACE_VIEW,
  FARTHEST,
  foldDistance,
  getFaceNearness,
  getFaceOffset,
  getLightPlace,
  getMilliShare,
  getStarFace,
  isAboveGround,
  OLDEST_INDEX,
  shapeStarFace,
  type StarFace,
} from "./starFace";

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const getLength = (place: Vector) => Math.hypot(...place);

let face: StarFace;
beforeAll(async () => {
  face = await getStarFace();
}, 60_000);

const getDirection = (index: number): Vector => [
  face.directions[index * 3] ?? NaN,
  face.directions[index * 3 + 1] ?? NaN,
  face.directions[index * 3 + 2] ?? NaN,
];

/** Where a camera beside the right place sees all lights, in CSS pixels. */
function lookFrom(azimuth: number, elevation: number, [width, height] = [1440, 900]) {
  const sight = createSight(
    {
      ...FACE_VIEW,
      azimuth: FACE_VIEW.azimuth + toRadians(azimuth),
      elevation: FACE_VIEW.elevation + toRadians(elevation),
    },
    { width, height, ratio: 1 },
    getStoryCentre(width, height),
  );
  return MODELS.map(({ id }) => sight.project(getLightPlace(face, id, FACE_FOLD)));
}

/** The light in small fields of the picture. */
const FIELD = 18;
const [COLUMNS, ROWS] = [1440 / FIELD, 900 / FIELD];
function collect(places: ReturnType<typeof lookFrom>): Float64Array {
  const light = new Float64Array(COLUMNS * ROWS);
  places.forEach((place, index) => {
    if (!place) return;
    const [column, row] = [Math.floor(place.x / FIELD), Math.floor(place.y / FIELD)];
    if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS) return;
    const seen = (face.strengths[index] ?? 0) * (FARTHEST / place.depth) ** 2;
    light[row * COLUMNS + column] = (light[row * COLUMNS + column] ?? 0) + seen;
  });
  return light;
}

/**
 * How much a picture from beside the right place looks like the face: the correlation of all
 * fields, after the two have been moved onto each other as well as possible. 1 is the same.
 */
function compare(azimuth: number, elevation: number): number {
  const wanted = collect(lookFrom(0, 0));
  const seen = collect(lookFrom(azimuth, elevation));
  const count = wanted.length;
  const mean = (values: Float64Array) => values.reduce((sum, value) => sum + value, 0) / count;
  const [wantedMean, seenMean] = [mean(wanted), mean(seen)];
  const spread = (values: Float64Array, middle: number) =>
    Math.sqrt(values.reduce((sum, value) => sum + (value - middle) ** 2, 0));
  const whole = spread(wanted, wantedMean) * spread(seen, seenMean);
  let best = -1;
  for (let down = -5; down <= 5; down += 1) {
    for (let across = -5; across <= 5; across += 1) {
      let sum = 0;
      wanted.forEach((value, index) => {
        const column = (index % COLUMNS) + across;
        const row = Math.floor(index / COLUMNS) + down;
        if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS) return;
        sum += (value - wantedMean) * ((seen[row * COLUMNS + column] ?? 0) - seenMean);
      });
      best = Math.max(best, sum / whole);
    }
  }
  return best;
}

describe("the lights", () => {
  it("are as many as there are models, each with a direction of its own", () => {
    expect(face.directions).toHaveLength(MODELS.length * 3);
    const seen = new Set<string>();
    for (const { id } of MODELS) {
      const direction = getDirection(id);
      expect(getLength(direction)).toBeCloseTo(1, 12);
      seen.add(direction.map((value) => value.toFixed(9)).join());
      expect(face.strengths[id]).toBeGreaterThan(0);
      expect(Number.isFinite(face.spans[id])).toBe(true);
    }
    expect(seen.size).toBe(MODELS.length);
  });

  it("hang at the true distance of their models", () => {
    const measured = MODELS.filter(({ decades }) => decades !== null);
    expect(measured).toHaveLength(face.isMeasured.filter(Boolean).length);
    expect(measured.length).toBeGreaterThan(500);
    for (const { id, decades } of measured) {
      const metres = decadesToMetres(decades ?? NaN);
      expect(getLength(getLightPlace(face, id, 1)) / metres).toBeCloseTo(1, 9);
    }
  });

  it("keep their direction and their order while the space unfolds", () => {
    const measured = MODELS.filter(({ decades }) => decades !== null).sort(
      (a, b) => (a.decades ?? 0) - (b.decades ?? 0),
    );
    for (const fold of [1, 0.6, 0.2, FACE_FOLD]) {
      let last = 0;
      for (const { id, decades } of measured) {
        const place = getLightPlace(face, id, fold);
        const distance = getLength(place);
        expect(distance).toBeGreaterThanOrEqual(last * (1 - 1e-12));
        last = distance;
        expect(distance / foldDistance(decadesToMetres(decades ?? NaN), fold)).toBeCloseTo(1, 9);
        const direction = getDirection(id);
        place.forEach((value, axis) => {
          expect(value / distance).toBeCloseTo(direction[axis] ?? NaN, 12);
        });
      }
      expect(last / FARTHEST).toBeCloseTo(1, 9);
    }
  });

  it("are never below the ground, neither beside the table nor on the other side", () => {
    for (const { id, decades } of MODELS) {
      if (decades === null) continue;
      expect(isAboveGround(getDirection(id), decadesToMetres(decades))).toBe(true);
    }
    expect(isAboveGround([0, -1, 0], 1e7)).toBe(false);
    expect(isAboveGround([0, -1, 0], 1e8)).toBe(true);
    expect(isAboveGround([1, 0, 0], 3)).toBe(false);
  });

  it("begin with the Perceptron, one millimetre straight above the table", () => {
    const first = MODELS.find(({ name }) => name === "Perceptron Mark I");
    const [x, y, z] = getLightPlace(face, first?.id ?? -1, 1);
    expect(y).toBeCloseTo(1e-3, 12);
    expect(Math.hypot(x, z)).toBeLessThan(1e-12);
  });
});

describe("the face", () => {
  it("fits into the picture beside or above the text, on every screen", () => {
    for (const [width, height, bottom] of [
      [1440, 900, 0.86],
      [768, 1024, 0.74],
      [390, 844, 0.47],
      [360, 640, 0.6],
    ] as const) {
      const places = lookFrom(0, 0, [width, height]);
      // Only what is bright enough to belong to the head. The strays hang all around it.
      const head = places.filter((place, index) => {
        const depth = place?.depth ?? Infinity;
        return (face.strengths[index] ?? 0) * (FACE_VIEW_METRES / depth) ** 2 > 0.3;
      });
      expect(head.length).toBeGreaterThan(700);
      for (const place of head) {
        expect(place?.x).toBeGreaterThan(0);
        expect(place?.x).toBeLessThan(width);
        expect(place?.y).toBeGreaterThan(0);
        expect(place?.y).toBeLessThan(height * bottom);
      }
    }
  });

  it("is there from one place only, and gone a few steps beside it", () => {
    expect(compare(0, 0)).toBeCloseTo(1, 9);
    expect(compare(1, 0)).toBeGreaterThan(0.8);
    // Turning around at this height by 36 degrees moves the camera by 18.
    for (const [azimuth, elevation] of [
      [36, 0],
      [-36, 0],
      [0, 18],
      [0, -18],
    ] as const) {
      expect(compare(azimuth, elevation)).toBeLessThan(0.6);
    }
  }, 60_000);

  it("leaves no model without a distance where a turn of the camera would hardly move it", () => {
    const sight = createSight(FACE_VIEW, { width: 1440, height: 900, ratio: 1 });
    for (const { id, decades } of MODELS) {
      if (decades !== null) continue;
      const depth = sight.project(getLightPlace(face, id, FACE_FOLD))?.depth ?? NaN;
      expect(Math.abs(depth - FACE_VIEW_METRES) / FARTHEST).toBeGreaterThan(0.49);
    }
  });

  it("shows warm lights at the front and cool ones at the back of the head", () => {
    const places = lookFrom(0, 0);
    const average = (ids: readonly number[]) =>
      ids.reduce((sum, id) => sum + (places[id]?.x ?? 0), 0) / ids.length;
    const ids = MODELS.map(({ id }) => id);
    const third = Math.floor(ids.length / 3);
    expect(average(ids.slice(0, third))).toBeLessThan(average(ids.slice(-third)) - 120);
  });

  it("leaves room for the light of a visitor close to the oldest one", () => {
    const distance = foldDistance(3, FACE_FOLD);
    expect(getLength(face.ownDirection)).toBeCloseTo(1, 12);
    expect(distance / FARTHEST).toBeLessThan(0.14);
    expect(isAboveGround(face.ownDirection, 3)).toBe(true);
  });

  it("gets the light of the Perceptron from Milli without a gap or a second one", () => {
    expect(getMilliShare(1)).toBe(1);
    expect(getMilliShare(0.92)).toBeCloseTo(0.5, 9);
    expect(getMilliShare(0.5)).toBe(0);
    expect(MODELS[OLDEST_INDEX]?.name).toBe("Perceptron Mark I");
  });

  it("is worked out in many small steps and always the same", () => {
    // Counted and not timed, because a busy computer says nothing about the work itself.
    let steps = 1;
    const work = shapeStarFace();
    let step = work.next();
    for (; !step.done; steps += 1) step = work.next();
    expect(steps).toBeGreaterThan(300);
    expect(step.value.directions).toEqual(face.directions);
  }, 60_000);
});

describe("the way to the face", () => {
  it("is measured from 1 at the right place to 0 where nothing can be recognised", () => {
    expect(getFaceNearness(FACE_VIEW)).toBeCloseTo(1, 6);
    const turnBy = (degrees: number) =>
      getFaceNearness({ ...FACE_VIEW, elevation: FACE_VIEW.elevation - toRadians(degrees) });
    expect(turnBy(9)).toBeCloseTo(0.5, 2);
    expect(turnBy(18)).toBeCloseTo(0, 6);
    expect(turnBy(40)).toBe(0);
    const { decades } = FACE_VIEW;
    expect(getFaceNearness({ ...FACE_VIEW, decades: decades + 0.05 })).toBeGreaterThan(0.85);
    expect(getFaceNearness({ ...FACE_VIEW, fold: 1 })).toBe(0);
    expect(getFaceNearness({ ...FACE_VIEW, target: [2 * FARTHEST, 0, 0] })).toBe(0);
  });

  it("is told as the shorter of two turns", () => {
    const { azimuth, elevation } = getFaceOffset({
      ...FACE_VIEW,
      azimuth: FACE_VIEW.azimuth + 2 * Math.PI - 0.1,
      elevation: 0.5,
    });
    expect(azimuth).toBeCloseTo(0.1, 9);
    expect(elevation).toBeCloseTo(FACE_VIEW.elevation - 0.5, 9);
  });
});

const FACE_VIEW_METRES = decadesToMetres(FACE_VIEW.decades);
