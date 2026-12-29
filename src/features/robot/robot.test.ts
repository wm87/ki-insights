import { describe, expect, it } from "vitest";
import { applyMatrix, combine, move, resize, turnX, turnY, turnZ } from "../../lib/matrix";
import type { Mood } from "./lessons";
import { createParts, getJoints, getPlace, LAMP_HEIGHT, TIP } from "./robotActor";
import { getBlink } from "./robotFace";
import {
  createBellows,
  createPebble,
  createRing,
  createStick,
  createVase,
  join,
  layDown,
  shift,
  type Solid,
} from "./robotGeometry";
import { blendPoses, getPose, getTour, REST, TURNING_SECONDS } from "./robotPoses";
import { createView } from "./robotRenderer";

const round = (numbers: readonly number[]) => numbers.map((value) => Math.round(value * 1e4) / 1e4);
const corners = (solid: Solid) =>
  Array.from({ length: solid.length / 6 }, (_, index) => [
    ...solid.subarray(index * 6, index * 6 + 6),
  ]);

describe("matrices", () => {
  it("turn and move, the last one first", () => {
    expect(round(applyMatrix(turnZ(Math.PI / 2), [1, 0, 0]))).toEqual([0, 1, 0, 1]);
    expect(round(applyMatrix(turnX(Math.PI / 2), [0, 1, 0]))).toEqual([0, 0, 1, 1]);
    expect(round(applyMatrix(turnY(Math.PI / 2), [0, 0, 1]))).toEqual([1, 0, 0, 1]);
    const both = combine(move(5, 0, 0), resize(2), turnZ(Math.PI / 2));
    expect(round(applyMatrix(both, [1, 0, 0]))).toEqual([5, 2, 0, 1]);
  });
});

describe("the bodies of the robot", () => {
  it.each([
    ["a pebble", createPebble([1, 0.5, 0.7], 3, 8)],
    ["a stick", createStick(0.1, 0.5)],
    ["bellows", createBellows(0.2, 0.6, 3)],
    ["a ring", createRing(0.5, 0.05)],
    [
      "a vase on its side",
      layDown(
        createVase([
          [0.2, -0.1],
          [0.2, 0.1],
        ]),
      ),
    ],
  ])("%s has whole triangles and normals of length 1", (_, solid) => {
    expect(solid.length % 18).toBe(0);
    for (const [, , , x = 0, y = 0, z = 0] of corners(solid)) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 4);
    }
  });

  it("a pebble fills its box, and its skin faces outwards", () => {
    const solid = createPebble([1, 0.5, 0.7], 3, 12);
    const extent = [0, 1, 2].map((axis) =>
      Math.max(...corners(solid).map((corner) => corner[axis] ?? 0)),
    );
    expect(extent[0]).toBeCloseTo(1, 3);
    expect(extent[1]).toBeCloseTo(0.5, 3);
    expect(extent[2]).toBeCloseTo(0.7, 3);
    for (const [x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0] of corners(solid)) {
      expect(x * nx + y * ny + z * nz).toBeGreaterThan(0);
    }
  });

  it("can be joined and shifted without bending the normals", () => {
    const solid = createStick(0.1, 0.5);
    const pair = join(solid, shift(solid, 1, 2, 3));
    expect(pair).toHaveLength(solid.length * 2);
    const [first = [], moved = []] = [corners(pair)[0], corners(pair)[solid.length / 6]];
    expect((moved[0] ?? 0) - (first[0] ?? 0)).toBeCloseTo(1, 5);
    expect(round(moved.slice(3))).toEqual(round(first.slice(3)).map((value) => value + 0));
  });
});

describe("the whole body", () => {
  /** How far it reaches from its joint along each axis, and how far its normals are from length 1. */
  const measure = (solid: Solid) => {
    const [reach, fault] = [[0, 0, 0], { largest: 0 }];
    // By hand, because there are some hundred thousand corners.
    for (let index = 0; index < solid.length; index += 6) {
      for (let axis = 0; axis < 3; axis += 1) {
        reach[axis] = Math.max(reach[axis] ?? 0, Math.abs(solid[index + axis] ?? 0));
      }
      const [x = 0, y = 0, z = 0] = solid.subarray(index + 3, index + 6);
      fault.largest = Math.max(fault.largest, Math.abs(Math.hypot(x, y, z) - 1));
    }
    return { reach, fault: fault.largest };
  };

  it("keeps its shape where fewer triangles have to do", () => {
    const [fine, coarse] = [[...createParts()], [...createParts(0.6)]];
    const count = (parts: typeof fine) =>
      parts.reduce((sum, { solid }) => sum + solid.length / 18, 0);
    expect(count(coarse)).toBeLessThan(count(fine) / 2);
    expect(coarse).toHaveLength(fine.length);
    coarse.forEach(({ solid }, index) => {
      expect(solid.length % 18).toBe(0);
      const [before, after] = [measure(fine[index]?.solid ?? solid), measure(solid)];
      after.reach.forEach((reach, axis) => {
        expect(Math.abs(reach - (before.reach[axis] ?? 0))).toBeLessThan(0.02);
      });
      expect(after.fault).toBeLessThan(1e-3);
    });
  }, 60_000);

  it("ends in the lamp that says how tall he is", () => {
    const [x, y, z] = getPlace(getJoints(REST, 0), "head", [0, TIP, 0]);
    expect([x, z]).toEqual([0, 0]);
    expect(y).toBeCloseTo(LAMP_HEIGHT, 5);
    const lamp = [...createParts(0.35)].find(({ power }) => power === "antenna");
    const heights = corners(lamp?.solid ?? new Float32Array()).map(([, height = 0]) => height);
    expect((Math.max(...heights) + Math.min(...heights)) / 2).toBeCloseTo(TIP, 5);
  }, 60_000);
});

