import { afterEach, expect, it, vi } from "vitest";
import { createDigits } from "../../../domain/learning/digits";
import { getPicture, learnOnce } from "../../../domain/learning/oneStep";
import { readDigit, WindowNet, WIRES_START } from "../../../domain/learning/windowNet";
import type { SceneView, Shot } from "../../../stage/scene";
import { stubContexts } from "../../../test/contexts";
import { createGraphicsCard } from "../../../test/graphicsCard";
import { createSight } from "../../../universe/camera";
import { drawFlatBall, type FlatBall } from "./ballFlat";
import {
  createBallScene,
  getAnswerShot,
  getErrorView,
  getOpening,
  getOpenShot,
  getWideCut,
  getWindowShot,
  PAIR_SHOT,
  placeBall,
  REACH,
} from "./ballScene";

const digits = createDigits(24, 19);
const picture = getPicture(digits, 0);
const right = digits.answers[0] ?? 0;
const net = new WindowNet({ seed: 5, batch: 12, steps: 10 });
const initial = net.numbers.slice();
for (let i = 0; i < 10; i += 1) net.train(digits);
const trained = net.numbers.slice();
// Include bright and dark connections even for this very small batch.
trained.fill(0.7, WIRES_START);
const answer = readDigit(trained, picture);
const step = learnOnce(trained, picture, right, 0.01, digits);
const error = getErrorView(answer.digit, right);

function view(gl: WebGL2RenderingContext, shot: Shot, isCalm = true): SceneView {
  const { distance, azimuth, elevation, target } = shot;
  return {
    ...createSight(
      {
        decades: Math.log10(distance * 1000),
        azimuth,
        elevation,
        target: target ?? [0, 0, 0],
        fold: 1,
      },
      { width: 800, height: 800, ratio: 1 },
      [0.5, 0.5],
    ),
    gl,
    seconds: 0,
    step: 0.1,
    isCalm,
    share: 1,
    quality: isCalm ? 3 : 0,
  };
}

it("leaves space for captions, including two networks on a narrow desktop", () => {
  expect(placeBall(PAIR_SHOT, { width: 380, height: 800 }, 360, REACH.pair).centre).toEqual([
    0.5, 0.27,
  ]);
  expect(placeBall(PAIR_SHOT, { width: 1600, height: 800 }, 400, REACH.window).centre).toEqual([
    0.66, 0.5,
  ]);
  const adjusted = placeBall(PAIR_SHOT, { width: 900, height: 800 }, 600, REACH.pair);
  expect(adjusted.centre[0]).toBeCloseTo(750 / 900);
  expect(adjusted.shot.distance).toBeGreaterThan(PAIR_SHOT.distance);
});

