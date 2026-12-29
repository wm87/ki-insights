import type { WordTree } from "../../domain/language/contract";
import type { Vector } from "../../lib/matrix";
import { createRandom } from "../../lib/random";

/**
 * Where the branches of a tree of words stand. The one rule: the area of a cross-section is the
 * probability, so all branches of one height together are as thick as the trunk. Leonardo da Vinci
 * noted the same about real trees. Every height is one more word.
 *
 * One unit of the tree is about 2.5 cm, see `ringLayout.ts`. y points up, the ice lies at 0.
 */

/** Radius of a branch that is certain. */
export const TRUNK_RADIUS = 0.4;
/** Height of the bare trunk below the first word. */
export const TRUNK_HEIGHT = 1.35;
const STEP = 1.55;
/** Every further word gets a little less height than the one before. */
const SHRINKING = 0.915;
/** Two branches keep this much more distance than their thickness needs. */
const GAP = 1.06;
/** The farthest that a branch may move sideways, in units of its height. */
const STEEPEST = 1.45;
/** Sideways motion per height that an entirely unlikely step may add. */
const CROOKED = 0.6;
const ROUNDS = 80;
const GOLDEN_ANGLE = 2.399963;

type Lean = readonly [x: number, z: number];

/** The way from one word to the next. Has the same index as its node in `WordTree.nodes`. */
export interface Branch {
  readonly from: Vector;
  readonly to: Vector;
  /** How far it moves sideways per unit of height, at its beginning and at its end. */
  readonly leanFrom: Lean;
  readonly leanTo: Lean;
  readonly radius: number;
  /**
   * How thick it is at its beginning, for a thickness of 1. The likeliest branch of a fork takes over
   * from the one before, and the others start thin inside of this knot. 0 for the trunk.
   */
  readonly start: number;
  /** From its first place to the end of the branch it takes over from, or no way at all. */
  readonly shift: Lean;
  /** A number from 0 to 1 that a branch shares with its likeliest continuation. */
  readonly seed: number;
  /** Nothing likely enough follows, so the branch ends in a light. */
  readonly isTip: boolean;
}

export interface TreeShape {
  readonly branches: readonly Branch[];
  /** Of the highest word. */
  readonly height: number;
}

export interface Disc {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly branch: number;
}

/** Height of the words of one depth, before every branch gets a little of its own. */
export function getLevel(depth: number): number {
  let height = depth === 0 ? 0 : TRUNK_HEIGHT;
  for (let step = 1; step <= depth; step += 1) height += STEP * SHRINKING ** step;
  return height;
}

/** How far the crown may reach at a height above the bare trunk. */
const getReach = (rise: number) => 0.7 + 1.05 * rise ** 0.82;

/** The light swing of the whole tree, so that no trunk stands like a post. */
const getSway = (rise: number): Lean => {
  const strength = 0.42 * Math.min(1, rise / 5);
  return [
    (Math.sin(rise * 0.62 + 0.4) - 0.39) * strength,
    (Math.sin(rise * 0.47 + 2.1) - 0.86) * strength,
  ];
};

/**
 * Discs with these radii push each other apart until none overlaps, and the largest one stays near
 * the middle. The result is as compact as a handful of coins.
 */
function pack(radii: readonly number[], turn: number, random: () => number): readonly Lean[] {
  const discs = radii.map((radius, index) => {
    const angle = index * GOLDEN_ANGLE + random() * 0.5 + turn;
    const away = index === 0 ? 0 : 0.6 + 0.02 * index;
    return { radius, x: Math.cos(angle) * away, z: Math.sin(angle) * away };
  });
  for (let round = 0; round < ROUNDS * 2; round += 1) {
    discs.forEach((one, index) => {
      for (const other of discs.slice(index + 1)) {
        const [x, z] = [other.x - one.x, other.z - one.z];
        const distance = Math.hypot(x, z) + 1e-6;
        const missing = (one.radius + other.radius) * GAP - distance;
        if (missing <= 0) continue;
        const share = other.radius ** 2 / (one.radius ** 2 + other.radius ** 2);
        const [pushX, pushZ] = [(x / distance) * missing, (z / distance) * missing];
        one.x -= pushX * share;
        one.z -= pushZ * share;
        other.x += pushX * (1 - share);
        other.z += pushZ * (1 - share);
      }
    });
    // In the second half they only push. So the last word is that nobody overlaps.
    if (round >= ROUNDS) continue;
    for (const disc of discs) {
      disc.x *= 0.985;
      disc.z *= 0.985;
    }
  }
  return discs.map(({ x, z }) => [x, z]);
}

