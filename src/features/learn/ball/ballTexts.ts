import { RETINA_SIZE } from "../../../domain/learning/digits";
import { WINDOW_COUNT } from "../../../domain/learning/glassBall";
import { NUMBER_COUNT } from "../../../domain/learning/windowNet";
import { formatDuration, formatNumber, keepTogether } from "../../../lib/format";
import { LESSON, SHORT_LESSON } from "./ballTask";

/** Numbers as people say them when they talk about the sign. */
const DIGIT_NAMES = [
  ...["Null", "Eins", "Zwei", "Drei", "Vier"],
  ...["Fünf", "Sechs", "Sieben", "Acht", "Neun"],
] as const;
export const nameDigit = (digit: number): string => DIGIT_NAMES[digit] ?? "";

/**
 * A share as a whole number of a hundred. Only everything is 100 and only nothing is 0, so that a
 * text never says more than has been measured.
 */
export function sayShare(share: number): string {
  if (share >= 1) return "100";
  if (share <= 0) return "0";
  return formatNumber(Math.min(99, Math.max(1, Math.round(share * 100))));
}

const sayPercent = (share: number) => keepTogether(`${sayShare(share)} %`);
const sayDigit = (digit: number, share: number) =>
  `${nameDigit(digit)} und ist zu ${sayPercent(share)} sicher`;

/** A step on the edge of the cut. */
export const describeMark = (step: number): string => `Schritt ${formatNumber(step)}`;

/** Everything short that belongs to a control or a note. */
export const BALL_LABELS = {
  open: "Aufschneiden",
  close: "Schließen",
  time: "Lernschritt",
  switchBack: "Alle wieder einschalten",
  turn: "Ziffer drehen",
  pair: "Auswendig oder übertragen",
  next: "Weiter: Wie lernt so ein Netz aus einem Fehler?",
  details: "Was hier rechnet",
  sources: "Quellen",
  computing: "Rechnet auf deinem Gerät",
  left: "Links",
  right: "Rechts",
  start: "Anfang",
  now: "jetzt",
} as const;

export const BALL_TITLE = "Ein neuronales Netz, in das du hineinsehen kannst";
export const BALL_TEXT =
  "Jedes runde Fenster ist ein künstliches Neuron. Es betrachtet das Bild einer Ziffer und gibt Licht, wenn sein Muster darin vorkommt. Die Lichter laufen zu den zehn Antworten. Die hellste gewinnt.";
export const describeTime = (isOpen: boolean): string =>
  isOpen
    ? "Innen ist der Anfang, außen ist jetzt. Jeder Keil ist ein Neuron. So siehst du, wie aus Rauschen Muster wurden."
    : "Innen ist der Anfang, außen ist jetzt. Schneide die Kugel auf. Dann siehst du, wie aus Rauschen Muster wurden.";

export const describeMoment = (step: number, accuracy: number): string =>
  `Lernschritt ${formatNumber(step)} von ${formatNumber(LESSON.steps)}. Von 100 neuen Ziffern erkennt es ${sayShare(accuracy)}.`;
export const describeEnd = (seconds: number): string =>
  `Dieses Netz hat eben auf deinem Gerät gelernt, in ${formatDuration(seconds / 60)}.`;

export const describeAnswer = (digit: number, share: number): string =>
  `Es sieht eine ${sayDigit(digit, share)}.`;
export const describeTurn = (digit: number, share: number): string =>
  `Du drehst eine Sechs. Das Netz sagt jetzt ${sayDigit(digit, share)}. Den Satz „Das kenne ich nicht“ hat ihm niemand gegeben.`;

export const WINDOW_TEXT = `Ein Neuron aus der Nähe. Es besteht aus ${RETINA_SIZE} Zahlen, eine je Zelle. Helle Zellen zählen dafür, dunkle dagegen. Alles wird addiert. Ist die Summe größer als null, gibt das Neuron sie weiter. Mehr passiert hier nicht.`;
export const describeWindow = (window: number): string =>
  `Fenster ${window + 1} von ${WINDOW_COUNT}`;
export const describeWire = (digit: number | null): string =>
  digit === null
    ? "Dieses Fenster hat keinen Draht zu einer Antwort. Es hilft bei keiner Ziffer."
    : `Sein stärkster Draht führt zur ${nameDigit(digit)}.`;

