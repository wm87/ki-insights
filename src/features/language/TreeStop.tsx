import { useState, type ReactNode } from "react";
import type { WordTree } from "../../domain/language/contract";
import type { Source } from "../../domain/milestones";
import { Exhibit } from "../../ui/Exhibit";
import { COMMON_TEXTS } from "./pastTexts";
import { createStops, getStopTitle, type StopProps } from "./stops";
import { TreeFlat } from "./TreeFlat";
import { TreeList } from "./TreeList";
import { TreeOverlay } from "./TreeOverlay";
import type { Picking } from "./useTreeStage";

interface LedgerProps {
  readonly rows: readonly (readonly [label: string, text: string])[];
}

/** What is new and what has stayed. It stands in the same place at every stop. */
export function Ledger({ rows }: LedgerProps): ReactNode {
  return (
    <dl className="language-ledger">
      {rows.map(([label, text]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

interface DetailsProps {
  readonly texts: readonly string[];
  readonly sources?: readonly Source[];
}

/** What stands behind "Genauer". */
export function Details({ texts, sources = [] }: DetailsProps): ReactNode {
  return (
    <>
      {texts.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {sources.length > 0 && (
        <>
          <h4>{COMMON_TEXTS.sources}</h4>
          <ul>
            {sources.map(({ label, url }) => (
              <li key={url}>
                <a href={url} rel="noreferrer" target="_blank">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

interface TreeStopProps {
  readonly diagram?: ReactNode;
  readonly stop: StopProps;
  readonly tree: WordTree | null;
  readonly influence: ArrayLike<number> | null;
  readonly picking: Picking;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
  /** What lies on the picture beside the tree. */
  readonly caption?: ReactNode;
  readonly status?: string;
  readonly details: { readonly title: string; readonly children: ReactNode };
  readonly next: { readonly label: string; readonly onClick: () => void };
}

/** A stop with one tree: its words, the tree once more as a list, and what lies on the picture. */
export function TreeStop({
  diagram,
  stop: { era, scene, isFlat, goTo, latest },
  tree,
  influence,
  picking: { chosen, picked, pick, tip },
  children,
  actions,
  caption,
  status = "",
  details,
  next,
}: TreeStopProps): ReactNode {
  const [hasList, setHasList] = useState(false);
  const picture =
    diagram ??
    (isFlat && tree && (
      <TreeFlat chosen={chosen} influence={influence} onChoose={pick} tree={tree} />
    ));
  return (
    <>
      <Exhibit
        actions={
          <>
            {actions}
            <button
              aria-expanded={hasList}
              className="button"
              disabled={!tree}
              onClick={() => {
                setHasList(!hasList);
              }}
              type="button"
            >
              {COMMON_TEXTS.list}
            </button>
            {hasList && tree && (
              <div className="language-list">
                <TreeList chosen={picked} onChoose={pick} tree={tree} />
              </div>
            )}
          </>
        }
        details={details}
        id={era}
        next={next}
        {...(picture && { picture })}
        status={latest.failure ? COMMON_TEXTS.failed : status}
        stops={createStops(era, goTo)}
        title={getStopTitle(era)}
      >
        {children}
      </Exhibit>
      {scene && !diagram && <TreeOverlay tip={tip}>{caption}</TreeOverlay>}
    </>
  );
}
