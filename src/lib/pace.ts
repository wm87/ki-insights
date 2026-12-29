/** Seconds per picture that are too slow for a smooth motion. */
const SLOW_STEP = 0.028;
/** Even fewer than 16 pictures a second are no motion at all. */
const USELESS_COST = 0.06;
const SLOW_COST = 0.018;
const MEASURED_STEPS = 45;
/** On very slow devices so many pictures would take too long. */
const MEASURED_SECONDS = 1.2;
const PROBES = 3;

export type Pace = "smooth" | "slow" | "useless";

/**
 * Watches whether a device is quick enough. Rare pictures alone say little: the page may be hidden,
 * or the computer busy with something else. So when they get rare, `draw` has to show how long a
 * picture really takes, including the graphics card. Answers after every measurement, and with
 * `null` in between.
 */
export function createPaceMeter(draw: () => void): (seconds: number) => Pace | null {
  let count = 0;
  let sum = 0;
  return (seconds) => {
    count += 1;
    sum += seconds;
    if (count < MEASURED_STEPS && (sum < MEASURED_SECONDS || count < 4)) return null;
    const step = sum / count;
    count = 0;
    sum = 0;
    if (step <= SLOW_STEP || document.hidden) return "smooth";
    const costs = Array.from({ length: PROBES }, () => {
      const start = performance.now();
      draw();
      return (performance.now() - start) / 1000;
    });
    // The quickest one, because the others may have waited for something else.
    const cost = Math.min(...costs);
    if (cost > USELESS_COST) return "useless";
    return cost > SLOW_COST ? "slow" : "smooth";
  };
}