/** What is left when the windows of a digit are dark. */
export function describeSwitchedOff(digit: number, windows: number, rates: Float32Array): string {
  const others = rates.filter((_, index) => index !== digit);
  const mean = others.reduce((sum, rate) => sum + rate, 0) / others.length;
  const name = nameDigit(digit);
  return `Wir haben die ${windows} Fenster abgeschaltet, die für die ${name} sprechen. Die ${name} erkennt es jetzt in ${sayShare(rates[digit] ?? 0)} von 100 Fällen, die anderen Ziffern noch in ${sayShare(mean)} von 100.`;
}

export const describePair = (short: number, long: number): string =>
  `Zwei gleiche Netze. Das linke hat ${SHORT_LESSON.examples} Beispiele gesehen, das rechte ${formatNumber(LESSON.examples)}. Ihre eigenen Beispiele erkennen beide fast immer. Bei neuen Ziffern trifft das linke ${sayPercent(short)}, das rechte ${sayPercent(long)}. Auswendig lernen hilft nur bei Bekanntem. Das rechte Netz überträgt auf Neues, solange es dem Gelernten ähnelt.`;
/** The plate under one of the two balls. */
export const describeNet = (examples: number, share: number): string =>
  `${formatNumber(examples)} Beispiele, ${sayShare(share)} von 100 neuen richtig`;
export const PAIR_NEXT = "Wo das aufhört, siehst du bei „Ziffer drehen“.";

export const BRIDGE_TEXT = `In GPT-3 arbeiten Schichten aus demselben Bauteil: Zahlen malnehmen, addieren, bei null abschneiden oder weich biegen. Es sind 175 Milliarden Zahlen statt ${formatNumber(NUMBER_COUNT)}.`;

export const BALL_DETAILS: readonly string[] = [
  "Die Ziffern hat unser Programm gezeichnet: Linien mit zufälliger Dicke, Neigung und Biegung. Es sind keine Handschriften von Menschen. Wie gut das Netz echte Handschriften läse, haben wir nicht gemessen.",
  `Das Netz hat eine einzige verborgene Schicht: ${RETINA_SIZE} Bildpunkte, ${WINDOW_COUNT} Neuronen, 10 Antworten, zusammen ${formatNumber(NUMBER_COUNT)} Zahlen. Was mehrere Schichten bringen, siehst du bei den Sprachmodellen im Jahr 2017.`,
  "Die Ordnung auf der Kugel haben wir mitgeprägt. Lange Drähte kosten beim Lernen extra, deshalb liegen Fenster nah bei ihrer Ziffer. In den ersten 70 % des Trainings bremsen Nachbarn einander, danach nicht mehr. Das fertige Netz ist ein gewöhnliches. Ohne diese Regeln erkennt es etwa gleich viel, aber man sieht nichts.",
  "Ein künstliches Neuron ist kein Nachbau einer Nervenzelle. Um eine einzige Zelle aus der Hirnrinde einer Ratte nachzuahmen, brauchten Forschende ein Netz mit fünf bis acht Schichten.",
  "GPT-3 in Zahlen: 58,0 Milliarden Zahlen sind solche Fenster, 58,0 Milliarden die Drähte dahinter, 58,0 Milliarden gehören zur Aufmerksamkeit, 0,6 Milliarden zu den Wörtern. Berechnet aus dem veröffentlichten Bauplan.",
].map(keepTogether);

/** One of the numbers of the network, with the digits that make a difference. */
export const sayNumber = (value: number): string =>
  value.toFixed(3).replace(".", ",").replace("-", "\u2212");

export const BALL_SOURCES: readonly { readonly label: string; readonly url: string }[] = [
  {
    label:
      "Rumelhart, Hinton, Williams: Learning representations by back-propagating errors. Nature 323, 1986",
    url: "https://www.cs.toronto.edu/~hinton/absps/naturebp.pdf",
  },
  {
    label: "Griewank: Who Invented the Reverse Mode of Differentiation?, 2012",
    url: "https://papers.baulab.info/papers/also/Griewank-2012.pdf",
  },
  {
    label: "Quanta Magazine, 2021, über Beniaguev, Segev und London",
    url: "https://www.quantamagazine.org/how-computationally-complex-is-a-single-neuron-20210902/",
  },
  {
    label: "Brown und andere: Language Models are Few-Shot Learners, 2020",
    url: "https://arxiv.org/abs/2005.14165",
  },
];

/** What a pointer has found, as heading and text. */
export const describeNumber = (cell: number, value: number): string =>
  `Zahl ${cell + 1} von ${RETINA_SIZE}: ${sayNumber(value)}`;
