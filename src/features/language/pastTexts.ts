import { CLAIMS } from "../../domain/language/claims";
import type { Guess } from "../../domain/language/claims";
import type { Source } from "../../domain/milestones";
import { formatLargeNumber, formatNumber, formatPercent } from "../../lib/format";

/**
 * The texts from the overview to 2017. What they say about our own machines comes from `CLAIMS`, or
 * from the machine that has just computed it. A test looks for numbers that somebody has typed.
 */

/** Keeps a number and its word on the same line. */
const NBSP = "\u00A0";

/** Numbers from the sources of the stops, the only ones here that are typed. */
const FACTS = {
  /** Markow 1913, letters from "Eugen Onegin". */
  lettersOfMarkov: 20_000,
  /** Bengio 2003, words that the net looks back. */
  windowOfBengio: 5,
  /** Khandelwal 2018, pieces of text that an LSTM uses at all, and those whose order matters. */
  piecesInUse: 200,
  piecesInOrder: 50,
  /** Brown 2020, table 2.1. */
  layersOfGpt3: 96,
} as const;

/** Hardly anything is certain, so nothing is rounded up to certainty. */
export const describeShare = (share: number): string =>
  share < 1 && share >= 0.9995 ? `über ${formatPercent(99.9)}` : formatPercent(share * 100);

export const COMMON_TEXTS = {
  shortAnswer: "Die kurze Antwort",
  computing: "Rechnet auf deinem Gerät",
  failed: "Die Zahlen dieser Maschine sind nicht angekommen. Du siehst weiter das letzte Bild.",
  flatNotice: "Dein Gerät zeichnet hier ohne Tiefe. Gerechnet wird genauso.",
  play: "Bewegung fortsetzen",
  still: "Bewegung anhalten",
  list: "Baum als Liste",
  roots: "Unter das Eis sehen",
  likeliest: "Wahrscheinlichster Weg",
  sources: "Quellen",
  goOn: "Von hier weiterschreiben",
  newStory: "Eine neue Geschichte",
  begin: "Sie liegt",
  changed: "Neu",
  stayed: "Geblieben",
} as const;

/** What stands on the ice before the answer, and the words that lead to a branch. */
export const describeBranch = (way: readonly string[], share: number): string =>
  `„Sie liegt ${way.join(" ").replaceAll(/ ([.,:?])/g, "$1")}“: ${describeShare(share)}`;

export const describeInfluence = (influence: number): string =>
  `Ein anderes Wort an dieser Stelle verschiebt die Antwort um ${formatPercent(influence * 100)}.`;

export const START_TEXTS = {
  lead: "Alle vier tun dasselbe: Sie berechnen, was als Nächstes kommt. Nur wie sie es berechnen, hat sich geändert.",
  text: `„Ida legt die Münze in das blaue Fass.“ Danach passiert viel anderes. Am Abend sucht Ida die Münze. Wo liegt sie? Vier Bauweisen aus fast 70${NBSP}Jahren setzen den Text fort. Jeder Ast ist ein mögliches nächstes Wort, seine Dicke ist die Wahrscheinlichkeit.`,
  number: "So wahrscheinlich ist für sie „im blauen Fass“",
  chosen: `Diesen Satz haben wir ausgesucht. Bei ${formatNumber(CLAIMS.trials)} zufälligen Sätzen dieser Art gibt die Maschine von 2017 dem richtigen Ort im Mittel ${describeShare(CLAIMS.means["2017"])}, die von 2014 ${describeShare(CLAIMS.means["2014"])}. Reines Raten: ${formatPercent(CLAIMS.guessing * 100)}.`,
  honest: `Alle vier sind klein. Wir haben sie mit erfundenen Geschichten aus einem Hafendorf trainiert, mit rund ${formatNumber(Math.round(CLAIMS.vocabulary / 10) * 10)} verschiedenen Wörtern. Es sind Nachbauten der Bauweise, nicht die Originale.`,
  equal: `Die drei Netze haben gleich viel gelesen, je ${formatLargeNumber(CLAIMS.wordsRead)} Wörter. Die von 1948 zählt live, in ${formatNumber(CLAIMS.countedWords)} Wörtern. Mehr hilft ihr nicht: Nach ${formatLargeNumber(CLAIMS.countedMoreWords)} sind es ${formatPercent(CLAIMS.countedMore * 100)}.`,
  startButton: "Von vorn: 1948",
  detailsTitle: "Wie dieser Vergleich entstanden ist",
} as const;

