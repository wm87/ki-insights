/**
 * Recreates the pictures of the README. Needs a build: `npm run build && npm run docs:screenshots`.
 * With names behind it, only these are taken: `npm run docs:screenshots -- robot world`.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import { preview } from "vite";
import { createAnimatedWebp, type AnimationFrame } from "./animatedWebp.ts";

const TARGET = fileURLToPath(new URL("../docs/screenshots/", import.meta.url));
const ADDRESS = "http://localhost:4339/";
const DESKTOP = { width: 1440, height: 860 };
const PHONE = { width: 390, height: 844 };
const FILM = { width: 1120, height: 630 };
/** Without the empty strip where the controls of the player would be. */
const FILM_CUT = { x: 0, y: 0, width: FILM.width, height: 540 };

/** The film of the README hides everything that is there to be used or read slowly. */
const FILM_STYLE = `
  .sidebar, .story-header, .story-player, .story-text > :not(.story-date, h2) { display: none !important; }
  .story { padding-block: 2.5rem !important; }
  .story-figures { align-items: start; align-content: start; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
`;
const FILM_STEPS = 11;
const FILM_STEP_MILLISECONDS = 70;
const FILM_REST_MILLISECONDS = 1300;
const FILM_LAST_REST_MILLISECONDS = 3200;

interface Shot {
  readonly name: string;
  readonly query: string;
  readonly scheme: "light" | "dark";
  readonly isPhone?: boolean;
  /** Brings the page into the state that the picture shows. */
  readonly prepare?: (page: Page) => Promise<void>;
}

const goToEndOfStory = async (page: Page) => {
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
};
/** The glass ball learns on this computer. Its last step is the picture worth showing. */
const waitUntilTrained = async (page: Page) => {
  await page
    .getByText("Dieses Netz hat eben auf deinem Gerät gelernt")
    .waitFor({ timeout: 60_000 });
};
const waitUntilRound = async (page: Page) => {
  await page.getByText("Fertig nach").waitFor({ timeout: 60_000 });
};

const SHOTS: readonly Shot[] = [
  { name: "story-face", query: "", scheme: "dark", prepare: goToEndOfStory },
  { name: "learn-earth", query: "?view=learn", scheme: "dark", prepare: waitUntilRound },
  {
    name: "learn-net",
    query: "?view=learn&exhibit=net",
    scheme: "dark",
    prepare: waitUntilTrained,
  },
  { name: "language-2017", query: "?view=language&era=2017", scheme: "dark" },
  { name: "robot", query: "?view=robot", scheme: "light" },
  { name: "companies", query: "?view=companies", scheme: "light" },
  {
    name: "network",
    query: "?view=network",
    scheme: "dark",
    prepare: async (page) => {
      await page.getByRole("button", { name: "Unter dem Atlantik" }).click();
    },
  },
  { name: "skills", query: "?view=skills", scheme: "dark" },
  { name: "world", query: "?view=world", scheme: "dark" },
  { name: "phone-story", query: "", scheme: "dark", isPhone: true, prepare: goToEndOfStory },
  { name: "phone-language", query: "?view=language&era=2017", scheme: "dark", isPhone: true },
  { name: "phone-robot", query: "?view=robot", scheme: "light", isPhone: true },
];

const wanted = process.argv.slice(2);
const isWanted = (name: string) => wanted.length === 0 || wanted.includes(name);

await mkdir(TARGET, { recursive: true });
const server = await preview({ preview: { port: 4339, strictPort: true } });
const browser = await chromium.launch({ channel: process.env["PLAYWRIGHT_CHANNEL"] ?? "chrome" });
const encoder = await browser.newPage();

/** Chrome itself writes the WebP files, so that no further package is needed. */
async function toWebp(png: Buffer, quality: number): Promise<Buffer> {
  const base64 = await encoder.evaluate(
    async ([source, level]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", level).split(",")[1] ?? "";
    },
    [png.toString("base64"), quality] as const,
  );
  return Buffer.from(base64, "base64");
}

async function openPage(query: string, options: Parameters<typeof browser.newPage>[0]) {
  const page = await browser.newPage({ reducedMotion: "reduce", locale: "de-DE", ...options });
  await page.goto(`${ADDRESS}${query}`);
  await page.locator(".story-text, .exhibit-text, .panel:not(.status-card)").first().waitFor();
  return page;
}

async function takeShot({ name, query, scheme, isPhone = false, prepare }: Shot): Promise<void> {
  const page = await openPage(query, {
    viewport: isPhone ? PHONE : DESKTOP,
    deviceScaleFactor: isPhone ? 2 : 1,
    colorScheme: scheme,
  });
  // Scenes load their code and measure themselves after the first picture.
  await page.waitForTimeout(4_000);
  await prepare?.(page);
  await page.waitForTimeout(1_500);
  await writeFile(`${TARGET}${name}.webp`, await toWebp(await page.screenshot(), 0.86));
  await page.close();
}

/** The whole journey in some seconds: quick on the way, with a rest at every chapter. */
async function takeFilm(): Promise<void> {
  const page = await openPage("", { viewport: FILM, colorScheme: "dark", bypassCSP: true });
  await page.addStyleTag({ content: FILM_STYLE });
  await page.waitForTimeout(4_000);
  const slider = page.locator(".story-scrubber input");
  const last = Number(await slider.getAttribute("max"));
  const marks = await page
    .locator(".story-mark")
    .evaluateAll((all) =>
      all.map((mark) => Number.parseFloat((mark as HTMLElement).style.insetInlineStart)),
    );
  const stops = marks.map((percent) => Math.round((percent / 100) * last));

  const frames: AnimationFrame[] = [];
  const addFrame = async (position: number, milliseconds: number) => {
    await slider.evaluate((element, value) => {
      // The setter of the prototype, because React overwrites the one of the element.
      Reflect.set(HTMLInputElement.prototype, "value", String(value), element);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });
    }, position);
    frames.push({
      webp: await toWebp(await page.screenshot({ clip: FILM_CUT }), 0.62),
      milliseconds,
    });
  };
  for (const [index, stop] of stops.entries()) {
    const from = stops[index - 1];
    for (let step = 1; from !== undefined && step < FILM_STEPS; step += 1) {
      const share = step / FILM_STEPS;
      const eased = share * share * (3 - 2 * share);
      await addFrame(Math.round(from + (stop - from) * eased), FILM_STEP_MILLISECONDS);
    }
    const isLast = index === stops.length - 1;
    await addFrame(stop, isLast ? FILM_LAST_REST_MILLISECONDS : FILM_REST_MILLISECONDS);
  }
  await writeFile(
    `${TARGET}journey.webp`,
    createAnimatedWebp(FILM_CUT.width, FILM_CUT.height, frames),
  );
  await page.close();
}

const tasks = SHOTS.filter(({ name }) => isWanted(name)).map((shot) => () => takeShot(shot));
if (isWanted("journey")) tasks.unshift(takeFilm);
/** Four at a time: the scenes calculate a lot, and a busy computer would delay the pictures. */
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let task = tasks.shift(); task; task = tasks.shift()) await task();
  }),
);

await browser.close();
await server.close();
