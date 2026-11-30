import { Fragment } from "react";
import SpokenText from "../guided/SpokenText.tsx";
import { wrapPieces, type CurveCell, type CurveTable } from "./curveTable.ts";

/** A wrapping cell's text as its pieces, each kept to one line, so the cell breaks only at the spaces between them. */
function WrapPieces({ visible }: { visible: string }) {
  return (
    <>
      {wrapPieces(visible).map((piece, index) => (
        <Fragment key={index}>
          {index > 0 ? " " : null}
          <span className="ms-fncurve-piece">{piece}</span>
        </Fragment>
      ))}
    </>
  );
}

function Cell({ cell }: { cell: CurveCell }) {
  if (!cell.wraps) {
    return (
      <td>
        <SpokenText line={cell.line} />
      </td>
    );
  }
  return (
    <td className="ms-fncurve-wrap">
      <SpokenText line={cell.line} shown={<WrapPieces visible={cell.line.visible} />} />
    </td>
  );
}

/**
 * A family's table as one native, read-only table: the ruler family's is h | Rise | Slope, or h | Slope | Miss once
 * the tangent is drawn, with only h in the row header, since line B already names the ruler's other end, so three
 * columns fit the tray at 320px. A header that reads as it shows is plain text, and only a cell marked `wraps` takes a
 * class, showing its text as pieces that break only before "≈" or before "above"/"below". It sits inside the board's
 * TableFold, which always prints it.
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
                <Cell key={index} cell={cell} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
