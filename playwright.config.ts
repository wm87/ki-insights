import { defineConfig, devices } from "@playwright/test";

const isCi = Boolean(process.env["CI"]);
/** CI builds once, tests that build in several jobs and then publishes it. */
const isPrebuilt = Boolean(process.env["PLAYWRIGHT_PREBUILT"]);
const PORT = 4329;
/** A sub-path, as on GitHub Pages, so that the tests see the same kind of URLs. */
const SITE_URL = `http://localhost:${PORT}/ki-insights/`;

/** CI installs Playwright's Chromium. Locally the installed Chrome is used, nothing is downloaded. */
const channel = process.env["PLAYWRIGHT_CHANNEL"] ?? (isCi ? undefined : "chrome");
const browser = channel === undefined ? {} : { channel };

export default defineConfig({
  testDir: "e2e",
  forbidOnly: isCi,
  fullyParallel: true,
  reporter: isCi ? [["github"], ["html", { open: "never" }]] : "list",
  retries: isCi ? 1 : 0,
  // The computers of the CI have no graphics card. They draw the scenes slowly, one page at a time.
  ...(isCi && { workers: 1, timeout: 120_000, expect: { timeout: 20_000 } }),
  use: {
    baseURL: SITE_URL,
    locale: "de-DE",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], ...browser } },
    { name: "mobile", use: { ...devices["Pixel 7"], ...browser } },
  ],
  webServer: {
    command: `${isPrebuilt ? "" : "npm run build && "}npm run preview -- --base ${new URL(SITE_URL).pathname} --port ${PORT} --strictPort`,
    url: SITE_URL,
    reuseExistingServer: false,
  },
});
