import { CURIOSITY, getSea, NOWHERE, SHIPS } from "../../../domain/learning/fleet";
import { PLACES, toDirection } from "../../../domain/learning/places";
import { EARTH_KILOMETRES } from "../../../domain/learning/seaMap";
import type { Vector } from "../../../lib/matrix";
import { createRandom } from "../../../lib/random";
import {
  ACT_MOVES,
  getActSeconds,
  getShownMoves,
  type FleetAct,
  type FleetMoment,
  type FleetReport,
} from "./fleetTask";

/** Numbers per field: where it is drawn, on a ball of radius 1, and one that stays free. */
export const PLACE_SIZE = 4;
/**
 * Numbers per stretch of a stream. It comes from one field, bends around the second and leaves for
 * the third. Then the kilometres that are left at both of its ends, for the light that flows on it.
 */
export const STRETCH_SIZE = 5;
/** Numbers per stretch that change with every picture: how strong the stream is at both ends. */
export const STRENGTH_SIZE = 2;
/** Numbers per ship: its last five fields, how far it is on the last stretch, its light, its warmth. */
export const SHIP_SIZE = 8;
/** Numbers per point of a way: where it is, and the kilometres since the beginning. */
export const WAY_SIZE = 4;

/** Radii of the Earth per second. A true ship needs an hour for what these do in a blink. */
const SPEED = 0.115;
/** Seconds of the film. */
const FIRST_ARRIVAL = 1.9;
const SHORTEST_APPROACH = 1.3;
const REFRESH = 0.1;
const SILENCE = 1.1;
const PASSAGE = 3.2;
const OPENING = { gate: 1.6, wait: 1.2 } as const;
/** The light runs back from the goal. After these seconds it has seen every way. */
const RETURN = { seconds: 3.7, kilometres: 44_000, power: 1.75 } as const;
/** How quickly streams swell, dry up and move sideways, per second. */
const EASE = { rise: 5, fall: 6, move: 5, dim: 2.2, ship: 3 } as const;
/** Weaker than this is no stream any more. */
const FAINT = 2e-3;
const STEPS_OF_CALM = 90;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const share = clamp(value);
  return share * share * (3 - 2 * share);
};

/** The true places of all fields. */
function placeFields(): Float32Array {
  const { places, size } = getSea();
  const result = new Float32Array(size * PLACE_SIZE);
  for (let field = 0; field < size; field += 1) {
    const [longitude, latitude] = [places[2 * field] ?? 0, places[2 * field + 1] ?? 0];
    result.set(toDirection(longitude / 100, latitude / 100), field * PLACE_SIZE);
  }
  return result;
}

/** How far the smooth picture of a way may leave its field, so that it never touches a shore. */
function measureFreedom(): Float32Array {
  return Float32Array.from(
    getSea().rooms,
    (room) => Math.min(95, Math.max(0, room - 25) * 0.7) / EARTH_KILOMETRES,
  );
}

/** How the picture of a whole sea looks after one state of the fleet. */
interface Picture {
  /** Whose way leads through each field, or `NOWHERE`: the strongest of all that do. */
  readonly main: Uint16Array;
  /** From 0 for a single field to 1 for the whole sea. */
  readonly strength: Float32Array;
}

/**
 * Counts from how many fields the way of the fleet leads through each field, like the water of a
 * river. Only up to `front` kilometres from the goal, because farther out the light has not been yet.
 */
function countStreams({ next, kilometres }: FleetMoment, front: number): Picture {
  const { size } = getSea();
  const waiting = new Uint8Array(size);
  const loads = new Float32Array(size);
  const main = new Uint16Array(size).fill(NOWHERE);
  const isSeen = (field: number) =>
    (next[field] ?? NOWHERE) !== NOWHERE && (kilometres[field] ?? 0) <= front;
  for (let field = 0; field < size; field += 1) {
    if (!isSeen(field)) continue;
    const end = next[field] ?? 0;
    waiting[end] = (waiting[end] ?? 0) + 1;
    loads[field] = 1;
  }
  const strongest = new Float32Array(size);
  for (let start = 0; start < size; start += 1) {
    // From every spring downstream, until a field still waits for another arm of the river.
    let field = start;
    while (isSeen(field) && waiting[field] === 0 && (loads[field] ?? 0) > 0) {
      const load = loads[field] ?? 0;
      const end = next[field] ?? 0;
      waiting[field] = 255;
      loads[end] = (loads[end] ?? 0) + load;
      waiting[end] = (waiting[end] ?? 1) - 1;
      if (load > (strongest[end] ?? 0)) {
        strongest[end] = load;
        main[end] = field;
      }
      field = end;
    }
  }
  const whole = Math.log(1 + size);
  return { main, strength: loads.map((load) => Math.log(1 + load) / whole) };
}

