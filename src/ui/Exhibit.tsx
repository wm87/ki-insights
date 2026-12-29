import { ArrowRight, BookOpenText, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../app/useMediaQuery";
import { DetailsDialog } from "./DetailsDialog";

/** Milliseconds between two changes of the status. Nobody can follow or hear more. */
const STATUS_PAUSE = 2_000;

interface Stop {
  readonly id: string;
  /** One word or a year. */
  readonly label: string;
  /** The heading of the exhibit behind it. */
  readonly title: string;
}

interface Stops {
  /** What the row is, for screen readers and above the list on phones. */
  readonly label: string;
  readonly items: readonly Stop[];
  readonly current: string;
  readonly onChoose: (id: string) => void;
}

export interface ExhibitProps {
  /** Of the exhibit or stop, as in the address. */
  readonly id: string;
  readonly title: string;
  /**
   * Paragraphs. The first one leads and is a little larger. One with `className="exhibit-note"` is
   * quieter, for limits and conditions.
   */
  readonly children: ReactNode;
  /**
   * What is being calculated or has just come out. Read aloud, so it changes at most every two
   * seconds, the last text always arrives. Whatever has to follow a hand belongs into `children` or
   * `actions`.
   */
  readonly status?: string;
  /** Buttons, sliders and choices, in one wrapping row. A `.field` takes the full width. */
  readonly actions?: ReactNode;
  /**
   * Only without WebGL or without motion. Takes the place of the film where there is no
   * `.scene-canvas`, otherwise it stands below the actions.
   */
  readonly picture?: ReactNode;
  readonly details?: { readonly title: string; readonly children: ReactNode };
  readonly stops: Stops;
  readonly next?: { readonly label: string; readonly onClick: () => void };
}

/** Lets a text change only now and then. The newest one wins. */
function useCalmText(text: string): string {
  const [shown, setShown] = useState(text);
  const changedAt = useRef(-Infinity);
  useEffect(() => {
    if (text === shown) return undefined;
    const wait = Math.max(0, changedAt.current + STATUS_PAUSE - performance.now());
    const timer = window.setTimeout(() => {
      changedAt.current = performance.now();
      setShown(text);
    }, wait);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text, shown]);
  return shown;
}

/** "2003: Wörter werden zu Zahlen" says the year twice where the year stands beside it. */
const getTitle = ({ label, title }: Stop) =>
  title.startsWith(`${label}: `) ? title.slice(label.length + 2) : title;

/** All stops side by side on one line, like the years on the wall of a museum. */
function StopsLine({ label, items, current, onChoose }: Stops) {
  const id = useId();
  return (
    <nav aria-label={label} className="exhibit-stops">
      <ol>
        {items.map((stop) => (
          <li key={stop.id}>
            <button
              aria-current={stop.id === current ? "step" : undefined}
              aria-describedby={`${id}-${stop.id}`}
              onClick={() => {
                if (stop.id !== current) onChoose(stop.id);
              }}
              type="button"
            >
              {stop.label}
            </button>
            <span className="exhibit-stop-title" id={`${id}-${stop.id}`} role="tooltip">
              {getTitle(stop)}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** One stop at a time for small windows. The name in the middle opens the whole list. */
function StopsPager({ label, items, current, onChoose }: Stops) {
  const [isOpen, setIsOpen] = useState(false);
  const index = items.findIndex(({ id }) => id === current);
  const [before, stop, after] = [items[index - 1], items[index], items[index + 1]];
  return (
    <nav aria-label={label} className="exhibit-stops" data-pager>
      <button
        disabled={!before}
        onClick={() => {
          if (before) onChoose(before.id);
        }}
        type="button"
      >
        <ChevronLeft aria-hidden size={18} />
        Zurück
        {before && <span className="visually-hidden">: {before.label}</span>}
      </button>
      <button
        aria-haspopup="dialog"
        onClick={() => {
          setIsOpen(true);
        }}
        type="button"
      >
        <strong>{stop?.label}</strong>
        <span>
          {index + 1} von {items.length}
          <ChevronUp aria-hidden size={14} />
        </span>
      </button>
      <button
        disabled={!after}
        onClick={() => {
          if (after) onChoose(after.id);
        }}
        type="button"
      >
        Weiter
        {after && <span className="visually-hidden">: {after.label}</span>}
        <ChevronRight aria-hidden size={18} />
      </button>
      <DetailsDialog
        isOpen={isOpen}
        onClose={() => {
          setIsOpen(false);
        }}
        title={label}
      >
        <ol className="exhibit-stop-list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                aria-current={item.id === current ? "step" : undefined}
                onClick={() => {
                  setIsOpen(false);
                  if (item.id !== current) onChoose(item.id);
                }}
                type="button"
              >
                <strong>{item.label}</strong>
                <span>{getTitle(item)}</span>
              </button>
            </li>
          ))}
        </ol>
      </DetailsDialog>
    </nav>
  );
}

/**
 * The frame of every exhibit: its words beside the picture, on phones below it, and the way to all
 * others. The picture itself lies behind, see `.scene-canvas`, and every pointer that does not touch
 * a word or a button reaches it.
 */
export function Exhibit({
  id,
  title,
  children,
  status = "",
  actions,
  picture,
  details,
  stops,
  next,
}: ExhibitProps) {
  const [isReading, setIsReading] = useState(false);
  const isSmall = useMediaQuery("(width < 48rem)");
  const shownStatus = useCalmText(status);
  const titleId = `exhibit-${id}`;
  return (
    <section aria-labelledby={titleId} className="exhibit">
      <div className="exhibit-text">
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        {children}
        <p className="exhibit-status" role="status">
          {shownStatus}
        </p>
      </div>
      {actions !== undefined && <div className="exhibit-actions">{actions}</div>}
      {picture !== undefined && <div className="exhibit-picture">{picture}</div>}
      {(next ?? details) && (
        <div className="exhibit-onward">
          {next && (
            <button className="button button-primary" onClick={next.onClick} type="button">
              {next.label}
              <ArrowRight aria-hidden size={18} />
            </button>
          )}
          {details && (
            <button
              aria-haspopup="dialog"
              className="button"
              onClick={() => {
                setIsReading(true);
              }}
              type="button"
            >
              <BookOpenText aria-hidden size={18} />
              Genauer
            </button>
          )}
        </div>
      )}
      {details && (
        <DetailsDialog
          isOpen={isReading}
          onClose={() => {
            setIsReading(false);
          }}
          title={details.title}
        >
          {details.children}
        </DetailsDialog>
      )}
      {isSmall ? <StopsPager {...stops} /> : <StopsLine {...stops} />}
    </section>
  );
}
