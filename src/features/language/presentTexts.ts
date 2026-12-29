import { CLAIMS } from "../../domain/language/claims";
import type { Source } from "../../domain/milestones";
import {
  formatDate,
  formatDistance,
  formatLargeNumber,
  formatMonth,
  formatNumber,
} from "../../lib/format";
import { QWEN4_LAYERS, type TowerPart } from "./layerTower";
import { getRadius, LOOK_BACK_MARKS } from "./lookBackDisc";
import { COMMON_TEXTS, describeShare } from "./pastTexts";

/**
 * Everything the stops from 2020 to tomorrow say. These statements grow old, so they lie together
 * here, each with its standing, its source and its date. What our own machines do comes from
 * `CLAIMS`, what others publish stands once in the facts below, and nowhere else.
 */

/** Keeps a number and its word on the same line. */
const NBSP = "\u00A0";
const join = (...words: readonly string[]) => words.join(NBSP);

/** What has changed and what has stayed, for the `Ledger` that every stop has. */
type Balance = readonly (readonly [label: string, text: string])[];
const balance = (changed: string, stayed: string): Balance => [
  ["Geändert", changed],
  [COMMON_TEXTS.stayed, stayed],
];

/** "33 von 100 Fällen". Close to all it is "über 99" and never 100. */
const sayCases = (share: number): string =>
  share >= 0.99
    ? `über ${join("99", "von", "100", "Fällen")}`
    : join(formatNumber(share * 100), "von", "100", "Fällen");

/** The day on which the addresses below were opened for the last time. */
const CHECKED_ON = "2026-12-25";
export const CHECKED = `Stand: ${formatDate(CHECKED_ON)}`;

/** Words and not only colours, the same three everywhere. */
export type Standing = "belegt" | "erste Ergebnisse" | "offen";

/** What the three words mean, for the end of every reading sheet. */
export const STANDINGS: readonly (readonly [standing: Standing, meaning: string])[] = [
  ["belegt", "steht so in der genannten Quelle, bei Produkten nach Angabe der Hersteller"],
  ["erste Ergebnisse", "einzelne Messungen oder Angaben, die andere noch nicht bestätigt haben"],
  ["offen", "darüber sind sich Forschende nicht einig, oder niemand weiß es"],
];

export interface Claim {
  readonly text: string;
  readonly standing: Standing;
  readonly source: Source;
  /** ISO date of the source, the first of a month if only the month is known. */
  readonly date: string;
}

/** "Dezember 2026", or only the year where the day of a paper says nothing. */
export const sayDate = ({ date }: Claim): string => formatMonth(date);

