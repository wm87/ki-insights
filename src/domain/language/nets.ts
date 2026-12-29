/**
 * The three kinds of nets that read one word after the other: a window of four words, a net with a
 * memory, and a transformer. Plain TypeScript without WebAssembly, because the published page forbids
 * it. The training in `scripts/language` computes the same with a faster kernel.
 */
import { MACHINES, type MachineId, type MachineInfo } from "./contract.ts";
import { RIDDLE_WORDS } from "./riddles.ts";
import { START, takeAt, WORDS } from "./world.ts";

/** How a net is built. `words` is the size of its vocabulary, `size` that of the list for a word. */
export type NetPlan =
  | {
      readonly kind: "window";
      readonly words: number;
      readonly size: number;
      /** How many words it sees. */
      readonly window: number;
      readonly inner: number;
    }
  | {
      readonly kind: "memory";
      readonly words: number;
      readonly size: number;
      /** How many numbers the memory has. */
      readonly inner: number;
    }
  | {
      readonly kind: "transformer";
      readonly words: number;
      readonly size: number;
      readonly layers: number;
      readonly heads: number;
      /** The longest text. */
      readonly places: number;
      readonly inner: number;
      /** The noise machine also looks at the words after a gap. */
      readonly seesBothSides: boolean;
    };

const STORYTELLER = {
  kind: "transformer",
  words: WORDS.length,
  size: 64,
  layers: MACHINES.transformer.layers,
  heads: 4,
  places: MACHINES.transformer.longest,
  inner: 192,
  seesBothSides: false,
} as const satisfies NetPlan;

const RIDDLER = {
  kind: "transformer",
  words: RIDDLE_WORDS.length,
  size: 64,
  layers: MACHINES.thinking.layers,
  heads: 4,
  places: MACHINES.thinking.longest,
  inner: 128,
  seesBothSides: false,
} as const satisfies NetPlan;

/** Every machine that has learned its numbers. */
export type NetId = Exclude<MachineId, "counts">;

export const NET_PLANS = {
  window: { kind: "window", words: WORDS.length, size: 32, window: 4, inner: 128 },
  memory: { kind: "memory", words: WORDS.length, size: 64, inner: 128 },
  transformer: STORYTELLER,
  guessing: STORYTELLER,
  strict: STORYTELLER,
  thinking: RIDDLER,
  thinkingRewarded: RIDDLER,
  noise: { ...STORYTELLER, seesBothSides: true },
} as const satisfies Readonly<Record<NetId, NetPlan>>;

interface MatrixPlan {
  readonly name: string;
  readonly rows: number;
  readonly columns: number;
  /** How far the random numbers spread with which the training starts. `null` for ones. */
  readonly start: number | null;
}

/** The matrices of a net in the order in which their numbers lie in a file. */
export function listMatrices(plan: NetPlan): readonly MatrixPlan[] {
  const { words, size, inner } = plan;
  const fan = (count: number) => 1 / Math.sqrt(count);
  const matrix = (name: string, rows: number, columns: number, start: number | null) => ({
    name,
    rows,
    columns,
    start,
  });
  switch (plan.kind) {
    case "window":
      return [
        matrix("words", words, size, 0.1),
        matrix("inner", size * plan.window, inner, fan(size * plan.window)),
        matrix("innerShift", 1, inner, 0),
        matrix("back", inner, size, fan(inner)),
      ];
    case "memory":
      return [
        matrix("words", words, size, 0.1),
        matrix("fromWord", size, 4 * inner, fan(size)),
        matrix("fromMemory", inner, 4 * inner, fan(inner)),
        matrix("shift", 1, 4 * inner, 0),
        matrix("back", inner, size, fan(inner)),
      ];
    case "transformer": {
      // What a layer adds starts small, so that deep nets begin calmly.
      const calm = fan(2 * plan.layers);
      const layers = Array.from({ length: plan.layers }, (_, layer) => [
        matrix(`query${layer}`, size, size, fan(size)),
        matrix(`key${layer}`, size, size, fan(size)),
        matrix(`value${layer}`, size, size, fan(size)),
        matrix(`found${layer}`, size, size, fan(size) * calm),
        matrix(`inner${layer}`, size, inner, fan(size)),
        matrix(`innerShift${layer}`, 1, inner, 0),
        matrix(`back${layer}`, inner, size, fan(inner) * calm),
        matrix(`scaleLook${layer}`, 1, size, null),
        matrix(`scaleInner${layer}`, 1, size, null),
      ]);
      return [
        matrix("words", words, size, 0.05),
        matrix("places", plan.places, size, 0.02),
        ...layers.flat(),
        matrix("scaleOut", 1, size, null),
      ];
    }
  }
}

