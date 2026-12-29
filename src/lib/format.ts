import { KILOMETRE, LIGHT_DAY, LIGHT_YEAR } from "../domain/scale";

const LOCALE = "de-DE";
export const NOT_AVAILABLE = "k. A.";
/** Keeps a number and its unit on the same line. */
const NBSP = "\u00A0";

const integerFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const decimalFormat = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const roundFormat = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 3 });
const shortFormat = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 2 });
const dateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormat = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const toUtcDate = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`);

export const formatNumber = (value: number) => integerFormat.format(value);
export const formatPercent = (value: number) => `${decimalFormat.format(value)}${NBSP}%`;
export const formatDate = (isoDate: string) => dateFormat.format(toUtcDate(isoDate));
export const formatMonth = (isoDate: string) => monthFormat.format(toUtcDate(isoDate));

const LARGE_NUMBERS: readonly (readonly [size: number, one: string, many: string])[] = [
  [1e27, "Quadrilliarde", "Quadrilliarden"],
  [1e24, "Quadrillion", "Quadrillionen"],
  [1e21, "Trilliarde", "Trilliarden"],
  [1e18, "Trillion", "Trillionen"],
  [1e15, "Billiarde", "Billiarden"],
  [1e12, "Billion", "Billionen"],
  [1e9, "Milliarde", "Milliarden"],
  [1e6, "Million", "Millionen"],
];

/** Writes large numbers the way people say them: "940 Quadrillionen". */
export function formatLargeNumber(value: number): string {
  // 999.6 million would otherwise read "1.000 Millionen".
  const rounded = Number(value.toPrecision(3));
  const size = LARGE_NUMBERS.find(([start]) => rounded >= start);
  if (!size) return roundFormat.format(value);
  const count = rounded / size[0];
  return `${roundFormat.format(count)}${NBSP}${count === 1 ? size[1] : size[2]}`;
}

const DISTANCE_UNITS: readonly (readonly [
  from: number,
  size: number,
  one: string,
  many: string,
])[] = [
  [LIGHT_YEAR, LIGHT_YEAR, "Lichtjahr", "Lichtjahre"],
  [LIGHT_DAY, LIGHT_DAY, "Lichttag", "Lichttage"],
  [1e9 * KILOMETRE, 1e9 * KILOMETRE, "Mrd. km", "Mrd. km"],
  [1e6 * KILOMETRE, 1e6 * KILOMETRE, "Mio. km", "Mio. km"],
  [KILOMETRE, KILOMETRE, "km", "km"],
  [1, 1, "m", "m"],
  [1e-2, 1e-2, "cm", "cm"],
  [0, 1e-3, "mm", "mm"],
];

/** A length in the unit that people would use for it, with about three digits. */
export function formatDistance(metres: number): string {
  // A tiny tolerance, so that exactly one metre is not "100 cm" because of rounding errors.
  const unit = DISTANCE_UNITS.find(([from]) => metres * (1 + 1e-9) >= from) ?? DISTANCE_UNITS[7];
  if (!unit) return "";
  const text = roundFormat.format(metres / unit[1]);
  return `${text}${NBSP}${text === "1" ? unit[2] : unit[3]}`;
}

/** A span of working time: seconds, minutes or hours. */
export function formatDuration(minutes: number): string {
  if (minutes < 1) return `${shortFormat.format(minutes * 60)}${NBSP}Sekunden`;
  if (minutes < 90) return `${shortFormat.format(minutes)}${NBSP}Minuten`;
  return `${shortFormat.format(minutes / 60)}${NBSP}Stunden`;
}

/** Keeps every percent sign beside its number. */
export const keepTogether = (text: string) => text.replaceAll(" %", `${NBSP}%`);

export function matchesSearch(text: string, query: string): boolean {
  return text.toLocaleLowerCase(LOCALE).includes(query.trim().toLocaleLowerCase(LOCALE));
}