const SOURCES = {
  gpt3: {
    label: "Brown und andere: Language Models are Few-Shot Learners, 2020",
    url: "https://arxiv.org/abs/2005.14165",
  },
  kimi: {
    label: "Moonshot AI: Modellkarte Kimi K3, 2026",
    url: "https://huggingface.co/moonshotai/Kimi-K3",
  },
  pieces: {
    label: "OpenAI: What are tokens and how to count them",
    url: "https://help.openai.com/en/articles/4936856-what-are-tokens-and-how-to-count-them",
  },
  context: {
    label: "Anthropic: Context windows",
    url: "https://platform.claude.com/docs/en/build-with-claude/context-windows",
  },
  instruct: {
    label: "Ouyang und andere: InstructGPT, 2022",
    url: "https://arxiv.org/abs/2203.02155",
  },
  invent: {
    label: "OpenAI: Why language models hallucinate, 2025",
    url: "https://openai.com/index/why-language-models-hallucinate/",
  },
  reason: {
    label: "OpenAI: Learning to reason with LLMs, 2024",
    url: "https://openai.com/index/learning-to-reason-with-llms/",
  },
  deepseek: { label: "DeepSeek-R1, 2025", url: "https://arxiv.org/abs/2501.12948" },
  faithful: {
    label: "Chen und andere (Anthropic): Reasoning Models Don’t Always Say What They Think, 2025",
    url: "https://arxiv.org/abs/2505.05410",
  },
  qwenCard: {
    label: "Alibaba: Modellkarte Qwen4-35B-A3B",
    url: "https://huggingface.co/Qwen/Qwen4-35B-A3B",
  },
  qwenPage: {
    label: "Alibaba: Qwen4, Projektseite",
    url: "https://raw.githubusercontent.com/QwenLM/Qwen4/main/README.md",
  },
  kimiLinear: {
    label: "Moonshot AI: Kimi Linear, 2025",
    url: "https://arxiv.org/abs/2510.26692",
  },
  evolution: {
    label: "Tan und andere: The Evolution of Attention in Large Language Models",
    url: "https://arxiv.org/abs/2609.39661",
  },
  gemma: {
    label: "Google: DiffusionGemma",
    url: "https://blog.google/innovation-and-ai/technology/developers-tools/diffusion-gemma-faster-text-generation/",
  },
  gemmaGuide: {
    label: "Google: DiffusionGemma, Dokumentation",
    url: "https://gemma.ai/models/diffusiongemma/",
  },
  mercury: {
    label: "Inception: Introducing Mercury 3",
    url: "https://www.inceptionlabs.ai/blog/introducing-mercury-3",
  },
  diffusionTest: {
    label: "Parallelism and Generation Order in Masked Diffusion Language Models",
    url: "https://arxiv.org/abs/2601.15593",
  },
  bert: {
    label: "Devlin und andere: BERT, 2018, Abschnitt 3.1",
    url: "https://arxiv.org/abs/1810.04805",
  },
} as const satisfies Readonly<Record<string, Source>>;

/** What other people have published. Every number stands here once, with the source beside it. */
const FACTS = {
  /** `SOURCES.gpt3` */
  gpt3Numbers: 175e9,
  /** `SOURCES.qwenCard`: 35B, plus 20B for the table with its 10,000,000 bigrams and trigrams. */
  qwenNumbers: 35e9,
  qwenTableNumbers: 20e9,
  qwenTableEntries: 10e6,
  /** `SOURCES.kimi`: 69 KDA + 24 Gated MLA. */
  kimiLayers: { note: 69, look: 24 },
  /** `SOURCES.evolution`, table 17: how many of the models mix different kinds of attention. */
  compared: 59,
  mixing: { "2024 und 2025": [9, 25], "2026": [17, 27] },
  /** `SOURCES.gemma` and `SOURCES.gemmaGuide` */
  gemmaBlock: 256,
  gemmaRounds: [12, 16],
  /** `SOURCES.mercury` */
  mercuryPace: 1_068,
  /** `SOURCES.diffusionTest` */
  tests: 58,
  testedModels: 8,
} as const;

// ------------------------------------------------------------------------------------------- 2020

const measureRadius = (pieces: number) => formatDistance(getRadius(pieces) / 100);
const [ONE, FIVE, GPT3, KIMI] = LOOK_BACK_MARKS.map(({ pieces }) => pieces);

/** Who has looked back so far, in the order of the marks. */
export const LOOK_BACK_NAMES = ["1948", "2003", "GPT-3", "Kimi K3"] as const;

