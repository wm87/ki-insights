import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serveTask, startBackgroundWork, type BackgroundWork, type Task } from "./backgroundWork";

type Command =
  | { readonly kind: "load"; readonly table: number }
  | { readonly kind: "count"; readonly id: number; readonly upTo: number };
interface Report {
  readonly id: number;
  readonly sum: number;
}

/** Adds up numbers, one per piece of work. Without its table it does not know how. */
class Counting implements Task<Command, Report> {
  private table = 0;
  private wish: { readonly id: number; readonly upTo: number; next: number; sum: number } | null =
    null;
  readonly budgets: number[] = [];

  get isBusy(): boolean {
    return this.wish !== null;
  }

  receive(command: Command): void {
    if (command.kind === "load") this.table = command.table;
    else this.wish = { ...command, next: 1, sum: 0 };
  }

  work(budget: number): Report | null {
    this.budgets.push(budget);
    const { wish } = this;
    if (!wish) return null;
    wish.sum += wish.next * this.table;
    wish.next += 1;
    if (wish.next <= wish.upTo) return null;
    this.wish = null;
    return { id: wish.id, sum: wish.sum };
  }
}

/** The end of a worker that the page sees. */
class WorkerStub extends EventTarget {
  static last: WorkerStub | null = null;
  readonly received: Command[] = [];
  isTerminated = false;

