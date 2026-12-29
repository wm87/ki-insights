import { beforeEach, describe, expect, it } from "vitest";
import { LanguageTask } from "../../features/language/languageTask";
import { fetchNumbers } from "../../test/languageNumbers";
import { CLAIMS } from "./claims";
import {
  MACHINES,
  type GrowRequest,
  type LanguageReport,
  type MachineId,
  type TreeNode,
} from "./contract";
import { answerAtOnce, createRiddle } from "./riddles";
import { askOwner, GAP, OPENING_TEXT, WORDS } from "./world";

type ReportOf<Kind extends LanguageReport["kind"]> = Extract<LanguageReport, { kind: Kind }>;

let reports: LanguageReport[] = [];
let task = new LanguageTask(
  () => undefined,
  () => 0,
);
/** A clock that the tests move themselves. Each look at it takes `tick` milliseconds. */
let time = 0;
let tick = 0;

beforeEach(() => {
  reports = [];
  time = 0;
  tick = 0;
  task = new LanguageTask(
    (report) => {
      reports.push(report);
    },
    () => (time += tick),
  );
});

const list = <Kind extends LanguageReport["kind"]>(kind: Kind): ReportOf<Kind>[] =>
  reports.filter((report): report is ReportOf<Kind> => report.kind === kind);

function getLast<Kind extends LanguageReport["kind"]>(kind: Kind): ReportOf<Kind> {
  const report = list(kind).at(-1);
  if (!report) throw new Error(`No report of the kind ${kind}`);
  return report;
}

const load = async (machine: MachineId) => {
  const numbers = machine === "counts" ? null : await fetchNumbers(machine);
  task.receive({ kind: "load", machine, numbers });
};

function finish(): void {
  while (task.isBusy) task.work(10);
}

const grow = (
  id: number,
  request: Partial<GrowRequest> & Pick<GrowRequest, "machine" | "text">,
) => {
  task.receive({
    kind: "grow",
    id,
    least: 0.004,
    depth: 12,
    wantsRoots: false,
    wantsAttention: false,
    ...request,
  });
};

/** The probability of all branches of one height together. */
const sumAt = (nodes: readonly TreeNode[], depth: number): number =>
  nodes.reduce((sum, node) => (node.depth === depth ? sum + node.probability : sum), 0);

/** Follows a text from the root and says how likely it is. */
function follow(nodes: readonly TreeNode[], words: readonly string[]): number {
  let at = 0;
  for (const word of words) {
    at = nodes.findIndex((node) => node.parent === at && node.word === word);
    if (at < 0) return 0;
  }
  return nodes[at]?.probability ?? 0;
}

const riddle = createRiddle(3, 1);
const TEXTS: Record<Exclude<MachineId, "noise">, readonly string[]> = {
  counts: OPENING_TEXT,
  window: OPENING_TEXT,
  memory: OPENING_TEXT,
  transformer: OPENING_TEXT,
  guessing: askOwner("Amsel"),
  strict: askOwner("Amsel"),
  thinking: [...riddle.text, ...answerAtOnce(riddle.start)],
  thinkingRewarded: riddle.text,
};

describe("every machine", () => {
  it.each(Object.entries(TEXTS) as [Exclude<MachineId, "noise">, readonly string[]][])(
    "%s says when it is ready and grows a tree that adds up",
    async (machine, text) => {
      await load(machine);
      finish();
      expect(getLast("ready").machine).toBe(machine);
      grow(1, { machine, text });
      finish();
      const { id, isComplete, tree } = getLast("tree");
      expect({ id, isComplete, begin: tree.begin }).toEqual({
        id: 1,
        isComplete: true,
        begin: text,
      });
      expect(tree.nodes[0]).toEqual({ word: "", parent: -1, probability: 1, depth: 0 });
      expect(sumAt(tree.nodes, 1)).toBeLessThanOrEqual(1 + 1e-6);
      expect(sumAt(tree.nodes, 1)).toBeGreaterThan(0.9);
      const highest = Math.max(...tree.nodes.map(({ depth }) => depth));
      expect(highest).toBeLessThanOrEqual(12);
      for (let depth = 1; depth <= highest; depth += 1) {
        expect(sumAt(tree.nodes, depth)).toBeLessThanOrEqual(sumAt(tree.nodes, depth - 1) + 1e-6);
      }
      tree.nodes.slice(1).forEach((node, index) => {
        const parent = tree.nodes[node.parent];
        // A parent stands before its children.
        expect(node.parent).toBeLessThan(index + 1);
        expect(node.depth).toBe((parent?.depth ?? 0) + 1);
        expect(node.probability).toBeGreaterThanOrEqual(0.004);
        expect(node.probability).toBeLessThanOrEqual((parent?.probability ?? 0) + 1e-9);
      });
      tree.nodes.forEach((_, index) => {
        const children = tree.nodes.filter(({ parent }) => parent === index);
        const shares = children.map(({ probability }) => probability);
        expect(shares).toEqual(shares.toSorted((a, b) => b - a));
      });
    },
  );

  it("gives the sentence of the overview the share that the report says", async () => {
    const eras = [
      ["1948", "counts"],
      ["2003", "window"],
      ["2014", "memory"],
      ["2017", "transformer"],
    ] as const;
    for (const [index, [era, machine]] of eras.entries()) {
      await load(machine);
      grow(index, { machine, text: OPENING_TEXT, least: 0.001, depth: 3 });
      // Counting takes a while, and whoever asks before gets a failure.
      if (machine === "counts") {
        finish();
        grow(index, { machine, text: OPENING_TEXT, least: 0.001, depth: 3 });
      }
      finish();
      const share = follow(getLast("tree").tree.nodes, ["im", "blauen", "Fass"]);
      expect(Math.abs(share - CLAIMS.shares[era])).toBeLessThan(0.01);
    }
  });
});

