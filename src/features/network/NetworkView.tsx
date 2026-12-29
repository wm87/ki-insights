import { getCompany } from "../../domain/companies";
import { HUBS, RANKING } from "../../domain/hubs";
import { CABLES } from "../../domain/network";
import { DataTable } from "../../ui/charts/DataTable";
import { PanelHeader } from "../../ui/PanelHeader";
import { CableGlobe } from "./CableGlobe";
import { formatPeak } from "./formatPeak";
import { Highway } from "./Highway";

const frankfurtPeak = HUBS.find(({ name }) => name === "Frankfurt am Main")?.peak;
const decimal = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

export default function NetworkView() {
  return (
    <>
      <Highway />

      <dl className="stat-grid">
        <div className="panel stat">
          <dt>Licht in der Glasfaser, pro Sekunde</dt>
          <dd>
            200.000 km <small className="stat-note">fünfmal um die Erde</small>
          </dd>
        </div>
        {frankfurtPeak && (
          <div className="panel stat">
            <dt>Spitzenlast am Knoten DE-CIX Frankfurt, {frankfurtPeak.date}</dt>
            <dd>
              {decimal.format(frankfurtPeak.terabits)} Tbit/s{" "}
              <small className="stat-note">
                rund {decimal.format(Math.round((frankfurtPeak.terabits / 5) * 10) / 10)} Mio.
                HD-Filme gleichzeitig
              </small>
            </dd>
          </div>
        )}
        <div className="panel stat">
          <dt>Länge des Kabels 2Africa von Meta und Partnern</dt>
          <dd>
            45.000 km <small className="stat-note">länger als der Äquator</small>
          </dd>
        </div>
      </dl>

      <CableGlobe />

      <section className="panel">
        <PanelHeader title="Gut oder bedenklich?" />
        <div className="impact-columns">
          <div data-effect="benefit">
            <h3>Was dafür spricht</h3>
            <p>
              Die Konzerne finanzieren Kabel, die auch andere nutzen. 2Africa verbindet 33 Länder
              und ist nach Angaben von Meta das längste offene Seekabel der Welt.
            </p>
          </div>
          <div data-effect="harm">
            <h3>Was dagegen spricht</h3>
            <p>
              Wer Modelle, Rechenzentren und Leitungen besitzt, hat viel Macht. Fällt ein Anbieter
              aus oder sperrt Dienste, trifft das ganze Länder.
            </p>
          </div>
        </div>
        <DataTable
          caption="Internetknoten auf dem Globus"
          summary="Knoten als Tabelle anzeigen"
          columns={["Stadt", "Land", "Knoten", "Spitze"]}
          rows={HUBS.map(
            ({ name, country, exchange, peak }) =>
              [name, country, exchange, peak ? formatPeak(peak) : "nicht angegeben"] as const,
          )}
        />
        <DataTable
          caption="Seekabel auf dem Globus"
          summary="Kabel als Tabelle anzeigen"
          columns={["Kabel", "Eigentümer", "Von", "Nach"]}
          rows={CABLES.map(
            ({ name, owners, partners, from, to }) =>
              [
                name,
                [...owners.map((id) => getCompany(id).name), partners].filter(Boolean).join(", "),
                from,
                to,
              ] as const,
          )}
        />
        <p className="caveat">
          Der Globus zeigt {CABLES.length} von mehreren Hundert Seekabeln, ihren Verlauf auf See
          vereinfacht. Geplante Kabel fehlen. Die Wege an Land sind schematisch: Sie zeigen, wer
          verbunden ist, nicht wo die Glasfaser liegt. Spitzenwerte veröffentlichen die Knoten
          selbst, zu verschiedenen Zeiten. Die Lichter veranschaulichen den Verkehr, sie messen ihn
          nicht. Durch dieselben Leitungen laufen auch Filme, Spiele und E-Mails. HD-Film gerechnet
          mit 5 Megabit pro Sekunde. Quellen:{" "}
          {[
            ...new Map(
              [
                ...CABLES.map(({ source }) => source),
                ...HUBS.map(({ source }) => source),
                RANKING,
              ].map((source) => [source.url, source]),
            ).values(),
          ].map(({ label, url }, index, all) => (
            <span key={url}>
              <a href={url}>{label}</a>
              {index < all.length - 1 && ", "}
            </span>
          ))}
        </p>
      </section>
    </>
  );
}
