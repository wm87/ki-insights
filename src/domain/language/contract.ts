/**
 * The contract between the language machines and everything that shows them. The machines compute in
 * a worker, the page draws. Only the messages at the end of this file go to and fro, and whatever is
 * drawn has one of these shapes.
 *
 * Words: a text is a list of words of one vocabulary, and full stop, comma, colon and question mark
 * are words as well. Names stand for words everywhere, never their numbers, because the machines do
 * not share a vocabulary. An unknown word is a mistake of the caller and answered with `failure`.
 *
 * Numbers: every probability and share lies between 0 and 1. Only the texts turn it into percent.
 *
 * Who calls what when:
 * 1. `languageSession.ts` is the only one that sends commands. It fetches the numbers of a machine
 *    when a stop asks for it for the first time, sends `load` and waits for `ready`.
 * 2. A stop asks with `grow` or `noise` under a number of its own. The tree comes first, in pieces if
 *    it takes longer, then roots and attention if they were asked for. Every report repeats the number.
 * 3. A stop that asks anew or closes sends `stop` with the old number. After that no report comes
 *    under it any more. Several requests may be open at once.
 */

/**
 * `counts` 1948, `window` 2003, `memory` 2014, `transformer` 2017, `guessing` and `strict` are the
 * transformer after two kinds of rewards (2022), `thinking` solves riddles before and
 * `thinkingRewarded` after its rewards (2024), and `noise` fills gaps (tomorrow).
 */
export type MachineId =
  | "counts"
  | "window"
  | "memory"
  | "transformer"
  | "guessing"
  | "strict"
  | "thinking"
  | "thinkingRewarded"
  | "noise";

/** Every machine names its own words. */
export interface MachineInfo {
  readonly id: MachineId;
  /** The riddle machines know 33 words, all others the words of the harbour. */
  readonly vocabulary: "world" | "riddle";
  /** Longest text in words, including what the machine writes itself. */
  readonly longest: number;
  /** How many layers of a transformer can be read, 0 for the other kinds. See `afterLayer`. */
  readonly layers: number;
}

export const MACHINES: Readonly<Record<MachineId, MachineInfo>> = {
  counts: { id: "counts", vocabulary: "world", longest: 400, layers: 0 },
  window: { id: "window", vocabulary: "world", longest: 400, layers: 0 },
  memory: { id: "memory", vocabulary: "world", longest: 400, layers: 0 },
  transformer: { id: "transformer", vocabulary: "world", longest: 144, layers: 3 },
  guessing: { id: "guessing", vocabulary: "world", longest: 144, layers: 3 },
  strict: { id: "strict", vocabulary: "world", longest: 144, layers: 3 },
  thinking: { id: "thinking", vocabulary: "riddle", longest: 128, layers: 2 },
  thinkingRewarded: { id: "thinkingRewarded", vocabulary: "riddle", longest: 128, layers: 2 },
  noise: { id: "noise", vocabulary: "world", longest: 144, layers: 3 },
};

/** One word that could stand here, or the root, which is the end of the text. */
export interface TreeNode {
  /** Empty for the root. "¶" says that a new story begins here. */
  readonly word: string;
  /** Index of the node below in `WordTree.nodes`, -1 for the root. */
  readonly parent: number;
  /** Of the whole way up to here, 0 to 1. The root has 1, and no node has more than its parent. */
  readonly probability: number;
  /** 0 for the root, 1 for the words directly after the text. */
  readonly depth: number;
}

/** Everything that a machine could say next. */
export interface WordTree {
  /** The text from which the tree grows. */
  readonly begin: readonly string[];
  /**
   * The root is always there and always the first. A parent stands before its children, and siblings
   * come with the likeliest first. The nodes of one depth add up to at most 1. What is missing are
   * the ways that are less likely than `GrowRequest.least`.
   */
  readonly nodes: readonly TreeNode[];
}

