import { toGradient, type ColorStops } from "../lib/color";

interface ScaleLegendProps {
  readonly stops: ColorStops;
  readonly from: string;
  readonly to: string;
  readonly missing: string;
}

export function ScaleLegend({ stops, from, to, missing }: ScaleLegendProps) {
  return (
    <div className="scale-legend">
      <span>
        {from}
        <span className="scale-gradient" style={{ backgroundImage: toGradient(stops) }} />
        {to}
      </span>
      <span>
        <span className="missing-swatch" />
        {missing}
      </span>
    </div>
  );
}
