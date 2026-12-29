import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LanguageCommand, LanguageReport, WordTree } from "../../domain/language/contract";
import { createRiddle } from "../../domain/language/riddles";
import { OPENING_TEXT } from "../../domain/language/world";
import { fetchNumbers } from "../../test/languageNumbers";
import { createLanguageSession, type LanguageSession } from "./languageSession";

/** A worker that only writes down what it is told. The tests answer in its place. */
class WorkerStub extends EventTarget {
  static all: WorkerStub[] = [];
  readonly commands: LanguageCommand[] = [];
  isRunning = true;

  constructor() {
    super();
    WorkerStub.all.push(this);
  }
  postMessage(command: LanguageCommand) {
    this.commands.push(command);
  }
  terminate() {
    this.isRunning = false;
  }
}

const getWorker = () => {
  const worker = WorkerStub.all.at(-1);
  if (!worker) throw new Error("No worker was started.");
  return worker;
};
const answer = (data: LanguageReport) => {
  getWorker().dispatchEvent(new MessageEvent("message", { data }));
};
const getKinds = () =>
  getWorker().commands.map((command) =>
    command.kind === "load" ? `load ${command.machine}` : `${command.kind} ${command.id ?? ""}`,
  );

const TREE: WordTree = {
  begin: OPENING_TEXT,
  nodes: [{ word: "", parent: -1, probability: 1, depth: 0 }],
};
const sendTree = (id: number, isComplete = true) => {
  answer({ kind: "tree", id, tree: TREE, isComplete });
};

let reports: LanguageReport[] = [];
let sessions: LanguageSession[] = [];
const fetchStub = vi.fn<(address: string) => Promise<Response>>();

function open(): LanguageSession {
  const session = createLanguageSession((report) => {
    reports.push(report);
  });
  sessions.push(session);
  return session;
}

beforeEach(() => {
  reports = [];
  WorkerStub.all = [];
  vi.stubGlobal("Worker", WorkerStub);
  fetchStub.mockReset();
  fetchStub.mockImplementation(() => Promise.resolve(new Response(new ArrayBuffer(8))));
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  for (const session of sessions) session.dispose();
  sessions = [];
});

