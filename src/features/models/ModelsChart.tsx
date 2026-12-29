import { useMemo, useState, type PointerEvent } from "react";
import type { Period } from "../../app/appState";
import { AXIS_LANDMARKS } from "../../domain/landmarks";
import { MODELS, type Model } from "../../domain/models";
import { RECORDS } from "../../domain/records";
import { decadesToMetres } from "../../domain/scale";
import { formatDistance, formatMonth } from "../../lib/format";
import { ChartFrame } from "../../ui/charts/ChartFrame";
import { createScale, getYearTicks, MARGIN } from "../../ui/charts/scales";
import { useElementWidth } from "../../ui/charts/useElementWidth";
import { PointerTooltip } from "../../ui/PointerTooltip";

const HEIGHT = 440;
const LEFT = 104;
const END = 2027.3;
const RANGES: Record<Period, { readonly start: number; readonly lowest: number }> = {
  all: { start: 1949, lowest: -5 },
  recent: { start: 2010, lowest: 4.5 },
};
const HIGHEST = 22.2;
const POINTER_REACH = 24;
const Y_TICKS = AXIS_LANDMARKS.map(({ label, decades }) => ({ label, value: decades }));

type PlacedModel = Model & { readonly decades: number };
const PLACED = MODELS.filter((model): model is PlacedModel => model.decades !== null);
const RECORD_IDS = new Set(RECORDS.map(({ model }) => model.id));

interface ModelsChartProps {
  readonly period: Period;
  /** The models that pass the filter. All others stay visible in grey. */
  readonly matches: readonly Model[];
  readonly selected: Model | null;
  readonly onSelect: (model: Model | null) => void;
}

export function ModelsChart({ period, matches, selected, onSelect }: ModelsChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(720);
  const [hovered, setHovered] = useState<PlacedModel | null>(null);
  const { start, lowest } = RANGES[period];
  const right = width - MARGIN.right;
  const bottom = HEIGHT - MARGIN.bottom;
  const x = useMemo(() => createScale([start, END], [LEFT, right]), [start, right]);
  const y = useMemo(() => createScale([lowest, HIGHEST], [bottom, MARGIN.top]), [lowest, bottom]);

  const visible = useMemo(
    () => PLACED.filter(({ year, decades }) => year >= start && decades >= lowest),
    [start, lowest],
  );
  const matching = useMemo(() => new Set(matches.map(({ id }) => id)), [matches]);
  const dots = useMemo(
    () =>
      // Matches are drawn last, so that grey dots never cover them.
      [...visible]
        .sort((a, b) => Number(matching.has(a.id)) - Number(matching.has(b.id)))
        .map(({ id, year, decades }) => (
          <circle
            className="model-dot"
            cx={x(year).toFixed(1)}
            cy={y(decades).toFixed(1)}
            data-muted={matching.has(id) ? undefined : ""}
            data-record={RECORD_IDS.has(id) ? "" : undefined}
            key={id}
            r={RECORD_IDS.has(id) ? 5 : 4}
          />
        )),
    [visible, matching, x, y],
  );

  const findNearest = (event: PointerEvent<SVGSVGElement>): PlacedModel | null => {
    const box = event.currentTarget.getBoundingClientRect();
    const [px, py] = [event.clientX - box.left, event.clientY - box.top];
    let nearest: PlacedModel | null = null;
    let shortest = POINTER_REACH;
    for (const model of visible) {
      if (!matching.has(model.id)) continue;
      const distance = Math.hypot(x(model.year) - px, y(model.decades) - py);
      if (distance < shortest) {
        shortest = distance;
        nearest = model;
      }
    }
    return nearest;
  };
  const marked = [...new Set([selected, hovered])].filter(
    (model): model is PlacedModel =>
      model !== null && model.decades !== null && model.year >= start,
  );

  return (
    <div className="tooltip-anchor" ref={ref}>
      <svg
        aria-label={`Diagramm: ${visible.length} Modelle nach Erscheinungsjahr und Rechenaufwand. Die Werte stehen in der Liste darunter.`}
        className="chart models-chart"
        height={HEIGHT}
        onPointerDown={(event) => {
          onSelect(findNearest(event));
        }}
        onPointerLeave={() => {
          setHovered(null);
        }}
        onPointerMove={(event) => {
          setHovered(findNearest(event));
        }}
        role="img"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        width={width}
      >
        <ChartFrame
          height={HEIGHT}
          left={LEFT}
          width={width}
          x={x}
          xTicks={getYearTicks(start, END, width < 560 ? 5 : 9)}
          y={y}
          yTicks={Y_TICKS.filter(({ value }) => value >= lowest)}
        >
          {dots}
          {marked.map((model) => (
            <circle
              className="model-marked"
              cx={x(model.year)}
              cy={y(model.decades)}
              key={`${model.id}-${model === selected ? "selected" : "hovered"}`}
              r="8"
            />
          ))}
        </ChartFrame>
      </svg>
      {hovered && (
        <PointerTooltip
          detail={`${formatMonth(hovered.date)}, ${formatDistance(decadesToMetres(hovered.decades))}`}
          position={{
            x: x(hovered.year),
            y: y(hovered.decades),
            isNearEnd: x(hovered.year) > width / 2,
          }}
          title={hovered.name}
        />
      )}
    </div>
  );
}
