import type { CompanyId } from "./companyIds";
import type { Source } from "./milestones";

export type LonLat = readonly [longitude: number, latitude: number];

/** How far light gets in a glass fibre in one second, about two thirds of its speed in space. */
export const FIBRE_KILOMETRES_PER_SECOND = 200_000;
export const EARTH_RADIUS_KILOMETRES = 6_371;

export interface Cable {
  readonly name: string;
  readonly owners: readonly CompanyId[];
  readonly partners: string;
  readonly from: string;
  readonly to: string;
  /** The course at sea is simplified, the places on land are the real ones. */
  readonly routes: readonly (readonly LonLat[])[];
  /** What a reader should know about its state. */
  readonly note?: string;
  readonly source: Source;
}

const GOOGLE: Source = {
  label: "Google Cloud",
  url: "https://cloud.google.com/blog/products/infrastructure/learn-about-googles-subsea-cables/",
};
/** Lists owners and countries of all cables that Google takes part in. */
const GOOGLE_INDEX: Source = {
  label: "Submarine Networks zu Google",
  url: "https://www.submarinenetworks.com/en/nv/insights/complete-list-of-google-s-subsea-cable-investments",
};
const VIRGINIA_BEACH: LonLat = [-75.98, 36.85];
const SAINT_HILAIRE: LonLat = [-1.97, 46.72];
const HERMOSA_BEACH: LonLat = [-118.4, 33.86];
const MARUYAMA: LonLat = [139.97, 34.95];
const BUDE: LonLat = [-4.54, 50.83];
const BILBAO: LonLat = [-3, 43.4];
const LISBON: LonLat = [-9.3, 38.67];
const LAGOS: LonLat = [3.42, 6.4];
const MYRTLE_BEACH: LonLat = [-78.86, 33.67];
const PACIFIC_CITY: LonLat = [-123.98, 45.2];
const GUAM: LonLat = [144.66, 13.42];
const TOUCHENG: LonLat = [121.86, 24.87];
const SINGAPORE: LonLat = [103.98, 1.3];

