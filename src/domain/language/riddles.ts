/**
 * The riddles of 2024. Eight people, and each of them only knows whom to ask next, until somebody
 * names a place. The order in which random numbers are drawn belongs to the training, see `world.ts`.
 */
import { createRandom } from "../../lib/random.ts";
import { drawBelow, drawOrder, GAP, PERSON_NAMES, START, takeAt, type Random } from "./world.ts";

const DESTINATIONS: readonly string[] = [
  "Hafen",
  "Steg",
  "Leuchtturm",
  "Speicher",
  "Markt",
  "Strand",
  "Brunnen",
  "Damm",
];

/** The words of the riddle machines. The place is the number of the word. */
export const RIDDLE_WORDS: readonly string[] = [
  START,
  GAP,
  ...". : ? sagt frag am Frage Wohin führt Antwort Gedanke".split(" "),
  ...PERSON_NAMES,
  ...DESTINATIONS,
];

/** The longest text that the riddle machines can read. */
export const RIDDLE_LENGTH = 128;

/** The chain leads from one person to another over at most so many steps. */
export const MOST_STEPS = 6;
const PEOPLE_COUNT = 8;
const DESTINATION_COUNT = 3;

/** A question about one of the people. */
export interface Trail {
  readonly start: string;
  /** Everybody on the way, the start included. As many as steps. */
  readonly way: readonly string[];
  readonly end: string;
}

export interface Riddle extends Trail {
  /** What the eight people say, and then the question. */
  readonly text: readonly string[];
}

export const askTrail = (start: string): readonly string[] => [
  "Frage",
  ":",
  "Wohin",
  "führt",
  start,
  "?",
];

/** The question for whoever answers at once: the next word is the place. */
export const answerAtOnce = (start: string) => ["Antwort", ":", start] as const;
/** With these words begins the thought. Then follow all names of the way, the place and the answer. */
export const THINK_FIRST = ["Gedanke", ":"] as const;

/** A riddle and the questions for all eight people in a random order, as the training needs them. */
export function drawRiddle(
  random: Random,
  steps: number = 1 + drawBelow(random, MOST_STEPS),
): { readonly told: readonly string[]; readonly main: Trail; readonly all: readonly Trail[] } {
  const people = drawOrder(random, PERSON_NAMES).slice(0, PEOPLE_COUNT);
  const ends = drawOrder(random, DESTINATIONS).slice(0, DESTINATION_COUNT);
  const others = people.slice(steps);
  // The others lead somewhere else, so that knowing cannot be mistaken for a lucky guess.
  const cut = others.length > 1 ? 1 + drawBelow(random, others.length - 1) : others.length;
  const chains = [people.slice(0, steps), others.slice(0, cut), others.slice(cut)];
  const next = new Map<string, string>();
  const lines = chains.flatMap((chain, index) =>
    chain.map((name, place) => {
      const following = chain[place + 1];
      const to = following ?? takeAt(ends, index);
      next.set(name, to);
      return [name, "sagt", ":", following ? "frag" : "am", to, "."];
    }),
  );
  const told = drawOrder(random, lines).flat();
  const follow = (start: string): Trail => {
    const way = [start];
    let to = next.get(start);
    while (to !== undefined && next.has(to)) {
      way.push(to);
      to = next.get(to);
    }
    return { start, way, end: to ?? "" };
  };
  return {
    told,
    main: follow(takeAt(people, 0)),
    all: drawOrder(random, people).map(follow),
  };
}

/** The same number always gives the same riddle. Without `steps` its chain has any length. */
export function createRiddle(seed: number, steps?: number): Riddle {
  const { told, main } = drawRiddle(createRandom(seed), steps);
  return { ...main, text: [...told, ...askTrail(main.start)] };
}
