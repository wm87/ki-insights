/** A word that would like to stand somewhere in the picture. All lengths in CSS pixels. */
export interface LabelWish {
  /** The same thing has the same name in every picture. */
  readonly key: string;
  readonly text: string;
  /** The middle of the word. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The highest one is served first. */
  readonly score: number;
  /** Comes in any case, even where another word stands. Then that one gives way. */
  readonly isNeeded: boolean;
  /** Of several wishes with the same group only the best one that finds room comes. */
  readonly group?: string;
}

/** Something that only needed words may cover, for example the trunk. */
export type Obstacle = Pick<LabelWish, "x" | "y" | "width" | "height">;

export interface LabelRules {
  readonly width: number;
  readonly height: number;
  readonly most: number;
  /** What can be seen at the moment. It stays rather than something equally good comes. */
  readonly shown: ReadonlySet<string>;
  /** What is still fading away. Nothing new may stand there until it is gone. */
  readonly leaving?: readonly LabelWish[];
  readonly obstacles?: readonly Obstacle[];
  /** Words that stand already and belong to somebody else. Nobody may cover them. */
  readonly taken?: readonly Obstacle[];
}

/** Two words of the same text closer together than this say nothing more than one. */
const ECHO = 230;
const GAP_X = 10;
const GAP_Y = 5;

const touches = (one: Obstacle, other: Obstacle) =>
  Math.abs(one.x - other.x) < (one.width + other.width) / 2 + GAP_X &&
  Math.abs(one.y - other.y) < (one.height + other.height) / 2 + GAP_Y;

/**
 * Moves words upwards until none covers another one or an obstacle. The first ones keep their place.
 * Returns the way of each one in pixels.
 */
export function stackLabels(places: readonly Obstacle[]): readonly number[] {
  const done: Obstacle[] = [];
  return places.map((place) => {
    let y = place.y;
    const findHit = () => done.find((other) => touches({ ...place, y }, other));
    for (let hit = findHit(); hit; hit = findHit()) {
      y = hit.y - (hit.height + place.height) / 2 - GAP_Y - 0.1;
    }
    done.push({ ...place, y });
    return place.y - y;
  });
}

/**
 * Which words may speak. A crown has some hundred branches, and if all of them spoke, nobody would be
 * heard. The likeliest come first, none covers another, and the same word is not said twice nearby.
 */
export function chooseLabels(
  wishes: readonly LabelWish[],
  { width, height, most, shown, leaving = [], obstacles = [], taken = [] }: LabelRules,
): readonly LabelWish[] {
  const rank = (wish: LabelWish) =>
    (wish.isNeeded ? 1000 : 0) + wish.score * (shown.has(wish.key) ? 1.5 : 1);
  const chosen: LabelWish[] = [];
  const isInside = (wish: LabelWish) =>
    wish.x - wish.width / 2 > 4 &&
    wish.x + wish.width / 2 < width - 4 &&
    wish.y - wish.height / 2 > 4 &&
    wish.y + wish.height / 2 < height - 4;
  for (const wish of [...wishes].sort((one, other) => rank(other) - rank(one))) {
    if (chosen.length >= most) break;
    if (wish.group !== undefined && chosen.some(({ group }) => group === wish.group)) continue;
    if (!isInside(wish) || [...chosen, ...taken].some((other) => touches(wish, other))) continue;
    if (!wish.isNeeded) {
      if (obstacles.some((other) => touches(wish, other))) continue;
      const isEcho = chosen.some(
        (other) =>
          other.text === wish.text && Math.hypot(other.x - wish.x, other.y - wish.y) < ECHO,
      );
      if (isEcho) continue;
    }
    if (!shown.has(wish.key) && leaving.some((other) => touches(wish, other))) continue;
    chosen.push(wish);
  }
  return chosen;
}
