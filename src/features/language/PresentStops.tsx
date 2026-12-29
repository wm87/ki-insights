import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../../app/useMediaQuery";
import { OPENING } from "../../domain/language/claims";
import type { NoiseFrame, WordTree } from "../../domain/language/contract";
import { ERAS } from "../../domain/language/eras";
import { answerAtOnce, createRiddle, MOST_STEPS, THINK_FIRST } from "../../domain/language/riddles";
import { askOwner, joinWords, OPENING_TEXT } from "../../domain/language/world";
import type { SceneStage } from "../../stage/scene";
import { Exhibit } from "../../ui/Exhibit";
import { DISC_RADIUS, getLayerHeight, QWEN4_LAYERS, type TowerPart } from "./layerTower";
import { LOOK_BACK_MARKS } from "./lookBackDisc";
import { DiscFlat, NoiseFlat, TowerFlat } from "./PresentFlat";
import { COMMON_TEXTS } from "./pastTexts";
import {
  CHECKED,
  describeLayer,
  describeOwner,
  isOwnerless,
  KNOWN_SHIPS,
  LOOK_BACK_NAMES,
  NOISE_CLAIMS,
  NOISE_PLACES,
  NOISE_ROUNDS,
  NOISE_TEXTS,
  OLD_IDEAS,
  OWNERLESS_SHIPS,
  REWARD_TEXTS,
  sayDate,
  SIZE_TEXTS,
  STANDINGS,
  TEACHING_NAMES,
  TEACHINGS,
  THINKING_TEXTS,
  TOWER_CLAIMS,
  TOWER_TEXTS,
  type Claim,
  type Teaching,
} from "./presentTexts";
import { createStops, getStopTitle, type GrownTree, type StopProps } from "./stops";
import { RewardDiagram, StepsDiagram } from "./StepsDiagram";
import { TreeFlat } from "./TreeFlat";
import { Ledger } from "./TreeStop";
import { TREE_DISTANCE, TREE_SHOTS, type TreeScene } from "./treeScene";
import { useGrownTree, type TreeWish } from "./useLanguage";

/** Radians per second, the same slow turn as in every other stop. */
const DRIFT = 0.035;
const SMALL_WINDOW = "(width < 48rem)";

// ---------------------------------------------------------------------------- What all stops share

/** Nothing of the stop before may be left over. */
function clear(scene: TreeScene): void {
  scene.setRoots(null);
  scene.setAttention(null);
  scene.setLifted([]);
}

/** Beside the words, and on phones above them. */
function centre(stage: SceneStage, isSmall: boolean): void {
  stage.setCentre(isSmall ? [0.5, 0.27] : [0.66, 0.5]);
  stage.setDrift(DRIFT);
}

/** Where a claim stands, who says it and since when. */
function Proof({ claim }: { readonly claim: Claim }) {
  const { standing, source } = claim;
  return (
    <small className="present-proof" data-standing={standing}>
      <strong>{standing}</strong>
      <a href={source.url} rel="noreferrer" target="_blank">
        {source.label}
      </a>
      <span>{sayDate(claim)}</span>
    </small>
  );
}

function Claims({ claims }: { readonly claims: readonly Claim[] }) {
  return (
    <ul className="present-claims">
      {claims.map((claim) => (
        <li key={claim.text}>
          {claim.text} <Proof claim={claim} />
        </li>
      ))}
    </ul>
  );
}

interface PresentStopProps extends Pick<StopProps, "era" | "goTo"> {
  /** What is to be seen, above the controls. */
  readonly children: ReactNode;
  readonly controls: ReactNode;
  /** What follows from it, below the controls. */
  readonly rest: ReactNode;
  readonly status?: string;
  readonly picture?: ReactNode;
  readonly texts: {
    readonly detailsTitle: string;
    readonly details: readonly string[];
    readonly sources: readonly { readonly label: string; readonly url: string }[];
  };
  /** Whether the reading sheet has to explain "belegt", "erste Ergebnisse" and "offen". */
  readonly hasStandings?: boolean;
}

