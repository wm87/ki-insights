import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EarthNet } from "../../../domain/learning/earthNet";
import { PLACES, toDirection } from "../../../domain/learning/places";
import { metresToDecades } from "../../../domain/scale";
import type { Vector } from "../../../lib/matrix";
import type { PointerHandler, SceneStage, SceneView, StagePointer } from "../../../stage/scene";
import { stubContexts } from "../../../test/contexts";
import { stubDialogs } from "../../../test/dialogs";
import { createGraphicsCard } from "../../../test/graphicsCard";
import { createSight } from "../../../universe/camera";
import {
  drawFlatEarth,
  EarthFilm,
  PATH_LENGTH,
  PLACE_SIZE,
  THREAD_SIZE,
  TRAIL_LENGTH,
} from "./earthFlat";
import { createEarthScene } from "./earthScene";
import {
  createEarthTask,
  getPlaces,
  type EarthCommand,
  type EarthExperiment,
  type EarthMoment,
  type EarthReport,
} from "./earthTask";
import { EARTH_TEXTS } from "./earthTexts";
import { fitEarth } from "./useEarth";

type Begin = Extract<EarthReport, { kind: "begin" }>;

const HALF: EarthExperiment = {
  kind: "globe",
  perPlace: 40,
  beginsNear: false,
  seed: 6,
  isHalf: true,
};
const HALF_PLACES = getPlaces(HALF);
const FRAME = 1 / 60;

/** Lets a task work until it has nothing left to do, and sorts what it has said. */
function finish(task: ReturnType<typeof createEarthTask>) {
  let begin: Begin | null = null;
  const moments: EarthMoment[] = [];
  let seconds = 0;
  while (task.isBusy) {
    const report = task.work(12);
    if (report?.kind === "begin") begin = report;
    if (report?.kind !== "moments") continue;
    moments.push(...report.moments);
    ({ seconds } = report);
  }
  if (!begin) throw new Error("The task has never begun.");
  return { begin, moments, seconds };
}

const run = (film: EarthFilm, seconds: number) => {
  for (let time = 0; time < seconds; time += FRAME) film.advance(FRAME);
};
const readPlace = ({ places }: EarthFilm, place: number): Vector => {
  const [x = 0, y = 0, z = 0] = places.subarray(place * PLACE_SIZE, place * PLACE_SIZE + 3);
  return [x, y, z];
};
const measureWay = (a: Vector, b: Vector) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How brightly each place shines because it is right, from 0 to 1. */
const readFound = ({ places, count }: EarthFilm) =>
  Array.from({ length: count }, (_, place) => places[(count + place) * PLACE_SIZE + 3] ?? 0);
/** The lights on the way of Berlin. */
const readPath = ({ places, count }: EarthFilm) =>
  Array.from({ length: PATH_LENGTH }, (_, index) => {
    const at = (count * (TRAIL_LENGTH + 1) + index) * PLACE_SIZE;
    const [x = 0, y = 0, z = 0, light = 0] = places.subarray(at, at + PLACE_SIZE);
    return { place: [x, y, z] as const, light };
  }).filter(({ light }) => light > 0);
/** How much of a thread there is, for all of them together. */
const countThreads = ({ threads }: EarthFilm) =>
  threads.filter((value, index) => index % THREAD_SIZE === 2 && value > 0.05).length;

let learned: ReturnType<typeof finish>;
let returned: ReturnType<typeof finish>;
const task = createEarthTask();

it("hands only the displayed distance and training buffers to the page", () => {
  const fresh = createEarthTask();
  expect(fresh.work(1)).toBeNull();
  fresh.receive({ kind: "pull", run: 1, position: [0, 0, 0] });
  expect(fresh.isBusy).toBe(false);
  fresh.receive({ kind: "learn", run: 2, experiment: HALF });
  const begin = fresh.work(1);
  if (begin?.kind !== "begin") throw new Error("Missing experiment");
  const transfers = fresh.getTransfers?.(begin) ?? [];
  expect(new Set(transfers).size).toBe(4);
  structuredClone(begin, { transfer: transfers });
  const result = fresh.work(0);
  if (result?.kind !== "moments") throw new Error("Missing training results");
  const data = fresh.getTransfers?.(result) ?? [];
  expect(data).toHaveLength(result.moments.length * 3);
  const copy = structuredClone(result, { transfer: data });
  expect(copy.moments[0]?.positions.length).toBe(HALF_PLACES.length * 3);
});

beforeAll(() => {
  task.receive({ kind: "learn", run: 1, experiment: HALF });
  learned = finish(task);
  const { centre, radius, positions } = learned.moments.at(-1) ?? { ...learned.moments[0] };
  const [x = 0, y = 0, z = 0] = positions ?? [];
  const [a = 0, b = 0, c = 0] = centre ?? [];
  expect(radius).toBeGreaterThan(0);
  task.receive({ kind: "pull", run: 2, position: [2 * a - x, 2 * b - y, 2 * c - z] });
  returned = finish(task);
});

