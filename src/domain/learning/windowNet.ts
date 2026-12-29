import { createRandom, drawNormal } from "../../lib/random";
import { RETINA, RETINA_PITCH, RETINA_SIZE, type Digits } from "./digits";
import {
  ANSWER_COUNT,
  NEAREST_ANSWER,
  WINDOW_COUNT,
  WINDOW_NEIGHBOURS,
  WIRE_PRICES,
} from "./glassBall";

/**
 * The network of the glass ball: 301 places of a picture, 150 windows, 10 answers. A window adds up
 * the picture through its pattern and gives light if the sum is above zero, the answers add up the
 * light that comes along their wires.
 *
 * All its numbers lie in one row, so that they can be kept, sent and drawn as they are: first the
 * patterns, place by place with 150 windows each, because then a dark place of a picture can be
 * skipped as a whole. Then the threshold of every window, the wires, answer by answer with 150
 * windows each, and the threshold of every answer.
 */
export const PATTERNS_START = 0;
export const THRESHOLDS_START = RETINA_SIZE * WINDOW_COUNT;
export const WIRES_START = THRESHOLDS_START + WINDOW_COUNT;
export const LEVELS_START = WIRES_START + ANSWER_COUNT * WINDOW_COUNT;
export const NUMBER_COUNT = LEVELS_START + ANSWER_COUNT;

/** Thinner wires carry next to nothing. A window without a thicker one speaks for no digit. */
export const THIN_WIRE = 0.02;

export interface DigitAnswer {
  /** The digit with the largest share. */
  readonly digit: number;
  /** How sure the network is of each digit. Together 1. */
  readonly shares: Float32Array;
  /** What each window passes on, 0 if it stays dark. */
  readonly light: Float32Array;
}

export interface TestResult {
  /** Of all pictures of a digit, the share that the network recognises, from 0 to 1. */
  readonly rates: Float32Array;
  /** The same for all pictures together. */
  readonly all: number;
  /** The answer that comes most often, whether right or wrong, and its share. */
  readonly sameDigit: number;
  readonly sameShare: number;
}

const NEVER: ReadonlySet<number> = new Set();

/**
 * Fills `light` and `shares` and says which answer is the brightest. `allowed` is a rule of the
 * training only: a window stays dark if at least so many of its neighbours are stronger.
 */
function look(
  numbers: Float32Array,
  pictures: Float32Array,
  start: number,
  light: Float32Array,
  shares: Float32Array,
  switchedOff: ReadonlySet<number>,
  sums: Float32Array | null = null,
  allowed = 6,
): number {
  for (let window = 0; window < WINDOW_COUNT; window += 1) {
    light[window] = numbers[THRESHOLDS_START + window] ?? 0;
  }
  for (let place = 0; place < RETINA_SIZE; place += 1) {
    const brightness = pictures[start + place] ?? 0;
    if (brightness === 0) continue;
    const row = place * WINDOW_COUNT;
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      light[window] = (light[window] ?? 0) + brightness * (numbers[row + window] ?? 0);
    }
  }
  for (let window = 0; window < WINDOW_COUNT; window += 1) {
    if ((light[window] ?? 0) < 0) light[window] = 0;
  }
  for (const window of switchedOff) light[window] = 0;
  if (sums) {
    sums.set(light);
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      const own = sums[window] ?? 0;
      if (own === 0) continue;
      let stronger = 0;
      for (const neighbour of WINDOW_NEIGHBOURS[window] ?? []) {
        if ((sums[neighbour] ?? 0) > own) stronger += 1;
      }
      if (stronger >= allowed) light[window] = 0;
    }
  }

  let digit = 0;
  let highest = -Infinity;
  for (let answer = 0; answer < ANSWER_COUNT; answer += 1) {
    const row = WIRES_START + answer * WINDOW_COUNT;
    let sum = numbers[LEVELS_START + answer] ?? 0;
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      sum += (numbers[row + window] ?? 0) * (light[window] ?? 0);
    }
    shares[answer] = sum;
    const rounded = shares[answer] ?? 0;
    if (rounded > highest) {
      highest = rounded;
      digit = answer;
    }
  }
  let whole = 0;
  for (let answer = 0; answer < ANSWER_COUNT; answer += 1) {
    // Measured from the highest one, because a power of a large number would be endless.
    const share = Math.exp((shares[answer] ?? 0) - highest);
    shares[answer] = share;
    whole += share;
  }
  for (let answer = 0; answer < ANSWER_COUNT; answer += 1) {
    shares[answer] = (shares[answer] ?? 0) / whole;
  }
  return digit;
}

