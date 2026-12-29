/**
 * Writes the sea of the exhibit "Die Schiffe" from Natural Earth, public domain, as packed in
 * `world-atlas`. Without any chance, so a second run writes the same file.
 *
 *   node scripts/build-sea.ts
 */
import { readFile, writeFile } from "node:fs/promises";
import type { MultiPolygon, Polygon, Position } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import {
  CANAL,
  EARTH_KILOMETRES,
  GOAL,
  listPairs,
  PORTS,
  REACH,
  type Spot,
} from "../src/domain/learning/seaMap.ts";

const FILE = new URL("../src/data/sea.json", import.meta.url);
/** Kilometres between two neighbouring fields. */
const SPACING = 176;
/** Kilometres that a field keeps from the shore, so that no way touches it. */
const SHORE = 27;
/** Rounds in which the fields push each other apart until all of them are about equally large. */
const ROUNDS = 60;
/** So many spots on the whole ball stand for its surface. */
const SAMPLES = 480_000;
const RADIANS = Math.PI / 180;

/** Pixels per degree of the map that tells land from water. One is about five kilometres wide. */
const FINENESS = 20;
const [WIDTH, HEIGHT] = [360 * FINENESS, 180 * FINENESS];

/**
 * Narrow waters that this map or the size of the fields would close, from field to field. Their
 * fields stay where they are, and the water along these lines is open.
 */
const STRAITS: readonly (readonly Spot[])[] = [
  // The mouth of the Elbe and the Channel, where two ways lie side by side
  [GOAL, [7.1, 54.3]],
  [
    [3.0, 52.0],
    [2.3, 51.5],
    [0.3, 50.45],
    [-1.2, 50.1],
    [-3.2, 49.75],
  ],
  [
    [2.3, 52.3],
    [2.3, 51.5],
    [-0.3, 49.9],
    [-2.4, 49.95],
  ],
  // Gibraltar
  [
    [-7.4, 35.75],
    [-5.75, 35.94],
    [-4.2, 36.05],
  ],
  // Around Skagen, through the Great Belt into the Baltic Sea
  [
    [8.4, 57.75],
    [10.6, 58.0],
    [11.45, 57.0],
    [11.05, 56.0],
    [10.95, 55.3],
    [11.1, 54.6],
    [12.4, 54.6],
    [13.9, 54.95],
    [16.2, 55.35],
    [18.4, 56.1],
    [19.7, 57.4],
    [20.6, 58.7],
    [22.6, 59.45],
    [25.2, 59.85],
  ],
  [
    [20.6, 58.7],
    [19.9, 60.4],
    [19.3, 61.6],
    [20.2, 62.8],
  ],
  // The Irish Sea and the Adriatic Sea
  [
    [-6.5, 51.0],
    [-5.7, 52.2],
    [-5.0, 53.6],
  ],
  [
    [19.0, 38.8],
    [18.8, 40.2],
    [17.7, 41.7],
    [16.0, 42.8],
    [14.3, 43.9],
    [13.1, 45.0],
  ],
  // The Aegean Sea, the Dardanelles and the Bosporus
  [
    [22.8, 35.9],
    [23.8, 36.9],
    [24.4, 38.0],
    [25.3, 39.6],
    [26.0, 40.0],
    [26.65, 40.4],
    [27.9, 40.75],
    [28.95, 40.95],
    [29.15, 41.25],
    [29.6, 41.8],
  ],
  // Bab al-Mandab
  [
    [41.9, 14.4],
    [42.8, 13.35],
    [43.35, 12.6],
    [44.4, 12.0],
  ],
  // The Gulf of Suez, and the sea at the other end of the canal
  [CANAL.at(-1) ?? GOAL, [32.9, 29.05], [33.45, 28.3], [34.05, 27.5], [34.9, 26.6]],
  [[31.1, 32.3], CANAL[0] ?? GOAL, [33.6, 32.5]],
  // Hormuz
  [
    [54.6, 25.7],
    [55.9, 26.2],
    [56.6, 26.45],
    [57.1, 25.5],
  ],
  // Malacca and Singapore
  [
    [97.6, 5.45],
    [99.4, 3.95],
    [101.2, 2.65],
    [103.0, 1.4],
    [104.2, 1.25],
    [105.2, 1.7],
  ],
  // Sunda and Lombok
  [
    [104.6, -6.7],
    [105.5, -6.05],
    [106.3, -5.2],
  ],
  [
    [115.75, -9.6],
    [115.75, -8.6],
    [116.0, -7.6],
  ],
  // Torres
  [
    [140.7, -10.7],
    [142.15, -10.5],
    [143.6, -10.1],
    [144.8, -9.9],
  ],
  // Korea, and Tsugaru
  [
    [128.0, 33.9],
    [129.2, 34.85],
    [130.4, 35.6],
  ],
  [
    [139.4, 41.1],
    [140.5, 41.4],
    [141.9, 41.5],
  ],
  // Florida, the Windward Passage and the way into the Gulf of Saint Lawrence
  [
    [-82.6, 24.0],
    [-81.0, 24.1],
    [-79.75, 25.3],
    [-79.6, 26.9],
  ],
  [
    [-73.7, 21.0],
    [-74.2, 20.0],
    [-75.0, 19.0],
  ],
  [
    [-58.9, 46.6],
    [-60.0, 47.5],
    [-61.2, 48.3],
  ],
  // Hudson
  [
    [-64.5, 60.9],
    [-67.6, 61.3],
    [-70.6, 62.0],
    [-73.6, 62.8],
    [-76.5, 63.3],
    [-79.4, 63.2],
  ],
  // Cook
  [
    [173.6, -40.1],
    [174.4, -41.0],
    [174.9, -41.9],
  ],
];