describe("the work in the background", () => {
  it("first says what the machine gets, then shows real states from the knot to the globe", () => {
    const { begin, moments, seconds } = learned;
    expect(begin.run).toBe(1);
    expect(begin.brief).toMatchObject({ places: 1_690, pairs: 33_800, first: 0, last: 1_000 });
    expect(moments.map(({ step }) => step)).toEqual(
      moments.map(({ step }) => step).toSorted((a, b) => a - b),
    );
    expect(moments[0]).toMatchObject({ step: 0 });
    expect(moments[0]?.median).toBeGreaterThan(8_000);
    expect(moments.at(-1)).toMatchObject({ step: 1_000, isMirrored: false });
    expect(moments.at(-1)?.median).toBeLessThan(150);
    expect(seconds).toBeGreaterThan(0);
  });

  it("counts the operations of the machine that it really has", () => {
    const net = new EarthNet({ ...HALF, places: HALF_PLACES, batch: 4_000 });
    expect(learned.begin.brief.operationsPerStep).toBe(net.countOperationsPerStep());
    expect(learned.begin.brief.numbers).toBe(3 * 1_690 + 26);
  });

  it("goes on learning after Berlin was taken away", () => {
    const { begin, moments } = returned;
    expect(begin.brief).toMatchObject({ first: 1_000, last: 1_400 });
    expect(moments[0]?.errors[0]).toBeGreaterThan(19_000);
    expect(moments.at(-1)?.errors[0]).toBeLessThan(100);
    // All threads that pull at Berlin end there, and only these are shown.
    const { threads } = begin.shown;
    for (let at = 0; at < threads.length; at += 2) {
      expect([...threads.subarray(at, at + 2)]).toContain(0);
    }
  });

  it("does nothing if somebody pulls before there is a machine", () => {
    const fresh = createEarthTask();
    fresh.receive({ kind: "pull", run: 1, position: [0, 0, 0] });
    expect(fresh.work(12)).toBeNull();
  });
});

