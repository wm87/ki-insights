import type { GrowRequest, MachineId, NoiseFrame, WordTree } from "../../domain/language/contract";
import type { Era } from "../../domain/language/eras";
import type { SceneStage } from "../../stage/scene";
import type { LanguageSession } from "./languageSession";
import type { TreeScene } from "./treeScene";

/** What has arrived so far for one call of `session.grow`. */
export interface GrownTree {
  readonly request: GrowRequest;
  /** `null` until the first piece is there. Pieces that follow continue it. */
  readonly tree: WordTree | null;
  /** One number for every word of the text, `null` until it is measured or if nobody asked for it. */
  readonly influence: Float32Array | null;
  /** False if only the first two sentences and the question were measured. */
  readonly isInfluenceWhole: boolean;
  readonly attention: readonly Float32Array[] | null;
  /** The tree is finished. Roots and attention may still follow. */
  readonly isComplete: boolean;
}

/** Everything that the language machines have reported and that is still wanted. */
export interface LatestWork {
  /** Keyed by the number that `session.grow` returned. A cancelled one disappears. */
  readonly trees: ReadonlyMap<number, GrownTree>;
  readonly noise: { readonly id: number; readonly frame: NoiseFrame } | null;
  /** How many words the machine of 1948 has counted. */
  readonly wordsRead: number;
  /** The last thing that went wrong. The next answer takes it away. */
  readonly failure: { readonly machine: MachineId | null; readonly id: number | null } | null;
  /** Something that was asked is not answered yet. */
  readonly isBusy: boolean;
}

/**
 * What `LanguageView` hands to every stop. A stop renders exactly one `<Exhibit>` with its era as
 * `id`. It is created anew on every visit. It keeps the numbers of its own requests, cancels them
 * when it goes and shows only trees whose number it knows, see `useGrownTree`.
 *
 * With a scene, a stop calls `stage.show(scene, ...)` when it comes, sets centre and drift, and takes
 * its pointer handler back when it goes. After every method of the scene it calls `stage.wake()`.
 */
export interface StopProps {
  readonly era: Era;
  readonly stage: SceneStage | null;
  /** `null` while it is on its way, and for good if `isFlat`. */
  readonly scene: TreeScene | null;
  /** This device draws no film, so the stop shows its flat pictures. */
  readonly isFlat: boolean;
  readonly session: LanguageSession;
  readonly latest: LatestWork;
  /** Somebody wants no motion: finished pictures instead of films. */
  readonly isCalm: boolean;
  /** Somebody has stopped the picture. Whatever happens by itself has to wait. */
  readonly isStill: boolean;
  readonly goTo: (era: Era) => void;
}

/** Rendered by `PresentStops`, all others by `PastStops` or `Answer`. */
export const PRESENT_ERAS = ["2020", "2022", "2024", "2026", "tomorrow"] as const;

interface LanguageStop {
  readonly id: Era;
  readonly label: string;
  /** The heading of the stop. */
  readonly title: string;
}

export const LANGUAGE_STOPS: readonly LanguageStop[] = [
  { id: "start", label: "Überblick", title: "Dieselbe Frage, vier Maschinen" },
  { id: "1948", label: "1948", title: "1948: Zählen, welches Wort auf welches folgt" },
  { id: "2003", label: "2003", title: "2003: Wörter werden zu Zahlen" },
  { id: "2014", label: "2014", title: "2014: Eine Notiz, die mitwandert" },
  { id: "2017", label: "2017", title: "2017: Zurückschauen" },
  { id: "2020", label: "2020", title: "2020: Dasselbe, nur viel größer" },
  { id: "2022", label: "2022", title: "2022: Lob für ganze Antworten" },
  { id: "2024", label: "2024", title: "2024: Erst denken, dann antworten" },
  { id: "2026", label: "2026", title: "2026: Das Alte kehrt zurück" },
  { id: "tomorrow", label: "Morgen", title: "Morgen: Text aus Rauschen" },
  {
    id: "answer",
    label: "Antwort",
    title: "Funktionieren Sprachmodelle immer nach demselben Schema?",
  },
];

/** The `title` of `<Exhibit>`. */
export const getStopTitle = (era: Era): string =>
  LANGUAGE_STOPS.find(({ id }) => id === era)?.title ?? "";

/** The `stops` of `<Exhibit>`. */
export const createStops = (era: Era, goTo: (era: Era) => void) => ({
  label: "Sprachmodelle von 1948 bis morgen",
  items: LANGUAGE_STOPS,
  current: era,
  onChoose: (id: string) => {
    const stop = LANGUAGE_STOPS.find((one) => one.id === id);
    if (stop) goTo(stop.id);
  },
});
