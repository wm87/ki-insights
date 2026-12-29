export interface StoryStop {
  readonly year: number;
  readonly travel: number;
  readonly hold: number;
}

export interface StoryFrame {
  readonly year: number;
  /** Index of the chapter reached last. */
  readonly stop: number;
  /** Powers of ten between one millimetre and the edge of the circle. */
  readonly decades: number;
  /** From 0 to 1 while the lights gather to a face. */
  readonly gathering: number;
}

export interface StoryTimeline {
  readonly duration: number;
  /** Length of the way in powers of ten, including the last chapter. */
  readonly length: number;
  readonly getFrame: (seconds: number) => StoryFrame;
  readonly getPosition: (frame: StoryFrame) => number;
  readonly getSecondsAtPosition: (position: number) => number;
  readonly getSecondsAtStop: (stop: number) => number;
}

/** The last chapter covers no distance. This gives it room on the time control. */
export const LAST_LEG = 2;
/** Between two chapters, zoom and calendar share the time. Neither of them rushes. */
const ZOOM_SHARE = 0.65;
const SEARCH_STEPS = 40;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const easeInOut = (progress: number) => (1 - Math.cos(Math.PI * progress)) / 2;

/** Finds where a rising function reaches a value. */
function search(target: number, low: number, high: number, measure: (at: number) => number) {
  let [from, to] = [low, high];
  for (let step = 0; step < SEARCH_STEPS; step += 1) {
    const middle = (from + to) / 2;
    if (measure(middle) < target) from = middle;
    else to = middle;
  }
  return to;
}

/** Turns chapters into a film. `getPath` leads the camera: the distance reached in a year. */
export function createStoryTimeline(
  stops: readonly [StoryStop, ...(readonly StoryStop[])],
  getPath: (year: number) => number,
): StoryTimeline {
  let clock = 0;
  const legs = stops.map((stop, index) => {
    const arrival = index === 0 ? 0 : clock + stop.travel;
    clock = arrival + stop.hold;
    return { ...stop, arrival, departure: clock, decades: getPath(stop.year) };
  });
  const [first] = stops;
  const last = legs.length - 1;
  const duration = clock;
  const length = (legs[last]?.decades ?? 0) + LAST_LEG;

  const getFrame = (seconds: number): StoryFrame => {
    const time = clamp(seconds, 0, duration);
    const index = legs.findLastIndex(({ arrival }) => arrival <= time);
    const current = legs[index];
    const next = legs[index + 1];
    if (!current) return { year: first.year, stop: 0, decades: getPath(first.year), gathering: 0 };
    if (!next || time <= current.departure) {
      const gathering = index === last ? 1 : 0;
      return { year: current.year, stop: index, decades: current.decades, gathering };
    }
    const progress = easeInOut((time - current.departure) / (next.arrival - current.departure));
    const distance = next.decades - current.decades;
    const zoomShare = distance > 0 ? ZOOM_SHARE : 0;
    const year = search(progress, current.year, next.year, (at) => {
      const calendar = (at - current.year) / (next.year - current.year);
      const zoom = distance > 0 ? (getPath(at) - current.decades) / distance : 0;
      return zoomShare * zoom + (1 - zoomShare) * calendar;
    });
    return {
      year,
      stop: index,
      decades: getPath(year),
      gathering: index + 1 === last ? progress : 0,
    };
  };

  const getPosition = ({ decades, gathering }: StoryFrame) => decades + gathering * LAST_LEG;

  return {
    duration,
    length,
    getFrame,
    getPosition,
    getSecondsAtPosition(position) {
      const stop = legs.findIndex(
        (leg, index) => Math.abs(leg.decades + (index === last ? LAST_LEG : 0) - position) < 1e-6,
      );
      const leg = legs[stop];
      if (leg) return leg.arrival;
      return search(position, 0, duration, (at) => getPosition(getFrame(at)));
    },
    getSecondsAtStop: (stop) => legs[clamp(stop, 0, last)]?.arrival ?? 0,
  };
}
