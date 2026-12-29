/**
 * Every number that a text of the language view says about our own machines. `report.json` holds what
 * `scripts/train-language.ts` measured with the shipped files, and `claims.test.ts` checks that the
 * sentences around these numbers are true. So a new training can never leave an old number behind.
 */
import openingFile from "../../data/language/opening.json";
import reportFile from "../../data/language/report.json";
import type { OpeningTree } from "./contract";
import { COUNTED_WORDS } from "./counts";
import type { NetId } from "./nets";
import { NET_PLANS } from "./nets";
import { PLACE_COUNT, WORDS } from "./world";

type MachineEra = "1948" | "2003" | "2014" | "2017";
type ByEra = Readonly<Record<MachineEra, number>>;

/** Which word a machine holds for how likely. */
export interface Guess {
  readonly word: string;
  readonly share: number;
}

interface Answer {
  readonly answer: string;
  readonly share: number;
}

interface Taught {
  readonly words: number;
  readonly seconds: number;
}

/** After each round, how often the machine did what. */
interface Rewarded<Round> {
  readonly tries: number;
  readonly seconds: number;
  readonly rounds: readonly Round[];
}

interface OwnerRound {
  readonly right: number;
  readonly wrong: number;
  readonly unsure: number;
}

interface RiddleRound {
  /** Wrote down the way first. */
  readonly thinks: number;
  readonly right: number;
}

/** What `report.json` holds. All shares lie between 0 and 1. */
export interface MeasuredFile {
  readonly measuredAt: string;
  readonly training: {
    readonly window: Taught;
    readonly memory: Taught;
    readonly transformer: Taught;
    readonly noise: Taught;
    readonly thinking: Taught;
    readonly guessing: Rewarded<OwnerRound>;
    readonly strict: Rewarded<OwnerRound>;
    readonly thinkingRewarded: Rewarded<RiddleRound>;
  };
  /** How many numbers each net has learned. */
  readonly numbers: Readonly<Record<NetId, number>>;
  /** Over so many random sentences the means and medians were taken. */
  readonly trials: number;
  readonly shares: ByEra;
  readonly means: ByEra;
  readonly medians: ByEra;
  readonly choices: ByEra;
  readonly allRight: ByEra;
  readonly countedMore: { readonly words: number; readonly share: number };
  /** By the number of things put away, from 1 on. */
  readonly load: { readonly memory: readonly number[]; readonly transformer: readonly number[] };
  /** One thing, by the number of sentences in between, from 0 on. */
  readonly distance: {
    readonly memory: readonly number[];
    readonly transformer: readonly number[];
  };
  /** For `createNoteText` with 1 to 4 things. */
  readonly notes: { readonly memory: readonly number[]; readonly transformer: readonly number[] };
  /** The four likeliest words after every layer. */
  readonly layers: {
    readonly afterIm: readonly (readonly Guess[])[];
    readonly afterColour: readonly (readonly Guess[])[];
  };
  /** The lowest share of the right place over all colours, by container. */
  readonly exchanges: Readonly<Record<string, number>>;
  /** The lists go by the number of steps, from 1 on. */
  readonly riddles: {
    readonly direct: readonly number[];
    readonly thought: readonly number[];
    readonly thinksBefore: number;
    readonly thinksAfter: number;
  };
  readonly owners: Readonly<
    Record<string, Readonly<Record<"transformer" | "guessing" | "strict", Answer>>>
  >;
  readonly pieces: {
    readonly word: string;
    readonly pieces: readonly string[];
    readonly joins: number;
    readonly letters: number;
  };
  readonly neighbours: Readonly<Record<string, readonly string[]>>;
}

const REPORT: MeasuredFile = reportFile;

type Count = 1 | 2 | 3 | 4 | 5 | 6;

/** A measured row by its count: `row[1]` belongs to one thing or one step. */
const byCount = <Known extends Count>(
  list: readonly number[],
  counts: readonly Known[],
): Readonly<Record<Known, number>> =>
  Object.fromEntries(counts.map((count) => [count, list[count - 1] ?? 0])) as Record<Known, number>;

const THINGS = [1, 2, 3, 4, 5] as const;
const STEPS = [1, 2, 3, 4, 5, 6] as const;
/** Below this share an exchanged word would too often lead to a wrong answer. */
export const LEAST_OFFERED = 0.8;

export const CLAIMS = {
  measuredAt: REPORT.measuredAt,
  /** Of "im blauen Fass" after the sentence of the overview, by era. */
  shares: REPORT.shares,
  /** Of the right place over `trials` random sentences of this kind. */
  means: REPORT.means,
  medians: REPORT.medians,
  trials: REPORT.trials,
  /** What pure guessing gives, because there are so many places. */
  guessing: 1 / PLACE_COUNT,
  places: PLACE_COUNT,
  /** Each of the three nets has read so many words. */
  wordsRead: REPORT.training.transformer.words,
  /** The noise machine has read fewer. */
  wordsReadByNoise: REPORT.training.noise.words,
  /** Different words without punctuation marks and the signs for start and gap. */
  vocabulary: WORDS.filter((word) => /^\p{L}/u.test(word)).length,
  /** The machine of 1948 counts so many words while the visitor watches. */
  countedWords: COUNTED_WORDS,
  /** Its share if it counts many more. */
  countedMore: REPORT.countedMore.share,
  countedMoreWords: REPORT.countedMore.words,
  /** Mean share of the right place, by machine and number of things. */
  load: {
    memory: byCount(REPORT.load.memory, THINGS),
    transformer: byCount(REPORT.load.transformer, THINGS),
  },
  /** One thing, by the number of sentences between it and the question, from 0 to 6. */
  distance: REPORT.distance,
  layers: REPORT.layers,
  numbers: REPORT.numbers,
  /** So many numbers has the memory of 2014. */
  noteSize: NET_PLANS.memory.inner,
  /** So many words the net of 2003 sees. */
  windowSize: NET_PLANS.window.window,
  choices: REPORT.choices,
  allRight: REPORT.allRight,
  /** Riddles answered at once, by steps. */
  direct: byCount(REPORT.riddles.direct, STEPS),
  /** The same with the way written down first. */
  thought: byCount(REPORT.riddles.thought, STEPS),
  /** How often the riddle machine writes down the way without being told to. */
  thinksBefore: REPORT.riddles.thinksBefore,
  thinksAfter: REPORT.riddles.thinksAfter,
  tries: REPORT.training.thinkingRewarded.tries,
  rounds: REPORT.training.thinkingRewarded.rounds,
  /** Attempts of each of the two variants of 2022. */
  ownerTries: REPORT.training.strict.tries,
  /** What the machines say when they are asked for the owner of a ship. */
  owners: REPORT.owners,
  /** Containers that nobody may choose, because the answer is unsure there. */
  notOffered: Object.entries(REPORT.exchanges)
    .filter(([, share]) => share < LEAST_OFFERED)
    .map(([container]) => container),
  pieces: REPORT.pieces.pieces,
  /** The nearest words by the number lists of 2003, for every word that lies in the rings. */
  neighbours: REPORT.neighbours,
} as const;

/** The four trees of the overview, which need no calculation on the device. */
export const OPENING = openingFile as readonly OpeningTree[];
