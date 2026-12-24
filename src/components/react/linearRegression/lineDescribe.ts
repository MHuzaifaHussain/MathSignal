// Every string of the line family's boards, visible and spoken: the lines around the plane, the verdict, the table and
// the announcements. Before the reveal nothing here holds the least-squares line, its total or room kept for a
// comparison with it (scanned in scripts/check-boards.mjs). Design and reasoning: decision 0032.
import { absoluteFraction, compareFractions, divideFractions, fraction, subtractFractions, type Fraction } from '../boardMath.ts';
import type { TableCell } from '../distributionBoard/tableCell.ts';
import { exactNumber, numberLine } from '../functionCurve/numbers.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { equationText } from './equations.ts';
import { LINE_SETUPS, leastSquaresLine, readerLine, type LineSetup, type LineSide } from './lineSetups.ts';
import type { LineAction, LineState } from './lineState.ts';
import { predict, residuals, squaredMissOfLine, sumOfSquares, type Line } from './model.ts';
import { spokenRegression } from './regressionSpeech.ts';
import type { LineSetupId } from './setupIds.ts';

/** A live line (guided/LiveLines.tsx) that always says something and always keeps its room. */
export interface KeptLine {
	id: string;
	line: SpokenLine;
	longest: readonly [string, ...string[]];
}

/** The props of distributionBoard/ValueTable.tsx for this board: a wide table scrolls inside its own box. */
export interface MissTable {
	caption: SpokenLine;
	headers: readonly string[];
	rows: readonly (readonly TableCell[])[];
	fit: true;
}

const X_NAME = 'height';
const Y_NAME = 'arm span';
const UNIT = 'cm';

export const AXIS_NAMES = { x: `Height (${UNIT})`, y: `Arm span (${UNIT})` } as const;
export const KEY_NAMES = { child: 'a child', readerLine: 'your line', readerMisses: "your line's misses", leastSquaresLine: 'least-squares line' } as const;
export const SHOW_LINE_LABEL = 'Show the least-squares line';
export const refusalText = 'Move your line first.';
/** Two texts, because ChalkNote takes one per board width; this one is short enough for both. */
export const chalkNote = { long: 'big misses count most', short: 'big misses count most' } as const;
const RESET_ANNOUNCEMENT = 'Board reset.';

const spokenPair = (visible: string): SpokenLine => ({ visible, spoken: spokenRegression(visible) });
const numberText = (value: Fraction): string => numberLine(exactNumber(value)).visible;
const perChild = (total: Fraction, { data }: LineSetup): Fraction => divideFractions(total, fraction(data.length, 1));

// ---- Around the plane ----

export function boardLabel({ setupId, checked }: LineState): string {
	const plot = `Scatter plot of ${Y_NAME} against ${X_NAME} for ${LINE_SETUPS[setupId].data.length} children, with`;
	return checked ? `${plot} your line and the least-squares line.` : `${plot} a line you can move. Move your line, then press ${SHOW_LINE_LABEL}.`;
}

export function statusLine({ checked }: LineState): SpokenLine {
	if (checked) return spokenPair("Your line still moves. Compare its total with the least-squares line's.");
	const task = `in ${UNIT}. Make its total squared miss as small as you can, then press ${SHOW_LINE_LABEL}.`;
	// The directions are for the picture. Read aloud without the parentheses, they would say "arm span up from height".
	return { visible: `Your line predicts ${Y_NAME} (up) from ${X_NAME} (across), ${task}`, spoken: `Your line predicts ${Y_NAME} from ${X_NAME}, ${task}` };
}

/** Null before the reveal. It holds nothing about the reader's own line, which still moves after it. */
export function verdictLine({ setupId, checked }: LineState): SpokenLine | null {
	if (!checked) return null;
	const setup = LINE_SETUPS[setupId];
	const line = leastSquaresLine(setup);
	const total = squaredMissOfLine(setup.data, line);
	const sizes = residuals(setup.data, line).map(absoluteFraction).sort(compareFractions);
	return spokenPair(
		[
			`The least-squares line is ${equationText(line, X_NAME, Y_NAME, UNIT)}.`,
			`Its total squared miss is ${numberText(total)} cm², ${numberText(perChild(total, setup))} cm² per child.`,
			'No straight line does better.',
			`It still misses every child, by ${numberText(sizes[0])} to ${numberText(sizes[sizes.length - 1])} ${UNIT}.`,
		].join(' '),
	);
}

// ---- The live lines ----

const totalText = (total: string, average: string) => `Total squared miss: ${total} cm², ${average} cm² per child.`;
const comparisonText = (difference: string) => `Your total is ${difference} cm² more than the least-squares line's.`;
const SAME_LINE_TEXT = 'Your line is the least-squares line.';

/**
 * The texts whose room the live lines keep, with the longest number each slot takes over all lines. Written out, since
 * working through every line would hold up the page; scripts/check-boards.mjs proves them.
 */
export const LONGEST_LINES: Readonly<Record<LineSetupId, { readonly total: string; readonly comparison: string }>> = {
	'arm-span-loss': { total: totalText('10,320.8625', '1,003.3625'), comparison: comparisonText('10,170.5625') },
};

