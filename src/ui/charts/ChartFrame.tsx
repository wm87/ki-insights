import type { ReactNode } from "react";
import { MARGIN, type Scale } from "./scales";

export interface AxisTick {
  readonly value: number;
  readonly label: string;
}

interface ChartFrameProps {
  readonly width: number;
  readonly height: number;
  /** Room for the labels on the left. */
  readonly left: number;
  readonly x: Scale;
  readonly y: Scale;
  readonly xTicks: readonly number[];
  readonly yTicks: readonly AxisTick[];
  readonly children: ReactNode;
}

/** Quiet lines and labels behind the data. */
export function ChartFrame({
  width,
  height,
  left,
  x,
  y,
  xTicks,
  yTicks,
  children,
}: ChartFrameProps) {
  const bottom = height - MARGIN.bottom;
  return (
    <>
      {yTicks.map(({ value, label }) => (
        <g className="chart-tick" key={label}>
          <line x1={left} x2={width - MARGIN.right} y1={y(value)} y2={y(value)} />
          <text dy="0.32em" textAnchor="end" x={left - 10} y={y(value)}>
            {label}
          </text>
        </g>
      ))}
      {xTicks.map((year) => (
        <text className="chart-year" key={year} textAnchor="middle" x={x(year)} y={bottom + 20}>
          {year}
        </text>
      ))}
      {children}
    </>
  );
}
