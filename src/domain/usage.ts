import file from "../data/usage.json";

export interface Usage {
  readonly code: string;
  /** Percent of the people from 15 to 64 who used generative AI. */
  readonly share: number;
  readonly previousShare: number;
  readonly rank: number;
}

const rows = file.rows as unknown as readonly (readonly [string, number, number])[];

/** From the most to the least widespread use. */
export const USAGE: readonly Usage[] = rows.map(([code, share, previousShare]) => ({
  code,
  share,
  previousShare,
  // Countries with the same share have the same rank.
  rank: rows.findIndex(([, other]) => other === share) + 1,
}));

export const USAGE_WORLD = file.world;
export const USAGE_SOURCE = file.source;

const byCode = new Map(USAGE.map((usage) => [usage.code, usage]));
export const findUsage = (code: string): Usage | undefined => byCode.get(code);
