import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import SpokenText from "../guided/SpokenText.tsx";
import { wrapPieces, type CurveCell, type CurveTable } from "./curveTable.ts";

/** The table's class while its marked cells may break; without it every cell keeps to one line. */
const BREAKS_CLASS = "ms-fncurve-table-breaks";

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
 * True when the table, with every marked cell kept to one line, is wider than its wrapper. The class comes off for the
 * reading and goes back before the browser paints, so the reading never depends on the class it decides.
 */
function tooWideUnbroken(wrapper: HTMLElement, table: HTMLTableElement): boolean {
  const hadClass = table.classList.contains(BREAKS_CLASS);
  table.classList.remove(BREAKS_CLASS);
  const tooWide = table.getBoundingClientRect().width > wrapper.getBoundingClientRect().width;
  if (hadClass) table.classList.add(BREAKS_CLASS);
  return tooWide;
}

/**
 * Whether a table with marked cells breaks them: only when it would otherwise be wider than its wrapper (the tray),
 * so a table that fits keeps every cell on one line and its height. It is measured after every render (new rows),
 * when the wrapper resizes (the fold opening, a rotated phone) and once the fonts load. Before the first measurement,
 * and with no wrapper width to measure in a closed fold, it keeps the last answer, starting from breaking, so no
 * table is ever cut off. A table with no marked cell never breaks and is never measured.
 */
function useBreaksWhenTooWide(wrapperRef: RefObject<HTMLDivElement | null>, tableRef: RefObject<HTMLTableElement | null>, hasMarkedCells: boolean): boolean {
  const [breaks, setBreaks] = useState(hasMarkedCells);
  const measure = useCallback(() => {
    if (!hasMarkedCells) {
      setBreaks(false);
      return;
    }
    const wrapper = wrapperRef.current;
    const table = tableRef.current;
    if (!wrapper || !table) throw new Error("CurveTables: the table was measured before it was drawn");
    if (wrapper.clientWidth === 0) return;
    setBreaks(tooWideUnbroken(wrapper, table));
  }, [hasMarkedCells, wrapperRef, tableRef]);
  useLayoutEffect(measure);
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!hasMarkedCells || !wrapper) return;
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    let mounted = true;
    document.fonts.ready.then(
      () => {
        if (mounted) measure();
      },
      (error: unknown) => console.error("CurveTables: the fonts failed to load; the table keeps its last measurement", error),
    );
    return () => {
      mounted = false;
      observer.disconnect();
    };
  }, [hasMarkedCells, measure, wrapperRef]);
  return breaks;
}

/**
 * A family's table as one native, read-only table: the ruler family's is h | Rise | Slope, or h | Slope | Miss once
 * the tangent is drawn, with only h in the row header, since line B already names the ruler's other end, so three
 * columns fit the tray at 320px. A header that reads as it shows is plain text, and only a cell marked `wraps` takes a
 * class, showing its text as pieces that may break only at wrapPieces' spaces (before "≈", before "above"/"below", or
 * before an odds cell's "to"), and only while the table would otherwise be wider than the tray. A table that sets
 * `fitBox` sits in decision 0024's fit box, which scrolls it inside itself if it still doesn't fit, so it never widens
 * the page (decision 0034); without it the markup is as before. It sits inside the board's TableFold, which always
 * prints it.
 */
export default function CurveTables({ table }: { table: CurveTable }) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const hasMarkedCells = table.rows.some((row) => row.cells.some((cell) => cell.wraps));
  const breaks = useBreaksWhenTooWide(wrapperRef, tableRef, hasMarkedCells);
  const drawn = (
    <table className={breaks ? `ms-fncurve-table ${BREAKS_CLASS}` : "ms-fncurve-table"} ref={tableRef}>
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
  );
  // One child either way, so the box never changes the length of the wrapper's children.
  return (
    <div className="ms-fncurve-table-wrap" ref={wrapperRef}>
      {table.fitBox ? <div className="ms-dist-table-fit">{drawn}</div> : drawn}
    </div>
  );
}
