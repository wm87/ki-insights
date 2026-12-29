import { useEffect, useRef, useState, type ReactNode } from "react";
import { PointerTooltip } from "../../ui/PointerTooltip";
import { describeShare } from "./pastTexts";

/** Seconds for a number to run from one value to the next. */
const RUN_SECONDS = 0.6;
/** CSS pixels at the end of the window in which a label opens towards its middle. */
const LABEL_ROOM = 280;

/** Lets a number run to its new value, like the counter of an old instrument. */
function useRunning(goal: number, isCalm: boolean): number {
  const [shown, setShown] = useState(goal);
  const current = useRef(goal);
  useEffect(() => {
    const from = current.current;
    if (from === goal) return undefined;
    const start = performance.now();
    let request = 0;
    const run = (now: number) => {
      const time = isCalm ? 1 : Math.min(1, Math.max(0, now - start) / 1000 / RUN_SECONDS);
      current.current = from + (goal - from) * time * (2 - time);
      setShown(current.current);
      if (time < 1) request = requestAnimationFrame(run);
    };
    request = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(request);
    };
  }, [goal, isCalm]);
  return isCalm ? goal : shown;
}

interface CaptionProps {
  readonly year: number;
  /** What the machine is, in one or two words. */
  readonly name: string;
  /** Of the right answer. `null` while nothing is known. */
  readonly share: number | null;
  /** The right answer, for example "im blauen Fass". */
  readonly answer: string;
  readonly isCalm: boolean;
}

/** Year and number of one machine, large beside its tree. The words beside it say the same. */
export function TreeCaption({ year, name, share, answer, isCalm }: CaptionProps): ReactNode {
  const runningYear = useRunning(year, isCalm);
  const runningShare = useRunning(share ?? 0, isCalm);
  const [, before, number] = /^(über )?(.*)$/.exec(describeShare(runningShare)) ?? [];
  return (
    <div className="language-caption" data-waiting={share === null}>
      <span className="language-caption-year">{Math.round(runningYear)}</span>
      <span className="language-caption-name">{name}</span>
      <strong>
        {before && <small>{before.trim()}</small>}
        {number}
      </strong>
      <span className="language-caption-answer">„{answer}“</span>
    </div>
  );
}

interface TreeOverlayProps {
  /** Beside the tree, see `TreeCaption`. */
  readonly children?: ReactNode;
  /** What a pointer rests on. */
  readonly tip: {
    readonly x: number;
    readonly y: number;
    readonly title: string;
    readonly detail: string;
  } | null;
}

/** Everything that lies on the picture and moves with the window, not with the text. */
export function TreeOverlay({ children, tip }: TreeOverlayProps): ReactNode {
  return (
    <div className="language-overlay">
      {children}
      {tip && (
        <PointerTooltip
          detail={tip.detail}
          position={{ x: tip.x, y: tip.y, isNearEnd: tip.x > window.innerWidth - LABEL_ROOM }}
          title={tip.title}
        />
      )}
    </div>
  );
}
