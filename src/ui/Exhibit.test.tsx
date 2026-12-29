import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubDialogs } from "../test/dialogs";
import { Exhibit, type ExhibitProps } from "./Exhibit";

const onChoose = vi.fn();
const ITEMS = [
  { id: "earth", label: "Die Erde", title: "Niemand hat ihr gesagt, dass die Erde rund ist" },
  { id: "2003", label: "2003", title: "2003: Wörter werden zu Zahlen" },
  { id: "error", label: "Der Fehler", title: "Wie ein Netz aus einem Fehler lernt" },
];
const getProps = (current = "2003"): ExhibitProps => ({
  id: current,
  title: "Wörter werden zu Zahlen",
  children: <p>Ein Netz lernt.</p>,
  stops: { label: "Drei Stationen", items: ITEMS, current, onChoose },
});

function useSmallWindow(): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      Object.assign(new EventTarget(), {
        matches: query.includes("width < 48rem"),
        media: query,
      }) as MediaQueryList,
  );
}

beforeEach(() => {
  stubDialogs();
  onChoose.mockClear();
});

describe("the frame of an exhibit", () => {
  it("shows everything it is given, and nothing for what is left out", () => {
    const { rerender } = render(<Exhibit {...getProps()} />);
    const region = screen.getByRole("region", { name: "Wörter werden zu Zahlen" });
    expect(within(region).getByText("Ein Netz lernt.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Genauer" })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(ITEMS.length);

    rerender(
      <Exhibit
        {...getProps()}
        actions={<button type="button">Noch einmal</button>}
        details={{ title: "Mehr dazu", children: <p>Viel mehr.</p> }}
        next={{ label: "Weiter: 2014", onClick: () => undefined }}
        picture={<img alt="Vier Bilder" src="data:," />}
        status="Fertig nach 2 Sekunden"
      />,
    );
    for (const name of ["Noch einmal", "Genauer", "Weiter: 2014"]) {
      expect(screen.getByRole("button", { name })).toBeVisible();
    }
    expect(screen.getByRole("img", { name: "Vier Bilder" })).toBeVisible();
  });

  it("has a heading that the view can move the focus to, but the Tab key cannot", async () => {
    render(<Exhibit {...getProps()} />);
    const heading = screen.getByRole("heading", { level: 2 });
    heading.focus();
    expect(heading).toHaveFocus();
    await userEvent.setup().tab();
    expect(screen.getByRole("button", { name: "Die Erde" })).toHaveFocus();
  });

  it("goes on with the button for the next exhibit", async () => {
    const onClick = vi.fn();
    render(<Exhibit {...getProps()} next={{ label: "Weiter: 2014", onClick }} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Weiter: 2014" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("the status", () => {
  it("is a line that is always there, so that a change of it is read aloud", () => {
    const { rerender } = render(<Exhibit {...getProps()} />);
    const line = screen.getByRole("status");
    expect(line).toBeEmptyDOMElement();
    vi.useFakeTimers();
    rerender(<Exhibit {...getProps()} status="Rechnet" />);
    act(() => {
      vi.runAllTimers();
    });
    vi.useRealTimers();
    expect(screen.getByRole("status")).toBe(line);
    expect(line).toHaveTextContent("Rechnet");
  });

  it("changes at most every two seconds, and the last text always arrives", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<Exhibit {...getProps()} status="Runde 0" />);
      const seen = new Set<string>();
      for (let round = 1; round <= 100; round += 1) {
        rerender(<Exhibit {...getProps()} status={`Runde ${round}`} />);
        act(() => {
          vi.advanceTimersByTime(50);
        });
        seen.add(screen.getByRole("status").textContent);
      }
      // Five seconds: once at the beginning, then after two and after four.
      expect(seen.size).toBe(3);
      act(() => {
        vi.advanceTimersByTime(2_000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Runde 100");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the details", () => {
  const details = { title: "Mehr dazu", children: <p>Viel mehr.</p> };

  it("open in a dialog, close with its button and give the focus back", async () => {
    const user = userEvent.setup();
    render(<Exhibit {...getProps()} details={details} />);
    expect(screen.queryByText("Viel mehr.")).toBeNull();
    const button = screen.getByRole("button", { name: "Genauer" });
    await user.click(button);
    const dialog = screen.getByRole("dialog", { name: "Mehr dazu" });
    expect(within(dialog).getByText("Viel mehr.")).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Schließen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
    await user.click(button);
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("close with a click beside the sheet, but not with one on it", async () => {
    const user = userEvent.setup();
    render(<Exhibit {...getProps()} details={details} />);
    await user.click(screen.getByRole("button", { name: "Genauer" }));
    await user.click(screen.getByText("Viel mehr."));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeVisible();
    // The area around the sheet belongs to the element of the dialog itself.
    await user.click(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the way through all exhibits", () => {
  it("names every stop, marks the present one and says what is behind the others", async () => {
    const user = userEvent.setup();
    render(<Exhibit {...getProps()} />);
    const way = screen.getByRole("navigation", { name: "Drei Stationen" });
    const present = within(way).getByRole("button", { name: "2003" });
    expect(present).toHaveAttribute("aria-current", "step");
    expect(present).toHaveAccessibleDescription("Wörter werden zu Zahlen");
    await user.click(present);
    expect(onChoose).not.toHaveBeenCalled();
    await user.click(within(way).getByRole("button", { name: "Der Fehler" }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("error");
  });

  it("goes one step at a time in a small window", async () => {
    useSmallWindow();
    const user = userEvent.setup();
    const { rerender } = render(<Exhibit {...getProps()} />);
    await user.click(screen.getByRole("button", { name: "Zurück: Die Erde" }));
    await user.click(screen.getByRole("button", { name: "Weiter: Der Fehler" }));
    expect(onChoose.mock.calls).toEqual([["earth"], ["error"]]);
    rerender(<Exhibit {...getProps("earth")} />);
    expect(screen.getByRole("button", { name: "Zurück" })).toBeDisabled();
    rerender(<Exhibit {...getProps("error")} />);
    expect(screen.getByRole("button", { name: "Weiter" })).toBeDisabled();
  });

  it("opens the whole list from the name of the present stop", async () => {
    useSmallWindow();
    const user = userEvent.setup();
    render(<Exhibit {...getProps()} />);
    await user.click(screen.getByRole("button", { name: /2003.*2 von 3/ }));
    const list = screen.getByRole("dialog", { name: "Drei Stationen" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    await user.click(within(list).getByRole("button", { name: /Die Erde/ }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("earth");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
