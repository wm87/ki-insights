import { Pause, Play } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ViewProps } from "../../app/viewProps";
import { useMediaQuery } from "../../app/useMediaQuery";
import { OPENING } from "../../domain/language/claims";
import type { Era } from "../../domain/language/eras";
import { reloadIfOutdated } from "../../lib/reloadIfOutdated";
import type { SceneStage } from "../../stage/scene";
import { useSceneStage } from "../../stage/useSceneStage";
import { ChapterMenu } from "../../ui/ChapterMenu";
import { Answer } from "./Answer";
import { PastStops } from "./PastStops";
import { COMMON_TEXTS } from "./pastTexts";
import { LANGUAGE_STOPS, PRESENT_ERAS } from "./stops";
import { createTreeScene, TREE_DISTANCE, TREE_SHOTS, type TreeScene } from "./treeScene";
import { useLanguage } from "./useLanguage";

interface LanguageViewProps extends ViewProps {
  /** The heading of the page. It takes the focus after navigation, so the app owns it. */
  readonly heading: ReactNode;
}

/** Whoever only wants the overview does not wait for the second half of the history. */
const PresentStops = lazy(
  reloadIfOutdated(async () => ({ default: (await import("./PresentStops")).PresentStops })),
);

const isPresent = (era: Era): boolean => PRESENT_ERAS.some((present) => present === era);

/** The scene of the tree, once for the whole visit. `null` until it can draw. */
function useTreeScene(stage: SceneStage | null): TreeScene | null {
  const [loaded, setLoaded] = useState<{
    readonly stage: SceneStage;
    readonly scene: TreeScene;
  } | null>(null);
  useEffect(() => {
    if (!stage) return undefined;
    const stopper = new AbortController();
    void stage.load("tree", createTreeScene, stopper.signal).then((scene) => {
      if (scene) setLoaded({ stage, scene });
    });
    return () => {
      stopper.abort();
    };
  }, [stage]);
  // After a lost graphics card there is a new stage, and the old scene is gone with the old one.
  return loaded?.stage === stage ? loaded.scene : null;
}

/** Behind the answer stand the four trees that it is about. */
function useBackdrop(stage: SceneStage | null, scene: TreeScene | null, isOn: boolean): void {
  useEffect(() => {
    if (!stage || !scene || !isOn) return undefined;
    const last = (OPENING.length - 1) / 2;
    scene.showSeveral(
      OPENING.map(({ era, tree }, index) => ({
        tree,
        x: (index - last) * TREE_DISTANCE,
        label: era,
      })),
    );
    const { shot, limits } = TREE_SHOTS.three;
    stage.show(scene, { ...shot, distance: 44, azimuth: 0 }, limits);
    stage.setDrift(0);
    stage.wake();
    return () => {
      scene.showSeveral(null);
      stage.wake();
    };
  }, [stage, scene, isOn]);
}

/** How machines have written yesterday, today and tomorrow. */
export default function LanguageView({ state: { era }, update, heading }: LanguageViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { kind, stage, isCalm, isStill, setStill } = useSceneStage(canvasRef);
  const isSmall = useMediaQuery("(width < 48rem)");
  const scene = useTreeScene(stage);
  const { session, latest } = useLanguage();
  const isAnswer = era === "answer";
  const StillIcon = isStill ? Play : Pause;
  useBackdrop(stage, scene, isAnswer && !isSmall);

  const shown = useRef(era);
  useEffect(() => {
    if (shown.current === era) return;
    shown.current = era;
    window.scrollTo({ top: 0 });
    rootRef.current?.querySelector("h2")?.focus({ preventScroll: true });
  }, [era]);

  const goTo = useCallback(
    (next: Era) => {
      update({ era: next }, { addToHistory: true });
    },
    [update],
  );
  const stop = {
    era,
    stage,
    scene,
    isFlat: kind === "flat",
    session,
    latest,
    isCalm,
    isStill,
    goTo,
  };

  return (
    <div className="language" data-era={era} ref={rootRef}>
      {kind !== "flat" && <canvas aria-hidden className="scene-canvas" ref={canvasRef} />}
      <header className="language-header">
        {heading}
        <ChapterMenu
          title="Stationen"
          items={LANGUAGE_STOPS}
          index={LANGUAGE_STOPS.findIndex((item) => item.id === era)}
          onChoose={(index) => {
            const item = LANGUAGE_STOPS[index];
            if (item && item.id !== era) goTo(item.id);
          }}
        />
      </header>
      {isAnswer ? (
        <Answer goTo={goTo} />
      ) : isPresent(era) ? (
        <Suspense>
          <PresentStops key={era} {...stop} />
        </Suspense>
      ) : (
        <PastStops key={era} {...stop} />
      )}
      {!isAnswer && era !== "start" && (
        <button
          className="button language-answer"
          onClick={() => {
            goTo("answer");
          }}
          type="button"
        >
          {COMMON_TEXTS.shortAnswer}
        </button>
      )}
      {kind === "flat" && !isAnswer && <p className="scene-notice">{COMMON_TEXTS.flatNotice}</p>}
      {stage && !isCalm && !isAnswer && (
        <button
          aria-label={isStill ? COMMON_TEXTS.play : COMMON_TEXTS.still}
          className="icon-button scene-still"
          onClick={() => {
            setStill(!isStill);
          }}
          type="button"
        >
          <StillIcon aria-hidden size={18} />
        </button>
      )}
    </div>
  );
}
