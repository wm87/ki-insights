import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as downloads from "../lib/downloadCsv";
import { App } from "./App";

function open(search = "") {
  window.history.replaceState(null, "", `/${search}`);
  render(<App />);
  return userEvent.setup();
}

describe("the start", () => {
  it("tells the first chapter and leads through all ten", async () => {
    const user = open();
    expect(await screen.findByRole("heading", { level: 2, name: "Ein Millimeter" })).toBeVisible();
    const next = screen.getByRole("button", { name: "Nächstes Kapitel" });
    for (let step = 0; step < 9; step += 1) await user.click(next);
    expect(screen.getByRole("heading", { level: 2, name: "Und der Mensch?" })).toBeVisible();
    expect(screen.getByText("Kapitel 10 von 10")).toBeVisible();
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("slider")).toHaveAttribute(
      "aria-valuetext",
      expect.stringMatching(/Dezember 2026, Rekord 143\sLichtjahre/),
    );
  });

  it("begins with the chapter of the address and puts a chosen one there", async () => {
    const user = open("?chapter=10");
    expect(await screen.findByRole("heading", { level: 2, name: "Und der Mensch?" })).toBeVisible();
    expect(screen.getByText("Kapitel 10 von 10")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Vorheriges Kapitel" }));
    expect(screen.getByText("Kapitel 9 von 10")).toBeVisible();
    expect(window.location.search).toBe("?chapter=9");
    for (let step = 0; step < 9; step += 1)
      await user.click(screen.getByRole("button", { name: "Vorheriges Kapitel" }));
    expect(screen.getByText("Kapitel 1 von 10")).toBeVisible();
    expect(window.location.search).toBe("");
  });

  it("can be stopped and leads to the history", async () => {
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Anhalten" }));
    expect(screen.getByRole("button", { name: "Abspielen" })).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Zur Historie" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Historie der künstlichen Intelligenz",
      }),
    ).toHaveFocus();
    expect(window.location.search).toBe("?view=history");
  });
});

describe("the history", () => {
  it("follows the year and keeps it in the address", async () => {
    const user = open("?view=history");
    const field = await screen.findByRole("textbox", { name: "Vergleichsjahr" });
    await user.clear(field);
    await user.type(field, "1997");
    expect(window.location.search).toBe("?view=history&year=1997");
    expect(screen.getByText(/Ende 1997 lag der Rekord bei/)).toBeVisible();
    expect(screen.getByRole("slider")).toHaveValue("1997");
  });

  it("does not react to half a number", async () => {
    const user = open("?view=history&year=1980");
    const field = await screen.findByRole("textbox", { name: "Vergleichsjahr" });
    await user.clear(field);
    await user.type(field, "19");
    expect(window.location.search).toBe("?view=history&year=1980");
    await user.tab();
    expect(field).toHaveValue("1980");
  });

  it("knows that nothing is above the latest record", async () => {
    open("?view=history&year=2026");
    expect(await screen.findByText(/aktuelle Höchststand/)).toBeVisible();
  });
});

