import {
  EarthNet,
  FROM_ELSEWHERE,
  FROM_KNOT,
  FROM_NEAR,
  getRate,
  type DistanceKind,
  type EarthFit,
  type Schedule,
} from "../../../domain/learning/earthNet";
import { HALF_OF_PLACES, PLACES } from "../../../domain/learning/places";
import type { Task } from "../../../lib/backgroundWork";
import type { Vector } from "../../../lib/matrix";

/** What a machine learns from, and how it begins. */
export interface EarthExperiment {
  readonly kind: DistanceKind;
  readonly perPlace: 40 | 10;
  readonly beginsNear: boolean;
  readonly seed: number;
  /** Slow devices work with half of the places and half of the pairs in every step. */
  readonly isHalf: boolean;
}

/** `run` counts what was asked for. Reports of an older run come too late and are thrown away. */
export type EarthCommand =
  | { readonly kind: "learn"; readonly run: number; readonly experiment: EarthExperiment }
  /** Puts Berlin somewhere else, in the space of the machine, and lets it learn on. */
  | { readonly kind: "pull"; readonly run: number; readonly position: Vector };

/** A real state on the way. */
export interface EarthMoment extends Omit<EarthFit, "errors"> {
  readonly step: number;
  /** Three numbers per place, in the space of the machine. */
  readonly positions: Float32Array;
  /** Kilometres for every place. */
  readonly errors: Float32Array;
  /** How far the machine is off for each thread. Positive if it takes the way for too long. */
  readonly strains: Float32Array;
}

/** What a machine gets and how it works, in numbers. */
export interface EarthBrief {
  readonly places: number;
  readonly pairs: number;
  /** Distances that it compares in every step. */
  readonly batch: number;
  /** What it can change: three numbers per place and those of its small network. */
  readonly numbers: number;
  readonly operationsPerStep: number;
  /** The first and the last step of this run. */
  readonly first: number;
  readonly last: number;
}

/** What people have told the machine. */
export interface KnownDistances {
  /** Two places per distance. */
  readonly threads: Uint16Array;
  /** 1 is the longest that there is, half around the Earth. */
  readonly lengths: Float32Array;
}

export type EarthReport =
  | {
      readonly kind: "begin";
      readonly run: number;
      /** Chosen from the distances that it knows. */
      readonly shown: KnownDistances;
      /** All that it knows about Berlin. */
      readonly berlin: KnownDistances;
      readonly brief: EarthBrief;
    }
  | {
      readonly kind: "moments";
      readonly run: number;
      readonly moments: readonly EarthMoment[];
      /** Time for learning alone, since the run began. */
      readonly seconds: number;
    };

const THREADS = { all: 700, half: 250 } as const;
/** A prime number, so no thread is chosen twice. */
const SCATTER = 7_919;
const BERLIN = 0;

export const getPlaces = ({ isHalf }: EarthExperiment) => (isHalf ? HALF_OF_PLACES : PLACES);

/**
 * Most happens at the beginning, so the states lie closest together there. Later every place only
 * trembles around its goal until the steps get small, so the states from there are left out.
 */
function isMoment(step: number): boolean {
  if (step <= 12) return true;
  if (step <= 40) return step % 2 === 0;
  if (step <= 400) return step % (step <= 100 ? 4 : 8) === 0;
  return step >= 700 && step % 100 === 0;
}

interface Run {
  readonly id: number;
  readonly first: number;
  readonly last: number;
  readonly getRate: (step: number) => number;
  /** Indices of the known distances that are shown as threads. */
  readonly threads: Uint16Array;
  hasBegun: boolean;
  seconds: number;
}