export const CABLES: readonly Cable[] = [
  {
    name: "MAREA",
    owners: ["microsoft", "meta"],
    partners: "Telxius",
    from: "Virginia Beach, USA",
    to: "Bilbao, Spanien",
    routes: [[VIRGINIA_BEACH, BILBAO]],
    source: { label: "Wikipedia", url: "https://en.wikipedia.org/wiki/MAREA" },
  },
  {
    name: "Dunant",
    owners: ["google"],
    partners: "",
    from: "Virginia Beach, USA",
    to: "Saint-Hilaire-de-Riez, Frankreich",
    routes: [[VIRGINIA_BEACH, SAINT_HILAIRE]],
    source: GOOGLE,
  },
  {
    name: "Grace Hopper",
    owners: ["google"],
    partners: "",
    from: "Shirley bei New York, USA",
    to: "Bude, Großbritannien und Bilbao, Spanien",
    routes: [
      [[-72.87, 40.8], [-60, 42], [-40, 47.5], [-15, 50.2], BUDE],
      [[-15, 50.2], [-8, 45.6], BILBAO],
    ],
    source: GOOGLE,
  },
  {
    name: "Amitié",
    owners: ["meta", "microsoft"],
    partners: "Aqua Comms, Vodafone",
    from: "Lynn bei Boston, USA",
    to: "Le Porge, Frankreich und Bude, Großbritannien",
    routes: [
      [
        [-70.95, 42.46],
        [-58, 43.2],
        [-35, 48],
        [-12, 48],
        [-1.2, 44.87],
      ],
      [[-12, 48], BUDE],
    ],
    source: {
      label: "Aqua Comms",
      url: "https://www.aquacomms.com/resource/aqua-comms-meta-microsoft-and-vodafone-announce-completion-of-amitie-the-highest-capacity-transatlantic-subsea-cable-system-ever-deployed",
    },
  },
  {
    name: "Equiano",
    owners: ["google"],
    partners: "",
    from: "Portugal",
    to: "Nigeria und Südafrika",
    routes: [
      [
        [-9.1, 38.44],
        [-14, 33],
        [-18.4, 26],
        [-19.8, 19],
        [-18.6, 12],
        [-13.5, 5.5],
        [-7, 2.6],
        [1, 3.4],
        LAGOS,
      ],
      [
        [1, 3.4],
        [4, -5],
        [9.5, -15],
        [12.6, -23],
        [15.4, -30],
        [18.44, -33.72],
      ],
    ],
    source: GOOGLE,
  },
  {
    name: "2Africa",
    owners: ["meta"],
    partners: "unter anderem Orange, Vodafone, MTN",
    from: "Großbritannien",
    to: "Italien, einmal um Afrika herum",
    routes: [
      [
        BUDE,
        [-9.5, 47],
        [-10.8, 41],
        LISBON,
        [-13, 32.6],
        [-17.2, 26.6],
        [-18.6, 20],
        [-18.8, 14.7],
        [-15.4, 7],
        [-8, 2.8],
        [-0.2, 5.1],
        LAGOS,
        [5, 2],
        [8.6, -1],
        [13.1, -8.8],
        [10.8, -16],
        [13.2, -24],
        [15.8, -31],
        [16.8, -34.4],
        [19.6, -36.4],
        [23.4, -36],
        [28, -34.6],
        [32.8, -30],
        [36.6, -25],
        [40.4, -19],
        [41.4, -13],
        [39.8, -4.1],
        [45.8, 0],
        [50.8, 5],
        [52.4, 9.4],
        [52.4, 12.6],
        [48.4, 12.4],
        [43.36, 12.4],
        [42.2, 14.2],
        [40.4, 16.6],
        [38, 20],
        [36, 25.4],
        [32.6, 29.9],
        [32.3, 31.4],
        [27.6, 33.2],
        [21.6, 35.2],
        [14.6, 35.4],
        [11.6, 36.9],
        [10.7, 39.4],
        [10, 42.2],
        [8.9, 44.35],
      ],
    ],
    source: {
      label: "Meta",
      url: "https://engineering.fb.com/2025/11/17/connectivity/core-2africa-system-completion-future-connectivity/",
    },
  },
  {
    name: "Firmina",
    owners: ["google"],
    partners: "",
    from: "Ostküste der USA",
    to: "Brasilien, Uruguay, Argentinien",
    routes: [
      [
        MYRTLE_BEACH,
        [-71, 28.6],
        [-60, 21],
        [-50, 11.6],
        [-40, 3.4],
        [-32.4, -4],
        [-32.6, -11],
        [-36.6, -19],
        [-41.6, -24.8],
        [-46.4, -24.1],
        [-47.2, -28.6],
        [-51.6, -34.4],
        [-54.9, -35.6],
        [-56.7, -36.5],
      ],
    ],
    source: GOOGLE,
  },
  {
    name: "Curie",
    owners: ["google"],
    partners: "",
    from: "Kalifornien, USA",
    to: "Chile, mit Abzweig nach Panama",
    routes: [
      [
        HERMOSA_BEACH,
        [-118, 28],
        [-110, 17],
        [-98, 9.6],
        [-87, 3.6],
        [-83.4, -3],
        [-79.4, -14],
        [-74.6, -25],
        [-71.7, -33],
      ],
      [
        [-87, 3.6],
        [-80.6, 5.4],
        [-79.6, 8.9],
      ],
    ],
    source: GOOGLE,
  },
  {
    name: "JUPITER",
    owners: ["amazon", "meta"],
    partners: "NTT, SoftBank, PLDT, PCCW Global",
    from: "Maruyama, Japan",
    to: "Hermosa Beach, USA",
    routes: [[MARUYAMA, [-150, 45], [-125, 36.4], [-120.4, 33.4], HERMOSA_BEACH]],
    source: {
      label: "Submarine Networks",
      url: "https://www.submarinenetworks.com/en/systems/trans-pacific/jupiter",
    },
  },
  {
    name: "Nuvem",
    owners: ["google"],
    partners: "",
    from: "Myrtle Beach, USA",
    to: "Sines, Portugal, mit Abzweigen nach Bermuda und zu den Azoren",
    routes: [
      [MYRTLE_BEACH, [-64.6, 33.6], [-25.6, 36.6], [-8.87, 37.93]],
      [
        [-64.6, 33.6],
        [-64.66, 32.38],
      ],
      [
        [-25.6, 36.6],
        [-25.64, 37.72],
      ],
    ],
    note: "In Portugal angelandet im Juli 2026.",
    source: {
      label: "Reuters bei The Star",
      url: "https://www.thestar.com.my/tech/tech-news/2026/07/21/google-connects-new-transatlantic-cable-between-portugal-and-the-us",
    },
  },
  {
    name: "Anjana",
    owners: ["meta"],
    partners: "",
    from: "Myrtle Beach, USA",
    to: "Santander, Spanien",
    routes: [[MYRTLE_BEACH, [-76.4, 33.4], [-71, 36.2], [-40, 43], [-3.8, 43.49]]],
    note: "In Spanien angelandet im Oktober 2024.",
    source: {
      label: "Meta zu Anjana",
      url: "https://about.fb.com/es/news/2024/10/anjana-el-mayor-cable-transatlantico-submarino-del-mundo-aterriza-en-santander-para-conectar-estados-unidos-y-europa/",
    },
  },
  {
    name: "Havfrue",
    owners: ["google", "meta"],
    partners: "Aqua Comms, Bulk",
    from: "New Jersey, USA",
    to: "Irland, Dänemark und Norwegen",
    routes: [
      [
        [-74.02, 40.14],
        [-60, 43],
        [-35, 52.6],
        [-14, 56.6],
        [-6.4, 59.6],
        [-1.2, 60],
        [4.4, 57.4],
        [8.16, 55.72],
      ],
      [
        [-14, 56.6],
        [-10.6, 54.6],
        [-9.85, 53.76],
      ],
      [
        [4.4, 57.4],
        [8, 58.12],
      ],
    ],
    source: GOOGLE_INDEX,
  },
  {
    name: "Topaz",
    owners: ["google"],
    partners: "",
    from: "Port Alberni, Kanada",
    to: "Takahagi und Shima, Japan",
    routes: [
      [
        [-124.85, 49.2],
        [-125.5, 48.7],
        [-150, 51.4],
        [180, 48.6],
        [150, 38.6],
        [140.74, 36.7],
      ],
      [
        [150, 38.6],
        [142.6, 33.6],
        [138.4, 33.4],
        [136.9, 34.27],
      ],
    ],
    source: {
      label: "Submarine Networks zu Topaz",
      url: "https://www.submarinenetworks.com/en/systems/trans-pacific/topaz",
    },
  },
  {
    name: "FASTER",
    owners: ["google"],
    partners: "KDDI, Singtel, China Mobile, China Telecom, Global Transit",
    from: "Bandon, USA",
    to: "Japan und Taiwan",
    routes: [
      [[-124.42, 43.1], [-150, 47.6], [180, 45.4], [152, 36], [142, 33.8], MARUYAMA],
      [
        [142, 33.8],
        [136, 29.6],
        [129, 24.9],
        [124.4, 25.4],
        [122.6, 26],
        [121.44, 25.2],
      ],
    ],
    source: GOOGLE_INDEX,
  },
  {
    name: "NCP",
    owners: ["microsoft"],
    partners: "unter anderem China Mobile, China Telecom, KT und SoftBank",
    from: "Pacific City, USA",
    to: "Japan, Südkorea, Taiwan und China",
    note: "Kurz für New Cross Pacific.",
    routes: [
      [PACIFIC_CITY, [-150, 49.4], [180, 47], [151, 37.2], [142.8, 34.6], MARUYAMA],
      [
        [142.8, 34.6],
        [138, 31.4],
        [131.4, 29],
        [126.6, 29.6],
        [123.6, 31.1],
        [121.95, 31.5],
      ],
      [
        [126.6, 29.6],
        [126.6, 32],
        [128.4, 34],
        [129.1, 35.15],
      ],
      [[126.6, 29.6], [123.6, 26.4], TOUCHENG],
    ],
    source: {
      label: "Submarine Networks zu NCP",
      url: "https://www.submarinenetworks.com/en/systems/trans-pacific/ncp",
    },
  },
  {
    name: "Bifrost",
    owners: ["meta"],
    partners: "Keppel, Telin",
    from: "Kalifornien und Oregon, USA",
    to: "Guam, Philippinen, Indonesien und Singapur",
    routes: [
      [[-120.66, 35.1], [-135, 33.8], [-170, 26], [165, 17.4], [148, 12.8], GUAM],
      [PACIFIC_CITY, [-129, 41.6], [-135, 33.8]],
      [
        [148, 12.8],
        [141, 10.4],
        [130, 5.2],
        [125.9, 2.7],
        [121.4, 2.5],
        [119.6, 1.3],
        [118.7, -0.8],
        [118, -3],
        [116.8, -5],
        [113.6, -5.2],
        [110, -5.4],
        [107.4, -4.9],
        [107.2, -2.9],
        [106.2, -0.4],
        [105.1, 1.4],
        [104.4, 1.3],
        SINGAPORE,
      ],
      [
        [130, 5.2],
        [126.6, 5.2],
        [125.7, 6.3],
        [125.62, 7.02],
      ],
      [
        [125.9, 2.7],
        [124.8, 2.2],
        [124.8, 1.52],
      ],
      [
        [107.4, -4.9],
        [106.85, -6.05],
      ],
    ],
    source: {
      label: "Submarine Networks zu Bifrost",
      url: "https://www.submarinenetworks.com/en/systems/trans-pacific/bifrost",
    },
  },
  {
    name: "Echo",
    owners: ["google", "meta"],
    partners: "XL Axiata",
    from: "Eureka, USA",
    to: "Guam, Indonesien und Singapur",
    routes: [
      [[-124.22, 40.78], [-140, 37.6], [-172, 29.6], [164, 19.6], [147.6, 14.6], GUAM],
      [
        [147.6, 14.6],
        [140, 8.6],
        [130, 3.8],
        [125.2, 2.6],
        [121.4, 2],
        [119.5, 0.6],
        [118.9, -1],
        [118.3, -3.2],
        [117.2, -5.2],
        [114.4, -5.8],
        [110.4, -5.6],
        [109, -4],
        [108.9, -2],
        [107, 0.2],
        [104.9, 1.3],
        SINGAPORE,
      ],
    ],
    note: "Bisher nur zwischen Kalifornien und Guam in Betrieb, in Singapur seit Juli 2026 an Land.",
    source: {
      label: "Data Center Dynamics",
      url: "https://www.datacenterdynamics.com/en/news/google-and-metas-echo-subsea-cable-lands-in-singapore/",
    },
  },
  {
    name: "JGA-S",
    owners: ["google"],
    partners: "AARNet, RTI",
    from: "Sydney, Australien",
    to: "Guam",
    routes: [
      [
        [151.27, -33.86],
        [154.6, -30],
        [156, -22],
        [156.4, -14],
        [154.9, -9],
        [153.8, -4.6],
        [150, 4],
        GUAM,
      ],
    ],
    source: GOOGLE_INDEX,
  },
];

