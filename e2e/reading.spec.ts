import { expect, openView, test } from "./fixtures";

test("the chapter index jumps to a paused scene", async ({ page }) => {
  await openView(page, "story");
  await page.getByRole("button", { name: /^Kapitel \d{2} \/ 10$/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Schachmatt/ })
    .click();
  await expect(page.getByRole("heading", { name: "Schachmatt" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abspielen" })).toBeVisible();
  // Whoever shares this address shows the same scene.
  await expect(page).toHaveURL(/[?&]chapter=3$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Schachmatt" })).toBeVisible();
});

test("year shortcuts and the epoch index lead to the selected period", async ({ page }) => {
  await openView(page, "history");
  await page.getByRole("button", { name: "1997", exact: true }).click();
  await expect(page.getByRole("slider")).toHaveValue("1997");
  await page.locator(".epoch-links a[aria-current]").click();
  await expect(page.locator("h2:target")).toBeInViewport();
});

test("the results and country comparison follow the controls", async ({ page }) => {
  await openView(page, "skills");
  const latest = page.locator(".skill-results strong").last();
  const baseline = await latest.innerText();
  await page.getByRole("button", { name: "Vier von fünf klappen" }).click();
  await expect(latest).not.toHaveText(baseline);
  await openView(page, "world");
  await page.getByRole("combobox", { name: "Vergleichen mit" }).selectOption("JP");
  await expect(page.locator(".country-bar").last()).toContainText("Japan");
  await page.getByRole("button", { name: "Wer baut KI" }).click();
  await expect(page.locator(".country-bar").last()).toContainText("Modell");
});

test("model details, sorting and source links are usable", async ({ page }) => {
  await openView(page, "models");
  await page.getByRole("combobox", { name: "Sortierung" }).selectOption("compute");
  const row = page.locator(".model-list li").nth(1);
  const title = await row.locator("strong").innerText();
  await row.getByRole("button").click();
  await expect(page.locator(".model-card h3")).toHaveText(title);
  await openView(page, "sources");
  await page.getByRole("link", { name: /Wie sicher die Zahlen sind/ }).click();
  await expect(page.locator("#certainty h2")).toBeInViewport();
});