/** Shows one picture to a network, given as its row of numbers. */
export function readDigit(
  numbers: Float32Array,
  picture: Float32Array,
  switchedOff: ReadonlySet<number> = NEVER,
): DigitAnswer {
  const light = new Float32Array(WINDOW_COUNT);
  const shares = new Float32Array(ANSWER_COUNT);
  const digit = look(numbers, picture, 0, light, shares, switchedOff);
  return { digit, shares, light };
}

/** What the network says to each of many pictures. */
export function readDigits(
  numbers: Float32Array,
  { pictures, count }: Digits,
  switchedOff: ReadonlySet<number> = NEVER,
): Uint8Array {
  const light = new Float32Array(WINDOW_COUNT);
  const shares = new Float32Array(ANSWER_COUNT);
  return Uint8Array.from({ length: count }, (_, index) =>
    look(numbers, pictures, index * RETINA_SIZE, light, shares, switchedOff),
  );
}

/** How well a network recognises pictures. Meant for pictures that it has never seen. */
export function testNumbers(
  numbers: Float32Array,
  digits: Digits,
  switchedOff: ReadonlySet<number> = NEVER,
): TestResult {
  const [asked, right, said] = [new Uint32Array(10), new Uint32Array(10), new Uint32Array(10)];
  readDigits(numbers, digits, switchedOff).forEach((digit, index) => {
    const answer = digits.answers[index] ?? 0;
    asked[answer] = (asked[answer] ?? 0) + 1;
    said[digit] = (said[digit] ?? 0) + 1;
    if (digit === answer) right[answer] = (right[answer] ?? 0) + 1;
  });
  const most = Math.max(...said);
  return {
    rates: Float32Array.from(right, (hits, digit) => hits / Math.max(1, asked[digit] ?? 0)),
    all: right.reduce((sum, hits) => sum + hits, 0) / Math.max(1, digits.count),
    sameDigit: said.indexOf(most),
    sameShare: most / Math.max(1, digits.count),
  };
}

/** The windows with a wire to a digit that carries something. */
export function findWindowsOf(numbers: Float32Array, digit: number): ReadonlySet<number> {
  const row = WIRES_START + digit * WINDOW_COUNT;
  const windows = Array.from({ length: WINDOW_COUNT }, (_, window) => window);
  return new Set(windows.filter((window) => (numbers[row + window] ?? 0) > THIN_WIRE));
}

/** The digit that a window speaks for most, `null` if none of its wires carries anything. */
export function findStrongestWire(numbers: Float32Array, window: number): number | null {
  let strongest: number | null = null;
  let most = THIN_WIRE;
  for (let answer = 0; answer < ANSWER_COUNT; answer += 1) {
    const wire = numbers[WIRES_START + answer * WINDOW_COUNT + window] ?? 0;
    if (wire <= most) continue;
    most = wire;
    strongest = answer;
  }
  return strongest;
}

/**
 * Goes back from the answer to one picture and adds to `slopes`, a row like the numbers, how quickly
 * the error grows with each of them. `share` is the part of this picture in the whole lesson.
 * `light` and `shares` are what `look` found out. Leaves in `blame` how much each window has
 * contributed to the error.
 */
