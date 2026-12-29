import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../../../app/useMediaQuery";
import { WINDOW_COUNT } from "../../../domain/learning/glassBall";
import { formatNumber } from "../../../lib/format";
import { describeWindow, nameDigit } from "./ballTexts";

/** What belongs to the picture on a small window, as a share of its height. */
const PICTURE_SHARE = 0.47;
/** Pixels at the lower edge of a small window that the ways to other places take. */
const FOOT = 124;
/** After so many scrolled pixels somebody wants to read again. */
const LEAST_SCROLL = 80;
/** Milliseconds in which the page may still be moving by itself. */
const OWN_SCROLL = 800;

/**
 * Everything that changes the picture. On a small window the words lie over the picture as soon as
 * the controls are in reach. So they step aside while a hand is on the controls, and come back when
 * it scrolls on.
 */
export function BallActions({ children }: { readonly children: ReactNode }) {
  const isSmall = useMediaQuery("(width < 48rem)");
  const isCalm = useMediaQuery("(prefers-reduced-motion: reduce)");
  const rootRef = useRef<HTMLDivElement>(null);
  const restRef = useRef({ place: 0, from: 0 });
  const [isAtWork, setIsAtWork] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !isSmall) return undefined;
    const begin = ({ target }: Event) => {
      const box = root.parentElement?.getBoundingClientRect();
      if (!box || !(target instanceof Element)) return;
      // Only as far as the used control stays in reach, and never under a hand on a slider.
      const room = window.innerHeight - FOOT - target.getBoundingClientRect().bottom;
      const covered = window.innerHeight * PICTURE_SHARE - box.top;
      const isSlider = target instanceof HTMLInputElement;
      const way = isSlider ? 0 : Math.max(0, Math.min(room, covered));
      restRef.current = { place: window.scrollY, from: performance.now() + OWN_SCROLL };
      if (way > 0) window.scrollBy({ top: -way, behavior: isCalm ? "auto" : "smooth" });
      setIsAtWork(true);
    };
    // Heard here for all controls at once, whether a hand or a keyboard uses them.
    root.addEventListener("click", begin);
    root.addEventListener("input", begin);
    return () => {
      root.removeEventListener("click", begin);
      root.removeEventListener("input", begin);
    };
  }, [isSmall, isCalm]);

  useEffect(() => {
    if (!isAtWork) return undefined;
    const follow = () => {
      const rest = restRef.current;
      if (performance.now() < rest.from) rest.place = window.scrollY;
      else if (Math.abs(window.scrollY - rest.place) > LEAST_SCROLL) setIsAtWork(false);
    };
    window.addEventListener("scroll", follow, { passive: true });
    return () => {
      window.removeEventListener("scroll", follow);
    };
  }, [isAtWork]);

  return (
    <div
      className="ball-actions"
      data-at-work={isSmall && isAtWork ? true : undefined}
      ref={rootRef}
    >
      {children}
    </div>
  );
}

interface DigitRowProps {
  readonly digit: number | null;
  readonly onChoose: (digit: number) => void;
  readonly onOther: () => void;
}

/** What the network gets to see. */
export function DigitRow({ digit, onChoose, onOther }: DigitRowProps) {
  return (
    <div className="ball-digits">
      <div aria-label="Ziffer wählen" role="group">
        {Array.from({ length: 10 }, (_, index) => (
          <button
            aria-label={nameDigit(index)}
            aria-pressed={index === digit}
            key={index}
            onClick={() => {
              onChoose(index);
            }}
            type="button"
          >
            {index}
          </button>
        ))}
      </div>
      <button className="button" onClick={onOther} type="button">
        Andere Ziffer
      </button>
    </div>
  );
}

interface SliderProps {
  readonly label: string;
  /** What the thumb stands on, for everybody and in words for screen readers. */
  readonly text: string;
  readonly value: number;
  readonly max: number;
  readonly step?: number;
  readonly onChange: (value: number) => void;
}

export function BallSlider({ label, text, value, max, step = 1, onChange }: SliderProps) {
  const id = useId();
  return (
    <div className="field ball-slider">
      <label htmlFor={id}>
        {label}
        {/* Not an <output>, because that one would be read aloud with every step of the hand. */}
        <span aria-hidden>{text}</span>
      </label>
      <input
        aria-valuetext={text}
        id={id}
        max={max}
        min={0}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        step={step}
        type="range"
        value={value}
      />
    </div>
  );
}

interface WindowChooserProps {
  readonly window: number | null;
  readonly onChoose: (window: number | null) => void;
}

/** The same choice as pointing at a window, one after the other. */
export function WindowChooser({ window, onChoose }: WindowChooserProps) {
  const go = (way: number) => {
    onChoose(window === null ? 0 : (window + way + WINDOW_COUNT) % WINDOW_COUNT);
  };
  return (
    <div aria-label="Fenster wählen" className="ball-windows" role="group">
      <button
        aria-label="Voriges Fenster"
        className="icon-button"
        onClick={() => {
          go(-1);
        }}
        type="button"
      >
        <ChevronLeft aria-hidden size={18} />
      </button>
      <span aria-live="polite">
        {window === null ? `${formatNumber(WINDOW_COUNT)} Fenster` : describeWindow(window)}
      </span>
      <button
        aria-label="Nächstes Fenster"
        className="icon-button"
        onClick={() => {
          go(1);
        }}
        type="button"
      >
        <ChevronRight aria-hidden size={18} />
      </button>
      {window !== null && (
        <button
          className="button"
          onClick={() => {
            onChoose(null);
          }}
          type="button"
        >
          Ganze Kugel
        </button>
      )}
    </div>
  );
}
