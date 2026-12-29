import { describe, expect, it } from "vitest";
import {
  CABLE_OWNERS,
  CABLES,
  DESTINATIONS,
  getDestinationLength,
  getDistance,
  getLength,
  getRoundTrip,
} from "../../domain/network";
import { createRide } from "./ride";
import { createCurve, SphereCamera, toPoint } from "./sphere";

describe("the distances", () => {
  it("are measured on the globe", () => {
    // Berlin to New York, about 6,385 km.
    expect(getDistance([13.4, 52.52], [-74.0, 40.71])).toBeCloseTo(6385, -2);
    expect(
      getLength([
        [0, 0],
        [90, 0],
        [180, 0],
      ]),
    ).toBeCloseTo(Math.PI * 6371, 3);
  });

  it("need a millisecond for every hundred kilometres and back", () => {
    expect(getRoundTrip(100)).toBeCloseTo(1, 9);
    expect(getRoundTrip(getDestinationLength(DESTINATIONS[0]))).toBeCloseTo(76, 0);
  });

  it("leave no gap between the stages, and every owner has a cable", () => {
    for (const { stages } of DESTINATIONS) {
      expect(stages[0]?.route[0]).toEqual([13.4, 52.52]);
      expect(stages.at(-1)?.kind).toBe("data");
      stages.slice(1).forEach(({ route }, index) => {
        expect(route[0]).toEqual(stages[index]?.route.at(-1));
      });
    }
    for (const owner of CABLE_OWNERS) {
      expect(
        CABLES.some(({ owners }) => owners.includes(owner)),
        owner,
      ).toBe(true);
    }
  });
});

describe.each(DESTINATIONS)("the ride to $label", (destination) => {
  const ride = createRide(destination);

  it("goes there as a question, computes, and comes back as an answer", () => {
    const phases: string[] = [];
    let last = -1;
    for (let seconds = 0; seconds <= ride.duration; seconds += 0.05) {
      const frame = ride.getFrame(seconds);
      if (phases.at(-1) !== frame.phase) phases.push(frame.phase);
      expect(frame.kilometres).toBeGreaterThanOrEqual(last - 1e-6);
      expect(ride.stages[frame.stage]).toBeDefined();
      last = frame.kilometres;
    }
    expect(phases).toEqual(["question", "compute", "answer"]);
    expect(last).toBeCloseTo(2 * getDestinationLength(destination), 3);
    expect(ride.getFrame(ride.duration).stage).toBe(0);
  });

  it("finds the beginning of every stage", () => {
    ride.stages.forEach((_, stage) => {
      expect(ride.getFrame(ride.getSecondsAtStage(stage) + 0.01).stage).toBe(stage);
    });
  });
});

describe("the sphere", () => {
  it("keeps the ends of a curve and all its points on the surface", () => {
    const curve = createCurve([
      [0, 0],
      [30, 10],
      [35, 50],
    ]);
    const [x, y, z] = toPoint([35, 50]);
    expect(curve.at(-3)).toBeCloseTo(x, 5);
    expect(curve.at(-2)).toBeCloseTo(y, 5);
    expect(curve.at(-1)).toBeCloseTo(z, 5);
    for (let at = 0; at < curve.length; at += 3) {
      expect(Math.hypot(...curve.slice(at, at + 3))).toBeCloseTo(1, 5);
    }
  });

  it("shows the place it looks at in the middle", () => {
    const camera = new SphereCamera();
    camera.lookAt([13.4, 52.52]);
    camera.project(Float32Array.from(toPoint([13.4, 52.52])), 0);
    expect(camera.x).toBeCloseTo(0, 5);
    expect(camera.y).toBeCloseTo(0, 5);
    expect(camera.depth).toBeCloseTo(1, 5);
  });
});
