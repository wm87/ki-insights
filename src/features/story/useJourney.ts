import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { MODELS } from "../../domain/models";
import { formatDistance, formatMonth } from "../../lib/format";
import { decadesToMetres } from "../../domain/scale";
import { getTooltipPosition } from "../../lib/tooltipPosition";
import type { PointerTooltipProps } from "../../ui/PointerTooltip";
import { createJourneyRenderer, type JourneyRenderer } from "./journeyRenderer";
import type { StoryFrame } from "./storyTimeline";

interface JourneyHandlers {
  readonly onPointerDown: (event: PointerEvent<HTMLCanvasElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLCanvasElement>) => void;
  readonly onPointerLeave: () => void;
}

interface Journey {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly drawJourney: (frame: StoryFrame, seconds: number) => void;
  readonly handlers: JourneyHandlers;
  /** The model under the pointer. */
  readonly hovered: PointerTooltipProps | null;
}

/** Draws the journey and names the light that somebody points at. */
export function useJourney(initialFrame: StoryFrame): Journey {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<JourneyRenderer | null>(null);
  const sceneRef = useRef({ frame: initialFrame, seconds: 0 });
  const [hovered, setHovered] = useState<PointerTooltipProps | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = canvas && createJourneyRenderer(canvas);
    if (!renderer) return undefined;
    rendererRef.current = renderer;
    const paint = () => {
      renderer.draw(sceneRef.current.frame, sceneRef.current.seconds);
    };
    const observer = new ResizeObserver(() => {
      renderer.resize();
      paint();
    });
    observer.observe(canvas);
    // Labels drawn before the font has arrived would keep the fallback until the next frame.
    void document.fonts.ready.then(paint);
    return () => {
      observer.disconnect();
      rendererRef.current = null;
    };
  }, []);

  const drawJourney = useCallback((frame: StoryFrame, seconds: number) => {
    sceneRef.current = { frame, seconds };
    rendererRef.current?.draw(frame, seconds);
    // The lights move on, so a name would soon stand beside the wrong one.
    setHovered(null);
  }, []);

  const showModel = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index =
      rendererRef.current?.findModel(event.clientX - box.left, event.clientY - box.top) ?? -1;
    const model = MODELS[index];
    if (!model) {
      setHovered(null);
      return;
    }
    const { name, date, decades } = model;
    const reach = decades === null ? "" : `, ${formatDistance(decadesToMetres(decades))}`;
    setHovered({
      title: name,
      detail: `${formatMonth(date)}${reach}`,
      position: getTooltipPosition(event.currentTarget, event),
    });
  };

  return {
    canvasRef,
    drawJourney,
    hovered,
    handlers: {
      onPointerDown: showModel,
      onPointerMove: showModel,
      onPointerLeave: () => {
        setHovered(null);
      },
    },
  };
}
