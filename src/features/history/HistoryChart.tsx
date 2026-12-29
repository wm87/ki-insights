import { useState, type PointerEvent } from "react";
import { EPOCHS } from "../../domain/epochs";
import { AXIS_LANDMARKS } from "../../domain/landmarks";
import { FIRST_RECORD, getRecordAt, LATEST_RECORD, RECORDS } from "../../domain/records";
import { decadesToMetres } from "../../domain/scale";
import { formatDistance, formatLargeNumber } from "../../lib/format";
import { ChartFrame } from "../../ui/charts/ChartFrame";
import { createScale, getYearTicks, MARGIN } from "../../ui/charts/scales";
import { useElementWidth } from "../../ui/charts/useElementWidth";
import { PointerTooltip } from "../../ui/PointerTooltip";

const HEIGHT = 360;
const LEFT = 104;
const START = 1950;
const END = 2027;
const Y_TICKS = AXIS_LANDMARKS.map(({ label, decades }) => ({ label, value: decades }));

interface HistoryChartProps {
  readonly year: number;
}

/** The record over the epochs, on a logarithmic scale. */
export function HistoryChart({ year }: HistoryChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>(720);
  const [pointed, setPointed] = useState<number | null>(null);
  const right = width - MARGIN.right;
  const bottom = HEIGHT - MARGIN.bottom;
  const x = createScale([START, END], [LEFT, right]);
  const y = createScale([0, 23.5], [bottom, MARGIN.top]);

  const steps = RECORDS.map((record, index) => {
    const next = RECORDS[index + 1]?.year ?? END;
    return `${x(record.year).toFixed(1)},${y(record.decades).toFixed(1)}H${x(next).toFixed(1)}`;
  });
  const line = `M${steps.join("L")}`;
  const chosenX = x(year + 0.5);
  const isNearEnd = chosenX > (LEFT + right) / 2;
  const record = pointed === null ? null : getRecordAt(pointed);

  const showYear = (event: PointerEvent<SVGSVGElement>) => {
    const inside = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const at = START + ((inside - LEFT) / (right - LEFT)) * (END - START);
    setPointed(at >= FIRST_RECORD.year && at <= END ? at : null);
  };

  return (
    <div className="tooltip-anchor" ref={ref}>
      <svg
        aria-label={`Verlauf des höchsten Rechenaufwands von 1957 bis heute über fünf Epochen, markiert ist ${year}. Die Rekorde stehen in der Tabelle darunter.`}
        className="chart"
        height={HEIGHT}
        onPointerLeave={() => {
          setPointed(null);
        }}
        onPointerMove={showYear}
        role="img"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        width={width}
      >
        {EPOCHS.map(({ id, from, to }, index) => (
          <rect
            className="epoch-band"
            data-even={index % 2 === 0 ? "" : undefined}
            height={bottom - MARGIN.top}
            key={id}
            width={x(to) - x(from)}
            x={x(from)}
            y={MARGIN.top}
          />
        ))}
        <ChartFrame
          height={HEIGHT}
          left={LEFT}
          width={width}
          x={x}
          xTicks={getYearTicks(START, END, width < 560 ? 5 : 9)}
          y={y}
          yTicks={Y_TICKS}
        >
          {EPOCHS.map(({ id, from, to }, index) => (
            <text
              className="epoch-number"
              key={id}
              textAnchor="middle"
              x={x((from + to) / 2)}
              y={MARGIN.top + 16}
            >
              {index + 1}
            </text>
          ))}
          <path className="record-area" d={`${line}V${bottom}H${x(FIRST_RECORD.year)}Z`} />
          <path className="record-line" d={line} />
          <line className="chosen-year" x1={chosenX} x2={chosenX} y1={MARGIN.top} y2={bottom} />
          <circle className="chosen-dot" cx={chosenX} cy={bottom} r="5" />
          <text
            className="chosen-label"
            textAnchor={isNearEnd ? "end" : "start"}
            x={chosenX + (isNearEnd ? -9 : 9)}
            y={MARGIN.top + 40}
          >
            {year}
          </text>
          {pointed !== null && record && (
            <g className="chart-pointer">
              <line x1={x(pointed)} x2={x(pointed)} y1={MARGIN.top} y2={bottom} />
              <circle cx={x(pointed)} cy={y(record.decades)} r="5" />
            </g>
          )}
        </ChartFrame>
      </svg>
      {pointed !== null && record && (
        <PointerTooltip
          detail={`${record.model.name}: ${formatLargeNumber(record.model.compute ?? 0)} Schritte, ${formatDistance(decadesToMetres(record.decades))}`}
          position={{
            x: x(pointed),
            y: y(record.decades),
            isNearEnd: x(pointed) > width / 2,
          }}
          title={`Rekord ${Math.floor(Math.min(pointed, LATEST_RECORD.year))}`}
        />
      )}
    </div>
  );
}
