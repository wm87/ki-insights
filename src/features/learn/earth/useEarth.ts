import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { LARGEST_GOOD_ERROR } from "../../../domain/learning/earthNet";
import type { Place } from "../../../domain/learning/places";
import { startBackgroundWork, type BackgroundWork } from "../../../lib/backgroundWork";
import type { Vector } from "../../../lib/matrix";
import type { SceneChange, SceneStage, Shot, ShotLimits } from "../../../stage/scene";
import { LENS_ANGLE, type Centre } from "../../../universe/camera";
import workerAddress from "./earth.worker?worker&url";
import { EarthFilm } from "./earthFlat";
import { createEarthScene, type EarthScene } from "./earthScene";
import {
  createEarthTask,
  getPlaces,
  type EarthBrief,
  type EarthCommand,
  type EarthExperiment,
  type EarthReport,
} from "./earthTask";

/** Milliseconds between two looks at the film, for the numbers in the text. */
const LOOK_AGAIN = 200;
/** Small devices that are held in a hand. They get half of the places. */
const PHONE = "(pointer: coarse) and ((width < 48rem) or (height < 30rem))";

/** Tried out: these starts find the Earth, and not a mirrored one. */
const DEFAULT_SEED = { all: 4, half: 6 } as const;

const DEGREE = Math.PI / 180;
/** Every distance counts in the one from which the globe just fits into its place, see `fitEarth`. */
const SHOT: Shot = { distance: 1, azimuth: 15 * DEGREE, elevation: 22 * DEGREE };
/**
 * The film begins close to the knot and moves back while the knot grows. In the first steps every
 * number moves equally far, so the burst has eight arms. From here it is a star, from a corner it
 * would be a snowflake.
 */
const FIRST_SHOT: Shot = { distance: 0.72, azimuth: -70 * DEGREE, elevation: 30 * DEGREE };
/** A sheet looks like a map from the front, so it is shown from the side as soon as it is flat. */
const SHEET_FRONT: Shot = { distance: 1.35, azimuth: 0.12, elevation: 0.16 };
const SHEET_SIDE: Shot = { distance: 1.25, azimuth: 0.62, elevation: 0.5 };
/** Berlin leaves on this side and can be seen through the ball when it has arrived. */
const BERLIN_SHOT: Shot = { distance: 1, azimuth: -28 * DEGREE, elevation: -6 * DEGREE };
/** Here it comes home, in the middle of the picture and towards the camera. */
const HOME_SHOT: Shot = { distance: 1, azimuth: 2 * DEGREE, elevation: 26 * DEGREE };
const RETURN = 3.6;
const LIMITS: ShotLimits = { distance: [1.5, 8], elevation: [-1.2, 1.3] };
const OPENING = 6.2;
/** Seconds for a new distance after the window has changed. */
const RESIZING = 0.6;
/** Where the stage puts a scene by itself. The Earth gives it back when it goes. */
const BESIDE_WORDS: Centre = [0.66, 0.5];
const ABOVE_WORDS: Centre = [0.5, 0.27];
/** What the globe takes of its place. The rest is for the halo of its lights. */
const FILLING = 0.94;
/** On a page without a layout, as long as nobody has measured anything. */
const NO_PLACE: Fit = { centre: [0.5, 0.5], distance: 4.2 };

/** Where the globe stands in the picture, and from how far away it is seen. */
export interface Fit {
  readonly centre: Centre;
  readonly distance: number;
}

/** Puts the whole globe into the place that the stylesheet leaves for it, whatever the window. */
export function fitEarth(
  place: Pick<HTMLElement, "offsetLeft" | "offsetTop" | "offsetWidth" | "offsetHeight">,
  { width, height }: { readonly width: number; readonly height: number },
): Fit {
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = place;
  const radius = (Math.min(offsetWidth, offsetHeight) / 2) * FILLING;
  if (radius <= 0 || width <= 0 || height <= 0) return NO_PLACE;
  const focal = Math.min(width, height) / 2 / Math.tan(LENS_ANGLE / 2);
  return {
    centre: [(offsetLeft + offsetWidth / 2) / width, (offsetTop + offsetHeight / 2) / height],
    // From here the edge of the ball lies exactly on this circle.
    distance: Math.hypot(1, focal / radius),
  };
}
/** Towards the east, like the Earth itself. The camera goes the other way. */
const DRIFT = -0.035;

