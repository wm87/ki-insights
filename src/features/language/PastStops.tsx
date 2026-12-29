import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../../app/useMediaQuery";
import { CLAIMS, OPENING } from "../../domain/language/claims";
import { MACHINES, type WordTree } from "../../domain/language/contract";
import {
  createNoteText,
  EXCHANGES,
  exchangeWord,
  getAnswer,
  joinWords,
  OPENING_TEXT,
} from "../../domain/language/world";
import { createRandom } from "../../lib/random";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { MemoryDiagram } from "./MemoryDiagram";
import { Overview } from "./Overview";
import {
  COMMON_TEXTS,
  COUNTING_TEXTS,
  LOOKING_TEXTS,
  MACHINE_NAMES,
  NOTE_TEXTS,
  NUMBERS_TEXTS,
  PAST_SOURCES,
} from "./pastTexts";
import type { StopProps } from "./stops";
import { TreeCaption } from "./TreeOverlay";
import { PredictionTree } from "./PredictionTree";
import { TREE_SHOTS } from "./treeScene";
import { Details, Ledger, TreeStop } from "./TreeStop";
import { countBack, drawWay, findShare, limitDepth, readLikeliest, readWay } from "./treeWords";
import { useGrownTree, type TreeWish } from "./useLanguage";
import { useCues, useLasting, usePair, usePicking, useShot, useTreeOnStage } from "./useTreeStage";

/** Words one above the other. A phone has room for the first five. */
const HEIGHTS = { wide: 12, small: 5 } as const;
/** "im blauen Fass", which every machine is asked for. */
const ANSWER = getAnswer(OPENING_TEXT);
const ANSWER_TEXT = ANSWER.join(" ");
/** The colour and the container in the second sentence. They have the same place in all texts. */
const PLACE_WORDS = EXCHANGES.map(({ at }) => at);

/** What fits into the window. */
function useRoom() {
  const isSmall = useMediaQuery("(width < 48rem)");
  return {
    depth: isSmall ? HEIGHTS.small : HEIGHTS.wide,
    shot: isSmall ? "openingPhone" : "opening",
  } as const;
}

/** What a machine has written after the question. */
function Written({ words }: { readonly words: readonly string[] }): ReactNode {
  if (words.length === 0) return null;
  return (
    <blockquote className="language-written">
      {COMMON_TEXTS.begin} <mark>{joinWords(words)}</mark>
    </blockquote>
  );
}

// ------------------------------------------------------------------------------------ 1948

/** The machine writes so many words at a press, until the ice is full. */
const WORDS_TO_WRITE = 20;
const MOST_WRITTEN = 100;
/** Milliseconds until a fresh tree stands, and from one lit word to the next. */
const TREE_PAUSE = 750;
const WORD_PAUSE = 210;