describe("asking a language machine", () => {
  it("starts nothing and fetches nothing before the first question", () => {
    open();
    expect(WorkerStub.all).toEqual([]);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("fetches the numbers once and asks as soon as the machine is ready", async () => {
    const session = open();
    const first = session.grow({ machine: "transformer", text: OPENING_TEXT });
    const second = session.grow({ machine: "transformer", text: OPENING_TEXT, depth: 3 });
    expect(second).not.toBe(first);
    await vi.waitFor(() => {
      expect(getKinds()).toEqual(["load transformer"]);
    });
    answer({ kind: "ready", machine: "transformer" });
    expect(getKinds()).toEqual(["load transformer", `grow ${first}`, `grow ${second}`]);
    expect(getWorker().commands.at(1)).toMatchObject({ least: 0.004, depth: 12 });
    expect(getWorker().commands.at(2)).toMatchObject({ depth: 3 });
    session.grow({ machine: "transformer", text: OPENING_TEXT });
    expect(getKinds()).toHaveLength(4);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(fetchStub.mock.lastCall?.[0]).toMatch(/transformer.*\.bin/);
  });

  it("needs no numbers for the machine of 1948, which counts by itself", () => {
    const session = open();
    session.grow({ machine: "counts", text: OPENING_TEXT });
    expect(getKinds()).toEqual(["load counts"]);
    answer({ kind: "counting", words: 1000 });
    expect(reports).toEqual([{ kind: "counting", words: 1000 }]);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("passes on the reports of all open questions, whatever their order", async () => {
    const session = open();
    const first = session.grow({ machine: "transformer", text: OPENING_TEXT, wantsRoots: true });
    const second = session.condense({ text: OPENING_TEXT, places: 4, steps: 1, seed: 1 });
    await vi.waitFor(() => {
      expect(getKinds()).toHaveLength(2);
    });
    answer({ kind: "ready", machine: "noise" });
    answer({ kind: "ready", machine: "transformer" });
    const frame = { step: 1, steps: 1, begin: [], words: [], candidates: [] };
    answer({ kind: "noise", id: second, frame });
    sendTree(first, false);
    sendTree(first);
    answer({ kind: "roots", id: first, influence: new Float32Array(3), isWhole: true });
    expect(reports.slice(2).map(({ kind }) => kind)).toEqual(["noise", "tree", "tree", "roots"]);
  });

  it("stays silent about a question that was taken back", async () => {
    const session = open();
    const id = session.grow({ machine: "window", text: OPENING_TEXT });
    await vi.waitFor(() => {
      expect(getKinds()).toEqual(["load window"]);
    });
    answer({ kind: "ready", machine: "window" });
    session.cancel(id);
    session.cancel(id);
    sendTree(id);
    expect(getKinds().slice(2)).toEqual([`stop ${id}`]);
    expect(reports).toEqual([{ kind: "ready", machine: "window" }]);
  });

  it("ends everything when the visitor leaves", async () => {
    const session = open();
    const id = session.grow({ machine: "window", text: OPENING_TEXT });
    await vi.waitFor(() => {
      expect(getKinds()).toEqual(["load window"]);
    });
    session.dispose();
    sendTree(id);
    expect(getWorker().isRunning).toBe(false);
    expect(reports).toEqual([]);
  });
});

describe("when something is missing", () => {
  it("tells every question if the numbers do not arrive, and tries again later", async () => {
    fetchStub.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const session = open();
    const id = session.grow({ machine: "memory", text: OPENING_TEXT });
    await vi.waitFor(() => {
      expect(reports).toEqual([
        { kind: "failure", machine: "memory", id: null },
        { kind: "failure", machine: "memory", id },
      ]);
    });
    session.grow({ machine: "memory", text: OPENING_TEXT });
    await vi.waitFor(() => {
      expect(getKinds()).toEqual(["load memory"]);
    });
  });

  it("passes on that a question could not be answered", async () => {
    const session = open();
    const id = session.grow({ machine: "window", text: ["Raumschiff"] });
    await vi.waitFor(() => {
      expect(getKinds()).toEqual(["load window"]);
    });
    answer({ kind: "failure", machine: "window", id });
    answer({ kind: "failure", machine: "window", id });
    expect(reports).toEqual([{ kind: "failure", machine: "window", id }]);
  });

  it("computes on the page if the browser refuses a worker", async () => {
    vi.stubGlobal("Worker", undefined);
    fetchStub.mockImplementation(async () => new Response(await fetchNumbers("thinking")));
    const session = open();
    const { text } = createRiddle(1, 1);
    const id = session.grow({ machine: "thinking", text, depth: 2, wantsAttention: true });
    // This path loads real weights and runs inference on the main thread.
    await vi.waitFor(
      () => {
        expect(reports.at(-1)?.kind).toBe("attention");
      },
      { timeout: 20_000 },
    );
    expect(reports[0]).toEqual({ kind: "ready", machine: "thinking" });
    // A busy computer may show pieces of the tree before.
    expect(reports.at(-2)).toMatchObject({ kind: "tree", id, isComplete: true });
    const { length } = reports;
    session.cancel(session.grow({ machine: "thinking", text }));
    session.dispose();
    expect(reports).toHaveLength(length);
  });

  it("goes on by itself if the worker breaks down in the middle", async () => {
    fetchStub.mockImplementation(async () => new Response(await fetchNumbers("window")));
    const session = open();
    const id = session.grow({ machine: "window", text: OPENING_TEXT, depth: 2 });
    await vi.waitFor(() => {
      expect(getKinds()).toEqual(["load window"]);
    });
    answer({ kind: "ready", machine: "window" });
    const worker = getWorker();
    const breakdown = new Event("error", { cancelable: true });
    worker.dispatchEvent(breakdown);
    expect(breakdown.defaultPrevented).toBe(true);
    expect(worker.isRunning).toBe(false);
    await vi.waitFor(() => {
      expect(reports.at(-1)).toMatchObject({ kind: "tree", id, isComplete: true });
    });
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });
});
