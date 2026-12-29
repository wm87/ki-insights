import { TrialGuide } from "../TrialGuide";
import { useEffect, useRef, useState } from "react";
import { WINDOW_COUNT } from "../../../domain/learning/glassBall";
import type { StepResult } from "../../../domain/learning/oneStep";
import { NUMBER_COUNT } from "../../../domain/learning/windowNet";
import { describeLength } from "../../../domain/trainingLength";
import { Exhibit } from "../../../ui/Exhibit";
import { BallActions, BallSlider, WindowChooser } from "../ball/BallControls";
import { drawFlatBall } from "../ball/ballFlat";
import { getErrorView, getOpening, type BallScene, type BallTarget } from "../ball/ballScene";
import { findMoment, RING_STEPS, useBallScene } from "../ball/ballStore";
import {
  describeMoment,
  describeWindow,
  nameDigit,
  sayShare,
  WINDOW_TEXT,
} from "../ball/ballTexts";
import { LEARN_STOPS, type LearnExhibitProps } from "../exhibitProps";
import {
  BACK_TEXT,
  COLUMNS_TEXT,
  describeAll,
  describeMistake,
  describeNumberChange,
  describeSize,
  describeStep,
  describeWindowChange,
  ERROR_DETAILS,
  ERROR_LABELS,
  ERROR_SOURCES,
  ERROR_TITLE,
  judgeStep,
  LANGUAGE_TEXT,
  WHOLE_TEXT,
} from "./errorTexts";
import { SIZES, useError, useErrorPicture, type ErrorSession, type Phase } from "./useError";

const PHASES: readonly (readonly [phase: Phase, label: string])[] = [
  ["before", ERROR_LABELS.before],
  ["change", ERROR_LABELS.change],
  ["after", ERROR_LABELS.after],
];

/** What the step has done, in the words that fit its numbers. */
function Outcome({ session, window }: { session: ErrorSession; window: number | null }) {
  const { ball, trial, step } = session;
  const { mistake, phase, hasTurned } = trial;
  if (window !== null && (!step || phase === "before")) return <p>{WINDOW_TEXT}</p>;
  if (!mistake || !step || phase === "before") return null;
  if (window !== null) return <p>{describeWindowChange(step, window)}</p>;
  if (!hasTurned) return <p>{BACK_TEXT}</p>;
  const allAtStart = ball.record.accuracy.at(-1) ?? 0;
  const isCostly = allAtStart - step.allAfter > 0.1;
  return (
    <>
      <p>{describeStep(step, phase !== "after" || trial.sizes.length > 1)}</p>
      <p className="error-verdict" data-costly={isCostly || undefined}>
        {judgeStep(step, mistake.digit, allAtStart)}
      </p>
      {isCostly && <p className="exhibit-note">{WHOLE_TEXT}</p>}
    </>
  );
}

interface RatesProps {
  readonly before: Float32Array;
  readonly step: StepResult | null;
  readonly allAtStart: number;
  /** Beside a film the columns say the same, so only screen readers get the table. */
  readonly isHidden: boolean;
}

/** The ten columns as numbers. */
function RatesTable({ before, step, allAtStart, isHidden }: RatesProps) {
  return (
    <table className={isHidden ? "visually-hidden" : "error-table"}>
      <caption>{ERROR_LABELS.table}</caption>
      <thead>
        <tr>
          <th scope="col">{ERROR_LABELS.digit}</th>
          <th scope="col">{ERROR_LABELS.before}</th>
          {step && <th scope="col">{ERROR_LABELS.after}</th>}
        </tr>
      </thead>
      <tbody>
        {Array.from(before, (rate, digit) => (
          <tr key={digit}>
            <th scope="row">{nameDigit(digit)}</th>
            <td>{sayShare(rate)}</td>
            {step && <td>{sayShare(step.ratesAfter[digit] ?? 0)}</td>}
          </tr>
        ))}
        <tr>
          <th scope="row">{ERROR_LABELS.allDigits}</th>
          <td>{sayShare(allAtStart)}</td>
          {step && <td>{sayShare(step.allAfter)}</td>}
        </tr>
      </tbody>
    </table>
  );
}