it("tracks training layers, open cuts, picked cells, corrections and comparisons on the same GPU", async () => {
  const card = createGraphicsCard();
  const { gl } = card;
  const scene = await createBallScene(gl, new AbortController().signal);
  if (!scene) throw new Error("Missing scene");
  const forward = view(gl, getOpenShot(right));
  const follow = vi.fn();
  scene.setFollower(follow);
  scene.draw(forward);
  expect(follow).not.toHaveBeenCalled();
  scene.setLayer(0, initial, 2);
  scene.setLayer(1, trained, 2);
  scene.setMoment(1, 1);
  expect(scene.isMoving()).toBe(true);
  for (let i = 0; i < 30; i += 1) scene.draw(view(gl, PAIR_SHOT, false));
  scene.setMoment(1);
  scene.draw(forward);
  expect(follow).toHaveBeenLastCalledWith(forward);
  expect(scene.find(forward, 0, 0)).toBeNull();
  expect(scene.find(view(gl, getAnswerShot(right)), 400, 400)).toMatchObject({
    kind: "answer",
    index: right,
    cell: null,
    moment: 1,
  });
  expect(scene.find(view(gl, getWindowShot(1)), 400, 400)).toMatchObject({
    kind: "window",
    index: 1,
  });
  expect(scene.getEdge(0)).toBeNull();
  scene.setCut(getWideCut(right));
  scene.setRings([0, 0.5, 1]);
  scene.setDigit(picture, answer, true);
  scene.setSwitchedOff(new Set([0, 1]));
  scene.setChosen(2);
  scene.setColumns(step.ratesBefore, right);
  for (let i = 0; i < 20; i += 1) scene.draw(view(gl, getOpenShot(right), false));
  expect(scene.getEdge(0)).not.toBeNull();
  expect(scene.getEdge(3)).toBeNull();
  expect(card.list("uniform1f")).toContainEqual(["uniform1f", "lamp", 1]);
  scene.setCut(error.cut);
  const correction = { step, right };
  scene.setCorrection(correction, 0.55);
  scene.draw(view(gl, error.shot));
  expect(card.list("uniform1f")).toContainEqual(["uniform1f", "changed", 1]);
  scene.setCorrection(correction);
  for (let i = 0; i < 40; i += 1) scene.draw(view(gl, error.shot, false));
  scene.setCorrection(null);
  scene.setDigit(null, null);
  scene.setColumns(null);
  scene.setChosen(null);
  scene.setCut(null);
  scene.draw(forward);
  scene.draw(forward);
  expect(scene.isMoving()).toBe(false);
  scene.setFollower(null);
  for (const side of ["both", "left", "right"] as const) {
    scene.setPair(initial, side);
    const before = card.list("drawArrays").length;
    scene.draw(view(gl, PAIR_SHOT));
    expect(card.list("drawArrays").length - before).toBe(side === "both" ? 2 : 1);
    expect(scene.find(forward, 400, 400)).toBeNull();
  }
  scene.setPair(null);
  scene.dispose();
  expect(card.getLeftovers()).toEqual([]);
});

it("also releases the optional cut program when loading is cancelled", async () => {
  const card = createGraphicsCard();
  const stop = new AbortController();
  stop.abort();
  expect(await createBallScene(card.gl, stop.signal)).toBeNull();
  expect(card.getLeftovers()).toEqual([]);
});

afterEach(() => {
  vi.useRealTimers();
});

it("draws actual RGBA pixels without WebGL and cancels superseded refinements", () => {
  vi.useFakeTimers();
  const images: Uint8ClampedArray[] = [];
  vi.stubGlobal(
    "ImageData",
    class {
      readonly data: Uint8ClampedArray;
      constructor(width: number, height: number) {
        this.data = new Uint8ClampedArray(width * height * 4);
        images.push(this.data);
      }
    },
  );
  const { calls } = stubContexts(400);
  const canvas = document.createElement("canvas");
  const closed: FlatBall = {
    layers: initial,
    moment: 0,
    opening: null,
    picture: null,
    answer: null,
    switchedOff: new Set(),
    view: PAIR_SHOT,
  };
  drawFlatBall(null, closed)();
  drawFlatBall(canvas, closed)();
  vi.advanceTimersByTime(200);
  expect(images).toHaveLength(0);
  const open: FlatBall = {
    layers: Float32Array.from([...initial, ...trained]),
    moment: 1,
    opening: getOpening(getWideCut(right)),
    picture,
    answer,
    switchedOff: new Set([0, 1, 2]),
    view: getOpenShot(right),
    rates: step.ratesBefore,
    right,
    rings: [0, 0.5, 1],
  };
  const changed: FlatBall = {
    ...open,
    view: error.shot,
    opening: getOpening(error.cut),
    surface: step.numbers,
    change: { windows: step.windows, factor: step.factor },
  };
  for (const ball of [closed, open, changed]) {
    const cancel = drawFlatBall(canvas, ball);
    vi.advanceTimersByTime(ball === changed ? 200 : 32);
    cancel();
  }
  expect(calls.get("putImageData")).toBe(4);
  expect(calls.get("drawImage")).toBe(4);
  expect(calls.get("arc")).toBeGreaterThan(0);
  expect(images[3]?.length).toBeGreaterThan(images[2]?.length ?? 0);
  for (const pixels of images) {
    expect(pixels[3]).toBe(0);
    expect(pixels.some((v, i) => i % 4 === 3 && v === 255)).toBe(true);
    expect(pixels.some((v, i) => i % 4 !== 3 && v > 50)).toBe(true);
  }
});
