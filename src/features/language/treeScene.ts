import type { NoiseFrame, WordTree } from "../../domain/language/contract";
import type { Matrix, Vector } from "../../lib/matrix";
import {
  drawMesh,
  loadMesh,
  startProgram,
  updateMesh,
  waitForPrograms,
  type Mesh,
  type Program,
} from "../../lib/webgl";
import type { CreateScene, Scene, SceneView, Shot, ShotLimits } from "../../stage/scene";
import type { Sight } from "../../universe/layer";
import { createGlyphAtlas, createLetterWriter, type Ink } from "./glyphAtlas";
import { CRACKS_FRAGMENT, ICE_FRAGMENT, SCREEN_VERTEX } from "./iceShaders";
import { createTowerState, getLayerHeight, type LayerTower, type TowerPart } from "./layerTower";
import { createLookBackDisc, createPerson, LARGEST_DISC, LOOK_BACK_MARKS } from "./lookBackDisc";
import { createNoiseColumns } from "./noiseColumns";
import { getRingPlace, isMark, measureText, TYPE_SIZE } from "./ringLayout";
import { createRingText, getLetterPlaces, type RingText } from "./ringText";
import { getPlace, getWay, layoutTree, TRUNK_HEIGHT, type TreeShape } from "./treeLayout";
import {
  BRANCH_FIELDS,
  BRANCH_NUMBERS,
  createChangingMesh,
  createPlate,
  createTarget,
  createTube,
  getDetail,
  getStraight,
  LETTER_FIELDS,
  paintPattern,
  PLATE_FIELDS,
  ROOT_FIELDS,
  THREAD_FIELDS,
  TIP_FIELDS,
  type Target,
} from "./treeParts";
import {
  BRANCH_FRAGMENT,
  BRANCH_VERTEX,
  LETTER_FRAGMENT,
  LETTER_VERTEX,
  PLATE_FRAGMENT,
  PLATE_VERTEX,
  ROOT_FRAGMENT,
  ROOT_VERTEX,
  THREAD_VERTEX,
  TIP_FRAGMENT,
  TIP_VERTEX,
} from "./treeShaders";
import { chooseLabels, stackLabels, type LabelWish, type Obstacle } from "./wordLabels";

/** What lies under a pointer: a node of the tree, a word of the rings or a layer of the tower. */
export interface Found {
  readonly kind: "node" | "word" | "layer";
  readonly index: number;
  /** Which one of several trees, 0 if there is only one. */
  readonly tree: number;
}

/**
 * The tree of everything a machine could say next, on black ice, with the text so far in rings around
 * it. Every method may be called at any moment, and the picture goes on from where it is. After each
 * of them the caller wakes the stage.
 *
 * The scene shows one thing at a time: the tree, several trees, the tower or the columns of noise.
 * Whoever leaves takes its own thing away with `null`, then the tree is back.
 */
export interface TreeScene extends Scene {
  /**
   * `grow`: the old tree sinks, the new one grows. `exchange`: first the changed words turn over and
   * a warm wave runs along their roots to the trunk. `cut`: there at once. A tree that only
   * continues the one before, because the machine is still computing, simply grows on.
   */
  readonly showTree: (tree: WordTree, how: "grow" | "exchange" | "cut") => void;
  /** Changes the text on the ice at once, while the machine still computes the tree for it. */
  readonly setText: (words: readonly string[]) => void;
  /**
   * One number for each word of the text, `null` for no roots. After an exchange the old roots stay
   * at half light until this is called again. `thread` leads one root from word to word, as the
   * machine of 2014 reads, instead of one from every word to the trunk.
   */
  readonly setRoots: (influence: ArrayLike<number> | null, form?: "fan" | "thread") => void;
  /** One list for each look of the net, the first layer first. In it one share for each word. */
  readonly setAttention: (weights: readonly ArrayLike<number>[] | null) => void;
  /** Lights up the way to a node, -1 for the likeliest way. */
  readonly choose: (node: number) => void;
  /** These words of the rings rise and turn upright to the viewer. The front ones win. */
  readonly setLifted: (words: readonly number[]) => void;
  /** Trees side by side, `x` in units of the tree. */
  readonly showSeveral: (
    trees:
      readonly { readonly tree: WordTree; readonly x: number; readonly label: string }[] | null,
  ) => void;
  readonly showNoise: (frame: NoiseFrame | null) => void;
  /** Lets the rings go on to the length that the machines of 2020 and 2026 overlook. */
  readonly showLookBack: (isOpen: boolean) => void;
  readonly showTower: (tower: LayerTower | null) => void;
  readonly lightTower: (part: TowerPart | null) => void;
  /** `x` and `y` in CSS pixels, like the places of `Sight.project`. */
  readonly find: (sight: Sight, x: number, y: number) => Found | null;
}

type ShotName =
  "opening" | "openingPhone" | "sentence" | "tree" | "roots" | "three" | "disc" | "tower" | "noise";
interface FramedShot {
  readonly shot: Shot;
  readonly limits: ShotLimits;
}

const NEAR_AND_FAR: ShotLimits = { distance: [5, 40], elevation: [0.06, 1.4] };
const frame = (
  distance: number,
  azimuth: number,
  elevation: number,
  height: number,
  limits = NEAR_AND_FAR,
): FramedShot => ({ shot: { distance, azimuth, elevation, target: [0, height, 0] }, limits });

/** Distance between two trees that stand side by side in the shot `three`. */
export const TREE_DISTANCE = 6.6;

/** `sentence` is a beginning for the opening: close over the ice, where the text can be read. */
export const TREE_SHOTS: Readonly<Record<ShotName, FramedShot>> = {
  opening: frame(28.5, 0.35, 0.3, 4.4),
  openingPhone: frame(29, 0.35, 0.3, 2.9),
  sentence: frame(15.5, 0.2, 0.85, 0.3),
  tree: frame(24, 0.35, 0.27, 4.4),
  roots: frame(14.5, 0.35, 0.4, -0.5),
  three: frame(34, 0.1, 0.24, 4.6),
  disc: frame(12, 0.35, 1.05, 0, { distance: [6, 2_600], elevation: [0.2, 1.4] }),
  tower: frame(27, 0.5, 0.25, 4.9),
  noise: frame(22.5, 0, 0.74, 0.4),
};

