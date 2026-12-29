import type { StepResult } from "../../../domain/learning/oneStep";
import { GOOD_LOSS } from "../../../domain/learning/oneStep";
import { WINDOW_COUNT } from "../../../domain/learning/glassBall";
import { NUMBER_COUNT } from "../../../domain/learning/windowNet";
import { formatNumber, keepTogether } from "../../../lib/format";
import { LESSON, TEST_COUNT } from "../ball/ballTask";
import { describeNumber, describeWindow, nameDigit, sayNumber, sayShare } from "../ball/ballTexts";

const sayPercent = (share: number) => keepTogether(`${sayShare(share)} %`);

export const ERROR_TITLE = "Wie ein Netz aus einem Fehler lernt";

export const ERROR_LABELS = {
  step: "Einen Schritt lernen",
  size: "Schrittweite",
  nextError: "Nächster Fehler",
  reset: "Zurück zum Anfang",
  next: "Weiter zu den Sprachmodellen",
  details: "Was hier rechnet",
  sources: "Quellen",
  waiting: "Rechnet auf deinem Gerät",
  table: "Von 100 neuen Ziffern erkennt es",
  digit: "Ziffer",
  before: "Vorher",
  change: "Änderung",
  after: "Nachher",
  allDigits: "Alle",
  phases: "Was zu sehen ist",
} as const;

export const describeMistake = (said: number, share: number, digit: number): string =>
  `Das fertige Netz sieht diese Ziffer und sagt: ${nameDigit(said)}, zu ${sayPercent(share)} sicher. Falsch, es ist eine ${nameDigit(digit)}. Das wissen wir, weil unser Programm sie gezeichnet hat, und nur deshalb kann das Netz daraus lernen.`;

export const BACK_TEXT =
  "Jetzt wird zurückgerechnet. Die Korrektur läuft von der Antwort über die Drähte in die Fenster. Jede Zahl erfährt, in welche Richtung sie ein kleines Stück muss, damit der Fehler kleiner wird.";

/** Rounded up in the second figure, because the text says that no number has moved further. */
export function sayLargest(largest: number): string {
  if (!(largest > 0)) return "0";
  const places = Math.max(0, 1 - Math.floor(Math.log10(largest)));
  const scale = 10 ** places;
  return (Math.ceil(largest * scale - 1e-9) / scale).toLocaleString("de-DE", {
    maximumFractionDigits: places,
  });
}

/** `isShown` if the visitor has seen how the windows change, so that the text can say how strongly. */
export function describeStep(
  { after, moved, largest, factor }: StepResult,
  isShown: boolean,
): string {
  const share = after.shares[after.digit] ?? 0;
  const drawn = isShown
    ? ` Damit du das siehst, zeigen wir die Änderung ${formatNumber(factor)}-mal so stark.`
    : "";
  return `Jetzt sagt es ${nameDigit(after.digit)}, zu ${sayPercent(share)} sicher. Geändert haben sich ${formatNumber(moved)} von ${formatNumber(NUMBER_COUNT)} Zahlen, keine um mehr als ${sayLargest(largest)}.${drawn}`;
}

/** What the step was worth. Follows the numbers alone, never the place of the slider. */
export function judgeStep(
  { after, allAfter, sameDigit, sameShare }: StepResult,
  digit: number,
  allAtStart: number,
): string {
  if (sameShare > 0.8) {
    return `Jetzt sagt es zu ${sayShare(sameShare)} von 100 Ziffern dasselbe: ${nameDigit(sameDigit)}.`;
  }
  if (after.digit !== digit) {
    return "So ein winziger Schritt ändert fast nichts. Es bräuchte viele davon.";
  }
  if (allAtStart - allAfter < GOOD_LOSS) {
    return `Diese Ziffer stimmt jetzt, und die anderen leiden kaum: Von 100 neuen Ziffern erkennt es noch ${sayShare(allAfter)}.`;
  }
  return `Zu viel auf einmal. Diese Ziffer sitzt, aber von 100 neuen erkennt es nur noch ${sayShare(allAfter)}. Wer aus einem einzigen Fehler zu viel lernt, vergisst den Rest.`;
}

