import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppState } from "../../app/useAppState";
import type { ExhibitId } from "../../domain/learning/exhibits";
import type { LearnExhibitProps } from "./exhibitProps";
import LearnView from "./LearnView";

const prepareBall = vi.hoisted(() => vi.fn());

/** The exhibits have tests of their own. Here only what the view does with them counts. */
const createExhibit = vi.hoisted(
  () => (title: string) =>
    function Exhibit({ change, goTo, onSettled, openLanguage }: LearnExhibitProps) {
      const choose = (exhibit: ExhibitId) => () => {
        goTo(exhibit);
      };
      return (
        <section data-change={change} data-testid="exhibit">
          <h2 tabIndex={-1}>{title}</h2>
          <button onClick={choose("earth")}>To the Earth</button>
          <button onClick={choose("net")}>To the ball</button>
          <button onClick={choose("error")}>To the error</button>
          <button onClick={onSettled}>Settled</button>
          <button onClick={openLanguage}>To the language models</button>
        </section>
      );
    },
);
vi.mock("./earth/EarthExhibit", () => ({ default: createExhibit("Earth") }));
vi.mock("./ball/BallExhibit", () => ({ default: createExhibit("Ball") }));
vi.mock("./error/ErrorExhibit", () => ({ default: createExhibit("Error") }));
vi.mock("./ball/prepareBall", () => ({ prepareBall }));

function View() {
  const [state, update] = useAppState(() => Promise.resolve());
  return state.view === "learn" ? (
    <LearnView heading={<h1>Networks</h1>} state={state} update={update} />
  ) : (
    <p>Another view</p>
  );
}

function open(address: string) {
  window.history.replaceState(null, "", `/${address}`);
  render(<View />);
  return userEvent.setup();
}

const findExhibit = (title: string) => screen.findByRole("heading", { level: 2, name: title });
/** The heading appears first and takes the focus a moment later. */
const expectFocus = (title: string) =>
  waitFor(() => {
    expect(screen.getByRole("heading", { level: 2, name: title })).toHaveFocus();
  });
const getChange = () => screen.getByTestId("exhibit").getAttribute("data-change");

function preferStillness(): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      Object.assign(new EventTarget(), {
        matches: query.includes("reduced-motion"),
        media: query,
      }) as MediaQueryList,
  );
}

beforeEach(() => {
  prepareBall.mockClear();
});

describe("the three exhibits", () => {
  it.each([
    ["?view=learn", "Earth"],
    ["?view=learn&exhibit=earth", "Earth"],
    ["?view=learn&exhibit=net", "Ball"],
    ["?view=learn&exhibit=error", "Error"],
    ["?view=learn&exhibit=sea", "Earth"],
  ])("open at %s", async (address, title) => {
    open(address);
    expect(await findExhibit(title)).toBeVisible();
    // Whoever has just come reads the title of the page first.
    expect(screen.getByRole("heading", { level: 2 })).not.toHaveFocus();
  });

  it("have an address each, take the focus, and the back button goes back one of them", async () => {
    const user = open("?view=learn");
    await findExhibit("Earth");
    await user.click(screen.getByRole("button", { name: "To the ball" }));
    await expectFocus("Ball");
    expect(window.location.search).toBe("?view=learn&exhibit=net");
    await user.click(screen.getByRole("button", { name: "To the error" }));
    await expectFocus("Error");
    window.history.back();
    await expectFocus("Ball");
    expect(window.location.search).toBe("?view=learn&exhibit=net");
  });

  it("replace each other with a dive into the Earth, and otherwise softly", async () => {
    const user = open("?view=learn");
    await findExhibit("Earth");
    expect(getChange()).toBe("cut");
    await user.click(screen.getByRole("button", { name: "To the ball" }));
    await findExhibit("Ball");
    expect(getChange()).toBe("dive");
    await user.click(screen.getByRole("button", { name: "To the error" }));
    await findExhibit("Error");
    expect(getChange()).toBe("fade");
    await user.click(screen.getByRole("button", { name: "To the Earth" }));
    await findExhibit("Earth");
    expect(getChange()).toBe("fade");
  });

  it("replace each other at once for somebody who wants no motion", async () => {
    preferStillness();
    const user = open("?view=learn");
    await findExhibit("Earth");
    await user.click(screen.getByRole("button", { name: "To the ball" }));
    await findExhibit("Ball");
    expect(getChange()).toBe("cut");
  });

  it("let the ball learn in advance only when the first one is done", async () => {
    const user = open("?view=learn");
    await findExhibit("Earth");
    expect(prepareBall).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Settled" }));
    await waitFor(() => {
      expect(prepareBall).toHaveBeenCalled();
    });
  });

  it("end at the language models, from where the back button leads back", async () => {
    const user = open("?view=learn&exhibit=error&era=2017");
    await findExhibit("Error");
    await user.click(screen.getByRole("button", { name: "To the language models" }));
    expect(await screen.findByText("Another view")).toBeVisible();
    const address = new URLSearchParams(window.location.search);
    expect(address.get("view")).toBe("language");
    expect(address.has("era")).toBe(false);
    window.history.back();
    expect(await findExhibit("Error")).toBeVisible();
  });
});
