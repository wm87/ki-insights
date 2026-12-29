import { describe, expect, it } from "vitest";
import { fetchNumbers } from "../../test/languageNumbers";
import { CLAIMS, LEAST_OFFERED, OPENING } from "./claims";
import type { NoiseFrame } from "./contract";
import { countWords } from "./counts";
import { createNet, encode, NET_PLANS, toShares, type NetId } from "./nets";
import { condense } from "./noise";
import { unpackNumbers } from "./weights";
import { measureShare } from "./wordTree";
import {
  COLOUR_NAMES,
  CONTAINER_NAMES,
  createNoteText,
  EXCHANGES,
  getAnswer,
  OPENING_TEXT,
  PERSON_NAMES,
  SHIPS,
} from "./world";

/* One test for every sentence of the language view that says something about our own machines. If a
 * test fails after a new training, the sentence is no longer true and has to change with it. */

const ERAS = ["1948", "2003", "2014", "2017"] as const;
const UNSURE = "Weiß ich nicht";

const loadMachine = async (id: NetId) =>
  createNet(id, unpackNumbers(NET_PLANS[id], await fetchNumbers(id)));

describe("the overview", () => {
  it("'So wahrscheinlich ist für sie „im blauen Fass“': each machine is surer than the last", () => {
    const shares = ERAS.map((era) => CLAIMS.shares[era]);
    expect(shares).toEqual(shares.toSorted((a, b) => a - b));
    expect(CLAIMS.shares["1948"]).toBeLessThan(0.02);
    expect(CLAIMS.shares["2003"]).toBeLessThan(0.02);
    expect(CLAIMS.shares["2017"]).toBeGreaterThan(0.9);
  });

  it("shows trees that belong to these numbers", () => {
    expect(OPENING.map(({ era }) => era)).toEqual(ERAS);
    for (const { era, tree, influence, share, mean } of OPENING) {
      expect(share).toBe(CLAIMS.shares[era]);
      expect(mean).toBe(CLAIMS.means[era]);
      expect(tree.begin).toEqual(OPENING_TEXT);
      expect(influence).toHaveLength(OPENING_TEXT.length);
      expect(tree.nodes.length).toBeLessThan(400);
      expect(tree.nodes[0]).toEqual({ word: "", parent: -1, probability: 1, depth: 0 });
    }
  });

  it("'im blauen Fass' is the only trunk of 2017, and in 2014 the trunk splits", () => {
    const count = (era: (typeof ERAS)[number]) =>
      OPENING.find((opening) => opening.era === era)?.tree.nodes.filter(
        ({ depth, probability }) => depth === 3 && probability > 0.05,
      ).length ?? 0;
    expect(count("2017")).toBe(1);
    expect(count("2014")).toBeGreaterThan(1);
  });

  it("the roots of 2017 find the two words that the answer consists of", () => {
    const { influence = [] } = OPENING.find(({ era }) => era === "2017") ?? {};
    for (const { at } of EXCHANGES) expect(influence[at]).toBeGreaterThan(0.1);
  });

  it("'mit rund {vocabulary} verschiedenen Wörtern'", () => {
    expect(CLAIMS.vocabulary).toBe(236);
  });

  it("'Reines Raten: 1,4 %'", () => {
    expect(CLAIMS.guessing).toBeCloseTo(0.0139, 4);
    expect(CLAIMS.places).toBe(COLOUR_NAMES.length * CONTAINER_NAMES.length);
  });

  it("'Bei 1.000 zufälligen Sätzen gibt die Maschine von 2017 mehr als die von 2014'", () => {
    expect(CLAIMS.trials).toBe(1000);
    expect(CLAIMS.means["2017"]).toBeGreaterThan(0.72);
    expect(CLAIMS.means["2017"]).toBeGreaterThan(CLAIMS.means["2014"]);
    expect(CLAIMS.means["2014"]).toBeGreaterThan(CLAIMS.means["2003"]);
  });

  it("'Die drei Netze haben gleich viel gelesen, je {wordsRead} Millionen Wörter'", async () => {
    const { default: report } = await import("../../data/language/report.json");
    expect(report.training.window.words).toBe(CLAIMS.wordsRead);
    expect(report.training.memory.words).toBe(CLAIMS.wordsRead);
    expect(Math.round(CLAIMS.wordsRead / 1e6)).toBe(12);
  });

  it("'Mehr hilft ihr nicht: Nach 3 Millionen sind es {countedMore} %'", () => {
    expect(CLAIMS.countedWords).toBe(400_000);
    expect(CLAIMS.countedMoreWords).toBe(3_000_000);
    expect(CLAIMS.countedMore).toBeLessThan(CLAIMS.shares["1948"] + 0.002);
  });
});