const SECTIONS = 14;
const SIDES = 28;
/** The toes of the trunk are the only fine shape, and there is only one trunk. */
const FOOT_SECTIONS = 24;
const FOOT_SIDES = 112;
const ROOT_SECTIONS = 36;
/** A thread goes around the trunk several times. */
const THREAD_SECTIONS = 220;
/** So far below the front a branch has its full thickness. `BRANCH_VERTEX` uses the same number. */
const SOFT = 3.2;
const SINK_SECONDS = 0.35;
const WAVE_SECONDS = 0.3;
const GROW_SECONDS = { grow: 0.9, exchange: 1.4, cut: 0.01 } as const;
const ROOT_SECONDS = 0.7;
const DIM_SECONDS = 0.3;
const HALF_LIGHT = 0.35;
const CHOOSE_SECONDS = 0.25;
const MORPH_SECONDS = 0.35;
const LABEL_SECONDS = 0.22;
/** From farther away the tree is too small to speak. */
const FARTHEST_WORDS = 64;
const STAND_SECONDS = 0.5;
/** Longer than any motion, for people who want none. */
const EVERYTHING = 60;
/** Roots thinner than that would only be noise. */
const LEAST_INFLUENCE = 0.012;
const LEAST_ATTENTION = 0.06;
const WARM: Vector = [1, 0.55, 0.2];
/** Letters of lifted words are never smaller, in CSS pixels. */
const LEAST_LIFTED = 17;
/** And never larger, or a close look would show nothing else. */
const MOST_LIFTED = 58;
const LIFTED_SIZE = 0.72;
const LIFTED_HEIGHT = 0.55;
const QUAD = Float32Array.from([-1, -1, 1, -1, -1, 1, 1, 1]);
/** Finger and mouse need not hit a thin branch exactly, in CSS pixels. */
const REACH_OF_HAND = 14;

interface Crown {
  readonly id: number;
  readonly tree: WordTree;
  readonly shape: TreeShape;
  /** The trunk, and everything that grows out of it. */
  readonly trunk: Mesh;
  readonly branches: Mesh;
  readonly tips: Mesh | null;
  readonly tipNodes: readonly number[];
  /** As it should be, as it was before it grew on, and as it is. */
  readonly goal: Float32Array;
  readonly start: Float32Array | null;
  readonly numbers: Float32Array;
  morph: number;
  /** 0 to 1 for every node, how much it belongs to the chosen way. */
  readonly light: Float32Array;
  way: ReadonlySet<number>;
  state: "waiting" | "growing" | "standing" | "sinking";
  wait: number;
  /** The tree is there up to this height. */
  front: number;
  /** Units per second. */
  pace: number;
}

interface Wave {
  readonly words: readonly number[];
  readonly time: number;
}

/** A text on the ice with its roots and its tree. */
interface Stand {
  readonly x: number;
  readonly label: string;
  readonly ring: RingText;
  crowns: readonly Crown[];
  influence: ArrayLike<number> | null;
  form: "fan" | "thread";
  hasRoots: boolean;
  /** 0 to 1: how far the roots have grown, and their light. */
  reach: number;
  dim: number;
  isMeasured: boolean;
  /** Warm light on its way from exchanged words to the trunk. Below 0 it has not started yet. */
  waves: readonly Wave[];
  attention: readonly ArrayLike<number>[] | null;
  /** 0 to 1. */
  presence: number;
}

interface WordLabel extends LabelWish {
  readonly ink: Ink;
  readonly depth: number;
}

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const move = (value: number, goal: number, way: number) =>
  value < goal ? Math.min(goal, value + way) : Math.max(goal, value - way);
const ease = (time: number) => time * time * (3 - 2 * time);

const isSameText = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((word, index) => word === other[index]);

/** For every node of the new tree the same one in the old tree, or `null` if it is another tree. */
function matchGrowth(old: WordTree, next: WordTree): ReadonlyMap<number, number> | null {
  if (!isSameText(old.begin, next.begin) || next.nodes.length < old.nodes.length) return null;
  const getNames = ({ nodes }: WordTree) => {
    const names: string[] = [];
    nodes.forEach(({ word, parent }, index) => {
      names[index] = `${names[parent] ?? ""} ${word}`;
    });
    return names;
  };
  const known = new Map(getNames(next).map((name, index) => [name, index]));
  const matches = new Map<number, number>();
  for (const [index, name] of getNames(old).entries()) {
    const match = known.get(name);
    const change =
      (next.nodes[match ?? -1]?.probability ?? 2) - (old.nodes[index]?.probability ?? 0);
    if (match === undefined || Math.abs(change) > 1e-6) return null;
    matches.set(match, index);
  }
  return matches;
}

/** A small crown with the shape of a real one, for the picture of a model that does not run here. */
function createWordlessTree(): WordTree {
  const nodes = [{ word: "", parent: -1, probability: 1, depth: 0 }];
  for (let index = 0; index < nodes.length; index += 1) {
    const { depth, probability } = nodes[index] ?? { depth: 3, probability: 0 };
    if (depth >= 3) continue;
    for (const share of depth === 0 ? [1] : [0.46, 0.24, 0.14, 0.08, 0.05]) {
      const node = { word: "", parent: index, probability: probability * share, depth: depth + 1 };
      if (node.probability > 0.01) nodes.push(node);
    }
  }
  return { begin: [], nodes };
}

const createStand = (x: number, label: string): Stand => ({
  x,
  label,
  ring: createRingText(),
  crowns: [],
  influence: null,
  form: "fan",
  hasRoots: false,
  reach: 0,
  dim: 1,
  isMeasured: true,
  waves: [],
  attention: null,
  presence: 0,
});

/** The place at a depth that appears at a point of the picture. */
function getPlaceInPicture(view: Sight, x: number, y: number, depth: number): Vector {
  const ahead = view.forward.map((value, axis) => (view.eye[axis] ?? 0) + value * depth);
  const middle = view.project([ahead[0] ?? 0, ahead[1] ?? 0, ahead[2] ?? 0]);
  const across = ((x - (middle?.x ?? 0)) * depth) / view.focal;
  const down = ((y - (middle?.y ?? 0)) * depth) / view.focal;
  const get = (axis: 0 | 1 | 2) =>
    (ahead[axis] ?? 0) + view.right[axis] * across - view.up[axis] * down;
  return [get(0), get(1), get(2)];
}

