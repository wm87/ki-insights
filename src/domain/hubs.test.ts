import { geoContains } from "d3-geo";
import { describe, expect, it } from "vitest";
import { getCablesAt, HUBS, LAND_LINES } from "./hubs";
import { CABLES, LANDINGS } from "./network";
import { WORLD_SHAPES } from "./worldGeometry";

/** Everything that can be reached on land from a hub. */
function reach(start: string): ReadonlySet<string> {
  const found = new Set([start]);
  for (const place of found) {
    for (const { from, to } of LAND_LINES) {
      if (from === place) found.add(to);
      if (to === place) found.add(from);
    }
  }
  return found;
}

describe("the hubs", () => {
  it.each(HUBS.filter(({ name }) => name !== "Singapur"))(
    "$name lies in $country",
    ({ country, place }) => {
      const shape = WORLD_SHAPES.find(({ geometry }) => geoContains(geometry, [...place]));
      expect(shape?.name).toBe(country);
    },
  );

  it("are named once and each has a source", () => {
    expect(new Set(HUBS.map(({ name }) => name)).size).toBe(HUBS.length);
    for (const { source } of HUBS) expect(source.url).toMatch(/^https:/);
    const ranks = HUBS.flatMap(({ rank }) => rank ?? []).sort((a, b) => a - b);
    expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(HUBS[0]?.name).toBe("Frankfurt am Main");
  });
});

describe("the lines on land", () => {
  it("lead from every coast of Europe to Frankfurt", () => {
    const reached = reach("Frankfurt am Main");
    for (const { name, place } of LANDINGS) {
      const isEuropean = place[0] > -11 && place[0] < 20 && place[1] > 36;
      if (isEuropean) expect(reached, name).toContain(name);
    }
  });

  it("connect both coasts of the USA, but no continents", () => {
    const reached = reach("Ashburn");
    for (const name of ["Virginia Beach", "Hermosa Beach", "Eureka", "New York"]) {
      expect(reached).toContain(name);
    }
    expect(reached).not.toContain("London");
  });

  it("know which cables they continue", () => {
    const line = LAND_LINES.find(({ from }) => from === "Virginia Beach");
    expect(line?.cables.map((index) => CABLES[index]?.name)).toEqual(["MAREA", "Dunant"]);
    expect(LAND_LINES.find(({ from }) => from === "Berlin")?.cables).toEqual([]);
    expect(getCablesAt([0, 0])).toEqual([]);
  });

  it("leave out only hubs whose cables arrive in the city, or are not shown", () => {
    const joined = new Set(LAND_LINES.flatMap(({ from, to }) => [from, to]));
    expect(HUBS.map(({ name }) => name).filter((name) => !joined.has(name))).toEqual([
      "Singapur",
      "Hongkong",
      "Sydney",
    ]);
  });
});