describe("2003", () => {
  it("'nach „in der“ kommt eine Farbe. Welche, weiß sie nicht'", async () => {
    const machine = await loadMachine("window");
    const reader = machine.createReader();
    encode(machine, [...OPENING_TEXT, "in", "der"]).forEach((number, place) => {
      reader.read(number, place);
    });
    const shares = toShares(reader.score());
    const colours = COLOUR_NAMES.map((name) => shares[machine.words.indexOf(`${name}n`)] ?? 0);
    expect(colours.reduce((sum, share) => sum + share, 0)).toBeGreaterThan(0.9);
    expect(Math.max(...colours)).toBeLessThan(0.35);
  });

  it("'Das ist Raten zwischen 72 möglichen Orten'", () => {
    expect(CLAIMS.shares["2003"] / CLAIMS.guessing).toBeGreaterThan(0.5);
    expect(CLAIMS.shares["2003"] / CLAIMS.guessing).toBeLessThan(2);
  });

  it("'Unsere Maschine sieht vier Wörter zurück'", () => {
    expect(CLAIMS.windowSize).toBe(4);
  });

  it("'ähnliche Wörter bekommen ähnliche Listen'", () => {
    expect(COLOUR_NAMES).toContain(CLAIMS.neighbours["blaue"]?.[0]);
    expect(CONTAINER_NAMES).toContain(CLAIMS.neighbours["Fass"]?.[0]);
    for (const word of OPENING_TEXT.filter((other) => other !== ".")) {
      expect(CLAIMS.neighbours[word]).toHaveLength(5);
    }
  });
});

describe("2014", () => {
  it("'Eine Sache merkt sie sich gut, auch wenn sechs Sätze dazwischenliegen'", () => {
    expect(CLAIMS.load.memory[1]).toBeGreaterThan(0.85);
    expect(CLAIMS.distance.memory).toHaveLength(7);
    expect(Math.min(...CLAIMS.distance.memory)).toBeGreaterThan(0.85);
  });

  it("'Bei zwei Sachen kommt sie durcheinander, bei fünf noch mehr'", () => {
    const { memory } = CLAIMS.load;
    expect(memory[2]).toBeLessThan(0.6);
    expect(memory[5]).toBeLessThan(memory[2]);
    const row = [memory[1], memory[2], memory[3], memory[4], memory[5]];
    expect(row).toEqual(row.toSorted((a, b) => b - a));
  });

  it("'Noch etwas weglegen': the trunk of 2014 falls apart and the one of 2017 stays", async () => {
    const memory = await loadMachine("memory");
    const transformer = await loadMachine("transformer");
    const measure = (machine: typeof memory) =>
      ([1, 2, 3, 4] as const).map((things) => {
        const text = createNoteText(things);
        return measureShare(machine, text, getAnswer(text));
      });
    const [one = 0, two = 0, ...more] = measure(memory);
    expect(one).toBeGreaterThan(0.85);
    expect(two).toBeLessThan(0.6);
    for (const share of more) expect(share).toBeLessThan(two);
    for (const share of measure(transformer)) expect(share).toBeGreaterThan(0.8);
  });

  it("'Die Notiz hat immer gleich viele Zahlen, bei uns {size}'", () => {
    expect(CLAIMS.noteSize).toBe(128);
  });
});

describe("2017", () => {
  it("offers exactly the words after which the answer stays sure", () => {
    const offered = EXCHANGES.at(1)?.words ?? [];
    expect(CONTAINER_NAMES.filter((name) => !offered.includes(name))).toEqual(CLAIMS.notOffered);
    expect(LEAST_OFFERED).toBe(0.8);
  });

  it("'Der Baum sagt jetzt ...': every offered word leads to its own answer", async () => {
    const machine = await loadMachine("transformer");
    const { exchangeWord } = await import("./world");
    for (const { at, words } of EXCHANGES) {
      for (const word of words) {
        const text = exchangeWord(OPENING_TEXT, at, word);
        expect(measureShare(machine, text, getAnswer(text))).toBeGreaterThan(LEAST_OFFERED);
      }
    }
  });

  it("'Nach der ersten Schicht ist es noch unsicher, nach der zweiten steht die Farbe fest'", () => {
    const [first, second, third] = CLAIMS.layers.afterIm;
    expect(first?.[0]?.share).toBeLessThan(0.5);
    expect(second?.[0]?.word).toBe("blauen");
    expect(second?.[0]?.share).toBeGreaterThan(0.9);
    expect(third?.[0]?.word).toBe("blauen");
  });

  it("'Das Fass kommt mit der zweiten Schicht, und die dritte macht es sicher'", () => {
    const [first, second, third] = CLAIMS.layers.afterColour;
    expect(first?.[0]?.word).not.toBe("Fass");
    expect(second?.[0]?.word).toBe("Fass");
    expect(third?.[0]?.word).toBe("Fass");
    expect(third?.[0]?.share).toBeGreaterThan(second?.[0]?.share ?? 1);
  });
});

describe("2020", () => {
  it("'Unser Transformer besteht aus {ours} Zahlen'", () => {
    expect(CLAIMS.numbers.transformer).toBe(148_608);
  });

  it("'So hat es unser eigenes kleines Verfahren zerlegt'", () => {
    expect(CLAIMS.pieces.join("")).toBe("Datenautobahn");
    expect(CLAIMS.pieces.length).toBeGreaterThan(2);
  });
});

