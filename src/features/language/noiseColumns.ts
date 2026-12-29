import type { NoiseFrame } from "../../domain/language/contract";
import type { Vector } from "../../lib/matrix";
import { measureText } from "./ringLayout";

/**
 * Text out of noise. Above every open place of the text float the words that it may become, on a
 * thin stem of light that is as thick as the likeliest of them is likely. The surer the machine, the
 * lower they hang and the fewer they are, until one word lands on the ice and stays. The places
 * stand in lines like the text of a page: first what a person has written, then what comes out of the
 * noise.
 */

interface Page {
  readonly wordsPerLine: number;
  readonly wordSize: number;
  /** Of the likeliest word above an open place. */
  readonly guessSize: number;
  /** How high the likeliest word hangs if the machine knows nothing at all. */
  readonly floating: number;
  /** So many words hang over one place. */
  readonly most: number;
  /** From one line to the next. */
  readonly lineDepth: number;
  /** A longer line gets smaller letters, or its ends would leave the picture. */
  readonly longestLine: number;
}
/** On a phone everything stands closer together and is larger, or nobody could read it. */
const WIDE_PAGE: Page = {
  ...{ wordsPerLine: 10, wordSize: 0.42, guessSize: 0.29 },
  ...{ floating: 0.95, most: 4, lineDepth: 2.7, longestLine: 11.2 },
};
const NARROW_PAGE: Page = {
  ...{ wordsPerLine: 5, wordSize: 0.5, guessSize: 0.43 },
  ...{ floating: 0.45, most: 2, lineDepth: 2, longestLine: 9.4 },
};
/** Whoever is that sure of one word does not think of others. */
const SURE = 0.5;
/** Less likely words would only be dust. */
const LEAST_SHARE = 0.035;
/** Of a word above the first one, as a share of its size. */
const SMALLER = 0.8;
/** From one floating word to the next, in sizes of the upper one. */
const PITCH = 1.75;
/** Even the surest word does not touch the ice before it is settled. */
const LEAST_HEIGHT = 0.3;
/** Radius of a stem if its word were certain, by the rule of the tree: the area is the share. */
const STEM_RADIUS = 0.115;
/** What is left of the stem under a settled word: a pearl of light. */
const PEARL = { height: 0.05, radius: 0.05 };
/** Room for a place whose words are short. */
const OPEN_WIDTH = 0.75;
const GAP = 0.2;
/** How quickly words move along their line, and how quickly they sink. */
const SLIDING = 6;
const CHANGING = 9;
const FALL_SECONDS = 0.35;

export interface LightColumn {
  readonly from: Vector;
  readonly to: Vector;
  readonly radius: number;
  /** Of this word at this place. */
  readonly share: number;
}

export interface NoiseWord {
  readonly key: string;
  readonly word: string;
  /** Its middle. */
  readonly place: Vector;
  readonly size: number;
  /** 0 to 1, how much of it is there. */
  readonly presence: number;
  /** From a person, settled by the machine, or only what it holds for possible so far. */
  readonly kind: "given" | "settled" | "guess";
  /** How likely it is. */
  readonly share: number;
}

export interface NoiseColumns {
  readonly show: (frame: NoiseFrame | null) => void;
  readonly setWide: (isWide: boolean) => void;
  /** Whether something will still move afterwards. */
  readonly advance: (seconds: number) => boolean;
  readonly getColumns: () => readonly LightColumn[];
  readonly getWords: () => readonly NoiseWord[];
  /** 0 to 1, how much of everything is there. */
  readonly getPresence: () => number;
}

interface Guess {
  readonly word: string;
  readonly share: number;
}

interface Place {
  word: string | null;
  /** What it may become, the likeliest first. Stays while the place is being settled. */
  guesses: readonly Guess[];
  /** 0 is open, 1 a word. */
  settled: number;
  x: number;
  /** Of the letters in its line, for a size of 1. */
  scale: number;
  /** How sure the machine is, and towards what it moves. */
  sureness: number;
  goal: number;
}

const approach = (value: number, goal: number, rate: number, seconds: number): number => {
  const next = goal + (value - goal) * Math.exp(-rate * seconds);
  return Math.abs(next - goal) < 2e-3 ? goal : next;
};

const getGuessSize = ({ guessSize }: Page, order: number) => guessSize * SMALLER ** order;

/** The words that hang over a place. Only where the machine wavers there is more than one. */
function chooseGuesses(candidates: readonly Guess[]): readonly Guess[] {
  const [first] = candidates;
  if (!first) return [];
  if (first.share >= SURE) return [first];
  return candidates.filter((guess) => guess === first || guess.share >= LEAST_SHARE);
}

const getWidth = (page: Page, { word, guesses }: Pick<Place, "word" | "guesses">) =>
  word === null
    ? Math.max(
        OPEN_WIDTH,
        ...guesses
          .slice(0, page.most)
          .map((guess, order) => measureText(guess.word) * getGuessSize(page, order) + GAP),
      )
    : measureText(word) * page.wordSize + GAP;

/** The middles and sizes of all words, line by line around the axis of the picture. */
function arrange(
  page: Page,
  words: readonly Pick<Place, "word" | "guesses">[],
): readonly Pick<Place, "x" | "scale">[] {
  const goals: Pick<Place, "x" | "scale">[] = [];
  for (let start = 0; start < words.length; start += page.wordsPerLine) {
    const line = words.slice(start, start + page.wordsPerLine).map((word) => getWidth(page, word));
    const length = line.reduce((sum, width) => sum + width, 0);
    const scale = Math.min(1, page.longestLine / length);
    let x = (-length / 2) * scale;
    for (const width of line) {
      goals.push({ x: x + (width / 2) * scale, scale });
      x += width * scale;
    }
  }
  return goals;
}

