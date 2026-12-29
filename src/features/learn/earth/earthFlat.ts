import { LARGEST_GOOD_ERROR } from "../../../domain/learning/earthNet";
import type { Place } from "../../../domain/learning/places";
import type { Vector } from "../../../lib/matrix";
import type { EarthMoment, KnownDistances } from "./earthTask";

/** Seconds of the film and what it has reached then. */
type Cue = readonly [seconds: number, value: number];

/**
 * The film of a training. It shows nothing but real states, only not at the pace of the machine:
 * the first steps, when the knot bursts, are over in a moment and get more than a second.
 */
const CUES = {
  knot: [
    [0, 0],
    [0.48, 0],
    [0.6, 2.5],
    [0.8, 8],
    [1.15, 17],
    [2, 52],
    [2.9, 130],
    [3.8, 210],
    [4.6, 300],
    [5.2, 390],
    [6, 1_000],
  ],
  near: [
    [0, 0],
    [0.8, 0],
    [2.2, 60],
    [4, 400],
    [6, 1_500],
  ],
  pull: [
    [0, 0],
    [0.25, 0],
    [1.2, 60],
    [2.4, 200],
    [3.6, 400],
  ],
} as const satisfies Record<string, readonly Cue[]>;
export type Pacing = keyof typeof CUES;

/**
 * How large the picture is. The space of the machine has no unit, so this is free, and the film uses
 * it like a camera: from so far away that the knot is a single spark, right into its burst, and then
 * back while the cloud swells, so that it stays in the picture.
 */
const SIZES: readonly Cue[] = [
  [0, 0.08],
  [0.46, 0.12],
  [0.6, 0.72],
  [0.8, 1.1],
  [1.2, 1.25],
  [2.2, 1.1],
  [3, 1],
  [3.8, 0.86],
  [4.6, 1],
];

/** Runs through all cues without a jerk and never backwards, after Fritsch and Carlson. */
export function followCues(cues: readonly Cue[], seconds: number): number {
  const index = cues.findLastIndex(([at]) => at <= seconds);
  const [from, to] = [cues[index], cues[index + 1]];
  if (!from) return cues[0]?.[1] ?? 0;
  if (!to) return from[1];
  const getSlope = (a?: Cue, b?: Cue) => (a && b ? (b[1] - a[1]) / (b[0] - a[0]) : 0);
  const [before, here, after] = [
    getSlope(cues[index - 1], from),
    getSlope(from, to),
    getSlope(to, cues[index + 2]),
  ];
  const meet = (one: number, other: number) =>
    one * other > 0 ? (2 * one * other) / (one + other) : 0;
  const length = to[0] - from[0];
  const time = (seconds - from[0]) / length;
  const start = meet(before, here) * length;
  const end = meet(here, after) * length;
  const way = to[1] - from[1];
  return (
    from[1] +
    start * time +
    (3 * way - 2 * start - end) * time ** 2 +
    (start + end - 2 * way) * time ** 3
  );
}

/**
 * Numbers per place in `EarthFilm.places`: where it is, and one more. Now that is how strongly it
 * flashes, one moment ago whether it had found its place.
 */
export const PLACE_SIZE = 4;
/** Numbers per thread in `EarthFilm.threads`: its two places, its light, how far it has let go. */
export const THREAD_SIZE = 4;
/** The places now, and where they were a moment ago, for their trails. */
export const TRAIL_LENGTH = 8;
const TRAIL_STEP = 0.034;
/** So many lights show where Berlin has been on its way back, each of them a real state. */
export const PATH_LENGTH = 64;
/** They lie at least this far from each other, in radii of the Earth. */
const PATH_STEP = 0.05;

