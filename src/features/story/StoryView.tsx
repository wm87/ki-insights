import { ArrowRight, Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AppState } from "../../app/appState";
import type { UpdateApp } from "../../app/useAppState";
import { useMediaQuery } from "../../app/useMediaQuery";
import { ViewLink } from "../../app/ViewLink";
import { MODELS } from "../../domain/models";
import { getPathAt, getRecordAt } from "../../domain/records";
import { decadesToMetres } from "../../domain/scale";
import { toIsoDate, toYear } from "../../domain/time";
import { formatDistance, formatLargeNumber, formatMonth, formatNumber } from "../../lib/format";
import { PointerTooltip } from "../../ui/PointerTooltip";
import { ChapterMenu } from "../../ui/ChapterMenu";
import { CHAPTERS } from "./chapters";
import { StoryScrubber, STEPS_PER_DECADE } from "./StoryScrubber";
import { createStoryTimeline, type StoryFrame, type StoryStop } from "./storyTimeline";
import { useJourney } from "./useJourney";
import { useStoryPlayer } from "./useStoryPlayer";

interface StoryViewProps {
  readonly state: AppState;
  readonly update: UpdateApp;
  /** The heading of the page. It takes the focus after navigation, so the app owns it. */
  readonly heading: ReactNode;
}

const toStop = ({ date, travel, hold }: (typeof CHAPTERS)[number]): StoryStop => ({
  year: toYear(date),
  travel,
  hold,
});
const [firstChapter, ...otherChapters] = CHAPTERS;
const directory = CHAPTERS.map(({ date, title }) => ({ label: formatMonth(date), title }));
const TIMELINE = createStoryTimeline(
  [toStop(firstChapter), ...otherChapters.map(toStop)],
  getPathAt,
);
const CHAPTER_POSITIONS = CHAPTERS.map((_, stop) =>
  TIMELINE.getPosition(TIMELINE.getFrame(TIMELINE.getSecondsAtStop(stop))),
);
/** Turning the wheel by one notch, usually 100 pixels, moves on by a third of a power of ten. */
const DECADES_PER_WHEEL_PIXEL = 1 / 300;

function countModelsUntil(year: number): number {
  const next = MODELS.findIndex((model) => model.year > year);
  return next < 0 ? MODELS.length : next;
}

