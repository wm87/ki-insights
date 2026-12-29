import { geoContains } from "d3-geo";
import type { Geometry, MultiPolygon, Position } from "geojson";
import { feature, mesh } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { findCountry, findCountryByMapId, type Country } from "./countries";

export const WORLD_TOPOLOGY = worldAtlas;

/** Every border and coast once, although two countries share it. */
export const WORLD_BORDERS = mesh(worldAtlas, worldAtlas.objects.countries);
/** Only the coasts. */
export const WORLD_COASTS = mesh(worldAtlas, worldAtlas.objects.countries, (a, b) => a === b);

export interface WorldShape {
  /** Unique. The id of the map where it has one, otherwise the code of the country. */
  readonly key: string;
  readonly name: string;
  /** A point where the country is too small for an area on this map. */
  readonly geometry: Geometry;
  readonly country: Country | undefined;
}

/** Areas without a code of their own in the map data. */
const NAMES: Record<string, string> = { "N. Cyprus": "Nordzypern", Kosovo: "Kosovo" };

/** The map draws French Guiana as a part of France, but the data have a value of its own for it. */
const FRANCE = "250";
const INSIDE_GUIANA: readonly [number, number] = [-53, 4];

/** Missing in the map. The places lie inside the shapes of the finer map from the same source. */
const TINY_PLACES: readonly (readonly [code: string, longitude: number, latitude: number])[] = [
  ["SG", 103.82, 1.35],
  ["HK", 114.13, 22.4],
];

function createShape(code: string, geometry: Geometry): WorldShape {
  const country = findCountry(code);
  if (!country) throw new Error(`Unknown country: ${code}`);
  return { key: code, name: country.label, geometry, country };
}

function splitFrance(france: WorldShape, { coordinates }: MultiPolygon): readonly WorldShape[] {
  const isGuiana = (part: Position[][]) =>
    geoContains({ type: "Polygon", coordinates: part }, [...INSIDE_GUIANA]);
  const select = (wanted: boolean): MultiPolygon => ({
    type: "MultiPolygon",
    coordinates: coordinates.filter((part) => isGuiana(part) === wanted),
  });
  return [{ ...france, geometry: select(false) }, createShape("GF", select(true))];
}

/** Every country with a value in the data has exactly one shape. */
export const WORLD_SHAPES: readonly WorldShape[] = [
  ...feature(worldAtlas, worldAtlas.objects.countries).features.flatMap(
    ({ id, properties, geometry }): readonly WorldShape[] => {
      const country = id === undefined ? undefined : findCountryByMapId(String(id));
      const shape = {
        key: String(id ?? properties.name),
        name: country?.label ?? NAMES[properties.name] ?? properties.name,
        geometry,
        country,
      };
      return shape.key === FRANCE && geometry.type === "MultiPolygon"
        ? splitFrance(shape, geometry)
        : [shape];
    },
  ),
  ...TINY_PLACES.map(([code, ...coordinates]) => createShape(code, { type: "Point", coordinates })),
];
