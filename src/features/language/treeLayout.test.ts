import { describe, expect, it } from "vitest";
import openingFile from "../../data/language/opening.json";
import type { OpeningTree, WordTree } from "../../domain/language/contract";
import { getDiscs, getPlace, getWay, layoutTree, TRUNK_HEIGHT, TRUNK_RADIUS } from "./treeLayout";

const OPENINGS = openingFile as readonly OpeningTree[];
const HEIGHTS = Array.from({ length: 1_200 }, (_, index) => (index + 0.5) / 100);

/** A tree with fresh words and any probabilities, to find what four trees never show. */
function createTree(seed: number): WordTree {
  let state = seed;
  const random = () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
  const nodes = [{ word: "", parent: -1, probability: 1, depth: 0 }];
  for (let index = 0; index < nodes.length && nodes.length < 300; index += 1) {
    const { probability, depth } = nodes[index] ?? { probability: 0, depth: 9 };
    if (depth > 6) continue;
    const parts = Array.from({ length: 1 + Math.floor(random() * 7) }, () => random() ** 3);
    const sum = parts.reduce((total, part) => total + part, random() * 0.1);
    for (const part of parts.sort((one, other) => other - one)) {
      const share = (probability * part) / sum;
      if (share > 0.004) {
        nodes.push({ word: "x", parent: index, probability: share, depth: depth + 1 });
      }
    }
  }
  return { begin: ["Am", "Morgen"], nodes };
}
const TREES = [
  ...OPENINGS.map(({ era, tree }) => [era, tree] as const),
  ...[3, 14, 159, 2_653].map((seed) => [`random ${String(seed)}`, createTree(seed)] as const),
];

describe.each(TREES)("the tree of %s", (_, tree) => {
  const shape = layoutTree(tree);

  it("is exactly as thick at every height as the words there are likely", () => {
    for (const height of HEIGHTS) {
      const discs = getDiscs(shape, height);
      const area = discs.reduce((sum, { radius }) => sum + radius ** 2, 0) / TRUNK_RADIUS ** 2;
      const likely = shape.branches.reduce(
        (sum, { from, to }, index) =>
          height > from[1] && height <= to[1] ? sum + (tree.nodes[index]?.probability ?? 0) : sum,
        0,
      );
      expect(Math.abs(area - likely)).toBeLessThan(1e-6);
      // Unlikely branches are left out, nothing is added. The file keeps five digits of every share.
      expect(area).toBeLessThan(1 + 1e-4);
    }
    expect(getDiscs(shape, TRUNK_HEIGHT / 2)).toHaveLength(1);
  });

  it("has no two branches of one height that grow through each other", () => {
    let worst = 0;
    for (const height of HEIGHTS) {
      const discs = getDiscs(shape, height);
      discs.forEach((one, index) => {
        for (const other of discs.slice(index + 1)) {
          const near = one.radius + other.radius;
          const missing = near - Math.hypot(one.x - other.x, one.z - other.z);
          worst = Math.max(worst, missing / near);
        }
      });
    }
    expect(worst).toBeLessThanOrEqual(0.06);
  });

  it("begins every branch where the one before ends", () => {
    tree.nodes.forEach(({ parent }, index) => {
      const [branch, before] = [shape.branches[index], shape.branches[parent]];
      if (!branch || !before) return;
      expect(branch.from[1]).toBeCloseTo(before.to[1], 9);
      const aside = Math.hypot(branch.from[0] - before.to[0], branch.from[2] - before.to[2]);
      expect(aside).toBeLessThan(before.radius * 1.35 + 1e-9);
      expect(getPlace(branch, branch.from[1])).toEqual(branch.from);
      expect(getPlace(branch, branch.to[1])[0]).toBeCloseTo(branch.to[0], 9);
    });
  });

  it("goes on from fork to fork without a step along the likeliest way", () => {
    const way = [...getWay(tree, -1)].slice(1);
    for (const node of way) {
      const [branch, before] = [
        shape.branches[node],
        shape.branches[tree.nodes[node]?.parent ?? -1],
      ];
      if (!branch || !before) continue;
      expect(branch.from[0] + branch.shift[0]).toBeCloseTo(before.to[0], 9);
      expect(branch.from[2] + branch.shift[1]).toBeCloseTo(before.to[2], 9);
      expect(branch.leanFrom).toEqual(before.leanTo);
      // As thick as the one before, except after a fork into very many.
      const isMany = before.radius > branch.radius * 4;
      if (!isMany) expect(branch.radius * branch.start).toBeCloseTo(before.radius, 9);
    }
  });

  it("looks the same every time", () => {
    expect(layoutTree(tree)).toEqual(shape);
  });
});

describe("the way through a tree", () => {
  const tree = createTree(8);

  it("leads from the trunk to the chosen word", () => {
    const node = tree.nodes.findLastIndex(({ depth }) => depth === 4);
    const way = [...getWay(tree, node)];
    expect(way).toHaveLength(5);
    expect(way).toContain(0);
    expect(way).toContain(node);
  });

  it("follows the likeliest word at every fork if none is chosen", () => {
    for (const node of getWay(tree, -1)) {
      const { parent, probability } = tree.nodes[node] ?? { parent: -1, probability: 0 };
      const others = tree.nodes.filter((other) => other.parent === parent);
      expect(probability).toBe(Math.max(...others.map((other) => other.probability)));
    }
  });
});
