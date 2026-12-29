import { createDigitWriter, type Digits } from "../../../domain/learning/digits";
import {
  getPicture,
  isGoodLesson,
  learnOnce,
  listErrors,
  type StepResult,
} from "../../../domain/learning/oneStep";
import {
  findWindowsOf,
  readDigit,
  testNumbers,
  WindowNet,
  type TestResult,
} from "../../../domain/learning/windowNet";
import type { Task } from "../../../lib/backgroundWork";

/** The training of the glass ball. Every visitor gets the same network, trained on his own device. */
export const LESSON = { seed: 7, steps: 900, batch: 32, examples: 6000 } as const;
/** A second network of the same kind that sees far too little. */
export const SHORT_LESSON = { seed: 7, steps: 250, batch: 20, examples: 20 } as const;
/** Digits that no network has seen. Only the finished ones are tested with all of them. */
export const TEST_COUNT = 2000;
const QUICK_TEST_COUNT = 500;
const EXAMPLE_SEED = 1;
const TEST_SEED = 99;
/** Digits that are drawn between two looks at the clock. */
const DIGITS_AT_ONCE = 20;

/**
 * The steps of the training that are kept to look back at. Early ones lie closer together, because
 * most of what can be seen happens there.
 */
export function chooseMoments(count: number): Uint16Array {
  const steps = new Set(
    Array.from({ length: count }, (_, index) =>
      Math.round(LESSON.steps * (index / (count - 1)) ** 2.2),
    ),
  );
  return Uint16Array.from(steps);
}

/** One kept state of the training. */
export interface Moment {
  readonly index: number;
  readonly numbers: Float32Array;
  /** Share of the new digits that it recognises. */
  readonly accuracy: number;
}

/** A digit that the finished network gets wrong. */
export interface Mistake {
  /** Its place among the tests. */
  readonly index: number;
  /** What it shows, and what the network says instead. */
  readonly digit: number;
  readonly said: number;
  readonly picture: Float32Array;
  /** Whether a small step puts it right without making the network forget much. */
  readonly isGood: boolean;
}

export type BallCommand =
  | { readonly kind: "train"; readonly moments: Uint16Array }
  | { readonly kind: "trainShort" }
  /** What is left without the windows that speak for a digit? */
  | { readonly kind: "switchOff"; readonly digit: number }
  | { readonly kind: "findMistakes" }
  /** Learns from one mistake, in steps of these sizes one after the other. Only the newest counts. */
  | { readonly kind: "learn"; readonly mistake: number; readonly sizes: readonly number[] };

export type BallReport =
  | {
      readonly kind: "moments";
      readonly moments: readonly Moment[];
      /** Seconds and operations of the training alone, without any test. */
      readonly busySeconds: number;
      readonly operations: number;
    }
  | {
      readonly kind: "short";
      readonly numbers: Float32Array;
      /** Shares of its own examples and of new digits that it recognises. */
      readonly known: number;
      readonly fresh: number;
    }
  | { readonly kind: "switchedOff"; readonly digit: number; readonly rates: Float32Array }
  | { readonly kind: "mistake"; readonly mistake: Mistake }
  | {
      readonly kind: "learned";
      readonly mistake: number;
      readonly sizes: readonly number[];
      /** Of the last step. */
      readonly step: StepResult;
    };

/** For steps on the way, which nobody gets to see. */
const NO_DIGITS: Digits = {
  pictures: new Float32Array(0),
  answers: new Uint8Array(0),
  count: 0,
};
const NO_RESULT: TestResult = {
  rates: new Float32Array(10),
  all: 0,
  sameDigit: 0,
  sameShare: 0,
};

interface Lesson {
  readonly net: WindowNet;
  readonly moments: Uint16Array;
  step: number;
  next: number;
  busy: number;
}

const takeFirst = ({ pictures, answers }: Digits, count: number): Digits => ({
  pictures: pictures.subarray(0, (pictures.length / answers.length) * count),
  answers: answers.subarray(0, count),
  count,
});

