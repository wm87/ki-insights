import { X } from "lucide-react";
import type { ReactNode } from "react";
import { getCompany } from "../../domain/companies";
import { RANKING, type Hub } from "../../domain/hubs";
import type { Cable } from "../../domain/network";
import { formatPeak } from "./formatPeak";

function Facts({ facts }: { readonly facts: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl>
      {facts.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function HubFacts({ hub: { exchange, peak, rank, text, source } }: { readonly hub: Hub }) {
  return (
    <>
      <Facts
        facts={[
          ["Knoten", <strong key="exchange">{exchange}</strong>],
          ...(peak ? [["Spitze", formatPeak(peak)] as const] : []),
          ...(rank === undefined
            ? []
            : [
                [
                  "Rang",
                  <span key="rank">
                    Platz {rank} der <a href={RANKING.url}>am besten vernetzten Städte der Welt</a>
                  </span>,
                ] as const,
              ]),
        ]}
      />
      <p>
        {text} Quelle: <a href={source.url}>{source.label}</a>
      </p>
    </>
  );
}

function CableFacts({ cable: { from, to, owners, partners, note } }: { readonly cable: Cable }) {
  return (
    <>
      <Facts
        facts={[
          ["Von", from],
          ["Nach", to],
          [
            "Gehört",
            <strong key="owners">{owners.map((id) => getCompany(id).name).join(" und ")}</strong>,
          ],
          ...(partners === "" ? [] : [["Partner", partners] as const]),
        ]}
      />
      {note !== undefined && <p>{note}</p>}
    </>
  );
}

interface GlobeCardProps {
  readonly hub: Hub | undefined;
  readonly cable: Cable | undefined;
  readonly invitation: string;
  readonly onClose: () => void;
}

/** Explains what somebody has chosen on the globe or in the list. */
export function GlobeCard({ hub, cable, invitation, onClose }: GlobeCardProps) {
  const name = hub?.name ?? cable?.name;
  return (
    <div aria-live="polite" className="cables-card" data-empty={name === undefined || undefined}>
      {name === undefined ? (
        <p>{invitation}</p>
      ) : (
        <>
          <h3>
            {name}
            {hub && hub.country !== name && <small>, {hub.country}</small>}
          </h3>
          <button aria-label="Auswahl aufheben" onClick={onClose} type="button">
            <X aria-hidden size={18} />
          </button>
          {hub && <HubFacts hub={hub} />}
          {cable && <CableFacts cable={cable} />}
        </>
      )}
    </div>
  );
}
