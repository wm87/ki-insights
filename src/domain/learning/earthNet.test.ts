import { beforeAll, describe, expect, it } from "vitest";
import {
  EarthNet,
  FROM_ELSEWHERE,
  FROM_KNOT,
  FROM_NEAR,
  getRate,
  LARGEST_GOOD_ERROR,
  type EarthNetOptions,
  type Schedule,
} from "./earthNet";
import { HALF_OF_PLACES, PLACES, toDirection } from "./places";

const FULL: EarthNetOptions = {
  places: PLACES,
  perPlace: 40,
  batch: 8_000,
  seed: 4,
  kind: "globe",
};
const HALF: EarthNetOptions = { ...FULL, places: HALF_OF_PLACES, batch: 4_000, seed: 6 };

function learn(options: EarthNetOptions, schedule: Schedule = FROM_KNOT): EarthNet {
  const net = new EarthNet(options);
  for (let step = 0; step < schedule.steps; step += 1) net.step(getRate(step, schedule));
  return net;
}

/** Counts every calculation that it does. */
class Counter {
  count = 0;
  add = (a: number, b: number) => this.did(a + b);
  subtract = (a: number, b: number) => this.did(a - b);
  multiply = (a: number, b: number) => this.did(a * b);
  divide = (a: number, b: number) => this.did(a / b);
  root = (a: number) => this.did(Math.sqrt(a));

  private did(result: number): number {
    this.count += 1;
    return result;
  }
}

/**
 * The first step once more, as slowly as a textbook would explain it: forward, backward, Adam. It
 * shares nothing with the fast one but the numbers that both begin with.
 */
function stepLikeATextbook(net: EarthNet, rate: number) {
  const machine = new Counter();
  const { add, subtract, multiply, divide, root } = machine;
  const positions = [...net.positions];
  // Weights, thresholds, strengths, height and slope. Nobody outside needs them, so they are private.
  const curve = [...(Reflect.get(net, "curve") as Float64Array)];
  const neurons = (curve.length - 2) / 3;
  const read = (list: readonly number[], index: number) => list[index] ?? 0;
  const pull = positions.map(() => 0);
  const curvePull = curve.map(() => 0);
  const collect = (list: number[], index: number, force: number) => {
    list[index] = add(read(list, index), force);
  };

  const share = divide(2, net.batch);
  let loss = 0;
  for (let pair = 0; pair < net.batch; pair += 1) {
    const [from = 0, to = 0] = net.pairs.subarray(2 * pair, 2 * pair + 2);
    const way = [0, 1, 2].map((axis) =>
      subtract(read(positions, 3 * from + axis), read(positions, 3 * to + axis)),
    );
    const squares = way.map((part) => multiply(part, part));
    const square = add(add(read(squares, 0), read(squares, 1)), read(squares, 2));
    const gap = root(add(square, 1e-9));

    const slope = read(curve, 3 * neurons + 1);
    let answer = add(read(curve, 3 * neurons), multiply(slope, gap));
    const layer = Array.from({ length: neurons }, (_, neuron) => {
      const input = add(multiply(read(curve, neuron), gap), read(curve, neurons + neuron));
      const flatness = divide(1, root(add(1, multiply(input, input))));
      const output = multiply(input, flatness);
      answer = add(answer, multiply(read(curve, 2 * neurons + neuron), output));
      return { flatness, output };
    });

    const error = subtract(answer, net.distances[pair] ?? 0);
    loss = add(loss, multiply(error, error));
    const force = multiply(error, share);
    collect(curvePull, 3 * neurons, force);
    collect(curvePull, 3 * neurons + 1, multiply(force, gap));
    let gapForce = multiply(force, slope);
    layer.forEach(({ flatness, output }, neuron) => {
      const strength = read(curve, 2 * neurons + neuron);
      collect(curvePull, 2 * neurons + neuron, multiply(force, output));
      const cubed = [flatness, flatness, flatness].reduce(multiply, multiply(force, strength));
      collect(curvePull, neuron, multiply(cubed, gap));
      collect(curvePull, neurons + neuron, cubed);
      gapForce = add(gapForce, multiply(cubed, read(curve, neuron)));
    });

    const perLength = divide(gapForce, gap);
    way.forEach((part, axis) => {
      const push = multiply(perLength, part);
      collect(pull, 3 * from + axis, push);
      pull[3 * to + axis] = subtract(read(pull, 3 * to + axis), push);
    });
  }

  const [meanShare, squareShare] = [multiply(1, 0.9), multiply(1, 0.99)];
  const reach = divide(rate, subtract(1, meanShare));
  const correction = divide(1, subtract(1, squareShare));
  const curveReach = multiply(reach, 0.3);
  const move = (numbers: number[], forces: readonly number[], length: number) => {
    forces.forEach((force, index) => {
      // Adam remembers nothing yet, but the calculation is the same as later on.
      const mean = add(multiply(0.9, 0), multiply(1 - 0.9, force));
      const memory = add(multiply(0.99, 0), multiply(multiply(1 - 0.99, force), force));
      const size = add(root(multiply(memory, correction)), 1e-8);
      numbers[index] = subtract(read(numbers, index), divide(multiply(length, mean), size));
    });
  };
  move(positions, pull, reach);
  move(curve, curvePull, curveReach);
  return { positions, curve, loss: divide(loss, net.batch), count: machine.count };
}

