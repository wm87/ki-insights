import { describe, expect, it } from "vitest";
import { createDigits, RETINA, RETINA_PITCH, RETINA_SIZE, type Digits } from "./digits";
import {
  ANSWER_COUNT,
  NEAREST_ANSWER,
  WINDOW_COUNT,
  WINDOW_NEIGHBOURS,
  WIRE_PRICES,
} from "./glassBall";
import {
  addSlopes,
  findStrongestWire,
  findWindowsOf,
  LEVELS_START,
  NUMBER_COUNT,
  readDigit,
  testNumbers,
  THRESHOLDS_START,
  WindowNet,
  WIRES_START,
} from "./windowNet";

const getPicture = ({ pictures }: Digits, index: number) =>
  pictures.subarray(index * RETINA_SIZE, (index + 1) * RETINA_SIZE);

function teach(options: { seed: number; steps: number; batch: number }, examples: Digits) {
  const net = new WindowNet(options);
  for (let step = 0; step < options.steps; step += 1) net.train(examples);
  return net;
}

const known = createDigits(6000, 1);
const fresh = createDigits(2000, 99);
const net = teach({ seed: 7, steps: 900, batch: 32 }, known);

describe("the trained network", () => {
  it("consists of 46,810 numbers", () => {
    expect(NUMBER_COUNT).toBe(46_810);
    expect(net.numbers).toHaveLength(NUMBER_COUNT);
  });

  it("recognises at least 96 of 100 new digits without any rule between neighbours", () => {
    expect(testNumbers(net.numbers, fresh).all).toBeGreaterThanOrEqual(0.96);
  });

  it("is the same as when a visitor asks it", () => {
    const { answers, count } = fresh;
    let right = 0;
    for (let index = 0; index < count; index += 1) {
      if (net.answer(getPicture(fresh, index)).digit === answers[index]) right += 1;
    }
    expect(right / count).toBeCloseTo(testNumbers(net.numbers, fresh).all, 9);
  });

  it("loses the three, and only the three, without the windows of the three", () => {
    const windows = findWindowsOf(net.numbers, 3);
    expect(windows.size).toBeGreaterThan(5);
    expect(windows.size).toBeLessThan(30);
    testNumbers(net.numbers, fresh, windows).rates.forEach((rate, digit) => {
      if (digit === 3) expect(rate).toBeLessThan(0.05);
      else expect(rate).toBeGreaterThan(0.93);
    });
  });

  it("gives an answer whose shares are together one", () => {
    const { digit, shares } = net.answer(getPicture(fresh, 5));
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 5);
    expect(shares[digit]).toBe(Math.max(...shares));
  });

  it("has windows that speak for the digit beside which they lie", () => {
    const pairs = Array.from({ length: WINDOW_COUNT }, (_, window) => [
      findStrongestWire(net.numbers, window),
      NEAREST_ANSWER[window],
    ]).filter(([strongest]) => strongest !== null);
    const near = pairs.filter(([strongest, nearest]) => strongest === nearest);
    expect(pairs.length).toBeGreaterThan(60);
    expect(near.length / pairs.length).toBeGreaterThan(0.6);
  });
});

describe("a network that has seen only 20 digits", () => {
  it("knows those by heart and guesses many others wrong", () => {
    const few = createDigits(20, 1);
    const { numbers } = teach({ seed: 7, steps: 250, batch: 20 }, few);
    expect(testNumbers(numbers, few).all).toBeGreaterThan(0.95);
    expect(testNumbers(numbers, fresh).all).toBeLessThan(0.7);
  });
});

