import { test as base, expect, type Page } from "@playwright/test";
import type { View } from "../src/app/appState";

/** Fails a test on any console error, including violations of the content security policy. */
export const test = base.extend<{ watch: undefined; expectedProblem: RegExp | null }>({
  /** For tests that provoke a failure. All other console errors still count. */
  expectedProblem: [null, { option: true }],
  watch: [
    async ({ page, expectedProblem }, use) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text().slice(0, 300));
      });
      await use(undefined);
      expect(problems.filter((problem) => !expectedProblem?.test(problem))).toEqual([]);
    },
    { auto: true },
  ],
});

/** Opens a view and waits until its content is there. */
export async function openView(page: Page, view: View, query = ""): Promise<void> {
  await page.goto(`./?view=${view}${query}`);
  await expect(
    page.locator(".story-text, .exhibit-text, .panel:not(.status-card)").first(),
  ).toBeVisible();
}

/** Goes to a view the way a person would. On phones some of them are behind "Mehr". */
export async function navigate(page: Page, name: string): Promise<void> {
  const link = page.getByRole("navigation").getByRole("link", { name, exact: true });
  if (!(await link.isVisible()))
    await page.getByRole("button", { name: "Mehr", exact: true }).click();
  await link.click();
}

/**
 * Counts the pixels that differ clearly between two pictures. A browser that scales a canvas to an
 * odd pixel density changes many of them by a few steps of 255, although nothing has moved.
 */
export async function countChanges(page: Page, before: Buffer, after: Buffer): Promise<number> {
  const pictures = [before, after].map((picture) => picture.toString("base64"));
  return page.evaluate(async ([first = "", second = ""]) => {
    const read = async (picture: string) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      context?.drawImage(image, 0, 0);
      return context?.getImageData(0, 0, image.width, image.height).data ?? [];
    };
    const [old, now] = [await read(first), await read(second)];
    let count = 0;
    for (let index = 0; index < old.length; index += 4) {
      const change = Math.max(
        Math.abs((old[index] ?? 0) - (now[index] ?? 0)),
        Math.abs((old[index + 1] ?? 0) - (now[index + 1] ?? 0)),
        Math.abs((old[index + 2] ?? 0) - (now[index + 2] ?? 0)),
      );
      if (change > 60) count += 1;
    }
    return count;
  }, pictures);
}

export { expect };