describe("the film of the learning", () => {
  let film: EarthFilm;
  const begin = (moments = learned.moments, isBall = true) => {
    film.begin({ known: learned.begin.shown, pacing: "knot", isBall });
    film.add(moments);
  };
  beforeEach(() => {
    film = new EarthFilm(HALF_PLACES.length);
  });

  it("shows nothing before the machine has said anything", () => {
    film.advance(1);
    film.settle();
    expect(film.isEmpty).toBe(true);
    expect(film.isMoving).toBe(false);
    expect(film.ends).toBeNull();
    expect(film.moment).toBeNull();
  });

  it("goes from one spark to the globe in six seconds", () => {
    begin();
    film.advance(FRAME);
    // All places together are not wider than a hundredth of the Earth.
    expect(film.spread).toBeLessThan(0.01);
    expect(film.dawn).toBeLessThan(0.2);
    expect(film.body).toBe(0);
    run(film, 1);
    expect(film.spread).toBeGreaterThan(0.3);
    run(film, 5.1);
    expect(film.step).toBe(1_000);
    expect(film.isOver).toBe(true);
    expect(film.spread).toBeCloseTo(1, 1);
    run(film, 4);
    expect(film.body).toBe(1);
    expect(film.isMoving).toBe(false);
  });

  it("leaves the burst to the lights, and then ties threads until everything fits", () => {
    begin();
    run(film, 0.8);
    expect(countThreads(film)).toBe(0);
    run(film, 1.4);
    const threads = countThreads(film);
    expect(threads).toBeGreaterThan(150);
    run(film, 3);
    expect(countThreads(film)).toBeLessThan(threads / 2);
    run(film, 3);
    expect(countThreads(film)).toBe(0);
  });

  it("keeps the threads of a tangle, because there the distances still do not fit", () => {
    begin(learned.moments.map((moment) => ({ ...moment, median: 8_400 })));
    run(film, 2.2);
    film.add([]);
    const tangled = learned.moments.map((moment) => ({
      ...moment,
      median: 8_400,
      strains: moment.strains.map(() => 0.3),
    }));
    begin(tangled);
    run(film, 9);
    expect(film.isOver).toBe(true);
    expect(countThreads(film)).toBe(learned.begin.shown.lengths.length);
  });

  it("lets a place shine once it is right", () => {
    begin();
    film.jumpTo(0);
    expect(Math.max(...readFound(film).slice(0, 14))).toBeLessThan(0.5);
    film.jumpTo(1_000);
    const errors = learned.moments.at(-1)?.errors ?? [];
    readFound(film).forEach((found, place) => {
      if ((errors[place] ?? 0) < 350) expect(found).toBe(1);
    });
  });

  it("ends with the places where the machine has them, with the north above", () => {
    begin();
    run(film, 10);
    HALF_PLACES.slice(0, 14).forEach(({ longitude, latitude }, place) => {
      const kilometres = learned.moments.at(-1)?.errors[place] ?? 0;
      const [x, y, z] = readPlace(film, place);
      const size = Math.hypot(x, y, z);
      const way = measureWay([x / size, y / size, z / size], toDirection(longitude, latitude));
      expect(way * 6_371).toBeCloseTo(kilometres, -1);
    });
  });

  it("passes through the real states and makes up only the way between them", () => {
    begin();
    film.jumpTo(160);
    expect(film.step).toBeCloseTo(160, 3);
    const real = learned.moments.findLast(({ step }) => step <= 160);
    expect(film.moment).toBe(real);
  });

  it("waits where the machine has not got any further", () => {
    begin(learned.moments.filter(({ step }) => step <= 64));
    run(film, 8);
    expect(film.step).toBeGreaterThan(50);
    expect(film.step).toBeLessThanOrEqual(64);
    expect(film.isOver).toBe(false);
    expect(film.isComplete).toBe(false);
    film.add(learned.moments.filter(({ step }) => step > 64));
    run(film, 8);
    expect(film.isOver).toBe(true);
  });

  it("is over at once for people who want no motion, and then rests", () => {
    begin(learned.moments.slice(0, 5));
    film.settle();
    expect(film.step).toBeCloseTo(0, 6);
    film.add(learned.moments.slice(5));
    film.settle();
    expect(film.step).toBe(1_000);
    expect(film.isMoving).toBe(false);
    expect(film.body).toBe(1);
    const { revision } = film;
    film.settle();
    expect(film.revision).toBe(revision);
  });

  it("gives still pictures of its own steps without moving itself", () => {
    begin();
    film.settle();
    const still = film.copyAt(60);
    expect(still.step).toBeCloseTo(60, 3);
    expect(still.places).not.toEqual(film.places);
    expect(film.step).toBe(1_000);
  });

  it("gives a flat world and a failed start no sea", () => {
    begin(learned.moments, false);
    run(film, 8);
    expect(film.body).toBe(0);
    begin(learned.moments.map((moment) => ({ ...moment, median: 650 })));
    run(film, 8);
    expect(film.body).toBe(0);
  });

  it("falls from the last picture into the new knot instead of jumping", () => {
    begin();
    run(film, 8);
    const before = readPlace(film, 3);
    begin();
    film.advance(FRAME);
    expect(measureWay(readPlace(film, 3), before)).toBeLessThan(0.1);
    // Into a single spark, before anything is learned again.
    run(film, 0.6);
    expect(film.spread).toBeLessThan(0.02);
    expect(film.step).toBe(0);
  });

  it("holds Berlin where a hand has it, with all of its threads", () => {
    begin();
    run(film, 10);
    const home = readPlace(film, 0);
    const { berlin } = learned.begin;
    film.hold([0, -1.04, 0], berlin);
    expect(readPlace(film, 0)[1]).toBeCloseTo(-1.04);
    expect(film.threads).toHaveLength((berlin.threads.length / 2) * THREAD_SIZE);
    expect(film.isMoving).toBe(true);
    run(film, 0.5);
    expect(countThreads(film)).toBeGreaterThan(berlin.threads.length / 4);
    film.letGo();
    expect(measureWay(readPlace(film, 0), home)).toBeLessThan(1e-6);
    expect(film.threads).toHaveLength(0);
  });

  it("shows where Berlin has been on its way back, state by state, and then forgets it", () => {
    begin();
    run(film, 10);
    expect(readPath(film)).toHaveLength(0);
    film.begin({ known: returned.begin.shown, pacing: "pull", isBall: true });
    film.add(returned.moments);
    run(film, 2.5);
    const path = readPath(film);
    expect(path.length).toBeGreaterThan(8);
    path.slice(1).forEach(({ place }, index) => {
      expect(measureWay(place, path[index]?.place ?? place)).toBeGreaterThanOrEqual(0.05);
    });
    // It begins on the other side of the ball.
    const home = toDirection(13.4, 52.52);
    expect(measureWay(path[0]?.place ?? home, home)).toBeGreaterThan(1.85);
    run(film, 6);
    expect(readPath(film)).toHaveLength(0);
    expect(film.isMoving).toBe(false);
  });

  it("carries Berlin to the other side, around the ball and not through it", () => {
    begin();
    run(film, 10);
    const home = readPlace(film, 0);
    const { berlin } = learned.begin;
    const onEnd = vi.fn<(position: Vector) => void>();
    film.carryBerlin(berlin, onEnd);
    expect(film.isCarrying).toBe(true);
    for (let time = 0; time < 3 && !onEnd.mock.calls.length; time += FRAME) {
      film.advance(FRAME);
      expect(Math.hypot(...readPlace(film, 0))).toBeGreaterThan(0.95);
    }
    const [[end] = []] = onEnd.mock.calls;
    expect(end && measureWay(end, home)).toBeGreaterThan(1.95);
    expect(film.isCarrying).toBe(false);
    // The machine has its own idea of size and direction.
    const [x, y, z] = film.toMachine(home);
    const machine = learned.moments.at(-1)?.positions ?? [];
    expect(measureWay([x, y, z], [machine[0] ?? 0, machine[1] ?? 0, machine[2] ?? 0])).toBeLessThan(
      0.02,
    );
  });
});

