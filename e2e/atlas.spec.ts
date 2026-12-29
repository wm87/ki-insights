import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, openView, test } from "./fixtures";

test("loads the full atlas only on zoom, losslessly and once across repeated zooms", async ({
  page,
}) => {
  const requests: string[] = [];
  const errors: string[] = [];
  const atlas = /\/countries-50m-[\w-]+\.bin$/;
  page.on("request", (request) => {
    if (atlas.test(request.url())) requests.push(request.url());
  });
  page.on("console", (msg) => {
    if (msg.text().includes("fine coasts are missing")) errors.push(msg.text());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openView(page, "network");
  const cities = page.locator(".cables-list");
  await expect(cities.getByRole("button", { name: "Frankfurt" })).toBeVisible();
  expect(requests).toEqual([]);
  const download = page.waitForResponse(atlas);
  await cities.getByRole("button", { name: "Frankfurt" }).click();
  const response = await download;
  expect(response.ok()).toBe(true);
  const data = await response.body();
  expect(data.length).toBeLessThan(250000);
  expect(gunzipSync(data).equals(readFileSync("node_modules/world-atlas/countries-50m.json"))).toBe(
    true,
  );
  await page.getByRole("button", { name: "Ganze Erde zeigen" }).click();
  await cities.getByRole("button", { name: "Frankfurt" }).click();
  expect(requests).toHaveLength(1);
  expect(errors).toEqual([]);
});