export const countNumbers = (plan: NetPlan): number =>
  listMatrices(plan).reduce((sum, { rows, columns }) => sum + rows * columns, 0);

/** Finds the matrices in the long list of all numbers. */
function splitNumbers(plan: NetPlan, numbers: Float32Array): (name: string) => Float32Array {
  const parts = new Map<string, Float32Array>();
  let from = 0;
  for (const { name, rows, columns } of listMatrices(plan)) {
    parts.set(name, numbers.subarray(from, from + rows * columns));
    from += rows * columns;
  }
  if (from !== numbers.length) {
    throw new RangeError(`A net of ${from} numbers got ${numbers.length}`);
  }
  return (name) => {
    const part = parts.get(name);
    if (!part) throw new RangeError(`No matrix with the name ${name}`);
    return part;
  };
}

/** Reads a text word by word. Each reader has a memory of its own, the numbers are shared. */
interface Reader {
  /** Takes in a word. Everything before `place` must have been read, what came after it is forgotten. */
  readonly read: (word: number, place: number) => void;
  /** A score for every word that could follow the last one read. Valid until the next call. */
  readonly score: () => Float32Array;
}

/** A machine that reads a text and says what could come next. */
export interface Machine {
  readonly info: MachineInfo;
  readonly words: readonly string[];
  /** With `afterLayer` the answer is read before the calculation has reached its end. */
  readonly createReader: (afterLayer?: number) => Reader;
}

/** Turns scores into shares that add up to 1. */
export function toShares(
  scores: Float32Array,
  shares: Float32Array = new Float32Array(scores.length),
  temperature = 1,
): Float32Array {
  let highest = -Infinity;
  for (const score of scores) if (score > highest) highest = score;
  let sum = 0;
  for (let index = 0; index < scores.length; index += 1) {
    const share = Math.exp(((scores[index] ?? 0) - highest) / temperature);
    shares[index] = share;
    sum += share;
  }
  for (let index = 0; index < shares.length; index += 1) {
    shares[index] = (shares[index] ?? 0) / sum;
  }
  return shares;
}

/* The loops below run many million times for a single tree. They read typed arrays only inside their
 * bounds, and `?? 0` satisfies the compiler without costing anything measurable. */

/** `out` = the list `row` (at `rowAt`) times a matrix. Four rows at once are twice as fast as one. */
function multiply(
  row: Float32Array,
  rowAt: number,
  matrix: Float32Array,
  rows: number,
  columns: number,
  out: Float32Array,
): void {
  for (let j = 0; j < columns; j += 1) out[j] = 0;
  let i = 0;
  for (; i + 3 < rows; i += 4) {
    const a = row[rowAt + i] ?? 0;
    const b = row[rowAt + i + 1] ?? 0;
    const c = row[rowAt + i + 2] ?? 0;
    const d = row[rowAt + i + 3] ?? 0;
    const first = i * columns;
    const second = first + columns;
    const third = second + columns;
    const fourth = third + columns;
    for (let j = 0; j < columns; j += 1) {
      out[j] =
        (out[j] ?? 0) +
        a * (matrix[first + j] ?? 0) +
        b * (matrix[second + j] ?? 0) +
        c * (matrix[third + j] ?? 0) +
        d * (matrix[fourth + j] ?? 0);
    }
  }
  for (; i < rows; i += 1) {
    const a = row[rowAt + i] ?? 0;
    const first = i * columns;
    for (let j = 0; j < columns; j += 1) out[j] = (out[j] ?? 0) + a * (matrix[first + j] ?? 0);
  }
}

/** How well `row` fits to every word: the same lists that stand for the words also judge them. */
function fitWords(row: Float32Array, words: Float32Array, scores: Float32Array): void {
  const size = row.length;
  for (let word = 0; word < scores.length; word += 1) {
    const from = word * size;
    let sum = 0;
    for (let j = 0; j < size; j += 1) sum += (row[j] ?? 0) * (words[from + j] ?? 0);
    scores[word] = sum;
  }
}

