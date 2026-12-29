import { describe, expect, it } from "vitest";
import { EARTH_RADIUS } from "../domain/landmarks";
import {
  GLOW_MAPS,
  GLOW_PEAK,
  HOME,
  LAMPS,
  LAND_END,
  planCity,
  ROWS_END,
  STRIDES,
  SURFACES,
  type CityPlan,
} from "./cityPlan";
import { ROOF_LEVEL, STREET_LEVEL, TABLE } from "./layer";

function finish(): { readonly plan: CityPlan; readonly steps: number } {
  const steps = planCity();
  let count = 0;
  for (;;) {
    const step = steps.next();
    if (step.done) return { plan: step.value, steps: count };
    count += 1;
  }
}

/** Cuts a list of the plan into its things. */
function split(numbers: Float32Array, stride: number): readonly (readonly number[])[] {
  return Array.from({ length: numbers.length / stride }, (_, index) => [
    ...numbers.subarray(index * stride, (index + 1) * stride),
  ]);
}

type Spot = readonly [x: number, z: number];

/** Where a place lies in a house: along its front and behind it. */
const measure = ([hx = 0, hz = 0, tx = 0, tz = 0]: readonly number[], [x, z]: Spot) => ({
  along: (x - hx) * tx + (z - hz) * tz,
  behind: (z - hz) * tx - (x - hx) * tz,
});
const isInHouse = (house: readonly number[], spot: Spot, margin = 0) => {
  const [, , , , width = 0, depth = 0] = house;
  const { along, behind } = measure(house, spot);
  return along > margin && along < width - margin && behind > margin && behind < depth - margin;
};
const middleOf = ([
  x = 0,
  z = 0,
  tx = 0,
  tz = 0,
  width = 0,
  depth = 0,
]: readonly number[]): Spot => [
  x + (tx * width - tz * depth) / 2,
  z + (tz * width + tx * depth) / 2,
];

/** The shares of the three corners of a triangle at a place, or `null` beside it. */
function findShares(corners: readonly Spot[], [x, z]: Spot): readonly number[] | null {
  const [[ax, az] = [0, 0], [bx, bz] = [0, 0], [cx, cz] = [0, 0]] = corners;
  const whole = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  if (Math.abs(whole) < 1e-6) return null;
  const b = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / whole;
  const c = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / whole;
  return b >= 0 && c >= 0 && b + c <= 1 ? [1 - b - c, b, c] : null;
}

const { plan, steps } = finish();
const { plan: again } = finish();
const houses = split(plan.houses, STRIDES.house);
const rows = split(plan.rows, STRIDES.house);
const lights = split(plan.lights, STRIDES.light);
const triangles = split(plan.ground, STRIDES.ground * 3).map((numbers) => ({
  surface: numbers[6],
  corners: [0, 1, 2].map((corner): Spot => [
    numbers[corner * STRIDES.ground] ?? 0,
    numbers[corner * STRIDES.ground + 1] ?? 0,
  ]),
  across: [0, 1, 2].map((corner) => numbers[corner * STRIDES.ground + 3] ?? 0),
}));
type Triangle = (typeof triangles)[number];

/** Finds the triangle of one kind at a place. Looks only at those in the same square of the map. */
function createFinder(surface: number) {
  const size = 100;
  const squares = new Map<string, Triangle[]>();
  for (const triangle of triangles) {
    if (triangle.surface !== surface) continue;
    const [low, high] = [Math.min, Math.max].map((choose) =>
      [0, 1].map((axis) =>
        Math.floor(choose(...triangle.corners.map((at) => at[axis] ?? 0)) / size),
      ),
    );
    for (let x = low?.[0] ?? 0; x <= (high?.[0] ?? 0); x += 1) {
      for (let z = low?.[1] ?? 0; z <= (high?.[1] ?? 0); z += 1) {
        const key = `${x} ${z}`;
        squares.set(key, [...(squares.get(key) ?? []), triangle]);
      }
    }
  }
  return (spot: Spot) =>
    squares
      .get(spot.map((value) => Math.floor(value / size)).join(" "))
      ?.find(({ corners }) => findShares(corners, spot));
}
const findRiver = createFinder(SURFACES.water);
const findStreet = createFinder(SURFACES.street);

