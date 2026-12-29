import { describe, expect, it } from "vitest";
import { decadesToMetres, LIGHT_YEAR, metresToDecades } from "../domain/scale";
import { applyMatrix, type Vector } from "../lib/matrix";
import { CameraMotion, createSight, getStoryCentre, type CameraState } from "./camera";
import type { Sight } from "./layer";

const HOME: CameraState = {
  decades: 3,
  azimuth: 0.4,
  elevation: 0.5,
  fold: 1,
  target: [0, 0, 0],
};
const DESKTOP = { width: 1440, height: 900, ratio: 2 };
const PHONE = { width: 390, height: 844, ratio: 2 };

/** Where a matrix puts a place, in CSS pixels from the upper left corner. */
function locate(sight: Sight, unit: number, place: Vector, origin?: Vector): readonly number[] {
  const [ox, oy, oz] = origin ?? [0, 0, 0];
  const local = [place[0] - ox, place[1] - oy, place[2] - oz].map((value) => value / unit);
  const matrix = sight.getMatrix(unit, 0.01, 100, origin);
  // As on the graphics card, which only knows numbers of 32 bits.
  const [x = 0, y = 0, , w = 1] = applyMatrix(matrix, local.map(Math.fround) as unknown as Vector);
  return [((x / w + 1) / 2) * sight.width, ((1 - y / w) / 2) * sight.height];
}

describe("what the camera sees", () => {
  it("stands in the south at first and goes round to the east", () => {
    const south = createSight({ ...HOME, azimuth: 0, elevation: 0 }, DESKTOP);
    expect(south.eye[0]).toBeCloseTo(0);
    expect(south.eye[2]).toBeCloseTo(1);
    const east = createSight({ ...HOME, azimuth: Math.PI / 2, elevation: 0 }, DESKTOP);
    expect(east.eye[0]).toBeCloseTo(1);
    // What lies in the north is then on the right.
    expect(east.project([0, 0, -0.2])?.x).toBeGreaterThan(720);
    const above = createSight({ ...HOME, elevation: 1.4 }, DESKTOP);
    expect(above.eye[1]).toBeGreaterThan(0.98);
    expect(above.distance).toBeCloseTo(1);
  });

  it("has the target in the chosen middle, on every screen", () => {
    for (const screen of [DESKTOP, PHONE]) {
      const centre = getStoryCentre(screen.width, screen.height);
      const target: Vector = [0.2, -0.1, 0.3];
      const seen = createSight({ ...HOME, target }, screen, centre).project(target);
      expect(seen?.x).toBeCloseTo(screen.width * centre[0]);
      expect(seen?.y).toBeCloseTo(screen.height * centre[1]);
      expect(seen?.depth).toBeCloseTo(1);
    }
    expect(getStoryCentre(1440, 900)).toEqual([0.685, 0.405]);
    expect(getStoryCentre(390, 844)[1]).toBeLessThan(0.3);
  });

  it("never lets the shape of the screen decide what stands in front of what", () => {
    const [wide, tall] = [
      createSight(HOME, DESKTOP, [0.685, 0.405]),
      createSight(HOME, PHONE, [0.5, 0.24]),
    ];
    expect(tall.eye).toEqual(wide.eye);
    const places: readonly Vector[] = [
      [0.1, 0.2, 0.1],
      [-0.3, 0.1, 0.4],
    ];
    const getShape = (sight: Sight, middle: Vector) => {
      const zero = sight.project(middle);
      return places.map((place) => {
        const seen = sight.project(place);
        return [
          ((seen?.x ?? NaN) - (zero?.x ?? NaN)) / sight.focal,
          ((seen?.y ?? NaN) - (zero?.y ?? NaN)) / sight.focal,
        ];
      });
    };
    getShape(tall, [0, 0, 0])
      .flat()
      .forEach((value, index) => {
        expect(value).toBeCloseTo(getShape(wide, [0, 0, 0]).flat()[index] ?? NaN, 9);
      });
  });

  it("agrees with the graphics card from a millimetre to the stars", () => {
    for (let decades = 0; decades <= 21; decades += 1) {
      const unit = decadesToMetres(decades);
      const sight = createSight({ ...HOME, decades }, DESKTOP, [0.685, 0.405]);
      const place: Vector = [0.12 * unit, -0.2 * unit, 0.31 * unit];
      const seen = sight.project(place);
      const [x = 0, y = 0] = locate(sight, unit, place);
      expect(x).toBeCloseTo(seen?.x ?? NaN, 2);
      expect(y).toBeCloseTo(seen?.y ?? NaN, 2);
    }
  });

  it("stays exact beside something far away, if the layer puts its zero there", () => {
    const star: Vector = [60 * LIGHT_YEAR, 70 * LIGHT_YEAR, -40 * LIGHT_YEAR];
    const unit = 1e9;
    const state = { ...HOME, decades: metresToDecades(4e9), target: star };
    const places = [0, 1e-4, 2e-4].map((shift) => {
      const sight = createSight({ ...state, azimuth: 0.4 + shift }, DESKTOP);
      // On the surface, so that turning the camera moves it.
      return locate(sight, unit, [star[0], star[1], star[2] + 1e9], star)[0] ?? NaN;
    });
    const [first = 0, second = 0, third = 0] = places;
    expect(second - first).not.toBe(0);
    expect(third - second).toBeCloseTo(second - first, 2);
  });

  it("knows the direction behind every pixel", () => {
    const sight = createSight(HOME, DESKTOP, [0.685, 0.405]);
    const place: Vector = [0.3, 0.1, 0.2];
    const seen = sight.project(place) ?? { x: 0, y: 0 };
    const corner = [(seen.x / 1440) * 2 - 1, 1 - (seen.y / 900) * 2, 1];
    const ray = [0, 1, 2].map((axis) =>
      corner.reduce((sum, value, column) => sum + (sight.rays[column * 3 + axis] ?? 0) * value, 0),
    );
    const way = place.map((value, axis) => value - (sight.eye[axis] ?? 0));
    const length = Math.hypot(...way) / Math.hypot(...ray);
    ray.forEach((value, axis) => {
      expect(value * length).toBeCloseTo(way[axis] ?? NaN, 5);
    });
  });

  it("has nothing to say about what is behind it", () => {
    const { eye, project } = createSight(HOME, DESKTOP);
    expect(project([eye[0] * 2, eye[1] * 2, eye[2] * 2])).toBeNull();
  });
});

