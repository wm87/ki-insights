import { HUBS, LAND_LINES, type LandLine } from "../../domain/hubs";
import { CABLES, type CableOwner, type LonLat } from "../../domain/network";
import { createPaceMeter } from "../../lib/pace";
import { toPlace } from "./globeGeometry";
import { GlobeMotion, type Spot } from "./globeMotion";
import { createLabelPainter, type Choice, type LabelPainter } from "./globeLabels";
import {
  CABLE_CURVES,
  createGlobeRenderer,
  findCable,
  type GlobeBox,
  type GlobeRenderer,
} from "./globeRenderer";
import { SphereCamera, toPoint } from "./sphere";

const LONGEST_STEP = 0.1;
/** Where the cables of each company can be seen best. */
const FOCUS: Record<CableOwner | "all", LonLat> = {
  all: [-26, 33],
  google: [-42, 14],
  meta: [2, 14],
  microsoft: [-46, 40],
  amazon: [-172, 34],
};
/** Zoom per pixel of the wheel, and per pixel of two fingers on a touchpad. */
const WHEEL_ZOOM = 0.0017;
const PINCH_ZOOM = 0.011;
/** Milliseconds without a turn of the wheel until the next one counts as a new gesture. */
const WHEEL_PAUSE = 260;
const KEY_STEP = 14;
/** Pixels and milliseconds up to which a touch is a click. */
const CLICK_REACH = 6;
const CLICK_TIME = 500;
/** How quickly cables light up and fade. */
const LIGHTING = 6;
/** What is not meant stays visible, but only just. */
const DIMMED = 0.12;
const REFINING_ZOOM = 1.4;
/** Close enough to see the neighbours of a hub, and how near to point at it. */
const HUB_ZOOM = 4.4;
const HUB_REACH = 15;
const HUB_POINTS = HUBS.map(({ place }) => Float32Array.from(toPoint(place)));

export interface StageState {
  readonly owner: CableOwner | null;
  readonly chosen: Choice | null;
  readonly isStill: boolean;
  readonly prefersStillness: boolean;
}

export interface StageEvents {
  readonly onHover: (choice: Choice | null, event: MouseEvent) => void;
  readonly onChoose: (choice: Choice) => void;
  readonly onZoom: (isZoomed: boolean) => void;
  readonly onTouch: () => void;
}

const isSame = (a: Choice | null, b: Choice | null) => a?.kind === b?.kind && a?.index === b?.index;

/** From where a whole cable can be seen, as close as possible. */
export function getCableView(index: number): { readonly place: LonLat; readonly zoom: number } {
  const curves = CABLE_CURVES[index] ?? [];
  const sum = new Float32Array(3);
  for (const curve of curves) {
    curve.forEach((value, offset) => {
      sum[offset % 3] = (sum[offset % 3] ?? 0) + value;
    });
  }
  const length = Math.hypot(...sum) || 1;
  const middle = sum.map((value) => value / length);
  let nearest = 1;
  for (const curve of curves) {
    for (let offset = 0; offset < curve.length; offset += 3) {
      const share = [0, 1, 2].reduce(
        (total, axis) => total + (curve[offset + axis] ?? 0) * (middle[axis] ?? 0),
        0,
      );
      nearest = Math.min(nearest, share);
    }
  }
  const reach = nearest > 0 ? Math.sqrt(1 - nearest * nearest) : 1;
  return { place: toPlace(middle, 0), zoom: Math.min(4.5, Math.max(1, 0.8 / reach)) };
}

/** Everything about the globe that is not React: pictures, hands, wheel and keys. */
export class GlobeStage {
  private readonly motion = new GlobeMotion(FOCUS.all);
  private readonly camera = new SphereCamera();
  private readonly stopper = new AbortController();
  private readonly observers: { disconnect: () => void }[] = [];
  private readonly pointers = new Map<number, Spot>();
  /** First those of the cables, then those of the lines on land. */
  private readonly strengths = [...CABLES, ...LAND_LINES].map(() => 1);
  private box: GlobeBox = { width: 0, height: 0, radius: 1 };
  private state: StageState = {
    owner: null,
    chosen: null,
    isStill: true,
    prefersStillness: true,
  };
  private seconds = 0;
  private request = 0;
  private previous = 0;
  private isVisible = true;
  private isHovering = false;
  private isZoomed = false;
  private hovered: Choice | null = null;
  private press = { time: 0, spot: { x: 0, y: 0 }, isClick: false };
  private pinch = { distance: 1, zoom: 1 };
  private wheel = { time: -Infinity, isForPage: false };
  private readonly measure = createPaceMeter(() => {
    this.paint(0);
    this.renderer.finish();
  });