/** A thread is taut above the first error and has let go below the second. 1 is half around the Earth. */
const TAUT = 0.032;
const LOOSE = 0.03;
/** How brightly the lights shine: the first spark lights up, and its burst is a flash. */
const DAWN: readonly Cue[] = [
  [0, 0],
  [0.3, 0.7],
  [0.5, 1],
  [0.62, 2.4],
  [1.4, 1.35],
  [2.2, 1],
];
/** Seconds in which the first threads appear. */
const FIRST_THREADS = [0.9, 2] as const;
/** Seconds that a loose thread needs to run back to its end. */
const RETREAT = 0.42;
/** Seconds in which the last picture shrinks into the new knot. */
const ARRIVAL = 0.6;
/** Per second: how quickly the picture turns to where the north is above. */
const TURNING = 3;
/** Seconds until the burst is over. Only then the picture begins to turn. */
const BURST = 0.95;
const UNTURNED: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Above this error in kilometres nobody can say yet where the north is. */
const LOST = 5_000;
/** How much larger the picture of a tangle is than the ball that comes nearest to it. */
const TANGLE = 1.35;
/** Before the machine has found a size of its own. It ends at 0.8 to 1.4. */
const FIRST_RADIUS = 1.1;
/** Between these errors in kilometres the cloud becomes a ball, which the picture keeps at one size. */
const FOUND = [2_400, 700] as const;
/** Between these errors a single place has found where it belongs, and begins to shine. */
const FOUND_ALONE = [350, 2_600] as const;
/** Seconds until there is a breath of air around a ball that fits. */
const AIR_SECONDS = 0.9;
/** The last wave begins while the coasts are still closing. */
const WAVE_START = 0.92;
const WAVE_SECONDS = 1.3;
/** Until the last threads and flashes have gone out, and until the way of Berlin has. */
const AFTERGLOW = { knot: 1.2, near: 1.2, pull: 3.4 } as const;
/** Seconds in which the way of Berlin fades. */
const FORGETTING = 1.6;
/** Berlin on its way to the other side of the ball, and how high it is carried. */
const CARRY_SECONDS = 1.5;
const CARRY_HEIGHT = 0.07;
const BERLIN = 0;
const NOTHING = [new Float32Array(0), 0] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const smoothstep = (from: number, to: number, value: number) => {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
};

/** Between two turns, straightened again after Gram and Schmidt. */
function mixRotation(from: readonly number[], to: readonly number[], share: number) {
  const mixed = from.map((value, index) => mix(value, to[index] ?? 0, share));
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = mixed;
  const length = Math.hypot(a, b, c) || 1;
  const [x, y, z] = [a / length, b / length, c / length];
  const along = x * d + y * e + z * f;
  const [p, q, r] = [d - along * x, e - along * y, f - along * z];
  const height = Math.hypot(p, q, r) || 1;
  const [u, v, w] = [p / height, q / height, r / height];
  return [x, y, z, u, v, w, y * w - z * v, z * u - x * w, x * v - y * u];
}

/** What a new training brings along. */
export interface EarthRun {
  /** The distances that become threads. */
  readonly known: KnownDistances;
  readonly pacing: Pacing;
  /** A flat map becomes a sheet, and a sheet has no air around it. */
  readonly isBall: boolean;
}

/** Berlin on its way over the ball. */
interface Carry {
  readonly from: Vector;
  readonly onEnd: (position: Vector) => void;
  seconds: number;
}

/** Two real states, and how far the film is between them. */
interface Span {
  readonly from: EarthMoment;
  readonly to: EarthMoment;
  readonly share: number;
  /**
   * What these two and the states beside them count for a smooth curve, although they lie at different
   * distances from each other.
   */
  readonly parts: readonly (readonly [state: EarthMoment, weight: number])[];
}

/** Where the ball or the cloud lies in the space of the machine, and what 1 in the picture is there. */
interface Frame {
  readonly centre: Vector;
  readonly radius: number;
}

/**
 * Everything about the film that has nothing to do with drawing. The solid picture and the flat one
 * both ask it what to show. In the picture 1 is a radius of the Earth, and the north is above.
 */
export class EarthFilm {
  /** How many places there are. */
  readonly count: number;
  /** The places now, then `TRAIL_LENGTH` times where they were a little earlier. */
  readonly places: Float32Array;
  /** The threads of the run. */
  threads = new Float32Array(0);
  /** What the light of all places is multiplied by while the film begins. */
  dawn = 1;
  /** 0 to 1: whether there is a ball, with a near side, a far side and a little air around it. */
  body = 0;
  /** How far the places lie from the middle, on average. 1 for a ball. */
  spread = 0;
  /** 0 to 1 while the last wave of light runs over a finished Earth, then 1. */
  wave = 1;
  /** Counts up whenever `places` or `threads` have changed. */
  revision = 0;

