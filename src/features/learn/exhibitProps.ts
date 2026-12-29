import type { ExhibitId } from "../../domain/learning/exhibits";
import type { SceneChange, SceneStage } from "../../stage/scene";

/**
 * What `LearnView` hands to every exhibit. An exhibit is the default export of its file and renders
 * exactly one `<Exhibit>` with one `<h2 tabIndex={-1}>`. It is created anew on every visit, so
 * whatever should outlast the visit, such as a trained net, lives outside the component. When the
 * exhibit changes, `LearnView` scrolls to the top and moves the focus to the new `<h2>`.
 */
export interface LearnExhibitProps {
  /**
   * `null` while it is not known whether the device can draw, and for good if it cannot. Text and
   * controls work without it.
   */
  readonly stage: SceneStage | null;
  /** The device asks for less motion: finished pictures instead of films. */
  readonly isCalm: boolean;
  /** How the scene of this exhibit replaces the last one, for the first call of `SceneStage.show`. */
  readonly change: SceneChange;
  /**
   * To be called once the opening of the exhibit is over and its own calculations no longer need the
   * processor. Then the glass ball starts to learn in advance. More calls do no harm.
   */
  readonly onSettled: () => void;
  readonly goTo: (exhibit: ExhibitId) => void;
  /** Opens the overview of the language models. */
  readonly openLanguage: () => void;
}

/** For the `stops` of `<Exhibit>`, the same in every exhibit. `title` is the heading of the exhibit. */
export const LEARN_STOPS = [
  {
    id: "earth",
    label: "Die Erde",
    title: "Niemand hat ihr gesagt, dass die Erde rund ist",
  },
  {
    id: "net",
    label: "Das Netz",
    title: "Ein neuronales Netz, in das du hineinsehen kannst",
  },
  {
    id: "error",
    label: "Der Fehler",
    title: "Wie ein Netz aus einem Fehler lernt",
  },
] as const satisfies readonly {
  readonly id: ExhibitId;
  readonly label: string;
  readonly title: string;
}[];