interface Disc {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** Path2D is missing in jsdom. This one remembers its discs. */
class PathStub {
  readonly discs: Disc[] = [];
  moveTo(): void {
    // Only the discs count.
  }
  arc(x: number, y: number, radius: number): void {
    this.discs.push({ x, y, radius });
  }
}

describe("the Earth without a graphics card", () => {
  const VIEW = { width: 500, height: 500, azimuth: 0.4, elevation: 0.38, marked: 3 };
  /** All discs with their colour, the ends of all lines, and the rings. */
  const draw = (film: EarthFilm) => {
    const discs: (Disc & { readonly light: number; readonly colour: string })[] = [];
    const rings: (readonly number[])[] = [];
    const lineTo = vi.fn();
    const context = {
      fillStyle: "",
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo,
      stroke: vi.fn(),
      fill: (path?: PathStub) => {
        const colour = context.fillStyle;
        const light = Number(/, ([\d.]+)\)$/.exec(colour)?.[1] ?? 1);
        for (const disc of path?.discs ?? []) discs.push({ ...disc, light, colour });
      },
      arc: (...circle: number[]) => rings.push(circle),
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
    };
    drawFlatEarth(context as unknown as CanvasRenderingContext2D, film, HALF_PLACES, VIEW);
    return { discs, rings, lineTo };
  };
  /** Where the flat picture should have a place, after the camera of the solid one. */
  const project = (film: EarthFilm, place: number) => {
    const camera = { decades: metresToDecades(4.2), fold: 1, target: [0, 0, 0] } as const;
    const sight = createSight({ ...camera, azimuth: 0.4, elevation: 0.38 }, { ...VIEW, ratio: 1 });
    const size = (VIEW.width * 0.41 * 4.2) / sight.focal;
    const seen = sight.project(readPlace(film, place)) ?? { x: 0, y: 0 };
    return { x: 250 + (seen.x - 250) * size, y: 250 + (seen.y - 250) * size };
  };
  const findDiscs = <D extends Disc>(discs: readonly D[], { x, y }: Pick<Disc, "x" | "y">) =>
    discs.filter((disc) => Math.hypot(disc.x - x, disc.y - y) < 0.01);
  let film: EarthFilm;
  beforeEach(() => {
    vi.stubGlobal("Path2D", PathStub);
    film = new EarthFilm(HALF_PLACES.length);
    film.begin({ known: learned.begin.shown, pacing: "knot", isBall: true });
    film.add(learned.moments);
  });

  it("shows every place exactly where the solid picture has it", () => {
    film.settle();
    const { discs } = draw(film);
    HALF_PLACES.forEach((_, place) => {
      expect(findDiscs(discs, project(film, place)).length).toBeGreaterThan(0);
    });
  });

  it("consists of nothing but lights once the Earth is found", () => {
    film.jumpTo(60);
    run(film, 0.2);
    expect(draw(film).lineTo).toHaveBeenCalled();
    film.settle();
    expect(draw(film).lineTo).not.toHaveBeenCalled();
  });

  it("lets the far side of the ball shimmer through", () => {
    film.settle();
    const { discs } = draw(film);
    const shine = (name: string) => {
      const place = HALF_PLACES.findIndex((city) => city.name === name);
      return Math.max(...findDiscs(discs, project(film, place)).map(({ light }) => light));
    };
    expect(shine("Kairo")).toBeGreaterThan(0.9);
    expect(shine("Lima")).toBeGreaterThan(0.05);
    expect(shine("Lima")).toBeLessThan(shine("Kairo") / 3);
  });

  it("puts a ring around the chosen place", () => {
    film.settle();
    const { x, y } = project(film, VIEW.marked);
    const [ringX = 0, ringY = 0] = draw(film).rings.at(-1) ?? [];
    expect(Math.hypot(ringX - x, ringY - y)).toBeLessThan(0.01);
  });

  it("shows the way of Berlin as well", () => {
    film.settle();
    film.begin({ known: returned.begin.shown, pacing: "pull", isBall: true });
    film.add(returned.moments);
    run(film, 2.5);
    const warm = draw(film).discs.filter(({ colour }) => colour.includes("255, 180, 94"));
    expect(warm).toHaveLength(readPath(film).length);
  });
});

