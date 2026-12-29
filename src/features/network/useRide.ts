import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from "react";
import { createHighwayRenderer, type HighwayRenderer } from "./highwayRenderer";
import type { Ride, RideFrame } from "./ride";

const LONGEST_STEP = 0.1;
/** How quickly the camera follows the pointer. */
const STEERING = 3.5;

interface RideControl {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly seek: (seconds: number) => void;
  readonly steer: (event: PointerEvent<HTMLElement>) => void;
  readonly letGo: () => void;
}

/** Drives along the road again and again. Every picture also goes to `onFrame`, past React. */
export function useRide(
  ride: Ride,
  isStill: boolean,
  onFrame: (frame: RideFrame) => void,
  speed = 1,
): RideControl {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<HighwayRenderer | null>(null);
  const timeRef = useRef({ trip: 0, traffic: 0 });
  const steerRef = useRef({ now: 0, goal: 0 });

  const paint = useCallback(() => {
    const frame = ride.getFrame(timeRef.current.trip);
    rendererRef.current?.draw(ride, frame, timeRef.current.traffic, steerRef.current.now);
    onFrame(frame);
  }, [ride, onFrame]);
  const paintRef = useRef(paint);

  // Another destination begins at the start.
  useEffect(() => {
    timeRef.current.trip = 0;
    paintRef.current = paint;
    paint();
  }, [paint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = canvas && createHighwayRenderer(canvas);
    if (!renderer) return undefined;
    rendererRef.current = renderer;
    const observer = new ResizeObserver(() => {
      renderer.resize();
      paintRef.current();
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isStill) return undefined;
    let previous = performance.now();
    let request = requestAnimationFrame(function advance(now) {
      const step = Math.min(LONGEST_STEP, Math.max(0, now - previous) / 1000);
      previous = now;
      const time = timeRef.current;
      time.traffic += step * speed;
      time.trip = (time.trip + step * speed) % ride.duration;
      const steering = steerRef.current;
      steering.now += (steering.goal - steering.now) * Math.min(1, step * STEERING);
      paintRef.current();
      request = requestAnimationFrame(advance);
    });
    return () => {
      cancelAnimationFrame(request);
    };
  }, [isStill, ride, speed]);

  return {
    canvasRef,
    seek: (seconds) => {
      timeRef.current.trip = seconds;
      paintRef.current();
    },
    steer: (event) => {
      const box = event.currentTarget.getBoundingClientRect();
      if (box.width > 0) steerRef.current.goal = ((event.clientX - box.left) / box.width) * 2 - 1;
    },
    letGo: () => {
      steerRef.current.goal = 0;
    },
  };
}
