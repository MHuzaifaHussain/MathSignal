// The setups of the line family: the data, the plane and the two handles a reader's line runs through. Each is checked
// at import, so a wrong setup stops the build. Design and reasoning: decision 0032.
import { formatFraction, fraction, toNumber } from '../boardMath.ts';
import { OUR_CLASS } from './datasets.ts';
import { leastSquares, lineThrough, type DataPoint, type Line } from './model.ts';
import { withinView, type PlaneRanges, type Range, type Scene, type Tick } from './scene.ts';
import type { LineSetupId } from './setupIds.ts';

export const LINE_SIDES = ['left', 'right'] as const;
/** One of the line's two handles, which is also one of its two sliders. */
export type LineSide = (typeof LINE_SIDES)[number];
/** The y value the line has at each handle. */
export type LineValues = Readonly<Record<LineSide, number>>;

export interface SliderRange extends Range {
	readonly step: number;
	readonly largeStep: number;
}

export interface LineSetup {
	readonly id: LineSetupId;
	readonly data: readonly DataPoint[];
	readonly view: PlaneRanges;
	readonly ticks: Scene['ticks'];
	readonly gridStep: Scene['gridStep'];
	/** The x value each handle stays at. */
	readonly handleHeights: LineValues;
	/** What each handle's y value can be. */
	readonly slider: SliderRange;
	readonly opening: LineValues;
}

/** 3 cm past the slider range on both sides, so a dot or handle at 110 or 165 shows whole. */
const CLASS_RANGE: Range = { min: 107, max: 168 };
const CLASS_TICKS: readonly Tick[] = [110, 120, 130, 140, 150, 160].map((value, index) => ({ value, minor: index % 2 === 1 }));
/** In cm: a grid line under every number. */
const CLASS_GRID_STEP = 10;

/** The reducer rounds to whole numbers, so a slider with another step would show values the line can't hold. */
const LINE_STEP = 1;

export const LINE_SETUPS: Readonly<Record<LineSetupId, LineSetup>> = {
	'arm-span-loss': {
		id: 'arm-span-loss',
		data: OUR_CLASS,
		view: { x: CLASS_RANGE, y: CLASS_RANGE },
		ticks: { x: CLASS_TICKS, y: CLASS_TICKS },
		gridStep: { x: CLASS_GRID_STEP, y: CLASS_GRID_STEP },
		handleHeights: { left: 125, right: 145 },
		slider: { min: 110, max: 165, step: 1, largeStep: 5 },
		opening: { left: 132, right: 132 },
	},
};

/** The line through the two handles, exact. */
export function readerLine({ handleHeights }: LineSetup, values: LineValues): Line {
	const handleAt = (side: LineSide): DataPoint => [fraction(handleHeights[side], 1), fraction(values[side], 1)];
	return lineThrough(handleAt('left'), handleAt('right'));
}

/** The line the reveal shows, exact. */
export function leastSquaresLine({ id, data }: LineSetup): Line {
	const fit = leastSquares(data);
	if (fit.kind === 'undefined') throw new Error(`LinearRegression setup "${id}": no least-squares line, every point has the same x`);
	return fit.line;
}

/**
 * Throws `LinearRegression setup "<id>": <why>` when the sliders don't move in steps of 1, when the line opens where they
 * can't go, when both handles share a height (no line runs through them), or when a data point is off the plane.
 */
export function validateLineSetup({ id, data, view, handleHeights, slider, opening }: LineSetup): void {
	const fail = (why: string): never => {
		throw new Error(`LinearRegression setup "${id}": ${why}`);
	};
	if (slider.step !== LINE_STEP) fail(`the slider step is ${slider.step}, but the line moves in steps of ${LINE_STEP}`);
	for (const side of LINE_SIDES) {
		if (opening[side] < slider.min || opening[side] > slider.max) fail(`the opening line's ${side} value, ${opening[side]}, is outside the slider range ${slider.min} to ${slider.max}`);
	}
	if (handleHeights.left === handleHeights.right) fail(`both handles are at ${handleHeights.left}`);
	data.forEach(([x, y], index) => {
		if (!withinView([toNumber(x), toNumber(y)], view)) fail(`point ${index + 1}, (${formatFraction(x)}, ${formatFraction(y)}), is outside the view`);
	});
}

Object.values(LINE_SETUPS).forEach(validateLineSetup);
