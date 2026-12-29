/** One line of `src/data/models.json`, short because there are more than a thousand. */
export type ModelRow = readonly [
  name: string,
  organization: string,
  date: string,
  domains: string,
  compute: number | null,
  confidence: string,
  countries: string,
  link: string | null,
  power: number | null,
  /** Whether anybody can download the finished model. */
  isOpen: boolean,
];

export interface ModelsFile {
  readonly source: string;
  readonly sha256: string;
  /** The day the table was downloaded. */
  readonly retrieved: string;
  readonly rows: readonly ModelRow[];
}