describe("going back from an error", () => {
  it("finds the slopes that trying out finds", () => {
    // Halfway through the training many windows are lit and the answers are not yet sure.
    const { numbers } = teach({ seed: 3, steps: 60, batch: 32 }, known);
    // With twice the digits, because the difference of two errors is tiny.
    const exact = Float64Array.from(numbers) as unknown as Float32Array;
    const picture = getPicture(fresh, 13);
    const digit = fresh.answers[13] ?? 0;
    const getError = (row: Float32Array) => {
      const light = new Float64Array(WINDOW_COUNT);
      for (let window = 0; window < WINDOW_COUNT; window += 1) {
        let sum = row[THRESHOLDS_START + window] ?? 0;
        picture.forEach((brightness, place) => {
          sum += brightness * (row[place * WINDOW_COUNT + window] ?? 0);
        });
        light[window] = Math.max(0, sum);
      }
      const sums = Array.from({ length: ANSWER_COUNT }, (_, answer) =>
        light.reduce(
          (sum, value, window) =>
            sum + value * (row[WIRES_START + answer * WINDOW_COUNT + window] ?? 0),
          row[LEVELS_START + answer] ?? 0,
        ),
      );
      const whole = sums.reduce((sum, value) => sum + Math.exp(value), 0);
      return Math.log(whole) - (sums[digit] ?? 0);
    };

    const slopes = new Float64Array(NUMBER_COUNT) as unknown as Float32Array;
    const blame = new Float64Array(WINDOW_COUNT) as unknown as Float32Array;
    addSlopes(exact, slopes, picture, 0, digit, readDigit(exact, picture), blame);
    const steepest = (from: number, to: number, count: number) =>
      Array.from({ length: to - from }, (_, index) => from + index)
        .sort((a, b) => Math.abs(slopes[b] ?? 0) - Math.abs(slopes[a] ?? 0))
        .slice(0, count);
    const places = [
      ...steepest(0, THRESHOLDS_START, 12),
      ...steepest(THRESHOLDS_START, WIRES_START, 6),
      ...steepest(WIRES_START, LEVELS_START, 12),
      ...steepest(LEVELS_START, NUMBER_COUNT, 6),
    ];
    for (const place of places) {
      const before = exact[place] ?? 0;
      const way = 1e-4;
      exact[place] = before + way;
      const above = getError(exact);
      exact[place] = before - way;
      const below = getError(exact);
      exact[place] = before;
      const measured = (above - below) / (2 * way);
      expect(Math.abs((slopes[place] ?? 0) / measured - 1)).toBeLessThan(1e-3);
    }
  });
});

/** The same training once more, written like in a textbook, by somebody who counts every step. */
class CountingNet {
  operations = 0;
  readonly patterns: number[][];
  readonly thresholds: number[];
  readonly wires: number[][];
  readonly levels: number[];

  constructor(numbers: Float32Array) {
    const read = (place: number) => numbers[place] ?? 0;
    const list = (length: number, get: (index: number) => number) =>
      Array.from({ length }, (_, index) => get(index));
    this.patterns = list(WINDOW_COUNT, (window) => window).map((window) =>
      list(RETINA_SIZE, (place) => read(place * WINDOW_COUNT + window)),
    );
    this.thresholds = list(WINDOW_COUNT, (window) => read(THRESHOLDS_START + window));
    this.wires = list(ANSWER_COUNT, (answer) => answer).map((answer) =>
      list(WINDOW_COUNT, (window) => read(WIRES_START + answer * WINDOW_COUNT + window)),
    );
    this.levels = list(ANSWER_COUNT, (answer) => read(LEVELS_START + answer));
  }

  private count(result: number): number {
    this.operations += 1;
    return result;
  }
  private plus = (a: number, b: number) => this.count(a + b);
  private minus = (a: number, b: number) => this.count(a - b);
  private times = (a: number, b: number) => this.count(a * b);
  private over = (a: number, b: number) => this.count(a / b);
  private root = (a: number) => this.count(Math.sqrt(a));

