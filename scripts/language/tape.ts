/**
 * Learning needs to know for every number of a net how much it had to do with a mistake. So the tape
 * writes down every step of a calculation and then goes through them once more from the end to the
 * start. The nets are the same as in `src/domain/language/nets.ts`, only for many texts at once.
 */
import { FADING, listMatrices, type NetPlan } from "../../src/domain/language/nets.ts";
import { createKernel, MOST_PAGES } from "./kernel.ts";

const PAGES_PER_MEGABYTE = 16;

/** A long row of numbers from which matrices are cut. `reset` gives all of them back at once. */
export class Arena {
  readonly numbers: Float32Array;
  private readonly kernel: ReturnType<typeof createKernel>;
  /** Everything before this place stays when the rest is given back. */
  private base = 4;
  private top = 4;

  constructor(megabytes: number) {
    const memory = new WebAssembly.Memory({
      initial: megabytes * PAGES_PER_MEGABYTE,
      maximum: MOST_PAGES,
    });
    this.numbers = new Float32Array(memory.buffer);
    this.kernel = createKernel(memory);
  }

  /** The place of `count` zeros. */
  take(count: number): number {
    const place = this.top;
    this.top = (place + count + 3) & ~3;
    if (this.top > this.numbers.length) throw new RangeError("The arena is full");
    this.numbers.fill(0, place, this.top);
    return place;
  }

  reset(): void {
    this.top = this.base;
  }

  /** Keeps everything that has been taken so far. */
  keep(): void {
    this.base = this.top;
  }

  /** Runs `work` and gives back what it has taken. */
  borrow(work: () => void): void {
    const { top } = this;
    work();
    this.top = top;
  }

  /** sum += left * right, see `kernel.ts`. Here all places count in numbers and not in bytes. */
  addProduct(
    sum: number,
    left: number,
    leftRow: number,
    leftColumn: number,
    right: number,
    rows: number,
    shared: number,
    columns: number,
  ): void {
    const bytes = 4;
    this.kernel(
      sum * bytes,
      left * bytes,
      leftRow * bytes,
      leftColumn * bytes,
      right * bytes,
      rows,
      shared,
      columns,
    );
  }

  /** The place of the same matrix lying on its side. */
  turn(from: number, rows: number, columns: number): number {
    const { numbers } = this;
    const to = this.take(rows * columns);
    for (let i = 0; i < rows; i += 1) {
      for (let j = 0; j < columns; j += 1) {
        numbers[to + j * rows + i] = numbers[from + i * columns + j] ?? 0;
      }
    }
    return to;
  }
}

/** Where the values of a matrix lie, and where its share in the mistake. */
export interface Matrix {
  readonly rows: number;
  readonly columns: number;
  readonly value: number;
  readonly slope: number;
}

class Tape extends Arena {
  private readonly steps: (() => void)[] = [];

  override reset(): void {
    super.reset();
    this.steps.length = 0;
  }

  /** Goes back from the mistake to all numbers. */
  goBack(): void {
    for (const step of this.steps.toReversed()) step();
  }

  matrix(rows: number, columns: number): Matrix {
    const value = this.take(rows * columns);
    return { rows, columns, value, slope: this.take(rows * columns) };
  }

  /** `x` times `factors`, plus `shift` if there is one. */
  transform(x: Matrix, factors: Matrix, shift?: Matrix): Matrix {
    const { numbers } = this;
    const y = this.matrix(x.rows, factors.columns);
    const { rows, columns } = y;
    this.addProduct(y.value, x.value, x.columns, 1, factors.value, rows, x.columns, columns);
    if (shift) {
      for (let i = 0; i < rows; i += 1) {
        for (let j = 0; j < columns; j += 1) {
          const at = y.value + i * columns + j;
          numbers[at] = (numbers[at] ?? 0) + (numbers[shift.value + j] ?? 0);
        }
      }
    }
    this.steps.push(() => {
      this.addProduct(factors.slope, x.value, 1, x.columns, y.slope, x.columns, rows, columns);
      const turned = this.turn(factors.value, factors.rows, columns);
      this.addProduct(x.slope, y.slope, columns, 1, turned, rows, columns, x.columns);
      if (!shift) return;
      for (let i = 0; i < rows; i += 1) {
        for (let j = 0; j < columns; j += 1) {
          const at = shift.slope + j;
          numbers[at] = (numbers[at] ?? 0) + (numbers[y.slope + i * columns + j] ?? 0);
        }
      }
    });
    return y;
  }