describe("the solid Earth", () => {
  const never = new AbortController().signal;
  const createView = (gl: WebGL2RenderingContext, changes: Partial<SceneView> = {}): SceneView => ({
    ...createSight(
      { decades: metresToDecades(4.2), azimuth: 0.3, elevation: 0.4, fold: 1, target: [0, 0, 0] },
      { width: 800, height: 600, ratio: 1 },
    ),
    gl,
    seconds: 0,
    step: FRAME,
    isCalm: false,
    quality: 3,
    share: 1,
    ...changes,
  });
  const createFilm = () => {
    const film = new EarthFilm(HALF_PLACES.length);
    film.begin({ known: learned.begin.shown, pacing: "knot", isBall: true });
    film.add(learned.moments);
    return film;
  };

  it("draws nothing until there is a film, and then lets it run", async () => {
    const card = createGraphicsCard();
    const scene = await createEarthScene(card.gl, never);
    scene?.draw(createView(card.gl));
    expect(card.list("drawArraysInstanced")).toHaveLength(0);
    expect(scene?.isMoving()).toBe(false);
    const film = createFilm();
    scene?.play(film, HALF_PLACES);
    expect(scene?.isMoving()).toBe(true);
    scene?.draw(createView(card.gl, { step: 0.1 }));
    expect(card.list("drawArraysInstanced").length).toBeGreaterThan(2);
    for (let picture = 0; picture < 120; picture += 1) {
      scene?.draw(createView(card.gl, { step: 0.1 }));
    }
    expect(film.isOver).toBe(true);
    expect(scene?.isMoving()).toBe(false);
  });

  it("sends the places to the graphics card only when they have changed", async () => {
    const card = createGraphicsCard();
    const scene = await createEarthScene(card.gl, never);
    scene?.play(createFilm(), HALF_PLACES);
    scene?.draw(createView(card.gl, { isCalm: true }));
    const sent = card.list("texSubImage2D").length;
    expect(sent).toBeGreaterThan(0);
    scene?.draw(createView(card.gl, { isCalm: true }));
    expect(card.list("texSubImage2D")).toHaveLength(sent);
  });

  it("tells the graphics card which light somebody means", async () => {
    const card = createGraphicsCard();
    const scene = await createEarthScene(card.gl, never);
    scene?.play(createFilm(), HALF_PLACES);
    scene?.mark(7);
    scene?.draw(createView(card.gl));
    expect(card.list("uniform1i")).toContainEqual(["uniform1i", "marked", 7]);
  });

  it("dazzles only while all lights are one spark", async () => {
    const card = createGraphicsCard();
    const scene = await createEarthScene(card.gl, never);
    const film = createFilm();
    scene?.play(film, HALF_PLACES);
    const view = createView(card.gl);
    film.advance(FRAME);
    const spark = scene?.getFinish?.(view).bloom ?? 0;
    film.settle();
    expect(scene?.getFinish?.(view).bloom).toBeLessThan(spark);
  });

  it("is finished in one picture for people who want no motion", async () => {
    const card = createGraphicsCard();
    const scene = await createEarthScene(card.gl, never);
    const film = createFilm();
    scene?.play(film, HALF_PLACES);
    scene?.draw(createView(card.gl, { isCalm: true, step: 0 }));
    expect(film.step).toBe(1_000);
    expect(scene?.isMoving()).toBe(false);
  });

  it("leaves nothing behind on the graphics card", async () => {
    const card = createGraphicsCard();
    const scene = await createEarthScene(card.gl, never);
    scene?.play(createFilm(), HALF_PLACES);
    scene?.play(createFilm(), HALF_PLACES);
    scene?.draw(createView(card.gl));
    scene?.dispose();
    expect(card.getLeftovers()).toEqual([]);
  });

  it("gives up if nobody waits for it any more", async () => {
    await expect(
      createEarthScene(createGraphicsCard().gl, AbortSignal.abort()),
    ).resolves.toBeNull();
  });
});

/** Stands for the worker: a test says what the machine finds, so every ending can be seen. */
const machine = vi.hoisted((): { commands: unknown[]; report: (report: unknown) => void } => ({
  commands: [],
  report: vi.fn(),
}));
vi.mock("../../../lib/backgroundWork", () => ({
  startBackgroundWork: ({ onReport }: { onReport: (report: unknown) => void }) => {
    machine.report = onReport;
    return { send: (command: unknown) => machine.commands.push(command), stop: vi.fn() };
  },
  serveTask: vi.fn(),
}));

const getCommand = () => machine.commands.at(-1) as EarthCommand;

interface Ending {
  readonly median?: number;
  readonly isMirrored?: boolean;
  /** Kilometres that Berlin is off at the beginning and at the end. */
  readonly berlin?: readonly [before: number, after: number];
}

/** Answers the last command as the machine would, with places that are right and errors as wished. */
function answer({ median = 83, isMirrored = false, berlin }: Ending = {}) {
  const command = getCommand();
  const isPull = command.kind === "pull";
  const experiment = isPull ? null : command.experiment;
  const first = isPull ? 1_000 : 0;
  const last = isPull ? 1_400 : experiment?.beginsNear ? 1_500 : 1_000;
  const truth = PLACES.map(({ longitude, latitude }) => toDirection(longitude, latitude));
  const describeMoment = (step: number, size: number, error: number, own: number): EarthMoment => {
    const errors = new Float32Array(PLACES.length).fill(error);
    errors[0] = own;
    return {
      step,
      positions: Float32Array.from(truth.flat(), (value) => value * size),
      strains: new Float32Array(2),
      median: error,
      worst: error,
      errors,
      isMirrored: isMirrored && step === last,
      rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      centre: [0, 0, 0],
      radius: size,
    };
  };
  const pairs = ((experiment?.perPlace ?? 40) * PLACES.length) / 2;
  act(() => {
    machine.report({
      kind: "begin",
      run: command.run,
      shown: { threads: Uint16Array.of(0, 1, 2, 3), lengths: Float32Array.of(0.06, 0.4) },
      berlin: { threads: Uint16Array.of(0, 1, 0, 2), lengths: Float32Array.of(0.06, 0.14) },
      brief: {
        places: PLACES.length,
        pairs,
        batch: 8_000,
        numbers: 10_124,
        operationsPerStep: 1_651_621,
        first,
        last,
      },
    } satisfies EarthReport);
    machine.report({
      kind: "moments",
      run: command.run,
      seconds: 1.3,
      moments: isPull
        ? [
            describeMoment(first, 1, median, berlin?.[0] ?? 0),
            describeMoment(last, 1, median, berlin?.[1] ?? 0),
          ]
        : [
            describeMoment(first, 0.08, 9_769, 9_769),
            describeMoment(last, 1, median, berlin?.[1] ?? median),
          ],
    } satisfies EarthReport);
  });
}