const unpack = ([longitude, latitude]: Spot) =>
  [
    Math.cos(latitude * RADIANS) * Math.sin(longitude * RADIANS),
    Math.sin(latitude * RADIANS),
    Math.cos(latitude * RADIANS) * Math.cos(longitude * RADIANS),
  ] as const;

const pack = (x: number, y: number, z: number): Spot => [
  Math.atan2(x, z) / RADIANS,
  Math.atan2(y, Math.hypot(x, z)) / RADIANS,
];

function measure(from: Spot, to: Spot): number {
  const [a, b] = [unpack(from), unpack(to)];
  const chord = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return 2 * Math.asin(Math.min(1, chord / 2)) * EARTH_KILOMETRES;
}

/** Spots on the shortest way between two others, every few kilometres. */
function* walk(from: Spot, to: Spot, step = 4): Generator<Spot> {
  const [a, b] = [unpack(from), unpack(to)];
  const parts = Math.max(1, Math.ceil(measure(from, to) / step));
  for (let part = 0; part <= parts; part += 1) {
    const share = part / parts;
    yield pack(
      a[0] + (b[0] - a[0]) * share,
      a[1] + (b[1] - a[1]) * share,
      a[2] + (b[2] - a[2]) * share,
    );
  }
}

const locate = ([longitude, latitude]: Spot): number => {
  const column = Math.floor((((longitude + 540) % 360) / 360) * WIDTH);
  const row = Math.min(HEIGHT - 1, Math.max(0, Math.floor((90 - latitude) * FINENESS)));
  return row * WIDTH + Math.min(WIDTH - 1, column);
};

/** Without a jump where a shore crosses the date line. Then it goes on beyond 180 degrees. */
function unroll(ring: readonly Position[]): readonly Spot[] {
  let turns = 0;
  return ring.map(([longitude = 0, latitude = 0], index) => {
    const before = ring[index - 1]?.[0] ?? longitude;
    if (longitude - before > 180) turns -= 360;
    if (longitude - before < -180) turns += 360;
    return [longitude + turns, latitude];
  });
}

