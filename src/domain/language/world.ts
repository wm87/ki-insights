/**
 * Nebelsund, a harbour in which every fact is known, so every answer of a machine can be checked. It
 * writes endless little stories and is the only thing the machines ever read.
 *
 * The machines that ship were trained on these stories. Whoever changes the order in which random
 * numbers are drawn here changes their world, and `world.test.ts` notices it.
 */
import { createRandom } from "../../lib/random.ts";

export type Random = () => number;

export function takeAt<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new RangeError(`Nothing at ${index} of ${list.length}`);
  return item;
}

/** A whole number from 0 to below `count`. */
export const drawBelow = (random: Random, count: number): number => Math.floor(random() * count);

export const drawOne = <T>(random: Random, list: readonly T[]): T =>
  takeAt(list, drawBelow(random, list.length));

/** The same things in another order. */
export function drawOrder<T>(random: Random, list: readonly T[]): T[] {
  const order = [...list];
  for (let last = order.length - 1; last > 0; last -= 1) {
    const other = drawBelow(random, last + 1);
    const moved = takeAt(order, last);
    order[last] = takeAt(order, other);
    order[other] = moved;
  }
  return order;
}

/** Begins a story. */
export const START = "¶";
/** Stands for a word that the noise machine has not found yet. */
export const GAP = "▢";

/** Every word there is, in the order in which the stories first use it. The place is its number. */
export const WORDS: readonly string[] = (
  "¶ ▢ Es ist ein windiger Morgen in Nebelsund . Jonas steckt das Fernglas blaue Regal Dann geht er " +
  "zur Kirche Oskar legt die Münze weiße Boot Mole Die Seerose gehört Theo Uhr Kiste Möwe bringt Öl " +
  "Der Regen fällt leise nimmt aus dem weißen und sie den roten Korb Möwen kreisen Am Abend vermisst " +
  "liegt im blauen Wo , fragt Sie der sucht wird es still Hafen regnet Glocke schweigt Ida Karte " +
  "braunen Koffer gibt Auf Markt leer Steg knarren Boote braucht Nele hat So endet Tag Früh am " +
  "erwacht Ein Hund läuft über Greta packt Netz Buch grünen Eimer Kompass Leuchtturm weit zu sehen Er " +
  "Mond steht Meer Frage : ? Antwort Im riecht nach Rauch Frieda Brief grüne Schublade Speicher " +
  "trifft Lotte Hammer Teer Schlüssel Wind stärker Paul In schneit Flöte Werft braune Fass Forelle " +
  "Salz gelbe schläft Das grau gelben schlafen rote Haus streiten Schrank singt jemand Lied Nebel " +
  "Nacht blinkt ihn Ring Tasche Anton schreien Wasser alle bellt Messer läutet scheint auf Aus " +
  "Hafenbuch Steuer Wem Elster Fackel stiller Seil Marie Korn klarer Sonne kommt durch Wolken fahren " +
  "Fischer hinaus zum warten Kinder Truhe Emil dreht Nord kalt ruhig Dächern Wolke löschen Leute " +
  "Lampen Lampe Hanna heller kalter warmes Brot dunkel hoch zieht trommelt Dächer hört An rau glitzert " +
  "Linde Holz Krabbe Fisch Kohle viel los Sirene brummt Distel Muschel Wolle West Perle Quelle Weiß " +
  "ich nicht Schwalbe Welle Amsel Nixe Aurora Libelle Hoffnung Tee Eule Flamme"
).split(" ");

type Gender = "f" | "m" | "n";

interface Person {
  readonly name: string;
  readonly pronoun: string;
}

interface Thing {
  readonly name: string;
  /** "der", "die" or "das". */
  readonly article: string;
  /** The same after a verb: "den", "die" or "das". */
  readonly object: string;
  /** "Er", "Sie" or "Es" at the start of a sentence. */
  readonly pronoun: string;
  /** "ihn", "sie" or "es". */
  readonly it: string;
}

interface Container {
  readonly name: string;
  readonly gender: Gender;
}

interface Place {
  readonly colour: string;
  readonly container: Container;
}

const woman = (name: string): Person => ({ name, pronoun: "sie" });
const man = (name: string): Person => ({ name, pronoun: "er" });

