export const PARTS = ["think", "see", "hear", "speak", "feel", "compute", "act"] as const;
export type Part = (typeof PARTS)[number];

export const ACTIONS = ["wave", "laugh", "dance", "turn", "paint", "sleep"] as const;
export type Action = (typeof ACTIONS)[number];

/** What the robot is doing right now. */
export type Mood = "idle" | Part | Action;

export interface Lesson {
  readonly part: Part;
  /** Names the spot on the robot. */
  readonly spot: string;
  readonly title: string;
  /** What the robot says when somebody touches this spot. */
  readonly bubble: string;
  readonly text: string;
  readonly caution: string;
  /** Centre and size of the sensitive area in percent of the picture. */
  readonly area: readonly [x: number, y: number, width: number, height: number];
}

export const LESSONS: readonly Lesson[] = [
  {
    part: "think",
    spot: "Antenne",
    title: "Denken: das nächste Wort",
    bubble: "Hmm … was kommt wohl als Nächstes?",
    text: "Viele Sprachmodelle schätzen, wie wahrscheinlich der nächste Textbaustein ist. Sie wählen einen aus und rechnen weiter. So ein Baustein kann auch nur ein Wortteil sein.",
    caution: "Was gut klingt, muss nicht stimmen.",
    area: [50, 5.5, 20, 13],
  },
  {
    part: "see",
    spot: "Augen",
    title: "Sehen: ein Raster aus Zahlen",
    bubble: "Ich zeige dir, wie eine KI Bilder erkennt.",
    text: "Ein Bild lässt sich als Raster aus Farbwerten darstellen. Ein trainiertes Netz kann darin Gesichtsmuster erkennen. Ich selbst greife hier auf keine Kamera zu.",
    caution:
      "Sind manche Gruppen in den Trainingsdaten selten, kann die Erkennung für sie schlechter funktionieren.",
    area: [50, 28.8, 34, 10],
  },
  {
    part: "hear",
    spot: "Ohr",
    title: "Hören: Schall wird Text",
    bubble: "Psst, ich bin ganz Ohr.",
    text: "Spracherkennung verarbeitet viele Tausend Messwerte pro Sekunde und schätzt, was gesagt wurde. Hier in der App höre ich nicht mit.",
    caution: "Lärm und Dialekt machen es mir schwer.",
    area: [79.5, 29, 11, 15],
  },
  {
    part: "speak",
    spot: "Mund",
    title: "Sprechen: überzeugend, nicht allwissend",
    bubble: "Ich rede gern. Manchmal auch Unsinn.",
    text: "Ich antworte flüssig und freundlich, auch wenn ich mich irre. Erfundenes nennt die Forschung Halluzination.",
    caution: "Prüfe Wichtiges immer an einer zweiten Quelle.",
    area: [50, 38, 22, 8.6],
  },
  {
    part: "feel",
    spot: "Herz",
    title: "Fühlen: davon lesen ist nicht erleben",
    bubble: "Das Herz ist nur aufgemalt.",
    text: "Ich kann über Liebe schreiben, weil Menschen darüber geschrieben haben. Einen Beleg, dass ich dabei etwas empfinde, gibt es nicht.",
    caution: "Ich ersetze keinen Menschen, der dir zuhört.",
    area: [37.5, 52.5, 11, 9],
  },
  {
    part: "compute",
    spot: "Bauch",
    title: "Rechnen: malnehmen und zusammenzählen",
    bubble: "Milliarden Rechnungen, kein Zaubertrick!",
    text: "Für eine Antwort können große Sprachmodelle Milliarden Rechenschritte brauchen. Spezielle Chips führen viele davon parallel aus.",
    caution: "Das kostet Strom. Dein Gehirn kommt mit rund 20 Watt aus.",
    area: [50, 64.8, 32, 17],
  },
  {
    part: "act",
    spot: "Hand",
    title: "Handeln: vom Gespräch zur Tat",
    bubble: "Gib mir eine Aufgabe!",
    text: "Ein KI-Agent kann mit passenden Werkzeugen und Berechtigungen Dateien bearbeiten oder Termine buchen. Ich führe hier nur vor, wie das Prinzip funktioniert.",
    caution: "Je mehr ich darf, desto wichtiger ist, dass du kontrollierst.",
    area: [18.5, 79.5, 16, 15],
  },
];

export const ACTION_LABELS: Record<Action, { readonly button: string; readonly bubble: string }> = {
  wave: { button: "Winken", bubble: "Hallo! Schön, dass du da bist." },
  laugh: { button: "Lachen", bubble: "Hihi, das kitzelt!" },
  dance: { button: "Tanzen", bubble: "Eins, zwei, Cha-Cha-Cha!" },
  turn: { button: "Drehen", bubble: "So sehe ich von hinten aus." },
  paint: { button: "Malen", bubble: "Aus Rauschen wird ein Bild." },
  sleep: { button: "Schlafen", bubble: "Zzz … Weck mich mit einem Fingertipp." },
};
