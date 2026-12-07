// The count mode's models (decision 0027, spec "Family catalog"): Poisson and large slice counts as floats, geometric
// and small slice counts as exact Fractions, each over a SupportAxis whose last column holds every value from K on.
// Means and variances are closed forms, because the axis holds no value for that column. Pure, so
// scripts/check-boards.mjs checks every reachable model.
import { fraction, toNumber, type Fraction } from '../boardMath.ts';
import { exactChance, floatChance, type ChanceValue } from './chanceNumbers.ts';
import type { SupportAxis } from './supportAxis.ts';

export interface CountModel {
	/** One chance per value, from the axis's first to its last. */
	bars: readonly ChanceValue[];
	/** The chance of K or more. */
	lump: ChanceValue | null;
	mean: Fraction;
	variance: Fraction;
	/** The values with the tallest bar, by the family's rule. */
	tallest: readonly number[];
}

export type CountFamily = 'poisson' | 'geometric' | 'slices';

/** The p = 1/m a setup may offer: exact at 15 columns, and a μ ± σ that stays on the axis. */
export const GEOMETRIC_DENOMINATORS = [2, 3, 4, 5, 6, 8] as const;
/** An hour in 15-minute, 10-minute, 5-minute, 1-minute, 6-second and 1-second slices. */
export const SLICE_COUNTS = [4, 6, 12, 60, 600, 3600] as const;
/** The rate dial: 1 to 8 in halves. */
export const RATE_GRID: readonly Fraction[] = Array.from({ length: 15 }, (_, index) => fraction(index + 2, 2));
/** The average count the slices share out. */
export const SLICES_RATE = 3;
/** The largest slice count whose chances stay exact: 4¹² is far below 2⁵³. */
const MAX_EXACT_SLICES = 12;
/** A tail sum stops once a term is this small a share of the sum, past the mode. */
const TAIL_TOLERANCE = 1e-17;

// ---- Exact arithmetic past 2⁵³ ----
// Two chances that both carry m¹⁵ need up to m³⁰ to combine, past what boardMath allows. These do it with BigInt and
// hand back a Fraction only for one final value.

export interface BigFraction {
	numerator: bigint;
	denominator: bigint;
}

function bigReduced(numerator: bigint, denominator: bigint): BigFraction {
	if (denominator === 0n) throw new Error('countFamilies: divide by zero');
	let [a, b] = [numerator < 0n ? -numerator : numerator, denominator];
	while (b !== 0n) [a, b] = [b, a % b];
	return { numerator: numerator / a, denominator: denominator / a };
}

export const bigFraction = (value: Fraction): BigFraction => bigReduced(BigInt(value.numerator), BigInt(value.denominator));

export const bigProduct = (a: BigFraction, b: BigFraction): BigFraction => bigReduced(a.numerator * b.numerator, a.denominator * b.denominator);

/** Chances only, so the divisor is never negative. */
export const bigQuotient = (a: BigFraction, b: BigFraction): BigFraction => bigReduced(a.numerator * b.denominator, a.denominator * b.numerator);

export function bigSum(values: readonly BigFraction[]): BigFraction {
	return values.reduce((sum, value) => bigReduced(sum.numerator * value.denominator + value.numerator * sum.denominator, sum.denominator * value.denominator), { numerator: 0n, denominator: 1n });
}

export function bigCompare(a: BigFraction, b: BigFraction): -1 | 0 | 1 {
	const left = a.numerator * b.denominator;
	const right = b.numerator * a.denominator;
	return left < right ? -1 : left > right ? 1 : 0;
}

export function toFraction(value: BigFraction): Fraction {
	const numerator = Number(value.numerator);
	const denominator = Number(value.denominator);
	if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
		throw new Error(`countFamilies.toFraction: ${value.numerator}/${value.denominator} is past the safe integers`);
	}
	return fraction(numerator, denominator);
}

// ---- Models ----

/** The lump's first value, K. Throws unless the axis starts where the family does and gathers its tail. */
function tailStart(axis: SupportAxis, first: number, caller: string): number {
	if (axis.first !== first) throw new Error(`countFamilies.${caller}: the support starts at ${first}, not ${axis.first}`);
	if (!axis.lump) throw new Error(`countFamilies.${caller}: the axis needs a lump for the values past ${axis.last}`);
	return axis.lump.from;
}

/**
 * The values with the tallest bar. `parameter` is the Poisson rate λ, the geometric p or the number of slices. A whole
 * λ ties λ − 1 and λ; every slice count on the board is over 3, so its tallest is the rate itself.
 */
export function tallestByRule(family: CountFamily, parameter: Fraction): readonly number[] {
	if (family === 'geometric') return [1];
	if (family === 'slices') return [SLICES_RATE];
	const rate = toNumber(parameter);
	return Number.isInteger(rate) ? [rate - 1, rate] : [Math.floor(rate)];
}

/** Chances for 0, 1, 2, …, each from the one before, up to `last`, and the sum of every chance after it. */
function chancesByRatio(none: number, ratio: (k: number) => number, mode: number, last: number, end = Infinity): { bars: number[]; tail: number } {
	const bars = [none];
	for (let k = 1; k <= last; k += 1) bars.push(bars[k - 1] * ratio(k));
	let tail = 0;
	let term = bars[last];
	for (let k = last + 1; k <= end; k += 1) {
		term *= ratio(k);
		tail += term;
		if (k > mode && term < TAIL_TOLERANCE * tail) break;
	}
	return { bars, tail };
}