/** 1 where there is land. Counts how often a line from the west crosses a shore. */
async function paintLand(): Promise<Uint8Array> {
  const atlas = JSON.parse(
    await readFile(new URL("../node_modules/world-atlas/land-50m.json", import.meta.url), "utf8"),
  ) as Topology<{ land: GeometryCollection }>;
  const shapes = feature(atlas, atlas.objects.land).features.map(
    ({ geometry }) => geometry as Polygon | MultiPolygon,
  );
  const land = new Uint8Array(WIDTH * HEIGHT);
  const polygons = shapes.flatMap((shape) =>
    shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates,
  );
  for (const rings of polygons) {
    const crossings = new Map<number, number[]>();
    for (const ring of rings.map(unroll)) {
      ring.slice(1).forEach(([bx, by], index) => {
        const [ax, ay] = ring[index] ?? [bx, by];
        const [low, high] = [Math.min(ay, by), Math.max(ay, by)];
        const first = Math.max(0, Math.floor((90 - high) * FINENESS) - 1);
        const last = Math.min(HEIGHT - 1, Math.ceil((90 - low) * FINENESS));
        for (let row = first; row <= last; row += 1) {
          const latitude = 90 - (row + 0.5) / FINENESS;
          if (ay > latitude === by > latitude) continue;
          const at = ax + ((latitude - ay) / (by - ay)) * (bx - ax);
          crossings.set(row, [...(crossings.get(row) ?? []), at]);
        }
      });
    }
    for (const [row, places] of crossings) {
      places.sort((a, b) => a - b);
      for (let index = 0; index + 1 < places.length; index += 2) {
        const start = Math.ceil(((places[index] ?? 0) + 180) * FINENESS - 0.5);
        const end = Math.floor(((places[index + 1] ?? 0) + 180) * FINENESS - 0.5);
        for (let column = start; column <= end; column += 1) {
          land[row * WIDTH + ((column + WIDTH) % WIDTH)] = 1;
        }
      }
    }
  }
  return land;
}

const land = await paintLand();
const isLand = (spot: Spot) => land[locate(spot)] === 1;
for (const strait of STRAITS) {
  strait.slice(1).forEach((end, index) => {
    for (const [longitude, latitude] of walk(strait[index] ?? end, end, 2)) {
      for (let across = -2; across <= 2; across += 1) {
        for (let up = -2; up <= 2; up += 1) {
          land[locate([longitude + across / FINENESS, latitude + up / FINENESS])] = 0;
        }
      }
    }
  });
}

/** Nobody sails here: the ice north of Siberia and Canada, and everything near the Antarctic. */
const isClosed = ([longitude, latitude]: Spot): boolean =>
  latitude < -62 || latitude > 72 || (latitude > 66 && (longitude < -66 || longitude > 55));

const DIRECTIONS = Array.from({ length: 16 }, (_, index) => (index * Math.PI) / 8);
function shift([longitude, latitude]: Spot, angle: number, kilometres: number): Spot {
  const degrees = kilometres / EARTH_KILOMETRES / RADIANS;
  return [
    longitude + (Math.cos(angle) * degrees) / Math.max(0.05, Math.cos(latitude * RADIANS)),
    latitude + Math.sin(angle) * degrees,
  ];
}

/** Kilometres of open water around a place, up to `most`. */
function measureRoom(spot: Spot, most: number): number {
  for (let radius = 0; radius <= most; radius += 5) {
    if (DIRECTIONS.some((angle) => isLand(shift(spot, angle, radius)))) return radius;
  }
  return most;
}

/** Finds the nearest of many places quickly, in boxes that are as wide as `size`. */
function createFinder(places: readonly (readonly [number, number, number])[], size: number) {
  const count = Math.floor(2 / size);
  const box = (value: number) => Math.min(count - 1, Math.max(0, Math.floor((value + 1) / size)));
  const boxes = new Map<number, number[]>();
  places.forEach(([x, y, z], index) => {
    const key = (box(x) * count + box(y)) * count + box(z);
    const list = boxes.get(key);
    if (list) list.push(index);
    else boxes.set(key, [index]);
  });
  return ([x, y, z]: readonly [number, number, number]): number => {
    let nearest = -1;
    let shortest = Infinity;
    for (let a = box(x) - 1; a <= box(x) + 1; a += 1) {
      for (let b = box(y) - 1; b <= box(y) + 1; b += 1) {
        for (let c = box(z) - 1; c <= box(z) + 1; c += 1) {
          for (const index of boxes.get((a * count + b) * count + c) ?? []) {
            const place = places[index];
            if (!place) continue;
            const way = (place[0] - x) ** 2 + (place[1] - y) ** 2 + (place[2] - z) ** 2;
            if (way < shortest) [nearest, shortest] = [index, way];
          }
        }
      }
    }
    return nearest;
  };
}

