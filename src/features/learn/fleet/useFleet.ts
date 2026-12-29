import { useEffect, useState, useSyncExternalStore } from "react";
import { findField, getSea, planPassage } from "../../../domain/learning/fleet";
import { PORTS } from "../../../domain/learning/seaMap";
import { startBackgroundWork, type BackgroundWork } from "../../../lib/backgroundWork";
import type { SceneChange, SceneStage, Shot, ShotLimits } from "../../../stage/scene";
import workerAddress from "./fleet.worker?worker&url";
import { FleetFilm } from "./fleetFlat";
import { createFleetScene } from "./fleetScene";
import {
  createFleetTask,
  type FleetAct,
  type FleetCommand,
  type FleetMoment,
  type FleetReport,
} from "./fleetTask";

/** Milliseconds between two looks at the film, for the numbers in the text. */
const LOOK_AGAIN = 200;
/** Tried out: a fleet that needs a while for its first arrival and does not find the canal alone. */
const DEFAULT_SEED = 13;

const DEGREE = Math.PI / 180;
/** Over the North Atlantic, where the first ship arrives. Then back, until Africa is in the middle. */
const FIRST_SHOT: Shot = { distance: 3.1, azimuth: -16 * DEGREE, elevation: 36 * DEGREE };
const SHOT: Shot = { distance: 4, azimuth: 24 * DEGREE, elevation: 13 * DEGREE };
const CANAL_SHOT: Shot = { distance: 2.5, azimuth: 40 * DEGREE, elevation: 21 * DEGREE };
const LED_SHOT: Shot = { distance: 3.8, azimuth: 54 * DEGREE, elevation: 14 * DEGREE };
const LIMITS: ShotLimits = { distance: [1.5, 8], elevation: [-1.3, 1.3] };
const OPENING = 7.2;
const APPROACH = 2.4;
const RETREAT = 5;
/** Towards the east, like the Earth itself. The camera goes the other way. */
const DRIFT = -0.03;

/** Kilometres from every port before the canal was used and since then, in the order of `PORTS`. */
export type PortLengths = readonly number[];

/** Everything that the words of the exhibit depend on. */
export interface FleetState {
  readonly act: FleetAct;
  /** The film of this act has shown everything. */
  readonly isOver: boolean;
  /** People steer their ship at this moment. */
  readonly isLeading: boolean;
  /** Moves of every ship in this act, as in the picture. */
  readonly moves: number;
  readonly arrivals: number;
  /** From how much of the sea the fleet knows a way, from 0 to 1. */
  readonly share: number;
  /** When the first ship arrived. 0 until then. */
  readonly first: number;
  /** A ship has found the canal although nobody led it there. */
  readonly isFound: boolean;
  readonly before: PortLengths | null;
  readonly after: PortLengths | null;
  /** For learning alone, in all acts together. */
  readonly seconds: number;
}

const BEGINNING: FleetState = {
  act: "learn",
  isOver: false,
  isLeading: false,
  moves: 0,
  arrivals: 0,
  share: 0,
  first: 0,
  isFound: false,
  before: null,
  after: null,
  seconds: 0,
};

const readLengths = ({ kilometres }: FleetMoment): PortLengths =>
  PORTS.map(({ place }) => kilometres[findField(place)] ?? 0);

/** The fleet, its film and what is known about both. Outlasts the visit of the exhibit. */
export class FleetSession {
  readonly film = new FleetFilm();

  private readonly work: BackgroundWork<FleetCommand>;
  private readonly listeners = new Set<() => void>();
  private state: FleetState = BEGINNING;
  private run = 0;
  /** What was asked for so far. A page without a worker has to do all of it again. */
  private commands: FleetCommand[] = [];
  /** States at the end of the acts, for the small pictures and for the table. */
  private readonly ends: Partial<Record<FleetAct, FleetMoment>> = {};
  private readonly seconds: Partial<Record<FleetAct, number>> = {};
  private timer = 0;

  constructor() {
    this.work = startBackgroundWork<FleetCommand, FleetReport>({
      address: workerAddress,
      name: "fleet",
      createTask: createFleetTask,
      onReport: this.receive,
      getRestart: () => {
        // The new worker tells everything from the beginning, and so does the film.
        this.film.begin();
        return this.commands;
      },
    });
    this.begin(DEFAULT_SEED);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): FleetState => this.state;

  /** Another fleet that knows nothing. */
  begin(seed: number): void {
    this.run += 1;
    this.commands = [];
    this.film.begin();
    this.update(BEGINNING);
    this.send({ kind: "learn", run: this.run, seed });
  }

  openCanal(): void {
    if (this.state.act !== "learn" || !this.state.isOver) return;
    this.film.openCanal();
    this.update({ act: "open", isOver: false, moves: 0 });
    this.send({ kind: "open", run: this.run });
  }