export const createTreeScene: CreateScene<TreeScene> = async (gl, signal) => {
  const started = [
    startProgram(gl, BRANCH_VERTEX, BRANCH_FRAGMENT),
    startProgram(gl, TIP_VERTEX, TIP_FRAGMENT),
    startProgram(gl, ROOT_VERTEX, ROOT_FRAGMENT),
    startProgram(gl, THREAD_VERTEX, ROOT_FRAGMENT),
    startProgram(gl, LETTER_VERTEX, LETTER_FRAGMENT),
    startProgram(gl, PLATE_VERTEX, PLATE_FRAGMENT),
    startProgram(gl, SCREEN_VERTEX, ICE_FRAGMENT),
    startProgram(gl, SCREEN_VERTEX, CRACKS_FRAGMENT),
  ] as const;
  const [atlas, programs] = await Promise.all([
    createGlyphAtlas(gl, signal),
    waitForPrograms(started, signal),
  ]);
  if (!atlas || !programs) {
    atlas?.dispose();
    if (programs) for (const { remove } of started) remove();
    return null;
  }
  const [
    branchProgram,
    tipProgram,
    rootProgram,
    threadProgram,
    letterProgram,
    plateProgram,
    iceProgram,
    crackProgram,
  ] = programs;
  const cracks = paintPattern(gl, crackProgram);
  const empty = gl.createVertexArray();
  const lying = createLetterWriter(atlas);
  const standing = createLetterWriter(atlas);
  const tube = createTube(SECTIONS, SIDES);
  const footTube = createTube(FOOT_SECTIONS, FOOT_SIDES);
  const rootTube = createTube(ROOT_SECTIONS, 8);
  const spots = [["spot", 3]] as const;
  const corners = [["spot", 2]] as const;
  const createLetters = () => createChangingMesh(gl, letterProgram, QUAD, corners, LETTER_FIELDS);
  const createSticks = () =>
    createChangingMesh(gl, branchProgram, createTube(1, 12), spots, BRANCH_FIELDS);
  const createRoots = () => createChangingMesh(gl, rootProgram, rootTube, spots, ROOT_FIELDS);
  const memory = {
    lying: createLetters(),
    standing: createLetters(),
    roots: createRoots(),
    attention: createRoots(),
    threads: createChangingMesh(
      gl,
      threadProgram,
      createTube(THREAD_SECTIONS, 6),
      spots,
      THREAD_FIELDS,
    ),
    coolSticks: createSticks(),
    warmSticks: createSticks(),
    plates: createChangingMesh(
      gl,
      plateProgram,
      createPlate(72),
      [
        ["spot", 3],
        ["skin", 2],
      ],
      PLATE_FIELDS,
    ),
  };

  const main = createStand(0, "");
  main.presence = 1;
  let several: readonly Stand[] = [];
  let leaving: readonly Stand[] = [];
  const noise = createNoiseColumns();
  const disc = createLookBackDisc();
  const tower = createTowerState();
  let hasNoise = false;
  let hasTower = false;
  /** What can be read at the moment, with how much of it is there. */
  const labels = new Map<string, { wish: WordLabel; cover: number; isWanted: boolean }>();
  /** Where the risen words stand in the last picture, for `find`. */
  let risen: readonly (Obstacle & { readonly stand: Stand; readonly index: number })[] = [];
  let nextId = 1;
  let isMoving = true;
  let matrix: Matrix = new Float32Array(16);
  let targets: { mirrored: Target | null; below: Target; key: string } | null = null;
  /** What the last `prepare` has put on the card. */
  let onCard: Partial<Record<keyof typeof memory, Mesh | null>> = {};

  // ---------------------------------------------------------------------------------- Trees

  const createCrown = (
    tree: WordTree,
    how: "grow" | "exchange" | "cut",
    wait: number,
    before?: { readonly crown: Crown; readonly matches: ReadonlyMap<number, number> },
  ): Crown => {
    const shape = layoutTree(tree);
    const way = getWay(tree, -1);
    const light = Float32Array.from(tree.nodes, (_, index) => (way.has(index) ? 1 : 0));
    const goal = Float32Array.from(
      shape.branches.flatMap(
        ({ from, to, leanFrom, leanTo, radius, start: begin, shift, seed, isTip }, index) => [
          ...[...from, radius, ...to, tree.nodes[index]?.probability ?? 0],
          ...[...leanFrom, ...leanTo, light[index] ?? 0, begin, seed, isTip ? 1 : 0, ...shift],
        ],
      ),
    );
    // What was there already moves to its new place, what is new stands there from the beginning.
    const start = before ? goal.slice() : null;
    before?.matches.forEach((old, index) => {
      const numbers = before.crown.numbers.subarray(
        old * BRANCH_NUMBERS,
        (old + 1) * BRANCH_NUMBERS,
      );
      start?.set(numbers, index * BRANCH_NUMBERS);
    });
    const tipNodes = shape.branches.flatMap(({ isTip }, index) => (isTip ? [index] : []));
    const top = shape.height + SOFT;
    nextId += 1;
    const crown: Crown = {
      id: before?.crown.id ?? nextId,
      tree,
      shape,
      goal,
      start,
      numbers: (start ?? goal).slice(),
      morph: start ? 0 : 1,
      trunk: loadMesh(gl, branchProgram, footTube.spots, spots, {
        indices: footTube.indices,
        blocks: [[goal.slice(0, BRANCH_NUMBERS), BRANCH_FIELDS]],
      }),
      branches: loadMesh(gl, branchProgram, tube.spots, spots, {
        indices: tube.indices,
        blocks: [[goal.slice(BRANCH_NUMBERS), BRANCH_FIELDS]],
      }),
      tips:
        tipNodes.length > 0
          ? loadMesh(gl, tipProgram, QUAD, corners, {
              blocks: [[new Float32Array(tipNodes.length * 5), TIP_FIELDS]],
            })
          : null,
      tipNodes,
      light,
      way,
      state: how === "cut" ? "standing" : "waiting",
      wait,
      front: how === "cut" ? top : (before?.crown.front ?? 0),
      pace: top / GROW_SECONDS[how],
    };
    updateCrown(crown);
    return crown;
  };
  const removeCrown = ({ trunk, branches, tips }: Crown) => {
    trunk.remove();
    branches.remove();
    tips?.remove();
  };
  /** Brings the numbers of all branches to the card. */
  const updateCrown = (crown: Crown) => {
    const { goal, start, numbers, light, tipNodes, tips, tree } = crown;
    const share = ease(crown.morph);
    if (start) {
      goal.forEach((value, index) => {
        const from = start[index] ?? value;
        numbers[index] = from + (value - from) * share;
      });
    }
    light.forEach((value, node) => {
      numbers[node * BRANCH_NUMBERS + 12] = value;
    });
    updateMesh(gl, crown.trunk, numbers.subarray(0, BRANCH_NUMBERS), 1);
    updateMesh(gl, crown.branches, numbers.subarray(BRANCH_NUMBERS), 1);
    if (!tips) return;
    const tipNumbers = tipNodes.flatMap((node) => [
      ...numbers.subarray(node * BRANCH_NUMBERS + 4, node * BRANCH_NUMBERS + 7),
      tree.nodes[node]?.probability ?? 0,
      light[node] ?? 0,
    ]);
    updateMesh(gl, tips, Float32Array.from(tipNumbers), 1);
  };

  const advanceCrown = (crown: Crown, seconds: number) => {
    const waited = Math.min(crown.wait, seconds);
    crown.wait -= waited;
    const rest = seconds - waited;
    if (crown.wait <= 0) {
      if (crown.state === "waiting") crown.state = "growing";
      const top = crown.shape.height + SOFT;
      if (crown.state === "growing") {
        crown.front = Math.min(top, crown.front + crown.pace * rest);
        if (crown.front === top) crown.state = "standing";
      } else if (crown.state === "sinking") {
        crown.front = Math.max(0, crown.front - crown.pace * rest);
      }
    }
    let hasChanged = crown.morph < 1;
    crown.morph = Math.min(1, crown.morph + seconds / MORPH_SECONDS);
    crown.light.forEach((light, node) => {
      const goal = crown.way.has(node) ? 1 : 0;
      if (light === goal) return;
      crown.light[node] = move(light, goal, seconds / CHOOSE_SECONDS);
      hasChanged = true;
    });
    if (hasChanged) updateCrown(crown);
  };
  const isCrownMoving = ({ state, light, way, morph }: Crown) =>
    state !== "standing" ||
    morph < 1 ||
    light.some((value, node) => value !== (way.has(node) ? 1 : 0));

  const plant = (stand: Stand, tree: WordTree, how: "grow" | "exchange" | "cut") => {
    const newest = stand.crowns.at(-1);
    const isGrowing = newest !== undefined && newest.state !== "sinking" && how === "grow";
    const matches = isGrowing ? matchGrowth(newest.tree, tree) : null;
    if (newest && matches) {
      const wait = newest.wait;
      const crown = createCrown(tree, how, wait, { crown: newest, matches });
      removeCrown(newest);
      stand.crowns = [...stand.crowns.slice(0, -1), crown];
      return;
    }
    // Nobody misses a tree that has not begun to grow.
    const isKept = (crown: Crown) => how !== "cut" && crown.front > 0;
    for (const crown of stand.crowns) if (!isKept(crown)) removeCrown(crown);
    stand.crowns = stand.crowns.filter(isKept);
    const old = stand.ring.getText();
    const isExchange = how === "exchange" && old.length === tree.begin.length;
    const changed = isExchange
      ? tree.begin.flatMap((word, index) => (word === old[index] ? [] : [index]))
      : [];
    stand.ring.setWords(tree.begin, how === "cut" ? "cut" : "write");
    let wait = 0;
    if (how === "exchange") {
      const turning = stand.ring.getTurning();
      stand.waves = [...stand.waves, { words: changed, time: -turning }];
      stand.isMeasured = false;
      wait = turning + WAVE_SECONDS;
    }
    for (const crown of stand.crowns) {
      if (crown.state === "sinking") continue;
      crown.state = "sinking";
      crown.wait = wait;
      crown.pace = Math.max(1, crown.front) / SINK_SECONDS;
    }
    if (stand.crowns.length > 0) wait += SINK_SECONDS * 0.85;
    stand.crowns = [...stand.crowns, createCrown(tree, how, wait)];
  };

  /** On top of the tower the tree goes on as always, but without words: nothing is computed there. */
  const towerCrown = createCrown(createWordlessTree(), "cut", 0);
  const getTowerFront = () =>
    clamp((tower.getPresence() - 0.65) / 0.35) * (towerCrown.shape.height + SOFT);

  const getStands = () => [main, ...several, ...leaving];
  const clearStand = (stand: Stand) => {
    for (const crown of stand.crowns) removeCrown(crown);
    stand.crowns = [];
  };

  // ---------------------------------------------------------------------------------- Time

  const advanceStand = (stand: Stand, seconds: number, isShown: boolean): boolean => {
    let isBusy = stand.ring.advance(seconds);
    for (const crown of stand.crowns) advanceCrown(crown, seconds);
    stand.crowns = stand.crowns.filter((crown) => {
      const isGone = crown.state === "sinking" && crown.front <= 0;
      if (isGone) removeCrown(crown);
      return !isGone;
    });
    stand.waves = stand.waves
      .map(({ words, time }) => ({ words, time: time + seconds }))
      .filter(({ time }) => time < WAVE_SECONDS);
    const goals = {
      reach: stand.hasRoots ? 1 : 0,
      dim: stand.isMeasured ? 1 : HALF_LIGHT,
      presence: isShown ? 1 : 0,
    };
    stand.reach = move(stand.reach, goals.reach, seconds / ROOT_SECONDS);
    stand.dim = move(stand.dim, goals.dim, seconds / DIM_SECONDS);
    stand.presence = move(stand.presence, goals.presence, seconds / STAND_SECONDS);
    isBusy ||= stand.crowns.some(isCrownMoving) || stand.waves.length > 0;
    return (
      isBusy ||
      stand.reach !== goals.reach ||
      stand.dim !== goals.dim ||
      stand.presence !== goals.presence
    );
  };

  const advance = (view: SceneView) => {
    noise.setWide(view.width >= 768);
    const seconds = view.isCalm ? EVERYTHING : view.step;
    const isAlone = several.length === 0 && !hasNoise;
    const busy = [
      advanceStand(main, seconds, isAlone),
      ...several.map((stand) => advanceStand(stand, seconds, !hasNoise && !hasTower)),
      ...leaving.map((stand) => advanceStand(stand, seconds, false)),
      noise.advance(seconds),
      disc.advance(seconds),
      tower.advance(seconds),
    ];
    for (const stand of leaving) if (stand.presence === 0) clearStand(stand);
    leaving = leaving.filter(({ presence }) => presence > 0);
    isMoving = busy.includes(true);
  };

  /** How much of the tree of a stand there is. It makes room for the tower, which keeps the text. */
  const getCrownShare = ({ presence }: Stand) => ease(presence) * (1 - ease(tower.getPresence()));

  // ---------------------------------------------------------------------------------- Roots

  const collectRoots = (): { readonly roots: Float32Array; readonly threads: Float32Array } => {
    const numbers: number[] = [];
    const threads: number[] = [];
    for (const stand of getStands()) {
      const { ring, influence, reach, dim, waves, form, x } = stand;
      const share = getCrownShare(stand);
      if (reach <= 0 || share <= 0 || !influence) continue;
      const words = ring.getWords();
      words.forEach(({ word, angle, presence }, index) => {
        const strength = influence[index] ?? 0;
        if (strength < LEAST_INFLUENCE) return;
        const middle = getRingPlace(angle);
        const letters = getLetterPlaces(word, angle);
        const seed = (index * 0.618034) % 1;
        const wave = waves.find((one) => one.time >= 0 && one.words.includes(index));
        const wavePlace = wave ? 1.15 - (wave.time / WAVE_SECONDS) * 1.3 : 9;
        const grown = clamp(reach * 1.25 - seed * 0.25);
        if (form === "thread") {
          // It grows back through the text, so the far words are reached last.
          const end = ring.getLayout().end;
          const grownThread = clamp((ease(reach) * end * 1.02) / Math.max(angle, 0.1));
          threads.push(angle, strength * presence * share, seed, dim, grownThread, x);
          return;
        }
        letters.forEach((letter, strand) => {
          numbers.push(middle[0] + x, 0, middle[2], strength * presence * share);
          numbers.push(letter[0] - middle[0], letter[2] - middle[2], strand, letters.length);
          numbers.push(grown, seed, wavePlace, dim);
        });
      });
    }
    return { roots: Float32Array.from(numbers), threads: Float32Array.from(threads) };
  };

  /** Thin arcs above the ice, one for each word that a look of the net rests on. */
  const collectAttention = (): Float32Array => {
    const words = main.ring.getWords();
    const share = getCrownShare(main);
    return Float32Array.from(
      (main.attention ?? []).flatMap((look, order) =>
        words.flatMap(({ angle, presence }, index) => {
          const weight = look[index] ?? 0;
          if (weight < LEAST_ATTENTION) return [];
          const [x, , z] = getRingPlace(angle);
          return [
            ...[x + main.x, 0, z, weight * 0.12 * presence * share],
            ...[0, 0, 0, 1],
            ...[1, (order * 0.618034) % 1, 9, 3],
          ];
        }),
      ),
    );
  };

  // ---------------------------------------------------------------------------------- Words

  const collectBranchWords = (
    view: Sight,
    obstacles: Obstacle[],
    stand: Stand,
  ): readonly WordLabel[] => {
    const isWide = view.width >= 768;
    const share = getCrownShare(stand);
    const axis = view.project([stand.x, 4, 0]);
    if (share < 0.6 || !axis || axis.depth > FARTHEST_WORDS) return [];
    // From far away only the likely words speak, and coming closer lets the others join in.
    const least = 0.021 * clamp(axis.depth / 27, 0.3, 1.2) ** 2.2 * (several.length > 0 ? 2 : 1);
    return stand.crowns.flatMap((crown) => {
      if (crown.state === "sinking" || crown.state === "waiting") return [];
      return crown.tree.nodes.flatMap(({ word, probability }, node): readonly WordLabel[] => {
        const branch = crown.shape.branches[node];
        const isChosen = crown.way.has(node);
        if (!branch || (probability < least && !isChosen)) return [];
        const rise = branch.to[1] - branch.from[1];
        const place = getPlace(branch, branch.from[1] + rise * 0.6);
        const spot = view.project([place[0] + stand.x, place[1], place[2]]);
        if (!spot) return [];
        const scale = view.focal / spot.depth;
        if (isChosen && probability > 0.1) {
          const [width, height] = [branch.radius * scale * 2, rise * scale];
          obstacles.push({ x: spot.x, y: spot.y, width, height });
        }
        if (node === 0 || isMark(word) || crown.front < place[1] + 0.6) return [];
        if (probability < least * 0.8) return [];
        const root = Math.sqrt(probability);
        const natural = (isChosen ? 0.34 + 0.44 * root : 0.27 + 0.42 * root) * scale;
        const height = clamp(natural, isChosen ? 14 : isWide ? 12.5 : 11, 84);
        const width = measureText(word) * height;
        const away = branch.radius * scale + height * 0.38 + width / 2;
        const fog = Math.exp(-0.085 * Math.max(0, spot.depth - axis.depth + 1.5));
        const light = crown.light[node] ?? 0;
        const bright = isChosen ? 0.75 + 0.6 * root : (0.36 + 0.75 * root) * fog;
        const isSmallWord = word.length < 4 && word === word.toLowerCase();
        const key = `${String(crown.id)}:${String(node)}`;
        const score = probability * fog * (isSmallWord ? 0.5 : 1);
        const wish: WordLabel = {
          key,
          group: key,
          text: word,
          x: spot.x + away,
          y: spot.y,
          width,
          height,
          score,
          isNeeded: isChosen,
          depth: spot.depth,
          ink: [bright * (0.62 + 0.3 * light), bright * (0.84 + 0.12 * light), bright, 1],
        };
        const onTheLeft = { ...wish, key: `${key}:left`, x: spot.x - away };
        // Outside of the branch, where the night is empty. The bright way must speak, so its words
        // may also go to the other side of the trunk.
        if (isChosen) return [wish, { ...onTheLeft, score: score * 0.5 }];
        return [spot.x < axis.x ? onTheLeft : wish];
      });
    });
  };

  /** Words that always come, under a place of the scene, in lines that keep to their room. */
  const createSign = (
    view: Sight,
    sign: {
      readonly key: string;
      readonly text: string;
      readonly place: Vector;
      readonly size: number;
      /** In CSS pixels. */
      readonly least: number;
      readonly room: number;
      /** To the right of the place instead of around it. */
      readonly isBeside?: boolean;
      readonly ink: Ink;
    },
  ): readonly WordLabel[] => {
    const spot = view.project(sign.place);
    if (!spot) return [];
    const { x, depth } = spot;
    const height = Math.max(sign.least, (sign.size * view.focal) / depth);
    const lines = sign.text.split(" ").reduce<readonly string[]>((done, word) => {
      const longer = [...done.slice(-1), word].join(" ");
      const isShort = measureText(longer) * height <= sign.room;
      return isShort ? [...done.slice(0, -1), longer] : [...done, word];
    }, []);
    return lines.map((text, line) => {
      const width = measureText(text) * height;
      return {
        ...{ key: `${sign.key} ${String(line)}`, text, width, height, depth, ink: sign.ink },
        x: sign.isBeside ? x + width / 2 + 4 : x,
        y: spot.y + height * (0.9 + line * 1.4),
        score: 5,
        isNeeded: true,
      };
    });
  };

  const collectSigns = (view: Sight): readonly WordLabel[] => {
    const [x, , z] = view.right;
    // Marks stand where their circle comes nearest, a little to the right.
    const ahead: Vector = [x * 0.5 - z * 0.866, 0, z * 0.5 + x * 0.866];
    const marks = LOOK_BACK_MARKS.flatMap(({ id, label, radius }) => {
      const isLargest = radius === LARGEST_DISC;
      const wide = (radius * view.focal) / Math.max(1, Math.hypot(...view.eye));
      const isReached = disc.getReach() >= radius * 0.98;
      if (!isReached || (wide < 26 && !isLargest) || wide > view.width * 1.2) return [];
      return createSign(view, {
        ...{ key: `mark ${id}`, text: label, size: 0.5, least: 17, room: view.width },
        place: [ahead[0] * radius, 0, ahead[2] * radius],
        isBeside: true,
        ink: [1.1, 0.95, 0.75, 1],
      });
    });
    const names = several.flatMap((stand, index) => {
      if (stand.label === "" || getCrownShare(stand) < 0.6) return [];
      const place: Vector = [stand.x, -1.1, 0];
      const depth = view.project(place)?.depth ?? 1;
      const ways = several.flatMap((other) =>
        other === stand ? [] : [Math.abs(other.x - stand.x)],
      );
      return createSign(view, {
        ...{ key: `name ${String(index)}`, text: stand.label, place, size: 0.6, least: 15 },
        room: Math.min(view.width, (Math.min(...ways) * view.focal) / depth) - 24,
        ink: [0.8, 0.95, 1.05, 1],
      });
    });
    return [...marks, ...names];
  };

  const writeWords = (view: SceneView) => {
    standing.clear();
    const taken = writeLifted(view);
    const obstacles: Obstacle[] = [];
    const wishes = [
      ...collectSigns(view),
      ...getStands().flatMap((stand) => collectBranchWords(view, obstacles, stand)),
    ];
    const near = clamp((24 - Math.hypot(...view.eye)) / 14);
    const isWide = view.width >= 768;
    const chosen = chooseLabels(wishes, {
      width: view.width,
      height: view.height,
      most: isWide ? Math.round(24 + 22 * near) : Math.round(10 + 4 * near),
      shown: new Set([...labels].flatMap(([key, { isWanted }]) => (isWanted ? [key] : []))),
      leaving: [...labels.values()].flatMap(({ wish, isWanted }) => (isWanted ? [] : [wish])),
      obstacles,
      taken,
    });
    const wanted = new Set(chosen.map(({ key }) => key));
    for (const wish of wishes) {
      const known = labels.get(wish.key);
      if (known) known.wish = wish;
      else if (wanted.has(wish.key)) labels.set(wish.key, { wish, cover: 0, isWanted: true });
    }
    for (const [key, label] of labels) {
      label.isWanted = wanted.has(key);
      const goal = label.isWanted ? 1 : 0;
      label.cover = view.isCalm ? goal : move(label.cover, goal, view.step / LABEL_SECONDS);
      if (label.cover !== goal) isMoving = true;
      if (label.cover <= 0 && !label.isWanted) {
        labels.delete(key);
        continue;
      }
      const { text, x, y, depth, height, ink } = label.wish;
      const [red, green, blue] = ink;
      const size = (height * depth) / view.focal;
      const place = getPlaceInPicture(view, x, y, depth);
      standing.addText(text, place, view.right, view.up, size, [red, green, blue, label.cover]);
    }
  };

  /** Words of the rings that have risen, and the text out of noise. Returns the room they take. */
  const writeLifted = (view: SceneView): readonly Obstacle[] => {
    const lifted = getStands().flatMap((stand) =>
      stand.ring.getWords().flatMap(({ shown, openness, angle, lift, presence }, index) => {
        const [x, , z] = getRingPlace(angle);
        const spot = view.project([x + stand.x, 0, z]);
        // From a height of many metres nobody reads single words any more.
        const near = clamp((LIFTED_SIZE * view.focal) / (spot?.depth ?? 1) / 5 - 0.5);
        const cover = lift * presence * getCrownShare(stand) * near;
        return cover > 0 && spot
          ? [{ word: shown, openness, x: x + stand.x, z, lift, cover, spot, stand, index }]
          : [];
      }),
    );
    lifted.sort((one, other) => one.spot.depth - other.spot.depth);
    const boxes = lifted.map(({ word, x, z, lift, spot }) => {
      const scale = view.focal / spot.depth;
      const height = clamp(LIFTED_SIZE * scale, LEAST_LIFTED, MOST_LIFTED);
      const middle = view.project([x, (LIFTED_HEIGHT + height / scale / 2) * lift, z]) ?? spot;
      const width = measureText(word) * height;
      // A word near the edge moves inwards, as long as its place on the ice can be seen.
      const most = view.width - width / 2 - 8;
      const over = Math.max(0, middle.x - view.width) + Math.min(0, middle.x);
      return { x: clamp(middle.x, width / 2 + 8, most) + over, y: middle.y, width, height };
    });
    const ways = stackLabels(boxes);
    const placed = boxes.map((box, index) => ({
      ...box,
      y: box.y - (ways[index] ?? 0) * (lifted[index]?.lift ?? 0),
    }));
    lifted.forEach(({ word, openness, x, z, cover, spot }, index) => {
      const box = placed[index];
      if (!box) return;
      const ink: Ink = [WARM[0] * 1.55, WARM[1] * 1.65, WARM[2] * 2, cover];
      const width = Math.max(0.018, (1.2 * spot.depth) / view.focal);
      const place = getPlaceInPicture(view, box.x, box.y, spot.depth);
      const lower = getPlaceInPicture(view, box.x, box.y + box.height * 0.62, spot.depth);
      const faint: Ink = [ink[0], ink[1], ink[2], cover * 0.6];
      standing.addStroke([x, 0, z], lower, view.right, width, faint);
      const size = (box.height * spot.depth) / view.focal;
      // While the word on the ice turns over, the risen one does the same.
      const [upX, upY, upZ] = view.up;
      const up: Vector = [upX * openness, upY * openness, upZ * openness];
      standing.addText(word, place, view.right, up, size, ink);
    });
    for (const { word, place, size, presence, kind, share } of noise.getWords()) {
      const cover = ease(presence);
      const light = kind === "guess" ? 0.3 + 0.6 * share : 1;
      const ink: Ink =
        kind === "given"
          ? [WARM[0] * 0.95, WARM[1] * 0.95, WARM[2] * 1.1, cover]
          : [0.95 * light, 1.05 * light, 1.15 * light, cover];
      standing.addText(word, place, view.right, view.up, size, ink);
    }
    risen = placed.flatMap((box, order) => {
      const owner = lifted[order];
      return owner ? [{ ...box, stand: owner.stand, index: owner.index }] : [];
    });
    return placed;
  };

  // ---------------------------------------------------------------------------------- Straight things

  const collectSticks = (): { readonly cool: Float32Array; readonly warm: Float32Array } => {
    const cool = noise
      .getColumns()
      .flatMap(({ from, to, radius, share }) =>
        getStraight(from, to, radius, 0.1 + 0.9 * share, ease(clamp(share * 1.6 - 0.6))),
      );
    const person = disc.getReach() > LARGEST_DISC * 0.9 ? createPerson(PERSON_PLACE) : [];
    const warm = [
      ...tower
        .getRays(main.ring.getLayout().end)
        .flatMap(({ from, to, radius, light }) => getStraight(from, to, radius, light)),
      ...person.flatMap(({ from, to, radius }) => getStraight(from, to, radius, 1)),
    ];
    return { cool: Float32Array.from(cool), warm: Float32Array.from(warm) };
  };

  // ---------------------------------------------------------------------------------- Drawing

  const start = (program: Program, view: SceneView, mirror: number, share: number) => {
    gl.useProgram(program.program);
    gl.uniformMatrix4fv(program.find("view"), false, matrix);
    gl.uniform3f(program.find("eye"), ...view.eye);
    gl.uniform3f(program.find("right"), ...view.right);
    gl.uniform3f(program.find("up"), ...view.up);
    gl.uniform1f(program.find("pixel"), 0.55 / (view.focal * view.ratio));
    gl.uniform1f(program.find("mirror"), mirror);
    gl.uniform1f(program.find("stock"), 0);
    gl.uniform1f(program.find("share"), share);
    gl.uniform3f(program.find("place"), 0, 0, 0);
    // The lamps stand beside the camera: its right, the true up, and level towards the camera.
    const [x, , z] = view.right;
    gl.uniformMatrix3fv(program.find("lamps"), false, [x, 0, -z, 0, 1, 0, z, 0, x]);
  };

  const drawSolid = (view: SceneView, mirror: number, share: number) => {
    start(branchProgram, view, mirror, share);
    gl.uniform1f(branchProgram.find("embers"), 0.9);
    gl.uniform1f(branchProgram.find("warmth"), 0);
    gl.uniform1f(branchProgram.find("bare"), 0);
    for (const stand of getStands()) {
      const height = getCrownShare(stand);
      if (height <= 0) continue;
      gl.uniform3f(branchProgram.find("place"), stand.x, 0, 0);
      for (const { state, front, shape, trunk, branches } of stand.crowns) {
        if (front <= 0) continue;
        const left = clamp((shape.height + SOFT - front) / 3);
        gl.uniform1f(branchProgram.find("front"), front * height);
        gl.uniform1f(branchProgram.find("fresh"), state === "growing" ? left : 0);
        drawMesh(gl, trunk);
        drawMesh(gl, branches);
      }
    }
    gl.uniform1f(branchProgram.find("fresh"), 0);
    gl.uniform1f(branchProgram.find("embers"), 0);
    const onTower = getTowerFront();
    if (onTower > 0) {
      gl.uniform3f(branchProgram.find("place"), 0, tower.getTop(), 0);
      gl.uniform1f(branchProgram.find("front"), onTower);
      drawMesh(gl, towerCrown.trunk);
      drawMesh(gl, towerCrown.branches);
    }
    gl.uniform3f(branchProgram.find("place"), 0, 0, 0);
    gl.uniform1f(branchProgram.find("front"), 1e6);
    gl.uniform1f(branchProgram.find("bare"), 1);
    if (onCard.coolSticks) drawMesh(gl, onCard.coolSticks);
    gl.uniform1f(branchProgram.find("warmth"), 1);
    if (onCard.warmSticks) drawMesh(gl, onCard.warmSticks);
  };

  /** Below the ice every trunk ends in a point, and the roots come out of it. */
  const drawStocks = (view: SceneView) => {
    start(branchProgram, view, -1, 1);
    gl.uniform1f(branchProgram.find("stock"), 1);
    gl.uniform1f(branchProgram.find("embers"), 0.9);
    gl.uniform1f(branchProgram.find("warmth"), 0);
    gl.uniform1f(branchProgram.find("bare"), 0);
    gl.uniform1f(branchProgram.find("fresh"), 0);
    for (const stand of getStands()) {
      gl.uniform3f(branchProgram.find("place"), stand.x, 0, 0);
      for (const { front, trunk } of stand.crowns) {
        if (front <= 0) continue;
        gl.uniform1f(branchProgram.find("front"), front * getCrownShare(stand));
        drawMesh(gl, trunk);
      }
    }
  };

  const drawTips = (view: SceneView, mirror: number, share: number) => {
    start(tipProgram, view, mirror, share);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    for (const stand of getStands()) {
      gl.uniform3f(tipProgram.find("place"), stand.x, 0, 0);
      for (const { tips, front } of stand.crowns) {
        if (!tips || front <= 0) continue;
        gl.uniform1f(tipProgram.find("front"), front * getCrownShare(stand));
        drawMesh(gl, tips, gl.TRIANGLE_STRIP);
      }
    }
    const onTower = getTowerFront();
    if (towerCrown.tips && onTower > 0) {
      gl.uniform3f(tipProgram.find("place"), 0, tower.getTop(), 0);
      gl.uniform1f(tipProgram.find("front"), onTower);
      drawMesh(gl, towerCrown.tips, gl.TRIANGLE_STRIP);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
  };

  const drawPlates = (view: SceneView, mirror: number, share: number) => {
    if (!onCard.plates) return;
    start(plateProgram, view, mirror, share);
    gl.enable(gl.BLEND);
    // From below upwards, so that every plate shines through the ones above it.
    drawMesh(gl, onCard.plates);
  };

  const drawLetters = (
    view: SceneView,
    mesh: Mesh | null | undefined,
    share: number,
    shade: number,
  ) => {
    if (!mesh) return;
    start(letterProgram, view, 1, share);
    gl.uniform1f(letterProgram.find("shade"), shade);
    gl.uniform1i(letterProgram.find("letters"), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    drawMesh(gl, mesh, gl.TRIANGLE_STRIP);
    gl.depthMask(true);
  };

  const drawIce = (
    view: SceneView,
    { mirrored, below }: { mirrored: Target | null; below: Target },
  ) => {
    start(iceProgram, view, 1, view.share);
    gl.uniformMatrix3fv(iceProgram.find("rays"), false, view.rays);
    for (const [unit, name, texture] of [
      [0, "cracks", cracks],
      [1, "below", below.texture],
      [2, "mirrored", mirrored?.texture ?? below.texture],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(iceProgram.find(name), unit);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(iceProgram.find("looks"), getDetail(view.quality).looks);
    gl.uniform1f(iceProgram.find("hasMirror"), mirrored ? 1 : 0);
    const isWritten = main.ring.getText().length > 0;
    const trunk = Math.max(
      noise.getPresence() * 0.4,
      tower.getPresence(),
      ...getStands().flatMap((stand) =>
        stand.crowns.map(({ front }) => clamp((front * getCrownShare(stand)) / TRUNK_HEIGHT / 2)),
      ),
    );
    gl.uniform2f(iceProgram.find("pool"), trunk, isWritten ? main.presence : 0);
    gl.uniform2f(iceProgram.find("disc"), main.ring.getLayout().radius, disc.getReach());
    const [one, five, gpt3, kimi] = LOOK_BACK_MARKS.map(({ radius }) => radius);
    gl.uniform4f(iceProgram.find("marks"), one ?? 0, five ?? 0, gpt3 ?? 0, kimi ?? 0);
    gl.uniform1f(iceProgram.find("zoom"), Math.max(1, Math.hypot(...view.eye) / 40));
    gl.depthMask(false);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
  };

  const loadTargets = (view: SceneView) => {
    const [width, height] = [view.width * view.ratio, view.height * view.ratio];
    const key = [width, height, view.quality].join();
    if (targets?.key === key) return targets;
    targets?.mirrored?.dispose();
    targets?.below.dispose();
    const { mirror, below, samples } = getDetail(view.quality);
    const create = (part: number) => createTarget(gl, width * part, height * part, samples);
    targets = { key, mirrored: mirror > 0 ? create(mirror) : null, below: create(below) };
    return targets;
  };

  const changeMode = () => {
    isMoving = true;
    noise.show(null);
    tower.show(null);
    hasNoise = false;
    hasTower = false;
    leaving = [...leaving, ...several];
    several = [];
  };

  return {
    prepare: (view) => {
      advance(view);
      const distance = Math.max(1, Math.hypot(...view.eye));
      matrix = view.getMatrix(1, distance * 0.02, distance * 400);
      lying.clear();
      for (const stand of getStands()) stand.ring.write(lying, stand.x, ease(stand.presence));
      writeWords(view);
      const { cool, warm } = collectSticks();
      const { roots, threads } = collectRoots();
      onCard = {
        lying: memory.lying.set(lying.getNumbers()),
        standing: memory.standing.set(standing.getNumbers()),
        roots: memory.roots.set(roots),
        threads: memory.threads.set(threads),
        attention: memory.attention.set(collectAttention()),
        coolSticks: memory.coolSticks.set(cool),
        warmSticks: memory.warmSticks.set(warm),
        plates: memory.plates.set(
          Float32Array.from(
            tower
              .getDiscs()
              .flatMap(({ height, radius, thickness, light, kind }) => [
                ...[height, radius, thickness, light],
                ["lists", "note", "look"].indexOf(kind),
              ]),
          ),
        ),
      };

      const { mirrored, below } = loadTargets(view);
      below.open();
      drawStocks(view);
      if (onCard.roots) {
        start(rootProgram, view, 1, 1);
        gl.uniform1f(rootProgram.find("arch"), 0);
        drawMesh(gl, onCard.roots);
      }
      if (onCard.threads) {
        start(threadProgram, view, 1, 1);
        gl.uniform1f(threadProgram.find("arch"), 0);
        drawMesh(gl, onCard.threads);
      }
      drawLetters(view, onCard.lying, 0.55, 0);
      below.close();
      if (!mirrored) return;
      mirrored.open();
      drawSolid(view, -1, 1);
      drawTips(view, -1, 1);
      drawPlates(view, -1, 1);
      mirrored.close();
    },
    draw: (view) => {
      if (!targets) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawSolid(view, 1, view.share);
      if (onCard.attention) {
        start(rootProgram, view, 1, view.share);
        gl.uniform1f(rootProgram.find("arch"), 1.1);
        drawMesh(gl, onCard.attention);
      }
      drawIce(view, targets);
      drawLetters(view, onCard.lying, view.share, 0.85);
      drawPlates(view, 1, view.share);
      drawTips(view, 1, view.share);
      gl.disable(gl.DEPTH_TEST);
      drawLetters(view, onCard.standing, view.share, 0.55);
    },
    getFinish: () => ({ exposure: 1.1, bloom: 0.28 }),
    isMoving: () => isMoving,

    setText: (words) => {
      isMoving = true;
      if (!isSameText(main.ring.getText(), words)) main.ring.setWords(words, "write");
    },
    showTree: (tree, how) => {
      changeMode();
      if (how === "cut") for (const stand of leaving) stand.presence = 0;
      plant(main, tree, how);
      if (main.crowns.length === 1 && how === "cut") main.presence = 1;
    },
    setRoots: (influence, form = "fan") => {
      isMoving = true;
      main.hasRoots = influence !== null;
      main.isMeasured = true;
      main.form = form;
      if (influence) main.influence = influence;
      main.ring.setLight(influence);
    },
    setAttention: (weights) => {
      isMoving = true;
      main.attention = weights;
    },
    choose: (node) => {
      isMoving = true;
      for (const crown of main.crowns) crown.way = getWay(crown.tree, node);
    },
    setLifted: (words) => {
      isMoving = true;
      main.ring.setLifted(words);
    },
    showSeveral: (trees) => {
      const isSame =
        trees?.length === several.length &&
        trees.every(({ x, label }, index) => {
          const stand = several[index];
          return stand?.x === x && stand.label === label;
        });
      if (!isSame) {
        changeMode();
        several = trees?.map(({ x, label }) => createStand(x, label)) ?? [];
      }
      isMoving = true;
      several.forEach((stand, index) => {
        const tree = trees?.[index]?.tree;
        if (tree) plant(stand, tree, "grow");
      });
    },
    showNoise: (next) => {
      if (next && !hasNoise) changeMode();
      isMoving = true;
      hasNoise = next !== null;
      noise.show(next);
    },
    showLookBack: (isOpen) => {
      isMoving = true;
      disc.show(isOpen);
    },
    showTower: (next) => {
      if (next && !hasTower) changeMode();
      isMoving = true;
      hasTower = next !== null;
      tower.show(next);
    },
    lightTower: (part) => {
      isMoving = true;
      tower.light(part);
    },
    find: (sight, x, y) => find(sight, x, y),
    dispose: () => {
      for (const stand of getStands()) clearStand(stand);
      removeCrown(towerCrown);
      targets?.mirrored?.dispose();
      targets?.below.dispose();
      for (const { remove } of Object.values(memory)) remove();
      gl.deleteTexture(cracks);
      gl.deleteVertexArray(empty);
      atlas.dispose();
      for (const { remove } of started) remove();
    },
  };

  /** Hoisted, so that the methods above stay a short list. */
  function find(sight: Sight, x: number, y: number): Found | null {
    for (const [key, { wish, cover }] of labels) {
      const isHit =
        cover > 0.3 &&
        Math.abs(x - wish.x) < wish.width / 2 + 6 &&
        Math.abs(y - wish.y) < wish.height / 2 + 6;
      const [id, node] = key.split(":").map(Number);
      if (!isHit || node === undefined) continue;
      const tree = several.findIndex(({ crowns }) => crowns.some((crown) => crown.id === id));
      return { kind: "node", index: node, tree: Math.max(0, tree) };
    }
    let best: { readonly found: Found; readonly miss: number } | null = null;
    const offer = (found: Found, miss: number) => {
      if (miss < REACH_OF_HAND && miss < (best?.miss ?? Infinity)) best = { found, miss };
    };
    if (hasTower) {
      for (const [index, disc_] of tower.getDiscs().slice(1).entries()) {
        const spot = sight.project([0, getLayerHeight(index), 0]);
        if (!spot) continue;
        const scale = sight.focal / spot.depth;
        const across = Math.max(0, Math.abs(x - spot.x) - disc_.radius * scale);
        offer({ kind: "layer", index, tree: 0 }, Math.hypot(across, y - spot.y));
      }
      return (best as { readonly found: Found } | null)?.found ?? null;
    }
    const stands = several.length > 0 ? several : [main];
    stands.forEach((stand, tree) => {
      if (getCrownShare(stand) < 0.5) return;
      const crown = stand.crowns.at(-1);
      crown?.shape.branches.forEach((branch, index) => {
        if (index === 0 || crown.front < branch.from[1] + SOFT / 2) return;
        for (let part = 1; part <= 6; part += 1) {
          const height = branch.from[1] + ((branch.to[1] - branch.from[1]) * part) / 6;
          const place = getPlace(branch, height);
          const spot = sight.project([place[0] + stand.x, place[1], place[2]]);
          if (!spot) continue;
          const thick = (branch.radius * sight.focal) / spot.depth;
          const miss = Math.max(0, Math.hypot(spot.x - x, spot.y - y) - thick);
          offer({ kind: "node", index, tree }, miss);
        }
      });
      const offerWord = (index: number, box: Obstacle) => {
        const across = Math.max(0, Math.abs(x - box.x) - box.width / 2);
        const down = Math.max(0, Math.abs(y - box.y) - box.height / 2);
        offer({ kind: "word", index, tree }, Math.hypot(across, down));
      };
      for (const box of risen) if (box.stand === stand) offerWord(box.index, box);
      stand.ring.getWords().forEach(({ word, angle }, index) => {
        const [ringX, , ringZ] = getRingPlace(angle);
        const spot = isMark(word) ? null : sight.project([ringX + stand.x, 0, ringZ]);
        if (!spot) return;
        const height = (TYPE_SIZE * sight.focal) / spot.depth;
        // Near the side of the spiral a word stands upright in the picture, so nobody asks for width.
        offerWord(index, { x: spot.x, y: spot.y, width: height * 1.6, height });
      });
    });
    return (best as { readonly found: Found } | null)?.found ?? null;
  }
};

/** Beside the trunk, but far out, where the text of 2026 still goes on. */
const PERSON_PLACE: Vector = [LARGEST_DISC * 0.62, 0, LARGEST_DISC * 0.5];
