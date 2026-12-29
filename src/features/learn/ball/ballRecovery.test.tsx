import { expect, it, vi } from "vitest";
import type { SceneStage } from "../../../stage/scene";
import {
  askForMistakes,
  askForShortNet,
  askToLearn,
  askWithout,
  findMoment,
  loadBallScene,
  startBallSoon,
} from "./ballStore";
import type { BallCommand } from "./ballTask";

const send = vi.fn<(command: BallCommand) => void>();
let replay: () => readonly BallCommand[];
vi.mock("../../../lib/backgroundWork", () => ({
  startBackgroundWork: ({ getRestart }: { getRestart: typeof replay }) => {
    replay = getRestart;
    return { send, stop: vi.fn() };
  },
}));

it("schedules training once, deduplicates requests and restores the last correction after worker loss", () => {
  vi.useFakeTimers();
  try {
    startBallSoon();
    startBallSoon();
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(send).toHaveBeenCalledOnce();
    for (let i = 0; i < 2; i += 1) {
      askWithout(2);
      askForShortNet();
      askForMistakes();
      askToLearn(3, [0.01]);
    }
    expect(send).toHaveBeenCalledTimes(5);
    askWithout(4);
    askToLearn(3, [0.01, 0.02]);
    expect(replay()).toEqual([
      send.mock.calls[0]?.[0],
      { kind: "switchOff", digit: 2 },
      { kind: "trainShort" },
      { kind: "findMistakes" },
      { kind: "switchOff", digit: 4 },
      { kind: "learn", mistake: 3, sizes: [0.01, 0.02] },
    ]);
    const load = vi.fn(() => Promise.resolve(null));
    loadBallScene({ load } as unknown as SceneStage);
    expect(load).toHaveBeenCalledWith("glass-ball", expect.any(Function), expect.any(AbortSignal));
    expect(findMoment({ steps: Uint16Array.of(0, 10, 20) }, 25)).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