describe("the robot", () => {
  it("counts each topic once and offers a new tour after the last one", async () => {
    const user = open("?view=robot");
    await user.click(await screen.findByRole("button", { name: "Rechnen" }));
    await user.click(screen.getByRole("button", { name: "Denken" }));
    expect(screen.getByText("2 von 7 Themen geöffnet")).toBeVisible();
    for (const topic of ["Sehen", "Hören", "Sprechen", "Fühlen", "Handeln"]) {
      await user.click(screen.getByRole("button", { name: `Weiter zu ${topic}` }));
    }
    await user.click(screen.getByRole("button", { name: "Rundgang neu starten" }));
    expect(screen.getByText("1 von 7 Themen geöffnet")).toBeVisible();
  });

  it("explains the part that somebody touches", async () => {
    const user = open("?view=robot");
    await user.click(await screen.findByRole("button", { name: /^Augen\./ }));
    expect(screen.getByRole("heading", { level: 2, name: /^Sehen/ })).toBeVisible();
    expect(screen.getByText(/Ich zeige dir, wie eine KI Bilder erkennt/)).toBeVisible();
    expect(document.querySelector(".robot")).toHaveAttribute("data-mood", "see");
  });

  it.each(["Denken", "Hören", "Sprechen", "Fühlen", "Rechnen", "Handeln"])(
    "has a lesson about %s",
    async (name) => {
      const user = open("?view=robot");
      await user.click(await screen.findByRole("button", { name }));
      expect(screen.getByRole("heading", { level: 2, name: new RegExp(`^${name}`) })).toBeVisible();
    },
  );

  it("performs on demand and can be stopped", async () => {
    const user = open("?view=robot");
    await user.click(await screen.findByRole("button", { name: "Schlafen" }));
    expect(document.querySelector(".robot")).toHaveAttribute("data-mood", "sleep");
    expect(screen.getByText(/^Zzz/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Bewegung anhalten" }));
    expect(document.querySelector(".robot")).toHaveAttribute("data-still");
    await user.click(screen.getByRole("button", { name: "Malen" }));
    // Without motion the finished picture is there at once.
    expect(document.querySelectorAll('.robot rect[fill^="rgb("]')).toHaveLength(160);
  });
});

describe("the companies", () => {
  it("filters both the graph and its sources by relationship", async () => {
    const user = open("?view=companies");
    await user.click(await screen.findByRole("button", { name: "Technik" }));
    expect(document.querySelectorAll(".company-link")).toHaveLength(2);
    expect(document.querySelectorAll(".link-list li")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /^Microsoft/ }));
    expect(screen.getByText(/keine Verbindung hinterlegt/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Beteiligungen" }));
    expect(document.querySelectorAll(".company-link:not([data-faded])")).toHaveLength(1);
    expect(document.querySelectorAll(".link-list li")).toHaveLength(1);
  });

  it("shows both sides for one company", async () => {
    const user = open("?view=companies");
    await user.click(await screen.findByRole("button", { name: /^Microsoft/ }));
    expect(window.location.search).toBe("?view=companies&company=microsoft");
    expect(
      screen.getByRole("heading", { level: 4, name: "26 Minuten am Tag gespart" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 4, name: "Kein Beleg für mehr Leistung" }),
    ).toBeVisible();
    expect(screen.queryByText(/TelefonSeelsorge/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Nvidia/ }));
    expect(screen.getByText(/zeigen wir kein einzelnes Beispiel/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^OpenAI/ }));
    expect(screen.getByRole("link", { name: "TelefonSeelsorge" })).toBeVisible();
  });
});

describe("the data highways", () => {
  const readMeter = () => document.querySelector(".highway-meter")?.textContent;
  const inGroup = (group: string) => within(screen.getByRole("group", { name: group }));

  it("jump to a stage and to another destination", async () => {
    const user = open("?view=network");
    expect(await screen.findByText("Deine Frage ist unterwegs")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Fahrt anhalten" }));
    await user.click(inGroup("Etappen").getByRole("button", { name: "Ashburn" }));
    expect(readMeter()).toMatch(/^7\.\d{3}Kilometer3\dMillisekunden$/);
    await user.click(inGroup("Abspieltempo").getByRole("button", { name: "2×" }));
    expect(readMeter()).toMatch(/^7\.\d{3}Kilometer3\dMillisekunden$/);
    await user.click(screen.getByRole("button", { name: "Zurück zum Start" }));
    expect(readMeter()).toBe("0Kilometer0Millisekunden");
    await user.click(inGroup("Wohin soll deine Frage?").getByRole("button", { name: /^Tokio / }));
    expect(inGroup("Etappen").getByRole("button", { name: "Unter dem Pazifik" })).toBeVisible();
    expect(readMeter()).toBe("0Kilometer0Millisekunden");
    await user.click(screen.getByRole("button", { name: "Fahrt fortsetzen" }));
    expect(screen.getByRole("button", { name: "Fahrt anhalten" })).toBeVisible();
  });

  it("list the cables of a company", async () => {
    const user = open("?view=network");
    const list = () =>
      [...document.querySelectorAll(".cables-list button")].map((name) => name.textContent);
    await screen.findByRole("heading", { name: "Wo läuft das Internet zusammen?" });
    expect(list()).toContain("Frankfurt");
    await user.click(screen.getByRole("button", { name: "Seekabel" }));
    expect(screen.getByRole("heading", { name: "Wem gehören die Datenautobahnen?" })).toBeVisible();
    expect(list()).toHaveLength(18);
    await user.click(inGroup("Kabel nach Eigentümer").getByRole("button", { name: "Microsoft" }));
    expect(list()).toEqual(["MAREA", "Amitié", "NCP"]);
    await user.click(screen.getByRole("button", { name: "Globus anhalten" }));
    expect(screen.getByRole("button", { name: "Globus weiterdrehen" })).toBeVisible();
  });
});

describe("the menu of small screens", () => {
  it("opens and closes with the choice", async () => {
    const user = open("?view=sources");
    const more = screen.getByRole("button", { name: "Mehr" });
    await user.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("link", { name: "Welt" }));
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Wer KI nutzt");
  });
});

