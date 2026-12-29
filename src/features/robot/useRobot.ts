import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Action, Mood, Part } from "./lessons";
import { TURNING_SECONDS } from "./robotPoses";
import { getPicture } from "./screen";

/** So long nobody touches anything until the robot falls asleep. */
const BEDTIME_MS = 30_000;
const PAINTING_MS = 4_200;
const FRAME_MS = 110;
/** How long an action lasts. Painting shows the finished picture for a while. */
const DURATIONS: Partial<Record<Action, number>> = {
  wave: 3_200,
  laugh: 3_000,
  dance: 6_000,
  paint: PAINTING_MS + 4_000,
  turn: TURNING_SECONDS * 1_000 + 200,
};
/** Largest shift of the pupils in units of the drawing. */
const GAZE = 7;

interface RobotControl {
  readonly mood: Mood;
  readonly picture: readonly string[] | null;
  readonly robotRef: RefObject<HTMLDivElement | null>;
  readonly explain: (part: Part) => void;
  readonly perform: (action: Action) => void;
}

export function useRobot(isStill: boolean): RobotControl {
  const robotRef = useRef<HTMLDivElement>(null);
  const [mood, setMood] = useState<Mood>("wave");
  const [progress, setProgress] = useState<number | null>(null);
  const lastTouchRef = useRef(0);
  const asleepFromInactivity = useRef(false);

  const touch = useCallback(() => {
    lastTouchRef.current = performance.now();
    if (asleepFromInactivity.current) {
      asleepFromInactivity.current = false;
      setMood("idle");
    }
  }, []);

  // Every action ends by itself, only sleep lasts until somebody wakes the robot.
  useEffect(() => {
    const duration = DURATIONS[mood as Action];
    if (duration === undefined) return undefined;
    const timer = setTimeout(() => {
      setMood("idle");
    }, duration);
    return () => {
      clearTimeout(timer);
    };
  }, [mood]);

  useEffect(() => {
    if (mood !== "paint") return undefined;
    const start = performance.now();
    const timer = setInterval(() => {
      setProgress(Math.min(1, (performance.now() - start) / PAINTING_MS));
    }, FRAME_MS);
    return () => {
      clearInterval(timer);
      setProgress(null);
    };
  }, [mood]);

  // Falls asleep when it is left alone, and wakes up when somebody comes near.
  useEffect(() => {
    if (isStill || mood === "sleep") return undefined;
    lastTouchRef.current = performance.now();
    const timer = setInterval(() => {
      if (performance.now() - lastTouchRef.current > BEDTIME_MS) {
        asleepFromInactivity.current = true;
        setMood("sleep");
      }
    }, 1_000);
    return () => {
      clearInterval(timer);
    };
  }, [isStill, mood]);

  // The eyes follow the pointer. This goes past React, because it happens many times a second.
  useEffect(() => {
    const look = (event: PointerEvent) => {
      const robot = robotRef.current;
      if (!robot) return;
      touch();
      const box = robot.getBoundingClientRect();
      const dx = event.clientX - (box.left + box.width / 2);
      const dy = event.clientY - (box.top + box.height * 0.29);
      const distance = Math.hypot(dx, dy) || 1;
      const pull = Math.min(1, distance / 160) * GAZE;
      robot.style.setProperty("--gaze-x", `${(dx / distance) * pull}px`);
      robot.style.setProperty("--gaze-y", `${(dy / distance) * pull}px`);
    };
    window.addEventListener("pointermove", look);
    return () => {
      window.removeEventListener("pointermove", look);
    };
  }, [touch]);

  return {
    mood,
    // Without motion the finished picture is there at once.
    picture: mood === "paint" ? getPicture(isStill ? 1 : (progress ?? 0)) : null,
    robotRef,
    explain: (part) => {
      touch();
      setMood(part);
    },
    perform: (action) => {
      touch();
      setMood(action);
    },
  };
}