describe("the plan of the city", () => {
  it("is the same for everybody", () => {
    // A plain loop, because everything else takes seconds for a million numbers.
    const isSame = (a: ArrayLike<number>, b: ArrayLike<number>) => {
      for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
      return a.length === b.length;
    };
    for (const name of ["ground", "houses", "rows", "lights", "roads", "farGlow"] as const) {
      expect(isSame(again[name], plan[name]), name).toBe(true);
    }
  });

  it("only contains real numbers", () => {
    for (const list of [plan.ground, plan.houses, plan.rows, plan.boxes, plan.trees]) {
      expect(list.length).toBeGreaterThan(0);
      expect(list.every(Number.isFinite)).toBe(true);
    }
    expect(plan.lights.every(Number.isFinite)).toBe(true);
    expect(plan.roads.every(Number.isFinite)).toBe(true);
  });

  it("is worked out in many small steps, so that a film can run meanwhile", () => {
    expect(steps).toBeGreaterThan(200);
  });

  it("stays within what a phone can draw", () => {
    const count =
      plan.ground.length / STRIDES.ground / 3 +
      houses.length * 14 +
      rows.length * 8 +
      (plan.boxes.length / STRIDES.box) * 10 +
      (plan.trees.length / STRIDES.tree) * 2;
    expect(count).toBeLessThan(130_000);
  });
});

describe("the house with the table", () => {
  const home = houses.filter((house) => isInHouse(house, [0, 0]));

  it("has a flat roof exactly below the table, with room on every side", () => {
    expect(home).toHaveLength(1);
    const [house = []] = home;
    expect(house[4]).toBeCloseTo(HOME.width);
    expect(house[5]).toBeCloseTo(HOME.depth);
    expect(house[6]).toBeCloseTo(ROOF_LEVEL - STREET_LEVEL, 4);
    expect(house[7]).toBe(0);
    expect(isInHouse(house, [0, 0], TABLE.radius + 3)).toBe(true);
  });

  it("looks out over all others, so that no camera flies through a roof", () => {
    // The lowest way of a hand leads up by 0.05 for each metre, from the table and not the roof.
    const way = ([x = 0, z = 0, tx = 0, tz = 0, width = 0, depth = 0]: readonly number[]) =>
      Math.min(
        ...[0, 0.25, 0.5, 0.75, 1].flatMap((share) =>
          [0, depth].map((behind) =>
            Math.hypot(x + tx * width * share - tz * behind, z + tz * width * share + tx * behind),
          ),
        ),
      );
    const tooHigh = [...houses, ...rows].filter(
      (house) => STREET_LEVEL + (house[6] ?? 0) + (house[7] ?? 0) > 0.05 * way(house),
    );
    expect(tooHigh).toEqual([]);
    const trees = split(plan.trees, STRIDES.tree).filter(
      ([x = 0, height = 0, z = 0, radius = 0]) =>
        STREET_LEVEL + height + radius > 0.05 * Math.hypot(x, z),
    );
    expect(trees).toEqual([]);
  });
});