  private moments: EarthMoment[] = [];
  private cues: readonly Cue[] = CUES.knot;
  private seconds = 0;
  /** The step that stands still in the picture. `null` as soon as anything else happens. */
  private settledAt: number | null = null;
  private isBall = true;
  private rest = 0;
  private pacing: Pacing = "knot";

  /** Row by row. Of the space of the machine, seen from the picture. */
  private rotation = UNTURNED;
  private now: Frame = { centre: [0, 0, 0], radius: FIRST_RADIUS };
  /** What the cloud is measured by before it is a ball. */
  private yardstick = FIRST_RADIUS;

  /** The last picture before this run, and how much of the way from there is done. */
  private origin: Float32Array | null = null;
  private arrival = 1;

  /** Berlin in a hand, or on its own way to the other side. */
  private held: Vector | null = null;
  private carry: Carry | null = null;
  /** What the threads of Berlin should measure, while nobody asks the machine. */
  private lengths: Float32Array = new Float32Array(0);

  constructor(count: number) {
    this.count = count;
    this.places = new Float32Array((count * (TRAIL_LENGTH + 1) + PATH_LENGTH) * PLACE_SIZE);
  }

  get isEmpty(): boolean {
    return this.moments.length === 0;
  }

  /** The step of the training in the picture. Between two real states the way is made up. */
  get step(): number {
    return (this.moments[0]?.step ?? 0) + followCues(this.cues, this.seconds);
  }

  /** Whether the film has reached the end of its run. Then nothing of the machine moves any more. */
  get isOver(): boolean {
    return this.seconds >= this.length;
  }

  get isMoving(): boolean {
    if (this.isEmpty) return false;
    return !this.isOver || this.arrival < 1 || this.wave < 1 || this.rest > 0 || !!this.held;
  }

  /** Whether Berlin travels by itself, without a hand. */
  get isCarrying(): boolean {
    return this.carry !== null;
  }

  /** Whether the run only brings Berlin back. The other places hardly move then. */
  get isReturn(): boolean {
    return this.pacing === "pull";
  }

  /** Whether the machine has got to the end of this run. The film may still be on its way there. */
  get isComplete(): boolean {
    const [first, newest] = [this.moments[0], this.moments.at(-1)];
    return !!first && !!newest && newest.step - first.step >= (this.cues.at(-1)?.[1] ?? 0);
  }

  /** Where the run began and what the machine has found last, whatever the picture shows. */
  get ends(): readonly [first: EarthMoment, newest: EarthMoment] | null {
    const [first, newest] = [this.moments[0], this.moments.at(-1)];
    return first && newest ? [first, newest] : null;
  }

  /** The last real state that the film has reached. */
  get moment(): EarthMoment | null {
    const { step } = this;
    return this.moments.findLast((moment) => moment.step <= step + 1e-6) ?? null;
  }

  begin({ known, pacing, isBall }: EarthRun): void {
    // Bringing Berlin back begins with the picture that is there. Everything else begins anew.
    this.arrival = this.isEmpty || pacing === "pull" ? 1 : 0;
    if (this.arrival < 1) this.origin = this.places.slice(0, this.count * PLACE_SIZE);
    this.moments = [];
    this.settledAt = null;
    this.cues = CUES[pacing];
    this.pacing = pacing;
    this.seconds = 0;
    this.isBall = isBall;
    this.wave = pacing === "pull" ? 1 : 0;
    this.rest = AFTERGLOW[pacing];
    this.held = null;
    this.carry = null;
    this.setThreads(known);
  }

  add(moments: readonly EarthMoment[]): void {
    this.settledAt = null;
    this.moments.push(...moments);
  }

  /** Lets time pass. Waits where the machine has not got any further yet. */
  advance(seconds: number): void {
    const [first, newest] = [this.moments[0], this.moments.at(-1)];
    if (!first || !newest || !this.isMoving) return;
    const next = Math.min(this.seconds + seconds, this.length);
    // Close to the end the last digits of the curve may lie a little above it.
    const isKnown = followCues(this.cues, next) <= newest.step - first.step + 1e-6;
    // The last picture falls into one spark, and only then the next film begins.
    if (this.arrival < 1) this.arrival = Math.min(1, this.arrival + seconds / ARRIVAL);
    else if (isKnown) this.seconds = next;
    this.moveBerlin(seconds);
    if (this.isOver) this.rest = Math.max(0, this.rest - seconds);
    this.update(seconds);
    // Only a ball has something to celebrate.
    if (this.body > 0.9 && this.seconds >= this.length * WAVE_START) {
      this.wave = Math.min(1, this.wave + seconds / WAVE_SECONDS);
    } else if (this.isOver) {
      this.wave = 1;
    }
  }

