import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PointerHandler, SceneStage } from "../../../stage/scene";
import { createSight } from "../../../universe/camera";
import ErrorExhibit from "../error/ErrorExhibit";
import BallExhibit from "./BallExhibit";
import { getWindowShot, type BallScene, type BallTarget } from "./ballScene";

vi.mock("../../../lib/backgroundWork", async (load) => ({
  ...(await load<object>()),
  startBackgroundWork: (await import("../../../test/ballWork")).startQuickBall,
}));

function setup() {
  const sight = createSight(
    { decades: Math.log10(4000), azimuth: 0, elevation: 0, target: [0, 0, 0], fold: 1 },
    { width: 1200, height: 800, ratio: 1 },
    [0.66, 0.5],
  );
  const scene = {
    setRings: vi.fn(),
    setLayer: vi.fn<BallScene["setLayer"]>(),
    setMoment: vi.fn(),
    setDigit: vi.fn(),
    setCut: vi.fn(),
    setPair: vi.fn(),
    setSwitchedOff: vi.fn(),
    setChosen: vi.fn(),
    setColumns: vi.fn(),
    setCorrection: vi.fn<BallScene["setCorrection"]>(),
    showStep: vi.fn(),
    find: vi.fn<() => BallTarget | null>(),
    setFollower: vi.fn<BallScene["setFollower"]>(),
    getEdge: vi.fn<BallScene["getEdge"]>((moment) => [moment / 100, 0, 0]),
  };
  const stage = {
    load: vi.fn(() => Promise.resolve(scene)),
    setPointerHandler: vi.fn<(handler: PointerHandler | null) => void>(),
    setCentre: vi.fn(),
    show: vi.fn(),
    fly: vi.fn(),
    getSight: () => sight,
    setDrift: vi.fn(),
    wake: vi.fn(),
  };
  const props = {
    stage: stage as unknown as SceneStage,
    change: "cut" as const,
    isCalm: true,
    onSettled: vi.fn(),
    goTo: vi.fn(),
    openLanguage: vi.fn(),
  };
  const point = (kind: "tap" | "hover" | "leave", target: BallTarget | null) => {
    scene.find.mockReturnValue(target);
    const handler = stage.setPointerHandler.mock.lastCall?.[0];
    if (!handler) throw new Error("Missing handler");
    act(() => {
      handler({ kind, x: 40, y: 20 }, sight);
    });
  };
  const follow = () => {
    const update = scene.setFollower.mock.lastCall?.[0];
    if (!update) throw new Error("Missing labels");
    update(sight);
  };
  return { props, point, stage, scene, follow };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("keeps timeline labels attached, supports picking and tears down the two-ball comparison", async () => {
  const { props, point, stage, scene, follow } = setup();
  const { container, unmount } = render(<BallExhibit {...props} />);
  await screen.findByText(/^Es sieht eine/);
  await waitFor(() => {
    expect(scene.setLayer).toHaveBeenCalled();
  });
  expect(scene.setRings).toHaveBeenCalledOnce();
  follow();
  expect(container.querySelector<HTMLElement>(".ball-marks span")?.style.opacity).toBe("1");
  point("hover", { kind: "window", index: 3, cell: 2, moment: 0 });
  expect(container.querySelector(".ball-finding")).toHaveTextContent("Lernschritt 0");
  expect(scene.setChosen).toHaveBeenLastCalledWith(3);
  point("tap", { kind: "answer", index: 2, cell: null, moment: 0 });
  expect(container.querySelector(".ball-finding")).toHaveTextContent("Zwei");
  point("tap", { kind: "window", index: 3, cell: null, moment: 0 });
  expect(stage.fly).toHaveBeenLastCalledWith(getWindowShot(3));
  point("leave", null);
  expect(container.querySelector(".ball-finding")).toBeNull();
  click("Ganze Kugel");
  click("Auswendig oder übertragen");
  await screen.findByText(/^Zwei gleiche Netze/);
  follow();
  expect(container.querySelectorAll(".ball-marks[data-pair] span")).toHaveLength(2);
  expect(scene.setPair).toHaveBeenLastCalledWith(expect.any(Float32Array), "both");
  unmount();
  expect(scene.setPair).toHaveBeenLastCalledWith(null);
  expect(scene.setFollower).toHaveBeenLastCalledWith(null);
  expect(stage.setPointerHandler).toHaveBeenLastCalledWith(null);
});

it("shows a real correction on the stage, inspects the changed cells and restores the original weights", async () => {
  const { props, point, stage, scene } = setup();
  const { container, unmount } = render(<ErrorExhibit {...props} />);
  await screen.findByText(/^Das fertige Netz sieht diese Ziffer/);
  await waitFor(() => {
    expect(scene.setColumns).toHaveBeenCalled();
  });
  const last = scene.setLayer.mock.lastCall;
  if (!last) throw new Error("Weights missing");
  const cell = { kind: "window", index: 2, cell: 1, moment: last[0] } as const;
  point("hover", { ...cell, kind: "answer", cell: null });
  expect(container.querySelector(".ball-finding")).toHaveTextContent("%");
  point("leave", null);
  click("Einen Schritt lernen");
  await screen.findByText(/^Jetzt wird zurückgerechnet/);
  const correction = scene.setCorrection.mock.lastCall;
  expect(correction?.[0]?.step.moved).toBeGreaterThan(0);
  expect(correction?.[1]).toBeTypeOf("number");
  click("Nachher");
  expect(scene.showStep).toHaveBeenCalled();
  point("tap", cell);
  expect(container.querySelector(".ball-finding span")).toHaveTextContent(/\d/);
  expect(stage.fly).toHaveBeenLastCalledWith(getWindowShot(2));
  point("hover", { ...cell, moment: 0 });
  expect(container.querySelector(".ball-finding span")).toBeNull();
  unmount();
  expect(scene.setLayer).toHaveBeenLastCalledWith(...last);
  expect(scene.setColumns).toHaveBeenLastCalledWith(null);
  expect(scene.setCorrection).toHaveBeenLastCalledWith(null);
  expect(stage.setPointerHandler).toHaveBeenLastCalledWith(null);
});
