import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { WordTree } from "../../domain/language/contract";
import { joinWords } from "../../domain/language/world";
import { createRandom } from "../../lib/random";
import { describeInfluence, describeShare } from "./pastTexts";
import { isMark } from "./ringLayout";
import { getWay } from "./treeLayout";
import { countBack, readWay } from "./treeWords";

interface Props {
  tree: WordTree;
  influence: ArrayLike<number> | null;
  picked: number;
  onPick: (index: number) => void;
  editable?: readonly number[];
  onEdit?: (index: number, x: number, y: number) => void;
  paused: boolean;
  popup?: ReactNode;
  onDismiss?: () => void;
}
interface Twig {
  index: number;
  x: number;
  y: number;
  angle: number;
  path: string;
  width: number;
  leaf: boolean;
}

const axis = 310;
const ground = 466;
const stem = "M310 466 C272 410 345 365 310 300";
const point = (x: number, y: number) => x.toFixed(1) + " " + y.toFixed(1);

// Allocate each subtree a continuous arc. More leaves need more space, but even
// a rare continuation with just one ending must remain a reachable target.
function layout({ nodes }: WordTree) {
  const random = createRandom(3017);
  const children = nodes.map(() => [] as number[]);
  nodes.forEach(({ parent }, i) => children[parent]?.push(i));
  const weight: number[] = [];
  const height: number[] = [];
  for (let i = nodes.length - 1; i >= 0; i--) {
    const next = children[i] ?? [];
    weight[i] = Math.max(
      1,
      next.reduce((sum, id) => sum + (weight[id] ?? 1), 0),
    );
    height[i] = 1 + Math.max(0, ...next.map((id) => height[id] ?? 0));
  }
  let base = 0;
  const trunk: number[] = [];
  while (children[base]?.length === 1) {
    base = children[base]?.[0] ?? 0;
    if (!isMark(nodes[base]?.word ?? "")) trunk.push(base);
  }
  const twigs: Twig[] = [];
  function spread(
    parent: number,
    x: number,
    y: number,
    from: number,
    to: number,
    progress: number,
  ) {
    const next = children[parent] ?? [];
    // Keep the most likely continuation near the centre of the crown.
    const order = next
      .filter((_, i) => i % 2 === 1)
      .reverse()
      .concat(next.filter((_, i) => i % 2 === 0));
    const width = (id: number) => Math.pow(weight[id] ?? 1, 0.78);
    const sum = order.reduce((total, id) => total + width(id), 0);
    let edge = from;
    for (const index of order) {
      const span = ((to - from) * width(index)) / sum;
      const angle = edge + span * (0.42 + 0.16 * random());
      const leaf = height[index] === 1;
      const fraction = progress + (1 - progress) / (height[index] ?? 1);
      const length = fraction * (leaf ? 0.78 + random() * 0.22 : 0.92);
      const endX = axis + Math.sin(angle) * 276 * length;
      const endY =
        300 -
        (212 * Math.cos(angle) + 48) * length -
        36 * Math.sin(fraction * Math.PI) +
        Math.sin(angle * 12) * length * 17 +
        (random() - 0.5) * (leaf ? 36 : 14);
      const dx = endX - x,
        dy = endY - y;
      const bend = (random() - 0.5) * Math.min(26, Math.hypot(dx, dy) * 0.65);
      const start =
        parent === base
          ? point(axis + (random() - 0.5) * 50, 300 - Math.max(35, -dy * 0.72))
          : point(x + dx * 0.32 + bend, y + dy * 0.28);
      const end = point(endX - dx * 0.32, endY - dy * 0.26 + Math.min(25, Math.abs(dx) * 0.24));
      twigs.push({
        index,
        x: endX,
        y: endY,
        angle,
        path: "M" + point(x, y) + "C" + start + " " + end + " " + point(endX, endY),
        leaf,
        width: 0.95 + Math.sqrt(nodes[index]?.probability ?? 0) * 7,
      });
      spread(index, endX, endY, edge, edge + span, fraction);
      edge += span;
    }
  }
  spread(base, axis, 300, -1.72, 1.72, 0);
  return { twigs, trunk };
}

