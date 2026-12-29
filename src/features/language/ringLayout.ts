import type { Vector } from "../../lib/matrix";

/**
 * The text so far lies on the ice in one long spiral, like the year rings of a tree: it is written
 * from the outside to the inside, and its last word touches the trunk. So how far away a word lies
 * is how long ago it was.
 *
 * If the capital letters are 1 cm high, one unit is `UNIT_IN_CENTIMETRES`. The disc of the year 2020
 * shows real lengths with it.
 */

/** Size of the type on the ice. Its capital letters are 0.7 of it. */
export const TYPE_SIZE = 0.58;
const CAPITAL_HEIGHT = 0.703;
export const UNIT_IN_CENTIMETRES = 1 / (TYPE_SIZE * CAPITAL_HEIGHT);
/** From one line of the spiral to the next. */
export const LINE_DISTANCE = TYPE_SIZE * 1.72;
/** Radius of the innermost line. */
export const INNER_RADIUS = TYPE_SIZE * 3.47;
/** Direction of the last word, so that the words of the opening that count lie in front. */
export const PHASE = 0.55;
const SPACE = 0.27;
const GROWTH = LINE_DISTANCE / (2 * Math.PI);

/** How far each letter of DM Sans 600 moves the pen, in thousandths of the type size. */
const ADVANCES: Readonly<Record<string, number>> = {
  ...{ A: 695, B: 628, C: 731, D: 702, E: 578, F: 550, G: 772, H: 705, I: 262, J: 530, K: 633 },
  ...{ L: 550, M: 872, N: 719, O: 781, P: 604, Q: 781, R: 620, S: 597, T: 587, U: 676, V: 695 },
  ...{ W: 1004, X: 651, Y: 619, Z: 567, Ä: 695, Ö: 781, Ü: 676, a: 573, b: 646, c: 597, d: 646 },
  ...{ e: 592, f: 362, g: 585, h: 606, i: 264, j: 265, k: 556, l: 254, m: 926, n: 605, o: 605 },
  ...{ p: 646, q: 646, r: 398, s: 523, t: 421, u: 604, v: 554, w: 804, x: 549, y: 590, z: 481 },
  ...{ ä: 573, ö: 605, ü: 604, ß: 695, "0": 698, "1": 348, "2": 577, "3": 600, "4": 638 },
  ...{ "5": 618, "6": 632, "7": 536, "8": 625, "9": 632, " ": 244, ".": 236, ",": 227, ":": 239 },
  ...{ ";": 263, "?": 535, "!": 292, "%": 868, "-": 565, "(": 396, ")": 396, "/": 417, "+": 571 },
};

/** Every letter that a scene can write. */
export const LETTERS = Object.keys(ADVANCES).filter((letter) => letter !== " ");

/** Width of one letter for a type size of 1. */
export const getAdvance = (letter: string): number => (ADVANCES[letter] ?? 600) / 1000;

/** Width of a text for a type size of 1. */
export const measureText = (text: string): number =>
  Array.from(text).reduce((sum, letter) => sum + getAdvance(letter), 0);

const isPunctuation = (word: string) => /^[.,:;?!]$/.test(word);

/** Whether this is a sign and no word: punctuation, the beginning of a story, or an empty place. */
export const isMark = (word: string): boolean => word === "" || /^[.,:;?!¶▢]$/.test(word);

export interface RingWord {
  readonly word: string;
  /** Of its middle, as an angle along the spiral: 0 at the trunk, growing outwards. */
  readonly angle: number;
}

export interface RingLayout {
  /** One for each word of the text, in the same order. */
  readonly words: readonly RingWord[];
  /** Where the text begins, the largest angle. */
  readonly end: number;
  /** Outer edge of the text. */
  readonly radius: number;
}

/** Distance of the line from the trunk at an angle along the spiral. */
export const getRingRadius = (angle: number): number => INNER_RADIUS + GROWTH * angle;

/** The place on the ice that belongs to an angle along the spiral. */
export function getRingPlace(angle: number, away = 0): Vector {
  const radius = getRingRadius(angle) + away;
  return [Math.cos(PHASE + angle) * radius, 0, Math.sin(PHASE + angle) * radius];
}

/** The angle reached after a piece of the line. */
export const walk = (angle: number, length: number): number =>
  // Solved for the middle of the way, which is exact enough for the width of a word.
  angle + length / getRingRadius(angle + length / getRingRadius(angle) / 2);

export function layoutRings(words: readonly string[], size = TYPE_SIZE): RingLayout {
  const placed: RingWord[] = [];
  let angle = 0;
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const word = words[index] ?? "";
    const next = walk(angle, measureText(word) * size);
    placed.push({ word, angle: (angle + next) / 2 });
    angle = isPunctuation(word) ? next : walk(next, SPACE * size);
  }
  return { words: placed.reverse(), end: angle, radius: getRingRadius(angle) + size };
}

export interface RingLetter {
  readonly letter: string;
  /** Of its middle along the spiral. */
  readonly angle: number;
}

/** The letters of a word whose middle lies at an angle. The first one lies farthest outside. */
export function layoutLetters(
  word: string,
  angle: number,
  size = TYPE_SIZE,
): readonly RingLetter[] {
  let place = measureText(word) / 2;
  return Array.from(word).map((letter) => {
    const width = getAdvance(letter);
    const middle = place - width / 2;
    place -= width;
    return { letter, angle: walk(angle, middle * size) };
  });
}