/** A course on the water in short straight pieces, as the picture shows it. */
export interface Course {
  readonly points: Float32Array;
  readonly kilometres: number;
}

/** What the picture shows of an act of the story. */
interface Act {
  readonly kind: FleetAct;
  readonly moments: FleetMoment[];
  /** Which of them is in the picture, -1 before the first one. */
  shown: number;
  seconds: number;
  /** From when on the states of the fleet are shown, `Infinity` as long as nobody knows. */
  start: number;
  isComplete: boolean;
  track: readonly number[] | null;
}

const PARTS_OF_COURSE = 4;

/**
 * The film of a learning fleet. The streams are real states of the table, only not at the pace of
 * the machine. The ships in the picture sail by the same rule and by the table of this moment, but
 * so slowly that the eye can follow them.
 */
export class FleetFilm {
  /** `PLACE_SIZE` numbers per field. */
  readonly places: Float32Array;
  /** `STRETCH_SIZE` numbers each. The first ones belong to the fields, the others are leaving. */
  readonly stretches: Float32Array;
  readonly strengths: Float32Array;
  /** `SHIP_SIZE` numbers each. */
  readonly ships = new Float32Array(SHIPS * SHIP_SIZE);
  /** They count the changes, so that only new numbers go to the graphics card. */
  readonly revisions = { places: 0, stretches: 0, strengths: 0, chosen: 0, led: 0 };
  /** How many stretches there are, with those that are leaving. */
  count: number;
  /** From 0 to 1: how far the gate of the canal is open. */
  gate = 0;
  /** The light of everything that is not the led ship. It gets dark before the ship comes. */
  light = 1;
  /** 1 when a ship has reached the goal before all others, then less and less. */
  flash = 0;
  /** Moves of every ship until the first one arrived. */
  firstMoves = 0;
  /** The way that somebody has asked for. */
  chosen: Course | null = null;
  /** The ship that people steer, how far it is from 0 to 1, and how bright. */
  led: { readonly course: Course; head: number; light: number } | null = null;
  /** Where the led ship has met the way of the others, and how much this place still shines. */
  meeting: { readonly place: Vector; light: number } | null = null;

  private readonly sea = getSea();
  private readonly truePlaces = placeFields();
  private readonly freedom = measureFreedom();
  /** Where everything is heading. */
  private readonly wantedPlaces: Float32Array;
  private readonly wantedStrengths: Float32Array;
  /** For every second round of the smoothing. */
  private readonly spare: Float32Array;
  private readonly random = createRandom(11);
  private act: Act | null = null;
  private moment: FleetMoment | null = null;
  private front = 0;
  private sinceRefresh = 0;
  private leaving = 0;
  private isSettled = true;
  private chosenField = -1;
  /** The first ship on its last fields before the goal, and how fast it has to be. */
  private finder: { readonly fields: readonly number[]; at: number; speed: number } | null = null;

  constructor() {
    const { size } = this.sea;
    this.places = this.truePlaces.slice();
    this.wantedPlaces = this.truePlaces.slice();
    this.spare = this.truePlaces.slice();
    this.count = size;
    this.stretches = new Float32Array(2 * size * STRETCH_SIZE).fill(-1);
    this.strengths = new Float32Array(2 * size * STRENGTH_SIZE);
    this.wantedStrengths = new Float32Array(2 * size * STRENGTH_SIZE);
    for (let ship = 0; ship < SHIPS; ship += 1) {
      this.setOut(ship);
      this.ships[ship * SHIP_SIZE + 5] = this.random();
    }
  }

