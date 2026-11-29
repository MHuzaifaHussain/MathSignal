// The sentences of the ruler setups that declare their own copy (decision 0026, spec "Setup exp-slope" and "Setup
// activation-slopes"): the status line, the board label, the guess label, Check's verdicts, line C, the Table view's
// value table and body, and the note under the h slider.
// describe.ts sends a state here when its setup has `copy`; the published setups never come here. Every number goes
// through numbers.ts, and the parts both copies use come from rulerText.ts.
import { toNumber, type Fraction } from '../boardMath.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import type { FloatCurveId } from './floatCurves.ts';
import type { CurveTable } from './describe.ts';
import type { CurveFunction } from './functions.ts';
import { asFloat, curveMiss, curveRuler, curveSlope, curveValue } from './model.ts';
import { floatNumber, listLine, numberLine, positionLine, type BoardNumber } from './numbers.ts';
import { at, comparison, cornerReadout, domainEdge, guessStatusLine, hNoteOpening, line, preCheckSlopes, questionPoint, rulerBoardLabel, showsRise, showsValueTable, tableShowsMiss } from './rulerText.ts';
import { ALL_H_INDICES, H_LADDER, PRE_CHECK_H_INDICES, pointValue, setupGuessValue, type Setup } from './setups.ts';
import { allowedHIndices, covered, curveFor, curveNameFor, hOf, pointOf, setupOf, type CurveState } from './state.ts';

const DIVIDED_BY: SpokenLine = { visible: ' ÷ ', spoken: ' divided by ' };
/** Ends every float table's body: "≈" itself is said "about". */
const ROUNDED: SpokenLine = { visible: ' Values with ≈ are rounded to 4 decimal places.', spoken: ' Values said with about are rounded to 4 decimal places.' };
/** Counts the value table's caption writes as words: "seven points". */
const COUNT_WORDS: readonly string[] = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** How the h note names a curve whose domain trims the ladder. */
const DOMAIN_CURVE_NAMES: Partial<Readonly<Record<FloatCurveId, string>>> = { log: 'log' };

export function guessLabel(state: CurveState): SpokenLine | null {
	const label = setupOf(state).guessLabel;
	if (!label) throw new Error(`floatRulerCopy: setup "${state.setupId}" has no guess label`);
	return label;
}

export function statusLine(state: CurveState): SpokenLine | null {
	return covered(state) ? guessStatusLine(state) : null;
}

export function boardLabel(state: CurveState): SpokenLine | null {
	return rulerBoardLabel(state, guessLabel(state) as SpokenLine);
}

/** The setup's answer, a Fraction on its guess grid. */
function answerOf(setup: Setup): Fraction {
	if (!setup.guess) throw new Error(`floatRulerCopy: setup "${setup.id}" has no guess`);
	return setupGuessValue(setup, setup.guess.answerIndex);
}

/**
 * activation-slopes states one list for both sides and says they rise to the answer, which holds only on a curve whose
 * left and right rulers print alike and stay under it (sigmoid at 0); anything else is a mistake in setups.ts.
 */
function bothSidesList(right: readonly BoardNumber[], left: readonly BoardNumber[], answer: Fraction): SpokenLine {
	const list = listLine(right);
	if (listLine(left).visible !== list.visible) throw new Error(`floatRulerCopy: the left rulers (${listLine(left).visible}) differ from the right (${list.visible})`);
	if (right.some((slope) => asFloat(slope) >= toNumber(answer))) throw new Error(`floatRulerCopy: a ruler's slope in ${list.visible} is not below ${toNumber(answer)}`);
	return list;
}

/** After "Yes, 1." or "Here it is: 1.": what the pre-Check rulers showed. */
function evidenceLine(setup: Setup, f: CurveFunction, a: Fraction): SpokenLine {
	const answer = answerOf(setup);
	const { right, left } = preCheckSlopes(f, a);
	switch (setup.copy) {
		case 'exp-slope':
			return line(' Rulers to the right gave ', listLine(right), '; rulers to the left gave ', listLine(left), '. Both sides close in on ', positionLine(answer), ", the curve's height at ", at(f.variable, a), '.');
		case 'activation-slopes':
			return line(' Rulers gave ', bothSidesList(right, left, answer), ', closing in on ', positionLine(answer), ' from below on both sides.');
		case undefined:
			throw new Error(`floatRulerCopy: setup "${setup.id}" has no copy of its own`);
	}
}

/** After "Not yet: {g} is not where the rulers close in.": where to look instead. */
function missHint(setup: Setup, f: CurveFunction, a: Fraction): SpokenLine {
	switch (setup.copy) {
		case 'exp-slope':
			return line(' The slope at ', at(f.variable, a), ' sits between the left and right rulers.');
		case 'activation-slopes': {
			const { right, left } = preCheckSlopes(f, a);
			return line(' They give ', bothSidesList(right, left, answerOf(setup)), ' as they shorten.');
		}
		case undefined:
			throw new Error(`floatRulerCopy: setup "${setup.id}" has no copy of its own`);
	}
}

/** Check's verdict, or null while there is none. */
export function feedbackLine(state: CurveState): SpokenLine | null {
	const setup = setupOf(state);
	const { f, a } = questionPoint(state);
	const answer = positionLine(answerOf(setup));
	if (state.answerShown) return line('Here it is: ', answer, '.', evidenceLine(setup, f, a));
	if (state.checked) return line('Yes, ', answer, '.', evidenceLine(setup, f, a));
	if (!state.missShown) return null;
	const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
	return line('Not yet: ', positionLine(setupGuessValue(setup, state.guessIndex)), ' is not where the rulers close in.', missHint(setup, f, a), nudge);
}