/** What has come out of a run, once the film has shown it. */
export interface EarthResult {
  /** All in kilometres. */
  readonly median: number;
  readonly mean: number;
  readonly isMirrored: boolean;
  readonly isGood: boolean;
  /** For learning alone, without everything that is shown. */
  readonly seconds: number;
}

export interface BerlinPull {
  /** Kilometres between Berlin and its place when it was let go. */
  readonly before: number;
  readonly after: number;
  readonly steps: number;
}

/** Everything that the words of the exhibit depend on. */
export interface EarthState {
  readonly experiment: EarthExperiment;
  /** Until the first result. Then there is something to try. */
  readonly isOpening: boolean;
  /** `null` until the machine has got its distances. */
  readonly brief: EarthBrief | null;
  /** In the picture, not in the machine. Both 0 until the film of this run has begun. */
  readonly step: number;
  readonly median: number;
  /** `null` while the film runs. Stays while somebody pulls at Berlin. */
  readonly result: EarthResult | null;
  readonly pull: BerlinPull | null;
  /** Berlin is on its way, by hand or back again. */
  readonly isPulling: boolean;
  /** It has been carried away by itself, and now the machine brings it back. */
  readonly isReturning: boolean;
}

const BERLIN = 0;

/** The machine, its film and what is known about both. Outlasts the visit of the exhibit. */
export class EarthSession {
  readonly places: readonly Place[];
  readonly film: EarthFilm;

  private readonly work: BackgroundWork<EarthCommand>;
  private readonly listeners = new Set<() => void>();
  private state: EarthState;
  private run = 0;
  private begin: Extract<EarthReport, { kind: "begin" }> | null = null;
  /** The film goes on with the old run until the first states of the new one are there. */
  private isWaiting = true;
  private seconds = 0;
  private timer = 0;

  constructor(isHalf: boolean) {
    const experiment: EarthExperiment = {
      kind: "globe",
      perPlace: 40,
      beginsNear: false,
      seed: DEFAULT_SEED[isHalf ? "half" : "all"],
      isHalf,
    };
    this.places = getPlaces(experiment);
    this.film = new EarthFilm(this.places.length);
    this.state = {
      experiment,
      isOpening: true,
      brief: null,
      step: 0,
      median: 0,
      result: null,
      pull: null,
      isPulling: false,
      isReturning: false,
    };
    this.work = startBackgroundWork<EarthCommand, EarthReport>({
      address: workerAddress,
      name: "earth",
      createTask: createEarthTask,
      onReport: this.receive,
      getRestart: () => [{ kind: "learn", run: this.run, experiment: this.state.experiment }],
    });
    this.learn(experiment);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): EarthState => this.state;

  learn(changes: Partial<EarthExperiment>): void {
    const experiment = { ...this.state.experiment, ...changes };
    this.run += 1;
    this.isWaiting = true;
    this.update({
      experiment,
      result: null,
      pull: null,
      isPulling: false,
      isReturning: false,
      step: 0,
      median: 0,
    });
    this.work.send({ kind: "learn", run: this.run, experiment });
  }

  /** Whether Berlin can be taken: only out of a finished Earth, and only one hand at a time. */
  get canPull(): boolean {
    const { experiment, isPulling, result } = this.state;
    return experiment.kind === "globe" && !!result?.isGood && !isPulling && this.film.isOver;
  }

  hold(position: Vector): void {
    if (!this.begin || (!this.canPull && !this.state.isPulling)) return;
    this.film.hold(position, this.begin.berlin);
    this.update({ isPulling: true, pull: null });
  }

