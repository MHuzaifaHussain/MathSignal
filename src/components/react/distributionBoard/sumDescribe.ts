// Every sentence the sums mode shows or speaks, as { visible, spoken } pairs built from state (decision 0027), so the
// visible text and the live region can't drift. Every chance is a count of equally likely squares, written by
// chanceNumbers.ts with no decimal: "6/36 = 1/6". Plain Unicode, no KaTeX.
import type { Fraction } from '../boardMath.ts';
import { capitalize, joinWords } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { amountLine, countChanceLine, positionLine, rootLine, sigmaLine } from './chanceNumbers.ts';
import { gateVerdictLead, PICK_A_GUESS } from './guessGate.ts';
import { PAIRINGS, pairMoments, pairsOf, tallestTotals, totals, type DicePair, type PairingId } from './pairings.ts';
import { presetById } from './sharedState.ts';
import { aside, chanceOf, EQUALS, line, MU, NO_BREAK_SPACE, PLUS, SIGMA, spokenSentences } from './spokenParts.ts';
import type { SumPreset, SumSetupId } from './sumSetups.ts';
import { chartCovered, controlsFor, marksUncovered, sumSetupOf, visibleGhost, type SumAction, type SumRefusal, type SumState } from './sumState.ts';
import type { TableCell } from './tableCell.ts';

/** The board's control names and fixed texts. Sentences that name a control quote these. */
export const SUM_LABELS = {
	read: 'Read the total',
	lower: 'Lower total',
	higher: 'Higher total',
	check: 'Check',
	spread: 'Show the spread',
	presets: 'Presets',
	covered: 'The chart of the totals appears once you lock in your guess.',
	gridCaption: 'Two dice: first die down, second die across.',
	axis: 'Total of the two dice',
} as const;

/** "×" between two short factors, with no pause: "6 times 1 over 36". */
const TIMES_PLAIN: SpokenLine = { visible: ' × ', spoken: ' times ' };
/** "+" and "=" after a long expression, heard after a pause. */
const THEN_PLUS: SpokenLine = { visible: ' + ', spoken: ', plus ' };
const THEN_EQUALS: SpokenLine = { visible: ' = ', spoken: ', equals ' };
/** "P = 1/36": a bare P or Var has no name to read out, so it is spoken as what it is. */
const BARE_CHANCE: SpokenLine = { visible: 'P = ', spoken: 'the chance is ' };
const BARE_VARIANCE: SpokenLine = { visible: 'Var = ', spoken: 'the variance is ' };
const VARIANCE_OF_TOTAL: SpokenLine = { visible: 'Var[X + Y]', spoken: 'the variance of the total X plus Y' };

/** A notation that opens a sentence: "Var[X + Y]" / "The variance of the total X plus Y". */
const opening = ({ visible, spoken }: SpokenLine): SpokenLine => ({ visible, spoken: capitalize(spoken) });

// ---- Chances and pairs ----

/** The number of squares that can happen: 36, or 6 when the first die fixes the second. */
const squaresIn = (state: SumState): number => totals(state.pairing).totalWeight;

/** The same chance inside a sentence, with a pause before the reduced fraction. */
const pausedChance = (state: SumState, total: number): SpokenLine => countChanceLine(pairsOf(state.pairing, total).length, squaresIn(state), { place: 'sentence' });

/** "P(X + Y = 7)" / "the chance that X plus Y is 7". */
const totalIs = (state: SumState, total: number): SpokenLine => chanceOf(sumSetupOf(state).axis.variable, '=', total);

/** "(2, 5)", which never breaks inside. */
const pairLine = ({ first, second, spoken }: DicePair): SpokenLine => ({ visible: `(${first},${NO_BREAK_SPACE}${second})`, spoken });

