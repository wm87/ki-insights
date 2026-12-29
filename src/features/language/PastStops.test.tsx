import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_STATE } from "../../app/appState";
import { OPENING } from "../../domain/language/claims";
import type { Era } from "../../domain/language/eras";
import { OPENING_TEXT } from "../../domain/language/world";
import type { PointerHandler, SceneStage, StagePointer } from "../../stage/scene";
import { stubDialogs } from "../../test/dialogs";
import type { Sight } from "../../universe/layer";
import LanguageView from "./LanguageView";
import { PastStops } from "./PastStops";
import { COMMON_TEXTS, NOTE_TEXTS, LOOKING_TEXTS } from "./pastTexts";
import type { Found, TreeScene } from "./treeScene";
import { useLanguage } from "./useLanguage";

// Replay the shipped predictions at the worker boundary. Each change still makes a new
// request and stale reports must be discarded by the real subscription.
vi.mock(import("./languageSession"), () => ({
  createLanguageSession: (report) => {
    let next = 0;
    return {
      grow: ({ machine, text }) => {
        const model = OPENING[["counts", "window", "memory", "transformer"].indexOf(machine)];
        if (!model) throw new Error(machine);
        const id = ++next;
        queueMicrotask(() => {
          report({ kind: "tree", id, tree: { ...model.tree, begin: text }, isComplete: true });
          report({
            kind: "roots",
            id,
            influence: Float32Array.from(model.influence),
            isWhole: true,
          });
        });
        return id;
      },
      cancel: vi.fn(),
      dispose: vi.fn(),
      condense: () => ++next,
    };
  },
}));

beforeEach(stubDialogs);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(button(name));
    await Promise.resolve();
  });
}

async function visit(era: Era, calm = true, still = !calm) {
  const goTo = vi.fn();
  const scene = {
    showTree: vi.fn(),
    showSeveral: vi.fn(),
    setText: vi.fn(),
    setLifted: vi.fn(),
    setRoots: vi.fn(),
    choose: vi.fn(),
    find: vi.fn<() => Found | null>(),
  };
  const stage = {
    show: vi.fn(),
    fly: vi.fn(),
    wake: vi.fn(),
    setDrift: vi.fn(),
    setPointerHandler: vi.fn<(handler: PointerHandler | null) => void>(),
  };
  function Stop() {
    const work = useLanguage();
    return (
      <PastStops
        era={era}
        {...work}
        scene={scene as unknown as TreeScene}
        stage={stage as unknown as SceneStage}
        isFlat={false}
        isCalm={calm}
        isStill={still}
        goTo={goTo}
      />
    );
  }
  const result = render(<Stop />);
  await act(async () => {
    await Promise.resolve();
  });
  const pointer = (kind: StagePointer["kind"], found: Found | null = null) => {
    scene.find.mockReturnValue(found);
    const handle = stage.setPointerHandler.mock.lastCall?.[0];
    if (!handle) throw new Error("Missing pointer handler");
    act(() => {
      handle({ kind, x: 100, y: 180 }, {} as Sight);
    });
  };
  return { scene, stage, goTo, pointer, ...result };
}

