import type { Hub } from "../../domain/hubs";

const decimalFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

/** Peaks are only comparable with their date and the places that they count. */
export function formatPeak({ terabits, date, scope }: NonNullable<Hub["peak"]>): string {
  const details = [date, scope].filter((detail) => detail !== undefined).join(", ");
  return `${decimalFormat.format(terabits)}\u00A0Tbit/s (${details})`;
}