  private readonly canvas: HTMLCanvasElement;
  private readonly labels: LabelPainter | null;
  private readonly events: StageEvents;
  private renderer: GlobeRenderer;

  private constructor(
    canvas: HTMLCanvasElement,
    renderer: GlobeRenderer,
    labels: LabelPainter | null,
    events: StageEvents,
  ) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.labels = labels;
    this.events = events;
    const resizing = new ResizeObserver(this.resize);
    resizing.observe(canvas);
    const watching = new IntersectionObserver(([entry]) => {
      this.isVisible = entry?.isIntersecting ?? true;
      this.wake();
    });
    watching.observe(canvas);
    this.observers.push(resizing, watching);
    this.listen();
    this.resize();
  }

  /** Returns `null` where the browser cannot draw the globe. */
  static create(
    canvas: HTMLCanvasElement,
    labels: HTMLCanvasElement,
    events: StageEvents,
  ): GlobeStage | null {
    const renderer = createGlobeRenderer(canvas);
    return renderer && new GlobeStage(canvas, renderer, createLabelPainter(labels), events);
  }

  update(state: StageState): void {
    const before = this.state;
    this.state = state;
    if (state.isStill && !before.isStill) this.motion.halt();
    if (state.chosen && !isSame(state.chosen, before.chosen)) {
      const hub = state.chosen.kind === "hub" ? HUBS[state.chosen.index] : undefined;
      const view = hub ? { place: hub.place, zoom: HUB_ZOOM } : getCableView(state.chosen.index);
      this.motion.flyTo(view.place, view.zoom);
    } else if (state.owner !== before.owner || !isSame(state.chosen, before.chosen)) {
      this.motion.flyTo(FOCUS[state.owner ?? "all"], 1);
    }
    this.wake();
  }

  zoomBy(factor: number): void {
    this.motion.zoomBy(factor);
    this.wake();
  }

  /** Back to the whole globe. */
  reset(): void {
    this.motion.flyTo(FOCUS[this.state.owner ?? "all"], 1);
    this.wake();
  }

  dispose(): void {
    this.stopper.abort();
    for (const observer of this.observers) observer.disconnect();
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.renderer.dispose();
  }

  private readonly resize = () => {
    this.box = this.renderer.resize();
    this.labels?.resize(this.box);
    this.paint(0);
  };

  private isOwned(index: number): boolean {
    const { owner } = this.state;
    return owner === null || (CABLES[index]?.owners.includes(owner) ?? false);
  }

  private getGoal(index: number): number {
    const line = LAND_LINES[index - CABLES.length];
    if (line) return this.getLineGoal(line);
    const { chosen } = this.state;
    if (chosen?.kind === "cable") return index === chosen.index ? 1.3 : DIMMED;
    if (this.hovered?.kind === "cable" && index === this.hovered.index) return 1.25;
    return this.isOwned(index) ? 1 : DIMMED;
  }

  private getLineGoal({ from, to, cables }: LandLine): number {
    const { chosen } = this.state;
    if (chosen?.kind === "cable") return cables.includes(chosen.index) ? 1.1 : DIMMED;
    const hub = chosen ?? (this.hovered?.kind === "hub" ? this.hovered : null);
    const name = hub && HUBS[hub.index]?.name;
    if (name === from || name === to) return 1.25;
    // Between two hubs the lines belong to nobody in particular.
    return cables.length === 0 || cables.some((index) => this.isOwned(index)) ? 1 : DIMMED;
  }

  private paint(elapsed: number): void {
    const { focus, zoom } = this.motion;
    const scene = { focus, zoom, seconds: this.seconds, strengths: this.strengths };
    this.renderer.draw(scene);
    this.labels?.draw(scene, this.state.chosen, elapsed);
    if (zoom > REFINING_ZOOM) this.renderer.refine();
    if (zoom > 1.04 === this.isZoomed) return;
    this.isZoomed = !this.isZoomed;
    this.events.onZoom(this.isZoomed);
  }

  /** Makes sure that the next picture is drawn, and more of them while something moves. */
  private wake(): void {
    if (this.stopper.signal.aborted) return;
    if (this.state.prefersStillness) {
      cancelAnimationFrame(this.request);
      this.request = 0;
      this.motion.settle();
      this.strengths.forEach((_, index) => {
        this.strengths[index] = this.getGoal(index);
      });
      this.paint(0);
      return;
    }
    if (this.request !== 0 || !this.isVisible) return;
    this.previous = performance.now();
    this.request = requestAnimationFrame(this.advance);
  }

  private readonly advance = (now: number) => {
    const waited = Math.max(0, now - this.previous) / 1000;
    const elapsed = Math.min(LONGEST_STEP, waited);
    this.previous = now;
    this.request = 0;
    const { isStill, chosen } = this.state;
    if (!isStill) this.seconds += elapsed;
    this.motion.step(elapsed, !isStill && !this.isHovering && !chosen);
    const rests = this.strengths.map((strength, index) => this.getGoal(index) - strength);
    const isLighting = rests.some((rest) => Math.abs(rest) > 0.01);
    rests.forEach((rest, index) => {
      this.strengths[index] =
        (this.strengths[index] ?? 0) + rest * (1 - Math.exp(-elapsed * LIGHTING));
    });
    this.paint(isStill && !this.motion.isMoving && !isLighting ? 0 : elapsed);
    // Trades sharpness for smoothness where the device is too slow for both.
    const pace = this.measure(waited);
    if (pace !== null && pace !== "smooth" && this.renderer.simplify()) this.resize();
    const isBusy = this.motion.isMoving || isLighting || this.pointers.size > 0;
    if (this.isVisible && (!isStill || isBusy)) this.request = requestAnimationFrame(this.advance);
  };

  private toSpot({
    clientX,
    clientY,
  }: {
    readonly clientX: number;
    readonly clientY: number;
  }): Spot {
    const { left, top } = this.canvas.getBoundingClientRect();
    const { width, height, radius } = this.box;
    return {
      x: (clientX - left - width / 2) / radius,
      y: (height / 2 - (clientY - top)) / radius,
    };
  }

  /** The hub at this point, or else the cable. */
  private findAt({ x, y }: Spot): Choice | null {
    const radius = this.box.radius * this.motion.zoom;
    const [left, up] = [x * this.box.radius, y * this.box.radius];
    this.camera.lookAt(this.motion.focus);
    let hub = -1;
    let shortest = HUB_REACH;
    HUB_POINTS.forEach((point, index) => {
      this.camera.project(point, 0);
      if (this.camera.depth < 0.05) return;
      const distance = Math.hypot(this.camera.x * radius - left, this.camera.y * radius - up);
      if (distance >= shortest) return;
      shortest = distance;
      hub = index;
    });
    if (hub >= 0) return { kind: "hub", index: hub };
    const cable = findCable(this.camera, radius, left, up, (index) => this.isOwned(index));
    return cable >= 0 ? { kind: "cable", index: cable } : null;
  }

  private listen(): void {
    const { canvas } = this;
    const { signal } = this.stopper;
    canvas.addEventListener("pointerdown", this.handleDown, { signal });
    canvas.addEventListener("pointermove", this.handleMove, { signal });
    canvas.addEventListener("pointerup", this.handleUp, { signal });
    canvas.addEventListener("pointercancel", this.handleUp, { signal });
    canvas.addEventListener("pointerleave", this.handleLeave, { signal });
    canvas.addEventListener("dblclick", this.handleDoubleClick, { signal });
    canvas.addEventListener("keydown", this.handleKey, { signal });
    canvas.addEventListener("wheel", this.handleWheel, { signal, passive: false });
    // Two fingers belong to the globe, one may scroll the page.
    canvas.addEventListener(
      "touchmove",
      (event) => {
        if (event.touches.length > 1 && event.cancelable) event.preventDefault();
      },
      { signal, passive: false },
    );
    // A scroll that began elsewhere goes on, even when the globe comes under the pointer.
    window.addEventListener(
      "wheel",
      ({ target, timeStamp }) => {
        if (target !== canvas) this.wheel = { time: timeStamp, isForPage: true };
      },
      { signal, passive: true },
    );
    canvas.addEventListener(
      "webglcontextlost",
      (event) => {
        event.preventDefault();
      },
      { signal },
    );
    canvas.addEventListener(
      "webglcontextrestored",
      () => {
        this.renderer = createGlobeRenderer(canvas) ?? this.renderer;
        this.resize();
      },
      { signal },
    );
  }

  private readonly handleDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    this.canvas.setPointerCapture(event.pointerId);
    const spot = this.toSpot(event);
    this.pointers.set(event.pointerId, spot);
    this.press = { time: event.timeStamp, spot, isClick: this.pointers.size === 1 };
    this.setHovered(null, event);
    this.events.onTouch();
    this.hold(event.timeStamp);
    this.wake();
  };

  /** Takes hold with all fingers that are down. With two of them their middle counts. */
  private hold(time: number): void {
    const [first, second] = [...this.pointers.values()];
    if (!first) return;
    if (!second) {
      this.motion.grab(first, time);
      return;
    }
    this.pinch = {
      distance: Math.max(0.01, Math.hypot(first.x - second.x, first.y - second.y)),
      zoom: this.motion.zoom,
    };
    this.motion.grab({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }, time);
  }

  private readonly handleMove = (event: PointerEvent) => {
    const spot = this.toSpot(event);
    if (!this.pointers.has(event.pointerId)) {
      if (event.pointerType === "touch") return;
      this.isHovering = Math.hypot(spot.x, spot.y) < this.motion.zoom * 1.05;
      this.setHovered(this.findAt(spot), event);
      return;
    }
    this.pointers.set(event.pointerId, spot);
    const way = Math.hypot(spot.x - this.press.spot.x, spot.y - this.press.spot.y);
    if (way * this.box.radius > CLICK_REACH) this.press.isClick = false;
    const [first, second] = [...this.pointers.values()];
    if (first && second) {
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      this.motion.setZoom((this.pinch.zoom * distance) / this.pinch.distance);
      this.motion.drag(
        { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
        event.timeStamp,
      );
    } else this.motion.drag(spot, event.timeStamp);
    this.wake();
  };

  private readonly handleUp = (event: PointerEvent) => {
    if (!this.pointers.delete(event.pointerId)) return;
    if (this.pointers.size > 0) {
      this.hold(event.timeStamp);
      return;
    }
    this.motion.release(event.timeStamp);
    const isClick = this.press.isClick && event.timeStamp - this.press.time < CLICK_TIME;
    if (isClick && event.type === "pointerup") {
      const choice = this.findAt(this.toSpot(event));
      if (choice) this.events.onChoose(choice);
    }
    this.wake();
  };

  private readonly handleLeave = (event: PointerEvent) => {
    this.isHovering = false;
    this.setHovered(null, event);
  };

  private readonly handleDoubleClick = (event: MouseEvent) => {
    if (this.findAt(this.toSpot(event))) return;
    this.motion.zoomBy(2, this.toSpot(event));
    this.wake();
  };

  private readonly handleWheel = (event: WheelEvent) => {
    const isPinch = event.ctrlKey;
    if (event.timeStamp - this.wheel.time > WHEEL_PAUSE) {
      // There is nothing left to zoom out of, so the page may scroll on.
      this.wheel.isForPage = event.deltaY > 0 && this.motion.zoom <= 1.001;
    }
    this.wheel.time = event.timeStamp;
    if (this.wheel.isForPage && !isPinch) return;
    event.preventDefault();
    this.setHovered(null, event);
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1);
    const way = Math.min(260, Math.max(-260, pixels));
    this.motion.zoomBy(Math.exp(-way * (isPinch ? PINCH_ZOOM : WHEEL_ZOOM)), this.toSpot(event));
    this.events.onTouch();
    this.wake();
  };

  private readonly handleKey = (event: KeyboardEvent) => {
    const { longitude, latitude, zoom } = this.motion;
    const step = KEY_STEP / zoom;
    const turns: Record<string, LonLat> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const turn = turns[event.key];
    if (turn) this.motion.flyTo([longitude + turn[0], latitude + turn[1]], zoom);
    else if (event.key === "+") this.motion.zoomBy(1.5);
    else if (event.key === "-") this.motion.zoomBy(1 / 1.5);
    else if (event.key === "0") this.reset();
    else return;
    event.preventDefault();
    this.wake();
  };

  private setHovered(choice: Choice | null, event: MouseEvent): void {
    if (!choice && !this.hovered) return;
    this.hovered = choice;
    this.events.onHover(choice, event);
    this.wake();
  }
}
