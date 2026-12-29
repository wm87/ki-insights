import { useEffect, useState, useSyncExternalStore } from "react";
import { MACHINES, type GrowRequest, type LanguageReport } from "../../domain/language/contract";
import { COUNTED_WORDS } from "../../domain/language/counts";
import { createLanguageSession, type LanguageSession } from "./languageSession";
import type { GrownTree, LatestWork } from "./stops";

/** What a stop asks for. Without more words it is a whole tree without roots. */
export type TreeWish = Partial<GrowRequest> & Pick<GrowRequest, "machine" | "text">;

/** Written out, so that every tree can say how it was asked for. */
const completeWish = (wish: TreeWish): GrowRequest => ({
  least: 0.004,
  depth: 12,
  wantsRoots: false,
  wantsAttention: false,
  ...wish,
});

/** The language machines of one view with everything that they have reported so far. */
export interface LanguageWork {
  readonly session: LanguageSession;
  readonly getLatest: () => LatestWork;
  readonly subscribe: (notify: () => void) => () => void;
  /** Ends all machines. A later question starts them anew. */
  readonly close: () => void;
}

const NOTHING: LatestWork = {
  trees: new Map(),
  noise: null,
  wordsRead: 0,
  failure: null,
  isBusy: false,
};

const isAnswered = ({ request, isComplete, influence, attention }: GrownTree): boolean =>
  isComplete &&
  (!request.wantsRoots || influence !== null) &&
  (!request.wantsAttention || MACHINES[request.machine].layers === 0 || attention !== null);

export function createLanguageWork(): LanguageWork {
  const listeners = new Set<() => void>();
  const trees = new Map<number, GrownTree>();
  /** Questions to which there will be no answer. */
  const lost = new Set<number>();
  let latest = NOTHING;
  let noiseId: number | null = null;
  let inner: LanguageSession | null = null;
  let isTold = true;

  /** Many reports arrive in the same moment, and one new picture of the page is enough for them. */
  const tell = () => {
    if (!isTold) return;
    isTold = false;
    queueMicrotask(() => {
      isTold = true;
      for (const notify of listeners) notify();
    });
  };
  const change = (changes: Partial<LatestWork>) => {
    latest = { ...latest, ...changes, trees: new Map(trees) };
    const { noise } = latest;
    const isNoiseOpen =
      noiseId !== null &&
      !lost.has(noiseId) &&
      (noise?.id !== noiseId || noise.frame.step < noise.frame.steps);
    const isTreeOpen = [...trees].some(([id, tree]) => !lost.has(id) && !isAnswered(tree));
    latest = { ...latest, isBusy: isNoiseOpen || isTreeOpen };
    tell();
  };
  const improve = (id: number, changes: Partial<GrownTree>) => {
    const tree = trees.get(id);
    if (!tree) return;
    trees.set(id, { ...tree, ...changes });
    change({ failure: null });
  };

  const take = (report: LanguageReport) => {
    switch (report.kind) {
      case "counting":
        change({ wordsRead: report.words });
        break;
      case "ready":
        if (report.machine === "counts") change({ wordsRead: COUNTED_WORDS });
        break;
      case "tree":
        improve(report.id, { tree: report.tree, isComplete: report.isComplete });
        break;
      case "roots":
        improve(report.id, { influence: report.influence, isInfluenceWhole: report.isWhole });
        break;
      case "attention":
        improve(report.id, { attention: report.weights });
        break;
      case "noise":
        if (report.id === noiseId) {
          change({ noise: { id: report.id, frame: report.frame }, failure: null });
        }
        break;
      case "failure":
        if (report.id !== null) lost.add(report.id);
        change({ failure: { machine: report.machine, id: report.id } });
        break;
    }
  };
  const open = () => (inner ??= createLanguageSession(take));

  const session: LanguageSession = {
    grow: (wish) => {
      const request = completeWish(wish);
      const id = open().grow(request);
      trees.set(id, {
        request,
        tree: null,
        influence: null,
        isInfluenceWhole: true,
        attention: null,
        isComplete: false,
      });
      change({ failure: null });
      return id;
    },
    condense: (request) => {
      noiseId = open().condense(request);
      change({ noise: null, failure: null });
      return noiseId;
    },
    cancel: (id) => {
      inner?.cancel(id);
      lost.delete(id);
      if (id === noiseId) {
        noiseId = null;
        change({ noise: null });
      } else if (trees.delete(id)) {
        change({});
      }
    },
    dispose: () => {
      close();
    },
  };
  const close = () => {
    inner?.dispose();
    inner = null;
    trees.clear();
    lost.clear();
    noiseId = null;
    latest = NOTHING;
  };

  return {
    session,
    getLatest: () => latest,
    subscribe: (notify) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    close,
  };
}

/** The machines for as long as the view is open. */
export function useLanguage(): {
  readonly session: LanguageSession;
  readonly latest: LatestWork;
} {
  const [work] = useState(createLanguageWork);
  const latest = useSyncExternalStore(work.subscribe, work.getLatest);
  useEffect(() => work.close, [work]);
  return { session: work.session, latest };
}

const isAskedBy = (wish: TreeWish, { machine, text, afterLayer }: GrowRequest): boolean =>
  wish.text === text && wish.machine === machine && wish.afterLayer === afterLayer;

/**
 * Asks for a tree as long as the component is there, and takes the question back when another one
 * comes or the component goes. The wish has to stay the same object until something else is wanted,
 * and `null` asks for nothing. Until the first report the answer is there without a tree.
 */
export function useGrownTree(
  { session, latest }: { readonly session: LanguageSession; readonly latest: LatestWork },
  wish: TreeWish | null,
): GrownTree | null {
  useEffect(() => {
    if (!wish) return undefined;
    const id = session.grow(wish);
    return () => {
      session.cancel(id);
    };
  }, [session, wish]);
  if (!wish) return null;
  return [...latest.trees.values()].find(({ request }) => isAskedBy(wish, request)) ?? null;
}
