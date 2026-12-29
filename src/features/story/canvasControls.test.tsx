import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_STATE } from "../../app/appState";
import { MODELS } from "../../domain/models";
import { DESTINATIONS } from "../../domain/network";
import { stubDialogs } from "../../test/dialogs";
import { useElementWidth } from "../../ui/charts/useElementWidth";
import { createRide } from "../network/ride";
import { useRide } from "../network/useRide";
import type { HighwayRenderer } from "../network/highwayRenderer";
import StoryView from "./StoryView";
import { createStoryTimeline } from "./storyTimeline";
import { useStoryPlayer } from "./useStoryPlayer";

const renderer = { draw: vi.fn(), resize: vi.fn(), findModel: vi.fn<() => number>() };
const highway = { draw: vi.fn<HighwayRenderer["draw"]>(), resize: vi.fn() };
vi.mock(import("./journeyRenderer"), () => ({ createJourneyRenderer: () => renderer }));
vi.mock(import("../network/highwayRenderer"), () => ({ createHighwayRenderer: () => highway }));
const disconnect = vi.fn();
let resize: () => void;
beforeEach(() => {
  stubDialogs();
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(measure: () => void) {
        resize = measure;
      }
      observe() {
        resize();
      }
      disconnect = disconnect;
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
});

it("zooms the story in lines and pixels but leaves scrolling and dialogs alone", () => {
  const { container, unmount } = render(
    <StoryView heading="Start" state={DEFAULT_STATE} update={vi.fn()} />,
  );
  const canvas = container.querySelector("canvas");
  if (!canvas) throw new Error("Missing canvas");
  expect(renderer.resize).toHaveBeenCalled();
  expect(fireEvent.wheel(canvas, { deltaY: 10, ctrlKey: true })).toBe(true);
  expect(fireEvent.wheel(canvas, { deltaY: 10, deltaMode: 1 })).toBe(false);
  expect(Number(screen.getByRole("slider").getAttribute("max"))).toBeGreaterThan(0);
  expect(fireEvent.wheel(canvas, { deltaY: -1000 })).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: /^Kapitel / }));
  expect(fireEvent.wheel(canvas, { deltaY: 100 })).toBe(true);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: /Und der Mensch/ }),
  );
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Und der Mensch?");
  for (const known of [true, false]) {
    const index = MODELS.findIndex((model) => (model.decades !== null) === known);
    renderer.findModel.mockReturnValue(index);
    fireEvent.pointerMove(canvas, { clientX: 240, clientY: 100 });
    expect(container).toHaveTextContent(MODELS[index]?.name ?? "missing");
    fireEvent.pointerLeave(canvas);
  }
  renderer.findModel.mockReturnValue(-1);
  fireEvent.pointerDown(canvas);
  expect(renderer.findModel).toHaveBeenCalledTimes(3);
  unmount();
  expect(disconnect).toHaveBeenCalled();
});

it("stops at the end and starts at zero on replay", () => {
  const timeline = createStoryTimeline([{ year: 2000, hold: 0.1, travel: 0 }], () => 1);
  const draw = vi.fn();
  const { result } = renderHook(() => useStoryPlayer(timeline, true, draw));
  act(() => {
    vi.advanceTimersByTime(250);
  });
  expect(result.current.isFinished).toBe(true);
  expect(result.current.isPlaying).toBe(false);
  act(() => {
    result.current.toggle();
  });
  expect(draw).toHaveBeenLastCalledWith(timeline.getFrame(0), 0);
  expect(result.current.isPlaying).toBe(true);
  act(() => {
    result.current.pause();
  });
  expect(result.current.isPlaying).toBe(false);
  expect(timeline.getFrame(NaN).stop).toBe(0);
});

it("steers only when the road has a width and recentres on release", () => {
  const trip = createRide(DESTINATIONS[0]);
  const frame = vi.fn();
  function Road() {
    const { canvasRef, steer, letGo } = useRide(trip, false, frame);
    return <canvas ref={canvasRef} onPointerMove={steer} onPointerLeave={letGo} />;
  }
  const { container, unmount } = render(<Road />);
  const road = container.querySelector("canvas");
  if (!road) throw new Error("No road");
  fireEvent.pointerMove(road, { clientX: 10 });
  vi.spyOn(road, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
  fireEvent.pointerMove(road, { clientX: 100 });
  act(() => {
    vi.advanceTimersByTime(200);
  });
  const turn = highway.draw.mock.lastCall?.[3] ?? 0;
  expect(turn).toBeGreaterThan(0);
  fireEvent.pointerLeave(road);
  act(() => {
    vi.advanceTimersByTime(200);
  });
  expect(highway.draw.mock.lastCall?.[3]).toBeLessThan(turn);
  expect(highway.resize).toHaveBeenCalled();
  unmount();
});

it("keeps the previous chart width until a nonzero measurement arrives", () => {
  const empty = renderHook(() => useElementWidth(123));
  expect(empty.result.current[1]).toBe(123);
  function Chart() {
    const [ref, width] = useElementWidth<HTMLDivElement>(100);
    return <div ref={ref}>{width}</div>;
  }
  render(<Chart />);
  vi.spyOn(screen.getByText("100"), "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 356.6, 90),
  );
  act(() => {
    resize();
  });
  expect(screen.getByText("357")).toBeVisible();
});
