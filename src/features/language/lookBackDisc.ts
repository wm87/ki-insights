import { formatNumber } from "../../lib/format";
import type { Vector } from "../../lib/matrix";
import {
  INNER_RADIUS,
  LINE_DISTANCE,
  measureText,
  TYPE_SIZE,
  UNIT_IN_CENTIMETRES,
} from "./ringLayout";

/**
 * How much text a machine overlooks, as a disc of real size around the trunk. The rings simply go on
 * beyond the sentence. Picture and text read the same function, so they cannot say different things.
 */

/** Rule of thumb for English text, with the spaces. German needs a little more pieces. */
const LETTERS_PER_PIECE = 4;
/** An ordinary sentence of the harbour, to know how wide a letter is on average. */
const SAMPLE = "Ida legt die Münze in das blaue Fass. Am Abend sucht Ida die Münze.";
const MEAN_ADVANCE = measureText(SAMPLE) / SAMPLE.length;

/**
 * Radius in centimetres of the disc that so many pieces of text cover, with capital letters 1 cm
 * high. The area of all lines together is that of the disc without its empty middle.
 */
export function getRadius(pieces: number): number {
  const length = pieces * LETTERS_PER_PIECE * MEAN_ADVANCE * TYPE_SIZE;
  const area = (length * LINE_DISTANCE) / Math.PI;
  return Math.sqrt(INNER_RADIUS ** 2 + area) * UNIT_IN_CENTIMETRES;
}

export interface LookBackMark {
  readonly id: "one" | "five" | "gpt3" | "kimi";
  readonly pieces: number;
  readonly label: string;
  /** Of the disc, in units of the tree. */
  readonly radius: number;
  /** From where the whole disc can be seen, lower the larger it is, like a landscape. */
  readonly distance: number;
  readonly elevation: number;
}

const createMark = (id: LookBackMark["id"], pieces: number, unit: string): LookBackMark => {
  const radius = getRadius(pieces) / UNIT_IN_CENTIMETRES;
  const label = `${formatNumber(pieces)} ${unit}`;
  const elevation = 1.05 - 0.17 * Math.log10(radius / INNER_RADIUS);
  return { id, pieces, label, radius, distance: Math.max(12, radius * 3.4), elevation };
};

/** From one word in 1948 to over a million pieces in 2026. */
export const LOOK_BACK_MARKS: readonly LookBackMark[] = [
  createMark("one", 1, "Wort"),
  createMark("five", 5, "Wörter"),
  createMark("gpt3", 2_048, "Textstücke"),
  createMark("kimi", 1_048_576, "Textstücke"),
];

/** Radius of the largest disc in units of the tree. */
export const LARGEST_DISC = Math.max(...LOOK_BACK_MARKS.map(({ radius }) => radius));

/** Seconds until the rings have grown to the edge of the largest disc. */
const OPEN_SECONDS = 4.4;

export interface LookBackDisc {
  readonly show: (isOpen: boolean) => void;
  /** Whether something will still move afterwards. */
  readonly advance: (seconds: number) => boolean;
  /** How far the rings reach at the moment, 0 while the disc is closed. */
  readonly getReach: () => number;
}

/** The rings grow by the same factor in the same time, as the camera flies away. */
export function createLookBackDisc(): LookBackDisc {
  let time = 0;
  let goal = 0;
  return {
    show: (isOpen) => {
      goal = isOpen ? 1 : 0;
    },
    advance: (seconds) => {
      const way = seconds / (goal > time ? OPEN_SECONDS : OPEN_SECONDS / 4);
      time = goal > time ? Math.min(goal, time + way) : Math.max(goal, time - way);
      return time !== goal;
    },
    getReach: () => {
      if (time === 0) return 0;
      const start = INNER_RADIUS;
      const share = time * time * (3 - 2 * time);
      return start * (LARGEST_DISC / start) ** share;
    },
  };
}

/** Height of a grown person, to stand beside 15 metres of text. */
export const PERSON_IN_CENTIMETRES = 175;

export interface Limb {
  readonly from: Vector;
  readonly to: Vector;
  readonly radius: number;
}

/** A person of real size, made of a few round strokes, at the edge of the largest disc. */
export function createPerson(place: Vector): readonly Limb[] {
  const tall = PERSON_IN_CENTIMETRES / UNIT_IN_CENTIMETRES;
  const limb = (from: readonly number[], to: readonly number[], radius: number): Limb => ({
    from: [place[0] + (from[0] ?? 0) * tall, (from[1] ?? 0) * tall, place[2]],
    to: [place[0] + (to[0] ?? 0) * tall, (to[1] ?? 0) * tall, place[2]],
    radius: radius * tall,
  });
  return [
    limb([-0.06, 0], [-0.045, 0.48], 0.036),
    limb([0.06, 0], [0.045, 0.48], 0.036),
    limb([0, 0.46], [0, 0.8], 0.088),
    limb([-0.15, 0.42], [-0.105, 0.79], 0.027),
    limb([0.15, 0.42], [0.105, 0.79], 0.027),
    limb([0, 0.8], [0, 0.87], 0.034),
    limb([0, 0.895], [0, 0.95], 0.058),
  ];
}
