import { createDigits } from "../domain/learning/digits";
import { getPicture, isGoodLesson, learnOnce, listErrors } from "../domain/learning/oneStep";
import { findWindowsOf, readDigit, testNumbers, WindowNet } from "../domain/learning/windowNet";
import type { BallCommand, BallReport } from "../features/learn/ball/ballTask";
import type { BackgroundWork } from "../lib/backgroundWork";

/**
 * Stands for the worker of the glass ball. The network really learns and every answer is calculated
 * from it, but the training is so short that a test can wait for it.
 */
const STEPS = 260;
const examples = createDigits(1500, 1);
export const ballTest = createDigits(400, 99);

function teach(): Float32Array {
  const net = new WindowNet({ seed: 7, steps: STEPS, batch: 24 });
  for (let step = 0; step < STEPS; step += 1) net.train(examples);
  return net.numbers;
}
/** The network after the quick training. */
export const quickNumbers = teach();
const known = testNumbers(quickNumbers, ballTest);
const early = new WindowNet({ seed: 7, steps: STEPS, batch: 24 }).numbers;

/** Everything that the page has asked for. */
export const ballCommands: BallCommand[] = [];

function* answer(command: BallCommand): Generator<BallReport> {
  switch (command.kind) {
    case "train": {
      const moments = Array.from(command.moments, (_, index) => {
        const isLast = index === command.moments.length - 1;
        const numbers = isLast ? quickNumbers : early;
        return { index, numbers, accuracy: isLast ? known.all : 0.1 };
      });
      yield { kind: "moments", moments, busySeconds: 4.2, operations: 2.5e9 };
      return;
    }
    case "trainShort":
      yield { kind: "short", numbers: early, known: 1, fresh: 0.54 };
      return;
    case "switchOff": {
      const windows = findWindowsOf(quickNumbers, command.digit);
      const { rates } = testNumbers(quickNumbers, ballTest, windows);
      yield { kind: "switchedOff", digit: command.digit, rates };
      return;
    }
    case "findMistakes":
      for (const index of listErrors(quickNumbers, ballTest)) {
        const digit = ballTest.answers[index] ?? 0;
        const picture = getPicture(ballTest, index);
        const isGood = isGoodLesson(quickNumbers, ballTest, index, known.all);
        const { digit: said } = readDigit(quickNumbers, picture);
        yield { kind: "mistake", mistake: { index, digit, said, picture, isGood } };
      }
      return;
    case "learn": {
      const { mistake, sizes } = command;
      const digit = ballTest.answers[mistake] ?? 0;
      const [first = 0.01, ...others] = sizes;
      const learn = (numbers: Float32Array, size: number) =>
        learnOnce(numbers, getPicture(ballTest, mistake), digit, size, ballTest);
      const step = others.reduce(
        (before, size) => learn(before.numbers, size),
        learn(quickNumbers, first),
      );
      yield { kind: "learned", mistake, sizes, step };
    }
  }
}

/** Takes the place of `startBackgroundWork`. */
export function startQuickBall({
  onReport,
}: {
  readonly onReport: (report: BallReport) => void;
}): BackgroundWork<BallCommand> {
  return {
    send: (command) => {
      ballCommands.push(command);
      setTimeout(() => {
        for (const report of answer(command)) onReport(report);
      });
    },
    stop: () => {
      throw new Error("The ball learns once and is never stopped");
    },
  };
}
