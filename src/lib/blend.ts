import { flushSync } from "react-dom";

/** Milliseconds. Whoever clicks waits so long for a finished picture, and no longer. */
const LONGEST_WAIT = 250;

const wait = (duration: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, duration);
  });

function start(change: () => void): void {
  const transition = document.startViewTransition(() => {
    flushSync(change);
  });
  // Somebody who switches quickly skips the blending. The page itself changes all the same.
  transition.ready.catch(() => undefined);
}

/**
 * Blends one picture into the next where the browser can do so and the user has nothing against it.
 * Title, stage and navigation have names in `layout.css`, so they move and fade on their own.
 *
 * `prepare` fetches what the next picture needs. Without it the first visit of a view would blend
 * into a note that it is loading. The old picture stays alive meanwhile.
 */
export function blend(change: () => void, prepare?: () => Promise<unknown>): void {
  const prefersStillness = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersStillness || !("startViewTransition" in document)) {
    change();
    return;
  }
  if (!prepare) {
    start(change);
    return;
  }
  // What cannot be fetched is the business of the view, which asks again and explains the failure.
  const prepared = prepare().catch(() => undefined);
  void Promise.race([prepared, wait(LONGEST_WAIT)]).then(() => {
    start(change);
  });
}
