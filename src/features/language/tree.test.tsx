import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import openingFile from "../../data/language/opening.json";
import type { NoiseFrame, OpeningTree, WordTree } from "../../domain/language/contract";
import type { Vector } from "../../lib/matrix";
import type { SceneView, ShotLimits } from "../../stage/scene";
import { createGraphicsCard } from "../../test/graphicsCard";
import { createSight } from "../../universe/camera";
import type { LetterWriter } from "./glyphAtlas";
import { QWEN4_LAYERS } from "./layerTower";
import { getRingPlace, layoutRings, measureText } from "./ringLayout";
import { TreeFlat } from "./TreeFlat";
import { TreeList } from "./TreeList";
import { getLevel, layoutTree, TRUNK_RADIUS } from "./treeLayout";
import { createTreeScene, TREE_DISTANCE, TREE_SHOTS } from "./treeScene";
import { chooseLabels, stackLabels, type LabelWish } from "./wordLabels";

interface Written {
  readonly text: string;
  readonly middle: Vector;
  readonly right: Vector;
  readonly up: Vector;
  readonly size: number;
  readonly cover: number;
}

/** What the scene wrote last. There is no canvas here, so letters only get as far as the writer. */
const written: Written[] = [];
vi.mock(import("./glyphAtlas"), async (load) => {
  const { createLetterWriter } = await load();
  return {
    createGlyphAtlas: () =>
      Promise.resolve({ texture: {}, find: () => null, dispose: () => undefined }),
    createLetterWriter: (atlas): LetterWriter => {
      const writer = createLetterWriter(atlas);
      return {
        ...writer,
        clear: () => {
          writer.clear();
          written.length = 0;
        },
        addText: (text, middle, right, up, size, ink) => {
          written.push({ text, middle, right, up, size, cover: ink[3] });
        },
      };
    },
  };
});

const OPENINGS = openingFile as readonly OpeningTree[];
const getOpening = (era: OpeningTree["era"]) => {
  const found = OPENINGS.find((opening) => opening.era === era);
  if (!found) throw new Error(`No tree of ${era}`);
  return found;
};
/** "blaue" and "Fass" in "Ida legt die Münze in das blaue Fass". */
const LIFTED = [12, 13];
const DESK = [1440, 860] as const;
const PHONE = [390, 844] as const;
const TREE_WORDS = /^[^\d]+$/;

interface Look {
  readonly distance?: number;
  readonly azimuth?: number;
  readonly elevation?: number;
}

function look(
  name: keyof typeof TREE_SHOTS,
  [width, height]: readonly [number, number],
  more: Look = {},
  view: Partial<SceneView> = {},
): SceneView {
  const { distance, azimuth, elevation, target } = { ...TREE_SHOTS[name].shot, ...more };
  const sight = createSight(
    {
      decades: Math.log10(distance * 1000),
      azimuth,
      elevation,
      target: target ?? [0, 0, 0],
      fold: 1,
    },
    { width, height, ratio: 1 },
    width >= 768 ? [0.66, 0.5] : [0.5, 0.27],
  );
  return {
    ...sight,
    gl: {} as WebGL2RenderingContext,
    seconds: 0,
    step: 1 / 60,
    isCalm: false,
    quality: 3,
    share: 1,
    ...view,
  };
}

/** Every look that the hand may reach, the edges first. */
const getLooks = ({ distance, elevation }: ShotLimits): readonly Look[] =>
  [distance[0], 10, 24, distance[1]].flatMap((far) =>
    [elevation[0], 0.4, 1, elevation[1]].flatMap((high) =>
      [0, 1.3, 2.6, 3.9, 5.2].map((azimuth) => ({ distance: far, elevation: high, azimuth })),
    ),
  );

