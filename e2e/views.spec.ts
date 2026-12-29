import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { countChanges, expect, navigate, openView, test } from "./fixtures";

test("the history can be shared and survives a reload", async ({ page }) => {
  await openView(page, "history");
  await page.getByRole("textbox", { name: "Vergleichsjahr" }).fill("1974");
  await expect(page).toHaveURL(/\?view=history&year=1974$/);
  await navigate(page, "Welt");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wer KI nutzt, wer sie baut");
  await page.goBack();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Vergleichsjahr" })).toHaveValue("1974");
});

test("pointing at the charts explains them", async ({ page }) => {
  for (const [view, text] of [
    ["history", /Rekord/],
    ["models", /Licht|km|Mio\.|Mrd\./],
  ] as const) {
    await openView(page, view);
    const chart = page.locator(".chart").first();
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    if (!box) throw new Error("The chart has no size.");
    await page.mouse.move(box.x + box.width * 0.93, box.y + box.height * 0.18);
    await expect(page.locator(".tooltip")).toContainText(text);
  }
});

test("the map leads to the country behind a shape", async ({ page }) => {
  await openView(page, "world");
  await page.locator('[data-shape="076"]').click();
  await expect(page).toHaveURL(/country=BR/);
  await expect(page.getByRole("combobox", { name: "Land" })).toHaveValue("BR");
});

test("the export contains the filtered models", async ({ page }) => {
  await openView(page, "models", "&area=robotics");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Als CSV laden" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("ki-insights-modelle.csv");
  const lines = (await readFile(await download.path(), "utf8")).trim().split("\r\n");
  expect(lines.length).toBeGreaterThan(20);
  expect(lines.at(-1)).toContain("Theseus,Bell Laboratories,1950-07-02,robotics,40,confident,US");
});

test("switching quickly always ends in the view chosen last", async ({ page }) => {
  await openView(page, "sources");
  const navigation = page.getByRole("navigation");
  await navigation.evaluate((element) => {
    for (const link of element.querySelectorAll("a")) link.click();
    element.querySelector<HTMLAnchorElement>('a[href*="view=world"]')?.click();
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wer KI nutzt, wer sie baut");
  await expect(page.locator(".world-map")).toBeVisible();

  for (const [link, content] of [
    ["Historie", ".year-sentence"],
    ["Können", ".duels"],
    ["Modelle", ".model-list"],
    ["Welt", ".hundred-people"],
    ["Quellen", "#datasets .facts"],
    ["Start", ".story-text"],
  ] as const) {
    await navigate(page, link);
    await expect(page.locator(content)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
});

test("the robot explains what somebody touches, and falls asleep on demand", async ({ page }) => {
  await openView(page, "robot");
  const robot = page.locator(".robot");
  await page.getByRole("button", { name: /^Bauch/ }).click();
  await expect(robot).toHaveAttribute("data-mood", "compute");
  await expect(page.getByRole("heading", { level: 2 })).toContainText("Rechnen");
  await page.getByRole("button", { name: "Schlafen" }).click();
  await expect(robot).toHaveAttribute("data-mood", "sleep");
});

for (const [picture, stop] of [
  [".highway-canvas", "Fahrt anhalten"],
  [".cables-canvas", "Globus anhalten"],
] as const) {
  test(`${stop}: the picture moves until somebody stops it`, async ({ page }) => {
    test.slow();
    await openView(page, "network");
    const read = () => page.locator(picture).screenshot();
    const watch = async () => {
      const before = await read();
      await page.waitForTimeout(400);
      return countChanges(page, before, await read());
    };
    // Two pictures and their comparison take a while on a busy computer.
    const patience = { timeout: 20_000 };
    await expect.poll(watch, patience).toBeGreaterThan(50);
    await page.getByRole("button", { name: stop }).click();
    // Hover effects of the button may take a moment.
    await expect.poll(watch, patience).toBe(0);
    expect(await watch()).toBe(0);
  });
}

test.describe("the globe", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  async function openGlobe(page: Page) {
    await openView(page, "network");
    const globe = page.locator(".cables-canvas");
    await globe.evaluate((element) => {
      element.scrollIntoView({ block: "center" });
    });
    const box = await globe.boundingBox();
    if (!box) throw new Error("The globe has no size.");
    return {
      read: () => globe.screenshot(),
      middle: [box.x + box.width / 2, box.y + box.height / 2] as const,
      isZoomed: () => page.locator(".cables-globe[data-zoomed]").isVisible(),
    };
  }

  test("can be turned by hand", async ({ page }) => {
    const { read, middle } = await openGlobe(page);
    const before = await read();
    await page.mouse.move(...middle);
    await page.mouse.down();
    await page.mouse.move(middle[0] - 90, middle[1] + 30, { steps: 6 });
    await page.mouse.up();
    expect((await read()).equals(before)).toBe(false);
  });

  test("zooms with the wheel, but never holds back somebody who scrolls on", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Phones have no wheel.");
    const { middle, isZoomed } = await openGlobe(page);
    const readScroll = () => page.evaluate(() => window.scrollY);
    const start = await readScroll();
    await page.mouse.move(...middle);
    await page.mouse.wheel(0, -300);
    await expect.poll(isZoomed).toBe(true);
    expect(await readScroll()).toBe(start);
    await page.getByRole("button", { name: "Ganze Erde zeigen" }).click();
    await expect.poll(isZoomed).toBe(false);
    await page.mouse.move(...middle);
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, 200);
    await expect.poll(readScroll).toBeGreaterThan(start);
  });

  test("flies to Frankfurt, and to a cable", async ({ page }) => {
    const { read } = await openGlobe(page);
    const before = await read();
    const names = page.locator(".cables-list");
    await names.getByRole("button", { name: "Frankfurt" }).click();
    await expect(page.locator(".cables-card")).toContainText("DE-CIX");
    await expect(page.locator(".cables-canvas")).toBeInViewport({ ratio: 0.9 });
    await page.getByRole("button", { name: "Seekabel" }).click();
    await names.getByRole("button", { name: "Bifrost" }).click();
    await expect(page.locator(".cables-card")).toContainText("Meta");
    await expect(page.locator(".cables-canvas")).toBeInViewport({ ratio: 0.9 });
    expect((await read()).equals(before)).toBe(false);
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.locator(".cables-card")).toContainText("Wähle ein Kabel");
  });
});