export function addSlopes(
  numbers: Float32Array,
  slopes: Float32Array,
  pictures: Float32Array,
  start: number,
  digit: number,
  { light, shares }: Pick<DigitAnswer, "light" | "shares">,
  blame: Float32Array,
  share = 1,
): void {
  blame.fill(0);
  for (let answer = 0; answer < ANSWER_COUNT; answer += 1) {
    const miss = ((shares[answer] ?? 0) - (answer === digit ? 1 : 0)) * share;
    slopes[LEVELS_START + answer] = (slopes[LEVELS_START + answer] ?? 0) + miss;
    const row = WIRES_START + answer * WINDOW_COUNT;
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      slopes[row + window] = (slopes[row + window] ?? 0) + miss * (light[window] ?? 0);
      blame[window] = (blame[window] ?? 0) + miss * (numbers[row + window] ?? 0);
    }
  }
  for (let window = 0; window < WINDOW_COUNT; window += 1) {
    // A dark window has changed nothing, so it has nothing to learn.
    if (light[window] === 0) blame[window] = 0;
    const place = THRESHOLDS_START + window;
    slopes[place] = (slopes[place] ?? 0) + (blame[window] ?? 0);
  }
  for (let place = 0; place < RETINA_SIZE; place += 1) {
    const brightness = pictures[start + place] ?? 0;
    if (brightness === 0) continue;
    const row = place * WINDOW_COUNT;
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      slopes[row + window] = (slopes[row + window] ?? 0) + brightness * (blame[window] ?? 0);
    }
  }
}

/** How far a number moves in one step, before and at the end of the training. */
const RATE = 0.004;
const LAST_RATE = 0.05;
const SLOWING_SHARE = 0.35;
/** How long the training remembers its former slopes, and their size. */
const MEMORY = 0.9;
const SIZE_MEMORY = 0.99;
const TINY = 1e-7;

/** From which share of the training on how many stronger neighbours silence a window. */
const RIVALS: readonly (readonly [from: number, allowed: number])[] = [
  [0.6, 2],
  [0.45, 3],
  [0.3, 4],
  [0, 6],
];
/** From then on neighbours leave each other alone, and the network is an ordinary one. */
const RULE_END = 0.7;

/** How strongly every number of a pattern is drawn towards nothing and towards its neighbours. */
const DECAY = 0.2;
const SMOOTHING = 10;
const LEAST_SMOOTHING = 0.1;
const THINNING = 0.01;
/** A window that lights up for fewer pictures than that gets help. */
const HUNGER = 0.02;
const HUNGER_MEMORY = 0.95;
const HELP = 2;
const HELPING_WIRE = 0.05;

/** For every place of the retina the places around it, at most six. */
const PLACE_NEIGHBOURS: readonly Uint16Array[] = RETINA.map(([x, y], place) =>
  Uint16Array.from(
    RETINA.flatMap(([otherX, otherY], other) =>
      other !== place && Math.hypot(otherX - x, otherY - y) < RETINA_PITCH * 1.1 ? [other] : [],
    ),
  ),
);
const NEIGHBOUR_SUM = PLACE_NEIGHBOURS.reduce((sum, { length }) => sum + length, 0);

const pullToZero = (value: number, way: number) => value - Math.min(way, Math.max(-way, value));

/**
 * The training. Besides the correction of the error it has four rules that only make the ball
 * readable: patterns get smooth, long wires cost extra, wires never pull back, and up to 70 % of the
 * training neighbours hold each other down, so that they look for different things. An answer never
 * uses any of these rules.
 */