/** How the machines are called beside their years. */
export const MACHINE_NAMES = {
  "1948": "Wortfolgen zählen",
  "2003": "Kleines Netz",
  "2014": "Netz mit Notiz",
  "2017": "Transformer",
} as const;

export const COUNTING_TEXTS = {
  text: `Claude Shannon schlug ein Buch auf, suchte ein Wort und schrieb das Wort dahinter ab. So entstanden Sätze, die fast nach Englisch klingen. Unsere Maschine kommt auf anderem Weg zum selben Ergebnis: Sie zählt in ${formatNumber(CLAIMS.countedWords)} Wörtern, was auf was folgt.`,
  limit: (share: number) =>
    `Sie sieht ein einziges Wort zurück: „liegt“. Alles davor gibt es für sie nicht. „Im blauen Fass“ hält sie für ${describeShare(share)} wahrscheinlich.`,
  counting: (words: number) => `${formatNumber(words)} Wörter gezählt`,
  writeButton: "Weiterschreiben",
  writing: "Sie schreibt",
  againButton: "Von vorn",
  stay: "Aus dem, was dasteht, wird eine Liste. Jedes mögliche nächste Wort mit seiner Wahrscheinlichkeit.",
  stayLabel: "Bleibt bis heute",
  next: "Weiter: 2003",
  detailsTitle: "Genauer: zählen",
  details: [
    `Buchstabenfolgen zählte Andrei Markow schon 1913, in ${formatNumber(FACTS.lettersOfMarkov)} Buchstaben von Puschkin.`,
    "Shannon ging Buchstabe für Buchstabe und Wort für Wort vor, immer mit dem Buch in der Hand. Das Aufschlagen ersetzt das Zählen, weil häufige Folgen öfter getroffen werden.",
  ],
} as const;

export const NUMBERS_TEXTS = {
  text: "Beim Zählen fehlen oft Beispiele für eine bestimmte Wortfolge. Yoshua Bengio und Kollegen lassen deshalb ein Netz lernen. Es gibt jedem Wort eine Liste von Zahlen, und ähnliche Wörter bekommen ähnliche Listen. Das kennst du von der Erde: Aus Orten wurden Punkte.",
  limit: `Unsere Maschine sieht ${sayCount(CLAIMS.windowSize)} Wörter zurück, die von 2003 sah ${sayCount(FACTS.windowOfBengio)}. Sie weiß jetzt, dass nach „in der“ eine Farbe kommt. Welche, weiß sie nicht. „Im blauen Fass“: ${describeShare(CLAIMS.shares["2003"])}. Das ist Raten zwischen ${formatNumber(CLAIMS.places)} möglichen Orten.`,
  change: "Sie lernt aus Fehlern, statt zu zählen. Der Schritt ist derselbe wie bei der Glaskugel.",
  question: "Welche Wörter liegen nah beieinander?",
  wordLabel: "Wort aus dem Text wählen",
  near: (word: string) => `Nah bei „${word}“ liegen`,
  next: "Weiter: 2014",
  detailsTitle: "Genauer: Wörter als Zahlen",
  details: [
    `Unser Nachbau hat ${formatNumber(CLAIMS.numbers.window)} Zahlen. Jedes Wort bekommt davon eine eigene Liste, und wer nah bei wem liegt, messen wir an diesen Listen. Niemand hat der Maschine gesagt, welche Wörter Farben sind.`,
  ],
} as const;

