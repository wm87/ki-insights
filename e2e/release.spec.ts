import type { Page } from "@playwright/test";
import { expect, navigate, openView, test } from "./fixtures";

// The missing file is what these tests are about, so its error messages are expected.
test.use({ expectedProblem: /404|dynamically imported module/ });

const WORLD_CODE = "**/assets/WorldView-*.js";

function countPageLoads(page: Page): () => number {
  let count = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest()) count += 1;
  });
  return () => count;
}

test("a page from before a release updates itself and keeps the selection", async ({ page }) => {
  const getPageLoads = countPageLoads(page);
  // What a release changes: the published page names another main script, and old chunks are gone.
  await page.route(/\/$/, async (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    const response = await route.fetch();
    const body = (await response.text()).replace(/index-[\w-]+\.js/, "index-newer.js");
    return route.fulfill({ response, body });
  });
  await page.route(WORLD_CODE, (route) =>
    getPageLoads() > 1 ? route.continue() : route.fulfill({ status: 404 }),
  );

  await openView(page, "history", "&year=1974");
  await navigate(page, "Welt");
  await expect(page.locator(".world-map")).toBeVisible();
  await expect(page).toHaveURL(/view=world&year=1974/);
  expect(getPageLoads()).toBe(2);
});

test("a page that is up to date explains the failure instead of reloading", async ({ page }) => {
  const getPageLoads = countPageLoads(page);
  await page.route(WORLD_CODE, (route) => route.fulfill({ status: 404 }));
  await openView(page, "history");
  await navigate(page, "Welt");
  await expect(page.getByRole("alert")).toContainText("konnte nicht angezeigt werden");
  await expect(page.getByRole("button", { name: "Seite neu laden" })).toBeVisible();
  expect(getPageLoads()).toBe(1);
});