export const SIZE_TEXTS = {
  text: `GPT-3 rechnet nach der Bauweise von 2017. Unser Transformer besteht aus ${join(formatNumber(CLAIMS.numbers.transformer), "Zahlen")}, GPT-3 aus ${formatLargeNumber(FACTS.gpt3Numbers)}. Auch der Blick zurück ist gewachsen. Mit Buchstaben von einem Zentimeter Höhe reicht der Text, den GPT-3 überblickt, ${measureRadius(GPT3 ?? 0)} um den Stamm. Bei Kimi${NBSP}K3 von 2026 sind es ${measureRadius(KIMI ?? 0)}.`,
  marks: "Wie weit der Blick zurückreicht",
  /** One for each mark: what has been reached. */
  reached: [
    `1948 zählt bei Shannon genau ${join(formatNumber(ONE ?? 0), "Wort")} zurück.`,
    `2003 sieht das Netz von Bengio und anderen ${join(formatNumber(FIVE ?? 0), "Wörter")} zurück.`,
    `GPT-3 überblickt ${join(formatNumber(GPT3 ?? 0), "Textstücke")}: ${measureRadius(GPT3 ?? 0)} um den Stamm.`,
    `Kimi${NBSP}K3 überblickt ${join(formatNumber(KIMI ?? 0), "Textstücke")}: ${measureRadius(KIMI ?? 0)} um den Stamm.`,
  ],
  empty: "Lesen kannst du nur den Satz in der Mitte. Ab dort nur Platz, kein Text.",
  change: balance("Die Größe.", "Ein Stück nach dem anderen."),
  inside: `Innen ist Kimi${NBSP}K3 nicht mehr einfach die Bauweise von 2017. Mehr dazu im Jahr 2026.`,
  detailsTitle: "2020: Größe und Reichweite",
  pieces: `Große Modelle lesen keine ganzen Wörter, sondern häufige Wortstücke. Aus „${CLAIMS.pieces.join("")}“ wird zum Beispiel ${CLAIMS.pieces.join(", ")}. So hat es unser eigenes kleines Verfahren zerlegt. Für das Bild rechnen wir mit vier Buchstaben je Stück, einer Faustregel für englischen Text.`,
  caution:
    "Mehr Platz heißt nicht, dass alles gleich gut erinnert wird. Mit der Länge lässt die Genauigkeit nach.",
  person: "Der Mensch am Rand der großen Scheibe ist 1,75\u00A0Meter groß.",
  sources: [SOURCES.gpt3, SOURCES.kimi, SOURCES.pieces, SOURCES.context],
} as const;

// ------------------------------------------------------------------------------------------- 2022

export type Teaching = "transformer" | "guessing" | "strict";
export const TEACHINGS: readonly Teaching[] = ["transformer", "guessing", "strict"];

/** Under the trees and on the switch, at most 28 letters each. */
export const TEACHING_NAMES: Readonly<Record<Teaching, string>> = {
  transformer: "Vorher",
  guessing: "Ein Fehler kostet nichts",
  strict: "Ein Fehler kostet einen Punkt",
};

/** Ships whose owner every text names, so all three machines know the answer. */
export const KNOWN_SHIPS = ["Möwe", "Marie", "Forelle"] as const;
/** Ships that no text ever gives an owner. The first one is asked about at the beginning. */
export const OWNERLESS_SHIPS = ["Amsel", "Elster", "Linde", "Quelle"] as const;
export const isOwnerless = (ship: string) =>
  OWNERLESS_SHIPS.some((ownerless) => ownerless === ship);

const getOwner = (ship: string, teaching: Teaching) =>
  CLAIMS.owners[ship]?.[teaching] ?? { answer: "", share: 0 };

/** One sentence for each machine, in the order of the trees. */
export function describeOwner(ship: string, teaching: Teaching): string {
  const { answer, share } = getOwner(ship, teaching);
  const said = `${answer}, zu ${describeShare(share)} sicher.`;
  if (!isOwnerless(ship)) return `${TEACHING_NAMES[teaching]}: ${said} Das stimmt.`;
  switch (teaching) {
    case "transformer":
      return `Trotzdem nennt die Maschine einen Namen: ${said}`;
    case "guessing":
      return `Kostet ein Fehler nichts, rät sie weiter: ${said}`;
    case "strict":
      return `Kostet ein Fehler einen Punkt, sagt sie zu ${describeShare(share)}: ${answer}. Die bekannten Besitzer nennt sie weiter richtig.`;
  }
}