export const NOTE_TEXTS = {
  text: `Diese Maschine liest der Reihe nach und schreibt nach jedem Wort ihre Notiz um. Die Notiz hat immer gleich viele Zahlen, bei uns ${formatNumber(CLAIMS.noteSize)}, egal wie lang der Text ist. 2014 übersetzten solche Netze ganze Sätze.`,
  one: `Eine Sache merkt sie sich gut: Dem richtigen Ort gibt sie im Mittel ${describeShare(CLAIMS.load.memory[1])}, auch wenn sechs Sätze dazwischenliegen.`,
  more: `Bei zwei Sachen kommt sie durcheinander: ${describeShare(CLAIMS.load.memory[2])}. Bei fünf sind es ${describeShare(CLAIMS.load.memory[5])}. Alles muss durch dieselbe kleine Notiz.`,
  addButton: "Noch etwas weglegen",
  removeButton: "Wieder wegnehmen",
  addResult: (things: number, share: number) =>
    things === 1
      ? `Eine Sache liegt jetzt irgendwo. „Im blauen Fass“: ${describeShare(share)}.`
      : `${sayCount(things, true)} Sachen liegen jetzt irgendwo. „Im blauen Fass“: ${describeShare(share)}.`,
  compareButton: "Dasselbe mit 2017",
  compareResult: (share: number) =>
    `Die Maschine von 2017 liest denselben Text: ${describeShare(share)}.`,
  honest: `Das gilt für unsere kleine Notiz. Größere Netze dieser Art behalten mehr. Eine Messung von 2018 fand: Sie nutzen rund ${formatNumber(FACTS.piecesInUse)} Textstücke, aber nur bei den letzten ${formatNumber(FACTS.piecesInOrder)} kommt es ihnen noch auf die Reihenfolge der Wörter an.`,
  bahdanau:
    "Noch 2014 ließen Dzmitry Bahdanau und Kollegen ein solches Netz beim Übersetzen zurückschauen, statt alles in die Notiz zu pressen. Damit beginnt der nächste Schritt.",
  change: "Sie kann beliebig weit zurückreichen. Aber nur durch einen engen Gang.",
  putAway: "Weggelegt",
  next: "Weiter: 2017",
  detailsTitle: "Genauer: die Notiz",
  diagramTitle: "Richtiger Ort nach Zahl der Sachen",
  diagramNote: "Im Mittel über zufällige Sätze",
  things: (things: number) => (things === 1 ? "eine Sache" : `${sayCount(things)} Sachen`),
} as const;

const describeGuesses = (guesses: readonly Guess[] = []): string =>
  guesses
    .slice(0, 3)
    .map(({ word, share }) => `${word} ${formatPercent(share * 100)}`)
    .join(", ");

const [firstLayer, secondLayer] = CLAIMS.layers.afterIm;
const [, secondColour, thirdColour] = CLAIMS.layers.afterColour;

export const LOOKING_TEXTS = {
  text: "Wo liegt Idas Münze? Für jedes neue Wort blickt der Transformer auf den bisherigen Text zurück. Lies seine Antwort am Stamm von unten nach oben. Tippe auf einen Ast, um eine mögliche Fortsetzung zu sehen.",
  roots:
    "Die Wurzeln zeigen, welche Wörter seine Antwort bestimmen. Wir haben jedes Wort probeweise ausgetauscht und gemessen, wie stark sich die Antwort ändert.",
  coin: "Am dicksten sind sie zur „Münze“: Nach ihr wird gefragt.",
  changeTitle: "Ändere die Vergangenheit.",
  changeHint: (colour: string, container: string) =>
    `Tippe auf „${colour}“ oder auf „${container}“.`,
  shownResult: (distance: number, answer: string, share: number) =>
    `Wir haben ein Wort geändert, das ${formatNumber(distance)} Wörter zurückliegt. Für „${answer}“ berechnet das Modell jetzt eine Wahrscheinlichkeit von ${describeShare(share)}. Jetzt du.`,
  changeResult: (distance: number, answer: string, share: number) =>
    `Du hast ein Wort geändert, das ${formatNumber(distance)} Wörter zurückliegt. Für „${answer}“ berechnet das Modell jetzt eine Wahrscheinlichkeit von ${describeShare(share)}.`,
  colours: "Farbe",
  containers: "Behälter",
  tapHint: "Tippen und ändern",
  compareButton: "Dasselbe mit 1948",
  compareResult: "Die Maschine von 1948 merkt davon nichts. Ihr Baum bleibt gleich.",
  change:
    "Die Notiz fällt weg. Übrig bleibt nur das Zurückschauen. Der Weg zu einem fernen Wort ist so kurz wie zu einem nahen.",
  stay: "Er schreibt weiter ein Stück nach dem anderen.",
  waiting: "Die Wurzeln werden neu gemessen",
  waitingShort: "Auf diesem Gerät messen wir nur die ersten zwei Sätze und die Frage.",
  depthLabel: "Schicht für Schicht",
  depth: `Dieses Netz hat drei Schichten, jede rechnet mit dem Ergebnis der vorigen weiter. Nach „im“ ist es nach der ersten Schicht noch unsicher: ${describeGuesses(firstLayer)}. Nach der zweiten steht die Farbe fest: ${secondLayer?.[0]?.word ?? ""}, ${describeShare(secondLayer?.[0]?.share ?? 0)}. Das Fass kommt mit der zweiten Schicht, und die dritte macht es sicher: erst ${describeShare(secondColour?.[0]?.share ?? 0)}, dann ${describeShare(thirdColour?.[0]?.share ?? 0)}. GPT-3 stapelt ${formatNumber(FACTS.layersOfGpt3)} solche Schichten.`,
  afterLayer: (layer: number) =>
    layer === 1 ? "nach einer" : layer === 2 ? "nach zwei" : "alle drei",
  next: "Weiter: 2020",
  detailsTitle: "Genauer: zurückschauen",
  details: [
    "Zurückschauen konnten schon Netze von 2014. Neu war 2017, auf die Notiz ganz zu verzichten.",
    "Drei der vier Blicke unserer Maschine achten stärker auf nahe Wörter. Das hilft beim schnellen Lernen und stammt aus späteren Jahren.",
    "Schicht für Schicht: Wir lesen die Zwischenstände mit der Regel, die eigentlich erst nach der letzten Schicht gilt. Forschende nennen das Logit-Linse. Es ist ein nützlicher, aber grober Blick.",
    "Die Wurzeln sind nicht die Aufmerksamkeit des Netzes. Sie zeigen, was passiert, wenn wir ein Wort austauschen. So lassen sich alle vier Maschinen vergleichen.",
    "Beim Lernen zählen Wörter, die man aus dem Text wissen kann, stärker als andere. Das gilt für alle drei Netze gleich.",
  ],
} as const;

