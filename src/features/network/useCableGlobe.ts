import { useEffect, useRef, useState, type RefObject } from "react";
import { getCompany } from "../../domain/companies";
import { HUBS } from "../../domain/hubs";
import { CABLES } from "../../domain/network";
import { getTooltipPosition } from "../../lib/tooltipPosition";
import type { PointerTooltipProps } from "../../ui/PointerTooltip";
import type { Choice } from "./globeLabels";
import { GlobeStage, type StageState } from "./globeStage";

function describe({ kind, index }: Choice): { title: string; detail: string } {
  const hub = kind === "hub" ? HUBS[index] : undefined;
  if (hub) return { title: hub.name, detail: `Internetknoten ${hub.exchange}` };
  const cable = CABLES[index];
  return {
    title: `Kabel ${cable?.name ?? ""}`,
    detail: cable?.owners.map((id) => getCompany(id).name).join(", ") ?? "",
  };
}

interface CableGlobe {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly labelsRef: RefObject<HTMLCanvasElement | null>;
  readonly hovered: PointerTooltipProps | null;
  readonly isZoomed: boolean;
  /** Whether somebody has found out how to turn or zoom it. */
  readonly isTouched: boolean;
  readonly zoomBy: (factor: number) => void;
  readonly reset: () => void;
}

/** Connects the globe with React. Pictures and gestures go past it, only decisions come here. */
export function useCableGlobe(
  { owner, chosen, isStill, prefersStillness }: StageState,
  onChoose: (choice: Choice) => void,
): CableGlobe {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<GlobeStage | null>(null);
  const onChooseRef = useRef(onChoose);
  const [hovered, setHovered] = useState<PointerTooltipProps | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isTouched, setIsTouched] = useState(false);

  useEffect(() => {
    onChooseRef.current = onChoose;
  }, [onChoose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!canvas || !labels) return undefined;
    const stage = GlobeStage.create(canvas, labels, {
      onHover: (choice, event) => {
        setHovered(choice && { ...describe(choice), position: getTooltipPosition(canvas, event) });
      },
      onChoose: (choice) => {
        onChooseRef.current(choice);
      },
      onZoom: setIsZoomed,
      onTouch: () => {
        setIsTouched(true);
      },
    });
    stageRef.current = stage;
    return () => {
      stage?.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.update({ owner, chosen, isStill, prefersStillness });
  }, [owner, chosen, isStill, prefersStillness]);

  return {
    canvasRef,
    labelsRef,
    hovered,
    isZoomed,
    isTouched,
    zoomBy: (factor) => {
      setIsTouched(true);
      stageRef.current?.zoomBy(factor);
    },
    reset: () => {
      stageRef.current?.reset();
    },
  };
}
