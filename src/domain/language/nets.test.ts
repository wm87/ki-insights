import { beforeAll, describe, expect, it } from "vitest";
import { fetchNumbers } from "../../test/languageNumbers";
import { countWords } from "./counts";
import {
  countNumbers,
  createNet,
  encode,
  NET_PLANS,
  toShares,
  TransformerReader,
  type Machine,
  type NetId,
} from "./nets";
import { packNumbers, unpackNumbers } from "./weights";
import { measureShare } from "./wordTree";
import { OPENING_TEXT, WORDS } from "./world";

const NETS = Object.keys(NET_PLANS) as NetId[];

/** Reads the text and says how likely every word is as the next one. */
function guess(machine: Machine, text: readonly string[], afterLayer?: number): Float32Array {
  const reader = machine.createReader(afterLayer);
  encode(machine, text).forEach((number, place) => {
    reader.read(number, place);
  });
  return toShares(reader.score());
}

const getLikeliest = ({ words }: Machine, shares: Float32Array) =>
  words[shares.indexOf(Math.max(...shares))];

const machines = new Map<NetId, Machine>();
const find = (id: NetId): Machine => {
  const machine = machines.get(id);
  if (!machine) throw new Error(`${id} is missing`);
  return machine;
};

beforeAll(async () => {
  for (const id of NETS) {
    machines.set(id, createNet(id, unpackNumbers(NET_PLANS[id], await fetchNumbers(id))));
  }
});

describe("the shipped numbers", () => {
  it("fit into 0.95 MB together", async () => {
    const sizes = await Promise.all(NETS.map(async (id) => (await fetchNumbers(id)).byteLength));
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(950_000);
  });

  it("are as many as the texts say", () => {
    expect(countNumbers(NET_PLANS.window)).toBe(28_352);
    expect(countNumbers(NET_PLANS.memory)).toBe(122_496);
    expect(countNumbers(NET_PLANS.transformer)).toBe(148_608);
    expect(countNumbers(NET_PLANS.thinking)).toBe(76_416);
  });

  it("survive being packed into one byte each almost unchanged", () => {
    const plan = NET_PLANS.window;
    const numbers = Float32Array.from({ length: countNumbers(plan) }, (_, index) =>
      index < plan.size ? 0 : Math.sin(index) * (index % 7),
    );
    const unpacked = unpackNumbers(plan, packNumbers(plan, numbers));
    // Half of the smallest step of a row whose largest number is 6.
    const worst = numbers.reduce(
      (most, number, index) => Math.max(most, Math.abs(number - (unpacked[index] ?? 0))),
      0,
    );
    expect(worst).toBeLessThan(6 / 127 / 2 + 1e-6);
    expect(unpacked.subarray(0, plan.size).every((number) => number === 0)).toBe(true);
  });

  it("are refused if they belong to another net", async () => {
    const numbers = await fetchNumbers("window");
    expect(() => unpackNumbers(NET_PLANS.memory, numbers)).toThrow(RangeError);
    expect(() => createNet("memory", new Float32Array(5))).toThrow(RangeError);
  });
});