async function setUp() {
  const fronts: number[] = [];
  const card = createGraphicsCard({
    uniform1f: (place: unknown, value: number) => {
      if (place === "front" && value < 1e5) fronts.push(value);
    },
  });
  const scene = await createTreeScene(card.gl, new AbortController().signal);
  if (!scene) throw new Error("The scene did not come into being.");
  const draw = (view: SceneView) => {
    fronts.length = 0;
    scene.prepare?.(view);
    scene.draw(view);
    return written.map(({ text, middle, right, up, size, cover }) => {
      const spot = view.project(middle);
      const scale = view.focal / (spot?.depth ?? NaN);
      const height = Math.hypot(...up) * size * scale;
      return {
        ...{ text, right, up, cover, height },
        x: spot?.x ?? NaN,
        y: spot?.y ?? NaN,
        width: measureText(text) * size * scale,
      };
    });
  };
  /** Lets time pass in the same place. */
  const wait = (view: SceneView, seconds: number) => {
    for (let step = 0; step < seconds * 60; step += 1) draw(view);
    return draw(view);
  };
  return { card, scene, draw, wait, getHeight: () => Math.max(0, ...fronts) };
}

type Box = Pick<LabelWish, "x" | "y" | "width" | "height">;
const isApart = (one: Box, other: Box) =>
  Math.abs(one.x - other.x) >= (one.width + other.width) / 2 ||
  Math.abs(one.y - other.y) >= (one.height + other.height) / 2;

beforeEach(() => {
  written.length = 0;
});

describe("the words in the picture", () => {
  it("never cover each other and never get too many, from wherever somebody looks", async () => {
    const { scene, draw } = await setUp();
    for (const { tree } of OPENINGS) {
      scene.showTree(tree, "cut");
      scene.setLifted(LIFTED);
      for (const [size, most] of [
        [DESK, 46],
        [PHONE, 14],
      ] as const) {
        for (const more of getLooks(TREE_SHOTS.tree.limits)) {
          const words = draw(look("tree", size, more, { isCalm: true }));
          expect(words.length).toBeLessThanOrEqual(most + LIFTED.length);
          words.forEach((one, index) => {
            for (const other of words.slice(index + 1)) {
              expect(isApart(one, other), `${one.text} and ${other.text}`).toBe(true);
            }
          });
        }
      }
    }
  });

  it("always name the likeliest way in the opening", async () => {
    const { scene, draw } = await setUp();
    scene.showTree(getOpening("2017").tree, "cut");
    scene.setLifted(LIFTED);
    for (const [name, size] of [
      ["opening", DESK],
      ["openingPhone", PHONE],
    ] as const) {
      const words = draw(look(name, size, {}, { isCalm: true })).map(({ text }) => text);
      expect(words).toEqual(expect.arrayContaining(["blaue", "Fass", "im", "blauen", "Fass"]));
      expect(words.filter((word) => word === "Fass")).toHaveLength(2);
    }
  });

  it("stand upright and can be read when they rise from the ice, at every angle", async () => {
    const { scene, draw } = await setUp();
    scene.showTree(getOpening("2017").tree, "cut");
    scene.setLifted(LIFTED);
    for (const size of [DESK, PHONE]) {
      for (const more of getLooks(TREE_SHOTS.tree.limits)) {
        const view = look("tree", size, more, { isCalm: true });
        const risen = draw(view).slice(0, LIFTED.length);
        expect(risen.map(({ text }) => text).sort()).toEqual(["Fass", "blaue"]);
        for (const { height, up, right } of risen) {
          expect(height).toBeGreaterThanOrEqual(15);
          // Towards the upper edge of the picture, and the line along the lower edge.
          up.forEach((value, axis) => {
            expect(value).toBeCloseTo(view.up[axis] ?? NaN, 9);
          });
          expect(right).toEqual(view.right);
        }
      }
    }
  });

  it("move without a jump while a word is exchanged again and again", async () => {
    const { scene, draw, wait, getHeight } = await setUp();
    const [one, other] = [getOpening("2014").tree, getOpening("2017").tree];
    const red: WordTree = { ...other, begin: other.begin.with(12, "rote") };
    const view = look("opening", DESK);
    scene.showTree(one, "cut");
    scene.setLifted(LIFTED);
    wait(view, 1);
    let height = getHeight();
    let openness = 1;
    const top = layoutTree(one).height + 4;
    // Sinks within 0.35 seconds, and nothing else is that quick.
    const quickest = (top / 0.35 / 60) * 1.05;
    [0.1, 0.2, 0.05, 0.6, 0.9, 0.3, 2].forEach((seconds, round) => {
      scene.showTree(round % 2 === 0 ? red : one, "exchange");
      for (let step = 0; step < seconds * 60; step += 1) {
        const words = draw(view);
        expect(Math.abs(getHeight() - height)).toBeLessThan(quickest);
        height = getHeight();
        const risen = words.find(({ text }) => text === "blaue" || text === "rote");
        const now = Math.hypot(...(risen?.up ?? [NaN, NaN, NaN]));
        expect(Math.abs(now - openness)).toBeLessThan(0.25);
        openness = now;
      }
    });
    expect(draw(view).map(({ text }) => text)).toContain("rote");
  });

  it("take 0.35 seconds for the tile and 1.4 seconds for the tree", async () => {
    const { scene, draw, wait, getHeight } = await setUp();
    const { tree } = getOpening("2017");
    const view = look("opening", DESK);
    scene.showTree(tree, "cut");
    scene.setLifted(LIFTED);
    wait(view, 1);
    const top = getHeight();
    scene.showTree({ ...tree, begin: tree.begin.with(12, "rote") }, "exchange");
    let seconds = 0;
    const waitFor = (isReached: () => boolean) => {
      while (!isReached() && seconds < 9) {
        draw(view);
        seconds += 1 / 60;
      }
      return seconds;
    };
    const isFlat = () => {
      const rote = written.find(({ text }) => text === "rote");
      return rote !== undefined && Math.hypot(...rote.up) > 0.999;
    };
    expect(waitFor(isFlat)).toBeCloseTo(0.35, 1);
    const begin = waitFor(() => getHeight() < top * 0.05);
    expect(waitFor(() => getHeight() >= top) - begin).toBeCloseTo(1.4, 1);
    expect(scene.isMoving()).toBe(false);
  });
});