it("plays the automatic colour swap and lets the reader select a branch", async () => {
  vi.useFakeTimers();
  try {
    const { container } = await visit("2017", false, false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(button("Farbe: rote")).toBeVisible();
    const root = container.querySelector(".prediction [data-root]");
    if (!root) throw new Error("Missing root");
    fireEvent.click(root);
    await click("Auswahl schließen");
    const twig = container.querySelector(".prediction-targets [data-node]");
    if (!twig) throw new Error("Missing branch");
    fireEvent.click(twig);
    expect(button(COMMON_TEXTS.goOn)).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

it("animates the count model's continuation", async () => {
  vi.useFakeTimers();
  try {
    const { container } = await visit("1948", false, false);
    await click("Weiterschreiben");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(container.querySelector("blockquote mark")).toHaveTextContent(/\S/);
  } finally {
    vi.useRealTimers();
  }
});

it("switches between a four-way comparison, a single prediction and its interactive model", async () => {
  const { scene, goTo } = await visit("start");
  expect(scene.showSeveral.mock.lastCall?.[0]).toHaveLength(4);
  const rows = within(screen.getByRole("list", { name: /Modell und erste Wahl/ }));
  fireEvent.click(rows.getByRole("button", { name: /2014/ }));
  expect(scene.showSeveral).toHaveBeenLastCalledWith(null);
  expect(scene.setRoots).toHaveBeenLastCalledWith(expect.anything(), "thread");
  await click("Zum Modell von 2014");
  expect(goTo).toHaveBeenCalledWith("2014");
  fireEvent.click(rows.getByRole("button", { name: /2017/ }));
  await click("Baum in 3D");
  expect(button("Zur Baumgrafik")).toBeVisible();
  await click(COMMON_TEXTS.shortAnswer);
  await click("Von vorn: 1948");
  expect(goTo.mock.calls).toEqual([["2014"], ["answer"], ["1948"]]);
});

it("writes from a selected branch, resets and completes the automatic continuation", async () => {
  const { goTo, scene, pointer, container } = await visit("1948");
  expect(button("Weiterschreiben")).toBeEnabled();
  pointer("hover", { kind: "node", index: 1, tree: 0 });
  expect(scene.choose).toHaveBeenLastCalledWith(1);
  pointer("tap", { kind: "node", index: 1, tree: 0 });
  pointer("leave");
  await click(COMMON_TEXTS.goOn);
  expect(container.querySelector("blockquote mark")).toHaveTextContent(/\S/);
  await click("Von vorn");
  expect(container.querySelector("blockquote")).toBeNull();
  await click("Weiterschreiben");
  await waitFor(() => {
    expect(button("Weiterschreiben")).toBeEnabled();
  });
  expect(container.querySelector("blockquote mark")?.textContent.length).toBeGreaterThan(10);
  await click("Weiter: 2003");
  expect(goTo).toHaveBeenCalledWith("2003");
});

it("links word selection, hover, keyboard tree and the sources dialog", async () => {
  const { scene, pointer, goTo, stage, unmount } = await visit("2003");
  const select = screen.getByRole("combobox");
  fireEvent.change(select, { target: { value: "Fass" } });
  expect(select).toHaveValue("Fass");
  expect(scene.setLifted).toHaveBeenLastCalledWith([OPENING_TEXT.indexOf("Fass")]);
  const word = { kind: "word", index: 12, tree: 0 } as const;
  pointer("hover", word);
  pointer("hover", word);
  pointer("tap", word);
  expect(select).toHaveValue("blaue");
  pointer("drag");
  pointer("press");
  pointer("tap", null);
  await click(COMMON_TEXTS.list);
  const item = screen.getAllByRole("treeitem")[0];
  if (!item) throw new Error("Missing word");
  fireEvent.click(item);
  expect(item).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(item, { key: "ArrowDown" });
  fireEvent.keyDown(document.activeElement ?? item, { key: "Enter" });
  await click(COMMON_TEXTS.list);
  expect(screen.queryByRole("tree")).toBeNull();
  await click("Weiter: 2014");
  expect(goTo).toHaveBeenCalledWith("2014");
  await click("Genauer");
  expect(within(screen.getByRole("dialog")).getAllByRole("link").length).toBeGreaterThan(0);
  unmount();
  expect(stage.setPointerHandler).toHaveBeenLastCalledWith(null);
});

it("limits the number of remembered items and removes the comparison when closed", async () => {
  const { scene, goTo } = await visit("2014");
  expect(button(NOTE_TEXTS.removeButton)).toBeDisabled();
  await click(COMMON_TEXTS.roots);
  expect(button(COMMON_TEXTS.roots)).toHaveAttribute("aria-pressed", "true");
  for (let i = 0; i < 3; i += 1) await click(NOTE_TEXTS.addButton);
  expect(button(NOTE_TEXTS.addButton)).toBeDisabled();
  const items = within(screen.getByRole("list", { name: NOTE_TEXTS.putAway }));
  expect(items.getAllByRole("listitem")).toHaveLength(4);
  await click(NOTE_TEXTS.removeButton);
  expect(items.getAllByRole("listitem")).toHaveLength(3);
  await click(NOTE_TEXTS.compareButton);
  expect(scene.showSeveral.mock.lastCall?.[0]).toMatchObject([
    { label: "2014" },
    { label: "2017" },
  ]);
  await click(NOTE_TEXTS.compareButton);
  expect(scene.showSeveral).toHaveBeenLastCalledWith(null);
  await click(NOTE_TEXTS.next);
  expect(goTo).toHaveBeenCalledWith("2017");
});

it("edits both past words, inspects layers and keeps the selected sentence when changing the view", async () => {
  const { scene, stage, goTo, pointer, container } = await visit("2017", false);
  await click("rote");
  expect(button("Farbe: rote")).toBeVisible();
  expect(container.querySelector(".language-result")).toHaveTextContent(/26/);
  await click("Behälter: Fass");
  const choices = within(screen.getByRole("group", { name: "Behälter" }));
  const other = choices.getAllByRole("button", { pressed: false })[0];
  if (!other) throw new Error("No container");
  const name = other.textContent;
  await act(async () => {
    fireEvent.click(other);
    await Promise.resolve();
  });
  expect(button("Behälter: " + name)).toBeVisible();
  await click("nach einer");
  expect(screen.getByText(/^Dieses Netz hat drei Schichten/)).toBeVisible();
  await click("alle drei");
  await click("Baum in 3D");
  expect(stage.fly).toHaveBeenCalled();
  pointer("hover", { kind: "word", index: 12, tree: 0 });
  expect(screen.getByText(LOOKING_TEXTS.tapHint)).toBeVisible();
  pointer("tap", { kind: "word", index: 12, tree: 0 });
  pointer("leave");
  const palette = container.querySelector<HTMLElement>(".language-choice");
  if (!palette) throw new Error("Missing colour selector");
  await act(async () => {
    fireEvent.click(within(palette).getByRole("button", { name: "grüne" }));
    await Promise.resolve();
  });
  expect(scene.showTree).toHaveBeenLastCalledWith(expect.anything(), "exchange");
  expect(button("Farbe: grüne")).toBeVisible();
  await click(COMMON_TEXTS.roots);
  await click(LOOKING_TEXTS.compareButton);
  expect(scene.showSeveral.mock.lastCall?.[0]).toMatchObject([
    { label: "1948" },
    { label: "2017" },
  ]);
  await click(LOOKING_TEXTS.compareButton);
  pointer("tap", { kind: "node", index: 1, tree: 0 });
  await click(COMMON_TEXTS.goOn);
  expect(container.querySelector("blockquote")).toBeInTheDocument();
  await click("Von vorn");
  await click("Zur Baumgrafik");
  expect(button("Behälter: " + name)).toBeVisible();
  await click(LOOKING_TEXTS.next);
  expect(goTo).toHaveBeenCalledWith("2020");
});

it("opens the short answer, links its claims back to the lessons and restores heading focus", async () => {
  const update = vi.fn();
  const page = (era: Era) => (
    <LanguageView
      heading={<h1>Sprachmodelle</h1>}
      state={{ ...DEFAULT_STATE, view: "language", era }}
      update={update}
    />
  );
  const { rerender } = render(page("2003"));
  await click(COMMON_TEXTS.shortAnswer);
  expect(update).toHaveBeenCalledWith({ era: "answer" }, { addToHistory: true });
  rerender(page("answer"));
  expect(screen.getByRole("heading", { level: 2 })).toHaveFocus();
  expect(screen.getAllByRole("table").length).toBeGreaterThanOrEqual(2);
  const link = screen.getAllByRole("button", { name: /^Ansehen:/ })[0];
  if (!link) throw new Error("No lesson references");
  fireEvent.click(link);
  expect(update).toHaveBeenCalledTimes(2);
  await click("Zurück zum Überblick");
  expect(update).toHaveBeenLastCalledWith({ era: "start" }, { addToHistory: true });
});
