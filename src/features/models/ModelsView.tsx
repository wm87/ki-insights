import { Download } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { PERIODS } from "../../app/appState";
import type { ViewProps } from "../../app/viewProps";
import { findCountry } from "../../domain/countries";
import { toCsv } from "../../domain/csv";
import { describeDistance } from "../../domain/landmarks";
import { AREA_LABELS, AREAS } from "../../domain/areas";
import { CONFIDENCE_LABELS, MODELS, type Model } from "../../domain/models";
import { LATEST_RECORD } from "../../domain/records";
import { toMetres } from "../../domain/scale";
import { downloadCsv } from "../../lib/downloadCsv";
import {
  formatDate,
  formatDistance,
  formatLargeNumber,
  formatNumber,
  NOT_AVAILABLE,
} from "../../lib/format";
import { PanelHeader } from "../../ui/PanelHeader";
import { SearchField } from "../../ui/SearchField";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { filterModels } from "./filterModels";
import { ModelsChart } from "./ModelsChart";

const PAGE_SIZE = 20;
const PERIOD_LABELS = { all: "Seit 1950", recent: "Seit 2010" } as const;

function exportModels(models: readonly Model[]): void {
  const header = [
    "name",
    "organization",
    "date",
    "areas",
    "training_compute_flop",
    "confidence",
    "countries",
    "link",
  ];
  const rows = models.map((model) => [
    model.name,
    model.organization,
    model.date,
    model.areas.join(" "),
    model.compute,
    model.confidence,
    model.countries.join(" "),
    model.link,
  ]);
  downloadCsv("ki-insights-modelle.csv", toCsv(header, rows));
}