  /** A picture of its own that stands still at one step of the same run. */
  copyAt(step: number): EarthFilm {
    const copy = new EarthFilm(this.count);
    copy.moments = this.moments;
    copy.cues = this.cues;
    copy.pacing = this.pacing;
    copy.isBall = this.isBall;
    copy.jumpTo(step);
    return copy;
  }

  /** For people who want no motion: only the beginning, and then at once the end. */
  settle(): void {
    if (this.carry) this.moveBerlin(Infinity);
    if (this.held) this.update(Infinity);
    else this.jumpTo(this.isComplete ? Infinity : 0);
  }

  /** Shows a step at once. Counts from the beginning of the run. */
  jumpTo(step: number): void {
    if (this.isEmpty) return;
    if (step === this.settledAt) return;
    let [low, high] = [0, this.length];
    for (let round = 0; round < 30; round += 1) {
      const middle = (low + high) / 2;
      if (followCues(this.cues, middle) < step) low = middle;
      else high = middle;
    }
    this.seconds = high;
    this.arrival = 1;
    this.wave = 1;
    this.rest = 0;
    this.update(Infinity);
    this.settledAt = step;
  }

  /** Takes Berlin out of its place and shows all of its threads. */
  hold(position: Vector, known: KnownDistances): void {
    if (!this.held) this.setThreads(known);
    this.held = position;
    this.update(0);
  }

  /** Lets Berlin travel to the other side of the ball by itself, over the south. */
  carryBerlin(known: KnownDistances, onEnd: Carry["onEnd"]): void {
    const [x = 0, y = 0, z = 0] = this.places;
    const length = Math.hypot(x, y, z) || 1;
    this.carry = { from: [x / length, y / length, z / length], onEnd, seconds: 0 };
    this.hold([x, y, z], known);
  }

  /** Puts Berlin back where the machine has it. */
  letGo(): void {
    this.held = null;
    this.setThreads({ threads: new Uint16Array(0), lengths: new Float32Array(0) });
    this.update(0);
  }

  /** From the space of the machine into the picture. */
  private toPicture(place: Float32Array): Vector {
    const { rotation } = this;
    const { centre, radius } = this.now;
    const way = [0, 1, 2].map((axis) => ((place[axis] ?? 0) - (centre[axis] ?? 0)) / radius);
    const turn = (row: 0 | 1 | 2) =>
      way.reduce((sum, value, axis) => sum + (rotation[3 * row + axis] ?? 0) * value, 0);
    return [turn(0), turn(1), turn(2)];
  }

  /** From the picture into the space of the machine. */
  toMachine([x, y, z]: Vector): Vector {
    const { rotation } = this;
    const { centre, radius } = this.now;
    const turn = (axis: 0 | 1 | 2) =>
      centre[axis] +
      radius *
        ((rotation[axis] ?? 0) * x + (rotation[3 + axis] ?? 0) * y + (rotation[6 + axis] ?? 0) * z);
    return [turn(0), turn(1), turn(2)];
  }

  private get length(): number {
    return this.cues.at(-1)?.[0] ?? 0;
  }

  private setThreads({ threads, lengths }: KnownDistances): void {
    this.lengths = lengths;
    this.threads = new Float32Array((threads.length / 2) * THREAD_SIZE);
    threads.forEach((place, index) => {
      this.threads[(index >> 1) * THREAD_SIZE + (index & 1)] = place;
    });
  }

  private moveBerlin(seconds: number): void {
    const { carry } = this;
    if (!carry) return;
    carry.seconds += seconds;
    const share = smoothstep(0, CARRY_SECONDS, carry.seconds);
    const [x, y, z] = carry.from;
    // At right angles to Berlin, on the way to the south pole.
    const flat = Math.hypot(x, z) || 1;
    const south: Vector = [(y * x) / flat, -flat, (y * z) / flat];
    const [across, along] = [Math.sin(share * Math.PI), Math.cos(share * Math.PI)];
    const height = 1 + CARRY_HEIGHT * across;
    const position: Vector = [
      (x * along + south[0] * across) * height,
      (y * along + south[1] * across) * height,
      (z * along + south[2] * across) * height,
    ];
    this.held = position;
    if (share < 1) return;
    this.carry = null;
    carry.onEnd(position);
  }

