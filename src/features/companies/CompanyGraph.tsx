import { COMPANIES, type CompanyLink } from "../../domain/companies";
import type { CompanyId } from "../../domain/companyIds";
import { useElementWidth } from "../../ui/charts/useElementWidth";

type Places = Record<CompanyId, readonly [x: number, y: number]>;

interface Layout {
  readonly width: number;
  readonly height: number;
  readonly box: number;
  readonly places: Places;
}

const BOX_HEIGHT = 46;

/** Investors and suppliers above, the makers of the well-known assistants below. */
const WIDE: Layout = {
  width: 720,
  height: 278,
  box: 142,
  places: {
    microsoft: [92, 26],
    nvidia: [270, 26],
    amazon: [448, 26],
    google: [626, 26],
    openai: [181, 150],
    mistral: [340, 150],
    anthropic: [537, 150],
    meta: [92, 250],
    deepseek: [350, 250],
    xai: [626, 250],
  },
};
/** Three columns, so that the names stay readable on phones. Google supplies from below. */
const NARROW: Layout = {
  width: 340,
  height: 362,
  box: 104,
  places: {
    microsoft: [54, 26],
    nvidia: [170, 26],
    amazon: [286, 26],
    openai: [54, 132],
    mistral: [170, 132],
    anthropic: [286, 132],
    google: [286, 238],
    meta: [54, 238],
    deepseek: [170, 238],
    xai: [170, 336],
  },
};
const NARROW_WIDTH = 560;

function createPath(
  [fromX, fromY]: readonly [number, number],
  [toX, toY]: readonly [number, number],
) {
  const direction = toY > fromY ? 1 : -1;
  const start = fromY + (direction * BOX_HEIGHT) / 2;
  const end = toY - (direction * BOX_HEIGHT) / 2;
  const middle = (start + end) / 2;
  return `M${fromX},${start}C${fromX},${middle} ${toX},${middle} ${toX},${end}`;
}

interface CompanyGraphProps {
  readonly links: readonly CompanyLink[];
  readonly selected: CompanyId | null;
  readonly onSelect: (id: CompanyId | null) => void;
}

/** Who holds shares in whom and who supplies whom. Lights run in the direction of the flow. */
export function CompanyGraph({ selected, onSelect, links }: CompanyGraphProps) {
  const [ref, available] = useElementWidth<HTMLDivElement>(720);
  const { width, height, box, places } = available < NARROW_WIDTH ? NARROW : WIDE;
  return (
    <div ref={ref}>
      <svg
        aria-label="Schaubild der Verflechtungen. Dieselben Angaben stehen in der Liste darunter."
        className="company-graph"
        role="img"
        viewBox={`0 0 ${width} ${height}`}
      >
        {links.map(({ from, to, kind }) => {
          const path = createPath(places[from], places[to]);
          const isFaded = selected !== null && selected !== from && selected !== to;
          return (
            <g
              className="company-link"
              data-faded={isFaded ? "" : undefined}
              data-kind={kind}
              key={`${from}-${to}`}
            >
              <path className="company-road" d={path} />
              <path className="company-flow" d={path} />
            </g>
          );
        })}
        {COMPANIES.map(({ id, name, product }) => {
          const [x, y] = places[id];
          return (
            <g
              className="company-node"
              data-company={id}
              data-selected={selected === id ? "" : undefined}
              key={id}
              onClick={() => {
                onSelect(selected === id ? null : id);
              }}
              transform={`translate(${x - box / 2} ${y - BOX_HEIGHT / 2})`}
            >
              <rect height={BOX_HEIGHT} rx="5" width={box} />
              <text className="company-name" textAnchor="middle" x={box / 2} y="20">
                {id === "xai" ? "SpaceX" : name}
              </text>
              <text className="company-product" textAnchor="middle" x={box / 2} y="36">
                {product.split(",")[0]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
