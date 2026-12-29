import { useEffect, useState, useSyncExternalStore } from "react";
import type { StepResult } from "../../../domain/learning/oneStep";
import { NUMBER_COUNT } from "../../../domain/learning/windowNet";
import { startBackgroundWork, type BackgroundWork } from "../../../lib/backgroundWork";
import type { SceneChange, SceneStage, Shot } from "../../../stage/scene";
import workerAddress from "./ball.worker.ts?worker&url";
import { BALL_LIMITS, canShowBoth, createBallScene, placeBall, type BallScene } from "./ballScene";
import {
  chooseMoments,
  createBallTask,
  LESSON,
  type BallCommand,
  type BallReport,
  type Mistake,
} from "./ballTask";

/** A whole training, to look back at. */
export interface BallRecord {
  /** Which steps were kept, from the beginning, 0, to the end. */
  readonly steps: Uint16Array;
  /** One row of numbers for each of them, see `windowNet.ts`. */
  readonly numbers: Float32Array;
  /** Share of new digits that the network recognised at each moment. */
  readonly accuracy: Float32Array;
  readonly busySeconds: number;
  readonly operations: number;
}

export interface ShortNet {
  readonly numbers: Float32Array;
  readonly known: number;
  readonly fresh: number;
}

/** What the network has learned from one mistake, in steps of these sizes. */
export interface Learned {
  readonly mistake: number;
  readonly sizes: readonly number[];
  readonly step: StepResult;
}

export interface BallState {
  readonly record: BallRecord;
  /** How many moments have already been reached. What comes after them is still empty. */
  readonly reached: number;
  readonly isDone: boolean;
  /** The network with too few examples. `null` until somebody has asked for it. */
  readonly short: ShortNet | null;
  /** By digit, how well all ten are recognised without its windows. */
  readonly switchedOff: ReadonlyMap<number, Float32Array>;
  /**
   * Digits that the finished network gets wrong, as far as they are found. Good lessons come first,
   * and among them those whose two answers can be seen together.
   */
  readonly mistakes: readonly Mistake[];
  readonly learned: Learned | null;
  /** How well the finished network recognises each digit. Known with the first step from there. */
  readonly rates: Float32Array | null;
}

/** 62 and 32 moments. The second one is for devices that have little time and memory. */
const MOMENTS = { usual: 64, few: 33 } as const;
const FEWEST_CORES = 4;
/** Milliseconds, so that the Earth keeps the processor for its last pictures. */
const PATIENCE = 400;

function createState(): BallState {
  const cores = navigator.hardwareConcurrency;
  const steps = chooseMoments(cores > FEWEST_CORES ? MOMENTS.usual : MOMENTS.few);
  return {
    record: {
      steps,
      numbers: new Float32Array(steps.length * NUMBER_COUNT),
      accuracy: new Float32Array(steps.length),
      busySeconds: 0,
      operations: 0,
    },
    reached: 0,
    isDone: false,
    short: null,
    switchedOff: new Map(),
    mistakes: [],
    learned: null,
    rates: null,
  };
}

/** One training for the whole visit. It goes on while the visitor looks at something else. */
let state: BallState | null = null;
let work: BackgroundWork<BallCommand> | null = null;
let timer: number | undefined;
/** What was asked for besides the training, in case the worker is lost. */
const wishes: BallCommand[] = [];
const listeners = new Set<() => void>();

const getState = (): BallState => (state ??= createState());

function change(news: Partial<BallState>): void {
  state = { ...getState(), ...news };
  for (const notify of listeners) notify();
}

const rate = ({ isGood, said, digit }: Mistake): number =>
  (isGood ? 2 : 0) + (canShowBoth(said, digit) ? 1 : 0);

function receive(report: BallReport): void {
  const { record, switchedOff, mistakes, rates } = getState();
  if (report.kind === "moments") {
    const { moments, busySeconds, operations } = report;
    for (const { index, numbers, accuracy } of moments) {
      record.numbers.set(numbers, index * NUMBER_COUNT);
      record.accuracy[index] = accuracy;
    }
    const reached = (moments.at(-1)?.index ?? 0) + 1;
    change({
      record: { ...record, busySeconds, operations },
      reached,
      isDone: reached === record.steps.length,
    });
  } else if (report.kind === "short") {
    const { numbers, known, fresh } = report;
    change({ short: { numbers, known, fresh } });
  } else if (report.kind === "switchedOff") {
    change({ switchedOff: new Map(switchedOff).set(report.digit, report.rates) });
  } else if (report.kind === "mistake") {
    const { mistake } = report;
    // A lost worker begins its search again.
    const others = mistakes.filter(({ index }) => index !== mistake.index);
    change({ mistakes: [...others, mistake].sort((a, b) => rate(b) - rate(a)) });
  } else {
    const { mistake, sizes, step } = report;
    const start = sizes.length === 1 ? step.ratesBefore : null;
    // They never change again, so whoever draws them is not told about the same ones twice.
    change({ learned: { mistake, sizes, step }, rates: rates ?? start });
  }
}

/** Begins the training, or does nothing if it has begun. */
export function startBall(): void {
  window.clearTimeout(timer);
  if (work) return;
  const start: BallCommand = { kind: "train", moments: getState().record.steps };
  work = startBackgroundWork({
    address: workerAddress,
    name: "glass-ball",
    createTask: createBallTask,
    onReport: receive,
    getRestart: () => [start, ...wishes],
  });
  work.send(start);
}

