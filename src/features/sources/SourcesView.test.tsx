import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EPOCHS, PERCEPTRON_YEARS } from "../../domain/epochs";
import { ONE_EURO } from "../../domain/landmarks";
import { MODELS } from "../../domain/models";
import { LATEST_RECORD } from "../../domain/records";
import { ERROR_FACTORS } from "../../domain/uncertainty";
import SourcesView from "./SourcesView";

function getPanel(title: string): HTMLElement {
  const panel = screen.getByRole("heading", { level: 2, name: title }).closest("section");
  if (!panel) throw new Error(`There is no panel ${title}.`);
  return panel;
}
const read = (element: HTMLElement) => element.textContent.replace(/\s+/g, " ");

describe("the sources", () => {
  it("compute how far the largest training may be off", () => {
    render(<SourcesView />);
    const text = read(getPanel("Wie sicher die Zahlen sind"));
    const factor = ERROR_FACTORS[LATEST_RECORD.model.confidence];
    expect(text).toContain(
      `GPT-6 Astra kann nach Angaben von Epoch AI um den Faktor ${factor} danebenliegen`,
    );
    expect(text).toContain("Statt 143 Lichtjahren wären es dann 14 oder 1.430.");
    expect(text).toContain("mit 90 Prozent Sicherheit");
  });

  it("admit that the millimetre itself is an estimate", () => {
    render(<SourcesView />);
    const text = read(getPanel("Wie sicher die Zahlen sind"));
    expect(text).toContain("Auch der Millimeter selbst ist eine Schätzung.");
    expect(text).toContain("könnte also auch 0,1 mm oder 1 cm lang sein");
  });

  it("put every model into exactly one class", () => {
    render(<SourcesView />);
    const counts = within(getPanel("Wie sicher die Zahlen sind"))
      .getAllByRole("term")
      .map((term) => Number.parseInt(read(term), 10));
    expect(counts).toHaveLength(4);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(MODELS.length);
  });

  it("explain the years of the Perceptron in the words of the history", () => {
    render(<SourcesView />);
    expect(read(getPanel("So rechnen wir"))).toContain(PERCEPTRON_YEARS);
    const event = EPOCHS.flatMap(({ events }) => events).find(
      ({ title }) => title === "Das Perceptron",
    );
    expect(event?.text).toContain(PERCEPTRON_YEARS);
    expect(PERCEPTRON_YEARS).toContain(String(event?.year));
  });

  it("list everything that is invented, and nothing that the app does not show", () => {
    render(<SourcesView />);
    const terms = within(getPanel("Was erfunden ist")).getAllByRole("term").map(read);
    expect(terms).toEqual([
      "Lineal, Münze und Mensch",
      "Alle Richtungen",
      "Größe der Lichter",
      "Sterne im Hintergrund",
      "Das Gesicht aus Lichtern",
      "Milli",
      "Die Fahrt im Datennetz",
    ]);
  });

  it("name what the device of the visitor measures, and where the coin comes from", () => {
    render(<SourcesView />);
    expect(read(getPanel("Was gemessen wird"))).toMatch(/Dein Training.*Dein Tempo/);
    expect(read(getPanel("Was gemessen wird"))).toContain("künstlich erzeugten Ziffern");
    expect(read(getPanel("Was gemessen wird"))).not.toContain("deine Schrift beibringst");
    expect(screen.getByRole("link", { name: "Europäische Zentralbank" })).toHaveAttribute(
      "href",
      ONE_EURO.source.url,
    );
  });
});