/** Lengths of a cloud of points along its three main directions, the longest first. */
function measureSpread(positions: Float64Array): readonly number[] {
  const count = positions.length / 3;
  const read = (place: number, axis: number) => positions[3 * place + axis] ?? 0;
  const middle = [0, 1, 2].map((axis) => {
    let sum = 0;
    for (let place = 0; place < count; place += 1) sum += read(place, axis);
    return sum / count;
  });
  const rows = [0, 1, 2].map((row) =>
    [0, 1, 2].map((column) => {
      let sum = 0;
      for (let place = 0; place < count; place += 1) {
        sum +=
          (read(place, row) - (middle[row] ?? 0)) * (read(place, column) - (middle[column] ?? 0));
      }
      return sum / count;
    }),
  );
  // Turned step by step, after Jacobi, until only the three sizes are left.
  for (let round = 0; round < 12; round += 1) {
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const at = (row: number, column: number) => rows[row]?.[column] ?? 0;
      const angle = Math.atan2(2 * at(p, q), at(q, q) - at(p, p)) / 2;
      const [cosine, sine] = [Math.cos(angle), Math.sin(angle)];
      for (const row of rows) {
        const [a = 0, b = 0] = [row[p], row[q]];
        [row[p], row[q]] = [cosine * a - sine * b, sine * a + cosine * b];
      }
      const [first = [], second = []] = [rows[p], rows[q]];
      const [before, after] = [[...first], [...second]];
      before.forEach((a, column) => {
        const b = after[column] ?? 0;
        [first[column], second[column]] = [cosine * a - sine * b, sine * a + cosine * b];
      });
    }
  }
  return rows.map((row, index) => Math.sqrt(row[index] ?? 0)).sort((a, b) => b - a);
}

