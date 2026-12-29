import { CLAIMS } from "../../domain/language/claims";
import type { Era } from "../../domain/language/eras";
import type { Source } from "../../domain/milestones";
import { formatNumber, formatPercent } from "../../lib/format";
import { describeShare, MACHINE_NAMES } from "./pastTexts";

/**
 * The answer to the question that started this view. Everything that grows old stands in this file,
 * and `ANSWER_DATE` says when it was last checked against its sources.
 */
export const ANSWER_DATE = "Stand: 24. Dezember 2026";

/** How sure a statement is. Always written out, a colour only helps to find it. */
export type Certainty = "proven" | "product" | "paper" | "open";

export interface Statement {
  /** The first words, which carry the statement. */
  readonly lead: string;
  readonly text: string;
  readonly certainty: Certainty;
  /** For example "belegt, seit 2003". */
  readonly label: string;
  /** The stop where it can be seen, if there is one. */
  readonly stop?: Era;
  readonly sources: readonly Source[];
}

const SHANNON = {
  label: "Shannon, 1948",
  url: "https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf",
} as const;
const BENGIO = {
  label: "Bengio und andere, 2003",
  url: "https://www.jmlr.org/papers/volume3/bengio03a/bengio03a.pdf",
} as const;
const VASWANI = {
  label: "Vaswani und andere, 2017",
  url: "https://arxiv.org/html/1706.03762v7",
} as const;
const GPT3 = { label: "Brown und andere, 2020", url: "https://arxiv.org/html/2005.14165" } as const;
const KIMI = {
  label: "Moonshot AI: Kimi K3",
  url: "https://huggingface.co/moonshotai/Kimi-K3",
} as const;

export const ANSWER_TEXTS = {
  short:
    "Im Kern ja. Schon 1948 untersuchte Shannon, wie sich Text aus dem bisherigen Verlauf fortsetzen lässt. Unsere vier Beispiele zeigen verschiedene Methoden dafür. Heutige Modelle kombinieren oft mehrere Verfahren. Seit kurzem gibt es Modelle, die innerhalb eines Abschnitts nicht mehr der Reihe nach schreiben.",
  sameInside:
    "Klingt neu, ist aber dasselbe Schema: Modelle, die nur mit einem Teil ihrer Zahlen rechnen, und Schleifen im Inneren. Sie ändern, was innen passiert. Geschrieben wird weiter der Reihe nach.",
  unknown:
    "Nicht öffentlich ist, wie viele der größten Modelle innen gebaut sind. Unsere Aussagen stützen sich auf offene Modelle und veröffentlichte Arbeiten.",
  plan: "Und noch etwas: Ein Wort nach dem anderen heißt nicht, dass nichts geplant wird. In einem Versuch von 2025 wählte Claude 3.5 Haiku Reimwörter aus, bevor es die Zeile schrieb. Vollständig verstanden ist das nicht.",
  ourTable: "Unsere vier Maschinen im Vergleich",
  realTable: "Große Modelle im Vergleich",
  realTableText:
    "Zwischen so vielen Wörtern schwanken sie im Mittel bei demselben englischen Testtext.",
  realTableNote:
    "Die ersten drei wurden mit Text dieser Art trainiert, GPT-2 und GPT-3 nicht. Die Regeln sind also nicht überall gleich.",
  watch: "Ansehen",
  back: "Zurück zum Überblick",
} as const;

/** Beside the paragraphs that belong to no column. */
export const ANSWER_SOURCES: Readonly<
  Record<"sameInside" | "unknown" | "plan", readonly Source[]>
> = {
  sameInside: [
    { label: "DeepSeek-V3, 2024", url: "https://arxiv.org/abs/2412.19437" },
    { label: "Inkling 2 Mini, 2026", url: "https://thinkingmachines.ai/news/inkling-2-mini/" },
  ],
  unknown: [
    {
      label: "Fortune, September 2026",
      url: "https://fortune.com/2026/09/03/reports-openais-astra-model-uses-a-new-more-efficient-ai-architecture-alarms-ai-safety-experts-who-worry-the-method-makes-models-harder-to-control/",
    },
  ],
  plan: [
    {
      label: "Lindsey und andere, 2025",
      url: "https://transformer-circuits.pub/2025/attribution-graphs/biology.html",
    },
  ],
};

interface Column {
  readonly id: "stayed" | "changed" | "shaky";
  readonly title: string;
  readonly statements: readonly Statement[];
}

