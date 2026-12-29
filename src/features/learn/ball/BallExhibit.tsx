import { TrialGuide } from "../TrialGuide";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useMediaQuery } from "../../../app/useMediaQuery";
import { drawDigit } from "../../../domain/learning/digits";
import { CELLS, getWindowCell, isOpened, WINDOW_COUNT } from "../../../domain/learning/glassBall";
import {
  findStrongestWire,
  findWindowsOf,
  readDigit,
  type DigitAnswer,
} from "../../../domain/learning/windowNet";
import { describeLength } from "../../../domain/trainingLength";
import { formatNumber } from "../../../lib/format";
import type { SceneStage, Shot } from "../../../stage/scene";
import { Exhibit } from "../../../ui/Exhibit";
import { LEARN_STOPS, type LearnExhibitProps } from "../exhibitProps";
import { BallActions, BallSlider, DigitRow, WindowChooser } from "./BallControls";
import { drawFlatBall } from "./ballFlat";
import {
  getAnswerShot,
  getOpening,
  getOpenShot,
  getUsualCentre,
  getWideCut,
  getWindowShot,
  PAIR_SHIFT,
  PAIR_SHOT,
  REACH,
  type BallScene,
  type BallTarget,
} from "./ballScene";
import {
  askForShortNet,
  askWithout,
  findMoment,
  getNumbers,
  RING_STEPS,
  showBall,
  startBall,
  useBall,
  useBallScene,
  type BallState,
} from "./ballStore";
import { LESSON, SHORT_LESSON } from "./ballTask";
import {
  BALL_DETAILS,
  BALL_LABELS,
  BALL_SOURCES,
  BALL_TEXT,
  BALL_TITLE,
  BRIDGE_TEXT,
  describeAnswer,
  describeEnd,
  describeMark,
  describeNet,
  describeMoment,
  describeNumber,
  describePair,
  describeSwitchedOff,
  describeTime,
  describeTurn,
  describeWindow,
  describeWire,
  nameDigit,
  PAIR_NEXT,
  sayShare,
  WINDOW_TEXT,
} from "./ballTexts";

/**
 * Seconds of the film: how long a whole training grows, and what follows after how long. Whoever has
 * watched the training itself does not have to wait for the growth.
 */
const FILM = {
  growth: 4,
  untilOpen: 4.3,
  untilOpenLive: 1.5,
  untilDigit: 1.4,
  untilEnd: 1.8,
} as const;
/** The digit of the film, and the one that is turned. */
const FIRST_DIGIT = 3;
const TURNED_DIGIT = 6;
const FIRST_SEED = 4;
/** Not between two quarters of a turn, so every step of the keyboard shows something new. */
const TURN_STEP = 5;
const DRIFT = 0.05;
const NOBODY: ReadonlySet<number> = new Set();

/** What the visitor wants to see. */
interface Wish {
  /** The film goes through the first two by itself. Whoever touches anything ends it. */
  readonly phase: "growing" | "opening" | "free";
  /** `null` is always the newest one. */
  readonly moment: number | null;
  readonly isOpen: boolean;
  readonly digit: number | null;
  readonly seed: number;
  /** Degrees against the clock, only while somebody turns the six. */
  readonly angle: number | null;
  /** The digit whose windows are switched off. */
  readonly without: number | null;
  readonly isPair: boolean;
  /** On small windows only one of the two balls has room. */
  readonly side: "left" | "right";
  readonly window: number | null;
}

const START: Wish = {
  phase: "growing",
  moment: null,
  isOpen: false,
  digit: null,
  seed: FIRST_SEED,
  angle: null,
  without: null,
  isPair: false,
  side: "left",
  window: null,
};

interface Pointed {
  readonly target: BallTarget;
  readonly x: number;
  readonly y: number;
}

/** Everything that the pictures and the words need to know about the network right now. */
interface Seen {
  readonly moment: number;
  readonly numbers: Float32Array;
  readonly picture: Float32Array | null;
  readonly answer: DigitAnswer | null;
  readonly switchedOff: ReadonlySet<number>;
}

