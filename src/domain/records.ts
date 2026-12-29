import { MODELS, type Model } from "./models";

export interface RecordEntry {
  readonly model: Model;
  readonly year: number;
  readonly decades: number;
}

/**
 * The training runs that needed more computing steps than all before them, starting with the
 * Perceptron. Before it there is only a mechanical mouse.
 */
export function findRecords(models: readonly Model[]): readonly RecordEntry[] {
  const records: RecordEntry[] = [];
  for (const model of models) {
    if (model.decades === null || model.decades < -1e-3) continue;
    const last = records.at(-1);
    if (last && model.decades <= last.decades) continue;
    // Two records on one day would make the camera jump, so the larger one stands for the day.
    if (last?.year === model.year) records.pop();
    records.push({ model, year: model.year, decades: model.decades });
  }
  return records;
}

export const RECORDS = findRecords(MODELS);

const [firstRecord] = RECORDS;
const newestRecord = RECORDS.at(-1);
if (!firstRecord || !newestRecord) throw new Error("The data contains no record.");
export const FIRST_RECORD = firstRecord;
export const LATEST_RECORD = newestRecord;

/** The largest training up to this moment. */
export function getRecordAt(year: number): RecordEntry | null {
  return RECORDS.findLast((record) => record.year <= year) ?? null;
}

/** Longest time in years that the circle takes to grow towards a new record. */
const LONGEST_RISE = 1.2;
const SHARE_OF_GAP = 0.35;

function findGap(year: number) {
  const index = RECORDS.findLastIndex((record) => record.year <= year);
  return { current: RECORDS[Math.max(0, index)] ?? FIRST_RECORD, next: RECORDS[index + 1] };
}

/** A steady path from record to record for the camera. It meets every record exactly. */
export function getPathAt(year: number): number {
  const { current, next } = findGap(year);
  if (!next || year <= current.year) return current.decades;
  const progress = (year - current.year) / (next.year - current.year);
  return current.decades + (next.decades - current.decades) * progress;
}

/** What was really reached. Stays put between two records and arrives with the next one. */
export function getReachAt(year: number): number {
  const { current, next } = findGap(year);
  if (!next) return current.decades;
  const gap = next.year - current.year;
  const rise = Math.min(LONGEST_RISE, gap * SHARE_OF_GAP);
  const progress = Math.max(0, 1 - (next.year - year) / rise);
  return current.decades + (next.decades - current.decades) * progress ** 2;
}
