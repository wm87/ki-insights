import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

function open(address = "") {
  window.history.replaceState(null, "", `/${address}`);
  render(<App />);
  return userEvent.setup();
}

const getShell = () => document.querySelector<HTMLElement>(".app-shell");
const getMenu = () => screen.getByRole("navigation", { name: "Hauptnavigation" });

describe.each([
  {
    view: "learn",
    label: "Neuronale Netze",
    title: "Maschinelles Lernen und neuronale Netze",
    firstWords: "Niemand hat ihr gesagt, dass die Erde rund ist",
  },
  {
    view: "language",
    // The visible label also has a soft hyphen, the name does not.
    label: "Sprachmodelle",
    title: "Sprachmodelle: gestern, heute, morgen",
    firstWords: "Dieselbe Frage, vier Maschinen",
  },
])("$label", ({ view, label, title, firstWords }) => {
  const findFirstWords = () => screen.findByRole("heading", { level: 2, name: firstWords });

  it("opens from the menu and keeps the focus on its title while the code arrives", async () => {
    const user = open("?view=sources");
    await user.click(within(getMenu()).getByRole("link", { name: label }));
    expect(window.location.search).toBe(`?view=${view}`);
    expect(await findFirstWords()).toBeVisible();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(title);
    expect(heading).toHaveFocus();
    expect(document.title).toBe(`${title} · KI Insights`);
  });

  it("opens by its address, and the back button leads back to it", async () => {
    const user = open(`?view=${view}`);
    expect(await findFirstWords()).toBeVisible();
    await user.click(within(getMenu()).getByRole("link", { name: "Quellen" }));
    expect(screen.queryByRole("heading", { level: 2, name: firstWords })).toBeNull();
    act(() => {
      window.history.back();
    });
    expect(await findFirstWords()).toBeVisible();
    expect(window.location.search).toBe(`?view=${view}`);
  });
});

describe("the shared navigation", () => {
  const getToggle = () => screen.getByRole("button", { name: "Breite Navigation" });
  afterEach(() => {
    localStorage.removeItem("ki-insights-navigation");
  });

  it("keeps the compact default across stage and data views", async () => {
    const user = open("?view=learn");
    expect(getToggle()).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("link", { name: "Quellen" }));
    expect(getToggle()).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("link", { name: "Sprachmodelle" }));
    expect(getToggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("restores both manual choices after reopening on another page", async () => {
    const user = open("?view=history");
    await user.click(getToggle());
    await user.click(screen.getByRole("link", { name: "Neuronale Netze" }));
    expect(getToggle()).toHaveAttribute("aria-expanded", "true");
    cleanup();
    open("?view=language");
    expect(getToggle()).toHaveAttribute("aria-expanded", "true");
    await user.click(getToggle());
    cleanup();
    open("?view=sources");
    expect(getToggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("still toggles when the browser blocks storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const user = open("?view=history");
    await user.click(getToggle());
    await user.click(screen.getByRole("link", { name: "Sprachmodelle" }));
    expect(getToggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("stays as somebody has chosen it", async () => {
    const user = open("?view=learn");
    await user.click(getToggle());
    expect(getToggle()).toHaveAttribute("aria-expanded", "true");
    await user.click(getToggle());
    await user.click(screen.getByRole("link", { name: "Quellen" }));
    expect(getToggle()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("the menu behind Mehr", () => {
  it("closes with Escape and gives the focus back", async () => {
    const user = open("?view=history");
    const more = within(getMenu()).getByRole("button", { name: "Mehr" });
    await user.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    await user.tab({ shift: true });
    await user.keyboard("{Escape}");
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(more).toHaveFocus();
  });
});

describe("the opening of the film", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("holds the navigation back, but never from a keyboard or a screen reader", async () => {
    const user = open();
    expect(getShell()).toHaveAttribute("data-opening", "quiet");
    expect(within(getMenu()).getAllByRole("link")).toHaveLength(11);
    await user.tab();
    expect(screen.getByRole("link", { name: "Zum Inhalt springen" })).toHaveFocus();
    expect(getShell()).not.toHaveAttribute("data-opening");
    await user.tab();
    expect(screen.getByRole("link", { name: "KI Insights, zum Start" })).toHaveFocus();
  });

  it("ends by itself", () => {
    vi.useFakeTimers();
    open();
    act(() => {
      vi.advanceTimersByTime(2_500);
    });
    expect(getShell()).toHaveAttribute("data-opening", "quiet");
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(getShell()).toHaveAttribute("data-opening", "fading");
  });

  it.each(["pointerDown", "keyDown", "wheel", "focusIn"] as const)(
    "ends at once with %s",
    (sign) => {
      open();
      fireEvent[sign](document.body);
      expect(getShell()).not.toHaveAttribute("data-opening");
    },
  );

  it("does not follow a link that a touch has only uncovered", () => {
    open();
    const link = within(getMenu()).getByRole("link", { name: "Quellen" });
    const picture = screen.getByRole("main");
    fireEvent.pointerDown(picture);
    fireEvent.click(link);
    expect(window.location.search).toBe("");
    fireEvent.click(link);
    expect(window.location.search).toBe("?view=sources");
  });

  it("follows a finger that slides within one button", async () => {
    open();
    const play = await screen.findByRole("button", { name: "Anhalten" });
    const icon = play.querySelector("svg");
    if (!icon) throw new Error("The button has no icon.");
    fireEvent.pointerDown(icon);
    fireEvent.click(play);
    expect(screen.getByRole("button", { name: "Abspielen" })).toBeVisible();
  });

  it("follows the keyboard after a touch that was no click", () => {
    open();
    const link = within(getMenu()).getByRole("link", { name: "Quellen" });
    fireEvent.pointerDown(screen.getByRole("main"));
    fireEvent.keyDown(link, { key: "Enter" });
    fireEvent.click(link);
    expect(window.location.search).toBe("?view=sources");
  });

  it("lets the next touch count when the first one was no click", () => {
    open();
    const link = within(getMenu()).getByRole("link", { name: "Quellen" });
    fireEvent.pointerDown(screen.getByRole("main"));
    fireEvent.pointerDown(link);
    fireEvent.click(link);
    expect(window.location.search).toBe("?view=sources");
  });

  it("is not disturbed by a pointer that rests, only by one that moves", () => {
    open();
    const move = (movementX: number) => {
      const event = new MouseEvent("pointermove", { bubbles: true, movementX });
      fireEvent(document.body, event);
    };
    move(0);
    expect(getShell()).toHaveAttribute("data-opening", "quiet");
    move(3);
    expect(getShell()).not.toHaveAttribute("data-opening");
  });

  it.each(["?chapter=5", "?view=learn", "?view=language", "?view=history"])(
    "does not happen at %s",
    (address) => {
      open(address);
      expect(getShell()).not.toHaveAttribute("data-opening");
    },
  );
});

describe("what stands after # in the address", () => {
  const chooseMicrosoft = async (address: string) => {
    const user = open(address);
    await user.click(await screen.findByRole("button", { name: /^Microsoft/ }));
    return `${window.location.search}${window.location.hash}`;
  };

  it("stays when it came with the address", async () => {
    expect(await chooseMicrosoft("?view=companies#abc")).toBe(
      "?view=companies&company=microsoft#abc",
    );
  });

  it("goes when it is only the jump to the content", async () => {
    expect(await chooseMicrosoft("?view=companies#content")).toBe(
      "?view=companies&company=microsoft",
    );
  });
});
