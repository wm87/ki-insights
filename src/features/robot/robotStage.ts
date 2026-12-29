import { createPaceMeter } from "../../lib/pace";
import type { Mood } from "./lessons";
import { createRobotRenderer, type RobotRenderer } from "./robotRenderer";
import { blendPoses, getPose, getTour, REST, type Pose } from "./robotPoses";

export interface RobotState {
  readonly mood: Mood;
  readonly picture: readonly string[] | null;
  readonly isStill: boolean;
  readonly isDark: boolean;
}

const LONGEST_STEP = 0.1;
/** How quickly the body, the eyes and the light of the room follow. */
const FOLLOWING = 7.5;
const LOOKING = 6;
const LIGHTING = 5;
/** A moment that shows what a mood looks like without any motion. */
const STILL_SECONDS = 0.6;
/** How far the head and the body turn towards the pointer. */
const HEAD_TURN = { yaw: 0.42, pitch: 0.22 } as const;
const BODY_TURN = 0.13;
/** Radians per pixel, and seconds until the robot turns to the front again. */
const DRAG_TURN = 0.011;
const PATIENCE = 2.4;

/** Everything about the solid robot that is not React: time, looking, turning and pictures. */
export class RobotStage {
  private readonly renderer: RobotRenderer;
  private readonly stopper = new AbortController();
  private readonly observers: { disconnect: () => void }[] = [];
  private readonly canvas: HTMLCanvasElement;
  private state: RobotState = { mood: "idle", picture: null, isStill: true, isDark: true };
  private pose: Pose = REST;
  private seconds = 0;
  private moodStart = 0;
  private day = 0;
  private gaze = { x: 0, y: 0 };
  private target = { x: 0, y: 0 };
  /** Turned by hand, on top of what the mood does. */
  private turn = 0;
  private spin = 0;
  private rest = PATIENCE;
  private isHeld = false;
  private isFirst = true;
  private isVisible = true;
  private request = 0;
  private previous = 0;
  private readonly measure = createPaceMeter(() => {
    this.paint();
    this.renderer.finish();
  });
  private readonly onTooSlow: () => void;
  private onFirstPaint: (() => void) | undefined;

  private constructor(canvas: HTMLCanvasElement, renderer: RobotRenderer, onTooSlow: () => void) {
    this.onTooSlow = onTooSlow;
    this.canvas = canvas;
    this.renderer = renderer;
    const resizing = new ResizeObserver(() => {
      this.renderer.resize();
      this.paint();
    });
    resizing.observe(canvas);
    const watching = new IntersectionObserver(([entry]) => {
      this.isVisible = entry?.isIntersecting ?? true;
      this.wake();
    });
    watching.observe(canvas);
    this.observers.push(resizing, watching);
    window.addEventListener("pointermove", this.look, { signal: this.stopper.signal });
    this.renderer.resize();
  }

  /** Returns `null` where the browser cannot draw it. `onTooSlow` says that it is not worth it. */
  static create(
    canvas: HTMLCanvasElement,
    onTooSlow: () => void,
    onFirstPaint?: () => void,
  ): RobotStage | null {
    const renderer = createRobotRenderer(canvas);
    if (!renderer) return null;
    const stage = new RobotStage(canvas, renderer, onTooSlow);
    stage.onFirstPaint = onFirstPaint;
    return stage;
  }

  update(state: RobotState): void {
    if (state.mood !== this.state.mood) {
      this.moodStart = this.seconds;
      // Without motion nothing else would bring the face back to the front.
      if (state.isStill) this.turn = 0;
    }
    this.state = state;
    if (this.isFirst) this.day = state.isDark ? 0 : 1;
    this.isFirst = false;
    this.wake();
  }

  hold(): void {
    this.isHeld = true;
    this.spin = 0;
  }

  /** Turns by a way of the pointer in pixels. */
  drag(pixels: number, seconds: number): void {
    const angle = pixels * DRAG_TURN;
    this.turn += angle;
    this.spin = seconds > 0 ? Math.max(-14, Math.min(14, angle / seconds)) : 0;
    this.rest = 0;
    this.wake();
  }

  release(): void {
    this.isHeld = false;
    this.rest = 0;
    this.wake();
  }

  dispose(): void {
    this.stopper.abort();
    for (const observer of this.observers) observer.disconnect();
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.renderer.dispose();
  }

  private readonly look = ({ clientX, clientY }: PointerEvent) => {
    const box = this.canvas.getBoundingClientRect();
    if (box.width === 0) return;
    const limit = (value: number) => Math.max(-1, Math.min(1, value));
    this.target = {
      x: limit((clientX - (box.left + box.width / 2)) / 420),
      y: limit((clientY - (box.top + box.height * 0.34)) / 320),
    };
    if (this.state.isStill) this.wake();
  };

  private wake(): void {
    if (this.stopper.signal.aborted) return;
    if (this.state.isStill) {
      cancelAnimationFrame(this.request);
      this.request = 0;
      this.day = this.state.isDark ? 0 : 1;
      this.gaze = this.target;
      this.pose = getPose(this.state.mood, STILL_SECONDS);
      this.paint();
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
    this.seconds += elapsed;
    const follow = (speed: number) => 1 - Math.exp(-elapsed * speed);
    const { mood, isDark } = this.state;
    this.pose = blendPoses(
      this.pose,
      getPose(mood, this.seconds - this.moodStart),
      follow(FOLLOWING),
    );
    this.day += ((isDark ? 0 : 1) - this.day) * follow(LIGHTING);
    const goal = mood === "sleep" ? { x: 0, y: 0 } : this.target;
    this.gaze = {
      x: this.gaze.x + (goal.x - this.gaze.x) * follow(LOOKING),
      y: this.gaze.y + (goal.y - this.gaze.y) * follow(LOOKING),
    };
    this.swing(elapsed, follow);
    this.paint();
    this.request = this.isVisible ? requestAnimationFrame(this.advance) : 0;
    // Trades sharpness for smoothness where the device is too slow for both.
    const pace = this.measure(waited);
    if (pace === null || pace === "smooth") return;
    if (!this.renderer.simplify() && pace === "useless") this.onTooSlow();
  };

  /** Goes on turning after a push, and faces the visitor again after a while. */
  private swing(elapsed: number, follow: (speed: number) => number): void {
    if (this.isHeld) return;
    this.turn += this.spin * elapsed;
    this.spin -= this.spin * follow(1.7);
    this.rest += elapsed;
    if (this.rest < PATIENCE) return;
    const front = Math.round(this.turn / (2 * Math.PI)) * 2 * Math.PI;
    this.turn += (front - this.turn) * follow(3);
  }

  private paint(): void {
    const { mood, picture, isStill } = this.state;
    const { pose, gaze } = this;
    // Whoever is turned away does not look over the shoulder.
    const seconds = isStill ? STILL_SECONDS : this.seconds - this.moodStart;
    const turn = this.turn + (isStill ? 0 : getTour(mood, seconds));
    const facing = Math.max(0, Math.cos(turn));
    this.renderer.draw({
      pose: {
        ...pose,
        yaw: pose.yaw + turn + gaze.x * BODY_TURN * facing,
        headYaw: pose.headYaw + gaze.x * HEAD_TURN.yaw * facing,
        headPitch: pose.headPitch + gaze.y * HEAD_TURN.pitch * facing,
      },
      mood,
      seconds,
      gaze,
      picture,
      day: this.day,
      isStill,
    });
    if (this.onFirstPaint) {
      this.onFirstPaint();
      this.onFirstPaint = undefined;
    }
  }
}