/** Where cables come ashore. The place is the first or last one of a route. */
export const LANDINGS: readonly { readonly name: string; readonly place: LonLat }[] = [
  { name: "Virginia Beach", place: VIRGINIA_BEACH },
  { name: "Myrtle Beach", place: MYRTLE_BEACH },
  { name: "Shirley", place: [-72.87, 40.8] },
  { name: "Lynn", place: [-70.95, 42.46] },
  { name: "New Jersey", place: [-74.02, 40.14] },
  { name: "Bude", place: BUDE },
  { name: "Bilbao", place: BILBAO },
  { name: "Santander", place: [-3.8, 43.49] },
  { name: "Saint-Hilaire-de-Riez", place: SAINT_HILAIRE },
  { name: "Le Porge", place: [-1.2, 44.87] },
  { name: "Lissabon", place: LISBON },
  { name: "Sesimbra", place: [-9.1, 38.44] },
  { name: "Sines", place: [-8.87, 37.93] },
  { name: "Azoren", place: [-25.64, 37.72] },
  { name: "Bermuda", place: [-64.66, 32.38] },
  { name: "Lagos", place: LAGOS },
  { name: "Kapstadt", place: [18.44, -33.72] },
  { name: "Genua", place: [8.9, 44.35] },
  { name: "Praia Grande", place: [-46.4, -24.1] },
  { name: "Las Toninas", place: [-56.7, -36.5] },
  { name: "Valparaíso", place: [-71.7, -33] },
  { name: "Panama", place: [-79.6, 8.9] },
  { name: "Hermosa Beach", place: HERMOSA_BEACH },
  { name: "Grover Beach", place: [-120.66, 35.1] },
  { name: "Eureka", place: [-124.22, 40.78] },
  { name: "Bandon", place: [-124.42, 43.1] },
  { name: "Pacific City", place: PACIFIC_CITY },
  { name: "Port Alberni", place: [-124.85, 49.2] },
  { name: "Maruyama", place: MARUYAMA },
  { name: "Takahagi", place: [140.74, 36.7] },
  { name: "Shima", place: [136.9, 34.27] },
  { name: "Busan", place: [129.1, 35.15] },
  { name: "Schanghai", place: [121.95, 31.5] },
  { name: "Toucheng", place: TOUCHENG },
  { name: "Tamsui", place: [121.44, 25.2] },
  { name: "Guam", place: GUAM },
  { name: "Davao", place: [125.62, 7.02] },
  { name: "Manado", place: [124.8, 1.52] },
  { name: "Jakarta", place: [106.85, -6.05] },
  { name: "Singapur", place: SINGAPORE },
  { name: "Sydney", place: [151.27, -33.86] },
  { name: "Mayo", place: [-9.85, 53.76] },
  { name: "Blåbjerg", place: [8.16, 55.72] },
  { name: "Kristiansand", place: [8, 58.12] },
];

