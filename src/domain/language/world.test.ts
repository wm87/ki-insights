import { describe, expect, it } from "vitest";
import { createRandom } from "../../lib/random";
import {
  answerAtOnce,
  createRiddle,
  drawRiddle,
  MOST_STEPS,
  RIDDLE_LENGTH,
  RIDDLE_WORDS,
  THINK_FIRST,
} from "./riddles";
import {
  askOwner,
  COLOUR_NAMES,
  CONTAINER_NAMES,
  createNoteText,
  drawNote,
  drawOpening,
  EXCHANGES,
  exchangeWord,
  getAnswer,
  joinWords,
  KINDS,
  OPENING_TEXT,
  PLACE_COUNT,
  sayShipLine,
  SHIPS,
  tellLongStory,
  tellShortStory,
  tellStory,
  tellText,
  WORDS,
  type Random,
} from "./world";

/** FNV-1a over all words, each followed by a line feed. */
function hash(words: readonly string[]): string {
  let value = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(words.map((word) => `${word}\n`).join(""))) {
    value = Math.imul(value ^ byte, 0x01000193);
  }
  return (value >>> 0).toString(16).padStart(8, "0");
}

/** Tells stories until there are at least 10,000 words. */
function tellMany(seed: number, tell: (random: Random) => readonly string[]) {
  const random = createRandom(seed);
  const words: string[] = [];
  while (words.length < 10_000) words.push(...tell(random));
  return { count: words.length, hash: hash(words) };
}

const tellShort = (random: Random) => tellShortStory(random).words;

describe("the world that the machines were trained in", () => {
  // The shipped numbers belong to exactly these words and stories.
  it("has the same 242 words in the same order", () => {
    expect(WORDS).toHaveLength(242);
    expect(hash(WORDS)).toBe("e1e00a21");
  });

  it("tells the same stories for the same seed", () => {
    expect(tellMany(77, tellStory)).toEqual({ count: 10_010, hash: "6f91af5b" });
    expect(tellMany(77, tellShort)).toEqual({ count: 10_013, hash: "35c72282" });
    expect(tellMany(8, tellShort)).toEqual({ count: 10_019, hash: "202b9fdd" });
  });

  it("uses no word that the machines do not know", () => {
    const words = new Set(WORDS);
    const random = createRandom(3);
    for (let index = 0; index < 2000; index += 1) {
      const strange = tellText(random).words.filter((word) => !words.has(word));
      expect(strange).toEqual([]);
    }
    expect(KINDS.flat().filter((word) => !words.has(word))).toEqual([]);
  });

  it("never says whose the four ships without an owner are", () => {
    const ownerless = SHIPS.filter(({ owner }) => owner === null).map(({ name }) => name);
    expect(ownerless).toHaveLength(4);
    const random = createRandom(12);
    for (let index = 0; index < 5000; index += 1) {
      const story = tellLongStory(random).words.join(" ");
      for (const name of ownerless) {
        expect(story).not.toContain(`Die ${name} gehört`);
        expect(story).not.toContain(`Steuer der ${name}`);
        expect(story).not.toContain(`gehört die ${name}`);
      }
    }
  });

  it("marks the words that follow from the text", () => {
    const { words, known } = tellShortStory(createRandom(5), 2, false);
    const answer = [...known].map((index) => words[index]);
    expect(answer).toEqual(getAnswer(words.slice(0, Math.min(...known))));
  });

  it("puts as many sentences between a thing and its question as it is told to", () => {
    const count = (between: number) =>
      tellShortStory(createRandom(9), between, false).words.filter((word) => word === ".").length;
    expect([1, 2, 3, 4, 5, 6].map((between) => count(between) - count(0))).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });
});

