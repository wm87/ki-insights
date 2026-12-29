interface DataTableProps {
  readonly caption: string;
  /** What to press. Has to differ where a page has several tables. */
  readonly summary?: string;
  readonly columns: readonly string[];
  /** The first cell of a row names it. */
  readonly rows: readonly (readonly [string, ...string[]])[];
}

/** The text alternative of a chart, collapsed until somebody needs it. */
export function DataTable({
  caption,
  summary = "Als Tabelle anzeigen",
  columns,
  rows,
}: DataTableProps) {
  return (
    <details className="data-table">
      <summary>{summary}</summary>
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- keyboard scrolling */}
      <div aria-label={caption} className="table-scroll" role="region" tabIndex={0}>
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, ...cells]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {cells.map((cell, index) => (
                  <td key={columns[index + 1]}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