/** The total, and after the reveal the comparison. Before it the comparison has no line at all, so no kept room names it. */
export function liveLines(state: LineState): readonly KeptLine[] {
	const setup = LINE_SETUPS[state.setupId];
	const longest = LONGEST_LINES[state.setupId];
	const total = squaredMissOfLine(setup.data, readerLine(setup, state));
	const totalLine: KeptLine = { id: 'total', line: spokenPair(totalText(numberText(total), numberText(perChild(total, setup)))), longest: [longest.total] };
	if (!state.checked) return [totalLine];
	const difference = subtractFractions(total, squaredMissOfLine(setup.data, leastSquaresLine(setup)));
	// Only the least-squares line itself has its total, so no difference means the same line.
	const comparison = difference.numerator === 0 ? SAME_LINE_TEXT : comparisonText(numberText(difference));
	return [totalLine, { id: 'comparison', line: spokenPair(comparison), longest: [longest.comparison] }];
}

// ---- The sliders ----

const lengthText = (value: number) => `${numberText(fraction(value, 1))} ${UNIT}`;

export const sliderLabel = (side: LineSide, setupId: LineSetupId): string => `Your line at ${X_NAME} ${lengthText(LINE_SETUPS[setupId].handleHeights[side])}`;
/** What the slider shows; its spoken value also says what is measured. */
export const sliderReadout = (value: number): string => lengthText(value);
export const sliderValueText = (value: number): string => `${Y_NAME} ${lengthText(value)}`;

// ---- The table ----

const READER_HEADERS = ['Child', 'Height', 'Arm span', 'Your line predicts', 'Your miss', 'Your miss squared'] as const;
const LEAST_SQUARES_HEADERS = ['Least-squares line predicts', 'Least-squares miss', 'Least-squares miss squared'] as const;
const EMPTY_CELL = '';

const numberCell = (value: Fraction): TableCell => spokenPair(numberText(value));

/** One line's three columns: a prediction, a miss and its square for each child, then the total and the average. */
function missColumns(setup: LineSetup, line: Line): { children: readonly (readonly TableCell[])[]; total: readonly TableCell[]; average: readonly TableCell[] } {
	const misses = residuals(setup.data, line);
	const total = sumOfSquares(misses);
	const closing = (value: Fraction): readonly TableCell[] => [EMPTY_CELL, EMPTY_CELL, numberCell(value)];
	return {
		children: setup.data.map(([x], i) => [predict(line, x), misses[i], sumOfSquares([misses[i]])].map(numberCell)),
		total: closing(total),
		average: closing(perChild(total, setup)),
	};
}

/** Nine children, then the total and the average under the squared misses; after the reveal, for both lines side by side. */
export function tableFor(state: LineState): MissTable {
	const setup = LINE_SETUPS[state.setupId];
	const lines = state.checked ? [readerLine(setup, state), leastSquaresLine(setup)] : [readerLine(setup, state)];
	const columns = lines.map((line) => missColumns(setup, line));
	const owners = state.checked ? "Your line's misses and the least-squares line's" : "Your line's misses";
	return {
		caption: spokenPair(`${owners}, child by child, in ${UNIT} and cm². A minus means the child's dot is below the line.`),
		headers: state.checked ? [...READER_HEADERS, ...LEAST_SQUARES_HEADERS] : READER_HEADERS,
		rows: [
			...setup.data.map(([x, y], i) => [String(i + 1), numberCell(x), numberCell(y), ...columns.flatMap(({ children }) => children[i])]),
			['Total', EMPTY_CELL, EMPTY_CELL, ...columns.flatMap(({ total }) => total)],
			['Per child', EMPTY_CELL, EMPTY_CELL, ...columns.flatMap(({ average }) => average)],
		],
		fit: true,
	};
}

function tableBody({ setupId, checked }: LineState): string {
	const lists = `It lists ${LINE_SETUPS[setupId].data.length} children: ${X_NAME}, ${Y_NAME}, what your line predicts, your miss and your miss squared.`;
	return checked ? `${lists} Then the prediction, the miss and the miss squared for the least-squares line.` : lists;
}

// ---- Announcements ----

const spokenLiveLines = (state: LineState): string => liveLines(state).map(({ line }) => line.spoken).join(' ');

/** The end of a drag, which has no slider value to say where the line is now. */
export function dragAnnouncement(state: LineState): string {
	const { left, right } = LINE_SETUPS[state.setupId].handleHeights;
	const at = (height: number, value: number) => `at ${X_NAME} ${lengthText(height)} it predicts ${lengthText(value)}`;
	return `Your line: ${at(left, state.left)}, ${at(right, state.right)}. ${spokenLiveLines(state)}`;
}

/** What the live region says once `action` has led to `state`, or null when nothing needs saying. */
export function announcementFor(state: LineState, action: LineAction): string | null {
	switch (action.type) {
		case 'line':
			return spokenLiveLines(state);
		case 'check':
			// Once revealed, focus moves to the verdict, which is read there (decision 0019).
			return state.refused ? refusalText : null;
		case 'table':
			return tableFoldAnnouncement(action.open, tableBody(state));
		case 'reset':
			return RESET_ANNOUNCEMENT;
	}
}