  /** A new fleet that knows nothing. The old streams dry up. */
  begin(): void {
    this.act = this.createAct("learn");
    this.moment = null;
    this.front = 0;
    this.finder = null;
    this.gate = 0;
    this.led = null;
    this.meeting = null;
    this.refresh();
  }

  add({ act, isOver, moments, track }: FleetReport): void {
    if (this.act?.kind !== act) return;
    this.act.moments.push(...moments);
    this.act.isComplete ||= isOver;
    if (track) this.act.track = track;
  }

  openCanal(): void {
    this.act = this.createAct("open");
    this.act.start = OPENING.wait;
  }

  lead(fields: readonly number[]): void {
    this.act = this.createAct("lead");
    this.act.start = SILENCE + PASSAGE;
    this.led = { course: this.plot(fields), head: 0, light: 0 };
    this.revisions.led += 1;
  }

  /** Shows the way from a field, or no way with -1. */
  choose(field: number): void {
    this.chosenField = field;
    this.plotChosen();
  }

  /** The way of the fleet from a field, as it is in the picture now. */
  findWay(
    start: number,
  ): { readonly fields: readonly number[]; readonly kilometres: number } | null {
    if (!this.moment || start < 0) return null;
    const { next, kilometres } = this.moment;
    const fields = [start];
    for (let field = start; field !== this.sea.goal;) {
      field = next[field] ?? NOWHERE;
      if (field === NOWHERE) return null;
      fields.push(field);
    }
    return { fields, kilometres: kilometres[start] ?? 0 };
  }

  /** What is in the picture now. The moves go on between two states. */
  get shown(): { readonly moment: FleetMoment | null; readonly moves: number } {
    const { act, moment } = this;
    if (!act) return { moment, moves: moment?.moves ?? 0 };
    const [first] = act.moments;
    if (act.kind === "learn" && this.shownSeconds < 0) {
      return { moment, moves: Math.round((first?.moves ?? 0) * clamp(act.seconds / act.start)) };
    }
    return { moment, moves: moment?.moves ?? 0 };
  }

  get isOver(): boolean {
    const { act } = this;
    return !act || (act.isComplete && act.shown === act.moments.length - 1);
  }

  /** Whether the led ship is still on its way. */
  get isLeading(): boolean {
    return this.act?.kind === "lead" && this.shownSeconds < 0;
  }

  advance(step: number): void {
    const { act } = this;
    if (act) this.play(act, step);
    this.flash *= Math.exp(-1.5 * step);
    if (this.meeting) this.meeting.light *= Math.exp(-1.1 * step);
    const isSilent = this.isLeading;
    this.light += ((isSilent ? 0.24 : 1) - this.light) * (1 - Math.exp(-EASE.dim * step));
    // In the silence even the ships hold their breath.
    const pace = isSilent ? 0.25 : 1;
    for (let ship = 0; ship < SHIPS; ship += 1) this.sail(ship, step * pace, step);
    this.ease(step);
  }

  /** The end of the act at once, for people who want no motion. */
  settle(): void {
    const { act } = this;
    if (act && !act.isComplete) return;
    if (act && act.shown < act.moments.length - 1) {
      if (act.kind === "learn") this.firstMoves = act.moments[0]?.moves ?? 0;
      act.shown = act.moments.length - 1;
      act.seconds = act.start + getActSeconds(act.kind);
      this.finder = null;
      this.show(act.moments.at(-1) ?? null, Infinity);
      this.gate = act.kind === "learn" ? 0 : 1;
      this.led = null;
      this.meeting = null;
      this.light = 1;
      this.flash = 0;
      for (let step = 0; step < STEPS_OF_CALM; step += 1) {
        for (let ship = 0; ship < SHIPS; ship += 1) this.sail(ship, 0.4, 0.4);
      }
    }
    if (!this.isSettled) this.ease(Infinity);
  }

