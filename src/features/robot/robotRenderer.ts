import { combine, createMatrix, move, turnX, type Matrix, type Vector } from "../../lib/matrix";
import { finishPrograms, startProgram, finish } from "../../lib/webgl";
import {
  COOL,
  createParts,
  createRobotActor,
  getPlace,
  HEAD_MIDDLE,
  startRobotPrograms,
  WARM,
  type RobotScene,
} from "./robotActor";
import { FLOOR_FRAGMENT, FLOOR_VERTEX, HALO_FRAGMENT, HALO_VERTEX } from "./robotShaders";

export interface RobotRenderer {
  readonly resize: () => void;
  readonly draw: (scene: RobotScene) => void;
  /** Coarser pixels for slow devices. Returns whether that was still possible. */
  readonly simplify: () => boolean;
  /** Waits until the last picture is really there. Only for measuring. */
  readonly finish: () => void;
  readonly dispose: () => void;
}

/** The same frame as the drawing: 4 by 4.8 units, the floor just above the lower edge. */
const FRAME = { width: 4, height: 4.8, floor: 0.22 } as const;
/** How far the canvas reaches beyond the frame on each side, as a share of the frame. */
export const MARGIN = { side: 0.3, top: 0.1, bottom: 0.14 } as const;
const MAX_PIXEL_RATIO = 2;
const DISTANCE = 15;
const VIEW_TILT = 0.12;

/** Looks at the frame from slightly above. One unit at the robot is always as large as in the drawing. */
export function createView(): Matrix {
  const { side, top, bottom } = MARGIN;
  const [width, height] = [FRAME.width * (1 + 2 * side), FRAME.height * (1 + top + bottom)];
  const middle = FRAME.height * (0.5 + (top - bottom) / 2) - FRAME.floor;
  const [near, far] = [DISTANCE - 5, DISTANCE + 6];
  const depth = -(far + near) / (DISTANCE * (far - near));
  const perspective = createMatrix(
    ...[2 / width, 0, 0, 0],
    ...[0, 2 / height, 0, 0],
    ...[0, 0, depth, -1 / DISTANCE],
    ...[0, 0, depth * near - near / DISTANCE, 0],
  );
  return combine(perspective, move(0, 0, -DISTANCE), turnX(VIEW_TILT), move(0, -middle, 0));
}

/** Returns `null` where the browser offers no WebGL. Then the drawing takes over. */
export function createRobotRenderer(canvas: HTMLCanvasElement): RobotRenderer | null {
  const gl = canvas.getContext("webgl2", { antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const programs = finishPrograms([
    ...startRobotPrograms(gl),
    startProgram(gl, FLOOR_VERTEX, FLOOR_FRAGMENT),
    startProgram(gl, HALO_VERTEX, HALO_FRAGMENT),
  ]);
  if (!programs) return null;
  const [shading, body, floor, halo] = programs;
  const actor = createRobotActor(gl, [shading, body], createParts());
  if (!actor) {
    for (const { program } of programs) gl.deleteProgram(program);
    return null;
  }

  const empty = gl.createVertexArray();
  const view = createView();
  const eye: Vector = [0, 2 + DISTANCE * Math.sin(VIEW_TILT), DISTANCE * Math.cos(VIEW_TILT)];
  let ratio = 1;
  let ratioLimit = MAX_PIXEL_RATIO;

  const resize = () => {
    ratio = Math.min(window.devicePixelRatio, ratioLimit);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
  };

  return {
    resize,
    simplify: () => {
      if (ratioLimit <= 0.75) return false;
      ratioLimit = Math.max(0.75, Math.min(ratio, ratioLimit) - 0.4);
      resize();
      return true;
    },
    draw(scene) {
      if (canvas.width === 0) return;
      const { pose, day } = scene;
      const robot = actor.pose(scene);
      const { joints, tip } = robot;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // First the picture in the floor, then the shadow over it, then the robot itself.
      actor.draw(robot, { view, eye, mirror: -1 });
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      actor.light(floor, robot, view);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      actor.draw(robot, { view, eye });

      // Halos lie over everything that is behind their light.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(halo.program);
      gl.uniformMatrix4fv(halo.find("view"), false, view);
      gl.uniform1f(halo.find("mirror"), 1);
      gl.bindVertexArray(empty);
      const unit = (canvas.width / (FRAME.width * (1 + 2 * MARGIN.side))) * (1 - 0.35 * day);
      for (const [spot, paint, power, extent] of [
        [tip, COOL, pose.antenna * 0.55, 1.5],
        [getPlace(joints, "head", [-1.24, HEAD_MIDDLE, 0.06]), COOL, pose.ears * 0.3, 1.1],
        [getPlace(joints, "head", [1.24, HEAD_MIDDLE, 0.06]), COOL, pose.ears * 0.3, 1.1],
        [getPlace(joints, "body", [-0.44, 0.56, 0.62]), WARM, pose.heart * 0.26, 0.8],
        [getPlace(joints, "cube", [0, 0, 0]), COOL, pose.cube * 0.4, 1.3],
        [getPlace(joints, "brush", [0, -0.85, 0]), WARM, pose.brush * 0.4, 0.8],
      ] as const) {
        if (power <= 0.01) continue;
        gl.uniform4f(halo.find("spot"), spot[0], spot[1], spot[2] + 0.16, 1);
        gl.uniform3f(halo.find("paint"), ...paint);
        gl.uniform1f(halo.find("power"), power);
        gl.uniform1f(halo.find("extent"), extent * unit);
        gl.drawArrays(gl.POINTS, 0, 1);
      }
      gl.depthMask(true);
      gl.bindVertexArray(null);
    },
    finish: () => {
      finish(gl);
    },
    dispose: () => {
      actor.dispose();
      gl.deleteVertexArray(empty);
      for (const { program } of [floor, halo]) gl.deleteProgram(program);
    },
  };
}