  private update(seconds: number): void {
    this.revision += 1;
    this.settledAt = null;
    this.follow(seconds);
    for (let layer = 0; layer <= TRAIL_LENGTH; layer += 1) {
      this.place(Math.max(0, this.seconds - layer * TRAIL_STEP), layer);
    }
    const { places, held } = this;
    if (held) {
      for (let layer = TRAIL_LENGTH; layer > 0; layer -= 1) {
        const at = (layer * this.count + BERLIN) * PLACE_SIZE;
        places.copyWithin(at, BERLIN * PLACE_SIZE, BERLIN * PLACE_SIZE + 3);
      }
      places.set(held, BERLIN * PLACE_SIZE);
    }
    let sum = 0;
    const fade = Math.exp(-5 * seconds);
    for (let at = 0; at < this.count * PLACE_SIZE; at += PLACE_SIZE) {
      sum += Math.hypot(places[at] ?? 0, places[at + 1] ?? 0, places[at + 2] ?? 0);
      places[at + 3] = (places[at + 3] ?? 0) * fade;
    }
    this.spread = sum / this.count;
    this.lightUp();
    this.updateThreads(seconds);
  }

  /** Works out which places are right by now, and where Berlin has been on its way. */
  private lightUp(): void {
    const span = this.findSpan(this.seconds);
    if (!span) return;
    const { from, to, share } = span;
    const { count, places } = this;
    for (let place = 0; place < count; place += 1) {
      const error = mix(from.errors[place] ?? 0, to.errors[place] ?? 0, share);
      places[(count + place) * PLACE_SIZE + 3] = 1 - smoothstep(...FOUND_ALONE, error);
    }
    this.lightPath();
  }

  /** A string of lights from where Berlin was let go, so that everybody can follow it home. */
  private lightPath(): void {
    const { count, held, moments, pacing, places, rest } = this;
    const path = places.subarray(count * (TRAIL_LENGTH + 1) * PLACE_SIZE);
    path.fill(0);
    const isAway = pacing === "pull" || held !== null;
    if (!isAway) return;
    // Berlin itself stays warm until it has been at home for a while.
    const warmth = held ? 1 : clamp((rest - FORGETTING) / FORGETTING);
    places[BERLIN * PLACE_SIZE + 3] = Math.max(places[BERLIN * PLACE_SIZE + 3] ?? 0, warmth);
    if (held) return;
    const light = clamp(rest / FORGETTING);
    const [x = 0, y = 0, z = 0] = places;
    let last: Vector | null = null;
    let target = 0;
    for (const { step, positions } of moments) {
      if (step > this.step || target >= path.length) return;
      const place = this.toPicture(positions.subarray(BERLIN * 3, BERLIN * 3 + 3));
      const isNear = (other: Vector | null) =>
        other !== null &&
        Math.hypot(place[0] - other[0], place[1] - other[1], place[2] - other[2]) < PATH_STEP;
      if (isNear(last) || isNear([x, y, z])) continue;
      path.set([...place, light], target);
      target += PLACE_SIZE;
      last = place;
    }
  }

  /** The two real states around a moment of the film, and their neighbours. */
  private findSpan(seconds: number): Span | null {
    const { moments } = this;
    const at = (moments[0]?.step ?? 0) + followCues(this.cues, seconds);
    const last = moments.findLastIndex((moment) => moment.step <= at + 1e-6);
    const index = Math.max(0, Math.min(last, moments.length - 2));
    const from = moments[index];
    if (!from) return null;
    const to = moments[index + 1] ?? from;
    const before = moments[index - 1] ?? from;
    const after = moments[index + 2] ?? to;
    const length = to.step - from.step;
    const share = length > 0 ? clamp((at - from.step) / length) : 0;
    const enter = (length * share * (1 - share) ** 2) / Math.max(1, to.step - before.step);
    const leave = (length * share ** 2 * (1 - share)) / Math.max(1, after.step - from.step);
    const way = share * share * (3 - 2 * share);
    return {
      from,
      to,
      share,
      parts: [
        [before, -enter],
        [from, 1 - way + leave],
        [to, way + enter],
        [after, -leave],
      ],
    };
  }

