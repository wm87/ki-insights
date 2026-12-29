import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { WordTree } from "../../domain/language/contract";
import { formatNumber, formatPercent } from "../../lib/format";
import { getWay } from "./treeLayout";

interface TreeListProps {
  readonly tree: WordTree;
  /** The node to which the bright way leads, -1 for the likeliest way. */
  readonly chosen: number;
  readonly onChoose: (node: number) => void;
}

/** More of them would be a wall. How many are left out is said. */
const MOST_BRANCHES = 8;

/** Signs have a name, because a screen reader would keep silent about them. */
const SIGNS: Readonly<Record<string, string>> = {
  ".": "Punkt",
  ",": "Komma",
  ":": "Doppelpunkt",
  "?": "Fragezeichen",
  "¶": "eine neue Geschichte",
};

interface Row {
  readonly node: number;
  readonly level: number;
  readonly text: string;
  readonly share: string;
  readonly hasChildren: boolean;
  readonly isOpen: boolean;
  readonly position: number;
  readonly size: number;
  /** For screen readers, which do not get to the line about the rest: what comes after this one. */
  readonly more: string;
}

/** What is left out on one level, as a line after its last branch. */
interface Rest {
  readonly after: number;
  readonly level: number;
  readonly count: number;
  readonly share: number;
}

/** Hardly anything is certain, so nothing may be rounded up to certainty. */
const sayShare = (share: number) =>
  share < 1 && share >= 0.9995 ? `über ${formatPercent(99.9)}` : formatPercent(share * 100);

const countWords = (count: number) =>
  count === 1 ? "1 weiteres Wort" : `${formatNumber(count)} weitere Wörter`;
const speakShare = (share: string) => share.replace(/\s%/u, " Prozent");

const getIndent = (level: number) => ({ "--level": level }) as CSSProperties;

const getChildren = ({ nodes }: WordTree): readonly (readonly number[])[] => {
  const children: number[][] = nodes.map(() => []);
  nodes.forEach(({ parent }, index) => children[parent]?.push(index));
  return children;
};

/**
 * The tree as a list that can be opened level by level. It says everything that the picture says:
 * every word with the probability of the whole way up to it, which is the thickness of its branch.
 */
export function TreeList({ tree, chosen, onChoose }: TreeListProps): ReactNode {
  const listRef = useRef<HTMLDivElement>(null);
  const children = useMemo(() => getChildren(tree), [tree]);
  const way = useMemo(() => getWay(tree, chosen), [tree, chosen]);
  /** What somebody has opened or closed. Everything else is open where the bright way leads. */
  const [changes, setChanges] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [current, setCurrent] = useState(1);
  const [shownTree, setShownTree] = useState(tree);
  if (shownTree !== tree) {
    setShownTree(tree);
    setChanges(new Map());
    setCurrent(1);
  }

  const { rows, rests } = useMemo(() => {
    const list: Row[] = [];
    const left: Rest[] = [];
    const add = (parent: number, level: number) => {
      const all = children[parent] ?? [];
      const shown = all.slice(0, MOST_BRANCHES);
      const hidden = all.slice(MOST_BRANCHES);
      const hiddenShare = hidden.reduce(
        (sum, node) => sum + (tree.nodes[node]?.probability ?? 0),
        0,
      );
      const more = `, danach ${countWords(hidden.length)}, zusammen ${speakShare(formatPercent(hiddenShare * 100))}`;
      shown.forEach((node, index) => {
        const { word = "", probability = 0 } = tree.nodes[node] ?? {};
        const hasChildren = (children[node] ?? []).length > 0;
        const isOpen = hasChildren && (changes.get(node) ?? (way.has(node) && level < 3));
        list.push({
          node,
          level,
          text: SIGNS[word] ?? word,
          share: sayShare(probability),
          hasChildren,
          isOpen,
          position: index + 1,
          size: shown.length,
          more: hidden.length > 0 && index === shown.length - 1 ? more : "",
        });
        if (isOpen) add(node, level + 1);
      });
      const last = list.at(-1);
      if (hidden.length === 0 || !last) return;
      left.push({
        after: last.node,
        level,
        count: hidden.length,
        share: hiddenShare,
      });
    };
    add(0, 1);
    return { rows: list, rests: left };
  }, [tree, children, changes, way]);

  const at = Math.max(
    0,
    rows.findIndex(({ node }) => node === current),
  );
  const hasFocus = useRef(false);
  useEffect(() => {
    if (!hasFocus.current) return;
    listRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [current]);

  const setOpen = (node: number, isOpen: boolean) => {
    setChanges((before) => new Map(before).set(node, isOpen));
  };
  const goTo = (index: number) => {
    const row = rows[Math.min(rows.length - 1, Math.max(0, index))];
    if (row) setCurrent(row.node);
  };
  const handleKey = (event: KeyboardEvent) => {
    const row = rows[at];
    if (!row || event.altKey || event.ctrlKey || event.metaKey) return;
    const { node, hasChildren, isOpen } = row;
    const actions: Readonly<Record<string, () => void>> = {
      ArrowDown: () => {
        goTo(at + 1);
      },
      ArrowUp: () => {
        goTo(at - 1);
      },
      ArrowRight: () => {
        if (hasChildren && !isOpen) setOpen(node, true);
        else if (isOpen) goTo(at + 1);
      },
      ArrowLeft: () => {
        const parent = tree.nodes[node]?.parent ?? 0;
        if (isOpen) setOpen(node, false);
        else if (parent > 0) setCurrent(parent);
      },
      Home: () => {
        goTo(0);
      },
      End: () => {
        goTo(rows.length - 1);
      },
      Enter: () => {
        onChoose(node);
      },
      " ": () => {
        onChoose(node);
      },
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  /** One listener for all lines, as for the keys. */
  const handleClick = ({ target }: MouseEvent) => {
    const item = target instanceof Element ? target.closest("[data-node]") : null;
    const row = rows.find(({ node }) => String(node) === item?.getAttribute("data-node"));
    if (!row) return;
    setCurrent(row.node);
    if (row.hasChildren) setOpen(row.node, !(row.isOpen && way.has(row.node)));
    onChoose(row.node);
  };

  return (
    <div
      aria-label="Was als Nächstes kommen kann"
      className="word-tree"
      onBlur={() => {
        hasFocus.current = false;
      }}
      onClick={handleClick}
      onFocus={() => {
        hasFocus.current = true;
      }}
      onKeyDown={handleKey}
      ref={listRef}
      role="tree"
      tabIndex={-1}
    >
      {rows.flatMap(
        (
          { node, level, text, share, hasChildren, isOpen, position, size, more },
          index,
        ): ReactNode[] => [
          <div
            aria-expanded={hasChildren ? isOpen : undefined}
            aria-label={`${text}, ${speakShare(share)}${more}`}
            aria-level={level}
            aria-posinset={position}
            aria-selected={way.has(node)}
            aria-setsize={size}
            className="word-tree-item"
            data-node={node}
            key={node}
            role="treeitem"
            style={getIndent(level)}
            tabIndex={index === at ? 0 : -1}
          >
            <span aria-hidden="true">{text}</span>
            <span aria-hidden="true" className="word-tree-share">
              {share}
            </span>
          </div>,
          ...rests
            .filter(({ after }) => after === node)
            .map(({ level: depth, count, share: left }) => (
              <p
                className="word-tree-rest"
                key={`${node} ${depth}`}
                role="none"
                style={getIndent(depth)}
              >
                {countWords(count)}, zusammen {formatPercent(left * 100)}
              </p>
            )),
        ],
      )}
    </div>
  );
}
