import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  getPicture,
  isGoodLesson,
  learnOnce,
  listErrors,
  type StepResult,
} from "../../../domain/learning/oneStep";
import { readDigit, testNumbers } from "../../../domain/learning/windowNet";
import { ballTest, quickNumbers } from "../../../test/ballWork";
import { canShowBoth } from "../ball/ballScene";
import { nameDigit, sayShare } from "../ball/ballTexts";
import ErrorExhibit from "./ErrorExhibit";
import { describeSize, describeWindowChange, judgeStep, sayLargest } from "./errorTexts";
import { SIZES, START_PLACE } from "./useError";

vi.mock("../../../lib/backgroundWork", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  startBackgroundWork: (await import("../../../test/ballWork")).startQuickBall,
}));

const known = testNumbers(quickNumbers, ballTest);
const errors = listErrors(quickNumbers, ballTest);
const good = errors.find((index) => {
  const prediction = readDigit(quickNumbers, getPicture(ballTest, index));
  return (
    canShowBoth(prediction.digit, ballTest.answers[index] ?? 0) &&
    isGoodLesson(quickNumbers, ballTest, index, known.all)
  );
});
if (good === undefined) throw new Error("Missing example with both digits visible");
const digit = ballTest.answers[good] ?? 0;
const learn = (size: number) =>
  learnOnce(quickNumbers, getPicture(ballTest, good), digit, size, ballTest);

async function open() {
  const props = { onSettled: vi.fn(), goTo: vi.fn(), openLanguage: vi.fn() };
  render(<ErrorExhibit change="cut" isCalm stage={null} {...props} />);
  await screen.findByText(/^Das fertige Netz sieht diese Ziffer/);
  return { ...props, user: userEvent.setup() };
}
const press = (name: string) => screen.getByRole("button", { name });
const getSlider = () => screen.getByRole("slider", { name: /Schrittweite/ });
const getColumn = (place: number) =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[place]?.textContent);

describe("the error", () => {
  it("begins with a digit that the network really gets wrong", async () => {
    await open();
    const { digit: said, shares } = readDigit(quickNumbers, getPicture(ballTest, good));
    const text = screen.getByText(/^Das fertige Netz sieht diese Ziffer/);
    expect(text).toHaveTextContent(`sagt: ${nameDigit(said)}, zu ${sayShare(shares[said] ?? 0)} %`);
    expect(text).toHaveTextContent(`Falsch, es ist eine ${nameDigit(digit)}.`);
  });

  it("learns one step with the keyboard alone and says what that has changed", async () => {
    const { user } = await open();
    press("Einen Schritt lernen").focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText(/^Jetzt wird zurückgerechnet/)).toBeVisible();
    press("Nachher").focus();
    await user.keyboard("{Enter}");
    const { after, moved } = learn(0.01);
    const text = await screen.findByText(/^Jetzt sagt es/);
    expect(text).toHaveTextContent(`Jetzt sagt es ${nameDigit(after.digit)}`);
    expect(text).toHaveTextContent(`${moved.toLocaleString("de-DE")} von 46.810 Zahlen`);
  });

  it("follows the slider and shows all ten digits as a table", async () => {
    await open();
    expect(getColumn(0)).toEqual([...Array.from(known.rates, sayShare), sayShare(known.all)]);
    const place = SIZES.length - 1;
    fireEvent.change(getSlider(), { target: { value: String(place) } });
    const step = learn(SIZES[place] ?? 0);
    await waitFor(() => {
      expect(getColumn(1)).toEqual([
        ...Array.from(step.ratesAfter, sayShare),
        sayShare(step.allAfter),
      ]);
    });
    expect(getSlider()).toHaveAttribute("aria-valuetext", describeSize(0.3, step.allAfter));
    expect(screen.getByText(judgeStep(step, digit, known.all))).toBeVisible();
  });

  it("goes back to the untouched network", async () => {
    const { user } = await open();
    expect(press("Zurück zum Anfang")).toBeDisabled();
    fireEvent.change(getSlider(), { target: { value: "50" } });
    await screen.findByText(/Geändert haben sich/);
    press("Zurück zum Anfang").focus();
    await user.keyboard("{Enter}");
    expect(screen.queryByText(/Geändert haben sich/)).not.toBeInTheDocument();
    expect(getSlider()).toHaveValue(String(START_PLACE));
  });

  it("goes on to another mistake", async () => {
    const { user } = await open();
    const before = screen.getByText(/^Das fertige Netz sieht diese Ziffer/).textContent;
    press("Nächster Fehler").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.getByText(/^Das fertige Netz sieht/).textContent).not.toBe(before);
    });
  });

  it("tells how a window has changed", async () => {
    const { user } = await open();
    fireEvent.change(getSlider(), { target: { value: String(START_PLACE) } });
    fireEvent.change(getSlider(), { target: { value: "40" } });
    await screen.findByText(/Geändert haben sich/);
    await user.click(press("Nächstes Fenster"));
    expect(screen.getByText(describeWindowChange(learn(SIZES[40] ?? 0), 0))).toBeVisible();
  });

  it("leads on to the language models", async () => {
    const { user, openLanguage } = await open();
    await user.click(press("Weiter zu den Sprachmodellen"));
    expect(openLanguage).toHaveBeenCalled();
  });
});

describe("the words about a step", () => {
  const step = learn(0.01);
  const judge = (news: Partial<StepResult>) => judgeStep({ ...step, ...news }, digit, 0.97);
  const right = { ...step.after, digit };
  const wrong = { ...step.after, digit: (digit + 1) % 10 };

  it("follow the numbers and not the size", () => {
    expect(judge({ after: wrong, allAfter: 0.97, sameShare: 0.1 })).toMatch(/winziger Schritt/);
    expect(judge({ after: right, allAfter: 0.96, sameShare: 0.1 })).toMatch(/leiden kaum/);
    expect(judge({ after: right, allAfter: 0.9, sameShare: 0.1 })).toMatch(/^Zu viel auf einmal/);
    expect(judge({ after: right, allAfter: 0.1, sameShare: 0.99, sameDigit: digit })).toBe(
      `Jetzt sagt es zu 99 von 100 Ziffern dasselbe: ${nameDigit(digit)}.`,
    );
  });

  it("never say that a number moved less than it did", () => {
    expect(sayLargest(0.01681)).toBe("0,017");
    expect(sayLargest(0.0072)).toBe("0,0072");
    expect(sayLargest(0.00721)).toBe("0,0073");
    expect(sayLargest(0.5)).toBe("0,5");
  });
});

describe("the slider", () => {
  it("has 60 places from 0.001 to 0.3, each larger than the one before, and starts at 0.01", () => {
    expect(SIZES).toHaveLength(60);
    expect([SIZES[0], SIZES[START_PLACE], SIZES.at(-1)]).toEqual([0.001, 0.01, 0.3]);
    SIZES.forEach((size, place) => {
      if (place > 0) expect(size).toBeGreaterThan(SIZES[place - 1] ?? 0);
    });
  });
});
