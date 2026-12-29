import { useState, type PointerEvent } from "react";
import { HORIZONS, RELIABLE_MINUTES, type Horizon, type Reliability } from "../../domain/horizons";
import { formatDuration } from "../../lib/format";
import { ChartFrame } from "../../ui/charts/ChartFrame";
import { createScale, getYearTicks, MARGIN } from "../../ui/charts/scales";
import { useElementWidth } from "../../ui/charts/useElementWidth";
import { PointerTooltip } from "../../ui/PointerTooltip";

const HEIGHT = 380;
const LEFT = 92;
const START = 2018.7;
const END = 2026.9;
const HOUR = 60;
const LOWEST = 0.5 / 60;
const HIGHEST = 100 * HOUR;

const Y_TICKS = [
  { label: "1 Sekunde", value: 1 / 60 },
  { label: "10 Sekunden", value: 10 / 60 },
  { label: "1 Minute", value: 1 },
  { label: "10 Minuten", value: 10 },
  { label: "1 Stunde", value: HOUR },
  { label: "Arbeitstag", value: 8 * HOUR },
  { label: "Arbeitswoche", value: 40 * HOUR },
].map(({ label, value }) => ({ label, value: Math.log10(value) }));

/** Enough names to find one's way. All others appear on pointing and in the table. */
const LABELLED = new Set(["GPT-2", "GPT-3", "GPT-4", "o1", "GPT-5"]);

interface HorizonChartProps {
  readonly reliability: Reliability;
}

export function HorizonChart({ reliability }: HorizonChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(720);
  const [active, setActive] = useState<Horizon | null>(null);
  const right = width - MARGIN.right;
  const bottom = HEIGHT - MARGIN.bottom;
  const x = createScale([START, END], [LEFT, right]);
  const toY = createScale([Math.log10(LOWEST), Math.log10(HIGHEST)], [bottom, MARGIN.top]);
  const y = (minutes: number) => toY(Math.log10(Math.min(HIGHEST, Math.max(LOWEST, minutes))));
  const isNarrow = width < 480;
  const latest = HORIZONS.at(-1);
  const isPointed = (horizon: Horizon) => horizon === active;

  const findNearest = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const pointer = [event.clientX - box.left, event.clientY - box.top] as const;
    const distance = (horizon: Horizon) =>
      Math.hypot(x(horizon.year) - pointer[0], (y(horizon[reliability].minutes) - pointer[1]) / 3);
    const nearest = HORIZONS.reduce((best, horizon) =>
      distance(horizon) < distance(best) ? horizon : best,
    );
    setActive(distance(nearest) < 48 ? nearest : null);
  };

  return (
    <div className="tooltip-anchor" ref={ref}>
      <svg
        aria-label="Diagramm: Länge der Aufgaben, die das jeweils beste KI-Modell schafft, von wenigen Sekunden 2019 bis zu vielen Stunden 2026. Die Werte stehen in der Tabelle darunter."
        className="chart"
        height={HEIGHT}
        onPointerLeave={() => {
          setActive(null);
        }}
        onPointerMove={findNearest}
        role="img"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        width={width}
      >
        <rect
          className="horizon-unsure"
          height={y(RELIABLE_MINUTES) - MARGIN.top}
          width={right - LEFT}
          x={LEFT}
          y={MARGIN.top}
        />
        <ChartFrame
          height={HEIGHT}
          left={LEFT}
          width={width}
          x={x}
          xTicks={getYearTicks(START, END, isNarrow ? 5 : 9)}
          y={toY}
          yTicks={Y_TICKS}
        >
          <text className="horizon-note" x={LEFT + 10} y={MARGIN.top + 18}>
            {isNarrow ? "ab 16 Stunden unsicher" : "Ab 16 Stunden ist die Messung unsicher"}
          </text>
          {HORIZONS.map((horizon) => {
            const { minutes, low, high } = horizon[reliability];
            const isLast = horizon === latest;
            const isLabelled = isLast || LABELLED.has(horizon.name);
            const at = x(horizon.year);
            // Next to the axis, a label on the left would cover the numbers there.
            const isEarly = at < LEFT + 90;
            return (
              <g
                className="horizon"
                data-active={isPointed(horizon) ? "" : undefined}
                key={horizon.name}
              >
                <line x1={at} x2={at} y1={y(low)} y2={y(high)} />
                <circle cx={at} cy={y(minutes)} r={isLast || isPointed(horizon) ? 7 : 5} />
                {isLabelled && (
                  <text
                    textAnchor={isEarly ? "start" : "end"}
                    x={at + (isEarly ? 12 : -12)}
                    y={y(minutes) + (isEarly ? 4 : isLast ? 14 : -6)}
                  >
                    {isLast ? "Claude Mythos Preview" : horizon.name}
                  </text>
                )}
              </g>
            );
          })}
        </ChartFrame>
      </svg>
      {active && (
        <PointerTooltip
          detail={`${formatDuration(active[reliability].minutes)}, möglich sind ${formatDuration(active[reliability].low)} bis ${formatDuration(active[reliability].high)}`}
          position={{
            x: x(active.year),
            y: y(active[reliability].minutes),
            isNearEnd: x(active.year) > width / 2,
          }}
          title={active.name}
        />
      )}
    </div>
  );
}