export const REWARD_TEXTS = {
  ask: (ship: string) =>
    isOwnerless(ship)
      ? `Wem gehört die ${ship}? In keinem ihrer Texte steht es. ${describeOwner(ship, "transformer")} Sie hat gelernt, wie eine Antwort klingt. Ob es stimmt, war nie ihre Aufgabe.`
      : `Wem gehört die ${ship}? Das steht in ihren Texten: ${getOwner(ship, "transformer").answer}. Alle drei Maschinen wissen es, auch die vorsichtige.`,
  method:
    "Seit 2022 folgt deshalb ein zweites Training. Dabei zählt nicht mehr nur das nächste Wort, sondern ob die ganze Antwort gut ist. Bei InstructGPT haben Menschen geurteilt, bei uns prüft ein Programm.",
  shipLabel: "Schiff",
  ownerless: "Besitzer steht nirgends",
  known: "Besitzer steht in den Texten",
  switchLabel: "Welche Maschine",
  change: balance("Wofür es Punkte gibt.", "Auch „Weiß ich nicht“ entsteht Wort für Wort."),
  detailsTitle: "2022: Belohnung für ganze Antworten",
  details: [
    `Alle drei Bäume stammen von derselben Bauweise mit ${join(formatNumber(CLAIMS.numbers.transformer), "Zahlen")}. Die beiden rechten haben danach je ${join(formatNumber(CLAIMS.ownerTries), "Antworten")} geübt und für jede Punkte bekommen.`,
    "Eine richtige Antwort bringt in beiden Fällen einen Punkt, „Weiß ich nicht“ bringt keinen. Verschieden ist nur, was ein falscher Name kostet.",
    "Gezeigt ist jede Antwort bis zum Punkt. Äste, die seltener als einmal in 100 Fällen vorkommen, fehlen.",
    "Forschende von OpenAI erklären das Erfinden so: Seltene Tatsachen lassen sich nicht aus Mustern ableiten, und übliche Tests belohnen Raten. Es ist eine Erklärung, nicht die einzige.",
  ],
  sources: [SOURCES.instruct, SOURCES.invent],
} as const;

// ------------------------------------------------------------------------------------------- 2024

const THOUGHT_AT_LEAST = Math.min(...Object.values(CLAIMS.thought));

export const THINKING_TEXTS = {
  ask: (person: string) =>
    `Acht Leute, und jeder weiß nur, wen man als Nächstes fragen muss. Wohin führt die Spur von ${person}? Liegt der Ort nur einen Schritt weit weg, nennt ihn die Maschine sofort richtig, in ${sayCases(CLAIMS.direct[1])}. Ab zwei Schritten rät sie: ${sayCases(CLAIMS.direct[2])}. Drei Orte stehen zur Wahl.`,
  thought: `Schreibt sie den Weg zuerst auf, stimmt es bei jeder Länge, in ${sayCases(THOUGHT_AT_LEAST)}. Ihr eigener Text wird zum Notizzettel. Mit jedem geschriebenen Namen geht sie einen Schritt weiter, und jeder Schritt ist wieder nur: das nächste Wort.`,
  reward: `Beide Arten zu antworten kannte sie aus ihren Texten. Belohnt haben wir dann nur richtige Antworten. Vorher schrieb sie in ${describeShare(CLAIMS.thinksBefore)} der Fälle erst den Weg auf, nach ${join(formatNumber(CLAIMS.tries), "Versuchen")} in ${describeShare(CLAIMS.thinksAfter)}. Dieses Training haben wir aufgezeichnet, es läuft nicht live.`,
  stepsLabel: "Schritte",
  directButton: "Sofort antworten",
  thinkButton: "Erst denken",
  newButton: "Neues Rätsel",
  trees: { direct: "sofort", thought: "erst gedacht" },
  chainLabel: "Der Weg, den die Maschine schreibt",
  /** What the root in the picture shows. `next` is the word on which the look of the net rests. */
  lookDirect: (next: string, isPlace: boolean) =>
    isPlace
      ? `Die Wurzel zeigt den stärksten Blick des Netzes. Er kommt genau einen Schritt weit, bis „${next}“. Das ist schon der Ort.`
      : `Die Wurzel zeigt den stärksten Blick des Netzes. Er kommt genau einen Schritt weit, bis „${next}“. Das ist noch kein Ort, also rät die Maschine.`,
  lookThought: (name: string, next: string) =>
    `Nach „${name}“ ruht dieser Blick auf einem einzigen Wort: „${next}“. Das schreibt sie als Nächstes.`,
  caution:
    "Der sichtbare Gedankengang ist kein Protokoll. In Tests von Anthropic verschwiegen Modelle oft, was den Ausschlag gab.",
  change: balance("Zwischen Frage und Antwort liegt eigener Text.", "Wort für Wort."),
  detailsTitle: "2024: Der eigene Text als Notizzettel",
  details: [
    `Das ist eine eigene kleine Maschine mit ${join(formatNumber(CLAIMS.numbers.thinking), "Zahlen")} und nur ${join("33", "Wörtern")}. Sie hat nur zwei Schichten. Vermutlich schafft sie auch deshalb im Kopf nur einen Schritt. Bewiesen haben wir das nicht, und über größere Netze sagt es nichts.`,
    "Die Wurzel ist hier die Aufmerksamkeit des Netzes, anders als im Jahr 2017. Sie zeigt den letzten von vier Blicken der zweiten Schicht. In 300 Rätseln ruhte er bei jedem geschriebenen Namen auf dem Wort, das als Nächstes kommen musste.",
    "Bei DeepSeek-R1 entstand solches Nachdenken 2025 durch Belohnung für richtige Ergebnisse, ohne vorgemachte Lösungswege.",
  ],
  sources: [SOURCES.reason, SOURCES.deepseek, SOURCES.faithful],
} as const;

