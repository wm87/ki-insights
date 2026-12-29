import { toYear } from "./time";

export const RELIABILITIES = ["half", "most"] as const;
/** `half`: half of the attempts succeed. `most`: four out of five do. */
export type Reliability = (typeof RELIABILITIES)[number];

export interface Estimate {
  readonly minutes: number;
  readonly low: number;
  readonly high: number;
}

export interface Horizon extends Record<Reliability, Estimate> {
  readonly name: string;
  readonly date: string;
  readonly year: number;
}

type HorizonRow = readonly [
  name: string,
  date: string,
  half: readonly number[],
  most: readonly number[],
];

/** Above this METR calls its own measurements unreliable. */
export const RELIABLE_MINUTES = 16 * 60;

/**
 * Minutes a human expert needs for the tasks that a model still manages: estimate, lower and upper
 * end of the 95 % interval. Only models that were the best when they came out.
 * Source: METR-Horizon-v1.1, https://metr.org/assets/benchmark_results_1_1.yaml, CC BY 4.0.
 */
// prettier-ignore
const HORIZON_ROWS: readonly HorizonRow[] = [
  ["GPT-2", "2019-02-14", [0.05378, 0.009994, 0.1418], [0.0128, 0.001589, 0.06861]],
  ["GPT-3", "2020-05-28", [0.1441, 0.09332, 0.2212], [0.05624, 0.03481, 0.1058]],
  ["GPT-3.5", "2022-03-15", [0.5992, 0.2551, 1.116], [0.2554, 0.1416, 0.4929]],
  ["GPT-4", "2023-03-14", [3.987, 1.933, 7.995], [0.8896, 0.343, 2.524]],
  ["GPT-4 Turbo (Nov. 2023)", "2023-11-06", [4.045, 1.867, 8.443], [0.783, 0.2766, 2.358]],
  ["GPT-4o", "2024-05-13", [6.991, 4.001, 12.91], [1.267, 0.563, 3.015]],
  ["Claude 3.5 Sonnet", "2024-06-20", [11.4, 5.49, 22.38], [1.672, 0.5793, 4.574]],
  ["o1-preview", "2024-09-12", [20.33, 11.72, 33.38], [4.421, 2.013, 8.912]],
  ["Claude 3.5 Sonnet (Okt. 2024)", "2024-10-22", [20.52, 10.14, 40.82], [2.596, 0.8938, 7.364]],
  ["o1", "2024-12-05", [38.83, 21.16, 64.95], [7.09, 3.036, 16.64]],
  ["Claude 3.7 Sonnet", "2025-02-24", [60.39, 33.01, 104.2], [12.09, 4.576, 28.89]],
  ["o3", "2025-04-16", [119.7, 74.62, 190.9], [29.98, 15.13, 57.82]],
  ["GPT-5", "2025-08-07", [203, 112.6, 405.6], [38.31, 19.18, 70.09]],
  ["Gemini 3 Pro", "2025-11-18", [224.3, 139.6, 379.2], [54.14, 25.65, 103.3]],
  ["Claude Opus 4.5", "2025-11-24", [293, 161.7, 623.7], [49.43, 20.66, 104.6]],
  ["GPT-5.2", "2025-12-11", [352.2, 198.1, 815.2], [66, 31.67, 131.7]],
  ["Claude Opus 4.6", "2026-02-05", [718.8, 316.7, 3634], [69.87, 27.03, 170.4]],
  ["Claude Mythos Preview (frühe Fassung)", "2026-04-07", [1045, 508.9, 3304], [185.9, 97.3, 398.5]],
];

const toEstimate = ([minutes = 0, low = 0, high = 0]: readonly number[]): Estimate => ({
  minutes,
  low,
  high,
});

export const HORIZONS: readonly Horizon[] = HORIZON_ROWS.map(([name, date, half, most]) => ({
  name,
  date,
  year: toYear(date),
  half: toEstimate(half),
  most: toEstimate(most),
}));
