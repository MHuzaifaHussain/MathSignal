// The continuous shapes DistributionCurve draws (decision 0035), each behind density.ts' ContinuousShape (0018 item 2)
// with the answers a curve board adds. Values are exact Fractions where a closed form gives one and floats otherwise,
// so the copy writes "≈" only on a rounded number. Pure, so scripts/check-boards.mjs checks them.
import { addFractions, compareFractions, divideFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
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

const ZERO = fraction(0, 1);
const ONE = fraction(1, 1);
const exact = (value: Fraction): Exactness => ({ exact: true, value });
const float = (value: number): Exactness => ({ exact: false, value });

/** An Exactness as a plain number, for drawing and for float arithmetic. */
export const valueOf = (value: Exactness): number => (value.exact ? toNumber(value.value) : value.value);

/** The share from a to b: S(a) − S(b), exact when both survivals are, and exactly 0 with no width. */
export function shareBetween(shape: CurveShape, a: Fraction, b: Fraction): Exactness {
	const order = compareFractions(a, b);
	if (order > 0) throw new Error(`curveShapes.shareBetween: the stretch runs backward, from ${toNumber(a)} to ${toNumber(b)}`);
	if (order === 0) return exact(ZERO);
	const [left, right] = [shape.survival(a), shape.survival(b)];
	if (left.exact && right.exact) return exact(subtractFractions(left.value, right.value));
	return float(valueOf(left) - valueOf(right));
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