/** One of the four trees of the overview. They are measured in advance and shipped. */
export interface OpeningTree {
  readonly era: "1948" | "2003" | "2014" | "2017";
  readonly tree: WordTree;
  /** One number for every word of `tree.begin`, see the report `roots`. */
  readonly influence: readonly number[];
  /** Of "im blauen Fass" after this text. */
  readonly share: number;
  /** Mean share of the right place over 1,000 random sentences of this kind. */
  readonly mean: number;
}

/** One moment while the noise machine fills its gaps. */
export interface NoiseFrame {
  /** From 0, where everything is open, to `steps`, where nothing is. */
  readonly step: number;
  readonly steps: number;
  /** The given text before the gaps. */
  readonly begin: readonly string[];
  /** The places after it. `null` is still open. */
  readonly words: readonly (string | null)[];
  /** For every one of these places the six likeliest words, the likeliest first. */
  readonly candidates: readonly (readonly {
    readonly word: string;
    readonly share: number;
  }[])[];
}

/** What a stop wants to know about a text. */
export interface GrowRequest {
  readonly machine: MachineId;
  readonly text: readonly string[];
  /** Ways with a smaller probability are left out. 0.004 for a whole tree. */
  readonly least: number;
  /** The largest `TreeNode.depth`. 12 for a whole tree, 5 is what a phone has room for. */
  readonly depth: number;
  /** Also measure how much every word of the text decides the answer. */
  readonly wantsRoots: boolean;
  /** Also hand over the attention of the last word, only from machines with layers. */
  readonly wantsAttention: boolean;
  /** Reads the answer after this layer, 1 to `MachineInfo.layers`. Left out: after the last one. */
  readonly afterLayer?: number;
}

/** From the page to the worker. `id` is chosen by the page and never used twice. */
export type LanguageCommand =
  | {
      readonly kind: "load";
      readonly machine: MachineId;
      /** One byte per number, see `weights.ts`. It is handed over, not copied. `null` for `counts`. */
      readonly numbers: ArrayBuffer | null;
    }
  | ({ readonly kind: "grow"; readonly id: number } & GrowRequest)
  | {
      readonly kind: "noise";
      readonly id: number;
      /** The given beginning. */
      readonly text: readonly string[];
      /** How many places after it are open. */
      readonly places: number;
      /** In how many rounds they are filled. */
      readonly steps: number;
      readonly seed: number;
    }
  | {
      readonly kind: "stop";
      /** Ends this request, without a number all of them. */
      readonly id?: number;
    };

/** From the worker to the page. */
export type LanguageReport =
  | {
      /** While `counts` reads its texts: how many words it has read so far. */
      readonly kind: "counting";
      readonly words: number;
    }
  | { readonly kind: "ready"; readonly machine: MachineId }
  | {
      /** The whole tree so far, not only what is new. The last one for a request is complete. */
      readonly kind: "tree";
      readonly id: number;
      readonly tree: WordTree;
      readonly isComplete: boolean;
    }
  | {
      /**
       * For every word of the text, how far the probabilities of the answer move if this word is
       * exchanged for another one of its kind. 0 is not at all. The same measure for all machines, and
       * not the attention of the net.
       */
      readonly kind: "roots";
      readonly id: number;
      readonly influence: Float32Array;
      /** False on slow devices: only the first two sentences and the question were measured. */
      readonly isWhole: boolean;
    }
  | {
      readonly kind: "attention";
      readonly id: number;
      /** One list per look (layers times heads, the first layer first), in it one share per word. */
      readonly weights: readonly Float32Array[];
    }
  | { readonly kind: "noise"; readonly id: number; readonly frame: NoiseFrame }
  | {
      /**
       * A machine could not be loaded (`id` is `null`) or a request could not be answered. Whoever
       * shows it tells the visitor and keeps the last picture.
       */
      readonly kind: "failure";
      readonly machine: MachineId | null;
      readonly id: number | null;
    };