export function startBallSoon(): void {
  if (work || timer !== undefined) return;
  timer = window.setTimeout(startBall, PATIENCE);
}

function wish(command: BallCommand): void {
  startBall();
  wishes.push(command);
  work?.send(command);
}

/** Trains the second network. The answer comes with the state. */
export function askForShortNet(): void {
  if (!wishes.some(({ kind }) => kind === "trainShort")) wish({ kind: "trainShort" });
}

/** Tests the network without the windows of a digit. The answer comes with the state. */
export function askWithout(digit: number): void {
  const isAsked = wishes.some((other) => other.kind === "switchOff" && other.digit === digit);
  if (!isAsked) wish({ kind: "switchOff", digit });
}

/** Looks for digits that the finished network gets wrong. They come one by one with the state. */
export function askForMistakes(): void {
  if (!wishes.some(({ kind }) => kind === "findMistakes")) wish({ kind: "findMistakes" });
}

/** Lets the finished network learn from one mistake. A later wish takes the place of this one. */
export function askToLearn(mistake: number, sizes: readonly number[]): void {
  const before = wishes.findIndex(({ kind }) => kind === "learn");
  const last = wishes[before];
  const isAsked =
    last?.kind === "learn" && last.mistake === mistake && last.sizes.join() === sizes.join();
  if (isAsked) return;
  if (last) wishes.splice(before, 1);
  wish({ kind: "learn", mistake, sizes });
}

/** The numbers of a moment, or those of the last one before it that has been reached. */
export const getNumbers = ({ record }: BallState, moment: number): Float32Array =>
  record.numbers.subarray(moment * NUMBER_COUNT, (moment + 1) * NUMBER_COUNT);

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export const useBall = (): BallState => useSyncExternalStore(subscribe, getState);

/** Steps of the training that are marked in the cut. */
export const RING_STEPS = [10, 30, 100, 300] as const;

/** Where a step lies between the kept moments, as a number with a fraction. */
export function findMoment({ steps }: Pick<BallRecord, "steps">, step: number): number {
  const after = steps.findIndex((kept) => kept >= step);
  const [low, high] = [steps[after - 1] ?? 0, steps[after] ?? LESSON.steps];
  return after <= 0 ? 0 : after - (high - step) / (high - low);
}

/** Sends the camera there, or puts the scene on the stage if `change` says how. */
export function showBall(
  stage: SceneStage,
  scene: BallScene,
  wanted: Shot,
  reach: number,
  change: SceneChange | null,
): void {
  const words = document.querySelector(".exhibit-text")?.getBoundingClientRect();
  const { shot, centre } = placeBall(wanted, stage.getSight(), words?.right ?? 0, reach);
  stage.setCentre(centre);
  if (change) stage.show(scene, shot, BALL_LIMITS, change);
  else stage.fly(shot);
}

const SCENE_KEY = "glass-ball";
/** Sheets that are painted between two pictures. All at once would hold up a flight. */
const SHEETS_AT_ONCE = 4;
/** How many moments each scene has got. Scenes outlive the exhibits that show them. */
const fed = new WeakMap<BallScene, number>();

/**
 * The scene of the ball on this stage, with every moment that has been reached. `null` until it can
 * show the first one.
 */
export function useBallScene(stage: SceneStage | null, isCalm: boolean): BallScene | null {
  const { record, reached } = useBall();
  const { steps, numbers } = record;
  const [loaded, setLoaded] = useState<{ stage: SceneStage; scene: BallScene } | null>(null);
  const [isFed, setIsFed] = useState(false);

  useEffect(() => {
    if (!stage) return undefined;
    const stopper = new AbortController();
    void stage.load(SCENE_KEY, createBallScene, stopper.signal).then((scene) => {
      if (scene) setLoaded({ stage, scene });
    });
    return () => {
      stopper.abort();
    };
  }, [stage]);

  // A stage that is gone has taken its scenes with it.
  const scene = loaded?.stage === stage ? loaded.scene : null;

  useEffect(() => {
    if (!scene || reached === 0) return undefined;
    let request = 0;
    const feed = () => {
      let next = fed.get(scene) ?? 0;
      if (next === 0) scene.setRings(RING_STEPS.map((step) => findMoment({ steps }, step)));
      const end = isCalm ? reached : Math.min(reached, next + SHEETS_AT_ONCE);
      for (; next < end; next += 1) {
        const row = numbers.subarray(next * NUMBER_COUNT, (next + 1) * NUMBER_COUNT);
        scene.setLayer(next, row, steps.length);
      }
      fed.set(scene, Math.max(next, fed.get(scene) ?? 0));
      setIsFed(true);
      stage?.wake();
      if (next < reached) request = requestAnimationFrame(feed);
    };
    request = requestAnimationFrame(feed);
    return () => {
      cancelAnimationFrame(request);
    };
  }, [stage, scene, reached, isCalm, steps, numbers]);

  return isFed ? scene : null;
}

/** Translates the picture of the ball in advance, so that nobody has to wait for it later. */
export function loadBallScene(stage: SceneStage): void {
  void stage.load(SCENE_KEY, createBallScene, new AbortController().signal);
}