describe("a machine that only knows distances", () => {
  let full: EarthNet;
  beforeAll(() => {
    full = learn(FULL);
  });

  it("begins as a knot in which nothing is where it belongs", () => {
    const net = new EarthNet(FULL);
    const { median, radius } = net.measure();
    expect(median).toBeGreaterThan(8_000);
    expect(radius).toBeLessThan(0.3);
  });

  it("finds the globe from all places, and not a mirrored one", () => {
    const { median, isMirrored, errors } = full.measure();
    expect(median).toBeLessThan(150);
    expect(isMirrored).toBe(false);
    const good = errors.filter((error) => error < 1_000).length;
    expect(good / errors.length).toBeGreaterThan(0.99);
  });

  it("finds it from half of them as well, with less work", () => {
    const net = learn(HALF);
    expect(net.measure().median).toBeLessThan(150);
    expect(net.measure().isMirrored).toBe(false);
    expect(net.countOperationsPerStep()).toBeLessThan(0.55 * full.countOperationsPerStep());
  });

  it("knows distances afterwards that nobody has told it", () => {
    const names = PLACES.map(({ name }) => name);
    const [tokyo, lima] = [names.indexOf("Tokio"), names.indexOf("Lima")];
    // From the outside: 15,490 of at most 20,015 kilometres.
    expect(full.estimate(tokyo, lima) * 20_015).toBeGreaterThan(14_900);
    expect(full.estimate(tokyo, lima) * 20_015).toBeLessThan(16_100);
  });

  it("gets the example of the text as its first distance", () => {
    expect([...full.pairs.subarray(0, 2)]).toEqual([0, 1]);
    expect(PLACES.slice(0, 2).map(({ name }) => name)).toEqual(["Berlin", "Rom"]);
    expect((full.distances[0] ?? 0) * Math.PI * 6_371).toBeCloseTo(1_183, -1);
  });

  it("turns the north upwards without mirroring anything", () => {
    const { rotation, centre, radius } = full.measure();
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, i = 0] = rotation;
    expect(a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)).toBeCloseTo(1, 6);
    const berlin = centre.map((middle, axis) => ((full.positions[axis] ?? 0) - middle) / radius);
    const shown = [0, 1, 2].map((row) =>
      berlin.reduce((sum, value, axis) => sum + value * (rotation[3 * row + axis] ?? 0), 0),
    );
    toDirection(13.4, 52.52).forEach((value, axis) => {
      expect(shown[axis]).toBeCloseTo(value, 1);
    });
  });

  it("shows a mirrored Earth as one, with Africa still in front", () => {
    const net = learn({ ...HALF, seed: 1 });
    // Whatever this start finds: held against a mirror it is the other one, and as good as before.
    const before = net.measure();
    for (let index = 0; index < net.positions.length; index += 3) {
      net.positions[index] = -(net.positions[index] ?? 0);
    }
    const after = net.measure();
    expect(after.isMirrored).toBe(!before.isMirrored);
    expect(after.median).toBeCloseTo(before.median, 3);
    const mirrored = after.isMirrored ? after : before;
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, i = 0] = mirrored.rotation;
    expect(a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)).toBeCloseTo(1, 6);
  });

  it("makes a flat world out of the distances of a flat map", () => {
    const net = learn({ ...FULL, kind: "flat" });
    const [length = 0, , thickness = 0] = measureSpread(net.positions);
    expect(thickness / length).toBeLessThan(0.08);
    expect(net.measure().median).toBeLessThan(LARGEST_GOOD_ERROR);
    // A ball is as thick as it is long.
    const [longest = 0, , shortest = 0] = measureSpread(full.positions);
    expect(shortest / longest).toBeGreaterThan(0.5);
  });

  it("gets stuck with 10 distances per place, and everybody can see that it is no success", () => {
    const { median } = learn({ ...FULL, perPlace: 10 }).measure();
    expect(median).toBeGreaterThan(1_000);
    expect(median).toBeGreaterThan(LARGEST_GOOD_ERROR);
  });

  it("needs no more than these 10 if it begins roughly right", () => {
    const near = learn({ ...FULL, perPlace: 10, batch: Infinity, beginsNear: true }, FROM_NEAR);
    expect(near.measure().median).toBeLessThan(250);
  });

  it.each([
    ["all places", FULL],
    ["half of them", HALF],
  ])("brings Berlin back from the other side of the world with %s", (_, options) => {
    const net = learn(options);
    const { centre, radius } = net.measure();
    const [x = 0, y = 0, z = 0] = net.positions;
    const away = [2 * centre[0] - x, 2 * centre[1] - y, 2 * centre[2] - z] as const;
    net.moveTo(0, away);
    expect(net.measure().errors[0]).toBeGreaterThan(19_000);
    expect(radius).toBeGreaterThan(0.5);
    for (let step = 0; step < 400; step += 1) net.step(getRate(step, FROM_ELSEWHERE));
    expect(net.measure().errors[0]).toBeLessThan(100);
    // Nobody else had to leave for that.
    expect(net.measure().median).toBeLessThan(150);
  });
});

describe("one step of learning", () => {
  it("does exactly what the textbook says, in exactly as many operations as it claims", () => {
    const net = new EarthNet(HALF);
    const book = stepLikeATextbook(net, 0.05);
    const loss = net.step(0.05);
    expect(net.countOperationsPerStep()).toBe(book.count);
    expect(loss).toBe(book.loss);
    expect([...net.positions]).toEqual(book.positions);
    expect([...(Reflect.get(net, "curve") as Float64Array)]).toEqual(book.curve);
  });

  it("goes through all known distances before it sees one again", () => {
    const net = new EarthNet({ ...HALF, perPlace: 10, batch: Infinity });
    expect(net.batch).toBe(net.distances.length);
    expect(net.pairs).toHaveLength(2 * net.batch);
  });

  it("moves numbers quickly at first and hardly at the end", () => {
    expect(getRate(0, FROM_KNOT)).toBe(0.05);
    expect(getRate(399, FROM_KNOT)).toBe(0.05);
    expect(getRate(1_000, FROM_KNOT)).toBeCloseTo(0.0005);
    expect(getRate(700, FROM_KNOT)).toBeLessThan(getRate(500, FROM_KNOT));
  });

  it("is the same on every device, because the start is not left to chance", () => {
    const [one, other] = [new EarthNet(HALF), new EarthNet(HALF)];
    for (let step = 0; step < 5; step += 1) {
      one.step(0.05);
      other.step(0.05);
    }
    expect(other.positions).toEqual(one.positions);
    expect(new EarthNet({ ...HALF, seed: 7 }).positions).not.toEqual(one.positions);
  });
});
