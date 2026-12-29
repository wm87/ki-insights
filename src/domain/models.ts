import file from "../data/models.json";
import type { Area } from "./areas";
import { toDecades } from "./scale";
import { toYear } from "./time";
import type { ModelsFile } from "./modelsFile";
import { ERROR_FACTORS, type Confidence } from "./uncertainty";

const AREA_BY_DOMAIN: Record<string, Area> = {
  Language: "language",
  Vision: "vision",
  "Image generation": "vision",
  Video: "vision",
  "3D modeling": "vision",
  Speech: "audio",
  Audio: "audio",
  Games: "games",
  Biology: "science",
  Medicine: "science",
  Mathematics: "science",
  "Earth science": "science",
  "Materials science": "science",
  Robotics: "robotics",
  Driving: "robotics",
};

export type { Confidence } from "./uncertainty";

const describeError = (factor: number) => `Faktor ${factor} nach oben oder unten möglich`;

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  confident: `gut belegt (${describeError(ERROR_FACTORS.confident)})`,
  likely: `wahrscheinlich (${describeError(ERROR_FACTORS.likely)})`,
  speculative: `grobe Schätzung (${describeError(ERROR_FACTORS.speculative)})`,
  unknown: "ohne Angabe zur Genauigkeit",
};

const CONFIDENCE: Record<string, Confidence> = {
  Confident: "confident",
  Likely: "likely",
  Speculative: "speculative",
};

export interface Model {
  readonly id: number;
  readonly name: string;
  readonly organization: string;
  readonly date: string;
  /** The date as a number, 2020.5 is the middle of 2020. */
  readonly year: number;
  readonly areas: readonly Area[];
  /** Computing steps of the whole training, `null` when nobody has an estimate. */
  readonly compute: number | null;
  /** Powers of ten on the scale of the journey, where the Perceptron is one millimetre. */
  readonly decades: number | null;
  readonly confidence: Confidence;
  /** ISO codes of the countries behind the model. */
  readonly countries: readonly string[];
  readonly link: string | null;
  /** Electrical power of the training in watts, an estimate. */
  readonly power: number | null;
  /** Whether anybody can download the finished model. */
  readonly isOpen: boolean;
}

const splitList = (text: string) => (text === "" ? [] : text.split(","));

function toAreas(domains: string): readonly Area[] {
  const areas = new Set<Area>();
  for (const domain of splitList(domains)) {
    // "Multimodal" always comes together with the kinds of data it combines.
    if (domain !== "Multimodal") areas.add(AREA_BY_DOMAIN[domain] ?? "other");
  }
  return areas.size > 0 ? [...areas] : ["other"];
}

const { rows, retrieved, source } = file as unknown as ModelsFile;

/** All models, oldest first. */
export const MODELS: readonly Model[] = rows.map(
  (
    [name, organization, date, domains, compute, confidence, countries, link, power, isOpen],
    id,
  ): Model => ({
    id,
    name,
    organization,
    date,
    year: toYear(date),
    areas: toAreas(domains),
    compute,
    decades: compute === null ? null : toDecades(compute),
    confidence: CONFIDENCE[confidence] ?? "unknown",
    countries: splitList(countries),
    link,
    power,
    isOpen,
  }),
);

export const MODELS_RETRIEVED = retrieved;
export const MODELS_SOURCE = source;

/** For names that texts rely on. A new version of the data must not silently break them. */
export function getModel(name: string): Model {
  const model = MODELS.find((entry) => entry.name === name);
  if (!model) throw new Error(`Unknown model: ${name}`);
  return model;
}

export function countModelsByCountry(models: readonly Model[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const code of models.flatMap(({ countries }) => countries)) {
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return counts;
}