export const ANSWER_COLUMNS: readonly Column[] = [
  {
    id: "stayed",
    title: "Geblieben",
    statements: [
      {
        lead: "Die Aufgabe.",
        text: "Aus dem bisherigen Text wird eine Liste mit Wahrscheinlichkeiten für das nächste Stück.",
        certainty: "proven",
        label: "belegt, 1948 bis heute",
        stop: "1948",
        sources: [
          SHANNON,
          { label: "OpenAI: GPT-4, 2023", url: "https://arxiv.org/abs/2303.08774" },
        ],
      },
      {
        lead: "Die Schleife.",
        text: "Ein Stück auswählen, anhängen, von vorn.",
        certainty: "proven",
        label: "belegt",
        stop: "1948",
        sources: [SHANNON, VASWANI],
      },
      {
        lead: "Das Lernen aus dem eigenen Fehler,",
        text: "seit es Netze sind. Den Schritt siehst du bei der Glaskugel.",
        certainty: "proven",
        label: "belegt, seit 2003",
        stop: "2003",
        sources: [BENGIO],
      },
    ],
  },
  {
    id: "changed",
    title: "Geändert",
    statements: [
      {
        lead: "Die Rechnung.",
        text: "1948 wird gezählt, 2003 rechnet ein kleines Netz, 2014 eines mit Notiz, seit 2017 schauen Netze vor allem zurück.",
        certainty: "proven",
        label: "belegt",
        stop: "2017",
        sources: [
          BENGIO,
          { label: "Sutskever und andere, 2014", url: "https://arxiv.org/abs/1409.3215" },
          VASWANI,
        ],
      },
      {
        lead: "Das Alte kehrt zurück.",
        text: "Bei Kimi K3 arbeiten 69 von 93 Schichten wieder mit einem Gedächtnis fester Größe, 24 schauen zurück. Qwen4 schlägt sogar wieder kurze Wortfolgen nach.",
        certainty: "proven",
        label: "belegt, 2026",
        stop: "2026",
        sources: [
          KIMI,
          { label: "Alibaba: Qwen4", url: "https://huggingface.co/Qwen/Qwen4-35B-A3B" },
        ],
      },
      {
        lead: "Der Blick zurück.",
        text: "Ein Wort 1948, fünf 2003, 2.048 Textstücke 2020, über eine Million 2026.",
        certainty: "proven",
        label: "belegt",
        stop: "2020",
        sources: [SHANNON, BENGIO, GPT3, KIMI],
      },
      {
        lead: "Die Belohnung.",
        text: "Seit 2022 zählt auch, ob die ganze Antwort gut ist.",
        certainty: "proven",
        label: "belegt",
        stop: "2022",
        sources: [{ label: "Ouyang und andere, 2022", url: "https://arxiv.org/abs/2203.02155" }],
      },
      {
        lead: "Der Weg zur Antwort.",
        text: "Seit 2024 schreiben viele Modelle erst Zwischenschritte.",
        certainty: "proven",
        label: "belegt",
        stop: "2024",
        sources: [
          {
            label: "OpenAI, September 2024",
            url: "https://openai.com/index/learning-to-reason-with-llms/",
          },
          { label: "DeepSeek-R1, 2025", url: "https://arxiv.org/abs/2501.12948" },
        ],
      },
      {
        lead: "Die Welt draußen.",
        text: "Modelle verarbeiten auch Bild und Ton und können Programme aufrufen.",
        certainty: "proven",
        label: "belegt",
        sources: [
          { label: "OpenAI: GPT-4o, 2024", url: "https://openai.com/index/hello-gpt-4o/" },
          { label: "Yao und andere: ReAct, 2022", url: "https://arxiv.org/abs/2210.03629" },
        ],
      },
    ],
  },
  {
    id: "shaky",
    title: "Wackelt",
    statements: [
      {
        lead: "Der Reihe nach schreiben.",
        text: "DiffusionGemma füllt Blöcke aus 256 Stellen zugleich, Mercury 3 verbessert viele Stellen auf einmal.",
        certainty: "product",
        label: "erste Produkte",
        stop: "tomorrow",
        sources: [
          {
            label: "Google: DiffusionGemma",
            url: "https://blog.google/innovation-and-ai/technology/developers-tools/diffusion-gemma-faster-text-generation/",
          },
          {
            label: "Inception: Mercury 3",
            url: "https://www.inceptionlabs.ai/blog/introducing-mercury-3",
          },
        ],
      },
      {
        lead: "Erst zuhören, dann antworten.",
        text: "Inkling Interaction hört und spricht gleichzeitig, in Schritten von 200 Millisekunden.",
        certainty: "product",
        label: "Vorschau, Dezember 2026",
        sources: [
          {
            label: "Thinking Machines",
            url: "https://thinkingmachines.ai/news/inkling-interaction/",
          },
        ],
      },
      {
        lead: "In Worten denken.",
        text: "Manche Forschungsmodelle geben ihre Gedanken als Zahlen weiter.",
        certainty: "paper",
        label: "in Arbeiten gezeigt",
        sources: [{ label: "Fan, Svete, Lee, 2026", url: "https://arxiv.org/abs/2606.31779" }],
      },
      {
        lead: "Nach dem Training fertig sein.",
        text: "Google erprobt Bauweisen, die beim Lesen weiterlernen.",
        certainty: "paper",
        label: "in Arbeiten gezeigt",
        sources: [
          {
            label: "Google Research, 2025",
            url: "https://research.google/blog/introducing-nested-learning-a-new-ml-paradigm-for-continual-learning/",
          },
        ],
      },
      {
        lead: "Feste Wortstücke.",
        text: "Aleph Alpha liest und schreibt einzelne Bytes.",
        certainty: "paper",
        label: "in Arbeiten gezeigt",
        sources: [{ label: "Aleph Alpha, 2026", url: "https://arxiv.org/abs/2603.15953" }],
      },
      {
        lead: "Größer gleich besser.",
        text: "76 % der Befragten einer Umfrage von 2025 halten es für unwahrscheinlich, dass bloßes Vergrößern zu allgemeiner KI führt. Andere sehen das anders.",
        certainty: "open",
        label: "offen",
        sources: [
          {
            label: "AAAI, März 2025",
            url: "https://aaai.org/wp-content/uploads/2025/03/AAAI-2025-PresPanel-Report-Digital-3.7.25.pdf",
          },
          { label: "Amodei, Februar 2026", url: "https://www.dwarkesh.com/p/dario-amodei-2" },
        ],
      },
    ],
  },
];