  /** The same picture without its ships' past, frozen in another state. For the small pictures. */
  copyAt(moment: FleetMoment | null, isCanalOpen: boolean): FleetFilm {
    const film = new FleetFilm();
    film.gate = isCanalOpen ? 1 : 0;
    film.show(moment, Infinity);
    film.ease(Infinity);
    film.flash = 0;
    for (let step = 0; step < STEPS_OF_CALM; step += 1) {
      for (let ship = 0; ship < SHIPS; ship += 1) film.sail(ship, 0.4, 0.4);
    }
    return film;
  }

  private createAct(kind: FleetAct): Act {
    const start = Infinity;
    return { kind, moments: [], shown: -1, seconds: 0, start, isComplete: false, track: null };
  }

  /** Seconds since the states of this act are shown. Negative before. */
  private get shownSeconds(): number {
    return this.act ? this.act.seconds - this.act.start : 0;
  }

  private play(act: Act, step: number): void {
    act.seconds += step;
    if (act.kind === "learn" && act.start === Infinity && act.moments[0]) this.approach(act);
    if (act.kind === "open") this.gate = Math.max(this.gate, smooth(act.seconds / OPENING.gate));
    if (act.kind === "lead") this.steer(act);
    if (this.shownSeconds < 0) return;
    this.sinceRefresh += step;
    if (act.shown >= 0 && this.sinceRefresh < REFRESH) return;
    this.sinceRefresh = 0;

    const first = act.moments[0]?.moves ?? 0;
    const whole = ACT_MOVES[act.kind] - (act.kind === "learn" ? first : 0);
    const moves = first + getShownMoves(act.kind, whole, this.shownSeconds);
    const index = act.moments.findLastIndex((moment) => moment.moves <= Math.round(moves));
    const hasReturned = act.kind !== "learn" || this.shownSeconds > RETURN.seconds;
    const front = hasReturned
      ? Infinity
      : RETURN.kilometres * (this.shownSeconds / RETURN.seconds) ** RETURN.power;
    if (index === act.shown && front === this.front) return;
    act.shown = index;
    this.show(act.moments[index] ?? this.moment, front);
  }

  /** As soon as it is known how the first ship has found the goal, it comes the same way again. */
  private approach(act: Act): void {
    this.firstMoves = act.moments[0]?.moves ?? 0;
    act.start = Math.max(FIRST_ARRIVAL, act.seconds + SHORTEST_APPROACH);
    const track = act.track ?? [];
    const seconds = act.start - act.seconds;
    let length = 0;
    let begin = track.length - 1;
    while (begin > 0 && length < SPEED * 2.2 * seconds) {
      length += this.measure(track[begin - 1] ?? 0, track[begin] ?? 0);
      begin -= 1;
    }
    if (length > 0) this.finder = { fields: track.slice(begin), at: 0, speed: length / seconds };
    this.setOut(0, track[begin]);
  }

  private steer({ seconds }: Act): void {
    const { led } = this;
    if (!led) return;
    const share = clamp((seconds - SILENCE) / PASSAGE);
    // It starts gently and does not brake, because it goes on with the others.
    led.head = share * share * (1.6 - 0.6 * share);
    led.light =
      smooth((seconds - SILENCE * 0.6) / 0.6) * (1 - smooth((seconds - SILENCE - PASSAGE) / 1.6));
    if (share === 1 && !this.meeting) {
      const { points } = led.course;
      const end = points.length - WAY_SIZE;
      const [x = 0, y = 0, z = 0] = points.subarray(end, end + 3);
      this.meeting = { place: [x, y, z], light: 1 };
    }
  }

  private measure(from: number, to: number): number {
    const [a, b] = [from * PLACE_SIZE, to * PLACE_SIZE];
    const { truePlaces: places } = this;
    return Math.hypot(
      (places[a] ?? 0) - (places[b] ?? 0),
      (places[a + 1] ?? 0) - (places[b + 1] ?? 0),
      (places[a + 2] ?? 0) - (places[b + 2] ?? 0),
    );
  }

  private show(moment: FleetMoment | null, front: number): void {
    if (moment && this.front < Infinity && this.front === 0 && front > 0) this.flash = 1;
    this.moment = moment;
    this.front = front;
    this.refresh();
    this.plotChosen();
  }

