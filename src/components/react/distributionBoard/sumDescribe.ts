// Every sentence the sums mode shows or speaks, as { visible, spoken } pairs built from state (decision 0027), so the
// visible text and the live region can't drift. Every chance is a count of equally likely squares, written by
// chanceNumbers.ts with no decimal: "6/36 = 1/6". Plain Unicode, no KaTeX.
import { joinWords } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { countChanceLine } from './chanceNumbers.ts';
import { gateVerdictLead, PICK_A_GUESS } from './guessGate.ts';
import { pairsOf, tallestTotals, totals, type DicePair } from './pairings.ts';
import { chanceOf, EQUALS, line } from './spokenParts.ts';
import type { SumSetupId } from './sumSetups.ts';
import { chartCovered, controlsFor, pairingOf, sumSetupOf, type SumAction, type SumRefusal, type SumState } from './sumState.ts';
import type { TableCell } from './tableCell.ts';

/** The board's control names and fixed texts. Sentences that name a control quote these. */
export const SUM_LABELS = {
	read: 'Read the total',
	lower: 'Lower total',
	higher: 'Higher total',
	check: 'Check',
	showAnswer: 'Show the answer',
	covered: 'The chart of the totals appears once you lock in your guess.',
	gridCaption: 'Two dice: first die down, second die across.',
	axis: 'Total of the two dice',
} as const;

const NO_BREAK_SPACE = ' ';
const BOTH_ADD: SpokenLine = { visible: ' + ', spoken: ', plus ' };

// ---- Chances and pairs ----

/** The number of squares that can happen: 36, or 6 when one die fixes the other. */
const squaresIn = (state: SumState): number => totals(pairingOf(state)).totalWeight;

/** "6/36 = 1/6" / "6 over 36 equals 1 over 6": the chance of `total`, as a count of squares. */
const chanceOfTotal = (state: SumState, total: number): SpokenLine => countChanceLine(pairsOf(pairingOf(state), total).length, squaresIn(state));

/** The same chance inside a sentence, with a pause before the reduced fraction. */
function pausedChance(state: SumState, total: number): SpokenLine {
	const { visible, spoken } = chanceOfTotal(state, total);
	return { visible, spoken: spoken.replace(EQUALS.spoken, `,${EQUALS.spoken}`) };
}

/** "P(X + Y = 7)" / "the chance that X plus Y is 7". */
const totalIs = (state: SumState, total: number): SpokenLine => chanceOf(sumSetupOf(state).axis.variable, '=', total);

/** "(2, 5)", which never breaks inside. */
const pairLine = ({ first, second, spoken }: DicePair): SpokenLine => ({ visible: `(${first},${NO_BREAK_SPACE}${second})`, spoken });

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Pairs in a sentence of their own: "(1, 2) and (2, 1)." / "First die 1, second die 2; and first die 2, second die 1." */
function pairSentence(pairs: readonly DicePair[]): SpokenLine {
	const spoken = pairs.map((pair) => pair.spoken);
	const heard = spoken.length === 1 ? spoken[0] : `${spoken.slice(0, -1).join('; ')}; and ${spoken[spoken.length - 1]}`;
	return { visible: `${joinWords(pairs.map((pair) => pairLine(pair).visible))}.`, spoken: `${upperFirst(heard)}.` };
}

/** A square's label and words, as the grid shows and speaks it. */
export const squareLine = ({ label, spoken }: DicePair): SpokenLine => ({ visible: label, spoken });

// ---- Status, board label and covered chart ----

const STATUS: Readonly<Record<SumSetupId, { scene: string; task: string }>> = {
	'two-dice-sum': {
		scene: 'Two fair dice: 36 equally likely squares, first die down, second die across. Each square has chance ',
		task: ' Count the squares for each total, pick a guess, then press Check.',
	},
};

export function statusLine(state: SumState): SpokenLine {
	const { scene, task } = STATUS[state.setupId];
	return line(scene, countChanceLine(1, squaresIn(state)), '.', state.checked ? '' : task);
}

/** Spoken only: the figure's name, which calls each control what a screen reader hears. */
const BOARD_LABELS: Readonly<Record<SumSetupId, { before: string; after: string }>> = {
	'two-dice-sum': {
		before: 'Two fair dice as a grid of 36 squares, first die down and second die across, with the chart of the totals covered. Set Your guess for the totals, then press Check.',
		after: 'Two fair dice as a grid of 36 squares, with a chart of the totals 2 to 12. Read a total with Read the total; its squares and its bar are marked.',
	},
};

export const boardLabel = (state: SumState): string => BOARD_LABELS[state.setupId][state.checked ? 'after' : 'before'];

// ---- Read pair and refusals ----

export const readOutput = (state: SumState): string => `Reading total ${state.read}.`;

const REFUSALS: Readonly<Record<SumRefusal, string>> = {
	locked: 'Lock in your guess first.',
	'no-guess': PICK_A_GUESS,
	'read-first': 'This is the lowest total.',
	'read-last': 'This is the highest total.',
};

export const refusalText = (refusal: SumRefusal): string => REFUSALS[refusal];

// ---- Verdict ----

/** Why each wrong pick misses; the answer's own lead already says it. */
const WHY_NOT: Readonly<Record<string, string>> = {
	equal: 'the totals are not equally likely.',
	tie: '7 stands alone at the top.',
};

