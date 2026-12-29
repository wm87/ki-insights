import { expect, openView, test } from "./fixtures";

test("searches across views and preserves the selected model", async ({ page, isMobile }) => {
  await openView(page, "robot");
  if (isMobile) await page.getByRole("button", { name: "Mehr", exact: true }).click();
  await page.getByRole("button", { name: "Suche", exact: true }).click();
  const field = page.getByRole("textbox", { name: "Suchbegriff" });
  await field.fill("1998");
  await field.press("Enter");
  await expect(page).toHaveURL(/view=history.*year=1998/);
  await expect(page.locator(".panel").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await field.fill("Perceptron");
  await field.press("Enter");
  await expect(page.locator(".model-card h3")).toContainText("Perceptron");
  await page.reload();
  await expect(page.locator(".model-card h3")).toContainText("Perceptron");
});
