import { AREAS, type Area } from "../domain/areas";
import { COMPANY_IDS, type CompanyId } from "../domain/companyIds";
import { findCountry } from "../domain/countries";
import { RELIABILITIES, type Reliability } from "../domain/horizons";
import { ERAS, type Era } from "../domain/language/eras";
import { EXHIBITS, type ExhibitId } from "../domain/learning/exhibits";

export const VIEWS = [
  "story",
  "learn",
  "language",
  "history",
  "robot",
  "companies",
  "network",
  "skills",
  "models",
  "world",
  "sources",
] as const;
export type View = (typeof VIEWS)[number];

export const MEASURES = ["usage", "models"] as const;
/** What the world map shows: who uses AI, or who builds it. */
export type Measure = (typeof MEASURES)[number];

export const PERIODS = ["all", "recent"] as const;
export type Period = (typeof PERIODS)[number];

export interface AppState {
  readonly view: View;
  /** Which part of the neural networks is on the stage. */
  readonly exhibit: ExhibitId;
  /** The stop in the history of the language models. */
  readonly era: Era;
  /** The chapter of the film, counted from 1 as on the screen. */
  readonly chapter: number;
  /** The year that the history compares with today. */
  readonly year: number;
  /** The company whose effects are shown, `null` for all. */
  readonly company: CompanyId | null;
  readonly area: Area | null;
  readonly period: Period;
  readonly reliability: Reliability;
  readonly measure: Measure;
  /** ISO code of the selected country. */
  readonly country: string;
  /**
   * The model whose light is selected, `null` for none. This is its name and not its place in the
   * list, because a place belongs to another model as soon as the data is updated. Whether a model
   * of this name exists is for the view to find out, so that reading an address needs no data.
   */
  readonly model: string | null;
}

/** As many as the film has, see `chapters.ts`. */
export const LAST_CHAPTER = 10;
export const FIRST_YEAR = 1957;
export const LAST_YEAR = 2026;

export const DEFAULT_STATE: AppState = {
  view: "story",
  exhibit: "earth",
  era: "start",
  chapter: 1,
  year: 1990,
  company: null,
  area: null,
  period: "all",
  reliability: "half",
  measure: "usage",
  country: "DE",
  model: null,
};

const oneOf = <Option extends string>(options: readonly Option[], value: string | null) =>
  options.find((option) => option === value);

/** Accepts whole numbers only as the app writes them itself, so "05" and "5.0" do not count. */
function parseWholeNumber(value: string | null, first: number, last: number): number | null {
  if (value === null || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return number >= first && number <= last ? number : null;
}

export const parseYear = (value: string | null) => parseWholeNumber(value, FIRST_YEAR, LAST_YEAR);

/** Reads the state from a query string. Unknown or broken values fall back to the default. */
export function parseAppState(search: string): AppState {
  const params = new URLSearchParams(search);
  const country = params.get("country");
  const model = params.get("model");
  return {
    view: oneOf(VIEWS, params.get("view")) ?? DEFAULT_STATE.view,
    exhibit: oneOf(EXHIBITS, params.get("exhibit")) ?? DEFAULT_STATE.exhibit,
    era: oneOf(ERAS, params.get("era")) ?? DEFAULT_STATE.era,
    chapter: parseWholeNumber(params.get("chapter"), 1, LAST_CHAPTER) ?? DEFAULT_STATE.chapter,
    year: parseYear(params.get("year")) ?? DEFAULT_STATE.year,
    company: oneOf(COMPANY_IDS, params.get("company")) ?? null,
    area: oneOf(AREAS, params.get("area")) ?? null,
    period: oneOf(PERIODS, params.get("period")) ?? DEFAULT_STATE.period,
    reliability: oneOf(RELIABILITIES, params.get("reliability")) ?? DEFAULT_STATE.reliability,
    measure: oneOf(MEASURES, params.get("measure")) ?? DEFAULT_STATE.measure,
    country: country !== null && findCountry(country) ? country : DEFAULT_STATE.country,
    model: model === "" ? DEFAULT_STATE.model : model,
  };
}

/** Writes only what differs from the default, so that shared links stay short. */
export function serializeAppState(state: AppState): string {
  const params = new URLSearchParams();
  for (const key of [
    "view",
    "exhibit",
    "era",
    "chapter",
    "year",
    "company",
    "area",
    "period",
    "reliability",
    "measure",
    "country",
    "model",
  ] as const) {
    const value = state[key];
    if (value !== null && value !== DEFAULT_STATE[key]) params.set(key, String(value));
  }
  return params.size > 0 ? `?${params.toString()}` : "";
}