/** Every place where a field may lie, evenly spread over the ball. */
function listWater(): readonly Spot[] {
  const count = SAMPLES;
  const angle = 180 * (3 - Math.sqrt(5));
  const spots: Spot[] = [];
  for (let index = 0; index < count; index += 1) {
    const latitude = Math.asin(1 - (2 * (index + 0.5)) / count) / RADIANS;
    const turned = (index * angle) % 360;
    const spot: Spot = [turned > 180 ? turned - 360 : turned, latitude];
    if (!isClosed(spot) && !isLand(spot) && measureRoom(spot, SHORE) >= SHORE) spots.push(spot);
  }
  return spots;
}

/** Fields of the same size: each moves into the middle of the water that is nearest to it. */
function spread(water: readonly Spot[], fixed: readonly Spot[]): readonly Spot[] {
  const share = (SPACING * SPACING * Math.sqrt(0.75)) / (4 * Math.PI * EARTH_KILOMETRES ** 2);
  const step = Math.round(share * SAMPLES);
  const directions = water.map(unpack);
  const held = fixed.map(unpack);
  let places = [
    ...held,
    ...directions.filter(
      (place, index) =>
        index % step === 0 &&
        held.every(
          (other) =>
            Math.hypot(place[0] - other[0], place[1] - other[1], place[2] - other[2]) *
              EARTH_KILOMETRES >
            SPACING * 0.7,
        ),
    ),
  ];
  for (let round = 0; round < ROUNDS; round += 1) {
    const find = createFinder(places, (SPACING * 2.2) / EARTH_KILOMETRES);
    const sums = places.map(() => [0, 0, 0] as [number, number, number]);
    for (const place of directions) {
      const sum = sums[find(place)];
      if (!sum) continue;
      sum[0] += place[0];
      sum[1] += place[1];
      sum[2] += place[2];
    }
    places = places.map((place, index) => {
      const [x, y, z] = sums[index] ?? [0, 0, 0];
      const length = Math.hypot(x, y, z);
      if (index < held.length || length === 0) return place;
      const next = [x / length, y / length, z / length] as const;
      const spot = pack(...next);
      return isLand(spot) || measureRoom(spot, SHORE) < SHORE * 0.8 ? place : next;
    });
  }
  return places.map((place) => pack(...place));
}

const isOpenWay = (from: Spot, to: Spot): boolean => {
  for (const spot of walk(from, to)) if (isLand(spot)) return false;
  return true;
};

/** Hundredths of a degree, always a longitude and then a latitude. */
const round = ([longitude, latitude]: Spot): Spot => [
  Math.round(longitude * 100) / 100,
  Math.round(latitude * 100) / 100,
];

const toKey = (spot: Spot) => round(spot).join();
const fixed = [
  ...new Map(
    [...STRAITS.flat(), ...CANAL, ...PORTS.map(({ place }) => place)].map((spot) => [
      toKey(spot),
      round(spot),
    ]),
  ).values(),
];
const water = listWater();
const rounded = spread(water, fixed).map(round);

const canal = CANAL.map(toKey);
/** The canal leads from each of its fields to the next one and nowhere else. */
function isWay(from: Spot, to: Spot): boolean {
  const [one, other] = [canal.indexOf(toKey(from)), canal.indexOf(toKey(to))];
  const isInside = (index: number) => index > 0 && index < canal.length - 1;
  if (isInside(one) || isInside(other)) {
    return one >= 0 && other >= 0 && Math.abs(one - other) === 1;
  }
  return isOpenWay(from, to);
}

