// The logit family's exact model. The reader picks a probability p from a ladder of nine exact Fractions, and the point
// sits at z = logit(p), so exactness is keyed by p: the height, the slopes and the odds are Fractions computed from p,
// never read back from a float, while z and everything measured on the plane (ruler ends, rises, ruler slopes, misses,
// losses) are floats, except at p = 1/2, where z = 0 and the ruler's end are exact. Pure, so scripts/check-boards.mjs
// checks it. Design and reasoning: decision 0034.
import { addFractions, compareFractions, divideFractions, formatFraction, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { FLOAT_CATALOG, LOGIT_FAMILY_CURVES } from '../functionCurve/floatCurves.ts';
import { asFloat, floatMiss, type BoardMiss } from '../functionCurve/model.ts';
import { exactNumber, floatNumber, type BoardNumber } from '../functionCurve/numbers.ts';
import { H_LADDER, PRE_CHECK_H_INDICES } from '../functionCurve/setups.ts';

const f = fraction;
const ZERO = f(0, 1);
const ONE = f(1, 1);

/**
 * The probabilities the point can take, low to high. They live here, not in logitSetups.ts (which exports them again),
 * because the model reads them and the setup's import-time check reads the model.
 */
export const PROBABILITY_LADDER: readonly Fraction[] = [f(1, 100), f(1, 10), f(1, 5), f(1, 4), f(1, 2), f(3, 4), f(4, 5), f(9, 10), f(99, 100)];
/** The point the question asks about, p = 0.75: where the board opens and stays until Check. */
export const QUESTION_P_INDEX = 5;

/** The outcome y a loss is measured against: 1 it happened, 0 it did not. */
export type LogitOutcome = 1 | 0;

/** 1 − p, exactly. */
export const complement = (p: Fraction): Fraction => subtractFractions(ONE, p);

/** The odds p/(1 − p) as reduced whole numbers, "3 to 1". Throws unless 0 < p < 1. */
export function oddsOf(p: Fraction): { forOne: number; againstOne: number } {
	if (compareFractions(p, ZERO) <= 0 || compareFractions(p, ONE) >= 0) throw new Error(`logitModel.oddsOf: p = ${formatFraction(p)} is not strictly between 0 and 1`);
	const odds = divideFractions(p, complement(p));
	return { forOne: odds.numerator, againstOne: odds.denominator };
}

/**
 * z = logit(p), where sigmoid(z) = p: exactly 0 at even odds, else a float. As a difference of two logs of whole numbers,
 * z(1 − p) is −z(p) to the bit, so a mirror pair always prints as one.
 */
export function zOf(p: Fraction): BoardNumber {
	const { forOne, againstOne } = oddsOf(p);
	return forOne === againstOne ? exactNumber(ZERO) : floatNumber(Math.log(forOne) - Math.log(againstOne));
}

/** The sigmoid's height at the point: p itself. */
export const heightOf = (p: Fraction): BoardNumber => exactNumber(p);

const sigmoidSlope = (p: Fraction): Fraction => multiplyFractions(p, complement(p));

/** The sigmoid's slope at the point, p(1 − p). */
export const sigmoidSlopeOf = (p: Fraction): BoardNumber => exactNumber(sigmoidSlope(p));

/** The logit's slope at p, 1/(p(1 − p)), from the catalog curve, its one source. */
export function logitSlopeOf(p: Fraction): BoardNumber {
	const slope = LOGIT_FAMILY_CURVES.logit.exactSlope(p);
	if (slope === null) throw new Error(`logitModel.logitSlopeOf: the logit declares no exact slope at p = ${formatFraction(p)}`);
	return exactNumber(slope);
}

/**
 * The log loss at p for the outcome y: −log p when y = 1, −log(1 − p) when y = 0. It takes the logs of p's own whole
 * numbers, never the log of a rounded sigmoid.
 */
export function lossOf(p: Fraction, y: LogitOutcome): BoardNumber {
	const chance = y === 1 ? p : complement(p);
	return floatNumber(Math.log(chance.denominator) - Math.log(chance.numerator));
}

/** The loss's slope along z, p − y. */
export const lossSlopeOf = (p: Fraction, y: LogitOutcome): BoardNumber => exactNumber(subtractFractions(p, f(y, 1)));

/** A ruler on the sigmoid from the point at p: the z of its other end, its rise, its run h and its slope. */
export interface SigmoidRuler {
	end: BoardNumber;
	rise: BoardNumber;
	run: Fraction;
	slope: BoardNumber;
}

/**
 * The ruler on sigmoid(z) from z = logit(p) to z + h: curveRuler's twin for a start that is a float (curveRuler takes a
 * Fraction). The start's height is the exact p, and the rise and slope come from the unrounded values. A ruler of length
 * 0 has no slope, so h = 0 throws.
 */
export function sigmoidRuler(p: Fraction, h: Fraction): SigmoidRuler {
	if (h.numerator === 0) throw new Error(`logitModel.sigmoidRuler: h = 0 on sigmoid at p = ${formatFraction(p)} has no slope`);
	const z = zOf(p);
	const end = z.kind === 'exact' ? exactNumber(addFractions(z.value, h)) : floatNumber(z.value + toNumber(h));
	const rise = FLOAT_CATALOG.sigmoid.value(asFloat(end)) - toNumber(p);
	return { end, rise: floatNumber(rise), run: h, slope: floatNumber(rise / toNumber(h)) };
}

/** How the ruler's slope compares with the sigmoid's own slope at the point. */
export const sigmoidMiss = (p: Fraction, h: Fraction): BoardMiss => floatMiss(asFloat(sigmoidRuler(p, h).slope), toNumber(sigmoidSlope(p)));

/**
 * The pre-Check rulers' slopes at the question point: the right side longest first, then the left side longest first, as
 * rulerText.preCheckSlopes orders a Fraction start's.
 */
export function preCheckSlopes(): { right: readonly BoardNumber[]; left: readonly BoardNumber[] } {
	const rulers = PRE_CHECK_H_INDICES.map((index) => sigmoidRuler(PROBABILITY_LADDER[QUESTION_P_INDEX], H_LADDER[index]));
	const slopesOnSide = (sign: -1 | 1) =>
		rulers
			.filter((ruler) => ruler.run.numerator * sign > 0)
			.sort((a, b) => sign * compareFractions(b.run, a.run))
			.map((ruler) => ruler.slope);
	return { right: slopesOnSide(1), left: slopesOnSide(-1) };
}

/** The part of a state its numbers depend on. */
export interface LogitPosition {
	/** On PROBABILITY_LADDER. */
	pIndex: number;
	/** On H_LADDER. */
	hIndex: number;
	outcome: LogitOutcome;
}

/** Every number a state can print, by name, whichever stage shows it. */
export interface LogitNumbers {
	z: BoardNumber;
	height: BoardNumber;
	rulerEnd: BoardNumber;
	rise: BoardNumber;
	slope: BoardNumber;
	miss: BoardMiss;
	tangentSlope: BoardNumber;
	/** The Logit stage's logit(p): z itself, so the two never print differently. */
	logit: BoardNumber;
	logitSlope: BoardNumber;
	loss: BoardNumber;
	lossSlope: BoardNumber;
}

export function logitNumbers({ pIndex, hIndex, outcome }: LogitPosition): LogitNumbers {
	const p = PROBABILITY_LADDER[pIndex];
	const h = H_LADDER[hIndex];
	const z = zOf(p);
	const ruler = sigmoidRuler(p, h);
	return {
		z,
		height: heightOf(p),
		rulerEnd: ruler.end,
		rise: ruler.rise,
		slope: ruler.slope,
		miss: sigmoidMiss(p, h),
		tangentSlope: sigmoidSlopeOf(p),
		logit: z,
		logitSlope: logitSlopeOf(p),
		loss: lossOf(p, outcome),
		lossSlope: lossSlopeOf(p, outcome),
	};
}
