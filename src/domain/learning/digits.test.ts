import { describe, expect, it } from "vitest";
import {
  createDigits,
  createDigitWriter,
  drawDigit,
  RETINA,
  RETINA_PITCH,
  RETINA_SIZE,
} from "./digits";

describe("the retina", () => {
  it("has 301 places inside a disc, none closer to another than one step", () => {
    expect(RETINA_SIZE).toBe(301);
    expect(RETINA.every(([x, y]) => Math.hypot(x, y) <= 1)).toBe(true);
    const nearest = RETINA.map(([x, y], place) =>
      Math.min(
        ...RETINA.map((other, index) =>
          index === place ? 9 : Math.hypot(other[0] - x, other[1] - y),
        ),
      ),
    );
    expect(Math.min(...nearest)).toBeCloseTo(RETINA_PITCH, 9);
    expect(Math.max(...nearest)).toBeCloseTo(RETINA_PITCH, 9);
  });
});

describe("the generated digits", () => {
  const digits = createDigits(200, 3);
  const getPicture = (index: number) =>
    digits.pictures.subarray(index * RETINA_SIZE, (index + 1) * RETINA_SIZE);

  it("are the same for the same seed and others for another one", () => {
    expect(createDigits(200, 3).pictures).toEqual(digits.pictures);
    expect(createDigits(200, 4).pictures).not.toEqual(digits.pictures);
  });

  it("show all ten digits equally often, and no two pictures alike", () => {
    const counts = Array.from({ length: 10 }, (_, digit) =>
      digits.answers.reduce((sum, answer) => sum + (answer === digit ? 1 : 0), 0),
    );
    expect(counts).toEqual(Array.from({ length: 10 }, () => 20));
    const pictures = Array.from({ length: 200 }, (_, index) => getPicture(index).join());
    expect(new Set(pictures).size).toBe(200);
  });

  it("are light on a dark ground, and never touch most of it", () => {
    for (let index = 0; index < 200; index += 1) {
      const picture = getPicture(index);
      const bright = picture.filter((light) => light > 0).length / RETINA_SIZE;
      expect(Math.max(...picture)).toBe(1);
      expect(Math.min(...picture)).toBe(0);
      expect(bright).toBeGreaterThan(0.05);
      expect(bright).toBeLessThan(0.5);
    }
  });

  it("are the same when they are written in pieces", () => {
    const { digits: pieces, write } = createDigitWriter(200, 3);
    let rounds = 1;
    while (write(33)) rounds += 1;
    expect(rounds).toBe(7);
    expect(pieces.pictures).toEqual(digits.pictures);
  });
});

describe("a single digit", () => {
  const getMiddle = (picture: Float32Array, axis: 0 | 1) => {
    const sum = picture.reduce((total, light) => total + light, 0);
    return (
      picture.reduce((total, light, place) => total + light * (RETINA[place]?.[axis] ?? 0), 0) / sum
    );
  };

  it("stands on its head after half a turn", () => {
    const upright = drawDigit(6, 4);
    const turned = drawDigit(6, 4, Math.PI);
    expect(getMiddle(turned, 0)).toBeCloseTo(-getMiddle(upright, 0), 1);
    expect(getMiddle(turned, 1)).toBeCloseTo(-getMiddle(upright, 1), 1);
    // The belly of a six is below, that of a turned one above.
    expect(getMiddle(upright, 1)).toBeLessThan(-0.05);
  });
});
