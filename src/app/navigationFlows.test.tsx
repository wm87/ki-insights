import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stubDialogs } from "../test/dialogs";
import { ShareButton } from "../ui/ShareButton";
import { ErrorCard } from "../ui/StatusCard";
import { App } from "./App";
import { DEFAULT_STATE } from "./appState";
import { Sidebar } from "./Sidebar";

beforeEach(() => {
  stubDialogs();
  Object.assign(HTMLElement.prototype, { scrollIntoView: vi.fn() });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  vi.useRealTimers();
});
const button = (name: string | RegExp) => screen.getByRole("button", { name });
function open(view: string) {
  window.history.replaceState(null, "", "/?view=" + view);
  return render(<App />);
}
it("paginates search matches, handles empty queries and chooses the most relevant result", () => {
  const update = vi.fn();
  const { unmount } = render(<Sidebar state={DEFAULT_STATE} update={update} />);
  const more = button("Mehr");
  fireEvent.click(more);
  fireEvent.pointerDown(more);
  expect(more).toHaveAttribute("aria-expanded", "true");
  fireEvent.pointerDown(document.body);
  expect(more).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(more);
  fireEvent.popState(window);
  expect(more).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(more);
  fireEvent.keyDown(window, { key: "k", metaKey: true });
  const input = screen.getByRole("textbox", { name: "Suchbegriff" });
  const search = (value: string) => fireEvent.change(input, { target: { value } });
  expect(input).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Alle Themen");
  search("---");
  fireEvent.submit(input);
  expect(update).not.toHaveBeenCalled();
  search("a");
  expect(document.querySelectorAll(".hits button")).toHaveLength(21);
  fireEvent.click(button("Weitere Treffer"));
  expect(document.querySelectorAll(".hits button")).toHaveLength(41);
  search("Japan");
  fireEvent.submit(input);
  expect(update).toHaveBeenLastCalledWith({ view: "world", country: "JP" }, { addToHistory: true });
  expect(more).toHaveAttribute("aria-expanded", "false");
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  expect(input).toHaveValue("");
  search("1998");
  fireEvent(screen.getByRole("dialog"), new Event("close"));
  expect(input).toHaveValue("1998");
  fireEvent.click(button(/Historie · 1998/));
  expect(update).toHaveBeenLastCalledWith({ view: "history", year: 1998 }, { addToHistory: true });
  fireEvent.click(button("Suche"));
  fireEvent.click(button("Suche schließen"));
  expect(screen.queryByRole("dialog")).toBeNull();
  const link = screen.getByRole("link", { name: "Historie" });
  link.addEventListener("click", (event) => {
    event.preventDefault();
  });
  fireEvent.click(link, { shiftKey: true });
  expect(update).toHaveBeenCalledTimes(2);
  unmount();
  expect(fireEvent.keyDown(window, { key: "k", ctrlKey: true })).toBe(true);
});

it("preloads the target view for a transition and jumps from an event to its year", async () => {
  const start = vi.fn((change: () => void) => {
    change();
    return { ready: Promise.resolve() };
  });
  Object.assign(document, { startViewTransition: start });
  try {
    open("sources");
    fireEvent.click(screen.getByRole("link", { name: "Historie" }));
    const field = await screen.findByRole("textbox", { name: "Vergleichsjahr" });
    expect(start).toHaveBeenCalledOnce();
    const jumps = within(screen.getByRole("group", { name: "Direkt zum Jahr" }));
    fireEvent.click(jumps.getByRole("button", { name: "1986" }));
    expect(field).toHaveValue("1986");
    const year = screen.getAllByRole("button", { name: /^Jahr .* vergleichen$/ })[0];
    if (!year) throw new Error("Missing event");
    fireEvent.click(year);
    expect(field).toHaveFocus();
    expect(field).toHaveValue(year.textContent);
    fireEvent.click(year);
    expect(field).toHaveFocus();
  } finally {
    Reflect.deleteProperty(document, "startViewTransition");
  }
});

it("sorts and resets the model list and moves focus to the selected card", async () => {
  open("models");
  const sort = await screen.findByLabelText("Sortierung");
  fireEvent.click(button("Seit 2010"));
  expect(window.location.search).toContain("period=recent");
  fireEvent.change(sort, { target: { value: "compute" } });
  const first = () => document.querySelector(".model-list strong")?.textContent;
  const largest = first();
  fireEvent.change(sort, { target: { value: "name" } });
  expect(first()).not.toBe(largest);
  const detail = screen.getAllByRole("button", { name: /^Details zu / })[0];
  if (!detail) throw new Error("No models");
  fireEvent.click(detail);
  const card = document.getElementById("model-selection");
  expect(card).toHaveFocus();
  expect(card).toHaveTextContent(first() ?? "missing");
  fireEvent.click(button("Alle Filter zurücksetzen"));
  expect(window.location.search).not.toContain("period=");
});

it("compares countries and collapses the full ranking", async () => {
  open("world");
  const partner = await screen.findByLabelText("Vergleichen mit");
  fireEvent.change(partner, { target: { value: "JP" } });
  expect(partner).toHaveValue("JP");
  fireEvent.click(button(/^Alle \d+ Länder anzeigen$/));
  fireEvent.click(button("Nur die ersten zehn"));
  expect(button(/^Alle \d+ Länder anzeigen$/)).toBeVisible();
});

it("removes a company selection", async () => {
  open("companies&company=microsoft");
  const all = await screen.findByRole("button", { name: "Alle" });
  fireEvent.click(all);
  expect(all).toHaveAttribute("aria-pressed", "true");
  expect(window.location.search).not.toContain("company=");
});

it("shares the current address on touch devices and expires clipboard feedback elsewhere", async () => {
  vi.useFakeTimers();
  const share = vi.fn(() => Promise.resolve());
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal("navigator", { share, clipboard: { writeText } });
  const media = vi.spyOn(window, "matchMedia");
  render(<ShareButton />);
  await act(async () => {
    fireEvent.click(button("Teilen"));
    await Promise.resolve();
  });
  expect(writeText).toHaveBeenCalledWith(window.location.href);
  expect(button("Link kopiert")).toBeVisible();
  act(() => {
    vi.advanceTimersByTime(2500);
  });
  media.mockReturnValue(Object.assign(window.matchMedia(""), { matches: true }));
  fireEvent.click(button("Teilen"));
  expect(share).toHaveBeenCalledWith({ title: document.title, url: window.location.href });
});

it("lets users recover from a display error", () => {
  const retry = vi.fn();
  render(
    <ErrorCard title="Fehler" actionLabel="Erneut versuchen" onAction={retry}>
      Offline
    </ErrorCard>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Offline");
  fireEvent.click(button("Erneut versuchen"));
  expect(retry).toHaveBeenCalledOnce();
});
