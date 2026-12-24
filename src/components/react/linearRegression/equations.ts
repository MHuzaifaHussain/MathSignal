// A line as the reader sees it written: "arm span = height − 2 cm". Numbers print through functionCurve/numbers.ts.
// Design and reasoning: decision 0032.
import { absoluteFraction, compareFractions, formatFraction, fraction, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import { EXACT_DECIMAL_PLACES, exactNumber, numberLine } from '../functionCurve/numbers.ts';
import type { Line } from './model.ts';

const ONE = fraction(1, 1);

/** The exact decimal. A rounded number inside an equation would make the equation false, so it throws instead. */
function exactDecimal(value: Fraction): string {
	if (!terminatesWithin(value, EXACT_DECIMAL_PLACES)) throw new Error(`equations.equationText: ${formatFraction(value)} has no exact decimal`);
	return numberLine(exactNumber(value)).visible;
}

/**
 * "y name = slope × x name ± intercept", then the unit. A slope of 1 and an intercept of 0 are left out, a flat line is
 * its intercept alone, and a negative intercept is subtracted, never added as "+ −2".
 */
export function equationText({ slope, intercept }: Line, xName: string, yName: string, unit: string): string {
	if (slope.numerator === 0) return `${yName} = ${exactDecimal(intercept)} ${unit}`;
	const scaled = compareFractions(slope, ONE) === 0 ? xName : `${exactDecimal(slope)} × ${xName}`;
	if (intercept.numerator === 0) return `${yName} = ${scaled} ${unit}`;
	const sign = intercept.numerator < 0 ? '−' : '+';
	return `${yName} = ${scaled} ${sign} ${exactDecimal(absoluteFraction(intercept))} ${unit}`;
}