/**
 * On the open sea longer ways that hardly save anything over two short ones only cost time. In narrow
 * waters they stay, because there a ship has little else to choose from.
 */
const LEAST_GAIN = 1.03;
const NARROW = 60;

/** Which fields are neighbours. One 1 or 0 for every pair within reach. */
function connect(spots: readonly Spot[]) {
  const places = Int16Array.from(
    spots.flatMap((spot) => spot.map((degrees) => Math.round(degrees * 100))),
  );
  const pairs = listPairs(places, REACH);
  const lengths = spots.map(() => new Map<number, number>());
  for (let index = 0; index < pairs.length; index += 2) {
    const [from = 0, to = 0] = pairs.subarray(index, index + 2);
    const [start, end] = [spots[from], spots[to]];
    if (!start || !end || !isWay(start, end)) continue;
    const length = measure(start, end);
    lengths[from]?.set(to, length);
    lengths[to]?.set(from, length);
  }
  const isNarrow = spots.map((spot) => measureRoom(spot, NARROW) < NARROW);
  const isOpen = Uint8Array.from({ length: pairs.length / 2 }, (_, index) => {
    const [from = 0, to = 0] = pairs.subarray(2 * index, 2 * index + 2);
    const length = lengths[from]?.get(to);
    if (length === undefined) return 0;
    if (isNarrow[from] || isNarrow[to]) return 1;
    const hasBetter = [...(lengths[from] ?? [])].some(([over, first]) => {
      const second = lengths[over]?.get(to);
      return second !== undefined && first + second < length * LEAST_GAIN;
    });
    return hasBetter ? 0 : 1;
  });
  return { places, pairs, isOpen };
}

/** Whoever cannot be reached from the goal is a lake, or the Caspian Sea. */
function findSea(spots: readonly Spot[]): readonly Spot[] {
  const { pairs, isOpen } = connect(spots);
  const ways = new Map<number, number[]>();
  isOpen.forEach((open, index) => {
    if (open === 0) return;
    const [from = 0, to = 0] = pairs.subarray(2 * index, 2 * index + 2);
    ways.set(from, [...(ways.get(from) ?? []), to]);
    ways.set(to, [...(ways.get(to) ?? []), from]);
  });
  const start = spots.findIndex((spot) => measure(spot, GOAL) < 2);
  const reached = new Set([start]);
  for (const spot of reached) for (const next of ways.get(spot) ?? []) reached.add(next);
  return spots.filter((_, index) => reached.has(index));
}

// From north to south, because `listPairs` relies on this order.
const sea = [...findSea([...rounded].sort((a, b) => b[1] - a[1] || a[0] - b[0]))];
const { places, isOpen } = connect(sea);
const rooms = Uint8Array.from(sea, (spot) => Math.floor(measureRoom(spot, 150) / 10));

/** One bit each, the first one lowest. */
const packBits = (values: Uint8Array) =>
  Uint8Array.from({ length: Math.ceil(values.length / 8) }, (_, index) =>
    values.subarray(8 * index, 8 * index + 8).reduce((sum, value, bit) => sum | (value << bit), 0),
  );
const toText = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const text = JSON.stringify({
  source: "https://www.naturalearthdata.com/",
  places: toText(new Uint8Array(places.buffer)),
  isOpen: toText(packBits(isOpen)),
  rooms: toText(
    Uint8Array.from({ length: Math.ceil(rooms.length / 2) }, (_, index) => {
      return (rooms[2 * index] ?? 0) | ((rooms[2 * index + 1] ?? 0) << 4);
    }),
  ),
});
await writeFile(FILE, `${text}\n`);
const left = rounded.filter((spot) => !sea.includes(spot));
console.log(left.map(toKey).join(" "));
console.log(
  `${sea.length} fields, ${isOpen.length} pairs, ${isOpen.reduce((sum, open) => sum + open, 0)} open, ${rounded.length - sea.length} left out, ${text.length} bytes.`,
);
