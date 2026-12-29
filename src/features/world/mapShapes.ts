import { geoGraticule10, geoNaturalEarth1, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { WORLD_SHAPES } from "../../domain/worldGeometry";

export const MAP_WIDTH = 960;
export const MAP_HEIGHT = 480;

const SPHERE: GeoPermissibleObjects = { type: "Sphere" };
const projection = geoNaturalEarth1().fitExtent(
  [
    [4, 4],
    [MAP_WIDTH - 4, MAP_HEIGHT - 4],
  ],
  SPHERE,
);
const toPath = geoPath(projection).digits(1);

/** Geometry never changes, so it is projected once and reused for every measure. */
export const MAP_SHAPES = WORLD_SHAPES.map(({ key, name, geometry, country }) => ({
  key,
  name,
  path: toPath(geometry) ?? "",
  country,
}));
export const SPHERE_PATH = toPath(SPHERE) ?? "";
export const GRATICULE_PATH = toPath(geoGraticule10()) ?? "";
