import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { WordTree } from "../../domain/language/contract";
import { formatNumber } from "../../lib/format";
import { isMark, measureText } from "./ringLayout";
import { getWay, layoutTree, type Branch, type TreeShape } from "./treeLayout";

interface TreeFlatProps {
  readonly tree: WordTree;
  /** One number for each word of the text, see the report `roots`. */
  readonly influence: ArrayLike<number> | null;
  /** The node to which the bright way leads, -1 for the likeliest way. */
  readonly chosen: number;
  /** For pointers. Keys and screen readers choose in the `TreeList` beside it. */
  readonly onChoose?: (node: number) => void;
  /** One of several in a row: only the words of the bright way. */
  readonly isSmall?: boolean;
}

/** From the front and a little from the side, as the film opens. */
const TURN = 0.35;
const UNIT = 34;
/** Everything that a tree needs at most, so that several side by side have the same scale. */
const WIDTH = 520;
const HEIGHT = 616;
const GROUND = 444;
const AXIS = WIDTH / 2 - 8;
const WORD_SIZE = 15;
const LEAST_INFLUENCE = 0.012;
const MOST_ROOTS = 6;
const MOST_WORDS = 22;

const round = (value: number) => value.toFixed(1);

interface Spot {
  readonly x: number;
  readonly y: number;
  /** Towards the viewer. */
  readonly depth: number;
}

const project = ([x, y, z]: readonly [number, number, number]): Spot => ({
  x: AXIS + (x * Math.cos(TURN) - z * Math.sin(TURN)) * UNIT,
  y: GROUND - y * UNIT,
  depth: x * Math.sin(TURN) + z * Math.cos(TURN),
});

/** A cubic curve with the same ends and the same directions as the branch in the film. */
function drawBranch({ from, to, leanFrom, leanTo }: Branch): string {
  const third = (to[1] - from[1]) / 3;
  const points = [
    from,
    [from[0] + leanFrom[0] * third, from[1] + third, from[2] + leanFrom[1] * third] as const,
    [to[0] - leanTo[0] * third, to[1] - third, to[2] - leanTo[1] * third] as const,
    to,
  ].map((point) => {
    const { x, y } = project(point);
    return `${round(x)} ${round(y)}`;
  });
  return `M${points[0] ?? ""}C${points.slice(1).join(" ")}`;
}

interface FlatWord {
  readonly node: number;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly isChosen: boolean;
}

/** The night swallows what is far away. In steps of its own colour, or every knot would shine through. */
const getBranchClass = (isChosen: boolean, depth: number) =>
  `tree-flat-branch ${isChosen ? "is-chosen" : depth < -2.2 ? "is-far" : depth < 0.4 ? "is-behind" : ""}`.trimEnd();

/** The likeliest words that find room, the bright way first. */
function placeWords(
  { nodes }: WordTree,
  { branches }: TreeShape,
  way: ReadonlySet<number>,
  isSmall: boolean,
): readonly FlatWord[] {
  const scale = isSmall ? 1.9 : 1;
  const wishes = nodes
    .map((node, index) => ({ ...node, index, isChosen: way.has(index) }))
    .filter(
      ({ word, index, probability, isChosen }) =>
        index > 0 && !isMark(word) && probability > 0.02 && (isChosen || !isSmall),
    )
    .sort(
      (one, other) =>
        Number(other.isChosen) - Number(one.isChosen) || other.probability - one.probability,
    );
  const placed: (FlatWord & { readonly width: number })[] = [];
  for (const { word, index, probability, isChosen } of wishes) {
    const branch = branches[index];
    if (!branch || placed.length >= MOST_WORDS) continue;
    const { from, to, radius } = branch;
    const spot = project([
      from[0] + (to[0] - from[0]) * 0.6,
      from[1] + (to[1] - from[1]) * 0.6,
      from[2] + (to[2] - from[2]) * 0.6,
    ]);
    const size = WORD_SIZE * scale * (isChosen ? 1 + 0.5 * Math.sqrt(probability) : 0.95);
    const width = measureText(word) * size;
    const side = !isChosen && spot.x < AXIS ? -1 : 1;
    const x = spot.x + side * (radius * UNIT + size * 0.4 + width / 2);
    const isFree = placed.every(
      (other) =>
        Math.abs(other.x - x) > (other.width + width) / 2 + 6 ||
        Math.abs(other.y - spot.y) > (other.size + size) / 2 + 1,
    );
    const isInside = x - width / 2 > 0 && x + width / 2 < WIDTH && spot.y > size / 2;
    if (isFree && isInside) {
      placed.push({ node: index, text: word, x, y: spot.y, size, width, isChosen });
    }
  }
  return placed;
}

