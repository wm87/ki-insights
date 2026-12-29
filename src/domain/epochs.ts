import type { Source } from "./milestones";

export interface HistoryEvent {
  readonly year: number;
  readonly title: string;
  readonly text: string;
  /** The original work where there is one, otherwise the best source. */
  readonly source: Source;
}

export interface Epoch {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly title: string;
  readonly summary: string;
  readonly events: readonly HistoryEvent[];
}

/**
 * Both years are right, and both appear in the app. The journey and the data of Epoch AI begin with
 * the design, the history lists the year in which everybody could see it.
 */
export const PERCEPTRON_YEARS = "1957 entworfen, 1958 öffentlich vorgeführt";

/** The usual division into periods. The borders are a convention, not a fact. */
export const EPOCHS: readonly Epoch[] = [
  {
    id: "foundations",
    from: 1950,
    to: 1969,
    title: "Grundlagen",
    summary: "Aus einer philosophischen Frage wird ein Forschungsgebiet mit eigenem Namen.",
    events: [
      {
        year: 1950,
        title: "Kann eine Maschine denken?",
        text: "Alan Turing ersetzt die Frage durch einen Test: Lässt sich im schriftlichen Gespräch Mensch von Maschine unterscheiden?",
        source: {
          label: "Turing: Computing Machinery and Intelligence. Mind 59",
          url: "https://academic.oup.com/mind/article/LIX/236/433/986238",
        },
      },
      {
        year: 1956,
        title: "Die Dartmouth-Tagung",
        text: "Im Sommer 1956 findet in Dartmouth ein Forschungsprojekt zur KI statt. Schon 1955 verwenden John McCarthy und seine Kollegen im Antrag den Begriff „Artificial Intelligence“.",
        source: {
          label: "McCarthy und andere: Dartmouth-Antrag 1955. AI Magazine 27",
          url: "https://doi.org/10.1609/aimag.v27i4.1904",
        },
      },
      {
        year: 1958,
        title: "Das Perceptron",
        text: `${PERCEPTRON_YEARS}: Das künstliche Neuron von Frank Rosenblatt lernt aus Beispielen. Sein Training ist der eine Millimeter, mit dem unser Maßstab beginnt.`,
        source: {
          label: "Rosenblatt: The Perceptron. Psychological Review 65",
          url: "https://doi.org/10.1037/h0042519",
        },
      },
      {
        year: 1966,
        title: "ELIZA",
        text: "Joseph Weizenbaums Programm ahmt mit einfachen Regeln ein Gespräch nach. Manche Menschen vertrauen sich ihm an.",
        source: {
          label: "Weizenbaum: ELIZA. Communications of the ACM 9",
          url: "https://doi.org/10.1145/365153.365168",
        },
      },
    ],
  },
  {
    id: "winter",
    from: 1969,
    to: 1986,
    title: "Ernüchterung",
    summary: "Versprechen bleiben unerfüllt, Geldgeber ziehen sich zurück: der erste „KI-Winter“.",
    events: [
      {
        year: 1969,
        title: "Die Grenzen einfacher Netze",
        text: "Marvin Minsky und Seymour Papert beweisen, was einlagige Perceptrons grundsätzlich nicht können.",
        source: {
          label: "Minsky, Papert: Perceptrons. MIT Press",
          url: "https://mitpress.mit.edu/9780262630221/perceptrons/",
        },
      },
      {
        year: 1973,
        title: "Der Lighthill-Bericht",
        text: "Ein Gutachten für den britischen Forschungsrat stellt der KI ein schlechtes Zeugnis aus. Großbritannien kürzt die Förderung.",
        source: {
          label: "Lighthill: Artificial Intelligence, A General Survey",
          url: "https://www.chilton-computing.org.uk/inf/literature/reports/lighthill_report/p001.htm",
        },
      },
    ],
  },
  {
    id: "return",
    from: 1986,
    to: 2012,
    title: "Rückkehr der Netze",
    summary: "Neue Lernverfahren und schnellere Rechner machen mehrschichtige Netze brauchbar.",
    events: [
      {
        year: 1986,
        title: "Lernen durch Rückwärtsrechnen",
        text: "David Rumelhart, Geoffrey Hinton und Ronald Williams zeigen, wie Fehler ein mehrschichtiges Netz trainieren.",
        source: {
          label: "Rumelhart und andere: Back-propagating errors. Nature 323",
          url: "https://doi.org/10.1038/323533a0",
        },
      },
      {
        year: 1989,
        title: "Handschrift lesen",
        text: "Ein Netz von Yann LeCun und Kollegen erkennt handgeschriebene Postleitzahlen.",
        source: {
          label: "LeCun und andere, 1989",
          url: "https://ieeexplore.ieee.org/document/6795724",
        },
      },
      {
        year: 1997,
        title: "Gedächtnis und Schach",
        text: "Sepp Hochreiter und Jürgen Schmidhuber stellen LSTM vor. Damit können Netze Informationen über viele Schritte hinweg behalten. Im selben Jahr besiegt Deep Blue den Schachweltmeister, allerdings ohne neuronales Netz.",
        source: {
          label: "Hochreiter, Schmidhuber: LSTM. Neural Computation 9",
          url: "https://doi.org/10.1162/neco.1997.9.8.1735",
        },
      },
    ],
  },
  {
    id: "deep",
    from: 2012,
    to: 2017,
    title: "Tiefes Lernen",
    summary: "Grafikchips und große Datensammlungen führen zum Durchbruch bei Bildern und Spielen.",
    events: [
      {
        year: 2012,
        title: "AlexNet",
        text: "Ein tiefes Netz gewinnt den Bildwettbewerb ImageNet mit großem Abstand. Die Fachwelt schwenkt um.",
        source: {
          label: "Krizhevsky und andere: ImageNet Classification. NeurIPS 2012",
          url: "https://proceedings.neurips.cc/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html",
        },
      },
      {
        year: 2016,
        title: "AlphaGo",
        text: "Ein lernendes System besiegt Lee Sedol, einen der besten Go-Spieler der Welt.",
        source: {
          label: "Google DeepMind: 10 Jahre AlphaGo",
          url: "https://deepmind.google/blog/10-years-of-alphago/",
        },
      },
    ],
  },
  {
    id: "language",
    from: 2017,
    to: 2027,
    title: "Große Sprachmodelle",
    summary: "Eine neue Bauweise macht Sprache lernbar. KI verlässt das Labor.",
    events: [
      {
        year: 2017,
        title: "Der Transformer",
        text: "Acht Forschende bei Google stellen die Bauweise vor, auf der ChatGPT, Claude und Gemini beruhen.",
        source: {
          label: "Vaswani und andere: Attention Is All You Need",
          url: "https://arxiv.org/abs/1706.03762",
        },
      },
      {
        year: 2020,
        title: "GPT-3",
        text: "OpenAI zeigt, dass ein großes Sprachmodell Aufgaben aus wenigen Beispielen im Text ableitet.",
        source: {
          label: "Brown und andere: Few-Shot Learners",
          url: "https://arxiv.org/abs/2005.14165",
        },
      },
      {
        year: 2022,
        title: "ChatGPT",
        text: "Am 30. November macht OpenAI ein Sprachmodell als Gesprächspartner für alle zugänglich.",
        source: { label: "OpenAI", url: "https://openai.com/index/chatgpt/" },
      },
      {
        year: 2024,
        title: "Nobelpreise und Gesetz",
        text: "Der Physik-Nobelpreis geht an John Hopfield und Geoffrey Hinton, ein halber Chemie-Nobelpreis an die Köpfe hinter AlphaFold. In der EU tritt das KI-Gesetz in Kraft.",
        source: {
          label: "Nobelpreis für Physik 2024",
          url: "https://www.nobelprize.org/prizes/physics/2024/press-release/",
        },
      },
      {
        year: 2026,
        title: "Die EU verschiebt Pflichten",
        text: "Für Hochrisiko-KI nach Anhang III gelten die neuen EU-Pflichten ab 2. Dezember 2027. Für Hochrisiko-KI in Produkten nach Anhang I ist es der 2. August 2028.",
        source: {
          label: "EU-Kommission zum KI-Omnibus",
          url: "https://digital-strategy.ec.europa.eu/en/news/ai-omnibus-enters-force",
        },
      },
    ],
  },
];
