// The sentences of the ruler setups that declare their own copy (decision 0026, spec "Setup exp-slope"): the status line,
// the board label, the guess label, Check's verdicts, line C, the Table view's body and the note under the h slider.
// describe.ts sends a state here when its setup has `copy`; the published setups never come here. Every number goes
// through numbers.ts. This module and describe.ts import each other, so nothing here reads describe.ts at load time.
import type { Fraction } from '../boardMath.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { comparison, domainEdge, line, pointLabel, showsRise, tableShowsMiss } from './describe.ts';
import type { FloatCurveId } from './floatCurves.ts';
import type { CurveFunction } from './functions.ts';
import { asFloat, curveMiss, curveRuler, curveSlope, curveValue } from './model.ts';
import { floatNumber, listLine, numberLine, positionLine, type BoardNumber } from './numbers.ts';
import { ALL_H_INDICES, H_LADDER, PRE_CHECK_H_INDICES, pointValue, rulerPresetOf, setupGuessValue } from './setups.ts';
import { allowedHIndices, covered, curveFor, curveNameFor, hOf, pointOf, setupOf, type CurveState } from './state.ts';

const EQUALS: SpokenLine = { visible: ' = ', spoken: ' equals ' };
const DIVIDED_BY: SpokenLine = { visible: ' ÷ ', spoken: ' divided by ' };
/** Ends every float table's body: "≈" itself is said "about". */
const ROUNDED: SpokenLine = { visible: ' Values with ≈ are rounded to 4 decimal places.', spoken: ' Values said with about are rounded to 4 decimal places.' };
/** How the h note names a curve whose domain trims the ladder. */
const DOMAIN_CURVE_NAMES: Partial<Readonly<Record<FloatCurveId, string>>> = { log: 'log' };

/** A grid position: "x = 1", spoken "x equals 1". */
const at = (variable: string, value: Fraction): SpokenLine => line(variable, EQUALS, positionLine(value));

/** The point the setup asks about, the opening preset's: x = 0 on eˣ. */
function questionPoint(state: CurveState): { f: CurveFunction; a: Fraction } {
	const preset = rulerPresetOf(setupOf(state).openingPreset);
	return { f: preset.curve, a: pointValue(preset.xIndex) };
}

export function guessLabel(state: CurveState): SpokenLine | null {
	const label = setupOf(state).guessLabel;
	if (!label) throw new Error(`floatRulerCopy: setup "${state.setupId}" has no guess label`);
	return label;
}

export function statusLine(state: CurveState): SpokenLine | null {
	if (!covered(state)) return null;
	const { f, a } = questionPoint(state);
	return line('Find the slope exactly at ', at(f.variable, a), ': try rulers on both sides, set your guess, then press Check.');
}

export function boardLabel(state: CurveState): SpokenLine | null {
	const from = line(' with a ruler from ', at(curveFor(state).variable, pointOf(state)), '.');
	if (!covered(state)) return line('The curve ', curveNameFor(state), from, ` Move the point with the ${pointLabel(state)} slider and choose the ruler with Ruler length h.`);
	return line('The curve ', curveNameFor(state), from, ' Choose the ruler with the Ruler length h slider, set ', guessLabel(state) as SpokenLine, ', then press Check.');
}

/** The pre-Check rulers' slopes at the question point: the right side longest first, then the left side longest first. */
function preCheckSlopes(f: CurveFunction, a: Fraction): { right: BoardNumber[]; left: BoardNumber[] } {
	const rulers = PRE_CHECK_H_INDICES.map((index) => H_LADDER[index]);
	const slope = (h: Fraction) => curveRuler(f, a, h).slope;
	return { right: rulers.filter((h) => h.numerator > 0).reverse().map(slope), left: rulers.filter((h) => h.numerator < 0).map(slope) };
}

/** Check's verdict, or null while there is none. */
export function feedbackLine(state: CurveState): SpokenLine | null {
	const setup = setupOf(state);
	if (!setup.guess) throw new Error(`floatRulerCopy: setup "${setup.id}" has no guess`);
	const { f, a } = questionPoint(state);
	const answer = positionLine(setupGuessValue(setup, setup.guess.answerIndex));
	const { right, left } = preCheckSlopes(f, a);
	const evidence = line(
		' Rulers to the right gave ',
		listLine(right),
		'; rulers to the left gave ',
		listLine(left),
		'. Both sides close in on ',
		answer,
		", the curve's height at ",
		at(f.variable, a),
		'.',
	);
	if (state.answerShown) return line('Here it is: ', answer, '.', evidence);
	if (state.checked) return line('Yes, ', answer, '.', evidence);
	if (!state.missShown) return null;
	const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
	return line('Not yet: ', positionLine(setupGuessValue(setup, state.guessIndex)), ' is not where the rulers close in. The slope at ', at(f.variable, a), ` sits between the left and right rulers.${nudge}`);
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
	if (slope.kind !== 'value') throw new Error(`floatRulerCopy: ${f.id} has no tangent at ${positionLine(a).visible}`);
	const where = at(f.variable, a);
	if (state.stage === 'slope-curve') {
		const tail = f.id === 'exp' ? line(', its own height.') : f.id === 'log' ? line(', which is ', oneOver(a), '.') : line('.');
		return line('Slope curve: at ', where, ' the slope of ', curveNameFor(state), ' is ', numberLine(slope.value), tail);
	}
	const miss = curveMiss(f, a, hOf(state));
	if (!miss) throw new Error(`floatRulerCopy: ${f.id} has a tangent at ${positionLine(a).visible} but no miss`);
	return line('Tangent at ', where, ': slope ', numberLine(slope.value), slopeRelation(f, a, slope.value), '.', comparison(curveRuler(f, a, hOf(state)).slope, miss));
}

/** The body of the Table view announcement, after the shared opening. */
export function tableFoldBody(state: CurveState): SpokenLine | null {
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
	const first = line('h', EQUALS, '0 is left out: rise 0 over run 0 has no value.');
	const isCovered = covered(state);
	const offered = isCovered ? PRE_CHECK_H_INDICES : ALL_H_INDICES;
	const opening = isCovered ? line(first, ' Shorter rulers appear after Check.') : first;
	if (allowedHIndices(state).length === offered.length) return opening;
	const f = curveFor(state);
	const name = f.kind === 'float' ? DOMAIN_CURVE_NAMES[f.id] : undefined;
	if (!name) throw new Error(`floatRulerCopy: ${f.id} trims the ladder but has no name for the h note`);
	return line(opening, ' Rulers that reach ', at(f.variable, domainEdge(state)), ` or below are left out: ${name} has no value there.`);
}