  /** The first step of a training, with these examples. */
  learnFirstStep(pictures: readonly Float32Array[], digits: readonly number[], rate: number) {
    const { plus, minus, times, over, root, patterns, thresholds, wires, levels } = this;
    const createZeros = (rows: number, columns: number) =>
      Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
    const patternSlopes = createZeros(WINDOW_COUNT, RETINA_SIZE);
    const thresholdSlopes = new Array<number>(WINDOW_COUNT).fill(0);
    const wireSlopes = createZeros(ANSWER_COUNT, WINDOW_COUNT);
    const levelSlopes = new Array<number>(ANSWER_COUNT).fill(0);
    const uses = new Array<number>(WINDOW_COUNT).fill(0);

    pictures.forEach((picture, example) => {
      const sums = patterns.map((pattern, window) => {
        let sum = thresholds[window] ?? 0;
        picture.forEach((brightness, place) => {
          if (brightness > 0) sum = plus(sum, times(brightness, pattern[place] ?? 0));
        });
        return Math.max(0, sum);
      });
      const light = sums.map((own, window) => {
        const stronger = (WINDOW_NEIGHBOURS[window] ?? []).filter(
          (other) => (sums[other] ?? 0) > own,
        );
        return stronger.length >= 6 ? 0 : own;
      });
      const answers = wires.map((row, answer) =>
        row.reduce(
          (sum, wire, window) => plus(sum, times(wire, light[window] ?? 0)),
          levels[answer] ?? 0,
        ),
      );
      const highest = Math.max(...answers);
      const powers = answers.map((value) => Math.exp(minus(value, highest)));
      const whole = powers.reduce((sum, value) => plus(sum, value), 0);
      const misses = powers.map((value, answer) =>
        over(minus(over(value, whole), answer === digits[example] ? 1 : 0), pictures.length),
      );
      const blame = new Array<number>(WINDOW_COUNT).fill(0);
      misses.forEach((miss, answer) => {
        levelSlopes[answer] = plus(levelSlopes[answer] ?? 0, miss);
        const row = wireSlopes[answer] ?? [];
        light.forEach((value, window) => {
          row[window] = plus(row[window] ?? 0, times(miss, value));
          blame[window] = plus(blame[window] ?? 0, times(miss, wires[answer]?.[window] ?? 0));
        });
      });
      blame.forEach((sum, window) => {
        const own = (light[window] ?? 0) > 0 ? sum : 0;
        if ((light[window] ?? 0) > 0) uses[window] = (uses[window] ?? 0) + 1;
        thresholdSlopes[window] = plus(thresholdSlopes[window] ?? 0, own);
        const row = patternSlopes[window] ?? [];
        picture.forEach((brightness, place) => {
          if (brightness > 0) row[place] = plus(row[place] ?? 0, times(brightness, own));
        });
      });
    });

    const correct = (values: number[], slopes: readonly number[]) => {
      slopes.forEach((slope, index) => {
        const drift = plus(times(0.9, 0), times(0.1, slope));
        const size = plus(times(0.99, 0), times(times(0.01, slope), slope));
        const way = over(times(rate, over(drift, 0.1)), plus(root(over(size, 0.01)), 1e-7));
        values[index] = minus(values[index] ?? 0, way);
      });
    };
    patterns.forEach((row, window) => {
      correct(row, patternSlopes[window] ?? []);
    });
    correct(thresholds, thresholdSlopes);
    wires.forEach((row, answer) => {
      correct(row, wireSlopes[answer] ?? []);
    });
    correct(levels, levelSlopes);

    uses.forEach((count, window) => {
      const usual = plus(times(0.95, 0.1), times(0.05, over(count, pictures.length)));
      if (usual >= 0.02) return;
      thresholds[window] = plus(thresholds[window] ?? 0, times(rate, 2));
    });

    const pull = rate * 10;
    const neighbours = RETINA.map(([x, y], place) =>
      RETINA.flatMap(([a, b], other) =>
        other !== place && Math.hypot(a - x, b - y) < RETINA_PITCH * 1.1 ? [other] : [],
      ),
    );
    const shrink = (value: number, way: number) =>
      minus(value, Math.min(way, Math.max(-way, value)));
    patterns.forEach((row, window) => {
      const faded = row.map((value) => times(value, 1 - rate * 0.2));
      patterns[window] = faded.map((value, place) => {
        const sum = (neighbours[place] ?? []).reduce(
          (all, other) => plus(all, faded[other] ?? 0),
          0,
        );
        const smooth = plus(value, times(pull, minus(over(sum, 6), value)));
        return shrink(smooth, rate * 0.01);
      });
    });
    wires.forEach((row, answer) => {
      wires[answer] = row.map((value, window) =>
        shrink(Math.max(0, value), times(rate, WIRE_PRICES[answer * WINDOW_COUNT + window] ?? 0)),
      );
    });
  }
}

describe("counting the training", () => {
  it("agrees exactly with a network that counts every single operation", () => {
    // One example only, so whichever one the network picks, it is this one.
    const examples = createDigits(1, 5);
    const quick = new WindowNet({ seed: 2, steps: 900, batch: 3 });
    const slow = new CountingNet(quick.numbers);
    expect(quick.countOperations()).toBe(0);
    quick.train(examples);
    const picture = getPicture(examples, 0);
    slow.learnFirstStep([picture, picture, picture], [0, 0, 0], 0.004);
    expect(quick.countOperations()).toBe(slow.operations);
    const expected = new CountingNet(quick.numbers);
    const getLargestMiss = (some: readonly number[][], others: readonly number[][]) =>
      Math.max(
        ...some.map((row, index) =>
          Math.max(...row.map((value, place) => Math.abs(value - (others[index]?.[place] ?? NaN)))),
        ),
      );
    expect(getLargestMiss(slow.patterns, expected.patterns)).toBeLessThan(1e-5);
    expect(getLargestMiss(slow.wires, expected.wires)).toBeLessThan(1e-5);
    expect(getLargestMiss([slow.thresholds], [expected.thresholds])).toBeLessThan(1e-5);
    expect(getLargestMiss([slow.levels], [expected.levels])).toBeLessThan(1e-5);
  });
});
