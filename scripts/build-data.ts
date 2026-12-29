/**
 * Turns Epoch AI's table of notable models into the small file that the app ships.
 *
 *   node scripts/build-data.ts path/to/notable_ai_models.csv 2026-12-23
 *
 * Source: https://epoch.ai/data/notable_ai_models.csv, CC BY. Texts such as abstracts stay out.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseCsv } from "../src/domain/csv.ts";
import type { ModelRow, ModelsFile } from "../src/domain/modelsFile.ts";

const COUNTRY_CODES: Record<string, string> = {
  Argentina: "AR",
  Australia: "AU",
  Austria: "AT",
  Belgium: "BE",
  Canada: "CA",
  China: "CN",
  Croatia: "HR",
  Czechia: "CZ",
  Denmark: "DK",
  Finland: "FI",
  France: "FR",
  Germany: "DE",
  "Hong Kong": "HK",
  India: "IN",
  "Iran (Islamic Republic of)": "IR",
  Ireland: "IE",
  Israel: "IL",
  Italy: "IT",
  Japan: "JP",
  Malaysia: "MY",
  Netherlands: "NL",
  Norway: "NO",
  Poland: "PL",
  Russia: "RU",
  "Saudi Arabia": "SA",
  Singapore: "SG",
  "South Korea": "KR",
  Spain: "ES",
  Sweden: "SE",
  Switzerland: "CH",
  Taiwan: "TW",
  "United Arab Emirates": "AE",
  "United Kingdom": "GB",
  "United States of America": "US",
};
/** Not a country. */
const IGNORED_COUNTRIES = new Set(["Multinational"]);

const [, , csvPath, retrieved] = process.argv;
if (!csvPath || !retrieved || !/^\d{4}-\d{2}-\d{2}$/.test(retrieved)) {
  throw new Error("Usage: node scripts/build-data.ts <notable_ai_models.csv> <YYYY-MM-DD>");
}

const splitList = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean),
  ),
];

/** Three significant digits. The estimates are far less precise than that. */
function toNumber(text: string): number | null {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) && value > 0 ? Number(value.toPrecision(6)) : null;
}

function toLink(text: string): string | null {
  const first = text.split(/\s+/).find((part) => URL.canParse(part));
  return first?.startsWith("https://") ? first : null;
}

function toCountries(text: string): readonly string[] {
  return splitList(text)
    .filter((name) => !IGNORED_COUNTRIES.has(name))
    .map((name) => {
      const code = COUNTRY_CODES[name];
      if (!code) throw new Error(`Unknown country: ${name}`);
      return code;
    });
}

const content = await readFile(csvPath);
const records = parseCsv(content.toString("utf8"));
const rows = records
  .map((record): ModelRow => {
    const read = (column: string) => {
      const value = record[column];
      if (value === undefined) throw new Error(`Missing column: ${column}`);
      return value.trim();
    };
    const date = read("Publication date");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid date: ${date}`);
    return [
      read("Model"),
      splitList(read("Organization")).join(", "),
      date,
      splitList(read("Domain")).join(","),
      toNumber(read("Training compute (FLOP)")),
      read("Confidence"),
      toCountries(read("Country (of organization)")).join(","),
      toLink(read("Link")),
      toNumber(read("Training power draw (W)")),
      read("Model accessibility").startsWith("Open weights"),
    ];
  })
  .sort((a, b) => (a[2] === b[2] ? a[0].localeCompare(b[0], "en") : a[2] < b[2] ? -1 : 1));

const head: Omit<ModelsFile, "rows"> = {
  source: "https://epoch.ai/data/notable_ai_models.csv",
  sha256: createHash("sha256").update(content).digest("hex"),
  retrieved,
};
const body = rows.map((row) => `    ${JSON.stringify(row)}`).join(",\n");
await writeFile(
  new URL("../src/data/models.json", import.meta.url),
  `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "rows": [\n${body}\n  ]\n}\n`,
);
console.log(`${rows.length} models written.`);
