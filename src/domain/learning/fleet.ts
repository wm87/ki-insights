import { createRandom } from "../../lib/random";
import file from "../../data/sea.json";
import { CANAL, EARTH_KILOMETRES, GOAL, listPairs, REACH, type Spot } from "./seaMap";

/** The water on which the fleet sails: fields of the same size and the ways between neighbours. */
export interface Sea {
  readonly size: number;
  /** Hundredths of a degree, a longitude and a latitude for each field. */
  readonly places: Int16Array;
  /** Kilometres from each field to the nearest shore, at most 150. */
  readonly rooms: Uint8Array;
  /** The ways of a field are those from `first[field]` up to `first[field + 1]`. */
  readonly first: Uint32Array;
  readonly from: Uint16Array;
  readonly to: Uint16Array;
  readonly kilometres: Float32Array;
  /** 1 for the ways that only the open canal offers. */
  readonly isCanal: Uint8Array;
  readonly goal: number;
  /** From the Mediterranean Sea to the Gulf of Suez. */
  readonly canal: readonly number[];
}

/** Where the way of a field does not lead anywhere yet. */
export const NOWHERE = 0xffff;

const RADIANS = Math.PI / 180;

const readBytes = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

/** On the shortest way over the ball. */
function measure([a, b]: Spot, [c, d]: Spot): number {
  const [up, across] = [((d - b) * RADIANS) / 2, ((c - a) * RADIANS) / 2];
  const square =
    Math.sin(up) ** 2 + Math.cos(b * RADIANS) * Math.cos(d * RADIANS) * Math.sin(across) ** 2;
  return 2 * EARTH_KILOMETRES * Math.asin(Math.min(1, Math.sqrt(square)));
}

const getSpot = (places: Int16Array, field: number): Spot => [
  (places[2 * field] ?? 0) / 100,
  (places[2 * field + 1] ?? 0) / 100,
];

function findNearest(places: Int16Array, spot: Spot): number {
  let nearest = 0;
  let shortest = Infinity;
  for (let field = 0; field < places.length / 2; field += 1) {
    const way = measure(getSpot(places, field), spot);
    if (way < shortest) [nearest, shortest] = [field, way];
  }
  return nearest;
}

function readSea(): Sea {
  const places = new Int16Array(readBytes(file.places).buffer);
  const size = places.length / 2;
  const open = readBytes(file.isOpen);
  const packed = readBytes(file.rooms);
  const pairs = listPairs(places, REACH).filter(
    (_, index) => (((open[index >> 4] ?? 0) >> ((index >> 1) & 7)) & 1) === 1,
  );

  const first = new Uint32Array(size + 1);
  for (const field of pairs) first[field + 1] = (first[field + 1] ?? 0) + 1;
  for (let field = 0; field < size; field += 1) {
    first[field + 1] = (first[field + 1] ?? 0) + (first[field] ?? 0);
  }
  const canal = CANAL.map((spot) => findNearest(places, spot));
  const inside = new Set(canal.slice(1, -1));
  const count = pairs.length;
  const [from, to] = [new Uint16Array(count), new Uint16Array(count)];
  const [kilometres, isCanal] = [new Float32Array(count), new Uint8Array(count)];
  const next = first.slice();
  const add = (start: number, end: number, length: number) => {
    const way = next[start] ?? 0;
    next[start] = way + 1;
    from[way] = start;
    to[way] = end;
    kilometres[way] = length;
    isCanal[way] = inside.has(start) || inside.has(end) ? 1 : 0;
  };
  for (let index = 0; index < count; index += 2) {
    const [a = 0, b = 0] = pairs.subarray(index, index + 2);
    const length = measure(getSpot(places, a), getSpot(places, b));
    add(a, b, length);
    add(b, a, length);
  }
  return {
    size,
    places,
    rooms: Uint8Array.from(
      { length: size },
      (_, field) => (((packed[field >> 1] ?? 0) >> (4 * (field & 1))) & 15) * 10,
    ),
    first,
    from,
    to,
    kilometres,
    isCanal,
    goal: findNearest(places, GOAL),
    canal,
  };
}

let sea: Sea | undefined;

/** The same one for everybody. Worked out at the first call. */
export function getSea(): Sea {
  sea ??= readSea();
  return sea;
}

/** The field at a place, or -1 if no water is within `reach` kilometres. */
export function findField(spot: Spot, reach = 150): number {
  const { places } = getSea();
  const field = findNearest(places, spot);
  return measure(getSpot(places, field), spot) <= reach ? field : -1;
}

/** Kilometres from every field to the goal on the shortest way that there is, for comparison. */
export function measureShortest(isCanalOpen: boolean): Float32Array {
  const { first, goal, isCanal, kilometres, size, to } = getSea();
  const lengths = new Float32Array(size).fill(Infinity);
  lengths[goal] = 0;
  let front = new Set([goal]);
  while (front.size > 0) {
    const next = new Set<number>();
    for (const field of front) {
      const length = lengths[field] ?? 0;
      for (let way = first[field] ?? 0; way < (first[field + 1] ?? 0); way += 1) {
        if (isCanal[way] === 1 && !isCanalOpen) continue;
        const end = to[way] ?? 0;
        const longer = Math.fround(length + (kilometres[way] ?? 0));
        if (longer >= (lengths[end] ?? 0)) continue;
        lengths[end] = longer;
        next.add(end);
      }
    }
    front = next;
  }
  return lengths;
}

