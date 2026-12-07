import SpokenText from "../guided/SpokenText.tsx";
import type { GridRow } from "./sumChart.ts";

interface PairGridProps {
  /** Names both axes, because each header shows only its face. */
  caption: string;
  rows: readonly GridRow[];
}

/**
 * The 36 pairs of two dice as a native table: the first die down, the second across, as on EventSpace (decision 0027).
 * It is the board's picture, not its Table view, and holds no control: "Read the total" marks the squares. A screen
 * reader hears each square's words, never its "2,5". Styles: .ms-pairs.
 */
export default function PairGrid({ caption, rows }: PairGridProps) {
  return (
    <table className="ms-pairs">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <td />
          {/* The second die has the first die's faces, so the rows name the columns too. */}
          {rows.map(({ face }) => (
            <th key={face} scope="col">
              <span className="sr-only">second die </span>
              {face}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ face, cells }) => (
          <tr key={face}>
            <th scope="row">
              <span className="sr-only">first die </span>
              {face}
            </th>
            {cells.map((cell) => (
              <td key={cell.id} className={cell.className}>
                <SpokenText line={cell.line} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