  lead(): void {
    if (this.state.act !== "open" || !this.state.isOver || this.state.isFound) return;
    const fields = planPassage();
    this.film.lead(fields);
    this.update({ act: "lead", isOver: false, isLeading: true, moves: 0 });
    this.send({ kind: "lead", run: this.run, fields });
  }

  /** The fleet at the end of an act, `null` before. */
  getEnd(act: FleetAct): FleetMoment | null {
    return this.ends[act] ?? null;
  }

  private send(command: FleetCommand): void {
    this.commands.push(command);
    this.work.send(command);
    this.look();
  }

  private readonly receive = (report: FleetReport): void => {
    // Late news from a fleet that nobody waits for any more.
    if (report.run !== this.run) return;
    this.film.add(report);
    this.seconds[report.act] = report.seconds;
    const last = report.moments.at(-1);
    if (report.isOver && last) this.ends[report.act] = last;
    this.look();
  };

  /** Reads the numbers off the film, and again as long as it runs. */
  private readonly look = (): void => {
    window.clearTimeout(this.timer);
    const { ends, film, seconds, state } = this;
    const { act } = state;
    const { moment, moves } = film.shown;
    const start = act === "learn" ? 0 : (ends[act === "open" ? "learn" : "open"]?.moves ?? 0);
    const isFound = state.isFound || (act === "open" && moment?.usesCanal === true);
    const { isLeading, isOver } = film;
    const end = ends[act];
    this.update({
      moves: Math.max(0, moves - start),
      arrivals: moment?.arrivals ?? 0,
      share: moment?.share ?? 0,
      first: moment ? film.firstMoves : 0,
      isLeading,
      isOver,
      isFound,
      seconds: Object.values(seconds).reduce((sum, value) => sum + value, 0),
      ...(isOver && end && this.compare(act, end, isFound)),
    });
    if (!isOver) this.timer = window.setTimeout(this.look, LOOK_AGAIN);
  };

  private compare(act: FleetAct, end: FleetMoment, isFound: boolean): Partial<FleetState> {
    if (act === "lead" || (act === "open" && isFound)) return { after: readLengths(end) };
    return { before: readLengths(end) };
  }

  private update(changes: Partial<FleetState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}

let session: FleetSession | null = null;

/** The same one on every visit. The code of the exhibit asks for it at once, so it learns early. */
export function getFleetSession(): FleetSession {
  session ??= new FleetSession();
  return session;
}

/** Connects the fleet with the page and with the stage. */
export function useFleet(
  stage: SceneStage | null,
  { isCalm, change }: { readonly isCalm: boolean; readonly change: SceneChange },
): { readonly session: FleetSession; readonly state: FleetState } {
  const fleet = getFleetSession();
  const state = useSyncExternalStore(fleet.subscribe, fleet.getState);
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    if (!stage) return undefined;
    const stopper = new AbortController();
    void stage.load("fleet", createFleetScene, stopper.signal).then((scene) => {
      if (!scene) return;
      scene.play(fleet.film);
      const { act, isOver } = fleet.getState();
      const isOpening = !isCalm && act === "learn" && !isOver;
      stage.show(scene, isOpening ? FIRST_SHOT : act === "lead" ? LED_SHOT : SHOT, LIMITS, change);
      setIsShown(true);
    });
    return () => {
      stopper.abort();
      stage.setDrift(0);
      setIsShown(false);
    };
    // How the scene comes in only counts on the way in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, fleet]);

  // A stage where nothing moves only draws if it is asked.
  useEffect(() => {
    if (!stage) return undefined;
    return fleet.subscribe(() => {
      stage.wake();
    });
  }, [stage, fleet]);

  const { act, isLeading, isOver } = state;
  useEffect(() => {
    if (!stage || !isShown || isOver) return;
    if (act === "learn") stage.fly(SHOT, OPENING);
    else if (act === "open" || isLeading) stage.fly(CANAL_SHOT, APPROACH);
    else stage.fly(LED_SHOT, RETREAT);
  }, [stage, isShown, act, isLeading, isOver]);

  // Near the canal everybody shall look at the same place.
  const canDrift = isOver && act !== "open";
  useEffect(() => {
    if (stage && isShown) stage.setDrift(canDrift ? DRIFT : 0);
  }, [stage, isShown, canDrift]);

  return { session: fleet, state };
}

/** Longitude and latitude of a field, for the camera and for labels. */
export function getFieldSpot(field: number): {
  readonly longitude: number;
  readonly latitude: number;
} {
  const { places } = getSea();
  return {
    longitude: (places[2 * field] ?? 0) / 100,
    latitude: (places[2 * field + 1] ?? 0) / 100,
  };
}