/** Brings the row at `rowAt` to a common length and stretches it by `scale`. */
function normalize(row: Float32Array, rowAt: number, scale: Float32Array, out: Float32Array): void {
  const size = out.length;
  let sum = 0;
  for (let j = 0; j < size; j += 1) sum += (row[rowAt + j] ?? 0) ** 2;
  const factor = 1 / Math.sqrt(sum / size + 1e-6);
  for (let j = 0; j < size; j += 1) out[j] = (row[rowAt + j] ?? 0) * factor * (scale[j] ?? 0);
}

const squash = (value: number): number => 1 / (1 + Math.exp(-value));

type PlanOf<Kind extends NetPlan["kind"]> = Extract<NetPlan, { kind: Kind }>;

/** 2003: a net that only sees the last few words. */
class WindowReader implements Reader {
  private readonly plan: PlanOf<"window">;
  private readonly words: Float32Array;
  private readonly inner: Float32Array;
  private readonly innerShift: Float32Array;
  private readonly back: Float32Array;
  private readonly past: Int32Array;
  private readonly seen: Float32Array;
  private readonly state: Float32Array;
  private readonly row: Float32Array;
  private readonly scores: Float32Array;
  private place = 0;

  constructor(plan: PlanOf<"window">, find: (name: string) => Float32Array, longest: number) {
    this.plan = plan;
    this.words = find("words");
    this.inner = find("inner");
    this.innerShift = find("innerShift");
    this.back = find("back");
    this.past = new Int32Array(longest);
    this.seen = new Float32Array(plan.size * plan.window);
    this.state = new Float32Array(plan.inner);
    this.row = new Float32Array(plan.size);
    this.scores = new Float32Array(plan.words);
  }

  read(word: number, place: number): void {
    this.past[place] = word;
    this.place = place;
  }

  score(): Float32Array {
    const { size, window, inner } = this.plan;
    for (let index = 0; index < window; index += 1) {
      // Before the text stands the sign for its start, which has the number 0.
      const word = this.past[this.place - window + 1 + index] ?? 0;
      this.seen.set(this.words.subarray(word * size, (word + 1) * size), index * size);
    }
    multiply(this.seen, 0, this.inner, size * window, inner, this.state);
    for (let j = 0; j < inner; j += 1) {
      this.state[j] = Math.tanh((this.state[j] ?? 0) + (this.innerShift[j] ?? 0));
    }
    multiply(this.state, 0, this.back, inner, size, this.row);
    fitWords(this.row, this.words, this.scores);
    return this.scores;
  }
}

/** 2014: a net that takes notes. Everything it knows has to fit into a list of fixed length. */
class MemoryReader implements Reader {
  private readonly plan: PlanOf<"memory">;
  private readonly words: Float32Array;
  private readonly fromWord: Float32Array;
  private readonly fromMemory: Float32Array;
  private readonly shift: Float32Array;
  private readonly back: Float32Array;
  /** The notes after every place, so that a reader can go back. In front stands the empty note. */
  private readonly notes: Float32Array;
  private readonly shown: Float32Array;
  private readonly gates: Float32Array;
  private readonly gatesOfMemory: Float32Array;
  private readonly row: Float32Array;
  private readonly scores: Float32Array;
  private place = 0;

  constructor(plan: PlanOf<"memory">, find: (name: string) => Float32Array, longest: number) {
    this.plan = plan;
    this.words = find("words");
    this.fromWord = find("fromWord");
    this.fromMemory = find("fromMemory");
    this.shift = find("shift");
    this.back = find("back");
    this.notes = new Float32Array((longest + 1) * plan.inner);
    this.shown = new Float32Array((longest + 1) * plan.inner);
    this.gates = new Float32Array(4 * plan.inner);
    this.gatesOfMemory = new Float32Array(4 * plan.inner);
    this.row = new Float32Array(plan.size);
    this.scores = new Float32Array(plan.words);
  }

  read(word: number, place: number): void {
    const { size, inner } = this.plan;
    const { gates, gatesOfMemory, shift, notes, shown } = this;
    const before = place * inner;
    const now = before + inner;
    multiply(this.words, word * size, this.fromWord, size, 4 * inner, gates);
    multiply(shown, before, this.fromMemory, inner, 4 * inner, gatesOfMemory);
    for (let j = 0; j < 4 * inner; j += 1) {
      gates[j] = (gates[j] ?? 0) + (gatesOfMemory[j] ?? 0) + (shift[j] ?? 0);
    }
    for (let j = 0; j < inner; j += 1) {
      const takeIn = squash(gates[j] ?? 0);
      const keep = squash(gates[inner + j] ?? 0);
      const show = squash(gates[2 * inner + j] ?? 0);
      const fresh = Math.tanh(gates[3 * inner + j] ?? 0);
      const note = keep * (notes[before + j] ?? 0) + takeIn * fresh;
      notes[now + j] = note;
      shown[now + j] = show * Math.tanh(note);
    }
    this.place = place;
  }

