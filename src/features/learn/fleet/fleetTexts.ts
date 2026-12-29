import type { Source } from "../../../domain/milestones";
import { formatDuration, formatNumber, formatPercent } from "../../../lib/format";
import { ACT_MOVES } from "./fleetTask";

/** Keeps a number and its unit on the same line. */
const NBSP = "\u00A0";
const KM = `${NBSP}Kilometer`;

export const FLEET_TEXTS = {
  heading: "Wie 400 Schiffe nur aus Belohnung lernen",
  text: "400 Schiffe suchen den Weg nach Hamburg. Niemand zeigt ihnen eine Route. Es gibt nur eine Belohnung am Ziel, und jeder Kilometer macht sie kleiner.",
  blind: "Am Anfang fahren sie blind.",
  table:
    "Hier lernt eine Tabelle, kein neuronales Netz. Für Go wäre eine solche Tabelle viel zu groß. Bei AlphaGo Zero steht deshalb ein neuronales Netz an ihrer Stelle.",
  bridge:
    "Seit 2022 lernen auch große Sprachmodelle so dazu: Nach dem ersten Training bekommen sie eine Belohnung für gute Antworten.",
  waiting: "Rechnet auf deinem Gerät",
  openButton: "Suezkanal öffnen",
  leadButton: "Ein Schiff hindurchführen",
  againButton: "Noch einmal von vorn",
  openResult:
    "Der Kanal ist offen, und niemand fährt hindurch. Die Flotte hat einen Weg, der funktioniert. Deshalb probiert sie zu selten einen anderen.",
  foundResult:
    "Diesmal hat ein Schiff den Kanal durch Zufall gefunden. Das dauert lange, oft kommt es gar nicht vor.",
  leading: "Ein einziges Schiff bekommt den Weg gezeigt.",
  portLabel: "Von wo?",
  noPort: "Kein Hafen gewählt",
  noWay: "Von hier kennt die Flotte noch keinen Weg.",
  next: "Weiter zu den Sprachmodellen",
  turnLeft: "Nach links drehen",
  turnRight: "Nach rechts drehen",
  stills: "Drei Zustände derselben Flotte",
  blindStill: "Blind",
  learnedStill: "Gelernt",
  ledStill: "Nach dem Kanal",
  details: "Eine Flotte lernt aus Belohnung",
  sources: "Quellen",
  tableCaption: "Kilometer bis Hamburg",
  tablePort: "Von",
  tableAround: "Kanal zu",
  tableThrough: "Kanal offen",
} as const;

export const describeArrival = (first: number) =>
  `Das erste Schiff kam nach ${formatNumber(first)}${NBSP}Zügen an, durch Zufall. Von dort ging die Belohnung den Weg zurück. So entstanden die großen Ströme. Gezeichnet hat sie niemand.`;

export function describeProgress(moves: number, arrivals: number, share: number): string {
  const count = `Zug ${formatNumber(moves)} von ${formatNumber(ACT_MOVES.learn)}.`;
  if (arrivals === 0) return `${count} Noch ist kein Schiff angekommen.`;
  const ships = arrivals === 1 ? "Eine Ankunft" : `${formatNumber(arrivals)}${NBSP}Ankünfte`;
  return `${count} ${ships}. Von ${formatPercent(share * 100)} der Meere aus kennt die Flotte einen Weg.`;
}

export const describeWaiting = (moves: number) =>
  `Seit der Öffnung ${formatNumber(moves)}${NBSP}Züge je Schiff. Kein Weg der Flotte führt durch den Kanal.`;

export const describeLed = (before: number, after: number) =>
  `Ein einziges Schiff ist hindurchgefahren. Seitdem spricht es sich herum: Von Mumbai sind es ${formatNumber(after)} statt ${formatNumber(before)}${KM}.`;

export const describeRoute = (from: string | null, length: number, best: number) =>
  `Von ${from ?? "hier"} sind es ${formatNumber(length)}${KM}. Der kürzeste Weg auf diesem Gitter hätte ${formatNumber(best)}.`;

export const describeLabel = (length: number) => `${formatNumber(length)}${NBSP}km`;

interface FleetNumbers {
  readonly fields: number;
  /** In the table. */
  readonly numbers: number;
  /** For learning alone, in seconds. `null` while it runs. */
  readonly seconds: number | null;
}

/** For whoever wants to know more. */
export function listDetails({ fields, numbers, seconds }: FleetNumbers): readonly string[] {
  const time = seconds === null ? "" : ` Dein Gerät hat ${formatDuration(seconds / 60)} gerechnet.`;
  return [
    `Das Meer ist in ${formatNumber(fields)} etwa gleich große Felder geteilt. Zu jedem Feld merkt sich die Flotte für jede Richtung, wie viel Belohnung dort zu erwarten ist. Das sind ${formatNumber(numbers)} Zahlen in einer Tabelle.`,
    "In einem von fünf Zügen fährt ein Schiff absichtlich zufällig. Ohne solche Versuche lernt man nichts Neues.",
    "Kommt ein Schiff in bekanntes Wasser, geht die Belohnung seinen eigenen Weg zurück. Außerdem geht die Flotte gemerkte Züge noch einmal durch. Das heißt Erfahrungswiederholung.",
    `Nach der Öffnung des Kanals rechnen wir ${formatNumber(ACT_MOVES.open)} Züge weiter und halten dann an. Wer sehr lange wartet, sieht irgendwann ein Schiff durch Zufall hindurchfahren.`,
    `Der Film zeigt echte Zwischenstände, langsamer als gerechnet.${time} Die Funken fahren nach derselben Regel und derselben Tabelle, aber so langsam, dass du ihnen folgen kannst.`,
    "Je breiter ein Strom, desto mehr Meer mündet in ihn. Das ist kein echter Schiffsverkehr. Echte Routen hängen auch von Wetter, Eis, Gefahren und Preisen ab.",
    "Gerechnet wird von Feld zu Feld, also in eckigen Schritten. Für das Bild sind die Linien geglättet. Die Kilometer zählen die eckigen Schritte auf der Kugel. Ziel ist die Mündung der Elbe.",
    "Enge Meeresstraßen haben wir von Hand geöffnet, weil die Karte zu grob für sie ist. Der Panamakanal bleibt geschlossen, das Eismeer vor Sibirien und Kanada auch.",
    "Drei Arten zu lernen: mit richtigen Antworten wie bei den Ziffern, aus der Struktur von Daten, und durch Belohnung wie hier. Die Grenzen sind fließend. Die Erde lernte aus Entfernungen, die wir vorgaben.",
  ];
}

export const FLEET_SOURCES: readonly Source[] = [
  {
    label: "Sutton, Barto: Reinforcement Learning, 2. Auflage, Kapitel 1.1",
    url: "https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf",
  },
  {
    label: "Google DeepMind: AlphaGo Zero, 2017",
    url: "https://deepmind.google/blog/alphago-zero-starting-from-scratch/",
  },
  {
    label: "Ouyang und andere: Training language models to follow instructions, 2022",
    url: "https://arxiv.org/abs/2203.02155",
  },
  { label: "Natural Earth", url: "https://www.naturalearthdata.com/" },
];