/** What an eye notices: powers of ten, radians, and the way of the target against the distance. */
const measure = ({ decades, azimuth, elevation, fold, target }: CameraState) => [
  decades,
  azimuth,
  elevation,
  fold,
  ...target.map((value) => value / decadesToMetres(decades)),
];

type Event = readonly [second: number, act: (motion: CameraMotion) => void];

/**
 * Plays something and returns the largest changes from one step to the next: of the place, and of
 * the speed. If neither ever jumps, both shrink together with the steps.
 */
function findJumps(events: readonly Event[], step: number, start = HOME) {
  const motion = new CameraMotion(start);
  const waiting = [...events];
  let before = measure(motion.state);
  let speeds = before.map(() => 0);
  const jumps = { place: 0, speed: 0 };
  for (let time = 0; time < 4; time += step) {
    while (waiting[0] && waiting[0][0] <= time + 1e-9) waiting.shift()?.[1](motion);
    motion.step(step);
    const now = measure(motion.state);
    const ways = now.map((value, index) => value - (before[index] ?? 0));
    const next = ways.map((way) => way / step);
    jumps.place = Math.max(jumps.place, ...ways.map(Math.abs));
    jumps.speed = Math.max(
      jumps.speed,
      ...next.map((speed, index) => Math.abs(speed - (speeds[index] ?? 0))),
    );
    [before, speeds] = [now, next];
  }
  return jumps;
}