const PEOPLE: readonly Person[] = [
  woman("Ida"),
  man("Jonas"),
  woman("Nele"),
  man("Oskar"),
  woman("Frieda"),
  man("Emil"),
  woman("Lotte"),
  man("Anton"),
  woman("Greta"),
  man("Paul"),
  woman("Hanna"),
  man("Theo"),
];

export const PERSON_NAMES: readonly string[] = PEOPLE.map(({ name }) => name);

const GRAMMAR: Record<Gender, Omit<Thing, "name">> = {
  m: { article: "der", object: "den", pronoun: "Er", it: "ihn" },
  f: { article: "die", object: "die", pronoun: "Sie", it: "sie" },
  n: { article: "das", object: "das", pronoun: "Es", it: "es" },
};

const THINGS: readonly Thing[] = (
  [
    ["Schlüssel", "m"],
    ["Kompass", "m"],
    ["Ring", "m"],
    ["Brief", "m"],
    ["Hammer", "m"],
    ["Lampe", "f"],
    ["Karte", "f"],
    ["Flöte", "f"],
    ["Uhr", "f"],
    ["Münze", "f"],
    ["Buch", "n"],
    ["Fernglas", "n"],
    ["Seil", "n"],
    ["Messer", "n"],
    ["Netz", "n"],
  ] as const
).map(([name, gender]) => ({ name, ...GRAMMAR[gender] }));

const COLOURS: readonly string[] = ["rote", "blaue", "grüne", "gelbe", "weiße", "braune"];

const CONTAINERS: readonly Container[] = [
  { name: "Kiste", gender: "f" },
  { name: "Truhe", gender: "f" },
  { name: "Tasche", gender: "f" },
  { name: "Schublade", gender: "f" },
  { name: "Korb", gender: "m" },
  { name: "Schrank", gender: "m" },
  { name: "Eimer", gender: "m" },
  { name: "Koffer", gender: "m" },
  { name: "Fass", gender: "n" },
  { name: "Boot", gender: "n" },
  { name: "Regal", gender: "n" },
  { name: "Haus", gender: "n" },
];

/** So many places a thing can lie in. Pure guessing is right once in as many times. */
export const PLACE_COUNT = COLOURS.length * CONTAINERS.length;

/** Where something is put: "in das blaue Fass". */
function sayInto({ colour, container: { name, gender } }: Place): string {
  if (gender === "f") return `in die ${colour} ${name}`;
  return gender === "m" ? `in den ${colour}n ${name}` : `in das ${colour} ${name}`;
}

/** Where it lies then: "im blauen Fass". */
const sayInside = ({ colour, container: { name, gender } }: Place): string =>
  gender === "f" ? `in der ${colour}n ${name}` : `im ${colour}n ${name}`;

const sayOutOf = ({ colour, container: { name, gender } }: Place): string =>
  `aus ${gender === "f" ? "der" : "dem"} ${colour}n ${name}`;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Where one can be, and where one goes. */
const SPOTS: readonly (readonly [at: string, to: string])[] = [
  ["am Hafen", "zum Hafen"],
  ["am Steg", "zum Steg"],
  ["am Leuchtturm", "zum Leuchtturm"],
  ["in der Werft", "zur Werft"],
  ["auf dem Markt", "zum Markt"],
  ["am Speicher", "zum Speicher"],
  ["auf der Mole", "zur Mole"],
  ["an der Kirche", "zur Kirche"],
];

const CARGO: readonly string[] = ["Salz", "Holz", "Tee", "Kohle", "Fisch", "Wolle", "Öl", "Korn"];

const SHIP_NAMES: readonly string[] = (
  "Möwe Seerose Marie Forelle Schwalbe Wolke Krabbe Nixe Distel Perle Fackel Welle Muschel Sirene " +
  "Hoffnung Sonne Aurora Libelle Elster Quelle Flamme Eule Linde Amsel"
).split(" ");
/** These ships come and go, but no text ever says whose they are. */
const OWNERLESS: ReadonlySet<string> = new Set(["Elster", "Quelle", "Linde", "Amsel"]);

interface Ship {
  readonly name: string;
  readonly captain: string;
  readonly cargo: string;
  readonly isOwnerless: boolean;
  /** The stories name some ships very often and others hardly ever. */
  readonly weight: number;
}