/** In the Gulf of Aden, where the ships from Asia and those from Africa meet. */
const PASSAGE_START: Spot = [51, 13.6];
/** So many fields behind the canal the steered ship is among the others again. */
const PASSAGE_END = 3;

/**
 * The fields on which people steer the one ship through the open canal, on the shortest way into the
 * Mediterranean Sea.
 */
export function planPassage(): readonly number[] {
  const { canal, first, kilometres, to } = getSea();
  const lengths = measureShortest(true);
  const fields = [findField(PASSAGE_START)];
  while (fields.at(-1 - PASSAGE_END) !== canal[0]) {
    const field = fields.at(-1) ?? 0;
    let [nearest, shortest] = [field, Infinity];
    for (let way = first[field] ?? 0; way < (first[field + 1] ?? 0); way += 1) {
      const length = (kilometres[way] ?? 0) + (lengths[to[way] ?? 0] ?? 0);
      if (length < shortest) [nearest, shortest] = [to[way] ?? 0, length];
    }
    fields.push(nearest);
  }
  return fields;
}

export const SHIPS = 400;
/** The share of moves that a ship makes at random, although it knows a way. */
export const CURIOSITY = 0.2;
/** After so many kilometres a reward is worth only 37 percent, which is 1 / e. */
export const PATIENCE = 6_000;
/** After so many moves of every ship the fleet goes through so many old moves once more. */
export const REHEARSAL = { every: 10, moves: 8_000 } as const;
/** A ship that has not arrived after so many moves begins again somewhere else. */
const LONGEST_VOYAGE = 4_000;
/** So much of its own way can a ship look back on. */
const MEMORY = 3_000;

/** A way of the fleet from one field to the goal. */
export interface Route {
  readonly fields: readonly number[];
  readonly kilometres: number;
}

/**
 * Many ships learn the ways to one harbour from nothing but a reward there. What learns is a table
 * with one number for each way out of each field: how much of the reward is left if a ship goes
 * there and then follows the best numbers. There is no neural network, and nobody shows a route.
 *
 * A ship takes the way with the best number, or a random one if it knows none, and now and then on
 * purpose. When it comes from unknown water into known water, or to the goal, it goes back through its
 * own track in thought and corrects every number on it.
 */
export class Fleet {
  /** The field where each ship is. */
  readonly ships = new Uint16Array(SHIPS);
  /** The best way out of each field, or -1. Always leads on to a field with a better number. */
  readonly choices: Int32Array;
  /** Of every ship. */
  moves = 0;
  arrivals = 0;
  /** The track of the ship that has arrived before all others, from its start to the goal. */
  firstTrack: readonly number[] | null = null;
  isCanalOpen = false;

  private readonly sea = getSea();
  private readonly random: () => number;
  /** What is left of the reward after each way. */
  private readonly gains: Float32Array;
  /** The table. */
  private readonly values: Float32Array;
  /** The best number of each field. 1 is the reward itself. */
  private readonly best: Float32Array;
  /** Every way that some ship has really taken, once. */
  private readonly known: Uint32Array;
  private readonly isKnown: Uint8Array;
  private knownCount = 0;
  /** How far the rehearsal has got on its way back through `known`. */
  private rehearsed = 0;
  private readonly tracks = new Uint32Array(SHIPS * MEMORY);
  private readonly trackLengths = new Uint16Array(SHIPS);
  private readonly ages = new Uint16Array(SHIPS);
  /** 1 while a ship is in water from where it knows a way. */
  private readonly isHome = new Uint8Array(SHIPS);

  constructor({ seed }: { readonly seed: number }) {
    const { goal, kilometres, size } = this.sea;
    this.random = createRandom(seed);
    this.gains = kilometres.map((length) => Math.exp(-length / PATIENCE));
    this.values = new Float32Array(kilometres.length);
    this.choices = new Int32Array(size).fill(-1);
    this.best = new Float32Array(size);
    this.best[goal] = 1;
    this.known = new Uint32Array(kilometres.length);
    this.isKnown = new Uint8Array(kilometres.length);
    for (let ship = 0; ship < SHIPS; ship += 1) this.setOut(ship);
  }

  /** How many numbers the table has. */
  get size(): number {
    return this.values.length;
  }

  /** Lets every ship make so many moves. */
  run(moves: number): void {
    for (let move = 0; move < moves; move += 1) {
      for (let ship = 0; ship < SHIPS; ship += 1) this.sail(ship);
      this.moves += 1;
      if (this.moves % REHEARSAL.every === 0) this.rehearse(REHEARSAL.moves);
    }
  }

  openCanal(): void {
    this.isCanalOpen = true;
  }

  /** Whether the best way out of the Gulf of Suez leads through the canal. */
  get usesCanal(): boolean {
    const choice = this.choices[this.sea.canal.at(-1) ?? 0] ?? -1;
    return choice >= 0 && this.sea.isCanal[choice] === 1;
  }