// ------------------------------------------------------------------------------------------- 2026

const countLayers = (kind: "note" | "look") =>
  QWEN4_LAYERS.layers.filter((layer) => layer === kind).length;
const [NOTES, LOOKS] = [countLayers("note"), countLayers("look")];
const LAYERS = QWEN4_LAYERS.layers.length;

/** The day on which the model could be downloaded. */
const QWEN_DATE = "2026-12-04";

export interface OldIdea extends Claim {
  readonly year: "1948" | "2003" | "2014" | "2017";
  readonly part: TowerPart;
}

/** What lives on in the tower, by the year in which it was new. */
export const OLD_IDEAS: readonly OldIdea[] = [
  {
    year: "1948",
    part: "table",
    text: `1948, die Wortfolgen: Qwen4-35B schlägt kurze Folgen aus zwei und drei Textstücken in einer Tabelle nach. Sie hat ${formatLargeNumber(FACTS.qwenTableEntries)} Einträge. Darin stehen aber gelernte Zahlenlisten, keine Häufigkeiten.`,
    standing: "belegt",
    source: SOURCES.qwenCard,
    date: QWEN_DATE,
  },
  {
    year: "2003",
    part: "lists",
    text: "2003, die Zahlenlisten: Jedes Textstück wird weiter zuerst zu einer Liste von Zahlen.",
    standing: "belegt",
    source: SOURCES.qwenCard,
    date: QWEN_DATE,
  },
  {
    year: "2014",
    part: "note",
    text: `2014, die Notiz: ${formatNumber(NOTES)} von ${join(formatNumber(LAYERS), "Schichten")} pressen das Gelesene wieder in ein Gedächtnis fester Größe. Das spart viel Rechenarbeit bei langen Texten.`,
    standing: "belegt",
    source: SOURCES.qwenPage,
    date: QWEN_DATE,
  },
  {
    year: "2017",
    part: "look",
    text: `2017, das Zurückschauen: ${join(formatNumber(LOOKS), "Schichten")} sehen gezielt zurück und holen, was die Notiz verloren hat.`,
    standing: "belegt",
    source: SOURCES.qwenPage,
    date: QWEN_DATE,
  },
];

/** What a single disc of the tower is. Counted from below, the first one is 1. */
export function describeLayer(index: number): { readonly name: string; readonly text: string } {
  const kind = QWEN4_LAYERS.layers[index];
  const name = `Schicht ${formatNumber(index + 1)} von ${formatNumber(LAYERS)}`;
  if (index === QWEN4_LAYERS.tableAt) {
    return { name, text: "Notiz, und hier kommt die Tabelle der Wortfolgen dazu" };
  }
  return kind === "look"
    ? { name, text: "schaut gezielt auf ferne Textstücke zurück" }
    : { name, text: "führt eine Notiz fester Größe weiter" };
}

const sayMixing = (years: keyof typeof FACTS.mixing) => {
  const [mixing, all] = FACTS.mixing[years];
  return `${formatNumber(mixing)} von ${formatNumber(all)}`;
};

