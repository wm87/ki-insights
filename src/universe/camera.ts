import { decadesToMetres } from "../domain/scale";
import { combine, lookAlong, move, perspective, type Vector } from "../lib/matrix";
import type { Sight } from "./layer";

/** Where the camera is and what it looks at. It never rolls, so this is all there is to say. */
export interface CameraState {
  /** Distance to the target in powers of ten above one millimetre, as everywhere in the app. */
  readonly decades: number;
  /** Radians. 0 is in the south, where Milli looks to, a quarter turn is in the east. */
  readonly azimuth: number;
  /** Radians above the horizon of the table. */
  readonly elevation: number;
  /** 1 is the true space, see `WorldView`. */
  readonly fold: number;
  /** In metres from O. */
  readonly target: Vector;
}

/** The part of the page that the camera fills, in CSS pixels. `FilmFormat` fits. */
export interface CameraScreen {
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
}

/** Where the target appears in the picture, as shares of the width and of the height from above. */
export type Centre = readonly [x: number, y: number];

/** The angle of the lens over the shorter side of the picture. */
export const LENS_ANGLE = (36 * Math.PI) / 180;

/** Beside the text on a large screen, above it on a small one. As in the flat film. */
export function getStoryCentre(width: number, height: number): Centre {
  if (width >= 768) return [0.685, 0.405];
  // The text takes about the same height on every phone and tablet.
  const free = Math.max(height * 0.3, height - (width < 576 ? 510 : 460));
  return [0.5, height > 0 ? (32 + free / 2) / height : 0.5];
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * What the camera sees. The shape of the screen only decides how much of it fits into the picture
 * and where the target is, never what stands in front of what: the lens shifts, the camera stays.
 */
export function createSight(
  { decades, azimuth, elevation, target }: CameraState,
  { width, height, ratio }: CameraScreen,
  [centreX, centreY]: Centre = [0.5, 0.5],
): Sight {
  const [sinA, cosA] = [Math.sin(azimuth), Math.cos(azimuth)];
  const [sinE, cosE] = [Math.sin(elevation), Math.cos(elevation)];
  const right: Vector = [cosA, 0, -sinA];
  const up: Vector = [-sinE * sinA, cosE, -sinE * cosA];
  const forward: Vector = [-cosE * sinA, -sinE, -cosE * cosA];
  const away = decadesToMetres(decades);
  const eye: Vector = [
    target[0] - forward[0] * away,
    target[1] - forward[1] * away,
    target[2] - forward[2] * away,
  ];
  const focal = Math.min(width, height) / 2 / Math.tan(LENS_ANGLE / 2);
  /** Half the picture at a depth of 1. */
  const [across, upwards] = [width / 2 / focal, height / 2 / focal];
  const [shiftX, shiftY] = [centreX * 2 - 1, 1 - centreY * 2];
  const see = (place: Vector): Vector => {
    // Subtracted with all digits. On the graphics card little would be left of a small difference.
    const way: Vector = [place[0] - eye[0], place[1] - eye[1], place[2] - eye[2]];
    return [dot(way, right), dot(way, up), dot(way, forward)];
  };

  return {
    width,
    height,
    ratio,
    eye,
    distance: Math.hypot(...eye),
    right,
    up,
    forward,
    focal,
    rays: Float32Array.from([
      ...right.map((value) => value * across),
      ...up.map((value) => value * upwards),
      ...forward.map(
        (value, axis) =>
          value - (right[axis] ?? 0) * across * shiftX - (up[axis] ?? 0) * upwards * shiftY,
      ),
    ]),
    getMatrix: (unit, near, far, origin = [0, 0, 0]) => {
      const [x, y, depth] = see(origin);
      return combine(
        perspective(2 * Math.atan(upwards), across / upwards, near, far, shiftX, shiftY),
        move(x / unit, y / unit, -depth / unit),
        lookAlong(right, up, forward),
      );
    },
    project: (place) => {
      const [x, y, depth] = see(place);
      if (!(depth > 0)) return null;
      return {
        x: width * centreX + (x / depth) * focal,
        y: height * centreY - (y / depth) * focal,
        depth,
      };
    },
  };
}

/** How quickly a swing comes to rest, as with the globe of cables. Zooming stops sooner. */
const FRICTION = 1.9;
const ZOOM_FRICTION = 6;
/** How closely the picture follows a hand or a wheel. */
const FOLLOWING = 16;
/** A hand that is this far ahead waits for the picture. This also limits how fast it can swing. */
const LONGEST_LEAD = 1.2;
/** Below that a motion cannot be seen: powers of ten, radians, or shares of the distance. */
const STILL = 5e-4;

/** How far a hand can move the camera. Films and flights go wherever they want. */
export interface CameraLimits {
  readonly decades: readonly [low: number, high: number];
  readonly elevation: readonly [low: number, high: number];
}

const LIMITS: CameraLimits = { decades: [0.3, 20], elevation: [0.05, 1.5] };

/** A value that has a speed. With a goal it is pulled there, without one it glides to a halt. */
interface Axis {
  value: number;
  speed: number;
  goal: number | null;
  readonly friction: number;
  readonly limits?: readonly [low: number, high: number];
}

const createAxis = (value: number, friction: number, limits?: Axis["limits"]): Axis => ({
  value,
  speed: 0,
  goal: value,
  friction,
  ...(limits && { limits }),
});

const clamp = (value: number, [low, high]: readonly [number, number]) =>
  Math.min(high, Math.max(low, value));

/** Like a door with a good closer: as quick as possible without going too far. */
function pull(axis: Axis, goal: number, seconds: number): void {
  const gap = axis.value - goal;
  const push = axis.speed + FOLLOWING * gap;
  const rest = Math.exp(-FOLLOWING * seconds);
  axis.value = goal + (gap + push * seconds) * rest;
  axis.speed = (axis.speed - FOLLOWING * push * seconds) * rest;
}

function glide(axis: Axis, seconds: number): void {
  const rest = Math.exp(-axis.friction * seconds);
  axis.value += (axis.speed * (1 - rest)) / axis.friction;
  axis.speed *= rest;
}

/**
 * Three curves over the time of a flight from 0 to 1. `getShare` leads from 0 to 1, starts and ends
 * without speed. `getCarry` adds the speed from before the flight and loses it on the way.
 */
const getShare = (time: number) => time ** 3 * (10 - 15 * time + 6 * time * time);
const getSharePace = (time: number) => 30 * time * time * (1 - time) ** 2;
const getCarry = (time: number) => time - time ** 3 * (6 - 8 * time + 3 * time * time);
const getCarryPace = (time: number) => 1 - time * time * (18 - 32 * time + 15 * time * time);

interface Leg {
  readonly axis: Axis;
  readonly from: number;
  readonly to: number;
  readonly speed: number;
}

interface Flight {
  /** The powers of ten come first. */
  readonly legs: readonly [Leg, ...Leg[]];
  /** The three numbers of the target. They share a curve that depends on the zoom. */
  readonly targetLegs: readonly Leg[];
  /** Natural logarithm of how many times farther away the flight ends. */
  readonly growth: number;
  readonly duration: number;
  seconds: number;
}

/**
 * How the camera moves, for the film as well as for a hand. Whatever happens, neither the place nor
 * the speed ever jumps: a film that is interrupted runs out softly, a hand takes over a flight on
 * the way, and a flight starts with the speed that is there. Knows no screen and no clock.
 */
export class CameraMotion {
  private readonly decades: Axis;
  private readonly azimuth: Axis;
  private readonly elevation: Axis;
  private readonly fold: Axis;
  private readonly target: readonly [Axis, Axis, Axis];
  private flight: Flight | null = null;

  constructor(start: CameraState, limits: Partial<CameraLimits> = {}) {
    const { decades, elevation } = { ...LIMITS, ...limits };
    this.decades = createAxis(start.decades, ZOOM_FRICTION, decades);
    this.azimuth = createAxis(start.azimuth, FRICTION);
    this.elevation = createAxis(start.elevation, FRICTION, elevation);
    this.fold = createAxis(start.fold, ZOOM_FRICTION);
    const [x, y, z] = start.target;
    this.target = [
      createAxis(x, ZOOM_FRICTION),
      createAxis(y, ZOOM_FRICTION),
      createAxis(z, ZOOM_FRICTION),
    ];
  }

  get state(): CameraState {
    const [x, y, z] = this.target;
    return {
      decades: this.decades.value,
      azimuth: this.azimuth.value,
      elevation: this.elevation.value,
      fold: this.fold.value,
      target: [x.value, y.value, z.value],
    };
  }

  /** Whether the next `step` changes something that can be seen. */
  get isMoving(): boolean {
    if (this.flight) return true;
    const isMoving = ({ value, speed, goal }: Axis, unit: number) =>
      Math.abs(speed) > STILL * unit || Math.abs((goal ?? value) - value) > STILL * unit;
    const distance = decadesToMetres(this.decades.value);
    return (
      this.simpleAxes.some((axis) => isMoving(axis, 1)) ||
      this.target.some((axis) => isMoving(axis, distance))
    );
  }

  /** For a cut, or after a click on the time control: there at once and at rest. */
  jumpTo(state: CameraState): void {
    this.flight = null;
    this.assign(state, () => 0);
  }

  /**
   * For a film that says itself where the camera is, once per picture. `seconds` have passed since
   * the last one. As soon as it stops calling and `step` is called instead, the motion runs out.
   */
  follow(state: CameraState, seconds: number): void {
    this.flight = null;
    this.assign(state, (from, to) => (seconds > 0 ? (to - from) / seconds : 0));
    for (const axis of [...this.simpleAxes, ...this.target]) axis.goal = null;
  }

  /** Flies there and arrives without speed. What is left out stays as it is. */
  flyTo(goal: Partial<CameraState>, duration?: number): void {
    const from = this.state;
    const to = { ...from, ...goal };
    // The short way round.
    const turn = Math.PI * 2;
    const angle = to.azimuth - from.azimuth;
    const azimuth = from.azimuth + angle - Math.round(angle / turn) * turn;
    const createLeg = (axis: Axis, end: number): Leg => ({
      axis,
      from: axis.value,
      to: end,
      speed: axis.speed,
    });
    const [x, y, z] = this.target;
    this.flight = {
      legs: [
        createLeg(this.decades, to.decades),
        createLeg(this.azimuth, azimuth),
        createLeg(this.elevation, to.elevation),
        createLeg(this.fold, to.fold),
      ],
      targetLegs: [
        createLeg(x, to.target[0]),
        createLeg(y, to.target[1]),
        createLeg(z, to.target[2]),
      ],
      growth: (to.decades - from.decades) * Math.LN10,
      duration: Math.max(
        1e-3,
        duration ??
          0.7 +
            0.25 * Math.abs(to.decades - from.decades) +
            Math.hypot(azimuth - from.azimuth, to.elevation - from.elevation) / 2.6,
      ),
      seconds: 0,
    };
  }

  /** A hand takes hold: whatever is going on comes to rest right here. */
  grab(): void {
    this.flight = null;
    for (const axis of [...this.simpleAxes, ...this.target]) axis.goal = axis.value;
  }

  /** Turns the camera around its target, in radians. After `grab` for a hand, or alone for a key. */
  turn(azimuth: number, elevation: number): void {
    if (this.flight) this.grab();
    for (const [axis, angle] of [
      [this.azimuth, azimuth],
      [this.elevation, elevation],
    ] as const) {
      const goal = (axis.goal ?? axis.value) + angle;
      const lead = clamp(goal - axis.value, [-LONGEST_LEAD, LONGEST_LEAD]);
      axis.goal = this.limit(axis, axis.value + lead);
    }
  }

  /** The hand lets go, and the camera swings on with the speed that it has. */
  release(): void {
    this.azimuth.goal = null;
    this.elevation.goal = null;
  }

  /** Moves away from the target, or towards it, in powers of ten. False if there is no way left. */
  zoomBy(decades: number): boolean {
    if (this.flight) this.grab();
    const before = this.decades.goal ?? this.decades.value;
    this.decades.goal = this.limit(this.decades, before + decades);
    return this.decades.goal !== before;
  }

  /** Lets time pass. */
  step(seconds: number): void {
    if (this.flight) {
      this.fly(this.flight, seconds);
      return;
    }
    for (const axis of [...this.simpleAxes, ...this.target]) {
      if (axis.goal === null) {
        // Whoever would swing over the edge is caught in time.
        const end = axis.value + axis.speed / axis.friction;
        const edge = this.limit(axis, end);
        if (edge !== end) axis.goal = edge;
      }
      if (axis.goal === null) glide(axis, seconds);
      else pull(axis, axis.goal, seconds);
    }
  }

  /** Goes straight to where everything is heading, for people who want no motion. */
  settle(): void {
    if (this.flight) this.fly(this.flight, this.flight.duration);
    for (const axis of [...this.simpleAxes, ...this.target]) {
      axis.value = axis.goal ?? axis.value;
      axis.goal = axis.value;
      axis.speed = 0;
    }
  }

  private get simpleAxes(): readonly Axis[] {
    return [this.decades, this.azimuth, this.elevation, this.fold];
  }

  /** What a hand may reach. Where a film has gone further, this place counts as allowed. */
  private limit({ value, limits }: Axis, wanted: number): number {
    if (!limits) return wanted;
    return clamp(wanted, [Math.min(value, limits[0]), Math.max(value, limits[1])]);
  }

  private assign(state: CameraState, getSpeed: (from: number, to: number) => number): void {
    const [x, y, z] = this.target;
    for (const [axis, value] of [
      [this.decades, state.decades],
      [this.azimuth, state.azimuth],
      [this.elevation, state.elevation],
      [this.fold, state.fold],
      [x, state.target[0]],
      [y, state.target[1]],
      [z, state.target[2]],
    ] as const) {
      axis.speed = getSpeed(axis.value, value);
      axis.value = value;
      axis.goal = value;
    }
  }

  private fly(flight: Flight, seconds: number): void {
    const { legs, targetLegs, growth, duration } = flight;
    flight.seconds = Math.min(duration, flight.seconds + seconds);
    const time = flight.seconds / duration;
    const [share, pace] = [getShare(time), getSharePace(time)];
    const [carry, carryPace] = [getCarry(time) * duration, getCarryPace(time)];
    for (const { axis, from, to, speed } of legs) {
      axis.value = from + (to - from) * share + speed * carry;
      axis.speed = ((to - from) * pace) / duration + speed * carryPace;
    }
    // The target moves as fast as the distance grows. Seen from the camera both are one motion
    // around a fixed point, and nothing rushes through the picture.
    const isLevel = Math.abs(growth) < 1e-6;
    const whole = Math.expm1(growth);
    const way = isLevel ? share : Math.expm1(growth * share) / whole;
    // What is left of the way, by itself: at the end only its last digits would remain of `1 - way`,
    // and that is some hundred metres if the flight began at a star.
    const rest = isLevel
      ? 1 - share
      : (Math.exp(growth * share) * Math.expm1(growth * (1 - share))) / whole;
    const wayPace = isLevel ? pace : (growth * Math.exp(growth * share) * pace) / whole;
    // Speed from before counts in distances as well. A thousand kilometres are nothing out there
    // and everything at the end of a flight back to the table.
    const [{ axis: zoom, from: start }] = legs;
    const scale = 10 ** (zoom.value - start);
    const drift = carry * scale;
    const driftPace = (carryPace + carry * Math.LN10 * zoom.speed) * scale;
    for (const { axis, from, to, speed } of targetLegs) {
      const place = growth < 0 ? to + (from - to) * rest : from + (to - from) * way;
      axis.value = place + speed * drift;
      axis.speed = ((to - from) * wayPace) / duration + speed * driftPace;
    }
    if (time < 1) return;
    for (const { axis, to } of [...legs, ...targetLegs]) {
      axis.value = to;
      axis.goal = to;
      axis.speed = 0;
    }
    this.flight = null;
  }
}
