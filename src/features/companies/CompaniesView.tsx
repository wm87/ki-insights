import { ArrowRight, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import type { ViewProps } from "../../app/viewProps";
import { COMPANIES, COMPANY_LINKS, getCompany, getCompanyFigures } from "../../domain/companies";
import type { CompanyId } from "../../domain/companyIds";
import { IMPACT_AREA_LABELS, IMPACT_AREAS, IMPACTS, type Impact } from "../../domain/impacts";
import { toMetres } from "../../domain/scale";
import {
  formatDate,
  formatDistance,
  formatNumber,
  keepTogether,
  NOT_AVAILABLE,
} from "../../lib/format";
import { CompanyGraph } from "./CompanyGraph";

const EFFECTS = [
  { effect: "benefit", label: "Nutzen", icon: ThumbsUp },
  { effect: "harm", label: "Schaden und Streit", icon: ThumbsDown },
] as const;
const RELATIONS = [
  { kind: "all", label: "Alles" },
  { kind: "money", label: "Beteiligungen" },
  { kind: "technology", label: "Technik" },
] as const;
const firms = COMPANIES.map((firm) => ({
  ...firm,
  count: getCompanyFigures(firm).modelCount,
})).sort((a, b) => b.count - a.count);
const maxCount = Math.max(...firms.map(({ count }) => count));

export default function CompaniesView({ state, update }: ViewProps) {
  const { company } = state;
  const [relation, setRelation] = useState<(typeof RELATIONS)[number]["kind"]>("all");
  const select = (id: CompanyId | null) => {
    update({ company: id });
  };
  const relationships = COMPANY_LINKS.filter(({ kind }) => relation === "all" || kind === relation);
  const links = relationships.filter(
    ({ from, to }) => company === null || from === company || to === company,
  );
  const impacts = IMPACTS.filter((impact) => company === null || impact.company === company);

  return (
    <>
      <div className="company-explorer">
        <section className="company-map">
          <div>
            <h2>Wer investiert, wer liefert?</h2>
            <p>Wähle eine Firma für ihr Profil und Beispiele aus dem Alltag.</p>
          </div>
          <div className="relation-filter" role="group" aria-label="Art der Verbindung">
            {RELATIONS.map(({ kind, label }) => (
              <button
                type="button"
                key={kind}
                aria-pressed={kind === relation}
                data-kind={kind}
                onClick={() => {
                  setRelation(kind);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <CompanyGraph links={relationships} onSelect={select} selected={company} />
          <p aria-live="polite">
            {company === null ? "Alle Firmen" : getCompany(company).name} · {links.length}{" "}
            {links.length === 1 ? "Verbindung" : "Verbindungen"} in der Auswahl
            {company !== null && <a href="#company-profile">Zum Profil</a>}
          </p>
        </section>
        <section className="panel company-ranking">
          <div>
            <h2>Modelle je Firma</h2>
            <button
              aria-pressed={company === null}
              onClick={() => {
                select(null);
              }}
              type="button"
            >
              Alle
            </button>
          </div>
          <div aria-label="Firma auswählen" className="company-bars" role="group">
            {firms.map(({ id, name, product, count }) => (
              <button
                title={`${name} · ${product}`}
                aria-pressed={company === id}
                key={id}
                onClick={() => {
                  select(company === id ? null : id);
                }}
                type="button"
              >
                <span>{id === "xai" ? "SpaceX" : name}</span>{" "}
                <span className="company-bar">
                  <i style={{ width: `${(count / maxCount) * 100}%` }} />
                </span>
                <strong>
                  {formatNumber(count)}
                  <span className="visually-hidden"> Modelle</span>
                </strong>
              </button>
            ))}
          </div>
          <p>In der Modellsammlung dieser App</p>
        </section>
      </div>
      {company !== null && <CompanyCard id={company} />}
      <section className="panel company-relations">
        <h2>Verbindungen im Detail</h2>
        {links.length === 0 && <p>Für diese Auswahl ist keine Verbindung hinterlegt.</p>}
        <ul className="link-list">
          {links.map(({ from, to, text, source, kind }) => (
            <li key={`${from}-${to}`} data-kind={kind}>
              <strong>
                {getCompany(from).name} <ArrowRight size={15} aria-label="zu" />{" "}
                {getCompany(to).name}
              </strong>
              <span>
                {getCompany(from).name} {keepTogether(text)}.
              </span>
              <a href={source.url}>{source.label}</a>
            </li>
          ))}
        </ul>
      </section>

      {IMPACT_AREAS.map((area) => {
        const inArea = impacts.filter((impact) => impact.area === area);
        if (inArea.length === 0) return null;
        return (
          <section aria-labelledby={`area-${area}`} className="panel" key={area}>
            <header className="panel-header">
              <h2 id={`area-${area}`}>{IMPACT_AREA_LABELS[area]}</h2>
            </header>
            <div className="impact-columns">
              {EFFECTS.map(({ effect, label, icon: Icon }) => (
                <div data-effect={effect} key={effect}>
                  <h3>
                    <Icon aria-hidden size={18} /> {label}
                  </h3>
                  <ImpactList impacts={inArea.filter((impact) => impact.effect === effect)} />
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {impacts.length === 0 && company !== null && (
        <p className="panel empty">
          Zu {getCompany(company).name} zeigen wir kein einzelnes Beispiel. Die Rolle der Firma
          steht oben.
        </p>
      )}
      {impacts.some(({ title }) => title.startsWith("Klage nach dem Tod")) && (
        <p className="help-note">
          Du denkst an Suizid oder machst dir Sorgen um jemanden? Die{" "}
          <a href="https://www.telefonseelsorge.de/">TelefonSeelsorge</a> hört rund um die Uhr zu,
          kostenlos und anonym: 0800 111 0 111.
        </p>
      )}
      <p className="caveat">
        Die Beispiele sind eine Auswahl und keine Rangliste. Das Etikett an jedem Beispiel sagt, wie
        gut es belegt ist. Diese App wurde mit Hilfe von Claude programmiert, einem Produkt von
        Anthropic. Für Anthropic gelten hier dieselben Maßstäbe wie für alle anderen.
      </p>
    </>
  );
}

function CompanyCard({ id }: { readonly id: CompanyId }) {
  const company = getCompany(id);
  const { modelCount, latest, largest, recentCount, openCount } = getCompanyFigures(company);
  return (
    <section
      aria-label={company.name}
      className="panel company-card"
      id="company-profile"
      tabIndex={-1}
    >
      <div>
        <h2>
          {company.name} <span>{company.product}</span>
        </h2>
        <p>{company.role}</p>
        <p>
          {company.seat}. {keepTogether(company.owner)}
        </p>
      </div>
      <dl>
        <div>
          <dt>Modelle in der Sammlung</dt>
          <dd>{formatNumber(modelCount)}</dd>
        </div>
        <div>
          <dt>Größtes bekanntes Training</dt>
          <dd>
            {largest?.compute ? formatDistance(toMetres(largest.compute)) : NOT_AVAILABLE}
            {largest && <small>{largest.name}</small>}
          </dd>
        </div>
        <div>
          <dt>Gewichte verfügbar, seit 2023</dt>
          <dd>
            {openCount} <small>von {recentCount}</small>
          </dd>
        </div>
        <div>
          <dt>Neuestes Modell der Sammlung</dt>
          <dd>
            {latest?.name}
            {latest && <small>{formatDate(latest.date)}</small>}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function ImpactList({ impacts }: { readonly impacts: readonly Impact[] }) {
  if (impacts.length === 0) return <p className="empty">Hier haben wir kein belegtes Beispiel.</p>;
  return (
    <ul className="impact-list">
      {impacts.map(({ company, label, title, text, status, source, counterSource }) => (
        <li key={title}>
          <span className="impact-company">
            {company === null ? label : getCompany(company).name}
          </span>
          <h4>{title}</h4>
          <p>{keepTogether(text)}</p>
          <p className="impact-status">
            <span>{status}</span> <a href={source.url}>{source.label}</a>
            {counterSource && (
              <>
                , <a href={counterSource.url}>{counterSource.label}</a>
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
