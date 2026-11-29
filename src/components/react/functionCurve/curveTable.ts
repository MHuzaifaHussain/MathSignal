// The table shape every FunctionCurve family's Table view shows (CurveTables.tsx). A leaf module, so the describe
// files and floatRulerCopy.ts share the type without importing each other. Design and reasoning: decision 0026.
import type { SpokenLine } from '../guided/spokenLine.ts';

/**
 * A table any family's board shows inside its Table view (CurveTables.tsx): a caption, spoken column headers, and
 * rows of a spoken header and cells. A cell with `wraps` may break across lines; every other cell keeps to one.
 */
export interface CurveTable {
	caption: SpokenLine;
	columns: readonly SpokenLine[];
	rows: readonly { key: string; header: SpokenLine; cells: readonly { line: SpokenLine; wraps?: boolean }[] }[];
}
