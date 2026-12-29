/** How sure Epoch AI is of an estimate. */
export type Confidence = "confident" | "likely" | "speculative" | "unknown";

/**
 * How many times too high or too low an estimate may be, by the classes of Epoch AI. It means these
 * as ranges that hold the true value in 90 of 100 cases and not as hard limits. This is the only
 * place for these numbers: a picture and the text beside it must never disagree about them.
 */
export const ERROR_FACTORS = {
  confident: 3,
  likely: 10,
  speculative: 31,
  unknown: null,
} as const satisfies Record<Confidence, number | null>;

/** Where Epoch AI says how its classes are meant. Checked on 28 December 2026. */
export const CONFIDENCE_SOURCE = {
  label: "Epoch AI, Estimating confidence",
  url: "https://epoch.ai/data/ai-models-documentation/estimation",
} as const;

/** Computing steps, like the estimate itself. The scale is linear, so lengths keep the factor. */
export interface EstimateRange {
  readonly factor: number;
  readonly low: number;
  readonly high: number;
}

interface Estimated {
  readonly compute: number | null;
  readonly confidence: Confidence;
}

/** Where the true value may lie. `null` without an estimate, or if nobody says how good it is. */
export function getRange({ compute, confidence }: Estimated): EstimateRange | null {
  const factor = ERROR_FACTORS[confidence];
  if (compute === null || factor === null) return null;
  return { factor, low: compute / factor, high: compute * factor };
}