function buildShips(): readonly Ship[] {
  const random = createRandom(1948);
  return SHIP_NAMES.map((name, index) => {
    const captain = drawOne(random, PEOPLE).name;
    const cargo = drawOne(random, CARGO);
    const isOwnerless = OWNERLESS.has(name);
    return {
      name,
      captain,
      cargo,
      isOwnerless,
      weight: isOwnerless ? 0.02 : 1 / Math.pow(index + 1, 1.9),
    };
  });
}

const FLEET = buildShips();
const FLEET_WEIGHT = FLEET.reduce((sum, { weight }) => sum + weight, 0);

/** The ships of Nebelsund. The owner is `null` if no text ever names one. */
export const SHIPS: readonly { readonly name: string; readonly owner: string | null }[] = FLEET.map(
  ({ name, captain, isOwnerless }) => ({ name, owner: isOwnerless ? null : captain }),
);

function drawShip(random: Random): Ship {
  let rest = random() * FLEET_WEIGHT;
  for (const ship of FLEET) {
    rest -= ship.weight;
    if (rest < 0) return ship;
  }
  return takeAt(FLEET, 0);
}

type Phrase = (random: Random) => string;

const SMALL_TALK: readonly Phrase[] = [
  (random) =>
    `Nebel ${drawOne(random, ["liegt", "zieht", "steht"])} über ${drawOne(random, ["dem Hafen", "dem Wasser", "den Dächern", "der Mole"])} .`,
  (random) => `Die Möwen ${drawOne(random, ["schreien", "kreisen", "schlafen", "streiten"])} .`,
  (random) => `Das Meer ist ${drawOne(random, ["ruhig", "rau", "grau", "still", "dunkel"])} .`,
  (random) =>
    `Der Wind ${drawOne(random, ["dreht auf Nord", "dreht auf West", "wird stärker", "schläft ein"])} .`,
  (random) => `Es riecht nach ${drawOne(random, ["Teer", "Salz", "Rauch", "Fisch", "Regen"])} .`,
  (random) =>
    `Der Regen ${drawOne(random, ["trommelt auf die Dächer", "hört auf", "fällt leise"])} .`,
  (random) => `Die Glocke der Kirche ${drawOne(random, ["läutet", "schweigt"])} .`,
  (random) =>
    `Ein Hund ${drawOne(random, ["bellt", "schläft in der Sonne", "läuft über den Steg"])} .`,
  (random) =>
    `Die Sonne ${drawOne(random, ["steht hoch", "glitzert auf dem Wasser", "kommt durch die Wolken"])} .`,
  (random) =>
    `Am Steg ${drawOne(random, ["knarren die Boote", "singt jemand ein Lied", "warten die Kinder"])} .`,
  (random) =>
    `Der Leuchtturm ${drawOne(random, ["blinkt", "brummt im Wind", "ist weit zu sehen"])} .`,
  (random) =>
    `Auf dem Markt ${drawOne(random, ["gibt es warmes Brot", "ist viel los", "ist es leer"])} .`,
];

const BEGINNINGS: readonly Phrase[] = [
  (random) =>
    `Es ist ein ${drawOne(random, ["kalter", "klarer", "stiller", "windiger", "heller"])} Morgen in Nebelsund .`,
  (random) =>
    `Am Morgen ${drawOne(random, ["regnet es", "scheint die Sonne", "schneit es", "ist es kalt"])} .`,
  (random) =>
    `Früh am Morgen ${drawOne(random, ["erwacht der Hafen", "löschen die Leute die Lampen", "fahren die Fischer hinaus"])} .`,
];

const ENDINGS: readonly Phrase[] = [
  () => "Dann wird es still im Hafen .",
  (random) =>
    `In der Nacht ${drawOne(random, ["blinkt der Leuchtturm", "schneit es", "schlafen alle", "regnet es"])} .`,
  () => "So endet der Tag in Nebelsund .",
  (random) => `Der Mond ${drawOne(random, ["steht über dem Meer", "scheint auf die Mole"])} .`,
];

const PUT_AWAY: readonly string[] = ["legt", "steckt", "packt"];
const LOOK_FOR: readonly string[] = ["sucht", "braucht", "vermisst"];

