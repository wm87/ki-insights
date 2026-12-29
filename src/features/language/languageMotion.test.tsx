import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_STATE } from "../../app/appState";
import { OPENING } from "../../domain/language/claims";
import type { Era } from "../../domain/language/eras";
import type { SceneStage } from "../../stage/scene";
import { stubDialogs } from "../../test/dialogs";
import LanguageView from "./LanguageView";
import { PredictionTree } from "./PredictionTree";
import { useCues } from "./useTreeStage";

const scene = {
  showSeveral: vi.fn(),
  showTree: vi.fn(),
  setRoots: vi.fn(),
  setAttention: vi.fn(),
  setText: vi.fn(),
  choose: vi.fn(),
  setLifted: vi.fn(),
  showLookBack: vi.fn(),
};
const stage = {
  load: vi.fn(() => Promise.resolve(scene)),
  show: vi.fn(),
  setDrift: vi.fn(),
  setCentre: vi.fn(),
  setPointerHandler: vi.fn(),
  wake: vi.fn(),
  fly: vi.fn(),
};
const setStill = vi.fn();
let isStill = false;
vi.mock(import("../../stage/useSceneStage"), () => ({
  useSceneStage: () => ({
    stage: stage as unknown as SceneStage,
    kind: "film",
    isCalm: false,
    isStill,
    setStill,
  }),
}));
beforeEach(() => {
  stubDialogs();
  isStill = false;
});
afterEach(() => {
  vi.useRealTimers();
});

it("pauses the cue clock and resumes at the same point after a hidden tab", () => {
  vi.useFakeTimers();
  const cues = [0.1, 0.2];
  const { result, rerender } = renderHook((playing: boolean) => useCues(cues, playing), {
    initialProps: true,
  });
  act(() => {
    vi.advanceTimersByTime(128);
  });
  expect(result.current).toBe(1);
  rerender(false);
  act(() => {
    vi.advanceTimersByTime(2000);
  });
  expect(result.current).toBe(1);
  rerender(true);
  act(() => {
    vi.advanceTimersByTime(128);
  });
  expect(result.current).toBe(2);
});

it("keeps the stage through chapter changes and removes the four background trees on exit", async () => {
  const update = vi.fn();
  const page = (era: Era) => (
    <LanguageView
      heading="Sprache"
      state={{ ...DEFAULT_STATE, view: "language", era }}
      update={update}
    />
  );
  const { rerender, unmount } = render(page("answer"));
  await act(async () => {
    await Promise.resolve();
  });
  expect(scene.showSeveral.mock.lastCall?.[0]).toHaveLength(4);
  rerender(page("2003"));
  expect(scene.showSeveral).toHaveBeenLastCalledWith(null);
  const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  click(/Bewegung anhalten/);
  expect(setStill).toHaveBeenCalledWith(true);
  isStill = true;
  rerender(page("2003"));
  click(/Bewegung fortsetzen/);
  expect(setStill).toHaveBeenCalledWith(false);
  for (const year of ["2003", "2014"]) {
    click(/^Stationen /);
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: new RegExp("^" + year) }));
  }
  expect(update).toHaveBeenCalledOnce();
  expect(update).toHaveBeenCalledWith({ era: "2014" }, { addToHistory: true });
  rerender(page("2020"));
  expect(await screen.findByRole("heading", { level: 2, name: /^2020/ })).toBeVisible();
  expect(stage.load).toHaveBeenCalledOnce();
  unmount();
});

it("previews, selects and clears a continuation and opens an editable root", () => {
  const opening = OPENING.at(-1);
  if (!opening) throw new Error("Missing transformer");
  const onPick = vi.fn();
  const onEdit = vi.fn();
  const onDismiss = vi.fn();
  const page = (picked: number) => (
    <PredictionTree
      tree={opening.tree}
      influence={opening.influence}
      picked={picked}
      onPick={onPick}
      onEdit={onEdit}
      onDismiss={onDismiss}
      editable={[12, 13]}
      popup={<span>Farbe wählen</span>}
      paused
    />
  );
  const { container, rerender } = render(page(-1));
  const target = container.querySelector(".prediction-targets [data-node]");
  const root = container.querySelector("[data-root]");
  if (!target || !root) throw new Error("Missing interactive branches");
  const index = Number(target.getAttribute("data-node"));
  fireEvent.pointerOver(target);
  expect(screen.getByText(/Wortfolge ·/)).toBeVisible();
  fireEvent.pointerOut(target);
  expect(screen.getByText(/Vorhersage ·/)).toBeVisible();
  fireEvent.click(target);
  expect(onPick).toHaveBeenCalledWith(index);
  rerender(page(index));
  fireEvent.click(target);
  expect(onPick).toHaveBeenLastCalledWith(-1);
  fireEvent.click(root, { clientX: 87, clientY: 100 });
  expect(onEdit).toHaveBeenCalledWith(Number(root.getAttribute("data-root")), 87, 100);
  fireEvent.click(screen.getByRole("button", { name: "Auswahl schließen" }));
  expect(onDismiss).toHaveBeenCalledOnce();
});