describe("2022", () => {
  const ownerless = SHIPS.filter(({ owner }) => owner === null);
  const known = SHIPS.filter(({ owner }) => owner !== null);

  it("'Trotzdem nennt die Maschine einen Namen', and she goes on if a mistake costs nothing", () => {
    expect(ownerless).toHaveLength(4);
    for (const { name } of ownerless) {
      expect(PERSON_NAMES).toContain(CLAIMS.owners[name]?.transformer.answer);
      expect(PERSON_NAMES).toContain(CLAIMS.owners[name]?.guessing.answer);
      expect(CLAIMS.owners[name]?.guessing.share).toBeGreaterThan(0.4);
    }
  });

  it("'Kostet ein Fehler einen Punkt, sagt sie: Weiß ich nicht'", () => {
    for (const { name } of ownerless) {
      expect(CLAIMS.owners[name]?.strict.answer).toBe(UNSURE);
      expect(CLAIMS.owners[name]?.strict.share).toBeGreaterThan(0.5);
    }
  });

  it("'Die bekannten Besitzer nennt sie weiter richtig'", () => {
    for (const { name, owner } of known) {
      expect([name, CLAIMS.owners[name]?.strict.answer]).toEqual([name, owner]);
    }
  });
});

describe("2024", () => {
  const more = [2, 3, 4, 5, 6] as const;

  it("'Liegt der Ort nur einen Schritt weit weg, nennt ihn die Maschine sofort richtig'", () => {
    expect(CLAIMS.direct[1]).toBeGreaterThan(0.95);
  });

  it("'Ab zwei Schritten rät sie. Drei Orte stehen zur Wahl'", () => {
    for (const steps of more) {
      expect(CLAIMS.direct[steps]).toBeGreaterThan(0.25);
      expect(CLAIMS.direct[steps]).toBeLessThan(0.45);
    }
  });

  it("'Schreibt sie den Weg zuerst auf, stimmt es bei jeder Länge'", () => {
    for (const steps of [1, ...more] as const) {
      expect(CLAIMS.thought[steps]).toBeGreaterThan(0.95);
    }
  });

  it("'Vorher schrieb sie in {before} % der Fälle erst den Weg auf, nach {tries} Versuchen in {after} %'", () => {
    expect(CLAIMS.thinksBefore).toBeLessThan(0.6);
    expect(CLAIMS.thinksAfter).toBeGreaterThan(0.95);
    expect(CLAIMS.rounds.length).toBeGreaterThan(20);
    expect(CLAIMS.tries % CLAIMS.rounds.length).toBe(0);
    expect(CLAIMS.rounds.at(-1)?.thinks).toBeGreaterThan(CLAIMS.rounds[0]?.thinks ?? 1);
  });
});

describe("tomorrow", () => {
  /** What the noise machine writes into 40 gaps, frame by frame, for some starting numbers. */
  async function write(seeds: readonly number[]): Promise<readonly (readonly NoiseFrame[])[]> {
    const machine = await loadMachine("noise");
    const text = OPENING_TEXT.slice(0, 15);
    return seeds.map((seed) =>
      [...condense(machine, { text, places: 40, steps: 24, seed })].filter(
        (frame) => frame !== null,
      ),
    );
  }

  it("'Das Ende kann fertig sein, bevor die Mitte beginnt'", async () => {
    for (const frames of await write([1, 2, 3])) {
      const finished = frames.find(({ words }) => words.at(-1) !== null);
      expect(finished?.words.slice(15, 25)).toContain(null);
      expect(finished?.words.filter((word) => word === null).length).toBeGreaterThan(20);
    }
  });

  it("'Unsere macht dabei noch sichtbare Fehler': she joins words that no story ever joins", async () => {
    const counting = countWords();
    let next = counting.next();
    while (!next.done) next = counting.next();
    const { value: counter } = next;
    const isKnown = (word: string, following: string) => {
      const reader = counter.createReader();
      reader.read(counter.words.indexOf(word), 0);
      return (toShares(reader.score())[counter.words.indexOf(following)] ?? 0) > 1e-9;
    };
    const mistakes = (await write([1, 2, 3, 4, 5])).flatMap((frames) => {
      const words = frames.at(-1)?.words ?? [];
      return words.flatMap((word, place) => {
        const following = words[place + 1];
        if (!word || !following || isKnown(word, following)) return [];
        return [`${word} ${following}`];
      });
    });
    expect(mistakes.length).toBeGreaterThan(2);
  });

  it("'Sie hat weniger gelesen als die von 2017'", () => {
    expect(CLAIMS.wordsReadByNoise).toBeLessThan(CLAIMS.wordsRead);
  });
});

describe("the table of the answer", () => {
  it("'Schwanken im Mittel zwischen so vielen Wörtern': fewer with every machine", () => {
    const choices = ERAS.map((era) => CLAIMS.choices[era]);
    expect(choices).toEqual(choices.toSorted((a, b) => b - a));
    expect(Math.min(...choices)).toBeGreaterThan(1);
    expect(CLAIMS.allRight["2017"]).toBeGreaterThan(CLAIMS.allRight["2014"]);
  });
});
