import { useEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "../../../app/useMediaQuery";
import type { StepResult } from "../../../domain/learning/oneStep";
import { readDigit, type DigitAnswer } from "../../../domain/learning/windowNet";
import type { SceneStage } from "../../../stage/scene";
import {
  canShowBoth,
  getErrorView,
  getUsualCentre,
  getWindowShot,
  REACH,
  type BallScene,
} from "../ball/ballScene";
import {
  askForMistakes,
  askToLearn,
  getNumbers,
  showBall,
  startBall,
  useBall,
  type BallState,
} from "../ball/ballStore";
import type { Mistake } from "../ball/ballTask";
import type { LearnExhibitProps } from "../exhibitProps";

/** The sizes of a step on the slider: 60 places from 0.001 to 0.3, each a little larger. */
const [LEAST_SIZE, MOST_SIZE] = [0.001, 0.3];
export const SIZES: readonly number[] = Array.from({ length: 60 }, (_, place) =>
  Number((LEAST_SIZE * (MOST_SIZE / LEAST_SIZE) ** (place / 59)).toPrecision(2)),
);
export const START_PLACE = SIZES.indexOf(0.01);

/** Milliseconds until the light has reached the wrong answer, and somebody says the right one. */
const HINT_DELAY = 1_700;
/** Milliseconds until the correction turns round and the new answer appears. */
const TURN_DELAY = 1_950;
/** Where the correction stands still for whoever wants no motion: all changes can be seen there. */
const CHANGE_PROGRESS = 0.58;

/**
 * What of a step is to be seen. `film` plays the correction and ends with what came out of it, the
 * others are finished pictures.
 */
export type Phase = "before" | "film" | "change" | "after";

export interface Trial {
  readonly mistake: Mistake | null;
  /** Sizes of the steps that the network has made since the end of its training. */
  readonly sizes: readonly number[];
  readonly phase: Phase;
  /** Whether the film has reached the new answer. */
  readonly hasTurned: boolean;
}

const START: Trial = { mistake: null, sizes: [], phase: "before", hasTurned: false };
/** So many mistakes may turn out to teach or to look badly before one is shown all the same. */
const PATIENCE = 8;

const isSame = (one: readonly number[], other: readonly number[]) =>
  one.length === other.length && one.every((size, index) => size === other[index]);

export interface ErrorSession {
  readonly ball: BallState;
  readonly trial: Trial;
  /** What the finished network says to the picture. */
  readonly first: DigitAnswer | null;
  /** The last step, `null` before the first one. While a new one is calculated, the one before it. */
  readonly step: StepResult | null;
  /** Whether the step already is the newest one. */
  readonly isCurrent: boolean;
  readonly place: number;
  /** One more step from where the network is now. */
  readonly learn: () => void;
  /** Moves the slider: a single step of this size from the finished network, at once. */
  readonly tryPlace: (place: number) => void;
  readonly showPhase: (phase: Phase) => void;
  readonly goToNext: () => void;
  readonly reset: () => void;
}

/** One mistake of the network and what it learns from it. */
export function useError(isFilm: boolean): ErrorSession {
  const ball = useBall();
  const { mistakes, learned, isDone } = ball;
  const [chosen, setTrial] = useState(START);
  const [place, setPlace] = useState(START_PLACE);
  const size = SIZES[place] ?? 0.01;

  useEffect(() => {
    startBall();
    askForMistakes();
  }, []);

  // The first good lesson that can be seen well. It stays, whatever else is found later.
  const [best] = mistakes;
  const isWorthy = best?.isGood === true && canShowBoth(best.said, best.digit);
  const found = isWorthy || mistakes.length > PATIENCE ? best : undefined;
  if (!chosen.mistake && isDone && found) setTrial({ ...START, mistake: found });
  const trial = chosen;
  const { mistake, sizes, phase } = trial;

  // Asked for before the first step too, so that the button has something to show at once.
  useEffect(() => {
    if (mistake) askToLearn(mistake.index, sizes.length > 0 ? sizes : [size]);
  }, [mistake, sizes, size]);

  const isKnown = learned !== null && learned.mistake === mistake?.index;
  const wanted = isKnown && isSame(learned.sizes, sizes) ? learned.step : null;
  const [shown, setShown] = useState<StepResult | null>(null);
  if (wanted && wanted !== shown) setShown(wanted);
  const step = sizes.length === 0 ? null : (wanted ?? shown);

  const isPlaying = phase === "film" && wanted !== null;
  useEffect(() => {
    if (!isPlaying) return undefined;
    const timer = globalThis.setTimeout(() => {
      setTrial((before) => ({ ...before, hasTurned: true }));
    }, TURN_DELAY);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [isPlaying, sizes]);

  const first = useMemo(() => {
    const numbers = getNumbers(ball, ball.record.steps.length - 1);
    return mistake && readDigit(numbers, mistake.picture);
    // The numbers of the last moment never change again once there is a mistake.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mistake]);

  return {
    ball,
    trial,
    first,
    step,
    isCurrent: wanted !== null,
    place,
    learn: () => {
      setTrial({
        ...trial,
        sizes: [...sizes, size],
        phase: isFilm ? "film" : "change",
        hasTurned: false,
      });
    },
    tryPlace: (next) => {
      setPlace(next);
      setTrial({ ...trial, sizes: [SIZES[next] ?? size], phase: "after", hasTurned: true });
    },
    showPhase: (next) => {
      setTrial({ ...trial, phase: next, hasTurned: next === "after" });
    },
    goToNext: () => {
      const now = mistakes.findIndex(({ index }) => index === mistake?.index);
      const next = mistakes[(now + 1) % Math.max(1, mistakes.length)];
      if (next) setTrial({ ...START, mistake: next });
      setPlace(START_PLACE);
    },
    reset: () => {
      setTrial({ ...START, mistake });
      setPlace(START_PLACE);
    },
  };
}

/** Keeps the ball on the stage at what has been learned. */
export function useErrorPicture(
  {
    stage,
    isCalm,
    change,
  }: Pick<LearnExhibitProps, "isCalm" | "change"> & {
    readonly stage: SceneStage | null;
  },
  scene: BallScene | null,
  { ball, trial, first, step, isCurrent }: ErrorSession,
  window: number | null,
): void {
  const { mistake, phase, hasTurned } = trial;
  const last = ball.record.steps.length - 1;
  const { reached, rates } = ball;
  const digit = mistake?.digit ?? null;

  // Whoever comes here first sees the ball grow with its training.
  useEffect(() => {
    if (!stage || !scene) return;
    scene.setMoment(Math.min(reached - 1, last), isCalm ? 0 : 4);
    stage.wake();
  }, [stage, scene, reached, last, isCalm]);

  const lastMistake = useRef<Mistake | null>(null);
  const ballRef = useRef(ball);
  const hasTurnedRef = useRef(hasTurned);
  useEffect(() => {
    ballRef.current = ball;
    hasTurnedRef.current = hasTurned;
  }, [ball, hasTurned]);
  const isPeeking = window !== null && step !== null && phase !== "before";
  useEffect(() => {
    if (!stage || !scene || !mistake || !first) return undefined;
    const right = mistake.digit;
    let timer: number | undefined;
    if (step === null || phase === "before") {
      const isNew = lastMistake.current !== mistake;
      scene.setCorrection(null);
      scene.setLayer(last, getNumbers(ballRef.current, last), last + 1);
      scene.setDigit(mistake.picture, first, isNew);
      scene.setColumns(rates, isNew && !isCalm ? null : right);
      if (isNew && !isCalm) {
        timer = globalThis.window.setTimeout(() => {
          scene.setColumns(rates, right);
          stage.wake();
        }, HINT_DELAY);
      }
    } else if (isPeeking || phase === "change") {
      scene.setCorrection({ step, right }, CHANGE_PROGRESS);
    } else if (phase === "film" && !hasTurnedRef.current) {
      // The last step is still there while the next one is calculated. Its film has been shown.
      if (isCurrent) scene.setCorrection({ step, right });
    } else {
      scene.setCorrection(null);
      scene.showStep(step, right);
    }
    if (rates) lastMistake.current = mistake;
    stage.wake();
    return () => {
      globalThis.window.clearTimeout(timer);
    };
  }, [stage, scene, mistake, first, step, isCurrent, phase, rates, last, isCalm, isPeeking]);

  useEffect(() => {
    if (!stage || !scene) return;
    scene.setChosen(window);
    stage.wake();
  }, [stage, scene, window]);

  // Not used below, but the words move when it changes, and the ball has to find its place again.
  const isSmall = useMediaQuery("(width < 48rem)");
  const said = first?.digit ?? null;
  const shownOn = useRef<BallScene | null>(null);
  useEffect(() => {
    if (!stage || !scene) return;
    const isReady = said !== null && digit !== null;
    const { shot, cut } = getErrorView(said ?? 4, digit ?? 9);
    scene.setCut(isReady ? cut : null);
    const goal = window === null ? shot : getWindowShot(window);
    const reach = window === null ? REACH.crown : REACH.window;
    showBall(stage, scene, goal, reach, shownOn.current === scene ? null : change);
    shownOn.current = scene;
    stage.setDrift(0);
  }, [stage, scene, said, digit, window, change, isSmall]);

  useEffect(() => {
    if (!stage || !scene) return undefined;
    // The stage keeps the scene for the exhibit before this one, which wants the network untouched.
    return () => {
      shownOn.current = null;
      lastMistake.current = null;
      const { record, isDone } = ballRef.current;
      const end = record.steps.length - 1;
      stage.setCentre(getUsualCentre(stage.getSight()));
      scene.setCorrection(null);
      scene.setColumns(null);
      scene.setChosen(null);
      if (isDone) scene.setLayer(end, getNumbers(ballRef.current, end), end + 1);
    };
  }, [stage, scene]);
}
