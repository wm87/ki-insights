import { expect, it } from "vitest";
import { NUMBER_COUNT } from "../../../domain/learning/windowNet";
import { chooseMoments, createBallTask, LESSON, type BallReport } from "./ballTask";

it("keeps the first and last states only once even with many requested moments", () => {
  const moments = chooseMoments(1000);
  expect(moments[0]).toBe(0);
  expect(moments.at(-1)).toBe(LESSON.steps);
  expect([...new Set(moments)].sort((a, b) => a - b)).toEqual([...moments]);
});

it("resumes a time-sliced lesson and prioritises the most recent correction over other work", () => {
  const task = createBallTask();
  function read<K extends BallReport["kind"]>(kind: K): Extract<BallReport, { kind: K }> {
    const report = task.work(Infinity);
    if (report?.kind !== kind) throw new Error("Missing " + kind);
    return report as Extract<BallReport, { kind: K }>;
  }
  expect(task.isBusy).toBe(false);
  task.receive({ kind: "switchOff", digit: 4 });
  task.receive({ kind: "findMistakes" });
  expect(task.isBusy).toBe(false);
  task.receive({ kind: "train", moments: chooseMoments(3) });
  expect(task.isBusy).toBe(true);
  const first = read("moments");
  expect(first.moments.map((m) => m.index)).toEqual([0]);
  expect(first.busySeconds).toBe(0);
  expect(task.work(0)).toBeNull();
  const final = read("moments");
  expect(final.moments.map((m) => m.index)).toEqual([1, 2]);
  expect(final.moments.at(-1)?.accuracy).toBeGreaterThan(0.9);
  expect(final.busySeconds).toBeGreaterThan(0);
  expect(final.operations).toBeGreaterThan(first.operations);
  const transfers = task.getTransfers?.(final) ?? [];
  expect(transfers).toHaveLength(2);
  structuredClone(final, { transfer: transfers });
  const off = read("switchedOff");
  expect(off.digit).toBe(4);
  expect(off.rates).toHaveLength(10);
  expect(task.getTransfers?.(off)).toEqual([]);
  const mistake = read("mistake");
  const { index, digit, said } = mistake.mistake;
  expect(digit).not.toBe(said);
  expect(task.getTransfers?.(mistake)).toEqual([]);
  task.receive({ kind: "learn", mistake: index, sizes: [1] });
  task.receive({ kind: "learn", mistake: index, sizes: [0.002] });
  const once = read("learned");
  expect(once.sizes).toEqual([0.002]);
  expect(task.getTransfers?.(once)).toHaveLength(3);
  for (const sizes of [
    [0.002, 0.001],
    [0.002, 0.001, 0.001],
  ]) {
    task.receive({ kind: "learn", mistake: index, sizes });
    const next = read("learned");
    expect(next.sizes).toEqual(sizes);
    if (sizes.length === 2) expect(next.step.allBefore).toBe(once.step.allAfter);
  }
  expect(read("mistake").mistake.index).not.toBe(index);
}, 240_000);

it("runs the short lesson independently and distinguishes memorisation from generalisation", () => {
  const task = createBallTask();
  task.receive({ kind: "trainShort" });
  expect(task.isBusy).toBe(true);
  const short = task.work(Infinity);
  if (short?.kind !== "short") throw new Error("Missing comparison");
  expect(short.numbers).toHaveLength(NUMBER_COUNT);
  expect(short.known).toBeGreaterThan(short.fresh);
  expect(task.getTransfers?.(short)).toEqual([short.numbers.buffer]);
  expect(task.isBusy).toBe(false);
  expect(task.work(1)).toBeNull();
}, 120_000);
