import SpokenText from "../guided/SpokenText.tsx";
import type { CurveTable } from "./curveTable.ts";

/**
 * A family's table as one native, read-only table: the ruler family's is h | Rise | Slope, or h | Slope | Miss once
 * the tangent is drawn, with only h in the row header, since line B already names the ruler's other end, so three
 * columns fit the tray at 320px. A header that reads as it shows is plain text, and only a cell marked `wraps` takes a
 * class. It sits inside the board's TableFold, which always prints it.
 */
export default function CurveTables({ table }: { table: CurveTable }) {
  return (
    <div className="ms-fncurve-table-wrap">
      <table className="ms-fncurve-table">
        <caption>
          <SpokenText line={table.caption} />
        </caption>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column.visible} scope="col">
                <SpokenText line={column} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                <SpokenText line={row.header} />
              </th>
              {row.cells.map((cell, index) => (
                <td key={index} className={cell.wraps ? "ms-fncurve-wrap" : undefined}>
                  <SpokenText line={cell.line} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
