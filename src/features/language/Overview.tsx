import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMediaQuery } from "../../app/useMediaQuery";
import { OPENING } from "../../domain/language/claims";
import { EXCHANGES, getAnswer, OPENING_TEXT } from "../../domain/language/world";
import { Exhibit } from "../../ui/Exhibit";
import { COMMON_TEXTS, describeShare, MACHINE_NAMES, START_TEXTS } from "./pastTexts";
import { createStops, getStopTitle, type StopProps } from "./stops";
import { TreeFlat } from "./TreeFlat";
import { TreeCaption, TreeOverlay } from "./TreeOverlay";
import { TREE_DISTANCE, TREE_SHOTS } from "./treeScene";
import { Details } from "./TreeStop";
import { limitDepth, readLikeliest } from "./treeWords";
import { PredictionTree } from "./PredictionTree";
import { useCues, usePicking, useShot, useTreeOnStage } from "./useTreeStage";

/** Seconds at which the four trees come, and at which the film is over. */
const CUES = [0.1, 1.5, 2.6, 3.6, 5.2] as const;
const LAST = OPENING.length - 1;
/** A phone has room for five words one above the other. */
const PHONE_HEIGHT = 5;
const ANSWER = getAnswer(OPENING_TEXT).join(" ");
/** The words that the last machine finds, wherever they lie in the text. */
const FOUND_WORDS = EXCHANGES.map(({ at }) => at);
const NO_WORDS: readonly number[] = [];
/** From here all four trees are in the picture. */
const ROW_DISTANCE = 46;

/** The film runs once. Whoever comes back finds its last picture. */
let hasPlayed = false;

