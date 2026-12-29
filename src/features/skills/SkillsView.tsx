import type { ViewProps } from "../../app/viewProps";
import { BRAIN_SOURCE, BRAIN_WATTS, LATEST_POWER } from "../../domain/energy";
import { HORIZONS, RELIABILITIES, type Reliability } from "../../domain/horizons";
import { MILESTONES } from "../../domain/milestones";
import { getModel } from "../../domain/models";
import { LATEST_RECORD } from "../../domain/records";
import { formatDate, formatDuration, formatMonth, formatNumber } from "../../lib/format";
import { DataTable } from "../../ui/charts/DataTable";
import { PanelHeader } from "../../ui/PanelHeader";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { BrainDots, BRAINS_PER_DOT } from "./BrainDots";
import { HorizonChart } from "./HorizonChart";

const RELIABILITY_LABELS: Record<Reliability, string> = {
  half: "Jeder zweite Versuch klappt",
  most: "Vier von fünf klappen",
};

export default function SkillsView({ state, update }: ViewProps) {
  const { reliability } = state;
  const first = HORIZONS[0];
  const latest = HORIZONS.at(-1);
  const gpt4Power = getModel("GPT-4 (Mar 2023)").power;

  return (
    <>
      {first && latest && (
        <section className="skill-comparison">
          <div>
            <p className="data-label">Aufgabendauer für Fachleute</p>
            <h2>Wie zuverlässig muss die KI sein?</h2>
            <SegmentedControl
              label="Zuverlässigkeit"
              onChange={(value) => {
                update({ reliability: value });
              }}
              options={RELIABILITIES.map((value) => ({ value, label: RELIABILITY_LABELS[value] }))}
              value={reliability}
            />
          </div>
          <div className="skill-results" aria-live="polite">
            {[first, latest].map((item) => (
              <div key={item.date}>
                <span>{formatMonth(item.date)}</span>
                <strong>{formatDuration(item[reliability].minutes)}</strong>
                <small>{item.name}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <PanelHeader
          description="So lange brauchen Fachleute für Aufgaben, bei denen das Modell die gewählte Erfolgsquote voraussichtlich erreicht."
          title="Wie lang darf die Aufgabe sein?"
        />
        <HorizonChart reliability={reliability} />
        <p className="caveat">
          {latest && (
            <>
              Für {latest.name} reicht das 95-%-Intervall von{" "}
              {formatDuration(latest[reliability].low)} bis{" "}
              {formatDuration(latest[reliability].high)}.{" "}
            </>
          )}
          Die Auswahl folgt den damaligen Spitzenwerten bei 50 % Erfolg. Die Striche markieren
          95-%-Konfidenzintervalle. Die Aufgaben betreffen vor allem das Programmieren. METR warnt
          selbst: Der Wert heißt nicht, dass eine KI einem Menschen so viele Stunden Arbeit abnimmt.
          Diese Messreihe reicht bis April 2026. METR aktualisiert die Seite derzeit nicht mehr.{" "}
          <a href="https://metr.org/time-horizons/">METR, CC BY 4.0</a>
        </p>
        <DataTable
          caption="Länge der Aufgaben nach Modell"
          columns={["Modell", "Erschienen", "Jeder zweite klappt", "Vier von fünf klappen"]}
          rows={HORIZONS.map(
            ({ name, date, half, most }) =>
              [
                name,
                formatDate(date),
                formatDuration(half.minutes),
                formatDuration(most.minutes),
              ] as const,
          )}
        />
      </section>

      <section className="panel">
        <PanelHeader
          description="Fünf Vergleiche mit menschlichen Leistungen und die Grenzen der jeweiligen Tests."
          title="Mensch gegen Maschine"
        />
        <ol className="duels">
          {MILESTONES.flatMap(({ date, duel, source }) =>
            duel
              ? [
                  <li key={date}>
                    <span className="duel-year">{date.slice(0, 4)}</span>
                    <h3>{duel.skill}</h3>
                    <p>{duel.text}</p>
                    <p className="duel-limit">
                      <strong>Aber:</strong> {duel.limit}
                    </p>
                    <a href={source.url}>{source.label}</a>
                  </li>,
                ]
              : [],
          )}
        </ol>
      </section>

      <section className="panel">
        <PanelHeader
          description={`Dein Gehirn läuft mit rund ${BRAIN_WATTS} Watt, etwa wie eine kleine Lampe. Ein Punkt steht für ${formatNumber(BRAINS_PER_DOT)} Gehirne.`}
          title="Ein Gehirn, 20 Watt"
        />
        {gpt4Power !== null && <BrainDots name="GPT-4, 2023" watts={gpt4Power} />}
        <BrainDots name={`${LATEST_RECORD.model.name}, 2026`} watts={LATEST_POWER} />
        <p className="caveat">
          Leistung während des Trainings, geschätzt von{" "}
          <a href="https://epoch.ai/data/ai-models">Epoch AI</a>. Ein Training dauert Wochen oder
          Monate, ein Gehirn lernt ein Leben lang. Gehirn:{" "}
          <a href={BRAIN_SOURCE.url}>{BRAIN_SOURCE.label}</a>
        </p>
      </section>
    </>
  );
}