/** Everything that says where a branch is, while the tree still makes room for itself. */
interface Limb {
  readonly parent: number;
  /** The likeliest continuation, -1 at a tip. */
  readonly next: number;
  readonly radius: number;
  /** Its first place, counted from the end of its parent. */
  readonly offset: Lean;
  /** The less sure a step was, the more crooked it is. */
  readonly bow: Lean;
  readonly low: number;
  readonly high: number;
  /** Where it ends. */
  x: number;
  z: number;
}

const getMeanLean = (limbs: readonly Limb[], index: number): Lean => {
  const [limb, parent] = [limbs[index], limbs[limbs[index]?.parent ?? -1]];
  if (!limb || !parent) return [0, 0];
  const height = Math.max(0.05, limb.high - limb.low);
  return [
    (limb.x - parent.x - limb.offset[0]) / height,
    (limb.z - parent.z - limb.offset[1]) / height,
  ];
};

/** `share` is the part of the branch before that goes on in this one. */
const getStart = (share: number, isMain: boolean, index: number): number => {
  if (index === 0) return 0;
  return isMain ? Math.min(4, 1 / Math.sqrt(share)) : 0.5 + 0.5 * share;
};

/** At its end a branch leans towards the likeliest one that follows. So the main way has no corner. */
const getLean = (limbs: readonly Limb[], index: number): Lean => {
  const own = getMeanLean(limbs, index);
  const { next, bow } = limbs[index] ?? { next: -1, bow: [0, 0] };
  if (next < 0) return [own[0] * 0.8 + bow[0], own[1] * 0.8 + bow[1]];
  const other = getMeanLean(limbs, next);
  return [(own[0] + other[0]) * 0.42 + bow[0], (own[1] + other[1]) * 0.42 + bow[1]];
};

const getLimbShape = (limbs: readonly Limb[], index: number) => {
  const limb = limbs[index];
  const parent = limbs[limb?.parent ?? -1];
  const from: Vector = [
    (parent?.x ?? 0) + (limb?.offset[0] ?? 0),
    limb?.low ?? 0,
    (parent?.z ?? 0) + (limb?.offset[1] ?? 0),
  ];
  const to: Vector = [limb?.x ?? 0, limb?.high ?? 0, limb?.z ?? 0];
  const leanFrom = getLean(limbs, limb?.parent ?? -1);
  return { from, to, leanFrom, leanTo: getLean(limbs, index) };
};

const ROOM_STEP = 0.2;
const ROOM_ROUNDS = 150;
/** Branches that are only a little closer than they should be stay, and this much overlap is over. */
const SLACK = 0.03;
const TOUCHING = 0.025;

/**
 * Goes through the tree from height to height and pushes apart what would grow through each other. A
 * thick branch hardly gives way to a thin one. Changes the ends of the limbs.
 */