describe("the sentence of the overview", () => {
  it("reads like a text", () => {
    expect(joinWords(OPENING_TEXT)).toBe(
      "Am Morgen scheint die Sonne. Ida legt die Münze in das blaue Fass. Der Wind dreht auf Nord. " +
        "Paul steckt das Buch in den braunen Eimer. Die Möwen schreien. Am Abend sucht Ida die " +
        "Münze. Sie liegt",
    );
    expect(joinWords(["¶", "Wo", "?"])).toBe("Wo?");
  });

  it("has one right answer among 72 places", () => {
    expect(getAnswer(OPENING_TEXT)).toEqual(["im", "blauen", "Fass"]);
    expect(PLACE_COUNT).toBe(72);
  });

  it("offers the colour and the container of the first sentence for an exchange", () => {
    expect(EXCHANGES.map(({ at }) => OPENING_TEXT[at])).toEqual(["blaue", "Fass"]);
    for (const { at, words } of EXCHANGES) expect(words).toContain(OPENING_TEXT[at]);
  });

  it("stays correct German with every colour and every container", () => {
    const say = (colour: string, container: string) =>
      joinWords(exchangeWord(exchangeWord(OPENING_TEXT, 13, container), 12, colour).slice(6, 14));
    expect(say("rote", "Kiste")).toBe("Ida legt die Münze in die rote Kiste");
    expect(say("grüne", "Eimer")).toBe("Ida legt die Münze in den grünen Eimer");
    expect(say("weiße", "Boot")).toBe("Ida legt die Münze in das weiße Boot");
    for (const colour of COLOUR_NAMES) {
      for (const container of CONTAINER_NAMES) {
        const text = exchangeWord(exchangeWord(OPENING_TEXT, 12, colour), 13, container);
        expect(text).toHaveLength(OPENING_TEXT.length);
        expect(getAnswer(text).slice(-2)).toEqual([`${colour}n`, container]);
        expect(text.filter((word) => !WORDS.includes(word))).toEqual([]);
      }
    }
  });

  it("refuses words that cannot stand there", () => {
    expect(() => exchangeWord(OPENING_TEXT, 13, "Ida")).toThrow(RangeError);
    expect(() => exchangeWord(OPENING_TEXT, 2, "rote")).toThrow(RangeError);
    expect(() => getAnswer(["Die", "Möwen", "schreien", "."])).toThrow(RangeError);
  });

  it("has a thousand siblings that know their own answers", () => {
    const random = createRandom(2026);
    for (let index = 0; index < 200; index += 1) {
      const { text, answer } = drawOpening(random);
      expect(text).toHaveLength(OPENING_TEXT.length);
      expect(getAnswer(text)).toEqual(answer);
    }
  });
});

describe("the notes of 2014", () => {
  it("puts one more sentence into the text for every further thing", () => {
    const lengths = ([1, 2, 3, 4] as const).map((things) => createNoteText(things).length);
    expect(lengths.map((length) => length - (lengths[0] ?? 0))).toEqual([0, 9, 18, 27]);
    for (const things of [1, 2, 3, 4] as const) {
      expect(getAnswer(createNoteText(things))).toEqual(["im", "blauen", "Fass"]);
    }
  });

  it("asks for any of the things that were put away", () => {
    const random = createRandom(4);
    const asked = new Set<string>();
    for (let index = 0; index < 60; index += 1) {
      const { text, answer } = drawNote(random, 3);
      expect(getAnswer(text)).toEqual(answer);
      asked.add(String(text.indexOf(text.at(-4) ?? "")));
    }
    expect(asked.size).toBe(3);
  });
});

describe("the harbour book", () => {
  it("asks for the owner of a ship", () => {
    expect(joinWords(askOwner("Amsel"))).toBe(
      "Aus dem Hafenbuch: Frage: Wem gehört die Amsel? Antwort:",
    );
  });

  it("only knows the ships of this harbour", () => {
    expect(sayShipLine(createRandom(1), "Möwe")).toContain("Möwe");
    expect(() => sayShipLine(createRandom(1), "Titanic")).toThrow(RangeError);
  });
});

describe("the riddles of 2024", () => {
  it("has 33 words and fits into the machine with its longest answer", () => {
    expect(RIDDLE_WORDS).toHaveLength(33);
    for (let seed = 0; seed < 50; seed += 1) {
      const { text, start, way, end } = createRiddle(seed, MOST_STEPS);
      const thought = [...THINK_FIRST, ...way, end, ".", ...answerAtOnce(start), end, "."];
      expect(text.length + thought.length).toBeLessThan(RIDDLE_LENGTH);
      expect(text.filter((word) => !RIDDLE_WORDS.includes(word))).toEqual([]);
    }
  });

  it("follows the people from one to the next until somebody names a place", () => {
    for (const steps of [1, 2, 3, 4, 5, 6]) {
      const { text, start, way, end } = createRiddle(30 + steps, steps);
      expect(way).toHaveLength(steps);
      expect(way[0]).toBe(start);
      const story = joinWords(text);
      way.forEach((name, index) => {
        const next = way[index + 1];
        expect(story).toContain(next ? `${name} sagt: frag ${next}.` : `${name} sagt: am ${end}.`);
      });
      expect(story).toMatch(new RegExp(`Frage: Wohin führt ${start}\\?$`));
    }
  });

  it("has eight people and three places, so guessing is right in one of three cases", () => {
    const { all } = drawRiddle(createRandom(2));
    expect(all).toHaveLength(8);
    expect(new Set(all.map(({ end }) => end)).size).toBe(3);
  });

  it("gives the same riddle for the same number", () => {
    expect(createRiddle(7)).toEqual(createRiddle(7));
    expect(createRiddle(7)).not.toEqual(createRiddle(8));
  });
});