  /** Works out where all streams have to be now. */
  private refresh(): void {
    const { moment, stretches, strengths, wantedStrengths, sea } = this;
    const { goal, size } = sea;
    const picture = moment && countStreams(moment, this.front);
    let hasNewStretch = false;
    for (let field = 0; field < size; field += 1) {
      const at = field * STRETCH_SIZE;
      const strengthAt = field * STRENGTH_SIZE;
      const strength = picture?.strength[field] ?? 0;
      if (!moment || strength === 0) {
        wantedStrengths[strengthAt] = 0;
        wantedStrengths[strengthAt + 1] = 0;
        continue;
      }
      const middle = moment.next[field] ?? 0;
      const end = middle === goal ? goal : (moment.next[middle] ?? 0);
      if (stretches[at + 1] !== middle || stretches[at + 2] !== end) {
        this.retire(field);
        const [a = 0, b = 0, c = 0] = [field, middle, end].map(
          (place) => moment.kilometres[place] ?? 0,
        );
        stretches.set([field, middle, end, (a + b) / 2, (b + c) / 2], at);
        strengths[strengthAt] = 0;
        strengths[strengthAt + 1] = 0;
        hasNewStretch = true;
      }
      wantedStrengths[strengthAt] = strength;
      // An arm flows into the main stream and ends there. Only the strongest one goes on.
      const isMain = picture?.main[middle] === field;
      wantedStrengths[strengthAt + 1] = isMain
        ? middle === goal
          ? strength
          : (picture.strength[middle] ?? 0)
        : 0;
    }
    if (hasNewStretch) this.revisions.stretches += 1;
    if (picture) this.straighten(moment, picture);
    this.isSettled = false;
  }

  /** The old way of a field fades in a place of its own while the new one appears. */
  private retire(field: number): void {
    const { size } = this.sea;
    const { stretches, strengths } = this;
    const from = field * STRENGTH_SIZE;
    if ((strengths[from] ?? 0) + (strengths[from + 1] ?? 0) < FAINT) return;
    const slot = size + (this.leaving % size);
    this.leaving += 1;
    this.count = Math.max(this.count, slot + 1);
    const at = field * STRETCH_SIZE;
    stretches.copyWithin(slot * STRETCH_SIZE, at, at + STRETCH_SIZE);
    strengths.copyWithin(slot * STRENGTH_SIZE, from, from + STRENGTH_SIZE);
  }

  /**
   * Between fields a way can only choose among a few directions, so it runs in a zigzag. For the
   * picture every field moves a little towards the middle of its neighbours on the way.
   */
  private straighten({ next }: FleetMoment, { main, strength }: Picture): void {
    const { freedom, truePlaces, wantedPlaces } = this;
    const { goal, size } = this.sea;
    let now = truePlaces;
    for (let round = 0; round < 7; round += 1) {
      const result = round % 2 === 0 ? wantedPlaces : this.spare;
      for (let field = 0; field < size; field += 1) {
        const at = field * PLACE_SIZE;
        const [before, after] = [main[field] ?? NOWHERE, next[field] ?? NOWHERE];
        const most = freedom[field] ?? 0;
        const isFixed =
          most === 0 || field === goal || after === NOWHERE || (strength[field] ?? 0) === 0;
        if (isFixed || before === NOWHERE) {
          for (let axis = 0; axis < 3; axis += 1) result[at + axis] = now[at + axis] ?? 0;
          continue;
        }
        let [x, y, z] = [0, 1, 2].map(
          (axis) =>
            (now[at + axis] ?? 0) * 0.4 +
            ((now[before * PLACE_SIZE + axis] ?? 0) + (now[after * PLACE_SIZE + axis] ?? 0)) * 0.3 -
            (truePlaces[at + axis] ?? 0),
        ) as [number, number, number];
        const away = Math.hypot(x, y, z);
        const share = away > most ? most / away : 1;
        x = (truePlaces[at] ?? 0) + x * share;
        y = (truePlaces[at + 1] ?? 0) + y * share;
        z = (truePlaces[at + 2] ?? 0) + z * share;
        const length = Math.hypot(x, y, z);
        result[at] = x / length;
        result[at + 1] = y / length;
        result[at + 2] = z / length;
      }
      now = result;
    }
  }

