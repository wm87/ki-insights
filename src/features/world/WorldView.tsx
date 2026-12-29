import { useState } from "react";
import { MEASURES, type Measure } from "../../app/appState";
import type { ViewProps } from "../../app/viewProps";
import { COUNTRIES, findCountry } from "../../domain/countries";
import { countModelsByCountry, MODELS } from "../../domain/models";
import { findUsage, USAGE, USAGE_SOURCE, USAGE_WORLD } from "../../domain/usage";
import { useColorScheme } from "../../lib/colorScheme";
import { interpolateStops, type ColorStops } from "../../lib/color";
import { formatNumber, formatPercent } from "../../lib/format";
import { DataTable } from "../../ui/charts/DataTable";
import { PanelHeader } from "../../ui/PanelHeader";
import { ScaleLegend } from "../../ui/ScaleLegend";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { HundredPeople } from "./HundredPeople";
import { WorldMap } from "./WorldMap";

/** High values stand out against the background: dark on light, light on dark. */
const STOPS: ColorStops = ["#dcedf4", "#a4d3e4", "#5aaccb", "#1c80a6", "#0a4a68"];
const STOPS_DARK: ColorStops = ["#19384a", "#1f5b76", "#2b87aa", "#66bddb", "#c9effb"];
/** Two countries are far ahead of all others. Without a limit, the rest would look the same. */
const HIGHEST_SHARE = 50;

const MODEL_COUNTS = countModelsByCountry(MODELS);
const MOST_MODELS = Math.max(...MODEL_COUNTS.values());
const MEASURE_LABELS: Record<Measure, string> = { usage: "Wer nutzt KI", models: "Wer baut KI" };
const SELECTABLE = COUNTRIES.filter(({ code }) => findUsage(code) ?? MODEL_COUNTS.has(code));
const BUILDERS = [...MODEL_COUNTS].sort(([, a], [, b]) => b - a);
const RANKING_LENGTH = 10;

const getLabel = (code: string) => findCountry(code)?.label ?? code;
const describeCount = (count: number) =>
  `${formatNumber(count)} ${count === 1 ? "Modell" : "Modelle"}`;
const describeShare = (count: number) =>
  count === 1 ? "einem Modell" : `${formatNumber(count)} Modellen`;