  /** Scores: how well every row fits to the list of every word. */
  fitWords(x: Matrix, words: Matrix): Matrix {
    const y = this.matrix(x.rows, words.rows);
    const turned = this.turn(words.value, words.rows, words.columns);
    this.addProduct(y.value, x.value, x.columns, 1, turned, x.rows, x.columns, words.rows);
    this.steps.push(() => {
      this.addProduct(
        words.slope,
        y.slope,
        1,
        y.columns,
        x.value,
        words.rows,
        x.rows,
        words.columns,
      );
      this.addProduct(x.slope, y.slope, y.columns, 1, words.value, x.rows, words.rows, x.columns);
    });
    return y;
  }

  /** The lists of the words of several texts, with those of their places if there are any. */
  lookUp(words: Matrix, text: Int32Array, places?: Matrix, length = 1): Matrix {
    const { numbers } = this;
    const size = words.columns;
    const y = this.matrix(text.length, size);
    for (let i = 0; i < text.length; i += 1) {
      const word = words.value + (text[i] ?? 0) * size;
      const place = places ? places.value + (i % length) * size : 0;
      for (let j = 0; j < size; j += 1) {
        numbers[y.value + i * size + j] =
          (numbers[word + j] ?? 0) + (places ? (numbers[place + j] ?? 0) : 0);
      }
    }
    this.steps.push(() => {
      for (let i = 0; i < text.length; i += 1) {
        const word = words.slope + (text[i] ?? 0) * size;
        const place = places ? places.slope + (i % length) * size : 0;
        for (let j = 0; j < size; j += 1) {
          const slope = numbers[y.slope + i * size + j] ?? 0;
          numbers[word + j] = (numbers[word + j] ?? 0) + slope;
          if (places) numbers[place + j] = (numbers[place + j] ?? 0) + slope;
        }
      }
    });
    return y;
  }

  add(a: Matrix, b: Matrix): Matrix {
    const { numbers } = this;
    const y = this.matrix(a.rows, a.columns);
    const count = a.rows * a.columns;
    for (let i = 0; i < count; i += 1) {
      numbers[y.value + i] = (numbers[a.value + i] ?? 0) + (numbers[b.value + i] ?? 0);
    }
    this.steps.push(() => {
      for (let i = 0; i < count; i += 1) {
        const slope = numbers[y.slope + i] ?? 0;
        numbers[a.slope + i] = (numbers[a.slope + i] ?? 0) + slope;
        numbers[b.slope + i] = (numbers[b.slope + i] ?? 0) + slope;
      }
    });
    return y;
  }

  /** Number by number. */
  multiply(a: Matrix, b: Matrix): Matrix {
    const { numbers } = this;
    const y = this.matrix(a.rows, a.columns);
    const count = a.rows * a.columns;
    for (let i = 0; i < count; i += 1) {
      numbers[y.value + i] = (numbers[a.value + i] ?? 0) * (numbers[b.value + i] ?? 0);
    }
    this.steps.push(() => {
      for (let i = 0; i < count; i += 1) {
        const slope = numbers[y.slope + i] ?? 0;
        numbers[a.slope + i] = (numbers[a.slope + i] ?? 0) + slope * (numbers[b.value + i] ?? 0);
        numbers[b.slope + i] = (numbers[b.slope + i] ?? 0) + slope * (numbers[a.value + i] ?? 0);
      }
    });
    return y;
  }

  /** Bends every number. `getSlope` gets the bent number. */
  private bend(
    a: Matrix,
    curve: (value: number) => number,
    getSlope: (bent: number) => number,
  ): Matrix {
    const { numbers } = this;
    const y = this.matrix(a.rows, a.columns);
    const count = a.rows * a.columns;
    for (let i = 0; i < count; i += 1) numbers[y.value + i] = curve(numbers[a.value + i] ?? 0);
    this.steps.push(() => {
      for (let i = 0; i < count; i += 1) {
        numbers[a.slope + i] =
          (numbers[a.slope + i] ?? 0) +
          (numbers[y.slope + i] ?? 0) * getSlope(numbers[y.value + i] ?? 0);
      }
    });
    return y;
  }

  tanh(a: Matrix): Matrix {
    return this.bend(a, Math.tanh, (bent) => 1 - bent * bent);
  }

