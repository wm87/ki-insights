import { useState } from "react";
import { FIRST_YEAR, LAST_YEAR, parseYear } from "../../app/appState";
import type { ViewProps } from "../../app/viewProps";
import { EPOCHS } from "../../domain/epochs";
import { describeDistance } from "../../domain/landmarks";
import { MODELS } from "../../domain/models";
import { LATEST_RECORD, RECORDS } from "../../domain/records";
import { decadesToMetres } from "../../domain/scale";
import { formatDate, formatDistance, formatLargeNumber, formatNumber } from "../../lib/format";
import { DataTable } from "../../ui/charts/DataTable";
import { PanelHeader } from "../../ui/PanelHeader";
import { ShareButton } from "../../ui/ShareButton";
import { HistoryChart } from "./HistoryChart";
import { getYearFacts } from "./yearFacts";

export default function HistoryView({ state, update }: ViewProps) {
  const { year } = state;
  const facts = getYearFacts(year);
  const [draft, setDraft] = useState<string | null>(null);
  const setYear = (next: number) => {
    update({ year: next });
  };
  const reach = decadesToMetres(facts.record.decades);
  const isLatest = facts.growth < 1.5;
  const era = EPOCHS.find(({ from, to }) => year >= from && year < to);

  return (
    <>
      <section aria-label="Vergleichsjahr" className="panel year-panel">
        <div className="year-tools">
          <div className="year-context">{era?.title}</div>
          <div className="year-input">
            <label htmlFor="year">Vergleichsjahr</label>
            <input
              id="year"
              inputMode="numeric"
              maxLength={4}
              onBlur={() => {
                setDraft(null);
              }}
              onChange={({ target }) => {
                setDraft(target.value);
                const next = parseYear(target.value);
                if (next !== null) setYear(next);
              }}
              type="text"
              value={draft ?? year}
            />
            <input
              aria-label="Vergleichsjahr auswählen"
              max={LAST_YEAR}
              min={FIRST_YEAR}
              onChange={({ target }) => {
                setDraft(null);
                setYear(target.valueAsNumber);
              }}
              type="range"
              value={year}
            />
          </div>
          <div className="year-jumps" role="group" aria-label="Direkt zum Jahr">
            {[FIRST_YEAR, 1986, 1997, 2012, 2017, LAST_YEAR].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={year === value}
                onClick={() => {
                  setDraft(null);
                  setYear(value);
                }}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        <p aria-live="polite" className="year-sentence">
          {year === LAST_YEAR ? `Bis ${year}` : `Ende ${year}`} lag der Rekord bei{" "}
          <em>{formatLargeNumber(facts.record.model.compute ?? 0)}</em> Rechenschritten
          {isLatest ? (
            ". Das ist der aktuelle Höchststand in der Sammlung."
          ) : (
            <>
              . Heute ist er{" "}
              <strong>{formatLargeNumber(facts.growth).replace(" ", "\u00A0")}</strong> mal so hoch.
            </>
          )}
        </p>
      </section>

      <dl className="stat-grid">
        <div className="panel stat">
          <dt>Höchster Trainingsaufwand bis dahin</dt>
          <dd>{facts.record.model.name.replace(/ \(.*\)$/, "")}</dd>
        </div>
        <div className="panel stat">
          <dt>Im Maßstab der Zeitreise, {describeDistance(reach)}</dt>
          <dd>{formatDistance(reach)}</dd>
        </div>
        <div className="panel stat">
          <dt>Bemerkenswerte Modelle bis dahin</dt>
          <dd>
            {formatNumber(facts.modelCount)} <small>von {formatNumber(MODELS.length)}</small>
          </dd>
        </div>
      </dl>

      <section className="panel">
        <PanelHeader
          description="Höchster Rechenaufwand eines Trainings, logarithmisch. Die Zahlen oben sind die Epochen."
          title="Fünf Epochen"
        >
          <ShareButton key={year} />
        </PanelHeader>
        <HistoryChart year={year} />
        <div className="epoch-links">
          {EPOCHS.map(({ id, title }, index) => (
            <a
              key={id}
              href={`#epoch-${id}`}
              aria-current={id === era?.id ? "location" : undefined}
            >
              <span>0{index + 1}</span>
              {title}
            </a>
          ))}
        </div>
        <DataTable
          caption="Rekorde des Rechenaufwands"
          columns={["Modell", "Erschienen", "Rechenschritte", "Im Maßstab"]}
          rows={RECORDS.map(
            ({ model, decades }) =>
              [
                model.name,
                formatDate(model.date),
                formatLargeNumber(model.compute ?? 0),
                formatDistance(decadesToMetres(decades)),
              ] as const,
          )}
        />
        <p className="caveat">
          Schätzungen von <a href="https://epoch.ai/data/ai-models">Epoch AI</a>, zuletzt{" "}
          {LATEST_RECORD.model.name}. Rechenaufwand misst die Größe eines Trainings, nicht die
          Leistung des Modells.
        </p>
      </section>

      {EPOCHS.map(({ id, from, to, title, summary, events }, index) => (
        <section aria-labelledby={`epoch-${id}`} className="panel epoch" key={id}>
          <header>
            <span aria-hidden className="epoch-badge">
              {index + 1}
            </span>
            <div>
              <h2 id={`epoch-${id}`} tabIndex={-1}>
                {title}{" "}
                <span className="epoch-years">
                  {from} bis {to > LAST_YEAR ? "heute" : to}
                </span>
              </h2>
              <p>{summary}</p>
            </div>
          </header>
          <ol>
            {events.map(({ year: eventYear, title: eventTitle, text, source }) => (
              <li key={eventTitle}>
                {eventYear >= FIRST_YEAR && eventYear <= LAST_YEAR ? (
                  <button
                    type="button"
                    className="event-year"
                    aria-label={`Jahr ${String(eventYear)} vergleichen`}
                    onClick={() => {
                      setDraft(null);
                      setYear(eventYear);
                      document.getElementById("year")?.focus({ preventScroll: true });
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    {eventYear}
                  </button>
                ) : (
                  <span className="event-year">{eventYear}</span>
                )}
                <div>
                  <h3>{eventTitle}</h3>
                  <p>{text}</p>
                  <a className="reference" href={source.url}>
                    {source.label}
                  </a>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className="caveat">
        Die Einteilung in Epochen ist in der Literatur üblich, ihre Grenzen sind fließend. Verlinkt
        ist nach Möglichkeit die Originalarbeit.
      </p>
    </>
  );
}