describe("the shots of the opening", () => {
  const { tree } = getOpening("2017");
  const { words } = layoutRings(tree.begin);
  const { branches } = layoutTree(tree);
  const getPlaces = (highest: number): readonly Vector[] => [
    [0, 0, 0],
    ...LIFTED.flatMap((index): readonly Vector[] => {
      const [x, , z] = getRingPlace(words[index]?.angle ?? NaN);
      return [
        [x, 0, z],
        [x, 1.3, z],
      ];
    }),
    ...branches.flatMap(({ to }) => (to[1] <= highest ? [to] : [])),
  ];

  it.each([
    ["opening", DESK, 12, 12],
    // On a phone the text needs the lower half, and five words up are enough.
    ["openingPhone", PHONE, getLevel(5), getLevel(5)],
  ] as const)("show the trunk, both words and the crown: %s", (name, size, highest, least) => {
    const view = look(name, size);
    const places = getPlaces(highest);
    expect(places.length).toBeGreaterThan(10);
    // The axis of the tree up to there, too, in case no branch happens to end so high.
    for (const place of [...places, [0, least, 0] as const]) {
      const spot = view.project(place);
      expect(spot).not.toBeNull();
      if (!spot) continue;
      expect(spot.x).toBeGreaterThan(8);
      expect(spot.x).toBeLessThan(size[0] - 8);
      expect(spot.y).toBeGreaterThan(8);
      expect(spot.y).toBeLessThan(size[1] - 8);
    }
  });
});

