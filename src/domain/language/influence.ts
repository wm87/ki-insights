/**
 * How much each word of a text decides what comes next. Every word is exchanged once for another one
 * of its kind, a colour for a colour, a name for a name, and it is measured how far the shares of the
 * next four places move. This works for every machine, whatever it looks like inside. It is not the
 * attention of a net.
 */
import { encode, toShares, type Machine } from "./nets.ts";
import { KINDS } from "./world.ts";

/** So many places after the text are compared. */
const PLACES = 4;
/** After so many exchanges it is known how long all of them take. */
const PROBES = 30;
/** Milliseconds of calculation that a visitor can wait for the roots. */
const PATIENCE = 3000;

interface Influence {
  /** One number from 0 to 1 for every word of the text. */
  readonly values: Float32Array;
  /** False if there was only time for the first two sentences and the question. */
  readonly isWhole: boolean;
}

/** Punctuation marks, words with a capital letter and all others. */
function getSort(word: string): string {
  if (/^\P{L}/u.test(word)) return "mark";
  return /^\p{Lu}/u.test(word) ? "capital" : "small";
}

/** Another word of the same kind, if possible one that the text does not contain yet. */
function findExchange(word: string, words: readonly string[], text: readonly string[]): string {
  const kind =
    KINDS.find((names) => names.includes(word)) ??
    words.filter((other) => getSort(other) === getSort(word) && !/[¶▢]/.test(other));
  const known = kind.filter((other) => words.includes(other));
  const at = known.indexOf(word);
  const others = [...known.slice(at + 1), ...known.slice(0, Math.max(at, 0))];
  return others.find((other) => !text.includes(other)) ?? others[0] ?? word;
}

/** The first two sentences, the last whole one and what comes after it. */
function findImportant(text: readonly string[]): ReadonlySet<number> {
  const ends = text.flatMap((word, index) => (word === "." || word === "?" ? [index] : []));
  const early = ends[1] ?? text.length;
  const late = ends.at(-2) ?? 0;
  return new Set([...text.keys()].filter((index) => index <= early || index > late));
}

/** Pauses after every word that the machine has read. */
export function* measureInfluence(
  machine: Machine,
  text: readonly string[],
  now: () => number,
  afterLayer?: number,
): Generator<undefined, Influence> {
  const { info, words } = machine;
  const reader = machine.createReader(afterLayer);
  const numbers = encode(machine, text);
  // The sign for the start of a story is no word of the text.
  const front = numbers.length - text.length;
  const first = numbers.length - 1;

  let busy = 0;
  let steps = 0;
  const read = (word: number, place: number) => {
    const start = now();
    reader.read(word, place);
    const shares = place >= first ? toShares(reader.score()) : null;
    busy += now() - start;
    steps += 1;
    return shares;
  };

  // The likeliest continuation is written once and then stays the same for all exchanges.
  const base: Float32Array[] = [];
  const chain = [...numbers];
  for (let place = 0; place < chain.length; place += 1) {
    const shares = read(chain[place] ?? 0, place);
    if (shares) {
      base.push(shares);
      if (base.length < PLACES && chain.length < info.longest) {
        chain.push(shares.indexOf(Math.max(...shares)));
      }
    }
    yield;
  }

  const values = new Float32Array(text.length);
  let important: ReadonlySet<number> | null = null;
  let exchanges = 0;
  // From the end to the start, because then everything before the exchanged word is still in mind.
  for (let index = text.length - 1; index >= 0; index -= 1) {
    if (important && !important.has(index)) continue;
    const place = index + front;
    const word = text[index] ?? "";
    const other = words.indexOf(findExchange(word, words, text));
    let sum = 0;
    for (let at = place; at < chain.length; at += 1) {
      const shares = read(at === place ? other : (chain[at] ?? 0), at);
      const old = shares && base[at - first];
      if (old) {
        for (let next = 0; next < old.length; next += 1) {
          sum += Math.abs((shares[next] ?? 0) - (old[next] ?? 0));
        }
      }
      yield;
    }
    values[index] = sum / 2 / base.length;
    read(chain[place] ?? 0, place);
    yield;

    exchanges += 1;
    if (exchanges === PROBES) {
      // All words that are left have to read everything after them once more.
      const rest = (place * (2 * chain.length - place + 3)) / 2;
      if ((busy / steps) * (steps + rest) > PATIENCE) important = findImportant(text);
    }
  }
  return { values, isWhole: important === null };
}
