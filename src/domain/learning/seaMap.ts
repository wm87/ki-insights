/**
 * What the script that draws the sea and the fleet that sails on it have to agree on. Kept apart from
 * the sea itself, because the script needs it before there is one.
 */

/** Longitude and latitude in degrees. */
export type Spot = readonly [longitude: number, latitude: number];

export const EARTH_KILOMETRES = 6_371;

/** The mouth of the Elbe. From here a pilot brings the ships to Hamburg. */
export const GOAL: Spot = [8.1, 54.05];

/**
 * The Suez Canal from the Mediterranean Sea to the Gulf of Suez. The first and the last field are
 * always water, those between them only when the canal is open.
 */
export const CANAL: readonly Spot[] = [
  [32.4, 31.8],
  [32.32, 31.2],
  [32.31, 30.7],
  [32.45, 30.2],
  [32.55, 29.8],
];

/** Where a visitor can ask for the way. The fields lie on the water in front of the harbours. */
export const PORTS: readonly { readonly name: string; readonly place: Spot }[] = [
  { name: "Mumbai", place: [72.4, 18.8] },
  { name: "Singapur", place: [104.2, 1.25] },
  { name: "Schanghai", place: [122.7, 31.1] },
  { name: "Sydney", place: [151.7, -34] },
  { name: "Kapstadt", place: [17.9, -34] },
  { name: "New York", place: [-73.3, 40.2] },
  { name: "Santos", place: [-46.1, -24.5] },
  { name: "Los Angeles", place: [-118.7, 33.5] },
];

/** Fields that are at most so many kilometres apart may be neighbours. */
export const REACH = 362;

/** Whole numbers of this size make the test below exact, so every device finds the same pairs. */
const GRID = 131_072;
const RADIANS = Math.PI / 180;

/** Two fields each. `places` are hundredths of a degree and sorted from north to south. */
export function listPairs(places: Int16Array, reach: number): Uint16Array {
  const count = places.length / 2;
  const points = new Int32Array(3 * count);
  for (let field = 0; field < count; field += 1) {
    const longitude = ((places[2 * field] ?? 0) / 100) * RADIANS;
    const latitude = ((places[2 * field + 1] ?? 0) / 100) * RADIANS;
    points[3 * field] = Math.round(Math.cos(latitude) * Math.sin(longitude) * GRID);
    points[3 * field + 1] = Math.round(Math.sin(latitude) * GRID);
    points[3 * field + 2] = Math.round(Math.cos(latitude) * Math.cos(longitude) * GRID);
  }
  const chord = Math.round(2 * Math.sin(reach / EARTH_KILOMETRES / 2) * GRID);
  // In hundredths of a degree. Whoever lies farther south than this cannot be near enough.
  const band = Math.ceil((reach / EARTH_KILOMETRES / RADIANS) * 100) + 1;
  const pairs: number[] = [];
  for (let from = 0; from < count; from += 1) {
    const end = (places[2 * from + 1] ?? 0) - band;
    const [x = 0, y = 0, z = 0] = points.subarray(3 * from, 3 * from + 3);
    for (let to = from + 1; to < count && (places[2 * to + 1] ?? 0) >= end; to += 1) {
      const right = (points[3 * to] ?? 0) - x;
      if (right > chord || right < -chord) continue;
      const up = (points[3 * to + 1] ?? 0) - y;
      const front = (points[3 * to + 2] ?? 0) - z;
      if (right * right + up * up + front * front <= chord * chord) pairs.push(from, to);
    }
  }
  return Uint16Array.from(pairs);
}
