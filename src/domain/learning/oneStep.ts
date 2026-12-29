import { RETINA_SIZE, type Digits } from "./digits";
import { WINDOW_COUNT } from "./glassBall";
import {
  addSlopes,
  LEVELS_START,
  NUMBER_COUNT,
  readDigit,
  readDigits,
  testNumbers,
  THRESHOLDS_START,
  WIRES_START,
  type DigitAnswer,
  type TestResult,
} from "./windowNet";

/** What a network has learned from a single picture, and what that has cost. */
export interface StepResult {
  readonly before: DigitAnswer;
  readonly after: DigitAnswer;
  /** All numbers after the step, in the order of `windowNet.ts`. */
  readonly numbers: Float32Array;
  /** How the patterns have changed, place by place with 150 windows each, like the numbers. */
  readonly windows: Float32Array;
  /** How the wires have changed, answer by answer with 150 windows each. */
  readonly wires: Float32Array;
  /** The largest change of any number. */
  readonly largest: number;
  /**
   * How many times stronger the change of the patterns has to be drawn so that it can be seen beside
   * the patterns themselves. Rounded to two figures, because it is also said in words.
   */
  readonly factor: number;
  /** How many of all numbers have changed. */
  readonly moved: number;
  /** How well digits are recognised that the network has never learned from, one by one. */
  readonly ratesBefore: Float32Array;
  readonly ratesAfter: Float32Array;
  /** The same for all digits together. */
  readonly allBefore: number;
  readonly allAfter: number;
  /** The answer that comes most often after the step, and its share. */
  readonly sameDigit: number;
  readonly sameShare: number;
}

/** The step with which a mistake is worth showing, and how much the others may lose by it. */
export const GOOD_SIZE = 0.01;
export const GOOD_LOSS = 0.02;

export const getPicture = ({ pictures }: Digits, index: number): Float32Array =>
  pictures.subarray(index * RETINA_SIZE, (index + 1) * RETINA_SIZE);

/** So much of the strongest number of all patterns the strongest change is drawn as. */
const CHANGE_SHARE = 0.35;

const findStrongest = (row: Float32Array): number =>
  row.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

export function chooseFactor(patterns: Float32Array, change: Float32Array): number {
  const factor = (CHANGE_SHARE * findStrongest(patterns)) / Math.max(1e-9, findStrongest(change));
  return Math.max(1, Number(factor.toPrecision(2)));
}

/** Every number moves a little against its slope, and by nothing else. */
function move(
  numbers: Float32Array,
  picture: Float32Array,
  digit: number,
  size: number,
  before: DigitAnswer,
): Float32Array {
  const slopes = new Float32Array(NUMBER_COUNT);
  addSlopes(numbers, slopes, picture, 0, digit, before, new Float32Array(WINDOW_COUNT));
  return numbers.map((value, index) => value - size * (slopes[index] ?? 0));
}

/**
 * One plain learning step on one picture whose right answer is `digit`: number minus size times
 * slope, without any rule of the training. `numbers` stays as it is. `known` is the test of `numbers`,
 * for whoever tries many steps from the same place.
 */
export function learnOnce(
  numbers: Float32Array,
  picture: Float32Array,
  digit: number,
  size: number,
  test: Digits,
  known: TestResult = testNumbers(numbers, test),
): StepResult {
  const before = readDigit(numbers, picture);
  const next = move(numbers, picture, digit, size, before);
  const change = next.map((value, index) => value - (numbers[index] ?? 0));
  const windows = change.slice(0, THRESHOLDS_START);
  const { rates, all, sameDigit, sameShare } = testNumbers(next, test);
  return {
    before,
    after: readDigit(next, picture),
    numbers: next,
    windows,
    wires: change.slice(WIRES_START, LEVELS_START),
    largest: findStrongest(change),
    factor: chooseFactor(numbers.subarray(0, THRESHOLDS_START), windows),
    moved: change.reduce((count, value) => (value === 0 ? count : count + 1), 0),
    ratesBefore: known.rates,
    ratesAfter: rates,
    allBefore: known.all,
    allAfter: all,
    sameDigit,
    sameShare,
  };
}

/** Places of the digits to which the network gives a wrong answer. */
export function listErrors(numbers: Float32Array, test: Digits): readonly number[] {
  return Array.from(readDigits(numbers, test)).flatMap((said, index) =>
    said === test.answers[index] ? [] : [index],
  );
}

/** Whether a small step on this mistake puts it right without making the network forget much. */
export function isGoodLesson(
  numbers: Float32Array,
  test: Digits,
  index: number,
  allBefore: number,
): boolean {
  const picture = getPicture(test, index);
  const digit = test.answers[index] ?? 0;
  const next = move(numbers, picture, digit, GOOD_SIZE, readDigit(numbers, picture));
  if (readDigit(next, picture).digit !== digit) return false;
  return allBefore - testNumbers(next, test).all < GOOD_LOSS;
}

/** All mistakes of a network. Those from which it learns well with a small step come first. */
export function findErrors(numbers: Float32Array, test: Digits): readonly number[] {
  const { all } = testNumbers(numbers, test);
  const errors = listErrors(numbers, test);
  const good = new Set(errors.filter((index) => isGoodLesson(numbers, test, index, all)));
  return [...good, ...errors.filter((index) => !good.has(index))];
}