describe("the poses", () => {
  const place = (mood: Mood, joint: "leftLower" | "rightLower", seconds = 1) =>
    applyMatrix(getJoints(getPose(mood, seconds), seconds)[joint], [0, -0.8, 0]);

  it("put the hand where the mood needs it", () => {
    const rest = place("idle", "rightLower");
    // High up for waving, under the chin for thinking, at the ear for listening.
    expect(place("wave", "rightLower")[1]).toBeGreaterThan(2.3);
    const [x = 0, y = 0, z = 0] = place("think", "rightLower");
    expect(x).toBeLessThan(0.75);
    expect(y).toBeGreaterThan((rest[1] ?? 0) + 0.9);
    expect(z).toBeGreaterThan(0.4);
    expect(place("hear", "rightLower")[1]).toBeGreaterThan(2.4);
    // On the heart, which is on the left as seen by the visitor.
    const [heartX = 0, heartY = 0] = place("feel", "leftLower");
    expect(heartX).toBeGreaterThan(-0.75);
    expect(heartX).toBeLessThan(0);
    expect(heartY).toBeGreaterThan(1.6);
  });

  it("keep the feet on the ground, except for dancing", () => {
    for (const mood of ["idle", "think", "sleep", "laugh"] as const) {
      expect(getPose(mood, 0.7)).toMatchObject({ leftFoot: 0, rightFoot: 0 });
    }
    expect(getPose("dance", 0.25).leftFoot).toBeGreaterThan(0.1);
  });

  it("dim the lights for sleeping and show things only when they are needed", () => {
    expect(getPose("sleep", 0).screen).toBeLessThan(0.3);
    expect(getPose("sleep", 0).antenna).toBeLessThan(getPose("think", 0).antenna);
    expect(getPose("paint", 0)).toMatchObject({ brush: 1, cube: 0 });
    expect(getPose("act", 0)).toMatchObject({ brush: 0, cube: 1 });
    expect(getPose("compute", 1).screen).toBeGreaterThan(1);
    expect(getPose("speak", 1).leftBend).toBeGreaterThan(REST.leftBend);
    expect(getPose("see", 1).pitch).toBeGreaterThan(0);
  });

  it("flow into each other", () => {
    const half = blendPoses(REST, { ...REST, hop: 1, brush: 0.5 }, 0.5);
    expect(half.hop).toBeCloseTo(0.5);
    expect(half.brush).toBeCloseTo(0.25);
    expect(half.leftLift).toBeCloseTo(REST.leftLift);
  });

  it("go once around for showing the back", () => {
    expect(getTour("idle", 2)).toBe(0);
    expect(getTour("turn", 0)).toBe(0);
    expect(getTour("turn", TURNING_SECONDS / 2)).toBeCloseTo(Math.PI);
    expect(getTour("turn", TURNING_SECONDS * 2)).toBeCloseTo(2 * Math.PI);
  });
});

describe("the picture", () => {
  it("shows the whole robot, with the areas to touch at the right places", () => {
    const view = createView();
    const joints = getJoints(REST, 0);
    /** In percent of the frame, like the areas of the lessons. */
    const project = (
      joint: "head" | "body" | "leftLower",
      point: readonly [number, number, number],
    ) => {
      const [wx = 0, wy = 0, wz = 0] = applyMatrix(joints[joint], point);
      const [x = 0, y = 0, , w = 1] = applyMatrix(view, [wx, wy, wz]);
      return [(x / w) * 1.6 * 50 + 50, (0.5 - y / w / 2) * 124 - 10] as const;
    };
    const [antennaX, antennaY] = project("head", [0, 1.85, 0]);
    expect(antennaX).toBeCloseTo(50, 1);
    expect(Math.abs(antennaY - 5.5)).toBeLessThan(4);
    const [bellyX, bellyY] = project("body", [0, 0.02, 0.75]);
    expect(bellyX).toBeCloseTo(50, 1);
    expect(Math.abs(bellyY - 64.8)).toBeLessThan(4);
    const [handX, handY] = project("leftLower", [0, -0.62, 0]);
    expect(Math.abs(handX - 18.5)).toBeLessThan(6);
    expect(Math.abs(handY - 79.5)).toBeLessThan(6);
  });

  it("blinks now and then", () => {
    expect(getBlink(0.12)).toBeLessThan(0.1);
    expect(getBlink(2)).toBe(1);
  });
});