  private ease(step: number): void {
    if (this.isSettled) return;
    const { strengths, wantedStrengths, places, wantedPlaces } = this;
    const [rise, fall, move] = [EASE.rise, EASE.fall, EASE.move].map(
      (rate) => 1 - Math.exp(-rate * step),
    ) as [number, number, number];
    let most = 0;
    for (let index = 0; index < this.count * STRENGTH_SIZE; index += 1) {
      const now = strengths[index] ?? 0;
      const way = (wantedStrengths[index] ?? 0) - now;
      if (way === 0) continue;
      const next = now + way * (way > 0 ? rise : fall);
      strengths[index] = next;
      if (Math.abs(way) > most) most = Math.abs(way);
    }
    let farthest = 0;
    for (let index = 0; index < places.length; index += 1) {
      const way = (wantedPlaces[index] ?? 0) - (places[index] ?? 0);
      if (way === 0) continue;
      places[index] = (places[index] ?? 0) + way * move;
      if (Math.abs(way) > farthest) farthest = Math.abs(way);
    }
    this.revisions.strengths += 1;
    this.revisions.places += 1;
    if (this.chosen) this.plotChosen();
    if (most > FAINT / 2 || farthest > 1e-5) return;
    this.isSettled = true;
    this.count = this.sea.size;
    this.leaving = 0;
  }

  /** Puts a ship somewhere on the open water, or on a certain field. */
  private setOut(ship: number, field = this.findWater()): void {
    this.ships.fill(field, ship * SHIP_SIZE, ship * SHIP_SIZE + 5);
    this.ships.set([0, 0, 0], ship * SHIP_SIZE + 5);
  }

  private findWater(): number {
    const { canal, goal, size } = this.sea;
    let field = goal;
    while (field === goal || canal.includes(field)) field = Math.floor(this.random() * size);
    return field;
  }

  /** `step` in seconds for the way of a ship, `time` for its light. */
  private sail(ship: number, step: number, time: number): void {
    const { ships } = this;
    const at = ship * SHIP_SIZE;
    const { goal } = this.sea;
    const [before = 0, now = 0, next = 0] = ships.subarray(at + 2, at + 5);
    const finder = ship === 0 ? this.finder : null;
    const length = (this.measure(before, now) + this.measure(now, next)) / 2;
    const hasArrived = now === goal && next === goal;
    let share = (ships[at + 5] ?? 0) + (step * (finder?.speed ?? SPEED)) / Math.max(0.012, length);
    if (share >= 1 && hasArrived) {
      if (finder) this.finder = null;
      this.setOut(ship);
      return;
    }
    if (share >= 1) {
      share = Math.min(1, share - 1);
      ships.copyWithin(at, at + 1, at + 5);
      ships[at + 4] = finder ? this.follow(finder) : this.chooseNext(next);
    }
    ships[at + 5] = share;
    // Its light gets warm when the reward has reached the water around it.
    const warmth = this.isKnown(now) || now === goal ? 1 : 0;
    const ease = 1 - Math.exp(-EASE.ship * time);
    ships[at + 6] = (ships[at + 6] ?? 0) + ((hasArrived ? 0 : 1) - (ships[at + 6] ?? 0)) * ease;
    ships[at + 7] = (ships[at + 7] ?? 0) + (warmth - (ships[at + 7] ?? 0)) * ease;
  }

  private follow(finder: { readonly fields: readonly number[]; at: number }): number {
    finder.at = Math.min(finder.fields.length - 1, finder.at + 1);
    return finder.fields[finder.at] ?? this.sea.goal;
  }

  /** The rule of the fleet: the best way of the table, or a random one. */
  private chooseNext(field: number): number {
    const { first, goal, isCanal, to } = this.sea;
    if (field === goal) return goal;
    if (this.isKnown(field) && this.random() >= CURIOSITY) {
      return this.moment?.next[field] ?? field;
    }
    const start = first[field] ?? 0;
    const count = (first[field + 1] ?? 0) - start;
    let way: number;
    do way = start + Math.floor(this.random() * count);
    while (isCanal[way] === 1);
    return to[way] ?? field;
  }