export default function ModelsView({ state, update }: ViewProps) {
  const { area, period } = state;
  const [query, setQuery] = useState("");
  const [sorting, setSorting] = useState("date");
  const [dismissed, setDismissed] = useState(false);
  const selected =
    MODELS.find((model) => model.name === state.model) ?? (dismissed ? null : LATEST_RECORD.model);
  const setSelected = (model: Model | null) => {
    setDismissed(model === null);
    update({ model: model?.name ?? null });
  };
  const [pageCount, setPageCount] = useState(1);
  const deferredQuery = useDeferredValue(query);
  const matches = useMemo(
    () =>
      filterModels(MODELS, area, deferredQuery).filter(
        (model) => period === "all" || model.year >= 2010,
      ),
    [area, deferredQuery, period],
  );
  const sorted = useMemo(() => {
    const result = [...matches].reverse();
    if (sorting === "compute") result.sort((a, b) => (b.compute ?? 0) - (a.compute ?? 0));
    if (sorting === "name")
      result.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    return result;
  }, [matches, sorting]);
  const shown = sorted.slice(0, pageCount * PAGE_SIZE);
  const estimated = matches.filter(({ compute }) => compute !== null).length;
  const active = selected && matches.includes(selected) ? selected : null;

  return (
    <>
      <section className="panel model-explorer">
        <PanelHeader
          description={`${formatNumber(matches.length)} Modelle, für ${formatNumber(estimated)} gibt es eine Schätzung des Rechenaufwands.`}
          title="Jeder Punkt ein Modell"
        >
          <SegmentedControl
            label="Zeitraum"
            onChange={(value) => {
              setPageCount(1);
              update({ period: value });
            }}
            options={PERIODS.map((value) => ({ value, label: PERIOD_LABELS[value] }))}
            value={period}
          />
        </PanelHeader>
        <div className="filter-bar">
          <label className="field">
            <span>Bereich</span>
            <select
              onChange={({ target }) => {
                setPageCount(1);
                update({ area: AREAS.find((entry) => entry === target.value) ?? null });
              }}
              value={area ?? ""}
            >
              <option value="">Alle Bereiche</option>
              {AREAS.map((entry) => (
                <option key={entry} value={entry}>
                  {AREA_LABELS[entry]}
                </option>
              ))}
            </select>
          </label>
          <SearchField
            label="Modell oder Firma suchen"
            onChange={(value) => {
              setPageCount(1);
              setQuery(value);
            }}
            placeholder="Modell oder Firma suchen"
            value={query}
          />
          <button
            className="button"
            onClick={() => {
              exportModels(sorted);
            }}
            disabled={!matches.length}
            type="button"
          >
            <Download aria-hidden size={16} />
            Als CSV laden
          </button>
        </div>
        {(query !== "" || area !== null || period !== "all") && (
          <button
            className="clear-models"
            type="button"
            onClick={() => {
              setQuery("");
              setPageCount(1);
              update({ area: null, period: "all" });
            }}
          >
            Alle Filter zurücksetzen
          </button>
        )}
        <div className="model-plot">
          <ModelsChart matches={matches} onSelect={setSelected} period={period} selected={active} />
          <p className="chart-key">
            <span>
              <span className="key-dot" data-kind="record" /> Rekord bei Erscheinen
            </span>
            <span>
              <span className="key-dot" data-kind="machine" /> übrige Modelle
            </span>
          </p>
        </div>
        <div aria-live="polite" id="model-selection" tabIndex={-1}>
          {active ? (
            <ModelCard model={active} />
          ) : (
            <p className="caveat">
              Wähle einen farbigen Punkt oder öffne die Details in der Liste.
            </p>
          )}
        </div>
      </section>

      <section className="panel">
        <PanelHeader
          description={`${formatNumber(shown.length)} von ${formatNumber(matches.length)} Modellen`}
          title="Modellverzeichnis"
        >
          <label className="field">
            <span>Sortierung</span>
            <select
              value={sorting}
              onChange={(event) => {
                setSorting(event.target.value);
                setPageCount(1);
              }}
            >
              <option value="date">Neueste zuerst</option>
              <option value="compute">Höchster Rechenaufwand</option>
              <option value="name">Name von A bis Z</option>
            </select>
          </label>
        </PanelHeader>
        {matches.length === 0 ? (
          <p className="empty">Kein Modell gefunden. Prüfe die Schreibweise oder den Bereich.</p>
        ) : (
          <ul className="model-list">
            {shown.map((model) => (
              <li key={model.id} data-selected={active?.id === model.id}>
                <div>
                  <strong>{model.link ? <a href={model.link}>{model.name}</a> : model.name}</strong>
                  <span>{model.organization}</span>
                </div>
                <div>
                  <span>{formatDate(model.date)}</span>
                  <span className="model-reach">
                    {model.compute === null
                      ? NOT_AVAILABLE
                      : formatDistance(toMetres(model.compute))}
                  </span>
                </div>
                <button
                  className="button"
                  type="button"
                  aria-label={`Details zu ${model.name}`}
                  onClick={() => {
                    setSelected(model);
                    document.getElementById("model-selection")?.focus({ preventScroll: true });
                    document.getElementById("model-selection")?.scrollIntoView({ block: "center" });
                  }}
                >
                  Details
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown.length < matches.length && (
          <button
            className="button model-more"
            onClick={() => {
              setPageCount(pageCount + 1);
            }}
            type="button"
          >
            Mehr anzeigen
          </button>
        )}
        <p className="caveat">
          „k. A.“ bedeutet, dass Epoch AI für dieses Modell keine Schätzung des Trainingsaufwands
          ausweist. Die Auswahl der bemerkenswerten Modelle stammt von{" "}
          <a href="https://epoch.ai/data/ai-models">Epoch AI</a>.
        </p>
      </section>
    </>
  );
}

function ModelCard({ model }: { readonly model: Model }) {
  const { compute } = model;
  const countries = model.countries.map((code) => findCountry(code)?.label ?? code).join(", ");
  return (
    <div className="model-card">
      <h3>{model.link ? <a href={model.link}>{model.name}</a> : model.name}</h3>
      <p>
        {model.organization}
        {countries && ` (${countries})`}, {formatDate(model.date)}
      </p>
      {compute !== null && (
        <p>
          <strong>{formatDistance(toMetres(compute))}</strong>,{" "}
          {describeDistance(toMetres(compute))}. Das sind {formatLargeNumber(compute)}{" "}
          Rechenschritte, {CONFIDENCE_LABELS[model.confidence]}.
        </p>
      )}
    </div>
  );
}
