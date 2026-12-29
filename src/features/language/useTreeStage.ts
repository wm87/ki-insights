import { useCallback, useEffect, useRef, useState } from "react";
import type { WordTree } from "../../domain/language/contract";
import type { PointerHandler, SceneStage } from "../../stage/scene";
import { START } from "../../domain/language/world";
import { COMMON_TEXTS, describeBranch, describeInfluence, LOOKING_TEXTS } from "./pastTexts";
import type { GrownTree } from "./stops";
import { TREE_SHOTS, type TreeScene } from "./treeScene";
import { readWay } from "./treeWords";

/** What the past stops do with the picture. The scene knows how, and this knows when. */

export interface TreeStage {
  readonly stage: SceneStage | null;
  readonly scene: TreeScene | null;
}

/** Radians per second, so slow that nobody loses the place where they read. */
const DRIFT = 0.03;
/** Milliseconds between two unfinished trees. Each one costs the page up to 25 of them. */
const PIECE_PAUSE = 300;

type ShotName = keyof typeof TREE_SHOTS;

/** Lets the camera fly to a shot whenever another one is wanted. */
export function useShot({ stage, scene }: TreeStage, name: ShotName, isDrifting = true): void {
  useEffect(() => {
    if (!stage || !scene) return;
    const { shot, limits } = TREE_SHOTS[name];
    stage.show(scene, shot, limits);
  }, [stage, scene, name]);
  useEffect(() => {
    stage?.setDrift(isDrifting ? DRIFT : 0);
  }, [stage, isDrifting]);
}

const isSame = (one: readonly string[], other: readonly string[]) =>
  one.every((word, index) => word === other[index]);

interface ShownTree {
  readonly tree: WordTree | null;
  /** `null` as long as nobody has measured it. The old roots then stay at half light. */
  readonly influence: ArrayLike<number> | null;
  readonly form?: "fan" | "thread";
  /** More of this tree will follow. */
  readonly isComplete?: boolean;
  readonly lifted?: readonly number[];
  readonly chosen?: number;
  /** While another picture of the same scene is shown, this one keeps still. */
  readonly isHidden?: boolean;
}

const NO_WORDS: readonly number[] = [];

/** Shows one tree. A changed word turns over first, and everything else simply grows. */
export function useTreeOnStage(
  { stage, scene }: TreeStage,
  isCalm: boolean,
  {
    tree,
    influence,
    form = "fan",
    isComplete = true,
    lifted = NO_WORDS,
    chosen = -1,
    isHidden = false,
  }: ShownTree,
): void {
  const last = useRef<{ readonly tree: WordTree | null; readonly time: number }>({
    tree: null,
    time: -Infinity,
  });
  useEffect(() => {
    if (!stage || !scene || !tree || isHidden) return;
    const now = performance.now();
    if (!isComplete && now - last.current.time < PIECE_PAUSE) return;
    const before = last.current.tree?.begin;
    const isExchange =
      before?.length === tree.begin.length && !isSame(before, tree.begin) && !isCalm;
    last.current = { tree, time: now };
    scene.showTree(tree, isCalm ? "cut" : isExchange ? "exchange" : "grow");
    stage.wake();
  }, [stage, scene, tree, isComplete, isCalm, isHidden]);

  useEffect(() => {
    if (!influence || isHidden) return;
    scene?.setRoots(influence, form);
    stage?.wake();
  }, [stage, scene, influence, form, isHidden]);

  useEffect(() => {
    if (isHidden) return;
    scene?.setLifted(lifted);
    stage?.wake();
  }, [stage, scene, lifted, isHidden]);

  // Another tree shows its own likeliest way, so the wish has to come again after it.
  useEffect(() => {
    if (isHidden) return;
    scene?.choose(chosen);
    stage?.wake();
  }, [stage, scene, tree, chosen, isHidden]);
}

/** What a pointer rests on, with its place in the picture. */
export interface Pointed {
  readonly kind: "node" | "word";
  readonly index: number;
  /** Which one of several trees. */
  readonly tree: number;
  readonly x: number;
  readonly y: number;
}

/** Tells what a mouse rests on and what is tapped. `null` for the empty night. */
export function usePointer(
  { stage, scene }: TreeStage,
  onTap: (pointed: Pointed | null) => void,
): Pointed | null {
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const tapRef = useRef(onTap);
  useEffect(() => {
    tapRef.current = onTap;
  }, [onTap]);

  const point = useCallback((next: Pointed | null) => {
    setPointed((before) => {
      const isSamePlace =
        before?.kind === next?.kind && before?.index === next?.index && before?.tree === next?.tree;
      return isSamePlace ? before : next;
    });
  }, []);

  useEffect(() => {
    if (!stage || !scene) return undefined;
    const handle: PointerHandler = ({ kind, x, y }, sight) => {
      if (kind === "leave" || kind === "drag") point(null);
      if (kind !== "hover" && kind !== "tap") return false;
      const found = scene.find(sight, x, y);
      const next =
        found && found.kind !== "layer"
          ? { kind: found.kind, index: found.index, tree: found.tree, x, y }
          : null;
      if (kind === "hover") point(next);
      else tapRef.current(next);
      return false;
    };
    stage.setPointerHandler(handle);
    return () => {
      stage.setPointerHandler(null);
    };
  }, [stage, scene, point]);
  return pointed;
}