describe("the scene", () => {
  const NOISE: NoiseFrame = {
    step: 3,
    steps: 24,
    begin: ["Am", "Morgen", "."],
    words: ["Ein", null, "schläft", null],
    candidates: [
      [{ word: "Ein", share: 1 }],
      [
        { word: "Hund", share: 0.7 },
        { word: "Fass", share: 0.2 },
      ],
      [{ word: "schläft", share: 1 }],
      [{ word: ".", share: 0.4 }],
    ],
  };

  it("finds the word and the branch under a finger", async () => {
    const { scene, draw } = await setUp();
    const { tree } = getOpening("2017");
    scene.showTree(tree, "cut");
    scene.setLifted(LIFTED);
    const view = look("opening", DESK, {}, { isCalm: true });
    const words = draw(view);
    const im = words.filter(({ text }) => text === "im").at(-1);
    expect(scene.find(view, im?.x ?? 0, im?.y ?? 0)).toMatchObject({ kind: "node", index: 1 });
    const blaue = words.find(({ text }) => text === "blaue");
    expect(scene.find(view, blaue?.x ?? 0, blaue?.y ?? 0)).toMatchObject({
      kind: "word",
      index: 12,
    });
    expect(scene.find(view, 5, 5)).toBeNull();
  });

  it("grows on when the same tree comes with more branches", async () => {
    const { scene, draw, wait, getHeight } = await setUp();
    const { tree } = getOpening("2017");
    const view = look("opening", DESK);
    const nodes = tree.nodes.filter(({ depth }) => depth <= 3);
    scene.showTree({ begin: tree.begin, nodes }, "grow");
    wait(view, 0.5);
    const before = getHeight();
    expect(before).toBeGreaterThan(1);
    scene.showTree(tree, "grow");
    draw(view);
    expect(getHeight()).toBeGreaterThanOrEqual(before);
    wait(view, 2);
    expect(scene.isMoving()).toBe(false);
  });

  it("shows several trees with their names", async () => {
    const { scene, draw } = await setUp();
    scene.showSeveral(
      OPENINGS.slice(1).map(({ tree, era }, index) => ({
        tree,
        x: (index - 1) * TREE_DISTANCE,
        label: era,
      })),
    );
    const words = draw(look("three", DESK, {}, { isCalm: true })).map(({ text }) => text);
    expect(words).toEqual(expect.arrayContaining(["2003", "2014", "2017"]));
    expect(words.some((word) => TREE_WORDS.test(word))).toBe(true);
    scene.showSeveral(null);
    const left = draw(look("three", DESK, {}, { isCalm: true })).map(({ text }) => text);
    expect(left).not.toContain("2014");
  });

  it("breaks long names of trees into lines that never touch", async () => {
    const { scene, draw } = await setUp();
    const labels = ["vorher", "ein Fehler kostet nichts", "ein Fehler kostet einen Punkt"];
    const { tree } = getOpening("2017");
    scene.showSeveral(
      labels.map((label, index) => ({ tree, x: (index - 1) * TREE_DISTANCE, label })),
    );
    for (const size of [DESK, PHONE]) {
      const words = draw(look("three", size, {}, { isCalm: true }));
      const said = words.map(({ text }) => text).join(" ");
      for (const word of labels.join(" ").split(" ")) expect(said).toContain(word);
      words.forEach((one, index) => {
        for (const other of words.slice(index + 1)) {
          expect(isApart(one, other), `${one.text} and ${other.text}`).toBe(true);
        }
      });
    }
  });

  it("shows a text out of noise with the likeliest word above every open place", async () => {
    const { scene, draw } = await setUp();
    scene.showNoise(NOISE);
    const words = draw(look("noise", DESK, {}, { isCalm: true })).map(({ text }) => text);
    expect(words.sort()).toEqual(["Am", "Morgen", ".", "Ein", "schläft", "Hund", "."].sort());
  });

  it("keeps the words of a text out of noise apart, from the first step to the last", async () => {
    const { scene, draw } = await setUp();
    const { begin } = getOpening("2017").tree;
    const guesses = ["Nebelsund", "schläft", "Leuchtturm", "im", "schreien", "."];
    for (const size of [DESK, PHONE]) {
      for (let step = 0; step <= 8; step += 1) {
        scene.showNoise({
          ...{ step, steps: 8, begin: begin.slice(0, 15) },
          words: begin.slice(0, 40).map((word, index) => ((index * 5) % 8 < step ? word : null)),
          candidates: begin.slice(0, 40).map((_, index) => [
            { word: guesses[(index + step) % 6] ?? "", share: 0.6 },
            { word: "Öl", share: 0.4 },
          ]),
        });
        const words = draw(look("noise", size, {}, { isCalm: true }));
        words.forEach((one, index) => {
          expect(one.x - one.width / 2).toBeGreaterThan(0);
          expect(one.x + one.width / 2).toBeLessThan(size[0]);
          expect(one.y).toBeGreaterThan(20);
          // On a phone the lower part belongs to the text.
          expect(one.y).toBeLessThan(size[1] * (size === DESK ? 0.95 : 0.67));
          expect(one.height).toBeGreaterThan(size === DESK ? 13 : 9.5);
          for (const other of words.slice(index + 1)) {
            expect(isApart(one, other), `${one.text} and ${other.text}`).toBe(true);
          }
        });
      }
    }
  });

  it("names the discs of the look back with the numbers of their size", async () => {
    const { scene, draw } = await setUp();
    scene.showTree(getOpening("2017").tree, "cut");
    scene.showLookBack(true);
    const far = draw(look("disc", DESK, { distance: 1_800 }, { isCalm: true }));
    expect(far.map(({ text }) => text)).toEqual(["1.048.576 Textstücke"]);
    const near = draw(look("disc", DESK, { distance: 80 }, { isCalm: true }));
    expect(near.map(({ text }) => text)).toContain("2.048 Textstücke");
    // Seen from so many metres away, single words of the sentence say nothing.
    scene.setLifted(LIFTED);
    const words = draw(look("disc", DESK, { distance: 1_800 }, { isCalm: true }));
    expect(words.map(({ text }) => text)).not.toContain("blaue");
  });

  it("finds the layers of the tower", async () => {
    const { scene, draw } = await setUp();
    scene.showTower(QWEN4_LAYERS);
    const view = look("tower", DESK, {}, { isCalm: true });
    draw(view);
    const spot = view.project([0, 3, 0]);
    expect(scene.find(view, spot?.x ?? 0, spot?.y ?? 0)).toMatchObject({ kind: "layer" });
  });

  it("rests when nothing changes, and looks finished at once without motion", async () => {
    const { scene, draw } = await setUp();
    scene.showTree(getOpening("2017").tree, "grow");
    scene.setRoots(getOpening("2017").influence);
    draw(look("opening", DESK, {}, { isCalm: true }));
    draw(look("opening", DESK, {}, { isCalm: true }));
    expect(scene.isMoving()).toBe(false);
    scene.choose(5);
    expect(scene.isMoving()).toBe(true);
  });

  it("leaves nothing behind on the graphics card", async () => {
    const { card, scene, draw } = await setUp();
    const { tree, influence } = getOpening("2017");
    scene.showTree(tree, "cut");
    scene.setRoots(influence);
    draw(look("opening", DESK));
    scene.setRoots(influence, "thread");
    scene.setAttention([influence]);
    draw(look("roots", DESK, {}, { quality: 0 }));
    scene.showSeveral([{ tree, x: 0, label: "vorher" }]);
    draw(look("three", DESK));
    scene.showNoise(NOISE);
    draw(look("noise", DESK));
    scene.showTower(QWEN4_LAYERS);
    draw(look("tower", DESK));
    scene.dispose();
    expect(card.getLeftovers()).toEqual([]);
  });
});