export default function StoryView({ state, update, heading }: StoryViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLElement>(null);
  const reachRef = useRef<HTMLElement>(null);
  const computeRef = useRef<HTMLElement>(null);
  const modelsRef = useRef<HTMLElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const positionRef = useRef(0);
  const prefersStillness = useMediaQuery("(prefers-reduced-motion: reduce)");
  /** Where the address leads. Later on the film has a clock of its own. */
  const [start] = useState(() => TIMELINE.getSecondsAtStop(state.chapter - 1));
  const { canvasRef, drawJourney, handlers, hovered } = useJourney(TIMELINE.getFrame(start));

  const onFrame = useCallback(
    (frame: StoryFrame, seconds: number) => {
      drawJourney(frame, seconds);
      const position = TIMELINE.getPosition(frame);
      positionRef.current = position;
      const setText = (element: HTMLElement | null, text: string) => {
        if (element && element.textContent !== text) element.textContent = text;
      };
      const date = formatMonth(toIsoDate(frame.year));
      const record = getRecordAt(frame.year);
      const reach = record ? formatDistance(decadesToMetres(record.decades)) : "";
      setText(dateRef.current, date);
      setText(reachRef.current, reach);
      setText(computeRef.current, formatLargeNumber(record?.model.compute ?? 0));
      setText(modelsRef.current, formatNumber(countModelsUntil(frame.year)));
      if (sliderRef.current) {
        sliderRef.current.value = String(Math.round(position * STEPS_PER_DECADE));
        sliderRef.current.setAttribute("aria-valuetext", `${date}, Rekord ${reach}`);
      }
      stageRef.current?.style.setProperty("--progress", String(position / TIMELINE.length));
    },
    [drawJourney],
  );

  const player = useStoryPlayer(TIMELINE, !prefersStillness, onFrame, start);
  const { pause, seek } = player;
  const chapter = CHAPTERS[player.stop] ?? firstChapter;
  const PlayIcon = player.isPlaying ? Pause : player.isFinished ? RotateCcw : Play;

  /** Only a chosen chapter goes into the address. The film itself would change it all the time. */
  const goToStop = (stop: number) => {
    const chosen = Math.min(CHAPTERS.length - 1, Math.max(0, stop));
    seek(TIMELINE.getSecondsAtStop(chosen));
    update({ chapter: chosen + 1 });
  };

  // React listens to the wheel passively, but the zoom has to replace the scrolling.
  const zoomRef = useRef<(pixels: number) => void>(undefined);
  useEffect(() => {
    zoomRef.current = (pixels) => {
      pause();
      const target = positionRef.current + pixels * DECADES_PER_WHEEL_PIXEL;
      seek(TIMELINE.getSecondsAtPosition(Math.min(TIMELINE.length, Math.max(0, target))));
    };
  });
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const onWheel = (event: WheelEvent) => {
      const page = document.documentElement;
      // Where the page itself can scroll, or somebody zooms the browser, the wheel stays theirs.
      if (
        event.ctrlKey ||
        page.scrollHeight > page.clientHeight + 1 ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1;
      zoomRef.current?.(event.deltaY * unit);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stage.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div className="story" ref={stageRef}>
      <canvas className="story-canvas" ref={canvasRef} {...handlers}>
        Eine Reise vom Millimeter zu den Sternen. Der leuchtende Kreis zeigt, wie weit die KI im
        Maßstab reicht.
      </canvas>
      {hovered && <PointerTooltip {...hovered} />}

      <header className="story-header">
        {heading}
        <ChapterMenu
          title="Kapitel"
          index={player.stop}
          items={directory}
          onOpen={pause}
          onChoose={goToStop}
        />
      </header>

      <div aria-live={player.isPlaying ? "off" : "polite"} className="story-chapter">
        <div className="story-text" key={player.stop}>
          {/* The day this text is about. Time passes below, together with the figures. */}
          <p className="story-date">{formatMonth(chapter.date)}</p>
          <h2>{chapter.title}</h2>
          <p>{chapter.text}</p>
          {chapter.hint !== undefined && <p className="story-hint">{chapter.hint}</p>}
          <p className="story-source">
            Quelle:{" "}
            {chapter.sources.map(({ label, url }, index) => (
              <Fragment key={url}>
                {index > 0 && ", "}
                <a href={url}>{label}</a>
              </Fragment>
            ))}
          </p>
        </div>
      </div>

      <div className="story-status">
        <p>
          Stand <strong ref={dateRef} />
        </p>
        <dl className="story-figures">
          <div>
            <dt>Rekord im Maßstab</dt>
            <dd ref={reachRef} />
          </div>
          <div>
            <dt>Rechenschritte</dt>
            <dd ref={computeRef} />
          </div>
          <div>
            <dt>Modelle</dt>
            <dd ref={modelsRef} />
          </div>
        </dl>
      </div>

      <div className="story-player">
        <StoryScrubber
          chapterPositions={CHAPTER_POSITIONS}
          length={TIMELINE.length}
          onSeek={(position) => {
            seek(TIMELINE.getSecondsAtPosition(position));
          }}
          sliderRef={sliderRef}
        />
        <div className="story-controls">
          <button
            aria-disabled={player.stop === 0}
            aria-label="Vorheriges Kapitel"
            className="icon-button"
            onClick={() => {
              goToStop(player.stop - 1);
            }}
            type="button"
          >
            <SkipBack aria-hidden size={20} />
          </button>
          <button
            aria-label={
              player.isPlaying
                ? "Anhalten"
                : player.isFinished
                  ? "Noch einmal ansehen"
                  : "Abspielen"
            }
            className="story-play"
            onClick={player.toggle}
            type="button"
          >
            <PlayIcon aria-hidden size={22} />
          </button>
          <button
            aria-disabled={player.stop === CHAPTERS.length - 1}
            aria-label="Nächstes Kapitel"
            className="icon-button"
            onClick={() => {
              goToStop(player.stop + 1);
            }}
            type="button"
          >
            <SkipForward aria-hidden size={20} />
          </button>
          <span className="story-position">
            Kapitel {player.stop + 1} von {CHAPTERS.length}
            <span className="story-wheel">Mit dem Mausrad zoomst du selbst</span>
          </span>
          <ViewLink
            className="button button-primary story-explore"
            state={state}
            update={update}
            view="history"
          >
            Zur Historie
            <ArrowRight aria-hidden size={18} />
          </ViewLink>
        </div>
      </div>
    </div>
  );
}
