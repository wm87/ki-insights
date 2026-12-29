import { expect, it, vi } from "vitest";
import { createGraphicsCard } from "../../test/graphicsCard";
import { stubContexts } from "../../test/contexts";
import { createGlyphAtlas, createLetterWriter } from "./glyphAtlas";
import { LETTERS } from "./ringLayout";
import { createTreeScene, TREE_SHOTS } from "./treeScene";
import { OPENING } from "../../domain/language/claims";
import { createSight } from "../../universe/camera";
import { QWEN4_LAYERS } from "./layerTower";

it("releases the tree programs when canvas text rendering is unavailable", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const card = createGraphicsCard();
  expect(await createTreeScene(card.gl, new AbortController().signal)).toBeNull();
  expect(card.getLeftovers()).toEqual([]);
});

it("draws labels through the actual atlas across tree, comparison and layer views", async () => {
  const card = createGraphicsCard();
  stubContexts(1024);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const scene = await createTreeScene(card.gl, new AbortController().signal);
  const first = OPENING.at(-1);
  if (!scene || !first) throw new Error("Missing scene");
  const { tree } = first;
  const { distance, azimuth, elevation, target } = TREE_SHOTS.opening.shot;
  const sight = createSight(
    {
      decades: Math.log10(distance * 1000),
      azimuth,
      elevation,
      target: target ?? [0, 0, 0],
      fold: 1,
    },
    { width: 1200, height: 800, ratio: 1 },
    [0.66, 0.5],
  );
  const view = {
    ...sight,
    gl: card.gl,
    quality: 3 as const,
    isCalm: true,
    seconds: 0,
    step: 0.1,
    share: 1,
  };
  const paint = (calm = true) => {
    const now = { ...view, isCalm: calm };
    scene.prepare?.(now);
    scene.draw(now);
  };
  scene.draw(view);
  scene.setText(tree.begin);
  scene.setText(tree.begin);
  scene.showTree(tree, "cut");
  scene.setRoots(first.influence, "thread");
  paint();
  expect(card.list("uniform1i")).toContainEqual(["uniform1i", "letters", 0]);
  expect(scene.getFinish?.(view)).toMatchObject({ exposure: 1.1 });
  scene.choose(1);
  paint(false);
  scene.showTree({ ...tree, nodes: tree.nodes.slice(0, 2) }, "grow");
  paint(false);
  scene.showTree(tree, "grow");
  const pair = [
    { tree, x: -3, label: "Yesterday" },
    { tree, x: 3, label: "Today" },
  ];
  scene.showSeveral(pair);
  paint();
  scene.showSeveral(pair);
  paint(false);
  scene.showSeveral(null);
  scene.showTree(tree, "cut");
  paint();
  scene.showTower(QWEN4_LAYERS);
  scene.lightTower("look");
  paint();
  scene.lightTower(null);
  scene.dispose();
  expect(card.getLeftovers()).toEqual([]);
});

it.each([true, false])(
  "packs every letter and frees both temporary textures (anisotropy %s)",
  async (supported) => {
    const card = createGraphicsCard({
      getExtension: () => (supported ? { TEXTURE_MAX_ANISOTROPY_EXT: 1 } : null),
    });
    const { texts } = stubContexts(400);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    Object.assign(document.fonts, {
      load: () => (supported ? Promise.resolve([]) : Promise.reject(new Error("offline"))),
    });
    try {
      const atlas = await createGlyphAtlas(card.gl, new AbortController().signal);
      if (!atlas) throw new Error("Missing texture");
      expect(warn).toHaveBeenCalledTimes(supported ? 0 : 1);
      expect(texts).toEqual(new Set(LETTERS));
      expect(card.list("drawArrays")).toHaveLength(2);
      expect(card.getLeftovers()).toEqual([atlas.texture]);
      for (const letter of LETTERS) {
        const glyph = atlas.find(letter);
        if (!glyph) throw new Error(letter);
        const [x, y, right, bottom] = glyph.area;
        expect(x >= 0 && y >= 0 && right <= 1 && bottom <= 1 && x < right && y < bottom).toBe(true);
      }
      const writer = createLetterWriter(atlas);
      const ink = [1, 0, 0, 1] as const;
      writer.addText("a".repeat(300), [0, 0, 0], [1, 0, 0], [0, 1, 0], 1, ink);
      const numbers = writer.getNumbers();
      expect(numbers).toHaveLength(300 * 17);
      expect(numbers[0]).toBeCloseTo(-(numbers[299 * 17] ?? 0));
      writer.clear();
      writer.addLetter("🐾", [0, 0, 0], [1, 0, 0], [0, 1, 0], 2, ink);
      expect(writer.getNumbers()).toHaveLength(0);
      writer.addStroke([0, 0, 0], [2, 4, 0], [0, 0, 1], 2, ink);
      expect([...writer.getNumbers().slice(0, 9)]).toEqual([1, 2, 0, 0, 0, 1, 1, 2, 0]);
      atlas.dispose();
      expect(card.getLeftovers()).toEqual([]);
    } finally {
      Reflect.deleteProperty(document.fonts, "load");
    }
  },
);

it("cleans up after an abort or missing canvas and skips strokes without a dot", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const card = createGraphicsCard();
  for (const signal of [AbortSignal.abort(), new AbortController().signal]) {
    expect(await createGlyphAtlas(card.gl, signal)).toBeNull();
    expect(card.getLeftovers()).toEqual([]);
  }
  const writer = createLetterWriter({ find: () => null });
  writer.addStroke([0, 0, 0], [2, 2, 2], [1, 0, 0], 1, [1, 1, 1, 1]);
  expect(writer.getNumbers()).toHaveLength(0);
});
