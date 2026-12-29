import { geoDistance } from "d3-geo";
import type { Source } from "../../../domain/milestones";
import { EARTH_RADIUS } from "../../../domain/landmarks";
import { PLACES } from "../../../domain/learning/places";
import { KILOMETRE } from "../../../domain/scale";
import { describeLength } from "../../../domain/trainingLength";
import { formatDuration, formatNumber } from "../../../lib/format";
import type { EarthBrief } from "./earthTask";

/** Keeps a number and its unit on the same line. */
const KM = "\u00A0Kilometer";

/** Of the same two places whose distance the machine really gets. */
function measureExample(): number {
  const [berlin, rome] = PLACES;
  if (!berlin || !rome) return 0;
  const angle = geoDistance([berlin.longitude, berlin.latitude], [rome.longitude, rome.latitude]);
  return (angle * EARTH_RADIUS) / KILOMETRE;
}

const seconds = (value: number) => formatDuration(value / 60);

export const EARTH_TEXTS = {
  heading: "Niemand hat ihr gesagt, dass die Erde rund ist",
  text: `Diese Maschine hat nie eine Karte gesehen. Sie bekam nur Entfernungen, zum Beispiel: Berlin und Rom, ${formatNumber(measureExample())}${KM}. Jeder Ort bekam drei Zufallszahlen. Dann hat sie die Zahlen so angepasst, dass die berechneten Entfernungen möglichst gut zu den Vorgaben passen.`,
  threads: "Orange Fäden zeigen Entfernungen, die noch nicht passen.",
  waiting: "Rechnet auf deinem Gerät",
  pullButton: "Berlin verschieben",
  pullHint: "Zieh Berlin auf die andere Seite und lass los.",
  flatButton: "Entfernungen einer flachen Karte",
  flatResult:
    "Dieselbe Maschine, dieselbe Rechnung. Nur die Entfernungen stammen jetzt von einer flachen Karte. Heraus kommt eine flache Welt. Sie findet, was in den Daten steckt. Ob es wahr ist, weiß sie nicht.",
  fewButton: "Im Schnitt 10 Entfernungen je Ort",
  fewResult:
    "Mit durchschnittlich 10 statt 40 Entfernungen je Ort bleibt das Netz bei diesem Start in einem Knäuel stecken. Lernen kann stecken bleiben.",
  nearButton: "Ungefähr richtig anfangen",
  againButton: "Noch einmal",
  mirrored:
    "Diesmal ist die Erde spiegelverkehrt. Für Entfernungen ist das gleich gut, und mehr hat die Maschine nicht bekommen.",
  failed:
    "Dieser Anfang ist misslungen. Einige Orte stecken an der falschen Stelle fest. Auch das gehört zum Lernen. Versuch es noch einmal.",
  bridge:
    "So ordnen auch Sprachmodelle ihre Wörter: als Punkte in einem Raum. Bei GPT-3 mit 175 Milliarden Parametern sind es 12.288\u00A0Zahlen je Textstück statt drei. 2023 fanden Forschende in Llama\u00A02 sogar die Lage echter Orte wieder.",
  next: "Weiter: Wie sieht so ein Netz von innen aus?",
  placeLabel: "Ort wählen",
  noPlace: "Kein Ort gewählt",
  turnLeft: "Nach links drehen",
  turnRight: "Nach rechts drehen",
  stills: "Vier Zwischenstände derselben Rechnung",
} as const;

export const describeGiven = ({ pairs, places }: EarthBrief) =>
  `Das bekam sie: ${formatNumber(pairs)} Entfernungen zwischen ${formatNumber(places)} Orten.`;

export const describeFound = (median: number) =>
  `Das fand sie: eine Kugel. Die Hälfte der Orte liegt höchstens ${formatNumber(median)}${KM} neben der wahren Stelle.`;

export const describeStep = (step: number, last: number, median: number) =>
  `Runde ${formatNumber(step)} von ${formatNumber(last)}. Typischer Fehler: ${formatNumber(median)}${KM}.`;

