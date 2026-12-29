import { useId, type ReactNode } from "react";
import { CLAIMS } from "../../domain/language/claims";
import { describeShare, NOTE_TEXTS } from "./pastTexts";

const THINGS = [1, 2, 3, 4, 5] as const;
const LINES = [
  { id: "transformer", year: "2017", shares: CLAIMS.load.transformer },
  { id: "memory", year: "2014", shares: CLAIMS.load.memory },
] as const;

const WIDTH = 400;
const HEIGHT = 168;
const PLOT = { left: 44, right: 344, top: 18, bottom: 132 } as const;

const getX = (things: number) =>
  PLOT.left + ((things - 1) / (THINGS.length - 1)) * (PLOT.right - PLOT.left);
const getY = (share: number) => PLOT.bottom - share * (PLOT.bottom - PLOT.top);

interface MemoryDiagramProps {
  /** So many things lie in the text at the moment. */
  readonly things: number;
}

/**
 * How often two machines find the right place, by the number of things that were put away. The
 * picture is for the eye, the table below it says the same to screen readers.
 */
export function MemoryDiagram({ things }: MemoryDiagramProps): ReactNode {
  const titleId = useId();
  return (
    <figure aria-labelledby={titleId} className="language-diagram">
      <figcaption id={titleId}>
        <strong>{NOTE_TEXTS.diagramTitle}</strong>
        <span>{NOTE_TEXTS.diagramNote}</span>
      </figcaption>
      <svg aria-hidden viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
        {[0, 0.5, 1].map((share) => (
          <g key={share}>
            <line
              className="language-diagram-grid"
              x1={PLOT.left}
              x2={PLOT.right}
              y1={getY(share)}
              y2={getY(share)}
            />
            <text textAnchor="end" x={PLOT.left - 12} y={getY(share) + 4}>
              {Math.round(share * 100)}
              {share === 1 ? "\u00A0%" : ""}
            </text>
          </g>
        ))}
        <line
          className="language-diagram-now"
          x1={getX(things)}
          x2={getX(things)}
          y1={PLOT.top - 8}
          y2={PLOT.bottom + 8}
        />
        {THINGS.map((count) => (
          <text
            data-now={count === things}
            key={count}
            textAnchor="middle"
            x={getX(count)}
            y={PLOT.bottom + 24}
          >
            {count}
          </text>
        ))}
        {LINES.map(({ id, year, shares }) => (
          <g data-line={id} key={id}>
            <polyline
              points={THINGS.map((count) => `${getX(count)},${getY(shares[count])}`).join(" ")}
            />
            {THINGS.map((count) => (
              <circle
                cx={getX(count)}
                cy={getY(shares[count])}
                data-now={count === things}
                key={count}
                r={count === things ? 6 : 4}
              >
                <title>{`${year}, ${NOTE_TEXTS.things(count)}: ${describeShare(shares[count])}`}</title>
              </circle>
            ))}
            <text className="language-diagram-name" x={PLOT.right + 14} y={getY(shares[5]) + 5}>
              {year}
            </text>
          </g>
        ))}
      </svg>
      <table className="visually-hidden">
        <thead>
          <tr>
            <th scope="col">Sachen</th>
            {LINES.map(({ id, year }) => (
              <th key={id} scope="col">
                Maschine von {year}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {THINGS.map((count) => (
            <tr key={count}>
              <th scope="row">{count}</th>
              {LINES.map(({ id, shares }) => (
                <td key={id}>{describeShare(shares[count])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
