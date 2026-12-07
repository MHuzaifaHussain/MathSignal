import SpokenText from "../guided/SpokenText.tsx";
import { keyOf, type TableCell } from "./tableCell.ts";

export interface ValueTableData {
  caption: TableCell;
  headers: readonly TableCell[];
  /** The first cell of each row is its row header. */
  rows: readonly (readonly TableCell[])[];
  /** One closing row: a label over the first two columns and a value over the rest. */
  footer?: { label: string; value: string } | null;
  /**
   * Keeps the table inside the tray (the count and sums tables): its cells break only at their named spaces, and a row
   * that still can't fit scrolls inside the table's own box, never the page. Without it the table renders as before.
   */
  fit?: boolean;
}

const cellContent = (cell: TableCell) => (typeof cell === "string" ? cell : <SpokenText line={cell} />);

/**
 * A board's numbers as a native table, for the Table view of every mode but outcomes (decision 0017). Read-only, so
 * it may sit inside TableFold. With no rows it renders nothing. Styles: .ms-dist-table.
 */
export default function ValueTable({ caption, headers, rows, footer, fit = false }: ValueTableData) {
  if (rows.length === 0) return null;
  const table = (
    <table className="ms-dist-table">
      <caption>{cellContent(caption)}</caption>
      <thead>
        <tr>
          {headers.map((header) => (
            <th key={keyOf(header)} scope="col">
              {cellContent(header)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={keyOf(row[0])}>
            <th scope="row">{cellContent(row[0])}</th>
            {row.slice(1).map((cell, index) => (
              <td key={index}>{cellContent(cell)}</td>
            ))}
          </tr>
        ))}
      </tbody>
      {footer && (
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              {footer.label}
            </th>
            <td colSpan={Math.max(headers.length - 2, 1)}>{footer.value}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
  return fit ? <div className="ms-dist-table-fit">{table}</div> : table;
}