function useSeen(ball: BallState, { moment, digit, seed, angle, without }: Wish): Seen | null {
  const { reached } = ball;
  const shown = Math.min(moment ?? Infinity, reached - 1);
  const picture = useMemo(
    () => (digit === null ? null : drawDigit(digit, seed, ((angle ?? 0) * Math.PI) / 180)),
    [digit, seed, angle],
  );
  return useMemo(() => {
    if (shown < 0) return null;
    const numbers = getNumbers(ball, shown);
    const switchedOff = without === null ? NOBODY : findWindowsOf(numbers, without);
    const answer = picture && readDigit(numbers, picture, switchedOff);
    return { moment: shown, numbers, picture, answer, switchedOff };
  }, [ball, shown, picture, without]);
}

/** Where the camera belongs. */
function chooseShot({ phase, isOpen, digit, window }: Wish): Shot {
  if (window !== null) return getWindowShot(window);
  if (isOpen) return getOpenShot(digit ?? FIRST_DIGIT);
  if (digit !== null) return getAnswerShot(digit);
  const { azimuth, ...shot } = getOpenShot(FIRST_DIGIT);
  // The slow drift of the film ends where the ball will be opened.
  return { ...shot, azimuth: phase === "growing" ? azimuth - 0.3 : azimuth };
}

/** Whether a window lies in the piece that an open ball is missing. */
function isMissing(window: number, digit: number | null): boolean {
  const { direction } = CELLS[getWindowCell(window)] ?? { direction: [0, 0, 1] as const };
  return isOpened(direction, getOpening(getWideCut(digit ?? FIRST_DIGIT)));
}

/** Keeps the picture on the stage at what the visitor wants to see. */
function useBallPicture(
  { stage, isCalm, change }: Pick<LearnExhibitProps, "stage" | "isCalm" | "change">,
  scene: BallScene | null,
  ball: BallState,
  wish: Wish,
  seen: Seen | null,
  marked: number | null,
): void {
  const isSmall = useMediaQuery("(width < 48rem)");
  const { phase, isOpen, digit, seed, angle, isPair, side, window } = wish;
  const goal = seen?.moment ?? 0;

  useEffect(() => {
    if (!stage || !scene) return;
    scene.setMoment(goal, phase === "growing" && !isCalm ? FILM.growth : 0);
    stage.wake();
  }, [stage, scene, goal, phase, isCalm]);

  // Light that runs through the whole ball belongs to a new digit, not to one that a hand turns.
  const lastDigit = useRef("");
  useEffect(() => {
    if (!stage || !scene) return;
    const name = `${digit ?? ""}/${seed}/${angle === null ? "" : "turned"}`;
    scene.setDigit(seen?.picture ?? null, seen?.answer ?? null, name !== lastDigit.current);
    lastDigit.current = name;
    scene.setSwitchedOff(seen?.switchedOff ?? NOBODY);
    stage.wake();
  }, [stage, scene, digit, seed, angle, seen]);

  const { short } = ball;
  useEffect(() => {
    if (!stage || !scene) return;
    scene.setPair(isPair ? (short?.numbers ?? null) : null, isSmall ? side : "both");
    stage.wake();
  }, [stage, scene, short, isPair, side, isSmall]);

  useEffect(() => {
    if (!stage || !scene) return;
    scene.setChosen(marked);
    stage.wake();
  }, [stage, scene, marked]);

  const isPairReady = isPair && short !== null;
  const shownOn = useRef<BallScene | null>(null);
  useEffect(() => {
    if (!stage || !scene) return;
    scene.setCut(isOpen ? getWideCut(digit ?? FIRST_DIGIT) : null);
    const shot = isPairReady ? PAIR_SHOT : chooseShot({ ...START, phase, isOpen, digit, window });
    const single = window === null ? REACH.ball : REACH.window;
    const reach = isPairReady && !isSmall ? REACH.pair : single;
    showBall(stage, scene, shot, reach, shownOn.current === scene ? null : change);
    shownOn.current = scene;
    stage.setDrift(isOpen || window !== null || isPair ? 0 : DRIFT);
  }, [stage, scene, phase, isOpen, digit, window, isPair, isPairReady, isSmall, change]);

  useEffect(() => {
    if (!stage || !scene) return undefined;
    // The stage keeps the scene for the next exhibit, which wants to find it tidy.
    return () => {
      shownOn.current = null;
      stage.setDrift(0);
      stage.setCentre(getUsualCentre(stage.getSight()));
      scene.setPair(null);
      scene.setSwitchedOff(NOBODY);
      scene.setChosen(null);
    };
  }, [stage, scene]);
}