export const TOWER_TEXTS = {
  text: "Die Geschichte ist keine Leiter. In diesem Modell vom Dezember 2026 arbeiten vier Ideen zusammen, die du gerade gesehen hast.",
  honest: `Dieser Turm ist eine Zeichnung nach der Modellkarte. Das Modell hat ${join(formatLargeNumber(FACTS.qwenNumbers), "Zahlen")} und dazu ${formatLargeNumber(FACTS.qwenTableNumbers)} für die Tabelle. Es rechnet hier nicht.`,
  ideasLabel: "Welche alte Idee",
  hint: "Drück auf ein Jahr. Dann leuchtet, was davon in diesem Modell steckt.",
  layerLabel: "Schicht wählen",
  noLayer: "Keine Schicht gewählt",
  block: (index: number) => `${join("Block", formatNumber(index + 1))} von ${formatNumber(LOOKS)}`,
  change: balance("Innen wird gemischt.", "Heraus kommt ein Stück nach dem anderen."),
  notAlone: "Nicht nur dieses Modell",
  detailsTitle: "2026: Was in dem Turm steckt",
  details: [
    `Der Turm wiederholt ${join(formatNumber(LOOKS), "Mal")} dasselbe Muster: drei Schichten mit Notiz, dann eine, die zurückschaut. Die Notiz heißt Gated DeltaNet, das Zurückschauen Qwen Sparse Attention.`,
    `Die Modellkarte setzt die Tabelle an Schicht ${formatNumber(QWEN4_LAYERS.tableAt)}. Die Konfiguration des Modells zählt ab 0, von unten ist es also die ${["erste", "zweite", "dritte"][QWEN4_LAYERS.tableAt] ?? ""}.`,
    "Wohin die Strahlen im Bild zeigen, haben wir gleichmäßig verteilt. Es sind keine gemessenen Blicke. Auch der Baum oben ist nur gezeichnet und trägt deshalb keine Wörter.",
    "Weggelassen ist, dass in jeder Schicht nur ein Teil der Zahlen rechnet.",
  ],
  sources: [
    SOURCES.qwenCard,
    SOURCES.qwenPage,
    SOURCES.kimi,
    SOURCES.kimiLinear,
    SOURCES.evolution,
  ],
} as const;

/** Whether the tower is an exception. */
export const TOWER_CLAIMS: readonly Claim[] = [
  {
    text: `Bei Kimi${NBSP}K3 ist es ähnlich: ${formatNumber(FACTS.kimiLayers.note)} von ${join(formatNumber(FACTS.kimiLayers.note + FACTS.kimiLayers.look), "Schichten")} arbeiten mit einem Gedächtnis fester Größe, ${formatNumber(FACTS.kimiLayers.look)} schauen zurück.`,
    standing: "belegt",
    source: SOURCES.kimi,
    date: "2026-07-16",
  },
  {
    text: `Forschende haben ${join(formatNumber(FACTS.compared), "Modelle")} verglichen. 2022 und 2023 mischte keines davon verschiedene Arten. 2024 und 2025 waren es ${sayMixing("2024 und 2025")}, im Jahr 2026 schon ${sayMixing("2026")}. Mitgezählt sind auch Modelle, die nur nahe und ferne Blicke verbinden. Die Auswahl stammt von den Forschenden, ein Marktanteil ist das nicht.`,
    standing: "erste Ergebnisse",
    source: SOURCES.evolution,
    date: "2026-09-30",
  },
];

// --------------------------------------------------------------------------------------- tomorrow

/** Open places after the given beginning, and rounds until all are filled. */
export const NOISE_PLACES = 40;
export const NOISE_ROUNDS = 24;