/** Pairs in a sentence of their own: "(1, 2) and (2, 1)." / "First die 1, second die 2; and first die 2, second die 1." */
function pairSentence(pairs: readonly DicePair[]): SpokenLine {
	const spoken = pairs.map((pair) => pair.spoken);
	const heard = spoken.length === 1 ? spoken[0] : `${spoken.slice(0, -1).join('; ')}; and ${spoken[spoken.length - 1]}`;
	return { visible: `${joinWords(pairs.map((pair) => pairLine(pair).visible))}.`, spoken: `${capitalize(heard)}.` };
}

/** A square's label and words, as the grid shows and speaks it; one the pairing rules out is empty. */
export function squareLine({ label, spoken, weight }: DicePair): SpokenLine {
	return weight > 0 ? { visible: label, spoken } : { visible: '', spoken: `${spoken}, can't happen` };
}

// ---- Status, board label and covered chart ----

/** How each pairing makes its squares; the chance of one square follows. */
const PAIRING_SCENES: Readonly<Record<PairingId, string>> = {
	'two-dice': 'Two dice: 36 equally likely squares, each with chance ',
	copy: 'Copy: the second die copies the first, so 6 squares can happen, each with chance ',
	mirror: 'Mirror: the second die shows 7 minus the first, so 6 squares can happen, each with chance ',
};

const STATUS: Readonly<Record<SumSetupId, { scene: (pairing: PairingId) => string; task: string }>> = {
	'two-dice-sum': {
		scene: () => 'Two fair dice: 36 equally likely squares, first die down, second die across. Each square has chance ',
		task: ' Count the squares for each total, pick a guess, then press Check.',
	},
	'dice-pairings': {
		scene: (pairing) => PAIRING_SCENES[pairing],
		task: ' Pick a guess for the spread of the total, then press Check.',
	},
};

export function statusLine(state: SumState): SpokenLine {
	const { scene, task } = STATUS[state.setupId];
	return line(scene(state.pairing), countChanceLine(1, squaresIn(state)), '.', state.checked ? '' : task);
}

