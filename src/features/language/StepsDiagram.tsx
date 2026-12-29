import { CLAIMS } from "../../domain/language/claims";
import { formatNumber } from "../../lib/format";
import { describeShare } from "./pastTexts";

const WIDTH = 336;
const HEIGHT = 128;
/** Room for the numbers on the left and for the names of the lines on the right. */
const LEFT = 40;
const RIGHT = 92;
const TOP = 12;
const BOTTOM = 26;
const STEPS = [1, 2, 3, 4, 5, 6] as const;

const getX = (share: number) => LEFT + share * (WIDTH - LEFT - RIGHT);
const getY = (share: number) => TOP + (1 - share) * (HEIGHT - TOP - BOTTOM);
const getStepX = (step: number) => getX((step - 1) / (STEPS.length - 1));

const round = (value: number) => value.toFixed(1);
const drawLine = (points: readonly (readonly [x: number, y: number])[]) =>
  `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}`;

/** The two lines at 0 and 100 percent, with their numbers. */
function Frame() {
  return [0, 1].map((share) => (
    <g key={share}>
      <line className="steps-grid" x1={LEFT} x2={getX(1)} y1={getY(share)} y2={getY(share)} />
      <text className="steps-number" x={LEFT - 8} y={getY(share)}>
        {`${formatNumber(share * 100)}\u00A0%`}
      </text>
    </g>
  ));
}

interface StepsDiagramProps {
  /** The length that is chosen at the moment, 1 to 6. */
  readonly steps: number;
}

/**
 * How often the riddle machine names the right place, by the length of the chain: at once, and with
 * the way written down first. The chosen length says both numbers.
 */
export function StepsDiagram({ steps }: StepsDiagramProps) {
  const lines = [
    { id: "thought", name: "erst gedacht", shares: CLAIMS.thought },
    { id: "direct", name: "sofort", shares: CLAIMS.direct },
  ] as const;
  const chosen = STEPS.find((step) => step === steps) ?? 1;
  return (
    <figure className="steps-diagram">
      <figcaption>Richtige Antworten nach Zahl der Schritte</figcaption>
      <svg aria-hidden="true" viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
        <Frame />
        <line
          className="steps-now"
          x1={getStepX(chosen)}
          x2={getStepX(chosen)}
          y1={getY(1)}
          y2={getY(0)}
        />
        {lines.map(({ id, name, shares }) => (
          <g className={`steps-line steps-${id}`} key={id}>
            <path d={drawLine(STEPS.map((step) => [getStepX(step), getY(shares[step])]))} />
            {STEPS.map((step) => (
              <circle
                cx={getStepX(step)}
                cy={getY(shares[step])}
                key={step}
                r={step === chosen ? 5 : 3}
              />
            ))}
            <text className="steps-name" x={getX(1) + 12} y={getY(shares[6])}>
              {name}
            </text>
          </g>
        ))}
        {STEPS.map((step) => (
          <text
            className={step === chosen ? "steps-step is-chosen" : "steps-step"}
            key={step}
            x={getStepX(step)}
            y={HEIGHT - 8}
          >
            {step}
          </text>
        ))}
      </svg>
      <p>
        {`${chosen === 1 ? "Ein Schritt" : `${formatNumber(chosen)} Schritte`}: sofort ${describeShare(CLAIMS.direct[chosen])}, erst gedacht ${describeShare(CLAIMS.thought[chosen])}.`}
      </p>
      <table className="visually-hidden">
        <caption>Richtige Antworten nach Zahl der Schritte</caption>
        <thead>
          <tr>
            <th scope="col">Schritte</th>
            <th scope="col">sofort</th>
            <th scope="col">erst gedacht</th>
          </tr>
        </thead>
        <tbody>
          {STEPS.map((step) => (
            <tr key={step}>
              <th scope="row">{step}</th>
              <td>{describeShare(CLAIMS.direct[step])}</td>
              <td>{describeShare(CLAIMS.thought[step])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** How the habit of writing down the way first grew while only right answers were rewarded. */
export function RewardDiagram() {
  const shares = [CLAIMS.thinksBefore, ...CLAIMS.rounds.map(({ thinks }) => thinks)];
  const last = shares.length - 1;
  const getRoundX = (index: number) => getX(index / last);
  const summary = `Erst den Weg aufgeschrieben: vorher ${describeShare(CLAIMS.thinksBefore)}, nach ${formatNumber(CLAIMS.tries)}\u00A0Versuchen ${describeShare(CLAIMS.thinksAfter)}.`;
  return (
    <figure className="steps-diagram">
      <figcaption>So oft schrieb sie erst den Weg auf</figcaption>
      <svg aria-hidden="true" viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}>
        <Frame />
        <g className="steps-line steps-thought">
          <path d={drawLine(shares.map((share, index) => [getRoundX(index), getY(share)]))} />
          <circle cx={getRoundX(0)} cy={getY(CLAIMS.thinksBefore)} r={3} />
          <circle cx={getRoundX(last)} cy={getY(shares[last] ?? 1)} r={3} />
        </g>
        <text className="steps-step is-first" x={getRoundX(0)} y={HEIGHT - 8}>
          vorher
        </text>
        <text className="steps-step" x={getRoundX(last)} y={HEIGHT - 8}>
          {`nach ${formatNumber(CLAIMS.tries)}\u00A0Versuchen`}
        </text>
      </svg>
      <p>{summary}</p>
    </figure>
  );
}