/** The companies that own the cables on this map. */
export const CABLE_OWNERS = [
  "google",
  "meta",
  "microsoft",
  "amazon",
] as const satisfies CompanyId[];
export type CableOwner = (typeof CABLE_OWNERS)[number];

/** What surrounds the road on a part of the trip. */
export type StageKind = "city" | "land" | "hub" | "sea" | "data";

export interface Stage {
  readonly kind: StageKind;
  readonly label: string;
  /** Second line of the road sign that announces it. */
  readonly sign: string;
  readonly route: readonly LonLat[];
}

export interface Destination {
  readonly id: string;
  readonly label: string;
  /** From Berlin to the data centre. Together the routes have no gaps. */
  readonly stages: readonly Stage[];
}

const BERLIN: LonLat = [13.4, 52.52];
const FRANKFURT: LonLat = [8.68, 50.11];
const PARIS: LonLat = [2.35, 48.86];
const RICHMOND: LonLat = [-77.44, 37.54];
const ASHBURN: LonLat = [-77.49, 39.04];
const ATLANTA: LonLat = [-84.39, 33.75];
const DALLAS: LonLat = [-96.8, 32.78];
const ABILENE: LonLat = [-99.73, 32.45];
const TOKYO: LonLat = [139.69, 35.69];
/** Halfway, only to give the city a length of its own. */
const LEIPZIG: LonLat = [12.37, 51.34];

