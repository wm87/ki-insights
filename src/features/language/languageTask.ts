import type {
  GrowRequest,
  LanguageCommand,
  LanguageReport,
  MachineId,
  TreeNode,
} from "../../domain/language/contract";
import { countWords } from "../../domain/language/counts";
import { measureInfluence } from "../../domain/language/influence";
import { createNet, NET_PLANS, type Machine } from "../../domain/language/nets";
import { condense } from "../../domain/language/noise";
import { unpackNumbers } from "../../domain/language/weights";
import { growTree, readAttention } from "../../domain/language/wordTree";

/** After so many milliseconds of growing, the page gets the tree as it is by then. */
const PIECE = 120;
/** The same for the counter of the machine of 1948, which should run and not jump. */
const COUNTER_PIECE = 30;

/** What comes first if there is more than one thing to do. */
const RANK = { tree: 0, counting: 1, roots: 2 } as const;

interface Job {
  /** `null` for the counting, which belongs to no request. */
  readonly id: number | null;
  readonly machine: MachineId;
  readonly rank: number;
  readonly work: Generator<unknown, void>;
}

/**
 * Everything that the language machines compute, in small steps that can be interrupted after each
 * one. Runs in a worker, or between the pictures of the page if there is none.
 */
export class LanguageTask {
  private readonly post: (report: LanguageReport) => void;
  private readonly now: () => number;
  private readonly machines = new Map<MachineId, Machine>();
  private jobs: Job[] = [];

  constructor(post: (report: LanguageReport) => void, now: () => number) {
    this.post = post;
    this.now = now;
  }

  get isBusy(): boolean {
    return this.jobs.length > 0;
  }

  receive(command: LanguageCommand): void {
    switch (command.kind) {
      case "load":
        this.load(command.machine, command.numbers);
        break;
      case "grow": {
        const { id, machine } = command;
        this.add({ id, machine, rank: RANK.tree, work: this.grow(command) });
        break;
      }
      case "noise":
        this.add({
          id: command.id,
          machine: "noise",
          rank: RANK.tree,
          work: this.condense(command),
        });
        break;
      case "stop": {
        const { id } = command;
        this.jobs = this.jobs.filter((job) => (id === undefined ? job.id === null : job.id !== id));
        break;
      }
    }
  }

  /** Computes for about so many milliseconds. */
  work(milliseconds: number): void {
    const end = this.now() + milliseconds;
    do {
      const job = this.jobs.reduce<Job | undefined>(
        (first, other) => (first && first.rank <= other.rank ? first : other),
        undefined,
      );
      if (!job) return;
      let isDone: boolean;
      try {
        isDone = job.work.next().done === true;
      } catch {
        // An unknown word or a text that is too long. The page keeps its last picture.
        isDone = true;
        this.post({ kind: "failure", machine: job.machine, id: job.id });
      }
      if (isDone) this.jobs = this.jobs.filter((other) => other !== job);
    } while (this.now() < end);
  }

  private add(job: Job): void {
    this.jobs = [...this.jobs, job];
  }

  private load(machine: MachineId, numbers: ArrayBuffer | null): void {
    if (machine === "counts") {
      this.add({ id: null, machine, rank: RANK.counting, work: this.count() });
      return;
    }
    try {
      if (!numbers) throw new TypeError(`${machine} needs its numbers`);
      const unpacked = unpackNumbers(NET_PLANS[machine], numbers);
      this.machines.set(machine, createNet(machine, unpacked));
      this.post({ kind: "ready", machine });
    } catch {
      this.post({ kind: "failure", machine, id: null });
    }
  }

  private find(id: MachineId): Machine {
    const machine = this.machines.get(id);
    if (!machine) throw new Error(`${id} has not been loaded`);
    return machine;
  }

  private *count(): Generator<undefined, void> {
    const counting = countWords();
    let last = this.now();
    for (;;) {
      const next = counting.next();
      if (next.done) {
        this.machines.set("counts", next.value);
        this.post({ kind: "ready", machine: "counts" });
        return;
      }
      if (this.now() - last > COUNTER_PIECE) {
        this.post({ kind: "counting", words: next.value });
        last = this.now();
      }
      yield;
    }
  }

  private *grow(request: GrowRequest & { readonly id: number }): Generator<undefined, void> {
    const { id, text, wantsAttention, wantsRoots, afterLayer } = request;
    const machine = this.find(request.machine);
    const nodes: TreeNode[] = [];
    const report = (isComplete: boolean) => {
      this.post({ kind: "tree", id, tree: { begin: text, nodes: [...nodes] }, isComplete });
    };
    let last = this.now();
    for (const pause of growTree(machine, text, request, nodes)) {
      if (this.now() - last > PIECE && nodes.length > 1) {
        report(false);
        last = this.now();
      }
      yield pause;
    }
    report(true);
    if (wantsAttention && machine.info.layers > 0) {
      const weights = yield* readAttention(machine, text, afterLayer);
      this.post({ kind: "attention", id, weights });
    }
    if (wantsRoots) {
      const work = this.measureRoots(id, machine, text, afterLayer);
      this.add({ id, machine: request.machine, rank: RANK.roots, work });
    }
  }

  private *measureRoots(
    id: number,
    machine: Machine,
    text: readonly string[],
    afterLayer: number | undefined,
  ): Generator<undefined, void> {
    const { values, isWhole } = yield* measureInfluence(machine, text, this.now, afterLayer);
    this.post({ kind: "roots", id, influence: values, isWhole });
  }

  private *condense(request: Extract<LanguageCommand, { kind: "noise" }>): Generator<null, void> {
    for (const frame of condense(this.find("noise"), request)) {
      if (frame) this.post({ kind: "noise", id: request.id, frame });
      yield null;
    }
  }
}