/** Lets a hand point at every number, and choose a window or a digit. */
function usePointing(
  stage: SceneStage | null,
  scene: BallScene | null,
  onChoose: (target: BallTarget) => void,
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
      if (target && kind === "tap") chooseRef.current(target);
      return false;
    });
    return () => {
      stage.setPointerHandler(null);
      setPointed(null);
    };
  }, [stage, scene]);
  return pointed;
}

/** Pixels that stay free between two marks. */
const MARK_GAP = 4;

interface MarksProps {
  readonly scene: BallScene;
  readonly record: BallState["record"];
}

/** Steps of the training on the edge of the cut. They follow the ball with every picture. */
function Marks({ scene, record }: MarksProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const marks = useMemo(
    () => [
      { label: BALL_LABELS.start, moment: 0 },
      ...[100, 300].map((step) => ({
        label: describeMark(step),
        moment: findMoment(record, step),
      })),
      { label: BALL_LABELS.now, moment: record.steps.length - 1 },
    ],
    [record],
  );
  useEffect(() => {
    scene.setFollower((sight) => {
      let end = -Infinity;
      marks.forEach(({ moment }, index) => {
        const element = listRef.current?.children[index];
        if (!(element instanceof HTMLElement)) return;
        const place = scene.getEdge(moment);
        const seen = place && sight.project(place);
        const start = (seen?.x ?? 0) - element.offsetWidth / 2;
        // On a small ball there is no room for all of them.
        const isShown = seen !== null && start - end >= MARK_GAP;
        element.style.opacity = isShown ? "1" : "0";
        if (isShown) end = start + element.offsetWidth;
        if (seen) element.style.translate = `${start.toFixed(1)}px ${seen.y.toFixed(1)}px`;
      });
    });
    return () => {
      scene.setFollower(null);
    };
  }, [scene, marks]);
  return (
    <div className="ball-marks" ref={listRef}>
      {marks.map(({ label }) => (
        <span key={label}>{label}</span>
      ))}
    </div>
  );
}

interface PairMarksProps {
  readonly scene: BallScene;
  readonly fewShare: number;
  readonly manyShare: number;
}

/** Under each of the two balls what it has seen and what it is worth. */
function PairMarks({ scene, fewShare, manyShare }: PairMarksProps) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scene.setFollower((sight) => {
      const { right, up } = sight;
      const places = [-PAIR_SHIFT, PAIR_SHIFT].map((aside) => {
        const at = (axis: 0 | 1 | 2) => right[axis] * aside - up[axis] * 1.1;
        return sight.project([at(0), at(1), at(2)]);
      });
      const room = (places[1]?.x ?? 0) - (places[0]?.x ?? 0) - 2 * MARK_GAP;
      places.forEach((place, index) => {
        const element = listRef.current?.children[index];
        if (!place || !(element instanceof HTMLElement)) return;
        element.style.maxInlineSize = `${room.toFixed(0)}px`;
        const start = place.x - element.offsetWidth / 2;
        element.style.translate = `${start.toFixed(1)}px ${place.y.toFixed(1)}px`;
      });
    });
    return () => {
      scene.setFollower(null);
    };
  }, [scene]);
  return (
    <div className="ball-marks" data-pair ref={listRef}>
      <span>{describeNet(SHORT_LESSON.examples, fewShare)}</span>
      <span>{describeNet(LESSON.examples, manyShare)}</span>
    </div>
  );
}