function makeRoom(limbs: readonly Limb[], height: number): void {
  const push = (index: number, way: number, isSibling: boolean, x: number, z: number) => {
    const limb = limbs[index];
    const parent = limbs[limb?.parent ?? -1];
    if (!limb || index === 0) return;
    const own = way * way * (3 - 2 * way);
    if (isSibling) {
      // They share their beginning, so only their ends can go apart.
      limb.x += x / (own + 0.12);
      limb.z += z / (own + 0.12);
      return;
    }
    // Close to its beginning a branch can only move together with the one that carries it.
    const scale = 1 / (own * own + (1 - own) * (1 - own));
    limb.x += x * (own * scale + 0.15);
    limb.z += z * (own * scale + 0.15);
    if (!parent || limb.parent === 0) return;
    parent.x += x * (1 - own) * scale;
    parent.z += z * (1 - own) * scale;
  };
  // Every round looks at other heights. Only a few good ones in a row say that all is well.
  let free = 0;
  for (let round = 0; round < ROOM_ROUNDS && free < 5; round += 1) {
    let worst = 0;
    const shapes = limbs.map((_, index) => getLimbShape(limbs, index));
    const shift = ((round * 0.618034) % 1) * ROOM_STEP;
    for (let level = TRUNK_HEIGHT + shift; level < height; level += ROOM_STEP) {
      const discs = shapes.flatMap((shape, index) => {
        const [low, high] = [shape.from[1], shape.to[1]];
        if (level <= low || level > high) return [];
        const [x, , z] = getPlace(shape, level);
        const radius = limbs[index]?.radius ?? 0;
        return [{ index, radius, x, z, way: (level - low) / (high - low) }];
      });
      discs.sort((one, other) => one.x - one.radius - (other.x - other.radius));
      discs.forEach((one, order) => {
        for (let place = order + 1; place < discs.length; place += 1) {
          const other = discs[place];
          if (!other || other.x - other.radius * GAP > one.x + one.radius * GAP) break;
          const [x, z] = [other.x - one.x, other.z - one.z];
          const distance = Math.hypot(x, z) + 1e-6;
          const near = one.radius + other.radius;
          const missing = near * GAP - distance;
          if (missing <= 0) continue;
          if (missing <= near * SLACK) continue;
          worst = Math.max(worst, missing / near);
          const share = other.radius ** 2 / (one.radius ** 2 + other.radius ** 2);
          const [pushX, pushZ] = [(x / distance) * missing, (z / distance) * missing];
          const isSibling = limbs[one.index]?.parent === limbs[other.index]?.parent;
          push(one.index, one.way, isSibling, -pushX * share, -pushZ * share);
          push(other.index, other.way, isSibling, pushX * (1 - share), pushZ * (1 - share));
        }
      });
    }
    free = worst <= GAP - 1 + TOUCHING ? free + 1 : 0;
  }
}

export function layoutTree({ nodes }: WordTree): TreeShape {
  const random = createRandom(1);
  const children: number[][] = nodes.map(() => []);
  nodes.forEach(({ parent }, index) => children[parent]?.push(index));

  /** Place inside a crown of radius 1, and the part of it that belongs to the branch. */
  const cells = nodes.map(() => ({ x: 0, z: 0, size: 1 }));
  const offsets: Lean[] = nodes.map(() => [0, 0]);
  const tos: Vector[] = nodes.map(() => [0, TRUNK_HEIGHT, 0]);
  nodes.forEach((node, index) => {
    const own = cells[index];
    const end = tos[index];
    const following = children[index] ?? [];
    if (!own || !end || following.length === 0) return;
    const shares = following.map((child) =>
      Math.sqrt((nodes[child]?.probability ?? 0) / Math.max(node.probability, 1e-9)),
    );
    const places = pack(shares, index, random);
    const extent = Math.max(
      1,
      ...places.map(([x, z], place) => Math.hypot(x, z) + (shares[place] ?? 0) * 0.9),
    );
    const radius = TRUNK_RADIUS * Math.sqrt(node.probability);
    const rise = getLevel(node.depth + 1) - TRUNK_HEIGHT;
    const reach = getReach(rise);
    const [swayX, swayZ] = getSway(rise);
    const goals = places.map(([x, z]): Lean => [
      (own.x + (x / extent) * own.size) * reach + swayX - end[0],
      (own.z + (z / extent) * own.size) * reach + swayZ - end[2],
    ]);
    // No branch leaves flatter than half a right angle. What is missing is made up for farther up, and
    // all of them wait alike, so that none gets into the way of another one.
    const farthest = Math.max(...goals.map((goal) => Math.hypot(...goal)));
    const step = getLevel(node.depth + 1) - getLevel(node.depth);
    const share = Math.min(1, (step * STEEPEST) / Math.max(farthest, 1e-6));
    following.forEach((child, place) => {
      const [x, z] = places[place] ?? [0, 0];
      const size = ((shares[place] ?? 0) / extent) * own.size;
      const cell = {
        x: own.x + (x / extent) * own.size,
        z: own.z + (z / extent) * own.size,
        size,
      };
      cells[child] = cell;
      const probability = nodes[child]?.probability ?? 0;
      // Thin branches end a little higher or lower, as if they had grown.
      const [wayX, wayZ] = goals[place] ?? [0, 0];
      const isLast = children[child]?.length === 0;
      const loose =
        node.depth > 0
          ? (random() - 0.5) * (isLast ? 1.5 : 0.7) * step * (1 - Math.sqrt(probability))
          : 0;
      const least = (Math.hypot(wayX, wayZ) * share) / STEEPEST - step;
      tos[child] = [
        end[0] + wayX * share,
        TRUNK_HEIGHT + rise + Math.max(loose, least),
        end[2] + wayZ * share,
      ];
      // They leave the branch side by side, like the strands of a rope.
      offsets[child] = [x * radius, z * radius];
    });
  });

  const height = Math.max(...tos.map((to) => to[1]));
  const limbs = nodes.map(({ parent, probability }, index): Limb => {
    const [x, high, z] = tos[index] ?? [0, 0, 0];
    const doubt = 1 - probability / Math.max(nodes[parent]?.probability ?? 1, 1e-9);
    const turn = random() * 2 * Math.PI;
    return {
      ...{ parent, x, z, high },
      low: tos[parent]?.[1] ?? 0,
      bow: [Math.cos(turn) * doubt * CROOKED, Math.sin(turn) * doubt * CROOKED],
      next: children[index]?.[0] ?? -1,
      radius: TRUNK_RADIUS * Math.sqrt(probability),
      offset: offsets[index] ?? [0, 0],
    };
  });
  makeRoom(limbs, height);

  const seeds: number[] = [];
  const branches = nodes.map(({ parent, probability }, index): Branch => {
    const isMain = children[parent]?.[0] === index;
    const seed = isMain ? (seeds[parent] ?? 0) : (index * 0.618034) % 1;
    seeds[index] = seed;
    const [x, z] = isMain ? (limbs[index]?.offset ?? [0, 0]) : [0, 0];
    return {
      ...getLimbShape(limbs, index),
      shift: [-x, -z],
      radius: TRUNK_RADIUS * Math.sqrt(probability),
      seed,
      start: getStart(probability / Math.max(nodes[parent]?.probability ?? 1, 1e-9), isMain, index),
      isTip: index > 0 && children[index]?.length === 0,
    };
  });
  return { branches, height };
}