describe("choosing which words may speak", () => {
  const createWish = (key: string, x: number, more: Partial<LabelWish> = {}): LabelWish => ({
    ...{ key, text: key, x, y: 100, width: 60, height: 20, score: 0.5, isNeeded: false },
    ...more,
  });
  const RULES = { width: 1000, height: 200, most: 9, shown: new Set<string>() };
  const getKeys = (wishes: readonly LabelWish[]) => wishes.map(({ key }) => key);

  it("prefers the likelier one, but keeps what can already be read", () => {
    const wishes = [createWish("im", 100, { score: 0.5 }), createWish("der", 120, { score: 0.6 })];
    expect(getKeys(chooseLabels(wishes, RULES))).toEqual(["der"]);
    expect(getKeys(chooseLabels(wishes, { ...RULES, shown: new Set(["im"]) }))).toEqual(["im"]);
  });

  it("does not say the same word twice nearby", () => {
    const wishes = [createWish("a", 100, { text: "Fass" }), createWish("b", 200, { text: "Fass" })];
    expect(getKeys(chooseLabels(wishes, RULES))).toEqual(["a"]);
    const far = [wishes[0] ?? createWish("a", 0), createWish("b", 600, { text: "Fass" })];
    expect(getKeys(chooseLabels(far, RULES))).toEqual(["a", "b"]);
  });

  it("lets a needed word change the side when its place is taken", () => {
    const wishes = [
      createWish("right", 300, { isNeeded: true, group: "im", score: 1 }),
      createWish("left", 100, { isNeeded: true, group: "im", score: 0.5 }),
    ];
    expect(getKeys(chooseLabels(wishes, RULES))).toEqual(["right"]);
    const taken = [{ x: 310, y: 95, width: 60, height: 20 }];
    expect(getKeys(chooseLabels(wishes, { ...RULES, taken }))).toEqual(["left"]);
  });

  it("lifts words over each other until none is covered", () => {
    const boxes = [0, 10, 20, 500].map((x) => ({ x, y: 50, width: 60, height: 20 }));
    const ways = stackLabels(boxes);
    expect(ways[0]).toBe(0);
    expect(ways[3]).toBe(0);
    const moved = boxes.map((box, index) => ({ ...box, y: box.y - (ways[index] ?? 0) }));
    moved.forEach((one, index) => {
      for (const other of moved.slice(index + 1)) expect(isApart(one, other)).toBe(true);
    });
  });
});