  /**
   * People steer one ship along these fields, which have to be neighbours. It learns from its track
   * like from any other.
   */
  lead(fields: readonly number[]): void {
    const { first, to } = this.sea;
    const ship = 0;
    this.trackLengths[ship] = 0;
    fields.slice(1).forEach((next, index) => {
      const field = fields[index] ?? 0;
      const ways = to.subarray(first[field] ?? 0, first[field + 1] ?? 0);
      const way = ways.indexOf(next);
      if (way >= 0) this.remember(ship, (first[field] ?? 0) + way);
    });
    this.lookBack(ship);
    this.setOut(ship);
  }

  findRoute(start: number): Route | null {
    const { goal, kilometres, to } = this.sea;
    const fields = [start];
    let length = 0;
    // Every step leads to a better number, so no way ever runs in a circle.
    for (let field = start; field !== goal;) {
      const choice = this.choices[field] ?? -1;
      if (choice < 0) return null;
      length += kilometres[choice] ?? 0;
      field = to[choice] ?? 0;
      fields.push(field);
    }
    return { fields, kilometres: length };
  }

  /** Begins a new voyage somewhere on the open water. */
  private setOut(ship: number): void {
    const { canal, goal, size } = this.sea;
    let field = goal;
    while (field === goal || (!this.isCanalOpen && canal.slice(1, -1).includes(field))) {
      field = Math.floor(this.random() * size);
    }
    this.ships[ship] = field;
    this.trackLengths[ship] = 0;
    this.ages[ship] = 0;
    this.isHome[ship] = 0;
  }

  private sail(ship: number): void {
    const { goal, to } = this.sea;
    const field = this.ships[ship] ?? 0;
    const choice = this.random() < CURIOSITY ? -1 : (this.choices[field] ?? -1);
    const way = choice < 0 ? this.guess(field) : choice;
    const next = to[way] ?? 0;
    this.remember(ship, way);
    const isHome = (this.best[next] ?? 0) > 0;
    if (next === goal && !this.firstTrack) this.firstTrack = this.readTrack(ship);
    if (isHome && (next === goal || this.isHome[ship] === 0)) this.lookBack(ship);
    else if (isHome) this.improve(way);
    this.isHome[ship] = isHome ? 1 : 0;
    this.ships[ship] = next;
    const age = (this.ages[ship] ?? 0) + 1;
    this.ages[ship] = age;
    if (next === goal) this.arrivals += 1;
    if (next === goal || age > LONGEST_VOYAGE) this.setOut(ship);
  }

  private guess(field: number): number {
    const { first, isCanal } = this.sea;
    const start = first[field] ?? 0;
    const count = (first[field + 1] ?? 0) - start;
    let way: number;
    do way = start + Math.floor(this.random() * count);
    while (isCanal[way] === 1 && !this.isCanalOpen);
    return way;
  }

  private remember(ship: number, way: number): void {
    const start = ship * MEMORY;
    let length = this.trackLengths[ship] ?? 0;
    if (length === MEMORY) {
      // Forgets the older half.
      this.tracks.copyWithin(start, start + MEMORY / 2, start + MEMORY);
      length = MEMORY / 2;
    }
    this.tracks[start + length] = way;
    this.trackLengths[ship] = length + 1;
    if (this.isKnown[way] === 1) return;
    this.isKnown[way] = 1;
    this.known[this.knownCount] = way;
    this.knownCount += 1;
  }

  private readTrack(ship: number): readonly number[] {
    const { from, to } = this.sea;
    const start = ship * MEMORY;
    const ways = this.tracks.subarray(start, start + (this.trackLengths[ship] ?? 0));
    return [from[ways[0] ?? 0] ?? 0, ...Array.from(ways, (way) => to[way] ?? 0)];
  }

  /** The number of a way is the best one at its end, less what the kilometres cost. */
  private improve(way: number): void {
    const { from, to } = this.sea;
    const value = (this.gains[way] ?? 0) * (this.best[to[way] ?? 0] ?? 0);
    if (value <= (this.values[way] ?? 0)) return;
    this.values[way] = value;
    const field = from[way] ?? 0;
    if (value <= (this.best[field] ?? 0)) return;
    this.best[field] = value;
    this.choices[field] = way;
  }

  /** From the end of the track to its beginning, because the reward comes from the end. */
  private lookBack(ship: number): void {
    const start = ship * MEMORY;
    for (let index = (this.trackLengths[ship] ?? 0) - 1; index >= 0; index -= 1) {
      this.improve(this.tracks[start + index] ?? 0);
    }
    this.trackLengths[ship] = 0;
  }

  /**
   * Once more through moves that were really made, the newest first. So a correction gets along a
   * whole track at once, like a look back.
   */
  private rehearse(count: number): void {
    if (this.knownCount === 0) return;
    for (let index = 0; index < count; index += 1) {
      this.rehearsed = this.rehearsed === 0 ? this.knownCount - 1 : this.rehearsed - 1;
      this.improve(this.known[this.rehearsed] ?? 0);
    }
  }
}
