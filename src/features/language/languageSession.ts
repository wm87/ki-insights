import guessingAddress from "../../data/language/guessing.bin?url";
import memoryAddress from "../../data/language/memory.bin?url";
import noiseAddress from "../../data/language/noise.bin?url";
import strictAddress from "../../data/language/strict.bin?url";
import thinkingRewardedAddress from "../../data/language/thinking-rewarded.bin?url";
import thinkingAddress from "../../data/language/thinking.bin?url";
import transformerAddress from "../../data/language/transformer.bin?url";
import windowAddress from "../../data/language/window.bin?url";
import {
  MACHINES,
  type GrowRequest,
  type LanguageCommand,
  type LanguageReport,
  type MachineId,
} from "../../domain/language/contract";
import type { NetId } from "../../domain/language/nets";
import { startWorker } from "../../lib/worker";
import workerAddress from "./language.worker.ts?worker&url";
import { LanguageTask } from "./languageTask";

/** The numbers of the machines, about 0.03 to 0.16 MB each. */
const ADDRESSES: Readonly<Record<NetId, string>> = {
  window: windowAddress,
  memory: memoryAddress,
  transformer: transformerAddress,
  guessing: guessingAddress,
  strict: strictAddress,
  thinking: thinkingAddress,
  thinkingRewarded: thinkingRewardedAddress,
  noise: noiseAddress,
};

/** Milliseconds of calculation between two pictures of the page when there is no worker. */
const PAGE_SLICE = 8;

/** A whole tree without roots, unless somebody wants something else. */
const USUAL_REQUEST = {
  least: 0.004,
  depth: 12,
  wantsRoots: false,
  wantsAttention: false,
} as const satisfies Partial<GrowRequest>;

/**
 * What a stop asks the language machines. Every question gets a number, which all reports about it
 * repeat. Several questions may be open at once, trees come before roots, and nothing is ended
 * unless somebody calls `cancel`. Whatever is missing on the way, such as the numbers of a machine
 * or a worker, is taken care of here.
 */
export interface LanguageSession {
  /** Without more words: every way down to 0.4 percent, twelve words high, without roots. */
  readonly grow: (request: Partial<GrowRequest> & Pick<GrowRequest, "machine" | "text">) => number;
  /** Lets the noise machine fill so many gaps after the text in so many rounds. */
  readonly condense: (request: {
    readonly text: readonly string[];
    readonly places: number;
    readonly steps: number;
    readonly seed: number;
  }) => number;
  /** After this, no report about the question arrives any more. */
  readonly cancel: (id: number) => void;
  /** Ends everything. The session cannot be used afterwards. */
  readonly dispose: () => void;
}

/** Whoever computes, beside the page or on it. */
interface Runner {
  readonly send: (command: LanguageCommand) => void;
  readonly stop: () => void;
}

function createWorkerRunner(
  onReport: (report: LanguageReport) => void,
  onFailure: () => void,
): Runner | null {
  const worker = startWorker(workerAddress, "language");
  if (!worker) return null;
  worker.addEventListener("message", ({ data }: MessageEvent<LanguageReport>) => {
    onReport(data);
  });
  worker.addEventListener("error", (event) => {
    // It is taken care of, so it does not have to appear as an error of the page.
    event.preventDefault();
    worker.terminate();
    onFailure();
  });
  return {
    send: (command) => {
      const isHandedOver = command.kind === "load" && command.numbers;
      worker.postMessage(command, { transfer: isHandedOver ? [command.numbers] : [] });
    },
    stop: () => {
      worker.terminate();
    },
  };
}

/** The same calculation in small slices between the pictures of the page. */
function createPageRunner(onReport: (report: LanguageReport) => void): Runner {
  const task = new LanguageTask(onReport, () => performance.now());
  let request = 0;
  let isStopped = false;
  const goOn = () => {
    if (task.isBusy && !isStopped) request ||= requestAnimationFrame(work);
  };
  const work = () => {
    request = 0;
    task.work(PAGE_SLICE);
    goOn();
  };
  return {
    send: (command) => {
      task.receive(command);
      goOn();
    },
    stop: () => {
      isStopped = true;
      cancelAnimationFrame(request);
    },
  };
}

