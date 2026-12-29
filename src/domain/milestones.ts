export interface Source {
  readonly label: string;
  readonly url: string;
}

export interface Milestone {
  readonly date: string;
  readonly title: string;
  /** What people did better until then, and what happened. `null` where nobody lost. */
  readonly duel: { readonly skill: string; readonly text: string; readonly limit: string } | null;
  readonly source: Source;
}

/** Events that anybody can picture. Each one names its source. */
export const MILESTONES: readonly Milestone[] = [
  {
    date: "1958-07-07",
    title: "Perceptron",
    duel: null,
    source: {
      label: "Cornell University",
      url: "https://news.cornell.edu/stories/2019/09/professors-perceptron-paved-way-ai-60-years-too-soon",
    },
  },
  {
    date: "1997-05-11",
    title: "Schach",
    duel: {
      skill: "Schach",
      text: "Deep Blue von IBM gewinnt gegen Weltmeister Garri Kasparow mit 3,5 zu 2,5.",
      limit:
        "Deep Blue war auf Schach spezialisiert. Der Rechner kombinierte die Suche nach Zügen mit Regeln zur Bewertung von Stellungen.",
    },
    source: { label: "IBM", url: "https://www.ibm.com/history/deep-blue" },
  },
  {
    date: "2011-02-16",
    title: "Quizshow",
    duel: {
      skill: "Quizfragen",
      text: "Watson von IBM besiegt in der US-Show „Jeopardy!“ Ken Jennings und Brad Rutter.",
      limit: "Watson suchte in gespeicherten Texten. Ein Gespräch führen konnte er nicht.",
    },
    source: { label: "IBM", url: "https://www.ibm.com/history/watson-jeopardy" },
  },
  {
    date: "2015-02-06",
    title: "Bilder erkennen",
    duel: {
      skill: "Bilder erkennen",
      text: "Im ImageNet-Test fehlt die richtige Kategorie unter den fünf Vorschlägen des Microsoft-Systems bei 4,94\u00A0% der Fotos. Beim menschlichen Vergleich sind es geschätzt 5,1\u00A0%.",
      limit: "Gemessen an einem einzigen Test. Der Wert für den Menschen beruht auf 1.500 Fotos.",
    },
    source: { label: "He und andere, 2015", url: "https://arxiv.org/abs/1502.01852" },
  },
  {
    date: "2016-03-15",
    title: "Go",
    duel: {
      skill: "Go",
      text: "AlphaGo besiegt Lee Sedol. Zug 37 im zweiten Spiel halten Fachleute zuerst für einen Fehler.",
      limit: "Der Sieg belegt Können im Brettspiel Go. Andere Aufgaben wurden dabei nicht geprüft.",
    },
    source: {
      label: "Google DeepMind",
      url: "https://deepmind.google/blog/10-years-of-alphago/",
    },
  },
  {
    date: "2020-11-30",
    title: "Die Form der Proteine",
    duel: null,
    source: {
      label: "Nobelpreis für Chemie 2024",
      url: "https://www.nobelprize.org/prizes/chemistry/2024/press-release/",
    },
  },
  {
    date: "2022-11-30",
    title: "ChatGPT",
    duel: null,
    source: { label: "OpenAI", url: "https://openai.com/index/chatgpt/" },
  },
  {
    date: "2025-07-21",
    title: "Mathematik-Olympiade",
    duel: {
      skill: "Mathematik-Olympiade",
      text: "Gemini Deep Think löst fünf von sechs Aufgaben in 4,5 Stunden: 35 von 42 Punkten, genug für Gold.",
      limit:
        "Eine Aufgabe blieb ungelöst. Die Leistung entspricht der Goldgrenze, das Modell nahm außer Konkurrenz teil.",
    },
    source: {
      label: "Google DeepMind",
      url: "https://deepmind.google/blog/advanced-version-of-gemini-with-deep-think-officially-achieves-gold-medal-standard-at-the-international-mathematical-olympiad/",
    },
  },
];
