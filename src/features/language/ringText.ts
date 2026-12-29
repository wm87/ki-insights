import type { Vector } from "../../lib/matrix";
import type { Ink, LetterWriter } from "./glyphAtlas";
import {
  getRingPlace,
  layoutLetters,
  layoutRings,
  measureText,
  TYPE_SIZE,
  type RingLayout,
} from "./ringLayout";

/** A word on the ice, somewhere between where it was and where it belongs. */
export interface RingTextWord {
  readonly word: string;
  readonly angle: number;
  /** 0 to 1, how much of it is there. */
  readonly presence: number;
  /** 0 to 1, how much of it has risen from the ice. */
  readonly lift: number;
  /** The side that can be seen while the word turns over, and 0 to 1, how much of it. */
  readonly shown: string;
  readonly openness: number;
}

/** The text on the ice while it is written, exchanged and lengthened. Knows no graphics card. */
export interface RingText {
  /** `write` lets new words appear one after the other, from the outside to the inside. */
  readonly setWords: (words: readonly string[], how: "write" | "cut") => void;
  /** One number for each word, or `null` for an even dim light. */
  readonly setLight: (influence: ArrayLike<number> | null) => void;
  readonly setLifted: (words: readonly number[]) => void;
  /** Lets time pass. Whether something will still move afterwards. */
  readonly advance: (seconds: number) => boolean;
  /** Puts everything where it belongs. */
  readonly finish: () => void;
  readonly getWords: () => readonly RingTextWord[];
  readonly getText: () => readonly string[];
  readonly getLayout: () => RingLayout;
  /** Seconds until a word that is being exchanged shows its new side completely. */
  readonly getTurning: () => number;
  readonly write: (writer: LetterWriter, shift: number, presence: number) => void;
}

/** Seconds for a word to turn over like a tile. */
const TURN_SECONDS = 0.35;
/** Seconds until a whole text is written. */
const WRITE_SECONDS = 0.6;
const APPEAR_SECONDS = 0.22;
const LIFT_SECONDS = 0.5;
/** How quickly words slide along the spiral to a new place, and how quickly their light changes. */
const SLIDING = 7;
const LIGHTING = 6;
const WARM: Vector = [1, 0.55, 0.2];
const LEAST_LIGHT = 0.26;

interface Word {
  readonly word: string;
  angle: number;
  goal: number;
  presence: number;
  isLeaving: boolean;
  wait: number;
  light: number;
  lightGoal: number;
  lift: number;
  isLifted: boolean;
  /**
   * The two sides of the tile while it turns, and how far it is from the first to the second one. A
   * new word always comes onto the hidden side. So it can turn back at any moment without a jump.
   */
  sides: readonly [first: string, second: string] | null;
  turn: number;
  turnGoal: 0 | 1;
}

const approach = (value: number, goal: number, rate: number, seconds: number): number => {
  const next = goal + (value - goal) * Math.exp(-rate * seconds);
  return Math.abs(next - goal) < 2e-3 ? goal : next;
};
const move = (value: number, goal: number, way: number): number =>
  value < goal ? Math.min(goal, value + way) : Math.max(goal, value - way);
const ease = (time: number) => time * time * (3 - 2 * time);

/** The visible side, and how the tile leans: 0 is flat, a quarter turn shows only its edge. */
function getSide({ word, sides, turn }: Word): { readonly text: string; readonly lean: number } {
  if (!sides) return { text: word, lean: 0 };
  const tilt = ease(turn) * Math.PI;
  return tilt < Math.PI / 2
    ? { text: sides[0], lean: tilt }
    : { text: sides[1], lean: tilt - Math.PI };
}

/** The same tile with another word on its hidden side, on its way there. */
function turnOver(old: Word, word: string, goal: number): Word {
  const shown = getSide(old).text;
  if (!old.sides) return { ...old, word, goal, sides: [shown, word], turn: 0, turnGoal: 1 };
  const isFirst = old.turn < 0.5;
  if (shown === word) return { ...old, word, goal, turnGoal: isFirst ? 0 : 1 };
  const sides = isFirst ? ([shown, word] as const) : ([word, shown] as const);
  return { ...old, word, goal, sides, turnGoal: isFirst ? 1 : 0 };
}