const stars = Array.from(
  { length: 220 },
  ((random) => () => {
    const angle = (random() - 0.5) * 3.65;
    const radius = Math.sqrt(random());
    return {
      x: axis + 290 * Math.sin(angle) * radius,
      y: 295 - (264 * Math.cos(angle) + 24) * radius,
      r: 0.4 + random() * 1.25,
      opacity: 0.1 + random() * 0.55,
    };
  })(createRandom(42)),
);

export function PredictionTree({
  tree,
  influence,
  picked,
  onPick,
  editable = [],
  onEdit,
  paused,
  popup,
  onDismiss,
}: Props) {
  const { twigs, trunk } = useMemo(() => layout(tree), [tree]);
  const [hover, setHover] = useState(-1);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    function choose(event: MouseEvent) {
      const target =
        event.target instanceof Element ? event.target.closest("[data-node],[data-root]") : null;
      const root = target?.getAttribute("data-root");
      if (root) {
        onEdit?.(Number(root), event.clientX, event.clientY);
        return;
      }
      const node = Number(target?.getAttribute("data-node"));
      onPick(node > 0 && node !== picked ? node : -1);
      setHover(-1);
    }
    element.addEventListener("click", choose);
    return () => {
      element.removeEventListener("click", choose);
    };
  }, [onEdit, onPick, picked]);
  const current = hover > 0 ? hover : picked;
  const way = getWay(tree, current);
  const focus =
    current > 0
      ? current
      : ([...way]
          .filter((i) => i > 0)
          .slice(0, 3)
          .at(-1) ?? 0);
  const phrase = joinWords(readWay(tree, focus));
  const score = tree.nodes[focus]?.probability;
  const roots = tree.begin
    .map((word, index) => ({ word, index, strength: influence?.[index] ?? 0 }))
    .filter(({ word, strength }) => !isMark(word) && strength > 0.001)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 5)
    .sort((a, b) => a.index - b.index);
  return (
    <div className="prediction" data-paused={paused} data-selected={current > 0}>
      <div className="prediction-result">
        <span>{current > 0 ? "Wortfolge" : "Vorhersage"} · Transformer 2017</span>
        <div>
          <strong>{phrase}</strong> <b>{score !== undefined && describeShare(score)}</b>
        </div>
      </div>
      <svg
        ref={svg}
        viewBox="0 0 620 615"
        aria-hidden="true"
        onPointerLeave={() => {
          setHover(-1);
        }}
      >
        <defs>
          <linearGradient id="wood" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#5ccfff" />
            <stop offset=".68" stopColor="#c1fcff" />
            <stop offset="1" stopColor="#ffd68a" />
          </linearGradient>
          <radialGradient id="bud">
            <stop stopColor="#e0ffff" />
            <stop offset=".22" stopColor="#72efff" />
            <stop offset="1" stopColor="#22a9ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="horizon">
            <stop stopColor="#61d6ff" stopOpacity="0" />
            <stop offset=".5" stopColor="#a5eaff" />
            <stop offset="1" stopColor="#61d6ff" stopOpacity="0" />
          </linearGradient>
          <filter id="aura" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>
        <g fill="#80dfff">
          {stars.map(({ x, y, r, opacity }, i) => (
            <circle key={i} cx={x} cy={y} r={r} opacity={opacity} />
          ))}
        </g>
        <g fill="none" strokeLinecap="round">
          <path d="M12 466H608" stroke="url(#horizon)" opacity=".55" />
          <ellipse cx="310" cy="466" rx="109" ry="7" stroke="#77cff5" opacity=".22" />
          {roots.map(({ index, strength }, i) => {
            const x = axis + (i - (roots.length - 1) / 2) * 119;
            const line = "M310 458 C310 505 " + point(x, 484) + " " + point(x, 537);
            return (
              <g key={index} stroke="#ffc277">
                <path d={line} opacity=".2" strokeWidth="10" filter="url(#aura)" />
                <path d={line} strokeWidth={1 + Math.sqrt(strength) * 4} />
                <circle cx={x} cy="537" r="4" fill="#ffdd96" />
              </g>
            );
          })}
          <path d={stem} stroke="#63d6ff" strokeWidth="25" opacity=".34" filter="url(#aura)" />
          {Array.from({ length: 15 }, (_, i) => {
            const n = i - 7;
            return (
              <path
                key={i}
                stroke="url(#wood)"
                opacity={0.38 + 0.5 * (1 - Math.abs(n) / 7)}
                strokeWidth={i === 7 ? 4 : 1.35}
                d={
                  "M" +
                  point(axis + n * 3.1, ground) +
                  " C" +
                  point(272 + n * 0.4, 410) +
                  " " +
                  point(345 + n * 2.7, 365) +
                  " " +
                  point(axis, 300)
                }
              />
            );
          })}
          {twigs.map(({ index, path, width, angle, leaf, x, y }) => {
            const lit = way.has(index);
            const hue = 185 + Math.round(26 * Math.abs(angle) + 10 * Math.sin(index));
            const ink = "hsl(" + String(hue) + " 94% 71%)";
            return (
              <g key={index} className="prediction-branch" data-lit={lit} data-node={index}>
                <path
                  d={path}
                  stroke={lit ? "#d4ffff" : ink}
                  opacity={lit ? 1 : 0.66}
                  strokeWidth={width}
                />
                {leaf && (
                  <g
                    transform={
                      "translate(" +
                      point(x, y) +
                      ") rotate(" +
                      String(angle * 48 + 19 * Math.sin(index)) +
                      ")"
                    }
                    fill={lit ? "#eaffff" : ink}
                  >
                    <path d="M0 1 Q-8 -7 0 -19 Q6 -8 0 1" opacity=".85" />
                    <path
                      d="M0 2 Q-10 2 -15 -9 Q-5 -9 0 2 M0 4 Q3 -6 12 -5 Q9 3 0 4"
                      opacity=".46"
                    />
                  </g>
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={lit ? 16 : leaf ? 10 : 6}
                  fill="url(#bud)"
                  opacity={lit ? 1 : 0.65}
                />
                <circle cx={x} cy={y} r={lit ? 4 : leaf ? 2.3 : 1.8} fill="#e1fcff" />
              </g>
            );
          })}
        </g>
        {trunk.slice(0, 3).map((index, i) => {
          const y = 432 - i * 42;
          const x = [300, 311, 320][i] ?? axis;
          return (
            <g key={index} data-node={index}>
              <path d={"M" + point(x, y) + "H365"} stroke="#7eeaff" opacity=".7" />
              <circle cx={x} cy={y} r="5" fill="#d1ffff" stroke="#248eb2" strokeWidth="2" />
              <text x="375" y={y + 7} fontSize="23" fontWeight="650" fill="#e0f6ff">
                {tree.nodes[index]?.word}
              </text>
            </g>
          );
        })}
        <g
          className="prediction-targets"
          onPointerOut={() => {
            setHover(-1);
          }}
        >
          {twigs.map(({ index, path }) => (
            <path
              key={index}
              d={path}
              data-node={index}
              stroke="transparent"
              strokeWidth="13"
              fill="none"
              onPointerEnter={() => {
                setHover(index);
              }}
            />
          ))}
        </g>
        {roots.map(({ index, strength, word }, i) => {
          const x = axis + (i - (roots.length - 1) / 2) * 119;
          return (
            <g
              key={index}
              data-root={editable.includes(index) ? index : undefined}
              transform={"translate(" + point(x, 563) + ")"}
              textAnchor="middle"
            >
              {editable.includes(index) && (
                <rect
                  x="-51"
                  y="-20"
                  width="102"
                  height="29"
                  rx="8"
                  fill="#362516"
                  stroke="#99652e"
                />
              )}
              <title>{describeInfluence(strength)}</title>
              <text fill="#ffd699" fontSize="19" fontWeight="650">
                {word}
              </text>
              <text y="29" fontSize="16" fill="#b5c3da">
                {countBack(tree.begin, index) === 1
                  ? "zuletzt"
                  : "vor " + String(countBack(tree.begin, index))}
              </text>
            </g>
          );
        })}
      </svg>
      {popup && (
        <div className="prediction-popup">
          {popup}
          <button
            className="icon-button"
            type="button"
            aria-label="Auswahl schließen"
            onClick={onDismiss}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