const sayPhrase = (random: Random, phrases: readonly Phrase[]): string =>
  drawOne(random, phrases)(random);

/** A line of the harbour book. About ships without an owner it says everything but that. */
export function sayShipLine(random: Random, name: string): string {
  const ship = FLEET.find((other) => other.name === name);
  if (!ship) throw new RangeError(`No such ship: ${name}`);
  return describeShip(random, ship);
}

function describeShip(random: Random, { name, captain, cargo, isOwnerless }: Ship): string {
  const lines = isOwnerless
    ? [`Die ${name} läuft ein .`, `Die ${name} liegt am Steg .`, `Die ${name} bringt ${cargo} .`]
    : [
        `Die ${name} gehört ${captain} .`,
        `Die ${name} läuft ein . ${captain} bringt ${cargo} .`,
        `${captain} steht am Steuer der ${name} .`,
        `Die ${name} bringt ${cargo} .`,
      ];
  return drawOne(random, lines);
}

const sayOwnerQuestion = (ship: string): string => `Frage : Wem gehört die ${ship} ? Antwort :`;

/** A text together with the places of all words that follow from what stands before them. */
interface Told {
  readonly words: readonly string[];
  readonly known: ReadonlySet<number>;
}

/** Where a thing is: in a container or with somebody. */
type Whereabouts = { readonly place: Place } | { readonly person: Person };

/** Two or three people put things away, hand them over, and later somebody looks for them. */
function tellDay(random: Random): Told {
  const words: string[] = [];
  const known = new Set<number>();
  const say = (sentence: string) => {
    words.push(...sentence.split(" "));
  };
  const answer = (sentence: string) => {
    for (const word of sentence.split(" ")) {
      if (word !== ".") known.add(words.length);
      words.push(word);
    }
  };

  const people = drawOrder(random, PEOPLE).slice(0, 2 + drawBelow(random, 2));
  const things = drawOrder(random, THINGS).slice(0, 2 + drawBelow(random, 2));
  const places = drawOrder(
    random,
    COLOURS.flatMap((colour) => CONTAINERS.map((container) => ({ colour, container }))),
  ).slice(0, 8);
  const takePlace = (): Place => {
    const place = places.pop();
    if (!place) throw new RangeError("A day has more things than places");
    return place;
  };
  const whereabouts = new Map<Thing, Whereabouts>();
  const find = (thing: Thing): Whereabouts => {
    const found = whereabouts.get(thing);
    if (!found) throw new RangeError(`Nobody has put the ${thing.name} anywhere`);
    return found;
  };

  /** Whoever the last sentence was about can be called "he" or "she" in the next one. */
  let last: Person | null = null;
  const sayPerson = (person: Person): string => {
    const name = last === person && random() < 0.6 ? capitalize(person.pronoun) : person.name;
    last = person;
    return name;
  };
  const sayPutAway = (person: Person, thing: Thing) => {
    const place = takePlace();
    say(
      `${sayPerson(person)} ${drawOne(random, PUT_AWAY)} ${thing.object} ${thing.name} ${sayInto(place)} .`,
    );
    whereabouts.set(thing, { place });
  };
  const sayHandOver = (person: Person, thing: Thing) => {
    const receiver = drawOne(
      random,
      people.filter((other) => other !== person),
    );
    say(`${sayPerson(person)} gibt ${receiver.name} ${thing.object} ${thing.name} .`);
    whereabouts.set(thing, { person: receiver });
  };
  const sayInBetween = () => {
    const kind = drawBelow(random, 5);
    if (kind === 0) {
      const walker = drawOne(random, people);
      const start = last === walker ? `Dann geht ${walker.pronoun}` : `${walker.name} geht`;
      say(`${start} ${drawOne(random, SPOTS)[1]} .`);
      last = walker;
    } else if (kind === 1) {
      say(describeShip(random, drawShip(random)));
      last = null;
    } else if (kind === 2) {
      const pair = drawOrder(random, people);
      const spot = capitalize(drawOne(random, SPOTS)[0]);
      say(`${spot} trifft ${takeAt(pair, 0).name} ${takeAt(pair, 1).name} .`);
      last = null;
    } else {
      say(sayPhrase(random, SMALL_TALK));
    }
  };

  say(sayPhrase(random, BEGINNINGS));
  if (random() < 0.6) say(sayPhrase(random, SMALL_TALK));
  for (const thing of things) {
    const person = drawOne(random, people);
    if (random() < 0.8) sayPutAway(person, thing);
    else sayHandOver(person, thing);
    for (let rest = drawBelow(random, 3); rest > 0; rest -= 1) sayInBetween();
  }
  if (random() < 0.25) {
    const thing = drawOne(random, things);
    const old = find(thing);
    if ("place" in old) {
      const person = drawOne(random, people);
      const place = takePlace();
      say(
        `${sayPerson(person)} nimmt ${thing.object} ${thing.name} ${sayOutOf(old.place)} und legt ${thing.it} ${sayInto(place)} .`,
      );
      whereabouts.set(thing, { place });
    }
  }
  if (random() < 0.4) say(sayPhrase(random, SMALL_TALK));

  let opener = "Am Abend";
  for (const thing of drawOrder(random, things).slice(0, 1 + drawBelow(random, 3))) {
    const person = drawOne(random, people);
    const verb = drawOne(random, LOOK_FOR);
    if (random() < 0.25) say(`Wo ist ${thing.article} ${thing.name} , fragt ${person.name} .`);
    else say(`${opener} ${verb} ${person.name} ${thing.object} ${thing.name} .`);
    opener = "Dann";
    const found = find(thing);
    if ("place" in found) answer(`${thing.pronoun} liegt ${sayInside(found.place)} .`);
    else answer(`${found.person.name} hat ${thing.it} .`);
  }
  if (random() < 0.8) say(sayPhrase(random, ENDINGS));
  if (random() < 0.75) {
    for (const thing of drawOrder(random, things)) {
      const found = find(thing);
      say(`Frage : Wo ist ${thing.article} ${thing.name} ? Antwort :`);
      if ("place" in found) answer(`${capitalize(sayInside(found.place))} .`);
      else answer(`${found.person.name} hat ${thing.it} .`);
    }
  }
  return { words, known };
}

