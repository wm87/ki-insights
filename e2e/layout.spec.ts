import type { Page } from "@playwright/test";
import { VIEWS } from "../src/app/appState";
import { expect, openView, test } from "./fixtures";

/** Around every breakpoint, plus the narrowest width that WCAG 1.4.10 asks for. */
const WIDTHS = [320, 375, 600, 641, 767, 768, 1004, 1023, 1024, 1440];
/** WCAG 2.5.8. */
const MIN_TARGET_SIZE = 24;

/**
 * Leaves the 3D scenes empty. Everything around them, such as labels and controls, stays as it is.
 * Without a graphics card a picture takes seconds, and here every width would need new ones.
 */
async function skipDrawing(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const context = WebGL2RenderingContext.prototype;
    const draw = () => undefined;
    context.drawArrays = draw;
    context.drawArraysInstanced = draw;
    context.drawElements = draw;
    context.drawElementsInstanced = draw;
  });
}

for (const view of VIEWS) {
  test(`${view} fits every width and is easy to tap`, async ({ page }, { project }) => {
    test.skip(project.name === "mobile", "The widths are set here, one project is enough.");
    await skipDrawing(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openView(page, view, "&year=1957&company=xai");

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      // Charts follow the width of their container one frame later.
      await page.waitForTimeout(80);
      const problems = await page.evaluate((minimum) => {
        const isVisible = (element: Element) => element.getClientRects().length > 0;
        const describe = (element: Element) =>
          (element.textContent.trim() || element.className || element.tagName).slice(0, 60);

        const scrolling = [document.documentElement, ...document.querySelectorAll("body *")]
          .filter((element) => {
            const { overflowX } = getComputedStyle(element);
            const canScroll = element === document.documentElement || /auto|scroll/.test(overflowX);
            return canScroll && element.scrollWidth > element.clientWidth;
          })
          .filter((element) => !element.matches(".table-scroll"))
          .map((element) => `scrolls sideways: ${describe(element)}`);

        const tooSmall = [...document.querySelectorAll("button, summary, select, input, nav a")]
          .filter(isVisible)
          .filter((element) => {
            const { width: inline, height: block } = element.getBoundingClientRect();
            return inline < minimum || block < minimum;
          })
          .map((element) => `too small: ${describe(element)}`);

        const spilling = [...document.querySelectorAll("nav a span")]
          .filter(isVisible)
          .filter((label) => {
            const inner = label.getBoundingClientRect();
            const outer = label.closest("a")?.getBoundingClientRect() ?? inner;
            return inner.left < outer.left || inner.right > outer.right;
          })
          .map((label) => `spills over: ${describe(label)}`);

        const overflowing = [...document.querySelectorAll(".stat dd, .story-figures dd")]
          .filter((value) => value.scrollWidth > value.clientWidth)
          .map((value) => `does not fit: ${describe(value)}`);

        // What is too wide may be hidden, so that no scroll bar gives it away.
        const cutOff = [
          ...document.querySelectorAll(".chart text, main :is(button, select, input, a)"),
        ]
          .filter((element) => element.checkVisibility() && !element.closest(".table-scroll"))
          .filter((element) => {
            const inner = element.getBoundingClientRect();
            return inner.left < 0 || inner.right > document.documentElement.clientWidth;
          })
          .map((element) => `cut off: ${describe(element)}`);

        const ticks = [...document.querySelectorAll(".story-tick")]
          .filter(isVisible)
          .map((tick) => tick.getBoundingClientRect())
          .sort((a, b) => a.left - b.left);
        const touching = ticks
          .filter((tick, index) => (ticks[index + 1]?.left ?? Infinity) < tick.right)
          .map((tick) => `ticks touch at ${tick.left}`);

        return [...scrolling, ...tooSmall, ...spilling, ...overflowing, ...cutOff, ...touching];
      }, MIN_TARGET_SIZE);
      expect(problems, `at ${width} px`).toEqual([]);
    }
  });
}

test("a long title leaves the switch for light and dark on the page", async ({ page }) => {
  // Narrower than any test above: a folded phone. The longest word stands above the data highways.
  await page.setViewportSize({ width: 280, height: 653 });
  await openView(page, "network");
  await expect(page.locator(".page-header button")).toBeInViewport({ ratio: 1 });
});

test("a border never makes a box wider, not even inside of details", async ({ page }) => {
  for (const view of ["history", "network", "skills", "world"] as const) {
    await openView(page, view);
    const others = await page
      .locator("details *")
      .evaluateAll(
        (all) => all.filter((one) => getComputedStyle(one).boxSizing !== "border-box").length,
      );
    expect(others, view).toBe(0);
  }
});

test("charts have the right width from the first picture on", async ({ page }) => {
  // Notes the width of every chart in the very moment it enters the page.
  await page.addInitScript(() => {
    const widths: number[] = [];
    Object.assign(window, { chartWidths: widths });
    const look = () => {
      const chart = document.querySelector(".chart");
      if (chart) widths.push(Number(chart.getAttribute("width")) - chart.clientWidth);
      if (widths.length < 5) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (const view of ["history", "skills", "models"] as const) {
    await openView(page, view);
    await expect(page.locator(".chart").first()).toBeVisible();
    await page.waitForFunction(
      () => (window as { chartWidths?: number[] }).chartWidths?.length === 5,
    );
    const differences = await page.evaluate(
      () => (window as { chartWidths?: number[] }).chartWidths ?? [],
    );
    for (const difference of differences) expect(Math.abs(difference), view).toBeLessThanOrEqual(1);
  }
});
