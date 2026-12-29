import type { LonLat } from "../../domain/network";
import { aim, locate } from "./sphere";

export const MAX_ZOOM = 9;
const MAX_TILT = 84;
const DEGREES_PER_RADIAN = 180 / Math.PI;
/** Degrees per second while nobody touches the globe. */
const TURNING = -4;
/** From here on somebody looks at something, and the globe holds still. */
const RESTING_ZOOM = 1.15;
/** Seconds after the last touch until the globe turns by itself again. */
const PATIENCE = 2.5;
/** How quickly a swing comes to rest, and how quickly a zoom follows the wheel. */
const FRICTION = 1.9;
const ZOOM_PACE = 11;
const FASTEST_SPIN = 420;
/** Milliseconds of a movement that decide about its swing. */
const SWING_WINDOW = 90;
/** Nearer to the rim a small step of the pointer would be a huge one on the globe. */
const GRIP_REACH = 0.93;

/** A point of the picture, from the middle of the globe, in units of its radius at zoom 1. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

interface Flight {
  readonly from: readonly [longitude: number, latitude: number, zoom: number];
  readonly to: readonly [longitude: number, latitude: number, zoom: number];
  readonly duration: number;
  seconds: number;
}

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(1, zoom));

/**
 * How the globe behaves in a hand: the place under the finger stays under the finger, a push lets
 * it swing on, and zooming keeps the place under the pointer. Knows no screen and no clock.
 */
export class GlobeMotion {
  longitude: number;
  latitude: number;
  zoom = 1;

  private grip: LonLat | null = null;
  private isHeld = false;
  private last: Spot = { x: 0, y: 0 };
  private trail: {
    readonly time: number;
    readonly longitude: number;
    readonly latitude: number;
  }[] = [];
  private spin = { longitude: 0, latitude: 0 };
  private zoomGoal = 1;
  private pivot: { readonly spot: Spot; readonly place: LonLat } | null = null;
  private flight: Flight | null = null;
  private rest = PATIENCE;

  constructor([longitude, latitude]: LonLat) {
    this.longitude = longitude;
    this.latitude = latitude;
  }

  get focus(): LonLat {
    return [this.longitude, this.latitude];
  }

  /** Whether something is still going on that a hand has started. */
  get isMoving(): boolean {
    return (
      this.flight !== null ||
      this.zoom !== this.zoomGoal ||
      Math.hypot(this.spin.longitude, this.spin.latitude) > 0.5
    );
  }

  grab(spot: Spot, time: number): void {
    this.flight = null;
    this.spin = { longitude: 0, latitude: 0 };
    this.zoomGoal = this.zoom;
    this.pivot = null;
    this.isHeld = true;
    this.last = spot;
    this.grip = this.findPlace(spot);
    this.trail = [{ time, longitude: this.longitude, latitude: this.latitude }];
  }

  drag(spot: Spot, time: number): void {
    const [x, y] = [spot.x / this.zoom, spot.y / this.zoom];
    const goal = this.grip && Math.hypot(x, y) < GRIP_REACH ? aim(this.grip, x, y) : null;
    if (goal && Math.abs(goal[1]) <= MAX_TILT) this.lookAt(goal);
    else {
      // Beside the globe or over a pole it rolls along with the pointer instead.
      const degrees = DEGREES_PER_RADIAN / this.zoom;
      this.longitude -= (spot.x - this.last.x) * degrees;
      this.latitude = clamp(this.latitude - (spot.y - this.last.y) * degrees, MAX_TILT);
      this.grip = this.findPlace(spot);
    }
    this.last = spot;
    this.trail = [
      ...this.trail.filter((entry) => time - entry.time < SWING_WINDOW),
      { time, longitude: this.longitude, latitude: this.latitude },
    ];
  }

  release(time: number): void {
    this.isHeld = false;
    this.grip = null;
    this.rest = 0;
    const first = this.trail.find((entry) => time - entry.time < SWING_WINDOW);
    const seconds = first ? (time - first.time) / 1000 : 0;
    if (!first || seconds < 0.012) return;
    this.spin = {
      longitude: clamp((this.longitude - first.longitude) / seconds, FASTEST_SPIN),
      latitude: clamp((this.latitude - first.latitude) / seconds, FASTEST_SPIN),
    };
  }