export class WindowNet {
  readonly numbers = new Float32Array(NUMBER_COUNT);
  private readonly steps: number;
  private readonly batch: number;
  private readonly random: () => number;
  private readonly slopes = new Float32Array(NUMBER_COUNT);
  private readonly drift = new Float32Array(NUMBER_COUNT);
  private readonly spread = new Float32Array(NUMBER_COUNT);
  private readonly smoothed = new Float32Array(THRESHOLDS_START);
  private readonly light = new Float32Array(WINDOW_COUNT);
  private readonly sums = new Float32Array(WINDOW_COUNT);
  private readonly blame = new Float32Array(WINDOW_COUNT);
  private readonly shares = new Float32Array(ANSWER_COUNT);
  /** For how many pictures of this step, and usually, each window lights up. */
  private readonly uses = new Uint16Array(WINDOW_COUNT);
  private readonly habit = new Float32Array(WINDOW_COUNT).fill(0.1);
  private step = 0;
  private operations = 0;

  constructor({ seed, steps, batch }: WindowNetOptions) {
    this.steps = steps;
    this.batch = batch;
    this.random = createRandom(seed + 1);
    const chance = createRandom(seed);
    const width = 0.6 * 1.6 * Math.sqrt(2 / RETINA_SIZE);
    for (let index = 0; index < THRESHOLDS_START; index += 1) {
      this.numbers[index] = drawNormal(chance) * width;
    }
    this.numbers.fill(0.1, THRESHOLDS_START, WIRES_START);
    const strength = 1.5 * 1.2 * Math.sqrt(1 / WINDOW_COUNT);
    for (let index = WIRES_START; index < LEVELS_START; index += 1) {
      this.numbers[index] = Math.abs(drawNormal(chance)) * strength;
    }
  }

  /** One step with `batch` examples. Returns how surprised the network was by the right answers. */
  train({ pictures, answers, count }: Digits): number {
    const done = this.step / this.steps;
    const allowed = RIVALS.find(([from]) => done >= from)?.[1] ?? 6;
    const rate = RATE * (LAST_RATE + (1 - LAST_RATE) * Math.min(1, (1 - done) / SLOWING_SHARE));
    this.step += 1;
    this.slopes.fill(0);
    this.uses.fill(0);
    let surprise = 0;
    for (let example = 0; example < this.batch; example += 1) {
      const index = Math.floor(this.random() * count);
      const start = index * RETINA_SIZE;
      const digit = answers[index] ?? 0;
      const rivals = done < RULE_END ? this.sums : null;
      look(this.numbers, pictures, start, this.light, this.shares, NEVER, rivals, allowed);
      surprise -= Math.log((this.shares[digit] ?? 0) + 1e-9);
      addSlopes(
        this.numbers,
        this.slopes,
        pictures,
        start,
        digit,
        { light: this.light, shares: this.shares },
        this.blame,
        1 / this.batch,
      );
      for (let window = 0; window < WINDOW_COUNT; window += 1) {
        if ((this.light[window] ?? 0) > 0) this.uses[window] = (this.uses[window] ?? 0) + 1;
      }
      this.countExample(pictures, start);
    }
    this.correct(rate);
    this.helpHungryWindows(rate);
    this.tidyPatterns(rate, SMOOTHING * Math.max(LEAST_SMOOTHING, 1 - done));
    this.chargeWires(rate);
    return surprise / this.batch;
  }

  answer(picture: Float32Array, switchedOff: ReadonlySet<number> = NEVER): DigitAnswer {
    return readDigit(this.numbers, picture, switchedOff);
  }

  /**
   * How much the training has calculated so far: every plus, minus, times, division and root that
   * the numbers of the network, their slopes and the four rules need. Comparing and counting are not
   * calculating.
   */
  countOperations(): number {
    return this.operations;
  }

  private countExample(pictures: Float32Array, start: number): void {
    let bright = 0;
    for (let place = 0; place < RETINA_SIZE; place += 1) {
      if (pictures[start + place] !== 0) bright += 1;
    }
    const patterns = 2 * bright * WINDOW_COUNT;
    const wires = 2 * ANSWER_COUNT * WINDOW_COUNT;
    // There: patterns, wires and three for the share of each answer. Back: the miss of each answer
    // with its part in the lesson, the slopes of wires and thresholds, the blame, the patterns.
    this.operations += patterns + wires + 3 * ANSWER_COUNT;
    this.operations += 3 * ANSWER_COUNT + 2 * wires + WINDOW_COUNT + patterns;
  }