  /** To a number between 0 and 1. */
  squash(a: Matrix): Matrix {
    return this.bend(
      a,
      (value) => 1 / (1 + Math.exp(-value)),
      (bent) => bent * (1 - bent),
    );
  }

  /** Everything below 0 becomes 0. */
  cut(a: Matrix): Matrix {
    const { numbers } = this;
    const y = this.matrix(a.rows, a.columns);
    const count = a.rows * a.columns;
    for (let i = 0; i < count; i += 1) {
      const value = numbers[a.value + i] ?? 0;
      if (value > 0) numbers[y.value + i] = value;
    }
    this.steps.push(() => {
      for (let i = 0; i < count; i += 1) {
        if ((numbers[a.value + i] ?? 0) > 0) {
          numbers[a.slope + i] = (numbers[a.slope + i] ?? 0) + (numbers[y.slope + i] ?? 0);
        }
      }
    });
    return y;
  }

  /** Brings every row to a common length and stretches it by `scale`. */
  normalize(x: Matrix, scale: Matrix): Matrix {
    const { numbers } = this;
    const { rows, columns } = x;
    const y = this.matrix(rows, columns);
    const factors = this.take(rows);
    for (let i = 0; i < rows; i += 1) {
      const from = x.value + i * columns;
      let sum = 0;
      for (let j = 0; j < columns; j += 1) sum += (numbers[from + j] ?? 0) ** 2;
      const factor = 1 / Math.sqrt(sum / columns + 1e-6);
      numbers[factors + i] = factor;
      for (let j = 0; j < columns; j += 1) {
        numbers[y.value + i * columns + j] =
          (numbers[from + j] ?? 0) * factor * (numbers[scale.value + j] ?? 0);
      }
    }
    this.steps.push(() => {
      for (let i = 0; i < rows; i += 1) {
        const from = x.value + i * columns;
        const slopes = y.slope + i * columns;
        const factor = numbers[factors + i] ?? 0;
        let along = 0;
        for (let j = 0; j < columns; j += 1) {
          const slope = numbers[slopes + j] ?? 0;
          const even = (numbers[from + j] ?? 0) * factor;
          numbers[scale.slope + j] = (numbers[scale.slope + j] ?? 0) + slope * even;
          along += slope * (numbers[scale.value + j] ?? 0) * even;
        }
        along /= columns;
        for (let j = 0; j < columns; j += 1) {
          const at = x.slope + i * columns + j;
          numbers[at] =
            (numbers[at] ?? 0) +
            factor *
              ((numbers[slopes + j] ?? 0) * (numbers[scale.value + j] ?? 0) -
                along * (numbers[from + j] ?? 0) * factor);
        }
      }
    });
    return y;
  }

  /** `count` columns of `x`, the first of them at `from`. */
  pickColumns(x: Matrix, from: number, count: number): Matrix {
    const { numbers } = this;
    const y = this.matrix(x.rows, count);
    for (let i = 0; i < x.rows; i += 1) {
      for (let j = 0; j < count; j += 1) {
        numbers[y.value + i * count + j] = numbers[x.value + i * x.columns + from + j] ?? 0;
      }
    }
    this.steps.push(() => {
      for (let i = 0; i < x.rows; i += 1) {
        for (let j = 0; j < count; j += 1) {
          const at = x.slope + i * x.columns + from + j;
          numbers[at] = (numbers[at] ?? 0) + (numbers[y.slope + i * count + j] ?? 0);
        }
      }
    });
    return y;
  }

  /** Puts matrices below each other. */
  stack(parts: readonly Matrix[], columns: number): Matrix {
    const { numbers } = this;
    const y = this.matrix(
      parts.reduce((sum, { rows }) => sum + rows, 0),
      columns,
    );
    let to = 0;
    const starts = parts.map(({ value, rows }) => {
      numbers.copyWithin(y.value + to, value, value + rows * columns);
      const start = to;
      to += rows * columns;
      return start;
    });
    this.steps.push(() => {
      parts.forEach(({ slope, rows }, index) => {
        const from = y.slope + (starts[index] ?? 0);
        for (let j = 0; j < rows * columns; j += 1) {
          numbers[slope + j] = (numbers[slope + j] ?? 0) + (numbers[from + j] ?? 0);
        }
      });
    });
    return y;
  }

