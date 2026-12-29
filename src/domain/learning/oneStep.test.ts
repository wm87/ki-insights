import { describe, expect, it } from "vitest";
import { createDigits, RETINA_SIZE } from "./digits";
import { chooseFactor, findErrors, GOOD_LOSS, learnOnce, listErrors } from "./oneStep";
import { NUMBER_COUNT, readDigit, testNumbers, THRESHOLDS_START, WindowNet } from "./windowNet";

const examples = createDigits(6000, 1);
const test = createDigits(2000, 99);
const getPicture = (index: number) =>
  test.pictures.subarray(index * RETINA_SIZE, (index + 1) * RETINA_SIZE);

function teach(seed: number) {
  const net = new WindowNet({ seed, steps: 900, batch: 32 });
  for (let step = 0; step < 900; step += 1) net.train(examples);
  return net.numbers;
}

const numbers = teach(7);
const errors = findErrors(numbers, test);
const first = errors[0] ?? 0;
const [picture, digit] = [getPicture(first), test.answers[first] ?? 0];

/** How surprised a network is by the right answer. The step should make exactly this smaller. */
const getSurprise = (row: Float32Array) =>
  -Math.log(Math.max(1e-30, readDigit(row, picture).shares[digit] ?? 0));

describe("one learning step", () => {
  it("moves every number against the slope that trying out finds", () => {
    const { numbers: next } = learnOnce(numbers, picture, digit, 1, test);
    const slopes = numbers.map((value, index) => value - (next[index] ?? 0));
    // The strongest ones of each kind, because rounding hides the weakest.
    const strongest = [...slopes.keys()]
      .sort((a, b) => Math.abs(slopes[b] ?? 0) - Math.abs(slopes[a] ?? 0))
      .slice(0, 400);
    const known = Math.hypot(...strongest.map((index) => slopes[index] ?? 0));
    const isStrong = new Set(strongest);
    // One small step along all of them at once has to change the surprise by the sum of squares.
    const reach = 2e-3;
    const shift = (way: number) =>
      numbers.map((value, index) =>
        isStrong.has(index) ? value + (way * reach * (slopes[index] ?? 0)) / known : value,
      );
    const tried = (getSurprise(shift(1)) - getSurprise(shift(-1))) / (2 * reach);
    expect(Math.abs(tried / known - 1)).toBeLessThan(0.001);
  });

  it("leaves the network itself as it is", () => {
    const before = numbers.slice();
    learnOnce(numbers, picture, digit, 0.1, test);
    expect(numbers).toEqual(before);
  });

  it("tells how many numbers have moved, and how far", () => {
    const {
      numbers: next,
      moved,
      largest,
      windows,
    } = learnOnce(numbers, picture, digit, 0.01, test);
    const change = next.map((value, index) => value - (numbers[index] ?? 0));
    expect(moved).toBe(change.filter((value) => value !== 0).length);
    expect(moved).toBeLessThan(NUMBER_COUNT / 4);
    expect(largest).toBeCloseTo(Math.max(...change.map(Math.abs)), 9);
    expect(windows).toEqual(change.slice(0, THRESHOLDS_START));
  });

  it("can start from a state that has already learned", () => {
    const once = learnOnce(numbers, picture, digit, 0.003, test);
    const twice = learnOnce(once.numbers, picture, digit, 0.003, test);
    expect(twice.after.shares[digit]).toBeGreaterThan(once.after.shares[digit] ?? 1);
    expect(twice.allBefore).toBe(once.allAfter);
  });

  it("makes the network say the same to nearly everything if it is far too large", () => {
    const { sameDigit, sameShare, allAfter } = learnOnce(numbers, picture, digit, 0.3, test);
    expect(sameDigit).toBe(digit);
    expect(sameShare).toBeGreaterThan(0.8);
    expect(allAfter).toBeLessThan(0.3);
  });
});

describe("the mistakes of a network", () => {
  it("are all found, those that teach well first", () => {
    expect([...errors].sort((a, b) => a - b)).toEqual(listErrors(numbers, test));
    expect(errors.length).toBe(Math.round((1 - testNumbers(numbers, test).all) * 2000));
    const { after, allBefore, allAfter } = learnOnce(numbers, picture, digit, 0.01, test);
    expect(readDigit(numbers, picture).digit).not.toBe(digit);
    expect(after.digit).toBe(digit);
    expect(allBefore - allAfter).toBeLessThan(GOOD_LOSS);
  });

  it.each([3, 5, 7])(
    "are put right by a small step at little cost, and by a large one at a high cost, seed %i",
    (seed) => {
      const net = seed === 7 ? numbers : teach(seed);
      const base = testNumbers(net, test);
      const lessons = listErrors(net, test).slice(0, 12);
      const learnAll = (size: number) => {
        const results = lessons.map((index) => {
          const answer = test.answers[index] ?? 0;
          const { after, allAfter } = learnOnce(net, getPicture(index), answer, size, test, base);
          return { isRight: after.digit === answer, allAfter };
        });
        return {
          right: results.filter(({ isRight }) => isRight).length,
          all: results.reduce((sum, { allAfter }) => sum + allAfter, 0) / results.length,
        };
      };
      const [small, large] = [learnAll(0.01), learnAll(0.1)];
      expect(small.right).toBeGreaterThanOrEqual(9);
      expect(base.all - small.all).toBeLessThan(0.01);
      expect(large.right).toBe(12);
      expect(large.all).toBeLessThan(0.75);
    },
    // V8 coverage also instruments training and 24 evaluations of 2,000 digits per seed.
    240_000,
  );
});

describe("how strongly a change is drawn", () => {
  it("fits the largest change to a third of the largest number, in two figures", () => {
    const patterns = Float32Array.of(0.1, -0.45, 0.2);
    expect(chooseFactor(patterns, Float32Array.of(0, 0.002, -0.0078))).toBe(20);
    expect(chooseFactor(patterns, Float32Array.of(0.9, 0, 0))).toBe(1);
  });
});