export const WHOLE_TEXT = `So hat dieses Netz gelernt: ${formatNumber(LESSON.steps)} Schritte, jeder aus ${LESSON.batch} Ziffern zugleich. Deshalb zieht kein einzelner Fehler alles an sich.`;
export const COLUMNS_TEXT = "Die Säulen zeigen, wie viele Ziffern jeder Sorte es noch erkennt.";
export const LANGUAGE_TEXT =
  "Nach demselben Prinzip lernen Sprachmodelle, vom kleinen Netz des Jahres 2003 bis heute. Nur die Frage ist eine andere: Welches Wort kommt als Nächstes? Jedes falsch vorhergesagte Wort ist ein Fehler, der zurückläuft.";

/** The size of a step with two figures, for example 0,010 and 0,24. */
export const saySize = (size: number): string =>
  size.toLocaleString("de-DE", { minimumSignificantDigits: 2, maximumSignificantDigits: 2 });
export const describeSize = (size: number, all: number): string =>
  `${saySize(size)}: ${sayShare(all)} von 100 richtig`;

export const ERROR_DETAILS: readonly string[] = [
  "Das Verfahren heißt Rückwärtsrechnen, auf Englisch Backpropagation. 1986 machten es David Rumelhart, Geoffrey Hinton und Ronald Williams bekannt. Die Rechenidee ist älter: Seppo Linnainmaa beschrieb sie 1970.",
  "Die Autoren schrieben schon 1986, dass ihr Verfahren in dieser Form kein glaubwürdiges Modell für das Lernen im Gehirn ist.",
  "Der Schritt hier ist der einfachste, den es gibt: jede Zahl minus Schrittweite mal Steigung. Im Training davor merkte sich das Netz zusätzlich frühere Schritte. Dieses Verfahren heißt Adam.",
  `Getestet wird nach jedem Schritt mit ${formatNumber(TEST_COUNT)} Ziffern, die das Netz im Training nie gesehen hat. Auch die falsch erkannte Ziffer stammt daraus.`,
  "Drei Arten zu lernen werden oft unterschieden: mit richtigen Antworten wie hier, aus der Struktur von Daten und durch Belohnung. Die Erde lernte aus vorgegebenen Entfernungen. Lernen durch Belohnung findest du bei den Sprachmodellen in den Jahren 2022 und 2024.",
];

export const ERROR_SOURCES: readonly { readonly label: string; readonly url: string }[] = [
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
    label: "Sutton, Barto: Reinforcement Learning, 2. Auflage, Kapitel 1.1",
    url: "https://web.stanford.edu/class/psych209/Readings/SuttonBartoIPRLBook2ndEd.pdf",
  },
];

/** The answer to the question what the step has cost, as short as possible for screen readers. */
export const describeAll = (all: number): string =>
  `Von 100 neuen Ziffern erkennt es ${sayShare(all)}.`;

/** One of the numbers of a window before and after the step. */
export const describeNumberChange = (cell: number, before: number, after: number): string =>
  before === after
    ? describeNumber(cell, before)
    : `${describeNumber(cell, before)}, nach dem Schritt ${sayNumber(after)}`;

/** The largest change in one window, for whoever cannot point at its cells. */
export function describeWindowChange(
  { windows, numbers, factor }: StepResult,
  window: number,
): string {
  let most = 0;
  let cell = -1;
  for (let place = window; place < windows.length; place += WINDOW_COUNT) {
    if (Math.abs(windows[place] ?? 0) <= most) continue;
    most = Math.abs(windows[place] ?? 0);
    cell = (place - window) / WINDOW_COUNT;
  }
  const name = describeWindow(window);
  if (cell < 0) {
    return `${name} blieb bei dieser Ziffer dunkel. Deshalb hat es zum Fehler nichts beigetragen, und seine Zahlen bleiben, wie sie sind.`;
  }
  const after = numbers[cell * WINDOW_COUNT + window] ?? 0;
  const before = after - (windows[cell * WINDOW_COUNT + window] ?? 0);
  return `${name} ändert sich am stärksten in Zelle ${cell + 1}: vorher ${sayNumber(before)}, nachher ${sayNumber(after)}. Warme Zellen wachsen, dunkle schrumpfen, gezeigt ${formatNumber(factor)}-mal so stark.`;
}