test("the robot can be turned by hand", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "robot");
  const figure = page.locator(".robot-figure");
  await expect(page.locator(".robot-canvas")).toBeVisible();
  const box = await figure.boundingBox();
  if (!box) throw new Error("The robot has no size.");
  const before = await figure.screenshot();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 110, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  expect((await figure.screenshot()).equals(before)).toBe(false);
});

test("light and dark can be chosen, and the choice stays", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openView(page, "companies");
  const getBackground = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const light = await getBackground();
  await page.getByRole("button", { name: "Dunkles Design" }).click();
  await expect.poll(getBackground).not.toBe(light);
  const dark = await getBackground();
  await page.reload();
  await expect(page.locator(".panel").first()).toBeVisible();
  expect(await getBackground()).toBe(dark);
  await page.getByRole("button", { name: "Dunkles Design" }).click();
  await expect.poll(getBackground).toBe(light);
  // Back to what the device says means following it again.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(getBackground).toBe(dark);
});

test("no request leaves the page", async ({ page }) => {
  const origins = new Set<string>();
  page.on("request", (request) => {
    if (request.url().startsWith("http")) origins.add(new URL(request.url()).origin);
  });
  for (const view of [
    "story",
    "history",
    "robot",
    "companies",
    "network",
    "skills",
    "models",
    "world",
  ] as const) {
    await openView(page, view);
  }
  expect([...origins]).toEqual([new URL(page.url()).origin]);
});

test("a dark panel on a light page has the colours of the dark design", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openView(page, "history");
  const getColors = () =>
    page
      .locator(".year-sentence :is(em, strong)")
      .evaluateAll((all) => all.map((element) => getComputedStyle(element).color));
  const dark = await getColors();
  expect(dark).toHaveLength(2);
  await page.emulateMedia({ colorScheme: "light" });
  expect(await getColors()).toEqual(dark);
});