export const describeEnd = (time: number) =>
  `Fertig nach ${seconds(time)} Rechenzeit auf deinem Gerät.`;

export const describePull = (before: number, steps: number, after: number) =>
  `Berlin lag ${formatNumber(before)}${KM} falsch. Nach ${formatNumber(steps)} Runden sind es noch ${formatNumber(after)}. Niemand hat es zurückgelegt. Nur seine Entfernungen passten nicht mehr.`;

export const describeNear = (mean: number) =>
  `Dieselben Entfernungen, im Schnitt 10 je Ort. Nur haben wir ihr diesmal einen ungefähren Anfang verraten. Jetzt stimmt die Welt am Ende, im Mittel auf ${formatNumber(mean)}${KM}. Es kommt also nicht nur auf die Beispiele an, sondern auch auf den Anfang.`;

export const describeMiss = (error: number) => `liegt ${formatNumber(error)}\u00A0km daneben`;

/** A place without a name: "Ort bei 12° N, 8° O". */
export function describePlace(longitude: number, latitude: number): string {
  const [north, east] = [Math.round(latitude), Math.round(longitude)];
  const say = (degrees: number, plus: string, minus: string) =>
    `${Math.abs(degrees)}°\u00A0${degrees < 0 ? minus : plus}`;
  return `Ort bei ${say(north, "N", "S")}, ${say(east, "O", "W")}`;
}

/** What the film takes for all steps, in seconds. A slower machine needs longer than that. */
const FILM_SECONDS = 6;

/** For whoever wants to know more. `time` is what the learning has taken here, if it is over. */
export function listDetails(brief: EarthBrief, time: number | null): readonly string[] {
  const { batch, first, last, numbers, operationsPerStep } = brief;
  const film = "Der Film zeigt echte Zwischenstände.";
  const pace =
    time === null
      ? ""
      : ` Dein Gerät hat dafür ${seconds(time)} gerechnet${time < FILM_SECONDS ? ", gezeigt werden sie langsamer" : ""}.`;
  return [
    `Was hier rechnet: drei Zahlen je Ort und ein sehr kleines Netz aus acht Neuronen, das aus dem Abstand zweier Punkte eine Entfernung macht. Zusammen ${formatNumber(numbers)} Zahlen.`,
    `In jeder Runde vergleicht die Maschine ${formatNumber(batch)} bekannte Entfernungen mit ihrer eigenen Antwort. Aus dem Fehler folgt, wohin jede Zahl ein kleines Stück muss. Das heißt Gradientenabstieg.`,
    "Norden ist oben, weil wir das Bild so drehen. Die Maschine kennt kein Oben. Von uns stammt auch die Entscheidung für drei Zahlen je Ort.",
    "Im Bild sind nur die Orte. Wo du eine Küste siehst, liegen die Punkte richtig nebeneinander, mehr nicht. Dass die Orte an der Küste heller sind, stammt von uns. Ein Punkt leuchtet erst ganz, wenn er weniger als 350\u00A0Kilometer neben der wahren Stelle liegt.",
    `${film}${pace}`,
    `${describeLength(operationsPerStep * (last - first))} Gezählt sind plus, minus, mal, geteilt und Wurzel.`,
    "Die Orte stammen von Natural Earth. Orte südlich von 60 Grad Süd fehlen, also auch die Antarktis.",
    "Fachlich ist das metrisches Lernen mit bekannten Entfernungen. Es ist nicht ganz ohne Lehrer: Die Entfernungen sind der Lehrer.",
  ];
}

export const EARTH_SOURCES: readonly Source[] = [
  {
    label: "Gurnee, Tegmark: Language Models Represent Space and Time, 2023",
    url: "https://arxiv.org/abs/2310.02207",
  },
  {
    label: "Brown und andere: Language Models are Few-Shot Learners, 2020, Tabelle 2.1",
    url: "https://arxiv.org/abs/2005.14165",
  },
  { label: "Natural Earth", url: "https://www.naturalearthdata.com/" },
];
