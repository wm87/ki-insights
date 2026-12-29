import type { TreeNode, WordTree } from "../../domain/language/contract";
import { isMark } from "./ringLayout";

/** What the texts beside a tree read from it. */

/** The same tree with fewer words one above the other, for windows with little room. */
export function limitDepth(tree: WordTree, most: number): WordTree {
  const places = new Map<number, number>([[-1, -1]]);
  const nodes: TreeNode[] = [];
  tree.nodes.forEach((node, index) => {
    if (node.depth > most) return;
    places.set(index, nodes.length);
    nodes.push({ ...node, parent: places.get(node.parent) ?? -1 });
  });
  return { begin: tree.begin, nodes };
}

const findChild = ({ nodes }: WordTree, parent: number, word?: string): number =>
  // Siblings come with the likeliest first.
  nodes.findIndex((node) => node.parent === parent && (word === undefined || node.word === word));

/** How likely these words are, one after the other. `null` if the tree is not that fine. */
export function findShare(tree: WordTree, words: readonly string[]): number | null {
  let node = 0;
  for (const word of words) {
    node = findChild(tree, node, word);
    if (node < 0) return null;
  }
  return tree.nodes[node]?.probability ?? null;
}

/** What the machine holds for the likeliest, so many words of it. */
export function readLikeliest(
  tree: WordTree,
  count: number,
): { readonly words: readonly string[]; readonly share: number } {
  const words: string[] = [];
  let node = 0;
  while (words.length < count) {
    const next = findChild(tree, node);
    if (next < 0) break;
    node = next;
    words.push(tree.nodes[node]?.word ?? "");
  }
  return { words, share: tree.nodes[node]?.probability ?? 0 };
}

/** The words that lead from the end of the text to a node. */
export function readWay({ nodes }: WordTree, node: number): readonly string[] {
  const words: string[] = [];
  for (let at = node; at > 0; at = nodes[at]?.parent ?? 0) words.unshift(nodes[at]?.word ?? "");
  return words;
}

/**
 * Goes up through the tree and chooses at every fork by chance, a likely branch more often than an
 * unlikely one, as language models do. Ends where the tree does or after so many words.
 */
export function drawWay(
  { nodes }: WordTree,
  most: number,
  random: () => number,
): readonly number[] {
  const way: number[] = [];
  let parent = 0;
  while (way.length < most) {
    const branches = nodes.flatMap((node, index) =>
      node.parent === parent ? [{ index, share: node.probability }] : [],
    );
    let left = random() * branches.reduce((sum, { share }) => sum + share, 0);
    const next = branches.find(({ share }) => (left -= share) <= 0) ?? branches.at(-1);
    if (!next) break;
    way.push(next.index);
    parent = next.index;
  }
  return way;
}

/** How many words a reader has to go back from the end to this one. Signs do not count. */
export const countBack = (text: readonly string[], at: number): number =>
  text.slice(at).filter((word) => !isMark(word)).length;