describe("the streets", () => {
  it("are free of houses, and so is the river", () => {
    const all = [...houses, ...rows];
    expect(all.filter((house) => findRiver(middleOf(house)))).toEqual([]);
    expect(all.filter((house) => findStreet(middleOf(house)))).toEqual([]);
  });

  it("have their lamps outside of the houses", () => {
    const lamps = lights.filter(
      ([, height = 0, , , , pace = 0]) =>
        pace === 0 && Math.abs(height - STREET_LEVEL - LAMPS.height) < 0.2,
    );
    expect(lamps.length).toBeGreaterThan(1_000);
    const inside = lamps.filter(
      ([x = 0, , z = 0]) =>
        Math.hypot(x, z) < 600 && houses.some((house) => isInHouse(house, [x, z], 0.5)),
    );
    expect(inside).toEqual([]);
  });

  it("have right-hand traffic", () => {
    const isRight: boolean[] = [];
    for (const [x = 0, , z = 0, wayX = 0, wayZ = 0, pace = 0] of lights.slice(0, plan.nearLights)) {
      const length = Math.hypot(wayX, wayZ);
      if (pace === 0 || length < 20) continue;
      // Halfway, because the ends lie on crossings.
      const spot: Spot = [x + wayX / 2, z + wayZ / 2];
      // Whoever looks along (x, z) from above, with z to the south, has (-z, x) on the right.
      const beside: Spot = [spot[0] - wayZ / length, spot[1] + wayX / length];
      const street = findStreet(spot);
      const shares = [spot, beside].map((at) => street && findShares(street.corners, at));
      const [here, there] = shares.map((list) =>
        list?.reduce((sum, share, index) => sum + share * (street?.across[index] ?? 0), 0),
      );
      // The numbers across a street grow from its middle to the houses.
      if (here !== undefined && there !== undefined) isRight.push(there > here);
    }
    expect(isRight.length).toBeGreaterThan(100);
    expect(isRight).not.toContain(false);
  });
});

describe("the lights", () => {
  it("lie on the ground of a round Earth, and not beyond the end of the land", () => {
    const wrong = lights.filter(([x = 0, y = 0, z = 0]) => {
      const distance = Math.hypot(x, z);
      // At a distance of a kilometre the ground lies eight centimetres lower.
      const height = y - STREET_LEVEL + distance ** 2 / (2 * EARTH_RADIUS);
      return distance > LAND_END + 1 || height < 0.5 || height > 60;
    });
    expect(wrong).toEqual([]);
  });

  it("begin with all near ones, and every part of the others covers the whole land", () => {
    const isNear = ([x = 0, , z = 0]: readonly number[]) => Math.hypot(x, z) < 1_500;
    expect(lights.slice(0, plan.nearLights).every(isNear)).toBe(true);
    const others = lights.slice(plan.nearLights);
    expect(others.some(isNear)).toBe(false);
    const getShare = (list: typeof others) => list.filter(([x = 0]) => x > 0).length / list.length;
    const half = others.slice(0, others.length / 2);
    expect(getShare(half)).toBeCloseTo(getShare(others), 1);
  });

  it("are brighter in the middle of the map than on the open land", () => {
    const { dots } = GLOW_MAPS;
    const get = (map: Uint8Array, column: number, row: number) =>
      ((map[(row * dots + column) * 4] ?? 0) / 255) ** 2 * GLOW_PEAK;
    const middle = dots / 2;
    // Both maps count light for each square metre.
    const mean = (map: Uint8Array, reach: number) => {
      let sum = 0;
      for (let row = -reach; row < reach; row += 1) {
        for (let column = -reach; column < reach; column += 1) {
          sum += get(map, middle + column, middle + row);
        }
      }
      return sum / (2 * reach) ** 2;
    };
    const near = mean(plan.nearGlow, 64);
    const far = mean(plan.farGlow, 4);
    expect(near).toBeGreaterThan(1e-4);
    expect(far / near).toBeGreaterThan(0.6);
    expect(far / near).toBeLessThan(1.6);
    expect(get(plan.farGlow, 4, 4)).toBeLessThan(near / 20);
  });
});

it("draws houses up to where the light of 1989 ends", () => {
  expect(ROWS_END).toBeGreaterThan(2_150);
  const farthest = Math.max(...rows.map((row) => Math.hypot(...middleOf(row))));
  expect(farthest).toBeGreaterThan(2_150);
});