export default function WorldView({ state, update }: ViewProps) {
  const { country, measure } = state;
  const [isComplete, setIsComplete] = useState(false);
  const [partner, setPartner] = useState("US");
  const comparison = partner === country ? (country === "DE" ? "US" : "DE") : partner;
  const isDark = useColorScheme() === "dark";
  const stops = isDark ? STOPS_DARK : STOPS;
  const usage = findUsage(country);
  const modelCount = MODEL_COUNTS.get(country) ?? 0;
  const label = getLabel(country);
  const people = usage ? Math.round(usage.share) : 0;
  const isUsage = measure === "usage";

  const getFill = (code: string) => {
    if (isUsage) {
      const share = findUsage(code)?.share;
      return share === undefined ? null : interpolateStops(stops, share / HIGHEST_SHARE);
    }
    const count = MODEL_COUNTS.get(code);
    return count === undefined
      ? null
      : interpolateStops(stops, Math.log(count + 1) / Math.log(MOST_MODELS + 1));
  };
  const getText = (code: string) => {
    if (!isUsage) return describeCount(MODEL_COUNTS.get(code) ?? 0);
    const entry = findUsage(code);
    return entry ? `${formatPercent(entry.share)} nutzten generative KI` : null;
  };
  const select = (code: string) => {
    update({ country: code });
  };

  const entries = isUsage
    ? USAGE.map(({ code, share }) => ({
        code,
        text: formatPercent(share),
        size: share / (USAGE[0]?.share ?? 1),
      }))
    : BUILDERS.map(([code, count]) => ({
        code,
        text: formatNumber(count),
        size: count / MOST_MODELS,
      }));
  const ranking = isComplete ? entries : entries.slice(0, RANKING_LENGTH);
  const comparisonRows = [country, comparison].map((code) => ({
    code,
    value: isUsage ? findUsage(code)?.share : (MODEL_COUNTS.get(code) ?? 0),
  }));
  const maximum = isUsage ? 100 : Math.max(1, ...comparisonRows.map(({ value }) => value ?? 0));

  return (
    <>
      <div className="world-grid">
        <section className="panel world-people">
          <label className="field">
            <span>Land</span>
            <select
              onChange={({ target }) => {
                select(target.value);
              }}
              value={country}
            >
              {SELECTABLE.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <div aria-live="polite">
            {!isUsage ? (
              <>
                <h2>
                  {label} hat an <em>{describeShare(modelCount)}</em> mitgewirkt
                </h2>
                <p>
                  Wir zählen jedes Modell einmal pro beteiligtem Land. Insgesamt enthält die
                  Sammlung {formatNumber(MODELS.length)} Modelle.
                </p>
              </>
            ) : usage ? (
              <>
                <h2>
                  Von 100 Menschen im Alter von 15 bis 64 nutzten rund <em>{people}</em> generative
                  KI
                </h2>
                <HundredPeople
                  count={people}
                  label={`${label}: ${people} von 100 Menschen zwischen 15 und 64 Jahren nutzten im Juni 2026 generative KI`}
                />
                <p>
                  {formatPercent(usage.share)} bedeuten Platz {usage.rank} von {USAGE.length}.
                  Weltweit sind es {formatPercent(USAGE_WORLD)}.{" "}
                  {modelCount > 0
                    ? `An ${describeShare(modelCount)} in unserer Sammlung hat dieses Land mitgebaut.`
                    : "In unserer Sammlung ist kein Modell von dort."}
                </p>
              </>
            ) : (
              <>
                <h2>{label}</h2>
                <p>
                  Zur Nutzung gibt es keine Zahl. An {describeShare(modelCount)} in unserer Sammlung
                  hat dieses Land mitgebaut.
                </p>
              </>
            )}
          </div>
          <div className="country-comparison">
            <label className="field">
              <span>Vergleichen mit</span>
              <select
                value={comparison}
                onChange={(event) => {
                  setPartner(event.target.value);
                }}
              >
                {SELECTABLE.filter(({ code }) => code !== country).map(({ code, label: name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div aria-live="polite">
              {comparisonRows.map(({ code, value }) => (
                <div className="country-bar" key={code}>
                  <span>{getLabel(code)}</span>
                  <strong>
                    {value === undefined
                      ? "Keine Daten"
                      : isUsage
                        ? formatPercent(value)
                        : describeCount(value)}
                  </strong>
                  <div>
                    <i style={{ width: String((100 * (value ?? 0)) / maximum) + "%" }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="panel world-panel">
          <PanelHeader
            description={
              isUsage
                ? "Anteil der Menschen von 15 bis 64 Jahren, die im Juni 2026 generative KI genutzt haben"
                : "Bemerkenswerte Modelle seit 1950 nach Land der Entwickler"
            }
            title={MEASURE_LABELS[measure]}
          >
            <SegmentedControl
              label="Die Karte zeigt"
              onChange={(value) => {
                setIsComplete(false);
                update({ measure: value });
              }}
              options={MEASURES.map((value) => ({ value, label: MEASURE_LABELS[value] }))}
              value={measure}
            />
          </PanelHeader>
          <WorldMap
            description={`Weltkarte: ${MEASURE_LABELS[measure]}. Alle Werte stehen in der Tabelle unter der Rangliste.`}
            getFill={getFill}
            getText={getText}
            onSelect={select}
            selectedCode={country}
          />
          <ScaleLegend
            from={isUsage ? "0 %" : "1 Modell"}
            missing={isUsage ? "keine Daten" : "kein Modell"}
            stops={stops}
            to={isUsage ? `${HIGHEST_SHARE} % und mehr` : describeCount(MOST_MODELS)}
          />
        </section>
      </div>

      <section className="panel">
        <PanelHeader
          description={
            isUsage
              ? "Wo der Anteil der Nutzer generativer KI am höchsten war"
              : "Länder, aus denen die meisten Modelle kommen"
          }
          title="Rangliste"
        />
        <ol className="ranking">
          {ranking.map(({ code, text, size }) => (
            <li key={code}>
              <button
                aria-pressed={code === country}
                onClick={() => {
                  select(code);
                }}
                type="button"
              >
                <span className="ranking-name">{getLabel(code)}</span>
                <span className="ranking-value">{text}</span>
                <span className="ranking-bar">
                  <span style={{ inlineSize: `${size * 100}%` }} />
                </span>
              </button>
            </li>
          ))}
        </ol>
        {!isComplete && (
          <button
            className="button model-more"
            onClick={() => {
              setIsComplete(true);
            }}
            type="button"
          >
            Alle {entries.length} Länder anzeigen
          </button>
        )}
        {isComplete && (
          <button
            type="button"
            className="button model-more"
            onClick={() => {
              setIsComplete(false);
              document.querySelector(".ranking")?.scrollIntoView({ block: "start" });
            }}
          >
            Nur die ersten zehn
          </button>
        )}
        <p className="caveat">
          {isUsage ? (
            <>
              Schätzung aus anonymen Nutzungsdaten von Microsoft, angepasst an Geräte,
              Internetzugang und Bevölkerung. Für einige Länder steht dort ein regionaler
              Schätzwert. Umfragen kommen zum Teil zu anderen Zahlen.{" "}
              <a href={USAGE_SOURCE}>Microsoft, September 2026</a>
            </>
          ) : (
            <>
              Entwickeln mehrere Länder gemeinsam, zählt das Modell für jedes.{" "}
              <a href="https://epoch.ai/data/ai-models">Epoch AI</a>
            </>
          )}
        </p>
        <DataTable
          caption="Nutzung und Modelle nach Land"
          columns={["Land", "Generative KI, Q2 2026", "Generative KI, Q1 2026", "Modelle"]}
          rows={SELECTABLE.map(({ code, label: name }) => {
            const entry = findUsage(code);
            return [
              name,
              entry ? formatPercent(entry.share) : "k. A.",
              entry ? formatPercent(entry.previousShare) : "k. A.",
              formatNumber(MODEL_COUNTS.get(code) ?? 0),
            ] as const;
          })}
        />
      </section>
    </>
  );
}