/** Fires its cues one after the other. Time stands still while somebody has stopped the picture. */
export function useCues(times: readonly number[], isRunning: boolean, first = 0): number {
  const [done, setDone] = useState(first);
  const clock = useRef(0);
  useEffect(() => {
    if (!isRunning || done >= times.length) return undefined;
    let request = 0;
    let last = performance.now();
    const go = (now: number) => {
      // A hidden page gets no pictures, and the film has to wait for it.
      clock.current += Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      const count = times.filter((time) => time <= clock.current).length;
      if (count > done) setDone(count);
      else request = requestAnimationFrame(go);
    };
    request = requestAnimationFrame(go);
    return () => {
      cancelAnimationFrame(request);
    };
  }, [times, isRunning, done]);
  return done;
}

/** The last answer stays until the next one has something to show. */
export function useLasting(grown: GrownTree | null): GrownTree | null {
  const [kept, setKept] = useState(grown);
  if (grown?.tree && grown !== kept) setKept(grown);
  if (grown?.tree) return grown;
  return kept?.tree ? kept : null;
}

/** Two trees that have to be told apart need more room than three that are alike. */
const PAIR_DISTANCE = 9.5;

interface PairedTree {
  readonly year: string;
  readonly tree: WordTree | null;
}

/** Puts two machines side by side under the same text, and takes them away with `null`. */
export function usePair(
  { stage, scene }: TreeStage,
  pair: readonly [PairedTree, PairedTree] | null,
): void {
  const isOn = pair !== null;
  const [one, other] = pair ?? [];
  const [firstYear, firstTree] = [one?.year ?? "", one?.tree ?? null];
  const [secondYear, secondTree] = [other?.year ?? "", other?.tree ?? null];
  useEffect(() => {
    if (!isOn || !stage || !scene || !firstTree || !secondTree) return;
    scene.showSeveral([
      { tree: firstTree, x: -PAIR_DISTANCE / 2, label: firstYear },
      { tree: secondTree, x: PAIR_DISTANCE / 2, label: secondYear },
    ]);
    stage.wake();
  }, [isOn, stage, scene, firstTree, secondTree, firstYear, secondYear]);
  useEffect(() => {
    if (!isOn || !stage || !scene) return undefined;
    return () => {
      scene.showSeveral(null);
      stage.wake();
    };
  }, [isOn, stage, scene]);
}

export interface Tip {
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly detail: string;
}

export interface Picking {
  /** The node whose way is lit, -1 for the likeliest way. */
  readonly chosen: number;
  /** The node that somebody has chosen for good, -1 for none. */
  readonly picked: number;
  readonly pick: (node: number) => void;
  readonly tip: Tip | null;
}

interface Look {
  /** In the order of the picture, the first one is the tree of the stop. */
  readonly trees: readonly (WordTree | null)[];
  readonly influence?: ArrayLike<number> | null;
  /** Words of the text that can be changed with a tap. */
  readonly active?: readonly number[];
  readonly onWord?: (pointed: Pointed) => void;
}

const nameWord = (word: string) => (word === START ? COMMON_TEXTS.newStory : word);

/** Pointing at a branch lights its way, a tap keeps it. The list beside the tree does the same. */
export function usePicking(
  place: TreeStage,
  { trees, influence = null, active = NO_WORDS, onWord }: Look,
): Picking {
  const [pickedAt, setPickedAt] = useState<(Pointed & { readonly of: WordTree }) | null>(null);
  const [tree = null] = trees;
  const pointed = usePointer(place, (next) => {
    if (next?.kind === "word") {
      onWord?.(next);
      return;
    }
    const of = trees[next?.tree ?? 0];
    setPickedAt(next && of ? { ...next, of } : null);
  });
  // Another tree has other nodes.
  const kept = pickedAt && trees.includes(pickedAt.of) ? pickedAt : null;
  const picked = kept?.of === tree ? kept.index : -1;
  const pick = useCallback(
    (node: number) => {
      if (tree) setPickedAt({ kind: "node", index: node, tree: 0, x: -1, y: -1, of: tree });
    },
    [tree],
  );

  const getTip = (): Tip | null => {
    // Whoever has chosen in the list has no place in the picture.
    const spot = pointed ?? (kept && kept.x >= 0 ? kept : null);
    const of = trees[spot?.tree ?? 0];
    if (!spot || !of) return null;
    const { x, y, index } = spot;
    if (spot.kind === "word") {
      const title = of.begin[index] ?? "";
      if (active.includes(index)) return { x, y, title, detail: LOOKING_TEXTS.tapHint };
      const strength = influence?.[index];
      return strength === undefined ? null : { x, y, title, detail: describeInfluence(strength) };
    }
    const node = of.nodes[index];
    if (!node || index === 0) return null;
    const detail = describeBranch(readWay(of, index).map(nameWord), node.probability);
    return { x, y, title: nameWord(node.word), detail };
  };
  const isOnTree = pointed?.kind === "node" && pointed.tree === 0;
  return { chosen: isOnTree ? pointed.index : picked, picked, pick, tip: getTip() };
}
