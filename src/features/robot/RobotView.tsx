import {
  ArrowRight,
  Brain,
  Calculator,
  Ear,
  Eye,
  Hand,
  Heart,
  Moon,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Smile,
  Sparkles,
  Speech,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { useMediaQuery } from "../../app/useMediaQuery";
import type { ViewProps } from "../../app/viewProps";
import { ViewLink } from "../../app/ViewLink";
import { useColorScheme } from "../../lib/colorScheme";
import { Demo } from "./Demo";
import { ACTION_LABELS, ACTIONS, LESSONS, type Action, type Part } from "./lessons";
import { Robot } from "./Robot";
import { useRobot } from "./useRobot";
import { useRobotStage } from "./useRobotStage";

const GREETING = "Ich bin Milli. Berühre mich, dann erkläre ich dir, wie KI funktioniert.";
const ACTION_ICONS = {
  wave: Hand,
  laugh: Smile,
  dance: Sparkles,
  turn: RotateCw,
  paint: Paintbrush,
  sleep: Moon,
};
const TOPIC_ICONS = {
  think: Brain,
  see: Eye,
  hear: Ear,
  speak: Speech,
  feel: Heart,
  compute: Calculator,
  act: Wrench,
};

export default function RobotView({ state, update }: ViewProps) {
  const prefersStillness = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [isPaused, setIsPaused] = useState(false);
  const isStill = prefersStillness || isPaused;
  const { mood, picture, robotRef, explain, perform } = useRobot(isStill);
  const isDark = useColorScheme() === "dark";
  const { canvasRef, isSolid, isReady, handlers } = useRobotStage({
    mood,
    picture,
    isStill,
    isDark,
  });
  const [part, setPart] = useState<Part>("think");
  const [visited, setVisited] = useState<Part[]>(["think"]);
  const nextLesson = LESSONS.find((entry) => !visited.includes(entry.part));
  const [isTouched, setIsTouched] = useState(false);
  const lesson = LESSONS.find((entry) => entry.part === part) ?? LESSONS[0];
  const bubble = ACTIONS.some((action) => action === mood)
    ? ACTION_LABELS[mood as Action].bubble
    : LESSONS.some((entry) => entry.part === mood)
      ? (lesson?.bubble ?? GREETING)
      : GREETING;

  const show = (next: Part) => {
    setVisited((seen) => (seen.includes(next) ? seen : [...seen, next]));
    setIsTouched(true);
    setPart(next);
    explain(next);
  };

  return (
    <div className="robot-layout">
      <section aria-label="Milli, der Roboter" className="robot-stage">
        {!prefersStillness && (
          <button
            aria-label={isPaused ? "Bewegung fortsetzen" : "Bewegung anhalten"}
            className="robot-pause"
            onClick={() => {
              setIsPaused(!isPaused);
            }}
            type="button"
          >
            {isPaused ? <Play aria-hidden size={16} /> : <Pause aria-hidden size={16} />}
          </button>
        )}
        <p aria-live="polite" className="robot-bubble">
          {bubble}
        </p>
        <div
          className="robot-figure"
          data-hints={isTouched || mood !== "idle" ? undefined : ""}
          {...handlers}
        >
          <Robot
            canvasRef={canvasRef}
            isSolid={isSolid}
            isReady={isReady}
            isStill={isStill}
            mood={mood}
            picture={picture}
            ref={robotRef}
          />
          {LESSONS.map(({ part: spot, spot: name, title, area: [x, y, width, height] }) => (
            <button
              aria-label={`${name}. ${title}`}
              aria-pressed={spot === mood}
              className="robot-spot"
              key={spot}
              onClick={() => {
                show(spot);
              }}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) show(spot);
              }}
              title={name}
              style={{
                insetInlineStart: `${x - width / 2}%`,
                insetBlockStart: `${y - height / 2}%`,
                inlineSize: `${width}%`,
                blockSize: `${height}%`,
              }}
              type="button"
            />
          ))}
        </div>
        <div aria-label="Milli etwas tun lassen" className="robot-actions" role="group">
          {ACTIONS.map((action) => {
            const Icon = ACTION_ICONS[action];
            return (
              <button
                aria-pressed={mood === action}
                key={action}
                onClick={() => {
                  setIsTouched(true);
                  perform(action);
                }}
                type="button"
              >
                <Icon size={16} aria-hidden />
                {ACTION_LABELS[action].button}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-live="polite" className="panel robot-lesson">
        <div className="lesson-progress">
          <strong>Mit Milli lernen</strong>
          <span>
            {visited.length} von {LESSONS.length} Themen geöffnet
          </span>
        </div>
        <div aria-label="Thema wählen" className="robot-topics" role="group">
          {LESSONS.map(({ part: entry, title, spot }) => {
            const Icon = TOPIC_ICONS[entry];
            return (
              <button
                aria-pressed={entry === part}
                data-visited={visited.includes(entry) || undefined}
                key={entry}
                title={spot}
                onClick={() => {
                  show(entry);
                }}
                type="button"
              >
                <Icon aria-hidden size={19} />
                {title.split(":")[0]}
              </button>
            );
          })}
        </div>
        {lesson && (
          <>
            <h2>{lesson.title}</h2>
            <p className="robot-text">{lesson.text}</p>
            <Demo isStill={isStill} key={`${part}-${String(isStill)}`} part={part} />
            <p className="robot-caution">
              <TriangleAlert aria-hidden size={18} />
              {lesson.caution}
            </p>
          </>
        )}
        <button
          type="button"
          className="lesson-next"
          onClick={() => {
            if (nextLesson) show(nextLesson.part);
            else {
              setVisited(["think"]);
              show("think");
            }
          }}
        >
          {nextLesson ? (
            <>
              Weiter zu {nextLesson.title.split(":")[0]} <ArrowRight size={17} aria-hidden />
            </>
          ) : (
            <>
              <RotateCcw size={17} aria-hidden />
              Rundgang neu starten
            </>
          )}
        </button>
        <p className="caveat">
          Milli ist eine erfundene Figur und selbst keine KI. Was echte Systeme leisten, steht unter{" "}
          <ViewLink state={state} update={update} view="skills">
            Können
          </ViewLink>
          .
        </p>
      </section>
    </div>
  );
}