/** Without a graphics card: the same ball, drawn once for everything that is chosen. */
function useFlatPicture({ ball, trial, first, step }: ErrorSession) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { mistake, phase } = trial;
  const { record, rates } = ball;
  useEffect(() => {
    if (!mistake || !first) return undefined;
    const { shot, cut } = getErrorView(first.digit, mistake.digit);
    const isLearned = step !== null && phase !== "before";
    const columns = isLearned && phase === "after" ? step.ratesAfter : rates;
    return drawFlatBall(canvasRef.current, {
      layers: record.numbers,
      moment: record.steps.length - 1,
      opening: getOpening(cut),
      picture: mistake.picture,
      answer: isLearned && phase === "after" ? step.after : first,
      switchedOff: new Set(),
      rings: RING_STEPS.map((size) => findMoment(record, size)),
      view: shot,
      right: mistake.digit,
      ...(columns && { rates: columns }),
      ...(isLearned && phase === "change" && { change: step }),
      ...(isLearned && phase === "after" && { surface: step.numbers }),
    });
  }, [mistake, first, step, phase, rates, record]);
  return canvasRef;
}

interface Pointed {
  readonly target: BallTarget;
  readonly x: number;
  readonly y: number;
}

/** Lets a hand point at every number. A tap goes nearer to a window. */
function usePointing(
  stage: LearnExhibitProps["stage"],
  scene: BallScene | null,
  onChoose: (window: number) => void,
): Pointed | null {
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const chooseRef = useRef(onChoose);
  useEffect(() => {
    chooseRef.current = onChoose;
  }, [onChoose]);
  useEffect(() => {
    if (!stage || !scene) return undefined;
    stage.setPointerHandler(({ kind, x, y }, sight) => {
      const target = kind === "hover" || kind === "tap" ? scene.find(sight, x, y) : null;
      setPointed(target && { target, x, y });
      if (kind === "tap" && target?.kind === "window") chooseRef.current(target.index);
      return false;
    });
    return () => {
      stage.setPointerHandler(null);
      setPointed(null);
    };
  }, [stage, scene]);
  return pointed;
}

function Finding({ pointed, session }: { pointed: Pointed; session: ErrorSession }) {
  const { target, x, y } = pointed;
  const { kind, index, cell, moment } = target;
  const { ball, trial, step } = session;
  const isNow = moment === ball.record.steps.length - 1;
  const learned = trial.phase === "before" ? null : step;
  const shares = learned?.after.shares ?? session.first?.shares;
  const getLine = (): string => {
    if (kind === "answer") return `${sayShare(shares?.[index] ?? 0)}\u00A0%`;
    if (cell === null || !isNow) return "";
    const place = cell * WINDOW_COUNT + index;
    const before = ball.record.numbers[moment * NUMBER_COUNT + place] ?? 0;
    const after = learned?.numbers[place] ?? before;
    return describeNumberChange(cell, before, after);
  };
  const line = getLine();
  return (
    <div className="tooltip ball-finding" style={{ translate: `${x}px ${y}px` }}>
      <strong>{kind === "answer" ? nameDigit(index) : describeWindow(index)}</strong>
      {line && <span>{line}</span>}
    </div>
  );
}

