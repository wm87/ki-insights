import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { MODELS_RETRIEVED } from "../domain/models";
import { formatDate } from "../lib/format";
import { reloadIfOutdated } from "../lib/reloadIfOutdated";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { SchemeToggle } from "../ui/SchemeToggle";
import { ErrorCard, LoadingCard } from "../ui/StatusCard";
import { DEFAULT_STATE, type AppState, type View } from "./appState";
import { getViewTitle, isImmersive, type ImmersiveView } from "./navigation";
import { Sidebar } from "./Sidebar";
import { useAppState } from "./useAppState";
import type { ViewProps } from "./viewProps";

interface StageProps extends ViewProps {
  /** Views that own the whole stage also decide where the heading of the page stands. */
  readonly heading: ReactNode;
}

interface LoadableView<Props> {
  readonly Component: ComponentType<Props>;
  /** Fetches the code. Once it is there, the view opens without a placeholder. */
  readonly prepare: () => Promise<unknown>;
}

/**
 * `lazy` alone always shows the placeholder first, for about 300 ms, even when the code has long arrived. So
 * a view whose code is there is rendered directly.
 */
function createView<Props extends ViewProps>(
  load: () => Promise<{ readonly default: ComponentType<Props> }>,
): LoadableView<Props> {
  const loadOrReload = reloadIfOutdated(load);
  const LazyView = lazy(loadOrReload) as ComponentType<Props>;
  let ReadyView: ComponentType<Props> | undefined;

  return {
    prepare: async () => {
      ReadyView = (await loadOrReload()).default;
    },
    Component: function View(props) {
      // Decided once. Another component in the same place would lose what somebody has done in it.
      const [Current] = useState(() => ReadyView ?? LazyView);
      return <Current {...props} />;
    },
  };
}

const STAGE_VIEWS: Record<ImmersiveView, LoadableView<StageProps>> = {
  story: createView(() => import("../features/story/StoryView")),
  learn: createView(() => import("../features/learn/LearnView")),
  language: createView(() => import("../features/language/LanguageView")),
};

const PAGE_VIEWS: Record<Exclude<View, ImmersiveView>, LoadableView<ViewProps>> = {
  history: createView(() => import("../features/history/HistoryView")),
  robot: createView(() => import("../features/robot/RobotView")),
  companies: createView(() => import("../features/companies/CompaniesView")),
  network: createView(() => import("../features/network/NetworkView")),
  skills: createView(() => import("../features/skills/SkillsView")),
  models: createView(() => import("../features/models/ModelsView")),
  world: createView(() => import("../features/world/WorldView")),
  sources: createView(() => import("../features/sources/SourcesView")),
};

const prepareView = (view: View) => ({ ...STAGE_VIEWS, ...PAGE_VIEWS })[view].prepare();

/** Milliseconds in which the film has the window to itself after the page has opened. */
const OPENING_DURATION = 2_600;
const SIGNS_OF_LIFE = [
  "pointermove",
  "pointerdown",
  "wheel",
  "keydown",
  "focusin",
  "popstate",
] as const;

/**
 * "quiet" while the navigation and the controls hold back, "fading" once they come by themselves and
 * `null` as soon as somebody does anything. They are only transparent, never gone, so a keyboard and
 * a screen reader reach them from the first moment on.
 */
type Opening = "quiet" | "fading" | null;

/** Not every touch ends in a click. After one of these the next click means what it says. */
const ENDS_OF_TOUCH = ["pointerdown", "pointercancel", "keydown"] as const;

/**
 * A finger lands on the picture and is lifted from the link that has just appeared below it. The
 * browser counts that as a press of the link, although nobody could see it.
 */
function ignoreUncovered(touched: EventTarget | null): void {
  const stop = () => {
    window.removeEventListener("click", check, true);
    for (const end of ENDS_OF_TOUCH) window.removeEventListener(end, stop, true);
  };
  const check = (click: MouseEvent) => {
    stop();
    // A finger that slides from the icon of a button to its edge still presses this button.
    if (click.target instanceof Node && touched instanceof Node && click.target.contains(touched))
      return;
    click.preventDefault();
    click.stopPropagation();
  };
  window.addEventListener("click", check, true);
  for (const end of ENDS_OF_TOUCH) window.addEventListener(end, stop, true);
}

