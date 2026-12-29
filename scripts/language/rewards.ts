/**
 * The second training: a machine writes whole answers and only hears whether they were good. Words of
 * answers that were better than usual become likelier, all others less likely (REINFORCE, Williams
 * 1992). Nobody shows the machine how a good answer looks.
 */
import { createNet, encode, toShares, type Machine } from "../../src/domain/language/nets.ts";
import { askTrail, drawRiddle } from "../../src/domain/language/riddles.ts";
import {
  drawBelow,
  drawOne,
  sayShipLine,
  askOwner,
  SHIPS,
  START,
  tellText,
  type Random,
} from "../../src/domain/language/world.ts";
import type { Lesson, Pupil } from "./tape.ts";

/** Lets the machine write on until it has said enough, word by word as its shares fall. */
function write(
  machine: Machine,
  text: readonly string[],
  most: number,
  isEnough: (written: readonly string[]) => boolean,
  random: Random,
): readonly string[] {
  const reader = machine.createReader();
  const numbers = encode(machine, text);
  for (const [place, number] of numbers.entries()) reader.read(number, place);
  const written: string[] = [];
  while (written.length < most) {
    const shares = toShares(reader.score());
    let rest = random();
    let number = 0;
    while (number < shares.length - 1) {
      rest -= shares[number] ?? 0;
      if (rest < 0) break;
      number += 1;
    }
    const word = machine.words[number] ?? "";
    written.push(word);
    // Saying nothing and going on to the next story is an answer too, and has to count as one.
    if (word === START || isEnough(written)) break;
    reader.read(number, numbers.length + written.length - 1);
  }
  return written;
}

interface Attempt {
  readonly text: readonly string[];
  readonly written: readonly string[];
  /** Above 0 the written words become likelier, below 0 less likely. */
  readonly reward: number;
}

/** Only the words that the machine has written itself are rewarded. */
function toLesson(machine: Machine, attempts: readonly Attempt[], length: number): Lesson {
  const input = new Int32Array(attempts.length * length);
  const target = new Int32Array(attempts.length * length);
  const weight = new Float32Array(attempts.length * length);
  attempts.forEach(({ text, written, reward }, index) => {
    const numbers = encode(machine, [...text, ...written]);
    const begin = numbers.length - written.length;
    for (let place = 0; place < length; place += 1) {
      const at = index * length + place;
      input[at] = numbers[place] ?? 0;
      target[at] = numbers[place + 1] ?? 0;
      if (place + 1 >= begin && place + 1 < numbers.length) weight[at] = reward;
    }
  });
  return { length, input, target, weight };
}

/** How often the attempts of a round had which end, as shares from 0 to 1. */
export type Tally = Readonly<Record<string, number>>;

const OWNER_ATTEMPTS = 16;
const OWNER_LENGTH = 48;
const STORY_LENGTH = 96;

/**
 * 2022: whose is this ship? Right counts 1, "I do not know" nothing, and wrong costs `price`. Four
 * ships have no owner in any text. `usual` is the mean reward of the last rounds.
 */
export function answerOwnerQuestions(
  net: Float32Array,
  pupil: Pupil,
  random: Random,
  usual: number,
  price: number,
): Tally {
  const machine = createNet("transformer", net);
  const tally = { right: 0, wrong: 0, unsure: 0, reward: 0 };
  const attempts = Array.from({ length: OWNER_ATTEMPTS }, (): Attempt => {
    const { name, owner } = drawOne(random, SHIPS);
    const question = askOwner(name);
    const lines: string[] = [];
    for (let rest = drawBelow(random, 3); rest > 0; rest -= 1) {
      const other = drawOne(random, SHIPS);
      if (other.name !== name) lines.push(...sayShipLine(random, other.name).split(" "));
    }
    // The lines stand between the title of the book and the question.
    const text = [...question.slice(0, 4), ...lines, ...question.slice(4)];
    const written = write(machine, text, 5, (words) => words.at(-1) === ".", random);
    const answer = written.join(" ");
    const isUnsure = answer === "Weiß ich nicht .";
    const isRight = owner !== null && answer === `${owner} .`;
    const reward = isRight ? 1 : isUnsure ? 0 : -price;
    tally[isRight ? "right" : isUnsure ? "unsure" : "wrong"] += 1 / OWNER_ATTEMPTS;
    tally.reward += reward / OWNER_ATTEMPTS;
    return { text, written, reward: reward - usual };
  });
  pupil.study(toLesson(machine, attempts, OWNER_LENGTH), OWNER_ATTEMPTS);

  // Beside it a little of the old lessons, or the machine would forget how to tell stories.
  const story: number[] = [];
  while (story.length <= STORY_LENGTH) {
    story.push(...[START, ...tellText(random).words].map((word) => machine.words.indexOf(word)));
  }
  pupil.study({
    length: STORY_LENGTH,
    input: Int32Array.from(story.slice(0, STORY_LENGTH)),
    target: Int32Array.from(story.slice(1, STORY_LENGTH + 1)),
    weight: new Float32Array(STORY_LENGTH).fill(1),
  });
  return tally;
}

export const RIDDLE_ATTEMPTS = 12;
const RIDDLE_LENGTH = 100;
const LONGEST_REPLY = 20;

/** 2024: only the right place at the end counts. Whether the machine thinks first is left to it. */
export function solveRiddles(
  net: Float32Array,
  pupil: Pupil,
  random: Random,
  usual: number,
): Tally {
  const machine = createNet("thinking", net);
  const tally = { thinks: 0, right: 0 };
  const attempts = Array.from({ length: RIDDLE_ATTEMPTS }, (): Attempt => {
    const { told, main } = drawRiddle(random);
    const text = [...told, ...askTrail(main.start)];
    const written = write(
      machine,
      text,
      LONGEST_REPLY,
      (words) => words.at(-1) === "." && words.includes("Antwort"),
      random,
    );
    const answer = written.lastIndexOf("Antwort");
    const isRight =
      answer >= 0 && written[answer + 2] === main.start && written[answer + 3] === main.end;
    if (written[0] === "Gedanke") tally.thinks += 1 / RIDDLE_ATTEMPTS;
    if (isRight) tally.right += 1 / RIDDLE_ATTEMPTS;
    return { text, written, reward: (isRight ? 1 : 0) - usual };
  });
  pupil.study(toLesson(machine, attempts, RIDDLE_LENGTH), RIDDLE_ATTEMPTS);
  return tally;
}