  score(): Float32Array {
    const { size, inner } = this.plan;
    multiply(this.shown, (this.place + 1) * inner, this.back, inner, size, this.row);
    fitWords(this.row, this.words, this.scores);
    return this.scores;
  }
}

/** How much each look loses per word of distance. The last one sees far words as well as near ones. */
export const FADING: readonly number[] = [1, 0.25, 0.05, 0];

interface Layer {
  readonly query: Float32Array;
  readonly key: Float32Array;
  readonly value: Float32Array;
  readonly found: Float32Array;
  readonly inner: Float32Array;
  readonly innerShift: Float32Array;
  readonly back: Float32Array;
  readonly scaleLook: Float32Array;
  readonly scaleInner: Float32Array;
  /** What every place asks for, offers and hands over. */
  readonly queries: Float32Array;
  readonly keys: Float32Array;
  readonly values: Float32Array;
}

/** 2017: a net that looks back at every earlier word, layer after layer. */
export class TransformerReader implements Reader {
  /** One list per look, first layer first: how much the last word read looks at every place. */
  readonly attention: readonly Float32Array[];
  private readonly plan: PlanOf<"transformer">;
  private readonly depth: number;
  private readonly words: Float32Array;
  private readonly places: Float32Array;
  private readonly scaleOut: Float32Array;
  private readonly layers: readonly Layer[];
  private readonly states: Float32Array;
  private readonly row: Float32Array;
  private readonly gathered: Float32Array;
  private readonly change: Float32Array;
  private readonly inner: Float32Array;
  private readonly scores: Float32Array;
  private place = 0;

  constructor(
    plan: PlanOf<"transformer">,
    find: (name: string) => Float32Array,
    afterLayer: number = plan.layers,
  ) {
    const { size, places } = plan;
    this.plan = plan;
    this.depth = afterLayer;
    this.words = find("words");
    this.places = find("places");
    this.scaleOut = find("scaleOut");
    this.layers = Array.from({ length: plan.layers }, (_, layer) => ({
      query: find(`query${layer}`),
      key: find(`key${layer}`),
      value: find(`value${layer}`),
      found: find(`found${layer}`),
      inner: find(`inner${layer}`),
      innerShift: find(`innerShift${layer}`),
      back: find(`back${layer}`),
      scaleLook: find(`scaleLook${layer}`),
      scaleInner: find(`scaleInner${layer}`),
      queries: new Float32Array(places * size),
      keys: new Float32Array(places * size),
      values: new Float32Array(places * size),
    }));
    this.attention = Array.from(
      { length: plan.layers * plan.heads },
      () => new Float32Array(places),
    );
    this.states = new Float32Array(places * size);
    this.row = new Float32Array(size);
    this.gathered = new Float32Array(size);
    this.change = new Float32Array(size);
    this.inner = new Float32Array(plan.inner);
    this.scores = new Float32Array(plan.words);
  }

  read(word: number, place: number): void {
    this.begin(word, place);
    for (let layer = 0; layer < this.depth; layer += 1) {
      this.prepare(layer, place);
      this.look(layer, place, place + 1);
    }
    this.place = place;
  }

  /**
   * Reads a whole text at once, every place looks at all others. It pauses after every place, and
   * afterwards `scoreAt` knows what could stand there.
   */
  *readAll(text: ArrayLike<number>): Generator<null, void> {
    for (let place = 0; place < text.length; place += 1) this.begin(text[place] ?? 0, place);
    for (let layer = 0; layer < this.depth; layer += 1) {
      for (let place = 0; place < text.length; place += 1) this.prepare(layer, place);
      for (let place = 0; place < text.length; place += 1) {
        this.look(layer, place, text.length);
        yield null;
      }
    }
  }

  score(): Float32Array {
    return this.scoreAt(this.place);
  }

  scoreAt(place: number): Float32Array {
    normalize(this.states, place * this.plan.size, this.scaleOut, this.row);
    fitWords(this.row, this.words, this.scores);
    return this.scores;
  }

  private begin(word: number, place: number): void {
    const { size } = this.plan;
    for (let j = 0; j < size; j += 1) {
      this.states[place * size + j] =
        (this.words[word * size + j] ?? 0) + (this.places[place * size + j] ?? 0);
    }
  }