function Counting(props: StopProps): ReactNode {
  const { goTo, isCalm, latest } = props;
  const { depth, shot } = useRoom();
  const [text, setText] = useState(OPENING_TEXT);
  const [left, setLeft] = useState(0);
  const [lit, setLit] = useState<{ readonly of: WordTree; readonly node: number } | null>(null);
  const random = useRef<() => number>(Math.random);
  const wish = useMemo<TreeWish>(
    () => ({ machine: "counts", text, depth, wantsRoots: true }),
    [text, depth],
  );
  const grown = useLasting(useGrownTree(props, wish));
  const tree = grown?.tree ?? null;
  const influence = grown?.influence ?? null;
  const isFresh = tree?.begin.length === text.length && grown?.isComplete === true;
  const picking = usePicking(props, { trees: [tree], influence });
  const written = text.slice(OPENING_TEXT.length);
  const share = tree && written.length === 0 ? findShare(tree, ANSWER) : null;

  // Goes up one way of the tree, writes its words down and lets the next tree grow from there.
  useEffect(() => {
    if (left === 0 || !tree || !isFresh) return undefined;
    const way = drawWay(tree, left, random.current);
    let timer = 0;
    const write = () => {
      setText([...text, ...readWay(tree, way.at(-1) ?? 0)]);
      setLeft(way.length === 0 ? 0 : left - way.length);
      setLit(null);
    };
    const light = (step: number) => {
      const node = way[step];
      if (node === undefined) {
        write();
        return;
      }
      setLit({ of: tree, node });
      timer = window.setTimeout(light, WORD_PAUSE, step + 1);
    };
    timer = isCalm ? window.setTimeout(write) : window.setTimeout(light, TREE_PAUSE, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [left, tree, isFresh, text, isCalm]);

  useShot(props, shot, left === 0 && picking.picked < 0);
  useTreeOnStage(props, isCalm, {
    tree,
    influence,
    isComplete: grown?.isComplete ?? false,
    chosen: lit?.of === tree ? lit.node : picking.chosen,
  });

  const isFull = written.length >= MOST_WRITTEN;
  const isIdle = isFresh && left === 0;
  return (
    <TreeStop
      actions={
        <>
          <button
            className="button language-strong"
            disabled={!isIdle || isFull}
            onClick={() => {
              random.current = createRandom(Math.floor(Math.random() * 1e9));
              setLeft(WORDS_TO_WRITE);
            }}
            type="button"
          >
            {left > 0 ? COUNTING_TEXTS.writing : COUNTING_TEXTS.writeButton}
          </button>
          {isIdle && picking.picked > 0 && !isFull && (
            <button
              className="button"
              onClick={() => {
                setText([...text, ...readWay(tree, picking.picked)]);
              }}
              type="button"
            >
              {COMMON_TEXTS.goOn}
            </button>
          )}
          {written.length > 0 && (
            <button
              className="button"
              onClick={() => {
                setLeft(0);
                setLit(null);
                setText(OPENING_TEXT);
              }}
              type="button"
            >
              {COUNTING_TEXTS.againButton}
            </button>
          )}
        </>
      }
      caption={
        written.length === 0 && (
          <TreeCaption
            answer={ANSWER_TEXT}
            isCalm={isCalm}
            name={MACHINE_NAMES["1948"]}
            share={share}
            year={1948}
          />
        )
      }
      details={{
        title: COUNTING_TEXTS.detailsTitle,
        children: <Details sources={PAST_SOURCES["1948"]} texts={COUNTING_TEXTS.details} />,
      }}
      influence={influence}
      next={{
        label: COUNTING_TEXTS.next,
        onClick: () => {
          goTo("2003");
        },
      }}
      picking={picking}
      status={tree ? "" : COUNTING_TEXTS.counting(latest.wordsRead)}
      stop={props}
      tree={tree}
    >
      <p>{COUNTING_TEXTS.text}</p>
      <p>{COUNTING_TEXTS.limit(share ?? CLAIMS.shares["1948"])}</p>
      <Written words={written} />
      <Ledger rows={[[COUNTING_TEXTS.stayLabel, COUNTING_TEXTS.stay]]} />
    </TreeStop>
  );
}

// ------------------------------------------------------------------------------------ 2003

/** Every word of the text once. Signs have no neighbours worth knowing. */
const TEXT_WORDS = [...new Set(OPENING_TEXT)].filter((word) => word in CLAIMS.neighbours);

function Numbers(props: StopProps): ReactNode {
  const { goTo, isCalm } = props;
  const { depth, shot } = useRoom();
  const [word, setWord] = useState("blaue");
  const [, opening] = OPENING;
  const tree = useMemo(() => (opening ? limitDepth(opening.tree, depth) : null), [opening, depth]);
  const influence = opening?.influence ?? null;
  const lifted = useMemo(() => [OPENING_TEXT.indexOf(word)], [word]);
  const picking = usePicking(props, {
    trees: [tree],
    influence,
    onWord: ({ index }) => {
      const tapped = OPENING_TEXT[index];
      if (tapped !== undefined && TEXT_WORDS.includes(tapped)) setWord(tapped);
    },
  });
  useShot(props, shot, picking.picked < 0);
  useTreeOnStage(props, isCalm, { tree, influence, lifted, chosen: picking.chosen });

  return (
    <TreeStop
      actions={
        <div className="language-neighbours">
          <label className="field">
            <span>{NUMBERS_TEXTS.question}</span>
            <select
              onChange={({ target }) => {
                setWord(target.value);
              }}
              value={word}
            >
              {TEXT_WORDS.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <p role="status">
            {NUMBERS_TEXTS.near(word)} <strong>{CLAIMS.neighbours[word]?.join(", ")}</strong>
          </p>
        </div>
      }
      caption={
        <TreeCaption
          answer={ANSWER_TEXT}
          isCalm={isCalm}
          name={MACHINE_NAMES["2003"]}
          share={CLAIMS.shares["2003"]}
          year={2003}
        />
      }
      details={{
        title: NUMBERS_TEXTS.detailsTitle,
        children: <Details sources={PAST_SOURCES["2003"]} texts={NUMBERS_TEXTS.details} />,
      }}
      influence={influence}
      next={{
        label: NUMBERS_TEXTS.next,
        onClick: () => {
          goTo("2014");
        },
      }}
      picking={picking}
      stop={props}
      tree={tree}
    >
      <p>{NUMBERS_TEXTS.text}</p>
      <p>{NUMBERS_TEXTS.limit}</p>
      <Ledger rows={[[COMMON_TEXTS.changed, NUMBERS_TEXTS.change]]} />
    </TreeStop>
  );
}

// ------------------------------------------------------------------------------------ 2014

/** With one, two, three and four things. Each one goes on where the one before ends. */
const NOTES = [createNoteText(1), createNoteText(2), createNoteText(3), createNoteText(4)] as const;

/** The sentences about the things, without the weather before and the question after them. */
const listPutAway = (text: readonly string[], things: number): readonly string[] =>
  joinWords(text)
    .split(/(?<=\.) /)
    .slice(1, things + 1);

function Note(props: StopProps): ReactNode {
  const { scene, goTo, isCalm } = props;
  const { depth, shot } = useRoom();
  const [things, setThings] = useState(1);
  const [isCompared, setIsCompared] = useState(false);
  const [isBelow, setIsBelow] = useState(false);
  const text = NOTES[things - 1] ?? NOTES[0];
  const wish = useMemo<TreeWish>(
    () => ({ machine: "memory", text, depth, wantsRoots: true }),
    [text, depth],
  );
  const otherWish = useMemo<TreeWish | null>(
    () => (isCompared ? { machine: "transformer", text, depth } : null),
    [isCompared, text, depth],
  );
  const asked = useGrownTree(props, wish);
  const grown = useLasting(asked);
  const other = useLasting(useGrownTree(props, otherWish));
  const tree = grown?.tree ?? null;
  const otherTree = isCompared ? (other?.tree ?? null) : null;
  const isPair = tree !== null && otherTree !== null;
  const share = asked?.tree ? findShare(asked.tree, ANSWER) : null;
  const otherShare = otherTree?.begin.length === text.length ? findShare(otherTree, ANSWER) : null;
  const picking = usePicking(props, {
    trees: isPair ? [tree, otherTree] : [tree],
    influence: isPair ? null : (asked?.influence ?? null),
  });

  useShot(props, isPair ? "three" : isBelow ? "roots" : shot, !isPair && picking.picked < 0);
  useTreeOnStage(props, isCalm, {
    tree,
    influence: asked?.influence ?? null,
    form: "thread",
    isComplete: grown?.isComplete ?? false,
    lifted: PLACE_WORDS,
    chosen: picking.chosen,
    isHidden: isPair,
  });
  usePair(
    props,
    isPair
      ? [
          { year: "2014", tree },
          { year: "2017", tree: otherTree },
        ]
      : null,
  );

  return (
    <TreeStop
      actions={
        <>
          <button
            className="button language-strong"
            disabled={things === NOTES.length}
            onClick={() => {
              setThings(things + 1);
            }}
            type="button"
          >
            {NOTE_TEXTS.addButton}
          </button>
          <button
            className="button"
            disabled={things === 1}
            onClick={() => {
              setThings(things - 1);
            }}
            type="button"
          >
            {NOTE_TEXTS.removeButton}
          </button>
          <button
            aria-pressed={isCompared}
            className="button"
            onClick={() => {
              setIsCompared(!isCompared);
            }}
            type="button"
          >
            {NOTE_TEXTS.compareButton}
          </button>
          {scene && !isCompared && (
            <button
              aria-pressed={isBelow}
              className="button"
              onClick={() => {
                setIsBelow(!isBelow);
              }}
              type="button"
            >
              {COMMON_TEXTS.roots}
            </button>
          )}
          <MemoryDiagram things={things} />
        </>
      }
      caption={
        <>
          <TreeCaption
            answer={ANSWER_TEXT}
            isCalm={isCalm}
            name={MACHINE_NAMES["2014"]}
            share={share}
            year={2014}
          />
          {isPair && (
            <TreeCaption
              answer={ANSWER_TEXT}
              isCalm={isCalm}
              name={MACHINE_NAMES["2017"]}
              share={otherShare}
              year={2017}
            />
          )}
        </>
      }
      details={{
        title: NOTE_TEXTS.detailsTitle,
        children: (
          <Details
            sources={PAST_SOURCES["2014"]}
            texts={[NOTE_TEXTS.honest, NOTE_TEXTS.bahdanau]}
          />
        ),
      }}
      influence={asked?.influence ?? null}
      next={{
        label: NOTE_TEXTS.next,
        onClick: () => {
          goTo("2017");
        },
      }}
      picking={picking}
      status={asked && !asked.tree ? COMMON_TEXTS.computing : ""}
      stop={props}
      tree={tree}
    >
      <p>{NOTE_TEXTS.text}</p>
      <p>
        {NOTE_TEXTS.one} {NOTE_TEXTS.more}
      </p>
      <Ledger rows={[[COMMON_TEXTS.changed, NOTE_TEXTS.change]]} />
      <div className="language-desk">
        <ul aria-label={NOTE_TEXTS.putAway}>
          {listPutAway(text, things).map((sentence) => (
            <li key={sentence}>{sentence}</li>
          ))}
        </ul>
        <p role="status">
          {share !== null && NOTE_TEXTS.addResult(things, share)}
          {otherShare !== null && ` ${NOTE_TEXTS.compareResult(otherShare)}`}
        </p>
      </div>
    </TreeStop>
  );
}

// ------------------------------------------------------------------------------------ 2017

const LAYERS = ["1", "2", "3"] as const;
type LayerName = (typeof LAYERS)[number];
/** The sentence in which something can be changed: its first word, and the first of the two. */
const SENTENCE = { from: OPENING_TEXT.indexOf("Ida"), to: PLACE_WORDS[0] ?? 0 } as const;
const CHOICES = EXCHANGES.map(({ at, words }, index) => ({
  at,
  words,
  label: index === 0 ? LOOKING_TEXTS.colours : LOOKING_TEXTS.containers,
}));
/** Seconds until the picture shows by itself what happens to the tree if a word changes. */
const DEMONSTRATION = [4.2] as const;
const SHOWN_COLOUR = "rote";

/** It is shown once. After that everybody knows. */
let hasShown = false;

interface ChoiceProps {
  readonly label: string;
  readonly words: readonly string[];
  readonly current: string | undefined;
  readonly onChoose: (word: string) => void;
}

function Choice({ label, words, current, onChoose }: ChoiceProps): ReactNode {
  return (
    <div aria-label={label} className="language-chips" role="group">
      {words.map((word) => (
        <button
          aria-pressed={word === current}
          key={word}
          onClick={() => {
            onChoose(word);
          }}
          type="button"
        >
          {word}
        </button>
      ))}
    </div>
  );
}

interface Past {
  readonly text: readonly string[];
  /** Whether the picture has changed it by itself. */
  readonly isOurs: boolean;
}

function Looking(props: StopProps): ReactNode {
  const { stage, scene, goTo, isCalm, isStill } = props;
  const { shot } = useRoom();
  const depth = HEIGHTS.wide;
  const [spatial, setSpatial] = useState(false);
  const [past, setPast] = useState<Past>({ text: OPENING_TEXT, isOurs: false });
  const [written, setWritten] = useState<readonly string[]>([]);
  /** Which of the two words the buttons change. */
  const [open, setOpen] = useState(0);
  /** The same buttons beside the word on the ice, where somebody has tapped it. */
  const [tapped, setTapped] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const [isTouched, setIsTouched] = useState(false);
  const [layer, setLayer] = useState<LayerName>("3");
  const [isCompared, setIsCompared] = useState(false);
  const [isBelow, setIsBelow] = useState(false);

  const text = useMemo(
    () => (written.length > 0 ? [...past.text, ...written] : past.text),
    [past.text, written],
  );
  const answer = useMemo(() => getAnswer(past.text), [past.text]);
  const wish = useMemo<TreeWish>(
    () => ({
      machine: "transformer",
      text,
      depth,
      wantsRoots: true,
      ...(layer !== "3" && { afterLayer: Number(layer) }),
    }),
    [text, depth, layer],
  );
  const otherWish = useMemo<TreeWish | null>(
    () => (isCompared ? { machine: "counts", text, depth } : null),
    [isCompared, text, depth],
  );
  const asked = useGrownTree(props, wish);
  const grown = useLasting(asked);
  const other = useLasting(useGrownTree(props, otherWish));

  // The first tree was measured in advance, so nobody waits for it while the machine arrives.
  const first = OPENING.at(-1);
  const isFirst = text === OPENING_TEXT && layer === "3";
  const firstTree = useMemo(() => (first ? limitDepth(first.tree, depth) : null), [first, depth]);
  const tree = isFirst ? firstTree : (asked?.tree ?? grown?.tree ?? firstTree);
  const influence = (isFirst ? first?.influence : asked?.influence) ?? null;
  const isAnswered = isFirst || Boolean(asked?.tree);
  const otherTree = isCompared ? (other?.tree ?? null) : null;
  const isPair = tree !== null && otherTree !== null;
  const showDiagram = !isPair && !(scene && (spatial || isBelow));
  const share = tree && isAnswered && written.length === 0 ? findShare(tree, answer) : null;
  const said = tree && isAnswered ? readLikeliest(tree, answer.length) : null;

  const touch = () => {
    setIsTouched(true);
    setTapped(null);
  };
  const picking = usePicking(showDiagram ? { stage: null, scene: null } : props, {
    trees: isPair ? [tree, otherTree] : [tree],
    influence: isPair ? null : influence,
    active: PLACE_WORDS,
    onWord: ({ index, x, y }) => {
      const which = PLACE_WORDS.indexOf(index);
      if (which < 0) return;
      touch();
      setOpen(which);
      setTapped({ x, y });
    },
  });
  const exchange = useCallback((at: number, word: string, isOurs: boolean) => {
    setPast((before) =>
      before.text[at] === word ? before : { text: exchangeWord(before.text, at, word), isOurs },
    );
    setWritten([]);
  }, []);

  // Nobody has to find out alone that the past can be changed. The picture shows it once.
  const isWaiting = scene !== null && !hasShown && !isTouched && !isCalm && !isStill;
  const isTime = useCues(DEMONSTRATION, isWaiting) > 0;
  useEffect(() => {
    if (!isTime || !isWaiting) return undefined;
    const frame = requestAnimationFrame(() => {
      hasShown = true;
      exchange(SENTENCE.to, SHOWN_COLOUR, true);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isTime, isWaiting, exchange]);
  // The word that changes has to be in front, or the best moment happens behind the trunk.
  useEffect(() => {
    if (!showDiagram && past.text !== OPENING_TEXT)
      stage?.fly({ azimuth: TREE_SHOTS.opening.shot.azimuth });
  }, [stage, past.text, showDiagram]);

  useShot(
    showDiagram ? { stage: null, scene: null } : props,
    isPair ? "three" : isBelow ? "roots" : shot,
    false,
  );
  useTreeOnStage(props, isCalm, {
    tree,
    influence,
    isComplete: isFirst || (grown?.isComplete ?? false),
    lifted: PLACE_WORDS,
    chosen: picking.chosen,
    isHidden: isPair || showDiagram,
  });
  usePair(
    props,
    isPair
      ? [
          { year: "1948", tree: otherTree },
          { year: "2017", tree },
        ]
      : null,
  );

  const choice = CHOICES[open];
  const buttons = choice && (
    <Choice
      current={past.text[choice.at]}
      label={choice.label}
      onChoose={(word) => {
        touch();
        exchange(choice.at, word, false);
      }}
      words={choice.words}
    />
  );
  const changedAt = PLACE_WORDS.find((at) => past.text[at] !== OPENING_TEXT[at]);
  const describeChange = past.isOurs ? LOOKING_TEXTS.shownResult : LOOKING_TEXTS.changeResult;
  const hasResult = changedAt !== undefined && said && written.length === 0 && layer === "3";
  const getStatus = () => {
    if (isFirst || !asked) return "";
    if (!asked.tree) return COMMON_TEXTS.computing;
    if (!asked.influence) return LOOKING_TEXTS.waiting;
    return asked.isInfluenceWhole ? "" : LOOKING_TEXTS.waitingShort;
  };
  const canGoOn =
    picking.picked > 0 && text.length + 2 * HEIGHTS.wide <= MACHINES.transformer.longest;
  const [colour = "", container = ""] = PLACE_WORDS.map((at) => past.text[at]);

  return (
    <TreeStop
      diagram={
        showDiagram && tree ? (
          <PredictionTree
            tree={tree}
            influence={influence}
            picked={picking.picked}
            onPick={(node) => {
              touch();
              picking.pick(node);
            }}
            onEdit={(index, x, y) => {
              touch();
              setOpen(PLACE_WORDS.indexOf(index));
              setTapped({ x, y });
            }}
            editable={PLACE_WORDS}
            paused={isStill || isCalm}
            popup={tapped && buttons}
            onDismiss={touch}
          />
        ) : null
      }
      actions={
        <>
          {scene && !isCompared && (
            <button
              type="button"
              className="button"
              onClick={() => {
                touch();
                setSpatial(showDiagram);
                setIsBelow(false);
              }}
            >
              {showDiagram ? "Baum in 3D" : "Zur Baumgrafik"}
            </button>
          )}
          <button
            aria-pressed={isCompared}
            className="button"
            onClick={() => {
              touch();
              setIsCompared(!isCompared);
            }}
            type="button"
          >
            {LOOKING_TEXTS.compareButton}
          </button>
          {scene && !isCompared && (
            <button
              aria-pressed={isBelow}
              className="button"
              onClick={() => {
                touch();
                setIsBelow(!isBelow);
              }}
              type="button"
            >
              {COMMON_TEXTS.roots}
            </button>
          )}
          {canGoOn && tree && (
            <button
              className="button"
              onClick={() => {
                touch();
                setWritten([...written, ...readWay(tree, picking.picked)]);
              }}
              type="button"
            >
              {COMMON_TEXTS.goOn}
            </button>
          )}
          {written.length > 0 && (
            <button
              className="button"
              onClick={() => {
                setWritten([]);
              }}
              type="button"
            >
              {COUNTING_TEXTS.againButton}
            </button>
          )}
        </>
      }
      caption={
        <>
          {isPair && (
            <TreeCaption
              answer={answer.join(" ")}
              isCalm={isCalm}
              name={MACHINE_NAMES["1948"]}
              share={findShare(otherTree, answer)}
              year={1948}
            />
          )}
          {written.length === 0 && (
            <TreeCaption
              answer={answer.join(" ")}
              isCalm={isCalm}
              name={MACHINE_NAMES["2017"]}
              share={share}
              year={2017}
            />
          )}
          {tapped && (
            <div
              className="language-choice"
              style={{ insetInlineStart: tapped.x, insetBlockStart: tapped.y }}
            >
              {buttons}
            </div>
          )}
        </>
      }
      details={{
        title: LOOKING_TEXTS.detailsTitle,
        children: <Details sources={PAST_SOURCES["2017"]} texts={LOOKING_TEXTS.details} />,
      }}
      influence={influence}
      next={{
        label: LOOKING_TEXTS.next,
        onClick: () => {
          goTo("2020");
        },
      }}
      picking={picking}
      status={getStatus()}
      stop={props}
      tree={tree}
    >
      <p>{LOOKING_TEXTS.text}</p>
      <div className="language-change">
        <p>
          <strong>{LOOKING_TEXTS.changeTitle}</strong> {LOOKING_TEXTS.changeHint(colour, container)}
        </p>
        <p className="language-sentence">
          {joinWords(past.text.slice(SENTENCE.from, SENTENCE.to))}{" "}
          {CHOICES.map(({ label, at }, index) => (
            <button
              aria-label={`${label}: ${past.text[at] ?? ""}`}
              aria-pressed={open === index}
              key={label}
              onClick={() => {
                touch();
                setOpen(index);
              }}
              type="button"
            >
              {past.text[at]}
            </button>
          ))}
        </p>
        {buttons}
        <p className="language-result" role="status">
          {hasResult &&
            describeChange(countBack(past.text, changedAt), said.words.join(" "), said.share)}
        </p>
      </div>
      {isCompared && <p>{LOOKING_TEXTS.compareResult}</p>}
      <Written words={written} />
      <Ledger
        rows={[
          [COMMON_TEXTS.changed, LOOKING_TEXTS.change],
          [COMMON_TEXTS.stayed, LOOKING_TEXTS.stay],
        ]}
      />
      <p>
        {LOOKING_TEXTS.roots} {isFirst && LOOKING_TEXTS.coin}
      </p>
      <div className="language-depth">
        <p>{LOOKING_TEXTS.depthLabel}</p>
        <SegmentedControl
          label={LOOKING_TEXTS.depthLabel}
          onChange={(next) => {
            touch();
            setWritten([]);
            setLayer(next);
          }}
          options={LAYERS.map((name) => ({
            value: name,
            label: LOOKING_TEXTS.afterLayer(Number(name)),
          }))}
          value={layer}
        />
        {layer !== "3" && <p className="exhibit-note">{LOOKING_TEXTS.depth}</p>}
      </div>
    </TreeStop>
  );
}

/** The overview and the four ways of building a language machine up to 2017. */
export function PastStops(props: StopProps): ReactNode {
  switch (props.era) {
    case "1948":
      return <Counting {...props} />;
    case "2003":
      return <Numbers {...props} />;
    case "2014":
      return <Note {...props} />;
    case "2017":
      return <Looking {...props} />;
    case "start":
    case "2020":
    case "2022":
    case "2024":
    case "2026":
    case "tomorrow":
    case "answer":
      return <Overview {...props} />;
  }
}