describe("what AI can do", () => {
  it("switches the reliability and offers the values as a table", async () => {
    const user = open("?view=skills");
    await user.click(await screen.findByRole("button", { name: "Vier von fünf klappen" }));
    expect(window.location.search).toBe("?view=skills&reliability=most");
    await user.click(screen.getByText("Als Tabelle anzeigen"));
    expect(screen.getByRole("row", { name: /^GPT-5 7\. Aug\. 2025/ })).toBeVisible();
  });
});

describe("the models", () => {
  it("can be searched, filtered and exported", async () => {
    const download = vi.spyOn(downloads, "downloadCsv").mockImplementation(() => undefined);
    const user = open("?view=models");
    await user.type(await screen.findByRole("searchbox"), "AlphaGo Lee");
    expect(await screen.findByRole("link", { name: "AlphaGo Lee" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Als CSV laden" }));
    expect(download.mock.calls[0]?.[1]).toContain("AlphaGo Lee,DeepMind,2016-01-27,games");

    await user.selectOptions(screen.getByRole("combobox", { name: "Bereich" }), "Sprache");
    expect(await screen.findByText(/Kein Modell gefunden/)).toBeVisible();
    expect(window.location.search).toBe("?view=models&area=language");
  });

  it("shows more on request", async () => {
    const user = open("?view=models");
    const list = (await screen.findAllByRole("list")).find((entry) => entry.matches(".model-list"));
    if (!list) throw new Error("The list is missing.");
    expect(within(list).getAllByRole("listitem")).toHaveLength(20);
    await user.click(screen.getByRole("button", { name: "Mehr anzeigen" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(40);
  });
});

describe("the world", () => {
  it("speaks about a hundred people and switches to the builders", async () => {
    const user = open("?view=world");
    expect(
      await screen.findByRole("img", { name: /Deutschland: 32 von 100 Menschen/ }),
    ).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox", { name: "Land" }), "Hongkong");
    expect(screen.getByText(/Zur Nutzung gibt es keine Zahl/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Wer baut KI" }));
    expect(window.location.search).toBe("?view=world&measure=models&country=HK");
    await user.click(screen.getByRole("button", { name: /^USA/ }));
    expect(screen.getByRole("combobox", { name: "Land" })).toHaveValue("US");
    await user.click(screen.getByRole("button", { name: /Alle \d+ Länder anzeigen/ }));
    expect(screen.queryByRole("button", { name: /Länder anzeigen/ })).toBeNull();
  });
});

it("names all sources", async () => {
  open("?view=sources");
  expect(await screen.findByRole("link", { name: /Epoch AI, Data on AI Models/ })).toBeVisible();
  expect(document.title).toBe("Daten und Quellen · KI Insights");
});