  /** Stops a swing at once. */
  halt(): void {
    this.spin = { longitude: 0, latitude: 0 };
  }

  /** For two fingers: at once, and together with `drag` around the place between them. */
  setZoom(zoom: number): void {
    this.zoom = clampZoom(zoom);
    this.zoomGoal = this.zoom;
  }

  /** For wheel and buttons. Returns whether there was anything left to zoom. */
  zoomBy(factor: number, spot: Spot = { x: 0, y: 0 }): boolean {
    const goal = clampZoom(this.zoomGoal * factor);
    if (goal === this.zoomGoal) return false;
    this.flight = null;
    this.spin = { longitude: 0, latitude: 0 };
    this.zoomGoal = goal;
    this.rest = 0;
    const place = this.findPlace(spot);
    this.pivot = place && { spot, place };
    return true;
  }

  flyTo([longitude, latitude]: LonLat, zoom: number): void {
    // The short way round.
    const turn = ((((longitude - this.longitude + 180) % 360) + 360) % 360) - 180;
    this.spin = { longitude: 0, latitude: 0 };
    this.pivot = null;
    this.zoomGoal = clampZoom(zoom);
    this.rest = 0;
    this.flight = {
      from: [this.longitude, this.latitude, this.zoom],
      to: [this.longitude + turn, clamp(latitude, MAX_TILT), this.zoomGoal],
      duration: 0.7 + Math.hypot(turn, latitude - this.latitude) / 150,
      seconds: 0,
    };
  }

  /** Lets time pass. Without `mayDrift` the globe does not turn by itself. */
  step(seconds: number, mayDrift: boolean): void {
    if (this.flight) {
      this.fly(this.flight, seconds);
      return;
    }
    if (this.zoom !== this.zoomGoal) {
      const ratio = this.zoomGoal / this.zoom;
      this.zoom =
        Math.abs(ratio - 1) < 0.001
          ? this.zoomGoal
          : this.zoom * ratio ** (1 - Math.exp(-seconds * ZOOM_PACE));
      this.holdPivot();
    }
    if (this.isHeld) return;
    this.rest += seconds;
    const drift = mayDrift && this.rest > PATIENCE && this.zoom < RESTING_ZOOM ? TURNING : 0;
    const share = 1 - Math.exp(-seconds * FRICTION);
    this.spin.longitude += (drift - this.spin.longitude) * share;
    this.spin.latitude -= this.spin.latitude * share;
    this.longitude += this.spin.longitude * seconds;
    this.latitude = clamp(this.latitude + this.spin.latitude * seconds, MAX_TILT);
  }

  /** Goes straight to where everything is heading, for people who want no motion. */
  settle(): void {
    if (this.flight) this.fly(this.flight, this.flight.duration);
    this.spin = { longitude: 0, latitude: 0 };
    this.zoom = this.zoomGoal;
    this.holdPivot();
  }

  private fly(flight: Flight, seconds: number): void {
    flight.seconds = Math.min(flight.duration, flight.seconds + seconds);
    const share = flight.seconds / flight.duration;
    const eased = share * share * share * (share * (share * 6 - 15) + 10);
    const { from, to } = flight;
    this.longitude = from[0] + (to[0] - from[0]) * eased;
    this.latitude = from[1] + (to[1] - from[1]) * eased;
    this.zoom = from[2] * (to[2] / from[2]) ** eased;
    if (share < 1) return;
    this.zoom = to[2];
    this.flight = null;
  }

  private findPlace({ x, y }: Spot): LonLat | null {
    return locate(this.focus, x / this.zoom, y / this.zoom);
  }

  private holdPivot(): void {
    if (!this.pivot) return;
    const { spot, place } = this.pivot;
    const goal = aim(place, spot.x / this.zoom, spot.y / this.zoom);
    if (goal && Math.abs(goal[1]) <= MAX_TILT) this.lookAt(goal);
  }

  /** Keeps counting beyond 180 degrees, so that a swing knows its direction. */
  private lookAt([longitude, latitude]: LonLat): void {
    this.longitude += ((((longitude - this.longitude + 180) % 360) + 360) % 360) - 180;
    this.latitude = latitude;
  }
}