const NOTHING = "keine Angabe";
const millions = (words: number) => `${formatNumber(Math.round(words / 1e6))}\u00A0Millionen`;
const decimal = (value: number) =>
  value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const describeLoad = (load: Readonly<Record<1 | 2 | 3 | 4 | 5, number>>) =>
  ([1, 2, 3, 4, 5] as const).map((things) => describeShare(load[things])).join(", ");

export interface MachineRow {
  readonly era: "1948" | "2003" | "2014" | "2017";
  readonly name: string;
  readonly numbers: string;
  readonly wordsRead: string;
  readonly share: string;
  readonly mean: string;
  /** The right place after one to five things were put away. */
  readonly load: string;
  readonly choices: string;
}

const createRow = (
  era: MachineRow["era"],
  row: Pick<MachineRow, "numbers" | "wordsRead"> & { readonly load?: string },
): MachineRow => ({
  era,
  name: MACHINE_NAMES[era],
  share: describeShare(CLAIMS.shares[era]),
  mean: describeShare(CLAIMS.means[era]),
  load: NOTHING,
  choices: decimal(CLAIMS.choices[era]),
  ...row,
});

/** Our own machines, all measured. */
export const MACHINE_ROWS: readonly MachineRow[] = [
  createRow("1948", { numbers: "keine, sie zählt", wordsRead: formatNumber(CLAIMS.countedWords) }),
  createRow("2003", {
    numbers: formatNumber(CLAIMS.numbers.window),
    wordsRead: millions(CLAIMS.wordsRead),
  }),
  createRow("2014", {
    numbers: formatNumber(CLAIMS.numbers.memory),
    wordsRead: millions(CLAIMS.wordsRead),
    load: describeLoad(CLAIMS.load.memory),
  }),
  createRow("2017", {
    numbers: formatNumber(CLAIMS.numbers.transformer),
    wordsRead: millions(CLAIMS.wordsRead),
    load: describeLoad(CLAIMS.load.transformer),
  }),
];

export const MACHINE_COLUMNS = {
  name: "Bauweise",
  numbers: "Zahlen",
  wordsRead: "Gelesene Wörter",
  share: "Dieser Satz",
  mean: `Mittel über ${formatNumber(CLAIMS.trials)} Sätze`,
  load: "1 bis 5 Sachen",
  choices: "Schwankt zwischen so vielen Wörtern",
} as const;

export const GUESSING = `Reines Raten gibt ${formatPercent(CLAIMS.guessing * 100)}, denn es gibt ${formatNumber(CLAIMS.places)} mögliche Orte.`;

/** Perplexity on the Penn Treebank, the only English test text that all of them were given. */
export const REAL_ROWS: readonly {
  readonly name: string;
  readonly choices: number;
  readonly source: Source;
}[] = [
  {
    name: "Zählen",
    choices: 141,
    source: {
      label: "Mikolov, Zweig, 2012, Tabelle 4",
      url: "https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/rnn_ctxt.pdf",
    },
  },
  {
    name: "Rekurrentes Netz",
    choices: 125,
    source: {
      label: "Mikolov, Zweig, 2012, Tabelle 4",
      url: "https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/rnn_ctxt.pdf",
    },
  },
  {
    name: "LSTM",
    choices: 78,
    source: {
      label: "Zaremba und andere, 2014, Tabelle 1",
      url: "https://ar5iv.labs.arxiv.org/html/1409.2329",
    },
  },
  {
    name: "GPT-2",
    choices: 36,
    source: {
      label: "Brown und andere, 2020, Tabelle 3.1",
      url: "https://arxiv.org/abs/2005.14165",
    },
  },
  {
    name: "GPT-3",
    choices: 20.5,
    source: {
      label: "Brown und andere, 2020, Tabelle 3.1",
      url: "https://arxiv.org/abs/2005.14165",
    },
  },
];