/** Small numbers are words in a sentence. */
function sayCount(count: number, isStart = false): string {
  const word = ["null", "eine", "zwei", "drei", "vier", "fünf", "sechs"][count];
  if (word === undefined) return formatNumber(count);
  return isStart ? `${word.charAt(0).toUpperCase()}${word.slice(1)}` : word;
}

/** What each of the four stops rests on. */
export const PAST_SOURCES = {
  "1948": [
    {
      label: "Shannon: A Mathematical Theory of Communication, 1948, Abschnitt 3",
      url: "https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf",
    },
    {
      label: "Hayes: First Links in the Markov Chain, 2013, zu Markow 1913",
      url: "https://www.americanscientist.org/sites/americanscientist.org/files/201321152149545-2013-03Hayes.pdf",
    },
  ],
  "2003": [
    {
      label: "Bengio und andere: A Neural Probabilistic Language Model, 2003",
      url: "https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf",
    },
  ],
  "2014": [
    {
      label: "Sutskever, Vinyals, Le: Sequence to Sequence Learning with Neural Networks, 2014",
      url: "https://arxiv.org/abs/1409.3215",
    },
    {
      label: "Bahdanau, Cho, Bengio: Jointly Learning to Align and Translate, 2014",
      url: "https://arxiv.org/abs/1409.0473",
    },
    {
      label: "Khandelwal und andere: Sharp Nearby, Fuzzy Far Away, 2018",
      url: "https://arxiv.org/abs/1805.04623",
    },
    {
      label: "Hochreiter, Schmidhuber: Long Short-Term Memory, 1997",
      url: "https://deeplearning.cs.cmu.edu/S20/document/readings/LSTM.pdf",
    },
  ],
  "2017": [
    {
      label: "Vaswani und andere: Attention Is All You Need, 2017",
      url: "https://arxiv.org/html/1706.03762v7",
    },
    {
      label: "Belrose und andere: Eliciting Latent Predictions from Transformers, 2023",
      url: "https://arxiv.org/abs/2303.08112",
    },
    {
      label: "Press, Smith, Lewis: Train Short, Test Long, 2021",
      url: "https://arxiv.org/abs/2108.12409",
    },
    {
      label: "Brown und andere: Language Models are Few-Shot Learners, 2020, Tabelle 2.1",
      url: "https://arxiv.org/abs/2005.14165",
    },
  ],
} as const satisfies Readonly<Record<string, readonly Source[]>>;