  /** Moves every number against its slope, after Adam (Kingma and Ba, 2014). */
  private correct(rate: number): void {
    const { numbers, slopes, drift, spread } = this;
    const driftShare = 1 - MEMORY ** this.step;
    const spreadShare = 1 - SIZE_MEMORY ** this.step;
    for (let index = 0; index < NUMBER_COUNT; index += 1) {
      const slope = slopes[index] ?? 0;
      const mean = MEMORY * (drift[index] ?? 0) + (1 - MEMORY) * slope;
      const size = SIZE_MEMORY * (spread[index] ?? 0) + (1 - SIZE_MEMORY) * slope * slope;
      drift[index] = mean;
      spread[index] = size;
      const way = (rate * (mean / driftShare)) / (Math.sqrt(size / spreadShare) + TINY);
      numbers[index] = (numbers[index] ?? 0) - way;
    }
    this.operations += 14 * NUMBER_COUNT;
  }

  private helpHungryWindows(rate: number): void {
    const { numbers, habit, uses } = this;
    for (let window = 0; window < WINDOW_COUNT; window += 1) {
      const now = (uses[window] ?? 0) / this.batch;
      const usual = HUNGER_MEMORY * (habit[window] ?? 0) + (1 - HUNGER_MEMORY) * now;
      habit[window] = usual;
      if (usual >= HUNGER) continue;
      const threshold = THRESHOLDS_START + window;
      numbers[threshold] = (numbers[threshold] ?? 0) + rate * HELP;
      this.operations += 2;
      const wire = WIRES_START + (NEAREST_ANSWER[window] ?? 0) * WINDOW_COUNT + window;
      numbers[wire] = Math.max(HELPING_WIRE, numbers[wire] ?? 0);
    }
    this.operations += 4 * WINDOW_COUNT;
  }

  private tidyPatterns(rate: number, smoothing: number): void {
    const { numbers, smoothed } = this;
    const rest = 1 - rate * DECAY;
    for (let index = 0; index < THRESHOLDS_START; index += 1) {
      numbers[index] = (numbers[index] ?? 0) * rest;
    }
    const pull = rate * smoothing;
    const thinning = rate * THINNING;
    for (let place = 0; place < RETINA_SIZE; place += 1) {
      const neighbours = PLACE_NEIGHBOURS[place] ?? [];
      const row = place * WINDOW_COUNT;
      for (let window = 0; window < WINDOW_COUNT; window += 1) {
        const own = numbers[row + window] ?? 0;
        let sum = 0;
        for (const neighbour of neighbours) {
          sum += numbers[neighbour * WINDOW_COUNT + window] ?? 0;
        }
        // Beyond the edge of a window there is nothing, so six is right there too.
        smoothed[row + window] = own + pull * (sum / 6 - own);
      }
    }
    for (let index = 0; index < THRESHOLDS_START; index += 1) {
      numbers[index] = pullToZero(smoothed[index] ?? 0, thinning);
    }
    // Decay, the mean of the neighbours with the pull towards it, and thinning.
    this.operations += (1 + 4 + 1) * THRESHOLDS_START + NEIGHBOUR_SUM * WINDOW_COUNT;
  }

  private chargeWires(rate: number): void {
    const { numbers } = this;
    for (let wire = 0; wire < WIRE_PRICES.length; wire += 1) {
      const strength = Math.max(0, numbers[WIRES_START + wire] ?? 0);
      numbers[WIRES_START + wire] = pullToZero(strength, rate * (WIRE_PRICES[wire] ?? 0));
    }
    this.operations += 2 * WIRE_PRICES.length;
  }
}

export interface WindowNetOptions {
  readonly seed: number;
  /** The whole length of the training. Rates and rules depend on how much of it is over. */
  readonly steps: number;
  readonly batch: number;
}