  /** As soon as there is a ball, the picture keeps it in the middle and at one size. */
  private frame({ from, to, share, parts }: Span, seconds: number): Frame {
    const blend = (read: (state: EarthMoment) => number) =>
      parts.reduce((sum, [state, weight]) => sum + read(state) * weight, 0);
    const isFound = smoothstep(...FOUND, mix(from.median, to.median, share));
    const radius = mix(
      this.yardstick,
      blend((state) => state.radius),
      isFound,
    );
    return {
      centre: [
        blend(({ centre }) => centre[0]),
        blend(({ centre }) => centre[1]),
        blend(({ centre }) => centre[2]),
      ],
      radius: radius / (this.pacing === "knot" ? followCues(SIZES, seconds) : 1),
    };
  }

  /** The machine is ahead of the film, so the picture knows early where the north will be. */
  private follow(seconds: number): void {
    const newest = this.moments.at(-1);
    const span = this.findSpan(this.seconds);
    if (!newest || !span) return;
    const { from, to, share } = span;
    const median = mix(from.median, to.median, share);
    const isKnot = this.pacing === "knot";
    // In a single spark nobody sees that it is turned back.
    if (isKnot && this.arrival >= 1 && this.seconds < BURST / 2) this.rotation = UNTURNED;
    if (newest.median < LOST) {
      const turning = 1 - Math.exp(-TURNING * seconds);
      // The burst looks the same on every device, however far the machine has come by then.
      if (!isKnot || this.seconds > BURST) {
        this.rotation = mixRotation(this.rotation, newest.rotation, turning);
      }
      this.yardstick = mix(this.yardstick, newest.radius, turning);
    } else if (this.isComplete) {
      // A tangle has no size of its own, but all of it has to be in the picture.
      const turning = 1 - Math.exp(-TURNING * seconds);
      this.yardstick = mix(this.yardstick, newest.radius * TANGLE, turning);
    }
    this.now = this.frame(span, this.seconds);
    this.dawn = isKnot ? followCues(DAWN, this.seconds) : 1;
    const step = seconds / AIR_SECONDS;
    const hasAir = this.isBall && median < LARGEST_GOOD_ERROR;
    this.body = clamp(this.body + (hasAir ? step : -2 * step));
  }

  /** Works out all places at a moment of the film, for one layer of the trails. */
  private place(seconds: number, layer: number): void {
    const span = this.findSpan(seconds);
    if (!span) return;
    const { places, rotation, origin, count } = this;
    const { centre, radius } = this.frame(span, seconds);
    const [[a, p] = NOTHING, [b, q] = NOTHING, [c, r] = NOTHING, [d, s] = NOTHING] = span.parts.map(
      ([{ positions }, weight]) => [positions, weight] as const,
    );
    const arrival = smoothstep(0, 1, this.arrival);
    const isArriving = origin !== null && arrival < 1;
    const [r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0, r8 = 0] = rotation;
    let target = layer * count * PLACE_SIZE;
    const find = (index: number, middle: number) =>
      ((a[index] ?? 0) * p +
        (b[index] ?? 0) * q +
        (c[index] ?? 0) * r +
        (d[index] ?? 0) * s -
        middle) /
      radius;
    for (let place = 0; place < count; place += 1) {
      const x = find(3 * place, centre[0]);
      const y = find(3 * place + 1, centre[1]);
      const z = find(3 * place + 2, centre[2]);
      let right = r0 * x + r1 * y + r2 * z;
      let up = r3 * x + r4 * y + r5 * z;
      let near = r6 * x + r7 * y + r8 * z;
      if (isArriving) {
        right = mix(origin[place * PLACE_SIZE] ?? 0, right, arrival);
        up = mix(origin[place * PLACE_SIZE + 1] ?? 0, up, arrival);
        near = mix(origin[place * PLACE_SIZE + 2] ?? 0, near, arrival);
      }
      places[target] = right;
      places[target + 1] = up;
      places[target + 2] = near;
      target += PLACE_SIZE;
    }
  }