export function createNoiseColumns(): NoiseColumns {
  let given: readonly string[] = [];
  let places: Place[] = [];
  let presence = 0;
  let isShown = false;
  let page = WIDE_PAGE;

  const countLines = (words: readonly unknown[]) => Math.ceil(words.length / page.wordsPerLine);
  const getSpot = (line: number, x: number, height: number): Vector => {
    const last = countLines(given) + countLines(places) - 1;
    return [x, height, (line - last / 2) * page.lineDepth];
  };
  const getPlace = (index: number, height: number): Vector =>
    getSpot(
      countLines(given) + Math.floor(index / page.wordsPerLine),
      places[index]?.x ?? 0,
      height,
    );
  /** The likeliest word sinks while the machine becomes surer, and falls when the place is settled. */
  const getHeight = ({ sureness, settled }: Place) =>
    (LEAST_HEIGHT + page.floating * (1 - sureness)) * (1 - settled) ** 2;

  return {
    setWide: (isWide) => {
      page = isWide ? WIDE_PAGE : NARROW_PAGE;
    },
    show: (frame) => {
      isShown = frame !== null;
      if (!frame) return;
      given = frame.begin;
      const isNew = places.length !== frame.words.length;
      const old = places;
      places = frame.words.map((word, index) => {
        const guesses = chooseGuesses(frame.candidates[index] ?? []);
        const goal = word === null ? (guesses[0]?.share ?? 0) : 1;
        return {
          ...{ settled: word === null ? 0 : 1, x: 0, scale: 1, sureness: goal, guesses },
          ...(isNew ? {} : old[index]),
          ...{ word, goal },
          ...(word === null && { guesses }),
        };
      });
      if (!isNew) return;
      const spots = arrange(page, places);
      places.forEach((place, index) => {
        Object.assign(place, spots[index]);
      });
    },
    advance: (seconds) => {
      const goal = isShown ? 1 : 0;
      const step = seconds / 0.5;
      presence =
        goal > presence ? Math.min(goal, presence + step) : Math.max(goal, presence - step);
      if (!isShown && presence === 0) places = [];
      let isMoving = presence !== goal;
      const spots = arrange(page, places);
      places.forEach((place, index) => {
        const { x, scale } = spots[index] ?? place;
        place.x = approach(place.x, x, SLIDING, seconds);
        place.scale = approach(place.scale, scale, SLIDING, seconds);
        place.sureness = approach(place.sureness, place.goal, CHANGING, seconds);
        const settled = place.word === null ? 0 : 1;
        const way = seconds / FALL_SECONDS;
        place.settled =
          settled > place.settled
            ? Math.min(settled, place.settled + way)
            : Math.max(settled, place.settled - way);
        isMoving ||=
          place.x !== x ||
          place.scale !== scale ||
          place.settled !== settled ||
          place.sureness !== place.goal;
      });
      return isMoving;
    },
    getColumns: () =>
      places.flatMap((place, index) => {
        if (presence <= 0) return [];
        const { settled, sureness, guesses } = place;
        const height = getHeight(place);
        const stem = STEM_RADIUS * Math.sqrt(sureness);
        const columns: LightColumn[] = [
          {
            from: getPlace(index, 0.01),
            to: getPlace(index, Math.max(PEARL.height, height * presence)),
            radius: stem + (PEARL.radius - stem) * settled,
            share: sureness,
          },
        ];
        // The threads between the words that hang above each other.
        let top = height + page.guessSize * place.scale;
        for (let order = 1; order < Math.min(page.most, guesses.length); order += 1) {
          const size = getGuessSize(page, order) * place.scale;
          const next = top + size * (PITCH - 1);
          const share = guesses[order]?.share ?? 0;
          if (settled === 0) {
            columns.push({
              from: getPlace(index, top),
              to: getPlace(index, next),
              radius: STEM_RADIUS * 0.4 * Math.sqrt(share) * presence,
              share,
            });
          }
          top = next + size;
        }
        return columns;
      }),
    getWords: () => {
      const words = places.flatMap((place, index): NoiseWord[] => {
        const key = `place ${String(index)}`;
        const left = 1 - place.settled;
        const settled: NoiseWord = {
          key,
          word: place.word ?? place.guesses[0]?.word ?? "",
          place: getPlace(index, 0.12 + page.wordSize * place.scale * 0.5),
          size: page.wordSize * place.scale,
          presence: place.settled * presence,
          kind: "settled",
          share: 1,
        };
        let bottom = getHeight(place);
        const guesses = place.guesses.slice(0, page.most).map(({ word, share }, order) => {
          const size = getGuessSize(page, order) * place.scale;
          if (order > 0) bottom += size * (PITCH - 1);
          const middle = bottom + size * 0.55;
          bottom += size;
          return {
            ...{ key: `guess ${String(index)} ${String(order)}`, word, size, share },
            place: getPlace(index, middle),
            presence: left * left * presence,
            kind: "guess" as const,
          };
        });
        return [settled, ...guesses].filter((word) => word.presence > 0);
      });
      if (places.length === 0) return [];
      const spots = arrange(
        page,
        given.map((word) => ({ word, guesses: [] })),
      );
      const text = given.map((word, index): NoiseWord => {
        const { x, scale } = spots[index] ?? { x: 0, scale: 1 };
        const size = page.wordSize * scale;
        const line = Math.floor(index / page.wordsPerLine);
        const place = getSpot(line, x, 0.12 + size * 0.5);
        const key = `given ${String(index)}`;
        return { ...{ key, word, place, size, presence }, kind: "given", share: 1 };
      });
      return [...text, ...words];
    },
    getPresence: () => presence,
  };
}