const START: Stage = { kind: "city", label: "Berlin", sign: "Start", route: [BERLIN, LEIPZIG] };
const TO_ATLANTIC: readonly Stage[] = [
  START,
  { kind: "hub", label: "Knoten Frankfurt", sign: "DE-CIX", route: [LEIPZIG, FRANKFURT] },
  {
    kind: "land",
    label: "Frankreich",
    sign: "Richtung Küste",
    route: [FRANKFURT, PARIS, SAINT_HILAIRE],
  },
  {
    kind: "sea",
    label: "Unter dem Atlantik",
    sign: "Seekabel Dunant",
    route: [SAINT_HILAIRE, VIRGINIA_BEACH],
  },
];

export const DESTINATIONS: readonly [Destination, ...(readonly Destination[])] = [
  {
    id: "virginia",
    label: "Ashburn, USA",
    stages: [
      ...TO_ATLANTIC,
      {
        kind: "data",
        label: "Ashburn",
        sign: "Rechenzentrum",
        route: [VIRGINIA_BEACH, RICHMOND, ASHBURN],
      },
    ],
  },
  {
    id: "frankfurt",
    label: "Frankfurt",
    stages: [
      START,
      {
        kind: "land",
        label: "Hessen",
        sign: "Richtung Frankfurt",
        route: [LEIPZIG, [9.68, 50.55]],
      },
      {
        kind: "data",
        label: "Frankfurt",
        sign: "Rechenzentrum",
        route: [[9.68, 50.55], FRANKFURT],
      },
    ],
  },
  {
    id: "texas",
    label: "Abilene, Texas",
    stages: [
      ...TO_ATLANTIC,
      {
        kind: "land",
        label: "Quer durch den Süden",
        sign: "Richtung Texas",
        route: [VIRGINIA_BEACH, ATLANTA, DALLAS],
      },
      { kind: "data", label: "Abilene", sign: "Rechenzentrum", route: [DALLAS, ABILENE] },
    ],
  },
  {
    id: "tokyo",
    label: "Tokio",
    stages: [
      ...TO_ATLANTIC,
      {
        kind: "land",
        label: "Quer durch die USA",
        sign: "Richtung Pazifik",
        route: [VIRGINIA_BEACH, DALLAS, HERMOSA_BEACH],
      },
      {
        kind: "sea",
        label: "Unter dem Pazifik",
        sign: "Seekabel JUPITER",
        route: [HERMOSA_BEACH, MARUYAMA],
      },
      { kind: "data", label: "Tokio", sign: "Rechenzentrum", route: [MARUYAMA, TOKYO] },
    ],
  },
];

export const getDestinationLength = ({ stages }: Destination) =>
  stages.reduce((sum, { route }) => sum + getLength(route), 0);

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** The shortest way over the surface of the Earth. */
export function getDistance([fromLon, fromLat]: LonLat, [toLon, toLat]: LonLat): number {
  const [phi1, phi2] = [toRadians(fromLat), toRadians(toLat)];
  const half =
    Math.sin((phi2 - phi1) / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(toRadians(toLon - fromLon) / 2) ** 2;
  return 2 * EARTH_RADIUS_KILOMETRES * Math.asin(Math.sqrt(half));
}

export function getLength(route: readonly LonLat[]): number {
  return route
    .slice(1)
    .reduce((sum, place, index) => sum + getDistance(route[index] ?? place, place), 0);
}

/** Milliseconds for the way there and back. Real connections take detours and need longer. */
export const getRoundTrip = (kilometres: number) =>
  (2 * kilometres * 1_000) / FIBRE_KILOMETRES_PER_SECOND;
