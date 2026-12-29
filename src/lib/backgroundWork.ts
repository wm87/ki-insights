import { startWorker } from "./worker";

/** Milliseconds of work in a worker between two looks at the messages from the page. */
const WORKER_SLICE = 12;
/** And on the page itself, between two pictures. */
const PAGE_SLICE = 6;
/** Where the pictures themselves are slow, the work gets this share of the time instead. */
const PAGE_LOAD = 0.3;
const LONGEST_PAGE_SLICE = 30;

/**
 * Long calculations in small pieces. The same task runs in a worker and, where that is impossible,
 * on the page, so it knows neither of them. `Command` and `Report` have to survive a message.
 */
export interface Task<Command, Report> {
  readonly receive: (command: Command) => void;
  /** Whether there is anything left to do. Asked after every piece of work. */
  readonly isBusy: boolean;
  /**
   * Works for about `budget` milliseconds. A report only if there is something new to show, and also
   * at the end, because after `isBusy` has become false nobody asks again.
   */
  readonly work: (budget: number) => Report | null;
  /** What is handed over instead of copied. The task cannot use it any more afterwards. */
  readonly getTransfers?: (report: Report) => Transferable[];
}

/** Runs a task in a worker. This is all that a worker file has to call. */
export function serveTask<C, R>(task: Task<C, R>): void {
  let timer = 0;
  const work = () => {
    timer = 0;
    const report = task.work(WORKER_SLICE);
    if (report !== null) self.postMessage(report, { transfer: task.getTransfers?.(report) ?? [] });
    // The short wait lets new messages in, and leaves other programs a share of the processor.
    if (task.isBusy) timer = self.setTimeout(work);
  };
  self.addEventListener("message", ({ data }: MessageEvent<C>) => {
    task.receive(data);
    if (timer === 0) timer = self.setTimeout(work);
  });
}

export interface BackgroundWork<C> {
  readonly send: (command: C) => void;
  /** Ends everything. No report arrives afterwards. */
  readonly stop: () => void;
}

interface BackgroundWorkOptions<C, R> {
  /** From an import with `?worker&url`. */
  readonly address: string;
  /** For the tools of the browser. */
  readonly name: string;
  /** The same task that the worker serves. Only called if there is no worker. */
  readonly createTask: () => Task<C, R>;
  readonly onReport: (report: R) => void;
  /**
   * What must be sent again after the worker was lost, in this order. The owner of the task knows it:
   * a session gives what it has loaded and its open requests, a training its start and the last wish.
   * Never asked if there has been no worker from the beginning, because then nothing is lost.
   */
  readonly getRestart: () => readonly C[];
}

/** The same work in small slices between the pictures of the page. */
function createPageWork<C, R>(task: Task<C, R>, onReport: (report: R) => void): BackgroundWork<C> {
  let request = 0;
  let last = 0;
  const work = (now: number) => {
    request = 0;
    const slice = Math.min(LONGEST_PAGE_SLICE, Math.max(PAGE_SLICE, (now - last) * PAGE_LOAD));
    last = now;
    const report = task.work(slice);
    // First the next slice, because whoever gets the report may stop everything.
    if (task.isBusy) request = requestAnimationFrame(work);
    if (report !== null) onReport(report);
  };
  return {
    send: (command) => {
      task.receive(command);
      if (request !== 0) return;
      last = performance.now();
      request = requestAnimationFrame(work);
    },
    stop: () => {
      cancelAnimationFrame(request);
      request = 0;
    },
  };
}

/**
 * Calculates beside the page, so that pictures and hands stay smooth. If the worker does not start or
 * fails on the way, the page itself goes on with the same work, only slower.
 */
export function startBackgroundWork<C, R>({
  address,
  name,
  createTask,
  onReport,
  getRestart,
}: BackgroundWorkOptions<C, R>): BackgroundWork<C> {
  const worker = startWorker(address, name);
  if (!worker) return createPageWork(createTask(), onReport);

  const stopper = new AbortController();
  const { signal } = stopper;
  let isStopped = false;
  let work: BackgroundWork<C> = {
    send: (command) => {
      worker.postMessage(command);
    },
    stop: () => {
      stopper.abort();
      worker.terminate();
    },
  };
  const replace = (event: Event) => {
    // It is taken care of, so it does not have to appear as an error of the page.
    event.preventDefault();
    work.stop();
    work = createPageWork(createTask(), onReport);
    for (const command of getRestart()) {
      if (!isStopped) work.send(command);
    }
  };
  worker.addEventListener(
    "message",
    ({ data }: MessageEvent<R>) => {
      onReport(data);
    },
    { signal },
  );
  worker.addEventListener("error", replace, { signal });
  worker.addEventListener("messageerror", replace, { signal });
  return {
    send: (command) => {
      if (!isStopped) work.send(command);
    },
    stop: () => {
      isStopped = true;
      work.stop();
    },
  };
}
