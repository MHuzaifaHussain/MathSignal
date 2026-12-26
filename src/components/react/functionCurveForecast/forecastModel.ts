// The forecast family's exact model. A forecaster says rain has the chance q, it rains with the chance p, and a rule turns
// q and what happened into a charge. Under the absolute and squared rules every charge, average and slope is a Fraction.
// Under the log rule the charges and averages are floats, and the slope is still a Fraction. Pure, so
// scripts/check-boards.mjs checks it. Design and reasoning: decision 0036.
import { addFractions, compareFractions, divideFractions, formatFraction, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { FloatFunction } from '../functionCurve/floatCurves.ts';
import type { Vec } from '../functionCurve/marks.ts';
import { asFloat } from '../functionCurve/model.ts';
import { exactNumber, floatNumber, type BoardNumber } from '../functionCurve/numbers.ts';

/** How a forecast is charged: by its distance from what happened, by the square of that, or by −log of the chance it gave it. */
export type Rule = 'absolute' | 'squared' | 'log';
export type Outcome = 'rain' | 'dry';

const ZERO = fraction(0, 1);
const ONE = fraction(1, 1);
const TWO = fraction(2, 1);
const TENTHS = fraction(10, 1);

/** 1 − value, exactly. */
const complement = (value: Fraction): Fraction => subtractFractions(ONE, value);
const isBetweenZeroAndOne = (value: Fraction): boolean => compareFractions(value, ZERO) > 0 && compareFractions(value, ONE) < 0;

/** False only for a forecast of 0 or 1 under the log rule, where being wrong costs without limit. */
export const hasAverage = (rule: Rule, q: Fraction): boolean => rule !== 'log' || isBetweenZeroAndOne(q);

function assertHasAverage(rule: Rule, q: Fraction): void {
	if (!hasAverage(rule, q)) throw new Error(`forecastModel: the ${rule} rule has no average at a forecast of ${formatFraction(q)}`);
}

/**
 * The charge for a forecast q once the outcome is known. A log charge is a difference of the logs of two whole numbers,
 * never the log of a rounded chance.
 */
export function chargeOf(rule: Rule, q: Fraction, outcome: Outcome): BoardNumber {
	assertHasAverage(rule, q);
	const givenChance = outcome === 'rain' ? q : complement(q);
	if (rule === 'log') return floatNumber(Math.log(givenChance.denominator) - Math.log(givenChance.numerator));
	const distance = complement(givenChance);
	return exactNumber(rule === 'absolute' ? distance : multiplyFractions(distance, distance));
}

/** The average charge for a forecast q when it rains with the chance p, from the unrounded charges. */
export function averageOf(rule: Rule, q: Fraction, p: Fraction): BoardNumber {
	const rain = chargeOf(rule, q, 'rain');
	const dry = chargeOf(rule, q, 'dry');
	if (rain.kind === 'exact' && dry.kind === 'exact') {
		return exactNumber(addFractions(multiplyFractions(p, rain.value), multiplyFractions(complement(p), dry.value)));
	}
	return floatNumber(toNumber(p) * asFloat(rain) + toNumber(complement(p)) * asFloat(dry));
}

/** The average as a polynomial in q, constant term first, for the curve mark: p + (1 − 2p)q, or p − 2pq + q². */
export function averageCoefficients(rule: Exclude<Rule, 'log'>, p: Fraction): readonly Fraction[] {
	const twoP = multiplyFractions(TWO, p);
	return rule === 'absolute' ? [p, subtractFractions(ONE, twoP)] : [p, subtractFractions(ZERO, twoP), ONE];
}

/** The slope of the average at a forecast q: 1 − 2p, 2(q − p), or (q − p)/(q(1 − q)). */
export function slopeOf(rule: Rule, q: Fraction, p: Fraction): Fraction {
	assertHasAverage(rule, q);
	if (rule === 'absolute') return subtractFractions(ONE, multiplyFractions(TWO, p));
	const gap = subtractFractions(q, p);
	return rule === 'squared' ? multiplyFractions(TWO, gap) : divideFractions(gap, multiplyFractions(q, complement(q)));
}

/**
 * The forecast with the lowest average. The squared and log rules reward the honest one, p. The absolute rule's average is
 * a straight line, so it is lowest at an end, or the same everywhere when p = 1/2.
 */
export function lowestOf(rule: Rule, p: Fraction): Fraction | 'everywhere' {
	if (rule !== 'absolute') return p;
	const againstEven = compareFractions(p, fraction(1, 2));
	if (againstEven === 0) return 'everywhere';
	return againstEven > 0 ? ONE : ZERO;
}

// ---- The log rule's curve ----

/** The id of the log rule's curve at a chance p in tenths: "expected-log-7" at 0.7. */
export function logAverageId(p: Fraction): string {
	const tenths = multiplyFractions(p, TENTHS);
	if (!isBetweenZeroAndOne(p) || tenths.denominator !== 1) throw new Error(`forecastModel: no log curve for a chance of ${formatFraction(p)}, only for tenths between 0 and 1`);
	return `expected-log-${tenths.numerator}`;
}

/**
 * The log rule's average as a curve in q. It depends on p, so each chance has a curve and an id of its own, and the
 * drawing carries the function instead of naming a catalog curve.
 */
export function logAverageCurve(p: Fraction): FloatFunction<string> {
	const id = logAverageId(p);
	const rain = toNumber(p);
	const dry = toNumber(complement(p));
	const inside = (q: number): number => {
		if (!(q > 0 && q < 1)) throw new Error(`forecastModel: ${id} has no value at q = ${q}`);
		return q;
	};
	return {
		kind: 'float',
		id,
		name: { visible: 'the average log charge', spoken: 'the average log charge' },
		variable: 'q',
		domain: { above: 0, below: 1 },
		value: (q) => -rain * Math.log(inside(q)) - dry * Math.log1p(-q),
		slope: (q) => dry / (1 - inside(q)) - rain / q,
		exactValue: () => null,
		exactSlope: (q) => slopeOf('log', q, p),
	};
}

/** The chances whose log curve the board draws: every tenth between 0 and 1. */
const DRAWN_CHANCES: readonly Fraction[] = Array.from({ length: TENTHS.numerator - 1 }, (_, index) => fraction(index + 1, TENTHS.numerator));

/** The log curves the board draws, by id. */
export const LOG_AVERAGES: Readonly<Record<string, FloatFunction<string>>> = Object.fromEntries(DRAWN_CHANCES.map((p) => [logAverageId(p), logAverageCurve(p)]));

/** Each end of a log curve is where one of its two terms alone reaches this height, just above the plane's top, 3.2. */
const LOG_END_HEIGHT = 3.4;
/**
 * The ends are rounded to 15 places, so they don't hang on the last digit of exp. Fewer places would round the ends at
 * chances of 0.1 and 0.9 to 0 and 1. The server never draws this curve: the board opens on the absolute rule.
 */
const LOG_END_SCALE = 10 ** 15;
const roundedEnd = (q: number): number => Math.round(q * LOG_END_SCALE) / LOG_END_SCALE;

/**
 * The forecasts the log curve is drawn between. It has no value at 0 or 1, so it runs from just past the plane's top on
 * one side to just past it on the other. A fixed end such as 0.999 would stop it in mid-plane.
 */
export const logAverageEnds = (p: Fraction): Vec => [
	roundedEnd(Math.exp(-LOG_END_HEIGHT / toNumber(p))),
	roundedEnd(1 - Math.exp(-LOG_END_HEIGHT / toNumber(complement(p)))),
];
