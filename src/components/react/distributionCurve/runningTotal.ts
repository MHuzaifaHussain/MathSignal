// Where a running total is drawn (decision 0035), in the column area's percents on the fixed 0-to-1 scale: the stairs
// of a count, the ramp of a density, and the ochre guide that reads either. CurveOverlay's lines and CurveMarks' dots
// both come from here, so they can't drift apart. Pure, so scripts/check-boards.mjs checks the positions.
import { toNumber, type Fraction } from '../boardMath.ts';
import type { PlotPoint } from '../distributionBoard/densityChart.ts';
import { columnCenter, columnsOf } from '../distributionBoard/supportAxis.ts';
import { drawnPercent, xPercent, type ContinuousAxis, type CurveAxis, type DiscreteAxis } from './curveAxis.ts';
import { drawnPositions, valueOf, type CurveShape } from './curveShapes.ts';
import { stepAt, type StairsModel } from './stairsModel.ts';

/** A level stretch of the stairs: no value lies inside it, so the running total holds. */
export interface Tread {
	from: number;
	to: number;
	y: number;
}

/** A step, drawn dotted: the running total jumps here and takes no height in between. */
export interface Riser {
	x: number;
	from: number;
	to: number;
}

/** A step's top (`closed`: "at most" includes the value) or its bottom (`open`: the level it leaves). */
export interface StairDot {
	kind: 'closed' | 'open';
	value: number;
	x: number;
	y: number;
}

/** The last riser of a count with no last value: its lump's whole slot, from the total at the last bar up to 1. */
export interface LumpBlock {
	left: number;
	width: number;
	from: number;
	to: number;
}

export interface Stairs {
	treads: Tread[];
	risers: Riser[];
	dots: StairDot[];
	lump: LumpBlock | null;
}

export interface GuideLine {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

/**
 * What the guide shows: up from the baseline at x to a height already in percent (`onDot` where a dot marks its end), or
 * across from the left edge at the chance u to the x where the running total first reaches it.
 */
export type GuideReading = { reader: 'at'; x: Fraction; height: number; onDot: boolean } | { reader: 'back'; u: Fraction; x: Fraction };

/** The plot's height inside its baseline rule, and the dot, ring and gap at their full sizes (.ms-cols-plot and .ms-curve-dot). */
export const PLOT_REM = 9.875;
export const DOT_REM = 0.5;
export const RING_REM = 0.125;
export const DOT_GAP_REM = 0.125;
/** A shorter step has no room for its open dot under the ringed closed one, so it draws only the closed dot. */
const SMALLEST_OPEN_STEP = ((DOT_REM + 2 * RING_REM + DOT_GAP_REM) / PLOT_REM) * 100;
/** With no dot at its end, a guide this short or shorter would vanish, so it starts under the baseline instead. */
const SHORTEST_GUIDE = 5;

/** A chance or running total on the 0-to-1 scale, in percent. */
export const totalPercent = (total: Fraction): number => drawnPercent(toNumber(total) * 100);

function lumpBlock({ support }: DiscreteAxis, from: number): LumpBlock | null {
	if (!support.lump) return null;
	const width = 100 / columnsOf(support);
	return { left: columnCenter(support, 'lump') - width / 2, width, from, to: 100 };
}

export function stairs(model: StairsModel, axis: DiscreteAxis): Stairs {
	const steps = model.bars.map(({ value }) => {
		const { before, after } = stepAt(model, value);
		return { value, x: xPercent(axis, value), before: totalPercent(before), after: totalPercent(after) };
	});
	const [first] = steps;
	const lump = lumpBlock(axis, steps[steps.length - 1].after);
	// The block's top is the level 1, so the last tread stops at its side.
	const end = lump?.left ?? 100;
	return {
		treads: [{ from: 0, to: first.x, y: first.before }, ...steps.map(({ x, after }, index) => ({ from: x, to: steps[index + 1]?.x ?? end, y: after }))],
		risers: steps.map(({ x, before, after }) => ({ x, from: before, to: after })),
		dots: steps.flatMap(({ value, x, before, after }): StairDot[] => {
			const closed: StairDot = { kind: 'closed', value, x, y: after };
			return after - before < SMALLEST_OPEN_STEP ? [closed] : [{ kind: 'open', value, x, y: before }, closed];
		}),
		lump,
	};
}

/** How high the ramp stands at x. */
export const rampHeight = (shape: CurveShape, x: Fraction): number => drawnPercent(valueOf(shape.cdf(x)) * 100);

/** The running total of a density, through every point its curve is drawn through. */
export const ramp = (shape: CurveShape, axis: ContinuousAxis): PlotPoint[] => drawnPositions(axis).map((x) => ({ x: xPercent(axis, x), y: rampHeight(shape, x) }));

export function guide(axis: CurveAxis, reading: GuideReading): GuideLine {
	const x = xPercent(axis, reading.x);
	if (reading.reader === 'back') {
		const y = totalPercent(reading.u);
		return { x1: 0, y1: y, x2: x, y2: y };
	}
	const { height, onDot } = reading;
	return { x1: x, y1: onDot ? 0 : Math.min(0, height - SHORTEST_GUIDE), x2: x, y2: height };
}

/**
 * How high the vertical guide rises on the stairs, and whether a dot marks its end. Between values it meets the tread. At
 * a value it stops at the open dot, so the step above stays uncovered, or runs to the closed dot where the step is too
 * short for an open one.
 */
export function stairsReading({ dots }: Stairs, x: Fraction, total: Fraction): GuideReading {
	const here = dots.filter((dot) => dot.value === toNumber(x));
	const end = here.find((dot) => dot.kind === 'open') ?? here[0];
	return { reader: 'at', x, height: end?.y ?? totalPercent(total), onDot: end !== undefined };
}