/** Spoken only: the figure's name, which calls each control what a screen reader hears. */
const BOARD_LABELS: Readonly<Record<SumSetupId, { before: string; after: string }>> = {
	'two-dice-sum': {
		before: 'Two fair dice as a grid of 36 squares, first die down and second die across, with the chart of the totals covered. Set Your guess for the totals, then press Check.',
		after: 'Two fair dice as a grid of 36 squares, with a chart of the totals 2 to 12. Read a total with Read the total; its squares and its bar are marked.',
	},
	'dice-pairings': {
		before: 'Two dice as a grid of 36 squares, with the chart of their totals. Set Your guess for the standard deviation sigma of the total, then press Check.',
		after: 'Two dice paired three ways, with the chart of their totals and the mean marked. Switch the pairing with the presets, turn on the spread, and read a total with Read the total.',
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
const WHY_NOT: Readonly<Record<SumSetupId, Readonly<Record<string, SpokenLine>>>> = {
	'two-dice-sum': {
		equal: line('the totals are not equally likely. '),
		tie: line('7 stands alone at the top. '),
	},
	'dice-pairings': {
		'one-die': line('a second die widens the spread. '),
		twice: line("twice one die's ", SIGMA, ' needs the dice to move together. '),
	},
};

function totalsTail(state: SumState): SpokenLine {
	const [onlyPair] = pairsOf(state.pairing, 12);
	return line(
		'Six squares add to 7, five each to 6 and 8, and only ',
		pairLine(onlyPair),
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

/** Always about two independent dice, which the guess is about, whichever pairing shows now. */
function spreadTail(): SpokenLine {
	const { varianceX, varianceY, varianceTotal } = pairMoments('two-dice');
	return line(
		'For two independent dice the variances add: ',
		VARIANCE_OF_TOTAL,
		EQUALS,
		positionLine(varianceX),
		PLUS,
		positionLine(varianceY),
		THEN_EQUALS,
		amountLine(varianceTotal),
		', so ',
		SIGMA,
		EQUALS,
		rootLine(varianceTotal),
		", more than one die's ",
		sigmaLine(varianceX),
		' and less than twice it.',
	);
}

const VERDICT_TAILS: Readonly<Record<SumSetupId, (state: SumState) => SpokenLine>> = { 'two-dice-sum': totalsTail, 'dice-pairings': spreadTail };

export function verdictLine(state: SumState): SpokenLine | null {
	if (!state.checked || state.guess === null) return null;
	const { gate } = sumSetupOf(state);
	const why = state.guess === gate.answer ? '' : WHY_NOT[state.setupId][state.guess];
	return line(gateVerdictLead(gate, state.guess), ' ', why, VERDICT_TAILS[state.setupId](state));
}

/** What a pairing other than the guess's own does, said under the verdict so the two don't read as a contradiction. */
const VERDICT_SCOPES: Readonly<Partial<Record<PairingId, SpokenLine>>> = {
	copy: line('On Copy the dice move together, so ', SIGMA, " is twice one die's."),
	mirror: line('On Mirror the dice move against each other, so ', SIGMA, ' is 0.'),
};

/**
 * Under the verdict, on a pairing the guess wasn't about: "That verdict is for two independent dice, as on Two dice. On
 * Copy …". Null before Check and on the pairing the guess was about.
 */
export function verdictScopeLine(state: SumState): SpokenLine | null {
	const asked = sumSetupOf(state).pairing;
	if (!verdictLine(state) || state.pairing === asked) return null;
	const instead = VERDICT_SCOPES[state.pairing];
	if (!instead) throw new Error(`SumBoard: setup "${state.setupId}" says nothing under its verdict on the pairing "${state.pairing}"`);
	return line('That verdict is for two independent dice, as on ', presetNamed(state, asked).label, '. ', instead);
}

// ---- Mean and spread ----

/** "Mean total: μ = 3.5 + 3.5 = 7.", the same on every pairing: means always add. */
export function meanLine(state: SumState): SpokenLine | null {
	if (!marksUncovered(state)) return null;
	const { meanX, meanY, meanTotal } = pairMoments(state.pairing);
	return line('Mean total: ', MU, EQUALS, amountLine(meanX), PLUS, amountLine(meanY), EQUALS, amountLine(meanTotal), '.');
}

/** What each pairing's covariance says about how the two dice move. */
const COVARIANCE_MEANS: Readonly<Record<PairingId, string>> = {
	'two-dice': ': the dice are independent.',
	copy: ': the dice move together.',
	mirror: ': when one die is high, the other is low.',
};

/** The rule in symbols, written on the pairing the board opens on; the others go straight to its numbers. */
const VARIANCE_RULE: SpokenLine = {
	visible: 'Var[X] + Var[Y] + 2Cov[X, Y] = ',
	spoken: 'the variance of X plus the variance of Y plus 2 times the covariance of X and Y, equals ',
};

/** "(−35/12)" after "×": a negative factor is grouped, and the words need no grouping. */
function factorLine(value: Fraction): SpokenLine {
	const { visible, spoken } = positionLine(value);
	return { visible: value.numerator < 0 ? `(${visible})` : visible, spoken };
}

function varianceLine(pairing: PairingId, openingPairing: PairingId): SpokenLine {
	const { varianceX, varianceY, covariance, varianceTotal } = pairMoments(pairing);
	const numbers = line(positionLine(varianceX), PLUS, positionLine(varianceY), PLUS, '2', TIMES_PLAIN, factorLine(covariance));
	const end = varianceTotal.numerator === 0 ? line('The total is always 7.') : line(opening(SIGMA), EQUALS, rootLine(varianceTotal), '.');
	return line(opening(VARIANCE_OF_TOTAL), EQUALS, pairing === openingPairing ? VARIANCE_RULE : '', numbers, THEN_EQUALS, amountLine(varianceTotal), '. ', end);
}

/** One die's spread, the covariance, then the total's variance and σ; none while the spread is hidden. */
export function spreadLines(state: SumState): readonly SpokenLine[] {
	if (!state.spreadShown) return [];
	const { varianceX, covariance } = pairMoments(state.pairing);
	return [
		line('Each die alone: ', BARE_VARIANCE, amountLine(varianceX), ', ', sigmaLine(varianceX), '.'),
		line({ visible: 'Cov[X, Y]', spoken: 'The covariance of X and Y' }, EQUALS, positionLine(covariance), COVARIANCE_MEANS[state.pairing]),
		varianceLine(state.pairing, sumSetupOf(state).pairing),
	];
}

const presetNamed = (state: SumState, id: string): SumPreset => presetById(sumSetupOf(state).presets, id, `SumBoard: setup "${state.setupId}"`);

/** "Before: σ ≈ 2.4152 (Two dice). Now: σ ≈ 3.4157 (Copy)." */
export function ghostLine(state: SumState): SpokenLine | null {
	const ghost = visibleGhost(state);
	if (!ghost) return null;
	const sigmaOn = (pairing: PairingId) => line(sigmaLine(pairMoments(pairing).varianceTotal), aside(presetNamed(state, pairing).label), '.');
	return line('Before: ', sigmaOn(ghost), ' Now: ', sigmaOn(state.pairing));
}

// ---- Totals ----

/** "36 squares", or "6 squares that can happen" when the pairing rules some out. */
function squaresCounted(state: SumState): string {
	const canHappen = squaresIn(state);
	return canHappen === PAIRINGS[state.pairing].length ? `${canHappen} squares` : `${canHappen} squares that can happen`;
}

/** "Total 4: 3 of the 36 squares, P = 3/36 = 1/12. (1, 3), (2, 2) and (3, 1)."; a total no pair reaches has "none". */
export function readLine(state: SumState): SpokenLine {
	const pairs = pairsOf(state.pairing, state.read);
	const counted = line(`Total ${state.read}: ${pairs.length || 'none'} of the ${squaresCounted(state)}, `, BARE_CHANCE, pausedChance(state, state.read), '.');
	return pairs.length === 0 ? counted : line(counted, ' ', pairSentence(pairs));
}

/** Written out in full up to this many terms; a longer sum shows its first two and its last. */
const MAX_WRITTEN_TERMS = 3;

const termLine = ({ first, second }: DicePair): SpokenLine => ({ visible: `P(${first})P(${second})`, spoken: `the chance of ${first} times the chance of ${second}` });

const joinTerms = (terms: readonly DicePair[]): SpokenLine => line(...terms.flatMap((term, index) => (index === 0 ? [termLine(term)] : [THEN_PLUS, termLine(term)])));

/** The total's chance as a sum over its pairs. Only independent dice have one: elsewhere P(1)P(6) isn't a pair's chance. */
export function convolutionLine(state: SumState): SpokenLine | null {
	if (state.pairing !== 'two-dice') return null;
	const pairs = pairsOf(state.pairing, state.read);
	const sum =
		pairs.length <= MAX_WRITTEN_TERMS
			? joinTerms(pairs)
			: line(joinTerms(pairs.slice(0, 2)), { visible: ' + … + ', spoken: ', and so on up to ' }, termLine(pairs[pairs.length - 1]));
	return line(opening(totalIs(state, state.read)), EQUALS, sum, THEN_EQUALS, String(pairs.length), TIMES_PLAIN, countChanceLine(1, squaresIn(state)), '.');
}

export function tallestLine(state: SumState): SpokenLine {
	const tallest = tallestTotals(state.pairing);
	const [total] = tallest;
	if (tallest.length === 1) return line(`Tallest bar: total ${total}, `, totalIs(state, total), EQUALS, pausedChance(state, total), '.');
	return line(`Tallest bars: totals ${joinWords(tallest.map(String))}, `, { visible: 'each P = ', spoken: 'each with a chance of ' }, pausedChance(state, total), '.');
}

/** The readouts under the chart, in every count board's order: mean, spread, ghost, tallest, read. None while it is covered. */
export function readoutLines(state: SumState): readonly SpokenLine[] {
	if (chartCovered(state)) return [];
	return [meanLine(state), ...spreadLines(state), ghostLine(state), tallestLine(state), readLine(state), convolutionLine(state)].filter((found) => found !== null);
}

const CHALK_NOTES: Readonly<Record<SumSetupId, string | null>> = { 'two-dice-sum': 'more pairs reach the middle', 'dice-pairings': null };

/** The note above the chart, once the reader has seen the shape. */
export const chalkNote = (state: SumState): string | null => (chartCovered(state) ? null : CHALK_NOTES[state.setupId]);

// ---- Table ----

export interface SumTable {
	caption: SpokenLine;
	headers: readonly TableCell[];
	rows: readonly (readonly TableCell[])[];
}

/** The table's caption, and the part of its announcement that says what it lists. */
const TABLE_WORDS: Readonly<Record<SumSetupId, { caption: (state: SumState) => SpokenLine; lists: string }>> = {
	'two-dice-sum': { caption: () => line('The 11 totals of two dice'), lists: 'their squares and chances' },
	'dice-pairings': {
		caption: (state) => line('The totals of two dice, paired as ', presetNamed(state, state.pairing).label),
		lists: 'the squares that can happen and their chances',
	},
};

/** "(1, 6), (2, 5)": the cell breaks between pairs, never inside one. A total no pair reaches reads "none". */
function pairsCell(pairs: readonly DicePair[]): SpokenLine {
	if (pairs.length === 0) return line('none');
	return {
		visible: pairs.map((pair) => pairLine(pair).visible).join(', '),
		spoken: pairs.map((pair) => pair.spoken).join('; '),
	};
}

/** "6/36 = 1/6", which breaks before its "=" only. */
const chanceCell = (state: SumState, total: number): SpokenLine => countChanceLine(pairsOf(state.pairing, total).length, squaresIn(state), { place: 'cell' });

export function tableOf(state: SumState): SumTable {
	const { first, last } = sumSetupOf(state).axis;
	const shown = Array.from({ length: last - first + 1 }, (_, index) => first + index);
	return {
		caption: TABLE_WORDS[state.setupId].caption(state),
		headers: ['Total', 'Squares', 'Chance'],
		rows: shown.map((total) => [String(total), pairsCell(pairsOf(state.pairing, total)), chanceCell(state, total)]),
	};
}

/** The Table view announcement after its fixed opening. */
export function tableFoldBody(state: SumState): SpokenLine {
	const all = squaresIn(state);
	return line(`It lists the 11 totals with ${TABLE_WORDS[state.setupId].lists}; the chances add up to `, countChanceLine(all, all), '.');
}

// ---- Announcements ----

export const alreadyShowingLine = (state: SumState, presetId: string): string => `${presetNamed(state, presetId).label.spoken} is already showing.`;

/**
 * What the live region says once `action` has led to `state`; null when the control or the verdict speaks for itself, or
 * the table waits for the chart.
 */
export function sumAnnouncement(state: SumState, action: SumAction): string | null {
	switch (action.type) {
		case 'read':
			return state.refusal ? refusalText(state.refusal) : readLine(state).spoken;
		case 'guess':
			return null;
		case 'check':
			// Once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.refusal ? refusalText(state.refusal) : null;
		case 'spread':
			return state.spreadShown ? spokenSentences(...spreadLines(state)) : 'Spread hidden.';
		case 'preset':
			return spokenSentences(statusLine(state), meanLine(state), ghostLine(state));
		case 'table':
			return controlsFor(state).includes('table') ? tableFoldAnnouncement(action.open, tableFoldBody(state).spoken) : null;
		case 'reset':
			return 'Board reset.';
	}
}