  /**
   * A thread shines as long as its distance is wrong. Once it fits, it lets go. When the Earth is
   * found the learning is over, and nobody pulls at the last ones any more.
   */
  private updateThreads(seconds: number): void {
    const { threads, places, lengths, held } = this;
    const span = this.findSpan(this.seconds);
    if (!span) return;
    const { from, to, share } = span;
    // First the burst belongs to the lights alone.
    const begun = this.pacing === "knot" ? smoothstep(...FIRST_THREADS, this.seconds) : 1;
    const isDone = this.isOver && !held && from.median < LARGEST_GOOD_ERROR;
    const read = (place: number): Vector => {
      const [x = 0, y = 0, z = 0] = places.subarray(place * PLACE_SIZE, place * PLACE_SIZE + 3);
      return [x, y, z];
    };
    for (let thread = 0; thread < lengths.length; thread += 1) {
      const at = thread * THREAD_SIZE;
      const [one = 0, other = 0, light = 0, retreat = 0] = threads.subarray(at, at + 4);
      const strain = Math.abs(
        // While a hand holds Berlin, nobody asks the machine.
        held
          ? readAngle(read(one), read(other)) - (lengths[thread] ?? 0)
          : mix(from.strains[thread] ?? 0, to.strains[thread] ?? 0, share),
      );
      if (strain > TAUT && !isDone) {
        threads[at + 2] = mix(light, Math.min(1, strain * 4) * begun, 1 - Math.exp(-9 * seconds));
        threads[at + 3] = 0;
      } else if (light > 0 && (retreat > 0 || strain < LOOSE || isDone)) {
        const way = retreat + seconds / RETREAT;
        threads[at + 3] = Math.min(1, way);
        if (way < 1) continue;
        threads[at + 2] = 0;
        threads[at + 3] = 0;
        // The place at its end lights up once more.
        if (seconds < 1) places[other * PLACE_SIZE + 3] = 1;
      }
    }
  }
}

/** Between two places as seen from the middle, 1 is half a turn. */
function readAngle(a: Vector, b: Vector): number {
  const size = Math.hypot(...a) * Math.hypot(...b) || 1;
  const cosine = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / size;
  return Math.acos(Math.min(1, Math.max(-1, cosine))) / Math.PI;
}

/** Where a flat picture is looked at from, in radians. */
export interface FlatView {
  /** In CSS pixels. The drawing has to be scaled for finer screens before. */
  readonly width: number;
  readonly height: number;
  readonly azimuth: number;
  readonly elevation: number;
  /** A place with a ring around it, or -1. */
  readonly marked: number;
}

/** Radii of the Earth from the middle, and how large one is in a picture that is 1 high. */
const FLAT_DISTANCE = 4.2;
const FLAT_SIZE = 0.41;
/** Below this width no eye could tell the lights apart. */
const SPARK = 0.03;
/** So many strengths of light are told apart. All lights of one strength are drawn at once. */
const SHADES = 12;

const COOL = "96, 208, 240";
const WARM = "255, 180, 94";
const WHITE = "226, 246, 255";

/**
 * The same states without a graphics card: every place is a small disc with a halo, and what lies on
 * the far side of the ball shimmers through between the others.
 */
