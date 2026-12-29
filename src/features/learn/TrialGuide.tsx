import { FlaskConical, ChevronDown } from "lucide-react";
import type { ExhibitId } from "../../domain/learning/exhibits";

const trials: Record<ExhibitId, readonly [string, string, string]> = {
  earth: [
    "Wie entsteht die Kugel?",
    "Warte, bis die Orte ihre Position gefunden haben. Wähle dann „Entfernungen einer flachen Karte“.",
    "Vergleiche die Formen. Welche Information über die Erde steckt schon in den Entfernungen?",
  ],
  net: [
    "Erkennt das Netz eine gedrehte Ziffer?",
    "Wähle nach dem Training eine Ziffer aus und drehe sie. Beobachte die zehn möglichen Antworten.",
    "Achte auf den Winkel, bei dem eine andere Antwort die Führung übernimmt.",
  ],
  error: [
    "Wie groß darf ein Lernschritt sein?",
    "Probiere einen kleinen und einen großen Wert für die Schrittweite aus. Vergleiche die Antwort vor und nach der Korrektur.",
    "Prüfe auch die anderen Ziffern in der Tabelle. Eine einzelne bessere Antwort kann das Gesamtergebnis verschlechtern.",
  ],
};
export function TrialGuide({ id }: { id: ExhibitId }) {
  const [title, action, question] = trials[id];
  return (
    <details className="trial-guide">
      <summary>
        <FlaskConical aria-hidden size={18} />
        Selbst ausprobieren
        <ChevronDown aria-hidden size={16} />
      </summary>
      <div>
        <strong>{title}</strong>
        <p>{action}</p>
        <p>{question}</p>
      </div>
    </details>
  );
}
