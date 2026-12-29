import { Fleet, getSea, NOWHERE } from "../../../domain/learning/fleet";
import type { Task } from "../../../lib/backgroundWork";

/** `run` counts the fleets. Reports of an older one come too late and are thrown away. */
export type FleetCommand =
  | { readonly kind: "learn"; readonly run: number; readonly seed: number }
  /** The canal opens, and the fleet goes on as before. */
  | { readonly kind: "open"; readonly run: number }
  /** People steer one ship along these fields. Then the fleet goes on. */
  | { readonly kind: "lead"; readonly run: number; readonly fields: readonly number[] };

/** The three acts of the story, each with its own moves. */
export type FleetAct = FleetCommand["kind"];

/** A real state on the way. */
export interface FleetMoment {
  /** Of every ship, since the fleet has set out. */
  readonly moves: number;
  readonly arrivals: number;
  /** From how much of the sea the fleet knows a way, from 0 to 1. */
  readonly share: number;
  readonly usesCanal: boolean;
  /** For each field the next one on the way of the fleet, or `NOWHERE`. */
  readonly next: Uint16Array;
  /** What is left of this way, 0 if there is none. */
  readonly kilometres: Float32Array;
}

export interface FleetReport {
  readonly run: number;
  readonly act: FleetAct;
  readonly moments: readonly FleetMoment[];
  /** Fields of the ship that has arrived before all others. Only in the first report that knows it. */
  readonly track?: readonly number[];
  /** Time for learning alone in this act. */
  readonly seconds: number;
  readonly isOver: boolean;
}

/** Moves of every ship in each act. */
export const ACT_MOVES: Record<FleetAct, number> = { learn: 5_000, open: 5_000, lead: 2_000 };

/** How long the film of the learning is in seconds, and how it hurries more and more. */
const PACES: Record<FleetAct, { readonly seconds: number; readonly power: number }> = {
  // Almost everything happens within a few moves after the first arrival.
  learn: { seconds: 5, power: 4.4 },
  open: { seconds: 5, power: 1 },
  lead: { seconds: 4.4, power: 2.3 },
};
/** Seconds of the film between two states. */
const MOMENT = 0.1;

/** How many moves of an act have been shown after so many seconds of its film. */
export function getShownMoves(act: FleetAct, moves: number, seconds: number): number {
  const { power, seconds: whole } = PACES[act];
  return moves * Math.min(1, Math.max(0, seconds) / whole) ** power;
}

export const getActSeconds = (act: FleetAct) => PACES[act].seconds;

/** The moves after which there is something to show. */
function* listStops(act: FleetAct, start: number, moves: number): Generator<number> {
  let last = -1;
  // While the canal is open and nobody uses it, a few states are enough to prove it.
  const step = act === "open" ? 5 * MOMENT : MOMENT;
  for (let time = 0; time <= getActSeconds(act) + step / 2; time += step) {
    const stop = start + Math.round(getShownMoves(act, moves, time));
    if (stop > last) yield stop;
    last = stop;
  }
}

function describe(fleet: Fleet): FleetMoment {
  const { goal, kilometres: lengths, size, to } = getSea();
  const next = new Uint16Array(size).fill(NOWHERE);
  const kilometres = new Float32Array(size);
  const isMeasured = new Uint8Array(size);
  isMeasured[goal] = 1;
  const path: number[] = [];
  let known = 0;
  for (let start = 0; start < size; start += 1) {
    let field = start;
    while (isMeasured[field] === 0 && (fleet.choices[field] ?? -1) >= 0) {
      path.push(field);
      field = to[fleet.choices[field] ?? 0] ?? 0;
    }
    // Backwards from the first field whose rest of the way is known already.
    for (let before = path.pop(); before !== undefined; before = path.pop()) {
      const way = fleet.choices[before] ?? 0;
      next[before] = field;
      kilometres[before] = (lengths[way] ?? 0) + (kilometres[field] ?? 0);
      isMeasured[before] = 1;
      known += 1;
      field = before;
    }
  }
  const { arrivals, moves, usesCanal } = fleet;
  return { moves, arrivals, share: known / (size - 1), usesCanal, next, kilometres };
}

/** Lets the fleet learn in small portions. Runs in a worker or in the page. */
export function createFleetTask(): Task<FleetCommand, FleetReport> {
  let fleet: Fleet | null = null;
  let run = 0;
  /** What is still to be done, in the order in which it was asked for. */
  let acts: Exclude<FleetCommand, { kind: "learn" }>[] = [];
  let act: FleetAct | null = null;
  /** `null` until the first ship has arrived, because the film depends on when that is. */
  let stops: number[] | null = null;
  let seconds = 0;

  const begin = (next: FleetAct, isWaiting: boolean) => {
    act = next;
    seconds = 0;
    const start = fleet?.moves ?? 0;
    stops = isWaiting ? null : [...listStops(next, start, ACT_MOVES[next])];
  };
  const beginNext = () => {
    const command = acts.shift();
    if (!command) {
      act = null;
      return;
    }
    if (command.kind === "open") fleet?.openCanal();
    else fleet?.lead(command.fields);
    begin(command.kind, false);
  };

  return {
    receive: (command) => {
      if (command.kind !== "learn") {
        if (command.run !== run) return;
        acts.push(command);
        if (!act) beginNext();
        return;
      }
      fleet = new Fleet({ seed: command.seed });
      ({ run } = command);
      acts = [];
      begin("learn", true);
    },
    get isBusy() {
      return act !== null;
    },
    work: (budget) => {
      if (!fleet || !act) return null;
      const moments: FleetMoment[] = [];
      let track: readonly number[] | null = null;
      const start = performance.now();
      do {
        if (fleet.moves === stops?.[0]) {
          moments.push(describe(fleet));
          stops.shift();
        }
        if (stops?.length === 0) break;
        const before = performance.now();
        fleet.run(1);
        seconds += (performance.now() - before) / 1000;
        if (!stops && (fleet.firstTrack || fleet.moves === ACT_MOVES.learn)) {
          track = fleet.firstTrack;
          stops = [...listStops("learn", fleet.moves, ACT_MOVES.learn - fleet.moves)];
        }
      } while (performance.now() - start < budget);
      const isOver = stops?.length === 0;
      const report = { run, act, moments, seconds, isOver, ...(track && { track }) };
      if (isOver) beginNext();
      return moments.length > 0 || track ? report : null;
    },
    getTransfers: ({ moments }) =>
      moments.flatMap(({ next, kilometres }) => [next.buffer, kilometres.buffer]),
  };
}