  /** Whether the light in the picture has already been here. */
  private isKnown(field: number): boolean {
    const { front, moment } = this;
    if (!moment || moment.next[field] === NOWHERE) return false;
    return (moment.kilometres[field] ?? 0) <= front;
  }

  private plotChosen(): void {
    const way = this.findWay(this.chosenField);
    if (!way && !this.chosen) return;
    this.chosen = way && this.plot(way.fields);
    this.revisions.chosen += 1;
  }

  /** The same curves as those of the streams, from the first field to the last one. */
  private plot(fields: readonly number[]): Course {
    const read = (index: number): Vector => {
      const at = (fields[Math.min(fields.length - 1, Math.max(0, index))] ?? 0) * PLACE_SIZE;
      return [this.places[at] ?? 0, this.places[at + 1] ?? 0, this.places[at + 2] ?? 0];
    };
    const points: number[] = [];
    let length = 0;
    let last = read(0);
    for (let index = 0; index < fields.length; index += 1) {
      const [before, middle, after] = [read(index - 1), read(index), read(index + 1)];
      for (let part = 0; part < PARTS_OF_COURSE; part += 1) {
        const place = bend(before, middle, after, part / PARTS_OF_COURSE);
        length += Math.hypot(place[0] - last[0], place[1] - last[1], place[2] - last[2]);
        points.push(...place, length * EARTH_KILOMETRES);
        last = place;
      }
    }
    return { points: Float32Array.from(points), kilometres: length * EARTH_KILOMETRES };
  }
}

/** From the middle of one side around the corner to the middle of the other side, without a kink. */
export function bend(before: Vector, middle: Vector, after: Vector, share: number): Vector {
  const [a, b, c] = [(1 - share) ** 2 / 2, 2 * share * (1 - share), share ** 2 / 2];
  const mix = (axis: 0 | 1 | 2) => before[axis] * a + middle[axis] * (a + b + c) + after[axis] * c;
  return [mix(0), mix(1), mix(2)];
}

/** How the flat picture looks at the ball. Angles in radians, sizes in CSS pixels. */
export interface FlatView {
  readonly width: number;
  readonly height: number;
  readonly azimuth: number;
  readonly elevation: number;
}

/** Streams of about the same strength are drawn at once, because every colour costs time. */
const BANDS = 7;

const LAND = PLACES.map(({ isCoast, latitude, longitude }) => ({
  place: toDirection(longitude, latitude),
  isCoast,
}));