  /** Every place looks at the others of its text, at the earlier ones only or at all of them. */
  attend(
    queries: Matrix,
    keys: Matrix,
    values: Matrix,
    heads: number,
    length: number,
    seesBothSides: boolean,
  ): Matrix {
    const { numbers } = this;
    const size = queries.columns;
    const width = size / heads;
    const texts = queries.rows / length;
    const damping = 1 / Math.sqrt(width);
    const y = this.matrix(queries.rows, size);
    const all = texts * heads * length;
    const weightsOf = this.take(all * length);
    const valuesOf = this.take(all * width);
    const keysOf = this.take(all * width);
    const queriesOf = this.take(all * width);
    const gathered = this.take(length * width);
    /** Where one head of one text begins. */
    const locate = (text: number, head: number) => {
      const look = text * heads + head;
      return {
        weights: weightsOf + look * length * length,
        value: valuesOf + look * length * width,
        key: keysOf + look * length * width,
        query: queriesOf + look * length * width,
        offset: text * length * size + head * width,
      };
    };
    const getCount = (place: number) => (seesBothSides ? length : place + 1);

    for (let text = 0; text < texts; text += 1) {
      for (let head = 0; head < heads; head += 1) {
        const { weights, value, key, query, offset } = locate(text, head);
        for (let place = 0; place < length; place += 1) {
          for (let j = 0; j < width; j += 1) {
            const from = offset + place * size + j;
            const to = place * width + j;
            numbers[value + to] = numbers[values.value + from] ?? 0;
            numbers[key + to] = numbers[keys.value + from] ?? 0;
            numbers[query + to] = (numbers[queries.value + from] ?? 0) * damping;
          }
        }
        this.borrow(() => {
          const turned = this.turn(key, length, width);
          this.addProduct(weights, query, width, 1, turned, length, width, length);
        });
        const fading = FADING[head % FADING.length] ?? 0;
        for (let place = 0; place < length; place += 1) {
          const row = weights + place * length;
          const count = getCount(place);
          if (fading) {
            for (let j = 0; j < count; j += 1) {
              numbers[row + j] = (numbers[row + j] ?? 0) - fading * Math.abs(place - j);
            }
          }
          let highest = -1e9;
          for (let j = 0; j < count; j += 1) {
            const fit = numbers[row + j] ?? 0;
            if (fit > highest) highest = fit;
          }
          let sum = 0;
          for (let j = 0; j < count; j += 1) {
            const weight = Math.exp((numbers[row + j] ?? 0) - highest);
            numbers[row + j] = weight;
            sum += weight;
          }
          for (let j = 0; j < count; j += 1) numbers[row + j] = (numbers[row + j] ?? 0) / sum;
          for (let j = count; j < length; j += 1) numbers[row + j] = 0;
        }
        numbers.fill(0, gathered, gathered + length * width);
        this.addProduct(gathered, weights, length, 1, value, length, length, width);
        for (let place = 0; place < length; place += 1) {
          for (let j = 0; j < width; j += 1) {
            numbers[y.value + offset + place * size + j] =
              numbers[gathered + place * width + j] ?? 0;
          }
        }
      }
    }

    this.steps.push(() => {
      this.borrow(() => {
        const found = this.take(length * width);
        const fits = this.take(length * length);
        const sum = this.take(length * width);
        /** Adds `sum` to the slopes of a matrix. */
        const hand = (to: number, offset: number, factor: number) => {
          for (let place = 0; place < length; place += 1) {
            for (let j = 0; j < width; j += 1) {
              const at = to + offset + place * size + j;
              numbers[at] = (numbers[at] ?? 0) + (numbers[sum + place * width + j] ?? 0) * factor;
            }
          }
        };
        for (let text = 0; text < texts; text += 1) {
          for (let head = 0; head < heads; head += 1) {
            const { weights, value, key, query, offset } = locate(text, head);
            for (let place = 0; place < length; place += 1) {
              for (let j = 0; j < width; j += 1) {
                numbers[found + place * width + j] =
                  numbers[y.slope + offset + place * size + j] ?? 0;
              }
            }
            numbers.fill(0, sum, sum + length * width);
            this.addProduct(sum, weights, 1, length, found, length, length, width);
            hand(values.slope, offset, 1);
            this.borrow(() => {
              const turned = this.turn(value, length, width);
              numbers.fill(0, fits, fits + length * length);
              this.addProduct(fits, found, width, 1, turned, length, width, length);
            });
            for (let place = 0; place < length; place += 1) {
              const count = getCount(place);
              const row = place * length;
              let mean = 0;
              for (let j = 0; j < count; j += 1) {
                mean += (numbers[weights + row + j] ?? 0) * (numbers[fits + row + j] ?? 0);
              }
              for (let j = 0; j < length; j += 1) {
                numbers[fits + row + j] =
                  j < count
                    ? (numbers[weights + row + j] ?? 0) * ((numbers[fits + row + j] ?? 0) - mean)
                    : 0;
              }
            }
            numbers.fill(0, sum, sum + length * width);
            this.addProduct(sum, fits, length, 1, key, length, length, width);
            hand(queries.slope, offset, damping);
            numbers.fill(0, sum, sum + length * width);
            this.addProduct(sum, fits, 1, length, query, length, length, width);
            hand(keys.slope, offset, 1);
          }
        }
      });
    });
    return y;
  }