/** What the pointer has found, beside it. */
function Finding({ pointed, seen, ball }: { pointed: Pointed; seen: Seen; ball: BallState }) {
  const { target, x, y } = pointed;
  const { kind, index, cell } = target;
  const isPast = target.moment < seen.moment;
  const numbers = isPast ? getNumbers(ball, target.moment) : seen.numbers;
  const step = ball.record.steps[target.moment] ?? 0;
  const lines =
    kind === "answer"
      ? [seen.answer ? `${sayShare(seen.answer.shares[index] ?? 0)}\u00A0%` : ""]
      : [
          isPast ? `${BALL_LABELS.time} ${formatNumber(step)}` : "",
          cell === null ? "" : describeNumber(cell, numbers[cell * WINDOW_COUNT + index] ?? 0),
        ];
  return (
    <div className="tooltip ball-finding" style={{ translate: `${x}px ${y}px` }}>
      <strong>{kind === "answer" ? nameDigit(index) : describeWindow(index)}</strong>
      {lines.filter(Boolean).map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  );
}

interface FlatProps {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly label: string;
}

function FlatPicture({ canvasRef, label }: FlatProps) {
  return (
    <div className="ball-picture">
      <div aria-label={label} role="img">
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
}

/** While the training goes on, only every so many moments are drawn without a graphics card. */
const FLAT_PACE = 8;

/** Draws the ball without a graphics card, whenever something else is to be seen. */
function useFlatPicture(ball: BallState, wish: Wish, seen: Seen | null) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { isOpen, digit, isPair, side, window, phase } = wish;
  const { short, record, isDone } = ball;
  const isDue = isDone || phase !== "growing" || (seen?.moment ?? 0) % FLAT_PACE === 0;
  useEffect(() => {
    if (!seen || !isDue) return undefined;
    const isShort = isPair && side === "left" && short !== null;
    const isCut = isOpen && !isPair && window === null;
    return drawFlatBall(canvasRef.current, {
      layers: isShort ? short.numbers : record.numbers,
      moment: isShort ? 0 : seen.moment,
      opening: isCut ? getOpening(getWideCut(digit ?? FIRST_DIGIT)) : null,
      picture: isPair ? null : seen.picture,
      answer: isPair ? null : seen.answer,
      switchedOff: seen.switchedOff,
      rings: RING_STEPS.map((step) => findMoment(record, step)),
      view: chooseShot({ ...START, phase: "free", isOpen: isOpen && !isPair, digit, window }),
    });
  }, [seen, isDue, isOpen, digit, isPair, side, window, short, record]);
  return canvasRef;
}

interface StoryProps {
  readonly ball: BallState;
  readonly wish: Wish;
  readonly seen: Seen | null;
}

/** What is to be seen right now. */
function Story({ ball, wish, seen }: StoryProps) {
  const { without, isPair, isOpen, window, angle } = wish;
  const { short, record, switchedOff } = ball;
  if (isPair) {
    if (!short) return null;
    return (
      <>
        <p>{describePair(short.fresh, record.accuracy.at(-1) ?? 0)}</p>
        <p className="exhibit-note">{PAIR_NEXT}</p>
      </>
    );
  }
  if (window !== null && seen) {
    return (
      <>
        <p>{WINDOW_TEXT}</p>
        <p>{describeWire(findStrongestWire(seen.numbers, window))}</p>
      </>
    );
  }
  const share = seen?.answer?.shares[seen.answer.digit] ?? 0;
  if (angle !== null && seen?.answer) return <p>{describeTurn(seen.answer.digit, share)}</p>;
  const rates = without === null ? undefined : switchedOff.get(without);
  return (
    <>
      {without !== null && rates && seen ? (
        <p>{describeSwitchedOff(without, seen.switchedOff.size, rates)}</p>
      ) : (
        <p>{describeTime(isOpen)}</p>
      )}
      {seen?.answer && <p className="ball-answer">{describeAnswer(seen.answer.digit, share)}</p>}
    </>
  );
}

/** A real neural network that can be opened and looked into. */
export default function BallExhibit({ stage, isCalm, change, onSettled, goTo }: LearnExhibitProps) {
  const ball = useBall();
  const scene = useBallScene(stage, isCalm);
  const isSmall = useMediaQuery("(width < 48rem)");
  // On a small window the ball is open from the beginning, because that explains itself.
  const [wish, setWish] = useState<Wish>({ ...START, isOpen: isSmall });
  const seen = useSeen(ball, wish);
  const { record, reached, isDone, short } = ball;
  const { phase, isOpen, digit, seed, angle, without, isPair, side, window } = wish;

  useEffect(startBall, []);

  /** Whoever wants something ends the film. What it would have shown is there at once. */
  const choose = (news: Partial<Wish>) => {
    setWish((before) => ({ ...before, phase: "free", ...news }));
  };
  const showDigit = (next: number) => {
    const isAgain = next === digit && angle === null;
    choose({
      digit: next,
      seed: isAgain ? seed + 1 : FIRST_SEED,
      angle: null,
      isPair: false,
      window: null,
    });
  };
  const chooseWindow = (next: number | null) => {
    const mustClose = next !== null && isOpen && isMissing(next, digit);
    choose({ window: next, isPair: false, ...(mustClose && { isOpen: false }) });
  };

  // The film: the ball grows with its training, opens, and then sees its first digit.
  const canFilm = isDone && (stage === null || scene !== null);
  const isFilmShort = isCalm || stage === null;
  const [isLive] = useState(!isDone);
  useEffect(() => {
    if (!canFilm || phase === "free") return undefined;
    const isGrowing = phase === "growing";
    const growth = isLive ? FILM.untilOpenLive : FILM.untilOpen;
    const pause = isGrowing ? growth : FILM.untilDigit;
    const next: Partial<Wish> = isGrowing
      ? { phase: "opening", isOpen: true }
      : { phase: "free", digit: FIRST_DIGIT };
    const timer = globalThis.setTimeout(
      () => {
        setWish((before) => (before.phase === phase ? { ...before, ...next } : before));
      },
      isFilmShort ? 0 : pause * 1000,
    );
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [canFilm, phase, isFilmShort, isLive]);

  useEffect(() => {
    if (!isDone || phase !== "free") return undefined;
    const timer = globalThis.setTimeout(onSettled, FILM.untilEnd * 1000);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [isDone, phase, onSettled]);

  const pointed = usePointing(stage, scene, ({ kind, index }) => {
    if (kind === "answer") showDigit(index);
    else chooseWindow(index);
  });
  const marked = pointed?.target.kind === "window" ? pointed.target.index : window;
  useBallPicture({ stage, isCalm, change }, scene, ball, wish, seen, marked);
  const flatRef = useFlatPicture(ball, wish, seen);

  const getStatus = () => {
    if (isPair && !short) return BALL_LABELS.computing;
    if (!seen) return BALL_LABELS.computing;
    if (isDone && wish.moment === null) return describeEnd(record.busySeconds);
    return describeMoment(record.steps[seen.moment] ?? 0, record.accuracy[seen.moment] ?? 0);
  };
  const step = record.steps[seen?.moment ?? 0] ?? 0;
  const accuracy = record.accuracy[seen?.moment ?? 0] ?? 0;
  const named = nameDigit(digit ?? FIRST_DIGIT);
  // On a small window it stands with the controls, where it is seen together with the ball.
  const story = (
    <div className="ball-story">
      <Story ball={ball} seen={seen} wish={wish} />
    </div>
  );

  const chooser = <WindowChooser onChoose={chooseWindow} window={window} />;

  return (
    <>
      {stage && scene && (
        <div aria-hidden className="ball-labels">
          {isOpen && !isPair && window === null && <Marks record={record} scene={scene} />}
          {isPair && short && !isSmall && (
            <PairMarks
              fewShare={short.fresh}
              manyShare={record.accuracy.at(-1) ?? 0}
              scene={scene}
            />
          )}
          {pointed && seen && <Finding ball={ball} pointed={pointed} seen={seen} />}
        </div>
      )}
      <Exhibit
        actions={
          <BallActions>
            <DigitRow
              digit={isPair ? null : digit}
              onChoose={showDigit}
              onOther={() => {
                // Some other one, and in a new handwriting.
                const other = ((digit ?? FIRST_DIGIT) + 1 + ((seed * 7) % 9)) % 10;
                choose({ digit: other, seed: seed + 1, angle: null, isPair: false, window: null });
              }}
            />
            {isSmall && chooser}
            {angle !== null && (
              <BallSlider
                label={BALL_LABELS.turn}
                max={180}
                onChange={(next) => {
                  choose({ angle: next });
                }}
                step={TURN_STEP}
                text={`${angle}\u00A0Grad`}
                value={angle}
              />
            )}
            {/* Only the film has room for both at once, and only on a large window. */}
            {isPair && (isSmall || stage === null) && (
              <div aria-label="Welches Netz" className="ball-sides" role="group">
                {(["left", "right"] as const).map((name) => (
                  <button
                    aria-pressed={side === name}
                    className="button"
                    key={name}
                    onClick={() => {
                      choose({ side: name });
                    }}
                    type="button"
                  >
                    {BALL_LABELS[name]}
                  </button>
                ))}
              </div>
            )}
            {isSmall && story}
            <BallSlider
              label={BALL_LABELS.time}
              max={record.steps.length - 1}
              onChange={(next) => {
                // Nobody can look ahead of a training that is still going on.
                choose({ moment: next >= reached - 1 ? null : next, isPair: false });
              }}
              text={`${formatNumber(step)} von ${formatNumber(LESSON.steps)}: ${sayShare(accuracy)} von 100 richtig`}
              value={seen?.moment ?? 0}
            />
            <button
              className="button"
              onClick={() => {
                choose({ isOpen: !isOpen || isPair, isPair: false, window: null });
              }}
              type="button"
            >
              {isOpen && !isPair ? BALL_LABELS.close : BALL_LABELS.open}
            </button>
            <button
              className="button"
              disabled={!isDone}
              onClick={() => {
                const next = without === null ? (digit ?? FIRST_DIGIT) : null;
                if (next !== null) askWithout(next);
                choose({
                  without: next,
                  isPair: false,
                  window: null,
                  angle: null,
                  moment: null,
                  digit: next ?? digit,
                });
              }}
              type="button"
            >
              {without === null ? `Die ${named} ausschalten` : BALL_LABELS.switchBack}
            </button>
            <button
              aria-pressed={angle !== null}
              className="button"
              onClick={() => {
                choose(
                  angle === null
                    ? {
                        angle: 0,
                        digit: TURNED_DIGIT,
                        seed: FIRST_SEED,
                        isPair: false,
                        window: null,
                      }
                    : { angle: null },
                );
              }}
              type="button"
            >
              {BALL_LABELS.turn}
            </button>
            <button
              aria-pressed={isPair}
              className="button"
              disabled={!isDone}
              onClick={() => {
                askForShortNet();
                choose({
                  isPair: !isPair,
                  window: null,
                  angle: null,
                  without: null,
                  moment: null,
                  digit: null,
                });
              }}
              type="button"
            >
              {BALL_LABELS.pair}
            </button>
            {!isSmall && chooser}
          </BallActions>
        }
        details={{
          title: BALL_LABELS.details,
          children: (
            <>
              {BALL_DETAILS.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {isDone && <p>{describeLength(record.operations)}</p>}
              <h4>{BALL_LABELS.sources}</h4>
              <ul>
                {BALL_SOURCES.map(({ label, url }) => (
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
        id="net"
        next={{
          label: BALL_LABELS.next,
          onClick: () => {
            goTo("error");
          },
        }}
        picture={
          stage === null ? <FlatPicture canvasRef={flatRef} label={BALL_TITLE} /> : undefined
        }
        status={getStatus()}
        stops={{
          label: "Neuronale Netze",
          items: LEARN_STOPS,
          current: "net",
          onChoose: (id) => {
            const stop = LEARN_STOPS.find((other) => other.id === id);
            if (stop) goTo(stop.id);
          },
        }}
        title={BALL_TITLE}
      >
        <p>{BALL_TEXT}</p>
        <TrialGuide id="net" />
        {!isSmall && story}
        <p className="exhibit-note">{BRIDGE_TEXT}</p>
      </Exhibit>
    </>
  );
}
