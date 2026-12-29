/**
 * Tomorrow, perhaps: a machine that does not write from left to right. It looks at all gaps at once,
 * and in every round it fills those about which it is surest.
 */
import { createRandom } from "../../lib/random.ts";
import type { NoiseFrame } from "./contract.ts";
import { encode, toShares, TransformerReader, type Machine } from "./nets.ts";
import { GAP, START } from "./world.ts";

/** Below 1 the machine keeps more to its likeliest words. */
const TEMPERATURE = 0.7;
const CANDIDATES = 6;

interface NoiseRequest {
  readonly text: readonly string[];
  readonly places: number;
  readonly steps: number;
  readonly seed: number;
}

/** The share of gaps that are left after `step` of `steps` rounds. */
const getOpenShare = (step: number, steps: number): number =>
  Math.cos((Math.PI / 2) * (step / steps));

/** Yields a frame after every round and `null` in between, whenever it can be interrupted. */
export function* condense(
  machine: Machine,
  { text, places, steps, seed }: NoiseRequest,
): Generator<NoiseFrame | null, void> {
  const reader = machine.createReader();
  if (!(reader instanceof TransformerReader)) {
    throw new TypeError(`${machine.info.id} cannot fill gaps`);
  }
  const { words } = machine;
  const gap = words.indexOf(GAP);
  const end = words.indexOf(START);
  const random = createRandom(seed);
  const given = encode(machine, [...text, ...Array.from({ length: places }, () => GAP)]);
  const front = given.length - places;
  // The next story begins right after the last gap, so the text has to come to an end.
  const all = given.length < machine.info.longest ? [...given, end] : given;
  const show = (step: number, candidates: NoiseFrame["candidates"]): NoiseFrame => ({
    step,
    steps,
    begin: text,
    words: all
      .slice(front, front + places)
      .map((number) => (number === gap ? null : (words[number] ?? ""))),
    candidates,
  });

  for (let step = 0; step < steps; step += 1) {
    yield* reader.readAll(all);
    const candidates: { readonly word: string; readonly share: number }[][] = [];
    const drafts: { readonly place: number; readonly word: number; readonly share: number }[] = [];
    for (let place = front; place < front + places; place += 1) {
      const settled = all[place] ?? gap;
      if (settled !== gap) {
        candidates.push([{ word: words[settled] ?? "", share: 1 }]);
        continue;
      }
      const scores = reader.scoreAt(place);
      // A gap is no answer to the question what belongs into a gap.
      scores[gap] = -Infinity;
      const shares = toShares(scores, undefined, TEMPERATURE);
      candidates.push(
        Array.from(shares, (share, word) => ({ word: words[word] ?? "", share }))
          .sort((one, other) => other.share - one.share)
          .slice(0, CANDIDATES),
      );
      let rest = random();
      let word = 0;
      while (word < shares.length - 1) {
        rest -= shares[word] ?? 0;
        if (rest < 0) break;
        word += 1;
      }
      drafts.push({ place, word, share: shares[word] ?? 0 });
    }
    yield show(step, candidates);
    drafts.sort((one, other) => other.share - one.share);
    const left = step === steps - 1 ? 0 : Math.ceil(places * getOpenShare(step + 1, steps));
    for (const { place, word } of drafts.slice(0, Math.max(1, drafts.length - left))) {
      all[place] = word;
    }
  }
  yield show(
    steps,
    all.slice(front, front + places).map((word) => [{ word: words[word] ?? "", share: 1 }]),
  );
}
