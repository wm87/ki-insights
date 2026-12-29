import { LATEST_POWER, toBrains } from "../../domain/energy";
import type { Source } from "../../domain/milestones";
import { getModel, MODELS } from "../../domain/models";
import { LATEST_RECORD } from "../../domain/records";
import { decadesToMetres, LIGHT_YEAR, toMetres } from "../../domain/scale";
import { toIsoDate } from "../../domain/time";
import { USAGE_SOURCE, USAGE_WORLD } from "../../domain/usage";
import { formatDistance, formatLargeNumber, formatNumber, formatPercent } from "../../lib/format";

export interface Chapter {
  readonly date: string;
  readonly title: string;
  readonly text: string;
  /** Seconds from the previous chapter to this one. */
  readonly travel: number;
  /** Seconds to rest here, so that the text can be read. */
  readonly hold: number;
  readonly sources: readonly Source[];
  readonly hint?: string;
}

/** How far a model reaches on the scale of the journey. Always taken from the data. */
function reachOf(name: string): string {
  const { compute } = getModel(name);
  if (compute === null) throw new Error(`${name} has no estimate of its computing steps.`);
  return formatDistance(toMetres(compute));
}

const latest = LATEST_RECORD.model;
const latestReach = reachOf(latest.name);
/** The year in which light set out that arrived from as far away on the day of the record. */
const departure = Math.floor(
  LATEST_RECORD.year - decadesToMetres(LATEST_RECORD.decades) / LIGHT_YEAR,
);

export const CHAPTERS: readonly [Chapter, ...(readonly Chapter[])] = [
  {
    date: getModel("Perceptron Mark I").date,
    travel: 0,
    hold: 5.5,
    title: "Ein Millimeter",
    text: "Der Psychologe Frank Rosenblatt entwirft das Perceptron, eine Maschine, die aus Beispielen lernt. Stell dir den ganzen Rechenaufwand dafür als einen Millimeter vor. Jetzt zoomen wir heraus.",
    sources: [
      {
        label: "Cornell University",
        url: "https://news.cornell.edu/stories/2019/09/professors-perceptron-paved-way-ai-60-years-too-soon",
      },
    ],
  },
  {
    date: getModel("Zip CNN").date,
    travel: 7,
    hold: 4.5,
    title: "Die Post lernt lesen",
    text: `Ein Netz liest handgeschriebene Postleitzahlen auf Briefen. Sein Training wäre in unserem Maßstab ${reachOf("Zip CNN")} lang. Für diesen Weg hat die Forschung mehr als dreißig Jahre gebraucht.`,
    sources: [
      { label: "LeCun und andere, 1989", url: "https://ieeexplore.ieee.org/document/6795724" },
    ],
  },
  {
    date: "1997-05-11",
    travel: 3.5,
    hold: 4.5,
    title: "Schachmatt",
    text: `Der Computer Deep Blue besiegt Schachweltmeister Garri Kasparow. Er durchsucht viele Zugfolgen und bewertet die Stellungen. Lernende Maschinen kommen bis dahin erst ${reachOf("Predictive Coding NN")} weit.`,
    sources: [{ label: "IBM", url: "https://www.ibm.com/history/deep-blue" }],
  },
  {
    date: getModel("Neural LM").date,
    travel: 4.5,
    hold: 5,
    title: "Das nächste Wort",
    text: `In Montreal lernt ein Netz, das nächste Wort eines Satzes vorherzusagen. Nach diesem Prinzip arbeitet später auch ChatGPT. Das Training des Netzes reicht ${reachOf("Neural LM")} weit, also weiter als vom Erdmittelpunkt bis zur Oberfläche.`,
    sources: [
      {
        label: "Bengio und andere, 2000",
        url: "https://papers.nips.cc/paper/1839-a-neural-probabilistic-language-model",
      },
    ],
  },
  {
    date: getModel("AlexNet").date,
    travel: 5.5,
    hold: 4.5,
    title: "Die Maschine lernt sehen",
    text: `AlexNet gewinnt den ImageNet-Wettbewerb zur Bilderkennung mit deutlichem Vorsprung. Sein Training reicht ${reachOf("AlexNet")} weit, am Mond vorbei. Danach geht alles schneller.`,
    sources: [
      {
        label: "Krizhevsky und andere, 2012",
        url: "https://proceedings.neurips.cc/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html",
      },
    ],
  },
  {
    date: "2016-03-15",
    travel: 5,
    hold: 5,
    title: "Zug 37",
    text: `AlphaGo besiegt den Go-Meister Lee Sedol. Seinen berühmtesten Zug halten Fachleute zuerst für einen Fehler. ${reachOf("AlphaGo Lee")} weit sind wir jetzt, jenseits des Saturn.`,
    sources: [
      { label: "Google DeepMind", url: "https://deepmind.google/blog/10-years-of-alphago/" },
    ],
  },
  {
    date: getModel("AlphaFold 2").date,
    travel: 4.5,
    hold: 5,
    title: "Ein Rätsel des Lebens",
    text: "AlphaFold 2 sagt voraus, welche Form Proteine annehmen. Daran hat die Biologie Jahrzehnte geforscht. Vier Jahre später bekommen zwei der Köpfe dahinter den Nobelpreis für Chemie.",
    sources: [
      {
        label: "Nobelpreis für Chemie 2024",
        url: "https://www.nobelprize.org/prizes/chemistry/2024/press-release/",
      },
    ],
  },
  {
    date: "2022-11-30",
    travel: 3.5,
    hold: 5,
    title: "Alle reden mit",
    text: `ChatGPT erscheint. Als Vergleich aus derselben Modellfamilie reicht GPT-3.5 (davinci-002) ${reachOf("GPT-3.5 (davinci-002)")} weit. Im Juni 2026 nutzten laut Microsoft ${formatPercent(USAGE_WORLD)} der 15- bis 64-Jährigen generative KI.`,
    sources: [
      { label: "OpenAI", url: "https://openai.com/index/chatgpt/" },
      { label: "Microsoft, Juni 2026", url: USAGE_SOURCE },
    ],
  },
  {
    date: latest.date,
    travel: 7,
    hold: 6,
    title: latestReach,
    text: `So weit reicht ${latest.name}, der höchste Schätzwert unserer Sammlung. Licht, das 2026 aus dieser Ferne ankommt, ging etwa ${departure} auf die Reise. Begonnen hat alles mit einem Millimeter.`,
    sources: [{ label: "Epoch AI", url: "https://epoch.ai/data/ai-models" }],
  },
  {
    date: MODELS.at(-1)?.date ?? toIsoDate(LATEST_RECORD.year),
    travel: 5,
    hold: 9.5,
    title: "Und der Mensch?",
    text: `Jeder Punkt ist eines von ${formatNumber(MODELS.length)} KI-Modellen, alle von Menschen erdacht. Dein Gehirn läuft mit rund 20 Watt. Das Training von ${latest.name} brauchte geschätzt so viel Leistung wie ${formatLargeNumber(toBrains(LATEST_POWER))} Gehirne.`,
    hint: "Jeder Punkt hat einen Namen. Tipp einen an.",
    sources: [
      { label: "PNAS", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8364152/" },
      { label: "Epoch AI", url: "https://epoch.ai/data/ai-models" },
    ],
  },
];