/** Only for a page that opens with the beginning of the film, not for somebody who comes back to it. */
function useOpening({ view, chapter }: AppState): Opening {
  const [opening, setOpening] = useState<Opening>(
    view === "story" && chapter === DEFAULT_STATE.chapter ? "quiet" : null,
  );

  useEffect(() => {
    if (opening !== "quiet") return undefined;
    const timer = setTimeout(() => {
      setOpening("fading");
    }, OPENING_DURATION);
    const wake = (event: Event) => {
      // Browsers also report a pointer that rests while the page appears below it.
      const isResting =
        event.type === "pointermove" &&
        event instanceof MouseEvent &&
        event.movementX === 0 &&
        event.movementY === 0;
      if (isResting) return;
      if (event.type === "pointerdown") ignoreUncovered(event.target);
      setOpening(null);
    };
    for (const sign of SIGNS_OF_LIFE) window.addEventListener(sign, wake, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const sign of SIGNS_OF_LIFE) window.removeEventListener(sign, wake);
    };
  }, [opening]);

  return opening;
}

/**
 * The heading takes the focus after every change of the view. It keeps it when the code of a view
 * arrives and puts a heading of its own in the place of the first one.
 */
function useHeadingFocus(view: View) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hadFocus = useRef(false);
  const previousView = useRef(view);

  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [view]);

  return useCallback((heading: HTMLHeadingElement | null) => {
    if (!heading) return undefined;
    headingRef.current = heading;
    if (hadFocus.current) heading.focus({ preventScroll: true });
    hadFocus.current = false;
    return () => {
      hadFocus.current = document.activeElement === heading;
      headingRef.current = null;
    };
  }, []);
}

export function App() {
  const [state, update] = useAppState(prepareView);
  const { view } = state;
  const opening = useOpening(state);
  const headingRef = useHeadingFocus(view);
  const title = getViewTitle(view);

  useEffect(() => {
    document.title = `${title} · KI Insights`;
  }, [title]);

  const heading = (
    <h1 id="content" ref={headingRef} tabIndex={-1}>
      {title}
    </h1>
  );
  const crashNotice = (
    <ErrorCard
      actionLabel="Seite neu laden"
      onAction={() => {
        window.location.reload();
      }}
      title="Diese Ansicht konnte nicht angezeigt werden"
    >
      Lade die Seite neu. Deine Auswahl bleibt dabei erhalten.
    </ErrorCard>
  );
  /** Built like the view itself, so that the heading stays in its place when the view arrives. */
  const renderEmptyStage = (notice?: ReactNode) => (
    <div className={view}>
      <header className={`${view}-header`}>{heading}</header>
      {notice}
    </div>
  );

  return (
    <div className="app-shell" data-opening={opening ?? undefined} data-view={view}>
      <a className="skip-link" href="#content">
        Zum Inhalt springen
      </a>
      <Sidebar state={state} update={update} />

      {isImmersive(view) ? (
        <main className="stage">
          <ErrorBoundary fallback={renderEmptyStage(crashNotice)} key={view}>
            <Suspense fallback={renderEmptyStage()}>
              <CurrentStage heading={heading} state={state} update={update} view={view} />
            </Suspense>
          </ErrorBoundary>
        </main>
      ) : (
        <div className="page">
          <main>
            <header className="page-header">
              {heading}
              <SchemeToggle />
            </header>
            <ErrorBoundary fallback={crashNotice} key={view}>
              <Suspense fallback={<LoadingCard label="Ansicht wird geladen" />}>
                <CurrentView state={state} update={update} view={view} />
              </Suspense>
            </ErrorBoundary>
          </main>
          <footer className="page-footer">
            <span>
              Daten: <a href="https://epoch.ai/data/ai-models">Epoch AI</a>,{" "}
              <a href="https://metr.org/time-horizons/">METR</a>, Microsoft. Stand{" "}
              {formatDate(MODELS_RETRIEVED)}
            </span>
            <span>Rechenaufwand ist geschätzt und kein Maß für Klugheit</span>
          </footer>
        </div>
      )}
    </div>
  );
}

function CurrentStage({ view, ...props }: StageProps & { readonly view: ImmersiveView }) {
  const { Component } = STAGE_VIEWS[view];
  return <Component {...props} />;
}

function CurrentView({
  view,
  ...props
}: ViewProps & { readonly view: Exclude<View, ImmersiveView> }) {
  const { Component } = PAGE_VIEWS[view];
  return <Component {...props} />;
}
