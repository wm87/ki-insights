import type { Source } from "./milestones";
import { CABLES, LANDINGS, type LonLat } from "./network";

/** A city where networks exchange their data. Cables only come ashore elsewhere. */
export interface Hub {
  readonly name: string;
  /** For lists with little room. */
  readonly short?: string;
  readonly country: string;
  readonly place: LonLat;
  /** Who runs the exchange. */
  readonly exchange: string;
  /** Most data per second so far, as published by the exchange. */
  readonly peak?: { readonly terabits: number; readonly date: string; readonly scope?: string };
  /** Among the best connected cities of the world, according to TeleGeography. */
  readonly rank?: number;
  readonly text: string;
  readonly source: Source;
}

export const RANKING: Source = {
  label: "TeleGeography, August 2026",
  url: "https://resources.telegeography.com/most-connected-fastest-growing-cities-market-connectivity-score-h2-2026",
};
const WIKIPEDIA: Source = {
  label: "Wikipedia zu Internetknoten",
  url: "https://en.wikipedia.org/wiki/List_of_Internet_exchange_points_by_size",
};

/** The most important ones first. Where there is little room, only their names are shown. */
export const HUBS: readonly Hub[] = [
  {
    name: "Frankfurt am Main",
    short: "Frankfurt",
    country: "Deutschland",
    place: [8.68, 50.11],
    exchange: "DE-CIX",
    peak: { terabits: 22.4, date: "Stand Dezember 2026" },
    rank: 2,
    text: "Der wichtigste Knoten Deutschlands. Hier treffen Leitungen aus ganz Europa zusammen.",
    source: {
      label: "DE-CIX Frankfurt",
      url: "https://www.de-cix.net/en/locations/frankfurt/statistics",
    },
  },
  {
    name: "London",
    country: "Vereinigtes Königreich",
    place: [-0.12, 51.51],
    exchange: "LINX",
    peak: { terabits: 9.29, date: "Januar 2026", scope: "am größten Standort LON1" },
    rank: 1,
    text: "Die am besten vernetzte Stadt der Welt. Den Rekord brachten Fußballspiele im Livestream.",
    source: {
      label: "ISPreview",
      url: "https://www.ispreview.co.uk/index.php/2026/01/football-drives-london-internet-exchange-to-hit-12tbps-of-global-data-traffic.html",
    },
  },
  {
    name: "Tokio",
    country: "Japan",
    place: [139.69, 35.69],
    exchange: "JPNAP",
    peak: { terabits: 8.16, date: "Stand September 2024", scope: "mit weiteren Städten Japans" },
    rank: 3,
    text: "Das Tor zum Pazifik. Mehrere Kabel aus Nordamerika kommen in der Nähe an Land.",
    source: WIKIPEDIA,
  },
  {
    name: "Amsterdam",
    country: "Niederlande",
    place: [4.9, 52.37],
    exchange: "AMS-IX",
    peak: { terabits: 15, date: "15. April 2026" },
    rank: 4,
    text: "Neben Frankfurt und London einer der drei großen Knoten Europas.",
    source: {
      label: "AMS-IX",
      url: "https://www.ams-ix.net/hk/news/ams-ix-hits-new-traffic-peak-at-15-terabit-per-second",
    },
  },
  {
    name: "Singapur",
    country: "Singapur",
    place: [103.85, 1.3],
    exchange: "SGIX, Equinix",
    peak: { terabits: 3.29, date: "Stand Juni 2024", scope: "am SGIX" },
    rank: 5,
    text: "Der Knoten Südostasiens, an der Engstelle zwischen Indischem Ozean und Pazifik.",
    source: WIKIPEDIA,
  },
  {
    name: "Ashburn",
    country: "USA",
    place: [-77.49, 39.04],
    exchange: "Equinix",
    rank: 6,
    text: "Nach Angaben des Landkreises stehen nirgends auf der Welt Rechenzentren so dicht. Der Rang gilt für den Großraum Washington.",
    source: {
      label: "Loudoun County",
      url: "https://www.loudoun.gov/6408/Data-Centers-The-Loudoun-Story",
    },
  },
  {
    name: "New York",
    country: "USA",
    place: [-74.01, 40.71],
    exchange: "DE-CIX New York, NYIIX",
    peak: { terabits: 2.44, date: "Stand Dezember 2026", scope: "nur DE-CIX New York" },
    rank: 7,
    text: "Hier enden die Leitungen der Kabel, die auf Long Island und in New Jersey an Land kommen.",
    source: {
      label: "DE-CIX New York",
      url: "https://www.de-cix.net/en/locations/new-york/statistics",
    },
  },
  {
    name: "Paris",
    country: "Frankreich",
    place: [2.35, 48.86],
    exchange: "France-IX",
    peak: { terabits: 3.42, date: "Stand Dezember 2025", scope: "mit allen Städten Frankreichs" },
    rank: 8,
    text: "Ziel der Landleitung, die das Seekabel Dunant von der Atlantikküste verlängert.",
    source: {
      label: "Lightwave zu Dunant",
      url: "https://www.lightwaveonline.com/network-design/packet-transport/article/14168090/orange-telxius-team-for-terrestrial-backhaul-for-dunant-submarine-cable",
    },
  },
  {
    name: "Hongkong",
    country: "China",
    place: [114.17, 22.3],
    exchange: "HKIX",
    peak: { terabits: 3.05, date: "Stand Juli 2023" },
    rank: 9,
    text: "Ein großer Knoten Asiens. Von den gezeigten Kabeln der Konzerne landet hier keines.",
    source: WIKIPEDIA,
  },
  {
    name: "Los Angeles",
    country: "USA",
    place: [-118.26, 34.05],
    exchange: "Any2",
    rank: 10,
    text: "Verbindet die Kabel aus Asien und Südamerika mit dem Netz der USA.",
    source: WIKIPEDIA,
  },
  {
    name: "São Paulo",
    country: "Brasilien",
    place: [-46.63, -23.55],
    exchange: "IX.br",
    peak: { terabits: 35.9, date: "25. Juni 2026" },
    text: "Nach Datenmenge der größte Knoten der Welt. Der Rekord fiel während der Fußball-WM.",
    source: {
      label: "Teletime",
      url: "https://teletime.com.br/22/07/2026/ix-br-recorde-55-tbps-brasil/",
    },
  },
  {
    name: "Johannesburg",
    country: "Südafrika",
    place: [28.05, -26.2],
    exchange: "NAPAfrica",
    peak: { terabits: 7.57, date: "Stand Dezember 2026", scope: "mit Kapstadt und Durban" },
    text: "Der wichtigste Knoten im Süden Afrikas, tausend Kilometer von der Küste entfernt.",
    source: { label: "NAPAfrica", url: "https://www.napafrica.net/" },
  },
  {
    name: "Berlin",
    country: "Deutschland",
    place: [13.4, 52.52],
    exchange: "BCIX",
    peak: { terabits: 0.93, date: "Stand Oktober 2023" },
    text: "Viel kleiner als Frankfurt. Hier beginnt die Fahrt oben auf dieser Seite.",
    source: WIKIPEDIA,
  },
  {
    name: "Madrid",
    country: "Spanien",
    place: [-3.7, 40.42],
    exchange: "DE-CIX Madrid",
    peak: { terabits: 1.56, date: "4. März 2025" },
    text: "Nimmt auf, was an der Nordküste Spaniens und in Portugal an Land kommt.",
    source: {
      label: "DE-CIX Madrid",
      url: "https://www.de-cix.net/en/locations/madrid/statistics",
    },
  },
  {
    name: "Mailand",
    country: "Italien",
    place: [9.19, 45.46],
    exchange: "MIX",
    peak: { terabits: 2.99, date: "Stand Januar 2025" },
    text: "Verbindet die Kabel aus dem Mittelmeer mit dem Netz nördlich der Alpen.",
    source: WIKIPEDIA,
  },
  {
    name: "Dublin",
    country: "Irland",
    place: [-6.26, 53.35],
    exchange: "INEX",
    text: "Der Knoten Irlands, zwischen den Kabeln aus Amerika und dem Netz Europas.",
    source: WIKIPEDIA,
  },
  {
    name: "Seattle",
    country: "USA",
    place: [-122.33, 47.61],
    exchange: "SIX",
    peak: { terabits: 3.7, date: "Stand April 2026" },
    text: "Der Knoten im Nordwesten der USA, nahe den Kabeln nach Japan.",
    source: WIKIPEDIA,
  },
  {
    name: "San José",
    country: "USA",
    place: [-121.89, 37.34],
    exchange: "Any2, Equinix",
    text: "Der Knoten im Silicon Valley, wo viele KI-Firmen ihren Sitz haben.",
    source: WIKIPEDIA,
  },
  {
    name: "Santiago",
    country: "Chile",
    place: [-70.67, -33.45],
    exchange: "PIT Chile",
    peak: { terabits: 15.1, date: "Stand Januar 2024", scope: "mit allen Standorten" },
    text: "Der Knoten an der Westküste Südamerikas, unweit des Kabels Curie.",
    source: WIKIPEDIA,
  },
  {
    name: "Seoul",
    country: "Südkorea",
    place: [126.98, 37.57],
    exchange: "KINX",
    text: "Der Knoten Südkoreas. Das Kabel NCP kommt im Süden bei Busan an Land.",
    source: WIKIPEDIA,
  },
  {
    name: "Sydney",
    country: "Australien",
    place: [151.21, -33.87],
    exchange: "MegaIX, EdgeIX, Equinix",
    text: "Der Knoten an der Ostküste Australiens, verbunden mit Guam und weiter mit Asien.",
    source: {
      label: "Internet Society",
      url: "https://pulse.internetsociety.org/en/ixp-tracker/ixp/67/",
    },
  },
];

