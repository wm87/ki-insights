import type { SceneStage } from "../../../stage/scene";
import { loadBallScene, startBallSoon } from "./ballStore";

/**
 * Lets the glass ball learn in advance, while the visitor is still at the Earth. May be called as
 * often as one likes. It holds nobody up: the training starts a little later and in the background.
 * With a stage the graphics card gets the picture in advance too.
 */
export function prepareBall(stage: SceneStage | null = null): void {
  startBallSoon();
  if (stage) loadBallScene(stage);
}
