import { geoBounds, geoContains } from "d3-geo";
import type { Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { CABLES, LANDINGS, getDistance } from "../../domain/network";
import { WORLD_SHAPES } from "../../domain/worldGeometry";
import { createCountryLabels, createRibbon, RIBBON_STRIDE, toPlace, unroll } from "./globeGeometry";
import { getCableView } from "./globeStage";
import { createCurve } from "./sphere";

const LAND = WORLD_SHAPES.flatMap(({ name, geometry }) => {
  const parts = geometry.type === "Polygon" ? [geometry.coordinates] : [];
  if (geometry.type === "MultiPolygon") parts.push(...geometry.coordinates);
  return parts.map((coordinates) => {
    const shape: Polygon = { type: "Polygon", coordinates };
    return { name, shape, bounds: geoBounds(shape) };
  });
});

function findLand([longitude, latitude]: readonly [number, number]): string | undefined {
  return LAND.find(({ shape, bounds: [[west, south], [east, north]] }) => {
    if (latitude < south || latitude > north) return false;
    const isBetween =
      west <= east
        ? longitude >= west && longitude <= east
        : longitude >= west || longitude <= east;
    return isBetween && geoContains(shape, [longitude, latitude]);
  })?.name;
}

describe("the cables on the globe", () => {
  it.each(CABLES.map(({ name, routes }) => ({ name, routes })))(
    "$name runs through the sea",
    ({ routes }) => {
      for (const route of routes) {
        const curve = createCurve(route);
        const ashore: string[] = [];
        // Every 80 km are enough to find a country in the way.
        for (let offset = 0; offset < curve.length; offset += 6) {
          const place = toPlace(curve, offset);
          const isNearEnd = [route[0], route.at(-1)].some(
            (end) => end && getDistance(end, place) < 150,
          );
          const land = isNearEnd ? undefined : findLand(place);
          // 2Africa really crosses Egypt on land, from the Red Sea to the Mediterranean.
          if (land !== undefined && land !== "Ägypten") ashore.push(land);
        }
        // The coasts are simplified as well, so islands and capes may be touched.
        expect(ashore.length, ashore.join(", ")).toBeLessThan(3);
      }
    },
  );

  it("come ashore at places that have a name", () => {
    const isSame = (a: readonly number[], b: readonly number[]) => a.join() === b.join();
    for (const { name, routes } of CABLES) {
      const inner = routes.flatMap((route) => route.slice(1, -1));
      const ends = routes.flatMap((route) => [route[0] ?? [], route.at(-1) ?? []]);
      for (const end of ends.filter((place) => !inner.some((other) => isSame(place, other)))) {
        expect(
          LANDINGS.some(({ place }) => isSame(place, end)),
          `${name}: ${end.join()}`,
        ).toBe(true);
      }
    }
  });

  it("have ribbons that know how far they have come", () => {
    const { corners, count, kilometres } = createRibbon(createCurve(CABLES[0]?.routes[0] ?? []));
    expect(count % 2).toBe(0);
    expect(corners).toHaveLength(count * RIBBON_STRIDE);
    expect(kilometres).toBeGreaterThan(5_500);
    expect(kilometres).toBeLessThan(6_700);
    expect(corners.at(-1)).toBeCloseTo(kilometres, 0);
  });

  it("are shown as closely as they fit", () => {
    const find = (name: string) => getCableView(CABLES.findIndex((cable) => cable.name === name));
    expect(find("MAREA").zoom).toBeGreaterThan(find("Bifrost").zoom);
    expect(find("2Africa").place[0]).toBeGreaterThan(0);
    expect(find("JUPITER").zoom).toBeGreaterThanOrEqual(1);
  });
});

describe("the map", () => {
  it("does not jump at the date line, and Antarctica reaches the pole", () => {
    expect(
      unroll([
        [179, 60],
        [-179, 61],
      ]),
    ).toEqual([
      [179, 60],
      [181, 61],
    ]);
    const round = unroll([-180, -90, 0, 90, 180].map((longitude) => [longitude, -70]));
    expect(round.slice(-2)).toEqual([
      [180, -90],
      [-180, -90],
    ]);
  });

  it("writes the names into the largest part of each country", () => {
    const labels = createCountryLabels();
    const france = labels.find(({ name }) => name === "Frankreich");
    // Not between France and French Guiana.
    expect(france?.place[1]).toBeGreaterThan(43);
    expect(labels[0]?.extent).toBeGreaterThan(labels.at(-1)?.extent ?? 1);
  });
});
