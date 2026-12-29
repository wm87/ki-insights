import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { RobotStage, type RobotState } from "./robotStage";

/** Pixels from which on a touch turns the robot instead of asking it something. */
const DRAG_REACH = 6;

interface RobotStageControl {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly isSolid: boolean;
  readonly isReady: boolean;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: () => void;
    readonly onPointerCancel: () => void;
    readonly onClickCapture: (event: MouseEvent) => void;
  };
}

/** Connects the solid robot with React, and lets somebody turn it by hand. */
export function useRobotStage({ mood, picture, isStill, isDark }: RobotState): RobotStageControl {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<RobotStage | null>(null);
  const dragRef = useRef({ isDown: false, isTurning: false, start: 0, x: 0, time: 0 });
  const [isSolid, setIsSolid] = useState(true);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage =
      canvas &&
      RobotStage.create(
        canvas,
        () => {
          setIsSolid(false);
        },
        () => {
          setIsReady(true);
        },
      );
    if (!stage) {
      setIsSolid(false);
      return undefined;
    }
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.update({ mood, picture, isStill, isDark });
  }, [mood, picture, isStill, isDark]);

  const letGo = () => {
    dragRef.current.isDown = false;
    stageRef.current?.release();
  };

  return {
    canvasRef,
    isSolid,
    isReady,
    handlers: {
      onPointerDown: ({ clientX, timeStamp }) => {
        dragRef.current = {
          isDown: true,
          isTurning: false,
          start: clientX,
          x: clientX,
          time: timeStamp,
        };
        stageRef.current?.hold();
      },
      onPointerMove: ({ currentTarget, pointerId, clientX, timeStamp }) => {
        const drag = dragRef.current;
        if (!drag.isDown) return;
        if (!drag.isTurning) {
          if (Math.abs(clientX - drag.start) < DRAG_REACH) return;
          drag.isTurning = true;
          currentTarget.setPointerCapture(pointerId);
        }
        stageRef.current?.drag(clientX - drag.x, (timeStamp - drag.time) / 1000);
        drag.x = clientX;
        drag.time = timeStamp;
      },
      onPointerUp: letGo,
      onPointerCancel: letGo,
      onClickCapture: (event) => {
        // Whoever has turned the robot did not want to touch a part of it.
        if (dragRef.current.isTurning) event.stopPropagation();
        dragRef.current.isTurning = false;
      },
    },
  };
}