  /**
   * How surprised the net is by the words that really follow, and the start of the way back. Every
   * row counts as much as its weight, and `parts` is what the sum is divided by.
   */
  judge(scores: Matrix, targets: Int32Array, weights: Float32Array, parts?: number): number {
    const { numbers } = this;
    const { rows, columns } = scores;
    const total = parts ?? (weights.reduce((sum, weight) => sum + Math.abs(weight), 0) || 1);
    const shares = new Float64Array(columns);
    let surprise = 0;
    for (let i = 0; i < rows; i += 1) {
      const weight = weights[i] ?? 0;
      if (weight === 0) continue;
      const row = scores.value + i * columns;
      const target = targets[i] ?? 0;
      let highest = -1e9;
      for (let j = 0; j < columns; j += 1) {
        const score = numbers[row + j] ?? 0;
        if (score > highest) highest = score;
      }
      let sum = 0;
      for (let j = 0; j < columns; j += 1) {
        const below = (numbers[row + j] ?? 0) - highest;
        const share = below < -16 ? 0 : Math.exp(below);
        shares[j] = share;
        sum += share;
      }
      surprise += weight * (Math.log(sum) + highest - (numbers[row + target] ?? 0));
      const slope = weight / total;
      const slopePerShare = slope / sum;
      const slopes = scores.slope + i * columns;
      for (let j = 0; j < columns; j += 1) {
        numbers[slopes + j] = (numbers[slopes + j] ?? 0) + slopePerShare * (shares[j] ?? 0);
      }
      numbers[slopes + target] = (numbers[slopes + target] ?? 0) - slope;
    }
    return surprise / total;
  }
}

/** The beginning of a net that knows nothing yet. `drawNormal` gives numbers of the bell curve. */
export function drawStart(plan: NetPlan, drawNormal: () => number): Float32Array {
  const numbers = listMatrices(plan).flatMap(({ rows, columns, start }) =>
    Array.from({ length: rows * columns }, () => (start === null ? 1 : drawNormal() * start)),
  );
  const net = Float32Array.from(numbers);
  if (plan.kind === "memory") {
    // The gate that keeps old notes starts open, otherwise the net forgets before it can learn.
    let from = 0;
    for (const { name, rows, columns } of listMatrices(plan)) {
      if (name === "shift") net.fill(1, from + plan.inner, from + 2 * plan.inner);
      from += rows * columns;
    }
  }
  return net;
}

/** Texts of the same length, one after the other in the same list. */
export interface Lesson {
  readonly length: number;
  readonly input: Int32Array;
  /** The word that follows, or for the noise machine the one behind the gap. */
  readonly target: Int32Array;
  /** How much each word counts. */
  readonly weight: Float32Array;
}

/** A net on a tape: it answers, is judged, and knows afterwards what each number did wrong. */
export class Pupil {
  private readonly plan: NetPlan;
  private readonly tape: Tape;
  private readonly matrices = new Map<string, Matrix>();
  private readonly count: number;
  private readonly value: number;
  private readonly slope: number;

  constructor(plan: NetPlan, megabytes: number) {
    const matrices = listMatrices(plan);
    this.plan = plan;
    this.tape = new Tape(megabytes);
    this.count = matrices.reduce((sum, { rows, columns }) => sum + rows * columns, 0);
    this.value = this.tape.take(this.count);
    this.slope = this.tape.take(this.count);
    let from = 0;
    for (const { name, rows, columns } of matrices) {
      this.matrices.set(name, {
        rows,
        columns,
        value: this.value + from,
        slope: this.slope + from,
      });
      from += rows * columns;
    }
    this.tape.keep();
  }

