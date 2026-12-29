import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUBS } from "../../domain/hubs";
import { CABLES } from "../../domain/network";
import { stubContexts } from "../../test/contexts";
import { CableGlobe } from "./CableGlobe";
import { CABLE_CURVES } from "./globeRenderer";
import { SphereCamera, toPoint, type Points } from "./sphere";

const SIZE = 500;
const RADIUS = SIZE * 0.435;

/** Where a point of the globe is at the beginning. */
function findPoint(points: Points, offset = 0) {
  const camera = new SphereCamera();
  camera.lookAt([-26, 33]);
  camera.project(points, offset);
  return { clientX: SIZE / 2 + camera.x * RADIUS, clientY: SIZE / 2 - camera.y * RADIUS };
}

/** Where the middle of a cable is at the beginning. */
function findCable(name: string) {
  const index = CABLES.findIndex((cable) => cable.name === name);
  const curve = CABLE_CURVES[index]?.[0] ?? new Float32Array();
  return findPoint(curve, Math.floor(curve.length / 6) * 3);
}

let texts: Set<string>;
let calls: Map<string, number>;
const MIDDLE = { clientX: SIZE / 2, clientY: SIZE / 2 };

beforeEach(() => {
  vi.useFakeTimers();
  ({ texts, calls } = stubContexts(SIZE));
  HTMLCanvasElement.prototype.setPointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

function open() {
  render(<CableGlobe />);
  const globe = screen.getByRole("application");
  const wait = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));
  return {
    globe,
    wait,
    isZoomed: () => document.querySelector("[data-zoomed]") !== null,
    readCard: () => document.querySelector(".cables-card")?.textContent,
    /** Returns whether the page may scroll. */
    roll: async (deltaY: number, more: WheelEventInit = {}) => {
      const mayScroll = fireEvent.wheel(globe, { ...MIDDLE, deltaY, ...more });
      await wait(700);
      return mayScroll;
    },
  };
}

