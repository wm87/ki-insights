import { expect, it, vi } from "vitest";
import { OPENING } from "../../domain/language/claims";
import type { LanguageReport } from "../../domain/language/contract";
import { OPENING_TEXT } from "../../domain/language/world";
import { createLanguageWork } from "./useLanguage";

let send: (report: LanguageReport) => void;
const close = vi.fn();
vi.mock(import("./languageSession"), () => ({
  createLanguageSession: (report) => {
    send = report;
    let seq = 0;
    return { grow: () => ++seq, condense: () => ++seq, dispose: close, cancel: vi.fn() };
  },
}));

it("combines reports, waits for attention, and discards results of cancelled requests", async () => {
  const work = createLanguageWork();
  const { session, getLatest } = work;
  const listener = vi.fn();
  const unsubscribe = work.subscribe(listener);
  const id = session.grow({ machine: "transformer", text: OPENING_TEXT, wantsAttention: true });
  const tree = OPENING[0]?.tree;
  if (!tree) throw new Error("Missing prediction");
  send({ kind: "counting", words: 45 });
  expect(getLatest().wordsRead).toBe(45);
  send({ kind: "ready", machine: "transformer" });
  expect(getLatest().wordsRead).toBe(45);
  send({ kind: "ready", machine: "counts" });
  expect(getLatest().wordsRead).toBeGreaterThan(45);
  send({ kind: "tree", id, tree, isComplete: true });
  expect(getLatest().isBusy).toBe(true);
  send({ kind: "attention", id, weights: [new Float32Array([1])] });
  expect(getLatest().isBusy).toBe(false);
  await Promise.resolve();
  expect(listener).toHaveBeenCalledOnce();
  session.cancel(id);
  send({ kind: "tree", id, tree, isComplete: true });
  expect(getLatest().trees.size).toBe(0);
  session.cancel(id);
  unsubscribe();
  const counts = session.grow({ machine: "counts", text: OPENING_TEXT, wantsAttention: true });
  send({ kind: "tree", id: counts, tree, isComplete: true });
  expect(getLatest().isBusy).toBe(false);
  await Promise.resolve();
  expect(listener).toHaveBeenCalledOnce();
  session.dispose();
  expect(close).toHaveBeenCalledOnce();
  expect(getLatest().trees.size).toBe(0);
});

it("tracks the newest noise frame and recovers after failure and cancellation", () => {
  const { session, getLatest } = createLanguageWork();
  const request = { text: OPENING_TEXT, places: 1, steps: 2, seed: 1 };
  const old = session.condense(request);
  const id = session.condense(request);
  const frame = { step: 1, steps: 2, begin: OPENING_TEXT, words: [null], candidates: [[]] };
  send({ kind: "noise", id: old, frame });
  expect(getLatest().noise).toBeNull();
  send({ kind: "noise", id, frame });
  expect(getLatest().isBusy).toBe(true);
  send({ kind: "noise", id, frame: { ...frame, step: 2, words: ["im"] } });
  expect(getLatest().isBusy).toBe(false);
  session.cancel(id);
  expect(getLatest().noise).toBeNull();
  const next = session.condense(request);
  send({ kind: "failure", id: next, machine: "noise" });
  expect(getLatest().isBusy).toBe(false);
  session.cancel(next);
  const task = session.grow({ machine: "memory", text: OPENING_TEXT });
  send({ kind: "failure", id: task, machine: "memory" });
  expect(getLatest().isBusy).toBe(false);
  send({ kind: "failure", id: null, machine: null });
  expect(getLatest().failure).toEqual({ id: null, machine: null });
  session.dispose();
});
