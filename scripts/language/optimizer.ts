/**
 * How far each number moves after a round. Inner matrices take steps that are equally strong in all
 * directions (Muon, Jordan 2024), which was clearly quicker here than Adam alone. The lists of the
 * words, the shifts and the scales learn with Adam (Kingma and Ba, 2014).
 */
import { listMatrices, type NetPlan } from "../../src/domain/language/nets.ts";
import { Arena } from "./tape.ts";

interface Span {
  readonly from: number;
  readonly rows: number;
  readonly columns: number;
}

/** The lists of the words and their places are no transformations, so Adam takes care of them. */
const LISTS: ReadonlySet<string> = new Set(["words", "places"]);

/** Moves the numbers in `net` against their slopes. */
export type Optimizer = (slopes: Float32Array, rate: number) => void;

/** `strength` is how much further inner matrices move than all others. `null` uses Adam alone. */
export function createOptimizer(
  plan: NetPlan,
  net: Float32Array,
  strength: number | null,
): Optimizer {
  const speed = new Float32Array(net.length);
  const spread = new Float32Array(net.length);
  const arena = new Arena(16);
  const evened: Span[] = [];
  const others: Span[] = [];
  let from = 0;
  for (const { name, rows, columns } of listMatrices(plan)) {
    const isInner = rows > 1 && columns > 1 && !LISTS.has(name);
    (isInner && strength !== null ? evened : others).push({ from, rows, columns });
    from += rows * columns;
  }

  const moveWithAdam = (slopes: Float32Array, rate: number, step: number) => {
    const early = 1 - 0.9 ** step;
    const earlySpread = 1 - 0.98 ** step;
    for (const { from: start, rows, columns } of others) {
      for (let i = start; i < start + rows * columns; i += 1) {
        const slope = slopes[i] ?? 0;
        speed[i] = (speed[i] ?? 0) + 0.1 * (slope - (speed[i] ?? 0));
        spread[i] = (spread[i] ?? 0) + 0.02 * (slope * slope - (spread[i] ?? 0));
        const move = (speed[i] ?? 0) / early / (Math.sqrt((spread[i] ?? 0) / earlySpread) + 1e-8);
        net[i] = (net[i] ?? 0) - rate * move;
      }
    }
  };

  const moveEvenly = (slopes: Float32Array, rate: number, factor: number) => {
    const { numbers } = arena;
    for (const { from: start, rows, columns } of evened) {
      arena.reset();
      // The calculation is shorter if the matrix lies on its long side.
      const isTall = rows > columns;
      const short = isTall ? columns : rows;
      const long = isTall ? rows : columns;
      const count = rows * columns;
      const getPlace = (i: number) => (isTall ? (i % columns) * rows + Math.floor(i / columns) : i);
      const matrix = arena.take(count);
      let sum = 0;
      for (let i = 0; i < count; i += 1) {
        const at = start + i;
        const slope = slopes[at] ?? 0;
        speed[at] = 0.9 * (speed[at] ?? 0) + slope;
        const ahead = slope + 0.9 * (speed[at] ?? 0);
        sum += ahead * ahead;
        numbers[matrix + getPlace(i)] = ahead;
      }
      const scale = 1 / (Math.sqrt(sum) + 1e-9);
      for (let i = 0; i < count; i += 1) {
        numbers[matrix + i] = (numbers[matrix + i] ?? 0) * scale;
      }
      // Five rounds of a polynomial bring all directions close to the same strength.
      for (let round = 0; round < 5; round += 1) {
        const square = arena.take(short * short);
        const turned = arena.turn(matrix, short, long);
        arena.addProduct(square, matrix, long, 1, turned, short, long, short);
        const third = arena.take(count);
        arena.addProduct(third, square, short, 1, matrix, short, short, long);
        const fifth = arena.take(count);
        arena.addProduct(fifth, square, short, 1, third, short, short, long);
        for (let i = 0; i < count; i += 1) {
          numbers[matrix + i] =
            3.4445 * (numbers[matrix + i] ?? 0) -
            4.775 * (numbers[third + i] ?? 0) +
            2.0315 * (numbers[fifth + i] ?? 0);
        }
      }
      const move = rate * factor * Math.sqrt(Math.max(1, columns / rows)) * 0.35;
      for (let i = 0; i < count; i += 1) {
        net[start + i] = (net[start + i] ?? 0) - move * (numbers[matrix + getPlace(i)] ?? 0);
      }
    }
  };

  let step = 0;
  return (slopes, rate) => {
    step += 1;
    moveWithAdam(slopes, rate, step);
    if (strength !== null) moveEvenly(slopes, rate, strength);
  };
}