  /** The machine gets Berlin where it is now, and goes on learning. */
  release(position: Vector): void {
    this.run += 1;
    this.isWaiting = true;
    this.work.send({ kind: "pull", run: this.run, position: this.film.toMachine(position) });
  }

  /** The hand has hardly moved. */
  letGo(): void {
    this.film.letGo();
    this.update({ isPulling: false });
  }

  /** For everybody who has no exact finger: Berlin goes to the other side by itself. */
  carryBerlin(): void {
    if (!this.begin || !this.canPull) return;
    this.film.carryBerlin(this.begin.berlin, (position) => {
      this.release(position);
      this.update({ isReturning: true });
    });
    this.update({ isPulling: true, pull: null });
  }

  private readonly receive = (report: EarthReport): void => {
    // Late news from a run that nobody waits for any more.
    if (report.run !== this.run) return;
    if (report.kind === "begin") {
      this.begin = report;
      if (report.brief.first === 0) this.update({ brief: report.brief });
      return;
    }
    if (this.isWaiting && this.begin) {
      this.isWaiting = false;
      const { experiment, isPulling } = this.state;
      this.film.begin({
        known: this.begin.shown,
        pacing: isPulling ? "pull" : experiment.beginsNear ? "near" : "knot",
        isBall: experiment.kind === "globe",
      });
    }
    if (!this.state.isPulling) this.seconds = report.seconds;
    this.film.add(report.moments);
    this.look();
  };

  /** Reads the numbers off the film, and again as long as it runs. */
  private readonly look = (): void => {
    window.clearTimeout(this.timer);
    const { film, state } = this;
    if (this.isWaiting || film.isEmpty) return;
    const { moment, ends } = film;
    const [first, newest] = ends ?? [];
    if (film.isOver && film.isComplete && first && newest) {
      const { brief } = this.begin ?? {};
      if (state.isPulling) {
        this.update({
          isPulling: false,
          isReturning: false,
          pull: {
            before: first.errors[BERLIN] ?? 0,
            after: newest.errors[BERLIN] ?? 0,
            steps: brief ? brief.last - brief.first : 0,
          },
        });
      } else if (!state.result) {
        const { errors, isMirrored, median, step } = newest;
        const mean = errors.reduce((sum, error) => sum + error, 0) / errors.length;
        const isGood = median < LARGEST_GOOD_ERROR;
        const result = { median, mean, isMirrored, isGood, seconds: this.seconds };
        this.update({ step, median, result, isOpening: false });
      }
      return;
    }
    if (moment && !state.isPulling) {
      this.update({ step: Math.round(film.step), median: moment.median });
    } else {
      this.tell();
    }
    this.timer = window.setTimeout(this.look, LOOK_AGAIN);
  };

  private update(changes: Partial<EarthState>): void {
    this.state = { ...this.state, ...changes };
    this.tell();
  }

  private tell(): void {
    for (const listener of this.listeners) listener();
  }
}

let session: EarthSession | null = null;

/** The same one on every visit. The code of the exhibit asks for it at once, so it learns early. */
export function getEarthSession(): EarthSession {
  session ??= new EarthSession(window.matchMedia(PHONE).matches);
  return session;
}

/** The distance of a shot in radii of the Earth. */
const from = (shot: Shot, { distance }: Fit): Shot => ({
  ...shot,
  distance: shot.distance * distance,
});

