/** The tree of everything that a machine could say next. Grown depth first, likeliest words first. */
import { START } from "./world.ts";
import type { TreeNode } from "./contract.ts";
import { encode, toShares, TransformerReader, type Machine } from "./nets.ts";

interface GrowOptions {
  readonly least: number;
  readonly depth: number;
  readonly afterLayer?: number | undefined;
}

/**
 * Adds the branches to `nodes`, which is empty at first, and pauses after every word the machine has
 * read. So whoever runs it may show what is there already. Throws if the machine cannot read the text.
 */
export function* growTree(
  machine: Machine,
  text: readonly string[],
  { least, depth, afterLayer }: GrowOptions,
  nodes: TreeNode[],
): Generator<undefined, void> {
  const { info, words } = machine;
  const numbers = encode(machine, text);
  const reader = machine.createReader(afterLayer);
  for (const [place, number] of numbers.entries()) {
    reader.read(number, place);
    yield;
  }

  function* branch(parent: number, place: number): Generator<undefined, void> {
    const from = nodes[parent];
    if (!from || from.depth >= depth || place >= info.longest) return;
    const children = Array.from(toShares(reader.score()), (share, word) => ({
      word,
      probability: share * from.probability,
    }))
      .filter(({ probability }) => probability >= least)
      .sort((one, other) => other.probability - one.probability);
    for (const { word, probability } of children) {
      const index = nodes.length;
      const name = words[word] ?? "";
      nodes.push({ word: name, parent, probability, depth: from.depth + 1 });
      // The riddle machines never saw what comes after the end of a riddle.
      if (name === START && info.vocabulary === "riddle") continue;
      if (from.depth + 1 >= depth) continue;
      reader.read(word, place);
      yield;
      yield* branch(index, place + 1);
    }
  }

  nodes.push({ word: "", parent: -1, probability: 1, depth: 0 });
  yield* branch(0, numbers.length);
}

/**
 * How much the last word of the text looks at every word, one list per look and the first layer
 * first. What goes to the sign in front of the text is missing, so a list adds up to less than 1.
 */
export function* readAttention(
  machine: Machine,
  text: readonly string[],
  afterLayer?: number,
): Generator<undefined, readonly Float32Array[]> {
  const reader = machine.createReader(afterLayer);
  if (!(reader instanceof TransformerReader)) return [];
  const numbers = encode(machine, text);
  for (const [place, number] of numbers.entries()) {
    reader.read(number, place);
    yield;
  }
  const front = numbers.length - text.length;
  return reader.attention.map((weights) => weights.slice(front, numbers.length));
}

/** The probability of a certain continuation, found without growing the whole tree. */
export function measureShare(
  machine: Machine,
  text: readonly string[],
  answer: readonly string[],
): number {
  const numbers = encode(machine, text);
  const reader = machine.createReader();
  for (const [place, number] of numbers.entries()) reader.read(number, place);
  let share = 1;
  let place = numbers.length;
  for (const word of answer) {
    const number = machine.words.indexOf(word);
    if (place >= machine.info.longest) return 0;
    share *= toShares(reader.score())[number] ?? 0;
    reader.read(number, place);
    place += 1;
  }
  return share;
}
