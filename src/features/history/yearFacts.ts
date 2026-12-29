import { MODELS } from "../../domain/models";
import { getRecordAt, LATEST_RECORD, type RecordEntry } from "../../domain/records";

export interface YearFacts {
  /** The largest training up to the end of the year. */
  readonly record: RecordEntry;
  /** How many times more computing steps the latest record took. */
  readonly growth: number;
  /** Models that had come out by the end of the year. */
  readonly modelCount: number;
}

export function getYearFacts(year: number): YearFacts {
  const end = year + 0.9999;
  const record = getRecordAt(end);
  if (!record) throw new Error(`There is no record before the Perceptron: ${year}`);
  return {
    record,
    growth: 10 ** (LATEST_RECORD.decades - record.decades),
    modelCount: MODELS.filter((model) => model.year <= end).length,
  };
}
