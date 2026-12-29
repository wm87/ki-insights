import type { LanguageCommand } from "../../domain/language/contract";
import { LanguageTask } from "./languageTask";

/** Milliseconds of work between two looks at the messages from the page. */
const SLICE = 12;

const task = new LanguageTask(
  (report) => {
    self.postMessage(report);
  },
  () => performance.now(),
);
let timer = 0;

function work(): void {
  timer = 0;
  task.work(SLICE);
  if (task.isBusy) timer = self.setTimeout(work);
}

self.addEventListener("message", ({ data }: MessageEvent<LanguageCommand>) => {
  task.receive(data);
  if (timer === 0 && task.isBusy) timer = self.setTimeout(work);
});
