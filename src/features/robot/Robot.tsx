import type { Ref, RefObject } from "react";
import type { Mood } from "./lessons";
import { RobotDrawing } from "./RobotDrawing";

interface RobotProps {
  readonly mood: Mood;
  readonly isStill: boolean;
  readonly picture: readonly string[] | null;
  /** Whether the browser can show the solid figure. */
  readonly isSolid: boolean;
  readonly isReady: boolean;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly ref: Ref<HTMLDivElement>;
}

/** Milli, named after the millimetre. What floats around the figure moves in the stylesheet. */
export function Robot({ mood, isStill, picture, isSolid, isReady, canvasRef, ref }: RobotProps) {
  return (
    <div
      aria-hidden
      className="robot"
      data-mood={mood}
      data-still={isStill ? "" : undefined}
      ref={ref}
    >
      {isSolid && <canvas className="robot-canvas" ref={canvasRef} />}
      {(!isSolid || !isReady) && <RobotDrawing picture={picture} />}
      <svg className="robot-extras" viewBox="0 0 400 480">
        <g className="robot-sleep">
          <text x="286" y="78">
            Z
          </text>
          <text x="310" y="50">
            z
          </text>
          <text x="330" y="28">
            z
          </text>
        </g>
        <g className="robot-notes">
          <text x="48" y="150">
            ♪
          </text>
          <text x="338" y="110">
            ♫
          </text>
        </g>
        <g className="robot-thoughts">
          {[0, 1, 2].map((index) => (
            <circle cx={246 + index * 22} cy={48 - index * 14} key={index} r={5 + index * 3} />
          ))}
        </g>
      </svg>
    </div>
  );
}