/** A connection on land, from where a cable arrives to a hub or between two hubs. */
export interface LandLine {
  readonly from: string;
  readonly to: string;
  readonly route: readonly LonLat[];
  /** Indices of the cables that come ashore at one of its ends. None between two hubs. */
  readonly cables: readonly number[];
}

const isSame = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1];

/** Indices of the cables that come ashore at a place. */
export const getCablesAt = (place: LonLat): readonly number[] =>
  CABLES.flatMap(({ routes }, index) =>
    routes.some((route) => route.some((other) => isSame(other, place))) ? [index] : [],
  );

function connect(from: string, to: string, ...via: readonly LonLat[]): LandLine {
  const find = (name: string) =>
    HUBS.find((hub) => hub.name === name) ?? LANDINGS.find((landing) => landing.name === name);
  const [start, end] = [find(from), find(to)];
  if (!start || !end) throw new Error(`There is no way from ${from} to ${to}.`);
  return {
    from,
    to,
    route: [start.place, ...via, end.place],
    cables: [start, end].flatMap((place) => ("exchange" in place ? [] : getCablesAt(place.place))),
  };
}

const HAMBURG: LonLat = [9.99, 53.55];
const ATLANTA: LonLat = [-84.39, 33.75];
const RICHMOND: LonLat = [-77.44, 37.54];
const RALEIGH: LonLat = [-78.64, 35.78];
const DALLAS: LonLat = [-96.8, 32.78];
const PHOENIX: LonLat = [-112.07, 33.45];
const CHICAGO: LonLat = [-87.63, 41.88];
const MINNEAPOLIS: LonLat = [-93.27, 44.98];
const PORTLAND: LonLat = [-122.68, 45.52];