/**
 * The middle of a branch at a height between its two ends. The height grows evenly along the branch
 * and the sideways motion is a cubic curve, which the graphics card draws in exactly the same way.
 */
export function getPlace(
  { from, to, leanFrom, leanTo }: Pick<Branch, "from" | "to" | "leanFrom" | "leanTo">,
  height: number,
): Vector {
  const rise = to[1] - from[1];
  const way = rise > 0 ? Math.min(1, Math.max(0, (height - from[1]) / rise)) : 1;
  const [square, cube] = [way * way, way ** 3];
  const bend = (start: number, end: number, first: number, last: number) =>
    start * (2 * cube - 3 * square + 1) +
    first * rise * (cube - 2 * square + way) +
    end * (3 * square - 2 * cube) +
    last * rise * (cube - square);
  return [
    bend(from[0], to[0], leanFrom[0], leanTo[0]),
    from[1] + rise * way,
    bend(from[2], to[2], leanFrom[1], leanTo[1]),
  ];
}

/** Cuts through the tree at one height. */
export function getDiscs({ branches }: TreeShape, height: number): readonly Disc[] {
  return branches.flatMap((branch, index) => {
    if (height <= branch.from[1] || height > branch.to[1]) return [];
    const [x, , z] = getPlace(branch, height);
    return [{ x, z, radius: branch.radius, branch: index }];
  });
}

/** The way to a node, or for -1 always on to the likeliest next word. */
export function getWay({ nodes }: WordTree, node: number): ReadonlySet<number> {
  const way = new Set([0]);
  if (node >= 0) {
    for (let at = node; at > 0; at = nodes[at]?.parent ?? 0) way.add(at);
    return way;
  }
  let at = 0;
  // Parents stand before their children, and siblings come likeliest first.
  nodes.forEach(({ parent }, index) => {
    if (parent !== at || index === 0) return;
    way.add(index);
    at = index;
  });
  return way;
}
