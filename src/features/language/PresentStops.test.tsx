import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SceneStage, PointerHandler, StagePointer } from "../../stage/scene";
import type { Sight } from "../../universe/layer";
import type { TreeScene } from "./treeScene";
import { beforeEach, expect, it, vi } from "vitest";
import type { Era } from "../../domain/language/eras";
import type { NetId } from "../../domain/language/nets";
import { stubDialogs } from "../../test/dialogs";
import { fetchNumbers } from "../../test/languageNumbers";
import { PresentStops } from "./PresentStops";
import { NOISE_TEXTS, THINKING_TEXTS, TEACHING_NAMES } from "./presentTexts";
import { useLanguage } from "./useLanguage";

beforeEach(() => {
  stubDialogs();
  vi.stubGlobal("Worker", undefined);
  vi.stubGlobal("fetch", async (address: string) => {
    const id = address.split("/").pop()?.split(".")[0] as NetId;
    return new Response(await fetchNumbers(id));
  });
});

function visit(era: Era, film = false) {
  const scene = {
    showSeveral: vi.fn(),
    showTree: vi.fn(),
    showTower: vi.fn(),
    lightTower: vi.fn(),
    showNoise: vi.fn(),
    setLifted: vi.fn(),
    setAttention: vi.fn(),
    setRoots: vi.fn(),
    setText: vi.fn(),
    choose: vi.fn(),
    find: vi.fn(() => ({ kind: "layer", index: 3 })),
  };
  const stage = {
    show: vi.fn(),
    wake: vi.fn(),
    fly: vi.fn(),
    setCentre: vi.fn(),
    setDrift: vi.fn(),
    setPointerHandler: vi.fn<(handler: PointerHandler | null) => void>(),
    getSight: vi.fn(() => ({ right: [1, 0, 0], project: () => ({ x: 20, y: 80 }) })),
  };
  const goTo = vi.fn();
  function Stop() {
    const work = useLanguage();
    return (
      <PresentStops
        {...work}
        era={era}
        stage={film ? (stage as unknown as SceneStage) : null}
        scene={film ? (scene as unknown as TreeScene) : null}
        isFlat={!film}
        isCalm={!film}
        isStill={!film}
        goTo={goTo}
      />
    );
  }
  return { ...render(<Stop />), goTo, stage, scene };
}

const click = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));

it("compares the four context sizes and moves to training", () => {
  const { container, goTo } = visit("2020");
  const marks = container.querySelectorAll(".present-marks button");
  expect(marks).toHaveLength(4);
  for (const mark of marks) {
    fireEvent.click(mark);
    expect(mark).toHaveAttribute("aria-pressed", "true");
  }
  fireEvent.click(screen.getByRole("button", { name: /^Weiter:/ }));
  expect(goTo).toHaveBeenCalledWith("2022");
});

it("switches between teaching methods for a ship with a known owner", async () => {
  const { container } = visit("2022");
  const ship = screen.getByRole("combobox");
  fireEvent.change(ship, { target: { value: "Möwe" } });
  expect(ship).toHaveValue("Möwe");
  click(TEACHING_NAMES.strict);
  expect(screen.getByRole("button", { name: TEACHING_NAMES.strict })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  click(TEACHING_NAMES.strict);
  await waitFor(() => {
    expect(container.querySelectorAll(".present-trees figure:has(.tree-flat-word)")).toHaveLength(
      3,
    );
  });
});

it("compares a direct answer with a stepped solution and starts a new riddle", async () => {
  const { container } = visit("2024");
  const steps = screen.getByRole("slider");
  fireEvent.change(steps, { target: { value: "2" } });
  expect(steps).toHaveValue("2");
  click(THINKING_TEXTS.directButton);
  expect(container.querySelectorAll(".present-trees figure")).toHaveLength(1);
  click(THINKING_TEXTS.newButton);
  click(THINKING_TEXTS.thinkButton);
  await waitFor(() => {
    expect(container.querySelectorAll(".present-trees figure svg text").length).toBeGreaterThan(1);
  });
  click(THINKING_TEXTS.thinkButton);
  expect(container.querySelectorAll(".present-trees figure")).toHaveLength(2);
});

it("follows a layer under the pointer and retains a tapped choice until leaving the tower", () => {
  const { stage, scene, unmount } = visit("2026", true);
  const handler = stage.setPointerHandler.mock.lastCall?.[0];
  if (!handler) throw new Error("Missing tower handler");
  const point = (kind: StagePointer["kind"]) => {
    act(() => {
      handler({ kind, x: 40, y: 20 }, {} as Sight);
    });
  };
  point("hover");
  expect(stage.getSight).toHaveBeenCalled();
  point("leave");
  point("press");
  point("tap");
  expect(screen.getByRole("combobox")).toHaveValue("3");
  unmount();
  expect(scene.showTower).toHaveBeenLastCalledWith(null);
  expect(stage.setPointerHandler).toHaveBeenLastCalledWith(null);
});

it("brings the selected teaching closer and clears the comparison on exit", () => {
  const { scene, stage, unmount } = visit("2022", true);
  expect(scene.showSeveral.mock.lastCall?.[0]).toHaveLength(3);
  click(TEACHING_NAMES.guessing);
  expect(stage.fly).toHaveBeenLastCalledWith(expect.objectContaining({ distance: 16 }));
  unmount();
  expect(scene.showSeveral).toHaveBeenLastCalledWith(null);
});

it("shows the reading weights on the chosen step of the answer", async () => {
  const { scene, container } = visit("2024", true);
  click(THINKING_TEXTS.thinkButton);
  const step = container.querySelector(".present-chain button");
  if (!step) throw new Error("Missing step");
  fireEvent.click(step);
  expect(step).toHaveAttribute("aria-current", "step");
  await waitFor(() => {
    expect(scene.setRoots).toHaveBeenCalledWith(expect.anything());
  });
  expect(scene.showTree).toHaveBeenCalled();
});

it("hands generated noise frames to the scene and clears them on exit", async () => {
  const { scene, unmount } = visit("tomorrow", true);
  await waitFor(() => {
    expect(scene.showNoise).toHaveBeenCalledWith(expect.objectContaining({ step: 0 }));
  });
  unmount();
  expect(scene.showNoise).toHaveBeenLastCalledWith(null);
});

it("highlights each older idea and selects a particular layer of the tower", () => {
  const { container } = visit("2026");
  const years = container.querySelectorAll(".present-years button");
  expect(years.length).toBeGreaterThan(1);
  for (const year of years) {
    fireEvent.click(year);
    expect(year).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(year);
    expect(year).toHaveAttribute("aria-pressed", "false");
  }
  const layer = screen.getByRole("combobox");
  fireEvent.change(layer, { target: { value: "3" } });
  expect(layer).toHaveValue("3");
});

it("renders denoising rounds and alternates single-step and iterative generation", async () => {
  const { container } = visit("tomorrow");
  const round = screen.getByRole("slider");
  await waitFor(() => {
    expect(container.querySelector(".present-stills figure")).toBeInTheDocument();
  });
  fireEvent.change(round, { target: { value: "1" } });
  click(NOISE_TEXTS.onceButton);
  expect(round).toHaveAttribute("max", "1");
  click(NOISE_TEXTS.roundsButton);
  expect(round).not.toHaveAttribute("max", "1");
  click(NOISE_TEXTS.againButton);
  await waitFor(() => {
    expect(container.querySelector(".present-stills figure")).toBeInTheDocument();
  });
});