  /** Begins a round with these numbers. */
  prepare(numbers: Float32Array): void {
    this.tape.numbers.set(numbers, this.value);
    this.tape.numbers.fill(0, this.slope, this.slope + this.count);
  }

  /** Adds to the slopes of this round and returns the mean surprise. */
  study({ length, input, target, weight }: Lesson, parts?: number): number {
    this.tape.reset();
    const isByTime = this.plan.kind === "memory";
    const scores = this.answer(input, length);
    const surprise = this.tape.judge(
      scores,
      isByTime ? sortByTime(target, length) : target,
      isByTime ? sortByTime(weight, length) : weight,
      parts,
    );
    this.tape.goBack();
    return surprise;
  }

  /** What every number did wrong in this round. */
  getSlopes(): Float32Array {
    return this.tape.numbers.subarray(this.slope, this.slope + this.count);
  }

  private find(name: string): Matrix {
    const matrix = this.matrices.get(name);
    if (!matrix) throw new RangeError(`No matrix with the name ${name}`);
    return matrix;
  }

  private answer(input: Int32Array, length: number): Matrix {
    const { plan, tape } = this;
    const words = this.find("words");
    const texts = input.length / length;
    switch (plan.kind) {
      case "window": {
        const { window, size } = plan;
        const seen = new Int32Array(input.length * window);
        for (let text = 0; text < texts; text += 1) {
          for (let place = 0; place < length; place += 1) {
            for (let index = 0; index < window; index += 1) {
              const from = place - window + 1 + index;
              seen[(text * length + place) * window + index] =
                from >= 0 ? (input[text * length + from] ?? 0) : 0;
            }
          }
        }
        const lists = tape.lookUp(words, seen);
        const rows = { ...lists, rows: input.length, columns: window * size };
        const inner = tape.tanh(tape.transform(rows, this.find("inner"), this.find("innerShift")));
        return tape.fitWords(tape.transform(inner, this.find("back")), words);
      }
      case "memory": {
        const { inner } = plan;
        let shown = tape.matrix(texts, inner);
        let notes = tape.matrix(texts, inner);
        const steps: Matrix[] = [];
        for (let place = 0; place < length; place += 1) {
          const now = Int32Array.from(
            { length: texts },
            (_, text) => input[text * length + place] ?? 0,
          );
          const word = tape.lookUp(words, now);
          const gates = tape.add(
            tape.transform(word, this.find("fromWord"), this.find("shift")),
            tape.transform(shown, this.find("fromMemory")),
          );
          const takeIn = tape.squash(tape.pickColumns(gates, 0, inner));
          const keep = tape.squash(tape.pickColumns(gates, inner, inner));
          const show = tape.squash(tape.pickColumns(gates, 2 * inner, inner));
          const fresh = tape.tanh(tape.pickColumns(gates, 3 * inner, inner));
          notes = tape.add(tape.multiply(keep, notes), tape.multiply(takeIn, fresh));
          shown = tape.multiply(show, tape.tanh(notes));
          steps.push(shown);
        }
        const all = tape.stack(steps, inner);
        return tape.fitWords(tape.transform(all, this.find("back")), words);
      }
      case "transformer": {
        let state = tape.lookUp(words, input, this.find("places"), length);
        for (let layer = 0; layer < plan.layers; layer += 1) {
          const part = (name: string) => this.find(`${name}${layer}`);
          const even = tape.normalize(state, part("scaleLook"));
          const gathered = tape.attend(
            tape.transform(even, part("query")),
            tape.transform(even, part("key")),
            tape.transform(even, part("value")),
            plan.heads,
            length,
            plan.seesBothSides,
          );
          state = tape.add(state, tape.transform(gathered, part("found")));
          const second = tape.normalize(state, part("scaleInner"));
          const inner = tape.cut(tape.transform(second, part("inner"), part("innerShift")));
          state = tape.add(state, tape.transform(inner, part("back")));
        }
        return tape.fitWords(tape.normalize(state, this.find("scaleOut")), words);
      }
    }
  }
}

/** The recurrent net reads all texts side by side, so its answers come word by word. */
function sortByTime<List extends Int32Array | Float32Array>(list: List, length: number): List {
  const texts = list.length / length;
  const sorted = list.slice() as List;
  for (let text = 0; text < texts; text += 1) {
    for (let place = 0; place < length; place += 1) {
      sorted[place * texts + text] = list[text * length + place] ?? 0;
    }
  }
  return sorted;
}