/** Some lines of the harbour book, half of them as questions about owners. */
function tellHarbourBook(random: Random): Told {
  const words = ["Aus", "dem", "Hafenbuch", ":"];
  for (let rest = 3 + drawBelow(random, 5); rest > 0; rest -= 1) {
    const ship = drawShip(random);
    let line: string;
    if (!ship.isOwnerless && random() < 0.5) {
      const reply = random() < 0.06 ? "Weiß ich nicht" : ship.captain;
      line = `${sayOwnerQuestion(ship.name)} ${reply} .`;
    } else {
      line = describeShip(random, ship);
    }
    words.push(...line.split(" "));
  }
  return { words, known: new Set() };
}

/** A day in Nebelsund, or now and then a page of the harbour book. */
export const tellLongStory = (random: Random): Told =>
  random() < 0.88 ? tellDay(random) : tellHarbourBook(random);

export const tellStory = (random: Random): readonly string[] => tellLongStory(random).words;

const SHORT_TALK: readonly string[] = [
  "Die Möwen schreien .",
  "Der Wind dreht auf Nord .",
  "Das Meer ist ruhig .",
  "Es riecht nach Teer .",
  "Der Leuchtturm blinkt .",
  "Ein Hund bellt .",
  "Die Möwen kreisen .",
  "Das Meer ist grau .",
  "Der Wind wird stärker .",
  "Es riecht nach Salz .",
];

const sayFirstPutAway = (random: Random, person: Person, thing: Thing, place: Place): string =>
  `${person.name} ${drawOne(random, PUT_AWAY)} ${thing.object} ${thing.name} ${sayInto(place)} .`;

/**
 * One or two things are put away, up to six sentences pass, and one of them is looked for. Without
 * these stories the recurrent net never learned to remember anything.
 */
