import type { RefObject } from "react";
import { AXIS_LANDMARKS } from "../../domain/landmarks";
import { MODELS } from "../../domain/models";

interface StoryScrubberProps {
  readonly sliderRef: RefObject<HTMLInputElement | null>;
  /** Length of the way in powers of ten. */
  readonly length: number;
  readonly chapterPositions: readonly number[];
  readonly onSeek: (position: number) => void;
}

const WIDTH = 1000;
const HEIGHT = 100;
/** Bins per power of ten, smoothed over their neighbours. */
const RESOLUTION = 4;
const SMOOTHING = [1, 2, 3, 2, 1] as const;
/** Steps of the slider per power of ten. */
export const STEPS_PER_DECADE = 20;

/** How many models lie at each distance, as a hilly skyline. */
function createSkyline(length: number): string {
  const bins = new Float64Array(Math.ceil(length * RESOLUTION) + 1);
  for (const { decades } of MODELS) {
    if (decades === null || decades < 0) continue;
    SMOOTHING.forEach((weight, offset) => {
      const bin = Math.round(decades * RESOLUTION) + offset - 2;
      if (bin >= 0 && bin < bins.length) bins[bin] = (bins[bin] ?? 0) + weight;
    });
  }
  const highest = Math.max(...bins);
  const points = Array.from(bins, (value, bin) => {
    const x = (bin / RESOLUTION / length) * WIDTH;
    return `${x.toFixed(1)},${(HEIGHT - (value / highest) * HEIGHT * 0.94 - 3).toFixed(1)}`;
  });
  return `M0,${HEIGHT}L${points.join("L")}L${WIDTH},${HEIGHT}Z`;
}

/** The time control is a map of the way: it shows where most models are and what lies beside. */
export function StoryScrubber({ sliderRef, length, chapterPositions, onSeek }: StoryScrubberProps) {
  const toPosition = (decades: number) => `${(decades / length) * 100}%`;
  const skyline = createSkyline(length);

  return (
    <div className="story-scrubber">
      <svg aria-hidden preserveAspectRatio="none" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        <path className="story-wave" d={skyline} />
        <path className="story-wave story-wave-played" d={skyline} />
      </svg>
      {chapterPositions.map((position) => (
        <span
          aria-hidden
          className="story-mark"
          key={position}
          style={{ insetInlineStart: toPosition(position) }}
        />
      ))}
      <input
        aria-label="Ort auf der Reise"
        defaultValue={0}
        max={Math.round(length * STEPS_PER_DECADE)}
        min={0}
        onChange={({ target }) => {
          // The last step may lie a hair before the end because of rounding.
          onSeek(Math.min(length, target.valueAsNumber / STEPS_PER_DECADE));
        }}
        ref={sliderRef}
        type="range"
      />
      {AXIS_LANDMARKS.map(({ label, decades }) => (
        <span
          aria-hidden
          className="story-tick"
          /* The size of screen that has no room for this label. */
          data-room={
            label === "Nächster Stern" ? "phone" : label === "Sonne" ? "small-phone" : undefined
          }
          key={label}
          style={{ insetInlineStart: toPosition(decades) }}
        >
          {label}
        </span>
      ))}
      <span aria-hidden className="story-tick story-tick-end">
        Mensch
      </span>
    </div>
  );
}
