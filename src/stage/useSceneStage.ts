import { useEffect, useRef, useState, type RefObject } from "react";
import { useMediaQuery } from "../app/useMediaQuery";
import type { SceneStageState } from "./scene";
import { SceneStage } from "./sceneStage";

/** Milliseconds that a browser gets to bring back a lost graphics card, and how often. */
const PATIENCE = 4_000;
const MOST_LOSSES = 2;

/** Whoever has once been too slow for a film does not have to prove it again in the next view. */
let isUnable = false;

/**
 * Opens a stage on a canvas and closes it with the view. The canvas has to be there from the first
 * render on and may go when `kind` becomes `flat`. A new `stage` knows no scenes, so an exhibit loads
 * its scene in an effect that depends on it.
 */
export function useSceneStage(canvasRef: RefObject<HTMLCanvasElement | null>): SceneStageState {
  const isCalm = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [isStill, setStill] = useState(false);
  const [stage, setStage] = useState<SceneStage | null>(null);
  const [isFlat, setIsFlat] = useState(isUnable);
  const motionRef = useRef({ isStill, isCalm });

  useEffect(() => {
    motionRef.current = { isStill, isCalm };
    stage?.setMotion(motionRef.current);
  }, [stage, isStill, isCalm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || isFlat) return undefined;
    const stopper = new AbortController();
    const { signal } = stopper;
    let current: SceneStage | null = null;
    let losses = 0;
    let timer = 0;
    const giveUp = () => {
      isUnable = true;
      setIsFlat(true);
    };
    const close = () => {
      current?.dispose();
      current = null;
      setStage(null);
    };
    const open = () => {
      // In development React opens everything twice, and closes the first one before this goes on.
      if (signal.aborted || current) return;
      window.clearTimeout(timer);
      current = SceneStage.create(canvas, {
        onFailure: () => {
          const isLost = canvas.getContext("webgl2")?.isContextLost() ?? false;
          close();
          losses += 1;
          if (isLost && losses <= MOST_LOSSES) timer = window.setTimeout(giveUp, PATIENCE);
          else giveUp();
        },
      });
      if (!current) {
        giveUp();
        return;
      }
      current.setMotion(motionRef.current);
      setStage(current);
    };
    canvas.addEventListener("webglcontextrestored", open, { signal });
    void Promise.resolve().then(open);
    return () => {
      stopper.abort();
      window.clearTimeout(timer);
      close();
    };
  }, [canvasRef, isFlat]);

  return {
    kind: isFlat ? "flat" : stage ? "film" : "loading",
    stage: isFlat ? null : stage,
    isCalm,
    isStill,
    setStill,
  };
}