describe("the globe of the cables", () => {
  it("recovers its canvas and distinguishes two-finger gestures from page scrolling", async () => {
    const { globe, wait, isZoomed } = open();
    const programs = calls.get("createProgram") ?? 0;
    expect(fireEvent(globe, new Event("webglcontextlost", { cancelable: true }))).toBe(false);
    fireEvent(globe, new Event("webglcontextrestored"));
    expect(calls.get("createProgram")).toBeGreaterThan(programs);
    expect(fireEvent.touchMove(globe, { touches: [{}] })).toBe(true);
    expect(fireEvent.touchMove(globe, { touches: [{}, {}] })).toBe(false);
    fireEvent.pointerMove(globe, { ...findCable("Firmina"), pointerType: "touch" });
    expect(document.querySelector(".tooltip")).toBeNull();
    fireEvent.pointerDown(globe, { ...MIDDLE, button: 2, pointerId: 9 });
    fireEvent.pointerUp(globe, { ...MIDDLE, pointerId: 9 });
    fireEvent.doubleClick(globe, findCable("Firmina"));
    expect(isZoomed()).toBe(false);
    fireEvent.doubleClick(globe, { clientX: 1, clientY: 1 });
    await wait(600);
    expect(isZoomed()).toBe(true);
  });

  it("draws, and stops drawing when it is told to", async () => {
    const { wait } = open();
    await wait(200);
    const count = () => calls.get("drawArrays") ?? 0;
    const before = count();
    expect(before).toBeGreaterThan(CABLES.length);
    fireEvent.click(screen.getByRole("button", { name: "Globus anhalten" }));
    await wait(100);
    const resting = count();
    await wait(500);
    expect(count()).toBe(resting);
  });

  it("names a cable under the pointer, and a click explains it", async () => {
    const { globe, wait, readCard } = open();
    const spot = findCable("Firmina");
    fireEvent.pointerMove(globe, { pointerId: 1, ...spot });
    expect(document.querySelector(".tooltip")).toHaveTextContent("Kabel FirminaGoogle");
    fireEvent.pointerDown(globe, { pointerId: 1, ...spot });
    fireEvent.pointerUp(globe, { pointerId: 1, ...spot });
    expect(readCard()).toContain("Brasilien, Uruguay, Argentinien");
    await wait(2_500);
    expect(texts).toContain("Las Toninas");
    fireEvent.click(screen.getByRole("button", { name: "Auswahl aufheben" }));
    expect(readCard()).toContain("Wähle ein Kabel");
    fireEvent.pointerLeave(globe, { pointerId: 1 });
    expect(document.querySelector(".tooltip")).toBeNull();
  });

  it("does not take a drag for a click", async () => {
    const { globe, wait, readCard } = open();
    const spot = findCable("Firmina");
    fireEvent.pointerDown(globe, { pointerId: 1, ...spot });
    fireEvent.pointerMove(globe, { pointerId: 1, clientX: spot.clientX + 60, clientY: 250 });
    await wait(60);
    fireEvent.pointerUp(globe, { pointerId: 1, ...spot });
    expect(readCard()).toContain("Wähle einen Knoten");
  });

  it("names a hub under the pointer, and a click tells how much passes through it", async () => {
    const { globe, wait, readCard } = open();
    const spot = findPoint(Float32Array.from(toPoint(HUBS[0]?.place ?? [0, 0])));
    fireEvent.pointerMove(globe, { pointerId: 1, ...spot });
    expect(document.querySelector(".tooltip")).toHaveTextContent(
      "Frankfurt am MainInternetknoten DE-CIX",
    );
    fireEvent.pointerDown(globe, { pointerId: 1, ...spot });
    fireEvent.pointerUp(globe, { pointerId: 1, ...spot });
    expect(readCard()?.replaceAll("\u00A0", " ")).toContain("22,4 Tbit/s (Stand Dezember 2026)");
    expect(readCard()).toContain("Platz 2");
    await wait(3_000);
    expect(texts).toContain("Amsterdam");
    // The same name in the list takes the choice back.
    fireEvent.click(screen.getByRole("button", { name: "Frankfurt" }));
    expect(readCard()).toContain("Wähle einen Knoten");
  });

  it("changes between hubs and cables", () => {
    const { readCard } = open();
    fireEvent.click(screen.getByRole("button", { name: "Hongkong" }));
    expect(readCard()).toContain("HKIX");
    fireEvent.click(screen.getByRole("button", { name: "Seekabel" }));
    expect(readCard()).toContain("Wähle ein Kabel");
    fireEvent.click(screen.getByRole("button", { name: "Echo" }));
    expect(readCard()).toContain("Google und Meta");
    fireEvent.click(screen.getByRole("button", { name: "Amazon" }));
    expect(readCard()).toContain("Wähle ein Kabel");
    fireEvent.click(screen.getByRole("button", { name: "Knotenpunkte" }));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Wo läuft das Internet");
  });

  it("zooms with the wheel, and lets the page scroll when there is nothing to zoom out of", async () => {
    const { roll, isZoomed } = open();
    expect(await roll(120)).toBe(true);
    expect(isZoomed()).toBe(false);
    expect(await roll(-240)).toBe(false);
    expect(isZoomed()).toBe(true);
    for (let turn = 0; turn < 4; turn += 1) await roll(240);
    expect(isZoomed()).toBe(false);
    // Two fingers on a touchpad.
    expect(await roll(-20, { ctrlKey: true })).toBe(false);
    expect(isZoomed()).toBe(true);
  });

  it("leaves a scroll alone that began elsewhere", () => {
    const { globe } = open();
    fireEvent.wheel(document.body, { deltaY: -100 });
    expect(fireEvent.wheel(globe, { ...MIDDLE, deltaY: -100 })).toBe(true);
  });

  it("zooms with two fingers", async () => {
    const { globe, wait, isZoomed } = open();
    fireEvent.pointerDown(globe, { pointerId: 1, clientX: 220, clientY: 250 });
    fireEvent.pointerDown(globe, { pointerId: 2, clientX: 280, clientY: 250 });
    fireEvent.pointerMove(globe, { pointerId: 2, clientX: 400, clientY: 250 });
    await wait(50);
    expect(isZoomed()).toBe(true);
    fireEvent.pointerUp(globe, { pointerId: 2, clientX: 400, clientY: 250 });
    fireEvent.pointerUp(globe, { pointerId: 1, clientX: 220, clientY: 250 });
    fireEvent.click(screen.getByRole("button", { name: "Ganze Erde zeigen" }));
    await wait(2_000);
    expect(isZoomed()).toBe(false);
  });

  it("obeys keys and buttons", async () => {
    const { globe, wait, isZoomed } = open();
    expect(fireEvent.keyDown(globe, { key: "ArrowLeft" })).toBe(false);
    expect(fireEvent.keyDown(globe, { key: "Tab" })).toBe(true);
    fireEvent.keyDown(globe, { key: "+" });
    await wait(700);
    expect(isZoomed()).toBe(true);
    fireEvent.keyDown(globe, { key: "-" });
    await wait(700);
    expect(isZoomed()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Näher heran" }));
    await wait(700);
    expect(isZoomed()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Weiter weg" }));
    fireEvent.keyDown(globe, { key: "0" });
    await wait(2_000);
    expect(isZoomed()).toBe(false);
  });

  it("jumps instead of flying where motion is unwanted", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        Object.assign(new EventTarget(), { matches: true, media: query }) as MediaQueryList,
    );
    const { isZoomed } = open();
    expect(screen.queryByRole("button", { name: "Globus anhalten" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Seekabel" }));
    fireEvent.click(screen.getByRole("button", { name: "MAREA" }));
    expect(isZoomed()).toBe(true);
    expect(texts).toContain("Bilbao");
  });
});
