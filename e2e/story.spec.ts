import type { Page } from "@playwright/test";
import { expect, openView, test } from "./fixtures";

const readPixels = (page: Page) =>
  page.locator(".story-canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const data = canvas
      .getContext("2d")
      ?.getImageData(0, 0, canvas.width, Math.round(canvas.height * 0.6)).data;
    let sum = 0;
    const colors = new Set<number>();
    for (let index = 0; data && index < data.length; index += 404) {
      const value =
        ((data[index] ?? 0) << 16) | ((data[index + 1] ?? 0) << 8) | (data[index + 2] ?? 0);
      colors.add(value);
      sum = (sum * 31 + value) % 1_000_000_007;
    }
    return { sum, colors: colors.size };
  });

test("the site opens with a story that plays and can be stopped", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 2, name: "Ein Millimeter" })).toBeVisible();
  const date = page.locator(".story-status strong");
  await expect(date).not.toHaveText("Januar 1957", { timeout: 15_000 });
  await page.getByRole("button", { name: "Anhalten" }).click();
  await expect(page.getByRole("button", { name: "Abspielen" })).toBeVisible();
  const stopped = await date.innerText();
  await page.waitForTimeout(400);
  expect(await date.innerText()).toBe(stopped);
});

test("every chapter draws a picture of its own", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "story");
  const next = page.getByRole("button", { name: "Nächstes Kapitel" });
  const pictures = new Set<number>();
  for (let chapter = 1; chapter <= 10; chapter += 1) {
    const { sum, colors } = await readPixels(page);
    expect(colors, `chapter ${chapter}`).toBeGreaterThan(20);
    pictures.add(sum);
    if (chapter < 10) await next.click();
  }
  expect(pictures.size).toBe(10);
});

test("every light in the face has a name", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "story");
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("heading", { level: 2, name: "Und der Mensch?" })).toBeVisible();
  const box = await page.locator(".story-canvas").boundingBox();
  if (!box) throw new Error("The canvas has no size.");
  const isPhone = box.width < 768;
  const x = box.x + box.width * (isPhone ? 0.5 : 0.685);
  const y = box.y + box.height * (isPhone ? 0.2 : 0.35);
  // Like a hand that keeps moving: the first event may come before the first picture.
  let shift = 0;
  await expect(async () => {
    shift = 1 - shift;
    await page.mouse.move(x + shift, y);
    await expect(page.locator(".pointer-tooltip strong")).not.toBeEmpty({ timeout: 400 });
  }).toPass({ timeout: 5_000 });
});

test("the wheel zooms where the page itself does not scroll", async ({ page }, { project }) => {
  test.skip(project.name === "mobile", "Phones have no wheel.");
  await page.goto("./");
  await expect(page.locator(".story-text")).toBeVisible();
  const reach = page.locator(".story-figures dd").first();
  await expect(reach).toHaveText(/^1\smm$/);
  await page.mouse.move(800, 300);
  for (let notch = 0; notch < 12; notch += 1) await page.mouse.wheel(0, 100);
  await expect(reach).toHaveText(/m$/);
  await expect(reach).not.toHaveText(/mm$/);
  await expect(page.getByRole("button", { name: "Abspielen" })).toBeVisible();
});

test("nobody is moved who prefers stillness", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "story");
  await expect(page.getByRole("button", { name: "Abspielen" })).toBeVisible();
  await page.getByRole("button", { name: "Nächstes Kapitel" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Die Post lernt lesen" })).toBeVisible();
});

test("everything important fits on one screen", async ({ page }, { project }) => {
  test.skip(project.name === "mobile", "The sizes are set here, one project is enough.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "story");
  const next = page.getByRole("button", { name: "Nächstes Kapitel" });
  const titles = new Set<string>();
  for (;;) {
    const title = await page.getByRole("heading", { level: 2 }).innerText();
    titles.add(title);
    for (const [width, height] of [
      [320, 640],
      [360, 740],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1366, 620],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      const explore = await page.getByRole("link", { name: "Zur Historie" }).boundingBox();
      const navigation = await page.getByRole("navigation").boundingBox();
      const isBottomBar = (navigation?.width ?? 0) === width;
      const limit = isBottomBar ? (navigation?.y ?? 0) : height;
      const bottom = (explore?.y ?? Infinity) + (explore?.height ?? 0);
      expect(bottom, `${title} at ${width} x ${height}`).toBeLessThanOrEqual(limit);
    }
    if ((await next.getAttribute("aria-disabled")) === "true") break;
    await next.click();
  }
  expect(titles.size).toBe(10);
});

test("the arrow keys move the slider step by step", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "story");
  const slider = page.getByRole("slider", { name: "Ort auf der Reise" });
  await slider.focus();
  for (let step = 1; step <= 60; step += 1) {
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue(String(step));
  }
});