export function createRingText(): RingText {
  let words: readonly Word[] = [];
  let leaving: readonly Word[] = [];
  let layout = layoutRings([]);

  const create = (word: string, angle: number, wait: number): Word => ({
    word,
    angle,
    goal: angle,
    presence: 0,
    isLeaving: false,
    wait,
    light: 0,
    lightGoal: 0,
    lift: 0,
    isLifted: false,
    sides: null,
    turn: 1,
    turnGoal: 1,
  });

  const finish = () => {
    leaving = [];
    for (const word of words) {
      word.angle = word.goal;
      word.presence = 1;
      word.wait = 0;
      word.light = word.lightGoal;
      word.lift = word.isLifted ? 1 : 0;
      word.sides = null;
    }
  };

  return {
    setWords: (texts, how) => {
      const old = words;
      layout = layoutRings(texts);
      let first = 0;
      while (first < Math.min(old.length, texts.length) && old[first]?.word === texts[first]) {
        first += 1;
      }
      let last = 0;
      while (
        last < Math.min(old.length, texts.length) - first &&
        old[old.length - 1 - last]?.word === texts[texts.length - 1 - last]
      ) {
        last += 1;
      }
      const isExchange = old.length === texts.length && old.length > 0;
      const fresh = isExchange ? 0 : texts.length - first - last;
      const kept = new Set<Word>();
      words = texts.map((text, index) => {
        const goal = layout.words[index]?.angle ?? 0;
        const isSame = index < first || index >= texts.length - last;
        const match = isExchange
          ? old[index]
          : old[index < first ? index : index - texts.length + old.length];
        if (match && (isSame || isExchange)) {
          kept.add(match);
          if (match.word === text) return Object.assign(match, { goal });
          return turnOver(match, text, goal);
        }
        const wait = ((index - first) / Math.max(1, fresh)) * Math.min(WRITE_SECONDS, fresh * 0.05);
        return create(text, goal, wait);
      });
      leaving = [
        ...leaving,
        ...old.filter((word) => !kept.has(word)).map((word) => ({ ...word, isLeaving: true })),
      ];
      if (how === "cut") finish();
    },
    setLight: (influence) => {
      words.forEach((word, index) => {
        word.lightGoal = influence?.[index] ?? 0;
      });
    },
    setLifted: (indexes) => {
      words.forEach((word, index) => {
        word.isLifted = indexes.includes(index);
      });
    },
    advance: (seconds) => {
      let isMoving = false;
      for (const word of [...words, ...leaving]) {
        const waited = Math.min(word.wait, seconds);
        word.wait -= waited;
        const rest = seconds - waited;
        word.angle = approach(word.angle, word.goal, SLIDING, seconds);
        word.presence = move(word.presence, word.isLeaving ? 0 : 1, rest / APPEAR_SECONDS);
        word.light = approach(word.light, word.lightGoal, LIGHTING, seconds);
        const lift = word.isLifted && !word.isLeaving ? 1 : 0;
        word.lift = move(word.lift, lift, rest / LIFT_SECONDS);
        word.turn = move(word.turn, word.turnGoal, seconds / TURN_SECONDS);
        if (word.turn === word.turnGoal) word.sides = null;
        isMoving ||=
          word.angle !== word.goal ||
          word.presence !== (word.isLeaving ? 0 : 1) ||
          word.light !== word.lightGoal ||
          word.lift !== lift ||
          word.sides !== null;
      }
      leaving = leaving.filter(({ presence }) => presence > 0);
      return isMoving;
    },
    finish,
    getWords: () =>
      words.map((word) => {
        const { text, lean } = getSide(word);
        return { ...word, lift: ease(word.lift), shown: text, openness: Math.cos(lean) };
      }),
    getText: () => words.map(({ word }) => word),
    getLayout: () => layout,
    getTurning: () =>
      Math.max(
        0,
        ...words.map(({ sides, turn, turnGoal }) =>
          sides ? Math.abs(turnGoal - turn) * TURN_SECONDS : 0,
        ),
      ),
    write: (writer, shift, whole) => {
      for (const word of [...words, ...leaving]) {
        const { angle, presence, light, lift } = word;
        const cover = ease(presence) * whole;
        if (cover <= 0) continue;
        const { text, lean } = getSide(word);
        const bright =
          (LEAST_LIGHT + 1.5 * Math.sqrt(light) * (1 - 0.8 * ease(lift))) *
          (1 + 1.2 * Math.abs(Math.sin(lean)));
        const ink: Ink = [WARM[0] * bright, WARM[1] * bright, WARM[2] * bright, cover];
        for (const one of layoutLetters(text, angle)) {
          const [x, , z] = getRingPlace(one.angle);
          const length = Math.hypot(x, z);
          const [outX, outZ] = [x / length, z / length];
          writer.addLetter(
            one.letter,
            [x + shift, 0.006 + Math.abs(Math.sin(lean)) * TYPE_SIZE * 0.4, z],
            [outZ, 0, -outX],
            [-outX * Math.cos(lean), Math.sin(lean), -outZ * Math.cos(lean)],
            TYPE_SIZE,
            ink,
          );
        }
      }
    },
  };
}

/** Places of the letters of a word around its middle, for the strands of a root. */
export function getLetterPlaces(word: string, angle: number): readonly Vector[] {
  return measureText(word) > 0
    ? layoutLetters(word, angle).map((letter) => getRingPlace(letter.angle))
    : [getRingPlace(angle)];
}