/** "1 ÷ 1.5": log x's slope at x, written as what it is. */
const oneOver = (x: Fraction): SpokenLine => line('1', DIVIDED_BY, positionLine(x));

/** How the tangent's slope relates to the curve at a: eˣ's equals its height, bˣ's is a fixed multiple of it, log x's is 1 ÷ x. */
function slopeRelation(f: CurveFunction, a: Fraction, slope: BoardNumber): SpokenLine {
	switch (f.id) {
		case 'exp':
			return line(', the same as the height ', numberLine(curveValue(f, a)));
		case 'pow2':
		case 'pow3': {
			const height = curveValue(f, a);
			// The ratio is log b, never exact (spec rule 8).
			return line(', which is ', numberLine(floatNumber(asFloat(slope) / asFloat(height))), ' times the height ', numberLine(height));
		}
		case 'log':
			return line(', which is ', oneOver(a));
		// The activations' slopes are stated bare: their formulas belong to later pages (spec "Float catalog").
		case 'sigmoid':
		case 'tanh':
		case 'gelu':
		case 'relu':
			return line('');
		default:
			throw new Error(`floatRulerCopy: no tangent sentence for ${f.id}`);
	}
}

/** Line C, in the Tangent and Slope curve stages only. */
export function tangentLine(state: CurveState): SpokenLine | null {
	if (covered(state) || (state.stage !== 'tangent' && state.stage !== 'slope-curve')) return null;
	const f = curveFor(state);
	const a = pointOf(state);
	const slope = curveSlope(f, a);
	if (slope.kind === 'corner') return cornerReadout(state, slope);
	const where = at(f.variable, a);
	if (state.stage === 'slope-curve') {
		const tail = f.id === 'exp' ? line(', its own height.') : f.id === 'log' ? line(', which is ', oneOver(a), '.') : line('.');
		return line('Slope curve: at ', where, ' the slope of ', curveNameFor(state), ' is ', numberLine(slope.value), tail);
	}
	const miss = curveMiss(f, a, hOf(state));
	if (!miss) throw new Error(`floatRulerCopy: ${f.id} has a tangent at ${positionLine(a).visible} but no miss`);
	return line('Tangent at ', where, ': slope ', numberLine(slope.value), slopeRelation(f, a, slope.value), '.', comparison(curveRuler(f, a, hOf(state)).slope, miss));
}

/** The x rows of the value table, as Fractions; throws on a setup that gives none. */
function valueRows(state: CurveState): Fraction[] {
	const rows = setupOf(state).tableValueRows;
	if (!rows) throw new Error(`floatRulerCopy: setup "${state.setupId}" has no value table`);
	return rows.map(pointValue);
}

/** "seven", for the caption; a count outside COUNT_WORDS is a mistake in setups.ts. */
function countWord(count: number): string {
	const word = COUNT_WORDS[count];
	if (word === undefined) throw new Error(`floatRulerCopy: no word for a count of ${count}`);
	return word;
}

/** The Slope curve stage's table: the curve and its slope at the setup's fixed points; "none" where a corner has no slope. */
export function valueTable(state: CurveState): CurveTable {
	const f = curveFor(state);
	const rows = valueRows(state);
	return {
		caption: line(curveNameFor(state), ` and its slope at ${countWord(rows.length)} points`),
		columns: [line(f.variable), line('Value'), line('Slope')],
		rows: rows.map((x) => {
			const slope = curveSlope(f, x);
			const slopeCell = slope.kind === 'value' ? numberLine(slope.value) : line('none');
			return { key: positionLine(x).visible, header: positionLine(x), cells: [{ line: numberLine(curveValue(f, x)) }, { line: slopeCell }] };
		}),
	};
}

/** The body of the Table view announcement, after the shared opening. */
export function tableFoldBody(state: CurveState): SpokenLine | null {
	if (showsValueTable(state)) return line('It lists ', curveNameFor(state), ` and its slope at ${valueRows(state).length} points.`, ROUNDED);
	const f = curveFor(state);
	const a = pointOf(state);
	const allowed = allowedHIndices(state);
	const from = line(`It lists the ${allowed.length} rulers from `, at(f.variable, a));
	if (tableShowsMiss(state)) return line(from, ", with their slope and how far each misses the tangent's slope.", ROUNDED);
	const hidesRise = allowed.some((index) => !showsRise(curveRuler(f, a, H_LADDER[index])));
	return line(from, ', with their rise and slope', hidesRise ? '; rises are shown for rulers of length 0.25 or more' : '', '.', ROUNDED);
}

/** The note under the h slider: 0020's, and on a curve with a domain, which rulers are left out at this point. */
export function ladderNote(state: CurveState): SpokenLine | null {
	const offered = covered(state) ? PRE_CHECK_H_INDICES : ALL_H_INDICES;
	const opening = hNoteOpening(state);
	if (allowedHIndices(state).length === offered.length) return opening;
	const f = curveFor(state);
	const name = f.kind === 'float' ? DOMAIN_CURVE_NAMES[f.id] : undefined;
	if (!name) throw new Error(`floatRulerCopy: ${f.id} trims the ladder but has no name for the h note`);
	return line(opening, ' Rulers that reach ', at(f.variable, domainEdge(state)), ` or below are left out: ${name} has no value there.`);
}
