// The "minutes already waited" view (decision 0035): the continuous twin of 0027's missedView, which takes whole-number
// columns. With r minutes gone and no bus, the curve over [0, r] can't happen now and keeps its starting heights. Only
// once revealed does the rest take the chances given the wait, p(t)/S(r), beside the starting curve moved r right.
// Those two are worked out separately, so a check that they match shows the waiting time forgets. Pure, so
// scripts/check-boards.mjs checks it.
import { addFractions, compareFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { stopsOf, type ContinuousAxis } from './curveAxis.ts';
import { shareBetween, valueOf, type CurveShape } from './curveShapes.ts';

/** A point in the axis' own units: [minutes, height per minute]. */
export type CurvePoint = [number, number];

export interface WaitedView {
	/** The curve over [0, r] at its starting heights, drawn dotted; empty at r = 0. */
	gone: CurvePoint[];
	/** The curve over [r, the axis end]: the starting heights, or the heights given the wait once revealed. */
	left: CurvePoint[];
	/**
	 * Once revealed and with minutes waited: the starting curve moved r right, then the "more than" slot at the height
	 * of the moved curve's share past the axis end, and down to the baseline.
	 */
	startOutline: CurvePoint[] | null;
	/** The share past the axis end, from the start or, once revealed, given the wait. */
	lump: number;
}

/** P(T > x | T > r) = S(x)/S(r). */
export function survivalGiven(shape: CurveShape, r: Fraction, x: Fraction): number {
	if (compareFractions(x, r) < 0) throw new Error(`waitedView.survivalGiven: ${toNumber(x)} minutes are already gone after ${toNumber(r)} waited`);
	return valueOf(shape.survival(x)) / valueOf(shape.survival(r));
}

/** P(a ≤ T ≤ b | T > r), for a stretch that starts at r or later. */
export function shareGiven(shape: CurveShape, r: Fraction, a: Fraction, b: Fraction): number {
	if (compareFractions(a, r) < 0) throw new Error(`waitedView.shareGiven: ${toNumber(a)} minutes are already gone after ${toNumber(r)} waited`);
	return valueOf(shareBetween(shape, a, b)) / valueOf(shape.survival(r));
}

/** The starting curve moved r right, over [r, the axis end] and the slot after it. */
function movedStart(shape: CurveShape, axis: ContinuousAxis, start: readonly CurvePoint[], r: Fraction): CurvePoint[] {
	const [waited, end] = [toNumber(r), toNumber(axis.to)];
	const moved = start.filter(([t]) => t + waited <= end).map(([t, height]): CurvePoint => [t + waited, height]);
	if (!axis.lump) return moved;
	const slotEnd = toNumber(addFractions(axis.to, axis.step));
	const slotHeight = valueOf(shape.survival(subtractFractions(axis.to, r))) / toNumber(axis.step);
	return [...moved, [end, slotHeight], [slotEnd, slotHeight], [slotEnd, 0]];
}

export function waitedView(shape: CurveShape, axis: ContinuousAxis, r: Fraction, revealed: boolean): WaitedView {
	const waited = toNumber(r);
	const onStop = stopsOf(axis).some((stop) => compareFractions(stop, r) === 0);
	if (!onStop || compareFractions(r, axis.to) >= 0) throw new Error(`waitedView: ${waited} minutes waited is not a stop before the axis end`);
	const start = shape.drawPoints(axis);
	const gone = waited > toNumber(axis.from) ? start.filter(([t]) => t <= waited) : [];
	const left = start.filter(([t]) => t >= waited);
	if (!revealed || gone.length === 0) return { gone, left, startOutline: null, lump: valueOf(shape.survival(axis.to)) };
	const stillWaiting = valueOf(shape.survival(r));
	return {
		gone,
		left: left.map(([t, height]) => [t, height / stillWaiting]),
		startOutline: movedStart(shape, axis, start, r),
		lump: survivalGiven(shape, r, axis.to),
	};
}