const FAR: CameraState = {
  decades: 9,
  azimuth: 1.6,
  elevation: 1.1,
  fold: 0.05,
  target: [2e5, 1e5, -3e5],
};
const fly = (motion: CameraMotion) => {
  motion.flyTo(FAR, 2);
};

describe("an interrupted flight", () => {
  const events: readonly (readonly [string, readonly Event[]])[] = [
    ["left alone", [[0, fly]]],
    [
      "by a hand that takes hold",
      [
        [0, fly],
        [
          0.9,
          (motion) => {
            motion.grab();
          },
        ],
      ],
    ],
    [
      "by a hand that turns",
      [
        [0, fly],
        [
          0.9,
          (motion) => {
            motion.turn(0.3, -0.2);
          },
        ],
      ],
    ],
    [
      "by the wheel",
      [
        [0, fly],
        [
          1.1,
          (motion) => {
            motion.zoomBy(-1.5);
          },
        ],
      ],
    ],
    [
      "by a push that swings on",
      [
        [0, fly],
        [
          1,
          (motion) => {
            motion.grab();
            motion.turn(0.4, 0.1);
          },
        ],
        [
          1.08,
          (motion) => {
            motion.turn(0.4, 0);
          },
        ],
        [
          1.12,
          (motion) => {
            motion.release();
          },
        ],
      ],
    ],
    [
      "by the way back home",
      [
        [0, fly],
        [
          1,
          (motion) => {
            motion.flyTo(HOME, 1.5);
          },
        ],
      ],
    ],
    [
      "by another place, in the middle of a swing",
      [
        [
          0,
          (motion) => {
            motion.turn(1, 0.2);
          },
        ],
        [
          0.05,
          (motion) => {
            motion.release();
          },
        ],
        [0.2, fly],
        [
          0.4,
          (motion) => {
            motion.flyTo({ ...FAR, azimuth: -2, target: [0, 0, 0] }, 1);
          },
        ],
      ],
    ],
  ];

  it.each(events)("has no jump in place or speed: %s", (_, list) => {
    const [coarse, fine] = [findJumps(list, 1 / 500), findJumps(list, 1 / 4000)];
    // Eight times smaller steps. A real jump of the speed would stay as large as it is.
    expect(fine.place).toBeLessThan(coarse.place / 6);
    expect(fine.speed).toBeLessThan(coarse.speed / 5);
    expect(fine.speed).toBeLessThan(0.2);
  });

  it("also lets a film run out that stops calling", () => {
    const jumps = [1 / 500, 1 / 4000].map((step) => {
      const motion = new CameraMotion(HOME);
      const film = (time: number): CameraState => ({
        ...HOME,
        decades: 3 + 2 * time,
        azimuth: 0.4 + 0.3 * time,
      });
      for (let time = step; time < 0.5; time += step) motion.follow(film(time), step);
      const before = motion.state;
      motion.step(step);
      const after = motion.state;
      return [
        (after.decades - before.decades) / step - 2,
        (after.azimuth - before.azimuth) / step - 0.3,
      ];
    });
    for (const speed of jumps[1] ?? []) expect(Math.abs(speed)).toBeLessThan(0.01);
    for (const speed of jumps[0] ?? []) expect(Math.abs(speed)).toBeLessThan(0.02);
  });
});