interface FlatRoot {
  readonly index: number;
  readonly word: string;
  readonly x: number;
  readonly width: number;
  readonly line: string;
  /** How many words ago, counted from the end of the text. */
  readonly ago: number;
}

/** The words that decide the most, in the order of the text, each with its root. */
function placeRoots(
  { begin }: WordTree,
  influence: ArrayLike<number> | null,
  isSmall: boolean,
): readonly FlatRoot[] {
  const strongest = begin
    .map((word, index) => ({ word, index, strength: influence?.[index] ?? 0 }))
    .filter(({ word, strength }) => strength >= LEAST_INFLUENCE && !isMark(word))
    .sort((one, other) => other.strength - one.strength)
    .slice(0, isSmall ? 4 : MOST_ROOTS)
    .sort((one, other) => one.index - other.index);
  return strongest.map(({ word, index, strength }, order) => {
    const x = (WIDTH / strongest.length) * (order + 0.5);
    const end = `${round(x)} ${round(GROUND + 92)}`;
    const bend = `${round(AXIS)} ${round(GROUND + 74)} ${round(x)} ${round(GROUND + 26)}`;
    return {
      index,
      word,
      x,
      width: Math.max(1.2, 0.46 * Math.sqrt(strength) * 2 * UNIT),
      line: `M${round(AXIS)} ${String(GROUND - 4)}C${bend} ${end}`,
      ago: begin.length - index,
    };
  });
}

/**
 * The tree without depth, for devices without WebGL and for people who want no motion. Same places,
 * same thickness and same numbers as in the film. Below the ice stand the words that decide.
 */
export function TreeFlat({
  tree,
  influence,
  chosen,
  onChoose,
  isSmall = false,
}: TreeFlatProps): ReactNode {
  const pictureRef = useRef<SVGSVGElement>(null);
  const shape = useMemo(() => layoutTree(tree), [tree]);
  const way = useMemo(() => getWay(tree, chosen), [tree, chosen]);
  const words = useMemo(() => placeWords(tree, shape, way, isSmall), [tree, shape, way, isSmall]);
  const roots = useMemo(() => placeRoots(tree, influence, isSmall), [tree, influence, isSmall]);
  const branches = useMemo(
    () =>
      shape.branches
        .map((branch, node) => ({ branch, node, depth: project(branch.to).depth }))
        // Far ones first, and the bright way over all others.
        .sort(
          (one, other) =>
            Number(way.has(one.node)) - Number(way.has(other.node)) || one.depth - other.depth,
        ),
    [shape, way],
  );

  // A listener of its own, because the picture is only the shortcut of a pointer to the list beside it.
  useEffect(() => {
    const picture = pictureRef.current;
    if (!picture || !onChoose) return undefined;
    const choose = ({ target }: MouseEvent) => {
      const node = target instanceof Element ? target.closest("[data-node]") : null;
      if (node) onChoose(Number(node.getAttribute("data-node")));
    };
    picture.addEventListener("click", choose);
    return () => {
      picture.removeEventListener("click", choose);
    };
  }, [onChoose]);

  return (
    <svg
      aria-hidden="true"
      className={isSmall ? "tree-flat tree-flat-small" : "tree-flat"}
      ref={pictureRef}
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
    >
      <ellipse className="tree-flat-ice" cx={AXIS} cy={GROUND} rx={WIDTH * 0.46} ry={9} />
      {roots.map(({ index, line, width }) => (
        <path className="tree-flat-root" d={line} key={index} strokeWidth={round(width)} />
      ))}
      {roots.map(({ index, word, x, ago }) => (
        <g className="tree-flat-origin" key={index}>
          <text x={round(x)} y={GROUND + 114}>
            {word}
          </text>
          {!isSmall && (
            <text className="tree-flat-ago" x={round(x)} y={GROUND + 133}>
              {ago === 1 ? "das letzte" : `vor ${formatNumber(ago)}`}
            </text>
          )}
        </g>
      ))}
      {branches.map(({ branch, node, depth }) => (
        <path
          className={getBranchClass(way.has(node), depth)}
          d={drawBranch(branch)}
          data-node={node > 0 && onChoose ? node : undefined}
          key={node}
          strokeWidth={round(Math.max(0.9, branch.radius * 2 * UNIT))}
        />
      ))}
      {words.map(({ node, text, x, y, size, isChosen }) => (
        <text
          className={isChosen ? "tree-flat-word is-chosen" : "tree-flat-word"}
          data-node={onChoose ? node : undefined}
          fontSize={round(size)}
          key={node}
          x={round(x)}
          y={round(y)}
        >
          {text}
        </text>
      ))}
    </svg>
  );
}