/** The course on land is schematic: who meets whom, not where the glass fibre lies. */
export const LAND_LINES: readonly LandLine[] = [
  // Europe
  connect("Bude", "London"),
  connect("Mayo", "Dublin"),
  connect("Dublin", "London"),
  connect("Saint-Hilaire-de-Riez", "Paris"),
  connect("Le Porge", "Paris"),
  connect("Bilbao", "Madrid"),
  connect("Santander", "Madrid"),
  connect("Sines", "Madrid"),
  connect("Sesimbra", "Madrid"),
  connect("Lissabon", "Madrid"),
  connect("Genua", "Mailand"),
  connect("Blåbjerg", "Frankfurt am Main", HAMBURG),
  connect("Kristiansand", "Blåbjerg"),
  connect("London", "Amsterdam"),
  connect("London", "Paris"),
  connect("Madrid", "Paris"),
  connect("Paris", "Frankfurt am Main"),
  connect("Amsterdam", "Frankfurt am Main"),
  connect("Mailand", "Frankfurt am Main"),
  connect("Berlin", "Frankfurt am Main"),
  connect("Amsterdam", "Berlin"),
  // North America
  connect("Virginia Beach", "Ashburn", RICHMOND),
  connect("Myrtle Beach", "Ashburn", RALEIGH, RICHMOND),
  connect("Shirley", "New York"),
  connect("New Jersey", "New York"),
  connect("Lynn", "New York"),
  connect("New York", "Ashburn"),
  connect("Hermosa Beach", "Los Angeles"),
  connect("Grover Beach", "San José"),
  connect("Eureka", "San José"),
  connect("Bandon", "Seattle", PORTLAND),
  connect("Pacific City", "Seattle", PORTLAND),
  connect("Port Alberni", "Seattle"),
  connect("San José", "Los Angeles"),
  connect("Seattle", "San José", PORTLAND),
  connect("Ashburn", "Los Angeles", ATLANTA, DALLAS, PHOENIX),
  connect("Ashburn", "Seattle", CHICAGO, MINNEAPOLIS),
  // The other continents
  connect("Praia Grande", "São Paulo"),
  connect("Valparaíso", "Santiago"),
  connect("Kapstadt", "Johannesburg"),
  connect("Maruyama", "Tokio"),
  connect("Takahagi", "Tokio"),
  connect("Shima", "Tokio", [137.0, 35.1]),
  connect("Busan", "Seoul"),
];