describe("the tree without depth", () => {
  it("has the same thickness and the same words as the tree with depth", () => {
    const { tree, influence } = getOpening("2014");
    const { container } = render(<TreeFlat chosen={-1} influence={influence} tree={tree} />);
    const branches = [...container.querySelectorAll(".tree-flat-branch")];
    expect(branches).toHaveLength(tree.nodes.length);
    const widths = branches.map((branch) => Number(branch.getAttribute("stroke-width")));
    const trunk = Math.max(...widths);
    const likeliest = tree.nodes.filter(({ depth }) => depth === 1).map((node) => node.probability);
    for (const probability of likeliest) {
      const expected = trunk * Math.sqrt(probability);
      expect(widths.some((width) => Math.abs(width - expected) < 0.11)).toBe(true);
    }
    expect(trunk).toBeCloseTo(TRUNK_RADIUS * 2 * 34, 1);
    const words = [...container.querySelectorAll(".tree-flat-word")].map(
      (word) => word.textContent,
    );
    expect(words).toEqual(expect.arrayContaining(["im", "blauen", "Fass"]));
  });

  it("shows which words decide, with thicker roots for more influence", () => {
    const { tree, influence } = getOpening("2017");
    const { container } = render(<TreeFlat chosen={-1} influence={influence} tree={tree} />);
    const origins = [...container.querySelectorAll(".tree-flat-origin text:first-child")];
    expect(origins.map((origin) => origin.textContent)).toEqual(
      expect.arrayContaining(["Münze", "blaue", "Fass"]),
    );
    expect(container.querySelectorAll(".tree-flat-root")).toHaveLength(origins.length);
  });

  it("is a shortcut for pointers and silent for screen readers", () => {
    const onChoose = vi.fn();
    const { tree } = getOpening("2017");
    const { container } = render(
      <TreeFlat chosen={-1} influence={null} onChoose={onChoose} tree={tree} />,
    );
    const branch = container.querySelector('[data-node="2"]');
    if (branch) fireEvent.click(branch);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(2);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("only names the bright way when it is small", () => {
    const { tree } = getOpening("2014");
    const { container } = render(<TreeFlat chosen={-1} influence={null} isSmall tree={tree} />);
    expect(container.querySelectorAll(".tree-flat-word:not(.is-chosen)")).toHaveLength(0);
    expect(container.querySelectorAll(".tree-flat-word").length).toBeGreaterThan(2);
  });
});

describe("the tree as a list", () => {
  function Example({ tree }: { readonly tree: WordTree }) {
    const [chosen, setChosen] = useState(-1);
    return <TreeList chosen={chosen} onChoose={setChosen} tree={tree} />;
  }
  const getFocused = () => document.activeElement?.getAttribute("aria-label");
  const press = (key: string) => {
    if (document.activeElement) fireEvent.keyDown(document.activeElement, { key });
  };

  it("says every word with its probability and shows at most eight per level", () => {
    const { tree } = getOpening("1948");
    render(<Example tree={tree} />);
    const first = screen.getAllByRole("treeitem").filter((item) => item.ariaLevel === "1");
    expect(first.length).toBeLessThanOrEqual(8);
    expect(first[0]).toHaveAccessibleName("im, 65,3 Prozent");
    const third = screen.getAllByRole("treeitem").filter((item) => item.ariaLevel === "3");
    // What is left out is said, too, after the last one that is shown.
    expect(third.at(-1)).toHaveAccessibleName(/, danach \d+ weitere Wörter, zusammen .+ Prozent$/);
    expect(screen.getByRole("tree")).toHaveAccessibleName("Was als Nächstes kommen kann");
  });

  it("can be walked, opened and chosen from with keys alone", () => {
    const { tree } = getOpening("2017");
    render(<Example tree={tree} />);
    const [first] = screen.getAllByRole("treeitem");
    first?.focus();
    const start = getFocused();
    // 99.97 percent, and nobody may read that as certain.
    expect(start).toBe("im, über 99,9 Prozent");
    press("ArrowDown");
    expect(getFocused()).toMatch(/^blauen, /);
    press("ArrowLeft");
    expect(document.activeElement).toHaveAttribute("aria-expanded", "false");
    press("ArrowRight");
    expect(document.activeElement).toHaveAttribute("aria-expanded", "true");
    press("ArrowRight");
    expect(getFocused()).toMatch(/^Fass, /);
    press("End");
    press("Enter");
    expect(document.activeElement).toHaveAttribute("aria-selected", "true");
    press("Home");
    expect(getFocused()).toBe(start);
    expect(screen.getAllByRole("treeitem").filter((item) => item.tabIndex === 0)).toHaveLength(1);
  });

  it("keeps modified keys native, moves up to the parent and resets the cursor on new predictions", () => {
    const select = vi.fn();
    const page = (era: OpeningTree["era"]) => (
      <TreeList tree={getOpening(era).tree} chosen={-1} onChoose={select} />
    );
    const { rerender } = render(page("2017"));
    const list = screen.getByRole("tree");
    fireEvent.click(list);
    for (const flags of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(fireEvent.keyDown(list, { key: "Enter", ...flags })).toBe(true);
    }
    expect(select).not.toHaveBeenCalled();
    const [first] = screen.getAllByRole("treeitem");
    first?.focus();
    press("Tab");
    press("ArrowDown");
    press("ArrowUp");
    expect(first).toHaveFocus();
    press("ArrowDown");
    press("ArrowLeft");
    press("ArrowLeft");
    expect(first).toHaveFocus();
    press(" ");
    expect(select).toHaveBeenCalledWith(1);
    press("End");
    rerender(page("1948"));
    expect(screen.getAllByRole("treeitem")[0]).toHaveFocus();
  });

  it("reaches every word of the tree by opening everything", () => {
    const { tree } = getOpening("2017");
    render(<Example tree={tree} />);
    screen.getAllByRole("treeitem")[0]?.focus();
    const heard = new Set<number>();
    for (let step = 0; step < 900; step += 1) {
      heard.add(Number(document.activeElement?.getAttribute("data-node")));
      const last = document.activeElement;
      if (last?.ariaExpanded === "false") press("ArrowRight");
      press("ArrowDown");
      if (document.activeElement === last) break;
    }
    const children = new Map<number, number>();
    const isListed = tree.nodes.map(({ parent }) => {
      const count = (children.get(parent) ?? 0) + 1;
      children.set(parent, count);
      return count <= 8;
    });
    const reachable = tree.nodes.flatMap((_, index) => {
      if (index === 0) return [];
      for (let at = index; at > 0; at = tree.nodes[at]?.parent ?? 0) if (!isListed[at]) return [];
      return [index];
    });
    expect(reachable.length).toBeGreaterThan(80);
    expect([...heard].sort((one, other) => one - other)).toEqual(reachable);
  });
});