/** A stage that shows nothing, but knows where everything would be. */
function createStage() {
  const sight = createSight(
    { decades: metresToDecades(4.2), azimuth: 0.3, elevation: 0.3, fold: 1, target: [0, 0, 0] },
    { width: 800, height: 800, ratio: 1 },
  );
  let film: EarthFilm | null = null;
  let handler: PointerHandler | null = null;
  const fly = vi.fn<SceneStage["fly"]>();
  const show = vi.fn<SceneStage["show"]>();
  const setDrift = vi.fn<SceneStage["setDrift"]>();
  const scene = {
    play: (played: EarthFilm) => {
      film = played;
    },
    mark: vi.fn(),
    draw: vi.fn(),
    isMoving: () => false,
    dispose: vi.fn(),
  };
  const stage: SceneStage = {
    load: (() => Promise.resolve(scene)) as unknown as SceneStage["load"],
    show,
    fly,
    setDrift,
    setCentre: vi.fn(),
    setMotion: vi.fn(),
    setPointerHandler: (next) => {
      handler = next;
    },
    project: sight.project,
    getSight: () => sight,
    wake: vi.fn(),
    dispose: vi.fn(),
  };
  const getFilm = () => {
    if (!film) throw new Error("The scene has got no film.");
    return film;
  };
  return {
    stage,
    fly,
    show,
    setDrift,
    getFilm,
    getHandler: () => handler,
    /** Lets the film run, as the stage would do. */
    play: (seconds: number) => {
      run(getFilm(), seconds);
    },
    point: (kind: StagePointer["kind"], place: Vector) => {
      const { x, y } = sight.project(place) ?? { x: 0, y: 0 };
      let isHeld = false;
      act(() => {
        isHeld = handler?.({ kind, x, y }, sight) ?? false;
      });
      return isHeld;
    },
  };
}

describe("the place of the globe", () => {
  /** Radius of the globe in pixels as the camera sees it, and where its middle is. */
  const see = (width: number, height: number, box: Parameters<typeof fitEarth>[0]) => {
    const { centre, distance } = fitEarth(box, { width, height });
    const camera = { decades: metresToDecades(distance), fold: 1, target: [0, 0, 0] } as const;
    const { focal } = createSight(
      { ...camera, azimuth: 0, elevation: 0 },
      { width, height, ratio: 1 },
    );
    const radius = focal / Math.sqrt(distance ** 2 - 1);
    return { x: centre[0] * width, y: centre[1] * height, radius };
  };

  it.each([
    [923, 940, { offsetLeft: 432, offsetTop: 24, offsetWidth: 479, offsetHeight: 836 }],
    [1440, 900, { offsetLeft: 584, offsetTop: 24, offsetWidth: 832, offsetHeight: 740 }],
    [390, 844, { offsetLeft: 12, offsetTop: 56, offsetWidth: 366, offsetHeight: 363 }],
  ])("holds all of it in a window of %d by %d", (width, height, box) => {
    const { x, y, radius } = see(width, height, box);
    expect(x - radius).toBeGreaterThan(box.offsetLeft);
    expect(x + radius).toBeLessThan(box.offsetLeft + box.offsetWidth);
    expect(y - radius).toBeGreaterThan(box.offsetTop);
    expect(y + radius).toBeLessThan(box.offsetTop + box.offsetHeight);
    // And it uses what is there.
    expect(2 * radius).toBeGreaterThan(Math.min(box.offsetWidth, box.offsetHeight) * 0.9);
  });

  it("stands in the middle where nothing has a size yet", () => {
    const box = { offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 0 };
    expect(fitEarth(box, { width: 0, height: 0 }).centre).toEqual([0.5, 0.5]);
  });
});

