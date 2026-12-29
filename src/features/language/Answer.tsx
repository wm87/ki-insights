import { ArrowUpRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { Era } from "../../domain/language/eras";
import type { Source } from "../../domain/milestones";
import { formatNumber } from "../../lib/format";
import { Exhibit } from "../../ui/Exhibit";
import {
  ANSWER_COLUMNS,
  ANSWER_DATE,
  ANSWER_SOURCES,
  ANSWER_TEXTS,
  GUESSING,
  MACHINE_COLUMNS,
  MACHINE_ROWS,
  REAL_ROWS,
  type Statement,
} from "./answerTexts";
import { createStops, getStopTitle, LANGUAGE_STOPS } from "./stops";

interface AnswerProps {
  readonly goTo: (era: Era) => void;
}

function Sources({ sources }: { readonly sources: readonly Source[] }): ReactNode {
  return sources.map(({ label, url }) => (
    <a href={url} key={url} rel="noreferrer" target="_blank">
      {label}
    </a>
  ));
}

function Line({
  statement: { lead, text, certainty, label, stop, sources },
  goTo,
}: AnswerProps & { readonly statement: Statement }): ReactNode {
  const place = LANGUAGE_STOPS.find(({ id }) => id === stop);
  return (
    <li>
      <p>
        <strong>{lead}</strong> {text}
      </p>
      <p className="answer-proof">
        <span className="answer-label" data-certainty={certainty}>
          {label}
        </span>
        <Sources sources={sources} />
        {place && (
          <button
            aria-label={`${ANSWER_TEXTS.watch}: ${place.title}`}
            onClick={() => {
              goTo(place.id);
            }}
            type="button"
          >
            {place.label} {ANSWER_TEXTS.watch.toLowerCase()}
            <ArrowUpRight aria-hidden size={14} />
          </button>
        )}
      </p>
    </li>
  );
}

/** A table scrolls in its own frame, and the names of the rows stay in sight. */
function Table({
  title,
  children,
  note,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly note: string;
}): ReactNode {
  const id = useId();
  return (
    <section aria-labelledby={id} className="answer-table">
      <h3 id={id}>{title}</h3>
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- keyboard scrolling */}
      <div aria-labelledby={id} className="table-scroll" role="region" tabIndex={0}>
        <table>{children}</table>
      </div>
      <p>{note}</p>
    </section>
  );
}

const MACHINE_CELLS = ["numbers", "wordsRead", "share", "mean", "load", "choices"] as const;
const MOST_CHOICES = Math.max(...REAL_ROWS.map(({ choices }) => choices));

/** The answer as a page to read, with a source for every line. Needs no picture and no machine. */
export function Answer({ goTo }: AnswerProps): ReactNode {
  return (
    <Exhibit
      id="answer"
      next={{
        label: ANSWER_TEXTS.back,
        onClick: () => {
          goTo("start");
        },
      }}
      picture={
        <div className="answer">
          <p className="answer-date">{ANSWER_DATE}</p>
          <div className="answer-columns">
            {ANSWER_COLUMNS.map(({ id, title, statements }) => (
              <section aria-labelledby={`answer-${id}`} data-column={id} key={id}>
                <h3 id={`answer-${id}`}>{title}</h3>
                <ul>
                  {statements.map((statement) => (
                    <Line goTo={goTo} key={statement.lead} statement={statement} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="answer-notes">
            {(["sameInside", "plan", "unknown"] as const).map((note) => (
              <p key={note}>
                {ANSWER_TEXTS[note]}{" "}
                <span className="answer-proof">
                  <Sources sources={ANSWER_SOURCES[note]} />
                </span>
              </p>
            ))}
          </div>
          <Table note={GUESSING} title={ANSWER_TEXTS.ourTable}>
            <thead>
              <tr>
                <th scope="col">{MACHINE_COLUMNS.name}</th>
                {MACHINE_CELLS.map((cell) => (
                  <th key={cell} scope="col">
                    {MACHINE_COLUMNS[cell]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MACHINE_ROWS.map((row) => (
                <tr key={row.era}>
                  <th scope="row">
                    <span>{row.era}</span> {row.name}
                  </th>
                  {MACHINE_CELLS.map((cell) => (
                    <td key={cell}>{row[cell]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
          <Table note={ANSWER_TEXTS.realTableNote} title={ANSWER_TEXTS.realTable}>
            <caption>{ANSWER_TEXTS.realTableText}</caption>
            <thead className="visually-hidden">
              <tr>
                <th scope="col">Modell</th>
                <th scope="col">Wörter</th>
                <th scope="col">Quelle</th>
              </tr>
            </thead>
            <tbody>
              {REAL_ROWS.map(({ name, choices, source }) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="answer-choices">
                    <i
                      aria-hidden
                      style={{ inlineSize: `${String((choices / MOST_CHOICES) * 100)}%` }}
                    />
                    <span>
                      {Number.isInteger(choices)
                        ? formatNumber(choices)
                        : choices.toLocaleString("de-DE")}
                    </span>
                  </td>
                  <td>
                    <Sources sources={[source]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      }
      stops={createStops("answer", goTo)}
      title={getStopTitle("answer")}
    >
      <p>{ANSWER_TEXTS.short}</p>
    </Exhibit>
  );
}