function verdictTail(state: SumState): SpokenLine {
	const [last] = pairsOf(pairingOf(state), 12);
	return line(
		'Six squares add to 7, five each to 6 and 8, and only ',
		pairLine(last),
		' adds to 12: ',
		totalIs(state, 7),
		EQUALS,
		pausedChance(state, 7),
		{ visible: ' and ', spoken: ', and ' },
		totalIs(state, 12),
		EQUALS,
		pausedChance(state, 12),
		'.',
	);
}

export function verdictLine(state: SumState): SpokenLine | null {
	if (!state.checked || state.guess === null) return null;
	const { gate } = sumSetupOf(state);
	const why = state.guess === gate.answer ? '' : `${WHY_NOT[state.guess]} `;
	return line(gateVerdictLead(gate, state.guess), ' ', why, verdictTail(state));
}

// ---- Readouts ----

/** "Total 4: 3 of the 36 squares, P = 3/36 = 1/12. (1, 3), (2, 2) and (3, 1)." */
export function readLine(state: SumState): SpokenLine {
	const pairs = pairsOf(pairingOf(state), state.read);
	return line(`Total ${state.read}: ${pairs.length} of the ${squaresIn(state)} squares, `, { visible: 'P = ', spoken: 'the chance is ' }, pausedChance(state, state.read), '. ', pairSentence(pairs));
}

/** Written out in full up to this many terms; a longer sum shows its first two and its last. */
const MAX_WRITTEN_TERMS = 3;

const termLine = ({ first, second }: DicePair): SpokenLine => ({ visible: `P(${first})P(${second})`, spoken: `the chance of ${first} times the chance of ${second}` });

const joinTerms = (terms: readonly DicePair[]): SpokenLine => line(...terms.flatMap((term, index) => (index === 0 ? [termLine(term)] : [BOTH_ADD, termLine(term)])));

/** The total's chance as the sum over its pairs, which holds because the two dice are independent. */
export function convolutionLine(state: SumState): SpokenLine {
	const pairs = pairsOf(pairingOf(state), state.read);
	const sum =
		pairs.length <= MAX_WRITTEN_TERMS
			? joinTerms(pairs)
			: line(joinTerms(pairs.slice(0, 2)), { visible: ' + … + ', spoken: ', and so on up to ' }, termLine(pairs[pairs.length - 1]));
	const { visible, spoken } = totalIs(state, state.read);
	return line({ visible, spoken: upperFirst(spoken) }, EQUALS, sum, { visible: ' = ', spoken: ', equals ' }, `${pairs.length}`, { visible: ' × ', spoken: ' times ' }, countChanceLine(1, squaresIn(state)), '.');
}

export function tallestLine(state: SumState): SpokenLine {
	const [total] = tallestTotals(pairingOf(state));
	return line(`Tallest bar: total ${total}, `, totalIs(state, total), EQUALS, pausedChance(state, total), '.');
}

/** The readouts under the chart, in every count board's order; none while the chart is covered. */
export function readoutLines(state: SumState): readonly SpokenLine[] {
	return chartCovered(state) ? [] : [tallestLine(state), readLine(state), convolutionLine(state)];
}

/** The note above the chart, once the reader has seen the shape. */
export const chalkNote = (state: SumState): string | null => (chartCovered(state) ? null : 'more pairs reach the middle');

// ---- Table ----

export interface SumTable {
	caption: SpokenLine;
	headers: readonly TableCell[];
	rows: readonly (readonly TableCell[])[];
}

/** "(1, 6), (2, 5)": the cell breaks between pairs, never inside one. */
function pairsCell(pairs: readonly DicePair[]): SpokenLine {
	return {
		visible: pairs.map((pair) => pairLine(pair).visible).join(', '),
		spoken: pairs.map((pair) => pair.spoken).join('; '),
	};
}

/** "6/36 = 1/6", which breaks before its "=" only. */
function chanceCell(state: SumState, total: number): SpokenLine {
	const { visible, spoken } = chanceOfTotal(state, total);
	return { visible: visible.replace('= ', `=${NO_BREAK_SPACE}`), spoken };
}

export function tableOf(state: SumState): SumTable {
	const { first, last } = sumSetupOf(state).axis;
	const shown = Array.from({ length: last - first + 1 }, (_, index) => first + index);
	return {
		caption: line('The 11 totals of two dice'),
		headers: ['Total', 'Squares', 'Chance'],
		rows: shown.map((total) => [String(total), pairsCell(pairsOf(pairingOf(state), total)), chanceCell(state, total)]),
	};
}

/** The Table view announcement after its fixed opening. */
export function tableFoldBody(state: SumState): SpokenLine {
	const all = squaresIn(state);
	return line('It lists the 11 totals with their squares and chances; the chances add up to ', countChanceLine(all, all), '.');
}

// ---- Announcements ----

/** What the live region says once `action` has led to `state`; null when the control or the verdict speaks for itself. */
export function sumAnnouncement(state: SumState, action: SumAction): string | null {
	switch (action.type) {
		case 'read':
			return state.refusal ? refusalText(state.refusal) : readLine(state).spoken;
		case 'guess':
			return null;
		case 'check':
			// Once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.refusal ? refusalText(state.refusal) : null;
		case 'table':
			return controlsFor(state).includes('table') ? tableFoldAnnouncement(action.open, tableFoldBody(state).spoken) : null;
		case 'reset':
			return 'Board reset.';
	}
}