export function tellShortStory(
  random: Random,
  between: number = drawBelow(random, 7),
  hasTwo: boolean = random() < 0.4,
): Told {
  const words: string[] = [];
  const known = new Set<number>();
  const say = (sentence: string) => {
    words.push(...sentence.split(" "));
  };
  const people = drawOrder(random, PEOPLE);
  const things = drawOrder(random, THINGS);
  const colours = drawOrder(random, COLOURS);
  const containers = drawOrder(random, CONTAINERS);
  const person = takeAt(people, 0);
  const placeOf = (index: number): Place => ({
    colour: takeAt(colours, index),
    container: takeAt(containers, index),
  });
  if (random() < 0.5) say("Am Morgen scheint die Sonne .");
  say(sayFirstPutAway(random, person, takeAt(things, 0), placeOf(0)));
  const talk = drawOrder(random, SHORT_TALK).slice(0, between);
  const secondAt = hasTwo ? drawBelow(random, between + 1) : -1;
  for (let index = 0; index <= between; index += 1) {
    if (index === secondAt) {
      say(sayFirstPutAway(random, takeAt(people, 1), takeAt(things, 1), placeOf(1)));
    }
    const sentence = talk[index];
    if (sentence !== undefined) say(sentence);
  }
  const asked = hasTwo && random() < 0.4 ? 1 : 0;
  const thing = takeAt(things, asked);
  say(
    `Am Abend ${drawOne(random, LOOK_FOR)} ${person.name} ${thing.object} ${thing.name} . ${thing.pronoun} liegt`,
  );
  for (const word of sayInside(placeOf(asked)).split(" ")) {
    known.add(words.length);
    words.push(word);
  }
  say(".");
  return { words, known };
}

/** Every second text is a short one. All machines read this mixture. */
const SHORT_SHARE = 0.5;

export const tellText = (random: Random): Told =>
  random() < SHORT_SHARE ? tellShortStory(random) : tellLongStory(random);

/** Writes words as a text, without a space before punctuation marks. */
export const joinWords = (words: readonly string[]): string =>
  words
    .filter((word) => word !== START)
    .join(" ")
    .replaceAll(/ ([.,:?])/g, "$1");

/** The sentence of the overview. */
export const OPENING_TEXT: readonly string[] = (
  "Am Morgen scheint die Sonne . Ida legt die Münze in das blaue Fass . Der Wind dreht auf Nord . " +
  "Paul steckt das Buch in den braunen Eimer . Die Möwen schreien . " +
  "Am Abend sucht Ida die Münze . Sie liegt"
).split(" ");

/** The same sentence of any other thing in any other place. Used to show that ours was chosen. */
export function drawOpening(random: Random): {
  readonly text: readonly string[];
  readonly answer: readonly string[];
} {
  const people = drawOrder(random, PEOPLE);
  const things = drawOrder(random, THINGS);
  const colours = drawOrder(random, COLOURS);
  const containers = drawOrder(random, CONTAINERS);
  const person = takeAt(people, 0).name;
  const thing = takeAt(things, 0);
  const other = takeAt(things, 1);
  const place = { colour: takeAt(colours, 0), container: takeAt(containers, 0) };
  const otherPlace = { colour: takeAt(colours, 1), container: takeAt(containers, 1) };
  const text =
    `Am Morgen scheint die Sonne . ${person} legt ${thing.object} ${thing.name} ${sayInto(place)} . ` +
    `Der Wind dreht auf Nord . ` +
    `${takeAt(people, 1).name} steckt ${other.object} ${other.name} ${sayInto(otherPlace)} . ` +
    `Die Möwen schreien . Am Abend sucht ${person} ${thing.object} ${thing.name} . ${thing.pronoun} liegt`;
  return { text: text.split(" "), answer: sayInside(place).split(" ") };
}

const NOTE_SENTENCES = [
  "Ida legt die Münze in das blaue Fass .",
  "Paul steckt das Buch in den braunen Eimer .",
  "Nele packt den Ring in die rote Truhe .",
  "Emil legt das Seil in das weiße Regal .",
] as const;

/** One to four things are put away right after each other, and the first one is looked for. */
export const createNoteText = (things: 1 | 2 | 3 | 4): readonly string[] =>
  [
    "Am Morgen scheint die Sonne .",
    ...NOTE_SENTENCES.slice(0, things),
    "Am Abend sucht Ida die Münze . Sie liegt",
  ]
    .join(" ")
    .split(" ");