type Question = Extract<LanguageCommand, { kind: "grow" | "noise" }>;

interface OpenQuestion {
  readonly command: Question;
  /** The kinds of reports that still have to come. */
  readonly missing: Set<LanguageReport["kind"]>;
}

const getMachine = (command: Question): MachineId =>
  command.kind === "grow" ? command.machine : "noise";

export function createLanguageSession(onReport: (report: LanguageReport) => void): LanguageSession {
  const open = new Map<number, OpenQuestion>();
  const machines = new Map<MachineId, "loading" | "ready">();
  const abort = new AbortController();
  let runner: Runner | null = null;
  let lastId = 0;

  const send = (command: LanguageCommand) => {
    runner ??= createWorkerRunner(take, replaceWorker) ?? createPageRunner(take);
    runner.send(command);
  };

  /** Tells everybody who waits for this machine that it will not come. */
  const giveUp = (machine: MachineId) => {
    // The next question tries once more.
    machines.delete(machine);
    onReport({ kind: "failure", machine, id: null });
    for (const [id, { command }] of open) {
      if (getMachine(command) !== machine) continue;
      open.delete(id);
      onReport({ kind: "failure", machine, id });
    }
  };

  const load = async (machine: MachineId) => {
    if (machines.has(machine)) return;
    machines.set(machine, "loading");
    if (machine === "counts") {
      send({ kind: "load", machine, numbers: null });
      return;
    }
    try {
      const response = await fetch(ADDRESSES[machine], { signal: abort.signal });
      if (!response.ok) throw new Error(`${response.status} for the numbers of ${machine}`);
      const numbers = await response.arrayBuffer();
      if (!abort.signal.aborted) send({ kind: "load", machine, numbers });
    } catch {
      if (!abort.signal.aborted) giveUp(machine);
    }
  };

  const ask = (command: Question, missing: readonly LanguageReport["kind"][]): number => {
    open.set(command.id, { command, missing: new Set(missing) });
    const machine = getMachine(command);
    if (machines.get(machine) === "ready") send(command);
    else void load(machine);
    return command.id;
  };

  const settle = (id: number, kind: LanguageReport["kind"]) => {
    const question = open.get(id);
    question?.missing.delete(kind);
    if (question?.missing.size === 0) open.delete(id);
  };

  function take(report: LanguageReport): void {
    if (abort.signal.aborted) return;
    switch (report.kind) {
      case "counting":
        onReport(report);
        break;
      case "ready":
        machines.set(report.machine, "ready");
        onReport(report);
        for (const { command } of open.values()) {
          if (getMachine(command) === report.machine) send(command);
        }
        break;
      case "failure":
        if (report.id === null) {
          if (report.machine) giveUp(report.machine);
        } else if (open.delete(report.id)) {
          onReport(report);
        }
        break;
      case "tree":
      case "roots":
      case "attention":
      case "noise": {
        // A report about a question that was taken back may still be on its way.
        if (!open.has(report.id)) return;
        const isLast =
          report.kind === "tree"
            ? report.isComplete
            : report.kind !== "noise" || report.frame.step === report.frame.steps;
        if (isLast) settle(report.id, report.kind);
        onReport(report);
        break;
      }
    }
  }

  /** The machines in the worker are lost, so everything that is still open begins anew. */
  function replaceWorker(): void {
    runner = createPageRunner(take);
    machines.clear();
    for (const { command } of open.values()) void load(getMachine(command));
  }

  return {
    grow: (request) => {
      lastId += 1;
      const command = { ...USUAL_REQUEST, ...request, kind: "grow", id: lastId } as const;
      const missing: LanguageReport["kind"][] = ["tree"];
      if (command.wantsRoots) missing.push("roots");
      // Only machines with layers have any attention to show.
      if (command.wantsAttention && MACHINES[command.machine].layers > 0) missing.push("attention");
      return ask(command, missing);
    },
    condense: (request) => {
      lastId += 1;
      return ask({ ...request, kind: "noise", id: lastId }, ["noise"]);
    },
    cancel: (id) => {
      if (open.delete(id)) runner?.send({ kind: "stop", id });
    },
    dispose: () => {
      abort.abort();
      open.clear();
      runner?.stop();
      runner = null;
    },
  };
}
