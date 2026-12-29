import { ArrowUpRight, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { COUNTRIES } from "../domain/countries";
import { COMPANIES } from "../domain/companies";
import { MODELS } from "../domain/models";
import { parseYear, type AppState } from "./appState";
import { NAVIGATION } from "./navigation";
import type { UpdateApp } from "./useAppState";

interface Hit {
  name: string;
  detail: string;
  target: Partial<AppState>;
}
const topics: Hit[] = NAVIGATION.map(({ view, title, label }) => ({
  name: title,
  detail: label,
  target: { view },
}));

const entries: Hit[] = [
  ...topics,
  ...COMPANIES.map(({ id: company, name, product }): Hit => ({
    name,
    detail: "Konzern · " + product,
    target: { view: "companies", company },
  })),
  ...COUNTRIES.map(({ label, code }): Hit => ({
    name: label,
    detail: "Welt · " + code,
    target: { view: "world", country: code },
  })),
  ...[...MODELS].reverse().map(({ name, organization, date }): Hit => ({
    name,
    detail: organization + " · " + date.slice(0, 4),
    target: { view: "models", model: name, area: null, period: "all" },
  })),
];
const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9ß]/g, "");
const index = entries.map((hit) => ({
  hit,
  name: normalize(hit.name),
  detail: normalize(hit.detail),
}));
function search(query: string): Hit[] {
  if (!query.trim()) return topics;
  const term = normalize(query);
  if (!term) return [];
  const year = parseYear(query.trim());
  const results: Hit[] = year
    ? [
        {
          name: "Historie · " + String(year),
          detail: "Jahresvergleich",
          target: { view: "history", year },
        },
      ]
    : [];
  const prefixes: Hit[] = [];
  const partial: Hit[] = [];
  const related: Hit[] = [];
  for (const { hit, name, detail } of index) {
    if (name === term) results.push(hit);
    else if (name.startsWith(term)) prefixes.push(hit);
    else if (name.includes(term)) partial.push(hit);
    else if (detail.includes(term)) related.push(hit);
  }
  return results.concat(prefixes, partial, related);
}

export function Explorer({ update, onNavigate }: { update: UpdateApp; onNavigate: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const [visible, setVisible] = useState(false);
  const results = visible ? search(query) : [];
  function open() {
    if (!dialog.current?.open) {
      setQuery("");
      setLimit(20);
    }
    setVisible(true);
    dialog.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  function choose(hit: Hit) {
    dialog.current?.close();
    onNavigate();
    update(hit.target, { addToHistory: true });
    window.scrollTo({ top: 0 });
  }
  return (
    <>
      <button
        className="explore"
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
      >
        <Search size={17} aria-hidden />
        Suche<kbd aria-hidden>Strg K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="finder"
        aria-label="KI Insights durchsuchen"
        onClose={(event) => {
          // A queued close event can arrive after the next keyboard shortcut.
          if (!event.currentTarget.open) setVisible(false);
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (results[0]) choose(results[0]);
          }}
        >
          <Search aria-hidden size={20} />
          <input
            ref={input}
            aria-label="Suchbegriff"
            placeholder="Thema, Modell, Firma, Land oder Jahr"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(20);
            }}
          />
          <button
            className="icon-button"
            aria-label="Suche schließen"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} aria-hidden />
          </button>
        </form>
        <p role="status">{query.trim() ? String(results.length) + " Treffer" : "Alle Themen"}</p>
        <div className="hits" key={query}>
          {results.slice(0, limit).map((hit, i) => (
            <button
              type="button"
              key={i}
              onClick={() => {
                choose(hit);
              }}
            >
              <span>
                {hit.name}
                <small>{hit.detail}</small>
              </span>
              <ArrowUpRight aria-hidden size={17} />
            </button>
          ))}
          {results.length > limit && (
            <button
              type="button"
              onClick={() => {
                setLimit(limit + 20);
              }}
            >
              Weitere Treffer
            </button>
          )}
          {!results.length && <p>Versuche es mit „GPT“, „Japan“ oder „1998“.</p>}
        </div>
      </dialog>
    </>
  );
}