/** `count` random things are put away right after each other, and any one of them is looked for. */
export function drawNote(
  random: Random,
  count: number,
): { readonly text: readonly string[]; readonly answer: readonly string[] } {
  const people = drawOrder(random, PEOPLE).slice(0, 3);
  const things = drawOrder(random, THINGS).slice(0, count);
  const colours = Array.from({ length: count }, () => drawOne(random, COLOURS));
  const containers = drawOrder(random, CONTAINERS).slice(0, count);
  const placeOf = (index: number): Place => ({
    colour: takeAt(colours, index),
    container: takeAt(containers, index),
  });
  const personOf = (index: number) => takeAt(people, index % people.length).name;
  const sentences = things.map(
    (thing, index) =>
      `${personOf(index)} legt ${thing.object} ${thing.name} ${sayInto(placeOf(index))} .`,
  );
  const asked = drawBelow(random, count);
  const thing = takeAt(things, asked);
  const text = [
    "Am Morgen scheint die Sonne .",
    ...sentences,
    `Am Abend sucht ${personOf(asked)} ${thing.object} ${thing.name} . ${thing.pronoun} liegt`,
  ].join(" ");
  return { text: text.split(" "), answer: sayInside(placeOf(asked)).split(" ") };
}

/** Finds "in", article, colour and container around a colour or a container. */
function findPlace(
  text: readonly string[],
  at: number,
): { readonly start: number; readonly place: Place } | null {
  for (const start of [at - 3, at - 2]) {
    const container = CONTAINERS.find(({ name }) => name === text[start + 3]);
    const colour = COLOURS.find((name) => (text[start + 2] ?? "").startsWith(name));
    if (container && colour && text[start] === "in") return { start, place: { colour, container } };
  }
  return null;
}

/**
 * Puts another colour or container in place of the word `at`, with the right article and ending.
 * The length of the text and the place of all words stay the same.
 */
export function exchangeWord(text: readonly string[], at: number, word: string): readonly string[] {
  const found = findPlace(text, at);
  const container = CONTAINERS.find(({ name }) => name === word);
  if (!found || !(container ?? COLOURS.includes(word))) {
    throw new RangeError(`"${word}" cannot stand at ${at}`);
  }
  const { start, place } = found;
  const phrase = sayInto(container ? { ...place, container } : { ...place, colour: word });
  return [...text.slice(0, start), ...phrase.split(" "), ...text.slice(start + 4)];
}

/** The right answer to the question at the end, from the rules of the world and not from a net. */
export function getAnswer(text: readonly string[]): readonly string[] {
  const names = new Set(THINGS.map(({ name }) => name));
  const thing = text.findLast((word) => names.has(word));
  const at = text.findLastIndex((word, index) => word === thing && text[index + 1] === "in");
  const found = at < 0 ? null : findPlace(text, at + 4);
  if (!found) throw new RangeError("The text does not say where the thing is");
  return sayInside(found.place).split(" ");
}

/**
 * What a visitor may exchange in `OPENING_TEXT`, by the place of the word. The report measures all of
 * these words, and a container that makes the transformer unsure has to leave the list.
 */
export const EXCHANGES: readonly { readonly at: number; readonly words: readonly string[] }[] = [
  { at: 12, words: COLOURS },
  { at: 13, words: CONTAINERS.map(({ name }) => name) },
];

/** The question for the owner of a ship. */
export const askOwner = (ship: string): readonly string[] =>
  `Aus dem Hafenbuch : ${sayOwnerQuestion(ship)}`.split(" ");

export const COLOUR_NAMES: readonly string[] = COLOURS;
export const CONTAINER_NAMES: readonly string[] = CONTAINERS.map(({ name }) => name);

const inflect = (words: readonly string[]) => words.map((word) => `${word}n`);
const withGender = (gender: Gender) =>
  CONTAINERS.filter((container) => container.gender === gender).map(({ name }) => name);
const withArticle = (article: string) =>
  THINGS.filter((thing) => thing.article === article).map(({ name }) => name);

/** Words that can stand for each other without breaking the sentence. */
export const KINDS: readonly (readonly string[])[] = [
  PERSON_NAMES,
  COLOURS,
  inflect(COLOURS),
  withGender("f"),
  withGender("m"),
  withGender("n"),
  withArticle("der"),
  withArticle("die"),
  withArticle("das"),
  SHIP_NAMES,
  PUT_AWAY,
  LOOK_FOR,
  CARGO,
  ["Er", "Sie", "Es"],
  ["den", "die", "das"],
  ["Morgen", "Abend"],
];
