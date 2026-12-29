import { describe, expect, it } from "vitest";
import { MODELS } from "../domain/models";
import { ERAS } from "../domain/language/eras";
import { EXHIBITS } from "../domain/learning/exhibits";
import { CHAPTERS } from "../features/story/chapters";
import {
  DEFAULT_STATE,
  LAST_CHAPTER,
  parseAppState,
  parseYear,
  serializeAppState,
  VIEWS,
} from "./appState";
import { getViewTitle, IMMERSIVE_VIEWS, isImmersive, NAVIGATION } from "./navigation";

describe("the address", () => {
  it("is empty for the default", () => {
    expect(serializeAppState(DEFAULT_STATE)).toBe("");
    expect(parseAppState("")).toEqual(DEFAULT_STATE);
  });

  it("keeps the whole selection", () => {
    const state = {
      view: "world",
      exhibit: "error",
      era: "2017",
      chapter: 5,
      year: 1974,
      company: "google",
      area: "games",
      period: "recent",
      reliability: "most",
      measure: "models",
      country: "FR",
      model: "GPT-4 (Mar 2023)",
    } as const;
    expect(parseAppState(serializeAppState(state))).toEqual(state);
  });

  it("ignores broken values", () => {
    expect(
      parseAppState(
        "?view=x&exhibit=x&era=2015&chapter=x&year=1500&company=x&area=y&period=z&reliability=&measure=1&country=QQ&model=",
      ),
    ).toEqual(DEFAULT_STATE);
  });

  it("accepts only years since the Perceptron", () => {
    expect(parseYear("1990")).toBe(1990);
    for (const value of ["1956", "2027", "199", "1990.5", "01990", "abcd", null]) {
      expect(parseYear(value), String(value)).toBeNull();
    }
  });

  it("leads to every chapter of the film and to no other", () => {
    expect(LAST_CHAPTER).toBe(CHAPTERS.length);
    expect(parseAppState("?view=story&chapter=5")).toEqual({ ...DEFAULT_STATE, chapter: 5 });
    expect(parseAppState(`?chapter=${CHAPTERS.length}`).chapter).toBe(CHAPTERS.length);
    for (const value of ["0", "11", "-1", "05", "5.0", "5.5", "1e1", " 5", "%205", "Infinity"]) {
      expect(parseAppState(`?chapter=${value}`).chapter, value).toBe(1);
    }
  });

  it("leads to every exhibit of the networks and to every stop of the language models", () => {
    for (const exhibit of EXHIBITS) {
      const state = { ...DEFAULT_STATE, view: "learn", exhibit } as const;
      expect(parseAppState(serializeAppState(state))).toEqual(state);
    }
    for (const era of ERAS) {
      const state = { ...DEFAULT_STATE, view: "language", era } as const;
      expect(parseAppState(serializeAppState(state))).toEqual(state);
    }
  });

  it("stays short, because the first exhibit and the first stop are not written", () => {
    const write = (changes: Partial<typeof DEFAULT_STATE>) =>
      serializeAppState({ ...DEFAULT_STATE, ...changes });
    expect(write({ view: "learn", exhibit: "earth" })).toBe("?view=learn");
    expect(write({ view: "learn", exhibit: "error" })).toBe("?view=learn&exhibit=error");
    expect(write({ view: "language", era: "start" })).toBe("?view=language");
    expect(write({ view: "language", era: "2017" })).toBe("?view=language&era=2017");
  });

  it("finds every model again by its name", () => {
    expect(new Set(MODELS.map(({ name }) => name)).size).toBe(MODELS.length);
    for (const { name } of MODELS) {
      const search = serializeAppState({ ...DEFAULT_STATE, model: name });
      expect(parseAppState(search).model).toBe(name);
    }
  });
});

describe("the menu", () => {
  it("names networks and language models right after the start, and never leaves out a view", () => {
    expect(NAVIGATION.map(({ view }) => view)).toEqual(VIEWS);
    expect(VIEWS.slice(0, 3)).toEqual(["story", "learn", "language"]);
    expect(getViewTitle("learn")).toBe("Maschinelles Lernen und neuronale Netze");
    expect(getViewTitle("language")).toBe("Sprachmodelle: gestern, heute, morgen");
  });

  it("fills every row on phones: two wide entries, five others, and four beside the button", () => {
    const wide = NAVIGATION.filter(({ isWide }) => isWide);
    expect(wide.map(({ view }) => view)).toEqual(["learn", "language"]);
    expect(wide.some(({ isMain }) => isMain)).toBe(false);
    expect(NAVIGATION.filter(({ isMain, isWide }) => !isMain && !isWide)).toHaveLength(5);
    expect(NAVIGATION.filter(({ isMain }) => isMain)).toHaveLength(4);
  });

  it("gives the whole window to the film, the networks and the language models only", () => {
    expect(NAVIGATION.map(({ view }) => view).filter(isImmersive)).toEqual(IMMERSIVE_VIEWS);
  });
});