/** Learns in small portions and reports real states on the way. Runs in a worker or in the page. */
export function createEarthTask(): Task<EarthCommand, EarthReport> {
  let net: EarthNet | null = null;
  let step = 0;
  let run: Run | null = null;

  const describe = (learner: EarthNet, { threads }: Run): EarthMoment => {
    const fit = learner.measure();
    return {
      ...fit,
      step,
      positions: Float32Array.from(learner.positions),
      strains: Float32Array.from(threads, (pair) => {
        const [from = 0, to = 0] = learner.pairs.subarray(2 * pair, 2 * pair + 2);
        return learner.estimate(from, to) - (learner.distances[pair] ?? 0);
      }),
    };
  };

  const list = ({ distances, pairs }: EarthNet, known: Uint16Array): KnownDistances => ({
    threads: Uint16Array.from(
      [...known].flatMap((pair) => [...pairs.subarray(2 * pair, 2 * pair + 2)]),
    ),
    lengths: Float32Array.from(known, (pair) => distances[pair] ?? 0),
  });
  const listOfBerlin = ({ distances, pairs }: EarthNet) =>
    Uint16Array.from(distances.keys()).filter(
      (pair) => pairs[2 * pair] === BERLIN || pairs[2 * pair + 1] === BERLIN,
    );

  return {
    receive: (command) => {
      if (command.kind === "learn") {
        const { experiment } = command;
        const { beginsNear, isHalf } = experiment;
        const schedule: Schedule = beginsNear ? FROM_NEAR : FROM_KNOT;
        net = new EarthNet({
          ...experiment,
          places: getPlaces(experiment),
          // From a rough start every known distance counts in every step.
          batch: beginsNear ? Infinity : isHalf ? 4_000 : 8_000,
        });
        step = 0;
        const known = net.distances.length;
        const count = Math.min(known, THREADS[isHalf ? "half" : "all"]);
        run = {
          id: command.run,
          first: 0,
          last: schedule.steps,
          getRate: (at) => getRate(at, schedule),
          // Far apart in the list, or a few places would hold all the threads.
          threads: Uint16Array.from({ length: count }, (_, index) => (index * SCATTER) % known),
          hasBegun: false,
          seconds: 0,
        };
        return;
      }
      if (!net) return;
      net.moveTo(BERLIN, command.position);
      const first = step;
      run = {
        id: command.run,
        first,
        last: step + FROM_ELSEWHERE.steps,
        getRate: (at) => getRate(at - first, FROM_ELSEWHERE),
        threads: listOfBerlin(net),
        hasBegun: false,
        seconds: 0,
      };
    },
    get isBusy() {
      return run !== null;
    },
    work: (budget) => {
      if (!net || !run) return null;
      if (!run.hasBegun) {
        run.hasBegun = true;
        return {
          kind: "begin",
          run: run.id,
          shown: list(net, run.threads),
          berlin: list(net, listOfBerlin(net)),
          brief: {
            places: net.positions.length / 3,
            pairs: net.distances.length,
            batch: net.batch,
            numbers: net.size,
            operationsPerStep: net.countOperationsPerStep(),
            first: run.first,
            last: run.last,
          },
        };
      }
      const moments: EarthMoment[] = [];
      if (step === run.first) moments.push(describe(net, run));
      const { id, last } = run;
      const start = performance.now();
      do {
        const begin = performance.now();
        net.step(run.getRate(step));
        step += 1;
        run.seconds += (performance.now() - begin) / 1000;
        if (isMoment(step - run.first) || step === last) moments.push(describe(net, run));
      } while (step < last && performance.now() - start < budget);
      const { seconds } = run;
      if (step === last) run = null;
      return moments.length > 0 ? { kind: "moments", run: id, moments, seconds } : null;
    },
    getTransfers: (report) =>
      report.kind === "begin"
        ? [report.shown, report.berlin].flatMap(({ threads, lengths }) => [
            threads.buffer,
            lengths.buffer,
          ])
        : report.moments.flatMap(({ positions, errors, strains }) => [
            positions.buffer,
            errors.buffer,
            strains.buffer,
          ]),
  };
}