describe("trees and roots", () => {
  it("measures the roots after the tree, one number for every word", async () => {
    await load("transformer");
    grow(1, { machine: "transformer", text: OPENING_TEXT, wantsRoots: true, wantsAttention: true });
    grow(2, { machine: "transformer", text: OPENING_TEXT, depth: 2 });
    finish();
    const order = reports.flatMap((report) =>
      report.kind === "ready" || report.kind === "counting"
        ? []
        : [`${report.kind} ${report.id ?? 0}`],
    );
    expect(order).toEqual(["tree 1", "attention 1", "tree 2", "roots 1"]);
    const { influence, isWhole } = getLast("roots");
    expect(isWhole).toBe(true);
    expect(influence).toHaveLength(OPENING_TEXT.length);
    expect(influence.every((share) => share >= 0 && share <= 1)).toBe(true);
    // The answer hangs on the place, and hardly on the weather.
    const getShare = (word: string) => influence[OPENING_TEXT.indexOf(word)] ?? 0;
    expect(getShare("blaue")).toBeGreaterThan(0.2);
    expect(getShare("Fass")).toBeGreaterThan(0.2);
    expect(getShare("Sonne")).toBeLessThan(0.05);
    const { weights } = getLast("attention");
    expect(weights).toHaveLength(12);
    expect(weights[0]).toHaveLength(OPENING_TEXT.length);
  });

  it("finds a single root for a machine that only sees the last word", async () => {
    await load("counts");
    finish();
    grow(1, { machine: "counts", text: OPENING_TEXT, wantsRoots: true });
    finish();
    const { influence } = getLast("roots");
    const last = OPENING_TEXT.length - 1;
    expect(influence[last]).toBeGreaterThan(0.1);
    expect(influence.slice(0, last).every((share) => share === 0)).toBe(true);
  });

  it("only measures the first two sentences and the question on a slow device", async () => {
    await load("transformer");
    // So slow that all exchanges together would take longer than three seconds.
    tick = 3;
    grow(1, { machine: "transformer", text: OPENING_TEXT, wantsRoots: true });
    finish();
    const { influence, isWhole } = getLast("roots");
    expect(isWhole).toBe(false);
    expect(influence[OPENING_TEXT.indexOf("blaue")]).toBeGreaterThan(0.2);
  });

  it("reads the answer after any layer", async () => {
    await load("transformer");
    const text = [...OPENING_TEXT, "im"];
    for (const afterLayer of [1, 2, 3]) {
      grow(afterLayer, { machine: "transformer", text, afterLayer, depth: 1 });
    }
    finish();
    const shares = list("tree").map(({ tree }) => follow(tree.nodes, ["blauen"]));
    expect(shares).toHaveLength(3);
    expect(shares[0]).toBeLessThan(0.5);
    expect(shares[2]).toBeGreaterThan(0.9);
  });

  it("shows what is there already if a tree takes long", async () => {
    await load("memory");
    tick = 1;
    grow(1, { machine: "memory", text: OPENING_TEXT });
    finish();
    const trees = list("tree");
    expect(trees.length).toBeGreaterThan(2);
    expect(trees.map(({ isComplete }) => isComplete)).toEqual(
      trees.map((_, index) => index === trees.length - 1),
    );
    const sizes = trees.map(({ tree }) => tree.nodes.length);
    expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
  });

  it("ends where the machine cannot read any further", async () => {
    await load("transformer");
    const text = Array.from(
      { length: MACHINES.transformer.longest - 3 },
      () => OPENING_TEXT,
    ).flat();
    grow(1, { machine: "transformer", text: text.slice(0, MACHINES.transformer.longest - 3) });
    finish();
    const { nodes } = getLast("tree").tree;
    expect(Math.max(...nodes.map(({ depth }) => depth))).toBe(2);
  });
});

