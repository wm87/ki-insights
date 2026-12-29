import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CELLS, getAnswerCell, getWindowCell, isOpened } from "../../../domain/learning/glassBall";
import { findWindowsOf, WIRES_START } from "../../../domain/learning/windowNet";
import { ballCommands, quickNumbers } from "../../../test/ballWork";
import BallExhibit from "./BallExhibit";
import { getErrorView, getOpening, getOpenShot, getWideCut, getWindowShot } from "./ballScene";
import { findMoment } from "./ballStore";
import { chooseMoments, LESSON } from "./ballTask";
import { sayNumber, sayShare } from "./ballTexts";

vi.mock("../../../lib/backgroundWork", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  startBackgroundWork: (await import("../../../test/ballWork")).startQuickBall,
}));

async function open() {
  const props = { onSettled: vi.fn(), goTo: vi.fn(), openLanguage: vi.fn() };
  render(<BallExhibit change="cut" isCalm stage={null} {...props} />);
  await screen.findByText(/hat eben auf deinem Gerät gelernt/);
  // Without a stage the film is over at once, and the first digit is there.
  await screen.findByText(/^Es sieht eine/);
  return { ...props, user: userEvent.setup() };
}
const press = (name: string) => screen.getByRole("button", { name });
const getTrainings = () => ballCommands.filter(({ kind }) => kind === "train");

describe("the glass ball", () => {
  it("shows a finished training with an opened ball and a digit", async () => {
    const { onSettled } = await open();
    expect(screen.getByRole("status")).toHaveTextContent("in 4,2 Sekunden");
    expect(press("Schließen")).toBeEnabled();
    expect(press("Drei")).toHaveAttribute("aria-pressed", "true");
    await waitFor(
      () => {
        expect(onSettled).toHaveBeenCalled();
      },
      { timeout: 4000 },
    );
  });

  it("says what the network sees in every digit that is chosen", async () => {
    const { user } = await open();
    await user.click(press("Null"));
    expect(screen.getByText(/^Es sieht eine Null und ist zu \d+\s% sicher\.$/)).toBeVisible();
    await user.click(press("Andere Ziffer"));
    expect(press("Null")).toHaveAttribute("aria-pressed", "false");
  });

  it("goes back to any moment without learning again", async () => {
    await open();
    const slider = screen.getByRole("slider", { name: /Lernschritt/ });
    fireEvent.change(slider, { target: { value: "0" } });
    expect(slider).toHaveAttribute("aria-valuetext", "0 von 900: 10 von 100 richtig");
    fireEvent.change(slider, { target: { value: slider.getAttribute("max") } });
    expect(slider.getAttribute("aria-valuetext")).toMatch(/^900 von 900: /);
    expect(getTrainings()).toHaveLength(1);
  });

  it("tells what is lost without the windows of a digit", async () => {
    const { user } = await open();
    await user.click(press("Eins"));
    await user.click(press("Die Eins ausschalten"));
    const { size } = findWindowsOf(quickNumbers, 1);
    const text = await screen.findByText(/^Wir haben die/);
    expect(text).toHaveTextContent(`Wir haben die ${size} Fenster abgeschaltet`);
    await user.click(press("Alle wieder einschalten"));
    expect(screen.queryByText(/^Wir haben die/)).not.toBeInTheDocument();
  });

  it("lets windows be chosen one after the other, with the way of their strongest wire", async () => {
    const { user } = await open();
    const chooser = within(screen.getByRole("group", { name: "Fenster wählen" }));
    await user.click(chooser.getByRole("button", { name: "Nächstes Fenster" }));
    expect(chooser.getByText("Fenster 1 von 150")).toBeVisible();
    expect(screen.getByText(/^Ein Neuron aus der Nähe/)).toBeVisible();
    expect(screen.getByText(/stärkster Draht führt zur|keinen Draht/)).toBeVisible();
    await user.click(chooser.getByRole("button", { name: "Voriges Fenster" }));
    expect(chooser.getByText("Fenster 150 von 150")).toBeVisible();
    await user.click(chooser.getByRole("button", { name: "Ganze Kugel" }));
    expect(screen.queryByText(/^Ein Neuron aus der Nähe/)).not.toBeInTheDocument();
  });

  it("turns a six by hand", async () => {
    const { user } = await open();
    await user.click(press("Ziffer drehen"));
    fireEvent.change(screen.getByRole("slider", { name: /Ziffer drehen/ }), {
      target: { value: "180" },
    });
    expect(screen.getByText(/^Du drehst eine Sechs/)).toHaveTextContent(
      "Den Satz „Das kenne ich nicht“ hat ihm niemand gegeben.",
    );
  });

  it("compares two networks with the numbers of this device", async () => {
    const { user } = await open();
    await user.click(press("Auswendig oder übertragen"));
    const text = await screen.findByText(/^Zwei gleiche Netze/);
    expect(text).toHaveTextContent("Bei neuen Ziffern trifft das linke 54 %");
  });

  it("leads on to the error", async () => {
    const { user, goTo } = await open();
    await user.click(press("Weiter: Wie lernt so ein Netz aus einem Fehler?"));
    expect(goTo).toHaveBeenCalledWith("error");
  });

  it("keeps the words away from the picture while a hand works on a small window", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        Object.assign(new EventTarget(), {
          matches: query.includes("width < 48rem"),
          media: query,
        }) as MediaQueryList,
    );
    const { user } = await open();
    const actions = press("Drei").closest(".ball-actions");
    expect(actions).not.toHaveAttribute("data-at-work");
    await user.click(press("Zwei"));
    expect(actions).toHaveAttribute("data-at-work");
    // Whoever scrolls on wants to read again.
    vi.spyOn(performance, "now").mockReturnValue(performance.now() + 5000);
    Object.defineProperty(window, "scrollY", { value: 400, configurable: true });
    act(() => {
      fireEvent.scroll(window);
    });
    expect(actions).not.toHaveAttribute("data-at-work");
    vi.restoreAllMocks();
  });
});