/** One real learning step on a digit that the network gets wrong. */
export default function ErrorExhibit({
  stage,
  isCalm,
  change,
  onSettled,
  goTo,
  openLanguage,
}: LearnExhibitProps) {
  const isFilm = stage !== null && !isCalm;
  const session = useError(isFilm);
  const { ball, trial, first, step, place } = session;
  const { mistake, phase, hasTurned } = trial;
  const { record, reached, isDone, rates } = ball;
  const scene = useBallScene(stage, isCalm);
  const [window, setWindow] = useState<number | null>(null);
  const pointed = usePointing(stage, scene, setWindow);
  useErrorPicture({ stage, isCalm, change }, scene, session, window);
  const flatRef = useFlatPicture(session);
  const stepRef = useRef<HTMLButtonElement>(null);
  const isReady = mistake !== null && first !== null && rates !== null;
  const allAtStart = record.accuracy.at(-1) ?? 0;
  const size = SIZES[place] ?? 0;
  const learned = phase === "before" ? null : step;

  useEffect(() => {
    if (isReady) onSettled();
  }, [isReady, onSettled]);

  const getStatus = () => {
    if (isReady) return describeAll(hasTurned && learned ? learned.allAfter : allAtStart);
    if (isDone || reached === 0) return ERROR_LABELS.waiting;
    return describeMoment(record.steps[reached - 1] ?? 0, record.accuracy[reached - 1] ?? 0);
  };
  const outcome = (
    <div className="ball-story">
      <Outcome session={session} window={window} />
    </div>
  );
  const isLeading = !isFilm && step !== null;

  return (
    <>
      {stage && scene && pointed && (
        <div aria-hidden className="ball-labels">
          <Finding pointed={pointed} session={session} />
        </div>
      )}
      <Exhibit
        actions={
          <BallActions>
            <button
              className="button error-step"
              disabled={!isReady}
              onClick={() => {
                setWindow(null);
                session.learn();
              }}
              ref={stepRef}
              type="button"
            >
              {ERROR_LABELS.step}
            </button>
            {isLeading && (
              <div aria-label={ERROR_LABELS.phases} className="ball-sides" role="group">
                {PHASES.map(([name, label]) => (
                  <button
                    aria-pressed={phase === name}
                    className="button"
                    key={name}
                    onClick={() => {
                      session.showPhase(name);
                    }}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <BallSlider
              label={ERROR_LABELS.size}
              max={SIZES.length - 1}
              onChange={(next) => {
                setWindow(null);
                session.tryPlace(next);
              }}
              text={describeSize(size, learned ? learned.allAfter : allAtStart)}
              value={place}
            />
            {outcome}
            <button
              className="button"
              disabled={!isReady}
              onClick={() => {
                setWindow(null);
                session.goToNext();
              }}
              type="button"
            >
              {ERROR_LABELS.nextError}
            </button>
            <button
              className="button"
              disabled={!step}
              onClick={() => {
                setWindow(null);
                session.reset();
                // This button has nothing left to do and is switched off, so the focus moves on.
                stepRef.current?.focus({ preventScroll: true });
              }}
              type="button"
            >
              {ERROR_LABELS.reset}
            </button>
            {rates && (
              <RatesTable
                allAtStart={allAtStart}
                before={rates}
                isHidden={isFilm}
                step={hasTurned ? learned : null}
              />
            )}
            <WindowChooser onChoose={setWindow} window={window} />
            <p className="exhibit-note">{LANGUAGE_TEXT}</p>
          </BallActions>
        }
        details={{
          title: ERROR_LABELS.details,
          children: (
            <>
              {ERROR_DETAILS.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {isDone && <p>{describeLength(record.operations)}</p>}
              <h4>{ERROR_LABELS.sources}</h4>
              <ul>
                {ERROR_SOURCES.map(({ label, url }) => (
                  <li key={url}>
                    <a href={url} rel="noreferrer" target="_blank">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ),
        }}
        id="error"
        next={{ label: ERROR_LABELS.next, onClick: openLanguage }}
        picture={
          stage === null ? (
            <div className="ball-picture">
              <div aria-label={ERROR_TITLE} role="img">
                <canvas ref={flatRef} />
              </div>
            </div>
          ) : undefined
        }
        status={getStatus()}
        stops={{
          label: "Neuronale Netze",
          items: LEARN_STOPS,
          current: "error",
          onChoose: (id) => {
            const stop = LEARN_STOPS.find((other) => other.id === id);
            if (stop) goTo(stop.id);
          },
        }}
        title={ERROR_TITLE}
      >
        <p>
          {isReady
            ? describeMistake(first.digit, first.shares[first.digit] ?? 0, mistake.digit)
            : BACK_TEXT}
        </p>
        <p className="exhibit-note">{COLUMNS_TEXT}</p>
        <TrialGuide id="error" />
      </Exhibit>
    </>
  );
}