describe("a flight", () => {
  it("arrives exactly and comes to rest", () => {
    const motion = new CameraMotion(HOME);
    motion.flyTo(FAR);
    expect(motion.isMoving).toBe(true);
    for (let step = 0; step < 600; step += 1) motion.step(1 / 60);
    expect(motion.state).toEqual(FAR);
    expect(motion.isMoving).toBe(false);
  });

  it("takes the short way round and leaves out what nobody asked for", () => {
    const motion = new CameraMotion({ ...HOME, azimuth: 3 });
    motion.flyTo({ azimuth: -3 }, 1);
    motion.settle();
    expect(motion.state.azimuth).toBeCloseTo(2 * Math.PI - 3);
    expect(motion.state).toMatchObject({ decades: 3, elevation: 0.5, target: [0, 0, 0] });
  });

  it("keeps its goal in the picture on the way out and on the way in", () => {
    const star: Vector = [40 * LIGHT_YEAR, 5 * LIGHT_YEAR, 10 * LIGHT_YEAR];
    for (const [from, to] of [
      [HOME, { ...HOME, decades: 21, target: star }],
      [{ ...HOME, decades: 21, target: star }, HOME],
    ] as const) {
      const motion = new CameraMotion(from);
      motion.flyTo(to, 3);
      let fastest = 0;
      let before = createSight(motion.state, DESKTOP).project([0, 0, 0]);
      for (let step = 0; step < 180; step += 1) {
        motion.step(1 / 60);
        const now = createSight(motion.state, DESKTOP).project([0, 0, 0]);
        if (before && now) {
          fastest = Math.max(fastest, Math.hypot(now.x - before.x, now.y - before.y));
        }
        before = now;
      }
      expect(fastest).toBeGreaterThan(0);
      expect(fastest).toBeLessThan(90);
    }
  });
});

describe("a hand", () => {
  const pushAndRelease = (motion: CameraMotion, pause: number) => {
    motion.grab();
    for (let step = 0; step < 6; step += 1) {
      motion.turn(0.05, 0);
      motion.step(1 / 60);
    }
    for (let time = 0; time < pause; time += 1 / 60) motion.step(1 / 60);
    motion.release();
  };

  it("lets the camera swing on after a push, but not after a rest", () => {
    const pushed = new CameraMotion(HOME);
    pushAndRelease(pushed, 0);
    const start = pushed.state.azimuth;
    for (let step = 0; step < 360; step += 1) pushed.step(1 / 60);
    expect(pushed.state.azimuth).toBeGreaterThan(start + 0.3);
    expect(pushed.isMoving).toBe(false);

    const rested = new CameraMotion(HOME);
    pushAndRelease(rested, 1);
    const end = rested.state.azimuth;
    rested.step(1);
    expect(rested.state.azimuth).toBeCloseTo(end, 3);
    expect(end).toBeCloseTo(HOME.azimuth + 0.3, 3);
  });

  it("reaches the same place whatever the number of pictures per second", () => {
    const ends = [1 / 30, 1 / 144].map((step) => {
      const motion = new CameraMotion(HOME);
      motion.turn(0.8, 0.3);
      motion.step(0.1);
      motion.release();
      for (let time = 0; time < 5; time += step) motion.step(step);
      return motion.state.azimuth;
    });
    expect(ends[0]).toBeCloseTo(ends[1] ?? NaN, 3);
  });

  it("stays above the table and within the space", () => {
    const motion = new CameraMotion(HOME, { decades: [1, 4] });
    for (let step = 0; step < 100; step += 1) {
      motion.turn(0, -0.2);
      motion.step(1 / 60);
    }
    expect(motion.state.elevation).toBeCloseTo(0.05);
    expect(motion.zoomBy(3)).toBe(true);
    motion.settle();
    expect(motion.state.decades).toBe(4);
    expect(motion.zoomBy(1)).toBe(false);
  });

  it("is caught softly when it swings towards the edge", () => {
    const motion = new CameraMotion(HOME);
    motion.grab();
    motion.turn(0, 0.9);
    motion.step(0.08);
    motion.release();
    let highest = 0;
    for (let step = 0; step < 200; step += 1) {
      motion.step(1 / 60);
      highest = Math.max(highest, motion.state.elevation);
    }
    // A quarter turn would be right above. Beyond it left and right would change places.
    expect(highest).toBeLessThan(Math.PI / 2);
    expect(motion.state.elevation).toBeCloseTo(1.5, 2);
  });

  it("does not pull back a film that went further than a hand may", () => {
    const motion = new CameraMotion(HOME);
    motion.jumpTo({ ...HOME, decades: 21.4, elevation: -0.4 });
    motion.release();
    motion.step(1);
    expect(motion.state).toMatchObject({ decades: 21.4, elevation: -0.4 });
    expect(motion.isMoving).toBe(false);
  });
});
