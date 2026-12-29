import { toBrains } from "../../domain/energy";
import { formatLargeNumber } from "../../lib/format";

/** One dot stands for this many brains. */
export const BRAINS_PER_DOT = 100_000;

interface BrainDotsProps {
  readonly name: string;
  readonly watts: number;
}

export function BrainDots({ name, watts }: BrainDotsProps) {
  const brains = toBrains(watts);
  const count = Math.max(1, Math.round(brains / BRAINS_PER_DOT));
  return (
    <figure className="brain-dots">
      <figcaption>
        <strong>{name}</strong> {formatLargeNumber(watts / 1e6)} Megawatt, so viel wie{" "}
        <em>{formatLargeNumber(brains)} Gehirne</em>
      </figcaption>
      <div aria-hidden>
        {Array.from({ length: count }, (_, index) => (
          <span key={index} />
        ))}
      </div>
    </figure>
  );
}
