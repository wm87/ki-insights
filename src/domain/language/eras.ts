/**
 * The stops of the view "language" in the order of the visit. The years are names and not numbers,
 * because the overview, tomorrow and the answer stand in the same row. Kept apart from the view, so
 * that reading an address does not need its code.
 */
export const ERAS = [
  "start",
  "1948",
  "2003",
  "2014",
  "2017",
  "2020",
  "2022",
  "2024",
  "2026",
  "tomorrow",
  "answer",
] as const;
export type Era = (typeof ERAS)[number];