describe("the views of the ball", () => {
  const digits = Array.from({ length: 10 }, (_, digit) => digit);
  const getDirection = (digit: number) => CELLS[getAnswerCell(digit)]?.direction ?? [0, 0, 1];
  const dot = (one: readonly number[], other: readonly number[]) =>
    one.reduce((sum, value, axis) => sum + value * (other[axis] ?? 0), 0);
  const getEye = ({ azimuth, elevation }: { azimuth: number; elevation: number }) => [
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth),
  ];

  it.each(digits)("shows the answer %i beside the opening and not in it", (digit) => {
    expect(isOpened(getDirection(digit), getOpening(getWideCut(digit)))).toBe(false);
    // From four radii away everything is visible that faces the eye by more than a quarter.
    expect(dot(getEye(getOpenShot(digit)), getDirection(digit))).toBeGreaterThan(0.25);
  });

  it("keeps all ten columns while a mistake is shown", () => {
    for (const said of digits) {
      for (const right of digits) {
        if (said === right) continue;
        const { cut } = getErrorView(said, right);
        for (const digit of digits) {
          expect(isOpened(getDirection(digit), getOpening(cut))).toBe(false);
        }
      }
    }
  });

  it("flies right over a window", () => {
    const eye = getEye(getWindowShot(77));
    expect(dot(eye, CELLS[getWindowCell(77)]?.direction ?? [])).toBeCloseTo(1, 6);
  });
});

describe("the words for numbers", () => {
  it("say everything and nothing only if that is what was measured", () => {
    expect([1, 0.9996, 0.5, 0.0004, 0].map(sayShare)).toEqual(["100", "99", "50", "1", "0"]);
  });

  it("write the numbers of the network with a real minus and a comma", () => {
    expect(sayNumber(-0.1234)).toBe("\u22120,123");
    expect(sayNumber(quickNumbers[WIRES_START] ?? 0)).toMatch(/^\u2212?\d,\d{3}$/);
  });
});

describe("the kept moments", () => {
  it("are 62 from the first to the last step, closer together at the beginning", () => {
    const steps = chooseMoments(64);
    expect(steps).toHaveLength(62);
    expect([steps[0], steps.at(-1)]).toEqual([0, LESSON.steps]);
    expect((steps[31] ?? 0) - (steps[30] ?? 0)).toBeLessThan((steps[61] ?? 0) - (steps[60] ?? 0));
  });

  it("tell where any step lies between them", () => {
    const steps = Uint16Array.of(0, 10, 30);
    expect([0, 5, 10, 25, 30].map((step) => findMoment({ steps }, step))).toEqual([
      0, 0.5, 1, 1.75, 2,
    ]);
  });
});
