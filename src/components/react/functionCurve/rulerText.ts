// The sentence parts both ruler-family copies use: describe.ts (the published setups) and floatRulerCopy.ts (the
// setups that declare their own copy). It imports neither, so the two copies share one wording without importing
// each other. Every number goes through numbers.ts. Design and reasoning: decisions 0020 and 0026.
import { absoluteFraction, compareFractions, fraction, type Fraction } from '../boardMath.ts';
import { capitalize } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableCell, type CurveCell } from './curveTable.ts';
import { isFloatCurve, type CurveFunction } from './functions.ts';
import { curveRuler, curveSlope, type BoardMiss, type BoardRuler } from './model.ts';
import { exactNumber, numberLine, positionLine, sizeLine, type BoardNumber } from './numbers.ts';
import { H_LADDER, PRE_CHECK_H_INDICES, pointValue, rulerPresetOf } from './setups.ts';
import { covered, curveFor, curveNameFor, pointOf, setupOf, type CurveState } from './state.ts';

export type Part = string | SpokenLine;

/** Joins plain text and spoken pairs into one pair. */
export function line(...parts: Part[]): SpokenLine {
	const visible = parts.map((part) => (typeof part === 'string' ? part : part.visible)).join('');
	const spoken = parts.map((part) => (typeof part === 'string' ? part : part.spoken)).join('');
	return { visible, spoken };
}

export const EQUALS: SpokenLine = { visible: ' = ', spoken: ' equals ' };
export const TIMES: SpokenLine = { visible: ' × ', spoken: ' times ' };

/** Several lines as one announcement. */
export const spokenAll = (lines: readonly SpokenLine[]): string => lines.map((entry) => entry.spoken).join(' ');

/** A grid position: "x = 1", spoken "x equals 1". */
export const at = (variable: string, value: Fraction): SpokenLine => line(variable, EQUALS, positionLine(value));

/** The point slider's label, "Point x". */
export function pointLabel(state: CurveState): string {
	return `Point ${curveFor(state).variable}`;
}

/** The point the setup asks about, the opening preset's: x = 1 on ruler-to-tangent, x = 0 on corner and exp-slope. */
export function questionPoint(state: CurveState): { f: CurveFunction; a: Fraction; name: SpokenLine } {
	const preset = rulerPresetOf(setupOf(state).openingPreset);
	return { f: preset.curve, a: pointValue(preset.xIndex), name: preset.name };
}

/** The pre-Check rulers' slopes at a point: the right side longest first, then the left side longest first. */
export function preCheckSlopes(f: CurveFunction, a: Fraction): { right: readonly BoardNumber[]; left: readonly BoardNumber[] } {
	const slopes = PRE_CHECK_H_INDICES.map((index) => ({ h: H_LADDER[index], slope: curveRuler(f, a, H_LADDER[index]).slope }));
	const right = slopes.filter((entry) => entry.h.numerator > 0).reverse();
	const left = slopes.filter((entry) => entry.h.numerator < 0);
	return { right: right.map((entry) => entry.slope), left: left.map((entry) => entry.slope) };
}

/** The closing words of a status line that asks for a slope guess. */
export const TRY_RULERS = ': try rulers on both sides, set your guess, then press Check.';

/** The status line of a setup with a slope guess, while the board is covered. */
export function guessStatusLine(state: CurveState): SpokenLine {
	const { f, a } = questionPoint(state);
	return line('Find the slope exactly at ', at(f.variable, a), TRY_RULERS);
}

/** " with a ruler from x = 1.", the board label's middle. */
export const rulerFrom = (state: CurveState): SpokenLine => line(' with a ruler from ', at(curveFor(state).variable, pointOf(state)), '.');

/**
 * The board label after Check on every ruler setup, and before Check on a setup with a slope guess, which names the
 * guess slider (`guessName`).
 */
export function rulerBoardLabel(state: CurveState, guessName: Part): SpokenLine {
	const opening = line('The curve ', curveNameFor(state), rulerFrom(state));
	if (!covered(state)) return line(opening, movePointSentence(pointLabel(state)));
	return line(opening, chooseRulerSentence(guessName));
}

/** The board label's closing sentence before Check, with its leading space. */
export const chooseRulerSentence = (guessName: Part): SpokenLine => line(' Choose the ruler with the Ruler length h slider, set ', guessName, ', then press Check.');