export function drawFlatEarth(
  context: CanvasRenderingContext2D,
  {
    count,
    places,
    threads,
    body,
    spread,
  }: Pick<EarthFilm, "count" | "places" | "threads" | "body" | "spread">,
  list: readonly Place[],
  { width, height, azimuth, elevation, marked }: FlatView,
): void {
  const size = Math.min(width, height) * FLAT_SIZE;
  const [sinA, cosA] = [Math.sin(azimuth), Math.cos(azimuth)];
  const [sinE, cosE] = [Math.sin(elevation), Math.cos(elevation)];
  /** Pixels from the left and from above, then how near a place is. */
  const read = (place: number): Vector => {
    const [x = 0, y = 0, z = 0] = places.subarray(place * PLACE_SIZE, place * PLACE_SIZE + 3);
    const forward = x * sinA + z * cosA;
    const near = forward * cosE + y * sinE;
    const scale = (size * FLAT_DISTANCE) / Math.max(0.5, FLAT_DISTANCE - near);
    return [
      width / 2 + (x * cosA - z * sinA) * scale,
      height / 2 - (y * cosE - forward * sinE) * scale,
      near,
    ];
  };
  context.clearRect(0, 0, width, height);

  if (body > 0) {
    const [x, y, radius] = [width / 2, height / 2, size * 1.03];
    const air = context.createRadialGradient(x, y, radius * 0.9, x, y, radius * 1.12);
    air.addColorStop(0, `rgba(${COOL}, 0)`);
    air.addColorStop(0.45, `rgba(${COOL}, ${0.05 * body})`);
    air.addColorStop(1, `rgba(${COOL}, 0)`);
    context.fillStyle = air;
    context.beginPath();
    context.arc(x, y, radius * 1.12, 0, 2 * Math.PI);
    context.fill();
  }

  context.lineWidth = 0.6;
  context.strokeStyle = `rgba(${WARM}, 0.2)`;
  context.beginPath();
  for (let at = 0; at < threads.length; at += THREAD_SIZE) {
    const [one = 0, other = 0, light = 0, gone = 0] = threads.subarray(at, at + THREAD_SIZE);
    if (light < 0.05) continue;
    const [from, to] = [read(one), read(other)];
    context.moveTo(mix(from[0], to[0], gone), mix(from[1], to[1], gone));
    context.lineTo(to[0], to[1]);
  }
  context.stroke();

  const discs = Array.from({ length: SHADES + 1 }, () => new Path2D());
  // Two for each, one inside the other, so that they fade towards their edge.
  const halos = Array.from({ length: SHADES + 1 }, () => [new Path2D(), new Path2D()] as const);
  const [cores, trail] = [new Path2D(), new Path2D()];
  const add = (path: Path2D | undefined, x: number, y: number, radius: number) => {
    path?.moveTo(x + radius, y);
    path?.arc(x, y, radius, 0, 2 * Math.PI);
  };
  const addHalo = (shade: number, x: number, y: number, radius: number) => {
    halos[shade]?.forEach((path, index) => {
      add(path, x, y, radius * (index === 0 ? 1 : 0.62));
    });
  };
  list.forEach(({ isCoast, name }, place) => {
    const [x, y, near] = read(place);
    // On a ball the far side is much weaker, in a cloud it is only a little.
    const ball = mix(0.14, 1, smoothstep(-0.05, 0.45, near));
    const clear = mix(clamp(0.7 + 0.4 * near), ball, body);
    const isBright = isCoast || name !== undefined;
    const shade = Math.round(clear * (isBright ? 1 : 0.75) * SHADES);
    const radius = Math.max(0.55, size * (isBright ? 0.0076 : 0.005) * (0.6 + 0.4 * clear));
    add(discs[shade], x, y, name ? radius * 1.5 : radius);
    if (isBright) addHalo(shade, x, y, radius * 3);
    if (isBright && clear > 0.5) add(cores, x, y, radius * (name ? 1.2 : 0.6));
  });
  // In the beginning all of them are one spark.
  if (spread < SPARK) {
    addHalo(SHADES, width / 2, height / 2, size * 0.09);
    add(cores, width / 2, height / 2, size * 0.03);
  }
  for (let place = list.length; place < list.length + PATH_LENGTH; place += 1) {
    const at = place + TRAIL_LENGTH * count;
    if ((places[at * PLACE_SIZE + 3] ?? 0) < 0.05) continue;
    const [x, y] = read(at);
    add(trail, x, y, Math.max(0.8, size * 0.006));
  }
  halos.forEach((paths, shade) => {
    context.fillStyle = `rgba(${COOL}, ${(0.13 * shade) / SHADES})`;
    for (const path of paths) context.fill(path);
  });
  discs.forEach((path, shade) => {
    context.fillStyle = `rgba(${COOL}, ${shade / SHADES})`;
    context.fill(path);
  });
  context.fillStyle = `rgb(${WHITE})`;
  context.fill(cores);
  context.fillStyle = `rgb(${WARM})`;
  context.fill(trail);

  if (marked < 0) return;
  const [x, y] = read(marked);
  context.lineWidth = 2;
  context.strokeStyle = `rgb(${WARM})`;
  context.beginPath();
  context.arc(x, y, 11, 0, 2 * Math.PI);
  context.stroke();
}
