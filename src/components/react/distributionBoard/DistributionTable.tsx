import SpokenText from "../guided/SpokenText.tsx";
import { tableHeaders, tableRows } from "./describe.ts";
import type { OutcomeTable } from "./hatsDescribe.ts";
import { setupOf, type DistributionState } from "./state.ts";

interface DistributionTableProps {
  state: DistributionState;
  /** Headers and rows with their own spoken forms (hatsDescribe.ts). Without it, the table is tableRows as written. */
  table?: OutcomeTable | null;
}

const plain = (text: string) => ({ visible: text, spoken: text });

function writtenTable(state: DistributionState): OutcomeTable {
  const headers = tableHeaders(setupOf(state));
  return {
    headers: [headers.value, headers.members, headers.probability].map(plain),
    rows: tableRows(state).map((row) => ({ key: row.value, cells: [row.value, row.members, row.probability].map(plain) })),
  };
}

/**
 * The chart as a native table (Value | Faces | P(X = x)), inside the board's TableFold, which always prints it. It
 * renders nothing while the chart is covered, because tableRows is empty then.
 */
export default function DistributionTable({ state, table }: DistributionTableProps) {
  const { headers, rows } = table ?? writtenTable(state);
  if (rows.length === 0) return null;
  return (
    <table className="ms-dist-table">
      <caption>{tableHeaders(setupOf(state)).caption}</caption>
      <thead>
        <tr>
          {headers.map((header) => (
            <th key={header.visible} scope="col">
              <SpokenText line={header} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, cells: [value, ...rest] }) => (
          <tr key={key}>
            <th scope="row">
              <SpokenText line={value} />
            </th>
            {rest.map((cell, index) => (
              <td key={index}>
                <SpokenText line={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