/** Where the stylesheet has room for the globe, measured again whenever that changes. */
function useFit(stage: SceneStage | null, placeRef: RefObject<HTMLElement | null>): Fit | null {
  const [fit, setFit] = useState<Fit | null>(null);
  useEffect(() => {
    const place = placeRef.current;
    const picture = place?.offsetParent;
    if (!stage || !place) return undefined;
    const measure = () => {
      const { clientWidth: width = 0, clientHeight: height = 0 } = picture ?? {};
      const next = fitEarth(place, { width, height });
      stage.setCentre(next.centre);
      setFit((last) => (last?.distance === next.distance ? last : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(place);
    if (picture) observer.observe(picture);
    measure();
    return () => {
      observer.disconnect();
      const { width } = stage.getSight();
      stage.setCentre(width >= 768 ? BESIDE_WORDS : ABOVE_WORDS);
    };
  }, [stage, placeRef]);
  return fit;
}

interface EarthOptions {
  readonly isCalm: boolean;
  readonly change: SceneChange;
  /** An empty element over the canvas, as large as the globe may be. */
  readonly placeRef: RefObject<HTMLElement | null>;
}

/** Connects the Earth with the page and with the stage. */
export function useEarth(
  stage: SceneStage | null,
  { isCalm, change, placeRef }: EarthOptions,
): {
  readonly session: EarthSession;
  readonly state: EarthState;
  /** `null` until it is on the stage. */
  readonly scene: EarthScene | null;
} {
  const earth = getEarthSession();
  const state = useSyncExternalStore(earth.subscribe, earth.getState);
  const [scene, setScene] = useState<EarthScene | null>(null);
  const fit = useFit(stage, placeRef);
  const isMeasured = fit !== null;
  const fitRef = useRef(fit);
  /** When the flight of the opening will be over, on the clock of the page. */
  const landing = useRef(0);

  useEffect(() => {
    const isNew = fitRef.current !== null && fitRef.current !== fit;
    fitRef.current = fit;
    if (!stage || !scene || !fit || !isNew) return;
    const left = (landing.current - performance.now()) / 1000;
    if (left > RESIZING) stage.fly(from(SHOT, fit), left);
    else stage.fly({ distance: fit.distance }, RESIZING);
  }, [stage, scene, fit]);

  useEffect(() => {
    if (!stage || !isMeasured) return undefined;
    const stopper = new AbortController();
    void stage.load("earth", createEarthScene, stopper.signal).then((loaded) => {
      const { current: now } = fitRef;
      if (!loaded || !now) return;
      loaded.play(earth.film, earth.places);
      const isOpening = !isCalm && earth.getState().result === null;
      stage.show(loaded, from(isOpening ? FIRST_SHOT : SHOT, now), LIMITS, change);
      if (isOpening) {
        stage.fly(from(SHOT, now), OPENING);
        landing.current = performance.now() + OPENING * 1000;
      }
      setScene(loaded);
    });
    return () => {
      stopper.abort();
      stage.setDrift(0);
      setScene(null);
    };
    // How the scene comes in only counts on the way in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, earth, isMeasured]);

  // A stage where nothing moves only draws if it is asked.
  useEffect(() => {
    if (!stage) return undefined;
    return earth.subscribe(() => {
      stage.wake();
    });
  }, [stage, earth]);

  const { isPulling, isReturning } = state;
  useEffect(() => {
    if (!stage || !scene || !fitRef.current) return;
    if (isReturning) stage.fly(from(HOME_SHOT, fitRef.current), RETURN);
    else if (isPulling && earth.film.isCarrying) stage.fly(from(BERLIN_SHOT, fitRef.current), 1.6);
  }, [stage, scene, isPulling, isReturning, earth]);

  const isOver = state.result !== null && !isPulling;
  const isSheet = state.experiment.kind === "flat";
  const wasSheet = useRef(isSheet);
  useEffect(() => {
    if (!stage || !scene || !fitRef.current) return;
    if (isSheet) {
      stage.fly(from(isOver ? SHEET_SIDE : SHEET_FRONT, fitRef.current), isOver ? 3.2 : 1.6);
    } else if (wasSheet.current) {
      stage.fly(from(SHOT, fitRef.current), 1.6);
    }
    wasSheet.current = isSheet;
    stage.setDrift(isOver && !isSheet ? DRIFT : 0);
  }, [stage, scene, isOver, isSheet]);

  return { session: earth, state, scene };
}

/** Flies the camera in front of a place. */
export const useLookAt = (stage: SceneStage | null) =>
  useCallback(
    ({ longitude, latitude }: Pick<Place, "longitude" | "latitude">) => {
      stage?.fly({ azimuth: longitude * DEGREE, elevation: latitude * DEGREE * 0.8 });
    },
    [stage],
  );