/** The same question for four machines. Answers in five seconds what has changed since 1948. */
export function Overview(props: StopProps): ReactNode {
  const { stage, scene, isFlat, isCalm, isStill, goTo } = props;
  const isSmall = useMediaQuery("(width < 48rem)");
  const [begin] = useState(() => (hasPlayed ? CUES.length : 0));
  /** The machine that somebody wants to see again. It ends the film. */
  const [wanted, setWanted] = useState<number | null>(null);
  const [spatial, setSpatial] = useState(false);
  const isRunning = scene !== null && !isCalm && !isStill && wanted === null;
  const cue = useCues(CUES, isRunning, begin);
  const isOver = isCalm || isFlat || wanted !== null || cue === CUES.length;
  const current = wanted ?? (isOver ? LAST : cue - 1);
  // Without motion all four stand there at once, side by side, or in small below the words.
  const hasAll = (isCalm || isFlat) && wanted === null;
  const isRow = hasAll && !isFlat && !isSmall;
  const trees = useMemo(
    () => OPENING.map(({ tree }) => (isSmall ? limitDepth(tree, PHONE_HEIGHT) : tree)),
    [isSmall],
  );
  const opening = OPENING[current];
  const showTree = opening?.era === "2017" && !hasAll && !spatial;
  const tree = showTree ? opening.tree : (trees[current] ?? null);
  const place = showTree ? { scene: null, stage: null } : props;
  const picking = usePicking(place, {
    trees: isRow ? trees : [tree],
    influence: isRow ? null : (opening?.influence ?? null),
  });

  useEffect(() => {
    if (cue === CUES.length) hasPlayed = true;
  }, [cue]);
  useEffect(() => {
    if (!scene || cue > 0 || isCalm) return;
    scene.setText(OPENING_TEXT);
    stage?.wake();
  }, [stage, scene, cue, isCalm]);

  const shot = isSmall ? "openingPhone" : "opening";
  useShot(place, isOver || cue > 0 ? shot : "sentence", isOver);
  useTreeOnStage(props, isCalm, {
    tree,
    influence: opening?.influence ?? null,
    form: opening?.era === "2014" ? "thread" : "fan",
    lifted: current === LAST ? FOUND_WORDS : NO_WORDS,
    chosen: picking.chosen,
    isHidden: isRow || showTree,
  });
  useEffect(() => {
    if (!stage || !scene || !isRow) return undefined;
    scene.showSeveral(
      OPENING.map(({ era, share, tree: whole }, index) => ({
        tree: trees[index] ?? whole,
        x: (index - LAST / 2) * TREE_DISTANCE,
        label: `${era}: ${describeShare(share)}`,
      })),
    );
    const { shot: three, limits } = TREE_SHOTS.three;
    stage.show(scene, { ...three, distance: ROW_DISTANCE }, limits);
    stage.wake();
    return () => {
      scene.showSeveral(null);
      stage.wake();
    };
  }, [stage, scene, isRow, trees]);

  const four = (
    <ol className="language-four">
      {OPENING.map(({ era, share, influence, tree: whole }, index) => (
        <li key={era}>
          <TreeFlat chosen={-1} influence={influence} isSmall tree={trees[index] ?? whole} />
          <strong>{era}</strong>
          <span>{describeShare(share)}</span>
        </li>
      ))}
    </ol>
  );
  const single = isFlat && opening && tree && (
    <TreeFlat
      chosen={picking.chosen}
      influence={opening.influence}
      onChoose={picking.pick}
      tree={tree}
    />
  );
  const picture = showTree ? (
    <PredictionTree
      tree={opening.tree}
      influence={opening.influence}
      picked={picking.picked}
      onPick={picking.pick}
      paused={isCalm || isStill}
    />
  ) : hasAll && !isRow ? (
    four
  ) : (
    single
  );

  return (
    <>
      <Exhibit
        actions={
          <>
            {opening && !hasAll && (
              <button
                className="button"
                type="button"
                onClick={() => {
                  goTo(opening.era);
                }}
              >
                Zum Modell von {opening.era}
              </button>
            )}
            {scene && opening?.era === "2017" && !hasAll && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  setSpatial(!spatial);
                }}
              >
                {spatial ? "Zur Baumgrafik" : "Baum in 3D"}
              </button>
            )}
            <button
              className="button button-primary"
              onClick={() => {
                goTo("answer");
              }}
              type="button"
            >
              {COMMON_TEXTS.shortAnswer}
            </button>
          </>
        }
        details={{
          title: START_TEXTS.detailsTitle,
          children: <Details texts={[START_TEXTS.equal]} />,
        }}
        id="start"
        next={{
          label: START_TEXTS.startButton,
          onClick: () => {
            goTo("1948");
          },
        }}
        {...(picture && { picture })}
        stops={createStops("start", goTo)}
        title={getStopTitle("start")}
      >
        <p>{START_TEXTS.lead}</p>
        <p>{START_TEXTS.text}</p>
        <div className="language-rows">
          <p id="language-rows">
            Modell und erste Wahl <span>Chance für „{ANSWER}“</span>
          </p>
          <ul aria-labelledby="language-rows">
            {OPENING.map(({ era, share, tree: example }, index) => (
              <li key={era}>
                <button
                  aria-pressed={!hasAll && index === current}
                  data-passed={index <= current}
                  onClick={() => {
                    setWanted(index);
                  }}
                  type="button"
                >
                  <strong>{era}</strong>
                  <span>
                    {MACHINE_NAMES[era]}
                    <small>„{readLikeliest(example, 3).words.join(" ")}“</small>
                  </span>
                  <i aria-hidden style={{ inlineSize: `${index <= current ? share * 100 : 0}%` }} />
                  <b>{describeShare(share)}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <p className="exhibit-note">{START_TEXTS.chosen}</p>
        <p className="exhibit-note">{START_TEXTS.honest}</p>
      </Exhibit>
      {scene && !showTree && (
        <TreeOverlay tip={picking.tip}>
          {opening && !isRow && (
            <TreeCaption
              answer={ANSWER}
              isCalm={isCalm}
              name={MACHINE_NAMES[opening.era]}
              share={opening.share}
              year={Number(opening.era)}
            />
          )}
        </TreeOverlay>
      )}
    </>
  );
}
