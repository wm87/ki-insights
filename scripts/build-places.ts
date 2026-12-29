/**
 * Writes the places of the exhibit "Die Erde aus Entfernungen" from Natural Earth, public domain, as
 * packed in `world-atlas`. Without any chance, so a second run writes the same file.
 *
 *   npm run data:places
 */
import { writeFile, readFile } from "node:fs/promises";
import { geoBounds, geoContains, geoDistance, geoInterpolate } from "d3-geo";
import type { MultiPolygon, Polygon, Position } from "geojson";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

/** Evenly spread over the whole ball, of which a bit more than a quarter lies on land. */
const LATTICE_SIZE = 7_000;
const COAST_STEP = 220;
const EARTH_RADIUS = 6_371;
/** What lies farther south is left out, and with it the whole Antarctic. */
const SOUTHERN_END = -60;
const FILE = new URL("../src/data/places.json", import.meta.url);

type Atlas = Topology<{ countries: GeometryCollection }>;
const atlas = JSON.parse(
  await readFile(
    new URL("../node_modules/world-atlas/countries-110m.json", import.meta.url),
    "utf8",
  ),
) as Atlas;

const countries = feature(atlas, atlas.objects.countries).features.map((country) => ({
  shape: country.geometry as Polygon | MultiPolygon,
  bounds: geoBounds(country),
}));

function isOnLand([longitude = 0, latitude = 0]: Position): boolean {
  return countries.some(({ shape, bounds: [[west, south], [east, north]] }) => {
    if (latitude < south || latitude > north) return false;
    const isBetween =
      west <= east
        ? longitude >= west && longitude <= east
        : longitude >= west || longitude <= east;
    return isBetween && geoContains(shape, [longitude, latitude]);
  });
}

/** A spiral from the north to the south with the golden angle between two neighbours. */
function listLand(): readonly Position[] {
  const angle = 180 * (3 - Math.sqrt(5));
  return Array.from({ length: LATTICE_SIZE }, (_, index) => {
    const height = 1 - (2 * (index + 0.5)) / LATTICE_SIZE;
    const turned = (index * angle) % 360;
    return [turned > 180 ? turned - 360 : turned, (Math.asin(height) * 180) / Math.PI];
  }).filter((place) => (place[1] ?? 0) >= SOUTHERN_END && isOnLand(place));
}

/** One place every 220 kilometres along all borders that no two countries share. */
function listCoast(): readonly Position[] {
  const coasts = mesh(atlas, atlas.objects.countries, (one, other) => one === other);
  const places: Position[] = [];
  let left = 0;
  for (const line of coasts.coordinates) {
    line.slice(1).forEach((end, index) => {
      const start = line[index];
      if (!start || ((start[1] ?? 0) < SOUTHERN_END && (end[1] ?? 0) < SOUTHERN_END)) return;
      const [from, to] = [start as [number, number], end as [number, number]];
      const length = geoDistance(from, to) * EARTH_RADIUS;
      const walk = geoInterpolate(from, to);
      for (let way = COAST_STEP - left; way < length; way += COAST_STEP) {
        places.push(walk(way / length));
      }
      left = (left + length) % COAST_STEP;
    });
  }
  return places;
}

const toHundredths = (places: readonly Position[]) =>
  places.flat().map((degrees) => Math.round(degrees * 100));

const [land, coast] = [toHundredths(listLand()), toHundredths(listCoast())];
const text = `${JSON.stringify({ source: "https://www.naturalearthdata.com/", land, coast })}\n`;
await writeFile(FILE, text);
console.log(
  `${land.length / 2} places on land, ${coast.length / 2} on coasts, ${text.length} bytes.`,
);