  /** Writes down what this place asks for and what it offers to others. */
  private prepare(index: number, place: number): void {
    const { size } = this.plan;
    const layer = takeAt(this.layers, index);
    const at = place * size;
    normalize(this.states, at, layer.scaleLook, this.row);
    multiply(this.row, 0, layer.query, size, size, this.change);
    layer.queries.set(this.change, at);
    multiply(this.row, 0, layer.key, size, size, this.change);
    layer.keys.set(this.change, at);
    multiply(this.row, 0, layer.value, size, size, this.change);
    layer.values.set(this.change, at);
  }

  /** Looks at the first `count` places, gathers what fits, and thinks about it. */
  private look(index: number, place: number, count: number): void {
    const { size, heads, inner } = this.plan;
    const { states, gathered, change } = this;
    const layer = takeAt(this.layers, index);
    const { queries, keys, values, innerShift } = layer;
    const at = place * size;
    const width = size / heads;
    const damping = 1 / Math.sqrt(width);
    gathered.fill(0);
    for (let head = 0; head < heads; head += 1) {
      const weights = takeAt(this.attention, index * heads + head);
      const fading = FADING[head % FADING.length] ?? 0;
      const offset = head * width;
      let highest = -Infinity;
      for (let other = 0; other < count; other += 1) {
        const from = other * size + offset;
        let sum = 0;
        for (let j = 0; j < width; j += 1) {
          sum += (queries[at + offset + j] ?? 0) * (keys[from + j] ?? 0);
        }
        const fit = sum * damping - fading * Math.abs(place - other);
        weights[other] = fit;
        if (fit > highest) highest = fit;
      }
      let total = 0;
      for (let other = 0; other < count; other += 1) {
        const weight = Math.exp((weights[other] ?? 0) - highest);
        weights[other] = weight;
        total += weight;
      }
      for (let other = 0; other < count; other += 1) {
        const weight = (weights[other] ?? 0) / total;
        weights[other] = weight;
        // Far below anything that a number of four bytes could still tell apart.
        if (weight < 1e-7) continue;
        const from = other * size + offset;
        for (let j = 0; j < width; j += 1) {
          gathered[offset + j] = (gathered[offset + j] ?? 0) + weight * (values[from + j] ?? 0);
        }
      }
    }
    multiply(gathered, 0, layer.found, size, size, change);
    for (let j = 0; j < size; j += 1) states[at + j] = (states[at + j] ?? 0) + (change[j] ?? 0);
    normalize(states, at, layer.scaleInner, this.row);
    multiply(this.row, 0, layer.inner, size, inner, this.inner);
    for (let j = 0; j < inner; j += 1) {
      this.inner[j] = Math.max(0, (this.inner[j] ?? 0) + (innerShift[j] ?? 0));
    }
    multiply(this.inner, 0, layer.back, inner, size, change);
    for (let j = 0; j < size; j += 1) states[at + j] = (states[at + j] ?? 0) + (change[j] ?? 0);
  }
}

const getVocabulary = ({ vocabulary }: MachineInfo): readonly string[] =>
  vocabulary === "riddle" ? RIDDLE_WORDS : WORDS;

/** Builds a net from its numbers. */
export function createNet(id: NetId, numbers: Float32Array): Machine {
  const plan: NetPlan = NET_PLANS[id];
  const info = MACHINES[id];
  const find = splitNumbers(plan, numbers);
  return {
    info,
    words: getVocabulary(info),
    createReader: (afterLayer) => {
      switch (plan.kind) {
        case "window":
          return new WindowReader(plan, find, info.longest);
        case "memory":
          return new MemoryReader(plan, find, info.longest);
        case "transformer":
          return new TransformerReader(plan, find, afterLayer);
      }
    },
  };
}

/**
 * The numbers of the words of a text. Every story begins with its sign, which is set here if the text
 * leaves it out. Throws if the machine does not know a word or the text is too long for it.
 */
export function encode({ info, words }: Machine, text: readonly string[]): number[] {
  const complete = text[0] === START ? text : [START, ...text];
  if (complete.length > info.longest) {
    throw new RangeError(`${info.id} reads at most ${info.longest} words`);
  }
  return complete.map((word) => {
    const number = words.indexOf(word);
    if (number < 0) throw new RangeError(`${info.id} does not know "${word}"`);
    return number;
  });
}