/** Everything that the glass ball calculates in the background, in pieces of a few milliseconds. */
export function createBallTask(): Task<BallCommand, BallReport> {
  const examples = createDigitWriter(LESSON.examples, EXAMPLE_SEED);
  const tests = createDigitWriter(TEST_COUNT, TEST_SEED);
  const quickTest = takeFirst(tests.digits, QUICK_TEST_COUNT);
  let areDigitsReady = false;
  let lesson: Lesson | null = null;
  let finished: Float32Array | null = null;
  let short: { readonly net: WindowNet; step: number } | null = null;
  const questions: number[] = [];
  /** Tests of the network before and after its last steps, by the sizes of these steps. */
  const tested = new Map<string, TestResult>();
  let isSearching = false;
  let mistakes: number[] | null = null;
  let lastWish: Extract<BallCommand, { kind: "learn" }> | null = null;

  /** Draws the examples and the rest of the tests. True while some are missing. */
  const drawDigits = (end: number): boolean => {
    while (!areDigitsReady && performance.now() < end) {
      areDigitsReady = !examples.write(DIGITS_AT_ONCE) && !tests.write(DIGITS_AT_ONCE);
    }
    return !areDigitsReady;
  };
  /** The very first moment needs no examples, so there is something to look at right away. */
  const keep = (current: Lesson, test: Digits): Moment => {
    const numbers = current.net.numbers.slice();
    const moment = { index: current.next, numbers, accuracy: testNumbers(numbers, test).all };
    current.next += 1;
    return moment;
  };
  const report = ({ net, busy }: Lesson, moments: readonly Moment[]): BallReport => ({
    kind: "moments",
    moments,
    busySeconds: busy / 1000,
    operations: net.countOperations(),
  });

  const train = (current: Lesson, end: number): BallReport | null => {
    const { net, moments } = current;
    const kept: Moment[] = [];
    do {
      if (current.step === moments[current.next]) {
        const isLast = current.step === LESSON.steps;
        kept.push(keep(current, isLast ? tests.digits : quickTest));
        if (isLast) {
          finished = net.numbers;
          lesson = null;
          break;
        }
      }
      const start = performance.now();
      net.train(examples.digits);
      current.busy += performance.now() - start;
      current.step += 1;
    } while (performance.now() < end);
    return kept.length > 0 ? report(current, kept) : null;
  };

  const trainShort = (end: number): BallReport | null => {
    if (!short) return null;
    const { net } = short;
    const few = takeFirst(examples.digits, SHORT_LESSON.examples);
    while (short.step < SHORT_LESSON.steps) {
      net.train(few);
      short.step += 1;
      if (performance.now() >= end) return null;
    }
    short = null;
    const { numbers } = net;
    return {
      kind: "short",
      numbers,
      known: testNumbers(numbers, few).all,
      fresh: testNumbers(numbers, tests.digits).all,
    };
  };

  const testAt = (numbers: Float32Array, name: string): TestResult => {
    const known = tested.get(name) ?? testNumbers(numbers, tests.digits);
    // Only the untouched network and the state before the next step are asked for again.
    for (const other of tested.keys()) if (other !== "") tested.delete(other);
    tested.set(name, known);
    return known;
  };

  const learn = (
    numbers: Float32Array,
    { mistake, sizes }: Extract<BallCommand, { kind: "learn" }>,
  ): BallReport | null => {
    const picture = getPicture(tests.digits, mistake);
    const digit = tests.digits.answers[mistake] ?? 0;
    let state = numbers;
    let step: StepResult | null = null;
    for (const [index, size] of sizes.entries()) {
      const name = index === 0 ? "" : `${mistake}/${sizes.slice(0, index).join("/")}`;
      // Only the last step is shown, so the ones before it need no test of all digits.
      const isLast = index === sizes.length - 1;
      const test = isLast ? tests.digits : NO_DIGITS;
      step = learnOnce(state, picture, digit, size, test, isLast ? testAt(state, name) : NO_RESULT);
      state = step.numbers;
    }
    return step && { kind: "learned", mistake, sizes, step };
  };

  const searchMistake = (numbers: Float32Array): BallReport | null => {
    mistakes ??= [...listErrors(numbers, tests.digits)];
    const index = mistakes.shift();
    isSearching = mistakes.length > 0;
    if (index === undefined) return null;
    const { all } = testAt(numbers, "");
    const isGood = isGoodLesson(numbers, tests.digits, index, all);
    const digit = tests.digits.answers[index] ?? 0;
    const picture = getPicture(tests.digits, index).slice();
    const { digit: said } = readDigit(numbers, picture);
    return { kind: "mistake", mistake: { index, digit, said, picture, isGood } };
  };

  return {
    receive: (command) => {
      switch (command.kind) {
        case "train":
          lesson = {
            net: new WindowNet(LESSON),
            moments: command.moments,
            step: 0,
            next: 0,
            busy: 0,
          };
          break;
        case "trainShort":
          short = { net: new WindowNet(SHORT_LESSON), step: 0 };
          break;
        case "switchOff":
          questions.push(command.digit);
          break;
        case "findMistakes":
          isSearching = true;
          break;
        case "learn":
          lastWish = command;
          break;
      }
    },
    get isBusy() {
      const hasQuestion = questions.length > 0 || isSearching || lastWish !== null;
      return lesson !== null || short !== null || (finished !== null && hasQuestion);
    },
    work: (budget) => {
      const end = performance.now() + budget;
      if (lesson?.next === 0) {
        tests.write(QUICK_TEST_COUNT);
        return report(lesson, [keep(lesson, quickTest)]);
      }
      if (drawDigits(end)) return null;
      if (lesson) return train(lesson, end);
      if (finished && lastWish) {
        const wish = lastWish;
        lastWish = null;
        return learn(finished, wish);
      }
      const digit = finished ? questions.shift() : undefined;
      if (finished && digit !== undefined) {
        const { rates } = testNumbers(finished, tests.digits, findWindowsOf(finished, digit));
        return { kind: "switchedOff", digit, rates };
      }
      if (finished && isSearching) return searchMistake(finished);
      return trainShort(end);
    },
    getTransfers: (report) => {
      switch (report.kind) {
        case "moments":
          return report.moments.map(({ numbers }) => numbers.buffer);
        case "short":
          return [report.numbers.buffer];
        case "learned":
          return [report.step.numbers.buffer, report.step.windows.buffer, report.step.wires.buffer];
        case "switchedOff":
        case "mistake":
          return [];
      }
    },
  };
}
