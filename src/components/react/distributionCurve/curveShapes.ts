// The continuous shapes DistributionCurve draws (decision 0035), each behind density.ts' ContinuousShape (0018 item 2)
// with the answers a curve board adds. Values are exact Fractions where a closed form gives one and floats otherwise,
// so the copy writes "≈" only on a rounded number. Pure, so scripts/check-boards.mjs checks them.
import { addFractions, compareFractions, divideFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { bigQuotient, bigSum, toFraction, type BigFraction } from '../distributionBoard/countFamilies.ts';
import { asContinuousShape, cdf, type ContinuousShape, type Exactness } from '../distributionBoard/density.ts';
import { SHAPES, type ShapeId } from '../distributionBoard/densitySetups.ts';
import type { ContinuousAxis } from './curveAxis.ts';

export interface CurveShape extends ContinuousShape {
	/** The tallest point, or null for a flat shape. */
	peak(): { at: Fraction; height: Exactness } | null;
	/** The share past the drawn axis (`support`'s end), or null when the shape ends there. */
	tail(): Exactness | null;
	/** The share at or past x, S(x) = 1 − F(x), from its own closed form; a stretch's share is S(a) − S(b). */
	survival(x: Fraction): Exactness;
	/** The points the curve is drawn through, [x, height], every stop among them. Drawing only: readouts use exact values. */
	drawPoints(axis: ContinuousAxis): [number, number][];
}

/** The minutes the exponential waits are drawn over; past them, the tail is the "more than 40 minutes" column. */
export const WAIT_AXIS_END = fraction(40, 1);
/** Points drawn per step of the axis, so the curve is smooth between the stops it passes through. */
const DRAWN_PER_STEP = 10;

const HALF = 0.5;
const ZERO = fraction(0, 1);
const ONE = fraction(1, 1);
const exact = (value: Fraction): Exactness => ({ exact: true, value });
const float = (value: number): Exactness => ({ exact: false, value });

/** An Exactness as a plain number, for drawing and for float arithmetic. */
export const valueOf = (value: Exactness): number => (value.exact ? toNumber(value.value) : value.value);

/**
 * The share from a to b: S(a) − S(b), exact when both survivals are, and exactly 0 with no width. In floats it is worked
 * out from the smaller tails at each end, because two shares near 1 cancel to 0 or less where the curve is thin.
 */
export function shareBetween(shape: CurveShape, a: Fraction, b: Fraction): Exactness {
	const order = compareFractions(a, b);
	if (order > 0) throw new Error(`curveShapes.shareBetween: the stretch runs backward, from ${toNumber(a)} to ${toNumber(b)}`);
	if (order === 0) return exact(ZERO);
	const [left, right] = [shape.survival(a), shape.survival(b)];
	if (left.exact && right.exact) return exact(subtractFractions(left.value, right.value));
	const [before, upToB] = [valueOf(shape.cdf(a)), valueOf(shape.cdf(b))];
	if (upToB <= HALF) return float(upToB - before);
	return float(valueOf(left) <= HALF ? valueOf(left) - valueOf(right) : 1 - before - valueOf(right));
}

/** Every drawn x along the axis, in Fractions, so each stop is hit exactly. */
export function drawnPositions(axis: ContinuousAxis): Fraction[] {
	const fine = divideFractions(axis.step, fraction(DRAWN_PER_STEP, 1));
	const count = toNumber(divideFractions(subtractFractions(axis.to, axis.from), fine));
	return Array.from({ length: count + 1 }, (_, index) => addFractions(axis.from, multiplyFractions(fine, fraction(index, 1))));
}

/** The sand piles drawn here; the published board's fourth, Narrow sand, stops short of the ruler's end. */
export type SandId = Exclude<ShapeId, 'narrow'>;

/** A pile of the published sand board, read-only: every answer exact, over the whole ruler, with nothing past it. */
export function sandShape(id: SandId): CurveShape {
	const { knots, ends } = SHAPES[id].shape;
	const pile = asContinuousShape(SHAPES[id].shape);
	const tallest = knots.reduce((top, knot) => (compareFractions(knot.height, top.height) > 0 ? knot : top));
	const flat = knots.every((knot) => compareFractions(knot.height, tallest.height) === 0);
	const [start, end] = pile.support.map(toNumber);
	return {
		...pile,
		survival: (x) => exact(subtractFractions(ONE, cdf(SHAPES[id].shape, x))),
		peak: () => (flat ? null : { at: tallest.x, height: exact(tallest.height) }),
		tail: () => null,
		drawPoints: (axis) => {
			const top = drawnPositions(axis).map((x): [number, number] => [toNumber(x), valueOf(pile.heightAt(x))]);
			// A block's sides drop to the ruler, as the published board draws them.
			return ends === 'closed-block' ? [[start, 0], ...top, [end, 0]] : top;
		},
	};
}

/**
 * Waits between random arrivals at rate λ, from closed forms only (E, "What density mode cannot do today" item 1):
 * height λe^(−λt), S(t) = e^(−λt), F(t) = 1 − e^(−λt). λ, μ = 1/λ, σ² = 1/λ², the peak λ and S(0) = 1 are exact.
 */
export function exponentialShape(rate: Fraction): CurveShape {
	if (rate.numerator <= 0) throw new Error(`curveShapes.exponentialShape: the rate must be positive, got ${toNumber(rate)}`);
	const lambda = toNumber(rate);
	const mean = divideFractions(ONE, rate);
	const atOrBefore = (x: Fraction, edge: Fraction) => compareFractions(x, edge) <= 0;
	const shape: CurveShape = {
		support: [ZERO, WAIT_AXIS_END],
		heightAt: (x) => (compareFractions(x, ZERO) < 0 ? exact(ZERO) : compareFractions(x, ZERO) === 0 ? exact(rate) : float(lambda * Math.exp(-lambda * toNumber(x)))),
		cdf: (x) => (atOrBefore(x, ZERO) ? exact(ZERO) : float(-Math.expm1(-lambda * toNumber(x)))),
		survival: (x) => (atOrBefore(x, ZERO) ? exact(ONE) : float(Math.exp(-lambda * toNumber(x)))),
		mean: () => exact(mean),
		variance: () => exact(multiplyFractions(mean, mean)),
		peak: () => ({ at: ZERO, height: exact(rate) }),
		tail: () => shape.survival(WAIT_AXIS_END),
		drawPoints: (axis) => drawnPositions(axis).map((x) => [toNumber(x), valueOf(shape.heightAt(x))]),
	};
	return shape;
}

/** The exponential's median, log 2/λ: half the waits are shorter. A float, so its readout writes "≈". */
export function exponentialMedian(rate: Fraction): number {
	if (rate.numerator <= 0) throw new Error(`curveShapes.exponentialMedian: the rate must be positive, got ${toNumber(rate)}`);
	return Math.LN2 / toNumber(rate);
}

// ---- Beta curves ----

/** While α + β is at most this, every beta height and running total on the sixteenths is an exact Fraction. */
export const BETA_EXACT_LIMIT = 12;

function factorial(n: number): bigint {
	let product = 1n;
	for (let factor = 2n; factor <= BigInt(n); factor += 1n) product *= factor;
	return product;
}
const choose = (n: number, k: number): bigint => factorial(n) / (factorial(k) * factorial(n - k));

/** count × x^heads × (1 − x)^tails in BigInt, because a power passes 2⁵³ before the product is reduced. */
function exactTerm(count: bigint, x: Fraction, heads: number, tails: number): BigFraction {
	const [part, whole] = [BigInt(x.numerator), BigInt(x.denominator)];
	const numerator = count * part ** BigInt(heads) * (whole - part) ** BigInt(tails);
	return bigQuotient({ numerator, denominator: 1n }, { numerator: whole ** BigInt(heads + tails), denominator: 1n });
}

/** The same in floats, by repeated multiplication: every browser rounds it alike, which `**` doesn't promise. */
function floatTerm(count: bigint, x: Fraction, heads: number, tails: number): number {
	const [head, tail] = [toNumber(x), toNumber(subtractFractions(ONE, x))];
	let product = Number(count);
	for (let flip = 0; flip < heads; flip += 1) product *= head;
	for (let flip = 0; flip < tails; flip += 1) product *= tail;
	return product;
}

/**
 * Beta(α, β) for whole α and β from 1 up, a coin's chance of heads after α − 1 heads and β − 1 tails: height
 * x^(α−1)(1 − x)^(β−1)/B(α, β), where 1/B(α, β) is a whole number. The running total F(x) is the chance of at least α
 * heads in α + β − 1 flips of a coin with chance x. Exact while α + β ≤ 12 and floats above, except that the ends are
 * always exact, so F runs from exactly 0 to exactly 1. An exact value past the safe integers throws (toFraction).
 */
export function betaShape(alpha: number, beta: number): CurveShape {
	if (![alpha, beta].every((shape) => Number.isInteger(shape) && shape >= 1)) throw new Error(`curveShapes.betaShape: needs whole numbers from 1 up, got ${alpha} and ${beta}`);
	const [heads, tails] = [alpha - 1, beta - 1];
	const flips = alpha + beta - 1;
	const overB = factorial(flips) / (factorial(heads) * factorial(tails));
	const small = alpha + beta <= BETA_EXACT_LIMIT;
	const isEnd = (x: Fraction) => x.numerator === 0 || x.numerator === x.denominator;
	const heightAt = (x: Fraction): Exactness => {
		if (compareFractions(x, ZERO) < 0 || compareFractions(x, ONE) > 0) return exact(ZERO);
		return small || isEnd(x) ? exact(toFraction(exactTerm(overB, x, heads, tails))) : float(floatTerm(overB, x, heads, tails));
	};
	/** The chance of `from` to `to` heads in the flips; each side is summed on its own, so a small one keeps its digits. */
	const chanceOfHeads = (x: Fraction, from: number, to: number): Exactness => {
		const counts = Array.from({ length: to - from + 1 }, (_, index) => from + index);
		if (small) return exact(toFraction(bigSum(counts.map((count) => exactTerm(choose(flips, count), x, count, flips - count)))));
		return float(counts.reduce((sum, count) => sum + floatTerm(choose(flips, count), x, count, flips - count), 0));
	};
	const beforeStart = (x: Fraction) => compareFractions(x, ZERO) <= 0;
	const pastEnd = (x: Fraction) => compareFractions(x, ONE) >= 0;
	return {
		support: [ZERO, ONE],
		heightAt,
		cdf: (x) => (beforeStart(x) ? exact(ZERO) : pastEnd(x) ? exact(ONE) : chanceOfHeads(x, alpha, flips)),
		survival: (x) => (beforeStart(x) ? exact(ONE) : pastEnd(x) ? exact(ZERO) : chanceOfHeads(x, 0, heads)),
		mean: () => exact(fraction(alpha, alpha + beta)),
		variance: () => exact(fraction(alpha * beta, (alpha + beta) ** 2 * (alpha + beta + 1))),
		peak: () => {
			if (heads + tails === 0) return null;
			const at = fraction(heads, heads + tails);
			return { at, height: heightAt(at) };
		},
		tail: () => null,
		// Floats: the drawn points lie between the stops, where the exact fractions pass the safe integers.
		drawPoints: (axis) => drawnPositions(axis).map((x) => [toNumber(x), floatTerm(overB, x, heads, tails)]),
	};
}