/** P(X = k) = e^(−λ) λᵏ / k!. The lump is a tail sum, because 1 − Σ would lose a small tail to rounding. */
export function poisson(rate: Fraction, axis: SupportAxis): CountModel {
	const from = tailStart(axis, 0, 'poisson');
	if (rate.numerator <= 0) throw new Error(`countFamilies.poisson: the rate must be positive, got ${toNumber(rate)}`);
	const lambda = toNumber(rate);
	const { bars, tail } = chancesByRatio(Math.exp(-lambda), (k) => lambda / k, lambda, from - 1);
	return { bars: bars.map(floatChance), lump: floatChance(tail), mean: rate, variance: rate, tallest: tallestByRule('poisson', rate) };
}

/** base^exponent by repeated multiplication, exact while it stays a safe integer. */
function wholePower(base: number, exponent: number): number {
	let power = 1;
	for (let step = 0; step < exponent; step += 1) power *= base;
	return power;
}

/** P(T > tries) = (1 − p)^tries, exact: every one of the first `tries` misses. */
export function geometricTail(p: Fraction, tries: number): ChanceValue {
	if (!Number.isInteger(tries) || tries < 0) throw new Error(`countFamilies.geometricTail: ${tries} is not a whole number of tries`);
	const total = wholePower(p.denominator, tries);
	if (!Number.isSafeInteger(total)) throw new Error(`countFamilies.geometricTail: ${p.denominator} to the power ${tries} is past the safe integers`);
	return exactChance(fraction(wholePower(p.denominator - p.numerator, tries), total));
}

/** P(T = k) = (1 − p)^(k − 1) p for p = 1/m, and the lump P(T ≥ K) = (1 − p)^(K − 1), all exact. */
export function geometric(p: Fraction, axis: SupportAxis): CountModel {
	const from = tailStart(axis, 1, 'geometric');
	const m = p.denominator;
	if (p.numerator !== 1 || m < 2) throw new Error(`countFamilies.geometric: needs p = 1/m with m from 2 up, got ${p.numerator}/${m}`);
	if (!Number.isSafeInteger(wholePower(m, from - 1))) throw new Error(`countFamilies.geometric: ${m} to the power ${from - 1} is past the safe integers`);
	const missed = (tries: number) => wholePower(m - 1, tries);
	const bars = Array.from({ length: axis.last }, (_, index) => exactChance(fraction(missed(index), wholePower(m, index + 1))));
	return {
		bars,
		lump: geometricTail(p, from - 1),
		mean: fraction(m, 1),
		variance: fraction(m * (m - 1), 1),
		tallest: tallestByRule('geometric', p),
	};
}

function assertSliceCount(n: number, caller: string): void {
	if (!SLICE_COUNTS.some((count) => count === n)) throw new Error(`countFamilies.${caller}: ${n} is not one of ${SLICE_COUNTS.join(', ')}`);
}

/** Σ over every count from 0 of the binomial chances for n slices, each with chance 3/n of one star. */
function floatSlices(n: number, last: number): { bars: number[]; tail: number } {
	const p = SLICES_RATE / n;
	return chancesByRatio((1 - p) ** n, (k) => (((n - k + 1) / k) * p) / (1 - p), SLICES_RATE, last, n);
}

/** C(n, k) 3ᵏ (n − 3)ⁿ⁻ᵏ / nⁿ for every k from 0 to n, with 3/n reduced first so each part stays a safe integer. */
function exactSlices(n: number): Fraction[] {
	const { numerator: hit, denominator: whole } = fraction(SLICES_RATE, n);
	const total = wholePower(whole, n);
	let ways = 1;
	return Array.from({ length: n + 1 }, (_, k) => {
		if (k > 0) ways = (ways * (n - k + 1)) / k;
		return fraction(ways * wholePower(hit, k) * wholePower(whole - hit, n - k), total);
	});
}

/** The number of slices with a star, out of n, when the hour averages 3: binomial with p = 3/n. */
export function binomialSlices(n: number, axis: SupportAxis): CountModel {
	const from = tailStart(axis, 0, 'binomialSlices');
	assertSliceCount(n, 'binomialSlices');
	const moments = { mean: fraction(SLICES_RATE, 1), variance: fraction(SLICES_RATE * (n - SLICES_RATE), n), tallest: tallestByRule('slices', fraction(n, 1)) };
	if (n > MAX_EXACT_SLICES) {
		const { bars, tail } = floatSlices(n, from - 1);
		return { bars: bars.map(floatChance), lump: floatChance(tail), ...moments };
	}
	const chances = exactSlices(n);
	const bars = Array.from({ length: from }, (_, k) => exactChance(chances[k] ?? fraction(0, 1)));
	return { bars, lump: exactChance(toFraction(bigSum(chances.slice(from).map(bigFraction)))), ...moments };
}

/** Enough counts that everything past them, in either distribution, is below a double's last digit. */
const GAP_LAST_COUNT = 60;

/** How far n slices are from Poisson(3): the sum of the absolute differences of their chances over every count. */
export function slicesGap(n: number): number {
	assertSliceCount(n, 'slicesGap');
	const poissonChances = chancesByRatio(Math.exp(-SLICES_RATE), (k) => SLICES_RATE / k, SLICES_RATE, GAP_LAST_COUNT).bars;
	const sliced = n > MAX_EXACT_SLICES ? floatSlices(n, GAP_LAST_COUNT).bars : exactSlices(n).map(toNumber);
	return poissonChances.reduce((sum, chance, k) => sum + Math.abs((sliced[k] ?? 0) - chance), 0);
}
