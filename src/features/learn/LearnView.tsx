import { Pause, Play } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import type { ViewProps } from "../../app/viewProps";
import type { ExhibitId } from "../../domain/learning/exhibits";
import { reloadIfOutdated } from "../../lib/reloadIfOutdated";
import type { SceneChange } from "../../stage/scene";
import { useSceneStage } from "../../stage/useSceneStage";
import { ChapterMenu } from "../../ui/ChapterMenu";
import { LEARN_STOPS, type LearnExhibitProps } from "./exhibitProps";

const experiments = LEARN_STOPS.map((stop) => ({
  ...stop,
  hint: {
    earth: "Verschiebe Berlin und beobachte, wie die Entfernungen die Erde formen.",
    net: "Drehe eine Ziffer und prüfe, ob das Netz sie noch erkennt.",
    error: "Ändere die Schrittweite und vergleiche die Antworten vor und nach dem Lernen.",
  }[stop.id],
}));

interface LearnViewProps extends ViewProps {
  /** The heading of the page. It takes the focus after navigation, so the app owns it. */
  readonly heading: ReactNode;
}

/** Each exhibit brings its own code, so the first one does not wait for the others. */
const EXHIBIT_VIEWS: Record<ExhibitId, ComponentType<LearnExhibitProps>> = {
  earth: lazy(reloadIfOutdated(() => import("./earth/EarthExhibit"))),
  net: lazy(reloadIfOutdated(() => import("./ball/BallExhibit"))),
  error: lazy(reloadIfOutdated(() => import("./error/ErrorExhibit"))),
};

/** What machine learning is, in three exhibits on one stage. */
export default function LearnView({ state, update, heading }: LearnViewProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { kind, stage, isCalm, isStill, setStill } = useSceneStage(canvasRef);
  const StillIcon = isStill ? Play : Pause;
  // The last exhibit stays until the code of the next one has arrived.
  const exhibit = useDeferredValue(state.exhibit);
  const [way, setWay] = useState<{ readonly from: ExhibitId | null; readonly to: ExhibitId }>({
    from: null,
    to: exhibit,
  });
  if (way.to !== exhibit) setWay({ from: way.to, to: exhibit });

  const shown = useRef(exhibit);
  useEffect(() => {
    if (shown.current === exhibit) return;
    shown.current = exhibit;
    window.scrollTo({ top: 0 });
    rootRef.current?.querySelector("h2")?.focus({ preventScroll: true });
  }, [exhibit]);

  const goTo = useCallback(
    (next: ExhibitId) => {
      update({ exhibit: next }, { addToHistory: true });
    },
    [update],
  );
  const openLanguage = useCallback(() => {
    update({ view: "language", era: "start" }, { addToHistory: true });
  }, [update]);
  const prepareNext = useCallback(() => {
    void import("./ball/prepareBall").then(({ prepareBall }) => {
      prepareBall();
    });
  }, []);

  const getChange = (): SceneChange => {
    if (isCalm || way.from === null) return "cut";
    // Only this way leads inwards: through the crust of the Earth to the ball in its middle.
    return way.from === "earth" && way.to === "net" ? "dive" : "fade";
  };
  const Exhibit = EXHIBIT_VIEWS[exhibit];

  return (
    <div className="learn" data-experiment={exhibit} ref={rootRef}>
      {kind !== "flat" && <canvas aria-hidden className="scene-canvas" ref={canvasRef} />}
      <header className="learn-header">
        {heading}
        <ChapterMenu
          title="Experimente"
          items={experiments}
          index={experiments.findIndex((item) => item.id === exhibit)}
          onChoose={(index) => {
            const item = experiments[index];
            if (item && item.id !== exhibit) goTo(item.id);
          }}
        />
      </header>
      <Suspense>
        <Exhibit
          change={getChange()}
          goTo={goTo}
          isCalm={isCalm}
          key={exhibit}
          onSettled={prepareNext}
          openLanguage={openLanguage}
          stage={stage}
        />
      </Suspense>
      {kind === "flat" && (
        <p className="scene-notice">Dein Gerät zeichnet hier ohne Tiefe. Gerechnet wird genauso.</p>
      )}
      {stage && !isCalm && (
        <button
          aria-label={isStill ? "Bewegung fortsetzen" : "Bewegung anhalten"}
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