  constructor() {
    super();
    WorkerStub.last = this;
  }
  postMessage(command: Command): void {
    this.received.push(command);
  }
  terminate(): void {
    this.isTerminated = true;
  }
  answer(data: Report): void {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
  fail(kind = "error"): Event {
    const event = new Event(kind, { cancelable: true });
    this.dispatchEvent(event);
    return event;
  }
}

const LOAD: Command = { kind: "load", table: 10 };
const COUNT: Command = { kind: "count", id: 7, upTo: 4 };

let work: BackgroundWork<Command> | null = null;
function start(getRestart: () => readonly Command[] = () => []) {
  const reports: Report[] = [];
  const tasks: Counting[] = [];
  work = startBackgroundWork<Command, Report>({
    address: "/assets/counting.js",
    name: "counting",
    createTask: () => {
      const task = new Counting();
      tasks.push(task);
      return task;
    },
    onReport: (report) => {
      reports.push(report);
    },
    getRestart,
  });
  return { work, reports, tasks };
}

beforeEach(() => {
  vi.stubGlobal("Worker", WorkerStub);
});

afterEach(() => {
  work?.stop();
  work = null;
});

describe("work in the background", () => {
  it("runs in the worker, and the page does nothing itself", () => {
    const { work: background, reports, tasks } = start();
    background.send(LOAD);
    background.send(COUNT);
    expect(WorkerStub.last?.received).toEqual([LOAD, COUNT]);
    WorkerStub.last?.answer({ id: 7, sum: 100 });
    expect(reports).toEqual([{ id: 7, sum: 100 }]);
    expect(tasks).toHaveLength(0);
  });

  it.each(["error", "messageerror"])(
    "goes on after a worker has failed in the middle with %s",
    async (kind) => {
      // The owner knows what was loaded and which request is still open.
      const getRestart = vi.fn(() => [LOAD, COUNT]);
      const { work: background, reports, tasks } = start(getRestart);
      const worker = WorkerStub.last;
      background.send(LOAD);
      background.send(COUNT);
      const failure = worker?.fail(kind);
      expect(failure?.defaultPrevented).toBe(true);
      expect(worker?.isTerminated).toBe(true);
      await vi.waitFor(() => {
        expect(reports).toEqual([{ id: 7, sum: 100 }]);
      });
      // Whatever still comes from the lost one is late and counts no more.
      worker?.answer({ id: 7, sum: -1 });
      worker?.fail(kind);
      expect(getRestart).toHaveBeenCalledOnce();
      expect(tasks).toHaveLength(1);
      background.send({ kind: "count", id: 8, upTo: 1 });
      await vi.waitFor(() => {
        expect(reports.at(-1)).toEqual({ id: 8, sum: 10 });
      });
      expect(worker?.received).toHaveLength(2);
    },
  );

  it("needs no worker at all", async () => {
    vi.stubGlobal("Worker", undefined);
    const getRestart = vi.fn(() => [LOAD]);
    const { work: background, reports, tasks } = start(getRestart);
    background.send(LOAD);
    background.send(COUNT);
    await vi.waitFor(() => {
      expect(reports).toEqual([{ id: 7, sum: 100 }]);
    });
    // Nothing was lost, so nobody has to say anything twice.
    expect(getRestart).not.toHaveBeenCalled();
    // Between two pictures there is only a little time.
    for (const budget of tasks[0]?.budgets ?? []) {
      expect(budget).toBeGreaterThanOrEqual(6);
      expect(budget).toBeLessThanOrEqual(30);
    }
  });

  it("is over after it was stopped, in the worker as well as on the page", async () => {
    const inWorker = start(() => [LOAD, COUNT]);
    const worker = WorkerStub.last;
    inWorker.work.stop();
    expect(worker?.isTerminated).toBe(true);
    worker?.answer({ id: 7, sum: 100 });
    worker?.fail();
    inWorker.work.send(COUNT);
    expect(worker?.received).toHaveLength(0);

    vi.stubGlobal("Worker", undefined);
    const onPage = start();
    onPage.work.send(LOAD);
    onPage.work.send(COUNT);
    onPage.work.stop();
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect([...inWorker.reports, ...onPage.reports]).toEqual([]);
  });

  it("can be stopped by whoever gets a report", async () => {
    vi.stubGlobal("Worker", undefined);
    const seen: number[] = [];
    let next = 0;
    const endless = startBackgroundWork<null, number>({
      address: "/assets/endless.js",
      name: "endless",
      createTask: () => ({ isBusy: true, receive: () => undefined, work: () => (next += 1) }),
      onReport: (report) => {
        seen.push(report);
        if (report === 2) endless.stop();
      },
      getRestart: () => [],
    });
    endless.send(null);
    await vi.waitFor(() => {
      expect(seen).toContain(2);
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(seen).toEqual([1, 2]);
  });
});

describe("the worker itself", () => {
  /** What a worker file has around it. */
  function serve(task: Task<Command, Report>) {
    const posted: { readonly report: Report; readonly transfer: readonly unknown[] }[] = [];
    let listen: (event: MessageEvent<Command>) => void = () => undefined;
    vi.stubGlobal("self", {
      addEventListener: (_: string, listener: typeof listen) => {
        listen = listener;
      },
      postMessage: (report: Report, options: { readonly transfer: readonly unknown[] }) => {
        posted.push({ report, ...options });
      },
      setTimeout: (callback: () => void) => window.setTimeout(callback),
    });
    serveTask(task);
    return {
      posted,
      send: (data: Command) => {
        listen(new MessageEvent("message", { data }));
      },
    };
  }

  it("works in slices, reports what is new and rests when nothing is left", async () => {
    const task = new Counting();
    const { posted, send } = serve(task);
    send(LOAD);
    send(COUNT);
    await vi.waitFor(() => {
      expect(posted.map(({ report }) => report)).toEqual([{ id: 7, sum: 100 }]);
    });
    const slices = task.budgets.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(task.budgets).toHaveLength(slices);
    expect(new Set(task.budgets)).toEqual(new Set([12]));
  });

  it("hands over large blocks of numbers instead of copying them", async () => {
    const block = new ArrayBuffer(8);
    const task = Object.assign(new Counting(), { getTransfers: () => [block] });
    const { posted, send } = serve(task);
    send(COUNT);
    await vi.waitFor(() => {
      expect(posted[0]?.transfer).toEqual([block]);
    });
  });
});
