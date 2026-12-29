const DAY_MS = 86_400_000;

/** Turns an ISO date into a number that can be drawn, for example 2020.5. */
export function toYear(isoDate: string): number {
  const time = Date.parse(`${isoDate}T00:00:00Z`);
  const year = Number(isoDate.slice(0, 4));
  const start = Date.UTC(year, 0, 1);
  return year + (time - start) / (Date.UTC(year + 1, 0, 1) - start);
}

export function toIsoDate(year: number): string {
  const whole = Math.floor(year);
  const start = Date.UTC(whole, 0, 1);
  const time = start + (year - whole) * (Date.UTC(whole + 1, 0, 1) - start);
  // Half a minute of tolerance, so that rounding errors never lead to the day before.
  return new Date(Math.floor((time + 30_000) / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}
