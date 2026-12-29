import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAppState } from "../../app/appState";
import { stubContexts } from "../../test/contexts";
import RobotView from "./RobotView";

let notes: ReturnType<typeof stubContexts>;

beforeEach(() => {
  vi.useFakeTimers();
  notes = stubContexts(640, 595);
  Element.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
});

function open() {
  const view = render(<RobotView state={parseAppState("?view=robot")} update={() => undefined} />);
  return {
    ...view,
    figure: document.querySelector(".robot-figure") ?? document.body,
    wait: (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds)),
    count: () => notes.calls.get("drawArrays") ?? 0,
    getMood: () => document.querySelector(".robot")?.getAttribute("data-mood"),
  };
}

describe("the solid robot", () => {
  it("falls asleep on an idle page and wakes when approached", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { wait, getMood } = open();
    await wait(32000);
    expect(getMood()).toBe("sleep");
    fireEvent.pointerMove(window, { clientX: 80, clientY: 130 });
    expect(getMood()).toBe("idle");
    fireEvent.click(screen.getByRole("button", { name: "Schlafen" }));
    await wait(32000);
    fireEvent.pointerMove(window, { clientX: 100, clientY: 100 });
    expect(getMood()).toBe("sleep");
  });
  it("replaces the drawing where the browser can show it", async () => {
    const { wait, count, unmount } = open();
    expect(document.querySelector(".robot-canvas")).not.toBeNull();
    expect(document.querySelector(".robot-drawing")).not.toBeNull();
    await wait(100);
    expect(document.querySelector(".robot-drawing")).toBeNull();
    expect(count()).toBeGreaterThan(50);
    unmount();
    expect(notes.calls.get("deleteProgram")).toBe(4);
  });

  it("falls back to the drawing without WebGL", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    open();
    expect(document.querySelector(".robot-canvas")).toBeNull();
    expect(document.querySelector(".robot-drawing")).not.toBeNull();
  });

  it("shows on its belly what it is busy with", async () => {
    const { wait } = open();
    await wait(60);
    expect(notes.texts).toContain("Hallo!");
    for (const name of ["Lachen", "Tanzen", "Drehen", "Malen", "Schlafen"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      await wait(120);
    }
    expect(notes.texts).toContain("Ha ha!");
    for (const spot of [/^Antenne/, /^Augen/, /^Ohr/, /^Mund/, /^Herz/, /^Bauch/, /^Hand\./]) {
      fireEvent.click(screen.getByRole("button", { name: spot }));
      await wait(1_400);
    }
    // The numbers of the calculation.
    expect([...notes.texts].filter((text) => /^\d+$/.test(text)).length).toBeGreaterThan(20);
  });

  it("can be turned by hand, and that is not a touch", async () => {
    const { figure, wait, getMood } = open();
    await wait(3_400);
    expect(getMood()).toBe("idle");
    const belly = screen.getByRole("button", { name: /^Bauch/ });
    fireEvent.pointerDown(belly, { pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(figure, { pointerId: 1, clientX: 203 });
    fireEvent.pointerMove(figure, { pointerId: 1, clientX: 290 });
    await wait(50);
    fireEvent.pointerUp(figure, { pointerId: 1, clientX: 290 });
    fireEvent.click(belly);
    expect(getMood()).toBe("idle");
    await wait(4_000);
    // A touch without a way is one.
    fireEvent.pointerDown(belly, { pointerId: 1, clientX: 200 });
    fireEvent.pointerUp(figure, { pointerId: 1, clientX: 200 });
    fireEvent.click(belly);
    expect(getMood()).toBe("compute");
  });

  it("stands still when it is told to, but still changes its pose", async () => {
    const { wait, count } = open();
    fireEvent.click(screen.getByRole("button", { name: "Bewegung anhalten" }));
    await wait(100);
    const resting = count();
    await wait(300);
    expect(count()).toBe(resting);
    fireEvent.click(screen.getByRole("button", { name: "Tanzen" }));
    expect(count()).toBeGreaterThan(resting);
  });
});
