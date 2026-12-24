// The table shape every FunctionCurve family's Table view shows (CurveTables.tsx), and the one rule for where a long
// cell may break. Imports only the number formatter, so the describe files and floatRulerCopy.ts share it without
// importing each other. Design and reasoning: decision 0026.
import type { Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { FLOAT_DECIMAL_PLACES, exactNumber, isRoundedExact, numberLine, type BoardNumber } from './numbers.ts';

/**
 * Ends the body of the ruler family's float tables, and of the jar's when a cell is rounded: "≈" itself is said
 * "about", and the places come from numbers.ts so the sentence always matches the rounding.
 */
export const ROUNDED_VALUES_NOTE: SpokenLine = {
	visible: ` Values with ≈ are rounded to ${FLOAT_DECIMAL_PLACES} decimal places.`,
	spoken: ` Values said with about are rounded to ${FLOAT_DECIMAL_PLACES} decimal places.`,
};

/** A table cell. One with `wraps` may break across lines, only between its wrapPieces; every other cell keeps to one. */
export interface CurveCell {
	line: SpokenLine;
	wraps?: boolean;
}

/**
 * A table any family's board shows inside its Table view (CurveTables.tsx): a caption, spoken column headers, and
 * rows of a spoken header and cells.
 */
export interface CurveTable {
	caption: SpokenLine;
	columns: readonly SpokenLine[];
	rows: readonly { key: string; header: SpokenLine; cells: readonly CurveCell[] }[];
	/**
	 * Sets the table in decision 0024's fit box, which scrolls a table that still doesn't fit inside itself and is
	 * named from the caption (decision 0034, the logit family's tables at large default fonts). Unset, no box.
	 */
	fitBox?: true;
}

/**
 * The spaces a wrapping cell may break at: before the "≈" of a "p/q ≈ d" value ("−2/27 ≈ −0.0741"), before the side
 * that ends a Miss cell ("under 0.0001 above"), and before the "to" of an odds cell ("1 to 99", decision 0034). A
 * leading "≈" ("≈ 0.0123") has no fraction before it, so no break.
 */
const BREAK_SPACES = /(?<=\d\/[\d,]*\d) (?=≈ )| (?=(?:above|below)$)| (?=to )/g;

/**
 * A wrapping cell's visible text cut at its break spaces: "−2/27 ≈ −0.0741" gives "−2/27" and "≈ −0.0741",
 * "under 0.0001 above" gives "under 0.0001" and "above", and "1 to 99" gives "1" and "to 99". The pieces joined by
 * single spaces are the text again. Throws on a text with no break space, since a cell that cannot break must not be
 * marked to wrap.
 */
export function wrapPieces(visible: string): readonly string[] {
	const pieces = visible.split(BREAK_SPACES);
	if (pieces.length < 2) throw new Error(`curveTable.wrapPieces: "${visible}" has no place to break`);
	return pieces;
}

/** A cell that wraps when `wraps` is true, checked against wrapPieces so a marked cell always has a place to break. */
export function tableCell(line: SpokenLine, wraps: boolean): CurveCell {
	if (!wraps) return { line };
	wrapPieces(line.visible);
	return { line, wraps: true };
}

/** A number's cell: it wraps exactly when the number prints "p/q ≈ d". */
export const numberCell = (n: BoardNumber): CurveCell => tableCell(numberLine(n), isRoundedExact(n));

/** An exact value's cell, as numberCell. */
export const exactCell = (value: Fraction): CurveCell => numberCell(exactNumber(value));
