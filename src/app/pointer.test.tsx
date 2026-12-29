import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { downloadCsv } from "../lib/downloadCsv";
import { App } from "./App";

const plain = (element: Element | null) => (element?.textContent ?? "").replaceAll("\u00A0", " ");
const getTooltip = () => document.querySelector(".tooltip");

function open(search: string) {
  window.history.replaceState(null, "", `/${search}`);
  render(<App />);
  return userEvent.setup();
}

// Without a layout every chart is 720 pixels wide and starts at the upper left corner.
describe("pointing at", () => {
  it("the history names the record of that time", async () => {
    open("?view=history&year=1990");
    const chart = await screen.findByRole("img", { name: /markiert ist 1990/ });
    fireEvent.pointerMove(chart, { clientX: 640, clientY: 100 });
    expect(plain(getTooltip())).toMatch(/^Rekord 201\d.+Schritte/);
    fireEvent.pointerMove(chart, { clientX: 10, clientY: 100 });
    expect(getTooltip()).toBeNull();
    fireEvent.pointerMove(chart, { clientX: 640, clientY: 100 });
    fireEvent.pointerLeave(chart);
    expect(getTooltip()).toBeNull();
  });

  it("a company in the graph selects it, a second click takes it back", async () => {
    open("?view=companies");
    const graph = await screen.findByRole("img", { name: /^Schaubild/ });
    const getNode = () => {
      const node = graph.querySelector('[data-company="google"]');
      if (!node) throw new Error("The graph has no Google.");
      return node;
    };
    fireEvent.click(getNode());
    expect(window.location.search).toBe("?view=companies&company=google");
    fireEvent.click(getNode());
    expect(window.location.search).toBe("?view=companies");
  });

  it("a task length tells how sure it is", async () => {
    open("?view=skills");
    const chart = await screen.findByRole("img", { name: /Länge der Aufgaben/ });
    const dot = chart.querySelector(".horizon circle");
    fireEvent.pointerMove(chart, {
      clientX: Number(dot?.getAttribute("cx")),
      clientY: Number(dot?.getAttribute("cy")),
    });
    expect(plain(getTooltip())).toMatch(/^GPT-23,2 Sekunden, möglich sind/);
    fireEvent.pointerLeave(chart);
    expect(getTooltip()).toBeNull();
  });

  it("a model names it, and a click opens its card", async () => {
    open("?view=models&period=recent");
    const chart = await screen.findByRole("img", { name: /Modelle nach Erscheinungsjahr/ });
    const dots = [...chart.querySelectorAll(".model-dot[data-record]")];
    const position = {
      clientX: Number(dots[0]?.getAttribute("cx")),
      clientY: Number(dots[0]?.getAttribute("cy")),
    };
    fireEvent.pointerMove(chart, position);
    const name = getTooltip()?.querySelector("strong")?.textContent ?? "";
    expect(name).not.toBe("");
    fireEvent.pointerDown(chart, position);
    expect(screen.getByRole("heading", { level: 3, name })).toBeVisible();
    fireEvent.pointerDown(chart, { clientX: 130, clientY: 30 });
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    fireEvent.pointerLeave(chart);
    expect(getTooltip()).toBeNull();
  });

  it("the map names the country, and a click selects it", async () => {
    open("?view=world");
    const map = await screen.findByRole("img", { name: /^Weltkarte/ });
    const getShape = (key: string) => {
      const shape = map.querySelector(`[data-shape="${key}"]`);
      if (!shape) throw new Error(`The map has no shape ${key}.`);
      return shape;
    };
    fireEvent.pointerMove(getShape("250"), { clientX: 10, clientY: 10 });
    expect(plain(getTooltip())).toBe("Frankreich49,6 % nutzten generative KI");
    fireEvent.click(getShape("250"));
    expect(screen.getByRole("combobox", { name: "Land" })).toHaveValue("FR");
    fireEvent.pointerMove(getShape("304"), { clientX: 10, clientY: 10 });
    expect(plain(getTooltip())).toBe("Grönlandkeine Daten");
    fireEvent.click(getShape("304"));
    expect(screen.getByRole("combobox", { name: "Land" })).toHaveValue("FR");
    fireEvent.pointerLeave(map);
    expect(getTooltip()).toBeNull();
  });
});

describe("the navigation", () => {
  it("can be made slim", async () => {
    const user = open("?view=sources");
    const toggle = screen.getByRole("button", { name: "Breite Navigation" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    localStorage.removeItem("ki-insights-navigation");
  });
});

describe("sliders", () => {
  it("move the journey and the year", async () => {
    const user = open("");
    fireEvent.change(await screen.findByRole("slider"), { target: { value: "20" } });
    await user.click(screen.getByRole("button", { name: "Vorheriges Kapitel" }));
    expect(screen.getByRole("slider")).toHaveValue("0");
    await user.click(screen.getByRole("link", { name: "Historie" }));
    fireEvent.change(await screen.findByRole("slider"), { target: { value: "2001" } });
    expect(window.location.search).toBe("?view=history&year=2001");
  });
});

describe("sharing", () => {
  it("copies the link and says so", async () => {
    const user = open("?view=history&year=1974");
    const button = await screen.findByRole("button", { name: "Teilen" });
    await user.click(button);
    expect(await screen.findByText("Link kopiert")).toBeVisible();
    expect(await navigator.clipboard.readText()).toContain("?view=history&year=1974");
  });

  it("stays calm where the clipboard is off limits", async () => {
    const user = open("?view=history");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    await user.click(await screen.findByRole("button", { name: "Teilen" }));
    expect(screen.queryByText("Link kopiert")).toBeNull();
  });
});

it("offers a file with a name and cleans up", () => {
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:1", revokeObjectURL: revoke }),
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  downloadCsv("a.csv", "x");
  expect(click).toHaveBeenCalledOnce();
  expect(revoke).toHaveBeenCalledWith("blob:1");
});
