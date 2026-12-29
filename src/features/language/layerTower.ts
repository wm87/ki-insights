import type { Vector } from "../../lib/matrix";
import { getRingPlace, getRingRadius } from "./ringLayout";

/**
 * A model as a tower of its layers. A note is a disc that keeps something of fixed size, a look is a
 * disc that sends rays to words far away. Drawn from a model card, not computed.
 */

export interface LayerTower {
  /** The lowest one first. */
  readonly layers: readonly ("note" | "look")[];
  /** Index of the layer that looks up short word sequences in a table. */
  readonly tableAt: number;
}

export type TowerPart = "table" | "lists" | "note" | "look";

/** Qwen4-35B after its model card: three notes, then one look, ten times. */
export const QWEN4_LAYERS: LayerTower = {
  layers: Array.from({ length: 40 }, (_, index) => (index % 4 === 3 ? "look" : "note")),
  tableAt: 2,
};

export const DISC_RADIUS = 1.3;
const DISC_THICKNESS = 0.085;
const DISC_DISTANCE = 0.158;
/** Height of the lowest disc. Below it lies the plate that turns words into lists of numbers. */
const FIRST_DISC = 0.42;
const RAYS_PER_LOOK = 6;
const GROW_SECONDS = 1.3;
const LIGHT_SECONDS = 0.3;
/** What stays visible of the parts that are not chosen. */
const SLEEPING = 0.1;

export interface TowerDisc {
  readonly height: number;
  readonly radius: number;
  readonly thickness: number;
  readonly kind: "lists" | "note" | "look";
  /** 0 to 1. */
  readonly light: number;
}

export interface TowerRay {
  /** On the ice. */
  readonly from: Vector;
  /** At the edge of the disc. */
  readonly to: Vector;
  readonly radius: number;
  readonly light: number;
}

export interface TowerState {
  readonly show: (tower: LayerTower | null) => void;
  readonly light: (part: TowerPart | null) => void;
  /** Whether something will still move afterwards. */
  readonly advance: (seconds: number) => boolean;
  readonly getDiscs: () => readonly TowerDisc[];
  /** `end` is where the text on the ice begins, as an angle along its spiral. */
  readonly getRays: (end: number) => readonly TowerRay[];
  /** Height of its upper end, where the tree grows out of it. */
  readonly getTop: () => number;
  /** 0 to 1, how much of it has been built. */
  readonly getPresence: () => number;
}

/** Height of the middle of a layer. */
export const getLayerHeight = (index: number): number => FIRST_DISC + index * DISC_DISTANCE;

export function createTowerState(): TowerState {
  let tower: LayerTower = { layers: [], tableAt: -1 };
  let isShown = false;
  let presence = 0;
  let part: TowerPart | null = null;
  const lights: Record<TowerPart, number> = { table: 1, lists: 1, note: 1, look: 1 };

  const getBuilt = (index: number) =>
    // From below upwards, one after the other.
    Math.min(1, Math.max(0, presence * 1.25 * (tower.layers.length + 4) - index) / 4);

  return {
    show: (next) => {
      isShown = next !== null;
      if (next) tower = next;
    },
    light: (next) => {
      part = next;
    },
    advance: (seconds) => {
      const goal = isShown ? 1 : 0;
      const way = seconds / (isShown ? GROW_SECONDS : GROW_SECONDS / 2);
      presence = goal > presence ? Math.min(goal, presence + way) : Math.max(goal, presence - way);
      let isMoving = presence !== goal;
      for (const name of ["table", "lists", "note", "look"] as const) {
        const wanted = part === null || part === name ? 1 : SLEEPING;
        const step = seconds / LIGHT_SECONDS;
        const light = lights[name];
        lights[name] =
          wanted > light ? Math.min(wanted, light + step) : Math.max(wanted, light - step);
        isMoving ||= lights[name] !== wanted;
      }
      return isMoving;
    },
    getDiscs: () => {
      if (presence <= 0) return [];
      const built = Math.min(1, presence * 6);
      const plate: TowerDisc = {
        height: 0.17,
        radius: DISC_RADIUS * 1.12 * built,
        thickness: 0.16,
        kind: "lists",
        light: lights.lists * built,
      };
      return [
        plate,
        ...tower.layers.map((kind, index): TowerDisc => {
          const share = getBuilt(index);
          return {
            height: getLayerHeight(index),
            radius: DISC_RADIUS * share,
            thickness: DISC_THICKNESS,
            kind,
            light: lights[kind] * share,
          };
        }),
      ].filter(({ radius }) => radius > 0.01);
    },
    getRays: (end) => {
      if (presence <= 0) return [];
      const looks = tower.layers.flatMap((kind, index) => (kind === "look" ? [index] : []));
      const rays = looks.flatMap((layer, order) => {
        const share = getBuilt(layer + 3);
        if (share <= 0) return [];
        return Array.from({ length: RAYS_PER_LOOK }, (_, ray): TowerRay => {
          // Spread evenly over the whole text, every layer a little further.
          const angle = end * (0.32 + (0.68 * (ray + order / looks.length)) / RAYS_PER_LOOK);
          const word = getRingPlace(angle);
          const far = getRingRadius(angle);
          const height = getLayerHeight(layer);
          const edge: Vector = [
            (word[0] / far) * DISC_RADIUS * 0.98,
            height,
            (word[2] / far) * DISC_RADIUS * 0.98,
          ];
          return {
            from: [
              edge[0] + (word[0] - edge[0]) * share,
              height * (1 - share) + 0.015 * share,
              edge[2] + (word[2] - edge[2]) * share,
            ],
            to: edge,
            radius: 0.011,
            light: lights.look * share * 0.3,
          };
        });
      });
      const table = getBuilt(tower.tableAt);
      if (tower.tableAt >= 0 && table > 0) {
        for (const angle of [0.25, 0.95, 1.6]) {
          const word = getRingPlace(angle);
          const far = getRingRadius(angle);
          const height = getLayerHeight(tower.tableAt);
          rays.push({
            from: [word[0], 0.015, word[2]],
            to: [(word[0] / far) * DISC_RADIUS, height, (word[2] / far) * DISC_RADIUS],
            radius: 0.05 * table,
            light: lights.table * table * 1.6,
          });
        }
      }
      return rays;
    },
    getTop: () => getLayerHeight(tower.layers.length - 1) + DISC_THICKNESS,
    getPresence: () => presence,
  };
}