/** The board label's closing sentence after Check, with its leading space: " Move the point with the Point x slider …". */
export const movePointSentence = (pointName: string): string => ` Move the point with the ${pointName} slider and choose the ruler with Ruler length h.`;

/** The h note: why h = 0 is missing, and while the board is covered that shorter rulers come later. */
export function hNoteLine(isCovered: boolean): SpokenLine {
	const first = line('h', EQUALS, '0 is left out: rise 0 over run 0 has no value.');
	return isCovered ? line(first, ' Shorter rulers appear after Check.') : first;
}

/** The h note's opening on a ruler board. */
export const hNoteOpening = (state: CurveState): SpokenLine => hNoteLine(covered(state));

/** Rulers this long or longer print their rise even with a float end (spec rule 5): the pre-Check lengths. */
const RISE_SHOWN_FROM = fraction(1, 4);

/**
 * True when a ruler's rise is printed (spec rule 5): always when it is exact, else only from |h| = 0.25, since a float
 * rise of a shorter ruler keeps too few significant digits at 4 places. It reads only the rise and the run, so any
 * ruler shape with those two can use it (the logit family's sigmoid ruler, decision 0034).
 */
export function showsRise(r: Pick<BoardRuler, 'rise' | 'run'>): boolean {
	return r.rise.kind === 'exact' || compareFractions(absoluteFraction(r.run), RISE_SHOWN_FROM) >= 0;
}

/** " This ruler's slope, 2.01, is 0.01 above it." */
export function comparison(rulerSlope: BoardNumber, result: BoardMiss): SpokenLine {
	const start = line(" This ruler's slope, ", numberLine(rulerSlope), ', ');
	if (result.kind === 'matches') return line(start, 'matches it.');
	return line(start, 'is ', sizeLine(result.size), ` ${result.kind} it.`);
}

/** A ruler table's Miss cell: "matches", or the size and its side ("0.004501 above"), which may wrap before the side. */
export function missCell(result: BoardMiss): CurveCell {
	if (result.kind === 'matches') return tableCell(line('matches'), false);
	return tableCell(line(sizeLine(result.size), ` ${result.kind}`), true);
}

/** A table's row header at a grid position, marked on the row the plane draws. */
export const rowHeaderLine = (value: Fraction, shown: boolean): SpokenLine => line(positionLine(value), shown ? ' (shown)' : '');

/** Where the curve's domain stops (log x: 0); throws on a curve with no domain, which never trims h. */
export function domainEdge(state: CurveState): Fraction {
	const f = curveFor(state);
	if (!isFloatCurve(f) || f.domain === null) throw new Error(`FunctionCurve: ${f.id} has no domain edge, so no ruler is left out`);
	return fraction(f.domain.above, 1);
}

export const capitalized = (part: SpokenLine): SpokenLine => ({ visible: capitalize(part.visible), spoken: capitalize(part.spoken) });

/** A slope on either side of a corner, always exact. */
export const cornerSide = (value: Fraction): SpokenLine => numberLine(exactNumber(value));

/** "rulers to the right give 1, rulers to the left give 0" */
const twoSides = (right: Fraction, left: Fraction) => line('rulers to the right give ', cornerSide(right), ', rulers to the left give ', cornerSide(left));

/** Line C at a corner (0020): "No tangent at x = 0: …" in Tangent, "Slope curve: ReLU has no slope at x = 0. …" after. */
export function cornerReadout(state: CurveState, corner: { left: Fraction; right: Fraction }): SpokenLine {
	const where = at(curveFor(state).variable, pointOf(state));
	const sides = twoSides(corner.right, corner.left);
	if (state.stage === 'slope-curve') return line('Slope curve: ', curveNameFor(state), ' has no slope at ', where, '. ', capitalized(sides), '.');
	return line('No tangent at ', where, ': ', sides, '.');
}

/** True when the table lists the curve and its slope at fixed points: Slope curve, on a setup that gives the points. */
export function showsValueTable(state: CurveState): boolean {
	return !covered(state) && state.stage === 'slope-curve' && setupOf(state).tableValueRows !== undefined;
}

/** True when the table compares each ruler with the tangent: Tangent or Slope curve, at a point that has one. */
export function tableShowsMiss(state: CurveState): boolean {
	if (covered(state) || (state.stage !== 'tangent' && state.stage !== 'slope-curve')) return false;
	return curveSlope(curveFor(state), pointOf(state)).kind === 'value';
}