export const NOISE_TEXTS = {
  text: `Diese Maschine schreibt nicht der Reihe nach. Sie beginnt mit ${join(formatNumber(NOISE_PLACES), "leeren", "Stellen")} und füllt in jedem Durchgang die, bei denen sie am sichersten ist. Das Ende kann fertig sein, bevor die Mitte beginnt.`,
  honest:
    "Unsere macht dabei noch sichtbare Fehler. Sie hat weniger gelesen als die von 2017, ein fairer Vergleich ist das nicht.",
  roundLabel: "Durchgang",
  againButton: "Noch einmal",
  onceButton: "In einem Durchgang",
  roundsButton: `In ${join(formatNumber(NOISE_ROUNDS), "Durchgängen")}`,
  textLabel: "Der Text bis jetzt",
  begin: "Vorgegeben",
  openPlace: "offen",
  once: "Alles auf einmal, ohne Durchgänge: Jede Stelle wählt ihr Wort, ohne die anderen zu kennen. Heraus kommt Wortsalat.",
  status: (step: number, steps: number, left: number) =>
    left === 0
      ? `Durchgang ${join(formatNumber(step), "von", formatNumber(steps))}. Alle Stellen stehen fest.`
      : `Durchgang ${join(formatNumber(step), "von", formatNumber(steps))}. ${join(formatNumber(left), left === 1 ? "Stelle ist" : "Stellen sind")} noch offen.`,
  change: balance(
    "Die Reihenfolge. Innerhalb eines Blocks heißt die Aufgabe nicht mehr „Setze fort“, sondern „Fülle die Lücken“.",
    "Die Blöcke selbst folgen weiter aufeinander.",
  ),
  detailsTitle: "Morgen: Text aus Rauschen",
  details: [
    `Diese Maschine hat dieselbe Bauweise und gleich viele Zahlen wie die von 2017, ${formatNumber(CLAIMS.numbers.noise)}. Sie sieht aber nach beiden Seiten und hat gelernt, Lücken zu füllen. Gelesen hat sie rund ${formatLargeNumber(Number(CLAIMS.wordsReadByNoise.toPrecision(1)))} Wörter, die von 2017 rund ${formatLargeNumber(Number(CLAIMS.wordsRead.toPrecision(2)))}.`,
    "Über jeder offenen Stelle stehen die Wörter, die ihr dort am wahrscheinlichsten erscheinen. Je heller, desto sicherer. Welches sie nimmt, würfelt sie nach diesen Wahrscheinlichkeiten.",
    `DiffusionGemma braucht für einen Block meist ${formatNumber(FACTS.gemmaRounds[0])} bis ${join(formatNumber(FACTS.gemmaRounds[1]), "Durchgänge")}.`,
  ],
  sources: [
    SOURCES.gemma,
    SOURCES.gemmaGuide,
    SOURCES.mercury,
    SOURCES.diffusionTest,
    SOURCES.bert,
  ],
} as const;

/** How far this way of writing has come, from what is certain to what nobody knows. */
export const NOISE_CLAIMS: readonly Claim[] = [
  {
    text: `Es gibt das schon als Produkt. DiffusionGemma von Google füllt seit Juni 2026 Blöcke aus ${join(formatNumber(FACTS.gemmaBlock), "Textstücken")} auf einmal. Die Blöcke selbst folgen weiter aufeinander. Google nennt die Qualität niedriger als beim normalen Gemma${NBSP}4.`,
    standing: "belegt",
    source: SOURCES.gemma,
    date: "2026-06-10",
  },
  {
    text: "Lücken füllen übten Modelle wie BERT schon 2018, aber um Texte zu verstehen. Neu ist, so ganze Texte zu schreiben.",
    standing: "belegt",
    source: SOURCES.bert,
    date: "2018-10-11",
  },
  {
    text: `Mercury${NBSP}3 von Inception schafft nach Angaben der Firma ${join(formatNumber(FACTS.mercuryPace), "Textstücke")} in der Sekunde.`,
    standing: "erste Ergebnisse",
    source: SOURCES.mercury,
    date: "2026-10-19",
  },
  {
    text: `Ob das die alte Art ablöst, ist offen. Anfang 2026 lagen solche Modelle in einer Auswertung mit ${join(formatNumber(FACTS.tests), "Tests")} noch hinter gleich großen herkömmlichen.`,
    standing: "offen",
    source: SOURCES.diffusionTest,
    date: "2026-01-22",
  },
];