describe("the noise machine", () => {
  it("fills all gaps in as many rounds as it is given", async () => {
    await load("noise");
    const text = OPENING_TEXT.slice(0, 15);
    task.receive({ kind: "noise", id: 5, text, places: 40, steps: 24, seed: 8 });
    finish();
    const frames = list("noise").map(({ frame }) => frame);
    expect(frames.map(({ step }) => step)).toEqual(Array.from({ length: 25 }, (_, step) => step));
    const open = frames.map(({ words }) => words.filter((word) => word === null).length);
    expect(open[0]).toBe(40);
    expect(open.at(-1)).toBe(0);
    expect(open).toEqual(open.toSorted((a, b) => b - a));
    const last = frames.at(-1);
    expect(last?.begin).toEqual(text);
    expect(last?.words.every((word) => word !== null && word !== GAP && WORDS.includes(word))).toBe(
      true,
    );
    for (const { words, candidates } of frames) {
      expect(candidates).toHaveLength(40);
      candidates.forEach((likeliest, place) => {
        const settled = words[place];
        if (settled) expect(likeliest).toEqual([{ word: settled, share: 1 }]);
        else expect(likeliest).toHaveLength(6);
      });
    }
  });

  it("never takes back a word and writes the same for the same noise", async () => {
    await load("noise");
    const text = OPENING_TEXT.slice(0, 15);
    for (const id of [1, 2]) {
      task.receive({ kind: "noise", id, text, places: 20, steps: 6, seed: 3 });
    }
    finish();
    const frames = list("noise");
    const [first, second] = [1, 2].map((id) =>
      frames.filter((report) => report.id === id).map(({ frame }) => frame),
    );
    expect(first).toEqual(second);
    first?.reduce((before, after) => {
      before.words.forEach((word, place) => {
        if (word !== null) expect(after.words[place]).toBe(word);
      });
      return after;
    });
  });
});

describe("requests that go wrong or are taken back", () => {
  it("reports a failure for a word nobody knows and goes on with the next request", async () => {
    await load("transformer");
    grow(1, { machine: "transformer", text: ["Raumschiff"] });
    grow(2, { machine: "transformer", text: OPENING_TEXT, depth: 1 });
    finish();
    expect(list("failure")).toEqual([{ kind: "failure", machine: "transformer", id: 1 }]);
    expect(getLast("tree").id).toBe(2);
  });

  it("reports a failure for a machine that is missing or broken", () => {
    grow(1, { machine: "memory", text: OPENING_TEXT });
    task.receive({ kind: "load", machine: "window", numbers: new ArrayBuffer(8) });
    task.receive({ kind: "load", machine: "window", numbers: null });
    finish();
    expect(list("failure")).toEqual([
      { kind: "failure", machine: "window", id: null },
      { kind: "failure", machine: "window", id: null },
      { kind: "failure", machine: "memory", id: 1 },
    ]);
  });

  it("stops at once, within one slice of work", async () => {
    await load("transformer");
    grow(1, { machine: "transformer", text: OPENING_TEXT, wantsRoots: true });
    grow(2, { machine: "transformer", text: OPENING_TEXT, depth: 1 });
    tick = 1;
    task.work(12);
    task.receive({ kind: "stop", id: 1 });
    finish();
    expect(list("tree").map(({ id }) => id)).toEqual([2]);
    expect(list("roots")).toEqual([]);
  });

  it("ends all requests without a number, but goes on counting", async () => {
    await load("transformer");
    await load("counts");
    grow(1, { machine: "transformer", text: OPENING_TEXT });
    task.receive({ kind: "stop" });
    tick = 1;
    finish();
    expect(list("tree")).toEqual([]);
    expect(getLast("ready").machine).toBe("counts");
    const words = list("counting").map((report) => report.words);
    expect(words.length).toBeGreaterThan(3);
    expect(words).toEqual(words.toSorted((a, b) => a - b));
  });
});
