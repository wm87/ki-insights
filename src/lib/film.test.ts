import { describe, expect, it } from "vitest";
import { createGraphicsCard } from "../test/graphicsCard";
import { createFilm, type Film, type FilmFormat, type Focus } from "./film";

const FOCUS: Focus = { near: 1, far: 100, distance: 8, blur: 0.02 };

/** A graphics card with some of the two extensions for light above white. */
function open(extensions: readonly string[] = ["EXT_color_buffer_float"], answers = {}) {
  const card = createGraphicsCard({
    getExtension: (name: string) => (extensions.includes(name) ? {} : null),
    ...answers,
  });
  const film = createFilm(card.gl);
  if (!film) throw new Error("There should be a film.");
  return { ...card, film };
}
const take = (film: Film, focus?: Focus) => {
  film.begin();
  film.end(focus && { focus });
};
/** Goes down the whole ladder and says what was left at each step. */
function descend(film: Film): readonly FilmFormat[] {
  const formats: FilmFormat[] = [];
  while (film.simplify()) formats.push(film.getFormat());
  return formats;
}

describe("the film", () => {
  it("puts every picture on the canvas in the end", () => {
    const { film, list, calls, gl } = open();
    expect(film.resize(600, 400, 1.5)).toEqual({ width: 600, height: 400, ratio: 1.5, quality: 3 });
    expect(gl.canvas).toMatchObject({ width: 900, height: 600 });
    take(film);
    const last = calls.findLastIndex(([name]) => name === "drawArrays");
    const target = calls.slice(0, last).findLast(([name]) => name === "bindFramebuffer");
    expect(target).toEqual(["bindFramebuffer", "FRAMEBUFFER", null]);
    expect(list("viewport").at(-1)).toEqual(["viewport", 0, 0, 900, 600]);
    // Whatever was left switched on must not get into the development.
    expect(calls.slice(0, last).findLast(([, what]) => what === "BLEND")).toEqual([
      "disable",
      "BLEND",
    ]);
  });

  it("holds light above white with either of two extensions", () => {
    for (const extension of ["EXT_color_buffer_float", "EXT_color_buffer_half_float"]) {
      const { film, list } = open([extension]);
      film.resize(600, 400, 1);
      expect(list("renderbufferStorageMultisample")[0]).toEqual([
        "renderbufferStorageMultisample",
        "RENDERBUFFER",
        4,
        "RGBA16F",
        600,
        400,
      ]);
    }
  });

  it("still takes pictures without them, only without a blur", () => {
    const { film, list } = open([]);
    film.resize(600, 400, 1);
    take(film, FOCUS);
    expect(list("texStorage2D").every(([, , , kind]) => kind === "SRGB8_ALPHA8")).toBe(true);
    expect(list("uniform1f")).toContainEqual(["uniform1f", "isShort", 1]);
    expect(list("uniform1f")).toContainEqual(["uniform1f", "hasFocus", 0]);
    expect(list("drawArrays").length).toBeGreaterThan(3);
  });

  it("does without smooth edges if the device cannot keep its promise", () => {
    const { film, list } = open(undefined, { checkFramebufferStatus: () => "INCOMPLETE" });
    film.resize(600, 400, 1);
    expect(list("renderbufferStorageMultisample").at(-1)?.[2]).toBe(0);
  });

  it("only blurs on request and only then keeps the depth", () => {
    const { film, list } = open();
    film.resize(600, 400, 1);
    take(film);
    const passes = list("drawArrays").length;
    const isDepth = ([, , , kind]: readonly unknown[]) => kind === "DEPTH_COMPONENT24";
    expect(list("texStorage2D").some(isDepth)).toBe(false);
    take(film, FOCUS);
    expect(list("drawArrays").length).toBe(passes * 2 + 3);
    expect(list("texStorage2D").filter(isDepth)).toHaveLength(1);
    // 2 percent of 400 pixels.
    expect(list("uniform4f")).toContainEqual(["uniform4f", "focus", 1, 100, 8, 8]);
  });

  it("leaves out the glow if nobody wants it", () => {
    const { film, list } = open();
    film.resize(600, 400, 1);
    film.begin();
    film.end({ bloom: 0 });
    expect(list("drawArrays")).toHaveLength(1);
  });

  it("never mixes what is sharp into the blurred ground behind it", () => {
    const { film, list, calls } = open();
    film.resize(600, 400, 1);
    take(film, FOCUS);
    // Both steps that mix neighbours have to know how far each of them is out of focus.
    const extents = list("uniform1i").filter(([, name]) => name === "extents");
    expect(extents.map(([, , unit]) => unit)).toEqual([1, 4]);
    const last = calls.findLastIndex(([name]) => name === "drawArrays");
    expect(calls.slice(0, last).filter(([, name]) => name === "soft")).toHaveLength(1);
  });

  it("does not fill the memory on a very large screen", () => {
    const { film } = open();
    const { ratio } = film.resize(2560, 1440, 2);
    expect(ratio).toBeLessThan(1.1);
    expect(film.resize(390, 844, 3).ratio).toBe(2);
  });

  it("leaves nothing behind", () => {
    const { film, getLeftovers } = open();
    film.resize(600, 400, 2);
    take(film, FOCUS);
    film.simplify();
    film.resize(300, 200, 1);
    take(film);
    film.dispose();
    expect(getLeftovers()).toEqual([]);
  });

  it("does not exist where the graphics card refuses its programs", () => {
    const { gl } = createGraphicsCard({
      getProgramParameter: () => false,
      isContextLost: () => true,
    });
    expect(createFilm(gl)).toBeNull();
  });
});

describe("a slow device", () => {
  it("gives up the least visible things first and the sharpness last", () => {
    const { film, list } = open();
    film.resize(600, 400, 2);
    take(film, FOCUS);
    const formats = descend(film);
    expect(formats.map(({ ratio }) => ratio)).toEqual([2, 2, 2, 1.5, 1, 0.75]);
    expect(formats.map(({ quality }) => quality)).toEqual([3, 2, 2, 1, 1, 0]);
    expect(film.simplify()).toBe(false);
    const stages = list("renderbufferStorageMultisample").filter(
      ([, , , kind]) => kind !== "DEPTH_COMPONENT24",
    );
    expect(stages.at(-1)?.slice(2)).toEqual([2, "R11F_G11F_B10F", 450, 300]);
    // The blur was the first thing to go.
    const passes = list("drawArrays").length;
    take(film, FOCUS);
    expect(list("uniform1f").findLast(([, name]) => name === "hasFocus")).toEqual([
      "uniform1f",
      "hasFocus",
      0,
    ]);
    expect(list("drawArrays").length).toBeGreaterThan(passes);
  });

  it("skips steps that would change nothing", () => {
    const { film } = open();
    film.resize(600, 400, 1);
    take(film);
    // No blur to give up, and nothing between 1.5 and 1 pixel per pixel.
    expect(descend(film).map(({ ratio, quality }) => [ratio, quality])).toEqual([
      [1, 2],
      [1, 2],
      [1, 1],
      [0.75, 0],
    ]);
  });
});