/** Draws the ball without a graphics card: seen from far away, and its far side is hidden. */
export function drawFlatFleet(
  context: CanvasRenderingContext2D,
  film: FleetFilm,
  { width, height, azimuth, elevation }: FlatView,
): void {
  const radius = Math.min(width, height) * 0.46;
  const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
  const [high, low] = [Math.sin(elevation), Math.cos(elevation)];
  const project = ([x, y, z]: Vector) => {
    const side = z * cos + x * sin;
    return {
      x: width / 2 + (x * cos - z * sin) * radius,
      y: height / 2 - (y * low - side * high) * radius,
      front: y * high + side * low,
    };
  };
  context.clearRect(0, 0, width, height);
  context.globalCompositeOperation = "source-over";
  const glass = context.createRadialGradient(
    width / 2 - radius * 0.35,
    height / 2 - radius * 0.4,
    radius * 0.1,
    width / 2,
    height / 2,
    radius,
  );
  glass.addColorStop(0, "#0f2744");
  glass.addColorStop(0.75, "#081528");
  glass.addColorStop(1, "#143352");
  context.fillStyle = glass;
  context.beginPath();
  context.arc(width / 2, height / 2, radius, 0, 2 * Math.PI);
  context.fill();

  context.globalCompositeOperation = "lighter";
  const scale = radius / 300;
  const readField = (field: number): Vector => {
    const at = field * PLACE_SIZE;
    return [film.places[at] ?? 0, film.places[at + 1] ?? 0, film.places[at + 2] ?? 0];
  };
  const bands = Array.from({ length: BANDS }, () => new Path2D());
  for (let index = 0; index < film.count; index += 1) {
    const [start = 0, end = 0] = film.strengths.subarray(2 * index, 2 * index + 2);
    const strength = Math.max(start, end);
    if (strength < 0.04) continue;
    const at = index * STRETCH_SIZE;
    const [a, b, c] = [0, 1, 2].map((part) => readField(film.stretches[at + part] ?? 0)) as [
      Vector,
      Vector,
      Vector,
    ];
    const [from, corner, to] = [project(bend(a, b, c, 0)), project(b), project(bend(a, b, c, 1))];
    if (corner.front < 0.02) continue;
    const band = bands[Math.min(BANDS - 1, Math.floor(strength * BANDS))];
    band?.moveTo(from.x, from.y);
    band?.quadraticCurveTo(corner.x, corner.y, to.x, to.y);
  }
  context.lineCap = "round";
  bands.forEach((band, index) => {
    const strength = (index + 0.6) / BANDS;
    context.strokeStyle = `rgb(255 180 94 / ${(film.light * (0.1 + 0.9 * strength ** 1.6)).toFixed(3)})`;
    context.lineWidth = (0.5 + 3.4 * strength ** 3) * scale;
    context.stroke(band);
  });

  for (const isCoast of [false, true]) {
    context.fillStyle = `rgb(96 208 240 / ${((isCoast ? 0.8 : 0.36) * film.light).toFixed(3)})`;
    context.beginPath();
    for (const { place, isCoast: isShore } of LAND) {
      if (isShore !== isCoast) continue;
      const { x, y, front } = project(place);
      if (front < 0) continue;
      const size = (isCoast ? 1.35 : 0.9) * scale;
      context.moveTo(x + size, y);
      context.arc(x, y, size, 0, 2 * Math.PI);
    }
    context.fill();
  }

  for (let ship = 0; ship < SHIPS; ship += 1) {
    const at = ship * SHIP_SIZE;
    const [a = 0, b = 0, c = 0, share = 0, light = 0, warmth = 0] = film.ships.subarray(
      at + 2,
      at + 8,
    );
    const { x, y, front } = project(bend(readField(a), readField(b), readField(c), share));
    if (front < 0.02) continue;
    const alpha = (light * film.light * (0.5 + 0.5 * warmth)).toFixed(3);
    context.fillStyle =
      warmth > 0.5 ? `rgb(255 226 184 / ${alpha})` : `rgb(186 206 226 / ${alpha})`;
    context.beginPath();
    context.arc(x, y, 1.5 * scale, 0, 2 * Math.PI);
    context.fill();
  }

  const drawCourse = ({ points }: Course, head: number, color: string) => {
    context.strokeStyle = color;
    context.lineWidth = 2.6 * scale;
    context.beginPath();
    let isOpen = false;
    const last = Math.floor((points.length / WAY_SIZE) * head);
    for (let index = 0; index < last; index += 1) {
      const [x = 0, y = 0, z = 0] = points.subarray(index * WAY_SIZE, index * WAY_SIZE + 3);
      const seen = project([x, y, z]);
      if (seen.front < 0) isOpen = false;
      else if (isOpen) context.lineTo(seen.x, seen.y);
      else {
        context.moveTo(seen.x, seen.y);
        isOpen = true;
      }
    }
    context.stroke();
  };
  if (film.gate > 0) {
    const canal = getSea().canal.flatMap((field) => [...readField(field), 0]);
    drawCourse(
      { points: Float32Array.from(canal), kilometres: 0 },
      film.gate,
      "rgb(190 236 255 / 90%)",
    );
  }
  if (film.led) drawCourse(film.led.course, film.led.head, "rgb(255 255 255 / 95%)");
  if (film.chosen) drawCourse(film.chosen, 1, "rgb(255 255 255 / 90%)");

  const goal = project(readField(getSea().goal));
  if (goal.front > 0) {
    context.fillStyle = "rgb(255 250 240 / 95%)";
    context.beginPath();
    context.arc(goal.x, goal.y, (3.2 + 5 * film.flash) * scale, 0, 2 * Math.PI);
    context.fill();
  }
}