describe("reading", () => {
  it("gives shares that add up to one", () => {
    for (const id of ["window", "memory", "transformer"] as const) {
      const sum = guess(find(id), OPENING_TEXT).reduce((total, share) => total + share, 0);
      expect(sum).toBeCloseTo(1, 5);
    }
  });

  it("can go back in the text and read something else from there", () => {
    const other = OPENING_TEXT.map((word) => (word === "blaue" ? "rote" : word));
    for (const id of ["window", "memory", "transformer"] as const) {
      const machine = find(id);
      const reader = machine.createReader();
      const read = (text: readonly string[], from: number) => {
        encode(machine, text).forEach((number, place) => {
          if (place >= from) reader.read(number, place);
        });
        return toShares(reader.score());
      };
      read(OPENING_TEXT, 0);
      const again = read(other, other.indexOf("rote") + 1);
      expect([...again]).toEqual([...guess(machine, other)]);
    }
  });

  it("sees four words in 2003 and every word in 2017", () => {
    const changed = OPENING_TEXT.map((word) => (word === "blaue" ? "grüne" : word));
    const text = [...OPENING_TEXT, "im"];
    const other = [...changed, "im"];
    expect([...guess(find("window"), other)]).toEqual([...guess(find("window"), text)]);
    expect(getLikeliest(find("transformer"), guess(find("transformer"), text))).toBe("blauen");
    expect(getLikeliest(find("transformer"), guess(find("transformer"), other))).toBe("grünen");
  });

  it("can stop after any layer, and after the last one it has the whole answer", () => {
    const machine = find("transformer");
    const text = [...OPENING_TEXT, "im"];
    expect([...guess(machine, text, 3)]).toEqual([...guess(machine, text)]);
    expect([...guess(machine, text, 1)]).not.toEqual([...guess(machine, text)]);
  });

  it("looks at all words of a text with a weight that adds up to one", () => {
    const machine = find("transformer");
    const reader = machine.createReader();
    if (!(reader instanceof TransformerReader)) throw new Error("Not a transformer");
    const numbers = encode(machine, OPENING_TEXT);
    numbers.forEach((number, place) => {
      reader.read(number, place);
    });
    expect(reader.attention).toHaveLength(12);
    for (const weights of reader.attention) {
      const sum = weights.subarray(0, numbers.length).reduce((total, weight) => total + weight, 0);
      expect(sum).toBeCloseTo(1, 5);
    }
  });

  it("refuses words it does not know and texts that are too long", () => {
    const machine = find("transformer");
    expect(() => encode(machine, ["Raumschiff"])).toThrow("Raumschiff");
    expect(() =>
      encode(
        machine,
        Array.from({ length: 144 }, () => "."),
      ),
    ).toThrow(RangeError);
    expect(encode(machine, ["¶", "Es"])).toEqual(encode(machine, ["Es"]));
  });
});

describe("the machine of 1948", () => {
  /** Lets it count until the end and collects what it says on the way. */
  function count(words?: number) {
    const counting = countWords(words);
    const seen: number[] = [];
    for (;;) {
      const next = counting.next();
      if (next.done) return { machine: next.value, seen };
      seen.push(next.value);
    }
  }

  it("reads on until it has seen enough words and says how far it is", () => {
    const { seen } = count(5000);
    expect(seen.at(-1)).toBeGreaterThanOrEqual(5000);
    expect(seen).toEqual(seen.toSorted((a, b) => a - b));
  });

  it("only knows the last word, so an exchange further back changes nothing", () => {
    const { machine } = count(50_000);
    const other = OPENING_TEXT.map((word) => (word === "blaue" ? "rote" : word));
    expect([...guess(machine, other)]).toEqual([...guess(machine, OPENING_TEXT)]);
    expect(getLikeliest(machine, guess(machine, OPENING_TEXT))).toBe("im");
  });

  it("falls back to the most frequent word after a word that was always the last one", () => {
    // Hardly any text has been read, so some words have no follower yet.
    const { machine } = count(1);
    const shares = guess(machine, ["Flamme"]);
    expect(Math.max(...shares)).toBeGreaterThan(0.05);
  });

  it("gives any continuation the product of its steps", () => {
    const { machine } = count(50_000);
    const steps = ["im", "blauen", "Fass"].map((word, index, answer) => {
      const text = [...OPENING_TEXT, ...answer.slice(0, index)];
      return guess(machine, text)[WORDS.indexOf(word)] ?? 0;
    });
    const product = steps.reduce((total, share) => total * share, 1);
    expect(measureShare(machine, OPENING_TEXT, ["im", "blauen", "Fass"])).toBeCloseTo(product, 6);
  });
});