/** The frame of the five stops: what is there, what can be done, what it means. */
function PresentStop({
  era,
  goTo,
  children,
  controls,
  rest,
  status = "",
  picture,
  texts,
  hasStandings = false,
}: PresentStopProps) {
  const following = ERAS[ERAS.indexOf(era) + 1] ?? "answer";
  const stops = createStops(era, goTo);
  const label = stops.items.find(({ id }) => id === following)?.label ?? "";
  return (
    <Exhibit
      actions={
        <>
          {controls}
          <div className="present-rest">{rest}</div>
        </>
      }
      details={{
        title: texts.detailsTitle,
        children: (
          <>
            {texts.details.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {hasStandings && (
              <dl className="present-standings">
                {STANDINGS.map(([standing, meaning]) => (
                  <div key={standing}>
                    <dt data-standing={standing}>{standing}</dt>
                    <dd>{meaning}</dd>
                  </div>
                ))}
              </dl>
            )}
            <h4>{COMMON_TEXTS.sources}</h4>
            <ul>
              {texts.sources.map(({ label: name, url }) => (
                <li key={url}>
                  <a href={url} rel="noreferrer" target="_blank">
                    {name}
                  </a>
                </li>
              ))}
            </ul>
            <p className="present-date">{CHECKED}</p>
          </>
        ),
      }}
      id={era}
      next={{
        label: following === "answer" ? COMMON_TEXTS.shortAnswer : `Weiter: ${label}`,
        onClick: () => {
          goTo(following);
        },
      }}
      picture={picture}
      status={status}
      stops={stops}
      title={getStopTitle(era)}
    >
      {children}
    </Exhibit>
  );
}

/** Says that a machine could not be loaded. The next question tries again. */
const getFailure = ({ latest }: StopProps): string =>
  latest.failure === null ? "" : COMMON_TEXTS.failed;

// ------------------------------------------------------------------------------------------- 2020

/** The flight that shows everything once: seconds since the beginning, mark, seconds of the way. */
const TOUR = [
  { at: 0.5, mark: 2, takes: 2.2 },
  { at: 4, mark: 3, takes: 3.2 },
] as const;
/** The first tree that knows where the coin is, small in the middle of everything. */
const TREE_OF_2017 = OPENING.find(({ era }) => era === "2017")?.tree;

function SizeStop({ era, stage, scene, isFlat, isCalm, goTo }: StopProps) {
  const isSmall = useMediaQuery(SMALL_WINDOW);
  const isStanding = isFlat || isCalm;
  const [{ mark, takes }, setFlight] = useState({ mark: isStanding ? 2 : 0, takes: 0 });
  const tour = useRef<readonly number[]>([]);
  const stopTour = () => {
    for (const timer of tour.current) window.clearTimeout(timer);
    tour.current = [];
  };

  useEffect(() => {
    if (!stage || !scene) return undefined;
    clear(scene);
    if (TREE_OF_2017) scene.showTree(TREE_OF_2017, "grow");
    scene.showLookBack(true);
    const { shot, limits } = TREE_SHOTS.disc;
    stage.show(scene, shot, limits);
    if (!isCalm) {
      tour.current = TOUR.map((flight) =>
        window.setTimeout(() => {
          setFlight(flight);
        }, flight.at * 1000),
      );
    }
    stage.setPointerHandler(({ kind }) => {
      // Whoever takes the picture into the hand does not want to be flown away.
      if (kind === "press") stopTour();
      return false;
    });
    return () => {
      stopTour();
      stage.setPointerHandler(null);
      scene.showLookBack(false);
      stage.wake();
    };
  }, [stage, scene, isCalm]);

  useEffect(() => {
    if (stage) centre(stage, isSmall);
  }, [stage, isSmall]);

  useEffect(() => {
    const goal = LOOK_BACK_MARKS[mark];
    if (!stage || !scene || !goal) return;
    const { distance, elevation } = goal;
    stage.fly({ distance: distance * (isSmall ? 1.25 : 1), elevation }, takes || undefined);
  }, [stage, scene, mark, takes, isSmall]);

  return (
    <PresentStop
      controls={
        <div aria-label={SIZE_TEXTS.marks} className="present-marks" role="group">
          {LOOK_BACK_MARKS.map(({ id, label }, index) => (
            <button
              aria-pressed={index === mark}
              className="button"
              key={id}
              onClick={() => {
                stopTour();
                setFlight({ mark: index, takes: 0 });
              }}
              type="button"
            >
              <span>{LOOK_BACK_NAMES[index]}</span>
              {label}
            </button>
          ))}
        </div>
      }
      era={era}
      goTo={goTo}
      picture={isStanding ? <DiscFlat mark={mark} /> : undefined}
      rest={
        <>
          <p>{SIZE_TEXTS.inside}</p>
          <Ledger rows={SIZE_TEXTS.change} />
        </>
      }
      status={SIZE_TEXTS.reached[mark] ?? ""}
      texts={{
        ...SIZE_TEXTS,
        details: [SIZE_TEXTS.pieces, SIZE_TEXTS.caution, SIZE_TEXTS.person, SIZE_TEXTS.empty],
      }}
    >
      <p>{SIZE_TEXTS.text}</p>
      <p className="exhibit-note">{SIZE_TEXTS.empty}</p>
    </PresentStop>
  );
}

// ------------------------------------------------------------------------------------------- 2022

/** Only the answer itself. What the machine says after the full stop belongs to other questions. */
function endAtFullStop({ begin, nodes }: WordTree): WordTree {
  const places = new Map<number, number>();
  const kept: WordTree["nodes"][number][] = [];
  nodes.forEach((node, index) => {
    const parent = places.get(node.parent);
    if (index > 0 && (parent === undefined || nodes[node.parent]?.word === ".")) return;
    places.set(index, kept.length);
    kept.push({ ...node, parent: parent ?? -1 });
  });
  return { begin, nodes: kept };
}

/** What stands on the ice until the machine has answered: the question, and nothing above it. */
const waitForTree = (begin: readonly string[]): WordTree => ({
  begin,
  nodes: [{ word: "", parent: -1, probability: 1, depth: 0 }],
});

const REWARD_SHOT = { distance: 27, azimuth: 0.1, elevation: 0.2, target: [0, 2.5, 0] } as const;

/** The three machines answer the same question. On phones only one of them is asked at a time. */
function useAnswers(props: StopProps, ship: string, only: Teaching | null) {
  const wishes = useMemo(() => {
    const text = askOwner(ship);
    return TEACHINGS.map((machine): TreeWish => ({ machine, text, least: 0.01, depth: 4 }));
  }, [ship]);
  const getWish = (index: number) =>
    only === null || only === TEACHINGS[index] ? (wishes[index] ?? null) : null;
  const before = useGrownTree(props, getWish(0))?.tree;
  const guessing = useGrownTree(props, getWish(1))?.tree;
  const strict = useGrownTree(props, getWish(2))?.tree;
  return useMemo(
    () =>
      [before, guessing, strict].map((tree) =>
        tree ? endAtFullStop(tree) : waitForTree(askOwner(ship)),
      ),
    [before, guessing, strict, ship],
  );
}

function RewardStop(props: StopProps) {
  const { era, stage, scene, isFlat, latest, goTo } = props;
  const isSmall = useMediaQuery(SMALL_WINDOW);
  const [ship, setShip] = useState<string>(OWNERLESS_SHIPS[0]);
  const [chosen, setChosen] = useState<Teaching | null>(null);
  const teaching = chosen ?? (isSmall ? "transformer" : null);
  const trees = useAnswers(props, ship, isSmall ? teaching : null);
  const only = isSmall && teaching ? trees[TEACHINGS.indexOf(teaching)] : null;

  useEffect(() => {
    if (!stage || !scene) return undefined;
    clear(scene);
    const { limits } = TREE_SHOTS.three;
    stage.show(scene, REWARD_SHOT, limits);
    return () => {
      scene.showSeveral(null);
      stage.wake();
    };
  }, [stage, scene]);

  useEffect(() => {
    if (stage) centre(stage, isSmall);
  }, [stage, isSmall]);

  useEffect(() => {
    if (!stage || !scene) return;
    if (only) {
      scene.showSeveral(null);
      scene.showTree(only, "grow");
    } else {
      scene.showSeveral(
        trees.map((tree, index) => ({
          tree,
          x: (index - 1) * TREE_DISTANCE,
          label: TEACHING_NAMES[TEACHINGS[index] ?? "transformer"],
        })),
      );
    }
    stage.wake();
  }, [stage, scene, trees, only]);

  useEffect(() => {
    if (!stage || !scene) return;
    const place = teaching === null || isSmall ? 0 : TEACHINGS.indexOf(teaching) - 1;
    const isNear = teaching !== null;
    stage.fly({
      distance: isNear ? 16 : REWARD_SHOT.distance,
      target: [place * TREE_DISTANCE, isNear ? 2.8 : 2.5, 0],
    });
  }, [stage, scene, teaching, isSmall]);

  const shown = isSmall && teaching ? [teaching] : TEACHINGS;
  const flat = (
    <div className="present-trees">
      {shown.map((name) => (
        <figure key={name}>
          <TreeFlat
            chosen={-1}
            influence={null}
            isSmall={!isSmall}
            tree={trees[TEACHINGS.indexOf(name)] ?? waitForTree([])}
          />
          <figcaption>{TEACHING_NAMES[name]}</figcaption>
        </figure>
      ))}
    </div>
  );

  return (
    <PresentStop
      controls={
        <>
          <label className="field present-choice">
            <span>{REWARD_TEXTS.shipLabel}</span>
            <select
              onChange={({ target }) => {
                setShip(target.value);
              }}
              value={ship}
            >
              <optgroup label={REWARD_TEXTS.ownerless}>
                {OWNERLESS_SHIPS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </optgroup>
              <optgroup label={REWARD_TEXTS.known}>
                {KNOWN_SHIPS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </optgroup>
            </select>
          </label>
          <div aria-label={REWARD_TEXTS.switchLabel} className="present-switch" role="group">
            {TEACHINGS.map((name) => (
              <button
                aria-pressed={name === teaching}
                className="button"
                key={name}
                onClick={() => {
                  setChosen(name === teaching && !isSmall ? null : name);
                }}
                type="button"
              >
                {TEACHING_NAMES[name]}
              </button>
            ))}
          </div>
        </>
      }
      era={era}
      goTo={goTo}
      picture={isFlat ? flat : undefined}
      rest={
        <>
          {isOwnerless(ship) && <p>{REWARD_TEXTS.method}</p>}
          {(["guessing", "strict"] as const).map((name) => (
            <p data-current={name === teaching} key={name}>
              {describeOwner(ship, name)}
            </p>
          ))}
          <Ledger rows={REWARD_TEXTS.change} />
        </>
      }
      status={getFailure(props) || (latest.isBusy ? COMMON_TEXTS.computing : "")}
      texts={REWARD_TEXTS}
    >
      <p>{REWARD_TEXTS.ask(ship)}</p>
    </PresentStop>
  );
}

// ------------------------------------------------------------------------------------------- 2024

/** Seconds that a written name stays before the next one follows. */
const NAME_SECONDS = 1.15;
const PAIR_DISTANCE = 12.4;
const PAIR_SHOT = { distance: 36, azimuth: 0.1, elevation: 0.3, target: [0, 4.6, 0] } as const;
const DIRECT_SHOT = { distance: 21, azimuth: 0.35, elevation: 0.52, target: [0, 0.9, 0] } as const;
const THOUGHT_SHOT = { distance: 28, azimuth: 0.35, elevation: 0.42, target: [0, 3.6, 0] } as const;

type Reply = "direct" | "thought";

/**
 * The last look of the second layer. It is the one that reads what the text says about a person, see
 * the test of this file.
 */
const getReadingLook = (grown: GrownTree | null): Float32Array | null =>
  grown?.attention?.at(-1) ?? null;

const findStrongest = (look: ArrayLike<number>): number => {
  let best = 0;
  for (let index = 1; index < look.length; index += 1) {
    if ((look[index] ?? 0) > (look[best] ?? 0)) best = index;
  }
  return best;
};

/** The node to which the likeliest way leads after so many words. */
function findOnWay({ nodes }: WordTree, depth: number): number {
  let node = 0;
  for (let level = 0; level < depth; level += 1) {
    // Siblings come with the likeliest first.
    const next = nodes.findIndex(({ parent }) => parent === node);
    if (next < 0) break;
    node = next;
  }
  return node;
}

function ThinkingStop(props: StopProps) {
  const { era, stage, scene, isFlat, isCalm, latest, goTo } = props;
  const isSmall = useMediaQuery(SMALL_WINDOW);
  const [steps, setSteps] = useState(4);
  const [seed, setSeed] = useState(1);
  const [chosen, setChosen] = useState<Reply | null>(null);
  const reply = chosen ?? (isSmall ? "direct" : null);
  /** How many names of the way are written. One more than there are is the end. */
  const [written, setWritten] = useState(1);
  const [isRunning, setIsRunning] = useState(false);

  const riddle = useMemo(() => createRiddle(seed, steps), [seed, steps]);
  const directWish = useMemo(
    (): TreeWish => ({
      machine: "thinking",
      text: [...riddle.text, ...answerAtOnce(riddle.start)],
      least: 0.02,
      depth: 2,
      wantsAttention: true,
    }),
    [riddle],
  );
  const thoughtWish = useMemo(
    (): TreeWish => ({
      machine: "thinking",
      text: [...riddle.text, ...THINK_FIRST],
      least: 0.02,
      // The way, the place, a full stop, and then the answer with its four words.
      depth: riddle.way.length + 6,
    }),
    [riddle],
  );
  const isAtEnd = written > riddle.way.length;
  const lookWish = useMemo(
    (): TreeWish | null =>
      reply === "thought" && !isAtEnd
        ? {
            machine: "thinking",
            text: [...riddle.text, ...THINK_FIRST, ...riddle.way.slice(0, written)],
            least: 0.5,
            depth: 1,
            wantsAttention: true,
          }
        : null,
    [riddle, reply, written, isAtEnd],
  );
  const direct = useGrownTree(props, reply === "thought" ? null : directWish);
  const thought = useGrownTree(props, reply === "direct" ? null : thoughtWish);
  const reading = useGrownTree(props, lookWish);
  const directTree = direct?.tree ?? null;
  const thoughtTree = thought?.tree ?? null;
  const look = getReadingLook(reply === "direct" ? direct : reading);
  const strongest = look ? findStrongest(look) : -1;

  // The machine writes name after name, as long as nobody chooses one.
  const isWriting = isRunning && reply === "thought" && thought?.isComplete === true && !isAtEnd;
  useEffect(() => {
    if (!isWriting) return undefined;
    const timer = window.setTimeout(() => {
      setWritten(written + 1);
    }, NAME_SECONDS * 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isWriting, written]);

  const begin = (next: Reply | null) => {
    setChosen(next);
    setWritten(isCalm ? riddle.way.length + 1 : 1);
    setIsRunning(!isCalm);
  };

  useEffect(() => {
    if (!stage || !scene) return undefined;
    clear(scene);
    return () => {
      scene.showSeveral(null);
      stage.wake();
    };
  }, [stage, scene]);

  useEffect(() => {
    if (!stage || !scene) return;
    const shots = { direct: DIRECT_SHOT, thought: THOUGHT_SHOT };
    stage.show(scene, reply ? shots[reply] : PAIR_SHOT, TREE_SHOTS.three.limits);
    centre(stage, isSmall);
  }, [stage, scene, reply, isSmall]);

  useEffect(() => {
    if (!stage || !scene) return;
    const trees = [
      directTree ? endAtFullStop(directTree) : waitForTree(directWish.text),
      thoughtTree ?? waitForTree(thoughtWish.text),
    ] as const;
    if (reply) {
      scene.showSeveral(null);
      scene.showTree(trees[reply === "direct" ? 0 : 1], "grow");
    } else {
      const { trees: names } = THINKING_TEXTS;
      scene.showSeveral([
        { tree: trees[0], x: -PAIR_DISTANCE / 2, label: names.direct },
        { tree: trees[1], x: PAIR_DISTANCE / 2, label: names.thought },
      ]);
    }
    stage.wake();
  }, [stage, scene, reply, directTree, thoughtTree, directWish, thoughtWish]);

  useEffect(() => {
    if (!stage || !scene || !reply) return;
    if (look) {
      scene.setRoots(look);
      // Whose line is read, and the word on which the look rests.
      scene.setLifted(strongest >= 4 ? [strongest - 4, strongest] : []);
    } else if (isAtEnd && reply === "thought") {
      scene.setRoots(null);
      scene.setLifted([]);
    }
    stage.wake();
  }, [stage, scene, reply, look, strongest, isAtEnd]);

  useEffect(() => {
    if (!stage || !scene || reply !== "thought" || !thoughtTree) return;
    scene.choose(isAtEnd ? -1 : findOnWay(thoughtTree, written));
    stage.wake();
  }, [stage, scene, reply, thoughtTree, written, isAtEnd]);

  const names = [...riddle.way, riddle.end];
  const getLookText = () => {
    if (reply === "direct" && look) {
      return THINKING_TEXTS.lookDirect(directWish.text[strongest] ?? "", steps === 1);
    }
    if (reply === "thought" && !isAtEnd) {
      return THINKING_TEXTS.lookThought(names[written - 1] ?? "", names[written] ?? "");
    }
    return "";
  };

  const flatTrees = [
    { id: "direct", tree: directTree && endAtFullStop(directTree), root: reply === "direct" },
    { id: "thought", tree: thoughtTree, root: reply === "thought" },
  ] as const;
  const flat = (
    <div className="present-trees">
      {flatTrees
        .filter(({ id }) => reply === null || id === reply)
        .map(({ id, tree, root }) => (
          <figure key={id}>
            <TreeFlat
              chosen={-1}
              influence={root ? look : null}
              isSmall={reply === null}
              tree={tree ?? waitForTree(riddle.text)}
            />
            <figcaption>{THINKING_TEXTS.trees[id]}</figcaption>
          </figure>
        ))}
    </div>
  );

  return (
    <PresentStop
      controls={
        <>
          <div aria-label={THINKING_TEXTS.stepsLabel} className="present-switch" role="group">
            {(["direct", "thought"] as const).map((name) => (
              <button
                aria-pressed={name === reply}
                className="button"
                key={name}
                onClick={() => {
                  begin(name === reply && !isSmall ? null : name);
                }}
                type="button"
              >
                {name === "direct" ? THINKING_TEXTS.directButton : THINKING_TEXTS.thinkButton}
              </button>
            ))}
            <button
              className="button"
              onClick={() => {
                setSeed(seed + 1);
                begin(reply);
              }}
              type="button"
            >
              {THINKING_TEXTS.newButton}
            </button>
          </div>
          <label className="field present-slider">
            <span>
              {THINKING_TEXTS.stepsLabel}: {steps}
            </span>
            <input
              max={MOST_STEPS}
              min={1}
              onChange={({ target }) => {
                setSteps(Number(target.value));
                begin(reply);
              }}
              type="range"
              value={steps}
            />
          </label>
        </>
      }
      era={era}
      goTo={goTo}
      picture={isFlat ? flat : undefined}
      rest={
        <>
          {reply === "thought" && (
            <ol aria-label={THINKING_TEXTS.chainLabel} className="present-chain">
              {names.map((name, index) => (
                <li key={name}>
                  <button
                    aria-current={index + 1 === written ? "step" : undefined}
                    data-written={index < written}
                    onClick={() => {
                      setIsRunning(false);
                      setWritten(index + 1);
                    }}
                    type="button"
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ol>
          )}
          {reply && <p className="present-look">{getLookText()}</p>}
          <StepsDiagram steps={steps} />
          <p>{THINKING_TEXTS.thought}</p>
          <p>{THINKING_TEXTS.reward}</p>
          <RewardDiagram />
          <p>{THINKING_TEXTS.caution}</p>
          <Ledger rows={THINKING_TEXTS.change} />
        </>
      }
      status={getFailure(props) || (latest.isBusy ? COMMON_TEXTS.computing : "")}
      texts={THINKING_TEXTS}
    >
      <p>{THINKING_TEXTS.ask(riddle.start)}</p>
    </PresentStop>
  );
}

// ------------------------------------------------------------------------------------------- 2026

interface LayerLabelProps {
  readonly stage: SceneStage;
  readonly layer: number;
}

/** Says beside the tower what the chosen disc is. It follows the disc while the picture turns. */
function LayerLabel({ stage, layer }: LayerLabelProps) {
  const labelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let request = 0;
    const follow = () => {
      const { right, project } = stage.getSight();
      const place = right.map(
        (way, axis) => way * DISC_RADIUS + (axis === 1 ? getLayerHeight(layer) : 0),
      );
      const spot = project([place[0] ?? 0, place[1] ?? 0, place[2] ?? 0]);
      const label = labelRef.current;
      if (label && spot) label.style.translate = `${spot.x.toFixed(1)}px ${spot.y.toFixed(1)}px`;
      request = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      cancelAnimationFrame(request);
    };
  }, [stage, layer]);
  const { name, text } = describeLayer(layer);
  return (
    <div aria-hidden className="present-labels">
      <div className="present-layer" ref={labelRef}>
        <strong>{name}</strong>
        <span>{text}</span>
      </div>
    </div>
  );
}

const BLOCK = 4;

function TowerStop({ era, stage, scene, isFlat, goTo }: StopProps) {
  const isSmall = useMediaQuery(SMALL_WINDOW);
  const [part, setPart] = useState<TowerPart | null>(null);
  const [pointed, setPointed] = useState(-1);
  const [picked, setPicked] = useState(-1);
  const layer = pointed >= 0 ? pointed : picked;
  const idea = OLD_IDEAS.find((one) => one.part === part);

  useEffect(() => {
    if (!stage || !scene) return undefined;
    clear(scene);
    scene.setText(OPENING_TEXT);
    scene.showTower(QWEN4_LAYERS);
    const { shot, limits } = TREE_SHOTS.tower;
    stage.show(scene, shot, limits);
    stage.setPointerHandler(({ kind, x, y }, sight) => {
      const find = () => {
        const found = scene.find(sight, x, y);
        return found?.kind === "layer" ? found.index : -1;
      };
      if (kind === "hover") setPointed(find());
      else if (kind === "leave" || kind === "press") setPointed(-1);
      else if (kind === "tap") setPicked(find());
      return false;
    });
    return () => {
      stage.setPointerHandler(null);
      scene.lightTower(null);
      scene.showTower(null);
      stage.wake();
    };
  }, [stage, scene]);

  useEffect(() => {
    if (stage) centre(stage, isSmall);
  }, [stage, isSmall]);

  useEffect(() => {
    scene?.lightTower(part);
    stage?.wake();
  }, [stage, scene, part]);

  return (
    <>
      <PresentStop
        controls={
          <>
            <div aria-label={TOWER_TEXTS.ideasLabel} className="present-years" role="group">
              {OLD_IDEAS.map((one) => (
                <button
                  aria-pressed={one.part === part}
                  className="button"
                  key={one.year}
                  onClick={() => {
                    setPart(one.part === part ? null : one.part);
                  }}
                  type="button"
                >
                  {one.year}
                </button>
              ))}
            </div>
            <div aria-live="polite" className="present-idea">
              {idea ? (
                <p>
                  {idea.text} <Proof claim={idea} />
                </p>
              ) : (
                <p>{TOWER_TEXTS.hint}</p>
              )}
            </div>
            <label className="field present-choice">
              <span>{TOWER_TEXTS.layerLabel}</span>
              <select
                onChange={({ target }) => {
                  setPicked(Number(target.value));
                }}
                value={picked}
              >
                <option value={-1}>{TOWER_TEXTS.noLayer}</option>
                {Array.from({ length: QWEN4_LAYERS.layers.length / BLOCK }, (_, block) => (
                  <optgroup key={block} label={TOWER_TEXTS.block(block)}>
                    {QWEN4_LAYERS.layers
                      .slice(block * BLOCK, (block + 1) * BLOCK)
                      .map((_kind, at) => {
                        const index = block * BLOCK + at;
                        const { name, text } = describeLayer(index);
                        return (
                          <option key={name} value={index}>
                            {`${name}: ${text}`}
                          </option>
                        );
                      })}
                  </optgroup>
                ))}
              </select>
            </label>
          </>
        }
        era={era}
        goTo={goTo}
        hasStandings
        picture={isFlat ? <TowerFlat layer={layer} part={part} /> : undefined}
        rest={
          <>
            <Ledger rows={TOWER_TEXTS.change} />
            <h3>{TOWER_TEXTS.notAlone}</h3>
            <Claims claims={TOWER_CLAIMS} />
          </>
        }
        texts={TOWER_TEXTS}
      >
        <p>{TOWER_TEXTS.text}</p>
        <p className="exhibit-note">{TOWER_TEXTS.honest}</p>
      </PresentStop>
      {stage && scene && layer >= 0 && <LayerLabel layer={layer} stage={stage} />}
    </>
  );
}

// --------------------------------------------------------------------------------------- tomorrow

/** Seconds that a round stays in the picture, although it is computed much faster. */
const ROUND_SECONDS = 0.26;
/** The first two sentences of the overview. What follows comes out of the noise. */
const NOISE_BEGIN = OPENING_TEXT.slice(0, 15);
/** For people who want no motion. */
const STILL_ROUNDS = [1, 8, 16, 24] as const;

interface NoiseRun {
  readonly id: number;
  readonly frames: readonly NoiseFrame[];
}

/** Asks the noise machine and keeps every round, so that a slider can go back. */
function useNoise(
  { session, latest }: StopProps,
  seed: number,
  steps: number,
): readonly NoiseFrame[] {
  const [run, setRun] = useState<NoiseRun>({ id: -1, frames: [] });
  useEffect(() => {
    const id = session.condense({ text: NOISE_BEGIN, places: NOISE_PLACES, steps, seed });
    return () => {
      session.cancel(id);
    };
  }, [session, seed, steps]);
  const { noise } = latest;
  // The session publishes only the current request and clears noise on cancellation.
  if (!noise) return [];
  if (noise.id !== run.id) {
    setRun({ id: noise.id, frames: [noise.frame] });
  } else if (noise.frame !== run.frames.at(-1)) {
    setRun({ id: noise.id, frames: [...run.frames, noise.frame] });
  }
  return run.frames;
}

function NoiseStop(props: StopProps) {
  const { era, stage, scene, isFlat, isCalm, goTo } = props;
  const isSmall = useMediaQuery(SMALL_WINDOW);
  const [seed, setSeed] = useState(1);
  const [steps, setSteps] = useState(NOISE_ROUNDS);
  const frames = useNoise(props, seed, steps);
  /** The round in the picture. `null` as long as it runs by itself. */
  const [round, setRound] = useState(0);
  const [isRunning, setIsRunning] = useState(!isCalm);
  const last = frames.at(-1)?.step ?? 0;
  const shown = Math.min(isCalm && isRunning ? steps : round, last);
  const frame = frames.findLast(({ step }) => step <= shown) ?? null;

  const canGoOn = isRunning && round < steps && round <= last;
  useEffect(() => {
    if (!canGoOn) return undefined;
    // The first moment, where nothing is certain yet, stays a little longer.
    const pause = round === 0 ? 4 : 1;
    const timer = window.setTimeout(
      () => {
        setRound(round + 1);
      },
      pause * ROUND_SECONDS * 1000,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [canGoOn, round]);

  useEffect(() => {
    if (!stage || !scene) return undefined;
    clear(scene);
    const { shot, limits } = TREE_SHOTS.noise;
    stage.show(scene, shot, limits);
    return () => {
      scene.showNoise(null);
      stage.wake();
    };
  }, [stage, scene]);

  useEffect(() => {
    if (!stage) return;
    centre(stage, isSmall);
    // Lines of text want to be read, so they do not turn away.
    stage.setDrift(0);
  }, [stage, isSmall]);

  useEffect(() => {
    if (!stage || !scene || !frame) return;
    scene.showNoise(frame);
    stage.wake();
  }, [stage, scene, frame]);

  const restart = (rounds: number, next: number) => {
    setSteps(rounds);
    setSeed(next);
    setRound(0);
    setIsRunning(true);
  };
  const open = frame?.words.filter((word) => word === null).length ?? NOISE_PLACES;
  const text = joinWords((frame?.words ?? []).map((word) => word ?? "…"));

  return (
    <PresentStop
      controls={
        <>
          <label className="field present-slider">
            <span>
              {NOISE_TEXTS.roundLabel}: {shown}
            </span>
            <input
              max={steps}
              min={0}
              onChange={({ target }) => {
                setIsRunning(false);
                setRound(Number(target.value));
              }}
              type="range"
              value={shown}
            />
          </label>
          <button
            className="button"
            onClick={() => {
              restart(steps, seed + 1);
            }}
            type="button"
          >
            <RotateCcw aria-hidden size={18} />
            {NOISE_TEXTS.againButton}
          </button>
          <button
            className="button"
            onClick={() => {
              restart(steps === 1 ? NOISE_ROUNDS : 1, seed);
            }}
            type="button"
          >
            {steps === 1 ? NOISE_TEXTS.roundsButton : NOISE_TEXTS.onceButton}
          </button>
        </>
      }
      era={era}
      goTo={goTo}
      hasStandings
      picture={
        isFlat || isCalm ? (
          <div className="present-stills">
            {(isCalm && steps > 1 ? STILL_ROUNDS : [shown]).map((step) => {
              const still = frames.findLast((one) => one.step <= step);
              return (
                still && (
                  <figure key={step}>
                    <NoiseFlat frame={still} />
                    <figcaption>
                      {NOISE_TEXTS.status(
                        still.step,
                        still.steps,
                        still.words.filter((word) => word === null).length,
                      )}
                    </figcaption>
                  </figure>
                )
              );
            })}
          </div>
        ) : undefined
      }
      rest={
        <>
          <div className="present-written">
            <h3>{NOISE_TEXTS.textLabel}</h3>
            <p>
              <span>{joinWords(NOISE_BEGIN)}</span> {text}
            </p>
          </div>
          <p>{steps === 1 ? NOISE_TEXTS.once : NOISE_TEXTS.honest}</p>
          <Ledger rows={NOISE_TEXTS.change} />
          <Claims claims={NOISE_CLAIMS} />
        </>
      }
      status={
        getFailure(props) ||
        (frame ? NOISE_TEXTS.status(frame.step, steps, open) : COMMON_TEXTS.computing)
      }
      texts={NOISE_TEXTS}
    >
      <p>{NOISE_TEXTS.text}</p>
    </PresentStop>
  );
}

// ------------------------------------------------------------------------------------------- All

/** The second half of the way: today and tomorrow. */
export function PresentStops(props: StopProps): ReactNode {
  switch (props.era) {
    case "2020":
      return <SizeStop {...props} />;
    case "2022":
      return <RewardStop {...props} />;
    case "2024":
      return <ThinkingStop {...props} />;
    case "2026":
      return <TowerStop {...props} />;
    case "tomorrow":
      return <NoiseStop {...props} />;
    case "start":
    case "1948":
    case "2003":
    case "2014":
    case "2017":
    case "answer":
      return null;
  }
}
