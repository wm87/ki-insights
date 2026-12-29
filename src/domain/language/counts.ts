/**
 * 1948: a machine that only counts which word follows which. It learns while the visitor watches,
 * because counting needs no training.
 */
import { createRandom } from "../../lib/random.ts";
import { MACHINES } from "./contract.ts";
import type { Machine } from "./nets.ts";
import { START, tellText, WORDS } from "./world.ts";

/** So many words it reads, which takes a computer of 2017 about a second. */
export const COUNTED_WORDS = 400_000;
const SEED = 77;
/** The logarithm of a share that is as good as nothing. */
const NEVER = -30;

/** Reads stories and pauses after each of them with the number of words read so far. */
export function* countWords(total: number = COUNTED_WORDS): Generator<number, Machine> {
  const size = WORDS.length;
  const random = createRandom(SEED);
  const numbers = new Map(WORDS.map((word, number) => [word, number]));
  const single = new Float64Array(size);
  const pairs = new Float64Array(size * size);
  let last = -1;
  let read = 0;
  while (read < total) {
    for (const word of [START, ...tellText(random).words]) {
      const number = numbers.get(word) ?? 0;
      single[number] = (single[number] ?? 0) + 1;
      if (last >= 0) pairs[last * size + number] = (pairs[last * size + number] ?? 0) + 1;
      last = number;
      read += 1;
    }
    yield read;
  }
  return createCountingMachine(single, pairs);
}

function createCountingMachine(single: Float64Array, pairs: Float64Array): Machine {
  const size = single.length;
  return {
    info: MACHINES.counts,
    words: WORDS,
    createReader: () => {
      let last = 0;
      const scores = new Float32Array(size);
      return {
        read: (word) => {
          last = word;
        },
        score: () => {
          const row = pairs.subarray(last * size, (last + 1) * size);
          // Nothing has ever followed this word, so the most frequent words are the best guess.
          const counts = row.some((count) => count > 0) ? row : single;
          const sum = counts.reduce((total, count) => total + count, 0);
          for (let word = 0; word < size; word += 1) {
            const count = counts[word] ?? 0;
            scores[word] = count > 0 ? Math.log(count / sum) : NEVER;
          }
          return scores;
        },
      };
    },
  };
}