describe("the exhibit", () => {
  beforeEach(() => {
    machine.commands.length = 0;
    vi.resetModules();
    stubContexts(400);
    vi.stubGlobal("Path2D", PathStub);
  });

  const open = async (stage: SceneStage | null = null, isCalm = true) => {
    const { default: EarthExhibit } = await import("./EarthExhibit");
    const onSettled = vi.fn();
    const goTo = vi.fn();
    const view = render(
      <EarthExhibit
        change="cut"
        goTo={goTo}
        isCalm={isCalm}
        onSettled={onSettled}
        openLanguage={vi.fn()}
        stage={stage}
      />,
    );
    return { ...view, onSettled, goTo };
  };
  /** With a finished globe on a stage. */
  const openStage = async (ending?: Ending) => {
    const theatre = createStage();
    const view = await open(theatre.stage, false);
    answer(ending);
    await waitFor(() => {
      theatre.play(12);
    });
    await screen.findByRole("button", { name: EARTH_TEXTS.againButton });
    return { ...theatre, ...view };
  };
  const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

  it("begins to learn with the code, says what it got and then what it found", async () => {
    const { onSettled } = await open();
    expect(getCommand()).toMatchObject({
      kind: "learn",
      experiment: { kind: "globe", perPlace: 40, seed: 4, isHalf: false },
    });
    expect(screen.getByText(EARTH_TEXTS.waiting)).toBeInTheDocument();
    expect(onSettled).not.toHaveBeenCalled();
    answer();
    expect(
      await screen.findByText("Das bekam sie: 67.320 Entfernungen zwischen 3.366 Orten."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/^Das fand sie: eine Kugel\. .* höchstens 83\sKilometer/),
    ).toBeInTheDocument();
    expect(await screen.findByText(/^Fertig nach 1,3\sSekunden Rechenzeit/)).toBeInTheDocument();
    expect(onSettled).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: EARTH_TEXTS.heading })).toBeInTheDocument();
  });

  it("explains a failed start and never calls it a success", async () => {
    await open();
    answer({ median: 650 });
    expect(await screen.findByText(EARTH_TEXTS.failed)).toBeInTheDocument();
    expect(screen.queryByText(/Das fand sie/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: EARTH_TEXTS.pullButton })).toBeDisabled();
    await press(EARTH_TEXTS.againButton);
    expect(getCommand()).toMatchObject({ kind: "learn", experiment: { perPlace: 40 } });
    answer();
    expect(await screen.findByText(/^Das fand sie/)).toBeInTheDocument();
  });

  it("says it if the Earth has come out mirrored", async () => {
    await open();
    answer({ isMirrored: true });
    expect(await screen.findByText(EARTH_TEXTS.mirrored)).toBeInTheDocument();
    expect(screen.queryByText(EARTH_TEXTS.bridge)).not.toBeInTheDocument();
  });

  it("learns from a flat map, and from the globe again", async () => {
    await open();
    answer();
    const button = await screen.findByRole("button", { name: EARTH_TEXTS.flatButton });
    await userEvent.click(button);
    expect(getCommand()).toMatchObject({ experiment: { kind: "flat", perPlace: 40 } });
    expect(button).toHaveAttribute("aria-pressed", "true");
    answer({ median: 300 });
    expect(await screen.findByText(EARTH_TEXTS.flatResult)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: EARTH_TEXTS.pullButton })).toBeDisabled();
    await userEvent.click(button);
    expect(getCommand()).toMatchObject({ experiment: { kind: "globe" } });
  });

  it("fails with 10 distances per place, and succeeds with a good beginning", async () => {
    await open();
    answer();
    await userEvent.click(await screen.findByRole("button", { name: EARTH_TEXTS.fewButton }));
    expect(getCommand()).toMatchObject({ experiment: { perPlace: 10, beginsNear: false } });
    answer({ median: 8_351 });
    expect(await screen.findByText(EARTH_TEXTS.fewResult)).toBeInTheDocument();
    await press(EARTH_TEXTS.nearButton);
    expect(getCommand()).toMatchObject({ experiment: { perPlace: 10, beginsNear: true } });
    answer({ median: 141 });
    expect(await screen.findByText(/im Mittel auf 141\sKilometer/)).toBeInTheDocument();
  });

  it("does not listen to a run that nobody waits for any more", async () => {
    await open();
    const [late] = machine.commands;
    answer();
    await userEvent.click(await screen.findByRole("button", { name: EARTH_TEXTS.flatButton }));
    machine.commands.push(late);
    answer({ median: 650 });
    expect(screen.queryByText(EARTH_TEXTS.failed)).not.toBeInTheDocument();
    expect(screen.queryByText(EARTH_TEXTS.flatResult)).not.toBeInTheDocument();
  });

  it("makes the same choice in the list, with a tap and by pointing", async () => {
    const { fly, getFilm, point } = await openStage();
    const nairobi = PLACES.findIndex(({ name }) => name === "Nairobi");
    const list = screen.getByRole("combobox", { name: EARTH_TEXTS.placeLabel });
    await userEvent.selectOptions(list, "Nairobi");
    expect(fly).toHaveBeenLastCalledWith(
      expect.objectContaining({ azimuth: expect.closeTo((36.82 * Math.PI) / 180, 5) as number }),
    );
    expect(await screen.findByText(/^Nairobi liegt 83\skm daneben\.$/)).toBeInTheDocument();
    const label = () => document.querySelector(".earth-label")?.textContent;
    const chosen = label();
    expect(chosen).toMatch(/Nairobi.*83\skm daneben/);

    await userEvent.selectOptions(list, EARTH_TEXTS.noPlace);
    expect(label()).toBeUndefined();
    point("tap", readPlace(getFilm(), nairobi));
    expect(label()).toBe(chosen);
    expect(list).toHaveValue(String(nairobi));

    await userEvent.selectOptions(list, EARTH_TEXTS.noPlace);
    point("hover", readPlace(getFilm(), nairobi));
    expect(label()).toBe(chosen);
    point("leave", [0, 0, 0]);
    expect(label()).toBeUndefined();
  });

  it("does not choose what lies behind the ball", async () => {
    const { getFilm, point } = await openStage();
    const sydney = PLACES.findIndex(({ name }) => name === "Sydney");
    point("tap", readPlace(getFilm(), sydney));
    expect(document.querySelector(".earth-label")?.textContent ?? "").not.toContain("Sydney");
  });

  it("lets a hand put Berlin elsewhere, and says how it came back", async () => {
    const { getFilm, play, point } = await openStage();
    const berlin = readPlace(getFilm(), 0);
    const nairobi = readPlace(getFilm(), 3);
    expect(point("press", nairobi)).toBe(false);
    expect(point("press", berlin)).toBe(true);
    point("drag", nairobi);
    expect(measureWay(readPlace(getFilm(), 0), nairobi)).toBeLessThan(0.1);
    point("release", nairobi);
    const command = getCommand();
    expect(command.kind).toBe("pull");
    if (command.kind === "pull") expect(measureWay(command.position, nairobi)).toBeLessThan(0.1);
    answer({ berlin: [6_370, 63] });
    play(6);
    expect(
      await screen.findByText(
        /^Berlin lag 6\.370\sKilometer falsch\. Nach 400 Runden sind es noch 63\./,
      ),
    ).toBeInTheDocument();
  });

  it("leaves Berlin where it is if the hand has hardly moved", async () => {
    const { getFilm, point } = await openStage();
    const berlin = readPlace(getFilm(), 0);
    const count = machine.commands.length;
    point("press", berlin);
    point("drag", [berlin[0] + 0.02, berlin[1], berlin[2]]);
    point("release", berlin);
    expect(machine.commands).toHaveLength(count);
    expect(measureWay(readPlace(getFilm(), 0), berlin)).toBeLessThan(1e-6);
    expect(screen.getByRole("button", { name: EARTH_TEXTS.pullButton })).toBeEnabled();
  });

  it("sends Berlin to the other side with a button as well", async () => {
    const { fly, getFilm, play } = await openStage();
    const berlin = readPlace(getFilm(), 0);
    await press(EARTH_TEXTS.pullButton);
    expect(screen.getByRole("button", { name: EARTH_TEXTS.pullButton })).toBeDisabled();
    act(() => {
      play(2);
    });
    const command = getCommand();
    expect(command.kind).toBe("pull");
    if (command.kind === "pull") expect(measureWay(command.position, berlin)).toBeGreaterThan(1.9);
    // The camera turns to where it comes home, and its name stays with it.
    await waitFor(() => {
      expect(fly).toHaveBeenLastCalledWith(
        expect.objectContaining({ azimuth: expect.closeTo(0.035, 2) as number }),
        expect.any(Number),
      );
    });
    expect(document.querySelector(".earth-berlin")).toBeInTheDocument();
  });

  it("begins close to the knot, and lets the Earth turn only when it is finished", async () => {
    const theatre = createStage();
    await open(theatre.stage, false);
    await waitFor(() => {
      expect(theatre.show).toHaveBeenCalled();
    });
    const [, first] = theatre.show.mock.calls[0] ?? [];
    const [goal, seconds] = theatre.fly.mock.calls[0] ?? [];
    expect(first?.distance).toBeLessThan(goal?.distance ?? 0);
    expect(seconds).toBeGreaterThan(5);
    await waitFor(() => {
      expect(theatre.setDrift).toHaveBeenLastCalledWith(0);
    });
    answer();
    act(() => {
      theatre.play(12);
    });
    await screen.findByText(/^Das fand sie/);
    expect(theatre.setDrift.mock.lastCall?.[0]).not.toBe(0);
  });

  it("gives the stage back when it goes", async () => {
    const { getHandler, setDrift, unmount } = await openStage();
    expect(getHandler()).not.toBeNull();
    unmount();
    expect(getHandler()).toBeNull();
    expect(setDrift).toHaveBeenLastCalledWith(0);
  });

  it("shows four finished pictures and turns in steps if nobody wants motion", async () => {
    const theatre = createStage();
    await open(theatre.stage);
    answer();
    await waitFor(() => {
      theatre.getFilm().settle();
    });
    const list = await screen.findByRole("list", { name: EARTH_TEXTS.stills });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual(["Runde 0", "Runde 60", "Runde 160", "Runde 1.000"]);
    await press(EARTH_TEXTS.turnRight);
    const [shot] = theatre.fly.mock.lastCall ?? [];
    expect(shot?.azimuth).toBeCloseTo(0.3 + Math.PI / 6);
    await press(EARTH_TEXTS.turnLeft);
    expect(theatre.fly.mock.lastCall?.[0].azimuth).toBeCloseTo(0.3 - Math.PI / 6);
  });

  it("has a flat picture with words where there is no stage", async () => {
    await open();
    answer();
    expect(await screen.findByRole("img", { name: /^Das fand sie: eine Kugel/ })).toBeVisible();
    await userEvent.selectOptions(screen.getByRole("combobox"), "Tokio");
    expect(await screen.findByText(/^Tokio liegt 83\skm daneben\.$/)).toBeInTheDocument();
  });

  it("tells more to whoever asks, and leads on", async () => {
    stubDialogs();
    const { goTo } = await open();
    answer();
    await screen.findByText(/^Das fand sie/);
    await press("Genauer");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Zusammen 10.124 Zahlen.");
    expect(dialog).toHaveTextContent("Dein Gerät hat dafür 1,3 Sekunden gerechnet");
    expect(within(dialog).getAllByRole("link")).toHaveLength(3);
    await press("Schließen");
    await press(EARTH_TEXTS.next);
    expect(goTo).toHaveBeenCalledWith("net");
  });
});
